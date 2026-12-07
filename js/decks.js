// ========== 卡组 & 游戏设置 ==========
// PRESET_DECKS、showGameModeSelect、showAISetup、showDeckBuilder、resetGame

    // 复制作者邮箱（剪贴板 API 不可用时降级为隐藏 textarea + execCommand）
    function copyAuthorEmail() {
        const email = '959432841@qq.com';
        const done = () => showToast(trText('📧 邮箱已复制：' + email, '📧 Email copied: ' + email));
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = email;
            ta.style.cssText = 'position:fixed;top:-999px;left:-999px;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (e) { /* 忽略 */ }
            document.body.removeChild(ta);
            done();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(email).then(done).catch(fallback);
        } else {
            fallback();
        }
    }

    const PRESET_DECKS = [
        {
            name: "预选卡组1 - 均衡推进",
            desc: "攻防兼备，综合万金油",
            g1: ["重斧兵","骑士","枷锁猎手","猫","爱神","参谋","血舞","国王","三刀","火神"],
            g2: ["调酒师","斧兵","大力士","塞壬","号角兵","旗手","鹰眼","中医","护援兵","武器商","双剑","暴食者","反击兵","标枪手","机车党"],
            g3: ["士兵","弓箭手","猎人","酒鬼","守卫","鼓手","净化师","牛仔","显眼包","通讯员","护盾","狂战士","盾兵","奴隶","巫师","爱妃","禁卫","弩手","戟兵","剑客"]
        },
        {
            name: "预选卡组2 - 快攻速推",
            desc: "高攻速多攻击，快速压制",
            g1: ["骑士","猫","爱神","血舞","参谋","斩月","公主","三刀","重斧兵","纱琳"],
            g2: ["斧兵","大力士","双剑","暴食者","武器商","号角兵","弱化师","追刃","护援兵","无中生有","银运","骷髅","超雄","机车党","费者"],
            g3: ["士兵","弓箭手","蟑螂","猎人","酒鬼","鼓手","催眠师","净化师","牛仔","显眼包","通讯员","奴隶","巫师","爱妃","禁卫","风兵","火人","盾兵","守卫","剑客"]
        },
        {
            name: "预选卡组3 - 控制锁场",
            desc: "群控铺场，限制敌方行动",
            g1: ["骑士","枷锁猎手","猫","爱神","纱琳","参谋","血舞","国王","斩月","公主"],
            g2: ["调酒师","斧兵","超雄","大力士","塞壬","号角兵","弱化师","鹰眼","中医","护援兵","稻草人","鼠疫","魔女","旗手","风女"],
            g3: ["士兵","弓箭手","猎人","酒鬼","守卫","鼓手","催眠师","净化师","显眼包","通讯员","护盾","狂战士","盾兵","奴隶","巫师","爱妃","禁卫","火人","四眼仔","法师"]
        },
        {
            name: "预选卡组4 - 法术炮台",
            desc: "法伤核心，远程轰击",
            g1: ["重斧兵","骑士","枷锁猎手","猫","爱神","纱琳","参谋","血舞","斩月","公主"],
            g2: ["调酒师","斧兵","超雄","大力士","塞壬","号角兵","弱化师","鹰眼","中医","魔女","双剑","银运","骷髅","鼠疫","同化师"],
            g3: ["士兵","弓箭手","蟑螂","猎人","酒鬼","守卫","鼓手","催眠师","净化师","歌女","显眼包","通讯员","护盾","狂战士","盾兵","奴隶","巫师","爱妃","禁卫","法师"]
        },
        {
            name: "预选卡组5 - 铺场大军",
            desc: "大量低费单位，人海战术",
            g1: ["猫","爱神","纱琳","血舞","参谋","军营","国王","斩月","公主","枷锁猎手"],
            g2: ["调酒师","斧兵","超雄","大力士","塞壬","号角兵","弱化师","鹰眼","中医","护援兵","旗手","双剑","骷髅","机车党","风女"],
            g3: ["士兵","弓箭手","蟑螂","猎人","酒鬼","守卫","鼓手","催眠师","净化师","牛仔","显眼包","通讯员","护盾","狂战士","盾兵","奴隶","巫师","爱妃","禁卫","弩手"]
        }
    ];

    async function showGameModeSelect() {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';

            // 用 createElement 显式构建节点，避免 innerHTML 在某些环境（如 file:// 协议、字符编码异常）
            // 下解析不完整导致 querySelector 返回 null、onclick 绑定失败、按钮点击无响应
            const panel = document.createElement('div');
            panel.className = 'mode-select-panel wide'; // wide：容纳「语言 | 模式」两列并列

            const h2 = document.createElement('h2');
            h2.setAttribute('data-i18n', 'game.title');
            h2.textContent = t('game.title');
            panel.appendChild(h2);


            // 模式选择容器（原语言选择已移除，保留 wrap 布局）
            const wrap = document.createElement('div');
            wrap.className = 'mode-select-wrap';

            // ▸ 右列：模式选择
            const modeCol = document.createElement('div');
            modeCol.className = 'mode-column';

            const modeTitle = document.createElement('h3');
            modeTitle.setAttribute('data-i18n', 'mode.title');
            modeTitle.textContent = t('mode.title');
            modeCol.appendChild(modeTitle);

            function makeBtn(textKey, subKey, cls, value) {
                const btn = document.createElement('button');
                btn.type = 'button'; // 避免 form 提交语义
                btn.className = cls;
                const main = document.createElement('span');
                main.setAttribute('data-i18n', textKey);
                main.textContent = t(textKey);
                btn.appendChild(main);
                if (subKey) {
                    btn.appendChild(document.createElement('br'));
                    const small = document.createElement('small');
                    small.setAttribute('data-i18n', subKey);
                    small.textContent = t(subKey);
                    btn.appendChild(small);
                }
                // 显式提升可点击性，避免被透明元素遮挡
                btn.style.cursor = 'pointer';
                btn.style.position = 'relative';
                btn.style.zIndex = '2';
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (overlay.parentNode) overlay.remove();
                    resolve(value);
                });
                modeCol.appendChild(btn);
                return btn;
            }

            makeBtn('mode.full', 'mode.full.sub', 'mode-btn full', 'full');
            makeBtn('mode.custom', 'mode.custom.sub', 'mode-btn custom', 'custom');
            makeBtn('mode.ai', 'mode.ai.sub', 'mode-btn ai', 'ai');
            makeBtn('mode.online', 'mode.online.sub', 'mode-btn online', 'online');
            makeBtn('mode.tutorial', 'mode.tutorial.sub', 'mode-btn tutorial', 'tutorial');
            makeBtn('mode.endless', 'mode.endless.sub', 'mode-btn endless', 'endless');
            makeBtn('mode.roguelike', 'mode.roguelike.sub', 'mode-btn ai', 'roguelike');

            wrap.appendChild(modeCol);  // 语言选择已移除（仅简体中文）
            panel.appendChild(wrap);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);

            // ▸ 右上角：开发者验证入口（未完成验证无法使用测试模式）；data-i18n 支持语言切换即时生效
            const devBtn = document.createElement('button');
            devBtn.type = 'button';
            devBtn.className = 'dev-verify-btn';
            devBtn.setAttribute('data-i18n', 'dev.entry');
            devBtn.textContent = t('dev.entry');
            devBtn.style.cursor = 'pointer';
            devBtn.style.zIndex = '1001';
            devBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof openDevAuthPanel === 'function') openDevAuthPanel();
            });
            overlay.appendChild(devBtn);

            // ▸ 右下角：联系作者（点击复制邮箱）；data-i18n 支持语言切换即时生效
            const contactBtn = document.createElement('a');
            contactBtn.href = 'mailto:959432841@qq.com';
            contactBtn.className = 'contact-author';
            contactBtn.setAttribute('data-i18n', 'dev.contact');
            contactBtn.textContent = t('dev.contact');
            contactBtn.setAttribute('data-i18n-title', 'dev.contact.copy');
            contactBtn.title = t('dev.contact.copy');
            contactBtn.style.cursor = 'pointer';
            contactBtn.style.zIndex = '1001';
            contactBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                copyAuthorEmail();
            });
            overlay.appendChild(contactBtn);

            // 防御：如果面板已显示但被其他全屏元素遮挡，强制将 overlay 置顶
            overlay.style.zIndex = '1000';
        });
    }

    // ===== 远程联机设置界面（创建/加入房间） =====
    function generateRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
        return code;
    }

    // ===== 联机连接方式（v16.84）=====
    // 'auto'  = 直连优先，失败自动改用中继（推荐，两台手机用移动数据也能连）
    // 'p2p'   = 仅 WebRTC 直连
    // 'relay' = 仅走服务器中继（牺牲一点延迟，最稳）
    const ONLINE_TRANSPORT_KEY = 'das-online-transport';
    function readSavedTransport() {
        try {
            const v = localStorage.getItem(ONLINE_TRANSPORT_KEY);
            return (v === 'p2p' || v === 'relay') ? v : 'auto';
        } catch (e) { return 'auto'; }
    }
    function saveTransport(mode) { try { localStorage.setItem(ONLINE_TRANSPORT_KEY, mode); } catch (e) {} }
    function transportText(mode) {
        if (mode === 'p2p') return translateText('仅直连');
        if (mode === 'relay') return translateText('中继');
        return translateText('自动');
    }
    // 生成「连接方式」三选一按钮组；返回 { row, get } 供面板使用
    function buildTransportPicker(initial) {
        let chosen = initial || readSavedTransport();
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:center;margin:6px 0;flex-wrap:wrap;';
        const opts = [
            { val: 'auto', text: translateText('🔗 自动（推荐）') },
            { val: 'p2p', text: translateText('⚡ 仅直连') },
            { val: 'relay', text: translateText('🐢 中继（移动数据）') }
        ];
        const btns = {};
        const update = () => {
            for (const k of Object.keys(btns)) {
                const on = k === chosen;
                btns[k].style.background = on ? 'linear-gradient(135deg,#8a6c3a,#6a4c2a)' : '#3a2a1f';
                btns[k].style.color = '#f9eec1';
                btns[k].style.borderColor = on ? '#ffd98a' : 'rgba(212,168,71,0.35)';
            }
        };
        for (const o of opts) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = o.text;
            b.className = 'mode-btn';
            b.style.cssText = 'cursor:pointer;padding:6px 12px;font-size:12px;';
            b.onclick = () => { chosen = o.val; saveTransport(chosen); update(); };
            btns[o.val] = b;
            row.appendChild(b);
        }
        update();
        return { row: row, get: () => chosen };
    }
    // 联机等待面板状态文案（由 network.js 的 networkOnStatus 驱动）
    function applyOnlineStatus(el, key, params) {
        if (!el) return;
        const map = {
            waiting_peer: '📡 房间已创建，等待对方加入…',
            p2p_trying: '🔗 正在尝试直连（P2P）…',
            p2p_failed: '🔁 直连失败，准备改用中继…',
            relay_trying: '🐢 正在通过中继服务器连接…',
            relay_unavailable: '⚠️ 中继服务不可用（服务器需部署 api/relay.php）',
            connected_p2p: '✅ 已建立直连',
            connected_relay: '✅ 已通过中继服务器连接'
        };
        if (key === 'p2p_trying' && params && params.policy === 'relay') el.textContent = translateText('🔗 正在尝试中继打洞（强制 TURN）…');
        else if (map[key]) el.textContent = translateText(map[key]);
    }

    async function showOnlineSetup() {
        // 按需加载 PeerJS（首次点击联机时才从 CDN 注入，成功前显示加载提示）
        showToast(trText('🌐 正在加载联机组件…', "🌐 Loading online component…"));
        const peerLoaded = await loadPeerJS();
        if (!peerLoaded) {
            showToast(trText('🌐 联机组件加载失败，请检查网络后重试', "🌐 Failed to load the online component. Check your network and retry"));
            return null;
        }
        // 第一步：创建 or 加入
        const mode = await new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';
            const panel = document.createElement('div');
            panel.className = 'mode-select-panel';
            // v16.84：说明改为「自动选路」——直连优先，打不通自动走服务器中继（两台手机用移动数据也能连）
            panel.innerHTML = translateText(`<h2>🌐 远程联机</h2><p>与朋友实时对战：一人创建房间，另一人输入房间码加入。连接方式默认「自动」——优先直连，打不通会自动改走中继服务器（两台手机各用移动数据也能连）。</p>`);
            function mk(text, cls, val) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = text;
                btn.className = cls;
                btn.style.cssText = 'cursor:pointer;position:relative;z-index:2;margin:6px 0;';
                btn.onclick = () => { overlay.remove(); resolve(val); };
                panel.appendChild(btn);
            }
            mk('🏠 创建房间（房主）', 'mode-btn full', 'host');
            mk('🔑 加入房间', 'mode-btn online', 'guest');
            mk('取消', 'cancel-btn', null);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
        });
        if (!mode) return null;

        if (mode === 'host') {
            // 第二步：房主选择卡组模式 + 先后手（阵营）
            const hostConfig = await new Promise((resolve) => {
                const overlay = document.createElement('div');
                overlay.className = 'mode-select-overlay';
                const panel = document.createElement('div');
                panel.className = 'mode-select-panel';
                panel.style.maxWidth = '640px';
                panel.innerHTML = translateText(`<h2>🏠 创建房间 · 对局设置</h2>`);
                // 卡组模式
                // 卡组模式（全卡池 / 自定义卡组）
                const deckLabel = document.createElement('p');
                deckLabel.textContent = translateText('卡组模式');
                deckLabel.style.cssText = 'margin:10px 0 6px;';
                panel.appendChild(deckLabel);
                const deckRow = document.createElement('div');
                deckRow.style.cssText = 'display:flex;gap:10px;justify-content:center;margin:6px 0;flex-wrap:wrap;';
                let chosenDeckMode = 'full';
                const fullBtn = document.createElement('button');
                fullBtn.type = 'button'; fullBtn.textContent = translateText('📦 全卡池');
                fullBtn.className = 'mode-btn';
                fullBtn.style.cssText = 'cursor:pointer;padding:8px 18px;';
                const customBtn = document.createElement('button');
                customBtn.type = 'button'; customBtn.textContent = translateText('🃏 自定义卡组');
                customBtn.className = 'mode-btn';
                customBtn.style.cssText = 'cursor:pointer;padding:8px 18px;';
                function updateDeckBtns() {
                    fullBtn.style.background = chosenDeckMode === 'full' ? 'linear-gradient(135deg,#8a6c3a,#6a4c2a)' : '#3a2a1f';
                    customBtn.style.background = chosenDeckMode === 'custom' ? 'linear-gradient(135deg,#2c8a6c,#1f6a52)' : '#3a2a1f';
                    fullBtn.style.color = '#f9eec1'; customBtn.style.color = '#f9eec1';
                }
                fullBtn.onclick = () => { chosenDeckMode = 'full'; updateDeckBtns(); };
                customBtn.onclick = () => { chosenDeckMode = 'custom'; updateDeckBtns(); };
                deckRow.appendChild(fullBtn); deckRow.appendChild(customBtn);
                panel.appendChild(deckRow);
                const deckTip = document.createElement('p');
                deckTip.textContent = translateText('自定义卡组：双方连接后各自构建卡组，都确定后开局');
                deckTip.style.cssText = 'font-size:11px;color:#c8b48a;margin:6px 0 0;';
                panel.appendChild(deckTip);
                // 阵营（先后手）
                const sideLabel = document.createElement('p');
                sideLabel.textContent = translateText('选择你的阵营（决定先后手）');
                sideLabel.style.cssText = 'margin:12px 0 6px;';
                panel.appendChild(sideLabel);
                const sideRow = document.createElement('div');
                sideRow.style.cssText = 'display:flex;gap:10px;justify-content:center;margin:6px 0;flex-wrap:wrap;';
                let chosenSide = 0;
                const blueBtn = document.createElement('button');
                blueBtn.type = 'button'; blueBtn.textContent = translateText('🔵 蓝方（先手）');
                blueBtn.className = 'mode-btn'; blueBtn.style.cssText = 'cursor:pointer;padding:8px 18px;';
                const redBtn = document.createElement('button');
                redBtn.type = 'button'; redBtn.textContent = translateText('🔴 红方（后手）');
                redBtn.className = 'mode-btn'; redBtn.style.cssText = 'cursor:pointer;padding:8px 18px;';
                function updateSideBtns() {
                    blueBtn.style.background = chosenSide === 0 ? 'linear-gradient(135deg,#3a7dad,#2a5d8a)' : '#3a2a1f';
                    redBtn.style.background = chosenSide === 1 ? 'linear-gradient(135deg,#a85040,#8b3c2c)' : '#3a2a1f';
                    blueBtn.style.color = '#f9eec1'; redBtn.style.color = '#f9eec1';
                }
                blueBtn.onclick = () => { chosenSide = 0; updateSideBtns(); };
                redBtn.onclick = () => { chosenSide = 1; updateSideBtns(); };
                updateSideBtns();
                sideRow.appendChild(blueBtn); sideRow.appendChild(redBtn);
                panel.appendChild(sideRow);
                // v16.84：连接方式（两台手机用移动数据时请选「自动」或「中继」）
                const connLabel = document.createElement('p');
                connLabel.textContent = translateText('连接方式（两台手机用移动数据时建议「自动」或「中继」）');
                connLabel.style.cssText = 'margin:12px 0 4px;font-size:12px;color:#c8b48a;';
                panel.appendChild(connLabel);
                const transportPicker = buildTransportPicker(readSavedTransport());
                panel.appendChild(transportPicker.row);
                // 确认
                const confirmBtn = document.createElement('button');
                confirmBtn.type = 'button';
                confirmBtn.className = 'mode-btn full';
                confirmBtn.textContent = translateText('🏠 创建房间');
                confirmBtn.style.cssText = 'cursor:pointer;margin-top:12px;';
                confirmBtn.onclick = () => { overlay.remove(); resolve({ deckMode: chosenDeckMode, hostSide: chosenSide, transport: transportPicker.get() }); };
                panel.appendChild(confirmBtn);
                const cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.className = 'cancel-btn';
                cancelBtn.textContent = translateText('取消');
                cancelBtn.style.cssText = 'cursor:pointer;margin-top:8px;';
                cancelBtn.onclick = () => { overlay.remove(); resolve(null); };
                panel.appendChild(cancelBtn);
                overlay.appendChild(panel);
                document.body.appendChild(overlay);
                updateDeckBtns();
            });
            if (!hostConfig) return null;
            // 第三步：生成房间码并等待（可复制）
            const roomId = generateRoomCode();
            const waitOverlay = document.createElement('div');
            waitOverlay.className = 'mode-select-overlay';
            const waitPanel = document.createElement('div');
            waitPanel.className = 'mode-select-panel';
            waitPanel.innerHTML = translateText(`<h2>🏠 房间已创建</h2>
<p>房间码：<b id="onlineRoomCode" style="color:#ffd98a;font-size:22px;letter-spacing:4px;">${roomId}</b></p>
<p>请把房间码告诉朋友，等待对方加入...</p>
<p id="onlineStatusText" style="font-size:13px;color:#ffd98a;min-height:18px;">📡 正在创建房间…</p>
<p style="font-size:12px;color:#c8b48a;">提示：对方需要选择「🌐 远程联机 → 🔑 加入房间」并输入此房间码。加入成功后将自动开始游戏。</p>`);
            const hostStatusEl = waitPanel.querySelector('#onlineStatusText');
            // v16.84：把连接进度显示在等待面板（直连 / 中继 / 失败原因）
            networkOnStatus = (key, params) => { applyOnlineStatus(hostStatusEl, key, params); };
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'mode-btn online';
            copyBtn.textContent = translateText('📋 复制房间码');
            copyBtn.style.cssText = 'cursor:pointer;margin-top:8px;padding:8px 16px;';
            copyBtn.onclick = () => {
                const done = (ok) => { showToast(trText(ok ? '📋 房间码已复制，发给朋友吧' : '📋 复制失败，请手动记录房间码', ok ? '📋 Room code copied, send it to your friend' : '📋 Copy failed, note the room code manually')); };
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(roomId).then(() => done(true)).catch(() => done(fallbackCopy(roomId)));
                    } else {
                        done(fallbackCopy(roomId));
                    }
                } catch (e) { done(fallbackCopy(roomId)); }
            };
            waitPanel.appendChild(copyBtn);
            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'cancel-btn';
            cancelBtn.textContent = translateText('取消等待');
            cancelBtn.style.cssText = 'cursor:pointer;margin-top:8px;';
            cancelBtn.onclick = () => { waitOverlay.remove(); networkCancelHostRoom(); };
            waitPanel.appendChild(cancelBtn);
            waitOverlay.appendChild(waitPanel);
            document.body.appendChild(waitOverlay);
            try {
                await networkHostRoom(roomId, { deckMode: hostConfig.deckMode, hostSide: hostConfig.hostSide }, hostConfig.transport || 'auto');
                networkOnStatus = null;
                waitOverlay.remove();
                return { role: 'host', roomId, deckMode: hostConfig.deckMode, hostSide: hostConfig.hostSide };
            } catch (e) {
                networkOnStatus = null;
                waitOverlay.remove();
                console.error('[create room]', e);
                showToast(trText('🌐 创建房间失败，请检查网络后重试', '🌐 Failed to create room, check your network and try again'));
                return null;
            }
        } else {
            const joinInfo = await new Promise((resolve) => {
                const overlay = document.createElement('div');
                overlay.className = 'mode-select-overlay';
                const panel = document.createElement('div');
                panel.className = 'mode-select-panel';
                panel.innerHTML = translateText(`<h2>🔑 加入房间</h2><p>输入房主提供的 6 位房间码：</p>`);
                const input = document.createElement('input');
                input.type = 'text';
                input.maxLength = 6;
                input.placeholder = '房间码（如 AB3CD5）';
                input.style.cssText = 'font-size:20px;text-align:center;letter-spacing:6px;width:160px;padding:8px;border-radius:8px;border:1px solid #d4a847;background:#1c150e;color:#f9eec1;text-transform:uppercase;';
                panel.appendChild(input);
                // v16.84：连接方式（两台手机用移动数据时建议「自动」或「中继」）
                const connLabel = document.createElement('p');
                connLabel.textContent = translateText('连接方式');
                connLabel.style.cssText = 'margin:12px 0 4px;font-size:12px;color:#c8b48a;';
                panel.appendChild(connLabel);
                const transportPicker = buildTransportPicker(readSavedTransport());
                panel.appendChild(transportPicker.row);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'mode-btn online';
                btn.textContent = translateText('连接');
                btn.style.cssText = 'cursor:pointer;margin-top:10px;';
                btn.onclick = () => {
                    const v = (input.value || '').trim().toUpperCase();
                    if (v.length !== 6) { showToast(trText('请输入 6 位房间码', "Enter the 6-digit room code")); return; }
                    overlay.remove();
                    resolve({ roomId: v, transport: transportPicker.get() });
                };
                panel.appendChild(btn);
                const cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.className = 'cancel-btn';
                cancelBtn.textContent = translateText('取消');
                cancelBtn.style.cssText = 'cursor:pointer;margin-top:8px;';
                cancelBtn.onclick = () => { overlay.remove(); resolve(null); };
                panel.appendChild(cancelBtn);
                overlay.appendChild(panel);
                document.body.appendChild(overlay);
                input.focus();
            });
            if (!joinInfo || !joinInfo.roomId) return null;
            const roomId = joinInfo.roomId;
            const waitOverlay = document.createElement('div');
            waitOverlay.className = 'mode-select-overlay';
            const waitPanel = document.createElement('div');
            waitPanel.className = 'mode-select-panel';
            waitPanel.innerHTML = translateText(`<h2>🔑 正在连接房间 ${roomId}...</h2><p id="onlineStatusText" style="color:#ffd98a;min-height:18px;">🔗 正在尝试直连…</p><p style="font-size:12px;color:#c8b48a;">直连失败会自动改用中继服务器（约需 10~30 秒）</p>`);
            const guestStatusEl = waitPanel.querySelector('#onlineStatusText');
            networkOnStatus = (key, params) => { applyOnlineStatus(guestStatusEl, key, params); };
            waitOverlay.appendChild(waitPanel);
            document.body.appendChild(waitOverlay);
            try {
                const joinPayload = await networkJoinRoom(roomId, joinInfo.transport || 'auto');
                networkOnStatus = null;
                waitOverlay.remove();
                return { role: 'guest', roomId, deckMode: (joinPayload && joinPayload.deckMode) || 'full', hostSide: (joinPayload && joinPayload.hostSide) || 0 };
            } catch (e) {
                networkOnStatus = null;
                waitOverlay.remove();
                console.error('[join room]', e);
                showToast(trText('🌐 连接失败，请检查网络或房间码后重试', '🌐 Failed to connect, check your network or room code and try again'));
                return null;
            }
        }
    }

    // 复制兜底：execCommand（老浏览器/非安全上下文）
    function fallbackCopy(text) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (e) { return false; }
    }

    // ========== 联机自定义卡组：卡组构建等待室 ==========
    // 双方连接后各自构建卡组；点击「确定」→ 已准备；双方都准备后主机自动开局
    let deckLobby = null; // { mySide, p0Ready, p1Ready, p0Cards, p1Cards, ui }

    async function showDeckLobbyHost(hostSide) {
        return new Promise((resolve) => {
            const lobby = { mySide: hostSide, p0Ready: false, p1Ready: false, p0Cards: null, p1Cards: null };
            deckLobby = lobby;
            lobby.ui = createDeckLobbyUI();
            // v16.76：房主可能是红方（后手）——房主卡组/准备状态必须按 hostSide 落到 p1，不能写死 p0
            const hostKey = hostSide === 0 ? 'p0' : 'p1';
            const guestKey = hostSide === 0 ? 'p1' : 'p0';
            const done = (cards) => { closeDeckLobbyUI(); resolve(cards); };
            // 网络回调：客机卡组确定 / 取消
            networkOnDeckReady = (deck) => { lobby[guestKey + 'Cards'] = deck || null; lobby[guestKey + 'Ready'] = true; deckLobbyUpdate(); lobbyCheckStart(); };
            networkOnDeckCancel = () => { lobby[guestKey + 'Cards'] = null; lobby[guestKey + 'Ready'] = false; deckLobbyUpdate(); };
            // 初始广播（客机需知道主机当前状态）
            networkSendDeckState({ deckMode: 'custom', p0Ready: lobby.p0Ready, p1Ready: lobby.p1Ready });
            lobby.ui.buildBtn.onclick = async () => {
                const label = hostSide === 0 ? '🔵 蓝方' : '🔴 红方';
                const names = await showDeckBuilder(label, hostSide);
                if (names === 'back') return;
                lobby[hostKey + 'Cards'] = names; lobby[hostKey + 'Ready'] = true;
                deckLobbyUpdate();
                networkSendDeckState({ deckMode: 'custom', p0Ready: lobby.p0Ready, p1Ready: lobby.p1Ready });
                lobbyCheckStart();
            };
            lobby.ui.cancelBtn.onclick = () => {
                lobby[hostKey + 'Cards'] = null; lobby[hostKey + 'Ready'] = false;
                deckLobbyUpdate();
                networkSendDeckState({ deckMode: 'custom', p0Ready: lobby.p0Ready, p1Ready: lobby.p1Ready });
            };
            lobby.ui.leaveBtn.onclick = () => {
                networkOnDeckReady = null; networkOnDeckCancel = null;
                closeDeckLobbyUI();
                resolve(null); // 取消对局
            };
            function lobbyCheckStart() {
                if (lobby.p0Ready && lobby.p1Ready) {
                    networkOnDeckReady = null; networkOnDeckCancel = null;
                    done({ p0: lobby.p0Cards, p1: lobby.p1Cards });
                }
            }
            deckLobbyUpdate();
        });
    }

    async function showDeckLobbyGuest() {
        return new Promise((resolve) => {
            const mySide = networkGuestSide();
            const myKey = mySide === 0 ? 'p0Ready' : 'p1Ready';
            const lobby = { mySide, p0Ready: false, p1Ready: false, hostStarted: false, myCards: null, readyRetry: null };
            deckLobby = lobby;
            lobby.ui = createDeckLobbyUI();
            const clearReadyRetry = () => {
                if (lobby.readyRetry) { clearInterval(lobby.readyRetry); lobby.readyRetry = null; }
            };
            // 客机准备重发：主机可能在本端等待室回调就绪前收到 deckReady（消息丢失/时序），
            // 或主机广播暂时把本端 ready 覆盖为 false；每 1.5s 重发直到收到 started/离开。
            const startReadyRetry = () => {
                if (lobby.readyRetry) return;
                lobby.readyRetry = setInterval(() => {
                    if (!deckLobby || deckLobby !== lobby) { clearReadyRetry(); return; }
                    // started 后改为补拉状态（防 started 到了但紧随的 state 丢失）；之前重发准备。
                    if (lobby.hostStarted) {
                        if (typeof networkRequestSync === 'function') networkRequestSync(true);
                        return;
                    }
                    if (lobby.myCards) networkSendDeckReady(lobby.myCards);
                }, 1500);
            };
            // 网络回调：主机状态广播 / 开局快照
            networkOnDeckState = (st) => {
                if (st && st.p0Ready !== undefined) lobby.p0Ready = !!st.p0Ready;
                if (st && st.p1Ready !== undefined) lobby.p1Ready = !!st.p1Ready;
                // v19.20：只有主机 resetGame 完成后发的 started 才允许离开等待室；
                // 主机开局前的 state 快照（旧 render/轮询）不能当开局信号，否则客机会提前“已开局”、主机还在等准备。
                if (st && st.started === true) {
                    lobby.hostStarted = true;
                    if (typeof networkRequestSync === 'function') { try { networkRequestSync(true); } catch (e) {} }
                }
                deckLobbyUpdate();
            };
            networkOnGameStart = () => {
                if (!lobby.hostStarted) return;  // 开局前的 state/init 一律忽略
                networkOnDeckState = null; networkOnGameStart = null;
                clearReadyRetry();
                closeDeckLobbyUI();
                resolve();
            };
            lobby.ui.buildBtn.onclick = async () => {
                const label = mySide === 0 ? '🔵 蓝方' : '🔴 红方';
                const names = await showDeckBuilder(label, mySide);
                if (names === 'back') return;
                lobby.myCards = names;
                networkSendDeckReady(names);
                lobby[myKey] = true;
                startReadyRetry();
                deckLobbyUpdate();
            };
            lobby.ui.cancelBtn.onclick = () => {
                networkSendDeckCancel();
                lobby.myCards = null;
                clearReadyRetry();
                lobby[myKey] = false;
                deckLobbyUpdate();
            };
            lobby.ui.leaveBtn.onclick = () => {
                networkOnDeckState = null; networkOnGameStart = null;
                clearReadyRetry();
                closeDeckLobbyUI();
                resolve();
            };
            deckLobbyUpdate();
        });
    }

    // 等待室 UI（深色背景 + 金色边框，风格与模式选择一致）
    function createDeckLobbyUI() {
        const overlay = document.createElement('div');
        overlay.className = 'mode-select-overlay';
        const panel = document.createElement('div');
        panel.className = 'mode-select-panel';
        panel.style.maxWidth = '540px';
        const h = document.createElement('h2');
        h.textContent = translateText('🃏 卡组构建等待室', '🃏 Deck Building Lobby');
        panel.appendChild(h);
        const tip = document.createElement('p');
        tip.textContent = translateText('双方各自构建卡组，都点击「确定」后自动开局。对方无法查看你的卡组内容。', 'Both players build their own deck; the match starts automatically once both confirm. Your deck is hidden from the opponent.');
        tip.style.cssText = 'font-size:12px;color:#c8b48a;margin-bottom:10px;';
        panel.appendChild(tip);
        const myStatus = document.createElement('div');
        myStatus.style.cssText = 'font-size:15px;margin:6px 0;';
        const oppStatus = document.createElement('div');
        oppStatus.style.cssText = 'font-size:15px;margin:6px 0;';
        panel.appendChild(myStatus); panel.appendChild(oppStatus);
        const buildBtn = document.createElement('button');
        buildBtn.type = 'button'; buildBtn.className = 'mode-btn full';
        buildBtn.textContent = translateText('🛠️ 构建卡组', '🛠️ Build Deck');
        buildBtn.style.cssText = 'cursor:pointer;margin:12px auto 4px;display:block;';
        panel.appendChild(buildBtn);
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button'; cancelBtn.className = 'mode-btn';
        cancelBtn.textContent = translateText('↩️ 取消确定', '↩️ Unconfirm');
        cancelBtn.style.cssText = 'cursor:pointer;margin:4px auto;display:none;';
        panel.appendChild(cancelBtn);
        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button'; leaveBtn.className = 'cancel-btn';
        leaveBtn.textContent = translateText('🚪 离开对局', '🚪 Leave Match');
        leaveBtn.style.cssText = 'cursor:pointer;margin:12px auto 0;display:block;';
        panel.appendChild(leaveBtn);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        return { overlay, myStatus, oppStatus, buildBtn, cancelBtn, leaveBtn };
    }

    function deckLobbyUpdate() {
        const lobby = deckLobby;
        if (!lobby || !lobby.ui) return;
        const ui = lobby.ui;
        const myKey = lobby.mySide === 0 ? 'p0Ready' : 'p1Ready';
        const oppKey = lobby.mySide === 0 ? 'p1Ready' : 'p0Ready';
        const myReady = !!lobby[myKey];
        const oppReady = !!lobby[oppKey];
        ui.myStatus.textContent = translateText('你：' + (myReady ? '✅ 已准备' : '⏳ 未准备'), 'You: ' + (myReady ? '✅ Ready' : '⏳ Not ready'));
        ui.oppStatus.textContent = translateText('对方：' + (oppReady ? '✅ 已准备' : '⏳ 未准备'), 'Opponent: ' + (oppReady ? '✅ Ready' : '⏳ Not ready'));
        ui.buildBtn.style.display = myReady ? 'none' : 'block';
        ui.cancelBtn.style.display = myReady ? 'block' : 'none';
    }

    function closeDeckLobbyUI() {
        const lobby = deckLobby;
        if (lobby && lobby.ui && lobby.ui.overlay) {
            try { lobby.ui.overlay.remove(); } catch (e) {}
        }
        deckLobby = null;
    }

    // ===== AI 对战设置界面 =====
    async function showAISetup() {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'mode-select-overlay';
            const panel = document.createElement('div');
            panel.className = 'mode-select-panel';
            panel.innerHTML = '<h2 data-i18n="ai.title">' + t('ai.title') + '</h2>';
            overlay.appendChild(panel);

            // 阵营选择
            const sideLabel = document.createElement('p');
            sideLabel.textContent = t('ai.side'); sideLabel.setAttribute('data-i18n', 'ai.side');
            sideLabel.style.marginTop = '12px';
            panel.appendChild(sideLabel);

            const sideRow = document.createElement('div');
            sideRow.style.cssText = 'display:flex;gap:12px;justify-content:center;margin:8px 0';
            let chosenSide = 0; // 默认蓝方
            function mkSideBtn(text, val) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = text;
                btn.className = 'mode-btn';
                btn.style.cssText = 'cursor:pointer;position:relative;z-index:2;padding:10px 20px';
                btn.onclick = () => { chosenSide = val; updateSideBtns(); };
                sideRow.appendChild(btn);
                return btn;
            }
            const blueBtn = mkSideBtn(t('ai.blueSide'), 0); blueBtn.setAttribute('data-i18n', 'ai.blueSide');
            const redBtn = mkSideBtn(t('ai.redSide'), 1); redBtn.setAttribute('data-i18n', 'ai.redSide');
            function updateSideBtns() {
                blueBtn.style.background = chosenSide === 0 ? 'linear-gradient(135deg,#3a7dad,#2a5d8a)' : '#3a2a1f';
                blueBtn.style.color = '#f9eec1';
                redBtn.style.background = chosenSide === 1 ? 'linear-gradient(135deg,#a85040,#8b3c2c)' : '#3a2a1f';
                redBtn.style.color = '#f9eec1';
            }
            updateSideBtns();
            panel.appendChild(sideRow);

            // 难度选择
            const diffLabel = document.createElement('p');
            diffLabel.textContent = t('ai.difficulty'); diffLabel.setAttribute('data-i18n', 'ai.difficulty');
            diffLabel.style.marginTop = '12px';
            panel.appendChild(diffLabel);

            const diffRow = document.createElement('div');
            diffRow.style.cssText = 'display:flex;gap:12px;justify-content:center;margin:8px 0';
            let chosenDiff = 'normal';
            function mkDiffBtn(text, val) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = text;
                btn.className = 'mode-btn';
                btn.style.cssText = 'cursor:pointer;position:relative;z-index:2;padding:10px 20px';
                btn.onclick = () => { chosenDiff = val; updateDiffBtns(); };
                diffRow.appendChild(btn);
                return btn;
            }
            const easyBtn = mkDiffBtn(t('ai.diff.easy'), 'easy'); easyBtn.setAttribute('data-i18n', 'ai.diff.easy');
            const normalBtn = mkDiffBtn(t('ai.diff.normal'), 'normal'); normalBtn.setAttribute('data-i18n', 'ai.diff.normal');
            const hardBtn = mkDiffBtn(t('ai.diff.hard'), 'hard'); hardBtn.setAttribute('data-i18n', 'ai.diff.hard');
            const masterBtn = mkDiffBtn(t('ai.diff.master'), 'master'); masterBtn.setAttribute('data-i18n', 'ai.diff.master');
            function updateDiffBtns() {
                easyBtn.style.background = chosenDiff === 'easy' ? 'linear-gradient(135deg,#3a7d3a,#2c6e2c)' : '#3a2a1f';
                easyBtn.style.color = '#f9eec1';
                normalBtn.style.background = chosenDiff === 'normal' ? 'linear-gradient(135deg,#8a6c3a,#6a4c2a)' : '#3a2a1f';
                normalBtn.style.color = '#f9eec1';
                hardBtn.style.background = chosenDiff === 'hard' ? 'linear-gradient(135deg,#a85040,#8b3c2c)' : '#3a2a1f';
                hardBtn.style.color = '#f9eec1';
                masterBtn.style.background = chosenDiff === 'master' ? 'linear-gradient(135deg,#6a2ca0,#4a1a78)' : '#3a2a1f';
                masterBtn.style.color = '#f9eec1';
            }
            updateDiffBtns();
            panel.appendChild(diffRow);

            // 卡组选择
            const deckLabel = document.createElement('p');
            deckLabel.textContent = t('ai.deck'); deckLabel.setAttribute('data-i18n', 'ai.deck');
            deckLabel.style.marginTop = '12px';
            panel.appendChild(deckLabel);

            const deckRow = document.createElement('div');
            deckRow.style.cssText = 'display:flex;gap:12px;justify-content:center;margin:8px 0';
            let chosenDeckMode = 'full';
            function mkDeckBtn(text, val) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = text;
                btn.className = 'mode-btn';
                btn.style.cssText = 'cursor:pointer;position:relative;z-index:2;padding:10px 20px';
                btn.onclick = () => { chosenDeckMode = val; updateDeckBtns(); };
                deckRow.appendChild(btn);
                return btn;
            }
            const fullBtn = mkDeckBtn(t('ai.deck.full'), 'full'); fullBtn.setAttribute('data-i18n', 'ai.deck.full');
            const presetBtn = mkDeckBtn(t('ai.deck.preset'), 'preset'); presetBtn.setAttribute('data-i18n', 'ai.deck.preset');
            const customBtn = mkDeckBtn(t('ai.deck.custom'), 'custom'); customBtn.setAttribute('data-i18n', 'ai.deck.custom');
            function updateDeckBtns() {
                fullBtn.style.background = chosenDeckMode === 'full' ? 'linear-gradient(135deg,#8a6c3a,#6a4c2a)' : '#3a2a1f';
                fullBtn.style.color = '#f9eec1';
                presetBtn.style.background = chosenDeckMode === 'preset' ? 'linear-gradient(135deg,#8a4cc0,#6a2ca0)' : '#3a2a1f';
                presetBtn.style.color = '#f9eec1';
                customBtn.style.background = chosenDeckMode === 'custom' ? 'linear-gradient(135deg,#3a7dad,#2a5d8a)' : '#3a2a1f';
                customBtn.style.color = '#f9eec1';
            }
            updateDeckBtns();
            panel.appendChild(deckRow);

            // 预设选择（仅 preset 模式显示）
            const presetSelect = document.createElement('div');
            presetSelect.style.cssText = 'margin:8px 0;max-height:200px;overflow-y:auto';
            let chosenPresetIdx = 0;
            PRESET_DECKS.forEach((preset, idx) => {
                const item = document.createElement('div');
                item.style.cssText = 'background:#3a2a1f;border-radius:12px;padding:8px 12px;margin:4px 0;cursor:pointer;text-align:left;border-left:3px solid transparent';
                item.innerHTML = `<b style="color:#ffaa44">${preset.name}</b><br><span style="font-size:11px;color:#ddcc99">${preset.desc || ''}</span>`;
                item.onclick = () => {
                    chosenPresetIdx = idx;
                    presetSelect.querySelectorAll('div').forEach(d => d.style.borderLeftColor = 'transparent');
                    item.style.borderLeftColor = '#ffaa44';
                };
                if (idx === 0) item.style.borderLeftColor = '#ffaa44';
                presetSelect.appendChild(item);
            });
            presetSelect.style.display = 'none';
            panel.appendChild(presetSelect);
            const origDeckUpdate = updateDeckBtns;
            updateDeckBtns = function() { origDeckUpdate(); presetSelect.style.display = chosenDeckMode === 'preset' ? 'block' : 'none'; };

            // 开始按钮
            const startBtn = document.createElement('button');
            startBtn.type = 'button';
            startBtn.textContent = t('ai.start'); startBtn.setAttribute('data-i18n', 'ai.start');
            startBtn.className = 'mode-btn';
            startBtn.style.cssText = 'cursor:pointer;position:relative;z-index:2;background:linear-gradient(135deg,#3a7d3a,#2c6e2c);color:#f9eec1;text-shadow:0 1px 2px rgba(0,0,0,0.3);margin-top:16px;padding:12px 32px;font-size:16px';
            startBtn.onclick = (e) => {
                e.preventDefault(); e.stopPropagation();
                if (overlay.parentNode) overlay.remove();
                resolve({ playerSide: chosenSide, difficulty: chosenDiff, deckMode: chosenDeckMode, presetIdx: chosenPresetIdx });
            };
            panel.appendChild(startBtn);

            const backBtn = document.createElement('button');
            backBtn.type = 'button';
            backBtn.textContent = t('common.back'); backBtn.setAttribute('data-i18n', 'common.back');
            backBtn.className = 'cancel-btn';
            backBtn.style.cssText = 'margin-top:8px;cursor:pointer;position:relative;z-index:2';
            backBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); if (overlay.parentNode) overlay.remove(); resolve(null); };
            panel.appendChild(backBtn);

            overlay.appendChild(panel);
            document.body.appendChild(overlay);
            overlay.style.zIndex = '1000';
        });
    }

    async function showDeckBuilder(playerLabel, playerIdx) {
        const limits = { 1: 10, 2: 15, 3: 20 };
        const selected = {};
        for (let g of [1,2,3]) selected[g] = new Set();

        const allCards = CARD_LIBRARY;
        const grouped = {};
        for (let g of [1,2,3]) grouped[g] = allCards.filter(c => c.grade === g && !c.token).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));  // 自定义卡组按拼音排序（过滤敌方专属 token）

        return new Promise((resolve) => {
            const overlay = document.createElement('div'); overlay.className = 'deck-builder-overlay';
            overlay.innerHTML = `<div class="deck-builder-panel"></div>`;
            document.body.appendChild(overlay);
            // ESC 返回模式选择（与返回按钮一致）
            let escRemove = null;
            const escBack = () => { if (escRemove) escRemove(); if (overlay.parentNode) overlay.remove(); resolve('back'); };
            escRemove = addEscClose(escBack);
            const panel = overlay.querySelector('.deck-builder-panel');

            // 选卡界面：右键（桌面）/ 长按（手机）查看该卡牌图鉴描述
            // v16.50：统一走 bindCardDetailInspect（含长按后的 click 拦截），在每次 render 的卡牌 chip 上绑定

            function showPresetSelector() {
                const pov = document.createElement('div'); pov.className = 'preset-select-overlay';
                let ph = `<div class="preset-select-panel"><h2>📋 预设卡组</h2>
                <p class="subtitle">点击预设一键填充，之后仍可手动调整</p>`;
                PRESET_DECKS.forEach((preset, idx) => {
                    ph += `<div class="preset-item" data-idx="${idx}">
                        <h3>${preset.name}</h3>
                        <div class="preset-desc">${preset.desc}</div>
                        <div class="preset-grade"><b>1级：</b>${preset.g1.join('、')}</div>
                        <div class="preset-grade"><b>2级：</b>${preset.g2.join('、')}</div>
                        <div class="preset-grade"><b>3级：</b>${preset.g3.join('、')}</div>
                    </div>`;
                });
                ph += `<div style="text-align:center;margin-top:10px"><button class="cancel-btn" id="presetCancel">关闭</button></div></div>`;
                pov.innerHTML = translateText(ph);
                document.body.appendChild(pov);
                // ESC 关闭预设选择器
                let escRemove = null;
                const escClose = () => { if (escRemove) escRemove(); pov.remove(); };
                escRemove = addEscClose(escClose);

                pov.querySelector('#presetCancel').onclick = () => { if (escRemove) escRemove(); pov.remove(); };
                pov.querySelectorAll('.preset-item').forEach(item => {
                    item.onclick = async () => {
                        const idx = parseInt(item.dataset.idx);
                        const preset = PRESET_DECKS[idx];
                        // 当前卡组已有选卡时，先确认覆盖
                        const hasSelection = [1,2,3].some(gg => selected[gg].size > 0);
                        if (hasSelection) {
                            const ok = await showConfirm(trText('当前卡组已有选卡，使用预设将覆盖现有选择，确定继续吗？', 'The current deck has selections; applying a preset will overwrite them. Continue?'));
                            if (!ok) return;
                        }
                        // 填充选定内容
                        for (let g of [1,2,3]) {
                            selected[g].clear();
                            const cardNames = preset['g'+g];
                            for (let name of cardNames) {
                                // 验证卡名存在
                                if (grouped[g].some(c => c.name === name)) {
                                    selected[g].add(name);
                                }
                            }
                            // 如果选超了，只保留前 limits[g] 张（防御：预设数据超限时提示并列出被移除的卡，正常数据不会触发）
                            if (selected[g].size > limits[g]) {
                                const removed = [...selected[g]].slice(limits[g]);
                                const arr = [...selected[g]].slice(0, limits[g]);
                                selected[g] = new Set(arr);
                                showToast(trText('⚠️ 预设卡组 ' + g + ' 级超出上限 ' + limits[g] + ' 张，已自动移除：' + removed.join('、'), '⚠️ Preset deck grade ' + g + ' exceeds the limit of ' + limits[g] + ' cards; removed: ' + removed.join(', ')));
                            }
                        }
                        pov.remove();
                        render();
                    };
                });
            }

            function encodeDeck(name, sel) {
                const data = { v: 1, name: name, g1: [...sel[1]], g2: [...sel[2]], g3: [...sel[3]] };
                return 'DAS1:' + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
            }
            function decodeDeck(code) {
                try {
                    const raw = code.trim().replace(/^DAS1:/, '');
                    const data = JSON.parse(decodeURIComponent(escape(atob(raw))));
                    if (!data || !data.g1 || !data.g2 || !data.g3) throw new Error('格式错误');
                    return data;
                } catch (e) { return null; }
            }
            function getSavedDecks() {
                try { return JSON.parse(localStorage.getItem('das_saved_decks') || '[]'); }
                catch (e) { return []; }
            }
            function saveSavedDecks(arr) {
                localStorage.setItem('das_saved_decks', JSON.stringify(arr));
            }

            function showDeckExportOverlay() {
                const allDone = [1, 2, 3].every(g => (selected[g] || new Set()).size === limits[g]);  // 显式遍历等级1~3，避免依赖 Object.values 顺序
                if (!allDone) { showToast(trText('请先选满卡组再导出', "Fill the deck first before exporting")); return; }
                const pov = document.createElement('div'); pov.className = 'preset-select-overlay';
                let html = `<div class="preset-select-panel deck-io-panel">
                    <h2>📤 导出卡组</h2>
                    <p class="subtitle">为你的卡组取个名字，可保存或分享</p>
                    <input type="text" id="deckExportName" class="deck-name-input" placeholder="输入卡组名称" maxlength="20" />
                    <div class="deck-io-section">
                        <label class="deck-io-label">分享码（可复制发送给好友）</label>
                        <textarea id="deckExportCode" class="deck-io-textarea" readonly rows="3"></textarea>
                        <button class="deck-io-action-btn" id="btnCopyCode">📋 复制分享码</button>
                    </div>
                    <div class="deck-io-section">
                        <label class="deck-io-label">已保存的卡组</label>
                        <div id="savedDeckList" class="saved-deck-list"></div>
                        <button class="deck-io-action-btn save-btn" id="btnSaveDeck">💾 保存到本地</button>
                    </div>
                    <div style="text-align:center;margin-top:10px"><button class="cancel-btn" id="exportClose">关闭</button></div>
                </div>`;
                pov.innerHTML = translateText(html);
                document.body.appendChild(pov);
                // ESC 关闭面板
                let escRemove = null;
                escRemove = addEscClose(() => { if (escRemove) escRemove(); pov.remove(); });

                const nameInput = pov.querySelector('#deckExportName');
                const codeArea = pov.querySelector('#deckExportCode');
                const savedList = pov.querySelector('#savedDeckList');

                function refreshCode() {
                    const name = nameInput.value.trim() || '未命名卡组';
                    codeArea.value = encodeDeck(name, selected);
                }
                nameInput.oninput = refreshCode;
                refreshCode();

                function refreshSavedList() {
                    const decks = getSavedDecks();
                    if (decks.length === 0) {
                        savedList.innerHTML = translateText('<div class="saved-deck-empty">暂无保存的卡组</div>');
                        return;
                    }
                    savedList.innerHTML = decks.map((d, i) => `
                        <div class="saved-deck-item">
                            <span class="saved-deck-name">${d.name}</span>
                            <button class="saved-deck-del" data-idx="${i}" title="${trText('删除', 'Delete')}">✕</button>
                        </div>`).join('');
                    savedList.querySelectorAll('.saved-deck-del').forEach(btn => {
                        btn.onclick = (e) => {
                            e.stopPropagation();
                            const idx = parseInt(btn.dataset.idx);
                            const decks = getSavedDecks();
                            decks.splice(idx, 1);
                            saveSavedDecks(decks);
                            refreshSavedList();
                            showToast(trText('已删除', "Deleted"));
                        };
                    });
                }
                refreshSavedList();

                pov.querySelector('#btnCopyCode').onclick = () => {
                    codeArea.select();
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(codeArea.value)
                                .then(() => showToast(trText('✅ 分享码已复制', "✅ Share code copied")))
                                .catch(() => { if (document.execCommand('copy')) showToast(trText('✅ 分享码已复制', "✅ Share code copied")); else showToast(trText('请手动选择文本复制', "Please copy the text manually")); });
                        } else {
                            if (document.execCommand('copy')) showToast(trText('✅ 分享码已复制', "✅ Share code copied"));
                            else showToast(trText('请手动选择文本复制', "Please copy the text manually"));
                        }
                    } catch (e) {
                        showToast(trText('请手动选择文本复制', "Please copy the text manually"));
                    }
                };

                pov.querySelector('#btnSaveDeck').onclick = () => {
                    const name = nameInput.value.trim() || '未命名卡组';
                    const decks = getSavedDecks();
                    decks.push({ name: name, g1: [...selected[1]], g2: [...selected[2]], g3: [...selected[3]] });
                    saveSavedDecks(decks);
                    refreshSavedList();
                    showToast(trText(`✅ 已保存「${name}」`, `✅ save " ${name} "`));
                };

                pov.querySelector('#exportClose').onclick = () => { if (escRemove) escRemove(); pov.remove(); };
            }

            function showDeckImportOverlay() {
                const pov = document.createElement('div'); pov.className = 'preset-select-overlay';
                let html = `<div class="preset-select-panel deck-io-panel">
                    <h2>📥 导入卡组</h2>
                    <p class="subtitle">粘贴分享码或从已保存的卡组中选择</p>
                    <div class="deck-io-section">
                        <textarea id="deckImportCode" class="deck-io-textarea" placeholder="粘贴分享码（DAS1:开头）" rows="3"></textarea>
                        <button class="deck-io-action-btn" id="btnLoadCode">📥 从分享码导入</button>
                    </div>
                    <div class="deck-io-section">
                        <label class="deck-io-label">已保存的卡组</label>
                        <div id="importSavedList" class="saved-deck-list"></div>
                    </div>
                    <div style="text-align:center;margin-top:10px"><button class="cancel-btn" id="importClose">关闭</button></div>
                </div>`;
                pov.innerHTML = translateText(html);
                document.body.appendChild(pov);
                // ESC 关闭面板
                let escRemove = null;
                escRemove = addEscClose(() => { if (escRemove) escRemove(); pov.remove(); });

                const codeArea = pov.querySelector('#deckImportCode');
                const importList = pov.querySelector('#importSavedList');

                function applyDeck(data) {
                    // 未识别卡名收集（旧版分享码可能包含已删除/改名的卡，逐张跳过并提示）
                    const unknownNames = [];
                    for (let g of [1, 2, 3]) {
                        selected[g].clear();
                        const names = data['g' + g] || [];
                        for (let name of names) {
                            if (grouped[g].some(c => c.name === name)) {
                                selected[g].add(name);
                            } else {
                                unknownNames.push(name);
                            }
                        }
                        if (selected[g].size > limits[g]) {
                            // 防御：导入分享码超限时截断，并提示被移除的具体卡名（版本差异导致的超限）
                            const removed = [...selected[g]].slice(limits[g]);
                            const arr = [...selected[g]].slice(0, limits[g]);
                            selected[g] = new Set(arr);
                            showToast(trText('⚠️ 导入的卡组 ' + g + ' 级超出上限 ' + limits[g] + ' 张，已自动移除：' + removed.join('、'), '⚠️ The imported deck exceeds the ' + g + '-grade limit of ' + limits[g] + '; removed: ' + removed.join(', ')));
                        }
                    }
                    // 未识别卡名提示
                    if (unknownNames.length > 0) {
                        const uniq = [...new Set(unknownNames)];
                        showToast(trText('⚠️ 以下卡名未识别，已跳过：' + uniq.join('、'), '⚠️ Unrecognized card names skipped: ' + uniq.join(', ')));
                    }
                    pov.remove();
                    render();
                    showToast(trText(`✅ 已导入「${data.name || '卡组'}」`, `✅ import " ${data.name || '卡组'} "`));
                }

                pov.querySelector('#btnLoadCode').onclick = () => {
                    const code = codeArea.value.trim();
                    if (!code) { showToast(trText('请粘贴分享码', "Paste the share code")); return; }
                    const data = decodeDeck(code);
                    if (!data) { showToast(trText('❌ 分享码格式错误', "❌ Invalid share code format")); return; }
                    applyDeck(data);
                };

                function refreshImportList() {
                    const decks = getSavedDecks();
                    if (decks.length === 0) {
                        importList.innerHTML = translateText('<div class="saved-deck-empty">暂无保存的卡组</div>');
                        return;
                    }
                    importList.innerHTML = decks.map((d, i) => `
                        <div class="saved-deck-item clickable" data-idx="${i}">
                            <span class="saved-deck-name">${d.name}</span>
                            <button class="saved-deck-del" data-idx="${i}" title="${trText('删除', 'Delete')}">✕</button>
                        </div>`).join('');
                    importList.querySelectorAll('.saved-deck-item.clickable').forEach(item => {
                        item.onclick = (e) => {
                            if (e.target.classList.contains('saved-deck-del')) return;
                            const idx = parseInt(item.dataset.idx);
                            const decks = getSavedDecks();
                            applyDeck(decks[idx]);
                        };
                    });
                    importList.querySelectorAll('.saved-deck-del').forEach(btn => {
                        btn.onclick = (e) => {
                            e.stopPropagation();
                            const idx = parseInt(btn.dataset.idx);
                            const decks = getSavedDecks();
                            decks.splice(idx, 1);
                            saveSavedDecks(decks);
                            refreshImportList();
                            showToast(trText('已删除', "Deleted"));
                        };
                    });
                }
                refreshImportList();

                pov.querySelector('#importClose').onclick = () => { if (escRemove) escRemove(); pov.remove(); };
            }

            function render() {
                let html = translateText(`<h2>${playerLabel} — 自定义卡组</h2>
                <p class="subtitle">1级选${limits[1]}张 (各1张拷贝) | 2级选${limits[2]}张 (各2张拷贝) | 3级选${limits[3]}张 (各3张拷贝) — 共100张</p>
                <p class="detail-hint-inline">💡 右键 / 长按任意卡牌，查看完整机制</p>
                <div class="deck-top-bar"><button class="deck-preset-btn" id="btnPreset">📋 预设</button><button class="deck-io-btn" id="btnImport">📥 导入</button><button class="deck-io-btn" id="btnExport">📤 导出</button><button class="cancel-btn deck-back-btn" id="btnBack">↩️ 返回</button></div>`);
                for (let g of [1,2,3]) {
                    const selCount = selected[g].size;
                    const target = limits[g];
                    const done = selCount === target;
                    html += `<div class="deck-grade-row">
                        <div class="deck-grade-label g${g}">${g}级</div>
                        <div class="deck-card-grid">`;
                    for (let card of grouped[g]) {
                        const isSel = selected[g].has(card.name);
                        html += translateText(`<div class="deck-card-chip${isSel ? ' selected' : ''}" data-card="${card.name}" data-grade="${g}">
                            <div class="chip-name">${card.name}</div>
                            <div class="chip-info">💰${card.cost} ❤️${card.life} ${displayDmgType(card)}${card.dmgValue} 📏${card.range} 🏃${card.speed}${card.extraAttacks ? ' ⚔️×' + (1 + card.extraAttacks) : ''}</div>
                        </div>`);
                    }
                    html += `</div><span class="deck-counter${done ? ' done' : ''}">${selCount}/${target}${done ? ' ✓' : ''}</span></div>`;
                }
                const allDone = [1, 2, 3].every(g => (selected[g] || new Set()).size === limits[g]);  // 显式遍历等级1~3，避免依赖 Object.values 顺序
                html += `<div class="deck-confirm-bar"><button class="deck-confirm-btn" id="deckConfirm"${allDone ? '' : ' disabled'}>✅ 确认卡组</button></div>`;
                panel.innerHTML = html;

                panel.querySelectorAll('.deck-card-chip').forEach(chip => {
                    chip.onclick = () => {
                        const name = chip.dataset.card;
                        const grade = parseInt(chip.dataset.grade);
                        if (selected[grade].has(name)) {
                            selected[grade].delete(name);
                        } else {
                            if (selected[grade].size >= limits[grade]) {
                                showToast(trText(`${grade}级已达上限${limits[grade]}张！`, `${grade} -level reaches cap ${limits[grade]} !`));
                                return;
                            }
                            selected[grade].add(name);
                        }
                        render();
                    };
                    bindCardDetailInspect(chip, () => CARD_LIBRARY.find(c => c.name === chip.dataset.card) || null);
                });
                // 预设卡组按钮
                const presetBtn = panel.querySelector('#btnPreset');
                if (presetBtn) {
                    presetBtn.onclick = () => showPresetSelector();
                }
                // 返回按钮
                const backBtn = panel.querySelector('#btnBack');
                if (backBtn) {
                    backBtn.onclick = () => {
                        overlay.remove();
                        resolve('back');
                    };
                }
                // 导入按钮
                const importBtn = panel.querySelector('#btnImport');
                if (importBtn) {
                    importBtn.onclick = () => showDeckImportOverlay();
                }
                // 导出按钮
                const exportBtn = panel.querySelector('#btnExport');
                if (exportBtn) {
                    exportBtn.onclick = () => showDeckExportOverlay();
                }
                const confirmBtn = panel.querySelector('#deckConfirm');
                if (confirmBtn && allDone) {
                    confirmBtn.onclick = () => {
                        const allNames = Object.values(selected).flatMap(s => [...s]);
                        overlay.remove();
                        resolve(allNames);
                    };
                }
            }
            render();
        });
    }

    async function resetGame(p0Cards = null, p1Cards = null, p0Equipments = null, p1Equipments = null, opts = null) {
        // v17.66：重开对局时若猎人亡语正在等待点选，先中止（解析为「不杀」），避免死亡链永久挂起
        if (typeof abortHunterExecute === 'function') abortHunterExecute();
        // 新手教程进行中：拦截重新开局（教程初始化自身的 resetGame 调用时 tutorialState 尚未激活，不受影响）
        if (tutorialState && tutorialState.active) {
            showToast(trText('🎓 教程进行中，请先完成或退出教程', "🎓 Tutorial in progress, finish or exit it first"));
            return;
        }
        gameEndFinalized = false; // 兜底：新对局重置游戏结束收尾防重入标志
        nextUnitId = 1;
        if (typeof resetAssistTracking === 'function') resetAssistTracking();  // v16.90：清空上一局助攻事件/名称缓存
        // v16.80：重开对局时解除巫师转嫁等待（旧对局若停在选目标状态，performAttack 会永久挂起）
        if (typeof abortWizardTransfer === 'function') { try { abortWizardTransfer(); } catch (e) {} }
        // 全卡池模式（p0Cards/p1Cards 均为 null，即双方无自定义卡组）：双方共用一套卡池（同一 deck 引用）
        // 弃牌/爆牌/死亡回牌回到公共池，双方从同一池抽牌，卡牌资源互相竞争；预牌堆各自独立
        let p0, p1;
        if (opts?.mode === 'roguelike' && opts.preparedDecks) {
            [p0, p1] = opts.preparedDecks;
        } else if (p0Cards === null && p1Cards === null) {
            const shared = initSharedPool();
            p0 = { deck: shared.deck, hand: shared.hands[0], prepool: shared.prepools[0] };
            p1 = { deck: shared.deck, hand: shared.hands[1], prepool: shared.prepools[1] };
        } else {
            p0 = initPlayerDeck(p0Cards);
            p1 = initPlayerDeck(p1Cards);
        }
        gameState = {
            mode: (opts && opts.mode) || null,   // endless / roguelike 使用单人模式专属规则
            ...(opts?.mode === 'roguelike' && { shuffleSeed: opts.shuffleSeed }),
            ...(opts?.mode === 'roguelike' && { roguelikeEnrageLayers: 0, roguelikeEnrageWarningRound: 0 }),
            turn: 0,
            isTestMode: false,   // 新对局重置测试模式污染标志
            confirmSkip: { discard: false, pop: false },   // v17.65：新对局重置「本局不再提示」
            players: [
                { hp: opts?.playerHp ?? 10, maxHp: 10, mana: 3, ...p0, handMax: 6, manaMax: 15 },
                { hp: opts?.enemyHp ?? 10, maxHp: opts?.enemyHp ?? 10, mana: opts?.enemyMana ?? 3, ...p1, handMax: 6, manaMax: 15 }
            ],
            units: [],
            selectedCardIdx: -1,
            selectedUnitId: null,
            awaitingSkillTarget: false,
            skillCasterId: null,
            skillType: null,
            declarativeSkillName: null,
            declarativeSelectMode: null,
            declarativeSelected: [],
            declarativeMaxSelect: 1,
            declarativeRange: 0,
            declarativeToggle: false,
            declarativeConfirmButton: false,
            declarativeStep: 1,
            declarativeFirstTarget: null,
            declarativeGridRow: null,
            declarativeGridCol: null,
            declarativeGridFilter: "any",
            declarativeWitchReduce: 0,
            declarativeZhanYueChoice: 0,
            isModalOpen: false,
            dualswordDelayedAttacks: [],
            dualswordAOEHighlight: null,
            attackedEnemyIds: [],
            kingDamagedCount: {0: false, 1: false},
            kingCostMod: {0: 0, 1: 0},
            zhanYueMarkedEnemyIds: [],
            shaLinBoundCells: [],
            hephaestusBlocks: [],
            mineCells: [],       // {row, col, side, ownerId, ready} 雷兵地雷
            phoenixPending: [],  // 凤凰座涅槃待复活记录（resetGame 重建需含，避免 game-state.js 初始缺漏）
            kissMarks: [],       // 色欲者·邪吻标记（resetGame 重建，供 lustKiss/lustFlatter 判定）
            flatter: [],         // 色欲者·谄媚登记（resetGame 重建）
            nerdJamPending: {0: false, 1: false},
            sideTurnCount: {0: 0, 1: 0},   // v16.30：补齐（涅墨西斯因果狙击按「我方回合数」计时，缺字段会依赖懒初始化）
            nemesisSnipes: [],             // v16.30：补齐（因果狙击锁定列表）
            deathRoundActive: false,       // v16.30：补齐（>=25 大回合开放投降/求和的 UI 标志）
            // v16.43：终局/僵局宽限状态（与 game-state.js 初始状态保持一致）
            deathRoundNoProgressRounds: 0,
            stalemateBlockedRounds: 0,
            endgameWarning: null,
            _deathRoundPrevHp: null,
            plagueCardIdx: -1,
            plagueCasterSide: null,
            killStreakMap: {},
            matchEvents: [],
            assistEvents: [],  // v16.90：助攻事件（{turn,type,sourceId,targetId}，startTurn 清理 5 小回合前）
            matchStats: {
                turnCount: 0,
                startTime: 0,
                totalDamage: {0: 0, 1: 0},
                unitsKilled: {0: 0, 1: 0},
                cardsPlayed: {0: 0, 1: 0},
                skillsUsed: {0: 0, 1: 0},
                unitsLost: {0: 0, 1: 0},
                baseDamage: {0: 0, 1: 0},
                comboCount: {0: 0, 1: 0},
                unitKills: {},  // 单位名 -> {count, side}
                unitAssists: {}, // v16.90：单位助攻数（阵营|卡名 -> {count, side, name}）
                unitDamage: {}, // 单位名 -> {damage, side}
                tacticalEvents: {}, // tactic类型 -> {count, side}
                // ===== 多维度真实水平计分（v5.6）=====
                // 与 game-state.js 初始 matchStats 保持一致（缺失会导致 updateMatchStats 访问 undefined 抛错，中断 startTurn/技能/击杀流程）
                energySpent: {0: 0, 1: 0},     // 效率：实际消耗费用（出牌+护盾+技能+装备）
                energyGained: {0: 0, 1: 0},    // 效率：回合加费累计（总可用费用）
                shieldAbsorbed: {0: 0, 1: 0},  // 操作：护盾成功吸收伤害总量
                controlApplied: {0: 0, 1: 0},  // 策略：成功施加控制（眩晕/定身/沉默等）次数
                tauntEffective: {0: 0, 1: 0},  // 策略：显眼包嘲讽迫使敌方改目标次数
                comebackKills: {0: 0, 1: 0},   // 竞技：城池≤30%血时击杀数（翻盘反杀）
                comebackDefends: {0: 0, 1: 0}, // 竞技：城池≤30%血时被攻击仍存活次数（残血坚守）
                // ===== v19.1~v19.3 体验层（只做记账/展示，不参与任何结算）=====
                // v19.5：补齐与 game-state.js 初始 matchStats 一致的体验层字段（重新开局后首杀/斩杀/连杀/个人时刻从零记账）。
                firstBloodDone: false,           // 整局首杀防重入
                firstBlood: null,                // {side, name}
                executes: {0: 0, 1: 0},          // 斩杀线预判命中且实际死亡
                maxKillStreak: {0: 0, 1: 0},     // 个人时刻：单局最高连杀
                maxKillStreakName: {0: '', 1: ''},
                minEnemyBaseHp: {0: 0, 1: 0},    // 个人时刻：本局曾把对方城池压到的最低生命（0=尚未记录）
                // ===== v19.6 成就记账（与 game-state.js 初始一致）=====
                turnKills: {0: 0, 1: 0},
                enemyAtTurnStart: {0: 0, 1: 0},
                damageTaken: {0: 0, 1: 0},
            },
            // ── 装备系统状态 ──
            equipmentShop: {0: p0Equipments || [], 1: p1Equipments || []},
            awaitingEquipmentTarget: false,
            equipmentBuyerSide: null,
            equipmentPendingId: null,
            awaitingGlide: false,
            glideUnitId: null,
            awaitingMirrorAttack: false,
            mirrorAttackUnitId: null,
            awaitingDualswordAttack: false,
            dualswordAttackUnitId: null,
            // v16.80：巫师「转嫁」选目标（确认转移后高亮敌方单位，直接在地图上点击）
            awaitingWizardTransfer: false,
            awaitingHunterExecute: false,   // v17.66：猎人亡语棋盘点选
            hunterExecuteUnitId: null,
            hunterExecuteCol: null,
            wizardTransferUnitId: null,
            assimilatorHp: {0: 0, 1: 0},
            assimilatorMaxHp: {0: 0, 1: 0},
        };
        lastDamageDealer = null;
        if (gameState.mode === 'roguelike') athenaAegis = { side: -1, unitId: null, active: false, hit: false };
        infiniteManaEnabled = false;
        // 单人无限模式：玩家（蓝方，固定先手）预牌堆从 3 张补到 4 张
        if (gameState.mode === 'endless') {
            while (gameState.players[0].prepool.length < 4 && gameState.players[0].deck.length > 0) gameState.players[0].prepool.push(gameState.players[0].deck.shift());
            addLog(trText('🧟 单人无限模式：自定义卡组、预牌堆 4 张（每回合选 2）、每回合 +2 费、敌城每回合刷龙兵、无回合上限。摧毁敌方本体即胜利！', '🧟 Endless mode: custom deck, 4 pre-cards (pick 2 each turn), +2 mana each turn, enemy castle spawns Dragon Soldiers, no turn limit. Destroy the enemy base to win!'));
        }
        aiGameId++; aiActing = false; // 重置 AI 执行状态，防止旧回合继续
        // 重新开局：清空界面日志（避免上一局内容残留）
        const _resetLogEl = document.getElementById('log');
        if (_resetLogEl) _resetLogEl.innerHTML = '';
        if (gameState.matchEvents) gameState.matchEvents.length = 0;
        addLog(gameState.mode === 'roguelike'
            ? `=== 本层开始！蓝方初始 3 费，红方初始 ${gameState.players[1].mana} 费 ===`
            : trText("=== 游戏开始！双方初始各3费，费用上限15 ===", '=== Game Start! Both sides start with 3 mana, cap 15 ==='));
        await startTurn(0);
        renderUI();
    }
