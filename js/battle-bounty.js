// ========== 战斗·悬赏与连杀（从 battle-engine.js 拆分）==========
// grantBountyOnRemoval / resolveKillRewards：悬赏兑现/连杀计数/悬赏升级
// File: battle-engine.js
// Section: battle: removeUnit, applyDamage, performAttack
// Lines: 765-1586 (from original Dark Age Saga.html)

    // ========== ⚔️ 战斗引擎（攻击/伤害/死亡） ==========
    // ── 悬赏机制：悬赏单位被移除时，另一方获得对应费用 ──
    // opts.selfDestruct（自爆死亡，炸弹兵/火人）：单位杀死了自己，不是被敌方移除 → 不发赏金
    // 反噬下场（_stallRemoved）：v16.23 起按用户口径正常发放赏金（仍不算击杀归属）
    // 色欲者夺舍（_lustConverted）：v16.24 起被夺舍友方若有悬赏也正常发放赏金（不再在此抑制）
    function grantBountyOnRemoval(unit, opts) {
        const level = unit.bountyLevel || 0;
        if (level <= 0 || unit.isMirror) return;  // 无悬赏或镜像幽灵不发赏金
        if (opts && opts.selfDestruct) return;  // 自爆死亡=自杀，不产生击杀，也不发赏金
        const rewardSide = 1 - unit.side;
        const p = gameState.players[rewardSide];
        p.mana = Math.min(p.manaMax, p.mana + level);
        addLog(trText(`💰 悬赏兑现！${unit.cardName}（${level}级悬赏）被移除，${rewardSide === 0 ? "蓝方" : "红方"}获得 ${level} 费赏金！`, `💰 bounty collected! ${unit.cardName} ( ${level} -level bounty) was removed, ${rewardSide === 0 ? "蓝方" : "红方"} gains ${level} cost bounty!`));
        showToast(trText(`💰 悬赏 +${level}费`, `💰 bounty + ${level} cost`));
    }

    // ── 击杀奖励统一结算（伤害路径与秒杀路径共用）──
    // 暴食者回血增伤 / 血舞攻速 / 连杀计数 / 悬赏升级
    async function resolveKillRewards(source, victim) {
        // 镜像不是真实单位：被击杀不产生击杀归属/连杀/悬赏（镜像造成的伤害与击杀都归属本体，source 即本体）
        if (victim && victim.isMirror) return;
        // v16.90：助攻结算兜底——若 removeUnit 阶段缺少可用的击杀者 ID（例如旧调用只传 name/side），
        // 这里用 source 的 id 再判定一次；victim._assistSettled 保证同一击杀只结算一次。
        if (source && victim && !victim._assistSettled && typeof settleAssistOnKill === 'function') {
            try { settleAssistOnKill(source, victim, source.cardName); }
            catch (e) { console.error('助攻结算失败:', e); }
        }
        // 镜中人击杀刷新镜像持续时间
        if (source && source.cardName === "镜中人" && !source.isMirror) {
            const refreshMirror = getMirrorOf(source);
            if (refreshMirror) { refreshMirror.mirrorTurnsLeft = 3; addLog(trText(`🪞 击杀刷新镜像持续时间`, `🪞 kill refresh mirror duration`)); }
        }
        // 暴食者被动：击杀后回满血+永久物伤+1（禁疗则不回血，但仍增伤）
        if (source && source.cardName === "暴食者") {
            // v16.30：先增伤再写日志——原实现先打印 dmgValue 再 +1，日志里的「当前物伤」永远是旧值
            source.dmgValue += 1;
            if (!source.noHeal) {
                const gluttonBaseLife = (CARD_LIBRARY.find(c => c.name === source.cardName) || {}).life;
                source.life = source.maxLife || gluttonBaseLife || 4; // 回满（考虑甘泉/霜痕提升的生命上限；后备取卡牌定义基础生命）
                addLog(trText(`🍗 暴食者击杀敌方，生命回满，物伤永久+1（当前${source.dmgValue}）`, `🍗 Glutton kill enemy, HP fully restores, physical damage permanently +1 (current ${source.dmgValue} )`));
            } else {
                addLog(trText(`🍗 暴食者击杀敌方，但处于禁疗状态，无法回血（物伤永久+1，当前${source.dmgValue}）`, `🍗 Glutton kill enemy, but is in heal block state, cannot heal (physical damage permanently +1, now ${source.dmgValue} )`));
            }
            showToast(trText(`🍗 暴食者饱餐！物伤+1`, `🍗 Glutton feast! physical damage +1`));
        }
        // 血舞被动：击杀后攻速+1
        if (source && source.cardName === "血舞") {
            source.extraAttacks = (source.extraAttacks || 0) + 1;
            source.attacksLeftThisTurn = (source.attacksLeftThisTurn || 0) + 1;
            addLog(trText(`💃 血舞击杀敌方，攻速+1（当前额外攻速${source.extraAttacks}）`, `💃 Blood Dance kill enemy, Attack Count +1 (current extra Attack Count ${source.extraAttacks} )`));
            showToast(trText(`💃 血舞攻速+1`, `💃 Blood Dance Attack Count +1`));
        }
        // 剑客被动：击杀后攻击范围+1
        if (source && source.cardName === "剑客") {
            source.range += 1;
            addLog(trText(`🗡️ 剑客击杀敌方，攻击范围+1（当前范围${source.range}）`, `🗡️ Swordsman kill enemy, Attack Range +1 (current range ${source.range} )`));
            showToast(trText(`🗡️ 剑客范围+1（范围${source.range}）`, `🗡️ Swordsman range +1 (range ${source.range} )`));
        }
        // 连杀系统（秒杀/斩杀路径同样计入连杀与悬赏）
        // source.life 可能缺失（技能/机制伤害如金牛座天罚/琴女/天鹅座哀歌/雷兵地雷的 src 只带 id）；从 gameState 反查击杀者是否存活
        const killerAlive = source && source.id !== undefined
            ? (gameState.units.some(u => u.id === source.id && u.life > 0) || (source.life !== undefined && source.life > 0))
            : false;
        // v19.10：ks 提升到块外——下方成就记账要读「当前击杀单位」的连杀数；
        // 原实现 let ks 在 if 块内，块外 typeof ks 恒为 undefined，ctx.streak 永远记 0。
        let ks = null;
        if (source && source.id !== undefined && killerAlive) {
            ks = gameState.killStreakMap[source.id];
            if (ks && ks.unitName === source.cardName) {
                ks.count++;
            } else {
                ks = { count: 1, unitName: source.cardName };
                gameState.killStreakMap[source.id] = ks;
            }
            if (ks.count >= 2) showKillStreak(ks.unitName, ks.count, source.side);
            // v19.2：个人时刻——记录单局最高连杀（只记账，不参与悬赏/结算）
            try {
                const _s = gameState.matchStats;
                const _side = (source.side === 1) ? 1 : 0;
                if (_s) {
                    if (!_s.maxKillStreak) _s.maxKillStreak = {0: 0, 1: 0};
                    if (!_s.maxKillStreakName) _s.maxKillStreakName = {0: '', 1: ''};
                    if (ks.count > (_s.maxKillStreak[_side] || 0)) {
                        _s.maxKillStreak[_side] = ks.count;
                        _s.maxKillStreakName[_side] = ks.unitName;
                    }
                }
            } catch (e) { /* 记账失败不影响击杀结算 */ }
            // ── 悬赏机制：3/5/7/9 连杀进入 1/2/3/4 级悬赏状态 ──
            const bountyForStreak = ks.count >= 9 ? 4 : ks.count >= 7 ? 3 : ks.count >= 5 ? 2 : ks.count >= 3 ? 1 : 0;
            // 悬赏等级写回真实单位（source 可能是临时对象——天龙座龙焰等机制伤害的 src 只带 id；通过 id 反查 gameState.units 里的本体）
            const realKiller = source.id !== undefined ? gameState.units.find(u => u.id === source.id) : null;
            const killerRef = realKiller || source;
            if (bountyForStreak > (killerRef.bountyLevel || 0)) {
                killerRef.bountyLevel = bountyForStreak;
                addLog(trText(`💰 悬赏！${killerRef.cardName} 达成 ${ks.count} 连杀，进入 ${bountyForStreak} 级悬赏状态！`, `💰 bounty! ${killerRef.cardName} achieved ${ks.count} kill streak, enters ${bountyForStreak} -level bounty state!`));
                showToast(trText(`💰 悬赏 ${bountyForStreak} 级`, `💰 bounty ${bountyForStreak} -level`));
                renderUI();
            }
        }
        // v19.13：标枪手「击杀后本回合普攻次数刷新」统一放在击杀奖励入口，
        // 普攻 / 突刺 / AOE 多杀都生效；不再只在突刺技能内部刷新（此前普攻击杀不刷新）。
        if (source && source.cardName === "标枪手" && source.id !== undefined) {
            const realSpearman = gameState.units.find(u => u.id === source.id && u.life > 0);
            if (realSpearman) {
                const beforeAttacks = realSpearman.attacksLeftThisTurn || 0;
                const refreshVal = 1 + (realSpearman.extraAttacks || 0) + (realSpearman.riluoPlaced ? 1 : 0);
                if (refreshVal > beforeAttacks) {
                    realSpearman.attacksLeftThisTurn = refreshVal;
                    addLog(trText(`🔱 ${realSpearman.cardName} 击杀敌人，攻击次数刷新至 ${refreshVal}！`, `🔱 ${realSpearman.cardName} kill enemy, attack times refreshed to ${refreshVal} !`));
                    showToast(trText(`🔱 击杀刷新攻击！`, `🔱 kill refresh attack!`));
                }
            }
        }
        // v19.3：击杀成就记账（在连杀计数更新后调用，保证五杀/十杀当杀即解锁）。
        // 标记由 removeUnit 写在死者对象上；没有真实击杀归属（自爆/反噬/镜像）时不会到这里。
        try {
            const _flags = victim && victim._experienceKillFlags;
            if (_flags && typeof experienceRegisterKill === 'function') {
                experienceRegisterKill({
                    side: _flags.killerSide,
                    killerName: _flags.killerName || (source && source.cardName) || '',
                    victimName: _flags.victimName || (victim && victim.cardName) || '',
                    execute: !!_flags.execute,
                    firstBlood: !!_flags.firstBlood,
                    // v19.6/v19.10：用「当前击杀单位」的连杀数（ks.count），而非阵营历史最高，保证角色连杀/连杀高手口径正确
                    streak: (ks && ks.count) || 0,
                    // v19.6 东风破：本回合击杀数 / 回合开始时敌方在场数
                    turnKills: (gameState.matchStats && gameState.matchStats.turnKills
                        && gameState.matchStats.turnKills[_flags.killerSide]) || 0,
                    enemyAtStart: (gameState.matchStats && gameState.matchStats.enemyAtTurnStart
                        && gameState.matchStats.enemyAtTurnStart[_flags.killerSide]) || 0
                });
            }
        } catch (e) { /* 体验层记账失败不影响击杀奖励 */ }
    }
