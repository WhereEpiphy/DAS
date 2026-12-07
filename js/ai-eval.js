// ========== AI 评估函数（从 ai.js 拆分）==========
// aiEvaluateThreat / aiMaster* 评估系列：威胁评估/目标选择/放置评分/主脑分析
// ========== AI 控制器（优化版）==========
// AI 决策：出牌、移动、攻击、技能使用
// 支持三档难度：easy（新手）/ normal（合理）/ hard（策略+连招）
//
// ── 核心系统 ──
//   1. 威胁评估（aiEvaluateThreat）：量化敌方单位危险度
//   2. 集火系统（aiFocusTargetId）：集中火力打高威胁目标
//   3. 组合技识别（aiDetectCombos）：识别并执行卡牌连招
//   4. 防守意识（aiShouldProtect）：保护关键单位
//   5. 费用规划（aiPlanMana）：为combo预留费用
//   6. 难度分层：easy/normal/hard 有真实策略差异

    // ── AI 内部状态（每回合重置）──
    let aiFocusTargetId = null;        // 集火目标ID
    let aiComboPlan = null;             // 当前回合的组合技计划
    let aiReservedMana = 0;             // 预留费用（给combo组件）
    let aiSkipAttackIds = new Set();    // 本回合跳过攻击的单位（为combo留buff）

    function aiSleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    // v18.96：单位当前攻击射程（天秤座按双方存活单位数动态 1/2/3）——AI 评估与引擎/UI 同源
    function aiRangeOf(u) {
        if (typeof getEffectiveAttackRange === 'function') return getEffectiveAttackRange(u);
        return (u && u.range) || 0;
    }

    // ========== 难度行为参数 ==========
    // 不同难度下的行为概率配置
    const AI_DIFFICULTY_CONFIG = {
        easy:   { comboRate: 0,    focusFire: false, manaPlan: false, defense: false, skillUseRate: 0.4, mistakeRate: 0.35, skipActionRate: 0.25 },
        normal: { comboRate: 0.6,  focusFire: true,  manaPlan: false, defense: false, skillUseRate: 0.85, mistakeRate: 0.10, skipActionRate: 0.05 },
        hard:   { comboRate: 0.9,  focusFire: true,  manaPlan: true,  defense: true,  skillUseRate: 0.95, mistakeRate: 0.02, skipActionRate: 0.0  },
        master: { comboRate: 1.0,  focusFire: true,  manaPlan: true,  defense: true,  skillUseRate: 1.0,  mistakeRate: 0,    skipActionRate: 0.0,  predict: true },  // 大师：全参数拉满 + 敌方反击预判
        // 专家（试炼塔 6-8 层专用）：参数与大师相同，但额外走 aiIsExpert() 分支的改进评估/行动优先级。
        // 只新增档位，不改 easy/normal/hard/master —— PvP 人机对战体验不受影响。
        expert: { comboRate: 1.0,  focusFire: true,  manaPlan: true,  defense: true,  skillUseRate: 1.0,  mistakeRate: 0,    skipActionRate: 0.0,  predict: true }
    };
    // ── 双 AI 基准测试钩子（仅 .Attention/ai_bench.js 设置 window.__aiBench.active 时生效）──
    // 正常对局 window.__aiBench 不存在：aiOwnsSide 等价于 side === aiSide，aiDifficultyOf 等价于 aiDifficulty。
    function aiBenchState() {
        return (typeof window !== 'undefined' && window.__aiBench && window.__aiBench.active) ? window.__aiBench : null;
    }
    function aiOwnsSide(side) {
        const bench = aiBenchState();
        if (bench) return (bench.sides || []).indexOf(side) >= 0;
        return side === aiSide;
    }
    function aiDifficultyOf(side) {
        const bench = aiBenchState();
        if (bench && bench.diff && bench.diff[side]) return bench.diff[side];
        return aiDifficulty;
    }
    function aiCfg() {
        const base = AI_DIFFICULTY_CONFIG[aiDifficultyOf(aiSide)] || AI_DIFFICULTY_CONFIG.normal;
        if (gameState.mode === 'roguelike' && aiSide === 1) {
            // 试炼塔：对手按层数决定（roguelikeEnemyFor），难度已在开战时写入 aiDifficulty
            const enemy = (typeof roguelikeEnemyFor === 'function' && roguelikeRun) ? roguelikeEnemyFor(roguelikeRun) : null;
            if (enemy && enemy.priority) return { ...base, priority: enemy.priority };
        }
        return base;
    }
    // 大师级策略（全局行动规划 / 卡牌序列 / 反击预判）：expert 也复用。
    // v17.90 Batch 1 结论：在当前基准里 master 专属逻辑整体为净负收益（33% → 关闭后 50%），
    // 因此默认先走常规单位循环/常规卡牌评估（保留 master 参数）；需要对比旧逻辑时设 window.__aiMasterLegacy=true。
    function aiIsMaster() {
        return (aiDifficulty === 'master' || aiDifficulty === 'expert')
            && typeof window !== 'undefined' && window.__aiMasterLegacy === true;
    }
    // 专家专属改进（攻击目标综合评分 / 行动优先级等）只挂在这个判断下
    function aiIsExpert() { return aiDifficulty === 'expert'; }
    // v17.91 Batch 2：master/expert 层级（不再等同于旧 master 库），用于挂 master-only 正向增量
    function aiIsMasterTier() { return aiDifficulty === 'master' || aiDifficulty === 'expert'; }
    function aiMasterPlusEnabled() {
        return aiIsMasterTier() && typeof window !== 'undefined' && window.__aiMasterPlus === true;
    }
    // v17.92 Batch 3：master/expert 的 1-ply 攻击候选评估（攻击后局面：击杀/反击/攻城）
    function aiMasterPlus3Enabled() {
        return aiIsMasterTier() && typeof window !== 'undefined' && window.__aiMasterPlus3 === true;
    }
    // v17.93 Batch 4：master/expert 回合级攻击分配规划（全局贪心，避免逐单位 overkill）
    function aiMasterPlannerEnabled() {
        return aiIsMasterTier() && typeof window !== 'undefined' && window.__aiMasterPlanner === true;
    }
    // v17.94 Batch 5：master/expert 的回合级战略层（race/trade），先决定「这回合是推进拆城还是换血」
    function aiMasterStrategyEnabled() {
        return aiIsMasterTier() && typeof window !== 'undefined' && window.__aiMasterStrategy === true;
    }

    // v17.89 Batch 1 A/B 开关：默认关闭（试验未过门槛）；基准/调试时设 window.__aiBatch1=true 才启用。
    function aiBatch1Enabled() {
        return typeof window !== 'undefined' && window.__aiBatch1 === true;
    }

    // AI 计算卡牌费用（含国王征税、狂战士等修正）
    function aiGetCardCost(side, card) {
        let cost = card.cost;
        if (card.name === "狂战士") {
            const enemyCount = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror).length;  // 镜像/尸体不算敌方单位
            if (card.life + enemyCount >= 5) cost = 2;
        }
        cost = Math.max(0, cost + (gameState.kingCostMod[side] || 0));
        return cost;
    }

    // v18.97：估算某方「下个我方回合」可用费用 = 基础回合收入 + 费机加费 + 费者攻击加费（上限 manaMax）。
    // 用于禁卫禁用选牌等「对方下回合放不放得起」的判断：费机/费者额外加费可能让当前放不起的牌下回合放得起。
    function aiEstimateNextTurnMana(side) {
        const p = gameState.players[side];
        if (!p) return 0;
        const turnCount = (gameState.matchStats && gameState.matchStats.turnCount) || 1;
        const nextBigRound = Math.ceil((turnCount + 1) / 2);
        const isDeathRound = nextBigRound >= ENDGAME.DEATH_ROUND_START && !['endless', 'roguelike'].includes(gameState.mode);
        const baseGain = isDeathRound ? 0 : (gameState.mode === 'endless' ? 2 : (nextBigRound >= 6 ? 2 : 1));
        let mana = p.mana + baseGain;
        // 费机：回合开始被动加费，每个存活且仍有次数（<3）的费机 +1
        mana += gameState.units.filter(u => u.side === side && u.cardName === '费机' && u.life > 0 && (u.feijiBonusGiven || 0) < 3).length;
        // 费者：攻击加费，每个存活可行动的费者预计 +1
        mana += gameState.units.filter(u => u.side === side && u.cardName === '费者' && u.life > 0 && !u.isMirror && (u.stun || 0) <= 0).length;
        return Math.min(mana, p.manaMax);
    }

    // v18.97：憋费攒卡——手里「现在放不起、但下回合憋费就放得起」的最高价值牌（憋费目标）。
    // 存在憋费目标时，AI 应忍住不下低价值填充牌，把费用攒到能一次下出关键牌。
    function aiHandBankTarget(side) {
        const p = gameState.players[side];
        if (!p) return null;
        const cfg = aiCfg();
        const effectiveMana = p.mana - (cfg.manaPlan ? aiReservedMana : 0);
        const nextMana = aiEstimateNextTurnMana(side);
        let best = null, bestP = -Infinity;
        for (const c of p.hand) {
            if (c.disabled || c.name === '护盾' || c.name === '无中生有' || c.name === '鼠疫') continue;
            const cost = aiGetCardCost(side, c);
            if (cost <= effectiveMana) continue;   // 现在放得起：不是憋费目标
            if (cost > nextMana) continue;         // 下回合也放不起：憋不到
            const pr = aiCardPlacePriority(c);
            if (pr > bestP) { bestP = pr; best = c; }
        }
        return best;
    }

    // v18.97：忌惮玩家手牌——对方下回合放得起的手牌进攻压力（杀手数/AOE数/总伤）。
    // 用于放置时避开会被对方手牌收割的位置、以及不送脆皮填充牌。
    function aiEnemyHandPressure(side) {
        const enemy = 1 - side;
        const nextMana = aiEstimateNextTurnMana(enemy);
        const AOE_NAMES = ['琴魔', '双剑', '火神', '水瓶座', '剑客', '旋斧人', '鞑靼', '炸弹兵', '燕隼', '掠影', '三刀', '双刀'];
        let killers = 0, aoe = 0, dmg = 0;
        for (const c of gameState.players[enemy].hand) {
            if (c.disabled) continue;
            if (aiGetCardCost(enemy, c) > nextMana) continue;
            const d = c.dmgValue || 0;
            dmg += d;
            if (d >= 2 || c.name === '骑士') killers++;
            if (AOE_NAMES.includes(c.name)) aoe++;
        }
        return { killers, aoe, dmg, high: (killers + aoe) >= 1 };
    }

    // v18.97：是否「忍住不下这张牌」（憋费攒卡 / 忌惮手牌），仅 hard+ 生效。
    function aiShouldHoldCard(side, card) {
        const cfg = aiCfg();
        if (!cfg.manaPlan) return false;
        const pr = aiCardPlacePriority(card);
        // 憋费：有更高价值的憋费目标，且当前是低价值填充牌 → 攒费不下
        const bank = aiHandBankTarget(side);
        if (bank && bank !== card && pr < aiCardPlacePriority(bank) && pr < 20) return true;
        // 忌惮手牌：对方下回合握有杀手/AOE，当前是脆皮低价值填充牌 → 不送
        if (card.life <= 3 && pr < 20 && aiEnemyHandPressure(side).high) return true;
        return false;
    }

    // ========== 威胁评估系统（v18.77 · 动态版）==========
    // 旧版只看「卡面数值 + 固定卡名加分」，面板漂亮但下回合打不出伤害的单位也会被高估，
    // 且完全忽略真实状态（buff / 装备 / 护盾 / 蓄力 / 眩晕 / 经济剩余 / 光环覆盖）。
    // 新版按「下回合真实数值与价值」四块估算，返回 0~100：
    //   ① 输出 = 真实单次伤害（鼓舞/祭献/酒/炮手/懒惰蓄力/爱妃光环/星痕/妖刀/断脊/雷刃）
    //            × 下回合攻击次数（额外攻速/绫罗/射手座） × 实际命中数（按当前站位算 AOE）
    //   ② 生存 = 生命 + 各类护盾 + 碎镜/麻木者/雅典娜/护身符/复活/绝对免疫 → 击杀成本
    //   ③ 价值 = 技能就绪（按技能效果类型）/ 经济剩余（费机剩几次、国王）/ 光环覆盖人数 /
    //            治疗目标数 / 武器商 combo / 嘲讽 / 悬赏，全部按当前局面计算
    //   ④ 节奏 = 下回合能否行动（眩晕≥2 整回合跳过、弱化≥2 伤害无效、沉默/致盲封技能）、蓄力释放、本体压力
    function aiThreatCardDef(unit) {
        return (typeof CARD_LIBRARY !== 'undefined' && CARD_LIBRARY) ? CARD_LIBRARY.find(c => c.name === unit.cardName) : null;
    }
    function aiThreatForward(side) {
        return (typeof getForwardDelta === 'function') ? getForwardDelta(side) : (side === 0 ? -1 : 1);
    }
    // 下回合攻击次数（按 startTurn 的重置公式；不受「本回合已攻击」影响）
    function aiNextTurnAttacks(unit) {
        let atk = 1 + (unit.extraAttacks || 0) + (unit.riluoPlaced ? 1 : 0);
        if (unit.cardName === "射手座") atk = 1 + Math.min(3, unit.sagittariusBonus || 0) + (unit.extraAttacks || 0) + (unit.riluoPlaced ? 1 : 0);
        return Math.max(0, atk);
    }
    // 真实单次伤害（与普攻加成顺序对齐；真伤不吃攻击侧加成）
    function aiThreatHitDamage(unit) {
        let d = (typeof getEffectiveAttackDmg === 'function') ? getEffectiveAttackDmg(unit) : (unit.dmgValue || 0);
        if (d <= 0) return 0;
        if (typeof isTrueDamageAttacker === 'function' && isTrueDamageAttacker(unit)) return Math.max(0, d);
        // v19.27：与实战结算同口径——公主/芭蕾舞者不吃任何伤害加成（鼓舞/祭献/送酒/爱妃光环/星痕/妖刀期望值都不计），
        // 只有断脊 +1.5、雷刃 +0.5 这类例外保留；否则 AI 威胁评估会高估这两张卡的输出。
        const noBonus = (typeof noDamageBonusUnit === 'function')
            ? noDamageBonusUnit(unit)
            : (unit.cardName === '公主' || unit.cardName === '芭蕾舞者');
        const threatBonusType = unit.dmgType === '⚔️' ? 'physical' : 'magic';
        const canBonus = !noBonus && (typeof canApplyBonus !== 'function' || canApplyBonus(unit, threatBonusType));
        if (canBonus) {
            d += Math.max(0, unit.tempAttackBonus || 0);       // 鼓舞（下回合队友仍可给）
            d += Math.max(0, unit.nextAttackBonus || 0);       // 祭献（未消耗则保留）
            if (unit.nextAttackDouble) d *= 2;                 // 送酒：下次攻击×2
            d += Math.max(0, unit.gunnerBonus || 0);           // 炮手层数（下回合断档则清零，按当前层数估）
        }
        if (unit.cardName === "懒惰者") d = 1 + Math.min(3, unit.lazyCharge || 0);   // 懒惰者普攻法伤 = 1+层数
        if (canBonus) {
            const aura = (typeof applyAifeiAura === 'function') ? applyAifeiAura(unit, true, unit.dmgType) : { bonus: 0 };
            d += Math.max(0, aura.bonus || 0);                 // 爱妃光环（按真实站位）
            if (unit.equipmentId === 'starWand' && unit.dmgType === '🔮') d = Math.ceil(d * 1.5);
            if (unit.equipmentId === 'demonBlade' && unit.dmgType === '⚔️') d *= 1.35;   // 半血以下×2 的期望值
        }
        if (unit.equipmentId === 'brokenSpine') d += 1.5;                            // 目标上限25%（按常见生命估）
        if (unit.equipmentId === 'lightningDagger') d += 0.5;                        // 每2次攻击额外1点AOE
        return Math.max(0, d);
    }
    // 单次攻击的实际命中数（用当前站位算 AOE，而不是卡面固定值）
    function aiThreatAoeTargets(unit, victims) {
        const fwd = aiThreatForward(unit.side);
        const alive = (victims || []).filter(v => v.life > 0 && !(typeof isPisces === 'function' && isPisces(v)));
        if (alive.length === 0) return 1;
        const inFront = (maxD) => alive.filter(v => v.col === unit.col && (v.row - unit.row) * fwd >= 0 && (v.row - unit.row) * fwd <= maxD).length;
        const inRow = (row) => alive.filter(v => v.row === row).length;
        const around = () => alive.filter(v => Math.abs(v.row - unit.row) <= 1 && Math.abs(v.col - unit.col) <= 1).length;
        let n = 1;
        switch (unit.cardName) {
            case '剑客': n = inFront(Math.max(1, unit.range || 2)); break;
            case '火神': n = inFront((unit.fireGodBuffTurns || 0) > 0 ? 3 : Math.max(1, unit.range || 1)); break;
            case '水瓶座': n = inRow(unit.row + fwd); break;
            case '旋斧人': n = around(); break;
            case '懒惰者': n = alive.length; break;
            case '双刀': case '三刀': case '双剑': n = inRow(unit.row + fwd); break;
            case '标枪手': n = alive.filter(v => v.row === unit.row && v.col === unit.col).length + inFront(1); break;
            case '炮手': n = inFront(Math.max(1, unit.range || 3)); break;
            case '燕隼': {  // 曼哈顿≤2 内任选一格单格 AOE：取可达格中敌方最多的一格
                let best = 1;
                for (const v of alive) {
                    if (Math.abs(v.row - unit.row) + Math.abs(v.col - unit.col) > 2) continue;
                    const cnt = alive.filter(x => x.row === v.row && x.col === v.col).length;
                    if (cnt > best) best = cnt;
                }
                n = best; break;
            }
            default: n = 1;
        }
        return Math.max(1, Math.min(3, n));
    }
    // 击杀成本：生命 + 护盾 + 减伤/免疫/复活等真实生存手段
    function aiThreatSurvival(unit) {
        let ehp = (unit.life || 0) + (unit.shieldValue || 0) + (unit.braceShield || 0) + (unit.nativeShieldValue || 0) + (unit.magicShieldValue || 0);
        if (unit.pureSkyDamageReduction) ehp = ehp / 0.7;                       // 碎镜：永久减伤30%
        if (unit.cardName === '麻木者') ehp += 2;                               // 每次受伤-1：等效多挨几下
        if (unit.cardName === '雅典娜' && typeof athenaAegis !== 'undefined' && athenaAegis && athenaAegis.active && athenaAegis.unitId === unit.id) ehp += 2;
        if (unit.equipmentId === 'amulet' && !unit.amuletUsed) ehp += (unit.life || 0) * 0.8;    // 免致命一次
        if (unit.equipmentId === 'reviveArmor' && !unit.reviveUsed) ehp += (unit.life || 0) * 0.6;
        if ((unit.reviveTimesLeft || 0) > 0) ehp += Math.min(3, unit.reviveTimesLeft) * (unit.life || 0) * 0.35;  // 猫/蟑螂
        if (unit.cardName === '凤凰座') ehp += 2;                               // 涅槃
        if ((unit.absoluteImmunityTurns || 0) > 0) ehp += 2.5 * unit.absoluteImmunityTurns;
        if ((unit.invincibleTurns || 0) > 0) ehp += 1.5 * unit.invincibleTurns;
        if (unit.virgoBlessed) ehp += 1.5;
        if (unit.carriedBy != null) ehp += 1;                                   // 被飞马座驮着（霸体保护）
        return Math.max(0, ehp);
    }
    // 非伤害价值：技能就绪 + 经济剩余 + 光环覆盖 + 治疗目标 + combo + 战术价值（全部按当前局面）
    function aiThreatUtility(unit, allies) {
        let util = 0;
        const card = aiThreatCardDef(unit);
        // ① 主动技能：下回合是否可用 + 按技能效果类型计价
        if (card && card.skill && !unit.isTwinPhantom) {
            const cd = Math.max(0, (unit.skillCooldown || 0) - 1);   // 下个我方回合开始 -1
            const blocked = (unit.silenced || 0) >= 2 || (unit.eagleEyeTurns || 0) >= 2;
            const def = (typeof SKILL_DEFS !== 'undefined' && SKILL_DEFS) ? SKILL_DEFS[card.skill] : null;
            if (!blocked && cd <= 0) {
                let v = 5;
                const effects = def && Array.isArray(def.effects) ? def.effects : [];
                for (const e of effects) {
                    if (!e) continue;
                    if (e.type === 'damage' || e.type === 'stun' || e.type === 'debuff' || e.type === 'setShaLinBind' || e.type === 'lustFlatter') v += 4;
                    else if (e.type === 'knightKill' || e.type === 'kill') v += 6;
                    else if (e.type === 'heal' || e.type === 'addShield' || e.type === 'buff') v += 3;
                    else v += 1;
                }
                util += v;
            } else if (!blocked) {
                util += 2;
            }
        }
        // ② 经济：按剩余收益算（费机最多 3 次，国王每回合持续征税）
        if (unit.cardName === '费机') util += 6 * Math.max(0, 3 - (unit.feijiBonusGiven || 0));
        if (unit.cardName === '国王') util += 14;
        // ③ 光环：按真实覆盖人数
        if (unit.cardName === '爱妃') {
            const covered = (allies || []).filter(a => {
                const d = (a.row - unit.row) * aiThreatForward(unit.side);
                return d > 0 && d <= 2 && a.col === unit.col && a.life > 0;
            }).length;
            util += covered * 4 + 2;
        }
        if (unit.cardName === '参谋') util += Math.min(6, (allies || []).length * 2);
        // ④ 治疗/辅助：按真实可治疗/可增益目标数
        if (unit.cardName === '牧师') {
            const wounded = (allies || []).filter(a => Math.abs(a.row - unit.row) <= 1 && Math.abs(a.col - unit.col) <= 1 && a.life < (a.maxLife || a.life)).length;
            util += Math.min(8, wounded * 3);
        }
        if (unit.cardName === '中医') util += Math.min(8, (allies || []).filter(a => a.life < (a.maxLife || a.life)).length * 2);
        if (unit.cardName === '鼓手' || unit.cardName === '号角兵') util += Math.min(8, (allies || []).filter(a => (a.dmgValue || 0) > 0).length * 2);
        if (unit.cardName === '武器商') util += (allies || []).filter(a => a.cardName === '三刀' || a.cardName === '双刀').length * 5;
        if (unit.cardName === '军营') util += 6;
        if (unit.cardName === '公主') util += 6;
        if (unit.cardName === '显眼包') util += 12;    // 嘲讽强制（战术价值）
        if (unit.cardName === '同化师') util += 5;
        if ((unit.bountyLevel || 0) > 0) util += unit.bountyLevel * 8;   // 击杀收益（动态）
        return Math.max(0, util);
    }
    // 蓄力/反击的「下回合爆发」与节奏
    function aiThreatSpike(unit) {
        let spike = 0;
        if (unit.superCharging && (unit.superChargeTurnsLeft || 0) <= 1) spike += 8;   // 重斧兵下回合释放
        if (unit.isSweepCharging) spike += 6;                                          // 双剑横扫
        if (unit.halberdierCharging) spike += 4;                                       // 戟兵突刺
        if (unit.isCharging) spike += 3;                                               // 斧兵/弩手蓄力完成
        if (unit.braceActive) spike += 5;                                              // 反击兵蓄势反打
        if (unit.blazeCharging || unit.qinmoCharging) spike += 2;
        if (unit.motCharging) spike += 1;
        return spike;
    }
    function aiEvaluateThreat(unit, mySide) {
        if (!unit || unit.life <= 0) return 0;
        if (unit.isMirror) return 0;
        const victims = gameState.units.filter(u => u.side === mySide && u.life > 0);
        const allies = gameState.units.filter(u => u.side === unit.side && u.life > 0 && u.id !== unit.id);

        // ① 输出：真实单次伤害 × 下回合攻击次数 × 实际命中数
        let output = 0;
        const perHit = aiThreatHitDamage(unit);
        const attacks = aiNextTurnAttacks(unit);
        if (perHit > 0 && attacks > 0) output = perHit * attacks * aiThreatAoeTargets(unit, victims);

        // ④ 节奏：眩晕≥2 在下个回合开始仍为眩晕（整回合跳过）；弱化≥2 下回合伤害无效
        let outFactor = 1, utilFactor = 1;
        if ((unit.stun || 0) >= 2) { outFactor *= 0.15; utilFactor *= 0.2; }
        if ((unit.weakenedTurns || 0) >= 2) outFactor = 0;
        output *= outFactor;

        const survival = aiThreatSurvival(unit);
        const utility = aiThreatUtility(unit, allies) * utilFactor;
        const spike = aiThreatSpike(unit);

        // 位置/本体压力：越接近我方城池越危险；下回合能直接攻城再加权
        const myCastleRow = (typeof getOwnCastleRow === 'function') ? getOwnCastleRow(mySide) : (mySide === 0 ? 4 : 0);
        const distToCastle = Math.abs(unit.row - myCastleRow);
        let score = output * 5 + survival * 1.8 + utility + spike + (5 - distToCastle) * 1.5;
        // 本体压力按「下回合视角」：眩晕1 会在回合结束-1、下次行动恢复，用清掉 stun 的浅拷贝判定；
        // 眩晕≥2（下回合仍被跳）/弱化≥2（下回合伤害无效）/无输出的一律不给本体压力。
        const probeNext = Object.assign({}, unit, { stun: 0 });
        if ((unit.stun || 0) < 2 && perHit > 0 && outFactor > 0
            && typeof canAttackBase === 'function' && typeof hasAttackAbility === 'function'
            && hasAttackAbility(probeNext) && canAttackBase(probeNext)) {
            score += 5 + (unit.dmgValue || 0) * 1.2;
        }
        // 双鱼座：不可被攻击 / 不能攻击本体 / 不阻挡 → 威胁大幅降低
        if (typeof isPisces === 'function' && isPisces(unit)) score *= 0.5;
        return Math.min(100, Math.max(0, Math.round(score)));
    }

    // ========== 控制收益评估（v18.76）==========
    // 眩晕/定身/弱化/致盲/谄媚等「控制」只封锁单位的**行动**（攻击 / 主动技能 / 移动），
    // 对纯被动收益（费机加费、国王征税、武器商被动、爱妃光环、牧师治疗…）完全无效。
    // 旧逻辑按 aiEvaluateThreat 选控制目标，而威胁分为了「优先击杀经济单位」给费机 +25，
    // 导致催眠师每回合都去眩晕玩家的费机 —— 纯属浪费控制（费机本来就不能行动、加费是回合开始被动）。
    function aiHasActiveSkill(unit) {
        if (!unit) return false;
        const card = (typeof CARD_LIBRARY !== 'undefined' && CARD_LIBRARY) ? CARD_LIBRARY.find(c => c.name === unit.cardName) : null;
        return !!(card && card.skill);
    }
    // 「控制对它没有任何收益」：既打不出伤害（无攻击能力），也没有主动技能可封 —— 纯被动单位
    function aiIsControlUselessTarget(unit) {
        if (!unit || unit.life <= 0) return true;
        if (typeof hasAttackAbility === 'function' && hasAttackAbility(unit)) return false;
        if ((unit.dmgValue || 0) > 0) return false;
        if (aiHasActiveSkill(unit)) return false;
        return true;
    }
    // 纯控制技能（不含伤害/斩杀）：对「控制无用」的单位施放没有收益，应改选真正能行动的目标或跳过
    function aiIsPureControlSkill(skillName) {
        const def = (typeof SKILL_DEFS !== 'undefined' && SKILL_DEFS) ? SKILL_DEFS[skillName] : null;
        if (!def || !Array.isArray(def.effects)) return false;
        const CONTROL_EFFECTS = ['stun', 'debuff', 'setShaLinBind', 'lustFlatter', 'silence', 'bind', 'disableHandCard'];
        let hasControl = false;
        for (const eff of def.effects) {
            if (!eff) continue;
            const t = eff.type;
            // 带伤害/斩杀的控制技能：打费机之类的脆皮仍然有收益，保持原目标逻辑
            if (t === 'damage' || t === 'knightKill' || t === 'kill' || t === 'selfDestruct' || t === 'bomberSelfDestruct') return false;
            if (CONTROL_EFFECTS.includes(t)) hasControl = true;
        }
        return hasControl;
    }
    // 控制技能选目标评分：控制无用的单位直接 0（永远排到真正能行动的单位之后）
    function aiControlTargetScore(unit, mySide) {
        if (aiIsControlUselessTarget(unit)) return 0;
        return aiEvaluateThreat(unit, mySide);
    }

    // ========== 集火目标管理 ==========
    // 获取当前集火目标（如已死亡则重新选择威胁最高的）
    function aiGetFocusTarget(mySide) {
        // v7.1 大师：优先使用战略集火目标（可击杀性×威胁综合）
        if (aiIsMaster() && typeof aiFocusTargetId2 !== "undefined" && aiFocusTargetId2 !== null) {
            const t2 = gameState.units.find(u => u.id === aiFocusTargetId2 && u.life > 0);
            if (t2) { aiFocusTargetId = t2.id; return t2; }
        }
        if (aiFocusTargetId !== null) {
            const target = gameState.units.find(u => u.id === aiFocusTargetId && u.life > 0);
            if (target) return target;
        }
        const enemies = gameState.units.filter(u => u.side !== mySide && u.life > 0);
        if (enemies.length === 0) return null;
        enemies.sort((a, b) => aiEvaluateThreat(b, mySide) - aiEvaluateThreat(a, mySide));
        aiFocusTargetId = enemies[0].id;
        return enemies[0];
    }

    // ========== 攻击目标选择（升级版）==========
    // 优先级：嘲讽强制 > 斩杀线 > 集火目标 > 威胁最高
    function aiSelectAttackTarget(attacker, enemies) {
        if (!enemies || enemies.length === 0) return null;

        // 色欲者·谄媚（v11.38）：被谄媚的敌方无法对带邪吻的友方造成任何伤害（任何方式均被拦截）——先从候选剔除，避免 AI 空耗行动
        if (isFlatteredEnemy(attacker)) {
            const usable = enemies.filter(e => !isKissMarkedUnit(e));
            if (usable.length === 0) return null;
            enemies = usable;
        }

        // 0. 天蝎座：优先标记未被蝎毒的高威胁目标（标记后每回合真伤，永久收益）
        if (attacker.cardName === "天蝎座") {
            const unstung = enemies.filter(e => !e.scorpioStung && e.life > 0 && !e.isMirror);
            if (unstung.length > 0) {
                unstung.sort((a, b) => aiEvaluateThreat(b, attacker.side) - aiEvaluateThreat(a, attacker.side));
                return unstung[0];
            }
        }

        // 1. 嘲讽强制目标（显眼包）
        const taunters = enemies.filter(e => e.cardName === "显眼包");
        if (taunters.length > 0) {
            // 多个嘲讽时选威胁最高的
            taunters.sort((a, b) => aiEvaluateThreat(b, attacker.side) - aiEvaluateThreat(a, attacker.side));
            return taunters[0];
        }

        // 2. 斩杀线：能打死的优先（选威胁最高的可击杀目标）
        const canKill = enemies.filter(e => e.life <= aiEstimateDamage(attacker, e));
        if (canKill.length > 0) {
            canKill.sort((a, b) => {
                // 悬赏单位优先击杀（有赏金收益），其次按威胁排序
                const ba = a.bountyLevel || 0, bb = b.bountyLevel || 0;
                if (ba !== bb) return bb - ba;
                return aiEvaluateThreat(b, attacker.side) - aiEvaluateThreat(a, attacker.side);
            });
            return canKill[0];
        }

        // 3. 集火目标（如果集火目标在可攻击范围内）
        if (aiCfg().focusFire) {
            const focus = aiGetFocusTarget(attacker.side);
            if (focus && enemies.some(e => e.id === focus.id)) return focus;
        }

        // 4. 威胁最高的
        enemies.sort((a, b) => aiEvaluateThreat(b, attacker.side) - aiEvaluateThreat(a, attacker.side));
        return enemies[0];
    }

    // ========== 组合技识别系统 ==========
    // 检测手牌中可执行的组合技，返回计划列表
    // 每个 combo: { type, cards, priority, execute }
    function aiDetectCombos(side) {
        const hand = gameState.players[side].hand;
        const units = gameState.units.filter(u => u.side === side && u.life > 0);
        const combos = [];
        const cfg = aiCfg();
        // 统一掷骰：本回合是否进入 combo 决策（避免每个 combo 独立掷骰导致行为不一致）
        const comboRoll = Math.random();
        const comboActive = comboRoll < cfg.comboRate;

        // ── Combo 1: 武器商 + 三刀/双刀 ──
        // 先下武器商，同格下三刀/双刀，本回合攻击次数翻倍
        const smithCard = hand.find(c => c.name === "武器商" && !c.disabled);  // 卡对象（区别于其他函数里的布尔 hasWeaponSmith，避免同名误导）
        const hasTripleBlade = hand.find(c => c.name === "三刀" && !c.disabled);
        const hasDualBlade = hand.find(c => c.name === "双刀" && !c.disabled);
        // 也检查场上是否已有武器商
        const weaponSmithOnBoard = units.some(u => u.cardName === "武器商");

        if (smithCard && (hasTripleBlade || hasDualBlade) && comboActive) {
            const partner = hasTripleBlade || hasDualBlade;
            const partnerCost = aiGetCardCost(side, partner);
            const smithCost = aiGetCardCost(side, smithCard);
            if (gameState.players[side].mana >= smithCost + partnerCost) {
                combos.push({
                    type: 'place_pair',
                    name: '武器商+连击',
                    first: { card: smithCard, role: 'support' },
                    second: { card: partner, role: 'attacker', sameCell: true },
                    priority: 90
                });
            }
        }
        // 场上已有武器商 + 手牌有三刀/双刀
        if (weaponSmithOnBoard && (hasTripleBlade || hasDualBlade) && comboActive) {
            const partner = hasTripleBlade || hasDualBlade;
            combos.push({
                type: 'place_on_smith',
                name: '连击+武器商',
                card: partner,
                priority: 75
            });
        }

        // ── Combo 2: 费机 + 高费单位 ──
        // 先下费机，后续回合多费用下高费卡
        const hasFeiji = hand.find(c => c.name === "费机" && !c.disabled);
        const hasHighCost = hand.find(c => c.cost >= 3 && !c.disabled && c.name !== "费机" && c.name !== "护盾" && c.name !== "无中生有" && c.name !== "鼠疫");
        if (hasFeiji && hasHighCost && comboActive) {
            combos.push({
                type: 'place_first',
                name: '费机+高费',
                card: hasFeiji,
                priority: 70,
                reserveMana: 2  // 困难模式预留费用给高费卡
            });
        }

        // ── Combo 3: 调酒师 + 高攻单位 ──
        // 调酒师给高攻单位送酒，下次攻击翻倍
        const hasBartender = hand.find(c => c.name === "调酒师" && !c.disabled);
        const myAttackers = units.filter(u => u.dmgValue >= 2 && u.attacksLeftThisTurn > 0 && u.cardName !== "调酒师");
        const hasHighAtkInHand = hand.find(c => c.dmgValue >= 2 && !c.disabled && c.name !== "调酒师");
        if (hasBartender && (myAttackers.length > 0 || hasHighAtkInHand) && comboActive) {
            combos.push({
                type: 'bartender_buff',
                name: '调酒师+高攻',
                card: hasBartender,
                priority: 65,
                // 记录送酒目标偏好
                buffTarget: myAttackers.length > 0
                    ? myAttackers.sort((a, b) => b.dmgValue - a.dmgValue)[0]
                    : null
            });
        }

        // ── Combo 4: 骑士 vs 敌方重斧兵 ──
        // 如果敌方有蓄力中的重斧兵，优先用骑士秒杀
        const enemyHeavyAxeman = gameState.units.find(u =>
            u.side !== side && u.life > 0 && u.cardName === "重斧兵" && u.superCharging);
        const hasKnight = hand.find(c => c.name === "骑士" && !c.disabled);
        const knightOnBoard = units.find(u => u.cardName === "骑士" && !u.knightSkillUsed && u.attacksLeftThisTurn > 0);
        if (enemyHeavyAxeman) {
            if (knightOnBoard) {
                combos.push({
                    type: 'knight_execute',
                    name: '骑士秒杀重斧兵',
                    unit: knightOnBoard,
                    target: enemyHeavyAxeman,
                    priority: 95
                });
            } else if (hasKnight) {
                combos.push({
                    type: 'place_knight',
                    name: '下骑士针对重斧兵',
                    card: hasKnight,
                    priority: 85
                });
            }
        }

        // ── Combo 5: 骑士/技能秒杀敌方高悬赏单位（击杀获得赏金） ──
        const enemyHighBounty = gameState.units.find(u =>
            u.side !== side && u.life > 0 && (u.bountyLevel || 0) >= 3 && !isPisces(u));
        if (enemyHighBounty) {
            if (knightOnBoard) {
                combos.push({
                    type: 'knight_execute',
                    name: '骑士秒杀悬赏单位',
                    unit: knightOnBoard,
                    target: enemyHighBounty,
                    priority: 88
                });
            } else if (hasKnight) {
                combos.push({
                    type: 'place_knight',
                    name: '下骑士针对悬赏单位',
                    card: hasKnight,
                    priority: 80
                });
            }
        }

        // 按优先级排序
        combos.sort((a, b) => b.priority - a.priority);
        return combos;
    }

    // ========== 防守意识 ==========
    // 判断某单位是否需要保护（是否被敌方高威胁单位威胁）
    function aiShouldProtect(unit, side) {
        if (!unit || unit.life <= 0) return false;
        // 关键单位才保护：悬赏单位（>=2级，被移除会送对方赏金）与核心辅助
        const keyUnits = ["费机", "武器商", "国王", "参谋", "调酒师", "鼓手"];
        const isBountyUnit = (unit.bountyLevel || 0) >= 2;
        if (!keyUnits.includes(unit.cardName) && !isBountyUnit) return false;
        // 检查附近是否有能攻击到它的敌方单位（按游戏攻击语义：正前方同列，近战 range1 需前1格、远程同列 range 内可越过）
        const forward = getForwardDelta(side);
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0 && u.attacksLeftThisTurn > 0);
        for (let e of enemies) {
            const rowDist = (unit.row - e.row) * forward;  // 敌方在单位正前方时为正
            if (e.col === unit.col && rowDist > 0 && rowDist <= aiRangeOf(e)) return true;  // 可能被攻击到
        }
        return false;
    }

    // ========== v18.82：保护位与后排留守 ==========
    // 脆弱友方：低血输出/辅助。守卫（同行）与盾兵（同列）优先保护这些单位。
    function aiIsFragileProtectTarget(unit) {
        if (!unit || unit.life <= 0 || unit.isMirror) return false;
        if (["费机", "武器商", "国王", "参谋", "牧师", "中医", "爱妃", "调酒师", "鼓手", "净化师"].includes(unit.cardName)) return true;
        if (unit.life <= 2) return true;
        return unit.life <= 3 && ((unit.dmgValue || 0) >= 2 || aiRangeOf(unit) >= 2);
    }

    // 守卫保同行、盾兵保同列：保护线内或身后还有脆弱友方时，不主动前压。
    function aiGuardShouldHold(unit, side) {
        if (!unit || !["守卫", "盾兵"].includes(unit.cardName)) return false;
        const forward = getForwardDelta(side);
        const fragile = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && !u.isMirror && aiIsFragileProtectTarget(u));
        if (fragile.length === 0) return false;
        if (fragile.some(f => (f.row - unit.row) * forward < 0)) return true;  // 身后有脆皮：不脱离后排
        return unit.cardName === "守卫" ? fragile.some(f => f.row === unit.row) : fragile.some(f => f.col === unit.col);
    }

    // 远程单位当前位能否出手（近似：同列射程内/可攻城）；能出手就不前压。
    function aiCanAttackSomethingNow(unit) {
        if (!unit || !hasAttackAbility(unit)) return false;
        if (!["掠影", "双剑", "双鱼座"].includes(unit.cardName) && canAttackBase(unit)) return true;
        const forward = getForwardDelta(unit.side);
        const enemySide = 1 - unit.side;
        // 燕隼（v18.97）：曼哈顿≤2内任一敌方（无视同列/就近），当前位能出手就不必单独移动
        if (unit.cardName === "燕隼") {
            return gameState.units.some(e => e.side === enemySide && e.life > 0 && !e.isMirror && !e.pendingRevive && !isPisces(e)
                && !(typeof isFlatterBlocked === 'function' && isFlatterBlocked(unit, e))
                && Math.abs(e.row - unit.row) + Math.abs(e.col - unit.col) <= 2);
        }
        for (const e of gameState.units) {
            if (e.side !== enemySide || e.life <= 0 || e.isMirror || e.pendingRevive) continue;
            if (typeof isPisces === 'function' && isPisces(e)) continue;
            if (e.col !== unit.col) continue;
            if (typeof isFlatterBlocked === 'function' && isFlatterBlocked(unit, e)) continue;
            const dist = (e.row - unit.row) * forward;
            if (dist < 0) continue;
            if (dist === 0) return true;
            if (dist > aiRangeOf(unit)) continue;
            let blocked = false;
            for (let r = unit.row + forward; r !== e.row; r += forward) {
                if (gameState.units.some(u => u.col === unit.col && u.row === r && u.side === enemySide && u.life > 0 && !u.isMirror && !u.pendingRevive
                    && !(typeof isPisces === 'function' && isPisces(u)))) { blocked = true; break; }
            }
            if (!blocked) return true;
        }
        return false;
    }

    // 远程：已出过手，或当前位就能打，就留在原地，不再「打完再前压」。
    function aiBacklineShouldHold(unit, side) {
        if (!unit || aiRangeOf(unit) < 2) return false;
        if (unit.attacksLeftThisTurn <= 0) return true;
        return aiCanAttackSomethingNow(unit);
    }

    // ========== 费用规划 ==========
    // 困难模式：如果手牌有combo组件，预留费用
    function aiPlanMana(side) {
        const cfg = aiCfg();
        if (!cfg.manaPlan) return;

        const hand = gameState.players[side].hand;
        aiReservedMana = 0;

        // 如果手牌有高费卡(>=3)且没有费机，预留1费
        const hasHighCost = hand.some(c => c.cost >= 3 && !c.disabled && c.name !== "护盾");
        const hasFeiji = hand.some(c => c.name === "费机" && !c.disabled);
        if (hasHighCost && !hasFeiji) {
            aiReservedMana = 1;
        }

        // 如果手牌有combo对（武器商+三刀），预留足够费用（与实际出牌匹配：combo 完整需 5 费 = 武器商2 + 三刀/双刀3）
        const hasWeaponSmith = hand.some(c => c.name === "武器商" && !c.disabled);
        const hasTripleOrDual = hand.some(c => (c.name === "三刀" || c.name === "双刀") && !c.disabled);
        if (hasWeaponSmith && hasTripleOrDual) {
            const comboCost = 2 + 3; // 武器商2 + 三刀3 (worst case)
            if (gameState.players[side].mana >= comboCost) {
                aiReservedMana = comboCost; // 预留完整 combo 费用，保证能一次下出组合
            }
        }
    }

    // ========== 预牌堆选择（升级版）==========
    // 根据当前局势选牌，而非固定公式
    function aiSelectPrepoolCard(prepool) {
        if (!prepool || prepool.length === 0) return 0;
        const side = aiSide;
        const cfg = aiCfg();

        // 简单难度：随机选
        if (aiDifficulty === 'easy') {
            return Math.floor(Math.random() * prepool.length);
        }

        // 大师难度：使用手牌协同 + 牌堆知识规划
        if (aiIsMaster()) {
            return aiMasterSelectPrepool(side, prepool);
        }

        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
        const friends = gameState.units.filter(u => u.side === side && u.life > 0);
        const myHp = gameState.players[side].hp;
        const enemyHp = gameState.players[1 - side].hp;

        let bestIdx = 0, bestScore = -Infinity;
        for (let i = 0; i < prepool.length; i++) {
            const c = prepool[i];
            let s = c.dmgValue * 3 + c.life - c.cost * 2;

            // 基础偏好
            if (c.name === "军营") s += 25;
            if (c.name === "费机") s += 20;
            if (c.name === "护盾") s += 12;
            if (c.name === "净化师") s += 15;
            if (c.name === "牧师") s += 12;  // 回合开始九宫格治疗
            if (c.name === "刀魔") s += 14;  // 10血重合前排 + 瞬移眩晕
            if (c.name === "机车党") s += 10;  // 碰撞+蓄力高速接近
            if (c.name === "魔矢人") s += 12;  // 远程标记+增减伤
            if (c.range >= 2) s += 5;

            // ── 局势感知（normal/hard）──
            if (cfg.focusFire) {
                // 血量危险时优先防守卡
                if (myHp <= 5) {
                    if (c.name === "守卫") s += 20;
                    if (c.name === "盾兵") s += 18;
                    if (c.name === "护盾") s += 15;
                    if (c.name === "旗手") s += 12;
                }
                // 敌人多时优先AOE/远程
                if (enemies.length >= 4) {
                    if (c.name === "银运") s += 15;  // AOE
                    if (c.name === "骷髅") s += 12;  // 铺场
                    if (c.range >= 2) s += 8;
                }
                // 敌人少且优势时优先进攻
                if (enemies.length <= 2 && enemyHp <= 5) {
                    if (c.dmgValue >= 3) s += 15;
                    if (c.name === "骑士") s += 20;  // 斩杀
                    if (c.name === "重斧兵") s += 18;
                }
                // 有combo组件时优先配套
                const hand = gameState.players[side].hand;
                if (hand.some(h => h.name === "武器商") && (c.name === "三刀" || c.name === "双刀")) s += 25;
                if (hand.some(h => h.name === "三刀" || h.name === "双刀") && c.name === "武器商") s += 25;
                if (hand.some(h => h.name === "调酒师") && c.dmgValue >= 2) s += 15;
                if (hand.some(h => h.name === "费机") && c.cost >= 3) s += 15;
            }

            if (s > bestScore) { bestScore = s; bestIdx = i; }
        }
        return bestIdx;
    }

    // ========== 弃牌选择（升级版）==========
    // 保留combo组件，丢价值最低的非关键牌
    function aiSelectDiscard(side, newCard) {
        const hand = gameState.players[side].hand;
        const cfg = aiCfg();

        // combo关键牌不丢
        const keyCards = ["护盾", "武器商", "费机", "军营", "魔矢人", "炽炎射手", "琴魔", "法师", "剑客", "风女"];
        if (cfg.manaPlan) {
            // 困难模式更精明地保留combo对
            const hasWeaponSmith = hand.some(c => c.name === "武器商");
            const hasTripleOrDual = hand.some(c => c.name === "三刀" || c.name === "双刀");
            if (hasWeaponSmith) keyCards.push("三刀", "双刀");
            if (hasTripleOrDual) keyCards.push("武器商");
            const hasBartender = hand.some(c => c.name === "调酒师");
            if (hasBartender && newCard && newCard.dmgValue >= 2) keyCards.push("调酒师");
        }

        let worstIdx = -1, worstScore = Infinity;
        for (let i = 0; i < hand.length; i++) {
            const c = hand[i];
            // 关键牌不丢（除非费用不够）
            if (keyCards.includes(c.name) && gameState.players[side].mana >= c.cost) continue;
            let s = c.dmgValue * 3 + c.life - c.cost * 2;
            if (c.name === "军营") s += 25;
            if (c.name === "费机") s += 20;
            if (c.name === "武器商") s += 20;
            if (c.name === "魔矢人") s += 12;
            if (c.name === "炽炎射手") s += 12;  // 远程蓄力+攻速加成
            if (c.name === "琴魔") s += 14;  // 横行AOE蓄力
            if (c.name === "法师") s += 10;  // 弱化攻击
            if (c.name === "剑客") s += 12;  // AOE攻击+击杀成长
            if (c.name === "风女") s += 14;  // 远程+能量系统+自由移动
            if (c.name === "燕隼") s += 12;  // 位移横扫+击杀续攻加盾
            if (c.name === "三刀" || c.name === "双刀") s += 15;
            if (s < worstScore) { worstScore = s; worstIdx = i; }
        }
        if (worstIdx === -1) worstIdx = 0;
        return worstIdx;
    }

    // ========== 极速回合：选2张预牌 ==========
    function aiSelectPrepoolCard2(prepool) {
        if (!prepool || prepool.length < 2) return [0, Math.min(1, prepool.length - 1)];
        const side = aiSide;
        // 复用现有评分逻辑，选评分最高的2张
        const scores = prepool.map((c, i) => {
            let s = c.dmgValue * 3 + c.life - c.cost * 2;
            if (c.name === "军营") s += 25;
            if (c.name === "费机") s += 20;
            if (c.name === "护盾") s += 12;
            if (c.name === "净化师") s += 15;
            if (c.name === "机车党") s += 10;
            if (c.name === "魔矢人") s += 12;  // 远程标记+增减伤
            if (c.name === "炽炎射手") s += 12;  // 远程蓄力+攻速加成
            if (c.name === "琴魔") s += 14;  // 横行AOE蓄力
            if (c.name === "法师") s += 10;  // 弱化攻击
            if (c.range >= 2) s += 5;
            if (aiIsMaster()) {
                // 大师难度额外考量
                const hand = gameState.players[side].hand;
                if (hand.some(h => h.name === "武器商") && (c.name === "三刀" || c.name === "双刀")) s += 25;
                if (hand.some(h => h.name === "三刀" || h.name === "双刀") && c.name === "武器商") s += 25;
            }
            return { idx: i, score: s };
        });
        scores.sort((a, b) => b.score - a.score);
        // 简单难度：随机选2张（更符合简单 AI 的行为模式）
        // v16.30：原实现只在 [0,1,2] 里 sort(random) 乱序——既非均匀分布，也永远选不到第4张预牌（无限模式）；
        //          改为对全部索引做 Fisher-Yates 洗牌后取前 2 个。
        if (aiDifficulty === 'easy') {
            const idxs = Array.from({ length: prepool.length }, (_, i) => i);
            for (let i = idxs.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
            }
            return [idxs[0], idxs[1]];
        }
        return [scores[0].idx, scores[1].idx];
    }

    // ========== 极速回合：弃2张牌 ==========
    function aiSelectDiscard2(side, newCards) {
        const hand = gameState.players[side].hand;
        const allCards = [...hand, ...newCards];
        const keyCards = ["护盾", "武器商", "费机", "军营", "魔矢人", "炽炎射手", "琴魔", "法师", "剑客", "风女"];
        const cfg = aiCfg();
        if (cfg.manaPlan) {
            const hasWeaponSmith = hand.some(c => c.name === "武器商");
            const hasTripleOrDual = hand.some(c => c.name === "三刀" || c.name === "双刀");
            if (hasWeaponSmith) keyCards.push("三刀", "双刀");
            if (hasTripleOrDual) keyCards.push("武器商");
        }
        // 评分所有牌（含新牌），选最低分的2张弃掉
        const scored = allCards.map((c, idx) => {
            if (keyCards.includes(c.name) && gameState.players[side].mana >= c.cost) return { idx, score: Infinity };
            let s = c.dmgValue * 3 + c.life - c.cost * 2;
            if (c.name === "军营") s += 25;
            if (c.name === "费机") s += 20;
            if (c.name === "武器商") s += 20;
            if (c.name === "魔矢人") s += 12;
            if (c.name === "炽炎射手") s += 12;  // 远程蓄力+攻速加成
            if (c.name === "琴魔") s += 14;  // 横行AOE蓄力
            if (c.name === "法师") s += 10;  // 弱化攻击
            if (c.name === "剑客") s += 12;  // AOE攻击+击杀成长
            if (c.name === "风女") s += 14;  // 远程+能量系统+自由移动
            if (c.name === "燕隼") s += 12;  // 位移横扫+击杀续攻加盾
            if (c.name === "三刀" || c.name === "双刀") s += 15;
            return { idx, score: s };
        });
        scored.sort((a, b) => a.score - b.score);
        return [scored[0].idx, scored[1].idx];
    }

    // ========== 卡牌放置优先级（升级版）==========
    function aiCardPlacePriority(card) {
        const cfg = aiCfg();
        let p = 0;
        p -= card.cost * 2;
        p += card.dmgValue * 3;
        p += card.life;
        if (card.name === "军营") p += 35;
        if (card.name === "费机") p += 28;
        if (card.name === "净化师") p += 18;
        if (card.name === "牧师") p += 14;  // 回合开始九宫格治疗（需靠友方站场）
        if (card.name === "刀魔") p += 14;  // 10血重合前排 + 瞬移眩晕
        if (card.name === "显眼包") p += 16;
        if (card.name === "盾兵") p += 14;
        if (card.name === "守卫") p += 10;
        if (card.name === "武器商") p += 22;  // combo核心提升
        if (card.name === "三刀" || card.name === "双刀") p += 18;
        if (card.name === "影舞姬") p += 16;
        if (card.name === "同化师") p += 15;
        if (card.name === "绫罗") p += 15;
        if (card.name === "反击兵") p += 14;
        if (card.name === "火神") p += 16;
        if (card.name === "爱妃") p += 20;  // 1费光环：前方两格友方增伤（v18.90 移除自身法伤减免）
        if (card.name === "赫菲斯托斯") p += 15;
        if (card.name === "机车党") p += 12;  // 碰撞+蓄力高速接近
        if (card.name === "游击兵") p += 14;  // 位移突袭+击杀刷新技能
        if (card.name === "炸弹兵") p += 12;  // 自爆清场（可贴脸炸）
        if (card.name === "不死鸟") p += 14;  // 小回合开始回血（残血加速恢复）
        if (card.name === "雷兵") p += 13;  // 埋雷控场
        if (card.name === "赫尔墨斯") p += 14;  // 标记换位+击杀刷新
        if (card.name === "皇后") p += 13;  // 重叠上限+1（铺场辅助）
        if (card.name === "摩羯座") p += 13;  // 移入友方格不耗移动
        if (card.name === "天秤座") p += 13;  // 动态攻击范围
        if (card.name === "水瓶座") p += 14;  // 横行攻击+技能封锁
        if (card.name === "巨蟹座") p += 14;  // 减伤记忆（坦克）
        if (card.name === "白羊座") p += 12;  // 护盾踩踏
        if (card.name === "狮子座") p += 13;  // 吸移动+自由移动
        if (card.name === "双鱼座") p += 12;  // 无法命中（铺场辅助）
        if (card.name === "射手座") p += 13;  // 远程3格+连射蓄势（攻击次数滚雪球）
        if (card.name === "炮手") p += 14;  // 远程3格+炮击蓄势（连续攻击伤害滚雪球）
        if (card.name === "蔷薇") p += 12;  // 6血肉盾+盟誓（减伤/物伤+1/普攻回血，长冷却）
        if (card.name === "斯巴达") p += 13;  // 范围2+自由移动+普攻减冷却+盾击（自身护盾/范围眩晕）
        if (card.name === "时之纱") p += 12;  // 免疫定身+清零友方主动技能冷却（长冷却换节奏）
        if (card.name === "天蝎座") p += 14;  // 蝎毒标记（每回合真伤，持续永久）
        if (card.name === "魔矢人") p += 14;  // 远程标记+增减伤
        if (card.name === "炽炎射手") p += 14;  // 远程蓄力+攻速加成
        if (card.name === "琴魔") p += 16;  // 横行AOE蓄力
        if (card.name === "法师") p += 12;  // 弱化攻击
        if (card.name === "剑客") p += 14;  // AOE攻击+击杀成长
        if (card.name === "风女") p += 16;  // 远程3格+能量系统+自由移动
        if (card.name === "燕隼") p += 15;  // 曼哈顿≤2位移横扫+击杀续攻加盾+自由移动/重合
        if (card.range >= 2) p += 8;
        if (cfg.priority?.includes(card.id)) p += 24;
        if (card.name === "护盾" || card.name === "无中生有" || card.name === "鼠疫") p = -1000;

        // 简单难度随机不放置
        if (aiDifficulty === 'easy' && Math.random() < cfg.skipActionRate) p = -1000;
        return p;
    }

    // ========== 最佳放置位置（升级版）==========
    // 增加防AOE堆叠、远程安全位、肉盾前挡策略
    function aiFindBestPlacement(side, card) {
        const castleRow = getOwnCastleRow(side);
        const forward = getForwardDelta(side);
        const belowCastleRow = castleRow + forward;
        let validCells = [];
        if (card.name === "军营" || card.name === "天龙座") {
            for (let c = 0; c < 3; c++) { validCells.push({row: castleRow, col: c}); validCells.push({row: belowCastleRow, col: c}); }
        } else if (card.name === "稻草人") {
            for (let c = 0; c < 3; c++) { validCells.push({row: castleRow, col: c}); validCells.push({row: belowCastleRow, col: c}); validCells.push({row: 2, col: c}); }
        } else {
            for (let c = 0; c < 3; c++) validCells.push({row: castleRow, col: c});
            const barracks = gameState.units.filter(u => u.side === side && u.cardName === "军营" && u.life > 0);
            for (let b of barracks) {
                for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                    const r = b.row + dr, c = b.col + dc;
                    if (r >= 0 && r <= 4 && c >= 0 && c <= 2 && !validCells.some(v => v.row === r && v.col === c))
                        validCells.push({row: r, col: c});
                }
            }
        }
        let bestPos = null, bestScore = -Infinity;
        const enemyCastleRow = side === 0 ? 0 : 4;
        const cfg = aiCfg();

        for (let cell of validCells) {
            const { row, col } = cell;
            // v16.44：敌方双鱼座可与我方重合，不算占格阻挡；其余敌方仍阻挡
            const hasEnemy = hasBlockingEnemyAt(row, col, side, null);
            const canPlaceOnEnemy = canCardOverlapEnemy(card.name);
            if (hasEnemy && !canPlaceOnEnemy) continue;
            if (card.name !== "镜中人" && !canAddUnit(row, col, side)) continue;
            if (row === enemyCastleRow && !canPlaceOnEnemy) continue;

            let score = 0;
            // 靠前加分
            const fwd = side === 0 ? (4 - row) : row;
            score += fwd * 10;
            // v18.90：爱妃不再减免法伤；同列敌人正常计入，另按实际法伤期望追加价值。
            const isMagicCard = card.dmgType === '🔮';
            const enemyInCol = gameState.units.filter(u => u.side !== side && u.col === col && u.life > 0).length;
            score += enemyInCol * 5;
            if (isMagicCard) {
                const pseudo = { ...card, side, row, col, attacksLeftThisTurn: 1 };
                const magicFwd = getForwardDelta(side);
                let magicValue = 0;
                for (const e of gameState.units) {
                    if (!e || e.side === side || e.life <= 0 || e.isMirror) continue;
                    if (e.col !== col) continue;
                    const dist = (e.row - row) * magicFwd;
                    if (dist < 0 || dist > (card.range || 1)) continue;
                    const dmg = aiEstimateDamage(pseudo, e);
                    if (dmg > 0) magicValue += Math.min(dmg, e.life) + (dmg >= e.life ? 12 : 0);
                }
                score += magicValue;
            }
            // 同列友方多减分（分散站位）
            const myUnitsInCol = gameState.units.filter(u => u.side === side && u.col === col && u.life > 0).length;
            score -= myUnitsInCol * 3;
            // 同格单位多减分（防AOE）
            const unitsHere = getUnitsAt(row, col).length;
            score -= unitsHere * 2;

            // ── 位置策略升级（normal/hard）──
            if (cfg.defense) {
                // 远程单位（range>=2）放后方
                if (card.range >= 2) {
                    const backRow = side === 0 ? 4 : 0;
                    if (row === backRow) score += 15;
                    else if (Math.abs(row - backRow) <= 1) score += 8;
                    else score -= 5;
                }
                // 肉盾单位（life>=4, dmgValue低）放前方；守卫/盾兵是保护位，不套用
                if (card.life >= 4 && card.dmgValue <= 1 && !["守卫", "盾兵"].includes(card.name)) {
                    const frontRow = side === 0 ? 3 : 1;
                    if (row === frontRow) score += 12;
                    else if (Math.abs(row - frontRow) <= 1) score += 5;
                }
                // 费机/武器商等辅助放城池行
                if (["费机", "武器商", "国王", "参谋"].includes(card.name)) {
                    if (row === castleRow) score += 20;
                }
            }

            // ── 爱妃：站后排，优先放在有输出的同列，避免和敌人同列 ──
            if (card.name === "爱妃") {
                if (row === castleRow) score += 16;
                const attackersInCol = gameState.units.filter(u => u.side === side && u.life > 0
                    && u.col === col && u.dmgValue > 0 && (u.range || 0) > 0).length;
                const enemiesInCol = gameState.units.filter(u => u.side !== side && u.life > 0
                    && u.col === col).length;
                score += attackersInCol * 10 - enemiesInCol * 8;
            }

            // ── v18.82：守卫/盾兵是保护位，优先与脆弱友方同行/同列，否则靠后 ──
            if (["守卫", "盾兵"].includes(card.name)) {
                const fragile = gameState.units.filter(u => u.side === side && u.life > 0 && !u.isMirror && aiIsFragileProtectTarget(u));
                if (card.name === "守卫") {
                    if (fragile.some(f => f.row === row)) score += 25;
                } else if (fragile.some(f => f.col === col)) {
                    score += 25;
                }
                if (row === castleRow) score += 12;
            }

            // ── 大师布局（v7.1）：功能性/远程后排、肉盾/近战前排、防御单位保护脆皮 ──
            if ((aiIsMaster() || (typeof window !== 'undefined' && window.__aiMasterPlacement === true)) && window.__aiMasterHardPlacement !== true) {
                const role = aiMasterDynamicRole({ cardName: card.name, id: null }, side);
                const backRow = castleRow;
                const frontRow = side === 0 ? 1 : 3;
                if (role === 'back') {
                    if (row === backRow) score += 30;
                    else if (Math.abs(row - backRow) <= 1) score += 18;
                    else score -= 12;
                } else if (role === 'front') {
                    if (row === frontRow) score += 18;
                    else if (Math.abs(row - frontRow) <= 1) score += 8;
                    else score -= 6;
                }
                if (["守卫","盾兵","显眼包","旗手"].includes(card.name)) {
                    const fragile = gameState.units.filter(u => u.side === side && u.life > 0 &&
                        (["费机","武器商","国王","参谋","弩手","法师","风女","琴魔"].includes(u.cardName) || (u.dmgValue >= 2 && u.life <= 3)));
                    for (const f of fragile) {
                        const dist = Math.abs(f.row - row) + Math.abs(f.col - col);
                        if (dist === 0) score += 30;
                        else if (dist === 1) score += 15;
                    }
                }
            }

            // ── 大师预判：评估此位置下回合受敌方反击伤害，脆弱关键单位避开火力 ──
            if (aiIsMaster() && (card.life <= 4 || ["费机", "武器商", "国王", "参谋", "调酒师"].includes(card.name))) {
                const incoming = aiMasterEnhancedPredictDamage({ ...card, side }, row, col);
                if (incoming >= 999) score -= 80;      // 骑士秒杀区绝对避让
                else if (incoming >= card.life) score -= 40;      // 会被集火击杀的位置
                else if (incoming > 0) score -= incoming * 5; // 受火力按伤害减分
            }

            // ── 武器商combo：优先放在已有三刀/双刀同格 ──
            if (card.name === "武器商") {
                const allies = getUnitsAt(row, col).filter(u => u.side === side);
                if (allies.some(u => u.cardName === "三刀" || u.cardName === "双刀")) score += 40;
                if (allies.some(u => u.dmgValue >= 2 && u.attacksLeftThisTurn > 0)) score += 15;
            }
            // 三刀/双刀combo：优先放在已有武器商同格
            if (card.name === "三刀" || card.name === "双刀") {
                const allies = getUnitsAt(row, col).filter(u => u.side === side);
                if (allies.some(u => u.cardName === "武器商")) score += 40;
            }

            // ── 斯巴达放置：按「盾击 + 本回合普攻 + 移动顺序」的最优计划评分 ──
            // 盾击是「所在格 + 正前方一格」AOE：同一格叠着的多个敌人会一起被晕；
            // 用 bestSpartanTurnPlan 同时比较原地/先移动/先盾击/先普攻的不同顺序。
            if (card.name === '斯巴达') {
                if (typeof bestSpartanTurnPlan === 'function') {
                    const pseudo = {
                        ...card, side, row, col, id: -1,
                        stun: 0, silenced: 0, eagleEyeTurns: 0,
                        attacksLeftThisTurn: 1, movesLeftThisTurn: 1, moved: false,
                        skillCooldown: 0, skillUsedThisTurn: false, _aiSkillTried: false
                    };
                    const plan = bestSpartanTurnPlan(pseudo);
                    if (plan) score += plan.score;
                } else if (typeof spartanCellScore === 'function') {
                    const pseudo = { ...card, side, row, col, attacksLeftThisTurn: 1, movesLeftThisTurn: 1 };
                    score += spartanCellScore(pseudo, row, col);
                }
            }

            if (score > bestScore) { bestScore = score; bestPos = { row, col }; }
        }
        return bestPos;
    }

    // AI 估算伤害（简化版）
    function aiEstimateDamage(attacker, target) {
        let dmg = attacker.dmgValue;
        // 弱化：本回合即时伤害无效（蓄力触发单位仍可攻击触发蓄力，但即时伤害为0）
        if ((attacker.weakenedTurns || 0) > 0) return 0;
        // v19.27：公主/芭蕾舞者不吃任何伤害加成，判定统一走 noDamageBonusUnit（旧函数名 blocksEquipmentDamageBonus 为兼容别名）
        const blocksEquipBonus = (typeof noDamageBonusUnit === 'function')
            ? noDamageBonusUnit(attacker)
            : (attacker.cardName === "芭蕾舞者" || attacker.cardName === "公主");
        if (!isTrueDamageAttacker(attacker) && !blocksEquipBonus) {  // 真伤不吃攻击侧加成；公主/芭蕾舞者不享受任何伤害加成
            if (attacker.tempAttackBonus > 0) dmg += attacker.tempAttackBonus;
            if (attacker.nextAttackBonus > 0) dmg += attacker.nextAttackBonus;
            // 炮手·炮击蓄势：与实战一致的固定伤害加成（+1/层，上限+4）
            if (attacker.cardName === "炮手") dmg += Math.min(4, attacker.gunnerBonus || 0);
            // v16.73：掠影按「造成伤害的位置」（目标格）判定爱妃光环，与实战一致；其它单位仍按自身站位
            // v18.97：燕隼同样位移至目标格结算伤害，爱妃光环按目标格判定
            const auraPos = (attacker.cardName === "掠影" || attacker.cardName === "燕隼") ? { row: target.row, col: target.col } : null;
            const { bonus } = applyAifeiAura(attacker, true, attacker.dmgType, auraPos);
            if (bonus > 0) dmg += bonus;
        }
        if (target.shaLinBindTurn > 0) dmg += 1;
        if (target.cardName === "麻木者") dmg = 1;
        // ── 无敌/绝对免疫：本次攻击无法造成有效生命损失 ──
        if ((target.invincibleTurns || 0) > 0) return 0;   // 无敌最低1血，斩杀线判定无效
        if ((target.absoluteImmunityTurns || 0) > 0) return 0;
        // ── 旗手庇护：免疫物伤 ──
        if ((target.flagBearerProtectTurn || 0) > 0 && attacker.dmgType === '⚔️') return 0;
        // ── 装备系统：来源单位装备效果 ──
        const atkEqId = attacker.equipmentId;
        // 星痕之杖：法术伤害×1.5
        if (!blocksEquipBonus && atkEqId === 'starWand' && attacker.dmgType === '🔮') {
            dmg = Math.ceil(dmg * 1.5);
        }
        // 妖刀：对生命<=50%的敌方物伤×2
        if (!blocksEquipBonus && atkEqId === 'demonBlade' && attacker.dmgType === '⚔️') {
            const targetMaxLife = target.maxLife || target.life;
            if (target.life <= targetMaxLife * 0.5) {
                dmg *= 2;
            }
        }
        // 凝血之刃：物伤+1
        if (!blocksEquipBonus && atkEqId === 'coagulationBlade' && attacker.dmgType === '⚔️') dmg += 1;
        // ── 装备系统：目标碎镜减伤30% ──
        if (target.pureSkyDamageReduction) {
            dmg = Math.floor(dmg * 0.7);
        }
        // ── 装备系统：虚无之衣（生命上限>4时受伤-1） ──
        if (target.equipmentId === 'voidCloak' && (target.maxLife || 0) > 4) dmg = Math.max(0, dmg - 1);
        // 戟兵普通攻击为真伤（isUnblockable），无视护盾
        if (attacker.cardName !== "戟兵" && target.shieldValue > 0) {
            // 枷锁猎手：破盾触发绝对免疫且多余伤害被忽略，仅能清盾
            if (target.cardName === "枷锁猎手") dmg = 0;
            else dmg = Math.max(0, dmg - target.shieldValue);
        }
        // 反击兵蓄势护盾
        if (attacker.cardName !== "戟兵" && (target.braceShield || 0) > 0) {
            dmg = Math.max(0, dmg - target.braceShield);
        }
        // ── 装备系统：暗影纱法术护盾 ──
        if (attacker.dmgType === '🔮' && (target.magicShieldValue || 0) > 0) {
            dmg = Math.max(0, dmg - target.magicShieldValue);
        }
        // ── 目标为爱妃时：v18.90 起不再有法伤减免；按普通目标估算 ──
        return dmg;
    }

    // ========== 大师难度：敌方反击预判系统 ==========
    // 预测某单位若位于 (row,col)，敌方下一回合能打到它的单位造成的总伤害
    // 注意：不能读敌方 attacksLeftThisTurn/moved（描述的是敌方上一回合的残留状态）；
    // 按敌方「下一回合」起始状态建模：attacksLeft = 1+extraAttacks，moved=false
    function aiMasterPredictIncomingDamage(unit, row, col) {
        let total = 0;
        const enemies = gameState.units.filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror && (u.stun || 0) <= 0 && (u.shaLinBindTurn || 0) <= 0);
        for (let e of enemies) {
            const dist = Math.abs(e.row - row) + Math.abs(e.col - col);
            const eAtk = 1 + (e.extraAttacks || 0) + (e.riluoPlaced ? 1 : 0);  // 下回合攻击次数
            if (dist <= aiRangeOf(e)) {
                total += aiEstimateDamage(e, unit) * eAtk;  // 下回合可直接攻击到
            } else if (dist <= aiRangeOf(e) + 1 && e.speed >= 1) {
                total += aiEstimateDamage(e, unit);  // 移动1格后可攻击到（按1次保守估计）
            }
        }
        return total;
    }

    // v17.92 Batch 3：1-ply 攻击候选评估。
    // 评估「攻击该目标后」的即时收益：击杀/伤害 - 下回合被集火风险；本体作为独立候选。
    function aiMasterPlus3Incoming(unit, target, kill) {
        let total = 0;
        for (const e of gameState.units) {
            if (!e || e.side === unit.side || e.life <= 0 || e.isMirror || (e.stun || 0) > 0 || (e.shaLinBindTurn || 0) > 0) continue;
            if (kill && target && e.id === target.id) continue;
            const dist = Math.abs(e.row - unit.row) + Math.abs(e.col - unit.col);
            const eAtk = 1 + (e.extraAttacks || 0) + (e.riluoPlaced ? 1 : 0);
            if (dist <= aiRangeOf(e)) total += aiEstimateDamage(e, unit) * eAtk;
            else if (dist <= aiRangeOf(e) + 1 && (e.speed || 1) >= 1) total += aiEstimateDamage(e, unit);
        }
        return total;
    }
    function aiMasterPlus3SelectAttack(unit, side, enemies) {
        let best = null;
        for (const e of enemies) {
            if (aiMasterAssignedKills.has(e.id)) continue;  // 本回合已有足够伤害击杀
            const dealt = aiEstimateDamage(unit, e);
            const kill = dealt >= e.life;
            let v = dealt * 4;
            if (kill) v += 35 + (e.bountyLevel || 0) * 12 + aiEvaluateThreat(e, side) * 0.25;
            const incoming = aiMasterPlus3Incoming(unit, e, kill);
            v -= incoming * (kill ? 0.4 : 0.8);
            if (!kill && incoming >= unit.life) v -= 60;
            if (!best || v > best.value) best = { value: v, target: e, base: false };
        }
        return best;
    }

    // 大师：攻击某目标后，敌方对我方单位的反击伤害（用于评估交换是否划算）
    function aiMasterTradeEvaluation(unit, target) {
        // 击杀目标则无反击；否则预测目标单位下回合反击
        if (aiEstimateDamage(unit, target) >= target.life) return { kill: true, incoming: 0, net: Infinity };
        let incoming = 0;
        const dist = Math.abs(target.row - unit.row) + Math.abs(target.col - unit.col);
        const targetAtk = 1 + (target.extraAttacks || 0) + (target.riluoPlaced ? 1 : 0);
        if (dist <= aiRangeOf(target)) {
            incoming += aiEstimateDamage(target, unit) * targetAtk;
        } else if (dist <= aiRangeOf(target) + 1 && target.speed >= 1) {
            incoming += aiEstimateDamage(target, unit);
        }
        const dealt = aiEstimateDamage(unit, target);
        return { kill: false, incoming, dealt, net: dealt - incoming };
    }

    // ========== 大师难度：顶级策略引擎 ==========
    // 赋予大师 AI：节奏感知、全局行动优化、费用组合规划、手牌协同、
    // 增强预判、情境化装备、角色特定策略

    // ── 大师策略状态（每回合重置）──
    let aiMasterPhase = 'midgame';
    let aiMasterTempoState = 'even';
    let aiMasterMode = 'tempo';
    let aiMasterEnemyData = null;
    let aiMasterCardSequence = [];
    let aiMasterReservedMana = 0;
    // v17.91 Batch 2：master-only 的正向增量（终局攻城计划 + 防 overkill）
    let aiMasterPlusFinish = false;
    const aiMasterAssignedKills = new Set();
    function aiMasterPlusBeginTurn(side) {
        aiMasterPlusFinish = false;
        aiMasterAssignedKills.clear();
        if (!aiMasterPlusEnabled()) return;
        const enemyHp = gameState.players[1 - side].hp;
        if (enemyHp <= 0) return;
        let total = 0;
        for (const u of gameState.units) {
            if (!u || u.side !== side || u.life <= 0 || u.stun > 0 || u.isCharging || u.superCharging || u.isSweepCharging || u.motCharging) continue;
            if ((u.attacksLeftThisTurn || 0) <= 0) continue;
            if (!canAttackBase(u) || u.cardName === "掠影") continue;
            if ((u.weakenedTurns || 0) > 0) continue;
            if (["斧兵", "弩手", "重斧兵"].includes(u.cardName)) continue; // 本体=蓄力，不是即时伤害
            total += getEffectiveAttackDmg(u) * Math.max(1, u.attacksLeftThisTurn || 1);
        }
        if (total >= enemyHp) aiMasterPlusFinish = true;
    }
    function aiMasterPlusNoteKill(target) {
        if (target && (aiMasterPlusEnabled() || aiMasterPlus3Enabled())) aiMasterAssignedKills.add(target.id);
    }
    // v17.93：回合级攻击分配（unitId -> {base:true} / {targetId}）
    const aiMasterPlanTargets = new Map();
    function aiMasterPlannerCanHit(u, e) {
        if (!u || !e || e.side === u.side || e.life <= 0 || e.isMirror) return false;
        const forward = getForwardDelta(u.side);
        const dist = (e.row - u.row) * forward;
        return e.col === u.col && dist >= 0 && dist <= aiRangeOf(u);
    }
    // v17.94：基地压力估算（当前可攻城伤害 + 4 回合内可到位伤害）
    let aiMasterPlanMode = 'trade';
    function aiMasterBasePressure(side) {
        const enemySide = 1 - side;
        const forward = getForwardDelta(side);
        const enemyGate = side === 0 ? 1 : 3;
        let now = 0, soon = 0;
        for (const u of gameState.units) {
            if (!u || u.side !== side || u.life <= 0 || u.stun > 0 || u.isCharging || u.superCharging || u.isSweepCharging || u.motCharging) continue;
            if ((u.attacksLeftThisTurn || 0) <= 0 || !hasAttackAbility(u)) continue;
            if (["斧兵", "弩手", "重斧兵"].includes(u.cardName)) continue; // 蓄力不是即时本体伤害
            const dmg = getEffectiveAttackDmg(u) * Math.max(1, u.attacksLeftThisTurn || 1);
            if (canAttackBase(u)) { now += dmg; continue; }
            const dist = Math.max(0, (u.row - enemyGate) * forward);
            const travel = Math.ceil(dist / Math.max(1, u.speed || 1));
            if (travel <= 4) soon += dmg / (travel + 1);
        }
        return { now, soon, total: now + soon };
    }
    function aiMasterPlanSelect(side) {
        const my = aiMasterBasePressure(side);
        const enemy = aiMasterBasePressure(1 - side);
        const myHp = gameState.players[side].hp;
        const enemyHp = gameState.players[1 - side].hp;
        const myTtk = enemyHp / Math.max(0.1, my.now + my.soon * 0.6);
        const enemyTtk = myHp / Math.max(0.1, enemy.now + enemy.soon * 0.6);
        if (myTtk <= enemyTtk + 0.5 || (my.now >= enemyHp && myHp > 0)) return 'race';
        if (enemyTtk <= 1.5 && enemy.now >= myHp * 0.7) return 'defend';
        return 'trade';
    }

    function aiMasterPlannerBeginTurn(side) {
        aiMasterPlanTargets.clear();
        if (!aiMasterPlannerEnabled()) return;        const enemySide = 1 - side;
        const enemyHp = gameState.players[enemySide].hp;
        const myUnits = gameState.units.filter(u => u && u.side === side && u.life > 0 && (u.attacksLeftThisTurn || 0) > 0
            && !u.stun && !u.isCharging && !u.superCharging && !u.isSweepCharging && !u.motCharging
            && hasAttackAbility(u));
        if (myUnits.length === 0) return;
        const baseUnits = myUnits.filter(u => u.cardName !== "掠影" && (u.weakenedTurns || 0) <= 0
            && !["斧兵", "弩手", "重斧兵"].includes(u.cardName) && canAttackBase(u));
        let totalBase = 0;
        for (const u of baseUnits) totalBase += getEffectiveAttackDmg(u) * Math.max(1, u.attacksLeftThisTurn || 1);
        if (totalBase >= enemyHp && enemyHp > 0) {
            for (const u of baseUnits) aiMasterPlanTargets.set(u.id, { base: true });
            return;
        }
        const hp = new Map();
        for (const e of gameState.units) if (e && e.side === enemySide && e.life > 0 && !e.isMirror) hp.set(e.id, e.life);
        const pairs = [];
        for (const u of myUnits) {
            if (baseUnits.includes(u)) {
                const dmg = getEffectiveAttackDmg(u);
                // v17.93：master 规划优先本体压力（hard 正是靠本体伤害赢下这些局）
                pairs.push({ u, base: true, value: dmg * 30 + 50, dmg });
            }
            for (const e of gameState.units) {
                if (!aiMasterPlannerCanHit(u, e)) continue;
                const dmg = aiEstimateDamage(u, e);
                if (dmg <= 0) continue;
                const kill = dmg >= (hp.get(e.id) || e.life);
                let value = kill ? 100 + (e.bountyLevel || 0) * 12 + aiEvaluateThreat(e, side) * 0.3 : dmg * 4;
                value -= aiMasterPlus3Incoming(u, e, kill) * 0.35;
                pairs.push({ u, e, value, dmg });
            }
        }
        pairs.sort((a, b) => b.value - a.value);
        const planned = new Set();
        for (const p of pairs) {
            if (planned.has(p.u.id)) continue;
            if (p.base) {
                aiMasterPlanTargets.set(p.u.id, { base: true });
                planned.add(p.u.id);
                continue;
            }
            const remain = hp.get(p.e.id) || 0;
            if (remain <= 0) continue;
            aiMasterPlanTargets.set(p.u.id, { targetId: p.e.id });
            planned.add(p.u.id);
            hp.set(p.e.id, remain - p.dmg);
        }
    }

    // ── 游戏阶段检测：开局/中盘/终盘 ──
    function aiMasterDetectPhase(side) {
        const turnCount = Math.floor((gameState.matchStats.turnCount || 0) / 2);
        const myMana = gameState.players[side].mana;
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        const enemyUnits = gameState.units.filter(u => u.side !== side && u.life > 0);
        const totalUnits = myUnits.length + enemyUnits.length;
        const myHp = gameState.players[side].hp;
        const enemyHp = gameState.players[1 - side].hp;
        if (turnCount <= 2 || (totalUnits <= 3 && myMana <= 5)) return 'opening';
        if (myHp <= 4 || enemyHp <= 4 || myMana >= 12 || turnCount >= 7) return 'endgame';
        return 'midgame';
    }

    // ── 节奏评估：优势/均势/劣势 ──
    function aiMasterDetectTempo(side) {
        const myHp = gameState.players[side].hp;
        const enemyHp = gameState.players[1 - side].hp;
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        const enemyUnits = gameState.units.filter(u => u.side !== side && u.life > 0);
        const myBoardVal = myUnits.reduce((s, u) => s + u.dmgValue * 2 + u.life + (u.bountyLevel || 0) * 3, 0);
        const enemyBoardVal = enemyUnits.reduce((s, u) => s + u.dmgValue * 2 + u.life + (u.bountyLevel || 0) * 3, 0);
        let score = (myHp - enemyHp) * 2.5 + (myBoardVal - enemyBoardVal) + (myUnits.length - enemyUnits.length) * 3;
        if (score >= 8) return 'ahead';
        if (score <= -8) return 'behind';
        return 'even';
    }

    // ========== 大师 AI · 战略增强（v7.1）：风格识别 / 对方手牌 / 精准集火 / 前瞻推演 ==========
    let aiPlayerStyleStat = { turns: 0, attacks: 0, defenses: 0, economy: 0 };
    let aiPlayerStyle = 'balanced';   // aggro / defensive / economic / balanced
    let aiOppHand = null;              // 对方手牌分析
    let aiForesight = null;            // 前瞻推演结果
    let aiFocusTargetId2 = null;       // 大师集火目标

    // ── 对方手牌分析：威胁卡 / 反制卡 / 攻防构成 / 可出牌数（大师可读 gameState，直接利用） ──
    function aiMasterAnalyzeOppHand(side) {
        const hand = gameState.players[1 - side].hand || [];
        const mana = gameState.players[1 - side].mana || 0;
        const a = { threats: 0, control: 0, defense: 0, aggro: 0, economy: 0, playable: 0, totalCost: 0, hasKillCard: false };
        for (const c of hand) {
            if (!c) continue;
            a.totalCost += c.cost || 0;
            if ((c.cost || 0) <= mana && !c.disabled) a.playable++;
            const n = c.name;
            if (["骑士","斩月","纱琳","塞壬","赫菲斯托斯","显眼包","三刀","双刀","重斧兵","公主","血舞","爱妃","影舞姬"].includes(n)) { a.threats++; if (["骑士","斩月","纱琳"].includes(n)) a.hasKillCard = true; }
            if (["净化师","鹰眼","禁卫","巫师","弱化师"].includes(n)) a.control++;
            if (["守卫","盾兵","旗手","显眼包","麻木者","反击兵","护盾","军营"].includes(n)) a.defense++;
            if (["士兵","弓箭手","双刀","三刀","标枪手","狂战士"].includes(n)) a.aggro++;
            if (["费机","费者","武器商","国王","参谋"].includes(n)) a.economy++;
        }
        return a;
    }

    // ── 玩家风格追踪：基于场上攻防单位构成累计分类 ──
    function aiMasterTrackStyle(side) {
        const pSide = 1 - side;
        const st = aiPlayerStyleStat;
        const units = gameState.units.filter(u => u.side === pSide && u.life > 0);
        const attackUnits = units.filter(u => (u.attacksLeftThisTurn || 0) > 0 && u.dmgValue >= 2).length;
        const defUnits = units.filter(u => ["守卫","盾兵","旗手","显眼包","麻木者","反击兵"].includes(u.cardName)).length;
        const ecoUnits = units.filter(u => ["费机","费者","武器商","国王"].includes(u.cardName)).length;
        st.turns++;
        st.attacks += attackUnits;
        st.defenses += defUnits;
        st.economy += ecoUnits;
        const atkScore = st.attacks / Math.max(1, st.turns);
        const defScore = st.defenses / Math.max(1, st.turns);
        const ecoScore = st.economy / Math.max(1, st.turns);
        if (atkScore >= 2.5 && atkScore >= defScore * 1.5 && atkScore >= ecoScore * 1.5) aiPlayerStyle = 'aggro';
        else if (defScore >= 2 && defScore >= atkScore && defScore >= ecoScore) aiPlayerStyle = 'defensive';
        else if (ecoScore >= 1 && ecoScore >= atkScore * 0.8 && ecoScore >= defScore * 0.8) aiPlayerStyle = 'economic';
        else aiPlayerStyle = 'balanced';
        return aiPlayerStyle;
    }

    // ── 精准单位价值：威胁 × 可击杀性 × 悬赏 × 防守价值 ──
    function aiMasterUnitValue(unit, side) {
        if (!unit || unit.life <= 0) return 0;
        let v = aiEvaluateThreat(unit, side);
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0 && (u.attacksLeftThisTurn || 0) > 0);
        let myKillDmg = 0;
        for (const m of myUnits) { const d = aiEstimateDamage(m, unit); if (d > 0) myKillDmg += d; }
        const killable = myKillDmg >= unit.life;
        if (killable) v += 25;
        else v += Math.min(15, unit.life) * 0.4;
        if ((unit.bountyLevel || 0) > 0) v += (unit.bountyLevel || 0) * 12;
        if (["守卫","盾兵","显眼包"].includes(unit.cardName)) v += 8;
        return Math.min(120, v);
    }

    // ── 大师集火规划：嘲讽强制 > 可击杀性×威胁 综合 ──
    function aiMasterPlanFocus(side) {
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror);
        if (enemies.length === 0) { aiFocusTargetId2 = null; return null; }
        const taunter = enemies.find(e => e.cardName === "显眼包");
        if (taunter) { aiFocusTargetId2 = taunter.id; return taunter; }
        let best = null, bestScore = -1;
        for (const e of enemies) {
            const val = aiMasterUnitValue(e, side);
            const s = val * 2 + (e.life <= 2 ? 20 : 0);
            if (s > bestScore) { bestScore = s; best = e; }
        }

        aiFocusTargetId2 = best ? best.id : null;
        return best;
    }

    // ── 前瞻推演：下回合双方伤害预算 / 城池压力 / 模式建议 ──
    // ── 单位角色分类（v7.1 布局）：前排（肉盾/近战进攻）/ 后排（远程/功能性）/ 灵活 ──
    function aiMasterRole(cardName) {
        if (["守卫","盾兵","士兵","狂战士","骑士","重斧兵","双刀","三刀","显眼包","麻木者","标枪手","大力士","旋斧人","双剑","斧兵","反击兵","暴食者","机车党","剑客","刀魔"].includes(cardName)) return 'front';
        if (["弩手","法师","风女","琴魔","炽炎射手","血舞","公主","费机","武器商","国王","参谋","魔女","爱妃","中医","牧师","净化师","巫师","弱化师","鹰眼","纱琳","斩月","塞壬","赫菲斯托斯","调酒师","护援兵","影舞姬","绫罗","旗手","鼓手","时之纱","炮手"].includes(cardName)) return 'back';
        return 'flex';
    }

    // ── 动态角色标签（v7.3）：每回合评估单位当前局势下的最优角色，可临时切换默认角色 ──
    let aiUnitDynamicRoles = {};   // unitId -> 'front'|'back'|'mid'
    let aiHasControlSkill = false; // AI 手牌/场上是否有控制技能（眩晕/定身/沉默/弱化/致盲/拉拽）

    // 贴脸才强型：法师（弱化攻击）/ 巫师（伤害转移）；时机关键型：影舞姬（旋风踢）/ 护援兵（护盾支援）
    function aiMasterDynamicRole(unitOrCard, side) {
        const name = unitOrCard && unitOrCard.cardName;
        if (!name) return 'flex';
        const def = aiMasterRole(name);
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
        // 贴脸型：若「下回合能安全贴脸」（对方低血/无护盾/我方有控制，满足其一）→ 临时切 front
        if (name === "法师" || name === "巫师") {
            const lowHp = enemies.some(e => e.life <= 2);
            const noShield = enemies.every(e => !(e.shieldValue || 0) && !(e.braceShield || 0));
            const hasControl = aiHasControlSkill;
            if (lowHp || noShield || hasControl) return 'front';
            return def;
        }
        // 影舞姬：对方密集（同行/同列≥2）→ 前压准备旋风踢
        if (name === "影舞姬") {
            const dense = enemies.some(e => {
                const sameRow = enemies.filter(x => x.row === e.row && x.id !== e.id).length >= 1;
                const sameCol = enemies.filter(x => x.col === e.col && x.id !== e.id).length >= 1;
                return sameRow || sameCol;
            });
            if (dense) return 'front';
            return 'mid';
        }
        // 护援兵：前排友方血量<50% → 前压支援
        if (name === "护援兵") {
            const allies = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== (unitOrCard.id || null));
            const hurtFront = allies.some(u => u.life < (u.maxLife || u.life) * 0.5);
            if (hurtFront) return 'front';
            return def;
        }
        return def;
    }



    function aiMasterForesight(side) {
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        const enemyUnits = gameState.units.filter(u => u.side !== side && u.life > 0);
        let myDmg = 0;
        for (const u of myUnits) {
            const atk = (u.attacksLeftThisTurn || 0);
            myDmg += u.dmgValue * Math.max(atk, 1);
        }
        let enemyDmg = 0;
        for (const u of enemyUnits) enemyDmg += u.dmgValue * Math.max((u.attacksLeftThisTurn || 0), 1);
        if (aiOppHand) enemyDmg += aiOppHand.aggro * 1;
        const net = myDmg - enemyDmg;
        return { myDmg, enemyDmg, net, pressure: enemyDmg > myDmg + 3 ? 'high' : (myDmg > enemyDmg + 3 ? 'low' : 'even') };
    }

    // ── 策略选择：aggro / tempo / control / race / defend ──
    // ── 策略选择：aggro / tempo / control / race / defend ──
    function aiMasterSelectStrategy(side) {
        aiMasterPhase = aiMasterDetectPhase(side);
        aiMasterTempoState = aiMasterDetectTempo(side);
        // v7.1 战略增强：收集玩家风格 / 对方手牌 / 前瞻推演 / 集火规划
        aiMasterTrackStyle(side);
        // v7.3 动态角色：计算控制技能标志 + 每单位当前局势最优角色（可临时切换默认 front/back）
        aiHasControlSkill = (gameState.players[side].hand || []).some(c => ["纱琳","禁卫","鹰眼","弱化师","影舞姬","塞壬","巫师"].includes(c.name))
            || gameState.units.some(u => u.side === side && u.life > 0 && ["纱琳","禁卫","鹰眼","弱化师","影舞姬","塞壬","巫师"].includes(u.cardName));
        const _myUnitsForRole = gameState.units.filter(u => u.side === side && u.life > 0);
        aiUnitDynamicRoles = {};
        for (const _u of _myUnitsForRole) aiUnitDynamicRoles[_u.id] = aiMasterDynamicRole(_u, side);

        aiOppHand = aiMasterAnalyzeOppHand(side);
        aiForesight = aiMasterForesight(side);
        aiMasterPlanFocus(side);
        if (aiMasterPhase === 'opening') {
            aiMasterMode = 'tempo';
        } else if (aiMasterPhase === 'endgame') {
            aiMasterMode = (aiMasterTempoState === 'behind') ? 'defend' : 'race';
        } else {
            if (aiMasterTempoState === 'ahead') aiMasterMode = 'aggro';
            else if (aiMasterTempoState === 'behind') aiMasterMode = 'control';
            else aiMasterMode = 'tempo';
        }
        // ── 玩家风格转化：识别意图并针对性应对 ──
        if (aiPlayerStyle === 'aggro' && aiMasterMode !== 'race') aiMasterMode = 'control';          // 对方猛攻 → 防守反击
        else if (aiPlayerStyle === 'defensive' && aiMasterMode !== 'defend') aiMasterMode = 'aggro'; // 对方龟缩 → 主动压制
        else if (aiPlayerStyle === 'economic' && aiMasterMode !== 'race') aiMasterMode = 'tempo';    // 对方攒经济 → 持续施压
        // ── 前瞻调整：伤害压力方向修正模式 ──
        if (aiForesight && aiForesight.pressure === 'high' && aiMasterMode !== 'defend') aiMasterMode = 'control'; // 对方伤害压力大 → 防守
        else if (aiForesight && aiForesight.pressure === 'low' && aiMasterMode !== 'race') aiMasterMode = 'aggro';  // 我方压制 → 猛攻
        aiMasterEnemyData = aiMasterAnalyzeEnemies(side);
        return { phase: aiMasterPhase, tempo: aiMasterTempoState, mode: aiMasterMode, style: aiPlayerStyle };
    }

    // ── 敌方综合分析：技能威胁、危险区域、经济单位、可击杀目标 ──
    function aiMasterAnalyzeEnemies(side) {
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror);
        const fwd = getForwardDelta(side);
        const analysis = {
            threats: [],
            skillThreats: [],
            dangerZones: {},
            economyUnits: [],
            killable: [],
        };
        for (let e of enemies) {
            const threat = aiEvaluateThreat(e, side);
            analysis.threats.push({ unit: e, score: threat });
            const cardDef = CARD_LIBRARY.find(c => c.name === e.cardName);
            if (cardDef && cardDef.skill) {
                const skDef = SKILL_DEFS[cardDef.skill];
                const skillReady = !e.skillUsedThisTurn && e.silenced <= 0 && (e.skillCooldown || 0) <= 0 && (e.eagleEyeTurns || 0) <= 0;
                // 骑士秒杀威胁
                if (cardDef.skill === 'knightExecute' && !e.knightSkillUsed && e.attacksLeftThisTurn > 0) {
                    const dangerRow = e.row + getForwardDelta(e.side);
                    analysis.skillThreats.push({ unit: e, type: 'knightExecute', dangerRow });
                    analysis.dangerZones[`${dangerRow},${e.col}`] = (analysis.dangerZones[`${dangerRow},${e.col}`] || 0) + 50;
                }
                // 塞壬拉扯威胁
                if (cardDef.skill === 'sirenPull' && skillReady) {
                    analysis.skillThreats.push({ unit: e, type: 'sirenPull' });
                }
                // 纱琳定身威胁
                if (cardDef.skill === 'shaLinBind' && skillReady && (e.shaLinBindUses || 2) > 0) {
                    analysis.skillThreats.push({ unit: e, type: 'shaLinBind' });
                }
                // 斩月标记/斩杀威胁
                if (cardDef.skill === 'zhanYueSkill' && skillReady) {
                    analysis.skillThreats.push({ unit: e, type: 'zhanYueSkill' });
                }
                // 赫菲斯托斯封锁
                if (cardDef.skill === 'hephaestusBlock' && skillReady && (e.hephaestusUseCount || 0) < 3) {
                    analysis.skillThreats.push({ unit: e, type: 'hephaestusBlock' });
                }
            }
            if (["费机", "武器商", "国王", "参谋"].includes(e.cardName)) {
                analysis.economyUnits.push(e);
            }
        }
        // 可击杀目标
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        for (let e of enemies) {
            for (let m of myUnits) {
                if (aiEstimateDamage(m, e) >= e.life) { analysis.killable.push(e); break; }
            }
        }
        analysis.threats.sort((a, b) => b.score - a.score);
        return analysis;
    }

    // ── 大师卡牌价值评估（情境化）──
        function aiMasterCardValue(card, side, units) {
        let v = card.dmgValue * 3 + card.life - card.cost * 1.5;
        // v17.88：塔内每层配置的 priority（优先出牌）此前只在非大师路径 aiCardPlacePriority 生效；
        // expert 复用 master 路径会完全忽略该配置，这里补上同权重加成。
        const cfg = aiCfg();
        if (cfg.priority?.includes(card.id)) v += 24;
        if (aiMasterPhase === 'opening') {
            if (card.name === "费机") v += 40;
            if (card.name === "武器商") v += 35;
            if (card.name === "军营") v += 30;
            if (card.name === "国王") v += 25;
            if (card.name === "参谋") v += 22;
        } else if (aiMasterMode === 'aggro' || aiMasterMode === 'race') {
            if (card.dmgValue >= 3) v += 20;
            if (card.name === "骑士") v += 25;
            if (card.name === "重斧兵") v += 22;
            if (card.name === "公主") v += 18;
            if (card.name === "三刀" || card.name === "双刀") v += 18;
            if (card.name === "血舞") v += 16;
        } else if (aiMasterMode === 'control' || aiMasterMode === 'defend') {
            if (card.name === "守卫") v += 25;
            if (card.name === "盾兵") v += 22;
            if (card.name === "旗手") v += 20;
            if (card.name === "显眼包") v += 18;
            if (card.name === "净化师") v += 15;
            if (card.name === "牧师") v += 12;  // 回合开始九宫格治疗
            if (card.name === "麻木者") v += 18;
            if (card.name === "反击兵") v += 16;
        }
        if (card.name === "武器商" && units.some(u => u.cardName === "武器商")) v -= 15;
        const hand = gameState.players[side].hand;
        if (card.name === "武器商" && hand.some(c => c.name === "三刀" || c.name === "双刀")) v += 25;
        if ((card.name === "三刀" || card.name === "双刀") && (hand.some(c => c.name === "武器商") || units.some(u => u.cardName === "武器商"))) v += 28;
        if (card.name === "费机" && hand.some(c => c.cost >= 3)) v += 18;
        if (card.name === "调酒师" && (units.some(u => u.dmgValue >= 2) || hand.some(c => c.dmgValue >= 2))) v += 22;
        if (aiMasterEnemyData) {
            const enemyKnightThreat = aiMasterEnemyData.skillThreats.find(t => t.type === 'knightExecute');
            if (enemyKnightThreat && card.name === "骑士") v += 30;
            const topThreat = aiMasterEnemyData.threats[0];
            if (topThreat && topThreat.score >= 60 && card.dmgValue >= 3) v += 15;
            const enemyBounty = aiMasterEnemyData.threats.find(t => (t.unit.bountyLevel || 0) >= 3);
            if (enemyBounty && (card.name === "骑士" || card.dmgValue >= 4)) v += 20;
        }
        const myHp = gameState.players[side].hp;
        if (myHp <= 4) {
            if (card.name === "守卫" || card.name === "盾兵") v += 15;
            if (card.name === "显眼包") v += 12;
            if (card.name === "护盾") v += 14;
        }
        // v7.1 战略增强：对方手牌反制 + 玩家风格加权
        if (aiOppHand) {
            if (aiOppHand.control > 0) {
                if (["武器商","调酒师","魔女","爱妃"].includes(card.name)) v -= 12;
                if (card.name === "显眼包") v -= 8;
            }
            if (aiOppHand.threats >= 2) {
                if (["守卫","盾兵","旗手","显眼包","麻木者"].includes(card.name)) v += 10;
            }
        }
        if (aiPlayerStyle === 'aggro' && (card.name === "守卫" || card.name === "盾兵")) v += 6;
        if (aiPlayerStyle === 'defensive' && (card.dmgValue >= 3 || ["骑士","重斧兵","公主"].includes(card.name))) v += 10;
        if (aiPlayerStyle === 'economic' && (card.name === "费机" || card.name === "武器商")) v += 12;
        return v;
    }

    // ── 大师费用规划：枚举卡牌组合，选总价值最高方案 ──
    function aiMasterPlanCardSequence(side) {
        const hand = gameState.players[side].hand;
        const mana = gameState.players[side].mana;
        const units = gameState.units.filter(u => u.side === side && u.life > 0);
        const playable = [];
        for (let i = 0; i < hand.length; i++) {
            const c = hand[i];
            if (c.disabled) continue;
            if (c.name === "护盾" || c.name === "无中生有" || c.name === "鼠疫") continue;
            const cost = aiGetCardCost(side, c);
            if (cost > mana) continue;
            playable.push({ card: c, idx: i, cost, value: aiMasterCardValue(c, side, units) });
        }
        if (playable.length === 0) {
            aiMasterCardSequence = [];
            aiMasterReservedMana = 0;
            return;
        }
        // 贪心+回溯枚举（限制 ≤5 张卡，避免组合爆炸）
        const maxCards = Math.min(playable.length, 5);
        let bestSeq = [], bestVal = -1;
        function search(idx, remMana, curSeq, curVal, count) {
            if (curVal > bestVal) { bestVal = curVal; bestSeq = curSeq.slice(); }
            if (count >= maxCards || idx >= playable.length) return;
            for (let j = idx; j < playable.length; j++) {
                if (playable[j].cost <= remMana) {
                    curSeq.push(playable[j]);
                    search(j + 1, remMana - playable[j].cost, curSeq, curVal + playable[j].value, count + 1);
                    curSeq.pop();
                }
            }
        }
        search(0, mana, [], 0, 0);
        aiMasterCardSequence = bestSeq;
        const spent = bestSeq.reduce((s, p) => s + p.cost, 0);
        aiMasterReservedMana = 0;
        // 手牌有高费卡未出且剩余≥2费 → 预留
        const remaining = mana - spent;
        if (remaining >= 2 && hand.some(c => c.cost >= 3 && !c.disabled && !bestSeq.some(p => p.card === c))) {
            aiMasterReservedMana = Math.min(remaining, 2);
        }
        // v7.1 费用管理增强：动态预留（对方手牌威胁 / 我方 combo 缺件 / 前瞻压力）
        if (aiMasterMode !== 'race') {
            if (aiOppHand && (aiOppHand.threats >= 2 || aiOppHand.hasKillCard) && remaining >= 1) {
                aiMasterReservedMana = Math.max(aiMasterReservedMana, Math.min(remaining, 2));
            }
            const comboWait = hand.some(c => !c.disabled && !bestSeq.some(p => p.card === c) &&
                (c.name === "武器商" || c.name === "三刀" || c.name === "双刀" || c.name === "费机"));
            if (comboWait && remaining >= 2) aiMasterReservedMana = Math.max(aiMasterReservedMana, Math.min(remaining, 2));
        }

        // 终盘 race 模式不留费
        if (aiMasterMode === 'race') aiMasterReservedMana = 0;
    }

    // ── 大师手牌协同分析：识别组合潜力与缺件 ──
    function aiMasterHandSynergy(side) {
        const hand = gameState.players[side].hand;
        const units = gameState.units.filter(u => u.side === side && u.life > 0);
        const synergy = {
            hasWeaponSmith: hand.some(c => c.name === "武器商") || units.some(u => u.cardName === "武器商"),
            hasTripleBlade: hand.some(c => c.name === "三刀"),
            hasDualBlade: hand.some(c => c.name === "双刀"),
            hasFeiji: hand.some(c => c.name === "费机") || units.some(u => u.cardName === "费机"),
            hasBartender: hand.some(c => c.name === "调酒师"),
            hasHighAtk: hand.some(c => c.dmgValue >= 2) || units.some(u => u.dmgValue >= 2),
            hasHighCost: hand.some(c => c.cost >= 3),
            hasKnight: hand.some(c => c.name === "骑士"),
            hasHeal: hand.some(c => c.name === "中医" || c.name === "牧师"),
            hasShield: hand.some(c => c.name === "护盾"),
            hasPurifier: hand.some(c => c.name === "净化师"),
            // 组合完整度
            weaponSmithComboReady: false,
            feijiComboReady: false,
            needsWeaponSmith: false,
            needsTripleBlade: false,
            needsFeiji: false,
        };
        const smithOnBoard = units.some(u => u.cardName === "武器商");
        synergy.weaponSmithComboReady = (synergy.hasWeaponSmith || smithOnBoard) && (synergy.hasTripleBlade || synergy.hasDualBlade);
        synergy.feijiComboReady = synergy.hasFeiji && synergy.hasHighCost;
        synergy.needsWeaponSmith = (synergy.hasTripleBlade || synergy.hasDualBlade) && !synergy.hasWeaponSmith && !smithOnBoard;
        synergy.needsTripleBlade = synergy.hasWeaponSmith && !synergy.hasTripleBlade && !synergy.hasDualBlade;
        synergy.needsFeiji = synergy.hasHighCost && !synergy.hasFeiji;
        return synergy;
    }

    // ── 大师预牌堆选择：基于手牌协同 + 牌堆知识 ──
    function aiMasterSelectPrepool(side, prepool) {
        if (!prepool || prepool.length === 0) return 0;
        const synergy = aiMasterHandSynergy(side);
        const myHp = gameState.players[side].hp;
        const enemyHp = gameState.players[1 - side].hp;
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);

        // 牌堆知识：统计牌堆中各类卡的数量（用于概率评估）
        const deck = gameState.players[side].deck || [];
        const deckCounts = {};
        for (let c of deck) deckCounts[c.name] = (deckCounts[c.name] || 0) + 1;

        let bestIdx = 0, bestScore = -Infinity;
        for (let i = 0; i < prepool.length; i++) {
            const c = prepool[i];
            let s = c.dmgValue * 3 + c.life - c.cost * 2;
            // 基础偏好
            if (c.name === "军营") s += 25;
            if (c.name === "费机") s += 20;
            if (c.name === "护盾") s += 12;
            if (c.name === "净化师") s += 15;
            if (c.name === "魔矢人") s += 12;  // 远程标记+增减伤
            if (c.range >= 2) s += 5;
            // ── 手牌协同：优先补全组合 ──
            if (synergy.needsWeaponSmith && c.name === "武器商") s += 40;
            if (synergy.needsTripleBlade && (c.name === "三刀" || c.name === "双刀")) s += 35;
            if (synergy.needsFeiji && c.name === "费机") s += 30;
            if (synergy.hasBartender && c.dmgValue >= 2) s += 20;
            if (synergy.hasFeiji && c.cost >= 3) s += 18;
            if (synergy.hasWeaponSmith && (c.name === "三刀" || c.name === "双刀")) s += 28;
            // ── 策略偏好 ──
            if (aiMasterMode === 'aggro' || aiMasterMode === 'race') {
                if (c.dmgValue >= 3) s += 18;
                if (c.name === "骑士") s += 22;
                if (c.name === "公主") s += 15;
            }
            if (aiMasterMode === 'control' || aiMasterMode === 'defend') {
                if (c.name === "守卫") s += 20;
                if (c.name === "盾兵") s += 18;
                if (c.name === "旗手") s += 16;
                if (c.name === "显眼包") s += 14;
                if (c.name === "麻木者") s += 16;
            }
            if (aiMasterPhase === 'opening') {
                if (c.name === "费机") s += 15;
                if (c.name === "武器商") s += 12;
                if (c.name === "军营") s += 10;
            }
            // ── 局势感知 ──
            if (myHp <= 5) {
                if (c.name === "守卫" || c.name === "盾兵") s += 18;
                if (c.name === "护盾") s += 14;
                if (c.name === "旗手") s += 12;
            }
            if (enemies.length >= 4) {
                if (c.name === "银运") s += 15;
                if (c.range >= 2) s += 8;
            }
            if (enemies.length <= 2 && enemyHp <= 5) {
                if (c.dmgValue >= 3) s += 18;
                if (c.name === "骑士") s += 20;
            }
            // ── 预判：敌方威胁针对 ──
            if (aiMasterEnemyData) {
                const enemyKnight = aiMasterEnemyData.skillThreats.find(t => t.type === 'knightExecute');
                if (enemyKnight && c.name === "骑士") s += 25;
                const enemyHighThreat = aiMasterEnemyData.threats[0];
                if (enemyHighThreat && enemyHighThreat.score >= 55 && c.dmgValue >= 3) s += 12;
            }
            // ── 牌堆知识：如果牌堆中已有同类卡，降低优先级（避免重复）──
            if (deckCounts[c.name] && deckCounts[c.name] >= 2) s -= 5;
            // 已有同类场上单位时不重复
            if (myUnits.some(u => u.cardName === c.name) && c.grade === 1) s -= 8;
            if (s > bestScore) { bestScore = s; bestIdx = i; }
        }
        return bestIdx;
    }

    // ── 大师增强预判：考虑敌方技能的复合伤害预测 ──
    function aiMasterEnhancedPredictDamage(unit, row, col) {
        let total = aiMasterPredictIncomingDamage(unit, row, col);
        if (!aiMasterEnemyData) return total;
        // 骑士秒杀预判：高价值单位不进入敌方骑士前方
        for (let t of aiMasterEnemyData.skillThreats) {
            if (t.type === 'knightExecute') {
                if (t.dangerRow === row && t.unit.col === col) {
                    // 如果该单位生命>2 或 高价值，骑士秒杀威胁极大
                    const unitValue = unit.dmgValue * 2 + unit.life + (unit.bountyLevel || 0) * 5;
                    if (unitValue >= 8) total += 999; // 绝对避免
                    else total += 50;
                }
            }
        }
        return total;
    }

    // ── 大师全局行动评估：为每个单位评估所有行动并排序 ──
    function aiMasterEvaluateAllActions(side) {
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        const actions = [];
        const specialAttackers = ["镜中人", "旋斧人", "双剑", "大力士", "掠影", "燕隼"];
        for (let unit of myUnits) {
            if (unit.stun > 0 || unit.isCharging || unit.superCharging || unit.isSweepCharging || unit.motCharging) continue;
            // 攻击行动（琴魔/炽炎射手蓄力中或琴魔释放回合不能攻击，但仍可移动）
            const cantAttack = unit.qinmoCharging || unit.qinmoReleaseTurn || unit.blazeCharging;
            // v17.75：无攻击能力的单位不生成攻击行动（否则大师路径会反复尝试无效攻击）
            if (!cantAttack && unit.attacksLeftThisTurn > 0 && typeof hasAttackAbility === 'function' && hasAttackAbility(unit)) {
                const atkVal = aiMasterScoreAttack(unit, side);
                if (atkVal !== null) {
                    actions.push({ unit, type: 'attack', value: atkVal.value, target: atkVal.target, base: !!atkVal.base });
                } else if (specialAttackers.includes(unit.cardName)) {
                    // 特殊攻击模式单位：标准评估可能遗漏，给予保底攻击价值
                    const enemySide = 1 - side;
                    const hasNearbyEnemy = gameState.units.some(u => u.side === enemySide && u.life > 0 && !u.isMirror &&
                        Math.abs(u.row - unit.row) <= 2 && Math.abs(u.col - unit.col) <= 2);
                    if (hasNearbyEnemy) {
                        actions.push({ unit, type: 'attack', value: 15, target: null });
                    }
                }
            }
            // 技能行动（骑士优先用技能秒杀）
            const cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
            if (cardDef && cardDef.skill && !unit.skillUsedThisTurn && !unit._aiSkillTried && unit.silenced <= 0 && unit.skillCooldown <= 0 && (unit.eagleEyeTurns || 0) <= 0) {
                const skVal = aiMasterScoreSkill(unit, side, cardDef.skill);
                if (skVal !== null) actions.push({ unit, type: 'skill', value: skVal.value, detail: skVal });
            }
            // 移动行动
            if (!unit.moved && ((unit.movesLeftThisTurn || 0) > 0 || (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed))) {
                const movVal = aiMasterScoreMove(unit, side);
                if (movVal !== null) actions.push({ unit, type: 'move', value: movVal.value, target: movVal.target });
            }
        }
        // v7.1 战略加成：集火目标 / 防守压力 / 玩家风格
        for (let act of actions) {
            if (act.type === "attack" && act.target && aiFocusTargetId2 && act.target.id === aiFocusTargetId2) act.value += 15;
            if (act.type === "attack" && aiPlayerStyle === "aggro") act.value += 6;
            if (act.type === "skill" && aiMasterMode === "control" && aiForesight && aiForesight.pressure === "high") act.value += 8;
        }
        actions.sort((a, b) => b.value - a.value);
        return actions;
    }

    // ── 攻击价值评分 ──
    function aiMasterScoreAttack(unit, side) {
        const enemySide = 1 - side;
        const forward = getForwardDelta(side);
        let enemies = [];
        const isWide = unit.cardName === "双刀" || unit.cardName === "三刀";
        if (isWide) {
            const frontRow = unit.row + forward;
            if (frontRow >= 0 && frontRow <= 4) enemies = gameState.units.filter(u => u.side === enemySide && u.life > 0 && u.row === frontRow);
        } else {
            for (let e of gameState.units) {
                if (e.side !== enemySide || e.life <= 0 || e.col !== unit.col || e.isMirror) continue;
                const dist = (e.row - unit.row) * forward;
                if (dist < 0) continue;
                if (dist === 0) { enemies.push(e); continue; }
                if (dist <= aiRangeOf(unit)) {
                    if (unit.cardName !== "掠影" && unit.cardName !== "剑客") {
                        let blocked = false;
                        for (let r = unit.row + forward; r !== e.row; r += forward)
                            if (gameState.units.some(u => u.col === unit.col && u.row === r && u.side === enemySide && u.life > 0)) { blocked = true; break; }
                        if (blocked) continue;
                    }
                    enemies.push(e);
                }
            }
        }
        getUnitsAt(unit.row, unit.col).filter(u => u.side !== side && u.life > 0).forEach(e => { if (!enemies.includes(e)) enemies.push(e); });
        // v17.89：本体攻击候选与「是否有可攻击单位」解耦——有敌人在射程内时也要评估攻城，
        // 否则行动表里永远不会出现「打本体」，执行层却可能自行改打本体，导致评分/执行两张皮。
        let baseCandidate = null;
        const _wkChargeOk = ["斧兵", "弩手", "重斧兵"].includes(unit.cardName);
        // v17.89 Batch 1：没有「能击杀的敌人」时，本体攻击与普通硬 AI 的临场选择一致；
        // 有可击杀敌人时行动表优先击杀，避免 master 为了打城放过斩杀。
        // 基准/调试可设 window.__aiBatch1=false 回到 Batch 1 前口径做 A/B。
        const _canKillSomething = enemies.some(e => aiEstimateDamage(unit, e) >= e.life);
        const _baseAllowed = aiBatch1Enabled()
            ? (enemies.length === 0 || !_canKillSomething)
            : (enemies.length === 0);
        if (_baseAllowed && ((unit.weakenedTurns || 0) <= 0 || _wkChargeOk)) {
            if (canAttackBase(unit) && hasAttackAbility(unit) && unit.cardName !== "掠影") {
                const enemyHp = gameState.players[enemySide].hp;
                const baseDmg = getEffectiveAttackDmg(unit);  // 计入盟誓/凝血/反击加伤
                let baseValue = baseDmg * 12 + 10 + (aiMasterMode === 'race' ? 10 : 0);
                if (enemyHp <= baseDmg) baseValue += 100; // 致命一击
                baseCandidate = { value: baseValue, target: null, base: true };
            }
        }
        if (enemies.length === 0) return baseCandidate;
        let target = aiSelectAttackTarget(unit, enemies);
        if (!target) return baseCandidate;
        // 大师交换评估
        if (aiIsMaster()) {
            const trade = aiMasterTradeEvaluation(unit, target);
            if (!trade.kill && trade.incoming > 0 && trade.dealt < trade.incoming && unit.life - trade.incoming <= 0) {
                let bestAlt = null, bestNet = -Infinity;
                for (let e of enemies) {
                    if (e.id === target.id) continue;
                    const t2 = aiMasterTradeEvaluation(unit, e);
                    const net = t2.kill ? 1000 : t2.dealt - t2.incoming;
                    if (net > bestNet) { bestNet = net; bestAlt = e; }
                }
                if (bestAlt && bestNet > trade.dealt - trade.incoming) target = bestAlt;
            }
        }
        const dmg = aiEstimateDamage(unit, target);
        let value = dmg * 4;
        if (dmg >= target.life) value += 35 + (target.bountyLevel || 0) * 12; // 击杀加成
        if ((target.bountyLevel || 0) >= 2) value += 15;
        // 斧兵/弩手/重斧兵/双剑：被弱化时仍可通过攻击触发蓄力（即时伤害为0但蓄力有价值）
        if ((unit.weakenedTurns || 0) > 0 && ["斧兵", "弩手", "重斧兵", "双剑"].includes(unit.cardName)) {
            value += unit.dmgValue * 3;
        }
        // 剑客AOE：同列范围内每个额外敌人+8价值
        if (unit.cardName === "剑客") {
            const aoeCount = gameState.units.filter(u => u.side === enemySide && u.life > 0 && u.col === unit.col && u.id !== target.id &&
                (u.row - unit.row) * forward >= 1 && (u.row - unit.row) * forward <= unit.range).length;
            value += aoeCount * 8;
        }
        // v17.89：本体与单位两个候选取高者；本体有斩杀 +100 时通常自动胜出
        if (baseCandidate && baseCandidate.value > value) return baseCandidate;
        if (value <= 0) return baseCandidate;
        return { value, target };
    }

    // ── 技能价值评分 ──
    function aiMasterScoreSkill(unit, side, sk) {
        const cfg = aiCfg();
        if (Math.random() > cfg.skillUseRate) return null;
        const enemyAlive = gameState.units.filter(u => u.side !== side && u.life > 0);
        // 骑士秒杀：高价值目标时使用
        if (sk === 'knightExecute') {
            const forward = getForwardDelta(side);
            const front = enemyAlive.find(e => e.row === unit.row + forward && e.col === unit.col && !isPisces(e));
            if (!front) return null;
            if ((front.invincibleTurns || 0) > 0 || (front.absoluteImmunityTurns || 0) > 0) return null;
            const val = 30 + (front.life * 4) + (front.dmgValue * 3) + ((front.bountyLevel || 0) * 15);
            if (front.life <= 2 && front.dmgValue <= 1 && (front.bountyLevel || 0) === 0) return null;
            return { value: val, skill: sk };
        }
        // 标枪手突刺
        if (sk === 'spearmanThrust') {
            if ((unit.spearmanCharges || 0) <= 0 || unit.attacksLeftThisTurn <= 0) return null;
            const forward = getForwardDelta(side);
            const frontRow = unit.row + forward;
            if (frontRow < 0 || frontRow > 4) return null;
            // v16.64：突刺 AOE 范围 = 突刺后的所在格 + 前一格
            const hasEnemy = gameState.units.some(u => u.side !== side && u.life > 0 && !isPisces(u) &&
                ((u.row === unit.row && u.col === unit.col) || (u.row === frontRow && u.col === unit.col)));
            if (!hasEnemy && frontRow !== (side === 0 ? 0 : 4)) return null;
            return { value: 25, skill: sk };
        }
        // 机车党蓄力
        if (sk === 'motorcyclistCharge') {
            if (unit.motCharging || unit.motReleaseTurn || unit.moved) return null;
            const nearEnemy = gameState.units.some(u => u.side !== side && u.life > 0 && Math.abs(u.row - unit.row) + Math.abs(u.col - unit.col) <= 2);
            if (nearEnemy) return null;
            return { value: aiMasterPhase === 'opening' ? 20 : 12, skill: sk };
        }
        // 炽炎射手蓄力
        if (sk === 'blazeArcherCharge') {
            if (unit.blazeCharging || unit.blazeReleaseTurn) return null;
            const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
            if (enemies.length === 0) return null;
            return { value: aiMasterPhase === 'opening' ? 18 : 14, skill: sk };
        }
        // 琴魔蓄力横行
        if (sk === 'qinmoCharge') {
            if (unit.qinmoCharging || unit.qinmoReleaseTurn) return null;
            const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
            if (enemies.length === 0) return null;
            // 评分基于横行中敌人最多的行
            const rowCounts = [0,0,0,0,0];
            for (const e of enemies) rowCounts[e.row]++;
            const maxInRow = Math.max(...rowCounts);
            if (maxInRow === 0) return null;
            return { value: 15 + maxInRow * 8, skill: sk };
        }
        // 风女技能（二选一）
        if (sk === 'windGirlSkill') {
            if (unit.windGirlSkillUsedThisTurn) return null;
            const energy = unit.windGirlEnergy || 0;
            const forward = getForwardDelta(side);
            const enemies = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror && !isPisces(u) && u.col === unit.col && (u.row - unit.row) * forward >= 1 && (u.row - unit.row) * forward <= 3);
            const canAttack = enemies.length > 0 || canAttackBase(unit);
            // 风暴冲击：有敌人时造成AOE伤害+1能量
            if (enemies.length > 0) {
                const nearestRow = enemies.reduce((min, e) => Math.min((e.row - unit.row) * forward, min), Infinity);
                const targetsAtNearest = enemies.filter(e => (e.row - unit.row) * forward === nearestRow).length;
                const stormValue = 15 + targetsAtNearest * 6;
                if (energy > 0 && canAttack) return { value: Math.max(stormValue, 20 + energy * 5), skill: sk };
                return { value: stormValue, skill: sk };
            }
            // 能量爆发：有可攻击目标时才使用
            if (energy > 0 && canAttack) return { value: 20 + energy * 5, skill: sk };
            return null;
        }
        // 调酒师送酒
        if (sk === 'bartenderBuff') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            if (!friendAlive.some(u => u.dmgValue >= 2 && u.life > 1)) return null;
            return { value: 28, skill: sk };
        }
        // 纱琳定身
        if (sk === 'shaLinBind') {
            if (enemyAlive.length === 0) return null;
            const topThreat = aiMasterEnemyData && aiMasterEnemyData.threats[0];
            if (topThreat && topThreat.score >= 50) return { value: 30 + topThreat.score * 0.3, skill: sk };
            return { value: 18, skill: sk };
        }
        // 中医治疗
        if (sk === 'zhongyiHeal') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            const wounded = friendAlive.filter(u => u.life < (u.maxLife || u.life) && u.cardName !== "麻木者" && !u.noHeal);
            if (wounded.length === 0) return null;
            const mostWounded = wounded.sort((a, b) => a.life - b.life)[0];
            return { value: 20 + Math.min(20, (mostWounded.maxLife || 3) - mostWounded.life), skill: sk };
        }
        // 斩月标记/斩杀（双鱼座无法被标记/斩杀，不计入）
        if (sk === 'zhanYueSkill') {
            if (enemyAlive.length === 0) return null;
            const marked = enemyAlive.filter(e => (gameState.zhanYueMarkedEnemyIds || []).includes(e.id) && !isPisces(e));
            const killable = marked.filter(e => e.life <= 2);
            if (killable.length > 0) return { value: 35 + killable.length * 8, skill: sk };
            return { value: 15, skill: sk };
        }
        // 护援兵瞬移
        if (sk === 'huYuanBingTeleport') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            if (friendAlive.length === 0) return null;
            // 同格友方越多价值越高（每个+2盾）
            const alliesSameCell = friendAlive.filter(u => u.row === unit.row && u.col === unit.col).length;
            return { value: 22 + alliesSameCell * 6, skill: sk };
        }
        // 游击兵突袭：位移3格+终点物伤；终点格有敌人（尤其可击杀）才放，敌方越多/越可杀价值越高
        if (sk === 'guerrillaRush') {
            const enemyCastleRow = side === SIDE_PLAYER0 ? 0 : 4;
            let bestScore = 0;
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === enemyCastleRow) continue;
                const _gd = Math.abs(r - unit.row) + Math.abs(c - unit.col);
                if (_gd !== 1 && _gd !== 3) continue;
                const enemiesHere = gameState.units.filter(u => u.side !== side && u.life > 0 && u.row === r && u.col === c);
                if (enemiesHere.length === 0) continue;
                let s = enemiesHere.length * 10;
                for (const e of enemiesHere) { if (e.life <= 1) s += 20; s += aiEvaluateThreat(e, side) * 0.1; }
                if (s > bestScore) bestScore = s;
            }
            if (bestScore > 0) return { value: Math.min(60, 18 + bestScore), skill: sk };
            return null;
        }
        // 炸弹兵自爆：3×3 内敌方越多/越可击杀价值越高；范围内无敌人则不自爆（避免空爆白送）
        if (sk === 'bomberSelfDestruct') {
            const nearB = gameState.units.filter(u => u.side !== side && u.life > 0 && Math.abs(u.row - unit.row) <= 1 && Math.abs(u.col - unit.col) <= 1);
            if (nearB.length === 0) return null;
            let score = nearB.length * 14;
            for (const e of nearB) { if (e.life <= 4) score += 10; score += aiEvaluateThreat(e, side) * 0.15; }
            return { value: Math.min(80, 20 + score), skill: sk };
        }
        // 雷兵埋雷：3×3 内可埋格中，优先埋「敌方前方/常走路线」的格；尚未埋满且本回合可埋才放
        if (sk === 'minePlant') {
            if ((unit.mineCount || 0) >= 2 || unit.minePending || unit.mineJustPlanted) return null;
            const myCastleRow = side === SIDE_PLAYER0 ? 4 : 0;
            let bestScore = 0;
            for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
                if (r === myCastleRow) continue;
                if (Math.abs(r - unit.row) > 1 || Math.abs(c - unit.col) > 1) continue;
                if ((gameState.mineCells || []).some(m => m.row === r && m.col === c)) continue;
                if (gameState.units.some(u => u.cardName === "雷兵" && u.minePending && u.minePending.row === r && u.minePending.col === c)) continue;
                // 评分：敌方前锋前方格（敌方可能走入）+ 已埋雷密度低
                let s = 8;
                const fwd = getForwardDelta(1 - side);  // 敌方前进方向
                for (const e of gameState.units) {
                    if (e.side !== side && e.life > 0 && e.row + fwd === r && e.col === c) s += 10;
                    if (e.side !== side && e.life > 0 && Math.abs(e.row - r) + Math.abs(e.col - c) <= 2) s += 3;
                }
                if (s > bestScore) bestScore = s;
            }
            if (bestScore >= 8) return { value: Math.min(50, 16 + bestScore), skill: sk };
            return null;
        }
        // 狮子座吸移动：有友方可吸时使用（自己移动次数不多时价值高）
        if (sk === 'leoAbsorbMove') {
            const movable = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && (u.movesLeftThisTurn || 0) > 0);
            if (movable.length === 0) return null;
            const need = (unit.movesLeftThisTurn || 0) < 1;
            return { value: need ? 26 : 14, skill: sk };
        }
        // 反击兵蓄势：附近有敌方时蓄势（下回合爆炸伤害）
        if (sk === 'counterBrace') {
            const nearEnemy = gameState.units.some(u => u.side !== side && u.life > 0 &&
                Math.abs(u.row - unit.row) + Math.abs(u.col - unit.col) <= 2);
            if (!nearEnemy) return null;
            return { value: aiMasterMode === 'control' || aiMasterMode === 'defend' ? 26 : 18, skill: sk };
        }
        // 塞壬拉扯：拉敌方高威胁单位过来集火
        if (sk === 'sirenPull') {
            if (enemyAlive.length === 0) return null;
            const pullable = enemyAlive.filter(e => canSirenPullTarget(unit, e));
            if (pullable.length === 0) return null;
            // 拉高威胁/高悬赏单位价值高
            const best = pullable.sort((a, b) => aiEvaluateThreat(b, side) - aiEvaluateThreat(a, side))[0];
            const val = 20 + aiEvaluateThreat(best, side) * 0.2 + (best.bountyLevel || 0) * 5;
            return { value: val, skill: sk };
        }
        // 魔女增益：给高攻友方加伤害转移
        if (sk === 'witchBuff') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            const nearby = friendAlive.filter(u => Math.abs(u.row - unit.row) <= 1 && Math.abs(u.col - unit.col) <= 1);
            if (nearby.length === 0) return null;
            const best = nearby.sort((a, b) => b.dmgValue - a.dmgValue)[0];
            return { value: 18 + best.dmgValue * 2, skill: sk };
        }
        // 赫菲斯托斯方块：封锁敌方关键位置
        if (sk === 'hephaestusBlock') {
            if ((unit.hephaestusUseCount || 0) >= 3) return null;
            // 敌方有近战单位时价值高
            const enemyMelee = enemyAlive.filter(e => e.range <= 1);
            if (enemyMelee.length === 0) return null;
            return { value: 16 + enemyMelee.length * 3, skill: sk };
        }
        // 金牛座天罚标记：标记高威胁/高生命敌方（金牛座自身生命越高价值越高）
        if (sk === 'taurusMark') {
            if (unit.taurusMarkUsed) return null;
            if (enemyAlive.length === 0) return null;
            // 范围过滤：目标须在金牛座所在格或正前方一格内（同列）
            const tFwd = getForwardDelta(side);
            const tFrontRow = unit.row + tFwd;
            const inRange = (e) => e.col === unit.col && (e.row === unit.row || e.row === tFrontRow);
            const valid = enemyAlive.filter(e => inRange(e) && !e.isMirror && e.absoluteImmunityTurns <= 0 && !e.virgoBlessed);
            if (valid.length === 0) return null;
            const top = valid.sort((a, b) => aiEvaluateThreat(b, side) - aiEvaluateThreat(a, side))[0];
            // 生命高或威胁高的目标价值大；金牛座自身生命越高伤害越高
            const value = 18 + aiEvaluateThreat(top, side) * 0.15 + (unit.life || 0) * 4;
            return { value, skill: sk };
        }
        // 处女座圣盾祝福：给高威胁/残血友方施加霸体+护盾恢复（目标未祝福时价值高）
        if (sk === 'virgoBless') {
            if (unit.virgoBlessUsed) return null;
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            const unBlessed = friendAlive.filter(f => !f.virgoBlessed && !f.isMirror && !f.isAssimilator);
            if (unBlessed.length === 0) return null;
            const best = unBlessed.sort((a, b) => (b.life - a.life) * 2 + aiEvaluateThreat(b, 1 - side) - (a.life - b.life) * 2 - aiEvaluateThreat(a, 1 - side))[0];
            return { value: 16 + aiEvaluateThreat(best, 1 - side) * 0.1, skill: sk };
        }
        // 双子座双子幻影：生成幻影（复制本体攻击力）
        if (sk === 'geminiPhantom') {
            if (unit.geminiPhantomUsed || unit.geminiPhantomId != null) return null;
            // 一般放置条件检查（不要求空格）：非敌方城池行 + 无普通敌方 + 友方重叠未满
            const gECRow = unit.side === SIDE_PLAYER0 ? 0 : 4;
            const gOk = (c) => {
                if (c < 0 || c > 2) return false;
                if (unit.row === gECRow) return false;
                if (gameState.units.some(u => u.row === unit.row && u.col === c && u.side !== unit.side)) return false;
                if (!canAddUnit(unit.row, c, unit.side)) return false;
                return true;
            };
            const hasSide = gOk(unit.col - 1) || gOk(unit.col + 1);
            if (!hasSide) return null;
            // 生成幻影 = 多一个攻击单位，价值取决于双子座攻击力
            return { value: 14 + (unit.dmgValue || 0) * 5, skill: sk };
        }
        // 弱化师：弱化高威胁敌方单位
        if (sk === 'weakenerSkill') {
            if (enemyAlive.length === 0) return null;
            const topThreat = aiMasterEnemyData && aiMasterEnemyData.threats[0];
            if (topThreat && topThreat.score >= 50) return { value: 25 + topThreat.score * 0.2, skill: sk };
            return { value: 16, skill: sk };
        }
        // 鹰眼致盲：致盲高威胁敌方
        if (sk === 'eagleEyeSkill') {
            if (enemyAlive.length === 0) return null;
            const topThreat = aiMasterEnemyData && aiMasterEnemyData.threats[0];
            if (topThreat && topThreat.score >= 45) return { value: 22 + topThreat.score * 0.15, skill: sk };
            return { value: 14, skill: sk };
        }
        // 鼓手/号角兵：给高攻友方加buff
        if (sk === 'drummerBuff' || sk === 'hornSoldierBuff') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id);
            if (!friendAlive.some(u => u.dmgValue >= 2)) return null;
            return { value: 20, skill: sk };
        }
        // 旗手免伤：保护被威胁的关键单位（v16.86：麻木者不可作为免物伤目标，评估时同样排除）
        if (sk === 'flagBearerBuff') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && u.cardName !== "麻木者");
            const threatened = friendAlive.filter(u => aiShouldProtect(u, side));
            if (threatened.length === 0) return null;
            return { value: 24, skill: sk };
        }
        // 时之纱·光阴逆流：按友方最高冷却总量估价值（本回合能清掉的冷却越多越值得）
        if (sk === 'timeReverse') {
            const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && !u.isMirror && u.id !== unit.id && !isActiveSkillDuration(u));
            const best = friendAlive.reduce((m, u) => Math.max(m, getActiveCooldownTotal(u)), 0);
            if (best <= 0) return null;
            return { value: 10 + best * 3, skill: sk };
        }
        // 通用技能评分
        const def = SKILL_DEFS[sk];
        if (!def) return null;
        if (def.targetType === "enemy" && enemyAlive.length === 0) return null;
        // 评估技能通用价值
        let val = 15;
        if (def.targetType === "friendly") val = 18;
        if (def.targetType === "self") val = 12;
        return { value: val, skill: sk };
    }

    // ── 移动价值评分 ──
    function aiMasterScoreMove(unit, side) {
        const forward = getForwardDelta(side);
        const tr = unit.row + forward;
        if (tr < 0 || tr > 4) return null;
        const sideLimit = side === 0 ? tr < 1 : tr > 3;
        if (sideLimit) return null;
        // v18.82：保护位/后排留守
        if (aiGuardShouldHold(unit, side) || aiBacklineShouldHold(unit, side)) return null;
        const hasEnemy = hasBlockingEnemyAt(tr, unit.col, side, unit);
        const canEnter = unit.cardName === "机车党" ? canAddUnit(tr, unit.col, side) : (!hasEnemy && canAddUnit(tr, unit.col, side));
        if (!canEnter) return null;
        // 预判受击
        const incoming = aiMasterEnhancedPredictDamage(unit, tr, unit.col);
        if (incoming >= 999) return null; // 骑士秒杀区绝对避让
        if (incoming >= unit.life && unit.dmgValue < 3) return null;
        // 计算移动价值：靠近敌方城池 + 靠近目标
        const enemyCastleRow = side === 0 ? 0 : 4;
        const distToEnemyCastle = Math.abs(tr - enemyCastleRow);
        let value = (5 - distToEnemyCastle) * 3;
        // 靠近可攻击目标
        const enemies = gameState.units.filter(u => u.side !== side && u.life > 0);
        if (enemies.length > 0) {
            const minEnemyDist = Math.min(...enemies.map(e => Math.abs(e.row - tr) + Math.abs(e.col - unit.col)));
            if (minEnemyDist <= aiRangeOf(unit)) value += 15; // 移动后可攻击
            else if (minEnemyDist <= aiRangeOf(unit) + 1) value += 8;
        }
        // 防守：关键单位受威胁时挡位
        if (aiMasterMode === 'control' || aiMasterMode === 'defend') {
            const keyAllies = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id &&
                (["费机", "武器商", "国王", "参谋"].includes(u.cardName) || (u.bountyLevel || 0) >= 2));
            for (let ally of keyAllies) {
                if (aiShouldProtect(ally, side)) {
                    const blockRow = ally.row + forward;
                    if (blockRow === tr && ally.col === unit.col) value += 25;
                }
            }
        }
        // v7.1 大师布局移动：肉盾/近战前压、远程/功能性保持后排（后撤倾向）、防御单位保护脆皮、移动时宜
        if (aiIsMaster()) {
            const role = aiUnitDynamicRoles && aiUnitDynamicRoles[unit.id] ? aiUnitDynamicRoles[unit.id] : aiMasterDynamicRole(unit, side);
            if (role === 'front') {
                value += 10; // 前排单位：前压
            } else if (role === 'back') {
                const canHitAfter = enemies.some(e => Math.abs(e.row - tr) + Math.abs(e.col - unit.col) <= aiRangeOf(unit));
                if (!canHitAfter) value -= 12; // 移动后仍不能攻击 → 不轻易前移（保持后排）
                const enemyNearFront = enemies.some(e => (e.row - unit.row) * forward > 0 && (e.row - unit.row) * forward <= 3 && e.col === unit.col);
                if (enemyNearFront) value -= 10; // 敌方逼近 → 后撤倾向（前移价值降）
            }
            if (["守卫","盾兵","显眼包","旗手"].includes(unit.cardName)) {
                const fragileBehind = gameState.units.filter(u => u.side === side && u.id !== unit.id && u.life > 0 &&
                    (["费机","武器商","国王","参谋","弩手","法师","风女","琴魔"].includes(u.cardName) || (u.dmgValue >= 2 && u.life <= 3)));
                const hasFragileNear = fragileBehind.some(f => Math.abs(f.row - unit.row) + Math.abs(f.col - unit.col) <= 1);
                if (fragileBehind.length > 0 && !hasFragileNear) value -= 8; // 后方有脆皮且不在保护位 → 留在后方
                else if (hasFragileNear) value += 5; // 已在保护位：不轻易走
            }

            // v7.3 贴脸才强型：法师/巫师 动态切 front 时主动贴脸（安全贴脸判定已满足）
            if (unit.cardName === "法师" || unit.cardName === "巫师") {
                if (role === "front") {
                    value += 15; // 贴脸进攻
                    const nearEnemy = enemies.some(e => Math.abs(e.row - tr) + Math.abs(e.col - unit.col) <= 1);
                    if (nearEnemy) value += 12; // 移动后能贴脸
                }
            }
            // v7.3 时机关键型：影舞姬对方密集 → 优先移动到可旋风踢位置（落点行/列敌人多）
            if (unit.cardName === "影舞姬" && role === "front") {
                const rowCount = gameState.units.filter(u => u.side !== side && u.life > 0 && u.row === tr).length;
                const colCount = gameState.units.filter(u => u.side !== side && u.life > 0 && u.col === unit.col).length;
                if (rowCount + colCount >= 2) value += 25;
            }
            // v7.3 时机关键型：护援兵前排友方血量<50% → 主动向前支援
            if (unit.cardName === "护援兵" && role === "front") {
                const hurtAllies = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id && u.life < (u.maxLife || u.life) * 0.5);
                if (hurtAllies.length > 0) value += 20;
            }
        }
        // race 模式优先推进
        if (aiMasterMode === 'race') value += 10;
        if (value <= 0) return null;
        return { value, target: { row: tr, col: unit.col } };
    }

    // ── 大师情境化装备评估 ──
    function aiMasterEquipmentValue(eqDef, side) {
        const myUnits = gameState.units.filter(u => u.side === side && u.life > 0);
        const hasMage = myUnits.some(u => u.dmgType === '🔮' && u.dmgValue >= 2);
        const hasPhysDps = myUnits.some(u => u.dmgType === '⚔️' && u.dmgValue >= 3);
        const hasKeyUnit = myUnits.some(u => ["费机", "武器商", "国王", "重斧兵", "骑士"].includes(u.cardName));
        const hasHighLife = myUnits.some(u => u.life >= 5);
        let v = aiEquipmentValue(eqDef); // 基础价值
        // 法伤装备：只有有法师时才有价值
        if (eqDef.id === 'starWand') v = hasMage ? 80 : 20;
        // 物伤装备：有高攻物伤单位时加分
        if (["demonBlade", "coagulationBlade", "brokenSpine", "lightningDagger"].includes(eqDef.id)) {
            v = hasPhysDps ? v + 10 : v - 15;
        }
        // 复活甲：有关键单位时高价值
        if (eqDef.id === 'reviveArmor') v = hasKeyUnit ? 100 : 60;
        // 攻速装备：有高攻单位时高价值
        if (eqDef.id === 'eagleFeather') v = hasPhysDps ? 75 : 40;
        // 生命装备：有高生命单位时高价值
        if (eqDef.id === 'sweetSpring') v = hasHighLife ? 55 : 30;
        // 防御装备：劣势时价值更高
        if (["pureSky", "voidCloak", "amulet"].includes(eqDef.id)) {
            if (aiMasterMode === 'control' || aiMasterMode === 'defend') v += 12;
        }
        // 进攻装备：优势时价值更高
        if (["demonBlade", "bloodRing", "brokenSpine"].includes(eqDef.id)) {
            if (aiMasterMode === 'aggro' || aiMasterMode === 'race') v += 8;
        }
        return v;
    }
