// ========== 回合流程与结算（从 game-flow.js 拆分）==========
// startTurn / showPrepickPanel / discardForNewCards2 / 投降/求和 / showSelect / showConfirm / endTurn
    // v16.65：startTurn 外包一层——标记「回合开始自动结算」期间，toast 仍需同步给客机
    // （主机在客机回合等待时，客机自己的回合开始事件如蓄力释放/复活等不会被网络层误当成“乱点提示”丢弃）
    async function startTurn(side) {
        if (typeof networkTurnSetupBegin === 'function') networkTurnSetupBegin();
        try {
            // v18.98：回合切换横幅——回合结束切到另一方时醒目提示「现在轮到谁」。
            // 放在包装层覆盖所有路径：开局首回合（decks.js 直调）、endTurn 切换、AI 切换、兜底强制切换；
            // 此时 networkTurnSetupDepth>0，横幅 fx 不会被「主机等待客机回合」门控拦截，可同步给客机。
            if (typeof showTurnBanner === 'function' && gameState) {
                const bannerTurnCount = (gameState.matchStats && gameState.matchStats.turnCount) || 0;
                showTurnBanner(side, Math.ceil((bannerTurnCount + 1) / 2));
            }
            // v19.6 东风破：重置本方本回合击杀计数，并记录回合开始时敌方在场单位数（「至少一半」基准）
            if (gameState && gameState.matchStats) {
                const ms = gameState.matchStats;
                if (!ms.turnKills) ms.turnKills = {0: 0, 1: 0};
                if (!ms.enemyAtTurnStart) ms.enemyAtTurnStart = {0: 0, 1: 0};
                ms.turnKills[side] = 0;
                ms.enemyAtTurnStart[side] = (gameState.units || []).filter(u => u.side === 1 - side && u.life > 0 && !u.pendingRevive && !u.isMirror).length;
            }
            return await _startTurnBody(side);
        }
        finally { if (typeof networkTurnSetupEnd === 'function') networkTurnSetupEnd(); }
    }
    // v16.89：蓄力回合开始的「继续蓄力 / 释放」选择不能被残留的弹窗锁吞掉。
    // 手机切后台/长时间挂起后，旧弹窗的 Promise 可能不再 resolve，而 DOM 里已经没有任何弹窗，
    // 但 gameState.isModalOpen 仍为 true；showSelect 会直接 return -1，调用方按「取消/跳过」默认释放蓄力，
    // 表现为「没有弹窗，直接释放」。这里只在确认没有真实弹窗 DOM 时自愈锁，再强制弹给人类。
    function hasOpenModalOverlay() {
        if (typeof hasBlockingOverlayDom === 'function') return hasBlockingOverlayDom();
        if (typeof document === 'undefined' || !document.querySelector) return false;
        return !!document.querySelector('.custom-modal,.modal-overlay,.mode-select-overlay,.deck-builder-panel,.prepick-overlay,.discard-overlay,.recap-overlay,.tutorial-overlay,.pokedex-overlay,.pool-overlay,.rank-overlay,.rank-modal,.test-panel,.dev-auth-overlay,.equip-overlay,.equipment-shop-overlay,.confirm-overlay,.select-overlay');
    }
    async function showTurnChargeChoice(options, title) {
        isModalLockedByRealOverlay();   // v18.55：只在 DOM 里确实没有弹窗时自愈残留锁
        return await showSelect(options, title, { forceShow: true });
    }

    // ========== 牧师·九宫格治疗（v16.93） ==========
    // 每个我方回合开始时，每个存活牧师给「自身所在格及周围 3×3 九宫格」内所有友方（不含自己）各恢复1生命。
    // 边界：满血/禁疗/麻木者/待复活/已离场/镜像不治疗；同化者加到共享生命池；不超生命上限；实际治疗才记战报/助攻。
    // 多个牧师各自触发（同格/相邻可叠加）；治疗只发生在回合开始，不因放置或移动立即触发。
    function priestAuraHeal(side) {
        for (const priest of [...gameState.units]) {
            if (!priest || priest.side !== side || priest.cardName !== "牧师" || priest.life <= 0 || priest.pendingRevive) continue;
            let healed = 0;
            for (const t of gameState.units) {
                if (!t || t === priest || t.side !== side || t.life <= 0 || t.pendingRevive || t.isMirror) continue;
                if (Math.abs(t.row - priest.row) > 1 || Math.abs(t.col - priest.col) > 1) continue;
                if (t.noHeal || t.cardName === "麻木者") continue;
                if (t.isAssimilator) {
                    const maxPool = gameState.assimilatorMaxHp[t.side] || 0;
                    const pool = gameState.assimilatorHp[t.side] || 0;
                    if (maxPool <= 0 || pool >= maxPool) continue;
                    gameState.assimilatorHp[t.side] = Math.min(maxPool, pool + 1);
                    syncAssimilators(t.side);
                    healed++;
                    showFloatText(t.row, t.col, '+1', 'heal');
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', priest, t);
                } else {
                    const maxLife = t.maxLife || (CARD_LIBRARY.find(c => c.name === t.cardName)?.life || t.life);
                    if (t.life >= maxLife) continue;
                    t.life = Math.min(maxLife, t.life + 1);
                    healed++;
                    showFloatText(t.row, t.col, '+1', 'heal');
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', priest, t);
                }
            }
            if (healed > 0) {
                addLog(trText(`🩹 ${priest.cardName} 的九宫格治疗：${healed} 名友方恢复1点生命`, `🩹 ${priest.cardName}'s 3x3 healing: ${healed} allies recover 1 HP`));
            }
        }
    }

    // ========== 天龙座·龙焰结算（v18.91 从 startTurn 抽出为独立函数，行为不变，便于回归测试）==========
    // 天龙座自己方回合开始：对所在格及周围八格内带龙焰的敌方造成2真伤，再对周围八格未带龙焰敌方造成1真伤并标记龙焰（永久）。
    // 多龙不叠加：同一敌方本回合只被结算一次（无论几只龙环绕，带龙焰只吃2真伤一次）。
    // v18.91：双鱼座无法被命中——灼烧/烙印两段都跳过（不尝试伤害、不挂标记、不写日志；含旧档遗留龙焰标记）。
    async function resolveDragonFlame(side) {
        const flameProcessedIds = new Set();
        for (let u of [...gameState.units]) {
            if (u.cardName === "天龙座" && u.side === side && u.life > 0) {
                const inAura = (x) => Math.abs(x.row - u.row) <= 1 && Math.abs(x.col - u.col) <= 1 && x.side !== u.side && x.life > 0 && !x.isMirror;
                const auraEnemies = gameState.units.filter(x => inAura(x));
                // 先对已带龙焰的周围敌方造成2真伤（本次新标记的下回合才吃2真伤）；多龙环绕时同一敌方只吃一次2
                for (const e of auraEnemies) {
                    if (isPisces(e)) continue;  // v18.91：双鱼座无法被命中
                    if (!e.dragonFlame || flameProcessedIds.has(e.id)) continue;
                    flameProcessedIds.add(e.id);
                    const src = { cardName: "天龙座", side: u.side, dmgType: "⚔️", id: u.id, life: u.life, fromSkill: true };  // 带 life：灼烧击杀计入连杀悬赏（resolveKillRewards 要求 source.life>0）
                    await applyDamageWithSource(e, 2, src, true, "⚔️");
                    // v18.57：伤害行已由 applyDamageWithSource 输出，龙焰只保留状态/机制说明，不重复数字。
                }
                // 再对周围八格内未带龙焰的敌方造成1真伤并标记（已带龙焰的已在上方吃2真伤；多龙环绕时同一敌方只标记一次）
                for (const e of auraEnemies) {
                    if (isPisces(e)) continue;  // v18.91：双鱼座无法被命中——不烙龙焰
                    if (e.dragonFlame || flameProcessedIds.has(e.id)) continue;
                    if (e.absoluteImmunityTurns > 0 || e.invincibleTurns > 0) continue;  // 绝对免疫/无敌期间不烙龙焰（免疫结束前不被打标记）
                    flameProcessedIds.add(e.id);
                    const src = { cardName: "天龙座", side: u.side, dmgType: "⚔️", id: u.id, life: u.life, fromSkill: true };  // 带 life：灼烧击杀计入连杀悬赏
                    await applyDamageWithSource(e, 1, src, true, "⚔️");
                    if (gameState.units.some(x => x.id === e.id)) {
                        e.dragonFlame = true;
                        addLog(trText(`🐉 龙焰标记 ${e.cardName}（之后每个天龙座回合开始受 2 点真伤）`, `🐉 Dragon Flame marks ${e.cardName} (2 true damage each Dragon turn start)`));
                        // 助攻埋点（类型3·控制）：龙焰是持续真伤负面标记
                        if (typeof recordAssistEvent === 'function') recordAssistEvent('control', u, e);
                    }
                }
                renderUI();
            }
        }
    }

    async function _startTurnBody(side) {
        // v16.45：进入人类回合先释放 AI 行动锁。AI 回合的 endTurn 内部（确认/预牌/弃牌）仍需要
        // aiActing=true 来自动完成；但一旦切到人类，人类的蓄力选择/预牌选择/防御弹窗必须归人类，
        // 否则 showSelectLocal 会把它们当成 AI 决策自动选 0（表现为「AI 替玩家继续蓄力」）。
        if (!aiOwnsSide(side)) aiActing = false;
        // 试炼塔单层限时：到点仍未攻破敌城即判本层失败（消耗一次复活 / 无复活则进结算）
        const isTrialTowerMode = (typeof gameMode !== 'undefined' && gameMode === 'roguelike')
            || (gameState && gameState.mode === 'roguelike');
        if (isTrialTowerMode && gameState.matchStats
            && typeof ROGUELIKE_ROUND_LIMIT !== 'undefined'
            && gameState.matchStats.turnCount >= ROGUELIKE_ROUND_LIMIT * 2) {
            addLog(trText(`⏳ 试炼塔限时结束（${ROGUELIKE_ROUND_LIMIT} 大回合），未能攻破敌城。`, `⏳ Trial Tower time limit reached (${ROGUELIKE_ROUND_LIMIT} big rounds), enemy base not destroyed.`));
            await finalizeGame(1);
            return;
        }
        // v16.35：回合分界条移到 startTurn 开头——开局首回合（decks.js 直接调 startTurn(0)，不走 endTurn）也能有分界条，且分界条先于本回合小回合日志（原在 endTurn 中于 startTurn 之后记录，顺序颠倒）
        // v18.57：分界条与下方的「小回合开始，费用 +N…」原为同一时刻的两行重复描述，合并为一行：
        // 大回合号 + 阵营 + 费用变化/剩余 + 阶段（加速/极速/死亡/无限模式）。仍以 ^===== 开头，分隔条/战斗过滤依赖不变。
        {
            const rawTurnCount = (gameState.matchStats && gameState.matchStats.turnCount) || 0;
            const headerTurnCount = rawTurnCount + 1;
            const headerBigRound = Math.ceil(headerTurnCount / 2);
            const headerDeathRound = headerBigRound >= ENDGAME.DEATH_ROUND_START
                && !['endless', 'roguelike'].includes(gameState.mode);
            let headerMana;
            if (!infiniteManaEnabled) {
                const headerGain = headerDeathRound ? 0 : (gameState.mode === 'endless' ? 2 : (headerBigRound >= 6 ? 2 : 1));
                const headerAfter = Math.min(gameState.players[side].mana + headerGain, gameState.players[side].manaMax);
                headerMana = `费用 +${headerGain}（${headerAfter}/${gameState.players[side].manaMax}）`;
                if (headerDeathRound) headerMana += ' · 死亡回合';
                else if (gameState.mode === 'endless') headerMana += ' · 无限模式';
                else if (headerBigRound >= 13) headerMana += ' · 极速';
                else if (headerBigRound >= 6) headerMana += ' · 加速';
            } else {
                headerMana = `费用：无限（${gameState.players[side].manaMax}）`;
            }
            addLog(trText(`===== 第${headerBigRound}大回合 · ${side === 0 ? "蓝方" : "红方"} 回合 · ${headerMana} =====`,
                `===== big round ${headerBigRound} · ${side === 0 ? "blue" : "red"} turn · ${headerMana} =====`));
        }
        // 回合计数（用于复盘统计）
        if (gameState.matchStats) {
            gameState.matchStats.turnCount++;
            // 助攻事件生命周期（v16.90）：必须在回合数自增之后清理，仅保留最近 5 个小回合的事件。
            if (typeof pruneAssistEvents === 'function') pruneAssistEvents(gameState.matchStats.turnCount);
        }
        // 每方回合计数（涅墨西斯因果狙击按「我方回合开始」触发）
        // v16.30：先初始化再自增（原实现「先自增、后判 undefined 初始化」会吞掉第一回合的计数）
        if (!gameState.sideTurnCount) gameState.sideTurnCount = {0: 0, 1: 0};
        gameState.sideTurnCount[side]++;
        // v16.62：回合准备阶段标记——下方蓄力结算/狙击结算/复活等可能触发 recheckAllWeaponSmithBuffs，
        // 先不让它发放武器商加成，等攻击次数刷新后由武器商段统一发放一次。
        gameState.weaponSmithPrep = true;
        // 涅墨西斯·因果狙击：检查锁定触发回合
        if (typeof resolveNemesisSnipes === 'function') { try { await resolveNemesisSnipes(side); } catch (e) { console.error('因果狙击结算失败:', e); } }
        const bigRound = Math.ceil(gameState.matchStats.turnCount / 2);
        if (gameState.mode === 'roguelike') roguelikeApplyEnrage(bigRound);
        const isDeathRound = bigRound >= ENDGAME.DEATH_ROUND_START && !['endless', 'roguelike'].includes(gameState.mode);
        // 双剑：新回合开始先解除「横扫已释放」限制（该限制只覆盖释放当回合；本回合稍后会重新置位）
        for (let u of gameState.units) if (u.side === side && u.dualswordReleaseTurn) u.dualswordReleaseTurn = false;
        // v16.43：死亡回合不再「一触发就判平」——先累计无进展大回合，再走「预警 → 宽限 → 结算」。
        // 只在蓝方回合开始推进计数（每个大回合一次），避免每小回合重复累计。
        if (isDeathRound && side === 0) {
            trackDeathRoundNoProgress(bigRound);
        }
        // 硬性回合上限 / 死亡回合：返回结算结果时才真正结束；否则仅更新预警并继续对局。
        if (isDeathRound) {
            const endgame = evaluateEndgame(side, bigRound);
            if (endgame) {
                await finishEndgameByJudgement(endgame);
                return;
            }
            // 死亡回合存活（双方仍可击败对方本体）：开放投降/求和操作
            gameState.deathRoundActive = true;
        }
        // 国王征税：先根据上个大回合的受伤记录计算本回合修正，再记录日志（保证日志与实际扣费一致）
        // v18.41：旧档/试炼塔状态可能缺这两个字段，直接赋值会 TypeError 导致 AI 结束回合卡死
        if (!gameState.kingCostMod) gameState.kingCostMod = { 0: 0, 1: 0 };
        if (!gameState.kingDamagedCount) gameState.kingDamagedCount = { 0: false, 1: false };
        const kingAlive = gameState.units.some(u => u.side === side && u.cardName === "国王" && u.life > 0);
        gameState.kingCostMod[side] = kingAlive ? (gameState.kingDamagedCount[side] ? 1 : -1) : 0;
        gameState.kingDamagedCount[side] = false;
        const kingCostMod = gameState.kingCostMod[side];
        if (kingCostMod !== 0) {
            addLog(trText(`👑 国王征税：本回合手牌费用${kingCostMod > 0 ? '+' + kingCostMod : kingCostMod}`, `👑 King tax: this turn hand cost ${kingCostMod > 0 ? '+' + kingCostMod : kingCostMod}`));
        }
        // 重置本回合被攻击记录
        gameState.attackedEnemyIds = [];
        // 四眼仔干扰：检查对方是否有激活的行动干扰，若有则本方第一次有效行动将被无效化
        // 修复：一次清空所有激活的干扰（多个四眼仔同时开技能时，第二个 active 不应残留到再下一个敌方回合）
        const opponent = 1 - side;
        const jammerUnits = gameState.units.filter(u => u.side === opponent && u.nerdJamActive);
        if (jammerUnits.length > 0) {
            for (const j of jammerUnits) j.nerdJamActive = false;
            gameState.nerdJamPending[side] = true;
            addLog(trText(`👓 四眼仔的行动干扰生效！${side === 0 ? "蓝方" : "红方"}本回合第一次有效操作（移动/攻击/技能/换位/回绫罗/碎镜等）将被无效化（无效操作不触发）！`, `👓 Four-Eyes Action Jam takes effect! ${side === 0 ? "Blue" : "Red"} this turn first valid operation (move/attack/skill/swap/recall Ling Luo/Shattered Mirror, etc.) will be negated (invalid attempts do not trigger it)!`));
            showToast(trText(`👓 行动干扰！本回合第一次有效操作将被无效化`, `👓 Action Jam! this turn first valid operation will be negated`));
        }
        if (!infiniteManaEnabled) {
            const manaGain = isDeathRound ? 0 : (gameState.mode === 'endless' ? 2 : (bigRound >= 6 ? 2 : 1));
            let newMana = gameState.players[side].mana + manaGain;
            if (newMana > gameState.players[side].manaMax) newMana = gameState.players[side].manaMax;
            gameState.players[side].mana = newMana;
            statAdd(side, 'energyGained', manaGain);
            // v18.57：费用变化并入上方回合标题（原「玩家X 小回合开始，费用 +N，当前 N 费」独立一行与标题重复），此处不再重复写战报。
        } else {
            gameState.players[0].mana = gameState.players[0].manaMax;
            gameState.players[1].mana = gameState.players[1].manaMax;
            // v18.57：无限费说明并入回合标题的「无限费 N」，不再单独写一行。
        }
        // ── 装备系统：复活甲复活 + 回合开始装备效果 ──
        revivePendingUnits(side);
        revivePhoenixUnits(side);  // 凤凰座涅槃：下个我方回合开始在城池复活（城池已满也可复活，保留装备）
        if (typeof syncCarriedBindings === 'function') syncCarriedBindings();  // 飞马座驮起：小回合开始强制位置同步（死死绑定）
        onTurnStartEquipment(side);
        for (let u of gameState.units) if (u.side === side && u.cardName === "净化师") { purifyAllFriendly(side); break; }
        // ── 色欲者·回合开始：谄媚到期清除（该敌方已到自己的下个回合）、邪吻技能每回合重置、邪吻标记长期保留（仅清死单位悬空） ──
        // 谄媚 +1 持续：到目标敌方的下个回合开始扣1，再下个回合才真正清除（原「回合开始即清」导致受限回合没生效，少了一回合）
        if (gameState.flatter && gameState.flatter.length > 0) {
            gameState.flatter = gameState.flatter.filter(f => {
                if (f.enemySide !== side) return true;
                f.turnsLeft = (f.turnsLeft !== undefined ? f.turnsLeft : 2) - 1;
                return f.turnsLeft > 0;
            });
        }
        // 邪吻标记长期保留，但清理指向已死亡/离场单位的悬空标记（避免谄媚空耗判定到死单位）
        if (gameState.kissMarks && gameState.kissMarks.length > 0) {
            gameState.kissMarks = gameState.kissMarks.filter(k => gameState.units.some(u => u.id === k.unitId && u.life > 0));
        }
        for (let u of gameState.units) if (u.side === side && u.cardName === "色欲者") { u.lustKissUsedThisTurn = false; u.lustFlatterUsedThisTurn = false; }
        for (let u of gameState.units) if (u.side === side && u.cardName === "天鹅座") { u.swanSwitchUsedThisTurn = false; u.swanFormSkillUsedThisTurn = false; }  // 天鹅座：切换形态/雅歌哀歌每回合重置
        // 邪吻标记长期保留：不做「无色欲者时清除」判定，kissMarks 常驻（由 lustKiss 施放添加、转化时清理被转化单位的悬空标记）
        // 双剑延迟攻击决议
        if (gameState.dualswordDelayedAttacks && gameState.dualswordDelayedAttacks.length > 0) {
            for (let da of gameState.dualswordDelayedAttacks) {
                if (da.side === side) {
                    da.turnsLeft--;
                    if (da.turnsLeft === 0) {
                        // 清除横扫蓄力标记
                        const sweepCaster = gameState.units.find(u => u.id === da.fromUnitId && u.side === da.side);
                        if (sweepCaster) { sweepCaster.isSweepCharging = false; sweepCaster.dualswordReleaseTurn = true; addLog(trText(`⚔️ ${sweepCaster.cardName} 横扫蓄力完成（本回合不能再蓄力）`, `⚔️ ${sweepCaster.cardName} sweep charge complete (cannot charge again this turn)`)); }
                        gameState.dualswordAOEHighlight = null;
                        // 弱化检查：被弱化时延迟AOE伤害无效
                        if (sweepCaster && sweepCaster.weakenedTurns > 0) {
                            addLog(trText(`📉 ${sweepCaster.cardName} 被弱化，双剑延迟范围伤害无效！`, `📉 ${sweepCaster.cardName} was weakened, Twin Swords delayed area damage is negated!`));
                            showToast(trText(`📉 双剑横扫伤害无效`, `📉 Twin Swords sweep damage is negated`));
                            continue;
                        }
                        // 一次性加成在循环外计算一次（祭献/酒类/爱妃光环）
                        let sweepBaseBonus = 0;
                        if (sweepCaster) {
                            if (sweepCaster.tempAttackBonus > 0 && canApplyTempAttackBonus(sweepCaster)) sweepBaseBonus += sweepCaster.tempAttackBonus;
                            if (sweepCaster.nextAttackBonus > 0 && canApplyBonus(sweepCaster, 'magic')) { sweepBaseBonus += sweepCaster.nextAttackBonus; sweepCaster.nextAttackBonus = 0; }
                            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段（横扫按法伤结算）
                            sweepBaseBonus += applyBasicAttackFixedBonuses(sweepCaster, 0, 'magic', true);
                        }
                        const sweepShouldDouble = sweepCaster && sweepCaster.nextAttackDouble && canApplyBonus(sweepCaster, 'magic');
                        if (sweepShouldDouble) sweepCaster.nextAttackDouble = false;
                        // v18.57：每个目标的伤害由 applyDamageWithSource 统一写一行；这里只累计一次「横扫落下」汇总，
                        // 删除原来逐目标重复的「延迟范围攻击对 X 造成 N 点法伤」。
                        let sweepHits = 0, sweepTotal = 0;
                        for (let cell of da.cells) {
                            const enemies = gameState.units.filter(u => u.row === cell.row && u.col === cell.col && u.side !== da.side && u.life > 0);
                            for (let e of enemies) {
                                let dmg = sweepCaster ? sweepCaster.dmgValue : (CARD_LIBRARY.find(c => c.name === da.fromUnit)?.dmgValue || 4);
                                dmg += sweepBaseBonus;
                                if (sweepShouldDouble) dmg = dmg * 2;
                                const sweepSrc = sweepCaster ? { cardName: sweepCaster.cardName, side: sweepCaster.side, dmgType: "🔮", id: sweepCaster.id, fromSkill: true } : null;
                                beginAttackDamageAcc(sweepCaster ? sweepCaster.id : null, e.id);
                                await applyDamageWithSource(e, dmg, sweepSrc, false, "🔮");
                                const sweepDealt = takeAttackDamageAcc();  // 实际扣血（含星痕/傲慢等攻击侧修正）
                                sweepHits++;
                                sweepTotal += sweepDealt;
                            }
                        }
                        if (sweepHits > 0) {
                            addLog(trText(`⚔️ 双剑 横扫落下：命中 ${sweepHits} 个敌人，合计 ${sweepTotal} 点法伤`, `⚔️ Twin Swords sweep lands: hits ${sweepHits} enemies, ${sweepTotal} magic damage total`));
                        }
                    }
                }
            }
            gameState.dualswordDelayedAttacks = gameState.dualswordDelayedAttacks.filter(da => da.turnsLeft > 0);
        }
        // 费机被动：每回合给己方加1费（最多3次）
        for (let u of gameState.units) if (u.side === side && u.cardName === "费机" && (u.feijiBonusGiven || 0) < 3) {
            if (!infiniteManaEnabled) {
                const newMana = Math.min(gameState.players[side].manaMax, gameState.players[side].mana + 1);
                if (newMana !== gameState.players[side].mana) {
                    gameState.players[side].mana = newMana;
                    u.feijiBonusGiven = (u.feijiBonusGiven || 0) + 1;
                    addLog(trText(`💰 费机加费 +1（共 ${u.feijiBonusGiven}/3 次）`, `💰 Mana Engine +1 mana (${u.feijiBonusGiven}/3 used)`));
                }
            }
        }
        // ── 雷兵：待埋雷生效（埋好或直接引爆）+ 埋好回合禁选标记 ──
        for (let u of gameState.units) if (u.side === side && u.cardName === "雷兵") {
            u.mineJustPlanted = false;  // 每回合开始先清除禁选标记（埋好后的下一回合起可再选）
            if (u.minePending) {
                const mp = u.minePending;
                u.minePending = null;
                const mpEnemies = gameState.units.filter(x => x.side !== side && x.life > 0 && x.row === mp.row && x.col === mp.col);
                if (mpEnemies.length > 0) {
                    // 埋好时该格已有敌方 → 直接引爆（不落雷）
                    for (const me of mpEnemies) {
                        const mpSrc = { cardName: "雷兵", side: side, dmgType: "⚔️", id: u.id, fromSkill: true };
                        await applyDamageWithSource(me, 4, mpSrc, false, "⚔️");
                        // v18.57：伤害/剩余生命由统一伤害行输出；下面只保留「地雷直接引爆」事件行，避免重复同数字。
                    }
                    addLog(trText(`💣 ${u.cardName} 埋雷处已有敌方，地雷直接引爆！`, `💣 ${u.cardName}'s mine site has enemies, detonated immediately!`));
                    showToast(trText(`💣 地雷直接引爆！`, `💣 Mine detonated immediately!`));
                } else {
                    // 埋好：落雷
                    if (!gameState.mineCells) gameState.mineCells = [];
                    gameState.mineCells.push({ row: mp.row, col: mp.col, side: side, ownerId: u.id, ready: true });
                    addLog(trText(`💣 ${u.cardName} 地雷埋好（${ROW_NAMES[mp.row]}${COLS[mp.col]}）`, `💣 ${u.cardName} mine planted (${ROW_NAMES[mp.row]} ${COLS[mp.col]})`));
                    showToast(trText(`💣 地雷埋好！`, `💣 Mine planted!`));
                }
                // mineCount 已在选雷时由 finishDeclarativeSkill（useCountField）+1（选雷即占用一次机会，埋成/直接引爆都算）
                u.mineJustPlanted = true;  // 埋好雷的回合不能再选格
            }
        }
        // 不死鸟被动：净化解除禁疗后，本回合立即补一次浴火重生（每回合最多一次，正常回合开始回血也算一次）
        if (typeof phoenixHealOnCleanse !== 'function') {
            window.phoenixHealOnCleanse = (u) => {
                if (!u || u.cardName !== "不死鸟" || u.life <= 0 || u.noHeal) return;
                const tk = (gameState.matchStats && gameState.matchStats.turnCount) || 0;
                if (u._phoenixHealToken === tk) return;
                const mx = u.maxLife || (CARD_LIBRARY.find(c => c.name === "不死鸟") || {}).life || u.life;
                if (u.life >= mx) return;
                const heal = u.life <= 4 ? 2 : 1;
                u.life = Math.min(mx, u.life + heal);
                u._phoenixHealToken = tk;
                addLog(trText(`🕊️ ${u.cardName} 净化后立即浴火重生，恢复 ${heal} 点生命（当前 ${u.life}）`, `🕊️ ${u.cardName} phoenix rebirth after cleanse, recovers ${heal} HP (now ${u.life})`));
                showToast(trText(`🕊️ ${u.cardName} 恢复 ${heal} 生命`, `🕊️ ${u.cardName} recover ${heal} HP`));
                if (typeof renderUI === 'function') renderUI();
            };
        }
        // 不死鸟被动：每个我方回合开始时 +1 生命；当前生命 ≤4 时 +2（不超最大生命，满血不加）
        // 禁疗检查：被凝血之刃命中（noHeal）后无法回血，与其它回血点一致
        for (let u of gameState.units) if (u.side === side && u.cardName === "不死鸟" && u.life > 0) {
            const bsnMax = u.maxLife || (CARD_LIBRARY.find(c => c.name === "不死鸟")?.life || u.life);
            if (u.life >= bsnMax) continue;
            if (u.noHeal || u.cardName === "麻木者") {
                addLog(trText(`🩸 ${u.cardName} 被凝血之刃禁疗，浴火重生无效`, `🩸 ${u.cardName} is heal-blocked by Bloodclot Blade, Phoenix Rebirth fails`));
                showToast(trText(`🩸 ${u.cardName} 禁疗，无法回血`, `🩸 ${u.cardName} heal-blocked, cannot recover`));
                continue;
            }
            const bsnHeal = u.life <= 4 ? 2 : 1;
            u.life = Math.min(bsnMax, u.life + bsnHeal);
            addLog(trText(`🕊️ ${u.cardName} 浴火重生，恢复 ${bsnHeal} 点生命（当前 ${u.life}）`, `🕊️ ${u.cardName} phoenix rebirth, recover ${bsnHeal} HP (now ${u.life})`));
            showToast(trText(`🕊️ ${u.cardName} 恢复 ${bsnHeal} 生命`, `🕊️ ${u.cardName} recover ${bsnHeal} HP`));
            showFloatText(u.row, u.col, '+' + bsnHeal, 'heal');
            u._phoenixHealToken = (gameState.matchStats && gameState.matchStats.turnCount) || 0;  // 本回合已回血（防净化解禁疗后重复回血）
        }
        // 牧师被动：我方回合开始时，九宫格内友方各恢复1生命（不含自己；满血/禁疗/麻木者/待复活/镜像跳过）
        priestAuraHeal(side);
        // v18.57：眩晕跳过行动由「每个单位一行」合并为「本回合一行」（长局/控制队多单位眩晕时刷屏）。
        {
            const stunnedNames = [];
            for (let u of gameState.units) {
                if (u.side !== side || u.stun <= 0 || u.superCharging) continue;
                u.moved = true;
                u.attacksLeftThisTurn = 0;
                if (u.cardName !== "鞑靼") u.skillUsedThisTurn = true; /* 鞑靼：被控制时仍可施放野蛮意志（霸体），不封锁技能 */
                stunnedNames.push(u.cardName);
            }
            if (stunnedNames.length > 0) {
                addLog(trText(`💫 眩晕无法行动：${stunnedNames.join('、')}`, `💫 stunned, cannot act: ${stunnedNames.join(', ')}`));
            }
        }
        // 赫尔墨斯：标记仅存在于本回合（回合开始清除）+ 每回合刷新次数上限重置
        for (let u of gameState.units) { if (u.hermesMarkedBy) u.hermesMarkedBy = null; if (u.cardName === "赫尔墨斯") u.hermesRefreshCount = 0; }
        // 水瓶座：被攻击的敌方「下回合不能使用技能」——回合开始时把待生效标记转为本回合禁用并清除标记
        for (let u of gameState.units) {
            if (u.aquariusSkillBlocked) { u.aquariusSkillBlocked = false; u.aquariusDisabledThisTurn = true; }
            else if (u.aquariusDisabledThisTurn) u.aquariusDisabledThisTurn = false;  // 上一回合禁用到期清除
        }
        // 金牛座：天罚标记结算——金牛座「自己方」回合开始时，对标记目标造成等同金牛座当前剩余血量的物伤（可被护盾抵挡；金牛座死亡则无伤害；u.side===side 确保只在金牛座所在方回合结算）
        for (let u of [...gameState.units]) {
            if (u.cardName === "金牛座" && u.side === side && u.life > 0 && u.taurusMarkedTargetId != null) {
                const marked = gameState.units.find(x => x.id === u.taurusMarkedTargetId && x.life > 0);
                const markId = u.taurusMarkedTargetId;
                u.taurusMarkedTargetId = null;  // 先清除标记，防止递归/重复结算
                if (marked && marked.side !== u.side) {
                    const dmg = Math.max(0, u.life);
                    const src = { cardName: "金牛座", side: u.side, dmgType: "⚔️", id: u.id, fromSkill: true };
                    addLog(trText(`♉ 天罚降临！`, `♉ Divine punishment strikes!`));
                    await applyDamageWithSource(marked, dmg, src, false, "⚔️");
                    // v18.57：具体伤害/剩余生命由 applyDamageWithSource 统一输出，不再重复一条带数字的「天罚降临」。
                    showToast(trText(`♉ 天罚降临！`, `♉ Divine punishment strikes!`));
                } else if (marked) {
                    addLog(trText(`♉ 天罚目标已变为友方，标记消散`, `♉ Marked target became an ally, mark fades`));
                } else {
                    addLog(trText(`♉ 天罚目标已死亡/离场，标记消散`, `♉ Marked target dead/gone, mark fades`));
                }
                renderUI();
            }
        }
        // 天蝎座：蝎毒结算——本回合行动方（side）所有被蝎毒标记的单位，回合开始时受1点真伤（永久持续）
        for (let u of [...gameState.units]) {
            if (u.side === side && u.scorpioStung && u.life > 0) {
                const scorpioSide = (u.scorpioStungSide === 0 || u.scorpioStungSide === 1) ? u.scorpioStungSide : 1 - side;
                // v19.19：蝎毒必须带施加者真实 id，否则 resolveKillRewards 拿不到 killStreakMap 的 key，
                // 毒杀只记「天蝎座击杀」但不涨该天蝎座连杀/悬赏/角色连杀成就。
                // 旧存档没有 scorpioStungById：回退到该阵营当前存活的天蝎座（兼容读档）。
                let scorpioId = (u.scorpioStungById !== undefined && u.scorpioStungById !== null) ? u.scorpioStungById : null;
                if (scorpioId === null) {
                    const scorpioOwner = gameState.units.find(x => x.side === scorpioSide && x.cardName === "天蝎座" && x.life > 0);
                    scorpioId = scorpioOwner ? scorpioOwner.id : null;
                }
                const src = { cardName: "天蝎座", side: scorpioSide, dmgType: "🔮", id: scorpioId, fromSkill: true };
                await applyDamageWithSource(u, 1, src, true, "🔮");
                // v18.57：蝎毒的具体伤害/剩余生命由 applyDamageWithSource 统一输出，不再重复写一条同数字的「蝎毒发作」。
                renderUI();
            }
        }
        // 天龙座：龙焰结算（v18.91 抽出为 resolveDragonFlame：双鱼座无法被命中，灼烧/烙印都跳过）
        await resolveDragonFlame(side);
        // 处女座：圣盾祝福——被祝福友方每回合开始恢复1点护盾（每个处女座来源各 1 点，可叠加）；处女座死亡后该层失效。
        // v18.57：按 virgoBlessIds 逐层刷新，修复「两个处女座祝福同一目标，只有当回合 2 点、之后只剩 1 点」。
        for (let u of gameState.units) {
            if (u.life <= 0) continue;
            const blessBefore = getVirgoBlessIds(u).length;
            if (!u.virgoBlessed && blessBefore === 0) continue;
            const blessAfter = refreshVirgoBlessing(u);
            if (blessAfter < blessBefore) {
                addLog(trText(blessAfter === 0
                    ? `♍ ${u.cardName} 失去圣盾祝福（处女座已死亡）`
                    : `♍ ${u.cardName} 的圣盾祝福减少 ${blessBefore - blessAfter} 层（处女座已死亡）`,
                    blessAfter === 0
                        ? `♍ ${u.cardName} loses Virgo blessing (Virgo dead)`
                        : `♍ ${u.cardName} loses ${blessBefore - blessAfter} Virgo blessing stack(s) (Virgo dead)`));
            }
        }
        // 双子座：本体死亡/移除时幻影一并消失（由 removeUnit 统一处理，此处兜底清理无主幻影）
        for (let u of [...gameState.units]) {
            if (u.isTwinPhantom) {
                const master = gameState.units.find(m => m.id === u.twinMasterId);
                if (!master || master.life <= 0) {
                    await removeUnit(u.id, u.row, u.col, u.side);
                }
            }
        }
        // 双鱼座：场上无其他友方（不包括其他双鱼座）时下场
        await checkPiscesLeave();
        // 重斧兵蓄力期间免疫所有控制和负面效果（霸体）
        // 魔女庇护检查：施法魔女存活且被庇护单位在范围内才保留，否则清除
        for (let u of gameState.units) {
            if (u.witchProtectReduce > 0 && u.witchProtectorId) {
                const protector = gameState.units.find(w => w.id === u.witchProtectorId && w.cardName === "魔女" && w.life > 0);
                if (!protector || Math.abs(u.row - protector.row) > 1 || Math.abs(u.col - protector.col) > 1) {
                    addLog(trText(`${u.cardName} 失去魔女庇护（魔女${!protector ? '已死亡' : '不在范围内'}）`, `${u.cardName} loses Witch shelter (Witch ${!protector ? '已死亡' : '不在范围内'} )`));
                    u.witchProtectReduce = 0;
                    u.witchProtectorId = null;
                }
            }
        }
        // 火人本列友方免疫控制（包括自身）：回合开始时清除已有控制（放置火人时由 placeUnit 立即触发同逻辑）
        firemanColumnCleanse();
        for (let u of [...gameState.units]) if (u.side === side) {
            // 游戏已重置防护：蓄力结算可能触发 showRecapPanel→startGame（旧快照单位不在新局），立即终止避免操作新局状态
            if (!gameState.units.includes(u)) break;
            let chargeResolved = false;
            if (u.isCharging) { chargeResolved = true; if (u.cardName === "弩手") await resolveCrossbowCharge(u); else await resolveAxemanCharge(u); }
            if (u.superCharging) { chargeResolved = true; await resolveHeavyAxemanCharge(u); }
            if (u.halberdierCharging) { chargeResolved = true; await resolveHalberdierCharge(u); }
            if (u.braceActive) { await resolveCounterBrace(u); }
            // 懒惰者蓄力层数：上回合若未主动移动且未攻击(idle)则+1(上限3)；重置本回合已行动标记
            if (u.cardName === "懒惰者") {
                if (!u.lazyActedThisTurn) u.lazyCharge = Math.min(3, (u.lazyCharge || 0) + 1);
                u.lazyActedThisTurn = false;
            }
            // 炮手·炮击蓄势（v18.61）：上回合攻击过 → 本回合攻击伤害+1，可跨回合累计，上限+4；没攻击则清零。
            // 与射手座不同，这里加的是伤害而不是攻击次数；眩晕/无法行动的回合没攻击，下回合自然断档。
            if (u.cardName === "炮手") {
                u.gunnerBonus = u.gunnerAttackedLastTurn ? Math.min(4, (u.gunnerBonus || 0) + 1) : 0;
                u.gunnerAttackedLastTurn = false;
                if (u.gunnerBonus > 0 && u.stun === 0) addLog(trText(`💥 ${u.cardName} 炮击蓄势 +${u.gunnerBonus}（本回合攻击伤害 +${u.gunnerBonus}）`, `💥 ${u.cardName} bombardment +${u.gunnerBonus} (this turn attack damage +${u.gunnerBonus})`));
            }
            // 愤怒者刷新计数：每回合重置
            if (u.cardName === "愤怒者") u.angryRefreshCountThisTurn = 0;
            // 燕隼击杀奖励计数：每个我方回合重置（攻击+1，每回合上限2次）
            if (u.cardName === "燕隼") u.yanSunKillCount = 0;
            if (u.stun === 0 && !u.superCharging) {
                u.moved = false;
                if (!chargeResolved) {
                    // 射手座连射蓄势：上回合未攻击则加成清零（中断）；攻击次数 = 1 + 累计加成（上限3）
                    if (u.cardName === "射手座") {
                        if (!u.sagittariusAttackedLastTurn) u.sagittariusBonus = 0;
                        u.sagittariusAttackedLastTurn = false;  // 重置本回合攻击记录
                        u.attacksLeftThisTurn = 1 + Math.min(3, (u.sagittariusBonus || 0)) + (u.extraAttacks || 0) + (u.riluoPlaced ? 1 : 0);  // 射手座分支同样计入装备/额外攻速（鹰眼之羽）与绫罗
                        if (u.sagittariusBonus > 0) addLog(trText(`🏹 ${u.cardName} 连射蓄势 +${u.sagittariusBonus}（本回合${u.attacksLeftThisTurn}次攻击）`, `🏹 ${u.cardName} rapid-fire +${u.sagittariusBonus} (this turn ${u.attacksLeftThisTurn} attacks)`));
                    } else {
                        u.attacksLeftThisTurn = 1 + (u.extraAttacks || 0) + (u.riluoPlaced ? 1 : 0);
                    }
                    u.skillUsedThisTurn = false;
                    u._skillKillRefresh = false;
                }
            }
            if (u.cardName === "中医") u.zhongyiHealUsed = false;
            if (u.cardName === "四眼仔") u.nerdJamUsed = false;
            if (u.cardName === "强欲者") { u.greedySelfUsed = false; u.greedyTransferUsed = false; }
            if (u.cardName === "镜中人") u.mirrorSwappedThisTurn = false;
            if (u.cardName === "风女") { u.windGirlSkillUsedThisTurn = false; u.windGirlFreeMoveAvailable = false; u.windGirlFreeMoveUsed = false; }
            if (u.equipmentId === 'eagleFeather') { u.eagleFeatherFirstAttackUsed = false; u._guaranteedAttack = false; }
            if (u.cardName === "标枪手") {
                u.spearmanCharges = Math.min(2, (u.spearmanCharges || 0) + 1);
                addLog(trText(`🔱 ${u.cardName} 获得强化普攻（当前${u.spearmanCharges}次）`, `🔱 ${u.cardName} gains empower basic attack (current ${u.spearmanCharges} time)`));
            }
            if (u.cardName === "费机") { /* 费机加费由被动处理 */ }
            if (u.cardName === "骑士" || u.movesLeftThisTurn !== undefined) {
                u.movesLeftThisTurn = Math.round(u.speed * 100) / 100;
            } else {
                u.movesLeftThisTurn = 1;
            }
            u._movesUsedThisTurn = 0;  // v18.38：本回合已走步数（骑士秒杀降速时用）
            u.displacedByAllySkillThisTurn = false;
            u.tempAttackBonus = 0;
        }
        // ── 机车党蓄力：回合开始结算（控制中断 / 选择继续蓄力或释放） ──
        for (let u of [...gameState.units]) {
            if (u.side !== side || u.cardName !== "机车党" || u.life <= 0) continue;
            if (!u.motCharging) {
                // 蓄力完成回合已过，清除"不能再蓄力"标记
                if (u.motReleaseTurn) u.motReleaseTurn = false;
                continue;
            }
            // 控制类（眩晕/定身/沉默）中断蓄力；位移不中断（位置改变蓄力继续）
            if (u.stun > 0 || u.shaLinBindTurn > 0 || u.silenced > 0) {
                u.motCharging = false;
                u.motChargeTurns = 0;
                u.motReleaseTurn = false;
                addLog(trText(`🏍️ ${u.cardName} 被控制，蓄力中断！`, `🏍️ ${u.cardName} was controlled, charge interrupted!`));
                showToast(trText(`🏍️ ${u.cardName} 蓄力中断`, `🏍️ ${u.cardName} charge interrupted`));
                continue;
            }
            // 已蓄力3回合：自动释放（移速+9）
            if (u.motChargeTurns >= 3) {
                releaseMotorcyclist(u);
                continue;
            }
            // 选择：继续蓄力 / 释放（AI 回合自动选择）
            let choice = -1;
            if (aiOwnsSide(side)) {
                choice = 0; // AI 策略：继续蓄力至3小回合
            } else {
                choice = await showTurnChargeChoice(
                    [`继续蓄力（${u.motChargeTurns + 1}/3小回合）`, `释放（本回合移速+${3 * u.motChargeTurns}）`],
                    `🏍️ ${u.cardName} 蓄力 ${u.motChargeTurns}/3 回合，选择行动`
                );
                // 弹窗期间游戏可能被重置/单位可能死亡
                if (!gameState.units.includes(u)) continue;
            }
            if (choice === 0) {
                // 继续蓄力
                u.motChargeTurns += 1;
                u.movesLeftThisTurn = 0;
                u.attacksLeftThisTurn = 0;
                u.moved = true;
                addLog(trText(`🏍️ ${u.cardName} 继续蓄力（${u.motChargeTurns}/3小回合）`, `🏍️ ${u.cardName} continue charge ( ${u.motChargeTurns} /3 turns)`));
                showToast(trText(`🏍️ 蓄力 ${u.motChargeTurns}/3 回合`, `🏍️ charge ${u.motChargeTurns} /3 turns`));
            } else {
                // 释放（choice === 1 或取消/弹窗被跳过时默认释放，避免浪费回合）
                releaseMotorcyclist(u);
            }
        }
        // ── 炽炎射手蓄力：回合开始结算（控制中断 / 选择继续蓄力或释放） ──
        for (let u of [...gameState.units]) {
            if (u.side !== side || u.cardName !== "炽炎射手" || u.life <= 0) continue;
            if (!u.blazeCharging) {
                // 蓄力完成回合已过，清除"不能再蓄力"标记和法伤加成
                if (u.blazeReleaseTurn) { u.blazeReleaseTurn = false; u.blazeBonusDmg = 0; }
                continue;
            }
            // 控制类（眩晕/定身/沉默）中断蓄力；位移不中断
            if (u.stun > 0 || u.shaLinBindTurn > 0 || u.silenced > 0) {
                u.blazeCharging = false;
                u.blazeChargeTurns = 0;
                u.blazeReleaseTurn = false;
                u.blazeBonusDmg = 0;
                addLog(trText(`🔥 ${u.cardName} 被控制，蓄力中断！`, `🔥 ${u.cardName} was controlled, charge interrupted!`));
                showToast(trText(`🔥 ${u.cardName} 蓄力中断`, `🔥 ${u.cardName} charge interrupted`));
                continue;
            }
            // 已蓄力3回合：自动释放
            if (u.blazeChargeTurns >= 3) {
                releaseBlazeArcher(u);
                continue;
            }
            // 选择：继续蓄力 / 释放（AI 回合自动选择）
            let choice = -1;
            if (aiOwnsSide(side)) {
                choice = 0; // AI 策略：继续蓄力至3小回合
            } else {
                const dmgPreview = u.blazeChargeTurns >= 2 ? 1 : 0;
                choice = await showTurnChargeChoice(
                    [`继续蓄力（${u.blazeChargeTurns + 1}/3小回合）`, `释放（本回合攻速+${u.blazeChargeTurns}，每次攻击+${dmgPreview}法伤）`],
                    `🔥 ${u.cardName} 蓄力 ${u.blazeChargeTurns}/3 回合，选择行动`
                );
                if (!gameState.units.includes(u)) continue;
            }
            // 仅当用户明确选择"继续蓄力"（choice === 0）时继续蓄力；选择"释放"或取消/跳过均释放
            if (choice === 0) {
                u.blazeChargeTurns += 1;
                u.attacksLeftThisTurn = 0;
                addLog(trText(`🔥 ${u.cardName} 继续蓄力（${u.blazeChargeTurns}/3小回合）`, `🔥 ${u.cardName} continue charge ( ${u.blazeChargeTurns} /3 turns)`));
                showToast(trText(`🔥 蓄力 ${u.blazeChargeTurns}/3 回合`, `🔥 charge ${u.blazeChargeTurns} /3 turns`));
            } else {
                releaseBlazeArcher(u);
            }
        }
        // ── 琴魔蓄力：回合开始结算（控制中断 / 自动释放） ──
        for (let u of [...gameState.units]) {
            if (u.side !== side || u.cardName !== "琴魔" || u.life <= 0) continue;
            // 蓄力完成回合已过，清除"不能再蓄力"标记
            if (!u.qinmoCharging) {
                if (u.qinmoReleaseTurn) u.qinmoReleaseTurn = false;
                continue;
            }
            // 控制类（眩晕/定身/沉默）中断蓄力
            if (u.stun > 0 || u.shaLinBindTurn > 0 || u.silenced > 0) {
                u.qinmoCharging = false;
                u.qinmoTargetRow = -1;
                u.qinmoReleaseTurn = false;
                addLog(trText(`🎵 ${u.cardName} 被控制，蓄力中断！`, `🎵 ${u.cardName} was controlled, charge interrupted!`));
                showToast(trText(`🎵 ${u.cardName} 蓄力中断`, `🎵 ${u.cardName} charge interrupted`));
                continue;
            }
            // 自动释放（蓄力1回合后自动触发）
            await releaseQinmo(u);
        }
        // 武器商被动：同格友方剩余攻击次数×2（v16.62：每单位每回合只能加成一次）
        for (let u of gameState.units) if (u.side === side) u.weaponSmithBuffedThisTurn = false;  // 新回合重置「本回合已加持」标记
        gameState.weaponSmithPrep = false;  // 攻击次数已刷新：结束回合准备阶段，下方统一发放武器商加成
        for (let u of gameState.units) {
            if (u.side === side && u.life > 0 && u.stun === 0) {
                u.weaponSmithBoosted = false;
                const sameCell = gameState.units.filter(x => x.side === side && x.row === u.row && x.col === u.col && x.cardName === "武器商" && x.life > 0);
                if (sameCell.length > 0 && u.cardName !== "武器商") {
                    u.weaponSmithBoosted = true;
                    if (!u.weaponSmithBuffedThisTurn) {
                        u.attacksLeftThisTurn = (u.attacksLeftThisTurn || 0) * 2;
                        u.weaponSmithBuffedThisTurn = true;
                        addLog(trText(`${u.cardName} 受武器商加持，攻速×2！（本回合${u.attacksLeftThisTurn}次攻击）`, `${u.cardName} boosted by the Arms Dealer, Attack Count ×2! (this turn: ${u.attacksLeftThisTurn} attacks)`));
                        // 助攻埋点（被动增益）：武器商实际给出攻速加成
                        if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', sameCell[0], u);
                    }
                }
            }
        }
        // 全局状态：每个小回合所有单位统一递减（遍历副本，避免期间 removeUnit 修改数组导致跳过）
        for (let u of [...gameState.units]) {
            if (u.silenced > 0) u.silenced--;
            // v18.57：控制/状态倒计时不再每回合写「剩余 N」战报（UI 状态栏已显示；长局刷屏且会被控制计分误算），只保留到期/就绪这一刻。
            // 冷却「就绪」只在本次冷却曾经 >1 小回合时播报一次；1 小回合的短冷却（如双剑蓄力后）每次都会 1→0，逐回合播报反而刷屏。
            if (u.eagleEyeTurns > 0) { u.eagleEyeTurns--; if (u.eagleEyeTurns === 0) addLog(trText(`${u.cardName} 致盲结束`, `${u.cardName} blind ends`)); }
            if (u.invincibleTurns > 0) { u.invincibleTurns--; if (u.invincibleTurns === 0) { await handleInvincibleExpiry(u); } }
            if (!(u.savageWillTurns > 0) && !(u.roseOathTurns > 0)) {
                if (u.skillCooldown > 0) {
                    if (u.skillCooldown > 1) u._skillCooldownLong = true;
                    u.skillCooldown--;
                    if (u.skillCooldown === 0) {
                        if (u._skillCooldownLong) addLog(trText(`✨ ${u.cardName} 技能冷却就绪`, `✨ ${u.cardName} skill ready`));
                        u._skillCooldownLong = false;
                    }
                } else { u._skillCooldownLong = false; }
            }
            if (u.fanCooldown > 0) {
                if (u.fanCooldown > 1) u._fanCooldownLong = true;
                u.fanCooldown--;
                if (u.fanCooldown === 0) {
                    if (u._fanCooldownLong) addLog(trText(`🪭 ${u.cardName} 飞扇冷却就绪`, `🪭 ${u.cardName} Flying Fan ready`));
                    u._fanCooldownLong = false;
                }
            } else { u._fanCooldownLong = false; }
            if (u.kickCooldown > 0) {
                if (u.kickCooldown > 1) u._kickCooldownLong = true;
                u.kickCooldown--;
                if (u.kickCooldown === 0) {
                    if (u._kickCooldownLong) addLog(trText(`🦵 ${u.cardName} 旋风踢冷却就绪`, `🦵 ${u.cardName} Tornado Kick ready`));
                    u._kickCooldownLong = false;
                }
            } else { u._kickCooldownLong = false; }
            if (u.absoluteImmunityTurns > 0) { u.absoluteImmunityTurns--; if (u.absoluteImmunityTurns === 0) addLog(trText(`${u.cardName} 绝对免疫结束`, `${u.cardName} absolute immunity ends`)); }
            // 反噬持续回合递减：到0反噬消失（层数清零）——强欲者机制
            if (u.stallTurns > 0) { u.stallTurns--; if (u.stallTurns === 0) { if (u.stallStacks > 0) { u.stallStacks = 0; addLog(trText(`⏸️ ${u.cardName} 反噬消失`, `⏸️ ${u.cardName} backlash wears off`)); } } }
            // 蔷薇·盟誓（v16.83：持续 7 小回合）：持续期递减（到 0 结束）；冷却由 skillCooldown 统一递减（结束后 11 小回合）
            // 鞑靼·野蛮意志：持续 4 小回合；期间技能冷却冻结，到期后进入 10 小回合冷却（护盾保留）
            // 占星师·星坠：下个我方回合开始落地结算
            if (u.starLocks && u.starLocks.length && u.side === side) { await resolveStarLocks(u); }
            if (u.savageWillTurns > 0) {
                u.savageWillTurns--;
                if (u.savageWillTurns === 0) {
                    u.skillCooldown = 10;
                    addLog(trText(`🐗 ${u.cardName} 的野蛮意志结束（护盾保留），进入 10 小回合冷却`, `🐗 ${u.cardName} Savage Will ends (shield kept), 10 mini-turn cooldown`));
                }
            }
            if (u.roseOathTurns > 0) {
                u.roseOathTurns--;
                if (u.roseOathTurns === 0) { u.skillCooldown = 11; addLog(trText(`🌹 ${u.cardName} 的盟誓结束，进入 11 小回合冷却`, `🌹 ${u.cardName}'s oath ends, 11 mini-turn cooldown`)); }
            }
            if (u.fireGodBuffTurns > 0) { u.fireGodBuffTurns--; if (u.fireGodBuffTurns === 0) { u.range -= 1; addLog(trText(`🔥 ${u.cardName} 的火神强化结束，攻击范围恢复为${u.range}`, `🔥 ${u.cardName} of Fire God empower ends, Attack Range recovers is ${u.range}`)); } }
            if (u.isMirror && u.mirrorTurnsLeft > 0) { u.mirrorTurnsLeft--; if (u.mirrorTurnsLeft === 0) { addLog(trText(`🪞 ${u.cardName} 的镜像消失`, `🪞 ${u.cardName} of mirror vanished`)); await removeUnit(u.id, u.row, u.col, u.side); } }
            if (u.hornRecoveryTurns > 0) {
                if (u.hornRecoveryTurns === 1 && (u.hornPendingHeal || 0) > 0 && u.side === side) {
                    const heal = Math.floor((u.hornPendingHeal || 0) / 2);
                    if (heal > 0 && !u.noHeal && u.cardName !== "麻木者") {
                        if (u.isAssimilator) {
                            gameState.assimilatorHp[u.side] = Math.min(gameState.assimilatorHp[u.side] + heal, gameState.assimilatorMaxHp[u.side]);
                            syncAssimilators(u.side);
                            addLog(trText(`🧬 同化者共享生命号角恢复 ${heal} 点！`, `🧬 Assimilator shared HP horn recovers ${heal} point!`));
                        } else {
                            u.life = Math.min(u.life + heal, u.maxLife || u.life);
                            u.pendingDeath = false;
                            addLog(trText(`${u.cardName} 号角庇护恢复 ${heal} 点生命！`, `${u.cardName} horn shelter recovers ${heal} HP!`));
                        }
                        showFloatText(u.row, u.col, '+' + heal, 'heal');
                        showToast(trText(`📯 ${u.cardName} 号角恢复${heal}生命`, `📯 ${u.cardName} horn recovers ${heal} HP`));
                    } else if (heal > 0 && (u.noHeal || u.cardName === "麻木者")) {
                        addLog(trText(`🩸 ${u.cardName} 无法回血${u.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"}，号角庇护无效`, `🩸 ${u.cardName} cannot heal ${u.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"} , horn shelter invalid`));
                    }
                    u.hornPendingHeal = 0;
                }
                u.hornRecoveryTurns--;
                if (u.hornRecoveryTurns === 0) addLog(trText(`${u.cardName} 号角庇护已结束`, `${u.cardName} horn shelter has ended`));
            }
            // 清理本回合的弱化效果
            if (u.weakenedEnemies && u.weakenedEnemies.length > 0) {
                u.weakenedEnemies = u.weakenedEnemies.filter(e => e.expireTurn !== side);
                if (u.weakenedEnemies.length === 0) addLog(trText(`${u.cardName} 的弱化效果已到期`, `${u.cardName} of weaken effect expires`));
            }
            // 清理本回合的鹰眼效果
            if (u.eagleEyeTargets && u.eagleEyeTargets.length > 0) {
                u.eagleEyeTargets = u.eagleEyeTargets.filter(t => t.expireTurn !== side);
                if (u.eagleEyeTargets.length === 0) addLog(trText(`鹰眼效果已到期`, `Hawkeye effect expires`));
            }
            // 纱琳定身递减
            if (u.shaLinBindTurn > 0) { u.shaLinBindTurn--; if (u.shaLinBindTurn === 0) addLog(trText(`${u.cardName} 定身结束`, `${u.cardName} root ends`)); }
            // 旗手庇护递减
            if (u.flagBearerProtectTurn > 0) { u.flagBearerProtectTurn--; if (u.flagBearerProtectTurn === 0) addLog(trText(`${u.cardName} 旗手庇护结束`, `${u.cardName} Banner Bearer shelter ends`)); }
        }
        // 禁卫手牌禁用递减（每小回合递减）
        for (let p of gameState.players) {
            for (let c of p.hand) {
                if (c.disabledTurns > 0) {
                    c.disabledTurns--;
                    if (c.disabledTurns === 0) {
                        c.disabled = false;
                        c.disabledBy = null;
                        addLog(trText(`手牌 ${c.name} 的禁用已到期，现在可以使用。`, `hand ${c.name} of disabled expires, at can use.`));
                    }
                }
            }
        }
        // 纱琳定身格子递减
        for (let i = gameState.shaLinBoundCells.length - 1; i >= 0; i--) {
            const cell = gameState.shaLinBoundCells[i];
            cell.turnsLeft--;
            if (cell.turnsLeft <= 0) {
                addLog(trText(`🪞 ${ROW_NAMES[cell.row]}${COLS[cell.col]} 格定身效果消失`, `🪞 ${ROW_NAMES[cell.row]} ${COLS[cell.col]} tile root effect vanished`));
                gameState.shaLinBoundCells.splice(i, 1);
            }
        }
        // 赫菲斯托斯方块递减
        for (let i = gameState.hephaestusBlocks.length - 1; i >= 0; i--) {
            const b = gameState.hephaestusBlocks[i];
            b.turnsLeft--;
            if (b.turnsLeft <= 0) {
                addLog(trText(`🧱 ${ROW_NAMES[b.row]}${COLS[b.col]} 的方块消失`, `🧱 ${ROW_NAMES[b.row]} ${COLS[b.col]} of block vanished`));
                gameState.hephaestusBlocks.splice(i, 1);
            }
        }
        await scanMinesTrigger();  // 小回合开始兜底：敌方若停在雷格上（未被位移/移动触发），补触发
        renderUI();
        // 如果是 AI 的回合：立即锁定（aiActing=true 覆盖延迟窗口，玩家无法在 AI 回合操作），再延迟触发 AI 行动
        if (side === aiSide && aiSide >= 0 && !aiActing) {
            aiActing = true;
            renderUI(); // 立即刷新界面显示"🤖思考中..."（覆盖 900ms 延迟窗口，避免 AI 小回合开始瞬间无任何提示）
            const gid = aiGameId;
            setTimeout(async () => {
                if (gid === aiGameId && gameState.turn === aiSide) {
                    try {
                        if (gameState.mode === 'endless') await endlessEnemyTurn(gid);
                        else await aiTakeTurn(gid);
                    } catch(e) {
                        console.error('AI 回合出错:', e);
                        aiActing = false;
                        // v18.41：异常不能只把 aiActing 置 false 留 AI 回合卡死；强制收尾交回玩家
                        if (typeof forceEndStuckAITurn === 'function' && typeof aiSide === 'number' && gameState.turn === aiSide) {
                            await forceEndStuckAITurn('AI 回合执行异常: ' + (e && e.message ? e.message : e));
                        } else {
                            renderUI();
                        }
                    }
                } else if (gid === aiGameId) {
                    // 延迟窗口内游戏状态变化（如重开/回合已切走）：释放锁
                    aiActing = false; renderUI();
                }
            }, 900);
        }
    }

    async function showPrepickPanel(prepool) {
        // v18.41：AI 回合的预牌选择始终自动完成，不受残留 isModalOpen 影响
        if (typeof aiActing !== 'undefined' && aiActing) return await showPrepickPanelLocal(prepool);
        if (isModalLockedByRealOverlay()) { networkPromptSide = null; return -1; }
        // 远程联机：预牌选择决策方为远程玩家时，转发到远程端
        if (networkActive()) {
            const decisionSide = networkPromptSide !== null ? networkPromptSide : gameState.turn;
            networkPromptSide = null;
            if (networkShouldForwardPrompt(decisionSide)) {
                gameState.isModalOpen = true;
                const answer = await networkRequestPrompt({ kind: 'prepick', prepool });
                gameState.isModalOpen = false;
                return answer;
            }
        }
        return await showPrepickPanelLocal(prepool);
    }
    async function showPrepickPanelLocal(prepool) {
        // AI 自动选牌（放在 isModalOpen 检查之前，避免残留弹窗把 AI 的预牌选择交给人）
        if (typeof aiActing !== 'undefined' && aiActing && typeof aiSelectPrepoolCard === 'function') {
            const idx = aiSelectPrepoolCard(prepool);
            // v18.57：AI 预牌决定不再单独写一行——结束回合处「获得 X」已如实记录同一结果，原两行重复。
            return idx;
        }
        if (isModalLockedByRealOverlay()) return -1;
        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const overlay = document.createElement('div'); overlay.className = 'prepick-overlay';
            const panel = document.createElement('div'); panel.className = 'prepick-panel';
            panel.innerHTML = trText('<h3>请选择一张预牌加入手牌</h3><div class="detail-hint-inline">💡 右键 / 长按卡牌可查看完整机制</div>', '<h3>Choose a Pre-Card to add to your hand</h3>');
            const btnContainer = document.createElement('div'); btnContainer.className = 'prepick-buttons';
            let escRemove = null;
            const finishPick = (v) => { if (escRemove) escRemove(); overlay.remove(); gameState.isModalOpen = false; resolve(v); };
            for (let i = 0; i < prepool.length; i++) {
                const card = prepool[i];
                const btn = document.createElement('button');
                btn.className = 'prepick-btn';
                btn.innerHTML = translateText(`<div class="pp-name">${card.name} <span class="pp-cost">💰${card.cost}</span></div><div class="pp-stats">❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range}${card.speed !== undefined ? ' 🏃' + card.speed : ''}</div>`);  // 费用💰emoji+数字；红心；已删被动小字
                btn.onclick = () => finishPick(i);
                bindCardDetailInspect(btn, card);
                btnContainer.appendChild(btn);
            }
            panel.appendChild(btnContainer);
            const cancelBtn = document.createElement('button');
            cancelBtn.innerText = translateText('取消结束回合');
            cancelBtn.className = 'prepick-btn prepick-cancel';
            cancelBtn.onclick = () => finishPick(-1);
            panel.appendChild(cancelBtn);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            escRemove = addEscClose(() => finishPick(-1));
        });
    }

    // ========== 极速回合：选2张预牌 ==========
    async function showPrepickPanel2(prepool) {
        // v18.41：AI 回合的预牌选择始终自动完成，不受残留 isModalOpen 影响
        if (typeof aiActing !== 'undefined' && aiActing) return await showPrepickPanel2Local(prepool);
        if (isModalLockedByRealOverlay()) { networkPromptSide = null; return [-1, -1]; }
        // 远程联机：转发给远程端（退化为分两步选）
        if (networkActive()) {
            const decisionSide = networkPromptSide !== null ? networkPromptSide : gameState.turn;
            networkPromptSide = null;
            if (networkShouldForwardPrompt(decisionSide)) {
                gameState.isModalOpen = true;
                const answer1 = await networkRequestPrompt({ kind: 'prepick', prepool });
                gameState.isModalOpen = false;
                if (answer1 === -1 || answer1 < 0 || answer1 >= prepool.length) return [-1, -1];
                const remaining = [...prepool];
                remaining.splice(answer1, 1);
                gameState.isModalOpen = true;
                const answer2 = await networkRequestPrompt({ kind: 'prepick', prepool: remaining });
                gameState.isModalOpen = false;
                if (answer2 === -1 || answer2 < 0 || answer2 >= remaining.length) return [-1, -1];
                // 将 answer2 映射回原 prepool 索引
                let realIdx2 = answer2;
                if (answer2 >= answer1) realIdx2 = answer2 + 1;
                return [answer1, realIdx2];
            }
        }
        return await showPrepickPanel2Local(prepool);
    }

    async function showPrepickPanel2Local(prepool) {
        // AI 自动选2张（放在 isModalOpen 检查之前，避免残留弹窗把 AI 的预牌选择交给人）
        if (typeof aiActing !== 'undefined' && aiActing && typeof aiSelectPrepoolCard2 === 'function') {
            const indices = aiSelectPrepoolCard2(prepool);
            // v18.57：同上，「获得 X」会逐张记录结果，不再重复 AI 预牌决定。
            return indices;
        }
        if (isModalLockedByRealOverlay()) return [-1, -1];
        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'prepick-overlay';
            const panel = document.createElement('div');
            panel.className = 'prepick-panel';
            panel.innerHTML = trText(`<h3>${gameState.mode === 'endless' ? '🧟 无限模式' : '⚡ 极速回合'}：请选择 <strong>2</strong> 张预牌加入手牌</h3><div class="detail-hint-inline">💡 右键 / 长按卡牌可查看完整机制</div>`, `<h3>⚡ Fast round: choose <strong>2</strong> Pre-Cards to add to your hand</h3>`);
            const btnContainer = document.createElement('div');
            btnContainer.className = 'prepick-buttons';
            const selected = new Set();
            const buttons = [];
            for (let i = 0; i < prepool.length; i++) {
                const card = prepool[i];
                const btn = document.createElement('button');
                btn.className = 'prepick-btn';
                btn.innerHTML = translateText(`<div class="pp-name">${card.name} <span class="pp-cost">💰${card.cost}</span></div><div class="pp-stats">❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range}${card.speed !== undefined ? ' 🏃' + card.speed : ''}</div>`);  // 费用💰emoji+数字；红心；已删被动小字
                btn.onclick = () => {
                    if (selected.has(i)) {
                        selected.delete(i);
                        btn.classList.remove('prepick-selected');
                    } else if (selected.size < 2) {
                        selected.add(i);
                        btn.classList.add('prepick-selected');
                    }
                    confirmBtn.disabled = selected.size !== 2;
                    confirmBtn.innerText = translateText(selected.size === 2 ? `✅ 确认选 ${selected.size} 张` : `请选 ${2 - selected.size} 张`);
                };
                bindCardDetailInspect(btn, card);
                buttons.push(btn);
                btnContainer.appendChild(btn);
            }
            panel.appendChild(btnContainer);
            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display:flex;gap:8px;margin-top:10px;';
            const confirmBtn = document.createElement('button');
            confirmBtn.className = 'prepick-btn';
            confirmBtn.innerText = translateText('请选 2 张');
            confirmBtn.disabled = true;
            confirmBtn.style.cssText = 'flex:1;background:linear-gradient(135deg,#b8862b,#8a6418);color:#fff;font-weight:bold;';
            let escRemove2 = null;
            const finishPrepick2 = (v) => { if (escRemove2) escRemove2(); overlay.remove(); gameState.isModalOpen = false; resolve(v); };
            confirmBtn.onclick = () => {
                if (selected.size !== 2) return;
                finishPrepick2([...selected]);
            };
            const cancelBtn = document.createElement('button');
            cancelBtn.innerText = translateText('取消结束回合');
            cancelBtn.className = 'prepick-btn prepick-cancel';
            cancelBtn.style.cssText = 'flex:1;';
            cancelBtn.onclick = () => finishPrepick2([-1, -1]);
            btnRow.appendChild(confirmBtn);
            btnRow.appendChild(cancelBtn);
            panel.appendChild(btnRow);
            escRemove2 = addEscClose(() => finishPrepick2([-1, -1])); // ESC 取消结束回合
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
    }

    // ========== 手牌已满：共享弃牌面板（本地/联机远端同款）==========
    // payload: { hand:[{name,cost}], newCards:[{name,cost}], count:1|2 }
    function showDiscardPromptLocal(payload) {
        return new Promise((resolve) => {
            const hand = Array.isArray(payload?.hand) ? payload.hand : [];
            const newCards = Array.isArray(payload?.newCards) ? payload.newCards : [];
            const count = payload?.count === 2 ? 2 : 1;
            const allCards = [...hand, ...newCards];
            const overlay = document.createElement('div');
            overlay.className = 'discard-overlay';
            if (window.gameState) gameState.isModalOpen = true;
            const panel = document.createElement('div');
            panel.className = 'discard-panel';
            panel.innerHTML = translateText(`<h3>手牌已满 <span class="discard-count">${hand.length}/6</span></h3><p>请选择 <strong>${count}</strong> 张弃掉 · 原有手牌 + 新获得的牌</p>`);
            if (newCards.length) {
                const newPreview = document.createElement('div');
                newPreview.className = 'discard-new-card';
                newPreview.innerHTML = translateText(`新牌 ${newCards.map(c => `<span class="discard-new-item"><b>${c.name}</b><span class="discard-new-cost">${c.cost}费</span></span>`).join('')}`);
                panel.appendChild(newPreview);
            }
            const btnContainer = document.createElement('div');
            btnContainer.className = 'discard-buttons';
            const selected = new Set();
            let selectedIdx = -1;
            const buttons = [];
            let confirmBtn = null;
            let escRemove = null;
            const finish = (value) => { if (escRemove) escRemove(); overlay.remove(); if (window.gameState) gameState.isModalOpen = false; resolve(value); };
            allCards.forEach((card, idx) => {
                const btn = document.createElement('button');
                btn.className = 'discard-btn-choice';
                const isNew = idx >= hand.length;
                btn.innerHTML = translateText(`<span class="discard-card-name">${card.name}</span><span class="discard-card-cost">${card.cost}费</span>${isNew ? '<span class="discard-card-new">新牌</span>' : ''}`);
                btn.onclick = () => {
                    if (count === 1) { finish(idx); return; }
                    if (selected.has(idx)) {
                        selected.delete(idx);
                        btn.classList.remove('discard-selected');
                    } else if (selected.size < 2) {
                        selected.add(idx);
                        btn.classList.add('discard-selected');
                    }
                    if (confirmBtn) {
                        confirmBtn.disabled = selected.size !== 2;
                        confirmBtn.innerText = translateText(`已选 ${selected.size}/2 · 确认弃牌`);
                    }
                };
                buttons.push(btn);
                btnContainer.appendChild(btn);
            });
            panel.appendChild(btnContainer);
            if (count === 1) {
                const cancelBtn = document.createElement('button');
                cancelBtn.className = 'discard-btn-choice discard-cancel';
                cancelBtn.innerText = translateText('放弃获得新牌');
                cancelBtn.onclick = () => finish(-1);
                btnContainer.appendChild(cancelBtn);
                escRemove = typeof addEscClose === 'function' ? addEscClose(() => finish(-1)) : null;
            } else {
                confirmBtn = document.createElement('button');
                confirmBtn.className = 'discard-btn-choice';
                confirmBtn.innerText = translateText('已选 0/2 · 确认弃牌');
                confirmBtn.disabled = true;
                confirmBtn.style.cssText = 'background:linear-gradient(135deg,#b8862b,#8a6418);color:#fff;font-weight:bold;';
                confirmBtn.onclick = () => { if (selected.size === 2) finish([...selected]); };
                const cancelBtn = document.createElement('button');
                cancelBtn.className = 'discard-btn-choice discard-cancel';
                cancelBtn.innerText = translateText('取消（放弃新牌）');
                cancelBtn.onclick = () => finish([-1, -1]);
                const actions = document.createElement('div');
                actions.className = 'discard-actions';
                actions.appendChild(confirmBtn);
                actions.appendChild(cancelBtn);
                panel.appendChild(actions);
                escRemove = typeof addEscClose === 'function' ? addEscClose(() => finish([-1, -1])) : null;
            }
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
    }

    // ========== 极速回合/无限模式：手牌溢出1张时，从「手牌 + 新牌」中任选1张弃掉 ==========
    async function discardOneFromAll(side, newCards) {
        if (isModalLockedByRealOverlay()) return -1;
        if (aiActing && side === aiSide && typeof aiSelectDiscard2 === 'function') {
            const idx = aiSelectDiscard2(side, newCards);
            return (idx && idx.length) ? idx[0] : 0;
        }
        gameState.isModalOpen = true;
        const hand = gameState.players[side].hand;
        const allCards = [...hand, ...newCards];
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'discard-overlay';
            const panel = document.createElement('div');
            panel.className = 'discard-panel';
            panel.innerHTML = translateText(`<h3>手牌已满 <span class="discard-count">${hand.length}/6</span></h3><p>选择 <strong>1</strong> 张弃掉 · 原有手牌 + 新获得的牌，可弃掉新牌</p>`);
            const newPreview = document.createElement('div');
            newPreview.className = 'discard-new-card';
            newPreview.innerHTML = translateText(`新牌 ${newCards.map(c => `<span class="discard-new-item"><b>${c.name}</b><span class="discard-new-cost">${c.cost}费</span></span>`).join('')}`);
            panel.appendChild(newPreview);
            const btnContainer = document.createElement('div');
            btnContainer.className = 'discard-buttons';
            let selectedIdx = -1;
            const buttons = [];
            allCards.forEach((card, idx) => {
                const btn = document.createElement('button');
                btn.className = 'discard-btn-choice';
                const isNew = idx >= hand.length;
                btn.innerHTML = translateText(`<span class="discard-card-name">${card.name}</span><span class="discard-card-cost">${card.cost}费</span>${isNew ? '<span class="discard-card-new">新牌</span>' : ''}`);
                btn.onclick = () => {
                    if (selectedIdx === idx) { selectedIdx = -1; btn.classList.remove('discard-selected'); }
                    else { if (selectedIdx >= 0 && buttons[selectedIdx]) buttons[selectedIdx].classList.remove('discard-selected'); selectedIdx = idx; btn.classList.add('discard-selected'); }
                    confirmBtn.disabled = selectedIdx < 0;
                };
                buttons[idx] = btn;
                btnContainer.appendChild(btn);
            });
            const confirmBtn = document.createElement('button');
            confirmBtn.className = 'discard-btn-choice';
            confirmBtn.innerText = translateText('确认弃牌并加入新牌');
            confirmBtn.disabled = true;
            confirmBtn.style.cssText = 'background:linear-gradient(135deg,#b8862b,#8a6418);color:#fff;font-weight:bold;';
            let escRemove = null;
            const finish = (v) => { if (escRemove) escRemove(); overlay.remove(); gameState.isModalOpen = false; resolve(v); };
            confirmBtn.onclick = () => { if (selectedIdx < 0) return; finish(selectedIdx); };
            const cancelBtn = document.createElement('button');
            cancelBtn.className = 'discard-btn-choice discard-cancel';
            cancelBtn.innerText = translateText('放弃获得新牌');
            cancelBtn.onclick = () => finish(-1);
            if (typeof addEscClose === 'function') escRemove = addEscClose(() => finish(-2));  // ESC = 取消结束回合（不放牌，不算放弃）
            panel.appendChild(btnContainer);
            const btnRow = document.createElement('div');
            btnRow.className = 'discard-actions';
            btnRow.appendChild(confirmBtn);
            btnRow.appendChild(cancelBtn);
            panel.appendChild(btnRow);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
    }

    // ========== 极速回合：手牌满时弃2张 ==========
    async function discardForNewCards2(side, newCards) {
        if (isModalLockedByRealOverlay()) return [-1, -1];
        // AI 自动弃2张
        if (aiActing && side === aiSide && typeof aiSelectDiscard2 === 'function') {
            const indices = aiSelectDiscard2(side, newCards);
            addLog(trText(`🤖 AI 弃掉了 ${indices.map(i => gameState.players[side].hand[i]?.name || newCards[i - gameState.players[side].hand.length]?.name).join('、')}`, `🤖 AI discard ${indices.map(i => gameState.players[side].hand[i]?.name || newCards[i - gameState.players[side].hand.length]?.name).join('、')}`));
            return indices;
        }
        // 联机：转发给远程端（同款卡牌面板，一次选 2 张）
        if (typeof networkShouldForwardPrompt === 'function' && networkShouldForwardPrompt(side)) {
            const hand = gameState.players[side].hand.map(c => ({ name: c.name, cost: c.cost }));
            const newCardsData = newCards.map(c => ({ name: c.name, cost: c.cost }));
            const value = await networkRequestPrompt({ kind: 'discard', hand, newCards: newCardsData, count: 2 });
            if (Array.isArray(value) && value.length === 2
                && value.every(i => Number.isInteger(i) && i >= 0 && i < hand.length + newCardsData.length)
                && value[0] !== value[1]) {
                return value;
            }
            return [-1, -1];
        }
        return await discardForNewCards2Local(side, newCards);
    }

    async function discardForNewCards2Local(side, newCards) {
        if (isModalLockedByRealOverlay()) return [-1, -1];
        if (aiActing && side === aiSide && typeof aiSelectDiscard2 === 'function') {
            const indices = aiSelectDiscard2(side, newCards);
            addLog(trText(`🤖 AI 弃掉了2张手牌`, `🤖 AI discard 2 hand`));
            return indices;
        }
        gameState.isModalOpen = true;
        const hand = gameState.players[side].hand;
        const allCards = [...hand, ...newCards];
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'discard-overlay';
            const panel = document.createElement('div');
            panel.className = 'discard-panel';
            panel.innerHTML = translateText(`<h3>手牌已满 <span class="discard-count">${hand.length}/6</span></h3><p>请选择 <strong>2</strong> 张弃掉 · 原有手牌 + 新获得的牌</p>`);
            const newPreview = document.createElement('div');
            newPreview.className = 'discard-new-card';
            newPreview.innerHTML = translateText(`新牌 ${newCards.map(c => `<span class="discard-new-item"><b>${c.name}</b><span class="discard-new-cost">${c.cost}费</span></span>`).join('')}`);
            panel.appendChild(newPreview);
            const btnContainer = document.createElement('div');
            btnContainer.className = 'discard-buttons';
            const selected = new Set();
            const buttons = [];
            allCards.forEach((card, idx) => {
                const btn = document.createElement('button');
                btn.className = 'discard-btn-choice';
                const isNew = idx >= hand.length;
                btn.innerHTML = translateText(`<span class="discard-card-name">${card.name}</span><span class="discard-card-cost">${card.cost}费</span>${isNew ? '<span class="discard-card-new">新牌</span>' : ''}`);
                btn.onclick = () => {
                    if (selected.has(idx)) {
                        selected.delete(idx);
                        btn.classList.remove('discard-selected');
                    } else if (selected.size < 2) {
                        selected.add(idx);
                        btn.classList.add('discard-selected');
                    }
                    confirmBtn.disabled = selected.size !== 2;
                    confirmBtn.innerText = translateText(`已选 ${selected.size}/2 · 确认弃牌`);
                };
                buttons.push(btn);
                btnContainer.appendChild(btn);
            });
            const confirmBtn = document.createElement('button');
            confirmBtn.className = 'discard-btn-choice';
            confirmBtn.innerText = translateText(`已选 0/2 · 确认弃牌`);
            confirmBtn.disabled = true;
            confirmBtn.style.cssText = 'background:linear-gradient(135deg,#b8862b,#8a6418);color:#fff;font-weight:bold;';
            let escRemove3 = null;
            const finishDiscard2 = (v) => { if (escRemove3) escRemove3(); overlay.remove(); gameState.isModalOpen = false; resolve(v); };
            confirmBtn.onclick = () => {
                if (selected.size !== 2) return;
                finishDiscard2([...selected]);
            };
            const cancelBtn = document.createElement('button');
            cancelBtn.innerText = translateText('取消（放弃新牌）');
            cancelBtn.className = 'discard-btn-choice discard-cancel';
            cancelBtn.onclick = () => finishDiscard2([-1, -1]);
            panel.appendChild(btnContainer);
            const btnRow = document.createElement('div');
            btnRow.className = 'discard-actions';
            btnRow.appendChild(confirmBtn);
            btnRow.appendChild(cancelBtn);
            panel.appendChild(btnRow);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            escRemove3 = addEscClose(() => finishDiscard2([-2, -2])); // ESC = 取消结束回合
        });
    }

    // ========== 死亡回合：平局/胜负判定 ==========
    function canSideDamageBase(side, checkMana) {
        // 检查场上单位
        for (const unit of gameState.units) {
            // 双鱼座不能攻击敌方本体（v16.44：不能把它的 1 点法伤算作「可对城池造成伤害」）
            if (unit.side === side && !unit.isMirror && unit.life > 0 && unit.cardName !== "双鱼座") {
                if (hasAttackAbility(unit)) return true;
                // 临时攻击加成（鼓手鼓舞）对物伤/法伤单位均生效
                if (unit.tempAttackBonus > 0 && (unit.dmgType === '⚔️' || unit.dmgType === '🔮')) return true;
                // 祭献加成（一次性，仅物理）
                if (unit.nextAttackBonus > 0 && unit.dmgType === '⚔️') return true;
                // 炽炎射手蓄力释放回合有法伤加成
                if ((unit.blazeBonusDmg || 0) > 0) return true;
            }
        }
        // 检查场上是否有鼓手（可鼓舞友方单位造成伤害）
        for (const unit of gameState.units) {
            if (unit.side === side && unit.cardName === "鼓手" && unit.life > 0) return true;
        }
        // 死亡回合：手牌和预牌堆需检查费用是否足够打出（双鱼座不能攻击本体，排除）
        const mana = gameState.players[side].mana;
        // 检查手牌
        for (const card of gameState.players[side].hand) {
            if (card.name !== "双鱼座" && card.dmgValue > 0 && (!checkMana || mana >= card.cost)) return true;
        }
        // 检查预牌堆
        for (const card of gameState.players[side].prepool) {
            if (card.name !== "双鱼座" && card.dmgValue > 0 && (!checkMana || mana >= card.cost)) return true;
        }
        return false;
    }

    // ========== 死亡回合：僵局宽限 / 预警 / 终局判定（v16.43） ==========
    // 设计目标：长对局更宽容——进入死亡回合不再立刻判平；先给宽限与倒计时提示，
    // 只有真正长时间无进展、双方确实无法威胁城池、或达到硬上限时才按城池生命结算。
    function getBaseHpVerdict() {
        const hp0 = gameState.players[0].hp;
        const hp1 = gameState.players[1].hp;
        if (hp0 > hp1) return 0;
        if (hp1 > hp0) return 1;
        return -1; // 城池生命相同才是平局
    }

    // 死亡回合内「连续无城池伤害」计数：每个大回合只在蓝方回合开始比较一次。
    // 从进入死亡回合的那一个大回合起算（此前加费阶段慢节奏是正常的，不应算作僵局）。
    function trackDeathRoundNoProgress(bigRound) {
        const hp0 = gameState.players[0].hp;
        const hp1 = gameState.players[1].hp;
        if (bigRound <= ENDGAME.DEATH_ROUND_START) {
            gameState._deathRoundPrevHp = { 0: hp0, 1: hp1 };
            gameState.deathRoundNoProgressRounds = 0;
            return;
        }
        const prev = gameState._deathRoundPrevHp || { 0: hp0, 1: hp1 };
        if (prev[0] === hp0 && prev[1] === hp1) {
            gameState.deathRoundNoProgressRounds = (gameState.deathRoundNoProgressRounds || 0) + 1;
        } else {
            gameState.deathRoundNoProgressRounds = 0;
        }
        gameState._deathRoundPrevHp = { 0: hp0, 1: hp1 };
    }

    // 终局判定：返回 null = 继续对局（可能已更新预警）；返回对象 = 按城池生命结算。
    function evaluateEndgame(side, bigRound) {
        const hp0 = gameState.players[0].hp;
        const hp1 = gameState.players[1].hp;
        const side0CanDamage = canSideDamageBase(0, true);
        const side1CanDamage = canSideDamageBase(1, true);
        const blocked = !side0CanDamage && !side1CanDamage;

        // 「双方都无法威胁城池」按大回合累计，只在蓝方回合推进一次；一旦恢复威胁立即清零（任一方回合都算）。
        if (!blocked) {
            gameState.stalemateBlockedRounds = 0;
        } else if (side === 0) {
            gameState.stalemateBlockedRounds = (gameState.stalemateBlockedRounds || 0) + 1;
        }
        const blockedRounds = gameState.stalemateBlockedRounds || 0;
        const noProgressRounds = gameState.deathRoundNoProgressRounds || 0;

        let reason = null;
        if (bigRound >= ENDGAME.HARD_TURN_LIMIT) reason = 'hardLimit';
        else if (blocked && blockedRounds > ENDGAME.BLOCKED_GRACE_ROUNDS) reason = 'blocked';
        else if (noProgressRounds >= ENDGAME.NO_BASE_DAMAGE_LIMIT) reason = 'noProgress';

        if (reason) {
            gameState.endgameWarning = null;
            return { result: getBaseHpVerdict(), reason, bigRound, hp0, hp1, blockedRounds, noProgressRounds };
        }

        // ── 预警：取最紧迫的一条；战报只在蓝方回合（每个大回合一次）提示 ──
        const warnings = [];
        const hardLeft = ENDGAME.HARD_TURN_LIMIT - bigRound;
        if (hardLeft > 0 && hardLeft <= ENDGAME.WARNING_LEAD_ROUNDS) {
            warnings.push({ kind: 'hardLimit', left: hardLeft });
        }
        if (blocked && blockedRounds > 0) {
            const blockLeft = ENDGAME.BLOCKED_GRACE_ROUNDS + 1 - blockedRounds;
            if (blockLeft > 0) warnings.push({ kind: 'blocked', left: blockLeft });
        }
        const noProgressLeft = ENDGAME.NO_BASE_DAMAGE_LIMIT - noProgressRounds;
        if (noProgressLeft > 0 && noProgressLeft <= ENDGAME.WARNING_LEAD_ROUNDS) {
            warnings.push({ kind: 'noProgress', left: noProgressLeft });
        }
        warnings.sort((a, b) => a.left - b.left);
        const nextWarning = warnings[0] || null;
        const prevWarning = gameState.endgameWarning || null;
        gameState.endgameWarning = nextWarning;

        if (nextWarning && (!prevWarning || prevWarning.kind !== nextWarning.kind || prevWarning.left !== nextWarning.left)) {
            if (side === 0) logEndgameWarning(nextWarning, { hp0, hp1 });
        } else if (!nextWarning && prevWarning) {
            addLog(trText('✅ 僵局解除：城池压力恢复，对局继续！', '✅ Stalemate lifted: pressure on the base is gone, keep playing!'));
            showToast(trText('✅ 僵局解除，继续对战', '✅ Stalemate lifted, keep playing'));
        }
        return null;
    }

    function logEndgameWarning(warning, ctx) {
        const hpText = `${ctx.hp0} 对 ${ctx.hp1}`;
        if (warning.kind === 'blocked') {
            addLog(trText(`⚠️ 僵局预警：双方目前均无法威胁敌方城池，宽限期还剩 ${warning.left} 个大回合（城池 ${hpText}）。任意一方造成城池伤害即可解除。`, `⚠️ Stalemate warning: neither side can threaten the enemy base. Grace period: ${warning.left} big round(s) left (base HP ${hpText}). Deal base damage to lift it.`));
        } else if (warning.kind === 'noProgress') {
            addLog(trText(`⚠️ 僵局预警：已连续 ${gameState.deathRoundNoProgressRounds} 个大回合未对敌方城池造成伤害，还有 ${warning.left} 个大回合将按城池生命结算（${hpText}）。`, `⚠️ Stalemate warning: no base damage for ${gameState.deathRoundNoProgressRounds} big rounds. Settlement by base HP in ${warning.left} big round(s) (${hpText}).`));
        } else {
            addLog(trText(`⏳ 终局预警：即将达到 ${ENDGAME.HARD_TURN_LIMIT} 大回合硬性上限，还有 ${warning.left} 个大回合将按城池生命结算（${hpText}）。`, `⏳ Endgame warning: approaching the ${ENDGAME.HARD_TURN_LIMIT}-big-round hard limit. Settlement by base HP in ${warning.left} big round(s) (${hpText}).`));
        }
        showToast(trText(`⚠️ 距强制结算还剩 ${warning.left} 个大回合`, `⚠️ Forced settlement in ${warning.left} big round(s)`));
    }

    // 统一终局出口：记录结算原因 → 按城池生命判胜负/平局（HP 相同才平局）
    async function finishEndgameByJudgement(endgame) {
        const { result, reason, hp0, hp1, blockedRounds, noProgressRounds } = endgame;
        let reasonText;
        if (reason === 'hardLimit') {
            reasonText = trText(`达到 ${ENDGAME.HARD_TURN_LIMIT} 大回合硬性上限`, `the ${ENDGAME.HARD_TURN_LIMIT}-big-round hard limit was reached`);
        } else if (reason === 'blocked') {
            reasonText = trText(`双方连续 ${blockedRounds} 个大回合无法威胁城池`, `both sides were unable to threaten the base for ${blockedRounds} big rounds`);
        } else {
            reasonText = trText(`连续 ${noProgressRounds} 个大回合未造成城池伤害`, `no base damage for ${noProgressRounds} big rounds`);
        }
        const resultText = result === -1
            ? trText('平局', 'Draw')
            : trText(`${result === 0 ? '蓝方' : '红方'}获胜`, `${result === 0 ? 'Blue' : 'Red'} wins`);
        addLog(trText(`🏁 终局判定（${reasonText}）：按城池生命 ${hp0} 对 ${hp1} 结算，${resultText}！`, `🏁 Endgame (${reasonText}): base HP ${hp0} vs ${hp1}, ${resultText}!`));
        showToast(trText(`🏁 ${resultText}！（${hp0} 对 ${hp1}）`, `🏁 ${resultText}! (${hp0} vs ${hp1})`));
        gameState.deathRoundActive = false;
        gameState.endgameWarning = null;
        renderUI();
        await finalizeGame(result);
    }

    // ========== 死亡回合：投降 / 求和 ==========
    // 进入死亡回合（>=25大回合）后开放：主动投降（对方获胜）或向对方申请求和（对方同意则平局）
    function deathSideName(s) { return s === 0 ? '蓝方' : '红方'; }

    // 结束对局（投降/求和统一出口；与 startTurn 死亡回合判定结束方式一致）
    async function finishGameBySurrender(offerSide) {
        const winnerSide = 1 - offerSide;
        addLog(trText(`🏳️ ${deathSideName(offerSide)} 投降，${deathSideName(winnerSide)} 获胜！`, `🏳️ ${deathSideName(offerSide)} surrenders, ${deathSideName(winnerSide)} wins!`));
        showToast(trText(`🏳️ ${deathSideName(winnerSide)} 获胜！`, `🏳️ ${deathSideName(winnerSide)} wins!`));
        gameState.deathRoundActive = false;
        gameState.endgameWarning = null;
        renderUI();
        await finalizeGame(winnerSide);
    }
    async function finishGameByDraw() {
        addLog(trText(`🤝 双方同意求和，平局！`, `🤝 Both sides agree to a draw!`));
        showToast(trText(`🤝 平局！`, `🤝 Draw!`));
        gameState.deathRoundActive = false;
        gameState.endgameWarning = null;
        renderUI();
        await finalizeGame(-1);
    }

    // AI 回应求和：血量不吃亏时同意，否则小概率同意
    function aiAcceptDraw() {
        if (aiSide < 0) return false;
        const aiHp = gameState.players[aiSide].hp;
        const pSide = 1 - aiSide;
        const pHp = gameState.players[pSide].hp;
        if (aiHp >= pHp) return true;
        return Math.random() < 0.3;
    }

    // 主动投降（按钮入口）：联机由本方发起，热座选择投降方
    async function requestSurrender() {
        if (isModalLockedByRealOverlay()) return;
        if (tutorialState && tutorialState.active) { tutorialBlock('投降'); return; }
        // 联机：客机直接把本方投降指令发给主机（不经过回合门禁）
        if (networkActive()) {
            if (networkIsGuest()) { networkSendAction({ type: 'surrender', side: networkMySide() }); showToast(trText(`🏳️ 已向主机发送投降请求`, `🏳️ Surrender request sent to host`)); return; }
            const confirmed = await showConfirm(trText('确定要投降吗？认输后对方获胜。', 'Surrender? The opponent wins.'), true);
            if (!confirmed) return;
            await finishGameBySurrender(networkMySide());
            return;
        }
        // 人机：投降方 = 玩家阵营
        if (aiSide >= 0) {
            const confirmed = await showConfirm(trText('确定要投降吗？认输后对方获胜。', 'Surrender? The opponent wins.'), true);
            if (!confirmed) return;
            await finishGameBySurrender(1 - aiSide);
            return;
        }
        // 热座：选择投降方
        const choice = await showSelect([trText('🔵 蓝方投降', '🔵 Blue surrenders'), trText('🔴 红方投降', '🔴 Red surrenders')], trText('哪一方投降？', 'Which side surrenders?'), { forceShow: true });
        if (choice !== 0 && choice !== 1) return;
        const confirmed = await showConfirm(trText(`${deathSideName(choice)} 确定要投降吗？认输后对方获胜。`, `${deathSideName(choice)}: surrender? The opponent wins.`), true);
        if (!confirmed) return;
        await finishGameBySurrender(choice);
    }

    // 主机权威处理求和请求：决策方 = 接受方（远程时弹窗转发到客机）
    async function handleDrawOffer(offerSide) {
        const acceptSide = 1 - offerSide;
        networkPromptSide = acceptSide;
        const accepted = await showConfirm(trText(`${deathSideName(offerSide)} 请求求和，${deathSideName(acceptSide)} 是否同意平局？`, `${deathSideName(offerSide)} offers a draw. ${deathSideName(acceptSide)}, do you accept a draw?`), true);
        if (accepted) {
            await finishGameByDraw();
        } else {
            addLog(trText(`${deathSideName(offerSide)} 的求和请求被 ${deathSideName(acceptSide)} 拒绝`, `${deathSideName(offerSide)}'s draw offer was declined by ${deathSideName(acceptSide)}`));
            showToast(trText(`🤝 求和被拒绝`, `🤝 Draw offer declined`));
        }
    }

    // 申请求和（按钮入口）
    async function requestDraw() {
        if (isModalLockedByRealOverlay()) return;
        if (tutorialState && tutorialState.active) { tutorialBlock('求和'); return; }
        // 联机：客机发给主机；主机本地发起
        if (networkActive()) {
            if (networkIsGuest()) { networkSendAction({ type: 'drawOffer', side: networkMySide() }); showToast(trText(`🤝 已向主机发送求和请求`, `🤝 Draw offer sent to host`)); return; }
            await handleDrawOffer(networkMySide());
            return;
        }
        // 人机：玩家发起，AI 应答
        if (aiSide >= 0) {
            const offerSide = 1 - aiSide;
            addLog(trText(`${deathSideName(offerSide)} 发起求和请求...`, `${deathSideName(offerSide)} offers a draw...`));
            const accepted = aiAcceptDraw();
            if (accepted) {
                addLog(trText(`🤖 AI 同意求和，平局！`, `🤖 AI accepts the draw!`));
                await finishGameByDraw();
            } else {
                addLog(trText(`🤖 AI 拒绝了求和请求`, `🤖 AI declined the draw offer`));
                showToast(trText(`🤝 求和被拒绝`, `🤝 Draw offer declined`));
            }
            return;
        }
        // 热座：选择发起方，再向另一方确认
        const choice = await showSelect([trText('🔵 蓝方发起求和', '🔵 Blue offers draw'), trText('🔴 红方发起求和', '🔴 Red offers draw')], trText('谁发起求和？', 'Who offers a draw?'), { forceShow: true });
        if (choice !== 0 && choice !== 1) return;
        addLog(trText(`${deathSideName(choice)} 发起求和请求...`, `${deathSideName(choice)} offers a draw...`));
        const accepted = await showConfirm(trText(`${deathSideName(choice)} 请求求和，${deathSideName(1 - choice)} 是否同意平局？`, `${deathSideName(choice)} offers a draw. ${deathSideName(1 - choice)}, do you accept a draw?`), true);
        if (accepted) {
            await finishGameByDraw();
        } else {
            addLog(trText(`${deathSideName(1 - choice)} 拒绝了求和请求`, `${deathSideName(1 - choice)} declined the draw offer`));
            showToast(trText(`🤝 求和被拒绝`, `🤝 Draw offer declined`));
        }
    }

    // ========== showSelect 和 showConfirm（修复 AI 鬼魂问题） ==========
    // 在 forceShow 弹窗（AI 给人类看的防御弹窗）返回后，如果检测到 aiActing 从 true 变为 false，
    // 说明游戏已在弹窗期间被重置，放弃本次操作，返回默认取消值，防止旧 AI 继续执行。

    async function showSelect(options, title, opts = {}) {
        if (isModalLockedByRealOverlay()) { networkPromptSide = null; return -1; }
        // 远程联机：弹窗决策方为远程玩家时，转发到远程端
        if (networkActive()) {
            const decisionSide = networkPromptSide !== null ? networkPromptSide : gameState.turn;
            networkPromptSide = null;
            if (networkShouldForwardPrompt(decisionSide)) {
                gameState.isModalOpen = true;
                const answer = await networkRequestPrompt({ kind: 'select', options, title, opts });
                gameState.isModalOpen = false;
                return answer;
            }
        }
        return await showSelectLocal(options, title, opts);
    }

    async function showSelectLocal(options, title, opts = {}) {
        if (isModalLockedByRealOverlay()) return -1;
        // AI 自动选择（除非 forceShow 强制向人类展示；aiSideForce 指定决策方为 AI 时也自动选择——用于人机模式下 AI 方的亡语等弹窗，玩家回合击杀 AI 单位时 aiActing 为 false 也由 AI 决定）
        if ((aiActing || opts.aiSideForce) && !opts.forceShow) {
            const choice = typeof opts.aiChoice === 'function' ? opts.aiChoice(options) : 0;
            addLog(trText(`🤖 AI 选择: ${options[choice] || '跳过'} (来自: ${title})`, `🤖 AI select: ${options[choice] || '跳过'} (from: ${title} )`));
            return choice;
        }

        // 记录弹窗前的 AI 状态
        const wasActing = aiActing;

        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.className = 'custom-modal';
            let listHtml = '<div class="select-list">';
            options.forEach((opt, idx) => {
                listHtml += `<div class="select-item" data-index="${idx}">${escapeHtml(opt)}</div>`;
            });
            listHtml += '</div>';
            modal.innerHTML = translateText(`<div class="custom-modal-content"><p>${escapeHtml(title)}</p>${listHtml}<div class="custom-modal-buttons"><button class="custom-modal-btn cancel">取消</button></div></div>`);

            const items = modal.querySelectorAll('.select-item');
            items.forEach(item => {
                item.onclick = () => {
                    const idx = parseInt(item.dataset.index);
                    modal.remove();
                    gameState.isModalOpen = false;
                    // 如果游戏在弹窗期间被重置，返回 -1（取消）
                    if (wasActing && !aiActing) {
                        resolve(-1);
                    } else {
                        resolve(idx);
                    }
                };
            });
            modal.querySelector('.cancel').onclick = () => {
                modal.remove();
                gameState.isModalOpen = false;
                resolve(-1);  // 取消按钮固定返回 -1（两个分支相同，简化冗余 if-else）
            };
            document.body.appendChild(modal);
        });
    }

    async function showConfirm(message, forceShow = false) {
        // v18.41：AI 回合即使残留 isModalOpen 也要自动确认，避免 endTurn 被拦住后 AI 侧永久卡住
        if (typeof aiActing !== 'undefined' && aiActing && !forceShow) return true;
        if (isModalLockedByRealOverlay()) { networkPromptSide = null; return false; }
        // 远程联机：弹窗决策方为远程玩家时，转发到远程端
        if (networkActive()) {
            const decisionSide = networkPromptSide !== null ? networkPromptSide : gameState.turn;
            networkPromptSide = null;
            if (networkShouldForwardPrompt(decisionSide)) {
                gameState.isModalOpen = true;
                const answer = await networkRequestPrompt({ kind: 'confirm', message, forceShow });
                gameState.isModalOpen = false;
                return answer === true || answer === 1;
            }
        }
        return await showConfirmLocal(message, forceShow);
    }

    async function showConfirmLocal(message, forceShow = false) {
        // v18.41：AI 自动确认优先于 isModalOpen，防止残留弹窗标志卡住 AI 结束回合
        if (typeof aiActing !== 'undefined' && aiActing && !forceShow) {
            return true;
        }
        if (isModalLockedByRealOverlay()) return false;

        // 记录弹窗前的 AI 状态
        const wasActing = aiActing;

        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.className = 'custom-modal';
            modal.innerHTML = `<div class="custom-modal-content"><p>${escapeHtml(translateText(message))}</p><div class="custom-modal-buttons"><button class="custom-modal-btn confirm">${t('common.confirm')}</button><button class="custom-modal-btn cancel">${t('common.cancel')}</button></div></div>`;
            // ESC = 取消（与取消按钮一致）；Enter = 确认（确认按钮默认聚焦，回车即确认）
            let escRemove = null;
            let enterRemove = null;
            escRemove = addEscClose(() => { escRemove(); if (enterRemove) enterRemove(); modal.remove(); gameState.isModalOpen = false; resolve(false); });
            const finishConfirm = () => {
                if (escRemove) escRemove();
                if (enterRemove) enterRemove();
                modal.remove();
                gameState.isModalOpen = false;
                resolve((wasActing && !aiActing) ? false : true);
            };
            const finishCancel = () => {
                if (escRemove) escRemove();
                if (enterRemove) enterRemove();
                modal.remove();
                gameState.isModalOpen = false;
                resolve(false);
            };
            modal.querySelector('.confirm').onclick = finishConfirm;
            modal.querySelector('.cancel').onclick = finishCancel;
            document.body.appendChild(modal);
            // Enter 直接触发确认；焦点落在确认按钮上（键盘流：Tab 切换 / Enter 确认 / Esc 取消）
            const confirmBtn = modal.querySelector('.confirm');
            enterRemove = addKeyDown('Enter', () => { finishConfirm(); });
            try { confirmBtn.focus(); } catch (e) {}
        });
    }

    async function showMessage(message) {
        if (isModalLockedByRealOverlay()) return;
        // AI 自动关闭消息，但游戏结束消息必须向人类展示
        if (aiActing && !/胜利|Victory|获胜|wins|Defeat|失败|平局|Draw|Game Over|游戏结束/.test(message)) { return; } // i18n：双语结束消息判断
        gameState.isModalOpen = true;
        return new Promise((resolve) => {
        const modal = document.createElement('div'); modal.className = 'custom-modal'; modal.innerHTML = `<div class="custom-modal-content"><p>${escapeHtml(translateText(message))}</p><div class="custom-modal-buttons"><button class="custom-modal-btn confirm">${t('common.confirm')}</button></div></div>`; let escRemove = null; escRemove = addEscClose(() => { if (escRemove) escRemove(); modal.remove(); gameState.isModalOpen = false; resolve(); }); modal.querySelector('.confirm').onclick = () => { if (escRemove) escRemove(); modal.remove(); gameState.isModalOpen = false; resolve(); }; document.body.appendChild(modal); }); }

    // 鞑靼·野蛮意志：攻击造成伤害的 100% 转化为自身护盾（本次意志期间上限 2 点）
    function tatarGainShield(unit, dmg) {
        if (!unit || !(unit.savageWillTurns > 0) || !(dmg > 0)) return;
        if (!unit.externalShieldSources) unit.externalShieldSources = {};
        const key = 'savage_' + unit.id;
        const cur = unit.externalShieldSources[key] || 0;
        const add = Math.min(dmg, Math.max(0, 2 - cur));
        if (add > 0) {
            unit.externalShieldSources[key] = cur + add;
            if (typeof recalcShieldValue === 'function') recalcShieldValue(unit);
            addLog(trText(`🐗 ${unit.cardName} 野蛮意志：${dmg} 点伤害转化为护盾 +${add}（当前护盾 ${unit.shieldValue}）`, `🐗 ${unit.cardName} Savage Will: ${dmg} damage converts into +${add} shield (now ${unit.shieldValue})`));
        }
    }

    // 占星师·星坠结算：锁几次打几次；每次对该格当前所有敌人造成 2 点 AOE 法伤并眩晕 2 小回合（不叠加）
    async function resolveStarLocks(caster) {
        if (!caster || !caster.starLocks || !caster.starLocks.length) return;
        const locks = caster.starLocks.slice();
        caster.starLocks = null;
        addLog(trText(`🌠 ${caster.cardName} 的星坠落下：${locks.length} 个格子被锁定`, `🌠 ${caster.cardName} starfall descends: ${locks.length} cells locked`));
        for (const lock of locks) {
            for (let hit = 0; hit < (lock.count || 1); hit++) {
                const targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && !u.isMirror && u.row === lock.row && u.col === lock.col);
                if (!targets.length) continue;
                for (const e of targets) {
                    if (e.life <= 0) continue;
                    await applyDamageWithSource(e, 2, caster, false, "🔮", { skipAssistAttack: true });
                    if (e.life > 0) {
                        const immune = (typeof isControlImmune === "function") ? isControlImmune(e, "stun") : false;
                        if (!immune) { e.stun = Math.max(e.stun || 0, 2); addLog(trText(`💫 ${e.cardName} 被星坠眩晕 2 小回合`, `💫 ${e.cardName} stunned by starfall 2 mini-turns`)); }
                    }
                }
            }
        }
        caster.skillCooldown = 12;  // 蓄力完成 → 进入 12 小回合冷却
        addLog(trText(`🌠 ${caster.cardName} 的星坠完成，进入 12 小回合冷却`, `🌠 ${caster.cardName} starfall complete, 14 mini-turn cooldown`));
        renderUI();
    }

    // ════════════ 单人无限模式：敌方（龙兵）回合 ════════════
    // 规则：敌方城池行的 3 格，每格不足 2 只就各生成 1 只龙兵；龙兵生成当回合待机，下个敌方回合开始行动；
    //      行动优先级：攻击（就近：先自身格，再正前方一格，对该格内所有我方单位 AOE）＞ 攻击本体（在城下时）＞ 前进一格。
    const DRAGON_ENEMY_CASTLE_ROW = 0;   // 敌方（红方）城池行
    const DRAGON_PLAYER_CASTLE_ROW = 4;  // 玩家（蓝方）城池行

    function createDragonSoldierUnit(row, col, side, bigRound) {
        const def = CARD_LIBRARY.find(c => c.name === "龙兵") || { life: 6, dmgType: "⚔️", dmgValue: 2 };
        return {
            id: createUnitId(), cardName: "龙兵", side: side, row: row, col: col,
            life: def.life || 6, maxLife: def.life || 6, dmgType: def.dmgType || "⚔️", dmgValue: def.dmgValue || 2,
            range: 1, speed: 1, moved: false, movesLeftThisTurn: 1, attacksLeftThisTurn: 1,
            stun: 0, silenced: 0, weakenedTurns: 0, weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0,
            shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {}, magicShieldValue: 0,
            absoluteImmunityTurns: 0, invincibleTurns: 0, bountyLevel: 0, reviveTimesLeft: 0, extraAttacks: 0,
            equipmentId: null, isMirror: false, isAssimilator: false, isTwinPhantom: false, pendingRevive: false,
            _fromPool: false, _dragon: true, _dragonReady: false, _dragonReadyBigRound: bigRound + 1
        };
    }

    function dragonEnemiesInCell(row, col, side) {
        if (row < 0 || row > 4) return [];
        // v16.63：排除不可选中的双鱼座——龙兵的就近选格（自身格→正前方）不应被双鱼座占住
        return gameState.units.filter(u => u.side !== side && u.life > 0 && u.row === row && u.col === col && !u.isMirror && !u.isTwinPhantom && !isPisces(u));
    }

    async function spawnDragonSoldiers() {
        const side = 1;
        const bigRound = Math.ceil(gameState.matchStats.turnCount / 2);
        let spawned = 0;
        for (let col = 0; col < 3; col++) {
            // 城池格有玩家单位时不生成（龙兵不能与敌方重合）
            if (gameState.units.some(u => u.side !== side && u.life > 0 && u.row === DRAGON_ENEMY_CASTLE_ROW && u.col === col && !u.isMirror)) continue;
            // v16.85：容量统一走 canAddUnit（含皇后 +1 上限；不占格单位不计入），与其它放置/移动同口径
            if (!canAddUnit(DRAGON_ENEMY_CASTLE_ROW, col, side)) continue;  // 该城池格已满：不生成
            const dragon = createDragonSoldierUnit(DRAGON_ENEMY_CASTLE_ROW, col, side, bigRound);
            if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(dragon);
            gameState.units.push(dragon);
            spawned++;
        }
        if (spawned > 0) {
            addLog(trText(`🐉 敌方城池生成 ${spawned} 只龙兵（下个敌方回合开始行动）`, `🐉 Enemy castle spawns ${spawned} Dragon Soldier(s), they act from next enemy turn`));
            showToast(trText(`🐉 龙兵 ×${spawned} 降临敌方城池`, `🐉 Dragon Soldier ×${spawned}`));
        }
    }

    // 龙兵：尝试攻击一次（自身格 → 正前方一格，就近原则；都已无敌人则尝试打本体）
    async function tryDragonAttack(unit) {
        if (!unit || unit.life <= 0 || !gameState.units.includes(unit)) return false;
        const forward = unit.side === 1 ? 1 : -1;
        // 谄媚：被谄媚的龙兵不能对带邪吻的我方单位造成任何伤害（与普通单位一致）
        const notBlocked = (e) => !(typeof isFlatterBlocked === 'function' && isFlatterBlocked(unit, e));
        const ownCell = dragonEnemiesInCell(unit.row, unit.col, unit.side).filter(notBlocked);
        const frontCell = dragonEnemiesInCell(unit.row + forward, unit.col, unit.side).filter(notBlocked);
        // 嘲讽（显眼包）：攻击范围内有显眼包时，优先把它所在格作为目标（就近原则之上）
        const tauntInOwn = ownCell.find(e => e.cardName === "显眼包");
        const tauntInFront = frontCell.find(e => e.cardName === "显眼包");
        let targets = null, targetRow = null;
        if (tauntInOwn) { targets = ownCell; targetRow = unit.row; }
        else if (tauntInFront) { targets = frontCell; targetRow = unit.row + forward; }
        else if (ownCell.length > 0) { targets = ownCell; targetRow = unit.row; }
        else if (frontCell.length > 0) { targets = frontCell; targetRow = unit.row + forward; }
        // 弱化（法师/弱化师）：被弱化的龙兵造成的伤害无效——与普通单位 performAttack/attackBase 同口径。
        // v16.88：龙兵以前单位分支靠 applyDamageWithSource 的弱化拦截（HP 不变但会补一条虚假的范围伤害日志/飘字），
        // 本体分支直接走 applyBaseAttackDamage 更是完全绕过弱化、真能砍城；现在在确认「确实有可攻击目标/本体」后
        // 统一在结算前拦截，消耗本次攻击动作，不写伤害日志、不飘字、不记本体伤害统计。
        const willHitBase = unit.row + forward === DRAGON_PLAYER_CASTLE_ROW;
        if ((targets || willHitBase) && (unit.weakenedTurns || 0) > 0) {
            addLog(trText(`📉 ${unit.cardName} 被弱化，本回合造成的伤害无效！`, `📉 ${unit.cardName} was weakened, this turn deals of damage is negated!`));
            showToast(trText(`📉 ${unit.cardName} 伤害无效`, `📉 ${unit.cardName} damage is negated`));
            unit.attacksLeftThisTurn = Math.max(0, (unit.attacksLeftThisTurn || 1) - 1);
            return true;
        }
        if (targets) {
            for (const e of targets) {
                if (e.life <= 0 || !gameState.units.includes(e)) continue;
                await applyDamageWithSource(e, unit.dmgValue, unit, false, "⚔️");
                showFloatText(e.row, e.col, '-' + unit.dmgValue, 'damage');
            }
            unit.attacksLeftThisTurn = Math.max(0, (unit.attacksLeftThisTurn || 1) - 1);  // 与普通单位一致：消耗攻击次数
            addLog(trText(`🐉 龙兵在 ${ROW_NAMES[targetRow]}${COLS[unit.col]} 范围攻击：命中 ${targets.map(t => t.cardName).join('、')}`, `🐉 Dragon Soldier area attack at ${ROW_NAMES[targetRow]}${COLS[unit.col]}: hits ${targets.map(t => t.cardName).join(', ')}`));
            return true;
        }
        // 城下打本体
        if (unit.row + forward === DRAGON_PLAYER_CASTLE_ROW) {
            // v16.60：applyBaseAttackDamage 内部已按 players[enemySide].hp -= dmg 扣血（与 attackBase 同口径），
            // 这里不能再扣一次——否则一次攻击实际掉 4 点，而战报/卡面写的是 2 点。
            // 仅在函数缺失（旧快照/极端兜底环境）时才手动扣血，并按 0 下限夹取，避免出现负数生命。
            const hasBaseDamageFn = (typeof applyBaseAttackDamage === 'function');
            const dmg = hasBaseDamageFn ? applyBaseAttackDamage(unit, 0) : unit.dmgValue;  // 走本体伤害函数
            if (!hasBaseDamageFn) gameState.players[0].hp -= dmg;  // 兜底：无本体伤害函数时才自己扣
            gameState.players[0].hp = Math.max(0, gameState.players[0].hp);  // 生命下限保护（不显示负数）
            statAdd(1, 'baseDamage', dmg);
            statAdd(1, 'totalDamage', dmg);  // v16.48：龙兵本体伤害日志不走 categorizeEvent 的 base_damage 分支，显式补总伤害
            addLog(trText(`🐉 龙兵攻击你的本体，造成 ${dmg} 点伤害！剩余 ❤️ ${gameState.players[0].hp}`, `🐉 Dragon Soldier attacks your base for ${dmg} damage! left ❤️ ${gameState.players[0].hp}`));
            showFloatText(DRAGON_PLAYER_CASTLE_ROW, unit.col, '-' + dmg, 'damage');
            if (gameState.players[0].hp <= 0 && !gameEndFinalized) finalizeGame(1);
            return true;
        }
        return false;
    }

    // 龙兵：尝试前进一格（朝玩家城池方向；目标格已满/越界则不动）
    async function tryDragonMove(unit) {
        if (unit.shaLinBindTurn > 0) return false;  // 定身：与普通单位一致，不能移动（但仍可攻击）
        const forward = unit.side === 1 ? 1 : -1;
        const nextRow = unit.row + forward;
        if (nextRow < 0 || nextRow >= DRAGON_PLAYER_CASTLE_ROW) return false;  // 龙兵不能进入玩家城池行（第 4 行）
        // 赫菲斯托斯的方块会挡住龙兵（与普通单位一致：不能走入敌方方块格，也不能从敌方方块格走出）
        // v16.87：补「当前格」检查——此前只检查目标格，龙兵被方块盖住后仍能走出。
        const _blocks = gameState.hephaestusBlocks || [];
        const _blockedByEnemyBlock = (row, col) => _blocks.some(b => b.row === row && b.col === col && b.side !== unit.side);
        if (_blockedByEnemyBlock(nextRow, unit.col)) return false;
        if (_blockedByEnemyBlock(unit.row, unit.col)) return false;
        // v16.58：龙兵可进入「只含可与敌方重合的我方单位」的格子（掠影/影舞姬/镜中人/机车党/
        // 游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/被驮友方/双鱼座）；含任一普通我方单位仍阻挡。
        // 统一走 hasBlockingEnemyAt：它已排除镜像/待复活尸体，并按 canUnitOverlapEnemy 判定。
        if (hasBlockingEnemyAt(nextRow, unit.col, unit.side, unit)) return false;
        if (!canAddUnit(nextRow, unit.col, unit.side)) return false;  // 占友方堆叠上限（含皇后 +1；不占格单位不计入）
        unit.row = nextRow;
        unit.moved = true;  // 与普通单位一致：标记已移动、扣移动次数
        unit.movesLeftThisTurn = Math.max(0, (unit.movesLeftThisTurn || 1) - 1);
        addLog(trText(`🐉 龙兵推进至 ${ROW_NAMES[nextRow]}${COLS[unit.col]}`, `🐉 Dragon Soldier advances to ${ROW_NAMES[nextRow]}${COLS[unit.col]}`));
        // 与普通单位一致：先进雷格 → 白羊座重合踩踏 → 纱琳定身格。
        // 注意：踩雷/踩踏可能让龙兵死亡，后续效果必须按存活状态收尾。
        if (typeof scanMinesTrigger === 'function') { try { await scanMinesTrigger(); } catch (e) {} }
        if (typeof triggerAriesTrample === 'function') { try { await triggerAriesTrample(nextRow, unit.col); } catch (e) {} }
        if (unit.life > 0 && typeof applyShaLinCellBinding === 'function') { try { applyShaLinCellBinding(unit); } catch (e) {} }
        return true;
    }

    async function dragonSoldierAct(unit) {
        if (!unit || unit.life <= 0 || !gameState.units.includes(unit)) return;
        if (unit.stun > 0) return;
        const bigRound = Math.ceil(gameState.matchStats.turnCount / 2);
        if (bigRound < (unit._dragonReadyBigRound || 0)) return;  // 生成当回合待机
        unit._dragonReady = true;  // 已解除待机（图标消失）
        // 每回合：先攻击、再移动，并循环复查（先攻击后移动、移动后可能又出现可攻击目标），避免漏打/漏走。
        // 每回合最多 1 次攻击 + 1 次移动，但会反复尝试直到两者都做过或无法继续。
        let attacked = false, moved = false;
        for (let iter = 0; iter < 4; iter++) {
            // 踩雷/白羊踩踏/反击等可能让龙兵在移动后死亡：立即停止后续攻击/移动
            if (!gameState.units.includes(unit) || unit.life <= 0) break;
            let progress = false;
            if (!attacked) {
                if (await tryDragonAttack(unit)) { attacked = true; progress = true; continue; }
            }
            if (!moved) {
                if (await tryDragonMove(unit)) { moved = true; progress = true; }
            }
            if (!progress) break;
        }
        // v16.59：龙兵本回合既打不到人、也走不动时静默结束（不写战报 / 不进复盘事件 / 不同步联机日志 / 不弹 toast），
        // 避免单人无限模式长局里每个敌方回合都刷一条无效行动提示。
    }

    async function endlessEnemyTurn(myGameId) {
        if (gameState.mode !== 'endless') return;
        aiActing = true;
        renderUI();
        await spawnDragonSoldiers();
        for (const u of [...gameState.units]) {
            if (gameEndFinalized) break;
            if (u.side !== 1 || !u._dragon) continue;
            await dragonSoldierAct(u);
            renderUI();
            await new Promise(r => setTimeout(r, 320));  // 行动间隔，便于观战
        }
        if (gameEndFinalized) { aiActing = false; renderUI(); return; }
        aiActing = false;
        renderUI();
        await endTurn({ confirmed: true });
    }

    // ========== 雅典娜格挡失败结算（v16.92 从 endTurn 抽出） ==========
    // 条件：格挡处于激活状态，且当前结束的正是「被格挡的敌方回合」。
    // 失败：-1生命 + 公开战报 + 净化自身（无论成功失败都净化；此处放在死亡移除之前，
    // 因此本次失败即使致命，也先净化再进入死亡处理，鼠疫等负面不会因这次死亡继续扩散）。
    // 成功/失败后统一清除激活状态；信息不对称状态仍只存本端/主机端，不写入快照。
    async function resolveAthenaBlockFailure(cur) {
        if (!athenaAegis || !athenaAegis.active || cur !== 1 - athenaAegis.side) return false;
        if (!athenaAegis.hit) {
            const athenaUnit = gameState.units.find(u => u.id === athenaAegis.unitId && u.life > 0);
            if (athenaUnit) {
                athenaUnit.life -= 1;
                addLog(trText('🛡️ ' + athenaUnit.cardName + ' 格挡失败，失去1点生命！', '🛡️ ' + athenaUnit.cardName + ' block failed, loses 1 HP!'));
                showFloatText(athenaUnit.row, athenaUnit.col, '-1', 'damage');
                // 失败也净化：放在 removeUnit 之前，保证「无论格挡是否成功都净化」并先于死亡扩散结算
                if (typeof cleanseAthenaAfterBlock === 'function') cleanseAthenaAfterBlock(athenaUnit);
                if (athenaUnit.life <= 0) await removeUnit(athenaUnit.id, athenaUnit.row, athenaUnit.col, athenaUnit.side);
            }
        }
        athenaAegis.side = -1; athenaAegis.unitId = null; athenaAegis.active = false; athenaAegis.hit = false;
        return true;
    }

    // v18.41：AI 回合异常/endTurn 被残留弹窗或等待态拦住时的强制收尾。
    // 目标：无论如何都把回合交回人类，绝不允许「aiActing=false 但 turn 仍停在 AI 侧」。
    let _forceEndingAITurn = false;
    async function forceEndStuckAITurn(reason) {
        if (typeof aiSide !== 'number' || aiSide < 0) return false;
        if (!gameState || gameState.turn !== aiSide) return false;
        if (_forceEndingAITurn) return false;
        _forceEndingAITurn = true;
        try {
            console.error('AI 回合卡住，强制结束:', reason);
            addLog(trText(`⚠️ AI 回合异常（${reason}），已自动结束并交回玩家`, `⚠️ AI turn error (${reason}), auto-ended and returned to player`));
            showToast(trText(`⚠️ AI 回合异常，已自动结束`, `⚠️ AI turn error, auto-ended`));
            // 清掉可能拦住 endTurn 的残留状态
            gameState.isModalOpen = false;
            if (typeof clearSkillTarget === 'function') clearSkillTarget();
            gameState.awaitingGlide = false;
            gameState.awaitingMirrorAttack = false;
            gameState.awaitingDualswordAttack = false;
            gameState.awaitingWizardTransfer = false;
            gameState.selectedCardIdx = -1;
            gameState.selectedUnitId = null;
            aiActing = true;  // 让 AI 的确认/预牌在 endTurn 内自动完成
            try {
                await endTurn({ confirmed: true });
            } catch (e2) {
                console.error('强制结束 AI 回合失败:', e2);
            } finally {
                aiActing = false;
            }
            if (gameState.turn === aiSide) {
                // 最后兜底：直接切回合，再补一次回合开始初始化
                gameState.nerdJamPending[aiSide] = false;
                gameState.turn = 1 - aiSide;
                gameState.isModalOpen = false;
                gameState.selectedCardIdx = -1;
                gameState.selectedUnitId = null;
                try { await startTurn(1 - aiSide); } catch (e3) { console.error('强制切换回合后 startTurn 失败:', e3); }
                renderUI();
            }
            return gameState.turn !== aiSide;
        } finally {
            _forceEndingAITurn = false;
        }
    }

    async function endTurn(preselected = null) {
        if (gameState.mode === 'roguelike' && gameEndFinalized) return;
        // 新手教程：仅当前步骤允许结束回合时才放行
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('endTurn')) { tutorialBlock('结束回合'); return; }
        if (gameState.awaitingSkillTarget) { showToast(trText(`正在选择技能目标，请先完成或取消技能`, `currently select skill target, please complete or cancel skill`)); return; }
        if (gameState.awaitingGlide) { showToast(trText(`请先完成或跳过滑步`, `please complete or skip glide`)); return; }
        if (gameState.awaitingMirrorAttack) { showToast(trText(`请先选择攻击目标或取消攻击`, `please select attack target or cancel attack`)); return; }
        if (gameState.awaitingDualswordAttack) { showToast(trText(`请先点击横扫格子确定攻击或取消攻击`, `please click a sweep tile to confirm attack or cancel attack`)); return; }
        // v16.80：巫师转嫁选目标期间禁止结束回合（攻击结算尚未完成）
        if (gameState.awaitingWizardTransfer) { showToast(trText(`🎯 请先点击高亮的敌方单位完成转嫁，或取消转移`, `🎯 please click a highlighted enemy unit to transfer, or cancel the transfer`)); return; }
        // 联机客机乐观流程：确认与预牌选择已由客机本地完成，随指令直达（跳过弹窗往返）
        let confirmed;
        if (preselected && typeof preselected.confirmed === 'boolean') confirmed = preselected.confirmed;
        else confirmed = await showConfirm(trText("是否结束当前回合？", 'End the current turn?'));
        if (!confirmed) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
        let cur = gameState.turn;
        try {
        let prepool = gameState.players[cur].prepool;
        // 确保预牌堆始终尽可能补满（单人无限模式 4 张，其余 3 张；极速回合需至少2张可选）
        while (gameState.players[cur].prepool.length < getPrepoolMax() && gameState.players[cur].deck.length > 0) {
            gameState.players[cur].prepool.push(gameState.players[cur].deck.shift());
        }
        prepool = gameState.players[cur].prepool;
        // ── 极速回合：第13大回合起，每回合选2张预牌 ──
        const currentBigRound = Math.ceil(gameState.matchStats.turnCount / 2);
        const isExtremeSpeed = currentBigRound >= 13 || gameState.mode === 'endless';
        if (isExtremeSpeed && prepool.length >= 2) {
            let selectedIndices;
            if (preselected && Array.isArray(preselected.prepick2)) selectedIndices = preselected.prepick2;
            else selectedIndices = await showPrepickPanel2(prepool);
            if (!selectedIndices || selectedIndices[0] === -1 || selectedIndices[1] === -1) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
            // 从 prepool 中取出选中的2张牌（按索引降序 splice 避免错位）
            const sortedIdx = [...selectedIndices].sort((a, b) => b - a);
            const newCards = sortedIdx.map(i => prepool.splice(i, 1)[0]);
            const hand = gameState.players[cur].hand;
            const overflow = hand.length + newCards.length - gameState.players[cur].handMax;
            if (overflow <= 0) {
                // 手牌足够空间，直接加入
                for (const c of newCards) { hand.push(c); addLog(trText(`获得 ${c.name}`, `gains ${c.name}`)); }
                showToast(trText(`🃏 获得 ${newCards.map(c => c.name).join('、')}`, `🃏 gains ${newCards.map(c => c.name).join('、')}`));
            } else if (overflow === 1) {
                // 多出1张：从「手牌 + 新获得的牌」中任选1张弃掉（可弃新牌），再加入剩余新牌
                let discardIdx;
                if (preselected && typeof preselected.discardIdx === 'number') discardIdx = preselected.discardIdx;
                else discardIdx = await discardOneFromAll(cur, newCards);
                if (discardIdx === -2) { for (const c of newCards) prepool.push(c); showToast(trText('结束回合已取消', 'End turn cancelled.')); return; }
                if (discardIdx === -1 || discardIdx === undefined) {
                    // 放弃获得：新牌放回卡池闭环（v16.34，原 v16.30 放回预牌堆会导致下回合原牌重现），函数末尾从卡池随机抽牌补回预牌堆
                    for (const c of newCards) returnCardToPool(cur, c, '（放弃获得）');
                } else {
                    const handLen = hand.length;
                    if (discardIdx < handLen) discardCard(cur, discardIdx);
                    else {
                        const [discarded] = newCards.splice(discardIdx - handLen, 1);
                        if (gameState.mode === 'roguelike') returnCardToPool(cur, discarded, '（预牌弃置）');
                    }
                    for (const c of newCards) { hand.push(c); addLog(trText('获得 ' + c.name, 'gains ' + c.name)); }
                    if (newCards.length > 0) showToast(trText('🃏 获得 ' + newCards.map(c => c.name).join('、'), '🃏 gains ' + newCards.map(c => c.name).join(', ')));
                }
            } else {
                // 多出2张：新流程（从全部牌中选2张弃掉）
                let discardIndices;
                if (preselected && Array.isArray(preselected.discardIdx2)) discardIndices = preselected.discardIdx2;
                else discardIndices = await discardForNewCards2(cur, newCards);
                if (discardIndices[0] === -2) { for (const c of newCards) prepool.push(c); showToast(trText('结束回合已取消', 'End turn cancelled.')); return; }
                if (discardIndices[0] === -1) {
                    // 放弃获得：新牌放回卡池闭环（v16.34），函数末尾从卡池随机抽牌补回预牌堆
                    for (const c of newCards) returnCardToPool(cur, c, '（放弃获得）');
                } else {
                    // 处理弃牌：hand 区索引 vs newCards 区索引
                    const handLen = hand.length;
                    const handDiscards = [];
                    const newCardDiscards = new Set();
                    for (const idx of discardIndices) {
                        if (idx < handLen) handDiscards.push(idx);
                        else newCardDiscards.add(idx - handLen);
                    }
                    handDiscards.sort((a, b) => b - a);
                    for (const idx of handDiscards) discardCard(cur, idx);
                    for (let i = 0; i < newCards.length; i++) {
                        if (!newCardDiscards.has(i)) { hand.push(newCards[i]); addLog(trText(`获得 ${newCards[i].name}`, `gains ${newCards[i].name}`)); }
                        else {
                            if (gameState.mode === 'roguelike') returnCardToPool(cur, newCards[i], '（预牌弃置）');
                            addLog(trText(`弃掉 ${newCards[i].name}`, `discard ${newCards[i].name}`));
                        }
                    }
                    const gainedCards = newCards.filter((_, i) => !newCardDiscards.has(i));
                    if (gainedCards.length > 0) showToast(trText(`🃏 获得 ${gainedCards.map(c => c.name).join('、')}`, `🃏 gains ${gainedCards.map(c => c.name).join('、')}`));
                    else showToast(trText(`🗑️ 已弃掉2张牌`, `🗑️ discard 2 cards`));
                }
            }
        } else if (prepool.length > 0) {
            // 普通回合：选1张预牌（原有逻辑）
            let selectedIndex;
            if (preselected && typeof preselected.prepick === 'number') selectedIndex = preselected.prepick;
            else selectedIndex = await showPrepickPanel(prepool);
            if (selectedIndex === -1 || selectedIndex < 0 || selectedIndex >= prepool.length) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
            let selectedCard = prepool.splice(selectedIndex, 1)[0];
            if (gameState.players[cur].hand.length >= gameState.players[cur].handMax) {
                let discardIdx;
                if (preselected && typeof preselected.discardIdx === 'number') discardIdx = preselected.discardIdx;
                else discardIdx = await discardForNewCard(cur, selectedCard);
                if (discardIdx === -1) {
                    // 放弃获得：新牌放回卡池闭环（v16.34，原 v16.30 放回预牌堆会导致下回合原牌重现），函数末尾从卡池随机抽牌补回预牌堆
                    returnCardToPool(cur, selectedCard, '（放弃获得）');
                }
                else { discardCard(cur, discardIdx); gameState.players[cur].hand.push(selectedCard); addLog(trText(`获得 ${selectedCard.name}`, `gains ${selectedCard.name}`)); showToast(trText(`🃏 获得 ${selectedCard.name}`, `🃏 gains ${selectedCard.name}`)); }
            } else { gameState.players[cur].hand.push(selectedCard); addLog(trText(`获得 ${selectedCard.name}`, `gains ${selectedCard.name}`)); showToast(trText(`🃏 获得 ${selectedCard.name}`, `🃏 gains ${selectedCard.name}`)); }
        }
        while (gameState.players[cur].prepool.length < getPrepoolMax() && gameState.players[cur].deck.length > 0) gameState.players[cur].prepool.push(gameState.players[cur].deck.shift());
        for (let u of gameState.units) if (u.stun > 0) { u.stun--; if (u.stun === 0) addLog(trText(`${u.cardName} 从眩晕中恢复。`, `${u.cardName} from stun recovers.`)); }
        for (let u of gameState.units) if (u.weakenedTurns > 0) { u.weakenedTurns--; if (u.weakenedTurns === 0) addLog(trText(`${u.cardName} 弱化效果结束。`, `${u.cardName} weaken effect ends.`)); }
        // 回合结束时清除本方未消耗的行动干扰，避免残留到下一回合
        gameState.nerdJamPending[cur] = false;
        // ── 雅典娜格挡：敌方回合结束结算（信息不对称——激活状态不跨端，结算在主机/本端执行）──
        // 敌方回合内雅典娜未被攻击（未格挡成功）→ -1生命；失败同样净化自身，随后清除激活状态
        await resolveAthenaBlockFailure(cur);
        let next = cur === 0 ? 1 : 0;
        gameState.turn = next;
        gameState.selectedCardIdx = -1;
        gameState.selectedUnitId = null;
        clearSkillTarget();
        await startTurn(next);
        renderUI();
        } catch (e) {
            console.error('endTurn 出错，兜底强制切回合:', e);
            gameState.isModalOpen = false;
            gameState.selectedCardIdx = -1;
            gameState.selectedUnitId = null;
            try { clearSkillTarget(); } catch (e2) {}
            const next2 = cur === 0 ? 1 : 0; // 用原回合方计算，确保切到正确对方（turn 已切时不会切回）
            gameState.turn = next2;
            try { await startTurn(next2); } catch (e3) { console.error('兜底 startTurn 失败:', e3); renderUI(); }
            renderUI();
        }
    }
