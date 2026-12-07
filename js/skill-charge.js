// ========== 蓄力 & 特殊攻击 & 手牌技能 ==========
// 自动蓄力(斧兵/弩手/重斧兵)、大力士攻击、双剑延迟AOE计算、
// 七二定身格检查、手牌技能(无中生有/鼠疫)
//
// 所有 use* 技能入口已迁移至 SKILL_DEFS 声明式配置（见 skill-config.js）
// 本文件保留：蓄力攻击机制、大力士摔投、手牌使用、以及辅助函数

    // ========== 斧兵/弩手自动蓄力攻击 ==========
    // 点击攻击敌方目标时自动进入蓄力，不需要手动点技能按钮
    async function autoChargeAttack(attacker, target) {
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法蓄力`, `${attacker.cardName} stun cannot charge`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经行动过`, `${attacker.cardName} has already acted`)); return false; }
        if (attacker.isCharging) { showToast(trText(`${attacker.cardName} 已经在蓄力中`, `${attacker.cardName} already at while charging`)); return false; }
        if (attacker.silenced > 0) { showToast(trText(`${attacker.cardName} 被沉默，无法蓄力`, `${attacker.cardName} was silenced, cannot charge`)); return false; }
        // 致盲豁免：蓄力攻击是普通攻击设计（与弱化豁免 isChargeTriggerUnit 一致），不受致盲影响

        const forward = getForwardDelta(attacker.side);
        let targetInfo = null;

        if (target && target.type) {
            targetInfo = target;
        } else if (target && target.row !== undefined && target.col !== undefined) {
            let actualTarget = target;
            if (attacker.cardName === "斧兵") {
                actualTarget = enforceAxemanTarget(attacker, target);
            } else {
                actualTarget = enforceAttackTarget(attacker, target);
            }
            if (actualTarget.side === attacker.side) { showToast(trText(`只能对敌方使用`, `can only to the enemy use`)); return false; }
            if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;  // v18.91：双鱼座不可被蓄力锁定

            if (attacker.cardName === "斧兵") {
                const expectedRow = attacker.row + forward;
                const isSameCell = actualTarget.row === attacker.row && actualTarget.col === attacker.col;
                if (!isSameCell && (actualTarget.row !== expectedRow || actualTarget.col !== attacker.col)) {
                    showToast(trText(`斧兵蓄力目标不在正前方1格内`, `Axeman charge target no at directly in front 1 tiles within`)); return false;
                }
            } else if (attacker.cardName === "弩手") {
                const dirDist = (actualTarget.row - attacker.row) * forward;
                if (dirDist < 0) { showToast(trText(`弩手只能攻击正前方同列敌人`, `Crossbowman can only attack directly in front same column enemy`)); return false; }
                const distance = Math.abs(actualTarget.row - attacker.row);
                if (distance > attacker.range) { showToast(trText(`弩手蓄力目标超出射程(${attacker.range})`, `Crossbowman charge target exceeds range ( ${attacker.range} )`)); return false; }
                if (actualTarget.col !== attacker.col) { showToast(trText(`弩手只能攻击正前方同列敌人`, `Crossbowman can only attack directly in front same column enemy`)); return false; }
                const isSameCell = actualTarget.row === attacker.row && actualTarget.col === attacker.col;
                if (!isSameCell) {
                    let nearestRow = attacker.row + forward;
                    if (nearestRow !== actualTarget.row) {
                        let blocked = false;
                        for (let r = nearestRow; r !== actualTarget.row && r >= 0 && r <= 4; r += forward) {
                            // v16.63：双鱼座不可选中，不算「更近的敌人阻挡」
                            if (gameState.units.some(u => u.col === attacker.col && u.row === r && u.side !== attacker.side && u.id !== actualTarget.id && !isPisces(u))) { blocked = true; break; }
                        }
                        if (blocked) { showToast(trText(`弩手蓄力目标被更近的敌人阻挡`, `Crossbowman charge target blocked by a closer of enemy blocking`)); return false; }
                    }
                }
            }
            targetInfo = { type: 'unit', unit: actualTarget };
        } else {
            showToast(trText(`请点击敌方目标`, `please click enemy target`)); return false;
        }

        if (consumeNerdJamPending(attacker, "攻击")) return false;
        if (attacker.cardName === "弩手") {
            return applyCrossbowChargeTarget(attacker, targetInfo);
        } else {
            return applyAxemanChargeTarget(attacker, targetInfo);
        }
    }

    // ========== 重斧兵自动超级蓄力攻击 ==========
    async function autoSuperChargeAttack(attacker, target) {
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法蓄力`, `${attacker.cardName} stun cannot charge`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经行动过`, `${attacker.cardName} has already acted`)); return false; }
        if (attacker.superCharging) { showToast(trText(`${attacker.cardName} 已经在超级蓄力中`, `${attacker.cardName} already at super while charging`)); return false; }
        if (attacker.silenced > 0) { showToast(trText(`${attacker.cardName} 被沉默，无法蓄力`, `${attacker.cardName} was silenced, cannot charge`)); return false; }
        // 致盲豁免：蓄力攻击是普通攻击设计，不受致盲影响

        const forward = getForwardDelta(attacker.side);
        let targetInfo = null;

        if (target && target.type) {
            targetInfo = target;
        } else if (target && target.row !== undefined && target.col !== undefined) {
            let actualTarget = enforceAxemanTarget(attacker, target);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能对敌方使用`, `can only to the enemy use`)); return false; }
            if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;  // v18.91：双鱼座不可被蓄力锁定
            const expectedRow = attacker.row + forward;
            const isSameCell = actualTarget.row === attacker.row && actualTarget.col === attacker.col;
            if (!isSameCell && (actualTarget.row !== expectedRow || actualTarget.col !== attacker.col)) {
                showToast(trText(`重斧兵蓄力目标不在正前方1格内`, `Heavy Axeman charge target no at directly in front 1 tiles within`)); return false;
            }
            targetInfo = { type: 'unit', unit: actualTarget };
        } else {
            showToast(trText(`请点击敌方目标`, `please click enemy target`)); return false;
        }

        if (consumeNerdJamPending(attacker, "攻击")) return false;
        return applyHeavyAxemanChargeTarget(attacker, targetInfo);
    }

    // ========== 大力士攻击（含摔投）==========
    async function performHerculesAttack(attacker, targetUnit) {
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
        const rowDiff = targetUnit.row - attacker.row;
        if (Math.abs(rowDiff) !== 1 || targetUnit.col !== attacker.col) {
            showToast(trText(`大力士只能攻击前一格或后一格的敌人！`, `Strongman can only attack the tile in front or after one tile of enemy!`));
            return false;
        }
        let actualTarget = enforceAttackTarget(attacker, targetUnit);
        if (actualTarget.side === attacker.side) {
            showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`));
            return false;
        }
        // 位移免疫统一走 isDisplacementImmune（v18.75）：绝对免疫 / 白羊座 / 霸体（霸体蓄力、处女座圣盾、鞑靼野蛮意志、
        // 飞马座驮起中、被驮友方）/ 纱琳定身 / 横扫蓄力 —— 一律不能摔投，但仍可造成伤害（伤害免疫由伤害链自行判断）。
        // 原实现只列了「白羊座 / 定身 / 横扫蓄力」，漏掉绝对免疫与霸体，导致绝对免疫单位仍被抱摔。
        const cannotThrow = isDisplacementImmune(actualTarget, attacker, false);
        if (cannotThrow) {
            showToast(trText(`💪 ${actualTarget.cardName} 免疫位移，无法摔投（仍造成伤害）`, `💪 ${actualTarget.cardName} immune to displacement, cannot slam (still deals damage)`));
        }
        // 四眼仔行动干扰：目标/距离均有效后才消耗
        if (consumeNerdJamPending(attacker, "攻击")) return false;
        let dmg = attacker.dmgValue;
        const herculesBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
        if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;
        if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, herculesBonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
        if (attacker.nextAttackDouble && canApplyBonus(attacker, herculesBonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
        // v16.72：补齐链外攻击侧加成——爱妃光环 → 反击增伤 → 炽炎加成。
        // 原实现只算了鼓舞/祭献/酒类，漏掉爱妃光环等，导致「大力士普攻吃不到爱妃加成」；
        // 统一走与通用普攻相同的固定增伤段，避免本分支再次与主路径分叉。
        dmg = applyBasicAttackFixedBonuses(attacker, dmg, herculesBonusType, true);
        // 战斗反馈：累计本次攻击对该目标的全部伤害（含断脊/雷刃等链内追加，与伤害链共用同一累计器）
        beginAttackDamageAcc(attacker.id, actualTarget.id);
        await applyDamageWithSource(actualTarget, dmg, attacker);
        const shownDmg = takeAttackDamageAcc();
        attacker.attacksLeftThisTurn--;
        attacker.skillUsedThisTurn = true;
        showToast(trText(`⚔️ ${attacker.cardName} 攻击造成 ${shownDmg} 伤害`, `⚔️ ${attacker.cardName} attack deals ${shownDmg} damage`));
        const targetStillAlive = gameState.units.some(u => u.id === actualTarget.id);
        if (!targetStillAlive || cannotThrow) {
            if (!targetStillAlive) addLog(trText(`${actualTarget.cardName} 被击杀，无法摔投。`, `${actualTarget.cardName} was killed, cannot slam.`));
            renderUI();
            return true;
        }
        // 霸体状态不能摔投
        // v18.75：霸体（含霸体蓄力/处女座圣盾/野蛮意志/飞马座驮起中）已由上面的 isDisplacementImmune 统一拦截并写战报，
        // 此处保留仅为兼容极端状态（如后续新增只走该分支的霸体来源）。
        if (actualTarget.superCharging) {
            addLog(trText(`⚡⚡ ${actualTarget.cardName} 处于霸体状态，无法摔投。`, `⚡⚡ ${actualTarget.cardName} is in Super Armor state, cannot slam.`));
            renderUI();
            return true;
        }
        const wantThrow = await showConfirm(trText("是否使用摔投？将敌人摔向相反方向", 'Use Slam? Throw the enemy in the opposite direction'));
        if (!wantThrow) {
            addLog(trText(`${attacker.cardName} 选择不摔投，仅造成伤害。`, `${attacker.cardName} select no slam, only deal damage.`));
            renderUI();
            return true;
        }
        const newRow = attacker.row + (attacker.row - actualTarget.row);
        const isOutOfBounds = newRow < 0 || newRow > 4;
        const isForbiddenCastle = (attacker.side === SIDE_PLAYER0 && newRow === 4) || (attacker.side === SIDE_PLAYER1 && newRow === 0);
        if (isOutOfBounds) { addLog(trText(`摔落位置超出边界，摔投失败。`, `landing tile out of bounds, slam Defeat.`)); showToast(trText(`❌ 超出边界，无法摔投`, `❌ out of bounds, cannot slam`)); renderUI(); return true; }
        if (isForbiddenCastle) { addLog(trText(`不能将敌人摔入己方城池，摔投失败。`, `cannot enemy slam into your castle, slam Defeat.`)); showToast(trText(`🚫 不能摔入己方城池`, `🚫 cannot slam into your castle`)); renderUI(); return true; }
        const hasAlly = gameState.units.some(u => u.row === newRow && u.col === actualTarget.col && u.side === attacker.side);
        if (hasAlly) { addLog(trText(`摔落位置有己方单位，摔投失败。`, `landing tile has your unit, slam Defeat.`)); showToast(trText(`❌ 摔落位置有己方单位`, `❌ landing tile has your unit`)); renderUI(); return true; }
        if (!canAddUnit(newRow, actualTarget.col, actualTarget.side)) { addLog(trText(`摔落位置已满，摔投失败。`, `landing tile is full, slam Defeat.`)); showToast(trText(`❌ 摔落位置已满`, `❌ landing tile is full`)); renderUI(); return true; }
        const oldRow = actualTarget.row;
        actualTarget.row = newRow;
        addLog(trText(`${attacker.cardName} 将 ${actualTarget.cardName} 从 ${ROW_NAMES[oldRow]} 摔到 ${ROW_NAMES[newRow]}！`, `${attacker.cardName} ${actualTarget.cardName} from ${ROW_NAMES[oldRow]} thrown to ${ROW_NAMES[newRow]} !`));
        showToast(trText(`💪 ${attacker.cardName} 摔投 ${actualTarget.cardName}`, `💪 ${attacker.cardName} slam ${actualTarget.cardName}`));
        applyShaLinCellBinding(actualTarget);
        renderUI();
        return true;
    }

    // ========== 塞壬拉拽预检查（AI 使用）==========
    // v16.31：改为直接委托 canPullForward（skill-config.js）——原实现是第三份拷贝，且有三处不同：
    //   ①hasAlly 不排除可重合友方（白羊座在场会误判「不可拉」）②容量检查写成 caster.side（应为被拉方 target.side，
    //   否则容量够的一方被拒、不够的一方反而放行）③漏 virgoBlessed / savageWillTurns / 被驮友方等免疫。
    //   统一后 AI 预检与玩家点击完全一致（AI 不再出现「预检说能拉、点下去却不可选」或反之）。
    function canSirenPullTarget(caster, targetUnit) {
        return canPullForward(caster, targetUnit);
    }

    // ========== 斧兵蓄力机制 ==========
    function enforceAxemanTarget(caster, targetUnit) {
        const forward = getForwardDelta(caster.side);
        const expectedRow = caster.row + forward;
        const taunters = gameState.units.filter(u => u.side !== caster.side && u.cardName === "显眼包" && u.row === expectedRow && u.col === caster.col);
        if (taunters.length > 0) {
            if (targetUnit && taunters.some(t => t.id === targetUnit.id)) return targetUnit;
            else {
                const forcedTarget = taunters[0];
                addLog(trText(`显眼包 ${forcedTarget.cardName} 强制成为蓄力目标！`, `Showboat ${forcedTarget.cardName} forced to become charge target!`));
                showToast(trText(`🎭 嘲讽!`, `🎭 taunt!`));
                return forcedTarget;
            }
        }
        return targetUnit;
    }
    function applyAxemanChargeTarget(caster, targetInfo) {
        if (!targetInfo) return false;
        const forward = getForwardDelta(caster.side);
        const expectedRow = caster.row + forward;
        if (targetInfo.type === 'base') {
            if (expectedRow !== targetInfo.row || caster.col !== targetInfo.col) { showToast(trText(`目标不在正前方1格内，无法蓄力`, `target no at directly in front 1 tiles within, cannot charge`)); return false; }
            const enemySide = targetInfo.side;
            const enemyBaseRow = targetInfo.row;
            const enemyOnBase = gameState.units.some(u => u.col === caster.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
            if (enemyOnBase) { showToast(trText(`敌方城池有敌人，需先消灭敌人才能攻击本体`, `enemy castle has enemy, Must eliminate the enemy first before attacking base`)); return false; }
            if (caster.isCharging) { showToast(trText(`已经在蓄力中`, `already at while charging`)); return false; }
            if (caster.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经行动过`, `already this turn acted`)); return false; }
            if (caster.stun > 0) { showToast(trText(`眩晕无法蓄力`, `stun cannot charge`)); return false; }
            if (caster.skillUsedThisTurn) { showToast(trText(`本回合已经使用过技能`, `already this turn used skill`)); return false; }
            caster.isCharging = true;
            caster.chargeTargetId = null;
            caster.chargeIsBase = true;
            caster.chargeBaseSide = targetInfo.side;
            caster.attacksLeftThisTurn--;
            caster.skillUsedThisTurn = true;
            addLog(trText(`${caster.cardName} 开始蓄力，锁定敌方本体，下个我方回合（2小回合后）自动攻击。`, `${caster.cardName} start charge, locks onto enemy base, next turn automatically attack.`));
            showToast(trText(`⚡ 斧兵蓄力攻击本体`, `⚡ Axeman charge Attack Base`));
            clearSkillTarget();
            renderUI();
            return true;
        } else if (targetInfo.type === 'unit') {
            let actualTarget = enforceAxemanTarget(caster, targetInfo.unit);
            if (actualTarget.side === caster.side) { showToast(trText(`只能对敌方单位使用`, `can only to the enemy unit use`)); return false; }
            if (rejectPiscesAttackTarget(caster, actualTarget)) return false;  // v18.91：双鱼座不可被蓄力锁定（含直调/联机重放兜底）
            const isSameCell = actualTarget.row === caster.row && actualTarget.col === caster.col;
            if (!isSameCell && (actualTarget.row !== expectedRow || actualTarget.col !== caster.col)) { showToast(trText(`目标不在正前方1格内，无法蓄力`, `target no at directly in front 1 tiles within, cannot charge`)); return false; }
            if (caster.isCharging) { showToast(trText(`已经在蓄力中`, `already at while charging`)); return false; }
            if (caster.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经行动过`, `already this turn acted`)); return false; }
            if (caster.stun > 0) { showToast(trText(`眩晕无法蓄力`, `stun cannot charge`)); return false; }
            if (caster.skillUsedThisTurn) { showToast(trText(`本回合已经使用过技能`, `already this turn used skill`)); return false; }
            caster.isCharging = true;
            caster.chargeTargetId = actualTarget.id;
            caster.chargeIsBase = false;
            caster.attacksLeftThisTurn--;
            caster.skillUsedThisTurn = true;
            addLog(trText(`${caster.cardName} 开始蓄力，锁定目标 ${actualTarget.cardName}，下个我方回合（2小回合后）自动攻击。`, `${caster.cardName} start charge, locks onto target ${actualTarget.cardName} , next turn automatically attack.`));
            showToast(trText(`⚡ 斧兵蓄力中`, `⚡ Axeman while charging`));
            clearSkillTarget();
            renderUI();
            return true;
        }
        return false;
    }
    async function resolveAxemanCharge(unit) {
        if (!unit.isCharging) return;
        if (unit.stun > 0) {
            addLog(trText(`${unit.cardName} 处于眩晕，蓄力攻击失效。`, `${unit.cardName} is in stun, charge attack fails.`));
            showToast(trText(`😵 眩晕打断蓄力`, `😵 stun interrupted charge`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            return;
        }
        if (unit.weakenedTurns > 0) {
            addLog(trText(`📉 ${unit.cardName} 被弱化，蓄力攻击伤害无效！`, `📉 ${unit.cardName} was weakened, charge attack damage is negated!`));
            showToast(trText(`📉 蓄力伤害无效`, `📉 charge damage is negated`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            unit.skillCooldown = 4;
            return;
        }
        if (unit.chargeIsBase) {
            const enemySide = unit.chargeBaseSide;
            const enemyBaseRow = enemySide === 0 ? 4 : 0;
            const enemyOnBase = gameState.units.some(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
            if (enemyOnBase) {
                addLog(trText(`${unit.cardName} 蓄力攻击本体时发现城池有敌人，改为攻击城池敌人！`, `${unit.cardName} charge Attack Base when discovers castle has enemy, changed to attack the castle enemy!`));
                const baseEnemy = gameState.units.find(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
                if (baseEnemy) {
                    unit.isCharging = false;
                    unit.chargeTargetId = null;
                    unit.chargeIsBase = false;
                    unit.attacksLeftThisTurn = 1;
                    unit._skipAutoCharge = true;
                    try { await performAttack(unit, baseEnemy); } finally { unit._skipAutoCharge = false; }
                    unit.skillCooldown = 4;
                    return;
                }
            }
            if (enemySide !== undefined && gameState.players[enemySide]) {
                const dmg = applyBaseAttackDamage(unit, enemySide);
                trackUnitDamage(unit, dmg);   // v16.30：按阵营+卡名记账（双方同名单位不再合并）
                // v17.89：本体伤害补记 baseDamage/totalDamage（与普通攻击同口径）
                statAdd(unit.side, 'baseDamage', dmg);
                statAdd(unit.side, 'totalDamage', dmg);
                addLog(trText(`${unit.cardName} 蓄力攻击敌方本体造成 ${dmg} 伤害！剩余❤️ ${gameState.players[enemySide].hp}`, `${unit.cardName} charge attack enemy base deals ${dmg} damage! left ❤️ ${gameState.players[enemySide].hp}`));
                showToast(trText(`⚡ 斧兵蓄力攻击本体造成 ${dmg} 伤害`, `⚡ Axeman charge Attack Base deals ${dmg} damage`));
                if (gameState.players[enemySide].hp <= 0) {
                    addLog(trText(`🎉 游戏结束！ ${unit.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${unit.side === 0 ? "蓝方" : "红方"} Victory!`));
                    await finalizeGame(unit.side);
                    return;
                }
            } else {
                addLog(trText(`${unit.cardName} 蓄力目标本体已失效，攻击失效。`, `${unit.cardName} charge target base fails, attack fails.`));
            }
        } else {
            const target = gameState.units.find(u => u.id === unit.chargeTargetId);
            if (!target) {
                addLog(trText(`${unit.cardName} 蓄力目标已消失，攻击失效。`, `${unit.cardName} charge target vanished, attack fails.`));
                unit.isCharging = false;
                unit.chargeTargetId = null;
                unit.skillCooldown = 4;  // 蓄力已消耗，目标消失同样进入冷却（与正常完成一致）
                return;
            }
            addLog(trText(`${unit.cardName} 蓄力完成，攻击 ${target.cardName}！`, `${unit.cardName} charge complete, attack ${target.cardName} !`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            unit.attacksLeftThisTurn = 1;
            unit._skipAutoCharge = true;
            try { await performAttack(unit, target); } finally { unit._skipAutoCharge = false; }
            showToast(trText(`⚡ 斧兵蓄力攻击释放`, `⚡ Axeman charge attack casts`));
        }
        unit.isCharging = false;
        unit.chargeTargetId = null;
        unit.chargeIsBase = false;
        unit.skillCooldown = 4;
    }

    // ========== 弩手蓄力机制 ==========
    function applyCrossbowChargeTarget(caster, targetInfo) {
        if (!targetInfo) return false;
        const forward = getForwardDelta(caster.side);
        if (targetInfo.type === 'base') {
            const ownCastle = getOwnCastleRow(caster.side);
            const enemyCastleRow = ownCastle === 4 ? 0 : 4;
            const enemyCastleFrontRow = ownCastle === 4 ? 1 : 3;
            if (caster.row !== enemyCastleFrontRow) { showToast(trText(`必须到敌方城下才能攻击本体`, `must to enemy gate before attacking base`)); return false; }
            if (targetInfo.col !== caster.col) { showToast(trText(`只能攻击正前方同列的本体`, `can only attack directly in front same column of base`)); return false; }
            const enemySide = caster.side === 0 ? 1 : 0;
            const enemyOnBase = gameState.units.some(u => u.col === caster.col && u.row === enemyCastleRow && u.side === enemySide && u.life > 0 && !isPisces(u));
            if (enemyOnBase) { showToast(trText(`敌方城池有敌人，需先消灭敌人才能攻击本体`, `enemy castle has enemy, Must eliminate the enemy first before attacking base`)); return false; }
            if (caster.isCharging) { showToast(trText(`已经在蓄力中`, `already at while charging`)); return false; }
            caster.isCharging = true;
            caster.chargeTargetId = null;
            caster.chargeIsBase = true;
            caster.chargeBaseSide = targetInfo.side;
            caster.attacksLeftThisTurn--;
            caster.skillUsedThisTurn = true;
            addLog(trText(`${caster.cardName} 开始蓄力，锁定敌方本体，下个我方回合（2小回合后）自动攻击。`, `${caster.cardName} start charge, locks onto enemy base, next turn automatically attack.`));
            showToast(trText(`🏹 弩手蓄力攻击本体`, `🏹 Crossbowman charge Attack Base`));
            clearSkillTarget();
            renderUI();
            return true;
        } else if (targetInfo.type === 'unit') {
            const actualTarget = enforceAttackTarget(caster, targetInfo.unit);
            if (actualTarget.side === caster.side) { showToast(trText(`只能对敌方单位使用`, `can only to the enemy unit use`)); return false; }
            if (rejectPiscesAttackTarget(caster, actualTarget)) return false;  // v18.91：双鱼座不可被蓄力锁定（含直调/联机重放兜底）
            const dirDist = (actualTarget.row - caster.row) * forward;
            if (dirDist < 0) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            const distance = Math.abs(actualTarget.row - caster.row);
            if (distance > caster.range) { showToast(trText(`目标距离超过射程(最大${caster.range})`, `target distance exceeds range (max ${caster.range} )`)); return false; }
            if (actualTarget.col !== caster.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            const isSameCell = actualTarget.row === caster.row && actualTarget.col === caster.col;
            if (!isSameCell) {
                const step = forward;
                let nearestRow = caster.row + step;
                if (nearestRow !== actualTarget.row) {
                    let blocked = false;
                    for (let r = nearestRow; r !== actualTarget.row && r >= 0 && r <= 4; r += step) {
                        // v16.63：双鱼座不可选中，不算「更近的敌人阻挡」
                        if (gameState.units.some(u => u.col === caster.col && u.row === r && u.side !== caster.side && !isPisces(u))) { blocked = true; break; }
                    }
                    if (blocked) { showToast(trText(`有更近的敌人挡在前面`, `a closer enemy blocks the way`)); return false; }
                }
            }
            if (caster.isCharging) { showToast(trText(`已经在蓄力中`, `already at while charging`)); return false; }
            caster.isCharging = true;
            caster.chargeTargetId = actualTarget.id;
            caster.chargeIsBase = false;
            caster.attacksLeftThisTurn--;
            caster.skillUsedThisTurn = true;
            addLog(trText(`${caster.cardName} 开始蓄力，锁定目标 ${actualTarget.cardName}，下个我方回合（2小回合后）自动攻击。`, `${caster.cardName} start charge, locks onto target ${actualTarget.cardName} , next turn automatically attack.`));
            showToast(trText(`🏹 弩手蓄力中`, `🏹 Crossbowman while charging`));
            clearSkillTarget();
            renderUI();
            return true;
        }
        return false;
    }
    async function resolveCrossbowCharge(unit) {
        if (!unit.isCharging) return;
        if (unit.stun > 0) {
            addLog(trText(`${unit.cardName} 处于眩晕，蓄力攻击失效。`, `${unit.cardName} is in stun, charge attack fails.`));
            showToast(trText(`😵 眩晕打断蓄力`, `😵 stun interrupted charge`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            return;
        }
        if (unit.weakenedTurns > 0) {
            addLog(trText(`📉 ${unit.cardName} 被弱化，蓄力攻击伤害无效！`, `📉 ${unit.cardName} was weakened, charge attack damage is negated!`));
            showToast(trText(`📉 蓄力伤害无效`, `📉 charge damage is negated`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            unit.skillCooldown = 2;
            return;
        }
        if (unit.chargeIsBase) {
            const enemySide = unit.chargeBaseSide;
            const enemyBaseRow = enemySide === 0 ? 4 : 0;
            const enemyOnBase = gameState.units.some(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
            if (enemyOnBase) {
                addLog(trText(`${unit.cardName} 蓄力攻击本体时发现城池有敌人，改为攻击城池敌人！`, `${unit.cardName} charge Attack Base when discovers castle has enemy, changed to attack the castle enemy!`));
                const baseEnemy = gameState.units.find(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
                if (baseEnemy) {
                    unit.isCharging = false;
                    unit.chargeTargetId = null;
                    unit.chargeIsBase = false;
                    unit.attacksLeftThisTurn = 1;
                    unit._skipAutoCharge = true;
                    try { await performAttack(unit, baseEnemy); } finally { unit._skipAutoCharge = false; }
                    unit.skillCooldown = 2;
                    return;
                }
            }
            if (enemySide !== undefined && gameState.players[enemySide]) {
                const dmg = applyBaseAttackDamage(unit, enemySide);
                trackUnitDamage(unit, dmg);   // v16.30：按阵营+卡名记账（双方同名单位不再合并）
                // v17.89：本体伤害补记 baseDamage/totalDamage（与普通攻击同口径）
                statAdd(unit.side, 'baseDamage', dmg);
                statAdd(unit.side, 'totalDamage', dmg);
                addLog(trText(`${unit.cardName} 蓄力攻击敌方本体造成 ${dmg} 伤害！剩余❤️ ${gameState.players[enemySide].hp}`, `${unit.cardName} charge attack enemy base deals ${dmg} damage! left ❤️ ${gameState.players[enemySide].hp}`));
                showToast(trText(`🏹 弩手蓄力攻击本体造成 ${dmg} 伤害`, `🏹 Crossbowman charge Attack Base deals ${dmg} damage`));
                if (gameState.players[enemySide].hp <= 0) {
                    addLog(trText(`🎉 游戏结束！ ${unit.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${unit.side === 0 ? "蓝方" : "红方"} Victory!`));
                    await finalizeGame(unit.side);
                    return;
                }
            } else {
                addLog(trText(`${unit.cardName} 蓄力目标本体已失效，攻击失效。`, `${unit.cardName} charge target base fails, attack fails.`));
            }
        } else {
            const target = gameState.units.find(u => u.id === unit.chargeTargetId);
            if (!target) {
                addLog(trText(`${unit.cardName} 蓄力目标已消失，攻击失效。`, `${unit.cardName} charge target vanished, attack fails.`));
                unit.isCharging = false;
                unit.chargeTargetId = null;
                unit.skillCooldown = 4;  // 蓄力已消耗，目标消失同样进入冷却（与正常完成一致）
                return;
            }
            addLog(trText(`${unit.cardName} 蓄力完成，攻击 ${target.cardName}！`, `${unit.cardName} charge complete, attack ${target.cardName} !`));
            unit.isCharging = false;
            unit.chargeTargetId = null;
            unit.chargeIsBase = false;
            unit.attacksLeftThisTurn = 1;
            unit._skipAutoCharge = true;
            try { await performAttack(unit, target); } finally { unit._skipAutoCharge = false; }
            showToast(trText(`🏹 弩手蓄力攻击释放`, `🏹 Crossbowman charge attack casts`));
        }
        unit.isCharging = false;
        unit.chargeTargetId = null;
        unit.chargeIsBase = false;
        unit.skillCooldown = 2;
    }

    // ========== 双剑横扫格子计算（声明式引擎调用）==========
    function calcDualswordAOECells(unit) {
        const forward = getForwardDelta(unit.side);
        const targets = [];
        for (let dr = 2; dr <= 3; dr++) {
            const dc = 3 - dr;
            const r = unit.row + dr * forward;
            if (r >= 0 && r <= 4) {
                if (unit.col + dc >= 0 && unit.col + dc <= 2) targets.push({ row: r, col: unit.col + dc });
                if (dc > 0 && unit.col - dc >= 0 && unit.col - dc <= 2) targets.push({ row: r, col: unit.col - dc });
            }
        }
        return targets;
    }

    // ========== 纱琳定身格检查（位移后调用）==========
    function applyShaLinCellBinding(unit) {
        if (unit.life <= 0) return;
        // 先确认确实踩在「敌方」定身格上，再做免疫判定——否则每次普通移动都会触发免疫日志
        const cell = gameState.shaLinBoundCells.find(c => c.row === unit.row && c.col === unit.col && c.turnsLeft > 0);
        if (!cell) return;
        if (unit.side === cell.side) return;
        if (unit.shaLinBindTurn > 0) return;
        if (isControlImmune(unit, { type: "bind" })) return;  // 免疫定身（时之纱·流沙之躯等）；只在真正踩到定身格时判定/打日志
        if (unit.absoluteImmunityTurns > 0) return;
        if (unit.superCharging) return;
        if (isFireImmune(unit)) return;
        unit.shaLinBindTurn = cell.turnsLeft;
        unit.shaLinBindRow = unit.row;
        unit.shaLinBindCol = unit.col;
        unit.displacedByAllySkillThisTurn = false;
        addLog(trText(`🪞 ${unit.cardName} 走入定身格，被定身！`, `🪞 ${unit.cardName} walk into root tile, was rooted!`));
        showToast(trText(`🪞 ${unit.cardName} 被定身！`, `🪞 ${unit.cardName} was rooted!`));
        // 助攻埋点（类型3·控制）：定身格施法者 → 走入者；施法者可能已离场，带名称兜底
        if (cell.casterId !== null && cell.casterId !== undefined && typeof recordAssistEvent === 'function') {
            recordAssistEvent('control', { id: cell.casterId, cardName: cell.casterName, side: cell.side }, unit);
        }
    }

    // ========== 重斧兵超级蓄力机制 ==========
    function applyHeavyAxemanChargeTarget(caster, targetInfo) {
        if (!targetInfo) return false;
        if (caster.superCharging) { showToast(trText(`已经在蓄力中`, `already at while charging`)); return false; }
        if (caster.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经行动过`, `already this turn acted`)); return false; }
        if (caster.stun > 0) { showToast(trText(`眩晕无法蓄力`, `stun cannot charge`)); return false; }
        if (caster.skillUsedThisTurn) { showToast(trText(`本回合已经使用过技能`, `already this turn used skill`)); return false; }
        const forward = getForwardDelta(caster.side);
        const expectedRow = caster.row + forward;
        if (targetInfo.type === 'base') {
            if (expectedRow !== targetInfo.row || caster.col !== targetInfo.col) { showToast(trText(`目标不在正前方1格内`, `target no at directly in front 1 tiles within`)); return false; }
            const enemySide = targetInfo.side;
            const enemyBaseRow = targetInfo.row;
            const enemyOnBase = gameState.units.some(u => u.col === caster.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
            if (enemyOnBase) { showToast(trText(`敌方城池有敌人，需先消灭敌人才能攻击本体`, `enemy castle has enemy, Must eliminate the enemy first before attacking base`)); return false; }
            _startHeavyAxemanCharge(caster, null, true, targetInfo.side);
            return true;
        }
        let actualTarget = enforceAxemanTarget(caster, targetInfo.unit);
        if (actualTarget.side === caster.side) { showToast(trText(`只能对敌方单位使用`, `can only to the enemy unit use`)); return false; }
        if (rejectPiscesAttackTarget(caster, actualTarget)) return false;  // v18.91：双鱼座不可被蓄力锁定（含直调/联机重放兜底）
        const isSameCell = actualTarget.row === caster.row && actualTarget.col === caster.col;
        if (!isSameCell && (actualTarget.row !== expectedRow || actualTarget.col !== caster.col)) { showToast(trText(`目标不在正前方1格内`, `target no at directly in front 1 tiles within`)); return false; }
        _startHeavyAxemanCharge(caster, actualTarget.id, false, null);
        return true;
    }
    function _startHeavyAxemanCharge(caster, targetId, isBase, baseSide) {
        caster.superCharging = true;
        caster.superChargeTurnsLeft = 2;
        caster.superChargeTargetId = targetId;
        caster.superChargeIsBase = isBase;
        caster.superChargeBaseSide = baseSide;
        caster.attacksLeftThisTurn--;
        caster.skillUsedThisTurn = true;
        caster.stun = 0;
        caster.silenced = 0;
        const targetName = isBase ? "敌方本体" : (gameState.units.find(u => u.id === targetId) || {}).cardName || "目标";
        addLog(trText(`${caster.cardName} 开始超级蓄力，锁定${targetName}，2小回合后自动攻击，蓄力期间霸体（免疫控制）。`, `${caster.cardName} start super charge, locks onto ${targetName} , 2 turns after automatically attack, while charging Super Armor (immune to control).`));
        showToast(trText(`⚡⚡ 蓄力中（${caster.superChargeTurnsLeft}回合）霸体`, `⚡⚡ while charging ( ${caster.superChargeTurnsLeft} turn) Super Armor`));
        clearSkillTarget();
        renderUI();
    }
    async function resolveHeavyAxemanCharge(unit) {
        if (!unit.superCharging) return;
        unit.superChargeTurnsLeft--;
        addLog(trText(`${unit.cardName} 超级蓄力剩余 ${unit.superChargeTurnsLeft} 回合`, `${unit.cardName} super charge left ${unit.superChargeTurnsLeft} turn`));
        if (unit.superChargeTurnsLeft === 0) {
            if (unit.superChargeIsBase) {
                const enemySide = unit.superChargeBaseSide;
                const enemyBaseRow = enemySide === 0 ? 4 : 0;
                const enemyOnBase = gameState.units.some(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
                if (enemyOnBase) {
                    addLog(trText(`${unit.cardName} 超级蓄力攻击本体时发现城池有敌人，改为攻击城池敌人！`, `${unit.cardName} super charge Attack Base when discovers castle has enemy, changed to attack the castle enemy!`));
                    const baseEnemy = gameState.units.find(u => u.col === unit.col && u.row === enemyBaseRow && u.side === enemySide && u.life > 0 && !isPisces(u));
                    if (baseEnemy) {
                        unit.superCharging = false;
                        unit.superChargeTargetId = null;
                        unit.superChargeIsBase = false;
                        unit.attacksLeftThisTurn = 1;
                        unit._skipAutoCharge = true;
                        try { await performAttack(unit, baseEnemy); } finally { unit._skipAutoCharge = false; }
                        unit.skillCooldown = 2;
                        return;
                    }
                }
                if (unit.superChargeBaseSide !== undefined && gameState.players[unit.superChargeBaseSide]) {
                    const dmg = applyBaseAttackDamage(unit, unit.superChargeBaseSide);
                    trackUnitDamage(unit, dmg);   // v16.30：按阵营+卡名记账
                    // v17.89：本体伤害补记 baseDamage/totalDamage
                    statAdd(unit.side, 'baseDamage', dmg);
                    statAdd(unit.side, 'totalDamage', dmg);
                    addLog(trText(`${unit.cardName} 超级蓄力攻击敌方本体造成 ${dmg} 伤害！剩余❤️ ${gameState.players[unit.superChargeBaseSide].hp}`, `${unit.cardName} super charge attack enemy base deals ${dmg} damage! left ❤️ ${gameState.players[unit.superChargeBaseSide].hp}`));
                    showToast(trText(`⚡⚡ 蓄力攻击本体 -${dmg}`, `⚡⚡ charge Attack Base - ${dmg}`));
                    if (gameState.players[unit.superChargeBaseSide].hp <= 0) {
                        addLog(trText(`🎉 游戏结束！ ${unit.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${unit.side === 0 ? "蓝方" : "红方"} Victory!`));
                        await finalizeGame(unit.side); return;
                    }
                }
            } else {
                const target = gameState.units.find(u => u.id === unit.superChargeTargetId);
                if (target) {
                    addLog(trText(`${unit.cardName} 超级蓄力完成，攻击 ${target.cardName}！`, `${unit.cardName} super charge complete, attack ${target.cardName} !`));
                    unit.superCharging = false;
                    unit.superChargeTargetId = null;
                    unit.superChargeIsBase = false;
                    unit.attacksLeftThisTurn = 1;
                    unit._skipAutoCharge = true;
                    try { await performAttack(unit, target); } finally { unit._skipAutoCharge = false; }
                    showToast(trText(`⚡⚡ 蓄力攻击释放`, `⚡⚡ charge attack casts`));
                }
                else { addLog(trText(`${unit.cardName} 超级蓄力目标已消失`, `${unit.cardName} super charge target vanished`)); }
            }
            unit.superCharging = false;
            unit.superChargeTargetId = null;
            unit.superChargeIsBase = false;
            unit.skillCooldown = 2;
        }
    }

    // ========== 手牌技能：无中生有 ==========
    async function useWuzhong(side, cardIdx) {
        if (side !== gameState.turn) { showToast(trText("不是你的回合", 'Not your turn')); return false; }
        const card = gameState.players[side].hand[cardIdx];
        if (!card || card.name !== "无中生有") { showToast(trText("无效的手牌", 'Invalid hand card')); return false; }
        if (card.disabled) { showToast(trText(`此手牌已被禁卫禁用，无法使用`, `this hand already Royal Guard disabled, cannot use`)); return false; }
        const cost = Math.max(0, card.cost + (gameState.kingCostMod[side] || 0));
        if (!infiniteManaEnabled && gameState.players[side].mana < cost) { showToast(trText(`费用不足，需要 ${cost}`, `not enough mana, needs ${cost}`)); return false; }
        const confirmed = await showConfirm(trText(`确定使用"无中生有"吗？将消耗 ${cost} 费，从卡池随机抽取 2 张牌。`, `OK use "Out of Thin Air "? costs ${cost} cost, randomly draws 2 cards from the card pool.`));
        if (!confirmed) return false;
        const deck = gameState.players[side].deck;
        if (deck.length === 0) { showToast(trText("卡池中没有牌了", 'No cards left in the pool')); return false; }
        if (!infiniteManaEnabled) gameState.players[side].mana -= cost;
        statAdd(side, 'energySpent', cost);
        const drawCount = Math.min(2, deck.length);  // 只从卡池抽取；卡池实际不会不足（闭环），min 仅为静默兜底
        const drawnCards = [];
        for (let i = 0; i < drawCount; i++) {
            if (deck.length === 0) break;
            const rIdx = Math.floor(Math.random() * deck.length);
            drawnCards.push(deck.splice(rIdx, 1)[0]);
        }
        addLog(trText(`✨ 无中生有：消耗 ${cost} 费，从卡池抽取 ${drawnCards.length} 张牌（${drawnCards.map(c => c.name).join("、")}）`, `✨ Out of Thin Air: costs ${cost} cost, drew ${drawnCards.length} card(s) from the pool (${drawnCards.map(c => c.name).join(", ")})`));
        showToast(trText(`✨ 无中生有（-${cost}费）`, `✨ Out of Thin Air (- ${cost} cost)`));
        gameState.players[side].hand.splice(cardIdx, 1);
        statAdd(side, 'cardsPlayed', 1);  // v16.54：无中生有是实际打出的手牌
        returnCardToPool(side, card, '（无中生有用掉）');  // 卡池闭环：功能卡用掉后回卡池（生成牌不回）
        if (gameState.selectedCardIdx === cardIdx) gameState.selectedCardIdx = -1;
        else if (gameState.selectedCardIdx > cardIdx) gameState.selectedCardIdx--;
        for (let c of drawnCards) {
            gameState.players[side].hand.push({...c, disabled: false, disabledBy: null, disabledTurns: 0});
        }
        while (gameState.players[side].hand.length > gameState.players[side].handMax) {
            if (aiActing && side === aiSide && typeof aiSelectDiscard === 'function') {
                const aiIdx = aiSelectDiscard(side, null);
                const removed = gameState.players[side].hand.splice(aiIdx, 1)[0];
                if (removed && !removed._fromTestPanel) {
                    const cardCopy = { ...removed };
                    delete cardCopy._fromTestPanel;
                    cardCopy.disabled = false; cardCopy.disabledBy = null; cardCopy.disabledTurns = 0;
                    gameState.players[side].deck.push(cardCopy);
                    shuffleDeck(side);
                }
                addLog(trText(`🤖 AI 弃掉了 ${removed.name}（手牌超上限）`, `🤖 AI discard ${removed.name} (hand over the cap)`));
                if (gameState.selectedCardIdx >= gameState.players[side].hand.length) gameState.selectedCardIdx = -1;
                continue;
            }
            const options = gameState.players[side].hand.map((c, i) => `${i+1}. ${c.name} (${c.cost}费)`);
            const discardIdx = await showSelect(options, `手牌超上限(${gameState.players[side].handMax})，请选择一张弃掉`, { forceShow: true });
            if (discardIdx === -1) {
                const removed = gameState.players[side].hand.pop();
                if (removed) {
                    if (!removed._fromTestPanel) {
                        const cardCopy = { ...removed };
                        delete cardCopy._fromTestPanel;
                        cardCopy.disabled = false; cardCopy.disabledBy = null; cardCopy.disabledTurns = 0;
                        gameState.players[side].deck.push(cardCopy);
                        shuffleDeck(side);
                    }
                    addLog(trText("自动弃掉最后一张手牌", 'Auto-discarding the last hand card'));
                }
            } else {
                const removed = gameState.players[side].hand.splice(discardIdx, 1)[0];
                if (removed) {
                    if (!removed._fromTestPanel) {
                        const cardCopy = { ...removed };
                        delete cardCopy._fromTestPanel;
                        cardCopy.disabled = false; cardCopy.disabledBy = null; cardCopy.disabledTurns = 0;
                        gameState.players[side].deck.push(cardCopy);
                        shuffleDeck(side);
                    }
                    addLog(trText(`弃掉了 ${removed.name}`, `discard ${removed.name}`));
                }
                if (gameState.selectedCardIdx >= gameState.players[side].hand.length) gameState.selectedCardIdx = -1;
            }
        }
        renderUI();
        return true;
    }

    // ========== 手牌技能：鼠疫 ==========
    function usePlague(side, cardIdx) {
        if (side !== gameState.turn) { showToast(trText("不是你的回合", 'Not your turn')); return false; }
        const card = gameState.players[side].hand[cardIdx];
        if (!card || card.name !== "鼠疫") { showToast(trText("无效的手牌", 'Invalid hand card')); return false; }
        if (card.disabled) { showToast(trText(`此手牌已被禁卫禁用，无法使用`, `this hand already Royal Guard disabled, cannot use`)); return false; }
        const cost = Math.max(0, card.cost + (gameState.kingCostMod[side] || 0));
        if (!infiniteManaEnabled && gameState.players[side].mana < cost) { showToast(trText(`费用不足，需要 ${cost}`, `not enough mana, needs ${cost}`)); return false; }
        gameState.awaitingSkillTarget = true;
        gameState.skillCasterId = null;
        gameState.skillType = "plagueCell";
        gameState.plagueCardIdx = cardIdx;
        gameState.plagueCasterSide = side;
        gameState.selectedCardIdx = -1;
        addLog(trText(`☣️ ${side === 0 ? "蓝方" : "红方"} 准备使用鼠疫，请点击场上一格`, `☣️ ${side === 0 ? "蓝方" : "红方"} prepares to use Plague, please click a tile on the board`));
        showToast(trText(`☣️ 请选择鼠疫感染格`, `☣️ Please choose Plague infect tile`));
        renderUI();
        return true;
    }

    function applyPlagueCell(row, col) {
        const side = gameState.plagueCasterSide;
        const cardIdx = gameState.plagueCardIdx;
        if (side === null || side === undefined || cardIdx < 0) { clearSkillTarget(); renderUI(); return false; }
        const card = gameState.players[side].hand[cardIdx];
        if (!card || card.name !== "鼠疫") { showToast(trText("鼠疫手牌不存在", 'Plague card not in hand')); clearSkillTarget(); renderUI(); return false; }
        const cost = Math.max(0, card.cost + (gameState.kingCostMod[side] || 0));
        if (!infiniteManaEnabled && gameState.players[side].mana < cost) { showToast(trText(`费用不足，需要 ${cost}`, `not enough mana, needs ${cost}`)); clearSkillTarget(); renderUI(); return false; }
        const enemies = getUnitsAt(row, col).filter(u => u.side !== side);
        if (enemies.length === 0) { showToast(trText(`该格没有敌方单位`, `that tile no enemy unit`)); return false; }
        let infected = 0, skipped = 0, skippedPisces = 0;
        for (let enemy of enemies) {
            // 双鱼座：无法被鼠疫命中（不感染、不受伤）
            if (isPisces(enemy)) { skippedPisces++; continue; }
            if (enemy.virgoBlessed) { addLog(trText(`♍ ${enemy.cardName} 圣盾霸体免疫鼠疫！`, `♍ ${enemy.cardName} Virgo super armor immune to Plague!`)); skipped++; continue; }
            if (enemy.plagueInfected) { skipped++; continue; }
            enemy.plagueInfected = true;
            enemy.plagueOwnerSide = side;
            infected++;
        }
        if (skippedPisces > 0) addLog(trText(`🌊 双鱼座无法被鼠疫命中（${skippedPisces}个）`, `🌊 Pisces cannot be hit by Plague (${skippedPisces})`));
        if (infected === 0) {
            // 只有双鱼座时提示无法命中且不消耗手牌；全为已感染时沿用「已感染」提示；其余（如圣盾霸体）提示没有可感染目标
            const onlyPisces = skippedPisces > 0 && skippedPisces === enemies.length;
            const allAlreadyInfected = enemies.every(e => isPisces(e) || e.plagueInfected);
            showToast(onlyPisces
                ? trText(`🌊 双鱼座无法被鼠疫命中`, `🌊 Pisces cannot be hit by Plague`)
                : allAlreadyInfected
                    ? trText(`该格敌人已感染鼠疫`, `that tile enemy infect Plague`)
                    : trText(`该格没有可感染的敌方单位`, `that tile no can infect enemy unit`));
            return false;
        }
        if (!infiniteManaEnabled) gameState.players[side].mana -= cost;
        statAdd(side, 'energySpent', cost);
        gameState.players[side].hand.splice(cardIdx, 1);
        statAdd(side, 'cardsPlayed', 1);  // v16.54：鼠疫是实际打出的手牌
        returnCardToPool(side, card, '（鼠疫用掉）');  // 卡池闭环：功能卡用掉后回卡池（生成牌不回）
        if (gameState.selectedCardIdx === cardIdx) gameState.selectedCardIdx = -1;
        else if (gameState.selectedCardIdx > cardIdx) gameState.selectedCardIdx--;
        addLog(trText(`☣️ 鼠疫感染 ${ROW_NAMES[row]}${COLS[col]} 的 ${infected} 个敌人${skipped ? `（${skipped}个已感染，跳过）` : ""}`, `☣️ Plague infects ${infected} enemies at ${ROW_NAMES[row]}${COLS[col]}${skipped ? ` (${skipped} already infected, skipped)` : ""}`));
        showToast(trText(`☣️ 感染 ${infected} 个敌人`, `☣️ infect ${infected} enemy`));
        clearSkillTarget();
        renderUI();
        return true;
    }

    // ========== 戟兵蓄力横扫释放 ==========
    // 在下个我方回合开始时自动调用（game-flow.js startTurn）
    async function resolveHalberdierCharge(unit) {
        if (!unit.halberdierCharging) return;
        unit.halberdierCharging = false;
        unit.halberdierSkillUsed = true;

        // 眩晕检查：蓄力被打断
        if (unit.stun > 0) {
            addLog(trText(`${unit.cardName} 处于眩晕，蓄力横扫失效。`, `${unit.cardName} is in stun, charge sweep fails.`));
            showToast(trText(`😵 眩晕打断蓄力横扫`, `😵 stun interrupted charge sweep`));
            return;
        }

        const forward = getForwardDelta(unit.side);
        const frontRow = unit.row + forward;
        if (frontRow < 0 || frontRow > 4) {
            addLog(trText(`${unit.cardName} 蓄力横扫前方无有效横行，攻击失效。`, `${unit.cardName} charge sweep front no valid row, attack fails.`));
            showToast(trText(`⚔️ 横扫落空`, `⚔️ sweep misses`));
            return;
        }

        // 弱化检查：伤害无效
        if (unit.weakenedTurns > 0) {
            addLog(trText(`📉 ${unit.cardName} 被弱化，蓄力横扫伤害无效！`, `📉 ${unit.cardName} was weakened, charge sweep damage is negated!`));
            showToast(trText(`📉 横扫伤害无效`, `📉 sweep damage is negated`));
            return;
        }

        const targets = gameState.units.filter(u => u.row === frontRow && u.side !== unit.side && u.life > 0);
        if (targets.length === 0) {
            addLog(trText(`${unit.cardName} 蓄力横扫完成，但前方横行没有敌人。`, `${unit.cardName} charge sweep complete, but front row no enemies.`));
            showToast(trText(`⚔️ 横扫落空`, `⚔️ sweep misses`));
            return;
        }

        addLog(trText(`⚔️ ${unit.cardName} 蓄力横扫释放！对前一横行所有敌人造成3真伤！`, `⚔️ ${unit.cardName} charge sweep casts! to the one in front row all enemies deals 3 true damage!`));
        showToast(trText(`⚔️ 戟兵横扫！3真伤`, `⚔️ Halberdier sweep! 3 true damage`));
        for (let t of targets) {
            if (t.absoluteImmunityTurns > 0) {
                addLog(trText(`  ${t.cardName} 处于绝对免疫，免疫横扫伤害`, `${t.cardName} is in absolute immunity, immune sweep damage`));
                continue;
            }
            const source = { cardName: unit.cardName, side: unit.side, dmgType: "⚔️", row: unit.row, col: unit.col, id: unit.id, fromSkill: true };
            await applyDamageWithSource(t, 3, source, true, "⚔️");
            // v16.48：applyDamageWithSource 内部已 trackUnitDamage，这里不再重复记账（原实现会让双剑AOE单位伤害翻倍）
            // v18.57：具体伤害/剩余生命由统一伤害行输出，横扫只保留上方一条范围事件，不再逐目标重复数字。
        }
    }

    // ========== 反击兵蓄势反击爆炸 ==========
    async function resolveCounterBrace(unit) {
        if (!unit.braceActive) return;
        unit.braceActive = false;
        unit.braceShield = 0;
        const targets = gameState.units.filter(u =>
            u.side !== unit.side && u.life > 0 &&
            Math.abs(u.row - unit.row) <= 1 && Math.abs(u.col - unit.col) <= 1
        );
        if (targets.length === 0) {
            addLog(trText(`💢 ${unit.cardName} 蓄势反击爆炸，但周围没有敌方单位。`, `💢 ${unit.cardName} Brace Counter explode, but around no enemy unit.`));
            showToast(trText(`💢 蓄势反击爆炸`, `💢 Brace Counter explode`));
            return;
        }
        addLog(trText(`💢 ${unit.cardName} 蓄势反击爆炸！对周围 ${targets.length} 个敌人造成1点法伤！`, `💢 ${unit.cardName} Brace Counter explode! to around ${targets.length} enemy deals 1 magic damage!`));
        showToast(trText(`💢 蓄势反击爆炸！`, `💢 Brace Counter explode!`));
        for (let t of targets) {
            if (t.absoluteImmunityTurns > 0) {
                addLog(trText(`  ${t.cardName} 处于绝对免疫，免疫爆炸伤害`, `${t.cardName} is in absolute immunity, immune explode damage`));
                continue;
            }
            const source = { cardName: unit.cardName, side: unit.side, dmgType: "🔮", row: unit.row, col: unit.col, id: unit.id, fromSkill: true };
            await applyDamageWithSource(t, 1, source, false, "🔮");
        }
    }

    // ========== 双剑攻击按钮蓄力横扫（普通攻击形式，v16.37）==========
    // 镜中人式交互：选中双剑 → ⚔️攻击按钮 → 高亮横扫3格 → 点击任意高亮格确定 → 开始蓄力，
    // 下个我方回合自动释放AOE（打全部3格）。属于普通攻击：不受致盲/沉默（技能封锁）影响、
    // 不占技能位（不设 skillUsedThisTurn），眩晕/冷却/已行动等攻击资格检查照常。
    async function startDualswordCharge(attacker) {
        // 基本攻击资格检查（眩晕/重复蓄力/冷却/已行动——普通攻击语义）
        // v16.42：补回合归属校验（防联机越权/错误单位蓄力）
        if (!attacker || attacker.side !== gameState.turn) { showToast(trText(`不是你的回合`, `not your turn`)); return false; }
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
        if (attacker.isSweepCharging) { showToast(trText(`${attacker.cardName} 已经在蓄力中`, `${attacker.cardName} already at while charging`)); return false; }
        if (attacker.dualswordReleaseTurn) { showToast(trText(`双剑横扫蓄力已在本回合释放，不能再蓄力`, `Twin Swords sweep already released this turn, cannot charge again`)); return false; }
        if (attacker.skillCooldown > 0) { showToast(trText(`双剑横扫冷却中，还需${attacker.skillCooldown}小回合`, `Twin Swords sweep on cooldown, still need ${Math.ceil(attacker.skillCooldown/2)} Big Round`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经行动过`, `${attacker.cardName} has already acted`)); return false; }
        // 致盲/沉默豁免：这是普通攻击，不被致盲和技能封锁禁用

        // 计算AOE格子（横扫区域固定锚定自身：前2行左右各1格 + 前3行同列1格）
        const targets = calcDualswordAOECells(attacker);
        if (targets.length === 0) {
            showToast(trText(`当前位置无法横扫到任何格子`, `current position cannot sweep to any tile`));
            return false;
        }
        // 四眼仔行动干扰：区域有效后才消耗
        if (consumeNerdJamPending(attacker, "攻击")) return false;

        // 设置延迟攻击（锁定全部横扫格子）
        if (!gameState.dualswordDelayedAttacks) gameState.dualswordDelayedAttacks = [];
        gameState.dualswordDelayedAttacks.push({
            cells: targets.map(c => ({ row: c.row, col: c.col })),
            side: attacker.side, turnsLeft: 1,
            fromUnit: attacker.cardName, fromUnitId: attacker.id
        });

        attacker.isSweepCharging = true;
        attacker.skillCooldown = 2;
        attacker.attacksLeftThisTurn--;

        // 高亮AOE格子供UI显示
        gameState.dualswordAOEHighlight = targets;

        addLog(trText(`⚔️ ${attacker.cardName} 开始蓄力横扫，锁定前方${targets.length}个格子，下个我方回合自动释放范围攻击！`, `⚔️ ${attacker.cardName} start charge sweep, locks onto front ${targets.length} tile, next of your turns automatically casts area attack!`));
        showToast(trText(`⚔️ 双剑蓄力中...`, `⚔️ Twin Swords while charging...`));

        clearSkillTarget();
        renderUI();
        return true;
    }

    // ========== 标枪手突刺（强化普攻）==========
    // 消耗1次强化普攻：+1物伤，向前突进1格并对前一格所有敌人造成AOE伤害
    // 击杀后本回合普攻次数刷新
    async function performSpearmanThrustEffect(caster) {
        // 强化普攻（突刺）不属于普通攻击，不继承/触发苍鹰之羽的首击必中
        caster._guaranteedAttack = false;
        const forward = getForwardDelta(caster.side);

        // 尝试向前突进1格
        const dashRow = caster.row + forward;
        let dashed = false;
        if (dashRow >= 0 && dashRow <= 4) {
            // 不能突进到敌方城池行
            const isEnemyCastle = (caster.side === SIDE_PLAYER0 && dashRow === 0) || (caster.side === SIDE_PLAYER1 && dashRow === 4);
            if (!isEnemyCastle) {
                // 前方格有敌方单位时不能突进（v16.44：双鱼座可重合，不阻挡突进）
                const hasEnemy = hasBlockingEnemyAt(dashRow, caster.col, caster.side, caster);
                // 前方格己方已满时不能突进
                const cellFull = !canAddUnit(dashRow, caster.col, caster.side);
                if (!hasEnemy && !cellFull) {
                    caster.row = dashRow;
                    dashed = true;
                    addLog(trText(`🔱 ${caster.cardName} 突进至 ${ROW_NAMES[dashRow]}${COLS[caster.col]}！`, `🔱 ${caster.cardName} dash to ${ROW_NAMES[dashRow]} ${COLS[caster.col]} !`));
                    showToast(trText(`🔱 ${caster.cardName} 突进！`, `🔱 ${caster.cardName} dash!`));
                    applyShaLinCellBinding(caster);
                }
            }
        }
        if (!dashed) {
            addLog(trText(`🔱 ${caster.cardName} 无法突进，原地释放突刺。`, `🔱 ${caster.cardName} cannot dash, in place casts thrust.`));
        }

        // 弱化检查：突进正常发生，但伤害无效
        if (caster.weakenedTurns > 0) {
            addLog(trText(`📉 ${caster.cardName} 被弱化，突刺伤害无效！`, `📉 ${caster.cardName} was weakened, thrust damage is negated!`));
            showToast(trText(`📉 突刺伤害无效`, `📉 thrust damage is negated`));
            return;
        }

        // 计算突进后（或原地）的前一格
        const frontRow = caster.row + forward;
        const frontCol = caster.col;

        if (frontRow < 0 || frontRow > 4) {
            addLog(trText(`🔱 ${caster.cardName} 突刺完成，但前方无有效格子。`, `🔱 ${caster.cardName} thrust complete, but front no valid tile.`));
            showToast(trText(`🔱 突刺落空`, `🔱 thrust misses`));
            return;
        }

        // 判断前方是否为敌方城池行
        const enemyCastleRow = caster.side === SIDE_PLAYER0 ? 0 : 4;
        const isFrontCastle = (frontRow === enemyCastleRow);

        // v16.64：突刺 AOE 范围 = 突刺后的所在格 + 前一格（双鱼座不可选中，仍排除）
        const ownRow = caster.row, ownCol = caster.col;
        const enemies = gameState.units.filter(u =>
            u.side !== caster.side && u.life > 0 && !isPisces(u) &&
            ((u.row === ownRow && u.col === ownCol) || (u.row === frontRow && u.col === frontCol)));

        // 两格内既没有敌人也不是城池 → 落空
        if (enemies.length === 0 && !isFrontCastle) {
            addLog(trText(`🔱 ${caster.cardName} 突刺完成，但所在格与前一格都没有敌人。`, `🔱 ${caster.cardName} thrust complete, but neither its own tile nor the tile in front has enemies.`));
            showToast(trText(`🔱 突刺落空`, `🔱 thrust misses`));
            return;
        }

        // 有敌方单位时只攻击单位，没有单位时才攻击本体
        if (enemies.length > 0) {
            // 计算伤害：基础物伤 + 1（突刺加成）+ 其他增伤
            let dmg = caster.dmgValue + 1;
            const thrustBonusType = caster.dmgType === "⚔️" ? 'physical' : 'magic';
            if (caster.tempAttackBonus > 0 && canApplyTempAttackBonus(caster)) { dmg += caster.tempAttackBonus; addLog(trText(`${caster.cardName} 受到鼓手鼓舞，伤害+${caster.tempAttackBonus}！`, `${caster.cardName} takes Drummer inspire, damage + ${caster.tempAttackBonus} !`)); }
            if (caster.nextAttackBonus > 0 && canApplyBonus(caster, thrustBonusType)) { dmg += caster.nextAttackBonus; addLog(trText(`${caster.cardName} 受到祭献加成，伤害+${caster.nextAttackBonus}！`, `${caster.cardName} takes sacrifice bonus, damage + ${caster.nextAttackBonus} !`)); caster.nextAttackBonus = 0; }
            const shouldDouble = caster.nextAttackDouble && canApplyBonus(caster, thrustBonusType);
            if (shouldDouble) { dmg = dmg * 2; caster.nextAttackDouble = false; addLog(trText(`${caster.cardName} 触发酒类强化，伤害翻倍至 ${dmg}！`, `${caster.cardName} triggers wine empower, damage doubled to ${dmg} !`)); }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段（强化普攻同样享受）
            dmg = applyBasicAttackFixedBonuses(caster, dmg, thrustBonusType, true);

            // 战斗反馈：改为结算后按实际扣血总量提示（先开始累计；主伤害+断脊/雷刃等追加都计入）
            beginAttackDamageAcc(caster.id, null);

            // 对所有敌方单位造成AOE伤害，逐个检测击杀（含守卫/盾兵代为承受导致的击杀）
            const source = { cardName: caster.cardName, side: caster.side, dmgType: "⚔️", row: caster.row, col: caster.col, id: caster.id, life: caster.life };
            for (let e of [...enemies]) {
                const enemyId = e.id;
                await applyDamageWithSource(e, dmg, source, false, "⚔️");
                if (!gameState.attackedEnemyIds.includes(enemyId)) gameState.attackedEnemyIds.push(enemyId);
            }

            const thrustDealt = takeAttackDamageAcc();  // 本次突刺的实际扣血总量
            addLog(trText(`🔱 ${caster.cardName} 突刺！对所在格与前一格 ${enemies.length} 个敌人共造成 ${thrustDealt} 物伤！`, `🔱 ${caster.cardName} thrust! to its own tile and the tile in front ${enemies.length} enemy deals ${thrustDealt} physical damage!`));
            showToast(trText(`🔱 突刺！${thrustDealt}伤害`, `🔱 thrust! ${thrustDealt} damage`));

            // v19.13：击杀刷新统一由 resolveKillRewards 处理（普攻/突刺/AOE 多杀同口径），此处不再重复。
            renderUI();  // 刷新后更新棋盘上的攻击次数显示
            return;
        }

        // 前方没有敌方单位但为敌方城池行 → 攻击本体（统一伤害结算，含全部增伤/装备特效/吸血，突刺基础=物伤+1）
        const enemySide = caster.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
        const dmg = applyBaseAttackDamage(caster, enemySide, caster.dmgValue + 1);
        showFloatText(enemyCastleRow, frontCol, '-' + dmg, 'damage');
        flashCellHit(enemyCastleRow, frontCol);
        flashCellAttack(caster.row, caster.col);
        showAttackBeam(caster.row, caster.col, enemyCastleRow, frontCol);
        // 本体伤害贡献追踪（v16.30：按阵营+卡名记账）
        trackUnitDamage(caster, dmg);
        // v17.89：突刺本体也补记 baseDamage/totalDamage
        statAdd(caster.side, 'baseDamage', dmg);
        statAdd(caster.side, 'totalDamage', dmg);
        addLog(trText(`🔱 ${caster.cardName} 突刺攻击敌方本体造成 ${dmg} 伤害！剩余❤️ ${gameState.players[enemySide].hp}`, `🔱 ${caster.cardName} thrust attack enemy base deals ${dmg} damage! left ❤️ ${gameState.players[enemySide].hp}`));
        showToast(trText(`🔱 突刺本体！${dmg}伤害`, `🔱 thrust base! ${dmg} damage`));
        if (gameState.players[enemySide].hp <= 0) {
            addLog(trText(`🎉 游戏结束！ ${caster.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${caster.side === 0 ? "蓝方" : "红方"} Victory!`));
            await finalizeGame(caster.side);
        }
        renderUI();
    }