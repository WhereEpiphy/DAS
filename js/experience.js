// ========== 体验层（v19.1~v19.5）==========
// v19.5：移除复盘码功能；体验/成就入口并入账号设置；首杀横幅改侧边；结算按钮重排。
// 目标：在不改结算/伤害链/网络协议语义的前提下，补齐听觉、设置、正向反馈、个人纪录与可访问性。
// 约定：
//   1) 所有新增反馈都可被设置门控；音效/震动/特效/色盲/字号全部只影响本机展示。
//   2) 联机只新增 fx 分支，旧客机忽略未知 fn；本文件不新增任何跨端状态字段。
//   3) 纯本机存储（localStorage）失败时静默降级，不阻断对局。

const EXPERIENCE_SETTINGS_KEY = 'das_experience_settings_v1';
const PERSONAL_BEST_KEY = 'das_personal_best_v1';
const ACHIEVEMENTS_KEY = 'das_achievements_v1';
const LETHAL_TIP_KEY = 'das_lethal_tip_seen_v1';

// v19.21：可自定义快捷键。存 KeyboardEvent.code（物理键位，不受输入法/大小写影响）。
// v19.29：新增「使用技能」「弃牌/撤回」两个动作；绑定串支持修饰键组合（规范顺序 Ctrl+Alt+Shift+Meta，如 Alt+KeyE）。
//   overlay: true = 动作执行依赖 ui-overlay 里的闭包与门禁，由那边的 window keydown 处理器执行，expHandleShortcut 只负责放行。
const SHORTCUT_ACTIONS = Object.freeze([
    { id: 'endTurn', label: '结束回合', desc: '结束当前回合（与 HUD「结束回合」同入口）', defaultCode: 'KeyE' },
    { id: 'cancel', label: '取消选择/技能', desc: '取消手牌选中、技能选目标或当前等待选择', defaultCode: 'Escape' },
    { id: 'skill', label: '使用技能', desc: '选中己方单位后释放其主动技能（等同点击技能按钮）', defaultCode: 'Alt+KeyE', overlay: true },
    { id: 'discard', label: '弃牌/撤回', desc: '弃掉选中的手牌，或爆牌移除选中的己方单位', defaultCode: 'Alt+KeyQ', overlay: true },
    { id: 'hand1', label: '选择第 1 张手牌', desc: '等同点击手牌区第 1 张牌', defaultCode: 'Digit1' },
    { id: 'hand2', label: '选择第 2 张手牌', desc: '等同点击手牌区第 2 张牌', defaultCode: 'Digit2' },
    { id: 'hand3', label: '选择第 3 张手牌', desc: '等同点击手牌区第 3 张牌', defaultCode: 'Digit3' },
    { id: 'hand4', label: '选择第 4 张手牌', desc: '等同点击手牌区第 4 张牌', defaultCode: 'Digit4' },
    { id: 'hand5', label: '选择第 5 张手牌', desc: '等同点击手牌区第 5 张牌', defaultCode: 'Digit5' },
    { id: 'hand6', label: '选择第 6 张手牌', desc: '等同点击手牌区第 6 张牌', defaultCode: 'Digit6' },
    { id: 'cardPool', label: '打开卡池', desc: '打开卡池/背包查看', defaultCode: 'KeyP' },
    { id: 'pokedex', label: '打开图鉴', desc: '打开卡牌图鉴', defaultCode: 'KeyK' },
    { id: 'equipmentShop', label: '打开装备商店', desc: '打开装备商店（不可用时会提示）', defaultCode: 'KeyB' },
    { id: 'settings', label: '打开设置', desc: '打开账号/体验设置', defaultCode: 'KeyO' }
]);
const SHORTCUT_CODE_RE = /^[A-Za-z][A-Za-z0-9]{0,24}$/;
const SHORTCUT_MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const SHORTCUT_MODIFIER_KEY_RE = /^(Control|Alt|Shift|Meta)(Left|Right)?$/;
function defaultShortcutMap() {
    const out = {};
    SHORTCUT_ACTIONS.forEach(a => { out[a.id] = a.defaultCode; });
    return out;
}
const SHORTCUT_DEFAULTS = Object.freeze(defaultShortcutMap());
const EXPERIENCE_DEFAULTS = Object.freeze({
    sfxVolume: 3,            // 音效音量档：0 关闭 / 1 小 / 2 中 / 3 大（默认大，解决旧版整体偏轻）
    haptics: true,           // 移动端震动，默认开（不支持自动跳过）
    fx: 'full',              // full | lite | reduced
    colorblind: false,       // 攻击⚔/技能✦/移动➤ 形状叠加
    font: 'normal',          // normal | large
    reducedMotionFollow: true, // 跟随系统 prefers-reduced-motion
    shortcuts: SHORTCUT_DEFAULTS // 动作 id → 绑定串（KeyboardEvent.code，可带 Ctrl/Alt/Shift/Meta 前缀）；'' = 未绑定
});
// 音量档 → 总线增益（旧版单音增益约 0.04~0.20，这里整体再乘总线，并通过压缩器防削波）
const SFX_VOLUME_LABELS = ['关闭', '小', '中', '大'];
const SFX_VOLUME_GAIN = [0, 1.5, 2.5, 4.0];
// v19.28：音效必须「跟操作同一时刻」响；挂起/时钟停走/切后台时宁可丢弃，绝不把旧音效存起来晚点补播。
const SFX_PENDING_MAX_MS = 250;     // 挂起时保留的最后一条待播，只在 250ms 内有效（超过就是迟到，直接丢）
const SFX_CLOCK_STALL_MS = 400;     // ctx.currentTime 连续 400ms 不前进 → 判定音频线程没有真正在渲染
const SFX_REVIVE_MIN_MS = 1200;     // suspend→resume 唤醒音频流的最小间隔，避免连点导致反复重启音频流
const SFX_RESUME_MIN_MS = 400;      // resume 尝试节流：挂起期间不重复创建 promise/回调
const SFX_NODE_MAX = 64;            // 跟踪的「已排入、尚未响完」源节点上限（只用于卡死/切后台时撤销）

let experienceSettings = null;
let _experienceInitialized = false;
let _audioCtx = null;
let _sfxMaster = null;
let _sfxCompressor = null;
let _sfxBusCtx = null;              // v19.16：总线所属 AudioContext（换 context 时重建，避免连到已关闭的 destination）
let _pendingSfxName = null;         // v19.16：context 挂起时只保留最后一次待播；v19.28 加时限（见 SFX_PENDING_MAX_MS）
let _pendingSfxAt = 0;              // v19.28：待播请求的时间戳，resume 迟到就丢弃，不再「过很久才补播」
let _sfxNodes = [];                 // v19.28：已排入未响完的源节点（时钟停走/切后台时整体 stop，避免解冻瞬间爆发）
let _sfxClockCtx = null;            // v19.28：时钟观测所属 context
let _sfxClockAt = 0;                // v19.28：上次观测到的 ctx.currentTime
let _sfxClockWallAt = 0;            // v19.28：上次观测时的墙钟（Date.now）
let _sfxStalled = false;            // v19.28：当前 context 是否判定为「音频线程没在推进」
let _sfxReviveAt = 0;               // v19.28：上次唤醒音频流的时间
let _sfxLastResumeAt = 0;           // v19.28：上次 resume 尝试的时间（节流，避免挂起期间堆积一堆 promise）
let _sfxWatchTimer = 0;             // v19.28：排音后的时钟看门狗
let _noiseBuffer = null;
let _lastSfxAt = {};
let _lastToastAt = {};
let _lastHeartbeatAt = 0;
let _lastNewRecords = {};

function expSafeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
}
function expSafeSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}
function expSafeJson(raw, fallback) {
    if (!raw) return fallback;
    try {
        const v = JSON.parse(raw);
        return (v && typeof v === 'object') ? v : fallback;
    } catch (e) { return fallback; }
}
// 绑定串 = [Ctrl+][Alt+][Shift+][Meta+]<KeyboardEvent.code>；修饰键必须按固定顺序且不重复。
function shortcutComboParts(code) {
    if (typeof code !== 'string' || !code) return null;
    const parts = code.split('+');
    const base = parts.pop();
    if (!base || !SHORTCUT_CODE_RE.test(base)) return null;
    if (base === 'Unidentified' || base === 'Dead' || base === 'Process') return null;
    if (SHORTCUT_MODIFIER_KEY_RE.test(base)) return null;   // 修饰键本身不能当主键
    let last = -1;
    for (const mod of parts) {
        const idx = SHORTCUT_MODIFIERS.indexOf(mod);
        if (idx < 0 || idx <= last) return null;
        last = idx;
    }
    return { mods: parts, base: base };
}
function isValidShortcutCode(code) { return !!shortcutComboParts(code); }
// 当前按键的绑定串（Ctrl→Alt→Shift→Meta 固定顺序；与绑定串比较时必须完全一致，含修饰键）
function shortcutComboOfEvent(e) {
    if (!e || !e.code || !SHORTCUT_CODE_RE.test(String(e.code))) return '';
    let combo = '';
    if (e.ctrlKey) combo += 'Ctrl+';
    if (e.altKey) combo += 'Alt+';
    if (e.shiftKey) combo += 'Shift+';
    if (e.metaKey) combo += 'Meta+';
    return combo + e.code;
}
function shortcutActionOfEvent(e) {
    const combo = shortcutComboOfEvent(e);
    if (!combo) return null;
    const map = getShortcutMap();
    return SHORTCUT_ACTIONS.find(a => map[a.id] && map[a.id] === combo) || null;
}
function shortcutMatches(actionId, e) {
    const combo = shortcutComboOfEvent(e);
    if (!combo) return false;
    const map = getShortcutMap();
    return !!map[actionId] && map[actionId] === combo;
}
// 归一化：非法值回默认；重复键只保留第一个动作，其余置空（避免两个动作抢同一个键）。
function normalizeShortcutMap(raw) {
    const defaults = defaultShortcutMap();
    const out = {};
    const used = new Set();
    for (const action of SHORTCUT_ACTIONS) {
        const hasRaw = raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, action.id);
        let code = hasRaw ? raw[action.id] : defaults[action.id];
        if (code === '') { out[action.id] = ''; continue; }
        if (!isValidShortcutCode(code)) code = defaults[action.id];
        if (code && used.has(code)) code = '';
        out[action.id] = code || '';
        if (code) used.add(code);
    }
    return out;
}
function shortcutLabel(code) {
    if (!code) return '未绑定';
    const parsed = shortcutComboParts(code);
    if (parsed && parsed.mods.length) return parsed.mods.join('+') + '+' + shortcutBaseLabel(parsed.base);
    return shortcutBaseLabel(code);
}
function shortcutBaseLabel(code) {
    const map = {
        Escape: 'Esc', Space: '空格', Enter: 'Enter', Tab: 'Tab', Backspace: '退格', Delete: 'Del',
        ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
        Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins',
        NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -',
        NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
        Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
        BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`'
    };
    if (map[code]) return map[code];
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1];
    m = /^Digit([0-9])$/.exec(code);
    if (m) return m[1];
    m = /^Numpad([0-9])$/.exec(code);
    if (m) return 'Num ' + m[1];
    m = /^F([0-9]{1,2})$/.exec(code);
    if (m) return 'F' + m[1];
    return code;
}
function shortcutActionById(id) {
    return SHORTCUT_ACTIONS.find(a => a.id === id) || null;
}
function getShortcutMap() {
    return Object.assign({}, loadExperienceSettings().shortcuts);
}
// 设置侧边栏「音效 / 画面」分组恢复默认：只重置本页字段，不碰其它分页与快捷键。
function resetExperienceSettingsGroup(group) {
    const patch = {};
    if (group === 'audio') {
        patch.sfxVolume = EXPERIENCE_DEFAULTS.sfxVolume;
        patch.haptics = EXPERIENCE_DEFAULTS.haptics;
    } else if (group === 'visual') {
        patch.fx = EXPERIENCE_DEFAULTS.fx;
        patch.colorblind = EXPERIENCE_DEFAULTS.colorblind;
        patch.font = EXPERIENCE_DEFAULTS.font;
        patch.reducedMotionFollow = EXPERIENCE_DEFAULTS.reducedMotionFollow;
    }
    if (Object.keys(patch).length) saveExperienceSettings(patch);
    return patch;
}

// ---------- 设置读写 ----------
function loadExperienceSettings() {
    if (experienceSettings) return experienceSettings;
    const saved = expSafeJson(expSafeGet(EXPERIENCE_SETTINGS_KEY), {});
    const next = Object.assign({}, EXPERIENCE_DEFAULTS);
    // v19.12：音效开关升级为音量档（0 关 / 1 小 / 2 中 / 3 大）。
    // 旧存档只有 boolean sfx：false→0，true→默认大（3），避免升级后反而变小。
    if (typeof saved.sfxVolume === 'number' && saved.sfxVolume >= 0 && saved.sfxVolume <= 3) {
        next.sfxVolume = Math.round(saved.sfxVolume);
    } else if (typeof saved.sfx === 'boolean') {
        next.sfxVolume = saved.sfx ? EXPERIENCE_DEFAULTS.sfxVolume : 0;
    }
    if (typeof saved.haptics === 'boolean') next.haptics = saved.haptics;
    if (saved.fx === 'full' || saved.fx === 'lite' || saved.fx === 'reduced') next.fx = saved.fx;
    if (typeof saved.colorblind === 'boolean') next.colorblind = saved.colorblind;
    if (saved.font === 'normal' || saved.font === 'large') next.font = saved.font;
    if (typeof saved.reducedMotionFollow === 'boolean') next.reducedMotionFollow = saved.reducedMotionFollow;
    next.shortcuts = normalizeShortcutMap(saved.shortcuts);
    experienceSettings = next;
    return experienceSettings;
}
function saveExperienceSettings(patch) {
    const patchObj = patch || {};
    const next = Object.assign({}, loadExperienceSettings(), patchObj);
    // 兼容旧调用：只传 { sfx:boolean } 时折算成音量档
    if (patchObj.sfxVolume === undefined && typeof patchObj.sfx === 'boolean') {
        next.sfxVolume = patchObj.sfx ? EXPERIENCE_DEFAULTS.sfxVolume : 0;
    }
    // 枚举值兜底，防止本地存储被手改后进入非法分支
    if (next.fx !== 'full' && next.fx !== 'lite' && next.fx !== 'reduced') next.fx = 'full';
    if (next.font !== 'normal' && next.font !== 'large') next.font = 'normal';
    if (typeof next.sfxVolume !== 'number' || !isFinite(next.sfxVolume)) next.sfxVolume = EXPERIENCE_DEFAULTS.sfxVolume;
    next.sfxVolume = Math.max(0, Math.min(3, Math.round(next.sfxVolume)));
    next.sfx = next.sfxVolume > 0; // 兼容旧字段/旧调用
    next.haptics = !!next.haptics;
    next.colorblind = !!next.colorblind;
    next.reducedMotionFollow = !!next.reducedMotionFollow;
    next.shortcuts = normalizeShortcutMap(next.shortcuts);
    experienceSettings = next;
    expSafeSet(EXPERIENCE_SETTINGS_KEY, JSON.stringify(next));
    applyExperienceSettings();
    updateSfxMasterGain();
    return next;
}
function getExperienceSetting(key) { return loadExperienceSettings()[key]; }
function systemReducedMotion() {
    try {
        return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { return false; }
}
// 实际生效的特效强度：设置=跟随系统且系统要求减少动态 → reduced
function fxLevel() {
    const s = loadExperienceSettings();
    if (s.reducedMotionFollow && systemReducedMotion()) return 'reduced';
    return s.fx;
}
function sfxEnabled() { return loadExperienceSettings().sfxVolume > 0; }
function sfxVolumeLevel() { return loadExperienceSettings().sfxVolume; }
function sfxVolumeGain() { return SFX_VOLUME_GAIN[sfxVolumeLevel()] || 0; }
function hapticsEnabled() { return !!loadExperienceSettings().haptics; }
function colorBlindEnabled() { return !!loadExperienceSettings().colorblind; }
function largeFontEnabled() { return loadExperienceSettings().font === 'large'; }

function applyExperienceSettings() {
    if (typeof document === 'undefined' || !document.body) return;
    const body = document.body;
    const s = loadExperienceSettings();
    const level = fxLevel();
    body.classList.toggle('fx-lite', level === 'lite');
    body.classList.toggle('fx-reduced', level === 'reduced');
    body.classList.toggle('cb-mode', !!s.colorblind);
    body.classList.toggle('font-large', s.font === 'large');
    body.classList.toggle('sfx-off', !(s.sfxVolume > 0));
    if (document.documentElement) {
        if (document.documentElement.classList) document.documentElement.classList.toggle('fx-reduced', level === 'reduced');
        if (document.documentElement.dataset) {
            document.documentElement.dataset.fx = level;
            document.documentElement.dataset.sfxVolume = String(s.sfxVolume);
        }
    }
    updateShortcutHints();
}
// v19.29：HUD 快捷键提示条跟随自定义绑定实时更新（改键后不用刷新页面）
function updateShortcutHints() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const map = getShortcutMap();
    const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    const handIds = ['hand1', 'hand2', 'hand3', 'hand4', 'hand5', 'hand6'];
    const handIsDefault = handIds.every((id, i) => map[id] === 'Digit' + (i + 1));
    const handKeys = handIds.map(id => map[id]).filter(Boolean);
    setText('hudHintHand', handIsDefault ? '1-6' : (handKeys.length ? handKeys.map(shortcutLabel).join('/') : '—'));
    setText('hudHintSkill', map.skill ? shortcutLabel(map.skill) : '—');
    setText('hudHintDiscard', map.discard ? shortcutLabel(map.discard) : '—');
    setText('hudHintCancel', map.cancel ? shortcutLabel(map.cancel) : '—');
}

// ---------- 合成音效（WebAudio，零外部资产）----------
function resetSfxBus() {
    _sfxMaster = null;
    _sfxCompressor = null;
    _sfxBusCtx = null;
}
function sfxResetClockWatch() {
    _sfxClockCtx = null;
    _sfxClockAt = 0;
    _sfxClockWallAt = 0;
    _sfxStalled = false;
}
// 刚恢复/刚唤醒时重新取基准（仍绑定当前 context）：让「恢复后的第一声」放行，又不至于永久相信一个卡死的时钟。
function sfxRebaseClockWatch(ctx) {
    if (!ctx) { sfxResetClockWatch(); return; }
    _sfxClockCtx = ctx;
    _sfxClockAt = (typeof ctx.currentTime === 'number') ? ctx.currentTime : 0;
    _sfxClockWallAt = Date.now();
    _sfxStalled = false;
}
// 记录已排入、尚未响完的源节点：时钟停走/切后台时可整体撤销，避免「解冻瞬间一起爆」。
function sfxTrackNode(ctx, node) {
    if (!ctx || !node) return;
    const now = Date.now();
    _sfxNodes = _sfxNodes.filter(entry => now - entry.at < 4000);
    _sfxNodes.push({ ctx: ctx, node: node, at: now });
    if (_sfxNodes.length > SFX_NODE_MAX) _sfxNodes.splice(0, _sfxNodes.length - SFX_NODE_MAX);
}
function sfxCancelScheduled(ctx) {
    const keep = [];
    _sfxNodes.forEach(entry => {
        if (!ctx || entry.ctx !== ctx) { keep.push(entry); return; }
        try { entry.node.stop(0); } catch (e) { /* 已结束/不支持 stop 时忽略 */ }
    });
    _sfxNodes = keep;
}
// 以 ctx.currentTime 为唯一权威：state === 'running' 不代表音频线程真的在推进
// （Chromium 会在音频设备真正就绪前就把 state 置为 running，这期间 currentTime 冻结，
//   排进去的音会全攒在同一时刻，等设备启动/切页唤醒时一起响——这就是「切到别的网页才响」）。
function sfxClockWatch(ctx) {
    if (!ctx) return false;
    const t = (typeof ctx.currentTime === 'number') ? ctx.currentTime : 0;
    const wall = Date.now();
    if (_sfxClockCtx !== ctx) {
        _sfxClockCtx = ctx; _sfxClockAt = t; _sfxClockWallAt = wall; _sfxStalled = false;
        return true;
    }
    if (t > _sfxClockAt + 1e-4) {
        _sfxClockAt = t; _sfxClockWallAt = wall; _sfxStalled = false;
        return true;
    }
    if (wall - _sfxClockWallAt < SFX_CLOCK_STALL_MS) return true;   // 同一 tick 内连排（AOE 多段）属正常
    _sfxStalled = true;
    return false;
}
// 音频流卡住时的唤醒：suspend → resume 会强制浏览器重建输出流（等价于手动切一次后台再回来）。
function sfxReviveContext(ctx) {
    if (!ctx) return;
    const now = Date.now();
    if (now - _sfxReviveAt < SFX_REVIVE_MIN_MS) return;
    _sfxReviveAt = now;
    _sfxLastResumeAt = now;
    const done = () => { sfxRebaseClockWatch(ctx); };
    try {
        if (typeof ctx.suspend === 'function' && typeof ctx.resume === 'function') {
            const p = ctx.suspend();
            if (p && typeof p.then === 'function') { p.then(() => ctx.resume()).then(done).catch(done); return; }
        }
        const r = ctx.resume();
        if (r && typeof r.then === 'function') r.then(done).catch(done); else done();
    } catch (e) { done(); }
}
// v19.28：resume 尝试节流——挂起期间每次操作都 new 一个 promise + 回调会堆积，且没有意义。
function sfxResumeContext(ctx) {
    if (!ctx || typeof ctx.resume !== 'function') return null;
    const now = Date.now();
    if (now - _sfxLastResumeAt < SFX_RESUME_MIN_MS) return null;
    _sfxLastResumeAt = now;
    try { return ctx.resume(); } catch (e) { return null; }
}
// 每次排音后挂 400ms 看门狗：currentTime 没前进就说明这一声其实没被渲染，
// 立刻撤销（否则它会一直挂在音频线程里，等某次切页/唤醒时迟到大响）。
function sfxArmClockWatchdog(ctx) {
    if (!ctx || typeof setTimeout !== 'function') return;
    if (_sfxWatchTimer) { try { clearTimeout(_sfxWatchTimer); } catch (e) {} _sfxWatchTimer = 0; }
    const base = (typeof ctx.currentTime === 'number') ? ctx.currentTime : 0;
    _sfxWatchTimer = setTimeout(() => {
        _sfxWatchTimer = 0;
        try {
            if (_audioCtx !== ctx) return;
            if (ctx.state !== 'running') return;
            if (typeof ctx.currentTime === 'number' && ctx.currentTime > base + 1e-4) return;
            sfxCancelScheduled(ctx);
            sfxReviveContext(ctx);
        } catch (e) { /* 忽略 */ }
    }, SFX_CLOCK_STALL_MS);
}
function ensureAudioContext() {
    if (!sfxEnabled()) return null;
    if (_audioCtx && _audioCtx.state === 'closed') {
        // v19.16：context 被浏览器/设备切换关闭后必须重建总线，否则新 context 的音仍接到旧 destination（静音）
        _audioCtx = null;
        resetSfxBus();
        _pendingSfxName = null;
        _sfxNodes = [];
        sfxResetClockWatch();
    }
    if (_audioCtx) return _audioCtx;
    const Ctx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    if (!Ctx) return null;
    // v19.28：显式 interactive 延迟档（部分设备默认档延迟偏大）；不支持参数构造的浏览器回退无参构造。
    try { _audioCtx = new Ctx({ latencyHint: 'interactive' }); } catch (e) { _audioCtx = null; }
    if (!_audioCtx) { try { _audioCtx = new Ctx(); } catch (e) { _audioCtx = null; } }
    if (_audioCtx) { resetSfxBus(); sfxResetClockWatch(); }
    return _audioCtx;
}
// v19.12：音效总线——所有短音先过主增益（音量档）再经压缩器，避免单音增益过大削波。
function ensureSfxBus(ctx) {
    if (!ctx) return null;
    if (_sfxMaster && _sfxBusCtx === ctx) return _sfxMaster;
    try {
        resetSfxBus();
        _sfxMaster = ctx.createGain();
        _sfxMaster.gain.value = sfxVolumeGain();
        let tail = _sfxMaster;
        if (typeof ctx.createDynamicsCompressor === 'function') {
            _sfxCompressor = ctx.createDynamicsCompressor();
            try {
                // v19.16：从「重压缩」改为峰值限制器——只削掉超过 -3dB 的瞬态，不再把整段音效压小/泵动。
                // 旧参数 threshold=-14 / ratio=4 / release=0.25 会把 firstBlood、execute、AOE 叠音持续压掉，
                // 表现为「时大时小、有时像没声」。
                _sfxCompressor.threshold.value = -3;
                _sfxCompressor.knee.value = 0;
                _sfxCompressor.ratio.value = 12;
                _sfxCompressor.attack.value = 0.001;
                _sfxCompressor.release.value = 0.08;
            } catch (e) { /* 参数不支持时用默认值 */ }
            _sfxMaster.connect(_sfxCompressor);
            tail = _sfxCompressor;
        }
        tail.connect(ctx.destination);
        _sfxBusCtx = ctx;
    } catch (e) {
        resetSfxBus();
        return null;
    }
    return _sfxMaster;
}
function sfxDestination(ctx) {
    return ensureSfxBus(ctx) || ctx.destination;
}
function updateSfxMasterGain() {
    if (!_sfxMaster) return;
    try { _sfxMaster.gain.value = sfxVolumeGain(); } catch (e) { /* 忽略 */ }
}
function expTone(ctx, start, freq, dur, type, gain, endFreq) {
    try {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, freq), start);
        if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.1), start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(g);
        g.connect(sfxDestination(ctx));
        osc.start(start);
        osc.stop(start + dur + 0.03);
        sfxTrackNode(ctx, osc);            // v19.28：登记以便卡死/切后台时撤销
    } catch (e) { /* 单个音效失败不影响其它音 */ }
}
function expNoise(ctx, start, dur, gain, cutoff) {
    try {
        if (!_noiseBuffer || _noiseBuffer.sampleRate !== ctx.sampleRate) {
            const len = Math.max(1, Math.floor(ctx.sampleRate * 0.22));
            _noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = _noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = _noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoff || 1400, start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(Math.max(0.0002, gain || 0.06), start);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        src.connect(filter); filter.connect(g); g.connect(sfxDestination(ctx));
        src.start(start); src.stop(start + dur + 0.02);
        sfxTrackNode(ctx, src);            // v19.28：登记以便卡死/切后台时撤销
    } catch (e) { /* 忽略 */ }
}
// v19.28：挂起时只「短时」补播一次——resume 可能是几毫秒后 resolve，也可能是很久以后
// （浏览器重新评估音频许可/切页/设备唤醒时才 resolve）。超过 SFX_PENDING_MAX_MS 的请求一律丢弃，
// 这样既保住「刚恢复时的第一声」，又不会出现「操作完很久、切到别的网页才突然响」。
function sfxQueuePending(ctx, name) {
    _pendingSfxName = name;
    _pendingSfxAt = Date.now();
    if (!ctx || typeof ctx.resume !== 'function') { _pendingSfxName = null; return; }
    const p = sfxResumeContext(ctx);       // 已有在途 resume 时返回 null：沿用它的回调，不再堆一个
    if (!p || typeof p.then !== 'function') return;
    p.then(() => {
        const pending = _pendingSfxName;
        const fresh = !!pending && (Date.now() - _pendingSfxAt) <= SFX_PENDING_MAX_MS;
        _pendingSfxName = null;
        if (!fresh || ctx.state !== 'running') return;
        sfxRebaseClockWatch(ctx);      // 刚恢复：重新取时钟基准
        try { playSfx(pending, true); } catch (e) { /* 忽略 */ }
    }).catch(() => { _pendingSfxName = null; });
}
function playSfx(name, retry) {
    if (!sfxEnabled()) return;
    // v19.28：页面在后台时既不发声也不排队——「切到别的网页时游戏还在响」就是从这里堵住的。
    if (typeof document !== 'undefined' && document.hidden) { _pendingSfxName = null; return; }
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state !== 'running') {
        if (!retry) sfxQueuePending(ctx, name);
        return;
    }
    if (!retry && !sfxClockWatch(ctx)) {
        // 音频线程没在推进：这一声排进去也只会迟到（并和其它音攒成一团），撤销已有排音并唤醒音频流。
        sfxCancelScheduled(ctx);
        _pendingSfxName = null;
        sfxReviveContext(ctx);
        return;
    }
    _pendingSfxName = null;
    const now = Date.now();
    // 同一音效 40ms 内只播一次，避免 AOE 多段命中叠成噪音（恢复补播不受此限）
    if (!retry && _lastSfxAt[name] && now - _lastSfxAt[name] < 40) return;
    _lastSfxAt[name] = now;
    const t = (typeof ctx.currentTime === 'number' ? ctx.currentTime : 0) + 0.006;
    switch (name) {
        case 'place':
            expTone(ctx, t, 120, 0.13, 'sine', 0.15, 70);
            expTone(ctx, t + 0.012, 190, 0.09, 'triangle', 0.06, 100);
            break;
        case 'attack':
            expNoise(ctx, t, 0.055, 0.055, 1800);
            expTone(ctx, t, 330, 0.075, 'sawtooth', 0.055, 120);
            break;
        case 'kill':
            expTone(ctx, t, 440, 0.075, 'triangle', 0.10);
            expTone(ctx, t + 0.075, 660, 0.075, 'triangle', 0.10);
            expTone(ctx, t + 0.15, 880, 0.11, 'triangle', 0.10, 990);
            break;
        case 'firstBlood':
            expTone(ctx, t, 78, 0.22, 'sine', 0.20, 44);
            expNoise(ctx, t, 0.12, 0.06, 700);
            expTone(ctx, t + 0.10, 520, 0.26, 'triangle', 0.085, 580);
            break;
        case 'execute':
            expTone(ctx, t, 98, 0.46, 'triangle', 0.16, 52);
            expTone(ctx, t + 0.035, 196, 0.30, 'sine', 0.07, 130);
            expNoise(ctx, t + 0.05, 0.16, 0.07, 900);
            expTone(ctx, t + 0.16, 740, 0.20, 'sine', 0.055, 480);
            break;
        case 'victory':
            [523, 659, 784, 1047].forEach((f, i) => expTone(ctx, t + i * 0.115, f, 0.22, 'triangle', 0.10));
            expTone(ctx, t + 0.46, 1319, 0.34, 'sine', 0.075);
            break;
        case 'defeat':
            [392, 330, 262].forEach((f, i) => expTone(ctx, t + i * 0.15, f, 0.26, 'triangle', 0.09, f * 0.97));
            break;
        case 'draw':
            expTone(ctx, t, 392, 0.20, 'sine', 0.08);
            expTone(ctx, t + 0.14, 392, 0.24, 'sine', 0.07);
            break;
        case 'heartbeat':
            expTone(ctx, t, 58, 0.12, 'sine', 0.13, 42);
            expTone(ctx, t + 0.19, 54, 0.14, 'sine', 0.10, 38);
            break;
        case 'achievement':
            [784, 1047, 1319].forEach((f, i) => expTone(ctx, t + i * 0.09, f, 0.16, 'triangle', 0.08));
            break;
        case 'tutorial':
            expTone(ctx, t, 660, 0.10, 'sine', 0.07);
            expTone(ctx, t + 0.09, 880, 0.15, 'sine', 0.07);
            break;
        case 'warning':
            expTone(ctx, t, 220, 0.14, 'square', 0.05, 180);
            break;
        default:
            expTone(ctx, t, 300, 0.06, 'sine', 0.04);
    }
    sfxArmClockWatchdog(ctx);              // v19.28：确认这一声真的开始渲染，否则撤销
}
function vibrate(kind) {
    if (!hapticsEnabled()) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const patterns = {
        place: [8],
        attack: [12],
        kill: [18, 40, 18],
        execute: [30, 45, 60],
        victory: [40, 60, 40, 60, 90],
        defeat: [70, 40, 120],
        heartbeat: [18, 120, 18],
        achievement: [20, 40, 20, 40, 30],
        tutorial: [12]
    };
    try { navigator.vibrate(patterns[kind] || 15); } catch (e) { /* 忽略 */ }
}

// ---------- 节流 toast（静默拒绝清零用）----------
function showAttentionToast(msg, opts) {
    const options = opts || {};
    const key = options.key || String(msg);
    const throttle = typeof options.throttleMs === 'number' ? options.throttleMs : 1000;
    const now = Date.now();
    if (_lastToastAt[key] && now - _lastToastAt[key] < throttle) return;
    _lastToastAt[key] = now;
    const fn = (options.local && typeof showLocalToast === 'function') ? showLocalToast
        : (typeof showToast === 'function' ? showToast : null);
    if (fn) fn(msg, options.duration || 1400);
}

// ---------- 体验设置面板 ----------
function expSettingsRow(labelText, hintText, controlEl) {
    const row = document.createElement('div');
    row.className = 'exp-row';
    const copy = document.createElement('div');
    copy.className = 'exp-copy';
    const label = document.createElement('div');
    label.className = 'exp-label';
    label.textContent = labelText;
    copy.appendChild(label);
    if (hintText) {
        const hint = document.createElement('div');
        hint.className = 'exp-hint';
        hint.textContent = hintText;
        copy.appendChild(hint);
    }
    const control = document.createElement('label');
    control.className = 'exp-control';
    control.appendChild(controlEl);
    row.appendChild(copy);
    row.appendChild(control);
    return row;
}
function expCheckbox(checked, onChange) {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!checked;
    cb.onchange = () => onChange(!!cb.checked);
    return cb;
}
function expSelect(value, options, onChange) {
    const sel = document.createElement('select');
    sel.className = 'exp-select';
    options.forEach(opt => {
        const el = document.createElement('option');
        el.value = opt.value;
        el.textContent = opt.label;
        if (opt.value === value) el.selected = true;
        sel.appendChild(el);
    });
    sel.onchange = () => onChange(sel.value);
    return sel;
}
// ---------- 快捷键设置 / 捕获 / 全局分发 ----------
let _activeShortcutCapture = null;
function cleanupShortcutCapture() {
    const active = _activeShortcutCapture;
    if (!active) return;
    _activeShortcutCapture = null;
    try { document.removeEventListener('keydown', active.onKey, true); } catch (e) {}
    try {
        if (active.btn && active.btn.isConnected) {
            active.btn.classList.remove('capturing');
            active.btn.textContent = shortcutLabel(loadExperienceSettings().shortcuts[active.action.id]);
        }
        if (active.hint && active.hint.isConnected) {
            active.hint.textContent = active.action.desc;
            if (active.hint.classList) active.hint.classList.remove('exp-hint-error');
        }
    } catch (e) {}
}
function beginShortcutCapture(action, btn, hint) {
    cleanupShortcutCapture();
    if (!action || !btn) return;
    const setHint = (text, error) => {
        if (!hint) return;
        hint.textContent = text;
        hint.classList.toggle('exp-hint-error', !!error);
    };
    const onKey = (e) => {
        if (!btn.isConnected) { cleanupShortcutCapture(); return; }
        if (e.repeat) { e.preventDefault(); e.stopPropagation(); return; }
        const key = e.key || '';
        if (key === 'Escape' || key === 'Esc') {
            e.preventDefault(); e.stopPropagation();
            cleanupShortcutCapture();
            return;
        }
        if (key === 'Tab') { e.preventDefault(); e.stopPropagation(); return; }
        if (key === 'Backspace' || key === 'Delete') {
            e.preventDefault(); e.stopPropagation();
            const map = getShortcutMap();
            map[action.id] = '';
            saveExperienceSettings({ shortcuts: map });
            cleanupShortcutCapture();
            if (hint && hint.isConnected) { hint.textContent = '已解绑；点按钮可重新设置'; hint.classList.remove('exp-hint-error'); }
            return;
        }
        // v19.29：支持 Ctrl/Alt/Shift/Meta 组合键。只按住修饰键时继续等待主键。
        if (!e.code || SHORTCUT_MODIFIER_KEY_RE.test(e.code)) {
            e.preventDefault(); e.stopPropagation();
            setHint(trText('再按一个非修饰键（例如 Alt+E）', 'Press a non-modifier key (e.g. Alt+E)'), false);
            return;
        }
        const combo = shortcutComboOfEvent(e);
        if (!isValidShortcutCode(combo)) {
            e.preventDefault(); e.stopPropagation();
            setHint(trText('这个键不支持，请换一个', 'Unsupported key, try another'), true);
            return;
        }
        const map = getShortcutMap();
        const owner = SHORTCUT_ACTIONS.find(a => a.id !== action.id && map[a.id] === combo);
        if (owner) {
            e.preventDefault(); e.stopPropagation();
            setHint(`该键已被「${owner.label}」使用，请换一个`, true);
            return;
        }
        e.preventDefault(); e.stopPropagation();
        map[action.id] = combo;
        saveExperienceSettings({ shortcuts: map });
        cleanupShortcutCapture();
    };
    _activeShortcutCapture = { action, btn, hint, onKey };
    btn.classList.add('capturing');
    btn.textContent = trText('按下按键…', 'Press a key…');
    setHint(trText('可直接按一个键，也可组合 Ctrl/Alt/Shift（如 Alt+E）；Esc 取消、Backspace 解绑', 'Press a key or a combo (e.g. Alt+E); Esc cancel · Backspace unbind'), false);
    try { document.addEventListener('keydown', onKey, true); } catch (e) {}
}
function expRunShortcut(action) {
    if (!action) return;
    if (action.id === 'endTurn') {
        const btn = document.getElementById('endTurnBtn');
        if (btn) btn.click();
        return;
    }
    if (action.id === 'cancel') {
        if (typeof cancelPendingInteraction === 'function' && cancelPendingInteraction()) return;
        if (typeof selectHandCard === 'function' && typeof gameState !== 'undefined' && gameState && gameState.selectedCardIdx !== -1) {
            selectHandCard(-1);
            if (typeof renderUI === 'function') renderUI();
        }
        return;
    }
    if (action.id.indexOf('hand') === 0) {
        const idx = Number(action.id.slice(4)) - 1;
        const cards = document.querySelectorAll('#handCards .card');
        if (cards && cards[idx]) cards[idx].click();
        return;
    }
    if (action.id === 'cardPool') { if (typeof showCardPool === 'function') showCardPool(); return; }
    if (action.id === 'pokedex') { if (typeof showPokedex === 'function') showPokedex(); return; }
    if (action.id === 'equipmentShop') { if (typeof openEquipmentShop === 'function') openEquipmentShop(); return; }
    if (action.id === 'settings') { if (typeof openUserSettings === 'function') openUserSettings(); return; }
}
function expHandleShortcut(e) {
    if (!e || e.defaultPrevented || e.repeat || e.isComposing) return;
    const target = e.target;
    if (target) {
        const tag = String(target.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
    }
    if (typeof document === 'undefined' || !document.body) return;
    // 弹窗/等待室/设置面板/图鉴等打开时，快捷键不抢按键（Escape 仍由各弹层自己处理）
    if (typeof hasBlockingOverlayDom === 'function' && hasBlockingOverlayDom()) return;
    if (typeof gameState === 'undefined' || !gameState) return;
    if (typeof isModalLockedByRealOverlay === 'function' && isModalLockedByRealOverlay()) return;
    const action = shortcutActionOfEvent(e);
    if (!action) return;
    // v19.29：技能/弃牌的执行在 ui-overlay（依赖其闭包与门禁），这里只放行不拦截，
    // 让事件继续冒泡到 window 的 onGlobalKeydown —— 否则自定义成普通键时会被这里吞掉。
    if (action.overlay) return;
    e.preventDefault();
    e.stopPropagation();
    try { expRunShortcut(action); } catch (err) { /* 快捷键失败不影响游戏 */ }
}

function buildExperienceSettingsSection(onChanged, groupId) {
    // 重建设置面板（切页签/恢复默认）时先结束上一次的快捷键捕获，避免监听器指向旧按钮。
    cleanupShortcutCapture();
    const group = groupId || 'all';
    const want = (id) => group === 'all' || group === id;
    const s = loadExperienceSettings();
    const section = document.createElement('div');
    section.className = 'settings-section experience-section';
    if (section.dataset) section.dataset.expGroup = group;
    const h3 = document.createElement('h3');
    h3.textContent = group === 'audio' ? trText('🎛️ 音效与反馈', '🎛️ Audio & Feedback')
        : group === 'visual' ? trText('🖥️ 画面与辅助', '🖥️ Visual & Accessibility')
        : group === 'shortcuts' ? trText('⌨️ 快捷键', '⌨️ Shortcuts')
        : trText('🎛️ 体验设置', '🎛️ Experience');
    section.appendChild(h3);

    const note = document.createElement('div');
    note.className = 'exp-note';
    const refreshNote = () => {
        if (group === 'shortcuts') {
            note.textContent = trText('快捷键只保存在本机；点击键位后按新键（可组合 Ctrl/Alt/Shift，如 Alt+E），Esc 取消捕获，Backspace 解绑。未绑定的动作按原键不再生效。', 'Shortcuts are local-only. Click a key then press the new key (combos like Alt+E supported); Esc cancels, Backspace unbinds. Unbound actions ignore the old key.');
            return;
        }
        const levelText = fxLevel() === 'reduced' ? '减弱（减少动态）' : (fxLevel() === 'lite' ? '精简' : '完整');
        const vol = sfxVolumeLevel();
        const volText = vol > 0 ? `音量${SFX_VOLUME_LABELS[vol] || '中'}` : '关闭';
        if (group === 'audio') {
            note.textContent = `当前生效：音效${volText} · 震动${hapticsEnabled() ? '开' : '关'}`;
        } else if (group === 'visual') {
            note.textContent = `当前生效：特效${levelText} · ${colorBlindEnabled() ? '色盲辅助开' : '标准配色'} · ${largeFontEnabled() ? '大字号' : '标准字号'}`;
        } else {
            note.textContent = `当前生效：音效${volText} · 特效${levelText} · ${colorBlindEnabled() ? '色盲辅助开' : '标准配色'} · ${largeFontEnabled() ? '大字号' : '标准字号'}`;
        }
    };
    refreshNote();

    const apply = (patch) => {
        saveExperienceSettings(patch);
        refreshNote();
        if (typeof onChanged === 'function') onChanged();
    };

    if (want('audio')) {
        const sfxOptions = SFX_VOLUME_LABELS.map((label, i) => ({ value: String(i), label: i === 0 ? '关闭' : label }));
        section.appendChild(expSettingsRow('🔊 音效音量', '整体音量档；大 = 系统音量较低时也更容易听到，关闭 = 静音（零外部音频文件）', expSelect(String(s.sfxVolume), sfxOptions, v => apply({ sfxVolume: Number(v) }))));
        section.appendChild(expSettingsRow('📳 震动反馈', '击杀 / 斩杀 / 胜利时短震（不支持的设备自动跳过）', expCheckbox(s.haptics, v => apply({ haptics: v }))));
    }
    if (want('visual')) {
        section.appendChild(expSettingsRow('✨ 特效强度', '减弱会关闭粒子与脉冲动画，保留静态高亮', expSelect(s.fx, [
            { value: 'full', label: '完整' },
            { value: 'lite', label: '精简' },
            { value: 'reduced', label: '减弱' }
        ], v => apply({ fx: v }))));
        section.appendChild(expSettingsRow('🎨 色盲辅助', '在攻击/技能/移动高亮上叠加 ⚔ / ✦ / ➤ 形状符号', expCheckbox(s.colorblind, v => apply({ colorblind: v }))));
        section.appendChild(expSettingsRow('🔠 字号', '放大单位名、手牌、战报与结算文字', expSelect(s.font, [
            { value: 'normal', label: '标准' },
            { value: 'large', label: '大' }
        ], v => apply({ font: v }))));
        section.appendChild(expSettingsRow('🎞️ 跟随系统减少动态', '系统开启「减少动态效果」时，本游戏自动用减弱特效', expCheckbox(s.reducedMotionFollow, v => apply({ reducedMotionFollow: v }))));
    }
    if (want('shortcuts')) {
        // v19.21：快捷键。点击键位按钮后直接按新键；Esc 取消捕获，Backspace 解绑。
        const scHead = document.createElement('div');
        scHead.className = 'exp-subhead';
        scHead.innerHTML = trText('⌨️ 快捷键 <span>点击键位后按新键，可组合 Ctrl/Alt/Shift（如 Alt+E）</span>', '⌨️ Shortcuts <span>Click a key, press a key or combo (e.g. Alt+E)</span>');
        section.appendChild(scHead);
        const scRows = [];
        const refreshShortcutRows = () => {
            const map = getShortcutMap();
            scRows.forEach(({ action, btn, hint }) => {
                if (!_activeShortcutCapture || _activeShortcutCapture.action.id !== action.id) {
                    btn.textContent = shortcutLabel(map[action.id]);
                }
                btn.title = trText(`${action.label}：${shortcutLabel(map[action.id])}`, `${action.label}: ${shortcutLabel(map[action.id])}`);
            });
        };
        SHORTCUT_ACTIONS.forEach(action => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'exp-shortcut-btn';
            btn.setAttribute('aria-label', trText(`设置${action.label}快捷键`, `Set ${action.label} shortcut`));
            const row = expSettingsRow(action.label, action.desc, btn);
            const hint = row.querySelector('.exp-hint');
            scRows.push({ action, btn, hint });
            btn.onclick = () => beginShortcutCapture(action, btn, hint);
            section.appendChild(row);
        });
        refreshShortcutRows();
        const scReset = document.createElement('button');
        scReset.type = 'button';
        scReset.className = 'custom-modal-btn settings-btn exp-shortcut-reset';
        scReset.textContent = trText('恢复默认快捷键', 'Restore default shortcuts');
        scReset.onclick = () => {
            cleanupShortcutCapture();
            saveExperienceSettings({ shortcuts: defaultShortcutMap() });
            refreshShortcutRows();
        };
        section.appendChild(scReset);
        section.__cleanupShortcuts = cleanupShortcutCapture;
    }
    section.appendChild(note);
    return section;
}

function openExperienceSettings() {
    if (typeof document === 'undefined') return;
    if (document.querySelector('.experience-settings-overlay')) return;
    const overlay = document.createElement('div');
    overlay.className = 'rank-overlay settings-overlay experience-settings-overlay';
    const panel = document.createElement('div');
    panel.className = 'rank-modal settings-modal';
    const h2 = document.createElement('h2');
    h2.textContent = trText('🎛️ 体验设置', '🎛️ Experience Settings');
    panel.appendChild(h2);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rank-close-btn';
    closeBtn.textContent = '✕';
    panel.appendChild(closeBtn);
    const who = document.createElement('div');
    who.className = 'settings-who';
    who.textContent = trText('这些设置只保存在本机浏览器，不影响对局结算与联机协议。', 'Saved locally only; does not affect combat or online rules.');
    panel.appendChild(who);
    panel.appendChild(buildExperienceSettingsSection());
    const resetRow = document.createElement('div');
    resetRow.className = 'exp-reset-row';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'custom-modal-btn settings-btn';
    resetBtn.textContent = trText('恢复默认', 'Restore Defaults');
    resetBtn.onclick = () => {
        saveExperienceSettings(Object.assign({}, EXPERIENCE_DEFAULTS));
        close();
        openExperienceSettings();
    };
    resetRow.appendChild(resetBtn);
    panel.appendChild(resetRow);
    const close = () => {
        cleanupShortcutCapture();
        if (overlay.parentNode) overlay.remove();
        window.removeEventListener('keydown', onKey);
        if (typeof releaseModalLockIfNoOverlay === 'function') releaseModalLockIfNoOverlay();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeBtn.onclick = close;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    window.addEventListener('keydown', onKey);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
}

// ---------- 个人最佳 / 结算个人时刻 ----------
function defaultPersonalBest() {
    return {
        maxKillStreak: 0,
        maxExecutes: 0,
        fastestFloorMs: 0,
        wins: 0,
        matches: 0,
        winStreak: 0,
        bestWinStreak: 0,
        totalKills: 0,
        totalExecutes: 0
    };
}
function loadPersonalBest() {
    const saved = expSafeJson(expSafeGet(PERSONAL_BEST_KEY), {});
    const base = defaultPersonalBest();
    Object.keys(base).forEach(k => {
        if (typeof saved[k] === 'number' && isFinite(saved[k]) && saved[k] >= 0) base[k] = saved[k];
    });
    return base;
}
function savePersonalBest(best) { expSafeSet(PERSONAL_BEST_KEY, JSON.stringify(best)); }
function formatDuration(ms) {
    const total = Math.max(0, Math.round((ms || 0) / 1000));
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return m > 0 ? `${m}分${String(sec).padStart(2, '0')}秒` : `${sec}秒`;
}
function experienceRecapSides(winnerSide) {
    const online = typeof networkActive === 'function' && networkActive();
    const vsAI = typeof aiSide === 'number' && aiSide >= 0;
    if (online || vsAI) return [getLocalSide()];
    if (typeof gameMode !== 'undefined' && gameMode === 'roguelike') return [0];
    if (typeof gameState !== 'undefined' && gameState && gameState.mode === 'roguelike') return [0];
    // 热座：两人共用设备，双方高光都展示
    if (winnerSide === 0 || winnerSide === 1) return [winnerSide, 1 - winnerSide];
    return [0, 1];
}
function experienceSideName(side) { return side === 0 ? '蓝方' : '红方'; }
function experienceTopUnit(stats, side, field) {
    let top = null;
    const bucket = stats && stats[field];
    if (!bucket) return null;
    Object.keys(bucket).forEach(key => {
        const data = bucket[key];
        if (!data || data.side !== side) return;
        const value = field === 'unitDamage' ? (data.damage || 0) : (data.count || 0);
        if (!top || value > top.value) top = { name: data.name || String(key).split('|')[1] || String(key), value: value };
    });
    return top;
}
function experienceAssistTotal(stats, side) {
    let total = 0;
    const bucket = stats && stats.unitAssists;
    if (!bucket) return 0;
    Object.keys(bucket).forEach(key => {
        const data = bucket[key];
        if (data && data.side === side) total += (data.count || 0);
    });
    return total;
}
function experienceOnMatchEnd(winnerSide, stats) {
    experienceTrackMatchPressure();
    _lastNewRecords = {};
    // 测试模式是开发者污染局：不计入个人最佳/成就，避免刷纪录
    if (typeof gameState !== 'undefined' && gameState && gameState.isTestMode) return loadPersonalBest();
    const best = loadPersonalBest();
    const sides = experienceRecapSides(winnerSide);
    const maxStreak = Math.max.apply(null, sides.map(side => (stats && stats.maxKillStreak && stats.maxKillStreak[side]) || 0).concat([0]));
    const maxExec = Math.max.apply(null, sides.map(side => (stats && stats.executes && stats.executes[side]) || 0).concat([0]));
    if (maxStreak > best.maxKillStreak) { best.maxKillStreak = maxStreak; _lastNewRecords.streak = true; }
    if (maxExec > best.maxExecutes) { best.maxExecutes = maxExec; _lastNewRecords.execute = true; }

    const online = typeof networkActive === 'function' && networkActive();
    const vsAI = typeof aiSide === 'number' && aiSide >= 0;
    const hotseat = !online && !vsAI;
    const localSide = getLocalSide();
    best.matches += 1;
    if (hotseat) {
        if (winnerSide === 0 || winnerSide === 1) { best.wins += 1; best.winStreak += 1; }
        else best.winStreak = 0;
    } else if (winnerSide === localSide) {
        best.wins += 1;
        best.winStreak += 1;
    } else if (winnerSide !== -1) {
        best.winStreak = 0;
    }
    best.bestWinStreak = Math.max(best.bestWinStreak || 0, best.winStreak || 0);
    const statSide = (hotseat && (winnerSide === 0 || winnerSide === 1)) ? winnerSide : localSide;
    best.totalKills += (stats && stats.unitsKilled && stats.unitsKilled[statSide]) || 0;
    best.totalExecutes += (stats && stats.executes && stats.executes[statSide]) || 0;
    savePersonalBest(best);

    const won = hotseat ? (winnerSide === 0 || winnerSide === 1) : (winnerSide === localSide);
    // v19.6 成就口径：胜/负按本机阵营判定（热座共用设备时以结算时当前回合方为本机）
    const localWon = (winnerSide === localSide);
    const localLost = (winnerSide === 0 || winnerSide === 1) && winnerSide !== localSide;
    const st = stats || {};
    const gateRow = localSide === 0 ? 3 : 1;
    const enemyAtGate = !!(gameState && gameState.units || []).some(u => u.side === 1 - localSide && u.life > 0 && !u.pendingRevive && u.row === gateRow);
    experienceEvaluateAchievements({
        type: 'matchEnd',
        winnerSide: winnerSide,
        localSide: localSide,
        hotseat: hotseat,
        stats: st,
        won: localWon,
        lost: localLost,
        winStreak: best.winStreak,
        best: best,
        mode: (gameState && gameState.mode) || (typeof gameMode !== 'undefined' ? gameMode : null),
        aiDifficulty: vsAI && typeof aiDifficulty !== 'undefined' ? aiDifficulty : null,
        totalDeaths: ((st.unitsLost && st.unitsLost[0]) || 0) + ((st.unitsLost && st.unitsLost[1]) || 0),
        localLost: (st.unitsLost && st.unitsLost[localSide]) || 0,
        damageTaken: (st.damageTaken && st.damageTaken[localSide]) || 0,
        enemyAtGate: enemyAtGate
    });
    return best;
}
function buildRecapPersonalHtml(winnerSide, stats) {
    if (!stats) stats = {};
    const sides = experienceRecapSides(winnerSide);
    const multi = sides.length > 1;
    const best = loadPersonalBest();
    let blocks = '';
    sides.forEach(side => {
        const maxStreak = (stats.maxKillStreak && stats.maxKillStreak[side]) || 0;
        const streakName = (stats.maxKillStreakName && stats.maxKillStreakName[side]) || '';
        const executes = (stats.executes && stats.executes[side]) || 0;
        const topDamage = experienceTopUnit(stats, side, 'unitDamage');
        const assists = experienceAssistTotal(stats, side);
        const baseDamage = (stats.baseDamage && stats.baseDamage[side]) || 0;
        const chips = [];
        if (maxStreak > 0) chips.push(`<span class="recap-chip">🔥 最高连杀 ${maxStreak}${streakName ? ` · ${escapeHtml(streakName)}` : ''}</span>`);
        if (executes > 0) chips.push(`<span class="recap-chip">💀 斩杀 ${executes}</span>`);
        if (topDamage && topDamage.value > 0) chips.push(`<span class="recap-chip">⚔️ 输出核心 ${escapeHtml(topDamage.name)} · ${topDamage.value}</span>`);
        if (assists > 0) chips.push(`<span class="recap-chip">🤝 助攻 ${assists}</span>`);
        if (baseDamage > 0) chips.push(`<span class="recap-chip">🏰 本体伤害 ${baseDamage}</span>`);
        const comeback = (stats.comebackKills && stats.comebackKills[side]) || 0;
        if (comeback > 0) chips.push(`<span class="recap-chip">🌙 残血反杀 ${comeback}</span>`);
        if (chips.length === 0) chips.push('<span class="recap-chip muted">本局暂无高光数据</span>');
        const title = multi ? experienceSideName(side) : '你的高光';
        blocks += `<div class="recap-personal-block"><div class="recap-personal-title">${title}</div><div class="recap-chips">${chips.join('')}</div>`;
        if (winnerSide === -1) {
            blocks += '<div class="recap-comfort draw">🤝 双方都守住了最后一口气，这一局没有失败者。</div>';
        } else if (side === 1 - winnerSide) {
            const closest = (stats.minEnemyBaseHp && stats.minEnemyBaseHp[side]) || 0;
            let comfort = '这一局结束了，但你的操作已经留下痕迹。下一局换个节奏再来。';
            if (closest > 0 && closest <= 3) comfort = `最接近的一刻：你把对方城池打到只剩 ${closest} 血，离翻盘只差最后一击。`;
            else if (closest > 0 && closest <= 6) comfort = `最接近的一刻：你把对方城池压到 ${closest} 血，离胜利只差几步。`;
            else if (maxStreak >= 3) comfort = `你打出过 ${maxStreak} 连杀，手感已经在了，下一局继续。`;
            blocks += `<div class="recap-comfort">🌙 ${comfort}</div>`;
        } else {
            blocks += '<div class="recap-comfort win">🏆 你把优势兑现成了胜利。</div>';
        }
        blocks += '</div>';
    });
    let bestLine = `个人最佳：最高连杀 ${best.maxKillStreak} · 单局斩杀 ${best.maxExecutes}`;
    if (best.fastestFloorMs > 0) bestLine += ` · 最快通层 ${formatDuration(best.fastestFloorMs)}`;
    if (_lastNewRecords.streak || _lastNewRecords.execute) {
        bestLine += ' <span class="recap-new-record">🎉 新纪录</span>';
    }
    return `<div class="recap-section recap-personal-section"><h3>✨ ${multi ? '本局高光' : '属于你的时刻'}</h3>${blocks}<div class="recap-best-line">${bestLine}</div></div>`;
}
function experienceRegisterKill(ctx) {
    if (!ctx) return;
    experienceEvaluateAchievements(Object.assign({ type: 'kill' }, ctx));
}
// 试炼塔单层通关：记录「最快通层」（从本层战斗开始到胜利）
function experienceRecordRoguelikeFloorClear(ms) {
    if (!(ms > 0)) return;
    if (typeof gameState !== 'undefined' && gameState && gameState.isTestMode) return;
    const best = loadPersonalBest();
    if (!best.fastestFloorMs || ms < best.fastestFloorMs) {
        best.fastestFloorMs = ms;
        _lastNewRecords = { floor: true };
        savePersonalBest(best);
        experienceEvaluateAchievements({ type: 'roguelike', fastestFloorMs: ms });
    }
}

// ---------- 引导：斩杀线首次教学气泡 ----------
function maybeShowLethalTip() {
    if (expSafeGet(LETHAL_TIP_KEY) === '1') return;
    if (typeof document === 'undefined') return;
    expSafeSet(LETHAL_TIP_KEY, '1');
    const el = document.createElement('div');
    el.className = 'lethal-tip';
    el.innerHTML = '<b>💀 斩杀线</b><span>金红双环 = 本次攻击必死；血条上的金色段 = 预计造成的伤害。点它就能完成击杀。</span>';
    document.body.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, 7000);
}

// ---------- 紧张感反馈 ----------
function isMutualThreat() {
    try {
        if (typeof gameState === 'undefined' || !gameState || !gameState.players) return false;
        const local = getLocalSide();
        const p = gameState.players[local], e = gameState.players[1 - local];
        return !!(p && e && p.hp > 0 && e.hp > 0 && p.hp <= 3 && e.hp <= 3);
    } catch (e) { return false; }
}
// 个人时刻：记录双方「曾把对方城池压到的最低生命」。只在主机/本地记账，客机快照不反写。
function experienceTrackMatchPressure() {
    if (typeof gameState === 'undefined' || !gameState || !gameState.players || !gameState.matchStats) return;
    if (typeof networkIsGuest === 'function' && networkIsGuest()) return;
    const st = gameState.matchStats;
    if (!st.minEnemyBaseHp) st.minEnemyBaseHp = {0: 0, 1: 0};
    for (let side = 0; side < 2; side++) {
        const enemy = gameState.players[1 - side];
        if (!enemy || typeof enemy.hp !== 'number') continue;
        if (!st.minEnemyBaseHp[side]) st.minEnemyBaseHp[side] = enemy.maxHp || 10;
        const hp = Math.max(0, enemy.hp);
        if (hp < st.minEnemyBaseHp[side]) st.minEnemyBaseHp[side] = hp;
    }
}
function experienceTensionTick() {
    if (typeof document === 'undefined' || typeof gameState === 'undefined' || !gameState || !gameState.players) return;
    experienceTrackMatchPressure();
    const local = getLocalSide();
    const blueCard = document.querySelector('.player-card-blue');
    const redCard = document.querySelector('.player-card-red');
    [blueCard, redCard].forEach((card, side) => {
        if (!card || !card.classList) return;
        const p = gameState.players[side];
        card.classList.toggle('low-base-hp', !!(p && p.hp > 0 && p.hp <= 3));
    });
    const p = gameState.players[local];
    if (p && p.hp > 0 && p.hp <= 3) {
        const now = Date.now();
        if (now - _lastHeartbeatAt > 2600) {
            _lastHeartbeatAt = now;
            if (typeof playSfx === 'function') playSfx('heartbeat');
        }
    }
}

// ---------- 教程正向反馈 ----------
function experienceTutorialStepComplete() {
    if (typeof document === 'undefined') return;
    const panel = document.getElementById('tutorialGuidePanel');
    if (panel) {
        panel.classList.add('tutorial-step-complete');
        setTimeout(() => { try { panel.classList.remove('tutorial-step-complete'); } catch (e) {} }, 720);
    }
    if (typeof playSfx === 'function') playSfx('tutorial');
    if (typeof vibrate === 'function') vibrate('tutorial');
}
function experienceTutorialFinished() {
    if (typeof playSfx === 'function') playSfx('victory');
    experienceEvaluateAchievements({ type: 'tutorial' });
}

// ---------- v19.6 成就记账辅助（纯展示/成就口径，不参与结算）----------
function expTrackDamageTaken(side, amt) {
    if (!(amt > 0) || (side !== 0 && side !== 1)) return;
    const st = (typeof gameState !== 'undefined') && gameState && gameState.matchStats;
    if (!st) return;
    if (!st.damageTaken) st.damageTaken = {0: 0, 1: 0};
    st.damageTaken[side] = (st.damageTaken[side] || 0) + amt;
}
function expTrackTurnKill(side) {
    if (side !== 0 && side !== 1) return;
    const st = (typeof gameState !== 'undefined') && gameState && gameState.matchStats;
    if (!st) return;
    if (!st.turnKills) st.turnKills = {0: 0, 1: 0};
    st.turnKills[side] = (st.turnKills[side] || 0) + 1;
}

// ---------- 成就（v19.6 重做：分类 / 隐藏名称只显示条件 / 档位 / 角色连杀）----------
// 徽章墙只展示「获取条件」，不展示成就名（名称仅在解锁 toast 揭晓）；按类别分组、行内对齐。
const ACHIEVEMENT_CATS = [
    { id: 'start', name: '🌱 启程' },
    { id: 'mode', name: '🎮 模式与联机' },
    { id: 'tower', name: '🗼 试炼塔' },
    { id: 'streak', name: '🔥 连杀' },
    { id: 'card', name: '⚔️ 角色连杀' },
    { id: 'tactic', name: '🛡️ 战术与承伤' }
];
function loadAchievements() {
    const saved = expSafeJson(expSafeGet(ACHIEVEMENTS_KEY), {});
    return {
        unlocked: (saved && saved.unlocked && typeof saved.unlocked === 'object') ? saved.unlocked : {},
        tiers: (saved && saved.tiers && typeof saved.tiers === 'object') ? saved.tiers : {},
        progress: (saved && saved.progress && typeof saved.progress === 'object') ? saved.progress : {}
    };
}
function saveAchievements(data) { expSafeSet(ACHIEVEMENTS_KEY, JSON.stringify(data)); }
function achProgress(data) {
    if (!data.progress) data.progress = {};
    const p = data.progress;
    if (!p.aiWins || typeof p.aiWins !== 'object') p.aiWins = {};
    if (typeof p.endlessWins !== 'number') p.endlessWins = 0;
    if (typeof p.maxStreak !== 'number') p.maxStreak = 0;
    return p;
}
function achToast(def, tier) {
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.className = 'achievement-toast';
    // v19.14：不再用固定 64px 步长；按上一条弹窗的实际底部 + 8px 堆叠，兼容统一高度/长文案换行
    const existingToasts = document.querySelectorAll('.achievement-toast');
    const lastToast = existingToasts.length ? existingToasts[existingToasts.length - 1] : null;
    if (lastToast) {
        const lastRect = lastToast.getBoundingClientRect();
        el.style.top = Math.max(8, Math.round(lastRect.bottom + 8)) + 'px';
    }
    const tierTxt = (def.tier && tier > 0) ? `（${tier}/${def.tier.steps.length} 档）` : '';
    el.innerHTML = `<span class="ach-toast-icon">${def.icon}</span><span><b>成就解锁 · ${escapeHtml(def.name)}${tierTxt}</b><i>${escapeHtml(def.desc)}</i></span>`;
    document.body.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, 3600);
    if (typeof playSfx === 'function') playSfx('achievement');
    if (typeof vibrate === 'function') vibrate('achievement');
}
function experienceEvaluateAchievements(ctx) {
    if (typeof ACHIEVEMENT_DEFS === 'undefined' || !Array.isArray(ACHIEVEMENT_DEFS)) return;
    if (!ctx) return;
    const data = loadAchievements();
    const p = achProgress(data);
    let changed = false;
    // 累计进度（人机难度胜场 / 单人无限胜场 / 历史最高连杀）——即使本局无新解锁也要落盘
    if (ctx.type === 'matchEnd') {
        if (ctx.won && ctx.mode === 'ai' && ctx.aiDifficulty && !p.aiWins[ctx.aiDifficulty]) { p.aiWins[ctx.aiDifficulty] = 1; changed = true; }
        if (ctx.won && ctx.mode === 'endless') { p.endlessWins = (p.endlessWins || 0) + 1; changed = true; }
    }
    if (ctx.type === 'kill' && ctx.side === getLocalSide() && (ctx.streak || 0) > p.maxStreak) { p.maxStreak = ctx.streak || 0; changed = true; }
    for (const def of ACHIEVEMENT_DEFS) {
        try {
            if (def.tier) {
                const v = def.tier.value(ctx, p) || 0;
                let cur = data.tiers[def.id] || 0;
                while (cur < def.tier.steps.length && v >= def.tier.steps[cur]) {
                    cur++; data.tiers[def.id] = cur; data.unlocked[def.id] = Date.now(); changed = true;
                    achToast(def, cur);
                }
            } else if (typeof def.test === 'function' && def.test(ctx, p)) {
                if (!data.unlocked[def.id]) { data.unlocked[def.id] = Date.now(); changed = true; achToast(def, 0); }
            }
        } catch (e) { /* 单条成就判断失败不影响其它 */ }
    }
    if (changed) saveAchievements(data);
}
function experienceUnlockAchievement(id) {
    // 测试模式不写成就，避免开发者工具污染本机纪录
    if (typeof gameState !== 'undefined' && gameState && gameState.isTestMode) return false;
    if (typeof ACHIEVEMENT_DEFS === 'undefined' || !Array.isArray(ACHIEVEMENT_DEFS)) return false;
    const def = ACHIEVEMENT_DEFS.find(d => d.id === id);
    if (!def) return false;
    const data = loadAchievements();
    if (data.unlocked[id]) return false;
    data.unlocked[id] = Date.now();
    if (def.tier) data.tiers[id] = def.tier.steps.length;
    saveAchievements(data);
    achToast(def, def.tier ? def.tier.steps.length : 0);
    return true;
}
// 角色连杀阈值：先按「主定位」定档，再在同档内看击杀能力。
// v19.11 重审：输出位才承担 5/7/9；抗伤/功能/辅助位主定位不是连杀，原则上 3；
//   只有「抗伤位里确实有稳定伤害/攻击成长」的少数特例给 5（重斧兵=玩家锚点5、枷锁猎手=2伤+永久攻速）。
//   9 = 输出位·击杀雪崩（AOE/多段爆发 + 击杀成长/刷新）
//   7 = 输出位·高效多杀（强 AOE/2 伤多段/真伤狙击/连射）
//   5 = 输出位·标准输出，或抗伤位特例
//   3 = 抗伤/功能/辅助位（主定位不靠连杀），或低输出/一次性输出位
// 玩家指定锚点：斧兵=3、重斧兵=5、弩手=3、双剑=5；设计特例：镜中人=9、燕隼=9。
const CARD_STREAK_OVERRIDE = {
    // 9：输出位·击杀雪崩（AOE/多段爆发 + 击杀成长/刷新）
    '血舞': 9, '三刀': 9, '镜中人': 9, '暴食者': 9, '剑客': 9, '燕隼': 9,
    // 7：输出位·高效多杀（强 AOE/2 伤多段/真伤狙击/连射）
    '猫': 7, '公主': 7, '火神': 7, '愤怒者': 7, '银运': 7, '射手座': 7, '戟兵': 7, '标枪手': 7, '涅墨西斯': 7, '鞑靼': 7, '占星师': 7,
    // 5：输出位·标准输出，或抗伤位中具备稳定伤害/攻击成长的特例
    '重斧兵': 5, '骑士': 5, '枷锁猎手': 5, '斩月': 5, '影舞姬': 5, '懒惰者': 5, '傲慢者': 5, '超雄': 5, '追刃': 5, '双剑': 5, '掠影': 5, '游击兵': 5,
    '双刀': 5, '赫尔墨斯': 5, '天秤座': 5, '水瓶座': 5, '狮子座': 5, '炮手': 5, '天蝎座': 5, '大力士': 5, '魔矢人': 5, '炽炎射手': 5, '绫罗': 5,
    '弓箭手': 5, '通讯员': 5, '旋斧人': 5, '琴魔': 5, '风女': 5,
    // 3：抗伤/功能/辅助位（主定位不靠连杀），或低输出/一次性输出位
    '芭蕾舞者': 3, '凤凰座': 3, '飞马座': 3, '天龙座': 3, '天鹅座': 3, '爱神': 3, '纱琳': 3, '参谋': 3, '国王': 3, '赫菲斯托斯': 3, '不死鸟': 3, '强欲者': 3,
    '色欲者': 3, '斧兵': 3, '塞壬': 3, '号角兵': 3, '鹰眼': 3, '机车党': 3, '麻木者': 3, '炸弹兵': 3, '骷髅': 3, '雷兵': 3, '摩羯座': 3, '巨蟹座': 3,
    '白羊座': 3, '双鱼座': 3, '金牛座': 3, '处女座': 3, '双子座': 3, '魔女': 3, '反击兵': 3, '同化师': 3, '士兵': 3, '蟑螂': 3, '猎人': 3, '酒鬼': 3,
    '鼓手': 3, '牛仔': 3, '狂战士': 3, '盾兵': 3, '奴隶': 3, '巫师': 3, '禁卫': 3, '风兵': 3, '火人': 3, '费者': 3, '弩手': 3, '法师': 3,
    '雅典娜': 3, '刀魔': 3, '蔷薇': 3, '斯巴达': 3
};
// v19.8：每个角色连杀成就都有专属名称（唯一、贴合角色机制/风味）
const CARD_STREAK_NAME_OVERRIDE = {
    '爱神': '红线连牵', '傲慢者': '傲慢的代价', '不死鸟': '余烬复燃', '参谋': '运筹帷幄', '超雄': '超雄之怒',
    '炽炎射手': '炽炎连珠', '处女座': '圣盾裁决', '刀魔': '魔影三叠', '盾兵': '盾墙推进', '法师': '奥术连弹',
    '反击兵': '蓄势反戈', '飞马座': '天马踏阵', '费者': '费尽击杀', '风兵': '风刃连袭', '风女': '风之挽歌',
    '凤凰座': '涅槃焚阵', '斧兵': '三板斧', '弓箭手': '连珠箭', '公主': '王室号令', '鼓手': '战鼓催征',
    '国王': '王权征伐', '号角兵': '号角连营', '赫菲斯托斯': '锻炉火花', '枷锁猎手': '破枷追猎', '禁卫': '禁卫肃清',
    '酒鬼': '醉里挑灯', '巨蟹座': '蟹钳连夹', '骷髅': '白骨复起', '狂战士': '狂怒不息', '懒惰者': '懒者一击',
    '绫罗': '绫罗缠魂', '麻木者': '麻木不仁', '摩羯座': '摩羯冲阵', '魔女': '魔女低语', '魔矢人': '魔矢封喉',
    '牛仔': '套索连拽', '奴隶': '奴隶翻身', '炮手': '炮火覆盖', '强欲者': '贪欲无厌', '蔷薇': '蔷薇带刺',
    '塞壬': '海妖之歌', '纱琳': '定身咒连', '射手座': '连射穿杨', '狮子座': '狮王巡猎', '士兵': '步兵操典',
    '双鱼座': '双鱼幻灭', '双子座': '双子幻影', '斯巴达': '斯巴达盾击', '天秤座': '天秤衡杀', '通讯员': '通讯连击',
    '同化师': '同化蔓延', '巫师': '巫师转嫁', '雅典娜': '雅典娜之盾', '鹰眼': '鹰眼锁定', '影舞姬': '影舞连翩',
    '占星师': '星坠连占', '蟑螂': '蟑螂不死', '追刃': '追刃不舍',
    '白羊座': '白羊踩踏', '愤怒者': '怒火燎原', '赫尔墨斯': '神使疾行', '火人': '烈焰焚身', '机车党': '机车冲撞',
    '戟兵': '戟尖真伤', '金牛座': '金牛天罚', '雷兵': '地雷连爆', '猎人': '亡语点杀', '涅墨西斯': '因果狙击',
    '骑士': '骑士秒杀', '琴魔': '琴音杀阵', '色欲者': '邪吻夺舍', '双剑': '双剑横扫', '天鹅座': '黑天鹅哀歌',
    '天蝎座': '蝎毒噬心', '游击兵': '游击突袭', '炸弹兵': '自爆艺术', '重斧兵': '重斧开山',
    '标枪手': '突刺贯阵', '大力士': '抱摔连投', '火神': '火神强化', '掠影': '掠影无痕', '猫': '九命猫爪',
    '弩手': '重弩连射', '三刀': '三刀流', '双刀': '双刀流', '水瓶座': '水瓶横扫', '天龙座': '龙焰焚野',
    '旋斧人': '旋斧风暴', '银运': '银运暴击', '斩月': '斩月连斩', '鞑靼': '铳枪扫荡',
    '暴食者': '暴食盛宴', '剑客': '剑刃成长', '镜中人': '镜像幻影', '血舞': '血舞旋刃', '燕隼': '灵动之翼',
    '芭蕾舞者': '芭蕾双旋'
};
const CARD_AOE_SET = new Set(['剑客', '双刀', '三刀', '旋斧人', '水瓶座', '火神', '镜中人', '燕隼', '银运', '鞑靼', '大力士', '标枪手', '天鹅座', '天龙座', '雷兵', '龙兵']);
const CARD_REFRESH_SET = new Set(['燕隼', '游击兵', '暴食者', '血舞', '剑客', '赫尔墨斯', '镜中人']);
const CARD_EXTRA_KILLERS = new Set(['天龙座', '天鹅座', '雷兵', '机车党', '炸弹兵', '火人', '白羊座', '金牛座', '涅墨西斯', '天蝎座', '斩月', '猎人']);
function cardKillCapable(card) {
    if (!card) return false;
    return (card.dmgValue || 0) > 0 || card.onDeathPassive === 'execute' || CARD_EXTRA_KILLERS.has(card.name);
}
function cardStreakThreshold(card) {
    if (CARD_STREAK_OVERRIDE[card.name]) return CARD_STREAK_OVERRIDE[card.name];
    // v19.10：新卡上线前请像本轮一样在 CARD_STREAK_OVERRIDE 逐卡登记；下面仅作未登记兜底。
    const score = (card.dmgValue || 0) + (1 + (card.extraAttacks || 0)) * 2
        + (CARD_AOE_SET.has(card.name) ? 3 : 0) + (CARD_REFRESH_SET.has(card.name) ? 3 : 0)
        + (card.dmgType === '🔪' ? 1 : 0);
    return score >= 9 ? 9 : score >= 7 ? 7 : score >= 5 ? 5 : 3;
}
function buildCardStreakDefs() {
    const out = [];
    if (typeof CARD_LIBRARY === 'undefined' || !Array.isArray(CARD_LIBRARY)) return out;
    for (const card of CARD_LIBRARY) {
        if (!card || card.token || !cardKillCapable(card)) continue;
        const th = cardStreakThreshold(card);
        out.push({
            id: 'streak_' + card.id, icon: '⚔️', cat: 'card',
            streakNeed: th, cardName: card.name,
            name: CARD_STREAK_NAME_OVERRIDE[card.name] || `${card.name}·${th}连杀`,
            desc: `使用「${card.name}」达成 ${th} 连杀`,
            test: c => c.type === 'kill' && c.side === getLocalSide() && c.killerName === card.name && (c.streak || 0) >= th
        });
    }
    // v19.8：角色连杀按「所需连杀数 → 角色名称」排序，徽章墙同序展示
    out.sort((a, b) => (a.streakNeed - b.streakNeed) || a.cardName.localeCompare(b.cardName, 'zh'));
    return out;
}
const ACHIEVEMENT_FIXED_DEFS = [
    { id: 'taste_blood', icon: '🩸', cat: 'start', name: '鲜血的味道？', desc: '在游戏内首次造成或被造成击杀', test: c => c.type === 'kill' && c.firstBlood },
    { id: 'village', icon: '🎓', cat: 'start', name: '并不一般的新手村', desc: '完成新手教程', test: c => c.type === 'tutorial' },
    { id: 'full_pool', icon: '📦', cat: 'mode', name: '庞大的卡池……', desc: '完成一局全卡池模式', test: c => c.type === 'matchEnd' && c.mode === 'full' },
    { id: 'custom_deck', icon: '🃏', cat: 'mode', name: '享受构筑吧', desc: '完成一局自定义卡组模式', test: c => c.type === 'matchEnd' && c.mode === 'custom' },
    { id: 'ai_short', icon: '🤖', cat: 'mode', name: '短视的人机', desc: '每在一个人机难度获胜一次 +1 档（简单/普通/困难/大师）', tier: { steps: [1, 2, 3, 4], value: (c, p) => Object.keys(p.aiWins || {}).length } },
    { id: 'online', icon: '🌐', cat: 'mode', name: '天涯若比邻', desc: '成功远程联机', test: c => c.type === 'online' },
    { id: 'dragon_tamer', icon: '🐉', cat: 'mode', name: '驯龙高手', desc: '单人无限模式获胜 1 / 5 / 10 次各 +1 档', tier: { steps: [1, 5, 10], value: (c, p) => p.endlessWins || 0 } },
    { id: 'tower_easy', icon: '🗼', cat: 'tower', name: '破败的高塔', desc: '在 easy 难度登顶试炼塔', test: c => c.type === 'roguelike' && c.towerWon && c.difficulty === 'Easy' },
    { id: 'tower_normal', icon: '🗼', cat: 'tower', name: '尘封的史诗', desc: '在 normal 难度登顶试炼塔', test: c => c.type === 'roguelike' && c.towerWon && c.difficulty === 'Normal' },
    { id: 'tower_hard', icon: '🗼', cat: 'tower', name: '奴役的回响', desc: '在 hard 难度登顶试炼塔', test: c => c.type === 'roguelike' && c.towerWon && c.difficulty === 'Hard' },
    { id: 'tower_lunatic', icon: '🗼', cat: 'tower', name: '狂乱舞步', desc: '在 lunatic 难度登顶试炼塔', test: c => c.type === 'roguelike' && c.towerWon && c.difficulty === 'Lunatic' },
    { id: 'extra_enter', icon: '🪞', cat: 'tower', name: 'TA是我吗？', desc: '进入 extra 层', test: c => c.type === 'extraEnter' },
    { id: 'extra_win', icon: '👑', cat: 'tower', name: '我可不会这么蠢！', desc: '通过 extra 层', test: c => c.type === 'roguelike' && c.extraWon },
    { id: 'extra_lose', icon: '🌫️', cat: 'tower', name: '被残影吞噬……', desc: '在 extra 层被击败', test: c => c.type === 'roguelike' && c.extraLost },
    { id: 'streak_master', icon: '🔥', cat: 'streak', name: '连杀高手', desc: '每达成 3 / 5 / 7 / 9 连杀 +1 档', tier: { steps: [3, 5, 7, 9], value: (c, p) => p.maxStreak || 0 } },
    { id: 'gate', icon: '🏰', cat: 'tactic', name: '兵临城下', desc: '首次将自己的单位移动到敌方城下', test: c => c.type === 'move' && c.side === getLocalSide() && c.row === (c.side === 0 ? 1 : 3) },
    { id: 'human_wave', icon: '🌊', cat: 'tactic', name: '人海战术', desc: '单局死亡单位超过 15 个并获胜', test: c => c.type === 'matchEnd' && c.won && (c.totalDeaths || 0) > 15 },
    { id: 'grinder', icon: '🔪', cat: 'tactic', name: '绞肉机', desc: '单局死亡单位超过 15 个并失败', test: c => c.type === 'matchEnd' && c.lost && (c.totalDeaths || 0) > 15 },
    { id: 'god_favour', icon: '✨', cat: 'tactic', name: '神眷众人', desc: '单局不死亡任何一个单位并获胜', test: c => c.type === 'matchEnd' && c.won && (c.localLost || 0) === 0 },
    { id: 'bronze_wall', icon: '🛡️', cat: 'tactic', name: '铜墙铁壁', desc: '单局承受不少于 25 点伤害并获胜', test: c => c.type === 'matchEnd' && c.won && (c.damageTaken || 0) >= 25 },
    { id: 'turtle', icon: '🐢', cat: 'tactic', name: '缩头乌龟', desc: '单局承受不少于 25 点伤害并失败', test: c => c.type === 'matchEnd' && c.lost && (c.damageTaken || 0) >= 25 },
    { id: 'stubborn', icon: '🧱', cat: 'tactic', name: '顽固的防线', desc: '单局承受不少于 40 点伤害', test: c => c.type === 'matchEnd' && (c.damageTaken || 0) >= 40 },
    { id: 'east_wind', icon: '🌬️', cat: 'tactic', name: '东风破', desc: '单回合击杀场上至少一半敌方且总数不少于 5', test: c => c.type === 'kill' && c.side === getLocalSide() && (c.turnKills || 0) >= 5 && (c.turnKills || 0) * 2 >= (c.enemyAtStart || 0) },
    { id: 'capture_king', icon: '♟️', cat: 'tactic', name: '擒贼先擒王', desc: '在敌方单位处于我方城下时获胜', test: c => c.type === 'matchEnd' && c.won && c.enemyAtGate }
];
const ACHIEVEMENT_DEFS = ACHIEVEMENT_FIXED_DEFS.concat(buildCardStreakDefs());

// ---------- 成就墙（隐藏名称、只显示条件；分类分组、行内对齐）----------
function openAchievements() {
    if (typeof document === 'undefined') return;
    if (document.querySelector('.achievement-overlay')) return;
    const data = loadAchievements();
    const p = achProgress(data);
    const unlockedCount = ACHIEVEMENT_DEFS.filter(d => data.unlocked[d.id]).length;
    const overlay = document.createElement('div');
    overlay.className = 'rank-overlay achievement-overlay';
    const panel = document.createElement('div');
    panel.className = 'rank-modal achievement-modal';
    panel.innerHTML = `<h2>🏅 成就徽章墙</h2><div class="achievement-count">已解锁 ${unlockedCount} / ${ACHIEVEMENT_DEFS.length} · 点击分类可折叠</div>`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rank-close-btn';
    closeBtn.textContent = '✕';
    panel.appendChild(closeBtn);
    panel.appendChild(buildAchievementsList());
    const close = () => {
        if (overlay.parentNode) overlay.remove();
        window.removeEventListener('keydown', onKey);
        if (typeof releaseModalLockIfNoOverlay === 'function') releaseModalLockIfNoOverlay();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeBtn.onclick = close;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    window.addEventListener('keydown', onKey);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
}

// 成就列表 DOM（分类分组 + 三列对齐 + 隐藏名称只显示条件）；徽章墙与设置侧边栏「成就」页共用
function buildAchievementsList() {
    const data = loadAchievements();
    const p = achProgress(data);
    const collapsed = loadAchCollapsed();
    const list = document.createElement('div');
    list.className = 'achievement-list';
    ACHIEVEMENT_CATS.forEach(cat => {
        const defs = ACHIEVEMENT_DEFS.filter(d => d.cat === cat.id);
        if (!defs.length) return;
        const isCollapsed = !!collapsed[cat.id];
        // v19.9：分类头为折叠按钮（▸/▾ + 该类解锁计数），折叠状态本机持久化
        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'achievement-cat' + (isCollapsed ? ' collapsed' : '');
        head.setAttribute('aria-expanded', String(!isCollapsed));
        const catUnlocked = defs.filter(d => data.unlocked[d.id]).length;
        head.innerHTML = `<span class="ach-cat-caret">${isCollapsed ? '▸' : '▾'}</span><span class="ach-cat-name">${escapeHtml(cat.name)}</span><span class="ach-cat-count">${catUnlocked}/${defs.length}</span>`;
        const body = document.createElement('div');
        body.className = 'achievement-cat-body';
        if (isCollapsed) body.hidden = true;
        head.onclick = () => {
            const nowCollapsed = !body.hidden;
            body.hidden = nowCollapsed;
            head.classList.toggle('collapsed', nowCollapsed);
            head.setAttribute('aria-expanded', String(!nowCollapsed));
            const caret = head.querySelector('.ach-cat-caret');
            if (caret) caret.textContent = nowCollapsed ? '▸' : '▾';
            const c = loadAchCollapsed();
            if (nowCollapsed) c[cat.id] = 1; else delete c[cat.id];
            saveAchCollapsed(c);
        };
        list.appendChild(head);
        defs.forEach(def => {
            const on = !!data.unlocked[def.id];
            const tier = data.tiers[def.id] || 0;
            const row = document.createElement('div');
            row.className = 'achievement-row' + (on ? ' unlocked' : ' locked');
            let status;
            if (def.tier) {
                status = `<span class="ach-tier">${'◆'.repeat(tier)}${'◇'.repeat(def.tier.steps.length - tier)}</span>`;
            } else {
                status = `<span class="ach-state">${on ? '✓' : '🔒'}</span>`;
            }
            let desc = def.desc;
            if (def.id === 'streak_master') desc += ` · 历史最高 ${p.maxStreak || 0} 连杀`;
            // v19.9：成就墙显示名称 + 获取条件；未解锁名称为「解锁后揭晓」，解锁后显示真名
            row.innerHTML = `<span class="ach-icon">${on ? def.icon : '🔒'}</span><span class="ach-text"><span class="ach-name">${on ? escapeHtml(def.name) : '解锁后揭晓'}</span><span class="ach-desc">${escapeHtml(desc)}</span></span>${status}`;
            body.appendChild(row);
        });
        list.appendChild(body);
    });
    return list;
}
const ACH_COLLAPSE_KEY = 'das_ach_collapsed_v1';
function loadAchCollapsed() {
    const v = expSafeJson(expSafeGet(ACH_COLLAPSE_KEY), {});
    return (v && typeof v === 'object') ? v : {};
}
function saveAchCollapsed(c) { expSafeSet(ACH_COLLAPSE_KEY, JSON.stringify(c || {})); }

// ---------- 结算分享图（canvas，纯本地生成，不上传）----------
function shareRecapCard(winnerSide, stats) {
    if (typeof document === 'undefined') return;
    stats = stats || {};
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    try {
        // 背景
        const bg = ctx.createLinearGradient(0, 0, 900, 1200);
        bg.addColorStop(0, '#17100a');
        bg.addColorStop(0.55, '#24160d');
        bg.addColorStop(1, '#0d0906');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 900, 1200);
        ctx.strokeStyle = 'rgba(212,168,71,0.55)';
        ctx.lineWidth = 4;
        ctx.strokeRect(26, 26, 848, 1148);
        ctx.strokeStyle = 'rgba(212,168,71,0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(40, 40, 820, 1120);

        const isDraw = winnerSide === -1;
        // v19.5：热座共用设备，战绩卡取胜者视角（避免结算时「当前回合方」恰为败者而把胜者显示成惜败）；
        // 联机/人机仍按本机视角。纯展示，不改任何统计数值来源。
        const _online = typeof networkActive === 'function' && networkActive();
        const _vsAI = typeof aiSide === 'number' && aiSide >= 0;
        const localSide = (!_online && !_vsAI && !isDraw) ? winnerSide : getLocalSide();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f5d67b';
        ctx.font = 'bold 56px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillText('黑暗中世纪', 450, 112);
        ctx.font = '24px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(245,214,123,0.72)';
        ctx.fillText('DARK AGE SAGA · 对局战绩', 450, 154);

        ctx.font = 'bold 42px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = isDraw ? '#d8cbb4' : (winnerSide === localSide ? '#ffe08a' : '#f0a0a0');
        ctx.fillText(isDraw ? '🤝 平局' : (winnerSide === localSide ? '🎉 胜利' : '🌙 惜败'), 450, 250);

        // 数据表
        const rows = [
            ['总回合数', String(stats.turnCount || 0)],
            ['出牌数', `${stats.cardsPlayed && stats.cardsPlayed[localSide] || 0}`],
            ['击杀数', `${stats.unitsKilled && stats.unitsKilled[localSide] || 0}`],
            ['总伤害', `${stats.totalDamage && stats.totalDamage[localSide] || 0}`],
            ['本体伤害', `${stats.baseDamage && stats.baseDamage[localSide] || 0}`],
            ['斩杀数', `${stats.executes && stats.executes[localSide] || 0}`],
            ['最高连杀', `${stats.maxKillStreak && stats.maxKillStreak[localSide] || 0}`]
        ];
        ctx.textAlign = 'left';
        ctx.font = '26px "Microsoft YaHei", "PingFang SC", sans-serif';
        rows.forEach((row, i) => {
            const y = 340 + i * 58;
            ctx.fillStyle = 'rgba(255,255,255,0.64)';
            ctx.fillText(row[0], 120, y);
            ctx.textAlign = 'right';
            ctx.fillStyle = '#f3dfb0';
            ctx.fillText(row[1], 780, y);
            ctx.textAlign = 'left';
            ctx.strokeStyle = 'rgba(212,168,71,0.16)';
            ctx.beginPath(); ctx.moveTo(110, y + 18); ctx.lineTo(790, y + 18); ctx.stroke();
        });

        // 个人高光
        const topDamage = experienceTopUnit(stats, localSide, 'unitDamage');
        const maxStreak = (stats.maxKillStreak && stats.maxKillStreak[localSide]) || 0;
        const streakName = (stats.maxKillStreakName && stats.maxKillStreakName[localSide]) || '';
        ctx.textAlign = 'center';
        ctx.font = 'bold 30px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = '#e9c46a';
        ctx.fillText('属于你的时刻', 450, 830);
        ctx.font = '24px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = '#f4ead2';
        const highlight = [];
        const topKiller = experienceTopUnit(stats, localSide, 'unitKills');
        if (topKiller && topKiller.value > 0) highlight.push(`🏅 MVP ${topKiller.name} ${topKiller.value} 杀`);
        if (maxStreak > 0) highlight.push(`🔥 ${streakName || '单位'} ${maxStreak} 连杀`);
        if (topDamage && topDamage.value > 0) highlight.push(`⚔️ ${topDamage.name} 输出 ${topDamage.value}`);
        const assists = experienceAssistTotal(stats, localSide);
        if (assists > 0) highlight.push(`🤝 助攻 ${assists} 次`);
        if (highlight.length === 0) highlight.push('稳稳打完这一局');
        highlight.slice(0, 3).forEach((line, i) => ctx.fillText(line, 450, 884 + i * 40));

        const best = loadPersonalBest();
        ctx.font = '22px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(245,214,123,0.64)';
        ctx.fillText(`个人最佳：最高连杀 ${best.maxKillStreak} · 单局斩杀 ${best.maxExecutes}`, 450, 1060);
        ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillText('黑暗中世纪 · 本图由游戏本地生成', 450, 1126);

        const filename = `DAS-战绩-${new Date().toISOString().slice(0, 10)}.png`;
        const download = (url) => {
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { if (a.parentNode) a.remove(); }, 0);
        };
        if (canvas.toBlob) {
            canvas.toBlob((blob) => {
                if (!blob) return;
                const url = URL.createObjectURL(blob);
                download(url);
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            }, 'image/png');
        } else {
            download(canvas.toDataURL('image/png'));
        }
    } catch (e) {
        if (typeof showToast === 'function') showToast('⚠️ 战绩图生成失败，请重试');
    }
}

// ---------- 初始化 ----------
// v19.17：扫本机试炼塔存档，给 v19.16 之前已登顶但 difficulty=null 的旧档补发塔成就。
// 不依赖玩家再次打开试炼塔；只在本地有 won 存档时调用，幂等。
function experienceMigrateCompletedTowerAchievement() {
    try {
        if (typeof roguelikeGrantCompletedRunAchievements !== 'function') return;
        const ls = (typeof localStorage !== 'undefined') ? localStorage : null;
        if (!ls || typeof ls.key !== 'function' || typeof ls.length !== 'number') return;
        for (let i = 0; i < ls.length; i++) {
            const key = ls.key(i);
            if (!key || key.indexOf('das_roguelike_v1_') !== 0) continue;
            let entry = null;
            try { entry = JSON.parse(ls.getItem(key)); } catch (e) { continue; }
            const run = entry && entry.run;
            if (run && (run.status === 'won' || run.status === 'lost')) {
                roguelikeGrantCompletedRunAchievements(run);
            }
        }
    } catch (e) { /* 迁移失败不影响游戏 */ }
}
function initExperience() {
    if (_experienceInitialized) return;
    _experienceInitialized = true;
    loadExperienceSettings();
    applyExperienceSettings();
    experienceMigrateCompletedTowerAchievement();
    // v19.5：体验/成就入口已并入账号设置（openUserSettings），不再绑定独立 HUD 按钮。
    // 首次用户交互时懒创建/恢复 AudioContext（autoplay 合规）；v19.28 起同时做「时钟是否真的在走」的健康检查。
    const unlock = () => {
        try {
            const ctx = ensureAudioContext();
            if (!ctx) return;
            if (ctx.state !== 'running') {
                const p = sfxResumeContext(ctx);
                if (p && typeof p.then === 'function') p.then(() => { sfxRebaseClockWatch(ctx); }).catch(() => {});
                return;
            }
            if (!sfxClockWatch(ctx)) sfxReviveContext(ctx);
        } catch (e) {}
    };
    const pageVisible = () => (typeof document.hidden === 'boolean') ? !document.hidden : (document.visibilityState === 'visible');
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('pointerdown', unlock, { passive: true });
        document.addEventListener('keydown', unlock);
        document.addEventListener('keydown', expHandleShortcut);
        // v19.16：切后台/锁屏后 AudioContext 会被暂停，回到前台立即恢复，避免「时有时没有」。
        // v19.28：切后台时不仅清待播，还撤销已排入未响的音——否则它们会在「切到别的网页」那一刻一起爆响。
        document.addEventListener('visibilitychange', () => {
            _pendingSfxName = null;
            if (pageVisible()) {
                sfxResetClockWatch();
                if (_audioCtx) unlock();          // 已有 context 才恢复；没有则等首次手势懒创建
            } else if (_audioCtx) {
                sfxCancelScheduled(_audioCtx);
            }
        });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('focus', unlock);
        // v19.28：bfcache 返回时上下文可能已停摆，重新取时钟基准并恢复（首次加载不建 context，保持手势后懒创建）
        window.addEventListener('pageshow', (e) => {
            if (!e || !e.persisted) return;
            sfxResetClockWatch();
            if (pageVisible()) unlock();
        });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('storage', (e) => {
            if (e && (e.key === EXPERIENCE_SETTINGS_KEY || e.key === null)) {
                experienceSettings = null;
                loadExperienceSettings();
                applyExperienceSettings();
                updateSfxMasterGain();
            }
        });
    }
    // 系统「减少动态效果」切换时实时重算（跟随系统默认开启）
    try {
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', applyExperienceSettings);
        }
    } catch (e) { /* 旧浏览器忽略 */ }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initExperience);
} else {
    initExperience();
}

// 测试/调试入口（不参与游戏逻辑）
if (typeof window !== 'undefined') {
    window.__experience = {
        loadExperienceSettings, saveExperienceSettings, fxLevel, sfxEnabled, sfxVolumeLevel, sfxVolumeGain, hapticsEnabled,
        colorBlindEnabled, largeFontEnabled, playSfx, vibrate, showAttentionToast,
        openExperienceSettings, buildExperienceSettingsSection, openAchievements, buildAchievementsList,
        loadPersonalBest, savePersonalBest, experienceOnMatchEnd, buildRecapPersonalHtml,
        experienceRegisterKill, experienceRecordRoguelikeFloorClear, experienceTensionTick,
        experienceTutorialStepComplete, experienceTutorialFinished, shareRecapCard,
        maybeShowLethalTip, isMutualThreat, ACHIEVEMENT_DEFS,
        experienceEvaluateAchievements, experienceUnlockAchievement, loadAchievements,
        expTrackDamageTaken, expTrackTurnKill,
        SHORTCUT_ACTIONS, SHORTCUT_DEFAULTS, defaultShortcutMap, normalizeShortcutMap,
        isValidShortcutCode, shortcutComboOfEvent, shortcutActionOfEvent, shortcutMatches,
        shortcutLabel, getShortcutMap, cleanupShortcutCapture, expHandleShortcut, expRunShortcut, updateShortcutHints,
        resetExperienceSettingsGroup
    };
}
