// ========== 技能目标系统（全声明式） ==========
// getSkillTargetableUnits：判断技能合法目标（统一走 declarative 路径）
// handleCellClick：单元格点击处理（技能目标/放置手牌/移动单位/攻击城池）
// SKILL_TARGET_HANDLERS：仅保留 declarative + 蓄力攻击（axeman/heavyAxeman/crossbow）
// dispatchSkillTarget：技能目标分发器

// --- 目标判定 & 点击处理 ---

    // ========== 技能目标过滤（唯一实现，v16.30） ==========
    // 背景：`getSkillTargetableUnits`（高亮/AI 预检）与 `handleDeclarativeSingle`（实际点击校验）原先各写一套，
    // 后者漏了 frontOrSelf / nearestOnly / minDmgValue / notMarked —— 于是「金牛座天罚」能点全场任意敌人、
    // 「魔矢人」能点最远的敌人（卡面要求最近的敌方），高亮不亮但点得中。现在两处共用本函数，避免再次漂移。
    // 返回 { ok, reason }：reason 用于点击时给玩家的提示。
    // v16.42：声明式技能统一的异常/取消收尾。
    // 取消（SKILL_CANCELLED）属于「玩家主动放弃」：必须回滚 skillUsedThisTurn（否则本回合不能再选，v16.32 的
    // 「技能可重选」实际做不到），且不打印 console.error（原先会把哨兵对象打成 `{}`）。
    function finishDeclarativeAbort(caster, e, tag) {
        if (e === SKILL_CANCELLED) {
            if (caster) caster.skillUsedThisTurn = false;
            clearSkillTarget();
            renderUI();
            return true;
        }
        console.error(tag, e);
        clearSkillTarget();
        renderUI();
        return false;
    }

    // v16.44：双鱼座可与敌方同格 → 一格内可能出现多个敌方。
    // 点格子（而不是点具体单位）时优先选「非双鱼座」的可命中目标，避免自动选中无法命中的双鱼座。
    function findEnemyAt(row, col, side) {
        const list = getUnitsAt(row, col).filter(u => u.side !== side && u.life > 0);
        return list.find(u => !isPisces(u)) || list[0] || null;
    }

    // v16.63：蓄力攻击（斧兵/重斧兵/弩手）解析点击格目标时排除双鱼座（不可选中单位）——
    // 否则「城池内只有双鱼座」时点击城池格会被解析成蓄力单位目标，而不是攻击本体。
    function findChargeEnemyAt(row, col, side) {
        return getUnitsAt(row, col).find(u => u.side !== side && u.life > 0 && !isPisces(u)) || null;
    }

    function skillTargetFilterOk(caster, filter, unit) {
        if (!filter) return { ok: true };
        const fail = (reason) => ({ ok: false, reason: reason });
        // v16.42：不可被位移的单位不能作为「位移类技能」的目标（驮起/拉人/换位等），
        // quiet 判定避免每次高亮渲染都往战报里刷「免疫位移」。
        if (filter.notDisplacementImmune && isDisplacementImmune(unit, caster, true)) return fail(trText(`${unit.cardName} 不可被位移`, `${unit.cardName} cannot be displaced`));
        if (filter.sameColumn && unit.col !== caster.col) return fail(trText('目标必须与施法者同列！', 'target must share the caster column'));
        if (filter.attackedOnly && !(gameState.attackedEnemyIds || []).includes(unit.id)) return fail(trText('目标必须本回合被攻击过！', 'target must have been attacked this turn'));
        if (filter.frontAdjacent) {
            const forward = getForwardDelta(caster.side);
            if (unit.row !== caster.row + forward || unit.col !== caster.col) return fail(trText('目标必须在正前方1格！', 'target must be exactly 1 tile in front'));
        }
        if (filter.frontOrSelf) {
            const forward = getForwardDelta(caster.side);
            const onSelf = unit.row === caster.row && unit.col === caster.col;
            const inFront = unit.row === caster.row + forward && unit.col === caster.col;
            if (!onSelf && !inFront) return fail(trText('目标必须在施法者所在格或正前方一格内！', 'target must be on the caster tile or the tile directly ahead'));
        }
        if (filter.pullable && !canPullForward(caster, unit)) return fail(trText('该目标无法被拉拽！', 'target cannot be pulled'));
        if (filter.checkBind && (unit.shaLinBindTurn > 0 || unit.isSweepCharging)) return fail(trText(`${unit.cardName} 无法被位移（定身/横扫蓄力）`, `${unit.cardName} cannot be displaced (rooted/sweep charging)`));
        if (filter.notAssimilator && unit.isAssimilator) return fail(trText('该单位已是同化者', 'the unit is already an Assimilator'));
        if (filter.minDmgValue && (unit.dmgValue || 0) < filter.minDmgValue) return fail(trText(`${unit.cardName} 没有可被标记的伤害`, `${unit.cardName} has no damage to mark`));
        if (filter.notKissMarked && (gameState.kissMarks || []).some(k => k.unitId === unit.id)) return fail(trText('该友方已带邪吻，不能再被标记', 'that ally is already kiss-marked'));
        if (filter.notCardName && unit.cardName === filter.notCardName) return fail(trText('该单位不可作为目标', 'that unit cannot be targeted'));
        if (filter.notCardNames && filter.notCardNames.indexOf(unit.cardName) >= 0) return fail(trText('该单位不可作为目标', 'that unit cannot be targeted'));
        if (filter.notMarked && unit.magicArrowMarkerId != null) return fail(trText(`${unit.cardName} 已被魔矢标记`, `${unit.cardName} is already marked`));
        if (filter.hasCooldown) {
            if (unit.life <= 0 || unit.isMirror || getActiveCooldownTotal(unit) <= 0) return fail(trText('该友方没有可清零的主动技能冷却', 'that ally has no active cooldown to clear'));
            if (isActiveSkillDuration(unit)) return fail(trText('该友方的主动技能正在持续中，无法刷新', "that ally's active skill is persisting, cannot refresh"));
        }
        if (filter.nearestOnly) {
            // 最近距离按同一套过滤条件计算（minDmgValue / notMarked / 存活 / 非镜像）
            let best = Infinity;
            for (const u of gameState.units) {
                if (u.side === caster.side || u.life <= 0 || u.isMirror) continue;
                if (isPisces(u)) continue;  // v16.63：不可选中的双鱼座不计入「最近距离」
                if (filter.minDmgValue && (u.dmgValue || 0) < filter.minDmgValue) continue;
                if (filter.notMarked && u.magicArrowMarkerId != null) continue;
                const d = Math.abs(u.row - caster.row) + Math.abs(u.col - caster.col);
                if (d < best) best = d;
            }
            if (best === Infinity) return fail(trText('没有可标记的敌方单位', 'no enemy can be marked'));
            if (Math.abs(unit.row - caster.row) + Math.abs(unit.col - caster.col) !== best) {
                return fail(trText(`只能选择最近的敌方单位（距离${best}格）`, `only the nearest enemy can be chosen (distance ${best})`));
            }
        }
        if (filter.shadowFanRange) {
            const forward = getForwardDelta(caster.side);
            const d = (unit.row - caster.row) * forward;
            if (unit.col !== caster.col || d <= 0 || d > 3 || unit.isMirror || unit.life <= 0) {
                return fail(trText('飞扇只能攻击正前方同列距离3内的敌人', 'Flying Fan can only hit an enemy within 3 tiles straight ahead'));
            }
            if ((unit.absoluteImmunityTurns || 0) > 0) return fail(trText('飞扇的伤害会被绝对免疫完全免疫', 'Flying Fan damage would be fully negated by absolute immunity'));
            const sameColEnemies = gameState.units.filter(x =>
                x.side !== caster.side && x.life > 0 && !x.isMirror && !isPisces(x) && x.col === caster.col &&
                (x.row - caster.row) * forward > 0 && (x.row - caster.row) * forward <= 3
            );
            if (sameColEnemies.length === 0) return fail(trText('前方同列没有可攻击的敌人', 'no enemy in the column ahead'));
            const minD = Math.min(...sameColEnemies.map(x => (x.row - caster.row) * forward));
            if (d !== minD) return fail(trText(`飞扇只能攻击最近的敌人（距离${minD}格）`, `Flying Fan can only hit the nearest enemy (distance ${minD})`));
        }
        // v16.82：两步技能（twoStep）的步骤级自定义校验（step1/step2.filter）——与内置过滤同一口径，
        // 放在最后执行，保证已是合法目标时再用卡牌专属规则（如爱神：已被绑定的单位不可选）。
        if (typeof filter.custom === 'function') {
            const r = filter.custom(caster, unit);
            if (r && r.ok === false) return fail(r.reason || trText('该目标不符合技能条件', 'target does not match the skill condition'));
        }
        return { ok: true };
    }

    // 判断某单位是否是某技能的合法目标
    function getSkillTargetableUnits(caster) {
        if (!gameState.awaitingSkillTarget) return [];
        const skillType = gameState.skillType;
        if (!skillType) return [];

        // ── 蓄力攻击目标（axeman/heavyAxeman/crossbow）：保留原有逻辑 ──
        if (skillType === "axeman" || skillType === "heavyAxeman" || skillType === "crossbow") {
            // 绝对免疫不阻止被选择（免疫只免疫伤害/控制/位移，效果层自行结算；蓄力可指向绝对免疫的显眼包）
            return gameState.units.filter(unit => unit.side !== caster.side);
        }

        // ── 声明式技能目标过滤 ──
        if (skillType !== "declarative") return [];
        const def = SKILL_DEFS[gameState.declarativeSkillName];
        if (!def) return [];

        const mode = def.selectMode || "single";

        // 格子选择模式 / confirm 模式：不高亮单位
        if (mode === "grid" || def.targetType === "grid" || mode === "confirm") return [];

        // twoStep 模式：根据当前 step 决定目标类型
        let effectiveTargetType = def.targetType;
        let effectiveFilter = def.targetFilter;
        let effectiveExcludeSelf = false;
        let effectiveRange = 0;
        if (mode === "twoStep") {
            const stepDef = gameState.declarativeStep === 2 ? def.step2 : def.step1;
            effectiveTargetType = stepDef?.type || "friendly";
            effectiveExcludeSelf = stepDef?.excludeSelf || false;
            effectiveRange = 0;
            effectiveFilter = {};
            if (stepDef?.checkBind) effectiveFilter.checkBind = true;
            // v16.82：步骤级自定义校验（如爱神·共生死：已绑定单位、与第一步相同的单位 → 不高亮、点不动）
            if (typeof stepDef?.filter === 'function') effectiveFilter.custom = stepDef.filter;
        } else {
            effectiveExcludeSelf = def.excludeSelf || false;
            effectiveRange = def.range || 0;
        }

        // multi 模式：已经选中的不高亮（除非 toggle）
        if (mode === "multi" && !def.toggle) {
            const selected = gameState.declarativeSelected || [];
            if (selected.length >= (gameState.declarativeMaxSelect || 1)) return [];
        }

        return gameState.units.filter(unit => {
            // excludeSelf
            if (effectiveExcludeSelf && unit.id === caster.id) return false;

            // 目标类型过滤
            if (effectiveTargetType === "enemy") {
                if (unit.side === caster.side) return false;
                // 绝对免疫不阻止被选择（免疫只免疫伤害/秒杀/控制/位移，效果层自行免疫结算；显眼包嘲讽对绝对免疫目标仍生效）
                const hasStun = def.effects.some(e => e.type === "stun");
                if (hasStun && unit.superCharging) return false;
            } else if (effectiveTargetType === "friendly") {
                if (unit.side !== caster.side) return false;
            } else if (effectiveTargetType === "any") {
                // 任何单位都可以
            }

            // 色欲者·谄媚（v11.38）：被谄媚的敌方不能把带邪吻标记的友方选为技能目标
            // （伤害/秒杀另有咽喉拦截，这里同时避免玩家/AI 做出无效选择）
            if (isFlatterBlocked(caster, unit)) return false;

            // range 过滤（multi 模式）
            if (effectiveRange > 0) {
                const dr = Math.abs(unit.row - caster.row);
                const dc = Math.abs(unit.col - caster.col);
                if (dr > effectiveRange || dc > effectiveRange) return false;
            }

            // targetFilter 过滤：统一走 skillTargetFilterOk（唯一实现，点击校验与高亮/AI 预检共用）
            if (!skillTargetFilterOk(caster, effectiveFilter, unit).ok) return false;

            // multi + toggle：已选中的仍然高亮（可以取消选择）
            if (mode === "multi" && def.toggle) {
                return true; // 已选中的也显示高亮
            }

            // multi 非 toggle：已选中的不高亮
            if (mode === "multi") {
                const selected = gameState.declarativeSelected || [];
                if (selected.includes(unit.id)) return false;
            }

            return true;
        });
    }

    async function handleCellClick(row, col) {
        if (aiActing) { return; }
        // v18.41：非本机人类回合（AI 回合/联机对方回合）禁止普通点格操作；
        // 联机主机重放客机指令时 networkReplaying=true，isLocalHumanTurn 会放行。
        if (typeof isLocalHumanTurn === 'function' && !isLocalHumanTurn()) return;
        // 远程联机：非自己回合只读；客机回合转发给主机执行
        // v18.99：随指令附带牌名——客机手牌快照滞后主机时主机按牌名对齐下标，防连续快出牌放错牌/被拒绝
        const fwdCard = (gameState.selectedCardIdx >= 0 && gameState.players[gameState.turn].hand[gameState.selectedCardIdx]) || null;
        if (networkForward({ type: 'cellClick', row, col, cardIdx: gameState.selectedCardIdx, cardName: fwdCard ? fwdCard.name : undefined, unitId: gameState.selectedUnitId })) return;
        // 镜中人攻击选格：自身格或相邻1格
        if (gameState.awaitingMirrorAttack) {
            const atkUnit = gameState.units.find(u => u.id === gameState.mirrorAttackUnitId);
            if (!atkUnit) { gameState.awaitingMirrorAttack = false; gameState.mirrorAttackUnitId = null; renderUI(); return; }
            const adist = Math.abs(row - atkUnit.row) + Math.abs(col - atkUnit.col);
            if (adist > 1) { showToast(trText(`只能攻击自身格或相邻格`, `can only attack itself tile or adjacent tile`)); return; }
            gameState.awaitingMirrorAttack = false;
            gameState.mirrorAttackUnitId = null;
            await performMirrorPersonAttack(atkUnit, row, col);
            return;
        }
        // 双剑攻击选格（v16.37）：点击横扫3格中任意一格确定 → 开始蓄力（普通攻击，镜中人式交互）
        if (gameState.awaitingDualswordAttack) {
            const dsUnit = gameState.units.find(u => u.id === gameState.dualswordAttackUnitId);
            if (!dsUnit) { gameState.awaitingDualswordAttack = false; gameState.dualswordAttackUnitId = null; renderUI(); return; }
            const sweepCells = (typeof calcDualswordAOECells === 'function') ? calcDualswordAOECells(dsUnit) : [];
            if (!sweepCells.some(c => c.row === row && c.col === col)) { showToast(trText(`只能点击高亮的横扫格子确定`, `can only click highlighted sweep tiles to confirm`)); return; }
            gameState.awaitingDualswordAttack = false;
            gameState.dualswordAttackUnitId = null;
            await startDualswordCharge(dsUnit);
            return;
        }
        // 影舞姬滑步：选择相邻格位移，并对终点格所有敌方造成1法伤
        if (gameState.awaitingGlide) {
            const glideUnit = gameState.units.find(u => u.id === gameState.glideUnitId);
            if (!glideUnit) { gameState.awaitingGlide = false; gameState.glideUnitId = null; renderUI(); return; }
            const dist = Math.abs(row - glideUnit.row) + Math.abs(col - glideUnit.col);
            if (dist !== 1) { showToast(trText(`滑步只能位移1格`, `glide can only displace 1 tiles`)); return; }
            if (glideUnit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${glideUnit.cardName} 被纱琳定身，无法滑步`, `🪞 ${glideUnit.cardName} rooted by Shalin, cannot glide`)); return; }
            if (!canAddUnit(row, col, glideUnit.side)) { showToast(trText(`目标格己方已满`, `target tile your is full`)); return; }
            if (glideUnit.side === SIDE_PLAYER0 && row < 1) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            if (glideUnit.side === SIDE_PLAYER1 && row > 3) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
            glideUnit.row = row;
            glideUnit.col = col;
            if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(glideUnit);
            if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(glideUnit);
            addLog(trText(`💃 ${glideUnit.cardName} 滑步至 ${ROW_NAMES[row]}${COLS[col]}`, `💃 ${glideUnit.cardName} glide to ${ROW_NAMES[row]} ${COLS[col]}`));
            const targets = getUnitsAt(row, col).filter(u => u.side !== glideUnit.side && u.life > 0);
            for (let t of targets) {
                const source = { cardName: glideUnit.cardName, side: glideUnit.side, dmgType: "🔮", id: glideUnit.id, fromSkill: true };
                await applyDamageWithSource(t, 1, source, false, "🔮");
            }
            applyShaLinCellBinding(glideUnit);
            recheckAllWeaponSmithBuffs();
            await triggerMinesAt(row, col, glideUnit);  // 滑步进入雷格触发地雷
            await triggerAriesTrample(row, col);  // 滑步重合触发白羊踩踏
            gameState.awaitingGlide = false;
            gameState.glideUnitId = null;
            renderUI();
            return;
        }
        // 装备穿戴选择模式：只允许点击己方单位（单位点击在ui.js中处理）
        if (gameState.awaitingEquipmentTarget) {
            showToast(trText(`请点击己方单位穿戴装备，或按ESC取消`, `please click your unit equip equipment, or by ESC cancel`));
            return;
        }
        // v17.66：猎人亡语点选目标——点格子不推进任何流程，只提示去点高亮敌方单位
        if (gameState.awaitingHunterExecute) {
            showToast(trText(`🎯 请点击高亮的敌方单位发动秒杀，或按 ESC / 取消按钮放弃`, `🎯 click a highlighted enemy to execute, or press ESC / cancel button to skip`));
            return;
        }
        // v16.80：巫师转嫁选目标——点格子（含空格）不推进任何流程，只提示去点高亮敌方单位
        if (gameState.awaitingWizardTransfer) {
            showToast(trText(`🎯 请点击高亮的敌方单位完成转嫁，ESC 取消则按普通攻击结算`, `🎯 click a highlighted enemy unit to transfer the damage, ESC to cancel and attack normally`));
            return;
        }
        if (gameState.awaitingSkillTarget) {
            if (gameState.skillType === "plagueCell") {
                applyPlagueCell(row, col);
                return;
            }
            const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
            if (!caster) { clearSkillTarget(); renderUI(); return; }
            // v16.30：await——技能结算（可能含弹窗/AOE/死亡链）完成后再返回，联机重放/AI 不会与结算并发
            if (await dispatchSkillTarget(caster, row, col, null)) return;
        }
        // 技能选择目标期间，禁止放置手牌单位
        if (gameState.awaitingSkillTarget) {
            showToast(trText(`请先完成技能目标选择或取消技能`, `please complete skill target select or cancel skill`));
            return;
        }
        if (gameState.selectedCardIdx !== -1) {
            const card = gameState.players[gameState.turn].hand[gameState.selectedCardIdx];
            if (card) {
                const ownRow = getOwnCastleRow(gameState.turn);
                if (card.name === "无中生有") { showToast(trText(`无中生有不能放置到场上，请在手中使用`, `Out of Thin Air cannot place onto on board, please from your hand use`)); gameState.selectedCardIdx = -1; renderUI(); return; }
                if (card.name === "鼠疫") { showToast(trText(`鼠疫不能放置到场上，请在手中使用`, `Plague cannot place onto on board, please from your hand use`)); gameState.selectedCardIdx = -1; renderUI(); return; }
                if (card.name === "军营" || card.name === "天龙座") {
                    const belowCastleRow = ownRow + getForwardDelta(gameState.turn);
                    if (row !== ownRow && row !== belowCastleRow) { showToast(trText(`${card.name === "军营" ? "军营" : "天龙座"}只能放置在己方城池（${ROW_NAMES[ownRow]}）或城下（${ROW_NAMES[belowCastleRow]}）`, `${card.name === "军营" ? "Barracks" : "Tianlong"} can only place at your castle ( ${ROW_NAMES[ownRow]} ) or gate ( ${ROW_NAMES[belowCastleRow]} )`)); gameState.selectedCardIdx = -1; renderUI(); return; }
                } else if (card.name === "稻草人") {
                    const belowCastleRow = ownRow + getForwardDelta(gameState.turn);
                    if (row !== ownRow && row !== belowCastleRow && row !== 2) { showToast(trText(`稻草人只能放置在己方城池（${ROW_NAMES[ownRow]}）、城下（${ROW_NAMES[belowCastleRow]}）或中线上`, `Scarecrow can only place at your castle ( ${ROW_NAMES[ownRow]} ), gate ( ${ROW_NAMES[belowCastleRow]} ) or Mid Line on`)); gameState.selectedCardIdx = -1; renderUI(); return; }
                } else {
                    const nearBarracks = gameState.units.some(u => u.side === gameState.turn && u.cardName === "军营" && u.life > 0 && Math.abs(u.row - row) <= 1 && Math.abs(u.col - col) <= 1);
                    const enemyCastleRow = gameState.turn === SIDE_PLAYER0 ? 0 : 4;
                    const isEnemyCastleRow = row === enemyCastleRow;
                    if (row !== ownRow && (!nearBarracks || isEnemyCastleRow)) { showToast(trText(`只能在你方的城池行（${ROW_NAMES[ownRow]}）或军营周围放置，不可在敌方城池行放置`, `can only at your side of castle row ( ${ROW_NAMES[ownRow]} ) or Barracks around place, cannot at enemy castle row place`)); gameState.selectedCardIdx = -1; renderUI(); return; }
                }
                await placeUnit(gameState.turn, card, row, col, gameState.selectedCardIdx);
                renderUI();
                return;
            } else { gameState.selectedCardIdx = -1; renderUI(); showToast(trText('⚠️ 选中的手牌不存在！', "⚠️ The selected hand card does not exist!")); return; }
        }
        if (gameState.selectedUnitId !== null) {
            const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
            if (!unit || unit.side !== gameState.turn) { gameState.selectedUnitId = null; renderUI(); return; }
            const enemyBaseRow = unit.side === SIDE_PLAYER0 ? 0 : 4;
            if (unit.cardName === "掠影" && row === enemyBaseRow && col === unit.col) { showToast(trText(`掠影不可攻击敌方城池及其内的敌方`, `Passing Shadow cannot attack enemy castle and its within of enemy`)); gameState.selectedUnitId = null; renderUI(); return; }
            if (isPisces(unit) && row === enemyBaseRow && col === unit.col) { showToast(trText(`🌊 双鱼座无法攻击敌方本体`, `🌊 Pisces cannot attack enemy base`)); gameState.selectedUnitId = null; renderUI(); return; }
            if (unit.cardName === "双剑" && row === enemyBaseRow && col === unit.col) { showToast(trText(`⚔️ 双剑无法攻击敌方本体（请使用攻击按钮横扫敌方单位）`, `⚔️ Twin Swords cannot attack enemy base (use the attack button to sweep enemy units)`)); gameState.selectedUnitId = null; renderUI(); return; }
            // 燕隼（v18.97）：点击敌方城池格 → 本体攻击（仅城下+同列，校验与提示统一在 performYanSunBaseAttack）
            if (unit.cardName === "燕隼" && row === enemyBaseRow) {
                await performYanSunBaseAttack(unit, col);
                gameState.selectedUnitId = null; renderUI(); return;
            }
            if (row === enemyBaseRow && col === unit.col && canAttackBase(unit)) { await attackBase(unit); gameState.selectedUnitId = null; renderUI(); return; }
            // 点击敌方城池行：绝不落入移动路径（城池格不可进入；无法攻击时给出明确提示，而不是报「移动次数已用完」）
            if (row === enemyBaseRow) {
                if (col !== unit.col) {
                    showToast(trText(`请点击与 ${unit.cardName} 同列的城池格来攻击本体`, `Click the castle tile in the same column as ${unit.cardName} to attack the base`));
                } else {
                    showToast(trText(`${unit.cardName} 当前无法攻击敌方本体（前方有阻挡或位置不符）`, `${unit.cardName} cannot attack the enemy base now (blocked or wrong position)`));
                }
                gameState.selectedUnitId = null;
                renderUI();
                return;
            }
            if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，不能移动`, `🪞 ${unit.cardName} rooted by Shalin, cannot move`)); gameState.selectedUnitId = null; renderUI(); return; }
            // v18.37：点选多步外的淡蓝格时，沿最短路径逐格移动（每格仍走 tryMoveUnit 的完整校验/触发）
            const movePath = (typeof findMovePath === 'function') ? findMovePath(unit, row, col) : null;
            if (movePath && movePath.length > 1) {
                for (const step of movePath) {
                    const stepOk = await tryMoveUnit(unit, step.row, step.col);
                    if (!stepOk) break;
                    if (gameEndFinalized) break;
                    if (!gameState.units.includes(unit) || unit.life <= 0) break;
                }
            } else {
                await tryMoveUnit(unit, row, col);
            }
            gameState.selectedUnitId = null;
            renderUI();
            return;
        }
        // v19.1：空点格轻量反馈节流（同文案 1 秒内不重复），避免连点刷屏
        if (typeof showAttentionToast === 'function') {
            showAttentionToast(trText(`请先点击手牌或己方单位`, `please click hand or your unit`), { throttleMs: 1000, local: true });
        } else {
            showToast(trText(`请先点击手牌或己方单位`, `please click hand or your unit`));
        }
    }

// --- 技能目标分发表（仅 declarative + 蓄力攻击） ---

    const SKILL_TARGET_HANDLERS = {
        // ========== 声明式技能统一处理 ==========
        // v16.30：改为 async 并 return 内部 Promise——原先直接调用 async 的 handleDeclarative* 却不 return，
        // `await dispatchSkillTarget(...)`（AI 目标派发 / 联机指令重放）会在技能真正结算前就返回，
        // 造成「AI/主机以为自己已经处理完这一步」而与技能结算并发（例如随后立刻 endTurn / 推快照）。
        async declarative(caster, row, col, clickedUnit) {
            const def = SKILL_DEFS[gameState.declarativeSkillName];
            if (!def) { clearSkillTarget(); renderUI(); return; }
            const mode = def.selectMode || "single";

            // ── confirm 模式：点击格子无效，需用确认按钮 ──
            if (mode === "confirm") {
                showToast(trText(`请点击"确认"按钮执行技能`, `please click "confirm "button executes skill`));
                return;
            }

            // ── grid 模式：选择一个格子 ──
            if (mode === "grid" || def.targetType === "grid") {
                return await handleDeclarativeGrid(caster, def, row, col);
            }

            // ── multi 模式：多选切换 ──
            if (mode === "multi") {
                return await handleDeclarativeMulti(caster, def, row, col, clickedUnit);
            }

            // ── twoStep 模式：两步选择 ──
            if (mode === "twoStep") {
                return await handleDeclarativeTwoStep(caster, def, row, col, clickedUnit);
            }

            // ── single 模式（默认）：选择一个单位 ──
            return await handleDeclarativeSingle(caster, def, row, col, clickedUnit);
        },

        // ========== 蓄力攻击（axeman/heavyAxeman/crossbow）==========
        axeman(caster, row, col, clickedUnit) {
            const enemyUnit = (clickedUnit && clickedUnit.side !== caster.side && !isPisces(clickedUnit)) ? clickedUnit : findChargeEnemyAt(row, col, caster.side);
            if (enemyUnit) { applyAxemanChargeTarget(caster, { type: 'unit', unit: enemyUnit }); return; }
            const forward = getForwardDelta(caster.side);
            if (row === caster.row + forward && col === caster.col) {
                if (caster.side === SIDE_PLAYER0 && row === 0) { applyAxemanChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER1 }); return; }
                if (caster.side === SIDE_PLAYER1 && row === 4) { applyAxemanChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER0 }); return; }
            }
            showToast(trText(`请点击正前方1格内的敌方单位或敌方城池格子`, `please click directly in front 1 tiles within of enemy unit or enemy castle tile`));
        },
        heavyAxeman(caster, row, col, clickedUnit) {
            const enemyUnit = (clickedUnit && clickedUnit.side !== caster.side && !isPisces(clickedUnit)) ? clickedUnit : findChargeEnemyAt(row, col, caster.side);
            if (enemyUnit) { applyHeavyAxemanChargeTarget(caster, { type: 'unit', unit: enemyUnit }); return; }
            const forward = getForwardDelta(caster.side);
            if (row === caster.row + forward && col === caster.col) {
                if (caster.side === SIDE_PLAYER0 && row === 0) { applyHeavyAxemanChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER1 }); return; }
                if (caster.side === SIDE_PLAYER1 && row === 4) { applyHeavyAxemanChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER0 }); return; }
            }
            showToast(trText(`请点击正前方1格内的敌方单位或敌方城池格子`, `please click directly in front 1 tiles within of enemy unit or enemy castle tile`));
        },
        crossbow(caster, row, col, clickedUnit) {
            const enemyUnit = (clickedUnit && clickedUnit.side !== caster.side && !isPisces(clickedUnit)) ? clickedUnit : findChargeEnemyAt(row, col, caster.side);
            if (enemyUnit) { applyCrossbowChargeTarget(caster, { type: 'unit', unit: enemyUnit }); return; }
            const forward = getForwardDelta(caster.side);
            if (row === caster.row + forward && col === caster.col) {
                if (caster.side === SIDE_PLAYER0 && row === 0) { applyCrossbowChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER1 }); return; }
                if (caster.side === SIDE_PLAYER1 && row === 4) { applyCrossbowChargeTarget(caster, { type: 'base', row, col, side: SIDE_PLAYER0 }); return; }
            }
            showToast(trText(`请点击正前方1格内的敌方单位或敌方城池格子`, `please click directly in front 1 tiles within of enemy unit or enemy castle tile`));
        },
    };

    // ========== 声明式：single 模式 ==========
    async function handleDeclarativeSingle(caster, def, row, col, clickedUnit) {
        const needEnemy = def.targetType === "enemy";
        const needFriendly = def.targetType === "friendly";
        const needAny = def.targetType === "any";

        // 优先使用 clickedUnit
        let u = clickedUnit;
        if (!u) {
            const unitsHere = getUnitsAt(row, col);
            if (needEnemy) u = findEnemyAt(row, col, caster.side);
            else if (needFriendly) u = unitsHere.find(x => x.side === caster.side);
            else if (needAny) u = unitsHere[0];
        }

        // v17.52：点在没有任何单位的格子上（无效处）= 直接取消技能，不再要求玩家再点一次取消按钮
        if (!u) { if (typeof cancelPendingInteraction === 'function') { cancelPendingInteraction(); } return; }

        // 目标类型校验
        if (needEnemy && u.side === caster.side) { showToast(trText(`请点击一个敌方单位！`, `please click one enemy unit!`)); return; }
        // 绝对免疫不阻止被选择：免疫只免疫伤害/秒杀/控制/位移，效果层对免疫目标自行结算（如伤害被免疫、谄媚提示无效等）
        if (needFriendly && u.side !== caster.side) { showToast(trText(`请点击一个友方单位！`, `please click one ally unit!`)); return; }
        if (def.excludeSelf && u.id === caster.id) { showToast(trText(`不能选择自身！`, `cannot select itself!`)); return; }
        // 色欲者·谄媚（v11.38）：被谄媚的敌方不能对带邪吻的友方使用技能（伤害/秒杀均已拦截，这里直接拒绝选择）
        if (isFlatterBlocked(caster, u)) { showToast(trText(`🎭 ${caster.cardName} 被谄媚，无法对带邪吻的 ${u.cardName} 使用技能`, `🎭 ${caster.cardName} is flattered, cannot target kiss-marked ${u.cardName}`)); return; }

        // targetFilter 校验：统一走 skillTargetFilterOk（与 getSkillTargetableUnits 同一实现）
        // v16.30 修复：原实现只校验了一部分 filter，漏掉 frontOrSelf（金牛座天罚）/nearestOnly+minDmgValue+notMarked
        // （魔矢人），导致「不高亮但能点中」——点全场任意敌人也能挂天罚/魔矢。现在与高亮/AI 预检完全一致。
        {
            const chk = skillTargetFilterOk(caster, def.targetFilter, u);
            if (!chk.ok) { showToast(chk.reason || trText('该目标不符合技能条件', 'target does not match the skill condition')); return; }
        }

        try {
            await resolveSkillEffects(caster, def, u);
            if (!gameState.units.includes(caster)) return; // 游戏已重置
            finishDeclarativeSkill(caster, def);
        } catch(e) {
            finishDeclarativeAbort(caster, e, 'declarative single skill error:');
        }
    }

    // ========== 声明式：multi 模式 ==========
    async function handleDeclarativeMulti(caster, def, row, col, clickedUnit) {
        const needEnemy = def.targetType === "enemy";
        const needFriendly = def.targetType === "friendly";

        let u = clickedUnit;
        if (!u) {
            const unitsHere = getUnitsAt(row, col);
            if (needEnemy) u = findEnemyAt(row, col, caster.side);
            else if (needFriendly) u = unitsHere.find(x => x.side === caster.side);
            else u = unitsHere.find(x => x.id !== caster.id);
        }

        if (!u) { if (typeof cancelPendingInteraction === 'function') { cancelPendingInteraction(); } return; }   // v17.52：空处 = 取消
        if (needEnemy && u.side === caster.side) { showToast(trText(`请点击敌方单位！`, `please click enemy unit!`)); return; }
        if (needFriendly && u.side !== caster.side) { showToast(trText(`请点击友方单位！`, `please click ally unit!`)); return; }
        if (def.excludeSelf && u.id === caster.id) { showToast(trText(`不能选择自身！`, `cannot select itself!`)); return; }
        // 色欲者·谄媚（v11.38）：被谄媚的敌方不能对带邪吻的友方使用技能（伤害/秒杀均已拦截，这里直接拒绝选择）
        if (isFlatterBlocked(caster, u)) { showToast(trText(`🎭 ${caster.cardName} 被谄媚，无法对带邪吻的 ${u.cardName} 使用技能`, `🎭 ${caster.cardName} is flattered, cannot target kiss-marked ${u.cardName}`)); return; }

        // range 检查
        if (def.range > 0) {
            const dr = Math.abs(u.row - caster.row);
            const dc = Math.abs(u.col - caster.col);
            if (dr > def.range || dc > def.range) { showToast(trText(`目标不在范围内！`, `target out of range!`)); return; }
        }

        const selected = gameState.declarativeSelected || [];
        const idx = selected.indexOf(u.id);

        if (idx === -1) {
            // 添加选择
            const maxSel = gameState.declarativeMaxSelect || 1;
            if (!def.toggle && selected.length >= maxSel) {
                // 非 toggle 模式：达到上限后替换最早的
                selected.shift();
            } else if (def.toggle && selected.length >= maxSel) {
                showToast(trText(`最多选择${maxSel}个目标`, `up to select ${maxSel} target`));
                return;
            }
            selected.push(u.id);
            // v16.47：多选/取消多选属于高频 UI 操作，只靠高亮 + 确认按钮计数反馈，不写战报避免刷屏
        } else {
            // 取消选择
            selected.splice(idx, 1);
        }

        gameState.declarativeSelected = selected;
        renderUI();

        // 非 toggle 且无 confirmButton：达到上限自动确认
        if (!def.toggle && !def.confirmButton && selected.length >= (gameState.declarativeMaxSelect || 1)) {
            await confirmDeclarativeMulti();
        }
    }

    // ========== 声明式：twoStep 模式 ==========
    async function handleDeclarativeTwoStep(caster, def, row, col, clickedUnit) {
        const step = gameState.declarativeStep || 1;
        const stepDef = step === 2 ? def.step2 : def.step1;
        const stepType = stepDef?.type || "friendly";

        // step2 可能是 grid
        if (step === 2 && stepDef?.type === "grid") {
            await handleDeclarativeTwoStepGrid(caster, def, row, col);
            return;
        }

        // 单位选择
        let u = clickedUnit;
        if (!u) {
            const unitsHere = getUnitsAt(row, col);
            if (stepType === "enemy") u = findEnemyAt(row, col, caster.side);
            else if (stepType === "friendly") u = unitsHere.find(x => x.side === caster.side);
            else if (stepType === "any") u = unitsHere.find(x => x.id !== caster.id);
        }

        if (!u) { if (typeof cancelPendingInteraction === 'function') { cancelPendingInteraction(); } return; }   // v17.52：空处 = 取消
        if (stepType === "enemy" && u.side === caster.side) { showToast(trText(`请点击敌方单位！`, `please click enemy unit!`)); return; }
        if (stepType === "friendly" && u.side !== caster.side) { showToast(trText(`请点击友方单位！`, `please click ally unit!`)); return; }
        if (stepDef?.excludeSelf && u.id === caster.id) { showToast(trText(`不能选择自身！`, `cannot select itself!`)); return; }
        // 友方换位只拦定身/横扫蓄力；霸体（霸体蓄力/圣盾/野蛮意志）允许友方位移
        if (stepDef?.checkBind && (u.shaLinBindTurn > 0 || u.isSweepCharging)) {
            showToast(trText(`${u.cardName} 无法被位移！`, `${u.cardName} cannot be displaced!`)); return;
        }
        // v16.82：步骤级自定义校验（step1/step2.filter）——与高亮同源，不合法只提示、留在当前步可重选，
        // 绝不进入结算（否则会像旧版那样「绑定失败但消耗了一次使用次数」）
        if (typeof stepDef?.filter === 'function') {
            const _stepChk = stepDef.filter(caster, u);
            if (_stepChk && _stepChk.ok === false) { showToast(_stepChk.reason || trText('该目标不符合技能条件', 'target does not match the skill condition')); return; }
        }

        if (step === 1) {
            gameState.declarativeFirstTarget = u;
            gameState.declarativeStep = 2;
            const step2Type = def.step2?.type || "friendly";
            const step2Text = step2Type === "enemy" ? "敌方" : step2Type === "any" ? "" : "友方";
            const step2IsGrid = def.step2?.type === "grid";
            if (step2IsGrid) {
                const gridHint = def.step2?.gridFilter === "casterRow" ? `（须在${ROW_NAMES[caster.row]}横线）` : "";
                showLocalToast(trText(`请点击一个格子${gridHint}`, `please click one tile ${gridHint}`));
            } else {
                showLocalToast(trText(`请点击第二个${step2Text}单位`, `please click two ${step2Text} unit`));
            }
            renderUI();
        } else {
            // step 2：执行技能
            const first = gameState.declarativeFirstTarget;
            // v16.82：第一步目标已失效 → 回滚本次技能（不消耗使用次数/本回合标记），可立即重选
            if (!first) {
                showToast(trText(`第一个目标已失效，请重新选择`, `the first target is gone, please choose again`));
                finishDeclarativeAbort(caster, SKILL_CANCELLED, 'declarative twoStep first target lost');
                return;
            }
            if (first.id === u.id) { showToast(trText(`两个目标必须不同！`, `two target must different!`)); return; }

            try {
                const ctx = { firstTarget: first };
                await resolveSkillEffects(caster, def, u, ctx);
                if (!gameState.units.includes(caster)) return; // 游戏已重置
                finishDeclarativeSkill(caster, def);
            } catch(e) {
                finishDeclarativeAbort(caster, e, 'declarative twoStep skill error:');
            }
        }
    }

    // ========== 声明式：twoStep 的第二步为格子 ==========
    async function handleDeclarativeTwoStepGrid(caster, def, row, col) {
        const step2 = def.step2;
        if (step2?.gridFilter === "casterRow" && row !== caster.row) {
            showToast(trText(`只能选择施法者所在横线（${ROW_NAMES[caster.row]}）`, `can only select the caster's row ( ${ROW_NAMES[caster.row]} )`));
            return;
        }
        // 存储格子坐标，然后执行
        gameState.declarativeGridRow = row;
        gameState.declarativeGridCol = col;

        const first = gameState.declarativeFirstTarget;
        if (!first) { showToast(trText(`第一个目标已失效`, `one target fails`)); clearSkillTarget(); renderUI(); return; }

        try {
            // moveToGrid 效果使用 declarativeGridRow/Col
            const ctx = { firstTarget: first };
            await resolveSkillEffects(caster, def, first, ctx);
            if (!gameState.units.includes(caster)) return; // 游戏已重置
            finishDeclarativeSkill(caster, def);
        } catch(e) {
            finishDeclarativeAbort(caster, e, 'declarative twoStep grid skill error:');
        }
    }

    // ========== 声明式：grid 模式 ==========
    async function handleDeclarativeGrid(caster, def, row, col) {
        const filter = gameState.declarativeGridFilter || "any";

        // 格子过滤
        if (filter === "noEnemy") {
            // v16.31：可重合敌方（名单统一为 canUnitOverlapEnemy）不构成冲突，可选择其所在格
            if (hasBlockingEnemyAt(row, col, caster.side, caster)) { showToast(trText(`目标格有敌方单位，无法选择`, `target tile has enemy unit, cannot select`)); return; }
        }
        if (filter === "distance2") {
            const dist = Math.abs(row - caster.row) + Math.abs(col - caster.col);
            if (dist !== 0 && dist !== 2) { showToast(trText(`旋风踢只能位移2格或原地释放`, `Tornado Kick can only displace 2 tiles or in place casts`)); return; }
        }
        if (filter === "bladeDemonTeleport") {
            // 刀魔瞬斩：曼哈顿距离≤2；不能进入敌方城池行；友方容量仍走 canAddUnit（敌方因可重合不阻挡）
            const dist = Math.abs(row - caster.row) + Math.abs(col - caster.col);
            if (dist > 2) { showToast(trText(`只能瞬移至曼哈顿距离≤2格的落点`, `can only teleport within Manhattan distance 2`)); return; }
            const bdEnemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (row === bdEnemyCastleRow) { showToast(trText(`不能瞬移到敌方城池行`, `cannot teleport to enemy castle row`)); return; }
            if (!canAddUnit(row, col, caster.side, caster)) { showToast(trText(`目标格己方已满，无法瞬移`, `target tile your is full, cannot teleport`)); return; }
        }
        if (filter === "guerrillaDist3") {
            // 位移3步（可折返，如"前后前"），落点曼哈顿距离为 1 或 3（3步可达的净位移只能是奇数）
            const dist = Math.abs(row - caster.row) + Math.abs(col - caster.col);
            if (dist !== 1 && dist !== 3) { showToast(trText(`突袭落点须距离1或3格（3步可折返）`, `Guerrilla Rush landing must be 1 or 3 tiles away (3-step move may backtrack)`)); return; }
            const _gEnemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (row === _gEnemyCastleRow) { showToast(trText(`不能进入敌方城池`, `cannot enter enemy castle`)); return; }
        }
        if (filter === "mineSpot") {
            // 雷兵埋雷：3×3（含自身格）、非我方城池行、非已埋雷格、非其他雷兵待埋格
            if (Math.abs(row - caster.row) > 1 || Math.abs(col - caster.col) > 1) { showToast(trText(`只能选择所在格及周围八格`, `can only choose own tile and 8 surrounding tiles`)); return; }
            const _mCastleRow = caster.side === SIDE_PLAYER0 ? 4 : 0;
            if (row === _mCastleRow) { showToast(trText(`不能在我方城池埋雷`, `cannot plant mine on your castle`)); return; }
            if ((gameState.mineCells || []).some(m => m.row === row && m.col === col)) { showToast(trText(`该格已埋雷`, `tile already has a mine`)); return; }
            if (gameState.units.some(u => u.cardName === "雷兵" && u.minePending && u.minePending.row === row && u.minePending.col === col)) { showToast(trText(`该格已有待埋的雷`, `tile already has a pending mine`)); return; }
        }
        if (filter === "notEnemyCastle") {
            const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (row === enemyCastleRow) { showToast(trText(`不能放在敌方城池`, `cannot place at enemy castle`)); return; }
        }
        if (filter === "nearby1") {
            // 九宫格（3x3）：所在格 + 上下左右 + 斜对角四格
            if (Math.abs(row - caster.row) > 1 || Math.abs(col - caster.col) > 1) { showToast(trText(`只能放至所在格及九宫格内`, `can only place at its tile and within a 3x3 area`)); return; }
            if (caster.side === SIDE_PLAYER0 && row === 0) { showToast(trText(`不能把绫罗放到敌方城池`, `cannot Ling Luo place at enemy castle`)); return; }
            if (caster.side === SIDE_PLAYER1 && row === 4) { showToast(trText(`不能把绫罗放到敌方城池`, `cannot Ling Luo place at enemy castle`)); return; }
        }
        if (filter === "adjacent1") {
            // 周围一圈（含斜对角四格）：8 格内可位移
            const dr = Math.abs(row - caster.row), dc = Math.abs(col - caster.col);
            if (dr > 1 || dc > 1 || (dr === 0 && dc === 0)) { showToast(trText(`只能位移至周围一格`, `can only displace to around one tile`)); return; }
        }
        if (filter === "geminiSide") {
            // 双子座幻影：只能选择左侧或右侧相邻格（同排）；生成条件=一般放置条件（不要求空格）
            if (row !== caster.row || Math.abs(col - caster.col) !== 1) { showToast(trText(`♊ 只能选择左侧或右侧相邻格`, `♊ Only the left or right adjacent tile`)); return; }
            const gEnemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (row === gEnemyCastleRow) { showToast(trText(`♊ 不能在敌方城池行生成`, `♊ Cannot spawn on enemy castle row`)); return; }
            const gHasEnemy = hasBlockingEnemyAt(row, col, caster.side, null);
            if (gHasEnemy) { showToast(trText(`♊ 目标格有敌方单位`, `♊ Tile has enemy unit`)); return; }
            if (!canAddUnit(row, col, caster.side)) { showToast(trText(`♊ 目标格友方已满`, `♊ Tile friendly is full`)); return; }
        }

        // 护援兵瞬移（teleportToGrid）：目标格前置合法性检查——失败仅提示、不进入结算（不触发冷却），玩家可重选或取消
        if (def.effects && def.effects.some(e => e.type === "teleportToGrid")) {
            const _enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
            if (row === _enemyCastleRow) { showToast(trText(`不能瞬移到敌方城池行`, `cannot teleport to enemy castle row`)); return; }
            // v16.85：容量统一走 canAddUnit（含皇后 +1 上限）；传入 caster 排除「自身已在目标格」的占位
            if (!canAddUnit(row, col, caster.side, caster)) { showToast(trText(`目标格己方已满，无法瞬移`, `target tile your is full, cannot teleport`)); return; }
        }

        gameState.declarativeGridRow = row;
        gameState.declarativeGridCol = col;

        try {
            await resolveSkillEffectsGrid(caster, def);
            if (!gameState.units.includes(caster)) return; // 游戏已重置
            finishDeclarativeSkill(caster, def);
        } catch(e) {
            finishDeclarativeAbort(caster, e, 'declarative grid skill error:');
        }
    }

    // ========== 声明式：confirm 模式确认 ==========
    async function confirmDeclarativeSkill() {
        const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
        if (!caster) { clearSkillTarget(); renderUI(); return; }
        const def = SKILL_DEFS[gameState.declarativeSkillName];
        if (!def) { clearSkillTarget(); renderUI(); return; }
        const mode = def.selectMode || "single";

        if (mode === "multi") {
            await confirmDeclarativeMulti();
            return;
        }

        // confirm 模式：需要确认按钮的自身技能
        if (mode === "confirm" || def.confirmButton) {
            try {
                await resolveSkillEffects(caster, def, null, null);
                if (!gameState.units.includes(caster)) return; // 游戏已重置
                finishDeclarativeSkill(caster, def);
            } catch(e) {
                console.error('declarative confirm skill error:', e);
                clearSkillTarget();
                renderUI();
            }
        }
    }

    async function dispatchSkillTarget(caster, row, col, clickedUnit) {
        const handler = SKILL_TARGET_HANDLERS[gameState.skillType];
        if (handler) { await handler(caster, row, col, clickedUnit); recheckAllWeaponSmithBuffs(); return true; }
        return false;
    }
