// ========== 技能效果执行器（从 skill-config.js 拆分）==========
// applyEffect 效果处理 / 效果链 resolveSkillEffects / 声明式技能目标处理 / useSelectedUnitSkill
    // ========== 声明式效果执行器 ==========

    // 技能效果执行计数：效果执行期间 >0，network.js 推送快照时据此延迟，避免主机技能未完成就推送中间态
    let networkSkillBusy = 0;

    // v16.49：技能使用次数统一在「技能真正完成」时累加一次。
    // 旧实现用日志分类（含「技能/护盾/眩晕/蓄力…」）猜测，导致护盾吸收、四眼仔干扰、被动刷新等都算成技能。
    // _skillStatCounted 防止「自爆效果先记 + finish 再记」的双重计数。
    function recordSkillUse(caster) {
        if (!caster || caster._skillStatCounted) return;
        caster._skillStatCounted = true;
        statAdd(caster.side, 'skillsUsed', 1);
    }

    async function applyEffect(caster, effect, target, ctx) {
        // ── 施法者自身效果（不受 target 影响）──
        if (effect.type === "selfDestruct") {
            recordSkillUse(caster);  // 自爆后施法者被移除，finishDeclarativeSkill 不会执行
            caster.life = 0;
            // 自爆死亡：自身造成，不是被敌方移除 → 不发悬赏（battle-bounty opts.selfDestruct）
            await removeUnit(caster.id, caster.row, caster.col, caster.side, { selfDestruct: true });
            renderUI();  // 自爆后立即刷新棋盘，避免单位残留显示
            return;
        }
        // 涅墨西斯·因果狙击：建立锁定（multi 技能对每个目标调用一次，只第一次建立全部目标）
        if (effect.type === "nemesisSnipe") {
            if (!caster._nemesisLocked) {
                caster._nemesisLocked = true;
                const selectedIds = (gameState.declarativeSelected || []).filter(id => id !== caster.id);
                const targets = selectedIds.map(id => gameState.units.find(u => u.id === id)).filter(t => t && t.life > 0 && t.side !== caster.side && !isPisces(t));  // v18.91：双鱼座无法被锁定
                if (targets.length > 0) {
                    const delay = targets.length;  // 锁1→下个我方回合、锁2→下下个、锁3→下下下个（我方回合开始触发）
                    if (!gameState.sideTurnCount) gameState.sideTurnCount = {0: 0, 1: 0};
                    const lockTurn = gameState.sideTurnCount[caster.side] || 0;  // 锁定时的我方回合数
                    if (!gameState.nemesisSnipes) gameState.nemesisSnipes = [];
                    gameState.nemesisSnipes.push({
                        casterId: caster.id,
                        casterSide: caster.side,
                        lockTurn: lockTurn,
                        delay: delay,
                        targets: targets.map(t => ({ id: t.id, row: t.row, col: t.col })),
                        settled: false
                    });
                    addLog(trText(`🎯 ${caster.cardName} 锁定 ${targets.length} 个目标（${targets.map(t => t.cardName).join('、')}），${delay} 个我方回合后触发`, 'Nemesis locks targets'));
                    // 助攻埋点（类型3·控制）：被锁定的敌方单位
                    if (typeof recordAssistEvent === 'function') {
                        for (const t of targets) recordAssistEvent('control', caster, t);
                    }
                }
            }
            renderUI();
            return;
        }
        // 强欲者·贪婪：给予自身绝对免疫 + 1层反噬（每回合限1次；达2层反噬立即下场）
        if (effect.type === "greedySelf") {
            caster.absoluteImmunityTurns = 2;   // 到下个我方回合开始
            addLog(trText(`💪 ${caster.cardName} 获得绝对免疫（到下个我方回合开始）`, `💪 ${caster.cardName} gains absolute immunity (until your next turn starts)`));
            // 叠加反噬：叠加重置持续回合；若达2层立即驱逐下场
            const gone = grantStall(caster, STALL_DURATION_TURNS);  // 到下下下个我方回合结束
            caster.greedySelfUsed = true;
            renderUI();
            if (gone) { renderUI(); }
            return;
        }
        // 强欲者·转嫁：把自身全部反噬转移到任选友方（transfer 反噬重置持续回合，达2层立即下场）
        if (effect.type === "greedyTransfer") {
            if (target && target.id !== caster.id) {
                const stacks = caster.stallStacks || 0;
                if (stacks > 0) {
                    target.stallStacks = (target.stallStacks || 0) + stacks;
                    target.stallTurns = STALL_DURATION_TURNS;  // 转移的反噬重置持续回合（到下下下个我方回合结束）
                    addLog(trText(`🔀 ${caster.cardName} 将 ${stacks} 层反噬转移到 ${target.cardName}（持续到下下下个我方回合结束）`, `🔀 ${caster.cardName} transfers ${stacks} backlash stack(s) to ${target.cardName} (lasts until your next-next-next turn ends)`));
                    caster.stallStacks = 0;
                    caster.stallTurns = 0;
                    caster.greedyTransferUsed = true;
                    const gone = checkStallRemoval(target);
                    renderUI();
                    if (gone) { renderUI(); }
                }
            }
            return;
        }
        // 色欲者·邪吻：标记一个己方友方（全队色欲者共享；被标记的不能再被标记）
        if (effect.type === "lustKiss") {
            if (target && gameState.units.some(u => u.id === target.id)) {
                if (target.cardName === "色欲者") { showToast(trText('💋 色欲者不能被邪吻标记', '💋 Lust cannot be kiss-marked')); return; }
                if (target.cardName === "守卫" || target.cardName === "盾兵") { showToast(trText('💋 守卫/盾兵等可替伤单位不能被邪吻标记', '💋 Guard/Shieldman cannot be kiss-marked')); return; }  // 效果层兜底（AI/联机/旧存档绕过 targeting 时）
                if (!gameState.kissMarks) gameState.kissMarks = [];
                if (!gameState.kissMarks.some(k => k.unitId === target.id)) gameState.kissMarks.push({ side: caster.side, unitId: target.id });
                else { showToast(trText('💋 该友方已带邪吻标记，不能再被标记', '💋 already kiss-marked')); return; }
                caster.lustKissUsedThisTurn = true;
                addLog(trText(`💋 ${caster.cardName} 对 ${target.cardName} 施加邪吻标记`, `💋 ${caster.cardName} kiss-marks ${target.cardName}`));
                showToast(trText(`💋 邪吻标记！`, `💋 Kiss marked!`));
                if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, target);
                renderUI();
            }
            return;
        }
        // 色欲者·谄媚（v11.38）：选中一个敌方，该敌方在下个敌方回合无法通过任何方式对带邪吻标记的己方友方造成任何伤害
        if (effect.type === "lustFlatter") {
            if (target) {
                // v18.91：双鱼座无法被命中——谄媚兜底（目标过滤已排除，此处防直调/联机重放）
                if (isPisces(target)) {
                    addLog(trText(`🌊 ${target.cardName} 无法被命中，谄媚无效`, `🌊 ${target.cardName} cannot be hit, flatter invalid`));
                    showToast(trText(`🌊 无法命中${target.cardName}`, `🌊 cannot hit ${target.cardName}`));
                    return;
                }
                if (target.absoluteImmunityTurns > 0) { showToast(trText('🎭 绝对免疫，谄媚无效', '🎭 absolute immunity, flatter ineffective')); return; }
                if (!gameState.flatter) gameState.flatter = [];
                gameState.flatter.push({ enemySide: target.side, enemyUnitId: target.id, turnsLeft: 2 });  // 谄媚 +1 持续：到目标敌方下回合开始扣1，再下个回合才清
                caster.lustFlatterUsedThisTurn = true;
                addLog(trText(`🎭 ${caster.cardName} 谄媚 ${target.cardName}：下回合它无法对带邪吻的友方造成任何伤害`, `🎭 ${caster.cardName} flatters ${target.cardName}: next turn it cannot deal any damage to kiss-marked allies`));
                showToast(trText(`🎭 谄媚生效！`, `🎭 Flatter active!`));
                if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, target);
                renderUI();
            }
            return;
        }
        // 飞马座·驮起：把目标友方驮起（绑定重合），飞马座进入霸体，不可主动放下
        if (effect.type === "pegasusCarry") {
            if (target && gameState.units.some(u => u.id === target.id) && target.cardName !== "飞马座" && !target.isMirror) {
                if (caster.cardName !== "飞马座") return;
                // v16.42：驮起本身会移动目标 → 不可被位移的友方不能被驮起（UI 过滤之外的效果层兜底）
                if (isDisplacementImmune(target, caster)) {
                    showToast(trText(`🐴 ${target.cardName} 不可被位移，无法驮起`, `🐴 ${target.cardName} cannot be displaced, cannot be carried`));
                    return;
                }
                caster.carriedUnitId = target.id;
                caster.carriedBuffActive = true;
                target.carriedBy = caster.id;
                target.row = caster.row; target.col = caster.col;  // 立即同格
                addLog(trText(`🐴 ${caster.cardName} 驮起 ${target.cardName}！`, `🐴 ${caster.cardName} carries ${target.cardName}!`));
                showToast(trText(`🐴 驮起 ${target.cardName}`, `🐴 Carrying ${target.cardName}`));
                if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, target);
                renderUI();
            }
            return;
        }
        // 天鹅座·切换形态（白天鹅↔黑天鹅）
        if (effect.type === "swanSwitch") {
            if (caster.cardName === "天鹅座") {
                caster.swanForm = caster.swanForm === "black" ? "white" : "black";
                caster.swanSwitchUsedThisTurn = true;
                addLog(trText(`🦢 ${caster.cardName} 切换为${caster.swanForm === "black" ? "黑天鹅" : "白天鹅"}`, `🦢 ${caster.cardName} switches to ${caster.swanForm === "black" ? "Black Swan" : "White Swan"}`));
                showToast(trText(`🦢 ${caster.swanForm === "black" ? "黑天鹅" : "白天鹅"}`, `🦢 ${caster.swanForm === "black" ? "Black Swan" : "White Swan"}`));
                renderUI();
            }
            return;
        }
        // 天鹅座·雅歌/哀歌（按形态）
        if (effect.type === "swanFormSkill") {
            if (caster.cardName === "天鹅座") {
                caster.swanFormSkillUsedThisTurn = true;
                if (caster.swanForm !== "black") {
                    // 白天鹅·雅歌：本竖列所有友方恢复1生命
                    const colAllies = gameState.units.filter(x => x.side === caster.side && x.life > 0 && x.col === caster.col);
                    let healed = 0;
                    for (const ally of colAllies) {
                        if (ally.noHeal || ally.cardName === "麻木者") continue;
                        const maxHp = ally.maxLife || ally.life;
                        if (ally.life < maxHp) {
                            ally.life = Math.min(ally.life + 1, maxHp);
                            healed++;
                            // 助攻埋点（类型1·增益）：雅歌实际治疗到的友方
                            if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, ally);
                        }
                    }
                    addLog(trText(`🦢 雅歌：本竖列 ${healed} 个友方恢复1生命`, `🦢 Song of Swan: ${healed} allies in the column recover 1 HP`));
                    showToast(trText(`🦢 雅歌 · 治疗`, `🦢 Swan Song · heal`));
                } else {
                    // 黑天鹅·哀歌：所在格及正前方2格内所有敌人受到1法伤
                    const forward = getForwardDelta(caster.side);
                    const targets = gameState.units.filter(x => x.side !== caster.side && x.life > 0 && !x.isMirror && x.col === caster.col && ((x.row - caster.row) * forward >= 0) && ((x.row - caster.row) * forward <= 2));
                    let hit = 0;
                    for (const e of targets) {
                        const src = { cardName: "天鹅座", side: caster.side, dmgType: "🔮", id: caster.id, fromSkill: true };
                        await applyDamageWithSource(e, 1, src, false, "🔮");
                        if (gameState.units.some(x => x.id === e.id)) hit++;
                    }
                    addLog(trText(`🦢 哀歌：对前方2格内 ${hit} 个敌人造成1点法伤`, `🦢 Dirge: ${hit} enemies in front 2 tiles take 1 magic damage`));
                    showToast(trText(`🦢 哀歌 · 法伤`, `🦢 Dirge · magic`));
                }
                renderUI();
            }
            return;
        }
        if (effect.type === "counterBrace") {
            caster.braceActive = true;
            caster.braceShield = 2;
            caster.moved = true;
            caster.movesLeftThisTurn = 0;
            caster.attacksLeftThisTurn = 0;
            addLog(trText(`🛡️ ${caster.cardName} 发动蓄势反击，获得2点护盾，本回合无法移动和普通攻击`, `🛡️ ${caster.cardName} triggers Brace Counter, gains 2 shield, this turn cannot move and basic attack`));
            showToast(trText(`🛡️ 蓄势反击！+2护盾`, `🛡️ Brace Counter! +2 shield`));
            return;
        }
        if (effect.type === "fireGodEmpower") {
            caster.fireGodBuffTurns = 6;  // 3个我方回合 = 6个小回合
            caster.range += 1;
            addLog(trText(`🔥 ${caster.cardName} 强化自身：攻击范围变为正前方3格，普通攻击变为范围攻击，持续3个我方回合`, `🔥 ${caster.cardName} empowers itself: attack range becomes 3 front tiles, basic attack becomes area attack, lasts 3 your turn`));
            showToast(trText(`🔥 火神强化！范围3，攻击变范围攻击`, `🔥 Fire God empower! range 3, attack becomes area attack`));
            return;
        }
        if (effect.type === "shadowFan") {
            const forward = getForwardDelta(caster.side);
            let target = null, bestDist = Infinity;
            for (let u of gameState.units) {
                // 与 targetFilter.shadowFanRange 筛选一致：排除镜像/双鱼座/绝对免疫/同格(d>0)
                // v18.91：双鱼座无法被命中——飞扇跳过它，命中其后最近的真实敌人（原实现会打空在双鱼座身上）
                if (u.side === caster.side || u.life <= 0 || u.isMirror || isPisces(u) || (u.absoluteImmunityTurns || 0) > 0 || u.col !== caster.col) continue;
                const d = (u.row - caster.row) * forward;
                if (d > 0 && d <= 3 && d < bestDist) { bestDist = d; target = u; }
            }
            if (!target) {
                addLog(trText(`🪭 ${caster.cardName} 飞扇空放（无目标）`, `🪭 ${caster.cardName} Flying Fan wasted (no target)`));
                showToast(trText(`🪭 飞扇空放`, `🪭 Flying Fan wasted`));
                return;
            }
            const source = { cardName: caster.cardName, side: caster.side, dmgType: "🔮", id: caster.id, fromSkill: true };
            await applyDamageWithSource(target, 2, source, false, "🔮");
            // v18.57：伤害/剩余生命由统一伤害行输出，不再重复「飞扇命中…造成2点法伤」。
            showToast(trText(`🪭 飞扇！2法伤`, `🪭 Flying Fan! 2 magic damage`));
            return;
        }
        if (effect.type === "magicArrowMark") {
            if (!target || target.side === caster.side) return;
            // v18.91：双鱼座无法被命中——魔矢标记兜底（目标过滤已排除，此处防直调/联机重放）
            if (isPisces(target)) {
                addLog(trText(`🌊 ${target.cardName} 无法被命中，魔矢标记无效`, `🌊 ${target.cardName} cannot be hit, magic arrow mark invalid`));
                showToast(trText(`🌊 无法命中${target.cardName}`, `🌊 cannot hit ${target.cardName}`));
                return;
            }
            if (target.magicArrowMarkerId != null) { showToast(trText(`${target.cardName} 已被魔矢标记`, `${target.cardName} already magic arrow mark`)); return; }
            if (target.dmgValue <= 0) { showToast(trText(`${target.cardName} 无伤害，无法标记`, `${target.cardName} no damage, cannot mark`)); return; }
            target.dmgValue -= 1;
            target.magicArrowDebuff = 1;
            target.magicArrowMarkerId = caster.id;
            caster.dmgValue += 1;
            caster.magicArrowBuff = 1;
            caster.magicArrowTargetId = target.id;
            addLog(trText(`🎯 ${caster.cardName} 标记 ${target.cardName}：伤害-1(→${target.dmgValue})，自己+1法伤(→${caster.dmgValue})`, `🎯 ${caster.cardName} mark ${target.cardName} : damage -1(→ ${target.dmgValue} ), itself +1 magic damage (→ ${caster.dmgValue} )`));
            showToast(trText(`🎯 魔矢标记！${target.cardName} 伤害-1`, `🎯 magic arrow mark! ${target.cardName} damage -1`));
            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, target);
            return;
        }
        if (effect.type === "shadowKick") {
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`请选择旋风踢的落点`, `Please choose Tornado Kick of landing tile`)); return; }
            const dr = Math.abs(gridRow - caster.row), dc = Math.abs(gridCol - caster.col);
            const totalDist = dr + dc;
            if (totalDist !== 0 && totalDist !== 2) { showToast(trText(`旋风踢只能位移2格或原地释放`, `Tornado Kick can only displace 2 tiles or in place casts`)); return; }
            if (totalDist === 2) {
                if (!canAddUnit(gridRow, gridCol, caster.side)) { showToast(trText(`目标格己方已满`, `target tile your is full`)); return; }
                if (caster.side === SIDE_PLAYER0 && gridRow < 1) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
                if (caster.side === SIDE_PLAYER1 && gridRow > 3) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            }
            caster.row = gridRow;
            caster.col = gridCol;
            addLog(trText(`🦵 ${caster.cardName} 旋风踢位移至 ${ROW_NAMES[gridRow]}${COLS[gridCol]}`, `🦵 ${caster.cardName} Tornado Kick displace to ${ROW_NAMES[gridRow]} ${COLS[gridCol]}`));
            applyShaLinCellBinding(caster);
            await triggerMinesAt(gridRow, gridCol, caster);  // 位移进入雷格触发地雷
            const targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === gridRow);
            for (let t of targets) {
                const source = { cardName: caster.cardName, side: caster.side, dmgType: "🔮", id: caster.id, fromSkill: true };
                await applyDamageWithSource(t, 1, source, false, "🔮");
                if (gameState.units.some(u => u.id === t.id) && !isControlImmune(t, { type: "stun" })) {
                    t.stun = 2;
                    t.stunnedBy = caster.id;
                    addLog(trText(`  ${t.cardName} 被眩晕2小回合`, `${t.cardName} was stunned 2 turns`));
                    // 助攻埋点（类型3·控制）
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                }
            }
            showToast(trText(`🦵 旋风踢！`, `🦵 Tornado Kick!`));
            return;
        }
        if (effect.type === "guerrillaRush") {
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`请选择突袭的落点`, `Please choose Guerrilla Rush of landing tile`)); return; }
            const dr = Math.abs(gridRow - caster.row), dc = Math.abs(gridCol - caster.col);
            if (dr + dc !== 1 && dr + dc !== 3) { showToast(trText(`突袭落点须距离1或3格（3步可折返）`, `Guerrilla Rush landing must be 1 or 3 tiles away (3-step move may backtrack)`)); return; }
            if (caster.side === SIDE_PLAYER0 && gridRow < 1) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            if (caster.side === SIDE_PLAYER1 && gridRow > 3) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            // 位移（跳格直达，可与敌方重合——不检查占位/敌方）
            caster.row = gridRow;
            caster.col = gridCol;
            caster.moved = true;
            caster.movesLeftThisTurn = 0;
            await triggerMinesAt(gridRow, gridCol, caster);  // 位移进入雷格触发地雷
            addLog(trText(`🏹 ${caster.cardName} 突袭至 (${ROW_NAMES[gridRow]},${COLS[gridCol]})`, `🏹 ${caster.cardName} Guerrilla Rush to ( ${ROW_NAMES[gridRow]} , ${COLS[gridCol]} )`));
            applyShaLinCellBinding(caster);
            // 对终点格内所有敌方造成1点物理伤害
            const gTargets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === gridRow && u.col === gridCol);
            for (let gt of gTargets) {
                const gSource = { cardName: caster.cardName, side: caster.side, dmgType: "⚔️", id: caster.id, fromSkill: true };
                await applyDamageWithSource(gt, 1, gSource, false, "⚔️");
                // v18.57：伤害/剩余生命由统一伤害行输出，不再重复「受到突袭1点物伤」。
            }
            showToast(trText(`🏹 突袭！`, `🏹 Guerrilla Rush!`));
            return;
        }
        if (effect.type === "bomberSelfDestruct") {
            recordSkillUse(caster);  // 自爆后施法者被移除，finishDeclarativeSkill 不会执行
            // 3×3（切比雪夫距离≤1）内所有敌方各受4物伤
            const bTargets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && Math.abs(u.row - caster.row) <= 1 && Math.abs(u.col - caster.col) <= 1);
            for (let bt of bTargets) {
                const bSource = { cardName: caster.cardName, side: caster.side, dmgType: "⚔️", id: caster.id, fromSkill: true };
                await applyDamageWithSource(bt, 4, bSource, false, "⚔️");
                // v18.57：伤害/剩余生命由统一伤害行输出，不再重复「被自爆炸伤4点」。
            }
            showToast(trText(`💥 自爆！`, `💥 Self-destruct!`));
            // 自爆：自身死亡（可空爆——即使无目标也移除自身）
            if (gameState.units.some(u => u.id === caster.id)) {
                // 自爆死亡：自身造成，不是被敌方移除 → 不发悬赏（battle-bounty opts.selfDestruct）
                await removeUnit(caster.id, caster.row, caster.col, caster.side, { selfDestruct: true });
            }
            // 自爆后立即刷新界面：startDeclarativeSkill 因施法者已移除提前 return，跳过 finishDeclarativeSkill 的 renderUI，
            // 若这里不渲染，棋盘上的炸弹兵会残留到下一次交互才消失（移除延迟）
            renderUI();
            return;
        }
        if (effect.type === "minePlant") {
            // 选雷：记录待埋位置（下个我方回合在 startTurn 中埋好/直接引爆）
            const mpRow = gameState.declarativeGridRow;
            const mpCol = gameState.declarativeGridCol;
            if (mpRow === null || mpCol === null) { showToast(trText(`请选择埋雷的格子`, `Please choose a tile to plant the mine`)); return; }
            // 防御：任何入口都禁止在我方城池/已埋雷/待埋雷格埋雷（正常路径已由 mineSpot 过滤拦截）
            const _mpCastle = caster.side === SIDE_PLAYER0 ? 4 : 0;
            if (mpRow === _mpCastle) { showToast(trText(`不能在我方城池埋雷`, `cannot plant mine on your castle`)); return; }
            if ((gameState.mineCells || []).some(m => m.row === mpRow && m.col === mpCol)) { showToast(trText(`该格已埋雷`, `tile already has a mine`)); return; }
            if (gameState.units.some(u => u.cardName === "雷兵" && u.minePending && u.minePending.row === mpRow && u.minePending.col === mpCol)) { showToast(trText(`该格已有待埋的雷`, `tile already has a pending mine`)); return; }
            caster.minePending = { row: mpRow, col: mpCol };
            addLog(trText(`💣 ${caster.cardName} 选择在 (${ROW_NAMES[mpRow]},${COLS[mpCol]}) 埋雷（下个我方回合埋好）`, `💣 ${caster.cardName} chosen (${ROW_NAMES[mpRow]},${COLS[mpCol]}) to plant (activates next your turn)`));
            showToast(trText(`💣 雷已布置，下回合埋好`, `💣 Mine set, activates next turn`));
            return;
        }
        if (effect.type === "taurusMark") {
            // 金牛座：标记选中的敌方——下个金牛座回合开始时对目标造成等同金牛座当前剩余血量的物伤（每局仅1次）
            const t = target || gameState.units.find(u => u.id === (gameState.declarativeSelected || [])[0]);
            if (!t || t.side === caster.side) { showToast(trText(`♉ 请选择敌方目标`, `♉ Please choose an enemy target`)); return; }
            // v18.91：双鱼座无法被命中——天罚标记兜底（目标过滤已排除，此处防直调/联机重放）
            if (isPisces(t)) {
                addLog(trText(`🌊 ${t.cardName} 无法被命中，天罚标记无效`, `🌊 ${t.cardName} cannot be hit, divine punishment mark invalid`));
                showToast(trText(`🌊 无法命中${t.cardName}`, `🌊 cannot hit ${t.cardName}`));
                return;
            }
            caster.taurusMarkedTargetId = t.id;
            addLog(trText(`♉ ${caster.cardName} 对 ${t.cardName} 施加天罚标记（下个金牛座小回合开始结算）`, `♉ ${caster.cardName} marks ${t.cardName} with divine punishment (resolves at next Taurus turn start)`));
            showToast(trText(`♉ 天罚标记施加成功！`, `♉ Divine punishment marked!`));
            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
            return;
        }
        if (effect.type === "virgoBless") {
            // 处女座：给选中友方施加圣盾祝福——持续霸体（免疫控制和负面效果）+ 每回合获得1点护盾（每层存储上限1）；处女座死亡后该层失效、选定后不可切换
            const t = target || gameState.units.find(u => u.id === (gameState.declarativeSelected || [])[0]);
            if (!t || t.side !== caster.side) { showToast(trText(`♍ 请选择友方目标`, `♍ Please choose a friendly target`)); return; }
            // v18.57：多个处女座可祝福同一友方，每层各 1 点护盾/回合（旧实现只记住最后一个来源，下回合只剩 1 点）。
            const blessIds = addVirgoBless(t, caster.id);
            // v18.97：施加霸体时同步净化已有控制/负面（与净化师/雅典娜同口径 cleanseUnitNegativeEffects），
            // 并恢复被「眩晕跳过行动」封锁的本回合移动/攻击/技能（修复：被晕单位获祝福后进入霸体却不解控）。
            const blessCleansed = (typeof cleanseUnitNegativeEffects === 'function') ? cleanseUnitNegativeEffects(t, { restoreAction: true }) : [];
            if (blessCleansed.length > 0) addLog(trText(`♍ ${t.cardName} 圣盾祝福净化了自身：${blessCleansed.join('、')}`, `♍ ${t.cardName} Virgo blessing cleansed: ${blessCleansed.join(', ')}`));
            addLog(trText(`♍ ${caster.cardName} 祝福 ${t.cardName}：获得持续霸体 + 每回合恢复1点护盾${blessIds.length > 1 ? `（${blessIds.length} 层）` : ''}`, `♍ ${caster.cardName} blesses ${t.cardName}: permanent super armor + 1 shield per turn${blessIds.length > 1 ? ` (${blessIds.length} stacks)` : ''}`));
            showToast(trText(`♍ 圣盾祝福生效！`, `♍ Virgo blessing active!`));
            // 助攻埋点（类型1·增益）：圣盾祝福是特殊 buff 效果，不走通用 buff 分支
            if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, t);
            return;
        }
        if (effect.type === "geminiPhantom") {
            // 双子座：在选中格（左侧或右侧相邻格）生成1个复制双子座初始属性的幻影——正常单位、无时间限制、随本体消失
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`♊ 请选择幻影生成格`, `♊ Please choose phantom tile`)); return; }
            if (gridRow !== caster.row || Math.abs(gridCol - caster.col) !== 1) { showToast(trText(`♊ 只能选择左侧或右侧相邻格`, `♊ Only the left or right adjacent tile`)); return; }
            // 一般放置条件（不要求空格）：非敌方城池行 + 无普通敌方 + 友方重叠未满
            // v16.44：敌方双鱼座可与我方重合，不阻挡幻影生成
            const gECRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (gridRow === gECRow) { showToast(trText(`♊ 不能在敌方城池行生成`, `♊ Cannot spawn on enemy castle row`)); return; }
            if (hasBlockingEnemyAt(gridRow, gridCol, caster.side, null)) { showToast(trText(`♊ 目标格有敌方单位`, `♊ Tile has enemy unit`)); return; }
            if (!canAddUnit(gridRow, gridCol, caster.side)) { showToast(trText(`♊ 目标格友方已满`, `♊ Tile friendly is full`)); return; }
            const cardDef = CARD_LIBRARY.find(c => c.name === "双子座");
            const base = cardDef || {};
            const phantom = {
                id: createUnitId(),
                cardName: "双子座", side: caster.side, row: gridRow, col: gridCol,
                life: base.life || caster.life, maxLife: base.life || caster.life,
                dmgType: base.dmgType || caster.dmgType, dmgValue: base.dmgValue || caster.dmgValue,
                range: base.range || caster.range, speed: base.speed || caster.speed,
                // 幻影独立行动：本回合即拥有完整移动/攻击次数（与本体状态完全独立——本体已移动/攻击不影响幻影）
                moved: false, attacksLeftThisTurn: 1 + ((base.extraAttacks || 0) || 0), movesLeftThisTurn: Math.round((base.speed || caster.speed || 1) * 100) / 100, extraAttacks: base.extraAttacks || 0,
                skill: null, skill2: null, passive: "幻影", desc: "双子座的幻影：正常单位，随本体一起消失",
                isTwinPhantom: true, twinMasterId: caster.id,
                shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {}, absoluteImmunityTurns: 0,
                stun: 0, silenced: 0, eagleEyeTurns: 0, weakenedTurns: 0, skillUsedThisTurn: false, skillCooldown: 0,
                isMirror: false, isAssimilator: false, fromSkill: true, _fromPool: false  // 双子幻影不是卡池牌（死亡不回池）
            };
            caster.geminiPhantomId = phantom.id;
            gameState.units.push(phantom);
            if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(phantom);
            addLog(trText(`♊ ${caster.cardName} 在 ${ROW_NAMES[gridRow]}${COLS[gridCol]} 生成双子幻影`, `♊ ${caster.cardName} spawns twin phantom at ${ROW_NAMES[gridRow]}${COLS[gridCol]}`));
            showToast(trText(`♊ 双子幻影生成！`, `♊ Twin phantom spawned!`));
            renderUI();
            return;
        }
        if (effect.type === "leoAbsorbMove") {
            // 狮子座：消耗选中友方的全部剩余移动次数，各+1至自身（每回合限用一次）
            const selectedIds = gameState.declarativeSelected || [];
            let absorbed = 0;
            for (const id of selectedIds) {
                const ally = gameState.units.find(u => u.id === id && u.side === caster.side && u.life > 0 && u.id !== caster.id && (u.movesLeftThisTurn || 0) > 0);
                if (ally) {
                    caster.movesLeftThisTurn = (caster.movesLeftThisTurn || 0) + 1;
                    ally.movesLeftThisTurn = 0;
                    ally.moved = true;
                    absorbed++;
                    addLog(trText(`🦁 ${caster.cardName} 吸收 ${ally.cardName} 的移动次数，自身移动+1`, `🦁 ${caster.cardName} absorbs ${ally.cardName}'s move, own move +1`));
                }
            }
            if (absorbed > 0) {
                showToast(trText(`🦁 狮子座吸收 ${absorbed} 点移动次数（自身剩余 ${caster.movesLeftThisTurn}）`, `🦁 Leo absorbs ${absorbed} moves (own left ${caster.movesLeftThisTurn})`));
            }
            return;
        }
        if (effect.type === "mirrorSpawn") {
            const mirrorRow = 4 - caster.row;
            const mirrorCol = caster.col;
            const mirror = createMirrorUnit(caster, mirrorRow, mirrorCol);
            gameState.units.push(mirror);
            if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(mirror);
            caster.mirrorId = mirror.id;
            addLog(trText(`🪞 ${caster.cardName} 生成镜像（${ROW_NAMES[mirrorRow]}${COLS[mirrorCol]}）`, `🪞 ${caster.cardName} spawns mirror ( ${ROW_NAMES[mirrorRow]} ${COLS[mirrorCol]} )`));
            showToast(trText(`🪞 镜像生成！`, `🪞 mirror spawns!`));
            return;
        }
        if (effect.type === "hephaestusBlock") {
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`请选择方块位置`, `Please choose block position`)); return; }
            const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (gridRow === enemyCastleRow) { showToast(trText(`不能放在敌方城池`, `cannot place at enemy castle`)); return; }
            gameState.hephaestusBlocks.push({ row: gridRow, col: gridCol, turnsLeft: 2, side: caster.side });
            addLog(trText(`🧱 ${caster.cardName} 在 ${ROW_NAMES[gridRow]}${COLS[gridCol]} 生成方块`, `🧱 ${caster.cardName} at ${ROW_NAMES[gridRow]} ${COLS[gridCol]} spawns a block`));
            showToast(trText(`🧱 方块生成！`, `🧱 block spawns!`));
            const cells = [[gridRow, gridCol], [gridRow-1, gridCol], [gridRow+1, gridCol], [gridRow, gridCol-1], [gridRow, gridCol+1]];
            const targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && !u.isMirror && cells.some(([r,c]) => u.row === r && u.col === c));
            for (let t of targets) {
                const source = { cardName: caster.cardName, side: caster.side, dmgType: "🔮", id: caster.id, fromSkill: true };
                await applyDamageWithSource(t, 1, source, false, "🔮");
            }
            return;
        }
        if (effect.type === "riluoRelease") {
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`请选择绫罗位置`, `Please choose Ling Luo position`)); return; }
            if (caster.side === SIDE_PLAYER0 && gridRow === 0) { showToast(trText(`不能把绫罗放到敌方城池`, `cannot Ling Luo place at enemy castle`)); return; }
            if (caster.side === SIDE_PLAYER1 && gridRow === 4) { showToast(trText(`不能把绫罗放到敌方城池`, `cannot Ling Luo place at enemy castle`)); return; }
            caster.riluoPlaced = true;
            caster.riluoRow = gridRow;
            caster.riluoCol = gridCol;
            caster.riluoReleaseCount = Math.max(0, (caster.riluoReleaseCount || 0) - 1);
            // 放出绫罗当回合：离身被动（攻击次数+1）立即生效
            caster.attacksLeftThisTurn = (caster.attacksLeftThisTurn || 0) + 1;
            addLog(trText(`🧵 ${caster.cardName} 放出绫罗（${ROW_NAMES[gridRow]}${COLS[gridCol]}），攻击次数+1（本回合${caster.attacksLeftThisTurn}次）`, `🧵 ${caster.cardName} releases Ling Luo ( ${ROW_NAMES[gridRow]} ${COLS[gridCol]} ), attack count +1 (this turn: ${caster.attacksLeftThisTurn})`));
            showToast(trText(`🧵 放出绫罗！攻击次数+1`, `🧵 Release Ling Luo! Attack count +1`));
            return;
        }
        if (effect.type === "riluoDash") {
            const gridRow = gameState.declarativeGridRow;
            const gridCol = gameState.declarativeGridCol;
            if (gridRow === null || gridCol === null) { showToast(trText(`请选择位移位置`, `Please choose displace position`)); return; }
            if (caster.shaLinBindTurn > 0) { showToast(trText(`🪞 ${caster.cardName} 被纱琳定身，无法位移！`, `🪞 ${caster.cardName} rooted by Shalin, cannot displace!`)); return; }
            if (caster.side === SIDE_PLAYER0 && gridRow === 0) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            if (caster.side === SIDE_PLAYER1 && gridRow === 4) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            if (hasBlockingEnemyAt(gridRow, gridCol, caster.side, null)) { showToast(trText(`目标格有敌方单位`, `target tile has enemy unit`)); return; }
            if (!canAddUnit(gridRow, gridCol, caster.side)) { showToast(trText(`目标格己方已满`, `target tile your is full`)); return; }
            const oldRow = caster.row, oldCol = caster.col;
            caster.row = gridRow;
            caster.col = gridCol;
            caster.riluoPlaced = true;
            caster.riluoRow = oldRow;
            caster.riluoCol = oldCol;
            caster.riluoReleaseCount = Math.max(0, (caster.riluoReleaseCount || 0) - 1);
            // 位移留绫罗当回合：离身被动（攻击次数+1）立即生效
            caster.attacksLeftThisTurn = (caster.attacksLeftThisTurn || 0) + 1;
            addLog(trText(`💨 ${caster.cardName} 位移至 ${ROW_NAMES[gridRow]}${COLS[gridCol]}，绫罗留在原地，攻击次数+1（本回合${caster.attacksLeftThisTurn}次）`, `💨 ${caster.cardName} displaces to ${ROW_NAMES[gridRow]} ${COLS[gridCol]} , Ling Luo left behind, attack count +1 (this turn: ${caster.attacksLeftThisTurn})`));
            showToast(trText(`💨 位移留绫罗！攻击次数+1`, `💨 Dash & leave Ling Luo! Attack count +1`));
            applyShaLinCellBinding(caster);
            return;
        }
        if (effect.type === "setFlag") {
            caster[effect.flag] = effect.value;
            return;
        }
        if (effect.type === "setNerdJam") {
            const enemySide = caster.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
            gameState.nerdJamPending[enemySide] = true;
            addLog(trText(`👓 ${caster.cardName} 启动行动干扰！`, `👓 ${caster.cardName} starts Action Jam!`));
            return;
        }
        if (effect.type === "startCharge") {
            if (effect.chargeType === "halberdier") {
                caster.halberdierCharging = true;
                addLog(trText(`${caster.cardName} 开始蓄力横扫，下回合对前一横行所有敌人造成3真伤！`, `${caster.cardName} start charge sweep, next turn to the one in front row all enemies deals 3 true damage!`));
                showToast(trText(`⚔️ 戟兵蓄力中...`, `⚔️ Halberdier while charging...`));
            }
            return;
        }
        if (effect.type === "motorcyclistCharge") {
            caster.motCharging = true;
            caster.motChargeTurns = 1;
            caster.movesLeftThisTurn = 0;
            caster.attacksLeftThisTurn = 0;
            caster.moved = true;
            addLog(trText(`🏍️ ${caster.cardName} 开始蓄力（1/3小回合）！蓄力期间不能移动。`, `🏍️ ${caster.cardName} start charge (1/3 turns)! while charging cannot move.`));
            showToast(trText(`🏍️ ${caster.cardName} 蓄力中...`, `🏍️ ${caster.cardName} while charging...`));
            return;
        }
        if (effect.type === "blazeArcherCharge") {
            caster.blazeCharging = true;
            caster.blazeChargeTurns = 1;
            caster.attacksLeftThisTurn = 0;
            addLog(trText(`🔥 ${caster.cardName} 开始蓄力（1/3小回合）！蓄力期间不能攻击，可以移动。`, `🔥 ${caster.cardName} start charge (1/3 turns)! while charging cannot attack, can move.`));
            showToast(trText(`🔥 ${caster.cardName} 蓄力中...`, `🔥 ${caster.cardName} while charging...`));
            return;
        }
        if (effect.type === "qinmoCharge") {
            const gridRow = gameState.declarativeGridRow;
            if (gridRow === null || gridRow === undefined) { showToast(trText(`请选择横行`, `Please choose row`)); return; }
            caster.qinmoCharging = true;
            caster.qinmoTargetRow = gridRow;
            caster.attacksLeftThisTurn = 0;
            addLog(trText(`🎵 ${caster.cardName} 开始蓄力，选中${ROW_NAMES[gridRow]}！下个我方回合对该行所有敌人造成3点法伤`, `🎵 ${caster.cardName} start charge, selected ${ROW_NAMES[gridRow]} ! next of your turns to the row all enemies deals 3 magic damage`));
            showToast(trText(`🎵 ${caster.cardName} 蓄力中...`, `🎵 ${caster.cardName} while charging...`));
            return;
        }
        if (effect.type === "athenaActivate") {
            // 格挡激活（信息不对称：激活状态不随快照同步，对方无法得知；反馈走 showLocalToast 仅己方可见）
            if (!athenaAegis) athenaAegis = { side: -1, unitId: null, active: false, hit: false };
            if (athenaAegis.active) {
                // 已激活：重复点击无新效果（保留激活状态），本地提示本回合已使用
                if (typeof showLocalToast === 'function') showLocalToast(trText('本回合已经使用过技能', 'This turn skill already used'));
                return;
            }
            athenaAegis.side = caster.side;
            athenaAegis.unitId = caster.id;
            athenaAegis.active = true;
            athenaAegis.hit = false;
            if (typeof showLocalToast === 'function') showLocalToast(trText('🛡️ 格挡已激活', '🛡️ Aegis activated'));
            return;
        }
        if (effect.type === "windGirlChoice") {
            const energy = caster.windGirlEnergy || 0;
            const options = ["1. 风暴冲击（1法伤+1能量）", "2. 能量爆发（消耗能量换普攻）"];
            const aiChoice = (opts) => {
                // AI优先：有能量时用能量爆发（获得额外攻击），否则用风暴冲击
                return energy > 0 ? 1 : 0;
            };
            // 联机修复：显式指定决策方为施法者阵营（同斩月）
            if (typeof networkPromptSide !== "undefined") networkPromptSide = caster.side;
            const selectedIdx = await showSelect(options, "选择技能", { aiChoice });
            if (selectedIdx === -1) { showToast(trText(`取消技能`, `cancel skill`)); throw SKILL_CANCELLED; }
            if (selectedIdx === 0) {
                // 风暴冲击：对正前方3格内最近敌人所在格所有敌人造成1法伤，获得1能量（不可空放）
                const forward = getForwardDelta(caster.side);
                let nearestEnemy = null, nearestDist = Infinity;
                for (const e of gameState.units) {
                    if (e.side === caster.side || e.life <= 0 || e.col !== caster.col || e.isMirror) continue;
                    if (isPisces(e)) continue;  // v16.63：不可选中的双鱼座不计入「最近敌人」
                    const dist = (e.row - caster.row) * forward;
                    if (dist >= 1 && dist <= 3 && dist < nearestDist) {
                        nearestDist = dist;
                        nearestEnemy = e;
                    }
                }
                if (!nearestEnemy) { showToast(trText(`正前方3格内没有敌人，风暴冲击不可空放`, `directly in front 3 tiles within no enemies, storm impact cannot be wasted`)); throw SKILL_CANCELLED; }
                caster.windGirlSkillUsedThisTurn = true;
                const targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && !isPisces(u) && u.row === nearestEnemy.row && u.col === nearestEnemy.col);
                for (const t of targets) {
                    const stormSrc = { cardName: caster.cardName, side: caster.side, dmgType: "🔮", id: caster.id, fromSkill: true };
            await applyDamageWithSource(t, 1, stormSrc, false, "🔮");
                }
                caster.windGirlEnergy = Math.min(3, (caster.windGirlEnergy || 0) + 1);
                addLog(trText(`🌪️ ${caster.cardName} 风暴冲击！对${ROW_NAMES[nearestEnemy.row]}${COLS[nearestEnemy.col]}的${targets.length}个敌人造成1法伤，获得1能量（当前${caster.windGirlEnergy}）`, `🌪️ ${caster.cardName} storm impact! to ${ROW_NAMES[nearestEnemy.row]} ${COLS[nearestEnemy.col]} of ${targets.length} enemy deals 1 magic damage, gains 1 energy (current ${caster.windGirlEnergy} )`));
                showToast(trText(`🌪️ 风暴冲击！能量${caster.windGirlEnergy}/3`, `🌪️ storm impact! energy ${caster.windGirlEnergy} /3`));
            } else {
                // 能量爆发：消耗所有能量，每点+1普攻次数
                if (energy === 0) { showToast(trText(`能量为0，能量爆发无效`, `energy is 0, energy burst invalid`)); throw SKILL_CANCELLED; }
                caster.windGirlSkillUsedThisTurn = true;
                caster.attacksLeftThisTurn = (caster.attacksLeftThisTurn || 0) + energy;
                caster.windGirlEnergy = 0;
                addLog(trText(`🌪️ ${caster.cardName} 能量爆发！消耗${energy}点能量，本回合普攻+${energy}次`, `🌪️ ${caster.cardName} energy burst! costs ${energy} energy, this turn basic attack + ${energy} times`));
                showToast(trText(`🌪️ 能量爆发！+${energy}次普攻`, `🌪️ energy burst! + ${energy} time basic attack`));
            }
            renderUI();
            return;
        }
        if (effect.type === "modifyAttacks") {
            const t = effect.target === "self" ? caster : target;
            if (t) t.attacksLeftThisTurn = Math.max(0, (t.attacksLeftThisTurn || 0) + effect.value);
            return;
        }
        if (effect.type === "modifyMoves") {
            const t = effect.target === "self" ? caster : target;
            if (t) {
                const oldMoves = t.movesLeftThisTurn;
                t.movesLeftThisTurn = Math.max(0, oldMoves + effect.value);
                if (oldMoves > 1 && t.movesLeftThisTurn > 0) {
                    addLog(trText(`${t.cardName} 剩余移动次数降至 ${parseFloat(t.movesLeftThisTurn.toFixed(2))}`, `${t.cardName} left move times drops to ${parseFloat(t.movesLeftThisTurn.toFixed(2))}`));
                }
            }
            return;
        }
        if (effect.type === "spearmanThrust") {
            await performSpearmanThrustEffect(caster);
            return;
        }
        if (effect.type === "transform") {
            const targetCard = await showSlaveTransformSelect();
            if (!targetCard) { showToast(trText(`取消变形`, `cancel transform`)); throw SKILL_CANCELLED; }
            let removed = 0;
            for (let i = gameState.players[caster.side].hand.length-1; i >=0 && removed<2; i--) {
                if (gameState.players[caster.side].hand[i].name === "奴隶") {
                    const slaveCard = gameState.players[caster.side].hand.splice(i,1)[0];
                    returnCardToPool(caster.side, slaveCard, '（奴隶变形消耗）');  // 卡池闭环：变形消耗的奴隶牌回卡池
                    removed++;
                }
            }
            // v18.85：先清掉旧形态的临时状态，再写入新形态面板。
            // 旧顺序先写 extraAttacks 再 reset，reset 会把 extraAttacks 清零，导致双刀/三刀只剩 1 次攻击。
            if (typeof resetUnitTransientState === 'function') resetUnitTransientState(caster, { keepAction: true });
            caster.cardName = targetCard.name;
            if (typeof clearAssistLineage === 'function') clearAssistLineage(caster);  // v16.91：变形后是新的卡牌身份，不沿用复活链的助攻合并
            caster.life = targetCard.life;
            caster.maxLife = targetCard.life;
            caster.dmgType = targetCard.dmgType;
            caster.dmgValue = targetCard.dmgValue;
            caster.range = targetCard.range;
            caster.speed = targetCard.speed;
            caster.extraAttacks = targetCard.extraAttacks || 0;
            // 变形后按新形态的完整攻击次数行动；否则双刀/三刀当前回合只有 1 次
            caster.attacksLeftThisTurn = 1 + (targetCard.extraAttacks || 0);
            caster.firstAttackBonus = (targetCard.name === "士兵");
            caster.bonusUsed = false;
            caster.skill = targetCard.skill;
            caster.skill2 = targetCard.skill2;
            caster.skillDesc = targetCard.skillDesc;
            caster.skill2Desc = targetCard.skill2Desc;
            caster.skillTargetType = targetCard.skillTargetType;
            caster.skill2TargetType = targetCard.skill2TargetType;
            caster.passive = targetCard.passive;
            caster.desc = targetCard.desc;
            caster.skillCooldown = 0;
            addLog(trText(`奴隶消耗自身+两张手牌变形为 ${targetCard.name}！`, `Slave costs itself +two hand transform is ${targetCard.name} !`));
            showToast(trText(`🔄 奴隶变形为 ${targetCard.name}`, `🔄 Slave transform is ${targetCard.name}`));
            // 变形可能变成双鱼座（或让原本的双鱼座失去最后一个非双鱼友方）：立即按「场上无其他友方」判定下场
            if (typeof checkPiscesLeave === 'function') { await checkPiscesLeave(); }
            return;
        }
        if (effect.type === "disableHandCard") {
            const enemySide = caster.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
            const enemyHand = gameState.players[enemySide].hand;
            const options = enemyHand.map((c, idx) => `${idx+1}. ${c.name}`);
            // v18.97：AI 不再无脑选第一张——优先禁用「对方下回合放得起」的高价值手牌（含费机/费者额外加费），
            // 对方下回合全都放不起时取消本次禁用（不浪费技能）。修复「AI 禁用我下回合根本没费放的单位」。
            const aiChoice = () => {
                const manaNext = (typeof aiEstimateNextTurnMana === 'function') ? aiEstimateNextTurnMana(enemySide) : (gameState.players[enemySide].mana + 1);
                let bestIdx = -1, bestScore = -Infinity;
                enemyHand.forEach((c, idx) => {
                    if (c.disabled) return;  // 已禁用的不重复选
                    const cost = (typeof aiGetCardCost === 'function') ? aiGetCardCost(enemySide, c) : c.cost;
                    if (cost > manaNext) return;  // 下回合放不起：禁用无收益
                    const value = (c.dmgValue || 0) * 3 + (c.life || 0) + (c.grade === 1 ? 6 : c.grade === 2 ? 3 : 0);
                    const score = value - cost;
                    if (score > bestScore) { bestScore = score; bestIdx = idx; }
                });
                return bestIdx;  // -1 = 无可禁用目标 → 取消
            };
            const selectedIdx = await showSelect(options, `选择要禁用的对手手牌`, { aiChoice });
            if (selectedIdx === -1) { showToast(trText(`取消禁用`, `cancel disabled`)); throw SKILL_CANCELLED; }
            const targetCard = enemyHand[selectedIdx];
            targetCard.disabled = true;
            targetCard.disabledBy = caster.id;
            targetCard.disabledTurns = 2;
            addLog(trText(`禁卫禁用了对手的手牌 ${targetCard.name}，该牌不能放置（持续2小回合），但可以弃牌。`, `Royal Guard disabled opponent of hand ${targetCard.name} , the card cannot place (lasts Big Round 1), but can discard.`));
            showToast(trText(`🔒 禁用 ${targetCard.name}`, `🔒 disabled ${targetCard.name}`));
            return;
        }
        if (effect.type === "zhanYue") {
            const choice = gameState.declarativeZhanYueChoice || 0;
            const marked = gameState.zhanYueMarkedEnemyIds || [];
            const hasMarked = marked.length > 0;
            if (!hasMarked || choice === 0) {
                // 标记
                const forward = getForwardDelta(caster.side);
                const frontRows = [caster.row + forward, caster.row + 2 * forward].filter(r => r >= 0 && r <= 4);
                let newMarked = 0;
                let skippedPisces = 0;
                for (let r of frontRows) {
                    for (let c = 0; c <= 2; c++) {
                        const enemies = gameState.units.filter(u => u.row === r && u.col === c && u.side !== caster.side && u.life > 0);
                        for (let e of enemies) {
                            if (isPisces(e)) { skippedPisces++; continue; }  // 双鱼座无法被斩月标记
                            if (!gameState.zhanYueMarkedEnemyIds.includes(e.id)) {
                                gameState.zhanYueMarkedEnemyIds.push(e.id);
                                newMarked++;
                                // 助攻埋点（类型3·控制）：斩月标记属于可执行的击杀标记
                                if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, e);
                            }
                        }
                    }
                }
                // v18.57：没有标记到任何敌人时不再写「标记了 0 个新敌人」的空操作战报（技能次数已正常消耗）；
                // 有标记才播报结果。
                if (newMarked > 0) addLog(trText(`🔪 斩月标记了 ${newMarked} 个新敌人（共${gameState.zhanYueMarkedEnemyIds.length}个标记）`, `🔪 Crescent Blade marked ${newMarked} new enemies (${gameState.zhanYueMarkedEnemyIds.length} marks total)`));
                if (skippedPisces > 0) addLog(trText(`🌊 双鱼座无法被斩月标记（${skippedPisces}个）`, `🌊 Pisces cannot be marked by Crescent Blade (${skippedPisces})`));
                showToast(trText(`🔪 标记 ${newMarked} 个敌人`, `🔪 mark ${newMarked} enemy`));
            } else {
                // 斩杀
                const executable = gameState.units.filter(u => marked.includes(u.id) && u.life > 0 && u.life <= 2 && !isPisces(u));
                let killed = 0;
                for (let e of executable) {
                    // 双鱼座：无法被斩杀命中（executable 已排除，此处兜底）
                    if (isPisces(e)) { addLog(trText(`🌊 ${e.cardName} 无法被斩月斩杀`, `🌊 ${e.cardName} cannot be executed by Crescent Blade`)); continue; }
                    // 色欲者·谄媚：被谄媚的敌方无法通过任何方式（含斩月斩杀）对带邪吻的友方造成任何伤害
                    if (isFlatterBlocked(caster, e)) { addLog(trText(`🎭 ${caster.cardName} 被谄媚，无法斩杀带邪吻的 ${e.cardName}`, `🎭 ${caster.cardName} is flattered, cannot execute kiss-marked ${e.cardName}`)); continue; }
                    if (e.absoluteImmunityTurns > 0) { addLog(trText(`🔪 ${e.cardName} 处于绝对免疫，跳过斩杀`, `🔪 ${e.cardName} is in absolute immunity, skip execute`)); continue; }
                    // 无敌：免疫死亡，无敌结束后因斩杀死亡
                    if (e.invincibleTurns > 0) {
                        addLog(trText(`🔪 ${e.cardName} 处于无敌状态，免疫斩杀！无敌结束后将死亡。`, `🔪 ${e.cardName} is in invincible state, immune execute! invincible will died.`));
                        showToast(trText(`🍺 ${e.cardName} 无敌免疫斩杀`, `🍺 ${e.cardName} invincible immune execute`));
                        e.life = 1;
                        rememberInvincibleAttacker(e, caster);  // v16.29：无敌结束延迟死亡归属最后攻击者
                        e.pendingDeath = true;
                        continue;
                    }
                    if (tryRiluoLethalEscape(e)) continue;
                    // 枷锁猎手：自带护盾未被击破时受到秒杀，先破盾触发绝对免疫
                    if (e.cardName === "枷锁猎手" && (e.nativeShieldValue || 0) > 0) {
                        addLog(trText(`🔪 ${e.cardName} 自带护盾被斩月击碎！触发绝对免疫！`, `🔪 ${e.cardName} innate shield by Crescent Blade shattered! triggers absolute immunity!`));
                        e.nativeShieldValue = 0;
                        recalcShieldValue(e);
                        triggerChainedHunterImmunity(e);
                        showToast(trText(`🔓 ${e.cardName} 护盾破碎，绝对免疫！`, `🔓 ${e.cardName} shield breaks, absolute immunity!`));
                        continue;
                    }
                    // 麻木者被动：每次受伤（含秒杀）只减少1点生命
                    if (e.cardName === "麻木者") {
                        e.life = Math.max(0, e.life - 1);
                        addLog(trText(`🔪 ${e.cardName} 被斩月斩杀，但被动使其只减少1点生命！`, `🔪 ${e.cardName} executed by Crescent Blade, but its passive reduces the loss to only 1 HP!`));
                        showToast(trText(`💙 ${e.cardName} 只掉1血`, `💙 ${e.cardName} only loses 1 HP`));
                        if (e.life <= 0) {
                            lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id };
                            e._killRewardDone = true;
                            await removeUnit(e.id, e.row, e.col, e.side);
                            killed++;
                            if (typeof resolveKillRewards === 'function') await resolveKillRewards(caster, e);
                            const nIdx = gameState.zhanYueMarkedEnemyIds.indexOf(e.id);
                            if (nIdx >= 0) gameState.zhanYueMarkedEnemyIds.splice(nIdx, 1);
                        }
                        continue;
                    }
                    addLog(trText(`🔪 斩月斩杀 ${e.cardName}！`, `🔪 Crescent Blade execute ${e.cardName} !`));
                    lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id };
                    e.life = 0;
                    e._killRewardDone = true;
                    await removeUnit(e.id, e.row, e.col, e.side);
                    killed++;
                    if (typeof resolveKillRewards === 'function') await resolveKillRewards(caster, e);
                    const idx = gameState.zhanYueMarkedEnemyIds.indexOf(e.id);
                    if (idx >= 0) gameState.zhanYueMarkedEnemyIds.splice(idx, 1);
                }
                // v18.57：没有可斩杀目标时不写「共斩杀 0 个敌人」的空操作战报。
                if (killed > 0) addLog(trText(`🔪 斩月共斩杀 ${killed} 个敌人`, `🔪 Crescent Blade executed a total of ${killed} enemies`));
                showToast(trText(`🔪 斩杀 ${killed} 个敌人`, `🔪 execute ${killed} enemy`));
            }
            return;
        }

        // ── 确定效果的执行目标 ──
        let targets = [];
        if (effect.target === "self") {
            targets = [caster];
        } else if (effect.target === "columnEnemies") {
            targets = gameState.units.filter(u => u.side !== caster.side && u.col === caster.col && u.life > 0 && u.absoluteImmunityTurns <= 0);
        } else if (effect.target === "allEnemies") {
            targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0);
        } else if (effect.target === "frontRowEnemies") {
            const forward = getForwardDelta(caster.side);
            const frontRow = caster.row + forward;
            targets = gameState.units.filter(u => u.side !== caster.side && u.row === frontRow && u.life > 0);
        } else if (effect.target === "sameCellFriendlies") {
            targets = getUnitsAt(caster.row, caster.col).filter(u => u.side === caster.side);
        } else if (target) {
            targets = [target];
        } else {
            targets = [caster];
        }

        // ── 逐个目标执行效果 ──
        for (const t of targets) {
            switch (effect.type) {
                case "damage": {
                    // 酒鬼被动「免疫饮酒debuff」：调酒师的送酒不造成伤害（buff 仍生效）
                    if (t.cardName === "酒鬼" && (effect.sourceName === "调酒师" || caster.cardName === "调酒师")) {
                        addLog(trText(`🍺 ${t.cardName} 免疫饮酒伤害（送酒只加增益不扣血）`, `🍺 ${t.cardName} immune to wine damage (the wine only grants a bonus, never damages)`));
                        break;
                    }
                    const source = { dmgType: effect.dmgType || caster.dmgType, cardName: effect.sourceName || caster.cardName, side: caster.side, id: caster.id, fromSkill: true };
                    await applyDamageWithSource(t, effect.value, source, effect.unblockable || false, effect.dmgType);
                    break;
                }
                case "heal": {
                    if (t.noHeal || t.cardName === "麻木者") {
                        addLog(trText(`🩸 ${t.cardName} 无法被治疗${t.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"}`, `🩸 ${t.cardName} cannot be healed ${t.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"}`));
                        break;
                    }
                    if (t.isAssimilator) {
                        // 同化者：治疗加到共享生命池
                        gameState.assimilatorHp[t.side] = Math.min(gameState.assimilatorHp[t.side] + effect.value, gameState.assimilatorMaxHp[t.side]);
                        syncAssimilators(t.side);
                        addLog(trText(`🧬 同化者共享生命恢复${effect.value}点（当前${gameState.assimilatorHp[t.side]}）`, `🧬 Assimilator shared HP recovers ${effect.value} point (current ${gameState.assimilatorHp[t.side]} )`));
                    } else {
                        const maxLife = t.maxLife || (CARD_LIBRARY.find(c => c.name === t.cardName)?.life || t.life + effect.value);
                        t.life = Math.min(t.life + effect.value, maxLife);
                        if (effect.clearPendingDeath) t.pendingDeath = false;
                        addLog(trText(`${t.cardName} 恢复${effect.value}点生命`, `${t.cardName} recovers ${effect.value} HP`));
                    }
                    // 助攻埋点（类型1·增益）：治疗实际执行完毕后记录，施法者 -> 接受者
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, t);
                    break;
                }
                case "kill": {
                    // 色欲者·谄媚：被谄媚的敌方无法通过任何方式（含秒杀）对带邪吻的友方造成任何伤害
                    if (isFlatterBlocked(caster, t)) { addLog(trText(`🎭 ${caster.cardName} 被谄媚，无法对带邪吻的 ${t.cardName} 造成任何伤害（秒杀无效）`, `🎭 ${caster.cardName} is flattered, cannot deal any damage to kiss-marked ${t.cardName} (execute negated)`)); showToast(trText(`🎭 谄媚生效！秒杀无效`, `🎭 Flatter active! execute negated`)); break; }
                    // 双鱼座：无法被秒杀命中（通用 kill 效果兜底）
                    if (isPisces(t)) {
                        addLog(trText(`🌊 ${t.cardName} 无法被秒杀命中`, `🌊 ${t.cardName} cannot be hit by execute`));
                        showToast(trText(`🌊 无法命中${t.cardName}`, `🌊 cannot hit ${t.cardName}`));
                        break;
                    }
                    if (t.absoluteImmunityTurns > 0) { addLog(trText(`${t.cardName} 绝对免疫，免于秒杀！`, `${t.cardName} absolute immunity, saved from execution!`)); break; }
                    // 无敌：免疫死亡，无敌结束后因秒杀死亡
                    if (t.invincibleTurns > 0) {
                        addLog(trText(`${t.cardName} 处于无敌状态，免疫秒杀！无敌结束后将死亡。`, `${t.cardName} is in invincible state, immune to execution! invincible will died.`));
                        showToast(trText(`🍺 ${t.cardName} 无敌免疫秒杀`, `🍺 ${t.cardName} invincible immune to execution`));
                        t.life = 1;
                        rememberInvincibleAttacker(t, caster);  // v16.29：无敌结束延迟死亡归属最后攻击者
                        t.pendingDeath = true;
                        break;
                    }
                    if (tryRiluoLethalEscape(t)) break;
                    // 枷锁猎手：自带护盾未被击破时受到秒杀，先破盾触发绝对免疫
                    if (t.cardName === "枷锁猎手" && (t.nativeShieldValue || 0) > 0) {
                        addLog(trText(`${t.cardName} 自带护盾被秒杀击碎！触发绝对免疫！`, `${t.cardName} innate shield shattered by execution! triggers absolute immunity!`));
                        t.nativeShieldValue = 0;
                        recalcShieldValue(t);
                        triggerChainedHunterImmunity(t);
                        showToast(trText(`🔓 ${t.cardName} 护盾破碎，绝对免疫！`, `🔓 ${t.cardName} shield breaks, absolute immunity!`));
                        break;
                    }
                    // 麻木者被动：每次受伤（含秒杀）只减少1点生命
                    if (t.cardName === "麻木者") {
                        t.life = Math.max(0, t.life - 1);
                        addLog(trText(`${t.cardName} 被秒杀，但被动使其只减少1点生命！`, `${t.cardName} was executed, but its passive reduces the loss to only 1 HP!`));
                        showToast(trText(`💙 ${t.cardName} 只掉1血`, `💙 ${t.cardName} only loses 1 HP`));
                        if (t.life <= 0) {
                            lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id };
                            t._killRewardDone = true;
                            await removeUnit(t.id, t.row, t.col, t.side);
                            if (typeof resolveKillRewards === 'function') await resolveKillRewards(caster, t);
                        }
                        break;
                    }
                    lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id };
                    t.life = 0;
                    t._killRewardDone = true;
                    await removeUnit(t.id, t.row, t.col, t.side);
                    // 复活甲拦截：单位未被移除（pendingRevive），标记击杀奖励防重入，防止后续伤害绕过复活甲直接移除
                    if (gameState.units.some(u => u.id === t.id && u.pendingRevive)) {
                        lastDamageDealer = null;
                        addLog(trText(`💀 ${t.cardName} 的复活甲拦截了秒杀，将在下个我方回合复活`, `💀 ${t.cardName} of Revive Armor intercepts execute, at next of your turns revive`));
                    } else if (typeof resolveKillRewards === 'function') {
                        await resolveKillRewards(caster, t);  // 秒杀计入连杀/悬赏/击杀被动
                    }
                    break;
                }
                case "assimilate": {
                    if (t.isAssimilator) { showToast(trText(`该单位已是同化者`, `the unit is Assimilator`)); break; }
                    const oldName = t.cardName;
                    t._assimilatorOriginalName = oldName;  // 卡池闭环（v11.58）：记录原卡名，同化者死亡时按原名回卡池
                    // 同化前彻底清理（v16.27）：野蛮意志/圣盾祝福/盟誓/反噬/蓄力/装备/标记/绑定/光环等全部清空
                    if (typeof clearUnitForAssimilation === 'function') clearUnitForAssimilation(t);
                    t.cardName = "同化者";
                    t.isAssimilator = true;
                    t.dmgType = "🔮";
                    t.dmgValue = 1;
                    t.range = 1;
                    t.speed = 1;
                    t.skill = null;
                    t.skill2 = null;
                    t.passive = "共享生命";
                    t.desc = "所有同阵营同化者共享生命，生命归零时全部死亡";
                    t.equipmentId = null;
                    // 清空残留的护盾/减伤/负面状态，同化者只保留共享生命
                    t.shieldValue = 0;
                    t.nativeShieldValue = 0;
                    t.externalShieldSources = {};
                    t.magicShieldValue = 0;
                    t.braceShield = 0;
                    t.braceActive = false;
                    t.pureSkyDamageReduction = false;
                    t.absoluteImmunityTurns = 0;
                    t.invincibleTurns = 0;
                    t.stun = 0;
                    t.silenced = 0;
                    t.eagleEyeTurns = 0;
                    t.weakenedTurns = 0;
                    t.shaLinBindTurn = 0;
                    t.shaLinBindRow = -1;
                    t.shaLinBindCol = -1;
                    t.flagBearerProtectTurn = 0;
                    t.witchProtectReduce = 0;
                    t.noHeal = false;
                    // 不死鸟：净化解除禁疗后本回合立即补一次浴火重生（每回合限一次）
                    if (typeof phoenixHealOnCleanse === 'function') phoenixHealOnCleanse(t);
                    t.gqDamaged = false;
                    // 机车党：清除蓄力状态
                    t.motCharging = false;
                    t.motChargeTurns = 0;
                    t.motReleaseTurn = false;
                    // 清空残留的绑定关系（共生死），避免被同化后仍保留旧绑定
                    if (t.cupidPair) {
                        const partner = gameState.units.find(x => x.id === t.cupidPair.partnerId);
                        if (partner && partner.cupidPair && partner.cupidPair.partnerId === t.id) partner.cupidPair = null;
                        t.cupidPair = null;
                    }
                    // 魔矢标记清理：同化时清除所有标记关系
                    if (t.magicArrowTargetId != null) {
                        const mTarget = gameState.units.find(u => u.id === t.magicArrowTargetId);
                        if (mTarget && mTarget.magicArrowMarkerId === t.id) {
                            mTarget.dmgValue += (mTarget.magicArrowDebuff || 0);
                            mTarget.magicArrowDebuff = 0;
                            mTarget.magicArrowMarkerId = null;
                        }
                        t.magicArrowTargetId = null;
                        t.magicArrowBuff = 0;
                    }
                    if (t.magicArrowMarkerId != null) {
                        const marker = gameState.units.find(u => u.id === t.magicArrowMarkerId);
                        if (marker) {
                            marker.dmgValue -= (marker.magicArrowBuff || 0);
                            marker.magicArrowBuff = 0;
                            marker.magicArrowTargetId = null;
                        }
                        t.magicArrowMarkerId = null;
                        t.magicArrowDebuff = 0;
                    }
                    gameState.assimilatorHp[t.side] += 3;
                    gameState.assimilatorMaxHp[t.side] += 3;
                    syncAssimilators(t.side);
                    addLog(trText(`🧬 ${caster.cardName} 将 ${oldName} 同化为同化者（共享生命 ${gameState.assimilatorHp[t.side]}）`, `🧬 ${caster.cardName} ${oldName} assimilate is Assimilator (shared HP ${gameState.assimilatorHp[t.side]} )`));
                    showToast(trText(`🧬 同化！`, `🧬 assimilate!`));
                    break;
                }
                case "stun": {
                    if (isControlImmune(t, effect)) break;
                    t.stun = effect.turns;
                    t.stunnedBy = caster.id;
                    addLog(trText(`${t.cardName} 被眩晕${effect.turns}回合`, `${t.cardName} was stunned ${effect.turns} turn`));
                    // 助攻埋点（类型3·控制）
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    break;
                }
                case "buff": {
                    const oldBuffValue = t[effect.buff];
                    if (effect.addMode) {
                        t[effect.buff] = (t[effect.buff] || 0) + effect.value;
                    } else {
                        t[effect.buff] = effect.value;
                    }
                    // v18.38：移速下降（骑士秒杀后降为1）按本回合已走步数重算剩余移动次数，避免多走一步
                    if (effect.buff === "speed" && t.movesLeftThisTurn !== undefined) {
                        const oldSpeed = Number(oldBuffValue);
                        const newSpeed = Number(t.speed);
                        if (Number.isFinite(oldSpeed) && Number.isFinite(newSpeed) && newSpeed < oldSpeed) {
                            const usedSteps = Math.max(0, Number(t._movesUsedThisTurn) || 0);
                            const newLeft = Math.max(0, newSpeed - usedSteps);
                            if (newLeft < t.movesLeftThisTurn) {
                                t.movesLeftThisTurn = newLeft;
                                if (t.movesLeftThisTurn <= 0) t.moved = true;
                                addLog(trText(`${t.cardName} 移速降为 ${parseFloat(newSpeed.toFixed(2))}，本回合剩余移动次数 ${parseFloat(t.movesLeftThisTurn.toFixed(2))}`, `${t.cardName} speed drops to ${parseFloat(newSpeed.toFixed(2))}, remaining moves this turn ${parseFloat(t.movesLeftThisTurn.toFixed(2))}`));
                            }
                        }
                    }
                    // 助攻埋点（类型1·增益）：buff 实际写入后记录，施法者 -> 接受者
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, t);
                    break;
                }
                case "starFall": {
                    const starLockList = [];
                    for (const e of gameState.units) {
                        if (e.side === t.side || e.life <= 0 || e.isMirror) continue;
                        const found = starLockList.find(l => l.row === e.row && l.col === e.col);
                        if (found) found.count++;
                        else starLockList.push({ row: e.row, col: e.col, count: 1 });
                    }
                    if (!starLockList.length) { showToast(trText(`🌠 场上没有敌方单位，无法锁定`, `🌠 no enemies to lock`)); throw SKILL_CANCELLED; }
                    t.starLocks = starLockList;
                    t.skillCooldown = 0;  // 蓄力期间不进入冷却
                    addLog(trText(`🌠 ${t.cardName} 锁定 ${starLockList.length} 个含敌方格（下个我方回合开始落下星坠）`, `🌠 ${t.cardName} locks ${starLockList.length} cells (starfall falls at your next turn start)`));
                    showToast(trText(`🌠 星坠已锁定 ${starLockList.length} 格`, `🌠 starfall locked ${starLockList.length} cells`));
                    break;
                }
                case "roseOath": {
                    t.roseOathTurns = 7;  // v16.83：6→7 小回合（startTurn 每小回合统一递减；施放当回合不递减）
                    t.skillCooldown = 0;  // 冷却从「持续结束」才开始倒数（结束时置 def.cooldown = 11）
                    addLog(trText(`🌹 ${t.cardName} 立下盟誓：7小回合内受到伤害-1、物伤+1、每次普攻回复1点生命`, `🌹 ${t.cardName} swears the oath: for 7 mini-turns takes -1 damage, deals +1 physical damage, heals 1 HP on each basic attack`));
                    showToast(trText(`🌹 盟誓生效（7小回合）`, `🌹 Oath active (7 mini-turns)`));
                    break;
                }
                case "savageWill": {
                    // 防御性兜底：持续期间不可重复施放（否则每回合刷新持续时间 = 永久霸体）
                    if ((t.savageWillTurns || 0) > 0) { showToast(trText(`🐗 ${t.cardName} 的野蛮意志仍在生效中`, `🐗 ${t.cardName}'s Savage Will is still active`)); break; }
                    t.savageWillTurns = 4;
                    // 净化自身所有负面控制/效果，并恢复本回合行动能力（此前被眩晕封锁的移动/攻击）
                    const savageCleansed = [];
                    if (t.stun > 0) { t.stun = 0; t.stunnedBy = null; savageCleansed.push('眩晕'); }
                    if (t.shaLinBindTurn > 0) { t.shaLinBindTurn = 0; t.shaLinBindRow = -1; t.shaLinBindCol = -1; savageCleansed.push('定身'); }
                    if (t.silenced > 0) { t.silenced = 0; savageCleansed.push('沉默'); }
                    if (t.eagleEyeTurns > 0) { t.eagleEyeTurns = 0; t.eagleEyeTargets = []; savageCleansed.push('致盲'); }
                    if (t.weakenedTurns > 0) { t.weakenedTurns = 0; savageCleansed.push('弱化'); }
                    if (t.noHeal) { t.noHeal = false; savageCleansed.push('禁疗'); }
                    // 不死鸟：野蛮意志净化解除禁疗后立即补一次浴火重生（每回合限一次）
                    if (savageCleansed.indexOf('禁疗') >= 0 && typeof phoenixHealOnCleanse === 'function') phoenixHealOnCleanse(t);
                    if (t.magicArrowMarkerId != null) {
                        t.dmgValue += (t.magicArrowDebuff || 0);
                        const mmarker = gameState.units.find(x => x.id === t.magicArrowMarkerId);
                        if (mmarker) { mmarker.dmgValue -= (mmarker.magicArrowBuff || 0); mmarker.magicArrowBuff = 0; if (mmarker.magicArrowTargetId === t.id) mmarker.magicArrowTargetId = null; }
                        t.magicArrowMarkerId = null; t.magicArrowDebuff = 0;
                        savageCleansed.push('魔矢');
                    }
                    if (t.moved === true && (t.attacksLeftThisTurn || 0) === 0) {
                        t.moved = false;
                        t.attacksLeftThisTurn = 1 + (t.extraAttacks || 0);
                    }
                    if (savageCleansed.length > 0) addLog(trText('🐗 ' + t.cardName + ' 野蛮意志净化了自身：' + savageCleansed.join('、'), '🐗 ' + t.cardName + ' Savage Will cleansed: ' + savageCleansed.join(', ')));
                    t.savageShieldGained = 0;
                    t.skillCooldown = 0;   // 冷却从「持续结束」才开始计时（到期时置 10）
                    addLog(trText(`🐗 ${t.cardName} 野蛮意志：获得霸体（4小回合），攻击伤害的100%转化为护盾（上限2点）`, `🐗 ${t.cardName} Savage Will: super armor (4 mini-turns), 100% of attack damage converts into shield (cap 2)`));
                    showToast(trText(`🐗 野蛮意志！霸体 + 伤害转护盾`, `🐗 Savage Will! super armor + damage to shield`));
                    break;
                }
                case "spartanBash": {
                    // ① 自身 +2 护盾：作为「独立外来护盾来源」→ 重复释放只刷新为 2（不叠加），且与自带/其它外来护盾叠加
                    if (!t.externalShieldSources) t.externalShieldSources = {};
                    t.externalShieldSources['spartanBash_' + t.id] = 2;
                    recalcShieldValue(t);
                    addLog(trText(`🛡️ ${t.cardName} 盾击：获得2点护盾（当前护盾${t.shieldValue}）`, `🛡️ ${t.cardName} Shield Bash: gains 2 shield (now ${t.shieldValue})`));
                    showFloatText(t.row, t.col, '+2盾', 'shield');
                    // ② 所在格 + 正前方一格：所有敌人 1 法伤 + 眩晕 2 小回合
                    const spFwd = getForwardDelta(t.side);
                    const spBounds = [[t.row, t.col], [t.row + spFwd, t.col]];
                    const spSrc = { cardName: t.cardName, side: t.side, dmgType: '🔮', id: t.id, fromSkill: true, row: t.row, col: t.col };
                    for (const [sr, sc] of spBounds) {
                        if (sr < 0 || sr > 4) continue;
                        const spTargets = gameState.units.filter(u => u.side !== t.side && u.life > 0 && !u.isMirror && u.row === sr && u.col === sc);
                        for (const e of spTargets) {
                            await applyDamageWithSource(e, 1, spSrc, false, '🔮');
                            if (!gameState.units.some(u => u.id === e.id) || e.life <= 0) continue;
                            if (isControlImmune(e, { type: 'stun', turns: 2 })) continue;
                            e.stun = Math.max(e.stun || 0, 2);
                            e.stunnedBy = t.id;
                            addLog(trText(`💫 ${e.cardName} 被盾击眩晕2小回合`, `💫 ${e.cardName} stunned 2 mini-turns by Shield Bash`));
                            // 助攻埋点（类型3·控制）
                            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', t, e);
                        }
                    }
                    showToast(trText(`🛡️ 盾击！+2护盾，范围眩晕`, `🛡️ Shield Bash! +2 shield, area stun`));
                    break;
                }
                case "timeReverse": {
                    // 时之纱·光阴逆流：清零该友方全部主动技能冷却；减少量×2 成为时之纱本次技能冷却
                    if (!t || t.life <= 0 || t.side !== caster.side) break;
                    if (isActiveSkillDuration(t)) {
                        // 持续中的技能：skillCooldown 被冻结为 0，结束后会强制进入冷却；此时刷新无收益，直接拒绝
                        addLog(trText(`⏳ ${t.cardName} 的主动技能正在持续中，无法刷新冷却`, `⏳ ${t.cardName}'s active skill is persisting, cannot refresh cooldown`));
                        showToast(trText(`⏳ ${t.cardName} 技能持续中，无法刷新`, `⏳ ${t.cardName} skill persisting, cannot refresh`));
                        break;
                    }
                    const cleared = clearActiveCooldowns(t);
                    if (cleared.total <= 0) {
                        addLog(trText(`⏳ ${t.cardName} 没有主动技能冷却可清零`, `⏳ ${t.cardName} has no active skill cooldown to clear`));
                        break;
                    }
                    const timeVeilCd = cleared.total * 2;
                    caster.skillCooldown = timeVeilCd;
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, t);
                    addLog(trText(`⏳ ${caster.cardName}·光阴逆流：${t.cardName} 的主动技能冷却清零（减少 ${cleared.total} 小回合：${cleared.parts.join('、')}）；${caster.cardName} 进入 ${timeVeilCd} 小回合冷却`, `⏳ ${caster.cardName} Time Reverse: ${t.cardName}'s active skill cooldowns cleared (${cleared.total} mini-turns: ${cleared.parts.join(', ')}); ${caster.cardName} enters ${timeVeilCd} mini-turn cooldown`));
                    showToast(trText(`⏳ ${t.cardName} 冷却清零！${caster.cardName} 冷却 ${timeVeilCd} 小回合`, `⏳ ${t.cardName} cooldowns cleared! ${caster.cardName} cooldown ${timeVeilCd} mini-turns`));
                    break;
                }
                case "debuff": {
                    if (isControlImmune(t, effect)) break;
                    t[effect.debuff] = effect.turns;
                    // 字段名 → 中文/英文显示名（避免日志直接输出 eagleEyeTurns 等字段名）
                    const DEBUFF_LABELS = { weakenedTurns: ["弱化", "weakened"], eagleEyeTurns: ["致盲", "blinded"] };
                    const lbl = DEBUFF_LABELS[effect.debuff] || [effect.debuff, effect.debuff];
                    addLog(trText(`${t.cardName} 被施加${lbl[0]}`, `${t.cardName} is afflicted with ${lbl[1]}`));
                    // 助攻埋点（类型3·控制）：弱化/致盲等 debuff 实际生效后记录
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    break;
                }
                case "reduceCooldown": {
                    t.skillCooldown = Math.max(0, (t.skillCooldown || 0) - effect.value);
                    break;
                }
                case "pushBack": {
                    if (isDisplacementImmune(t, caster)) break;
                    const moveDir = caster.side === SIDE_PLAYER0 ? -1 : 1;
                    const newRow = t.row + moveDir * effect.value;
                    if (newRow < 0 || newRow > 4) {
                        t.row = t.side === SIDE_PLAYER0 ? 4 : 0;
                        addLog(trText(`${t.cardName} 被击退到城池！`, `${t.cardName} was knocked back to castle!`));
                    } else {
                        t.row = newRow;
                    }
                    moveCarrierWithDisplaced(t);  // 被驮友方位移→带飞马座同移
                    syncCarriedToPegasus(t);  // 若被位移的是飞马座→被驮友方跟随
                    applyShaLinCellBinding(t);
                    if (t.side !== caster.side && typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    break;
                }
                case "pullForward": {
                    if (isDisplacementImmune(t, caster)) break;
                    const moveDir = caster.side === SIDE_PLAYER0 ? 1 : -1;
                    const newRow = t.row + moveDir * effect.value;
                    if (newRow < 0 || newRow > 4) { showToast(trText(`不能拉出棋盘边界`, `cannot pull out board bounds`)); break; }
                    const isForbiddenCastle = (caster.side === SIDE_PLAYER0 && newRow === 4) || (caster.side === SIDE_PLAYER1 && newRow === 0);
                    if (isForbiddenCastle) { showToast(trText(`不能将敌人拉入己方城池`, `cannot enemy pull into your castle`)); break; }
                    // v16.31 修复：与 canPullForward 同口径——可重合的己方单位（白羊座等）不阻挡拉入
                    // v16.44：把被拉拽方 t 传入——target 本身可重合（双鱼座）时普通敌方格也不阻挡
                    if (hasBlockingAllyAt(newRow, t.col, caster.side, null, t)) { showToast(trText(`目标格子有己方单位，无法拉拽`, `target tile has your unit, cannot pull`)); break; }
                    if (!canAddUnit(newRow, t.col, t.side)) { showToast(trText(`目标格该方已满，无法拉拽`, `target tile is full for that side, cannot pull`)); break; }
                    const oldRow = t.row;
                    t.row = newRow;
                    addLog(trText(`${caster.cardName} 将 ${t.cardName} 从 ${ROW_NAMES[oldRow]} 拉到 ${ROW_NAMES[newRow]}！`, `${caster.cardName} ${t.cardName} from ${ROW_NAMES[oldRow]} pull to ${ROW_NAMES[newRow]} !`));
                    showToast(trText(`🧜‍♀️ ${caster.cardName} 拉拽 ${t.cardName}`, `🧜‍♀️ ${caster.cardName} pull ${t.cardName}`));
                    moveCarrierWithDisplaced(t);  // 被驮友方位移→带飞马座同移
                    syncCarriedToPegasus(t);  // 若被位移的是飞马座→被驮友方跟随
                    applyShaLinCellBinding(t);
                    await triggerMinesAt(newRow, t.col, t);  // 拉入雷格触发地雷
                    await triggerAriesTrample(newRow, t.col);  // 拉入白羊座所在格→踩踏（显式触发，不依赖链尾扫描）
                    if (t.side !== caster.side && typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    break;
                }
                case "pullToCaster": {
                    if (isDisplacementImmune(t, caster)) break;
                    const forward = getForwardDelta(caster.side);
                    const attractRow = caster.row + forward;
                    const attractCol = caster.col;
                    if (attractRow < 0 || attractRow > 4) { showToast(trText(`吸引目标超出棋盘`, `attract target out of board`)); break; }
                    // v16.55：落点若有「不能与敌方重合」的友方单位，普通敌方不能被拉进去；
                    // 但被吸引的敌方自身可与友方重合（双鱼座/镜中人/被驮等）时，仍允许进入。
                    const canOverlapFriend = (typeof canUnitOverlapEnemy === 'function') && canUnitOverlapEnemy(t);
                    if (!canOverlapFriend && hasBlockingAllyAt(attractRow, attractCol, caster.side, null, t)) {
                        addLog(trText(`🎃 ${t.cardName} 无法被吸引：目标格有无法与敌方重合的友方单位`, `🎃 ${t.cardName} cannot be attracted: target tile has an ally that cannot overlap enemies`));
                        showToast(trText(`🎃 目标格有友方阻挡，${t.cardName} 无法被吸引`, `🎃 target tile blocked by ally, ${t.cardName} cannot be attracted`));
                        break;
                    }
                    t.row = attractRow;
                    t.col = attractCol;
                    t.moved = true;
                    addLog(trText(`  ${t.cardName} 被吸引至 (${ROW_NAMES[attractRow]},${COLS[attractCol]})`, `${t.cardName} was pulled to ( ${ROW_NAMES[attractRow]} , ${COLS[attractCol]} )`));
                    moveCarrierWithDisplaced(t);  // 被驮友方位移→带飞马座同移
                    syncCarriedToPegasus(t);  // 若被位移的是飞马座→被驮友方跟随
                    applyShaLinCellBinding(t);
                    await triggerMinesAt(t.row, t.col, t);  // 被拉入雷格触发地雷
                    await triggerAriesTrample(t.row, t.col);  // 被吸引到白羊座所在格→踩踏（显式触发）
                    if (t.side !== caster.side && typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    break;
                }
                case "moveToGrid": {
                    // 白羊座：任何来源都不能位移——走取消技能流程，不进入冷却（保留 v11.0 的「技能可重选」）
                    if (t.cardName === "白羊座") { showToast(trText(`🐏 白羊座不能被位移`, `🐏 Aries cannot be displaced`)); throw SKILL_CANCELLED; }
                    if (isDisplacementImmune(t, caster)) break;
                    const gridRow = gameState.declarativeGridRow;
                    const gridCol = gameState.declarativeGridCol;
                    // v16.31：可重合敌方（掠影/白羊座/飞马座等）不阻挡；若被拉动的友方本身可重合，普通敌方也不阻挡
                    //        （与 tryMoveUnit / canPullForward 同一口径）
                    if (hasBlockingEnemyAt(gridRow, gridCol, caster.side, t)) { showToast(trText(`目标格有敌方单位，无法拉动`, `target tile has enemy unit, cannot pull`)); break; }
                    if (!canAddUnit(gridRow, gridCol, t.side)) { showToast(trText(`目标格己方已满，无法拉动`, `target tile your is full, cannot pull`)); break; }
                    const oldRow = t.row, oldCol = t.col;
                    t.row = gridRow;
                    t.col = gridCol;
                    addLog(trText(`🤠 ${caster.cardName} 将 ${t.cardName} 从 (${ROW_NAMES[oldRow]},${COLS[oldCol]}) 拉至 (${ROW_NAMES[gridRow]},${COLS[gridCol]})`, `🤠 ${caster.cardName} ${t.cardName} from ( ${ROW_NAMES[oldRow]} , ${COLS[oldCol]} ) pulls to ( ${ROW_NAMES[gridRow]} , ${COLS[gridCol]} )`));
                    showToast(trText(`🤠 拉动 ${t.cardName}`, `🤠 pull ${t.cardName}`));
                    t.displacedByAllySkillThisTurn = true;
                    moveCarrierWithDisplaced(t);  // 被驮友方位移→带飞马座同移
                    syncCarriedToPegasus(t);  // 若被位移的是飞马座→被驮友方跟随
                    applyShaLinCellBinding(t);
                    await triggerMinesAt(gridRow, gridCol, t);  // 被拉入雷格触发地雷
                    await triggerAriesTrample(gridRow, gridCol);  // 拉入白羊座所在格→踩踏（显式触发）
                    // 牛仔拉人：友方被位移记为增益（5小回合内击杀可算助攻）；敌方则按控制
                    if (typeof recordAssistEvent === 'function') {
                        if (t.side === caster.side) recordAssistEvent('buff', caster, t);
                        else recordAssistEvent('control', caster, t);
                    }
                    break;
                }
                case "swapPositions": {
                    const first = ctx && ctx.firstTarget;
                    if (!first || !t) break;
                    // 白羊座：任何来源都不能位移（换位也属于位移）——走取消技能流程，不进入冷却
                    if (first.cardName === "白羊座" || t.cardName === "白羊座") { showToast(trText(`🐏 白羊座不能被位移`, `🐏 Aries cannot be displaced`)); throw SKILL_CANCELLED; }
                    if (isDisplacementImmune(first, caster)) { showToast(trText(`${first.cardName} 无法位移！`, `${first.cardName} cannot displace!`)); break; }
                    if (isDisplacementImmune(t, caster)) { showToast(trText(`${t.cardName} 无法位移！`, `${t.cardName} cannot displace!`)); break; }
                    const fr = first.row, fc = first.col, tr = t.row, tc = t.col;
                    first.row = tr; first.col = tc;
                    t.row = fr; t.col = fc;
                    moveCarrierWithDisplaced(first);  // 换位：被驮友方带飞马座同移
                    syncCarriedToPegasus(first);
                    moveCarrierWithDisplaced(t);
                    syncCarriedToPegasus(t);
                    addLog(trText(`🎤 ${caster.cardName} 将 ${first.cardName} 与 ${t.cardName} 的位置互换`, `🎤 ${caster.cardName} ${first.cardName} with ${t.cardName} of position swap`));
                    showToast(trText(`🎤 交换位置`, `🎤 swap positions`));
                    first.displacedByAllySkillThisTurn = true;
                    t.displacedByAllySkillThisTurn = true;
                    applyShaLinCellBinding(first);
                    applyShaLinCellBinding(t);
                    await triggerMinesAt(first.row, first.col, first);  // 换位进入雷格触发地雷
                    await triggerMinesAt(t.row, t.col, t);
                    // 换位后可能形成新的「白羊座 × 敌方」重合：显式触发（已按重合段去重，重复调用安全）
                    await triggerAriesTrample(first.row, first.col);
                    await triggerAriesTrample(t.row, t.col);
                    // 歌女换位：友方被位移记为增益（5小回合内击杀可算助攻）；敌方则按控制
                    if (typeof recordAssistEvent === 'function') {
                        if (first.side === caster.side) recordAssistEvent('buff', caster, first);
                        else recordAssistEvent('control', caster, first);
                        if (t.side === caster.side) recordAssistEvent('buff', caster, t);
                        else recordAssistEvent('control', caster, t);
                    }
                    break;
                }
                case "bladeDemonStrike": {
                    const gridRow = gameState.declarativeGridRow;
                    const gridCol = gameState.declarativeGridCol;
                    if (gridRow === null || gridRow === undefined || gridCol === null || gridCol === undefined) { showToast(trText(`请选择瞬移落点`, `choose teleport landing`)); break; }
                    const dist = Math.abs(gridRow - caster.row) + Math.abs(gridCol - caster.col);
                    if (dist > 2) { showToast(trText(`只能瞬移至曼哈顿距离≤2格的落点`, `can only teleport within Manhattan distance 2`)); break; }
                    const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
                    if (gridRow === enemyCastleRow) { showToast(trText(`不能瞬移到敌方城池行`, `cannot teleport to enemy castle row`)); break; }
                    if (!canAddUnit(gridRow, gridCol, caster.side, caster)) { showToast(trText(`目标格己方已满，无法瞬移`, `target tile your is full, cannot teleport`)); break; }
                    const oldRow = caster.row, oldCol = caster.col;
                    caster.row = gridRow;
                    caster.col = gridCol;
                    if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(caster);
                    if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(caster);
                    // 位移进入雷格先触发地雷；若施法者被炸死则不继续结算斩击
                    if (typeof triggerMinesAt === 'function') await triggerMinesAt(gridRow, gridCol, caster);
                    if (!gameState.units.some(u => u.id === caster.id) || caster.life <= 0) {
                        addLog(trText(`🌀 ${caster.cardName} 瞬移进入雷格后被消灭，瞬斩未结算`, `🌀 ${caster.cardName} was eliminated by a mine after teleport, strike not resolved`));
                        break;
                    }
                    if (typeof applyShaLinCellBinding === 'function') applyShaLinCellBinding(caster);
                    const targets = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === gridRow && u.col === gridCol && !u.isMirror && !u.pendingRevive);
                    let hit = 0, stunned = 0;
                    for (const t of [...targets]) {
                        if (!gameState.units.some(u => u.id === t.id) || t.life <= 0) continue;
                        const src = { cardName: caster.cardName, side: caster.side, dmgType: "⚔️", id: caster.id, fromSkill: true };
                        await applyDamageWithSource(t, 1, src, false, "⚔️");
                        hit++;
                        if (!gameState.units.some(u => u.id === t.id) || t.life <= 0) continue;
                        if (typeof isControlImmune === 'function' && isControlImmune(t, "stun")) continue;
                        t.stun = Math.max(t.stun || 0, 2);
                        t.stunnedBy = caster.id;
                        stunned++;
                        addLog(trText(`💫 ${t.cardName} 被刀魔瞬斩眩晕2小回合！`, `💫 ${t.cardName} is stunned 2 mini-turns by Blade Demon!`));
                        // 助攻埋点（类型3·控制）
                        if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, t);
                    }
                    addLog(trText(`🌀 ${caster.cardName} 瞬移至 (${ROW_NAMES[oldRow]},${COLS[oldCol]}) → (${ROW_NAMES[gridRow]},${COLS[gridCol]})，命中 ${hit} 个敌人${stunned > 0 ? `并眩晕 ${stunned} 个` : ''}`, `🌀 ${caster.cardName} teleports to (${ROW_NAMES[oldRow]},${COLS[oldCol]}) → (${ROW_NAMES[gridRow]},${COLS[gridCol]}), hits ${hit} enemies${stunned > 0 ? ` and stuns ${stunned}` : ''}`));
                    // v16.95：使用技能后本回合不能再移动/攻击（技能可在移动/攻击后使用）
                    caster.moved = true;
                    caster.movesLeftThisTurn = 0;
                    caster.attacksLeftThisTurn = 0;
                    addLog(trText(`🌀 ${caster.cardName} 使用瞬斩后本回合不能再移动/攻击`, `🌀 ${caster.cardName} cannot move or attack this turn after the strike`));
                    break;
                }
                case "teleportToGrid": {
                    const gridRow = gameState.declarativeGridRow;
                    const gridCol = gameState.declarativeGridCol;
                    // v16.31：可重合敌方不构成重叠冲突（名单统一为 canUnitOverlapEnemy：掠影/影舞姬/镜中人/机车党/
                    // 游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/被驮友方），护援兵可瞬移进入其格
                    if (hasBlockingEnemyAt(gridRow, gridCol, caster.side, caster)) { showToast(trText(`目标格有敌方单位，无法瞬移`, `target tile has enemy unit, cannot teleport`)); break; }
                    // 护援兵占用友方重叠上限：容量统一走 canAddUnit（含皇后 +1 上限）；传入 caster 排除自身——
                    // 原地使用（自身已在目标格，只加盾不瞬移）仍允许；非原地时目标格最多 cap-1 个其它友方。
                    if (!canAddUnit(gridRow, gridCol, caster.side, caster)) { showToast(trText(`目标格己方已满，无法瞬移`, `target tile your is full, cannot teleport`)); break; }
                    // 仍禁止进入敌方城池行（与其它位移技能规则一致）
                    const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
                    if (gridRow === enemyCastleRow) { showToast(trText(`不能瞬移到敌方城池行`, `cannot teleport to enemy castle row`)); break; }
                    // 消耗移动（护援兵瞬移后本回合不能移动）
                    caster.row = gridRow;
                    caster.col = gridCol;
                    caster.moved = true;
                    caster.movesLeftThisTurn = 0;
                    moveCarrierWithDisplaced(caster);  // 被驮友方自行位移→带飞马座同移
                    syncCarriedToPegasus(caster);
                    await triggerMinesAt(gridRow, gridCol, caster);  // 位移进入雷格触发地雷
                    addLog(trText(`🚛 护援兵瞬移至 (${ROW_NAMES[gridRow]},${COLS[gridCol]})`, `🚛 Shield Support teleport to ( ${ROW_NAMES[gridRow]} , ${COLS[gridCol]} )`));
                    applyShaLinCellBinding(caster);
                    break;
                }
                case "teleportToTarget": {
                    if (caster.shaLinBindTurn > 0) { showToast(trText(`🪞 ${caster.cardName} 被纱琳定身，无法位移！`, `🪞 ${caster.cardName} rooted by Shalin, cannot displace!`)); break; }
                    if (!canAddUnit(t.row, t.col, caster.side)) { showToast(trText(`目标格我方已满，无法位移`, `target tile is full, cannot displace`)); break; }
                    const oldRow = caster.row, oldCol = caster.col;
                    caster.row = t.row;
                    caster.col = t.col;
                    moveCarrierWithDisplaced(caster);  // 被驮友方自行位移→带飞马座同移
                    syncCarriedToPegasus(caster);
                    addLog(trText(`📡 通讯员从 (${ROW_NAMES[oldRow]},${COLS[oldCol]}) 位移至 (${ROW_NAMES[t.row]},${COLS[t.col]})`, `📡 Messenger from ( ${ROW_NAMES[oldRow]} , ${COLS[oldCol]} ) displace to ( ${ROW_NAMES[t.row]} , ${COLS[t.col]} )`));
                    showToast(trText(`📡 通讯员位移至友方`, `📡 Messenger displace to ally`));
                    caster.moved = true;
                    caster.movesLeftThisTurn = 0;
                    applyShaLinCellBinding(caster);
                    await triggerMinesAt(caster.row, caster.col, caster);  // 位移进入雷格触发地雷
                    break;
                }
                case "addShield": {
                    if (!t.externalShieldSources) t.externalShieldSources = {};
                    const sourceId = String(caster.id);
                    const cur = t.externalShieldSources[sourceId] || 0;
                    // 每个来源（每个护援兵）独立上限 = effect.value（护援兵为 2），不同护援兵可各自叠加
                    t.externalShieldSources[sourceId] = Math.min(cur + effect.value, effect.value);
                    recalcShieldValue(t);
                    addLog(trText(`${t.cardName} 获得来自 ${caster.cardName} 的外来护盾（当前总护盾${t.shieldValue}）`, `${t.cardName} gains from ${caster.cardName} of external shield (current total shield ${t.shieldValue} )`));
                    // 助攻埋点（类型1·增益）：护盾实际生效后记录
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, t);
                    break;
                }
                case "setCupidPair": {
                    const first = ctx && ctx.firstTarget;
                    // v16.82：绑定失败一律抛 SKILL_CANCELLED —— 由 finishDeclarativeAbort 回滚 skillUsedThisTurn 并清
                    // 选择状态，绝不让「没绑上」白白消耗一次共生死（useCountField 只在 finishDeclarativeSkill 里 +1）。
                    // 正常情况下这些分支已被 step1/step2.filter 在选择阶段挡住，这里属于最后一道兜底。
                    if (!first || !t) { showToast(trText(`绑定目标已失效，本次不消耗共生死`, `bind target gone, this cast does not consume Cupid Charm`)); throw SKILL_CANCELLED; }
                    // v18.91：双鱼座无法被命中——共生死绑定会令伙伴死亡时直接带走它（partner.life=0 绕过一切免疫），
                    // 任一方为双鱼座即取消（选择阶段 cupidCharmTargetCheck 已拒绝，此处防直调/联机重放）
                    if (isPisces(first) || isPisces(t)) {
                        showToast(trText(`🌊 双鱼座无法被命中，不能作为共生死目标`, `🌊 Pisces cannot be hit, cannot be a linked-fate target`));
                        throw SKILL_CANCELLED;
                    }
                    if (first.id === t.id) { showToast(trText(`两个单位必须不同`, `two unit must different`)); throw SKILL_CANCELLED; }
                    if (first.cupidPair) { showToast(trText(`${first.cardName} 已被爱神绑定`, `${first.cardName} already Cupid bound`)); throw SKILL_CANCELLED; }
                    if (t.cupidPair) { showToast(trText(`${t.cardName} 已被爱神绑定`, `${t.cardName} already Cupid bound`)); throw SKILL_CANCELLED; }
                    first.cupidPair = { partnerId: t.id, partnerSide: t.side };
                    t.cupidPair = { partnerId: first.id, partnerSide: first.side };
                    addLog(trText(`💘 ${first.cardName} 和 ${t.cardName} 被爱神绑定共生死！`, `💘 ${first.cardName} and ${t.cardName} bound by Cupid bound linked fate!`));
                    showToast(trText(`💘 共生死绑定！`, `💘 linked fate bound!`));
                    // 助攻埋点（类型3·控制）：只记录被绑定的敌方单位（绑定友方属于辅助，不计控制）
                    if (typeof recordAssistEvent === 'function') {
                        if (first.side !== caster.side) recordAssistEvent('control', caster, first);
                        if (t.side !== caster.side) recordAssistEvent('control', caster, t);
                    }
                    break;
                }
                case "setShaLinBind": {
                    const gridRow = gameState.declarativeGridRow;
                    const gridCol = gameState.declarativeGridCol;
                    const cellTargets = gameState.units.filter(u => u.row === gridRow && u.col === gridCol && u.side !== caster.side);
                    let bound = 0;
                    for (let ct of cellTargets) {
                        if (isControlImmune(ct, { type: "bind" })) continue;
                        if (ct.carriedBy != null) continue;  // 被飞马座驮起的单位只免疫定身（不免疫眩晕/弱化/致盲）
                        ct.shaLinBindTurn = 4;
                        ct.shaLinBindRow = gridRow;
                        ct.shaLinBindCol = gridCol;
                        bound++;
                        ct.displacedByAllySkillThisTurn = false;
                        // 助攻埋点（类型3·控制）：定身实际生效后记录
                        if (typeof recordAssistEvent === 'function') recordAssistEvent('control', caster, ct);
                    }
                    const existing = gameState.shaLinBoundCells.find(c => c.row === gridRow && c.col === gridCol);
                    if (!existing) {
                        // v16.90：记录施法者，供后续走入定身格的单位补记 control 助攻事件
                        gameState.shaLinBoundCells.push({ row: gridRow, col: gridCol, turnsLeft: 4, side: caster.side, casterId: caster.id, casterName: caster.cardName });
                    } else {
                        existing.turnsLeft = 4;
                        existing.side = caster.side;
                        existing.casterId = caster.id;
                        existing.casterName = caster.cardName;
                    }
                    if (bound === 0) { addLog(trText(`🪞 纱琳对该格下咒，走入的敌人会被定身`, `🪞 Shalin to that tile cursed, walk into of enemy will was rooted`)); showToast(trText(`🪞 该格被下咒！`, `🪞 that tile is cursed!`)); }
                    else { addLog(trText(`🪞 纱琳将 ${bound} 个敌人定身！4小回合内不能位移，受到物伤法伤+1`, `🪞 Shalin ${bound} enemy root! 4 turns cannot displace, takes physical damage magic damage +1`)); showToast(trText(`🪞 定身！`, `🪞 root!`)); }
                    break;
                }
                case "knightKill": {
                    // 色欲者·谄媚：被谄媚的敌方无法通过任何方式（含秒杀）对带邪吻的友方造成任何伤害
                    if (isFlatterBlocked(caster, t)) { addLog(trText(`🎭 ${caster.cardName} 被谄媚，无法对带邪吻的 ${t.cardName} 造成任何伤害（秒杀无效）`, `🎭 ${caster.cardName} is flattered, cannot deal any damage to kiss-marked ${t.cardName} (execute negated)`)); showToast(trText(`🎭 谄媚生效！秒杀无效`, `🎭 Flatter active! execute negated`)); break; }
                    // 双鱼座：无法被秒杀命中（目标过滤已排除，此处兜底直调/联机重放）
                    if (isPisces(t)) {
                        addLog(trText(`🌊 ${t.cardName} 无法被秒杀命中`, `🌊 ${t.cardName} cannot be hit by execute`));
                        showToast(trText(`🌊 无法命中${t.cardName}`, `🌊 cannot hit ${t.cardName}`));
                        break;
                    }
                    if (t.absoluteImmunityTurns > 0) {
                        addLog(trText(`${t.cardName} 处于绝对免疫，免疫秒杀！`, `${t.cardName} is in absolute immunity, immune to execution!`));
                        showToast(trText(`🔒 绝对免疫，秒杀无效`, `🔒 absolute immunity, execute invalid`));
                        break;
                    }
                    // 无敌：免疫死亡，无敌结束后因秒杀死亡
                    if (t.invincibleTurns > 0) {
                        addLog(trText(`${t.cardName} 处于无敌状态，免疫秒杀！无敌结束后将死亡。`, `${t.cardName} is in invincible state, immune to execution! invincible will died.`));
                        showToast(trText(`🍺 ${t.cardName} 无敌免疫秒杀`, `🍺 ${t.cardName} invincible immune to execution`));
                        t.life = 1;
                        rememberInvincibleAttacker(t, caster);  // v16.29：无敌结束延迟死亡归属最后攻击者
                        t.pendingDeath = true;
                        break;
                    }
                    // 绫罗：致命伤免疫并自动回绫罗
                    if (tryRiluoLethalEscape(t)) break;
                    // 枷锁猎手：自带护盾未被击破时受到秒杀，先破盾触发绝对免疫
                    if (t.cardName === "枷锁猎手" && (t.nativeShieldValue || 0) > 0) {
                        addLog(trText(`${t.cardName} 自带护盾被秒杀击碎！触发绝对免疫！`, `${t.cardName} innate shield shattered by execution! triggers absolute immunity!`));
                        t.nativeShieldValue = 0;
                        recalcShieldValue(t);
                        triggerChainedHunterImmunity(t);
                        showToast(trText(`🔓 ${t.cardName} 护盾破碎，绝对免疫！`, `🔓 ${t.cardName} shield breaks, absolute immunity!`));
                        break;
                    }
                    showToast(trText(`⚔️ 骑士秒杀！`, `⚔️ Knight execute!`));
                    // 麻木者被动：秒杀只掉1血
                    if (t.cardName === "麻木者") {
                        t.life = Math.max(0, t.life - 1);
                        addLog(trText(`${t.cardName} 被秒杀，但被动使其只减少1点生命！`, `${t.cardName} was executed, but its passive reduces the loss to only 1 HP!`));
                        showToast(trText(`💙 ${t.cardName} 只掉1血`, `💙 ${t.cardName} only loses 1 HP`));
                        if (t.life <= 0) { lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id }; await removeUnit(t.id, t.row, t.col, t.side); }
                    } else {
                        addLog(trText(`${caster.cardName} 使用技能秒杀 ${t.cardName}！`, `${caster.cardName} uses skill execute ${t.cardName} !`));
                        lastDamageDealer = { name: caster.cardName, side: caster.side, id: caster.id };
                        t.life = 0;
                        await removeUnit(t.id, t.row, t.col, t.side);
                    }
                    break;
                }
                case "sacrifice": {
                    // 对多选目标的献祭效果：每个目标受到1真伤，施法者获得加成
                    let damageDealt = 0;
                    const selectedIds = gameState.declarativeSelected || [];
                    for (let id of selectedIds) {
                        const target = gameState.units.find(u => u.id === id);
                        if (target && target.side === caster.side) {
                            await applyUnblockableDamage(target, 1);
                            damageDealt++;
                        }
                    }
                    caster[effect.buff] = (caster[effect.buff] || 0) + damageDealt;
                    addLog(trText(`${caster.cardName} 献祭了 ${damageDealt} 个友方单位，下次攻击伤害 +${damageDealt}！`, `${caster.cardName} sacrifice ${damageDealt} ally unit, next attack damage + ${damageDealt} !`));
                    showToast(trText(`💪 超雄祭献 ${damageDealt} 友方，下次攻击+${damageDealt}`, `💪 Chad sacrifice ${damageDealt} ally, below time attack + ${damageDealt}`));
                    break;
                }
                case "witchProtect": {
                    const reduce = gameState.declarativeWitchReduce || 1;
                    const selectedIds = gameState.declarativeSelected || [];
                    let count = 0;
                    for (let id of selectedIds) {
                        const target = gameState.units.find(u => u.id === id);
                        if (target && target.side === caster.side) {
                            target.witchProtectReduce = reduce;
                            target.witchProtectorId = caster.id;
                            count++;
                            if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', caster, target);
                        }
                    }
                    addLog(trText(`🔮 魔女庇护了 ${count} 个友方，本回合受法伤-${reduce}`, `🔮 Witch shielded ${count} allies, this turn takes magic damage - ${reduce}`));
                    showToast(trText(`🔮 庇护${count}人！`, `🔮 shelter ${count} !`));
                    break;
                }
            }
        }
    }

    // ========== 反噬机制（强欲者） ==========
    // 反噬为纯计数标记；达到2层时立即「驱逐下场」（不产生击杀归属；v11.56 起正常回卡池）
    // 反噬被移除时置 _stallRemoved 供击杀归属判别（battle-death）；v16.23 起按用户口径正常发放赏金（battle-bounty）
    // v16.16：反噬驱逐直接走「爆牌」路径 popUnit（主动移除），不经过 removeUnit——
    //         因此不触发复活甲/猫九命/城池复活/凤凰涅槃/色欲者转化，也不触发亡语、鼠疫、共生死。
    // 反噬持续回合：7小回合 ≈ 到下下下个我方回合结束（技能1叠加与技能2转移均以此为准）
    const STALL_DURATION_TURNS = (typeof MECH !== 'undefined' && MECH.STALL_DURATION_TURNS) ? MECH.STALL_DURATION_TURNS : 7;  // 引用 game-constants 集中数值
    async function removeUnitByStall(unit) {
        if (!unit || unit.life <= 0) return;
        addLog(trText(`⏸️ ${unit.cardName} 反噬达到2层，直接下场！`, `⏸️ ${unit.cardName} reached 2 backlash stacks, leaves the field!`));
        showToast(trText(`⏸️ ${unit.cardName} 反噬下场`, `⏸️ ${unit.cardName} leaves due to backlash`));
        unit._stallRemoved = true;
        unit.life = 0;
        await popUnit(unit.id, '反噬');  // 爆牌路径：直接移除，不触发死亡/复活/亡语/鼠疫
        renderUI();
    }
    // 叠加反噬：叠加重置持续回合；达2层则驱逐下场。返回是否已被移除
    async function grantStall(unit, turns) {
        if (!unit) return false;
        unit.stallStacks = (unit.stallStacks || 0) + 1;
        unit.stallTurns = turns;
        addLog(trText(`⏸️ ${unit.cardName} 叠加反噬，当前 ${unit.stallStacks} 层`, `⏸️ ${unit.cardName} gains a backlash stack, now ${unit.stallStacks}`));
        if (unit.stallStacks >= 2) {
            await removeUnitByStall(unit);
            return true;
        }
        return false;
    }
    // 转移后检查（已达2层则驱逐下场）。返回是否已被移除
    async function checkStallRemoval(unit) {
        if (!unit) return false;
        if (unit.stallStacks >= 2) {
            await removeUnitByStall(unit);
            return true;
        }
        return false;
    }

    // 按顺序执行所有效果（单目标）
    async function resolveSkillEffects(caster, def, target, ctx) {
        networkSkillBusy++;
        try {
            let actualTarget = target;
            if (target && def.targetType === "enemy") {
                actualTarget = enforceSkillTarget(caster, target);
            }
            for (const effect of def.effects) {
                await applyEffect(caster, effect, actualTarget, ctx);
            }
            await scanMinesTrigger();  // 效果链结束后统一检查雷格（覆盖突刺等位移路径）
            await scanAriesTrample();  // 效果链结束后检查白羊座重合踩踏（覆盖位移技能重合）
            syncCarriedBindings();  // 双向位置绑定兜底：被驮友方位移后飞马座保持重合
        } finally {
            networkSkillBusy--;
        }
    }

    // 按顺序执行所有效果（多目标）
    async function resolveSkillEffectsMulti(caster, def) {
        networkSkillBusy++;
        try {
            const selectedIds = gameState.declarativeSelected || [];
            for (const effect of def.effects) {
                // target: "self" 的效果只对施法者执行一次
                if (effect.target === "self") {
                    await applyEffect(caster, effect, caster, null);
                } else if (effect.type === "sacrifice" || effect.type === "witchProtect") {
                    // 对于多目标效果（sacrifice, witchProtect），只执行一次
                    await applyEffect(caster, effect, null, null);
                } else {
                    // 对每个选中目标执行效果
                    for (const id of selectedIds) {
                        const target = gameState.units.find(u => u.id === id);
                        if (target) {
                            await applyEffect(caster, effect, target, null);
                        }
                    }
                }
            }
            await scanMinesTrigger();  // 效果链结束后统一检查雷格
            await scanAriesTrample();  // 效果链结束后检查白羊座重合踩踏
            syncCarriedBindings();  // 双向位置绑定兜底
        } finally {
            networkSkillBusy--;
        }
    }

    // 按顺序执行所有效果（格子）
    async function resolveSkillEffectsGrid(caster, def) {
        networkSkillBusy++;
        try {
            for (const effect of def.effects) {
                await applyEffect(caster, effect, null, null);
            }
            await scanMinesTrigger();  // 效果链结束后统一检查雷格
            await scanAriesTrample();  // 效果链结束后检查白羊座重合踩踏
            syncCarriedBindings();  // 双向位置绑定兜底
        } finally {
            networkSkillBusy--;
        }
    }

    // v17.50：声明式技能「本回合已用」标记的统一落点。
    // 顺序陷阱：startDeclarativeSkill 先置 true → 技能伤害造成击杀时 battle-engine 置 false 并写 _skillKillRefresh
    // → 收尾若无脑再置 true，游击兵的击杀刷新就被吞掉（实战表现「击杀后技能还是灰的」）。
    function applyDeclarativeSkillLock(unit, def) {
        if (!def || def.isAttackSubstitute || def.noGlobalSkillLock) return;
        if (unit._skillKillRefresh) {
            unit._skillKillRefresh = false;
            unit.skillUsedThisTurn = false;
            return;
        }
        unit.skillUsedThisTurn = true;
    }

    // 声明式技能收尾：设置冷却/一次性标志，清理状态
    function finishDeclarativeSkill(caster, def) {
        // v16.49：技能完成 → 使用次数 +1（取消/无效化/前置失败不会走到这里）
        recordSkillUse(caster);
        // cooldownSetByEffect：冷却由效果自行写入（如时之纱·光阴逆流按目标减少量×2），不再用 def.cooldown 覆盖
        if (def.cooldown > 0 && !def.cooldownSetByEffect) caster[def.cooldownField || 'skillCooldown'] = def.cooldown;
        if (def.oneTime) caster[def.oneTime] = true;
        if (def.useCountField) caster[def.useCountField] = (caster[def.useCountField] || 0) + 1;
        if (def.chargeField) caster[def.chargeField] = Math.max(0, (caster[def.chargeField] || 0) - 1);
        applyDeclarativeSkillLock(caster, def);
        clearSkillTarget();
        recheckAllWeaponSmithBuffs();
        // 影舞姬被动滑步：使用主动技能后进入滑步选择
        if (caster.cardName === "影舞姬" && caster.life > 0) {
            gameState.awaitingGlide = true;
            gameState.glideUnitId = caster.id;
            showToast(trText(`💃 可自由滑步1格`, `💃 can freely glide 1 tiles`));
        }
        renderUI();
    }

    // 确认多选技能
    async function confirmDeclarativeMulti() {
        const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
        if (!caster) { clearSkillTarget(); renderUI(); return; }
        const def = SKILL_DEFS[gameState.declarativeSkillName];
        if (!def) { clearSkillTarget(); renderUI(); return; }
        // 检查是否需要至少选一个（sacrifice/witchProtect/号角兵等 maxSelect>0 的群体技能均不可空放）
        const selectedIds = gameState.declarativeSelected || [];
        if (selectedIds.length === 0 && (def.effects.some(e => e.type === "sacrifice" || e.type === "witchProtect") || (def.maxSelect > 0))) {
            showToast(trText(`请至少选择一个目标`, `please at least select one target`));
            return;
        }
        // 显眼包嘲讽（多选敌方技能）：敌方场上存在本技能可锁定的显眼包时，所选敌方目标中必须至少包含一个显眼包
        // （单目标敌方技能由 enforceSkillTarget 强制锁定显眼包；多选技能放宽为「所选目标中包含显眼包即可」）
        if (def.targetType === "enemy") {
            const range = def.range || 0;
            const selectedHasTaunter = selectedIds.some(id => {
                const u = gameState.units.find(x => x.id === id);
                return u && u.cardName === "显眼包";
            });
            if (!selectedHasTaunter) {
                // 可锁定的显眼包：敌方、存活、且在技能范围内（绝对免疫不阻止被选择——免疫只免疫伤害/秒杀/控制/位移，
                // 显眼包嘲讽对绝对免疫目标仍强制包含；与 getSkillTargetableUnits 的敌方目标合法性一致；
                // 当前唯一多选敌方技能因果狙击无 targetFilter；若未来新增带 targetFilter 的多选敌方技能，需在此同步校验）
                const legalTaunters = gameState.units.filter(u =>
                    u.side !== caster.side && u.cardName === "显眼包" && u.life > 0 &&
                    (range <= 0 || (Math.abs(u.row - caster.row) <= range && Math.abs(u.col - caster.col) <= range))
                );
                if (legalTaunters.length > 0) {
                    showToast(trText(`🎭 显眼包嘲讽：所选敌方目标中必须包含显眼包`, `🎭 Taunt: at least one Showboat must be among selected targets`));
                    return;
                }
            }
        }
        try {
            await resolveSkillEffectsMulti(caster, def);
            if (!gameState.units.includes(caster)) return; // 游戏已重置
            finishDeclarativeSkill(caster, def);
        } catch(e) {
            // v16.42：取消（SKILL_CANCELLED）不打印错误；两种路径都回滚 skillUsedThisTurn，保证可重选
            if (e !== SKILL_CANCELLED) console.error('declarative multi skill error:', e);
            caster.skillUsedThisTurn = false;  // 异常/取消路径重置技能标记（与 SKILL_CANCELLED 一致）
            clearSkillTarget();
            renderUI();
        }
    }

    // 启动声明式技能（async：等待 preSelect 弹窗与立即执行分支完成，保证联机主机/AI 在技能完成前不推送快照、不继续行动）
    async function startDeclarativeSkill(unit, skillName) {
        const def = SKILL_DEFS[skillName];
        if (!def || !def.effects) return false;
        // v16.49：每次新技能尝试重置「本段已计数」，取消/无效化不会留下计数
        unit._skillStatCounted = false;
        // v17.50：上一段（如普攻击杀）留下的刷新标记只服务于那一次技能，这里先清掉
        unit._skillKillRefresh = false;

        applyDeclarativeSkillLock(unit, def);

        // 如有 preSelect（弹窗选择），先执行
        if (def.preSelect) {
            try {
                const result = await def.preSelect(unit);
                if (!result) {
                    unit.skillUsedThisTurn = false;
                    renderUI();
                    return true;
                }
                if (result === 'consumed') {
                    // 空放：preSelect 内已消耗攻击次数/冷却/滑步，标记已使用，直接返回
                    recordSkillUse(unit);  // v16.49：空放同样消耗了资源，算一次技能使用
                    renderUI();
                    return true;
                }
                return await _startDeclarativePhase2(unit, skillName);
            } catch(e) {
                console.error('preSelect error:', e);
                unit.skillUsedThisTurn = false;
                renderUI();
                return true;
            }
        }

        return await _startDeclarativePhase2(unit, skillName);
    }

    // 声明式技能第二阶段：根据 selectMode 决定执行方式
    async function _startDeclarativePhase2(unit, skillName) {
        const def = SKILL_DEFS[skillName];
        const mode = def.selectMode || "single";

        // 无需选择目标，立即执行（但 multi 模式即使是 self 也要进入选择流程）
        if ((def.targetType === "self" || def.targetType === "none") && def.selectMode !== "multi") {
            if (def.confirmButton) {
                // 需要确认按钮的自身技能
                gameState.awaitingSkillTarget = true;
                gameState.skillCasterId = unit.id;
                gameState.skillType = "declarative";
                gameState.declarativeSkillName = skillName;
                gameState.declarativeSelectMode = "confirm";
                renderUI();
                return true;
            }
            // 立即执行（await：技能效果完成后再返回，避免主机在技能完成前推送中间态快照）
            try {
                await resolveSkillEffects(unit, def, null, null);
                if (!gameState.units.includes(unit)) return true; // 游戏已重置
                finishDeclarativeSkill(unit, def);
            } catch (e) {
                if (e === SKILL_CANCELLED) {
                    unit.skillUsedThisTurn = false;
                    renderUI();
                } else {
                    console.error('declarative self skill error:', e);
                    clearSkillTarget();
                    renderUI();
                }
            }
            return true;
        }

        // 格子选择模式
        if (mode === "grid" || def.targetType === "grid") {
            gameState.awaitingSkillTarget = true;
            gameState.skillCasterId = unit.id;
            gameState.skillType = "declarative";
            gameState.declarativeSkillName = skillName;
            gameState.declarativeSelectMode = "grid";
            gameState.declarativeGridFilter = def.gridFilter || "any";
            showLocalToast(trText(`请点击棋盘上一个格子`, `please click board on one tile`));
            renderUI();
            return true;
        }

        // 多选模式
        if (mode === "multi") {
            gameState.awaitingSkillTarget = true;
            gameState.skillCasterId = unit.id;
            gameState.skillType = "declarative";
            gameState.declarativeSkillName = skillName;
            gameState.declarativeSelectMode = "multi";
            gameState.declarativeSelected = [];
            if (def.maxSelect) gameState.declarativeMaxSelect = def.maxSelect;
            gameState.declarativeRange = def.range || 0;
            gameState.declarativeToggle = def.toggle || false;
            gameState.declarativeConfirmButton = def.confirmButton || false;
            const targetText = def.targetType === "enemy" ? "敌方" : "友方";
            if (def.confirmButton) {
                showLocalToast(trText(`请选择${targetText}单位（可多选），完成后点击确认按钮`, `please choose ${targetText} unit (can more pick), complete after click confirm button`));
            } else {
                showLocalToast(trText(`请依次点击${def.maxSelect}个${targetText}单位`, `please in order click ${def.maxSelect} ${targetText} unit`));
            }
            renderUI();
            return true;
        }

        // 两步选择模式
        if (mode === "twoStep") {
            gameState.awaitingSkillTarget = true;
            gameState.skillCasterId = unit.id;
            gameState.skillType = "declarative";
            gameState.declarativeSkillName = skillName;
            gameState.declarativeSelectMode = "twoStep";
            gameState.declarativeStep = 1;
            gameState.declarativeFirstTarget = null;
            const step1Type = def.step1?.type || "friendly";
            const step1Text = step1Type === "enemy" ? "敌方" : step1Type === "any" ? "" : "友方";
            showLocalToast(trText(`请点击第一个${step1Text}单位`, `please click one ${step1Text} unit`));
            renderUI();
            return true;
        }

        // 单选模式（默认）
        gameState.awaitingSkillTarget = true;
        gameState.skillCasterId = unit.id;
        gameState.skillType = "declarative";
        gameState.declarativeSkillName = skillName;
        gameState.declarativeSelectMode = "single";
        const targetTypeText = def.targetType === "enemy" ? "敌方" : def.targetType === "friendly" ? "友方" : def.targetType === "any" ? "" : "友方";
        showLocalToast(trText(`请点击一个${targetTypeText}单位`, `please click one ${targetTypeText} unit`));
        renderUI();
        return true;
    }

    // ========== 技能释放入口 ==========
    async function useSelectedUnitSkill(unit, skillName = null) {
        // v17.68：任何选目标/选格等待期间不得再起一段技能结算（防并发覆盖 pending 态）
        if (typeof getPendingChoiceState === 'function' && getPendingChoiceState()) {
            showToast(trText('⏳ 请先完成或取消当前选择', '⏳ finish or cancel the current choice first'));
            return false;
        }
        // 新手教程：仅当前步骤允许使用技能时才放行
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('skill')) { tutorialBlock('使用技能'); return false; }
        const cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
        const sk = skillName || (cardDef && cardDef.skill);
        if (!cardDef || !sk) { showToast(trText("该单位没有主动技能", 'This unit has no active skill')); return false; }
        // 新手教程：技能步骤同时锁定「指定施法者 + 指定技能」
        if (typeof tutorialValidateSkill === 'function') {
            const tc = tutorialValidateSkill(unit, sk);
            if (!tc.ok) { showToast(trText(tc.reason, tc.reasonEn || tc.reason)); return false; }
        }
        // 先通过前置检查（冷却/沉默/已用等），确认这次技能「一定能放出来」后再消耗四眼仔干扰；
        // 否则点一个冷却中/被沉默的技能也能骗掉行动干扰（无效行动不应消耗）
        if (!checkSkillPrerequisites(unit, sk)) return false;
        if (consumeNerdJamPending(unit, "技能")) return false;

        const def = SKILL_DEFS[sk];
        if (!def || !def.effects) { showToast(trText("未知技能", 'Unknown skill')); return false; }

        try {
            return await startDeclarativeSkill(unit, sk);
        } catch (err) {
            console.error(err);
            showToast(trText("技能执行出错，请查看控制台", 'Skill execution error, check the console'));
            return false;
        }
    }


    // ========== 涅墨西斯·因果狙击结算 ==========
    // 结算一个锁定目标（对其当前/指定格内所有敌人造成3真伤）
    async function nemesisSettleTarget(snipe, targetInfo, row, col, caster, reason) {
        const enemies = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === row && u.col === col);
        if (enemies.length) {
            addLog(trText('🎯 ' + caster.cardName + ' 因果狙击' + (reason || '') + '，对 ' + ROW_NAMES[row] + COLS[col] + ' 内 ' + enemies.length + ' 个敌人造成 3 真伤', 'Nemesis snipe deals 3 true damage'));
            for (const e of enemies) {
                // 因果狙击是技能结算，不属于「攻击」交互；不写入 attacked 助攻事件
                await applyDamageWithSource(e, 3, caster, true, null, { skipAssistAttack: true });
            }
        } else {
            addLog(trText('🎯 ' + caster.cardName + ' 因果狙击' + (reason || '') + '，目标格无敌人', 'Nemesis snipe empty tile'));
        }
    }

    // 我方回合开始：检查该方锁定的触发（锁1→下个我方回合、锁2→下下个、锁3→下下下个我方回合开始触发）
    async function resolveNemesisSnipes(side) {
        if (!gameState.nemesisSnipes || !gameState.nemesisSnipes.length) return;
        if (!gameState.sideTurnCount) gameState.sideTurnCount = {0: 0, 1: 0};
        const myTurn = gameState.sideTurnCount[side] || 0;
        const due = gameState.nemesisSnipes.filter(s => !s.settled && s.casterSide === side && (myTurn >= (s.lockTurn + s.delay)));
        for (const snipe of due) {
            const caster = gameState.units.find(u => u.id === snipe.casterId && u.life > 0);
            if (!caster) { snipe.settled = true; continue; }  // 涅墨西斯已死：锁定作废（不冷却）
            let allDead = true;
            for (const t of snipe.targets) {
                const target = gameState.units.find(u => u.id === t.id && u.life > 0);
                if (!target) continue;
                allDead = false;
                await nemesisSettleTarget(snipe, t, target.row, target.col, caster, '');
            }
            if (!allDead) {
                caster.skillCooldown = 7;  // 触发后冷却7小回合
                addLog(trText('🎯 ' + caster.cardName + ' 因果狙击完成，冷却 7 回合', 'Nemesis snipe done, cooldown 7'));
            }
            if (caster) caster._nemesisLocked = false;  // 锁定结束：解除锁定中禁用（触发后由冷却接管）
            snipe.settled = true;
        }
        gameState.nemesisSnipes = gameState.nemesisSnipes.filter(s => !s.settled);
        if (due.length) renderUI();
    }

    // 目标死亡/移除：立即对其消失时所在格结算（不等触发回合）
    async function nemesisTargetRemoved(target) {
        if (!gameState.nemesisSnipes || !gameState.nemesisSnipes.length) return;
        for (const snipe of gameState.nemesisSnipes) {
            if (snipe.settled) continue;
            const ti = snipe.targets.find(t => t.id === target.id);
            if (!ti) continue;
            const caster = gameState.units.find(u => u.id === snipe.casterId && u.life > 0);
            if (caster) {
                await nemesisSettleTarget(snipe, ti, target.row, target.col, caster, '（目标死亡，立即结算）');
            }
            snipe.targets = snipe.targets.filter(t => t.id !== target.id);
            // 若全部目标死亡：技能不冷却（标记 settled，从列表移除，解除锁定中禁用）
            if (!snipe.targets.length) {
                if (caster) { addLog(trText('🎯 全部目标死亡，' + caster.cardName + ' 因果狙击不进入冷却', 'All targets dead, no cooldown')); caster._nemesisLocked = false; }
                snipe.settled = true;
            }
        }
        gameState.nemesisSnipes = gameState.nemesisSnipes.filter(s => !s.settled);
        renderUI();
    }

    // 涅墨西斯死亡/移除：其锁定作废（不冷却）
    function nemesisCasterRemoved(caster) {
        if (!gameState.nemesisSnipes || !gameState.nemesisSnipes.length) return;
        const before = gameState.nemesisSnipes.length;
        gameState.nemesisSnipes = gameState.nemesisSnipes.filter(s => s.casterId !== caster.id);
        if (gameState.nemesisSnipes.length !== before) addLog(trText('🎯 ' + caster.cardName + ' 死亡，因果狙击锁定作废', 'Nemesis dead, snipe cancelled'));
    }
