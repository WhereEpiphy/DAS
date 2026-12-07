// ========== 主动技能辅助函数 ==========
// 所有技能逻辑已迁移至 SKILL_DEFS 声明式配置（见 skill-config.js）
// 本文件仅保留无法声明化的全局辅助函数：
//   consumeNerdJamPending - 四眼仔行动干扰消费
//   restoreActionsAfterStunCleanse - 解除眩晕后恢复被封锁的本回合行动
//   purifyAllFriendly     - 净化师被动清除负面效果

    // ========== 四眼仔行动干扰消费 ==========
    // 在单位执行主动操作（移动/攻击/技能/换位/回绫罗/碎镜）前调用，如果 nerdJamPending 为 true 则消耗并无效化本次操作
    function consumeNerdJamPending(unit, actionName) {
        if (!unit || !gameState.nerdJamPending[unit.side]) return false;
        gameState.nerdJamPending[unit.side] = false;
        addLog(trText(`👓 行动干扰生效！${unit.cardName} 的${actionName}被无效化！`, `👓 Action Jam takes effect! ${unit.cardName} of ${actionName} was negated!`));
        showToast(trText(`👓 行动干扰！${unit.cardName} 的${actionName}被无效化`, `👓 Action Jam! ${unit.cardName} of ${actionName} was negated`));
        // L-2：行动干扰在无效化行动的同时消耗对应行动次数，防止玩家重新选单位反复白嫖
        if (actionName === "技能") {
            unit.skillUsedThisTurn = true;
        } else if (actionName === "攻击") {
            if (unit.attacksLeftThisTurn !== undefined && unit.attacksLeftThisTurn > 0) unit.attacksLeftThisTurn--;
        } else if (actionName === "移动") {
            // 无效化移动时同样消耗本次移动次数（L-2），防止换单位反复白嫖
            if (unit.movesLeftThisTurn !== undefined && unit.movesLeftThisTurn > 0) unit.movesLeftThisTurn--;
            if (unit.movesLeftThisTurn !== undefined && unit.movesLeftThisTurn <= 0) unit.moved = true;
        } else if (actionName === "换位") {
            // 换位是每回合一次的操作：被无效化时标记本回合已换位，不能立刻重试
            unit.mirrorSwappedThisTurn = true;
        } else if (actionName === "回绫罗") {
            // 回绫罗是一次位移操作：被无效化时消耗本回合移动机会
            if (unit.movesLeftThisTurn !== undefined) unit.movesLeftThisTurn = 0;
            unit.moved = true;
        } else if (actionName === "碎镜") {
            // 碎镜激活是一次性主动操作：被无效化时视为已消耗
            unit.pureSkyUsed = true;
        }
        if (actionName === "技能") clearSkillTarget();
        gameState.selectedUnitId = null;
        renderUI();
        return true;
    }

    // ========== 解除眩晕后的行动恢复（v16.96） ==========
    // startTurn 对眩晕单位写入「跳过本回合行动」：moved=true / attacksLeftThisTurn=0 / skillUsedThisTurn=true
    // （鞑靼除外，野蛮意志被控制时仍可施放）。若中途被火人同列庇护、净化师等解除眩晕，
    // 必须把这组标记还原，否则该单位攻击次数仍为 0、UI 仍显示「已行动」，出现「解控后不能攻击」。
    // 攻击次数按回合开始公式重算：1 + 额外攻速 + 绫罗离身 + 射手座连射蓄势（上限3）；
    // 移动是否恢复沿用 startTurn 的独立口径（移动次数/友方位移/蓄力仍各自限制），不在这里凭空加移动。
    function restoreActionsAfterStunCleanse(unit) {
        if (!unit || unit.life <= 0 || unit.superCharging) return false;
        if (!(unit.moved === true && (unit.attacksLeftThisTurn || 0) === 0)) return false;
        let atk = 1 + (unit.extraAttacks || 0) + (unit.riluoPlaced ? 1 : 0);
        if (unit.cardName === "射手座") atk += Math.min(3, unit.sagittariusBonus || 0);
        unit.attacksLeftThisTurn = atk;
        unit.skillUsedThisTurn = false;
        const canMove = !unit.displacedByAllySkillThisTurn
            && (unit.movesLeftThisTurn === undefined || unit.movesLeftThisTurn > 0);
        unit.moved = !canMove;
        return true;
    }

    // ========== 净化口径（净化师 / 雅典娜共用，v16.92） ==========
    // 与净化师卡面一致：眩晕 / 沉默 / 弱化 / 致盲 / 定身 / 鼠疫。
    // 明确不解除：天蝎座蝎毒（卡面「无法被任何方式净化」）、魔矢人魔矢（卡面「不能被霸体/净化解除」）、
    // 天龙座龙焰、水瓶座技能封锁、禁卫手牌禁用、凝血禁疗（noHeal）等特殊/不可净化标记；也不清任何正面状态（护盾/免疫/祝福等）。
    // opts.restoreAction：解除眩晕后恢复被「眩晕跳过行动」封锁的本回合移动/攻击/技能（净化师回合开始路径需要；
    // 雅典娜在敌方回合判定格挡，行动次数由下个我方回合 startTurn 统一刷新，故不传）。
    function cleanseUnitNegativeEffects(unit, opts = {}) {
        if (!unit) return [];
        opts = opts || {};
        const cleared = [];
        if (unit.stun > 0) {
            unit.stun = 0; unit.stunnedBy = null; cleared.push('眩晕');
            if (opts.restoreAction) restoreActionsAfterStunCleanse(unit);
        }
        if (unit.silenced > 0) { unit.silenced = 0; cleared.push('沉默'); }
        if (unit.weakenedTurns > 0) { unit.weakenedTurns = 0; cleared.push('弱化'); }
        if (unit.eagleEyeTurns > 0) { unit.eagleEyeTurns = 0; cleared.push('致盲'); }
        if (unit.shaLinBindTurn > 0) {
            unit.shaLinBindTurn = 0; unit.shaLinBindRow = -1; unit.shaLinBindCol = -1; cleared.push('定身');
        }
        if (unit.plagueInfected) { unit.plagueInfected = false; unit.plagueOwnerSide = null; cleared.push('鼠疫'); }
        return cleared;
    }

    // 雅典娜格挡判定后的自我净化：成功/失败共用。只在实际清除了状态时写公开战报（不记助攻——纯自身强化）。
    // 注意：此处发生在敌方回合，不恢复行动次数；下个我方回合 startTurn 会按正常规则刷新。
    function cleanseAthenaAfterBlock(unit) {
        if (!unit) return [];
        const cleared = cleanseUnitNegativeEffects(unit);
        if (cleared.length > 0) {
            addLog(trText(`🛡️ ${unit.cardName} 格挡判定后净化自身：${cleared.join('、')}`, `🛡️ ${unit.cardName} cleanses itself after block: ${cleared.join(', ')}`));
        }
        return cleared;
    }

    // ========== 净化师被动：清除友方所有控制与负面效果 ==========
    function purifyAllFriendly(side) {
        for(let u of gameState.units) {
            if(u.side === side) {
                // 回合开始净化需要恢复被眩晕封锁的本回合行动；status 口径与雅典娜共用
                const cleared = cleanseUnitNegativeEffects(u, { restoreAction: true });
                if(cleared.length > 0) {
                    addLog(trText(`${u.cardName} 被净化：${cleared.join('、')}`, `${u.cardName} was purified: ${cleared.join('、')}`));
                    // 助攻埋点（被动增益）：净化师实际净化了友方
                    if (typeof recordAssistEvent === 'function') {
                        for (const p of gameState.units) {
                            if (p.side === side && p.cardName === "净化师" && p.life > 0) recordAssistEvent('buff', p, u);
                        }
                    }
                }
            }
        }
        // 注：净化师不解除禁卫的手牌禁用（禁卫禁用是独立机制，仅随回合递减自然解除）
    }
