// ========== 游戏状态管理 ==========
// gameState 全局状态 + initPlayerDeck + 工具函数

    let infiniteManaEnabled = false;
    let nextUnitId = 1;

    function createUnitId() {
        return nextUnitId++;
    }

    // 雅典娜格挡（信息不对称技能）：激活状态仅存在于本端/主机端，不随快照同步（networkSerializeState 只序列化 gameState）
    let athenaAegis = { side: -1, unitId: null, active: false, hit: false };

    function initPlayerDeck(cardNames = null) {
        let deck = [];
        const gradeLimit = { 1: 1, 2: 2, 3: 3 };
        // customNames: 传入的卡名列表（只含需要的卡），按全卡池的 grade limit 添加拷贝
        const source = cardNames
            ? CARD_LIBRARY.filter(c => cardNames.includes(c.name) && !c.token)
            : CARD_LIBRARY.filter(c => !c.token);
        for (let card of source) {
            // v16.30：与 initSharedPool 对齐——grade 缺失/异常时按 1 份兜底（原先该卡会被静默漏出卡组）
            const limit = gradeLimit[card.grade] || 1;
            for (let i = 0; i < limit; i++) deck.push({ ...card });
        }
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        let hand = deck.splice(0, 3);
        let prepool = deck.splice(0, 3);
        return { deck, hand, prepool };
    }

    // 预牌堆容量：单人无限模式 4 张（每回合选 2），其余模式 3 张（选 1）
    function getPrepoolMax() {
        return (typeof gameState !== 'undefined' && gameState && gameState.mode === 'endless') ? 4 : 3;
    }

    // 全卡池共享模式：生成一套完整卡池并洗牌一次，双方共用同一个 deck 数组引用
    // 语义：弃牌/爆牌/死亡回牌都回到这个公共池，双方从同一池抽牌，卡牌资源互相竞争；
    //      预牌堆（prepool）各自独立，从公共池中取出，补牌时也从公共池取。
    function initSharedPool() {
        const deck = [];
        const gradeLimit = { 1: 1, 2: 2, 3: 3 };
        for (let card of CARD_LIBRARY) {
            if (card.token) continue;  // 敌方专属 token（龙兵）不进任何卡池
            const limit = gradeLimit[card.grade] || 1;
            for (let i = 0; i < limit; i++) deck.push({ ...card });
        }
        // 洗牌只需一次：共享池中任何一方抽牌都会改变牌序，无需重复洗
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        // 双方各自从公共池抽初始手牌 + 预牌堆（手牌/预牌互不共享，只共享 deck）
        const hands = [deck.splice(0, 3), deck.splice(0, 3)];
        const prepools = [deck.splice(0, 3), deck.splice(0, 3)];
        return { deck, hands, prepools };
    }

    let gameState = {
        turn: 0,
        isTestMode: false,   // 测试模式污染标志：开启测试模式后本局不可上传分数
        confirmSkip: { discard: false, pop: false },   // v17.65：弃牌/爆牌「本局不再提示」
        players: [
            { hp: 10, maxHp: 10, mana: 3, hand: [], deck: [], prepool: [], handMax: 6, manaMax: 15 },
            { hp: 10, maxHp: 10, mana: 3, hand: [], deck: [], prepool: [], handMax: 6, manaMax: 15 }
        ],
        units: [],
        selectedCardIdx: -1,
        selectedUnitId: null,
        awaitingSkillTarget: false,
        skillCasterId: null,
        skillType: null,
        declarativeSkillName: null,
        declarativeSelectMode: null,
        declarativeSelected: [],
        declarativeMaxSelect: 1,
        declarativeRange: 0,
        declarativeToggle: false,
        declarativeConfirmButton: false,
        declarativeStep: 1,
        declarativeFirstTarget: null,
        declarativeGridRow: null,
        declarativeGridCol: null,
        declarativeGridFilter: "any",
        declarativeWitchReduce: 0,
        declarativeZhanYueChoice: 0,
        isModalOpen: false,
        dualswordDelayedAttacks: [],
        dualswordAOEHighlight: null,
        attackedEnemyIds: [],
        killStreakMap: {},  // unitId -> {count, unitName, lifeSnapshot}
        kingDamagedCount: {0: false, 1: false},
        kingCostMod: {0: 0, 1: 0},
        zhanYueMarkedEnemyIds: [],
        shaLinBoundCells: [],  // {row, col, turnsLeft, side, casterId, casterName} 纱琳定身格子（v16.90 补施法者，供助攻控制埋点）
        deathRoundActive: false,  // 已进入死亡回合（>=25大回合），开放投降/求和
        // v16.43：终局/僵局宽限状态（见 game-constants.js ENDGAME）
        deathRoundNoProgressRounds: 0,  // 死亡回合内连续未造成城池伤害的大回合数
        stalemateBlockedRounds: 0,      // 双方连续无法威胁城池的大回合数
        endgameWarning: null,           // {kind:'blocked'|'noProgress'|'hardLimit', left:N}
        _deathRoundPrevHp: null,        // 上个大回合开始时的城池生命（无进展检测用）
        hephaestusBlocks: [],  // {row, col, turnsLeft, side} 赫菲斯托斯方块
        mineCells: [],       // {row, col, side, ownerId, ready} 雷兵地雷（双方可见）
        phoenixPending: [],  // {side, col, id, assistLineageId, equipmentId, ...} 凤凰座涅槃待复活（下个我方回合开始结算）
        kissMarks: [],       // {side, unitId} 色欲者·邪吻标记的己方友方（全队色欲者共享；长期保留，被标记单位死亡/离场时清除）
        flatter: [],         // {enemySide, enemyUnitId, turnsLeft} 色欲者·谄媚（v11.38）：该敌方在它下个回合无法通过任何方式对带邪吻的友方造成任何伤害（统一判定 isFlatterBlocked；到期清除）
        nemesisSnipes: [],   // 涅墨西斯·因果狙击锁定：{casterId, lockTurn, delay, targets:[{id,row,col}], settled}
        sideTurnCount: {0: 0, 1: 0},  // 每方已开始回合数（涅墨西斯按我方回合触发）
        nerdJamPending: {0: false, 1: false},
        plagueCardIdx: -1,
        plagueCasterSide: null,
        awaitingGlide: false,
        glideUnitId: null,
        awaitingMirrorAttack: false,
        mirrorAttackUnitId: null,
        awaitingDualswordAttack: false,
        dualswordAttackUnitId: null,
        // v16.80：巫师「转嫁」选目标（确认转移后高亮敌方单位，直接在地图上点击）
        awaitingWizardTransfer: false,
        awaitingHunterExecute: false,   // v17.66：猎人亡语「确认后棋盘点选」等待状态
        hunterExecuteUnitId: null,
        hunterExecuteCol: null,
        wizardTransferUnitId: null,
        assimilatorHp: {0: 0, 1: 0},
        assimilatorMaxHp: {0: 0, 1: 0},
        // ===== 对局复盘数据 =====
        matchEvents: [],
        // 助攻事件：{ turn: 当前小回合数, type: 'buff'|'attacked'|'control', sourceId, targetId }
        // 生命周期：startTurn 回合数自增后调用 pruneAssistEvents，仅保留 turn >= 当前小回合 - 5 的事件。
        // 镜像 / 双子幻影在写入时统一折算为本体 ID；死亡复活的单位在写入时折算为复活链最初 ID
        // （_assistLineageId / _assistLineageAliases，见 resolveAssistRealId；事件本身仍只存四字段）。
        assistEvents: [],
        matchStats: {
            turnCount: 0,
            startTime: 0,
            totalDamage: {0: 0, 1: 0},
            unitsKilled: {0: 0, 1: 0},
            cardsPlayed: {0: 0, 1: 0},
            skillsUsed: {0: 0, 1: 0},
            unitsLost: {0: 0, 1: 0},
            baseDamage: {0: 0, 1: 0},
            comboCount: {0: 0, 1: 0},
            unitKills: {},  // 单位名 -> {count, side}
            unitAssists: {}, // 单位名（阵营|卡名）-> {count, side, name}
            unitDamage: {}, // 单位名 -> {damage, side}
            tacticalEvents: {}, // tactic类型 -> {count, side}
            // ===== v19.1~v19.3 体验层（只做记账/展示，不参与任何结算）=====
            firstBloodDone: false,           // 整局首杀防重入
            firstBlood: null,                // {side, name}
            executes: {0: 0, 1: 0},          // 斩杀线预判命中且实际死亡
            maxKillStreak: {0: 0, 1: 0},     // 个人时刻：单局最高连杀
            maxKillStreakName: {0: '', 1: ''},
            minEnemyBaseHp: {0: 0, 1: 0},    // 个人时刻：本局曾把对方城池压到的最低生命（0=尚未记录）
            // ===== v19.6 成就记账（只供成就/展示，不参与结算）=====
            turnKills: {0: 0, 1: 0},         // 本小回合内该方击杀数（东风破；startTurn 重置）
            enemyAtTurnStart: {0: 0, 1: 0},  // 该方回合开始时敌方在场单位数（东风破「至少一半」基准）
            damageTaken: {0: 0, 1: 0},       // 该方累计承受伤害（单位掉血+城池掉血；承伤类成就）
            // ===== 多维度真实水平计分（v5.6）=====
            energySpent: {0: 0, 1: 0},     // 效率：实际消耗费用（出牌+护盾+技能+装备）
            energyGained: {0: 0, 1: 0},    // 效率：回合加费累计（总可用费用）
            shieldAbsorbed: {0: 0, 1: 0},  // 操作：护盾成功吸收伤害总量
            controlApplied: {0: 0, 1: 0},  // 策略：成功施加控制（眩晕/定身/沉默等）次数
            tauntEffective: {0: 0, 1: 0},  // 策略：显眼包嘲讽迫使敌方改目标次数
            comebackKills: {0: 0, 1: 0},   // 竞技：城池≤30%血时击杀数（翻盘反杀）
            comebackDefends: {0: 0, 1: 0}, // 竞技：城池≤30%血时被攻击仍存活次数（残血坚守）
        },
    };
    let gameMode = 'full'; // 'full' | 'custom'
    let gameModeSelected = false;
    let customDecks = null; // null | {p0: [...names], p1: [...names]}

    // ===== 选中互斥（v16.46）=====
    // 手牌与场上单位不能同时处于「选中」状态：选手牌 → 取消单位；选单位 → 取消手牌。
    // 所有用户选择入口（手牌点击、数字键、单位点击、联机重放）统一走这里，避免两套高亮/按钮并存。
    function selectHandCard(index) {
        if (index === -1 || index === null || index === undefined) {
            gameState.selectedCardIdx = -1;
            return;
        }
        gameState.selectedCardIdx = index;
        gameState.selectedUnitId = null;
    }
    function selectFieldUnit(unitId) {
        if (unitId === null || unitId === undefined) {
            gameState.selectedUnitId = null;
            return;
        }
        gameState.selectedUnitId = unitId;
        gameState.selectedCardIdx = -1;
    }
    function clearSelectionState() {
        gameState.selectedUnitId = null;
        gameState.selectedCardIdx = -1;
    }

    // ===== 图鉴卡牌时间顺序（v11.10） =====
    // 每张卡「加入 / 修复 / 最新改动」的版本号，用于图鉴「按时间从新到旧」排序。
    // 维护规则（强制）：凡是新增角色或修复/改动老角色，都必须增大该卡版本号为「当前最新发布版本」，使其在图鉴🕐最新排序位于前列；
    //   新增卡填加入版本；老角色被修复/机制改动时把版本更新为最新（如 v11.24）；未改动老卡保留原版本往旧排。
    // v18.53 例外：本次是全量图鉴文案改版（117 张的 desc/intro 统一重排，机制与数值不变），
    //   若逐卡提升到 v18.53 会让全部卡并列、图鉴「最新」退化成按名称排，因此不为文案改版提升版本号；后续单卡机制改动仍按本规则提升。
    // 老卡（v5.6 计分重构前无逐卡记录）统一为 v5.6 基线；未收录卡默认 v1.0（排最旧）。
    const CARD_LAST_CHANGED = {
        // ── 十二宫第四批（v11.11 加入） ──
        "射手座": "v11.39", "天蝎座": "v11.14",  // 射手座：修复攻击城池不计连射蓄势（v11.39）
        "炮手": "v18.61",  // v18.61 新卡：3级2费2血1物伤；正前方3格；上回合攻击过则本回合伤害+1，累计上限+4
        // ── 十二宫第三批（v11.5 加入，v11.6~v11.9 多轮修改） ──
        "处女座": "v18.97", "双子座": "v11.9", "金牛座": "v11.7",  // 处女座 v18.97：圣盾祝福施加时净化已有控制/负面并恢复被眩晕封锁的行动（修复被晕单位获祝福进入霸体却不解控）；v18.58：圣盾祝福多来源（两个处女座可叠加，每层每回合各 1 点）；v16.90：补记助攻增益事件
        // ── 十二宫第二批（v10.3 加入 + 后续修复） ──
        "白羊座": "v16.42", "双鱼座": "v18.91", "狮子座": "v11.24",  // 双鱼座 v18.91：「无法命中」免疫补漏——伤害咽喉无条件拦截（0 伤害实例不再被凝血/盟誓抬成 1）；单体攻击/蓄力锁定/巫师转嫁统一拒绝（不扣次数，AOE 按格结算不变）；法师弱化/天蝎蝎毒/赫尔墨斯标记/水瓶座沉默/魔矢/天罚/龙焰/共生死/谄媚/因果狙击不再命中双鱼座；位移（拉拽/瞬移/换位/摔投）仍允许；v16.63：不阻挡敌方攻击本体、也不计入敌方「就近原则」（不可选中单位）；v16.44：新增「可与敌方单位重合」（放置/移动/拉拽/瞬移同口径；同格时自动攻击/高亮/目标选择优先非双鱼）；v16.25：新增「不能攻击敌方本体」；v16.22：免疫秒杀/斩杀/鼠疫，下场判定只认非双鱼真实友方；白羊座 v16.42：驮起路径也接入位移免疫（飞马座不能再把白羊座/被驮友方拐走）；v16.33 每回合只能移动1次；v16.31 拉拽/吸引/换位/瞬移与「可重合单位不阻挡」口径统一；v16.32 敌方位移也拦截；狮子座 v11.23/11.24：只能同列前后移动
        // ── 十二宫第一批（v10.0 加入 + 后续修复） ──
        "天秤座": "v10.2", "巨蟹座": "v10.1", "水瓶座": "v10.1", "摩羯座": "v11.13",
        // ── 后续新卡 ──
        "刀魔": "v16.97",  // 10血；可与敌方重合；每4次普攻恢复技能次数并+3血；技能可在移动/攻击后使用，用后锁移动/攻击
        "燕隼": "v18.97",  // 新卡（隼袭：可与敌方重合/自由移动；普攻锁定曼哈顿≤2任一敌方单位或本体，位移至目标格[本体/城池内单位→对应城下]横扫该格2物伤，无视就近、不耗移动、本体仅城下+同列；击杀+1攻击，每回合限2次）
        "牧师": "v16.93",  // 新卡（九宫格治疗：每个我方回合开始时，给所在格及周围3×3内友方（不含自己）各恢复1生命）
        "占星师": "v12.5",
        "时之纱": "v16.20",  // 新卡（流沙之躯：免疫定身；光阴逆流：清零友方主动技能冷却，自身冷却=减少量×2；持续中的技能不可刷新）
        "鞑靼": "v16.56",  // 铳枪：同列所在格+前方两格 AOE 2/2/1，每段独立结算攻击侧加成（+1→3/3/2）；野蛮意志：霸体+伤害转护盾，持续4小回合；v16.56 起野蛮意志不受水瓶座技能封锁限制
        "斯巴达": "v11.52",  // 新卡（重装方阵：所在格+前方2格/自由移动/普攻减冷却；盾击：+2护盾/AOE1法伤/眩晕2，冷却5小回合）
        "蔷薇": "v16.83",  // v16.83：盟誓持续 6→7 小回合、冷却 12→11 小回合；新卡（盟誓：减伤/物伤+1/普攻回血）；v11.44 修复被魔矢人压到 0 攻时无法攻击（加伤失效）
        "强欲者": "v16.23",  // 反噬（原骤停改名）：达2层直接走爆牌路径 popUnit 移除，不触发复活/亡语/鼠疫/共生死；不回击杀归属，但 v16.23 起正常发放赏金，正常回卡池
        "涅墨西斯": "v11.28",  // 新卡（宿命反噬/因果狙击），v11.28 新增
        "傲慢者": "v11.21",  // 新卡（残血压制被动），v11.21 新增
        "嫉妒者": "v11.22",  // 新卡（属性复制/条件放置），v11.22 新增
        "凤凰座": "v16.91",  // v16.91：涅槃复活沿用最初助攻身份（同一击杀不重复计助攻）；旧 v11.25：涅槃复活重新应用永久装备（霜痕+1血），按登记规则增大版本号排图鉴前列
        "愤怒者": "v11.24",  // 新卡（攻击后刷新次数），v11.24 新增
        "懒惰者": "v16.81",  // v16.81：全场攻击也受显眼包嘲讽（原先按射程1判定，可绕过嘲讽打远处目标）；新卡（全场攻击/蓄力法伤）v11.24
        "色欲者": "v16.91",  // v16.91：死亡转化出的新色欲者继承旧色欲者助攻身份（同一击杀不重复计助攻）；v16.68：联机死亡转化弹窗按色欲者拥有方路由（死在对手回合也能让拥有方选择转化）；旧 v16.28：夺舍时只兑现被夺舍友方悬赏；色欲者自身悬赏延迟到最终未转化回卡池时兑现（旧 v16.24：新色欲者继承旧色欲者的连杀/悬赏；旧 v11.40：谄媚强化）
        "飞马座": "v16.42",  // v16.42：驮起接入位移免疫（不可被位移的友方无法被驮起；被驮友方变得不可位移时整组不能移动）；新卡（自由移动/驮起/霸体）v11.25
        "天龙座": "v18.45",  // 费用 3→2（v18.45）
        "天鹅座": "v11.26",  // 新卡（白天鹅/黑天鹅双形态），v11.26 新增
        "雷兵": "v11.29",  // 修改：生命5→4、埋雷仅3次→2次（v11.29），按登记规则增大版本号排图鉴前列
        "皇后": "v9.9", "不死鸟": "v9.3", "炸弹兵": "v16.21", "游击兵": "v8.9",  // 炸弹兵 v16.21：自爆死亡（自身造成）不发放悬赏
        // ── 早期新卡/修复（按更新日志标题与正文确认） ──
        "护援兵": "v16.85", "鼠疫": "v11.1", "火神": "v10.9", "赫尔墨斯": "v16.90",  // 护援兵 v16.85：瞬移落点容量走 canAddUnit（含皇后 +1 上限，支持进入 2 友方格）；旧 v16.31：可重合敌方不阻挡；赫尔墨斯 v16.90：击杀刷新不再被伤害后二次扣减
        "猎人": "v7.8", "大力士": "v16.72", "骑士": "v7.7",  // 大力士 v16.72：普攻补齐爱妃光环/反击增伤/炽炎加成（此前提前分支漏算）
        "斧兵": "v7.6", "弩手": "v7.6", "重斧兵": "v7.6", "双剑": "v16.38",  // 双剑 v16.37：攻击方式改为攻击按钮选格蓄力（镜中人式交互，普通攻击语义：不受致盲/技能封锁、不可打本体）
        "弱化师": "v7.5", "鹰眼": "v7.5", "催眠师": "v18.92", "雅典娜": "v16.92",  // 催眠师 v18.92：AI 每回合必晕一个敌人（含费机/军营等被动单位，hypnotistStun.bypassControlTargetFilter 跳过 v18.76 被动剔除）；雅典娜 v16.92：格挡判定后净化自身控制/负面（无论成功失败）
        "巫师": "v16.81", "参谋": "v7.2", "国王": "v7.2", "三刀": "v7.2", "武器商": "v16.62",  // 巫师 v16.81：转嫁目标强判显眼包（v16.80：转嫁选目标由列表弹窗改为「确认后高亮敌方单位 + 地图点击」）；武器商 v16.62：同格攻速×2 改为每单位每回合仅一次（分开再重合不叠加）
        "双刀": "v7.2", "费机": "v7.2", "士兵": "v7.2", "守卫": "v16.11", "显眼包": "v16.81",  // 显眼包 v16.81：嘲讽有效性统一入口 getValidAttackTaunters——懒惰者全场/掠影无视就近/同格不再死循环/天秤座动态射程/技能不认尸体，巫师转嫁强判
        "旗手": "v16.86", "琴魔": "v7.2", "风女": "v7.2", "净化师": "v7.1", "绫罗": "v18.86",  // 旗手 v16.86：免物伤目标过滤排除麻木者（麻木者不能获得减伤/免疫）
        // ── 老卡基线（v5.6 计分重构批次，无更早逐卡记录） ──
        "斩月": "v16.11", "血舞": "v11.92", "芭蕾舞者": "v19.27", "魔女": "v5.6", "爱妃": "v18.90", "鼓手": "v18.89",  // 芭蕾舞者 v19.27：「不受加成」卡面文案与公主统一；爱妃 v18.90：移除自身法伤减免，仅保留前方两格增伤光环；鼓手 v18.89：攻击0→1/射程0→1/生命3→2（v18.45 曾生命2→3）
        "戟兵": "v16.26", "暴食者": "v5.6", "追刃": "v5.6", "公主": "v19.27", "炽炎射手": "v5.6",  // 公主 v19.27：「不受加成」卡面文案与芭蕾舞者统一（任意伤害加成不吃，苍鹰/断脊/雷刃例外）；戟兵 v16.26：真伤不吃任何攻击侧加成
        "纱琳": "v18.80", "枷锁猎手": "v5.6", "猫": "v16.91",  // 纱琳 v18.80：卡面补充定身格持续 4 小回合（2 大回合）、踏入按剩余时长；猫 v16.91：九命复活沿用最初助攻身份（同一击杀不重复计助攻）；v16.26：真伤不吃任何攻击侧加成（v11.25：复活保留装备+普攻改真伤）
  "爱神": "v16.82", "调酒师": "v16.69",  // 爱神 v16.82：共生死绑定失败不再消耗一次（已被绑定/与第一步相同的单位在选择阶段就拦下，结算兜底回滚）；调酒师 v16.69：送酒「下次攻击×2」可加成真伤（其余物伤/法伤加成仍不吃）
        "号角兵": "v5.6", "中医": "v5.6", "机车党": "v5.6", "弓箭手": "v5.6", "酒鬼": "v16.29",  // 酒鬼 v16.29：无敌延迟死亡归属最后攻击者并兑现赏金
        "通讯员": "v16.11", "狂战士": "v16.17", "奴隶": "v18.85", "剑客": "v18.95", "超雄": "v16.11",
        "银运": "v5.6", "骷髅": "v16.11", "蟑螂": "v16.91", "风兵": "v5.6", "火人": "v16.96",  // 蟑螂 v16.91：城池复活沿用最初助攻身份（同一击杀不重复计助攻）；火人 v16.96：同列解控后恢复本回合行动（攻击/技能/移动显示）；v16.21 自爆死亡（自身造成）不发放悬赏
        "费者": "v18.81", "稻草人": "v16.55", "四眼仔": "v16.14", "同化师": "v16.27",  // 费者 v18.81：3级→2级；稻草人 v16.55：吸引落点若有无法与敌方重合的友方则吸引失败；v16.31：吸引落点与「可重合单位不阻挡」口径统一 + 吸引后触发白羊踩踏；同化师 v16.27：同化时彻底清理目标全部状态/装备/标记/绑定
        "魔矢人": "v5.6", "旋斧人": "v18.94", "盾兵": "v16.11", "塞壬": "v16.31", "牛仔": "v16.42",  // 旋斧人 v18.94：费用 1→2（其余数值不变）  // 牛仔 v16.42：拉人碰到不可位移友方而取消时回滚技能标记（可重选，不再废掉本回合技能）；塞壬/牛仔 v16.31：拉拽/拉人落点与「可重合单位不阻挡」口径统一（可拉入白羊座等可重合友方/敌方所在格）
        "歌女": "v16.42", "禁卫": "v18.97", "镜中人": "v18.42",  // 歌女 v16.42：换位碰到不可位移友方而取消时回滚技能标记（可重选）；v16.31：换位后显式触发白羊踩踏；镜中人 v18.42：本体点击敌方本体格时按正常攻城结算（原先只结算格子内单位，base 永远 0 伤害）；v11.35：新增「可自由前后左右移动」被动（v11.35）
        "掠影": "v16.81", "影舞姬": "v5.6",  // 掠影 v16.81：嘲讽判定不再按「更近敌人阻挡」拦（掠影无视就近，原先被前面小怪挡一下就能绕过显眼包嘲讽）；v16.73：爱妃光环改按「造成伤害的位置」判定（位移后目标格 / 定身时仍按目标格）
        "护盾": "v16.11", "军营": "v16.11", "无中生有": "v5.6", "标枪手": "v19.13", "麻木者": "v5.6",  // 标枪手 v19.13：击杀刷新改为普攻/突刺/技能统一生效；v16.64 突刺 AOE 范围
        "反击兵": "v16.11", "猫九命": "v5.6", "甘泉": "v5.6", "赫菲斯托斯": "v5.6", "法师": "v5.6",
    };
    // 版本号字符串 → 数值（major*100+minor），用于时间排序比较
    function cardVersionNum(v) {
        const m = String(v || '').match(/v(\d+)\.(\d+)/);
        if (!m) return 0;
        return parseInt(m[1]) * 100 + parseInt(m[2]);
    }

    // ===== AI 对战模式全局状态 =====
    let aiSide = -1;            // -1=无人机; 0=蓝方是AI; 1=红方是AI
    let aiDifficulty = 'normal'; // 'easy' | 'normal' | 'hard'
    let aiActing = false;        // AI 正在执行回合时为 true，用于自动响应弹窗
    let aiGameId = 0;            // 每次重置游戏递增，防止旧 AI 回合在新游戏中继续执行

    // 本机玩家阵营：联机按网络阵营；人机按人类一侧；热座/本地按当前回合方。
    // UI 手牌区/卡池「我方/敌方」等本地视角统一走这里，避免人机选红方时把 AI 手牌当成自己的。
    function getLocalSide() {
        if (typeof networkActive === 'function' && networkActive() && typeof networkMySide === 'function' && networkMySide() >= 0) return networkMySide();
        if (typeof aiSide === 'number' && aiSide >= 0) return 1 - aiSide;
        return (gameState && typeof gameState.turn === 'number') ? gameState.turn : 0;
    }
    // v18.41：本机人类是否可以操作当前回合。
    // 只判断 aiActing 不够——AI 回合异常时 aiActing 会被置 false，玩家就能选中 AI 单位/手牌、替 AI 结束回合。
    // 联机主机重放客机指令时 networkReplaying=true，必须放行。
    function isLocalHumanTurn() {
        if (!gameState) return false;
        if (typeof networkReplaying !== 'undefined' && networkReplaying) return true;
        if (typeof aiSide === 'number' && aiSide >= 0 && gameState.turn === aiSide) return false;
        if (typeof aiActing !== 'undefined' && aiActing) return false;
        return gameState.turn === getLocalSide();
    }

    // 游戏结束统一收尾防重入：整局只收尾一次（多路径——攻击本体/蓄力/死亡回合/投降求和——只弹一个结算面板、只回一次模式选择）
    let gameEndFinalized = false;

    let processingDeathIds = new Set();
    let lastDamageDealer = null;   // {name, side, id?} 记录最近一次造成伤害/秒杀的单位（用于击杀归属/助攻排除）
    let tooltip = null;
    let tooltipTimeout = null;
    let testPanelOverlay = null;
    let activeToast = null;
    let _renderUICount = 0;
    let _renderUIErrors = 0;

    function showToast(msg, duration = 1800) {
        if (activeToast) { activeToast.classList.add('toast-out'); const old = activeToast; setTimeout(() => { if (old && old.parentNode) old.remove(); }, 300); activeToast = null; }
        const toast = document.createElement('div');
        toast.className = 'game-toast';
        toast.innerText = translateText(msg); // i18n：en 时显示层翻译，网络同步仍用原文
        document.body.appendChild(toast);
        activeToast = toast;
        setTimeout(() => {
            if (toast && toast.parentNode) {
                toast.classList.add('toast-out');
                setTimeout(() => { if (toast && toast.parentNode) toast.remove(); }, 300);
            }
            if (activeToast === toast) activeToast = null;
        }, duration);
        // 远程联机：主机 toast 立即同步给客机（独立 fx 消息）
        if (typeof networkToast === 'function') networkToast('toast', [msg, duration]);
    }

    // 本地-only toast：不调用 networkToast（信息不对称技能（雅典娜格挡）的反馈仅己方可见，不跨端同步给对方）
    function showLocalToast(msg, duration = 1800) {
        if (activeToast) { activeToast.classList.add('toast-out'); const old = activeToast; setTimeout(() => { if (old && old.parentNode) old.remove(); }, 300); activeToast = null; }
        const toast = document.createElement('div');
        toast.className = 'game-toast';
        toast.innerText = translateText(msg);
        document.body.appendChild(toast);
        activeToast = toast;
        setTimeout(() => {
            if (toast && toast.parentNode) {
                toast.classList.add('toast-out');
                setTimeout(() => { if (toast && toast.parentNode) toast.remove(); }, 300);
            }
            if (activeToast === toast) activeToast = null;
        }, duration);
    }

    function showKillStreak(killerName, count, killerSide) {
        // 索引对齐：labels[2]='二杀'（连杀从1起算，count=1不显示）
        const labels = ['', '', '二杀', '三杀', '四杀', '五杀', '六杀', '七杀', '八杀', '九杀', '十杀'];
        if (count < 2) return;
        const text = count <= 10 ? labels[count] : `${count}杀`;
        const el = document.createElement('div');
        let cls = 'kill-streak-toast';
        if (count >= 7) cls += ' legendary';
        else if (count >= 5) cls += ' penta';
        el.className = cls;
        el.innerHTML = `${text}<br><span style="font-size:13px;font-weight:400;letter-spacing:2px;opacity:0.85">${cardNameDisplay(killerName)}</span>`;
        document.body.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.remove(); }, 3000);
        // v19.6：连杀 fx（含客机重放）统一走成就评估——连杀高手档位 + 角色连杀（仅本机阵营计入，幂等）
        if (typeof experienceEvaluateAchievements === 'function') {
            try { experienceEvaluateAchievements({ type: 'kill', side: killerSide, killerName: killerName, streak: count }); } catch (e) {}
        }
        // 远程联机：连杀特效立即同步给客机（独立 fx 消息）
        if (typeof networkToast === 'function') networkToast('streak', [killerName, count, killerSide]);
    }

    // ========== 首杀仪式（v19.1，v19.5 改侧边）==========
    // 全场第一杀：屏幕右侧的血红旗帜侧标（不再横贯棋盘中央，避免遮挡战场/与回合横幅叠压），
    // 按本机视角显示「你拿到首杀 / 对方拿到首杀」。纯展示：不改击杀归属/赏金/连杀，也不写战报；
    // 联机经 networkToast('firstBlood') 同步客机重放。侧边定位/动画全部在 style.css 的 .first-blood-banner。
    function showFirstBlood(killerName, killerSide) {
        if (typeof document === 'undefined') return;
        document.querySelectorAll('.first-blood-banner').forEach(el => el.remove());
        const localSide = (typeof getLocalSide === 'function') ? getLocalSide() : 0;
        const mine = killerSide === localSide;
        const el = document.createElement('div');
        el.className = 'first-blood-banner ' + (mine ? 'mine' : 'enemy');
        const title = document.createElement('div');
        title.className = 'first-blood-title';
        title.textContent = mine ? '🩸 首杀！' : '🩸 对方拿到首杀';
        const sub = document.createElement('div');
        sub.className = 'first-blood-sub';
        sub.textContent = `${killerName || '？'} · 本局第一滴血`;
        el.appendChild(title);
        el.appendChild(sub);
        document.body.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.remove(); }, 2400);
        if (typeof playSfx === 'function') playSfx('firstBlood');
        // v19.6：首杀 fx（含客机重放）走成就评估——「鲜血的味道？」= 本局首次造成或被造成击杀
        if (typeof experienceEvaluateAchievements === 'function') {
            try { experienceEvaluateAchievements({ type: 'kill', side: killerSide, killerName: killerName, streak: 1, firstBlood: true }); } catch (e) {}
        }
        if (typeof networkToast === 'function') networkToast('firstBlood', [killerName, killerSide]);
    }

    // ========== 斩杀仪式（v19.1）==========
    // 只由「攻击前被 v19.0 斩杀线预判、且本次攻击真的击杀」触发（见 battle-engine 的 _executePendingHit）。
    // 视觉：💀斩杀飘字 + ≤12 个骷髅碎粒 + 屏幕边缘短红光；特效强度=减弱时只保留静态飘字。
    function showExecuteFx(row, col, name, killerSide) {
        if (typeof document === 'undefined') return;
        if (typeof showFloatText === 'function') showFloatText(row, col, '💀 斩杀！', 'crit', { localOnly: true });
        const level = (typeof fxLevel === 'function') ? fxLevel() : 'full';
        if (level !== 'reduced') {
            try {
                const grid = document.getElementById('gameGrid');
                const cell = grid && grid.children[row * 3 + col];
                const rect = cell ? cell.getBoundingClientRect() : null;
                const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
                const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
                const particles = document.createElement('div');
                particles.className = 'execute-particles';
                particles.style.left = cx + 'px';
                particles.style.top = cy + 'px';
                const count = level === 'lite' ? 6 : 12;
                for (let i = 0; i < count; i++) {
                    const p = document.createElement('i');
                    p.className = 'execute-particle';
                    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
                    const dist = 26 + Math.random() * 34;
                    p.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
                    p.style.setProperty('--dy', (Math.sin(ang) * dist - 18).toFixed(1) + 'px');
                    p.style.animationDelay = (Math.random() * 0.06).toFixed(2) + 's';
                    particles.appendChild(p);
                }
                document.body.appendChild(particles);
                setTimeout(() => { if (particles.parentNode) particles.remove(); }, 900);
                if (level === 'full') {
                    const edge = document.createElement('div');
                    edge.className = 'execute-edge-flash';
                    document.body.appendChild(edge);
                    setTimeout(() => { if (edge.parentNode) edge.remove(); }, 520);
                }
            } catch (e) { /* 展示层容错：粒子失败不影响战斗 */ }
        }
        if (typeof playSfx === 'function') playSfx('execute');
        if (typeof vibrate === 'function') vibrate('execute');
        // v19.6：斩杀仪式不再单独挂成就（成就改由击杀/连杀/结算口径统一评估）
        if (typeof networkToast === 'function') networkToast('execute', [row, col, name, killerSide]);
    }

    // ========== 回合切换横幅（v18.98）==========
    // 回合结束切到另一方时，屏幕中央弹出醒目的「XX回合」横幅，让回合切换一目了然：
    // 联机/人机按本机视角显示「你的回合 / 对方回合 / AI 回合」；热座显示「蓝方回合 / 红方回合」。
    // 纯展示不拦截点击（pointer-events:none），约1.8秒自动淡出；z-index 低于预牌/弃牌(3000)与确认/选择(6000)弹窗，
    // 回合开始弹出的蓄力选择等决策弹窗不会被横幅盖住。
    // 联机：主机在 startTurn 包装层内调用（networkTurnSetupDepth>0），经 networkToast 发独立 fx 消息，客机 networkReplayFx 重放。
    function showTurnBanner(side, bigRound) {
        if (typeof document === 'undefined' || !gameState) return;
        const old = document.querySelector('.turn-banner');
        if (old && old.parentNode) old.remove();
        const sideName = side === 0 ? trText('蓝方', 'Blue') : trText('红方', 'Red');
        const roundText = trText(`第 ${bigRound || 1} 大回合`, `Big round ${bigRound || 1}`);
        const online = typeof networkActive === 'function' && networkActive();
        const vsAI = typeof aiSide === 'number' && aiSide >= 0;
        let title, hint, sub;
        if (online || vsAI) {
            if (side === getLocalSide()) { title = trText('你的回合', 'Your Turn'); hint = trText('请操作', 'Make your move'); }
            else if (vsAI && side === aiSide) { title = trText('AI 回合', 'AI Turn'); hint = trText('思考中…', 'Thinking…'); }
            else { title = trText('对方回合', "Opponent's Turn"); hint = trText('等待中…', 'Waiting…'); }
            sub = `${roundText} · ${sideName} · ${hint}`;
        } else {
            title = side === 0 ? trText('蓝方回合', 'Blue Turn') : trText('红方回合', 'Red Turn');
            hint = trText('请操作', 'Make your move');
            sub = `${roundText} · ${hint}`;
        }
        const el = document.createElement('div');
        el.className = 'turn-banner ' + (side === 0 ? 'side-blue' : 'side-red');
        const titleEl = document.createElement('div');
        titleEl.className = 'turn-banner-title';
        titleEl.innerText = `${side === 0 ? '🔵' : '🔴'} ${title}`;
        const subEl = document.createElement('div');
        subEl.className = 'turn-banner-sub';
        subEl.innerText = sub;
        el.appendChild(titleEl);
        el.appendChild(subEl);
        document.body.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.remove(); }, 2200);
        // 远程联机：回合横幅同步给客机（客机端 networkToast 因非主机自动空操作，不会回传）
        if (typeof networkToast === 'function') networkToast('turnBanner', [side, bigRound]);
    }

    // ========== 战报日志渲染（分类着色 + 工具栏 + 智能滚动）==========
    // 日志消息分类：根据前缀 emoji 与关键词归类，用于着色与过滤
    function classifyLogMsg(msg) {
        if (/^\s*=====/.test(msg)) return 'divider';
        if (/🤖|大师策略/.test(msg)) return 'ai';
        if (/小回合开始|回合开始|费用 \+|费用保持|行动干扰|征收/.test(msg)) return 'turn';
        if (/发动|使用技能|技能|施放|送酒|驮起|蓄势/.test(msg)) return 'skill';
        if (/被消灭|击杀|斩杀|秒杀|阵亡|被消灭！/.test(msg)) return 'kill';
        if (/助攻/.test(msg)) return 'kill';  // v16.90：助攻行归入战斗日志，过滤「战斗」时不丢
        if (/死亡|复活|涅槃|被弃掉|回到卡池/.test(msg)) return 'death';
        if (/恢复\d|回复|生命回满|治疗|\+\d+ 生命|雅歌/.test(msg)) return 'heal';
        if (/受到|伤害|物伤|法伤|真伤|护盾|抵挡|格挡/.test(msg)) return 'dmg';
        if (/放置|获得|抽到|选了/.test(msg)) return 'place';
        if (/移动至|位移|撤退|跳向/.test(msg)) return 'move';
        return 'sys';
    }

    // 将消息中的数字高亮（内部消息已 escape，无 XSS 风险）
    // v16.42：跳过 HTML 数字实体（如 &#39;）——原正则会把实体里的 39 也包成 <b>，导致撇号显示成「&#39;」乱码
    function highlightLogNums(s) {
        return s.replace(/&#\d+;|(-?\d+)/g, (m, d) => (d !== undefined ? '<b class="log-num">' + d + '</b>' : m));
    }

    // 日志过滤标签 → 是否为战斗类条目
    const LOG_BATTLE_CATS = ['dmg', 'kill', 'death', 'heal', 'skill'];
    function isBattleLogCat(cat) { return LOG_BATTLE_CATS.indexOf(cat) >= 0; }

    // 工具栏（sticky）：标题 + 过滤 + 自动滚动 + 清空，仅注入一次
    function ensureLogToolbar(logDiv) {
        if (logDiv.querySelector('.log-toolbar')) return;
        if (window.__logAutoScroll === undefined) window.__logAutoScroll = true;
        const bar = document.createElement('div');
        bar.className = 'log-toolbar';
        bar.innerHTML =
            '<span class="lt-title">📜 战报</span>' +
            '<button class="lt-btn active" data-filter="all">全部</button>' +
            '<button class="lt-btn" data-filter="battle">战斗</button>' +
            '<button class="lt-btn" data-filter="system">系统</button>' +
            '<button class="lt-btn" data-filter="highlight" title="只看本机阵营的击杀/斩杀">⭐ 我的高光</button>' +
            '<span class="lt-spacer"></span>' +
            '<button class="lt-btn lt-icon" id="logAutoScrollBtn" title="自动滚动开关">⬇</button>';
        bar.addEventListener('click', function (e) {
            const btn = e.target.closest('button');
            if (!btn) return;
            if (btn.dataset.filter) {
                setLogFilter(btn.dataset.filter, bar);
            } else if (btn.id === 'logAutoScrollBtn') {
                window.__logAutoScroll = (window.__logAutoScroll === false);
                btn.classList.toggle('off', window.__logAutoScroll === false);
                if (window.__logAutoScroll) logDiv.scrollTop = logDiv.scrollHeight;
            }
        });
        logDiv.appendChild(bar);
    }

    // v19.2：战报「我的高光」——只显示本机阵营造成的击杀/斩杀行。
    // 击杀行由 appendLogText 从「被蓝方/红方 X 击杀」解析出 killSide，联机客机重放同一文本也能识别。
    function isHighlightLogEntry(entry) {
        if (!entry || !entry.dataset) return false;
        let local = 0;
        try { local = (typeof getLocalSide === 'function') ? getLocalSide() : (gameState ? gameState.turn : 0); } catch (e) { local = 0; }
        return entry.dataset.killSide === String(local) || entry.dataset.highlight === '1';
    }

    function setLogFilter(f, bar) {
        window.__logFilter = f;
        bar.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('active', b.dataset.filter === f));
        const logDiv = document.getElementById('log');
        if (!logDiv) return;
        logDiv.querySelectorAll('.log-entry').forEach(function (n) {
            const cat = n.dataset.cat;
            let show = true;
            if (f === 'battle') show = isBattleLogCat(cat);
            else if (f === 'system') show = !isBattleLogCat(cat);
            else if (f === 'highlight') show = isHighlightLogEntry(n);
            n.style.display = show ? '' : 'none';
        });
        logDiv.querySelectorAll('.log-divider').forEach(function (n) {
            n.style.display = (f === 'battle' || f === 'highlight') ? 'none' : '';
        });
        logDiv.scrollTop = logDiv.scrollHeight;
    }

    function appendLogText(msg) {
        // 仅显示日志文本（复盘统计/网络缓冲不在此处理）——客机重放快照日志时用它避免 matchStats 重复累加
        const logDiv = document.getElementById('log');
        if (!logDiv) return;
        ensureLogToolbar(logDiv);
        // 智能滚动：仅当用户已贴底时才跟随滚动（回看历史时不打扰）
        const nearBottom = logDiv.scrollHeight - logDiv.scrollTop - logDiv.clientHeight < 40;
        const cat = classifyLogMsg(msg);
        const p = document.createElement('div');
        if (cat === 'divider') {
            // 回合分隔条：「===== 玩家蓝方 回合 =====」→ 居中标题两侧渐变线
            p.className = 'log-divider';
            const title = escapeHtml(translateText(msg)).replace(/={2,}/g, '').trim();
            p.innerHTML = '<span>' + (title || '回合') + '</span>';
            p.dataset.cat = 'divider';
        } else {
            p.className = 'log-entry cat-' + cat;
            p.dataset.cat = cat;
            // v19.2：标记击杀方，供「我的高光」过滤（联机客机重放同一文本同样可解析）
            const killSideM = String(msg).match(/被(蓝方|红方)\s+.*?击杀/);
            if (killSideM) p.dataset.killSide = killSideM[1] === '蓝方' ? '0' : '1';
            if (/💀\s*斩杀|斩杀！/.test(String(msg))) p.dataset.highlight = '1';
            p.innerHTML = '<i class="log-dot"></i><span>' + highlightLogNums(escapeHtml(translateText(msg))) + '</span>';
        }
        logDiv.appendChild(p);
        // v16.42：新条目也要遵循当前过滤（原实现只在点击过滤按钮时处理已有条目，新日志无视过滤直接显示）
        const curFilter = window.__logFilter || 'all';
        if (cat === 'divider') {
            if (curFilter === 'battle' || curFilter === 'highlight') p.style.display = 'none';
        } else if (curFilter === 'battle' && !isBattleLogCat(cat)) {
            p.style.display = 'none';
        } else if (curFilter === 'system' && isBattleLogCat(cat)) {
            p.style.display = 'none';
        } else if (curFilter === 'highlight' && !isHighlightLogEntry(p)) {
            p.style.display = 'none';
        }
        // 隐藏空状态提示
        const empty = logDiv.querySelector('.log-empty');
        if (empty) empty.style.display = 'none';
        // 日志条数上限 300（不含工具栏），保留更长战斗记录
        const entries = logDiv.querySelectorAll('.log-entry, .log-divider');
        if (entries.length > 300) entries[0].remove();
        if (window.__logAutoScroll && nearBottom) logDiv.scrollTop = logDiv.scrollHeight;
        console.log(msg);
    }

    function addLog(msg) {
        appendLogText(msg);
        recordMatchEvent(msg);
        // 远程联机：主机日志缓冲，随状态快照同步给客机
        if (typeof networkLog === 'function') networkLog(msg);
    }

    // ========== 对局事件记录系统（用于复盘）==========
    // 将日志消息分类为结构化事件，用于复盘分析和AI点评
    function recordMatchEvent(msg) {
        if (!gameState.matchEvents) return;
        const cat = categorizeEvent(msg);
        const event = {
            turn: gameState.turn,
            turnCount: gameState.matchStats ? gameState.matchStats.turnCount : 0,
            msg: msg,
            category: cat.category,
            tactic: cat.tactic || null,
            side: cat.side,
            timestamp: Date.now()
        };
        gameState.matchEvents.push(event);
        updateMatchStats(event);
    }

    // 战术事件识别：从日志消息中识别具体的战术行为类型
    function detectTactic(msg) {
        if (msg.includes('使用技能秒杀') || /Knight.*execut/.test(msg)) return 'knight_execute';
        if (msg.includes('斩月斩杀') || msg.includes('斩月共斩杀') || /Crescent Blade.*execut|executed by Crescent/.test(msg)) return 'zhanyue_execute';
        if (msg.includes('受武器商加持') || /boosted by the Arms Dealer/.test(msg)) return 'weaponsmith_buff';
        if ((msg.includes('纱琳将') && msg.includes('定身')) || msg.includes('纱琳对该格下咒') || msg.includes('被纱琳定身') || /rooted by Shalin/.test(msg)) return 'shaLin_lockdown';
        if (msg.includes('摔到') || /slam/.test(msg)) return 'wrestler_throw';
        if (msg.includes('拉至') || /pull(ed|s)? /.test(msg)) return 'pull';
        if (msg.includes('共生死') || /linked fate/i.test(msg)) return 'cupid_bind';
        if (msg.includes('护盾') && (msg.includes('抵消') || msg.includes('抵挡')) || /shield.*(negat|block|absorb)/.test(msg)) return 'shield_block';
        if (msg.includes('自带护盾破碎') && msg.includes('绝对免疫') || /innate shield.*(break|shatter).*absolute/i.test(msg)) return 'absolute_immunity';
        if (msg.includes('鼓手鼓舞') || /inspire/i.test(msg)) return 'drummer_buff';
        if (msg.includes('酒类强化') || /wine/i.test(msg)) return 'alcohol_boost';
        if (msg.includes('触发暴击') || /critical/i.test(msg)) return 'critical_hit';
        if (msg.includes('鼠疫') && (msg.includes('扩散') || msg.includes('感染')) || /Plague.*(spread|infect)/.test(msg)) return 'plague_spread';
        if ((msg.includes('复活') || /reviv/i.test(msg)) && !msg.includes('无法') && !msg.includes('失败') && !msg.includes('用完') && !msg.includes('次数') && !/cannot|fail|used up|exhausted/.test(msg)) return 'revive';
        if (msg.includes('行动干扰生效') || msg.includes('启动行动干扰') || /Action Jam/.test(msg)) return 'nerd_jam';
        if (msg.includes('禁卫禁用') || /disable.*hand|Disable Opponent/.test(msg)) return 'jinwei_disable';
        if (msg.includes('被眩晕') || /stun/.test(msg)) return 'stun';
        if (msg.includes('蓄力横扫') || msg.includes('横扫蓄力') || msg.includes('双剑延迟AOE对') || /sweep charge|charge sweep/i.test(msg)) return 'sweep_charge';
        if (msg.includes('血舞击杀') || /Blood Dance.*kill/.test(msg)) return 'blood_dance_kill';
        if (msg.includes('饥饿击杀') || /Glutton.*kill/.test(msg)) return 'hunger_kill';
        if (msg.includes('代为承受') || /suffers instead/.test(msg)) return 'guard_substitute';
        if (msg.includes('爱妃庇护') || /Consort shelter/.test(msg)) return 'aifei_aura';
        if (msg.includes('旗手庇护') || /Banner Bearer shelter|flag.*shelter/.test(msg)) return 'flag_bearer';
        return null;
    }

    // 事件分类：根据日志内容判断事件类型，side 为当前回合方
    function categorizeEvent(msg) {
        let category = 'other';
        const actingSide = gameState.turn;

        // v19.5：试炼塔每层开局日志为「本层开始」（非「游戏开始」），同样属于 game_start——
        // 否则 matchStats.startTime 恒为 0，roguelikeFinishBattle 的「最快通层」个人纪录永远不会记录。
        if (msg.includes('游戏开始') || msg.includes('本层开始') || /Game Start/.test(msg)) category = 'game_start';
        else if (msg.includes('游戏结束') || /Game Over/.test(msg)) category = 'game_end';
        else if (msg.includes('小回合开始') || /start of turn/.test(msg)) category = 'turn';
        else if (msg.includes('放置') || /place/.test(msg)) category = 'card_play';
        else if (msg.includes('combo') || msg.includes('连携') || /combo/.test(msg)) category = 'combo';
        else if (msg.includes('攻击对方本体') || msg.includes('攻击敌方本体') || msg.includes('蓄力攻击敌方本体') || msg.includes('超级蓄力攻击敌方本体') || /attack(s|ed)? (the |the enemy )?base/.test(msg)) category = 'base_damage';
        else if (msg.includes('被消灭') || /was eliminated|died|fell/.test(msg)) category = 'unit_death';
        else if (msg.includes('[助攻]') || msg.includes('助攻：')) category = 'assist';
        else if (msg.includes('秒杀') || /execut/.test(msg)) category = 'skill_kill';
        else if (msg.includes('蓄力') || /charge/.test(msg)) category = 'charge';
        else if (msg.match(/技能|送酒|治疗|净化|定身|拉拽|弱化|致盲|眩晕|护盾|拉至|摔到|瞬移|标记|斩杀/) || /skill|heal|purif|root|pull|weaken|blind|stun|shield|mark/.test(msg)) category = 'skill';
        // v16.48：applyDamageWithSource 的实际伤害日志格式为「X 受到 2 伤害，剩余生命 3」/
        // 「同化者受到 2 伤害，共享生命」/「受到1点鼠疫伤害（剩余❤️3）」；旧条件「攻击造成」已不匹配。
        // 这里只认带「剩余/共享生命/当前生命」的实际扣血行，避免把减伤/鼓舞/护盾吸收等提示误记成伤害。
        // v18.57：扣血行改为「A 对 B 造成 N 点物伤/法伤/真伤（剩余❤️X）」，补一条新格式匹配。
        else if (/受到[^。；]*?\d+\s*(?:点)?[^。；]*?伤害[^。；]*?(?:剩余|共享生命|当前生命)/.test(msg)
            || /造成\s*\d+\s*点(?:物伤|法伤|真伤)/.test(msg)) category = 'damage';
        else if (msg.includes('移动至') || /move/.test(msg)) category = 'move';

        return { category, side: actingSide };
    }

    // ===== 多维度计分数据采集辅助（v5.6）=====
    // 安全累加：matchStats 或字段不存在时静默跳过（防旧快照/异常状态崩溃）
    function statAdd(side, key, amt) {
        if (!gameState || !gameState.matchStats) return;
        const bucket = gameState.matchStats[key];
        if (!bucket) return;
        bucket[side] = (bucket[side] || 0) + (amt || 1);
    }

    // 更新比赛统计数据
    function updateMatchStats(event) {
        const stats = gameState.matchStats;
        if (!stats) return;
        // 字段级防御：确保 v5.6 计分字段存在（防旧快照/异常状态下访问 undefined 抛错中断 startTurn/技能/击杀流程）
        const _scoreFields = ['energySpent', 'energyGained', 'shieldAbsorbed', 'controlApplied', 'tauntEffective', 'comebackKills', 'comebackDefends'];
        for (const k of _scoreFields) {
            if (!stats[k]) stats[k] = {0: 0, 1: 0};
        }
        const side = event.side;

        // 记录战术事件统计
        if (event.tactic) {
            if (!stats.tacticalEvents[event.tactic]) {
                stats.tacticalEvents[event.tactic] = { count: 0, side: side };
            }
            stats.tacticalEvents[event.tactic].count++;
            stats.tacticalEvents[event.tactic].side = side;
        }

        switch (event.category) {
            case 'game_start':
                stats.startTime = Date.now();
                break;
            case 'card_play':
                // v16.54：cardsPlayed 在 placeUnit / 无中生有 / 鼠疫 / 护盾的实际消耗点累计；
                // 不再按「放置」日志统计（旧实现会把骷髅分裂、禁卫提示等也算成出牌，并漏掉功能卡）。
                break;
            case 'unit_death':
                // 受害者方仍从日志解析（unitsLost 保留原有口径）；击杀数/残血反杀已在 removeUnit 死亡落点直接累计。
                {
                    const victimM = event.msg.match(/（(蓝方|红方)）被消灭/);
                    const victimSide = victimM ? (victimM[1] === '蓝方' ? 0 : 1) : -1;
                    if (victimSide >= 0) stats.unitsLost[victimSide]++;
                }
                break;
            case 'base_damage':
                if (side >= 0) {
                    const m = event.msg.match(/(\d+)\s*伤害/);
                    if (m) { stats.baseDamage[side] += parseInt(m[1]); stats.totalDamage[side] += parseInt(m[1]); }
                    // 竞技：残血坚守（受击方城池≤30%仍存活，翻盘指数）
                    const defSide = 1 - side;
                    const dp = gameState.players && gameState.players[defSide];
                    if (dp && dp.maxHp > 0 && dp.hp <= dp.maxHp * 0.3) {
                        if (!stats.comebackDefends[defSide]) stats.comebackDefends[defSide] = 0;
                        stats.comebackDefends[defSide]++;
                    }
                }
                break;
            case 'damage':
                // v16.48：totalDamage 在 applyDamageWithSource 的伤害落点按 source.side 直接累计，
                // 这里不再从日志二次累加（避免重复，也避免反击/反伤被算到当前回合方）。
                break;
            case 'skill':
            case 'skill_kill':
            case 'charge':
                // v16.49：skillsUsed 改为在技能完成入口（finishDeclarativeSkill / 自爆 / 空放）直接累计，
                // 不再根据「技能/护盾/眩晕…」日志猜测——旧实现把护盾、行动干扰、被动刷新等日志也算成技能。
                // 策略：控制链覆盖（眩晕/定身/沉默/弱化/致盲/拉拽/冰冻等，按施放方记一次）
                // v16.92：净化战报虽然列出被清除的眩晕/沉默…，但这是解除控制而非施加控制，不计 controlApplied。
                {
                    const isCleanseLog = /被净化|净化自身|purified|cleanses itself/i.test(event.msg);
                    // v18.57：状态倒计时/跳过行动提醒不是「本次施加控制」，不计入 controlApplied
                    //（原实现把「处于眩晕，无法行动」「致盲剩余 N 回合」也按技能日志累计，控制队会虚高）。
                    const isStatusReminder = /无法行动|失效|中断|结束|解除|到期|剩余\s*\d+\s*(?:小)?回合|冷却(?:剩余|就绪)|倒计时/.test(event.msg);
                    if (side >= 0 && !isCleanseLog && !isStatusReminder && (event.msg.includes('眩晕') || event.msg.includes('定身') || event.msg.includes('沉默') || event.msg.includes('弱化') || event.msg.includes('致盲') || event.msg.includes('拉拽') || event.msg.includes('拉至') || event.msg.includes('冰冻'))) {
                        if (!stats.controlApplied[side]) stats.controlApplied[side] = 0;
                        stats.controlApplied[side]++;
                    }
                }
                break;
            case 'combo':
                if (side >= 0) stats.comboCount[side]++;
                break;
        }
    }

    // ===== 助攻系统（v16.90）=====
    // 事件只存 4 个字段；显示名/阵营另存模块级缓存，保证「助攻者已死亡并被移出棋盘」时仍能播报。
    const _assistUnitInfo = new Map();
    // 复活链别名（v16.91）：新身体 id -> 最初单位 id。存在模块级 Map 而不是只放在单位上，
    // 是为了让「单位已离场后由延迟效果/地雷等临时 source（只带 id）造成的交互」也能折算回助攻身份。
    const _assistLineageAliases = new Map();

    // 清空助攻记录（重开对局时调用，防止旧局 ID / 名称串场）
    function resetAssistTracking() {
        _assistUnitInfo.clear();
        _assistLineageAliases.clear();
        if (gameState) gameState.assistEvents = [];
    }

    // 助攻身份（v16.91）：死亡后复活的单位沿用复活链最初单位 ID 作为助攻身份。
    // 未复活单位没有 _assistLineageId，身份即自身 id（懒初始化，不侵入所有创建路径）。
    function getAssistIdentityId(unit) {
        if (!unit) return null;
        if (unit._assistLineageId !== null && unit._assistLineageId !== undefined) return unit._assistLineageId;
        return (unit.id !== null && unit.id !== undefined) ? unit.id : null;
    }

    // 复活/重生时继承原单位的助攻身份：新身体与旧身体在助攻口径上是同一个单位，
    // 同一击杀内只计一次（蟑螂/猫/凤凰座/色欲者等所有「换新对象」的复活路径共用）。
    function inheritAssistLineage(newUnit, oldUnit) {
        if (!newUnit || !oldUnit) return;
        const root = getAssistIdentityId(oldUnit);
        if (root === null || root === undefined) return;
        newUnit._assistLineageId = root;
        if (newUnit.id !== null && newUnit.id !== undefined) _assistLineageAliases.set(String(newUnit.id), root);
    }

    // 身份变更（同化/变形）时清除助攻继承：新身体不再是原复活链的单位，避免旧别名串到新卡名。
    function clearAssistLineage(unit) {
        if (!unit) return;
        unit._assistLineageId = null;
        if (unit.id !== null && unit.id !== undefined) _assistLineageAliases.delete(String(unit.id));
    }

    // 镜像 / 双子幻影 → 本体 ID；复活单位 → 复活链最初 ID；其余原样返回。
    // 支持传单位对象、{id,...} 临时 source 或裸 id。
    function resolveAssistRealId(unitOrId) {
        if (unitOrId === null || unitOrId === undefined) return null;
        const isObject = (typeof unitOrId === 'object');
        const rawId = isObject ? unitOrId.id : unitOrId;
        if (rawId === null || rawId === undefined) return null;
        const findUnit = (id) => (id !== null && id !== undefined && gameState && Array.isArray(gameState.units))
            ? gameState.units.find(u => String(u.id) === String(id)) || null
            : null;
        let unit = null;
        if (isObject && (unitOrId.isMirror || unitOrId.isTwinPhantom)) {
            unit = unitOrId;
        } else {
            unit = findUnit(rawId);
        }
        let resolvedId = rawId;
        let mapped = false;
        if (unit && unit.isMirror && unit.mirrorSourceId !== null && unit.mirrorSourceId !== undefined) {
            resolvedId = unit.mirrorSourceId;
            mapped = true;
        } else if (unit && unit.isTwinPhantom && unit.twinMasterId !== null && unit.twinMasterId !== undefined) {
            resolvedId = unit.twinMasterId;
            mapped = true;
        }
        if (mapped) {
            // 镜像/幻影的本体若也经历过复活，继续折算到最初身份，避免旧/新本体各记一次
            const master = findUnit(resolvedId);
            let masterIdentity = getAssistIdentityId(master);
            if (masterIdentity === null || masterIdentity === undefined) {
                masterIdentity = _assistLineageAliases.get(String(resolvedId));
            }
            if (masterIdentity !== null && masterIdentity !== undefined) {
                _assistLineageAliases.set(String(resolvedId), masterIdentity);
                return masterIdentity;
            }
            return resolvedId;
        }
        const identityUnit = unit || (isObject ? unitOrId : null);
        const ownIdentity = getAssistIdentityId(identityUnit);
        if (ownIdentity !== null && ownIdentity !== undefined && String(ownIdentity) !== String(rawId)) {
            _assistLineageAliases.set(String(rawId), ownIdentity);
            return ownIdentity;
        }
        const aliased = _assistLineageAliases.get(String(rawId));
        if (aliased !== undefined) return aliased;
        return (ownIdentity !== null && ownIdentity !== undefined) ? ownIdentity : rawId;
    }

    // 按 ID 找单位：优先真实 id；复活单位已换新 id 时，按 _assistLineageId 找回当前身体。
    function findAssistUnitById(id) {
        if (id === null || id === undefined || !gameState || !Array.isArray(gameState.units)) return null;
        return gameState.units.find(u => String(u.id) === String(id))
            || gameState.units.find(u => u._assistLineageId !== null && u._assistLineageId !== undefined && String(u._assistLineageId) === String(id))
            || null;
    }

    // 记录事件参与者的显示名/阵营。优先读场上真实单位；单位已离场时用传入 source/target 兜底。
    function rememberAssistUnitInfo(id, ref) {
        if (id === null || id === undefined) return;
        const found = findAssistUnitById(id);
        const name = (found && found.cardName) || (ref && ref.cardName) || null;
        if (!name) return;
        const rawSide = found ? found.side : (ref ? ref.side : null);
        const side = (rawSide === 0 || rawSide === 1) ? rawSide : null;
        _assistUnitInfo.set(String(id), { id: id, name: name, side: side });
    }

    // 埋点统一入口：镜像/幻影折算本体；非法来源静默忽略。
    function recordAssistEvent(type, source, target) {
        if (!gameState || !type) return null;
        if (!Array.isArray(gameState.assistEvents)) gameState.assistEvents = [];
        const sourceId = resolveAssistRealId(source);
        const targetId = resolveAssistRealId(target);
        if (sourceId === null || sourceId === undefined || targetId === null || targetId === undefined) return null;
        const rawTurn = (gameState.matchStats && gameState.matchStats.turnCount);
        const turn = (typeof rawTurn === 'number' && isFinite(rawTurn)) ? rawTurn : 0;
        const event = { turn: turn, type: type, sourceId: sourceId, targetId: targetId };
        gameState.assistEvents.push(event);
        rememberAssistUnitInfo(sourceId, source);
        rememberAssistUnitInfo(targetId, target);
        return event;
    }

    // 生命周期：turn < 当前小回合 - 5 的事件过期；同时清掉不再被任何事件引用的名称缓存，控制内存。
    function pruneAssistEvents(currentTurn = null) {
        if (!gameState) return;
        if (!Array.isArray(gameState.assistEvents)) { gameState.assistEvents = []; _assistUnitInfo.clear(); return; }
        const raw = (currentTurn === null || currentTurn === undefined)
            ? (gameState.matchStats && gameState.matchStats.turnCount)
            : currentTurn;
        const turn = (typeof raw === 'number' && isFinite(raw)) ? raw : 0;
        const cutoff = turn - 5;
        gameState.assistEvents = gameState.assistEvents.filter(ev => {
            if (!ev) return false;
            const evTurn = (typeof ev.turn === 'number' && isFinite(ev.turn)) ? ev.turn : 0;
            return evTurn >= cutoff;
        });
        const activeIds = new Set();
        for (const ev of gameState.assistEvents) {
            activeIds.add(String(ev.sourceId));
            activeIds.add(String(ev.targetId));
        }
        for (const key of Array.from(_assistUnitInfo.keys())) {
            if (!activeIds.has(key)) _assistUnitInfo.delete(key);
        }
    }

    // 助攻判定（唯一口径）：
    // a) C 对 A 施加 buff；b) B 攻击过 C；c) C 对 B 施加控制；d) C 攻击过 B。
    // 任一条件满足即入选，Set 严格去重；排除击杀者 A 与死者 B。返回助攻者 ID 列表。
    function calculateAssists(killerId, victimId) {
        const killer = resolveAssistRealId(killerId);
        const victim = resolveAssistRealId(victimId);
        if (killer === null || killer === undefined || victim === null || victim === undefined) return [];
        const sameId = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
        const seen = new Set();
        const result = [];
        const add = (id) => {
            if (id === null || id === undefined) return;
            if (sameId(id, killer) || sameId(id, victim)) return;
            const key = String(id);
            if (seen.has(key)) return;
            seen.add(key);
            result.push(id);
        };
        const events = Array.isArray(gameState.assistEvents) ? gameState.assistEvents : [];
        for (const ev of events) {
            if (!ev || !ev.type) continue;
            const sourceId = resolveAssistRealId(ev.sourceId);
            const targetId = resolveAssistRealId(ev.targetId);
            if (ev.type === 'buff') {
                // 条件 a：C -> A
                if (sameId(targetId, killer)) add(sourceId);
            } else if (ev.type === 'control') {
                // 条件 c：C -> B
                if (sameId(targetId, victim)) add(sourceId);
            } else if (ev.type === 'attacked') {
                // 条件 b：B -> C；条件 d：C -> B
                if (sameId(sourceId, victim)) add(targetId);
                if (sameId(targetId, victim)) add(sourceId);
            }
        }
        return result;
    }

    // 助攻者显示信息：场上单位优先，离场单位走名称缓存（死人助攻仍可播报）。
    function getAssistUnitInfo(id) {
        if (id === null || id === undefined) return null;
        const found = findAssistUnitById(id);
        if (found) return { id: found.id, name: found.cardName, side: found.side };
        const cached = _assistUnitInfo.get(String(id));
        return cached ? { id: id, name: cached.name, side: cached.side } : null;
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function showTooltip(content, x, y, autoHideMs = 4000) {
        if (!tooltip) { tooltip = document.createElement('div'); tooltip.className = 'tooltip'; tooltip.setAttribute('aria-hidden', 'true'); document.body.appendChild(tooltip); }
        tooltip.innerHTML = escapeHtml(content).replace(/\n/g, '<br>');
        tooltip.style.left = (x + 12) + 'px';
        tooltip.style.top = (y + 12) + 'px';
        tooltip.style.display = 'block';
        // v17.56：悬停提示淡入/浮起（先显示再下一帧加类，保证过渡生效）
        void tooltip.offsetWidth;
        tooltip.classList.add('tooltip-visible');
        tooltip.setAttribute('aria-hidden', 'false');
        clearTimeout(tooltipTimeout);
        // autoHideMs <= 0：不自动隐藏（悬停提示由 mouseout/点击/滚动关闭）
        if (autoHideMs > 0) tooltipTimeout = setTimeout(hideTooltip, autoHideMs);
        else tooltipTimeout = null;
        return tooltip;
    }

    // 淡出：只摘 class，等 CSS 过渡结束再关 display（不打断动画）
    // ========== v17.68：统一「等待玩家选目标/选格」状态 ==========
    // 7 个 pending 态共用：技能选目标 / 影舞姬滑步 / 镜中人攻击 / 双剑选格 / 装备穿戴 / 巫师转嫁 / 猎人秒杀
    // 这些状态下只允许：点棋盘格子或单位完成选择、点取消/确认按钮、按 ESC —— 其它操作入口统一拦掉，
    // 避免「装备商店/结束回合/手牌/技能」在结算中途插入，产生两套 pending 态互相覆盖。
    function getPendingChoiceState() {
        if (!gameState) return null;
        if (gameState.awaitingSkillTarget) return { key: 'skill', name: '技能目标' };
        if (gameState.awaitingGlide) return { key: 'glide', name: '影舞姬滑步' };
        if (gameState.awaitingMirrorAttack) return { key: 'mirror', name: '镜中人攻击' };
        if (gameState.awaitingDualswordAttack) return { key: 'dualsword', name: '双剑选格' };
        if (gameState.awaitingEquipmentTarget) return { key: 'equip', name: '装备穿戴' };
        if (gameState.awaitingWizardTransfer) return { key: 'wizard', name: '巫师转嫁' };
        if (gameState.awaitingHunterExecute) return { key: 'hunter', name: '猎人秒杀' };
        return null;
    }
    // 有等待中的选择时给出提示并返回 true（调用方直接 return）
    function blockIfPendingChoice(actionLabel) {
        const pending = getPendingChoiceState();
        if (!pending) return false;
        const extra = actionLabel ? `，请先完成或取消再${actionLabel}` : '，请先完成或取消';
        showLocalToast(trText(`⏳ 正在等待「${pending.name}」${extra}`, `⏳ waiting for "${pending.name}", finish or cancel first`));
        return true;
    }

    // ========== v17.65：弃牌 / 爆牌确认（带「本局不再提示」） ==========
    function confirmDestructiveAction(kind, message) {
        return new Promise(resolve => {
            gameState.isModalOpen = true;
            const overlay = document.createElement('div');
            overlay.className = 'custom-modal';
            overlay.innerHTML = translateText(`<div class="custom-modal-content"><p>${escapeHtml(message)}</p>`
                + `<label class="confirm-skip-row"><input type="checkbox"><span>本局不再提示</span></label>`
                + `<div class="custom-modal-buttons"><button class="custom-modal-btn cancel">取消</button><button class="custom-modal-btn confirm">确定</button></div></div>`);
            const finish = ok => {
                if (!overlay.isConnected) return;
                const checked = overlay.querySelector('input[type="checkbox"]')?.checked;
                if (ok && checked && gameState.confirmSkip) gameState.confirmSkip[kind] = true;
                overlay.remove();
                gameState.isModalOpen = false;
                resolve(ok);
            };
            overlay.querySelector('.confirm').onclick = () => finish(true);
            overlay.querySelector('.cancel').onclick = () => finish(false);
            document.body.appendChild(overlay);
        });
    }

    // 已勾选「本局不再提示」时直接执行；否则先弹确认再执行
    function confirmThen(kind, message, action) {
        if (gameState.confirmSkip && gameState.confirmSkip[kind]) { action(); return; }
        confirmDestructiveAction(kind, message).then(ok => { if (ok) action(); });
    }

    function hideTooltip() {
        clearTimeout(tooltipTimeout);
        tooltipTimeout = null;
        if (!tooltip) return;
        tooltip.classList.remove('tooltip-visible');
        tooltip.setAttribute('aria-hidden', 'true');
        const el = tooltip;
        setTimeout(() => {
            if (el !== tooltip) return;
            if (!el.classList.contains('tooltip-visible')) el.style.display = 'none';
        }, 180);
    }

    function getOwnCastleRow(side) { return side === SIDE_PLAYER0 ? 4 : 0; }
    function getForwardDelta(side) { return side === SIDE_PLAYER0 ? -1 : 1; }
    function getUnitsAt(row, col) { return gameState.units.filter(u => u.row === row && u.col === col); }
    function unitNonOccupying(u) { return u.cardName === "镜中人" || u.isMirror === true || u.cardName === "飞马座" || u.carriedBy != null; }  // 飞马座与被驮友方：不占用友方重合上限（可与友方/敌方重合）
    // 「可与敌方重合」的单位名单（唯一来源，v16.31；v16.44 增加双鱼座；v18.97 增加燕隼）：
    // 这些单位所在格不阻挡其它单位进入 / 被拉入 / 瞬移进入，自己也能进入敌方所在格。
    // 与 tryMoveUnit 的 canOverlapEnemy 口径一致（含机车党）；被飞马座驮起的友方同样不阻挡。
    // 拉拽 / 吸引 / 换位 / 瞬移等「把单位放进某格」的判定都必须走这里，避免再出现「白羊座可重合但塞壬拉不进去」这类分叉。
    const OVERLAP_ENEMY_CARD_NAMES = ["刀魔", "掠影", "影舞姬", "镜中人", "机车党", "游击兵", "炸弹兵", "赫尔墨斯", "白羊座", "飞马座", "双鱼座", "燕隼"];
    function canCardOverlapEnemy(cardName) {
        return OVERLAP_ENEMY_CARD_NAMES.indexOf(cardName) >= 0;
    }
    function canUnitOverlapEnemy(u) {
        return !!u && (canCardOverlapEnemy(u.cardName) || u.carriedBy != null);
    }
    // 目标格是否有「会阻挡进入」的敌方（可重合敌方不阻挡；若进入者本身可重合则任何敌方都不阻挡）
    function hasBlockingEnemyAt(row, col, side, mover) {
        const blockers = gameState.units.filter(u => u.row === row && u.col === col && u.side !== side
            && u.life > 0 && !u.isMirror && !u.pendingRevive && !canUnitOverlapEnemy(u));
        if (blockers.length === 0) return false;
        return !canUnitOverlapEnemy(mover);
    }
    // 目标格是否有「会阻挡进入」的同方单位（可重合友方不阻挡；mover 可重合时同方也不阻挡）
    function hasBlockingAllyAt(row, col, side, ignoreUnit, mover) {
        const blockers = gameState.units.filter(u => u.row === row && u.col === col && u.side === side && u !== ignoreUnit
            && u.life > 0 && !u.isMirror && !u.pendingRevive && !canUnitOverlapEnemy(u));
        if (blockers.length === 0) return false;
        return !canUnitOverlapEnemy(mover);
    }
    function getSideUnitCountAt(row, col, side, ignoreUnit) { return gameState.units.filter(u => u.row === row && u.col === col && u.side === side && u !== ignoreUnit && !unitNonOccupying(u) && !u.pendingRevive).length; }  // 修复：复活甲待复活尸体（pendingRevive）不算占格
    function getSideStackCap(side) {
        // 皇后被动：我方皇后在场时，每格友方重叠上限 +1（2 → 3）；皇后死亡后恢复 2（已超限格保持不强制分开）
        const queen = gameState.units.some(u => u.side === side && u.cardName === "皇后" && u.life > 0);
        return queen ? 3 : 2;
    }
    function canAddUnit(row, col, side, ignoreUnit) {
        // v16.85：容量判定唯一入口（含皇后 +1 上限）；ignoreUnit 用于「自身已在目标格」的原地瞬移/位移——
        // 先排除自身再判断，避免把本来就在格里的自己算成新占位。
        return getSideUnitCountAt(row, col, side, ignoreUnit) < getSideStackCap(side);
    }
    // 雷兵地雷触发：单位（mover）移动/位移进入 (row,col) 时，检查该格是否有「非本方」的已埋雷 → 该格内所有敌方各受4物伤，雷消失
    async function triggerMinesAt(row, col, mover) {
        if (!gameState.mineCells || !mover) return;
        const mines = gameState.mineCells.filter(m => m.row === row && m.col === col && m.side !== mover.side && m.ready);
        for (const mine of mines) {
            const owner = gameState.units.find(u => u.id === mine.ownerId);
            const targets = gameState.units.filter(u => u.side !== mine.side && u.life > 0 && u.row === row && u.col === col);
            for (const t of targets) {
                const src = { cardName: owner ? owner.cardName : "雷兵", side: mine.side, dmgType: "⚔️", id: mine.ownerId, fromSkill: true };
                await applyDamageWithSource(t, 4, src, false, "⚔️");
                // v18.57：伤害/剩余生命由 applyDamageWithSource 统一输出；地雷只保留下面的「地雷爆炸」事件行，避免同数字重复。
            }
            gameState.mineCells = gameState.mineCells.filter(m => m !== mine);
            addLog(trText(`💣 雷兵的地雷爆炸！`, `💣 Mine-layer's mine explodes!`));
            showToast(trText(`💣 地雷爆炸！`, `💣 Mine exploded!`));
        }
    }
    // 通用地雷扫描：检查所有已埋雷格——只要雷格上存在敌方（对雷方）就触发（覆盖任何位移/移动路径，如突刺等未显式调用的入口）
    async function scanMinesTrigger() {
        if (!gameState.mineCells || gameState.mineCells.length === 0) return;
        const snapshot = [...gameState.mineCells];
        for (const mine of snapshot) {
            if (!gameState.mineCells.includes(mine)) continue;  // 已在本次扫描中被触发移除
            const enemies = gameState.units.filter(u => u.side !== mine.side && u.life > 0 && u.row === mine.row && u.col === mine.col);
            if (enemies.length > 0) {
                const owner = gameState.units.find(u => u.id === mine.ownerId);
                for (const e of enemies) {
                    const src = { cardName: owner ? owner.cardName : "雷兵", side: mine.side, dmgType: "⚔️", id: mine.ownerId, fromSkill: true };
                    await applyDamageWithSource(e, 4, src, false, "⚔️");
                    // v18.57：同上，地雷伤害只由统一伤害行输出，不再逐目标重复一条。
                }
                gameState.mineCells = gameState.mineCells.filter(m => m !== mine);
                addLog(trText(`💣 雷兵的地雷爆炸！`, `💣 Mine-layer's mine explodes!`));
                showToast(trText(`💣 地雷爆炸！`, `💣 Mine exploded!`));
            }
        }
    }
    // 白羊座踩踏：对 (row,col) 格上「带自带护盾的白羊」重合的所有敌方各造成3点物伤（重合瞬间触发；护盾不消耗）
    // 只认自带护盾 nativeShieldValue：自带护盾一旦破裂（=0），即使获得外来护盾也不再触发踩踏
    // v16.30 修复：原实现没有「仅重合瞬间生效」的判定，`scanAriesTrample` 又挂在每次技能结算末尾，
    //   导致白羊与敌人同格后，场上任何一方「每放一次技能」敌人就再吃一次 3 伤（无限重复）。
    //   现在用 `unit._ariesHit[白羊id]` 记录「本段重合已结算」，离开该格（或白羊死亡/破盾/换位）后标记自动清除，
    //   再次重合（离开又走进来）会重新触发，符合卡面「重合时该格所有敌方受到3点物伤」。
    function _syncAriesOverlapMarks() {
        for (const u of gameState.units) {
            if (!u._ariesHit) continue;
            for (const aid in u._ariesHit) {
                const ar = gameState.units.find(x => String(x.id) === String(aid));
                const stillOverlapping = ar && ar.cardName === "白羊座" && ar.life > 0 && (ar.nativeShieldValue || 0) > 0
                    && ar.row === u.row && ar.col === u.col;
                if (!stillOverlapping) delete u._ariesHit[aid];
            }
            if (Object.keys(u._ariesHit).length === 0) delete u._ariesHit;
        }
    }
    async function triggerAriesTrample(row, col) {
        _syncAriesOverlapMarks();   // 先清理「已分开」的旧标记（离开又走回来 → 视为新的重合）
        const aries = gameState.units.filter(u => u.cardName === "白羊座" && u.life > 0 && u.row === row && u.col === col && (u.nativeShieldValue || 0) > 0);
        if (aries.length === 0) return;
        for (const ar of aries) {
            const targets = gameState.units.filter(u => u.side !== ar.side && u.life > 0 && u.row === row && u.col === col);
            for (const t of targets) {
                if (!t._ariesHit) t._ariesHit = {};
                if (t._ariesHit[ar.id]) continue;   // 本段重合已结算过（防止每次技能结算重复扣血）
                t._ariesHit[ar.id] = true;
                const src = { cardName: "白羊座", side: ar.side, dmgType: "⚔️", id: ar.id, fromSkill: true };
                await applyDamageWithSource(t, 3, src, false, "⚔️");
                // v18.57：伤害/剩余生命由统一伤害行输出（来源已是白羊座），不再重复一条同数字的「踩踏」。
            }
        }
    }
    // 通用白羊踩踏扫描：覆盖位移技能等所有位置变化路径
    async function scanAriesTrample() {
        if (!gameState.units.some(u => u.cardName === "白羊座" && u.life > 0 && (u.nativeShieldValue || 0) > 0)) return;
        const snapshot = [...gameState.units];
        for (const ar of snapshot) {
            if (ar.cardName !== "白羊座" || ar.life <= 0 || (ar.nativeShieldValue || 0) <= 0) continue;
            if (!gameState.units.includes(ar)) continue;
            await triggerAriesTrample(ar.row, ar.col);
        }
    }
    function getMirrorOf(unit) { return gameState.units.find(u => u.isMirror === true && u.mirrorSourceId === unit.id); }
    // 双鱼座：无法被伤害/控制/秒杀/斩杀/鼠疫等一切敌方效果命中（统一判定入口）
    function isPisces(target) { return !!(target && target.cardName === "双鱼座"); }
    function syncAssimilators(side) {
        const pool = gameState.assimilatorHp[side] || 0;
        const maxPool = gameState.assimilatorMaxHp[side] || 0;
        for (let u of gameState.units) {
            if (u.isAssimilator && u.side === side) { u.life = pool; u.maxLife = maxPool; }
        }
    }
    async function killAllAssimilators(side) {
        const all = gameState.units.filter(u => u.isAssimilator && u.side === side);
        for (let a of [...all]) {
            a._killRewardDone = true;  // 共享池归零时全部同化者视为一次击杀，防止 AOE 循环重复结算奖励
            a._assimilatorCleanup = true;
            await removeUnit(a.id, a.row, a.col, a.side);
        }
        gameState.assimilatorHp[side] = 0;
        gameState.assimilatorMaxHp[side] = 0;
    }
    function createMirrorUnit(source, row, col) {
        return {
            id: createUnitId(),
            cardName: source.cardName, side: source.side, row: row, col: col,
            life: 0, maxLife: 0, dmgType: source.dmgType, dmgValue: source.dmgValue, range: source.range, speed: source.speed,
            isMirror: true, mirrorSourceId: source.id, mirrorTurnsLeft: 3, _fromPool: false,  // 镜像不是卡池牌（死亡不回池）
            moved: false, attacksLeftThisTurn: 0, movesLeftThisTurn: 0,
            firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
            tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null, skillCooldown: 0, stun: 0,
            nextAttackBonus: 0, chargeIsBase: false, chargeBaseSide: null,
            superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
            knightSkillUsed: false, halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false,
            displacedByAllySkillThisTurn: false, silenced: 0, transformUsed: false, isSweepCharging: false,
            hornRecoveryTurns: 0, hornPendingHeal: 0, shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {}, absoluteImmunityTurns: 0,
            bountyLevel: 0, // 悬赏等级（镜像恒0）
            extraAttacks: 0, weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0, windSkillUsed: false,
            cupidPair: null, cupidUseCount: 0, shaLinBindTurn: 0, shaLinBindRow: -1, shaLinBindCol: -1, shaLinUseCount: 0,
            zhongyiHealUsed: false, feijiBonusGiven: 0, feizheBonusGiven: 0,
            flagBearerProtectTurn: 0, witchProtectReduce: 0, witchProtectorId: null, plagueInfected: false, plagueOwnerSide: null,
            bartenderUseCount: 0, drunkardInvincibleUsed: false, spearmanCharges: 0,
            braceActive: false, braceShield: 0, counterBonus: 0, counterUseCount: 0,
            fireGodBuffTurns: 0, fireGodSkillUsed: false, fanCooldown: 0, kickCooldown: 0,
            roseOathTurns: 0,  // 蔷薇·盟誓剩余小回合（镜像同样不继承本体增益）
            mirrorId: null, mirrorSkillUsed: false, mirrorSwappedThisTurn: false,
            equipmentId: null,
        };
    }
    function addUnit(unit) {
        gameState.units.push(unit);
        if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(unit);
    }
    async function popUnit(unitId, reason) {
        const reasonLabel = reason || null;  // 反噬驱逐等复用爆牌路径时传入原因，仅影响日志措辞
        const idx = gameState.units.findIndex(u => u.id === unitId);
        if (idx === -1) return;
        const unit = gameState.units[idx];
        // 悬赏机制：爆牌/主动移除悬赏单位，另一方获得赏金
        if (typeof grantBountyOnRemoval === 'function') grantBountyOnRemoval(unit);
        // 与 removeUnit 对齐的清理：删除连杀记录；镜中人被爆牌时同步移除其镜像；清空指向该单位的蓄力锁定
        if (gameState.killStreakMap) delete gameState.killStreakMap[unitId];
        if (unit.cardName === "镜中人") {
            const mirror = getMirrorOf(unit);
            if (mirror) {
                const mIdx = gameState.units.findIndex(u => u.id === mirror.id);
                if (mIdx !== -1) {
                    const mirrorUnit = gameState.units[mIdx];
                    gameState.units.splice(mIdx, 1);
                    if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(mirrorUnit); } catch (e) {} }
                }
                addLog(trText(`🪞 ${unit.cardName} 被移除，镜像消失`, `🪞 ${unit.cardName} was removed, mirror vanished`));
            }
        }
        // 双子座本体被爆牌/主动移除：其幻影一同消失（与 removeUnit 对齐）
        if (unit.cardName === "双子座") {
            const phIdx = gameState.units.findIndex(u => u.isTwinPhantom && u.twinMasterId === unit.id);
            if (phIdx !== -1) {
                const ph = gameState.units[phIdx];
                gameState.units.splice(phIdx, 1);
                if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(ph); } catch (e) {} }
                addLog(trText(`♊ ${unit.cardName} 被移除，双子幻影一同消失`, `♊ ${unit.cardName} removed, twin phantom vanished`));
            }
        }
        // 双子座·幻影本体被移除：清除其绑定的双子座 geminiPhantomId（本体下次可重新生成）
        if (unit.isTwinPhantom) {
            const master = gameState.units.find(m => m.id === unit.twinMasterId);
            if (master && master.geminiPhantomId === unit.id) master.geminiPhantomId = null;
        }
        // 处女座被爆牌/主动移除：其施加的圣盾祝福逐层失效（与 removeUnit 对齐；其它处女座层保留）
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
        for (let u of gameState.units) {
            if (u.isCharging && u.chargeTargetId === unitId) { u.isCharging = false; u.chargeTargetId = null; }
            if (u.superCharging && u.superChargeTargetId === unitId) { u.superCharging = false; u.superChargeTargetId = null; }
        }
        gameState.units.splice(idx, 1);
        // 涅墨西斯·因果狙击：爆牌移除锁定目标→立即结算；爆牌移除涅墨西斯→锁定作废
        if (typeof nemesisTargetRemoved === 'function') { try { await nemesisTargetRemoved(unit); } catch (e) { console.error('因果狙击目标结算失败:', e); } }
        if (typeof nemesisCasterRemoved === 'function' && unit.cardName === "涅墨西斯") { try { nemesisCasterRemoved(unit); } catch (e) { console.error('因果狙击清锁失败:', e); } }
        // 飞马座驮起绑定清理（与 removeUnit 对齐）：被爆牌友方被移除 → 飞马座可再驮；飞马座被爆牌 → 被驮友方脱离
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carried = gameState.units.find(u => u.id === unit.carriedUnitId);
            if (carried) { carried.carriedBy = null; addLog(trText(`🐴 飞马座被移除，${carried.cardName} 脱离驮起`, `🐴 Pegasus removed, ${carried.cardName} no longer carried`)); }
        } else if (unit.carriedBy != null) {
            const carrier = gameState.units.find(u => u.id === unit.carriedBy);
            if (carrier) { carrier.carriedUnitId = null; carrier.carriedBuffActive = false; addLog(trText(`🐴 ${unit.cardName} 被移除，飞马座可再次驮起`, `🐴 ${unit.cardName} removed, Pegasus can carry again`)); }
        }
        // 同化者被移除：共享池和上限-3
        if (unit.isAssimilator && !unit._assimilatorCleanup) {
            gameState.assimilatorHp[unit.side] -= 3;
            gameState.assimilatorMaxHp[unit.side] -= 3;
            if (gameState.assimilatorHp[unit.side] <= 0) { await killAllAssimilators(unit.side); }
            else { syncAssimilators(unit.side); }
        }
        // ── 卡牌闭环：爆牌单位回卡池（与 removeUnit 同一套口径，v16.30 修复） ──
        // 修复点：①必须看 `_fromPool`（骷髅分裂体/双子幻影/镜像/龙兵等生成物不是卡池牌，爆牌不得凭空造牌）
        //        ②必须按 `_poolCard`（原卡名+原属性）回池——奴隶变形/被同化后爆牌，回的是出池那张原卡
        //        ③同化者不再整体排除（原先按「同化者」卡名找不到定义 → 该卡从牌池永久消失）
        const _popReturnsToPool = !unit._fromTestPanel && !unit.isMirror && !unit.isTwinPhantom && !unit._dragon && unit._fromPool !== false;
        if (_popReturnsToPool) {
            const cardDef = unit._poolCard
                || (unit.isAssimilator && unit._assimilatorOriginalName ? CARD_LIBRARY.find(c => c.name === unit._assimilatorOriginalName) : null)
                || CARD_LIBRARY.find(c => c.name === unit.cardName);
            if (cardDef) {
                const cardCopy = { ...cardDef };
                cardCopy.disabled = false;
                cardCopy.disabledBy = null;
                cardCopy.disabledTurns = 0;
                gameState.players[unit.side].deck.push(cardCopy);
                shuffleDeck(unit.side);
                if (reasonLabel) addLog(trText(`🔄 ${unit.cardName} 因${reasonLabel}离场，回到卡池`, `🔄 ${unit.cardName} removed by ${reasonLabel}, returned to pool`));
                else addLog(trText(`🔄 ${unit.cardName} 被爆牌，回到卡池`, `🔄 ${unit.cardName} was overdrawn, returned to pool`));
            }
        } else if (unit._fromTestPanel) {
            addLog(trText(`🧪 测试卡 ${unit.cardName} 已销毁（不进入卡池）`, `🧪 Test card ${unit.cardName} destroyed (no enters Card Pool)`));
        } else {
            addLog(trText(`🧪 ${unit.cardName} 是生成单位（非卡池），不进入卡池`, `🧪 ${unit.cardName} is a generated unit (not from pool), not returned`));
        }
        if (reasonLabel) addLog(trText(`${reasonLabel}：${unit.cardName} 被直接移除。`, `${reasonLabel}: ${unit.cardName} was directly removed.`));
        else addLog(trText(`爆牌：${unit.cardName} 被主动移除。`, `overdraw: ${unit.cardName} was actively removed.`));
        showToast(trText(`💥 移除 ${unit.cardName}`, `💥 remove ${unit.cardName}`));
        // 双鱼座：友方被主动移除后立即判定下场（与 removeUnit 一致）
        if (typeof checkPiscesLeave === 'function') { await checkPiscesLeave(); }
        renderUI();
    }

    // ===== v18.55：弹窗锁统一判断（修复「浮层关闭后 isModalOpen 残留 → 按钮偶发点击无效」）=====
    // 背景：图鉴详情等浮层会临时置 isModalOpen=true，关闭时按「还有没有浮层」恢复；但部分关闭路径
    // （图鉴 ✕ / ESC、卡池 ✕、教程 ✕、详情说明、排行榜、设置…）只移除 DOM 未同步锁，残留 true 后
    // showSelect/showConfirm/prepick 等入口会静默 return，表现为结束回合/选牌/技能按钮点了没反应。
    // 这里统一用 DOM 判断「是否真的有浮层」，并给这些关闭路径一个只清残留锁、不误伤父级浮层的出口。
    function hasBlockingOverlayDom() {
        if (typeof document === 'undefined' || !document.querySelector) return false;
        return !!document.querySelector(
            '.custom-modal,.modal-overlay,.mode-select-overlay,.preset-select-overlay,.deck-builder-overlay,.deck-builder-panel,'
            + '.prepick-overlay,.discard-overlay,.recap-overlay,.tutorial-overlay,.pokedex-overlay,.pokedex-detail-overlay,'
            + '.rank-overlay,.rank-modal,.rank-submit-overlay,.test-panel-overlay,.dev-auth-overlay,.equip-overlay,'
            + '.equipment-shop-overlay,.detail-help-overlay,.settings-overlay,.auth-overlay,.confirm-overlay,.select-overlay'
        );
    }
    // 正在等远程玩家的弹窗回答：此时 isModalOpen 是「网络等待锁」，不能当成残留释放。
    function isWaitingForRemotePrompt() {
        try {
            return typeof networkState !== 'undefined' && !!networkState
                && !!networkState.pendingPrompts && Object.keys(networkState.pendingPrompts).length > 0;
        } catch (error) { return false; }
    }
    // 弹窗入口统一判断：只有「真的有浮层 / 正在等远端弹窗」才拦；否则视为残留锁，释放后继续。
    function isModalLockedByRealOverlay() {
        if (!gameState.isModalOpen) return false;
        if (hasBlockingOverlayDom() || isWaitingForRemotePrompt()) return true;
        gameState.isModalOpen = false;
        // v19.15：本地残留锁释放后让主机补推快照，客机 networkHostModalOpen 不会停在 true
        if (typeof networkMarkDirty === 'function') { try { networkMarkDirty(); } catch (e) {} }
        return false;
    }
    // 浮层关闭后调用：DOM 里已经没有弹窗时才释放锁（父级浮层还在时保持锁定）。
    function releaseModalLockIfNoOverlay() {
        if (!gameState.isModalOpen) return;
        if (hasBlockingOverlayDom() || isWaitingForRemotePrompt()) return;
        gameState.isModalOpen = false;
        if (typeof networkMarkDirty === 'function') { try { networkMarkDirty(); } catch (e) {} }
    }

    async function discardForNewCard(side, newCard) {
        if (isModalLockedByRealOverlay()) return -1;
        // AI 自动弃牌：丢弃价值最低的牌
        if (aiActing && side === aiSide && typeof aiSelectDiscard === 'function') {
            const idx = aiSelectDiscard(side, newCard);
            if (idx >= 0) { addLog(trText(`🤖 AI 弃掉了 ${gameState.players[side].hand[idx].name} 以腾出空间`, `🤖 AI discard ${gameState.players[side].hand[idx].name} to make room empty`)); }
            return idx;
        }
        // 联机：满手牌弃牌由手牌拥有方（side）决定——主机端若决策方是远程玩家则转发同款弃牌面板
        if (typeof networkShouldForwardPrompt === 'function' && networkShouldForwardPrompt(side)) {
            const hand = gameState.players[side].hand.map(c => ({ name: c.name, cost: c.cost }));
            const value = await networkRequestPrompt({
                kind: 'discard',
                hand,
                newCards: [{ name: newCard.name, cost: newCard.cost }],
                count: 1
            });
            return (Number.isInteger(value) && value >= 0 && value < hand.length) ? value : -1;
        }
        return await discardForNewCardLocal(side, newCard);
    }

    async function discardForNewCardLocal(side, newCard) {
        if (isModalLockedByRealOverlay()) return -1;
        // AI 自动弃牌：丢弃价值最低的牌
        if (aiActing && side === aiSide && typeof aiSelectDiscard === 'function') {
            const idx = aiSelectDiscard(side, newCard);
            if (idx >= 0) { addLog(trText(`🤖 AI 弃掉了 ${gameState.players[side].hand[idx].name} 以腾出空间`, `🤖 AI discard ${gameState.players[side].hand[idx].name} to make room empty`)); }
            return idx;
        }
        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'discard-overlay';
            const panel = document.createElement('div');
            panel.className = 'discard-panel';
            panel.innerHTML = translateText(`<h3>手牌已满 <span class="discard-count">${gameState.players[side].hand.length}/6</span></h3><p>选择一张手牌弃掉，以便获得新牌</p><div class="discard-new-card">新牌 <b>${newCard.name}</b><span class="discard-new-cost">${newCard.cost}费</span></div>`);
            const btnContainer = document.createElement('div');
            btnContainer.className = 'discard-buttons';
            const hand = gameState.players[side].hand;
            hand.forEach((card, idx) => {
                const btn = document.createElement('button');
                btn.className = 'discard-btn-choice';
                btn.innerHTML = translateText(`<span class="discard-card-name">${card.name}</span><span class="discard-card-cost">${card.cost}费</span>`);
                btn.onclick = () => { overlay.remove(); gameState.isModalOpen = false; resolve(idx); };
                btnContainer.appendChild(btn);
            });
            const cancelBtn = document.createElement('button');
            cancelBtn.innerText = translateText('放弃获得新牌');
            cancelBtn.className = 'discard-btn-choice discard-cancel';
            cancelBtn.onclick = () => { overlay.remove(); gameState.isModalOpen = false; resolve(-1); };
            btnContainer.appendChild(cancelBtn);
            panel.appendChild(btnContainer);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
    }

    // 通用：为浮层注册 ESC 关闭（onEsc 在按 ESC 时执行；返回移除监听函数，浮层关闭时应调用）
    function addEscClose(onEsc) {
        const h = (e) => {
            if (e.key === 'Escape' || e.code === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onEsc();
            }
        };
        document.addEventListener('keydown', h);
        return () => document.removeEventListener('keydown', h);
    }

    // 通用：为浮层注册指定按键监听（如 Enter=确认；返回移除监听函数）
    function addKeyDown(keyName, onKey) {
        const h = (e) => {
            if (e.key === keyName || e.code === keyName) {
                e.preventDefault();
                e.stopPropagation();
                onKey(e);
            }
        };
        document.addEventListener('keydown', h);
        return () => document.removeEventListener('keydown', h);
    }

    function shuffleDeck(side) {
        const deck = gameState.players[side].deck;
        for (let i = deck.length - 1; i > 0; i--) {
            const roll = gameState.mode === 'roguelike'
                ? (gameState.shuffleSeed = roguelikeNextSeed(gameState.shuffleSeed)) / 4294967296
                : Math.random();
            const j = Math.floor(roll * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
    }

    function discardCard(side, cardIndex) {
        const expectedSide = gameState.turn;
        if (side !== expectedSide) { showToast(trText("不是你的回合", 'Not your turn')); addLog(trText("不是你的回合，不能弃牌", 'Not your turn, cannot discard')); return; }
        const card = gameState.players[side].hand[cardIndex];
        if (!card) return;
        const discarded = gameState.players[side].hand.splice(cardIndex, 1)[0];
        if (discarded) {
            if (!discarded._fromTestPanel) {
                const cardCopy = { ...discarded };
                delete cardCopy._fromTestPanel;
                cardCopy.disabled = false;
                cardCopy.disabledBy = null;
                cardCopy.disabledTurns = 0;
                gameState.players[side].deck.push(cardCopy);
                shuffleDeck(side);
                addLog(trText(`🔄 ${discarded.name} 被弃掉，回到卡池`, `🔄 ${discarded.name} was discarded, returned to pool`));
            } else {
                addLog(trText(`🧪 测试卡 ${discarded.name} 已销毁（不进入卡池）`, `🧪 Test card ${discarded.name} destroyed (no enters Card Pool)`));
            }
        }
        showToast(trText(`🗑️ 弃掉 ${card.name}`, `🗑️ discard ${card.name}`));
        if (gameState.selectedCardIdx === cardIndex) gameState.selectedCardIdx = -1;
        else if (gameState.selectedCardIdx > cardIndex) gameState.selectedCardIdx--;
        renderUI();
    }

    // 卡牌闭环（v11.58）：凡是「从卡池取出」的牌，离场/用掉后都要回卡池；
    // 生成牌（测试卡 _fromTestPanel；`_fromWuzhong` 为历史遗留标记——v11.60 起「无中生有」只从卡池抽牌、不再补牌）不是卡池牌 → 直接销毁不回池。
    function returnCardToPool(side, card, reason) {
        if (!card || side == null) return false;
        if (card._fromWuzhong || card._fromTestPanel) {
            addLog(trText(`🧪 ${card.name} 是生成牌（非卡池），不进入卡池`, `🧪 ${card.name} is a generated card (not from pool), not returned`));
            return false;
        }
        if (!gameState.players || !gameState.players[side]) return false;
        const cardCopy = { ...card };
        delete cardCopy._fromTestPanel;
        delete cardCopy._fromWuzhong;
        delete cardCopy._fromPool;
        cardCopy.disabled = false;
        cardCopy.disabledBy = null;
        cardCopy.disabledTurns = 0;
        gameState.players[side].deck.push(cardCopy);
        if (typeof shuffleDeck === 'function') shuffleDeck(side);
        addLog(trText(`🔄 ${card.name} ${reason || '离场'}，回到卡池`, `🔄 ${card.name} ${reason || 'leaves'} , returned to pool`));
        return true;
    }
