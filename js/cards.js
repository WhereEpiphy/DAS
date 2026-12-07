// ========== 卡牌数据区 ==========
// CARD_TEMPLATES：卡牌配置对象（id 为键）
// CARD_LIBRARY：由 CARD_TEMPLATES 派生的数组

    const ROW_NAMES = ["红方城池","红方城下","中线","蓝方城下","蓝方城池"];
    const COLS = ["左路","中路","右路"];
    const SIDE_PLAYER0 = 0;
    const SIDE_PLAYER1 = 1;

    // v18.71：卡牌/单位展示用伤害图标；戟兵/猫/🔪 统一显示真伤图标，避免手牌仍显示 ⚔️。
    function displayDmgType(unitOrCard) {
        if (!unitOrCard) return "";
        const name = unitOrCard.name || unitOrCard.cardName;
        return (unitOrCard.dmgType === "🔪" || name === "戟兵" || name === "猫") ? "🔪" : unitOrCard.dmgType;
    }

    // ========== 📦 卡牌数据区 ==========
    // CARD_TEMPLATES: 以卡牌 id 为键的配置对象，所有卡牌增删改只需操作此对象
    // CARD_LIBRARY: 由 CARD_TEMPLATES 自动派生的数组，供现有代码使用
    const CARD_TEMPLATES = {
        // ════════ Grade 1（传说）════════

        // --- 蓄力/霸体 ---
        heavyAxeman: { id: "heavyAxeman", name: "重斧兵", grade: 1, cost: 3, life: 10, dmgType: "⚔️", dmgValue: 8, range: 1, speed: 1,
          passive: "霸体蓄力", intro: "蓄力重装 · 2 个我方回合后打出 8 点物伤", desc: "① 普攻改为蓄力：锁定正前方 1 格或同格的一名敌方目标（也可锁敌方本体），2 个我方回合（4 小回合）后自动打出这记攻击；目标已消失则不打，冷却 2 小回合。\n② 蓄力期间霸体：免疫眩晕、沉默等控制，但照常受到伤害。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：蓄力/霸体

        // --- 移速/秒杀 ---
        knight: { id: "knight", name: "骑士", grade: 1, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 2,
          passive: "移速2", intro: "高机动刺客 · 秒杀前一格，出手后减速", desc: "① 每回合可移动 2 格。\n② 出手秒杀后，移速永久降为 1。主动·秒杀（仅 1 次）：秒杀正前方 1 格的敌方单位。", onDeathPassive: null,
          skill: "knightExecute", skillTargetType: "enemy", skillDesc: "秒杀前一格敌人（仅一次）" }, // 机制：秒杀/双速

        // --- 护盾/绝对免疫 ---
        chainedHunter: { id: "chainedHunter", name: "枷锁猎手", grade: 1, cost: 3, life: 3, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "出场护盾", intro: "护盾战士 · 破盾后短时无敌并永久加速", desc: "① 出场自带 2 点护盾。\n② 自带护盾被击破时，进入 2 小回合绝对免疫（免疫所有伤害与秒杀），并永久移速 +1、攻速 +1。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：护盾/绝对免疫

        // --- 亡语/复活 ---
        cat: { id: "cat", name: "猫", grade: 1, cost: 3, life: 1, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "九命", intro: "真伤游击 · 普攻无视减伤，可复活 8 次", desc: "① 普攻为真伤：无视护盾与减伤，也不吃物伤/法伤加成。\n② 死亡后原地复活（最多 8 次），复活保留装备。", onDeathPassive: "reviveCat",
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：亡语/复活

        // --- 复活/凤凰 ---
        phoenix: { id: "phoenix", name: "凤凰座", grade: 1, cost: 3, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "涅槃", intro: "自由移动 · 死后下回合从己方城池复活", desc: "① 可自由前后左右移动。\n② 死亡后，在下个我方回合开始时于所在竖列的我方城池复活（城池已满也可复活）。\n③ 复活保留装备，其余状态重置。", onDeathPassive: "phoenixRevive",
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：延时复活/自由移动

        // --- 驮起/飞马 ---
        pegasus: { id: "pegasus", name: "飞马座", grade: 1, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 2,
          passive: "飞马", intro: "驮人坐骑 · 自由移动，驮起友方并霸体", desc: "① 每回合可移动 2 格，方向自由（前后左右）。\n② 自身不占友方同格上限，可与敌方重合。主动·驮起：选择所在格及周围八格内一名友方驮起。\n① 被驮友方不能自主移动（可攻击/用技能），随飞马座同步移动、始终重合，不占友方同格上限，可与敌方重合。\n② 驮起期间飞马座霸体（免疫控制与位移），不能主动放下；被驮友方死亡或离场后可再次驮起。\n③ 飞马座死亡时被驮友方留在原地；不可被位移的单位（绝对免疫/白羊座/定身/横扫蓄力）不能被驮起，被驮友方若变得不可位移则整组无法移动。", onDeathPassive: null,
          skill: "pegasusCarry", skillTargetType: "friendly", skillDesc: "驮起" }, // 机制：自由移动/驮起/霸体

        // --- 龙焰/天龙 ---
        dragonTianlong: { id: "dragonTianlong", name: "天龙座", grade: 1, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "龙焰", intro: "阵地法伤 · 每回合真伤并点燃龙焰", desc: "① 只能放在己方城池行或城下行；不能自主移动（可被位移）。\n② 每回合开始时，对所在格及周围八格内尚未带龙焰的敌方造成 1 点真伤并标记龙焰（永久）。\n③ 带龙焰的敌方每回合受到 2 点真伤；多只天龙座不叠加，每回合只结算 1 次；绝对免疫/无敌单位不受龙焰影响。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：小回合开始真伤/标记

        // --- 天鹅/形态 ---
        swan: { id: "swan", name: "天鹅座", grade: 1, cost: 2, life: 4, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "形态", intro: "双形态辅助 · 白天鹅治疗，黑天鹅法伤", desc: "① 有白天鹅/黑天鹅两种形态（初始白天鹅），形态决定可用技能。主动·切换形态（每回合限 1 次）：白天鹅↔黑天鹅。\n① 雅歌（白天鹅，每回合限 1 次）：本竖列所有友方恢复 1 点生命。\n② 哀歌（黑天鹅，每回合限 1 次）：所在格及正前方 2 格内所有敌人受到 1 点法伤。\n③ 同一个小回合内可先切形态，再用当前形态的技能。", onDeathPassive: null,
          skill: "swanSwitch", skill2: "swanFormSkill", skillTargetType: "self", skill2TargetType: "any", skillDesc: "切换形态", skill2Desc: "雅歌/哀歌" }, // 机制：双形态/切换/竖列治疗/前方法伤

        // --- 控制/共生死 ---
        cupid: { id: "cupid", name: "爱神", grade: 1, cost: 3, life: 2, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "", intro: "绑定辅助 · 让两名单位共生死", desc: "主动·共生死：选中全场任意两名单位（可敌可友，自己除外），使其共生死。\n① 其中一方死亡时，另一方立即跟随死亡。\n② 每回合 1 次，共 2 次；效果在爱神离场后仍然存在。", onDeathPassive: null,
          skill: "cupidCharm", skillTargetType: "enemy", skillDesc: "共生死" }, // 机制：共生死

        // --- 控制/定身 ---
        shaLin: { id: "shaLin", name: "纱琳", grade: 1, cost: 3, life: 3, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "", intro: "格点控制 · 定身一片区域并增伤", desc: "主动·定身：选中全场任一格，将此刻处于该格的敌人定身 4 小回合。\n① 该格持续 4 小回合（2 个大回合），期间踏入的敌人按剩余时长定身。\n② 被定身期间，敌人受到的物伤与法伤 +1。\n③ 仅限两次，冷却 4 小回合。", onDeathPassive: null,
          skill: "shaLinBind", skillTargetType: "self", skillDesc: "定身" }, // 机制：定身/增伤

        // --- 光环/自由移动 ---
        canMou: { id: "canMou", name: "参谋", grade: 1, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "友方可自由移动", intro: "团队增益 · 友方获得全向移动", desc: "① 在场时，所有友方可以自由向前后左右移动（不再只能向前）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：光环/自由移动

        // --- 连击/抵伤 ---
        bloodydance: { id: "bloodydance", name: "血舞", grade: 1, cost: 2, life: 2, dmgType: "🔮", dmgValue: 2, range: 2, speed: 1,
          passive: "击杀加攻速", intro: "伤害抵消 · 击杀加速，可消耗攻速挡伤", desc: "① 攻击范围 2；每击杀 1 个敌方单位，攻速 +1。\n② 受到伤害时自动弹出询问：可消耗额外攻速抵消伤害，每 1 次额外攻速抵消 2 点。\n③ 会一次性询问「完全抵消本次伤害」所需次数；次数不足时，可选择消耗全部剩余攻速。\n④ 真伤不可抵挡。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "自动抵消伤害" }, // 机制：连击/抵伤

        // --- 要塞/召唤 ---
        barracks: { id: "barracks", name: "军营", grade: 1, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 0,
          passive: "城下要塞", intro: "城下要塞 · 九宫格内可放友方", desc: "① 可以放置在我方城下行。\n② 不能自己移动（可被友方技能位移）。\n③ 周围 3×3 九宫格内可以放置友方单位。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：要塞/不可移动

        // --- 加费/征税 ---
        king: { id: "king", name: "国王", grade: 1, cost: 4, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "征税", intro: "经济核心 · 不受伤害时手牌降费", desc: "① 每个己方小回合开始时结算：若上一轮（2 小回合）内国王未受伤，本回合己方手牌费用 -1；若受伤则 +1。\n② 效果不叠加，费用不低于 0。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：加费/征税

        // --- 标记/斩杀 ---
        zhanYue: { id: "zhanYue", name: "斩月", grade: 1, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "标记斩杀 · 先标记，再点杀残血", desc: "主动·标记/斩杀（每回合二选一）：\n① 标记：标记前两行所有敌人（可追加）。\n② 斩杀：从下回合起，可斩杀所有已标记且生命 ≤2 的敌人。\n③ 标记持久保留。", onDeathPassive: null,
          skill: "zhanYueSkill", skillTargetType: "self", skillDesc: "标记/斩杀" }, // 机制：标记/斩杀

        // --- 远程/无限射程 ---
        princess: { id: "princess", name: "公主", grade: 1, cost: 3, life: 2, dmgType: "⚔️", dmgValue: 2, range: 99, speed: 1,
          passive: "无限射程", intro: "无限射程 · 无阻挡即可直接攻城", desc: "① 攻击范围无限。\n② 不享受任何伤害加成（苍鹰之羽、断脊、雷刃除外）。\n③ 无单位阻挡时，可在任意位置攻击敌方本体。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：无限射程

        // --- 连击/横扫 ---
        tripleBlade: { id: "tripleBlade", name: "三刀", grade: 1, cost: 3, life: 3, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "三连横扫", intro: "三连横扫 · 每回合 3 次攻击", desc: "① 每回合攻击 3 次。\n② 可选择前方横线 3 格（前一横行）内任意敌方单位，可重复攻击同一目标。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "", extraAttacks: 2 }, // 机制：连击/横扫

        // --- 强化/AOE ---
        fireGod: { id: "fireGod", name: "火神", grade: 1, cost: 3, life: 2, dmgType: "🔮", dmgValue: 2, range: 2, speed: 1,
          passive: "攻击范围2", intro: "远程法伤 · 强化后 3 格范围 AOE", desc: "① 攻击范围 2。主动·强化（仅 1 次）：本回合及之后 2 个我方回合内，攻击范围变为正前方 3 格。\n① 同时普攻变为 AOE（对攻击范围内所有敌人造成伤害）。", onDeathPassive: null,
          skill: "fireGodEmpower", skillTargetType: "self", skillDesc: "强化" }, // 机制：强化/射程/AOE

        // --- 滑步/双技能 ---
        shadowDancer: { id: "shadowDancer", name: "影舞姬", grade: 1, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "滑步", intro: "重合刺客 · 双技能位移，落点法伤", desc: "① 可与敌方单位重合。\n② 使用主动技能后可自由位移 1 格，并对终点格内所有敌方造成 1 点法伤（不消耗移动/攻击次数）。主动·① 飞扇（冷却 4 小回合）：对正前方同列距离 3 内最近的敌方造成 2 点法伤；无目标时也可空放（仍进入冷却）。\n② 旋风踢（冷却 4 小回合）：向任意方向位移 2 格（可原地释放），对终点所在横行的所有敌方造成 1 点法伤并眩晕 2 小回合。\n③ 两个技能各消耗 1 次攻击；使用后本回合通常无法再普攻，且不能进入敌方城池行。", onDeathPassive: null,
          skill: "shadowFan", skill2: "shadowKick", skillTargetType: "enemy", skill2TargetType: "grid", skillDesc: "飞扇", skill2Desc: "旋风踢" }, // 机制：重合/滑步/双技能

        // --- 镜像/AOE ---
        mirrorPerson: { id: "mirrorPerson", name: "镜中人", grade: 1, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "镜像", intro: "重合分身 · 空放 AOE + 镜像补刀", desc: "① 可与敌方重合，且不占友方同格上限。\n② 可自由前后左右移动。\n③ 普攻：选中自身格或上下左右相邻一格，对该格内所有敌人结算伤害（可空放）；有镜像时，镜像对「该格关于中线的对称格」再结算一次相同的最终伤害。主动·生成镜像（仅 1 次）：在关于中线对称的格子生成镜像。\n① 镜像无法被选中、不会受到伤害，随本体对称移动，可随本体进入敌方城池行；持续 3 小回合，本体击杀敌人时刷新为 3 小回合。\n② 换位（每回合 1 次）：与镜像互换位置；两格之间（含两端）同列的所有敌人各受到 1 点物伤，本体回复 1 点生命（满血或禁疗时不回复）；本体不会换进敌方城池行（会停在城下一格）。", onDeathPassive: null,
          skill: "mirrorSpawn", skillTargetType: "self", skillDesc: "生成镜像" }, // 机制：镜像/对称/AOE/换位

        // --- 方块/封锁 ---
        hephaestus: { id: "hephaestus", name: "赫菲斯托斯", grade: 1, cost: 3, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "地形封锁 · 方块困敌 + 十字法伤", desc: "主动·锻造方块（每回合 1 次，共 3 次）：在任意一格（不能是敌方城池）生成方块。\n① 方块所在格与上下左右相邻 4 格（十字共 5 格）内所有敌人受到 1 点法伤。\n② 敌方不能走入方块格，原本在格内的敌方不能走出。\n③ 方块在下个我方回合开始时消失。", onDeathPassive: null,
          skill: "hephaestusBlock", skillTargetType: "grid", skillDesc: "锻造方块" }, // 机制：方块/封锁/AOE

        // --- 回合开始恢复（Grade 1） ---
        businiao: { id: "businiao", name: "不死鸟", grade: 1, cost: 3, life: 8, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "浴火重生", intro: "自愈前排 · 每回合自动回血", desc: "① 每个我方回合开始时回复生命：当前生命 ≤4 时 +2，否则 +1。\n② 回复不超过生命上限，满血时不回复；禁疗时不回血。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：小回合开始恢复

        // ════════ Grade 2（史诗）════════

        // --- 增益/送酒 ---
        bartender: { id: "bartender", name: "调酒师", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "攻击增幅 · 送酒换下一次双倍伤害", desc: "主动·送酒（冷却 4 小回合，每个调酒师限 2 次）：对一名友方造成 1 点法伤，并使其下次攻击伤害 ×2。", onDeathPassive: null,
          skill: "bartenderBuff", skillTargetType: "friendly", skillDesc: "送酒" }, // 机制：增益/双倍攻击

        // --- 反噬/强欲 ---
        greedyOne: { id: "greedyOne", name: "强欲者", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "反噬", intro: "自保控制 · 绝对免疫与反噬转移", desc: "① 反噬：每层持续到下下下个我方回合结束，叠加重置持续时间；达 2 层时直接移除下场（不触发复活/亡语/鼠疫，不算击杀，但正常发放赏金）。主动·① 贪婪（每回合限 1 次，不占普攻/移动）：自身获得绝对免疫（持续到下个我方回合开始），并 +1 层反噬。\n② 转嫁（每回合限 1 次）：将自身全部反噬转移给任一友方（立即算叠加）。\n③ 两个技能可同回合一起使用。", onDeathPassive: null,
          skill: "greedySelf", skill2: "greedyTransfer", skillTargetType: "self", skill2TargetType: "friendly", skillDesc: "贪婪", skill2Desc: "转嫁" }, // 机制：反噬/绝对免疫/转移

        // --- 七宗罪·愤怒 ---
        angryOne: { id: "angryOne", name: "愤怒者", grade: 2, cost: 3, life: 4, dmgType: "⚔️", dmgValue: 3, range: 1, speed: 1,
          passive: "愤怒", intro: "连击赌徒 · 攻击后概率刷新行动", desc: "① 每次普攻后，本回合有 50% 概率刷新自己的移动次数与攻击次数（每回合最多刷新 3 次）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：攻击后刷新

        // --- 七宗罪·懒惰 ---
        lazyOne: { id: "lazyOne", name: "懒惰者", grade: 2, cost: 2, life: 1, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "懒惰", intro: "全场炮台 · 蓄力越多，普攻法伤越高", desc: "① 攻击范围为全场任一敌方（无视射程/同列/就近原则）。\n② 每回合若未主动移动且未攻击，蓄力层数 +1（上限 3）。\n③ 下次普攻法伤 = 1 + 蓄力层数；主动移动或攻击后加成清零。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：全场攻击/蓄力法伤

        // --- 七宗罪·色欲 ---
        lustOne: { id: "lustOne", name: "色欲者", grade: 2, cost: 2, life: 1, dmgType: "⚔️", dmgValue: 3, range: 1, speed: 1,
          passive: "色欲", intro: "夺舍核心 · 邪吻共享，谄媚封杀", desc: "① 自身被任何方式移除时，若场上有带邪吻的己方友方，可选择其一在原位变为全新的色欲者。\n② 被夺舍友方若带悬赏，正常发给对方；旧色欲者自身悬赏在夺舍时不结算，由新色欲者继承，待其最终未转化回卡池时才兑现。主动·① 邪吻（每回合 1 次）：标记一名己方非色欲者友方；标记全队色欲者共享、长期保留（被标记单位死亡/离场时清除）。\n② 不能标记：色欲者自身、另一名色欲者、守卫/盾兵等可替伤单位、已被标记过的单位。\n③ 谄媚（每回合 1 次）：选中一名敌方，该敌方在下个敌方回合无法通过任何方式对带邪吻的己方友方造成伤害（普攻/技能/秒杀/AOE/装备与机制伤害全覆盖，替伤同样拦截；色欲者不被邪吻标记，故不受此保护）。\n④ 两个技能可同回合一起使用。", onDeathPassive: "lustConvert",
          skill: "lustKiss", skill2: "lustFlatter", skillTargetType: "friendly", skill2TargetType: "enemy", skillDesc: "邪吻", skill2Desc: "谄媚" }, // 机制：标记/转化/限制攻击

        // --- 傲慢/残血压制 ---
        arrogantOne: { id: "arrogantOne", name: "傲慢者", grade: 2, cost: 2, life: 4, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "傲慢", intro: "残血压制 · 打残血增伤，被残血攻击减伤", desc: "① 攻击时，若目标剩余生命 ≤2，本次法伤 +1。\n② 被攻击时，若攻击者剩余生命 ≤2，受到的伤害 -1。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：残血压制/减伤

        // --- 嫉妒/属性复制 ---
        jealousOne: { id: "jealousOne", name: "嫉妒者", grade: 2, cost: 2, life: 1, dmgType: "🔮", dmgValue: 0, range: 1, speed: 1,  // 嫉妒者复制他人攻击力（放置时 dmgValue 更新），算正常单位可普攻
          passive: "嫉妒", intro: "属性复制 · 复制全场最高生命与攻击", desc: "① 出场时复制全场（嫉妒者除外）最大生命最高单位的最大生命，作为自己的初始/最大生命（不封顶）。\n② 复制全场攻击最高单位的攻击数值，作为自己的初始法伤（上限 4，可为 0）。\n③ 场上除自己外没有任何可参考单位时，无法放置。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：属性复制/条件放置

        // --- 蓄力 ---
        axeman: { id: "axeman", name: "斧兵", grade: 2, cost: 2, life: 5, dmgType: "⚔️", dmgValue: 5, range: 1, speed: 1,
          passive: "蓄力时被打断则失效", intro: "蓄力突刺 · 锁定前一格，延迟 5 点物伤", desc: "① 普攻改为蓄力：锁定前方 1 格的目标（单位或敌方本体），下个我方回合（2 小回合后）自动攻击，冷却 4 小回合。\n② 蓄力期间被打断则本次蓄力失效。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：蓄力

        // --- 祭献 ---
        superman: { id: "superman", name: "超雄", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "献祭增伤 · 用友方生命换伤害", desc: "主动·祭献（每回合限 1 次）：献祭周围八格内任意数量友方（每名受到 1 点不可抵挡伤害）。\n① 自身获得等量「下次攻击伤害 +1」（可累计）。", onDeathPassive: null,
          skill: "superMaleSkill", skillTargetType: "self", skillDesc: "祭献" }, // 机制：祭献/增伤

        // --- 位移/拉拽 ---
        siren: { id: "siren", name: "塞壬", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "强制拉拽 · 把敌人拉前一格", desc: "主动·拉拽（冷却 4 小回合）：将场上任一敌方单位强制向前拉 1 格。", onDeathPassive: null,
          skill: "sirenPull", skillTargetType: "enemy", skillDesc: "拉拽" }, // 机制：位移/拉拽

        // --- 增益/号角 ---
        hornSoldier: { id: "hornSoldier", name: "号角兵", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "团队增益 · 移速提升并延后回血", desc: "主动·吹号（冷却 4 小回合）：选中周围两名队友，使自身与选中的两名队友本回合移速 +1。\n① 三人都会在下个我方回合恢复本回合受到伤害的一半（向下取整）。", onDeathPassive: null,
          skill: "hornSoldierBuff", skillTargetType: "friendly", skillDesc: "吹号（选2个周围队友）" }, // 机制：增益/移速/恢复

        // --- 控制/弱化 ---
        weakener: { id: "weakener", name: "弱化师", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "单体封锁 · 让同列敌人下回合打不出伤害", desc: "主动·弱化（每回合 1 次）：使本列一名敌人在下个敌方回合内造成的伤害无效。", onDeathPassive: null,
          skill: "weakenerSkill", skillTargetType: "enemy", skillDesc: "弱化" }, // 机制：控制/弱化

        // --- 控制/致盲 ---
        eagleEye: { id: "eagleEye", name: "鹰眼", grade: 2, cost: 2, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "技能封锁 · 致盲敌人，封住下回合技能", desc: "主动·致盲（每回合 1 次）：使全场一名敌人在下个敌方回合内技能失效（被动保留）。", onDeathPassive: null,
          skill: "eagleEyeSkill", skillTargetType: "enemy", skillDesc: "致盲" }, // 机制：控制/致盲

        // --- 治疗 ---
        zhongyi: { id: "zhongyi", name: "中医", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "群体治疗 · 一次奶三名友方", desc: "主动·治疗（每回合 1 次）：使三名场上任意不重复友方各回复 1 点生命（包括自己）；不满 3 人也可使用。", onDeathPassive: null,
          skill: "zhongyiHeal", skillTargetType: "friendly", skillDesc: "治疗" }, // 机制：治疗

        priest: { id: "priest", name: "牧师", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "九宫格治疗", intro: "九宫格奶 · 每回合治疗身边友方", desc: "① 每个我方回合开始时，给所在格及周围 3×3 九宫格内所有友方（不包括自己）各恢复 1 点生命。\n② 不能超过生命上限；满血、禁疗、麻木者不会回复。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：回合开始群体治疗

        // --- 瞬移/护盾 ---
        huYuanBing: { id: "huYuanBing", name: "护援兵", grade: 2, cost: 2, life: 5, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "瞬移+护盾", intro: "瞬移护盾 · 传送到友方格并群体加盾", desc: "① 占用位置，不可与敌方重合。主动·瞬移（冷却 4 小回合）：移至任意一格（目标格须有友方空位）。\n① 对该格内的友方和自己各 +2 护盾。", onDeathPassive: null,
          skill: "huYuanBingTeleport", skillTargetType: "self", skillDesc: "瞬移+护盾" }, // 机制：瞬移/护盾

        // --- 自由移动/碰撞/蓄力 ---
        motorcyclist: { id: "motorcyclist", name: "机车党", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "自由移动/碰撞", intro: "移动冲刺 · 蓄力换超高移速与撞击", desc: "① 可自由前后左右移动，可与敌方重合；主动移动走进敌方所在格时，对同格所有敌方造成 1 点物伤。主动·蓄力：选择蓄力 1/2/3 个我方回合（期间不能移动），蓄力完成的我方回合移速 +3/6/9。\n蓄力完成的我方回合不能再蓄力。", onDeathPassive: null,
          skill: "motorcyclistCharge", skillTargetType: "self", skillDesc: "蓄力" }, // 机制：自由移动/碰撞/蓄力

        // --- 增益/攻速翻倍 ---
        weaponsmith: { id: "weaponsmith", name: "武器商", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "攻速翻倍", intro: "攻速光环 · 同格友方攻击次数翻倍", desc: "① 与武器商同格的友方单位，剩余攻击次数 ×2（0×2=0）；无论谁移动到谁的位置都生效。\n② 同一单位每回合只加成一次（分开再重合不会再次翻倍）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：光环/攻速翻倍

        // --- 追击 ---
        chaser: { id: "chaser", name: "追刃", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "追击补刀 · 对已受伤敌人追加真伤", desc: "主动·追击（每回合限 1 次）：对本回合被攻击过的一名敌人追加 1 点不可抵挡的物伤。", onDeathPassive: null,
          skill: "chaserExecute", skillTargetType: "enemy", skillDesc: "追击" }, // 机制：追击/真伤

        // --- 蓄力/AOE ---
        dualsword: { id: "dualsword", name: "双剑", grade: 2, cost: 2, life: 1, dmgType: "🔮", dmgValue: 4, range: 1, speed: 1,
          passive: "横扫蓄力", intro: "范围蓄力 · 隔行轰击 4 点法伤", desc: "① 点攻击后显示正前方 3 格（前第 2 行左右各 1 格、前第 3 行同列 1 格，越界自动跳过），点击任意高亮格开始蓄力（属于普攻，不受致盲/技能封锁影响）。\n② 下个我方回合对格内所有敌人造成 4 点法伤，冷却 2 小回合。\n③ 不能攻击本体；蓄力期间自身不可移动、不可被位移。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：蓄力/延迟AOE（普通攻击形式）

        // --- 控制/吸引 ---
        scarecrow: { id: "scarecrow", name: "稻草人", grade: 2, cost: 2, life: 8, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 0,
          passive: "不可移动", intro: "聚怪肉盾 · 把整行敌人拉到身前", desc: "① 可放置在己方城池、城下或中线上，不能自主移动。主动·吸引（每回合限 1 次）：将前一横行的所有敌人吸引到面前。\n① 吸引可超限重叠；落点有普通友方时，仅「可与友方重合」的敌方仍可被吸引。", onDeathPassive: null,
          skill: "scarecrowAttract", skillTargetType: "self", skillDesc: "吸引（前一横行敌人）" }, // 机制：不可移动/吸引/位移

        // --- 减伤 ---
        numb: { id: "numb", name: "麻木者", grade: 2, cost: 2, life: 5, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "每次受伤减1生命", intro: "抗伤怪 · 每次伤害只掉 1 血", desc: "① 每次受到伤害都只减少 1 点生命（包括秒杀）。\n② 不能被治疗。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：固定减伤/禁疗

        // --- 手牌/抽牌 ---
        wuzhong: { id: "wuzhong", name: "无中生有", grade: 2, cost: 1, life: 0, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 0,
          passive: "手牌使用", intro: "手牌补给 · 抽 2 张牌", desc: "① 不可放置到场上，可在己方回合使用：从卡池随机抽取 2 张牌加入手牌（用后本牌回到卡池）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：手牌/抽牌

        // --- 手牌/鼠疫 ---
        plague: { id: "plague", name: "鼠疫", grade: 2, cost: 2, life: 0, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 0,
          passive: "手牌使用", intro: "手牌瘟疫 · 感染扩散真伤", desc: "① 不可放置到场上；使用时选定场上一格，使格内所有敌人感染鼠疫。\n② 被感染的敌人死亡时，其所在格及上下左右 4 格内所有敌人受到 1 点真伤并感染鼠疫；已感染单位不会重复感染。\n③ 弃牌不触发感染。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：手牌/感染/连锁真伤

        // --- AOE/暴击 ---
        yinyun: { id: "yinyun", name: "银运", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "AOE+暴击", intro: "暴击范围 · 50% 概率双倍伤害", desc: "① 攻击为 AOE：命中目标格内所有敌人。\n② 每次攻击有 50% 概率伤害翻倍。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：AOE/暴击

        // --- 位移/重合 ---
        lueying: { id: "lueying", name: "掠影", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 3, speed: 1,
          passive: "重合+位移攻击", intro: "重合突进 · 位移到目标格打残血增伤", desc: "① 可与敌方单位共存一格（放置/移动均可）。\n② 攻击无视就近原则，且只能攻击本列敌人。\n③ 攻击时位移到目标所在格（已在同格则不动；被定身时不位移但仍结算），对该格所有敌人造成物伤 = 1 + 已损生命×0.5（四舍五入；每个敌人单独计算，合并为一次伤害）。\n④ 不可攻击敌方城池及其内的敌方。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：重合/位移/已损生命加成
        youjibing: { id: "youjibing", name: "游击兵", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "重合+击杀刷新", intro: "重合突袭 · 位移三格并刷新技能", desc: "① 可与敌方单位共存一格（放置/移动均可）；造成击杀（普攻或技能）会刷新本回合技能次数。主动·突袭：位移 3 格（可折返，如「前后前」；落点为距离 1 或 3 的任意格，跳格直达，可与敌方重合，不可进入敌方城池行），并对终点格内所有敌方造成 1 点物理伤害。\n① 使用技能后仍可普攻，但本回合不能再移动。", onDeathPassive: null,
          skill: "guerrillaRush", skillTargetType: "grid", skillDesc: "突袭（位移3格+终点物伤）" }, // 机制：重合/位移/击杀刷新
        zhadanbing: { id: "zhadanbing", name: "炸弹兵", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "重合", intro: "自爆范围 · 3×3 四伤，同归于尽", desc: "① 可与敌方单位共存一格（放置/移动均可）。主动·自爆：对自身所在格及周围八格（3×3）内所有敌方造成 4 点物理伤害，随后自身死亡。\n① 可空爆（范围内无敌方也能引爆）。", onDeathPassive: null,
          skill: "bomberSelfDestruct", skillTargetType: "self", skillDesc: "自爆（3×3敌方4物伤）" }, // 机制：重合/自爆

        // --- 召唤/分裂 ---
        skeleton: { id: "skeleton", name: "骷髅", grade: 2, cost: 2, life: 1, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "分裂放置", intro: "分裂放置 · 一次铺三只骷髅", desc: "① 放置时在目标格生成 2 只骷髅，本横行另外 2 格各生成 1 只（格子满或有敌方则无法生成）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：召唤/分裂

        // --- 连击/横扫 ---
        dualBlade: { id: "dualBlade", name: "双刀", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "连击横扫", intro: "双连横扫 · 每回合 2 次攻击", desc: "① 每回合攻击 2 次。\n② 可选择前方横线 3 格（前一横行）内任意敌方单位，可重复攻击同一目标。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "", extraAttacks: 1 }, // 机制：连击/横扫

        // --- 加费 ---
        feiji: { id: "feiji", name: "费机", grade: 2, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 0,
          passive: "加费", intro: "费用引擎 · 每回合白拿 1 费", desc: "① 每回合给我方加 1 费（额外费用），一共可加 3 费。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：加费/不可移动


        // --- 埋雷 ---
        leibing: { id: "leibing", name: "雷兵", grade: 2, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "地雷陷阱 · 预埋 4 点物伤伏击", desc: "主动·埋雷（仅限 2 次，同一时间只能有 1 颗待埋）：在本回合选择周围（所在格及周围八格）一格埋雷（不能为我方城池或已埋雷的格子），下个我方回合埋好；埋好雷的这个小回合不能再次选择格子。\n① 敌方走入（含位移进入）我方雷格时，该格内所有敌方受到 4 点物伤。\n② 若埋好时该格已有敌方，则立即触发。", onDeathPassive: null,
          skill: "minePlant", skillTargetType: "grid", skillDesc: "埋雷（3×3选格，延迟生效）" }, // 机制：埋雷/触发

        // --- 标记换位 ---
        hermes: { id: "hermes", name: "赫尔墨斯", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "重合+标记换位", intro: "标记换位 · 击杀刷新攻移次数", desc: "① 可与敌方单位共存一格（放置/移动均可）。\n② 攻击敌方时将其标记（标记仅存在于本回合）。\n③ 若自己不在我方城池且敌方不在敌方城池，可主动选择是否与其互换位置。\n④ 若本回合被标记的敌方死亡（任意方式），本回合自己的攻击次数与移动次数各 +1（每回合上限刷新 2 次）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：重合/标记/换位/刷新

        // --- 重叠上限 ---
        huanghou: { id: "huanghou", name: "皇后", grade: 2, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "重叠上限+1", intro: "容量核心 · 每格友方上限 +1", desc: "① 在场时，我方每格友方重叠上限 +1（每格可站 3 个友方）。\n② 皇后死亡后，已超限重叠的友方保持（不强制分开），直至自然分开；之后新放置/移动仍受原上限（2）约束。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：重叠上限

        // --- 3级·摩羯座 ---
        mojie: { id: "mojie", name: "摩羯座", grade: 3, cost: 1, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "移入友方格不耗移动", intro: "机动步兵 · 进友方格不耗移速", desc: "① 移动到有友方的格子时，不消耗移动次数。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：移动优化

        // --- 3级·天秤座 ---
        tiancheng: { id: "tiancheng", name: "天秤座", grade: 3, cost: 1, life: 3, dmgType: "🔮", dmgValue: 1, range: 2, speed: 1,
          passive: "动态攻击范围", intro: "动态射程 · 人少时打得更远", desc: "① 攻击范围为正前方 2 格。\n② 我方单位多于敌方时，攻击范围 -1；少于敌方时，攻击范围 +1。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：动态射程

        // --- 3级·水瓶座 ---
        shuiping: { id: "shuiping", name: "水瓶座", grade: 3, cost: 1, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "横行攻击+技能封锁", intro: "横行封锁 · 打一整行并封住技能", desc: "① 攻击范围为正前方一整行（3 格）。\n② 被攻击的敌方单位，下回合不能使用技能。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：横行攻击/封锁

        // --- 3级·巨蟹座 ---
        juxie: { id: "juxie", name: "巨蟹座", grade: 3, cost: 2, life: 4, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "减伤记忆", intro: "记仇减伤 · 被同一敌人打越来越不痛", desc: "① 被某单位攻击后，以后该单位对自己造成的伤害 -1（每个攻击者各 -1，同一单位不叠加）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：减伤记忆

        // --- 3级·白羊座 ---
        baiyang: { id: "baiyang", name: "白羊座", grade: 3, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "重合+护盾踩踏", intro: "重合踩踏 · 撞人 3 伤且无法被位移", desc: "① 可与敌方单位共存一格（放置/移动均可）。\n② 出场自带 2 点护盾；若自身仍有自带护盾，重合时（白羊移入敌方格或敌方移入白羊格）该格所有敌方受到 3 点物伤。\n③ 不可被任何来源位移（敌方或友方技能、摔投、换位、击退、吸引均无效；自身主动移动不受影响）。\n④ 只能正常移动 1 次（不受移速加成）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：重合/护盾/踩踏

        // --- 3级·狮子座 ---
        shizi: { id: "shizi", name: "狮子座", grade: 3, cost: 2, life: 3, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "可前后移动", intro: "位移吸收 · 拿队友移速换自己走位", desc: "① 可在所在竖列内向前/向后各移动 1 格（不能左右横移）。主动·吸收移动（每回合限 1 次）：选择场上 1~3 个仍有移动次数的友方。\n① 消耗其全部剩余移动次数，并各 +1 至自身。", onDeathPassive: null,
          skill: "leoAbsorbMove", skillTargetType: "friendly", skillDesc: "吸收友方移动次数" }, // 机制：自由移动/吸移动

        // --- 3级·双鱼座 ---
        shuangyu: { id: "shuangyu", name: "双鱼座", grade: 3, cost: 1, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "无法命中+重合+下场", intro: "不可命中 · 干扰型幽灵，不挡攻城", desc: "① 可自由移动（任意方向）。\n② 可与敌方单位重合（放置/移动均可，敌方也可进入它的格子）。\n③ 无法被伤害、控制、秒杀/斩杀和鼠疫命中（攻击/控制/秒杀/斩杀/鼠疫对它无效，提示无法命中）；魔矢/天罚/龙焰/共生死/谄媚/因果狙击等标记与锁定也不能选择它。\n④ 不会阻挡敌方攻击本体，也不计入敌方攻击的「就近原则」。\n⑤ 不能攻击敌方本体。\n⑥ 场上无其他友方（不包括其他双鱼座）时下场。\n⑦ 自身固定伤害为 1 点，且不能穿戴装备。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：自由移动/与敌重合/免疫/下场

        // --- 3级·金牛座 ---
        jinniu: { id: "jinniu", name: "金牛座", grade: 3, cost: 1, life: 4, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "延迟重击 · 用剩余血量换一次爆发", desc: "主动·天罚标记（每局仅 1 次）：选择所在格及正前方一格内的 1 个敌方标记「天罚」。\n① 金牛座下一次我方回合开始时，对该目标造成等同金牛座当前剩余血量的物伤（可被护盾抵挡；若金牛座已死亡则无伤害）。", onDeathPassive: null,
          skill: "taurusMark", skillTargetType: "enemy", skillDesc: "天罚标记" }, // 机制：标记/延时真伤类

        // --- 3级·处女座 ---
        chunv: { id: "chunv", name: "处女座", grade: 3, cost: 2, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "霸体祝福 · 友方免控并每回合加盾", desc: "主动·圣盾祝福（每局仅 1 次）：选定 1 个友方。\n① 该友方持续霸体（免疫控制和负面效果）。\n② 每回合获得 1 点护盾（通过处女座技能获得的护盾存储上限为 1）。\n③ 选定后不可切换。", onDeathPassive: null,
          skill: "virgoBless", skillTargetType: "friendly", skillDesc: "圣盾祝福" }, // 机制：持续buff/护盾恢复

        // --- 3级·双子座 ---
        shuangzi: { id: "shuangzi", name: "双子座", grade: 3, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "分身召唤 · 复制自身属性的幻影", desc: "主动·双子幻影（每局仅 1 次）：在左侧或右侧的邻近一格生成 1 个与自身初始属性完全相同的幻影单位。\n① 幻影是正常单位，可独立行动、无时间限制。\n② 双子座被消灭/移除时，幻影一同消失。", onDeathPassive: null,
          skill: "geminiPhantom", skillTargetType: "grid", skillDesc: "双子幻影" }, // 机制：幻影/联动消失

        // --- 3级·射手座 ---
        sheshou: { id: "sheshou", name: "射手座", grade: 3, cost: 2, life: 1, dmgType: "⚔️", dmgValue: 1, range: 3, speed: 1,
          passive: "连射蓄势", intro: "滚雪球射手 · 连续攻击越打越多", desc: "① 攻击范围为正前方 3 格。\n② 每攻击 1 次（攻击城池同样计入），攻击次数累计 +1（上限 +3，可跨回合累加）：如第 1 回合打 1 次 → 第 2 回合 2 次 → 第 3 回合 4 次，达到上限后保持 4 次。\n③ 若某回合一次都没攻击，加成清零，下回合恢复基础 1 次攻击。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：远程/连射蓄势

        // --- 3级·炮手 ---
        gunner: { id: "gunner", name: "炮手", grade: 3, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 1, range: 3, speed: 1,
          passive: "炮击蓄势", intro: "远程炮手 · 连续攻击伤害递增", desc: "① 攻击范围为正前方 3 格。\n② 若上回合攻击过（攻击单位或城池均计入），本回合攻击伤害 +1；可跨回合累计，上限 +4。\n③ 若某回合一次都没攻击，加成清零。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：远程/连续攻击增伤

        // --- 3级·天蝎座 ---
        tianxie: { id: "tianxie", name: "天蝎座", grade: 3, cost: 1, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "蝎毒刺", intro: "毒伤标记 · 每回合真伤且不可净化", desc: "① 攻击某敌方单位后，该单位被标记蝎毒：每当该敌方回合开始时受到 1 点真伤（无视护盾；无法被任何方式净化，持续到该单位死亡）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：标记/小回合开始真伤

        // --- 摔投 ---
        hercules: { id: "hercules", name: "大力士", grade: 2, cost: 1, life: 3, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "可选择摔投攻击", intro: "摔投战士 · 把敌人扔向身后", desc: "① 攻击前一格或后一格的敌人，可选择是否将其摔向相反方向。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：摔投/双向攻击

        // --- 法伤/庇护 ---
        witch: { id: "witch", name: "魔女", grade: 2, cost: 2, life: 2, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "自身受法伤-3", intro: "法伤减伤 · 庇护身边友方", desc: "① 自身受到的法伤 -3。主动·法伤庇护（每回合限 1 次）：选择周围 1/2/3 名友方。\n① 本回合他们受到的法伤 -3/2/1。", onDeathPassive: null,
          skill: "witchBuff", skillTargetType: "friendly", skillDesc: "法伤庇护" }, // 机制：法伤减免/庇护

        // --- 击杀成长 ---
        baoShiZhe: { id: "baoShiZhe", name: "暴食者", grade: 2, cost: 2, life: 4, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "击杀回血+增伤", intro: "滚雪球 · 击杀回满血并永久增伤", desc: "① 每击杀一个敌方单位，自身生命回满且物伤永久 +1（若处于禁疗状态，则仅 +1 物伤，不回血）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：击杀回血/成长

        // --- 蓄势反击/护盾爆炸 ---
        counterSoldier: { id: "counterSoldier", name: "反击兵", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "蓄势反伤 · 护盾换范围法伤", desc: "主动·蓄势反击（每回合限 1 次，整局限 2 次）：自身获得 2 点护盾，本回合禁止移动和普攻（可被位移）。\n① 下个我方回合开始时移除护盾，并对周围 3×3 九宫格内所有敌人造成 1 点法伤。\n② 蓄势期间护盾每被消耗 1 点，下次普攻伤害 +1。", onDeathPassive: null,
          skill: "counterBrace", skillTargetType: "self", skillDesc: "蓄势反击" }, // 机制：蓄势/护盾/爆炸/反击

        // --- 同化/共享生命 ---
        assimilator: { id: "assimilator", name: "同化师", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "同化改造 · 把友方变成共享生命的同化者", desc: "主动·同化（每回合限 1 次）：将场上一名友方（不能是自己）变为同化者（3 血 1 法伤，射程 1、移速 1）。\n① 被同化者原有状态/蓄力/技能计数/装备/标记/绑定全部清除（含野蛮意志、圣盾祝福、盟誓、反噬、驮起、镜像/幻影等），连杀与悬赏清零。\n② 场上同阵营同化者共享生命，新增同化者立即把生命加入共享池；共享生命归零时，所有同化者死亡。", onDeathPassive: null,
          skill: "assimilate", skillTargetType: "friendly", skillDesc: "同化" }, // 机制：同化/共享生命

        // --- 魔矢/标记 ---
        magicArrow: { id: "magicArrow", name: "魔矢人", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 3, speed: 1,
          passive: "正前方3格", intro: "远程削弱 · 标记最近敌人，越打越强", desc: "① 攻击距离为正前方同列 1~3 格。主动·魔矢标记：选最近的敌方单位，其基础伤害 -1，自己 +1 法伤；目标或自身死亡时加成消失。\n① 不能选 0 伤单位；不能被霸体/净化解除；目标死亡前不能再次使用技能。", onDeathPassive: null,
          skill: "magicArrowSkill", skillTargetType: "enemy", skillDesc: "魔矢标记" }, // 机制：标记/增伤/减伤

        // --- 蓄力/攻速 ---
        blazeArcher: { id: "blazeArcher", name: "炽炎射手", grade: 2, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 3, speed: 1,
          passive: "正前方3格", intro: "蓄力连射 · 蓄得越久，攻击越多", desc: "① 攻击距离为正前方同列 1~3 格。主动·蓄力：蓄力 1/2/3 个我方回合（期间不能攻击，可以移动），蓄力完成的我方回合攻速 +1/2/3 次，每次攻击 +0/1/1 法伤。\n蓄力完成的我方回合不能再蓄力。", onDeathPassive: null,
          skill: "blazeArcherCharge", skillTargetType: "self", skillDesc: "蓄力" }, // 机制：蓄力/攻速加成

        // --- 绫罗/回程 ---
        riluo: { id: "riluo", name: "绫罗", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 1, range: 3, speed: 1,
          passive: "绫罗", intro: "离身增伤 · 放出绫罗换额外攻击", desc: "① 攻击范围正前方 3 格；绫罗离身时攻击次数 +1（放出/位移留绫罗当回合立即生效）。主动·① 放绫罗：将绫罗放至所在格及周围 3×3 九宫格内任一格。\n② 位移留绫罗：位移至周围一格，并将绫罗留在原地。\n③ 绫罗离身时只能「回绫罗」：己方回合可自主回；敌方回合受致命伤时免疫该伤害并自动回。\n④ 只能放出 3 次。", onDeathPassive: null,
          skill: "riluoRelease", skill2: "riluoDash", skillTargetType: "grid", skill2TargetType: "grid", skillDesc: "放绫罗", skill2Desc: "位移留绫罗" }, // 机制：射程/标记/回程

        // ════════ Grade 3（普通）════════

        // --- 基础/首击双倍 ---
        soldier: { id: "soldier", name: "士兵", grade: 3, cost: 1, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "第一次攻击伤害×2", intro: "新兵 · 首次攻击双倍", desc: "① 普通士兵，首次攻击伤害翻倍。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：首击双倍

        // --- 远程 ---
        archer: { id: "archer", name: "弓箭手", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 1, range: 3, speed: 1,
          passive: "远程射击", intro: "远程射手 · 打正前方三格", desc: "① 可攻击正前方 3 格。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：远程

        // --- 双段/暴击/无加成 ---
        balletDancer: { id: "balletDancer", name: "芭蕾舞者", grade: 3, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 1, range: 2, speed: 1,
          passive: "双旋暴击", intro: "双旋舞步 · 两段攻击，40% 概率双倍", desc: "① 攻击范围为正前方 2 格。\n② 每回合攻击 2 次。\n③ 每次攻击有 40% 概率伤害翻倍。\n④ 不享受任何伤害加成（苍鹰之羽、断脊、雷刃除外）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "", extraAttacks: 1 }, // 机制：双段/暴击/无加成

        // --- 亡语/复活 ---
        cockroach: { id: "cockroach", name: "蟑螂", grade: 3, cost: 1, life: 1, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "死后在本路城池复活", intro: "不死小强 · 死后回本路城池", desc: "① 法伤单位；死亡时如果不在城池，则在同列己方城池复活。", onDeathPassive: "revive",
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：亡语/复活

        // --- 亡语/秒杀 ---
        hunter: { id: "hunter", name: "猎人", grade: 3, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "死后由己方选择本路一个敌人秒杀（可选不杀）", intro: "亡语点杀 · 死时拉一个敌人垫背", desc: "① 死亡时，己方玩家选择同列一个敌方单位直接消灭，或选择不杀。", onDeathPassive: "execute",
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：亡语/秒杀

        // --- 免疫 ---
        drunkard: { id: "drunkard", name: "酒鬼", grade: 3, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "免疫饮酒减益", intro: "延迟死亡 · 短时无敌，死了也算最后一击", desc: "① 调酒师的送酒不会对其造成伤害。主动·无敌（4 小回合，仅 1 次）：期间免疫死亡。\n① 无敌期间受到致命伤害会延迟到无敌结束才死亡；此时击杀归属最后攻击酒鬼的敌方，并正常兑现酒鬼的赏金。", onDeathPassive: null,
          skill: "drunkardInvincible", skillTargetType: "self", skillDesc: "4小回合内免疫死亡（仅一次）" }, // 机制：无敌/延迟死亡

        // --- 替伤/同行 ---
        guard: { id: "guard", name: "守卫", grade: 3, cost: 1, life: 5, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "同行承受伤害", intro: "同行护盾 · 替整行友方承伤", desc: "① 同行友方受到伤害时，由守卫代为承受全部伤害（溢出伤害忽略）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：替伤/同行

        // --- 增益/鼓舞 ---
        drummer: { id: "drummer", name: "鼓手", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "团队增伤 · 八格内至多三人 +1", desc: "主动·鼓舞：本回合使周围八格内最多 3 个友方伤害 +1（物伤/法伤均生效）。", onDeathPassive: null,
          skill: "drummerBuff", skillTargetType: "friendly", skillDesc: "鼓舞" }, // 机制：增益/伤害+1（物伤/法伤均生效）

        // --- 位移/拉人 ---
        cowboy: { id: "cowboy", name: "牛仔", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "队友位移 · 把友方拉到本行任意格", desc: "主动·拉人（冷却 4 小回合）：将友方单位拉至自己所在横线的任意格子。", onDeathPassive: null,
          skill: "cowboyPull", skillTargetType: "friendly", skillDesc: "拉人" }, // 机制：位移/拉人

        // --- 控制/眩晕 ---
        hypnotist: { id: "hypnotist", name: "催眠师", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "眩晕控制 · 每回合定住一个敌人", desc: "主动·催眠（每回合 1 次）：使一个敌方单位眩晕 2 小回合。", onDeathPassive: null,
          skill: "hypnotistStun", skillTargetType: "enemy", skillDesc: "催眠" }, // 机制：控制/眩晕/减冷却

        // --- 净化 ---
        purifier: { id: "purifier", name: "净化师", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "每回合开始时清除友方所有负面效果", intro: "群体净化 · 每回合清除友方负面", desc: "① 放置及每个我方回合开始时，清除友方的眩晕/沉默/弱化/致盲/定身/鼠疫（不解除手牌禁用）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：净化/被动

        // --- 位移/换位 ---
        singer: { id: "singer", name: "歌女", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "友方换位 · 交换两名队友位置", desc: "主动·换位（冷却 4 小回合）：交换两个友方单位的位置。", onDeathPassive: null,
          skill: "singerSwap", skillTargetType: "friendly", skillDesc: "换位" }, // 机制：位移/换位

        // --- 嘲讽 ---
        taunter: { id: "taunter", name: "显眼包", grade: 3, cost: 1, life: 4, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "嘲讽", intro: "嘲讽核心 · 强制敌人打自己", desc: "① 强制敌方的攻击/技能目标必须包含自己（绝对免疫不豁免）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：嘲讽

        // --- 位移/瞬移 ---
        correspondent: { id: "correspondent", name: "通讯员", grade: 3, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "", intro: "跟随传送 · 每回合飞到友方身边", desc: "主动·位移（每回合 1 次）：位移至任一友方所在位置。", onDeathPassive: null,
          skill: "correspondentMove", skillTargetType: "friendly", skillDesc: "位移至友方位置" }, // 机制：位移/瞬移

        // --- 护盾/触发 ---
        shield: { id: "shield", name: "护盾", grade: 3, cost: 1, life: 1, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "触发型护盾", intro: "手牌护盾 · 1 费完全挡一次伤害", desc: "① 在我方单位受到伤害时，可选择消耗此护盾（1 费），完全抵挡本次伤害。\n② 本体伤害不触发。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：护盾/触发

        // --- 成长 ---
        berserker: { id: "berserker", name: "狂战士", grade: 3, cost: 1, life: 1, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "出场时敌方每有一个单位生命+1（镜像不计入）", intro: "入场成长 · 敌人越多越肉", desc: "① 出场时敌方每有一个单位，基础生命 +1（镜像不计入）。\n② 若生命 ≥5，则需 2 费放置。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：成长/动态费用

        // --- 替伤/同列 ---
        shieldGuard: { id: "shieldGuard", name: "盾兵", grade: 3, cost: 2, life: 5, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "为所在竖线的队友抵挡伤害", intro: "同列护盾 · 替整列友方承伤", desc: "① 同列友方受到伤害时，由盾兵承受全部伤害（溢出伤害忽略）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：替伤/同列

        // --- 变形 ---
        slave: { id: "slave", name: "奴隶", grade: 3, cost: 0, life: 2, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "变形核心 · 三张奴隶合成任意单位", desc: "主动·变形：消耗自身 + 手牌中 2 张奴隶，变为任意单位。", onDeathPassive: null,
          skill: "slaveTransform", skillTargetType: "self", skillDesc: "消耗3张奴隶变形" }, // 机制：变形/消耗手牌

        // --- 转移/真伤 ---
        wizard: { id: "wizard", name: "巫师", grade: 3, cost: 1, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "转嫁", intro: "伤害转嫁 · 把伤害丢给别的敌人", desc: "① 攻击命中后，可将本次攻击的全部伤害转移到敌方场上任一单位，且不可抵挡。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：伤害转移/真伤

        // --- 光环/增伤 ---
        aifei: { id: "aifei", name: "爱妃", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "前方两格内友方物伤法伤+1", intro: "光环辅助 · 前方友方增伤", desc: "① 光环：前方两格内友方普攻物伤/法伤 +1。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：光环/增伤

        // --- 手牌控制 ---
        jinWei: { id: "jinWei", name: "禁卫", grade: 3, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "手牌封锁 · 禁用对手一张牌", desc: "主动·禁用（持续 2 小回合）：禁用对方的一张手牌（不能放置，可以弃牌）。", onDeathPassive: null,
          skill: "jinWeiDisable", skillTargetType: "enemy", skillDesc: "禁用对手手牌" }, // 机制：手牌控制/禁用

        // --- 击退/位移 ---
        windSoldier: { id: "windSoldier", name: "风兵", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "全场击退 · 把敌人推回老家", desc: "主动·狂风（仅限一次）：将全场敌人向对方城池方向击退 2 格（可超限重叠）；被击退出棋盘时落到该方城池。", onDeathPassive: null,
          skill: "windSoldierSkill", skillTargetType: "self", skillDesc: "狂风（全场击退）" }, // 机制：击退/全场/超限

        // --- 自爆/同列免疫 ---
        fireman: { id: "fireman", name: "火人", grade: 3, cost: 2, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "本列友方免疫控制", intro: "列解控 · 本列友方免控，可自爆", desc: "① 本列友方免疫控制（眩晕/定身/弱化/致盲）。主动·自爆：对本列所有敌方造成 1 点法伤，随后自身死亡（自爆死亡不算击杀、不发赏金）。\n① 同列没有可命中的敌方时无法自爆。", onDeathPassive: null,
          skill: "firemanDetonate", skillTargetType: "self", skillDesc: "自爆" }, // 机制：同列免疫/自爆

        // --- 加费/攻击加费 ---
        feizhe: { id: "feizhe", name: "费者", grade: 2, cost: 1, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "攻击加费", intro: "费用引擎 · 每攻击一次加 1 费", desc: "① 每攻击一次，我方加 1 费。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：加费/攻击触发

        // --- 免伤 ---
        flagBearer: { id: "flagBearer", name: "旗手", grade: 2, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "免物伤护符 · 让友方硬扛一回合", desc: "主动·免物伤（每回合限 1 次）：使场上任一友方（含自己；麻木者不可选）在下个敌方回合免疫物伤。", onDeathPassive: null,
          skill: "flagBearerBuff", skillTargetType: "friendly", skillDesc: "免物伤" }, // 机制：免物伤

        // --- 蓄力/远程 ---
        crossbowman: { id: "crossbowman", name: "弩手", grade: 3, cost: 2, life: 2, dmgType: "⚔️", dmgValue: 5, range: 3, speed: 1,
          passive: "蓄力攻击", intro: "蓄力弩炮 · 射程 3 延迟狙击", desc: "① 普攻改为蓄力：下个我方回合（2 小回合后）自动攻击射程 3 内的敌人（按就近原则）；打敌方本体需先到敌方城下。\n② 冷却 2 小回合。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：蓄力/远程

        // --- 蓄力横扫/真伤 ---
        halberdier: { id: "halberdier", name: "戟兵", grade: 3, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "蓄力横扫", intro: "真伤戟兵 · 普攻穿透，横扫一横行", desc: "① 普攻造成真实伤害（无视护盾与减伤，不吃物伤/法伤加成）。主动·蓄力横扫（仅 1 次）：本回合不普攻并蓄力。\n① 下回合对前一横行所有敌人造成 3 点真伤。", onDeathPassive: null,
          skill: "halberdierCharge", skillTargetType: "enemy", skillDesc: "蓄力横扫（仅一次）" }, // 机制：蓄力/横扫/真伤

        // --- 干扰 ---
        nerd: { id: "nerd", name: "四眼仔", grade: 3, cost: 1, life: 2, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "", intro: "行动干扰 · 废掉敌人一次操作", desc: "主动·行动干扰（每回合 1 次）：使敌方下个回合的第一次有效操作（移动/攻击/技能/换位/回绫罗/碎镜等）无效；无效操作不触发。", onDeathPassive: null,
          skill: "nerdJam", skillTargetType: "none", skillDesc: "行动干扰（每回合一次）" }, // 机制：干扰/无效化

        // --- 九宫格AOE ---
        xuanFuRen: { id: "xuanFuRen", name: "旋斧人", grade: 3, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "九宫格AOE", intro: "九宫格法伤 · 一斧扫一片", desc: "① 普攻为所在格及周围九宫格（自身 + 周围 8 格）内所有敌人的 AOE 法伤。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：AOE/九宫格

        // ════════ Grade 2（史诗）- 新增 ════════

        // --- 强化普攻/突进/AoE ---
        spearman: { id: "spearman", name: "标枪手", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "强化普攻/击杀刷新", intro: "突刺穿透 · 每回合叠强化普攻", desc: "① 每回合开始获得 1 次强化普攻（最多存 2 次）。\n② 击杀敌人后，本回合普攻次数刷新（普通攻击/突刺均生效）。主动·突刺：本次物伤 +1（基础突刺为 2 点），向前突进 1 格，并对突刺后所在格与前一格内所有敌人造成该伤害。\n有强化普攻时不能普通攻击。", onDeathPassive: null,
          skill: "spearmanThrust", skillTargetType: "self", skillDesc: "突刺" }, // 机制：强化普攻/突进/AoE/击杀刷新

        // --- 蓄力/横行AOE ---
        qinmo: { id: "qinmo", name: "琴魔", grade: 2, cost: 2, life: 1, dmgType: "🔮", dmgValue: 3, range: 1, speed: 1,
          passive: "", intro: "横行轰击 · 蓄力三法伤范围打击", desc: "主动·蓄力横行：蓄力选中一横行（不能攻击，可以移动），下个我方回合对该横行所有敌人造成 3 点法伤。\n蓄力完成的我方回合不能再蓄力或进行普通攻击。", onDeathPassive: null,
          skill: "qinmoCharge", skillTargetType: "grid", skillDesc: "蓄力横行" }, // 机制：蓄力/横行AOE

        // --- 弱化攻击 ---
        mage: { id: "mage", name: "法师", grade: 3, cost: 1, life: 2, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "弱化攻击", intro: "弱化法师 · 被打中就会变弱", desc: "① 攻击范围正前方 1 格；被法师攻击后，目标受到弱化效果（持续 2 小回合）。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：弱化攻击

        // --- AOE攻击/击杀成长 ---
        swordsman: { id: "swordsman", name: "剑客", grade: 3, cost: 2, life: 3, dmgType: "🔮", dmgValue: 1, range: 2, speed: 1,
          passive: "AOE攻击", intro: "同列 AOE · 击杀后射程成长", desc: "① 攻击为 AOE，攻击范围为所在格及正前方同列 2 格内所有敌人。\n② 造成击杀后，攻击范围 +1。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "" }, // 机制：AOE攻击/击杀成长

        // --- 风女：远程+能量系统 ---
        windGirl: { id: "windGirl", name: "风女", grade: 2, cost: 2, life: 2, dmgType: "🔮", dmgValue: 1, range: 3, speed: 1,
          passive: "风之步", intro: "双形态法伤 · 攒能量换攻击次数", desc: "① 攻击范围正前方 3 格；普攻后可自由移动 1 格（不消耗移速，每回合 1 次）。主动（每回合只能用一次，二选一）：\n① 风暴冲击：对正前方 3 格内最近敌人所在格的所有敌人造成 1 法伤，并获得 1 能量（上限 3）。\n② 能量爆发：消耗所有能量，每点 +1 普攻次数。",
          onDeathPassive: null,
          skill: "windGirlSkill", skillTargetType: "self", skillDesc: "风暴冲击/能量爆发" }, // 机制：远程/能量/自由移动

        // --- 雅典娜：格挡+反击+护盾（信息不对称技能——激活静默，结果公开） ---
        athena: { id: "athena", name: "雅典娜", grade: 1, cost: 2, life: 4, dmgType: "🔮", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "信息差防御 · 格挡一击并反击", desc: "主动·格挡（每回合 1 次）：在我方回合决定是否格挡，敌方看不到你的选择。\n① 成功：免疫敌方回合内受到的第一次伤害，获得 1 点护盾（格挡护盾上限 2），并对攻击者造成 1 点法伤。\n② 失败：若该敌方回合内没有攻击你，失去 1 点生命。\n③ 无论成功或失败，格挡判定后净化自身控制与负面（眩晕/沉默/弱化/致盲/定身/鼠疫）。",
          onDeathPassive: null,
          skill: "athenaAegisSkill", skillTargetType: "self", skillDesc: "格挡+反击+护盾+净化" }, // 机制：格挡/反击/护盾/净化

        // --- 刀魔：重合/四次普攻恢复/瞬移斩 ---
        bladeDemon: { id: "bladeDemon", name: "刀魔", grade: 1, cost: 3, life: 10, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "魔影", intro: "重合重装 · 四次普攻回技能并回血", desc: "① 可以与敌方重合。\n② 每普通攻击 4 次，恢复技能次数并恢复 3 点生命（不超过生命上限；禁疗时无法回血）。主动·瞬移斩（限 1 次，被动可恢复）：位移至曼哈顿距离 ≤2 的任一格（不能进入敌方城池行），对该格内所有敌人造成 1 点物伤并眩晕 2 小回合。\n可在移动/攻击后使用；使用后本回合不能移动/攻击。",
          onDeathPassive: null,
          skill: "bladeDemonStrike", skillTargetType: "grid", skillDesc: "瞬移斩+眩晕" }, // 机制：重合/四次普攻/瞬移眩晕
        // --- 燕隼：重合/自由移动/位移横扫/击杀续攻加盾 ---
        yanSun: { id: "yanSun", name: "燕隼", grade: 1, cost: 3, life: 3, dmgType: "⚔️", dmgValue: 2, range: 2, speed: 1,
          passive: "隼袭", intro: "重合刺客 · 位移横扫，击杀续攻", desc: "① 可与敌方重合，可自由前后左右移动。\n② 普攻：锁定曼哈顿距离 ≤2 的任一敌方单位或敌方本体（无视就近原则），位移至目标所在格（目标为本体或敌方城池内单位时，位移至对应城池列的城下），对目标格内所有敌方造成 2 点物伤（锁定本体时对本体造成伤害）；本体仅可在敌方城下攻击该城下对应的同列城池格；位移不消耗移动次数。\n③ 造成击杀后，本回合攻击次数立即 +1；每回合最多触发 2 次。", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "", applyRule9: false }, // 机制：重合/自由移动/位移AOE/击杀刷新+护盾
        nemesis: { id: "nemesis", name: "涅墨西斯", grade: 1, cost: 3, life: 3, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "宿命反噬", intro: "反伤狙击 · 首次受伤反噬，延迟点杀", desc: "① 首次受到伤害时（伤害结算后触发，被打死也触发；复活或离场后重置），对伤害来源所在格内所有敌方造成 2 点法伤。主动·因果狙击：锁定 1~3 个敌人（确认后不能切换或追加）。\n① 锁 1 个：下个我方回合开始结算；锁 2 个：下下个；锁 3 个：下下下个。\n② 结算时对被锁敌人当前所在格内所有敌人造成 3 点真伤；锁定期间目标死亡/被移除，立即对其消失时所在格造成 3 点真伤。\n③ 所有目标死亡/被移除则技能不进入冷却；触发后冷却 7 小回合；涅墨西斯死亡则锁定作废。\n④ 敌方有显眼包时，所选目标必须包含显眼包。", onDeathPassive: null,
          skill: "nemesisSnipe", skillTargetType: "enemy", skillDesc: "因果狙击" }, // 机制：宿命反噬/因果狙击

        // --- 1级·蔷薇：盟誓（持续减伤 / 物伤加成 / 普攻回血） ---
        rose: { id: "rose", name: "蔷薇", grade: 1, cost: 3, life: 6, dmgType: "⚔️", dmgValue: 1, range: 1, speed: 1,
          passive: "", intro: "持续增益 · 减伤增伤并吸血", desc: "主动·盟誓：7 小回合内，每次受到的伤害 -1、自己造成的物伤 +1、每次普攻回复 1 点生命；持续结束后冷却 11 小回合。", onDeathPassive: null,
          skill: "roseOath", skillTargetType: "self", skillDesc: "盟誓" }, // 机制：持续减伤/物伤加成/普攻回血

        // --- 1级·斯巴达：盾击（自身护盾 + 所在格/前方一格 AOE 眩晕；普攻减冷却） ---
        spartan: { id: "spartan", name: "斯巴达", grade: 1, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 1, range: 2, speed: 1,
          passive: "重装方阵", intro: "阵型控制 · 普攻减 CD，盾击双晕", desc: "① 攻击范围为自身所在格及正前方 2 格；可自由前后左右移动。\n② 每攻击 1 次，主动技能剩余冷却 -1。主动·盾击（冷却 5 小回合，不消耗攻击次数）：自身获得 2 点护盾（不可叠加，可与外来护盾叠加），并对所在格及正前方一格内所有敌人造成 1 点法伤并眩晕 2 小回合。", onDeathPassive: null,
          skill: "spartanBash", skillTargetType: "self", skillDesc: "盾击" }, // 机制：护盾/范围眩晕/普攻减冷却
        // --- 1级·鞑靼：铳枪（所在格+前方两格 AOE，伤害 2/2/1 分段）+ 野蛮意志（霸体 + 伤害转护盾） ---
        tatar: { id: "tatar", name: "鞑靼", grade: 1, cost: 3, life: 4, dmgType: "⚔️", dmgValue: 2, range: 2, speed: 1,
          passive: "铳枪", intro: "分段铳枪 · 同列三格 2/2/1 物伤", desc: "① 攻击范围为自身所在格及正前方 2 格（AOE 同时打这 3 格）：所在格与正前方第一格各造成 2 点物伤，正前方第二格造成 1 点物伤。\n② 三段各自独立结算攻击侧加成（如任意 +1 加成则变为 3/3/2）。主动·野蛮意志（持续 4 小回合，结束后冷却 10 小回合）：自身获得霸体（免疫控制），且每次攻击造成伤害的 100% 转化为自身护盾（上限 2 点）；结束后护盾保留。\n被控制时也能使用，且不受水瓶座技能封锁限制。", onDeathPassive: null,
          skill: "savageWill", skillTargetType: "self", skillDesc: "野蛮意志" }, // 机制：同列分段 AOE / 霸体 / 伤害转护盾
        // --- 1级·占星师：星坠（锁定含敌方格，下个我方回合开始 AOE 法伤 + 眩晕） ---
        astrologer: { id: "astrologer", name: "占星师", grade: 1, cost: 2, life: 2, dmgType: "🔮", dmgValue: 2, range: 1, speed: 1,
          passive: "", intro: "延迟法伤 · 锁定敌方格，次回合 AOE", desc: "主动·星坠：锁定当前所有含敌方单位的格子（每有 1 个敌方锁定 1 次，同格多个敌人 = 多次锁定）。\n① 下个我方回合开始时，对这些格子各造成 2 点 AOE 法伤（被锁几次就打几次，命中该格当前所有敌人）。\n② 命中的敌方眩晕 2 小回合（时长不叠加）。\n③ 蓄力完成进入 12 小回合冷却；不能空放，不消耗攻击次数。", onDeathPassive: null,
          skill: "starFall", skillTargetType: "self", skillDesc: "星坠", applyRule9: false }, // 机制：延迟 AOE / 锁定格子 / 眩晕
        // --- 2级·时之纱：流沙之躯（免疫定身）+ 光阴逆流（清零友方主动技能冷却，自身冷却=减少量×2） ---
        timeVeil: { id: "timeVeil", name: "时之纱", grade: 2, cost: 2, life: 3, dmgType: "⚔️", dmgValue: 0, range: 0, speed: 1,
          passive: "流沙之躯", intro: "冷却重置 · 清空友方技能 CD", desc: "① 免疫定身（定身控制对她无效）。主动·光阴逆流：选择一名友方，使其所有主动技能冷却立即清零。\n① 为该友方减少的冷却小回合数 ×2，成为时之纱本次技能进入的冷却小回合数（目标主动技能持续期间不可刷新）。", onDeathPassive: null,
          skill: "timeReverse", skillTargetType: "friendly", skillDesc: "光阴逆流" }, // 机制：免疫定身/冷却清零
        // --- 龙兵（单人无限模式·敌方专属 token：不可获取、不进图鉴/卡组） ---
        dragonSoldier: { id: "dragonSoldier", name: "龙兵", grade: 3, cost: 0, life: 6, dmgType: "⚔️", dmgValue: 2, range: 1, speed: 1,
          passive: "敌城龙兵", desc: "敌方城池每回合生成（生成当回合待机）。攻击范围：所在格或正前方一格，对就近原则选出的那一格内所有敌人造成 2 物伤（AOE）；会向你的城池推进，到达城下时攻击本体；可进入只含「可与敌方重合」的我方单位的格子", onDeathPassive: null,
          skill: null, skillTargetType: null, skillDesc: "", token: true }, // 单人无限模式专属
    };
    // CARD_LIBRARY 由 CARD_TEMPLATES 自动派生，保持数组形态供现有代码使用
    const CARD_LIBRARY = Object.values(CARD_TEMPLATES);
