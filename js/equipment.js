// ========== 装备系统 ==========
// 装备数据定义、购买/穿戴逻辑、装备效果接口
// 装备在单位存活期间永久生效，单位死亡时消失
//
// 依赖：gameState, CARD_LIBRARY, addLog, showToast, renderUI, showConfirm
// 被引用：ui.js（商店弹窗+装备显示）、targeting.js（穿戴选择）、
//          game-flow.js（placeUnit初始化）、battle-engine.js（效果触发）、ai.js（AI购买）

    // ========== 暗影纱：法术护盾的唯一实现（v18.74）==========
    // 穿戴当回合（onEquip）与每回合开始（onTurnStart）共用同一份逻辑，避免两处口径漂移：
    // 只看「暗影纱自己的法术护盾」——已有才不加（生命护盾/蓄势盾等其它来源不影响它）；不可叠加（最高 1 点）。
    function applyShadowVeilShield(unit) {
        if (!unit) return false;
        if ((unit.magicShieldValue || 0) > 0) return false;
        unit.magicShieldValue = 1;
        addLog(trText(`🧥 ${unit.cardName} 的暗影纱获得1点法术护盾`, `🧥 ${unit.cardName} of Shadow Veil gains 1 Magic Shield`));
        return true;
    }

    // ========== 装备数据库 ==========
    // 每个装备定义：id, name, cost, icon, triggerType, desc
    // triggerType: "permanent" | "onAttack" | "onDamaged" | "onDeath" | "onLethalDamage" | "active"
    // 可选回调：apply(unit), onEquip(unit), onTurnStart(unit), onAttack(source,target,amount), onRemove(unit)
    // 注意：新增装备若需要「穿戴当回合立即生效」，请用 onEquip（三条穿戴路径——玩家/主机 equipUnit、旧客机兼容、AI——
    //       都会在写入 equipmentId 后调用它）；apply 还会在猫/凤凰座复活时按永久装备重放，不适合放一次性/会打日志的效果。
    const EQUIPMENT_LIBRARY = [
        // ── 复活甲 ──
        {
            id: "reviveArmor", name: "复活甲", cost: 3, icon: "💀", short: "满血复活",
            triggerType: "onDeath", buffsMaxLife: true,
            desc: "死亡后下个我方回合开始原地满血复活（属性重置），仅一次",
        },
        // ── 星痕之杖 ──
        {
            id: "starWand", name: "星痕之杖", cost: 3, icon: "✨", short: "法伤×1.5",
            triggerType: "onAttack",
            desc: "造成的法术伤害×1.5（向上取整）",
        },
        // ── 暗影纱 ──
        {
            id: "witchCloak", name: "暗影纱", cost: 1, icon: "🧥", short: "法术护盾",
            triggerType: "permanent",
            desc: "穿戴当回合即获得1点；之后每回合开始无护盾时补1点，仅挡法伤，打掉后下回合重置",
            // v18.74：穿戴当回合立即获得（onEquip 只在真实穿戴时触发；复活沿用 onTurnStart 补，避免复活重置后留下假日志）
            onEquip: (unit) => {
                applyShadowVeilShield(unit);
            },
            onTurnStart: (unit) => {
                applyShadowVeilShield(unit);
            },
        },
        // ── 护身符 ──
        {
            id: "amulet", name: "护身符", cost: 3, icon: "🔮", short: "免疫致命伤",
            triggerType: "onLethalDamage",
            desc: "免疫一次致命伤害，并绝对免疫至下个我方回合结束",
        },
        // ── 妖刀 ──
        {
            id: "demonBlade", name: "妖刀", cost: 2, icon: "🗡️", short: "低血量物伤×2",
            triggerType: "onAttack",
            desc: "对生命≤50%的敌方单位物伤×2（不含敌方本体）",
        },
        // ── 碎镜 ──
        {
            id: "pureSky", name: "碎镜", cost: 2, icon: "🌌", short: "减伤30%",
            triggerType: "active",
            desc: "开启后永久减伤30%（向下取整）",
        },
        // ── 血魔指环 ──
        {
            id: "bloodRing", name: "血魔指环", cost: 2, icon: "💍", short: "伤害吸血",
            triggerType: "onAttack",
            desc: "伤害回复一半生命（四舍五入）",
        },
        // ── 霜痕 ──
        {
            id: "iceGrip", name: "霜痕", cost: 2, icon: "❄️", short: "冰冻+生命+1",
            triggerType: "permanent", buffsMaxLife: true,
            desc: "生命及上限+1；下一次攻击冰冻命中目标2小回合（等同眩晕）",
            apply: (unit) => {
                const cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
                const baseLife = cardDef ? cardDef.life : unit.life;
                unit.maxLife = baseLife + 1;
                unit.life = Math.min(unit.life + 1, unit.maxLife);
                unit.iceGripUsed = false;
                unit._iceGripChainSeq = 0;
                unit._iceGripFrozenIds = [];
            },
        },
        // ── 雷刃 ──
        {
            id: "lightningDagger", name: "雷刃", cost: 2, icon: "⚡", short: "每2次攻击闪电",
            triggerType: "onAttack",
            desc: "每攻击2次，对目标及周围九宫格随机1名其它敌人各造成1点法伤",
        },
        // ── 苍鹰之羽 ──
        {
            id: "eagleFeather", name: "苍鹰之羽", cost: 3, icon: "🪶", short: "攻速+1，首击必中",
            triggerType: "permanent",
            desc: "攻击次数+1（立即生效）；每回合首次普攻必中（目标自身免疫仍有效）",
            apply: (unit) => {
                unit.extraAttacks = (unit.extraAttacks || 0) + 1;
                unit.eagleFeatherFirstAttackUsed = false;
            },
        },
        // ── 甘泉 ──
        {
            id: "sweetSpring", name: "甘泉", cost: 3, icon: "💧", short: "生命×1.3，回合回复",
            triggerType: "permanent", buffsMaxLife: true,
            desc: "生命及上限×1.3（向上取整）；上个敌方回合未受伤则本回合回复15%上限生命",
            apply: (unit) => {
                const baseMax = unit.maxLife || unit.life;
                unit.maxLife = Math.ceil(baseMax * 1.3);
                unit.life = Math.min(Math.ceil(unit.life * 1.3), unit.maxLife);
                unit.gqDamaged = false;
            },
            onTurnStart: (unit) => {
                if (!unit.noHeal && unit.cardName !== "麻木者" && !unit.gqDamaged) {
                    const heal = Math.ceil(unit.maxLife * 0.15);
                    unit.life = Math.min(unit.life + heal, unit.maxLife);
                    addLog(trText(`💧 ${unit.cardName} 的甘泉恢复 ${heal} 点生命`, `💧 ${unit.cardName} 's Spring recovers ${heal} HP`));
                } else if (unit.noHeal || unit.cardName === "麻木者") {
                    addLog(trText(`🩸 ${unit.cardName} 无法回血${unit.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"}，甘泉无效`, `🩸 ${unit.cardName} cannot heal ${unit.cardName === "麻木者" ? "（麻木者被动）" : "（禁疗状态）"} , Spring invalid`));
                }
                unit.gqDamaged = false;
            },
        },
        // ── 虚无之衣 ──
        {
            id: "voidCloak", name: "虚无之衣", cost: 3, icon: "🫥", short: "上限>4受伤-1",
            triggerType: "permanent",
            desc: "生命上限>4时，受到的物伤与法伤-1",
        },
        // ── 断脊 ──
        {
            id: "brokenSpine", name: "断脊", cost: 3, icon: "🦴", short: "附加百分比伤害",
            triggerType: "onAttack",
            desc: "普攻/强化普攻额外造成目标生命上限25%的物伤（向上取整）",
        },
        // ── 凝血之刃（物理伤害+1，法伤不加；禁疗只对普攻生效，见 battle-engine applyDamageWithSource）──
        {
            id: "coagulationBlade", name: "凝血之刃", cost: 2, icon: "🩸", short: "物理伤害+1，禁疗",
            triggerType: "permanent",
            desc: "物伤+1（法伤不加）；普攻命中永久禁疗",
        },
    ];

    // ========== 获取装备定义 ==========
    function getEquipmentDef(eqId) {
        return EQUIPMENT_LIBRARY.find(e => e.id === eqId);
    }

    // ========== 检查单位是否已穿戴装备 ==========
    function hasEquipment(unit) {
        return !!(unit.equipmentId);
    }

    // ========== 获取单位装备定义 ==========
    function getUnitEquipment(unit) {
        if (!unit.equipmentId) return null;
        return getEquipmentDef(unit.equipmentId);
    }

    // ========== 装备「额外攻击次数」当回合立即生效（v16.61） ==========
    // 装备的永久效果只增加 unit.extraAttacks，而 attacksLeftThisTurn 要等下个我方回合开始才按
    // 1 + extraAttacks 重算，导致「苍鹰之羽」在穿戴的当回合攻速没有 +1。
    // 这里把本次装备新增的额外攻击次数立即补进本回合剩余攻击次数（delta>0 才补，避免重复叠加）。
    function applyExtraAttacksImmediately(unit, extraBefore) {
        if (!unit) return 0;
        const delta = (unit.extraAttacks || 0) - (extraBefore || 0);
        if (delta <= 0) return 0;
        unit.attacksLeftThisTurn = Math.max(0, unit.attacksLeftThisTurn || 0) + delta;
        addLog(trText(`🪶 ${unit.cardName} 装备攻速生效：本回合攻击次数 +${delta}（剩余 ${unit.attacksLeftThisTurn} 次）`, `🪶 ${unit.cardName} equipment attack speed takes effect: +${delta} attack this turn (left ${unit.attacksLeftThisTurn})`));
        return delta;
    }

    // ========== 购买装备（入口） ==========
    // 新手教程只允许「打开商店查看」，不允许购买/穿戴（v18.69）。
    function tutorialEquipmentLocked() {
        return typeof tutorialState !== 'undefined' && !!(tutorialState && tutorialState.active);
    }

    // 选中一件装备，进入"选择穿戴单位"状态
    function buyEquipment(side, eqId) {
        if (tutorialEquipmentLocked()) {
            showToast(trText('🎓 新手教程中只能查看装备，不能购买/穿戴', '🎓 Tutorial: equipment can be viewed only'));
            return false;
        }
        // v17.68：任何选目标/选格等待期间不得开始新的装备购买（联机重放同一入口也生效）
        if (typeof blockIfPendingChoice === 'function' && blockIfPendingChoice('购买装备')) return false;
        const eqDef = getEquipmentDef(eqId);
        if (!eqDef) { showToast(trText(`装备不存在`, `equipment not found`)); return false; }

        const player = gameState.players[side];
        // 无限费模式：与出牌/技能口径一致，不校验也不扣费用（v17.87）
        if (!infiniteManaEnabled && player.mana < eqDef.cost) {
            showToast(trText(`费用不足（需要${eqDef.cost}，当前${player.mana}）`, `not enough mana (needs ${eqDef.cost} , current ${player.mana} )`));
            return false;
        }

        // 检查是否有可穿戴的己方单位（同化者不能装配增益生命的装备）
        const available = gameState.units.filter(u => u.side === side && u.life > 0 && !hasEquipment(u) && !(u.isAssimilator && eqDef.buffsMaxLife));
        if (available.length === 0) {
            showToast(trText(`没有可穿戴装备的己方单位`, `no can equip equipment of your unit`));
            return false;
        }

        // 进入装备穿戴选择模式
        gameState.awaitingEquipmentTarget = true;
        gameState.equipmentBuyerSide = side;
        gameState.equipmentPendingId = eqId;
        showToast(trText(`🛒 ${side === 0 ? '蓝方' : '红方'} 选择了装备 ${eqDef.name}，请点击要穿戴的己方单位`, `🛒 ${side === 0 ? 'Blue' : 'Red'} select equipment ${eqDef.name} , please click to equip of your unit`));
        renderUI();
        return true;
    }

    // ========== 确认穿戴装备 ==========
    function equipUnit(unit) {
        if (tutorialEquipmentLocked()) {
            showToast(trText('🎓 新手教程中只能查看装备，不能购买/穿戴', '🎓 Tutorial: equipment can be viewed only'));
            clearEquipmentTarget();
            return false;
        }
        if (!gameState.awaitingEquipmentTarget) return false;
        const side = gameState.equipmentBuyerSide;
        // 只能给「当前回合方」的单位穿装备（严格限制，含热座/联机转发场景）
        if (side !== gameState.turn) { showToast(trText(`只能在当前回合方的回合内为其购买装备`, `can only buy equipment for the side whose turn it is`)); return false; }
        if (unit.side !== gameState.turn) { showToast(trText(`只能给当前回合方的单位穿装备`, `can only equip units of the side whose turn it is`)); return false; }
        const eqId = gameState.equipmentPendingId;
        const eqDef = getEquipmentDef(eqId);

        if (!eqDef) { clearEquipmentTarget(); return false; }
        if (unit.side !== side) { showToast(trText(`只能选择己方单位`, `can only select your unit`)); return false; }
        // 敌方专属 token（如龙兵）不支持装备系统
        const _unitDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
        if (unit._dragon || (_unitDef && _unitDef.token)) { showToast(trText(`该单位不能穿戴装备`, `this unit cannot equip equipment`)); return false; }
        if (hasEquipment(unit)) { showToast(trText(`该单位已穿戴装备`, `the unit equipped equipment`)); return false; }
        if (unit.isAssimilator && eqDef.buffsMaxLife) { showToast(trText(`同化者不能装配影响生命的装备`, `Assimilator cannot equip HP-affecting HP of equipment`)); return false; }
        if (unit.cardName === "双鱼座") { showToast(trText(`🌊 双鱼座不能穿戴装备`, `🌊 Pisces cannot equip equipment`)); clearEquipmentTarget(); return false; }

        // 无限费关闭/费用在「购买 → 点单位」之间变化时兜底，避免扣成负数（无限费下跳过）
        if (!infiniteManaEnabled && gameState.players[side].mana < eqDef.cost) {
            showToast(trText(`费用不足（需要${eqDef.cost}，当前${gameState.players[side].mana}）`, `not enough mana (needs ${eqDef.cost} , current ${gameState.players[side].mana} )`));
            clearEquipmentTarget();
            renderUI();
            return false;
        }

        // 扣费（无限费模式不实际扣费，仅保留名义花费统计，与出牌/技能口径一致）
        if (!infiniteManaEnabled) gameState.players[side].mana -= eqDef.cost;
        statAdd(side, 'energySpent', eqDef.cost);

        // 穿戴装备
        unit.equipmentId = eqId;

        // 日志先写「穿戴了」：v18.74 起暗影纱等装备的 onEquip 会追加自身效果日志（获得护盾），必须排在穿戴之后
        addLog(trText(`⚒️ ${unit.cardName} 穿戴了 ${eqDef.name}`, `⚒️ ${unit.cardName} equipped ${eqDef.name}`));

        // 永久生效类：立即应用效果
        let equipExtraBefore = null;
        if (eqDef.triggerType === 'permanent' && eqDef.apply) {
            equipExtraBefore = unit.extraAttacks || 0;
            eqDef.apply(unit);
        }
        // v18.74：穿戴当回合立即生效类效果（暗影纱获得法术护盾等）——排在「穿戴了」日志之后
        if (typeof eqDef.onEquip === 'function') eqDef.onEquip(unit);

        showToast(trText(`⚒️ ${unit.cardName} 装备 ${eqDef.name}`, `⚒️ ${unit.cardName} equipment ${eqDef.name}`));
        // v16.61：穿戴当回合攻速立即生效（日志排在「穿戴了」之后）
        if (equipExtraBefore !== null) applyExtraAttacksImmediately(unit, equipExtraBefore);

        clearEquipmentTarget();
        renderUI();
        return true;
    }

    // ========== 取消装备购买 ==========
    function clearEquipmentTarget() {
        gameState.awaitingEquipmentTarget = false;
        gameState.equipmentBuyerSide = null;
        gameState.equipmentPendingId = null;
        renderUI();
    }

    // ========== 获取可穿戴装备的单位列表（用于UI高亮） ==========
    function getEquipTargetableUnits(side) {
        const eqDef = getEquipmentDef(gameState.equipmentPendingId);
        return gameState.units.filter(u => u.side === side && u.life > 0 && !hasEquipment(u) && !(u.isAssimilator && eqDef && eqDef.buffsMaxLife));
    }

    // ========== 装备商店入口：主机直接开面板；客机本地开同款面板后发送购买意图 ==========
    async function showEquipmentShop(side) {
        const available = gameState.equipmentShop[side] || [];
        if (available.length === 0) {
            showToast(trText(`本局没有装备可用`, `this match no equipment available`));
            return null;
        }

        // v16.75：新客机不再用纯文本远端选择弹窗，而是在本地渲染与主机完全相同的商店面板；
        // 选中装备后只发送 { type:'equipBuy', eqId }，由主机进入「点击己方单位穿戴」状态（host 同款交互）。
        if (networkActive() && side === networkGuestSide() && !networkReplaying) {
            if (!networkState || !networkState.conn || !networkState.conn.open) {
                showLocalToast(trText(`📡 连接已断开，无法购买装备`, `📡 Connection lost, cannot buy equipment`));
                return null;
            }
            const eqId = await showEquipmentShopPanel(side, available);
            if (!eqId) return null;
            networkSendAction({ type: 'equipBuy', eqId });
            return null;
        }

        // 旧客机兼容：旧版客机点商店仍发送 { type:'shop' }，主机重放时继续走远端选择弹窗（新版客机不会走这里）
        if (networkActive() && side === networkGuestSide() && networkReplaying) {
            const sortedAvailable = sortEquipmentShopIds(available);
            const eqOptions = sortedAvailable.map(eqId => {
                const eqDef = getEquipmentDef(eqId);
                return `${eqDef.icon} ${eqDef.name}（${eqDef.cost}费）：${equipShortDisplay(eqDef)}`;
            });
            eqOptions.push('❌ 取消购买');
            const eqChoice = await networkRequestPrompt({ kind: 'select', options: eqOptions, title: `⚒️ 装备商店（当前${gameState.players[side].mana}费）：选择要购买的装备` });
            if (eqChoice === -1 || eqChoice === eqOptions.length - 1) return null;
            const eqId = sortedAvailable[eqChoice];
            const eqDef = getEquipmentDef(eqId);
            if (!eqDef) return null;
            if (!infiniteManaEnabled && gameState.players[side].mana < eqDef.cost) { showToast(trText(`费用不足（需要${eqDef.cost}）`, `not enough mana (needs ${eqDef.cost} )`)); return null; }
            const candidates = gameState.units.filter(u => u.side === side && u.life > 0 && !hasEquipment(u) && !(u.isAssimilator && eqDef.buffsMaxLife));
            if (candidates.length === 0) { showToast(trText(`没有可穿戴装备的己方单位`, `no can equip equipment of your unit`)); return null; }
            const unitOptions = candidates.map(u => `${u.cardName}（${ROW_NAMES[u.row]}${COLS[u.col]}，❤️${u.life}）`);
            unitOptions.push('❌ 取消购买');
            const uChoice = await networkRequestPrompt({ kind: 'select', options: unitOptions, title: `选择为哪个单位穿戴 ${eqDef.name}` });
            if (uChoice === -1 || uChoice === unitOptions.length - 1) return null;
            const target = candidates[uChoice];
            // 扣费 + 穿戴（无限费模式不实际扣费，仅保留名义花费统计）
            if (!infiniteManaEnabled) gameState.players[side].mana -= eqDef.cost;
            statAdd(side, 'energySpent', eqDef.cost);
            target.equipmentId = eqId;
            const extraBeforeGuest = target.extraAttacks || 0;
            // v18.74：日志先写购买，再跑 apply/onEquip（暗影纱等 onEquip 内的效果日志排在购买之后）
            addLog(trText(`🛒 ${side === 0 ? '蓝方' : '红方'} 为 ${target.cardName} 购买了 ${eqDef.name}`, `🛒 ${side === 0 ? '蓝方' : '红方'} is ${target.cardName} buy ${eqDef.name}`));
            if (eqDef.triggerType === 'permanent' && eqDef.apply) eqDef.apply(target);
            if (eqDef.onEquip) eqDef.onEquip(target);
            showToast(trText(`🛒 ${target.cardName} 穿戴了 ${eqDef.name}`, `🛒 ${target.cardName} equipped ${eqDef.name}`));
            if (eqDef.triggerType === 'permanent' && eqDef.apply) applyExtraAttacksImmediately(target, extraBeforeGuest);  // v16.61：客机购买同样当回合生效
            renderUI();
            return null;
        }

        return await showEquipmentShopPanel(side, available);
    }

    // ========== 装备商店弹窗（主机/客机共用同一套 DOM 样式） ==========
    // v18.62：商店排序——费用从低到高；同费用按中文名（拼音）排序，再用 id 兜底，保证每次打开顺序稳定。
    // v18.64：同费用改为「推荐顺序」，并按需求互换碎镜↔雷刃、甘泉↔苍鹰之羽的格子位置。
    const EQUIPMENT_SHOP_ORDER = [
        'witchCloak',
        'pureSky', 'coagulationBlade', 'iceGrip', 'lightningDagger', 'bloodRing', 'demonBlade',
        'sweetSpring', 'brokenSpine', 'reviveArmor', 'eagleFeather', 'amulet', 'starWand', 'voidCloak'
    ];
    function sortEquipmentShopIds(ids) {
        const rank = new Map(EQUIPMENT_SHOP_ORDER.map((id, index) => [id, index]));
        return (ids || [])
            .map(id => ({ id, def: getEquipmentDef(id) }))
            .filter(item => !!item.def)
            .sort((a, b) => {
                if (a.def.cost !== b.def.cost) return a.def.cost - b.def.cost;
                const rankA = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
                const rankB = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
                if (rankA !== rankB) return rankA - rankB;
                const byName = String(a.def.name).localeCompare(String(b.def.name), 'zh-Hans-CN');
                if (byName !== 0) return byName;
                return String(a.id).localeCompare(String(b.id));
            })
            .map(item => item.id);
    }

    // v18.67：商店描述排版——把成对括号与常用词包成不可断行 span，配合 text-wrap:balance 让每行长度更均匀。
    const EQUIPMENT_SHOP_NO_BREAK_TERMS = [
        '敌方回合', '本回合', '护盾', '生命', '首次', '普攻', '一半', '减伤', '目标', '冰冻', '命中',
        '回合', '伤害', '攻击', '免疫', '复活', '属性', '造成', '回复', '获得', '叠加',
        '重置', '效果', '眩晕', '禁疗', '法伤', '物伤', '随机', '九宫格', '敌人', '单位',
        '上限', '取整', '永久', '主动', '开启'
    ];
    function equipmentShopDescHtml(text) {
        let html = String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/[（(][^（）()]*[）)]/g, (pair) => `<span style="white-space:nowrap;">${pair}</span>`);
        for (const term of EQUIPMENT_SHOP_NO_BREAK_TERMS) {
            html = html.split(term).join(`<span style="white-space:nowrap;">${term}</span>`);
        }
        return html;
    }

    async function showEquipmentShopPanel(side, available) {
        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';
            overlay.style.zIndex = '10000';

            const panel = document.createElement('div');
            panel.className = 'mode-select-panel equip-shop-panel';  // 宽度由 CSS 控制（移动端可覆盖）
            panel.style.padding = '20px';

            let escHandler = null;
            const closePanel = (result) => {
                if (escHandler) document.removeEventListener('keydown', escHandler);
                overlay.remove();
                gameState.isModalOpen = false;
                resolve(result);
            };

            const h2 = document.createElement('h2');
            h2.textContent = translateText(`⚒️ 装备商店`);
            panel.appendChild(h2);

            const manaP = document.createElement('p');
            manaP.textContent = translateText(`💰 当前费用：${gameState.players[side].mana}`);
            manaP.style.cssText = 'margin:0 0 10px 0; font-size:13px;';
            panel.appendChild(manaP);

            const sortHint = document.createElement('p');
            sortHint.textContent = translateText('按费用从低到高 · 同费用按推荐顺序');
            sortHint.style.cssText = 'margin:-4px 0 10px 0; font-size:11px; color:#c8b48a;';
            panel.appendChild(sortHint);

            const tutorialLocked = tutorialEquipmentLocked();
            if (tutorialLocked) {
                const tutorialHint = document.createElement('p');
                tutorialHint.textContent = translateText('🎓 新手教程中仅可查看装备，不能购买/穿戴');
                tutorialHint.style.cssText = 'margin:-4px 0 10px 0; font-size:12px; color:#f0c050;';
                panel.appendChild(tutorialHint);
            }

            // 装备网格容器：每行2~3个
            const gridDiv = document.createElement('div');
            gridDiv.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; justify-content:center; overflow-y:auto; flex:1; min-height:0;';

            sortEquipmentShopIds(available).forEach(eqId => {
                const eqDef = getEquipmentDef(eqId);
                if (!eqDef) return;

                const canAfford = infiniteManaEnabled || gameState.players[side].mana >= eqDef.cost;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.style.cssText = 'display:flex; align-items:flex-start; gap:6px; width:100%; max-width:330px; text-align:left; margin:0; padding:8px; cursor:pointer; border:1px solid rgba(212,168,71,0.3); border-radius:6px; background:rgba(255,255,255,0.05); color:#f9eec1; font-size:13px;';

                if (!canAfford) {
                    btn.style.opacity = '0.4';
                    btn.style.cursor = 'not-allowed';
                }

                // 左侧：emoji + 名称 + 费用 + 简介（固定宽度/固定行高，保证每张卡的图标与名字上下左右对齐）
                const leftDiv = document.createElement('div');
                leftDiv.style.cssText = 'flex:0 0 96px; width:96px; text-align:center; display:flex; flex-direction:column; align-items:center;';

                const iconLine = document.createElement('div');
                iconLine.textContent = eqDef.icon;
                iconLine.style.cssText = 'height:28px; line-height:28px; font-size:20px; display:flex; align-items:center; justify-content:center;';
                leftDiv.appendChild(iconLine);

                const nameLine = document.createElement('div');
                nameLine.textContent = translateText(eqDef.name); // i18n：装备名
                nameLine.style.cssText = 'height:18px; line-height:18px; font-size:12px; font-weight:bold; margin-top:1px; white-space:nowrap;';
                leftDiv.appendChild(nameLine);

                const costLine = document.createElement('div');
                costLine.innerHTML = `<span style="color:#f0c050;">💰${eqDef.cost}</span>`;
                costLine.style.cssText = 'height:16px; line-height:16px; font-size:11px; margin-top:1px;';
                leftDiv.appendChild(costLine);

                const shortLine = document.createElement('div');
                shortLine.textContent = equipShortDisplay(eqDef);
                shortLine.style.cssText = 'height:14px; line-height:14px; font-size:10px; color:#c8b48a; margin-top:2px; width:96px; max-width:96px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
                leftDiv.appendChild(shortLine);

                btn.appendChild(leftDiv);

                // 右侧：详细描述（精简后居中排版；左栏保持顶部对齐）
                const rightDiv = document.createElement('div');
                rightDiv.style.cssText = 'flex:1; min-width:0; padding:0 8px; border-left:1px solid rgba(212,168,71,0.2); display:flex; align-items:center; justify-content:center; align-self:stretch; text-align:center;';

                const descLine = document.createElement('div');
                descLine.className = 'equip-desc';  // 移动端 CSS 截断长描述
                descLine.innerHTML = equipmentShopDescHtml(equipDescDisplay(eqDef)); // 成对括号不拆行
                descLine.style.cssText = 'font-size:11px; color:#c8b48a; line-height:1.45; text-align:center; width:100%; text-wrap: balance;';
                rightDiv.appendChild(descLine);

                btn.appendChild(rightDiv);

                btn.style.transition = 'background-color 0.16s ease, transform 0.16s ease';
                btn.onmouseenter = () => { if (canAfford) btn.style.background = 'rgba(212,168,71,0.15)'; };
                btn.onmouseleave = () => { btn.style.background = 'rgba(255,255,255,0.05)'; };

                btn.onclick = () => {
                    if (tutorialLocked) { showToast(trText('🎓 新手教程中只能查看装备，不能购买/穿戴', '🎓 Tutorial: equipment can be viewed only')); return; }
                    if (!canAfford) { showToast(trText(`费用不足（需要${eqDef.cost}）`, `not enough mana (needs ${eqDef.cost} )`)); return; }
                    closePanel(eqId);
                };

                gridDiv.appendChild(btn);
            });
            panel.appendChild(gridDiv);

            // 右上角 ✕ 关闭（与排行榜/管理面板一致）
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'rank-close-btn';
            closeBtn.textContent = '✕';
            closeBtn.onclick = () => closePanel(null);
            panel.appendChild(closeBtn);

            // ESC 快捷键关闭（统一走 closePanel，关闭时移除监听，避免累积泄漏）
            escHandler = (e) => {
                if (e.key === 'Escape') {
                    closePanel(null);
                }
            };
            document.addEventListener('keydown', escHandler);

            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
    }

    // ========== 装备商店入口（玩家点击按钮） ==========
    async function openEquipmentShop() {
        if (aiActing) { showToast(trText('🤖 AI 正在行动，请稍候', "🤖 AI is acting, please wait")); return; }
        // v17.68：等待玩家选目标/选格时禁止打开商店（避免两套 pending 态）
        if (typeof blockIfPendingChoice === 'function' && blockIfPendingChoice('打开装备商店')) return;
        // 新手教程：仅当前步骤允许打开装备商店时才放行
        // 教程中不再拦截装备商店（讲解步骤也允许打开查看）
        const side = gameState.turn;
        // 不能替 AI / 敌方阵营购买装备：只有人类控制的一方才允许打开装备商店（联机客机由 networkForward 处理）
        if (aiSide >= 0 && side === aiSide) {
            showToast(trText(`不能为敌方（AI）购买装备`, `cannot buy equipment for the AI side`));
            return;
        }

        const eqId = await showEquipmentShop(side);
        if (eqId === null) return; // 玩家取消
        if (tutorialEquipmentLocked()) {
            showToast(trText('🎓 新手教程中只能查看装备，不能购买/穿戴', '🎓 Tutorial: equipment can be viewed only'));
            return;
        }

        buyEquipment(side, eqId);
    }

    // ========== 单位死亡时移除装备 ==========
    function onUnitDeathEquipmentCleanup(unit) {
        if (unit.equipmentId) {
            const eqDef = getEquipmentDef(unit.equipmentId);
            if (eqDef && eqDef.onRemove) {
                eqDef.onRemove(unit);
            }
            // 凤凰座/猫：死亡时记录装备，供「涅槃/猫复活」复活时保留装备（其他状态重置）
            if (unit.cardName === "凤凰座" || unit.cardName === "猫") unit._phoenixEquipmentId = unit.equipmentId;
            unit.equipmentId = null;
        }
    }

    // ========== 战前装备选择 ==========
    // 玩家从装备池中选择3~5种装备加入本局商店
    const EQUIPMENT_SELECT_MIN = 3;
    const EQUIPMENT_SELECT_MAX = 5;

    async function showEquipmentSelect(playerLabel, side) {
        if (EQUIPMENT_LIBRARY.length === 0) {
            // 装备池为空，直接返回空数组
            return [];
        }

        gameState.isModalOpen = true;
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';
            overlay.style.zIndex = '10000';

            const panel = document.createElement('div');
            panel.className = 'mode-select-panel';
            panel.style.maxWidth = '600px';

            const h2 = document.createElement('h2');
            h2.textContent = translateText(`⚒️ ${playerLabel} 选择装备`);
            panel.appendChild(h2);

            const p = document.createElement('p');
            p.textContent = translateText(`从装备池中选择 ${EQUIPMENT_SELECT_MIN}~${EQUIPMENT_SELECT_MAX} 种装备加入本局商店`);
            panel.appendChild(p);

            const selected = new Set();

            EQUIPMENT_LIBRARY.forEach(eqDef => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'mode-btn';
                btn.style.cssText = 'text-align:left; margin:6px 0; padding:10px 14px; cursor:pointer; transition: background 0.2s;';

                const main = document.createElement('div');
                main.innerHTML = translateText(`${eqDef.icon} ${eqDef.name} <span style="color:#fbbf24;">💰${eqDef.cost}</span>`);
                btn.appendChild(main);

                const desc = document.createElement('small');
                desc.style.cssText = 'display:block; color:#aaa; margin-top:4px;';
                desc.textContent = equipDescDisplay(eqDef);
                btn.appendChild(desc);

                btn.onclick = () => {
                    if (selected.has(eqDef.id)) {
                        selected.delete(eqDef.id);
                        btn.style.background = '';
                    } else {
                        if (selected.size >= EQUIPMENT_SELECT_MAX) {
                            showToast(trText(`最多选择${EQUIPMENT_SELECT_MAX}种装备`, `up to select ${EQUIPMENT_SELECT_MAX} kinds equipment`));
                            return;
                        }
                        selected.add(eqDef.id);
                        btn.style.background = 'rgba(74, 222, 128, 0.3)';
                    }
                    updateConfirm();
                };

                panel.appendChild(btn);
            });

            // 确认按钮
            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.className = 'mode-btn';
            confirmBtn.textContent = translateText(`确认（${selected.size}/${EQUIPMENT_SELECT_MAX}）`);
            confirmBtn.style.cssText = 'margin-top:10px; cursor:pointer;';
            const updateConfirm = () => {
                confirmBtn.textContent = translateText(`确认（${selected.size}/${EQUIPMENT_SELECT_MAX}）`);
                confirmBtn.disabled = selected.size < EQUIPMENT_SELECT_MIN;
                confirmBtn.style.opacity = selected.size < EQUIPMENT_SELECT_MIN ? '0.5' : '1';
            };
            confirmBtn.onclick = () => {
                if (selected.size < EQUIPMENT_SELECT_MIN) {
                    showToast(trText(`至少选择${EQUIPMENT_SELECT_MIN}种装备`, `at least select ${EQUIPMENT_SELECT_MIN} kinds equipment`));
                    return;
                }
                overlay.remove();
                gameState.isModalOpen = false;
                resolve([...selected]);
            };

            panel.appendChild(confirmBtn);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            updateConfirm();
            // ESC 取消战前装备选择
            let escRemove = null;
            const cancelSelect = () => { if (escRemove) escRemove(); overlay.remove(); gameState.isModalOpen = false; resolve(null); };
            escRemove = addEscClose(cancelSelect);
        });
    }

    // ========== 获取装备简短显示名（用于UI） ==========
    function getEquipmentDisplay(unit) {
        const eqDef = getUnitEquipment(unit);
        if (!eqDef) return null;
        // i18n：返回翻译后的名称与介绍（zh 时返回原文）
        return { icon: eqDef.icon, name: translateText(eqDef.name), desc: equipDescDisplay(eqDef) };
    }

    // ========== 碎镜主动激活 ==========
    function canActivatePureSky(unit) {
        return unit.equipmentId === 'pureSky' && !unit.pureSkyUsed && unit.life > 0;
    }
    function activatePureSky(unit) {
        if (!canActivatePureSky(unit)) return;
        // 碎镜是「主动使用的减伤技能」：同样吃技能封锁（水瓶座封锁/眩晕/沉默/致盲）
        if (typeof checkSkillLock === 'function' && !checkSkillLock(unit)) return;
        // 四眼仔行动干扰：碎镜激活属于主动操作，条件有效后才消耗并无效化
        if (typeof consumeNerdJamPending === 'function' && consumeNerdJamPending(unit, "碎镜")) return;
        unit.pureSkyUsed = true;
        unit.pureSkyDamageReduction = true;
        addLog(trText(`🌌 ${unit.cardName} 激活了碎镜，受到伤害永久减少30%`, `🌌 ${unit.cardName} activated Shattered Mirror, takes damage permanently decreases 30%`));
        showToast(trText(`🌌 ${unit.cardName} 碎镜激活！`, `🌌 ${unit.cardName} Shattered Mirror activated!`));
        renderUI();
    }

    // ========== 获取装备可用的主动技能（用于UI按钮渲染） ==========
    function getEquipmentActiveActions(unit) {
        const actions = [];
        if (canActivatePureSky(unit)) {
            actions.push({ id: 'pureSky', label: '🌌减伤', desc: '碎镜：受到伤害减少30%（永久）' });
        }
        return actions;
    }

    // ========== 装备系统：初始化单位装备字段 ==========
    function initUnitEquipmentFields(unit) {
        unit.magicShieldValue = 0;
        unit.pureSkyUsed = false;
        unit.pureSkyDamageReduction = false;
        unit.amuletUsed = false;
        unit.reviveUsed = false;
        unit.pendingRevive = false;
        unit.iceGripUsed = false;
        unit._iceGripChainSeq = 0;
        unit._iceGripFrozenIds = [];
    }

    // ========== 装备系统：复活甲复活 ==========
    function revivePendingUnits(side) {
        for (let u of gameState.units) {
            if (u.side === side && u.pendingRevive) {
                const original = u._poolCard;
                const cardDef = gameState.mode === 'roguelike' && original?.instanceId && original.name === u.cardName
                    ? original : CARD_LIBRARY.find(c => c.name === u.cardName);
                if (cardDef) {
                    u.life = cardDef.life;
                    u.maxLife = cardDef.life;
                    u.dmgValue = cardDef.dmgValue;
                    u.dmgType = cardDef.dmgType;
                    u.speed = cardDef.speed;
                    u.range = cardDef.range;
                    u.extraAttacks = cardDef.extraAttacks || 0;
                }
                u.pendingRevive = false;
                // 复活当回合即可行动：解除死亡初始化写入的行动封锁（moved/攻击次数/技能/移动次数）
                u.moved = false;
                u.attacksLeftThisTurn = 1 + (u.extraAttacks || 0);
                u.skillUsedThisTurn = false;
                u.movesLeftThisTurn = Math.round((u.speed || 1) * 100) / 100;
                u._movesUsedThisTurn = 0;  // v18.38：复活重置本回合已走步数
                u.stun = 0;
                u.silenced = 0;
                u.eagleEyeTurns = 0;
                u.weakenedTurns = 0;
                u._killRewardDone = false;  // 击杀奖励防重入标记：复活后重置（复活甲拦截时已置位）
                u.bladeDemonAttackCount = 0;  // 刀魔：复活初始化普攻计数与技能一次性标记
                u.bladeDemonSkillUsed = false;
                u.bountyLevel = 0;          // 复活重置悬赏等级（避免反复兑现赏金）
                // 复活重新应用装备的永久效果（属性已按卡面基线重置，只应用一次，不会重复叠加）
                const eqDefR = (typeof getEquipmentDef === 'function') ? getEquipmentDef(u.equipmentId) : null;
                if (eqDefR && eqDefR.triggerType === 'permanent' && typeof eqDefR.apply === 'function') {
                    u.maxLife = cardDef ? cardDef.life : u.maxLife;
                    u.life = Math.min(u.life, u.maxLife);
                    eqDefR.apply(u);
                    addLog(trText(`⚒️ ${u.cardName} 复活重新应用装备「${eqDefR.name}」的永久效果`, `⚒️ ${u.cardName} revive re-applies equipment ${eqDefR.name}`));
                }
                if (gameState.killStreakMap) delete gameState.killStreakMap[u.id];  // 复活重置连杀计数
                u.shieldValue = 0;
                u.nativeShieldValue = 0;
                u.externalShieldSources = {};
                // 枷锁猎手：复活重新触发「出场自带2点护盾」
                if (u.cardName === "枷锁猎手") {
                    u.shieldValue = 2;
                    u.nativeShieldValue = 2;
                    addLog(trText(`🔒 ${u.cardName} 复活重新获得 2 点自带护盾！`, `🔒 ${u.cardName} revive re- gains 2 innate shield!`));
                }
                // 机车党：清除蓄力状态
                u.motCharging = false;
                u.motChargeTurns = 0;
                u.motReleaseTurn = false;
                // 炽炎射手：清除蓄力状态
                u.blazeCharging = false;
                u.blazeChargeTurns = 0;
                u.blazeReleaseTurn = false;
                u.blazeBonusDmg = 0;
                // 琴魔：清除蓄力状态
                u.qinmoCharging = false;
                u.qinmoTargetRow = -1;
                u.qinmoReleaseTurn = false;
                // 风女：清除技能/移动状态（能量跨回合保存不重置）
                u.windGirlSkillUsedThisTurn = false;
                u.windGirlFreeMoveAvailable = false;
                u.windGirlFreeMoveUsed = false;
                u.magicShieldValue = 0;
                u.invincibleTurns = 0;
                u._invincibleLastAttacker = null;  // v16.29：复活清除无敌延迟死亡的最后攻击者记录
                u.absoluteImmunityTurns = 0;
                u.pendingDeath = false;
                // 恢复初始状态：重置技能/一次性/次数类标记，避免复活后仍保留已使用状态
                u.skillCooldown = 0;
                u.skillUsedThisTurn = false;
                u.moved = false;
                u.firstAttackBonus = (u.cardName === "士兵");
                u.bonusUsed = false;
                u.nextAttackDouble = false;
                u.tempAttackBonus = 0;
                u.nextAttackBonus = 0;
                u.isCharging = false;
                u.chargeTargetId = null;
                u.chargeIsBase = false;
                u.chargeBaseSide = null;
                u.superCharging = false;
                u.superChargeTurnsLeft = 0;
                u.superChargeTargetId = null;
                u.superChargeIsBase = false;
                u.superChargeBaseSide = null;
                u.knightSkillUsed = false;
                u.halberdierSkillUsed = false;
                u.halberdierCharging = false;
                u.nerdJamUsed = false;
                u.nerdJamActive = false;
                u.transformUsed = false;
                u.isSweepCharging = false;
                u.hornRecoveryTurns = 0;
                u.hornPendingHeal = 0;
                u.weakenedEnemies = [];
                u.eagleEyeTargets = [];
                u.windSkillUsed = false;
                u.cupidUseCount = 0;
                u.shaLinBindTurn = 0;
                u.shaLinBindRow = -1;
                u.shaLinBindCol = -1;
                u.shaLinUseCount = 0;
                u.zhongyiHealUsed = false;
                u.feijiBonusGiven = 0;
                u.feizheBonusGiven = 0;
                u.flagBearerProtectTurn = 0;
                u.witchProtectReduce = 0;
                u.witchProtectorId = null;
                u.plagueInfected = false;
                u.plagueOwnerSide = null;
                // 天蝎座蝎毒：无法被任何方式净化，但单位死亡即结束——复活甲复活后不再带毒
                u.scorpioStung = false;
                u.scorpioStungSide = -1;
                u.scorpioStungById = null;
                u.bartenderUseCount = 0;
                u.drunkardInvincibleUsed = false;
                u.spearmanCharges = 0;
                u.braceActive = false;
                u.braceShield = 0;
                u.counterBonus = 0;
                u.counterUseCount = 0;
                u.fireGodBuffTurns = 0;
                u.fireGodSkillUsed = false;
                u.fanCooldown = 0;
                u.kickCooldown = 0;
                u.mirrorId = null;
                u.mirrorSkillUsed = false;
                u.mirrorSwappedThisTurn = false;
                u.hephaestusUseCount = 0;
                u.riluoPlaced = false;
                u.riluoRow = -1;
                u.riluoCol = -1;
                u.riluoReleaseCount = 3;
                // 清除装备及其残留状态，恢复初始状态（复活甲已消耗，允许后续再次穿戴新装备）
                u.equipmentId = null;
                u.reviveUsed = false;
                u.pureSkyUsed = false;
                u.pureSkyDamageReduction = false;
                u.amuletUsed = false;
                u.noHeal = false;
                u.gqDamaged = false;
                u.iceGripUsed = false;
                u._iceGripChainSeq = 0;
                u._iceGripFrozenIds = [];
                // 爱神共生死绑定：双向清除，避免残留指向
                if (u.cupidPair) {
                    const partner = gameState.units.find(x => x.id === u.cupidPair.partnerId);
                    if (partner && partner.cupidPair && partner.cupidPair.partnerId === u.id) {
                        partner.cupidPair = null;
                    }
                    u.cupidPair = null;
                }
                addLog(trText(`💀 ${u.cardName} 的复活甲激活，满血复活！`, `💀 ${u.cardName} of Revive Armor activated, full HP revive!`));
                showToast(trText(`💀 ${u.cardName} 复活！`, `💀 ${u.cardName} revive!`));
            }
        }
    }

    // ========== 装备系统：回合开始装备效果 ==========
    function onTurnStartEquipment(side) {
        for (let u of gameState.units) {
            if (u.side === side && u.life > 0) {
                const eqDef = getUnitEquipment(u);
                if (eqDef && eqDef.onTurnStart) {
                    eqDef.onTurnStart(u);
                }
            }
        }
    }

    // ========== AI 自动选择装备（战前） ==========
    function aiAutoSelectEquipments() {
        if (EQUIPMENT_LIBRARY.length === 0) return [];
        const pool = [...EQUIPMENT_LIBRARY];
        // 随机选 3~5 种（与玩家可选范围 EQUIPMENT_SELECT_MIN~MAX 一致，避免 AI 固定 3 种少于玩家）
        const count = Math.min(EQUIPMENT_SELECT_MAX || 5, Math.max(EQUIPMENT_SELECT_MIN || 3, Math.floor(Math.random() * ((EQUIPMENT_SELECT_MAX || 5) - (EQUIPMENT_SELECT_MIN || 3) + 1)) + (EQUIPMENT_SELECT_MIN || 3)), pool.length);
        const result = [];
        for (let i = 0; i < count; i++) {
            const idx = Math.floor(Math.random() * pool.length);
            result.push(pool[idx].id);
            pool.splice(idx, 1);
        }
        return result;
    }

    // ========== AI 装备价值评估（按装备效果强度打分） ==========
    function aiEquipmentValue(eqDef) {
        const v = {
            reviveArmor: 95,        // 满血复活，最高价值
            starWand: 70,           // 法伤×1.5
            demonBlade: 65,         // 低血物伤×2
            coagulationBlade: 68,   // 物理伤害+1+禁疗（2费高性价比）
            amulet: 55,             // 免疫一次致死
            brokenSpine: 58,        // 普攻额外25%
            lightningDagger: 52,    // 每2攻闪电
            eagleFeather: 62,       // 攻速+1+必中
            iceGrip: 50,            // +生命+冰冻
            bloodRing: 48,          // 吸血
            voidCloak: 56,          // 受伤-1
            pureSky: 54,            // 减伤30%
            sweetSpring: 46,        // 生命×1.3+回合回血
            witchCloak: 40,         // 每回合法盾
        };
        return v[eqDef.id] ?? 50;
    }

    // ========== AI 选择装备穿戴单位（按装备类型匹配） ==========
    // 伤害类装备必须落在「确实能造成该类伤害」的单位上，否则加成恒为 0（例如给守卫买凝血之刃）。
    // 同化者不能装增益生命上限的装备（reviveArmor/sweetSpring），这条也在这里统一处理。
    const AI_PHYS_GEAR = ["demonBlade", "coagulationBlade", "brokenSpine", "lightningDagger", "eagleFeather", "iceGrip"];
    function aiEquipmentFitsUnit(eqDef, unit) {
        if (!eqDef || !unit || unit.life <= 0) return false;
        if (eqDef.buffsMaxLife && unit.isAssimilator) return false;
        if (AI_PHYS_GEAR.includes(eqDef.id)) return unit.dmgType === '⚔️' && (unit.dmgValue || 0) > 0;
        if (eqDef.id === 'starWand') return unit.dmgType === '🔮' && (unit.dmgValue || 0) > 0;
        return true;
    }

    function aiPickEquipmentUnit(eqDef, candidates, side) {
        // 物伤类装备：给物伤单位（按攻击力从高到低）
        if (AI_PHYS_GEAR.includes(eqDef.id)) {
            const phys = candidates.filter(u => aiEquipmentFitsUnit(eqDef, u));
            if (phys.length > 0) {
                phys.sort((a, b) => b.dmgValue - a.dmgValue);
                return phys[0];
            }
            return null;   // v17.37：没有吃满收益的单位就不买，别掉进「生命最高」的兜底
        }
        // 法伤类装备：给法伤单位
        if (eqDef.id === 'starWand') {
            const mag = candidates.filter(u => aiEquipmentFitsUnit(eqDef, u));
            if (mag.length > 0) {
                mag.sort((a, b) => b.dmgValue - a.dmgValue);
                return mag[0];
            }
            return null;
        }
        // 复活甲：给关键单位（高价值辅助或高攻）
        if (eqDef.id === 'reviveArmor') {
            const keyNames = ["费机", "武器商", "国王", "参谋", "机车党", "重斧兵", "骑士", "枷锁猎手"];
            const key = candidates.filter(u => keyNames.includes(u.cardName));
            if (key.length > 0) {
                key.sort((a, b) => b.dmgValue - a.dmgValue || b.life - a.life);
                return key[0];
            }
        }
        // 默认：生命最高的（存活最久，收益最大）
        candidates.sort((a, b) => b.life - a.life);
        return candidates[0] || null;
    }

    // ========== AI 局内购买装备 ==========
    // AI 在出牌阶段后、使用单位阶段前调用
    async function aiUseEquipment(myGameId) {
        const side = aiSide;
        if (side < 0) return;
        if (aiGameId !== myGameId) return;  // 异步安全：游戏已重置则放弃本回合装备购买
        const cfg = aiCfg();
        // 诊断开关：plain master 下仍可单独启用 master 装备评估
        const useMasterEquip = aiIsMaster() || (typeof window !== 'undefined' && window.__aiMasterEquip === true);
        const buyRate = side === aiSide ? (aiDifficulty === 'easy' ? 0.15 : aiDifficulty === 'normal' ? 0.40 : aiDifficulty === 'hard' ? 0.70 : 1.0) : 0;
        if (Math.random() > buyRate) return;

        const shop = gameState.equipmentShop[side] || [];
        if (shop.length === 0) return;

        // 费用检查：至少有4费才考虑买装备（保留出单位费用）；无限费模式跳过
        const minMana = 4;
        if (!infiniteManaEnabled && gameState.players[side].mana < minMana) return;

        // 查找可穿戴装备的单位
        const available = gameState.units.filter(u => u.side === side && u.life > 0 && !hasEquipment(u));
        if (available.length === 0) return;

        // 从商店中选择AI能买得起的装备
        const affordable = shop.filter(eqId => {
            const eqDef = getEquipmentDef(eqId);
            return eqDef && (infiniteManaEnabled || gameState.players[side].mana >= eqDef.cost);
        });
        if (affordable.length === 0) return;

        // 大师难度允许多次购买（费用充足时），其他难度单次购买
        const maxBuys = useMasterEquip ? 3 : 1;
        for (let buyIdx = 0; buyIdx < maxBuys; buyIdx++) {
            // 每次重新查找可穿戴单位和可买装备
            const curAvailable = gameState.units.filter(u => u.side === side && u.life > 0 && !hasEquipment(u));
            if (curAvailable.length === 0) break;
            const curShop = gameState.equipmentShop[side] || [];
            const curAffordable = curShop.filter(eqId => {
                const eqDef = getEquipmentDef(eqId);
                // 只考虑「队伍里有单位能用出收益」的装备：避免给零攻单位买伤害装
                return eqDef && (infiniteManaEnabled || gameState.players[side].mana >= eqDef.cost + 2)
                    && curAvailable.some(u => aiEquipmentFitsUnit(eqDef, u));
            });
            if (curAffordable.length === 0) break;

            let chosenEqId;
            if (aiDifficulty === 'easy') {
                chosenEqId = curAffordable[Math.floor(Math.random() * curAffordable.length)];
            } else if (useMasterEquip) {
                curAffordable.sort((a, b) => {
                    const va = aiMasterEquipmentValue(getEquipmentDef(a), side);
                    const vb = aiMasterEquipmentValue(getEquipmentDef(b), side);
                    if (Math.abs(va - vb) <= 8) return getEquipmentDef(a).cost - getEquipmentDef(b).cost;
                    return vb - va;
                });
                chosenEqId = curAffordable[0];
                // 大师：价值太低的装备不买（保留费用给单位）
                if (aiMasterEquipmentValue(getEquipmentDef(chosenEqId), side) < 40) break;
            } else {
                curAffordable.sort((a, b) => {
                    const va = aiEquipmentValue(getEquipmentDef(a));
                    const vb = aiEquipmentValue(getEquipmentDef(b));
                    if (Math.abs(va - vb) <= 8) return getEquipmentDef(a).cost - getEquipmentDef(b).cost;
                    return vb - va;
                });
                chosenEqId = curAffordable[0];
            }

            const eqDef = getEquipmentDef(chosenEqId);
            if (!eqDef) break;

            // 同化者不能装配增益生命的装备
            const candidates = eqDef.buffsMaxLife ? curAvailable.filter(u => !u.isAssimilator) : curAvailable;
            if (candidates.length === 0) break;

            let bestUnit;
            if (aiDifficulty === 'easy') {
                // 简单档保留随机性，但仍只在「吃得满收益」的单位里随机
                const fitUnits = candidates.filter(u => aiEquipmentFitsUnit(eqDef, u));
                bestUnit = fitUnits.length ? fitUnits[Math.floor(Math.random() * fitUnits.length)] : null;
            } else {
                bestUnit = aiPickEquipmentUnit(eqDef, candidates, side);
            }
            if (!bestUnit) break;

            // 扣费 + 穿戴（无限费模式不实际扣费，仅保留名义花费统计）
            if (!infiniteManaEnabled) gameState.players[side].mana -= eqDef.cost;
            statAdd(side, 'energySpent', eqDef.cost);
            bestUnit.equipmentId = chosenEqId;

            // 永久生效类：立即应用（v18.74：AI 日志先写购买，再跑 apply/onEquip，保证「获得护盾」等效果日志排在后面）
            let aiExtraBefore = null;
            addLog(trText(`🤖 🛒 ${side === 0 ? '蓝方' : '红方'} AI 为 ${bestUnit.cardName} 购买了 ${eqDef.name}`, `🤖 🛒 ${side === 0 ? '蓝方' : '红方'} AI is ${bestUnit.cardName} buy ${eqDef.name}`));
            if (eqDef.triggerType === 'permanent' && eqDef.apply) {
                aiExtraBefore = bestUnit.extraAttacks || 0;
                eqDef.apply(bestUnit);
            }
            // v18.74：AI 穿戴同样当回合立即生效（暗影纱获得法术护盾等）
            if (typeof eqDef.onEquip === 'function') eqDef.onEquip(bestUnit);

            showToast(trText(`🤖 AI 装备 ${eqDef.name}`, `🤖 AI equipment ${eqDef.name}`));
            if (aiExtraBefore !== null) applyExtraAttacksImmediately(bestUnit, aiExtraBefore);  // v16.61：AI 穿戴同样当回合生效
            renderUI();
            await aiSleep(300);
            if (aiGameId !== myGameId) return;  // 异步安全：购买期间游戏被重置则终止
        }
    }

    // ========== AI 自动激活装备主动技能（碎镜等） ==========
    function aiActivateEquipmentSkills(side) {
        for (let u of gameState.units) {
            if (u.side === side && u.life > 0 && canActivatePureSky(u)) {
                activatePureSky(u);
            }
        }
    }
