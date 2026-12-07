
    // v18.96：单位当前攻击射程（天秤座按双方存活单位数动态 1/2/3）——AI 目标/威胁判定与引擎/UI 同源
    function aiUnitRange(u) {
        if (typeof getEffectiveAttackRange === 'function') return getEffectiveAttackRange(u);
        return (u && u.range) || 0;
    }

    // ========== AI 尝试攻击（升级版）==========
    // 使用威胁评估 + 集火 + 斩杀线选择目标
    async function aiTryAttack(unit, myGameId, opts = {}) {
        const side = unit.side;
        const enemySide = 1 - side;
        const preferredTarget = opts.preferredTarget || null;
        // v17.75：没有任何攻击能力的单位（守卫/显眼包/稻草人/牧师/护援兵/白羊座/机车党/炸弹兵…）
        // 一律不进入攻击尝试。以前同格或同列有敌人时仍会选到目标 → performAttack 内部拒绝，
        // 但本函数照样 return true，aiUseUnits 认为「已行动」→ 同一单位被反复重试
        // （最多 35 轮、每轮还有 aiSleep），表现为「AI 一直用无攻击能力的单位打同格敌人、浪费时间」。
        if (!hasAttackAbility(unit)) return false;
        // 燕隼（v18.97）：曼哈顿≤2 位移横扫 + 击杀续攻加盾 —— 专用分支（不走通用同列/就近/本体判定）
        if (unit.cardName === "燕隼") {
            if ((unit.attacksLeftThisTurn || 0) <= 0) return false;
            const ysEnemySide = 1 - side;
            const ysCastleRow = side === SIDE_PLAYER0 ? 0 : 4;
            const ysFrontRow = side === SIDE_PLAYER0 ? 1 : 3;
            const ysEnemies = gameState.units.filter(u => u.side === ysEnemySide && u.life > 0 && !u.isMirror && !u.pendingRevive && !isPisces(u)
                && Math.abs(u.row - unit.row) + Math.abs(u.col - unit.col) <= 2);
            // 本体候选：仅城下可打本体，且只打该城下对应（同列）城池格
            let ysBaseCol = -1;
            if (unit.row === ysFrontRow) {
                const defender = gameState.units.some(u => u.row === ysCastleRow && u.col === unit.col && u.side === ysEnemySide && u.life > 0 && !u.pendingRevive && !u.isMirror && !isPisces(u));
                if (!defender) ysBaseCol = unit.col;
            }
            const ysCanBase = ysBaseCol >= 0 && (unit.weakenedTurns || 0) <= 0;
            // 本体斩杀：能一击拆城优先
            if (ysCanBase && gameState.players[ysEnemySide].hp <= getEffectiveAttackDmg(unit)) {
                if (aiGameId !== myGameId) return false;
                const bok = await performYanSunBaseAttack(unit, ysBaseCol);
                recheckAllWeaponSmithBuffs();
                return bok !== false;
            }
            // 按格评估 AOE 收益（击杀/命中/伤害/悬赏 − 位移落点雷/白羊风险）
            const ysCells = [];
            for (const e of ysEnemies) if (!ysCells.some(c => c.row === e.row && c.col === e.col)) ysCells.push({ row: e.row, col: e.col });
            let bestScore = -Infinity, bestTarget = null;
            for (const cell of ysCells) {
                const occupants = ysEnemies.filter(e => e.row === cell.row && e.col === cell.col);
                let kills = 0, dmgSum = 0, bounty = 0;
                for (const e of occupants) {
                    const d = aiEstimateDamage(unit, e);
                    dmgSum += Math.min(d, e.life);
                    if (d >= e.life) kills++;
                    bounty += (e.bountyLevel || 0);
                }
                const destRow = cell.row === ysCastleRow ? ysFrontRow : cell.row;
                let risk = 0;
                if ((gameState.mineCells || []).some(m => m.row === destRow && m.col === cell.col && m.side !== side && m.ready)) risk += 4;
                if (gameState.units.some(u => u.cardName === "白羊座" && u.side === ysEnemySide && u.life > 0 && (u.nativeShieldValue || 0) > 0 && u.row === destRow && u.col === cell.col)) risk += 3;
                const score = kills * 40 + dmgSum * 4 + occupants.length * 3 + bounty * 6 - risk * 5;
                if (score > bestScore) { bestScore = score; bestTarget = occupants[0]; }
            }
            const ysBaseScore = ysCanBase ? getEffectiveAttackDmg(unit) * 5 : -Infinity;
            if (aiDifficulty === 'easy' && Math.random() < aiCfg().skipActionRate) return false;
            if (aiGameId !== myGameId) return false;
            if (bestTarget && bestScore >= ysBaseScore) {
                if (consumeNerdJamPending(unit, "攻击")) return true;
                const ok = await performYanSunAttack(unit, bestTarget);
                recheckAllWeaponSmithBuffs();
                return ok !== false;
            }
            if (ysCanBase) {
                const ok = await performYanSunBaseAttack(unit, ysBaseCol);
                recheckAllWeaponSmithBuffs();
                return ok !== false;
            }
            return false;
        }
        // v17.89：大师行动表已评估为「攻城」时强制执行，避免执行层又改打单位
        if (opts.forceBase && canAttackBase(unit) && unit.cardName !== "掠影") {
            await attackBase(unit);
            return true;
        }
        // v17.89：所有难度先做本体斩杀检测——能一击拆城时不应先去打一个可击杀小兵（即使行动表给的是击杀目标）
        if (canAttackBase(unit) && unit.cardName !== "掠影" && (unit.weakenedTurns || 0) <= 0
            && !["斧兵", "弩手", "重斧兵"].includes(unit.cardName)) {
            const baseDmg = getEffectiveAttackDmg(unit);
            if (gameState.players[enemySide].hp <= baseDmg) {
                await attackBase(unit);
                return true;
            }
        }
        // v17.91 Batch 2：master/expert 终局攻城计划——本回合可用总攻城伤害已足够拆城时，所有能攻城的单位直接攻城
        if (aiMasterPlusEnabled() && aiMasterPlusFinish && (typeof window === 'undefined' || window.__aiMasterFinish !== false)
            && (unit.attacksLeftThisTurn || 0) > 0 && canAttackBase(unit) && unit.cardName !== "掠影"
            && (unit.weakenedTurns || 0) <= 0 && !["斧兵", "弩手", "重斧兵"].includes(unit.cardName)) {
            await attackBase(unit);
            return true;
        }
        // v17.94 Batch 5：race 模式优先本体
        if (aiMasterStrategyEnabled() && aiMasterPlanMode === 'race'
            && canAttackBase(unit) && unit.cardName !== "掠影" && (unit.weakenedTurns || 0) <= 0
            && !["斧兵", "弩手", "重斧兵"].includes(unit.cardName)) {
            await attackBase(unit);
            return true;
        }
        // 大力士：可攻击前一格或后一格同列的敌人（含摔投）；没有这种目标时继续走本体攻击
        if (unit.cardName === "大力士") {
            const candidates = gameState.units.filter(u =>
                u.side === enemySide && u.life > 0 && u.col === unit.col &&
                Math.abs(u.row - unit.row) === 1
            );
            if (candidates.length > 0) {
                const cfg = aiCfg();
                if (aiDifficulty === 'easy' && Math.random() < cfg.skipActionRate) return false;
                if (aiGameId !== myGameId) return false;
                // 四眼仔干扰：统一走 consumeNerdJamPending（会消耗攻击次数，避免无效化后循环重试）
                if (consumeNerdJamPending(unit, "攻击")) return true;
                const target = aiSelectAttackTarget(unit, candidates);
                if (!target) return false;
                // v17.75：按 performAttack 的真实结果返回，被内部拒绝时不当作「已行动」（否则会反复重试）
                const hercOk = await performAttack(unit, target);
                recheckAllWeaponSmithBuffs();
                return hercOk !== false;
            }
        }
        // 镜中人：AOE攻击（选中自身格或相邻格，镜像对称再打一次）
        if (unit.cardName === "镜中人") {
            if (unit.attacksLeftThisTurn <= 0) return false;
            const mcells = [[unit.row, unit.col], [unit.row-1, unit.col], [unit.row+1, unit.col], [unit.row, unit.col-1], [unit.row, unit.col+1]];
            let bestCell = null, bestCount = 0;
            for (let [r, c] of mcells) {
                if (r < 0 || r > 4 || c < 0 || c > 2) continue;
                const count = getUnitsAt(r, c).filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror).length;
                if (count > bestCount) { bestCount = count; bestCell = [r, c]; }
            }
            if (!bestCell) return false;
            if (aiGameId !== myGameId) return false;
            // 镜像攻击的干扰由 performMirrorPersonAttack 内部消耗（含攻击次数），此处不重复消费
            const mirrorOk = await performMirrorPersonAttack(unit, bestCell[0], bestCell[1]);
            recheckAllWeaponSmithBuffs();
            return mirrorOk !== false;
        }
        // 旋斧人：自身九宫格AOE；附近没有敌人时继续走本体攻击
        if (unit.cardName === "旋斧人") {
            if (unit.attacksLeftThisTurn <= 0) return false;
            const ccellsEnemy = gameState.units.find(u => u.side !== unit.side && u.life > 0 && !u.isMirror && Math.abs(u.row - unit.row) <= 1 && Math.abs(u.col - unit.col) <= 1);
            if (ccellsEnemy) {
                if (aiGameId !== myGameId) return false;
                if (consumeNerdJamPending(unit, "攻击")) return true;
                const ccOk = await performAttack(unit, ccellsEnemy);
                recheckAllWeaponSmithBuffs();
                return ccOk !== false;
            }
        }
        // 双剑在冷却中时无法攻击（只能蓄力横扫，冷却1大回合）
        if (unit.cardName === "双剑" && unit.skillCooldown > 0) return false;
        // 标枪手有强化普攻时不能普通攻击，须使用突刺技能
        if (unit.cardName === "标枪手" && (unit.spearmanCharges || 0) > 0) return false;

        // 跳过为combo留buff的单位
        if (aiSkipAttackIds.has(unit.id)) return false;

        // 攻击本体：优先清理「可击杀」或「高悬赏」的敌方单位（悬赏单位击杀有赏金收益）
        // 注：掠影不可攻击敌方城池（人类路径同样拦截），排除在外
        // nearbyKillable 用与实际攻击一致的可达性：同列且距离≤range（非曼哈顿宽松判定，避免误判导致空过）
        const nearbyKillable = gameState.units.some(u =>
            u.side === enemySide && u.life > 0 && !u.isMirror && u.col === unit.col &&
            (u.row - unit.row) * (unit.side === SIDE_PLAYER0 ? -1 : 1) >= 0 &&
            (u.row - unit.row) * (unit.side === SIDE_PLAYER0 ? -1 : 1) <= aiUnitRange(unit) &&
            (aiEstimateDamage(unit, u) >= u.life || (u.bountyLevel || 0) >= 2)
        );
        if (!preferredTarget && !aiMasterPlannerEnabled() && canAttackBase(unit) && hasAttackAbility(unit) && unit.cardName !== "掠影" && !nearbyKillable) {
            if (aiGameId !== myGameId) return false;
            // 本体攻击的干扰由 attackBase 内部消耗（含攻击次数），此处不重复消费
            await attackBase(unit);
            return true;
        }

        // 双剑：检查AOE格子内是否有敌人，有则直接蓄力横扫
        if (unit.cardName === "双剑") {
            const aoeCells = calcDualswordAOECells(unit);
            const enemyInAOE = gameState.units.find(u =>
                u.side === enemySide && u.life > 0 &&
                aoeCells.some(c => c.row === u.row && c.col === u.col)
            );
            if (!enemyInAOE) return false;
            const cfg0 = aiCfg();
            if (aiDifficulty === 'easy' && Math.random() < cfg0.skipActionRate) return false;
            if (aiGameId !== myGameId) return false;
            // 双剑蓄势的干扰由 startDualswordCharge 内部消耗（含攻击次数），此处不重复消费
            await startDualswordCharge(unit);
            recheckAllWeaponSmithBuffs();
            return true;
        }

        // 查找可攻击的敌人
        const forward = getForwardDelta(side);
        const isWide = unit.cardName === "双刀" || unit.cardName === "三刀";
        let enemies = [];
        if (isWide) {
            const frontRow = unit.row + forward;
            if (frontRow >= 0 && frontRow <= 4)
                enemies = gameState.units.filter(u => u.side === enemySide && u.life > 0 && u.row === frontRow);
        } else {
            for (let e of gameState.units) {
                if (e.side !== enemySide || e.life <= 0 || e.col !== unit.col) continue;
                const dist = (e.row - unit.row) * forward;
                if (dist < 0) continue;
                if (dist === 0) { enemies.push(e); continue; }
                if (dist <= aiUnitRange(unit)) {
                    if (unit.cardName !== "掠影" && unit.cardName !== "剑客") {
                        let blocked = false;
                        for (let r = unit.row + forward; r !== e.row; r += forward)
                            if (gameState.units.some(u => u.col === unit.col && u.row === r && u.side === enemySide && u.life > 0)) { blocked = true; break; }
                        if (blocked) continue;
                    }
                    enemies.push(e);
                }
            }
        }
        // 同格敌人
        getUnitsAt(unit.row, unit.col).filter(u => u.side !== side && u.life > 0).forEach(e => { if (!enemies.includes(e)) enemies.push(e); });
        // v16.44：双鱼座可与敌方重合且无法被命中，不作为普攻目标（避免 AI 对无敌目标浪费攻击）
        enemies = enemies.filter(e => !isPisces(e));
        if (enemies.length === 0) return false;

        // v18.93：同格优先（就近原则）——单体攻击单位同格有可命中敌方时，只能选同格目标（与引擎/UI 同口径；
        // AOE/格点类按各自范围结算，mustAttackSameCellFirst 内已豁免）
        const sameCellForced = (typeof mustAttackSameCellFirst === 'function' && mustAttackSameCellFirst(unit));
        if (sameCellForced) {
            enemies = enemies.filter(e => e.row === unit.row && e.col === unit.col);
            if (enemies.length === 0) return false;
        }
        // v18.93/v18.95：攻击形状不含自身格的单位（双刀三刀/水瓶座/双剑/大力士/火神强化），
        // AI 不把同格敌人当候选——点了也打不到，避免空耗行动（与引擎范围同口径）。
        // 必须放在嘲讽之前：否则 enforceAttackTarget 会先把同格敌人设成唯一目标，再被本过滤清空。
        if (["双刀", "三刀", "水瓶座", "双剑", "大力士"].indexOf(unit.cardName) >= 0
            || (unit.cardName === "火神" && (unit.fireGodBuffTurns || 0) > 0)) {
            enemies = enemies.filter(e => !(e.row === unit.row && e.col === unit.col));
            if (enemies.length === 0) return false;
        }
        // 嘲讽强制目标（v18.93：同格优先时不改目标——就近优先于嘲讽）
        const taunted = sameCellForced ? null : enforceAttackTarget(unit, enemies[0]);
        if (taunted && taunted.side !== side) enemies = [taunted];
        // v17.91 Batch 2：master/expert 防 overkill——本回合已有足够伤害击杀的目标不再重复集火
        if (!taunted && aiMasterPlusEnabled() && (typeof window === 'undefined' || window.__aiMasterOverkill !== false)) {
            const fresh = enemies.filter(e => !aiMasterAssignedKills.has(e.id));
            if (fresh.length > 0) enemies = fresh;
        }
        // v17.94 Batch 5：race 模式下，不能攻城的单位只有在能击杀时才停下攻击，否则让位给前进
        if (aiMasterStrategyEnabled() && aiMasterPlanMode === 'race' && !canAttackBase(unit)) {
            const canKillNow = enemies.some(e => aiEstimateDamage(unit, e) >= e.life);
            if (!canKillNow) return false;
        }

        // ── 使用升级版目标选择 ──
        // v17.89：大师行动表已评估过具体目标时优先执行同一目标（目标仍存活且在可攻击集合内）
        let target = null;
        // v17.93 Batch 4：执行回合级攻击分配
        if (aiMasterPlannerEnabled() && aiMasterPlanTargets.has(unit.id)) {
            const plan = aiMasterPlanTargets.get(unit.id);
            if (plan.base && canAttackBase(unit) && (unit.weakenedTurns || 0) <= 0
                && !["斧兵", "弩手", "重斧兵"].includes(unit.cardName)) {
                aiMasterPlanTargets.delete(unit.id);
                await attackBase(unit);
                return true;
            }
            if (plan.targetId) target = enemies.find(e => e.id === plan.targetId) || null;
        }
        // v17.92 Batch 3：master/expert 1-ply 攻击评估（击杀/反击/攻城统一比较）
        if (!target && !preferredTarget && aiMasterPlus3Enabled()) {
            const choice = aiMasterPlus3SelectAttack(unit, side, enemies);
            if (choice && choice.base) { await attackBase(unit); return true; }
            if (choice && choice.target) target = choice.target;
        }
        if (!target) target = preferredTarget ? enemies.find(e => e.id === preferredTarget.id) : null;
        if (!target) target = aiSelectAttackTarget(unit, enemies);
        if (!target) return false;

        // ── 大师预判：交换评估（攻击后自己被反击的伤害 > 造成的伤害且无法击杀 → 换更安全目标） ──
        // 行动表指定目标时不在这里改目标，避免「评分打 A、执行打 B」
        if (!preferredTarget && (aiIsMaster() || (typeof window !== 'undefined' && window.__aiMasterTrade === true))) {
            const trade = aiMasterTradeEvaluation(unit, target);
            if (!trade.kill && trade.incoming > 0 && trade.dealt < trade.incoming && unit.life - trade.incoming <= 0) {
                // 这次攻击会让自己被反杀且不划算：找净收益更好的目标
                let bestAlt = null, bestNet = -Infinity;
                for (let e of enemies) {
                    if (e.id === target.id) continue;
                    const t2 = aiMasterTradeEvaluation(unit, e);
                    const net = t2.kill ? 1000 : t2.dealt - t2.incoming;
                    if (net > bestNet) { bestNet = net; bestAlt = e; }
                }
                if (bestAlt && bestNet > trade.dealt - trade.incoming) target = bestAlt;
            }
        }

        // 简单难度随机跳过
        const cfg = aiCfg();
        if (aiDifficulty === 'easy' && Math.random() < cfg.skipActionRate) return false;

        if (aiGameId !== myGameId) return false;
        // 四眼仔干扰：普通普攻没有内部干扰消费，AI 侧统一走 consumeNerdJamPending（会扣攻击次数，避免循环重试）
        if (consumeNerdJamPending(unit, "攻击")) return true;
        // v17.91/92：记录本回合已分配的击杀目标，供后续单位防 overkill
        if (aiEstimateDamage(unit, target) >= target.life) aiMasterPlusNoteKill(target);
        // v17.75：按 performAttack 的真实结果返回（目标已死/被谄媚/被拦截时不当作已行动，避免反复重试）
        const atkOk = await performAttack(unit, target);
        aiMasterPlanTargets.delete(unit.id);
        recheckAllWeaponSmithBuffs();
        return atkOk !== false;
    }

    // ========== AI 尝试移动（升级版）==========
    // 增加防守意识：保护关键单位、躲AOE
    // 治疗型单位（牧师：回合开始 3×3 治疗；中医：技能治疗）本身 0 伤害、不能攻击。
    // 旧逻辑对所有单位一律「向前一格」，它们会一路走到敌方城下 —— 治疗范围里早就没有友方，整局空转。
    // 这里给一个最小约束：只有在「前进后仍罩着友方」或「能更靠近友方」时才前进，否则原地待命。
    function aiHealerShouldAdvance(unit, side) {
        if (!unit) return true;
        // 爱妃：光环只覆盖前方两格；只有最前友方已超出 2 格时才向前跟，避免自己冲到前排
        if (unit.cardName === "爱妃") {
            const allies = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && !u.isMirror);
            if (allies.length === 0) return false;
            const forward = getForwardDelta(side);
            const maxAhead = Math.max(...allies.map(a => (a.row - unit.row) * forward));
            return maxAhead >= 3;
        }
        if (!["牧师", "中医"].includes(unit.cardName)) return true;   // 非治疗单位不受限
        const forward = getForwardDelta(side);
        const tr = unit.row + forward;
        if (tr < 0 || tr > 4) return false;
        const sideLimit = side === 0 ? tr < 1 : tr > 3;
        if (sideLimit) return false;
        const allies = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && !u.isMirror);
        if (allies.length === 0) return false;   // 没有友方要罩：不单独前压
        const coverAt = row => allies.filter(a => Math.abs(a.row - row) <= 1 && Math.abs(a.col - unit.col) <= 1).length;
        if (coverAt(tr) > 0) return true;        // 前进后仍能罩到友方：跟着队伍走
        const distAt = row => Math.min(...allies.map(a => Math.abs(a.row - row) + Math.abs(a.col - unit.col)));
        return distAt(tr) < distAt(unit.row);    // 至少更靠近友方
    }

    async function aiTryMove(unit, myGameId) {
        const side = unit.side;
        const forward = getForwardDelta(side);
        const cfg = aiCfg();
        // 牧师/中医：别一个人冲城（前进既不罩友方、也不更靠近友方时原地待命）
        if (!aiHealerShouldAdvance(unit, side)) return false;
        // 爱妃：确认需要跟进时只走正前方，不参与挡位/自由横移
        if (unit.cardName === "爱妃") {
            const tr = unit.row + forward;
            if (tr < 0 || tr > 4) return false;
            if (side === SIDE_PLAYER0 ? tr < 1 : tr > 3) return false;
            if (!canAddUnit(tr, unit.col, side) || hasBlockingEnemyAt(tr, unit.col, side, unit)) return false;
            if (aiGameId !== myGameId) return false;
            return await tryMoveUnit(unit, tr, unit.col);
        }
        if (unit.cardName === "军营" || unit.cardName === "稻草人" || unit.cardName === "天龙座") return false;  // 天龙座不能自主移动，AI 不尝试移动
        if (unit.shaLinBindTurn > 0) return false;

        // ── 防守意识：如果关键单位受威胁，其他单位尝试挡位 ──
        if (cfg.defense && !unit.moved && ((unit.movesLeftThisTurn || 0) > 0 || (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed))) {
            // 检查己方关键单位是否被威胁（含高悬赏单位：被移除会送对方赏金）
            const keyAllies = gameState.units.filter(u =>
                u.side === side && u.life > 0 && u.id !== unit.id &&
                (["费机", "武器商", "国王", "参谋"].includes(u.cardName) || (u.bountyLevel || 0) >= 2)
            );
            for (let ally of keyAllies) {
                if (!aiShouldProtect(ally, side)) continue;
                // 尝试移动到关键单位前方挡位
                const blockRow = ally.row + getForwardDelta(side);  // 关键单位的前方
                const blockCol = ally.col;
                if (blockRow >= 0 && blockRow <= 4 && blockCol >= 0 && blockCol <= 2) {
                    const sideLimit = side === 0 ? blockRow < 1 : blockRow > 3;
                    if (!sideLimit) {
                        const hasEnemy = hasBlockingEnemyAt(blockRow, blockCol, side, unit);
                        if (!hasEnemy && canAddUnit(blockRow, blockCol, side)) {
                            if (aiGameId !== myGameId) return false;
                            if (await tryMoveUnit(unit, blockRow, blockCol)) return true;
                        }
                    }
                }
            }
        }

        // v18.82：保护位/后排留守——守卫/盾兵不再无脑前压；远程能在当前位出手就留在原地
        if (aiGuardShouldHold(unit, side)) return false;
        if (aiBacklineShouldHold(unit, side)) return false;

        // 向前移动（原有逻辑）
        const tr = unit.row + forward;
        if (tr >= 0 && tr <= 4) {
            const sideLimit = side === 0 ? tr < 1 : tr > 3;
            if (!sideLimit) {
                const hasEnemy = hasBlockingEnemyAt(tr, unit.col, side, unit);
                // 机车党：前方有敌方也主动走进（触发碰撞伤害）
                const canEnter = unit.cardName === "机车党" ? canAddUnit(tr, unit.col, side) : (!hasEnemy && canAddUnit(tr, unit.col, side));
                if (canEnter) {
                    // 悬赏单位自保：hard/master 下不前移到会被击杀的格子（送对方赏金）
                    if (cfg.defense && (unit.bountyLevel || 0) >= 2) {
                        const lethalAfterMove = gameState.units.some(u =>
                            u.side !== side && u.life > 0 && u.attacksLeftThisTurn > 0 &&
                            Math.abs(u.row - tr) + Math.abs(u.col - unit.col) <= aiUnitRange(u) + 1 &&
                            aiEstimateDamage(u, unit) >= unit.life
                        );
                        if (lethalAfterMove) return false;
                    }
                    // 大师预判：所有单位移动前评估敌方反击（含技能威胁），若会被集火击杀且无击杀收益则不动
                    if (aiIsMaster()) {
                        const incoming = aiMasterEnhancedPredictDamage(unit, tr, unit.col);
                        if (incoming >= 999) return false; // 骑士秒杀区绝对避让
                        if (incoming >= unit.life && unit.dmgValue < 3) {
                            // 低攻单位不值得冒死推进；高攻单位可牺牲换伤（由交换评估决定）
                            return false;
                        }
                        // 躲避敌方骑士秒杀：高价值单位不走进敌方骑士正前方
                        if ((unit.dmgValue >= 5 || (unit.bountyLevel || 0) >= 2 || ["费机", "武器商", "国王", "参谋"].includes(unit.cardName))) {
                            const enemyKnightFront = gameState.units.some(u =>
                                u.side !== side && u.life > 0 && u.cardName === "骑士" && !u.knightSkillUsed &&
                                Math.abs(u.row - tr) === 1 && u.col === unit.col &&
                                ((side === 0 && tr === u.row + 1) || (side === 1 && tr === u.row - 1))
                            );
                            if (enemyKnightFront) return false;
                        }
                    }
                    if (aiDifficulty === 'easy' && Math.random() < cfg.skipActionRate) return false;
                    if (aiGameId !== myGameId) return false;
                    if (await tryMoveUnit(unit, tr, unit.col)) return true;
                }
            }
        }
        // 参谋在场或机车党或镜中人/斯巴达/双鱼座/凤凰座/飞马座/燕隼或风女风之步：尝试其他方向
        const windGirlCanFreeMove = unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed;
        if (gameState.units.some(u => u.side === side && u.cardName === "参谋" && u.life > 0) || ["机车党", "镜中人", "斯巴达", "双鱼座", "凤凰座", "飞马座", "燕隼"].includes(unit.cardName) || windGirlCanFreeMove) {
            // 机车党：优先尝试「有敌方可碰撞」的格子（碰撞造成1物伤），其次前进方向
            const dirs = unit.cardName === "机车党"
                ? [[-1,0],[1,0],[0,-1],[0,1]].sort((a, b) => {
                    const ra = unit.row + a[0], ca = unit.col + a[1];
                    const rb = unit.row + b[0], cb = unit.col + b[1];
                    const ea = gameState.units.some(u => u.row === ra && u.col === ca && u.side !== side && u.life > 0) ? 1 : 0;
                    const eb = gameState.units.some(u => u.row === rb && u.col === cb && u.side !== side && u.life > 0) ? 1 : 0;
                    return eb - ea;
                })
                : [[-1,0],[1,0],[0,-1],[0,1]];
            for (let [dr, dc] of dirs) {
                const r = unit.row + dr, c = unit.col + dc;
                if (r < 0 || r > 4 || c < 0 || c > 2 || (r === unit.row && c === unit.col)) continue;
                const sideLimit = side === 0 ? r < 1 : r > 3;
                if (sideLimit) continue;
                const hasEnemy = hasBlockingEnemyAt(r, c, side, unit);
                if (hasEnemy) {
                    // 机车党：可主动走进敌方格触发碰撞伤害
                    if (unit.cardName !== "机车党") continue;
                    if (canAddUnit(r, c, side)) {
                        if (aiGameId !== myGameId) return false;
                        if (await tryMoveUnit(unit, r, c)) return true;
                    }
                    continue;
                }
                if (canAddUnit(r, c, side)) {
                    if (aiGameId !== myGameId) return false;
                    if (await tryMoveUnit(unit, r, c)) return true;
                }
            }
        }
        return false;
    }

    // ========== AI 选技能目标（升级版）==========
    // 敌方目标用威胁评估，友方目标选收益最大的
    function aiSelectSkillTarget(caster, targets) {
        if (!targets || targets.length === 0) return null;
        const skillNameOf = gameState.declarativeSkillName;

        // v16.83：爱神·共生死——AI 只把「两个敌人」绑在一起（杀一个连带另一个），绝不把自己的单位绑进敌方。
        // 第一步选当前生命最低的敌人（最可能先被打死 → 连带带走第二个），第二步选威胁最高的敌人（收益最大）。
        if (skillNameOf === 'cupidCharm') {
            const enemies = targets.filter(t => t.side !== caster.side && t.life > 0);
            if (enemies.length === 0) return null;
            const firstSel = gameState.declarativeStep === 2 ? gameState.declarativeFirstTarget : null;
            if (!firstSel) {
                enemies.sort((a, b) => a.life - b.life);
                return enemies[0];
            }
            const rest = enemies.filter(t => t.id !== firstSel.id);
            if (rest.length === 0) return null;
            rest.sort((a, b) => aiEvaluateThreat(b, caster.side) - aiEvaluateThreat(a, caster.side));
            return rest[0];
        }

        // 敌方目标：选威胁最高的（升级版）
        if (targets[0] && targets[0].side !== caster.side) {
            // v16.44：同格可能有双鱼座+普通敌人；有可命中目标时优先非双鱼座，避免 AI 把伤害/控制交给无法命中的单位
            const hittable = targets.filter(t => !isPisces(t));
            const base = hittable.length > 0 ? hittable : targets;
            // v18.76：纯控制技能不浪费在「纯被动单位」上——费机的加费/国王征税/武器商/爱妃光环等是回合开始被动，
            // 眩晕/弱化/致盲/谄媚封锁不了它们；旧逻辑按威胁分（费机 +25）会每回合去晕费机。
            if (typeof aiIsPureControlSkill === 'function' && aiIsPureControlSkill(gameState.declarativeSkillName)) {
                const _ctrlDef = (typeof SKILL_DEFS !== 'undefined' && SKILL_DEFS) ? SKILL_DEFS[gameState.declarativeSkillName] : null;
                // v18.92：标记 bypassControlTargetFilter 的技能（催眠师·催眠）不受被动剔除限制——
                // 它是 0 攻纯控制单位，每回合必晕威胁最高的敌人（含被动单位），落到下方按威胁分选目标。
                if (!(_ctrlDef && _ctrlDef.bypassControlTargetFilter)) {
                    const useful = base.filter(t => (typeof aiControlTargetScore === 'function') ? aiControlTargetScore(t, caster.side) > 0 : true);
                    if (useful.length === 0) return null;   // 敌方全是纯被动单位：这记控制没有收益，跳过（AI 改走普攻/移动）
                    useful.sort((a, b) => aiControlTargetScore(b, caster.side) - aiControlTargetScore(a, caster.side));
                    return useful[0];
                }
            }
            base.sort((a, b) => aiEvaluateThreat(b, caster.side) - aiEvaluateThreat(a, caster.side));
            return base[0];
        }

        // 友方目标
        const skillName = gameState.declarativeSkillName;
        // 治疗：选生命最低的（排除麻木者/禁疗单位——无法被治疗）
        if (skillName === 'zhongyiHeal') {
            const healable = targets.filter(t => t.cardName !== "麻木者" && !t.noHeal);
            if (healable.length === 0) return null;
            healable.sort((a, b) => a.life - b.life);
            return healable[0];
        }
        // 调酒师送酒：选攻击力最高的（收益最大）
        if (skillName === 'bartenderBuff') {
            // 排除生命<=1的（会被1法伤打死）
            const safe = targets.filter(t => t.life > 1);
            if (safe.length > 0) {
                safe.sort((a, b) => b.dmgValue - a.dmgValue);
                return safe[0];
            }
            return null;  // 没有安全目标，不使用
        }
        // 鼓手/号角兵：选攻击力最高的友方
        if (skillName === 'drummerBuff' || skillName === 'hornSoldierBuff') {
            targets.sort((a, b) => b.dmgValue - a.dmgValue);
            return targets[0];
        }
        // 旗手免伤：选生命最低或被威胁的友方
        if (skillName === 'flagBearerBuff') {
            // 优先选被威胁的关键单位
            const threatened = targets.filter(t => aiShouldProtect(t, caster.side));
            if (threatened.length > 0) {
                threatened.sort((a, b) => a.life - b.life);
                return threatened[0];
            }
            targets.sort((a, b) => a.life - b.life);
            return targets[0];
        }
        // 时之纱·光阴逆流：选主动技能冷却总量最高的友方（收益最大；持续中的技能不可刷新）
        if (skillName === 'timeReverse') {
            const valid = targets.filter(t => t.life > 0 && !t.isMirror && !isActiveSkillDuration(t) && getActiveCooldownTotal(t) > 0);
            if (valid.length === 0) return null;
            valid.sort((a, b) => getActiveCooldownTotal(b) - getActiveCooldownTotal(a));
            return valid[0];
        }
        // 处女座圣盾祝福：选高威胁（受敌方威胁大）且未祝福的友方——优先前排残血/高价值单位
        if (skillName === 'virgoBless') {
            const unBlessed = targets.filter(t => !t.virgoBlessed && !t.isMirror);
            if (unBlessed.length === 0) return null;
            const threatened = unBlessed.filter(t => aiShouldProtect(t, caster.side));
            const pool = threatened.length > 0 ? threatened : unBlessed;
            pool.sort((a, b) => (b.dmgValue - a.dmgValue) * 3 + (b.life - a.life));
            return pool[0];
        }
        // 默认：选伤害最高的友方（buff 最大收益）
        targets.sort((a, b) => b.dmgValue - a.dmgValue);
        return targets[0];
    }

    // ========== AI 选择格子（升级版）==========
    function aiSelectGridCell(caster, def) {
        const filter = def.gridFilter || "any";
        const skillName = gameState.declarativeSkillName;

        if (def.targetType === "grid" && filter === "noEnemy") {
            // 护援兵瞬移：优先选择「靠近敌人 + 同格有友方（能一起+2盾）」的空格
            const enemies = gameState.units.filter(u => u.side !== caster.side && u.life > 0);
            if (enemies.length === 0) return null;
            const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            let best = null, bestScore = -Infinity;
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === enemyCastleRow) continue;  // 禁止瞬移到敌方城池行
                const hasEnemy = hasBlockingEnemyAt(r, c, caster.side, caster);
                if (hasEnemy) continue;
                if (!canAddUnit(r, c, caster.side, caster)) continue;  // v16.85：容量含皇后 +1；排除自身（原地瞬移/加盾也合法）
                const minDist = Math.min(...enemies.map(e => Math.abs(e.row - r) + Math.abs(e.col - c)));
                // 同格友方数：瞬移后每个友方+2盾，收益高
                const alliesHere = getUnitsAt(r, c).filter(u => u.side === caster.side && u.id !== caster.id).length;
                const score = alliesHere * 8 - minDist * 2;
                if (score > bestScore) { bestScore = score; best = {row: r, col: c}; }
            }
            return best;
        }
        if (skillName === 'bladeDemonStrike') {
            // 刀魔瞬斩：枚举曼哈顿距离≤2、非敌方城池行、友方容量可容纳的落点，优先「格内敌人多 + 可击杀」
            const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            let best = null, bestScore = -Infinity;
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === enemyCastleRow) continue;
                const dist = Math.abs(r - caster.row) + Math.abs(c - caster.col);
                if (dist > 2) continue;
                if (!canAddUnit(r, c, caster.side, caster)) continue;
                const enemiesHere = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === r && u.col === c && !u.isMirror && !u.pendingRevive);
                if (enemiesHere.length === 0) continue;
                let score = enemiesHere.length * 15;
                for (const e of enemiesHere) {
                    if (e.life <= 1) score += 25;
                    score += aiEvaluateThreat(e, caster.side) * 0.1;
                }
                if (score > bestScore) { bestScore = score; best = { row: r, col: c }; }
            }
            return best;
        }
        if (skillName === 'guerrillaRush') {
            // 游击兵突袭：枚举曼哈顿距离=3 且非敌方城池行的格，优先「终点格敌人多 + 可击杀」的落点
            const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            let best = null, bestScore = -Infinity;
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === enemyCastleRow) continue;
                const dist = Math.abs(r - caster.row) + Math.abs(c - caster.col);
                if (dist !== 1 && dist !== 3) continue;
                const enemiesHere = gameState.units.filter(u => u.side !== caster.side && u.life > 0 && u.row === r && u.col === c);
                if (enemiesHere.length === 0) continue;  // 终点无敌人则不放（突袭以收割为主）
                let score = enemiesHere.length * 12;
                for (const e of enemiesHere) { if (e.life <= 1) score += 15; score += aiEvaluateThreat(e, caster.side) * 0.1; }
                if (score > bestScore) { bestScore = score; best = { row: r, col: c }; }
            }
            return best;
        }
        if (skillName === 'minePlant') {
            // 雷兵埋雷：3×3 内可埋格，优先「敌方前锋前方（敌方下一步可能走入）」的格
            const myCastleRow = caster.side === SIDE_PLAYER0 ? 4 : 0;
            let best = null, bestScore = -Infinity;
            const eFwd = getForwardDelta(1 - caster.side);
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === myCastleRow) continue;
                if (Math.abs(r - caster.row) > 1 || Math.abs(c - caster.col) > 1) continue;
                if ((gameState.mineCells || []).some(m => m.row === r && m.col === c)) continue;
                if (gameState.units.some(u => u.cardName === "雷兵" && u.minePending && u.minePending.row === r && u.minePending.col === c)) continue;
                let s = 5;
                for (const e of gameState.units) {
                    if (e.side !== caster.side && e.life > 0) {
                        if (e.row + eFwd === r && e.col === c) s += 12;
                        if (Math.abs(e.row - r) + Math.abs(e.col - c) <= 2) s += 2;
                    }
                }
                if (s > bestScore) { bestScore = s; best = { row: r, col: c }; }
            }
            return best;
        }
        // 双子座双子幻影：选左侧或右侧相邻格（一般放置条件，不要求空格；靠近敌人更好）
        if (skillName === 'geminiPhantom') {
            const gECRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            const gOk = (c) => {
                if (c < 0 || c > 2) return false;
                if (caster.row === gECRow) return false;
                if (gameState.units.some(u => u.row === caster.row && u.col === c && u.side !== caster.side)) return false;
                if (!canAddUnit(caster.row, c, caster.side)) return false;
                return true;
            };
            const candidates = [];
            if (gOk(caster.col - 1)) candidates.push({ row: caster.row, col: caster.col - 1 });
            if (gOk(caster.col + 1)) candidates.push({ row: caster.row, col: caster.col + 1 });
            if (candidates.length === 0) return null;
            // 选离敌方最近的一侧（幻影贴近敌人更有威胁）
            const enemies = gameState.units.filter(u => u.side !== caster.side && u.life > 0);
            if (enemies.length === 0) return candidates[0];
            let best = null, bestScore = -Infinity;
            for (const cand of candidates) {
                const minDist = Math.min(...enemies.map(e => Math.abs(e.row - cand.row) + Math.abs(e.col - cand.col)));
                const score = -minDist;
                if (score > bestScore) { bestScore = score; best = cand; }
            }
            return best;
        }
        // 琴魔蓄力横行：选敌人最多的行
        if (skillName === 'qinmoCharge') {
            const enemies = gameState.units.filter(u => u.side !== caster.side && u.life > 0);
            if (enemies.length === 0) return null;
            const rowCounts = [0,0,0,0,0];
            const rowThreats = [0,0,0,0,0];
            for (const e of enemies) {
                rowCounts[e.row]++;
                rowThreats[e.row] += aiEvaluateThreat(e, caster.side);
            }
            let bestRow = 0, bestScore = -Infinity;
            for (let r = 0; r < 5; r++) {
                if (rowCounts[r] === 0) continue;
                const score = rowCounts[r] * 10 + rowThreats[r];
                if (score > bestScore) { bestScore = score; bestRow = r; }
            }
            return {row: bestRow, col: 1};
        }
        if (filter === "any") {
            // 纱琳定身：选有高威胁敌人的格子
            const enemies = gameState.units.filter(u => u.side !== caster.side && u.life > 0);
            if (enemies.length === 0) return null;
            // 选威胁最高的敌人所在格
            enemies.sort((a, b) => aiEvaluateThreat(b, caster.side) - aiEvaluateThreat(a, caster.side));
            const target = enemies[0];
            return {row: target.row, col: target.col};
        }
        return null;
    }

    // ========== AI 尝试使用技能（升级版）==========
    async function aiTrySkill(unit, myGameId) {
        const side = unit.side;
        const cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
        if (!cardDef || !cardDef.skill) return false;
        if (unit.skillUsedThisTurn || unit.silenced > 0 || unit.skillCooldown > 0) return false;
        if (unit.isTwinPhantom) return false;  // 双子幻影无技能（不随卡池定义继承主动技能）
        // 致盲：突刺不受致盲影响，其他技能仍被致盲阻止
        const sk0 = cardDef.skill;
        const def0 = SKILL_DEFS[sk0];
        if (unit.eagleEyeTurns > 0 && !(def0 && def0.ignoresBlind)) return false;
        if (unit._aiSkillTried) return false;

        let sk = cardDef.skill;
        // 有 skill2 的单位（天鹅座雅歌/哀歌）优先用技能2（收益更高）；skill2 本回合已用则回退技能1（切换形态）
        if (cardDef.skill2 && !unit.swanFormSkillUsedThisTurn) sk = cardDef.skill2;
        const cfg = aiCfg();

        // ── 难/易度差异化跳过列表 ──
        // 简单/普通跳过过于复杂的技能；困难/大师/专家允许使用。
        // v18.88：旧条件用 aiIsMaster() 作代理，但 aiIsMaster() 默认要求 __aiMasterLegacy=true，
        // 导致 expert（Extra 层）反而和简单/普通一样跳过这些技能，AI 明显偏弱。
        const skipSkills = ['slaveTransform', 'jinWeiDisable', 'cupidCharm', 'singerSwap', 'superMaleSkill', 'counterBrace', 'shadowFan', 'shadowKick', 'mirrorSpawn', 'hephaestusBlock', 'assimilate', 'riluoRelease', 'riluoDash', 'blazeArcherCharge', 'qinmoCharge', 'windGirlSkill', 'lustKiss', 'lustFlatter', 'pegasusCarry'];  // 色欲者邪吻/谄媚、飞马座驮起：AI 暂不主动使用
        const advancedSkillAi = aiDifficulty === 'hard' || aiDifficulty === 'master' || aiDifficulty === 'expert';
        if (sk === 'zhongyiHeal' && aiDifficulty === 'easy') return false;  // 简单不会用治疗
        if (skipSkills.includes(sk) && !advancedSkillAi) return false;
        // v16.83：AI 也无法可靠评估「歌女·换位」的收益（两步都是友方，盲换可能把后排换到前排）；
        // 与其只选第一步就放弃（白占本回合技能），不如完全不做，留给人类玩家。
        if (sk === 'singerSwap') return false;

        // 基本目标检查
        const enemyAlive = gameState.units.filter(u => u.side !== side && u.life > 0);
        const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
        const def = SKILL_DEFS[sk];
        if (!def) return false;
        if (def.targetType === "enemy" && enemyAlive.length === 0) return false;
        if (def.targetType === "friendly" && friendAlive.length === 0) return false;
        // targetFilter 预检查：与 getSkillTargetableUnits 一致，避免技能空耗（如弱化师同列过滤）
        if (def.targetFilter) {
            const tf = def.targetFilter;
            const pool = def.targetType === "friendly" ? friendAlive : enemyAlive;
            const hasValid = pool.some(u => {
                if (tf.sameColumn && u.col !== unit.col) return false;
                if (tf.attackedOnly && !(gameState.attackedEnemyIds || []).includes(u.id)) return false;
                if (tf.frontAdjacent) { const f = getForwardDelta(side); if (u.row !== unit.row + f || u.col !== unit.col) return false; }
                if (tf.frontOrSelf) { const f = getForwardDelta(side); const onSelf = u.row === unit.row && u.col === unit.col; const inFront = u.row === unit.row + f && u.col === unit.col; if (!onSelf && !inFront) return false; }
                if (tf.pullable && !canSirenPullTarget(unit, u)) return false;
                if (tf.minDmgValue && u.dmgValue < tf.minDmgValue) return false;
                if (tf.notMarked && u.magicArrowMarkerId != null) return false;
                if (tf.hasCooldown && (u.life <= 0 || u.isMirror || isActiveSkillDuration(u) || getActiveCooldownTotal(u) <= 0)) return false;
                return true;
            });
            if (!hasValid) return false;
        }
        if (sk === 'sirenPull' && !enemyAlive.some(e => canSirenPullTarget(unit, e))) return false;
        if (sk === 'firemanDetonate' && enemyAlive.every(u => u.col !== unit.col)) return false;
        if (sk === 'witchBuff' && !friendAlive.some(u => Math.abs(u.row - unit.row) <= 1 && Math.abs(u.col - unit.col) <= 1)) return false;
        if (sk === 'magicArrowSkill') {
            if (unit.magicArrowTargetId != null) {
                const marked = gameState.units.find(u => u.id === unit.magicArrowTargetId);
                if (marked && marked.life > 0) return false;
                unit.magicArrowTargetId = null;
            }
            const validTargets = enemyAlive.filter(u => !u.isMirror && u.dmgValue > 0 && u.magicArrowMarkerId == null);
            if (validTargets.length === 0) return false;
        }

        // ── 难度差异化技能使用率 ──
        if (Math.random() > cfg.skillUseRate) return false;

        // ── 调酒师combo：只在有高攻友方时使用 ──
        if (sk === 'bartenderBuff') {
            const hasGoodTarget = friendAlive.some(u => u.dmgValue >= 2 && u.life > 1);
            if (!hasGoodTarget) return false;
        }

        // ── 骑士秒杀：优先打高威胁目标（双鱼座无法被秒杀命中，不进入候选）──
        if (sk === 'knightExecute') {
            const frontEnemy = enemyAlive.find(e => {
                const forward = getForwardDelta(side);
                return e.row === unit.row + forward && e.col === unit.col && !isPisces(e);
            });
            if (!frontEnemy) return false;
            // 无敌/绝对免疫目标免疫秒杀，不浪费技能
            if ((frontEnemy.invincibleTurns || 0) > 0 || (frontEnemy.absoluteImmunityTurns || 0) > 0) return false;
            // 只在有值得秒杀的目标时使用（高生命或高威胁或高悬赏——击杀悬赏单位有赏金）
            const frontHasBounty = (frontEnemy.bountyLevel || 0) > 0;
            if (frontEnemy.life <= 2 && frontEnemy.dmgValue <= 1 && !frontHasBounty) return false;  // 普通攻击就能解决
        }

        // ── 强欲者·贪婪（技能1）：已有1层反噬再用会达到2层直接下场，AI 仅在自身受威胁确需绝对免疫时才透支 ──
        if (sk === 'greedySelf') {
            if (unit.greedySelfUsed) return false;
            if ((unit.stallStacks || 0) >= 1) {
                // 已1层：再叠必下场。除非本回合会被敌方击杀而急需绝对免疫护命
                const incomingFatal = gameState.units.some(u => u.side !== side && u.life > 0 && u.attacksLeftThisTurn > 0 && Math.abs(u.row - unit.row) + Math.abs(u.col - unit.col) <= aiUnitRange(u) + 1 && aiEstimateDamage(u, unit) >= unit.life);
                if (!incomingFatal) return false;
            }
        }

        // ── 爱神·共生死：只绑两个「未被绑定」的敌人；不足 2 个直接不尝试（避免空占本回合技能） ──
        if (sk === 'cupidCharm') {
            const unboundEnemies = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.cupidPair);
            if (unboundEnemies.length < 2) return false;
        }

        // ── 标枪手突刺：有强化普攻且前方有敌人或敌方本体时使用 ──
        if (sk === 'spearmanThrust') {
            if ((unit.spearmanCharges || 0) <= 0) return false;
            if (unit.attacksLeftThisTurn <= 0) return false;
            const forward = getForwardDelta(side);
            const frontRow = unit.row + forward;
            if (frontRow < 0 || frontRow > 4) return false;
            // v16.64：突刺 AOE 范围 = 突刺后的所在格 + 前一格
            const hasEnemy = gameState.units.some(u => u.side !== side && u.life > 0 && !isPisces(u) &&
                ((u.row === unit.row && u.col === unit.col) || (u.row === frontRow && u.col === unit.col)));
            const enemyCastleRow = side === SIDE_PLAYER0 ? 0 : 4;
            const isFrontCastle = (frontRow === enemyCastleRow);
            if (!hasEnemy && !isFrontCastle) return false;
        }

        // ── 机车党蓄力：附近无敌方时蓄力，为高速接近做准备（附近有敌方则直接移动碰撞） ──
        if (sk === 'motorcyclistCharge') {
            if (unit.motCharging || unit.motReleaseTurn) return false;
            if (unit.moved) return false;
            const nearEnemy = gameState.units.some(u => u.side !== side && u.life > 0 && Math.abs(u.row - unit.row) + Math.abs(u.col - unit.col) <= 2);
            if (nearEnemy) return false;
        }
        // ── 炽炎射手蓄力：有敌方单位时蓄力 ──
        if (sk === 'blazeArcherCharge') {
            if (unit.blazeCharging || unit.blazeReleaseTurn) return false;
            const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
            if (enemies.length === 0) return false;
        }
        // ── 琴魔蓄力横行：有敌方单位时蓄力 ──
        if (sk === 'qinmoCharge') {
            if (unit.qinmoCharging || unit.qinmoReleaseTurn) return false;
            const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
            if (enemies.length === 0) return false;
        }

        // ── 影舞姬飞扇：先确认同列前方3格内确有可攻击敌人，避免空放后 awaitingGlide 残留卡死 AI 回合 ──
        if (sk === 'shadowFan') {
            const forward = getForwardDelta(side);
            const hasFanTarget = gameState.units.some(u =>
                u.side !== side && u.life > 0 && !u.isMirror && u.absoluteImmunityTurns <= 0 &&
                u.col === unit.col && (u.row - unit.row) * forward > 0 && (u.row - unit.row) * forward <= 3
            );
            if (!hasFanTarget) return false;
        }

        if (aiGameId !== myGameId) return false;
        // 四眼仔干扰：由 useSelectedUnitSkill 内部在「前置检查通过后」统一消费（会置 skillUsedThisTurn），
        // 这里不能先清 pending —— 否则技能会照常释放，而且下一轮循环还能再试一次。

        // 记录技能使用前的状态
        const skillUsedBefore = unit.skillUsedThisTurn;
        const skillCdBefore = unit.skillCooldown || 0;
        const chargesBefore = def.chargeField ? (unit[def.chargeField] || 0) : 0;

        await useSelectedUnitSkill(unit, sk);  // 传 sk（天鹅座可能是 skill2 雅歌/哀歌）
        await aiSleep(50);
        if (aiGameId !== myGameId) { clearSkillTarget(); return false; }  // 异步安全：await 后复查

        // 处理需要选目标的声明式技能
        let attempts = 0;
        while (gameState.awaitingSkillTarget && attempts < 8) {
            attempts++;
            if (aiGameId !== myGameId) { clearSkillTarget(); return false; }  // 异步安全：目标派发循环内每次迭代复查（M-1）
            const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
            if (!caster) { clearSkillTarget(); break; }
            const def = SKILL_DEFS[gameState.declarativeSkillName];
            if (!def) { clearSkillTarget(); break; }
            const mode = def.selectMode || "single";

            // confirm 模式：直接确认
            if (mode === "confirm" || (def.confirmButton && (def.targetType === "self" || def.targetType === "none"))) {
                await confirmDeclarativeSkill();
                break;
            }

            // grid 模式：选择一个格子
            if (mode === "grid" || def.targetType === "grid") {
                const cell = aiSelectGridCell(caster, def);
                if (cell) { await dispatchSkillTarget(caster, cell.row, cell.col, null); }
                else { clearSkillTarget(); break; }
                await aiSleep(30);
                break;
            }

            // twoStep 模式
            if (mode === "twoStep") {
                // v16.83：第二步再从候选里排除第一步已选目标（歌女换位等 step2 没有专门过滤，避免 AI 选回同一个目标来回空转）
                const _firstSel = (gameState.declarativeStep === 2) ? gameState.declarativeFirstTarget : null;
                let targetable = getSkillTargetableUnits(caster);
                if (_firstSel) targetable = targetable.filter(t => t.id !== _firstSel.id);
                if (targetable.length > 0) {
                    const target = aiSelectSkillTarget(caster, targetable);
                    if (target) { await dispatchSkillTarget(caster, target.row, target.col, target); }
                    // v16.83：AI 找不到合法目标时按「取消」收尾（回滚 skillUsedThisTurn），不白占本回合技能
                    else { finishDeclarativeAbort(caster, SKILL_CANCELLED, 'ai twoStep no valid target'); break; }
                } else { finishDeclarativeAbort(caster, SKILL_CANCELLED, 'ai twoStep no candidates'); break; }
                await aiSleep(30);
                if (gameState.awaitingSkillTarget && gameState.declarativeStep === 2 && def.step2?.type === "grid") {
                    const cell = aiSelectGridCell(caster, def);
                    if (cell) { await dispatchSkillTarget(caster, cell.row, cell.col, null); }
                    else { finishDeclarativeAbort(caster, SKILL_CANCELLED, 'ai twoStep grid no cell'); break; }
                    await aiSleep(30);
                    break;
                }
                // v16.83：第二步也是「选单位」时继续下一轮把第二个目标选完。
                // 原实现无条件 break —— 爱神共生死/歌女换位永远只选了第一步就放弃（白占本回合技能、绑不上）。
                if (gameState.awaitingSkillTarget && gameState.declarativeStep === 2) continue;
                break;
            }

            // multi 模式
            if (mode === "multi") {
                const targetable = getSkillTargetableUnits(caster);
                if (targetable.length > 0) {
                    let target = null;
                    // 显眼包嘲讽（多选敌方技能）：敌方有可锁定的显眼包且尚未选中时，优先选显眼包，保证所选目标中至少包含一个
                    if (def.targetType === "enemy") {
                        const selectedIds = gameState.declarativeSelected || [];
                        const hasTaunter = selectedIds.some(id => {
                            const su = gameState.units.find(x => x.id === id);
                            return su && su.cardName === "显眼包";
                        });
                        if (!hasTaunter) {
                            const taunters = targetable.filter(t => t.cardName === "显眼包");
                            if (taunters.length > 0) target = aiSelectSkillTarget(caster, taunters);
                        }
                    }
                    if (!target) target = aiSelectSkillTarget(caster, targetable);
                    if (target) { await dispatchSkillTarget(caster, target.row, target.col, target); }
                    else { break; }
                } else {
                    if (def.confirmButton || def.toggle) {
                        await confirmDeclarativeSkill();
                        break;
                    }
                    break;
                }
                await aiSleep(30);
                if ((def.confirmButton || def.toggle) && !gameState.awaitingSkillTarget) break;
                continue;
            }

            // single 模式（默认）
            const targetable = getSkillTargetableUnits(caster);
            if (targetable.length > 0) {
                const target = aiSelectSkillTarget(caster, targetable);
                if (target) { await dispatchSkillTarget(caster, target.row, target.col, target); }
                else { clearSkillTarget(); break; }
            } else { clearSkillTarget(); break; }
            await aiSleep(30);
            break;
        }
        if (aiGameId !== myGameId) { clearSkillTarget(); return false; }  // 异步安全：目标派发循环结束后复查

        // 尝试确认需要确认按钮的技能
        if (gameState.awaitingSkillTarget) {
            const def = SKILL_DEFS[gameState.declarativeSkillName];
            if (def && (def.confirmButton || (def.selectMode === "multi" && def.toggle))) {
                await confirmDeclarativeSkill();
            } else {
                clearSkillTarget();
            }
            renderUI();
        }
        // 影舞姬：技能收尾会产生滑步提示，AI 直接跳过滑步（避免 awaitingGlide 残留卡死 endTurn）
        if (gameState.awaitingGlide && (unit.cardName === "影舞姬")) {
            gameState.awaitingGlide = false;
            gameState.glideUnitId = null;
        }
        // 检测技能是否真正生效
        let skillActuallyUsed = unit.skillUsedThisTurn !== skillUsedBefore || (unit.skillCooldown || 0) !== skillCdBefore;
        // 强化普攻类技能：通过消耗次数检测
        if (def.isAttackSubstitute && def.chargeField) {
            const chargesAfter = (unit[def.chargeField] || 0);
            if (chargesAfter < chargesBefore) skillActuallyUsed = true;
        }
        if (!skillActuallyUsed) {
            unit._aiSkillTried = true;
            clearSkillTarget();
            return false;
        }
        unit._aiSkillTried = false;
        return true;
    }

    // ========== AI 放置卡牌阶段（升级版）==========
    // 先执行combo计划，再正常出牌
    async function aiPlaceCards(myGameId) {
        const side = aiSide;
        const cfg = aiCfg();

        // ── 费用规划 ──
        aiPlanMana(side);

        // ── 组合技检测 ──
        aiComboPlan = aiDetectCombos(side);

        // ── 执行combo计划 ──
        if (aiComboPlan && aiComboPlan.length > 0) {
            for (let combo of aiComboPlan) {
                if (aiGameId !== myGameId) return;
                if (combo.type === 'place_pair') {
                    // 武器商+三刀/双刀：先下武器商，再同格下连击单位
                    const firstCard = combo.first.card;
                    const secondCard = combo.second.card;
                    const firstCost = aiGetCardCost(side, firstCard);
                    const secondCost = aiGetCardCost(side, secondCard);
                    if (gameState.players[side].mana >= firstCost) {
                        // 找最佳位置（武器商优先放有连击单位同格的位置）
                        const pos = aiFindBestPlacement(side, firstCard);
                        if (pos) {
                            const idx = gameState.players[side].hand.indexOf(firstCard);
                            if (idx >= 0) {
                                gameState.selectedCardIdx = idx;
                                await placeUnit(side, firstCard, pos.row, pos.col, idx);
                                renderUI();
                                await aiSleep(300);
                            }
                        }
                    }
                    // 下第二个卡到同格
                    if (gameState.players[side].mana >= secondCost && combo.second.sameCell) {
                        const placedSmith = gameState.units.find(u => u.side === side && u.cardName === firstCard.name && u.life > 0);
                        if (placedSmith) {
                            // 找武器商所在格
                            const targetPos = { row: placedSmith.row, col: placedSmith.col };
                            // 检查能否放置
                            if (canAddUnit(targetPos.row, targetPos.col, side)) {
                                const idx2 = gameState.players[side].hand.indexOf(secondCard);
                                if (idx2 >= 0) {
                                    gameState.selectedCardIdx = idx2;
                                    await placeUnit(side, secondCard, targetPos.row, targetPos.col, idx2);
                                    renderUI();
                                    await aiSleep(300);
                                    addLog(trText(`🤖 连携：${firstCard.name}+${secondCard.name} 已连携`, `🤖 连携：${firstCard.name} + ${secondCard.name} combo`));
                                }
                            }
                        }
                    }
                } else if (combo.type === 'place_on_smith') {
                    // 场上已有武器商，下连击单位到同格
                    const smith = gameState.units.find(u => u.side === side && u.cardName === "武器商" && u.life > 0);
                    if (smith) {
                        const card = combo.card;
                        const cost = aiGetCardCost(side, card);
                        if (gameState.players[side].mana >= cost && canAddUnit(smith.row, smith.col, side)) {
                            const idx = gameState.players[side].hand.indexOf(card);
                            if (idx >= 0) {
                                gameState.selectedCardIdx = idx;
                                await placeUnit(side, card, smith.row, smith.col, idx);
                                renderUI();
                                await aiSleep(300);
                                addLog(trText(`🤖 连携：${card.name} 配合武器商`, `🤖 连携：${card.name} synergy Arms Dealer`));
                            }
                        }
                    }
                } else if (combo.type === 'place_first') {
                    // 费机优先下
                    const card = combo.card;
                    const cost = aiGetCardCost(side, card);
                    if (gameState.players[side].mana >= cost) {
                        const pos = aiFindBestPlacement(side, card);
                        if (pos) {
                            const idx = gameState.players[side].hand.indexOf(card);
                            if (idx >= 0) {
                                gameState.selectedCardIdx = idx;
                                await placeUnit(side, card, pos.row, pos.col, idx);
                                renderUI();
                                await aiSleep(300);
                                addLog(trText(`🤖 连携：先下${card.name}为后续高费做准备`, `🤖 连携：play first ${card.name} to prepare for later high-cost in preparation`));
                            }
                        }
                    }
                } else if (combo.type === 'bartender_buff') {
                    // 调酒师combo：下调酒师，后续在aiUseUnits中送酒
                    const card = combo.card;
                    const cost = aiGetCardCost(side, card);
                    if (gameState.players[side].mana >= cost) {
                        // 调酒师放在高攻单位旁边
                        let bestPos = null, bestScore = -Infinity;
                        const castleRow = getOwnCastleRow(side);
                        for (let c = 0; c < 3; c++) {
                            const r = castleRow;
                            if (!canAddUnit(r, c, side)) continue;
                            // 检查附近八格有无高攻友方
                            let nearbyAtk = 0;
                            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                                const allies = getUnitsAt(r + dr, c + dc).filter(u => u.side === side && u.dmgValue >= 2);
                                nearbyAtk += allies.length;
                            }
                            const score = nearbyAtk * 20 - getUnitsAt(r, c).length * 3;
                            if (score > bestScore) { bestScore = score; bestPos = {row: r, col: c}; }
                        }
                        if (bestPos) {
                            const idx = gameState.players[side].hand.indexOf(card);
                            if (idx >= 0) {
                                gameState.selectedCardIdx = idx;
                                await placeUnit(side, card, bestPos.row, bestPos.col, idx);
                                renderUI();
                                await aiSleep(300);
                                addLog(trText(`🤖 连携：调酒师就位，准备送酒`, `🤖 连携：Bartender in place, prepare serves wine`));
                            }
                        }
                    }
                } else if (combo.type === 'place_knight') {
                    // 针对重斧兵下骑士
                    const card = combo.card;
                    const cost = aiGetCardCost(side, card);
                    if (gameState.players[side].mana >= cost) {
                        const pos = aiFindBestPlacement(side, card);
                        if (pos) {
                            const idx = gameState.players[side].hand.indexOf(card);
                            if (idx >= 0) {
                                gameState.selectedCardIdx = idx;
                                await placeUnit(side, card, pos.row, pos.col, idx);
                                renderUI();
                                await aiSleep(300);
                                addLog(trText(`🤖 连携：骑士上场针对重斧兵`, `🤖 连携：Knight deploys to counter Heavy Axeman`));
                            }
                        }
                    }
                }
            }
        }

        // ── 正常出牌阶段 ──
        // 大师难度：使用费用组合规划（枚举最优出牌序列）
        if (aiIsMaster()) {
            aiMasterPlanCardSequence(side);
            aiReservedMana = aiMasterReservedMana;
        }
        let placed = true, safety = 0;
        while (placed && safety < 12) {
            placed = false; safety++;
            if (aiGameId !== myGameId) return;
            const hand = gameState.players[side].hand;
            const candidates = [];
            for (let i = 0; i < hand.length; i++) {
                const card = hand[i];
                if (card.name === "护盾" || card.name === "无中生有" || card.name === "鼠疫") continue;
                if (card.disabled) continue;
                // v18.97：憋费攒卡/忌惮玩家手牌——忍住不下低价值填充牌（hard+）
                if (typeof aiShouldHoldCard === 'function' && aiShouldHoldCard(side, card)) continue;
                // 嫉妒者：场上无其他可参考单位时无法放置，AI 跳过避免空耗
                if (card.name === "嫉妒者" && !gameState.units.some(u => u.life > 0 && u.cardName !== "嫉妒者" && !u.isMirror)) continue;
                const cost = aiGetCardCost(side, card);
                // 费用规划：预留费用时不花光
                const effectiveMana = gameState.players[side].mana - (cfg.manaPlan ? aiReservedMana : 0);
                if (effectiveMana < cost) continue;
                // 大师难度：使用情境化卡牌价值（诊断开关 __aiMasterHardCards 可退回普通卡牌价值）
                const useMasterCards = (aiIsMaster() || (typeof window !== 'undefined' && window.__aiMasterCards === true))
                    && window.__aiMasterHardCards !== true;
                const priority = useMasterCards
                    ? aiMasterCardValue(card, side, gameState.units.filter(u => u.side === side && u.life > 0))
                    : aiCardPlacePriority(card);
                candidates.push({ card, idx: i, cost, priority });
            }
            candidates.sort((a, b) => b.priority - a.priority);
            for (let { card, idx, cost } of candidates) {
                if (aiGameId !== myGameId) return;
                const pos = aiFindBestPlacement(side, card);
                if (pos) {
                    gameState.selectedCardIdx = idx;
                    await placeUnit(side, card, pos.row, pos.col, idx);
                    renderUI();
                    placed = true;
                    await aiSleep(300);
                    break;
                }
            }
        }
        // AI 使用无中生有（手牌未满时）
        if (aiGameId !== myGameId) return;
        const wuzhongIdx = gameState.players[side].hand.findIndex(c => c.name === "无中生有" && !c.disabled);
        if (wuzhongIdx >= 0) {
            const wCost = aiGetCardCost(side, gameState.players[side].hand[wuzhongIdx]);
            if (gameState.players[side].mana >= wCost && gameState.players[side].hand.length <= gameState.players[side].handMax - 1) { // 手牌 5 张时也可用（useWuzhong 内置溢出弃牌兜底）
                if (aiDifficulty !== 'easy' || Math.random() < 0.5) {
                    try { await useWuzhong(side, wuzhongIdx); renderUI(); await aiSleep(300); } catch(e) {}
                }
            }
        }
        // AI 使用鼠疫（有敌方单位可感染时）
        if (aiGameId !== myGameId) return;
        const plagueIdx = gameState.players[side].hand.findIndex(c => c.name === "鼠疫" && !c.disabled);
        if (plagueIdx >= 0) {
            const pCost = aiGetCardCost(side, gameState.players[side].hand[plagueIdx]);
            if (gameState.players[side].mana >= pCost) {
                let bestCell = null, bestCount = 0;
                for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                    const enemies = getUnitsAt(r, c).filter(u => u.side !== side && !u.plagueInfected && u.life > 0 && !isPisces(u));
                    if (enemies.length > bestCount) { bestCount = enemies.length; bestCell = {row: r, col: c}; }
                }
                if (bestCell && bestCount >= 1) {
                    if (aiDifficulty !== 'easy' || bestCount >= 2) {
                        try {
                            usePlague(side, plagueIdx);
                            if (!applyPlagueCell(bestCell.row, bestCell.col)) { clearSkillTarget(); }
                            renderUI();
                            await aiSleep(300);
                        } catch(e) { clearSkillTarget(); }
                    }
                }
            }
        }
    }

    // v18.01：这些技能的收益发生在「本次普攻之前」——自增益/标记/强化普攻/先手控制。
    // 不包含蓄力类（炽炎/琴魔/摩托）：蓄力会占用本回合攻击，需按局势评估，不能一律先放。
    const AI_PRE_ATTACK_SKILLS = new Set([
        'hypnotistStun',    // 催眠师：0 攻，先手眩晕再做别的行动
        'fireGodEmpower',   // 火神：强化后普攻变 AOE/射程 3
        'roseOath',         // 蔷薇：盟誓后普攻 +1 物伤/回血
        'savageWill',       // 鞑靼：野蛮意志后攻击转护盾
        'shaLinBind',       // 纱琳：先定身/增伤，再普攻
        'zhanYueSkill',     // 斩月：先标记/斩杀，再普攻
        'spearmanThrust',   // 标枪手：有强化普攻时必须先突刺
        'starFall',         // 占星师：先布置星坠，再普攻
        'magicArrowSkill',  // 魔矢人：先标记增伤，再普攻
        'drummerBuff'       // 鼓手：v18.89 起有 1 攻，仍先鼓舞团队再普攻，避免只顾自己打 1 点
    ]);
    // v18.21：斯巴达先走位再盾击——单独处理，避免 AI_PRE_ATTACK_SKILLS 在移动前先加盾。
    // 盾击覆盖「所在格 + 正前方一格」；移动到能覆盖更多敌人的格子后再放。
    // v18.02：这些单位的普攻是位置型 AOE，先前进一格可能多覆盖目标；
    // 只做「向前 1 格」预移动（斯巴达的普攻是 range2 单体选择，不是 AOE，由 aiTrySpartanBashMove 单独处理）。
    const AI_PRE_ATTACK_MOVE_UNITS = new Set(['剑客', '鞑靼', '旋斧人']);

    function aiAoeCells(unit, row, col) {
        const cells = [];
        const fwd = getForwardDelta(unit.side);
        if (unit.cardName === '剑客') {
            cells.push({ row, col });  // v18.95：剑客 AOE 包含自身所在格
            for (let d = 1; d <= (unit.range || 2); d++) cells.push({ row: row + fwd * d, col });
        } else if (unit.cardName === '鞑靼') {
            cells.push({ row, col }, { row: row + fwd, col }, { row: row + fwd * 2, col });
        } else if (unit.cardName === '旋斧人') {
            for (let r = row - 1; r <= row + 1; r++) for (let c = col - 1; c <= col + 1; c++) cells.push({ row: r, col: c });
        }
        return cells.filter(p => p.row >= 0 && p.row <= 4 && p.col >= 0 && p.col <= 2);
    }

    function aiAoeScore(unit, row, col) {
        const cells = aiAoeCells(unit, row, col);
        if (!cells.length) return -Infinity;
        let score = 0;
        for (const e of gameState.units) {
            if (!e || e.side === unit.side || e.life <= 0 || e.isMirror) continue;
            if (!cells.some(p => p.row === e.row && p.col === e.col)) continue;
            const dmg = aiEstimateDamage(unit, e);
            score += Math.min(dmg, e.life) + (dmg >= e.life ? 30 : 0) + (e.bountyLevel || 0) * 12;
        }
        return score;
    }

    async function aiTryAoeMoveThenAttack(unit, myGameId) {
        if (!unit || !AI_PRE_ATTACK_MOVE_UNITS.has(unit.cardName)) return false;
        if (unit.moved || (unit.movesLeftThisTurn || 0) <= 0 || (unit.attacksLeftThisTurn || 0) <= 0) return false;
        const forward = getForwardDelta(unit.side);
        const tr = unit.row + forward;
        if (tr < 0 || tr > 4) return false;
        if (unit.side === SIDE_PLAYER0 ? tr < 1 : tr > 3) return false;  // 不能进敌方城池行
        if (!canAddUnit(tr, unit.col, unit.side)) return false;
        if (hasBlockingEnemyAt(tr, unit.col, unit.side, unit)) return false;
        const before = aiAoeScore(unit, unit.row, unit.col);
        const after = aiAoeScore(unit, tr, unit.col);
        if (!(after > before)) return false;
        const afterCells = aiAoeCells(unit, tr, unit.col);
        const targets = gameState.units.filter(e => e.side !== unit.side && e.life > 0 && !e.isMirror
            && afterCells.some(p => p.row === e.row && p.col === e.col));
        if (!targets.length) return false;
        targets.sort((a, b) => aiEvaluateThreat(b, unit.side) - aiEvaluateThreat(a, unit.side));
        if (aiGameId !== myGameId) return false;
        if (!await tryMoveUnit(unit, tr, unit.col)) return false;
        if (aiGameId !== myGameId) return false;
        return await aiTryAttack(unit, myGameId, { preferredTarget: targets[0] });
    }

    // v18.21：斯巴达先走位，使「所在格 + 正前方一格」覆盖更多敌人，再盾击眩晕，最后普攻。
    // v18.39：评分从「只看盾击命中」升级为「盾击 + 本回合普攻」的合计收益：
    //   旧评分对 1 血目标有 +18 斩杀奖励，却几乎不评估眩晕/多目标/普攻 AOE/普攻减 CD，
    //   导致 AI 为了秒一个 1 血水瓶座，放弃「左路盾击+普攻双杀并减 CD」而移动到中路。
    function spartanBashCells(unit, row, col) {
        const forward = getForwardDelta(unit.side);
        return [{ row, col }, { row: row + forward, col }];
    }
    // 斯巴达普攻范围：自身格 + 正前方 2 格（range 2）
    function spartanAttackCells(unit, row, col) {
        const forward = getForwardDelta(unit.side);
        return [{ row, col }, { row: row + forward, col }, { row: row + forward * 2, col }]
            .filter(p => p.row >= 0 && p.row <= 4 && p.col >= 0 && p.col <= 2);
    }
    function spartanCellScore(unit, row, col) {
        const bashCells = spartanBashCells(unit, row, col);
        const attackCells = spartanAttackCells(unit, row, col);
        const canAttack = (unit.attacksLeftThisTurn || 0) > 0;
        const isIn = (cells, e) => cells.some(p => p.row === e.row && p.col === e.col);

        // 盾击是「自身格 + 正前方一格」AOE；普攻是 range2 的单体选择（可打自身格/前1/前2格），
        // 不是 AOE——这里只计一个最佳普攻目标，避免高估普攻收益。
        const bashTargets = [];
        const attackCandidates = [];
        for (const enemy of gameState.units) {
            if (!enemy || enemy.side === unit.side || enemy.life <= 0 || enemy.isMirror) continue;
            const inBash = isIn(bashCells, enemy);
            const inAttack = canAttack && isIn(attackCells, enemy);
            if (inBash) bashTargets.push(enemy);
            // 已被盾击 1 伤直接打死的目标，普攻无法再选它
            if (inAttack && !(inBash && enemy.life <= 1)) attackCandidates.push(enemy);
        }
        let bestAttackTarget = null;
        let bestAttackValue = -Infinity;
        for (const enemy of attackCandidates) {
            const dmg = Math.max(0, aiEstimateDamage(unit, enemy));
            const threat = aiEvaluateThreat(enemy, unit.side);
            const value = Math.min(dmg, enemy.life) * 1.5 + (dmg >= enemy.life ? 15 : 0) + Math.min(30, threat) * 0.1;
            if (value > bestAttackValue) { bestAttackValue = value; bestAttackTarget = enemy; }
        }

        let score = 0;
        for (const enemy of bashTargets) {
            const threat = aiEvaluateThreat(enemy, unit.side);
            const isAttackTarget = bestAttackTarget && bestAttackTarget.id === enemy.id;
            const attackDmg = isAttackTarget ? Math.max(0, aiEstimateDamage(unit, enemy)) : 0;
            const totalDmg = 1 + attackDmg;  // 盾击 1 法伤 + 可能的普攻
            if (totalDmg >= enemy.life) {
                // 盾击（+普攻）合计可击杀：不再计控制
                score += 15 + Math.min(30, threat) * 0.2;
                if (enemy.bountyLevel) score += enemy.bountyLevel * 6;
            } else {
                let control = 10 + Math.min(40, threat) * 0.5;
                if ((enemy.dmgValue || 0) >= 2 || aiUnitRange(enemy) >= 2) control += 5;
                if ((enemy.stun || 0) > 0) control *= 0.35;  // 已眩晕：只算伤害
                score += control;
                score += Math.min(totalDmg, enemy.life) * 1.2;
                if (enemy.bountyLevel) score += enemy.bountyLevel * 4;
            }
        }
        // 普攻打到「不在盾击范围内」的敌人（例如正前方第 2 格）
        if (bestAttackTarget && !bashTargets.includes(bestAttackTarget)) {
            const enemy = bestAttackTarget;
            const threat = aiEvaluateThreat(enemy, unit.side);
            const dmg = Math.max(0, aiEstimateDamage(unit, enemy));
            if (dmg >= enemy.life) {
                score += 15 + Math.min(30, threat) * 0.2;
                if (enemy.bountyLevel) score += enemy.bountyLevel * 6;
            } else {
                score += Math.min(dmg, enemy.life) * 1.2;
                if (enemy.bountyLevel) score += enemy.bountyLevel * 4;
            }
        }
        if (bashTargets.length >= 2) score += (bashTargets.length - 1) * 8;  // 多目标控制奖励
        if (bestAttackTarget) score += 6;  // 普攻命中可减 1 小回合技能冷却
        return score;
    }

    // v18.47：斯巴达的「盾击 + 移动 + 普攻」顺序规划。
    // 约束：一回合最多移动 1 格；盾击不消耗攻击次数；普攻是 range2 单体，不眩晕。
    // 令 S=起点、D=移动终点，盾击位置 B 与普攻位置 A 只能是 S/D：
    //   B=S,A=S：原地盾击+普攻（之后若还有移动次数可再走位）
    //   B=D,A=D：先移动，再盾击+普攻
    //   B=S,A=D：先盾击 → 移动 → 普攻
    //   B=D,A=S：先普攻 → 移动 → 盾击
    // 盾击/普攻的先后不影响最终伤害/眩晕（两者都会结算），所以只需枚举 B/A 组合并选择最优执行顺序。
    function spartanBashDamageTo(enemy) {
        let d = 1;
        d = Math.max(0, d - (enemy.magicShieldValue || 0) - (enemy.shieldValue || 0));
        return d;
    }
    function spartanBashControlValue(enemy, unit) {
        if (typeof isControlImmune === 'function' && isControlImmune(enemy, { type: 'stun', turns: 2 })) return 0;
        let v = 10 + Math.min(40, aiEvaluateThreat(enemy, unit.side)) * 0.5;
        if ((enemy.dmgValue || 0) >= 2 || aiUnitRange(enemy) >= 2) v += 5;
        if ((enemy.stun || 0) > 0) v *= 0.35;  // 已眩晕：只算伤害
        return v;
    }
    function spartanAttackCandidates(unit, attackPos) {
        const cells = spartanAttackCells(unit, attackPos.row, attackPos.col);
        return gameState.units.filter(e => e && e.side !== unit.side && e.life > 0 && !e.isMirror
            && cells.some(c => c.row === e.row && c.col === e.col));
    }
    function spartanCombatScore(unit, bashPos, attackPos, attackTarget) {
        const bashCells = spartanBashCells(unit, bashPos.row, bashPos.col);
        const target = attackTarget || null;
        let score = 0;
        let bashCount = 0;
        for (const e of gameState.units) {
            if (!e || e.side === unit.side || e.life <= 0 || e.isMirror) continue;
            const inBash = bashCells.some(c => c.row === e.row && c.col === e.col);
            const isTarget = !!target && target.id === e.id;
            if (!inBash && !isTarget) continue;
            if (inBash) bashCount++;
            const bashDmg = inBash ? spartanBashDamageTo(e) : 0;
            let attackDmg = 0;
            if (isTarget) {
                const pseudo = { ...unit, row: attackPos.row, col: attackPos.col, attacksLeftThisTurn: 1 };
                attackDmg = Math.max(0, aiEstimateDamage(pseudo, e));
            }
            const total = bashDmg + attackDmg;
            const threat = aiEvaluateThreat(e, unit.side);
            if (total >= e.life) {
                score += 15 + Math.min(30, threat) * 0.2;
                if (e.bountyLevel) score += e.bountyLevel * 6;
            } else {
                if (inBash) score += spartanBashControlValue(e, unit);
                score += Math.min(total, e.life) * 1.2;
                if (e.bountyLevel) score += e.bountyLevel * 4;
            }
        }
        if (bashCount >= 2) score += (bashCount - 1) * 8;
        if (target) score += 6;  // 普攻减 1 小回合技能冷却
        return score;
    }
    function spartanCombatPlan(unit, bashPos, attackPos) {
        const bashCells = spartanBashCells(unit, bashPos.row, bashPos.col);
        const bashKills = new Set();
        for (const e of gameState.units) {
            if (!e || e.side === unit.side || e.life <= 0 || e.isMirror) continue;
            if (bashCells.some(c => c.row === e.row && c.col === e.col) && spartanBashDamageTo(e) >= e.life) bashKills.add(e.id);
        }
        let bestTarget = null;
        let bestScore = spartanCombatScore(unit, bashPos, attackPos, null);
        for (const e of spartanAttackCandidates(unit, attackPos)) {
            if (bashKills.has(e.id)) continue;  // 盾击已能打死，普攻应换目标/保留
            const score = spartanCombatScore(unit, bashPos, attackPos, e);
            if (score > bestScore + 0.01) { bestScore = score; bestTarget = e; }
        }
        return { score: bestScore, bashPos: { ...bashPos }, attackPos: { ...attackPos }, attackTarget: bestTarget };
    }
    function spartanMoveDestinations(unit) {
        const out = [{ row: unit.row, col: unit.col }];
        if (unit.moved || (unit.movesLeftThisTurn || 0) <= 0) return out;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nr = unit.row + dr, nc = unit.col + dc;
            if (nr < 0 || nr > 4 || nc < 0 || nc > 2) continue;
            if (unit.side === SIDE_PLAYER0 ? nr < 1 : nr > 3) continue;
            if (unit.shaLinBindTurn > 0 && (nr !== unit.shaLinBindRow || nc !== unit.shaLinBindCol)) continue;
            if (!canAddUnit(nr, nc, unit.side) || hasBlockingEnemyAt(nr, nc, unit.side, unit)) continue;
            out.push({ row: nr, col: nc });
        }
        return out;
    }
    function bestSpartanTurnPlan(unit) {
        if (!unit) return null;
        const S = { row: unit.row, col: unit.col };
        const plans = [];
        const stay = spartanCombatPlan(unit, S, S);
        stay.moveDest = S; stay.order = 'stay';
        plans.push(stay);
        if (!unit.moved && (unit.movesLeftThisTurn || 0) > 0) {
            for (const D of spartanMoveDestinations(unit)) {
                if (D.row === S.row && D.col === S.col) continue;
                const moveFirst = spartanCombatPlan(unit, D, D);
                moveFirst.moveDest = D; moveFirst.order = 'move-bash-attack';
                plans.push(moveFirst);
                const bashFirst = spartanCombatPlan(unit, S, D);
                bashFirst.moveDest = D; bashFirst.order = 'bash-move-attack';
                plans.push(bashFirst);
                const attackFirst = spartanCombatPlan(unit, D, S);
                attackFirst.moveDest = D; attackFirst.order = 'attack-move-bash';
                plans.push(attackFirst);
            }
        }
        let best = null;
        for (const p of plans) {
            if (!best || p.score > best.score + 0.01) best = p;
        }
        return best;
    }

    async function aiTrySpartanBashMove(unit, myGameId) {
        if (!unit || unit.cardName !== "斯巴达") return false;
        if (unit.skillUsedThisTurn || unit.silenced > 0 || unit.skillCooldown > 0 || (unit.eagleEyeTurns || 0) > 0) return false;
        const plan = bestSpartanTurnPlan(unit);
        if (!plan) return false;
        const S = { row: unit.row, col: unit.col };
        const gameAlive = () => aiGameId === myGameId;
        let bashDone = false, attackDone = false, moveDone = false;
        let actualAttackPos = plan.attackPos;
        const bashAt = async () => {
            if (bashDone || !gameAlive()) return false;
            bashDone = true;
            return await aiTrySkill(unit, myGameId);
        };
        const moveTo = async (dest) => {
            if (moveDone || !gameAlive()) return false;
            moveDone = true;
            if (!dest || (dest.row === unit.row && dest.col === unit.col)) return true;
            return await tryMoveUnit(unit, dest.row, dest.col);
        };
        const attackFrom = async (pos) => {
            if (attackDone || !gameAlive()) return false;
            attackDone = true;
            const useTarget = plan.attackTarget && pos
                && pos.row === plan.attackPos.row && pos.col === plan.attackPos.col
                ? plan.attackTarget : null;
            return await aiTryAttack(unit, myGameId, useTarget ? { preferredTarget: useTarget } : {});
        };
        let acted = false;

        if (plan.order === 'move-bash-attack') {
            const moved = await moveTo(plan.moveDest);
            if (moved) { actualAttackPos = { row: unit.row, col: unit.col }; acted = true; }
            else { actualAttackPos = S; }
            if (await bashAt()) acted = true;
            if (await attackFrom(actualAttackPos)) acted = true;
        } else if (plan.order === 'bash-move-attack') {
            if (await bashAt()) acted = true;
            const moved = await moveTo(plan.moveDest);
            actualAttackPos = moved ? { row: unit.row, col: unit.col } : S;
            if (await attackFrom(actualAttackPos)) acted = true;
        } else if (plan.order === 'attack-move-bash') {
            actualAttackPos = S;
            if (await attackFrom(actualAttackPos)) acted = true;
            const moved = await moveTo(plan.moveDest);
            if (moved) acted = true;
            if (await bashAt()) acted = true;
        } else {
            actualAttackPos = S;
            if (await bashAt()) acted = true;
            if (await attackFrom(actualAttackPos)) acted = true;
            // 原地盾击/普攻后若还有移动次数，用默认移动 AI 做一次收尾走位（不改变本回合已结算的伤害/眩晕）
            if (gameAlive() && !unit.moved && (unit.movesLeftThisTurn || 0) > 0) {
                if (await aiTryMove(unit, myGameId)) acted = true;
            }
        }
        return acted;
    }

    // ========== AI 使用单位阶段 ==========
    // 常规顺序：技能 → 攻击 → 移动。成功一个立即返回 true（外层每轮重排）。
    // 也用作大师行动表「一条都执行不了」时的兜底，避免整回合空转。
    async function aiTryUnitsSequential(side, myGameId) {
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        myUnits.sort((a, b) => {
            const aCan = (a.attacksLeftThisTurn > 0 || (!a.moved && ((a.movesLeftThisTurn || 0) > 0 || (a.cardName === "风女" && a.windGirlFreeMoveAvailable && !a.windGirlFreeMoveUsed)))) && a.stun === 0 && !a.isCharging && !a.superCharging && !a.isSweepCharging && !a.motCharging;
            const bCan = (b.attacksLeftThisTurn > 0 || (!b.moved && ((b.movesLeftThisTurn || 0) > 0 || (b.cardName === "风女" && b.windGirlFreeMoveAvailable && !b.windGirlFreeMoveUsed)))) && b.stun === 0 && !b.isCharging && !b.superCharging && !b.isSweepCharging && !b.motCharging;
            if (aCan && !bCan) return -1;
            if (!aCan && bCan) return 1;
            return b.dmgValue - a.dmgValue;
        });
        for (let unit of myUnits) {
            if (aiGameId !== myGameId) return false;
            if (unit.stun > 0 || unit.isCharging || unit.superCharging || unit.isSweepCharging || unit.motCharging) continue;
            // v18.21：斯巴达先走到能多罩住敌人的位置，再盾击，再普攻。
            if (unit.cardName === "斯巴达") {
                if (await aiTrySpartanBashMove(unit, myGameId)) { await aiSleep(300); return true; }
            }
            // 技能（骑士优先：秒杀应先用技能再普攻，否则普攻消耗攻击次数后秒杀 preCheck 拒绝）
            {
                const _cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
                const _skDef = _cardDef && _cardDef.skill ? SKILL_DEFS[_cardDef.skill] : null;
                const _ignoresBlind = _skDef && _skDef.ignoresBlind;
                const trySkillFirst = _cardDef && unit.attacksLeftThisTurn > 0 && (
                    (_cardDef.skill === 'knightExecute' && !unit.knightSkillUsed)
                    || AI_PRE_ATTACK_SKILLS.has(_cardDef.skill)
                );
                if (trySkillFirst || unit.attacksLeftThisTurn <= 0) {
                    if (!unit.skillUsedThisTurn && !unit._aiSkillTried && unit.silenced <= 0 && unit.skillCooldown <= 0 && ((unit.eagleEyeTurns || 0) <= 0 || !!_ignoresBlind)) {
                        if (await aiTrySkill(unit, myGameId)) { await aiSleep(300); return true; }
                    }
                }
            }
            if (aiGameId !== myGameId) return false;
            // v18.02：剑客类 AOE 单位先判断「前进 1 格后是否多覆盖目标」，值得则先走再打
            if (AI_PRE_ATTACK_MOVE_UNITS.has(unit.cardName)) {
                if (await aiTryAoeMoveThenAttack(unit, myGameId)) { await aiSleep(300); return true; }
            }
            if (aiGameId !== myGameId) return false;
            // 攻击（琴魔/炽炎射手蓄力中或琴魔释放回合不能攻击）
            const cantAttackNonMaster = unit.qinmoCharging || unit.qinmoReleaseTurn || unit.blazeCharging;
            if (!cantAttackNonMaster && unit.attacksLeftThisTurn > 0) {
                if (await aiTryAttack(unit, myGameId)) { await aiSleep(300); return true; }
            }
            if (aiGameId !== myGameId) return false;
            // 骑士秒杀未用且仍有攻击次数：普攻后补一次技能尝试
            {
                const _cardDef2 = CARD_LIBRARY.find(c => c.name === unit.cardName);
                if (_cardDef2 && _cardDef2.skill === 'knightExecute' && !unit.knightSkillUsed && unit.attacksLeftThisTurn > 0) {
                    if (!unit.skillUsedThisTurn && !unit._aiSkillTried && unit.silenced <= 0 && unit.skillCooldown <= 0 && ((unit.eagleEyeTurns || 0) <= 0)) {
                        if (await aiTrySkill(unit, myGameId)) { await aiSleep(300); return true; }
                    }
                }
            }
            if (aiGameId !== myGameId) return false;
            // 移动
            if (!unit.moved && ((unit.movesLeftThisTurn || 0) > 0 || (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed))) {
                if (await aiTryMove(unit, myGameId)) { await aiSleep(200); return true; }
            }
        }
        return false;
    }

    async function aiUseUnits(myGameId) {
        const side = aiSide;
        let acted = true, iter = 0;
        while (acted && iter < 35) {
            acted = false; iter++;
            if (aiGameId !== myGameId) return;

            // ── 大师全局行动优化：评估所有单位所有行动，按价值排序执行，每步重新评估 ──
            // v17.89 诊断开关：window.__aiMasterSequential=true 时让 master 走常规单位循环（AI基准旧结论：常规循环+大师参数明显强于大师行动表）
            if (aiIsMaster() && window.__aiMasterSequential !== true) {
                const actions = aiMasterEvaluateAllActions(side);
                let found = false;
                for (let act of actions) {
                    if (aiGameId !== myGameId) return;
                    const unit = act.unit;
                    if (unit.life <= 0 || unit.stun > 0 || unit.isCharging || unit.superCharging || unit.isSweepCharging || unit.motCharging) continue;
                    let success = false;
                    if (act.type === 'skill') {
                        success = await aiTrySkill(unit, myGameId);
                    } else if (act.type === 'attack' && unit.attacksLeftThisTurn > 0) {
                        // v17.89 Batch 1：只对「评分已判定能击杀」的目标强制一致性；普通消耗/攻城仍让执行层临场选择，
                        // 避免上一轮全量强制目标导致 master 胜率下降。A/B 可设 window.__aiBatch1=false 关闭。
                        const killTarget = aiBatch1Enabled() && act.target && aiEstimateDamage(unit, act.target) >= act.target.life ? act.target : null;
                        success = await aiTryAttack(unit, myGameId, { preferredTarget: killTarget, forceBase: act.base });
                    } else if (act.type === 'move' && !unit.moved && ((unit.movesLeftThisTurn || 0) > 0 || (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed))) {
                        success = await aiTryMove(unit, myGameId);
                    }
                    if (success) {
                        acted = true; found = true;
                        await aiSleep(300);
                        break; // 每步重新评估（懂得变通）
                    }
                }
                if (found) continue;
                // v17.35：行动表里一条都执行不了时不能直接结束回合（旧实现 break，master 整回合空转）。
                // 退回常规顺序逐单位尝试：有单位能动就一定动，避免「评估更聪明、出手更少」。
                if (await aiTryUnitsSequential(side, myGameId)) acted = true;
                continue;
            }

            // ── 常规路径（非大师难度）：按固定顺序遍历单位 ──
            if (await aiTryUnitsSequential(side, myGameId)) acted = true;
        }
    }

    // ========== AI 回合主函数 ==========
    async function aiTakeTurn(myGameId) {
        if (aiGameId !== myGameId || gameState.turn !== aiSide) return;
        aiActing = true;

        // ── 重置 AI 内部状态 ──
        aiFocusTargetId = null;
        aiComboPlan = null;
        aiReservedMana = 0;
        aiSkipAttackIds = new Set();
        gameState.units.forEach(u => { u._aiSkillTried = false; });

        // 整个 AI 回合（含大师策略初始化与首次渲染）纳入 try：任何异常都进入兜底强制切回合，
        // 避免异常导致 aiActing 未管理 / 回合永久卡在 AI 侧（玩家可误操作 AI 单位、界面无"思考中"）
        try {
            // ── 大师策略引擎初始化：检测阶段/节奏/策略，分析敌方 ──
            if (aiIsMaster()) {
                aiMasterSelectStrategy(aiSide);
                // v16.36：策略枚举汉化（原样输出 opening/even/tempo 等内部英文值到中文日志）
                const zhPhase = ({ opening: '开局', midgame: '中期', endgame: '残局' })[aiMasterPhase] || aiMasterPhase;
                const zhTempo = ({ ahead: '优势', even: '均势', behind: '劣势' })[aiMasterTempoState] || aiMasterTempoState;
                const zhMode = ({ tempo: '节奏', aggro: '强攻', control: '控制', race: '竞速', defend: '防守' })[aiMasterMode] || aiMasterMode;
                addLog(trText(`🤖 👑 大师策略：${zhPhase} / ${zhTempo} / ${zhMode}`, `🤖 👑 master strategy: ${aiMasterPhase} / ${aiMasterTempoState} / ${aiMasterMode}`));
            }

            renderUI();
            await aiSleep(600);
            if (aiGameId !== myGameId) return;
            await aiPlaceCards(myGameId);
            if (aiGameId !== myGameId) return;
            // 装备购买阶段（出牌后、使用单位前）
            await aiUseEquipment(myGameId);
            if (aiGameId !== myGameId) return;
            // AI 自动激活装备主动技能（碎镜等）
            aiActivateEquipmentSkills(aiSide);
            // v17.91 Batch 2：master/expert 回合开始规划终局攻城/击杀分配
            if (aiIsMasterTier()) aiMasterPlusBeginTurn(aiSide);
            // v17.93 Batch 4：master/expert 回合级攻击分配
            if (aiMasterPlannerEnabled()) aiMasterPlannerBeginTurn(aiSide);
            // v17.94 Batch 5：回合级战略模式（race=推进拆城 / trade=换血）
            aiMasterPlanMode = aiMasterStrategyEnabled() ? aiMasterPlanSelect(aiSide) : 'trade';
            await aiUseUnits(myGameId);
            if (aiGameId !== myGameId) return;
            renderUI();
            await aiSleep(400);
            if (aiGameId !== myGameId) return;
            // 清除残留状态
            clearSkillTarget();
            gameState.selectedCardIdx = -1;
            gameState.selectedUnitId = null;
            // v16.45：aiActing 保持到 endTurn 内部——AI 自己的预牌/弃牌/确认仍需自动完成；
            // 切到人类回合时由 startTurn 顶部的「人类回合先释放 AI 锁」统一收尾。
            await endTurn();
            // v18.41：endTurn 被残留弹窗/等待态拦住时不会切回合；强制收尾，避免 AI 侧卡死
            if (aiGameId === myGameId && typeof aiSide === 'number' && gameState.turn === aiSide
                && typeof forceEndStuckAITurn === 'function') {
                await forceEndStuckAITurn('endTurn 未切换回合');
            }
        } catch(e) {
            console.error('AI 回合执行错误:', e);
            clearSkillTarget();
            gameState.selectedCardIdx = -1;
            gameState.selectedUnitId = null;
            // 兜底：异常也强制过回合，避免回合永久卡在 AI 侧。
            // 注意：AI 回合执行期间 aiActing 恒为 true，原 `!aiActing` 条件永假导致兜底从不触发，
            // 回合会卡在 AI 侧且 aiActing 被 finally 重置为 false → 玩家可误操作 AI 单位、界面无"思考中"
            try {
                if (aiGameId === myGameId && gameState.turn === aiSide) {
                    // v18.41：统一走强制收尾（清残留弹窗/等待态后再 endTurn）
                    if (typeof forceEndStuckAITurn === 'function') {
                        await forceEndStuckAITurn('AI 回合执行异常: ' + (e && e.message ? e.message : e));
                    } else {
                        // v16.45：异常兜底也保持 AI 锁到 endTurn 内部，人类回合由 startTurn 顶部释放
                        await endTurn();
                    }
                }
            } catch(e2) {
                console.error('AI 回合兜底结束回合也失败:', e2);
                // 先清除 AI 方的 nerdJam，再切换回合（原实现先切 turn 再按 gameState.turn 清除，清的是对方回合的状态）
                gameState.nerdJamPending[aiSide] = false;
                gameState.turn = 1 - aiSide;
                gameState.selectedCardIdx = -1;
                gameState.selectedUnitId = null;
                renderUI();
            }
        } finally {
            if (aiGameId === myGameId) {
                aiActing = false;
                renderUI();
            }
        }
    }

    // ==================== AI 对战核心逻辑结束 ====================
