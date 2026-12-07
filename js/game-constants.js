// ========== 游戏常量（集中定义，避免魔法字符串散落） ==========
// 新增卡/改机制时优先使用这里的常量；旧代码逐步迁移（不强制全量替换）

// ── 卡名常量（高频引用/关键机制卡） ──
const CARD = {
    // 七宗罪
    GREEDY: "强欲者", ARROGANT: "傲慢者", JEALOUS: "嫉妒者", WRATH: "愤怒者", SLOTH: "懒惰者", LUST: "色欲者",
    // 星座
    LEO: "狮子座", PISCES: "双鱼座", PHOENIX: "凤凰座", PEGASUS: "飞马座", TIANLONG: "天龙座", SWAN: "天鹅座",
    ARIES: "白羊座", TAURUS: "金牛座", SCORPIO: "天蝎座", SAGITTARIUS: "射手座", LIBRA: "天秤座", VIRGO: "处女座", GEMINI: "双子座", ATHENA: "雅典娜",
    // 关键机制卡
    SHIELD: "护盾", WEAPON_SMITH: "武器商", AXEMAN: "斧兵", HEAVY_AXEMAN: "重斧兵", CROSSBOW: "弩手",
    MIRROR: "镜中人", DUAL_BLADE: "双刀", DUAL_SWORD: "双剑", WIND_GIRL: "风女", MOTORCYCLIST: "机车党",
    BOMBER: "炸弹兵", LIGHTNING: "雷兵", BARBARIAN: "狂暴者", GLUTTON: "暴食者", BARTENDER: "调酒师",
    FIRE_MAN: "火人", GUARD: "守卫", SCARECROW: "稻草人", WIZARD: "巫师", MAGE: "法师",
    DRUMMER: "鼓手", HYPNOTIST: "催眠师", PURIFIER: "净化师", SINGER: "歌女", TAUNTER: "显眼包",
    FLAG_BEARER: "旗手", NERD: "四眼仔", SOLDIER: "士兵", KNIGHT: "骑士", JAVELIN: "标枪手", SWORDSMAN: "剑客",
    RILUO: "绫罗", BANQUET: "酒鬼", SIREN: "塞壬", EAGLE: "鹰眼", COUNTER: "反击兵",
    // 手牌卡（不能放置）
    WUZHONG: "无中生有", PLAGUE: "鼠疫",
    // 特殊
    JEALOUS_COPY: "嫉妒者"  // 复制攻击
};

// ── 技能名常量（SKILL_DEFS 键） ──
const SKILL_KEY = {
    GREEDY_SELF: "greedySelf", GREEDY_TRANSFER: "greedyTransfer",
    LUST_KISS: "lustKiss", LUST_FLATTER: "lustFlatter",
    PEGASUS_CARRY: "pegasusCarry", SWAN_SWITCH: "swanSwitch", SWAN_FORM_SKILL: "swanFormSkill",
    MIRROR_SPAWN: "mirrorSpawn", MIRROR_SWAP: "mirrorSwap",
    ATHENA_AEGIS: "athenaAegisSkill", DRUMMER_BUFF: "drummerBuff",
    WIND_GIRL_SKILL: "windGirlSkill", HYPNOTIST_STUN: "hypnotistStun", WEAKENER_SKILL: "weakenerSkill"
};

// ── 攻击属性 ──
const DMG = { PHYSICAL: "⚔️", MAGIC: "🔮", TRUE: "🔪" };

// ── 终局 / 僵局判定（v16.43：对长对局更宽容，先预警与宽限、最后才按城池生命结算） ──
// 说明：这些数值只影响「强制结算」的节奏，不改变正常胜负（城池 HP 归零）。
const ENDGAME = {
    DEATH_ROUND_START: 25,      // 死亡回合起始大回合（费用冻结）
    HARD_TURN_LIMIT: 60,        // 硬性回合上限（原 50）：终极兜底，避免无限拖局
    NO_BASE_DAMAGE_LIMIT: 15,   // 死亡回合内连续无城池伤害上限（原 10，且改为从死亡回合起算）
    BLOCKED_GRACE_ROUNDS: 3,    // 双方均无法威胁城池时的宽限大回合数（原 0：立即结算）
    WARNING_LEAD_ROUNDS: 3      // 距强制结算还有 N 个大回合起开始预警/倒计时
};

// ── 关键机制数值（集中定义；旧代码中的魔法数逐步迁移至此） ──
const MECH = {
    STALL_DURATION_TURNS: 7,        // 反噬持续回合（强欲者）
    STALL_STACK_LIMIT: 2,           // 反噬达 2 层下场
    KISS_MARKS_LONG_TERM: true,     // 邪吻标记长期保留
    PHOENIX_REVIVE_KEEP_EQUIP: true // 凤凰座复活保留装备
};

// ── 零攻判定辅助 ──
const isZeroAttackCard = (card) => (card && (card.dmgValue || 0) <= 0 && card.name !== CARD.JEALOUS);
