// ========== UI 渲染器 ==========
// renderUI + 手牌渲染 + 事件绑定

    // ========== 查看详情交互（v16.50） ==========
    // 桌面：右键；手机/平板：长按约 0.5 秒。
    // 长按触发后拦截紧随的 click，避免「长按看详情」同时选中卡牌/单位/结束回合选牌。
    function suppressNextDetailClick() {
        const blocker = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        document.addEventListener('click', blocker, true);
        setTimeout(() => { try { document.removeEventListener('click', blocker, true); } catch (e) {} }, 750);
    }
    function bindCardDetailInspect(el, getCard) {
        if (!el) return;
        const resolveCard = typeof getCard === 'function' ? getCard : () => getCard;
        let lpTimer = null, lpX = 0, lpY = 0, lpMoved = false, lpOpenedAt = 0;
        const clear = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };

        el.oncontextmenu = (e) => {
            // 触屏长按也可能触发 contextmenu；先取消游戏内长按计时，避免弹两次
            clear();
            const card = resolveCard(e);
            if (!card) return;
            e.preventDefault();
            // 长按刚打开详情时，浏览器补发的 contextmenu 不再重复弹窗
            if (Date.now() - lpOpenedAt < 900) return;
            e.stopPropagation();
            // 触屏浏览器可能在长按后补发 click；屏蔽一次，避免刚开详情就选中/出牌
            if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) suppressNextDetailClick();
            showPokedexDetail(card, null);
        };

        el.addEventListener('touchstart', (e) => {
            if (!e.touches || e.touches.length !== 1) { clear(); return; }
            const t = e.touches[0];
            lpX = t.clientX; lpY = t.clientY; lpMoved = false;
            clear();
            lpTimer = setTimeout(() => {
                lpTimer = null;
                if (lpMoved) return;
                const card = resolveCard(e);
                if (!card) return;
                lpOpenedAt = Date.now();
                try { if (navigator.vibrate && (typeof hapticsEnabled !== 'function' || hapticsEnabled())) navigator.vibrate(12); } catch (err) {}
                suppressNextDetailClick();
                showPokedexDetail(card, null);
            }, 480);
        }, { passive: true });
        el.addEventListener('touchmove', (e) => {
            if (!e.touches || e.touches.length !== 1) return;
            const t = e.touches[0];
            if (Math.abs(t.clientX - lpX) > 10 || Math.abs(t.clientY - lpY) > 10) {
                lpMoved = true;
                clear();
            }
        }, { passive: true });
        el.addEventListener('touchend', clear, { passive: true });
        el.addEventListener('touchcancel', clear, { passive: true });
    }

    // 单位点击统一入口（棋盘单位点击 / 远程联机指令重放共用）
    async function handleUnitClick(unit) {
        // 修复（普遍现象）：点击已死亡/待复活尸体（life<=0 或 pendingRevive）时忽略，不选中、不攻击，避免对尸体操作
        if (!unit || unit.life <= 0 || unit.pendingRevive) { return; }
        // v17.66：猎人亡语点选目标——可能在 AI 回合/对方回合触发，必须放在 aiActing 拦截之前；
        // 本机没有等待中的秒杀时返回 false，交回普通点击逻辑（联机客机不发指令抢点）
        if (gameState.awaitingHunterExecute) {
            if (resolveHunterTarget(unit)) return;
            if (typeof networkActive === 'function' && networkActive()) {
                showLocalToast(trText('对方正在选择秒杀目标，请稍候', 'opponent is choosing an execute target, please wait'));
                return;
            }
        }
        if (aiActing) { return; }
        // v16.42：双剑选格期间，点击任意单位 = 点击该格（原先只有点空白格才确认，格子内有单位时永远确认不了，
        // 还会被「请使用攻击按钮」提示误导、或误切换选中单位导致蓄力对象与高亮不一致）
        if (gameState.awaitingDualswordAttack) { await handleCellClick(unit.row, unit.col); return; }
        // 远程联机：非自己回合只读；客机回合转发给主机执行
        if (networkForward({ type: 'unitClick', id: unit.id, unitId: gameState.selectedUnitId })) return;
        // ── 巫师·转嫁选目标（v16.80）──
        // 确认转移后进入该状态：点地图上的高亮敌方单位即选定目标；点非法单位只提示、不落到普通选中/攻击。
        // 放在 isMirror / 装备 / 技能 分支之前：镜像/尸体/己方单位在转嫁期间应给出「不能选这个」的明确反馈。
        if (gameState.awaitingWizardTransfer) {
            resolveWizardTransferTarget(unit);
            return;
        }
        if (unit.isMirror) { showToast(trText(`镜像无法被选中`, `mirror cannot is selected`)); return; }
        // ── 装备穿戴选择模式 ──
        if (gameState.awaitingEquipmentTarget) {
            if (unit.side === gameState.equipmentBuyerSide && !hasEquipment(unit) && unit.life > 0) {
                equipUnit(unit);
            } else if (unit.side !== gameState.equipmentBuyerSide) {
                showToast(trText(`只能选择己方单位`, `can only select your unit`));
            } else if (hasEquipment(unit)) {
                showToast(trText(`该单位已穿戴装备`, `the unit equipped equipment`));
            }
            return;
        }
        if (gameState.awaitingSkillTarget && gameState.skillType === "plagueCell") {
            await handleCellClick(unit.row, unit.col);
            return;
        }
        if (gameState.awaitingSkillTarget) {
            const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
            if (caster) {
                // v16.30：await 技能目标派发（结算完成后再继续），避免联机/AI 与结算并发
                await dispatchSkillTarget(caster, unit.row, unit.col, unit);
            }
            return;
        }
        // v18.41：非本机人类回合（AI 回合/联机对方回合）禁止普通选单位/选牌/移动/攻击。
        // 上面的秒杀/转嫁/技能目标等「人类需要响应的提示」已在前面的分支处理，不受此拦截。
        if (typeof isLocalHumanTurn === 'function' && !isLocalHumanTurn()) return;
        // v18.16：已选中手牌时，点单位格也按「点格子放置」处理，
        // 不再进入选中单位/攻击/移动分支，避免手牌被取消或误操作。
        if (gameState.selectedCardIdx !== -1) {
            await handleCellClick(unit.row, unit.col);
            return;
        }
        if (unit.side === gameState.turn) {
            // v16.46：点击己方单位即视为「选单位/单位操作」，任何情况下都取消手牌选中
            // （包括点击已选中单位触发同格攻击、镜中人/双剑提示等分支，避免两套选中残留）
            if (gameState.selectedCardIdx !== -1) gameState.selectedCardIdx = -1;
            // 如果该单位已被选中，且同格有敌方单位，则攻击该敌方单位
            if (gameState.selectedUnitId === unit.id) {
                if (unit.cardName === "镜中人") { showToast(trText(`镜中人请使用攻击按钮`, `Mirror Mage please use attack button`)); return; }
                if (unit.cardName === "双剑") { showToast(trText(`双剑请使用攻击按钮选择要横扫的格子`, `Twin Swords please use the attack button to choose sweep tiles`)); return; }
                const enemiesOnSameCell = getUnitsAt(unit.row, unit.col).filter(u => u.side !== unit.side && u.life > 0 && !isPisces(u));
                if (enemiesOnSameCell.length > 0) {
                    const target = enemiesOnSameCell[0];
                    // 四眼仔行动干扰：只有这次攻击确实有效才消耗（点无效目标不消耗）
                    if (gameState.nerdJamPending[unit.side] && typeof isNerdJamValidAttack === 'function' && isNerdJamValidAttack(unit, target)) {
                        consumeNerdJamPending(unit, "攻击");
                    } else {
                        await performAttack(unit, target);
                        recheckAllWeaponSmithBuffs();
                        gameState.selectedUnitId = null;
                        renderUI();
                    }
                    return;
                }
            }
            // v16.46：选中场上单位时自动取消手牌选中（互斥）
            selectFieldUnit(unit.id);
            showToast(trText(`📌 已选中: ${unit.cardName}`, `📌 Selected: ${unit.cardName}`));
            renderUI();
        } else {
            if (gameState.selectedUnitId !== null) {
                const attacker = gameState.units.find(u => u.id === gameState.selectedUnitId);
                if (attacker && attacker.side === gameState.turn) {
                    // 攻击能力判定（含被魔矢人压到 0 攻但仍有盟誓/凝血/反击加伤的情况）
                    if (!hasAttackAbility(attacker)) { showToast(trText(`${attacker.cardName} 无攻击能力`, `${attacker.cardName} cannot attack`)); return; }
                    // v18.93：同格优先（就近原则）与引擎 mustAttackSameCellFirst 同口径（AOE/格点类按各自范围，豁免）
                    const sameCellForced = (typeof mustAttackSameCellFirst === 'function')
                        ? mustAttackSameCellFirst(attacker)
                        : (attacker.cardName !== "懒惰者" && gameState.units.some(u => u.side !== attacker.side && u.life > 0 && !isPisces(u) && u.row === attacker.row && u.col === attacker.col));
                    if (sameCellForced && (unit.row !== attacker.row || unit.col !== attacker.col)) {
                        showToast(trText(`与敌方重合，必须先攻击同格的敌方（就近原则）`, `overlapping an enemy, must attack the same-cell enemy first (nearest rule)`));
                        return;
                    }
                    if (attacker.cardName === "镜中人") { showToast(trText(`镜中人请使用攻击按钮`, `Mirror Mage please use attack button`)); return; }
                    if (attacker.cardName === "双剑") { showToast(trText(`双剑请使用攻击按钮选择要横扫的格子`, `Twin Swords please use the attack button to choose sweep tiles`)); return; }
                    // 四眼仔行动干扰：只有这次攻击确实有效才消耗（点射程外/被谄媚等无效目标不消耗）
                    if (gameState.nerdJamPending[attacker.side] && typeof isNerdJamValidAttack === 'function' && isNerdJamValidAttack(attacker, unit)) {
                        consumeNerdJamPending(attacker, "攻击");
                    } else {
                        await performAttack(attacker, unit);
                        recheckAllWeaponSmithBuffs();
                        gameState.selectedUnitId = null;
                        renderUI();
                    }
                } else { showToast(trText(`选中的单位无效`, `selected of unit invalid`)); gameState.selectedUnitId = null; renderUI(); }
            } else { showToast(trText(`请先选中己方单位再攻击`, `please selected your unit then attack`)); }
        }
    }

    // 棋盘格子复用缓存（增量渲染）：首次 renderUI 创建全部格子元素，之后仅更新样式与单位内容
    let _gridCellCache = null;

    // ===== 选中单位「可移动格」计算（淡蓝高亮） =====
    // 不同移动方式产生不同集合：普通=正前方一格；参谋在场/自由移动型=前后左右；狮子座=同列前后；
    // 机动>1 的单位按剩余移动次数做 BFS；同时遵守：不能进敌方城池行、敌方方块、格子上限、敌我重合规则、纱琳定身。
    // v18.37：恢复多步 BFS——移速>1 的单位一次标出剩余移动次数内所有可达格；parentMap 供 findMovePath 还原最短路径。
    function computeMovableCells(unit, parentMap) {
        const out = new Set();
        if (!unit || unit.side !== gameState.turn) return out;
        if (unit.stun > 0 || unit.life <= 0) return out;
        if (unit.carriedBy != null) return out;  // 被飞马座驮起不能自主移动
        if (unit.displacedByAllySkillThisTurn) return out;  // 本回合已被友方技能位移
        if (unit.isCharging || unit.superCharging || unit.isSweepCharging || unit.motCharging) return out;  // 蓄力中不能移动
        if (["军营", "稻草人", "天龙座"].includes(unit.cardName)) return out;  // 不能自主移动
        if (unit.cardName === "白羊座" && unit.moved) return out;  // v16.33：白羊座每回合只能移动1次（即使后续获得额外移动次数）
        // 处于敌方赫菲斯托斯方块中不能走出
        if ((gameState.hephaestusBlocks || []).some(b => b.row === unit.row && b.col === unit.col && b.side !== unit.side)) return out;
        // 飞马座驮着「不可被位移」友方时整组不能移动（与 tryMoveUnit 同口径）
        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) {
            const carriedU = gameState.units.find(u => u.id === unit.carriedUnitId && u.life > 0);
            if (carriedU && typeof isDisplacementImmune === 'function' && isDisplacementImmune(carriedU, unit, true)) return out;
        }
        const moves = (unit.movesLeftThisTurn !== undefined) ? unit.movesLeftThisTurn : (unit.moved ? 0 : 1);
        if (moves <= 0) return out;
        const forward = getForwardDelta(unit.side);
        const hasCanMou = gameState.units.some(u => u.side === unit.side && u.cardName === "参谋" && u.life > 0);
        const freeMove = unit.roguelikeFreeMove || ["机车党", "双鱼座", "凤凰座", "飞马座", "镜中人", "斯巴达", "燕隼"].includes(unit.cardName) || hasCanMou;
        // v16.44：不再维护第二份名单，统一走 game-state.js 的 canUnitOverlapEnemy（双鱼座已加入）
        const canOverlapEnemy = canUnitOverlapEnemy;
        // v18.37：移速/剩余移动次数 >1 时 BFS 多步（白羊座仍只 1 次）；ceil 覆盖 1.5 这类半速
        const steps = unit.cardName === "白羊座" ? 1 : Math.max(1, Math.ceil(moves));
        const dirs = [];
        if (unit.cardName === "狮子座") { dirs.push([forward, 0], [-forward, 0]); }
        else if (unit.roguelikeFreeMove) { dirs.push([forward, 0], [-forward, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]); }
        else if (freeMove) { dirs.push([forward, 0], [-forward, 0], [0, 1], [0, -1]); }
        else { dirs.push([forward, 0]); }
        const startKey = unit.row + "," + unit.col;
        const seen = new Set([startKey]);
        let frontier = [[unit.row, unit.col]];
        for (let step = 0; step < steps; step++) {
            const next = [];
            for (const [r0, c0] of frontier) {
                for (const [dr, dc] of dirs) {
                    const r = r0 + dr, c = c0 + dc;
                    const key = r + "," + c;
                    if (r < 0 || r > 4 || c < 0 || c > 2 || seen.has(key)) continue;
                    if (unit.side === 0 && r < 1) continue;   // 蓝方不能进红方城池
                    if (unit.side === 1 && r > 3) continue;   // 红方不能进蓝方城池
                    if (gameState.hephaestusBlocks.some(b => b.row === r && b.col === c && b.side !== unit.side)) continue;
                    if (unit.shaLinBindTurn > 0 && (r !== unit.shaLinBindRow || c !== unit.shaLinBindCol)) continue;
                    const enemyHere = gameState.units.some(u => u.row === r && u.col === c && u.side !== unit.side && u.life > 0 && !canOverlapEnemy(u));
                    if (enemyHere && !canOverlapEnemy(unit)) continue;
                    if (!(typeof canAddUnit === "function" && canAddUnit(r, c, unit.side)) && unit.cardName !== "镜中人") continue;
                    seen.add(key);
                    out.add(key);
                    if (parentMap) parentMap.set(key, r0 + "," + c0);
                    next.push([r, c]);
                }
            }
            frontier = next;
            if (!frontier.length) break;
        }
        return out;
    }
    // v18.37：从当前位置到目标格的最短移动路径（每格一步，供点选多步外的蓝格时逐格移动）；不可达返回 null
    function findMovePath(unit, targetRow, targetCol) {
        if (!unit) return null;
        const startKey = unit.row + "," + unit.col;
        const targetKey = targetRow + "," + targetCol;
        if (targetKey === startKey) return [];
        const parentMap = new Map();
        const reachable = computeMovableCells(unit, parentMap);
        if (!reachable.has(targetKey)) return null;
        const path = [];
        let key = targetKey;
        let guard = 0;
        while (key && key !== startKey && guard++ < 64) {
            const [r, c] = key.split(',').map(Number);
            path.unshift({ row: r, col: c });
            key = parentMap.get(key);
        }
        return path;
    }
    let _movableCache = { key: null, set: null };
    function isMovableCell(row, col) {
        // v16.79：非本机回合不渲染移动高亮（联机快照可能带着对方的 selectedUnitId）
        if (gameState.turn !== getLocalSide()) return false;
        const u = gameState.units.find(x => x.id === gameState.selectedUnitId);
        if (!u || u.side !== gameState.turn) return false;
        const key = u.id + "|" + u.row + "|" + u.col + "|" + (u.movesLeftThisTurn !== undefined ? u.movesLeftThisTurn : (u.moved ? 0 : 1)) + "|" + gameState.turn;
        if (_movableCache.key !== key) _movableCache = { key, set: computeMovableCells(u) };
        return _movableCache.set.has(row + "," + col);
    }

    // ===== 选中手牌「可放置格」计算（绿色高亮）=====
    // 规则必须与 placeUnit 保持一致：城市行/城下、稻草人中线、军营九宫格、可重合单位、容量、费用、禁用。
    function computePlaceableCells(card) {
        const out = new Set();
        if (!card || card.disabled) return out;
        if (["护盾", "无中生有", "鼠疫"].includes(card.name)) return out;
        const side = gameState.turn;
        const ownRow = getOwnCastleRow(side);
        const forward = getForwardDelta(side);
        const belowCastleRow = ownRow + forward;
        const enemyCastleRow = side === SIDE_PLAYER0 ? 0 : 4;
        let cost = card.cost;
        if (card.name === "狂战士") {
            const enemyCount = gameState.units.filter(u => u.side !== side && u.life > 0 && !u.isMirror).length;
            if (card.life + enemyCount >= 5) cost = 2;
        }
        cost = Math.max(0, cost + (gameState.kingCostMod[side] || 0));
        if (!infiniteManaEnabled && gameState.players[side].mana < cost) return out;
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 3; c++) {
                if (card.name === "军营" || card.name === "天龙座") {
                    if (r !== ownRow && r !== belowCastleRow) continue;
                } else if (card.name === "稻草人") {
                    if (r !== ownRow && r !== belowCastleRow && r !== 2) continue;
                } else {
                    const isNearBarracks = gameState.units.some(u => u.side === side && u.cardName === "军营"
                        && u.life > 0 && Math.abs(u.row - r) <= 1 && Math.abs(u.col - c) <= 1);
                    const canPlaceAtGate = card.roguelikeCastlePlacement && r === belowCastleRow;
                    if (r !== ownRow && !canPlaceAtGate && (!isNearBarracks || r === enemyCastleRow)) continue;
                }
                const hasEnemy = gameState.units.some(u => u.row === r && u.col === c && u.side !== side
                    && u.life > 0 && !u.isMirror && !u.pendingRevive && !canUnitOverlapEnemy(u));
                if (hasEnemy && !canCardOverlapEnemy(card.name)) continue;
                if (card.name !== "镜中人" && !canAddUnit(r, c, side)) continue;
                out.add(r + "," + c);
            }
        }
        return out;
    }
    // 试炼塔附魔角标：卡名后一个小 💎，悬停由全局 .tooltip 显示详情（v17.38）
    function cardEnchantBadgeHtml(card) {
        const affixId = card && card.roguelikeAffixId;
        if (!affixId || typeof ROGUELIKE_AFFIXES === 'undefined') return '';
        const affix = ROGUELIKE_AFFIXES.find(entry => entry.id === affixId);
        if (!affix) return '';
        const tierName = affix.tier === 'low' ? '低级' : affix.tier === 'mid' ? '中级' : '高级';
        const tip = `附魔 · ${tierName} · ${affix.name}`;
        return `<span class="card-enchant-badge tier-${affix.tier}" title="${tip}">💎</span>`;
    }

    // v17.96/18.00：第 8 层显示「湛月」、第 16 层（最终层）显示「余霏」；v18.83：Extra 层显示「残影」
    function updateTowerFloorMark() {
        const el = document.getElementById('towerMark');
        if (!el) return;
        let show = false;
        let markText = '湛月';
        try {
            const floor = roguelikeRun && roguelikeRun.floor;
            show = !!(gameState && gameState.mode === 'roguelike'
                && typeof roguelikeRun !== 'undefined' && roguelikeRun
                && roguelikeRun.status === 'battle'
                && (floor === 8 || floor === 16 || floor === 17));
            if (floor === 16) markText = '余霏';
            else if (floor === 17) markText = '残影';
        } catch (e) { /* 脚本加载顺序/旧档异常时保持隐藏 */ }
        if (el.textContent !== markText) el.textContent = markText;
        el.classList.toggle('visible', show);
    }

    // v18.26：试炼塔战斗右侧难度竖标；只显示当前 starter 的难度，不碰首领土的「湛月/余霏」。
    // v18.84：Extra 层把 LUNATIC 换成金色「EXTRA」。
    function updateTowerDifficultyMark() {
        const el = document.getElementById('towerDifficulty');
        if (!el) return;
        el.className = 'tower-difficulty';
        el.innerHTML = '';
        try {
            const run = roguelikeRun;
            const starter = run && Number.isInteger(run.starter) ? run.starter : -1;
            const deck = starter >= 0 ? ROGUELIKE_STARTER_DECKS[starter] : null;
            const isExtra = !!(run && (run.extra === true || run.floor === 17));
            const show = !!(gameState && gameState.mode === 'roguelike' && run
                && run.status === 'battle' && (deck || isExtra));
            if (!show) return;
            if (isExtra) {
                el.classList.add('extra', 'visible');
                el.innerHTML = '<span class="td-en">EXTRA</span>';
                el.setAttribute('aria-label', '当前难度：Extra 层');
                return;
            }
            el.classList.add(roguelikeDifficultyClass(deck.difficulty), 'visible');
            el.innerHTML = `<span class="td-en">${(deck.difficultyEn || '').toUpperCase()}</span>`;
            el.setAttribute('aria-label', `当前难度：${deck.difficulty} ${deck.difficultyEn || ''}`);
        } catch (e) { /* 脚本加载顺序/旧档异常时保持隐藏 */ }
    }

    // v18.96：可攻击敌方高亮集合（唯一实现）——天秤座动态射程实时生效（与 performAttack 的 effRange 同源）
    function computeAttackableEnemyIds(selUnit) {
        const ids = [];
        if (!selUnit) return ids;
        // 燕隼（v18.97）：曼哈顿距离≤2内任一敌方单位（无视就近/同列/同格优先；格点AOE，与引擎 performYanSunAttack 同源）
        if (selUnit.cardName === "燕隼") {
            for (const enemy of gameState.units) {
                if (enemy.side === selUnit.side || enemy.life <= 0 || enemy.isMirror || enemy.pendingRevive || isPisces(enemy)) continue;
                if (isFlatterBlocked(selUnit, enemy)) continue;
                if (Math.abs(enemy.row - selUnit.row) + Math.abs(enemy.col - selUnit.col) <= 2) ids.push(enemy.id);
            }
            return ids;
        }
        const forward = getForwardDelta(selUnit.side);
        // v19.3：特殊攻击形状的可攻击高亮——与 performAttack 各提前分支的范围判定同源。
        // 此前旋斧人/水瓶座/大力士/火神强化被当成「正前方同列」标准形状，导致九宫格/横行内的敌人
        // 明明能打却不亮红环（玩家看到的「高亮消失」就是这个口径分叉）。
        const _pushShapeEnemy = (enemy) => {
            if (!enemy || enemy.side === selUnit.side || enemy.life <= 0 || enemy.isMirror || enemy.pendingRevive) return;
            if (isFlatterBlocked(selUnit, enemy)) return;
            ids.push(enemy.id);
        };
        if (selUnit.cardName === "旋斧人") {
            for (const enemy of gameState.units) {
                if (Math.abs(enemy.row - selUnit.row) <= 1 && Math.abs(enemy.col - selUnit.col) <= 1) _pushShapeEnemy(enemy);
            }
            return ids;
        }
        if (selUnit.cardName === "水瓶座") {
            for (const enemy of gameState.units) {
                if (enemy.row === selUnit.row + forward) _pushShapeEnemy(enemy);
            }
            return ids;
        }
        if (selUnit.cardName === "大力士") {
            for (const enemy of gameState.units) {
                if (enemy.col === selUnit.col && Math.abs(enemy.row - selUnit.row) === 1) _pushShapeEnemy(enemy);
            }
            return ids;
        }
        if (selUnit.cardName === "火神" && (selUnit.fireGodBuffTurns || 0) > 0) {
            for (const enemy of gameState.units) {
                const d = (enemy.row - selUnit.row) * forward;
                if (enemy.col === selUnit.col && d >= 1 && d <= 3) _pushShapeEnemy(enemy);
            }
            return ids;
        }
        // 双剑的普通攻击入口被引擎显式拦截（走攻击按钮选格蓄力），不渲染普通攻击红环
        if (selUnit.cardName === "双剑") return ids;
        const isWideAttacker = selUnit.cardName === "双刀" || selUnit.cardName === "三刀";
        const isLazyFullField = selUnit.cardName === "懒惰者";  // 懒惰者被动：全场任一敌方均可攻击
        // 就近优先：攻击者与敌方同格（重合）时，只高亮同格敌方（距离0最近），不高亮正前方敌方（懒惰者全场攻击豁免）
        const sameCellEnemies = gameState.units.filter(e => e.side !== selUnit.side && e.life > 0 && !isPisces(e) && e.row === selUnit.row && e.col === selUnit.col);
        // v18.93：同格优先（就近原则）与引擎同口径——只约束单体攻击；AOE/格点类按各自范围高亮，不再被同格敌人锁死
        const sameCellForced = (typeof mustAttackSameCellFirst === 'function')
            ? mustAttackSameCellFirst(selUnit)
            : (selUnit.cardName !== "懒惰者" && sameCellEnemies.length > 0);
        // v18.96：天秤座按双方单位数动态射程（1/2/3），其余单位 unit.range；与引擎判定同源
        const attackRange = (typeof getEffectiveAttackRange === 'function') ? getEffectiveAttackRange(selUnit) : selUnit.range;
        for (let enemy of gameState.units) {
            if (enemy.side === selUnit.side || enemy.life <= 0) continue;
            if (sameCellForced && (enemy.row !== selUnit.row || enemy.col !== selUnit.col)) continue;  // 有同格敌方时只能攻击同格
            // 谄媚：被谄媚的敌方无法对带邪吻的友方造成任何伤害——不高亮其为可攻击目标
            if (isFlatterBlocked(selUnit, enemy)) continue;
            const distance = (enemy.row - selUnit.row) * forward;
            if (!isLazyFullField && (distance < 0 || distance > attackRange)) continue;
            if (!isLazyFullField) {
                if (isWideAttacker) {
                    const frontRow = selUnit.row + forward;
                    if (enemy.row !== frontRow) continue;
                } else {
                    if (enemy.col !== selUnit.col) continue;
                }
            }
            // 近战拦截检查：不能跳过更近的敌方单位（掠影/懒惰者全场攻击除外）
            if (selUnit.cardName !== "掠影" && !isLazyFullField) {
                const isSameCell = enemy.row === selUnit.row && enemy.col === selUnit.col;
                if (!isSameCell) {
                    let nearestRow = selUnit.row + forward;
                    let blocked = false;
                    for (let rr = nearestRow; rr !== enemy.row; rr += forward) {
                        // v16.63：双鱼座不可选中，不算「更近的敌人」阻挡（与就近原则口径一致）
                        if (gameState.units.some(u => u.col === selUnit.col && u.row === rr && u.side !== selUnit.side && !isPisces(u))) { blocked = true; break; }
                    }
                    if (blocked) continue;
                }
            }
            ids.push(enemy.id);
        }
        return ids;
    }

    // ========== 斩杀线预览（v19.0）==========
    // 只读镜像 performAttack 基础伤害段 + applyDamageWithSource 防御链，供「本次攻击必死」的斩杀线高亮。
    // 只调纯函数：applyAifeiAura / canApplyBonus / canApplyTempAttackBonus / canApplyWineDouble /
    // applySourceDamageMods(log=false) / findGuardToAbsorb / findShieldGuardToAbsorb / isFlatterBlocked / isTrueDamageAttacker；
    // 不调 applyBasicAttackFixedBonuses（会消耗 counterBonus 并记助攻）——按其同序三项只读镜像。
    // 银运暴击为随机×2：预览按不暴击保守计算（不暴击也必死才标斩杀线）。
    function previewBasicAttackDamage(attacker, target) {
        if ((attacker.weakenedTurns || 0) > 0) return 0;
        const trueDmg = isTrueDamageAttacker(attacker);
        const bonusType = attacker.dmgType === '⚔️' ? 'physical' : 'magic';
        let dmg = attacker.dmgValue;
        // 掠影：基础 + round(已损生命×50%)（与 performAttack 掠影分支同源，按目标逐个算）
        if (attacker.cardName === '掠影') {
            const maxLife = target.maxLife || ((CARD_LIBRARY.find(c => c.name === target.cardName) || {}).life || target.life);
            const lost = maxLife - target.life;
            if (lost > 0) dmg += Math.round(lost * 0.5);
        }
        if (!trueDmg) {
            if (attacker.tempAttackBonus > 0 && canApplyTempAttackBonus(attacker)) dmg += attacker.tempAttackBonus;
            if (attacker.nextAttackBonus > 0 && canApplyBonus(attacker, bonusType)) dmg += attacker.nextAttackBonus;
            if (attacker.cardName === '炮手') dmg += Math.min(4, attacker.gunnerBonus || 0);
        }
        if (attacker.nextAttackDouble && canApplyWineDouble(attacker, bonusType)) dmg *= 2;
        const numb = target.cardName === '麻木者';
        if (!trueDmg) {
            // 爱妃光环 → 反击增伤 → 炽炎加成（applyBasicAttackFixedBonuses 同序，只读不消耗）
            const auraPos = (attacker.cardName === '掠影' || attacker.cardName === '燕隼') ? { row: target.row, col: target.col } : null;
            const aura = applyAifeiAura(attacker, true, attacker.dmgType, auraPos);
            if (aura.bonus > 0 && canApplyBonus(attacker, bonusType)) dmg += aura.bonus;
            if ((attacker.counterBonus || 0) > 0 && canApplyBonus(attacker, bonusType)) dmg += attacker.counterBonus;
            if ((attacker.blazeBonusDmg || 0) > 0 && canApplyBonus(attacker, bonusType)) dmg += attacker.blazeBonusDmg;
        }
        // v19.18：目标受击侧被动在「攻击侧固定增伤之后、星痕/妖刀倍率之前」——与 applyDamageWithSource 同序。
        // 典型：奴隶（2血）带爱妃+1 打傲慢者，预览曾显示2，实战因傲慢者「攻击者≤2血，伤害-1」只掉1。
        if (target.cardName === '巨蟹座' && attacker.id !== undefined && target.cancerHaters
            && target.cancerHaters[attacker.id] && dmg > 0) {
            dmg = Math.max(0, dmg - 1);
        }
        if (target.cardName === '傲慢者' && attacker.life !== undefined
            && attacker.life > 0 && attacker.life <= 2 && dmg > 0) {
            dmg = Math.max(0, dmg - 1);
        }
        if (!trueDmg && !numb && (target.roseOathTurns || 0) > 0 && dmg > 0) {
            dmg = Math.max(0, dmg - 1);
        }
        if (!trueDmg) {
            // 星痕/妖刀/凝血/盟誓/傲慢：引擎唯一入口，log=false 不写日志不消耗
            dmg = applySourceDamageMods(attacker, attacker, target, dmg, attacker.dmgType, false);
        }
        // ── 防御链镜像（与 applyDamageWithSource 同序）──
        if ((target.invincibleTurns || 0) > 0 || (target.absoluteImmunityTurns || 0) > 0) return 0;
        if (!trueDmg && !numb && (target.flagBearerProtectTurn || 0) > 0 && attacker.dmgType === '⚔️') return 0;
        if (target.shaLinBindTurn > 0) dmg += 1;
        if (!trueDmg && !numb) {
            if (target.pureSkyDamageReduction) dmg = Math.floor(dmg * 0.7);
            if (target.equipmentId === 'voidCloak' && (target.maxLife || 0) > 4) dmg = Math.max(0, dmg - 1);
            if ((target.braceShield || 0) > 0) dmg = Math.max(0, dmg - target.braceShield);
            if ((target.shieldValue || 0) > 0) {
                if (target.cardName === '枷锁猎手') return 0;   // 自带盾破碎触发绝对免疫，多余伤害忽略
                dmg = Math.max(0, dmg - target.shieldValue);
            }
            if (attacker.dmgType === '🔮' && (target.magicShieldValue || 0) > 0) dmg = Math.max(0, dmg - target.magicShieldValue);
        }
        if (attacker.dmgType === '🔮' && !numb) {
            if (target.cardName === '魔女') dmg = Math.max(0, dmg - 3);
            if ((target.witchProtectReduce || 0) > 0) dmg = Math.max(0, dmg - target.witchProtectReduce);
        }
        if (numb) dmg = Math.min(dmg, 1);
        return dmg;
    }
    // 斩杀线判定：预览伤害覆盖当前生命，且不存在会改变结果的替伤/生存/主动防御机制。
    // 血舞按「最大抵消」判定（抵消后仍必死才算斩杀线）；手牌护盾/守卫盾兵替伤/护身符/绫罗/无敌/绝对免疫存在即排除。
    function isLethalAttackTarget(attacker, target) {
        if (!target || target.life <= 0 || target.pendingRevive || target.isMirror || isPisces(target)) return false;
        if ((attacker.weakenedTurns || 0) > 0 || (attacker.stun || 0) > 0) return false;
        const trueDmg = isTrueDamageAttacker(attacker);
        const unblockable = trueDmg || attacker._guaranteedAttack === true;
        if ((target.invincibleTurns || 0) > 0 || (target.absoluteImmunityTurns || 0) > 0) return false;
        if (target.equipmentId === 'amulet' && !target.amuletUsed) return false;
        if (!unblockable) {
            if (target.cardName === '绫罗' && target.riluoPlaced) return false;
            if ((target.flagBearerProtectTurn || 0) > 0 && attacker.dmgType === '⚔️') return false;
            const guard = findGuardToAbsorb(target, 1) || findShieldGuardToAbsorb(target, 1);
            if (guard && guard.id !== target.id && !isFlatterBlocked(attacker, guard)) return false;
            const pl = gameState.players[target.side];
            const handShield = pl && (pl.hand || []).find(c => c.name === '护盾');
            if (handShield && (infiniteManaEnabled || pl.mana >= handShield.cost)) return false;
        }
        let dmg = previewBasicAttackDamage(attacker, target);
        if (dmg <= 0) return false;
        // 血舞：额外攻速×2 的最大抵消后仍必死 → 斩杀线成立（与引擎抵消量公式同源）
        if (!unblockable && target.cardName === '血舞' && (target.extraAttacks || 0) > 0) {
            const need = Math.min(target.extraAttacks, Math.ceil(dmg / 2));
            dmg -= Math.min(dmg, need * 2);
        }
        return target.life - dmg <= 0;
    }

    // v19.1：血条「即将损失」预览段的只读数值（展示层，不改结算）。
    // previewBasicAttackDamage 已镜像目标自身防御链；这里补两件会改变「目标本体实际掉血」的展示边界：
    // ① 守卫/盾兵替伤——伤害会转移给替伤者，本体血条不应显示掉血；
    // ② 显示值不超过目标当前生命（最小段只到 0，不画到 0 以下）。
    // 血舞/手牌护盾等「玩家可选的主动防御」不预扣：预览展示的是攻击落地前的伤害，选择防御后以实战为准。
    function previewBasicAttackHpLoss(attacker, target) {
        if (!attacker || !target || target.life <= 0) return 0;
        let dmg = previewBasicAttackDamage(attacker, target);
        if (dmg <= 0) return 0;
        const unblockable = isTrueDamageAttacker(attacker) || attacker._guaranteedAttack === true;
        if (!unblockable) {
            try {
                // 护身符：本次伤害会被免疫，目标本体不掉血
                if (target.equipmentId === 'amulet' && !target.amuletUsed) return 0;
                // 绫罗：敌方回合受致命伤会回绫罗，本体不掉血（非致命伤仍按真实伤害预览）
                if (target.cardName === '绫罗' && target.riluoPlaced && dmg >= target.life && gameState.turn !== target.side) {
                    if (typeof canRiluoReturn !== 'function' || canRiluoReturn(target)) return 0;
                }
                const guard = (typeof findGuardToAbsorb === 'function' ? findGuardToAbsorb(target, 1) : null)
                    || (typeof findShieldGuardToAbsorb === 'function' ? findShieldGuardToAbsorb(target, 1) : null);
                if (guard && guard.id !== target.id && !isFlatterBlocked(attacker, guard)) return 0;
            } catch (e) { /* 展示层容错：预览失败时宁可不画，不影响攻击 */ }
        }
        return Math.min(dmg, Math.max(0, target.life));
    }

    function renderUI(fullRender = true) {
        // v16.77：联机按网络阵营、人机按人类一侧、热座/本地按当前回合方；手牌区始终以本机视角显示
        const localSide = (typeof getLocalSide === 'function') ? getLocalSide() : gameState.turn;
        // v16.79：选中高亮只在本机回合显示；联机对方的选中（快照里带过来的 selectedCardIdx/selectedUnitId）不在本机渲染
        const isLocalTurn = gameState.turn === localSide;
        // v18.38：每次重绘都重新计算可移动格——修复「前方敌人被清掉/战场变化后仍沿用上一次缓存」导致蓝格不显示
        _movableCache.key = null;
        try {
        _renderUICount++;
        // v16.80：巫师·转嫁选目标——本帧可点击的敌人集合（只在本机回合高亮；联机对方回合不渲染本机不该点的目标）
        let wizardTransferTargetIds = null;
        if (gameState.awaitingWizardTransfer && isLocalTurn) {
            const _wtIds = new Set();
            for (const _wt of getWizardTransferTargets()) _wtIds.add(_wt.id);
            wizardTransferTargetIds = _wtIds;
        }
        // v17.66：猎人亡语点选——高亮同列可秒杀敌人（不限 isLocalTurn：AI 回合击杀玩家猎手也要玩家来点）
        let hunterTargetIds = null;
        if (gameState.awaitingHunterExecute) hunterTargetIds = new Set(getHunterExecuteHighlightIds());
        // 清理旧的技能按钮，防止残留
        ['confirmDeclarativeBtn','cancelSkillBtn','cancelEquipBtn','skipGlideBtn','mirrorAtkBtn','mirrorSwapBtn','cancelMirrorAtkBtn','riluoReturnBtn','equipActiveBtn-pureSky','dualswordAtkBtn','cancelWizardTransferBtn','cancelHunterExecuteBtn'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) btn.remove();
        });

        if (fullRender) {
        const grid = document.getElementById('gameGrid');
        // 棋盘格子复用（增量渲染）：首次全量创建并缓存，之后仅重置样式与单位内容，省 createElement/onclick 重绑开销
        if (!_gridCellCache || _gridCellCache.length !== 5) {
            grid.innerHTML = '';
            _gridCellCache = [];
            for (let r = 0; r < 5; r++) {
                const rowCells = [];
                for (let c = 0; c < 3; c++) {
                    const cell = document.createElement('div');
                    cell.className = 'cell';
                    const coordSpan = document.createElement('div');
                    coordSpan.className = 'coord';
                    coordSpan.innerText = `${ROW_NAMES[r].slice(0,2)}-${COLS[c]}`;
                    cell.appendChild(coordSpan);
                    cell.onclick = async () => { try { await handleCellClick(r, c); } catch(e) { console.error(e); } };
                    grid.appendChild(cell);
                    rowCells.push(cell);
                }
                _gridCellCache.push(rowCells);
            }
        }
        const selectedPlacementCard = (isLocalTurn && gameState.selectedCardIdx !== -1
            && !gameState.awaitingSkillTarget && !gameState.awaitingWizardTransfer && !gameState.awaitingEquipmentTarget)
            ? gameState.players[gameState.turn]?.hand[gameState.selectedCardIdx] : null;
        const placeableCells = selectedPlacementCard ? computePlaceableCells(selectedPlacementCard) : new Set();
        // v19.1：血条伤害预览——只在本机回合、选中可攻击我方单位时计算一次攻击者。
        // 条件与下方 attackableUnitIds 完全同源（蓄力/眩晕/无攻击次数/无攻击能力不预览）。
        let previewAttacker = null;
        if (isLocalTurn && gameState.selectedUnitId !== null && !gameState.awaitingSkillTarget
            && !gameState.awaitingWizardTransfer && gameState.selectedCardIdx === -1) {
            const _pa = gameState.units.find(u => u.id === gameState.selectedUnitId);
            if (_pa && _pa.side === gameState.turn && !_pa.isCharging && !_pa.superCharging && !_pa.isSweepCharging
                && _pa.stun <= 0 && _pa.attacksLeftThisTurn > 0 && hasAttackAbility(_pa)) {
                previewAttacker = _pa;
            }
        }
        // v19.5：可攻击/斩杀线集合每次重绘只算一次——原先在 5×3 格子循环内重复计算 15 次（纯浪费）。
        // 计算只依赖 gameState，循环内是同步渲染不改状态，提到循环外结果完全一致。
        // 选中己方单位时计算可攻击的敌方单位（用于高亮）——v18.96：统一走 computeAttackableEnemyIds（天秤座动态射程实时生效）
        let attackableUnitIds = [];
        let lethalTargetIds = new Set();   // v19.0：斩杀线（本次攻击必死）子集
        // v16.80：巫师转嫁选目标期间不再叠加「可攻击目标」红色高亮，避免两套高亮互相干扰
        if (isLocalTurn && gameState.selectedUnitId !== null && !gameState.awaitingSkillTarget && !gameState.awaitingWizardTransfer && gameState.selectedCardIdx === -1) {
            const selUnit = gameState.units.find(u => u.id === gameState.selectedUnitId);
            if (selUnit && selUnit.side === gameState.turn && !selUnit.isCharging && !selUnit.superCharging && !selUnit.isSweepCharging && selUnit.stun <= 0 && selUnit.attacksLeftThisTurn > 0 && hasAttackAbility(selUnit)) {
                attackableUnitIds = computeAttackableEnemyIds(selUnit);
                // v19.0：可命中目标中「本次攻击必死」的给更突出的斩杀线高亮
                lethalTargetIds = new Set(attackableUnitIds.filter(id => {
                    const t = gameState.units.find(u => u.id === id);
                    return t && isLethalAttackTarget(selUnit, t);
                }));
                // v19.3：第一次出现斩杀线时给一次教学气泡（localStorage 只提示一次）
                if (lethalTargetIds.size > 0 && typeof maybeShowLethalTip === 'function') maybeShowLethalTip();
            }
        }
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 3; c++) {
                const cell = _gridCellCache[r][c];
                // 增量：重置格子高亮样式与单位内容（保留 coord 与 onclick）
                cell.style.background = '';
                cell.style.boxShadow = '';
                while (cell.children.length > 1) cell.removeChild(cell.children[cell.children.length - 1]);
                // 双剑横扫锁定区域高亮（v16.37：蓄力期间持续显示，选格确定后 startDualswordCharge 设置）
                if (gameState.dualswordAOEHighlight) {
                    const isHighlighted = gameState.dualswordAOEHighlight.some(h => h.row === r && h.col === c);
                    if (isHighlighted) cell.style.background = 'rgba(255, 200, 0, 0.35)';
                }
                if (gameState.awaitingSkillTarget && gameState.skillType === "plagueCell") {
                    cell.style.background = 'rgba(80, 180, 80, 0.25)';
                }
                // 旋风踢落点高亮：原地 + 距离2的格子
                if (gameState.awaitingSkillTarget && gameState.declarativeSelectMode === "grid" && gameState.declarativeGridFilter === "distance2") {
                    const gridCaster = gameState.units.find(u => u.id === gameState.skillCasterId);
                    if (gridCaster) {
                        const gDist = Math.abs(r - gridCaster.row) + Math.abs(c - gridCaster.col);
                        if (gDist === 0 || gDist === 2) cell.style.background = 'rgba(150, 140, 255, 0.28)';
                    }
                }
                // 刀魔瞬斩落点高亮：曼哈顿距离≤2，排除敌方城池行与友方已满格
                if (gameState.awaitingSkillTarget && gameState.declarativeSelectMode === "grid" && gameState.declarativeGridFilter === "bladeDemonTeleport") {
                    const gridCaster = gameState.units.find(u => u.id === gameState.skillCasterId);
                    if (gridCaster) {
                        const gDist = Math.abs(r - gridCaster.row) + Math.abs(c - gridCaster.col);
                        const bdEnemyCastleRow = gridCaster.side === SIDE_PLAYER0 ? 0 : 4;
                        if (gDist <= 2 && r !== bdEnemyCastleRow && canAddUnit(r, c, gridCaster.side, gridCaster)) {
                            cell.style.background = 'rgba(190, 80, 255, 0.30)';
                        }
                    }
                }
                // 游击兵突袭落点高亮：距离1或3（走3步可折返，跳格直达）——深绿色
                if (gameState.awaitingSkillTarget && gameState.declarativeSelectMode === "grid" && gameState.declarativeGridFilter === "guerrillaDist3") {
                    const gridCaster = gameState.units.find(u => u.id === gameState.skillCasterId);
                    if (gridCaster) {
                        const gDist = Math.abs(r - gridCaster.row) + Math.abs(c - gridCaster.col);
                        if (gDist === 1 || gDist === 3) cell.style.background = 'rgba(0, 128, 0, 0.40)';
                    }
                }
                // 绫罗放绫罗/位移留绫罗范围高亮（九宫格/周围一圈，含斜对角四格）
                if (gameState.awaitingSkillTarget && gameState.declarativeSelectMode === "grid" && (gameState.declarativeGridFilter === "nearby1" || gameState.declarativeGridFilter === "adjacent1")) {
                    const gridCaster = gameState.units.find(u => u.id === gameState.skillCasterId);
                    if (gridCaster) {
                        const gdr = Math.abs(r - gridCaster.row), gdc = Math.abs(c - gridCaster.col);
                        const inRange = gameState.declarativeGridFilter === "nearby1"
                            ? (gdr <= 1 && gdc <= 1)
                            : (gdr <= 1 && gdc <= 1 && !(gdr === 0 && gdc === 0));
                        if (inRange) cell.style.background = 'rgba(150, 140, 255, 0.22)';
                    }
                }
                // 赫菲斯托斯方块显示
                if ((gameState.hephaestusBlocks || []).some(b => b.row === r && b.col === c)) {
                    cell.style.background = 'rgba(150, 120, 80, 0.55)';
                    cell.style.boxShadow = 'inset 0 0 0 2px rgba(120, 90, 50, 0.8)';
                }
                // 雷兵地雷显示：已埋雷 💣（蓝方雷=蓝底、红方雷=红底，阵营区分），待埋雷 ⚠️（橙底）
                const _mineHere = (gameState.mineCells || []).find(m => m.row === r && m.col === c);
                if (_mineHere) {
                    if (_mineHere.side === 0) {
                        cell.style.background = 'rgba(70, 120, 220, 0.45)';
                        cell.style.boxShadow = 'inset 0 0 0 2px rgba(60, 100, 200, 0.9)';
                    } else {
                        cell.style.background = 'rgba(200, 60, 40, 0.45)';
                        cell.style.boxShadow = 'inset 0 0 0 2px rgba(180, 40, 30, 0.9)';
                    }
                    cell.innerHTML += '<div style="position:absolute;top:2px;left:2px;font-size:14px;z-index:5">💣</div>';
                } else if (gameState.units.some(u => u.cardName === "雷兵" && u.minePending && u.minePending.row === r && u.minePending.col === c)) {
                    cell.style.background = 'rgba(220, 140, 40, 0.30)';
                    cell.innerHTML += '<div style="position:absolute;top:2px;left:2px;font-size:14px;z-index:5">⚠️</div>';
                }
                // 绫罗标记显示
                if (gameState.units.some(u => u.cardName === "绫罗" && u.riluoPlaced && u.riluoRow === r && u.riluoCol === c)) {
                    cell.style.background = 'rgba(240, 130, 160, 0.4)';
                    cell.style.boxShadow = 'inset 0 0 0 2px rgba(200, 80, 120, 0.8)';
                }
                // 可移动格高亮（淡蓝）：仅选中己方单位且尚有移动次数时；集合随移动方式变化
                // v19.2：额外挂 movable-cell 类供色盲辅助叠加 ➤ 形状符号
                const _isMovableCell = isMovableCell(r, c);
                cell.classList.toggle('movable-cell', _isMovableCell);
                if (_isMovableCell) { cell.style.background = 'rgba(125,200,255,0.30)'; cell.style.boxShadow = 'inset 0 0 0 2px rgba(90,170,255,0.75)'; }
                // 镜中人攻击选格高亮
                if (gameState.awaitingMirrorAttack) {
                    const atkUnit = gameState.units.find(u => u.id === gameState.mirrorAttackUnitId);
                    if (atkUnit) {
                        const adist = Math.abs(r - atkUnit.row) + Math.abs(c - atkUnit.col);
                        if (adist <= 1) cell.style.background = 'rgba(255, 180, 80, 0.35)';
                    }
                }
                // 双剑攻击选格高亮（v16.37）：横扫3格（前2行左右各1 + 前3行同列），点击任意高亮格确定蓄力
                if (gameState.awaitingDualswordAttack) {
                    const dsUnit = gameState.units.find(u => u.id === gameState.dualswordAttackUnitId);
                    if (dsUnit && typeof calcDualswordAOECells === 'function') {
                        const sweepCells = calcDualswordAOECells(dsUnit);
                        if (sweepCells.some(h => h.row === r && h.col === c)) cell.style.background = 'rgba(255, 200, 0, 0.40)';
                    }
                }
                cell.classList.toggle('placeable-cell', placeableCells.has(r + "," + c));
                const unitsHere = getUnitsAt(r, c);
                if (unitsHere.length > 0) {
                    unitsHere.forEach(unit => {
                        // 修复：复活甲待复活尸体（pendingRevive）不在场上渲染（隐藏尸体，复活时回到原位）；
                        // 注意：镜中人镜像（life=0, isMirror）是幽灵实体，必须正常显示，不能用 life<=0 过滤
                        if (unit.pendingRevive) return;
                        const unitDiv = document.createElement('div');
                        unitDiv.className = 'unit';
                        if (unit.isMirror) { unitDiv.classList.add('mirror-unit'); unitDiv.style.opacity = '0.7'; unitDiv.style.borderStyle = 'dashed'; }
                        if (unit.stun > 0) unitDiv.classList.add('stunned');
                        unitDiv.setAttribute('data-side', unit.side);
                        unitDiv.dataset.unitId = unit.id;   // v18.72：中键静默拷贝按 id 找回单位（仅数据属性，不改任何显示/交互）
                        if (isLocalTurn && gameState.selectedUnitId === unit.id) unitDiv.classList.add('selected-unit');
                        // 技能选中高亮（声明式多选模式）
                        if (gameState.declarativeSelected && gameState.declarativeSelected.includes(unit.id)) unitDiv.style.boxShadow = '0 0 0 2px #ff9800';
                        let isTargetable = false;
                        if (gameState.awaitingSkillTarget) {
                            const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
                            if (caster) {
                                const targetableUnits = getSkillTargetableUnits(caster);
                                if (targetableUnits.some(u => u.id === unit.id)) isTargetable = true;
                            }
                        }
                        if (isTargetable) unitDiv.classList.add('targetable');
                        // 装备穿戴目标高亮
                        if (gameState.awaitingEquipmentTarget) {
                            const eqDef = getEquipmentDef(gameState.equipmentPendingId);
                            if (unit.side === gameState.equipmentBuyerSide && !hasEquipment(unit) && unit.life > 0 && !(unit.isAssimilator && eqDef && eqDef.buffsMaxLife)) {
                                unitDiv.classList.add('targetable');
                            }
                        }
                        // 巫师·转嫁目标高亮（v16.80）：确认转移后可直接在地图上点击的敌方单位（紫色光晕，区别于技能金色/攻击红色）
                        if (wizardTransferTargetIds && wizardTransferTargetIds.has(unit.id)) unitDiv.classList.add('wizard-transfer-target');
                        if (hunterTargetIds && hunterTargetIds.has(unit.id)) unitDiv.classList.add('hunter-execute-target');
                        // 选中己方单位时高亮可攻击的敌方单位
                        if (attackableUnitIds.includes(unit.id)) unitDiv.classList.add('attackable-enemy');
                        // v19.0：斩杀线——本次攻击必死的敌方叠加金红双环+💀徽标（覆盖普通攻击红环）
                        if (lethalTargetIds.has(unit.id)) unitDiv.classList.add('lethal-target');
                        unitDiv.style.setProperty('--unit-bg', unit.side === 0 ? 'linear-gradient(160deg, #3a7dad 0%, #2a5d8a 50%, #1a4568 100%)' : 'linear-gradient(160deg, #a85040 0%, #8b3c2c 50%, #6a2818 100%)');
                        // 蓄力状态光晕
                        if (unit.isCharging) unitDiv.classList.add('charging-normal');
                        if (unit.superCharging) unitDiv.classList.add('charging-super');
                        if (unit.isSweepCharging) unitDiv.classList.add('charging-sweep');
                        // 计算血条比例：绿色=生命，蓝色=护盾（含蓄势护盾），紫色=暗影纱法术护盾
                        // 三段总长恒为 100%：生命+护盾超过上限时等比压缩，血条总长度不变
                        const maxLife = unit.maxLife || (CARD_LIBRARY.find(c => c.name === unit.cardName)?.life || unit.life);
                        const shieldTotalBar = Math.max(0, (unit.shieldValue || 0) + (unit.braceShield || 0));
                        const magicShieldBar = Math.max(0, unit.magicShieldValue || 0);
                        const hpUnits = Math.max(0, unit.life);
                        const barDenom = Math.max(maxLife, hpUnits + shieldTotalBar + magicShieldBar) || 1;
                        const hpPct = Math.min(100, (hpUnits / barDenom) * 100);
                        const shieldPct = Math.min(100 - hpPct, (shieldTotalBar / barDenom) * 100);
                        const magicPct = Math.min(100 - hpPct - shieldPct, (magicShieldBar / barDenom) * 100);
                        const lifeRatio = maxLife > 0 ? (unit.life / maxLife) * 100 : 0;
                        const hpColor = lifeRatio > 60 ? '#4ade80' : lifeRatio > 30 ? '#fbbf24' : '#ef4444';
                        // v19.1：白色「即将损失」覆盖段（斩杀时为金色）。作为绝对定位覆盖层，
                        // 不参与现有 生命/护盾/法术护盾 三段的 flex 比例，也不改变任何血条语义。
                        let previewPct = 0;
                        let previewLeft = 0;
                        let previewLethal = false;
                        if (previewAttacker && attackableUnitIds.includes(unit.id)) {
                            try {
                                const hpLoss = previewBasicAttackHpLoss(previewAttacker, unit);
                                if (hpLoss > 0) {
                                    previewPct = Math.min(100, (hpLoss / barDenom) * 100);
                                    previewLeft = Math.max(0, hpPct - previewPct);
                                    previewLethal = lethalTargetIds.has(unit.id);
                                }
                            } catch (e) { previewPct = 0; }  // 展示层容错：预览失败不影响棋盘渲染
                        }
                        // 护盾数值并入血条文字（取代原先独立的 🛡N 徽标与 🔮🛡 状态图标）
                        const shieldTxt = shieldTotalBar > 0 ? `<span class="hp-shield-txt">🛡${shieldTotalBar}</span>` : '';
                        const magicTxt = magicShieldBar > 0 ? `<span class="hp-magic-txt">🔮${magicShieldBar}</span>` : '';
                        // 状态图标（规范化，单字符+数字）
                        let statusIcons = '';
                        // v19.0：斩杀线💀徽标放状态行内联——.unit 的 overflow:hidden 会裁掉伸出边角的角标，内联永不遮挡
                        if (lethalTargetIds.has(unit.id)) statusIcons += `<span class="si lethal" title="斩杀线：本次攻击必死">💀</span>`;
                        if (unit.stun > 0) statusIcons += `<span class="si stun" title="眩晕${unit.stun}回合">💫${unit.stun}</span>`;
                        if (unit.silenced > 0) statusIcons += `<span class="si silence" title="沉默${unit.silenced}回合">🔇${unit.silenced}</span>`;
                        if (unit.eagleEyeTurns > 0) statusIcons += `<span class="si blind" title="致盲${unit.eagleEyeTurns}回合">👁️${unit.eagleEyeTurns}</span>`;
                        if (unit.shaLinBindTurn > 0) statusIcons += `<span class="si bind" title="定身${unit.shaLinBindTurn}回合">🔗${unit.shaLinBindTurn}</span>`;
                        if (unit.invincibleTurns > 0) statusIcons += `<span class="si invincible" title="无敌${unit.invincibleTurns}回合">🛡️${unit.invincibleTurns}</span>`;
                        if (unit.absoluteImmunityTurns > 0) statusIcons += `<span class="si absolute" title="绝对免疫${unit.absoluteImmunityTurns}回合">✨${unit.absoluteImmunityTurns}</span>`;
                        if ((unit.stallStacks || 0) > 0) statusIcons += `<span class="si stall" title="反噬${unit.stallStacks}层（达2层下场）">⏸️${unit.stallStacks}</span>`;
                        if ((gameState.kissMarks || []).some(k => k.unitId === unit.id)) statusIcons += `<span class="si kiss" title="带邪吻标记">💋</span>`;  // 邪吻标记（纯emoji，不带文字）
                        if ((gameState.flatter || []).some(f => f.enemyUnitId === unit.id)) statusIcons += `<span class="si flatter" title="被谄媚（无法对带邪吻的友方造成任何伤害）">🎭</span>`;  // 谄媚标记（纯emoji，不带文字）
                        if ((gameState.nemesisSnipes || []).some(s => !s.settled && s.targets.some(t => t.id === unit.id))) statusIcons += `<span class="si" title="被因果狙击锁定">🔗</span>`;  // 涅墨西斯锁定标记
                        if (unit.cardName === "飞马座" && unit.carriedUnitId != null) statusIcons += `<span class="si carry" title="驮起中（霸体）">🐴</span>`;  // 飞马座驮起中
                        if (unit.carriedBy != null) statusIcons += `<span class="si carried" title="被飞马座驮起（不可自主移动）">🫳</span>`;  // 被驮友方
                        if (unit.dragonFlame) statusIcons += `<span class="si dragon" title="带龙焰标记（天龙座每回合灼烧2真伤）">🔥</span>`;  // 龙焰标记
                        if (unit.cardName === "天鹅座") statusIcons += `<span class="si swan" title="${unit.swanForm === "black" ? "黑天鹅（哀歌）" : "白天鹅（雅歌）"}">${unit.swanForm === "black" ? "🖤" : "🤍"}</span>`;  // 天鹅座形态
                        if (unit.flagBearerProtectTurn > 0) statusIcons += `<span class="si flag" title="旗手庇护${unit.flagBearerProtectTurn}回合">🚩${unit.flagBearerProtectTurn}</span>`;
                        if (unit.witchProtectReduce > 0) statusIcons += `<span class="si witch" title="魔女庇护法伤-${unit.witchProtectReduce}">🔮-${unit.witchProtectReduce}</span>`;
                        if (unit.hornRecoveryTurns > 0) statusIcons += `<span class="si horn" title="号角庇护${unit.hornRecoveryTurns}回合">📯${unit.hornRecoveryTurns}</span>`;
                        if (unit.plagueInfected) statusIcons += `<span class="si plague" title="鼠疫感染">☣️</span>`;
                        if (unit.transformUsed) statusIcons += `<span class="si transform" title="已变形">🔄</span>`;
                        if (unit.displacedByAllySkillThisTurn) statusIcons += `<span class="si nomove" title="本回合被位移，不可移动">🚫</span>`;
                        if (unit.knightSkillUsed) statusIcons += `<span class="si used" title="秒杀已用">🗡️</span>`;
                        if (unit.nextAttackDouble) statusIcons += `<span class="si boost" title="下次攻击翻倍">🍷</span>`;
                        if (unit.weaponSmithBoosted) statusIcons += `<span class="si smith" title="武器商加持攻速x2">⚙️</span>`;
                        if ((unit.spearmanCharges || 0) > 0) statusIcons += `<span class="si spearman" title="强化普攻${unit.spearmanCharges}次">🔱${unit.spearmanCharges}</span>`;
                        // v18.56：懒惰者蓄力层数直接进状态框（下次普攻法伤 = 1 + 层数；主动移动/攻击后清零）
                        if (unit.cardName === "懒惰者" && (unit.lazyCharge || 0) > 0) statusIcons += `<span class="si lazy" title="懒惰蓄力 ${unit.lazyCharge} 层 · 下次普攻法伤 ${1 + unit.lazyCharge}（主动移动或攻击后清零）">🦥${unit.lazyCharge}</span>`;
                        if (unit.braceActive) statusIcons += `<span class="si" title="蓄势反击中">💢</span>`;
                        if ((unit.counterBonus || 0) > 0) statusIcons += `<span class="si" title="反击增伤+${unit.counterBonus}">🔺${unit.counterBonus}</span>`;
                        if ((unit.fireGodBuffTurns || 0) > 0) statusIcons += `<span class="si" title="火神强化中（范围+1，攻击AOE）">🔥</span>`;
                        if (unit.tempAttackBonus > 0) statusIcons += `<span class="si buff" title="鼓舞+${unit.tempAttackBonus}">🎵+${unit.tempAttackBonus}</span>`;
                        if (unit.nextAttackBonus > 0) statusIcons += `<span class="si buff2" title="祭献+${unit.nextAttackBonus}">💪+${unit.nextAttackBonus}</span>`;
                        if (unit.cardName === "士兵" && unit.firstAttackBonus && !unit.bonusUsed) statusIcons += `<span class="si first" title="首击加成">✨</span>`;
                        // 装备显示
                        const eqDisplay = getEquipmentDisplay(unit);
                        if (eqDisplay) statusIcons += `<span class="si equipment" title="${eqDisplay.name}: ${eqDisplay.desc}">${eqDisplay.icon}</span>`;
                        if (unit.starLocks && unit.starLocks.length) statusIcons += '<span class="si" title="星坠已锁定：下个我方回合开始结算">🌠</span>';
                        if (unit._dragon && !unit._dragonReady) statusIcons += '<span class="si" title="待机：下个敌方回合开始行动">⌛</span>';
                        if (unit.pendingRevive) statusIcons += `<span class="si revive" title="复活甲待机：下个我方回合复活">💀⏳</span>`;
                        // 护盾显示：已并入血条（蓝=护盾 / 紫=法术护盾），不再单独出徽标（v11.50）
                        // 移动/攻击状态
                        const moveIcon = unit.displacedByAllySkillThisTurn ? '🚫' : (unit.moved ? '✓' : '⬆️');
                        const atkCount = unit.attacksLeftThisTurn;
                        const atkIcon = atkCount <= 0 ? '<span class="act-done">⚔</span>' : (atkCount > 1 ? `<span class="act-ok">⚔×${atkCount}</span>` : '<span class="act-ok">⚔</span>');
                        // 蓄力标记
                        let chargeTag = '';
                        if (unit.isCharging) chargeTag = '<span class="charge-tag charge-normal">蓄力</span>';
                        if (unit.superCharging) chargeTag = `<span class="charge-tag charge-super">超蓄${unit.superChargeTurnsLeft}</span>`;
                        if (unit.isSweepCharging) chargeTag = '<span class="charge-tag charge-sweep">横扫</span>';
                        if (unit.motCharging) chargeTag = `<span class="charge-tag charge-sweep">🏍️蓄力${unit.motChargeTurns || 1}/3</span>`;
                        if (unit.blazeCharging) chargeTag = `<span class="charge-tag charge-sweep">🔥蓄力${unit.blazeChargeTurns || 1}/3</span>`;
                        if (unit.qinmoCharging) chargeTag = `<span class="charge-tag charge-sweep">🎵蓄力中</span>`;
                        if (unit.cardName === "风女") {
                            let windTags = [];
                            if ((unit.windGirlEnergy || 0) > 0) windTags.push(`<span class="charge-tag charge-sweep">🌪️${unit.windGirlEnergy}</span>`);
                            if (unit.windGirlFreeMoveAvailable && !unit.windGirlFreeMoveUsed) windTags.push('<span class="charge-tag charge-sweep">💨可移动</span>');
                            if (windTags.length > 0) chargeTag = windTags.join(' ');
                        }
                        if (unit.braceActive) chargeTag = '<span class="charge-tag charge-sweep">蓄势</span>';
                        if (unit.isMirror) chargeTag = '<span class="charge-tag charge-sweep">镜像</span>';
                        if (unit.isAssimilator) chargeTag = '<span class="charge-tag charge-sweep">同化</span>';
                        if (unit.isTwinPhantom) chargeTag = '<span class="charge-tag charge-sweep">幻影</span>';
                        // 悬赏标记（3/5/7/9连杀进入悬赏，被移除时对方获得赏金；自爆死亡不发赏金，仅炸弹兵/火人能自爆）
                        const bountySelfDestructNote = (unit.cardName === "炸弹兵" || unit.cardName === "火人") ? "（自爆死亡除外）" : "";
                        const bountyTag = (unit.bountyLevel || 0) > 0 ? `<span class="bounty-tag" title="${unit.bountyLevel}级悬赏：被移除时对方获得${unit.bountyLevel}费${bountySelfDestructNote}">💰x${unit.bountyLevel}</span>` : '';
                        // 移动次数
                        const moveCount = (unit.cardName === "骑士" || unit.movesLeftThisTurn > 1) && unit.movesLeftThisTurn > 0 ? `<span class="move-count">${parseFloat(unit.movesLeftThisTurn.toFixed(2))}</span>` : '';
                        // v18.96：单位射程显示与引擎/高亮同源（天秤座按双方单位数动态 1/2/3，其余=unit.range）
                        const dispRange = (typeof getEffectiveAttackRange === 'function') ? getEffectiveAttackRange(unit) : unit.range;
                        unitDiv.innerHTML = translateText(`<div class="unit-top"><span class="unit-name">${unit.cardName}</span>${chargeTag}${bountyTag}</div><div class="hp-bar"><div class="hp-fill" style="width:${hpPct}%;background:${hpColor};"></div>${shieldPct > 0 ? `<div class="hp-shield" style="width:${shieldPct}%"></div>` : ''}${magicPct > 0 ? `<div class="hp-magic" style="width:${magicPct}%"></div>` : ''}${previewPct > 0 ? `<span class="hp-preview${previewLethal ? ' hp-preview-lethal' : ''}" style="left:${previewLeft.toFixed(2)}%;width:${previewPct.toFixed(2)}%"></span>` : ''}<span class="hp-text">❤${unit.life}${shieldTxt}${magicTxt}</span></div><div class="unit-mid"><span class="dmg-stat">${displayDmgType(unit)}${unit.dmgValue}</span><span class="range-stat">📏${dispRange}</span></div><div class="unit-bot"><span class="act-move">${moveIcon}</span>${moveCount}${atkIcon}</div>${statusIcons ? `<div class="status-bar">${statusIcons}</div>` : ''}`);
                        unitDiv.onclick = (e) => { e.stopPropagation(); handleUnitClick(unit); };
                        bindCardDetailInspect(unitDiv, () => {
                            const cardDef = CARD_LIBRARY.find(c => c.name === unit.cardName);
                            if (!cardDef) showLocalToast(trText(`图鉴中没有「${unit.cardName}」`, `Codex no " ${unit.cardName} "`));
                            return cardDef || null;
                        });
                        cell.appendChild(unitDiv);
                    });
                } else {
                    const empty = document.createElement('div');
                    empty.innerText = '⬚';
                    empty.style.fontSize = '24px';
                    empty.style.opacity = '0.4';
                    cell.appendChild(empty);
                }
            }
        }
        } // end fullRender

        const handDiv = document.getElementById('handCards');
        handDiv.innerHTML = '';
        // v19.1：仅联机对方回合轻度降透明（热座共用设备不降；AI 回合也不降，避免玩家看不清自己的牌）
        handDiv.classList.toggle('hand-remote-dim', (typeof networkActive === 'function' && networkActive()) && gameState.turn !== localSide);
        const curHand = gameState.players[localSide]?.hand || [];
        curHand.forEach((card, idx) => {
            const cardEl = document.createElement('div');
            const gradeClass = `grade-${card.grade || 3}`;
            cardEl.className = `card ${gradeClass} ${isLocalTurn && gameState.selectedCardIdx === idx && !gameState.awaitingSkillTarget ? 'selected-card' : ''}`;
            if (card.disabled) cardEl.classList.add('card-disabled');
            const empMod = gameState.kingCostMod[localSide] || 0;
            let displayCost = Math.max(0, card.cost + empMod);
            if (card.name === "狂战士") {
                const enemyCount = gameState.units.filter(u => u.side !== localSide && u.life > 0 && !u.isMirror).length;  // 镜像/尸体不算敌方单位
                const finalLife = card.life + enemyCount;
                if (finalLife >= 5) displayCost = Math.max(0, 2 + empMod);
            }
            const costExtra = empMod !== 0 ? (empMod > 0 ? `<span class="cost-up">+${empMod}</span>` : `<span class="cost-down">${empMod}</span>`) : '';
            const canAfford = infiniteManaEnabled || gameState.players[localSide].mana >= displayCost;
            const costColor = canAfford ? '#22c55e' : '#6b7280';
            // 手牌不显示被动简介小字（如骷髅「分裂放置」）——已移除 passiveName 渲染
            cardEl.innerHTML = translateText(`<div class="card-cost-badge" style="background:${costColor};">${displayCost}${costExtra}</div><div class="card-key-hint">${idx + 1}</div><div class="card-name">${card.name}${cardEnchantBadgeHtml(card)}</div><div class="card-stats"><span class="cs-hp">❤${card.life}</span><span class="cs-dmg">${displayDmgType(card)}${card.dmgValue}</span><span class="cs-range">📏${card.range}</span></div>${card.disabled ? '<div class="card-disabled-overlay">🔒</div>' : ''}`);  // 手牌不显示被动简介小字（如骷髅「分裂放置」）
            const discardBtn = document.createElement('button');
            discardBtn.innerText = translateText('弃');
            discardBtn.className = 'discard-btn';
            discardBtn.onclick = (e) => {
                e.stopPropagation();
                if (aiActing) return;
                if (blockIfPendingChoice('弃牌')) return;
                if (tutorialState && tutorialState.active) { if (typeof tutorialBlock === 'function') tutorialBlock('弃牌'); return; }
                confirmThen('discard', `确定弃掉「${card.name}」？`, () => {
                    if (networkForward({ type: 'discard', idx })) return;
                    discardCard(gameState.turn, idx);
                });
            };
            // AI 回合（aiActing）不显示，防止玩家弃 AI 方手牌；新手教程中保留按钮但禁用（不可省略）
            if (!aiActing) {
                if (tutorialState && tutorialState.active) { discardBtn.disabled = true; discardBtn.style.opacity = '0.45'; discardBtn.title = '教程中不可用'; }
                cardEl.appendChild(discardBtn);
            }
            // 无中生有：添加使用按钮（教程中隐藏）
            if (card.name === "无中生有" && !card.disabled && !(tutorialState && tutorialState.active) && !aiActing) {
                const useBtn = document.createElement('button');
                useBtn.innerText = translateText('用');
                useBtn.className = 'use-btn';  // 独立类：与「弃」按钮分开定位
                useBtn.style.background = '#2c6e6e';
                useBtn.onclick = async (e) => { e.stopPropagation(); if (aiActing) return; if (blockIfPendingChoice('使用无中生有')) return; if (networkForward({ type: 'wuzhong', idx })) return; try { await useWuzhong(gameState.turn, idx); } catch(err) { console.error(err); } };
                cardEl.appendChild(useBtn);
            }
            if (card.name === "鼠疫" && !card.disabled && !(tutorialState && tutorialState.active) && !aiActing) {
                const useBtn = document.createElement('button');
                useBtn.innerText = translateText('用');
                useBtn.className = 'use-btn';  // 独立类：与「弃」按钮分开定位
                useBtn.style.background = '#2c6e2c';
                useBtn.onclick = (e) => { e.stopPropagation(); if (aiActing) return; if (blockIfPendingChoice('使用鼠疫')) return; if (networkForward({ type: 'plague', idx })) return; try { usePlague(gameState.turn, idx); } catch(err) { console.error(err); } };
                cardEl.appendChild(useBtn);
            }
            cardEl.onclick = (e) => {
                if (aiActing) { return; }
                // v18.41：AI 回合/对方回合异常时 aiActing 可能为 false，仍不允许选牌
                if (typeof isLocalHumanTurn === 'function' && !isLocalHumanTurn()) {
                    // v19.15：联机客机可能是回合快照滞后/后台限频，请求主机补发一次状态
                    if (typeof networkIsGuest === 'function' && networkIsGuest() && typeof networkRequestSync === 'function') networkRequestSync();
                    showLocalToast(trText('⏳ 现在不是你的回合', '⏳ Not your turn'));
                    return;
                }
                // v17.68：任何选目标/选格等待期间都不允许选中手牌
                if (blockIfPendingChoice('选牌')) return;
                if (e.target === discardBtn || (e.target && e.target.className === 'discard-btn')) return; 
                // 联机：对方操作中/非自己回合禁止选中手牌（等待方不得选中操作方手牌，防止本地高亮与状态混淆）
                if (typeof networkActive === 'function' && networkActive() && typeof networkGate === 'function' && networkGate() === 'block') {
                    showLocalToast(trText('⏳ 对方操作中，无法选中手牌', '⏳ Opponent acting, cannot select cards'));
                    return;
                }
                // 技能选择目标期间，禁止点击手牌
                if (gameState.awaitingSkillTarget) { 
                    showToast(trText(`请先完成技能目标选择或取消技能`, `please complete skill target select or cancel skill`)); 
                    return; 
                } 
                if (gameState.selectedCardIdx === idx) { 
                    selectHandCard(-1); 
                    // v16.47：取消选中属于纯 UI 反馈，只弹 toast，不写战报（反复点会刷屏）
                    showLocalToast(trText('取消手牌选中', "Deselect hand card"));
                } else { 
                    // v16.46：选中手牌时自动取消场上单位选中（互斥）
                    selectHandCard(idx); 
                    showLocalToast(trText(`📌 已选手牌: ${card.name}`, `📌 pick hand: ${card.name}`));
                } 
                renderUI(); 
            };
            cardEl.__testCopyCard = card;   // v18.72：中键静默拷贝直接取这张卡的引用（不用下标，手牌增删后不会错位）
            bindCardDetailInspect(cardEl, card);
            handDiv.appendChild(cardEl);
        });

        // 渲染敌方手牌（单人无限模式：敌方不出牌，隐藏敌方手牌与敌方预牌堆）
        const enemySide = 1 - localSide;
        const enemyHandDiv = document.getElementById('enemyHandCards');
        const endlessMode = gameState.mode === 'endless';
        if (enemyHandDiv) {
            enemyHandDiv.innerHTML = '';
            const holder = enemyHandDiv.parentElement;
            if (holder) holder.style.display = endlessMode ? 'none' : '';
        }
        if (!endlessMode) gameState.players[enemySide].hand.forEach(card => {
            const cardEl = document.createElement('div');
            const gradeClass = `grade-${card.grade || 3}`;
            cardEl.className = `card enemy-card ${gradeClass}`;
            cardEl.innerHTML = translateText(`<div class="card-name">${card.name}${cardEnchantBadgeHtml(card)}</div>`);
            cardEl.__testCopyCard = card;   // v18.72：中键静默拷贝（敌方手牌）
            bindCardDetailInspect(cardEl, card);
            enemyHandDiv.appendChild(cardEl);
        });

        // 预牌堆：两排都展示，但按本机视角排布（v16.78）
        // 联机：蓝方固定蓝方在上/我方、红方在上/我方；人机：人类一侧在上/我方；热座：随当前回合方切换（共用设备需要来回切换）。
        for (let s = 0; s <= 1; s++) {
            const prepoolDiv = document.getElementById('prepoolList' + s);
            if (!prepoolDiv) continue;
            prepoolDiv.innerHTML = '';
            const sideEl = prepoolDiv.parentElement;
            if (sideEl) {
                sideEl.style.order = (s === localSide) ? '1' : '2';
                const sideLabel = sideEl.querySelector('.prepool-side-label');
                if (sideLabel) sideLabel.textContent = translateText(`${s === 0 ? '🔵' : '🔴'} ${s === localSide ? '我方' : '敌方'}`);
            }
            if (endlessMode && s === 1) {   // 单人无限模式：隐藏敌方预牌堆
                const holder2 = prepoolDiv.parentElement;
                if (holder2) holder2.style.display = 'none';
                continue;
            }
            if (prepoolDiv.parentElement && prepoolDiv.parentElement.style.display === 'none') prepoolDiv.parentElement.style.display = '';
            (gameState.players[s]?.prepool || []).forEach(card => {
                const p = document.createElement('div');
                p.className = 'prepool-card enemy-card';  // 复用 enemy-card 全部尺寸/交互样式（配色由 prepool-card 覆盖），与敌方手牌完全一致
                p.innerHTML = translateText(`<div class="card-name">${card.name}${cardEnchantBadgeHtml(card)}</div>`);  // 与敌方手牌卡统一：只显示卡名（附魔用角标）
                p.__testCopyCard = card;   // v18.72：中键静默拷贝（预牌堆，双方都算）
                bindCardDetailInspect(p, card);
                prepoolDiv.appendChild(p);
            });
        }

        document.querySelectorAll('#dynamicSkillBtn,#dynamicSkillBtn2,#dynamicPopBtn,#cancelSkillBtn,#cancelEquipBtn,#confirmDeclarativeBtn,#mirrorAtkBtn,#mirrorSwapBtn,#equipActiveBtn-pureSky,#dualswordAtkBtn,#cancelWizardTransferBtn,#cancelHunterExecuteBtn').forEach(b => b?.remove());
        // v16.80：巫师转嫁选目标期间不显示选中单位操作按钮（攻击/技能/爆牌），防止攻击结算中途并发操作
        if (isLocalTurn && gameState.selectedUnitId !== null && !getPendingChoiceState()) {
            const selectedUnit = gameState.units.find(u => u.id === gameState.selectedUnitId);
            // 只在选中己方单位且是己方回合时才显示操作按钮；AI 回合（aiActing）不显示任何操作按钮，防止玩家操作 AI 方单位/手牌
            if (selectedUnit && selectedUnit.side === gameState.turn && !aiActing) {
                // 新手教程中不显示爆牌按钮，降低自由度
                if (!(tutorialState && tutorialState.active)) {
                    const popBtn = document.createElement('button');
                    popBtn.id = 'dynamicPopBtn';
                    popBtn.className = 'pop-btn';
                    popBtn.innerText = translateText(`💥 爆牌 (移除${selectedUnit.cardName})`);
                    popBtn.style.position = 'fixed';
                    popBtn.style.bottom = '16px';
                    popBtn.style.left = '16px';
                    popBtn.style.zIndex = '1000';
                    popBtn.onclick = () => {
                        if (aiActing) return;
                        if (blockIfPendingChoice('爆牌')) return;
                        confirmThen('pop', `确定爆牌移除「${selectedUnit.cardName}」？`, () => {
                            if (networkForward({ type: 'pop', id: selectedUnit.id })) return;
                            popUnit(selectedUnit.id);
                            gameState.selectedUnitId = null;
                            renderUI();
                        });
                    };
                    document.body.appendChild(popBtn);
                }
                const cardDef = CARD_LIBRARY.find(c => c.name === selectedUnit.cardName);
                // 新手教程：仅当前步骤允许使用技能时才显示技能按钮
                const tutSkillOk = !(tutorialState && tutorialState.active) || (typeof tutorialAllowAction === 'function' && tutorialAllowAction('skill'));
                // 双子幻影：无主动技能（不显示技能按钮，卡池定义的同名技能不继承）
                if (tutSkillOk && cardDef && cardDef.skill && !selectedUnit.isTwinPhantom && !(selectedUnit.cardName === "绫罗" && selectedUnit.riluoPlaced)) {
                    const btn = document.createElement('button');
                    btn.id = 'dynamicSkillBtn';
                    btn.className = 'skill-btn';
                    // 按钮文本从 SKILL_DEFS 自动生成
                    btn.innerText = getSkillBtnText(selectedUnit, cardDef.skill);
                    btn.onclick = () => {
                        if (blockIfPendingChoice('使用技能')) return;
                        const isAegis = cardDef.skill === 'athenaAegisSkill';
                        // 雅典娜格挡：已激活（本端已知）→ 本地提示已使用，不再执行（重复点击反馈仅己方可见，不跨端）
                        if (isAegis && athenaAegis && athenaAegis.active && typeof showLocalToast === 'function') {
                            showLocalToast(trText('本回合已经使用过技能', 'This turn skill already used'));
                            return;
                        }
                        if (networkForward({ type: 'skill', id: selectedUnit.id, skillName: cardDef.skill })) {
                            // 联机客机：已转发主机执行。雅典娜格挡——本地即时反馈（首次已激活 / 重复已使用；skillUsedThisTurn 经快照同步）
                            if (isAegis && typeof showLocalToast === 'function') {
                                showLocalToast(selectedUnit.skillUsedThisTurn ? trText('本回合已经使用过技能', 'This turn skill already used') : trText('🛡️ 格挡已激活', '🛡️ Aegis activated'));
                            }
                            return;
                        }
                        useSelectedUnitSkill(selectedUnit, cardDef.skill);
                    };
                    btn.style.position = 'fixed';
                    btn.style.bottom = '16px';
                    btn.style.right = '16px';
                    btn.style.zIndex = '1000';
                    document.body.appendChild(btn);
                }
                // 绫罗：离身时显示回绫罗按钮
                if (selectedUnit.cardName === "绫罗" && selectedUnit.riluoPlaced) {
                    const returnBtn = document.createElement('button');
                    returnBtn.id = 'riluoReturnBtn';
                    returnBtn.className = 'skill-btn';
                    returnBtn.innerText = translateText(`🧵 回绫罗`);
                    returnBtn.onclick = () => { if (blockIfPendingChoice('回绫罗')) return; if (networkForward({ type: 'riluoReturn', id: selectedUnit.id })) return; performRiluoReturn(selectedUnit); };
                    returnBtn.style.position = 'fixed';
                    returnBtn.style.bottom = '16px';
                    returnBtn.style.right = '16px';
                    returnBtn.style.zIndex = '1000';
                    document.body.appendChild(returnBtn);
                }
                // 镜中人：攻击按钮 + 换位按钮
                if (selectedUnit.cardName === "镜中人") {
                    const atkBtn = document.createElement('button');
                    atkBtn.id = 'mirrorAtkBtn';
                    atkBtn.className = 'skill-btn';
                    atkBtn.innerText = translateText(`⚔️ 攻击`);
                    atkBtn.onclick = () => { if (blockIfPendingChoice('镜中人攻击')) return; if (networkForward({ type: 'mirrorAttack', id: selectedUnit.id })) return; gameState.awaitingMirrorAttack = true; gameState.mirrorAttackUnitId = selectedUnit.id; showToast(trText(`请选择要攻击的格子（自身格或相邻格）`, `please choose to attack of tile (itself tile or adjacent tile)`)); renderUI(); };
                    atkBtn.style.position = 'fixed';
                    atkBtn.style.bottom = '60px';
                    atkBtn.style.right = '16px';
                    atkBtn.style.zIndex = '1000';
                    document.body.appendChild(atkBtn);
                    const mirror = getMirrorOf(selectedUnit);
                    if (mirror) {
                        const swapBtn = document.createElement('button');
                        swapBtn.id = 'mirrorSwapBtn';
                        swapBtn.className = 'skill-btn';
                        swapBtn.innerText = translateText(selectedUnit.mirrorSwappedThisTurn ? '🪞 换位(已用)' : '🪞 换位');
                        swapBtn.onclick = () => { if (blockIfPendingChoice('镜中人换位')) return; if (networkForward({ type: 'mirrorSwap', id: selectedUnit.id })) return; performMirrorSwap(selectedUnit); };
                        swapBtn.style.position = 'fixed';
                        swapBtn.style.bottom = '104px';
                        swapBtn.style.right = '16px';
                        swapBtn.style.zIndex = '1000';
                        document.body.appendChild(swapBtn);
                    }
                }
                // 双剑（v16.37）：攻击按钮——镜中人式选格蓄力（普通攻击语义，不受致盲/技能封锁）
                if (selectedUnit.cardName === "双剑") {
                    const dsAtkBtn = document.createElement('button');
                    dsAtkBtn.id = 'dualswordAtkBtn';
                    dsAtkBtn.className = 'skill-btn';
                    dsAtkBtn.innerText = translateText(`⚔️ 攻击`);
                    dsAtkBtn.onclick = () => { if (networkForward({ type: 'dualswordAttack', id: selectedUnit.id })) return; gameState.awaitingDualswordAttack = true; gameState.dualswordAttackUnitId = selectedUnit.id; showToast(trText(`请点击高亮格子确定横扫（下个我方回合自动释放）`, `click a highlighted tile to confirm the sweep (auto release next of your turns)`)); renderUI(); };
                    dsAtkBtn.style.position = 'fixed';
                    dsAtkBtn.style.bottom = '60px';
                    dsAtkBtn.style.right = '16px';
                    dsAtkBtn.style.zIndex = '1000';
                    document.body.appendChild(dsAtkBtn);
                }
                if (cardDef && cardDef.skill2 && !(selectedUnit.cardName === "绫罗" && selectedUnit.riluoPlaced)) {
                    const btn2 = document.createElement('button');
                    btn2.id = 'dynamicSkillBtn2';
                    btn2.className = 'skill-btn';
                    btn2.innerText = getSkillBtnText(selectedUnit, cardDef.skill2);
                    btn2.onclick = () => { if (blockIfPendingChoice('使用技能')) return; if (networkForward({ type: 'skill', id: selectedUnit.id, skillName: cardDef.skill2 })) return; useSelectedUnitSkill(selectedUnit, cardDef.skill2); };
                    btn2.style.position = 'fixed';
                    btn2.style.bottom = '60px';
                    btn2.style.right = '16px';
                    btn2.style.zIndex = '1000';
                    document.body.appendChild(btn2);
                }
                // 装备主动技能按钮（碎镜等）
                const eqActions = getEquipmentActiveActions(selectedUnit);
                for (let action of eqActions) {
                    const eqBtn = document.createElement('button');
                    eqBtn.id = 'equipActiveBtn-' + action.id;
                    eqBtn.className = 'skill-btn';
                    eqBtn.innerText = action.label;
                    eqBtn.title = action.desc;
                    eqBtn.style.position = 'fixed';
                    eqBtn.style.bottom = '148px';
                    eqBtn.style.right = '16px';
                    eqBtn.style.zIndex = '1000';
                    eqBtn.onclick = () => {
                        if (blockIfPendingChoice('使用装备技能')) return;
                        if (networkForward({ type: 'equipSkill', id: selectedUnit.id })) return;
                        if (action.id === 'pureSky') activatePureSky(selectedUnit);
                    };
                    document.body.appendChild(eqBtn);
                }
            }
        }
        // 声明式技能：通用确认按钮（替代所有技能特定的确认按钮）
        if (gameState.awaitingSkillTarget && gameState.skillType === "declarative") {
            const def = SKILL_DEFS[gameState.declarativeSkillName];
            if (def && (def.confirmButton || (def.selectMode === "multi" && def.toggle))) {
                const confirmBtn = document.createElement('button');
                confirmBtn.id = 'confirmDeclarativeBtn';
                confirmBtn.className = 'skill-btn';
                const selectedCount = (gameState.declarativeSelected || []).length;
                const maxSel = gameState.declarativeMaxSelect || 1;
                confirmBtn.innerText = translateText(`✅ 确认 (${selectedCount}/${maxSel === 99 ? '∞' : maxSel})`);
                confirmBtn.style.position = 'fixed';
                confirmBtn.style.bottom = '160px';
                confirmBtn.style.right = '20px';
                confirmBtn.style.zIndex = '1000';
                confirmBtn.onclick = () => { if (networkForward({ type: 'confirmSkill' })) return; confirmDeclarativeSkill(); };
                document.body.appendChild(confirmBtn);
            } else if (def && def.confirmButton && def.targetType === "self") {
                // confirm 模式（如双剑横扫）：无目标选择，直接确认执行
                const confirmBtn = document.createElement('button');
                confirmBtn.id = 'confirmDeclarativeBtn';
                confirmBtn.className = 'skill-btn';
                const cnt = (gameState.dualswordAOEHighlight || []).length;
                confirmBtn.innerText = translateText(`✅ 确认${cnt > 0 ? ` (${cnt}格)` : ''}`);
                confirmBtn.style.position = 'fixed';
                confirmBtn.style.bottom = '160px';
                confirmBtn.style.right = '20px';
                confirmBtn.style.zIndex = '1000';
                confirmBtn.onclick = () => { if (networkForward({ type: 'confirmSkill' })) return; confirmDeclarativeSkill(); };
                document.body.appendChild(confirmBtn);
            }
        }
        if (gameState.awaitingSkillTarget) {
            const cancelBtn = document.createElement('button');
            cancelBtn.id = 'cancelSkillBtn';
            cancelBtn.className = 'cancel-btn';
            cancelBtn.innerText = translateText(`❌ 取消技能`);
            cancelBtn.style.position = 'fixed';
            cancelBtn.style.bottom = '80px';
            cancelBtn.style.right = '20px';
            cancelBtn.style.zIndex = '1000';
            // 统一走 cancelPendingInteraction（含联机转发 + toast 反馈，避免与 ESC/点击空白的行为漂移）
            cancelBtn.onclick = () => { cancelPendingInteraction(); };
            document.body.appendChild(cancelBtn);
        }
        if (gameState.awaitingGlide) {
            const glideBtn = document.createElement('button');
            glideBtn.id = 'skipGlideBtn';
            glideBtn.className = 'cancel-btn';
            glideBtn.innerText = translateText(`⏭️ 跳过滑步`);
            glideBtn.style.position = 'fixed';
            glideBtn.style.bottom = '80px';
            glideBtn.style.left = '20px';
            glideBtn.style.zIndex = '1000';
            glideBtn.onclick = () => {
                if (networkForward({ type: 'skipGlide' })) return;
                gameState.awaitingGlide = false;
                gameState.glideUnitId = null;
                addLog(trText("跳过滑步。", 'Glide skipped.'));
                renderUI();
            };
            document.body.appendChild(glideBtn);
        }
        if (gameState.awaitingMirrorAttack || gameState.awaitingDualswordAttack) {
            const cancelAtkBtn = document.createElement('button');
            cancelAtkBtn.id = 'cancelMirrorAtkBtn';
            cancelAtkBtn.className = 'cancel-btn';
            cancelAtkBtn.innerText = translateText(`❌ 取消攻击`);
            cancelAtkBtn.style.position = 'fixed';
            cancelAtkBtn.style.bottom = '80px';
            cancelAtkBtn.style.left = '20px';
            cancelAtkBtn.style.zIndex = '1000';
            cancelAtkBtn.onclick = () => { cancelPendingInteraction(); };
            document.body.appendChild(cancelAtkBtn);
        }
        // 装备穿戴选择：提供可点的取消按钮（没有 ESC 键的手机玩家也能退出）
        if (gameState.awaitingEquipmentTarget) {
            const cancelEquipBtn = document.createElement('button');
            cancelEquipBtn.id = 'cancelEquipBtn';
            cancelEquipBtn.className = 'cancel-btn';
            cancelEquipBtn.innerText = translateText(`❌ 取消装备`);
            cancelEquipBtn.style.position = 'fixed';
            cancelEquipBtn.style.bottom = '80px';
            cancelEquipBtn.style.left = '20px';
            cancelEquipBtn.style.zIndex = '1000';
            cancelEquipBtn.onclick = () => { cancelPendingInteraction(); };
            document.body.appendChild(cancelEquipBtn);
        }
        // v16.80：巫师转嫁选目标——手机端/无 ESC 玩家也能取消（取消后本次按普通攻击结算）
        if (gameState.awaitingWizardTransfer) {
            const cancelWTBtn = document.createElement('button');
            cancelWTBtn.id = 'cancelWizardTransferBtn';
            cancelWTBtn.className = 'cancel-btn';
            cancelWTBtn.innerText = translateText(`❌ 取消转移`);
            cancelWTBtn.style.position = 'fixed';
            cancelWTBtn.style.bottom = '80px';
            cancelWTBtn.style.left = '20px';
            cancelWTBtn.style.zIndex = '1000';
            cancelWTBtn.onclick = () => { cancelPendingInteraction(); };
            document.body.appendChild(cancelWTBtn);
        }
        // v17.66：猎人亡语棋盘点选——提供取消按钮（手机/无 ESC 玩家「不杀」）
        if (gameState.awaitingHunterExecute) {
            const cancelHunterBtn = document.createElement('button');
            cancelHunterBtn.id = 'cancelHunterExecuteBtn';
            cancelHunterBtn.className = 'cancel-btn';
            cancelHunterBtn.innerText = translateText(`❌ 不杀（取消秒杀）`);
            cancelHunterBtn.style.position = 'fixed';
            cancelHunterBtn.style.bottom = '80px';
            cancelHunterBtn.style.left = '20px';
            cancelHunterBtn.style.zIndex = '1000';
            cancelHunterBtn.onclick = () => { cancelPendingInteraction(); };
            document.body.appendChild(cancelHunterBtn);
        }
        } catch(err) {
            _renderUIErrors++;
            console.error('[RENDER_UI] Error:', err.message, err.stack);
            // 在页面上显示渲染错误，方便诊断
            const errDiv = document.getElementById('renderError');
            if (errDiv) errDiv.innerText = translateText('渲染错误: ') + err.message;
            else { const d = document.createElement('div'); d.id = 'renderError'; d.style.cssText = 'position:fixed;top:50%;left:50%;background:rgba(255,0,0,0.8);color:white;padding:20px;z-index:99999;font-size:16px;'; d.innerText = '渲染错误: ' + err.message; document.body.appendChild(d); }
        }
        // HUD 数值更新：元素可能缺失（如某些模式未渲染），全部加 null 保护，避免 renderUI 崩溃（H-2）
        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
        setText('p0Hp', gameState.players[0].hp);
        setText('p1Hp', gameState.players[1].hp);
        setText('p0Mana', gameState.players[0].mana);
        setText('p1Mana', gameState.players[1].mana);
        // v17.53：生命/费用改量条（手牌数不再显示）
        const setBar = (id, value, max) => {
            const el = document.getElementById(id);
            if (!el) return;
            const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
            el.style.width = (ratio * 100).toFixed(1) + '%';
        };
        setBar('p0HpBar', gameState.players[0].hp, gameState.players[0].maxHp || 10);
        setBar('p1HpBar', gameState.players[1].hp, gameState.players[1].maxHp || 10);
        setBar('p0ManaBar', gameState.players[0].mana, gameState.players[0].manaMax || 15);
        setBar('p1ManaBar', gameState.players[1].mana, gameState.players[1].manaMax || 15);
        // v19.3：紧张感反馈——城池≤3血红脉冲 + 低频心跳（音效设置门控）
        if (typeof experienceTensionTick === 'function') {
            try { experienceTensionTick(); } catch (e) { /* 展示层容错 */ }
        }
        const enemySide = 1 - localSide;
        setText('enemyHandCount', gameState.players[enemySide].hand.length);
        // v17.62：宽屏左侧模式确定后才显示标注（窄屏由 CSS 隐藏）
        {
            const deco = document.getElementById('sideModeText');
            const decoMeta = document.getElementById('sideModeMeta');
            const decoContainer = document.getElementById('sideModeDeco');
            const run = typeof roguelikeRun !== 'undefined' ? roguelikeRun : null;
            // v17.73：新手教程内部会把 gameMode 设成 'full'（借全卡池跑演示对局），
            // 模式标注必须以「教程是否进行中」优先，否则教程左上角会显示成「全卡池对战」。
            const tutorialActive = typeof tutorialState !== 'undefined' && tutorialState && tutorialState.active;
            const activeMode = tutorialActive ? 'tutorial' : (gameModeSelected ? (gameState.mode || gameMode) : null);
            const labels = {
                roguelike: '试炼塔',
                endless: '单人无限',
                ai: '人机对战',
                online: '远程联机',
                tutorial: '新手教程',
                test: '测试模式',
                full: '全卡池对战',
                custom: '自定义卡组'
            };
            const label = labels[activeMode] || '';
            const meta = activeMode === 'roguelike' && run ? `·第${run.floor}层` : '';
            if (decoContainer) decoContainer.style.visibility = label ? 'visible' : 'hidden';
            if (deco && deco.textContent !== label) deco.textContent = label;
            if (decoMeta && decoMeta.textContent !== meta) decoMeta.textContent = meta;
        }
        const bigRound = Math.max(1, Math.ceil((gameState.matchStats?.turnCount || 0) / 2));
        // v17.88：试炼塔/单人无限没有死亡回合（isDeathRound 排除这两个模式），25 大回合起不要再显示骷髅
        const showDeathPhase = bigRound >= 25 && !['roguelike', 'endless'].includes(gameState.mode);
        const phaseIcon = showDeathPhase ? '💀' : (bigRound >= 13 ? '⚡' : '');
        const phaseClass = showDeathPhase ? 'big-round-death' : (bigRound >= 13 ? 'big-round-extreme' : '');
        const turnEl = document.getElementById('turnText');
        if (turnEl) {
            turnEl.innerHTML = `<span class="big-round-badge ${phaseClass}">${phaseIcon} ${t('turn.bigRound', { n: bigRound })}</span> ${gameState.turn === 0 ? t('turn.blue') : t('turn.red')}`;
            if (gameState.mode === 'roguelike') {
                const progress = document.createElement('span');
                progress.className = 'big-round-badge';
                progress.textContent = roguelikeProgress();
                turnEl.appendChild(progress);
            }
            // AI 回合指示
            if (aiActing) {
                turnEl.innerHTML += ' <span class="turn-remote-hint ai"><i></i>' + t('turn.thinking') + '</span>';
            } else if (aiSide >= 0 && gameState.turn === aiSide) {
                turnEl.innerHTML += ' <span class="turn-remote-hint ai"><i></i>🤖 AI 行动中…</span>';
            } else if (gameState.turn !== localSide) {
                // v19.1：联机对方回合的持续指示（呼吸点）。热座的本机阵营就是当前回合方，不显示。
                const remoteLabel = (typeof networkActive === 'function' && networkActive()) ? '对方行动中…' : '等待中…';
                turnEl.innerHTML += ` <span class="turn-remote-hint"><i></i>${remoteLabel}</span>`;
            }
            // v19.3：双方城池都≤3血时提示「一击互毁」
            if (typeof isMutualThreat === 'function' && isMutualThreat()) {
                turnEl.innerHTML += ' <span class="mutual-threat-hint" title="双方城池都只剩最后一口气，先手一方可能直接终结比赛">⚔️ 一击互毁</span>';
            }
        }
        // v19.1：对方回合的等待提示 + 联机手牌轻度降透明（热座共用设备不降）
        {
            const waitHint = document.getElementById('handWaitHint');
            const isOnline = (typeof networkActive === 'function' && networkActive());
            const remoteTurn = gameState.turn !== localSide;
            const waitingOnAI = (typeof aiSide === 'number' && aiSide >= 0 && (gameState.turn === aiSide || aiActing));
            if (waitHint) {
                if (isOnline && remoteTurn) { waitHint.textContent = '⏳ 对方行动中…'; waitHint.hidden = false; }
                else if (waitingOnAI) { waitHint.textContent = '🤖 AI 思考中…'; waitHint.hidden = false; }
                else { waitHint.hidden = true; }
            }
        }
        // 测试模式按钮：DOM 中可能缺失，需判空（H-3）
        const testBtn = document.getElementById('testModeBtn');
        const resetBtnEl = document.getElementById('resetGameBtn');
        const resetLabel = resetBtnEl ? resetBtnEl.querySelector('span[data-i18n="hud.reset"], span:last-child') : null;
        const resetIcon = document.getElementById('resetGameBtnIcon');
        const poolLabel = document.querySelector('#poolBtn span');
        const isOnlineNow = typeof networkActive === 'function' && networkActive();
        if (poolLabel) poolLabel.textContent = gameState.mode === 'roguelike' ? '背包' : t('hud.pool');
        if (resetIcon) resetIcon.textContent = isOnlineNow ? '🌐' : '🔄';
        if (resetLabel) {
            // 联机/试炼塔时不要保留 data-i18n，否则语言切换/applyI18n 会把动态文案改回「重新开局」
            if (isOnlineNow || gameState.mode === 'roguelike') resetLabel.removeAttribute('data-i18n');
            else resetLabel.setAttribute('data-i18n', 'hud.reset');
            resetLabel.textContent = isOnlineNow
                ? trText('退出联机', 'Exit Online')
                : (gameState.mode === 'roguelike' ? '保存并退出' : t('hud.reset'));
        }
        if (resetBtnEl) resetBtnEl.title = isOnlineNow
            ? trText('退出当前联机对局', 'Leave the current online match')
            : (gameState.mode === 'roguelike' ? trText('保存并退出试炼塔', 'Save and exit the tower') : trText('重新开局', 'Restart'));
        if (testBtn) {
            if (gameMode === 'roguelike') {
                testBtn.style.opacity = '0.4';
                testBtn.title = '试炼塔模式下不可用';
            } else if (gameMode === 'custom' || gameMode === 'ai') {
                testBtn.style.opacity = '0.4';
                testBtn.title = trText(gameMode === 'ai' ? '人机对战模式下不可用' : '自定义卡组模式下不可用', gameMode === 'ai' ? 'Unavailable in vs AI mode' : 'Unavailable in custom deck mode');
            } else {
                testBtn.style.opacity = '1';
                testBtn.title = '';
            }
        }
        // 死亡回合操作栏（投降 / 求和 + 僵局倒计时）：进入死亡回合（>=25大回合）后常驻显示
        let drBar = document.getElementById('deathRoundBar');
        if (gameState && gameState.deathRoundActive) {
            if (!drBar) {
                const bar = document.createElement('div');
                bar.id = 'deathRoundBar';
                bar.className = 'death-round-bar';
                const sBtn = document.createElement('button');
                sBtn.type = 'button';
                sBtn.className = 'death-round-btn surrender';
                sBtn.textContent = trText('🏳️ 投降', '🏳️ Surrender');
                sBtn.title = trText('死亡回合：主动认输，对方获胜', 'Death round: concede, opponent wins');
                sBtn.onclick = () => { if (typeof requestSurrender === 'function') requestSurrender(); };
                const dBtn = document.createElement('button');
                dBtn.type = 'button';
                dBtn.className = 'death-round-btn draw';
                dBtn.textContent = trText('🤝 求和', '🤝 Offer Draw');
                dBtn.title = trText('死亡回合：申请平局，需对方同意', 'Death round: offer a draw, needs opponent agreement');
                dBtn.onclick = () => { if (typeof requestDraw === 'function') requestDraw(); };
                bar.appendChild(sBtn);
                bar.appendChild(dBtn);
                const flexRow = document.querySelector('.flex-row');
                if (flexRow && flexRow.parentNode) flexRow.parentNode.insertBefore(bar, flexRow.nextSibling);
                else document.body.appendChild(bar);
                drBar = bar;  // v16.43：新建后同步引用，供下方倒计时提示条插入
            }
            // v16.43：僵局宽限/终局倒计时——让玩家提前看到还有多少大回合，而不是突然被结算
            let warnEl = document.getElementById('deathRoundWarn');
            const warning = gameState.endgameWarning;
            if (warning) {
                if (!warnEl) {
                    warnEl = document.createElement('span');
                    warnEl.id = 'deathRoundWarn';
                    warnEl.className = 'death-round-warn';
                    drBar.insertBefore(warnEl, drBar.firstChild);
                }
                warnEl.className = 'death-round-warn ' + warning.kind;
                warnEl.textContent = warning.kind === 'blocked'
                    ? trText(`⏳ 僵局宽限：还剩 ${warning.left} 大回合`, `⏳ Stalemate grace: ${warning.left} big round(s) left`)
                    : warning.kind === 'hardLimit'
                        ? trText(`⏳ 终局倒计时：还剩 ${warning.left} 大回合`, `⏳ Endgame countdown: ${warning.left} big round(s) left`)
                        : trText(`⏳ 距强制结算：还剩 ${warning.left} 大回合`, `⏳ Forced settlement in ${warning.left} big round(s)`);
                warnEl.title = trText('倒计时结束后将按城池生命结算（生命相同才是平局）', 'When the countdown ends, settle by base HP (draw only if equal)');
            } else if (warnEl) {
                warnEl.remove();
            }
        } else if (drBar) {
            drBar.remove();
        }
        // 新手教程高亮（教程激活时在每次渲染后重新应用发光框）
        if (typeof applyTutorialHighlight === 'function' && tutorialState && tutorialState.active) {
            try { applyTutorialHighlight(); } catch(e) { /* 高亮失败不影响游戏 */ }
        }
        // 远程联机：主机渲染后标记脏，由轮询推送状态快照
        if (typeof networkMarkDirty === 'function') { try { networkMarkDirty(); } catch(e) {} }
        // v19.21：联机退出统一走 HUD「退出联机」（resetGameBtn），不再额外渲染浮动按钮；
        // 清理旧版本可能残留的浮动按钮。
        const oldNetworkExit = document.getElementById('networkExitBtn');
        if (oldNetworkExit) oldNetworkExit.remove();
        updateTowerFloorMark();
        updateTowerDifficultyMark();
    }

    document.getElementById('endTurnBtn').onclick = async () => {
        if (aiActing) { showLocalToast(trText('🤖 AI 正在行动，请稍候', "🤖 AI is acting, please wait")); return; }
        // v18.41：AI 回合/对方回合异常时 aiActing 可能为 false，仍不允许替对方结束回合
        if (typeof isLocalHumanTurn === 'function' && !isLocalHumanTurn()) {
            showLocalToast(trText('⏳ 现在不是你的回合', '⏳ Not your turn'));
            return;
        }
        if (blockIfPendingChoice('结束回合')) return;
        // 远程联机客机：乐观弹窗（确认+预牌+满手牌弃牌本地完成），选择随指令一次直达主机，避免多次往返
        if (networkIsGuest() && gameState.turn === networkMySide()) {
            const confirmed = await showConfirmLocal(trText("是否结束当前回合？", 'End the current turn?'));
            if (!confirmed) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
            const prepool = gameState.players[gameState.turn].prepool;
            const action = { type: 'endTurn', confirmed: true };
            const currentBigRound = Math.ceil((gameState.matchStats?.turnCount || 0) / 2);
            const isExtremeSpeed = currentBigRound >= 13;
            if (isExtremeSpeed && prepool.length >= 2) {
                // 极速回合：选2张预牌
                const prepick2 = await showPrepickPanel2Local(prepool);
                if (prepick2[0] === -1 || prepick2[1] === -1) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
                action.prepick2 = prepick2;
                // 计算溢出，本地先选弃牌
                const hand = gameState.players[gameState.turn].hand;
                const newCards = prepick2.map(i => prepool[i]);
                const overflow = hand.length + newCards.length - gameState.players[gameState.turn].handMax;
                if (overflow === 1) {
                    const discardIdx = await discardForNewCardLocal(gameState.turn, newCards[0]);
                    action.discardIdx = discardIdx;
                } else if (overflow >= 2) {
                    const discardIdx2 = await discardForNewCards2Local(gameState.turn, newCards);
                    action.discardIdx2 = discardIdx2;
                }
            } else if (prepool.length > 0) {
                const prepick = await showPrepickPanelLocal(prepool);
                if (prepick === -1) { showToast(trText("结束回合已取消", 'End turn cancelled.')); return; }
                action.prepick = prepick;
                // 手牌已满时（预牌将补入手牌触发弃牌），本地先选弃牌，随指令发送给主机（避免弃牌弹窗开在主机端）
                if (gameState.players[gameState.turn].hand.length >= gameState.players[gameState.turn].handMax) {
                    const selectedCard = prepool[prepick];
                    const discardIdx = await discardForNewCardLocal(gameState.turn, selectedCard);
                    action.discardIdx = discardIdx;
                }
            }
            // 预牌堆为空时不带 prepick，主机补牌后走正常转发弹窗
            networkSendAction(action);
            return;
        }
        // 远程联机：非自己回合只读；客机回合转发给主机执行
        if (networkForward({ type: 'endTurn' })) return;
        try { await endTurn(); } catch(e) { console.error(e); }
    };
    document.getElementById('resetGameBtn').onclick = async () => {
        if (aiActing) { showLocalToast(trText('🤖 AI 正在行动，请稍候', "🤖 AI is acting, please wait")); return; }
        // v19.21：远程联机时该按钮就是「退出联机」，必须先确认，避免误触直接断线。
        if (typeof networkActive === 'function' && networkActive()) {
            const confirmed = await showConfirm(trText(
                '确定退出联机吗？\n对局将立即结束，双方都会返回模式选择，本局进度不会保存。',
                'Leave the online match?\nThe match ends immediately, both players return to mode select, and progress will not be saved.'
            ));
            if (confirmed && typeof networkExitGame === 'function') networkExitGame();
            return;
        }
        if (gameState.mode === 'roguelike') {
            // v17.57：退出描述写清代价——消耗一次复活、从该层重新开局；没有复活次数时直接结束本次试炼
            const roguelikeRevives = roguelikeRun?.revives ?? 0;
            const exitMessage = roguelikeRevives > 0
                ? `退出将消耗一次复活（剩余 ${roguelikeRevives} 次），再次进入将从该层重新开局。`
                : '退出将直接结束本次试炼（复活次数已用完）。';
            if (await showConfirm(exitMessage)) {
                const settled = roguelikeAbandonBattle();
                aiGameId++;
                cancelPendingInteraction();
                if (settled) {
                    gameState.isModalOpen = false;
                    // v17.88：终局面板关闭后必须回到模式选择；与 roguelikeFinishBattle 的收尾保持一致
                    if (!await roguelikeContinue()) await startGame({ skipAuth: true });
                } else {
                    await startGame({ skipAuth: true });
                }
            }
            return;
        }
        // 新手教程：拦截重新开局
        if (tutorialState && tutorialState.active) { tutorialBlock('重新开局'); return; }
        const confirmed = await showConfirm(trText('确定要重新开局吗？当前对局进度将丢失！', "Restart the game? All match progress will be lost!"));
        if (confirmed) {
            await startGame();
        }
    };
    document.getElementById('pokedexBtn').onclick = () => showPokedex();
    document.getElementById('poolBtn').onclick = () => showCardPool();
    document.getElementById('tutorialBtn').onclick = () => showTutorial();
    document.getElementById('testModeBtn').onclick = () => { if (typeof openTestPanel === 'function') openTestPanel(); };  // 测试模式文件可移除（正式版按钮无响应）
    document.getElementById('rankBtn').onclick = () => { if (typeof fetchRankings === 'function') fetchRankings(); };
    // 取消进行中的交互（技能选目标 / 滑步 / 镜中人攻击 / 装备穿戴 / 巫师转嫁选目标），回到「尚未操作」状态。
    // 返回 true 表示确实有交互被取消（联机客机已转发主机，同样视为已处理）。
    // 与 ESC、❌取消按钮共用同一套清理，避免三处逻辑漂移。
    function cancelPendingInteraction() {
        // v17.66：猎人亡语点选——取消 = 不杀（AI 回合也可能处于等待，必须在 aiActing 拦截之前处理）
        if (gameState.awaitingHunterExecute) {
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelHunterExecute' })) return true;
            return cancelHunterExecute();
        }
        if (typeof aiActing !== 'undefined' && aiActing) return false;  // AI 行动中不打断
        if (isModalLockedByRealOverlay()) return false;  // 弹窗内的操作由弹窗自己处理（v18.55：残留锁会自愈）
        // v16.80：巫师转嫁选目标——取消后本次攻击改按普通攻击结算（与旧「弹窗取消」行为一致）
        // 客机由主机持有 awaitingWizardTransfer，取消必须转发给主机，否则主机端会永久等待
        if (gameState.awaitingWizardTransfer) {
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelWizardTransfer' })) return true;
            return cancelWizardTransfer();
        }
        if (gameState.awaitingGlide) {
            if (typeof networkForward === 'function' && networkForward({ type: 'skipGlide' })) return true;
            gameState.awaitingGlide = false;
            gameState.glideUnitId = null;
            addLog(trText("跳过滑步。", 'Glide skipped.'));
            renderUI();
            return true;
        }
        if (gameState.awaitingMirrorAttack) {
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelMirrorAttack' })) return true;
            gameState.awaitingMirrorAttack = false;
            gameState.mirrorAttackUnitId = null;
            // 取消反馈用 toast，不写战斗日志
            showToast(trText("❌ 已取消攻击", '❌ Attack cancelled'));
            renderUI();
            return true;
        }
        if (gameState.awaitingDualswordAttack) {
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelDualswordAttack' })) return true;
            gameState.awaitingDualswordAttack = false;
            gameState.dualswordAttackUnitId = null;
            // 取消反馈用 toast，不写战斗日志
            showToast(trText("❌ 已取消攻击", '❌ Attack cancelled'));
            renderUI();
            return true;
        }
        if (gameState.awaitingEquipmentTarget) {
            // v16.75：客机由主机持有 awaitingEquipmentTarget，取消必须转发给主机，不能只清本地
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelEquip' })) {
                clearEquipmentTarget();
                showLocalToast(trText("❌ 已取消装备购买", '❌ Equipment purchase cancelled'));
                return true;
            }
            clearEquipmentTarget();
            // 取消反馈用 toast，不写战斗日志（玩家不需要翻日志确认）
            showToast(trText("❌ 已取消装备购买", '❌ Equipment purchase cancelled'));
            return true;
        }
        if (gameState.awaitingSkillTarget) {
            if (typeof networkForward === 'function' && networkForward({ type: 'cancelSkill' })) return true;
            const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
            if (caster) caster.skillUsedThisTurn = false;
            clearSkillTarget();
            // 取消反馈用 toast，不写战斗日志
            showToast(trText("❌ 已取消技能释放", '❌ Skill release cancelled'));
            renderUI();
            return true;
        }
        return false;
    }

    // 点击无效区域自动取消选中（单位和手牌），并退出技能选目标/滑步/镜中人攻击/装备穿戴等界面，
    // 直接回到「尚未进行任何操作」的状态。不在棋盘格/场上单位/手牌/按钮/弹窗/教程引导面板内时生效
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (t && t.closest && t.closest('#tutorialGuidePanel, .cell, .unit, .card, button, .test-panel, .pokedex-overlay, .pokedex-detail-overlay, .tutorial-overlay, .custom-modal, .rank-overlay, .admin-overlay, .settings-overlay, .auth-overlay, .equipment-overlay')) return;
        const hadSelection = gameState.selectedUnitId !== null || gameState.selectedCardIdx !== -1;
        clearSelectionState();
        const cancelled = (typeof cancelPendingInteraction === 'function') ? cancelPendingInteraction() : false;
        // 取消交互时 cancelPendingInteraction 内部已重绘；只有「取消选中」这一种情况需要在这里补一次重绘
        if (!cancelled && hadSelection) renderUI();
    });

    // ===== 悬停提示：把浏览器原生 title 白框替换为游戏内统一 .tooltip 样式 =====
    // 状态图标（眩晕/庇护/装备/悬赏等）、按钮提示都走这里；显示期间移除原生 title，避免两层提示
    // 支持 title 与 data-tip：data-tip 用于覆盖层内按钮（如图鉴详情 ✕），手机长按不会弹原生「页面下方」提示
    let _hoverTipEl = null;
    let _hoverTipTitle = '';
    function hideHoverTip() {
        // v17.56：交给 hideTooltip 做淡出，避免直接 display:none 导致「啪」地消失
        if (typeof hideTooltip === 'function') hideTooltip();
        else { const tip = document.querySelector('.tooltip'); if (tip) tip.style.display = 'none'; }
        if (_hoverTipEl && _hoverTipTitle) _hoverTipEl.setAttribute('title', _hoverTipTitle);
        _hoverTipEl = null;
        _hoverTipTitle = '';
    }
    function showHoverTip(el, x, y) {
        const text = el.getAttribute('title') || el.getAttribute('data-tip') || '';
        if (!text || typeof showTooltip !== 'function') return;
        _hoverTipEl = el;
        _hoverTipTitle = el.hasAttribute('title') ? text : '';
        if (el.hasAttribute('title')) el.removeAttribute('title');  // 去掉原生 title（不出现白色单薄提示框）
        const tip = showTooltip(text, x, y, 0);  // 0 = 悬停期间不自动隐藏，由 mouseout/点击/滚动关闭
        if (!tip) return;
        // 按视口边界收拢，避免贴边被裁切
        const tw = tip.offsetWidth || 0, th = tip.offsetHeight || 0;
        tip.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - tw - 8)) + 'px';
        tip.style.top = Math.max(8, Math.min(y + 12, window.innerHeight - th - 8)) + 'px';
    }
    document.addEventListener('mouseover', (e) => {
        const el = e.target && e.target.closest ? e.target.closest('[title], [data-tip]') : null;
        if (!el || el === _hoverTipEl) return;
        if (_hoverTipEl) hideHoverTip();
        showHoverTip(el, e.clientX, e.clientY);
    });
    document.addEventListener('mouseout', (e) => {
        if (!_hoverTipEl) return;
        if (_hoverTipEl !== e.target && !_hoverTipEl.contains(e.target)) return;
        const to = e.relatedTarget;
        if (!to || !_hoverTipEl.contains(to)) hideHoverTip();
    });
    document.addEventListener('mousedown', hideHoverTip);
    window.addEventListener('scroll', hideHoverTip, { passive: true });
    // 最高管理员管理面板：仅 WhereIt（admin）可见；由开发者身份 window.currentDev 控制
    function updateAdminButtonVisibility() {
        const btn = document.getElementById('adminPanelBtn');
        if (!btn) return;
        // 需要有效的管理员会话 token 才显示（避免点击后必然 403；重新验证后 dev-auth 会再次刷新按钮）
        const hasAdminSession = typeof devSessionToken === 'function' ? !!devSessionToken() : true;
        const isAdmin = window.currentDev && window.currentDev.admin === true && window.currentDev.username === 'WhereIt' && hasAdminSession;
        btn.style.display = isAdmin ? 'inline-block' : 'none';
    }
    // 测试模式入口：默认隐藏；仅在完成开发者验证后显示（未验证用户看不到入口）
    function updateTestModeButtonVisibility() {
        const btn = document.getElementById('testModeBtn');
        if (!btn) return;
        const verified = (typeof devIsVerified === 'function' && devIsVerified())
            || !!(window.currentDev && window.currentDev.username);
        btn.style.display = verified ? 'inline-block' : 'none';
    }
    updateTestModeButtonVisibility();
    const adminPanelBtn = document.getElementById('adminPanelBtn');
    if (adminPanelBtn) {
        adminPanelBtn.onclick = () => { if (typeof openAdminPanel === 'function') openAdminPanel(); };
    }
    updateAdminButtonVisibility();
    document.getElementById('equipmentShopBtn').onclick = () => {
        if (aiActing) { showLocalToast(trText('🤖 AI 正在行动，请稍候', "🤖 AI is acting, please wait")); return; }
        // v17.68：任何选目标/选格等待期间都禁止打开装备商店（避免两套 pending 态并存）
        if (blockIfPendingChoice('打开装备商店')) return;
        // v16.75：客机在自己的回合直接本地渲染主机同款商店面板；选择装备后发送购买意图给主机
        if (networkActive() && networkIsGuest() && gameState.turn === networkGuestSide()) { openEquipmentShop(); return; }
        // 远程联机：非自己回合只读；主机回合的客机点击由 networkForward 拦截
        if (networkForward({ type: 'shop' })) return;
        openEquipmentShop();
    };

    // 玩家账号徽标：HUD 渲染后同步登录/退出状态（登录弹窗可能在 HUD 之前弹出）
    if (typeof updatePlayerAuthHUD === 'function') updatePlayerAuthHUD();

    // ========== 战斗反馈：浮动伤害数字、受击闪白、攻击路径 ==========

    function showFloatText(row, col, text, type = 'damage', opts) {
        const grid = document.getElementById('gameGrid');
        if (!grid) return;
        const cell = grid.children[row * 3 + col];
        if (!cell) return;
        const rect = cell.getBoundingClientRect();
        const el = document.createElement('div');
        el.className = `float-text ${type}`;
        el.textContent = text;
        el.style.left = (rect.left + rect.width / 2) + 'px';
        el.style.top = (rect.top + rect.height / 2) + 'px';
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 900);
        // 远程联机：浮动伤害数字同步给客机（localOnly：由独立 fx 消息重放的仪式飘字不再二次缓冲）
        if (!(opts && opts.localOnly) && typeof networkEffect === 'function') networkEffect('float', [row, col, text, type]);
    }

    function flashCellHit(row, col) {
        const grid = document.getElementById('gameGrid');
        if (!grid) return;
        const cell = grid.children[row * 3 + col];
        if (!cell) return;
        cell.classList.add('cell-hit-flash');
        setTimeout(() => cell.classList.remove('cell-hit-flash'), 350);
        // 远程联机：受击闪白同步给客机
        if (typeof networkEffect === 'function') networkEffect('hit', [row, col]);
    }

    function flashCellAttack(row, col) {
        const grid = document.getElementById('gameGrid');
        if (!grid) return;
        const cell = grid.children[row * 3 + col];
        if (!cell) return;
        cell.classList.add('cell-attack-flash');
        setTimeout(() => cell.classList.remove('cell-attack-flash'), 300);
        // v19.2：攻击短斩音效（节流在 playSfx 内部；客机重放 flashCellAttack 时同样播放）
        if (typeof playSfx === 'function') playSfx('attack');
        // 远程联机：攻击闪白同步给客机
        if (typeof networkEffect === 'function') networkEffect('attack', [row, col]);
    }

    function showAttackBeam(fromRow, fromCol, toRow, toCol) {
        const grid = document.getElementById('gameGrid');
        if (!grid) return;
        const fromCell = grid.children[fromRow * 3 + fromCol];
        const toCell = grid.children[toRow * 3 + toCol];
        if (!fromCell || !toCell) return;
        const r1 = fromCell.getBoundingClientRect();
        const r2 = toCell.getBoundingClientRect();
        const x1 = r1.left + r1.width / 2;
        const y1 = r1.top + r1.height / 2;
        const x2 = r2.left + r2.width / 2;
        const y2 = r2.top + r2.height / 2;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const beam = document.createElement('div');
        beam.className = 'attack-beam';
        beam.style.left = x1 + 'px';
        beam.style.top = y1 + 'px';
        beam.style.width = len + 'px';
        beam.style.transform = `rotate(${angle}deg)`;
        beam.style.transformOrigin = '0 50%';
        document.body.appendChild(beam);
        setTimeout(() => beam.remove(), 500);
        // 远程联机：攻击光束同步给客机
        if (typeof networkEffect === 'function') networkEffect('beam', [fromRow, fromCol, toRow, toCol]);
    }
