// File: network.js
// ========== 远程联机网络层（PeerJS P2P · 主机权威） ==========
// 主机（房主）：运行全部游戏逻辑，操作后推送状态快照；客机：渲染状态 + 发送操作指令。
// 协议消息：init(开局快照) / action(客机操作指令) / state(主机快照+日志) / prompt+answer(远程弹窗) / bye(断开)

    let networkState = null;        // { role:'host'|'guest', conn, hostSide, logBuffer, pendingPrompts, roomId, peer }

    // ===== 联机自定义卡组：等待室/房间配置回调与标志 =====
    let networkInitReceived = false; // 客机是否已收到开局快照（init）
    let networkOnRoomInfo = null;    // 客机收到房间配置（roomInfo：deckMode/hostSide）
    let networkOnGameStart = null;   // 客机收到开局快照（init）
    let networkOnDeckState = null;   // 客机收到卡组状态广播（deckState）
    let networkOnDeckReady = null;   // 主机收到客机卡组已确定（deckReady(deck)）
    let networkOnDeckCancel = null;  // 主机收到客机取消确定（deckCancel）
    let networkPromptSide = null;   // 弹窗决策方覆盖（防御弹窗用），null=按 gameState.turn
    let networkDirty = false;
    let networkPollTimer = null;
    let networkHostModalOpen = false;   // 主机弹窗/选目标中（客机据此禁止操作，防状态冲突）
    let networkPushRetryTimer = null;   // 技能执行中延迟推送快照的重试定时器
    let _lastSyncReqAt = 0;             // v19.15：客机请求主机补发快照的节流
    let _networkFocusHandler = null;    // v19.15：窗口重新聚焦/回到前台时补同步
    let _networkVisHandler = null;
    let networkEndedCleanly = false;    // 游戏正常结束标志（结算后再断开；期间忽略 conn close 断线流程）
    let networkOnDisconnect = null; // 断线回调（main.js 注入，返回模式选择）

    const NETWORK_PREFIX = 'das-101-';
    const PEERJS_CDN = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
    let peerJSPromise = null;       // 按需加载 PeerJS 的 Promise（缓存，避免重复注入）

    // ===== 自建 PeerJS 信令服务器配置（v8.7；v16.66 改为经 Nginx /peerjs/ 反代 + 服务端 key）=====
    // 官方云 PeerServer（0.peerjs.com）已停止服务；HTTPS 部署后经 nginx 反代 WSS 访问：
    // 客户端连接 wss://darkagesaga.com/peerjs/（443 有 SSL 证书，无混合内容拦截；nginx 将 /peerjs/ 反代到本机 peerjs-server 的 WebSocket）。
    // ★ PeerJS 客户端会把 path 规范化为以 '/' 结尾；HTTP 取 ID = {path}{key}/id，WS = {path}peerjs?key={key}。
    //   服务端 path='/'：HTTP /:key/id、WS /peerjs（查询参数 key 必须与 --key 一致）。
    //   Nginx 用 `location /peerjs/ { proxy_pass http://127.0.0.1:9000/; }` 去掉 /peerjs/ 前缀：
    //   /peerjs/<key>/id → /<key>/id，/peerjs/peerjs → /peerjs；旧 `location /peerjs` 保留用于 /peerjs/id 探活。
    //   服务器要求：peerjs-server 运行于 127.0.0.1:9000 且 --key 与下方一致（见 server/deploy_peerjs_server.sh 与 server/nginx_peerjs_wss.conf）。
    // peerjs-server 只做信令（交换 WebRTC SDP/ICE）；对称 NAT（如 Wi-Fi↔4G）P2P 打洞失败时，由 TURN 中继保证连通。
    const PEERJS_SERVER_HOST = 'darkagesaga.com';
    const PEERJS_SERVER_PORT = 443;
    const PEERJS_SERVER_PATH = '/peerjs/';   // v16.66：经 Nginx /peerjs/ 反代（必须保留末尾斜杠）
    const PEERJS_SERVER_SECURE = true;  // wss://（HTTPS 页面；http 页面同样允许发起 wss 连接）
    // v16.66：服务端 --key（客户端必须一致）。该值会出现在公开 JS 中，仅用于 PeerServer 路由/校验，不是秘密。
    const PEERJS_SERVER_KEY = 'peerjs_xstuc3';
    // ── ICE 服务器（v16.84 按生产环境实测重写）──
    // 2026-10 实测（https://darkagesaga.com）：
    //  · 自建 coturn（3478）**UDP 与 TCP 都可用**：域名直连 255ms 就拿到 relay 候选，TCP 约 1s；
    //  · 原配置里 4 条免费公共 TURN（openrelay.metered.ca / freeturn.net）**全部失效**——
    //    每次连接 ICE 收集被它们拖到 20s+ 仍未结束，移动网络下更慢，表现就是「一直卡在连接中」；
    //  · stun.qq.com 无响应、stun.aliyun.com 不回 srflx，同样只制造等待。
    // 结论：只保留「自建 STUN/TURN（UDP + TCP）」+ 1 个海外 STUN 兜底（自建服务器不可达时仍可 P2P）。
    // TURN 走 TCP 很关键：部分手机运营商封锁 UDP 3478，只有 TCP 才能拿到 relay 候选。
    const PEERJS_ICE_STUN = [
        { urls: 'stun:darkagesaga.com:3478' },
        { urls: 'stun:stun.l.google.com:19302' }
    ];
    // 公开仓库版：TURN 账号/密码属于私密凭据，已从本仓库移除（只保留 STUN；直连打洞成功即可联机）。
    // 需要 TURN 中继（对称 NAT / 运营商封 UDP）时，请在你的部署环境里填入自己的 coturn 账号密码。
    const PEERJS_ICE_TURN = [
        // { urls: 'turn:你的TURN域名:3478', username: '你的TURN用户名', credential: '你的TURN密码' },
        // { urls: 'turn:你的TURN域名:3478?transport=tcp', username: '你的TURN用户名', credential: '你的TURN密码' }
    ];
    // icePolicy='relay'：强制中继（对称 NAT 下绕过注定失败的直连尝试，由下一阶段的中继传输兜底）
    function peerJSConfig(icePolicy) {
        const config = { iceServers: PEERJS_ICE_STUN.concat(PEERJS_ICE_TURN) };
        if (icePolicy === 'relay') config.iceTransportPolicy = 'relay';
        return config;
    }
    function peerJSOptions(icePolicy) {
        return {
            host: PEERJS_SERVER_HOST,
            port: PEERJS_SERVER_PORT,
            path: PEERJS_SERVER_PATH,
            secure: PEERJS_SERVER_SECURE,
            key: PEERJS_SERVER_KEY,
            config: peerJSConfig(icePolicy),
            debug: 1
        };
    }

    // PeerJS 已由 index.html 本地加载（js/peerjs.min.js）：此处只做兜底——若 Peer 未定义再从 CDN 注入
    function loadPeerJS(timeoutMs = 15000) {
        if (typeof Peer !== 'undefined') return Promise.resolve(true);
        if (peerJSPromise) return peerJSPromise;
        peerJSPromise = new Promise((resolve) => {
            const s = document.createElement('script');
            s.src = PEERJS_CDN;
            s.async = true;
            let settled = false;
            const done = (ok) => { if (!settled) { settled = true; if (!ok) peerJSPromise = null; resolve(ok); } };  // 失败不缓存，允许下次重试
            s.onload = () => done(typeof Peer !== 'undefined');
            s.onerror = () => done(false);
            setTimeout(() => done(typeof Peer !== 'undefined'), timeoutMs); // 超时兜底（不阻塞等待）
            document.head.appendChild(s);
        });
        return peerJSPromise;
    }

    function networkActive() { return !!networkState && !!networkState.conn; }
    function networkIsHost() { return !!networkState && networkState.role === 'host'; }
    function networkIsGuest() { return !!networkState && networkState.role === 'guest'; }
    function networkGuestSide() { return networkState ? 1 - networkState.hostSide : -1; }
    function networkMySide() { return networkIsHost() ? networkState.hostSide : networkGuestSide(); }
    // 当前是否轮到远程玩家（客机）操作 → 用于本地操作入口拦截
    function networkIsRemoteTurn() {
        return networkActive() && !!gameState && gameState.turn === networkGuestSide();
    }
    // 入口闸门：返回 'local'（本地执行）| 'forward'（客机转发指令）| 'block'（非自己回合只读 / 主机弹窗中禁止操作）
    function networkGate() {
        if (networkReplaying) return 'local';  // 主机重放客机指令时本地执行（绕过回合拦截）
        if (!networkActive()) return 'local';
        // 主机弹窗/选目标中：客机端禁止发送任何指令，避免状态冲突（客机本地 isModalOpen 无法感知主机弹窗）。
        // 例外：客机本地正在技能选目标（awaitingSkillTarget）时必须放行——客机激活技能会转发给主机重放，
        // 主机进入选目标后快照 hm=true 回传，若此处 block，客机将既不能选目标（cellClick 被吞）也不能取消（cancelSkill 被吞）导致卡死。
        if (networkIsGuest() && networkHostModalOpen && !(gameState && gameState.awaitingSkillTarget)) {
            networkRequestSync();  // v19.15：可能是主机弹窗关闭后 hm 未及时更新，请求补发快照
            return 'block';
        }
        if (gameState.turn !== networkMySide()) {
            networkRequestSync();  // v19.15：可能是回合切换快照滞后/后台限频，请求补发
            return 'block';
        }
        return networkIsGuest() ? 'forward' : 'local';
    }
    // v17.69：联机「等待玩家选择」期间各状态只放行必要指令
    // 客机侧：不被快照 hm=true 的统一拦截吞掉（滑步/镜中人/双剑此前会因此卡死）
    // 主机侧：同一张表做指令白名单，防止并发操作在结算中途插入
    const NETWORK_PENDING_ACTIONS = {
        skill: ['cellClick', 'unitClick', 'confirmSkill', 'cancelSkill'],
        glide: ['cellClick', 'skipGlide'],
        mirror: ['cellClick', 'cancelMirrorAttack'],
        dualsword: ['cellClick', 'unitClick', 'cancelDualswordAttack'],
        equip: ['unitClick', 'cancelEquip'],
        wizard: ['unitClick', 'cancelWizardTransfer'],
        hunter: ['unitClick', 'cancelHunterExecute'],
    };
    function networkPendingAllows(actionType) {
        if (!actionType || !gameState || typeof getPendingChoiceState !== 'function') return false;
        const pending = getPendingChoiceState();
        if (!pending) return false;
        return (NETWORK_PENDING_ACTIONS[pending.key] || []).indexOf(actionType) !== -1;
    }

    // v19.15：主机状态签名——主机 200ms 轮询时即使 networkDirty=false，只要回合/弹窗锁/待选状态/血量变化
    // 也补推一次快照。修复「主机弹窗关闭后没触发 renderUI/markDirty，客机 networkHostModalOpen 一直 true，
    // 表现为点牌没反应，拖动窗口/乱点一会才恢复」。
    function networkHostStateSig() {
        if (!gameState) return '';
        const g = gameState;
        const flags = [
            g.turn,
            g.isModalOpen ? 1 : 0,
            g.awaitingSkillTarget ? 1 : 0,
            g.awaitingGlide ? 1 : 0,
            g.awaitingMirrorAttack ? 1 : 0,
            g.awaitingDualswordAttack ? 1 : 0,
            g.awaitingEquipmentTarget ? 1 : 0,
            g.awaitingWizardTransfer ? 1 : 0,
            g.awaitingHunterExecute ? 1 : 0
        ].join(',');
        const hp = g.players ? `${g.players[0] ? g.players[0].hp : '?'}:${g.players[1] ? g.players[1].hp : '?'}` : '';
        const stats = g.matchStats ? `${g.matchStats.turnCount || 0}:${g.matchStats.unitsKilled ? (g.matchStats.unitsKilled[0] || 0) + (g.matchStats.unitsKilled[1] || 0) : 0}` : '';
        return `${flags}|${hp}|${stats}|${(g.units || []).length}`;
    }
    // v19.15：客机主动请求主机补发一份快照（1s 节流；仅联机客机、连接可用时）
    function networkRequestSync(force) {
        if (!networkIsGuest() || !networkState || !networkState.conn || !networkState.conn.open) return false;
        const now = Date.now();
        if (!force && now - _lastSyncReqAt < 1000) return false;
        _lastSyncReqAt = now;
        try { networkState.conn.send({ t: 'syncReq' }); } catch (e) { return false; }
        return true;
    }
    // v19.15：窗口重新聚焦/切回前台时补同步——后台标签页的 40ms push/300ms poll 会被浏览器限频，
    // 回到前台立即让主机补发最新快照（客机）或主动推一次（主机）。
    function networkAttachFocusSync() {
        if (_networkFocusHandler) return;
        _networkFocusHandler = () => {
            if (!networkActive()) return;
            if (networkIsGuest()) networkRequestSync(true);
            else if (networkIsHost()) { networkMarkDirty(); networkPushState(); }
        };
        _networkVisHandler = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') _networkFocusHandler();
        };
        try { window.addEventListener('focus', _networkFocusHandler); } catch (e) {}
        try { window.addEventListener('pageshow', _networkFocusHandler); } catch (e) {}
        try { document.addEventListener('visibilitychange', _networkVisHandler); } catch (e) {}
    }
    function networkDetachFocusSync() {
        try { if (_networkFocusHandler) window.removeEventListener('focus', _networkFocusHandler); } catch (e) {}
        try { if (_networkFocusHandler) window.removeEventListener('pageshow', _networkFocusHandler); } catch (e) {}
        try { if (_networkVisHandler) document.removeEventListener('visibilitychange', _networkVisHandler); } catch (e) {}
        _networkFocusHandler = null;
        _networkVisHandler = null;
    }

    // v19.1：等待态反馈节流——同一文案 1 秒内只提示一次，避免连点刷屏。
    let _networkWaitToastAt = 0;
    function networkWaitFeedback(msg) {
        const now = Date.now();
        if (now - _networkWaitToastAt < 1000) return;
        _networkWaitToastAt = now;
        showLocalToast(msg, 1400);
    }
    // 主机把「指令未执行」回传给客机（仅 fx 消息，不进入快照/战报；1 秒节流防刷屏）
    let _lastNotifyGuestAt = 0;
    function networkNotifyGuest(msg) {
        if (!networkIsHost() || !networkState || !networkState.conn || !networkState.conn.open) return;
        const now = Date.now();
        if (now - _lastNotifyGuestAt < 1000) return;
        _lastNotifyGuestAt = now;
        try { networkState.conn.send({ t: 'fx', fn: 'toast', args: [msg, 1400] }); } catch (e) {}
    }

    // 入口便捷封装：需要网络处理时发送指令并返回 true（调用方直接 return）
    function networkForward(action) {
        // 联机：等待对方决策弹窗（护盾抗伤/血舞抵挡等防御转发）期间，锁定本端操作，防止并发操作
        if (gameState && gameState.isModalOpen) {
            // v19.1：客机主动操作被弹窗锁挡住时给一句解释（系统自动结算不提示）
            if (networkIsGuest() && action) networkWaitFeedback('⏳ 弹窗处理中，请先完成当前选择');
            return true;
        }
        // v17.69：客机正在选择目标/格子时，只放行该选择需要的指令（不被主机 hm 快照拦截吞掉），其余一律忽略
        if (networkIsGuest() && gameState && gameState.turn === networkMySide() && action
            && typeof getPendingChoiceState === 'function' && getPendingChoiceState()) {
            if (networkPendingAllows(action.type)) networkSendAction(action);
            else networkWaitFeedback('⏳ 请先完成当前选择（技能/滑步/装备目标）');
            return true;
        }
        // v16.80：客机巫师转嫁已改「高亮 + 地图点击」，主机随后持有 awaitingWizardTransfer；
        // 快照 hm=true 会触发下方 networkGate 的统一拦截，此处只放行「点单位选目标 / 取消转嫁」两条后续操作。
        if (networkIsGuest() && gameState && gameState.turn === networkMySide() && gameState.awaitingWizardTransfer
            && action && (action.type === 'unitClick' || action.type === 'cancelWizardTransfer')) {
            networkSendAction(action);
            return true;
        }
        // v16.75：客机装备购买已由本地商店面板选择装备，主机随后进入 awaitingEquipmentTarget；
        // 快照 hm=true 会触发下方 networkGate 的统一拦截，此处只放行「点单位穿戴 / 取消装备」两条后续操作。
        if (networkIsGuest() && gameState && gameState.turn === networkMySide() && gameState.awaitingEquipmentTarget
            && action && (action.type === 'unitClick' || action.type === 'cancelEquip')) {
            networkSendAction(action);
            return true;
        }
        const ng = networkGate();
        if (ng === 'block') {
            // v19.1：客机自己回合却被主机弹窗/决策标志(hm)挡住时，任何主动操作都给一条节流反馈
            // （非自己回合的只读忽略仍静默，手牌入口另有 toast）
            if (networkIsGuest() && gameState && gameState.turn === networkMySide() && action) {
                networkWaitFeedback('⏳ 对方决策/结算中，请稍候');
            }
            return true;  // 非自己回合：只读忽略
        }
        if (ng === 'forward') { networkSendAction(action); return true; }
        return false;
    }
    // 弹窗转发条件：仅主机端执行转发，且决策方是远程玩家（客机）
    function networkShouldForwardPrompt(decisionSide) {
        return networkIsHost() && networkActive() && decisionSide === networkGuestSide();
    }

    // ========== 状态快照 ==========
    // 卡对象精简：手牌/牌堆/预牌堆的卡只传动态字段（其余由 CARD_LIBRARY 本地恢复），大幅减小快照体积
    function networkSlimCard(card) {
        return { n: card.name, d: !!card.disabled, db: card.disabledBy || null, dt: card.disabledTurns || 0 };
    }
    function networkRestoreCard(slim) {
        if (!slim || typeof slim !== 'object') return slim;
        const def = CARD_LIBRARY.find(c => c.name === slim.n);
        const card = def ? { ...def } : { name: slim.n || '?', cost: 0, life: 1, dmgType: '⚔️', dmgValue: 0, range: 1, speed: 1, grade: 3, passive: '' };
        card.disabled = !!slim.d;
        card.disabledBy = slim.db || null;
        card.disabledTurns = slim.dt || 0;
        return card;
    }
    function networkSerializeState() {
        return JSON.stringify(
            // hm：主机弹窗/选目标标志（客机据此禁用操作；isModalOpen 本身不跨端同步）
            { g: gameState, ldd: lastDamageDealer, im: infiniteManaEnabled, hm: !!(gameState.isModalOpen || gameState.awaitingSkillTarget || gameState.awaitingGlide || gameState.awaitingMirrorAttack || gameState.awaitingDualswordAttack || gameState.awaitingEquipmentTarget || gameState.awaitingWizardTransfer || gameState.awaitingHunterExecute) },
            (key, value) => {
                if (key === 'hand' || key === 'deck' || key === 'prepool') {
                    return (value || []).map(networkSlimCard);
                }
                if (key === 'matchEvents') return [];  // 复盘事件仅主机需要，剔除
                if (key === 'isModalOpen') return false;  // 弹窗互斥锁是本地 UI 状态，跨端同步会挡住对方端弹窗（如巫师转移选择）
                return value;
            }
        );
    }
    function networkApplyState(json, logs, effects) {
        try {
            const data = JSON.parse(json, (key, value) => {
                if (key === 'hand' || key === 'deck' || key === 'prepool') {
                    return (value || []).map(networkRestoreCard);
                }
                return value;
            });
            // 快照序列化强制 isModalOpen=false，需保留客机本地弹窗锁（防御弹窗显示期间不被快照清掉）
            const localModalOpen = !!(gameState && gameState.isModalOpen);
            // v18.99：保留客机本地选中态（选牌/选单位）。快照整包覆盖曾把客机刚选的手牌清成 -1
            // （主机在结算客机动作/回合开始期间每次 renderUI 都推快照），导致点格转发 cardIdx=-1 静默放不了牌。
            const prevSelCard = (gameState && typeof gameState.selectedCardIdx === 'number') ? gameState.selectedCardIdx : -1;
            const prevSelUnit = gameState ? gameState.selectedUnitId : null;
            const prevMyHand = (networkIsGuest() && gameState && gameState.players) ? ((gameState.players[networkGuestSide()] || {}).hand || null) : null;
            gameState = data.g;
            gameState.isModalOpen = localModalOpen;
            lastDamageDealer = data.ldd;
            infiniteManaEnabled = !!data.im;
            networkHostModalOpen = !!data.hm;
            // v18.99：客机自己回合内恢复本地选中态——同下标同名保留；手牌刚少一张（上一次放置/弃牌结算落地）
            // 且选中牌随之前移一位时按下标-1 保留；单位选中只要本单位仍存活即保留。对不上则沿用快照值，避免选错牌。
            if (networkIsGuest() && gameState.turn === networkGuestSide()) {
                const myHand = ((gameState.players || {})[networkGuestSide()] || {}).hand || [];
                if (prevSelCard >= 0 && prevMyHand && prevMyHand[prevSelCard]) {
                    const selName = prevMyHand[prevSelCard].name;
                    if (myHand[prevSelCard] && myHand[prevSelCard].name === selName) { gameState.selectedCardIdx = prevSelCard; gameState.selectedUnitId = null; }
                    else if (prevMyHand.length === myHand.length + 1 && prevSelCard > 0 && myHand[prevSelCard - 1] && myHand[prevSelCard - 1].name === selName) { gameState.selectedCardIdx = prevSelCard - 1; gameState.selectedUnitId = null; }
                }
                if (prevSelUnit && (gameState.units || []).some(u => u.id === prevSelUnit && u.side === networkGuestSide() && u.life > 0)) { gameState.selectedUnitId = prevSelUnit; gameState.selectedCardIdx = -1; }
            }
            aiSide = -1;
            aiActing = false;
            renderUI();
            if (logs && logs.length) for (const m of logs) appendLogText(m);
            if (effects && effects.length) networkReplayEffects(effects);
        } catch (e) { console.error('networkApplyState error:', e); }
    }
    // 主机日志缓冲（addLog 时收集，快照时随行）
    function networkLog(msg) {
        if (networkIsHost() && networkState) {
            networkState.logBuffer = networkState.logBuffer || [];
            networkState.logBuffer.push(msg);
        }
    }
    // 主机即时提示（toast/连杀）：立即发送独立 fx 消息（低延迟、不依赖快照与棋盘状态）
    // v16.65：客机回合里主机「乱点」产生的本地提示（等待守卫/选择/取消等）只在本端显示，不再回传客机。
    // 仅在以下情况同步：①主机自己的回合；②正在重放客机转发的操作；③回合开始自动结算（startTurn 包一层）。
    let networkTurnSetupDepth = 0;
    function networkTurnSetupBegin() { networkTurnSetupDepth++; }
    function networkTurnSetupEnd() { if (networkTurnSetupDepth > 0) networkTurnSetupDepth--; }
    function networkToast(fn, args) {
        if (!networkIsHost() || !networkState || !networkState.conn || !networkState.conn.open) return;
        const hostActing = !!(gameState && gameState.turn === networkState.hostSide);
        if (!hostActing && !networkReplaying && networkTurnSetupDepth <= 0) return;
        try { networkState.conn.send({ t: 'fx', fn, args }); } catch (e) {}
    }
    // 主机棋盘特效缓冲（浮动伤害/受击闪白/攻击闪白/光束）：随快照同步（依赖最新棋盘渲染）
    function networkEffect(fn, args) {
        if (networkIsHost() && networkState) {
            networkState.effects = networkState.effects || [];
            networkState.effects.push({ fn, args });
        }
    }
    // 客机重放棋盘特效
    function networkReplayEffects(effects) {
        if (!effects || !effects.length) return;
        for (const e of effects) {
            try {
                const a = e.args || [];
                switch (e.fn) {
                    case 'float': showFloatText(a[0], a[1], a[2], a[3]); break;
                    case 'hit': flashCellHit(a[0], a[1]); break;
                    case 'attack': flashCellAttack(a[0], a[1]); break;
                    case 'beam': showAttackBeam(a[0], a[1], a[2], a[3]); break;
                }
            } catch (err) { /* 特效重放失败不影响游戏 */ }
        }
    }
    // 客机重放即时提示（fx 消息）
    function networkReplayFx(fn, args) {
        try {
            const a = args || [];
            if (fn === 'toast') showToast(a[0], a[1]);
            else if (fn === 'streak') showKillStreak(a[0], a[1], a[2]);
            else if (fn === 'turnBanner') showTurnBanner(a[0], a[1]);   // v18.98：回合切换横幅（客机按本机视角重放）
            else if (fn === 'firstBlood') showFirstBlood(a[0], a[1]);   // v19.1：首杀横幅（客机按本机视角重放）
            else if (fn === 'execute') showExecuteFx(a[0], a[1], a[2], a[3]); // v19.1：斩杀仪式（客机重放）
        } catch (err) { /* 提示重放失败不影响游戏 */ }
    }
    // renderUI 后标记脏，微任务即时推送（0ms 合并同批渲染），200ms 轮询兜底
    let networkPushTimer = null;
    let networkLastRelayPushAt = 0;
    function networkMarkDirty() {
        if (!networkIsHost()) return;
        networkDirty = true;
        if (networkPushTimer) return;
        networkPushTimer = setTimeout(() => { networkPushTimer = null; networkDirty = false; networkPushState(); }, 0);
    }
    function networkPushState() {
        if (!networkIsHost() || !networkState.conn || !networkState.conn.open) return;
        // 技能效果执行中（networkSkillBusy > 0）：延迟推送，避免主机技能未完成就推中间态导致客机状态错乱
        if (typeof networkSkillBusy === 'number' && networkSkillBusy > 0) {
            if (networkPushRetryTimer) return;
            networkPushRetryTimer = setTimeout(() => { networkPushRetryTimer = null; networkDirty = true; networkPushState(); }, 80);
            return;
        }
        // v16.84：中继传输走 HTTP，限制快照推送频率（≥150ms 一帧），避免移动数据下流量/请求暴涨；
        // 中间帧丢弃是安全的：state 是完整快照，日志/特效会随下一帧一起发出。
        if (networkState.transport === 'relay') {
            const now = Date.now();
            if (now - networkLastRelayPushAt < 150) {
                if (networkPushRetryTimer) return;
                networkPushRetryTimer = setTimeout(() => { networkPushRetryTimer = null; networkDirty = true; networkPushState(); }, 150);
                return;
            }
            networkLastRelayPushAt = now;
        }
        const logs = (networkState.logBuffer || []).splice(0);
        const effects = (networkState.effects || []).splice(0);
        try {
            networkState.conn.send({ t: 'state', s: networkSerializeState(), logs, effects });
            networkState.lastStateSig = networkHostStateSig();
        } catch (e) {}
    }

    // ========== 联机自定义卡组：等待室消息发送 ==========
    function networkSendRoomInfo(info) { if (networkIsHost() && networkState.conn && networkState.conn.open) { try { networkState.conn.send({ t: 'roomInfo', ...info }); } catch (e) {} } }
    function networkSendDeckState(st) { if (networkIsHost() && networkState.conn && networkState.conn.open) { try { networkState.conn.send({ t: 'deckState', ...st }); } catch (e) {} } }
    function networkSendDeckReady(deck) { if (networkIsGuest() && networkState.conn && networkState.conn.open) { try { networkState.conn.send({ t: 'deckReady', deck }); } catch (e) {} } }
    function networkSendDeckCancel() { if (networkIsGuest() && networkState.conn && networkState.conn.open) { try { networkState.conn.send({ t: 'deckCancel' }); } catch (e) {} } }

    // ========== 操作指令 ==========
    let networkReplaying = false;  // 主机重放客机指令标志（networkGate 据此放行）
    function networkSendAction(a) {
        if (!networkActive()) return;
        if (networkIsHost()) { networkHandleAction(a); }
        else {
            if (!networkState.conn || !networkState.conn.open) return;  // 连接已关闭则不发送（避免静默丢失点击后误判已转发）
            try { networkState.conn.send({ t: 'action', a }); } catch (e) {}
        }
    }
    // 主机重放客机指令：串行队列执行（async 化并 await，避免多个异步流程并发导致状态竞争）
    let networkActionChain = Promise.resolve();
    // v18.99：客机手牌快照可能滞后主机（上一次放置/弃牌刚结算），转发的下标可能错位；
    // 带 cardName 且下标处牌名不符时，按牌名回退到距原下标最近的同名卡，防连续快出牌选错牌/放错牌/被拒绝。
    function networkResolveHandIdx(idx, name) {
        if (typeof idx !== 'number' || idx < 0 || !name) return idx;
        const hand = ((gameState.players || {})[gameState.turn] || {}).hand || [];
        if (hand[idx] && hand[idx].name === name) return idx;
        let best = -1, bestDist = Infinity;
        for (let i = 0; i < hand.length; i++) {
            if (hand[i].name === name) { const d = Math.abs(i - idx); if (d < bestDist) { bestDist = d; best = i; } }
        }
        return best >= 0 ? best : idx;
    }
    function networkHandleAction(a) {
        networkActionChain = networkActionChain
            .then(() => networkHandleActionInner(a))
            .catch((e) => console.error('networkHandleAction error:', e));
    }
    async function networkHandleActionInner(a) {
        networkReplaying = true;
        try {
            // 主机弹窗（isModalOpen）期间忽略客机操作指令：弹窗答案走 answer 消息不受影响；客机端另有 networkHostModalOpen 门禁
            // 注意：不能拦截 awaitingSkillTarget/awaitingGlide 等选目标状态——客机选择技能目标（cellClick/unitClick）必须放行，
            // 否则联机中客机使用需选目标的技能时指令被吞，技能永久等待目标导致卡死（各操作自身已有 awaiting 状态检查）
            if (gameState && gameState.isModalOpen) { networkNotifyGuest('⏳ 主机结算中，指令未执行'); return; }
            // v16.80：巫师转嫁等待玩家点目标期间，只放行「点单位选目标 / 取消转嫁」；
            // 其余指令（选牌/移动/技能/结束回合等）一律忽略——攻击结算中途不能被并发操作打断。
            if (gameState && gameState.awaitingWizardTransfer && a.type !== 'unitClick' && a.type !== 'cancelWizardTransfer') { networkNotifyGuest('⏳ 请先完成巫师转嫁选择'); return; }
            // v17.66：猎人亡语棋盘点选期间，只放行「点单位 / 取消秒杀」
            if (gameState && gameState.awaitingHunterExecute && a.type !== 'unitClick' && a.type !== 'cancelHunterExecute') { networkNotifyGuest('⏳ 请先完成猎人秒杀选择'); return; }
            // v17.69：任意「等待玩家选择」期间，按白名单只处理该状态需要的指令（其余忽略）
            if (gameState && typeof getPendingChoiceState === 'function' && getPendingChoiceState() && !networkPendingAllows(a.type)) { networkNotifyGuest('⏳ 请先完成当前选择'); return; }
            switch (a.type) {
                case 'cellClick': {
                    // v16.46：手牌/单位选中互斥——有两套旧状态时以「本次点击的意图」为准：
                    // cardIdx 有值 = 手牌放置；否则 unitId = 单位移动/攻击；两者都空则清空。
                    if (a.cardIdx !== undefined && a.cardIdx !== -1) {
                        selectHandCard(networkResolveHandIdx(a.cardIdx, a.cardName));   // v18.99：下标错位按牌名对齐
                    } else if (a.unitId) {
                        selectFieldUnit(a.unitId);
                    } else {
                        if (a.cardIdx !== undefined) gameState.selectedCardIdx = a.cardIdx;
                        if (a.unitId !== undefined) gameState.selectedUnitId = a.unitId || null;
                        if (gameState.selectedCardIdx !== -1) gameState.selectedUnitId = null;
                        else if (gameState.selectedUnitId !== null) gameState.selectedCardIdx = -1;
                    }
                    await handleCellClick(a.row, a.col);
                    break;
                }
                case 'unitClick': {
                    if (a.unitId !== undefined) gameState.selectedUnitId = a.unitId || null;
                    // v16.46：有攻击者时点击单位属于「单位操作」，手牌选中不再保留
                    if (a.unitId) gameState.selectedCardIdx = -1;
                    const u = gameState.units.find(x => x.id === a.id);
                    if (u) await handleUnitClick(u);
                    break;
                }
                case 'skill': { const u = gameState.units.find(x => x.id === a.id); if (u) await useSelectedUnitSkill(u, a.skillName || null); break; }
                case 'endTurn': {
                    if (a.confirmed !== undefined || a.prepick !== undefined || a.discardIdx !== undefined || a.prepick2 !== undefined || a.discardIdx2 !== undefined) await endTurn({ confirmed: a.confirmed, prepick: a.prepick, discardIdx: a.discardIdx, prepick2: a.prepick2, discardIdx2: a.discardIdx2 });
                    else await endTurn();
                    break;
                }
                case 'surrender': { // 死亡回合主动投降（客机 -> 主机重放；投降方=发起方阵营）
                    await finishGameBySurrender(a.side !== undefined ? a.side : gameState.turn);
                    break;
                }
                case 'drawOffer': { // 死亡回合求和申请（客机 -> 主机重放；发起方=发起方阵营）
                    await handleDrawOffer(a.side !== undefined ? a.side : gameState.turn);
                    break;
                }
                case 'shop': await openEquipmentShop(); break;
                case 'equipBuy': {
                    // v16.75：新客机在本地商店面板选好装备后发送；主机负责校验并进入「点击单位穿戴」状态。
                    const side = networkGuestSide();
                    if (gameState.turn !== side) break;
                    const shop = gameState.equipmentShop[side] || [];
                    if (!shop.includes(a.eqId)) break;
                    buyEquipment(side, a.eqId);
                    break;
                }
                case 'cancelEquip': {
                    if (gameState.awaitingEquipmentTarget && gameState.equipmentBuyerSide === networkGuestSide()) {
                        clearEquipmentTarget();
                        renderUI();
                    }
                    break;
                }
                case 'cancelWizardTransfer': {
                    // v16.80：客机取消巫师转嫁——主机 resolve(null)，本次攻击改按普通攻击结算
                    if (gameState.awaitingWizardTransfer) cancelWizardTransfer();
                    break;
                }
                case 'cancelHunterExecute': {
                    // v17.66：取消猎人亡语秒杀等待（等价「不杀」）
                    if (gameState.awaitingHunterExecute) cancelHunterExecute();
                    break;
                }
                case 'pop': { await popUnit(a.id); gameState.selectedUnitId = null; renderUI(); break; }
                case 'discard': { discardCard(gameState.turn, a.idx); renderUI(); break; }
                case 'wuzhong': { await useWuzhong(gameState.turn, a.idx); break; }
                case 'plague': { usePlague(gameState.turn, a.idx); break; }
                case 'riluoReturn': { const u = gameState.units.find(x => x.id === a.id); if (u) performRiluoReturn(u); break; }
                case 'mirrorAttack': {
                    const u = gameState.units.find(x => x.id === a.id);
                    if (u && u.cardName === "镜中人") { gameState.awaitingMirrorAttack = true; gameState.mirrorAttackUnitId = u.id; showToast(trText(`请选择要攻击的格子（自身格或相邻格）`, `please choose to attack of tile (itself tile or adjacent tile)`)); renderUI(); }
                    break;
                }
                case 'mirrorSwap': { const u = gameState.units.find(x => x.id === a.id); if (u) await performMirrorSwap(u); break; }
                case 'dualswordAttack': {
                    // v16.37：双剑攻击按钮 → 同步进入横扫选格状态（实际选格经 cellClick 转发在主机判定）
                    // v16.42：主机侧补回合归属校验（只允许客机对自己回合的双剑进入选格），防越权操作
                    const u = gameState.units.find(x => x.id === a.id);
                    if (u && u.cardName === "双剑" && u.side === gameState.turn) { gameState.awaitingDualswordAttack = true; gameState.dualswordAttackUnitId = u.id; showToast(trText(`请点击高亮格子确定横扫（下个我方回合自动释放）`, `click a highlighted tile to confirm the sweep (auto release next of your turns)`)); renderUI(); }
                    break;
                }
                case 'cancelDualswordAttack': { gameState.awaitingDualswordAttack = false; gameState.dualswordAttackUnitId = null; renderUI(); showToast(trText("❌ 已取消攻击", '❌ Attack cancelled')); break; }
                case 'equipSkill': { const u = gameState.units.find(x => x.id === a.id); if (u) activatePureSky(u); break; }
                case 'confirmSkill': await confirmDeclarativeSkill(); break;
                case 'cancelSkill': {
                    const caster = gameState.units.find(u => u.id === gameState.skillCasterId);
                    if (caster) caster.skillUsedThisTurn = false;
                    clearSkillTarget(); renderUI(); showToast(trText("❌ 已取消技能释放", '❌ Skill release cancelled'));
                    break;
                }
                case 'skipGlide': { gameState.awaitingGlide = false; gameState.glideUnitId = null; addLog(trText("跳过滑步。", 'Glide skipped.')); renderUI(); break; }
                case 'cancelMirrorAttack': { gameState.awaitingMirrorAttack = false; gameState.mirrorAttackUnitId = null; renderUI(); showToast(trText("❌ 已取消攻击", '❌ Attack cancelled')); break; }
            }
        } catch (e) { console.error('networkHandleAction error:', e); }
        finally { networkReplaying = false; }
    }

    // ========== 远程弹窗（prompt/answer） ==========
    function networkRequestPrompt(payload) {
        return new Promise((resolve) => {
            if (!networkActive()) { resolve(-1); return; }
            const id = Date.now() + '-' + Math.random();
            networkState.pendingPrompts = networkState.pendingPrompts || {};
            // 超时兜底：客机 40s 未响应则按取消处理（防止 isModalOpen 永久卡死）
            const timer = setTimeout(() => {
                if (networkState && networkState.pendingPrompts && networkState.pendingPrompts[id]) {
                    delete networkState.pendingPrompts[id];
                    resolve(-1);
                }
            }, 40000);
            networkState.pendingPrompts[id] = (v) => { clearTimeout(timer); resolve(v); };
            // v16.69：PeerJS 二进制序列化不支持 function——showSelect 的 opts.aiChoice 会让 conn.send 抛错，
            // 原逻辑 catch 后立即 resolve(-1)，联机弹窗直接变成「取消」（斩月/色欲者/猎手等选择弹窗全中招）。
            // 发送前做一次 JSON 安全化，剔除函数/undefined 字段，保证弹窗正常到达客机。
            let safePayload = payload;
            try { safePayload = JSON.parse(JSON.stringify(payload)); } catch (e) { safePayload = payload; }
            try { networkState.conn.send({ t: 'prompt', id, payload: safePayload }); } catch (e) { clearTimeout(timer); resolve(-1); }
        });
    }
    async function networkOnPrompt(msg) {
        const { id, payload } = msg;
        let value;
        try {
            if (!payload) value = -1;
            else if (payload.kind === 'confirm') value = await showConfirmLocal(payload.message, payload.forceShow || false);
            else if (payload.kind === 'discard') value = (typeof showDiscardPromptLocal === 'function') ? await showDiscardPromptLocal(payload) : -1;
            else if (payload.kind === 'select') value = await showSelectLocal(payload.options, payload.title, payload.opts || {});
            else if (payload.kind === 'prepick') value = await showPrepickPanelLocal(payload.prepool);
            else value = -1;
        } catch (err) {
            // 兜底：弹窗异常也必须回 answer，避免主机端 await 卡满 40s 超时
            console.error('networkOnPrompt error:', err);
            value = -1;
        }
        try { if (networkState && networkState.conn) networkState.conn.send({ t: 'answer', id, value }); } catch (e) {}
    }

    // ========== 连接生命周期 ==========
    function networkTeardown() {
        if (networkPollTimer) { clearInterval(networkPollTimer); networkPollTimer = null; }
        if (networkPushRetryTimer) { clearTimeout(networkPushRetryTimer); networkPushRetryTimer = null; }
        // 结算挂起的远程弹窗（按取消处理），避免 await 永久挂起
        if (networkState && networkState.pendingPrompts) {
            for (const key of Object.keys(networkState.pendingPrompts)) {
                try { networkState.pendingPrompts[key](-1); } catch (e) {}
            }
            networkState.pendingPrompts = {};
        }
        // 清理残留的远程弹窗 DOM（避免遮挡后续界面）
        try {
            document.querySelectorAll('.custom-modal, .prepick-overlay, .discard-overlay').forEach(el => { if (el.parentNode) el.parentNode.removeChild(el); });
        } catch (e) {}
        // 先摘除 close 处理器再关闭连接：主动退出（conn.close 同步触发 close）不会误报「对方已断开连接」
        try { if (networkState && networkState.conn && networkState.conn.off) networkState.conn.off('close'); } catch (e) {}
        try { if (networkState && networkState.conn) networkState.conn.close(); } catch (e) {}
        // v16.84：中继通道（可能尚未完成握手/未成为 conn）也要关掉，避免残留轮询
        try { if (networkState && networkState.relayConn) networkState.relayConn.close(); } catch (e) {}
        try { if (networkState && networkState.peer) networkState.peer.destroy(); } catch (e) {}
        networkDetachFocusSync();
        networkState = null;
        networkPromptSide = null;
        networkDirty = false;
        networkHostModalOpen = false;
        networkEndedCleanly = false;
        networkLastRelayPushAt = 0;
        _lastSyncReqAt = 0;
        gameState.isModalOpen = false;
        clearSkillTarget();
        if (typeof abortHunterExecute === 'function') abortHunterExecute();  // v17.66：断线/退出时解除猎人秒杀等待
        // v16.80：断线/退出时解除巫师转嫁等待，避免主机 performAttack 永久挂起
        if (typeof abortWizardTransfer === 'function') { try { abortWizardTransfer(); } catch (e) {} }
        renderUI();
    }
    function networkDisconnect(reason) {
        const cb = networkOnDisconnect;
        networkTeardown();
        showToast(`🌐 ${reason}`);
        if (cb) cb();
    }

    // ========== HTTP 慢速中继传输（v16.84） ==========
    // 背景：两台设备都在移动数据（运营商 CGNAT / 对称 NAT）时，WebRTC 打洞必然失败；
    //       自建 TURN 虽然可用，但「两端都走同一个 TURN」在阿里云 ECS 上走不通
    //       （ECS 不能回环访问自己的公网 IP，relay↔relay 组不出可用候选对，实测 ICE 直接 failed）。
    //       因此提供应用层中继：复用站点现有 PHP（api/relay.php）存转联机消息，传输层对上层完全透明。
    // 接口与 PeerJS DataConnection 对齐：{ open, on(evt,cb), off(evt,cb), send(obj), close() }
    // 事件：'data'（对端消息）/ 'ready'（握手完成，可收发）/ 'close' / 'error'
    const NETWORK_RELAY_API = '/api/relay.php';   // 与其它后端接口一致用站点绝对路径（游戏页在 /play/ 下）
    const NETWORK_RELAY_POLL_MS = 300;      // 轮询间隔（回合制对局，需求低）
    const NETWORK_RELAY_PUSH_MS = 40;       // 发送合批窗口
    const NETWORK_RELAY_PEER_TIMEOUT_MS = 90000;  // 对端超过该时长无心跳才判定掉线（手机切后台/锁屏会被浏览器限频，时间要给足）

    function networkRelayFetch(payload, timeoutMs) {
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 8000) : null;
        return fetch(NETWORK_RELAY_API, {
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl ? ctrl.signal : undefined
        }).then(
            (res) => res.ok ? res.json() : Promise.reject(new Error('http_' + res.status)),
            (err) => Promise.reject(err)
        ).then(
            (data) => { if (timer) clearTimeout(timer); return (data && typeof data === 'object') ? data : { ok: false, error: 'bad_response' }; },
            (err) => { if (timer) clearTimeout(timer); return { ok: false, error: 'network', detail: String((err && err.message) || err) }; }
        );
    }

    class NetworkRelayConn {
        constructor(role, roomId) {
            this.role = role;                 // 'host' | 'guest'
            this.roomId = roomId;
            this._listeners = { data: [], ready: [], close: [], error: [] };
            this._ready = false;
            this._open = false;
            this._closed = false;
            this._peerSeq = 0;                // 已收到的对端消息序号（回传给服务端裁剪）
            this._outbox = [];
            this._pushTimer = null;
            this._pollTimer = null;
            this._helloTimer = null;
            this._polling = false;
            this._pushInFlight = false;
            this._sawPeer = false;
            this._lastPeerAliveAt = 0;
            this._closeEmitted = false;
            this._lastError = null;
            this._noRoomTimer = null;
            this._visHandler = null;
            this._startedAt = Date.now();
        }
        get open() { return this._open && !this._closed; }
        get ready() { return this._ready && !this._closed; }
        on(evt, cb) { if (this._listeners[evt]) this._listeners[evt].push(cb); }
        off(evt, cb) {
            const arr = this._listeners[evt];
            if (!arr) return;
            const i = arr.indexOf(cb);
            if (i >= 0) arr.splice(i, 1);
        }
        _emit(evt, payload) {
            for (const cb of (this._listeners[evt] || []).slice()) {
                try { cb(payload); } catch (e) { console.error('[relay] listener error', e); }
            }
        }
        start() {
            if (this._closed) return;
            this._sendHello();
            this._helloTimer = setInterval(() => { if (!this._ready && !this._closed) this._sendHello(); }, 1200);
            this._pollTimer = setInterval(() => { this._poll(); }, NETWORK_RELAY_POLL_MS);
            // 手机切后台/锁屏会被浏览器限频：回到前台立即补一次收发，避免被对端误判掉线
            this._visHandler = () => {
                if (document.visibilityState === 'visible' && !this._closed) {
                    this._poll();
                    if (this._outbox.length > 0) this._schedulePush();
                }
            };
            try { document.addEventListener('visibilitychange', this._visHandler); } catch (e) {}
            this._poll();
        }
        send(obj) {
            if (this._closed || !obj) return;
            this._enqueue(obj);
            this._schedulePush();
        }
        _sendHello() {
            this._enqueue({ t: '__relay_hello', role: this.role, at: Date.now() });
            this._schedulePush();
        }
        _enqueue(obj) {
            // 状态快照可合并（新快照即完整状态），合并日志/特效，显著降低移动数据流量
            if (obj && obj.t === 'state') {
                const last = this._outbox[this._outbox.length - 1];
                if (last && last.t === 'state') {
                    last.s = obj.s;
                    if (obj.logs && obj.logs.length) last.logs = (last.logs || []).concat(obj.logs);
                    if (obj.effects && obj.effects.length) last.effects = (last.effects || []).concat(obj.effects);
                    return;
                }
            }
            this._outbox.push(obj);
            if (this._outbox.length > 120) this._outbox.splice(0, this._outbox.length - 120);  // 防御性上限
        }
        _schedulePush() {
            if (this._closed || this._pushTimer) return;
            this._pushTimer = setTimeout(() => { this._pushTimer = null; this._flushPush(); }, NETWORK_RELAY_PUSH_MS);
        }
        async _flushPush() {
            if (this._closed) return;
            if (this._pushInFlight) { this._schedulePush(); return; }
            if (this._outbox.length === 0) return;
            const batch = this._outbox.slice();
            this._pushInFlight = true;
            const res = await networkRelayFetch({ action: 'push', room: this.roomId, role: this.role, msgs: batch }, 9000);
            this._pushInFlight = false;
            if (this._closed) return;
            if (res && res.ok) {
                if (res.noRoom) {
                    // 房主还没建房：保留消息（不能丢），500ms 后重试
                    if (!this._noRoomTimer) {
                        this._noRoomTimer = setTimeout(() => { this._noRoomTimer = null; this._flushPush(); }, 500);
                    }
                } else {
                    this._outbox.splice(0, batch.length);   // 期间可能又追加了新消息，只移除已发部分
                }
            } else if (res && res.error === 'no_table') {
                this._lastError = 'relay_no_table';
                this._emit('error', 'relay_no_table');
            }
            if (this._outbox.length > 0 && !this._noRoomTimer) this._schedulePush();
        }
        async _poll() {
            if (this._closed || this._polling) return;
            this._polling = true;
            const res = await networkRelayFetch({ action: 'poll', room: this.roomId, role: this.role, since: this._peerSeq }, 9000);
            this._polling = false;
            if (this._closed) return;
            if (!res || !res.ok) { this._lastError = (res && res.error) || 'poll_failed'; return; }
            if (res.noRoom) { return; }   // 房主还没建房：继续等（客机侧超时由上层控制）
            if (res.closed) { this._closeFromPeer('peer_closed'); return; }
            if (res.peerAlive) { this._sawPeer = true; this._lastPeerAliveAt = Date.now(); }
            for (const item of (res.msgs || [])) {
                if (!item || typeof item.s !== 'number' || item.s <= this._peerSeq) continue;
                this._peerSeq = item.s;
                const msg = item.m;
                if (msg && msg.t === '__relay_hello') { this._markReady(); continue; }
                if (!this._ready) this._markReady();
                this._emit('data', msg);
            }
            if (this._sawPeer && (Date.now() - this._lastPeerAliveAt > NETWORK_RELAY_PEER_TIMEOUT_MS)) {
                this._closeFromPeer('peer_timeout');
            }
        }
        _markReady() {
            if (this._ready || this._closed) return;
            this._ready = true;
            this._open = true;
            if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
            this._emit('ready');
        }
        _closeFromPeer(reason) {
            if (this._closed) return;
            this._closed = true;
            this._open = false;
            this._clearTimers();
            if (!this._closeEmitted) { this._closeEmitted = true; this._emit('close', reason); }
        }
        close() {
            if (this._closed) return;
            this._closed = true;
            this._open = false;
            this._clearTimers();
            try { networkRelayFetch({ action: 'close', room: this.roomId, role: this.role }, 4000); } catch (e) {}
            if (!this._closeEmitted) { this._closeEmitted = true; this._emit('close', 'local_close'); }
        }
        _clearTimers() {
            if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
            if (this._pushTimer) { clearTimeout(this._pushTimer); this._pushTimer = null; }
            if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
            if (this._noRoomTimer) { clearTimeout(this._noRoomTimer); this._noRoomTimer = null; }
            if (this._visHandler) {
                try { document.removeEventListener('visibilitychange', this._visHandler); } catch (e) {}
                this._visHandler = null;
            }
        }
    }

    // ===== 连接方式（v16.84）=====
    // 'auto'  = 先 WebRTC 直连（默认策略 → 强制中继各试一次），仍失败则自动降级到 HTTP 慢速中继
    // 'p2p'   = 只走 WebRTC 直连（旧行为）
    // 'relay' = 只走 HTTP 慢速中继（两台移动数据设备最稳，牺牲一点延迟）
    let networkTransportMode = 'auto';
    let networkOnStatus = null;   // (key, params) => void，联机等待界面用于显示进度
    function networkReportStatus(key, params) {
        if (typeof networkOnStatus !== 'function') return;
        try { networkOnStatus(key, params || {}); } catch (e) {}
    }
    function networkNormalizeMode(mode) {
        return (mode === 'relay' || mode === 'p2p') ? mode : 'auto';
    }
    function networkTransportLabel() {
        if (!networkState) return '';
        return networkState.transport === 'relay' ? 'relay' : 'p2p';
    }

    // 主机：创建房间并等待客机连接，返回 Promise（连接建立时 resolve；可被 networkCancelHostRoom 取消）
    let networkHostCancelFn = null;
    function networkHostRoom(roomId, roomInfo = null, transportMode = 'auto') {
        return new Promise((resolve, reject) => {
            networkTeardown();  // 清理可能残留的旧连接
            const mode = networkNormalizeMode(transportMode);
            networkTransportMode = mode;
            const peerId = NETWORK_PREFIX + roomId;
            const state = {
                role: 'host', conn: null, hostSide: (roomInfo && roomInfo.hostSide !== undefined ? roomInfo.hostSide : 0),
                logBuffer: [], pendingPrompts: {}, roomId, peer: null, relayConn: null, transport: mode
            };
            networkState = state;
            let settled = false;
            let peer = null;
            let relayConn = null;

            const cleanup = () => {
                try { if (peer) peer.destroy(); } catch (e) {}
                peer = null;
                try { if (relayConn) relayConn.close(); } catch (e) {}
                relayConn = null;
                state.peer = null;
                state.relayConn = null;
            };
            const fail = (err) => {
                if (settled) return;
                settled = true;
                clearTimeout(waitTimeout);
                if (networkHostCancelFn === cancelFn) networkHostCancelFn = null;
                cleanup();
                reject(err || new Error('已取消'));
            };
            const waitTimeout = setTimeout(() => { fail(new Error('等待对方加入超时')); }, 180000);

            // 连接就绪（WebRTC 或中继先到先用）
            const adopt = (conn, transport) => {
                if (settled) { try { conn.close(); } catch (e) {} return; }
                settled = true;
                clearTimeout(waitTimeout);
                if (networkHostCancelFn === cancelFn) networkHostCancelFn = null;
                state.conn = conn;
                state.transport = transport;
                // 断开不使用中的另一条通道
                if (transport === 'p2p' && relayConn) { try { relayConn.close(); } catch (e) {} relayConn = null; state.relayConn = null; }
                if (transport === 'relay' && peer) { try { peer.destroy(); } catch (e) {} peer = null; state.peer = null; }
                // v19.15：除 networkDirty 外，每 200ms 比对回合/弹窗锁/待选状态签名；变化即补推快照
                networkPollTimer = setInterval(() => {
                    if (networkDirty) { networkDirty = false; networkPushState(); return; }
                    if (state && state.lastStateSig !== networkHostStateSig()) networkPushState();
                }, 200);
                conn.on('data', (data) => networkOnData(state, data));
                conn.on('close', () => { if (networkEndedCleanly) return; if (state.conn === conn) networkDisconnect('对方已断开连接'); });
                networkAttachFocusSync();
                // 连接就绪后立即告知客机房间配置（卡组模式/阵营）——自定义卡组时客机据此进等待室
                if (roomInfo) { try { conn.send({ t: 'roomInfo', ...roomInfo }); } catch (e) {} }
                addLog(transport === 'relay'
                    ? trText(`🌐 已通过中继服务器连接（移动网络模式，房间 ${roomId}）`, `🌐 Connected via relay server (mobile mode, room ${roomId})`)
                    : trText(`🌐 已与对方直连（P2P，房间 ${roomId}）`, `🌐 Connected peer-to-peer (room ${roomId})`));
                networkReportStatus(transport === 'relay' ? 'connected_relay' : 'connected_p2p', { roomId });
                // v19.6 天涯若比邻：成功建立远程联机（主机/客机各自本机解锁）
                if (typeof experienceEvaluateAchievements === 'function') { try { experienceEvaluateAchievements({ type: 'online' }); } catch (e) {} }
                resolve();
            };

            const cancelFn = () => {
                if (settled) return;
                settled = true;
                clearTimeout(waitTimeout);
                cleanup();
                if (networkHostCancelFn === cancelFn) networkHostCancelFn = null;
                reject(new Error('已取消'));
            };
            networkHostCancelFn = cancelFn;

            // ① WebRTC 直连
            if (mode !== 'relay') {
                try {
                    peer = new Peer(peerId, peerJSOptions('all'));
                    state.peer = peer;
                    peer.on('open', () => {
                        addLog(trText(`🌐 房间已创建，房间码：${roomId}（等待对方加入...）`, `🌐 Room Created, Room Code: ${roomId} (waiting for the other player to join...)`));
                        networkReportStatus('waiting_peer', { roomId, mode });
                    });
                    peer.on('connection', (conn) => {
                        conn.on('open', () => adopt(conn, 'p2p'));
                    });
                    peer.on('error', (err) => {
                        console.error('[PeerJS Error]', err && err.type, err && err.message, err);
                        try { if (peer) peer.destroy(); } catch (e) {}
                        peer = null; state.peer = null;
                        networkReportStatus('p2p_failed', { error: (err && (err.type || err.message)) || '' });
                        if (mode === 'p2p') {
                            showToast(trText('🌐 直连房间创建失败，请检查网络后重试', '🌐 Failed to create P2P room, check your network and try again'));
                            fail(new Error('无法创建房间（信令服务不可用？错误：' + ((err && (err.type || err.message)) || '') + '）'));
                        }
                    });
                } catch (e) {
                    console.error('[p2p host]', e);
                    if (mode === 'p2p') fail(e);
                }
            }

            // ② HTTP 慢速中继（auto 模式并行建好，客机降级时可直接用）
            if (mode !== 'p2p') {
                relayConn = new NetworkRelayConn('host', roomId);
                state.relayConn = relayConn;
                relayConn.on('ready', () => adopt(relayConn, 'relay'));
                relayConn.on('error', (reason) => {
                    networkReportStatus('relay_unavailable', { reason: reason });
                    if (mode === 'relay') fail(new Error(reason === 'relay_no_table'
                        ? '中继服务不可用（服务器缺少 relay_rooms 表，请检查 api/relay.php 部署）'
                        : '中继服务不可用（请确认服务器已部署 api/relay.php）'));
                });
                relayConn.start();
                // 纯中继模式下没有 PeerJS 的 open 事件，这里补一次「等待对方加入」状态
                networkReportStatus('waiting_peer', { roomId, mode });
            }
        });
    }

    // 取消创建房间等待（立即终结 networkHostRoom 的 Promise）
    function networkCancelHostRoom() {
        try { if (networkHostCancelFn) networkHostCancelFn(); } catch (e) {}
    }

    // 客机：加入房间，返回 Promise（收到 roomInfo / init 快照后 resolve）
    function networkJoinRoom(roomId, transportMode = 'auto') {
        return new Promise((resolve, reject) => {
            networkTeardown();  // 清理可能残留的旧连接
            const mode = networkNormalizeMode(transportMode);
            networkTransportMode = mode;
            const state = {
                role: 'guest', conn: null, hostSide: 0, logBuffer: [], pendingPrompts: {}, roomId, peer: null, relayConn: null, transport: mode
            };
            networkState = state;
            let settled = false;
            let peer = null;
            let relayConn = null;
            let currentConn = null;

            const overallTimeout = setTimeout(() => { fail(new Error('连接房间超时')); }, mode === 'p2p' ? 25000 : 45000);
            const fail = (err) => {
                if (settled) return;
                settled = true;
                clearTimeout(overallTimeout);
                try { if (peer) peer.destroy(); } catch (e) {}
                try { if (relayConn) relayConn.close(); } catch (e) {}
                reject(err || new Error('连接失败'));
            };
            state._resolveJoin = (payload) => {
                if (settled) return;
                settled = true;
                clearTimeout(overallTimeout);
                networkPollTimer = setInterval(() => { if (networkDirty) { networkDirty = false; networkPushState(); } }, 200);
                resolve(payload);
            };

            const adopt = (conn, transport) => {
                if (settled) { try { conn.close(); } catch (e) {} return; }
                currentConn = conn;
                state.conn = conn;
                state.transport = transport;
                conn.on('data', (data) => networkOnData(state, data));
                conn.on('close', () => { if (networkEndedCleanly) return; if (state.conn === conn) networkDisconnect('对方已断开连接'); });
                networkAttachFocusSync();
                networkReportStatus(transport === 'relay' ? 'connected_relay' : 'connected_p2p', { roomId });
                // v19.6 天涯若比邻：成功建立远程联机（主机/客机各自本机解锁）
                if (typeof experienceEvaluateAchievements === 'function') { try { experienceEvaluateAchievements({ type: 'online' }); } catch (e) {} }
                if (transport === 'relay') {
                    addLog(trText(`🌐 已通过中继服务器连接房间 ${roomId}，等待开局同步...`, `🌐 Connected to room ${roomId} via relay, waiting for game sync...`));
                } else {
                    addLog(trText(`🌐 已连接房间 ${roomId}，等待开局同步...`, `🌐 connect room ${roomId} , waiting game-start sync...`));
                }
            };

            // 一次 WebRTC 连接尝试（icePolicy: 'all' 普通 / 'relay' 强制中继）
            const tryPeerConnect = (icePolicy, timeoutMs) => new Promise((res, rej) => {
                let done = false;
                let p = null;
                let conn = null;
                const finish = (err) => {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    if (err) {
                        try { if (conn) conn.close(); } catch (e) {}
                        try { if (p) p.destroy(); } catch (e) {}
                        if (peer === p) { peer = null; state.peer = null; }
                        rej(err);
                    } else {
                        res(conn);
                    }
                };
                const timer = setTimeout(() => finish(new Error('peer timeout')), timeoutMs);
                try {
                    p = new Peer(peerJSOptions(icePolicy));
                    peer = p;
                    state.peer = p;
                    p.on('error', (err) => finish(err || new Error('peer error')));
                    p.on('open', () => {
                        if (done) return;
                        try {
                            conn = p.connect(NETWORK_PREFIX + roomId, { reliable: true });
                            conn.on('open', () => finish(null));
                            conn.on('close', () => finish(new Error('conn closed before open')));
                        } catch (e) { finish(e); }
                    });
                } catch (e) { finish(e); }
            });

            (async () => {
                if (mode !== 'relay') {
                    // 第一轮：常规 ICE（快速 P2P）；第二轮：强制 TURN 中继（对称 NAT / 封 UDP 运营商）
                    for (const icePolicy of ['all', 'relay']) {
                        if (settled) return;
                        networkReportStatus('p2p_trying', { policy: icePolicy });
                        try {
                            const conn = await tryPeerConnect(icePolicy, 8000);
                            if (settled) { try { conn.close(); } catch (e) {} return; }
                            adopt(conn, 'p2p');
                            return;
                        } catch (e) {
                            console.warn('[online] WebRTC 尝试失败：', icePolicy, e && (e.type || e.message));
                        }
                    }
                    networkReportStatus('p2p_failed', {});
                    if (mode === 'p2p') { fail(new Error('WebRTC 直连失败（可改用「自动/中继」模式）')); return; }
                    if (settled) return;
                    showToast(trText('🐢 直连失败，正在改用中继服务器连接…', '🐢 P2P failed, switching to relay server…'));
                }
                // 中继兜底
                networkReportStatus('relay_trying', { roomId });
                relayConn = new NetworkRelayConn('guest', roomId);
                state.relayConn = relayConn;
                relayConn.on('ready', () => { if (!settled) adopt(relayConn, 'relay'); });
                relayConn.on('error', (reason) => {
                    networkReportStatus('relay_unavailable', { reason: reason });
                    if (mode === 'relay') fail(new Error(reason === 'relay_no_table'
                        ? '中继服务不可用（服务器缺少 relay_rooms 表，请检查 api/relay.php 部署）'
                        : '中继服务不可用（请确认服务器已部署 api/relay.php）'));
                });
                relayConn.start();
            })();
        });
    }

    function networkOnData(state, data) {
        if (!data || typeof data !== 'object') return;
        switch (data.t) {
            case 'roomInfo': {
                // 客机收到房间配置（连接就绪 + 卡组模式/阵营）
                if (networkIsGuest()) {
                    if (data.hostSide !== undefined) state.hostSide = data.hostSide;
                    if (state._resolveJoin) { const r = state._resolveJoin; state._resolveJoin = null; r({ type: 'roomInfo', deckMode: data.deckMode, hostSide: state.hostSide }); }
                    if (typeof networkOnRoomInfo === 'function') networkOnRoomInfo(data);
                }
                break;
            }
            case 'deckState': {
                // 客机收到卡组状态广播（双方准备状态）
                if (networkIsGuest() && typeof networkOnDeckState === 'function') networkOnDeckState(data);
                break;
            }
            case 'deckReady': {
                // 主机收到客机卡组已确定（携带卡组列表）
                if (networkIsHost() && typeof networkOnDeckReady === 'function') networkOnDeckReady(data.deck);
                break;
            }
            case 'deckCancel': {
                // 主机收到客机取消确定
                if (networkIsHost() && typeof networkOnDeckCancel === 'function') networkOnDeckCancel();
                break;
            }
            case 'init': {
                // 客机收到开局快照
                state.hostSide = data.hostSide;
                // 同步卡池模式信息（customDecks/gameMode），供客机本地计算卡池视图
                if (data.cd !== undefined) customDecks = data.cd;
                if (data.gm !== undefined) gameMode = data.gm;
                networkApplyState(data.s, data.logs || [], data.effects || []);
                networkInitReceived = true;
                if (state._resolveJoin) { const r = state._resolveJoin; state._resolveJoin = null; r({ type: 'init' }); }
                if (typeof networkOnGameStart === 'function') networkOnGameStart();
                break;
            }
            case 'state': {
                // 客机收到主机快照
                if (networkIsGuest()) {
                    networkApplyState(data.s, data.logs || [], data.effects || []);
                    // 防御：收到状态快照说明游戏已开始（init 可能延迟/丢失）——若卡组等待室还开着则关闭
                    if (typeof networkOnGameStart === 'function') networkOnGameStart();
                }
                break;
            }
            case 'fx': {
                // 客机收到即时提示（toast/连杀）
                if (networkIsGuest()) networkReplayFx(data.fn, data.args);
                break;
            }
            case 'syncReq': {
                // v19.15：客机请求补发最新快照（窗口重新聚焦/被弹窗锁挡住/回合快照滞后）
                if (networkIsHost()) { networkDirty = true; networkPushState(); }
                break;
            }
            case 'action': {
                // 主机收到客机操作指令
                if (networkIsHost()) networkHandleAction(data.a);
                break;
            }
            case 'prompt': {
                networkOnPrompt(data);
                break;
            }
            case 'answer': {
                const resolveFn = state.pendingPrompts && state.pendingPrompts[data.id];
                if (resolveFn) { delete state.pendingPrompts[data.id]; resolveFn(data.value); }
                break;
            }
            case 'gameover': {
                if (networkIsGuest()) {
                    const winnerSide = typeof data.winnerSide === 'number' ? data.winnerSide : -1;
                    // 先显示结算面板（含双方分数、可上传己方战绩），玩家点「继续」后再断开回模式选择
                    // 统一走 finalizeGame：与本地/其他结束路径共用 gameEndFinalized 防重入，避免重复收尾弹多个模式选择
                    (async () => {
                        try { await finalizeGame(winnerSide); } catch (e) { console.error('gameover recap error:', e); }
                    })();
                }
                break;
            }
            case 'bye': {
                networkDisconnect('对方结束了联机');
                break;
            }
        }
    }

    // 游戏结束时主机通知客机（带胜负结果，客机据此显示结算面板）
    function networkNotifyGameOver(winnerSide) {
        if (networkIsHost() && networkState.conn && networkState.conn.open) {
            try {
                // 先推送最终状态快照（含最终 matchStats 与剩余日志），再发 gameover：保证客机结算面板统计与主机完全一致
                const logs = (networkState.logBuffer || []).splice(0);
                const effects = (networkState.effects || []).splice(0);
                networkState.conn.send({ t: 'state', s: networkSerializeState(), logs, effects });
                networkState.conn.send({ t: 'gameover', winnerSide: typeof winnerSide === 'number' ? winnerSide : -1 });
            } catch (e) {}
        }
    }
    // 主动退出联机
    function networkLeave() {
        if (networkActive() && networkState.conn && networkState.conn.open) {
            try { networkState.conn.send({ t: 'bye' }); } catch (e) {}
        }
        networkTeardown();
    }
    // UI 退出按钮：主动退出并触发回调（返回模式选择）
    function networkExitGame() {
        networkLeave();
        const cb = networkOnDisconnect;
        networkOnDisconnect = null;
        if (cb) cb();
    }
