// ========== 管理员面板（概览/玩家/排行榜/开发者/卡牌数据）==========
// 本地正式版可移除本文件
    function openAdminPanel() {
        // 仅最高管理员（WhereIt）可访问（开发者身份 window.currentDev 控制）
        if (!(window.currentDev && window.currentDev.admin === true && window.currentDev.username === 'WhereIt')) {
            showToast(trText('🔐 仅最高管理员可访问', '🔐 Administrator only'));
            return;
        }
        // v17.67：没有管理员会话 token 时不打开面板（打开也只会 403）
        if (typeof devSessionToken === 'function' && !devSessionToken()) {
            showToast(trText('🔒 管理员会话已失效，请重新验证管理员身份', '🔒 Admin session expired, please verify again'));
            return;
        }
        if (document.querySelector('.admin-overlay')) return;
        const overlay = document.createElement('div');
        overlay.className = 'rank-overlay admin-overlay';
        const panel = document.createElement('div');
        panel.className = 'rank-modal admin-modal';

        const h2 = document.createElement('h2');
        h2.textContent = trText('⚙️ 最高管理员面板', '⚙️ Administrator Panel');
        panel.appendChild(h2);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        // Tab 栏
        const tabs = document.createElement('div');
        tabs.className = 'admin-tabs';
        const tabDefs = [
            { key: 'overview', label: trText('📊 概览', '📊 Overview') },
            { key: 'users', label: trText('👤 玩家管理', '👤 Players') },
            { key: 'rankings', label: trText('🏆 排行榜管理', '🏆 Rankings') },
            { key: 'devs', label: trText('👨‍💻 开发者管理', '👨‍💻 Developers') },
            { key: 'cards', label: trText('🃏 卡牌数据', '🃏 Cards') }
        ];
        const tabBtns = {};
        tabDefs.forEach((td) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'admin-tab';
            b.textContent = td.label;
            b.onclick = () => switchTab(td.key);
            tabs.appendChild(b);
            tabBtns[td.key] = b;
        });
        panel.appendChild(tabs);

        const content = document.createElement('div');
        content.className = 'admin-content';
        panel.appendChild(content);

        // ── Tab 1: 概览 ──
        function renderOverview() {
            content.innerHTML = '';
            const grid = document.createElement('div');
            grid.className = 'admin-stats-grid';
            const defs = [
                { key: 'totalUsers', label: trText('总玩家数', 'Total Players'), icon: '👥' },
                { key: 'totalScores', label: trText('总提交数', 'Total Submissions'), icon: '📤' },
                { key: 'maxScore', label: trText('最高分', 'Max Score'), icon: '🏆' },
                { key: 'todayScores', label: trText('今日新增', 'New Today'), icon: '🆕' }
            ];
            defs.forEach((d) => {
                const card = document.createElement('div');
                card.className = 'admin-stat-card';
                const iconEl = document.createElement('div');
                iconEl.className = 'admin-stat-icon';
                iconEl.textContent = d.icon;
                const labelEl = document.createElement('div');
                labelEl.className = 'admin-stat-label';
                labelEl.textContent = d.label;
                const valueEl = document.createElement('div');
                valueEl.className = 'admin-stat-value';
                valueEl.textContent = '-';
                card.appendChild(iconEl); card.appendChild(labelEl); card.appendChild(valueEl);
                grid.appendChild(card);
            });
            content.appendChild(grid);
            // 没有管理员会话 token 时直接提示，避免必然 403 的请求（旧版本/过期会话常见）
            const hasAdminSession = typeof devSessionToken === 'function' ? !!devSessionToken() : true;
            if (!hasAdminSession) {
                const note = document.createElement('div');
                note.className = 'admin-stats-note';
                note.textContent = trText('🔒 管理员会话已失效，请关闭面板后重新验证管理员身份', '🔒 Admin session expired; close the panel and verify again');
                content.appendChild(note);
                return;
            }
            adminApiFetch('/admin_stats.php').then((res) => {
                if (!res || !res.ok || !res.data) {
                    showToast(window.__adminAuthFailed
                        ? trText('🔒 管理员未验证或会话已过期，请重新验证', '🔒 admin not verified or session expired, please verify again')
                        : trText('❌ 加载失败，请稍后重试', '❌ Load failed, please try again later'));
                    return;
                }
                const d = res.data;
                defs.forEach((def, i) => {
                    const val = d[def.key];
                    if (val !== undefined && grid.children[i] && grid.children[i].children[2]) grid.children[i].children[2].textContent = String(val);
                });
            });
        }

        // ── Tab 2: 玩家管理 ──
        function renderUsers() {
            content.innerHTML = '';
            const state = { keyword: '', page: 1 };
            const searchRow = document.createElement('div');
            searchRow.className = 'admin-search-row';
            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.className = 'admin-search-input';
            searchInput.placeholder = trText('搜索…', 'Search…');
            const searchBtn = document.createElement('button');
            searchBtn.type = 'button';
            searchBtn.className = 'custom-modal-btn confirm admin-search-btn';
            searchBtn.textContent = trText('搜索', 'Search');
            searchBtn.onclick = () => { state.keyword = searchInput.value.trim(); state.page = 1; load(); };
            searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { state.keyword = searchInput.value.trim(); state.page = 1; load(); } });
            searchRow.appendChild(searchInput); searchRow.appendChild(searchBtn);
            content.appendChild(searchRow);

            const listWrap = document.createElement('div');
            listWrap.className = 'admin-list-wrap';
            content.appendChild(listWrap);
            const pageRow = document.createElement('div');
            pageRow.className = 'admin-page-row';
            content.appendChild(pageRow);

            async function load() {
                listWrap.innerHTML = trText('⏳ 加载中…', '⏳ Loading…');
                const res = await adminApiFetch('/admin_users.php?keyword=' + encodeURIComponent(state.keyword) + '&page=' + state.page);
                if (!res || !res.ok) { listWrap.innerHTML = ''; showToast(trText('❌ 加载失败，请稍后重试', '❌ Load failed, please try again later')); return; }
                const items = res.data || [];
                const pag = res.pagination || {};
                listWrap.innerHTML = '';
                if (items.length === 0) { listWrap.innerHTML = '<div class="admin-empty">' + trText('暂无数据', 'No data') + '</div>'; }
                const table = document.createElement('table');
                table.className = 'rank-table admin-table';
                const thead = document.createElement('thead');
                const htr = document.createElement('tr');
                [trText('ID', 'ID'), trText('昵称', 'Nickname'), trText('用户名', 'Username'), trText('注册IP', 'Reg IP'), trText('时间', 'Time'), trText('操作', 'Action')].forEach((h) => {
                    const th = document.createElement('th'); th.textContent = h; htr.appendChild(th);
                });
                thead.appendChild(htr);
                table.appendChild(thead);
                const tbody = document.createElement('tbody');
                items.forEach((u) => {
                    const tr = document.createElement('tr');
                    const mk = (v) => { const td = document.createElement('td'); td.textContent = (v != null) ? String(v) : '-'; return td; };
                    tr.appendChild(mk(u.id));
                    tr.appendChild(mk(u.nickname || u.player_name));
                    tr.appendChild(mk(u.username));
                    tr.appendChild(mk(u.register_ip || u.reg_ip || u.ip));
                    tr.appendChild(mk((u.created_at || u.create_time || u.reg_time || '').toString().replace('T', ' ').slice(0, 19)));
                    const tdOp = document.createElement('td');
                    if (String(u.username || '') !== 'WhereIt') {
                        const del = document.createElement('button');
                        del.type = 'button';
                        del.className = 'rank-del-btn';
                        del.textContent = trText('删除', 'Delete');
                        del.onclick = async () => {
                            const confirmed = await showConfirmLocal(trText('确认删除该玩家？其所有排行榜记录将同步删除！', 'Delete this player? All their ranking records will be deleted too!'), true);
                            if (!confirmed) return;
                            del.disabled = true;
                            const ok = await adminApiFetch('/admin_user_delete.php', adminOpBody({ target_id: u.id }));
                            if (ok && ok.ok) { showToast(trText('✅ 已删除', '✅ Deleted')); load(); }
                            else { del.disabled = false; showToast(trText('❌ 删除失败', '❌ Delete failed')); }
                        };
                        tdOp.appendChild(del);
                    }
                    tr.appendChild(tdOp);
                    tbody.appendChild(tr);
                });
                table.appendChild(tbody);
                listWrap.appendChild(table);
                // 分页
                pageRow.innerHTML = '';
                const totalPages = Math.max(1, pag.totalPages || pag.total_pages || pag.pages || 1);  // v16.30：服务端返回 totalPages（原只读 total_pages/pages → 恒为1，无法翻页）
                const prevBtn = document.createElement('button');
                prevBtn.type = 'button';
                prevBtn.className = 'custom-modal-btn cancel admin-page-btn';
                prevBtn.textContent = trText('◀ 上一页', '◀ Prev');
                prevBtn.disabled = state.page <= 1;
                prevBtn.onclick = () => { if (state.page > 1) { state.page--; load(); } };
                const pageInfo = document.createElement('span');
                pageInfo.className = 'admin-page-info';
                pageInfo.textContent = state.page + ' / ' + totalPages;
                const nextBtn = document.createElement('button');
                nextBtn.type = 'button';
                nextBtn.className = 'custom-modal-btn confirm admin-page-btn';
                nextBtn.textContent = trText('下一页 ▶', 'Next ▶');
                nextBtn.disabled = state.page >= totalPages;
                nextBtn.onclick = () => { if (state.page < totalPages) { state.page++; load(); } };
                pageRow.appendChild(prevBtn); pageRow.appendChild(pageInfo); pageRow.appendChild(nextBtn);
            }
            load();
        }

        // ── Tab 3: 排行榜管理 ──
        function renderRankings() {
            content.innerHTML = '';
            const state = { keyword: '', page: 1 };
            const searchRow = document.createElement('div');
            searchRow.className = 'admin-search-row';
            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.className = 'admin-search-input';
            searchInput.placeholder = trText('搜索…', 'Search…');
            const searchBtn = document.createElement('button');
            searchBtn.type = 'button';
            searchBtn.className = 'custom-modal-btn confirm admin-search-btn';
            searchBtn.textContent = trText('搜索', 'Search');
            searchBtn.onclick = () => { state.keyword = searchInput.value.trim(); state.page = 1; load(); };
            searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { state.keyword = searchInput.value.trim(); state.page = 1; load(); } });
            searchRow.appendChild(searchInput); searchRow.appendChild(searchBtn);
            content.appendChild(searchRow);

            const listWrap = document.createElement('div');
            listWrap.className = 'admin-list-wrap';
            content.appendChild(listWrap);
            const pageRow = document.createElement('div');
            pageRow.className = 'admin-page-row';
            content.appendChild(pageRow);

            async function load() {
                listWrap.innerHTML = trText('⏳ 加载中…', '⏳ Loading…');
                const res = await adminApiFetch('/admin_rankings.php?keyword=' + encodeURIComponent(state.keyword) + '&page=' + state.page);
                if (!res || !res.ok) { listWrap.innerHTML = ''; showToast(trText('❌ 加载失败，请稍后重试', '❌ Load failed, please try again later')); return; }
                const items = res.data || [];
                const pag = res.pagination || {};
                listWrap.innerHTML = '';
                if (items.length === 0) { listWrap.innerHTML = '<div class="admin-empty">' + trText('暂无数据', 'No data') + '</div>'; }
                const table = document.createElement('table');
                table.className = 'rank-table admin-table';
                const thead = document.createElement('thead');
                const htr = document.createElement('tr');
                [trText('ID', 'ID'), trText('玩家', 'Player'), trText('分数', 'Score'), trText('时间', 'Time'), trText('操作', 'Action')].forEach((h) => {
                    const th = document.createElement('th'); th.textContent = h; htr.appendChild(th);
                });
                thead.appendChild(htr);
                table.appendChild(thead);
                const tbody = document.createElement('tbody');
                items.forEach((item) => {
                    const tr = document.createElement('tr');
                    const mk = (v) => { const td = document.createElement('td'); td.textContent = (v != null) ? String(v) : '-'; return td; };
                    tr.appendChild(mk(item.id));
                    tr.appendChild(mk(item.player_name));
                    tr.appendChild(mk(item.score));
                    tr.appendChild(mk((item.created_at || item.create_time || '').toString().replace('T', ' ').slice(0, 19)));
                    const tdOp = document.createElement('td');
                    const del = document.createElement('button');
                    del.type = 'button';
                    del.className = 'rank-del-btn';
                    del.textContent = trText('删除', 'Delete');
                    del.onclick = async () => {
                        const confirmed = await showConfirmLocal(trText('确认删除该条排行榜记录？', 'Delete this ranking record?'), true);
                        if (!confirmed) return;
                        del.disabled = true;
                        const ok = await deleteRankingRecord(item.id);
                        if (ok) { showToast(trText('✅ 已删除', '✅ Deleted')); load(); }
                        else { del.disabled = false; showToast(trText('❌ 删除失败', '❌ Delete failed')); }
                    };
                    tdOp.appendChild(del);
                    tr.appendChild(tdOp);
                    tbody.appendChild(tr);
                });
                table.appendChild(tbody);
                listWrap.appendChild(table);
                pageRow.innerHTML = '';
                const totalPages = Math.max(1, pag.totalPages || pag.total_pages || pag.pages || 1);  // v16.30：服务端返回 totalPages（原只读 total_pages/pages → 恒为1，无法翻页）
                const prevBtn = document.createElement('button');
                prevBtn.type = 'button';
                prevBtn.className = 'custom-modal-btn cancel admin-page-btn';
                prevBtn.textContent = trText('◀ 上一页', '◀ Prev');
                prevBtn.disabled = state.page <= 1;
                prevBtn.onclick = () => { if (state.page > 1) { state.page--; load(); } };
                const pageInfo = document.createElement('span');
                pageInfo.className = 'admin-page-info';
                pageInfo.textContent = state.page + ' / ' + totalPages;
                const nextBtn = document.createElement('button');
                nextBtn.type = 'button';
                nextBtn.className = 'custom-modal-btn confirm admin-page-btn';
                nextBtn.textContent = trText('下一页 ▶', 'Next ▶');
                nextBtn.disabled = state.page >= totalPages;
                nextBtn.onclick = () => { if (state.page < totalPages) { state.page++; load(); } };
                pageRow.appendChild(prevBtn); pageRow.appendChild(pageInfo); pageRow.appendChild(nextBtn);
            }
            load();
        }

        // ── Tab 4: 开发者管理（复用 dev-auth 面板） ──
        function renderDevs() {
            content.innerHTML = '';
            if (typeof openDevAuthPanel === 'function') {
                // 打开原开发者验证面板；为防层级冲突，直接以链接形式提示
                const hint = document.createElement('div');
                hint.className = 'admin-devs-hint';
                hint.textContent = trText('开发者账号管理已集成在「开发者验证」面板中，点击下方按钮打开。', 'Developer account management is integrated in the "Developer Verification" panel. Click below to open it.');
                const openBtn = document.createElement('button');
                openBtn.type = 'button';
                openBtn.className = 'custom-modal-btn confirm admin-devs-open';
                openBtn.textContent = trText('🔐 打开开发者验证面板', '🔐 Open Developer Verification');
                openBtn.onclick = () => {
                    overlay.remove();
                    window.removeEventListener('keydown', onKey);
                    openDevAuthPanel();
                };
                content.appendChild(hint); content.appendChild(openBtn);
            } else {
                content.innerHTML = '<div class="admin-empty">dev-auth.js 未加载</div>';
            }
        }


        // ── Tab 5: 卡牌数据 ──
        // 手牌卡（不能放置到场上）：护盾/无中生有/鼠疫——普攻/射程/速度字段无意义，禁用编辑
        const HAND_ONLY_CARDS = ['护盾', '无中生有', '鼠疫'];
        // 嫉妒者：复制他人攻击力（放置时 dmgValue 被覆盖），禁改普攻伤害
        const COPY_ATTACK_CARDS = ['嫉妒者'];

        function renderCards() {
            content.innerHTML = '';
            const head = document.createElement('div');
            head.innerHTML = trText('<div style="padding:8px 12px;color:#9a8a6a;font-size:12px;">修改每张牌的基础数值（本局立即生效；保存后所有玩家生效）。护盾/无中生有/鼠疫为手牌卡（禁改普攻/射程/速度）；嫉妒者复制攻击（禁改普攻伤害）；0攻单位标注「零攻」。</div>', "Edit each card's base stats (applies immediately; saved for all players). Shield/Out-of-Thin-Air/Plague are hand-only; Jealous copies attack; 0-dmg units marked zero-attack.");
            content.appendChild(head);

            // 加载后端配置（若有则覆盖默认值）
            adminApiFetch('/admin_cards.php').then((res) => {
                const serverCfg = (res && res.ok && res.config) ? res.config : {};
                buildCardEditor(serverCfg);
            }).catch(() => buildCardEditor({}));

            function buildCardEditor(serverCfg) {
                const cards = (typeof CARD_LIBRARY !== 'undefined') ? CARD_LIBRARY.slice() : [];
                if (!cards.length) { content.innerHTML = '<div class="admin-empty">CARD_LIBRARY 未加载</div>'; return; }
                // 按拼音排序（zh collation）
                cards.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));

                // 搜索框
                const searchWrap = document.createElement('div');
                searchWrap.className = 'admin-search-row';
                const searchInput = document.createElement('input');
                searchInput.className = 'admin-search-input';
                searchInput.placeholder = trText('🔍 搜索卡名…', '🔍 Search card…');
                searchInput.style.flex = '1';
                searchWrap.appendChild(searchInput);
                content.appendChild(searchWrap);

                const table = document.createElement('div');
                table.className = 'admin-cards-table';
                const header = document.createElement('div');
                header.className = 'admin-cards-row admin-cards-head';
                header.innerHTML = trText('<span class="ac-name">卡名</span><span class="ac-f">费用</span><span class="ac-f">等级</span><span class="ac-f">生命</span><span class="ac-f">普攻</span><span class="ac-f">属性</span><span class="ac-f">射程</span><span class="ac-f">速度</span><span class="ac-note">说明</span>', '<span class="ac-name">Card</span><span class="ac-f">Cost</span><span class="ac-f">Grade</span><span class="ac-f">Life</span><span class="ac-f">Dmg</span><span class="ac-f">Type</span><span class="ac-f">Range</span><span class="ac-f">Speed</span><span class="ac-note">Note</span>');
                table.appendChild(header);

                const edited = {}; // 卡名 -> {字段: 新值}
                const rows = []; // 卡名 -> row 元素（用于搜索过滤）

                cards.forEach((card) => {
                    if (!card || !card.name) return;
                    const row = document.createElement('div');
                    row.className = 'admin-cards-row';

                    // 合并后端配置（若该卡有配置）
                    const cfg = (serverCfg && serverCfg[card.name]) ? serverCfg[card.name] : {};
                    const val = (f) => (cfg[f] !== undefined ? cfg[f] : card[f]);

                    const handOnly = HAND_ONLY_CARDS.includes(card.name);
                    const copyAtk = COPY_ATTACK_CARDS.includes(card.name);
                    const zeroAtk = (val('dmgValue') || 0) <= 0 && !copyAtk;

                    const nameEl = document.createElement('span');
                    nameEl.className = 'ac-name';
                    nameEl.textContent = card.name;
                    row.appendChild(nameEl);

                    // 字段编辑（handOnly: 禁改 dmgValue/range/speed；copyAtk: 禁改 dmgValue）
                    const fieldDefs = [
                        { f: 'cost', label: '费', disabled: false },
                        { f: 'grade', label: '等', disabled: false },
                        { f: 'life', label: '命', disabled: false },
                        { f: 'dmgValue', label: '攻', disabled: handOnly || copyAtk },
                        { f: 'dmgType', label: '属', disabled: handOnly, isType: true },
                        { f: 'range', label: '程', disabled: handOnly },
                        { f: 'speed', label: '速', disabled: handOnly }
                    ];

                    fieldDefs.forEach((fd) => {
                        const wrap = document.createElement('span');
                        wrap.className = 'ac-f';
                        const inp = document.createElement(fd.isType ? 'select' : 'input');
                        inp.className = 'ac-input';
                        if (fd.disabled) inp.disabled = true;
                        if (fd.isType) {
                            ['⚔️', '🔮', '🔪'].forEach((t) => {  // 物伤⚔️/法伤🔮/真伤🔪（真伤：无视护盾减伤，攻击自动 isUnblockable）
                                const opt = document.createElement('option');
                                opt.value = t; opt.textContent = t;
                                if (t === val('dmgType')) opt.selected = true;
                                inp.appendChild(opt);
                            });
                            // 属性（dmgType）下拉选择：记录修改（此前遗漏导致改了不生效）
                            inp.addEventListener('change', () => { edited[card.name] = edited[card.name] || {}; edited[card.name][fd.f] = inp.value; });
                        } else {
                            inp.type = 'number';
                            inp.min = '0';
                            inp.value = val(fd.f);
                            inp.addEventListener('input', () => { edited[card.name] = edited[card.name] || {}; edited[card.name][fd.f] = inp.value; });
                        }
                        wrap.appendChild(inp);
                        row.appendChild(wrap);
                    });

                    const noteEl = document.createElement('span');
                    noteEl.className = 'ac-note';
                    noteEl.textContent = handOnly ? trText('手牌卡', 'hand-only') : copyAtk ? trText('复制攻击', 'copies atk') : zeroAtk ? trText('零攻', 'zero-atk') : '';
                    row.appendChild(noteEl);

                    table.appendChild(row);
                    rows[card.name] = row;
                });

                content.appendChild(table);

                // 搜索过滤：按卡名拼音/关键字隐藏不匹配的行
                searchInput.addEventListener('input', () => {
                    const q = searchInput.value.trim().toLowerCase();
                    for (const [name, rowEl] of Object.entries(rows)) {
                        rowEl.style.display = (!q || name.toLowerCase().includes(q)) ? '' : 'none';
                    }
                });

                // 保存按钮
                const saveBtn = document.createElement('button');
                saveBtn.type = 'button';
                saveBtn.className = 'custom-modal-btn confirm';
                saveBtn.style.marginTop = '12px';
                saveBtn.textContent = trText('💾 保存所有修改', '💾 Save all changes');
                saveBtn.onclick = async () => {
                    if (Object.keys(edited).length === 0) { showToast(trText('没有修改', 'No changes')); return; }
                    // 应用到本地 CARD_LIBRARY（立即生效）
                    let applied = 0;
                    for (const [name, fields] of Object.entries(edited)) {
                        const card = cards.find((c) => c && c.name === name);
                        if (!card) continue;
                        for (const [f, v] of Object.entries(fields)) {
                            if (f === 'dmgType') card[f] = v;
                            else card[f] = parseInt(v, 10) || 0;
                        }
                        applied++;
                    }
                    // 保存到后端（所有玩家生效）
                    const saveData = {};
                    for (const [name, fields] of Object.entries(edited)) {
                        const card = cards.find((c) => c && c.name === name);
                        if (!card) continue;
                        saveData[name] = {};
                        for (const f of ['cost', 'grade', 'life', 'dmgValue', 'dmgType', 'range', 'speed']) saveData[name][f] = card[f];
                    }
                    try {
                        const res = await adminApiFetch('/admin_cards.php', { config: saveData });
                        showToast(trText('💾 已保存 ' + applied + ' 张卡', '💾 Saved ' + applied + ' cards'));
                    } catch (e) {
                        showToast(trText('⚠️ 保存失败（本地已生效）', '⚠️ Save failed (applied locally)'));
                    }
                    renderCards(); // 刷新（显示更新后的值）
                };
                content.appendChild(saveBtn);
            }
        }

        function switchTab(key) {
            Object.keys(tabBtns).forEach((k) => tabBtns[k].classList.toggle('active', k === key));
            if (key === 'overview') renderOverview();
            else if (key === 'users') renderUsers();
            else if (key === 'rankings') renderRankings();
            else if (key === 'devs') renderDevs();
            else if (key === 'cards') renderCards();
        }

        function closeAdmin() { overlay.remove(); releaseModalLockIfNoOverlay(); window.removeEventListener('keydown', onKey); }
        function onKey(e) { if (e.key === 'Escape') closeAdmin(); }
        closeBtn.onclick = closeAdmin;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAdmin(); });

        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.addEventListener('keydown', onKey);
        switchTab('overview');
    }


    // ========== 个人设置（修改密码 / 修改昵称 / 删除我的分数） ==========
    // 入口：HUD 昵称徽标内「⚙️ 设置」按钮（仅玩家登录 window.currentUser 存在时显示）