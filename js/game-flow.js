// ========== 游戏流程管理 ==========
// clearSkillTarget、recheckAllWeaponSmithBuffs、tryMoveUnit、
// placeUnit、startTurn、endTurn、showPrepickPanel、showSelect、showConfirm、showMessage


    // 清除技能目标（统一清理声明式技能状态）
    function clearSkillTarget() {
        gameState.awaitingSkillTarget = false;
        gameState.skillCasterId = null;
        gameState.skillType = null;
        gameState.declarativeSkillName = null;
        gameState.declarativeSelectMode = null;
        gameState.declarativeSelected = [];
        gameState.declarativeMaxSelect = 1;
        gameState.declarativeRange = 0;
        gameState.declarativeToggle = false;
        gameState.declarativeConfirmButton = false;
        gameState.declarativeStep = 1;
        gameState.declarativeFirstTarget = null;
        gameState.declarativeGridRow = null;
        gameState.declarativeGridCol = null;
        gameState.declarativeGridFilter = "any";
        gameState.declarativeWitchReduce = 0;
        gameState.declarativeZhanYueChoice = 0;
        // v16.42：不再在这里清空 dualswordAOEHighlight——v16.37 起它是「蓄力锁定区域」，蓄力期间要持续高亮；
        // 原实现由 clearSkillTarget 清空，导致 startDualswordCharge 里刚设置的 3 格高亮立刻被抹掉（锁定区域永远不显示）。
        // 它的清空点：横扫释放时（game-flow-turn 延迟攻击块）、resetGame 重建状态时。
        gameState.plagueCardIdx = -1;
        gameState.plagueCasterSide = null;
    }

    // 武器商攻速加成：动态检查同格友方的buff状态
    // v16.62：同一单位每回合只能获得一次武器商加成——「分开再重合」只恢复状态图标，不会再次 ×2。
    function recheckAllWeaponSmithBuffs() {
        // v16.62：回合开始准备阶段（蓄力结算/狙击结算/复活等可能触发本函数）先不发放加成，
        // 统一等攻击次数刷新后由 startTurn 的武器商段发放一次，避免同一回合被重复 ×2。
        if (gameState.weaponSmithPrep) return;
        const side = gameState.turn;
        for (let u of gameState.units) {
            if (u.life <= 0 || u.cardName === "武器商" || u.side !== side) continue;
            const smith = gameState.units.find(x =>
                x.side === u.side && x.row === u.row && x.col === u.col &&
                x.cardName === "武器商" && x.life > 0 && x.id !== u.id
            );
            const hasSmith = !!smith;
            if (hasSmith && !u.weaponSmithBuffedThisTurn) {
                // 本回合第一次进入武器商格：翻倍剩余攻击次数（0*2=0）并记账
                u.attacksLeftThisTurn = (u.attacksLeftThisTurn || 0) * 2;
                u.weaponSmithBoosted = true;
                u.weaponSmithBuffedThisTurn = true;
                addLog(trText(`${u.cardName} 受武器商加持，攻速×2！（本回合${u.attacksLeftThisTurn}次攻击）`, `${u.cardName} boosted by the Arms Dealer, Attack Count ×2! (this turn: ${u.attacksLeftThisTurn} attacks)`));
                showToast(trText(`⚔️ ${u.cardName} 武器商加持，攻速×2`, `⚔️ ${u.cardName} Arms Dealer enhancement, Attack Count ×2`));
                // 助攻埋点（被动增益）：武器商实际给出攻速加成
                if (smith && typeof recordAssistEvent === 'function') recordAssistEvent('buff', smith, u);
            } else if (hasSmith) {
                // 本回合已加持过（分开后再重合）：只恢复 ⚙️ 图标，不重复翻倍
                u.weaponSmithBoosted = true;
            } else if (u.weaponSmithBoosted) {
                // 离开武器商范围：本回合已获得的加成保留（不损失攻击次数）
                u.weaponSmithBoosted = false;
                addLog(trText(`${u.cardName} 离开武器商范围（本回合已获得的攻速加成保留，剩余${u.attacksLeftThisTurn}次攻击）`, `${u.cardName} leaves Arms Dealer range (this turn's Attack Count buff is kept, ${u.attacksLeftThisTurn} attacks left)`));
            }
        }
    }

    // 移动逻辑（攻击与移动独立）
    async function tryMoveUnit(unit, targetRow, targetCol) {
        // 被飞马座驮起的友方：不能自主移动（移动交给飞马座）
        if (unit.carriedBy != null) {
            showToast(trText(`🐴 ${unit.cardName} 被飞马座驮起，不能自主移动`, `🐴 ${unit.cardName} is carried by Pegasus, cannot move on its own`));
            return false;
        }
        // v16.42：飞马座驮着「不可被位移」的友方（白羊/定身/横扫蓄力/绝对免疫）时，整组不能移动——
        // 否则驮起就成了绕过位移免疫的后门（白羊座被飞马座搬家、驮着蓄力中的双剑跑）。
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carriedU = gameState.units.find(u => u.id === unit.carriedUnitId && u.life > 0);
            if (carriedU && isDisplacementImmune(carriedU, unit, true)) {
                showToast(trText(`🐴 ${carriedU.cardName} 不可被位移，飞马座整组无法移动`, `🐴 ${carriedU.cardName} cannot be displaced, Pegasus cannot move`));
                return false;
            }
        }
        // 新手教程：仅当前步骤允许移动时才放行
        if (typeof tutorialAllowAction === 'function' && !tutorialAllowAction('move')) { tutorialBlock('移动'); return false; }
        // 新手教程：移动步骤同时锁定「指定单位 + 指定目标格」
        if (typeof tutorialValidateMove === 'function') {
            const tc = tutorialValidateMove(unit, targetRow, targetCol);
            if (!tc.ok) { showToast(trText(tc.reason, tc.reasonEn || tc.reason)); return false; }
        }
        if (unit.stun > 0) { showToast(trText(`${unit.cardName} 眩晕无法移动`, `${unit.cardName} stun cannot move`)); return false; }
        if (unit.isCharging || unit.superCharging || unit.isSweepCharging || unit.motCharging) { showToast(trText(`蓄力中无法移动`, `while charging cannot move`)); return false; }
        if (unit.cardName === "军营" || unit.cardName === "稻草人" || unit.cardName === "天龙座") { showToast(trText(`${unit.cardName} 不能自主移动`, `${unit.cardName} cannot move on its own`)); return false; }
        if (unit.displacedByAllySkillThisTurn) { showToast(trText(`${unit.cardName} 本回合已被友方技能位移，不能再移动`, `${unit.cardName} this turn already ally skill displace, cannot then move`)); return false; }
        if (unit.movesLeftThisTurn !== undefined && unit.movesLeftThisTurn <= 0) {
            // 风女被动：攻击后可自由移动一格（不消耗移速）
            if (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed) {
                // 允许自由移动，跳过移速检查
            } else {
                showToast(trText(`${unit.cardName} 本回合移动次数已用完`, `${unit.cardName} this turn move count exhausted`));
                return false;
            }
        }
        // 白羊座：每回合只能正常移动 1 次（不受移速/额外移动加成）
        // v16.33：除移动后把 movesLeftThisTurn 归零外，再用 moved 兜底，防止后续加移动次数的效果让它二次移动
        if (unit.cardName === "白羊座" && unit.moved) {
            showToast(trText(`🐏 白羊座每回合只能移动1次`, `🐏 Aries can only move once per turn`));
            return false;
        }
        if (unit.shaLinBindTurn > 0 && (targetRow !== unit.shaLinBindRow || targetCol !== unit.shaLinBindCol)) {
            showToast(trText(`🪞 ${unit.cardName} 被纱琳定身，无法离开该格！`, `🪞 ${unit.cardName} rooted by Shalin, cannot leave that tile!`));
            return false;
        }
        // 赫菲斯托斯方块：敌方不可走入 / 不可走出
        if (gameState.hephaestusBlocks.some(b => b.row === targetRow && b.col === targetCol && b.side !== unit.side)) {
            showToast(trText(`该格有敌方方块，无法走入`, `that tile has enemy block, cannot walk into`)); return false;
        }
        if (gameState.hephaestusBlocks.some(b => b.row === unit.row && b.col === unit.col && b.side !== unit.side)) {
            showToast(trText(`处于敌方方块中，无法走出`, `is in enemy block, cannot walk out`)); return false;
        }
        const forward = getForwardDelta(unit.side);
        // 参谋在场或机车党自身或风女风之步/双鱼座/凤凰座/飞马座/镜中人/斯巴达/燕隼：可自由向前后左右移动；狮子座：只能同列前后（不可左右）
        const hasCanMou = gameState.units.some(u => u.side === unit.side && u.cardName === "参谋" && u.life > 0);
        const windGirlFreeMove = unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed;
        if (unit.cardName === "狮子座") {
            // 狮子座：所在竖列内可前进/后退各一格，不可横向移动
            if (targetCol !== unit.col || Math.abs(targetRow - unit.row) !== 1) {
                showToast(trText(`狮子座只能同列前后移动一格`, `Leo can only move one tile forward or backward in the same column`));
                return false;
            }
        } else if (unit.roguelikeFreeMove) {
            if (Math.abs(targetRow - unit.row) + Math.abs(targetCol - unit.col) !== 1
                && !(Math.abs(targetRow - unit.row) === 1 && Math.abs(targetCol - unit.col) === 1)) {
                showToast(trText(`附魔自由移动只能移动一格`, `roguelike free movement allows one step`));
                return false;
            }
        } else if (!hasCanMou && unit.cardName !== "机车党" && !windGirlFreeMove && unit.cardName !== "双鱼座" && unit.cardName !== "凤凰座" && unit.cardName !== "飞马座" && unit.cardName !== "镜中人" && unit.cardName !== "斯巴达" && unit.cardName !== "燕隼") {  // 双鱼座/凤凰座/飞马座/镜中人/斯巴达/燕隼：可自由前后左右移动
            if (targetRow !== unit.row + forward || targetCol !== unit.col) {
                showToast(trText(`只能向前移动一格`, `can only forward move one tile`));
                return false;
            }
        } else {
            if (Math.abs(targetRow - unit.row) + Math.abs(targetCol - unit.col) !== 1) {
                showToast(trText(`只能移动一格`, `can only move one tile`));
                return false;
            }
        }
        // 目标格中的敌方若「可与己方重合」（刀魔/掠影/影舞姬/镜中人/机车党/游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/双鱼座/被驮友方），不构成重叠冲突
        // v16.31：改走唯一实现 canUnitOverlapEnemy（此前 move/place/拉拽/瞬移各维护一份名单，已出现口径分叉）
        const canOverlapEnemy = canUnitOverlapEnemy;
        const hasNonLueyingEnemy = gameState.units.some(u => u.row === targetRow && u.col === targetCol && u.side !== unit.side && !canOverlapEnemy(u));
        if (hasNonLueyingEnemy && !canOverlapEnemy(unit)) { showToast(trText(`目标有敌方单位，请攻击`, `target has enemy unit, please attack`)); return false; }
        // 飞马座驮着友方时：若被驮友方不能与敌方重合，则不可移入有敌方的格
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carried = gameState.units.find(u => u.id === unit.carriedUnitId && u.life > 0);
            if (carried && !canOverlapEnemy(carried) && gameState.units.some(u => u.row === targetRow && u.col === targetCol && u.side !== unit.side && u.life > 0)) {
                showToast(trText(`🐴 被驮起的 ${carried.cardName} 不能与敌方重合，无法进入该格`, `🐴 carried ${carried.cardName} cannot overlap enemies, cannot enter that tile`));
                return false;
            }
        }
        if (!canAddUnit(targetRow, targetCol, unit.side) && unit.cardName !== "镜中人") { showToast(trText(`格子已满`, `tile is full`)); return false; }
        if (unit.side === SIDE_PLAYER0 && targetRow < 1) { showToast(trText(`蓝方单位不能越过红方城下`, `Blue unit cannot pass over Red Gate`)); return false; }
        if (unit.side === SIDE_PLAYER1 && targetRow > 3) { showToast(trText(`红方单位不能越过蓝方城下`, `Red unit cannot pass over Blue Gate`)); return false; }
        // 四眼仔行动干扰：本次移动已通过全部合法性检查，才消耗并无效化（无效移动不再骗掉干扰）
        if (typeof consumeNerdJamPending === 'function' && consumeNerdJamPending(unit, "移动")) return false;
        // 记录移动方向（unit位置更新前）
        const movedForward = targetRow === unit.row + forward && targetCol === unit.col;
        // v18.57：记录起点，移动战报写成「从 A 移动至 B」，便于复盘还原整步移动（原来只有终点）。
        const moveFromRow = unit.row;
        const moveFromCol = unit.col;
        unit.row = targetRow;
        unit.col = targetCol;
        unit.moved = true;
        // 飞马座：被驮友方同步跟随（始终同格）；若被驮友方不能与目标格敌方重合则不可移入（敌友重合边界由上方 canAddUnit/敌方格检查拦截）
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carried = gameState.units.find(u => u.id === unit.carriedUnitId && u.life > 0);
            if (carried) { carried.row = targetRow; carried.col = targetCol; addLog(trText(`🐴 被驮起的 ${carried.cardName} 跟随飞马座移动至 (${ROW_NAMES[targetRow]},${COLS[targetCol]})`, `🐴 carried ${carried.cardName} follows Pegasus to (${ROW_NAMES[targetRow]},${COLS[targetCol]})`)); }
        }
        // 懒惰者被动：主动移动后蓄力加成清零并标记本回合已行动
        if (unit.cardName === "懒惰者") { unit.lazyCharge = 0; unit.lazyActedThisTurn = true; }
        addLog(trText(`${unit.cardName} 从 (${ROW_NAMES[moveFromRow]},${COLS[moveFromCol]}) 移动至 (${ROW_NAMES[targetRow]},${COLS[targetCol]})`, `${unit.cardName} move from ( ${ROW_NAMES[moveFromRow]} , ${COLS[moveFromCol]} ) to ( ${ROW_NAMES[targetRow]} , ${COLS[targetCol]} )`));
        showToast(trText(`🚀 ${unit.cardName} 前进`, `🚀 ${unit.cardName} advance`));
        // v19.6 兵临城下：首次将己方单位移动到敌方城下（纯成就记账）
        if (typeof experienceEvaluateAchievements === 'function') {
            try { experienceEvaluateAchievements({ type: 'move', side: unit.side, row: targetRow, col: targetCol }); } catch (e) {}
        }
        // 风女被动：非前进方向或无移速时使用自由移动（不消耗移速）
        if (unit.cardName === "风女" && unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed && (!movedForward || unit.movesLeftThisTurn <= 0)) {
            unit.windGirlFreeMoveUsed = true;
            unit.windGirlFreeMoveAvailable = false;
            addLog(trText(`💨 ${unit.cardName} 发动风之步，自由移动一格！`, `💨 ${unit.cardName} triggers Wind Step, freely move one tile!`));
            showToast(trText(`💨 风之步！自由移动`, `💨 Wind Step! freely move`));
            unit.moved = (unit.movesLeftThisTurn !== undefined && unit.movesLeftThisTurn > 0) ? false : true;
        } else if (unit.cardName === "摩羯座" && getSideUnitCountAt(targetRow, targetCol, unit.side) > 1) {
            // 摩羯座被动：移动到有友方的格子时不消耗移动次数（目标格已有其他友方，含自身计数>1）
            unit.moved = (unit.movesLeftThisTurn !== undefined && unit.movesLeftThisTurn > 0) ? false : true;
            addLog(trText(`🐐 ${unit.cardName} 移入友方格，不消耗移动次数（剩余 ${parseFloat((unit.movesLeftThisTurn || 0).toFixed(2))}）`, `🐐 ${unit.cardName} moved into ally tile, move not consumed (left ${parseFloat((unit.movesLeftThisTurn || 0).toFixed(2))})`));
        } else if (unit.cardName === "白羊座") {
            // 白羊座：只能正常移动1次（不受移速加成），移动后即结束本回合移动
            unit.moved = true;
            unit.movesLeftThisTurn = 0;
            unit._movesUsedThisTurn = (unit._movesUsedThisTurn || 0) + 1;
            addLog(trText(`🐏 ${unit.cardName} 本回合移动已用（只能移动1次）`, `🐏 ${unit.cardName} move used (only 1 move per turn)`));
        } else if (unit.movesLeftThisTurn !== undefined) {
            unit.movesLeftThisTurn--;
            unit._movesUsedThisTurn = (unit._movesUsedThisTurn || 0) + 1;  // v18.38：累计本回合已走步数
            if (unit.movesLeftThisTurn > 0) {
                unit.moved = false;
                // v18.57：删除「剩余移动次数 N」战报（纯状态提示，界面/飘字已有），只保留 toast，减少长局刷屏。
                showToast(trText(`🏇 还可移动 ${parseFloat(unit.movesLeftThisTurn.toFixed(2))} 步`, `🏇 still can move ${parseFloat(unit.movesLeftThisTurn.toFixed(2))} step`));
            } else {
                unit.moved = true;
            }
        } else {
            unit.moved = true;
        }
        // 镜中人：镜像对称移动
        const mirror = getMirrorOf(unit);
        if (mirror) {
            mirror.row = 4 - targetRow;
            mirror.col = targetCol;
            addLog(trText(`🪞 镜像移动至 ${ROW_NAMES[mirror.row]}${COLS[mirror.col]}`, `🪞 mirror move to ${ROW_NAMES[mirror.row]} ${COLS[mirror.col]}`));
        }
        // ── 机车党碰撞：主动移动走进敌方所在格，对同格所有敌方造成1物伤（不算攻击，不消耗攻击次数） ──
        if (unit.cardName === "机车党") {
            const collided = getUnitsAt(targetRow, targetCol).filter(u => u.side !== unit.side && u.life > 0 && !u.isMirror);
            for (const e of collided) {
                const source = { cardName: unit.cardName, side: unit.side, dmgType: "⚔️", id: unit.id, fromSkill: true };
                await applyDamageWithSource(e, 1, source, false, "⚔️");
                addLog(trText(`🏍️ ${unit.cardName} 与 ${e.cardName} 重合，碰撞造成1物伤！`, `🏍️ ${unit.cardName} with ${e.cardName} overlap, collision deals 1 physical damage!`));
            }
            if (collided.length > 0) showToast(trText(`🏍️ 机车党碰撞！`, `🏍️ Motorcyclist collision!`));
        }
        // 雷兵地雷触发：单位移动进入雷格（含机车党碰撞位移）
        await triggerMinesAt(targetRow, targetCol, unit);
        // 白羊座踩踏：移动后若有带自带护盾的白羊与敌方重合 → 敌方受3物伤
        await triggerAriesTrample(targetRow, targetCol);
        // sendActionSync removed
        recheckAllWeaponSmithBuffs();
        applyShaLinCellBinding(unit);
        await checkPiscesLeave();  // 放置后检查双鱼座是否该下场（如只放了双鱼座）
        // 飞马座驮起 + 镜中人镜像对称兜底：移动后被驮友方与飞马座同格、镜像关于中线对称
        if (typeof syncCarriedBindings === 'function') syncCarriedBindings();
        renderUI();
        return true;
    }

    // 绫罗回绫罗合法性检查：被定身/敌方城池/己方满员时无法回绫罗
    function canRiluoReturn(unit) {
        if (!unit || unit.cardName !== "绫罗" || !unit.riluoPlaced) return false;
        if (unit.shaLinBindTurn > 0) return false;
        if (unit.side === SIDE_PLAYER0 && unit.riluoRow === 0) return false;
        if (unit.side === SIDE_PLAYER1 && unit.riluoRow === 4) return false;
        if (hasBlockingEnemyAt(unit.riluoRow, unit.riluoCol, unit.side, null)) return false;
        if (!canAddUnit(unit.riluoRow, unit.riluoCol, unit.side)) return false;
        return true;
    }

    // 绫罗回绫罗：瞬移回绫罗处并拾起
    function performRiluoReturn(unit) {
        if (!unit || !unit.riluoPlaced) { showToast(trText(`绫罗在身上`, `Ling Luo is with the owner`)); return false; }
        // 回绫罗属于主动技能类操作：与其它技能共享封锁（水瓶座封锁/眩晕/沉默/致盲）
        if (typeof checkSkillLock === 'function' && !checkSkillLock(unit)) return false;
        if (!canRiluoReturn(unit)) { showToast(trText(`无法回绫罗（被定身/目标格已满/敌方城池）`, `cannot recall Ling Luo (was rooted /target tile is full /enemy castle)`)); return false; }
        // 四眼仔行动干扰：回绫罗属于主动操作，条件有效后才消耗并无效化
        if (typeof consumeNerdJamPending === 'function' && consumeNerdJamPending(unit, "回绫罗")) return false;
        unit.row = unit.riluoRow;
        unit.col = unit.riluoCol;
        if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(unit);
        if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(unit);
        unit.riluoPlaced = false;
        unit.riluoRow = -1;
        unit.riluoCol = -1;
        applyShaLinCellBinding(unit);
        addLog(trText(`🧵 ${unit.cardName} 回到绫罗处并拾起绫罗`, `🧵 ${unit.cardName} back to Ling Luo and picks up Ling Luo`));
        showToast(trText(`🧵 回绫罗！`, `🧵 recall Ling Luo!`));
        renderUI();
        return true;
    }

    // 绫罗：受致命伤（含秒杀）时免疫并自动回绫罗（仅敌方回合触发）
    function tryRiluoLethalEscape(unit) {
        if (!unit || unit.cardName !== "绫罗" || !unit.riluoPlaced) return false;
        if (gameState.turn === unit.side) return false;
        if (!canRiluoReturn(unit)) return false;
        unit.row = unit.riluoRow;
        unit.col = unit.riluoCol;
        if (typeof moveCarrierWithDisplaced === 'function') moveCarrierWithDisplaced(unit);
        if (typeof syncCarriedToPegasus === 'function') syncCarriedToPegasus(unit);
        unit.riluoPlaced = false;
        unit.riluoRow = -1;
        unit.riluoCol = -1;
        applyShaLinCellBinding(unit);
        addLog(trText(`🧵 ${unit.cardName} 受致命伤，绫罗护体，自动回到绫罗处`, `🧵 ${unit.cardName} takes lethal damage, Ling Luo protection, automatically back to Ling Luo`));
        showToast(trText(`🧵 绫罗护体！`, `🧵 Ling Luo protection!`));
        renderUI();
        return true;
    }

