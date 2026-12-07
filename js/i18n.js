// ========== 国际化 (i18n) — 语言选择 ==========
// 语言切换基础设施：与「模式选择」并列的语言选择面板 + 静态界面文案翻译。
//
// 用法：
//   1) 取翻译：t('key') 或 t('key', { n: 3 })（支持 {占位符} 替换）
//   2) 元素自动翻译：给元素加 data-i18n="key" 属性，applyI18n() 会按当前语言填充
//      需要 HTML 内容时用 data-i18n-html="1"；placeholder 用 data-i18n-placeholder="key"
//   3) 切换语言：setLanguage('zh' | 'en') —— 立即生效并持久化到 localStorage
//
// 当前已本地化范围：语言/模式选择页、AI 对战设置页、主界面 HUD 静态文案、回合提示。
// 游戏内动态内容（卡牌名、技能描述、战斗日志、卡组构建器、图鉴、教程等）
// 仍为中文 —— 后续可在下方字典按 key 扩展，并在对应生成处改用 t()/data-i18n。

    const I18N_DICT = {
        zh: {
            // ── 页面标题 ──
            'page.title': '黑暗中世纪',
            'game.title': '⚔️ 黑暗中世纪 1.01',

            // ── 语言选择列（与模式选择并列） ──
            'lang.title': '语言',
            'lang.zh': '简体中文',
            'lang.zh.sub': '中文界面',
            'lang.note': '切换即时生效，选择将自动保存',

            // ── 模式选择列 ──
            'mode.title': '请选择游戏模式',
            'mode.full': '📦 全卡池模式',
            'mode.full.sub': '使用全部卡牌组成卡组',
            'mode.custom': '🎯 自定义卡组模式',
            'mode.custom.sub': '双方各自挑选卡牌组成 100 张卡组',
            'mode.ai': '🤖 人机对战模式',
            'mode.ai.sub': '与 AI 对战，可选难度',
            'mode.online': '🌐 远程联机',
            'mode.online.sub': '与朋友实时对战（P2P，需网络）',
            'mode.tutorial': '🎓 新手教程',
            'mode.tutorial.sub': '带领新手了解完整游戏流程与基础玩法',
            'mode.endless': '🧟 单人无限模式',
            'mode.endless.sub': '自定义卡组 · 敌城每回合刷龙兵 · 摧毁敌方本体',
            'mode.roguelike': '🗺️ 试炼塔模式',
            'mode.roguelike.sub': '构筑卡组 · 层层推进 · 挑战首领',

            // ── 主界面 HUD ──
            'hud.blue': '蓝方',
            'hud.red': '红方',
            'hud.hand': '手牌',
            'hud.enemyHand': '敌方手牌',
            'hud.prepool': '预牌堆 (回合结束选一张加入手牌)',
            'hud.endTurn': '结束回合',
            'hud.shop': '装备商店',
            'hud.reset': '重新开局',
            'hud.test': '测试模式',
            'hud.tutorial': '教程',
            'hud.pool': '卡池',
            'hud.pokedex': '图鉴',
            'hud.rank': '🏆 排行榜',
            'hud.hint.select': '选手牌',
            'hud.hint.skill': '技能',
            'hud.hint.discard': '弃牌/撤回',
            'hud.hint.cancel': '取消',

            // ── 回合提示 ──
            'turn.bigRound': '第{n}大回合',
            'turn.blue': '🔽 蓝方回合',
            'turn.red': '🔴 红方回合',
            'turn.thinking': '🤖思考中...',

            // ── AI 对战设置 ──
            'ai.title': '🤖 人机对战设置',
            'ai.side': '选择你的阵营',
            'ai.blueSide': '🔵 蓝方（先手）',
            'ai.redSide': '🔴 红方（后手）',
            'ai.difficulty': '选择 AI 难度',
            'ai.diff.easy': '😊 简单',
            'ai.diff.normal': '😎 普通',
            'ai.diff.hard': '😤 困难',
            'ai.diff.master': '👑 大师',
            'ai.deck': '卡组设置',
            'ai.deck.full': '📦 全卡池',
            'ai.deck.preset': '📋 预设卡组',
            'ai.deck.custom': '🎯 自定义卡组',
            'ai.start': '⚔️ 开始对战',

            // ── 通用 ──
            'common.back': '↩️ 返回',
            'common.confirm': '确定',
            'common.cancel': '取消',
            'msg.handoff': '请将设备交给 🔴 红方玩家，红方开始选卡',

            // ── 开发者验证 / 联系作者（模式选择页，语言切换即时生效） ──
            'dev.entry': '🔐 开发者验证',
            'dev.contact': '📧 联系作者：959432841@qq.com',
            'dev.contact.copy': '点击复制邮箱',

            // ── 玩家账号（登录/注册） ──
            'auth.title': '👤 玩家账号',
            'auth.tab.login': '登录',
            'auth.tab.register': '注册',
            'auth.username': '用户名',
            'auth.username.ph': '输入用户名（字母/数字/下划线）',
            'auth.password': '密码',
            'auth.password.ph': '输入密码（4-32 位）',
            'auth.confirm': '确认密码',
            'auth.confirm.ph': '再次输入密码',
            'auth.nickname': '昵称',
            'auth.nickname.ph': '输入昵称（可中文）',
            'auth.login.btn': '🔑 登录',
            'auth.register.btn': '📝 注册',
            'auth.toLogin': '已有账号？去登录',
            'auth.toRegister': '没有账号？去注册',
            'auth.guest': '🎮 游客模式进入',
            'auth.guest.note': '游客可正常游戏，提交战绩前需登录',
            'auth.logout': '🚪 退出登录',
            'auth.login.hello': '👤 {name}',
            'auth.login.success': '✅ 登录成功！',
            'auth.register.success': '✅ 注册成功，已自动登录！',
            'auth.needLogin': '🔐 请先登录后再提交战绩',
            'auth.submitAs': '将以「{name}」的身份提交战绩',
            'auth.err.username': '用户名需 2-20 个字符（仅字母/数字/下划线）',
            'auth.err.password': '密码需 4-32 个字符',
            'auth.err.nickname': '昵称需 1-20 个字符，且不能包含 < > 引号 等字符',
            'auth.err.mismatch': '❌ 两次输入的密码不一致',
            'auth.err.invalid': '❌ 用户名或密码错误',
            'auth.err.used': '❌ 用户名已被注册',
            'auth.err.network': '❌ 网络错误，请稍后重试',

            // ── 最高管理员管理面板 ──
            'admin.btn': '⚙️ 管理面板',
            'admin.title': '⚙️ 最高管理员面板',
            'admin.tab.overview': '📊 概览',
            'admin.tab.users': '👤 玩家管理',
            'admin.tab.rankings': '🏆 排行榜管理',
            'admin.tab.devs': '👨‍💻 开发者管理',
            'admin.stat.users': '总玩家数',
            'admin.stat.scores': '总提交数',
            'admin.stat.max': '最高分',
            'admin.stat.today': '今日新增',
            'admin.search.ph': '搜索…',
            'admin.page.prev': '◀ 上一页',
            'admin.page.next': '下一页 ▶',
            'admin.col.id': 'ID',
            'admin.col.name': '昵称',
            'admin.col.username': '用户名',
            'admin.col.ip': '注册IP',
            'admin.col.time': '时间',
            'admin.col.player': '玩家',
            'admin.col.score': '分数',
            'admin.col.action': '操作',
            'admin.del': '删除',
            'admin.confirm.user': '确认删除该玩家？其所有排行榜记录将同步删除！',
            'admin.confirm.record': '确认删除该条排行榜记录？',
            'admin.deleted': '✅ 已删除',
            'admin.err.load': '❌ 加载失败，请稍后重试',
            'admin.empty': '暂无数据',
            'admin.only.whereit': '🔐 仅最高管理员可访问',

            // ── 个人设置 ──
            'settings.btn': '⚙️ 设置',
            'settings.title': '⚙️ 个人设置',
            'settings.pwd.title': '🔒 修改密码',
            'settings.pwd.old': '旧密码',
            'settings.pwd.old.ph': '输入旧密码',
            'settings.pwd.new': '新密码',
            'settings.pwd.new.ph': '输入新密码（4-32 位）',
            'settings.pwd.confirm': '确认新密码',
            'settings.pwd.confirm.ph': '再次输入新密码',
            'settings.pwd.btn': '修改密码',
            'settings.pwd.done': '✅ 密码已修改，请重新登录',
            'settings.pwd.oldErr': '❌ 旧密码错误',
            'settings.pwd.mismatch': '❌ 两次输入的新密码不一致',
            'settings.nick.title': '📝 修改昵称',
            'settings.nick.label': '新昵称',
            'settings.nick.ph': '输入新昵称（可中文）',
            'settings.nick.btn': '修改昵称',
            'settings.nick.done': '✅ 昵称已更新',
            'settings.del.title': '🗑️ 删除我的分数',
            'settings.del.warn': '⚠️ 此操作将永久删除你在排行榜中的所有分数记录，不可恢复！',
            'settings.del.btn': '删除我的分数',
            'settings.del.confirm': '确认删除你在排行榜中的所有分数记录？此操作不可恢复！',
            'settings.del.done': '✅ 你的所有分数记录已删除',
            'settings.err.pwd': '❌ 密码需 4-32 个字符',
            'settings.err.nick': '❌ 昵称需 1-20 个字符，且不能包含 < > 引号 等字符',
            'settings.err.network': '❌ 网络错误，请稍后重试',
        },
    };

    // 当前语言（默认简体中文，优先读取本地保存）
    // 移除英文 UI：仅保留简体中文（currentLang 恒为 'zh'）
    const currentLang = 'zh';

    // 取翻译文本；缺 key 时回退中文，再回退原 key
    function t(key, params) {
        let s = I18N_DICT[currentLang] && I18N_DICT[currentLang][key] !== undefined
            ? I18N_DICT[currentLang][key]
            : (I18N_DICT.zh[key] !== undefined ? I18N_DICT.zh[key] : key);
        if (params) {
            for (const k in params) {
                s = s.split('{' + k + '}').join(String(params[k]));
            }
        }
        return s;
    }

    // 按当前语言刷新所有 data-i18n / data-i18n-html / data-i18n-placeholder 元素
    function applyI18n(root) {
        const scope = root || document;
        document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
        // 页面标题
        const titleKey = document.documentElement.getAttribute('data-i18n-title');
        if (titleKey) document.title = t(titleKey);
        scope.querySelectorAll('[data-i18n]').forEach((el) => {
            const key = el.getAttribute('data-i18n');
            if (el.getAttribute('data-i18n-html') === '1') {
                el.innerHTML = t(key);
            } else {
                el.textContent = t(key);
            }
        });
        scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
        });
        // 通用 title 属性（data-i18n-title），html 根元素除外（页面标题走 document.title）
        scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
            if (el === document.documentElement) return;
            el.title = t(el.getAttribute('data-i18n-title'));
        });
    }

    // 移除英文 UI：语言切换已删除（仅简体中文），setLanguage 保留签名但固定中文、不做任何事
    function setLanguage() { /* 仅简体中文，无语言切换 */ }

    // 页面加载时应用已保存的语言（脚本位于 body 末尾，静态 HUD 元素已存在）
    applyI18n();

// ══════════════════════════════════════════════════════════════════════
// 动态内容翻译引擎（局内单位名 / toast / 日志 / 图鉴 / 卡池 / 技能 / 教程）
// 策略：在咽喉入口（showToast/addLog/showMessage/showConfirm）显示前调用
// translateText() 做短语级中→英转换；卡牌名/描述渲染点调用 cardNameDisplay()。
// 词典未覆盖的中文原样保留（绝不损坏原文与游戏逻辑）。
// ══════════════════════════════════════════════════════════════════════

    // ── 卡牌名英译（81 张） ──
    // ── 卡牌完整英文描述（desc/passive/skillDesc 人工翻译，图鉴/手牌/技能按钮使用） ──

    // ── 双技能卡的第二技能描述 ──

    // ── 技能按钮名称英译（SKILL_DEFS.label） ──
    // ── 棋盘坐标 / 常用名词英译 ──

    // ── 正则规则（先于词典处理，覆盖数字组合模式） ──

    // 中→英 短语级翻译（en 时生效；zh 时原样返回；未覆盖内容原样保留）
    // 缓存：避免高频调用（日志/toast/渲染）反复遍历 ~1500 条短语表；语言切换时清空，超限自动重建防内存膨胀
    function translateText(zh) {
        // 英文 UI 已移除：直接返回中文（不再翻译）
        return zh;
    }

    // 装备描述显示（中文直出）
    function equipDescDisplay(eqDef) { return eqDef ? (eqDef.desc || '') : ''; }
    // 装备短介绍显示（中文直出）
    function equipShortDisplay(eqDef) { return eqDef ? (eqDef.short || '') : ''; }
    // 英文详情已移除（保留空实现防止旧调用报错）
    function cardDetailEN(card) { return null; }
    // 卡牌名显示（英文已移除，直接返回中文）
    function cardNameDisplay(cn) { return cn; }

    // 内联翻译助手（英文已移除，始终返回中文）
    function trText(zh, en) { return zh; }

    // 完整描述（desc）
    function cardDescDisplay(card) { return card ? card.desc : ''; }
    // 被动名（passive）
    function cardPassiveText(card) { return card ? (card.passive || '') : ''; }
    // 主动技能描述（skillDesc / skill2Desc）
    function cardSkillDescDisplay(card, which) {
        return card ? (which === 2 ? (card.skill2Desc || '') : (card.skillDesc || '')) : '';
    }

    // 教程步骤显示（英文已移除，返回中文步骤）
    function tutorialStepDisplay(idx) {
        return (typeof BEGINNER_TUTORIAL_STEPS !== 'undefined' && BEGINNER_TUTORIAL_STEPS[idx]) ? BEGINNER_TUTORIAL_STEPS[idx] : null;
    }

