// run.deck 保存跨层的种。开战时展开，实例只在本场对局流转。
const ROGUELIKE_FLOORS = 16;
// v18.83：Lunatic 登顶后的 Extra 层（第 17 层）
const ROGUELIKE_EXTRA_FLOOR = ROGUELIKE_FLOORS + 1;
const ROGUELIKE_EXTRA_HP = 40;
const ROGUELIKE_EXTRA_MANA = 9;
// 单层限时（大回合）：到点仍未攻破敌城即判本层失败，消耗一次复活。
// 注意：判负逻辑在 game-flow-turn.js 的 _startTurnBody，比较的是 matchStats.turnCount >= 本常量 * 2（小回合）。
const ROGUELIKE_ROUND_LIMIT = 30;
const ROGUELIKE_OFFER_REFRESH_COST = 3;
const ROGUELIKE_REVIVES = 1;
const ROGUELIKE_SAVE_VERSION = 6;
const ROGUELIKE_WAREHOUSE_LIMIT = 5;
const ROGUELIKE_WAREHOUSE_STORE_COST = 3;      // v18.59：存入仓库 5 → 3 金币/种（取出仍 2）
const ROGUELIKE_WAREHOUSE_RETRIEVE_COST = 2;
const ROGUELIKE_MIN_DECK_CARDS = 25;   // 背包张数下限：丢弃/存仓都不能把它压到 25 以下（v17.44）
const ROGUELIKE_REST_HEAL_COST = 4;    // 休整：恢复 1 点城池生命（v18.23 由 9 金币下调到 4）
const ROGUELIKE_ENEMY_HP_BASE = 5;     // 敌方本体生命 = 层数 × 2 + 5，v18.05 起上限锁 35
const ROGUELIKE_ENEMY_HP_CAP = 35;
const ROGUELIKE_ENEMY_MANA_TIERS = [3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8];   // 1~3=3、4~6=4、7~9=5、10~12=6、13~15=7、16=8
// 敌方本体生命：第 n 层 2n+5，最高 35
function roguelikeEnemyHp(floor) {
    if (Number(floor) >= ROGUELIKE_EXTRA_FLOOR) return ROGUELIKE_EXTRA_HP;
    const n = Math.min(Math.max(1, Number(floor) || 1), ROGUELIKE_FLOORS);
    return Math.min(ROGUELIKE_ENEMY_HP_CAP, n * 2 + ROGUELIKE_ENEMY_HP_BASE);
}
// 敌方初始费用：第 1~3 层 3 费、4~6 层 4 费、7~9 层 5 费、10~12 层 6 费、13~15 层 7 费、16 层 8 费
function roguelikeEnemyMana(floor, starter = 0) {
    if (Number(floor) >= ROGUELIKE_EXTRA_FLOOR) return ROGUELIKE_EXTRA_MANA;
    const n = Math.min(Math.max(1, Number(floor) || 1), ROGUELIKE_FLOORS);
    // 混沌型（狂乱难度）：敌方每层初始费 +1，作为狂乱的额外压力。
    return ROGUELIKE_ENEMY_MANA_TIERS[n - 1] + (Number(starter) === ROGUELIKE_RANDOM_STARTER_INDEX ? 1 : 0);
}
const ROGUELIKE_AFFIX_TIER_RATES = { low: 0.55, mid: 0.32, high: 0.13 };
const ROGUELIKE_AFFIXES = [
    { tier: 'low', id: 'life-1', name: '生命上限 +1', effect: { life: 1 }, weight: 1 },
    { tier: 'mid', id: 'attack-1', name: '攻击 +1', effect: { attack: 1 }, weight: 1 },
    { tier: 'mid', id: 'life-2', name: '生命上限 +2', effect: { life: 2 }, weight: 1 },
    { tier: 'mid', id: 'attacks-1', name: '攻击次数 +1', effect: { attacks: 1 }, weight: 1 },
    { tier: 'mid', id: 'speed-1', name: '移速 +1', effect: { speed: 1 }, weight: 1 },
    { tier: 'mid', id: 'cost-1', name: '费用 -1', effect: { cost: -1 }, weight: 1 },
    { tier: 'high', id: 'life-1.5', name: '生命 ×1.5', effect: { lifeMultiplier: 1.5 }, weight: 1 },
    { tier: 'high', id: 'attack-1.5', name: '攻击 ×1.5', effect: { attackMultiplier: 1.5 }, weight: 1 },
    { tier: 'high', id: 'attacks-2', name: '攻击次数 ×2', effect: { attacksMultiplier: 2 }, weight: 1 },
    { tier: 'high', id: 'free-move', name: '自由移动', effect: { freeMove: true }, weight: 0.3 },
    { tier: 'high', id: 'castle-placement', name: '可放置己方城下', effect: { castlePlacement: true }, weight: 0.3 }
];
const ROGUELIKE_STARTER_DECKS = [
    { name: '进攻型', difficulty: '简单难度', difficultyEn: 'Easy', description: '人海铺场，远程与 AOE 压制，靠节奏滚雪球。', g3: ['soldier', 'guard', 'archer', 'xuanFuRen', 'berserker'], g2: ['axeman', 'dualBlade', 'chaser', 'youjibing'], g1: ['fireGod', 'tatar'] },
    { name: '防守型', difficulty: '困难难度', difficultyEn: 'Hard', description: '四层承伤网 + 治疗续航，斧兵、大力士与三刀补足输出，重斧兵定局。', g3: ['guard', 'shieldGuard', 'taunter', 'archer', 'swordsman'], g2: ['scarecrow', 'priest', 'axeman', 'hercules'], g1: ['heavyAxeman', 'tripleBlade'] },
    { name: '控制型', difficulty: '普通难度', difficultyEn: 'Normal', description: '剥夺对手的回合：眩晕、定身、免伤、位移，再点杀收尾。', g3: ['juxie', 'shuiping', 'tianxie', 'windSoldier', 'hypnotist'], g2: ['numb', 'huYuanBing', 'siren', 'spearman'], g1: ['shaLin', 'knight'] },
    { name: '混沌型', difficulty: '狂乱难度', difficultyEn: 'Lunatic', description: '命运发牌：每次开局从全部可用卡牌中随机抽取 11 种 · 25 张，构筑全凭手气，无固定套路可言。', g3: [], g2: [], g1: [] }
];
// 展示顺序：进攻（简单）→ 控制（普通）→ 防守（困难）→ 混沌（狂乱难度）。
// 注意：这里不改 ROGUELIKE_STARTER_DECKS / 亲和度数组的索引，避免旧档 starter 编号错位。
const ROGUELIKE_STARTER_ORDER = [0, 2, 1, 3];
const ROGUELIKE_RANDOM_STARTER_INDEX = 3;

function roguelikeDifficultyClass(difficulty) {
    if (/狂乱|lunatic/i.test(difficulty || '')) return 'lunatic';
    return difficulty === '简单难度' ? 'easy' : difficulty === '困难难度' ? 'hard' : 'normal';
}
function roguelikeDifficultyText(deck) {
    return deck && deck.difficultyEn ? `${deck.difficulty} · ${deck.difficultyEn}` : (deck?.difficulty || '');
}
// v19.17：run.deck 是卡种数组，没有 difficultyEn；塔成就必须从 run.starter 反查起始卡组难度。
function roguelikeRunDifficultyEn(run) {
    const index = Number.isInteger(run?.starter) ? run.starter : roguelikeInferStarter(run);
    const deck = ROGUELIKE_STARTER_DECKS[index] || ROGUELIKE_STARTER_DECKS[0];
    return deck && deck.difficultyEn ? deck.difficultyEn : null;
}
// v19.17：已登顶的旧存档补发一次塔成就（修复 v19.16 之前 difficulty=null 导致不弹成就）
function roguelikeGrantCompletedRunAchievements(run) {
    if (!run || typeof experienceEvaluateAchievements !== 'function') return;
    const wonTower = run.status === 'won' && run.floor === ROGUELIKE_FLOORS;
    const wonExtra = run.status === 'won' && run.floor === ROGUELIKE_EXTRA_FLOOR;
    const lostExtra = run.status === 'lost' && run.floor === ROGUELIKE_EXTRA_FLOOR;
    if (!wonTower && !wonExtra && !lostExtra) return;
    try {
        experienceEvaluateAchievements({
            type: 'roguelike', floor: run.floor,
            towerWon: wonTower, extraWon: wonExtra, extraLost: lostExtra,
            difficulty: roguelikeRunDifficultyEn(run), flawless: false
        });
    } catch (e) { /* 体验层失败不影响读档 */ }
}

// 混沌型（狂乱难度）随机起手：自写种子驱动，按 5 个 3级 / 4 个 2级 / 2 个 1级抽；
// 仅做轻量平衡保障（至少 2 个 3级输出），不复制参考实现，也不写死具体卡。
function roguelikeBuildRandomStarter(seed) {
    const seed32 = (Number(seed) >>> 0);
    const pool = CARD_LIBRARY.filter(c => !c.token && !ROGUELIKE_FUNCTION_CARDS.has(c.id) && (c.life || 0) > 0);
    const byGrade = { 3: [], 2: [], 1: [] };
    pool.forEach(c => { if (byGrade[c.grade]) byGrade[c.grade].push(c.id); });
    const take = (grade, count, salt) => roguelikeShuffle(byGrade[grade], (seed32 ^ salt) >>> 0).slice(0, count);
    const g3 = take(3, 5, 0x9e3779b9);
    const g2 = take(2, 4, 0x85ebca6b);
    const g1 = take(1, 2, 0xc2b2ae35);
    // 至少 2 个 3级单位具备基础伤害，避免随机出完全无输出的死局；替换只从同等级、未选中的卡里取。
    const outputCount = () => g3.filter(id => (CARD_TEMPLATES[id]?.dmgValue || 0) > 0).length;
    if (outputCount() < 2) {
        const candidates = roguelikeShuffle(byGrade[3].filter(id => !g3.includes(id) && (CARD_TEMPLATES[id]?.dmgValue || 0) > 0), (seed32 ^ 0x27d4eb2f) >>> 0);
        for (const id of candidates) {
            if (outputCount() >= 2) break;
            const replaceAt = g3.map((x, i) => ({ x, i })).reverse().find(({ x }) => (CARD_TEMPLATES[x]?.dmgValue || 0) === 0)?.i;
            if (replaceAt === undefined) break;
            g3[replaceAt] = id;
        }
    }
    return { g3, g2, g1 };
}
// v17.51：许愿与「本系保底」的亲和度表。
// 亲和度不是「卡的类型」，而是「这套卡组用不用得上」：同一张卡对不同卡组价值不同。
const ROGUELIKE_WISH_COST = 5;
const ROGUELIKE_DECK_AFFINITY = [
    // 进攻型
    ['soldier', 'guard', 'archer', 'xuanFuRen', 'berserker', 'axeman', 'dualBlade', 'chaser', 'youjibing', 'fireGod', 'tatar',
     'swordsman', 'hunter', 'spearman', 'yinyun', 'baoShiZhe', 'angryOne', 'zhadanbing', 'blazeArcher', 'skeleton', 'qinmo', 'hercules',
     'gunner', 'yanSun', 'balletDancer'],  // v18.61：炮手（远程3格+连续攻击增伤）归进攻型；v18.97：燕隼（位移横扫+击杀续攻加盾）归进攻型；v19.24：芭蕾舞者（双段/40%暴击/无加成）归进攻型
    // 防守型
    ['guard', 'shieldGuard', 'taunter', 'archer', 'swordsman', 'scarecrow', 'priest', 'counterSoldier', 'huYuanBing', 'heavyAxeman', 'rose',
     'cockroach', 'juxie', 'numb', 'flagBearer', 'zhongyi', 'businiao', 'phoenix', 'purifier', 'drummer', 'aifei', 'cowboy',
     'axeman', 'hercules', 'tripleBlade'],
    // 控场型
    ['juxie', 'shuiping', 'tianxie', 'windSoldier', 'hypnotist', 'numb', 'huYuanBing', 'siren', 'spearman', 'shaLin', 'knight',
     'mage', 'singer', 'nerd', 'canMou', 'weakener', 'eagleEye', 'timeVeil', 'jinWei', 'wizard', 'zhanYue', 'athena']
];

function roguelikeDeckAffinity(run) {
    const index = Number.isInteger(run?.starter) ? run.starter : 0;
    if (index === ROGUELIKE_RANDOM_STARTER_INDEX) {
        // 混沌型的卡组本身是随机的，奖励不偏向任何固定体系。
        return new Set(CARD_LIBRARY.filter(card => !card.token && !ROGUELIKE_FUNCTION_CARDS.has(card.id)).map(card => card.id));
    }
    return new Set(ROGUELIKE_DECK_AFFINITY[index] || ROGUELIKE_DECK_AFFINITY[0]);
}

function roguelikeInferStarter(run) {
    const owned = new Set((run?.deck || []).map(kind => kind.cardId));
    let best = 0;
    let bestScore = -1;
    ROGUELIKE_STARTER_DECKS.forEach((deck, index) => {
        const score = [...deck.g3, ...deck.g2, ...deck.g1].filter(id => owned.has(id)).length;
        if (score > bestScore) { bestScore = score; best = index; }
    });
    return best;
}

function roguelikeValidWishCard(cardId) {
    return typeof cardId === 'string' && Object.hasOwn(CARD_TEMPLATES, cardId)
        && !CARD_TEMPLATES[cardId].token && !ROGUELIKE_FUNCTION_CARDS.has(cardId);
}

function roguelikeSetWish(run, cardId) {
    if (!run || run.status !== 'reward') return { ok: false, reason: 'status' };
    if (run.wish) return { ok: false, reason: 'locked' };   // 单槽：获得前不能改
    if (!roguelikeValidWishCard(cardId)) return { ok: false, reason: 'invalid' };
    if (!roguelikeCanSpend(run, ROGUELIKE_WISH_COST)) return { ok: false, reason: 'insufficient' };
    run.coins -= ROGUELIKE_WISH_COST;
    run.settlement.spentCoins += ROGUELIKE_WISH_COST;
    run.wish = cardId;
    run.wishFloor = run.floor;
    return { ok: true };
}

// 所有层敌方初始费用不再固定：见上方 ROGUELIKE_ENEMY_MANA_TIERS / roguelikeEnemyMana(floor)

// 每层固定对手：卡组与 AI 难度逐层提升（第三层起为精英，第四/八层为首领）
// 敌方卡组用「种」列表：张数由等级天然决定（g1=1 / g2=2 / g3=3），与玩家侧一致
// 强度按「前 5 回合实际落地战力」评估（费用曲线 3/4/5/6/7 + 前后排/远程/治疗协同）
// v18.03：AI 不再使用重斧兵（蓄力节奏用不好，纯浪费费用）；第 8 层改用刀魔当第二前排。
const ROGUELIKE_FLOOR8_KINDS = ['soldier', 'guard', 'crossbowman', 'bladeDemon', 'priest', 'sheshou', 'tripleBlade', 'knight', 'fireGod', 'swordsman', 'feiji', 'feizhe'];
const ROGUELIKE_FLOOR8_PRIORITY = ['crossbowman', 'fireGod', 'feizhe', 'feiji', 'sheshou', 'swordsman', 'priest', 'knight', 'bladeDemon', 'tripleBlade', 'guard', 'soldier'];
const ROGUELIKE_FLOOR_ENEMIES = [
    { title: '突击', description: '第 1 层 · 基础推进',
      kinds: ['soldier', 'archer', 'guard'],
      difficulty: 'normal',
      priority: ['soldier', 'archer', 'guard'] },
    { title: '控场', description: '第 2 层 · 控制起手',
      kinds: ['soldier', 'archer', 'guard', 'hypnotist'],
      difficulty: 'normal',
      priority: ['hypnotist', 'soldier', 'archer', 'guard'] },
    { title: '突击', description: '第 3 层 · 精英 · 弩手远程压制',
      kinds: ['soldier', 'guard', 'crossbowman'],
      difficulty: 'hard', elite: true,
      priority: ['crossbowman', 'soldier', 'guard'] },
    { title: '守塔队长', description: '第 4 层 · 首领 · 骑士与弩手',
      kinds: ['soldier', 'guard', 'crossbowman', 'knight'],
      difficulty: 'hard', boss: true,
      priority: ['crossbowman', 'knight', 'guard', 'soldier'] },
    { title: '坚守', description: '第 5 层 · 骑士加入',
      kinds: ['soldier', 'guard', 'crossbowman', 'knight'],
      difficulty: 'hard',
      priority: ['crossbowman', 'knight', 'guard', 'soldier'] },
    { title: '坚守', description: '第 6 层 · 精英 · 刀魔 + 骑士双前排 · 剑客/大力士',
      kinds: ['soldier', 'guard', 'crossbowman', 'bladeDemon', 'knight', 'hercules', 'swordsman'],
      difficulty: 'expert', elite: true,
      priority: ['crossbowman', 'swordsman', 'bladeDemon', 'hercules', 'knight', 'guard', 'soldier'] },
    { title: '控场', description: '第 7 层 · 精英 · 牧师续航 + 火神法伤 + 骑士/剑客/斯巴达',
      kinds: ['soldier', 'guard', 'crossbowman', 'priest', 'fireGod', 'knight', 'swordsman', 'spartan'],
      difficulty: 'expert', elite: true,
      priority: ['crossbowman', 'fireGod', 'swordsman', 'spartan', 'priest', 'knight', 'guard', 'soldier'] },
    { title: '终塔领主', description: '第 8 层 · 首领 · 完整阵容：刀魔 + 双远程 + 治疗 + 费机/费者',
      kinds: ROGUELIKE_FLOOR8_KINDS,
      difficulty: 'expert', boss: true,
      priority: ROGUELIKE_FLOOR8_PRIORITY },
    // v18.03：9~16 层不再沿用同一套卡组，改为按费用/组合/强度分层
    { title: '终塔前哨', description: '第 9 层 · 经济火神：费机/费者养火神 + 剑客/不死鸟',
      kinds: ['feiji', 'feizhe', 'fireGod', 'swordsman', 'guard', 'crossbowman', 'priest', 'knight', 'hercules', 'businiao'],
      difficulty: 'expert',
      priority: ['feizhe', 'feiji', 'fireGod', 'swordsman', 'crossbowman', 'knight', 'hercules', 'priest', 'businiao', 'guard'] },
    { title: '终塔前哨', description: '第 10 层 · 远程标记：魔矢人/纱琳/催眠 + 弩手/射手/火神 · 爱妃光环',
      kinds: ['shaLin', 'hypnotist', 'crossbowman', 'sheshou', 'fireGod', 'magicArrow', 'guard', 'shieldGuard', 'priest', 'feizhe', 'knight', 'feiji', 'hercules', 'aifei'],
      difficulty: 'expert',
      priority: ['feizhe', 'feiji', 'aifei', 'magicArrow', 'fireGod', 'shaLin', 'hypnotist', 'sheshou', 'crossbowman', 'knight', 'hercules', 'priest', 'shieldGuard', 'guard'] },
    { title: '终塔精英', description: '第 11 层 · 精英 · 坦奶远程：盾兵/守卫保护弩手/射手/火神',
      kinds: ['guard', 'shieldGuard', 'bladeDemon', 'priest', 'crossbowman', 'sheshou', 'knight', 'fireGod', 'feizhe', 'feiji', 'hercules'],
      difficulty: 'expert', elite: true,
      priority: ['feizhe', 'feiji', 'fireGod', 'sheshou', 'crossbowman', 'knight', 'bladeDemon', 'hercules', 'priest', 'shieldGuard', 'guard'] },
    { title: '终塔首领', description: '第 12 层 · 首领 · 控场 AOE：催眠/纱琳/斯巴达配合剑客/旋斧人',
      kinds: ['hypnotist', 'shaLin', 'fireGod', 'swordsman', 'xuanFuRen', 'guard', 'crossbowman', 'priest', 'feizhe', 'spartan'],
      difficulty: 'expert', boss: true,
      priority: ['hypnotist', 'shaLin', 'feizhe', 'fireGod', 'swordsman', 'xuanFuRen', 'spartan', 'crossbowman', 'priest', 'guard'] },
    { title: '终塔前哨', description: '第 13 层 · AOE 眩晕：斯巴达/鞑靼/催眠 + 剑客/旋斧人/火神 · 爱妃光环',
      kinds: ['spartan', 'tatar', 'swordsman', 'xuanFuRen', 'fireGod', 'guard', 'priest', 'crossbowman', 'feizhe', 'feiji', 'knight', 'hypnotist', 'hercules', 'aifei'],
      difficulty: 'expert',
      priority: ['feizhe', 'feiji', 'aifei', 'fireGod', 'spartan', 'tatar', 'hypnotist', 'swordsman', 'xuanFuRen', 'crossbowman', 'knight', 'hercules', 'priest', 'guard'] },
    { title: '终塔精英', description: '第 14 层 · 精英 · 多段标记：魔矢人配合三刀/双刀/骑士 · 爱妃光环',
      kinds: ['magicArrow', 'tripleBlade', 'dualBlade', 'knight', 'fireGod', 'feizhe', 'feiji', 'swordsman', 'guard', 'priest', 'crossbowman', 'spartan', 'sheshou', 'hercules', 'aifei'],
      difficulty: 'expert', elite: true,
      priority: ['feizhe', 'feiji', 'aifei', 'magicArrow', 'fireGod', 'knight', 'tripleBlade', 'dualBlade', 'swordsman', 'spartan', 'sheshou', 'crossbowman', 'hercules', 'priest', 'guard'] },
    { title: '终塔精英', description: '第 15 层 · 精英 · 控场爆发：催眠/纱琳/斯巴达 + 剑客/旋斧人/火神 · 爱妃',
      kinds: ['feiji', 'feizhe', 'fireGod', 'swordsman', 'xuanFuRen', 'hypnotist', 'shaLin', 'guard', 'priest', 'spartan', 'knight', 'hercules', 'crossbowman', 'aifei'],
      difficulty: 'expert', elite: true,
      priority: ['feizhe', 'feiji', 'aifei', 'fireGod', 'hypnotist', 'shaLin', 'swordsman', 'xuanFuRen', 'spartan', 'crossbowman', 'knight', 'hercules', 'priest', 'guard'] },
    { title: '终塔领主', description: '第 16 层 · 首领 · 登顶 · 高单卡质量：经济/控场/AOE/多段/坦奶 + 爱妃',
      kinds: ['feiji', 'feizhe', 'fireGod', 'swordsman', 'xuanFuRen', 'spartan', 'tatar', 'hypnotist', 'guard', 'shieldGuard', 'priest', 'crossbowman', 'sheshou', 'knight', 'magicArrow', 'aifei', 'hercules', 'numb', 'cockroach', 'bladeDemon', 'princess'],
      difficulty: 'expert', boss: true,
      priority: ['feizhe', 'feiji', 'aifei', 'princess', 'cockroach', 'fireGod', 'magicArrow', 'hypnotist', 'spartan', 'tatar', 'swordsman', 'xuanFuRen', 'sheshou', 'crossbowman', 'knight', 'hercules', 'numb', 'bladeDemon', 'priest', 'shieldGuard', 'guard'] }
];

const ROGUELIKE_EXTRA_ENEMY = {
    title: '残影',
    description: 'Extra 层 · 你的无附魔卡组',
    difficulty: 'expert',
    boss: true,
    kinds: []
};

function roguelikeEnemyDeckSize(enemy) {
    return enemy.kinds.reduce((total, id) => total + roguelikeCardKind(id, 0).count, 0);
}

function roguelikeEnemyCards(enemy) {
    return enemy.kinds.flatMap(id => {
        const template = CARD_TEMPLATES[id];
        const count = roguelikeCardKind(id, 0).count;   // 张数由等级天然决定，与玩家侧一致
        return Array.from({ length: count }, () => ({ ...template }));
    });
}

function roguelikeEnemyFor(run) {
    if (run && run.floor === ROGUELIKE_EXTRA_FLOOR) return ROGUELIKE_EXTRA_ENEMY;
    const index = Math.min(Math.max(run.floor, 1), ROGUELIKE_FLOOR_ENEMIES.length) - 1;
    return ROGUELIKE_FLOOR_ENEMIES[index];
}

// 层的「精英/首领」标记以敌人配置为唯一来源：路线表只保留 id（存档键与洗牌种子）。
// 奖励候选数、通关回血、难度兜底、界面标题全部读这里，避免两份配置不同步（v17.36 修第 7 层）。
function roguelikeFloorMarks(run) {
    const enemy = roguelikeEnemyFor(run);
    return { elite: !!enemy.elite, boss: !!enemy.boss };
}

const ROGUELIKE_FUNCTION_CARDS = new Set(['shield', 'wuzhong', 'plague']);

let roguelikeRun = null;
let roguelikeSaveSlot = null;
let roguelikeSync = Promise.resolve();

function roguelikeDerivedSeed(run, purpose) {
    let value = run.seed ^ Math.imul(run.floor, 0x9e3779b1);
    for (const char of purpose) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
    return value >>> 0;
}

function roguelikeSettlement(offerCount = 0) {
    // spentCoins 只记录四选一相关支出（许愿/刷新/丢弃）；休整与仓库存取不计入，也没有 UI 展示。
    return { offerRefreshes: Array(offerCount).fill(0), spentCoins: 0, enchantRefreshes: {}, enchantOffers: {}, enchantChoiceSerial: null, enchantOffer: null, choice: null, discardCount: 0, gainUsed: false };
}

function roguelikeRunStats(stats = {}) {
    return {
        acquired: Number.isSafeInteger(stats.acquired) && stats.acquired >= 0 ? stats.acquired : 0,
        discarded: Number.isSafeInteger(stats.discarded) && stats.discarded >= 0 ? stats.discarded : 0,
        enchanted: Number.isSafeInteger(stats.enchanted) && stats.enchanted >= 0 ? stats.enchanted : 0,
        refreshSpent: Number.isSafeInteger(stats.refreshSpent) && stats.refreshSpent >= 0 ? stats.refreshSpent : 0
    };
}

function roguelikeEnrageLayers(bigRound) {
    return bigRound >= 20 ? Math.floor((bigRound - 18) / 2) : 0;
}

function roguelikeApplyEnrageToUnit(unit) {
    if (!unit || gameState.mode !== 'roguelike' || unit.side !== 1) return;
    const layers = Math.max(0, gameState.roguelikeEnrageLayers || 0);
    const applied = Math.max(0, unit._roguelikeEnrageLayers || 0);
    if (layers > applied) unit.dmgValue = (unit.dmgValue || 0) + layers - applied;
    unit._roguelikeEnrageLayers = layers;
}

function roguelikeApplyEnrage(bigRound) {
    if (gameState.mode !== 'roguelike') return 0;
    const targetLayers = roguelikeEnrageLayers(bigRound);
    const appliedLayers = gameState.roguelikeEnrageLayers || 0;
    if (targetLayers > appliedLayers) {
        const increase = targetLayers - appliedLayers;
        for (const unit of gameState.units) {
            if (unit.side !== 1) continue;
            unit.dmgValue = (unit.dmgValue || 0) + increase;
            unit._roguelikeEnrageLayers = targetLayers;
        }
        gameState.roguelikeEnrageLayers = targetLayers;
        addLog(`⚔️ 敌城增援：敌方全体攻击 +${increase}`);
    }
    if (bigRound === 18 && gameState.roguelikeEnrageWarningRound !== 18) {
        gameState.roguelikeEnrageWarningRound = 18;
        addLog('⚠️ 敌方增援将至，2 回合后全体攻击提升');
    }
    return gameState.roguelikeEnrageLayers || 0;
}

function roguelikeFinalSummary(run) {
    const deck = run.deck.map(kind => {
        const card = CARD_TEMPLATES[kind.cardId];
        const affix = kind.enchant && ROGUELIKE_AFFIXES.find(entry => entry.id === kind.enchant.affixId);
        return {
            cardId: kind.cardId, name: card.name, count: kind.count,
            grade: card.grade, cost: card.cost,
            enchant: affix ? affix.name : '未附魔',
            tier: affix ? affix.tier : null,
            tierName: affix ? (affix.tier === 'low' ? '低级' : affix.tier === 'mid' ? '中级' : '高级') : ''
        };
    }).sort((a, b) => b.grade - a.grade || a.cost - b.cost || a.name.localeCompare(b.name, 'zh'));
    return { floor: run.floor, deck, deckSize: roguelikeDeckSize(run.deck), coins: run.coins, stats: roguelikeRunStats(run.stats) };
}

function roguelikeReadRun(run) {
    // v17.51：v6 起新增 starter / wish / wishFloor / pity；旧档补齐默认值（starter 按卡组重合度推断）。
    // v17.88：v2 与 v3~v5 合并迁移，避免 v2 先被改成 6 后跳过 starter/pity 补全导致整档判无效。
    if (run && [2, 3, 4, 5].includes(run.schemaVersion)) {
        const legacySchema = run.schemaVersion;
        run = {
            ...run,
            schemaVersion: ROGUELIKE_SAVE_VERSION,
            starter: Number.isInteger(run.starter) ? run.starter : roguelikeInferStarter(run),
            wish: run.wish ?? null,
            wishFloor: run.wishFloor ?? 0,
            pity: run.pity ?? 0,
            // schema 2 时代还没有金币/结算进度，补默认值并保留奖励候选数量
            ...(legacySchema === 2 ? {
                coins: 0,
                settlement: roguelikeSettlement(Array.isArray(run.reward?.offers) ? run.reward.offers.length : 0)
            } : {})
        };
    }
    // 极早期 v2 可能没有 nextSerial：按现有 serial 最大值补一个，避免整档判无效
    if (run && !Number.isInteger(run.nextSerial)) {
        const serials = [...(run.deck || []), ...(run.warehouse || [])]
            .map(kind => Number.isInteger(kind?.serial) ? kind.serial : 0);
        run = { ...run, nextSerial: Math.max(0, ...serials) + 1 };
    }
    if (run) run = { ...run, stats: roguelikeRunStats(run.stats) };
    if (run?.settlement && !Object.hasOwn(run.settlement, 'choice')) {
        const match = /^choice:(gain|discard|enchant|coins)$/.exec(run.settlement.enchantOffer || '');
        run = {
            ...run,
            settlement: {
                ...run.settlement,
                choice: match ? match[1] : null,
                enchantOffer: match ? null : run.settlement.enchantOffer
            }
        };
    }
    if (run?.settlement && typeof run.settlement.enchantRefreshes !== 'object') {
        run = { ...run, settlement: { ...run.settlement, enchantRefreshes: {}, enchantOffers: {}, enchantChoiceSerial: null, enchantOffer: null } };
    } else if (run?.settlement && !run.settlement.enchantOffers) {
        run = { ...run, settlement: { ...run.settlement, enchantOffers: {}, enchantChoiceSerial: null, enchantOffer: null } };
    }
    if (Array.isArray(run?.settlement?.enchantRefreshes)) {
        run = { ...run, settlement: { ...run.settlement, enchantRefreshes: {}, enchantOffers: {}, enchantChoiceSerial: null, enchantOffer: null } };
    }
    // v5：获取/附魔/丢弃不再互斥，choice 只保留「是否已选额外金币」；旧档的 choice:gain 映射为 gainUsed。
    if (run?.settlement) {
        const legacyChoice = run.settlement.choice;
        const gainUsed = run.settlement.gainUsed === true || legacyChoice === 'gain';
        run = {
            ...run,
            settlement: { ...run.settlement, gainUsed, choice: legacyChoice === 'coins' ? 'coins' : null }
        };
    }
    if (run?.deck || run?.warehouse) {
        run = {
            ...run,
            deck: (run.deck || []).map(kind => Number.isInteger(kind.enchant) ? { ...kind, enchant: null } : kind),
            warehouse: (run.warehouse || []).map(kind => Number.isInteger(kind.enchant) ? { ...kind, enchant: null } : kind)
        };
    }
    // 旧档可能因「休整把最后一种也存进仓库」变成空背包（v17.36 前允许）。读档时免费取回张数最多的一种，
    // 避免整档直接作废；路线 elite 也按敌人配置重算，旧档里第 7 层的 false 会被纠正。
    if (run && run.route) {
        run = { ...run, route: { id: run.route.id, elite: roguelikeFloorMarks(run).elite } };
    }
    if (run && Array.isArray(run.deck) && run.deck.length === 0 && Array.isArray(run.warehouse) && run.warehouse.length > 0) {
        const rescued = run.warehouse.reduce((best, kind) => (!best || kind.count > best.count ? kind : best), null);
        run = { ...run, deck: [rescued], warehouse: run.warehouse.filter(kind => kind !== rescued) };
    }
    if (!roguelikeValidSave(run)) return null;

    // MySQL 的 JSON 列可能重排对象字段，读档时统一恢复快照的字段顺序。
    const { schemaVersion, runId, seed, starter, wish, wishFloor, pity, status, floor, revives, hp, coins, settlement, stats,
        nextSerial, deck, warehouse, route, reward } = run;
    const { offerRefreshes, spentCoins, enchantRefreshes, enchantOffers, enchantChoiceSerial, enchantOffer, choice, discardCount = 0, gainUsed = false } = settlement;
    const copyKind = ({ cardId, count, enchant, serial }) => ({ cardId, count, enchant, serial });
    return {
        schemaVersion, runId, seed, starter, wish, wishFloor, pity, status, floor, revives, hp, coins,
        settlement: { offerRefreshes, spentCoins, enchantRefreshes, enchantOffers, enchantChoiceSerial, enchantOffer, choice, discardCount, gainUsed },
        stats: roguelikeRunStats(stats),
        nextSerial,
        deck: deck.map(copyKind),
        warehouse: warehouse.map(copyKind),
        route: route && { id: route.id, elite: route.elite },
        reward: reward && { hp: reward.hp, offers: reward.offers }
    };
}

function roguelikeWriteLocal(slot) {
    try {
        localStorage.setItem(slot.key, JSON.stringify(slot.data));
    } catch (error) {
        if (!slot.localWarned) {
            slot.localWarned = true;
            showLocalToast('本地存档不可用，关闭页面可能丢失进度。');
        }
    }
}

async function roguelikeCloudRequest(body) {
    const token = typeof getPlayerToken === 'function' ? getPlayerToken() : '';
    if (!token) return null;
    try {
        const response = await fetch('/api/roguelike_save.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, token }),
            signal: AbortSignal.timeout(3000)
        });
        return await response.json();
    } catch (error) {
        return null;
    }
}

function roguelikeQueueSync(slot) {
    if (!slot.userId || slot.paused) return;
    roguelikeSync = roguelikeSync.then(async () => {
        if (slot.paused || !slot.data.dirty || playerCurrentUser()?.id !== slot.userId) return;
        const { run, revision } = slot.data;
        const result = await roguelikeCloudRequest({ action: 'save', run, revision });
        if (result?.error === 'conflict') {
            slot.paused = true;
            showLocalToast('其他设备有更新。进度已保存在本机，下次进入试炼塔时可选择存档。');
        } else if (result?.ok && result.revision === revision + 1) {
            slot.data.revision = result.revision;
            slot.data.dirty = slot.data.run !== run;
            roguelikeWriteLocal(slot);
        } else if (!slot.warned) {
            slot.warned = true;
            showLocalToast('云存档暂不可用，进度已尝试保存到本机。');
        }
    });
}

// v18.08：云端旧档不可读时 slot.paused 会阻止后续保存；用户明确开新游戏时解除暂停，
// 并用记录的云端 revision 覆盖旧档，否则本地覆盖了、云端仍一直是旧坏档，下次进入继续弹 toast。
function roguelikePrepareNewRunCloud() {
    const slot = roguelikeSaveSlot;
    if (!slot) return;
    if (slot.overwriteCloud) {
        slot.paused = false;
        slot.overwriteCloud = false;
    }
    slot.data.dirty = !!slot.userId;
}

function roguelikeSave() {
    const slot = roguelikeSaveSlot;
    slot.data.run = structuredClone(roguelikeRun);
    slot.data.dirty = !!slot.userId;
    roguelikeWriteLocal(slot);
    roguelikeQueueSync(slot);
}

// v18.52：读档拆成三步，别再让「选择本机/云端存档」抢在入口前面：
//   ① roguelikeLoadSaveSlot() 只读合并本地/云端，不弹任何面板，冲突记在 slot.conflict；
//   ② roguelikeOpenSave() 先给「新游戏 / 继续游戏 / 退出试炼塔」入口；
//   ③ roguelikeResolveSaveChoice() 只在玩家点了「继续游戏」且确有冲突时才问本机/云端。
async function roguelikeLoadSaveSlot() {
    await roguelikeSync;
    const userId = typeof playerCurrentUser === 'function' ? playerCurrentUser()?.id || null : null;
    // 保留原存档键，以便识别实例级旧档（v1 不兼容，读档失败时不写入覆盖）。
    const slot = { userId, key: 'das_roguelike_v1_' + (userId || 'guest'),
        data: { run: null, revision: 0, dirty: false }, paused: false, conflict: null };
    let legacySave = false;
    try {
        const local = JSON.parse(localStorage.getItem(slot.key));
        legacySave = local?.run?.schemaVersion === 1;
        const run = roguelikeReadRun(local?.run);
        if (run && Number.isSafeInteger(local.revision) && local.revision >= 0) {
            slot.data = { run, revision: local.revision, dirty: local.dirty === true };
        }
    } catch (error) { /* 损坏的存档无法续档。 */ }
    const cloud = userId ? await roguelikeCloudRequest({ action: 'load' }) : null;
    const cloudRun = roguelikeReadRun(cloud?.run);
    if (cloud?.ok && Number.isSafeInteger(cloud.revision) && cloud.revision >= 0 && (cloud.run === null || cloudRun)) {
        if (slot.data.dirty && slot.data.revision !== cloud.revision) {
            // 待选档：这里不合并、不写本机、不推云端；等玩家点「继续游戏」时再问。
            slot.conflict = { cloudRun: cloudRun || null, revision: cloud.revision };
        } else {
            if (!slot.data.dirty) slot.data = { run: cloudRun, revision: cloud.revision, dirty: false };
            if (slot.data.run || !legacySave) roguelikeWriteLocal(slot);
            roguelikeQueueSync(slot);
        }
    } else if (cloud?.ok && Number.isSafeInteger(cloud.revision) && cloud.revision >= 0 && cloud.run?.schemaVersion === 1) {
        legacySave = true;
        slot.data.revision = cloud.revision;
        roguelikeQueueSync(slot);
    } else if (userId && cloud?.ok) {
        // 未识别的云端格式只能保留在服务器，避免被旧客户端覆盖。
        slot.paused = true;
        // 记住云端 revision：用户明确“新游戏”时允许用新档覆盖这份不可读旧档。
        if (Number.isSafeInteger(cloud.revision) && cloud.revision >= 0) {
            slot.data.revision = cloud.revision;
            slot.overwriteCloud = true;
        }
        // 本机已有可继续进度时不弹提示：下面会自动用它覆盖旧坏云档。
        if (!slot.data.run || ['won', 'lost'].includes(slot.data.run.status)) {
            showLocalToast('此版本无法读取云存档，本次进度将保存在本机。');
        }
    }
    roguelikeSaveSlot = slot;
    roguelikeRun = slot.data.run ? structuredClone(slot.data.run) : null;
    roguelikeGrantCompletedRunAchievements(roguelikeRun);
    const active = roguelikeRun && !['won', 'lost'].includes(roguelikeRun.status);
    // v18.08：旧坏云档 + 本地已有可继续进度 → 首次进入就用本地覆盖云端，避免 slot.paused 永久阻断同步。
    if (active && slot.overwriteCloud) {
        roguelikePrepareNewRunCloud();
        roguelikeSave();
    }
    return slot;
}

// v18.52：真正的存档选择——只有「继续游戏」才走到这里。
// 本机有未同步改动且 revision 与云端不一致时，才让玩家选一份（其余情况载入时已合并完）。
async function roguelikeResolveSaveChoice(slot) {
    if (!slot?.conflict) return 'ok';
    const conflict = slot.conflict;
    const localRun = slot.data.run || null;
    const localActive = !!localRun && !['won', 'lost'].includes(localRun.status);
    const cloudRun = conflict.cloudRun || null;
    const cloudActive = !!cloudRun && !['won', 'lost'].includes(cloudRun.status);
    const finishedLabel = run => run.status === 'won' ? '上次已登顶' : '上次已结束';
    const localLabel = localRun
        ? (localActive ? '保留本机 · 第 ' + localRun.floor + ' 层' : '保留本机 · ' + finishedLabel(localRun))
        : '保留本机空档';
    // 云端空档没有可继续的进度：不提供「使用云端空档」，避免误点一下就把本机进度清空。
    const choices = [{ value: 'local', label: localLabel }];
    if (cloudRun) {
        choices.push({
            value: 'cloud',
            label: cloudActive ? '使用云端 · 第 ' + cloudRun.floor + ' 层' : '使用云端 · ' + finishedLabel(cloudRun)
        });
    }
    choices.push({ value: 'exit', label: '返回模式选择' });
    const choice = await roguelikeChoicePanel(
        '选择试炼塔存档', '本机和云端各有进度，所选存档将用于继续试炼塔。',
        choices
    );
    if (choice === 'exit') return 'exit';
    slot.conflict = null;
    if (choice === 'cloud' && cloudRun) slot.data = { run: cloudRun, revision: conflict.revision, dirty: false };
    else slot.data.revision = conflict.revision;
    roguelikeWriteLocal(slot);
    roguelikeQueueSync(slot);
    roguelikeRun = slot.data.run ? structuredClone(slot.data.run) : null;
    roguelikeGrantCompletedRunAchievements(roguelikeRun);
    return 'ok';
}

async function roguelikeOpenSave() {
    const slot = await roguelikeLoadSaveSlot();
    const localRun = slot.data.run || null;
    const localActive = !!localRun && !['won', 'lost'].includes(localRun.status);
    const cloudRun = slot.conflict?.cloudRun || null;
    const cloudActive = !!cloudRun && !['won', 'lost'].includes(cloudRun.status);
    // v18.52：入口固定先问「新游戏 / 继续游戏 / 退出试炼塔」，不再抢在存档选择后面。
    const entry = await roguelikeChoicePanel('试炼塔', '选择如何开始。', [
        { value: 'new', label: '新游戏' },
        // 本机可续，或待选档里云端还有可续进度，才允许「继续游戏」。
        { value: 'resume', label: '继续游戏', disabled: !localActive && !cloudActive },
        { value: 'exit', label: '退出试炼塔' }
    ], 'entry');
    if (entry === 'resume') {
        // 点进「继续游戏」之后才谈存档：本机/云端都有进度时在这里二选一。
        if (await roguelikeResolveSaveChoice(slot) !== 'ok') return 'exit';
        return 'resume';
    }
    if (entry !== 'new') return 'exit';
    // 新游戏：本机或云端任一有未完成进度都要先确认覆盖。
    if (localActive || cloudActive) {
        const confirmMessage = localActive && cloudActive ? '新游戏会覆盖本机与云端的未完成进度。'
            : cloudActive ? '新游戏会覆盖云端的未完成进度。'
            : '新游戏会覆盖当前未完成的试炼塔进度。';
        const confirm = await roguelikeChoicePanel('覆盖当前进度？', confirmMessage, [
            { value: 'new', label: '确认开始新游戏' }, { value: 'back', label: '返回' }
        ]);
        if (confirm !== 'new') return 'exit';
    }
    const selection = await roguelikeStarterDeckPanel();
    if (selection === null) return 'exit';
    // 待选档没走「继续游戏」：新游戏直接以云端 revision 为基线覆盖保存，避免下次同步 409。
    // 放在卡组确认之后：中途取消（返回）不改内存里的 revision/冲突记录，下次进入仍会重新比对。
    if (slot.conflict) {
        slot.data.revision = slot.conflict.revision;
        slot.conflict = null;
    }
    const deckIndex = (selection && typeof selection === 'object') ? selection.index : selection;
    const starterSeed = (selection && typeof selection === 'object' && Number.isInteger(selection.seed)) ? selection.seed : undefined;
    roguelikeRun = roguelikeNewRun(starterSeed, deckIndex);
    roguelikePrepareNewRunCloud();
    roguelikeSave();
    return 'new-run-ready';
}

function roguelikeStarterDeckPanel() {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'preset-select-overlay';
        document.body.appendChild(overlay);
        gameState.isModalOpen = true;
        const finish = value => { overlay.remove(); gameState.isModalOpen = false; resolve(value); };

        // v17.49：先选卡组 → 再看详情 → 确认后才开局，避免「点一下就进第 1 层」
        const showList = () => {
            overlay.replaceChildren();
            const panel = document.createElement('div');
            panel.className = 'preset-select-panel';
            panel.innerHTML = '<h2>选择开局卡组</h2><p class="subtitle">选择一套 25 张卡组，先查看详情再确认进入</p>';
            ROGUELIKE_STARTER_ORDER.forEach(index => {
                const deck = ROGUELIKE_STARTER_DECKS[index];
                const isRandom = index === ROGUELIKE_RANDOM_STARTER_INDEX;
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'preset-item roguelike-starter-card';
                const difficultyClass = roguelikeDifficultyClass(deck.difficulty);
                const difficultyText = roguelikeDifficultyText(deck);
                const gradesHtml = isRandom
                    ? `<div class="preset-grade"><b>卡池：</b>每局从全部可用卡牌中随机抽取 11 种 · 25 张</div><div class="preset-grade"><b>构成：</b>随机 3 级 5 种 · 2 级 4 种 · 1 级 2 种</div>`
                    : `<div class="preset-grade"><b>3级：</b>${deck.g3.map(id => CARD_TEMPLATES[id].name).join('、')}</div><div class="preset-grade"><b>2级：</b>${deck.g2.map(id => CARD_TEMPLATES[id].name).join('、')}</div><div class="preset-grade"><b>1级：</b>${deck.g1.map(id => CARD_TEMPLATES[id].name).join('、')}</div>`;
                card.innerHTML = `<h3>${deck.name}</h3><div class="roguelike-difficulty-badge ${difficultyClass}">${difficultyText}</div><div class="preset-desc">${deck.description}</div>${gradesHtml}<div class="roguelike-starter-more">查看卡组详情 -></div>`;
                card.onclick = () => showDetail(index);
                panel.appendChild(card);
            });
            const back = document.createElement('button');
            back.type = 'button'; back.className = 'cancel-btn'; back.textContent = '返回'; back.onclick = () => finish(null);
            panel.appendChild(back);
            roguelikeAttachHelp(panel, 'starter');
            overlay.appendChild(panel);
        };

        const showDetail = index => {
            overlay.replaceChildren();
            const deck = ROGUELIKE_STARTER_DECKS[index];
            const isRandom = index === ROGUELIKE_RANDOM_STARTER_INDEX;
            const startSeed = isRandom
                ? (((Date.now() >>> 0) ^ (Math.floor(Math.random() * 4294967296) >>> 0)) >>> 0)
                : null;
            const preview = isRandom ? roguelikeBuildRandomStarter(startSeed) : deck;
            const groups = [['3 级', preview.g3, 3], ['2 级', preview.g2, 2], ['1 级', preview.g1, 1]];
            const totalTypes = preview.g3.length + preview.g2.length + preview.g1.length;
            const totals = groups.reduce((acc, [, ids, count]) => {
                for (const id of ids) {
                    const t = CARD_TEMPLATES[id];
                    acc.life += (t.life || 0) * count;
                    acc.dmg += (t.dmgValue || 0) * count;
                    acc.cards += count;
                }
                return acc;
            }, { life: 0, dmg: 0, cards: 0 });
            const panel = document.createElement('div');
            panel.className = 'preset-select-panel roguelike-deck-detail';
            const difficultyClass = roguelikeDifficultyClass(deck.difficulty);
            const difficultyText = roguelikeDifficultyText(deck);
            const detailNote = isRandom
                ? `<p class="subtitle roguelike-random-note">纯随机构筑 · 难度 <b>${difficultyText}</b>：下方即本次开局预览，返回重选会重新随机。</p>`
                : `<p class="subtitle">${deck.description}</p>`;
            panel.innerHTML = `<h2>${deck.name} · 卡组详情 <span class="roguelike-difficulty-badge ${difficultyClass}">${difficultyText}</span></h2>${detailNote}
                <div class="roguelike-deck-summary">${totals.cards} 张 · ${totalTypes} 种 · 总生命 ${totals.life} · 总攻击 ${totals.dmg}</div>
                <div class="roguelike-deck-list"></div>
                <div class="roguelike-deck-footer">
                    <button type="button" class="cancel-btn" data-act="back">返回重选</button>
                    <button type="button" class="custom-modal-btn confirm" data-act="confirm">确认进入第 1 层</button>
                </div>`;
            const list = panel.querySelector('.roguelike-deck-list');
            for (const [label, ids, count] of groups) {
                const head = document.createElement('div');
                head.className = 'roguelike-deck-group';
                head.textContent = `${label} · 每种 ${count} 张`;
                list.appendChild(head);
                for (const id of ids) {
                    const t = CARD_TEMPLATES[id];
                    const text = t.skillDesc || t.passive || t.desc || '';
                    const row = document.createElement('div');
                    row.className = 'roguelike-deck-row';
                    row.innerHTML = `<span class="rog-name">${t.name} ×${count}</span>`
                        + `<span class="rog-stat">${t.cost} 费 · 生命${t.life} · ${t.dmgType === '🔮' ? '法伤' : '物伤'}${t.dmgValue} · 射程${t.range}</span>`
                        + `<span class="rog-text">${text}</span>`;
                    list.appendChild(row);
                }
            }
            panel.querySelector('[data-act="back"]').onclick = () => showList();
            panel.querySelector('[data-act="confirm"]').onclick = () => finish({ index, seed: startSeed });
            roguelikeAttachHelp(panel, 'starter');
            overlay.appendChild(panel);
        };

        showList();
    });
}

function roguelikeNextSeed(seed) {
    return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

function roguelikeShuffle(items, seed) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        seed = roguelikeNextSeed(seed);
        const j = Math.floor(seed / 4294967296 * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

function roguelikeRoutes(floor) {
    // 旧版「一局三选一」路线已废弃（当前无调用方），保留函数名；elite 与实际敌人配置保持一致
    const elite = roguelikeFloorMarks({ floor }).elite;
    if (floor === 4) return [{ id: 'captain', elite }];
    if (floor === ROGUELIKE_FLOORS) return [{ id: 'warden', elite }];
    return [{ id: 'assault', elite }, { id: 'control', elite }, { id: 'defense', elite }];
}

// 每层对手固定，玩家不再选择（避免整轮抽到同一种敌人）
// 只保留路线 id（存档字段与洗牌种子用）；elite/boss 由 roguelikeFloorMarks 从敌人配置推导，
// 不再维护第二份精英标记（v17.36：第 7 层曾因此少给 1 个候选、少回 1 点血）。
const ROGUELIKE_FLOOR_ROUTES = [
    'assault', 'control', 'control', 'captain',
    'defense', 'defense', 'assault', 'warden',
    'assault', 'control', 'assault', 'captain',
    'defense', 'defense', 'assault', 'warden'
];
function roguelikeFloorRoute(run) {
    const preset = ROGUELIKE_FLOOR_ROUTES[run.floor - 1];
    // 超出表长度时（层数配置变更）按三种普通敌人循环
    const id = preset || ['assault', 'control', 'defense'][(run.floor - 1) % 3];
    return { id, elite: roguelikeFloorMarks(run).elite };
}

function roguelikeCardKind(cardId, serial) {
    const grade = CARD_TEMPLATES[cardId].grade;
    return { cardId, count: [1, 2, 3].includes(grade) ? grade : 1, enchant: null, serial };
}

function roguelikeNewRun(seed = Math.floor(Math.random() * 4294967296), starterIndex = 0) {
    const starterDeck = ROGUELIKE_STARTER_DECKS[starterIndex];
    const starter = starterIndex === ROGUELIKE_RANDOM_STARTER_INDEX
        ? (() => { const r = roguelikeBuildRandomStarter(seed); return [...r.g3, ...r.g2, ...r.g1]; })()
        : [...starterDeck.g3, ...starterDeck.g2, ...starterDeck.g1];
    return {
        schemaVersion: ROGUELIKE_SAVE_VERSION,
        runId: globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + seed.toString(36),
        seed,
        starter: starterIndex,
        wish: null,
        wishFloor: 0,
        pity: 0,
        status: 'route',
        floor: 1,
        revives: ROGUELIKE_REVIVES,
        hp: 10,
        coins: 0,
        stats: roguelikeRunStats(),
        settlement: roguelikeSettlement(),
        nextSerial: starter.length + 1,
        deck: starter.map((cardId, index) => roguelikeCardKind(cardId, index + 1)),
        warehouse: [],
        route: null,
        reward: null
    };
}

function roguelikeValidSave(run) {
    const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    if (!run || run.schemaVersion !== ROGUELIKE_SAVE_VERSION || typeof run.runId !== 'string' || !/^[\w-]{8,64}$/.test(run.runId)
        || !integer(run.seed, 0, 0xffffffff) || !integer(run.floor, 1, ROGUELIKE_FLOORS + 1)
        || (run.extra !== undefined && typeof run.extra !== 'boolean')
        || (run.floor === ROGUELIKE_FLOORS + 1 && run.extra !== true)
        || (run.floor <= ROGUELIKE_FLOORS && run.extra === true)
        || !integer(run.revives, 0, ROGUELIKE_REVIVES) || !integer(run.hp, 1, 10)
        || !integer(run.coins, 0, Number.MAX_SAFE_INTEGER)
        || !integer(run.starter, 0, ROGUELIKE_STARTER_DECKS.length - 1)
        || !integer(run.pity, 0, 9)
        || !integer(run.wishFloor, 0, ROGUELIKE_FLOORS)
        || (run.wish !== null && (!roguelikeValidWishCard(run.wish) || !integer(run.wishFloor, 1, run.floor)))
        || (run.wish === null && run.wishFloor !== 0)
        || !integer(run.nextSerial, 1, Number.MAX_SAFE_INTEGER)
        || !['route', 'battle', 'retry', 'reward', 'won', 'lost'].includes(run.status)
        || !Array.isArray(run.deck) || run.deck.length < 1
        || !Array.isArray(run.warehouse) || run.warehouse.length > ROGUELIKE_WAREHOUSE_LIMIT) return false;
    const progress = run.settlement;
    if (!run.stats || !['acquired', 'discarded', 'enchanted', 'refreshSpent'].every(key => integer(run.stats[key], 0, Number.MAX_SAFE_INTEGER))) return false;
    if (!progress || ![4, 5, 6, 7, 8, 9].includes(Object.keys(progress).length) || !Array.isArray(progress.offerRefreshes)
        || !progress.offerRefreshes.every(count => count === 0 || count === 1)
        || !integer(progress.spentCoins, 0, Number.MAX_SAFE_INTEGER)
        || !progress.enchantRefreshes || typeof progress.enchantRefreshes !== 'object' || Array.isArray(progress.enchantRefreshes)
        || !Object.entries(progress.enchantRefreshes).every(([serial, count]) => /^\d+$/.test(serial) && integer(count, 1, Number.MAX_SAFE_INTEGER))
        || !progress.enchantOffers || typeof progress.enchantOffers !== 'object' || Array.isArray(progress.enchantOffers)
        || !Object.entries(progress.enchantOffers).every(([serial, affixId]) => /^\d+$/.test(serial)
            && typeof affixId === 'string' && ROGUELIKE_AFFIXES.some(affix => affix.id === affixId))
        || (progress.enchantChoiceSerial !== null && progress.enchantChoiceSerial !== undefined
            && !integer(progress.enchantChoiceSerial, 1, Number.MAX_SAFE_INTEGER))
        || !integer(progress.discardCount ?? 0, 0, Number.MAX_SAFE_INTEGER)
        || typeof progress.gainUsed !== 'boolean'
        || (progress.choice !== undefined && progress.choice !== null
            && !['gain', 'discard', 'enchant', 'coins'].includes(progress.choice))
        || (progress.enchantOffer !== null && progress.enchantOffer !== undefined
            && (typeof progress.enchantOffer !== 'string' || !/^[\w-]{1,64}$/.test(progress.enchantOffer)))) return false;
    if (run.status !== 'reward' && (progress.offerRefreshes.length || progress.spentCoins
        || Object.keys(progress.enchantRefreshes).length || Object.keys(progress.enchantOffers).length || progress.enchantChoiceSerial
        || progress.choice || progress.discardCount)) return false;
    const serials = new Set();
    for (const kinds of [run.deck, run.warehouse]) {
        for (const kind of kinds) {
            if (!kind || Object.keys(kind).length !== 4
                || typeof kind.cardId !== 'string' || !Object.hasOwn(CARD_TEMPLATES, kind.cardId) || CARD_TEMPLATES[kind.cardId].token
                || !integer(kind.count, 1, 3)
                || !integer(kind.serial, 1, run.nextSerial - 1) || serials.has(kind.serial)
                || (kind.enchant !== null && (!kind.enchant || !['low', 'mid', 'high'].includes(kind.enchant.tier)
                    || typeof kind.enchant.affixId !== 'string' || !ROGUELIKE_AFFIXES.some(affix => affix.id === kind.enchant.affixId && affix.tier === kind.enchant.tier)))) return false;
            serials.add(kind.serial);
        }
    }
    if (run.status === 'route') return run.route === null && run.reward === null && run.floor !== ROGUELIKE_FLOORS + 1;
    const expectedRoute = roguelikeFloorRoute({ seed: run.seed, floor: run.floor });
    // elite 是从敌人配置推导的展示标记，不再作为存档有效性的硬条件（旧档里第 7 层可能是 false）
    if (!run.route || run.route.id !== expectedRoute.id || typeof run.route.elite !== 'boolean') return false;
    if (run.status !== 'reward') return run.reward === null
        && (run.status !== 'won' || run.floor === ROGUELIKE_FLOORS
            || (run.extra === true && run.floor === ROGUELIKE_FLOORS + 1))
        && (run.status !== 'retry' || run.revives < ROGUELIKE_REVIVES)
        && (run.status !== 'lost' || run.revives === 0);
    if (run.floor === ROGUELIKE_FLOORS || run.floor === ROGUELIKE_FLOORS + 1) return false;
    const marks = roguelikeFloorMarks(run);
    const offerCount = marks.elite || marks.boss ? 4 : 3;
    if (!run.reward || !integer(run.reward.hp, 1, 10) || !Array.isArray(run.reward.offers)
        || run.reward.offers.length !== offerCount || progress.offerRefreshes.length !== offerCount
        || new Set(run.reward.offers).size !== offerCount) return false;
    return run.reward.offers.every(id => typeof id === 'string' && Object.hasOwn(CARD_TEMPLATES, id) && !CARD_TEMPLATES[id].token
        && !ROGUELIKE_FUNCTION_CARDS.has(id));
}

function expandDeck(kinds) {
    const instances = [];
    for (const { cardId, count, enchant, serial } of kinds) {
        const template = CARD_TEMPLATES[cardId];
        const affix = enchant && ROGUELIKE_AFFIXES.find(entry => entry.id === enchant.affixId);
        const effect = affix?.effect || {};
        for (let copy = 0; copy < count; copy++) {
            instances.push({
                ...template,
                instanceId: instances.length + 1,
                roguelikeSerial: serial,
                roguelikeAffixId: affix?.id || null,
                roguelikeFreeMove: !!effect.freeMove,
                roguelikeCastlePlacement: !!effect.castlePlacement,
                life: Math.ceil((template.life + (effect.life || 0)) * (effect.lifeMultiplier || 1)),
                cost: Math.max(0, template.cost + (effect.cost || 0)),
                dmgValue: Math.ceil((template.dmgValue + (effect.attack || 0)) * (effect.attackMultiplier || 1)),
                extraAttacks: Math.max(0, Math.ceil((1 + (template.extraAttacks || 0) + (effect.attacks || 0)) * (effect.attacksMultiplier || 1)) - 1),
                speed: template.speed + (effect.speed || 0)
            });
        }
    }
    return instances;
}

// v17.88：复活/重建单位时把「种」上的附魔派生字段补回。
// life/dmg 由各复活路径单独处理；这里补攻击次数、速度、自由移动/城下放置等。
function roguelikeApplyAffixToUnit(unit, poolCard) {
    if (!unit || !poolCard || gameState.mode !== 'roguelike') return unit;
    if (Number.isInteger(poolCard.extraAttacks)) unit.extraAttacks = poolCard.extraAttacks;
    if (Number.isFinite(poolCard.speed)) {
        unit.speed = poolCard.speed;
        // 蟑螂/猫等复活时 movesLeftThisTurn 可能是 0（本回合不能再动），只在本来可动时按新速度修正
        if (Number.isFinite(unit.movesLeftThisTurn) && unit.movesLeftThisTurn > 0) {
            unit.movesLeftThisTurn = Math.round(poolCard.speed * 100) / 100;
        }
    }
    unit.roguelikeFreeMove = !!poolCard.roguelikeFreeMove;
    unit.roguelikeCastlePlacement = !!poolCard.roguelikeCastlePlacement;
    unit.roguelikeSerial = poolCard.roguelikeSerial ?? unit.roguelikeSerial;
    unit.roguelikeAffixId = poolCard.roguelikeAffixId ?? unit.roguelikeAffixId;
    return unit;
}

// 把种的附魔叠加到卡牌模板上（与 expandDeck 同一套规则），供背包/详情显示"生效后"的数值
function roguelikeAffixedCard(template, enchant) {
    const affix = enchant && ROGUELIKE_AFFIXES.find(entry => entry.id === enchant.affixId);
    const effect = affix?.effect || {};
    return {
        ...template,
        cost: Math.max(0, template.cost + (effect.cost || 0)),
        life: Math.ceil((template.life + (effect.life || 0)) * (effect.lifeMultiplier || 1)),
        dmgValue: Math.ceil((template.dmgValue + (effect.attack || 0)) * (effect.attackMultiplier || 1)),
        extraAttacks: Math.max(0, Math.ceil((1 + (template.extraAttacks || 0) + (effect.attacks || 0)) * (effect.attacksMultiplier || 1)) - 1),
        speed: template.speed + (effect.speed || 0),
        roguelikeFreeMove: !!effect.freeMove,
        roguelikeCastlePlacement: !!effect.castlePlacement
    };
}

function roguelikeBattleSetup(run) {
    const enemy = roguelikeEnemyFor(run);
    const extra = run.floor === ROGUELIKE_EXTRA_FLOOR;
    const seed = (run.seed ^ Math.imul(run.floor, 2654435761) ^ enemy.title.charCodeAt(0)) >>> 0;
    const playerCards = expandDeck(run.deck);
    const prepare = (cards, shuffleSeed) => {
        const ordered = roguelikeShuffle(cards, shuffleSeed);
        return { hand: ordered.splice(0, 3), prepool: ordered.splice(0, 3), deck: ordered };
    };
    // v18.83：Extra 层敌方使用玩家当前卡组拷贝，但去掉全部附魔
    const enemyCards = extra
        ? expandDeck(run.deck.map(kind => ({ cardId: kind.cardId, count: kind.count, enchant: null, serial: kind.serial })))
        : roguelikeEnemyCards(enemy);
    return {
        mode: 'roguelike',
        shuffleSeed: roguelikeDerivedSeed(run, 'battle-shuffle:' + run.route.id),
        preparedDecks: [prepare(playerCards, seed), prepare(enemyCards, seed ^ 0xa5a5a5a5)],
        playerHp: run.hp,
        enemyHp: extra ? ROGUELIKE_EXTRA_HP : roguelikeEnemyHp(run.floor),
        enemyMana: extra ? ROGUELIKE_EXTRA_MANA : roguelikeEnemyMana(run.floor, run.starter)
    };
}

function roguelikeDeckSize(deck) {
    return deck.reduce((total, kind) => total + kind.count, 0);
}

    // 金币余额条（v17.45）：数字放大 + 获得/失去时显示 +/- 并闪一下，方便在结算里规划花费。
    // 金币余额条（v17.46）：只显示当前余额，数值即时刷新；增减信息交给 toast 统一播报。
    function roguelikeCoinChip(run) {
        return `<span class="rg-coin-chip">💰<b>${run.coins}</b></span>`;
    }
    // 金币变动文案：消耗 5 金币，共余 20 金币 / 获得 8 金币，共余 28 金币
    function roguelikeGoldText(delta, coins) {
        if (delta > 0) return `获得 ${delta} 金币，共余 ${coins} 金币`;
        if (delta < 0) return `消耗 ${-delta} 金币，共余 ${coins} 金币`;
        return `共余 ${coins} 金币`;
    }


function roguelikeStoreKind(run, serial) {
    const index = run.deck.findIndex(kind => kind.serial === serial);
    if (index < 0) return { ok: false, reason: 'unavailable' };
    // 背包至少保留一个卡种：否则下一层会以 0 张牌开战（v17.36 修复必败局漏洞）
    if (run.deck.length <= 1) return { ok: false, reason: 'last-kind' };
    if (run.warehouse.length >= ROGUELIKE_WAREHOUSE_LIMIT) return { ok: false, reason: 'full' };
    // v17.44：存仓后背包不得低于 25 张
    if (roguelikeDeckSize(run.deck) - run.deck[index].count < ROGUELIKE_MIN_DECK_CARDS) return { ok: false, reason: 'min-cards' };
    if (!roguelikeCanSpend(run, ROGUELIKE_WAREHOUSE_STORE_COST)) return { ok: false, reason: 'insufficient' };
    const [kind] = run.deck.splice(index, 1);
    run.warehouse.push(kind);
    run.coins -= ROGUELIKE_WAREHOUSE_STORE_COST;
    return { ok: true, kind, cost: ROGUELIKE_WAREHOUSE_STORE_COST };
}

function roguelikeRetrieveKind(run, serial) {
    const index = run.warehouse.findIndex(kind => kind.serial === serial);
    if (index < 0) return { ok: false, reason: 'unavailable' };
    if (!roguelikeCanSpend(run, ROGUELIKE_WAREHOUSE_RETRIEVE_COST)) return { ok: false, reason: 'insufficient' };
    const [kind] = run.warehouse.splice(index, 1);
    run.deck.push(kind);
    run.coins -= ROGUELIKE_WAREHOUSE_RETRIEVE_COST;
    return { ok: true, kind, cost: ROGUELIKE_WAREHOUSE_RETRIEVE_COST };
}

function roguelikeDiscardCost(run) {
    return run.settlement.discardCount === 0 ? 0 : run.settlement.discardCount + 1;
}

function roguelikeDiscardKind(run, serial) {
    const index = run.deck.findIndex(kind => kind.serial === serial);
    const cost = roguelikeDiscardCost(run);
    if (index < 0 || run.deck.length <= 1 || run.settlement.discardCount === Number.MAX_SAFE_INTEGER) {
        return { ok: false, reason: 'unavailable', cost };
    }
    // v17.44：丢弃后背包不得低于 25 张（丢弃会删掉该种全部张数）
    if (roguelikeDeckSize(run.deck) - run.deck[index].count < ROGUELIKE_MIN_DECK_CARDS) {
        return { ok: false, reason: 'min-cards', cost };
    }
    if (cost > 0 && !roguelikeCanSpend(run, cost)) return { ok: false, reason: 'insufficient', cost };

    const [kind] = run.deck.splice(index, 1);
    run.settlement.discardCount++;
    run.stats = roguelikeRunStats(run.stats);
    run.stats.discarded++;
    if (cost > 0) {
        run.coins -= cost;
        run.settlement.spentCoins += cost;
    }
    return { ok: true, kind, cost };
}

function roguelikeRewardCandidates(excluded = []) {
    return CARD_LIBRARY.filter(card => !card.token && !ROGUELIKE_FUNCTION_CARDS.has(card.id)
        && !excluded.includes(card.id));
}

// 候选权重：稀有度基础权重 × 本系亲和 × 许愿加成
function roguelikeCardWeight(card, run) {
    let weight = Math.max(1, card.grade);
    if (run && roguelikeDeckAffinity(run).has(card.id)) weight *= 2.5;
    if (run && run.wish === card.id) weight *= 6;
    return weight;
}

function roguelikeWeightedCard(seed, excluded = [], run = null) {
    const cards = roguelikeRewardCandidates(excluded);
    const totalWeight = cards.reduce((total, card) => total + roguelikeCardWeight(card, run), 0);
    if (!totalWeight) return null;
    let value = (seed >>> 0) % totalWeight;
    for (const card of cards) {
        value -= roguelikeCardWeight(card, run);
        if (value < 0) return card;
    }
    return cards.at(-1) || null;
}

// 保底兜底：从本系卡里按种子确定性地挑一张（不重复、可获取）
function roguelikeAffinityPick(run, excluded = []) {
    const affinity = roguelikeDeckAffinity(run);
    const cards = roguelikeRewardCandidates(excluded).filter(card => affinity.has(card.id));
    if (!cards.length) return null;
    const seed = roguelikeDerivedSeed(run, 'pity:' + run.floor);
    return cards[seed % cards.length];
}

// 通关金币（不含四选一的「额外金币」）：v17.40 由 10~20 下调，v17.43 回调到 8~14
function roguelikeClearCoins(run) {
    return 8 + roguelikeDerivedSeed(run, 'settlement-coins:' + run.floor) % 7;
}

function roguelikeReward(run, hp) {
    const marks = roguelikeFloorMarks(run);
    const count = marks.elite || marks.boss ? 4 : 3;
    const affinity = roguelikeDeckAffinity(run);
    const offers = [];
    // 本系保底：连续 2 层候选里没有本系卡 → 本层第一张强制本系
    if ((run.pity || 0) >= 2) {
        const forced = roguelikeAffinityPick(run, offers);
        if (forced) offers.push(forced.id);
    }
    // 许愿保底：许愿后第 3 层（floor - wishFloor >= 2）起，许愿卡必进候选
    if (run.wish && run.wishFloor >= 1 && run.floor - run.wishFloor >= 2 && !offers.includes(run.wish)) {
        offers.push(run.wish);
    }
    let seed = run.seed ^ Math.imul(run.floor, 1597334677);
    while (offers.length < count) {
        const card = roguelikeWeightedCard(seed, offers, run);
        if (!card) break;
        offers.push(card.id);
        seed = roguelikeNextSeed(seed);
    }
    // 保底计数：本层候选里出现本系卡就清零，否则 +1（下一层触发强制）
    const hasAffinity = offers.some(id => affinity.has(id));
    run.pity = hasAffinity ? 0 : Math.min(9, (run.pity || 0) + 1);
    return {
        hp: Math.min(10, Math.max(1, hp)),
        offers
    };
}

function roguelikeCanSpend(run, cost) {
    return Number.isSafeInteger(cost) && cost > 0 && cost <= run.coins
        && Number.isSafeInteger(run.settlement.spentCoins + cost);
}

function roguelikeSpend(run, cost) {
    run.coins -= cost;
    run.settlement.spentCoins += cost;
    roguelikeSave();
}

function roguelikeRefreshOffer(index, cost) {
    const run = roguelikeRun;
    if (run?.status !== 'reward' || !Number.isInteger(index) || run.settlement.offerRefreshes[index] !== 0
        || !roguelikeCanSpend(run, cost)) return false;
    const seed = roguelikeDerivedSeed(run, 'offer-refresh:' + index);
    const candidate = roguelikeWeightedCard(seed, run.reward.offers, run);
    if (!candidate) return false;
    run.reward.offers[index] = candidate.id;
    run.settlement.offerRefreshes[index]++;
    run.stats = roguelikeRunStats(run.stats);
    run.stats.refreshSpent += cost;
    roguelikeSpend(run, cost);
    return true;
}

function roguelikeEnchantRefreshCount(run, serial) {
    return run.settlement.enchantRefreshes[serial] || 0;
}

function roguelikeEnchantRefreshCost(run, serial) {
    return Math.min(10, 5 + roguelikeEnchantRefreshCount(run, serial));
}

function roguelikeDrawEnchant(seed, cardId) {
    seed = roguelikeNextSeed(seed);
    const tierRoll = seed / 4294967296;
    const tier = tierRoll < ROGUELIKE_AFFIX_TIER_RATES.low ? 'low'
        : tierRoll < ROGUELIKE_AFFIX_TIER_RATES.low + ROGUELIKE_AFFIX_TIER_RATES.mid ? 'mid' : 'high';
    const template = CARD_TEMPLATES[cardId];
    // 模板基础伤害为 0 的单位（守卫/鼓手/显眼包/爱妃等）没有普攻能力，且射程为 0：
    // 固定攻击 +1 也打不出去，攻击次数/攻击倍率同样恒为 0 收益。全部攻击类词条排除。
    const cannotDealDamage = (template.dmgValue || 0) <= 0;
    const candidates = ROGUELIKE_AFFIXES.filter(affix => affix.tier === tier
        && !(cannotDealDamage && ['attack-1', 'attacks-1', 'attacks-2', 'attack-1.5'].includes(affix.id)));
    const totalWeight = candidates.reduce((total, affix) => total + affix.weight, 0);
    seed = roguelikeNextSeed(seed);
    let selection = seed / 4294967296 * totalWeight;
    const chosen = candidates.find(affix => (selection -= affix.weight) < 0) || candidates.at(-1);
    return { tier: chosen.tier, affixId: chosen.id };
}

function roguelikeRefreshEnchant(serial) {
    const run = roguelikeRun;
    const kind = run?.deck.find(entry => entry.serial === serial);
    const count = run && roguelikeEnchantRefreshCount(run, serial);
    const cost = run && roguelikeEnchantRefreshCost(run, serial);
    if (run?.status !== 'reward' || !kind || kind.enchant !== null || !roguelikeCanSpend(run, cost)
        || count === Number.MAX_SAFE_INTEGER) return null;
    const seed = roguelikeDerivedSeed(run, 'enchant:' + serial + ':' + count);
    const offer = roguelikeDrawEnchant(seed, kind.cardId);
    run.settlement.enchantOffers[serial] = offer.affixId;
    run.settlement.enchantRefreshes[serial] = count + 1;
    run.stats = roguelikeRunStats(run.stats);
    run.stats.refreshSpent += cost;
    roguelikeSpend(run, cost);
    return offer;
}

function roguelikeApplyEnchant(run, serial) {
    const kind = run.deck.find(entry => entry.serial === serial);
    const affixId = run.settlement.enchantOffers[serial];
    const affix = ROGUELIKE_AFFIXES.find(entry => entry.id === affixId);
    if (!kind || kind.enchant !== null || !affix) return false;
    kind.enchant = { tier: affix.tier, affixId: affix.id };
    run.stats = roguelikeRunStats(run.stats);
    run.stats.enchanted++;
    run.settlement.enchantChoiceSerial = serial;
    return true;
}

// v17.88：结算「继续」的唯一状态推进实现（面板与断言共用）。
// 注意：通关回血在 roguelikeFinishBattle 已按 +2 结算，这里不能再加旧版 +4/+5/+7。
function roguelikeAdvanceFloor(run) {
    if (!run || run.status !== 'reward' || run.floor >= ROGUELIKE_FLOORS) return false;
    run.reward = null;
    run.route = null;
    run.floor++;
    run.status = 'route';
    run.settlement = roguelikeSettlement();
    return true;
}

function roguelikeChoicePanel(title, message, choices, helpTopic) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'mode-select-overlay';
        const panel = document.createElement('div');
        // v17.54：纯选项/确认类面板收窄，避免只有几个按钮却铺满整屏
        panel.className = 'mode-select-panel wide roguelike-panel roguelike-dialog';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-label', title);
        const heading = document.createElement('h2');
        heading.textContent = title;
        const description = document.createElement('p');
        description.textContent = message;
        const list = document.createElement('div');
        list.className = 'roguelike-choice-list';
        const close = value => {
            if (!overlay.isConnected) return;
            overlay.remove();
            gameState.isModalOpen = false;   // v17.88：面板关闭即释放弹窗锁
            resolve(value);
        };
        for (const choice of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'mode-btn ai';
            button.textContent = choice.label;
            button.disabled = !!choice.disabled;
            button.onclick = () => close(choice.value);
            if (choice.card) bindCardDetailInspect(button, choice.card);
            list.appendChild(button);
        }
        panel.append(heading, description, list);
        if (helpTopic) roguelikeAttachHelp(panel, helpTopic);
        overlay.appendChild(panel);
        gameState.isModalOpen = true;
        document.body.appendChild(overlay);
        panel.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                const cancel = choices.find(choice => choice.value === 'back' || choice.value === 'exit');
                if (cancel) {
                    event.preventDefault();
                    close(cancel.value);
                }
                return;
            }
            if (event.key !== 'Tab') return;
            const buttons = [...list.querySelectorAll('button:not(:disabled)')];
            const boundary = event.shiftKey ? buttons[0] : buttons.at(-1);
            if (document.activeElement !== boundary) return;
            event.preventDefault();
            (event.shiftKey ? buttons.at(-1) : buttons[0]).focus();
        });
        list.querySelector('button:not(:disabled)')?.focus();
    });
}

function roguelikeProgress() {
    if (!roguelikeRun?.route || gameState.mode !== 'roguelike') return '';
    const run = roguelikeRun;
    const floorLabel = run.floor === ROGUELIKE_EXTRA_FLOOR ? 'Extra 层' : '第 ' + run.floor + '/' + ROGUELIKE_FLOORS + ' 层';
    return floorLabel + ' · ' + roguelikeEnemyFor(run).title
        + ' · 复活 ' + run.revives + ' 次 · 限时 ' + ROGUELIKE_ROUND_LIMIT + ' 大回合'
        + ' · 狂暴 ' + (gameState.roguelikeEnrageLayers || 0) + ' 层';
}

async function startRoguelikeRun() {
    gameState.isModalOpen = true;
    const value = await roguelikeOpenSave();
    if (value === 'exit') return false;
    if (value === 'resume') {
        if (roguelikeRun?.status === 'battle') roguelikeAbandonBattle();
        return roguelikeContinue();
    }
    if (value === 'new-run-ready') return roguelikeContinue();
    if (value === 'new') {
        if (roguelikeRun && !['won', 'lost'].includes(roguelikeRun.status)) {
            const confirm = await roguelikeChoicePanel('放弃当前进度？', '开始新的一趟将替换当前存档。', [
                { value: 'new', label: '确认开始新的一趟' },
                { value: 'back', label: '继续当前进度' }
            ]);
            if (confirm === 'back') {
                roguelikeAbandonBattle();
                return roguelikeContinue();
            }
        }
        roguelikeRun = roguelikeNewRun();
        roguelikePrepareNewRunCloud();
        roguelikeSave();
    } else {
        roguelikeAbandonBattle();
    }
    return roguelikeContinue();
}

async function roguelikeContinue() {
    const run = roguelikeRun;
    while (run) {
        if (run.status === 'route') {
            const route = roguelikeFloorRoute(run);
            const enemy = roguelikeEnemyFor(run);
            const action = await roguelikeChoicePanel(
                '第 ' + run.floor + ' / ' + ROGUELIKE_FLOORS + ' 层',
                '对手：' + (roguelikeFloorMarks(run).boss ? '首领 · ' : route.elite ? '精英 · ' : '') + enemy.title + ' · ' + enemy.description
                    + ' ｜ 城池生命 ' + run.hp + '/10 · 复活 ' + run.revives + ' 次 · 卡组 ' + roguelikeDeckSize(run.deck) + ' 张',
                [{ value: 'start', label: '开始战斗' }, { value: 'exit', label: '存档并返回模式选择' }]
            );
            if (action === 'exit') break;
            run.route = route;
            run.status = 'battle';
            roguelikeSave();
        } else if (run.status === 'retry') {
            const action = await roguelikeChoicePanel('本层失利', '已消耗一次复活。可重试本层或结束本次试炼。', [
                { label: '重试本层', value: 'retry' }, { label: '结算', value: 'settle' }
            ], 'final');
            if (action === 'settle') {
                run.status = 'lost';
                roguelikeSave();
                continue;
            }
            if (action !== 'retry') break;
            run.status = 'battle';
            roguelikeSave();
        } else if (run.status === 'reward') {
            const claimed = await roguelikeChooseReward(run);
            if (!claimed) break;
            continue;
        } else if (run.status === 'won' || run.status === 'lost') {
            const action = await roguelikeFinalSettlementPanel(run);
            if (action === 'extra') {
                await roguelikeStartExtra(run);
                return true;
            }
            break;
        }

        if (run.status === 'battle') {
            const enemy = roguelikeEnemyFor(run);
            aiSide = 1;
            const marks = roguelikeFloorMarks(run);
            aiDifficulty = enemy.difficulty || (marks.elite || marks.boss ? 'hard' : 'normal');
            customDecks = null;
            const equipment = EQUIPMENT_LIBRARY.map(item => item.id);
            await resetGame(null, null, equipment, equipment, roguelikeBattleSetup(run));
            addLog('🗺️ ' + roguelikeProgress());
            return true;
        }
    }
    return false;
}

async function roguelikeStartExtra(run) {
    run.floor = ROGUELIKE_EXTRA_FLOOR;
    run.extra = true;
    // v19.6 「TA是我吗？」：进入 extra 层
    if (typeof experienceEvaluateAchievements === 'function') { try { experienceEvaluateAchievements({ type: 'extraEnter' }); } catch (e) {} }
    run.status = 'battle';
    run.reward = null;
    run.settlement = roguelikeSettlement();
    run.route = roguelikeFloorRoute(run);
    roguelikeSave();
    aiSide = 1;
    aiDifficulty = 'expert';
    customDecks = null;
    const equipment = EQUIPMENT_LIBRARY.map(item => item.id);
    await resetGame(null, null, equipment, equipment, roguelikeBattleSetup(run));
    addLog('🌒 Extra 层 · 残影');
    return true;
}

async function roguelikeChooseReward(run) {
    return roguelikeSettlementPanel(run);
}

function roguelikeFinalSettlementPanel(run) {
    const summary = roguelikeFinalSummary(run);
    const isExtra = run.extra === true || run.floor === ROGUELIKE_EXTRA_FLOOR;
    const canExtra = run.status === 'won' && !isExtra && run.floor === ROGUELIKE_FLOORS
        && run.starter === ROGUELIKE_RANDOM_STARTER_INDEX;
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'mode-select-overlay';
        const panel = document.createElement('div');
        panel.className = 'mode-select-panel wide roguelike-panel roguelike-sheet';
        const title = document.createElement('h2');
        title.textContent = isExtra
            ? (run.status === 'won' ? '残影已破' : '残影未破')
            : (run.status === 'won' ? '登顶成功' : '试炼塔结束');
        const deck = document.createElement('div');
        deck.className = 'roguelike-final-deck';
        if (!summary.deck.length) {
            deck.textContent = '无卡组';
        } else {
            for (const grade of [3, 2, 1]) {
                const items = summary.deck.filter(item => item.grade === grade);
                if (!items.length) continue;
                const group = document.createElement('section');
                group.className = 'final-deck-group';
                const head = document.createElement('div');
                head.className = 'final-deck-head';
                head.textContent = `${grade} 级 · ${items.reduce((sum, item) => sum + item.count, 0)} 张 / ${items.length} 种`;
                const grid = document.createElement('div');
                grid.className = 'final-deck-grid';
                for (const item of items) {
                    const chip = document.createElement('span');
                    chip.className = 'final-deck-chip';
                    chip.title = item.tier ? `${item.tierName} · ${item.enchant}` : '未附魔';
                    chip.innerHTML = `<b>${item.name}</b><em>×${item.count}</em>`
                        + (item.tier ? `<i class="final-deck-enchant tier-${item.tier}">${item.tierName}</i>` : '');
                    grid.appendChild(chip);
                }
                group.append(head, grid);
                deck.appendChild(group);
            }
        }
        const stats = document.createElement('div');
        stats.className = 'roguelike-final-stats';
        // v19.2：个人纪录对照（最快单层通关，纯本机 localStorage）
        let bestFloorText = '';
        try {
            if (typeof loadPersonalBest === 'function') {
                const best = loadPersonalBest();
                if (best && best.fastestFloorMs > 0 && typeof formatDuration === 'function') {
                    bestFloorText = `<span>最快通层 <b>${formatDuration(best.fastestFloorMs)}</b></span>`;
                }
            }
        } catch (e) { /* 展示层容错 */ }
        stats.innerHTML = `<span>到达 <b>${isExtra ? 'Extra 层' : '第 ' + summary.floor + ' 层'}</b></span>`
            + `<span>卡组 <b>${summary.deckSize}</b> 张</span>`
            + `<span>剩余金币 <b>${summary.coins}</b></span>`
            + `<span>获取 <b>${summary.stats.acquired}</b> 次</span>`
            + `<span>丢弃 <b>${summary.stats.discarded}</b> 次</span>`
            + `<span>附魔 <b>${summary.stats.enchanted}</b> 次</span>`
            + `<span>刷新花费 <b>${summary.stats.refreshSpent}</b> 金币</span>`
            + bestFloorText;
        const actions = document.createElement('div');
        actions.className = 'roguelike-final-actions';
        if (canExtra) {
            const extra = document.createElement('button');
            extra.type = 'button';
            extra.className = 'custom-modal-btn extra';
            extra.textContent = '进入 Extra 层';
            extra.onclick = () => {
                overlay.remove();
                gameState.isModalOpen = false;
                resolve('extra');
            };
            actions.appendChild(extra);
        }
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'custom-modal-btn confirm';
        back.textContent = '返回模式选择';
        back.onclick = () => {
            // v17.58：这里只关闭面板。回到模式选择由调用方统一处理：
            // roguelikeContinue() 返回 false → roguelikeFinishBattle / startRoguelikeRun 外层只会调用一次 startGame。
            // 原先这里额外 setTimeout(startGame) 会与调用方叠出两个模式选择页。
            overlay.remove();
            // v17.88：终局面板关闭即释放弹窗锁，避免调用方漏掉 startGame 时整页卡在 isModalOpen
            gameState.isModalOpen = false;
            resolve('back');
        };
        actions.appendChild(back);
        if (canExtra) {
            const hint = document.createElement('div');
            hint.className = 'roguelike-extra-hint';
            hint.textContent = 'Extra：残影本体 40 血 · 初始 9 费 · 敌方使用你的无附魔卡组';
            panel.append(title, stats, deck, hint, actions);
        } else {
            panel.append(title, stats, deck, actions);
        }
        roguelikeAttachHelp(panel, 'final');
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        gameState.isModalOpen = true;
    });
}

// 所有试炼塔浮窗共用同一个 overlay：切换页面只替换 panel 内容，不销毁重建 → 完全不闪
// ===== v17.80：试炼塔机制说明（各专属面板右上角「？」，内容为当前实装规则）=====
const ROGUELIKE_HELP = {
    entry: {
        title: '试炼塔 · 总览',
        html: `<h3>进入方式</h3><p>点「试炼塔」先选 <b>新游戏 / 继续游戏 / 退出试炼塔</b>：新游戏选开局卡组从第 1 层开始；继续游戏读取上次进度；退出直接回模式选择。</p>
<p><b>继续游戏</b>时如果本机和云端都有进度，会再让你选一份存档（本机或云端）；只有一边有进度就直接续上。</p>
<h3>目标</h3><p>爬 16 层塔，每层一场战斗；攻破敌城即过关，第 16 层登顶。</p>
<h3>Extra 层</h3><p>仅混沌型（狂乱 · Lunatic）16 层登顶后可进入：敌方「残影」本体 <b>40 血</b>、初始 <b>9 费</b>，使用你当前卡组的<b>无附魔拷贝</b>；右上角显示「残影」，右侧难度竖标显示金色「EXTRA」。</p>
<h3>失败条件</h3><ul><li>本方城池生命归零；</li><li>单层 <b>30 大回合</b>内未攻破敌城（战报提示「试炼塔限时结束」）。</li></ul>
<h3>复活</h3><p>每趟 <b>1 次</b>：战败或中途退出消耗；没有复活时失败/退出直接进入终局。</p>
<h3>难度阶梯</h3><ul><li>敌方本体生命 = 层数 × 2 + 5，最高 <b>35</b>：第 1~15 层依次 <b>7 / 9 / 11 / 13 / 15 / 17 / 19 / 21 / 23 / 25 / 27 / 29 / 31 / 33 / 35</b>，第 16 层锁 35。</li>
<li>敌方初始费用：第 1~3 层 3 费、4~6 层 4 费、7~9 层 <b>5 费</b>、10~12 层 <b>6 费</b>、13~15 层 <b>7 费</b>、16 层 <b>8 费</b>；混沌型（狂乱难度 · Lunatic）在此基础上每层再 +1。</li>
<li>敌方卡组逐层变强，AI 难度递增（普通 → 困难 → 专家）。</li>
<li>第 18 大回合预警，<b>第 20 大回合起每 2 个大回合敌方全体攻击 +1</b>（狂暴，可叠加、无上限）。</li></ul>
<h3>流程</h3><p>选开局卡组 → 第 1 层战斗 → 层间结算（四选一 + 休整）→ 下一层 …… → 第 16 层。</p>`
    },
    starter: {
        title: '开局卡组',
        html: `<h3>四套卡组</h3><p>进攻型（简单难度 · Easy）/ 控制型（普通难度 · Normal）/ 防守型（困难难度 · Hard）/ 混沌型（狂乱难度 · Lunatic），每套都是 <b>25 张 · 11 种</b>：</p><ul>
<li>3 级 5 种 × 3 张</li><li>2 级 4 种 × 2 张</li><li>1 级 2 种 × 1 张</li>
<li>混沌型：11 种由全卡池按种子随机抽取，且敌方每层初始费 +1。</li></ul>
<h3>卡组详情里的数字</h3><p>「总生命 / 总攻击」= 卡面生命/伤害 × 张数求和；攻击次数、AOE、技能等隐藏加成<b>不计入</b>，所以和实际强度不完全等价。</p>
<h3>出发之后</h3><p>确认后直接进第 1 层；开场手牌、牌堆与候选都按种子生成，同一趟重试牌序一致。</p>`
    },
    settlement: {
        title: '层间结算',
        html: `<h3>通关奖励（每攻破一层固定发放）</h3><ul>
<li>回本体 <b>2 点</b>城池生命（不超过上限 10）。</li>
<li><b>+8~14 金币</b>（按本趟种子确定，进入结算界面时已经入账）。</li>
<li>第 16 层登顶：回本体 <b>7 点</b>，随后直接进终局，不再发金币。</li></ul>
<h3>四选一（每层各一次）</h3><ul>
<li><b>获取</b>：抽候选卡加进背包（普通层 3 选 1，精英/首领层 4 选 1）。</li>
<li><b>丢弃</b>：删掉一个卡种的全部张数，首次免费、之后 2/3/4… 金币。</li>
<li><b>附魔</b>：给背包里一个卡种附魔，每种一次。</li>
<li><b>额外金币</b>：直接获得 8~12 金币。</li></ul>
<p>获取 / 丢弃 / 附魔 <b>互不冲突</b>（各可做一次，丢弃可连续），但它们与「额外金币」<b>互斥</b>：做过任一项就不能再选金币，选了金币也不能再做前三项。至少完成一项（或选金币）才能「继续」。</p>
<h3>休整（不属于四选一，随时可做）</h3><ul>
<li><b>4 金币</b>：恢复 1 点城池生命（不限次数，上限 10）。</li>
<li>存入：${ROGUELIKE_WAREHOUSE_STORE_COST} 金币/种（背包要保留 <b>≥25 张</b>）。</li>
<li>取出：${ROGUELIKE_WAREHOUSE_RETRIEVE_COST} 金币/种（仓库上限 <b>5 种</b>）。</li></ul>
<h3>继续</h3><p>进入下一层；本层结算会存档，读档不会重刷候选。</p>`
    },
    gain: {
        title: '获取卡牌',
        html: `<h3>候选数量</h3><p>普通层 <b>3 个</b>、精英/首领层 <b>4 个</b>（面板角标会写明）。</p>
<h3>抽取规则</h3><ul>
<li>按等级加权抽（3 级权重最高），选中后按等级加入 <b>3 / 2 / 1 张</b>。</li>
<li>允许重复获得同种：已有同名卡会再加一个「种」。</li>
<li>每个候选可花 <b>3 金币刷新一次</b>，只在本层有效。</li></ul>
<h3>许愿（5 金币）</h3><ul><li>单槽，只能许一次，获得后解锁、此间不能改。</li><li>许愿后满 2 层起，该卡<b>必定</b>出现在候选里。</li></ul>
<h3>本系保底</h3><p>连续 2 层候选里都没有本系卡时，下一层第一张强制本系；本系卡权重 ×2.5。</p>`
    },
    discard: {
        title: '丢弃卡种',
        html: `<h3>规则</h3><ul>
<li>删除选中「种」的<b>全部张数</b>（该种附魔一起消失）。</li>
<li>本层首次免费，之后 <b>2 / 3 / 4…</b> 金币递增；进入下一层重置。</li>
<li>背包不得低于 <b>25 张</b>，且至少保留一个卡种。</li></ul>
<p>可以在本界面连续丢弃，点「返回结算」回到上一级。</p>`
    },
    enchant: {
        title: '附魔',
        html: `<h3>规则</h3><ul>
<li>选背包里一个「种」，每种<b>仅一次</b>；效果作用到该种全部张数。</li>
<li>刷新：<b>5 金币起、每次 +1、单次封顶 10</b>，次数无限，每层重置。</li>
<li>抽取：先按档位 <b>低 55% / 中 32% / 高 13%</b>，再在档位内按词条权重抽。</li>
<li>确认后本层不能再刷新或更换。</li></ul>
<h3>词条</h3><ul>
<li><b>低级</b>：生命上限 +1</li>
<li><b>中级</b>：攻击 +1 / 生命上限 +2 / 攻击次数 +1 / 移速 +1 / 费用 -1（1 费卡可到 0 费）</li>
<li><b>高级</b>：生命 ×1.5 / 攻击 ×1.5 / 攻击次数 ×2 / 自由移动 / 可放己方城下</li></ul>
<p>0 伤害单位不会抽到「攻击次数」「攻击 ×1.5」这类无效词条。</p>`
    },
    final: {
        title: '终局结算',
        html: `<h3>统计内容</h3><ul><li>到达层数、最终卡组（种 / 张 / 附魔）、剩余金币。</li><li>本趟统计：获取 / 丢弃 / 附魔次数、刷新花费。</li></ul>
<p><b>Extra：</b>狂乱登顶后可进入；胜利显示「残影已破」，失败显示「残影未破」，不发金币/奖励。</p>
<h3>失败条件回顾</h3><ul><li>城池生命归零。</li><li>单层 30 大回合内未攻破敌城。</li></ul>
<p>每趟只有 <b>1 次</b>复活；战败或中途退出都会消耗。</p>`
    }
};

function roguelikeShowHelp(topic) {
    const data = ROGUELIKE_HELP[topic] || ROGUELIKE_HELP.entry;
    const overlay = document.createElement('div');
    overlay.className = 'mode-select-overlay roguelike-help-overlay';
    const panel = document.createElement('div');
    panel.className = 'mode-select-panel wide roguelike-panel roguelike-help-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '机制说明');
    panel.innerHTML = `<h2>机制说明 · ${data.title}</h2><div class="roguelike-help-body">${data.html}</div>`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'custom-modal-btn confirm roguelike-help-close';
    closeBtn.textContent = '知道了';
    const close = () => overlay.remove();
    closeBtn.onclick = close;
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    panel.appendChild(closeBtn);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    closeBtn.focus();
}

// 给某个试炼塔面板右上角挂一个「？」按钮（重复渲染时不会叠加）。
// v17.85：改用 flexbox 对齐——把标题 <h2> 与按钮包进一行 flex 容器：
//   [等宽占位][标题 flex:1 居中][按钮]，align-items:center 让按钮严格居中于标题行，
// 两侧 28+8 的间距对称，标题仍在面板正中。标题原有上下外边距先读出来搬到容器上，
// 保证间距与原来一致；不再使用任何固定像素 top/right。
function roguelikeAttachHelp(panel, topic) {
    if (!panel) return;
    panel.classList.add('roguelike-help-host');
    if (panel.querySelector('.roguelike-help-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'roguelike-help-btn';
    btn.textContent = '?';
    btn.title = '机制说明';
    btn.setAttribute('aria-label', '机制说明');
    btn.onclick = event => { event.stopPropagation(); roguelikeShowHelp(topic); };
    const title = panel.querySelector('h2');
    if (title) {
        const cs = getComputedStyle(title);
        const header = document.createElement('div');
        header.className = 'roguelike-help-header';
        header.style.marginTop = cs.marginTop;
        header.style.marginBottom = cs.marginBottom;
        const spacer = document.createElement('span');
        spacer.className = 'roguelike-help-spacer';
        spacer.setAttribute('aria-hidden', 'true');
        title.style.margin = '0';
        title.parentNode.insertBefore(header, title);
        header.append(spacer, title, btn);
    } else {
        // 兜底：没有标题的面板仍用角落绝对定位
        btn.style.position = 'absolute';
        btn.style.top = '14px';
        btn.style.right = '16px';
        panel.appendChild(btn);
    }
}

function roguelikePanelHost() {
    if (!window.__roguelikePanelHost) {
        const overlay = document.createElement('div');
        overlay.className = 'mode-select-overlay';
        const panel = document.createElement('div');
        panel.className = 'mode-select-panel wide roguelike-panel';
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.__roguelikePanelHost = { overlay, panel };
    }
    return window.__roguelikePanelHost;
}

function roguelikeClosePanelHost() {
    const host = window.__roguelikePanelHost;
    if (host) {
        host.overlay.remove();
        window.__roguelikePanelHost = null;
    }
}

// v18.43：卡种附魔文案（丢弃/附魔列表共用）——未附魔显示「未附魔」，已附魔显示「低级/中级/高级 · 名称」
function roguelikeKindAffixLabel(kind) {
    const affix = kind && kind.enchant && ROGUELIKE_AFFIXES.find(entry => entry.id === kind.enchant.affixId);
    if (!affix) return '未附魔';
    return `${affix.tier === 'low' ? '低级' : affix.tier === 'mid' ? '中级' : '高级'} · ${affix.name}`;
}

function roguelikeChooseDiscard(run) {
    // v17.45：丢弃面板内就地执行并重绘 —— 连续丢弃不再每次弹回结算界面；点「返回」才回到上一级。
    return new Promise(resolve => {
        const { panel } = roguelikePanelHost();
        panel.classList.add('roguelike-sheet');
        const close = value => { panel.classList.remove('roguelike-sheet'); resolve(value); };
        const render = () => {
            panel.replaceChildren();
            const title = document.createElement('h2');
            const cost = roguelikeDiscardCost(run);
            title.textContent = `丢弃卡种（本次 ${cost ? cost + ' 金币' : '免费'}）`;
            const status = document.createElement('p');
            status.className = 'roguelike-settlement-status';
            status.innerHTML = `背包 ${roguelikeDeckSize(run.deck)} 张 · 至少保留 ${ROGUELIKE_MIN_DECK_CARDS} 张 · ${roguelikeCoinChip(run)}`;
            const choices = document.createElement('div');
            choices.className = 'roguelike-choice-list';
            const deckSize = roguelikeDeckSize(run.deck);
            for (const kind of run.deck) {
                const card = CARD_TEMPLATES[kind.cardId];
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'mode-btn ai';
                button.textContent = `${card.name} · ${kind.count} 张 · ${roguelikeKindAffixLabel(kind)} · ${cost ? cost + ' 金币' : '免费'}`;
                const keepsFloor = deckSize - kind.count >= ROGUELIKE_MIN_DECK_CARDS;
                button.disabled = run.deck.length <= 1 || !keepsFloor || run.coins < cost;
                button.title = run.deck.length <= 1 ? '至少保留一个卡种'
                    : !keepsFloor ? `背包至少保留 ${ROGUELIKE_MIN_DECK_CARDS} 张牌`
                    : run.coins < cost ? '金币不足' : '';
                button.onclick = () => {
                    const result = roguelikeDiscardKind(run, kind.serial);
                    if (!result.ok) {
                        showLocalToast(result.reason === 'min-cards' ? `背包至少保留 ${ROGUELIKE_MIN_DECK_CARDS} 张牌`
                            : result.reason === 'insufficient' ? '金币不足' : '无法丢弃该卡种');
                        render();
                        return;
                    }
                    roguelikeSave();
                    showLocalToast(`丢弃 ${CARD_TEMPLATES[result.kind.cardId].name}（${result.kind.count} 张）：${result.cost ? roguelikeGoldText(-result.cost, run.coins) : '免费，共余 ' + run.coins + ' 金币'}`);
                    render();
                };
                choices.appendChild(button);
            }
            const back = document.createElement('button');
            back.type = 'button';
            back.className = 'cancel-btn';
            back.textContent = '返回结算';
            back.onclick = () => close({ type: 'back' });
            const tip = document.createElement('p');
            tip.className = 'roguelike-settlement-status';
            tip.textContent = '可以在本界面连续丢弃；每次丢弃后费用按 0 → 2 → 3 → 4… 递增。';
            panel.append(title, status, choices, tip, back);
            roguelikeAttachHelp(panel, 'discard');
            gameState.isModalOpen = true;
        };
        render();
    });
}

// v17.76：层级角标——把「本层候选为什么是 3 个 / 4 个」写在结算与获取面板的状态行里。
// 普通层 3 选 1，精英/首领层 4 选 1（数量由 ROGUELIKE_FLOOR_ENEMIES 的 elite/boss 标记决定）。
function roguelikeLayerBadgeHtml(run, offerCount) {
    const marks = roguelikeFloorMarks(run);
    const count = Number.isInteger(offerCount) && offerCount > 0 ? offerCount : (marks.elite || marks.boss ? 4 : 3);
    if (marks.boss) return `<span class="roguelike-layer-badge boss">👑 首领层 · ${count} 选 1</span>`;
    if (marks.elite) return `<span class="roguelike-layer-badge elite">🛡 精英层 · ${count} 选 1</span>`;
    return `<span class="roguelike-layer-badge normal">普通层 · ${count} 选 1</span>`;
}

function roguelikeChooseGain(run) {
    return new Promise(resolve => {
        const { panel } = roguelikePanelHost();
        panel.classList.add('roguelike-compact');   // v17.51：获取面板收窄
        const deckName = (ROGUELIKE_STARTER_DECKS[run.starter] || ROGUELIKE_STARTER_DECKS[0]).name;
        const affinity = roguelikeDeckAffinity(run);
        const close = value => { panel.classList.remove('roguelike-compact'); resolve(value); };
        let picking = false;
        let search = '';

        const render = () => {
            panel.replaceChildren();
            const title = document.createElement('h2');
            title.textContent = picking ? `许愿 · ${ROGUELIKE_WISH_COST} 金币` : '选择获取的卡种';
            const status = document.createElement('p');
            status.className = 'roguelike-settlement-status';
            const wishCard = run.wish ? CARD_TEMPLATES[run.wish] : null;
            status.innerHTML = roguelikeLayerBadgeHtml(run, run.reward ? run.reward.offers.length : 0)
                + `本层偏向：<b>${deckName}</b> · 本系保底 ${Math.min(run.pity || 0, 2)}/2 · ${roguelikeCoinChip(run)}`
                + (wishCard ? ` · 许愿中：<b>${wishCard.name}</b>（获得后解锁）` : '');
            panel.append(title, status);
            roguelikeAttachHelp(panel, 'gain');

            if (picking) {
                const bar = document.createElement('input');
                bar.type = 'search';
                bar.className = 'roguelike-wish-search';
                bar.placeholder = '搜索卡名…';
                bar.value = search;
                let composing = false;
                panel.appendChild(bar);
                const grid = document.createElement('div');
                grid.className = 'roguelike-wish-grid';
                const updateGrid = () => {
                    grid.replaceChildren();
                    const cards = roguelikeRewardCandidates().filter(card => !search || card.name.includes(search));
                    for (const card of cards) {
                        const button = document.createElement('button');
                        button.type = 'button';
                        button.className = 'mode-btn ai roguelike-wish-item';
                        button.textContent = `${card.name} · ${card.grade}级`;
                        button.disabled = run.coins < ROGUELIKE_WISH_COST;
                        button.onclick = () => {
                            const result = roguelikeSetWish(run, card.id);
                            if (!result.ok) {
                                showLocalToast(result.reason === 'insufficient' ? '金币不足'
                                    : result.reason === 'locked' ? '已许愿，获得后才能更改' : '这张卡不能许愿');
                                render();
                                return;
                            }
                            roguelikeSave();
                            showLocalToast(`已许愿 ${card.name}：${roguelikeGoldText(-ROGUELIKE_WISH_COST, run.coins)}`);
                            picking = false;
                            render();
                        };
                        grid.appendChild(button);
                    }
                };
                // 只更新结果网格，不重建输入框：否则中文输入法的 composition 会被打断，只能敲进英文字母。
                bar.oninput = () => {
                    search = bar.value;
                    if (!composing) updateGrid();
                };
                bar.addEventListener('compositionstart', () => { composing = true; });
                bar.addEventListener('compositionend', () => {
                    composing = false;
                    search = bar.value;
                    updateGrid();
                });
                updateGrid();
                panel.appendChild(grid);
                const cancel = document.createElement('button');
                cancel.type = 'button';
                cancel.className = 'cancel-btn';
                cancel.textContent = '返回';
                cancel.onclick = () => { picking = false; render(); };
                panel.appendChild(cancel);
                gameState.isModalOpen = true;
                return;
            }

            const choices = document.createElement('div');
            choices.className = 'roguelike-choice-list';
            for (let index = 0; index < run.reward.offers.length; index++) {
                const cardId = run.reward.offers[index];
                const template = CARD_TEMPLATES[cardId];
                const row = document.createElement('div');
                row.className = 'roguelike-offer-row';
                const choose = document.createElement('button');
                choose.type = 'button';
                choose.className = 'mode-btn ai';
                choose.textContent = `${run.wish === cardId ? '★ ' : ''}${template.name} · ${template.grade}级 · ${template.grade}张`
                    + (affinity.has(cardId) ? ' · 本系' : '');
                choose.onclick = () => close({ type: 'gain', cardId });
                bindCardDetailInspect(choose, template);
                const refresh = document.createElement('button');
                refresh.type = 'button';
                refresh.className = 'mode-btn ai roguelike-offer-refresh';
                refresh.textContent = `刷新 · ${ROGUELIKE_OFFER_REFRESH_COST} 金币`;
                const refreshed = run.settlement.offerRefreshes[index] !== 0;
                refresh.disabled = refreshed || run.coins < ROGUELIKE_OFFER_REFRESH_COST;
                refresh.title = refreshed ? '该候选已刷新' : run.coins < ROGUELIKE_OFFER_REFRESH_COST ? '金币不足' : '';
                refresh.onclick = () => {
                    if (roguelikeRefreshOffer(index, ROGUELIKE_OFFER_REFRESH_COST)) {
                        showLocalToast(`刷新候选：${roguelikeGoldText(-ROGUELIKE_OFFER_REFRESH_COST, run.coins)}`);
                        render();
                    }
                    else if (run.coins < ROGUELIKE_OFFER_REFRESH_COST) {
                        showLocalToast('金币不足');
                    }
                };
                row.append(choose, refresh);
                choices.appendChild(row);
            }

            const footer = document.createElement('div');
            footer.className = 'roguelike-settlement-footer';
            const wish = document.createElement('button');
            wish.type = 'button';
            wish.className = 'mode-btn ai roguelike-wish-btn';
            wish.textContent = run.wish ? '已许愿（获得后解锁）' : `许愿 · ${ROGUELIKE_WISH_COST} 金币`;
            wish.disabled = !!run.wish || run.coins < ROGUELIKE_WISH_COST;
            wish.title = run.wish ? '许愿后不能更改，直到获得许愿卡' : run.coins < ROGUELIKE_WISH_COST ? '金币不足' : '';
            wish.onclick = () => { picking = true; render(); };
            const back = document.createElement('button');
            back.type = 'button';
            back.className = 'cancel-btn';
            back.textContent = '返回';
            back.onclick = () => close({ type: 'back' });
            footer.append(wish, back);
            panel.append(choices, footer);
            gameState.isModalOpen = true;
        };
        render();
    });
}

function roguelikeChooseEnchant(run) {
    return new Promise(resolve => {
        const { panel } = roguelikePanelHost();
        panel.classList.add('roguelike-sheet');
        const close = value => { panel.classList.remove('roguelike-sheet'); resolve(value); };
        const renderChoose = () => {
            // v18.54：具体卡种附魔面板「返回」时会移除 roguelike-sheet（收窄面板），
            // 这里每次重绘都补回，保证「返回后的卡种列表」与「刚进入时的卡种列表」是同一套宽度/样式。
            panel.classList.add('roguelike-sheet');
            panel.replaceChildren();
            const title = document.createElement('h2');
            title.textContent = '选择附魔的卡种';
            const choices = document.createElement('div');
            choices.className = 'roguelike-choice-list';
            for (const kind of run.deck) {
                const button = document.createElement('button');
                const card = CARD_TEMPLATES[kind.cardId];
                button.type = 'button';
                button.className = 'mode-btn ai';
                button.textContent = `${card.name} · #${kind.serial} · ${kind.count} 张 · ${roguelikeKindAffixLabel(kind)}${kind.enchant ? '' : ' · 刷新 ' + roguelikeEnchantRefreshCost(run, kind.serial) + ' 金币'}`;
                button.disabled = !!kind.enchant || run.settlement.choice === 'coins'
                    || (run.settlement.enchantChoiceSerial !== null && run.settlement.enchantChoiceSerial !== undefined);
                button.onclick = async () => {
                    const result = await roguelikeEnchantPanel(run, kind.serial);
                    // v18.43：具体卡种附魔界面点「返回」→ 回到本「选择附魔的卡种」列表，而不是直接退回结算
                    if (result && result.type === 'backToChoose') { renderChoose(); return; }
                    close(result);
                };
                choices.appendChild(button);
            }
            const back = document.createElement('button');
            back.type = 'button';
            back.className = 'cancel-btn';
            back.textContent = '返回';
            back.onclick = () => close({ type: 'back' });
            panel.append(title, choices, back);
            roguelikeAttachHelp(panel, 'enchant');
            gameState.isModalOpen = true;
        };
        renderChoose();
    });
}

function roguelikeEnchantPanel(run, serial) {
    return new Promise(resolve => {
        const kind = run.deck.find(entry => entry.serial === serial);
        if (!kind || kind.enchant) { resolve({ type: 'backToChoose' }); return; }
        const { panel } = roguelikePanelHost();
        panel.classList.add('roguelike-sheet');
        panel.replaceChildren();
        const title = document.createElement('h2');
        title.textContent = `${CARD_TEMPLATES[kind.cardId].name} · #${serial} · ${kind.count} 张`;
        const description = document.createElement('p');
        const controls = document.createElement('div');
        controls.className = 'roguelike-settlement-footer';
        const refresh = document.createElement('button');
        refresh.type = 'button';
        refresh.className = 'mode-btn ai';
        const confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = 'custom-modal-btn confirm';
        confirm.textContent = '确定附魔';
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'cancel-btn';
        back.textContent = '返回';
        const close = value => { panel.classList.remove('roguelike-sheet'); resolve(value); };
        const render = () => {
            const affixId = run.settlement.enchantOffers[serial];
            const affix = ROGUELIKE_AFFIXES.find(entry => entry.id === affixId);
            description.innerHTML = `当前附魔：${affix ? `${affix.tier === 'low' ? '低级' : affix.tier === 'mid' ? '中级' : '高级'} · ${affix.name}` : '无'} · 刷新费用 ${roguelikeEnchantRefreshCost(run, serial)} 金币 · ${roguelikeCoinChip(run)}`;
            refresh.textContent = `随机刷新 · ${roguelikeEnchantRefreshCost(run, serial)} 金币`;
            refresh.disabled = run.coins < roguelikeEnchantRefreshCost(run, serial);
            refresh.title = refresh.disabled ? '金币不足' : '';
            confirm.disabled = !affix;
        };
        refresh.onclick = () => {
            const cost = roguelikeEnchantRefreshCost(run, serial);
            const offer = roguelikeRefreshEnchant(serial);
            if (!offer) { showLocalToast('金币不足'); return; }
            roguelikeSave();
            showLocalToast(`刷新附魔：${roguelikeGoldText(-cost, run.coins)}`);
            render();
        };
        confirm.onclick = () => close(roguelikeApplyEnchant(run, serial) ? { type: 'enchant', serial } : { type: 'back' });
        // v18.43：返回回到「选择附魔的卡种」，而不是直接退回结算
        back.onclick = () => close({ type: 'backToChoose' });
        controls.append(refresh, confirm, back);
        panel.append(title, description, controls);
        roguelikeAttachHelp(panel, 'enchant');
        gameState.isModalOpen = true;
        render();
    });
}

// 本层结算还能不能做这一类：获取 / 附魔 / 丢弃 互不排斥，但这三者与「额外金币」互斥。
// 纯函数，方便断言直接覆盖（面板只负责把它翻译成按钮禁用）。
function roguelikeCanUseCategory(run, category) {
    const s = run.settlement;
    const coinPicked = s.choice === 'coins';
    if (category === 'coins') {
        return !coinPicked && !s.gainUsed && !(s.discardCount > 0)
            && (s.enchantChoiceSerial === null || s.enchantChoiceSerial === undefined);
    }
    if (coinPicked) return false;
    if (category === 'gain') return !s.gainUsed;
    if (category === 'enchant') return s.enchantChoiceSerial === null || s.enchantChoiceSerial === undefined;
    if (category === 'discard') return run.deck.length > 1;
    return true;
}

async function roguelikeSettlementPanel(run) {
    const categories = [['gain', '获取'], ['discard', '丢弃'], ['enchant', '附魔'], ['coins', '额外金币']];
    // v17.86：本层通关奖励（金币在战斗结算时已入账，这里只是把数值展示出来）
    const clearCoins = roguelikeClearCoins(run);
    // 与子面板共用同一个常驻 overlay：切换只换 panel 内容，没有任何销毁重建
    const { panel } = roguelikePanelHost();
    panel.className = 'mode-select-panel wide roguelike-panel';   // v17.54：结算主面板用默认宽（960），清掉子面板的宽度类
    gameState.isModalOpen = true;
    try {
    while (true) {
        const coinPicked = run.settlement.choice === 'coins';
        const gainUsed = run.settlement.gainUsed === true;
        const enchantUsed = run.settlement.enchantChoiceSerial !== null && run.settlement.enchantChoiceSerial !== undefined;
        const discardUsed = run.settlement.discardCount > 0;
        const anyUsed = gainUsed || enchantUsed || discardUsed;
        // v17.76：本层候选数量（普通 3 / 精英·首领 4），用于状态行角标与「获取」按钮标注
        const offerCount = Array.isArray(run.reward && run.reward.offers) ? run.reward.offers.length : 0;
        const action = await new Promise(resolve => {
            panel.innerHTML = `<h2>第 ${run.floor} 层结算</h2><p class="roguelike-settlement-status">${roguelikeLayerBadgeHtml(run, offerCount)}城池生命 ${run.hp}/10 · ${roguelikeCoinChip(run)}</p><p class="roguelike-clear-reward">本层通关奖励：回本体 <b>2</b> 点生命（上限 10）· <b>+8~14</b> 金币（本层 +${clearCoins}）</p><div class="roguelike-settlement-zones"><section><h3>四选一</h3><div class="roguelike-settlement-choices"></div></section><section><h3>休整</h3><button class="mode-btn ai roguelike-rest">${ROGUELIKE_REST_HEAL_COST} 金币 · 恢复 1 点城池生命</button><div class="roguelike-rest-columns"><section><h4 class="roguelike-deck-count">背包</h4><div class="roguelike-rest-deck"></div></section><section><h4 class="roguelike-warehouse-count"></h4><div class="roguelike-rest-warehouse"></div></section></div></section></div><div class="roguelike-settlement-footer"><button class="custom-modal-btn confirm roguelike-settlement-continue">继续</button><button class="cancel-btn roguelike-settlement-exit">存档并返回模式选择</button></div>`;
            roguelikeAttachHelp(panel, 'settlement');
            const finish = value => { resolve(value); };
            const renderRest = () => {
                panel.querySelector('.roguelike-settlement-status').innerHTML = `${roguelikeLayerBadgeHtml(run, offerCount)}城池生命 ${run.hp}/10 · ${roguelikeCoinChip(run)}`;
                panel.querySelector('.roguelike-warehouse-count').textContent = `仓库 ${run.warehouse.length}/${ROGUELIKE_WAREHOUSE_LIMIT} 种`;
                // v17.77：背包标题带上总张数与种数（与「仓库 N/5 种」对齐，存取后就地刷新）
                const deckCountEl = panel.querySelector('.roguelike-deck-count');
                if (deckCountEl) deckCountEl.textContent = `背包 ${roguelikeDeckSize(run.deck)} 张 · ${run.deck.length} 种`;
                const renderRows = (container, kinds, operation) => {
                    container.replaceChildren();
                    for (const kind of kinds) {
                        const row = document.createElement('div');
                        row.className = 'roguelike-rest-row';
                        const card = CARD_TEMPLATES[kind.cardId];
                        const affix = kind.enchant && ROGUELIKE_AFFIXES.find(entry => entry.id === kind.enchant.affixId);
                        const label = document.createElement('span');
                        label.className = 'roguelike-rest-name';
                        label.textContent = `${card.name} ×${kind.count}`;
                        label.title = `#${kind.serial}`;
                        const enchantChip = document.createElement('i');
                        enchantChip.className = 'roguelike-rest-enchant' + (affix ? ` tier-${affix.tier}` : ' none');
                        enchantChip.textContent = affix ? (affix.tier === 'low' ? '低' : affix.tier === 'mid' ? '中' : '高') : '无';
                        enchantChip.title = affix ? affix.name : '未附魔';
                        const button = document.createElement('button');
                        button.type = 'button';
                        button.className = 'mode-btn ai';
                        button.textContent = operation === 'store' ? `存入 · ${ROGUELIKE_WAREHOUSE_STORE_COST} 金币` : `取出 · ${ROGUELIKE_WAREHOUSE_RETRIEVE_COST} 金币`;
                        button.disabled = operation === 'store'
                            ? run.deck.length <= 1 || run.warehouse.length >= ROGUELIKE_WAREHOUSE_LIMIT || run.coins < ROGUELIKE_WAREHOUSE_STORE_COST
                            : run.coins < ROGUELIKE_WAREHOUSE_RETRIEVE_COST;
                        button.title = operation === 'store' && run.deck.length <= 1 ? '至少保留一个卡种'
                            : operation === 'store' && run.warehouse.length >= ROGUELIKE_WAREHOUSE_LIMIT
                            ? '仓库已满' : button.disabled ? '金币不足' : '';
                        button.onclick = () => {
                            const result = operation === 'store'
                                ? roguelikeStoreKind(run, kind.serial)
                                : roguelikeRetrieveKind(run, kind.serial);
                            if (!result.ok) {
                                showLocalToast(result.reason === 'last-kind' ? '至少保留一个卡种'
                                    : result.reason === 'min-cards' ? `背包至少保留 ${ROGUELIKE_MIN_DECK_CARDS} 张牌`
                                    : result.reason === 'full' ? '仓库已满（最多 5 种）'
                                    : result.reason === 'insufficient' ? '金币不足' : '该卡种已不存在');
                                renderRest();
                                return;
                            }
                            roguelikeSave();
                            showLocalToast(operation === 'store'
                                ? `存入 ${CARD_TEMPLATES[kind.cardId].name}：${roguelikeGoldText(-ROGUELIKE_WAREHOUSE_STORE_COST, run.coins)}`
                                : `取出 ${CARD_TEMPLATES[kind.cardId].name}：${roguelikeGoldText(-ROGUELIKE_WAREHOUSE_RETRIEVE_COST, run.coins)}`);
                            renderRest();
                        };
                        row.append(label, enchantChip, button);
                        container.appendChild(row);
                    }
                };
                renderRows(panel.querySelector('.roguelike-rest-deck'), run.deck, 'store');
                renderRows(panel.querySelector('.roguelike-rest-warehouse'), run.warehouse, 'retrieve');
            };
            for (const [value, label] of categories) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'mode-btn ai';
                const discardCost = value === 'discard' ? roguelikeDiscardCost(run) : null;
                const displayLabel = value === 'discard'
                    ? `丢弃 · ${discardCost === 0 ? '免费' : discardCost + ' 金币'}`
                    : value === 'gain' && offerCount > 0 ? `获取 · ${offerCount} 选 1`
                    : label;
                const done = value === 'gain' ? gainUsed
                    : value === 'enchant' ? enchantUsed
                    : value === 'discard' ? discardUsed : coinPicked;
                button.textContent = (done ? '✓ ' : '') + displayLabel;
                button.disabled = !roguelikeCanUseCategory(run, value)
                    || (value === 'discard' && (run.coins < discardCost
                        || run.settlement.discardCount === Number.MAX_SAFE_INTEGER))
                    || (value === 'gain' && run.nextSerial === Number.MAX_SAFE_INTEGER);
                if (value === 'discard' && run.deck.length <= 1) button.title = '至少保留一个卡种';
                else if (value === 'discard' && run.coins < discardCost) button.title = '金币不足';
                else if (value === 'coins' && anyUsed) button.title = '已使用获取/丢弃/附魔，不能再选金币';
                else if (coinPicked && value !== 'coins') button.title = '本层已选额外金币';
                button.onclick = () => finish(value);
                panel.querySelector('.roguelike-settlement-choices').appendChild(button);
            }
            panel.querySelector('.roguelike-rest').onclick = () => finish('rest');
            panel.querySelector('.roguelike-settlement-continue').onclick = () => finish('continue');
            panel.querySelector('.roguelike-settlement-exit').onclick = () => finish('exit');
            renderRest();
            panel.querySelector('button:not(:disabled)')?.focus();
        });
        if (action === 'exit') {
            if (run.status === 'lost' || run.status === 'won') return false;
            if (run.status === 'battle') {
                roguelikeAbandonBattle();
                if (run.status === 'lost') continue;
            }
            return false;
        }
        if (action === 'continue') {
            if (!coinPicked && !anyUsed) {
                showLocalToast('请先使用 获取 / 丢弃 / 附魔 中的任意一项，或选择额外金币');
                continue;
            }
            if (!roguelikeAdvanceFloor(run)) {
                showLocalToast('当前层无法继续');
                continue;
            }
            roguelikeSave();
            return true;
        }
        if (action === 'rest') {
            if (run.coins < ROGUELIKE_REST_HEAL_COST) showLocalToast('金币不足');
            else if (run.hp >= 10) showLocalToast('城池生命已满');
            else {
                run.coins -= ROGUELIKE_REST_HEAL_COST; run.hp = Math.min(10, run.hp + 1); roguelikeSave();
                showLocalToast(`恢复 1 点城池生命：${roguelikeGoldText(-ROGUELIKE_REST_HEAL_COST, run.coins)}`);
            }
            continue;
        }
        if (coinPicked && ['gain', 'discard', 'enchant'].includes(action)) {
            showLocalToast('本层已选择额外金币，不能再获取/丢弃/附魔');
            continue;
        }
        if (action === 'gain' && gainUsed) { showLocalToast('本层已获取过卡牌'); continue; }
        if (action === 'enchant' && enchantUsed) { showLocalToast('本层已附魔过卡种'); continue; }
        if (action === 'gain') {
            const selection = await roguelikeChooseGain(run);
            if (selection?.type === 'gain') {
                if (run.nextSerial === Number.MAX_SAFE_INTEGER) {
                    showLocalToast('卡种编号已达上限，无法获取');
                    continue;
                }
                const card = CARD_TEMPLATES[selection.cardId];
                const kind = roguelikeCardKind(selection.cardId, run.nextSerial++);
                run.deck.push(kind);
                if (run.wish === selection.cardId) { run.wish = null; run.wishFloor = 0; }
                run.stats = roguelikeRunStats(run.stats);
                run.stats.acquired++;
                run.settlement.gainUsed = true;
                roguelikeSave();
                showLocalToast(`已获取 ${card.name}（${kind.count} 张）`);
            }
            continue;
        }
        if (action === 'discard') {
            // v17.88：按用户要求不置灰，但必须在进入丢弃面板前拦截并 toast（避免全灰死路）
            if (run.deck.length <= 1) { showLocalToast('至少保留一个卡种'); continue; }
            const discardable = run.deck.some(kind =>
                roguelikeDeckSize(run.deck) - kind.count >= ROGUELIKE_MIN_DECK_CARDS);
            if (!discardable) {
                showLocalToast(`背包至少保留 ${ROGUELIKE_MIN_DECK_CARDS} 张牌，当前没有可丢弃的卡种`);
                continue;
            }
            await roguelikeChooseDiscard(run);   // v17.45：面板内连续丢弃，返回后回到结算
            continue;
        }
        if (action === 'enchant') {
            const selection = await roguelikeChooseEnchant(run);
            if (selection?.type === 'enchant') {
                roguelikeSave();
                showLocalToast(`已为 ${CARD_TEMPLATES[run.deck.find(kind => kind.serial === selection.serial).cardId].name} 附魔`);
            }
            continue;
        }
        if (action === 'coins') {
            if (anyUsed) { showLocalToast('已使用获取/丢弃/附魔，本层不能再选额外金币'); continue; }
            const amount = 8 + roguelikeDerivedSeed(run, 'bonus-coins:' + run.floor) % 5;
            run.coins += amount;
            run.settlement.choice = 'coins';
            roguelikeSave();
            showLocalToast(roguelikeGoldText(amount, run.coins));
            continue;
        }
    }
    } finally {
        roguelikeClosePanelHost();
        if (gameState.isModalOpen) gameState.isModalOpen = false;
    }
}

function roguelikeAbandonBattle() {
    const run = roguelikeRun;
    if (run?.status !== 'battle') return false;
    // 保存本层剩余尝试次数。读到战斗开局档时，上次尝试视为中断。
    run.status = run.revives > 0 ? 'retry' : 'lost';
    if (run.revives > 0) run.revives--;
    roguelikeSave();
    return run.status === 'lost';
}

function roguelikeFinishBattle(winnerSide) {
    const run = roguelikeRun;
    if (!run || run.status !== 'battle') return;
    if (winnerSide === 0) {
        if (run.floor === ROGUELIKE_EXTRA_FLOOR) {
            // Extra 层：不再发金币/奖励，直接进入终局面板（残影已破）
            run.hp = Math.min(10, Math.max(1, gameState.players[0].hp));
            run.status = 'won';
        } else if (run.floor === ROGUELIKE_FLOORS) {
            run.hp = Math.min(10, Math.max(1, gameState.players[0].hp) + 7);
            run.status = 'won';
        } else {
            run.status = 'reward';
            run.hp = Math.min(10, gameState.players[0].hp + 2);
            run.coins += roguelikeClearCoins(run);
            run.reward = roguelikeReward(run, run.hp);
            run.settlement = roguelikeSettlement(run.reward.offers.length);
        }
        // v19.3：个人纪录「最快通层」+ 塔相关成就（只记本机，不写存档/协议）
        try {
            const _started = (gameState.matchStats && gameState.matchStats.startTime) || 0;
            if (typeof experienceRecordRoguelikeFloorClear === 'function' && _started > 0) {
                experienceRecordRoguelikeFloorClear(Date.now() - _started);
            }
            if (typeof experienceEvaluateAchievements === 'function') {
                experienceEvaluateAchievements({
                    type: 'roguelike',
                    floor: run.floor,
                    // v19.6：登顶=第 16 层胜利（按难度发塔成就）；extra 胜/负单独口径
                    towerWon: run.status === 'won' && run.floor === ROGUELIKE_FLOORS,
                    extraWon: run.status === 'won' && run.floor === ROGUELIKE_EXTRA_FLOOR,
                    extraLost: false,
                    difficulty: roguelikeRunDifficultyEn(run),
                    flawless: (gameState.players[0].hp || 0) >= (gameState.players[0].maxHp || 10)
                });
            }
        } catch (e) { /* 体验层记账失败不影响试炼塔流程 */ }
        roguelikeSave();
    } else {
        roguelikeAbandonBattle();
        // v19.6 「被残影吞噬……」：在 extra 层被击败（最终失败）
        if (typeof experienceEvaluateAchievements === 'function') {
            try {
                experienceEvaluateAchievements({
                    type: 'roguelike', floor: run.floor, towerWon: false, extraWon: false,
                    extraLost: run.floor === ROGUELIKE_EXTRA_FLOOR && run.status === 'lost',
                    difficulty: roguelikeRunDifficultyEn(run)
                });
            } catch (e) {}
        }
    }
    aiGameId++;
    aiActing = false;
    gameState.isModalOpen = true;
    setTimeout(async () => {
        if (roguelikeRun !== run || gameMode !== 'roguelike') return;
        if (!await roguelikeContinue()) await startGame({ skipAuth: true });
    }, 0);
}
