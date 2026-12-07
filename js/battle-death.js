// ========== 战斗·死亡与移除（从 battle-engine.js 拆分）==========
// removeUnit / triggerPlagueDeath / hunterExecute / triggerDeathPassive：单位死亡/移除/亡语
    // ========== 状态初始化（死亡 / 变形 共用，双向清理）==========
    // 目的：死亡后单位不残留任何临时状态（复活时天然是初始态）；变形时同样清干净。
    // 双向清理：魔矢(归还魔矢人攻击力)、致盲(清除施法者目标记录)、弱化/定身(清除施法者绑定)。
    function resetUnitTransientState(unit, opts) {
        if (!unit) return;
        const keepAction = !!(opts && opts.keepAction);
        if (unit.magicArrowMarkerId != null) {
            const marker = gameState.units.find(u => u.id === unit.magicArrowMarkerId);
            if (marker) {
                marker.dmgValue -= (marker.magicArrowBuff || 0);
                marker.magicArrowBuff = 0;
                if (marker.magicArrowTargetId === unit.id) marker.magicArrowTargetId = null;
            }
            unit.magicArrowMarkerId = null;
            unit.magicArrowDebuff = 0;
        }
        for (const u of gameState.units) {
            if (u.eagleEyeTargets && u.eagleEyeTargets.length) u.eagleEyeTargets = u.eagleEyeTargets.filter(id => id !== unit.id);
            if (u.weakenedEnemies && u.weakenedEnemies.length) u.weakenedEnemies = u.weakenedEnemies.filter(x => x !== unit.id && (!x || x.id !== unit.id));
            if (u.shaLinBindTargetId === unit.id) u.shaLinBindTargetId = null;
        }
        unit.stun = 0; unit.stunnedBy = null;
        unit.silenced = 0;
        unit.eagleEyeTurns = 0; unit.eagleEyeTargets = [];
        unit.weakenedTurns = 0; unit.weakenedEnemies = [];
        unit.shaLinBindTurn = 0; unit.shaLinBindRow = -1; unit.shaLinBindCol = -1;
        unit.savageWillTurns = 0;
        unit.magicArrowMarkerId = null; unit.magicArrowDebuff = 0;
        unit.extraAttacks = 0;
        if (!keepAction) { unit.attacksLeftThisTurn = 0; unit.moved = true; unit.movesLeftThisTurn = 0; unit._movesUsedThisTurn = 0; }
        unit.skillUsedThisTurn = false;
        unit.bladeDemonAttackCount = 0;  // 刀魔：死亡/变形/复活初始化清零普攻计数与技能一次性标记
        unit.bladeDemonSkillUsed = false;
        unit.yanSunKillCount = 0;  // 燕隼：死亡/变形/复活清零本回合击杀奖励计数
        unit.isCharging = false; unit.chargeTargetId = null;
        unit.superCharging = false; unit.superChargeTurnsLeft = 0; unit.superChargeTargetId = null;
        unit.isSweepCharging = false; unit.motCharging = false;
        unit.invincibleTurns = 0; unit.absoluteImmunityTurns = 0;
        unit.flagBearerProtectTurn = 0; unit.witchProtectReduce = 0; unit.witchProtectorId = null;
        unit.plagueInfected = false; unit.plagueOwnerSide = null;
        unit.noHeal = false;  // 禁疗也属于临时负面状态：死亡初始化/变形时一并清除
        unit.gqDamaged = false;
        unit.shieldValue = 0; unit.nativeShieldValue = 0; unit.externalShieldSources = {}; unit.magicShieldValue = 0;
        unit.tempAttackBonus = 0; unit.nextAttackBonus = 0; unit.nextAttackDouble = false;
        unit.firstAttackBonus = false; unit.bonusUsed = false;
        unit.gunnerBonus = 0; unit.gunnerAttackedLastTurn = false;  // v18.61：炮手连续攻击层数随死亡/复活/变形清零
        unit._yangDefendChecked = false;
        unit._invincibleLastAttacker = null;  // 无敌延迟死亡的击杀归属记录（v16.29）
        unit.starLocks = null;  // 占星师星坠锁定：施法者死亡即失效
        if (opts && opts.clearBonds) { unit.cupidPair = null; }
    }

    // 同化前彻底清理：被同化单位只保留身份/位置/行动次数/生命/卡池来源；其余状态、蓄力、技能计数、装备、标记、绑定、光环全部清空
    // v16.27：按用户口径补齐野蛮意志/圣盾祝福等此前遗漏的状态，保证同化清理完全
    function clearUnitForAssimilation(unit) {
        if (!unit) return;
        const oldName = unit.cardName;
        // 1) 标准临时状态（含野蛮意志、控制、护盾、攻击侧加成、蓄力等）
        resetUnitTransientState(unit, { keepAction: true });
        // 2) resetUnitTransientState 未覆盖的状态/蓄力/每回合计数
        unit.savageWillTurns = 0;
        unit.virgoBlessed = false; unit.virgoBlessBy = null; unit.virgoBlessIds = [];
        unit.roseOathTurns = 0;
        unit.stallStacks = 0; unit.stallTurns = 0;
        unit.counterBonus = 0; unit.counterUseCount = 0;
        unit.braceShield = 0; unit.braceActive = false;
        unit.dragonFlame = false;
        unit.scorpioStung = false; unit.scorpioStungSide = -1; unit.scorpioStungById = null;
        unit.hermesMarkedBy = null;
        unit.fireGodBuffTurns = 0; unit.fireGodSkillUsed = false;
        unit.halberdierCharging = false; unit.halberdierSkillUsed = false;
        unit.knightSkillUsed = false;
        unit.nerdJamUsed = false; unit.nerdJamActive = false;
        unit.spearmanCharges = 0;
        unit.transformUsed = false;
        unit.lazyCharge = 0; unit.lazyActedThisTurn = false;
        unit.angryRefreshCountThisTurn = 0;
        unit.sagittariusBonus = 0; unit.sagittariusAttackedLastTurn = false;
        unit.swanForm = "white"; unit.swanSwitchUsedThisTurn = false; unit.swanFormSkillUsedThisTurn = false;
        unit.mirrorSkillUsed = false; unit.mirrorSwappedThisTurn = false;
        unit.hephaestusUseCount = 0;
        unit.riluoPlaced = false; unit.riluoRow = -1; unit.riluoCol = -1; unit.riluoReleaseCount = 3;
        unit.windGirlEnergy = 0; unit.windGirlSkillUsedThisTurn = false; unit.windGirlFreeMoveAvailable = false; unit.windGirlFreeMoveUsed = false;
        unit.windSkillUsed = false;
        unit.displacedByAllySkillThisTurn = false;
        unit.cupidUseCount = 0; unit.shaLinUseCount = 0;
        unit.zhongyiHealUsed = false;
        unit.feijiBonusGiven = 0; unit.feizheBonusGiven = 0;
        unit.bartenderUseCount = 0; unit.drunkardInvincibleUsed = false;
        unit.greedySelfUsed = false; unit.greedyTransferUsed = false;
        unit.hornRecoveryTurns = 0; unit.hornPendingHeal = 0;
        unit.skillCooldown = 0; unit.fanCooldown = 0; unit.kickCooldown = 0;
        unit._skillCooldownLong = false; unit._fanCooldownLong = false; unit._kickCooldownLong = false;  // v18.57：清冷却就绪标记，防止旧身体残留
        unit.chargeIsBase = false; unit.chargeBaseSide = null;
        unit.superChargeIsBase = false; unit.superChargeBaseSide = null;
        unit.motCharging = false; unit.motChargeTurns = 0; unit.motReleaseTurn = false;
        unit.blazeCharging = false; unit.blazeChargeTurns = 0; unit.blazeReleaseTurn = false; unit.blazeBonusDmg = 0;
        unit.qinmoCharging = false; unit.qinmoTargetRow = -1; unit.qinmoReleaseTurn = false;
        unit.reviveTimesLeft = 0;
        unit.shaLinBindTargetId = null;
        // 连杀/悬赏/待死亡标记：同化者是全新单位，旧身份的人头与悬赏清零（同化不是移除，不结算赏金）
        unit.bountyLevel = 0;
        unit.pendingDeath = false;
        unit.dyingFromAifei = false;
        unit._killRewardDone = false;
        if (typeof clearAssistLineage === 'function') clearAssistLineage(unit);  // v16.91：同化者是全新身份，不沿用复活链的助攻合并
        if (gameState.killStreakMap) delete gameState.killStreakMap[unit.id];
        if (gameState.nemesisSnipes) {
            for (const snipe of gameState.nemesisSnipes) {
                if (snipe.targets) snipe.targets = snipe.targets.filter(t => t.id !== unit.id);
            }
        }
        // 3) 装备与装备状态（同化者不保留任何装备）
        unit.equipmentId = null;
        if (typeof initUnitEquipmentFields === 'function') initUnitEquipmentFields(unit);
        unit._guaranteedAttack = false;
        unit.eagleFeatherFirstAttackUsed = false;
        unit._lightningTriggered = false; unit._lightningTriggering = false; unit.lightningCounter = 0;
        unit._brokenSpineTriggering = false;
        unit._phoenixEquipmentId = null;
        // 4) 绑定关系：共生死 / 魔矢 / 邪吻 / 谄媚 / 斩月 / 赫尔墨斯 / 魔女庇护 / 处女座祝福 / 飞马座驮起 / 镜像 / 双子幻影
        if (unit.cupidPair) {
            const partner = gameState.units.find(x => x.id === unit.cupidPair.partnerId);
            if (partner && partner.cupidPair && partner.cupidPair.partnerId === unit.id) partner.cupidPair = null;
            unit.cupidPair = null;
        }
        if (unit.magicArrowTargetId != null) {
            const marker = gameState.units.find(x => x.id === unit.magicArrowTargetId);
            if (marker && marker.magicArrowMarkerId === unit.id) {
                marker.dmgValue -= (marker.magicArrowBuff || 0);
                marker.magicArrowBuff = 0;
                marker.magicArrowTargetId = null;
            }
        }
        unit.magicArrowTargetId = null; unit.magicArrowBuff = 0; unit.magicArrowMarkerId = null; unit.magicArrowDebuff = 0;
        gameState.kissMarks = (gameState.kissMarks || []).filter(k => k.unitId !== unit.id);
        gameState.flatter = (gameState.flatter || []).filter(f => f.enemyUnitId !== unit.id);
        gameState.zhanYueMarkedEnemyIds = (gameState.zhanYueMarkedEnemyIds || []).filter(id => id !== unit.id);
        for (const u of gameState.units) {
            if (u.hermesMarkedBy === unit.id) u.hermesMarkedBy = null;
            if (u.witchProtectorId === unit.id) { u.witchProtectorId = null; u.witchProtectReduce = 0; }
        }
        if (oldName === "处女座") {
            for (const u of gameState.units) {
                // v18.57：只移除该处女座这一层，其它处女座的祝福保留。
                if (!getVirgoBlessIds(u).some(id => String(id) === String(unit.id))) continue;
                removeVirgoBlessSource(u, unit.id);
            }
        }
        if (unit.carriedBy != null) {
            const carrier = gameState.units.find(x => x.id === unit.carriedBy);
            if (carrier) { carrier.carriedUnitId = null; carrier.carriedBuffActive = false; }
            unit.carriedBy = null;
        }
        if (oldName === "飞马座" && unit.carriedUnitId != null) {
            const carried = gameState.units.find(x => x.id === unit.carriedUnitId);
            if (carried) carried.carriedBy = null;
            unit.carriedUnitId = null;
            unit.carriedBuffActive = false;
        }
        if (oldName === "镜中人") {
            const mirror = (typeof getMirrorOf === 'function') ? getMirrorOf(unit) : null;
            if (mirror) {
                const mIdx = gameState.units.findIndex(x => x.id === mirror.id);
                if (mIdx !== -1) gameState.units.splice(mIdx, 1);
            }
            unit.mirrorId = null;
        }
        if (oldName === "双子座") {
            const phIdx = gameState.units.findIndex(x => x.isTwinPhantom && x.twinMasterId === unit.id);
            if (phIdx !== -1) gameState.units.splice(phIdx, 1);
            unit.geminiPhantomId = null;
        }
    }

    // ===== 助攻结算（v16.90）=====
    // 判定 A 击杀 B 时调用：按 calculateAssists 的四条件取助攻者，排除 A/B、严格去重，
    // 累计 matchStats.unitAssists 并返回助攻者信息。
    // v18.57：默认只写一行「🗡️ A 击杀 B！（助攻：…）」；removeUnit 传入 { silent:true } 时只结算不写，
    // 由「被消灭」行统一携带击杀者与助攻者（原先击杀行 + [助攻] 行 + 被消灭行三行重复同一件事）。
    // 助攻者即使已死亡/已离场也照常记录与播报（名称走 recordAssistEvent 时的缓存）。
    function settleAssistOnKill(killer, victim, killerNameOverride, opts) {
        if (!victim) return [];
        if (victim._assistSettled) return [];
        const killerId = (typeof resolveAssistRealId === 'function') ? resolveAssistRealId(killer) : null;
        const victimId = (typeof resolveAssistRealId === 'function') ? resolveAssistRealId(victim) : null;
        if (killerId === null || killerId === undefined || victimId === null || victimId === undefined) return [];
        // 即使本次没有助攻也标记：同一击杀在 removeUnit 与 resolveKillRewards 各走一次时只判定一次。
        victim._assistSettled = true;
        const assistIds = (typeof calculateAssists === 'function') ? calculateAssists(killerId, victimId) : [];
        if (!assistIds || assistIds.length === 0) return [];
        const assistInfos = [];
        for (const id of assistIds) {
            const info = (typeof getAssistUnitInfo === 'function') ? getAssistUnitInfo(id) : null;
            if (!info || !info.name) continue;
            assistInfos.push(info);
            if (typeof trackUnitAssist === 'function') trackUnitAssist(info.name, info.side);
        }
        if (assistInfos.length === 0) return [];
        const assistNames = assistInfos.map(info => info.name);
        const killerInfo = (typeof getAssistUnitInfo === 'function') ? getAssistUnitInfo(killerId) : null;
        const killerName = killerNameOverride || (killerInfo && killerInfo.name) || (killer && killer.cardName) || "未知单位";
        const victimName = victim.cardName || "未知单位";
        if (!(opts && opts.silent)) {
            addLog(trText(`🗡️ ${killerName} 击杀 ${victimName}！（助攻：${assistNames.join("、")}）`, `🗡️ ${killerName} killed ${victimName}! (Assists: ${assistNames.join(", ")})`));
        }
        return assistInfos;
    }

    // v16.29：无敌延迟死亡（酒鬼「醉意无敌」）——记录最后一个攻击该单位的敌方，供无敌结束时结算击杀归属
    function rememberInvincibleAttacker(target, source) {
        if (!target || !source || target.invincibleTurns <= 0) return;
        if (source.side !== 0 && source.side !== 1) return;
        if (source.side === target.side) return;
        target._invincibleLastAttacker = {
            id: source.id,
            name: source.cardName || source.name || "未知",
            side: source.side
        };
    }

    // 无敌结束：若有待死亡标记，按「最后一个攻击该单位的敌方」结算击杀归属/赏金/击杀奖励；否则正常结束
    async function handleInvincibleExpiry(unit) {
        if (!unit) return;
        if (unit.pendingDeath) {
            const lastAtk = unit._invincibleLastAttacker;
            addLog(trText(`🍺 ${unit.cardName} 无敌结束，因先前受到的致命伤害死亡！`, `🍺 ${unit.cardName}'s invincibility ended; died from the earlier lethal damage!`));
            // 关键：延迟死亡没有当前伤害 source，手动恢复最后攻击者的击杀归属，避免使用全局残留或丢失
            lastDamageDealer = lastAtk ? { name: lastAtk.name, side: lastAtk.side, id: lastAtk.id } : null;
            await removeUnit(unit.id, unit.row, unit.col, unit.side);
            const stillAlive = gameState.units.some(x => x.id === unit.id);
            // 若被复活甲/猫九命等拦截，未真正移除则不结算击杀奖励
            if (lastAtk && !stillAlive) {
                const atkUnit = lastAtk.id !== undefined ? gameState.units.find(x => x.id === lastAtk.id) : null;
                const atkSource = atkUnit || { id: lastAtk.id, cardName: lastAtk.name, side: lastAtk.side };
                if (typeof resolveKillRewards === 'function') await resolveKillRewards(atkSource, unit);
            }
            unit._invincibleLastAttacker = null;
        } else {
            addLog(trText(`${unit.cardName} 无敌结束`, `${unit.cardName} invincible ends`));
            unit._invincibleLastAttacker = null;
        }
    }

    // opts.selfDestruct：自爆致死（炸弹兵/火人），自身杀死自己 → 不发悬赏（battle-bounty）
    async function removeUnit(unitId, deathRow, deathCol, deathSide, opts) {
        // 修复：防止循环递归（A 死→触发 B 死→B 也在处理中时跳过）
        if (processingDeathIds.has(unitId)) return null;
        const idx = gameState.units.findIndex(u => u.id === unitId);
        if (idx === -1) return null;
        const unit = gameState.units[idx];
        // v19.1：斩杀仪式标记读取后立即清除——复活甲/猫九命等拦截路径不会把它带到下一次死亡。
        // 只有本次攻击前被斩杀线预判且实际死亡才为 true。
        const _executeKill = unit._executePendingHit === true;
        unit._executePending = null;
        unit._executePendingHit = false;
        // ── 装备：复活甲检查（在执行死亡逻辑之前拦截） ──
        // 设计：复活甲优先于一切（含凤凰座涅槃）——穿复活甲首次死亡由复活甲原地复活并消耗；复活甲用完后凤凰座再走涅槃（城池复活）
        if (unit.equipmentId === 'reviveArmor' && !unit.reviveUsed) {
            unit.reviveUsed = true;
            unit.pendingRevive = true;
            unit.life = 0;
            resetUnitTransientState(unit);  // 死亡即初始化：复活时是干净的初始态（不残留眩晕/定身/弱化/护盾等）
            lastDamageDealer = null;  // 复活甲拦截死亡，未发生真实击杀，清除击杀归属
            addLog(trText(`💀 ${unit.cardName} 的复活甲触发，将在下一个我方回合开始时复活！`, `💀 ${unit.cardName} of Revive Armor triggers, at next your turn start when revive!`));
            showToast(trText(`💀 ${unit.cardName} 复活甲触发！`, `💀 ${unit.cardName} Revive Armor triggers!`));
            return null;
        }
        // 镜中人死亡：移除其镜像
        const dyingMirror = getMirrorOf(unit);
        if (dyingMirror) {
            const mIdx = gameState.units.findIndex(u => u.id === dyingMirror.id);
            if (mIdx !== -1) {
                const mirrorUnit = gameState.units[mIdx];
                gameState.units.splice(mIdx, 1);
                if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(mirrorUnit); } catch (e) {} }  // 镜像消失也触发因果狙击结算
            }
            addLog(trText(`🪞 ${unit.cardName} 死亡，镜像消失`, `🪞 ${unit.cardName} died, mirror vanished`));
        }
        // 双子座被移除：其幻影一同消失（正常单位无时间限制，随本体绑定）
        if (unit.cardName === "双子座") {
            const phIdx = gameState.units.findIndex(u => u.isTwinPhantom && u.twinMasterId === unit.id);
            if (phIdx !== -1) {
                const ph = gameState.units[phIdx];
                gameState.units.splice(phIdx, 1);
                if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(ph); } catch (e) {} }  // 幻影消失也触发因果狙击结算
                addLog(trText(`♊ ${unit.cardName} 被移除，双子幻影一同消失`, `♊ ${unit.cardName} removed, twin phantom vanished`));
            }
        }
        // 双子座·幻影本体被移除：清除其绑定的双子座 geminiPhantomId（本体下次可重新生成）
        if (unit.isTwinPhantom) {
            const master = gameState.units.find(m => m.id === unit.twinMasterId);
            if (master && master.geminiPhantomId === unit.id) master.geminiPhantomId = null;
        }
        // 处女座被移除：其施加的圣盾祝福逐层失效（霸体移除 + 该层护盾来源清除；其它处女座层保留）
        if (unit.cardName === "处女座") {
            for (let u of gameState.units) {
                if (!getVirgoBlessIds(u).some(id => String(id) === String(unit.id))) continue;
                const blessAfter = removeVirgoBlessSource(u, unit.id);
                addLog(trText(blessAfter === 0
                    ? `♍ ${u.cardName} 失去圣盾祝福（处女座被移除）`
                    : `♍ ${u.cardName} 的圣盾祝福减少 1 层（处女座被移除，剩余 ${blessAfter} 层）`,
                    `♍ ${u.cardName} loses 1 Virgo blessing stack (Virgo removed, ${blessAfter} left)`));
            }
        }
        // 色欲者死亡转化：先暂存旧色欲者的连杀记录（下一行会删除），供 lustConvert 生成的新色欲者继承
        if (unit.cardName === "色欲者" && gameState.killStreakMap && gameState.killStreakMap[unitId]) {
            unit._lustInheritKillStreak = { ...gameState.killStreakMap[unitId] };
        }
        delete gameState.killStreakMap[unitId];
        // ── 悬赏机制：悬赏单位被移除（死亡/自爆/同化/无敌结束死亡等），另一方获得赏金 ──
        // 镜像幽灵无悬赏（bountyLevel 恒 0）；复活甲拦截/猫九命复活路径不经过此处（拦截时未 splice）
        // 自爆死亡（opts.selfDestruct，炸弹兵/火人）由 grantBountyOnRemoval 拦截：自杀不发赏金
        // 色欲者（v16.28）：自身赏金延迟到「确认没有再夺舍转化」时结算——转化时只兑现被夺舍友方，旧色欲者赏金由新色欲者继承；未转化回卡池时才兑现
        const _deferLustBounty = unit.cardName === "色欲者" && !(opts && opts.selfDestruct);
        if (!_deferLustBounty) grantBountyOnRemoval(unit, opts);
        processingDeathIds.add(unitId);
        try {
        gameState.units.splice(idx, 1);
        // 涅墨西斯·因果狙击：目标死亡/移除→立即对其消失时所在格结算；涅墨西斯死亡→锁定作废
        if (typeof nemesisTargetRemoved === 'function' && !unit.pendingRevive) { try { await nemesisTargetRemoved(unit); } catch (e) { console.error('因果狙击目标结算失败:', e); } }
        if (typeof nemesisCasterRemoved === 'function' && unit.cardName === "涅墨西斯") { try { nemesisCasterRemoved(unit); } catch (e) { console.error('因果狙击清锁失败:', e); } }
        // 飞马座驮起绑定清理：飞马座被移除→被驮友方留在原地并脱离；被驮友方被移除→飞马座可再驮
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carried = gameState.units.find(u => u.id === unit.carriedUnitId);
            if (carried) { carried.carriedBy = null; addLog(trText(`🐴 飞马座离场，${carried.cardName} 留在原地脱离驮起`, `🐴 Pegasus leaves, ${carried.cardName} stays in place, no longer carried`)); }
        } else if (unit.carriedBy != null) {
            const carrier = gameState.units.find(u => u.id === unit.carriedBy);
            if (carrier) { carrier.carriedUnitId = null; carrier.carriedBuffActive = false; addLog(trText(`🐴 ${unit.cardName} 离场，飞马座可再次驮起`, `🐴 ${unit.cardName} leaves, Pegasus can carry again`)); }
        }
        // 雅典娜死亡：清除格挡激活状态（防止任何死亡路径残留——格挡失败结算路径移除后也会清，此处兜底）
        if (unit.cardName === "雅典娜" && typeof athenaAegis !== 'undefined' && athenaAegis && athenaAegis.unitId === unit.id) {
            athenaAegis.side = -1; athenaAegis.unitId = null; athenaAegis.active = false; athenaAegis.hit = false;
        }
        // 同化者被移除：共享池和上限-3（放在 splice 之后，避免 killAllAssimilators 递归时旧下标二次 splice）
        if (unit.isAssimilator && !unit._assimilatorCleanup) {
            gameState.assimilatorHp[unit.side] -= 3;
            gameState.assimilatorMaxHp[unit.side] -= 3;
            if (gameState.assimilatorHp[unit.side] <= 0) { await killAllAssimilators(unit.side); }
            else { syncAssimilators(unit.side); }
        }
        // ── 卡牌闭环：死亡/驱逐单位回卡池（排除复活甲/猫复活/城池复活/同化者/镜像/测试卡/色欲者-转化源） ──
        // 色欲者死亡默认不回池：若触发转化则重生为新色欲者（不回池）；若未转化则在本分支结束后手动放回卡池（见 lustConvert）
        // 被转化友方（_lustConverted）仍按普通角色回卡池（它是卡池角色被移除就回）
        // 反噬驱逐（_stallRemoved）：v16.16 起改走 popUnit（爆牌路径）直接移除，不经过本函数；下方击杀归属仍保留 _stallRemoved 兜底
        // 卡池来源（v11.57）：只有从卡池打出的牌回池；测试卡/无中生有补牌/骷髅分裂体/双子幻影/镜像/教程单位（_fromPool === false）不回池
        // v18.57：回池不再单独写一行（每次死亡都写「死亡，回到卡池」与随后的「被消灭」重复）；改由下方「被消灭」行尾标注（已回卡池）。
        let returnedToPool = false;
        if (unit._fromPool !== false && !unit.pendingRevive && !unit.reviveTimesLeft && !unit.isAssimilator && !unit.isMirror && !unit.isTwinPhantom && !unit._fromTestPanel && unit.cardName !== "色欲者") {
            const cardDef = unit._poolCard ? { ...unit._poolCard } : CARD_LIBRARY.find(c => c.name === unit.cardName);
            // 排除：城池复活被动（onDeathPassive === "revive"）—单位会在城池复活，回池会导致卡牌复制
            if (cardDef && cardDef.onDeathPassive !== "revive" && cardDef.onDeathPassive !== "phoenixRevive") {  // 排除城池复活与凤凰座涅槃（都会复活，回池致卡牌复制）
                const cardCopy = { ...cardDef };
                cardCopy.disabled = false;
                cardCopy.disabledBy = null;
                cardCopy.disabledTurns = 0;
                gameState.players[unit.side].deck.push(cardCopy);
                if (typeof shuffleDeck === 'function') shuffleDeck(unit.side);
                returnedToPool = true;
            }
        } else if (unit.isAssimilator && unit._fromPool !== false && unit._assimilatorOriginalName) {
            // 卡池闭环（v11.58）：同化者是「卡池牌被改造」，死亡时按原卡名回卡池（测试卡/生成牌不回）
            const origCard = unit._poolCard || CARD_LIBRARY.find(c => c.name === unit._assimilatorOriginalName);
            if (origCard) returnCardToPool(unit.side, origCard, '（同化者死亡）');
        } else if (unit._fromTestPanel) {
            addLog(trText(`🧪 测试卡 ${unit.cardName} 已销毁（不进入卡池）`, `🧪 Test card ${unit.cardName} destroyed (no enters Card Pool)`));
        }
        // 击杀归属追踪（反噬驱逐不算被击杀，不产生击杀归属/连杀；自爆死亡同理）
        // 自爆死亡：清除可能残留的 lastDamageDealer，避免把自杀误记到上一个击杀者头上
        if (opts && opts.selfDestruct) lastDamageDealer = null;
        let killerInfo = '';
        if (lastDamageDealer && !unit._stallRemoved && !unit._lustConverted && !unit.isMirror) {
            // v16.30：按「阵营+卡名」记账（trackUnitKill），避免双方同名单位的击杀合并/阵营被覆盖
            trackUnitKill(lastDamageDealer.name, lastDamageDealer.side);
            // v16.54：击杀数在死亡落点直接累计，不再从「被消灭」日志二次解析
            const killerSide = lastDamageDealer.side;
            if (killerSide === 0 || killerSide === 1) {
                statAdd(killerSide, 'unitsKilled', 1);
                if (typeof expTrackTurnKill === 'function') expTrackTurnKill(killerSide);  // v19.6 东风破：本回合击杀计数
                const killerPlayer = gameState.players && gameState.players[killerSide];
                if (killerPlayer && killerPlayer.maxHp > 0 && killerPlayer.hp <= killerPlayer.maxHp * 0.3) {
                    statAdd(killerSide, 'comebackKills', 1);
                }
            }
            // v16.90：击杀归属确定后结算助攻（无助攻则不输出任何助攻文本）。
            // 必须放在 lastDamageDealer 清空之前；使用 id 精确排除击杀者，避免同名单位误判。
            // v18.57：removeUnit 路径静默结算，助攻者并入下方「被消灭」单行，不再单独写「击杀」+「[助攻]」两行。
            let assistText = '';
            if (lastDamageDealer.id !== null && lastDamageDealer.id !== undefined && typeof settleAssistOnKill === 'function') {
                try {
                    const assistInfos = settleAssistOnKill(lastDamageDealer, unit, lastDamageDealer.name, { silent: true }) || [];
                    if (assistInfos.length > 0) assistText = `；助攻：${assistInfos.map(info => info.name).join('、')}`;
                }
                catch (e) { console.error('助攻结算失败:', e); }
            }
            killerInfo = `被${lastDamageDealer.side === 0 ? "蓝方" : "红方"} ${lastDamageDealer.name} 击杀${assistText}`;
            // v19.1：首杀 / 斩杀仪式（纯展示，不改击杀归属/赏金/连杀）
            const _killerName = lastDamageDealer.name;
            const _killerSide = lastDamageDealer.side;
            const _fxRow = (typeof deathRow === 'number') ? deathRow : unit.row;
            const _fxCol = (typeof deathCol === 'number') ? deathCol : unit.col;
            const _stats = gameState.matchStats;
            const _wasFirstBlood = !!(_stats && !_stats.firstBloodDone);
            if (_wasFirstBlood) {
                _stats.firstBloodDone = true;
                _stats.firstBlood = { side: _killerSide, name: _killerName };
                showFirstBlood(_killerName, _killerSide);
            }
            if (_executeKill && (_killerSide === 0 || _killerSide === 1)) {
                if (_stats) {
                    if (!_stats.executes) _stats.executes = {0: 0, 1: 0};
                    _stats.executes[_killerSide] = (_stats.executes[_killerSide] || 0) + 1;
                }
                showExecuteFx(_fxRow, _fxCol, unit.cardName, _killerSide);
            } else {
                if (typeof playSfx === 'function') playSfx('kill');
                if (typeof vibrate === 'function') vibrate('kill');
            }
            // v19.3：把本次击杀的展示标记挂到死者对象上，交给 resolveKillRewards 在连杀计数更新后统一记账
            // （removeUnit 早于 resolveKillRewards，直接在这里取 streak 会晚一杀）
            unit._experienceKillFlags = {
                execute: !!_executeKill,
                firstBlood: !!_wasFirstBlood,
                killerName: _killerName,
                killerSide: _killerSide,
                victimName: unit.cardName
            };
            lastDamageDealer = null;  // 重置，防止误归因后续非战斗死亡
        }
        // v18.57：击杀者/助攻/回池合并到同一个括号里，避免「（被红方 X 击杀）（已回卡池）」两个括号相邻。
        const deathInfoText = [killerInfo, returnedToPool ? '已回卡池' : ''].filter(Boolean).join('；');
        addLog(trText(`${unit.cardName}（${unit.side === 0 ? "蓝方" : "红方"}）被消灭！${deathInfoText ? `（${deathInfoText}）` : ''}`, `${unit.cardName} ( ${unit.side === 0 ? "蓝方" : "红方"} ) was eliminated! ${deathInfoText ? `(${deathInfoText})` : ''}`));
        // 装备系统：单位死亡时清理装备（统一入口 onUnitDeathEquipmentCleanup，M-10）
        if (unit.equipmentId) {
            const eqDef = getEquipmentDef(unit.equipmentId);
            if (eqDef) addLog(trText(`⚒️ ${unit.cardName} 的 ${eqDef.name} 随之消失`, `⚒️ ${unit.cardName} of ${eqDef.name} along with it vanished`));
        }
        onUnitDeathEquipmentCleanup(unit);
        if (!unit._lustConverted) {  // 色欲者转化移除：非死亡，不触发亡语/鼠疫
            await triggerDeathPassive(unit, deathRow, deathCol, deathSide);
            await triggerPlagueDeath(unit, deathRow, deathCol);
        }
        } finally {
        processingDeathIds.delete(unitId);  // finally：任何异常/return 都保证释放防递归标记
        }
        for (let u of gameState.units) {
            if (u.isCharging && u.chargeTargetId === unitId) {
                u.isCharging = false;
                u.chargeTargetId = null;
                addLog(trText(`${u.cardName} 蓄力目标消失，蓄力失败。`, `${u.cardName} charge target vanished, charge Defeat.`));
            }
            if (u.superCharging && u.superChargeTargetId === unitId) {
                u.superChargeTargetId = null;
                addLog(trText(`${u.cardName} 超级蓄力目标消失，蓄力失败。`, `${u.cardName} super charge target vanished, charge Defeat.`));
                u.superCharging = false;
                u.superChargeTurnsLeft = 0;
                u.silenced = 0;
            }
        }
        for (let u of gameState.units) {
            if (u.stunnedBy === unitId) {
                u.stun = 0; u.stunnedBy = null;
                // v18.86：统一走 restoreActionsAfterStunCleanse，恢复被「眩晕跳过行动」封锁的攻击/技能；
                // 旧内联公式只算 1+extraAttacks，漏了绫罗离身 +1 与射手座连射蓄势，导致绫罗恢复后只有 1 次攻击。
                if (typeof restoreActionsAfterStunCleanse === 'function') {
                    restoreActionsAfterStunCleanse(u);
                } else if (u.moved === true && (u.attacksLeftThisTurn || 0) === 0) {
                    // 兜底（脚本加载顺序异常时）：保持与 restoreActionsAfterStunCleanse 同口径
                    u.moved = false;
                    let atk = 1 + (u.extraAttacks || 0) + (u.riluoPlaced ? 1 : 0);
                    if (u.cardName === "射手座") atk += Math.min(3, u.sagittariusBonus || 0);
                    u.attacksLeftThisTurn = atk;
                    u.skillUsedThisTurn = false;
                }
                addLog(trText(`${u.cardName} 的眩晕施法者已死亡，眩晕解除。`, `${u.cardName} of stun caster is dead, stun lifted.`));
            }
        }
        // 爱神共生死：若死亡单位有绑定且对方仍存活，对方也死（带递归深度保护，最多3层）
        if (unit.cupidPair && !unit._cupidChainDepth) {
            const partner = gameState.units.find(u => u.id === unit.cupidPair.partnerId);
            if (partner && partner.life > 0) {
                addLog(trText(`💘 ${partner.cardName} 因共生死跟随 ${unit.cardName} 一同死亡！`, `💘 ${partner.cardName} due to linked fate follows ${unit.cardName} together died!`));
                showToast(trText(`💘 共生死！`, `💘 linked fate!`));
                partner.life = 0;
                partner.dyingFromAifei = true;
                partner._cupidChainDepth = (unit._cupidChainDepth || 0) + 1;
                // 深度保护：最多递归3层
                if (partner._cupidChainDepth <= 3 && !processingDeathIds.has(partner.id)) {
                    await removeUnit(partner.id, partner.row, partner.col, partner.side);
                } else if (partner._cupidChainDepth > 3) {
                    addLog(trText(`💘 共生死链过长，阻止递归（安全保护）`, `💘 linked fate chain too long, recursion prevented (safety guard)`));
                }
            }
            // 清除所有绑定到这个 unit 的 cupidPair（双向清理），不论 partner 死活
            for (let u of gameState.units) {
                if (u.cupidPair && u.cupidPair.partnerId === unit.id) {
                    u.cupidPair = null;
                }
            }
        }
        for (let p of gameState.players) {
            for (let c of p.hand) {
                if (c.disabledBy === unitId) { c.disabled = false; c.disabledBy = null; c.disabledTurns = 0; addLog(trText(`手牌 ${c.name} 的禁用施法者已死亡，禁用解除。`, `hand ${c.name} of disabled caster is dead, disabled lifted.`)); }
            }
        }
        // 横扫蓄力者死亡，清除其延迟攻击
        if (unit.isSweepCharging && gameState.dualswordDelayedAttacks) {
            gameState.dualswordDelayedAttacks = gameState.dualswordDelayedAttacks.filter(da => da.fromUnitId !== unit.id);
            gameState.dualswordAOEHighlight = null;
        }
        // 斩月标记清理
        const zIdx = gameState.zhanYueMarkedEnemyIds.indexOf(unitId);
        if (zIdx >= 0) gameState.zhanYueMarkedEnemyIds.splice(zIdx, 1);
        // 魔矢标记清理：死亡单位是被标记方 → 清除所有标记方加成
        for (const marker of gameState.units) {
            if (marker.magicArrowTargetId === unitId) {
                marker.dmgValue -= (marker.magicArrowBuff || 0);
                marker.magicArrowBuff = 0;
                marker.magicArrowTargetId = null;
                addLog(trText(`🎯 ${marker.cardName} 的魔矢标记目标死亡，法伤加成消失`, `🎯 ${marker.cardName} of magic arrow mark target died, magic damage bonus vanished`));
            }
        }
        // 魔矢标记清理：死亡单位是标记方 → 清除被标记方减益
        if (unit.magicArrowTargetId != null) {
            const target = gameState.units.find(u => u.id === unit.magicArrowTargetId);
            if (target && target.magicArrowMarkerId === unit.id) {
                target.dmgValue += (target.magicArrowDebuff || 0);
                target.magicArrowDebuff = 0;
                target.magicArrowMarkerId = null;
                addLog(trText(`🎯 ${unit.cardName} 死亡，${target.cardName} 的魔矢减益消失`, `🎯 ${unit.cardName} died, ${target.cardName} of magic arrow debuff vanished`));
            }
        }
        // 武器商死亡后重新检查同格友方的攻速buff
        recheckAllWeaponSmithBuffs();
        // 双鱼座：友方死亡后若场上无其他友方（不包括其他双鱼座），立即下场
        if (typeof checkPiscesLeave === 'function') { await checkPiscesLeave(); }
        return unit;
    }

    async function triggerPlagueDeath(unit, deathRow, deathCol) {
        const isNumbTarget = unit && unit.cardName === "麻木者";
        if (!unit.plagueInfected) return;
        // 双鱼座无法被鼠疫命中：既不会被感染，也不作为扩散源
        if (isPisces(unit)) return;
        const ownerSide = unit.plagueOwnerSide;
        if (ownerSide === null || ownerSide === undefined) return;
        const spreadTargets = gameState.units.filter(u =>
            u.side !== ownerSide &&
            Math.abs(u.row - deathRow) + Math.abs(u.col - deathCol) <= 1 &&
            u.life > 0
        );
        if (spreadTargets.length === 0) {
            addLog(trText(`☣️ ${unit.cardName} 的鼠疫没有扩散目标`, `☣️ ${unit.cardName} of Plague no spreads target`));
            return;
        }
        addLog(trText(`☣️ ${unit.cardName} 死亡，鼠疫向所在格及上下左右四格扩散！`, `☣️ ${unit.cardName} died, Plague toward its tile and on below around four tile spreads!`));
        for (let target of [...spreadTargets]) {
            if (!gameState.units.some(u => u.id === target.id)) continue;
            // 双鱼座无法被鼠疫命中：不感染、不受伤
            if (isPisces(target)) {
                addLog(trText(`🌊 ${target.cardName} 无法被鼠疫命中`, `🌊 ${target.cardName} cannot be hit by Plague`));
                continue;
            }
            if (target.absoluteImmunityTurns > 0) {
                addLog(trText(`  ${target.cardName} 处于绝对免疫，免疫鼠疫伤害与感染`, `${target.cardName} is in absolute immunity, immune Plague damage with infect`));
                continue;
            }
            // 处女座霸体：免疫鼠疫感染（免疫负面效果）
            if (target.virgoBlessed) {
                addLog(trText(`♍ ${target.cardName} 圣盾霸体免疫鼠疫！`, `♍ ${target.cardName} Virgo super armor immune to Plague!`));
                continue;
            }
            if (!target.plagueInfected) {
                target.plagueInfected = true;
                target.plagueOwnerSide = ownerSide;
                addLog(trText(`  ${target.cardName} 感染鼠疫`, `${target.cardName} infect Plague`));
            } else {
                addLog(trText(`  ${target.cardName} 已感染鼠疫，不重复感染`, `${target.cardName} infect Plague, no duplicate infect`));
            }
            // 无敌：受到伤害但不会死亡（不消耗护盾）
            if (target.invincibleTurns > 0 && !isNumbTarget) {
                target.life -= 1;
                if (typeof expTrackDamageTaken === 'function') expTrackDamageTaken(target.side, 1);  // v19.6 承伤成就记账
                statAdd(ownerSide, 'totalDamage', 1);  // v16.48：鼠疫直接扣血不走 applyDamageWithSource，单独累计总伤害
                if (target.life <= 0) {
                    target.life = 1;
                    target.pendingDeath = true;
                    addLog(trText(`  ${target.cardName} 处于无敌状态，受到致命鼠疫伤害但暂不死亡`, `${target.cardName} is in invincible state, takes lethal Plague damage but temporarily not died`));
                } else {
                    addLog(trText(`  ${target.cardName} 处于无敌状态，受到1点鼠疫伤害（剩余❤️${target.life}）`, `${target.cardName} is in invincible state, takes 1 Plague damage (left ❤️ ${target.life} )`));
                }
                continue;
            }
            // 蓄势护盾吸收
            if ((target.braceShield || 0) > 0) {
                target.braceShield -= 1;
                target.counterBonus = (target.counterBonus || 0) + 1;
                addLog(trText(`🛡️ ${target.cardName} 的蓄势护盾吸收1点鼠疫伤害`, `🛡️ ${target.cardName} of Brace Shield absorbs 1 Plague damage`));
                continue;
            }
            // 鼠疫为真伤：无视普通护盾（与 applyDamageWithSource 的 !isUnblockable 逻辑一致）——不吸收护盾直接扣血
            // 护身符：致命伤免疫
            if (target.equipmentId === 'amulet' && !target.amuletUsed && target.life - 1 <= 0) {
                target.amuletUsed = true;
                const currentTurn = gameState.turn;
                target.absoluteImmunityTurns = (currentTurn === target.side) ? 3 : 2;
                target.pendingDeath = false;  // 修复：护身符免疫致命鼠疫后清除待死亡标记
                addLog(trText(`🔮 ${target.cardName} 的护身符触发，免疫致命鼠疫伤害并进入绝对免疫状态！`, `🔮 ${target.cardName} of Amulet triggers, immune lethal Plague damage and enters absolute immunity state!`));
                showToast(trText(`🔮 ${target.cardName} 护身符激活！`, `🔮 ${target.cardName} Amulet activated!`));
                continue;
            }
            // 绫罗护体：致命伤免疫并自动回绫罗
            if (target.cardName === "绫罗" && target.riluoPlaced && target.life - 1 <= 0 && gameState.turn !== target.side) {
                if (canRiluoReturn(target)) {
                    target.row = target.riluoRow;
                    target.col = target.riluoCol;
                    target.riluoPlaced = false;
                    target.riluoRow = -1;
                    target.riluoCol = -1;
                    applyShaLinCellBinding(target);
                    addLog(trText(`🧵 ${target.cardName} 受致命鼠疫，绫罗护体，自动回到绫罗处`, `🧵 ${target.cardName} takes lethal Plague, Ling Luo protection, automatically back to Ling Luo`));
                    showToast(trText(`🧵 绫罗护体！`, `🧵 Ling Luo protection!`));
                    continue;
                } else {
                    addLog(trText(`🧵 ${target.cardName} 无法回绫罗，绫罗护体失效`, `🧵 ${target.cardName} cannot recall Ling Luo, Ling Luo protection fails`));
                }
            }
            target.life = Math.max(0, target.life - 1);
            statAdd(ownerSide, 'totalDamage', 1);  // v16.48：鼠疫直接扣血，不走 applyDamageWithSource
            addLog(trText(`  ${target.cardName} 受到🔪1点鼠疫伤害（剩余❤️${target.life}）`, `${target.cardName} takes 🔪1 Plague true damage (left ❤️ ${target.life} )`));
            showFloatText(target.row, target.col, '🔪-1', 'damage');  // 鼠疫真伤浮字
            if (target.life <= 0) {
                lastDamageDealer = { name: '鼠疫', side: ownerSide };  // v16.54：鼠疫直接扣血不走 applyDamage，击杀归属补到瘟疫来源方
                await removeUnit(target.id, target.row, target.col, target.side);
            }
        }
    }
    async function hunterExecute(unit, col) {
        const enemySide = unit.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
        // 只过滤存活真实单位（排除镜像幽灵与复活甲待复活尸体）；双鱼座无法被秒杀命中
        // 色欲者·谄媚（v11.38）：被谄媚的敌方无法通过任何方式（含亡语秒杀）对带邪吻的友方造成任何伤害——候选直接排除
        let enemies = gameState.units.filter(u => u.col === col && u.side === enemySide && u.life > 0 && !u.isMirror && !isPisces(u) && !isFlatterBlocked(unit, u));
        if (enemies.length === 0) {
            // 本路只有双鱼座时不能秒杀，提示区别于「本路无敌人」
            const lanePisces = gameState.units.some(u => u.col === col && u.side === enemySide && u.life > 0 && !u.isMirror && isPisces(u));
            const laneNonPisces = gameState.units.some(u => u.col === col && u.side === enemySide && u.life > 0 && !u.isMirror && !isPisces(u));
            if (lanePisces && !laneNonPisces) {
                addLog(trText(`🌊 ${unit.cardName} 死亡时本路只有双鱼座，双鱼座无法被秒杀。`, `${unit.cardName} on death its lane only Pisces, Pisces cannot be executed.`));
                showToast(trText(`🌊 双鱼座无法被秒杀`, `🌊 Pisces cannot be executed`));
            } else {
                addLog(trText(`${unit.cardName} 死亡时本路无敌人，秒杀无效。`, `${unit.cardName} on death its lane no enemies, execute invalid.`));
            }
            return;
        }
        enemies.sort((a,b) => a.row - b.row);
        const isAiHunter = aiSide >= 0 && aiOwnsSide(unit.side);

        // ── AI 拥有猎手：保持自动决策（是否发动 + 选谁），不弹给玩家 ──
        if (isAiHunter) {
            const aiTarget = pickHunterAiTarget(enemies);
            if (!aiTarget) {
                addLog(trText(`🤖 AI 放弃秒杀：本路没有可命中的目标。`, `🤖 AI gives up execute: no hittable target in lane.`));
                return;
            }
            addLog(trText(`🤖 AI 选择秒杀: ${aiTarget.cardName} (来自: 猎人亡语)`, `🤖 AI select execute: ${aiTarget.cardName} (from: hunter deathrattle)`));
            await applyHunterExecute(unit, aiTarget);
            return;
        }

        // ── 人类：① 先确认是否发动秒杀 ──
        // v17.66：把「选谁」从列表弹窗改成「确认后关弹窗、直接在棋盘上点高亮敌人」，减少误点。
        const hunterGen = hunterExecuteGen;
        if (networkActive()) networkPromptSide = unit.side;
        // 本地走可中止的自定义确认框（重开对局时能关闭并解析，避免残留弹窗/挂起的死亡链）；
        // 联机走 showConfirm 以复用远程转发（forceShow：AI 回合击杀玩家猎手时 aiActing=true 也必须弹给玩家）
        const wantsExecute = await hunterConfirmExecute(unit);
        // 异步安全：确认期间对局被重开/断开（abort 会自增代次），不再继续选目标
        if (hunterGen !== hunterExecuteGen) return;
        if (!wantsExecute) {
            addLog(trText(`放弃选择，未进行秒杀。`, `gave up the choice, did not proceed execute.`));
            showToast(trText(`🕊️ 放弃秒杀`, `🕊️ gave up the execution`));
            return;
        }

        // ── ② 选目标：本地/主机 → 棋盘点击；联机远程决策方 → 保留列表弹窗（跨端无法代点棋盘） ──
        let target = null;
        if (networkActive() && networkShouldForwardPrompt(unit.side)) {
            target = await hunterSelectTargetFromList(unit, enemies);
        } else {
            target = await waitHunterTargetClick(unit, col);
        }
        if (hunterGen !== hunterExecuteGen) return;   // 点选期间对局被重开：静默退出
        if (!target) {
            addLog(trText(`放弃选择，未进行秒杀。`, `gave up the choice, did not proceed execute.`));
            showToast(trText(`🕊️ 放弃秒杀`, `🕊️ gave up the execution`));
            return;
        }
        await applyHunterExecute(unit, target);
    }

    // ========== v17.66：猎人亡语秒杀——确认 + 棋盘点选（参考巫师转嫁的异步单例模式） ==========
    // 目标口径与旧弹窗完全一致：同列、敌方、存活真实单位；排除镜像/复活甲尸体/双鱼座/谄媚保护。
    function getHunterExecuteTargets(ctx) {
        if (!ctx || !ctx.unit) return [];
        const enemySide = ctx.unit.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
        return gameState.units.filter(u => u.col === ctx.col && u.side === enemySide && u.life > 0 && !u.isMirror && !isPisces(u) && !isFlatterBlocked(ctx.unit, u));
    }
    function isHunterExecuteTarget(ctx, target) {
        return !!target && getHunterExecuteTargets(ctx).some(u => u.id === target.id);
    }
    // 渲染高亮用：本机/联机同步后都能算出可点目标（无 ctx 时按 synced 字段重建）
    function getHunterExecuteHighlightIds() {
        if (!gameState || !gameState.awaitingHunterExecute) return [];
        const ctx = hunterTargetCtx || {
            unit: gameState.units.find(u => u.id === gameState.hunterExecuteUnitId),
            col: gameState.hunterExecuteCol
        };
        if (!ctx || !ctx.unit) return [];
        return getHunterExecuteTargets(ctx).map(u => u.id);
    }
    function pickHunterAiTarget(enemies) {
        let best = null, bestScore = -Infinity;
        for (const e of enemies) {
            if (e.absoluteImmunityTurns > 0 || e.invincibleTurns > 0) continue;  // 免疫单位不浪费
            const score = e.dmgValue * 3 + e.life;
            if (score > bestScore) { bestScore = score; best = e; }
        }
        return best;
    }
    // 联机远程决策方保留列表弹窗（旧行为；跨端不能替对方点棋盘）
    async function hunterSelectTargetFromList(unit, enemies) {
        const options = enemies.map((e, idx) => `${idx+1}. ${e.cardName} (❤️${e.life}) 位于 ${ROW_NAMES[e.row]} ${COLS[e.col]}`);
        options.push("❌ 不杀");
        if (networkActive()) networkPromptSide = unit.side;
        const selectedIdx = await showSelect(options, `请${unit.side === SIDE_PLAYER0 ? "蓝方" : "红方"}玩家选择要秒杀的单位（或选"不杀"）`, { forceShow: true });
        if (selectedIdx === -1 || selectedIdx === options.length - 1) return null;
        return enemies[selectedIdx] || null;
    }
    // 是否发动秒杀的确认框：本地版可被 abortHunterExecute() 中止（关闭并返回「不杀」）
    let hunterConfirmCleanup = null;
    function hunterConfirmExecute(unit) {
        const message = '猎人亡语：是否发动秒杀？（确定后点击棋盘上高亮的敌人）';
        // 联机：确认框可能属于远程决策方，沿用 showConfirm 的转发逻辑
        if (networkActive()) {
            networkPromptSide = unit.side;
            return showConfirm(message, true);
        }
        return new Promise(resolve => {
            let settled = false;
            const modal = document.createElement('div');
            modal.className = 'custom-modal hunter-confirm-modal';
            modal.innerHTML = translateText(`<div class="custom-modal-content"><p>${escapeHtml(message)}</p>`
                + `<div class="custom-modal-buttons"><button class="custom-modal-btn confirm">${t('common.confirm')}</button><button class="custom-modal-btn cancel">${t('common.cancel')}</button></div></div>`);
            const onKey = e => {
                if (e.key === 'Escape') { e.preventDefault(); finish(false); }
                else if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            };
            const finish = ok => {
                if (settled) return;
                settled = true;
                hunterConfirmCleanup = null;
                document.removeEventListener('keydown', onKey, true);
                if (modal.parentNode) modal.parentNode.removeChild(modal);
                gameState.isModalOpen = false;
                resolve(ok);
            };
            modal.querySelector('.confirm').onclick = () => finish(true);
            modal.querySelector('.cancel').onclick = () => finish(false);
            document.addEventListener('keydown', onKey, true);
            hunterConfirmCleanup = () => finish(false);
            gameState.isModalOpen = true;
            document.body.appendChild(modal);
        });
    }

    // 等待玩家在棋盘上点击目标；单例解析器（同一时刻只有一次亡语在等待）
    let hunterTargetResolver = null;
    let hunterTargetCtx = null;
    let hunterExecuteGen = 0;   // 代次：重开对局/断线时自增，异步解析后据此退出
    function waitHunterTargetClick(unit, col) {
        return new Promise((resolve) => {
            // 防重入：极端情况下（多只猎手同时死亡）上一份等待仍在，先按「不杀」收尾
            if (hunterTargetResolver) { try { hunterTargetResolver(null); } catch (e) {} hunterTargetResolver = null; }
            hunterTargetCtx = { unit, col };
            hunterTargetResolver = resolve;
            gameState.awaitingHunterExecute = true;
            gameState.hunterExecuteUnitId = unit.id;
            gameState.hunterExecuteCol = col;
            showToast(trText(`🎯 猎人亡语：点击高亮的敌方单位发动秒杀（ESC / 取消按钮 = 不杀）`, `🎯 Hunter deathrattle: click a highlighted enemy to execute (ESC / cancel = skip)`));
            renderUI();
        });
    }
    function finishHunterTarget(target) {
        const resolve = hunterTargetResolver;
        hunterTargetResolver = null;
        hunterTargetCtx = null;
        gameState.awaitingHunterExecute = false;
        gameState.hunterExecuteUnitId = null;
        gameState.hunterExecuteCol = null;
        renderUI();
        if (resolve) resolve(target || null);
    }
    // 棋盘单位点击入口（ui.js handleUnitClick 调用）
    // 返回 true = 这次点击已被秒杀流程消费；false = 本机没有等待中的秒杀，交回普通点击流程
    function resolveHunterTarget(target) {
        if (!gameState || !gameState.awaitingHunterExecute || !hunterTargetResolver) return false;
        const ctx = hunterTargetCtx;
        if (!ctx || !ctx.unit) { finishHunterTarget(null); return true; }
        if (!isHunterExecuteTarget(ctx, target)) {
            let why = '该单位不能作为秒杀目标';
            if (!target) why = '目标无效';
            else if (target.side === ctx.unit.side) why = '只能选择敌方单位';
            else if (target.col !== ctx.col) why = '只能秒杀同一列的敌人';
            else if (isPisces(target)) why = '双鱼座无法被秒杀';
            else if (target.isMirror) why = '镜像无法被秒杀';
            else if (target.life <= 0 || target.pendingRevive) why = '该单位已离场';
            else if (isFlatterBlocked(ctx.unit, target)) why = '谄媚保护，无法秒杀该单位';
            showToast(trText(`❌ ${why}，请点击高亮的敌方单位；ESC 取消则不杀`, `❌ ${why}, please click a highlighted enemy; ESC to skip`));
            return true;
        }
        addLog(trText(`🎯 猎人亡语：选中 ${target.cardName}（${ROW_NAMES[target.row]} ${COLS[target.col]}）`, `🎯 hunter deathrattle: selected ${target.cardName} (${ROW_NAMES[target.row]} ${COLS[target.col]})`));
        finishHunterTarget(target);
        return true;
    }
    function cancelHunterExecute() {
        if (!gameState || !gameState.awaitingHunterExecute || !hunterTargetResolver) return false;
        showToast(trText(`🕊️ 已放弃秒杀`, `🕊️ gave up the execution`));
        finishHunterTarget(null);
        return true;
    }
    // 强制中止（重开对局 / 联机断开）：静默解除等待，避免 removeUnit 的死亡链永久挂起
    function abortHunterExecute() {
        hunterExecuteGen++;   // 无论是否在等待：让进行中的确认/点选异步流程失去继续资格
        if (hunterConfirmCleanup) { try { hunterConfirmCleanup(); } catch (e) {} hunterConfirmCleanup = null; }  // 关闭残留确认框（解析为「不杀」）
        if (!gameState || !gameState.awaitingHunterExecute) return false;
        const resolve = hunterTargetResolver;
        hunterTargetResolver = null;
        hunterTargetCtx = null;
        gameState.awaitingHunterExecute = false;
        gameState.hunterExecuteUnitId = null;
        gameState.hunterExecuteCol = null;
        if (resolve) { try { resolve(null); } catch (e) { console.error('abortHunterExecute resolve failed:', e); } }
        return true;
    }

    // 执行阶段：从「双鱼座兜底」开始沿用旧逻辑（目标已选定）
    async function applyHunterExecute(unit, target) {
        const isNumbTarget = unit && unit.cardName === "麻木者";
        // 异步安全：等待期间目标可能已离场（联机同步/其它亡语链），此时不再执行秒杀
        if (!target || !gameState.units.some(u => u.id === target.id && u.life > 0)) {
            addLog(trText(`🎯 秒杀目标已离场，本次不发动。`, `🎯 execute target already left, not executed.`));
            return;
        }
        // 双鱼座：无法被秒杀命中（候选已排除，此处兜底）
        if (isPisces(target)) {
            addLog(trText(`🌊 ${target.cardName} 无法被秒杀命中`, `🌊 ${target.cardName} cannot be hit by execute`));
            showToast(trText(`🌊 无法命中${target.cardName}`, `🌊 cannot hit ${target.cardName}`));
            renderUI();
            return;
        }
        // 色欲者·谄媚：被谄媚的敌方无法对带邪吻的友方造成任何伤害（防御性兜底）
        if (isFlatterBlocked(unit, target)) {
            addLog(trText(`🎭 ${unit.cardName} 被谄媚，无法秒杀带邪吻的 ${target.cardName}`, `🎭 ${unit.cardName} is flattered, cannot execute kiss-marked ${target.cardName}`));
            showToast(trText(`🎭 谄媚生效！秒杀无效`, `🎭 Flatter active! execute negated`));
            renderUI();
            return;
        }
        addLog(trText(`${unit.cardName} 的亡语：选择了 ${target.cardName} 作为秒杀目标。`, `${unit.cardName} of deathrattle: select ${target.cardName} as execute target.`));
        if (target.absoluteImmunityTurns > 0) {
            addLog(trText(`${target.cardName} 处于绝对免疫，免疫秒杀！`, `${target.cardName} is in absolute immunity, immune to execution!`));
            showToast(trText(`🔒 绝对免疫，秒杀无效`, `🔒 absolute immunity, execute invalid`));
            return;
        }
        // 无敌：免疫死亡，无敌结束后因秒杀死亡
        if (target.invincibleTurns > 0 && !isNumbTarget) {
            addLog(trText(`${target.cardName} 处于无敌状态，免疫秒杀！无敌结束后将死亡。`, `${target.cardName} is in invincible state, immune to execution! invincible will died.`));
            showToast(trText(`🍺 ${target.cardName} 无敌免疫秒杀`, `🍺 ${target.cardName} invincible immune to execution`));
            target.life = 1;
            rememberInvincibleAttacker(target, unit);  // v16.29：无敌结束延迟死亡时归属最后攻击者
            target.pendingDeath = true;
            renderUI();
            return;
        }
        // 枷锁猎手：自带护盾未被击破时受到秒杀，先破盾触发绝对免疫
        if (target.cardName === "枷锁猎手" && (target.nativeShieldValue || 0) > 0) {
            addLog(trText(`${target.cardName} 自带护盾被秒杀击碎！触发绝对免疫！`, `${target.cardName} innate shield shattered by execution! triggers absolute immunity!`));
            target.nativeShieldValue = 0;
            recalcShieldValue(target);
            triggerChainedHunterImmunity(target);
            showToast(trText(`🔓 ${target.cardName} 护盾破碎，绝对免疫！`, `🔓 ${target.cardName} shield breaks, absolute immunity!`));
            renderUI();
            return;
        }
        // 麻木者被动：秒杀只掉1血
        if (target.cardName === "麻木者") {
            target.life = Math.max(0, target.life - 1);
            addLog(trText(`${target.cardName} 被秒杀，但被动使其只减少1点生命！`, `${target.cardName} was executed, but its passive reduces the loss to only 1 HP!`));
            showToast(trText(`💤 ${target.cardName} 只掉1血`, `💤 ${target.cardName} only loses 1 HP`));
            if (target.life <= 0) { lastDamageDealer = { name: unit.cardName, side: unit.side, id: unit.id }; await removeUnit(target.id, target.row, target.col, target.side); }
        } else {
            if (tryRiluoLethalEscape(target)) return;
            lastDamageDealer = { name: unit.cardName, side: unit.side, id: unit.id };
            target.life = 0;
            await removeUnit(target.id, target.row, target.col, target.side);
        }
        renderUI();  // 亡语秒杀/掉血后立即刷新棋盘，避免残留显示
    }

    async function triggerDeathPassive(unit, deathRow, deathCol, deathSide) {
        const template = CARD_LIBRARY.find(c => c.name === unit.cardName);
        const original = unit._poolCard;
        const card = gameState.mode === 'roguelike' && original?.instanceId && original.name === unit.cardName
            ? original : template;
        if (!card || !card.onDeathPassive) return;
        if (card.onDeathPassive === "revive") {
            const isCastle = (deathSide === SIDE_PLAYER0 && deathRow === 4) || (deathSide === SIDE_PLAYER1 && deathRow === 0);
            if (isCastle) { addLog(trText(`${unit.cardName} 死于城池，无法复活。`, `${unit.cardName} died at the castle, cannot revive.`)); showToast(trText(`🏰 ${unit.cardName} 无法复活`, `🏰 ${unit.cardName} cannot revive`)); return; }
            const reviveRow = getOwnCastleRow(unit.side);
            const reviveCol = deathCol;
            if (!canAddUnit(reviveRow, reviveCol, unit.side)) { addLog(trText(`${unit.cardName} 复活失败：目标格子已满。`, `${unit.cardName} revive Defeat: target tile is full.`)); return; }
            const newUnit = {
                id: createUnitId(),
                cardName: unit.cardName, side: unit.side, row: reviveRow, col: reviveCol, life: card.life, maxLife: card.life,
                dmgType: card.dmgType, dmgValue: card.dmgValue, range: card.range, moved: false, attacksLeftThisTurn: 0,
                firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
                tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null, skillCooldown: 0, stun: 0,
                nextAttackBonus: 0, superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
                knightSkillUsed: false, halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false, speed: unit.speed, movesLeftThisTurn: 0, displacedByAllySkillThisTurn: false,
                shieldAvailable: false, transformUsed: false, auraBuff: false, silenced: 0, disabled: false, hornRecoveryTurns: 0, hornPendingHeal: 0, isSweepCharging: false,
                shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {},
                eagleEyeTargets: [], eagleEyeTurns: 0,
                bartenderUseCount: 0, drunkardInvincibleUsed: false, bountyLevel: 0
            };
            if (typeof inheritAssistLineage === 'function') inheritAssistLineage(newUnit, unit);  // v16.91：复活沿用原单位助攻身份，避免同一击杀按旧/新 ID 各计一次
            if (gameState.mode === 'roguelike') {
                newUnit._poolCard = original;
                newUnit._fromPool = unit._fromPool;
                // v17.88：复活保留攻击次数/速度/自由移动等附魔派生字段
                if (typeof roguelikeApplyAffixToUnit === 'function') roguelikeApplyAffixToUnit(newUnit, original);
            }
            addUnit(newUnit);
            addLog(trText(`${unit.cardName} 在己方城池复活！`, `${unit.cardName} at your castle revive!`));
            showToast(trText(`🔄 ${unit.cardName} 复活`, `🔄 ${unit.cardName} revive`));
            // 复活时清除爱神绑定（如果 unit 之前被绑定）
            for (let u of gameState.units) {
                if (u.cupidPair && u.cupidPair.partnerId === unit.id) {
                    u.cupidPair = null;
                }
            }
        } else if (card.onDeathPassive === "execute") {
            // 修复：必须等待亡语弹窗（showSelect）完成，否则弹窗在 AI 回合/联机流程中失效（wasActing 状态翻转导致选择被丢弃）
            await hunterExecute(unit, deathCol);
        } else if (card.onDeathPassive === "reviveCat") {
            // 检查是否因爱神技能而死
            if (unit.dyingFromAifei) { addLog(trText(`${unit.cardName} 因爱神技能死亡，无法复活。`, `${unit.cardName} due to Cupid skill died, cannot revive.`)); return; }
            if (unit.reviveTimesLeft <= 0) { addLog(trText(`${unit.cardName} 复活次数已用完。`, `${unit.cardName} revive uses are exhausted.`)); return; }
            // 原地复活
            const newUnit = {
                id: createUnitId(),
                cardName: unit.cardName, side: unit.side, row: deathRow, col: deathCol, life: card.life, maxLife: card.life,
                dmgType: card.dmgType, dmgValue: card.dmgValue, range: card.range, moved: false, attacksLeftThisTurn: 0,
                firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
                tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null, skillCooldown: 0, stun: 0,
                nextAttackBonus: 0, superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
                knightSkillUsed: false, speed: card.speed, movesLeftThisTurn: Math.round(card.speed * 100) / 100, displacedByAllySkillThisTurn: false,
                shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {}, absoluteImmunityTurns: 0, reviveTimesLeft: unit.reviveTimesLeft - 1, extraAttacks: (CARD_LIBRARY.find(c => c.name === unit.cardName) || {}).extraAttacks || 0, attacksLeftThisTurn: 0,
                weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0, windSkillUsed: false,
                transformUsed: false, auraBuff: false, silenced: 0, disabled: false, hornRecoveryTurns: 0, hornPendingHeal: 0, isSweepCharging: false,
                cupidPair: null, cupidUseCount: 0, shaLinBindTurn: 0, shaLinBindRow: -1, shaLinBindCol: -1, shaLinUseCount: 0, zhongyiHealUsed: false,
                feijiBonusGiven: 0, feizheBonusGiven: 0, flagBearerProtectTurn: 0, witchProtectReduce: 0, witchProtectorId: null,
                bartenderUseCount: 0, drunkardInvincibleUsed: false, bountyLevel: 0
            };
            if (typeof inheritAssistLineage === 'function') inheritAssistLineage(newUnit, unit);  // v16.91：连续复活仍沿用最初助攻身份
            if (unit._fromTestPanel) newUnit._fromTestPanel = true;
            newUnit._fromPool = unit._fromPool !== false;  // 复活单位保留「卡池来源」标记（猫/城池复活不会变成非卡池牌）
            newUnit._poolCard = unit._poolCard || null;    // 复活保留原始卡（怎么出卡池就怎么回卡池）
            newUnit._fromWuzhong = !!unit._fromWuzhong;
            // v17.88：猫/蟑螂等复活保留攻击次数/速度/自由移动等附魔派生字段
            if (typeof roguelikeApplyAffixToUnit === 'function') roguelikeApplyAffixToUnit(newUnit, unit._poolCard);
            // 猫复活保留装备（与凤凰座一致）：死亡时 onUnitDeathEquipmentCleanup 已记录 _phoenixEquipmentId，复活时重新应用永久装备效果
            const catEqId = unit._phoenixEquipmentId || null;
            if (catEqId && typeof getEquipmentDef === 'function') {
                const eqDef = getEquipmentDef(catEqId);
                if (eqDef) {
                    newUnit.equipmentId = catEqId;
                    if (eqDef.triggerType === 'permanent' && typeof eqDef.apply === 'function') eqDef.apply(newUnit);
                }
            }
            if (typeof initUnitEquipmentFields === 'function') initUnitEquipmentFields(newUnit);
            addUnit(newUnit);
            addLog(trText(`${unit.cardName} 原地复活！剩余复活次数 ${newUnit.reviveTimesLeft}`, `${unit.cardName} revives in place! left revive times ${newUnit.reviveTimesLeft}`));
            showToast(trText(`🐱 ${unit.cardName} 复活（剩余${newUnit.reviveTimesLeft}次）`, `🐱 ${unit.cardName} revive (left ${newUnit.reviveTimesLeft} time)`));
            // 猫复活时清除爱神绑定
            for (let u of gameState.units) {
                if (u.cupidPair && u.cupidPair.partnerId === unit.id) {
                    u.cupidPair = null;
                }
            }
        } else if (card.onDeathPassive === "phoenixRevive") {
            // 凤凰座：不立即复活，记录死亡所在竖列，下个我方回合开始时在城池该列复活（城池已满也可复活，保留装备）
            if (!gameState.phoenixPending) gameState.phoenixPending = [];
            // v16.91：待复活记录携带助攻身份（最初单位 ID），涅槃换新对象后仍按同一单位结算助攻
            const phoenixAssistLineage = (typeof getAssistIdentityId === 'function') ? getAssistIdentityId(unit) : unit.id;
            gameState.phoenixPending.push({ side: unit.side, col: deathCol, id: unit.id, assistLineageId: phoenixAssistLineage, equipmentId: unit._phoenixEquipmentId || null, fromTestPanel: !!unit._fromTestPanel, fromPool: unit._fromPool !== false, poolCard: unit._poolCard || null });  // 测试标记/卡池来源与原始卡传播：涅槃复活后仍按原卡回池
            addLog(trText(`🔥 ${unit.cardName} 死亡，将在下个我方回合开始时在城池${COLS[deathCol]}列复活`, `🔥 ${unit.cardName} dies, will revive in castle ${COLS[deathCol]} column at next your turn start`));
            showToast(trText(`🔥 ${unit.cardName} 涅槃待机`, `🔥 ${unit.cardName} phoenix pending`));
        } else if (card.onDeathPassive === "lustConvert") {
            // 色欲者：被任何方式移除时，若场上有带邪吻标记的己方友方，可选择其一使其在原位变为全新的色欲者
            const kissMarks = gameState.kissMarks || [];
            const kissAllies = gameState.units.filter(x => x.life > 0 && x.id !== unit.id && !x.isMirror && !x.isTwinPhantom && kissMarks.some(k => k.unitId === x.id));
            const settleLustBounty = () => {
                if (unit._lustBountySettled) return;
                unit._lustBountySettled = true;
                if (typeof grantBountyOnRemoval === 'function') grantBountyOnRemoval(unit);
            };
            const returnLustToDeck = () => {
                if (unit._fromTestPanel) {  // 测试添加的色欲者不进卡池（测试卡不进入初始卡池）
                    addLog(trText(`🧪 测试色欲者 ${unit.cardName} 已销毁（不进入卡池）`, `🧪 Test Lust ${unit.cardName} destroyed (no enters Card Pool)`));
                    return;
                }
                if (returnCardToPool(unit.side, card, '死亡（未转化）')) {
                    // v16.28：确认没有再夺舍转化、色欲者已回到卡池，此时才兑现她自身延迟的悬赏
                    settleLustBounty();
                }
            };
            if (kissAllies.length > 0 && kissMarks.some(k => k.side === unit.side)) {
                const lustOptions = kissAllies.map(a => `${a.cardName} (${ROW_NAMES[a.row]}${COLS[a.col]})`);
                lustOptions.push(trText('不转化', 'Do not convert'));
                // 联机：转化决策归色欲者拥有方——色欲者可能死在对手回合，默认 gameState.turn 会把弹窗路由到错误一方
                if (networkActive()) networkPromptSide = unit.side;
                const lustIdx = await showSelect(lustOptions, trText('色欲者被移除，选择场上一带邪吻友方转化为新的色欲者？', 'Lust removed, select a kiss-marked ally to convert into a new Lust?'), {
                    // v16.45：按色欲者归属决定决策方——AI 方的色欲者自动转化；人类方的必须弹给人类
                    forceShow: !aiOwnsSide(unit.side),
                    aiSideForce: aiOwnsSide(unit.side),
                    aiChoice: () => 0
                });
                if (lustIdx >= 0 && lustIdx < kissAllies.length) {
                    const chosen = kissAllies[lustIdx];
                    const destRow = chosen.row, destCol = chosen.col;
                    let lustCreated = false;
                    addLog(trText(`💋 ${chosen.cardName} 被 ${unit.cardName} 转化，变为新的色欲者！`, `💋 ${chosen.cardName} converted by ${unit.cardName}, becomes a new Lust!`));
                    showToast(trText(`💋 ${chosen.cardName} 变为色欲者`, `💋 ${chosen.cardName} becomes Lust`));
                    // 转化：完全不动 kissMarks（保留所有友方的邪吻标记）；被转化友方移除后按卡池闭环回池（_lustConverted 仍不触发亡语/击杀）
                    // 被夺舍的友方若带悬赏：按用户口径给对方发放赏金（夺舍=该友方被移除；显式结算，_lustConverted 已不再抑制赏金）
                    if (typeof grantBountyOnRemoval === 'function') grantBountyOnRemoval(chosen);
                    if (gameState.killStreakMap) delete gameState.killStreakMap[chosen.id];
                    chosen._lustConverted = true;
                    // 夺舍 ≠ 死亡：直接把 A 从场上移除，不触发任何复活/亡语/共生死等死亡机制，按来源决定是否回卡池
                    const aIdx = gameState.units.findIndex(u => u.id === chosen.id);
                    if (aIdx !== -1) gameState.units.splice(aIdx, 1);
                    // 同化者：直接移除同样要结算共享池 -3（原 removeUnit 的清理，夺舍不等于免掉同化代价）
                    if (chosen.isAssimilator) {
                        gameState.assimilatorHp[chosen.side] -= 3;
                        gameState.assimilatorMaxHp[chosen.side] -= 3;
                        if (gameState.assimilatorHp[chosen.side] <= 0) { try { await killAllAssimilators(chosen.side); } catch (e) {} }
                        else if (typeof syncAssimilators === 'function') syncAssimilators(chosen.side);
                    }
                    // 回池判定：只回“卡池来源的真实卡”——排除测试卡/镜像/双子幻影；同化者按原卡名回池
                    const aCanReturn = chosen._fromPool !== false && !chosen._fromTestPanel && !chosen.isMirror && !chosen.isTwinPhantom;
                    if (aCanReturn && typeof returnCardToPool === 'function') {
                        const aCard = chosen._poolCard
                            || (chosen.isAssimilator && chosen._assimilatorOriginalName ? CARD_LIBRARY.find(c => c.name === chosen._assimilatorOriginalName) : null)
                            || CARD_LIBRARY.find(c => c.name === chosen.cardName)
                            || { name: chosen.cardName };
                        returnCardToPool(chosen.side, aCard, '（被色欲者夺舍移除）');
                    }
                    gameState.kissMarks = (gameState.kissMarks || []).filter(k => k.unitId !== chosen.id);
                    if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(chosen); } catch (e) {} }
                    const lustBase = card;
                    if (lustBase && gameState.units.every(u => u.id !== chosen.id)) {
                        const newLust = {
                            id: createUnitId(),
                            cardName: "色欲者", side: unit.side, row: destRow, col: destCol, life: lustBase.life, maxLife: lustBase.life,
                            dmgType: lustBase.dmgType, dmgValue: lustBase.dmgValue, range: lustBase.range, speed: lustBase.speed,
                            moved: false, firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
                            tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null, skillCooldown: 0, stun: 0,
                            nextAttackBonus: 0, superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
                            knightSkillUsed: false, halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false, movesLeftThisTurn: Math.round(lustBase.speed * 100) / 100, displacedByAllySkillThisTurn: false,
                            silenced: 0, transformUsed: false, isSweepCharging: false, hornRecoveryTurns: 0, hornPendingHeal: 0,
                            shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {},
                            bountyLevel: unit.bountyLevel || 0, reviveTimesLeft: 0, extraAttacks: lustBase.extraAttacks || 0, attacksLeftThisTurn: 0,
                            weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0, windSkillUsed: false,
                            cupidPair: null, cupidUseCount: 0, shaLinBindTurn: 0, shaLinBindRow: -1, shaLinBindCol: -1, shaLinUseCount: 0, zhongyiHealUsed: false,
                            feijiBonusGiven: 0, feizheBonusGiven: 0, flagBearerProtectTurn: 0, witchProtectReduce: 0, witchProtectorId: null,
                            plagueInfected: false, plagueOwnerSide: null, bartenderUseCount: 0, drunkardInvincibleUsed: false, absoluteImmunityTurns: 0, equipmentId: null
                        };
                        if (typeof inheritAssistLineage === 'function') inheritAssistLineage(newLust, unit);  // v16.91：新色欲者继承旧色欲者的助攻身份（与连杀/悬赏继承同口径）
                        if (typeof initUnitEquipmentFields === 'function') initUnitEquipmentFields(newLust);
                        // 测试标记传播：最开始的色欲者若来自测试面板添加（_fromTestPanel），转化出的新色欲者也带测试标记（不可上传战绩）
                        if (unit._fromTestPanel) newLust._fromTestPanel = true;
                        newLust._fromPool = unit._fromPool !== false;  // 色欲者重生保留卡池来源（牌池闭环靠 returnLustToDeck 单独处理）
                        if (gameState.mode === 'roguelike') newLust._poolCard = unit._poolCard;
                        gameState.units.push(newLust);
                        if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(newLust);
                        lustCreated = true;
                        // 新色欲者继承旧色欲者的连杀与悬赏等级（旧连杀记录已在 removeUnit 开头暂存，避免被 delete 丢失）
                        const inheritedBounty = unit.bountyLevel || 0;
                        const inheritedCount = unit._lustInheritKillStreak
                            ? (unit._lustInheritKillStreak.count || 0)
                            : ([0, 3, 5, 7, 9][Math.min(4, inheritedBounty)] || 0);  // 兜底：无连杀记录但仍有悬赏等级时按阈值还原
                        if (inheritedCount > 0) {
                            if (!gameState.killStreakMap) gameState.killStreakMap = {};
                            gameState.killStreakMap[newLust.id] = { count: inheritedCount, unitName: "色欲者" };
                            addLog(trText(`💋 新色欲者继承旧色欲者的 ${inheritedCount} 连杀 / ${inheritedBounty} 级悬赏`, `💋 new Lust inherits ${inheritedCount} kill streak / ${inheritedBounty} -level bounty`));
                        }
                        // 转化后清理被转化友方的悬空标记（它已不在 units 且不可再被标记）；其余友方标记全部保留
                        gameState.kissMarks = (gameState.kissMarks || []).filter(k => k.unitId !== chosen.id);
                        renderUI();
                    }
                    if (!lustCreated) {
                        // 极端兜底：转化目标已离场但新色欲者未能生成——旧色欲者回到卡池并在此时兑现延迟赏金
                        addLog(trText(`💋 ${unit.cardName} 转化失败，旧色欲者回到卡池`, `💋 ${unit.cardName} conversion failed, old Lust returned to pool`));
                        returnLustToDeck();
                    }
                } else {
                    addLog(trText(`💋 ${unit.cardName} 未选择转化，正常移除`, `💋 ${unit.cardName} no conversion chosen`));
                    returnLustToDeck();  // 色欲者未转化：正常死亡，回卡池
                }
            } else {
                returnLustToDeck();  // 场上无带邪吻友方：无法转化，色欲者正常死亡回卡池
            }
        }
    }

