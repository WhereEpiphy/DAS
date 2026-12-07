    // v17.74：游击兵「造成击杀刷新本回合技能次数」的唯一入口。
    // 普攻/技能的正常击杀、以及「被复活甲拦截、敌方进入待复活」都算造成击杀——后者原先在
    // 击杀奖励的提前 return 里被一起跳过，表现为「突袭击杀触发敌方式复活后技能还是灰的」。
    // 注意：这里只刷技能次数，击杀奖励（赏金/连杀/助攻）仍按原规则不结算。
    function refreshGuerrillaKillSkill(source) {
        if (!source || source.cardName !== "游击兵" || source.id === undefined) return;
        const gUnit = gameState.units.find(u => u.id === source.id && u.cardName === "游击兵" && u.life > 0);
        if (!gUnit) return;
        gUnit.skillUsedThisTurn = false;
        // v17.50：标记「本次击杀发生在施法过程中」。声明式技能收尾会再次置 true，
        // 只有通过这个标记才能保住刷新（否则技能伤害击杀后技能仍是灰的）。
        gUnit._skillKillRefresh = true;
        addLog(trText(`⚡ ${gUnit.cardName} 造成击杀，本回合技能次数已刷新！`, `⚡ ${gUnit.cardName} kill refreshes this turn skill uses!`));
        showToast(trText(`⚡ 击杀刷新技能！`, `⚡ kill refreshes skill!`));
    }

    // v18.97：燕隼「造成击杀后本回合攻击次数立即 +1」唯一入口（击杀加盾机制已移除）。
    // 与游击兵同口径：正常击杀、以及「被复活甲拦截、敌方进入待复活」都算造成击杀（赏金/连杀仍按原规则）。
    // 攻击次数 +1 为本回合临时加成（startTurn 按公式重置）；每个我方回合最多触发 2 次（yanSunKillCount）。
    function refreshYanSunKillBonus(source) {
        if (!source || source.cardName !== "燕隼" || source.id === undefined) return;
        const yUnit = gameState.units.find(u => u.id === source.id && u.cardName === "燕隼" && u.life > 0);
        if (!yUnit) return;
        if (gameState.turn !== yUnit.side) return;  // 只在我方回合结算「本回合攻击次数 +1」
        if ((yUnit.yanSunKillCount || 0) >= 2) return;  // 每回合上限 2 次
        yUnit.yanSunKillCount = (yUnit.yanSunKillCount || 0) + 1;
        yUnit.attacksLeftThisTurn = (yUnit.attacksLeftThisTurn || 0) + 1;
        addLog(trText(`🦅 ${yUnit.cardName} 造成击杀，本回合攻击次数 +1（本回合触发 ${yUnit.yanSunKillCount}/2）`, `🦅 ${yUnit.cardName} kill: +1 attack this turn (trigger ${yUnit.yanSunKillCount}/2 this turn)`));
        showToast(trText(`🦅 击杀！攻击 +1`, `🦅 kill! attack +1`));
    }

    // ── v18.35：命中类副作用统一实现（规则 15「命中与造成伤害分离」） ──
    // 主伤害链在正常结算时调用这些函数；当伤害被碎镜/虚无之衣/护盾/暗影纱/血舞/魔女等
    // 完全减伤或抵消时，由 applyNegatedHitEffects 调用同一组函数，避免「0 伤害就吞掉命中副作用」。
    function applyCoagulationHit(source, sourceEqId, target, hitLanded) {
        if (!hitLanded) return;
        if (sourceEqId !== 'coagulationBlade' || (source && source.fromSkill)) return;
        if (target.virgoBlessed) { addLog(trText(`♍ ${target.cardName} 圣盾霸体免疫禁疗！`, `♍ ${target.cardName} Virgo super armor immune to heal-block!`)); }
        else { target.noHeal = true; }
        addLog(trText(`🩸 ${target.cardName} 被凝血之刃命中，永久无法回血`, `🩸 ${target.cardName} hit by Bloodclot Blade hits, permanently cannot heal`));
    }
    function markSweetSpringHit(target, hitLanded) {
        if (hitLanded && target.equipmentId === 'sweetSpring' && gameState.turn !== target.side) target.gqDamaged = true;
    }
    function recordHitContribution(source, target, amount, hitLanded) {
        // v16.30：按「阵营+卡名」记账，避免双方同名单位的数据合并/归属错乱
        // v16.48：totalDamage 按 source.side 累计，不依赖日志分类/当前回合方
        if (source && hitLanded) {
            trackUnitDamage(source, amount);
            trackTotalDamage(source, amount);
        }
        // 追刃：记录被攻击的敌方单位（来自普通攻击或技能伤害；以最终受到伤害的单位为准）
        if (source && target && !gameState.attackedEnemyIds.includes(target.id)) {
            gameState.attackedEnemyIds.push(target.id);
        }
    }
    async function applyBrokenSpineHit(source, sourceUnit, sourceEqId, target, hitLanded) {
        if (!hitLanded || sourceEqId !== 'brokenSpine' || (source && source.fromSkill)) return;
        if (!(target.life > 0) || !sourceUnit || sourceUnit._brokenSpineTriggering) return;
        const targetMax = target.maxLife || (CARD_LIBRARY.find(c => c.name === target.cardName)?.life) || target.life;
        const extraDmg = Math.ceil(targetMax * 0.25);
        if (extraDmg <= 0) return;
        sourceUnit._brokenSpineTriggering = true;
        try {
            // 派生伤害：不再叠加攻击侧加成（盟誓/凝血/星痕/妖刀/傲慢），只按 25% 上限本身结算
            await applyDamageWithSource(target, extraDmg, sourceUnit, false, "⚔️", { derived: true });
        } finally { sourceUnit._brokenSpineTriggering = false; }
    }
    // v18.36：霜痕冰冻唯一实现。
    // 规则：装备后「下一次攻击」命中的所有目标都冰冻（含 AOE 全部目标、替伤的原目标与替伤者）；
    // 同一次攻击内同一目标只冻一次；首次命中即消耗霜痕，之后攻击不再冰冻。
    // 攻击链用 _attackChainSeq 识别（performAttack / beginAttackDamageAcc 每次攻击 +1）；
    // 没有 begin 攻击链的技能伤害只冻结本次首个目标（forceChain 供替伤递归沿用同一次攻击）。
    function tryIceGripFreeze(sourceUnit, sourceEqId, target, hitLanded, forceChain = false) {
        if (!hitLanded || sourceEqId !== 'iceGrip' || !sourceUnit) return;
        if (!(target.life > 0)) return;
        const inAttackChain = forceChain || (_attackDmgSrcId !== null && sourceUnit.id !== undefined && _attackDmgSrcId === sourceUnit.id);
        if (sourceUnit.iceGripUsed) {
            if (!inAttackChain || sourceUnit._iceGripChainSeq !== _attackChainSeq) return;
        } else {
            // 首次命中：消耗霜痕，记录本次攻击链与已冻目标
            sourceUnit.iceGripUsed = true;
            sourceUnit._iceGripChainSeq = _attackChainSeq;
            sourceUnit._iceGripFrozenIds = [];
        }
        const frozenIds = sourceUnit._iceGripFrozenIds || (sourceUnit._iceGripFrozenIds = []);
        if (frozenIds.includes(target.id)) return;  // 同一攻击内同一目标只冻一次
        frozenIds.push(target.id);
        if (target.virgoBlessed) { addLog(trText(`♍ ${target.cardName} 圣盾霸体免疫冰冻！`, `♍ ${target.cardName} Virgo super armor immune to freeze!`)); }
        else { target.stun = 2; }
        addLog(trText(`❄️ ${target.cardName} 被霜痕冰冻！`, `❄️ ${target.cardName} frozen by Frost Mark freeze!`));
        showToast(trText(`❄️ 冰冻 ${target.cardName}`, `❄️ freeze ${target.cardName}`));
        // 助攻埋点（类型3·控制）：霜痕冰冻
        if (typeof recordAssistEvent === 'function') recordAssistEvent('control', sourceUnit, target);
    }
    // 霜痕本次攻击是否仍可冰冻（已装备且未消耗，或正处于同一次攻击链）
    function iceGripAttackActive(sourceUnit) {
        if (!sourceUnit) return false;
        if (!sourceUnit.iceGripUsed) return true;
        return _attackDmgSrcId !== null && sourceUnit.id !== undefined && _attackDmgSrcId === sourceUnit.id
            && sourceUnit._iceGripChainSeq === _attackChainSeq;
    }
    function applyFeizheClashMana(source) {
        if (!source || source.cardName !== "费者" || source.attacksLeftThisTurn === undefined || infiniteManaEnabled) return;
        const newMana = Math.min(gameState.players[source.side].manaMax, gameState.players[source.side].mana + 1);
        if (newMana !== gameState.players[source.side].mana) {
            gameState.players[source.side].mana = newMana;
            addLog(trText(`💰 费者攻击加费 +1`, `💰 Mana Spender attack mana gain +1`));
        }
    }
    // 伤害被完全减伤/抵消（碎镜/虚无/蓄势护盾/护盾/暗影纱/手牌护盾/血舞/魔女）时的命中副作用。
    // 与主路径调用同一组函数；canHit 为「减伤前的攻击伤害是否 > 0」，防止 0 攻攻击被误当成命中。
    async function applyNegatedHitEffects(source, sourceUnit, sourceEqId, target, dmgType, unblockable, numb, canHit, forceChain = false) {
        if (!canHit || !target || target.life <= 0) return;
        // v18.40：费者被动「每攻击一次加1费」看的是「攻击已发生」，不是「伤害是否落地」——
        // 伤害被护盾/碎镜等完全减免时也要加费（绝对免疫/无敌同样算攻击已发生）。
        applyFeizheClashMana(source);
        // 免疫类状态不算命中（与主路径在绝对免疫/无敌/旗手处提前 return 的语义一致）
        if (target.absoluteImmunityTurns > 0 || target.invincibleTurns > 0) return;
        if (!numb && !unblockable && target.flagBearerProtectTurn > 0 && dmgType === "⚔️") return;
        applyCoagulationHit(source, sourceEqId, target, true);
        markSweetSpringHit(target, true);
        recordHitContribution(source, target, 0, true);
        await applyBrokenSpineHit(source, sourceUnit, sourceEqId, target, true);
        tryIceGripFreeze(sourceUnit, sourceEqId, target, true, forceChain);
    }

    async function applyDamageWithSource(target, amount, source, isUnblockable = false, dmgTypeOverride = null, opts = null) {
        // dmgType 为 🔪（管理面板可把卡改为真伤）→ 自动真伤（无视护盾/减伤）——统一所有伤害路径
        if (source && source.dmgType === "🔪") isUnblockable = true;
        // 修复（普遍现象）：目标已死亡/待复活尸体（life<=0 或 pendingRevive）不再承受任何伤害（含 AOE/毒/斩杀/位移伤害）——防止对尸体继续结算
        if (!target || target.life <= 0 || target.pendingRevive) return;
        // ── 色欲者·谄媚（v11.38）：被谄媚的敌方无法通过任何方式对带邪吻标记的友方造成任何伤害 ──
        // 唯一咽喉入口：普攻已在 performAttack 提前拦截，此处覆盖其余全部路径——技能伤害/AOE/装备特效（星痕/凝血/妖刀/雷刃）/
        // 机制伤害（龙焰/地雷/天罚/白羊踩踏/机车党碰撞/滑步/反击反弹）等；且命中类副作用（追刃记录/凝血禁疗/护盾与蓄势护盾消耗/
        // 巨蟹座记忆/雷刃计数/血舞防御弹窗）一律不发生——真正「造成不了任何伤害」。
        if (amount > 0 && source && source.id !== undefined && !source.isMirror
            && isFlatteredEnemy(source) && isKissMarkedUnit(target)) {
            addLog(trText(`🎭 ${source.cardName} 被谄媚，无法对带邪吻的 ${target.cardName} 造成任何伤害`, `🎭 ${source.cardName} is flattered, cannot deal any damage to kiss-marked ${target.cardName}`));
            showFloatText(target.row, target.col, '🎭0', 'shield');
            return;
        }
        // 麻木者：不能获得任何减伤和免疫加成（绝对免疫除外）——护盾/减伤/庇护/无敌对其无效
        const isNumbTarget = target && target.cardName === "麻木者";
        const effectiveDmgType = dmgTypeOverride || (source ? source.dmgType : null);
        if (target.isMirror) return;  // 镜像（幽灵实体）无敌
        // 双鱼座：无法被伤害命中（任何伤害对其无效）
        // v18.91：去掉 amount>0 门槛——0 伤害实例（被魔矢压到 0 攻 + 凝血/盟誓、鞑靼铳枪 0 伤段等）
        // 原先会先穿过免疫、再被下方 applySourceDamageMods 的凝血+1/盟誓+1 抬成 1 真实扣血；
        // 且 0 伤害还会触发手牌护盾弹窗、追刃 attackedEnemyIds 记录与 attacked 助攻埋点。
        // 与 AI_HANDOVER 伤害链「⓪ 入口拦截先于 ① 攻击侧加成」的口径对齐：任何伤害实例一律在此拦下。
        if (isPisces(target)) {
            addLog(trText(`🌊 ${target.cardName} 无法被命中，${source && source.cardName ? source.cardName + ' 的伤害无效' : '此次伤害无效'}！`, `🌊 ${target.cardName} cannot be hit!`));
            showToast(trText(`🌊 无法命中${target.cardName}`, `🌊 cannot hit ${target.cardName}`));
            return;
        }
        // ── 助攻埋点（类型2/4·攻击交互）v16.90 ──
        // 只记录真实单位发起、非纯技能来源的攻击；镜像/幻影在 recordAssistEvent 内折算为本体。
        // 不在此排除击杀者 A —— 由最终 calculateAssists 统一排除，避免漏记多段攻击。
        // opts.skipAssistAttack：星坠/因果狙击/宿命反噬等纯技能或被动结算显式跳过（保持攻击语义纯净）。
        if (source && source.id !== undefined && !source.fromSkill && !(opts && opts.skipAssistAttack) && typeof recordAssistEvent === 'function') {
            recordAssistEvent('attacked', source, target);
        }

        // ── 雅典娜格挡（信息不对称：激活状态 athenaAegis 仅存于本端/主机端，不随快照同步）──
        // 敌方回合内雅典娜受到的第一次伤害被免疫；格挡成功即时结算：+1护盾(上限2) + 对攻击者造成1点普通法术伤害
        if (athenaAegis && athenaAegis.active && !athenaAegis.hit && amount > 0 && target.id === athenaAegis.unitId && target.side === athenaAegis.side
            && gameState.turn === 1 - athenaAegis.side) {
            athenaAegis.hit = true;
            // 护盾必须走 externalShieldSources 承载（自带护盾 nativeShieldValue 语义为出场自带，且 recalcShieldValue 会以 native+external 重算 shieldValue）——
            // 原实现只写 shieldValue 会在下次 recalc 时被归零，护盾实际不抵挡伤害（与 v10.8 白羊座同类 bug）
            if (!target.externalShieldSources) target.externalShieldSources = {};
            const athenaKey = 'athena_' + target.id;
            target.externalShieldSources[athenaKey] = Math.min(2, (target.externalShieldSources[athenaKey] || 0) + 1);
            recalcShieldValue(target);
            addLog(trText('🛡️ ' + target.cardName + ' 格挡成功，反击并获得1点护盾！', '🛡️ ' + target.cardName + ' blocked successfully, counterattacks and gains 1 shield!'));
            showFloatText(target.row, target.col, '格挡', 'shield');
            // v16.92：格挡判定成功后净化自身控制/负面（失败分支在 endTurn 的 resolveAthenaBlockFailure 中同口径结算）
            if (typeof cleanseAthenaAfterBlock === 'function') cleanseAthenaAfterBlock(target);
            // 对攻击者造成 1 点普通法术伤害（反击；递归结算安全：目标非雅典娜，不再触发格挡）
            const atkUnit = (source && source.id !== undefined) ? gameState.units.find(u => u.id === source.id && u.life > 0) : null;
            if (atkUnit) {
                const counterSource = { dmgType: '🔮', cardName: target.cardName, side: target.side, id: target.id, fromSkill: false };
                await applyDamageWithSource(atkUnit, 1, counterSource, false, '🔮');
            }
            return; // 免疫此次伤害
        }
        // 弱化：被弱化单位造成的伤害无效（普攻在 performAttack 已拦截、蓄力在 skill-charge 已拦截，这里覆盖普通技能伤害）
        // 蓄力单位（斧兵/弩手/重斧兵/双剑）豁免，与普攻拦截逻辑保持一致（弱化时普攻仍可触发蓄力）
        // v16.52：技能里手工构造的 source 经常只带 id/cardName（如镜中人换位的路径伤害），没有 weakenedTurns；
        // 这里按 id 反查真实单位，避免「换位/滑步/自爆等技能伤害绕过弱化」。找不到真实单位时才退回 source 自身。
        const weakSource = (source && source.id !== undefined)
            ? (gameState.units.find(u => u.id === source.id) || source)
            : source;
        if (source && !source.isMirror && !weakSource.isMirror && weakSource.weakenedTurns > 0 && !["斧兵", "弩手", "重斧兵", "双剑"].includes(weakSource.cardName)) {
            addLog(trText(`📉 ${weakSource.cardName} 被弱化，技能伤害无效！`, `📉 ${weakSource.cardName} was weakened, skill damage is negated!`));
            showToast(trText(`📉 伤害无效`, `📉 damage is negated`));
            return;
        }
        // 酒鬼·醉意无敌：记录最后一个攻击该单位的敌方（无敌结束延迟死亡时结算击杀归属）
        if (amount > 0) rememberInvincibleAttacker(target, source);
        // ── 巨蟹座被动：被某单位攻击后，该单位以后对巨蟹的伤害-1（记录所有攻击者；首次攻击只记录不减伤，之后该攻击者每次-1、同一单位不叠加）──
        if (target.cardName === "巨蟹座" && source && source.id !== undefined && amount > 0) {
            if (!target.cancerHaters) target.cancerHaters = {};
            if (!target.cancerHaters[source.id]) {
                target.cancerHaters[source.id] = true;
                addLog(trText(`🦀 ${target.cardName} 记住了 ${source.cardName} 的攻击（该单位对巨蟹伤害-1生效）`, `🦀 ${target.cardName} remembers ${source.cardName}'s attack (damage -1 active)`));
            } else {
                // 已记录过该攻击者：本次伤害-1（首次攻击不减伤）
                amount -= 1;
                if (amount < 0) amount = 0;
                addLog(trText(`🦀 ${target.cardName} 减伤记忆：来自 ${source.cardName} 的伤害-1（当前${amount}）`, `🦀 ${target.cardName} damage memory: from ${source.cardName} -1 (now ${amount})`));
            }
        }

        // ── 傲慢者被动（受击侧）：被攻击时若攻击者剩余生命≤2，则受到的伤害-1（对任何来源伤害生效）──
        // 修复：技能伤害的 source 可能缺 life（只带 id）——从 gameState 反查攻击者真实生命，使「对任何来源伤害生效」成立
        // 优化（v11.41，行为等价）：来源单位只查一次——原先此处与下方「装备效果」段各自 find 同一 id，
        // 现在一次查得 sourceRec，下方按存活状态派生 sourceUnit（原 sourceUnit 语义 = 同一单位且 life>0）。
        const sourceRec = (source && source.id !== undefined) ? gameState.units.find(u => u.id === source.id) : null;
        const arroSrcLife = sourceRec ? sourceRec.life : (source && source.id === undefined ? source.life : undefined);
        if (target.cardName === "傲慢者" && source && arroSrcLife !== undefined && arroSrcLife > 0 && arroSrcLife <= 2 && amount > 0) {
            amount -= 1;
            if (amount < 0) amount = 0;
            addLog(trText(`🦚 ${target.cardName} 傲慢减伤：攻击者 ${source.cardName} 生命≤2，伤害-1（当前${amount}）`, `🦚 ${target.cardName} Arrogance: attacker ${source.cardName} HP ≤2, damage -1 (now ${amount})`));
        }
        // ── 蔷薇·盟誓（受击侧）：每次受到的伤害-1（真伤无视减伤，与碎镜/虚无之衣一致；麻木者不吃减伤）──
        if ((target.roseOathTurns || 0) > 0 && !isNumbTarget && !isUnblockable && amount > 0) {
            amount -= 1;
            if (amount < 0) amount = 0;
            addLog(trText(`🌹 ${target.cardName} 盟誓减伤：本次受到伤害-1（当前${amount}）`, `🌹 ${target.cardName} oath: damage taken -1 (now ${amount})`));
        }

        // ── 装备系统：来源单位装备效果 ──
        // 复用上方 sourceRec：仅当该来源仍存活时才参与装备/增伤结算（与原先 find(life>0) 结果一致）
        const sourceUnit = (sourceRec && sourceRec.life > 0) ? sourceRec : null;
        const sourceEqId = sourceUnit ? sourceUnit.equipmentId : null;
        // 苍鹰之羽「必中」：无视手牌护盾及代为承受（但目标自身免疫/绝对免疫仍生效）
        const effectiveUnblockable = isUnblockable || (sourceUnit && sourceUnit._guaranteedAttack === true && !(source && source.fromSkill));
        // 妖刀倍率按「最终承受伤害的单位」判定：先按替伤规则预估代承受者（守卫/盾兵）；若该替伤者带邪吻被谄媚拦截，则回退原目标
        let judgeTarget = target;
        let redirectPreview = null;  // 预判的替伤者（守卫/盾兵），供妖刀倍率与雷刃主伤害使用
        if (!effectiveUnblockable && target) {
            const previewGuard = findGuardToAbsorb(target, amount) || findShieldGuardToAbsorb(target, amount);
            if (previewGuard && !isFlatterBlocked(source, previewGuard)) { judgeTarget = previewGuard; redirectPreview = previewGuard; }
        }
        // ── 攻击侧伤害修正（星痕×1.5 / 妖刀×2 / 凝血+1 / 盟誓+1 / 傲慢+1）──
        // 统一走 applySourceDamageMods：performAttack 的战斗反馈用同一函数做「显示伤害」预览，二者不会再分叉
        // 派生伤害（断脊 25% 上限物伤 / 雷刃闪电：由装备被动在同一次攻击内二次结算）不再叠加攻击侧加成——
        // 盟誓/凝血这类「+1 物伤」只作用于攻击本体那一次（v11.47：0攻蔷薇+盟誓+断脊 应为 0+1+1=2，而不是 0+1+(1+1)=3）
        const isDerivedDmg = !!(opts && opts.derived);
        // 真伤（isUnblockable）不吃任何攻击侧加成：妖刀/凝血/盟誓/星痕/傲慢全部跳过（v16.26）
        if (!isDerivedDmg && !isUnblockable) {
            amount = applySourceDamageMods(sourceUnit, source, judgeTarget, amount, effectiveDmgType, true);
        }
        // ── 规则 9（applyRule9）：技能造成的伤害 > 1 时，消耗施法者本回合全部攻击次数 ──
        // 仅对卡表标记了 applyRule9 的新卡生效（老卡不带标记 = 行为不变）；派生伤害不重复触发。
        if (source && source.fromSkill && amount > 1 && sourceUnit && (sourceUnit.attacksLeftThisTurn || 0) > 0 && !(opts && opts.derived)) {
            const _rule9Def = CARD_LIBRARY.find(c => c.name === sourceUnit.cardName);
            if (_rule9Def && _rule9Def.applyRule9) {
                sourceUnit.attacksLeftThisTurn = 0;
                addLog(trText(`📏 规则9：${sourceUnit.cardName} 的技能伤害 > 1，消耗本回合全部攻击次数`, `📏 Rule 9: ${sourceUnit.cardName} skill damage > 1, consumes all attacks this turn`));
            }
        }
        // 战斗反馈累计（攻方视角的伤害输出）：护盾吸收/减伤抵消的部分也计入，
        // 因此 AOE 日志不会因为「目标被护盾全挡」而显示 0；完全免疫/免伤仍会计入（属于本次攻击的输出）
        if (!(opts && opts.redirected)) addAttackDamageAcc(source, target, amount);
        // 雷刃：每攻击2次触发。主伤害落在「最终被攻击的单位」（有替伤者时即替伤者）；溅射先随机一个目标，再走完整伤害链（链内自行判定替伤）
        if (sourceEqId === 'lightningDagger' && !source.fromSkill && amount > 0 && !sourceUnit._lightningTriggered && !sourceUnit._lightningTriggering) {
            const lightningTarget = target;  // 雷刃主伤害落在「被攻击的单位」本身，再由这次结算内部的 血舞→替伤 链决定最终承受者（v11.90 修正）
            sourceUnit._lightningTriggered = true;
            sourceUnit.lightningCounter = (sourceUnit.lightningCounter || 0) + 1;
            if (sourceUnit.lightningCounter % 2 === 0) {
                sourceUnit._lightningTriggering = true;
                try {
                    await applyDamageWithSource(lightningTarget, 1, sourceUnit, false, "🔮", { derived: true });
                    const neighbors = gameState.units.filter(u => u.side !== sourceUnit.side && u.life > 0 && u.id !== lightningTarget.id && u.id !== target.id && !u.isMirror && Math.abs(u.row - lightningTarget.row) <= 1 && Math.abs(u.col - lightningTarget.col) <= 1);
                    if (neighbors.length > 0) {
                        const rand = neighbors[Math.floor(Math.random() * neighbors.length)];
                        await applyDamageWithSource(rand, 1, sourceUnit, false, "🔮", { derived: true });
                    }
                    addLog(trText(`⚡ 雷刃触发`, `⚡ Thunder Blade triggers`));
                } finally {
                    sourceUnit._lightningTriggering = false;
                }
            }
        }
        // v18.35：本次攻击在「目标防御/减伤前」是否本来就有伤害——用于区分「被完全减伤抵消的命中」与「本来就是 0 伤害的攻击」
        const attackHasDamage = amount > 0;
        const frostChain = !!(opts && opts.frostChain);  // v18.36：替伤递归沿用同一次「霜痕攻击」
        const negateHit = async () => applyNegatedHitEffects(source, sourceUnit, sourceEqId, target, effectiveDmgType, isUnblockable, isNumbTarget, attackHasDamage, frostChain);
        // ── 替伤段（统一唯一实现，v12.8 重写）：旗手庇护 → 血舞抵消 → 守卫/盾兵替伤 ──
        // 规则：有替伤者时由其承受剩余全部伤害（溢出忽略），原目标退出；无替伤者时正常走原目标防御链。
        //       谄媚不拦截替伤（守卫/盾兵不能被邪吻）；血舞完全抵消后不再产生替伤。
        if (!effectiveUnblockable && !(opts && opts.redirected) && target) {
            // ① 旗手庇护：原目标免疫物伤 → 直接结束（优先于血舞，不消耗攻速、不替伤）
            if (!isNumbTarget && target.flagBearerProtectTurn > 0 && effectiveDmgType === "⚔️") {
                applyFeizheClashMana(source);  // v18.40：攻击已发生，伤害被免疫也加费
                addLog(trText(`🚩 旗手庇护：${target.cardName} 免疫物伤！`, `🚩 Banner Bearer shelter: ${target.cardName} immune physical damage!`));
                return;
            }
            // ② 血舞：原目标先用额外攻速抵消（一次性询问完全抵消所需次数）
            const _preYang = amount;
            amount = !isNumbTarget ? await tryYangYuhuanDefend(target, amount) : amount;
            target._yangDefendChecked = false;
            if (_preYang !== amount) addLog(trText(`💃 血舞先抵消 ${_preYang - amount} 点伤害，剩余 ${amount} 点继续结算`, `💃 Blood Dance negates ${_preYang - amount} first, ${amount} remaining`));
            // ③ 替伤：仅当「血舞之后仍有伤害」且存在替伤者
            if (amount > 0) {
                const subTarget0 = findGuardToAbsorb(target, amount) || findShieldGuardToAbsorb(target, amount);
                if (subTarget0 && subTarget0.id !== target.id) {
                    // 追刃：替伤时记录最终承受单位
                    if (source && !gameState.attackedEnemyIds.includes(subTarget0.id)) gameState.attackedEnemyIds.push(subTarget0.id);
                    addLog(trText(`${target.cardName} 受到伤害，由 ${subTarget0.cardName} 代为承受（溢出伤害忽略）`, `${target.cardName} takes damage, ${subTarget0.cardName} suffers instead (excess ignored)`));
                    showToast(trText(`🛡️ ${subTarget0.cardName} 替伤`, `🛡️ ${subTarget0.cardName} redirected`));
                    // v18.36：替伤时原目标也被这次攻击命中——霜痕先冰冻原目标，再由递归冰冻替伤者（同一次攻击链）
                    const frostActive = sourceEqId === 'iceGrip' && iceGripAttackActive(sourceUnit);
                    if (frostActive && !(target.absoluteImmunityTurns > 0) && !(target.invincibleTurns > 0)) {
                        tryIceGripFreeze(sourceUnit, sourceEqId, target, true, true);
                    }
                    await applyDamageWithSource(subTarget0, amount, source, false, effectiveDmgType, { derived: true, redirected: true, frostChain: frostActive });
                    return;
                }
            }
        }
        // 碎镜：受伤减少30%（真伤无视减伤）
        if (amount > 0 && target.pureSkyDamageReduction && !isUnblockable && !isNumbTarget) {
            amount = Math.floor(amount * 0.7);
            if (amount === 0) { addLog(trText(`🌌 ${target.cardName} 碎镜减伤，伤害降至0`, `🌌 ${target.cardName} Shattered Mirror damage reduction, damage drops to 0`)); await negateHit(); return; }
        }
        // 虚无之衣：生命上限>4时，受到的物伤与法伤-1（真伤无视减伤）
        if (amount > 0 && target.equipmentId === 'voidCloak' && (target.maxLife || 0) > 4 && !isUnblockable && !isNumbTarget) {
            amount = Math.max(0, amount - 1);
            addLog(trText(`🫥 ${target.cardName} 虚无之衣减伤1点（当前伤害${amount}）`, `🫥 ${target.cardName} Cloak of Void damage reduction 1 (current damage ${amount} )`));
            if (amount === 0) { await negateHit(); return; }
        }

        // 绝对免疫：免疫所有伤害和秒杀
        if (target.absoluteImmunityTurns > 0) {
            applyFeizheClashMana(source);  // v18.40：攻击已发生，伤害被绝对免疫也加费
            addLog(trText(`${target.cardName} 处于绝对免疫，${source && source.cardName ? source.cardName + ' 的伤害' : '此次伤害'}被完全免疫！`, `${target.cardName} is in absolute immunity state, completely immune this time damage!`));
            showToast(trText(`🔒 ${target.cardName} 绝对免疫`, `🔒 ${target.cardName} absolute immunity`));
            return;
        }
        if (target.invincibleTurns > 0 && !isNumbTarget) {
            applyFeizheClashMana(source);  // v18.40：无敌仍算攻击已发生（伤害照算但免死）
            target.life -= amount;
            // v16.48：无敌延迟死亡分支原本在最终统一记账之前 return，导致总伤害/单位伤害都漏记
            trackUnitDamage(source, amount);
            trackTotalDamage(source, amount);
            showFloatText(target.row, target.col, (isUnblockable ? '🔪' : '') + '-' + amount, 'damage');  // 真伤用🔪区别于物伤⚔️/法伤🔮
            flashCellHit(target.row, target.col);
            if (source) {
                flashCellAttack(source.row, source.col);
                if (source.row !== target.row || source.col !== target.col) {
                    showAttackBeam(source.row, source.col, target.row, target.col);
                }
            }
            if (target.life <= 0) {
                target.life = 1;
                target.pendingDeath = true;
                addLog(trText(`${target.cardName} 处于无敌状态，受到致命伤害但暂不死亡，无敌结束后将死亡！`, `${target.cardName} is in invincible state, takes lethal damage but temporarily not died, invincible will died!`));
            } else {
                addLog(trText(`${target.cardName} 处于无敌状态，受到 ${amount} 伤害但不会死亡，当前生命 ${target.life}`, `${target.cardName} is in invincible state, takes ${amount} damage but no will died, current HP ${target.life}`));
            }
            return;
        }
        // 追刃：护盾结算前记录被攻击单位——即使伤害被护盾完全抵挡（amount→0 提前 return），
        // 攻击也已发生，追刃应能对最终受击单位追加伤害
        if (source && target && !gameState.attackedEnemyIds.includes(target.id)) {
            gameState.attackedEnemyIds.push(target.id);
        }
        // 纱琳定身增伤：加入伤害总量后再结算护盾（护盾吸收含增伤，护盾恰好挡满基础伤害时增伤仍生效）
        // 注意：此处替伤尚未发生，目标就是 target（actualTarget 在第 773 行才声明，不可提前引用）
        if (target.shaLinBindTurn > 0) {
            amount += 1;
            addLog(trText(`🪞 ${target.cardName} 被纱琳定身，受到的伤害+1`, `🪞 ${target.cardName} rooted by Shalin, takes of damage +1`));
        }
        // ── 反击兵蓄势护盾：优先吸收，每吸收1点 → counterBonus+1 ──
        if ((target.braceShield || 0) > 0 && !isUnblockable && !isNumbTarget) {
            const absorbed = Math.min(target.braceShield, amount);
            target.braceShield -= absorbed;
            amount -= absorbed;
            target.counterBonus = (target.counterBonus || 0) + absorbed;
            addLog(trText(`🛡️ ${target.cardName} 的蓄势护盾吸收 ${absorbed} 点伤害，反击增伤 +${absorbed}（当前${target.counterBonus}）`, `🛡️ ${target.cardName} of Brace Shield absorbs ${absorbed} damage, counter bonus damage + ${absorbed} (current ${target.counterBonus} )`));
            statAdd(target.side, 'shieldAbsorbed', absorbed);
            if (amount <= 0) {
                showFloatText(target.row, target.col, '蓄势护盾', 'shield');
                await negateHit();
                return;
            }
        }
        // 护盾值抵消伤害（优先消耗外来护盾，再消耗自带护盾；真伤无视护盾）
        if ((target.shieldValue || 0) > 0 && !isUnblockable && !isNumbTarget) {
            const absorb = absorbUnitShield(target, amount);
            amount = absorb.remaining;
            // v18.57：原来「外来护盾抵消」「自带护盾抵消」「护盾共抵消」最多三行描述同一次吸收；
            // 合并为一行，并补上攻击来源，完全吸满时也能从战报看出是谁打的。
            const totalAbsorb = absorb.absorbedExternal + absorb.absorbedNative;
            if (totalAbsorb > 0) {
                const shieldSrcSide = (source && (source.side === 0 || source.side === 1)) ? (source.side === 0 ? '蓝方 ' : '红方 ') : '';
                const shieldSrcName = (source && source.cardName) ? shieldSrcSide + source.cardName : '';
                const shieldParts = [];
                if (absorb.absorbedExternal > 0) shieldParts.push(`外来 ${absorb.absorbedExternal}`);
                if (absorb.absorbedNative > 0) shieldParts.push(`自带 ${absorb.absorbedNative}`);
                addLog(trText(`🛡️ ${shieldSrcName ? shieldSrcName + ' 的攻击' : '此次伤害'}被 ${target.cardName} 的护盾抵消 ${totalAbsorb} 点（${shieldParts.join('、')}，剩余 ${target.shieldValue}）`,
                    `🛡️ ${target.cardName}'s shields negated ${totalAbsorb} damage (${shieldParts.join(', ')}, left ${target.shieldValue})`));
            }
            statAdd(target.side, 'shieldAbsorbed', totalAbsorb);
            // 枷锁猎手自带护盾破碎时，触发绝对免疫，忽略多余伤害
            if (absorb.nativeBroken && target.cardName === "枷锁猎手") {
                triggerChainedHunterImmunity(target);
                addLog(trText(`${target.cardName} 自带护盾破碎！触发绝对免疫，移速+1，攻速+1！多余伤害忽略！`, `${target.cardName}'s innate shield shattered! Absolute immunity triggered, Speed +1, Attack Count +1! Excess damage ignored!`));
                showToast(trText(`🔓 ${target.cardName} 护盾破碎，绝对免疫！`, `🔓 ${target.cardName} shield breaks, absolute immunity!`));
                return;
            }
            if (amount <= 0) { await negateHit(); return; }
        }
        // ── 装备：暗影纱法术护盾（真伤无视护盾） ──
        if (effectiveDmgType === '🔮' && (target.magicShieldValue || 0) > 0 && !isUnblockable && !isNumbTarget) {
            if (target.magicShieldValue >= amount) {
                target.magicShieldValue -= amount;
                addLog(trText(`🧥 ${target.cardName} 的暗影纱抵消了 ${amount} 点法术伤害`, `🧥 ${target.cardName} of Shadow Veil negates ${amount} point magic damage`));
                showFloatText(target.row, target.col, '法术护盾', 'shield');
                statAdd(target.side, 'shieldAbsorbed', amount);
                await negateHit();
                return;
            } else {
                amount -= target.magicShieldValue;
                addLog(trText(`🧥 ${target.cardName} 的暗影纱抵消了 ${target.magicShieldValue} 点法术伤害`, `🧥 ${target.cardName} of Shadow Veil negates ${target.magicShieldValue} point magic damage`));
                statAdd(target.side, 'shieldAbsorbed', target.magicShieldValue);
                target.magicShieldValue = 0;
            }
        }
        if (!effectiveUnblockable) {
            const shielded = !isNumbTarget ? await tryUseShieldToAbsorb(target, amount) : false;
            if (shielded) { await negateHit(); return; }
        }
        let actualTarget = target;
        // 攻击命中标志（v18.35）：以「目标防御/减伤前是否有伤害」为准——血舞等把 amount 归零时，命中类副作用
        // （凝血禁疗/断脊/甘泉/霜痕/追刃/贡献统计）仍应触发；本来就是 0 伤害的攻击不触发。
        let hitLanded = attackHasDamage;
        // 替伤段已在前面统一处理（v12.8）：此处不再重复血舞/替伤/旗手判定
        if (effectiveDmgType === "🔮") {
            // 魔女自身法伤-3
            if (!isNumbTarget && actualTarget.cardName === "魔女") { amount = Math.max(0, amount - 3); addLog(trText(`🔮 魔女自身法伤-3`, `🔮 Witch itself magic damage -3`)); }
            // 魔女庇护：周围友方本回合受法伤-witchProtectReduce
            if (!isNumbTarget && actualTarget.witchProtectReduce > 0) { amount = Math.max(0, amount - actualTarget.witchProtectReduce); addLog(trText(`🔮 魔女庇护：${actualTarget.cardName} 受法伤-${actualTarget.witchProtectReduce}`, `🔮 Witch shelter: ${actualTarget.cardName} takes magic damage - ${actualTarget.witchProtectReduce}`)); }
            // 法伤减免后伤害为0则提前返回（只有确实存在法伤减免并生效时才提示，避免伤害本来就是 0 时误导）
            if (amount <= 0) {
                if (actualTarget.cardName === "魔女" || (actualTarget.witchProtectReduce || 0) > 0) {
                    addLog(trText(`${actualTarget.cardName} 的法术减伤使伤害完全抵消！`, `${actualTarget.cardName} of magic damage reduction fully negates the damage!`));
                }
                await negateHit();
                return;
            }
        }
        // 旗手庇护：免疫物伤（真伤/不可格挡伤害无视——与护盾/减伤一致，戟兵真伤不被吞）
        if (!isNumbTarget && !effectiveUnblockable && actualTarget.flagBearerProtectTurn > 0 && effectiveDmgType === "⚔️") {
            applyFeizheClashMana(source);  // v18.40：攻击已发生，伤害被免疫也加费
            addLog(trText(`🚩 旗手庇护：${actualTarget.cardName} 免疫物伤！`, `🚩 Banner Bearer shelter: ${actualTarget.cardName} immune physical damage!`));
            return;
        }
        // 麻木者被动：每次受伤只减1点生命（需在致命判定前处理）
        if (actualTarget.cardName === "麻木者" && amount > 1) {
            addLog(trText(`${actualTarget.cardName} 承受伤害，但被动使其只减少1点生命`, `${actualTarget.cardName} takes damage, but its passive reduces the loss to only 1 HP`));
            amount = 1;
        }
        // ── 装备：护身符（受到致命伤害时免疫并进入绝对免疫） ──
        if (actualTarget.equipmentId === 'amulet' && !actualTarget.amuletUsed && actualTarget.life - amount <= 0) {
            actualTarget.amuletUsed = true;
            const currentTurn = gameState.turn;
            actualTarget.absoluteImmunityTurns = (currentTurn === actualTarget.side) ? 3 : 2;
            actualTarget.pendingDeath = false;  // 修复：护身符免疫致命伤后清除先前无敌/秒杀路径遗留的待死亡标记，避免无敌结束后误判死亡
            addLog(trText(`🔮 ${actualTarget.cardName} 的护身符触发，免疫致命伤害并进入绝对免疫状态！`, `🔮 ${actualTarget.cardName} of Amulet triggers, immune lethal damage and enters absolute immunity state!`));
            showToast(trText(`🔮 ${actualTarget.cardName} 护身符激活！`, `🔮 ${actualTarget.cardName} Amulet activated!`));
            showFloatText(actualTarget.row, actualTarget.col, '护身符', 'shield');
            flashCellHit(actualTarget.row, actualTarget.col);
            if (source) {
                flashCellAttack(source.row, source.col);
                if (source.row !== actualTarget.row || source.col !== actualTarget.col) {
                    showAttackBeam(source.row, source.col, actualTarget.row, actualTarget.col);
                }
            }
            return;
        }
        // 绫罗：敌方回合受致命伤时免疫并自动回绫罗（真伤/必中等不可阻挡伤害不触发）
        if (actualTarget.cardName === "绫罗" && actualTarget.riluoPlaced && !effectiveUnblockable && actualTarget.life - amount <= 0 && gameState.turn !== actualTarget.side) {
            if (!canRiluoReturn(actualTarget)) {
                addLog(trText(`🧵 ${actualTarget.cardName} 无法回绫罗，绫罗护体失效`, `🧵 ${actualTarget.cardName} cannot recall Ling Luo, Ling Luo protection fails`));
            } else {
                actualTarget.row = actualTarget.riluoRow;
                actualTarget.col = actualTarget.riluoCol;
                actualTarget.riluoPlaced = false;
                actualTarget.riluoRow = -1;
                actualTarget.riluoCol = -1;
                applyShaLinCellBinding(actualTarget);
                addLog(trText(`🧵 ${actualTarget.cardName} 受致命伤，绫罗护体，自动回到绫罗处`, `🧵 ${actualTarget.cardName} takes lethal damage, Ling Luo protection, automatically back to Ling Luo`));
                showToast(trText(`🧵 绫罗护体！`, `🧵 Ling Luo protection!`));
                showFloatText(actualTarget.row, actualTarget.col, '绫罗护体', 'shield');
                flashCellHit(actualTarget.row, actualTarget.col);
                if (source) {
                    flashCellAttack(source.row, source.col);
                    if (source.row !== actualTarget.row || source.col !== actualTarget.col) {
                        showAttackBeam(source.row, source.col, actualTarget.row, actualTarget.col);
                    }
                }
                return;
            }
        }
        // 号角恢复记录（使用最终伤害金额，护身符/绫罗已免伤的不再记录）
        if (actualTarget.hornRecoveryTurns > 0) {
            actualTarget.hornPendingHeal = (actualTarget.hornPendingHeal || 0) + amount;
            addLog(trText(`${actualTarget.cardName} 号角庇护记录 ${amount} 点伤害，下个友方回合将恢复一半`, `${actualTarget.cardName} Horn's shelter records ${amount} damage, will recover next ally turn half`));
        }
        // 凝血之刃：攻击后目标永久禁疗（命中即禁疗，与最终伤害是否被血舞等抵消无关）
        applyCoagulationHit(source, sourceEqId, actualTarget, hitLanded);
        // 甘泉：敌方回合受伤标记（用于下个我方回合判断是否回血；命中即标记）
        markSweetSpringHit(actualTarget, hitLanded);
        // 同化者：伤害打到共享生命池；普通单位：扣个体生命
        // v18.57：实际扣血行补齐「谁打的 / 什么伤害 / 剩余多少」，原来只有受害者名字与数字，
        // 单看战报无法还原是谁的普攻/技能命中；双方同名单位（如两边的剑客）也能靠阵营区分。
        // 同化者改记共享生命；0 伤害不再写「受到 0 伤害」（减伤/免疫的原因行已单独记录）。
        const dmgTypeIcon = isUnblockable ? '🔪' : (effectiveDmgType === '🔮' ? '🔮' : '⚔️');
        const dmgTypeName = isUnblockable ? '真伤' : (effectiveDmgType === '🔮' ? '法伤' : '物伤');
        const dmgSideLabel = (s) => (s === 0 ? '蓝方' : (s === 1 ? '红方' : ''));
        const dmgSrcSide = dmgSideLabel(source && source.side);
        const dmgSrcName = (source && source.cardName) ? (dmgSrcSide ? dmgSrcSide + ' ' + source.cardName : source.cardName) : '';
        const dmgTargetName = dmgSideLabel(actualTarget.side)
            ? dmgSideLabel(actualTarget.side) + ' ' + actualTarget.cardName
            : actualTarget.cardName;
        if (actualTarget.isAssimilator) {
            gameState.assimilatorHp[actualTarget.side] = Math.max(0, gameState.assimilatorHp[actualTarget.side] - amount);
            syncAssimilators(actualTarget.side);
            if (amount > 0) {
                const shareText = `${dmgTypeIcon} ` + (dmgSrcName
                    ? `${dmgSrcName} 对 ${dmgTargetName} 造成 ${amount} 点${dmgTypeName}（共享❤️${Math.max(0, gameState.assimilatorHp[actualTarget.side])}）`
                    : `${dmgTargetName} 受到 ${amount} 点${dmgTypeName}（共享❤️${Math.max(0, gameState.assimilatorHp[actualTarget.side])}）`);
                addLog(trText(shareText, shareText));
            }
        } else {
        actualTarget.life -= amount;
            if (typeof expTrackDamageTaken === 'function') expTrackDamageTaken(actualTarget.side, amount);  // v19.6 承伤成就记账
            if (amount > 0) {
                const hitText = `${dmgTypeIcon} ` + (dmgSrcName
                    ? `${dmgSrcName} 对 ${dmgTargetName} 造成 ${amount} 点${dmgTypeName}（剩余❤️${Math.max(0, actualTarget.life)}）`
                    : `${dmgTargetName} 受到 ${amount} 点${dmgTypeName}（剩余❤️${Math.max(0, actualTarget.life)}）`);
                addLog(trText(hitText, hitText));
            }
        }
        // 涅墨西斯·宿命反噬：首次受到伤害（本段存活期未触发）→ 对造成伤害者所在格所有敌方（含其自己）造成2法伤；伤害结算后触发（被打死也触发）
        if (actualTarget.cardName === "涅墨西斯" && !actualTarget.nemesisRetaliated && amount > 0 && source) {
            actualTarget.nemesisRetaliated = true;
            const retaliateTargets = gameState.units.filter(u => u.side !== actualTarget.side && u.life > 0 && u.row === source.row && u.col === source.col);
            if (retaliateTargets.length) {
                addLog(trText(`⚡ ${actualTarget.cardName} 宿命反噬：对 ${ROW_NAMES[source.row]}${COLS[source.col]} 内 ${retaliateTargets.length} 个敌方造成 2 法伤`, `Nemesis retaliation deals 2 magic damage`));
                for (const rt of retaliateTargets) {
                    // 宿命反噬是反弹被动，不属于「攻击」交互；不写入 attacked 助攻事件
                    await applyDamageWithSource(rt, 2, actualTarget, false, '🔮', { skipAssistAttack: true });
                }
            }
        }
        // 战斗反馈：浮动伤害数字 + 受击闪白 + 攻击路径
        if (amount > 0) {
            showFloatText(actualTarget.row, actualTarget.col, (isUnblockable ? '🔪' : '') + '-' + amount, 'damage');  // 真伤用🔪区别于物伤⚔️/法伤🔮
            flashCellHit(actualTarget.row, actualTarget.col);
            if (source) {
                flashCellAttack(source.row, source.col);
                if (source.row !== actualTarget.row || source.col !== actualTarget.col) {
                    showAttackBeam(source.row, source.col, actualTarget.row, actualTarget.col);
                }
            }
        }
        // 国王受伤追踪
        if (amount > 0 && actualTarget.cardName === "国王") {
            gameState.kingDamagedCount[actualTarget.side] = true;
        }
        // 伤害贡献 + 追刃记录（统一实现，命中即记；护盾/减伤把伤害抵消为 0 也按 0 计入）
        recordHitContribution(source, actualTarget, amount, hitLanded);
        // 断脊：普攻对目标额外造成其生命上限25%的物伤（向上取整；命中即触发，与主伤害是否被抵消无关）
        await applyBrokenSpineHit(source, sourceUnit, sourceEqId, actualTarget, hitLanded);
        // ── 装备：血魔指环（造成伤害后回血，禁疗/麻木者则无效；命中即结算，抵消后吸血按实际伤害 0） ──
        if (sourceEqId === 'bloodRing' && hitLanded && sourceUnit && sourceUnit.life > 0 && !sourceUnit.noHeal && sourceUnit.cardName !== "麻木者") {
            const heal = Math.round(amount / 2);
            if (heal > 0) {
                if (sourceUnit.isAssimilator) {
                    // 同化者：吸血回复加到共享生命池
                    gameState.assimilatorHp[sourceUnit.side] = Math.min(gameState.assimilatorHp[sourceUnit.side] + heal, gameState.assimilatorMaxHp[sourceUnit.side]);
                    syncAssimilators(sourceUnit.side);
                    addLog(trText(`💍 血魔指环：同化者共享生命回复 ${heal} 点`, `💍 Blood Demon Ring: Assimilator shared HP recovers ${heal} point`));
                } else {
                    const sourceMaxLife = sourceUnit.maxLife || (CARD_LIBRARY.find(c => c.name === sourceUnit.cardName)?.life || sourceUnit.life);
                    sourceUnit.life = Math.min(sourceUnit.life + heal, sourceMaxLife);
                    addLog(trText(`💍 血魔指环：${sourceUnit.cardName} 回复 ${heal} 点生命`, `💍 Blood Demon Ring: ${sourceUnit.cardName} recovers ${heal} HP`));
                }
                showFloatText(sourceUnit.row, sourceUnit.col, '+' + heal, 'heal');
            }
        }
        if (actualTarget.life <= 0) {
            // 防重入：同一伤害链中雷刃/断脊等递归伤害会二次进入本块（目标已死），击杀奖励只结算一次
            if (actualTarget._killRewardDone) { if (source) lastDamageDealer = null; return; }
            actualTarget._killRewardDone = true;
            // 设置击杀归属（用于removeUnit中的unitKills追踪）
            if (source) lastDamageDealer = { name: source.cardName, side: source.side, id: source.id };
            // v19.1：本次攻击前预判为斩杀线、且击杀者就是该攻击者 → 标记兑现斩杀仪式。
            // removeUnit 会读取并立即清掉该标记；被复活甲等拦截时不会二次触发。
            if (actualTarget._executePending && source
                && String(actualTarget._executePending.attackerId) === String(source.id)) {
                actualTarget._executePendingHit = true;
            }
            if (actualTarget.isAssimilator) {
                // 同化者共享池归零：全部同化者死亡
                await killAllAssimilators(actualTarget.side);
            } else {
                await removeUnit(actualTarget.id, actualTarget.row, actualTarget.col, actualTarget.side);
            }
            // ── 装备：复活甲后检查（单位未被移除则跳过击杀奖励） ──
            const revivedUnit = gameState.units.find(u => u.id === actualTarget.id);
            if (revivedUnit && revivedUnit.pendingRevive) {
                lastDamageDealer = null;
                // v17.74：击杀被复活甲拦截（敌方进入待复活）仍算「造成击杀」——
                // 游击兵的技能刷新不能被击杀奖励的提前 return 一起吞掉（赏金/连杀仍不结算）。
                refreshGuerrillaKillSkill(source);
                refreshYanSunKillBonus(source);  // v18.97：燕隼击杀奖励同样不被复活甲拦截吞掉
                return;
            }
            // 击杀奖励统一结算（暴食者/血舞/连杀/悬赏；秒杀路径也调用本函数，保证连杀与悬赏计数一致）
            await resolveKillRewards(source, actualTarget);
            // ── 赫尔墨斯被动：本回合被标记敌方死亡（任意方式）→ 攻击次数与移动次数恢复为1（每回合上限2次）──
            if (actualTarget.hermesMarkedBy) {
                const hermesUnit = gameState.units.find(u => u.id === actualTarget.hermesMarkedBy && u.cardName === "赫尔墨斯" && u.life > 0);
                if (hermesUnit && (hermesUnit.hermesRefreshCount || 0) < 2) {
                    hermesUnit.hermesRefreshCount = (hermesUnit.hermesRefreshCount || 0) + 1;
                    hermesUnit.attacksLeftThisTurn = 1 + (hermesUnit.extraAttacks || 0);  // 恢复为1（初始攻击次数，不叠加）
                    hermesUnit.movesLeftThisTurn = 1;  // 恢复为1（初始移动次数）
                    hermesUnit.moved = false;  // 移动次数刷新后可再次移动
                    addLog(trText(`🪽 ${hermesUnit.cardName} 被标记目标死亡，攻击次数与移动次数恢复为1（本回合刷新 ${hermesUnit.hermesRefreshCount}/2）`, `🪽 ${hermesUnit.cardName} marked target died, attack & move restored to 1 (refresh ${hermesUnit.hermesRefreshCount}/2 this turn)`));
                    showToast(trText(`🪽 ${hermesUnit.cardName} 次数恢复！`, `🪽 ${hermesUnit.cardName} restored!`));
                }
            }
            // ── 游击兵被动：造成击杀（普攻或技能）刷新本回合技能次数 ──
            refreshGuerrillaKillSkill(source);
            // ── 燕隼被动：造成击杀 → 本回合攻击次数 +1（每回合上限 2 次，不加盾）──
            refreshYanSunKillBonus(source);
        }
        // v19.5：目标在本次伤害中存活（被护盾/替伤/减伤救下）→ 清掉斩杀预判，兑现「被救下不触发仪式」，
        // 并防止遗留预判被后续技能击杀误用。只清展示用临时字段，不改伤害/击杀/战报/协议。
        if (actualTarget && actualTarget.life > 0) { actualTarget._executePending = null; actualTarget._executePendingHit = false; }
        // ── 装备：霜痕（攻击/技能命中后冰冻，AOE 只冰冻首个命中目标） ──
        tryIceGripFreeze(sourceUnit, sourceEqId, actualTarget, hitLanded, frostChain);
        // 费者被动：攻击一次加1费
        applyFeizheClashMana(source);
    }

    async function applyDamage(target, amount, dmgType = null) { return await applyDamageWithSource(target, amount, null, false, dmgType); }
    async function applyUnblockableDamage(target, amount, dmgType = null) { return await applyDamageWithSource(target, amount, null, true, dmgType); }

    // 镜中人普通攻击：自身格+上下左右4格AOE（可空放），镜像对称再打一次
    async function performMirrorPersonAttack(unit, targetRow, targetCol) {
        if (unit.stun > 0) { showToast(trText(`${unit.cardName} 眩晕无法攻击`, `${unit.cardName} stun cannot attack`)); return false; }
        if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`${unit.cardName} 已经攻击过`, `${unit.cardName} has already attacked`)); return false; }
        // 攻击范围：所在格 或 上下左右相邻一格（曼哈顿距离 ≤ 1，任选一格）；不考虑嘲讽/显眼包优先级
        const adist = Math.abs(targetRow - unit.row) + Math.abs(targetCol - unit.col);
        if (adist > 1) {
            showToast(trText(`只能攻击自身格或上下左右相邻一格`, `can only attack its own cell or an orthogonally adjacent cell`));
            return false;
        }
        // v18.42：镜中人本体站在敌方城池前、点击敌方本体格时，应按普通「攻击本体」结算。
        // 原实现只结算格子内单位（本体/镜像各命中 X 人），敌方本体不是单位 → 永远 0 伤害。
        const enemyBaseRow = unit.side === SIDE_PLAYER0 ? 0 : 4;
        if (targetRow === enemyBaseRow && targetCol === unit.col
            && (typeof canAttackBase !== 'function' || canAttackBase(unit))) {
            return await attackBase(unit);
        }
        // 四眼仔行动干扰：镜像攻击也是攻击；范围有效后才消耗并无效化
        if (consumeNerdJamPending(unit, "攻击")) return false;
        // 苍鹰之羽：每回合第一次普通攻击必中
        unit._guaranteedAttack = false;
        if (unit.equipmentId === 'eagleFeather' && !unit.eagleFeatherFirstAttackUsed) {
            unit._guaranteedAttack = true;
            unit.eagleFeatherFirstAttackUsed = true;
        }
        let dmg = unit.dmgValue;
        const bonusType = unit.dmgType === "⚔️" ? 'physical' : 'magic';
        if (unit.tempAttackBonus > 0 && canApplyTempAttackBonus(unit)) dmg += unit.tempAttackBonus;
        if (unit.nextAttackBonus > 0 && canApplyBonus(unit, bonusType)) { dmg += unit.nextAttackBonus; unit.nextAttackBonus = 0; }
        if (unit.nextAttackDouble && canApplyBonus(unit, bonusType)) { dmg = dmg * 2; unit.nextAttackDouble = false; }
        // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段（与通用普攻同序）
        dmg = applyBasicAttackFixedBonuses(unit, dmg, bonusType, true);
        // 本体攻击：选中格内的所有敌人（单格AOE；谄媚生效：被谄媚的攻击者不能打带邪吻的友方）
        const targets = getUnitsAt(targetRow, targetCol).filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror && !isFlatterBlocked(unit, u));
        for (let t of targets) {
            await applyDamageWithSource(t, dmg, unit);
            if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
        }
        // 镜像攻击：选中格的对称格内的所有敌人（复制同一份最终伤害，用 derived 结算避免重复叠攻击侧加成）
        // 镜像的一切影响（伤害标签 / 人头 / 连杀）归属镜中人本体：source 始终传本体的 unit，绝不传 mirror
        const mirror = getMirrorOf(unit);
        if (mirror) {
            const mr = 4 - targetRow, mc = targetCol;
            const mTargets = getUnitsAt(mr, mc).filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror && !isFlatterBlocked(unit, u));
            for (let t of mTargets) {
                await applyDamageWithSource(t, dmg, unit, false, null, { derived: true });  // 复制同一份最终伤害，不再叠攻击侧加成
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            addLog(trText(`${unit.cardName} 本体命中${targets.length}人，镜像命中${mTargets.length}人`, `${unit.cardName} base hits ${targets.length} , mirror hits ${mTargets.length}`));
        } else {
            addLog(trText(`${unit.cardName} 攻击命中${targets.length}个敌人`, `${unit.cardName} attack hits ${targets.length} enemy`));
        }
        unit.attacksLeftThisTurn--;
        renderUI();
        return true;
    }

    // 镜中人换位：与镜像互换，路径敌人受1物伤，本体+1血
    async function performMirrorSwap(unit) {
        // 换位属于卡面「技能」的一部分：与生成镜像共享技能封锁（水瓶座封锁/眩晕/沉默/致盲）
        if (typeof checkSkillLock === 'function' && !checkSkillLock(unit)) return false;
        const mirror = getMirrorOf(unit);
        if (!mirror) { showToast(trText(`没有镜像`, `no mirror`)); return false; }
        if (unit.mirrorSwappedThisTurn) { showToast(trText(`本回合已换位`, `this turn swap positions`)); return false; }
        // 四眼仔行动干扰：换位属于主动操作，条件有效后才消耗并无效化
        if (consumeNerdJamPending(unit, "换位")) return false;
        const oldSelfRow = unit.row, oldSelfCol = unit.col;
        const oldMirrorRow = mirror.row, oldMirrorCol = mirror.col;
        const minRow = Math.min(oldSelfRow, oldMirrorRow);
        const maxRow = Math.max(oldSelfRow, oldMirrorRow);
        const pathTargets = gameState.units.filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror && u.col === oldSelfCol && u.row >= minRow && u.row <= maxRow);
        for (let t of pathTargets) {
            const source = { cardName: unit.cardName, side: unit.side, dmgType: "⚔️", id: unit.id, life: unit.life, fromSkill: true };
            await applyDamageWithSource(t, 1, source, false, "⚔️");
        }
        let newSelfRow = oldMirrorRow;
        const enemyCastleRow = unit.side === SIDE_PLAYER0 ? 0 : 4;
        if (newSelfRow === enemyCastleRow) {
            newSelfRow = unit.side === SIDE_PLAYER0 ? 1 : 3;
        }
        unit.row = newSelfRow;
        unit.col = oldMirrorCol;
        mirror.row = 4 - newSelfRow;  // 换位后立刻重新按中线对称
        mirror.col = oldSelfCol;
        const maxLife = unit.maxLife || (CARD_LIBRARY.find(c => c.name === unit.cardName)?.life || unit.life);
        if (unit.life < maxLife && !unit.noHeal) {
            unit.life = Math.min(unit.life + 1, maxLife);
            addLog(trText(`❤️ ${unit.cardName} 换位回复1点生命（当前${unit.life}）`, `❤️ ${unit.cardName} swap positions recovers 1 HP (current ${unit.life} )`));
        } else if (unit.life < maxLife && unit.noHeal) {
            addLog(trText(`🩸 ${unit.cardName} 处于禁疗状态，换位无法回血`, `🩸 ${unit.cardName} is in heal block state, swap positions cannot heal`));
        }
        unit.mirrorSwappedThisTurn = true;
        applyShaLinCellBinding(unit);
        addLog(trText(`🪞 ${unit.cardName} 与镜像互换位置`, `🪞 ${unit.cardName} with mirror swap position`));
        showToast(trText(`🪞 换位！`, `🪞 swap positions!`));
        // 被驮绑定死死同步：镜中人本体若被驮（或被驮友方在路径上换位），飞马座必须跟到同格
        if (typeof syncCarriedBindings === 'function') syncCarriedBindings();
        recheckAllWeaponSmithBuffs();
        renderUI();
        return true;
    }

    // ========== 燕隼（v18.97）：重合 / 自由移动 / 曼哈顿≤2 位移横扫 / 击杀续攻加盾 ==========
    // 位移辅助：把燕隼移到 destRow/destCol（普攻位移，不消耗移动次数，与掠影位移攻击同口径）。
    // 被定身（纱琳）→ 不位移但仍按目标格结算攻击；落点友方已满 → 拒绝（不消耗攻击次数）；
    // 进入雷格 / 白羊座重合 / 纱琳定身格按正常移动口径触发；燕隼在位移中死亡则返回 false（攻击不结算）。
    async function yanSunDisplace(attacker, destRow, destCol) {
        if (attacker.row === destRow && attacker.col === destCol) return true;  // 已在落点（含同格攻击）
        if (attacker.shaLinBindTurn > 0) {
            addLog(trText(`🦅 ${attacker.cardName} 被定身，无法位移，但仍按目标格结算攻击`, `🦅 ${attacker.cardName} rooted, cannot displace, but attack still resolves at target cell`));
            return true;
        }
        if (!canAddUnit(destRow, destCol, attacker.side, attacker)) {
            showToast(trText(`目标格我方已满，无法位移`, `target tile is full, cannot displace`));
            return false;
        }
        attacker.row = destRow;
        attacker.col = destCol;
        if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(attacker);  // 被驮友方位移→飞马座跟随
        if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(attacker);  // 飞马座位移→被驮友方跟随
        addLog(trText(`🦅 ${attacker.cardName} 位移至 ${ROW_NAMES[destRow]}${COLS[destCol]}`, `🦅 ${attacker.cardName} displace to ${ROW_NAMES[destRow]} ${COLS[destCol]}`));
        await triggerMinesAt(destRow, destCol, attacker);  // 位移进入雷格触发地雷
        await triggerAriesTrample(destRow, destCol);  // 位移重合白羊座触发踩踏
        applyShaLinCellBinding(attacker);  // 踏入纱琳定身格按剩余时长定身
        if (typeof recheckAllWeaponSmithBuffs === 'function') recheckAllWeaponSmithBuffs();
        if (!gameState.units.some(u => u.id === attacker.id) || attacker.life <= 0) return false;  // 位移中被雷/踩踏消灭
        return true;
    }

    // 燕隼普攻（单位目标）：锁定曼哈顿≤2内任一敌方单位（无视就近），位移至其所在格
    //（目标在敌方城池行→位移至对应城池列的城下），对目标格内所有敌方造成 2 物伤。
    async function performYanSunAttack(attacker, targetUnit) {
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
        if (!targetUnit) return false;
        const actualTarget = enforceAttackTarget(attacker, targetUnit);  // 嘲讽：曼哈顿≤2内显眼包强制目标
        if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
        const targetRow = actualTarget.row, targetCol = actualTarget.col;
        if (Math.abs(targetRow - attacker.row) + Math.abs(targetCol - attacker.col) > 2) {
            showToast(trText(`只能攻击曼哈顿距离 ≤2 内的目标`, `can only attack within Manhattan distance 2`)); return false;
        }
        // 目标在敌方城池行 → 位移至对应城池列的城下；否则位移至目标格（伤害始终落在目标格）
        const ysEnemyCastleRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
        const ysEnemyFrontRow = attacker.side === SIDE_PLAYER0 ? 1 : 3;
        const destRow = targetRow === ysEnemyCastleRow ? ysEnemyFrontRow : targetRow;
        // AOE 目标格 = 被锁定单位所在格（被定身未位移时仍按目标格结算，与掠影同口径）
        const ysTargets = getUnitsAt(targetRow, targetCol).filter(u => u.side !== attacker.side && u.life > 0 && !u.isMirror && !u.pendingRevive && !isFlatterBlocked(attacker, u));
        if (ysTargets.length === 0) { showToast(trText(`目标格没有敌方单位`, `target tile no enemy unit`)); return false; }
        if (!(await yanSunDisplace(attacker, destRow, targetCol))) return false;  // 位移（不消耗移动次数）；位移中死亡则不结算
        // 增伤与通用普攻同序：鼓舞 → 祭献+1 → 酒类翻倍 → 爱妃光环/反击/炽炎（按造成伤害的位置=目标格判定光环）
        const ysBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
        let ysDmg = attacker.dmgValue;
        if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) ysDmg += attacker.tempAttackBonus;
        if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, ysBonusType)) { ysDmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
        if (attacker.nextAttackDouble && canApplyBonus(attacker, ysBonusType)) { ysDmg = ysDmg * 2; attacker.nextAttackDouble = false; }
        ysDmg = applyBasicAttackFixedBonuses(attacker, ysDmg, ysBonusType, true, { row: targetRow, col: targetCol });
        attacker.attacksLeftThisTurn--;  // 先消耗再进入伤害链：击杀刷新出的次数不被二次扣减（v16.90 同口径）
        for (const t of ysTargets) {
            if (!gameState.units.some(u => u.id === t.id) || t.life <= 0) continue;  // 位移触发雷/踩踏可能已改变目标格
            await applyDamageWithSource(t, ysDmg, attacker);
            if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
        }
        const ysShown = takeAttackDamageAcc();
        addLog(trText(`🦅 ${attacker.cardName} 位移横扫命中 ${ysTargets.length} 个敌人，总伤害 ${ysShown}`, `🦅 ${attacker.cardName} displacement sweep hits ${ysTargets.length} enemies, total damage ${ysShown}`));
        renderUI();
        return true;
    }

    // 燕隼攻击本体：锁定曼哈顿≤2内、无守军的敌方城池格，位移至对应城池列的城下，对本体造成伤害。
    // 无视同格/路径阻挡（无视就近原则）；城池格有守军时点单位走 performYanSunAttack（横扫守军），不在此结算本体。
    async function performYanSunBaseAttack(attacker, targetCol) {
        if (!attacker || attacker.cardName !== "燕隼") return false;
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击本体`, `${attacker.cardName} stun cannot attack base`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`已经攻击过`, `has already attacked`)); return false; }
        if (!hasAttackAbility(attacker)) { showToast(trText(`${attacker.cardName} 无攻击能力`, `${attacker.cardName} cannot attack`)); return false; }
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('attack')) { tutorialBlock('攻击基地'); return false; }
        if (typeof tutorialValidateAttack === 'function') { const tc = tutorialValidateAttack(attacker, null); if (!tc.ok) { showToast(trText(tc.reason, tc.reasonEn || tc.reason)); return false; } }
        const ysEnemyBaseRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
        const ysEnemyFrontRow = attacker.side === SIDE_PLAYER0 ? 1 : 3;
        // 本体仅能在敌方城下攻击，且只选中该城下对应（同列）的城池格；不能从中线/己方半场、也不能打邻列城池格。
        if (attacker.row !== ysEnemyFrontRow) {
            showToast(trText(`只能在敌方城下攻击本体`, `can only attack the base from the enemy gate row`)); return false;
        }
        if (targetCol !== attacker.col) {
            showToast(trText(`只能攻击该城下对应的城池格（同列）`, `can only attack the castle tile in the same column as this gate`)); return false;
        }
        const ysDefender = gameState.units.some(u => u.row === ysEnemyBaseRow && u.col === targetCol && u.side !== attacker.side && u.life > 0 && !u.pendingRevive && !u.isMirror && !isPisces(u));
        if (ysDefender) { showToast(trText(`城池格有守军，需先消灭守军`, `castle tile has defender, clear it first`)); return false; }
        if (attacker.weakenedTurns > 0) {
            addLog(trText(`📉 ${attacker.cardName} 被弱化，攻击本体的伤害无效！`, `📉 ${attacker.cardName} was weakened, damage to the base is negated!`));
            showToast(trText(`📉 ${attacker.cardName} 伤害无效`, `📉 ${attacker.cardName} damage is negated`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return false;
        }
        // 四眼仔行动干扰：位置/能力确认有效后才消耗（在位移前，避免被干扰还白位移）
        if (consumeNerdJamPending(attacker, "攻击")) return false;
        if (!(await yanSunDisplace(attacker, ysEnemyFrontRow, targetCol))) return false;  // 位移至城下（不消耗移动次数）
        const ysEnemySide = attacker.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
        const ysDealt = applyBaseAttackDamage(attacker, ysEnemySide);
        showFloatText(ysEnemyBaseRow, targetCol, '-' + ysDealt, 'damage');
        flashCellHit(ysEnemyBaseRow, targetCol);
        flashCellAttack(attacker.row, attacker.col);
        showAttackBeam(attacker.row, attacker.col, ysEnemyBaseRow, targetCol);
        trackUnitDamage(attacker, ysDealt);
        statAdd(attacker.side, 'baseDamage', ysDealt);
        statAdd(attacker.side, 'totalDamage', ysDealt);
        addLog(trText(`${attacker.side === 0 ? "蓝方" : "红方"} ${attacker.cardName} 攻击对方本体造成 ${ysDealt} 伤害！剩余❤️ ${gameState.players[ysEnemySide].hp}`, `${attacker.side === 0 ? "蓝方" : "红方"} ${attacker.cardName} attack the opponent base deals ${ysDealt} damage! left ❤️ ${gameState.players[ysEnemySide].hp}`));
        showToast(trText(`🏹 攻击本体! 造成${ysDealt}伤害`, `🏹 Attack Base! deals ${ysDealt} damage`));
        attacker.attacksLeftThisTurn--;
        if (gameState.players[ysEnemySide].hp <= 0) {
            addLog(trText(`🎉 游戏结束！ ${attacker.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${attacker.side === 0 ? "蓝方" : "红方"} Victory!`));
            await finalizeGame(attacker.side);
            return true;
        }
        renderUI();
        return true;
    }

    // 真伤攻击者：dmgType 🔪（管理面板可配置）或 戟兵/猫的普攻真伤（卡面 dmgType 仍为 ⚔️）
    function isTrueDamageAttacker(unit) {
        return !!(unit && (unit.dmgType === "🔪" || unit.cardName === "戟兵" || unit.cardName === "猫"));
    }

    // v19.27：公主/芭蕾舞者统一为同一条「不受加成」口径——不享受任何伤害加成（苍鹰之羽、断脊、雷刃除外）。
    // 这是唯一判定：canApplyBonus 的全部加成通道（鼓舞/爱妃光环/反击/炽炎/盟誓/祭献/送酒）与来源修正
    // （星痕/妖刀/凝血/傲慢攻击侧）都走这里；断脊 25% 附加物伤与雷刃闪电在装备被动里独立结算，不受此限。
    function noDamageBonusUnit(unit) {
        return !!(unit && (unit.cardName === "公主" || unit.cardName === "芭蕾舞者"));
    }
    // 兼容原名：装备加伤（星痕/妖刀/凝血）与攻击本体加伤的拦截入口，等价于 noDamageBonusUnit。
    function blocksEquipmentDamageBonus(unit) { return noDamageBonusUnit(unit); }
    function canApplyBonus(unit, bonusType) {
        if (unit.dmgValue === 0) return false;
        if (isTrueDamageAttacker(unit)) return false;  // 真伤不吃物伤/法伤加成（v16.26）
        if (noDamageBonusUnit(unit)) return false;     // v19.27：公主/芭蕾舞者不吃任何伤害加成（自身固有机制如芭蕾 40% 暴击不在此列）
        if (bonusType === 'physical' && unit.dmgType !== "⚔️") return false;
        if (bonusType === 'magic' && unit.dmgType !== "🔮") return false;
        return true;
    }

    // 鼓手鼓舞等「伤害+1」临时加成（tempAttackBonus）：卡牌描述为物伤/法伤均生效，
    // 因此按单位自身伤害类型取对应加成通道，不再固定按物伤判定（公主/芭蕾舞者不吃加成的规则见 noDamageBonusUnit）。
    function canApplyTempAttackBonus(unit) {
        return canApplyBonus(unit, unit.dmgType === "⚔️" ? 'physical' : 'magic');
    }

    // v16.69：调酒师送酒「下次攻击×2」按用户口径可加成真伤（真伤仍不吃其余物伤/法伤加成）
    function canApplyWineDouble(unit, bonusType) {
        if (!unit || (unit.dmgValue || 0) <= 0) return false;
        if (isTrueDamageAttacker(unit)) return true;
        return canApplyBonus(unit, bonusType);
    }

    // ── 攻击能力判定（v11.44）──
    // 背景：魔矢人「基础伤害-1」会把 1 攻单位压到 dmgValue 0，旧逻辑直接判「无攻击能力」，
    // 于是盟誓/凝血之刃/反击增伤这类「不经过 canApplyBonus 排除」的加伤永远打不出来。
    // 规则：模板本身有伤害的卡，只要「当前有效攻击伤害」> 0 就能攻击；
    //       模板 0 攻的卡（爱妃/护盾/军营等）保持永不攻击——与 canApplyBonus「0 攻不受加成」一致。
    // 加伤项与 performAttack / applyBaseAttackDamage / applyDamageWithSource 中实际会结算的项保持同步：
    // ①蔷薇·盟誓 +1（物伤，无 canApplyBonus 门槛）②凝血之刃 +1（物伤）③反击增伤 counterBonus（performAttack 内不设门槛）
    function getEffectiveAttackDmg(unit) {
        if (!unit) return 0;
        // v19.27：芭蕾舞者、公主不享受任何伤害加成；显示/AI 按基础伤害计（芭蕾 40% 暴击为随机，不计入）
        if (noDamageBonusUnit(unit)) return unit.dmgValue || 0;
        let d = unit.dmgValue || 0;
        if (!isTrueDamageAttacker(unit)) {  // 真伤不吃盟誓/凝血/反击增伤
            if (unit.dmgType === "⚔️") {
                if ((unit.roseOathTurns || 0) > 0) d += 1;
                if (unit.equipmentId === 'coagulationBlade') d += 1;
            }
            if ((unit.counterBonus || 0) > 0) d += unit.counterBonus;
        }
        return d;
    }
    function hasAttackAbility(unit) {
        if (!unit) return false;
        if ((unit.dmgValue || 0) > 0) return true;   // 常规：基础伤害为正即可攻击
        // 被减益压到 0：仅当「模板本身有伤害」且「仍有会结算的加伤」时才放行（模板 0 攻卡不在此列）
        const card = (typeof CARD_LIBRARY !== 'undefined' && CARD_LIBRARY) ? CARD_LIBRARY.find(c => c.name === unit.cardName) : null;
        if (!card || (card.dmgValue || 0) <= 0) return false;
        return getEffectiveAttackDmg(unit) > 0;
    }

    // ── 攻击侧伤害修正（v11.45）──
    // 星痕×1.5 / 妖刀×2 / 凝血+1 / 蔷薇·盟誓+1 / 傲慢(攻击侧)+1。
    // 唯一来源：applyDamageWithSource 与 performAttack 的战斗反馈（toast）共用，避免「实际伤害」与「显示伤害」不一致
    // （典型：被魔矢人压到 0 攻的蔷薇 + 盟誓，实伤 1，旧 toast 显示 0）。
    // log=false 时只算数值不写日志（用于反馈预览）。
    function applySourceDamageMods(sourceUnit, source, target, amount, dmgType, log) {
        // v19.27：芭蕾舞者、公主不吃任何伤害加成（星痕/妖刀/凝血/盟誓/傲慢攻击侧全部跳过；断脊/雷刃在装备被动里另算）
        if (sourceUnit && blocksEquipmentDamageBonus(sourceUnit)) return amount;
        let d = amount;
        const eqId = sourceUnit ? sourceUnit.equipmentId : null;
        // 星痕之杖：法术伤害×1.5
        if (eqId === 'starWand' && dmgType === '🔮') {
            d = Math.ceil(d * 1.5);
            if (log) addLog(trText(`✨ 星痕之杖：法术伤害提升至${d}`, `✨ Star-Trail Staff: magic damage boosted to ${d}`));
        }
        // 妖刀：对生命≤50%的敌方物伤×2
        if (eqId === 'demonBlade' && dmgType === '⚔️' && target) {
            const targetMaxLife = target.maxLife || ((CARD_LIBRARY.find(c => c.name === target.cardName) || {}).life || target.life);
            if (target.life <= targetMaxLife * 0.5) {
                d *= 2;
                if (log) addLog(trText(`🗡️ 妖刀：目标生命≤50%，物理伤害翻倍至${d}`, `🗡️ Demon Blade: target HP ≤50%, physical damage doubled to ${d}`));
            }
        }
        // 凝血之刃：仅物理伤害 +1
        if (eqId === 'coagulationBlade' && dmgType === '⚔️') {
            d += 1;
            if (log) addLog(trText(`🩸 凝血之刃：物理伤害+1（当前${d}）`, `🩸 Bloodclot Blade: physical damage +1 (now ${d})`));
        }
        // 蔷薇·盟誓：自己造成的物伤+1
        const roseSrc = sourceUnit || source;
        if (roseSrc && roseSrc.cardName === "蔷薇" && (roseSrc.roseOathTurns || 0) > 0 && dmgType === '⚔️') {
            d += 1;
            if (log) addLog(trText(`🌹 ${roseSrc.cardName} 盟誓增伤：物伤+1（当前${d}）`, `🌹 ${roseSrc.cardName} oath: physical damage +1 (now ${d})`));
        }
        // 傲慢者被动（攻击侧）：攻击目标生命≤2 时法伤+1
        if (source && source.cardName === "傲慢者" && target && target.life !== undefined && target.life > 0 && target.life <= 2 && dmgType === '🔮' && d > 0) {
            d += 1;
            if (log) addLog(trText(`🦚 ${source.cardName} 傲慢：目标 ${target.cardName} 生命≤2，法伤+1（当前${d}）`, `🦚 ${source.cardName} Arrogance: target ${target.cardName} HP ≤2, magic damage +1 (now ${d})`));
        }
        return d;
    }

    // ── 攻击伤害累计（战斗反馈用，v11.46）──
    // 一次普攻可能触发多次伤害结算（主伤害 + 断脊 25% 上限物伤 + 雷刃闪电等，都是同一攻击者在伤害链内部再调 applyDamageWithSource），
    // 若 toast 只显示主伤害就会出现「实际掉 2 点、提示 1 点」。这里在**实际扣血处**按「同一攻击者 id」累计本次攻击造成的伤害
    // （替伤落到守卫身上也算；雅典娜格挡反击等其它来源的伤害不计）。begin/take 由 performAttack、大力士摔投成对调用。
    let _attackDmgAcc = 0;
    let _attackDmgSrcId = null;
    let _attackDmgTargetId = null;
    let _attackChainSeq = 0;  // v18.36：攻击链序号——每次 beginAttackDamageAcc（一次攻击/技能结算）+1，供霜痕识别「同一次攻击」
    function beginAttackDamageAcc(sourceId, targetId) {
        _attackDmgAcc = 0;
        _attackDmgSrcId = sourceId;
        _attackDmgTargetId = targetId;   // 预留给「只统计目标」的场景，当前按来源统计
        _attackChainSeq++;
    }
    function addAttackDamageAcc(source, target, amount) {
        if (!source || source.id === undefined || amount <= 0) return;
        if (source.id !== _attackDmgSrcId) return;   // 只统计本次攻击者造成的伤害（雅典娜反击等其它来源不计）
        _attackDmgAcc += amount;
    }
    function takeAttackDamageAcc() {
        const v = _attackDmgAcc;
        _attackDmgAcc = 0;
        _attackDmgSrcId = null;
        _attackDmgTargetId = null;
        return v;
    }
    // ── 色欲者·谄媚（v11.38）：被谄媚的敌方「无法通过任何方式」对带邪吻标记的友方造成任何伤害 ──
    // 判定入口统一走这里：伤害管线 applyDamageWithSource / 秒杀·斩杀效果 / 技能目标选择 / UI 高亮 / AI 选目标
    function isFlatteredEnemy(unit) {
        return !!(unit && unit.id !== undefined && (gameState.flatter || []).some(f => f.enemyUnitId === unit.id));
    }
    function isKissMarkedUnit(unit) {
        return !!(unit && unit.id !== undefined && (gameState.kissMarks || []).some(k => k.unitId === unit.id));
    }
    function isFlatterBlocked(sourceUnit, targetUnit) {
        return isFlatteredEnemy(sourceUnit) && isKissMarkedUnit(targetUnit);
    }

    // at：可选「造成伤害的位置」覆盖（掠影位移后的目标格 / 被定身时伤害仍落在目标格）。
    // 不传时仍按单位自身站位判定，其它单位行为不变。
    function applyAifeiAura(unit, isAttacking = true, damageType = "⚔️", at = null) {
        let auraBonus = 0;
        const auraSources = [];
        const atRow = (at && at.row !== undefined) ? at.row : unit.row;
        const atCol = (at && at.col !== undefined) ? at.col : unit.col;
        for (let u of gameState.units) {
            if (u.cardName === "爱妃" && u.side === unit.side) {
                const forward = getForwardDelta(u.side);
                const rowDiff = (atRow - u.row) * forward;
                if (rowDiff > 0 && rowDiff <= 2 && atCol === u.col) {
                    // 爱妃光环：前方两格内友方普攻物伤/法伤+1（v18.90 移除自身法伤减免）
                    if (isAttacking && damageType === unit.dmgType) { auraBonus += 1; auraSources.push(u); }
                }
            }
        }
        return { bonus: auraBonus, sources: auraSources };
    }

    // ── 普攻链外固定增伤段（v16.72）──
    // 统一顺序：爱妃光环 → 反击增伤 → 炽炎加成（与通用普攻路径末段完全同序）。
    // 背景：普攻在 performAttack 里有多条「提前分支」（镜中人/掠影/银运/骑士/双刀三刀/旋斧人/
    // 火神/水瓶座/剑客/巫师/鞑靼/大力士/突刺/双剑延迟AOE），各分支各自复制攻击侧加成，
    // 历史上已多次漏算（v16.15 鞑靼、v16.72 大力士）。凡与通用路径同序的分支一律调用本函数，
    // 不再各写一份，避免后续新增加成或新分支再次漏算。
    // 本函数只负责该段的内部顺序；插入点（酒类翻倍前/后）由各分支按原有口径决定（掠影/银运/双剑在翻倍前，其余在翻倍后）。
    // at：可选「造成伤害的位置」（掠影位移后的目标格 / 被定身时仍按目标格）；不传按单位自身站位。
    // counterBonus 用后清零（一次性，与通用普攻一致）；blazeBonusDmg 持续整个蓄力释放回合、不在此清零。
    function applyBasicAttackFixedBonuses(attacker, dmg, bonusType, log, at) {
        let d = dmg;
        const { bonus, sources: auraSources } = applyAifeiAura(attacker, true, attacker.dmgType, at);
        if (bonus > 0 && canApplyBonus(attacker, bonusType)) {
            d += bonus;
            // 助攻埋点（被动增益）：爱妃光环实际加成到本次攻击
            if (typeof recordAssistEvent === 'function') {
                for (const src of (auraSources || [])) recordAssistEvent('buff', src, attacker);
            }
        }
        // 反击增伤同样受「真伤不吃攻击侧加成 / 公主不吃物伤 / 0 攻不吃加成」约束（v16.26 口径）
        if ((attacker.counterBonus || 0) > 0 && canApplyBonus(attacker, bonusType)) {
            d += attacker.counterBonus;
            if (log) addLog(trText(`🔺 ${attacker.cardName} 触发反击增伤 +${attacker.counterBonus}！`, `🔺 ${attacker.cardName} triggers counter bonus damage +${attacker.counterBonus} !`));
            attacker.counterBonus = 0;
        }
        if ((attacker.blazeBonusDmg || 0) > 0 && canApplyBonus(attacker, bonusType)) d += attacker.blazeBonusDmg;
        return d;
    }

    // ========== 嘲讽（显眼包）有效性统一口径（v16.81） ==========
    // 返回本次攻击真正「够得着、可被强制锁定」的显眼包列表；enforceAttackTarget / 四眼仔干扰判定 / 巫师转嫁共用这一份规则。
    // 相对 v16.80 及以前修正的三处绕过嘲讽的漏洞：
    //  ① 同格显眼包（可重合单位与敌方显眼包重合时）原本会走进「更近敌人阻挡」循环，
    //     `for (rr = attacker.row + forward; rr !== u.row; ...)` 在 u.row === attacker.row 时条件永不成立 → 死循环卡死；现在距离 0 直接判定有效。
    //  ② 懒惰者「攻击范围为全场任一敌方」→ 场上任意存活显眼包都够得着，不再按 range 1 判定（原实现可绕过嘲讽打远处目标）。
    //  ③ 掠影「同列·无视就近·位移攻击」→ 不做「更近敌人阻挡」判定，否则被前面小怪挡一下就能绕过嘲讽。
    function getValidAttackTaunters(attacker) {
        if (!attacker || !gameState || !gameState.units) return [];
        const forward = getForwardDelta(attacker.side);
        const name = attacker.cardName;
        // 有效射程：天秤座范围随双方单位数动态变化（1~3），必须用实际射程判定，
        // 否则动态射程变大时会绕过嘲讽、变小时会把攻击强制到一个够不到的显眼包上（导致「距离不够」）。
        const range = (name === "天秤座" && typeof getTianchengRange === 'function') ? getTianchengRange(attacker) : attacker.range;
        const isWideAttacker = name === "双刀" || name === "三刀";
        const isFullField = name === "懒惰者";   // 懒惰者被动：全场任一敌方（无视射程/同列/就近）
        const ignoresNearest = name === "掠影";   // 掠影：同列·无视就近·位移攻击
        const isYanSun = name === "燕隼";   // 燕隼：曼哈顿距离 ≤2 内任一敌方（无视就近/同列）
        return gameState.units.filter(u => {
            if (u.side === attacker.side || u.cardName !== "显眼包" || u.life <= 0) return false;
            if (u.isMirror) return false;                       // 镜像幽灵不是真实单位，不产生嘲讽（防御性）
            if (isFullField) return true;                        // 全场攻击：任何存活显眼包都够得着
            if (isYanSun) return Math.abs(u.row - attacker.row) + Math.abs(u.col - attacker.col) <= 2;  // 燕隼：曼哈顿≤2内的显眼包可嘲讽（无视就近）
            const distance = (u.row - attacker.row) * forward;
            if (distance < 0 || distance > range) return false;
            if (isWideAttacker) return true;                     // 双刀/三刀：前方横行任意格
            if (u.col !== attacker.col) return false;
            if (u.row === attacker.row) return true;             // 同格（可重合）：距离 0，无「中间阻挡」可谈，且避免上面提到的死循环
            if (!ignoresNearest) {
                for (let rr = attacker.row + forward; rr !== u.row; rr += forward) {
                    // v16.63：双鱼座不可选中，不算「更近的敌人」，不阻挡嘲讽/就近
                    if (gameState.units.some(x => x.col === attacker.col && x.row === rr && x.side !== attacker.side && x.life > 0 && !isPisces(x))) return false;  // 有更近敌人挡路，显眼包不可嘲讽
                }
            }
            return true;
        });
    }
    function enforceAttackTarget(attacker, targetUnit) {
        const validTaunters = getValidAttackTaunters(attacker);
        if (validTaunters.length > 0) {
            if (targetUnit && validTaunters.some(t => t.id === targetUnit.id)) return targetUnit;
            else {
                const forcedTarget = validTaunters[0];
                addLog(trText(`显眼包 ${forcedTarget.cardName} 强制成为攻击目标！`, `Showboat ${forcedTarget.cardName} forced to become attack target!`));
                statAdd(forcedTarget.side, 'tauntEffective', 1);
                showToast(trText(`🎭 嘲讽!`, `🎭 taunt!`));
                return forcedTarget;
            }
        }
        return targetUnit;
    }
    function enforceSkillTarget(attacker, targetUnit) {
        // v16.81：嘲讽只认「场上存活的真实显眼包」——待复活尸体 / 镜像幽灵不再成为强制目标
        const taunters = gameState.units.filter(u => u.side !== attacker.side && u.cardName === "显眼包"
            && u.life > 0 && !u.pendingRevive && !u.isMirror);
        if (taunters.length > 0) {
            if (targetUnit && taunters.some(t => t.id === targetUnit.id)) return targetUnit;
            else {
                // 检查嘲讽单位是否在技能有效范围内
                const validTargets = getSkillTargetableUnits(attacker);
                const validTaunters = taunters.filter(t => validTargets.some(v => v.id === t.id));
                if (validTaunters.length > 0) {
                    const forcedTarget = validTaunters[0];
                    addLog(trText(`显眼包 ${forcedTarget.cardName} 强制成为技能目标！`, `Showboat ${forcedTarget.cardName} forced to become skill target!`));
                    statAdd(forcedTarget.side, 'tauntEffective', 1);
                    showToast(trText(`🎭 嘲讽!`, `🎭 taunt!`));
                    return forcedTarget;
                }
            }
        }
        return targetUnit;
    }

    // 火人免疫控制检查：单位是否与火人同列
    function isFireImmune(unit) {
        for (let fm of gameState.units) {
            if (fm.cardName === "火人" && fm.side === unit.side && fm.col === unit.col && fm.life > 0) {
                return true;
            }
        }
        return false;
    }

    // 射手座·连射蓄势累计（攻击单位与攻击城池共用·v11.39 修复攻击城池不计入）：每攻击1次 +1，上限3，下回合生效
    function applySagittariusCharge(attacker) {
        if (!attacker || attacker.cardName !== "射手座") return;
        attacker.sagittariusBonus = Math.min(3, (attacker.sagittariusBonus || 0) + 1);
        attacker.sagittariusAttackedLastTurn = true;
        addLog(trText(`🏹 ${attacker.cardName} 连射蓄势：本回合攻击次数加成 +1（当前 +${attacker.sagittariusBonus}，上限3）`, `🏹 ${attacker.cardName} rapid-fire charge: attack bonus +1 (now +${attacker.sagittariusBonus}, cap 3)`));
    }

    // 炮手·炮击蓄势（v18.61）：只要本回合成功发起过攻击（单位/本体均可），就标记给下回合起算；
    // 实际 +1 在 startTurn 里按「上回合是否攻击」累计，上限 +4，未攻击则清零。
    function markGunnerAttacked(attacker) {
        if (!attacker || attacker.cardName !== "炮手") return;
        attacker.gunnerAttackedLastTurn = true;
    }

    // 蔷薇·盟誓：每次普攻回复1点生命（禁疗状态无效、满血不溢出；不改变既有的治疗判定）
    // ── 规则 9（位移部分）：技能使自己/友方位移时，消耗「被位移单位」本回合全部移动次数 ──
    // 仅对卡表标记了 applyRule9 的施法者生效；新卡若有位移类技能，结算位移后调用本函数即可。
    function applyRule9DisplaceCost(caster, movedUnit) {
        if (!caster || !movedUnit) return;
        const def = CARD_LIBRARY.find(c => c.name === caster.cardName);
        if (!def || !def.applyRule9) return;
        movedUnit.movesLeftThisTurn = 0;
        movedUnit.moved = true;
        addLog(trText(`📏 规则9：${movedUnit.cardName} 因 ${caster.cardName} 的位移技能消耗本回合全部移动次数`, `📏 Rule 9: ${movedUnit.cardName} displaced by ${caster.cardName}, consumes all moves this turn`));
    }

    function roseOathHeal(attacker) {
        if (!attacker || attacker.cardName !== "蔷薇" || !(attacker.roseOathTurns > 0)) return;
        if (attacker.noHeal || attacker.life <= 0) return;
        const maxL = attacker.maxLife || attacker.life;
        if (attacker.life >= maxL) return;
        attacker.life = Math.min(attacker.life + 1, maxL);
        addLog(trText(`🌹 ${attacker.cardName} 盟誓：普攻回复1点生命（当前${attacker.life}）`, `🌹 ${attacker.cardName} oath: basic attack heals 1 HP (now ${attacker.life})`));
        showFloatText(attacker.row, attacker.col, '+1', 'heal');
    }

    // 普攻命中后的「主动技能冷却-1」钩子（斯巴达被动；后续同机制卡只需把卡名加进列表即可复用）
    // 说明：只减当前剩余冷却，冷却为 0 时保持 0；冷却以「小回合」为单位（与 skillCooldown 一致）
    const SKILL_CD_ON_ATTACK_CARDS = ["斯巴达"];
    function onAttackReduceSkillCooldown(attacker) {
        if (!attacker || SKILL_CD_ON_ATTACK_CARDS.indexOf(attacker.cardName) < 0) return;
        if (!(attacker.skillCooldown > 0)) return;
        attacker.skillCooldown = Math.max(0, attacker.skillCooldown - 1);
        addLog(trText(`🛡️ ${attacker.cardName} 普攻使技能冷却-1（剩余 ${attacker.skillCooldown} 小回合）`, `🛡️ ${attacker.cardName} basic attack reduces skill cooldown by 1 (left ${attacker.skillCooldown} mini-turn)`));
    }

    // 刀魔被动：每普通攻击4次，恢复1次技能并恢复3点生命（不超上限；禁疗时只恢复技能）。
    // 普攻单位/攻击本体两条路径都会调用；技能、反击、AOE 不计。计数跨回合累计，死亡/变形/复活初始化清零。
    function bladeDemonOnBasicAttack(attacker) {
        if (!attacker || attacker.cardName !== "刀魔" || attacker.life <= 0) return;
        attacker.bladeDemonAttackCount = (attacker.bladeDemonAttackCount || 0) + 1;
        if (attacker.bladeDemonAttackCount < 4) return;
        attacker.bladeDemonAttackCount = 0;
        const hadUsedSkill = !!attacker.bladeDemonSkillUsed;
        attacker.bladeDemonSkillUsed = false;
        const maxL = attacker.maxLife || (CARD_LIBRARY.find(c => c.name === "刀魔")?.life || attacker.life);
        let healed = 0;
        if (!attacker.noHeal && attacker.life < maxL) {
            const before = attacker.life;
            attacker.life = Math.min(maxL, attacker.life + 3);
            healed = attacker.life - before;
        }
        if (healed > 0) showFloatText(attacker.row, attacker.col, '+' + healed, 'heal');
        if (healed > 0 || hadUsedSkill) {
            const parts = [];
            if (hadUsedSkill) parts.push('技能次数已恢复');
            if (healed > 0) parts.push(`恢复${healed}点生命（当前${attacker.life}）`);
            else if (attacker.noHeal) parts.push('禁疗，无法回血');
            else parts.push('生命已满');
            addLog(trText(`🗡️ ${attacker.cardName} 第4次普攻：${parts.join('，')}`, `🗡️ ${attacker.cardName} 4th basic attack: ${parts.join(', ')}`));
        }
    }

    // 四眼仔行动干扰：判断这次攻击是否「一定有效」。
    // 只做纯判定（不写日志/不弹窗/不造成伤害），供 UI 在消耗干扰前使用，避免点无效目标骗掉干扰。
    function isNerdJamValidAttack(attacker, targetUnit) {
        if (!attacker || !targetUnit) return false;
        if (targetUnit.side === attacker.side || targetUnit.life <= 0 || targetUnit.pendingRevive) return false;
        if (typeof hasAttackAbility === 'function' && !hasAttackAbility(attacker)) return false;
        if (attacker.stun > 0) return false;
        if ((attacker.attacksLeftThisTurn || 0) <= 0) return false;
        if (attacker.isCharging || attacker.superCharging || attacker.isSweepCharging ||
            attacker.motCharging || attacker.blazeCharging || attacker.qinmoCharging || attacker.qinmoReleaseTurn) return false;
        if (typeof isFlatterBlocked === 'function' && isFlatterBlocked(attacker, targetUnit)) return false;
        // 标枪手有强化普攻时不能普攻（必须走突刺技能）
        if (attacker.cardName === "标枪手" && (attacker.spearmanCharges || 0) > 0) return false;

        const forward = getForwardDelta(attacker.side);
        const name = attacker.cardName;

        // 斧兵/弩手/重斧兵：点击攻击 = 蓄力（蓄力本身即为有效行动）
        // 双剑（v16.37）：不可点击敌人攻击——改走攻击按钮选格蓄力（镜中人式），这里显式拦截
        if (["斧兵", "弩手", "重斧兵"].includes(name)) {
            if (isPisces(targetUnit)) return false;  // v18.91：双鱼座不可被蓄力锁定
            if (attacker.silenced > 0) return false;
            const d = (targetUnit.row - attacker.row) * forward;
            if (targetUnit.col !== attacker.col || d <= 0) return false;
            if (name === "重斧兵") return d <= 2;
            return d <= (name === "弩手" ? 3 : attacker.range);
        }
        if (name === "双剑") return false;

        // 嘲讽：显眼包在可攻击范围内时，点任意敌方都会改打显眼包，本次攻击仍有效。
        // 这里不调用 enforceAttackTarget（会写日志/统计），只做同规则的范围过滤。
        // v16.81：与 enforceAttackTarget 共用 getValidAttackTaunters（懒惰者全场 / 掠影无视就近 / 同格显眼包不再死循环）
        const tauntable = getValidAttackTaunters(attacker)[0] || null;
        const actual = tauntable || targetUnit;
        // v18.91：双鱼座不可被单体攻击（AOE 攻击者点其所在格仍按格结算，算有效攻击）
        if (isPisces(actual) && !isPiscesAreaAttacker(attacker)) return false;
        if (actual.side === attacker.side || actual.life <= 0) return false;
        const d = (actual.row - attacker.row) * forward;

        if (name === "大力士") return actual.col === attacker.col && Math.abs(actual.row - attacker.row) === 1;
        if (name === "旋斧人") return Math.abs(actual.row - attacker.row) <= 1 && Math.abs(actual.col - attacker.col) <= 1;
        if (name === "水瓶座") return actual.row === attacker.row + forward;
        if (name === "火神" && (attacker.fireGodBuffTurns || 0) > 0) return actual.col === attacker.col && d >= 1 && d <= 3;
        if (name === "懒惰者") return true;
        if (name === "双刀" || name === "三刀") return actual.row === attacker.row + forward;
        if (name === "掠影") {
            if (actual.row === (attacker.side === SIDE_PLAYER0 ? 0 : 4)) return false; // 不能攻击敌方城池行及其内单位
            return actual.col === attacker.col && d >= 0 && d <= attacker.range;
        }
        if (name === "燕隼") return Math.abs(actual.row - attacker.row) + Math.abs(actual.col - attacker.col) <= 2;  // 燕隼：曼哈顿≤2任一格（无视就近）
        const effRange = name === "天秤座" && typeof getTianchengRange === 'function' ? getTianchengRange(attacker) : attacker.range;
        if (d < 0 || d > effRange) return false;
        if (actual.col !== attacker.col) return false;
        // 就近拦截：中间有更近的敌方单位时不能跳过（v16.63：双鱼座不可选中，不算更近的敌人）
        const sameCell = actual.row === attacker.row;
        if (!sameCell) {
            for (let rr = attacker.row + forward; rr !== actual.row; rr += forward) {
                if (gameState.units.some(x => x.col === attacker.col && x.row === rr && x.side !== attacker.side && x.life > 0 && !isPisces(x))) return false;
            }
        }
        return true;
    }

    // ── 复盘统计：伤害/击杀按「阵营 + 卡名」分别记账（v16.30 修复） ──
    // 原实现只用 `source.cardName` 作 key：双方都带「士兵」时伤害/击杀被合并进同一桶，
    // `side` 被后写入的一方覆盖 → 结算面板的「击杀之王」「MVP」可能把红方的战功记成蓝方，
    // 伤害数字也是两边相加（虚高）。改用 `side|卡名` 作 key，并在桶里保留 name/side 供显示层取用。
    function unitStatKey(side, name) {
        return (side === 1 ? 1 : 0) + '|' + (name || '?');
    }
    function trackUnitDamage(source, amount) {
        const stats = gameState && gameState.matchStats;
        if (!source || !stats || !stats.unitDamage || !source.cardName) return;
        if (!(amount > 0)) return;
        const side = (source.side === 1) ? 1 : 0;
        const key = unitStatKey(side, source.cardName);
        if (!stats.unitDamage[key]) stats.unitDamage[key] = { damage: 0, side: side, name: source.cardName };
        stats.unitDamage[key].damage += amount;
    }
    // v16.48：总伤害按来源方直接累计（含反击/反伤/替伤递归；不写日志、不依赖 gameState.turn）
    function trackTotalDamage(source, amount) {
        const stats = gameState && gameState.matchStats;
        if (!source || !stats || !stats.totalDamage) return;
        if (!(amount > 0)) return;
        const side = (source.side === 1) ? 1 : 0;
        statAdd(side, 'totalDamage', amount);
    }
    function trackUnitKill(killerName, side) {
        const stats = gameState && gameState.matchStats;
        if (!killerName || !stats || !stats.unitKills) return;
        const sd = (side === 1) ? 1 : 0;
        const key = unitStatKey(sd, killerName);
        if (!stats.unitKills[key]) stats.unitKills[key] = { count: 0, side: sd, name: killerName };
        stats.unitKills[key].count++;
    }
    // v16.90：助攻数按「阵营|卡名」归类（与 unitKills/unitDamage 同口径），供 MVP/战报/复盘使用。
    function trackUnitAssist(assistName, side) {
        const stats = gameState && gameState.matchStats;
        if (!assistName || !stats) return;
        if (!stats.unitAssists) stats.unitAssists = {};
        if (side !== 0 && side !== 1) return;
        const key = unitStatKey(side, assistName);
        if (!stats.unitAssists[key]) stats.unitAssists[key] = { count: 0, side: side, name: assistName };
        stats.unitAssists[key].count++;
    }

    // ========== 巫师·转嫁：可选目标与「高亮 + 地图点击」选择（v16.80） ==========
    // 交互变更：v16.79 及以前为「showConfirm 确认 → showSelect 弹窗列表选目标」；
    // v16.80 删除列表弹窗，改为「确认转移 → 高亮可选敌方单位 → 直接在地图上点击该单位」。
    // 目标集合与原弹窗**完全一致**（敌方存活真实单位，排除镜像幽灵与复活甲待复活尸体），规则与数值不变。
    // 解析转嫁施法者：显式传入，或按 wizardTransferUnitId 反查（渲染高亮时用）
    function resolveWizardTransferCaster(wizard) {
        if (wizard) return wizard;
        if (!gameState || !gameState.units) return null;
        return gameState.units.find(u => u.id === gameState.wizardTransferUnitId) || null;
    }
    // v16.81：转嫁的嘲讽口径——转嫁可选「敌方场上任一单位」，属全场单目标选择，
    // 因此敌方任何存活显眼包都够得着，必须强制成为转嫁目标（显眼包卡面：强制敌方攻击/技能目标必须包含自己）。
    function getWizardTransferTaunters(wizard) {
        const caster = resolveWizardTransferCaster(wizard);
        if (!caster) return [];
        return gameState.units.filter(u => u.side !== caster.side && u.cardName === "显眼包"
            && u.life > 0 && !u.pendingRevive && !u.isMirror);
    }
    // 可转移目标唯一口径：敌方有显眼包时只可能是显眼包，否则为全部敌方存活真实单位
    // （镜像幽灵与复活甲待复活尸体不可转移，与旧弹窗列表口径一致；v18.91：双鱼座无法被命中，也不可转移）
    function getWizardTransferTargets(wizard) {
        const caster = resolveWizardTransferCaster(wizard);
        if (!caster) return [];
        const taunters = getWizardTransferTaunters(caster);
        if (taunters.length > 0) return taunters;
        return gameState.units.filter(u => u.side !== caster.side && u.life > 0 && !u.pendingRevive && !u.isMirror && !isPisces(u));
    }
    // 单点校验：高亮、地图点击、AI 预选共用同一口径（避免「高亮了却点不动」或「没高亮却能点」）
    function isWizardTransferTarget(wizard, unit) {
        if (!unit) return false;
        return getWizardTransferTargets(wizard).some(t => t.id === unit.id);
    }
    // AI：沿用旧 aiChoice 语义——选血量最低的敌方（并列取列表中靠前者），最大化击杀概率
    function pickWizardTransferAiTarget(wizard) {
        let best = null;
        for (const t of getWizardTransferTargets(wizard)) if (!best || t.life < best.life) best = t;
        return best;
    }
    // 等待玩家在地图上点击目标；同一时刻只可能有一次攻击在等待，单例解析器即可
    let wizardTransferResolver = null;
    function waitWizardTransferClick(wizard) {
        return new Promise((resolve) => {
            gameState.awaitingWizardTransfer = true;
            gameState.wizardTransferUnitId = wizard.id;
            wizardTransferResolver = resolve;
            // v16.81：显眼包在场时目标只剩显眼包，提示里说清楚（避免玩家以为是卡了/只高亮了一个）
            const taunter = getWizardTransferTaunters(wizard)[0];
            if (taunter) {
                showToast(trText(`🎭 显眼包嘲讽：伤害只能转移给显眼包（点击高亮的 ${taunter.cardName}），ESC 取消则按普通攻击结算`, `🎭 Showboat taunt: damage can only be transferred to the Showboat (click the highlighted ${taunter.cardName}), ESC to cancel and attack normally`));
            } else {
                showToast(trText(`🎯 请点击高亮的敌方单位完成转嫁（不可抵挡），ESC 取消则按普通攻击结算`, `🎯 click a highlighted enemy unit to transfer the damage (unblockable), ESC to cancel and attack normally`));
            }
            renderUI();
        });
    }
    // 结束等待：target 为 null 表示取消（改按普通攻击结算）
    function finishWizardTransfer(target) {
        const resolve = wizardTransferResolver;
        wizardTransferResolver = null;
        gameState.awaitingWizardTransfer = false;
        gameState.wizardTransferUnitId = null;
        renderUI();
        if (resolve) resolve(target || null);
    }
    // 人类玩家的完整选择流程：无可选目标时直接按普通攻击结算，不进入点击等待（避免死等）
    async function chooseWizardTransferTarget(wizard) {
        if (getWizardTransferTargets(wizard).length === 0) {
            showToast(trText(`🎯 场上没有可转移的敌方单位，本次按普通攻击结算`, `🎯 no enemy unit available to transfer to, resolves as a normal attack`));
            return null;
        }
        return await waitWizardTransferClick(wizard);
    }
    // 地图单位点击命中（ui.js handleUnitClick / 联机重放共用入口）
    // 返回 true = 本次点击已被转嫁流程消费（合法目标已选定，或非法目标已提示），不再落到普通选中/攻击逻辑
    function resolveWizardTransferTarget(unit) {
        if (!gameState.awaitingWizardTransfer) return false;
        const wizard = gameState.units.find(u => u.id === gameState.wizardTransferUnitId);
        if (!wizard) { finishWizardTransfer(null); return true; }  // 施法者已离场：兜底结束，按普通攻击结算
        if (!isWizardTransferTarget(wizard, unit)) {
            const taunters = getWizardTransferTaunters(wizard);
            let why = "该单位不能作为转嫁目标";
            if (taunters.length > 0) why = "🎭 显眼包嘲讽，转嫁伤害只能落在显眼包身上";
            else if (!unit) why = "目标无效";
            else if (unit.side === wizard.side) why = "只能选择敌方单位";
            else if (unit.isMirror) why = "镜像无法被选中";
            else if (isPisces(unit)) why = "🌊 双鱼座无法被命中，不能作为转嫁目标";
            else if (unit.life <= 0 || unit.pendingRevive) why = "该单位已离场";
            showToast(trText(`❌ ${why}，请点击高亮的敌方单位；ESC 取消转移`, `❌ ${why}, please click a highlighted enemy unit; ESC to cancel the transfer`));
            return true;
        }
        addLog(trText(`🎯 ${wizard.cardName} 转嫁目标：${unit.cardName}`, `🎯 ${wizard.cardName} transfer target: ${unit.cardName}`));
        finishWizardTransfer(unit);
        return true;
    }
    // 取消转嫁（ESC / ❌取消按钮 / 点击无效区域）：本次攻击改按普通攻击结算
    function cancelWizardTransfer() {
        if (!gameState.awaitingWizardTransfer) return false;
        showToast(trText(`❌ 已取消转嫁，本次按普通攻击结算`, `❌ transfer cancelled, resolves as a normal attack`));
        finishWizardTransfer(null);
        return true;
    }
    // 强制中止（联机断开/重开对局）：静默解除等待，避免 performAttack 永久挂起
    function abortWizardTransfer() {
        if (!gameState || !gameState.awaitingWizardTransfer) return false;
        const resolve = wizardTransferResolver;
        wizardTransferResolver = null;
        gameState.awaitingWizardTransfer = false;
        gameState.wizardTransferUnitId = null;
        if (resolve) { try { resolve(null); } catch (e) { console.error('abortWizardTransfer resolve failed:', e); } }
        return true;
    }

    // ── 双鱼座不可被攻击：单体攻击/蓄力锁定统一拒绝入口（v18.91）──
    // 卡面「攻击对它无效，提示无法命中」+ 一般规则 2「双鱼座也不能被攻击」：
    // 单体攻击（通用普攻/骑士/双刀三刀/蓄力锁定/巫师转嫁）点双鱼座直接拒绝，不消耗攻击次数（与谄媚拦截同口径），
    // 高亮本就排除双鱼座，这里让点击/蓄力/干扰判定与高亮同源。
    // AOE 攻击者（掠影/银运/旋斧人/水瓶座/剑客/鞑靼/火神强化/大力士摔投）按格结算，
    // 点双鱼座所在格仍发起有效攻击——伤害由 applyDamageWithSource 咽喉统一免疫，不在此拒绝。
    const PISCES_AREA_ATTACKER_NAMES = ["掠影", "银运", "旋斧人", "水瓶座", "剑客", "鞑靼", "大力士", "燕隼"];
    function isPiscesAreaAttacker(attacker) {
        if (!attacker) return false;
        const n = attacker.cardName;
        return PISCES_AREA_ATTACKER_NAMES.indexOf(n) >= 0 || (n === "火神" && (attacker.fireGodBuffTurns || 0) > 0);
    }
    function rejectPiscesAttackTarget(attacker, target) {
        if (!isPisces(target)) return false;
        addLog(trText(`🌊 ${target.cardName} 无法被命中，${attacker.cardName} 的攻击无效！`, `🌊 ${target.cardName} cannot be hit, ${attacker.cardName}'s attack is invalid!`));
        showToast(trText(`🌊 无法命中${target.cardName}`, `🌊 cannot hit ${target.cardName}`));
        return true;
    }

    // ── 同格优先（就近原则）唯一口径（v18.93）──
    // 规则：单体攻击且攻击范围覆盖自身格时，与敌方同格就必须先打同格（与 UI 点击门禁、AI 目标选择共用本入口）。
    // 豁免：懒惰者（全场攻击）、掠影（无视就近）、蓄力锁定释放（_skipAutoCharge），以及
    // AOE / 格点类（双刀、三刀、水瓶座、剑客、旋斧人、银运、鞑靼、镜中人、双剑、龙兵、大力士、火神强化）——
    // 它们按各自范围结算，不受「同格优先」约束（与「AOE 不按单位做嘲讽强制」同一设计口径）。
    const SAME_CELL_PRIORITY_EXEMPT_NAMES = ["懒惰者", "掠影", "双刀", "三刀", "水瓶座", "剑客", "旋斧人", "银运", "鞑靼", "镜中人", "双剑", "龙兵", "大力士", "燕隼"];
    function sameCellPriorityUnit(attacker) {
        if (!attacker) return false;
        if (SAME_CELL_PRIORITY_EXEMPT_NAMES.indexOf(attacker.cardName) >= 0) return false;
        if (attacker.cardName === "火神" && (attacker.fireGodBuffTurns || 0) > 0) return false;  // 强化后普攻是 AOE
        return true;
    }
    function getSameCellAttackTargets(attacker) {
        if (!attacker || !gameState || !Array.isArray(gameState.units)) return [];
        return gameState.units.filter(u => u.side !== attacker.side && u.life > 0 && !u.isMirror && !u.pendingRevive
            && !isPisces(u) && u.row === attacker.row && u.col === attacker.col);
    }
    function mustAttackSameCellFirst(attacker) {
        if (!attacker) return false;
        if (attacker._skipAutoCharge) return false;  // 蓄力释放锁定目标必命中
        if (!sameCellPriorityUnit(attacker)) return false;
        return getSameCellAttackTargets(attacker).length > 0;
    }

    // 攻击主逻辑（修复，确保伤害正确）
    async function performAttack(attacker, targetUnit) {
        // 战斗反馈累计起点：本次攻击实际造成的伤害（主伤害 + 断脊/雷刃 + AOE 多目标），
        // 各分支的 toast / 日志统一从这里取数，避免「显示值」与「实际扣血」不一致
        beginAttackDamageAcc(attacker.id, targetUnit ? targetUnit.id : null);
        // 0攻单位不能攻击（统一规则：dmgValue 0 的单位无普攻能力）
        if (!hasAttackAbility(attacker)) { showToast(trText(`${attacker.cardName} 无攻击能力`, `${attacker.cardName} cannot attack`)); return false; }
        // 眩晕守卫：被眩晕单位不能攻击（覆盖所有攻击路径，含通用回退分支——懒惰者/愤怒者/猫等）
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stunned, cannot attack`)); return false; }
        // 修复（普遍现象）：攻击目标若是已死亡/待复活尸体（life<=0 或 pendingRevive），不产生伤害与攻击动作——防止点击尸体格/被技能残留选中而「攻击尸体」
        if (targetUnit && (targetUnit.life <= 0 || targetUnit.pendingRevive)) { return false; }
        // 色欲者·谄媚（v11.38）：被谄媚的敌方无法对带邪吻标记的友方造成任何伤害——普攻在此提前拦截（不消耗攻击次数），
        // 其余一切伤害方式（技能/AOE/秒杀/装备/机制）统一由 applyDamageWithSource 咽喉拦截
        // 注：k.side 是邪吻标记友方所属方（=色欲者方），与被谄媚的敌方 attacker.side 相反，故只按「目标是否带邪吻」判断
        if (targetUnit && isFlatterBlocked(attacker, targetUnit)) {
            addLog(trText(`🎭 ${attacker.cardName} 被谄媚，无法对带邪吻的 ${targetUnit.cardName} 造成任何伤害`, `🎭 ${attacker.cardName} is flattered, cannot deal any damage to kiss-marked ${targetUnit.cardName}`));
            showToast(trText(`🎭 谄媚生效！无法伤害邪吻目标`, `🎭 Flatter! cannot damage kiss-marked target`));
            renderUI();
            return false;
        }
        // 新手教程：仅当前步骤允许攻击时才放行
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('attack')) { tutorialBlock('攻击'); return false; }
        // 新手教程：攻击步骤同时锁定「指定攻击者 + 指定目标」
        if (typeof tutorialValidateAttack === 'function') {
            const tc = tutorialValidateAttack(attacker, targetUnit);
            if (!tc.ok) { showToast(trText(tc.reason, tc.reasonEn || tc.reason)); return false; }
        }
        // ── 装备：霜痕（v18.36 起首次命中即消耗，见 tryIceGripFreeze） ──
        // 机车党：蓄力中无法攻击
        if (attacker.motCharging) { showToast(trText(`🏍️ ${attacker.cardName} 蓄力中无法攻击`, `🏍️ ${attacker.cardName} while charging cannot attack`)); return false; }
        // 炽炎射手：蓄力中无法攻击
        if (attacker.blazeCharging) { showToast(trText(`🔥 ${attacker.cardName} 蓄力中无法攻击`, `🔥 ${attacker.cardName} while charging cannot attack`)); return false; }
        // 琴魔：蓄力中或蓄力完成回合无法攻击
        if (attacker.qinmoCharging) { showToast(trText(`🎵 ${attacker.cardName} 蓄力中无法攻击`, `🎵 ${attacker.cardName} while charging cannot attack`)); return false; }
        if (attacker.qinmoReleaseTurn) { showToast(trText(`🎵 ${attacker.cardName} 蓄力完成的我方回合无法攻击`, `🎵 ${attacker.cardName} charge complete turn cannot attack`)); return false; }
        // 重置雷刃本回合（本次攻击）触发标记
        attacker._lightningTriggered = false;
        // 苍鹰之羽：每回合第一次普通攻击必中
        attacker._guaranteedAttack = false;
        if (attacker.equipmentId === 'eagleFeather' && !attacker.eagleFeatherFirstAttackUsed) {
            attacker._guaranteedAttack = true;
            attacker.eagleFeatherFirstAttackUsed = true;
        }
        // 检查弱化效果：造成的伤害无效（整个回合内所有攻击都无效，回合结束时才清除）
        // 注意：被弱化不代表不能进行蓄力（斧兵/弩手/重斧兵/双剑仍可触发蓄力）
        const isChargeTriggerUnit = ["斧兵", "弩手", "重斧兵", "双剑"].includes(attacker.cardName);
        if (attacker.weakenedTurns > 0 && !isChargeTriggerUnit) {
            addLog(trText(`${attacker.cardName} 被弱化，本回合造成的伤害无效！`, `${attacker.cardName} was weakened, this turn deals of damage is negated!`));
            showToast(trText(`📉 ${attacker.cardName} 伤害无效`, `📉 ${attacker.cardName} damage is negated`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return false;
        }
        // 标枪手：有强化普攻时不能普通攻击，必须使用突刺
        if (attacker.cardName === "标枪手" && (attacker.spearmanCharges || 0) > 0) {
            showToast(trText(`🔱 ${attacker.cardName} 有强化普攻，请使用突刺`, `🔱 ${attacker.cardName} has empower basic attack, please use thrust`));
            return false;
        }
        // v18.93：同格优先（就近原则）唯一校验点——放在所有普攻分支之前，确保骑士/重斧兵等提前分支同样受约束。
        // 与敌方重合时必须先打同格；豁免（懒惰者/掠影/蓄力释放/AOE 与格点类）由 mustAttackSameCellFirst 统一判定。
        if (targetUnit && !(targetUnit.row === attacker.row && targetUnit.col === attacker.col)
            && typeof mustAttackSameCellFirst === 'function' && mustAttackSameCellFirst(attacker)) {
            showToast(trText(`与敌方重合，必须先攻击同格的敌方（就近原则）`, `overlapping an enemy, must attack the same-cell enemy first (nearest rule)`));
            return false;
        }
        // v19.1：斩杀线预判——攻击前用 v19.0 的只读预览记录「本次攻击预估必死」的目标。
        // 只有该目标在本次伤害链中真的死亡，battle-death 才会兑现斩杀仪式；被护盾/替伤/护身符救下则不触发。
        // 这里只写两个展示用临时字段，不参与伤害/回合/战报/协议。
        // v19.5：先清掉上一次攻击遗留的预判（被拒绝/被救下的攻击不会走到伤害链尾清理），
        // 避免旧预判泄漏到后续技能击杀造成斩杀仪式误触发。纯展示字段，不影响伤害/结算/战报。
        for (const _u of gameState.units) { _u._executePending = null; _u._executePendingHit = false; }
        if (targetUnit) {
            try {
                const lethalNow = (typeof isLethalAttackTarget === 'function') && isLethalAttackTarget(attacker, targetUnit);
                if (lethalNow) {
                    targetUnit._executePending = { attackerId: attacker.id };
                    targetUnit._executePendingHit = false;
                } else {
                    targetUnit._executePending = null;
                    targetUnit._executePendingHit = false;
                }
            } catch (e) { targetUnit._executePending = null; targetUnit._executePendingHit = false; }
        }
        if (attacker.cardName === "大力士") {
            return performHerculesAttack(attacker, targetUnit);
        }
        if (attacker.cardName === "燕隼") {
            return performYanSunAttack(attacker, targetUnit);
        }
        if (attacker.cardName === "掠影") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const forward = getForwardDelta(attacker.side);
            let distance = (actualTarget.row - attacker.row) * forward;
            if (distance < 0 || distance > attacker.range) { showToast(trText(`攻击距离不够 (范围${attacker.range})`, `attack out of range (range ${attacker.range} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击本列敌人`, `can only attack this column enemy`)); return false; }
            // 不可攻击敌方城池及其内的敌方
            const enemyBaseRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
            if (actualTarget.row === enemyBaseRow) { showToast(trText(`掠影不可攻击敌方城池及其内的敌方`, `Passing Shadow cannot attack enemy castle and its within of enemy`)); return false; }
            // 先确认目标格有敌人（位移前检查原目标格或同格）
            const targetRow = actualTarget.row, targetCol = actualTarget.col;
            const isSameCell = attacker.row === targetRow && attacker.col === targetCol;
            const enemiesAtTarget = getUnitsAt(targetRow, targetCol).filter(u => u.side !== attacker.side);
            if (enemiesAtTarget.length === 0) { showToast(trText(`目标位置没有敌方单位`, `target position no enemy unit`)); return false; }
            // 位移到目标格（已在同格则不动），需检查目标格友方上限
            if (!isSameCell) {
                if (attacker.shaLinBindTurn > 0) {
                    addLog(trText(`🪞 ${attacker.cardName} 被定身，无法位移至目标格，但仍可攻击`, `🪞 ${attacker.cardName} was rooted, cannot displace to target tile, but can still attack`));
                } else {
                    if (!canAddUnit(targetRow, targetCol, attacker.side)) {
                        showToast(trText(`目标格我方已满，无法位移`, `target tile is full, cannot displace`)); return false;
                    }
                    attacker.row = targetRow;
                    attacker.col = targetCol;
                    if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(attacker);  // 被驮友方位移→飞马座跟随
                    if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(attacker);  // 飞马座位移→被驮友方跟随
                    addLog(trText(`🗡️ ${attacker.cardName} 位移至 ${ROW_NAMES[targetRow]}${COLS[targetCol]}`, `🗡️ ${attacker.cardName} displace to ${ROW_NAMES[targetRow]} ${COLS[targetCol]}`));
                    applyShaLinCellBinding(attacker);
                }
            }
            // AOE：对目标格所有敌人造成伤害（定身时未位移，仍按目标格结算而非原格）
            const aoeRow = isSameCell || attacker.shaLinBindTurn <= 0 ? attacker.row : targetRow;
            const aoeCol = isSameCell || attacker.shaLinBindTurn <= 0 ? attacker.col : targetCol;
            const allTargets = getUnitsAt(aoeRow, aoeCol).filter(u => u.side !== attacker.side);
            if (allTargets.length === 0) { showToast(trText(`目标格没有敌方单位`, `target tile no enemy unit`)); return false; }
            // 循环外计算一次性加成（掠影自身伤害计算后叠加）
            const shadowBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            let baseBonus = 0;
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) baseBonus += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, shadowBonusType)) { baseBonus += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            const shouldDouble = attacker.nextAttackDouble && canApplyBonus(attacker, shadowBonusType);
            if (shouldDouble) attacker.nextAttackDouble = false;
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段。
            // v16.73：掠影按「造成伤害的位置」判定光环（位移后=目标格；被定身未位移时伤害仍落在目标格）。
            baseBonus += applyBasicAttackFixedBonuses(attacker, 0, shadowBonusType, true, { row: aoeRow, col: aoeCol });
            let totalDmg = 0;
            for (let t of allTargets) {
                // 先计算掠影自身伤害：1 + round(已损生命×50%)
                let dmg = attacker.dmgValue;
                const maxLife = t.maxLife || CARD_LIBRARY.find(c => c.name === t.cardName)?.life || t.life;
                const lostLife = maxLife - t.life;
                if (lostLife > 0) {
                    dmg += Math.round(lostLife * 0.5);
                }
                // 再在合并伤害上叠加外部增伤
                dmg += baseBonus;
                // nextAttackDouble：翻倍最终总伤害
                if (shouldDouble) dmg *= 2;
                addLog(trText(`🗡️ ${attacker.cardName} 对 ${t.cardName} 造成 ${dmg} 物伤（基础1 + 已损${lostLife}×50% = ${Math.round(lostLife * 0.5)} + 增伤${baseBonus}${shouldDouble ? ' ×2' : ''}）`, `🗡️ ${attacker.cardName} to ${t.cardName} deals ${dmg} physical damage (base 1 + lost ${lostLife} ×50% = ${Math.round(lostLife * 0.5)} + bonus damage ${baseBonus} ${shouldDouble ? ' ×2' : ''} )`));
                await applyDamageWithSource(t, dmg, attacker);
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量（含盟誓/凝血/派生等修正）
            addLog(trText(`🗡️ ${attacker.cardName} 范围攻击 ${allTargets.length} 个敌人，总伤害 ${totalDmg}`, `🗡️ ${attacker.cardName} area attack ${allTargets.length} enemy, total damage ${totalDmg}`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return true;
        }
        if (attacker.cardName === "芭蕾舞者") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (!actualTarget || actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;
            const forward = getForwardDelta(attacker.side);
            const distance = (actualTarget.row - attacker.row) * forward;
            if (distance < 0 || distance > attacker.range) { showToast(trText(`攻击距离不够 (范围${attacker.range})`, `attack out of range (range ${attacker.range} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            const isCrit = Math.random() < 0.4;
            let dmg = attacker.dmgValue;
            if (isCrit) {
                dmg *= 2;
                addLog(trText(`🩰 ${attacker.cardName} 触发暴击，伤害翻倍！`, `🩰 ${attacker.cardName} triggers critical, damage doubles!`));
            }
            await applyDamageWithSource(actualTarget, dmg, attacker);
            if (!gameState.attackedEnemyIds.includes(actualTarget.id)) gameState.attackedEnemyIds.push(actualTarget.id);
            attacker.attacksLeftThisTurn--;
            renderUI();
            return true;
        }
        if (attacker.cardName === "银运") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const forward = getForwardDelta(attacker.side);
            let distance = (actualTarget.row - attacker.row) * forward;
            // 银运可攻击同格敌人（distance=0：与敌方重合时贴脸攻击）；负距离（身后）拒绝
            if (distance < 0 || distance > attacker.range) { showToast(trText(`攻击距离不够 (范围${attacker.range})`, `attack out of range (range ${attacker.range} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            // AOE：命中目标格所有敌人
            const allTargets = getUnitsAt(actualTarget.row, actualTarget.col).filter(u => u.side !== attacker.side);
            if (allTargets.length === 0) { showToast(trText(`目标格没有敌方单位`, `target tile no enemy unit`)); return false; }
            // 先计算这回合是否暴击，统一对所有目标生效
            const isCrit = Math.random() < 0.5;
            if (isCrit) addLog(trText(`${attacker.cardName} 触发暴击，伤害翻倍！`, `${attacker.cardName} triggers critical, damage doubles!`));
            let totalDmg = 0;
            // 一次性加成在循环外计算一次，对所有目标生效（与旋斧人/火神/掠影一致）
            const luckyBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            let baseBonus = 0;
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) baseBonus += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, luckyBonusType)) { baseBonus += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            const shouldDouble = attacker.nextAttackDouble && canApplyBonus(attacker, luckyBonusType);
            if (shouldDouble) attacker.nextAttackDouble = false;
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            baseBonus += applyBasicAttackFixedBonuses(attacker, 0, luckyBonusType, true);
            for (let t of allTargets) {
                let dmg = attacker.dmgValue;
                if (isCrit) dmg *= 2;
                dmg += baseBonus;
                if (shouldDouble) dmg *= 2;
                await applyDamageWithSource(t, dmg, attacker);
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量
            addLog(trText(`${attacker.cardName} 范围攻击 ${allTargets.length} 个敌人，总伤害 ${totalDmg}`, `${attacker.cardName} area attack ${allTargets.length} enemy, total damage ${totalDmg}`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return true;
        }
        if (attacker.cardName === "骑士") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;  // v18.91：双鱼座不可被攻击（嘲讽 redirect 之后判定）
            const forward = getForwardDelta(attacker.side);
            let distance = (actualTarget.row - attacker.row) * forward;
            if (distance < 0 || distance > attacker.range) { showToast(trText(`攻击距离不够 (范围${attacker.range})`, `attack out of range (range ${attacker.range} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            let dmg = attacker.dmgValue;
            const knightBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, knightBonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, knightBonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, knightBonusType, true);
            await applyDamageWithSource(actualTarget, dmg, attacker, false);
            attacker.attacksLeftThisTurn--;
            // 追刃：记录被攻击的敌方单位
            if (!gameState.attackedEnemyIds.includes(actualTarget.id)) gameState.attackedEnemyIds.push(actualTarget.id);
            const knightShownDmg = takeAttackDamageAcc();  // 本次攻击实际扣血总量
            showToast(trText(`⚔️ ${attacker.cardName} 攻击造成 ${knightShownDmg} 伤害`, `⚔️ ${attacker.cardName} attack deals ${knightShownDmg} damage`));
            renderUI();
            return true;
        }
        // 双刀/三刀：每回合多次攻击，可攻击前方横行3格内任意敌方
        if (attacker.cardName === "双刀" || attacker.cardName === "三刀") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 本回合攻击次数已用完`, `${attacker.cardName} this turn attack count exhausted`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;  // v18.91：双鱼座不可被攻击
            const forward = getForwardDelta(attacker.side);
            const frontRow = attacker.row + forward;
            if (actualTarget.row !== frontRow) { showToast(trText(`只能攻击前方横行的敌人`, `can only attack front row of enemy`)); return false; }
            let dmg = attacker.dmgValue;
            const twinBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) { dmg += attacker.tempAttackBonus; addLog(trText(`${attacker.cardName} 受到鼓手鼓舞，伤害+${attacker.tempAttackBonus}！`, `${attacker.cardName} takes Drummer inspire, damage + ${attacker.tempAttackBonus} !`)); }
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, twinBonusType)) { dmg += attacker.nextAttackBonus; addLog(trText(`${attacker.cardName} 受到祭献加成，伤害+${attacker.nextAttackBonus}！`, `${attacker.cardName} takes sacrifice bonus, damage + ${attacker.nextAttackBonus} !`)); attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, twinBonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; addLog(trText(`${attacker.cardName} 触发酒类强化，伤害翻倍至 ${dmg}！`, `${attacker.cardName} triggers wine empower, damage doubled to ${dmg} !`)); }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, twinBonusType, true);
            await applyDamageWithSource(actualTarget, dmg, attacker);
            attacker.attacksLeftThisTurn--;
            if (!gameState.attackedEnemyIds.includes(actualTarget.id)) gameState.attackedEnemyIds.push(actualTarget.id);
            const dualShownDmg = takeAttackDamageAcc();  // 本次攻击实际扣血总量
            showToast(trText(`⚔️ ${attacker.cardName} 攻击 ${actualTarget.cardName} 造成 ${dualShownDmg} 伤害（剩余${attacker.attacksLeftThisTurn}次）`, `⚔️ ${attacker.cardName} attack ${actualTarget.cardName} deals ${dualShownDmg} damage (left ${attacker.attacksLeftThisTurn} time)`));
            renderUI();
            return true;
        }
        // 旋斧人：自身九宫格AOE（正常攻击流程，点九宫格内任意敌人触发）
        if (attacker.cardName === "旋斧人") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const dr0 = Math.abs(actualTarget.row - attacker.row);
            const dc0 = Math.abs(actualTarget.col - attacker.col);
            if (dr0 > 1 || dc0 > 1) { showToast(trText(`旋斧人只能攻击自身九宫格内的敌人`, `Axe Spinner can only attack itself within a 3x3 area of enemy`)); return false; }
            let dmg = attacker.dmgValue;
            const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
            const allTargets = gameState.units.filter(u => u.side !== attacker.side && u.life > 0 && !u.isMirror && Math.abs(u.row - attacker.row) <= 1 && Math.abs(u.col - attacker.col) <= 1);
            let totalDmg = 0;
            for (let t of allTargets) {
                await applyDamageWithSource(t, dmg, attacker);
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量
            addLog(trText(`${attacker.cardName} 九宫格范围攻击 ${allTargets.length} 个敌人，总伤害 ${totalDmg}`, `${attacker.cardName} 3x3 area attack ${allTargets.length} enemy, total damage ${totalDmg}`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return true;
        }
        if (attacker.superCharging) {
            showToast(trText(`${attacker.cardName} 处于超级蓄力中，无法普通攻击`, `${attacker.cardName} is in super while charging, cannot basic attack`));
            return false;
        }
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
        // 斧兵/弩手：点击攻击时自动蓄力（蓄力1回合，下回合自动攻击）
        // _skipAutoCharge 标志用于蓄力释放时跳过自动蓄力，避免重复蓄力无法造成伤害
        if (!attacker._skipAutoCharge && (attacker.cardName === "斧兵" || attacker.cardName === "弩手")) {
            return await autoChargeAttack(attacker, targetUnit);
        }
        // 重斧兵：点击攻击时自动超级蓄力（蓄力2回合，霸体免疫控制，下下回合自动攻击）
        if (!attacker._skipAutoCharge && attacker.cardName === "重斧兵") {
            return await autoSuperChargeAttack(attacker, targetUnit);
        }
        // 双剑（v16.37）：不可点击敌人普通攻击——攻击按钮选格蓄力（镜中人式交互），见 ui.js/startDualswordCharge
        if (attacker.cardName === "双剑") {
            showToast(trText(`双剑请使用攻击按钮选择要横扫的格子`, `Twin Swords please use the attack button to choose sweep tiles`));
            return false;
        }
        if (attacker.cardName === "大力士") {
            showToast(trText(`${attacker.cardName} 无法普通攻击，请使用技能蓄力`, `${attacker.cardName} cannot basic attack, please use skill charge`));
            return false;
        }
        // 火神强化后：普通攻击变为AOE，命中目标格所有敌人
        if (attacker.cardName === "火神" && (attacker.fireGodBuffTurns || 0) > 0) {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const forward = getForwardDelta(attacker.side);
            let distance = (actualTarget.row - attacker.row) * forward;
            // 火神强化后攻击范围为正前方3格（同列）
            if (distance < 1 || distance > 3) { showToast(trText(`攻击距离不够 (强化范围3)`, `attack out of range (empowered range 3)`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            // 强化后普通攻击变为AOE：对攻击范围内（正前方3格）所有敌人造成伤害，可越过中间敌人
            const allTargets = gameState.units.filter(u => {
                if (u.side === attacker.side || u.life <= 0 || u.col !== attacker.col) return false;
                const rel = (u.row - attacker.row) * forward;
                return rel >= 1 && rel <= 3;
            });
            if (allTargets.length === 0) { showToast(trText(`目标列没有敌方单位`, `target column no enemy unit`)); return false; }
            let dmg = attacker.dmgValue;
            const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
            let totalDmg = 0;
            for (let t of allTargets) {
                await applyDamageWithSource(t, dmg, attacker);
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量
            addLog(trText(`🔥 ${attacker.cardName} 竖排范围攻击正前方 ${allTargets.length} 个敌人，总伤害 ${totalDmg}`, `🔥 ${attacker.cardName} column area attack ${allTargets.length} enemies ahead, total damage ${totalDmg}`));
            attacker.attacksLeftThisTurn--;
            renderUI();
            return true;
        }
        // 水瓶座：攻击范围为正前方一整行（3格）；被攻击的敌方下回合不能使用技能
        if (attacker.cardName === "水瓶座") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const forward = getForwardDelta(attacker.side);
            const frontRow = attacker.row + forward;
            if (frontRow < 0 || frontRow > 4) { showToast(trText(`前一横行超出棋盘`, `front row out of board`)); return false; }
            if (actualTarget.row !== frontRow) { showToast(trText(`只能攻击前一横行`, `can only attack the front row`)); return false; }
            // 对前一横行（3格）所有敌方造成伤害并沉默（AOE）
            const allTargets = gameState.units.filter(u => u.side !== attacker.side && u.life > 0 && u.row === frontRow);
            if (allTargets.length === 0) { showToast(trText(`前一横行没有敌方单位`, `no enemy in the front row`)); return false; }
            let dmg = attacker.dmgValue;
            const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) { dmg += attacker.tempAttackBonus; }  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
            let totalDmg = 0;
            for (const t of allTargets) {
                await applyDamageWithSource(t, dmg, attacker);
                totalDmg += dmg;
                if (gameState.units.some(u => u.id === t.id)) {
                    if (isPisces(t)) { /* v18.91：双鱼座无法被命中——伤害已免疫，技能封锁也不施加 */ }
                    else if (t.virgoBlessed) { addLog(trText(`♍ ${t.cardName} 圣盾霸体免疫技能封锁！`, `♍ ${t.cardName} Virgo super armor immune to skill lock!`)); }
                    else { t.aquariusSkillBlocked = true; }  // 全部沉默：下回合不能使用技能
                }
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量
            addLog(trText(`🌊 ${attacker.cardName} 对前一横行 ${allTargets.length} 个敌人造成 ${totalDmg} 伤害并封锁其技能`, `🌊 ${attacker.cardName} deals ${totalDmg} damage to ${allTargets.length} enemies in the front row and locks their skills`));
            attacker.attacksLeftThisTurn--;
            showToast(trText(`🌊 ${attacker.cardName} 横扫前一横行！`, `🌊 ${attacker.cardName} sweeps the front row!`));
            renderUI();
            return true;
        }
        // 剑客：AOE攻击，对所在格及正前方同列range格内所有敌人造成伤害（无遮挡限制）
        if (attacker.cardName === "剑客") {
            if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击`, `${attacker.cardName} stun cannot attack`)); return false; }
            if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`${attacker.cardName} 已经攻击过`, `${attacker.cardName} has already attacked`)); return false; }
            let actualTarget = enforceAttackTarget(attacker, targetUnit);
            if (actualTarget.side === attacker.side) { showToast(trText(`只能攻击敌方单位`, `can only attack enemy unit`)); return false; }
            const forward = getForwardDelta(attacker.side);
            let distance = (actualTarget.row - attacker.row) * forward;
            if (distance < 0 || distance > attacker.range) { showToast(trText(`攻击距离不够 (范围${attacker.range})`, `attack out of range (range ${attacker.range} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
            // AOE：命中所在格及正前方同列0~range格内所有敌人（v18.95 起包含自身所在格）
            const allTargets = gameState.units.filter(u => {
                if (u.side === attacker.side || u.life <= 0 || u.col !== attacker.col) return false;
                const rel = (u.row - attacker.row) * forward;
                return rel >= 0 && rel <= attacker.range;
            });
            if (allTargets.length === 0) { showToast(trText(`攻击范围内没有敌方单位`, `Attack Range within no enemy unit`)); return false; }
            let dmg = attacker.dmgValue;
            const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
            if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
            // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
            dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
            let totalDmg = 0;
            for (let t of allTargets) {
                await applyDamageWithSource(t, dmg, attacker);
                if (!gameState.attackedEnemyIds.includes(t.id)) gameState.attackedEnemyIds.push(t.id);
            }
            totalDmg = takeAttackDamageAcc();  // 实际扣血总量
            addLog(trText(`🗡️ ${attacker.cardName} 范围攻击 ${allTargets.length} 个敌人，总伤害 ${totalDmg}（范围${attacker.range}）`, `🗡️ ${attacker.cardName} area attack ${allTargets.length} enemy, total damage ${totalDmg} (range ${attacker.range} )`));
            attacker.attacksLeftThisTurn--;
            showToast(trText(`🗡️ ${attacker.cardName} 范围攻击造成 ${totalDmg} 点伤害`, `🗡️ ${attacker.cardName} area attack deals ${totalDmg} damage`));
            renderUI();
            return true;
        }
        let actualTarget = enforceAttackTarget(attacker, targetUnit);
        // v18.91：双鱼座不可被攻击——通用单体路径（含懒惰者全场攻击）在嘲讽 redirect 之后拒绝，不消耗攻击次数。
        // AOE 分支（剑客/水瓶座/鞑靼/掠影/银运/旋斧人/火神强化）已在上方各自 return，按格结算不受影响。
        if (rejectPiscesAttackTarget(attacker, actualTarget)) return false;
        const forward = getForwardDelta(attacker.side);
        const effRange = attacker.cardName === "天秤座" ? getTianchengRange(attacker) : attacker.range;
        // 懒惰者被动：攻击范围为全场任一敌方（无视射程/同列/就近阻挡）
        const lazyFullField = attacker.cardName === "懒惰者";
        let distance = (actualTarget.row - attacker.row) * forward;
        // 蓄力释放（_skipAutoCharge）：锁定目标必命中，跳过射程/同列/就近校验（目标消失已在 resolve 中处理）
        if (!lazyFullField && !attacker._skipAutoCharge) {
            if (distance < 0 || distance > effRange) { showToast(trText(`攻击距离不够 (范围${effRange})`, `attack out of range (range ${effRange} )`)); return false; }
            if (actualTarget.col !== attacker.col) { showToast(trText(`只能攻击正前方同列敌人`, `can only attack directly in front same column enemy`)); return false; }
        }
        // 修复：一般情况下只能攻击距离最近的单位（中间有更近的敌方单位时不可跳过），掠影/懒惰者无视就近原则
        // 蓄力释放（_skipAutoCharge）：锁定目标必命中——不因目标被位移出范围/被更近敌人阻挡而失败（目标消失已在 resolve 中处理）
        if (!attacker._skipAutoCharge && attacker.cardName !== "掠影" && !lazyFullField) {
            const isSameCell = actualTarget.row === attacker.row && actualTarget.col === attacker.col;
            if (!isSameCell) {
                let nearestRow = attacker.row + forward;
                // v16.63：就近原则排除双鱼座（不可选中）——与真实敌人同格时不抢目标、挡在中间时也不算阻挡
                const nearerEnemy = gameState.units.find(u => u.col === attacker.col && u.side !== attacker.side && u.row === nearestRow && !isPisces(u));
                if (!nearerEnemy || nearerEnemy.id !== actualTarget.id) {
                    let blocked = false;
                    for (let r = nearestRow; r !== actualTarget.row; r += forward) {
                        if (gameState.units.some(u => u.col === attacker.col && u.row === r && u.side !== attacker.side && !isPisces(u))) { blocked = true; break; }
                    }
                    if (blocked) { showToast(trText(`有更近的敌人挡在前面，无法攻击${actualTarget.cardName}`, `a closer enemy blocks the way, cannot attack ${actualTarget.cardName}`)); return false; }
                }
            }
        }
        
        // 鞑靼·铳枪：同列「所在格 + 正前方两格」AOE（伤害 2 / 2 / 1）；属非特殊攻击范围，不套用就近阻挡
        // v16.15：三段**各自独立结算攻击侧加成**（2/2/1 遇 +1 → 3/3/2），不再只吃伤害链内的星痕/妖刀/凝血。
        if (attacker.cardName === "鞑靼") {
            const tatarFwd = getForwardDelta(attacker.side);
            const tatarBase = Math.max(0, attacker.dmgValue || 0);  // 铳枪分段：所在格/前方第一格 = 攻击力，前方第二格 = 攻击力-1
            const tatarBaseRows = [[attacker.row, tatarBase], [attacker.row + tatarFwd, tatarBase], [attacker.row + tatarFwd * 2, Math.max(0, tatarBase - 1)]].filter(([r]) => r >= 0 && r <= 4);
            const hasEnemy = tatarBaseRows.some(([r]) => gameState.units.some(u => u.side !== attacker.side && u.life > 0 && u.row === r && u.col === attacker.col && !u.isMirror));
            if (!hasEnemy) { showToast(trText(`铳枪范围内没有敌方单位`, `no enemy in blunderbuss range`)); return false; }
            if (actualTarget.col !== attacker.col || !tatarBaseRows.some(([r]) => r === actualTarget.row)) { showToast(trText(`铳枪只能攻击同列的所在格与正前方两格`, `Tatar can only attack its own cell and the two cells ahead in the same column`)); return false; }
            const tatarBonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
            // 与通用普攻路径同序：鼓舞 → 祭献 +1 → 酒类翻倍 → 爱妃光环 → 反击增伤 → 炽炎加成。
            // 一次性加成（祭献/酒）只消费一次，但**作用于每一段**（每段独立计算）；光环/反击等同样每段各 +1。
            let tatarFlatBonus = 0;
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) {
                tatarFlatBonus += attacker.tempAttackBonus;
                addLog(trText(`${attacker.cardName} 受到鼓手鼓舞，铳枪每段伤害+${attacker.tempAttackBonus}！`, `${attacker.cardName} takes Drummer inspire, each blunderbuss segment damage + ${attacker.tempAttackBonus} !`));
            }
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, tatarBonusType)) {
                tatarFlatBonus += attacker.nextAttackBonus;
                addLog(trText(`${attacker.cardName} 受到祭献加成，铳枪每段伤害+${attacker.nextAttackBonus}！`, `${attacker.cardName} takes sacrifice bonus, each blunderbuss segment damage + ${attacker.nextAttackBonus} !`));
                attacker.nextAttackBonus = 0;
            }
            let tatarDouble = false;
            if (attacker.nextAttackDouble && canApplyBonus(attacker, tatarBonusType)) {
                tatarDouble = true;
                attacker.nextAttackDouble = false;
                addLog(trText(`${attacker.cardName} 触发酒类强化，铳枪每段伤害翻倍！`, `${attacker.cardName} triggers wine empower, each blunderbuss segment damage doubled!`));
            }
            let tatarExtraBonus = 0;
            const { bonus: tatarAifeiBonus, sources: tatarAifeiSources } = applyAifeiAura(attacker, true, attacker.dmgType);
            if (tatarAifeiBonus > 0 && canApplyBonus(attacker, tatarBonusType)) {
                tatarExtraBonus += tatarAifeiBonus;
                // 助攻埋点（被动增益）：爱妃光环实际加成到铳枪
                if (typeof recordAssistEvent === 'function') {
                    for (const src of (tatarAifeiSources || [])) recordAssistEvent('buff', src, attacker);
                }
            }
            if ((attacker.counterBonus || 0) > 0) {
                tatarExtraBonus += attacker.counterBonus;
                addLog(trText(`🔺 ${attacker.cardName} 触发反击增伤 +${attacker.counterBonus}（铳枪每段各加）！`, `🔺 ${attacker.cardName} triggers counter bonus damage + ${attacker.counterBonus} (each blunderbuss segment) !`));
                attacker.counterBonus = 0;
            }
            if ((attacker.blazeBonusDmg || 0) > 0 && canApplyBonus(attacker, tatarBonusType)) tatarExtraBonus += attacker.blazeBonusDmg;
            // 每段最终攻击力：基础段值 + 同享加成 →（酒类）翻倍 → + 光环/反击类加成（与通用普攻结算顺序一致）
            const tatarSegmentDmg = (baseSeg) => {
                let d = baseSeg + tatarFlatBonus;
                if (tatarDouble) d *= 2;
                return Math.max(0, d + tatarExtraBonus);
            };
            const tatarRows = tatarBaseRows.map(([r, baseSeg]) => [r, tatarSegmentDmg(baseSeg)]);
            let tatarHits = 0;
            for (const [r, tatarDmg] of tatarRows) {
                const list = gameState.units.filter(u => u.side !== attacker.side && u.life > 0 && u.row === r && u.col === attacker.col && !u.isMirror);
                for (const e of list) {
                    if (e.life <= 0) continue;
                    await applyDamageWithSource(e, tatarDmg, attacker, false, "⚔️");
                    if (typeof tatarGainShield === 'function') tatarGainShield(attacker, tatarDmg);
                    if (!gameState.attackedEnemyIds.includes(e.id)) gameState.attackedEnemyIds.push(e.id);
                    tatarHits++;
                }
            }
            attacker.attacksLeftThisTurn--;
            const tatarDmgText = tatarRows.map(([, d]) => d).join('/');
            const tatarTotalDmg = takeAttackDamageAcc();  // 实际攻击输出（含伤害链内的星痕/妖刀/凝血等逐段修正）
            addLog(trText(`🐗 ${attacker.cardName} 铳枪范围攻击：命中 ${tatarHits} 个敌人（攻击力 ${tatarDmgText}，实际总伤害 ${tatarTotalDmg}；每段独立结算加成）`, `🐗 ${attacker.cardName} blunderbuss area attack hits ${tatarHits} enemies (attack power ${tatarDmgText}, actual total damage ${tatarTotalDmg}; each segment applies bonuses separately)`));
            renderUI();
            return true;
        }
        if (attacker.cardName === "巫师") {
            const wantTransfer = await showConfirm(trText("是否将本次伤害转移到敌方场上任意单位？（不可抵挡）", 'Transfer this damage to any enemy unit on the board? (Unblockable)'));
            if (wantTransfer) {
                // v16.81：显眼包嘲讽——转嫁是「敌方场上任一单位」的全场单目标选择，敌方任何存活显眼包都够得着，
                // 因此可选目标只剩显眼包（高亮/点击/AI 共用 getWizardTransferTargets）。
                const transferTaunters = getWizardTransferTaunters(attacker);
                // v16.80：列表弹窗已删除——AI 自动选（血量最低，与旧 aiChoice 同口径），人类改为「高亮 + 地图点击」。
                const transferTarget = aiActing ? pickWizardTransferAiTarget(attacker) : await chooseWizardTransferTarget(attacker);
                // 等待点击期间对局可能被重开/断线/结算：施法者已离场或对局已结束时直接放弃本次攻击，避免对失效对象继续结算
                if (gameEndFinalized || !gameState.units.includes(attacker)) { renderUI(); return false; }
                if (transferTarget && transferTarget.life > 0 && gameState.units.some(u => u.id === transferTarget.id)) {
                    // v16.81：嘲讽真实生效时才记战报/计分（日志真实性）——攻击目标本身已被强制到同一显眼包时不再重复记账
                    if (transferTaunters.some(t => t.id === transferTarget.id) && (!actualTarget || actualTarget.id !== transferTarget.id)) {
                        addLog(trText(`🎭 显眼包 ${transferTarget.cardName} 嘲讽生效，${attacker.cardName} 的转嫁伤害只能落在显眼包身上！`, `🎭 Showboat ${transferTarget.cardName} taunts: ${attacker.cardName} of transfer damage can only land on the Showboat!`));
                        statAdd(transferTarget.side, 'tauntEffective', 1);
                        showToast(trText(`🎭 嘲讽!转嫁目标锁定显眼包`, `🎭 taunt! transfer target locked to Showboat`));
                    }
                    let dmg = attacker.dmgValue;
                    const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
                    if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
                    if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
                    if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
                    // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段
                    dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
                    await applyDamageWithSource(transferTarget, dmg, attacker, true);
                    attacker.attacksLeftThisTurn--;
                    renderUI();
                    return true;
                }
            }
        }
        let dmg = attacker.dmgValue;
        const bonusType = attacker.dmgType === "⚔️" ? 'physical' : 'magic';
        // 懒惰者被动：蓄力法伤——攻击时法伤 = 1 + 蓄力层数（上限3）；攻击后蓄力清零
        if (attacker.cardName === "懒惰者") {
            dmg = 1 + Math.min(3, (attacker.lazyCharge || 0));
            addLog(trText(`🦥 ${attacker.cardName} 蓄力法伤：${dmg}（蓄力${attacker.lazyCharge||0}层）`, `🦥 ${attacker.cardName} lazy magic: ${dmg} (charge ${attacker.lazyCharge||0})`));
        }
        // 双鱼座：固定伤害为1点（不吃任何增伤）
        if (attacker.cardName === "双鱼座") {
            dmg = 1;
        } else if (!isTrueDamageAttacker(attacker)) {  // 真伤（戟兵/猫/🔪）不吃任何攻击侧加成
        if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) { dmg += attacker.tempAttackBonus; addLog(trText(`${attacker.cardName} 受到鼓手鼓舞，伤害+${attacker.tempAttackBonus}！`, `${attacker.cardName} takes Drummer inspire, damage + ${attacker.tempAttackBonus} !`)); }  // 鼓手鼓舞：物伤/法伤均生效
        if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; addLog(trText(`${attacker.cardName} 受到祭献加成，伤害+${attacker.nextAttackBonus}！`, `${attacker.cardName} takes sacrifice bonus, damage + ${attacker.nextAttackBonus} !`)); attacker.nextAttackBonus = 0; }
        if (attacker.cardName === "士兵" && attacker.firstAttackBonus && !attacker.bonusUsed && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.bonusUsed = true; addLog(trText(`${attacker.cardName} 发动首次攻击强化，伤害提升至 ${dmg}！`, `${attacker.cardName} triggers first time attack empower, damage boosted to ${dmg} !`)); }
        if (attacker.nextAttackDouble && canApplyWineDouble(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; addLog(trText(`${attacker.cardName} 触发酒类强化，伤害翻倍至 ${dmg}！`, `${attacker.cardName} triggers wine empower, damage doubled to ${dmg} !`)); }
        // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段（本函数即通用归口，其它普攻分支同源）
        dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, true);
        // 炮手·炮击蓄势：连续攻击累计的固定伤害加成（+1/层，上限+4；不受酒类翻倍影响）
        if (attacker.cardName === "炮手") dmg += Math.min(4, attacker.gunnerBonus || 0);
        }  // 结束非双鱼座/真伤的增伤分支
        // v16.69：真伤攻击也可吃调酒师送酒的「下次攻击×2」（其余攻击侧加成仍被 isTrueDamageAttacker 排除）
        if (isTrueDamageAttacker(attacker) && attacker.nextAttackDouble && canApplyWineDouble(attacker, bonusType)) {
            dmg = dmg * 2;
            attacker.nextAttackDouble = false;
            addLog(trText(`${attacker.cardName} 触发酒类强化，伤害翻倍至 ${dmg}！`, `${attacker.cardName} triggers wine empower, damage doubled to ${dmg} !`));
        }
        // 赫尔墨斯：攻击前先标记敌方（仅本回合）——即使目标被直接击杀，标记也生效（死亡结算据此刷新攻击/移动次数）
        if (attacker.cardName === "赫尔墨斯" && gameState.units.some(u => u.id === actualTarget.id) && !isPisces(actualTarget)) {
            actualTarget.hermesMarkedBy = attacker.id;
            addLog(trText(`🪽 ${attacker.cardName} 标记了 ${actualTarget.cardName}（本回合）`, `🪽 ${attacker.cardName} marked ${actualTarget.cardName} (this turn)`));
            // 助攻埋点（类型3·控制）：赫尔墨斯标记属于对敌方的可结算负面标记
            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', attacker, actualTarget);
        }
        // v16.90 修复：先消耗本次攻击次数，再进入伤害链。
        // 赫尔墨斯击杀被标记目标时会在 applyDamageWithSource 内把攻击次数刷新为完整值；
        // 若仍在伤害结算后统一 --，会把刚刷新出的 1 次又扣掉（表现为移动刷新、攻击没刷新）。
        attacker.attacksLeftThisTurn--;
        markGunnerAttacked(attacker);  // v18.61：炮手本回合已发起攻击（单位），供下回合炮击蓄势累计
        // 战斗反馈：累计本次攻击对同一目标的全部伤害（主伤害 + 断脊/雷刃等链内追加），避免 toast 少于实际
        await applyDamageWithSource(actualTarget, dmg, attacker, attacker.dmgType === "🔪" || attacker.cardName === "戟兵" || attacker.cardName === "猫");  // dmgType🔪=真伤（管理面板可配置）/戟兵/猫普攻为真伤（无视护盾/减伤）
        // 本次攻击对该目标的累计伤害（主伤害 + 断脊/雷刃等链内追加伤害）
        const shownDmg = takeAttackDamageAcc();
        // 普攻命中后的冷却钩子（斯巴达被动：每攻击一次，主动技能剩余冷却-1）
        onAttackReduceSkillCooldown(attacker);
        // 换位：仅当攻击未击杀目标（目标存活）且满足城池条件时弹窗；目标已死则无法换位
        if (attacker.cardName === "赫尔墨斯" && actualTarget.life > 0 && gameState.units.some(u => u.id === actualTarget.id)) {
            const _hMyCastle = attacker.side === SIDE_PLAYER0 ? 4 : 0;
            const _hEnemyCastle = actualTarget.side === SIDE_PLAYER0 ? 4 : 0;
            if (attacker.row !== _hMyCastle && actualTarget.row !== _hEnemyCastle) {
                if (actualTarget.cardName === "白羊座") {
                    // v16.32：白羊座不可被任何来源位移，赫尔墨斯不能与其换位（攻击伤害照常结算）
                    addLog(trText(`🐏 ${actualTarget.cardName} 不能被位移，${attacker.cardName} 无法与其换位`, `🐏 ${actualTarget.cardName} cannot be displaced, ${attacker.cardName} cannot swap with it`));
                    showToast(trText(`🐏 ${actualTarget.cardName} 不能被位移，无法换位`, `🐏 ${actualTarget.cardName} cannot be displaced, cannot swap`));
                } else {
                    const wantSwap = await showConfirm(trText(`是否与 ${actualTarget.cardName} 互换位置？`, `Swap positions with ${actualTarget.cardName}?`));
                    if (wantSwap && gameState.units.some(u => u.id === attacker.id) && gameState.units.some(u => u.id === actualTarget.id)) {
                        const _hr = attacker.row, _hc = attacker.col;
                        attacker.row = actualTarget.row; attacker.col = actualTarget.col;
                        actualTarget.row = _hr; actualTarget.col = _hc;
                        if (typeof syncCarriedBindings === 'function') syncCarriedBindings();  // 换位后同步被驮绑定
                        addLog(trText(`🪽 ${attacker.cardName} 与 ${actualTarget.cardName} 互换位置！`, `🪽 ${attacker.cardName} swapped positions with ${actualTarget.cardName}!`));
                        showToast(trText(`🪽 互换位置！`, `🪽 Positions swapped!`));
                        await scanMinesTrigger();  // 换位后检查雷格
                    }
                }
            }
        }
        // 法师：攻击命中后施加弱化效果（持续2小回合，霸体免疫）
        // v18.91：双鱼座无法被命中——弱化不施加（否则双鱼座自己攻击反而「伤害无效」）
        if (attacker.cardName === "法师" && actualTarget.life > 0 && !isPisces(actualTarget) && actualTarget.absoluteImmunityTurns <= 0 && !actualTarget.superCharging && !actualTarget.virgoBlessed) {
            actualTarget.weakenedTurns = 2;
            addLog(trText(`📉 ${actualTarget.cardName} 被法师攻击，受到弱化效果（2小回合）！`, `📉 ${actualTarget.cardName} attacked by the Mage, weakened for 2 mini-turns!`));
            showToast(trText(`📉 ${actualTarget.cardName} 被弱化`, `📉 ${actualTarget.cardName} was weakened`));
            // 助攻埋点（类型3·控制）：法师攻击附带弱化
            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', attacker, actualTarget);
        }
        // 射手座：每攻击1次，本回合攻击次数累计加成+1（上限+3）——下回合生效；攻击本体/攻击成功均计
        applySagittariusCharge(attacker);
        // 蔷薇·盟誓：每次普攻回复1点生命
        roseOathHeal(attacker);
        // 天蝎座：攻击某敌方后标记蝎毒——该敌方每回合开始受1真伤（永久）
        // v18.91：双鱼座无法被命中——蝎毒不施加
        if (attacker.cardName === "天蝎座" && actualTarget.life > 0 && !isPisces(actualTarget) && gameState.units.some(u => u.id === actualTarget.id)) {
            actualTarget.scorpioStung = true;
            actualTarget.scorpioStungSide = attacker.side;
            actualTarget.scorpioStungById = attacker.id;   // v19.19：记录施加者，毒杀才能计入天蝎座连杀
            addLog(trText(`🦂 ${attacker.cardName} 对 ${actualTarget.cardName} 施加蝎毒（每回合开始受1点真伤）`, `🦂 ${attacker.cardName} stings ${actualTarget.cardName} (1 true damage at each of its turn starts)`));
            showToast(trText(`🦂 蝎毒标记！`, `🦂 Scorpion sting marked!`));
            // 助攻埋点（类型3·控制）：蝎毒是持续伤害负面标记
            if (typeof recordAssistEvent === 'function') recordAssistEvent('control', attacker, actualTarget);
        }
        // 攻击次数已在进入伤害链前消耗；此处不再二次扣减，避免覆盖赫尔墨斯/击杀刷新
        // 懒惰者被动：攻击后蓄力层数清零并标记本回合已行动
        if (attacker.cardName === "懒惰者") { attacker.lazyCharge = 0; attacker.lazyActedThisTurn = true; }
        // 愤怒者被动：每次普通攻击后 50% 概率刷新本回合移动/攻击次数（每回合上限3次）
        if (attacker.cardName === "愤怒者" && (attacker.angryRefreshCountThisTurn || 0) < 3 && Math.random() < 0.5) {
            attacker.angryRefreshCountThisTurn = (attacker.angryRefreshCountThisTurn || 0) + 1;
            const spd = CARD_LIBRARY.find(c => c.name === "愤怒者")?.speed || attacker.speed;
            attacker.movesLeftThisTurn = Math.round(spd * 100) / 100;
            attacker.attacksLeftThisTurn = 1 + (attacker.extraAttacks || 0);
            attacker.moved = false;
            addLog(trText(`😡 ${attacker.cardName} 愤怒爆发！刷新本回合攻击与移动次数（第${attacker.angryRefreshCountThisTurn}次）`, `😡 ${attacker.cardName} erupts in anger! attack and move refreshed (${attacker.angryRefreshCountThisTurn}th)`));
            showToast(trText(`😡 愤怒！刷新次数`, `😡 Anger! refreshed`));
        }
        // 风女被动：普通攻击后可自由移动一格（每回合1次）
        if (attacker.cardName === "风女" && !attacker.windGirlFreeMoveUsed) {
            attacker.windGirlFreeMoveAvailable = true;
            addLog(trText(`💨 ${attacker.cardName} 攻击后可自由移动一格（风之步）`, `💨 ${attacker.cardName} attack after can freely move one tile (Wind Step)`));
        }
        // 刀魔被动：每4次普攻恢复技能次数并+3生命（普攻/攻击本体都计）
        bladeDemonOnBasicAttack(attacker);
        const attackEmoji = (attacker.cardName === "戟兵" || attacker.cardName === "猫") ? "🔪" : "⚔️";  // 真伤普攻（戟兵/猫）用🔪显示
        showToast(trText(`${attackEmoji} ${attacker.cardName} 攻击造成 ${shownDmg} 伤害`, `${attackEmoji} ${attacker.cardName} attack deals ${shownDmg} damage`));
        renderUI();
        return true;
    }

    // 天秤座：动态攻击范围——基础2格；我方存活单位多于敌方 → -1；少于 → +1（含自身计数）
    function getTianchengRange(unit) {
        const myCount = gameState.units.filter(u => u.side === unit.side && u.life > 0).length;
        const enCount = gameState.units.filter(u => u.side !== unit.side && u.life > 0).length;
        let r = 2;
        if (myCount > enCount) r -= 1;
        else if (myCount < enCount) r += 1;
        return Math.max(1, r);
    }
    // v18.96：单位当前攻击射程统一入口——天秤座按双方存活单位数动态（1/2/3），其余单位用 unit.range（剑客成长等已写入）。
    // UI 高亮/单位射程显示、AI 目标与威胁评估都必须走这里，避免「引擎按动态射程判定、界面/AI 仍用卡面 2」。
    function getEffectiveAttackRange(unit) {
        if (!unit) return 0;
        if (unit.cardName === "天秤座" && typeof getTianchengRange === 'function') {
            try { return getTianchengRange(unit); } catch (e) { return unit.range || 0; }
        }
        return unit.range || 0;
    }

// ========== 攻击城池 ==========


    function canAttackBase(attacker) {
        // 双鱼座：不能攻击敌方本体（v16.25）
        if (isPisces(attacker)) return false;
        // 双剑：不能攻击敌方本体（v16.37）——横扫只作用于格子上的敌人，永远不打城
        if (attacker.cardName === "双剑") return false;
        // 所有普攻有伤害的单位都可攻击本体（大力士/骑士同样适用；摔投/秒杀为主动技能，不影响攻击本体）
        if (attacker.stun > 0) return false;
        // v18.34：本体阻挡统一口径——只认「真实、存活、占场」的单位。
        // 复活甲待复活尸体（pendingRevive / life<=0）已离场、不占格、不可被选中，不能再阻挡敌方攻城；
        // 镜像幽灵（isMirror，life=0）与无法被命中的双鱼座同样不阻挡（与 v16.63/v18.13 的路径口径一致）。
        const isBaseBlocker = (u) => !!u && u.life > 0 && !u.pendingRevive && !u.isMirror && !isPisces(u);
        // 燕隼（v18.97）：本体仅能在敌方城下攻击，且只打该城下对应（同列）的城池格；同列城池格无守军即可打本体。
        // 无视同格/路径阻挡（无视就近原则）。
        if (attacker.cardName === "燕隼") {
            const ysEnemyCastleRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
            const ysEnemyFrontRow = attacker.side === SIDE_PLAYER0 ? 1 : 3;
            if (attacker.row !== ysEnemyFrontRow) return false;  // 不在城下不能打本体
            const ysDefender = gameState.units.some(u => u.row === ysEnemyCastleRow && u.col === attacker.col && u.side !== attacker.side && isBaseBlocker(u));
            return !ysDefender;
        }
        // 同格敌人必须先打（教程口径）：任何射程都不能越过同格守军直接攻城。
        // 旧逻辑只检查正前方/敌方城池行，同格有敌方时仍会放行，AI 会反复无视同格单位尝试攻城。
        const sameCellBlocker = gameState.units.find(u => u.row === attacker.row && u.col === attacker.col
            && u.side !== attacker.side && isBaseBlocker(u));
        if (sameCellBlocker) return false;
        // 攻击本体必须没有「同列、位于攻击者与敌方城池之间的真实敌方单位」。
        // v18.13：远程不再越过城前守军；截图场景（红魔矢人同格大力士，前方蓝巫师在城前）必须先清掉巫师。
        const pathForward = getForwardDelta(attacker.side);
        const enemyCastleRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
        for (let r = attacker.row + pathForward; r >= 0 && r <= 4 && r !== enemyCastleRow; r += pathForward) {
            const pathBlocker = gameState.units.find(u => u.row === r && u.col === attacker.col
                && u.side !== attacker.side && isBaseBlocker(u));
            if (pathBlocker) return false;
        }
        // 斧兵/弩手/重斧兵：通过 attackBase → autoChargeAttack 路径触发蓄力攻击本体
        // 必须在敌方城下才能攻击本体（applyCrossbowChargeTarget/applyAxemanChargeTarget 也会强制检查）
        if (attacker.cardName === "斧兵" || attacker.cardName === "弩手" || attacker.cardName === "重斧兵") {
            const enemyCastleFrontRow = attacker.side === SIDE_PLAYER0 ? 1 : 3;
            if (attacker.row !== enemyCastleFrontRow) return false;
            // 城池行同列有敌人时，applyXxxChargeTarget 会自行拒绝并提示"需先消灭敌人"
            return true;
        }
        // 公主：无限射程，只要没有阻挡即可攻击本体
        // 与远程（range≥2）一致：可越过中间单位（含友方），仅敌方单位阻挡（城上守军需先消灭）
        if (attacker.cardName === "公主") {
            const forward = getForwardDelta(attacker.side);
            for (let r = attacker.row + forward; r >= 0 && r <= 4; r += forward) {
                // v16.63：双鱼座无法被命中/击杀，不算守军，不阻挡攻击本体；v18.34：待复活尸体/镜像同样不阻挡
                const blocker = gameState.units.find(u => u.col === attacker.col && u.row === r && u.side !== attacker.side && isBaseBlocker(u));
                if (blocker) return false;
            }
            return true;
        }
        const row = attacker.row, side = attacker.side;
        // 天秤座：攻击本体也使用动态射程（我方单位少 → 射程+1=3 时，中线也能打到本体）
        // 射程统一转数字：剑客等「击杀后 range += 1」的单位射程可无限成长（任意正整数 ≥2），
        // 管理面板/ card_config.json 也可能把 range 存成字符串——统一 Number() 归一，再校验合法性
        const rawRange = attacker.cardName === "天秤座" ? getTianchengRange(attacker) : attacker.range;
        const range = Number(rawRange);
        if (!Number.isFinite(range) || range < 1) return false;  // 射程非法（0/undefined/非数字）不放行，避免 NaN 比较误放行
        // 攻击本体可站的最远行 targetRow（蓝方己方城池行 4 / 红方己方城池行 0）：
        // 射程1-2 保持原设计（只能站敌方城下）；射程≥3 起每 +1 射程多覆盖一行——
        // 射程3 = 中线(蓝 row2 / 红 row2)、射程4 = 己方城下(蓝 row3 / 红 row1)、射程≥5 = 己方城池(蓝 row4 / 红 row0)，最多到自己城池行
        let targetRow;
        if (side === SIDE_PLAYER0) {
            targetRow = range <= 2 ? 1 : Math.min(4, range - 1);
        } else {
            targetRow = range <= 2 ? 3 : Math.max(0, 5 - range);
        }
        // 射程内：允许站在「敌方城下」到 targetRow 之间的任意行攻击本体（不越过敌方城池行），
        // 修复射程3单位在敌方城下（row 1/3）点击城池格时被误判「不能越过城下」；
        // v11.40：射程4 可站己方城下、射程≥5 可站己方城池攻击本体（蓝 row3/row4，红 row1/row0）
        if (side === SIDE_PLAYER0) {
            if (row < 1 || row > targetRow) return false;
        } else {
            if (row > 3 || row < targetRow) return false;
        }
        const forward = getForwardDelta(side);
        if (range <= 1) {
            // 近战：同列任意单位（含友方）在攻击者与基地之间均阻挡
            // v16.63：双鱼座不可选中/无法被击杀，不算阻挡单位（否则「城池内只有双鱼座」时永远打不到本体）
            // v18.34：待复活尸体/镜像不阻挡——尸体已离场、不占格，不应挡住近战攻城
            for (let r = row + forward; r >= 0 && r <= 4; r += forward) {
                const blocker = gameState.units.find(u => u.col === attacker.col && u.row === r && isBaseBlocker(u));
                if (blocker) return false;
            }
        } else {
            // 远程（range≥2）：与普攻一致可越过中间单位，仅城池行上的敌方单位阻挡（需先消灭守城敌人）
            // v16.63：城池行只有双鱼座时不算守军；此处的 row0/row4 是「敌方城池行」（蓝方打红方 row0、红方打蓝方 row4）
            // v18.34：城池行上的待复活尸体/镜像不算守军，不阻挡远程攻城
            const castleRow = side === SIDE_PLAYER0 ? 0 : 4;
            const castleBlocker = gameState.units.find(u => u.col === attacker.col && u.row === castleRow && u.side !== side && isBaseBlocker(u));
            if (castleBlocker) return false;
        }
        return true;
    }

    // 攻击本体统一伤害结算（含全部增伤：buff / 蓄力 / 装备特效 / 吸血）——attackBase 与蓄力攻击本体共用，
    // 修复蓄力单位（斧兵/弩手/重斧兵/标枪手）攻击本体时凝血/星痕等装备增伤不生效的问题。
    // v18.62：妖刀只对场上敌方单位生效，攻击本体不再翻倍（装备描述同步为「敌方单位，不含本体」）。
    // 注意：断脊/雷刃是「攻击单位」被动，攻击本体不触发（保持与普攻路径一致的设计意图）。
    function applyBaseAttackDamage(attacker, enemySide, baseDmg) {
        let dmg = (baseDmg !== undefined ? baseDmg : attacker.dmgValue);
        const eqId = attacker.equipmentId;
        if (attacker.cardName === "芭蕾舞者") {
            // v19.23：本体攻击不吃任何加成，只独立判定 40% 双倍
            if (Math.random() < 0.4) {
                dmg *= 2;
                addLog(trText(`🩰 ${attacker.cardName} 攻击本体触发暴击，伤害翻倍！`, `🩰 ${attacker.cardName} base attack critical, damage doubles!`));
            }
        } else if (!isTrueDamageAttacker(attacker)) {  // 真伤（戟兵/猫/🔪）攻击本体不吃任何攻击侧加成
        const bonusType = attacker.dmgType === '⚔️' ? 'physical' : 'magic';
        if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;  // 鼓手鼓舞：物伤/法伤均生效
        if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) { dmg += attacker.nextAttackBonus; attacker.nextAttackBonus = 0; }
        if (attacker.cardName === "士兵" && attacker.firstAttackBonus && !attacker.bonusUsed && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.bonusUsed = true; }
        if (attacker.nextAttackDouble && canApplyBonus(attacker, bonusType)) { dmg = dmg * 2; attacker.nextAttackDouble = false; }
        // 爱妃光环/反击增伤/炽炎加成统一走链外固定增伤段（攻击本体与普攻同口径）
        dmg = applyBasicAttackFixedBonuses(attacker, dmg, bonusType, false);
        // 炮手·炮击蓄势：攻击本体同样享受连续攻击的固定伤害加成（+1/层，上限+4）
        if (attacker.cardName === "炮手") dmg += Math.min(4, attacker.gunnerBonus || 0);
        // 装备增伤/特效
        if (!blocksEquipmentDamageBonus(attacker) && eqId === 'starWand' && attacker.dmgType === '🔮') {
            dmg = Math.ceil(dmg * 1.5);
            addLog(trText(`✨ 星痕之杖：攻击本体法伤提升至${dmg}`, `✨ Star-Trail Staff: base attack magic damage boosted to ${dmg}`));
        }
        // 妖刀：v18.62 起只对场上敌方单位生效，攻击敌方本体不再翻倍（本体条件已移除）
        if (!blocksEquipmentDamageBonus(attacker) && eqId === 'coagulationBlade' && attacker.dmgType === '⚔️') {
            dmg += 1;
            addLog(trText(`🩸 凝血之刃：攻击本体物伤+1（当前${dmg}）`, `🩸 Bloodclot Blade: base attack physical damage +1 (now ${dmg})`));
        }
        // 蔷薇·盟誓：攻击本体同样享受「自己造成的物伤+1」（与凝血之刃同位）
        if (!blocksEquipmentDamageBonus(attacker) && attacker.cardName === "蔷薇" && (attacker.roseOathTurns || 0) > 0 && attacker.dmgType === '⚔️') {
            dmg += 1;
            addLog(trText(`🌹 ${attacker.cardName} 盟誓增伤：攻击本体物伤+1（当前${dmg}）`, `🌹 ${attacker.cardName} oath: base attack physical damage +1 (now ${dmg})`));
        }
        }
        gameState.players[enemySide].hp -= dmg;
        if (typeof expTrackDamageTaken === 'function') expTrackDamageTaken(enemySide, dmg);  // v19.6 承伤成就记账（城池）
        // 血魔指环吸血（禁疗/麻木者无效，同化者走共享池）
        if (eqId === 'bloodRing' && dmg > 0 && attacker.life > 0 && !attacker.noHeal && attacker.cardName !== "麻木者") {
            const heal = Math.round(dmg / 2);
            if (heal > 0) {
                if (attacker.isAssimilator) {
                    gameState.assimilatorHp[attacker.side] = Math.min(gameState.assimilatorHp[attacker.side] + heal, gameState.assimilatorMaxHp[attacker.side]);
                    syncAssimilators(attacker.side);
                    addLog(trText(`💍 血魔指环：攻击本体吸血，同化者共享生命回复 ${heal} 点`, `💍 Blood Demon Ring: base attack lifesteal, Assimilator shared HP recovers ${heal}`));
                } else {
                    const sourceMaxLife = attacker.maxLife || (CARD_LIBRARY.find(c => c.name === attacker.cardName)?.life || attacker.life);
                    attacker.life = Math.min(attacker.life + heal, sourceMaxLife);
                    addLog(trText(`💍 血魔指环：${attacker.cardName} 攻击本体吸血回复 ${heal} 点生命`, `💍 Blood Demon Ring: ${attacker.cardName} base attack lifesteal recovers ${heal} HP`));
                    showFloatText(attacker.row, attacker.col, '+' + heal, 'heal');
                }
            }
        }
        return dmg;
    }

    async function attackBase(attacker) {
        // 双鱼座：不能攻击敌方本体（v16.25）
        if (isPisces(attacker)) { showToast(trText(`🌊 ${attacker.cardName} 无法攻击敌方本体`, `🌊 ${attacker.cardName} cannot attack enemy base`)); return false; }
        // 新手教程：不教学攻击基地，拦截
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('attack')) { tutorialBlock('攻击基地'); return false; }
        // 新手教程：攻击步骤只允许攻击指定单位，攻击城池一律拒绝
        if (typeof tutorialValidateAttack === 'function') {
            const tc = tutorialValidateAttack(attacker, null);
            if (!tc.ok) { showToast(trText(tc.reason, tc.reasonEn || tc.reason)); return false; }
        }
        if (attacker.stun > 0) { showToast(trText(`${attacker.cardName} 眩晕无法攻击本体`, `${attacker.cardName} stun cannot attack base`)); return false; }
        if (attacker.attacksLeftThisTurn <= 0) { showToast(trText(`已经攻击过`, `has already attacked`)); return false; }
        // 标枪手有强化普攻时不能普通攻击本体
        if (attacker.cardName === "标枪手" && (attacker.spearmanCharges || 0) > 0) { showToast(trText(`🔱 ${attacker.cardName} 有强化普攻，请使用突刺`, `🔱 ${attacker.cardName} has empower basic attack, please use thrust`)); return false; }
        // 斧兵/弩手/重斧兵：点击攻击本体时自动蓄力而非直接攻击
        if (attacker.cardName === "斧兵" || attacker.cardName === "弩手") {
            const enemyBaseRow = attacker.side === 0 ? 0 : 4;
            const targetInfo = { type: 'base', row: enemyBaseRow, col: attacker.col, side: attacker.side === 0 ? 1 : 0 };
            return await autoChargeAttack(attacker, targetInfo);
        }
        if (attacker.cardName === "重斧兵") {
            const enemyBaseRow = attacker.side === 0 ? 0 : 4;
            const targetInfo = { type: 'base', row: enemyBaseRow, col: attacker.col, side: attacker.side === 0 ? 1 : 0 };
            return await autoSuperChargeAttack(attacker, targetInfo);
        }
        // 攻击能力：与普攻同一判定（被魔矢人压到 0 攻且无有效加伤时不能攻击本体；蓄力单位已在上方分流，不受影响）
        if (!hasAttackAbility(attacker)) { showToast(trText(`${attacker.cardName} 无攻击能力`, `${attacker.cardName} cannot attack`)); return false; }
        if (!canAttackBase(attacker)) { showToast(trText(`当前位置无法攻击敌方基地`, `current position cannot attack enemy base`)); return false; }
        // ── 弱化（弱化师）：被弱化单位造成的伤害无效——必须覆盖「攻击本体」（v16.30 修复） ──
        // performAttack（普攻单位）与 resolveAxemanCharge / resolveCrossbowCharge / resolveHeavyAxemanCharge /
        // resolveHalberdierCharge / performSpearmanThrustEffect 都有弱化拦截，唯独「攻击本体」这条路径漏了：
        // 被弱化的单位仍能全额砍城。蓄力单位（斧兵/弩手/重斧兵）已在上方分流，由各自 resolve*Charge 判定，这里不重复拦。
        if (attacker.weakenedTurns > 0) {
            addLog(trText(`📉 ${attacker.cardName} 被弱化，攻击本体的伤害无效！`, `📉 ${attacker.cardName} was weakened, damage to the base is negated!`));
            showToast(trText(`📉 ${attacker.cardName} 伤害无效`, `📉 ${attacker.cardName} damage is negated`));
            if (attacker.attacksLeftThisTurn > 0) attacker.attacksLeftThisTurn--;
            renderUI();
            return false;
        }
        // 四眼仔行动干扰：本体攻击位置/能力均已确认有效后才消耗（点无效本体不消耗）
        if (consumeNerdJamPending(attacker, "攻击")) return false;
        const enemySide = attacker.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
        markGunnerAttacked(attacker);  // v18.61：炮手本回合已发起攻击（本体），供下回合炮击蓄势累计
        // 统一伤害结算（含全部增伤：buff/蓄力/装备特效/吸血）
        const dealt = applyBaseAttackDamage(attacker, enemySide);

        // 战斗反馈：攻击本体
        const enemyBaseRow = attacker.side === SIDE_PLAYER0 ? 0 : 4;
        showFloatText(enemyBaseRow, attacker.col, '-' + dealt, 'damage');
        flashCellHit(enemyBaseRow, attacker.col);
        flashCellAttack(attacker.row, attacker.col);
        showAttackBeam(attacker.row, attacker.col, enemyBaseRow, attacker.col);
        // 本体伤害贡献追踪（用于复盘MVP计算；v16.30：按「阵营+卡名」记账）
        trackUnitDamage(attacker, dealt);
        // v17.89：本体伤害此前未计入 baseDamage/totalDamage（只有龙兵手动补了），导致排行榜/MVP/AI 基准的本体伤害恒为 0
        statAdd(attacker.side, 'baseDamage', dealt);
        statAdd(attacker.side, 'totalDamage', dealt);
        addLog(trText(`${attacker.side === 0 ? "蓝方" : "红方"} ${attacker.cardName} 攻击对方本体造成 ${dealt} 伤害！剩余❤️ ${gameState.players[enemySide].hp}`, `${attacker.side === 0 ? "蓝方" : "红方"} ${attacker.cardName} attack the opponent base deals ${dealt} damage! left ❤️ ${gameState.players[enemySide].hp}`));
        showToast(trText(`🏹 攻击本体! 造成${dealt}伤害`, `🏹 Attack Base! deals ${dealt} damage`));
        // 射手座：攻击城池同样计入连射蓄势（与攻击单位一致，v11.39 修复）
        applySagittariusCharge(attacker);
        // 蔷薇·盟誓：攻击城池也属于普攻，回复1点生命
        roseOathHeal(attacker);
        // 普攻命中后的冷却钩子（斯巴达：攻击本体同样算一次攻击）
        onAttackReduceSkillCooldown(attacker);
        attacker.attacksLeftThisTurn--;
        // 风女被动：普攻后可自由移动一格（每回合1次）
        if (attacker.cardName === "风女" && !attacker.windGirlFreeMoveUsed) {
            attacker.windGirlFreeMoveAvailable = true;
            addLog(trText(`💨 ${attacker.cardName} 攻击后可自由移动一格（风之步）`, `💨 ${attacker.cardName} attack after can freely move one tile (Wind Step)`));
        }
        // 费者被动：攻击本体也加1费
        if (attacker.cardName === "费者" && !infiniteManaEnabled) {
            const newMana = Math.min(gameState.players[attacker.side].manaMax, gameState.players[attacker.side].mana + 1);
            if (newMana !== gameState.players[attacker.side].mana) {
                gameState.players[attacker.side].mana = newMana;
                addLog(trText(`💰 费者攻击加费 +1`, `💰 Mana Spender attack mana gain +1`));
            }
        }
        // 刀魔被动：攻击本体也属于普攻，计入「每4次普攻」
        bladeDemonOnBasicAttack(attacker);
        if (gameState.players[enemySide].hp <= 0) {
            addLog(trText(`🎉 游戏结束！ ${attacker.side === 0 ? "蓝方" : "红方"} 胜利！`, `🎉 Game Over! ${attacker.side === 0 ? "蓝方" : "红方"} Victory!`));
            // 远程联机：通知对方结果 → 双方各自显示结算面板（可上传战绩）→ 点继续后断开回模式选择
            // 统一走 finalizeGame：联机分支（通知对方+断开）/ 本地分支（回模式选择），gameEndFinalized 防多路径重复收尾
            await finalizeGame(attacker.side);
            return true;
        }
        renderUI();
        return true;
    }
