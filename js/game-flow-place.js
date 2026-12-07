// ========== 放置与复活（从 game-flow.js 拆分）==========
// placeUnit / releaseMotorcyclist / releaseBlazeArcher / releaseQinmo / checkPiscesLeave / revivePhoenixUnits / firemanColumnCleanse
    async function placeUnit(side, card, row, col, cardIndex) {
        if (side !== gameState.turn) { showToast(trText("不是你的回合", 'Not your turn')); return false; }
        // 新手教程：仅当前步骤允许放置时才放行
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('place')) { tutorialBlock('放置单位'); return false; }
        // 新手教程：放置步骤同时锁定「指定单位 + 指定格子」，两者任一不符都拒绝（不扣费/不上场）
        if (typeof tutorialValidatePlacement === 'function') {
            const tc = tutorialValidatePlacement(card, row, col);
            if (!tc.ok) {
                showToast(trText(tc.reason, tc.reasonEn || tc.reason));
                return false;
            }
        }
        if (card.name === "护盾") { showToast(trText(`护盾只能在手牌中发挥作用，不能放置到棋盘`, `shield can only at hand take effect, cannot place onto board`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        if (card.name === "无中生有") { showToast(trText(`无中生有不能放置到场上，请在手中使用`, `Out of Thin Air cannot place onto on board, please from your hand use`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        if (card.name === "鼠疫") { showToast(trText(`鼠疫不能放置到场上，请在手中使用`, `Plague cannot place onto on board, please from your hand use`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        if (card.name === "军营" || card.name === "天龙座") {
            const castleRow = getOwnCastleRow(side);
            const belowCastleRow = castleRow + getForwardDelta(side);
            if (row !== castleRow && row !== belowCastleRow) { showToast(trText(`${card.name === "军营" ? "军营" : "天龙座"}只能放置在己方城池（${ROW_NAMES[castleRow]}）或城下（${ROW_NAMES[belowCastleRow]}）`, `${card.name === "军营" ? "Barracks" : "Tianlong"} can only place at your castle ( ${ROW_NAMES[castleRow]} ) or gate ( ${ROW_NAMES[belowCastleRow]} )`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        } else if (card.name === "稻草人") {
            const castleRow = getOwnCastleRow(side);
            const belowCastleRow = castleRow + getForwardDelta(side);
            if (row !== castleRow && row !== belowCastleRow && row !== 2) { showToast(trText(`稻草人只能放置在己方城池（${ROW_NAMES[castleRow]}）、城下（${ROW_NAMES[belowCastleRow]}）或中线上`, `Scarecrow can only place at your castle ( ${ROW_NAMES[castleRow]} ), gate ( ${ROW_NAMES[belowCastleRow]} ) or Mid Line on`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        } else {
            const isNearBarracks = gameState.units.some(u => u.side === side && u.cardName === "军营" && u.life > 0 && Math.abs(u.row - row) <= 1 && Math.abs(u.col - col) <= 1);
            const enemyCastleRow = side === SIDE_PLAYER0 ? 0 : 4;
            const isEnemyCastleRow = row === enemyCastleRow;
            const canPlaceAtGate = card.roguelikeCastlePlacement && row === getOwnCastleRow(side) + getForwardDelta(side);
            if (row !== getOwnCastleRow(side) && !canPlaceAtGate && (!isNearBarracks || isEnemyCastleRow)) { showToast(trText(`只能在你方的城池行（${ROW_NAMES[getOwnCastleRow(side)]}）或军营周围放置，不可在敌方城池行放置`, `can only at your side of castle row ( ${ROW_NAMES[getOwnCastleRow(side)]} ) or Barracks around place, cannot at enemy castle row place`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        }
        if (card.disabled) { showToast(trText(`此手牌已被禁卫禁用，无法放置`, `this hand already Royal Guard disabled, cannot place`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        let cost = card.cost;
        if (card.name === "狂战士") {
            const enemyCount = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror).length;  // 镜像/尸体不算敌方单位
            let finalLife = card.life + enemyCount;
            if (finalLife >= 5) cost = 2;
        }
        // 国王征税修正
        cost = Math.max(0, cost + (gameState.kingCostMod[side] || 0));
        if (!infiniteManaEnabled && gameState.players[side].mana < cost) { showToast(trText(`费用不足，需要 ${cost}`, `not enough mana, needs ${cost}`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        // 目标格里的敌方单位若「可与己方重合」（刀魔/掠影/影舞姬/镜中人/机车党/游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/双鱼座/被驮友方），不构成占格冲突
        // v16.31：改走唯一实现 canUnitOverlapEnemy（并排除镜像幽灵/待复活尸体），与 tryMoveUnit/拉拽/瞬移同口径
        const canOverlapEnemy = canUnitOverlapEnemy;
        const hasEnemy = gameState.units.some(u => u.row === row && u.col === col && u.side !== side && u.life > 0 && !u.isMirror && !u.pendingRevive && !canOverlapEnemy(u));
        const canPlaceOnEnemy = canCardOverlapEnemy(card.name);
        if (hasEnemy && !canPlaceOnEnemy) { showToast(trText(`格子有敌方单位，无法放置`, `tile has enemy unit, cannot place`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        if (card.name !== "镜中人" && !canAddUnit(row, col, side)) { showToast(trText(`该格子我方已满`, `that tile is full`)); gameState.selectedCardIdx = -1; renderUI(); return false; }
        // 嫉妒者：场上除嫉妒者外必须有可参考单位（最高血源 + 最高攻源）才能放置
        if (card.name === "嫉妒者") {
            const refPool = gameState.units.filter(u => u.life > 0 && u.cardName !== "嫉妒者" && !u.isMirror);
            if (refPool.length === 0) {
                showToast(trText(`嫉妒者：场上没有可参考的单位，无法放置`, `Jealous One: no reference unit on the field, cannot place`));
                gameState.selectedCardIdx = -1;
                renderUI();
                return false;
            }
        }
        if (!infiniteManaEnabled) gameState.players[side].mana -= (cost);
        statAdd(side, 'energySpent', cost);
        const newUnit = {
            id: createUnitId(),
            cardName: card.name, side: side, row: row, col: col, life: card.life, maxLife: card.life,
            dmgType: card.dmgType, dmgValue: card.dmgValue, range: card.range,
            speed: card.speed,
            moved: false, firstAttackBonus: (card.name === "士兵"),
            bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
            skillCooldown: 0, tempAttackBonus: 0, skillUsedThisTurn: false,
            isCharging: false, chargeTargetId: null, stun: 0,
            nextAttackBonus: 0, chargeIsBase: false, chargeBaseSide: null,
            superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
            knightSkillUsed: false,
            halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false,
            movesLeftThisTurn: Math.round(card.speed * 100) / 100,
            roguelikeFreeMove: !!card.roguelikeFreeMove,
            roguelikeCastlePlacement: !!card.roguelikeCastlePlacement,
            displacedByAllySkillThisTurn: false,
            silenced: 0,
            transformUsed: false,
            isSweepCharging: false,
            hornRecoveryTurns: 0,
            hornPendingHeal: 0,
            shieldValue: (card.name === "白羊座" ? 2 : 0),  // 白羊座出场自带2点护盾（初始；recalc 后 = native + external）
            nativeShieldValue: (card.name === "白羊座" ? 2 : 0),  // 自带护盾（白羊座2点，absorbUnitShield 消耗此字段）
            externalShieldSources: {},
            bountyLevel: 0, // 悬赏等级：0=无悬赏，1-4=悬赏状态（3/5/7/9连杀进入），被移除时对方获得对应费
            absoluteImmunityTurns: 0,
            stallStacks: 0, stallTurns: 0, greedySelfUsed: false, greedyTransferUsed: false,  // 强欲者：反噬层数/持续回合/两技能每回合限用
            lazyCharge: 0, lazyActedThisTurn: false,  // 懒惰者：蓄力法伤层数/本回合已行动标记
            angryRefreshCountThisTurn: 0,  // 愤怒者：本回合刷新次数
            reviveTimesLeft: 0,
            extraAttacks: (card.extraAttacks || 0),
            attacksLeftThisTurn: 0,
            weakenedEnemies: [],
            eagleEyeTargets: [],
            eagleEyeTurns: 0, // 致盲剩余回合（须显式初始化，避免 undefined 与 <= 比较出错）
            windSkillUsed: false,
            cupidPair: null, // 共生死绑定：{ partnerId, partnerSide }
            cupidUseCount: 0, // 技能使用次数（最多2次）
            shaLinBindTurn: 0, // 定身剩余回合
            shaLinBindRow: -1, // 定身锁定行
            shaLinBindCol: -1, // 定身锁定列
            shaLinUseCount: 0,
            zhongyiHealUsed: false,
            bladeDemonAttackCount: 0,  // 刀魔：每4次普攻触发被动
            bladeDemonSkillUsed: false, // 刀魔：技能一次性使用标记（被动可恢复）
            yanSunKillCount: 0,  // 燕隼：本回合击杀奖励触发次数（攻击+1，每回合上限2）
            feijiBonusGiven: 0,
            feizheBonusGiven: 0,
            flagBearerProtectTurn: 0,
            witchProtectReduce: 0, witchProtectorId: null,
            plagueInfected: false,
            plagueOwnerSide: null,
            bartenderUseCount: 0,
            drunkardInvincibleUsed: false,
            spearmanCharges: 0,
            braceActive: false,
            braceShield: 0,
            counterBonus: 0,
            counterUseCount: 0,
            fireGodBuffTurns: 0,
            fireGodSkillUsed: false,
            roseOathTurns: 0,  // 蔷薇·盟誓剩余小回合（v16.83：7 小回合；>0 时减伤/物伤+1/普攻回血生效）
            sagittariusBonus: 0, sagittariusAttackedLastTurn: false,  // 射手座连射蓄势
            gunnerBonus: 0, gunnerAttackedLastTurn: false,  // 炮手炮击蓄势（上回合攻击过则本回合伤害+1，上限+4）
            scorpioStung: false, scorpioStungSide: -1, scorpioStungById: null,  // 天蝎座蝎毒标记（ById=施加者的真实单位 id，用于连杀/击杀归属）
            dragonFlame: false,  // 天龙座龙焰标记（永久）
            swanForm: "white", swanSwitchUsedThisTurn: false, swanFormSkillUsedThisTurn: false,  // 天鹅座形态（白天鹅/黑天鹅）+ 每回合使用标记
            fanCooldown: 0,
            kickCooldown: 0,
            mirrorId: null,
            mirrorSkillUsed: false,
            mirrorSwappedThisTurn: false,
            hephaestusUseCount: 0,
            riluoPlaced: false,
            riluoRow: -1,
            riluoCol: -1,
            riluoReleaseCount: 3,
            equipmentId: null, // 装备系统：当前穿戴的装备ID
            weaponSmithBoosted: false,      // 当前是否正被武器商加持（UI ⚙️ 状态）
            weaponSmithBuffedThisTurn: false, // v16.62：本回合是否已吃过武器商加成（每单位每回合仅一次）
            motCharging: false, // 机车党：蓄力中
            motChargeTurns: 0,  // 机车党：已蓄力回合数（1-3）
            motReleaseTurn: false, // 机车党：蓄力完成的我方回合（不能再蓄力）
            blazeCharging: false, // 炽炎射手：蓄力中
            blazeChargeTurns: 0,  // 炽炎射手：已蓄力回合数（1-3）
            blazeReleaseTurn: false, // 炽炎射手：蓄力完成的我方回合（不能再蓄力）
            blazeBonusDmg: 0, // 炽炎射手：蓄力释放回合的法伤加成
            qinmoCharging: false, // 琴魔：蓄力中
            qinmoTargetRow: -1, // 琴魔：目标横行
            qinmoReleaseTurn: false, // 琴魔：蓄力完成的我方回合（不能再蓄力或攻击）
            windGirlEnergy: 0, // 风女：能量（0~3，跨回合保存）
            windGirlSkillUsedThisTurn: false, // 风女：本回合已用技能
            windGirlFreeMoveAvailable: false, // 风女：攻击后可自由移动
            windGirlFreeMoveUsed: false, // 风女：本回合已用自由移动
        };
        if (card.name === "枷锁猎手") {
            newUnit.shieldValue = 2;
            newUnit.nativeShieldValue = 2;
            addLog(trText(`${newUnit.cardName} 出场，获得 2 点自带护盾！`, `${newUnit.cardName} on deploy, gains 2 innate shield!`));
            showToast(trText(`🔒 ${newUnit.cardName} 获得2点护盾`, `🔒 ${newUnit.cardName} gains 2 shield`));
        }
        if (card.name === "猫") {
            newUnit.reviveTimesLeft = 8;
            addLog(trText(`${newUnit.cardName} 出场，还有 ${newUnit.reviveTimesLeft} 次复活机会！`, `${newUnit.cardName} on deploy, also ${newUnit.reviveTimesLeft} times revive chance!`));
        }
        if (card.name === "狂战士") {
            const enemyCount = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror).length;  // 镜像/尸体不算敌方单位
            newUnit.maxLife = card.life + enemyCount; // 出场时生命即为最大生命
            newUnit.life = newUnit.maxLife;
            addLog(trText(`狂战士登场，敌方单位 ${enemyCount} 个，生命+${enemyCount}，当前生命 ${newUnit.life}`, `Berserker deploy, enemy unit ${enemyCount} , HP + ${enemyCount} , current HP ${newUnit.life}`));
        }
        // 嫉妒者：复制全场（排除嫉妒者）最大生命最高单位的最大生命为初始生命、复制最高攻击单位的攻击值为初始法伤（上限4、可为0）——固定复制，出场定死
        if (card.name === "嫉妒者") {
            const jealRef = gameState.units.filter(u => u.life > 0 && u.cardName !== "嫉妒者" && !u.isMirror);
            let hpSrc = null, atkSrc = null;
            for (const u of jealRef) { if (!hpSrc || (u.maxLife || u.life) > (hpSrc.maxLife || hpSrc.life)) hpSrc = u; if (!atkSrc || (u.dmgValue || 0) > (atkSrc.dmgValue || 0)) atkSrc = u; }
            if (hpSrc) {
                newUnit.maxLife = hpSrc.maxLife || hpSrc.life;
                newUnit.life = newUnit.maxLife;
            }
            if (atkSrc) {
                newUnit.dmgValue = Math.min(4, atkSrc.dmgValue || 0);  // 法伤复制上限4，如实可为0
            }
            addLog(trText(`嫉妒者登场：复制${hpSrc ? hpSrc.cardName + ' 的最大生命' + newUnit.maxLife : ''}${hpSrc && atkSrc ? '、' : ''}${atkSrc ? atkSrc.cardName + ' 的攻击' + newUnit.dmgValue : ''}`, `Jealous One deploys: copies${hpSrc ? ' max HP ' + newUnit.maxLife + ' from ' + hpSrc.cardName : ''}${hpSrc && atkSrc ? ', ' : ''}${atkSrc ? ' attack ' + newUnit.dmgValue + ' from ' + atkSrc.cardName : ''}`));
        }
        // ── 装备系统：初始化装备相关字段 ──
        initUnitEquipmentFields(newUnit);
        // 卡池来源标记：从手牌打出的牌＝来自卡池（测试卡带 _fromTestPanel → 不回池；`_fromWuzhong` 仅为旧数据兼容，
        // v11.60 起「无中生有」只从卡池抽牌、不再凭空生成牌）——这些生成的牌不属于卡池，死亡时不回池，
        // 保证「卡池牌只会在 手牌/预牌堆/场上/卡池 之间流转」
        newUnit._fromPool = !card._fromWuzhong && !card._fromTestPanel;
        // 「怎么出卡池就怎么回卡池」：记录从卡池取出时的原始卡（卡名 + 全部属性）；
        // 之后即便变形（奴隶）/同化/被转化，死亡时也按这张原卡回池
        newUnit._poolCard = { ...card };
        delete newUnit._poolCard._fromTestPanel;
        delete newUnit._poolCard._fromWuzhong;
        delete newUnit._poolCard._fromPool;
        delete newUnit._poolCard._poolCard;
        newUnit._poolCard.disabled = false;
        newUnit._poolCard.disabledBy = null;
        newUnit._poolCard.disabledTurns = 0;
        gameState.units.push(newUnit);
        // v17.88：新放置的敌方单位要继承当前狂暴层数（此前只有 addUnit/龙兵/色欲者等路径应用）
        if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(newUnit);
        // 武器商被动：若放置的就是武器商，立即给同格友方翻倍剩余攻击次数
        // v16.62：每单位每回合只能加成一次——本回合已加持过的友好只恢复图标，不再 ×2
        if (newUnit.cardName === "武器商" && side === gameState.turn) {
            const sameCellFriends = gameState.units.filter(x => x.side === side && x.row === row && x.col === col && x.life > 0 && x.cardName !== "武器商" && x.id !== newUnit.id);
            for (let friend of sameCellFriends) {
                friend.weaponSmithBoosted = true;
                if (friend.weaponSmithBuffedThisTurn) continue;  // 本回合已加持过，不重复翻倍
                friend.attacksLeftThisTurn = (friend.attacksLeftThisTurn || 0) * 2;
                friend.weaponSmithBuffedThisTurn = true;
                addLog(trText(`${friend.cardName} 受武器商加持，攻速×2！（本回合${friend.attacksLeftThisTurn}次攻击）`, `${friend.cardName} boosted by the Arms Dealer, Attack Count ×2! (this turn: ${friend.attacksLeftThisTurn} attacks)`));
                // 助攻埋点（被动增益）：武器商实际给出攻速加成
                if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', newUnit, friend);
            }
        }
        // 新放置的单位：如果是当前回合方，初始化本回合攻击次数（必须在骷髅分裂之前，确保副本继承正确的攻击次数）
        if (side === gameState.turn) {
            newUnit.attacksLeftThisTurn = 1 + (newUnit.extraAttacks || 0);
        }
        // 骷髅放置：目标格生成两只，同行另外两格各一只
        if (card.name === "骷髅") {
            addLog(trText(`💀 骷髅分裂放置！`, `💀 Skeleton split place!`));
            // 目标格再生成一只（如果未满）
            if (canAddUnit(row, col, side)) {
                const skel2 = {...newUnit, id: createUnitId(), cardName: "骷髅", attacksLeftThisTurn: newUnit.attacksLeftThisTurn, moved: false, _fromPool: false};  // 分裂出的骷髅不是卡池牌
                addUnit(skel2);
                addLog(trText(`  目标格生成额外骷髅`, `target tile spawns extra Skeleton`));
            } else {
                addLog(trText(`  目标格已满，无法生成额外骷髅`, `target tile is full, cannot spawn extra Skeleton`));
            }
            // 同行另外两格各生成一只
            for (let c = 0; c <= 2; c++) {
                if (c === col) continue;
                // v16.44：敌方双鱼座可与我方重合，不阻挡分裂生成；其它敌方仍阻挡
                const hasEnemy = hasBlockingEnemyAt(row, c, side, null);
                if (hasEnemy) {
                    addLog(trText(`  ${ROW_NAMES[row]}${COLS[c]} 有敌方单位，无法生成`, `${ROW_NAMES[row]} ${COLS[c]} has enemy unit, cannot spawn`));
                    continue;
                }
                if (!canAddUnit(row, c, side)) {
                    addLog(trText(`  ${ROW_NAMES[row]}${COLS[c]} 已满，无法生成`, `${ROW_NAMES[row]} ${COLS[c]} is full, cannot spawn`));
                    continue;
                }
                const skel = {...newUnit, id: createUnitId(), cardName: "骷髅", col: c, attacksLeftThisTurn: newUnit.attacksLeftThisTurn, moved: false, _fromPool: false};  // 分裂出的骷髅不是卡池牌
                addUnit(skel);
                addLog(trText(`  ${ROW_NAMES[row]}${COLS[c]} 生成一只骷髅`, `${ROW_NAMES[row]} ${COLS[c]} spawns one Skeleton`));
            }
        }
        // 武器商被动：新放置的单位若与武器商同格，翻倍剩余攻击次数（v16.62：每单位每回合仅一次）
        if (newUnit.side === gameState.turn && newUnit.cardName !== "武器商") {
            const sameCellSmith = gameState.units.filter(x => x.side === side && x.row === row && x.col === col && x.cardName === "武器商" && x.life > 0);
            if (sameCellSmith.length > 0) {
                newUnit.weaponSmithBoosted = true;
                if (!newUnit.weaponSmithBuffedThisTurn) {
                    newUnit.attacksLeftThisTurn = (newUnit.attacksLeftThisTurn || 0) * 2;
                    newUnit.weaponSmithBuffedThisTurn = true;
                    addLog(trText(`${newUnit.cardName} 受武器商加持，攻速×2！（本回合${newUnit.attacksLeftThisTurn}次攻击）`, `${newUnit.cardName} boosted by the Arms Dealer, Attack Count ×2! (this turn: ${newUnit.attacksLeftThisTurn} attacks)`));
                    // 助攻埋点（被动增益）：武器商实际给出攻速加成
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', sameCellSmith[0], newUnit);
                }
            }
        }
        gameState.players[side].hand.splice(cardIndex, 1);
        statAdd(side, 'cardsPlayed', 1);  // v16.54：出牌数在「成功从手牌放置」时记一次，分裂/派生不重复计
        // 测试模式卡标记传递：从手牌变为单位时继承 _fromTestPanel
        if (card._fromTestPanel) newUnit._fromTestPanel = true;
        // 检查是否放入定身格
        applyShaLinCellBinding(newUnit);
        // v18.57：放置行补费用结果（消耗/剩余或无限费），复盘时能直接看出每回合的费用去向。
        const placeManaText = infiniteManaEnabled ? '无限费' : `消耗 ${cost} 费，余 ${gameState.players[side].mana} 费`;
        addLog(trText(`放置 ${card.name} 于 ${ROW_NAMES[row]}${COLS[col]}（${placeManaText}）`, `place ${card.name} at ${ROW_NAMES[row]} ${COLS[col]} (${placeManaText})`));
        showToast(trText(`✅ 召唤 ${card.name}`, `✅ summon ${card.name}`));
        if (typeof playSfx === 'function') playSfx('place');
        if (card.name === "净化师") { purifyAllFriendly(side); }
        // 火人放置立即生效：同列友方被控制的单位立刻解控（不必等下一回合；与回合开始兜底同逻辑）
        if (card.name === "火人") { firemanColumnCleanse(true); }
        // 双鱼座放置立即检查：若场上无其他友方（不包括其他双鱼座）则当场下场（修复：原来要到下个回合开始才被移除）
        await checkPiscesLeave();
        gameState.selectedCardIdx = -1;
        renderUI();
        return true;
    }

    // 机车党：释放蓄力，本回合移速 +3*蓄力回合数（仅本回合有效）
    function releaseMotorcyclist(u) {
        const bonus = 3 * (u.motChargeTurns || 0);
        u.motCharging = false;
        u.motChargeTurns = 0;
        u.motReleaseTurn = true;
        u.movesLeftThisTurn = Math.round(u.speed * 100) / 100 + bonus;
        u.moved = false;
        addLog(trText(`🏍️ ${u.cardName} 蓄力完成！本回合移速+${bonus}（总移速${parseFloat(u.movesLeftThisTurn.toFixed(2))}）`, `🏍️ ${u.cardName} charge complete! this turn Speed + ${bonus} (total Speed ${parseFloat(u.movesLeftThisTurn.toFixed(2))} )`));
        showToast(trText(`🏍️ 蓄力释放！移速+${bonus}`, `🏍️ charge casts! Speed + ${bonus}`));
    }

    // 炽炎射手：释放蓄力，本回合攻速+蓄力回合数，每次攻击+法伤加成（仅本回合有效）
    function releaseBlazeArcher(u) {
        const turns = u.blazeChargeTurns || 0;
        const atkBonus = turns;
        const dmgBonus = turns >= 2 ? 1 : 0;
        u.blazeCharging = false;
        u.blazeChargeTurns = 0;
        u.blazeReleaseTurn = true;
        u.blazeBonusDmg = dmgBonus;
        u.attacksLeftThisTurn = 1 + atkBonus;
        addLog(trText(`🔥 ${u.cardName} 蓄力完成！本回合攻速+${atkBonus}（共${1 + atkBonus}次），每次攻击+${dmgBonus}法伤`, `🔥 ${u.cardName} charge complete! This turn Attack Count +${atkBonus} (total ${1 + atkBonus}), each attack +${dmgBonus} magic damage`));
        showToast(trText(`🔥 蓄力释放！攻速+${atkBonus}，法伤+${dmgBonus}`, `🔥 charge casts! Attack Count + ${atkBonus} , magic damage + ${dmgBonus}`));
    }

    // 琴魔：释放蓄力，对目标横行所有敌人造成3点法伤（蓄力完成回合不能攻击）
    async function releaseQinmo(u) {
        const targetRow = u.qinmoTargetRow;
        u.qinmoCharging = false;
        u.qinmoReleaseTurn = true;
        u.attacksLeftThisTurn = 0;
        const targets = gameState.units.filter(t => t.side !== u.side && t.life > 0 && t.row === targetRow);
        addLog(trText(`🎵 ${u.cardName} 蓄力完成！对${ROW_NAMES[targetRow]}所有敌人造成3点法伤！`, `🎵 ${u.cardName} charge complete! to ${ROW_NAMES[targetRow]} all enemies deals 3 magic damage!`));
        for (const t of targets) {
            const qinSrc = { cardName: u.cardName, side: u.side, dmgType: "🔮", id: u.id, fromSkill: true };
            await applyDamageWithSource(t, 3, qinSrc, false, "🔮");
        }
        u.qinmoTargetRow = -1;
        showToast(trText(`🎵 蓄力释放！对${ROW_NAMES[targetRow]}造成3点法伤`, `🎵 charge casts! to ${ROW_NAMES[targetRow]} deals 3 magic damage`));
    }

    // 双鱼座：场上无其他友方（不包括其他双鱼座/镜像幽灵）时下场——供 removeUnit/placeUnit/startTurn 调用
    // 「其他友方」只认真实非双鱼单位：其他双鱼座不能作为双鱼座存留的依据
    let _checkingPiscesLeave = false;
    function hasNonPiscesAlly(unit) {
        return gameState.units.some(x =>
            x.side === unit.side && x.life > 0 && x.id !== unit.id &&
            x.cardName !== "双鱼座" && !x.isMirror
        );
    }
    async function checkPiscesLeave() {
        // 防重入：removeUnit 末尾也会调用本函数，避免多个双鱼座连续下场时重复日志/toast
        if (_checkingPiscesLeave) return;
        _checkingPiscesLeave = true;
        try {
            let removed = false;
            for (let u of [...gameState.units]) if (u.cardName === "双鱼座" && u.life > 0 && !u.isMirror) {
                if (!hasNonPiscesAlly(u)) {
                    addLog(trText(`🌊 ${u.cardName} 场上无其他友方，下场`, `🌊 ${u.cardName} no other allies on board, leaves`));
                    showToast(trText(`🌊 ${u.cardName} 下场`, `🌊 ${u.cardName} leaves`));
                    await removeUnit(u.id, u.row, u.col, u.side);
                    removed = true;
                }
            }
            // 双鱼座已移除：立即刷新界面，避免视觉延迟（友方死亡瞬间双鱼立即消失）
            if (removed) renderUI();
        } finally {
            _checkingPiscesLeave = false;
        }
    }

    // 凤凰座涅槃：下个我方回合开始时，把死亡时记录在 phoenixPending 的凤凰座按所在竖列在己方城池复活（城池已满也可复活=突破同格上限；保留装备，其余状态重置）
    function revivePhoenixUnits(side) {
        if (!gameState.phoenixPending || gameState.phoenixPending.length === 0) return;
        const castleRow = getOwnCastleRow(side);
        const toRevive = gameState.phoenixPending.filter(p => p.side === side);
        if (toRevive.length === 0) return;
        gameState.phoenixPending = gameState.phoenixPending.filter(p => p.side !== side);
        for (const p of toRevive) {
            const cardDef = CARD_LIBRARY.find(c => c.name === "凤凰座");
            if (!cardDef) continue;
            const newUnit = {
                id: createUnitId(),
                cardName: "凤凰座", side: side, row: castleRow, col: p.col, life: cardDef.life, maxLife: cardDef.life,
                dmgType: cardDef.dmgType, dmgValue: cardDef.dmgValue, range: cardDef.range, movement: cardDef.speed, speed: cardDef.speed,
                moved: false, firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
                tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null, skillCooldown: 0, stun: 0,
                nextAttackBonus: 0, superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
                knightSkillUsed: false, halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false, movesLeftThisTurn: Math.round(cardDef.speed * 100) / 100, displacedByAllySkillThisTurn: false,
                silenced: 0, transformUsed: false, isSweepCharging: false, hornRecoveryTurns: 0, hornPendingHeal: 0,
                shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {},
                bountyLevel: 0, reviveTimesLeft: 0, extraAttacks: cardDef.extraAttacks || 0, attacksLeftThisTurn: 0,
                weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0, windSkillUsed: false,
                cupidPair: null, cupidUseCount: 0, shaLinBindTurn: 0, shaLinBindRow: -1, shaLinBindCol: -1, shaLinUseCount: 0, zhongyiHealUsed: false,
                feijiBonusGiven: 0, feizheBonusGiven: 0, flagBearerProtectTurn: 0, witchProtectReduce: 0, witchProtectorId: null,
                plagueInfected: false, plagueOwnerSide: null, bartenderUseCount: 0, drunkardInvincibleUsed: false, absoluteImmunityTurns: 0,
                equipmentId: p.equipmentId  // 保留死亡前装备（onUnitDeathEquipmentCleanup 已把 equipmentId 记录到 _phoenixEquipmentId）
            };
            // v16.91：涅槃复活沿用死亡前记录的助攻身份（连续涅槃时取复活链最初 ID）
            if (typeof inheritAssistLineage === 'function') {
                inheritAssistLineage(newUnit, { id: p.id, _assistLineageId: p.assistLineageId });
            }
            gameState.units.push(newUnit);
            // v17.88：复活生成的敌方单位同样继承当前狂暴层数
            if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(newUnit);
            if (p.fromTestPanel) newUnit._fromTestPanel = true;  // 测试标记传播：测试凤凰座涅槃复活仍带测试标记
            newUnit._fromPool = p.fromPool !== false;           // 卡池来源标记传播（凤凰座涅槃复活仍是同一张卡池牌）
            newUnit._poolCard = p.poolCard || null;            // 原始卡传播：怎么出卡池就怎么回卡池
            if (gameState.mode === 'roguelike' && p.poolCard?.instanceId) {
                newUnit.life = newUnit.maxLife = p.poolCard.life;
                newUnit.dmgValue = p.poolCard.dmgValue;
                // v17.88：涅槃复活保留攻击次数/速度/自由移动等附魔派生字段
                if (typeof roguelikeApplyAffixToUnit === 'function') roguelikeApplyAffixToUnit(newUnit, p.poolCard);
            }
            // 复活后重新应用永久装备效果（如霜痕 +1 生命/生命上限、其他 buffsMaxLife 装备）——否则复活出的凤凰座带装备 id 但缺失装备加成
            if (p.equipmentId && typeof getEquipmentDef === 'function') {
                const eqDef = getEquipmentDef(p.equipmentId);
                if (eqDef && eqDef.triggerType === 'permanent' && typeof eqDef.apply === 'function') eqDef.apply(newUnit);
            }
            addLog(trText(`🔥 凤凰座 在己方城池${COLS[p.col]}列复活！`, `🔥 Phoenix revives in your castle ${COLS[p.col]} column!`));
            showToast(trText(`🔥 凤凰座复活`, `🔥 Phoenix revives`));
        }
        renderUI();
    }

    // 火人本列友方免疫控制（包括自身）：清除同列友方已有控制（放置/回合开始共用，避免放置火人后解控要等下一回合）
    // restoreAction=true（放置路径）：本回合已因眩晕被 startTurn 封锁行动时，同步恢复攻击/技能/移动显示；
    // 回合开始路径不传，交给紧随其后的 startTurn 统一刷新行动次数，避免重复恢复。
    function firemanColumnCleanse(restoreAction = false) {
        for (let fm of gameState.units) if (fm.cardName === "火人" && fm.life > 0) {
            for (let f of gameState.units) if (f.side === fm.side && f.col === fm.col) {
                let cleared = [];
                if (f.stun > 0) {
                    f.stun = 0; f.stunnedBy = null; cleared.push('眩晕');
                    if (restoreAction) restoreActionsAfterStunCleanse(f);
                }
                if (f.eagleEyeTurns > 0) { f.eagleEyeTurns = 0; cleared.push('致盲'); }
                if (f.silenced > 0) { f.silenced = 0; cleared.push('沉默'); }
                if (f.shaLinBindTurn > 0) { f.shaLinBindTurn = 0; f.shaLinBindRow = -1; f.shaLinBindCol = -1; cleared.push('定身'); }
                if (f.weakenedTurns > 0) { f.weakenedTurns = 0; cleared.push('弱化'); }
                if (f.plagueInfected) { f.plagueInfected = false; cleared.push('鼠疫'); }
                if (cleared.length > 0) {
                    addLog(trText(`${f.cardName} 被火人同列庇护，${cleared.join('、')}解除！`, `${f.cardName} protected by Fireling in the same column, ${cleared.join('、')} lifted!`));
                    // 助攻埋点（被动增益）：火人同列庇护实际解除控制
                    if (typeof recordAssistEvent === 'function') recordAssistEvent('buff', fm, f);
                }
            }
        }
    }

