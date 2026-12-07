// ========== UI 面板（管理/设置/玩家认证/排行榜/成绩/复盘注释）==========
// 从 ui-overlay.js 拆分：最高管理员管理面板(1198) 起的全部后端/面板逻辑
    // ========== 最高管理员管理面板（统一 WhereIt 管理入口） ==========
    // 入口：HUD「⚙️ 管理面板」按钮（仅开发者身份 window.currentDev.admin && username==='WhereIt' 可见）
    // 4 个 Tab：📊 概览 / 👤 玩家管理 / 🏆 排行榜管理 / 👨‍💻 开发者管理
    // ========== 玩家设置 ==========
    function openUserSettings() {
        // v19.7：侧边栏分页（体验 / 成就 / 账号），不再把所有内容堆在单页；
        // 体验/成就为本机功能未登录可用，账号项（改密/昵称/删分）仅登录后显示。
        if (document.querySelector('.settings-overlay')) return;
        const overlay = document.createElement('div');
        overlay.className = 'rank-overlay settings-overlay';
        const panel = document.createElement('div');
        panel.className = 'rank-modal settings-modal settings-sidebar-modal';

        const h2 = document.createElement('h2');
        h2.textContent = trText('⚙️ 个人设置', '⚙️ Account Settings');
        panel.appendChild(h2);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        // 当前身份（未登录显示游客提示）
        const who = document.createElement('div');
        who.className = 'settings-who';
        who.textContent = window.currentUser
            ? trText('👤 ' + (window.currentUser.nickname || window.currentUser.username || ''), '👤 ' + (window.currentUser.nickname || window.currentUser.username || ''))
            : trText('🔓 未登录 · 体验与成就只保存在本机', '🔓 Not logged in · experience & achievements are local-only');
        panel.appendChild(who);

        // 侧边栏 + 内容区
        const body = document.createElement('div');
        body.className = 'settings-body';
        const nav = document.createElement('div');
        nav.className = 'settings-nav';
        const content = document.createElement('div');
        content.className = 'settings-content';
        body.appendChild(nav); body.appendChild(content);
        panel.appendChild(body);
        // v19.22：把原来的单一「体验」拆成音效 / 画面 / 按键三页，避免设置项过长。
        const TABS = [
            { id: 'exp_audio', label: trText('🎛️ 音效', '🎛️ Audio') },
            { id: 'exp_visual', label: trText('🖥️ 画面', '🖥️ Visual') },
            { id: 'exp_keys', label: trText('⌨️ 按键', '⌨️ Keys') },
            { id: 'ach', label: trText('🏅 成就', '🏅 Achievements') },
            { id: 'acct', label: trText('🔐 账号', '🔐 Account') }
        ];
        let active = 'exp_audio';
        function renderNav() {
            nav.innerHTML = '';
            TABS.forEach(tb => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'settings-nav-btn' + (active === tb.id ? ' active' : '');
                b.textContent = tb.label;
                b.onclick = () => { active = tb.id; renderNav(); renderContent(); };
                nav.appendChild(b);
            });
        }
        function renderContent() {
            content.innerHTML = '';
            if (active === 'exp_audio' || active === 'exp_visual' || active === 'exp_keys') {
                const group = active === 'exp_audio' ? 'audio' : (active === 'exp_visual' ? 'visual' : 'shortcuts');
                if (typeof buildExperienceSettingsSection === 'function') {
                    try { content.appendChild(buildExperienceSettingsSection(null, group)); } catch (e) { console.error('体验设置注入失败:', e); }
                }
                if (group !== 'shortcuts') {
                    const resetRow = document.createElement('div');
                    resetRow.className = 'exp-reset-row';
                    const resetBtn = document.createElement('button');
                    resetBtn.type = 'button';
                    resetBtn.className = 'custom-modal-btn settings-btn';
                    resetBtn.textContent = group === 'audio'
                        ? trText('恢复本页默认（音效/震动）', 'Restore audio defaults')
                        : trText('恢复本页默认（画面/辅助）', 'Restore visual defaults');
                    resetBtn.onclick = () => {
                        if (typeof resetExperienceSettingsGroup === 'function') resetExperienceSettingsGroup(group);
                        renderContent();
                    };
                    resetRow.appendChild(resetBtn);
                    content.appendChild(resetRow);
                }
            } else if (active === 'ach') {
                if (typeof buildAchievementsList === 'function' && typeof loadAchievements === 'function'
                    && typeof ACHIEVEMENT_DEFS !== 'undefined' && Array.isArray(ACHIEVEMENT_DEFS)) {
                    const d = loadAchievements();
                    const n = ACHIEVEMENT_DEFS.filter(x => d.unlocked[x.id]).length;
                    const cnt = document.createElement('div');
                    cnt.className = 'settings-ach-count';
                    cnt.textContent = trText(`已解锁 ${n} / ${ACHIEVEMENT_DEFS.length} · 点击分类可折叠`, `Unlocked ${n} / ${ACHIEVEMENT_DEFS.length}`);
                    content.appendChild(cnt);
                    content.appendChild(buildAchievementsList());
                }
            } else {
                if (window.currentUser) renderAccountSections(content);
                else renderGuestLogin(content);
            }
        }

        // ── 账号页（仅登录）：① 修改密码 ──
        function renderAccountSections(container) {
        // ── ① 修改密码 ──
        const pwdSection = document.createElement('div');
        pwdSection.className = 'settings-section';
        const pwdTitle = document.createElement('h3');
        pwdTitle.textContent = trText('🔒 修改密码', '🔒 Change Password');
        pwdSection.appendChild(pwdTitle);
        const pwdMsg = document.createElement('div');
        pwdMsg.className = 'settings-msg';
        const mkPwdRow = (label, ph, type) => {
            const row = document.createElement('div');
            row.className = 'rank-form-row settings-row';
            const lab = document.createElement('label');
            lab.textContent = label;
            const inp = document.createElement('input');
            inp.type = type || 'password';
            inp.placeholder = ph;
            row.appendChild(lab); row.appendChild(inp);
            return { row: row, input: inp };
        };
        const oldRow = mkPwdRow(trText('旧密码', 'Old Password'), trText('输入旧密码', 'Enter old password'));
        const newRow = mkPwdRow(trText('新密码', 'New Password'), trText('输入新密码（4-32 位）', 'Enter new password (4-32 chars)'));
        const cfmRow = mkPwdRow(trText('确认新密码', 'Confirm New Password'), trText('再次输入新密码', 'Enter new password again'));
        pwdSection.appendChild(oldRow.row); pwdSection.appendChild(newRow.row); pwdSection.appendChild(cfmRow.row);
        pwdSection.appendChild(pwdMsg);
        const pwdBtn = document.createElement('button');
        pwdBtn.type = 'button';
        pwdBtn.className = 'custom-modal-btn confirm settings-btn';
        pwdBtn.textContent = trText('修改密码', 'Change Password');
        pwdSection.appendChild(pwdBtn);
        container.appendChild(pwdSection);

        pwdBtn.onclick = async () => {
            const oldP = oldRow.input.value || '';
            const newP = newRow.input.value || '';
            const cfm = cfmRow.input.value || '';
            if (newP.length < 4 || newP.length > 32) { pwdMsg.textContent = trText('❌ ' + t('settings.err.pwd'), '❌ ' + t('settings.err.pwd')); return; }
            if (newP !== cfm) { pwdMsg.textContent = trText('❌ ' + t('settings.pwd.mismatch'), '❌ ' + t('settings.pwd.mismatch')); return; }
            pwdBtn.disabled = true;
            pwdMsg.textContent = trText('⏳ 提交中…', '⏳ Submitting…');
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 10000);
                const response = await fetch(PLAYER_API_BASE + '/user_change_password.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: getPlayerToken(), old_password: oldP, new_password: newP }),
                    signal: controller.signal
                });
                clearTimeout(timer);
                const data = await response.json().catch(() => ({}));
                if (isUserNotExists(data)) { handleUserNotExists(); return; }
                if (data && data.ok) {
                    pwdMsg.className = 'settings-msg ok';
                    pwdMsg.textContent = trText('✅ ' + t('settings.pwd.done'), '✅ ' + t('settings.pwd.done'));
                    // 修改密码成功：清除登录态，跳转登录页（需用新密码重新登录）
                    setTimeout(() => {
                        clearPlayerToken();
                        setCurrentUser(null);
                        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
                        updatePlayerAuthHUD();
                        if (typeof window !== 'undefined' && window.location) window.location.reload();
                    }, 900);
                } else if (data && (data.code === 'OLD_PASSWORD_ERROR' || data.error === 'old_password')) {
                    pwdMsg.textContent = trText('❌ ' + t('settings.pwd.oldErr'), '❌ ' + t('settings.pwd.oldErr'));
                    pwdBtn.disabled = false;
                } else {
                    pwdMsg.textContent = trText('❌ ' + (data && data.msg ? data.msg : t('settings.err.network')), '❌ ' + (data && data.msg ? data.msg : t('settings.err.network')));
                    pwdBtn.disabled = false;
                }
            } catch (e) {
                console.error('修改密码失败:', e);
                pwdMsg.textContent = trText('❌ ' + t('settings.err.network'), '❌ ' + t('settings.err.network'));
                pwdBtn.disabled = false;
            }
        };

        // ── ② 修改昵称 ──
        const nickSection = document.createElement('div');
        nickSection.className = 'settings-section';
        const nickTitle = document.createElement('h3');
        nickTitle.textContent = trText('📝 修改昵称', '📝 Change Nickname');
        nickSection.appendChild(nickTitle);
        const nickMsg = document.createElement('div');
        nickMsg.className = 'settings-msg';
        const nickRow = mkPwdRow(trText('新昵称', 'New Nickname'), trText('输入新昵称（可中文）', 'Enter new nickname (Chinese OK)'), 'text');
        nickSection.appendChild(nickRow.row);
        nickSection.appendChild(nickMsg);
        const nickBtn = document.createElement('button');
        nickBtn.type = 'button';
        nickBtn.className = 'custom-modal-btn confirm settings-btn';
        nickBtn.textContent = trText('修改昵称', 'Change Nickname');
        nickSection.appendChild(nickBtn);
        container.appendChild(nickSection);

        nickBtn.onclick = async () => {
            const n = String(nickRow.input.value || '').trim();
            if (!/^[^<>"'`]{1,20}$/.test(n)) { nickMsg.textContent = trText('❌ ' + t('settings.err.nick'), '❌ ' + t('settings.err.nick')); return; }
            nickBtn.disabled = true;
            nickMsg.textContent = trText('⏳ 提交中…', '⏳ Submitting…');
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 10000);
                const response = await fetch(PLAYER_API_BASE + '/user_change_nickname.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: getPlayerToken(), nickname: n }),
                    signal: controller.signal
                });
                clearTimeout(timer);
                const data = await response.json().catch(() => ({}));
                if (isUserNotExists(data)) { handleUserNotExists(); return; }
                if (data && data.ok) {
                    // 更新 currentUser.nickname + 新 Token
                    const newToken = data.token || getPlayerToken();
                    if (newToken) setPlayerToken(newToken);
                    if (window.currentUser) {
                        window.currentUser.nickname = data.nickname || n;
                        if (typeof setCurrentUser === 'function') setCurrentUser(window.currentUser);
                    }
                    updatePlayerAuthHUD();
                    nickMsg.className = 'settings-msg ok';
                    nickMsg.textContent = trText('✅ ' + t('settings.nick.done'), '✅ ' + t('settings.nick.done'));
                    nickBtn.disabled = false;
                } else {
                    nickMsg.textContent = trText('❌ ' + (data && data.msg ? data.msg : t('settings.err.network')), '❌ ' + (data && data.msg ? data.msg : t('settings.err.network')));
                    nickBtn.disabled = false;
                }
            } catch (e) {
                console.error('修改昵称失败:', e);
                nickMsg.textContent = trText('❌ ' + t('settings.err.network'), '❌ ' + t('settings.err.network'));
                nickBtn.disabled = false;
            }
        };

        // ── ③ 删除我的分数（危险操作） ──
        const delSection = document.createElement('div');
        delSection.className = 'settings-section settings-danger';
        const delTitle = document.createElement('h3');
        delTitle.textContent = trText('🗑️ 删除我的分数', '🗑️ Delete My Scores');
        delSection.appendChild(delTitle);
        const delWarn = document.createElement('div');
        delWarn.className = 'settings-danger-warn';
        delWarn.textContent = trText('⚠️ ' + t('settings.del.warn'), '⚠️ ' + t('settings.del.warn'));
        delSection.appendChild(delWarn);
        const delMsg = document.createElement('div');
        delMsg.className = 'settings-msg';
        delSection.appendChild(delMsg);
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'custom-modal-btn settings-btn settings-danger-btn';
        delBtn.textContent = trText('删除我的分数', 'Delete My Scores');
        delSection.appendChild(delBtn);
        container.appendChild(delSection);

        delBtn.onclick = async () => {
            const confirmed = await showConfirmLocal(trText('确认删除你在排行榜中的所有分数记录？此操作不可恢复！', 'Delete ALL your ranking scores? This cannot be undone!'), true);
            if (!confirmed) return;
            delBtn.disabled = true;
            delMsg.textContent = trText('⏳ 删除中…', '⏳ Deleting…');
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 10000);
                const response = await fetch(PLAYER_API_BASE + '/user_delete_scores.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: getPlayerToken() }),
                    signal: controller.signal
                });
                clearTimeout(timer);
                const data = await response.json().catch(() => ({}));
                if (isUserNotExists(data)) { handleUserNotExists(); return; }
                if (data && data.ok) {
                    delMsg.className = 'settings-msg ok';
                    delMsg.textContent = trText('✅ ' + t('settings.del.done'), '✅ ' + t('settings.del.done'));
                    delBtn.disabled = false;
                } else {
                    delMsg.textContent = trText('❌ ' + (data && data.msg ? data.msg : t('settings.err.network')), '❌ ' + (data && data.msg ? data.msg : t('settings.err.network')));
                    delBtn.disabled = false;
                }
            } catch (e) {
                console.error('删除分数失败:', e);
                delMsg.textContent = trText('❌ ' + t('settings.err.network'), '❌ ' + t('settings.err.network'));
                delBtn.disabled = false;
            }
        };

        }

        // ── 账号页（未登录）：登录/注册入口 ──
        function renderGuestLogin(container) {
            // 未登录：体验/成就可直接使用；账号相关需登录
            const loginSection = document.createElement('div');
            loginSection.className = 'settings-section';
            const loginTitle = document.createElement('h3');
            loginTitle.textContent = trText('🔐 账号', '🔐 Account');
            loginSection.appendChild(loginTitle);
            const loginHint = document.createElement('div');
            loginHint.className = 'settings-ach-count';
            loginHint.textContent = trText('登录后可修改密码/昵称、提交战绩。体验设置与成就无需登录。', 'Login to change password/nickname and submit scores. Experience & achievements need no login.');
            loginSection.appendChild(loginHint);
            const loginBtn = document.createElement('button');
            loginBtn.type = 'button';
            loginBtn.className = 'custom-modal-btn confirm settings-btn';
            loginBtn.textContent = trText('🔐 登录 / 注册', '🔐 Login / Register');
            loginBtn.onclick = () => {
                closeSettings();
                if (typeof openPlayerAuthModal === 'function') openPlayerAuthModal(() => { openUserSettings(); });
            };
            loginSection.appendChild(loginBtn);
            container.appendChild(loginSection);
        }

        function closeSettings() {
            if (typeof cleanupShortcutCapture === 'function') cleanupShortcutCapture();
            overlay.remove(); releaseModalLockIfNoOverlay(); window.removeEventListener('keydown', onKey);
        }
        function onKey(e) { if (e.key === 'Escape') closeSettings(); }
        closeBtn.onclick = closeSettings;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSettings(); });

        renderNav();
        renderContent();
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.addEventListener('keydown', onKey);
    }


    // ========== 玩家账号（普通玩家登录/注册） ==========
    // 后端接口：POST /register.php / login.php / verify_token.php（相对路径 /api，HTTPS 域名部署自动指向当前域名）
    // token 为 Base64 编码 JSON（含 user_id/username/nickname/expire 7天），前端原样存储与传递
    const PLAYER_API_BASE = '/api';  // 相对路径：HTTPS 域名部署下自动指向当前域名 /api（修复混合内容拦截）
    // 玩家登录态统一存 window.currentUser（读写见 backend-auth.js 的 setCurrentUser/playerCurrentUser）；
    // 本文件不要再声明裸 currentUser 变量，避免脚本加载顺序导致 ReferenceError
    if (typeof window !== 'undefined') window.currentUser = null;

    // ── Token / 用户信息存取 ──
    // ========== 复盘注释（游戏内功能）==========
    function generateRecapCommentary(winnerSide, stats, events) {
        const sideName = s => s === 0 ? '蓝方' : '红方';
        const isDraw = winnerSide === -1;
        const loserSide = isDraw ? -1 : 1 - winnerSide;
        let lines = [];

        // 1. 总体评价（节奏与风格）
        const turns = stats.turnCount || 0;
        if (isDraw) {
            lines.push(`本局共 ${turns} 回合，双方在死亡回合中均无法击败对方本体，以平局收场。`);
        } else if (turns <= 6) {
            lines.push(`本局仅 ${turns} 回合便分出胜负，${sideName(winnerSide)}以凌厉攻势速战速决。`);
        } else if (turns <= 12) {
            lines.push(`本局共 ${turns} 回合，节奏适中。${sideName(winnerSide)}凭借更稳健的运营取得胜利。`);
        } else {
            lines.push(`本局长达 ${turns} 回合，是一场拉锯战。${sideName(winnerSide)}在持久战中展现了更优的资源管理。`);
        }

        // 2. 伤害对比分析
        const dmgWin = stats.totalDamage?.[winnerSide] || 0;
        const dmgLose = stats.totalDamage?.[loserSide] || 0;
        if (dmgWin > dmgLose * 1.5 && dmgWin > 0) {
            lines.push(`伤害输出方面，${sideName(winnerSide)}以 ${dmgWin} 对 ${dmgLose} 形成压制，展现了强大的场面控制力。`);
        } else if (dmgLose > dmgWin * 1.2 && dmgLose > 0) {
            lines.push(`尽管${sideName(loserSide)}总伤害更高(${dmgLose} vs ${dmgWin})，但${sideName(winnerSide)}的伤害更有效率，直击要害。`);
        } else if (dmgWin > 0 || dmgLose > 0) {
            lines.push(`双方伤害输出接近(${dmgWin} vs ${dmgLose})，胜负在于关键时刻的决策。`);
        }

        // 3. 击杀交换分析
        const killWin = stats.unitsKilled?.[winnerSide] || 0;
        const killLose = stats.unitsKilled?.[loserSide] || 0;
        if (killWin > killLose + 2) {
            lines.push(`单位交换上，${sideName(winnerSide)}以 ${killWin}:${killLose} 大幅领先，场面优势明显。`);
        } else if (killWin > 0 || killLose > 0) {
            lines.push(`单位交换 ${killWin}:${killLose}，双方互有取舍。`);
        }

        // 3.5 击杀之王（表扬击杀最多的单位，而非只看攻击本体）
        // v16.30：统计 key 改为「阵营|卡名」，显示名从 data.name 取（兼容旧快照里以卡名为 key 的数据）
        const unitKills = stats.unitKills || {};
        let topKiller = null, topKills = 0;
        for (let [key, data] of Object.entries(unitKills)) {
            if (data.count > topKills) {
                topKills = data.count;
                topKiller = { name: data.name || String(key).split('|').slice(1).join('|') || key, side: data.side };
            }
        }
        if (topKiller && topKills >= 2) {
            const killerSideName = topKiller.side === 0 ? '蓝方' : '红方';
            lines.push(`⚔️ 击杀之王：${killerSideName}的<b>${topKiller.name}</b>单场击杀${topKills}名敌军，是战场上的核心战力。`);
        }

        // 3.6 助攻之王（v16.90）：助攻极高（≥3）的单位单独展示
        const unitAssists = stats.unitAssists || {};
        let topAssister = null, topAssists = 0;
        for (let [key, data] of Object.entries(unitAssists)) {
            if (!data) continue;
            const name = data.name || String(key).split('|').slice(1).join('|') || key;
            if (name === "龙兵") continue;  // 无尽模式 token 不参与点评
            if ((data.count || 0) > topAssists) {
                topAssists = data.count || 0;
                topAssister = { name: name, side: data.side };
            }
        }
        if (topAssister && topAssists >= 3) {
            const assisterSideName = topAssister.side === 0 ? '蓝方' : '红方';
            lines.push(`💡 助攻之王：${assisterSideName}的<b>${topAssister.name}</b>单场助攻${topAssists}次，串联全队输出，是隐形的节奏核心。`);
        }

        // 4. 技能运用评价
        const skillWin = stats.skillsUsed?.[winnerSide] || 0;
        const skillLose = stats.skillsUsed?.[loserSide] || 0;
        if (skillWin > skillLose + 2) {
            lines.push(`技能运用上，${sideName(winnerSide)}更活跃(${skillWin}次 vs ${skillLose}次)，把握了更多战术机会。`);
        } else if (skillWin === 0 && skillLose > 2) {
            lines.push(`${sideName(winnerSide)}未使用任何技能便取得胜利，纯粹靠单位质量碾压。`);
        }

        // 6. 本体伤害分析
        const baseWin = stats.baseDamage?.[winnerSide] || 0;
        const baseLose = stats.baseDamage?.[loserSide] || 0;
        if (baseWin >= 10) {
            lines.push(`${sideName(winnerSide)}对敌方本体累积 ${baseWin} 点伤害，进攻目标明确。`);
        }
        if (baseLose > 0 && baseLose >= 5) {
            lines.push(`${sideName(loserSide)}也造成了 ${baseLose} 点本体伤害，但未能完成致命一击。`);
        }

        // 7. 关键事件亮点（从事件中提取击杀）
        const killEvents = events.filter(e => e.category === 'skill_kill');
        if (killEvents.length > 0) {
            lines.push(`本场共触发 ${killEvents.length} 次秒杀，关键单位被及时处理。`);
        }

        return lines.map(l => `<p>${l}</p>`).join('');
    }

    // 战术亮点点评：根据识别到的战术事件类型生成生动点评
    function generateTacticalHighlights(events, stats) {
        const sideName = s => s === 0 ? '蓝方' : '红方';
        const tacticalStats = stats.tacticalEvents || {};

        // 按战术类型分组事件，保留首次和末次发生的回合
        const tacticGroups = {};
        events.forEach(e => {
            if (!e.tactic) return;
            if (!tacticGroups[e.tactic]) tacticGroups[e.tactic] = { count: 0, side: e.side, firstTurn: e.turnCount, lastTurn: e.turnCount, msgs: [] };
            const g = tacticGroups[e.tactic];
            g.count++;
            // 阵营只取首次触发方（避免双方都触发的战术被最后一方覆盖归因）
            if (g.count === 1) g.side = e.side;
            if (e.turnCount < g.firstTurn) g.firstTurn = e.turnCount;
            if (e.turnCount > g.lastTurn) g.lastTurn = e.turnCount;
            if (g.msgs.length < 3) g.msgs.push(e.msg);
        });

        if (Object.keys(tacticGroups).length === 0) return '';

        // 战术点评模板：每种战术类型对应生动的点评文案
        const TACTIC_COMMENTARY = {
            knight_execute: {
                icon: '⚔️',
                title: '骑士无情斩',
                desc: (g) => `共发动 <b>${g.count}</b> 次秒杀，精准清除关键目标。骑士的秒杀是战场上的死刑判决，让敌方高价值单位无处遁形！`
            },
            zhanyue_execute: {
                icon: '🗡️',
                title: '斩月收割',
                desc: (g) => `斩月标记收割 <b>${g.count}</b> 次，将标记目标一一斩落，展现了致命的连锁击杀艺术！`
            },
            weaponsmith_buff: {
                icon: '🛠️',
                title: '武器商协作',
                desc: (g) => `武器商提供 <b>${g.count}</b> 次攻速加持，让友军化身战场绞肉机，形成压制性火力网！`
            },
            shaLin_lockdown: {
                icon: '🪞',
                title: '纱琳封路',
                desc: (g) => `纱琳施放 <b>${g.count}</b> 次精妙定身，封锁敌方走位并额外增伤，完美掌控战场节奏！`
            },
            wrestler_throw: {
                icon: '💪',
                title: '大力士摔投',
                desc: (g) => `大力士完成 <b>${g.count}</b> 次摔投，将敌人粗暴甩飞，打乱敌方阵型的同时制造孤立击杀机会！`
            },
            pull: {
                icon: '🧲',
                title: '拉拽陷阱',
                desc: (g) => `塞壬拉拽 <b>${g.count}</b> 次，将敌方单位拖入死亡陷阱，让远程输出者无处可逃！`
            },
            cupid_bind: {
                icon: '💘',
                title: '爱神共生死',
                desc: (g) => `爱神缔结 <b>${g.count}</b> 次共生死契约，绑定敌方单位形成连锁死亡威胁，牵一发动全身！`
            },
            shield_block: {
                icon: '🛡️',
                title: '护盾防御',
                desc: (g) => `护盾成功抵挡 <b>${g.count}</b> 次攻击，为友军争取了宝贵的生存与反击时间！`
            },
            absolute_immunity: {
                icon: '✨',
                title: '绝对免疫',
                desc: (g) => `枷锁猎手护盾破碎后触发 <b>${g.count}</b> 次绝对免疫，化身无敌战神横扫战场！`
            },
            drummer_buff: {
                icon: '🥁',
                title: '鼓手鼓舞',
                desc: (g) => `鼓手 <b>${g.count}</b> 次鼓舞友军，提升物伤/法伤，用节奏驱动整个团队的战斗力！`
            },
            alcohol_boost: {
                icon: '🍺',
                title: '酒类强化',
                desc: (g) => `酒类强化触发 <b>${g.count}</b> 次，让友军在醉意中爆发出超常战力！`
            },
            critical_hit: {
                icon: '💥',
                title: '致命暴击',
                desc: (g) => `全场触发 <b>${g.count}</b> 次暴击，每一次都是意料之外的致命一击！`
            },
            plague_spread: {
                icon: '🦠',
                title: '鼠疫蔓延',
                desc: (g) => `鼠疫扩散 <b>${g.count}</b> 次，在敌方阵线中播种瘟疫，让感染如野火般蔓延！`
            },
            revive: {
                icon: '🔄',
                title: '起死回生',
                desc: (g) => `猫的复活触发 <b>${g.count}</b> 次，让倒下的单位重返战场，给了敌方致命的意外！`
            },
            nerd_jam: {
                icon: '🤖',
                title: '行动干扰',
                desc: (g) => `书呆子启动 <b>${g.count}</b> 次行动干扰，打乱敌方攻击节奏，让对手的计划化为泡影！`
            },
            jinwei_disable: {
                icon: '🎴',
                title: '禁卫封牌',
                desc: (g) => `禁卫 <b>${g.count}</b> 次禁用敌方手牌，切断对手的战术选择，从信息层面压制对手！`
            },
            stun: {
                icon: '💫',
                title: '眩晕控制',
                desc: (g) => `全场造成 <b>${g.count}</b> 次眩晕，让敌方单位动弹不得，完美创造了集火窗口！`
            },
            sweep_charge: {
                icon: '🌀',
                title: '蓄力横扫',
                desc: (g) => `蓄力横扫释放 <b>${g.count}</b> 次，以蓄势待发的一击横扫整列敌军，AOE火力覆盖全场！`
            },
            blood_dance_kill: {
                icon: '🩸',
                title: '血舞收割',
                desc: (g) => `血舞击杀触发 <b>${g.count}</b> 次，以敌人的鲜血为燃料，越战越勇！`
            },
            hunger_kill: {
                icon: '🍽️',
                title: '饥饿吞噬',
                desc: (g) => `饥饿击杀 <b>${g.count}</b> 次，吞噬敌方单位补充自身，以战养战的恐怖循环！`
            },
            guard_substitute: {
                icon: '🤝',
                title: '守卫替伤',
                desc: (g) => `守卫 <b>${g.count}</b> 次代为承受伤害，用身躯筑起保护后排单位的铜墙铁壁！`
            },
            aifei_aura: {
                icon: '👑',
                title: '爱妃光环',
                desc: (g) => `爱妃光环 <b>${g.count}</b> 次为友方提供物伤/法伤 +1，让输出更上一层楼！`
            },
            flag_bearer: {
                icon: '旗帜',
                title: '旗手庇护',
                desc: (g) => `旗手 <b>${g.count}</b> 次为友军分担伤害，军旗不倒，士气不灭！`
            }
        };

        // 按出现次数排序，取最多的前12个战术
        const sortedTactics = Object.entries(tacticGroups)
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 12);

        const highlights = sortedTactics.map(([key, g]) => {
            const template = TACTIC_COMMENTARY[key];
            if (!template) return null;
            const sn = sideName(g.side);
            return `<div class="tactic-item">
                <div class="tactic-header">${template.icon} <b>${template.title}</b></div>
                <div class="tactic-desc">${sn}方 — ${template.desc(g)}</div>
            </div>`;
        }).filter(h => h !== null);

        return highlights.join('');
    }

    // 提取关键事件用于回放显示（含战术事件高亮）
    function extractKeyEvents(events) {
        const keyCategories = ['game_start', 'game_end', 'unit_death', 'base_damage', 'skill_kill', 'assist'];
        // 战术事件的图标映射
        const TACTIC_ICONS = {
            knight_execute: '⚔️', zhanyue_execute: '🗡️', weaponsmith_buff: '🛠️',
            shaLin_lockdown: '🪞', wrestler_throw: '💪', pull: '🧲',
            cupid_bind: '💘', shield_block: '🛡️',
            absolute_immunity: '✨', drummer_buff: '🥁', alcohol_boost: '🍺',
            critical_hit: '💥', plague_spread: '🦠', revive: '🔄',
            nerd_jam: '🤖', jinwei_disable: '🎴', stun: '💫',
            sweep_charge: '🌀', blood_dance_kill: '🩸', hunger_kill: '🍽️',
            guard_substitute: '🤝', aifei_aura: '👑', flag_bearer: '🚩'
        };

        // 包含关键类别事件 + 所有战术事件
        const keyEvents = events.filter(e => keyCategories.includes(e.category) || e.tactic);
        const limited = keyEvents.slice(-30);

        if (limited.length === 0) {
            return '<p style="color:#999;">无关键事件记录</p>';
        }

        return limited.map(e => {
            const tacticIcon = e.tactic ? TACTIC_ICONS[e.tactic] || '⚡' : '';
            const tacticClass = e.tactic ? ' tactic-event' : '';
            return `<div class="recap-event-item${tacticClass}"><span class="recap-turn">T${e.turnCount}</span> ${tacticIcon} ${escapeHtml(e.msg)}</div>`;
        }).join('');
    }

    // 计算 MVP：根据 matchStats 中追踪的 per-unit 伤害和击杀数据
    // v16.30：unitDamage/unitKills 的 key 为「阵营|卡名」（避免双方同名单位合并），显示名取 data.name；
    //         仍兼容旧快照（key 就是卡名、无 data.name）的数据。
    function calculateMVP(events) {
        const stats = gameState.matchStats || {};
        const unitDamage = stats.unitDamage || {};
        const unitKills = stats.unitKills || {};
        const unitAssists = stats.unitAssists || {};
        const keyName = (key, data) => (data && data.name) || String(key).split('|').slice(1).join('|') || String(key);
        // v16.58：无限龙兵模式的 token 单位「龙兵」不参与 MVP 评选（伤害/击杀统计仍保留）
        const isDragonSoldierEntry = (key, data) => keyName(key, data) === "龙兵";

        // 合并伤害和击杀数据（key 相同才合并，即同一阵营的同一卡名）
        const unitScores = {};  // key -> { name, score, side, damage, kills }

        // 伤害贡献（每点伤害 = 1分）
        for (let [key, data] of Object.entries(unitDamage)) {
            if (isDragonSoldierEntry(key, data)) continue;
            unitScores[key] = {
                name: keyName(key, data),
                score: data.damage,
                side: data.side,
                damage: data.damage,
                kills: 0,
                assists: 0
            };
        }

        // 击杀贡献（每次击杀 = 8分）
        for (let [key, data] of Object.entries(unitKills)) {
            if (isDragonSoldierEntry(key, data)) continue;
            if (!unitScores[key]) {
                unitScores[key] = { name: keyName(key, data), score: 0, side: data.side, damage: 0, kills: 0, assists: 0 };
            }
            unitScores[key].kills = data.count;
            unitScores[key].score += data.count * 8;
            unitScores[key].side = data.side;
        }

        // 助攻贡献（v16.90：每个助攻 = 3 分；一个单位单次击杀最多计 1 个助攻，由结算层去重）
        for (let [key, data] of Object.entries(unitAssists)) {
            if (isDragonSoldierEntry(key, data)) continue;
            if (!unitScores[key]) {
                unitScores[key] = { name: keyName(key, data), score: 0, side: data.side, damage: 0, kills: 0, assists: 0 };
            }
            unitScores[key].assists = data.count || 0;
            unitScores[key].score += (data.count || 0) * 3;
            unitScores[key].side = data.side;
        }

        // 找出 MVP（再次按显示名兜底排除龙兵，防止旧快照/异常 key 混入）
        let mvpData = null;
        for (let [key, data] of Object.entries(unitScores)) {
            if (data.name === "龙兵") continue;
            if (!mvpData || data.score > mvpData.score) {
                mvpData = data;
            }
        }

        if (!mvpData || mvpData.score === 0) return null;
        const sideName = mvpData.side === 0 ? '蓝方' : '红方';
        let detail = [];
        if (mvpData.damage > 0) detail.push(`造成伤害${mvpData.damage}`);
        if (mvpData.kills > 0) detail.push(`击杀${mvpData.kills}名敌军`);
        if (mvpData.assists > 0) detail.push(`助攻${mvpData.assists}次`);
        return `<b>${escapeHtml(mvpData.name)}</b>（${sideName}）— ${detail.join('、')}，累计贡献值 ${mvpData.score}，本局最有价值单位`;
    }
