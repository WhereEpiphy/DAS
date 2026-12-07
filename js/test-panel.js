// ========== 测试模式面板（测试添加卡/测试对局）==========
// 本地正式版可移除本文件（不加载则测试模式不可用）

    // ========== 测试模式「添加手牌」共用实现（v18.72）==========
    // 原测试面板点击卡牌的加牌逻辑原样抽出，测试面板点击与「中键静默拷贝」共用同一套规则：
    //  ①加入的卡一律带 _fromTestPanel（生成牌：不进卡池；死亡/弃牌/爆牌只销毁不回池，见 game-state.js / battle-death.js）；
    //  ②手牌已满（>= handMax）时自动弃掉最旧一张——测试卡直接销毁，卡池牌清空禁用状态后洗回该方卡池；
    //  ③同步修正 selectedCardIdx，避免手牌删除后选中下标错位（与旧逻辑一致）；
    //  ④拷贝时清掉原卡上的「禁用」类临时状态（disabled / disabledBy / disabledTurns），新卡不继承被禁施法者；
    //  ⑤opts.silent=true 时不弹 toast、不写战报（中键静默拷贝用），状态变更与 false 时完全一致。
    // side：加入哪一方手牌（0 蓝 / 1 红）；返回 true 表示已成功加入手牌。
    function testAddCardToHand(card, side, opts) {
        const o = opts || {};
        if (!card || typeof card !== 'object' || typeof card.name !== 'string' || !card.name) return false;
        if (typeof gameState === 'undefined' || !gameState || !gameState.players) return false;
        if (side !== 0 && side !== 1) return false;
        const player = gameState.players[side];
        if (!player || !Array.isArray(player.hand)) return false;
        const handMax = (typeof player.handMax === 'number') ? player.handMax : 6;
        const newCard = { ...card, disabled: false, disabledBy: null, disabledTurns: 0, _fromTestPanel: true };
        if (player.hand.length >= handMax) {
            const discarded = player.hand.shift();
            if (discarded) {
                if (!discarded._fromTestPanel) {
                    const cardCopy = { ...discarded };
                    delete cardCopy._fromTestPanel;
                    cardCopy.disabled = false;
                    cardCopy.disabledBy = null;
                    cardCopy.disabledTurns = 0;
                    if (Array.isArray(player.deck)) {
                        player.deck.push(cardCopy);
                        if (typeof shuffleDeck === 'function') shuffleDeck(side);
                    }
                }
                if (!o.silent) {
                    addLog(trText(`[测试] 手牌已满，自动弃掉 ${discarded.name} 以便添加 ${card.name}`, `[Test] hand is full, auto-discard ${discarded.name} so that add ${card.name}`));
                    showToast(trText(`⚠️ 手牌满，自动弃掉 ${discarded.name}`, `⚠️ hand full, auto-discard ${discarded.name}`));
                }
            }
            if (gameState.selectedCardIdx === 0) gameState.selectedCardIdx = -1;
            else if (gameState.selectedCardIdx > 0) gameState.selectedCardIdx--;
        }
        player.hand.push(newCard);
        if (!o.silent) {
            addLog(trText(`[测试] 为${side===0?"蓝方":"红方"}添加手牌: ${card.name}`, `[Test] is ${side===0?"蓝方":"红方"} Add Cards: ${card.name}`));
            showToast(trText(`🧪 添加手牌: ${card.name}`, `🧪 Add Cards: ${card.name}`));
        }
        if (typeof renderUI === 'function') renderUI();
        return true;
    }

    function openTestPanel() {
        if (gameMode === 'roguelike') { showToast('试炼塔模式下测试模式不可用'); return; }
        // 开发者验证门禁：未完成验证无法使用测试模式
        if (typeof devIsVerified === 'function' && !devIsVerified()) {
            showToast(trText('🔐 请先完成开发者验证（模式选择页右上角「开发者验证」）', '🔐 Please complete Developer Verification first (top-right of the mode select screen)'));
            if (typeof openDevAuthPanel === 'function') openDevAuthPanel();
            return;
        }
        if (gameMode === 'custom') { showToast(trText('自定义卡组模式下测试模式不可用', "Test Mode unavailable in Custom Deck mode")); return; }
        if (gameMode === 'ai') { showToast(trText('人机对战模式下测试模式不可用', "Test Mode unavailable in VS AI mode")); return; }
        if (tutorialState && tutorialState.active) { showToast(trText('新手教程中测试模式不可用', "Test Mode unavailable during the tutorial")); return; }
        if (networkActive()) { showLocalToast(trText('🌐 远程联机中测试模式不可用', "🌐 Test Mode unavailable during online play")); return; }
        if (testPanelOverlay) {
            testPanelOverlay.remove();
            testPanelOverlay = null;
            return;
        }
        // 测试模式污染：本局已使用测试工具（无限费/添加手牌等），即使后续关闭也保持 true，禁止上传分数
        if (gameState) gameState.isTestMode = true;
        const overlay = document.createElement('div');
        overlay.className = 'test-panel-overlay';
        overlay.id = 'testPanelOverlay';
        const panel = document.createElement('div');
        panel.className = 'test-panel';
        panel.innerHTML = translateText(`
            <h3>🧪 测试模式</h3>
            <div class="test-group">
                <h4>调试工具</h4>
                <div class="test-row">
                    <button class="test-btn" id="testClearUnits">🧹 清除所有单位</button>
                    <button class="test-btn" id="testToggleInfiniteMana" style="background:#b85c00;">💰 无限费: OFF</button>
                </div>
                <div class="test-group">
                    <h4>添加手牌</h4>
                    <div class="test-grade-buttons">
                        <button class="test-grade-btn active" data-grade="all">全部</button>
                        <button class="test-grade-btn" data-grade="1">⭐ 1级</button>
                        <button class="test-grade-btn" data-grade="2">⭐⭐ 2级</button>
                        <button class="test-grade-btn" data-grade="3">⭐⭐⭐ 3级</button>
                    </div>
                    <input type="text" class="test-card-search" placeholder="🔍 搜索" id="testCardSearch">
                    <div class="test-card-grid" id="testCardGrid"></div>
                </div>
            </div>
        `);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        testPanelOverlay = overlay;

        // 标题固定：内容区（调试工具/添加手牌）包入滚动容器，h3 与右上角 ✕ 不随滚动消失
        const testBody = document.createElement('div');
        testBody.className = 'test-panel-body';
        [...panel.children].forEach(ch => { if (ch.tagName !== 'H3') testBody.appendChild(ch); });
        panel.appendChild(testBody);

        // 右上角 ✕ 关闭（与排行榜/管理面板一致）
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        const toggleBtn = document.getElementById('testToggleInfiniteMana');
        function updateToggleBtn() {
            toggleBtn.innerText = translateText(infiniteManaEnabled ? "💰 无限费: ON" : "💰 无限费: OFF");
            toggleBtn.style.background = infiniteManaEnabled ? "#2c6e6e" : "#b85c00";
        }
        updateToggleBtn();
        document.getElementById('testToggleInfiniteMana').onclick = () => {
            infiniteManaEnabled = !infiniteManaEnabled;
            updateToggleBtn();
            if (infiniteManaEnabled) {
                gameState.players[0].mana = gameState.players[0].manaMax;
                gameState.players[1].mana = gameState.players[1].manaMax;
                showToast(trText(`无限费模式已开启，费用已满`, `Unlimited mana mode ON, mana maxed`));
                addLog(trText(`无限费模式开启，双方费用设为15`, `Unlimited Mana mode enabled, both sides cost set to 15`));
            } else {
                showToast(trText(`无限费模式已关闭`, `Unlimited mana mode OFF`));
                addLog(trText(`无限费模式关闭`, `Unlimited Mana mode Close`));
            }
            renderUI();
        };
        document.getElementById('testClearUnits').onclick = () => {
            gameState.units = [];
            addLog(trText(`[测试] 清除所有单位`, `[Test] Clear All Units`));
            showToast(trText(`🧹 所有单位已清除`, `🧹 All units cleared`));
            renderUI();
        };
        const cardGrid = document.getElementById('testCardGrid');
        const cardSearch = document.getElementById('testCardSearch');
        let currentTestGrade = 'all';
        function renderCardGrid(filter = '') {
            cardGrid.innerHTML = '';
            let filtered = CARD_LIBRARY.filter(c => {
                if (currentTestGrade !== 'all' && c.grade != currentTestGrade) return false;
                if (filter && !c.name.toLowerCase().includes(filter.toLowerCase())) return false;
                return true;
            });
            // 排序：等级↑ → 费用↑ → 名称
            filtered.sort((a,b) => a.name.localeCompare(b.name, 'zh'));
            filtered.forEach(card => {
                const cardDiv = document.createElement('div');
                cardDiv.className = 'test-card-item';
                const gradeStars = '⭐'.repeat(card.grade);
                cardDiv.innerHTML = translateText(`<b>${escapeHtml(card.name)}</b><br><span style="font-size:11px;color:#9a8a6a;">${gradeStars} 💰${card.cost} ❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 🏃${card.speed}${card.extraAttacks ? ' ⚔️×' + (1 + card.extraAttacks) : ''}</span>`);
                cardDiv.onclick = () => {
                    // v18.72：加牌逻辑收敛到 testAddCardToHand（中键静默拷贝复用同一实现）；
                    // 面板点击保持原有反馈（toast + 战报），行为与旧版一致。
                    testAddCardToHand(card, gameState.turn);
                };
                cardGrid.appendChild(cardDiv);
            });
        }
        cardSearch.oninput = (e) => renderCardGrid(e.target.value);
        renderCardGrid();
        // 等级筛选按钮
        const gradeBtns = panel.querySelectorAll('.test-grade-btn');
        gradeBtns.forEach(btn => {
            btn.onclick = () => {
                gradeBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentTestGrade = btn.getAttribute('data-grade');
                renderCardGrid(cardSearch.value);
            };
        });
        closeBtn.onclick = () => {
            overlay.remove();
            testPanelOverlay = null;
            if (typeof releaseModalLockIfNoOverlay === 'function') releaseModalLockIfNoOverlay();
        };
    }

    // ========== 中键静默拷贝测试卡（v18.72，v18.73 扩展图鉴）==========
    // 玩家手牌 / 预牌堆（双方）/ 敌方手牌 / 场上单位 / 图鉴（含图鉴详情）：鼠标中键按下时，
    //  ①静默校验：开发者验证通过 && 本局测试模式已开启（gameState.isTestMode）；
    //  ②满足 → 复用 testAddCardToHand 把「被中键的那张卡」复制一张进本机手牌（silent：不弹 toast、不写战报）；
    //  ③不满足 → 没有任何返回（不弹提示、不写日志、不打印控制台、不改状态、也不拦截浏览器默认行为）。
    // 说明：测试面板是 z=3000 的全屏浮层，面板打开时点不到底下的卡牌；因此「测试模式已开启」沿用与
    //      测试面板一致的污染标志 gameState.isTestMode（本局打开过测试面板即视为开启，关掉面板后仍然有效），
    //      startGame 新开局会把它重置为 false，与「本局测试模式」口径一致。
    // 卡牌对象来源：ui.js / ui-overlay.js 渲染时为手牌/敌方手牌/预牌堆/图鉴卡元素挂 __testCopyCard 直引（避免用下标）；
    //      场上单位按 data-unit-id 找回单位，再按卡名取 CARD_LIBRARY 定义（龙兵等 token 也有定义，与测试面板列表一致）；
    //      图鉴详情只有「由图鉴打开」时才挂钩子（卡池详情、单位右键详情不参与）。
    function testMiddleCopyDevVerified() {
        if (typeof devIsVerified !== 'function') return false;
        try { return !!devIsVerified(); } catch (e) { return false; }
    }
    function testMiddleCopyTestModeOn() {
        if (typeof gameState === 'undefined' || !gameState) return false;
        if (gameState.isTestMode !== true) return false;   // 静默判定：本局测试模式是否已开启
        if (!gameState.players || (gameState.turn !== 0 && gameState.turn !== 1)) return false;
        return true;
    }
    // 本机手牌阵营：与手牌区展示同源（联机=网络阵营 / 人机=人类一侧 / 热座=当前回合方）
    function testMiddleCopyLocalSide() {
        if (typeof getLocalSide === 'function') {
            try {
                const s = getLocalSide();
                if (s === 0 || s === 1) return s;
            } catch (e) { /* 回退下面 */ }
        }
        return (gameState && gameState.turn === 1) ? 1 : 0;
    }
    // 把中键命中的 DOM 解析成「要拷贝的卡」；解析不到（非四个区域 / 龙兵以外无定义 / 数据错位）返回 null
    function testMiddleCopyResolve(target) {
        if (!target || typeof target.closest !== 'function') return null;
        if (target.closest('button')) return null;   // 卡面上的「弃 / 用」按钮不参与
        const asCard = (el) => (el && el.__testCopyCard && typeof el.__testCopyCard.name === 'string' && el.__testCopyCard.name) ? el.__testCopyCard : null;
        // 玩家手牌
        const handEl = target.closest('#handCards .card');
        if (handEl) return asCard(handEl);
        // 敌方手牌
        const enemyEl = target.closest('#enemyHandCards .card');
        if (enemyEl) return asCard(enemyEl);
        // 预牌堆（两排都会展示；按所在容器 #prepoolList0 / #prepoolList1 判阵营，但拷贝目标始终是本机手牌）
        const prepoolEl = target.closest('.prepool-list .prepool-card');
        if (prepoolEl) return asCard(prepoolEl);
        // 图鉴卡牌格（#pokedexGrid 只在图鉴；卡池用 #poolGrid，其卡片没有钩子 → 静默跳过）
        const codexCardEl = target.closest('.pokedex-overlay #pokedexGrid .pokedex-card');
        if (codexCardEl) return asCard(codexCardEl);
        // 图鉴详情（仅由图鉴打开的详情才有钩子；卡池详情 / 单位右键详情无钩子）
        const codexDetailEl = target.closest('.pokedex-detail-overlay .pokedex-detail-panel');
        if (codexDetailEl) return asCard(codexDetailEl);
        // 场上单位
        const unitEl = target.closest('#gameGrid .unit');
        if (unitEl) {
            const rawId = unitEl.getAttribute ? unitEl.getAttribute('data-unit-id') : null;
            const unitId = Number(rawId);
            if (rawId === null || !isFinite(unitId)) return null;
            const unit = (gameState.units || []).find(u => u.id === unitId);
            if (!unit || typeof unit.cardName !== 'string' || !unit.cardName) return null;
            const lib = (typeof CARD_LIBRARY !== 'undefined' && Array.isArray(CARD_LIBRARY)) ? CARD_LIBRARY : [];
            return lib.find(c => c.name === unit.cardName) || null;
        }
        return null;
    }
    // 中键入口：返回 true 表示已拷贝（调用方据此拦截浏览器默认的「中键自动滚动」）
    function testMiddleCopyHandle(ev) {
        if (!ev || ev.button !== 1) return false;                    // 仅中键
        if (!testMiddleCopyTestModeOn()) return false;               // 静默：测试模式未开启
        if (!testMiddleCopyDevVerified()) return false;              // 静默：未完成开发者验证
        const card = testMiddleCopyResolve(ev.target);
        if (!card) return false;
        return testAddCardToHand(card, testMiddleCopyLocalSide(), { silent: true });
    }
    // 捕获阶段监听：卡面/单位自身的 mousedown 处理不会吃掉事件；仅在真正拷贝成功时拦截默认行为，
    // 未验证/未开启测试模式时完全静默（连浏览器默认行为都不改，维持原有手感）。
    if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
        document.addEventListener('mousedown', (ev) => {
            if (!ev || ev.button !== 1) return;
            try {
                if (testMiddleCopyHandle(ev)) {
                    if (typeof ev.preventDefault === 'function') ev.preventDefault();
                }
            } catch (err) { /* 静默：测试工具异常绝不影响对局 */ }
        }, true);
    }