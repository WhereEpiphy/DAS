// ========== UI 浮层（图鉴/教程/测试/快捷键）==========
// showPokedex、showTutorial、openTestPanel、onGlobalKeydown


    function showPokedex() {
        const overlay = document.createElement('div');
        overlay.className = 'pokedex-overlay';
        const panel = document.createElement('div');
        panel.className = 'pokedex-panel';
        panel.innerHTML = translateText(`
            <h2>📖 单位图鉴</h2>
            <div class="pokedex-controls">
                <button data-grade="all" class="active">全部</button>
                <button data-grade="1">⭐ 1级</button>
                <button data-grade="2">⭐⭐ 2级</button>
                <button data-grade="3">⭐⭐⭐ 3级</button>
                <span class="pokedex-sort-group">
                    <button data-sort="time" class="sort-btn active">🕐 最新</button>
                    <button data-sort="name" class="sort-btn">🔤 名称</button>
                </span>
                <input type="text" class="pokedex-search" placeholder="🔍 搜索名称" id="pokedexSearch">
            </div>
            <div class="pokedex-scroll">
                <div class="pokedex-grid" id="pokedexGrid"></div>
            </div>
        `);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);

        // 右上角 ✕ 关闭（与排行榜/管理面板一致）
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        let lastInventoryKey = '';
        let currentGrade = 'all';
        let searchTerm = '';
        let currentSort = 'time';  // 'time'=最新在前 | 'name'=名称拼音A-Z
        function renderGrid() {
            const gridDiv = panel.querySelector('#pokedexGrid');
            let filtered = CARD_LIBRARY.filter(card => {
                if (card.token) return false;   // 龙兵等敌方专属 token 不进图鉴
                if (currentGrade !== 'all' && card.grade != currentGrade) return false;
                if (searchTerm && !card.name.toLowerCase().includes(searchTerm.toLowerCase())) return false;
                return true;
            });
            if (currentSort === 'time') {
                // 时间顺序：最新改动在前（CARD_LAST_CHANGED 版本号大的在前；未收录卡按 v1.0 排最旧）
                filtered.sort((a,b) => (cardVersionNum(CARD_LAST_CHANGED[b.name] || 'v1.0')) - (cardVersionNum(CARD_LAST_CHANGED[a.name] || 'v1.0')) || a.name.localeCompare(b.name, 'zh'));
            } else {
                // 名称顺序：拼音 A→Z（zh collation 即按拼音）
                filtered.sort((a,b) => a.name.localeCompare(b.name, 'zh'));
            }
            gridDiv.innerHTML = '';
            filtered.forEach(card => {
                const cardDiv = document.createElement('div');
                cardDiv.className = 'pokedex-card';
                cardDiv.__testCopyCard = card;   // v18.73：图鉴内中键静默拷贝（仅开发者验证 + 本局测试模式，见 test-panel.js）
                const gradeLabel = card.grade === 1 ? trText('传说', 'Legendary') : card.grade === 2 ? trText('史诗', 'Epic') : trText('普通', 'Common');
                const gradeIcon = '⭐'.repeat(card.grade || 1);
                cardDiv.innerHTML = translateText(`
                    <div class="pokedex-card-header">
                        <b>${card.name}</b>
                        <span class="pokedex-grade-tag grade-${card.grade}">${gradeIcon} ${gradeLabel}</span>
                    </div>
                    <div class="pokedex-card-stats">💰${card.cost} ❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range} 🏃${card.speed}${card.extraAttacks ? ' ×' + (1 + card.extraAttacks) : ''}</div>
                `);
                cardDiv.onclick = () => showPokedexDetail(card, overlay);
                gridDiv.appendChild(cardDiv);
            });
        }
        const gradeBtns = panel.querySelectorAll('[data-grade]');
        gradeBtns.forEach(btn => {
            btn.onclick = () => {
                gradeBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentGrade = btn.getAttribute('data-grade');
                renderGrid();
            };
        });
        const sortBtns = panel.querySelectorAll('[data-sort]');
        sortBtns.forEach(btn => {
            btn.onclick = () => {
                sortBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentSort = btn.getAttribute('data-sort');
                renderGrid();
            };
        });
        const searchInput = panel.querySelector('#pokedexSearch');
        searchInput.oninput = (e) => {
            searchTerm = e.target.value;
            renderGrid();
        };
        renderGrid();
        // v18.55：关闭图鉴后同步弹窗锁（详情曾把它置 true，残留会拦住选牌/回合流程）
        closeBtn.onclick = () => { overlay.remove(); releaseModalLockIfNoOverlay(); };
    }

    // ========== 卡池查看（游戏主界面） ==========
    // 卡池 = 完整牌池 - 占用（手牌 + 预牌堆 + 场上单位）；死亡/爆牌移除的单位自动回到卡池（动态计算）
    // 全卡池模式（customDecks===null）：双方共享一个卡池，完整牌池 = CARD_LIBRARY 按 grade 上限（1级×1/2级×2/3级×3）
    // 预设/自定义卡组：分我方/敌方卡池，完整牌池 = 该方 customDecks[p0/p1] 按 grade 上限
    function buildCardPoolMap(side) {
        const gradeLimit = { 1: 1, 2: 2, 3: 3 };
        if (gameState.mode === 'roguelike') {
            return roguelikeRun.deck.map(kind => ({
                card: CARD_TEMPLATES[kind.cardId],
                serial: kind.serial,
                enchant: kind.enchant,
                count: kind.count,
                remaining: [...gameState.players[side].deck, ...gameState.players[side].prepool, ...gameState.players[side].hand]
                    .filter(card => card.roguelikeSerial === kind.serial).length
            }));
        }
        const pool = new Map(); // 卡名 -> { card, count }
        let names = null;
        if (customDecks) {
            names = side === 0 ? customDecks.p0 : customDecks.p1;
        }
        for (const card of CARD_LIBRARY) {
            if (card.token) continue;   // 敌方专属 token 不进卡池
            if (names && !names.includes(card.name)) continue;
            const limit = gradeLimit[card.grade] || 1;
            const entry = pool.get(card.name);
            if (entry) entry.count += limit;
            else pool.set(card.name, { card, count: limit });
        }
        // 扣减占用：手牌 / 预牌堆 / 场上单位（镜像幽灵实体不占用卡池）
        const sides = customDecks ? [side] : [0, 1];
        const consume = (name) => {
            const entry = pool.get(name);
            if (entry && entry.count > 0) entry.count--;
        };
        for (const s of sides) {
            for (const c of gameState.players[s].hand) if (!c._fromTestPanel) consume(c.name);  // 测试添加的卡不占用卡池（不扣减牌数）
            for (const c of gameState.players[s].prepool) if (!c._fromTestPanel) consume(c.name);
            for (const u of gameState.units) if (u.side === s && !u.isMirror && !u._fromTestPanel) consume(u.cardName);
        }
        return pool;
    }

    function showCardPool() {
        const overlay = document.createElement('div');
        overlay.className = 'pokedex-overlay';
        const panel = document.createElement('div');
        panel.className = 'pokedex-panel';
        panel.innerHTML = translateText(`
            <h2>${gameState.mode === 'roguelike' ? '🎒 背包' : '📚 卡池'}</h2>
            <div class="pokedex-controls">
                <button data-grade="all" class="active">全部</button>
                <button data-grade="1">⭐ 1级</button>
                <button data-grade="2">⭐⭐ 2级</button>
                <button data-grade="3">⭐⭐⭐ 3级</button>
                ${gameState.mode === 'roguelike' ? '<label>费用 <select id="poolCost"><option value="all">全部</option><option value="1">1 费</option><option value="2">2 费</option><option value="3">3 费及以上</option></select></label>' : ''}
                <input type="text" class="pokedex-search" placeholder="🔍 搜索名称" id="poolSearch">
            </div>
            <div class="pool-summary" id="poolSummary"></div>
            <div class="pokedex-scroll">
                <div class="pokedex-grid" id="poolGrid"></div>
            </div>
        `);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);

        // 右上角 ✕ 关闭（与排行榜/管理面板一致）
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        const isRoguelike = gameState.mode === 'roguelike';
        const sharedPool = !customDecks && !isRoguelike;
        // 预设/自定义卡组：上方加「我方/敌方」切换（本地玩家视角；联机按自己阵营显示）
        let currentSide = 0; // 默认我方
        if (!sharedPool && !isRoguelike) {
            const mySide = gameState.mode === 'roguelike' ? 0 : getLocalSide();
            currentSide = mySide;
            const toggle = document.createElement('div');
            toggle.className = 'pool-side-toggle';
            toggle.innerHTML = translateText(`<button data-side="0" class="${currentSide === 0 ? 'active' : ''}">🔵 我方卡池</button><button data-side="1" class="${currentSide === 1 ? 'active' : ''}">🔴 敌方卡池</button>`);
            panel.insertBefore(toggle, panel.querySelector('.pokedex-controls'));
            toggle.querySelectorAll('[data-side]').forEach(btn => {
                btn.onclick = () => {
                    toggle.querySelectorAll('[data-side]').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    currentSide = parseInt(btn.getAttribute('data-side'), 10);
                    renderPool();
                };
            });
        }

        let currentGrade = 'all';
        let currentCost = 'all';
        let searchTerm = '';
        // v17.88：面板刷新 key 必须和 lastInventoryKey 同口径（含金币），否则定时器每 300ms 都会重绘
        const roguelikeInventoryKey = pool => pool.map(entry => entry.serial + ':' + entry.count + ':' + entry.remaining).join('|')
            + '|coins:' + ((typeof roguelikeRun !== 'undefined' && roguelikeRun) ? roguelikeRun.coins : 0);
        function renderPool() {
            const gridDiv = panel.querySelector('#poolGrid');
            const summaryDiv = panel.querySelector('#poolSummary');
            const pool = buildCardPoolMap(currentSide);
            if (isRoguelike) lastInventoryKey = roguelikeInventoryKey(pool);
            let entries = (isRoguelike ? pool : [...pool.values()]).filter(e => {
                if (currentGrade !== 'all' && e.card.grade != currentGrade) return false;
                if (currentCost !== 'all' && (currentCost === '3' ? e.card.cost < 3 : e.card.cost != currentCost)) return false;
                if (searchTerm && !e.card.name.toLowerCase().includes(searchTerm.toLowerCase())) return false;
                return true;
            });
            entries.sort((a, b) => a.card.grade - b.card.grade || a.card.name.localeCompare(b.card.name, 'zh') || (a.serial || 0) - (b.serial || 0));
            // 试炼塔统计背包拥有量，普通卡池统计当前可用量。
            let totalLeft = 0;
            for (const e of (isRoguelike ? pool : pool.values())) totalLeft += e.count;
            const leftKinds = isRoguelike ? pool.length : [...pool.values()].filter(e => e.count > 0).length;
            const backpackCoins = (isRoguelike && typeof roguelikeRun !== 'undefined' && roguelikeRun) ? roguelikeRun.coins : null;
            summaryDiv.innerHTML = translateText(isRoguelike
                ? `背包 <b>${totalLeft}</b> 张 / <b>${leftKinds}</b> 种 · 💰 <b>${backpackCoins}</b> 金币`
                : sharedPool
                    ? `公共卡池：剩余 <b>${totalLeft}</b> 张 / <b>${leftKinds}</b> 种`
                    : `当前查看 <b>${currentSide === 0 ? '🔵 我方' : '🔴 敌方'}</b> 卡池：剩余 <b>${totalLeft}</b> 张 / <b>${leftKinds}</b> 种`);
            gridDiv.innerHTML = '';
            if (entries.length === 0) {
                gridDiv.innerHTML = translateText('<div style="color:#8a7a66;padding:20px;text-align:center;">无符合条件的卡牌</div>');
                return;
            }
            entries.forEach(e => {
                // 肉鸽：显示叠加附魔后的数值（否则玩家看到的还是模板数值，会以为附魔没生效）
                const card = (isRoguelike && typeof roguelikeAffixedCard === 'function')
                    ? roguelikeAffixedCard(e.card, e.enchant) : e.card;
                const cardDiv = document.createElement('div');
                cardDiv.className = 'pokedex-card' + (e.count <= 0 ? ' pool-empty' : '');
                const gradeLabel = card.grade === 1 ? trText('传说', 'Legendary') : card.grade === 2 ? trText('史诗', 'Epic') : trText('普通', 'Common');
                const gradeIcon = '⭐'.repeat(card.grade || 1);
                cardDiv.innerHTML = translateText(`
                    <div class="pokedex-card-header">
                        <b>${card.name}</b>
                        <span class="pokedex-grade-tag grade-${card.grade}">${gradeIcon} ${gradeLabel}</span>
                    </div>
                    <div class="pokedex-card-stats">💰${card.cost} ❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range} 🏃${card.speed}${card.extraAttacks ? ' ×' + (1 + card.extraAttacks) : ''}</div>
                    <div class="pool-count ${e.count <= 0 ? 'zero' : ''}">${isRoguelike ? '#' + e.serial + ' · ' : ''}${e.count} 张${isRoguelike && roguelikeRun.status === 'battle' ? '（本层剩 ' + e.remaining + '）' : ''}${isRoguelike && e.enchant ? ' · ' + ({ low: '低级', mid: '中级', high: '高级' }[e.enchant.tier] || '') + ' · ' + (ROGUELIKE_AFFIXES.find(affix => affix.id === e.enchant.affixId)?.name || '附魔') : ''}</div>
                `);
                cardDiv.onclick = () => showPokedexDetail(card, overlay);
                gridDiv.appendChild(cardDiv);
            });
        }
        const gradeBtns = panel.querySelectorAll('[data-grade]');
        gradeBtns.forEach(btn => {
            btn.onclick = () => {
                gradeBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentGrade = btn.getAttribute('data-grade');
                renderPool();
            };
        });
        const searchInput = panel.querySelector('#poolSearch');
        searchInput.oninput = (e) => {
            searchTerm = e.target.value;
            renderPool();
        };
        const costSelect = panel.querySelector('#poolCost');
        if (costSelect) costSelect.onchange = event => { currentCost = event.target.value; renderPool(); };
        renderPool();
        const refreshTimer = isRoguelike ? setInterval(() => {
            if (!overlay.isConnected) { clearInterval(refreshTimer); return; }
            const currentKey = roguelikeInventoryKey(buildCardPoolMap(currentSide));
            if (currentKey !== lastInventoryKey) renderPool();
        }, 300) : null;
        closeBtn.onclick = () => { if (refreshTimer) clearInterval(refreshTimer); overlay.remove(); releaseModalLockIfNoOverlay(); };
        overlay.addEventListener('click', event => { if (event.target === overlay && refreshTimer) clearInterval(refreshTimer); });
    }

    // ========== v16.50：角色机制详情使用说明 ==========
    function showDetailHelp() {
        if (document.querySelector('.detail-help-overlay')) return;
        const overlay = document.createElement('div');
        overlay.className = 'detail-help-overlay';
        overlay.innerHTML = translateText(`
            <div class="detail-help-panel" role="dialog" aria-modal="true" aria-label="角色机制查看说明">
                <button type="button" class="rank-close-btn detail-help-close" aria-label="关闭">✕</button>
                <h2>❓ 不清楚角色机制？</h2>
                <p class="detail-help-lead">不用退出对局：<b>右键</b>或<b>长按</b>任意卡牌 / 单位，就能看到它的<b>完整属性、被动、主动技能</b>与状态说明。</p>
                <div class="detail-help-devices">
                    <div class="detail-help-device">
                        <span class="dh-icon">🖱️</span>
                        <b>电脑</b>
                        <span>右键点击卡牌或单位</span>
                    </div>
                    <div class="detail-help-device">
                        <span class="dh-icon">👆</span>
                        <b>手机 / 平板</b>
                        <span>长按约 0.5 秒后松手</span>
                    </div>
                </div>
                <h3>这些地方都可以查看</h3>
                <div class="detail-help-grid">
                    <span>🃏 我方手牌</span>
                    <span>⚔️ 场上单位</span>
                    <span>🂠 敌方手牌</span>
                    <span>📚 预牌堆</span>
                    <span>🔄 结束回合选预牌</span>
                    <span>🧱 选卡组时</span>
                </div>
                <p class="detail-help-note">长按只是看详情，不会把牌打出去，也不会选中单位；普通点击仍然是正常选牌 / 选单位。</p>
                <div class="detail-help-actions">
                    <button type="button" class="detail-help-ok" id="detailHelpOk">知道了</button>
                    <button type="button" class="detail-help-primary" id="detailHelpPokedex">📖 打开完整图鉴</button>
                </div>
            </div>
        `);
        document.body.appendChild(overlay);
        // v16.51：锁定背景滚动。桌面 wheel 不再滚到棋盘/日志；iOS 用 position:fixed 防止 body 跟随滚动。
        const body = document.body;
        const scrollY = window.scrollY || window.pageYOffset || 0;
        const prevBodyStyle = {
            overflow: body.style.overflow,
            position: body.style.position,
            top: body.style.top,
            left: body.style.left,
            right: body.style.right,
            width: body.style.width,
        };
        body.classList.add('detail-help-scroll-lock');
        body.style.overflow = 'hidden';
        body.style.position = 'fixed';
        body.style.top = `-${scrollY}px`;
        body.style.left = '0';
        body.style.right = '0';
        body.style.width = '100%';

        const panel = overlay.querySelector('.detail-help-panel');
        // 浮层空白处滚轮/触摸不穿透；面板内部仍可正常滚动，滚到边缘不把背景带走
        overlay.addEventListener('wheel', (e) => {
            if (!panel.contains(e.target)) e.preventDefault();
        }, { passive: false });
        overlay.addEventListener('touchmove', (e) => {
            if (!panel.contains(e.target)) e.preventDefault();
        }, { passive: false });
        panel.addEventListener('wheel', (e) => {
            const atTop = panel.scrollTop <= 0 && e.deltaY < 0;
            const atBottom = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 1 && e.deltaY > 0;
            if (atTop || atBottom) e.preventDefault();
        }, { passive: false });

        let escRemove = null;
        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            if (escRemove) escRemove();
            overlay.remove();
            releaseModalLockIfNoOverlay();
            body.classList.remove('detail-help-scroll-lock');
            body.style.overflow = prevBodyStyle.overflow;
            body.style.position = prevBodyStyle.position;
            body.style.top = prevBodyStyle.top;
            body.style.left = prevBodyStyle.left;
            body.style.right = prevBodyStyle.right;
            body.style.width = prevBodyStyle.width;
            // 恢复打开前的滚动位置（body fixed 期间浏览器可能把 scrollY 归零）
            window.scrollTo(0, scrollY);
        };
        escRemove = addEscClose(close);
        overlay.querySelector('.detail-help-close').onclick = close;
        overlay.querySelector('#detailHelpOk').onclick = close;
        overlay.querySelector('#detailHelpPokedex').onclick = () => {
            close();
            if (typeof showPokedex === 'function') showPokedex();
        };
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    }

    function showPokedexDetail(card, parentOverlay) {
        const existing = document.querySelector('.pokedex-detail-overlay');
        if (existing) existing.remove();
        const detailOverlay = document.createElement('div');
        detailOverlay.className = 'pokedex-detail-overlay';
        const gradeLabel = card.grade === 1 ? trText('传说', 'Legendary') : card.grade === 2 ? trText('史诗', 'Epic') : trText('普通', 'Common');
        const gradeIcon = '⭐'.repeat(card.grade || 1);
        const detailPanel = document.createElement('div');
        detailPanel.className = 'pokedex-detail-panel';
        // v18.73：仅「从图鉴打开」的详情挂中键拷贝钩子（卡池详情 / 单位右键详情不参与，保持「图鉴内」口径）
        if (parentOverlay && typeof parentOverlay.querySelector === 'function' && parentOverlay.querySelector('#pokedexGrid')) {
            detailPanel.__testCopyCard = card;
        }
        detailPanel.innerHTML = translateText(`
            <button class="pokedex-detail-close" data-tip="${trText('关闭 (ESC)', 'Close (ESC)')}" aria-label="${trText('关闭 (ESC)', 'Close (ESC)')}">✕</button>
            <div class="pokedex-detail-titlebar grade-${card.grade}">
                <h2>${escapeHtml(card.name)}</h2>
                <span class="pokedex-grade-tag grade-${card.grade}">${gradeIcon} ${gradeLabel}</span>
            </div>
            <div class="pokedex-detail-stats">
                <div class="stat-pill">💰 <b>${card.cost}</b></div>
                <div class="stat-pill">❤️ <b>${card.life}</b></div>
                <div class="stat-pill">${displayDmgType(card)} <b>${card.dmgValue}</b></div>
                <div class="stat-pill">📏 <b>${card.range}</b></div>
                <div class="stat-pill">🏃 <b>${card.speed}</b></div>
                ${card.extraAttacks ? `<div class="stat-pill">⚔️×<b>${1 + card.extraAttacks}</b></div>` : ''}
            </div>
            ${(() => {
                // i18n: en uses hand-written English details; zh keeps original logic
                const enD = cardDetailEN(card);
                let introText = '无', passiveText = '无', activeText = '无';
                if (enD) {
                    // 完整信息展示：被动卡显示完整 desc；被动+技能卡按 "Skill:/Active:" 拆分，避免只显示被动名
                    // passive 与 skillDesc 相同时去重（如护援兵"瞬移+护盾"），避免简介重复显示
                    const introParts = [...new Set([enD.passive, card.skill ? enD.skillDesc : null].filter(Boolean))];
                    introText = introParts.length > 0 ? introParts.join(' · ') : trText('无', 'None');
                    passiveText = trText('无', 'None');
                    activeText = trText('无', 'None');
                    const splitM = enD.desc.match(/ Skill: | Active: /);
                    if (enD.passive && card.skill && splitM) {
                        passiveText = enD.desc.slice(0, splitM.index).trim();
                        activeText = enD.desc.slice(splitM.index + splitM[0].length).trim();
                    } else if (enD.passive) {
                        passiveText = enD.desc;
                    } else if (card.skill) {
                        // 仅技能卡：显示完整技能描述（去掉开头 "Skill: "/"Active: " 前缀，避免与段落标题重复）
                        activeText = enD.desc.replace(/^(Skill: |Active: )/, '');
                    } else {
                        passiveText = enD.desc;
                    }
                    if (card.skill2) activeText += ' / ' + cardSkillDescDisplay(card, 2);
                } else {
                    let passiveDesc = '', activeDesc = '';
                    if (card.desc) {
                        // 纯主动技能卡：以「技能N（/技能N：/主动·/主动：/主动技能N」开头（如雅典娜/琴魔「主动：蓄力…」）——整个 desc 是主动技能描述
                        if (/^(技能\d*|主动·|主动：|主动技能\d*|主动技能)/.test(card.desc)) {
                            activeDesc = card.desc.replace(/^(技能\d*|主动·|主动：|主动技能\d*|主动技能)(（[^）]*）)?[（(:：·]*/, '');
                        } else {
                            // 去开头「被动·/被动：」前缀，再在首个「。主动(技能N)/。技能N」处拆分为两段：之前=被动/机制描述，之后=主动技能描述
                            // （兼容 主动·/主动：/主动技能N（…）：/主动技能： 等变体；旧逻辑只认 主动·/主动：/技能N，导致天鹅座/色欲者(主动技能N)、
                            //   魔矢人/炽炎射手(。主动：)、风女(。主动技能)、琴魔(主动：开头)等整段文字错放进「被动技能」）
                            let raw = card.desc.replace(/^被动·|^被动：/, '');
                            const sep = raw.search(/[。；](?=主动|技能\d*)/);
                            if (sep !== -1) {
                                passiveDesc = raw.slice(0, sep + 1);   // v18.53：保留句末标点，避免被动段最后一句没句号
                                activeDesc = raw.slice(sep + 1).replace(/^(?:主动技能\d*|主动技能|主动)(（[^）]*）)?[（(:：·]*|^(技能\d*)[（(:：·]*/, '');
                            } else {
                                passiveDesc = raw;
                            }
                        }
                    }
                    // passive 与 skillDesc 相同时去重（如护援兵"瞬移+护盾"），避免简介重复显示
                    const introParts2 = [...new Set([card.passive, card.skill ? card.skillDesc : null].filter(Boolean))];
                    // v18.53：简介优先用 cards.js 的「一句话定位」intro；旧数据/敌方 token 回退到被动名·主动名
                    introText = card.intro || (introParts2.length > 0 ? introParts2.join(' · ') : '无');
                    if (card.passive) { passiveText = passiveDesc || card.passive; }
                    else if (passiveDesc && !card.skill) { passiveText = passiveDesc; }
                    if (card.skill) {
                        // 纯技能卡（无被动）：desc 即完整技能描述（如雅典娜）；否则用 activeDesc 或 skillDesc
                        activeText = activeDesc || (card.passive ? (card.skillDesc || '无') : (card.desc || card.skillDesc || '无'));
                    }
                }
                // v18.53：没有被动/主动的卡不再显示「无」段；被动标题补上被动名，避免图鉴里只剩描述
                const passiveTitle = '被动技能' + (card.passive ? ' · ' + card.passive : '');
                return `
            <div class="pokedex-detail-section">
                <h3>📖 ${trText('简介', 'Introduction')}</h3>
                <p>${introText}</p>
            </div>
            ${passiveText !== '无' ? `<div class="pokedex-detail-section">
                <h3>🌀 ${trText(passiveTitle, 'Passive Skill')}</h3>
                <p>${passiveText}</p>
            </div>` : ''}
            ${activeText !== '无' ? `<div class="pokedex-detail-section">
                <h3>✨ ${trText('主动技能', 'Active Skill')}</h3>
                <p>${activeText}</p>
            </div>` : ''}`;
            })()}
        `);
        // 标题固定：标题栏（含右上角 ✕）不动，其下内容放入独立滚动区
        const titlebar = detailPanel.querySelector('.pokedex-detail-titlebar');
        const detailScroll = document.createElement('div');
        detailScroll.className = 'pokedex-detail-scroll';
        while (titlebar.nextSibling) detailScroll.appendChild(titlebar.nextSibling);
        detailPanel.appendChild(detailScroll);
        detailOverlay.appendChild(detailPanel);
        document.body.appendChild(detailOverlay);
        const prevModalOpen = !!gameState.isModalOpen;
        gameState.isModalOpen = true;

        const closeDetail = () => {
            detailOverlay.remove();
            // v18.55：按统一浮层清单恢复弹窗锁——父级图鉴/卡池还在就保持锁定，否则必须释放，
            // 否则关闭图鉴后 isModalOpen 残留 true，选牌/结束回合等流程会静默 return（按钮点了没反应）。
            gameState.isModalOpen = hasBlockingOverlayDom();
            document.removeEventListener('keydown', detailEsc);
        };
        const detailEsc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeDetail(); } };
        document.addEventListener('keydown', detailEsc);
        detailPanel.querySelector('.pokedex-detail-close').onclick = closeDetail;
        detailOverlay.onclick = (e) => { if (e.target === detailOverlay) closeDetail(); };
    }

    function showTutorial() {
        // 新手引导教程进行中：不再叠加打开速查教程
        if (tutorialState && tutorialState.active) { showToast(trText('🎓 已经在新手教程中啦', "🎓 You are already in the tutorial")); return; }
        const overlay = document.createElement('div');
        overlay.className = 'tutorial-overlay';
        const panel = document.createElement('div');
        panel.className = 'tutorial-panel';
        panel.innerHTML = translateText(`<h3>📘 黑暗中世纪 · 快速教程</h3>
<div class="tutorial-content">
<p><strong>🎯 胜利目标：</strong>摧毁对方城池（❤️10点生命），同时守住自己的城池。</p>

<h4>🕹️ 基本操作</h4>
<ul>
<li><b>左键手牌</b> → 选中（变黄框）；<b>再次左键己方城池行</b>（蓝方第5行 / 红方第1行）→ 放置单位</li>
<li><b>左键己方单位</b> → 选中（变金框），右侧出现技能按钮与爆牌按钮</li>
<li>　 ├─ 左键<b>淡蓝色格子</b> → 移动。选中单位后会标出它在剩余移动次数内<b>可走到的格子</b>（淡蓝，移速>1 会一次标出多步）：普通单位只有正前方；机车党/双鱼座/凤凰座/飞马座/镜中人/斯巴达 与「有参谋在场」时可前后左右；狮子座只能同列前后；移速>1 时点击多步外的淡蓝格会沿最短路径逐格移动；不能进敌方城池行、不能踩敌方方块、格满 2 个不能再进；被定身时不能离开原格</li>
<li>　 ├─ 左键<b>高亮敌方单位</b> → 攻击（同列、射程内且无遮挡；<b>与自身同格的敌人也能打</b>）</li>
<li>　 └─ 左键<b>正对的城池格</b> → 攻击城池（需射程覆盖）</li>
<li><b>右键任意单位 / 手牌</b> → 查看详细属性（简介 / 被动 / 主动 / 状态）</li>
<li><b>【💥 爆牌】</b> → 移除场上己方单位；<b>手牌底部【弃】</b> → 弃掉该手牌</li>
<li><b>【⚡ 结束回合】</b> → 换对手行动；<b>【📖 图鉴】</b> → 查看所有单位与装备；<b>【⚔️ 装备商店】</b> → 给未穿装备的单位买装备（每单位限 1 件）</li>
</ul>

<h4>⌨️ 快捷键</h4>
<ul>
<li><kbd>1</kbd>~<kbd>6</kbd> → 选中对应手牌（同位置再按取消）</li>
<li><kbd>Alt+E</kbd> → 释放选中单位的主动技能（需先选中己方单位）</li>
<li><kbd>Alt+Q</kbd> → 弃掉选中的手牌 / 爆掉选中的单位（二选一）</li>
<li><kbd>ESC</kbd> → 取消当前选择 / 关闭弹窗</li>
<li><strong>以上全部可在「⚙️ 设置 → ⌨️ 按键」里改成任意键或组合键（如 Ctrl+1、Shift+D）；</strong>未绑定的动作按原键不再生效</li>
<li><strong>注意：</strong>快捷键仅在未输入文本时生效，输入框内不触发</li>
</ul>

<h4>🔄 回合流程</h4>
<ol>
<li>开始回合：费用 +1（上限15），刷新移动 / 攻击 / 技能次数与「每回合限一次」效果</li>
<li>从预牌堆选 1 张牌入手牌（手牌上限 6，满则需先弃一张）</li>
<li>行动阶段：放置 / 移动 / 攻击 / 技能 / 穿装备（顺序自定）</li>
<li>点【结束回合】换对手行动（未选择预牌可取消结束）</li>
</ol>

<h4>💡 通用机制</h4>
<ul>
<li><b>⏱️ 小回合 / 大回合</b>：一方行动一次为 <b>1 小回合</b>，双方各行动一次合称 <b>1 个大回合（= 2 小回合）</b>。卡面计时（冷却 / 眩晕 / 无敌 / 绝对免疫 / 弱化 / 冰冻 / 持续效果）统一写「N 小回合」，每个小回合递减 1；而「每回合 / 本回合 / 下回合」指该单位的 <b>一个我方回合（= 2 小回合）</b>，用于蓄力完成、每回合限用一次、行动次数这类<b>行动节奏</b>说明</li>
<li><b>⚔️ / 🔮 伤害类型</b>：伤害分为物理与法术；部分减伤、护盾只针对特定伤害类型</li>
<li><b>🛡️ 护盾条</b>：血条分三段——<b>绿 = 生命、蓝 = 护盾、紫 = 法术护盾（暗影纱）</b>，三段总长度不变；护盾数值紧跟生命数字显示。消耗顺序：蓄势护盾 → 外来护盾 → 自带护盾 → 法术护盾；护盾破碎可能触发特效（如枷锁猎手短时绝对免疫）</li>
<li><b>⚡ 蓄力</b>：蓄力期间不能移动 / 攻击，完成后释放强力效果；被控制可能中断蓄力</li>
<li><b>🌀 控制</b>：眩晕（无法行动）、定身（无法位移且受伤 +1）、沉默（无法用技能）、致盲（技能失效）</li>
<li><b>✨ 免疫与无敌</b>：绝对免疫无视一切伤害、秒杀、控制与位移；无敌状态受伤但不死亡</li>
<li><b>🔪 真伤</b>：无视护盾与减伤</li>
<li><b>🎯 嘲讽</b>：部分单位会强制敌方优先攻击自己</li>
<li><b>📈 增益 / 📉 减益</b>：鼓舞类加攻、弱化使伤害无效、禁疗使单位无法恢复生命</li>
<li><b>⚔️ 装备</b>：每个单位最多 1 件，提供独立被动（如星痕之杖法伤 ×1.5、断脊附加目标上限物伤、暗影纱每回合给 1 点法术护盾）</li>
</ul>

<h4>❓ 常见问题</h4>
<ul>
<li>无法攻击目标？→ 距离不够、前方有敌人阻挡、或自身被眩晕 / 定身无法行动</li>
<li>技能无法使用？→ 冷却中、被沉默 / 致盲 / 眩晕、或本回合已使用过技能</li>
<li>手牌满了？→ 先弃一张手牌，再选择预牌</li>
<li>费用不够？→ 每回合自动 +1（上限 15），或使用费机 / 国王等加费单位</li>
<li>提示数字和预想不一样？→ 飘字与战斗日志显示的是<b>实际结算后</b>的伤害（已含装备、增益、护盾吸收与减伤）</li>
<li>有敌人和自己的单位站在同一格？→ 通常只能先攻击同格敌人（就近原则，不能跳过；AOE/格点类按各自范围，例外）；<b>双鱼座例外</b>：它可以和敌方重合且无法被命中，不会强制你攻击它</li>
</ul>
</div>
`);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        // 右上角 ✕ 关闭（与排行榜/管理面板一致）
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);
        closeBtn.onclick = () => { overlay.remove(); releaseModalLockIfNoOverlay(); };
    }

    // ════════════ 新手引导教程（与模式选择并列的完整流程引导） ════════════
    let tutorialState = null;   // { active, step(实际进度), viewStep(当前展示步骤，可回顾), snapshot, completing }
    let tutorialTimer = null;
    let tutorialResolve = null; // 教程结束时的 Promise resolve（用于 startGame 循环）

    // 教程步骤定义：requiresAction=true 为需要玩家实际操作（轮询检测完成），否则点按钮推进
    const BEGINNER_TUTORIAL_STEPS = [
        {
            icon: '🎓',
            title: '欢迎来到黑暗中世纪',
            text: '这是一款<b>双人回合制战棋卡牌游戏</b>。你的目标：<b style="color:#ff8080;">摧毁敌方城池（❤️10点生命）</b>，同时守住自己的城池。<br>本教程会带你亲手走一遍完整流程：放置 → 移动 → 攻击 → 技能 → 结束回合 → 装备商店。跟着发光提示操作即可！',
            buttonText: '🚀 开始教学',
            requiresAction: false,
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '🗺️',
            title: '认识棋盘',
            text: '棋盘是<b>5行×3列</b>的战场。<b style="color:#5aa7ff;">蓝方城池</b>在最下方（第5行），<b style="color:#ff8a80;">红方城池</b>在最上方（第1行）。单位从城池行入场、向前推进，走到一定程度就能攻击敌方城池。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: () => { const cells = []; for (let c = 0; c < 3; c++) { cells.push({ row: 0, col: c }); cells.push({ row: 4, col: c }); } return cells; },
            highlightIds: null,
            check: null,
        },
        {
            icon: '🧭',
            title: '界面速览：每个区域是什么',
            text: '<b>城池信息</b>：双方城池生命（❤️10）与费用；回合提示会显示「<b style="color:#5aa7ff;">▶ 蓝方回合</b>」或「<b style="color:#ff8a80;">▶ 红方回合</b>」——三角颜色与阵营对应（蓝=蓝方、红=红方），表示当前轮到谁。<br><b>棋盘</b>：5行×3列；蓝方从最下面一行出发，红方从最上面一行出发。<br><b>手牌区</b>：最多 6 张，黄框=已选中；<b>🂠预牌堆</b>：下回合可选的新牌。<br>另有<b>战斗日志</b>（记录发生了什么）、选中单位时出现的<b>技能按钮</b>与<b>爆牌按钮</b>。<br><b>右键（手机长按）</b>任意单位或手牌，可查看完整属性、被动与主动说明。<br><b>功能按钮</b>：📖图鉴 / 📚卡池 / ⚔️装备商店 / ⚡结束回合 / 🔄重新开局。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '💰',
            title: '费用与手牌',
            text: '<b>💰费用</b>：每回合开始自动增加（上限15），放置单位需要消耗费用。<br><b>🃏手牌</b>：最多6张；每回合结束时从<b>预牌堆</b>选1张加入手牌。<br>选中手牌（黄框）后点击己方城池行即可放置单位。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: () => ['handCards'],
            check: null,
        },
        {
            icon: '🃏',
            title: '第一步：放置单位',
            text: '现在动手试试：<b>①点击底部手牌中的【士兵】</b>（出现黄框）<b>②再点击最下方一行（蓝方城池行）的中间空格</b>。本步<b>只能</b>放置【士兵】，且<b>只能</b>放在蓝方城池行中间格；其他单位或位置不会被接受。',
            requiresAction: true,
            allowedActions: ['place'],
            placementConstraint: { cardName: '士兵', row: 4, col: 1 },
            highlightCells: () => [{ row: 4, col: 1 }],
            highlightIds: () => ['handCards'],
            check: (st) => gameState.units.some(u => u.side === 0 && u.cardName === "士兵" && u.life > 0 && u.row === 4 && u.col === 1),
        },
        {
            icon: '🚶',
            title: '第二步：移动',
            text: '点击<b>己方单位</b>（出现金色边框）后，可走入的格子会显示为<b>淡蓝色</b>。点击淡蓝格即可移动（移速>1 的单位可一次点击多步外的蓝格，会沿最短路径逐格移动）。试试把【士兵】向前移动。本步<b>只能</b>移动【士兵】，且<b>只能</b>移动到它正前方的蓝色高亮格；其他单位或方向不会被接受。',
            requiresAction: true,
            allowedActions: ['move'],
            moveConstraint: { cardName: '士兵', row: 3, col: 1 },
            highlightCells: () => {
    const soldier = gameState.units.find(u => u.side === 0 && u.cardName === "士兵" && u.life > 0);
    if (!soldier) return [];
    const r = soldier.row + getForwardDelta(0);
    if (r < 1 || r > 3) return [];
    return [{ row: r, col: soldier.col }];
  },
            highlightIds: null,
            check: (st) => {
    const soldier = gameState.units.find(u => u.side === 0 && u.cardName === "士兵" && u.life > 0);
    if (!soldier) return false;
    return soldier.row === 3 && soldier.col === 1;
  },
        },
        {
            icon: '⚔️',
            title: '第三步：攻击',
            text: '选中单位后，点击<b>同列前方</b>的敌方单位即可攻击。试试选中【士兵】，攻击前方同列的敌方【弓箭手】（士兵的首次攻击伤害翻倍，正好一击必杀它！）本步<b>只能</b>用【士兵】攻击【弓箭手】，不能攻击其他目标或攻击城池。',
            requiresAction: true,
            allowedActions: ['attack'],
            attackConstraint: { attackerName: '士兵', targetName: '弓箭手' },
            highlightCells: () => {
    const archer = gameState.units.find(u => u.side === 1 && u.cardName === "弓箭手" && u.life > 0);
    return archer ? [{ row: archer.row, col: archer.col }] : [];
  },
            highlightIds: null,
            check: (st) => {
    const archer = gameState.units.find(u => u.side === 1 && u.cardName === "弓箭手" && u.life > 0);
    if (!archer) return true;
    return archer.life < st.snapshot.archerLife;
  },
        },
        {
            icon: '⚔️',
            title: '攻击规则（为什么我打不到？）',
            text: '默认只能攻击<b>同一列、前方、射程以内</b>的敌人；单位卡上的 📏 就是射程。<br><b>同格敌人也能打</b>：敌人和你重叠在同一格时，会优先打同格（就近原则）；<b>但双鱼座例外</b>——它可以和敌方重合且无法被命中，不会把你锁在它身上。<br><b>AOE/格点类</b>（剑客/双刀·三刀/水瓶座/旋斧人/银运/鞑靼等）按各自范围结算，不受同格优先约束（剑客的 AOE 含所在格；火神强化只打前方格，打不到同格）；<b>真伤</b>（戟兵/追刃等）无视护盾与减伤。<br>打不到时依次检查：不同列？超出射程？被前方单位挡住？被控制？',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '🚩',
            title: '第四步：技能单位',
            text: '有些单位拥有<b>主动技能</b>，选中后会出现技能按钮（按技能快捷键也可以，默认 <b>Alt+E</b>，可在「⚙️ 设置 → ⌨️ 按键」自定义）。先在手牌里找到【旗手】放到蓝方城池行（点击手牌【旗手】→ 点击城池行的空格，比如中间格左侧）。本步<b>只能</b>放置【旗手】，且<b>只能</b>放在蓝方城池行最左侧格；其他单位或位置不会被接受。',
            requiresAction: true,
            allowedActions: ['place'],
            placementConstraint: { cardName: '旗手', row: 4, col: 0 },
            highlightCells: () => [{ row: 4, col: 0 }],
            highlightIds: () => ['handCards'],
            check: (st) => gameState.units.some(u => u.side === 0 && u.cardName === "旗手" && u.life > 0 && u.row === 4 && u.col === 0),
        },
        {
            icon: '✨',
            title: '第五步：使用技能',
            text: '点击【旗手】→ 点技能按钮 → 按提示选择目标/格子。技能通常有<b>冷却</b>（图标上的数字）和每回合使用限制；冷却在按钮上是灰色不可点。<br>不是所有技能都要点目标：有些会自动作用于自己或全场。<br>（【免物伤】还需要<b>再点一个己方单位</b>当目标；只有技能<b>完整释放</b>后，教程才会自动进入下一步）本步<b>只能</b>使用【旗手】的【免物伤】技能。',
            buttonText: '下一步',
            requiresAction: true,
            allowedActions: ['skill'],
            skillConstraint: { cardName: '旗手', skillName: 'flagBearerBuff' },
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            // 必须「完整释放」才完成：仅点技能按钮（还在选目标/等待结算）不算；
            // 以效果真正生效（蓝方单位获得旗手庇护）为准，不再用 skillUsedThisTurn（它在开始释放时就被置位）
            check: (st) => {
                if (gameState.awaitingSkillTarget) return false;
                return gameState.units.some(u => u.side === 0 && (u.flagBearerProtectTurn || 0) > 0);
            },
        },
        {
            icon: '⏭️',
            title: '第六步：结束回合',
            text: '实际对局里，没有可做的事就点 <b>⚡结束回合</b>（这里实际点一次，教程会自动进入下一步）。结束回合时你会从<b>预牌堆</b>选牌加入手牌（普通回合选 1 张）；手牌满时先弃牌，<b>ESC = 取消结束回合</b>。特殊回合规则见下一步。<br>快捷键：1–6 选手牌 / Alt+E 用技能 / Alt+Q 弃牌·撤回 / ESC 取消当前选择（都可在「⚙️ 设置 → ⌨️ 按键」自定义）。',
            buttonText: '下一步',
            requiresAction: true,
            allowedActions: ['endTurn'],
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: () => ['endTurnBtn'],
            check: (st) => gameState.turn === 1,  // 结束回合 → 轮到红方即完成
        },
        {
            icon: '⏱️',
            title: '极速回合 & 死亡回合',
            text: '第 <b>13</b> 大回合起进入<b>极速回合</b>：每回合结束时从预牌堆选 <b>2</b> 张（手牌满时从「手牌 + 新牌」中选 2 张弃掉）。<br>第 <b>25</b> 大回合起进入<b>死亡回合</b>：费用不再自然增长，但<b>不会立刻判平</b>——双方暂时都打不到城池时，先给 <b>3</b> 个大回合宽限并显示倒计时。<br>死亡回合内连续 <b>15</b> 个大回合没有城池伤害，或拖到 <b>60</b> 大回合上限，才按城池生命结算（生命相同才是平局）。<br>遇到这两个回合说明对局已进入后期，抓紧推进或防守城池。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
},
        {
            icon: '🔄',
            title: '对手回合',
            text: '结束回合后换对手行动。对手也在做同样的事：放置、移动、攻击你的单位和水晶。<br>注意：<b>被攻击的单位可能反击/触发被动</b>（如血舞消耗额外攻速抵挡、守卫替伤），这些会以弹窗询问你，注意点确认或取消。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '⚒️',
            title: '第七步：装备商店',
            text: '实际对局里点 <b>⚔️装备商店</b>：选一件装备 → 点击你要装备的<b>己方单位</b>。每个单位只能穿 1 件装备。<br><b>教程内只可点开查看介绍，不能购买/穿戴</b>；正式对局再按上面的流程操作。<br>装备会提供被动（如法伤×1.5、复活、护盾）；单位死亡后装备消失，复活甲会让它下个我方回合原地复活。',
            requiresAction: false,
            buttonText: '下一步',
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: () => ['equipmentShopBtn'],
            check: null,
        },
        {
            icon: '🧩',
            title: '进阶机制速览',
            text: '游戏里有很多“看起来一样其实不同”的机制：<b>护盾</b>（蓝色，先扣）、<b>真伤</b>（无视护盾/减伤）、<b>控制</b>（眩晕/定身/沉默/致盲/弱化）、<b>霸体</b>（免疫控制）、<b>替伤</b>（守卫/盾兵替同行/同列友方承伤，溢出忽略）、<b>击杀成长</b>（暴食者/血舞/剑客）。<br>这些在卡面描述和状态图标里都会写清楚，长按/右键单位可看详情。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '🛡️',
            title: '护盾、伤害与状态',
            text: '血条分三段：<b>绿=生命、蓝=护盾、紫=法术护盾</b>。护盾先扣、扣完才掉生命；<b>真伤</b>直接扣生命。<br>小图标是状态：💫眩晕、🔗定身、🤐沉默、🌫️致盲、📉弱化、🩸禁疗、🐗霸体（免疫控制）等，悬停/长按可看说明。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '⚒️',
            title: '装备商店详解',
            text: '点 <b>⚔️装备商店</b> → 选一件装备 → 点击<b>当前回合方的己方单位</b>穿戴（每个单位限 1 件）。<br><b>教程内只可查看，不能购买/穿戴</b>；正式对局再按此流程操作。<br>装备在单位死亡后会消失；复活类装备（复活甲）会在下个我方回合把单位原地复活并保留装备。<br>注意：处于哪一方的回合，就只能给那一方的单位穿装备。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '🃏',
            title: '卡池、预牌堆与弃牌',
            text: '卡池是<b>闭环</b>的：弃牌、死亡、爆牌的单位与手牌都会回到卡池，可能再次抽到（“怎么出卡池就怎么回卡池”）。<br>预牌堆每回合结束补牌（普通回合选 1 张）；手牌满时会让你选弃哪张，<b>ESC = 取消结束回合</b>。<br>手牌上限 6 张，超出要弃牌。',
            buttonText: '下一步',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '❓',
            title: '卡住了怎么办 & 胜负',
            text: '<b>不知道做什么</b>：先看战斗日志最后几行；再看选中单位有没有技能按钮；费用不够就结束回合攒费；手牌没牌就结束回合从预牌堆拿牌。<br><b>快捷键</b>：1–6 选手牌、Alt+E 用技能、Alt+Q 弃牌/撤回、ESC 取消当前选择（都可在「⚙️ 设置 → ⌨️ 按键」自定义）。<br><b>胜负</b>：把敌方城池 ❤️ 打到 0 即获胜。<br>（极速回合 / 死亡回合等特殊规则见前面的「极速回合 & 死亡回合」一步）<br><b>模式</b>：全卡池 / 自定义卡组 / 人机 / 联机 / <b>单人无限模式</b>（敌城每回合刷龙兵）/ 新手教程。',
            buttonText: '✅ 完成教程',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
        },
        {
            icon: '🎉',
            title: '教程完成！',
            text: '恭喜你掌握了基本玩法！建议第一步先试【🤖 人机对战·简单难度】，在实战中熟悉节奏。祝你旗开得胜！',
            buttonText: '🏁 返回模式选择',
            requiresAction: false,
            panelPos: 'bottom',
            highlightCells: null,
            highlightIds: null,
            check: null,
            isCompletion: true,
        }
    
    ];

    // 构造教程演示单位（字段与 placeUnit 保持一致）
    function createTutorialUnit(card, side, row, col) {
        return {
            id: createUnitId(), cardName: card.name, side: side, row: row, col: col, _fromPool: false,  // 教程单位不是卡池牌（不回池）
            life: card.life, maxLife: card.life, dmgType: card.dmgType, dmgValue: card.dmgValue, range: card.range, speed: card.speed,
            moved: false, firstAttackBonus: false, bonusUsed: false, invincibleTurns: 0, nextAttackDouble: false,
            tempAttackBonus: 0, skillUsedThisTurn: false, isCharging: false, chargeTargetId: null,
            skillCooldown: 0, stun: 0, nextAttackBonus: 0, chargeIsBase: false, chargeBaseSide: null,
            superCharging: false, superChargeTurnsLeft: 0, superChargeTargetId: null, superChargeIsBase: false, superChargeBaseSide: null,
            knightSkillUsed: false, halberdierSkillUsed: false, halberdierCharging: false, nerdJamUsed: false, nerdJamActive: false,
            movesLeftThisTurn: Math.round(card.speed * 100) / 100, displacedByAllySkillThisTurn: false, silenced: 0, transformUsed: false,
            isSweepCharging: false, hornRecoveryTurns: 0, hornPendingHeal: 0,
            shieldValue: 0, nativeShieldValue: 0, externalShieldSources: {}, absoluteImmunityTurns: 0, reviveTimesLeft: 0,
            bountyLevel: 0,
            extraAttacks: (card.extraAttacks || 0), attacksLeftThisTurn: 0, weakenedEnemies: [], eagleEyeTargets: [], eagleEyeTurns: 0, windSkillUsed: false,
            cupidPair: null, cupidUseCount: 0, shaLinBindTurn: 0, shaLinBindRow: -1, shaLinBindCol: -1, shaLinUseCount: 0,
            zhongyiHealUsed: false, feijiBonusGiven: 0, feizheBonusGiven: 0,
            flagBearerProtectTurn: 0, witchProtectReduce: 0, witchProtectorId: null, plagueInfected: false, plagueOwnerSide: null,
            bartenderUseCount: 0, drunkardInvincibleUsed: false, spearmanCharges: 0, braceActive: false, braceShield: 0,
            counterBonus: 0, counterUseCount: 0, fireGodBuffTurns: 0, fireGodSkillUsed: false, fanCooldown: 0, kickCooldown: 0,
            mirrorId: null, mirrorSkillUsed: false, mirrorSwappedThisTurn: false, hephaestusUseCount: 0,
            riluoPlaced: false, riluoRow: -1, riluoCol: -1, riluoReleaseCount: 3, equipmentId: null,
            motCharging: false, motChargeTurns: 0, motReleaseTurn: false,
            blazeCharging: false, blazeChargeTurns: 0, blazeReleaseTurn: false, blazeBonusDmg: 0,
            qinmoCharging: false, qinmoTargetRow: -1, qinmoReleaseTurn: false,
        };
    }

    // 记录当前步骤的初始快照（用于检测"变化"）
    function tutorialTakeSnapshot() {
        if (!tutorialState) return;
        const soldier = gameState.units.find(u => u.side === 0 && u.cardName === "士兵" && u.life > 0);
        const archer = gameState.units.find(u => u.side === 1 && u.cardName === "弓箭手" && u.life > 0);
        tutorialState.snapshot = {
            p0Count: gameState.units.filter(u => u.side === 0 && u.life > 0).length,
            soldierRow: soldier ? soldier.row : -1,
            soldierCol: soldier ? soldier.col : -1,
            archerLife: archer ? archer.life : -1,
            turn: gameState.turn,
        };
    }

    // 应用教程高亮（renderUI 重绘后调用）
    function applyTutorialHighlight() {
        if (!tutorialState || !tutorialState.active) return;
        const stepDef = BEGINNER_TUTORIAL_STEPS[tutorialState.viewStep];
        if (!stepDef) return;
        document.querySelectorAll('.tutorial-glow').forEach(el => el.classList.remove('tutorial-glow'));
        if (stepDef.highlightCells) {
            const grid = document.getElementById('gameGrid');
            if (grid) {
                const cells = grid.querySelectorAll('.cell');
                const list = stepDef.highlightCells(tutorialState);
                list.forEach(({ row, col }) => {
                    const idx = row * 3 + col;
                    if (cells[idx]) cells[idx].classList.add('tutorial-glow');
                });
            }
        }
        if (stepDef.highlightIds) {
            const ids = stepDef.highlightIds(tutorialState) || [];
            ids.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.add('tutorial-glow');
            });
        }
    }

    // 渲染教程引导面板
    function tutorialShowPanel() {
        const old = document.getElementById('tutorialGuidePanel');
        if (old) old.remove();
        if (!tutorialState) return;
        const stepDef = tutorialStepDisplay(tutorialState.viewStep); // i18n：en 时用英文步骤
        if (!stepDef) return;
        const isReviewing = tutorialState.viewStep < tutorialState.step;
        // 面板位置：步骤声明 panelPos（如高亮在页面顶部则面板放下方，避免遮挡教学区域）
        const posTop = stepDef.panelPos !== 'bottom';
        // 移动端视口矮：面板占屏缩小（长文在面板内滚动），并由 tutorialSyncPanelSpace() 在面板所在侧预留等高空白，
        // 否则固定浮层会永远压住手牌/预牌堆/结束回合等底部内容，滚到底也无法把它们移出面板
        const isMobileVp = window.matchMedia('(max-width: 768px)').matches;
        const panel = document.createElement('div');
        panel.id = 'tutorialGuidePanel';
        panel.dataset.dock = posTop ? 'top' : 'bottom';
        panel.style.cssText = `position:fixed;left:50%;${posTop ? 'top:8px;' : 'bottom:8px;'}transform:translateX(-50%);width:min(700px,94vw);background:rgba(30,22,13,0.96);border:2px solid #d4a847;border-radius:14px;padding:${isMobileVp ? '10px 14px' : '12px 18px'};z-index:900;box-shadow:0 8px 34px rgba(0,0,0,0.75);color:#f9eec1;font-size:${isMobileVp ? '13px' : '14px'};line-height:1.65;box-sizing:border-box;max-height:${isMobileVp ? '36vh' : '42vh'};overflow-y:auto;`;
        panel.innerHTML = translateText(`
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                <span style="font-size:20px;">${stepDef.icon}</span>
                <b style="color:#ffd98a;font-size:16px;">${stepDef.title}</b>
                <span style="margin-left:auto;font-size:12px;color:#c8b48a;">步骤 ${tutorialState.viewStep + 1}/${BEGINNER_TUTORIAL_STEPS.length}${isReviewing ? ' · 回顾中' : ''}</span>
            </div>
            <div>${stepDef.text}</div>
            <div style="margin-top:10px;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
                ${tutorialState.viewStep > 0 ? '<button id="tutPrevBtn" type="button" style="cursor:pointer;background:#4a3a28;border:1px solid #8a7a5a;border-radius:8px;padding:7px 14px;color:#f9eec1;font-size:13px;">上一步</button>' : ''}
                ${(!stepDef.requiresAction || isReviewing) ? `<button id="tutNextBtn" type="button" style="cursor:pointer;background:linear-gradient(135deg,#b8862b,#8a6418);border:none;border-radius:8px;padding:7px 16px;color:#fff;font-size:13px;font-weight:bold;">${isReviewing ? `回到当前步骤（${tutorialState.step + 1}）` : (stepDef.buttonText || '下一步')}</button>` : ''}
                <button id="tutExitBtn" type="button" style="cursor:pointer;background:transparent;border:1px solid #7a5a3a;border-radius:8px;padding:7px 12px;color:#c8b48a;font-size:13px;">退出教程</button>
            </div>`);
        document.body.appendChild(panel);
        tutorialSyncPanelSpace();
        const nextBtn = document.getElementById('tutNextBtn');
        if (nextBtn) nextBtn.onclick = () => tutorialNextStep();
        document.getElementById('tutExitBtn').onclick = () => tutorialEnd();
        const prevBtn = document.getElementById('tutPrevBtn');
        if (prevBtn) prevBtn.onclick = () => tutorialPrevStep();
        applyTutorialHighlight();
        // 自动滚动到当前教学区域，避免被面板遮挡
        setTimeout(tutorialScrollToTarget, 60);
    }

    // 面板占位：固定浮层会盖住页面内容——在面板所在侧给 body 预留等高空白，
    // 让手牌/预牌堆/结束回合等底部内容可以滚动到面板之外（教程结束时清理）
    function tutorialSyncPanelSpace() {
        const panel = document.getElementById('tutorialGuidePanel');
        if (!panel) return;
        const dockTop = panel.dataset.dock === 'top';
        document.body.classList.toggle('tutorial-dock-top', dockTop);
        document.body.classList.toggle('tutorial-dock-bottom', !dockTop);
        document.body.style.setProperty('--tutorial-panel-h', panel.offsetHeight + 'px');
    }

    // 自动滚动页面，让高亮/教学目标进入视口中部（面板在顶部或底部，不会遮挡它）
    function tutorialScrollToTarget() {
        if (!tutorialState) return;
        const stepDef = BEGINNER_TUTORIAL_STEPS[tutorialState.viewStep];
        if (!stepDef) return;
        let targetEl = null;
        if (stepDef.highlightCells) {
            const cells = stepDef.highlightCells(tutorialState);
            if (cells.length > 0) {
                const grid = document.getElementById('gameGrid');
                const allCells = grid ? grid.querySelectorAll('.cell') : null;
                if (allCells && allCells[cells[0].row * 3 + cells[0].col]) {
                    targetEl = allCells[cells[0].row * 3 + cells[0].col];
                }
            }
        }
        if (!targetEl && stepDef.highlightIds) {
            const ids = stepDef.highlightIds(tutorialState) || [];
            for (const id of ids) {
                const el = document.getElementById(id);
                if (el) { targetEl = el; break; }
            }
        }
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
            // 用即时滚动（auto）而不是 smooth：部分移动端/省电/内嵌环境会忽略 smooth 动画，
            // 导致目标停在固定面板下面（教程就卡住无法点击）；这里必须保证立即滚到位
            try { targetEl.scrollIntoView({ block: 'center' }); } catch (e) { /* 忽略滚动错误 */ }
            return;
        }
        // 底部停靠、无目标元素的讲解型步骤：移动端滚到页面底部，
        // 让手牌/预牌堆/按钮等底部内容整体落在面板上方，避免被压住。
        // （操作型步骤不滚：如「使用技能」目标在棋盘上，滚到页底会把棋盘顶出视野）
        const panel = document.getElementById('tutorialGuidePanel');
        if (panel && panel.dataset.dock === 'bottom' && !stepDef.requiresAction && window.matchMedia('(max-width: 768px)').matches) {
            window.scrollTo(0, document.documentElement.scrollHeight);
        }
    }

    // 推进（回顾中则直接回到当前步骤；否则真正进入下一步）
    function tutorialNextStep() {
        if (!tutorialState) return;
        if (tutorialState.viewStep < tutorialState.step) {
            tutorialState.viewStep = tutorialState.step;
            tutorialShowPanel();
            renderUI();
            return;
        }
        tutorialState.step++;
        tutorialState.viewStep = tutorialState.step;
        if (tutorialState.step >= BEGINNER_TUTORIAL_STEPS.length) {
            tutorialEnd();
            return;
        }
        tutorialTakeSnapshot();
        tutorialShowPanel();
        renderUI();
    }

    // 返回上一步回顾（不影响实际进度与检测）
    function tutorialPrevStep() {
        if (!tutorialState) return;
        if (tutorialState.viewStep > 0) {
            tutorialState.viewStep--;
            tutorialShowPanel();
            renderUI();
        }
    }

    // 轮询检测当前步骤的完成条件（回顾中暂停检测）
    function tutorialPoll() {
        if (!tutorialState || !tutorialState.active) return;
        // 面板高度可能随视口/换行变化：轮询时同步占位高度（固定浮层不能压住页面内容）
        const gp = document.getElementById('tutorialGuidePanel');
        if (gp) {
            const h = gp.offsetHeight + 'px';
            if (document.body.style.getPropertyValue('--tutorial-panel-h') !== h) document.body.style.setProperty('--tutorial-panel-h', h);
        }
        if (tutorialState.viewStep !== tutorialState.step) return; // 回顾中不检测
        const stepDef = BEGINNER_TUTORIAL_STEPS[tutorialState.step];
        if (!stepDef || !stepDef.check) return;
        if (tutorialState.completing) return;  // 已判定完成，等待自动跳转
        if (stepDef.check(tutorialState)) {
            tutorialState.completing = true;
            if (typeof showToast === 'function') showToast(trText('✅ 步骤完成！', '✅ step complete!'));
            // v19.3：教程正向循环——面板对勾动画 + 短音效/轻震动
            if (typeof experienceTutorialStepComplete === 'function') experienceTutorialStepComplete();
            addLog(trText('✅ 教程步骤完成，自动进入下一步', '✅ tutorial step done, auto next'));
            setTimeout(() => {
                if (!tutorialState || !tutorialState.active) return;
                tutorialState.completing = false;
                tutorialNextStep();
            }, 650);
        }
    }

    // 结束教程：清理所有教程痕迹
    function tutorialEnd() {
        if (tutorialTimer) { clearInterval(tutorialTimer); tutorialTimer = null; }
        // v19.3：只有真正走完全部步骤才算「教程毕业」；中途退出不发光
        const completedAll = !!(tutorialState && tutorialState.step >= BEGINNER_TUTORIAL_STEPS.length);
        tutorialState = null;
        infiniteManaEnabled = false;
        const panel = document.getElementById('tutorialGuidePanel');
        if (panel) panel.remove();
        document.body.classList.remove('tutorial-dock-top', 'tutorial-dock-bottom');
        document.body.style.removeProperty('--tutorial-panel-h');
        window.removeEventListener('resize', tutorialSyncPanelSpace);
        document.querySelectorAll('.tutorial-glow').forEach(el => el.classList.remove('tutorial-glow'));
        renderUI();
        showToast(trText('🎓 教程已结束', "🎓 Tutorial ended"));
        // v19.3：教程毕业成就 + 胜利和弦（纯本机反馈；中途退出不触发）
        if (completedAll && typeof experienceTutorialFinished === 'function') experienceTutorialFinished();
        // 唤醒等待中的 startGame 循环，返回模式选择
        if (tutorialResolve) { const r = tutorialResolve; tutorialResolve = null; r(); }
    }

    // ════════════ 教程操作白名单：降低自由度，拦截与当前步骤无关的操作 ════════════
    // 非教程放行；教程中仅当"正在展示当前实际步骤"且该步骤允许此类操作时放行
    function tutorialAllowAction(action) {
        if (!tutorialState || !tutorialState.active) return true;
        if (tutorialState.viewStep !== tutorialState.step) return false; // 回顾中禁止操作
        const stepDef = BEGINNER_TUTORIAL_STEPS[tutorialState.step];
        if (!stepDef) return false;
        const allowed = stepDef.allowedActions || [];
        if (allowed.includes(action)) return true;
        // 讲解步骤只允许打开装备商店看看；技能/结束回合会改变对局状态，教程中一律锁死
        if (!stepDef.requiresAction && action === 'shop') return true;
        return false;
    }

    function tutorialBlock(what) {
        showToast(trText(`🎓 教程中请按提示操作（${what}暂不可用）`, `🎓 tutorial please follow tip action ( ${what} temporarily not available)`));
    }

    // 取当前实际步骤上的某类约束；回顾步骤/非教程返回 null
    function tutorialCurrentConstraint(key) {
        if (!tutorialState || !tutorialState.active || tutorialState.viewStep !== tutorialState.step) return null;
        const stepDef = BEGINNER_TUTORIAL_STEPS[tutorialState.step];
        return (stepDef && stepDef[key]) || null;
    }

    // 教程放置硬约束：指定单位 + 指定格子，两个任一不匹配都拒绝（不扣费、不上场）。
    function tutorialValidatePlacement(card, row, col) {
        const constraint = tutorialCurrentConstraint('placementConstraint');
        if (!constraint) return { ok: true };
        if (!card || card.name !== constraint.cardName) {
            return {
                ok: false,
                reason: `🎓 教程：本步只能放置【${constraint.cardName}】`,
                reasonEn: `🎓 Tutorial: only 【${constraint.cardName}】 can be placed in this step`,
            };
        }
        if (row !== constraint.row || col !== constraint.col) {
            return {
                ok: false,
                reason: `🎓 教程：本步只能把【${constraint.cardName}】放到指定格子（${constraint.row + 1}行${constraint.col + 1}列）`,
                reasonEn: `🎓 Tutorial: 【${constraint.cardName}】 can only be placed on the specified tile`,
            };
        }
        return { ok: true };
    }

    // 教程移动硬约束：指定单位 + 指定目标格；其他单位/方向一律拒绝
    function tutorialValidateMove(unit, targetRow, targetCol) {
        const constraint = tutorialCurrentConstraint('moveConstraint');
        if (!constraint) return { ok: true };
        if (!unit || unit.cardName !== constraint.cardName) {
            return { ok: false, reason: `🎓 教程：本步只能移动【${constraint.cardName}】`, reasonEn: `🎓 Tutorial: only 【${constraint.cardName}】 can move in this step` };
        }
        if (targetRow !== constraint.row || targetCol !== constraint.col) {
            return { ok: false, reason: `🎓 教程：本步只能把【${constraint.cardName}】移动到蓝色高亮格`, reasonEn: `🎓 Tutorial: 【${constraint.cardName}】 can only move to the highlighted tile` };
        }
        return { ok: true };
    }

    // 教程攻击硬约束：指定攻击者 + 指定目标；攻击城池/其他单位一律拒绝
    function tutorialValidateAttack(attacker, targetUnit) {
        const constraint = tutorialCurrentConstraint('attackConstraint');
        if (!constraint) return { ok: true };
        if (!attacker || attacker.cardName !== constraint.attackerName) {
            return { ok: false, reason: `🎓 教程：本步只能用【${constraint.attackerName}】攻击`, reasonEn: `🎓 Tutorial: only 【${constraint.attackerName}】 can attack in this step` };
        }
        if (!targetUnit || targetUnit.cardName !== constraint.targetName) {
            return { ok: false, reason: `🎓 教程：本步只能攻击【${constraint.targetName}】`, reasonEn: `🎓 Tutorial: only 【${constraint.targetName}】 can be attacked in this step` };
        }
        return { ok: true };
    }

    // 教程技能硬约束：指定施法者 + 指定技能；其他技能一律拒绝
    function tutorialValidateSkill(unit, skillName) {
        const constraint = tutorialCurrentConstraint('skillConstraint');
        if (!constraint) return { ok: true };
        if (!unit || unit.cardName !== constraint.cardName || skillName !== constraint.skillName) {
            return { ok: false, reason: `🎓 教程：本步只能使用【${constraint.cardName}】的指定技能`, reasonEn: `🎓 Tutorial: only the specified skill of 【${constraint.cardName}】 can be used in this step` };
        }
        return { ok: true };
    }

    // ════════════ 新手教程入口 ════════════
    async function startBeginnerTutorial() {
        gameMode = 'full';
        // 初始化一个干净的演示对局（双人、无限费、装备齐全）
        const allEquipments = EQUIPMENT_LIBRARY.map(e => e.id);
        await resetGame(null, null, allEquipments, allEquipments);
        infiniteManaEnabled = true;
        // 蓝方手牌：士兵 + 旗手（教程步骤所需）
        // 教程演示牌：固定内容（方便教学），但界面按正常「手牌/预牌堆」展示，并声明是演示、正式对局随机
        const demo = (name) => { const c = CARD_LIBRARY.find(x => x.name === name); return c ? { ...c, _fromTestPanel: true } : null; };
        const soldier = demo("士兵");
        const flagBearer = demo("旗手");
        const demoPool = ["牛仔", "鼓手", "纱琳", "弓箭手", "中医", "斧兵", "士兵", "旗手", "蟑螂"];
        gameState.players[0].hand = [soldier, flagBearer, demo("牛仔")].filter(Boolean);  // 开局手牌 3 张（与正式对局一致）
        gameState.players[0].prepool = [demo("牛仔"), demo("鼓手"), demo("纱琳")].filter(Boolean);
        gameState.players[0].deck = demoPool.map(demo).filter(Boolean);
        gameState.players[1].hand = [demo("斧兵"), demo("中医"), demo("弓箭手")].filter(Boolean);
        gameState.players[1].prepool = [demo("士兵"), demo("蟑螂"), demo("旗手")].filter(Boolean);
        gameState.players[1].deck = demoPool.map(demo).filter(Boolean);
        addLog(trText("🎓 教程：双方手牌与预牌堆为演示用固定牌（正式对局从卡池随机抽取）", "tutorial: demo fixed hands/prepool"));
        gameState.players[1].prepool = gameState.players[1].prepool;  // 保留红方预牌堆（演示用）
        gameState.selectedCardIdx = -1;
        gameState.selectedUnitId = null;
        // 演示敌方：红方弓箭手在蓝方前进路线上
        const archer = CARD_LIBRARY.find(c => c.name === "弓箭手");
        if (archer) {
            const enemyUnit = createTutorialUnit(archer, 1, 2, 1);
            gameState.units.push(enemyUnit);
            if (typeof roguelikeApplyEnrageToUnit === 'function') roguelikeApplyEnrageToUnit(enemyUnit);
        }
        // 启动教程状态
        tutorialState = { active: true, step: 0, viewStep: 0, snapshot: {} };
        tutorialTakeSnapshot();
        tutorialShowPanel();
        renderUI();
        if (tutorialTimer) clearInterval(tutorialTimer);
        tutorialTimer = setInterval(tutorialPoll, 300);
        // 视口变化（横竖屏切换/地址栏收缩）时重算面板占位高度
        window.removeEventListener('resize', tutorialSyncPanelSpace);
        window.addEventListener('resize', tutorialSyncPanelSpace);
        // 返回 Promise：教程结束时 resolve，让 startGame 循环回到模式选择
        return new Promise((resolve) => { tutorialResolve = resolve; });
    }


    function onGlobalKeydown(e) {
        // ESC 关闭测试模式/教程/图鉴窗口
        // v18.55：关闭浮层后必须回收残留的 isModalOpen，否则后续选牌/回合流程会被静默拦住
        if (e.code === 'Escape') {
            if (testPanelOverlay) { testPanelOverlay.remove(); testPanelOverlay = null; releaseModalLockIfNoOverlay(); return; }
            const pokedexDetail = document.querySelector('.pokedex-detail-overlay');
            if (pokedexDetail) { pokedexDetail.remove(); releaseModalLockIfNoOverlay(); return; }
            const tutorialOverlay = document.querySelector('.tutorial-overlay');
            if (tutorialOverlay) { tutorialOverlay.remove(); releaseModalLockIfNoOverlay(); return; }
            const pokedexOverlay = document.querySelector('.pokedex-overlay');
            if (pokedexOverlay) { pokedexOverlay.remove(); releaseModalLockIfNoOverlay(); return; }
        }
        // 快捷键仅在非模态状态下生效，且不在输入框内
        if (isModalLockedByRealOverlay()) return;
        if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) return;
        // AI 回合中屏蔽所有游戏操作快捷键（ESC 关闭浮层除外）
        if (aiActing) return;
        // 镜中人攻击选格 / 影舞姬滑步 / 装备穿戴选择 / 巫师转嫁选目标等 pending 态：非 ESC 快捷键一律屏蔽（ESC 由下方分支处理）
        if (e.code !== 'Escape' && (gameState.awaitingMirrorAttack || gameState.awaitingDualswordAttack || gameState.awaitingGlide || gameState.awaitingEquipmentTarget || gameState.awaitingWizardTransfer || gameState.awaitingHunterExecute)) {
            return;
        }
        // v19.29：技能/弃牌/手牌/取消改为读「设置里的绑定表」，不再硬编码 Alt+E / Alt+Q / 1-6 / Esc。
        // 未绑定即不响应、改键后旧键自动失效；experience.js 对 overlay 动作只放行不拦截，事件才能冒泡到这里。
        const scAvailable = (typeof shortcutActionOfEvent === 'function');
        const scAction = scAvailable ? shortcutActionOfEvent(e) : null;
        const scSkill = scAvailable ? (!!scAction && scAction.id === 'skill') : (e.altKey && e.code === 'KeyE');
        const scDiscard = scAvailable ? (!!scAction && scAction.id === 'discard') : (e.altKey && e.code === 'KeyQ');
        const scHandId = scAvailable
            ? ((scAction && /^hand[1-6]$/.test(scAction.id)) ? scAction.id : '')
            : ((!e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && /^Digit[1-6]$/.test(e.code)) ? 'hand' + e.code.slice(-1) : '');
        const scCancel = scAvailable ? (!!scAction && scAction.id === 'cancel') : (e.code === 'Escape' && !e.altKey && !e.ctrlKey && !e.metaKey);
        if (scSkill) {
            e.preventDefault();
            if (gameState.awaitingSkillTarget) { showLocalToast(trText("正在选择技能目标，请先完成或取消", 'Selecting a skill target, finish or cancel first')); return; }
            const selectedUnit = gameState.selectedUnitId ? gameState.units.find(u => u.id === gameState.selectedUnitId) : null;
            if (!selectedUnit || selectedUnit.side !== gameState.turn) { showLocalToast(trText("请先选中一个己方单位", 'Select one of your units first')); return; }
            // 远程联机：非自己回合只读；客机回合技能转发给主机
            if (networkForward({ type: 'skill', id: selectedUnit.id })) return;
            useSelectedUnitSkill(selectedUnit);
        }
        else if (scDiscard) {
            e.preventDefault();
            // 新手教程：禁止弃牌/爆牌
            if (tutorialState && tutorialState.active) { tutorialBlock('弃牌/爆牌'); return; }
            if (gameState.awaitingSkillTarget) { showLocalToast(trText(`正在选择技能目标，请先完成或取消`, `currently select skill target, please complete or cancel`)); return; }
            // 远程联机：非自己回合只读；客机回合弃牌/爆牌转发给主机
            if (networkActive()) {
                const ng = networkGate();
                if (ng === 'block') return;
                if (ng === 'forward') {
                    if (gameState.selectedCardIdx !== -1) {
                        const idx = gameState.selectedCardIdx;
                        const handCard = gameState.players[gameState.turn].hand[idx];
                        confirmThen('discard', `确定弃掉「${handCard ? handCard.name : '这张牌'}」？`, () => networkSendAction({ type: 'discard', idx }));
                    }
                    else if (gameState.selectedUnitId !== null) {
                        const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
                        confirmThen('pop', `确定爆牌移除「${unit ? unit.cardName : '该单位'}」？`, () => networkSendAction({ type: 'pop', id: gameState.selectedUnitId }));
                    }
                    else showLocalToast(trText("没有选中的手牌或单位", 'No hand card or unit selected'));
                    return;
                }
            }
            if (gameState.selectedCardIdx !== -1) {
                const idx = gameState.selectedCardIdx;
                const handCard = gameState.players[gameState.turn].hand[idx];
                confirmThen('discard', `确定弃掉「${handCard ? handCard.name : '这张牌'}」？`, () => discardCard(gameState.turn, idx));
            }
            else if (gameState.selectedUnitId !== null) {
                const selectedUnit = gameState.units.find(u => u.id === gameState.selectedUnitId);
                if (selectedUnit && selectedUnit.side === gameState.turn) {
                    confirmThen('pop', `确定爆牌移除「${selectedUnit.cardName}」？`, () => {
                        popUnit(selectedUnit.id);
                        gameState.selectedUnitId = null;
                        renderUI();
                    });
                } else showLocalToast(trText("没有选中有效的己方单位", 'No valid friendly unit selected'));
            } else showLocalToast(trText("没有选中的手牌或单位", 'No hand card or unit selected'));
        }
        else if (scHandId) {
            // 技能选择目标期间，禁止选取手牌
            if (gameState.awaitingSkillTarget) { showLocalToast(trText(`正在选择技能目标，请先完成或取消`, `currently select skill target, please complete or cancel`)); return; }
            // 联机：非自己回合只读，禁止选中对方手牌
            if (typeof networkActive === 'function' && networkActive() && gameState.turn !== networkMySide()) return;
            // 1~6 数字键直接选取对应手牌（v19.29：序号取自绑定条目的动作 id，改键后仍然正确）
            const idx = parseInt(scHandId.slice(4), 10) - 1;
            const hand = gameState.players[gameState.turn].hand;
            if (idx < hand.length) {
                if (gameState.selectedCardIdx === idx) {
                    // 再次按相同数字取消选择（v16.46：统一走互斥选择入口）
                    selectHandCard(-1);
                    showLocalToast(trText(`已取消选择手牌`, `cancelled select hand`));
                } else {
                    selectHandCard(idx);
                }
                renderUI();
            }
        }
        else if (scCancel) {
            // 取消进行中的交互（滑步 / 镜中人攻击 / 装备穿戴 / 技能选目标）——与点击无效区域共用同一套清理
            if (typeof cancelPendingInteraction === 'function') cancelPendingInteraction();
        }
    }

    // ========== 奴隶变形选择（拼音排序 + 搜索）==========
    async function showSlaveTransformSelect() {
        // 只允许变形为可上场的正常战斗单位（排除手牌功能卡：护盾/无中生有/鼠疫）
        const candidates = CARD_LIBRARY.filter(c => c.name !== "奴隶" && c.name !== "护盾" && c.name !== "无中生有" && c.name !== "鼠疫" && (c.life || 0) > 0);
        candidates.sort((a, b) => a.name.localeCompare(b.name, 'zh'));  // 按拼音排序
        // AI 自动选择：选费用最高/战力最强的候选（AI 不应弹窗等人类）
        if (aiActing && typeof aiSide === 'number' && aiSide >= 0) {
            const sorted = [...candidates].sort((a, b) => (b.dmgValue * 3 + b.life * 2 + b.cost * 2) - (a.dmgValue * 3 + a.life * 2 + a.cost * 2));
            return sorted[0] || null;
        }

        return new Promise((resolve) => {
            gameState.isModalOpen = true;  // 弹窗期间屏蔽快捷键（Alt+Q 弃牌等）
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';
            const panel = document.createElement('div');
            panel.className = 'mode-select-panel';
            panel.style.cssText = 'max-width:420px; padding:16px;';

            const h2 = document.createElement('h2');
            h2.textContent = translateText('选择要变形的单位');
            panel.appendChild(h2);

            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.placeholder = translateText('🔍 搜索单位名称');
            searchInput.style.cssText = 'width:100%; padding:6px 10px; margin:8px 0; border-radius:6px; border:1px solid rgba(212,168,71,0.3); background:rgba(0,0,0,0.4); color:#f9eec1; font-size:13px; box-sizing:border-box;';
            panel.appendChild(searchInput);

            const listDiv = document.createElement('div');
            listDiv.style.cssText = 'max-height:340px; overflow-y:auto;';
            panel.appendChild(listDiv);

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'mode-btn';
            closeBtn.textContent = translateText('取消 (ESC)');
            closeBtn.style.cssText = 'margin-top:8px; cursor:pointer;';
            panel.appendChild(closeBtn);

            function render(filter) {
                listDiv.innerHTML = '';
                const filtered = filter
                    ? candidates.filter(c => c.name.toLowerCase().includes(filter.toLowerCase()))
                    : candidates;
                if (filtered.length === 0) {
                    listDiv.innerHTML = translateText('<div style="color:#999; padding:10px; text-align:center;">无匹配单位</div>');
                    return;
                }
                filtered.forEach(card => {
                    const item = document.createElement('div');
                    item.style.cssText = 'padding:8px 10px; margin:3px 0; border-radius:6px; background:rgba(255,255,255,0.05); cursor:pointer; display:flex; align-items:center; gap:8px; transition: background-color 0.16s ease, transform 0.16s ease;';
                    item.innerHTML = `<span>${card.name}</span><span style="margin-left:auto; font-size:11px; color:#c8b48a;">💰${card.cost} ❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range}</span>`;
                    item.onmouseenter = () => item.style.background = 'rgba(212,168,71,0.15)';
                    item.onmouseleave = () => item.style.background = 'rgba(255,255,255,0.05)';
                    item.onclick = () => { overlay.remove(); gameState.isModalOpen = false; document.removeEventListener('keydown', escHandler); resolve(card); };
                    listDiv.appendChild(item);
                });
            }
            searchInput.oninput = () => render(searchInput.value);

            const close = () => {
                overlay.remove();
                gameState.isModalOpen = false;
                document.removeEventListener('keydown', escHandler);
                resolve(null);
            };
            closeBtn.onclick = close;
            const escHandler = (e) => { if (e.key === 'Escape') close(); };
            document.addEventListener('keydown', escHandler);

            render('');
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            searchInput.focus();  // 挂载后再聚焦
        });
    }

    window.addEventListener('keydown', onGlobalKeydown);

    // ========== 对局复盘面板 ==========
    // 游戏结束后展示完整复盘：统计、AI点评、MVP、关键事件
    // 统一收尾函数：所有游戏结束路径（攻击本体/蓄力/死亡回合/投降/求和/联机 gameover）都改走这里，
    // gameEndFinalized 防重入保证整局只收尾一次——避免多条结束路径叠加导致「结算后出现多个模式选择窗口」。
    async function finalizeGame(winnerSide) {
        if (gameEndFinalized) return;   // 本局已收尾过，忽略重复的结束路径
        // v16.80：对局结束时解除巫师转嫁等待（投降/求和等结束路径可能发生在选目标等待中，避免 performAttack 永久挂起）
        if (typeof abortWizardTransfer === 'function') { try { abortWizardTransfer(); } catch (e) {} }
        gameEndFinalized = true;
        if (gameState.mode === 'roguelike') {
            roguelikeFinishBattle(winnerSide);
            return;
        }
        if (networkActive()) {
            renderUI();
            networkPushState();
            if (networkIsHost()) networkNotifyGameOver(winnerSide);
            networkEndedCleanly = true;
            await showRecapPanel(winnerSide);
            networkDisconnect('游戏结束');
        } else {
            await showRecapPanel(winnerSide);
            await startGame();
        }
    }
    // 复盘面板当前挂起的 Promise（防重入复用：多路径同时结束时只等同一个面板关闭）
    let _recapPromise = null;
    async function showRecapPanel(winnerSide) {
        // 防重入：复盘面板已显示时复用同一个 Promise，等待同一个面板关闭后再继续（避免多条结束路径各自弹窗/提前继续）
        if (_recapPromise) return _recapPromise;
        const stats = gameState.matchStats || {};
        const events = gameState.matchEvents || [];
        const sideName = s => s === 0 ? '蓝方' : '红方';
        const isDraw = winnerSide === -1;
        const loserSide = isDraw ? -1 : 1 - winnerSide;
        // v16.90：助攻总数 + 每方最高助攻单位（战报结算直接展示「助攻极高」的单位）
        const assistTotals = {0: 0, 1: 0};
        const assistTop = {0: null, 1: null};
        for (const [key, data] of Object.entries(stats.unitAssists || {})) {
            if (!data || (data.side !== 0 && data.side !== 1)) continue;
            const name = data.name || String(key).split('|').slice(1).join('|') || String(key);
            if (name === "龙兵") continue;  // 无尽模式 token 不计入玩家助攻统计/最高助攻
            assistTotals[data.side] += (data.count || 0);
            if (!assistTop[data.side] || (data.count || 0) > assistTop[data.side].count) {
                assistTop[data.side] = { name: name, count: data.count || 0 };
            }
        }
        const assistTopText = (side) => assistTop[side]
            ? `${escapeHtml(assistTop[side].name)} ${assistTop[side].count}次`
            : '—';

        // AI 生成点评（函数可随文件移除，加守卫）
        const commentary = (typeof generateRecapCommentary === 'function') ? generateRecapCommentary(winnerSide, stats, events) : '';
        // 战术亮点点评
        const tacticalHtml = (typeof generateTacticalHighlights === 'function') ? generateTacticalHighlights(events, stats) : '';
        // 提取关键事件
        const keyEventsHtml = extractKeyEvents(events);
        // 计算 MVP
        const mvpHtml = calculateMVP(events);
        // v19.2：个人时刻 / 个人最佳 / 失败安慰 + 胜负音效与触觉（纯本机）
        if (typeof experienceOnMatchEnd === 'function') {
            try { experienceOnMatchEnd(winnerSide, stats); } catch (e) { console.error('体验层结算失败:', e); }
        }
        const personalHtml = (typeof buildRecapPersonalHtml === 'function')
            ? buildRecapPersonalHtml(winnerSide, stats) : '';
        if (typeof playSfx === 'function') {
            try { playSfx(isDraw ? 'draw' : (winnerSide === getLocalSide() ? 'victory' : 'defeat')); } catch (e) {}
        }
        if (!isDraw && typeof vibrate === 'function') {
            try { vibrate(winnerSide === getLocalSide() ? 'victory' : 'defeat'); } catch (e) {}
        }

        gameState.isModalOpen = true;
        const p = new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'recap-overlay';

            const panel = document.createElement('div');
            panel.className = 'recap-panel';

            panel.innerHTML = translateText(`
                <h2>🏆 对局复盘</h2>
                <div class="recap-winner">${isDraw ? '🤝 平局！' : `🎉 ${sideName(winnerSide)} 胜利！`}</div>

                <div class="recap-section">
                    <h3>📊 战绩统计</h3>
                    <table class="recap-stats-table">
                        <tr><th>指标</th><th>蓝方</th><th>红方</th></tr>
                        <tr><td>总回合数</td><td colspan="2">${stats.turnCount || 0}</td></tr>
                        <tr><td>出牌数</td><td>${stats.cardsPlayed?.[0] || 0}</td><td>${stats.cardsPlayed?.[1] || 0}</td></tr>
                        <tr><td>击杀数</td><td>${stats.unitsKilled?.[0] || 0}</td><td>${stats.unitsKilled?.[1] || 0}</td></tr>
                        <tr><td>助攻数</td><td>${assistTotals[0]}</td><td>${assistTotals[1]}</td></tr>
                        <tr><td>最高助攻</td><td>${assistTopText(0)}</td><td>${assistTopText(1)}</td></tr>
                        <tr><td>总伤害</td><td>${stats.totalDamage?.[0] || 0}</td><td>${stats.totalDamage?.[1] || 0}</td></tr>
                        <tr><td>本体伤害</td><td>${stats.baseDamage?.[0] || 0}</td><td>${stats.baseDamage?.[1] || 0}</td></tr>
                        <tr><td>技能使用</td><td>${stats.skillsUsed?.[0] || 0}</td><td>${stats.skillsUsed?.[1] || 0}</td></tr>
                    </table>
                </div>

                <div class="recap-section">
                    <h3>🎙️ AI 点评</h3>
                    <div class="recap-commentary">${commentary}</div>
                </div>

                ${tacticalHtml ? `<div class="recap-section"><h3>⚡ 战术亮点</h3><div class="recap-tactical">${tacticalHtml}</div></div>` : ''}

                ${mvpHtml ? `<div class="recap-section"><h3>⭐ MVP</h3><div class="recap-mvp">${mvpHtml}</div></div>` : ''}

                ${personalHtml || ''}

                <div class="recap-section">
                    <h3>📜 关键事件</h3>
                    <div class="recap-events">${keyEventsHtml}</div>
                </div>

                <div class="recap-buttons">
                    <button class="custom-modal-btn confirm recap-continue">继续</button>
                    <div class="recap-secondary-row">
                        <button class="custom-modal-btn recap-share">🖼️ 保存战绩图</button>
                        ${((gameMode === 'full' || gameMode === 'online') && !(gameState && gameState.isTestMode)) ? '<button class="custom-modal-btn recap-submit">📤 提交战绩</button>' : ''}
                    </div>
                </div>
            `);

            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            // ESC 关闭复盘面板
            let escRemove = null;
            const closeRecap = () => { if (escRemove) escRemove(); overlay.remove(); gameState.isModalOpen = false; _recapPromise = null; resolve(); };
            escRemove = addEscClose(closeRecap);

            panel.querySelector('.recap-continue').onclick = () => {
                if (escRemove) escRemove();
                overlay.remove();
                gameState.isModalOpen = false;
                _recapPromise = null;
                resolve();
            };
            // 提交战绩（排行榜）：输入昵称与分数并提交到服务器
            const recapSubmitBtn = panel.querySelector('.recap-submit');
            if (recapSubmitBtn) recapSubmitBtn.onclick = () => { if (typeof openScoreSubmit === 'function') openScoreSubmit(winnerSide, stats); };
            // v19.3：本地生成战绩分享图，不上传任何数据
            const recapShareBtn = panel.querySelector('.recap-share');
            if (recapShareBtn) recapShareBtn.onclick = () => { if (typeof shareRecapCard === 'function') shareRecapCard(winnerSide, stats); };
        });
        _recapPromise = p;
        return p;
    }

/* ===== 状态自愈：移动端长时间挂起后恢复操作 ===== */
// 现象：手机浏览器长时间挂起后返回，按钮偶发全部无响应（需刷新）。
// 原因：挂起期间弹窗的 Promise 不会 resolve，gameState.isModalOpen / aiActing / networkSkillBusy 可能残留为 true，
//       所有点击入口被这些“忙”标志挡住。这里做轻量自愈：只在确认没有对应 DOM 弹窗时释放标志，避免误伤真实弹窗。
function recoverStuckUi() {
    if (typeof gameState === "undefined" || !gameState) return;
    // v18.55：浮层清单统一走 hasBlockingOverlayDom（与弹窗入口/关闭路径同一口径，避免两套清单漂移）
    const hasOverlay = (typeof hasBlockingOverlayDom === 'function')
        ? hasBlockingOverlayDom()
        : !!document.querySelector('.custom-modal,.modal-overlay,.mode-select-overlay,.deck-builder-panel,.prepick-overlay,.discard-overlay,.recap-overlay,.tutorial-overlay,.pokedex-overlay,.pool-overlay,.rank-overlay,.rank-modal,.test-panel,.dev-auth-overlay,.equip-overlay,.equipment-shop-overlay,.confirm-overlay,.select-overlay');
    if (gameState.isModalOpen && !hasOverlay) {
        gameState.isModalOpen = false;
        gameState.awaitingSkillTarget = false;
        gameState.awaitingGlide = false;
        gameState.awaitingMirrorAttack = false;
        gameState.awaitingDualswordAttack = false;
        gameState.awaitingEquipmentTarget = false;
        if (typeof networkPromptSide !== "undefined" && typeof networkPromptSide === "number") { try { networkPromptSide = -1; } catch (e) {} }
        try { renderUI(); } catch (e) {}
        console.warn("[recover] 释放残留的弹窗锁 isModalOpen");
    }
    // v16.50：绑定「我不清楚角色机制」按钮
    (function bindDetailHelpEntry() {
        const btn = document.getElementById('detailHelpBtn');
        if (btn) btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); showDetailHelp(); });
    })();

    // AI 卡死：当前是玩家回合，却仍标记 AI 行动中
    if (typeof aiActing !== "undefined" && aiActing === true && typeof gameState.turn === "number" && typeof aiSide !== "undefined" && gameState.turn !== aiSide && !hasOverlay) {
        try { aiActing = false; } catch (e) {}
        try { renderUI(); } catch (e) {}
        console.warn("[recover] 释放残留的 aiActing");
    }
    // 联机技能忙计数卡死
    if (typeof networkSkillBusy !== "undefined" && networkSkillBusy > 0 && !hasOverlay) {
        try { networkSkillBusy = 0; } catch (e) {}
        console.warn("[recover] 释放残留的 networkSkillBusy");
    }
}
if (!window.__recoverHooked) {
    window.__recoverHooked = true;
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(recoverStuckUi, 300); });
    window.addEventListener("pageshow", () => setTimeout(recoverStuckUi, 300));
    window.addEventListener("focus", () => setTimeout(recoverStuckUi, 500));
    setInterval(recoverStuckUi, 10000);  // 兜底轮询（极轻量，仅读 DOM 标志）
}
