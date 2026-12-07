// ========== 入口 & 启动 ==========

        // v17.58：startGame 单飞守卫——模式选择页只允许存在一个实例。
        // 之前「试炼塔结束 → 返回模式选择」有两条路径同时调用 startGame（结算面板自己调一次 +
        // roguelikeFinishBattle 里 roguelikeContinue() 返回 false 又调一次），会叠出两个模式选择页。
        let startGameRunning = false;
        async function startGame(opts = {}) {
            if (startGameRunning) {
                console.warn('[startGame] 已在运行，忽略重复调用，避免叠出第二个模式选择页');
                return;
            }
            startGameRunning = true;
            try {
                await startGameInternal(opts);
            } finally {
                startGameRunning = false;
            }
        }

        async function startGameInternal({ skipAuth = false } = {}) {
        // 重置 AI 状态
        aiSide = -1; aiDifficulty = 'normal'; aiActing = false;
        gameEndFinalized = false; // 新对局开始：允许游戏结束收尾
        athenaAegis = { side: -1, unitId: null, active: false, hit: false }; // 重置雅典娜格挡状态
        applyI18n(); // 应用已保存的语言设置
        gameState.isModalOpen = true;
        // 卡牌数据：加载后端保存的配置（管理面板修改后所有玩家生效）；失败则用默认值，不阻塞
        try {
            const data = skipAuth ? null : await fetch('/api/get_card_config.php', {
                cache: 'no-store', signal: AbortSignal.timeout(3000)
            }).then(res => res.json());
            if (data && data.ok && data.config && typeof CARD_LIBRARY !== 'undefined') {
                let applied = 0;
                for (const card of CARD_LIBRARY) {
                    const cfg = data.config[card.name];
                    if (!cfg) continue;
                    if (cfg.cost !== undefined) card.cost = cfg.cost;
                    if (cfg.grade !== undefined) card.grade = cfg.grade;
                    if (cfg.life !== undefined) card.life = cfg.life;
                    if (cfg.dmgValue !== undefined) card.dmgValue = cfg.dmgValue;
                    if (cfg.dmgType !== undefined) card.dmgType = cfg.dmgType;
                    if (cfg.range !== undefined) card.range = cfg.range;
                    if (cfg.speed !== undefined) card.speed = cfg.speed;
                    applied++;
                }
                if (applied > 0) console.log('已应用卡牌配置', applied, '张');
            }
        } catch (e) { /* 无后端/离线：使用默认卡牌数值 */ }
        // 玩家账号：启动时静默恢复登录态（v18.60）——无 token 默认游客直接进模式选择；
        // 有 token 后台验证（最多等 1.2s），不再自动弹登录/注册窗；手动登录仍走右上角「🔐 登录」。
        if (!skipAuth && typeof ensurePlayerAuth === 'function') {
            try { await ensurePlayerAuth(); } catch (e) { console.error('玩家登录检查失败:', e); }
        }
        // 外层循环：模式选择 + 对局配置（取消/返回时 continue 重新选模式，避免递归调用栈溢出）
        startGameLoop: while (true) {
            gameState.isModalOpen = true;
            gameModeSelected = false;
            gameMode = await showGameModeSelect();
            gameModeSelected = true;
            gameState.isModalOpen = false;
            if (gameMode === 'tutorial') {
                await startBeginnerTutorial();
                continue;
            }
            if (gameMode === 'roguelike') {
                if (await startRoguelikeRun()) return;
                continue;
            }
            if (gameMode === 'online') {
                await startOnlineGame();
                continue;
            }
            let p0Equipments = null, p1Equipments = null;
            // 所有装备默认进入商店，无需战前选择
            const allEquipments = EQUIPMENT_LIBRARY.map(e => e.id);
            p0Equipments = allEquipments;
            p1Equipments = allEquipments;
            if (gameMode === 'ai') {
                // 人机对战设置
                const aiConfig = await showAISetup();
                if (!aiConfig) { continue startGameLoop; } // 返回则重新选模式（原 return startGame()，改 continue 防递归）
                aiSide = 1 - aiConfig.playerSide; // AI 是玩家的对手
                aiDifficulty = aiConfig.difficulty;

                if (aiConfig.deckMode === 'preset') {
                    const preset = PRESET_DECKS[aiConfig.presetIdx];
                    // 与卡组构建器一致按等级上限截断（g1≤10/g2≤15/g3≤20），避免直接路径生成超 100 张
                    const p0Names = [...preset.g1.slice(0, 10), ...preset.g2.slice(0, 15), ...preset.g3.slice(0, 20)];
                    const p1Names = [...p0Names];
                    customDecks = { p0: p0Names, p1: p1Names };
                    await resetGame(p0Names, p1Names, p0Equipments, p1Equipments);
                } else if (aiConfig.deckMode === 'custom') {
                    // 自定义卡组：玩家构建卡组，AI 使用同一卡组（双方同卡池，与预设模式一致）
                    const label = aiConfig.playerSide === 0 ? '🔵 蓝方' : '🔴 红方';
                    const p0Names = await showDeckBuilder(label, 0);
                    if (p0Names === 'back') { continue startGameLoop; } // 返回重新选模式（原 return startGame()）
                    const p1Names = [...p0Names];
                    customDecks = { p0: p0Names, p1: p1Names };
                    await resetGame(p0Names, p1Names, p0Equipments, p1Equipments);
                } else {
                    customDecks = null;
                    await resetGame(null, null, p0Equipments, p1Equipments);
                }
            } else if (gameMode === 'endless') {
                // 单人无限模式：玩家（蓝方，固定先手）自定义卡组；敌方不出牌（空卡组）
                const p0Names = await showDeckBuilder('🔵 蓝方', 0);
                if (p0Names === 'back') { continue startGameLoop; }
                customDecks = { p0: p0Names, p1: [] };
                aiSide = 1;
                aiDifficulty = 'normal';
                await resetGame(p0Names, [], p0Equipments, p1Equipments, { mode: 'endless' });
            } else if (gameMode === 'custom') {
                // 蓝方选卡
                const p0Names = await showDeckBuilder('🔵 蓝方', 0);
                if (p0Names === 'back') { continue startGameLoop; } // 返回模式选择（原 return startGame()）
                // 提示切换玩家
                await showMessage(t('msg.handoff'));
                // 红方选卡
                const p1Names = await showDeckBuilder('🔴 红方', 1);
                if (p1Names === 'back') { continue startGameLoop; } // 返回模式选择（原 return startGame()）
                customDecks = { p0: p0Names, p1: p1Names };
                await resetGame(p0Names, p1Names, p0Equipments, p1Equipments);
            } else {
                customDecks = null;
                await resetGame(null, null, p0Equipments, p1Equipments);
            }
            break; // 对局已开始，退出外层循环
        }
    }

    // ========== 远程联机流程 ==========
    async function startOnlineGame() {
        networkOnDisconnect = null;  // 进入联机流程前清理残留回调，防止上次对局未消费的回调干扰本次
        const setup = await showOnlineSetup();
        if (!setup) return;
        if (setup.role === 'host') {
            // 主机：按房主选择的卡组模式与阵营初始化游戏，推送开局快照
            aiSide = -1;
            gameMode = 'online';
            const allEquipments = EQUIPMENT_LIBRARY.map(e => e.id);
            if (setup.deckMode === 'custom') {
                // 自定义卡组：双方连接后进入卡组构建等待室，双方确定后主机开局（p0=房主卡组，p1=客机卡组）
                const cards = await showDeckLobbyHost(setup.hostSide);
                if (!cards) {
                    if (typeof networkActive === 'function' && networkActive()) networkDisconnect('已取消自定义卡组对局');
                    return;
                }
                customDecks = { p0: cards.p0, p1: cards.p1 };
                await resetGame(cards.p0, cards.p1, allEquipments, allEquipments);
                // v19.20：双方都确定后，主机在 resetGame 完成后再发“已开局”信号。
                // 客机等待室只认这个信号 + 随后的 state，避免主机开局前的中间快照把客机提前踢出等待室。
                if (typeof networkSendDeckState === 'function') {
                    networkSendDeckState({ deckMode: 'custom', p0Ready: true, p1Ready: true, started: true });
                    if (typeof networkMarkDirty === 'function') networkMarkDirty();
                    setTimeout(() => {
                        try {
                            if (typeof networkActive === 'function' && networkActive()) {
                                networkSendDeckState({ deckMode: 'custom', p0Ready: true, p1Ready: true, started: true });
                            }
                        } catch (e) {}
                    }, 300);
                }
            } else {
                // 全卡池：双方共享同一卡池
                customDecks = null;
                await resetGame(null, null, allEquipments, allEquipments);
            }
            // 等待联机结束（断线/退出/游戏结束回调）
            await new Promise((resolve) => { networkOnDisconnect = resolve; });
            networkOnDisconnect = null;
        } else {
            // 客机（加入者）：已收到 init 快照，等待联机结束
            aiSide = -1;
            gameMode = 'online';
            // 注意：不要置 customDecks = null——init 消息已同步主机下发的 cd（预设卡组时客机需本地计算卡池视图）
            const guestSide = networkGuestSide();
            if (setup.deckMode === 'custom') {
                // 自定义卡组：进卡组构建等待室（内部等待主机开局快照 init，收到后自动进入游戏）
                await showDeckLobbyGuest();
            } else {
                // 全卡池：等主机开局快照（init）
                await waitForNetworkGameStart();
            }
            addLog(trText(`🌐 联机开始！你是${guestSide === 0 ? '蓝方（先手）' : '红方（后手）'}（加入者）。`, `🌐 Online start! you is ${guestSide === 0 ? '蓝方（先手）' : '红方（后手）'} (joiner).`));
            showToast(trText(`🌐 联机开始`, `🌐 Online start`));
            await new Promise((resolve) => { networkOnDisconnect = resolve; });
            networkOnDisconnect = null;
        }
    }
    // 客机等待主机开局快照（init）：已到达则立即返回，否则挂起等待
    function waitForNetworkGameStart() {
        return new Promise((resolve) => {
            if (typeof networkInitReceived !== 'undefined' && networkInitReceived) { resolve(); return; }
            const prev = networkOnGameStart;
            networkOnGameStart = () => { networkOnGameStart = prev; resolve(); };
        });
    }

    startGame();
