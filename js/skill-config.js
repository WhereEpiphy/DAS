// ========== 技能配置表 & 声明式效果引擎 ==========
// SKILL_DEFS：技能配置表（全部声明式，无需 use* 函数）
// checkSkillPrerequisites：统一前置检查
// resolveSkillEffects：声明式效果执行器
// useSelectedUnitSkill：技能释放入口（自动走声明式路径）
//
// ── 新增技能方式 ──
//   只需在 SKILL_DEFS 添加 effects 数组，无需写任何函数
//
// ── 支持的效果类型 ──
//   damage         - { type: "damage", value, dmgType, unblockable, sourceName }
//   heal           - { type: "heal", value, clearPendingDeath }
//   kill           - { type: "kill" }
//   stun           - { type: "stun", turns }
//   buff           - { type: "buff", buff, value, addMode? }
//   debuff         - { type: "debuff", debuff, turns, checkFireImmune? }
//   reduceCooldown - { type: "reduceCooldown", value }
//   selfDestruct   - { type: "selfDestruct" }
//   setFlag        - { type: "setFlag", flag, value }
//   setNerdJam     - { type: "setNerdJam" }
//   pushBack       - { type: "pushBack", value, target: "allEnemies" }
//   pullForward    - { type: "pullForward", value }
//   pullToCaster   - { type: "pullToCaster", target: "frontRowEnemies" }
//   moveToGrid     - { type: "moveToGrid" }
//   swapPositions  - { type: "swapPositions" }
//   teleportToGrid - { type: "teleportToGrid" }
//   teleportToTarget - { type: "teleportToTarget" }
//   addShield      - { type: "addShield", value, target: "sameCellFriendlies" }
//   setCupidPair   - { type: "setCupidPair" }
//   setShaLinBind   - { type: "setShaLinBind" }
//   transform      - { type: "transform" }
//   disableHandCard - { type: "disableHandCard" }
//   startCharge    - { type: "startCharge", chargeType: "halberdier"|"dualsword" }
//   sacrifice      - { type: "sacrifice", buff: "nextAttackBonus" }
//   knightKill     - { type: "knightKill" }
//   witchProtect   - { type: "witchProtect" }
//   zhanYue        - { type: "zhanYue" }
//   modifyAttacks  - { type: "modifyAttacks", value, target: "self" }
//   modifyMoves    - { type: "modifyMoves", value, target: "self" }
//
// ── 效果目标覆盖（默认为技能选中的目标）──
//   { ..., target: "self" }            - 施法者自身
//   { ..., target: "columnEnemies" }   - 同列所有敌方
//   { ..., target: "allEnemies" }      - 全场敌方
//   { ..., target: "frontRowEnemies" } - 前一横行敌方
//   { ..., target: "sameCellFriendlies" } - 同格友方
//
// ── 目标选择模式 (selectMode) ──
//   "single" (默认) - 选择一个单位
//   "multi"  - 多选（maxSelect, range, toggle, confirmButton）
//   "twoStep" - 两步选择（step1 → step2，step2 可为 grid）
//   "grid"   - 选择一个格子
//
// ── 目标类型 (targetType) ──
//   "self" | "enemy" | "friendly" | "none" | "grid" | "any"
//
// ── 目标过滤 (targetFilter) ──
//   sameColumn, attackedOnly, frontAdjacent, excludeSelf, checkBind, pullable, noEnemy, hasCooldown
//
// ── 前置检查 (preCheck) ──
//   preCheck: (unit) => boolean
//
// ── 预选择 (preSelect) ──
//   preSelect: async (unit) => boolean（在目标选择前执行，如弹窗选择）

    // ========== ⚙️ 技能配置表 ==========
    // 每个技能包含：icon, label（按钮文本）, targetType, cooldown, effects 等
    // 按钮状态文本由 getSkillBtnText() 自动根据 cooldown/oneTime/useCount 等字段生成
    // 技能取消哨兵：效果执行中途取消时抛出，用于跳过技能结算（不消耗次数/一次性标志）
    const SKILL_CANCELLED = {};
    // 主动技能冷却字段（v16.18 时之纱·光阴逆流：清零全部主动技能冷却）
    // skillCooldown = 通用主动技能冷却；fanCooldown / kickCooldown = 影舞姬双技能的独立冷却字段。
    const ACTIVE_COOLDOWN_FIELDS = ["skillCooldown", "fanCooldown", "kickCooldown"];
    const ACTIVE_COOLDOWN_LABELS = { skillCooldown: "主动技能", fanCooldown: "飞扇", kickCooldown: "旋风踢" };
    // 正在持续的主动技能（持续期间 skillCooldown 冻结为 0，结束后才强制进入冷却）：
    // 鞑靼·野蛮意志 / 蔷薇·盟誓。光阴逆流不能刷新这类目标，否则刷新无收益、结束后仍会进冷却。
    const ACTIVE_SKILL_DURATION_FIELDS = ["savageWillTurns", "roseOathTurns"];
    function isActiveSkillDuration(unit) {
        return !!unit && ACTIVE_SKILL_DURATION_FIELDS.some(f => (unit[f] || 0) > 0);
    }
    function getActiveCooldownTotal(unit) {
        if (!unit) return 0;
        return ACTIVE_COOLDOWN_FIELDS.reduce((sum, f) => sum + Math.max(0, unit[f] || 0), 0);
    }
    // 清零并返回 { total, parts }：total = 实际减少的小回合数，parts = ['主动技能4','飞扇3']
    function clearActiveCooldowns(unit) {
        const result = { total: 0, parts: [] };
        if (!unit) return result;
        for (const f of ACTIVE_COOLDOWN_FIELDS) {
            const v = Math.max(0, unit[f] || 0);
            if (v > 0) {
                result.total += v;
                result.parts.push(`${ACTIVE_COOLDOWN_LABELS[f]}${v}`);
                unit[f] = 0;
            }
        }
        return result;
    }
    // ========== 两步技能（twoStep）的步骤级目标校验（v16.82） ==========
    // step1/step2 支持可选 filter(caster, unit) → { ok, reason }：与 targetFilter 同一套返回格式，
    // 同时作用于「高亮（getSkillTargetableUnits）」「点击校验（handleDeclarativeTwoStep）」，保证不高亮就点不动。
    // 目的：把「一定失败的目标」挡在选择阶段，避免走到结算后白白消耗 useCountField 的使用次数。

    // 爱神·共生死：已被绑定的单位不能再被选择（绑定必然失败）；第二步不能与第一步是同一个单位。
    function cupidCharmTargetCheck(caster, unit) {
        if (!unit) return { ok: false, reason: trText('目标无效', 'invalid target') };
        // 尸体/镜像幽灵不是可绑定对象（镜像无法被选中；待复活单位 life=0 不参与）
        if (unit.life <= 0 || unit.pendingRevive || unit.isMirror) {
            return { ok: false, reason: trText(`${unit.cardName} 不能作为共生死目标`, `${unit.cardName} cannot be a linked-fate target`) };
        }
        // v18.91：双鱼座无法被命中——共生死是敌方负面绑定（伙伴死亡会直接带走它），选择阶段即拒绝
        if (isPisces(unit)) {
            return { ok: false, reason: trText(`🌊 ${unit.cardName} 无法被命中，不能作为共生死目标`, `🌊 ${unit.cardName} cannot be hit, cannot be a linked-fate target`) };
        }
        if (unit.cupidPair) return { ok: false, reason: trText(`💘 ${unit.cardName} 已被爱神绑定`, `💘 ${unit.cardName} already bound by Cupid`) };
        const first = gameState.declarativeFirstTarget;
        if (gameState.declarativeStep === 2 && first && first.id === unit.id) {
            return { ok: false, reason: trText('两个目标必须不同！', 'two targets must be different!') };
        }
        return { ok: true };
    }

    const SKILL_DEFS = {
        // ════════ 已有声明式技能 ════════
        bartenderBuff: {
            icon: "🍷", label: "送酒", targetType: "friendly", cooldown: 4,
            useCountField: "bartenderUseCount", useCountMax: 2,
            desc: "给友方1点法伤，下次攻击×2（每个调酒师限2次）",
            effects: [
                { type: "damage", value: 1, dmgType: "🔮", sourceName: "调酒师" },
                { type: "buff", buff: "nextAttackDouble", value: true }
            ]
        },
        hypnotistStun: {
            icon: "😵", label: "催眠", targetType: "enemy", cooldown: 0,
            // v18.92：催眠师是 0 攻纯控制单位，除催眠外没有别的行动；卡面「每回合定住一个敌人」。
            // 跳过 v18.76 的「纯控制剔除被动目标」过滤——只要敌方有存活单位就每回合晕威胁最高的那个
            //（含费机/军营等被动单位），不再因敌方全是被动单位而整回合空过。
            bypassControlTargetFilter: true,
            desc: "眩晕敌方2小回合（每回合1次）",
            effects: [
                { type: "stun", turns: 2 }
            ]
        },
        weakenerSkill: {
            icon: "📉", label: "弱化", targetType: "enemy", cooldown: 0,
            desc: "弱化敌方，下回合伤害无效",
            targetFilter: { sameColumn: true },
            effects: [
                { type: "debuff", debuff: "weakenedTurns", turns: 2, checkFireImmune: true }
            ]
        },
        eagleEyeSkill: {
            icon: "🦅", label: "致盲", targetType: "enemy", cooldown: 0,
            desc: "致盲敌方，下一个敌方回合技能失效",
            effects: [
                { type: "debuff", debuff: "eagleEyeTurns", turns: 2, checkFireImmune: true }
            ]
        },
        magicArrowSkill: {
            icon: "🎯", label: "魔矢标记", targetType: "enemy", cooldown: 0,
            desc: "选择最近的敌方单位，其基础伤害-1，自己+1法伤。目标死亡前不能再使用",
            targetFilter: { nearestOnly: true, minDmgValue: 1, notMarked: true, notCardName: "双鱼座" },  // v18.91：双鱼座无法被标记（最近距离并列也不可选）
            preCheck: (unit) => {
                if (unit.magicArrowTargetId != null) {
                    const target = gameState.units.find(u => u.id === unit.magicArrowTargetId);
                    if (target && target.life > 0) {
                        showToast(trText(`🎯 魔矢标记已在 ${target.cardName} 身上，需等待其死亡`, `🎯 magic arrow mark at ${target.cardName} on, must wait its died`));
                        return false;
                    }
                    unit.magicArrowTargetId = null;
                }
                const enemies = gameState.units.filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror && !isPisces(u) && u.dmgValue > 0 && u.magicArrowMarkerId == null);
                if (enemies.length === 0) {
                    showToast(trText(`🎯 没有可标记的敌方单位`, `🎯 no can mark of enemy unit`));
                    return false;
                }
                return true;
            },
            effects: [
                { type: "magicArrowMark" }
            ]
        },
        drunkardInvincible: {
            icon: "🍺", label: "醉意无敌", targetType: "self", cooldown: 0, oneTime: "drunkardInvincibleUsed",
            desc: "4小回合内免疫死亡（仅一次）",
            preCheck: (unit) => {
                if (unit.invincibleTurns > 0) { showToast(trText(`已处于无敌状态`, `is in invincible state`)); return false; }
                unit._invincibleLastAttacker = null;  // v16.29：新一轮无敌重新记录最后攻击者
                return true;
            },
            effects: [
                { type: "buff", buff: "invincibleTurns", value: 4 },
                { type: "buff", buff: "pendingDeath", value: false }
            ]
        },
        chaserExecute: {
            icon: "🔪", label: "追击", targetType: "enemy", cooldown: 0,
            desc: "对被攻击过的敌人追加1真伤",
            targetFilter: { attackedOnly: true },
            preCheck: (unit) => {
                const has = (gameState.attackedEnemyIds || []).length > 0;
                if (!has) { showToast(trText(`本回合没有敌方被攻击过`, `this turn no enemy been attacked`)); return false; }
                return true;
            },
            effects: [
                { type: "damage", value: 1, dmgType: "⚔️", unblockable: true }
            ]
        },
        firemanDetonate: {
            icon: "🔥", label: "自爆", targetType: "self", cooldown: 0,
            desc: "自爆对本列所有敌方造成1法伤",
            preCheck: (unit) => {
                // 与 damage 效果的目标过滤一致：同列必须有可命中的敌人（排除绝对免疫/镜像），避免自爆打空
                const has = gameState.units.some(u => u.side !== unit.side && u.col === unit.col && u.life > 0 && !u.isMirror && (u.absoluteImmunityTurns || 0) <= 0);
                if (!has) { showToast(trText(`同列没有可命中的敌方单位，无法自爆`, `same column no can hits of enemy unit, cannot self-destruct`)); return false; }
                return true;
            },
            effects: [
                // 卡牌描述为「1法伤」（无真伤/不可抵挡字样），不走 unblockable：血舞/手牌护盾/护盾/替伤等正常抵挡
                { type: "damage", value: 1, dmgType: "🔮", target: "columnEnemies" },
                { type: "selfDestruct" }
            ]
        },
        nerdJam: {
            icon: "👓", label: "行动干扰", targetType: "none", cooldown: 0,
            desc: "使敌方下回合第一次有效操作（移动/攻击/技能/换位/回绫罗/碎镜等）无效；无效操作不触发",
            perTurnField: "nerdJamUsed", activeField: "nerdJamActive",
            preCheck: (unit) => {
                if (unit.nerdJamUsed) { showToast(trText(`本回合已使用过干扰`, `already used this turn Action Jam`)); return false; }
                return true;
            },
            effects: [
                { type: "setFlag", flag: "nerdJamActive", value: true },
                { type: "setFlag", flag: "nerdJamUsed", value: true },
                { type: "setNerdJam" }
            ]
        },

        // ════════ 新迁移声明式技能 ════════

        // --- 位移类 ---
        windSoldierSkill: {
            icon: "🌬️", label: "狂风", targetType: "self", cooldown: 0, oneTime: "windSkillUsed",
            desc: "全场敌人击退2格（仅一次）",
            preCheck: (unit) => {
                if (unit.windSkillUsed) { showToast(trText(`狂风技能仅限一次`, `gale skill only limited to once`)); return false; }
                const enemies = gameState.units.filter(u => u.side !== unit.side && u.life > 0);
                if (enemies.length === 0) { showToast(trText(`场上没有敌方单位`, `on board no enemy unit`)); return false; }
                return true;
            },
            effects: [
                { type: "pushBack", value: 2, target: "allEnemies" }
            ]
        },
        scarecrowAttract: {
            icon: "🎃", label: "吸引", targetType: "self", cooldown: 0,
            desc: "吸引前一横行所有敌人到面前",
            preCheck: (unit) => {
                const forward = getForwardDelta(unit.side);
                const frontRow = unit.row + forward;
                if (frontRow < 0 || frontRow > 4) { showToast(trText(`前方没有横行`, `front no row`)); return false; }
                const enemies = gameState.units.filter(u => u.side !== unit.side && u.life > 0 && u.row === frontRow);
                if (enemies.length === 0) { showToast(trText(`前方横行没有敌人`, `front row no enemies`)); return false; }
                // v16.55：落点若有普通友方，且所有敌人都无法与友方重合，直接拒绝，避免空耗技能
                if (typeof hasBlockingAllyAt === 'function' && enemies.every(e =>
                    !(typeof canUnitOverlapEnemy === 'function' && canUnitOverlapEnemy(e))
                    && hasBlockingAllyAt(frontRow, unit.col, unit.side, null, e)
                )) {
                    showToast(trText(`🎃 前方落点有无法与敌方重合的友方，无法吸引`, `🎃 attract target blocked by an ally that cannot overlap enemies`));
                    return false;
                }
                return true;
            },
            effects: [
                { type: "pullToCaster", target: "frontRowEnemies" }
            ]
        },
        sirenPull: {
            icon: "🧜‍♀️", label: "拉拽", targetType: "enemy", cooldown: 4,
            desc: "将敌方向前拉一格",
            targetFilter: { pullable: true },
            effects: [
                { type: "pullForward", value: 1 }
            ]
        },
        correspondentMove: {
            icon: "📡", label: "位移至友方", targetType: "friendly", cooldown: 0,
            desc: "位移至任一友方处",
            targetFilter: { excludeSelf: true },
            preCheck: (unit) => {
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法位移！`, `🪞 ${unit.cardName} rooted by Shalin, cannot displace!`)); return false; }
                return true;
            },
            effects: [
                { type: "teleportToTarget" }
            ]
        },
        huYuanBingTeleport: {
            icon: "📡", label: "瞬移+护盾", targetType: "grid", cooldown: 4, selectMode: "grid",
            desc: "瞬移至任意格，同格友方+2护盾",
            gridFilter: "noEnemy",
            preCheck: (unit) => {
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法瞬移！`, `🪞 ${unit.cardName} rooted by Shalin, cannot teleport!`)); return false; }
                return true;
            },
            effects: [
                { type: "teleportToGrid" },
                { type: "addShield", value: 2, target: "sameCellFriendlies" }
            ]
        },
        cowboyPull: {
            icon: "🤠", label: "拉人", targetType: "friendly", cooldown: 4, selectMode: "twoStep",
            desc: "将友方拉至自己所在横线",
            step1: { type: "friendly", excludeSelf: true },
            step2: { type: "grid", gridFilter: "casterRow" },
            effects: [
                { type: "moveToGrid" }
            ]
        },
        singerSwap: {
            icon: "🎤", label: "换位", targetType: "friendly", cooldown: 4, selectMode: "twoStep",
            desc: "交换两个友方位置",
            step1: { type: "friendly", excludeSelf: true, checkBind: true },
            step2: { type: "friendly", excludeSelf: true, checkBind: true },
            effects: [
                { type: "swapPositions" }
            ]
        },
        cupidCharm: {
            icon: "💘", label: "共生死", targetType: "any", cooldown: 0, selectMode: "twoStep",
            desc: "共生死绑定两个单位（每回合1次，限2次；已被绑定或与第一步相同的单位不会被选中，失败不消耗次数）",
            useCountField: "cupidUseCount", useCountMax: 2,
            step1: { type: "any", excludeSelf: true, filter: cupidCharmTargetCheck },
            step2: { type: "any", excludeSelf: true, filter: cupidCharmTargetCheck },
            preCheck: (unit) => {
                if ((unit.cupidUseCount || 0) >= 2) { showToast(trText(`爱神技能已用完（最多2次）`, `Cupid skill uses exhausted (up to 2 times)`)); return false; }
                // v16.82：至少要有 2 个「可绑定」的其他单位（存活、非镜像、未被绑定）——否则开技能必然绑不上，
                // 提前拒绝而不是让玩家进到选目标里空耗一轮
                const free = gameState.units.filter(u => u.id !== unit.id && u.life > 0 && !u.pendingRevive && !u.isMirror && !u.cupidPair);
                if (free.length < 2) { showToast(trText(`场上需要至少2个未被爱神绑定的其他单位`, `need at least 2 other units not yet bound by Cupid`)); return false; }
                return true;
            },
            effects: [
                { type: "setCupidPair" }
            ]
        },
        shaLinBind: {
            icon: "🪞", label: "定身", targetType: "grid", cooldown: 4, selectMode: "grid",
            desc: "定身格持续4小回合，踏入按剩余（限2次）",
            useCountField: "shaLinUseCount", useCountMax: 2,
            gridFilter: "any",
            preCheck: (unit) => {
                if ((unit.shaLinUseCount || 0) >= 2) { showToast(trText(`纱琳技能已用完（最多2次）`, `Shalin skill uses exhausted (up to 2 times)`)); return false; }
                return true;
            },
            effects: [
                { type: "setShaLinBind" }
            ]
        },

        // --- 增益类 ---
        flagBearerBuff: {
            icon: "🚩", label: "免物伤", targetType: "friendly", cooldown: 0,
            desc: "使友方下个敌方回合免疫物伤（麻木者不可选）",
            // v16.86：麻木者不能获得任何减伤/免疫（绝对免疫除外），选中只会浪费技能——高亮/点击/AI 统一排除
            targetFilter: { notCardName: "麻木者" },
            effects: [
                { type: "buff", buff: "flagBearerProtectTurn", value: 2 }
            ]
        },
        drummerBuff: {
            icon: "🥁", label: "鼓舞", targetType: "friendly", cooldown: 0, selectMode: "multi",
            desc: "周围八格内最多3个友方伤害+1（物伤/法伤均生效，无数量限制）",
            maxSelect: 3, range: 1, excludeSelf: true, confirmButton: true,
            effects: [
                { type: "buff", buff: "tempAttackBonus", value: 1, addMode: true }
            ]
        },
        hornSoldierBuff: {
            icon: "📯", label: "吹号", targetType: "friendly", cooldown: 4, selectMode: "multi",
            desc: "自身+2队友移速+1，下回合恢复半伤",
            maxSelect: 2, range: 1, excludeSelf: true, confirmButton: true,
            effects: [
                { type: "buff", buff: "movesLeftThisTurn", value: 1, addMode: true, target: "self" },
                { type: "buff", buff: "hornRecoveryTurns", value: 2, target: "self" },
                { type: "buff", buff: "movesLeftThisTurn", value: 1, addMode: true },
                { type: "buff", buff: "hornRecoveryTurns", value: 2 }
            ]
        },
        zhongyiHeal: {
            icon: "💊", label: "治疗", targetType: "friendly", cooldown: 0, selectMode: "multi", confirmButton: true, oneTime: "zhongyiHealUsed",
            desc: "治疗3个友方+1血（每回合1次）",
            maxSelect: 3,
            preCheck: (unit) => {
                if (unit.zhongyiHealUsed) { showToast(trText(`${unit.cardName} 本回合已治疗`, `${unit.cardName} this turn heal`)); return false; }
                return true;
            },
            effects: [
                { type: "heal", value: 1, clearPendingDeath: true }
            ]
        },
        witchBuff: {
            icon: "🔮", label: "法伤庇护", targetType: "friendly", cooldown: 0, selectMode: "multi",
            desc: "周围友方本回合受法伤-3/2/1",
            range: 1, excludeSelf: true, confirmButton: true,
            preSelect: async (unit) => {
                const countOpts = ["1", "2", "3"];
                const sel = await showSelect(countOpts.map(c => `${c}. 庇护${c}个友方（每人法伤-${4-parseInt(c)}）`), `魔女选择庇护人数`);
                if (sel === -1) { showToast(trText(`取消庇护`, `cancel shelter`)); return false; }
                gameState.declarativeMaxSelect = parseInt(countOpts[sel]);
                gameState.declarativeWitchReduce = 4 - parseInt(countOpts[sel]);
                return true;
            },
            effects: [
                { type: "witchProtect" }
            ]
        },

        // --- 献祭类 ---
        superMaleSkill: {
            icon: "💪", label: "祭献", targetType: "friendly", cooldown: 0, selectMode: "multi",
            desc: "献祭周围友方（每个受1点不可抵挡伤害），自身下次攻击伤害+1/人（可累计，每回合1次）",
            maxSelect: 99, range: 1, excludeSelf: true, toggle: true, confirmButton: true,
            effects: [
                { type: "sacrifice", buff: "nextAttackBonus" }
            ]
        },

        // --- 蓄力类 ---
        halberdierCharge: {
            icon: "⚔️", label: "蓄力横扫", targetType: "self", cooldown: 0, oneTime: "halberdierSkillUsed",
            chargingField: "halberdierCharging",
            desc: "蓄力横扫，下回合3真伤（仅一次）",
            preCheck: (unit) => {
                if (unit.halberdierSkillUsed) { showToast(trText(`戟兵已经使用过蓄力横扫`, `Halberdier has already used charge sweep`)); return false; }
                if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经行动过，无法蓄力`, `already this turn acted, cannot charge`)); return false; }
                return true;
            },
            effects: [
                { type: "startCharge", chargeType: "halberdier" },
                { type: "modifyAttacks", value: -1, target: "self" }
            ]
        },
        // 机车党蓄力：点击技能进入蓄力，每个我方回合开始选择继续蓄力或释放
        motorcyclistCharge: {
            icon: "🏍️", label: "蓄力", targetType: "self", cooldown: 0, selectMode: "self",
            chargingField: "motCharging",
            desc: "蓄力1/2/3个我方回合，蓄力完成的回合移速+3/6/9（蓄力期间不能移动，蓄力完成的回合不能再蓄力）",
            preCheck: (unit) => {
                if (unit.motCharging) { showToast(trText(`${unit.cardName} 正在蓄力中`, `${unit.cardName} currently while charging`)); return false; }
                if (unit.motReleaseTurn) { showToast(trText(`${unit.cardName} 蓄力完成的回合不能再蓄力`, `${unit.cardName} charge complete of turn cannot then charge`)); return false; }
                if (unit.moved) { showToast(trText(`${unit.cardName} 已经移动过，无法蓄力`, `${unit.cardName} already move, cannot charge`)); return false; }
                return true;
            },
            effects: [
                { type: "motorcyclistCharge" }
            ]
        },
        // 炽炎射手蓄力：点击技能进入蓄力，每个我方回合开始选择继续蓄力或释放
        blazeArcherCharge: {
            icon: "🔥", label: "蓄力", targetType: "self", cooldown: 0, selectMode: "self",
            chargingField: "blazeCharging",
            desc: "蓄力1/2/3个我方回合（期间不能攻击，可以移动），蓄力完成的回合攻击速度+1/2/3次，每次攻击+0/1/1法伤（蓄力完成的回合不能再蓄力）",
            preCheck: (unit) => {
                if (unit.blazeCharging) { showToast(trText(`${unit.cardName} 正在蓄力中`, `${unit.cardName} currently while charging`)); return false; }
                if (unit.blazeReleaseTurn) { showToast(trText(`${unit.cardName} 蓄力完成的回合不能再蓄力`, `${unit.cardName} charge complete of turn cannot then charge`)); return false; }
                return true;
            },
            effects: [
                { type: "blazeArcherCharge" }
            ]
        },
        // 琴魔蓄力：选中一横行，下个我方回合对该行所有敌人造成3点法伤
        qinmoCharge: {
            icon: "🎵", label: "蓄力横行", targetType: "grid", cooldown: 0, selectMode: "grid",
            desc: "蓄力选中一横行（不能攻击，可以移动），下个我方回合对该横行所有敌人造成3点法伤",
            gridFilter: "any",
            preCheck: (unit) => {
                if (unit.qinmoCharging) { showToast(trText(`${unit.cardName} 正在蓄力中`, `${unit.cardName} currently while charging`)); return false; }
                if (unit.qinmoReleaseTurn) { showToast(trText(`${unit.cardName} 蓄力完成的回合不能再蓄力`, `${unit.cardName} charge complete of turn cannot then charge`)); return false; }
                return true;
            },
            effects: [
                { type: "qinmoCharge" }
            ]
        },
        // 双剑为普通攻击形式（v16.37：攻击按钮选格蓄力——镜中人式交互），不再需要技能按钮
        // dualswordAOE 的蓄力逻辑由 targeting.handleCellClick → startDualswordCharge 处理（skill-charge.js）

        // 风女：二选一技能（风暴冲击/能量爆发）
        windGirlSkill: {
            icon: "🌪️", label: "风女技能", targetType: "self", cooldown: 0, selectMode: "confirm",
            desc: "二选一：1.风暴冲击—对正前方3格内最近敌人所在格所有敌人造成1法伤并得1能量(上限3) 2.能量爆发—消耗所有能量，每点+1普攻次数",
            preCheck: (unit) => {
                if (unit.windGirlSkillUsedThisTurn) { showToast(trText(`${unit.cardName} 本回合已使用过技能`, `${unit.cardName} this turn skill already used`)); return false; }
                return true;
            },
            effects: [
                { type: "windGirlChoice" }
            ]
        },

        // 涅墨西斯：因果狙击（锁定1~3个敌人，确认后不能切换追加；按锁定数量延迟触发回合）
        nemesisSnipe: {
            icon: "🎯", label: "因果狙击", targetType: "enemy", cooldown: 0, selectMode: "multi",
            targetFilter: { notCardName: "双鱼座" },  // v18.91：双鱼座无法被锁定（同格有普通敌人时锁普通敌人即可覆盖该格）
            desc: "锁定场上1~3个敌人（确认后不能切换追加）：锁1个→下个我方回合开始、锁2个→下下个我方回合开始、锁3个→下下下个我方回合开始，对被锁定敌人当前所在格内所有敌人造成3真伤；目标死亡/被移除则立即结算；全部目标死亡则技能不冷却；触发后冷却7小回合；敌方有显眼包时，所选目标中必须包含显眼包",
            maxSelect: 3, range: 99, confirmButton: true,
            preCheck: (unit) => {
                if ((unit.skillCooldown || 0) > 0) { showToast(trText(`🎯 ${unit.cardName} 冷却中（${unit.skillCooldown}回合）`, 'Nemesis on cooldown')); return false; }
                // 锁定等待触发期间禁用（触发后才进入冷却）
                if ((gameState.nemesisSnipes || []).some(s => !s.settled && s.casterId === unit.id)) { showToast(trText(`🎯 ${unit.cardName} 因果狙击已在锁定中（等待触发）`, 'Nemesis already sniping')); return false; }
                const enemies = gameState.units.filter(u => u.side !== unit.side && u.life > 0 && !isPisces(u));
                if (!enemies.length) { showToast(trText('🎯 场上没有可锁定的敌人', 'No enemies to lock')); return false; }
                return true;
            },
            effects: [
                { type: "nemesisSnipe" }
            ]
        },

        // 雅典娜：格挡（信息不对称技能——激活完全静默，无日志/toast/UI变化）
        athenaAegisSkill: {
            icon: "🛡️", label: "格挡", targetType: "self", cooldown: 0, hideUsedState: true,
            desc: "在我方回合决定是否将下一敌方回合受到的第一次伤害格挡（格挡可以免疫此次伤害，敌方不知道我方的选择）。若格挡成功则自己获得1护盾（通过格挡上限叠加2护盾）并对攻击者-1法伤，若敌方未攻击自己则-1生命。格挡判定后净化自身控制与负面效果（眩晕/沉默/弱化/致盲/定身/鼠疫；无论格挡成功或失败）。（每回合使用一次）",
            effects: [
                { type: "athenaActivate" }
            ]
        },

        // 刀魔：瞬移斩（限1次；被动每4次普攻恢复次数）
        bladeDemonStrike: {
            icon: "🌀", label: "魔影瞬斩", targetType: "grid", cooldown: 0, oneTime: "bladeDemonSkillUsed",
            selectMode: "grid", gridFilter: "bladeDemonTeleport",
            desc: "位移至曼哈顿距离≤2格的任一格（不能进入敌方城池行），对该格内所有敌人造成1物伤并眩晕2小回合（限1次，被动可恢复；可在移动/攻击后使用，使用后本回合不能移动/攻击）",
            preCheck: (unit) => {
                if (unit.bladeDemonSkillUsed) { showToast(trText(`🌀 ${unit.cardName} 的瞬斩已使用，需每4次普攻恢复`, `🌀 ${unit.cardName}'s strike already used; restore it with 4 basic attacks`)); return false; }
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法位移！`, `🪞 ${unit.cardName} rooted by Shalin, cannot displace!`)); return false; }
                return true;
            },
            effects: [
                { type: "bladeDemonStrike" }
            ]
        },

        // --- 特殊类 ---
        knightExecute: {
            icon: "🗡️", label: "秒杀前一格", targetType: "enemy", cooldown: 0, oneTime: "knightSkillUsed",
            desc: "秒杀正前方1格敌人（仅一次；双鱼座无法被秒杀命中）",
            targetFilter: { frontAdjacent: true, notCardName: "双鱼座" },
            preCheck: (unit) => {
                if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`${unit.cardName} 已经攻击过，不能使用秒杀`, `${unit.cardName} has already attacked, cannot use execute`)); return false; }
                if (unit.knightSkillUsed) { showToast(trText(`骑士已经使用过秒杀技能`, `Knight has already used execute skill`)); return false; }
                // 双鱼座无法被秒杀命中：前方只剩双鱼座时不算有目标，避免空放浪费一次性技能
                const forward = getForwardDelta(unit.side);
                const hasTarget = gameState.units.some(u => u.side !== unit.side && u.life > 0 && u.row === unit.row + forward && u.col === unit.col && !isPisces(u));
                if (!hasTarget) { showToast(trText(`前方没有可秒杀的目标`, `front no can execute target`)); return false; }
                return true;
            },
            effects: [
                { type: "knightKill" },
                { type: "buff", buff: "speed", value: 1, target: "self" },
                { type: "modifyAttacks", value: -1, target: "self" }
            ]
        },
        slaveTransform: {
            icon: "⛓️", label: "变形", targetType: "self", cooldown: 0, oneTime: "transformUsed", noGlobalSkillLock: true,
            desc: "消耗三张奴隶变形为任意单位",
            preCheck: (unit) => {
                if (unit.transformUsed) { showToast(trText(`已经使用过变形技能`, `has already used transform skill`)); return false; }
                const slaveCards = gameState.players[unit.side].hand.filter(c => c.name === "奴隶");
                if (slaveCards.length < 2) { showToast(trText(`手牌中需要至少两张奴隶卡牌才能变形`, `hand needs at least two Slave card card to transform`)); return false; }
                return true;
            },
            effects: [
                { type: "transform" }
            ]
        },
        jinWeiDisable: {
            icon: "🔒", label: "禁用对手手牌", targetType: "none", cooldown: 0,
            desc: "禁用对手一张手牌（持续2小回合）",
            preCheck: (unit) => {
                const enemySide = unit.side === SIDE_PLAYER0 ? SIDE_PLAYER1 : SIDE_PLAYER0;
                if (gameState.players[enemySide].hand.length === 0) { showToast(trText(`对手没有手牌可以禁用`, `opponent no hand can disabled`)); return false; }
                return true;
            },
            effects: [
                { type: "disableHandCard" }
            ]
        },
        zhanYueSkill: {
            icon: "🔪", label: "斩月", targetType: "self", cooldown: 0,
            desc: "标记/斩杀标记中HP≤2的敌人",
            preSelect: async (unit) => {
                const marked = gameState.zhanYueMarkedEnemyIds || [];
                const hasMarked = marked.length > 0;
                const options = [];
                if (!hasMarked) options.push("标记：自动标记前两行所有敌人");
                else {
                    options.push("标记：追加标记前两行敌人");
                    const executable = gameState.units.filter(u => marked.includes(u.id) && u.life > 0 && u.life <= 2 && !isPisces(u));
                    if (executable.length > 0) options.push(`斩杀：消灭${executable.length}个被标记且HP≤2的敌人`);
                }
                if (options.length === 0) { showToast(trText(`没有可执行的操作`, `no can executes of action`)); return false; }
                const aiChoice = (opts) => {
                    for (let i = 0; i < opts.length; i++) { if (opts[i].includes('斩杀')) return i; }
                    return 0;
                };
                // 联机修复：显式指定决策方为施法者阵营（否则主机重放时 decisionSide 可能按未同步的 turn 算错，弹窗落在主机端导致客机无法选择）
                if (typeof networkPromptSide !== "undefined") networkPromptSide = unit.side;
                const choice = await showSelect(options, `🔪 斩月：选择操作`, { aiChoice });
                if (choice === -1) { showToast(trText(`取消斩月技能`, `cancel Crescent Blade skill`)); return false; }
                gameState.declarativeZhanYueChoice = choice;
                return true;
            },
            effects: [
                { type: "zhanYue" }
            ]
        },
        // --- 标枪手突刺（强化普攻） ---
        spearmanThrust: {
            icon: "🔱", label: "突刺", targetType: "self", cooldown: 0,
            isAttackSubstitute: true,
            chargeField: "spearmanCharges",
            ignoresBlind: true,
            desc: "消耗1次强化普攻，+1物伤，向前突进1格并对突刺后所在格与前一格内所有敌人造成AOE伤害。击杀后本回合普攻次数刷新。",
            preCheck: (unit) => {
                if ((unit.spearmanCharges || 0) <= 0) { showToast(trText(`没有强化普攻可用`, `no empower basic attack available`)); return false; }
                if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`本回合攻击次数已用完`, `this turn attack count exhausted`)); return false; }
                return true;
            },
            effects: [
                { type: "modifyAttacks", value: -1, target: "self" },
                { type: "spearmanThrust" }
            ]
        },
        // --- 反击兵蓄势反击 ---
        counterBrace: {
            icon: "🛡️", label: "蓄势反击", targetType: "self", cooldown: 0,
            useCountField: "counterUseCount", useCountMax: 2,
            desc: "自己获得2点护盾，本回合禁止移动和普通攻击；下回合爆炸；护盾损耗转化为下次普攻增伤",
            preCheck: (unit) => {
                if ((unit.counterUseCount || 0) >= 2) { showToast(trText(`蓄势反击已用完（最多2次）`, `Brace Counter used up (up to 2 times)`)); return false; }
                if (unit.braceActive) { showToast(trText(`已经处于蓄势反击状态`, `already is in Brace Counter state`)); return false; }
                return true;
            },
            effects: [
                { type: "counterBrace" }
            ]
        },
        // --- 火神强化 ---
        fireGodEmpower: {
            icon: "🔥", label: "强化", targetType: "self", cooldown: 0, oneTime: "fireGodSkillUsed",
            desc: "本回合及下两个我方回合内攻击范围变为正前方3格，且普通攻击变为AOE（对攻击范围内所有敌人造成伤害）（仅一次）",
            preCheck: (unit) => {
                if (unit.fireGodSkillUsed) { showToast(trText(`火神强化已使用（仅一次）`, `Fire God empower use (only once)`)); return false; }
                return true;
            },
            effects: [
                { type: "fireGodEmpower" }
            ]
        },
        // --- 影舞姬：飞扇 ---
        shadowFan: {
            icon: "🪭", label: "飞扇", targetType: "enemy", cooldown: 4, cooldownField: "fanCooldown",
            desc: "对正前方同列距离3内的一个敌方造成2点法伤（无可选目标则空放）",
            targetFilter: { shadowFanRange: true },
            preCheck: (unit) => {
                if ((unit.fanCooldown || 0) > 0) { showToast(trText(`飞扇冷却中`, `Flying Fan on cooldown`)); return false; }
                if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经攻击过，无法使用飞扇`, `already this turn attacked, cannot use Flying Fan`)); return false; }
                return true;
            },
            preSelect: async (unit) => {
                const forward = getForwardDelta(unit.side);
                const hasTarget = gameState.units.some(u => u.side !== unit.side && u.life > 0 && !u.isMirror && u.absoluteImmunityTurns <= 0 && u.col === unit.col && (u.row - unit.row) * forward > 0 && (u.row - unit.row) * forward <= 3);
                if (!hasTarget) {
                    addLog(trText(`🪭 ${unit.cardName} 飞扇空放（无目标）`, `🪭 ${unit.cardName} Flying Fan wasted (no target)`));
                    showToast(trText(`🪭 飞扇空放`, `🪭 Flying Fan wasted`));
                    unit.attacksLeftThisTurn = Math.max(0, unit.attacksLeftThisTurn - 1);
                    unit.fanCooldown = 4;
                    if (unit.life > 0) {
                        gameState.awaitingGlide = true;
                        gameState.glideUnitId = unit.id;
                        showToast(trText(`💃 可自由滑步1格`, `💃 can freely glide 1 tiles`));
                    }
                    return 'consumed';
                }
                return true;
            },
            effects: [
                { type: "modifyAttacks", value: -1, target: "self" },
                { type: "damage", value: 2, dmgType: "🔮" }
            ]
        },
        // --- 影舞姬：旋风踢 ---
        shadowKick: {
            icon: "🦵", label: "旋风踢", targetType: "grid", cooldown: 4, cooldownField: "kickCooldown", selectMode: "grid",
            gridFilter: "distance2",
            desc: "位移2格（任意方向，可原地释放），对终点所在横行的所有敌方造成1点法伤并眩晕2小回合",
            preCheck: (unit) => {
                if ((unit.kickCooldown || 0) > 0) { showToast(trText(`旋风踢冷却中`, `Tornado Kick on cooldown`)); return false; }
                if (unit.attacksLeftThisTurn <= 0) { showToast(trText(`本回合已经攻击过，无法使用旋风踢`, `already this turn attacked, cannot use Tornado Kick`)); return false; }
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法位移！`, `🪞 ${unit.cardName} rooted by Shalin, cannot displace!`)); return false; }
                return true;
            },
            effects: [
                { type: "modifyAttacks", value: -1, target: "self" },
                { type: "shadowKick" }
            ]
        },
        // --- 游击兵：突袭（位移恰好3格 + 终点格敌方-1物伤；击杀刷新技能次数由被动处理） ---
        guerrillaRush: {
            icon: "🏹", label: "突袭", targetType: "grid", cooldown: 0, selectMode: "grid",
            gridFilter: "guerrillaDist3",
            desc: "位移3格（可折返，如'前后前'；落点为曼哈顿距离1或3的任意格，跳格直达/可与敌方重合，不可入敌方城池）并对终点格内所有敌方造成1点物理伤害；使用后仍可普攻，但本回合不能再移动；造成击杀刷新本回合技能次数",
            preCheck: (unit) => {
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法位移！`, `🪞 ${unit.cardName} rooted by Shalin, cannot displace!`)); return false; }
                return true;
            },
            effects: [
                { type: "guerrillaRush" }
            ]
        },
        // --- 炸弹兵：自爆（3×3 敌方4物伤，自身死亡，可空爆） ---
        bomberSelfDestruct: {
            icon: "💥", label: "自爆", targetType: "self", cooldown: 0, selectMode: "single",
            desc: "对自身所在格及周围八格（3×3）内所有敌方造成4点物理伤害，随后自身死亡；可空爆（范围内无敌方也能引爆）",
            effects: [
                { type: "bomberSelfDestruct" }
            ]
        },
        // --- 雷兵：埋雷（3×3选格，下回合生效；敌方走入触发4物伤；仅2次） ---
        minePlant: {
            icon: "💣", label: "埋雷", targetType: "grid", cooldown: 0, selectMode: "grid",
            gridFilter: "mineSpot",
            useCountField: "mineCount", useCountMax: 2,  // 按钮显示"埋雷 (0/2)"；选雷时 finishDeclarativeSkill 自动 +1（占用一次机会）
            desc: "本回合选择周围（所在格及周围八格）一格埋雷（不能为我方城池或已埋雷的格子）；下个我方回合埋好（埋好雷的回合不能再次选择格子）；仅限2次。敌方走入（含位移进入）雷格，该格内所有敌方受到4点物伤；若埋好时该格已有敌方则直接触发",
            preCheck: (unit) => {
                if (unit.shaLinBindTurn > 0) { showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法行动！`, `🪞 ${unit.cardName} rooted by Shalin, cannot act!`)); return false; }
                if (unit.mineJustPlanted) { showToast(trText(`💣 本回合已埋好雷，不能再次选择格子`, `💣 Mine planted this turn, cannot choose another tile`)); return false; }
                if ((unit.mineCount || 0) >= 2) { showToast(trText(`💣 雷已埋满2颗`, `💣 Already planted 2 mines`)); return false; }
                if (unit.minePending) { showToast(trText(`💣 已有待埋的雷（下回合生效）`, `💣 A mine is pending (activates next turn)`)); return false; }
                return true;
            },
            effects: [
                { type: "minePlant" }
            ]
        },
        // --- 狮子座：吸收友方移动次数（1~3个，每回合限用一次） ---
        leoAbsorbMove: {
            icon: "🦁", label: "吸移动", targetType: "friendly", cooldown: 0, selectMode: "multi", confirmButton: true,
            maxSelect: 3,
            desc: "选择场上1~3个仍有移动次数的友方，消耗其全部剩余移动次数并各+1至自身（每回合限用一次）",
            preCheck: (unit) => {
                const movable = gameState.units.some(u => u.side === unit.side && u.life > 0 && u.id !== unit.id && (u.movesLeftThisTurn || 0) > 0);
                if (!movable) { showToast(trText(`🦁 场上没有可吸收移动次数的友方`, `🦁 no ally with remaining moves to absorb`)); return false; }
                return true;
            },
            effects: [
                { type: "leoAbsorbMove" }
            ]
        },
        // --- 金牛座：天罚标记（选1敌方标记，下个金牛座回合开始结算等同自身剩余血量的物伤；每局仅1次） ---
        taurusMark: {
            icon: "♉", label: "天罚标记", targetType: "enemy", cooldown: 0, oneTime: "taurusMarkUsed",
            targetFilter: { frontOrSelf: true, notCardName: "双鱼座" },  // v18.91：双鱼座无法被天罚标记
            desc: "选择所在格及正前方一格内的1个敌方标记「天罚」：金牛座下一次我方回合开始时，对该目标造成等同金牛座当前剩余血量的物伤（每局仅1次）",
            preCheck: (unit) => {
                if (unit.taurusMarkUsed) { showToast(trText("♉ 天罚标记已使用（仅一次）", "♉ Taurus mark used (only once)")); return false; }
                if (unit.taurusMarkedTargetId != null) { showToast(trText("♉ 已标记目标，等待下回合结算", "♉ Target already marked, waiting for next turn resolution")); return false; }
                // 范围预检查：所在格或正前方一格内有敌方才能标记
                const fwd = getForwardDelta(unit.side);
                const fr = unit.row + fwd;
                const hasTarget = gameState.units.some(u => u.side !== unit.side && u.life > 0 && u.col === unit.col && (u.row === unit.row || (fr >= 0 && fr <= 4 && u.row === fr)));
                if (!hasTarget) { showToast(trText("♉ 所在格及正前方一格内没有敌方", "♉ No enemy in own tile or the tile directly ahead")); return false; }
                return true;
            },
            effects: [
                { type: "taurusMark" }
            ]
        },
        // --- 处女座：圣盾祝福（选1友方持续霸体+每回合恢复1护盾，处女座死亡后失效；每局仅1次） ---
        virgoBless: {
            icon: "♍", label: "圣盾祝福", targetType: "friendly", cooldown: 0, oneTime: "virgoBlessUsed",
            desc: "选定1个友方施加圣盾祝福：持续霸体（免疫控制和负面效果）+ 每回合获得1点护盾（通过处女座技能获得的护盾存储上限1）；选定后不可切换（每局仅1次）",
            preCheck: (unit) => {
                if (unit.virgoBlessUsed) { showToast(trText("♍ 圣盾祝福已使用（仅一次）", "♍ Virgo blessing used (only once)")); return false; }
                return true;
            },
            effects: [
                { type: "virgoBless" }
            ]
        },
        // --- 双子座：双子幻影（选左侧或右侧相邻格生成复制初始属性的幻影，随本体一起消失；每局仅1次） ---
        // 生成条件=一般放置条件：目标格无普通敌方 + 友方重叠未超上限 + 非敌方城池行（不要求空格，可与友方同格）
        geminiPhantom: {
            icon: "♊", label: "双子幻影", targetType: "grid", cooldown: 0, selectMode: "grid",
            gridFilter: "geminiSide", oneTime: "geminiPhantomUsed",
            desc: "选择左侧或右侧相邻格，生成1个复制双子座初始属性的幻影（正常单位、无时间限制、随本体消失；目标格满足一般放置条件即可，不要求空格；每局仅1次）",
            preCheck: (unit) => {
                if (unit.geminiPhantomUsed) { showToast(trText("♊ 双子幻影已使用（仅一次）", "♊ Gemini phantom used (only once)")); return false; }
                if (unit.geminiPhantomId != null) { showToast(trText("♊ 已有幻影在场", "♊ Phantom already on field")); return false; }
                // 一般放置条件检查：左/右相邻格至少一侧可生成（无普通敌方 + 友方重叠未满 + 非敌方城池行）
                // v16.44：敌方双鱼座可与我方重合，不阻挡幻影生成；其它敌方仍阻挡
                const enemyCastleRow = unit.side === SIDE_PLAYER0 ? 0 : 4;
                const sideOk = (c) => {
                    if (c < 0 || c > 2) return false;
                    if (unit.row === enemyCastleRow) return false;  // 相邻格若在敌方城池行不可生成
                    if (hasBlockingEnemyAt(unit.row, c, unit.side, null)) return false;
                    if (!canAddUnit(unit.row, c, unit.side)) return false;
                    return true;
                };
                const hasSide = sideOk(unit.col - 1) || sideOk(unit.col + 1);
                if (!hasSide) { showToast(trText("♊ 左右没有满足生成条件的格子", "♊ No valid tile beside to spawn phantom")); return false; }
                return true;
            },
            effects: [
                { type: "geminiPhantom" }
            ]
        },
        // --- 镜中人：生成镜像 ---
        mirrorSpawn: {
            icon: "🪞", label: "生成镜像", targetType: "self", cooldown: 0, oneTime: "mirrorSkillUsed",
            desc: "以中线为对称轴生成镜像（仅一次）",
            preCheck: (unit) => {
                if (unit.mirrorSkillUsed) { showToast(trText(`生成镜像已使用（仅一次）`, `spawns mirror use (only once)`)); return false; }
                if (getMirrorOf(unit)) { showToast(trText(`已有镜像`, `has mirror`)); return false; }
                return true;
            },
            effects: [
                { type: "mirrorSpawn" }
            ]
        },
        // --- 赫菲斯托斯：锻造方块 ---
        hephaestusBlock: {
            icon: "🧱", label: "锻造方块", targetType: "grid", cooldown: 0, selectMode: "grid",
            useCountField: "hephaestusUseCount", useCountMax: 3,
            gridFilter: "notEnemyCastle",
            desc: "在非敌方城池格生成方块（敌方不可走入/走出），对方块格及十字4格敌人造成1法伤",
            preCheck: (unit) => {
                if ((unit.hephaestusUseCount || 0) >= 3) { showToast(trText(`锻造方块已用完（最多3次）`, `forge block used up (up to 3 times)`)); return false; }
                return true;
            },
            effects: [
                { type: "hephaestusBlock" }
            ]
        },
        // --- 同化师：同化 ---
        assimilate: {
            icon: "🧬", label: "同化", targetType: "friendly", cooldown: 0, excludeSelf: true,
            targetFilter: { notAssimilator: true },
            desc: "将一个友方变为同化者（3血1法伤，共享生命）",
            preCheck: (unit) => {
                const friends = gameState.units.filter(u => u.side === unit.side && u.id !== unit.id && u.life > 0 && !u.isAssimilator);
                if (friends.length === 0) { showToast(trText(`没有可同化的友方单位`, `no can assimilate of ally unit`)); return false; }
                return true;
            },
            effects: [
                { type: "assimilate" }
            ]
        },
        // --- 绫罗：放绫罗 ---
        riluoRelease: {
            icon: "🧵", label: "放绫罗", targetType: "grid", cooldown: 0, selectMode: "grid",
            gridFilter: "nearby1",
            desc: "将绫罗放至所在格及九宫格内任一格（放出当回合攻击次数+1）",
            preCheck: (unit) => {
                if ((unit.riluoReleaseCount || 0) <= 0) { showToast(trText(`绫罗已放出3次，无法再放出`, `Ling Luo release 3 times, cannot release again`)); return false; }
                if (unit.riluoPlaced) { showToast(trText(`绫罗已离身，只能回绫罗`, `Ling Luo leaves, can only recall Ling Luo`)); return false; }
                return true;
            },
            effects: [
                { type: "riluoRelease" }
            ]
        },
        // --- 绫罗：位移留绫罗 ---
        riluoDash: {
            icon: "💨", label: "位移留绫罗", targetType: "grid", cooldown: 0, selectMode: "grid",
            gridFilter: "adjacent1",
            desc: "位移至周围一格并将绫罗留在原地（当回合攻击次数+1）",
            preCheck: (unit) => {
                if ((unit.riluoReleaseCount || 0) <= 0) { showToast(trText(`绫罗已放出3次，无法再放出`, `Ling Luo release 3 times, cannot release again`)); return false; }
                if (unit.riluoPlaced) { showToast(trText(`绫罗已离身，只能回绫罗`, `Ling Luo leaves, can only recall Ling Luo`)); return false; }
                return true;
            },
            effects: [
                { type: "riluoDash" }
            ]
        },
        // --- 强欲者：技能1 给予自身绝对免疫 + 1层反噬（每回合1次） ---
        greedySelf: {
            icon: "💪", label: "贪婪", targetType: "self", cooldown: 0, noGlobalSkillLock: true,
            desc: "给予自己绝对免疫（持续到下个我方回合开始），同时给自己+1层反噬（持续到下下下个我方回合结束，叠加重置，达2层直接移除下场，不触发复活/亡语/鼠疫；不算击杀，但正常发放赏金）。每回合限1次",
            preCheck: (unit) => {
                if (unit.greedySelfUsed) { showToast(trText('💪 强欲者本回合已用过「贪婪」', '💪 Greedy One already used Lust this turn')); return false; }
                return true;
            },
            effects: [
                { type: "greedySelf" }
            ]
        },
        // --- 强欲者：技能2 转移自身全部反噬到任选友方（每回合1次） ---
        greedyTransfer: {
            icon: "🔀", label: "转嫁", targetType: "friendly", excludeSelf: true, cooldown: 0, noGlobalSkillLock: true,
            desc: "将自身全部反噬转移到任一友方身上（转移立即算叠加，达2层者同样直接移除下场，不触发复活/亡语/鼠疫；不算击杀，但正常发放赏金）。每回合限1次",
            preCheck: (unit) => {
                if (unit.greedyTransferUsed) { showToast(trText('🔀 强欲者本回合已用过「转嫁」', '🔀 Greedy One already used Transfer this turn')); return false; }
                if ((unit.stallStacks || 0) <= 0) { showToast(trText('🔀 自身没有反噬可转移', '🔀 no backlash stacks on self to transfer')); return false; }
                const otherAlly = gameState.units.some(x => x.side === unit.side && x.life > 0 && x.id !== unit.id && !x.isMirror);
                if (!otherAlly) { showToast(trText('🔀 场上没有其他可转移的友方', '🔀 no other friendly unit to transfer to')); return false; }
                return true;
            },
            effects: [
                { type: "greedyTransfer" }
            ]
        },
        // --- 色欲者·邪吻：标记一个己方友方（被标记的不能再被标记；色欲者自身不可被标记；全队共享；长期保留，被标记单位死亡/离场时清除） ---
        lustKiss: {
            icon: "💋", label: "邪吻", targetType: "friendly", excludeSelf: true, cooldown: 0, noGlobalSkillLock: true, oncePerTurn: "lustKissUsedThisTurn", targetFilter: { notKissMarked: true, notCardName: "色欲者", notCardNames: ["守卫", "盾兵"] },  // 已带邪吻 / 色欲者 / 可替伤单位（守卫、盾兵）不可被标记
            desc: "标记一个己方友方（被标记的不能再被标记；色欲者不能被邪吻标记，色欲者A也不能给色欲者B邪吻）。每回合限1次",
            preCheck: (unit) => {
                if (unit.lustKissUsedThisTurn) { showToast(trText('💋 色欲者本回合已用过邪吻', '💋 Lust already used Kiss this turn')); return false; }
                const kissMarks = gameState.kissMarks || [];
                const candidates = gameState.units.filter(x => x.side === unit.side && x.life > 0 && !x.isMirror && x.cardName !== "色欲者" && !kissMarks.some(k => k.unitId === x.id));
                if (candidates.length === 0) { showToast(trText('💋 没有可邪吻标记的友方（未被标记的非色欲者友方）', '💋 no friendly unit to kiss-mark')); return false; }
                return true;
            },
            effects: [
                { type: "lustKiss" }
            ]
        },
        // --- 色欲者·谄媚（v11.38）：选中一个敌方，该敌方在下个敌方回合无法通过任何方式对带邪吻的友方造成任何伤害 ---
        //     统一判定 isFlatterBlocked：伤害管线咽喉拦截 + 秒杀/斩杀拦截 + 技能目标过滤 + 替伤拦截（色欲者不被邪吻标记故不受保护） ---
        lustFlatter: {
            icon: "🎭", label: "谄媚", targetType: "enemy", cooldown: 0, noGlobalSkillLock: true, oncePerTurn: "lustFlatterUsedThisTurn", targetFilter: { notCardName: "双鱼座" },  // v18.91：双鱼座无法被谄媚
            desc: "选中一个敌方，该敌方在下个敌方回合无法通过任何方式对带邪吻标记的己方友方造成任何伤害（普攻/技能/秒杀/AOE/装备与机制伤害全覆盖；绝对免疫目标无效）。每回合限1次",
            preCheck: (unit) => {
                if (unit.lustFlatterUsedThisTurn) { showToast(trText('🎭 色欲者本回合已用过谄媚', '🎭 Lust already used Flatter this turn')); return false; }
                if (!(gameState.kissMarks || []).some(k => k.side === unit.side)) { showToast(trText('🎭 己方没有带邪吻标记的友方，谄媚无效果', '🎭 no kiss-marked ally to protect, flatter ineffective')); return false; }
                return true;
            },
            effects: [
                { type: "lustFlatter" }
            ]
        },
        // --- 飞马座·驮起：驮所在格及周围八格内一个友方（不可驮镜像/飞马座自身；驮起后霸体、不可主动放下） ---
        pegasusCarry: {
            icon: "🐴", label: "驮起", targetType: "friendly", excludeSelf: true, cooldown: 0, noGlobalSkillLock: true,
            // v16.42：不可被位移的友方（绝对免疫/白羊座/定身/横扫蓄力…）不能被驮起——驮起本身就会把它搬到飞马座所在格
            targetFilter: { notDisplacementImmune: true },
            desc: "驮起所在格及周围八格内一个友方：被驮友方不可自主移动（可攻击/技能）、被位移时带飞马座一起位移（始终重合）、只免疫定身；驮起期间飞马座进入霸体（免疫控制与位移）且不能主动放下；被驮友方死亡/移除后可再次驮起；不可被位移的单位（绝对免疫/白羊座/定身/横扫蓄力）无法被驮起",
            preCheck: (unit) => {
                if (unit.cardName !== "飞马座") return true;
                if (unit.carriedUnitId != null) { showToast(trText('🐴 飞马座已驮着友方，不能主动放下或再驮', '🐴 Pegasus already carrying, cannot re-carry')); return false; }
                if (unit.stun > 0 || unit.silenced > 0) return false;
                const carryTargets = gameState.units.filter(x => x.side === unit.side && x.life > 0 && !x.isMirror && !x.isTwinPhantom && x.cardName !== "飞马座" && Math.abs(x.row - unit.row) <= 1 && Math.abs(x.col - unit.col) <= 1 && x.carriedBy == null && !isDisplacementImmune(x, unit, true));
                if (carryTargets.length === 0) { showToast(trText('🐴 所在格及周围八格内没有可驮起的友方（不可被位移的单位无法驮起）', '🐴 no friendly unit nearby to carry (displacement-immune units cannot be carried)')); return false; }
                return true;
            },
            effects: [
                { type: "pegasusCarry" }
            ]
        },
        // --- 天鹅座·切换形态（白天鹅↔黑天鹅，每回合限1次） ---
        swanSwitch: {
            icon: "🦢", label: "切换形态", targetType: "self", cooldown: 0, noGlobalSkillLock: true,
            desc: "切换白天鹅/黑天鹅形态（每回合限1次）",
            preCheck: (unit) => {
                if (unit.isMirror) { showToast(trText('🪞 镜像不能使用技能', '🪞 Mirror cannot use skills')); return false; }
                if (unit.swanSwitchUsedThisTurn) { showToast(trText('🦢 天鹅座本回合已切换过形态', '🦢 Swan already switched form this turn')); return false; }
                return true;
            },
            effects: [
                { type: "swanSwitch" }
            ]
        },
        // --- 天鹅座·雅歌/哀歌（按当前形态，每回合限1次） ---
        swanFormSkill: {
            icon: "🎵", label: "雅歌/哀歌", targetType: "self", cooldown: 0, noGlobalSkillLock: true,
            desc: "白天鹅·雅歌：本竖列所有友方恢复1生命；黑天鹅·哀歌：所在格及正前方2格内所有敌人受到1点法伤（每回合限1次）",
            preCheck: (unit) => {
                if (unit.isMirror) { showToast(trText('🪞 镜像不能使用技能', '🪞 Mirror cannot use skills')); return false; }
                if (unit.swanFormSkillUsedThisTurn) { showToast(trText('🎵 天鹅座本回合已用过雅歌/哀歌', '🎵 Swan already used Song this turn')); return false; }
                return true;
            },
            effects: [
                { type: "swanFormSkill" }
            ]
        },
        // --- 蔷薇·盟誓（自我增益：7 小回合，施放当回合不递减；结束后冷却 11 小回合） ---
        roseOath: {
            icon: "🌹", label: "盟誓", targetType: "self", cooldown: 11,
            desc: "7小回合内：每次受到伤害-1，自己造成的物伤+1，每次普攻回复1点生命（持续期间冷却不倒数；结束后进入11小回合冷却）",
            preCheck: (unit) => {
                if ((unit.roseOathTurns || 0) > 0) { showToast(trText(`🌹 ${unit.cardName} 的盟誓仍在生效中`, `🌹 ${unit.cardName}'s oath is still active`)); return false; }
                return true;
            },
            effects: [
                { type: "roseOath" }
            ]
        },
        // --- 占星师·星坠（锁定含敌方格；下个我方回合开始 2 点 AOE 法伤 + 眩晕2小回合；蓄力完成进入14小回合冷却） ---
        starFall: {
            icon: "🌠", label: "星坠", targetType: "self", cooldown: 12,
            desc: "锁定当前所有含敌方单位的格子（每有一个敌方锁定一次，同格多个敌人＝多次锁定）；下个我方回合开始时对这些格子造成 2 点 AOE 法伤（锁几次打几次），并眩晕命中的敌方 2 小回合（不叠加）。蓄力完成进入 12 小回合冷却；不能空放，不消耗攻击次数",
            preCheck: (unit) => {
                if (unit.starLocks && unit.starLocks.length) { showToast(trText(`🌠 ${unit.cardName} 的星坠仍在锁定中`, `🌠 ${unit.cardName} starfall already locked`)); return false; }
                const hasEnemy = gameState.units.some(u => u.side !== unit.side && u.life > 0 && !u.isMirror);
                if (!hasEnemy) { showToast(trText(`🌠 场上没有敌方单位，无法锁定`, `🌠 no enemies to lock`)); return false; }
                return true;
            },
            effects: [
                { type: "starFall" }
            ]
        },
        // --- 鞑靼·野蛮意志（霸体 + 攻击伤害转护盾，上限2；持续4小回合，结束后10小回合冷却；被控制/水瓶座封锁时也可使用） ---
        savageWill: {
            icon: "🐗", label: "野蛮意志", targetType: "self", cooldown: 10,
            usableWhileControlled: true,
            // v16.56：鞑靼的野蛮意志不受水瓶座技能封锁限制（仅此技能豁免；冷却/本回合已用等其它前置照常生效）
            ignoresAquariusLock: true,
            desc: "自身获得霸体（免疫控制），每次攻击造成伤害的100%转化为自身护盾（上限2点）；持续4小回合，结束后护盾保留并进入10小回合冷却（被控制或水瓶座封锁时也可使用；持续期间不能再施放）",
            preCheck: (unit) => {
                if ((unit.savageWillTurns || 0) > 0) { showToast(trText(`🐗 ${unit.cardName} 的野蛮意志仍在生效中`, `🐗 ${unit.cardName}'s Savage Will is still active`)); return false; }
                return true;
            },
            effects: [
                { type: "savageWill" }
            ]
        },
        // --- 斯巴达·盾击（自身+2护盾（不可叠加）；所在格+正前方一格 AOE 1法伤+眩晕2；冷却5小回合；不消耗攻击次数） ---
        spartanBash: {
            icon: "🛡️", label: "盾击", targetType: "self", cooldown: 5,
            desc: "自身获得2点护盾（不可叠加，可与外来护盾叠加），并对所在格及正前方一格内所有敌人造成1法伤并眩晕2小回合（不消耗攻击次数）",
            effects: [
                { type: "spartanBash" }
            ]
        },
        // --- 时之纱·光阴逆流（清零友方全部主动技能冷却；自身冷却 = 减少量 × 2；由效果自行写入冷却） ---
        timeReverse: {
            icon: "⏳", label: "光阴逆流", targetType: "friendly",
            // cooldown 仅用于启用「冷却门槛/按钮冷却显示」；实际冷却由 timeReverse 效果按「减少量×2」写入
            cooldown: 1, cooldownSetByEffect: true,
            desc: "选择一名友方，使其所有主动技能冷却立即清零；为该友方减少的冷却小回合数×2，成为时之纱本次技能的冷却小回合数（目标主动技能持续期间不可刷新）",
            targetFilter: { hasCooldown: true },
            preCheck: (unit) => {
                const has = gameState.units.some(u => u.side === unit.side && u.life > 0 && !u.isMirror && !isActiveSkillDuration(u) && getActiveCooldownTotal(u) > 0);
                if (!has) { showToast(trText('没有可清零冷却的友方（持续中的技能不可刷新）', 'no ally with active skill cooldown (persisting skills cannot be refreshed)')); return false; }
                return true;
            },
            effects: [
                { type: "timeReverse" }
            ]
        },
    };

    // ========== 自动生成技能按钮文本 ==========
    // 从 SKILL_DEFS 的 icon/label/cooldown/oneTime/useCountField 等字段自动推导
    function getSkillBtnText(unit, skillName) {
        const def = SKILL_DEFS[skillName];
        if (!def) return skillName;
        const labelText = def.label || skillName;
        let text = `${def.icon || ""} ${labelText}`;
        // 状态后缀（优先级从高到低）
        const cdField = def.cooldownField || 'skillCooldown';
        if (def.cooldown > 0 && (unit[cdField] || 0) > 0) {
            text += ` (冷却${unit[cdField] || 0}小回合)`;
        } else if (def.oneTime && unit[def.oneTime]) {
            text += " (已使用)";
        } else if (def.useCountField && def.useCountMax) {
            const used = unit[def.useCountField] || 0;
            if (used >= def.useCountMax) text += " (已用完)";
            else text += ` (${used}/${def.useCountMax})`;
        } else if (def.chargingField && unit[def.chargingField]) {
            text += " (蓄力中)";
        } else if (def.activeField && unit[def.activeField]) {
            text += " (生效中)";
        } else if (def.perTurnField && unit[def.perTurnField]) {
            text += " (已使用)";
        } else if (def.chargeField) {
            const charges = unit[def.chargeField] || 0;
            if (charges <= 0) text += " (无强化)";
            else text += ` (${charges}次)`;
        } else if (unit.skillUsedThisTurn && !def.hideUsedState) {
            text += " (已使用)";
        }
        return translateText(text); // i18n：技能按钮文本整体翻译
    }

    // ========== 统一前置检查 ==========
    // 技能「封锁类」检查（眩晕/水瓶座封锁/沉默/致盲）：声明式技能与按钮式技能（镜中人换位、碎镜主动等）共用。
    // def 可选：传入技能定义时保留 usableWhileControlled / ignoresBlind / ignoresAquariusLock 豁免。
    function checkSkillLock(unit, def) {
        if (!unit) return false;
        const ignoreControl = !!(def && def.usableWhileControlled);
        if (!ignoreControl && unit.stun > 0) { showToast(trText(`${unit.cardName} 眩晕无法使用技能`, `${unit.cardName} stun cannot use skill`)); return false; }
        if (unit.aquariusDisabledThisTurn && !(def && def.ignoresAquariusLock)) { showToast(trText(`🌊 ${unit.cardName} 被水瓶座封锁，本回合不能使用技能`, `🌊 ${unit.cardName} skill-blocked by Aquarius this turn`)); return false; }
        if (!ignoreControl && unit.silenced > 0) { showToast(trText(`${unit.cardName} 被沉默，无法使用技能`, `${unit.cardName} was silenced, cannot use skill`)); return false; }
        if (!ignoreControl && !(def && def.ignoresBlind) && unit.eagleEyeTurns > 0) { showToast(trText(`${unit.cardName} 被致盲，技能失效`, `${unit.cardName} was blinded, skill fails`)); return false; }
        return true;
    }

    function checkSkillPrerequisites(unit, skillName) {
        const def = SKILL_DEFS[skillName];
        if (!def) return true;
        if (!checkSkillLock(unit, def)) return false;
        const _cdField = def.cooldownField || 'skillCooldown';
        if (def.cooldown > 0 && (unit[_cdField] || 0) > 0) {
            showToast(trText(`技能冷却中，还需 ${unit[_cdField] || 0}小回合`, `skill on cooldown, still need ${Math.ceil((unit[_cdField] || 0)/2)} Big Round`)); return false;
        }
        if (!def.isAttackSubstitute && unit.skillUsedThisTurn) { showToast(trText(`本回合已经使用过技能`, `already this turn used skill`)); return false; }
        if (def.preCheck && !def.preCheck(unit)) return false;
        return true;
    }

    // ========== 免疫检查 ==========

    // 控制类型名（用于日志/细分免疫）
    const CONTROL_TYPE_NAMES = { stun: "眩晕", bind: "定身", silence: "沉默", weaken: "弱化", blind: "致盲", displace: "位移", flatter: "谄媚" };
    // 各免疫来源覆盖的控制类型：'all' = 全部；数组 = 仅这些类型
    function getControlImmunityScope(target, effectType) {
        if (target.savageWillTurns > 0) return { scope: 'all', src: `🐗 ${target.cardName} 野蛮意志霸体` };
        if (target.virgoBlessed) return { scope: 'all', src: `♍ ${target.cardName} 圣盾霸体` };
        if (isPisces(target)) return { scope: 'all', src: `🌊 ${target.cardName} 无法命中` };
        if (target.absoluteImmunityTurns > 0) return { scope: 'all', src: `${target.cardName} 绝对免疫` };
        if (target.superCharging) return { scope: 'all', src: `${target.cardName} 霸体` };
        if (target.cardName === "飞马座" && target.carriedUnitId != null) return { scope: 'all', src: `🐴 ${target.cardName} 驮起霸体` };
        if (isFireImmune && isFireImmune(target)) return { scope: 'all', src: `${target.cardName} 火人同列` };
        if (target.cardName === "时之纱") return { scope: ['bind'], src: `⏳ ${target.cardName} 流沙之躯` };  // 只免疫定身，不免疫眩晕/沉默/弱化/致盲（放在全免疫判定之后，避免覆盖绝对免疫/霸体）
        return null;
    }
    function isControlImmune(target, effect) {
        // 第二参数兼容三种写法：字符串 'stun' / 对象 { type:'stun' } / 省略（视为「任一类控制」）
        const effectType = typeof effect === 'string' ? effect : (effect && effect.type ? effect.type : null);
        const hit = getControlImmunityScope(target, effectType);
        if (!hit) return false;
        if (hit.scope === 'all' || (Array.isArray(hit.scope) && effectType && hit.scope.indexOf(effectType) >= 0)) {
            const typeName = effectType ? (CONTROL_TYPE_NAMES[effectType] || effectType) : "控制";
            addLog(trText(`${hit.src}，免疫${typeName}！`, `${hit.src}: immune to ${typeName}!`));
            // 助攻埋点（被动增益）：火人同列庇护实际挡下控制
            if (hit.src && hit.src.indexOf("火人同列") >= 0 && typeof recordAssistEvent === 'function') {
                const fm = gameState.units.find(u => u.cardName === "火人" && u.side === target.side && u.col === target.col && u.life > 0);
                if (fm) recordAssistEvent('buff', fm, target);
            }
            return true;
        }
        return false;
    }

    // 被驮友方被位移 → 带着飞马座一起位移（保持重合，不脱离）；若飞马座已不在场则脱离
    function moveCarrierWithDisplaced(unit) {
        if (unit && unit.carriedBy != null) {
            const carrier = gameState.units.find(u => u.id === unit.carriedBy);
            if (carrier && carrier.life > 0) {
                carrier.row = unit.row; carrier.col = unit.col;
                addLog(trText(`🐴 ${unit.cardName} 被位移，飞马座跟随至 (${ROW_NAMES[unit.row]},${COLS[unit.col]})`, `🐴 ${unit.cardName} displaced, Pegasus follows to (${ROW_NAMES[unit.row]},${COLS[unit.col]})`));
            } else {
                unit.carriedBy = null;
            }
        }
    }
    // 飞马座自身被位移 → 被驮友方同步跟随（保持重合）
    function syncCarriedToPegasus(pegasus) {
        if (pegasus && pegasus.cardName === "飞马座" && pegasus.carriedUnitId != null) {
            const carried = gameState.units.find(u => u.id === pegasus.carriedUnitId && u.life > 0);
            if (carried) { carried.row = pegasus.row; carried.col = pegasus.col; }
        }
    }
    // 双向位置绑定兜底：所有技能效果结算后调用——若被驮友方与飞马座位置不一致，让飞马座跟被驮友方（被驮友方位移后保持重合）；飞马座已不在则解除
    function syncCarriedBindings() {
        // 确定性双向位置绑定：位置不一致时以「被驮友方位置」为准（被驮友方位移→飞马座跟随）；
        // 飞马座主动移动时 tryMoveUnit 已同步被驮友方到同格，不会进入此处不一致分支
        for (const u of gameState.units) {
            if (u.carriedBy != null) {
                const carrier = gameState.units.find(x => x.id === u.carriedBy);
                if (carrier && carrier.life > 0) {
                    if (carrier.row !== u.row || carrier.col !== u.col) {
                        carrier.row = u.row; carrier.col = u.col;
                    }
                } else {
                    u.carriedBy = null;
                }
            }
        }
        // 镜中人镜像始终关于中线轴对称：本体（含被驮/被位移后）位置变化时同步镜像
        for (const u of gameState.units) {
            if (u.cardName === "镜中人" && !u.isMirror) {
                const mirror = gameState.units.find(m => m.isMirror === true && m.mirrorSourceId === u.id);
                if (mirror) { mirror.row = 4 - u.row; mirror.col = u.col; }
            }
        }
    }

    // 位移免疫（source 用于区分敌我）：
    // - 绝对免疫：任何来源都不能位移（原规则）；
    // - 白羊座：任何来源都不能位移（v16.32，含敌方位移；自身主动移动不算被位移）；
    // - 霸体（霸体蓄力/处女座圣盾/鞑靼野蛮意志/飞马座驮起中/被驮友方受载体保护）：只免疫敌方位移；友方（牛仔/歌手等）可以位移；
    // - 纱琳定身 / 横扫蓄力：任何来源都不能位移；
    // - 驮起中（v16.42）：被驮友方本身不可被位移时，整组（含飞马座）都不可位移。
    // quiet=true 时只判定不写日志（供 UI 高亮/AI 预检等高频调用，避免刷屏）。
    function isDisplacementImmune(target, source, quiet) {
        const logD = (m) => { if (!quiet) addLog(m); };
        const byEnemy = !source || source.side !== target.side;
        if (target.absoluteImmunityTurns > 0) {
            logD(trText(`${target.cardName} 绝对免疫，免疫位移！`, `${target.cardName} absolute immunity, immune to displacement!`)); return true;
        }
        // 白羊座：任何来源都不能位移（v16.32；自身主动移动/白羊踩踏不受影响）。
        // 注意：这不是「霸体」，不区分敌我——友方牛仔/歌女与敌方塞壬/稻草人/风兵/大力士/赫尔墨斯一律拦截。
        if (target.cardName === "白羊座") {
            logD(trText(`🐏 ${target.cardName} 不能被位移！`, `🐏 ${target.cardName} cannot be displaced!`)); return true;
        }
        if (byEnemy) {
            if (target.superCharging) {
                logD(trText(`⚡⚡ ${target.cardName} 处于霸体状态，免疫敌方位移！`, `⚡⚡ ${target.cardName} is in Super Armor state, immune to enemy displacement!`)); return true;
            }
            if (target.virgoBlessed) {
                logD(trText(`♍ ${target.cardName} 圣盾霸体，免疫敌方位移！`, `♍ ${target.cardName} Virgo super armor, immune to enemy displacement!`)); return true;
            }
            if (target.savageWillTurns > 0) {
                logD(trText(`🐗 ${target.cardName} 野蛮意志霸体，免疫敌方位移！`, `🐗 ${target.cardName} Savage Will super armor, immune to enemy displacement!`)); return true;
            }
            // 飞马座驮起中霸体：免疫敌方位移（友方可移动，被驮友方跟随）
            if (target.cardName === "飞马座" && target.carriedUnitId != null) {
                logD(trText(`🐴 ${target.cardName} 驮起中霸体，免疫敌方位移！`, `🐴 ${target.cardName} carrying, Super Armor immune to enemy displacement!`)); return true;
            }
            // 被驮友方：移动它会连带拖动霸体飞马座，因此同样拦截敌方位移
            if (target.carriedBy != null) {
                const carrier = gameState.units.find(u => u.id === target.carriedBy);
                if (carrier && carrier.cardName === "飞马座" && carrier.carriedUnitId != null) {
                    logD(trText(`🐴 ${target.cardName} 被飞马座驮起，受霸体保护，免疫敌方位移！`, `🐴 ${target.cardName} carried by Pegasus, protected by Super Armor, immune to enemy displacement!`)); return true;
                }
            }
        }
        // v16.42：驮起中若「被驮友方」本身不可被位移（绝对免疫/白羊座/定身/横扫蓄力），整组都不能移动/被位移。
        // 否则飞马座驮起白羊座、或驮着正在横扫蓄力的双剑移动，就绕过了上述所有免疫规则。
        if (target.cardName === "飞马座" && target.carriedUnitId != null) {
            const carriedU = gameState.units.find(u => u.id === target.carriedUnitId && u.life > 0);
            if (carriedU && carriedU.id !== target.id && isDisplacementImmune(carriedU, source, true)) {
                logD(trText(`🐴 ${carriedU.cardName} 不可被位移，被它驮着的飞马座整组也无法移动`, `🐴 ${carriedU.cardName} cannot be displaced, the Pegasus carrying it cannot move either`)); return true;
            }
        }
        if (target.shaLinBindTurn > 0) {
            logD(trText(`🪞 ${target.cardName} 被纱琳定身，免疫位移！`, `🪞 ${target.cardName} rooted by Shalin, immune to displacement!`)); return true;
        }
        if (target.isSweepCharging) {
            logD(trText(`⚔️ ${target.cardName} 正在横扫蓄力，免疫位移！`, `⚔️ ${target.cardName} currently sweep charge, immune to displacement!`)); return true;
        }
        return false;
    }

    function canPullForward(caster, target) {
        if (!target || target.side === caster.side) return false;
        if (target.cardName === "白羊座") return false;  // v16.32：白羊座不可被任何来源位移（塞壬不可以它为目标）
        if (target.absoluteImmunityTurns > 0) return false;
        if (target.superCharging) return false;
        if (target.virgoBlessed) return false;
        if (target.savageWillTurns > 0) return false;
        if (target.cardName === "飞马座" && target.carriedUnitId != null) return false;
        if (target.carriedBy != null) return false;  // 被驮友方受飞马座霸体保护
        if (target.shaLinBindTurn > 0) return false;
        if (target.isSweepCharging) return false;
        const moveDir = caster.side === SIDE_PLAYER0 ? 1 : -1;
        const newRow = target.row + moveDir;
        if (newRow < 0 || newRow > 4) return false;
        const isForbiddenCastle = (caster.side === SIDE_PLAYER0 && newRow === 4) || (caster.side === SIDE_PLAYER1 && newRow === 0);
        if (isForbiddenCastle) return false;
        // v16.31 修复：原 hasAlly 只看 side，把「可与敌方重合」的己方单位（白羊座/掠影/影舞姬/镜中人/机车党/
        // 游击兵/炸弹兵/赫尔墨斯/飞马座/被驮友方/双鱼座）也当成占格 → 塞壬无法把敌人拉进己方白羊座所在格，
        // 与 tryMoveUnit 的 canOverlapEnemy（可重合单位不阻挡）语义不一致。改走唯一实现 hasBlockingAllyAt。
        // v16.44：把 target 传入——被拉拽方本身可重合（如双鱼座）时，普通敌方格也不再阻挡。
        if (hasBlockingAllyAt(newRow, target.col, caster.side, null, target)) return false;
        // 目标格对「被拉拽方」需有容量：否则会把同方堆叠拉成 3 个（与摔投/牛仔拉人的判定口径一致）
        if (!canAddUnit(newRow, target.col, target.side)) return false;
        return true;
    }

