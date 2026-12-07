// ========== 战斗·护盾与减伤（从 battle-engine.js 拆分）==========
// findGuardToAbsorb / tryUseShieldToAbsorb / tryYangYuhuanDefend / recalcShieldValue 等
    function findGuardToAbsorb(targetUnit, damageAmount) {
        if (targetUnit.cardName === "守卫") return null;
        const sameRowUnits = gameState.units.filter(u => u.row === targetUnit.row && u.side === targetUnit.side);
        const guards = sameRowUnits.filter(u => u.cardName === "守卫" && u !== targetUnit && u.life > 0 && !u.isMirror);
        if (guards.length === 0) return null;
        return guards[0];
    }

    function findShieldGuardToAbsorb(targetUnit, damageAmount) {
        if (targetUnit.cardName === "盾兵") return null;
        const sameColUnits = gameState.units.filter(u => u.col === targetUnit.col && u.side === targetUnit.side);
        const shieldGuards = sameColUnits.filter(u => u.cardName === "盾兵" && u !== targetUnit && u.life > 0 && !u.isMirror);
        if (shieldGuards.length === 0) return null;
        return shieldGuards[0];
    }

    async function tryUseShieldToAbsorb(targetUnit, damageAmount) {
        const player = gameState.players[targetUnit.side];
        const shieldIdx = player.hand.findIndex(c => c.name === "护盾");
        if (shieldIdx === -1) return false;
        const shield = player.hand[shieldIdx];
        if (!infiniteManaEnabled && player.mana < shield.cost) return false;
        // AI 自动决策：关键单位受到致命伤害或费用充裕时使用护盾
        if (aiOwnsSide(targetUnit.side)) {
            const isLethal = targetUnit.life <= damageAmount;
            const isValuable = targetUnit.dmgValue >= 2 || targetUnit.cardName === "军营" || targetUnit.cardName === "费机";
            const manaPlenty = player.mana >= 5;
            if (isLethal && (isValuable || manaPlenty)) {
                if (!infiniteManaEnabled) player.mana -= shield.cost;
                statAdd(targetUnit.side, 'energySpent', shield.cost);
                player.hand.splice(shieldIdx, 1);
                statAdd(targetUnit.side, 'cardsPlayed', 1);  // v16.54：护盾也是实际打出的手牌
                returnCardToPool(targetUnit.side, shield, '（护盾用掉）');  // 卡池闭环：手牌护盾用掉后回卡池（生成牌不回）
                if (gameState.selectedCardIdx === shieldIdx) gameState.selectedCardIdx = -1;
                else if (gameState.selectedCardIdx > shieldIdx) gameState.selectedCardIdx--;
                addLog(trText(`🤖 AI 使用护盾抵挡对 ${targetUnit.cardName} 的 ${damageAmount} 点伤害`, `🤖 AI use shield blocks to ${targetUnit.cardName} of ${damageAmount} damage`));
                statAdd(targetUnit.side, 'shieldAbsorbed', damageAmount);
                return true;
            }
            return false;
        }
        const confirmMsg = `是否使用手牌中的护盾（消耗 ${shield.cost} 费）抵挡对 ${targetUnit.cardName} 的 ${damageAmount} 点伤害？`;
        // 远程联机：防御决策方是被攻击方
        if (networkActive()) networkPromptSide = targetUnit.side;
        const useShield = await showConfirm(confirmMsg, true); // forceShow: 防御提示必须向人类展示
        if (useShield) {
            if (!infiniteManaEnabled) player.mana -= shield.cost;
            statAdd(targetUnit.side, 'energySpent', shield.cost);
            player.hand.splice(shieldIdx, 1);
            statAdd(targetUnit.side, 'cardsPlayed', 1);  // v16.54：护盾也是实际打出的手牌
            returnCardToPool(targetUnit.side, shield, '（护盾用掉）');  // 卡池闭环：手牌护盾用掉后回卡池（生成牌不回）
            addLog(trText(`护盾从手牌中消耗（消耗 ${shield.cost} 费），抵挡了 ${damageAmount} 点伤害。`, `shield from hand costs (costs ${shield.cost} cost), blocks ${damageAmount} damage.`));
            statAdd(targetUnit.side, 'shieldAbsorbed', damageAmount);
            showToast(trText(`🛡️ 护盾抵挡伤害（-${shield.cost}费）`, `🛡️ shield block damage (- ${shield.cost} cost)`));
            if (gameState.selectedCardIdx === shieldIdx) gameState.selectedCardIdx = -1;
            else if (gameState.selectedCardIdx > shieldIdx) gameState.selectedCardIdx--;
            return true;
        }
        return false;
    }

    // 血舞防御：提取为独立函数，所有伤害路径统一调用
    // v11.92：一次性按「完全抵消本次伤害所需次数」询问（每次抵消 2 点；不足时询问消耗全部剩余次数）
    async function tryYangYuhuanDefend(target, dmg) {
        // 用临时标记防止同一伤害被多次询问
        if (target._yangDefendChecked) return dmg;
        if (target.cardName !== '血舞' || (target.extraAttacks || 0) <= 0 || dmg <= 0) return dmg;  // 非血舞 / 无额外攻速 / 0 伤害：不询问
        target._yangDefendChecked = true;
        const avail = target.extraAttacks;
        const need = Math.min(avail, Math.ceil(dmg / 2));      // 完全抵消所需次数（上限为现有次数）
        const canFullyNegate = need * 2 >= dmg;
        const negateAmount = Math.min(dmg, need * 2);
        // AI 自动防御：有额外攻速且受伤时始终抵消（按需要次数一次扣够）
        if (aiOwnsSide(target.side)) {
            dmg -= negateAmount;
            target.extraAttacks -= need;
            target.attacksLeftThisTurn = Math.max(0, (target.attacksLeftThisTurn || 0) - need);
            addLog(trText(`🤖 AI 血舞消耗${need}次额外攻速抵消 ${negateAmount} 点伤害${canFullyNegate ? '（完全抵消）' : '（次数不足，剩余伤害继续结算）'}`, `🤖 AI Blood Dance costs ${need} times extra Attack Count negates ${negateAmount} damage`));
            target._yangDefendChecked = false;
            return dmg;
        }
        // 远程联机：防御决策方是被攻击方
        if (networkActive()) networkPromptSide = target.side;
        const tip = canFullyNegate
            ? `💃 血舞：本次受到 ${dmg} 点伤害，消耗 ${need} 次额外攻速（每次抵消2点）可完全抵消，是否使用？（当前额外攻速${avail}）`
            : `💃 血舞：本次受到 ${dmg} 点伤害，即使消耗全部 ${need} 次额外攻速（只能抵消 ${negateAmount} 点，剩余 ${dmg - negateAmount} 点仍会承受）是否使用？（当前额外攻速${avail}）`;
        const wantDefend = await showConfirm(trText(tip, tip), true); // forceShow: 防御提示必须向人类展示
        if (wantDefend) {
            dmg -= negateAmount;
            target.extraAttacks -= need;
            target.attacksLeftThisTurn = Math.max(0, (target.attacksLeftThisTurn || 0) - need);
            addLog(trText(`💃 血舞消耗${need}次额外攻速，抵消 ${negateAmount} 点伤害${canFullyNegate ? '（完全抵消）' : `（剩余 ${dmg} 点）`}！剩余额外攻速 ${target.extraAttacks}`, `💃 Blood Dance costs ${need} times extra Attack Count, negates ${negateAmount} damage! left extra Attack Count ${target.extraAttacks}`));
            showToast(trText(`💃 血舞消耗${need}次 · 抵消 ${negateAmount} 伤害`, `💃 Blood Dance costs ${need}, negates ${negateAmount}`));
        } else {
            addLog(trText(`💃 血舞放弃使用防御`, `💃 Blood Dance chose not to use defense`));
        }
        // 重置标记，允许同一回合后续伤害再次触发询问
        target._yangDefendChecked = false;
        return dmg;
    }

    // 枷锁猎手：自带护盾破碎后触发绝对免疫 + 永久移速/攻速加成
    function triggerChainedHunterImmunity(target) {
        target.absoluteImmunityTurns = 2;
        target.extraAttacks = (target.extraAttacks || 0) + 1;
        target.attacksLeftThisTurn = (target.attacksLeftThisTurn || 0) + 1;
        target.speed = target.speed + 1;
        target.movesLeftThisTurn = (target.movesLeftThisTurn || 0) + 1;
    }

    // 计算单位外来护盾总量（按来源汇总）
    function getExternalShieldTotal(unit) {
        const sources = unit.externalShieldSources;
        if (!sources) return 0;
        let total = 0;
        for (const id in sources) total += sources[id];
        return total;
    }

    // 重算总护盾 = 自带护盾 + 外来护盾总量
    function recalcShieldValue(unit) {
        unit.shieldValue = (unit.nativeShieldValue || 0) + getExternalShieldTotal(unit);
    }

    // ===== 处女座·圣盾祝福（v18.57：支持多个处女座祝福同一友方） =====
    // 旧实现只用 virgoBlessBy 记录「一个」来源：第二个处女座祝福同一目标时，当回合两个来源都在所以有 2 点护盾，
    // 但下回合 startTurn 只按 virgoBlessBy 刷新最后那个来源 → 只剩 1 点。改为 virgoBlessIds 保存全部来源，
    // 每个来源各 1 点/回合；virgoBlessed / virgoBlessBy 作为兼容字段保留（布尔 + 最后来源）。
    function getVirgoBlessIds(unit) {
        if (!unit) return [];
        if (!Array.isArray(unit.virgoBlessIds)) {
            unit.virgoBlessIds = (unit.virgoBlessed && unit.virgoBlessBy !== null && unit.virgoBlessBy !== undefined)
                ? [unit.virgoBlessBy] : [];
        }
        return unit.virgoBlessIds;
    }
    function addVirgoBless(target, virgoId) {
        if (!target || virgoId === null || virgoId === undefined) return [];
        const ids = getVirgoBlessIds(target);
        if (!ids.some(id => String(id) === String(virgoId))) ids.push(virgoId);
        target.virgoBlessed = true;
        target.virgoBlessBy = ids[ids.length - 1];
        if (!target.externalShieldSources) target.externalShieldSources = {};
        target.externalShieldSources['virgo_' + virgoId] = 1;
        if (typeof recalcShieldValue === 'function') recalcShieldValue(target);
        return ids;
    }
    function removeVirgoBlessSource(target, virgoId) {
        if (!target || virgoId === null || virgoId === undefined) return 0;
        const ids = getVirgoBlessIds(target).filter(id => String(id) !== String(virgoId));
        target.virgoBlessIds = ids;
        if (target.externalShieldSources) delete target.externalShieldSources['virgo_' + virgoId];
        if (ids.length > 0) { target.virgoBlessed = true; target.virgoBlessBy = ids[ids.length - 1]; }
        else { target.virgoBlessed = false; target.virgoBlessBy = null; }
        if (typeof recalcShieldValue === 'function') recalcShieldValue(target);
        return ids.length;
    }
    // 回合开始：清掉已死亡/离场的处女座来源，给剩余每个来源补 1 点护盾；返回剩余层数。
    function refreshVirgoBlessing(unit) {
        if (!unit) return 0;
        const aliveIds = [];
        for (const id of getVirgoBlessIds(unit)) {
            const virgo = gameState.units.find(x => String(x.id) === String(id) && x.cardName === '处女座' && x.life > 0 && !x.isMirror);
            if (virgo) aliveIds.push(id);
            else if (unit.externalShieldSources) delete unit.externalShieldSources['virgo_' + id];
        }
        unit.virgoBlessIds = aliveIds;
        if (aliveIds.length > 0) {
            if (!unit.externalShieldSources) unit.externalShieldSources = {};
            for (const id of aliveIds) unit.externalShieldSources['virgo_' + id] = 1;
            unit.virgoBlessed = true;
            unit.virgoBlessBy = aliveIds[aliveIds.length - 1];
        } else {
            unit.virgoBlessed = false;
            unit.virgoBlessBy = null;
        }
        if (typeof recalcShieldValue === 'function') recalcShieldValue(unit);
        return aliveIds.length;
    }

    // 护盾吸收：优先消耗外来护盾（按来源逐个扣除），再消耗自带护盾；返回剩余伤害与自带护盾是否破碎
    function absorbUnitShield(target, amount) {
        const nativeShield = target.nativeShieldValue || 0;
        let remaining = amount;
        let absorbedExternal = 0;
        let absorbedNative = 0;

        // 优化（v11.41，行为等价）：外来护盾总量只遍历一次来源表
        // 原实现在「本次可吸收量」与 recalcShieldValue（重算 shieldValue）中各遍历一次
        const sources = target.externalShieldSources;
        const externalTotal = sources ? getExternalShieldTotal(target) : 0;
        // 先消耗外来护盾（按来源）
        if (sources) {
            const toAbsorb = Math.min(externalTotal, remaining);
            if (toAbsorb > 0) {
                let left = toAbsorb;
                for (const id in sources) {
                    if (left <= 0) break;
                    const take = Math.min(sources[id], left);
                    sources[id] -= take;
                    left -= take;
                    if (sources[id] <= 0) delete sources[id];
                }
                absorbedExternal = toAbsorb;
                remaining -= absorbedExternal;
            }
        }

        // 再消耗自带护盾
        let nativeBroken = false;
        if (nativeShield > 0 && remaining > 0) {
            absorbedNative = Math.min(nativeShield, remaining);
            remaining -= absorbedNative;
            target.nativeShieldValue = nativeShield - absorbedNative;
            nativeBroken = absorbedNative > 0 && absorbedNative >= nativeShield;
        }

        // 等价于 recalcShieldValue(target)：自带护盾已就近更新，外来余量 = 总量 - 本次吸收量
        target.shieldValue = (target.nativeShieldValue || 0) + Math.max(0, externalTotal - absorbedExternal);
        return { remaining, nativeBroken, absorbedExternal, absorbedNative };
    }

    // 替伤者自身防御结算：守卫/盾兵代为承受时，其护盾、减伤、免疫、无敌正常生效
    // 返回 { remaining, blocked }：blocked=true 表示替伤伤害被完全挡下（无需继续扣血）
    // ⚠️ DEPRECATED（v16.30 审计）：全仓无调用点——替伤实际上由 applyDamageWithSource 的递归结算完成
    //    （`{ derived:true, redirected:true }` 走完整伤害链）。本函数保留了另一套减伤顺序，
    //    若以后有人接上它，会与主链产生不一致的结算法。新代码请勿使用；保留仅为旧分支引用不报错。
    async function applyRedirectTargetDefense(actualTarget, amount, effectiveDmgType, isUnblockable, source) {
        const isNumb = actualTarget && actualTarget.cardName === "麻木者";
        // 麻木者：不能获得任何减伤和免疫加成（绝对免疫除外）——替伤防御同样跳过
        // 碎镜减伤
        if (actualTarget.pureSkyDamageReduction && !isUnblockable && !isNumb) {
            amount = Math.floor(amount * 0.7);
            addLog(trText(`🌌 ${actualTarget.cardName} 碎镜减伤，替伤伤害降至${amount}`, `🌌 ${actualTarget.cardName} Shattered Mirror damage reduction, redirected damage drops to ${amount}`));
            if (amount === 0) return { remaining: 0, blocked: true };
        }
        // 虚无之衣：生命上限>4时受伤-1
        if (actualTarget.equipmentId === 'voidCloak' && (actualTarget.maxLife || 0) > 4 && !isUnblockable && !isNumb) {
            amount = Math.max(0, amount - 1);
            addLog(trText(`🫥 ${actualTarget.cardName} 虚无之衣减伤1点（当前伤害${amount}）`, `🫥 ${actualTarget.cardName} Cloak of Void damage reduction 1 (current damage ${amount} )`));
            if (amount === 0) return { remaining: 0, blocked: true };
        }
        // 蔷薇·盟誓：替伤者自身也享受「每次受到伤害-1」（与碎镜/虚无同一位置，真伤与麻木者无效）
        if ((actualTarget.roseOathTurns || 0) > 0 && !isUnblockable && !isNumb && amount > 0) {
            amount -= 1;
            if (amount < 0) amount = 0;
            addLog(trText(`🌹 ${actualTarget.cardName} 盟誓减伤：替伤伤害-1（当前${amount}）`, `🌹 ${actualTarget.cardName} oath: redirected damage -1 (now ${amount})`));
            if (amount === 0) return { remaining: 0, blocked: true };
        }
        // 绝对免疫：替伤伤害也免疫
        if (actualTarget.absoluteImmunityTurns > 0) {
            addLog(trText(`${actualTarget.cardName} 处于绝对免疫状态，免疫替伤伤害！`, `${actualTarget.cardName} is in absolute immunity state, immune redirected damage!`));
            showToast(trText(`🔒 ${actualTarget.cardName} 绝对免疫`, `🔒 ${actualTarget.cardName} absolute immunity`));
            return { remaining: 0, blocked: true };
        }
        // 无敌延迟死亡：记录最后一个攻击该单位的敌方（v16.29）
        if (amount > 0) rememberInvincibleAttacker(actualTarget, source);
        // 无敌：替伤伤害扣血但不会死亡
        if (actualTarget.invincibleTurns > 0 && !isNumb) {
            actualTarget.life -= amount;
            if (typeof expTrackDamageTaken === 'function') expTrackDamageTaken(actualTarget.side, amount);  // v19.6 承伤成就记账
            showFloatText(actualTarget.row, actualTarget.col, '-' + amount, 'damage');
            flashCellHit(actualTarget.row, actualTarget.col);
            if (source) {
                flashCellAttack(source.row, source.col);
                if (source.row !== actualTarget.row || source.col !== actualTarget.col) {
                    showAttackBeam(source.row, source.col, actualTarget.row, actualTarget.col);
                }
            }
            if (actualTarget.life <= 0) {
                actualTarget.life = 1;
                actualTarget.pendingDeath = true;
                addLog(trText(`${actualTarget.cardName} 处于无敌状态，替伤伤害致命但暂不死亡，无敌结束后将死亡！`, `${actualTarget.cardName} is in invincible state, redirected damage lethal but temporarily not died, invincible will died!`));
            } else {
                addLog(trText(`${actualTarget.cardName} 处于无敌状态，替伤 ${amount} 伤害但不会死亡，当前生命 ${actualTarget.life}`, `${actualTarget.cardName} is in invincible state, redirected ${amount} damage but no will died, current HP ${actualTarget.life}`));
            }
            return { remaining: 0, blocked: true };
        }
        // 蓄势护盾
        if ((actualTarget.braceShield || 0) > 0 && !isUnblockable && !isNumb) {
            const absorbed = Math.min(actualTarget.braceShield, amount);
            actualTarget.braceShield -= absorbed;
            amount -= absorbed;
            actualTarget.counterBonus = (actualTarget.counterBonus || 0) + absorbed;
            addLog(trText(`🛡️ ${actualTarget.cardName} 的蓄势护盾吸收 ${absorbed} 点替伤伤害，反击增伤 +${absorbed}（当前${actualTarget.counterBonus}）`, `🛡️ ${actualTarget.cardName} of Brace Shield absorbs ${absorbed} point redirected damage, counter bonus damage + ${absorbed} (current ${actualTarget.counterBonus} )`));
            if (amount <= 0) {
                showFloatText(actualTarget.row, actualTarget.col, '蓄势护盾', 'shield');
                return { remaining: 0, blocked: true };
            }
        }
        // 护盾（外来→自带）
        if ((actualTarget.shieldValue || 0) > 0 && !isUnblockable && !isNumb) {
            const absorb = absorbUnitShield(actualTarget, amount);
            amount = absorb.remaining;
            if (absorb.absorbedExternal > 0) addLog(trText(`${actualTarget.cardName} 的外来护盾抵消了 ${absorb.absorbedExternal} 点替伤伤害`, `${actualTarget.cardName} of external shield negates ${absorb.absorbedExternal} point redirected damage`));
            if (absorb.absorbedNative > 0) addLog(trText(`${actualTarget.cardName} 的自带护盾抵消了 ${absorb.absorbedNative} 点替伤伤害`, `${actualTarget.cardName} of innate shield negates ${absorb.absorbedNative} point redirected damage`));
            if (absorb.absorbedExternal + absorb.absorbedNative > 0) {
                addLog(trText(`${actualTarget.cardName} 的护盾共抵消了 ${absorb.absorbedExternal + absorb.absorbedNative} 点替伤伤害（剩余护盾 ${actualTarget.shieldValue}）`, `${actualTarget.cardName}'s shields negated ${absorb.absorbedExternal + absorb.absorbedNative} redirected damage in total (shields left: ${actualTarget.shieldValue})`));
            }
            // 枷锁猎手自带护盾破碎时，触发绝对免疫，忽略多余伤害
            if (absorb.nativeBroken && actualTarget.cardName === "枷锁猎手") {
                triggerChainedHunterImmunity(actualTarget);
                addLog(trText(`${actualTarget.cardName} 自带护盾破碎！触发绝对免疫，移速+1，攻速+1！多余伤害忽略！`, `${actualTarget.cardName}'s innate shield shattered! Absolute immunity triggered, Speed +1, Attack Count +1! Excess damage ignored!`));
                showToast(trText(`🔓 ${actualTarget.cardName} 护盾破碎，绝对免疫！`, `🔓 ${actualTarget.cardName} shield breaks, absolute immunity!`));
                return { remaining: 0, blocked: true };
            }
            if (amount <= 0) return { remaining: 0, blocked: true };
        }
        // 暗影纱法术护盾
        if (effectiveDmgType === '🔮' && (actualTarget.magicShieldValue || 0) > 0 && !isUnblockable && !isNumb) {
            if (actualTarget.magicShieldValue >= amount) {
                actualTarget.magicShieldValue -= amount;
                addLog(trText(`🧥 ${actualTarget.cardName} 的暗影纱抵消了 ${amount} 点替伤法术伤害`, `🧥 ${actualTarget.cardName} of Shadow Veil negates ${amount} point redirected magic damage`));
                showFloatText(actualTarget.row, actualTarget.col, '法术护盾', 'shield');
                return { remaining: 0, blocked: true };
            } else {
                amount -= actualTarget.magicShieldValue;
                addLog(trText(`🧥 ${actualTarget.cardName} 的暗影纱抵消了 ${actualTarget.magicShieldValue} 点替伤法术伤害`, `🧥 ${actualTarget.cardName} of Shadow Veil negates ${actualTarget.magicShieldValue} point redirected magic damage`));
                actualTarget.magicShieldValue = 0;
            }
        }
        // 手牌护盾
        if (!isUnblockable && !isNumb) {
            const shielded = await tryUseShieldToAbsorb(actualTarget, amount);
            if (shielded) return { remaining: 0, blocked: true };
        }
        return { remaining: amount, blocked: false };
    }

