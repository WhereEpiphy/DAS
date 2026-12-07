// ========== 开发者验证（后端数据库 · 防注入 · 哈希传输 · 权限管理） ==========
// 账号数据迁移到后端数据库（/api/dev_*.php，相对路径——HTTPS 域名部署自动指向当前域名），本地不再存储账号列表，
// 换设备/清缓存不丢失；仍保留的安全措施：
//   1) 所有用户输入先做白名单校验（字符集 + 长度），非法字符直接拒绝；
//   2) 密码绝不明文传输/存储：登录与操作者验证均传「固定盐迭代哈希」（devHashPassword + das-master-v1）；
//   3) 界面上展示用户名一律用 textContent，杜绝 HTML 注入；
//   4) 会话仍存 localStorage（DEV_SESSION_KEY，仅用户信息，不含账号列表）。
// 最高权限管理员：WhereIt（不可删除、不可改名、不可被覆盖；增删开发者仅 WhereIt 可操作，后端校验）
// 防爆破：连续 5 次登录失败本地锁定 60 秒。

    const DEV_API_BASE = '/api';  // 相对路径：HTTPS 域名部署下自动指向当前域名 /api（修复混合内容拦截）
    const DEV_SESSION_KEY = 'das_dev_session';
    const DEV_LOCK_KEY = 'das_dev_lock';
    const DEV_MASTER_NAME = 'WhereIt';
    const DEV_MASTER_SALT = 'das-master-v1';
    const DEV_HASH_ROUNDS = 1000;
    const DEV_MAX_FAILS = 5;
    const DEV_LOCK_MS = 60000;

    let devAuthOverlay = null;
    let _devAuthKeyHandler = null;  // 当前面板 keydown 监听器（防重复打开时泄漏）
    let devSession = null;
    // 开发者/管理员身份（与玩家 window.currentUser 分离，互不覆盖）
    if (typeof window !== 'undefined') window.currentDev = null;

    // ── 哈希（FNV-1a 32 位 + 盐 + 迭代，防明文泄露） ──
    function devHashStr(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = (h * 0x01000193) >>> 0;
        }
        return h.toString(16).padStart(8, '0');
    }
    function devHashPassword(password, salt) {
        let v = salt + '::' + password;
        for (let i = 0; i < DEV_HASH_ROUNDS; i++) v = devHashStr(v + '|' + i);
        return v;
    }
    // ── 输入校验（防注入核心：白名单字符集 + 长度限制） ──
    // 用户名：2-20 字符，仅中英文 / 数字 / 下划线 / 连字符（拒绝引号、分号、尖括号、空格等注入字符）
    function devValidUsername(raw) {
        if (typeof raw !== 'string') return null;
        const name = raw.trim();
        if (name.length < 2 || name.length > 20) return null;
        if (!/^[\u4e00-\u9fa5A-Za-z0-9_-]+$/.test(name)) return null;
        return name;
    }
    // 密码：4-32 字符，拒绝全部控制字符
    function devValidPassword(raw) {
        if (typeof raw !== 'string') return null;
        if (raw.length < 4 || raw.length > 32) return null;
        for (let i = 0; i < raw.length; i++) {
            const c = raw.charCodeAt(i);
            if (c < 32 || c === 127) return null;
        }
        return raw;
    }
    // 规范化存储键：大小写不敏感，防重名/防大小写混淆
    function devNormKey(name) { return String(name).toLowerCase(); }

    // ── 后端 API 封装（超时 10s；网络失败返回 null） ──
    async function devFetchApi(path, body) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const opts = {
                signal: controller.signal,
                method: body ? 'POST' : 'GET',
                cache: 'no-store',
                headers: {}
            };
            if (body) {
                opts.headers['Content-Type'] = 'application/json';
                opts.body = JSON.stringify(body);
            }
            let finalPath = path;
            if (!body) {
                finalPath += (path.includes('?') ? '&' : '?') + '_t=' + Date.now();
                // 后端 dev_list 等 GET 管理接口需管理员会话；GET 无法带 body，故追加到 query（与 adminApiFetch 一致）
                const _tok = devSessionToken();
                if (_tok) finalPath += '&session_token=' + encodeURIComponent(_tok);
            }
            let response;
            try {
                response = await fetch(DEV_API_BASE + finalPath, opts);
            } finally {
                clearTimeout(timer);  // 无论成功/失败/超时都清除计时器，避免竞态泄漏
            }
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return await response.json();
        } catch (e) {
            console.error('dev-api error:', path, e);
            return null;
        }
    }
    // 登录/添加/操作者验证统一用固定盐哈希（与 WhereIt 主哈希同算法同盐）
    function devHashForApi(password) { return devHashPassword(password, DEV_MASTER_SALT); }
    // L-6：每个开发者账号使用独立随机盐，避免所有账号共用主号固定盐（das-master-v1）
    function devNewSalt() {
        const bytes = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
            crypto.getRandomValues(bytes);
        } else {
            for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        let s = '';
        for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
        return 'dev-' + s;
    }

    // ── 会话 ──
    function devLoadSession() {
        try {
            const raw = localStorage.getItem(DEV_SESSION_KEY);
            if (raw) {
                const s = JSON.parse(raw);
                if (s && typeof s === 'object' && typeof s.user === 'string' && s.user) devSession = s;
            }
        } catch (e) { devSession = null; }
        // 启动恢复会话后同步 window.currentDev（开发者身份，与玩家 window.currentUser 分离、互不覆盖）
        if (devSession) {
            try { window.currentDev = { username: devSession.user, admin: !!devSession.admin }; } catch (e) {}
        }
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        if (typeof updateTestModeButtonVisibility === 'function') updateTestModeButtonVisibility();
        if (typeof updatePlayerAuthHUD === 'function') updatePlayerAuthHUD();
    }
    function devSaveSession() {
        try {
            if (devSession) localStorage.setItem(DEV_SESSION_KEY, JSON.stringify(devSession));
            else localStorage.removeItem(DEV_SESSION_KEY);
        } catch (e) { /* 忽略 */ }
    }
    function devSessionToken() { return (devSession && devSession.sessionToken) ? devSession.sessionToken : ''; }  // 管理员会话 token（请求管理接口时携带）
    function devIsVerified() { return !!(devSession && devSession.user); }
    function devCurrentUser() { return devSession ? { name: devSession.user, admin: !!devSession.admin } : null; }

    // ── 登录（含防爆破锁定） ──
    function devReadLock() {
        try {
            const raw = localStorage.getItem(DEV_LOCK_KEY);
            if (raw) {
                const l = JSON.parse(raw);
                if (l && typeof l === 'object') return l;
            }
        } catch (e) { /* 忽略 */ }
        return null;
    }
    async function devLogin(username, password) {
        const now = Date.now();
        const lock = devReadLock();
        if (lock && lock.until && lock.until > now) {
            return { ok: false, reason: 'locked', sec: Math.ceil((lock.until - now) / 1000) };
        }
        const name = devValidUsername(username);
        const pass = devValidPassword(password);
        if (!name || !pass) return { ok: false, reason: 'invalid' };
        // L-6：先取该账号的随机盐（新账号为独立随机盐；旧账号回退固定盐 das-master-v1），再算哈希，密码绝不明文传输
        const saltRes = await devFetchApi('/dev_login.php', { user: name, get_salt: 1 });
        let acctSalt = DEV_MASTER_SALT;
        if (saltRes !== null && saltRes.ok && typeof saltRes.salt === 'string' && saltRes.salt) acctSalt = saltRes.salt;
        const res = await devFetchApi('/dev_login.php', { user: name, pass: devHashPassword(pass, acctSalt) });
        if (res === null) return { ok: false, reason: 'network' };  // 网络失败不计入锁定
        if (!res.ok) {
            let count = (lock && lock.count) ? lock.count + 1 : 1;
            let until = 0;
            if (count >= DEV_MAX_FAILS) { until = now + DEV_LOCK_MS; count = 0; }
            try { localStorage.setItem(DEV_LOCK_KEY, JSON.stringify({ count, until })); } catch (e) { /* 忽略 */ }
            return { ok: false, reason: res.reason || 'bad' };
        }
        try { localStorage.removeItem(DEV_LOCK_KEY); } catch (e) { /* 忽略 */ }
        devSession = { user: res.user || name, admin: !!res.admin, loginAt: now, sessionToken: res.session_token || '' };  // 管理员会话 token（24h 有效，替代纯 IP 白名单）
        devSaveSession();
        // 同步 window.currentDev（开发者身份，与玩家 window.currentUser 分离、互不覆盖）
        try { window.currentDev = { username: res.user || name, admin: !!res.admin }; } catch (e2) {}
        // 同步管理面板按钮显隐（WhereIt 管理员登录后按钮立即出现）
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        // 开发者验证通过后显示「测试模式」入口
        if (typeof updateTestModeButtonVisibility === 'function') updateTestModeButtonVisibility();
        if (typeof updatePlayerAuthHUD === 'function') updatePlayerAuthHUD();
        return { ok: true, admin: !!res.admin, user: res.user || name };
    }
    function devLogout() {
        devSession = null;
        devSaveSession();
        // 清空 window.currentDev（管理面板按钮随之消失）；玩家 window.currentUser 保留不受影响
        try { window.currentDev = null; } catch (e) {}
        // 同步管理面板按钮显隐（退出后按钮立即隐藏）
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        // 退出开发者身份后隐藏「测试模式」入口
        if (typeof updateTestModeButtonVisibility === 'function') updateTestModeButtonVisibility();
        if (typeof updatePlayerAuthHUD === 'function') updatePlayerAuthHUD();
    }

    // ── 开发者管理（后端；仅 WhereIt 管理员可增删，后端校验 operator + op_pass） ──
    async function devAddUser(username, password) {
        if (!devIsVerified() || !devSession.admin || devSession.user !== DEV_MASTER_NAME) return { ok: false, reason: 'forbidden' };
        const name = devValidUsername(username);
        const pass = devValidPassword(password);
        if (!name || !pass) return { ok: false, reason: 'invalid' };
        const acctSalt = devNewSalt();  // L-6：每个开发者账号独立随机盐
        const res = await devFetchApi('/dev_add.php', {
            session_token: devSession.sessionToken || '',   // 以已验证的管理员会话认证操作者（M-16，不再下发硬编码哈希）
            operator: DEV_MASTER_NAME,
            new_user: name,
            new_salt: acctSalt,
            new_hash: devHashPassword(pass, acctSalt)       // 新账号密码哈希：用该账号自己的随机盐计算（M-17/L-6）
        });
        if (res === null) return { ok: false, reason: 'network' };
        if (!res.ok) return { ok: false, reason: res.reason || 'bad' };
        return { ok: true, user: name };
    }
    async function devRemoveUser(username) {
        if (!devIsVerified() || !devSession.admin || devSession.user !== DEV_MASTER_NAME) return { ok: false, reason: 'forbidden' };
        const name = devValidUsername(username);
        if (!name) return { ok: false, reason: 'invalid' };
        if (devNormKey(name) === devNormKey(DEV_MASTER_NAME)) return { ok: false, reason: 'master' };
        if (devNormKey(name) === devNormKey(devSession.user)) return { ok: false, reason: 'self' };
        const res = await devFetchApi('/dev_remove.php', {
            session_token: devSession.sessionToken || '',   // 以已验证的管理员会话认证操作者（M-16）
            operator: DEV_MASTER_NAME,
            target: name
        });
        if (res === null) return { ok: false, reason: 'network' };
        if (!res.ok) return { ok: false, reason: res.reason || 'missing' };
        return { ok: true, user: name };
    }
    async function devListUsers() {
        const res = await devFetchApi('/dev_list.php?t=' + Date.now());
        if (!Array.isArray(res)) return [];
        return res.map(u => ({ name: (u && u.name) || '', admin: !!(u && u.admin) }))
            .sort((a, b) => (a.admin === b.admin ? a.name.localeCompare(b.name, 'zh') : (a.admin ? -1 : 1)));
    }
    function devRemoveReasonText(reason) {
        if (reason === 'network') return trText('网络错误，请检查连接后重试', 'Network error, please check your connection and retry');
        if (reason === 'master') return trText('不能删除最高权限管理员', 'Cannot remove the administrator');
        if (reason === 'self') return trText('不能删除当前登录账号', 'Cannot remove the account you are logged in with');
        if (reason === 'missing') return trText('该用户不存在', 'User not found');
        if (reason === 'forbidden') return trText('无权限', 'Forbidden');
        if (reason === 'invalid') return trText('输入不符合要求', 'Invalid input');
        return trText('操作失败', 'Operation failed');
    }

    // ── 验证面板 UI（全部 createElement + textContent，用户输入绝不进入 innerHTML） ──
    function openDevAuthPanel() {
        if (devAuthOverlay) {
            if (_devAuthKeyHandler) { window.removeEventListener('keydown', _devAuthKeyHandler); _devAuthKeyHandler = null; }
            devAuthOverlay.remove(); devAuthOverlay = null;
        }
        const overlay = document.createElement('div');
        overlay.className = 'mode-select-overlay dev-auth-overlay';
        const panel = document.createElement('div');
        panel.className = 'mode-select-panel dev-auth-panel';

        const h2 = document.createElement('h2');
        h2.textContent = trText('🔐 开发者验证', '🔐 Developer Verification');
        panel.appendChild(h2);
        const sub = document.createElement('p');
        sub.textContent = trText('验证开发者身份后即可使用测试模式；最高权限管理员可管理开发者账号。', 'Verify developer identity to enable Test Mode. The administrator can manage developer accounts.');
        panel.appendChild(sub);

        const body = document.createElement('div');
        body.className = 'dev-auth-body';
        panel.appendChild(body);

        function closePanel() {
            if (devAuthOverlay) { devAuthOverlay.remove(); devAuthOverlay = null; }
            if (typeof releaseModalLockIfNoOverlay === 'function') releaseModalLockIfNoOverlay();
            if (_devAuthKeyHandler) { window.removeEventListener('keydown', _devAuthKeyHandler); _devAuthKeyHandler = null; }
        }
        function onPanelKey(e) { if (e.key === 'Escape') closePanel(); }

        function mkInput(placeholder, type) {
            const input = document.createElement('input');
            input.type = type || 'text';
            input.placeholder = placeholder;
            input.autocomplete = type === 'password' ? 'new-password' : 'off';
            input.maxLength = 32;
            return input;
        }
        function mkMsg() {
            const msg = document.createElement('div');
            msg.className = 'dev-auth-msg';
            return msg;
        }
        function setMsg(msg, text, ok) {
            msg.textContent = text;
            msg.className = 'dev-auth-msg' + (ok ? ' ok' : '');
        }

        // 未登录视图：登录表单
        function renderLogin() {
            body.innerHTML = '';
            const form = document.createElement('div');
            form.className = 'dev-auth-form';

            const uRow = document.createElement('div');
            uRow.className = 'dev-auth-row';
            const uLabel = document.createElement('label');
            uLabel.textContent = trText('用户名', 'Username');
            const uInput = mkInput(trText('请输入用户名', 'Enter username'), 'text');
            uRow.appendChild(uLabel); uRow.appendChild(uInput);

            const pRow = document.createElement('div');
            pRow.className = 'dev-auth-row';
            const pLabel = document.createElement('label');
            pLabel.textContent = trText('密码', 'Password');
            const pInput = mkInput(trText('请输入密码', 'Enter password'), 'password');
            pRow.appendChild(pLabel); pRow.appendChild(pInput);

            const msg = mkMsg();
            const loginBtn = document.createElement('button');
            loginBtn.type = 'button';
            loginBtn.className = 'mode-btn dev-auth-btn';
            loginBtn.textContent = trText('🔓 登 录', '🔓 Log In');
            async function doLogin() {
                const res = await devLogin(uInput.value, pInput.value);
                if (res.ok) {
                    setMsg(msg, trText('✅ 登录成功，欢迎 ' + res.user + (res.admin ? '（最高权限管理员）' : '（开发者）'), '✅ Logged in. Welcome ' + res.user + (res.admin ? ' (Administrator)' : ' (Developer)')), true);
                    uInput.value = ''; pInput.value = '';
                    renderPanel();
                } else if (res.reason === 'locked') {
                    setMsg(msg, trText('⏳ 失败次数过多，请 ' + res.sec + ' 秒后再试', '⏳ Too many failed attempts. Try again in ' + res.sec + 's'));
                } else if (res.reason === 'invalid') {
                    setMsg(msg, trText('用户名需 2-20 个字符（中英文/数字/下划线/连字符），密码需 4-32 个字符', 'Username: 2-20 chars (letters/digits/_/-). Password: 4-32 chars'));
                } else {
                    setMsg(msg, trText('❌ 用户名或密码错误', '❌ Invalid username or password'));
                }
            }
            loginBtn.onclick = doLogin;
            pInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

            form.appendChild(uRow); form.appendChild(pRow); form.appendChild(msg); form.appendChild(loginBtn);
            body.appendChild(form);
        }

        // 已登录视图：身份信息 + 退出；管理员附加管理区
        function renderPanel() {
            body.innerHTML = '';
            const cur = devCurrentUser();
            if (!cur) { renderLogin(); return; }

            const info = document.createElement('div');
            info.className = 'dev-auth-info';
            const infoText = document.createElement('div');
            infoText.textContent = trText('当前用户：', 'Current user: ') + cur.name;
            const infoBadge = document.createElement('span');
            infoBadge.className = 'dev-badge' + (cur.admin ? ' admin' : '');
            infoBadge.textContent = cur.admin ? trText('最高权限管理员', 'Administrator') : trText('开发者', 'Developer');
            info.appendChild(infoText); info.appendChild(infoBadge);
            body.appendChild(info);

            const logoutBtn = document.createElement('button');
            logoutBtn.type = 'button';
            logoutBtn.className = 'dev-auth-btn dev-logout-btn';
            logoutBtn.textContent = trText('🚪 退出登录', '🚪 Log Out');
            logoutBtn.onclick = () => { devLogout(); renderPanel(); };
            body.appendChild(logoutBtn);

            if (cur.admin) {
                // 管理区：添加开发者
                const addTitle = document.createElement('div');
                addTitle.className = 'dev-section-title';
                addTitle.textContent = trText('➕ 添加开发者', '➕ Add Developer');
                body.appendChild(addTitle);

                const addForm = document.createElement('div');
                addForm.className = 'dev-auth-form';
                const aRow1 = document.createElement('div');
                aRow1.className = 'dev-auth-row';
                const aLabel1 = document.createElement('label');
                aLabel1.textContent = trText('新用户名', 'New Username');
                const aInput = mkInput(trText('2-20 字符', '2-20 chars'), 'text');
                aRow1.appendChild(aLabel1); aRow1.appendChild(aInput);
                const aRow2 = document.createElement('div');
                aRow2.className = 'dev-auth-row';
                const aLabel2 = document.createElement('label');
                aLabel2.textContent = trText('新密码', 'New Password');
                const aPass = mkInput(trText('4-32 字符', '4-32 chars'), 'password');
                aRow2.appendChild(aLabel2); aRow2.appendChild(aPass);
                const aRow3 = document.createElement('div');
                aRow3.className = 'dev-auth-row';
                const aLabel3 = document.createElement('label');
                aLabel3.textContent = trText('确认密码', 'Confirm');
                const aConfirm = mkInput(trText('再次输入密码', 'Re-enter password'), 'password');
                aRow3.appendChild(aLabel3); aRow3.appendChild(aConfirm);

                const aMsg = mkMsg();
                const addBtn = document.createElement('button');
                addBtn.type = 'button';
                addBtn.className = 'mode-btn dev-auth-btn';
                addBtn.textContent = trText('➕ 添加', '➕ Add');
                async function doAdd() {
                    if (aPass.value !== aConfirm.value) { setMsg(aMsg, trText('❌ 两次输入的密码不一致', '❌ Passwords do not match')); return; }
                    const res = await devAddUser(aInput.value, aPass.value);
                    if (res.ok) {
                        setMsg(aMsg, trText('✅ 开发者 ' + res.user + ' 已添加', '✅ Developer ' + res.user + ' added'), true);
                        aInput.value = ''; aPass.value = ''; aConfirm.value = '';
                        await renderList();
                    } else if (res.reason === 'exists') {
                        setMsg(aMsg, trText('❌ 该用户名已存在', '❌ Username already exists'));
                    } else if (res.reason === 'invalid') {
                        setMsg(aMsg, trText('用户名需 2-20 个字符（中英文/数字/下划线/连字符），密码需 4-32 个字符', 'Username: 2-20 chars. Password: 4-32 chars'));
                    } else {
                        setMsg(aMsg, trText('❌ ' + devRemoveReasonText(res.reason), '❌ ' + devRemoveReasonText(res.reason)));
                    }
                }
                addBtn.onclick = doAdd;
                aConfirm.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
                addForm.appendChild(aRow1); addForm.appendChild(aRow2); addForm.appendChild(aRow3); addForm.appendChild(aMsg); addForm.appendChild(addBtn);
                body.appendChild(addForm);

                // 管理区：开发者列表（删除）
                const listTitle = document.createElement('div');
                listTitle.className = 'dev-section-title';
                listTitle.textContent = trText('📋 开发者列表', '📋 Developer List');
                body.appendChild(listTitle);
                const listWrap = document.createElement('div');
                listWrap.className = 'dev-user-list';
                body.appendChild(listWrap);
                async function renderList() {
                    listWrap.innerHTML = '';
                    const items = await devListUsers();
                    items.forEach((u) => {
                        const row = document.createElement('div');
                        row.className = 'dev-user-item';
                        const nm = document.createElement('span');
                        nm.className = 'dev-user-name';
                        nm.textContent = u.name;
                        const tag = document.createElement('span');
                        tag.className = 'dev-badge' + (u.admin ? ' admin' : '');
                        tag.textContent = u.admin ? trText('管理员', 'Admin') : trText('开发者', 'Developer');
                        row.appendChild(nm); row.appendChild(tag);
                        if (!u.admin) {
                            const rmBtn = document.createElement('button');
                            rmBtn.type = 'button';
                            rmBtn.className = 'dev-remove-btn';
                            rmBtn.textContent = trText('删除', 'Remove');
                            rmBtn.onclick = async () => {
                                const res = await devRemoveUser(u.name);
                                if (res.ok) await renderList();
                                else setMsg(aMsg, trText('❌ ' + devRemoveReasonText(res.reason), '❌ ' + devRemoveReasonText(res.reason)));
                            };
                            row.appendChild(rmBtn);
                        }
                        listWrap.appendChild(row);
                    });
                }
                renderList();
            }
        }

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'prepick-cancel';
        closeBtn.textContent = trText('关闭', 'Close');
        closeBtn.onclick = closePanel;
        panel.appendChild(closeBtn);

        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        devAuthOverlay = overlay;
        _devAuthKeyHandler = onPanelKey;
        window.addEventListener('keydown', _devAuthKeyHandler);
        renderPanel();
    }

    // 启动时恢复会话
    devLoadSession();
