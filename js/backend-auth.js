// ========== 后端验证（admin API + 玩家认证）==========
// 本地正式版可移除本文件（不依赖后端）
    const ADMIN_API_BASE = '/api';  // 相对路径：HTTPS 域名部署下自动指向当前域名 /api（修复混合内容拦截）
    // 玩家登录态统一存放在 window.currentUser（UI、排行榜等各文件共享读取）：
    // 不要再声明裸 currentUser 变量——它所在的脚本若晚于 ui.js 加载，初始化时 updatePlayerAuthHUD() 会抛 currentUser is not defined

    // ── 管理 API 封装（GET 带时间戳防缓存；POST 携带 operator + op_pass） ──
    let _adminAuthWarned = false;   // 401/403 只提醒一次，避免控制台被刷屏
    async function adminApiFetch(path, body) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const opts = { signal: controller.signal, cache: 'no-store', method: body ? 'POST' : 'GET', headers: {} };
            let finalPath = path;
            const adminSessionToken = (typeof devSessionToken === 'function') ? devSessionToken() : '';
            if (body) {
                opts.headers['Content-Type'] = 'application/json';
                if (adminSessionToken) body = Object.assign({}, body, { session_token: adminSessionToken });
                opts.body = JSON.stringify(body);
            } else {
                finalPath += (path.includes('?') ? '&' : '?') + '_t=' + Date.now();
                if (adminSessionToken) finalPath += '&session_token=' + encodeURIComponent(adminSessionToken);
            }
            const response = await fetch(ADMIN_API_BASE + finalPath, opts);
            clearTimeout(timer);
            if (!response.ok) {
                const err = new Error('HTTP ' + response.status);
                err.status = response.status;
                throw err;
            }
            _adminAuthWarned = false;  // 恢复正常：之后若再失权，允许再提醒一次
            return await response.json();
        } catch (e) {
            // 401/403 = 未验证 / 管理员会话过期，属于预期情况：
            // 不走 console.error（避免红色堆栈像崩溃），只提示一次，并给管理面板一个可读的标记
            if (e && (e.status === 401 || e.status === 403)) {
                window.__adminAuthFailed = true;
                if (!_adminAuthWarned) {
                    _adminAuthWarned = true;
                    console.warn('admin-api: 管理员未验证或会话已过期（HTTP ' + e.status + '），请重新验证后再试');
                }
                return null;
            }
            console.error('admin-api error:', path, e);
            return null;
        }
    }
    function adminOpBody(extra) {
        const b = {
            operator: (typeof DEV_MASTER_NAME !== 'undefined' ? DEV_MASTER_NAME : '')
            // 操作者认证已改为管理员会话（session_token，见 adminApiFetch），不再下发硬编码哈希（M-16）
        };
        if (extra) Object.assign(b, extra);
        return b;
    }

    // ── 管理面板弹窗 ──
    function getPlayerToken() {
        try { return localStorage.getItem('game_token') || ''; } catch (e) { return ''; }
    }
    function setPlayerToken(t) {
        try { localStorage.setItem('game_token', t || ''); } catch (e) {}
    }
    function clearPlayerToken() {
        try { localStorage.removeItem('game_token'); } catch (e) {}
    }
    function playerCurrentUser() {
        return (typeof window !== 'undefined' && window.currentUser) ? window.currentUser : null;
    }
    function setCurrentUser(u) {
        if (typeof window !== 'undefined') window.currentUser = u || null;
    }

    // ── 用户不存在（被管理员删除）处理：清登录态 + 提示 + 刷新回到登录页 ──
    function handleUserNotExists() {
        clearPlayerToken();
        setCurrentUser(null);
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        updatePlayerAuthHUD();
        showToast(trText('用户已被删除，请重新登录', 'User has been deleted, please login again'));
        setTimeout(() => {
            if (typeof window !== 'undefined' && window.location) window.location.reload();
        }, 800);
    }
    function isUserNotExists(data) {
        return !!(data && data.code === 'USER_NOT_EXISTS');
    }

    // ── 玩家 API 封装（POST，10s 超时，缓存禁用） ──
    async function playerApiFetch(path, body) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const opts = {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body || {}),
                cache: 'no-store',
                signal: controller.signal
            };
            const response = await fetch(PLAYER_API_BASE + path, opts);
            clearTimeout(timer);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            // 用户已被管理员删除：清除登录态并提示重新登录
            if (isUserNotExists(data)) {
                handleUserNotExists();
                return { code: 'USER_NOT_EXISTS' };
            }
            return data;
        } catch (e) {
            console.error('player-api error:', path, e);
            return null;
        }
    }

    // ── 登录 / 注册 / 验证 ──
    async function playerLogin(username, password) {
        const res = await playerApiFetch('/login.php', { username: username, password: password });
        if (res === null) return { ok: false, reason: 'network' };
        if (!res || !res.ok) return { ok: false, reason: res && res.msg ? res.msg : 'invalid' };
        const token = res.token || '';
        if (token) setPlayerToken(token);
        setCurrentUser(res.user || null);
        // 登录成功后立即刷新 HUD（确保「设置」按钮等用户信息立刻渲染，无需软刷新）
        updatePlayerAuthHUD();
        return { ok: true, user: res.user || null };
    }
    async function playerRegister(username, password, nickname, captcha) {
        const res = await playerApiFetch('/register.php', { username: username, password: password, nickname: nickname, captcha: captcha || '' });
        if (res === null) return { ok: false, reason: 'network' };
        if (!res || !res.ok) return { ok: false, reason: res && res.msg ? res.msg : 'failed' };
        return { ok: true, user_id: res.user_id };
    }
    async function playerVerifyToken(token) {
        if (!token) return { ok: false };
        const res = await playerApiFetch('/verify_token.php', { token: token });
        if (res === null) return { ok: false, reason: 'network' };
        if (!res || !res.ok) return { ok: false, reason: res && res.msg ? res.msg : 'invalid' };
        // v18.60：启动恢复与手动登录可能并发——只有 token 仍是当前存储值时才写入身份，
        // 避免旧 token 的慢响应覆盖刚登录的新账号（或已退出状态）。
        if (getPlayerToken() === token) {
            setCurrentUser(res.user || null);
            // 验证成功同样立即刷新 HUD（启动恢复登录态时「设置」按钮等即时渲染）
            updatePlayerAuthHUD();
        }
        return { ok: true, user: res.user || null };
    }
    function playerLogout() {
        clearPlayerToken();
        setCurrentUser(null);
        // 同步管理面板按钮显隐（退出后按钮立即隐藏）
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        updatePlayerAuthHUD();
        showToast(trText('🚪 已退出登录', '🚪 Logged out'));
        // 强制刷新页面，重置所有游戏状态——退出后不能继续操作旧对局
        setTimeout(() => {
            if (typeof window !== 'undefined' && window.location) window.location.reload();
        }, 400);
    }

    // ── HUD 右上角账号徽标（昵称 + 退出 / 登录入口） ──
    function updatePlayerAuthHUD() {
        // 本地取 window.currentUser：即使脚本加载顺序异常（声明所在脚本尚未执行）也不会抛 ReferenceError
        const currentUser = (typeof window !== 'undefined') ? (window.currentUser || null) : null;
        // 同步「⚙️ 管理面板」按钮显隐（统一走 updateAdminButtonVisibility）
        if (typeof updateAdminButtonVisibility === 'function') updateAdminButtonVisibility();
        let badge = document.getElementById('playerAuthBadge');
        const container = document.querySelector('.hand-title > div');
        if (!container && !badge) return;
        // 身份显示优先级：玩家身份（currentUser）> 开发者身份（currentDev，管理员标注）> 登录入口
        const dev = (typeof window !== 'undefined') ? window.currentDev : null;
        const showDevOnly = !currentUser && dev;
        if (currentUser || showDevOnly) {
            // 若当前 badge 是「登录」按钮（游客态残留），移除后重建为身份徽标
            const isLoginBtn = badge && ((badge.classList && badge.classList.contains && badge.classList.contains('player-auth-login-btn')) || (typeof badge.className === 'string' && badge.className.indexOf('player-auth-login-btn') >= 0));
            if (isLoginBtn) {
                badge.remove();
                badge = null;
            }
            const devName = (dev && (dev.nickname || dev.username || dev.user)) || '管理员';
            const displayName = currentUser ? currentUser.nickname : (devName + '（管理员）');
            const displayUser = currentUser ? currentUser.username : (dev ? (dev.username || dev.user || '') : '');
            const isDevOnly = !!showDevOnly;
            // v19.5：设置面板含本机体验/成就，玩家与开发者-only 都需要「设置」入口。
            // 若 badge 已存在但缺设置按钮（旧结构），移除重建。
            if (badge) {
                const hasSettingsBtn = badge.querySelector && badge.querySelector('.player-auth-settings');
                const shouldHaveSettings = true;
                if (shouldHaveSettings !== !!hasSettingsBtn) {
                    badge.remove();
                    badge = null;
                }
            }
            if (!badge) {
                const b = document.createElement('span');
                b.id = 'playerAuthBadge';
                b.className = 'player-auth-badge';
                const nickSpan = document.createElement('span');
                nickSpan.className = 'player-auth-nick';
                nickSpan.textContent = trText('👤 ' + displayName, '👤 ' + displayName);
                b.appendChild(nickSpan);
                b.title = displayUser;
                // v19.5：设置按钮对玩家与开发者-only 都显示（面板含本机体验/成就，未登录也可用）
                {
                    const settingsBtn = document.createElement('button');
                    settingsBtn.type = 'button';
                    settingsBtn.className = 'player-auth-logout player-auth-settings';
                    settingsBtn.textContent = trText('⚙️ 设置', '⚙️ Settings');
                    settingsBtn.onclick = () => { if (typeof openUserSettings === 'function') openUserSettings(); };
                    b.appendChild(settingsBtn);
                }
                const logout = document.createElement('button');
                logout.type = 'button';
                logout.className = 'player-auth-logout';
                logout.textContent = trText('🚪 退出', '🚪 Logout');
                logout.onclick = () => {
                    const doLogout = () => {
                        if (isDevOnly) { if (typeof devLogout === 'function') devLogout(); }
                        else { playerLogout(); }
                    };
                    if (typeof showConfirmLocal === 'function') {
                        showConfirmLocal(trText('确定退出登录？', 'Logout now?'), true).then((ok) => { if (ok) doLogout(); });
                    } else { doLogout(); }
                };
                b.appendChild(logout);
                if (container) container.insertBefore(b, container.firstChild);
            } else {
                const nickEl = badge.querySelector('.player-auth-nick');
                if (nickEl) nickEl.textContent = trText('👤 ' + displayName, '👤 ' + displayName);
                badge.title = displayUser;
            }
        } else {
            // v19.5：未登录徽标 = ⚙️ 设置（本机体验/成就，无需登录）+ 🔐 登录入口。
            // 旧徽标（昵称+退出 / 旧单登录按钮）先移除再重建。
            if (badge) badge.remove();
            if (container && !document.getElementById('playerAuthBadge')) {
                const b = document.createElement('span');
                b.id = 'playerAuthBadge';
                b.className = 'player-auth-badge player-auth-login-btn';
                const settingsBtn = document.createElement('button');
                settingsBtn.type = 'button';
                settingsBtn.className = 'player-auth-logout player-auth-settings';
                settingsBtn.textContent = trText('⚙️ 设置', '⚙️ Settings');
                settingsBtn.onclick = () => { if (typeof openUserSettings === 'function') openUserSettings(); };
                b.appendChild(settingsBtn);
                const loginBtn = document.createElement('button');
                loginBtn.type = 'button';
                loginBtn.className = 'player-auth-logout player-auth-login';
                loginBtn.textContent = trText('🔐 登录', '🔐 Login');
                loginBtn.onclick = () => { if (typeof openPlayerAuthModal === 'function') openPlayerAuthModal(); };
                b.appendChild(loginBtn);
                container.insertBefore(b, container.firstChild);
            }
        }
    }

    // ── 登录/注册弹窗（登录/注册 Tab 切换，风格与排行榜弹窗统一） ──
    // onSuccess: 登录成功后回调（如继续提交战绩）
    function openPlayerAuthModal(onSuccess) {
        if (document.querySelector('.auth-overlay')) return;
        const overlay = document.createElement('div');
        overlay.className = 'rank-overlay auth-overlay';
        const panel = document.createElement('div');
        panel.className = 'rank-modal auth-modal';

        const h2 = document.createElement('h2');
        h2.textContent = trText('👤 玩家账号', '👤 Player Account');
        panel.appendChild(h2);

        // Tab 切换
        const tabs = document.createElement('div');
        tabs.className = 'auth-tabs';
        const tabLogin = document.createElement('button');
        tabLogin.type = 'button';
        tabLogin.className = 'auth-tab active';
        tabLogin.textContent = trText('登录', 'Login');
        const tabRegister = document.createElement('button');
        tabRegister.type = 'button';
        tabRegister.className = 'auth-tab';
        tabRegister.textContent = trText('注册', 'Register');
        tabs.appendChild(tabLogin); tabs.appendChild(tabRegister);
        panel.appendChild(tabs);

        // 表单
        const form = document.createElement('div');
        form.className = 'auth-form';

        // 登录 Tab 内容
        const loginForm = document.createElement('div');
        loginForm.className = 'auth-pane';
        const luRow = makeAuthRow(trText('用户名', 'Username'), trText('输入用户名（字母/数字/下划线）', 'Enter username (letters/digits/underscore)'));
        const luInput = luRow.input;
        const lpRow = makeAuthRow(trText('密码', 'Password'), trText('输入密码（4-32 位）', 'Enter password (4-32 chars)'));
        const lpInput = lpRow.input;
        lpInput.type = 'password';
        const lMsg = document.createElement('div');
        lMsg.className = 'rank-form-msg';
        const lBtn = document.createElement('button');
        lBtn.type = 'button';
        lBtn.className = 'custom-modal-btn confirm auth-submit-btn';
        lBtn.textContent = trText('🔑 登录', '🔑 Login');
        const lSwitch = document.createElement('button');
        lSwitch.type = 'button';
        lSwitch.className = 'auth-switch';
        lSwitch.textContent = trText('没有账号？去注册', 'No account? Register');
        loginForm.appendChild(luRow.row); loginForm.appendChild(lpRow.row); loginForm.appendChild(lMsg);
        loginForm.appendChild(lBtn); loginForm.appendChild(lSwitch);

        // 注册 Tab 内容
        const regForm = document.createElement('div');
        regForm.className = 'auth-pane';
        regForm.style.display = 'none';
        const ruRow = makeAuthRow(trText('用户名', 'Username'), trText('输入用户名（字母/数字/下划线）', 'Enter username (letters/digits/underscore)'));
        const ruInput = ruRow.input;
        const rpRow = makeAuthRow(trText('密码', 'Password'), trText('输入密码（4-32 位）', 'Enter password (4-32 chars)'));
        const rpInput = rpRow.input;
        rpInput.type = 'password';
        const rcRow = makeAuthRow(trText('确认密码', 'Confirm Password'), trText('再次输入密码', 'Enter password again'));
        const rcInput = rcRow.input;
        rcInput.type = 'password';
        const rnRow = makeAuthRow(trText('昵称', 'Nickname'), trText('输入昵称（可中文）', 'Enter nickname (Chinese OK)'));
        const rnInput = rnRow.input;
        const rMsg = document.createElement('div');
        rMsg.className = 'rank-form-msg';
        const rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'custom-modal-btn confirm auth-submit-btn';
        rBtn.textContent = trText('📝 注册', '📝 Register');
        const rSwitch = document.createElement('button');
        rSwitch.type = 'button';
        rSwitch.className = 'auth-switch';
        rSwitch.textContent = trText('已有账号？去登录', 'Have an account? Login');
        regForm.appendChild(ruRow.row); regForm.appendChild(rpRow.row); regForm.appendChild(rcRow.row);
        regForm.appendChild(rnRow.row);
        // 注册验证码：图片 + 输入框（点击图片刷新，防止复用）
        const rvRow = document.createElement('div');
        rvRow.className = 'rank-form-row auth-row';
        const rvLabel = document.createElement('label');
        rvLabel.textContent = trText('验证码', 'Captcha');
        const rvImg = document.createElement('img');
        rvImg.src = '/api/captcha.php?t=' + Date.now();
        rvImg.alt = trText('验证码', 'Captcha');
        rvImg.style.cssText = 'cursor:pointer;height:32px;border-radius:6px;border:1px solid #d4a847;background:#1c150e;';
        rvImg.title = trText('点击刷新验证码', 'Click to refresh captcha');
        rvImg.onclick = () => { rvImg.src = '/api/captcha.php?t=' + Date.now(); };
        const rvInput = document.createElement('input');
        rvInput.type = 'text';
        rvInput.id = 'regCaptcha';
        rvInput.maxLength = 4;
        rvInput.placeholder = trText('请输入验证码', 'Enter captcha');
        rvInput.style.width = '100px';
        rvRow.appendChild(rvLabel); rvRow.appendChild(rvImg); rvRow.appendChild(rvInput);
        regForm.appendChild(rvRow);
        regForm.appendChild(rMsg);
        regForm.appendChild(rBtn); regForm.appendChild(rSwitch);

        form.appendChild(loginForm); form.appendChild(regForm);
        panel.appendChild(form);

        // 游客模式
        const guestRow = document.createElement('div');
        guestRow.className = 'auth-guest-row';
        const guestBtn = document.createElement('button');
        guestBtn.type = 'button';
        guestBtn.className = 'custom-modal-btn cancel auth-guest-btn';
        guestBtn.textContent = trText('🎮 游客模式进入', '🎮 Continue as Guest');
        const guestNote = document.createElement('div');
        guestNote.className = 'auth-guest-note';
        guestNote.textContent = trText('游客可正常游戏，提交战绩前需登录', 'Guests can play; login is required to submit scores');
        guestRow.appendChild(guestBtn); guestRow.appendChild(guestNote);
        panel.appendChild(guestRow);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        // 登录/注册校验
        function validUsername(v) { return /^[A-Za-z0-9_]{2,20}$/.test(v); }
        function validPassword(v) { return typeof v === 'string' && v.length >= 4 && v.length <= 32; }
        function validNickname(v) { return typeof v === 'string' && v.length >= 1 && v.length <= 20 && !/[<>"'`]/.test(v); }

        function doLogin() {
            const u = String(luInput.value || '').trim();
            const p = String(lpInput.value || '');
            if (!validUsername(u)) { lMsg.textContent = trText('❌ ' + t('auth.err.username'), '❌ ' + t('auth.err.username')); return; }
            if (!validPassword(p)) { lMsg.textContent = trText('❌ ' + t('auth.err.password'), '❌ ' + t('auth.err.password')); return; }
            lBtn.disabled = true;
            lMsg.textContent = trText('⏳ 登录中…', '⏳ Logging in…');
            (async () => {
                try {
                    const res = await playerLogin(u, p);
                    if (res.ok) {
                        updatePlayerAuthHUD();
                        showToast(trText('✅ 登录成功！', '✅ Logged in!'));
                        overlay.remove();
                        window.removeEventListener('keydown', onKey);
                        if (typeof onSuccess === 'function') onSuccess();
                    } else {
                        lMsg.textContent = res.reason === 'network'
                            ? trText('❌ ' + t('auth.err.network'), '❌ ' + t('auth.err.network'))
                            : trText('❌ ' + t('auth.err.invalid'), '❌ ' + t('auth.err.invalid'));
                    }
                } catch (e) {
                    console.error('登录异常:', e);
                    lMsg.textContent = trText('❌ ' + t('auth.err.network'), '❌ ' + t('auth.err.network'));
                } finally {
                    // 无论成功/失败/异常，都必须恢复按钮状态（避免卡在「登录中…」）
                    lBtn.disabled = false;
                    lBtn.textContent = trText('🔑 登录', '🔑 Login');
                }
            })();
        }
        function doRegister() {
            const u = String(ruInput.value || '').trim();
            const p = String(rpInput.value || '');
            const c = String(rcInput.value || '');
            const n = String(rnInput.value || '').trim();
            if (!validUsername(u)) { rMsg.textContent = trText('❌ ' + t('auth.err.username'), '❌ ' + t('auth.err.username')); return; }
            if (!validPassword(p)) { rMsg.textContent = trText('❌ ' + t('auth.err.password'), '❌ ' + t('auth.err.password')); return; }
            if (p !== c) { rMsg.textContent = trText('❌ ' + t('auth.err.mismatch'), '❌ ' + t('auth.err.mismatch')); return; }
            if (!validNickname(n)) { rMsg.textContent = trText('❌ ' + t('auth.err.nickname'), '❌ ' + t('auth.err.nickname')); return; }
            rBtn.disabled = true;
            rMsg.textContent = trText('⏳ 注册中…', '⏳ Registering…');
            (async () => {
                try {
                    const res = await playerRegister(u, p, n, String((document.getElementById('regCaptcha') || {}).value || '').trim());
                    if (res.ok) {
                        // 注册成功：自动登录
                        const lr = await playerLogin(u, p);
                        if (lr.ok) {
                            updatePlayerAuthHUD();
                            showToast(trText('✅ 注册成功，已自动登录！', '✅ Registered, auto-logged in!'));
                            overlay.remove();
                            window.removeEventListener('keydown', onKey);
                            if (typeof onSuccess === 'function') onSuccess();
                        } else {
                            // 注册成功但自动登录失败：切回登录 Tab 让玩家手动登录
                            showToast(trText('✅ 注册成功，请登录', '✅ Registered, please login'));
                            switchTab('login');
                            luInput.value = u; lpInput.value = p;
                        }
                    } else {
                        if (res.reason === 'network') rMsg.textContent = trText('❌ ' + t('auth.err.network'), '❌ ' + t('auth.err.network'));
                        else if (/exist|used/i.test(String(res.reason))) rMsg.textContent = trText('❌ ' + t('auth.err.used'), '❌ ' + t('auth.err.used'));
                        else rMsg.textContent = trText('❌ ' + String(res.reason || t('auth.err.network')), '❌ ' + String(res.reason || t('auth.err.network')));
                    }
                } catch (e) {
                    console.error('注册异常:', e);
                    rMsg.textContent = trText('❌ ' + t('auth.err.network'), '❌ ' + t('auth.err.network'));
                } finally {
                    // 无论成功/失败/异常，都必须恢复按钮状态（避免卡在「注册中…」）
                    rBtn.disabled = false;
                    rBtn.textContent = trText('📝 注册', '📝 Register');
                }
            })();
        }

        function switchTab(tab) {
            const isLogin = tab === 'login';
            tabLogin.classList.toggle('active', isLogin);
            tabRegister.classList.toggle('active', !isLogin);
            loginForm.style.display = isLogin ? '' : 'none';
            regForm.style.display = isLogin ? 'none' : '';
        }
        tabLogin.onclick = () => switchTab('login');
        tabRegister.onclick = () => switchTab('register');
        lSwitch.onclick = () => switchTab('register');
        rSwitch.onclick = () => switchTab('login');
        lBtn.onclick = doLogin;
        rBtn.onclick = doRegister;
        luInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
        lpInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
        ruInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRegister(); });
        rpInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRegister(); });
        rcInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRegister(); });
        rnInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRegister(); });

        // 游客进入
        guestBtn.onclick = () => {
            overlay.remove();
            window.removeEventListener('keydown', onKey);
            showToast(trText('🎮 以游客身份进入游戏', '🎮 Entering as guest'));
        };
        function closeAuth() { overlay.remove(); window.removeEventListener('keydown', onKey); }
        function onKey(e) { if (e.key === 'Escape') closeAuth(); }
        closeBtn.onclick = closeAuth;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAuth(); });

        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.addEventListener('keydown', onKey);
        luInput.focus();
    }

    // 辅助：生成 label+input 行
    function makeAuthRow(labelText, placeholderText) {
        const row = document.createElement('div');
        row.className = 'rank-form-row auth-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 32;
        input.placeholder = placeholderText;
        row.appendChild(label); row.appendChild(input);
        return { row: row, input: input };
    }

    // ── 启动时恢复登录态（v18.60）──
    // 需求：打开网页不再弹登录/注册窗，默认以游客进入；本地有有效 token 时静默恢复为已登录账号。
    // 实现：无 token 立即游客；有 token 后台验证，最多等 1.2s（网络慢不阻塞开局），超时先按游客继续，
    //       验证成功/失效后再刷新右上角 HUD。仅「明确无效」清 token，网络失败保留 token 下次再试、不误登出。
    // 返回 Promise<true>：无论游客还是已登录都立即/短等待后继续游戏。
    async function ensurePlayerAuth() {
        const token = getPlayerToken();
        if (!token) {
            // 无 token：确保不会残留旧的内存登录态（如手动清 localStorage 后续局）
            if (typeof window !== 'undefined' && window.currentUser) setCurrentUser(null);
            updatePlayerAuthHUD();
            return true;
        }
        const restore = playerVerifyToken(token).then((res) => {
            // 用户已在恢复期间手动登录/退出：丢弃旧 token 的结果，不能清掉新 token。
            if (getPlayerToken() !== token) return res;
            if (!res || (!res.ok && res.reason !== 'network')) {
                clearPlayerToken();
                setCurrentUser(null);
            }
            updatePlayerAuthHUD();
            return res;
        }).catch((err) => {
            console.warn('玩家登录态恢复失败:', err);
            updatePlayerAuthHUD();
            return { ok: false, reason: 'network' };
        });
        // 最多等 1.2 秒：超时先以游客进入，restore 仍在后台继续，成功/失效后会自行刷新 HUD。
        await Promise.race([
            restore,
            new Promise((resolve) => setTimeout(resolve, 1200))
        ]);
        updatePlayerAuthHUD();
        return true;
    }


    // ========== 排行榜（远程战绩） ==========
    // 接口：GET /api/get_rankings2.php（返回前10名，分数降序 JSON 数组）；POST /api/save_score.php 提交分数（相对路径，HTTPS 域名部署自动指向当前域名）
    // 跨域已由后端 CORS 处理；玩家名/分数渲染一律 textContent，防注入