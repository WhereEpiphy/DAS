# Dark Age Saga 更新日志

> 🔒 **公开仓库副本**：文中历史服务器地址已脱敏为 `203.0.113.x`（RFC 5737 文档保留地址）。

<!-- ATTENTION:BANNER -->
> 📅 **最新版本：v19.29** · 本文件按**版本号降序**排列（最新在最上），更早的历史（2026 年 8 月 / 2025 年）保留在文件后半段。
> 📊 统计：**121 张卡**（含 1 张敌方 token，可玩 120）· **14 件装备** · **65 个技能定义** · 原始输出见《试炼塔初代设计》。
> 🔎 快速定位：按 `Ctrl+F` 搜版本号（如 `v12.8`）或功能关键词（如「替伤」「星坠」）。


> 本文件独立记录每次改动的明细，与交接文档分开维护。
> 最新改动在最上方。

**📌 登记规则（长期有效）：** 后续每一次游戏改动（新增/修改卡牌、机制、修复、后端等），**自行同步登记到 `.Attention` 文档，无需向操作者确认**——更新：`Dark Age Saga更新日志.md` 顶部新增条目（含版本号，`index.html` 缓存 `?v=` 同步 +1）、`AI_HANDOVER` 顶部变更历史、`README` 卡牌/装备/技能计数、`RELEASE_CHECKLIST` 相关回归项；新卡须登记 `CARD_LAST_CHANGED`（版本号取最新）与 i18n/CARD_NAMES_EN；修改后所有改动 JS `node --check` 校验。**图鉴版本号规则：** 凡是**新增角色**或**修复/改动老角色**，都必须**增大该角色的 `CARD_LAST_CHANGED` 版本号**（取当前最新发布版本，如 v11.24、v11.25…），使其在图鉴「🕐 最新」排序中位于**前列**（新增/修复的卡排最前、老卡按更旧版本号往后排）。

**技能/弃牌快捷键自定义（v19.29）**

- 需求：「使用技能」「丢弃」也要能在设置里自定义（此前 `Alt+E` / `Alt+Q` 是硬编码，设置页的 12 个快捷键里没有它们）。
- 实现：①`experience.js` 动作表新增 `skill`（使用技能，默认 `Alt+KeyE`）与 `discard`（弃牌/撤回，默认 `Alt+KeyQ`），「设置 → ⌨️ 按键」里可直接改键/解绑，也可用「恢复默认快捷键」一键还原；②绑定串升级为「修饰键+主键」（规范顺序 `Ctrl+Alt+Shift+Meta`），捕获界面支持 Ctrl/Alt/Shift 组合，只按住修饰键时等待主键；③`ui-overlay.js` 里 `Alt+E` / `Alt+Q` / `1-6` / `Esc` 四处硬编码改为读绑定表（`shortcutActionOfEvent`），技能/弃牌仍由原处理器执行（保留 AI 回合、选技能目标、联机转发、教程禁止弃牌等门禁），`expHandleShortcut` 对这些动作只放行不拦截，避免自定义成普通键后被吞；④手牌序号改由动作 id 计算，改键后第 1~6 张的映射仍然正确；⑤未绑定的动作按原键不再生效（Esc / 1-6 也能真正解绑）；⑥HUD 快捷键提示条跟随设置实时更新（手牌/技能/弃牌/取消四个位置），改键后不用刷新页面。
- 边界：默认键与旧行为完全一致（`Alt+E` 技能、`Alt+Q` 弃牌、`1-6` 选牌、`Esc` 取消）；单键绑定（v19.21 的旧存档）原样可用，缺的两个动作自动补默认；修饰键按「精确匹配」，多按/少按修饰键都不触发；只改本机设置与按键分发，不改战斗/结算/协议/存档。
- 验证：新增 `校对文件/verify_v1929.js`（71 项：动作表/默认键/旧存档迁移/组合键校验与显示/冲突/改键与解绑/技能与弃牌分发/手牌序号/Esc 解绑/document→window 全链路只触发一次/HUD 提示/文档）；真实浏览器实测改键/解绑/恢复默认/HUD 跟随（沙箱隐藏标签冻结 rAF，跑 `rogue_assert` 时把 rAF 落到 setTimeout，87/87 全通过）；33 JS `node --check`；34 处 `?v=19.29`。部署 `play/index.html`+`play/js/experience.js`+`play/js/ui-overlay.js`。

**音效延迟/切页才响修复（v19.28）**

- 问题：玩家反馈「完成操作后音效要等很久才响；把游戏放到后台、切到别的网页时，反而突然开始播放音效」。
- 根因一（补播无时限）：v19.16 的做法是「context 挂起时保留最后一次待播，`resume` 后补一次」，但没有时限。`resume()` 可能几毫秒后就 resolve，也可能一直 pending、直到浏览器重新评估音频许可 / 切页 / 音频设备唤醒时才 resolve；那一刻会把很久以前那次操作的音效补播出来——这正是「延迟许久才播放」。
- 根因二（`state === 'running'` 不代表真的在渲染）：Chromium 会在音频设备真正就绪前就把 `AudioContext.state` 置为 `running`，这期间 `ctx.currentTime` 冻结。此时每个音效都被排到同一个 `currentTime + 0.006` 上，全部攒在音频线程里，等音频线程真正启动（常见于切到别的网页 / 音频流被唤醒）时一起爆响——这正是「切到别的网页游戏又开始播放音效」。
- 根因三（后台仍在排音且无法撤销）：页面隐藏时只清掉了待播，已经排入的振荡器没有引用、无法取消，切后台的那一刻就成了「突然响一串」。
- 修复（`experience.js`，音效时序改为「跟操作同一时刻，错过就丢弃」）：①待播带时间戳，`resume()` 超过 `SFX_PENDING_MAX_MS = 250ms` 才 resolve 的一律丢弃；②以 `ctx.currentTime` 是否前进作为「音频线程真的在渲染」的唯一依据，冻结时不排音并撤销已排入的音；③每次排音后挂 400ms 看门狗，时钟没前进就整体 `stop` 并 `suspend→resume` 唤醒音频流（1.2s 节流）；④`document.hidden` 时完全不发声、不排队，`visibilitychange` 切后台时撤销已排入未响的音、回前台重置时钟基准并恢复；⑤`resume()` 做 400ms 节流，挂起期间不再堆积 promise；⑥AudioContext 以 `latencyHint:'interactive'` 创建（不支持构造参数的浏览器回退无参构造）；⑦已排入源节点跟踪上限 64，长时间对局不涨内存。
- 边界：前台正常播放路径不变（仍按 `currentTime + 0.006` 排音，音色 / 音量档 / 限制器 / 总线均未改）；只改「什么时候允许出声」；后台静默是预期行为；不改结算 / 协议 / 存档 / 卡牌。
- 验证：新增 `校对文件/verify_v1928.js`（62 项：挂起 250ms 内补播、迟到丢弃、只补最后一条、时钟冻结不排音、看门狗撤销、正常时钟不误杀、后台静默、切后台撤销 / 回前台恢复、closed 重建、构造参数回退、resume 节流与被拒、节点上限、无 AudioContext、v19.12/v19.16 回归、文档）；真实浏览器（Edge 内核）假 AudioContext 自测 9/9；33 JS `node --check`；34 处 `?v=19.28`。部署 `play/index.html` + `play/js/experience.js`。

**公主/芭蕾舞者「不受加成」卡面统一（v19.27）**

- 背景：两张卡共用同一套「不受加成」实现，但卡面写法不同——公主「不享受装备伤害加成（苍鹰之羽、断脊、雷刃除外），也不能受到其他物伤加成」，芭蕾舞者「不享受任何伤害加成（装备只保留苍鹰之羽、断脊、雷刃的效果）」。后者字面会被读成「其余装备效果（凝血禁疗 / 血魔指环吸血 / 霜痕冰冻等）也失效」，与实现不符。
- 统一：公主 `desc` ② 与芭蕾舞者 `desc` ④ 改为同一句 **「不享受任何伤害加成（苍鹰之羽、断脊、雷刃除外）。」**；`角色介绍.md`、`卡登记表.md`、`游戏机制说明.md`（新增 §六十八）同步。
- 代码：`battle-engine.js` 新增 `noDamageBonusUnit(unit)` 作为唯一判定（`blocksEquipmentDamageBonus` 保留为等价别名）；`canApplyBonus` 对公主/芭蕾一律 `false`（原公主只拦 `physical` 通道，管理面板改成 🔮 时会漏放法伤加成）；`getEffectiveAttackDmg` / `applySourceDamageMods` / `applyBaseAttackDamage` / 预览 / AI 估算全部经由该判定。
- AI 修复：`aiThreatHitDamage` 原先把鼓舞 / 祭献 / 送酒 / 爱妃光环 / 妖刀期望值也计入公主、芭蕾舞者的输出（威胁分虚高），现与实战同口径，只保留断脊 +1.5、雷刃 +0.5 的期望。
- 保留：苍鹰之羽（攻速/必中）、断脊（生命上限 25% 附加）、雷刃（每 2 次攻击 1 法伤）三个例外；凝血禁疗、血魔指环吸血、霜痕冰冻等非伤害型装备效果不变；芭蕾 40% 暴击不变。
- 文档校正：角色介绍补芭蕾「攻2次」身材、3 级分组 40→41（v19.23 新增芭蕾后漏加）、附录 A 计数 115/118→117/120；游戏介绍 3 级 41→42 种 / 合计 119→120 种 / 全卡池 249→252 张（含 3 张非单位手牌）；`CARD_LAST_CHANGED` 公主/芭蕾均→v19.27；本文件抬头统计 120/119→121/120。
- 验证：新增 `校对文件/verify_v1927.js`（两卡逐项加成拦截、三个例外、非伤害型装备保留、攻击本体、预览/AI/威胁估算、文案/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.27`。部署 `play/index.html`+`battle-engine.js`+`ai-eval.js`+`cards.js`+`game-state.js`。

**雷刃加入装备豁免（v19.26）**

- 按用户口径：**雷刃**也加入公主/芭蕾舞者的装备伤害豁免。
- 现在三个例外：**苍鹰之羽**（攻速+1/首击必中）、**断脊**（目标生命上限25%附加物伤）、**雷刃**（每2次攻击的1点法伤额外伤害）。
- 仍拦截：星痕之杖、妖刀、凝血之刃、攻击本体星痕/凝血/盟誓侧加伤；AI/有效攻击/预览按基础伤害。
- 文案：公主/芭蕾舞者卡面与角色介绍补「雷刃」例外。
- 验证：新增 `校对文件/verify_v1926.js`（雷刃第2段主+邻均触发、凝血仍拦截、文案/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.26`。部署 `play/index.html`+`battle-engine.js`+`cards.js`。

**公主/芭蕾舞者装备加伤拦截（v19.25）**

- 问题：公主此前只拦「物伤加成」，实际仍会吃到 **凝血之刃 +1**、**妖刀低血×2**、攻击本体凝血 +1 等装备加伤；芭蕾舞者靠 `applySourceDamageMods` 只拦了一部分，**雷刃**额外伤害仍会触发。
- 修复：新增 `blocksEquipmentDamageBonus(unit)`，命中 **公主 / 芭蕾舞者**：
  - 星痕之杖、妖刀、凝血之刃、雷刃全部不加；攻击本体的星痕/凝血/盟誓侧也跳过。
  - AI 伤害估算、`getEffectiveAttackDmg`、预览同步按基础伤害。
- 例外：**苍鹰之羽**（攻速+1/首击必中）与 **断脊**（目标生命上限 25% 附加物伤）明确保留。
- 文案：公主 `desc` 改为「不享受装备伤害加成（苍鹰之羽、断脊除外），也不能受到其他物伤加成」；芭蕾舞者补「装备只保留苍鹰之羽、断脊的效果」。
- 验证：新增 `校对文件/verify_v1925.js`（公主凝血/妖刀/本体凝血、芭蕾雷刃、断脊/苍鹰例外、AI/静态/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.25`。部署 `play/index.html`+`battle-engine.js`+`ai-eval.js`+`cards.js`。

**芭蕾舞者试炼塔亲和（v19.24）**

- 亲和：芭蕾舞者加入 **进攻型（简单难度 / starter0）** `ROGUELIKE_DECK_AFFINITY[0]`；防守型、控场型不加；混沌型（starter3）本来按全卡池随机，自动包含。
- 影响：进攻型开局在许愿、本系保底、层间奖励候选中可以正常刷到芭蕾舞者；不改变卡牌数值/战斗/卡池数量/成就数量。
- 验证：新增 `校对文件/verify_v1924.js`（进攻型含/防守·控场不含/混沌全含/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.24`。部署 `play/index.html`+`roguelike.js`。

**新卡芭蕾舞者（v19.23）**

- 新卡：**芭蕾舞者**，3 级 / 2 费 / 2 血 / ⚔️1 / 射程 2 / 移速 1。
- 被动：攻击范围为正前方 2 格（复刻血舞）；每回合攻击 2 次（复刻双刀，`extraAttacks:1`）；每次攻击有 **40%** 概率伤害翻倍（复刻银运暴击，概率 50%→40%）；**不享受任何伤害加成**（复刻公主，扩展到物伤/法伤/爱妃光环/鼓舞/反击/星痕/妖刀/凝血/盟誓全禁）。
- 实现：`cards.js` 新卡；`battle-engine.js` 普攻专用分支（单目标、40% 独立判定）+ 攻击本体独立 40%；`canApplyBonus`/`applySourceDamageMods`/`getEffectiveAttackDmg` 排除所有加成；`ai-eval.js` 估算同步；`experience.js` 角色连杀=3、专属名「芭蕾双旋」；`game-state.js` `CARD_LAST_CHANGED`=v19.23。
- 规模：卡池 121 条（含 token），可玩 120；角色连杀成就 97 条，分布 3×52/5×28/7×11/9×6。
- 验证：新增 `校对文件/verify_v1923.js`（卡面/射程/2次/40%暴击/无加成/预览/普攻/本体/卡池121/成就97/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.23`。部署 `play/index.html`+`cards.js`+`battle-engine.js`+`ai-eval.js`+`experience.js`+`game-state.js`。

**设置侧边栏拆分（v19.22）**

- 需求：把体验的侧边栏选项细拆分成多个。
- 实现：设置侧边栏由「体验/成就/账号」改为 **🎛️ 音效 / 🖥️ 画面 / ⌨️ 按键 / 🏅 成就 / 🔐 账号** 5 项。
  - 音效页：音效音量、震动反馈
  - 画面页：特效强度、色盲辅助、字号、跟随系统减少动态
  - 按键页：12 个快捷键 + 恢复默认快捷键
- `buildExperienceSettingsSection(onChanged, group)` 支持 `audio / visual / shortcuts / all`；独立「体验设置」overlay 仍用 `all` 全量，账号设置侧边栏按 group 分页注入。
- 音效/画面页各有「恢复本页默认」，只重置本页字段，不误伤其它页与快捷键；快捷键页保留自己的恢复默认。
- 移动端侧边栏 5 项自动换行（`flex-wrap` + 30% 最小宽），避免挤成一排。
- 验证：新增 `校对文件/verify_v1922.js`（5 项/三页分组/音效 reset 不误伤画面与快捷键/画面 reset 不误伤音效/移动端换行/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.22`。部署 `play/index.html`+`experience.js`+`ui-panels.js`+`style.css`。

**自定义快捷键与联机退出（v19.21）**

- 设置「体验」新增⌨️快捷键：结束回合、取消选择/技能、手牌 1~6、卡池、图鉴、装备商店、设置，共 12 个动作，全部可自定义。
- 交互：点击键位按钮 → 直接按新键；Esc 取消捕获；Backspace/Delete 解绑；重复键拦截并提示；每个动作可单独改；「恢复默认快捷键」一键还原。
- 存储：`das_experience_settings_v1.shortcuts`，值为 `KeyboardEvent.code`（物理键位，不受大小写/输入法影响）；旧存档自动补默认，非法值回默认，重复键保留第一个。
- 全局分发只在**无弹窗/等待室/设置/图鉴等浮层、且焦点不在输入框/文本域/下拉框**时生效；结束回合复用 HUD 按钮，手牌快捷键复用点击，保证网络/回合门禁不被绕过。
- 远程联机时 HUD「重新开局」替换为「退出联机」：点击弹确认（对局立即结束、双方返回模式选择、本局进度不保存），确认后 `networkExitGame`；移除旧浮动退出按钮，避免无确认误触。
- 验证：新增 `校对文件/verify_v1921.js`（默认/自定义/冲突/非法键/解绑/标签/E 结束回合/输入框不触发/联机退出按钮/确认/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.21`。部署 `play/index.html`+`experience.js`+`ui.js`+`ui-panels.js`+`style.css`。

**自定义卡组等待室提前开局修复（v19.20）**

- 问题：远程联机自定义卡组，主机还在等待室显示「客机未准备」，客机却已经进入开局。
- 根因：客机等待室把**任意 state/init** 都当成开局信号。主机在双方都准备前 render/轮询推的中间快照，会让客机提前关闭等待室并进入游戏；主机仍在等准备。
- 修复：①主机在 `resetGame` 完成后才发送 `deckState {started:true}`，作为唯一开局信号；②客机只在收到 started 后才允许 `networkOnGameStart` 关闭等待室，开局前的 state/init 一律忽略；③客机收到 started 后 `networkRequestSync` 补拉最新状态；④客机 `deckReady` 每 1.5s 重发，直到收到 started，防止主机在等待室回调就绪前丢准备消息；⑤离开/取消/开局清理重发定时器。
- 边界：不改卡组内容/战斗/结算；只是等待室开局时序与准备重发。房间双方需同版本（旧主机没有 started 信号）。
- 验证：新增 `校对文件/verify_v1920.js`（初始未结束/未准备 state 不踢出/双方 ready 未 started 不开局/started+state 才开局/重发/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.20`。部署 `play/index.html`+`main.js`+`decks.js`。

**蝎毒击杀计入天蝎座连杀（v19.19）**

- 问题：天蝎座的蝎毒在目标回合开始造成击杀时，不会增加该天蝎座的连杀/悬赏，也不触发角色连杀成就。
- 根因：蝎毒结算的临时 `src` 写了 `id:null`。`resolveKillRewards` 用 `source.id` 作为 `killStreakMap` 的 key；id 为空时只能记「天蝎座击杀」日志，无法累计该单位的连杀。
- 修复：施加蝎毒时写 `scorpioStungById = attacker.id`；结算时优先用该 id 构造 `src`。旧存档没有该字段时，回退到该阵营当前存活的天蝎座。死亡/复活清理该字段。毒杀现在正常累计连杀、3/5/7/9 悬赏、单局最高连杀，并调用 `experienceRegisterKill`（角色连杀成就）。
- 边界：天蝎座已死亡时毒杀不再涨连杀（与其它“击杀者存活才计连杀”口径一致）；不改毒伤数值/施加条件/永久持续规则。
- 验证：新增 `校对文件/verify_v1919.js`（1/2/3 杀连杀、3 杀悬赏、最高连杀、死亡后不涨、旧档回退、字段清理/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.19`。部署 `play/index.html`+`game-flow-place.js`+`battle-engine.js`+`game-flow-turn.js`+`battle-death.js`+`equipment.js`。

**伤害预览补目标被动（v19.18）**

- 问题：奴隶（2 血）带爱妃 +1 攻击傲慢者，血条白色预览显示 2（半条），实际只掉 1。根因：`previewBasicAttackDamage` 只镜像了护盾/减伤，漏了目标受击侧被动；傲慢者「攻击者剩余生命≤2，受到伤害-1」没有算进预览。
- 修复：预览补齐与 `applyDamageWithSource` 同序的目标受击被动：
  - 巨蟹座「记住攻击者后，该攻击者对巨蟹伤害-1」
  - 傲慢者「攻击者生命≤2，受到的伤害-1」
  - 蔷薇「盟誓」受击-1
- 爱妃光环 +1 仍在攻击侧，随后傲慢者 -1，预览/白色掉血段/斩杀线都变为 1；只改展示层，不改实际伤害。
- 验证：新增 `校对文件/verify_v1918.js`（奴隶2血+爱妃→1、3血→2、无爱妃→0、巨蟹首次/记忆后、蔷薇盟誓、血条段/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.18`。部署 `play/index.html`+`ui.js`。

**登顶成就不弹修复（v19.17）**

- 问题：试炼塔登顶后没有获得「破败的高塔」等成就。根因：`run.deck` 是卡种数组，没有 `difficultyEn`；结算/失败传给成就系统的 `difficulty` 恒为 `null`，`tower_easy/normal/hard/lunatic` 的 `c.difficulty === 'Easy'` 等判定全部失败。
- 修复：新增 `roguelikeRunDifficultyEn(run)`，从 `run.starter` 反查 `ROGUELIKE_STARTER_DECKS` 的 `difficultyEn`（0 Easy / 1 Hard / 2 Normal / 3 Lunatic）；胜利结算、失败结算、读档统一使用。新增 `roguelikeGrantCompletedRunAchievements(run)`，读档时对已登顶/Extra 胜利/Extra 失败补发；新增 `experienceMigrateCompletedTowerAchievement()`，启动时扫描本机 `das_roguelike_v1_*` 存档补发一次，旧档不用重打。
- 边界：补发幂等，不会重复 toast/改时间戳；未登顶（如第 15 层胜利）不补发；只写本机成就，不改存档/战斗/联机。
- 验证：新增 `校对文件/verify_v1917.js`（难度映射/Easy 解锁/旧档补发/启动迁移/Extra 胜败/幂等/第15层不补发/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.17`。部署 `play/index.html`+`roguelike.js`+`experience.js`。

**音效时大时小修复（v19.16）**

- 问题：音效时大时小、有时没有。根因有两类：①v19.12 的压缩器 `threshold=-14 / ratio=4 / release=250ms` 对 4x 总线是重压缩，`firstBlood/execute/AOE` 叠音会触发持续增益衰减（泵动），后续音效被压小甚至听不见；②AudioContext 被后台/设备切换暂停或关闭时，`resume()` 是异步的，第一声可能排进挂起的 context 而丢失；context 关闭后旧总线仍连旧 destination，后续音效全静音。
- 修复：①压缩器改**峰值限制器**：`-3dB / knee 0 / 12:1 / attack 1ms / release 80ms`，只削瞬态，不再压整段；②`closed` context 重建 context + 总线（`_sfxBusCtx` 绑定，避免旧 destination）；③`state !== running` 时只保留最后一次待播，`resume` 后补一次（不积压 burst）；④`visibilitychange(visible)` / `window.focus` 恢复 AudioContext；⑤切后台时清空待播，避免返回时突然播旧音效。
- 验证：新增 `校对文件/verify_v1916.js`（限制器参数/总线绑定/挂起补最后一条/closed 重建/关闭档静音/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.16`。部署 `play/index.html`+`experience.js`。

**联机卡住修复（v19.15）**

- 问题：联机偶发卡住，点手牌没反应；在 PC 端拖动窗口/乱点一会儿后又能正常选中；控制台无报错。根因是主机快照里的 `hm`（弹窗/选目标锁）与回合状态在部分关闭路径未及时补推，客机 `networkHostModalOpen`/回合判断停在旧值；后台标签页定时器限频会放大成「点牌无反应」。
- 修复：①主机 200ms 轮询新增 `networkHostStateSig` 签名（回合/弹窗锁/各 pending/双方血量/击杀数/单位数），变化即补推；②客机 `focus`/`pageshow`/`visibilitychange` 立即发 `syncReq`，主机收到立即回 state；③`networkGate` 被弹窗锁/回合挡住时自动请求补发（1s 节流）；④主机弹窗锁释放 `networkMarkDirty()`；⑤客机点牌发现非本回合时请求补发。
- 兼容：`syncReq` 是新协议消息，旧主机忽略未知消息，不报错；不改战斗/结算/卡牌/存档。
- 验证：新增 `校对文件/verify_v1915.js`（syncReq 发送/主机签名变化/主机回 state/客机 hm 清除/门禁自动补发/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.15`。部署 `play/index.html`+`network.js`+`ui.js`+`game-state.js`。

**成就弹窗统一尺寸（v19.14）**

- 需求：每个成就的弹窗一样大。
- 实现：`style.css` `.achievement-toast` 固定 `width:340px`、`min-height:72px`、`box-sizing:border-box`；长文案在固定宽度内换行。窄屏 `max-width:calc(100vw - 36px)`，移动端媒体查询改 `width:auto; min-height:72px`，不撑出屏幕且保持统一高度。
- 堆叠：`experience.js` `achToast` 移除固定 `88 + stack*64`（高度变化时会重叠），改为读取上一条 toast 的 `getBoundingClientRect().bottom + 8`；连续解锁 3 条时 top 为 88/168/248。
- 边界：只改本机展示层，不改成就口径/持久化/联机/结算；`prefers-reduced-motion` 下仍关闭动画。
- 验证：新增 `校对文件/verify_v1914.js`（340×72/移动端覆盖/动态堆叠/CSS 换行/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.14`。部署 `play/index.html`+`play/css/style.css`+`play/js/experience.js`。

**标枪手击杀刷新（v19.13）**

- 问题：玩家反馈标枪手造成击杀后攻击没有刷新。截图日志为普通攻击击杀（无 🔱 突刺），原刷新只写在 `performSpearmanThrustEffect`（突刺技能）内部，普通攻击击杀不会刷新，与卡面「击杀后本回合普攻次数刷新」的直觉不符。
- 修复：把刷新统一放到击杀奖励入口 `battle-bounty.js` `resolveKillRewards`——普攻 / 突刺 / AOE 多杀都生效；刷新值 `1 + extraAttacks + 绫罗离身`，只升不降（已有 2 次攻击不会被降成 1）。突刺内部旧刷新块与 `killedCount` 计数删除，避免双路径重复。
- 卡面：`cards.js` 标枪手 `passive` 改为「强化普攻/击杀刷新」，`desc` 把「击杀后刷新」移到被动段并写明「普通攻击/突刺均生效」；`CARD_LAST_CHANGED` 标枪手 v19.13；`卡登记表`/`角色介绍`同步。
- 边界：标枪手已死亡、非标枪手击杀不刷新；击杀时已有更高攻击次数不降低；不改费用/生命/伤害/射程/突刺 AOE 范围；不改结算/战报协议。
- 验证：新增 `校对文件/verify_v1913.js`（普攻击杀 0→1/已有 2 次不降/extraAttacks=1 到 2/非标枪手不刷新/已死亡不刷新/卡面/文档/音效与成就分布回归）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.13`。部署 `play/index.html`+`battle-bounty.js`+`skill-charge.js`+`cards.js`+`game-state.js`。

**音效音量档（v19.12）**

- 需求：游戏音效整体偏轻，正常耳机音量 25 要拉到 100 才听得到；把音效开关改成音量档。
- 实现：`experience.js` 设置字段 `sfx`（boolean）升级为 `sfxVolume`（0 关闭 / 1 小 / 2 中 / 3 大，默认大）。旧存档迁移：`sfx:false`→0、`sfx:true`→3（避免升级后反而变小）；无存档/default→3。设置面板「🔊 合成音效」复选框改为「🔊 音效音量」下拉（关闭/小/中/大）。
- 音量总线：所有合成音效改走 `_sfxMaster` 主增益 + `DynamicsCompressor` 压缩器，再进 `ctx.destination`；档位增益 **0 / 1.5 / 2.5 / 4.0**，默认大档 4.0x（旧版单音增益约 0.04~0.20），压缩器防削波。切档实时更新主增益；关闭档 `playSfx` 直接不发声。
- 边界：`sfxEnabled()`、`sfx-off` body 类、`playSfx` 40ms 节流等旧门控保持兼容；只影响本机音频，不改结算/战报/协议；旧存档无需迁移操作（读取时自动迁移）。
- 验证：新增 `校对文件/verify_v1912.js`（音量档/迁移/默认大 4.0x/总线连接/关闭静音/设置面板下拉/成就分布回归/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.12`。部署 `play/index.html`+`play/js/experience.js`。

**角色连杀按主定位重审（v19.11）**

- 需求：不能光看角色出伤，要先按**主定位**（输出/抗伤/功能/辅助）决定连杀要求；刀魔、不死鸟这类坦克不应拿 7 连杀，主定位不是输出位就不用太高。
- 实现：`experience.js` `CARD_STREAK_OVERRIDE` 按主定位重排，分布由 v19.10 的 **3×38 / 5×40 / 7×12 / 9×6** 调整为 **3×51 / 5×28 / 7×11 / 9×6**。
  - **9（6，仅输出位雪崩）**：血舞、三刀、镜中人、暴食者、剑客、燕隼。
  - **7（11，仅输出位高效多杀）**：猫、公主、火神、愤怒者、银运、射手座、戟兵、标枪手、涅墨西斯、鞑靼、占星师。
  - **5（28）**：输出位标准档（骑士/斩月/懒惰者/傲慢者/超雄/追刃/双剑/掠影/游击兵/双刀/赫尔墨斯/天秤座/水瓶座/狮子座/炮手/天蝎座/大力士/魔矢人/炽炎射手/绫罗/弓箭手/通讯员/旋斧人/琴魔/风女/影舞姬）+ 抗伤位特例 **重斧兵=5（玩家锚点）**、**枷锁猎手=5（2 伤 + 破盾永久攻速）**。
  - **3（51）**：抗伤/功能/辅助位，及低输出/一次性输出位；含刀魔、不死鸟、爱神、纱琳、天龙座、双鱼座、雷兵、白羊座、魔女、酒鬼、狂战士、蔷薇、斯巴达、凤凰座、蟑螂等。
- 相对 v19.10 的 19 张改动：15 张坦克/功能/辅助 5→3（凤凰座/天龙座/天鹅座/不死鸟/色欲者/雷兵/白羊座/双鱼座/魔女/蟑螂/酒鬼/狂战士/刀魔/蔷薇/斯巴达），枷锁猎手 7→5，傲慢者/追刃 3→5，射手座 5→7。
- 玩家锚点保留：斧兵=3、重斧兵=5、弩手=3、双剑=5；设计特例：镜中人=9、燕隼=9。
- 边界：只改成就阈值/注释，不改卡牌数值/结算/伤害链/战报/协议；旧存档已解锁成就保留；测试模式不写；天蝎座毒伤 `id=null` 仍不计入其角色连杀（已知边界，未改击杀归属）。
- 验证：新增 `校对文件/verify_v1911.js`（主定位/分布/与 v19.10 基线比对 19 张/7 档仅输出位/边界/运行时解锁/文档）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.11`。逐卡主定位表见 `.Attention/角色连杀平衡审计（v19.11）.md`。部署 `play/index.html`+`play/js/experience.js`。

**角色连杀平衡（v19.10）**

- 需求：调整角色连杀成就所需的角色连杀数，让难度更加平衡。
- 实现：`experience.js` 的 `CARD_STREAK_OVERRIDE` 96 角色重新逐卡归位，分布由 v19.9 的 **3×44 / 5×32 / 7×15 / 9×5** 调整为 **3×38 / 5×40 / 7×12 / 9×6**。口径从「有 AOE 就 7、是 2 伤就 5」改为**有效击杀能力**：多段/AOE 同时看每段伤害与出手频率，生存/射程看能否持续出手。
  - **9（6）**：击杀雪崩（AOE/多段爆发，或击杀成长/刷新）——镜中人、燕隼、剑客、暴食者、血舞、三刀。
  - **7（12）**：高效多杀/强续航/安全狙击（有效 AOE、2 伤多段、真伤、击杀刷新、高血/自回续航、无限射程）——银运、火神、鞑靼、戟兵、天龙座、猫、公主、愤怒者、枷锁猎手、标枪手、涅墨西斯、占星师。
  - **5（40）**：稳定单体输出/有生存或射程/有效功能伤害——重斧兵、骑士、凤凰座、天鹅座、斩月、色欲者、雷兵、狮子座、射手座、炮手、天蝎座、大力士、魔女、魔矢人、炽炎射手、绫罗、弓箭手、蟑螂、酒鬼、通讯员、狂战士、琴魔、风女、斯巴达、双鱼座、懒惰者、天秤座、白羊座、超雄、蔷薇、影舞姬、双刀、旋斧人、水瓶座、游击兵、掠影、赫尔墨斯、双剑、刀魔、不死鸟。
  - **3（38）**：低伤/辅助/控制/一次性/自爆——斧兵、爱神、纱琳、参谋、国王、强欲者、傲慢者、塞壬、号角兵、鹰眼、机车党、追刃、麻木者、摩羯座、巨蟹座、赫菲斯托斯、弩手、金牛座、处女座、双子座、反击兵、同化师、士兵、猎人、鼓手、牛仔、盾兵、奴隶、巫师、禁卫、风兵、火人、费者、法师、雅典娜、飞马座、骷髅、炸弹兵。
  - **上调（13）**：双鱼座/懒惰者/天秤座/白羊座/超雄/蔷薇/影舞姬 3→5（v19.9 把永生 1 伤或有效功能卡压在最低档）；愤怒者/枷锁猎手/标枪手/涅墨西斯/占星师 5→7（高爆发/真伤狙击被低估）；三刀 7→9（2 伤×3 段 + 横行选择，属雪崩级）。
  - **下调（8）**：弩手 5→3、双剑 7→5（玩家要求，蓄力单位 2 血/1 血，实战难滚高连杀）；双刀/旋斧人/水瓶座/游击兵/掠影/赫尔墨斯 7→5（1 伤多段或低伤 AOE，实际很难滚到 7 杀）。
  - **末轮调参**：爱神/纱琳（草案 5 → 最终 3）、不死鸟/刀魔（草案 7 → 最终 5）最终都回到 v19.9 值；与 v19.9 相同，故不计入相对 v19.9 的 21 张差异。
  - **保留**：玩家 v19.8 指定锚点 斧兵=3、重斧兵=5；v19.6 设计特例 镜中人=9、燕隼=9。重斧兵虽为 8 伤 10 血，但按玩家明确要求维持 5，不随本轮统一口径改动；赫菲斯托斯维持 3（锻造方块每局 3 次、总伤害上限约 15，属功能/禁行而非持续 AOE，不因 AOE 标签上调）。
- 边界：只改 `experience.js` 成就定义中的阈值与注释；不改卡牌数值、结算、伤害链、战报、协议、连杀/悬赏口径，不改 `streak_master` 的 3/5/7/9 档位。成就仍只写本机 `das_achievements_v1`，测试模式不写；已解锁的旧成就保留不回收（旧存档按 `unlocked` 键生效），阈值下调的成就自下一次击杀起按新值判定。
- 审计修复：`battle-bounty.js` `resolveKillRewards` 的 `ks` 原为 if 块内 `let`，块外 `typeof ks` 恒 undefined，导致 `experienceRegisterKill` 的 `streak` 永远记 0（角色连杀此前依赖 `showKillStreak` 路径兜底）；提升 `ks` 到块外并改 `streak: (ks && ks.count) || 0`，两条路径都携带正确连杀数，成就写入幂等。纯记账修复，不改击杀奖励/悬赏/日志。
- 验证：新增 `校对文件/verify_v1910.js`（76 项：阈值全覆盖/分布/与 v19.9 基线逐卡比对 24 张/锚点/排序/名称唯一/token 排除/阈值边界/运行时解锁/端到端记账/文档同步）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.10`。逐卡理由与前后分布见 `.Attention/角色连杀平衡审计（v19.10）.md`。部署 `play/index.html`+`play/js/experience.js`+`play/js/battle-bounty.js`。

**成就墙折叠与名称（v19.9）**

- 需求：给成就分类加一个折叠按钮；成就墙里也要显示成就名称；个人设置固定页面大小，不然切换侧边页面长度会跳动。
- 实现：① `experience.js` buildAchievementsList 分类头改可点击按钮（▸/▾ + 分类名 + 该类解锁计数），点击折叠/展开该分类的行容器 `.achievement-cat-body`，折叠状态持久化 `das_ach_collapsed_v1`；② 成就行显示**名称+获取条件**双行（三列对齐）；**未解锁时名称为「解锁后揭晓」，解锁后显示真名**；③ `style.css` 设置面板 `.settings-sidebar-modal` 固定 height:560px（max-height:86vh、overflow:hidden），`.settings-body` flex:1、`.settings-content` height:100% 内部滚动，窄屏 72vh——切换侧边页签面板尺寸不变、不再跳动。
- 边界：纯 UI 调整；折叠状态/成就仍只写本机 localStorage；不改成就口径/阈值/结算/协议。
- 修复：绞肉机成就 icon 原为孤立变体选择符（U+FE0F）导致空白不显示 emoji，改为 🔪；`verify_v199.js` 增"所有成就 icon 为有效 emoji"断言防回归。
- 平衡（角色连杀阈值逐卡斟酌）：96 角色全部改为 curated 阈值（不再启发式兜底），分布 3×44 / 5×32 / 7×15 / 9×5。9=击杀雪崩/AOE+刷新（镜中人/燕隼/剑客/暴食者/血舞）；7=AOE/多段/刷新/真伤生存/安全狙击（三刀/双刀/旋斧人/水瓶座/银运/火神/鞑靼/天龙座/游击兵/赫尔墨斯/猫/掠影/公主/戟兵/双剑）；5=稳定输出/有生存或射程（骑士/弩手/炮手/弓箭手/射手座/标枪手/大力士/斩月/酒鬼/狂战士/蟑螂/不死鸟/凤凰座等）；3=低伤/辅助/控制/一次性秒杀/自爆（士兵/猎人/鼓手/盾兵/巫师/炸弹兵/机车党/火人/白羊座/金牛座等）。上调示例：公主3→7、游击兵5→7、赫尔墨斯5→7、戟兵5→7、双剑5→7、射手座3→5、炮手3→5、弓箭手3→5；下调示例：弩手7→5、标枪手7→5、大力士7→5、斩月7→5、猎人5→3、金牛座5→3、白羊座5→3、机车党/炸弹兵/火人5→3。斧兵3/重斧兵5 维持玩家指定。
- 验证：`verify_v199.js` 全 PASS（折叠切换/名称显示/固定尺寸 + v19.8 阈值排序/侧边栏回归）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.9`；浏览器实测折叠/名称/固定尺寸正确。部署 `play/index.html`+`play/css/style.css`+`play/js/experience.js`+`play/js/ui-panels.js`。

**角色连杀细化（v19.8）**

- 需求：斧兵/重斧兵连杀要求改为 3 和 5；角色连杀成就按需要的连杀数量和角色名称排序；每个角色连杀成就都应有专属名称。
- 实现：`experience.js` ① `CARD_STREAK_OVERRIDE` 增 `'斧兵':3`、`'重斧兵':5`（重斧兵由 7 降为 5）；② 修正卡名「鞑靼」（v19.6 误写「鞑靼铳枪」导致其 AOE 加成/覆盖未生效）；③ `CARD_STREAK_NAME_OVERRIDE` 扩为全部 96 个可击杀角色的专属名称（如 斧兵=三板斧、重斧兵=重斧开山、镜中人=镜像幻影、燕隼=灵动之翼、爱神=红线连牵…，全部唯一）；④ `buildCardStreakDefs` 增 `streakNeed/cardName` 字段并按 (所需连杀数, 角色名中文序) 排序，徽章墙同序展示。
- 边界：仅成就定义/排序/命名调整；不改其余阈值启发式、结算、协议；徽章墙仍隐藏名称只显示获取条件（专属名称于解锁 toast 揭晓）。
- 验证：`verify_v198.js` 全 PASS（阈值/排序/名称唯一/无兜底名 + 回归）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.8`。部署 `play/index.html`+`play/js/experience.js`。

**设置侧边栏（v19.7）**

- 需求：设置里做一个侧边栏选项，不要把所有东西堆在一个页面。
- 实现：`ui-panels.js` openUserSettings 重构为侧边栏布局——左导航三页签（🎛️ 体验 / 🏅 成就 / 🔐 账号）+ 右内容区按页渲染（renderNav/renderContent）；账号页拆为 renderAccountSections（登录态：改密/昵称/删分）与 renderGuestLogin（游客：登录/注册）；成就页内嵌徽章墙列表，复用 `experience.js` 新抽出的 `buildAchievementsList()`（独立徽章墙 openAchievements 同步改用）；体验页保留恢复默认；窄屏（≤640px）侧边栏转横向顶部页签。
- 边界：纯 UI 重构，不改设置存储/成就口径/账号接口/协议；未登录仍可用体验/成就；成就墙仍隐藏名称只显示条件。
- 验证：`verify_v197.js` 25 项全 PASS（侧边栏结构/页签切换/成就内嵌/游客账号页/隐藏名称 + 关键回归）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.7`；浏览器实测三页签与内容分页正确。部署 `play/index.html`+`play/css/style.css`+`play/js/ui-panels.js`+`play/js/experience.js`。

**成就系统重做（v19.6）**

- 需求：玩家给出 26 条成就设计（括号内为获取条件），要求稍微分类、把现有成就全部换掉、每个能造成击杀的角色都做连杀成就（几连杀取决于其击杀能力，参考镜中人 9 / 燕隼 9）；徽章墙隐藏名称、只显示获取条件，格式对齐更规整。
- 实现：① `experience.js` 重写成就子系统——6 分类（🌱启程 / 🎮模式与联机 / 🗼试炼塔 / 🔥连杀 / ⚔️角色连杀 / 🛡️战术与承伤）；24 条固定成就对应设计 1-24，设计 25/26（镜像幻影/灵动之翼）作为镜中人/燕隼的角色连杀特例名；② `buildCardStreakDefs()` 数据驱动为每个可击杀角色生成连杀成就（阈值 curated 覆盖 + 启发式：dmgValue/攻速/AOE/击杀刷新/真伤；token 龙兵排除）；③ 档位成就（短视的人机 4 档=四个人机难度各胜一次；驯龙高手 3 档=单人无限胜 1/5/10；连杀高手 4 档=3/5/7/9 连杀并显示历史最高）；④ 徽章墙改分类分组 + 三列对齐行（图标|获取条件|✓/🔒 或 ◆◇ 档位），**隐藏成就名**（名称仅解锁 toast 揭晓）；⑤ 新增记账：matchStats.turnKills/enemyAtTurnStart/damageTaken，承伤钩子（伤害链/城池/无敌延迟/鼠疫）、回合击杀钩子、startTurn 重置、移动/联机/extra/塔难度钩子；击杀 ctx 改用当前单位连杀数。
- 边界：成就与进度只写本机 localStorage、测试模式不写；记账字段纯展示/成就口径，不参与结算/战报/协议；旧 12 枚成就 id 全移除；不改卡面/卡池/数值。
- 验证：`verify_v196.js` 55 项全 PASS（静态 + vm 运行时：分类/角色连杀/档位/隐藏名称/各记账钩子 + v19.1~v19.5 回归）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.6`。部署 `play/index.html`+`style.css`+`experience.js`+`game-state.js`+`battle-engine.js`+`battle-shield.js`+`battle-death.js`+`battle-bounty.js`+`decks.js`+`game-flow.js`+`game-flow-turn.js`+`network.js`+`roguelike.js`。

**体验层第四批（v19.5）**

- 需求：① 局内首杀横幅移到侧边（不再横贯棋盘中央）；② 删去复盘码（DASR1）功能；③ 结算界面底部四按钮拥挤 → 重排；④ 体验/成就入口并入账号设置。并对 v19.1~v19.4 体验层做边界审计，修复发现的问题。
- 实现：① `style.css` `.first-blood-banner` 改固定右侧（right:18px / top:38%，translateX 滑入），标题/副标题缩小，reduced-motion 与窄屏（≤640px 移到成就 toast 下方、仍靠右）覆盖同步；`game-state.js` showFirstBlood 的 DOM 不变（纯 CSS 重定位）。② 删除 `experience.js` 的 buildReplayCode/parseReplayCode/openReplayCodePanel/expUtf8ToBase64/expBase64ToUtf8/REPLAY_CODE_PREFIX 及其导出，`ui-overlay.js` 删结算「📼 复盘码」按钮与绑定，`style.css` 删 `.replay-code-*` 样式；matchEvents 记录不变（关键事件/MVP/点评仍消费）。③ 结算按钮改主/次两行：「继续」独占整行，「保存战绩图/提交战绩」并排进 `.recap-secondary-row`（次级暗金样式、字号更小）；去掉复盘码后至多 3 按钮，不再单行拥挤。④ `index.html` HUD 移除独立「🏆 成就 / 🎧 体验」按钮；`ui-panels.js` openUserSettings 增「🏅 成就」组（解锁计数 +「查看徽章墙」→ 先关设置再开徽章墙，避免浮层叠加），体验组仍为唯一入口；面板未登录也可打开（体验/成就为本机功能），账号相关（改密/昵称/删分）仅登录后显示，未登录给「登录/注册」入口（登录成功后自动重开设置面板）；`backend-auth.js` 游客徽标改「⚙️ 设置 + 🔐 登录」，开发者-only 徽标也带设置按钮。
- 审计修复：① `game-state.js` categorizeEvent 把试炼塔「本层开始」归类 game_start——此前只认「游戏开始」，导致肉鸽 matchStats.startTime 恒 0、v19.3「最快通层」个人纪录从不记录；② `decks.js` resetGame 的 matchStats 补齐体验层字段（firstBloodDone/firstBlood/executes/maxKillStreak/maxKillStreakName/minEnemyBaseHp），与 game-state.js 初始一致；③ `battle-engine.js` performAttack 入口清理上一次攻击遗留的斩杀预判 + 伤害链目标存活时清除其斩杀预判——防止旧预判泄漏到后续技能击杀造成斩杀仪式误触发（纯展示字段，不改伤害/结算/战报）；④ `ui.js` 长按详情震动受 hapticsEnabled() 门控（与「震动反馈」设置一致）；⑤ `ui.js` renderUI 的可攻击/斩杀线集合计算提出 5×3 格子循环（原先每次重绘重复算 15 次，现仅 1 次）；⑥ `experience.js` shareRecapCard 热座取胜者视角（避免结算时「当前回合方」恰为败者把胜者显示成惜败）。
- 边界：纯展示层/本机记账调整，不改伤害链/结算/战报文本/网络协议语义；复盘码删除不影响 matchEvents 记录与关键事件/MVP/点评消费；体验/成就/设置仍只写本机 localStorage、测试模式不写；首杀侧标 pointer-events:none 不拦截点击；账号设置与徽章墙互斥打开（先关设置再开徽章墙），无 ESC 叠加；游客/开发者均可经徽标「⚙️ 设置」访问本机体验/成就。
- 验证：`verify_v195.js` 103 项全 PASS（静态 + vm 运行时，含 v19.1~v19.4 回归 + v19.5 改动 + 审计修复）；33 JS `node --check`；`rogue_assert` 退出码 0；34 处 `?v=19.5`。部署 `play/index.html`+`play/css/style.css`+`play/js/experience.js`+`game-state.js`+`battle-engine.js`+`decks.js`+`ui.js`+`ui-overlay.js`+`ui-panels.js`+`backend-auth.js`。

**特殊攻击形状高亮修复（v19.4）**

- 问题：玩家报障截图——旋斧人选中后，正前方斜角（九宫格内）的炮手可以攻击，但不显示可攻击红环/血条预览。根因 `ui.js` `computeAttackableEnemyIds` 只特判双刀/三刀/懒惰者/燕隼，其余一律按「正前方同列」过滤；旋斧人（自身九宫格）、水瓶座（正前方一整行）、大力士（正前方 1 格）、火神强化（同列 1~3 格）与引擎 `performAttack` 的提前分支形状不一致，导致「明明能打却不亮」。
- 修复：`computeAttackableEnemyIds` 顶部按引擎分支补齐五种形状：旋斧人 `|dr|≤1 && |dc|≤1`、水瓶座 `row === row + forward`、大力士 `col 相同 && |dr| === 1`、火神强化 `col 相同 && 1≤d≤3`；双剑普通攻击被引擎拦截（走攻击按钮选格），不再渲染普通红环。特殊分支仍统一过滤敌方/死亡/镜像/待复活/谄媚，并与 v19.1 血条预览共用同一可攻击集合。
- 边界：纯 UI 高亮口径，不改 `performAttack` 的命中/伤害/目标校验；标准同列单位、同格优先、嘲讽、天秤座动态射程、双鱼座 AOE 按格结算口径不变；若单位本回合攻击次数为 0，红环仍按设计不显示（先看单位底部 ⚔ 是否灰色）。
- 验证：浏览器复现截图场景——旋斧人 row3 右路选中、炮手 row2 中路（对角）由 `computeAttackableEnemyIds` 返回 `[炮手]`，红环+金色血条预览出现；水瓶座正前方三格、大力士前一格、火神强化同列 1~3 格、双剑空集合、标准士兵同列回归全部通过；`verify_v193.js` 86 项全 PASS；33 JS `node --check`；34 处 `?v=19.4`。

**体验层第三批（v19.3）**

- 需求：完成《体验与正向反馈优化方案.md》P2 长线项——成就徽章墙、结算分享图、复盘关键帧码、残血紧张感、教程正向循环。
- 实现：① `experience.js` 增 12 枚本地成就（初尝胜果/首杀先锋/斩杀者/五连斩/十连斩/逆转之刃/铁壁/百人斩/十连胜/塔之征服者/无伤通层/教程毕业），localStorage 持久化，解锁 toast + 音效/轻震，HUD「🏆 成就」打开徽章墙；② 结算「🖼️ 保存战绩图」用 canvas 本地生成 900×1200 战绩卡（无外部资产、不上传）；③ 结算「📼 复盘码」把关键帧压缩成 `DASR1.` Base64 版本码，支持复制/粘贴回看，版本不符直接拒绝（防跨版本错读）；④ 城池 ≤3 血红脉冲 + 低频心跳（音效门控），双方 ≤3 显示「⚔️ 一击互毁」；⑤ 教程步骤完成对勾动画/短音效，走完全部步骤解锁「教程毕业」，首次出现斩杀线弹一次教学气泡（localStorage 只提示一次）；⑥ 所有反馈纯本机，不改结算/战报/协议。
- 边界：成就/个人纪录/分享图/复盘码均只写本机 localStorage，**测试模式（`isTestMode`）不写成就/个人最佳/最快通层**；复盘码只含战报文本、不含账号与状态；分享图仅浏览器下载；心跳/脉冲受音效/特效/reduced-motion 门控；`roguelikeFinishBattle` 只增个人纪录调用，不改存档 schema。
- 验证：`verify_v193.js` 静态+运行时断言；全部 JS `node --check`；33 个 JS 文件、34 处 `?v=19.3`。部署 `play/js/experience.js`+`game-state.js`+`battle-bounty.js`+`battle-death.js`+`battle-engine.js`+`ui.js`+`ui-overlay.js`+`ui-panels.js`+`network.js`+`targeting.js`+`game-flow-place.js`+`roguelike.js`+`play/css/style.css`+`play/index.html`。

**体验层第二批（v19.2）**

- 需求：落地 P1（5-9）——体验设置中心、合成音效、结算个人时刻、移动端触觉、战报「我的高光」。
- 实现：① 新增 `play/js/experience.js` 体验层：`das_experience_settings_v1` 持久化音效/特效强度（完整/精简/减弱）/色盲辅助/字号/跟随系统 reduced-motion/震动；HUD「🎧 体验」与账号设置内共用同一组控件，`fxLevel()/sfxEnabled()/hapticsEnabled()` 全局门控；② WebAudio 振荡器+噪声合成短音（放置/攻击/击杀/首杀/斩杀/胜利/失败/心跳/成就/教程），首次交互懒创建 AudioContext，零外部资产；③ 结算新增「✨ 属于你的时刻 / 本局高光」：最高连杀、斩杀数、输出核心、助攻、本体伤害、残血反杀，个人最佳对照（最高连杀/单局斩杀/最快通层）与失败安慰「最接近的一刻」；④ 击杀/斩杀/胜利短震；⑤ 战报工具栏「⭐ 我的高光」按击杀方过滤（从「被蓝方/红方 X 击杀」文本解析，联机客机也能识别）。
- 边界：设置只写本机 localStorage；音效/震动不支持自动跳过；个人最佳/最快通层只本地记账；战报只加过滤 chip，不改任何日志文案与统计锚点；不新增跨端状态字段。
- 验证：`verify_v193.js`（覆盖 v19.1~v19.3）静态+运行时断言；`play/js/experience.js`/`ui-panels.js`/`ui-overlay.js`/`game-state.js`/`game-flow-place.js`/`ui.js`/`roguelike.js` `node --check`；34 处 `?v=19.3`（与 v19.3 同版发布）。部署 `experience.js`+上述文件+`style.css`+`index.html`。

**体验层第一批（v19.1）**

- 需求：落地 P0（1-4）——血条伤害预览、首杀/斩杀仪式、静默拒绝清零、对方回合持续指示。
- 实现：① `ui.js` 新增只读 `previewBasicAttackHpLoss`：选中本机可攻击单位时，可命中敌方血条上叠白色「即将损失」覆盖段（斩杀线目标金色），width = 实际预览扣血 / barDenom，绝对定位不改现有 生命/护盾/法术护盾 三段布局；守卫/盾兵替伤、护身符、绫罗护体按 0 掉血处理；② `game-state.js` 新增 `showFirstBlood`/`showExecuteFx`：全场首杀弹「🩸 首杀！」横幅（本机视角），斩杀线预判且实际死亡弹「💀 斩杀！」+≤12 粒子+屏幕边缘短红光；`battle-engine.js` 攻击前记录 `_executePending`，`battle-death.js` 仅在本次攻击真实击杀时兑现，复活甲/猫九命/护盾救下不触发；联机新增 `firstBlood`/`execute` fx 分支，旧客机忽略未知 fn；③ `network.js` 补 `networkWaitFeedback`/`networkNotifyGuest`：等待弹窗、pending 白名单、主机丢弃分支给节流解释；`targeting.js` 空点格 toast 1 秒节流；④ `ui.js` 回合文字旁呼吸点「对方行动中/AI 行动中」、手牌区等待提示，联机对方回合手牌 opacity 0.72（热座不降）。
- 边界：纯展示；不改伤害链/结算/战报/协议；首杀整局一次；斩杀仪式只在「预判必死且真死」触发；特效强度/音效设置门控；血条预览段不计入三段比例。
- 验证：`verify_v193.js`（覆盖 v19.1~v19.3）静态+运行时断言；`ui.js`/`game-state.js`/`battle-engine.js`/`battle-death.js`/`network.js`/`targeting.js` `node --check`；热座/人机/联机等待态矩阵；34 处 `?v=19.3`（与 v19.2/v19.3 同版发布）。

**斩杀线高亮（v19.0）**

- 需求：选中我方单位时可命中敌方给红色高亮；若「本次攻击一定能让该敌方死亡」，给更突出的高亮指示其处于斩杀线内，让玩家一眼看到击杀机会。
- 实现：① `ui.js` 新增只读预览 `previewBasicAttackDamage(attacker, target)` / `isLethalAttackTarget(attacker, target)`：镜像 performAttack 基础伤害段（鼓舞→祭献+1→酒类×2→炮手蓄势→爱妃光环/反击/炽炎同序只读→星痕/妖刀/凝血/盟誓/傲慢走 `applySourceDamageMods(log=false)`）与 applyDamageWithSource 防御链（旗手/碎镜/虚无之衣/蓄势盾/护盾/暗影纱/魔女/魔女庇护/麻木者/纱琳定身+1）；掠影按目标逐个算基础+round(已损×50%)，银运按不暴击保守计算。② 斩杀线判定＝预览伤害覆盖当前生命且不存在会改变结果的机制：守卫/盾兵替伤、可用手牌护盾、未用过护身符、绫罗护体、无敌/绝对免疫存在即排除；血舞按「最大抵消（额外攻速×2）后仍必死」判定。③ renderUI 在可攻击目标中算斩杀子集，单位叠加 `.lethal-target`：金红双环+0.8s 快脉冲+💀状态行徽标（内联，不受 overflow:hidden 裁切）（`style.css`），覆盖普通攻击红环；纯展示不改点击/结算。
- 边界：只影响本机回合选中时的攻击高亮展示；不改攻击结算/战报/网络协议；预览只调纯函数、不消耗 counterBonus/不记助攻；蓄力/眩晕/无攻击能力单位本就不显示可攻击高亮故无斩杀线；技能伤害不在斩杀线预览内（仅普攻）。
- 验证：热座实测——剑客 AOE 同格 life1/life3 士兵仅 life1 标斩杀线；排除矩阵护盾2/同行守卫/护身符/攻方弱化/血舞额外攻速1 全正确；真实攻击斩杀线目标死亡、非斩杀线目标剩 3-1=2 与预览一致；`ui.js` `node --check`；33 处 `?v=19.0`。部署需 `play/js/ui.js`+`play/css/style.css`+`play/index.html`。

**联机客机选中态被快照清除修复（v18.99）**

- 问题：联机模式客机有时「放不了牌」（玩家报障确有其事，双 tab 真 P2P 复现）：客机选牌是本地状态（手牌点击只调本地 `selectHandCard`，不转发）；主机在结算期间每次 renderUI 都推快照（含结算客机自己的动作与回合开始自动结算），`networkApplyState` 整包覆盖 gameState（仅保留 isModalOpen），把客机刚选中的 `selectedCardIdx` 清成 -1；随后点格转发 `cardIdx=-1`，主机走取消选中分支，**静默失败、无 toast 无日志**。`selectedUnitId` 同被清（移动/攻击选中偶发无响应）。高发窗口：刚切到自己回合、自己上一个动作刚结算完、连续快速出牌。
- 修复：① `network.js` `networkApplyState` 在客机自己回合内保留本地选中态：同下标同名保留；手牌刚少一张（上一次放置/弃牌结算落地）且选中牌前移一位时按下标-1 保留；单位选中只要本单位仍存活即保留；对不上则沿用快照值避免选错牌。② `targeting.js` `cellClick` 附带 `cardName`；`network.js` 新增 `networkResolveHandIdx(idx, name)`：下标错位时按牌名回退到距原下标最近的同名卡（主机 `cellClick` 入口使用），防连续快出牌选错牌/放错牌/被拒绝；不带该字段走原下标路径（兼容旧客机）。③ `networkForward` 对客机自己回合被主机决策标志(hm)挡住的 cellClick/unitClick 补一条本地 toast 反馈，消除「点了没反应」观感。
- 边界：只改客机选中态保留、主机下标对齐与被挡反馈；不改结算/战报/协议语义；非自己回合只读忽略仍静默；手牌入口 toast 与确认弹窗流程不变；非单位手牌（护盾/血舞等）仍不可放置、费用不足拒绝逻辑不变。
- 验证：双 tab 真 P2P 修复前后对照——修复前单次主机 renderUI 推送即清选中且点格静默失败；修复后选中保留（含手牌减一移位分支）且放置成功；`networkResolveHandIdx` 错位/精确/回退/无名牌透传四情形正确；费用拒绝与非单位手牌行为不变；`network.js`/`targeting.js` `node --check`；33 处 `?v=18.99`。部署需 `play/js/network.js`+`targeting.js`+`play/index.html`。

**回合切换横幅（v18.98）**

- 需求：回合结束切到另一方时，给双方一个醒目的「回合开始」提示，让回合切换更直观（此前仅有战报分界条与顶部 HUD 文字，切换瞬间不够醒目）。
- 实现：① `game-state.js` 新增 `showTurnBanner(side, bigRound)`：屏幕中央横贯的阵营色横幅（蓝方蓝/红方红），主标题+副标题「第 N 大回合 · 阵营 · 状态」；联机/人机按本机视角显示「你的回合 / 对方回合 / AI 回合」，热座显示「蓝方回合 / 红方回合」；`pointer-events:none` 不拦截点击，`z-index:2500` 低于预牌/弃牌(3000)与确认/选择(6000)弹窗，不盖回合开始决策弹窗；滑入→停留约1.4s→淡出，约2.2s 自动移除，连续切换旧横幅立即替换。② `game-flow-turn.js` 在 `startTurn` 包装层（`networkTurnSetupBegin` 之后）调用，覆盖开局首回合（decks.js 直调）/endTurn 切换/AI 切换/兜底强制切换全部路径；此时 `networkTurnSetupDepth>0`，横幅 fx 不被「主机等待客机回合」门控拦截。③ `network.js` `networkReplayFx` 增 `turnBanner` 分支：主机经 `networkToast` 发独立 fx 消息（与 toast/连杀同通道），客机按本机视角重放——联机双方同时收到回合切换提示。④ `style.css` 增 `.turn-banner`/`.side-blue`/`.side-red`、`turnBannerIn/turnBannerOut` 动画与移动端适配。
- 边界：纯展示特效，不改回合结算/战报日志/网络协议语义（fx 仅新增 fn 分支）；不写战报、不走 toast；模式选择/等待室不弹（仅 startTurn 调用）；试炼塔/单人无限按阵营同样提示；无卡面/卡池/技能改动，不涉及 CARD_LAST_CHANGED。
- 验证：浏览器实测人机完整回合流，MutationObserver 捕获「🔴 AI 回合 | 第 1 大回合 · 红方 · 思考中…」与「🔵 你的回合 | 第 2 大回合 · 蓝方 · 请操作」；热座文案、客机 `networkReplayFx('turnBanner')` 重放、`pointer-events:none`/`z-index:2500` 逐项验证；控制台无报错；`game-state.js`/`game-flow-turn.js`/`network.js` 3 个 JS `node --check`；33 处 `?v=18.98`。部署需 `play/js/game-state.js`+`game-flow-turn.js`+`network.js`+`play/css/style.css`+`play/index.html`。

**AI 憋费攒卡与忌惮玩家手牌（v18.97）**

- 需求：让 AI 学会憋费攒卡（不为下低价值填充牌而花光费用，攒到能一次下出关键牌），并忌惮玩家手牌（对方下回合握有杀手/AOE 时不送脆皮填充牌）。
- 实现：`ai-eval.js` 新增 `aiHandBankTarget(side)`（手里「现在放不起、下回合憋费就放得起」的最高价值牌）、`aiEnemyHandPressure(side)`（对方下回合放得起的手牌杀手数/AOE数/总伤）、`aiShouldHoldCard(side,card)`（hard+：有更高价值憋费目标且当前为低价值填充牌→忍住不下；对方手牌压力高且当前为脆皮低价值填充牌→不送）；`ai.js` 出牌循环对 `aiShouldHoldCard` 为真的牌跳过（攒费/不送）。复用 `aiEstimateNextTurnMana`（含费机/费者加费）与 `aiGetCardCost`（国王/狂战士）。
- 边界：仅 hard/master/expert 生效（easy/normal 保持原节奏，便于 A/B）；关键牌/经济牌（高优先级）不受憋费限制；试炼塔本系优先牌（priority+24）视为关键牌不被憋；对方无手牌或手牌下回合放不起时不忌惮；憋费只影响「是否下填充牌」，不影响攻击/移动/技能。
- 验证：`verify_v1897.js` 新增 10 项（憋费目标识别/忍填充/关键牌不受限/放得起不憋/无目标可下/忌惮杀手/无手牌不忌惮/easy 不启用），合计 126 项全 PASS；浏览器 `rogue_assert` 87/87；32 JS `node --check`。部署需 `play/js/ai-eval.js`+`ai.js`。

**禁卫 AI 禁用选牌修复（v18.97）**

- 问题：AI 施放禁卫·禁用时 `showSelect` 未传 `aiChoice`，默认选对手手牌第一张，经常禁用「对方下回合根本没费放置」的牌，浪费控制。
- 修复：`skill-effects.js` `disableHandCard` 新增 `aiChoice`——按「对方下回合可用费用」筛选放得起的手牌，在其中选价值最高者禁用；对方下回合全都放不起时返回 -1 取消本次禁用（不浪费技能）。`ai-eval.js` 新增 `aiEstimateNextTurnMana(side)`：下回合费用 = 基础回合收入（死亡回合 0/常规 1/6 大回合后 2/无限 2）+ 费机加费（存活且次数<3 每台 +1）+ 费者攻击加费（存活可行动每个 +1），上限 manaMax；费用按 `aiGetCardCost`（含国王征税/狂战士动态费）。`CARD_LAST_CHANGED` 禁卫 v5.6→v18.97。
- 边界：人类玩家禁用弹窗不变（仍手动选）；联机 `aiChoice` 随 payload JSON 安全化剥离、远端人类手动选；已禁用的牌不重复选；费机/费者额外加费会让「当前放不起」的牌下回合放得起，从而成为合法禁用目标。
- 验证：`verify_v1897.js` 新增 4 项（跳过放不起选放得起/费机费者加费估算/加费后高价值牌成为目标/全放不起取消），合计 116 项全 PASS；浏览器 `rogue_assert` 87/87；32 JS `node --check`。部署需 `play/js/skill-effects.js`+`ai-eval.js`+`game-state.js`。

**处女座圣盾祝福施加时净化解控（v18.97）**

- 问题：单位被眩晕后，处女座对其施加圣盾祝福进入霸体，但已有眩晕不被解除（霸体此前只免疫新控制），单位本回合仍无法行动。
- 修复：`skill-effects.js` `virgoBless` 效果在 `addVirgoBless` 后调用 `cleanseUnitNegativeEffects(t, { restoreAction: true })`（与净化师/雅典娜同口径），净化眩晕/沉默/弱化/致盲/定身/鼠疫并恢复被「眩晕跳过行动」封锁的本回合移动/攻击/技能；蝎毒/魔矢等不可净化标记保留。`CARD_LAST_CHANGED` 处女座 v18.58→v18.97。
- 边界：仅施加祝福时净化一次，此后霸体免疫新控制；多处女座重复祝福同一友方时每次施加都尝试净化（无控制则无操作）；不改护盾层数与每回合刷新口径；净化口径与净化师一致（不解除蝎毒/魔矢/龙焰/水瓶座封锁/禁卫禁用/凝血禁疗）。
- 验证：`verify_v1897.js` 新增 6 项（获得霸体/解眩晕/恢复行动/净化六类/蝎毒魔矢保留/无控制不改动），合计 112 项全 PASS；32 JS `node --check`。部署需 `play/js/skill-effects.js`+`game-state.js`（`?v=` 仍 18.97）。

**新卡·燕隼（v18.97）**

- 需求：1级3费3血2物伤（⚔️2/程2/速1）。被动「隼袭」：① 可与敌方重合，可自由前后左右移动；② 普攻锁定曼哈顿距离 ≤2 的任一敌方单位或敌方本体（与刀魔技能范围相同，无视就近原则），选中后位移至目标所在格（目标为本体或敌方城池内单位时，位移至对应城池列的城下），对目标格内所有敌方造成 2 物伤（锁定本体时对本体造成伤害），位移不消耗移动次数；③ 单回合内造成击杀后本回合攻击次数立即 +1，每回合最多触发 2 次（击杀加盾机制已移除）。
- 实现：① `cards.js` 新增 `yanSun`（纯被动、无技能、`applyRule9:false`，intro「重合刺客 · 位移横扫，击杀续攻」，desc ①②③ 分行）；`CARD_LAST_CHANGED` 燕隼 v18.97。② `game-state.js` `OVERLAP_ENEMY_CARD_NAMES` 增「燕隼」（放置/移动/拉拽/瞬移同口径不阻挡）。③ 自由移动：`game-flow.js` `tryMoveUnit`、`ui.js` `computeMovableCells`、`ai.js` `aiTryMove` 三处名单增燕隼。④ `battle-engine.js` 新增 `performYanSunAttack`（单位目标：曼哈顿≤2 校验→`enforceAttackTarget` 嘲讽→位移→单格 AOE 2 物伤，增伤与通用普攻同序、爱妃光环按目标格判定）、`performYanSunBaseAttack`（本体目标：曼哈顿≤2 内无守军城池格→位移至对应城下→`applyBaseAttackDamage`）、`yanSunDisplace`（位移辅助：定身不位移仍结算/落点满拒绝/雷格·白羊踩踏·纱琳定身格按正常移动口径触发/位移中死亡则不结算）、`refreshYanSunKillBonus`（击杀奖励唯一入口，接入伤害链复活甲拦截与正常击杀两处）；`performAttack` 增燕隼分支；`SAME_CELL_PRIORITY_EXEMPT_NAMES`/`PISCES_AREA_ATTACKER_NAMES` 增燕隼；`getValidAttackTaunters`/`isNerdJamValidAttack`/`canAttackBase` 增燕隼曼哈顿特例。⑤ 击杀奖励：攻击次数 +1 为本回合临时加成（`startTurn` 按公式重置），**不再加盾**（击杀加盾机制已移除）；`yanSunKillCount` 每我方回合上限 2，`placeUnit` 初始化、`startTurn` 重置、`resetUnitTransientState` 清零。⑥ `targeting.js` `handleCellClick` 增燕隼本体点选（曼哈顿≤2 内任一城池格）；`ui.js` `computeAttackableEnemyIds` 增燕隼曼哈顿高亮。⑦ AI：`ai.js` `aiTryAttack` 增燕隼专用分支（按格评估 AOE 击杀/命中/悬赏 − 位移落点雷/白羊风险，本体斩杀优先）；`ai-eval.js` 威胁 AOE 命中数、伤害估算爱妃光环按目标格、`aiCanAttackSomethingNow` 曼哈顿、放置/弃牌估值、大师 specialAttackers 同步。⑧ `roguelike.js` 进攻型亲和增 `yanSun`（奖励/许愿按通用非 token 非功能卡过滤自动纳入）。⑨ 卡池 120 条/可玩 119、技能定义仍 65；卡登记表/角色介绍/README/AI_HANDOVER/RELEASE_CHECKLIST 同步。
- 边界：普攻为格点 AOE，豁免同格优先/就近阻挡（与掠影/旋斧人同口径）；双鱼座按格结算免疫（不拒绝攻击）；嘲讽仍生效（曼哈顿≤2 内显眼包强制目标）；被定身不位移但伤害仍落目标格（掠影同口径）；落点友方已满拒绝攻击（不扣次数）；位移进入敌雷/重合带盾白羊可致燕隼死亡则攻击不结算；本体攻击需城池格无守军（有守军时点单位走横扫），无视同格/路径阻挡；**本体仅可在敌方城下攻击**（站在城下时只打该城下对应的同列城池格；中线/己方半场不能直接打本体，但中线仍可锁定城池内单位并位移至城下横扫）；击杀奖励含被复活甲拦截的「造成击杀」（与游击兵同口径，赏金/连杀仍按原规则）；每回合上限 2 次、护盾来源不叠加；攻击本体不触发击杀奖励。现有单位不回改。
- 验证：`verify_v1897.js` 126 项全 PASS（静态 33、版本 2、文档 8、运行时 83：卡面/曼哈顿位移横扫/无视就近/单格 AOE/击杀攻击+1与上限/击杀不加盾/本体仅城下+同列可打/中线可打城池内单位但不可打本体/定身·满格·同格·雷·白羊边界/双鱼座·嘲讽/自由移动与重合/UI 高亮/AI/干扰判定/处女座祝福解控/禁卫禁用选牌/AI憋费与忌惮手牌/回归）；32 个 JS `node --check`；33 处 `?v=18.97`。部署需 `play/js/cards.js`+`game-state.js`+`game-flow.js`+`game-flow-place.js`+`game-flow-turn.js`+`battle-death.js`+`battle-engine.js`+`targeting.js`+`ui.js`+`ai.js`+`ai-eval.js`+`roguelike.js`+`skill-effects.js`+`play/index.html`。

**天秤座动态射程（高亮/显示/AI）实时生效（v18.96）**

- 问题：天秤座射程由双方存活单位数动态决定（我方多→1、少→3、相等→2），引擎 `performAttack`/`canAttackBase` 用 `getTianchengRange` 判定；但 UI「可攻击敌人」高亮仍用卡面 `selUnit.range`（固定 2），AI 攻击候选/威胁估算也多用 `unit.range`。表现为：射程 3 时第三格敌人不高亮、射程 1 时第二格敌人仍高亮（点了打不到）；单位状态栏 📏 也不随动态变化。
- 修复：`battle-engine.js` 新增唯一入口 `getEffectiveAttackRange(unit)`（天秤座走 `getTianchengRange`，其余=`unit.range`）；`ui.js` 把攻击高亮抽成 `computeAttackableEnemyIds(selUnit)` 并改用动态射程（同格优先/嘲讽/就近阻挡/双鱼座排除口径不变），单位状态栏 📏 显示当前射程；`ai.js` 新增 `aiUnitRange`、`ai-eval.js` 新增 `aiRangeOf`，攻击候选、`aiCanAttackSomethingNow`、敌方反击/威胁估算、移动估值统一取值。
- 边界：仅天秤座取值变化；剑客成长射程（已写入 `unit.range`）、AOE 范围形状、同格优先/嘲讽/就近阻挡等口径不变；界面只改射程数值来源，配色/交互不变；不涉卡面数值与卡池（119/可玩 118 不变）。
- 验证：`verify_v1896.js` 31 项全 PASS（静态 10、版本 2、文档 6、运行时 13：动态射程取值 1/2/3、高亮随射程变化、就近阻挡、AI 候选与攻击、非天秤座回归）；32 个 JS `node --check`；`rogue_assert` 87/87；33 处 `?v=18.96`。部署需 `play/js/battle-engine.js`+`ui.js`+`ai.js`+`ai-eval.js`+`play/index.html`。

**剑客 AOE 改为包含所在格（v18.95）**

- 需求：剑客应该能打同格敌人——AOE 命中范围包含自身所在格。
- 修复：`battle-engine.js` 剑客分支的 AOE 命中判定由 `rel >= 1` 改为 `rel >= 0`（命中「所在格 + 正前方同列 0~射程」内所有敌人；目标选择原本已允许距离 0）；`cards.js` 剑客 desc 同步「所在格及正前方同列 2 格内所有敌人」；`CARD_LAST_CHANGED` 剑客 v5.6→v18.95；卡登记表/角色介绍/游戏介绍/教程/一般规则补注同步。
- 边界：剑客仍属 AOE，不吃 v18.93 的「同格优先」约束（同格敌人本来就会被 AOE 覆盖，点正前方也能同时打到）；射程成长（击杀后 +1）、穿透（可越过中间敌人）、伤害数值/攻击侧加成/助攻/嘲讽口径不变；火神强化仍从前方第 1 格起（不含同格）；`ai.js` 的「打不到同格」候选剔除移除剑客，站位评分 `aiAoeCells` 计入所在格；双鱼座同格仍不被命中（免疫）；卡池/等级/费用不变。
- 验证：`verify_v1895.js` 32 项全 PASS（静态 11、版本 2、文档 6、运行时 13：同格+前方同时命中、点同格/点前方等价、仅同格敌人也能攻击、射程限制、双鱼座免疫、同格优先豁免、火神强化回归、AI 出手与双命中）；32 个 JS `node --check`；`rogue_assert` 87/87；33 处 `?v=18.95`。部署需 `play/js/battle-engine.js`+`cards.js`+`ai.js`+`game-state.js`+`ui-overlay.js`+`play/index.html`。

**旋斧人改为 2 费（v18.94）**

- 需求：旋斧人费用 1→2，其余数值（3 血 / 🔮1 / 程1 / 速1 / 3 级）与机制不变。
- 实现：`cards.js` 的 `xuanFuRen.cost` 1→2；`CARD_LAST_CHANGED` 旋斧人 v5.6→v18.94；卡登记表费用列/版本列同步；`card_config.json` 未覆盖旋斧人，无需改；AI 出牌估值（`ai-eval.js` 的 `c.dmgValue*3 + c.life - c.cost*2` 等）与手牌费用预览按 `cost` 动态计算，自动生效。
- 边界：卡池构成、卡组配比与等级（3 级）不变；旋斧人九宫格 AOE 范围/伤害/助攻/嘲讽口径不变；全卡池模式牌数 248、预设/试炼塔卡组不改；现有存档中的手牌按卡名为准，费用读取最新卡表。
- 验证：`verify_v1894.js` 28 项全 PASS（静态 9、版本 2、文档 6、运行时 11：卡池/费用/其余数值/全卡池 248/`placeUnit` 扣 2 费/费用不足拒绝）；32 个 JS `node --check`；`rogue_assert` 87/87；33 处 `?v=18.94`。部署需 `play/js/cards.js`+`play/js/game-state.js`+`play/index.html`。

**刀魔等单体攻击未遵守同格优先（就近原则）（v18.93）**

- 问题：红方刀魔与蓝方旋斧人同格（刀魔「可与敌方重合」叠上去），正前方 1 格是蓝方爱妃；AI 刀魔没有先打同格的旋斧人，而是越过它攻击爱妃，违反「就近原则：同格敌人最优先」。根因：`battle-engine.js` 通用单体普攻的就近检查只从正前方一格起算，`isSameCell` 分支直接跳过检查，同格敌人从不作为「更近的敌人」；UI 只在点击层拦截（`ui.js` 的 `hasSameCellEnemy`），AI 目标选择（`ai-eval.js` `aiSelectAttackTarget`，按斩杀线/威胁/集火）不感知同格，两条路径都没有引擎级校验。
- 修复：`battle-engine.js` 新增唯一口径 `sameCellPriorityUnit` / `getSameCellAttackTargets` / `mustAttackSameCellFirst`，在 `performAttack` 所有普攻分支之前统一校验「同格优先」：有可命中同格敌方时，点正前方目标直接拒绝（提示「与敌方重合，必须先攻击同格的敌方（就近原则）」、不消耗攻击次数、不写伤害日志）；目标本身就是同格敌人时正常放行。豁免写在同一个入口：懒惰者（全场攻击）、掠影（无视就近）、蓄力锁定释放（`_skipAutoCharge`），以及 AOE/格点类（双刀/三刀/水瓶座/剑客/旋斧人/银运/鞑靼/镜中人/双剑/龙兵/大力士/火神强化）——按各自范围结算；蓄力单位（斧兵/弩手/重斧兵）同格可锁，同样必须先打同格。`ui.js` 点击门禁与攻击高亮、`ai.js` 攻击候选过滤与嘲讽顺序（同格优先时跳过嘲讽，就近优先于嘲讽）全部改用同一入口；`ai.js` 另对「攻击形状不含自身格」的单位（剑客/双刀三刀/水瓶座/双剑/大力士/火神强化）剔除同格候选，避免 AI 点了也打不到、空耗行动；教程 `ui-overlay.js` 同步「AOE/格点类不受同格优先约束（剑客/火神强化打不到同格）」。
- 边界：双鱼座（不可命中）、镜像、复活甲待复活尸体不计入同格阻挡；`canAttackBase` 原有「同格守军不可攻城」不变；同格目标正常消耗攻击次数；`_skipAutoCharge` 蓄力释放必中不变；AOE 单位不再被同格敌人锁死（顺带修掉同格有敌人时剑客/双刀/三刀/水瓶座/火神强化「高亮只剩同格、点同格又打不到」的潜在死锁）；人类/AI/联机重放同口径，人类点击仍先被 UI 拦截（提示文案一致）。
- 验证：`verify_v1893.js` 87 项全 PASS（静态 13、版本 2、文档 7、运行时 65：复现场景、单体同口径、蓄力同格可锁、AOE 豁免、AI 选目标与 AOE 候选过滤、回归）；32 个 JS `node --check`；`rogue_assert` 87/87；33 处 `?v=18.93`。部署需 `play/js/battle-engine.js`+`play/js/ui.js`+`play/js/ai.js`+`play/js/ui-overlay.js`+`play/index.html`。

**催眠师 AI 每回合必晕（含被动单位）（v18.92）**

- 问题：会用技能的 AI 难度（困难/大师/专家）下，催眠师不会每回合都用催眠——敌方只剩费机/军营/武器商/爱妃/牧师等「纯被动单位」（0 攻 + 无主动技能）时整回合空过。根因是 v18.76 给纯控制技能加的「剔除控制无用目标、全被动则返回 null 跳过」过滤：催眠师是 0 攻纯控制单位，除催眠外没有别的行动，被该过滤一刀切后只要敌方全是被动单位就永远不出手（有用目标被打死后即表现为「只用一次」）。
- 修复：`skill-config.js` 的 `hypnotistStun` 新增 `bypassControlTargetFilter: true` 标志；`ai.js` 的 `aiSelectSkillTarget` 纯控制分支检查该标志——带标志的技能跳过「被动剔除」，落到按 `aiEvaluateThreat` 选威胁最高的敌人（含被动单位）。只要敌方有存活单位，催眠师每回合必晕一个，恢复卡面「每回合定住一个敌人」。数据驱动（按技能定义标志，不硬编码卡名）。
- 边界：**其它纯控制技能（弱化/致盲/谄媚等）仍按 v18.76 剔除被动目标**（它们多有普攻可 fallback，晕被动确属浪费）；双鱼座仍不可被控制（v18.91，`aiSelectSkillTarget` 优先非双鱼）；催眠师对含可行动目标的场面仍按威胁分选目标；眩晕 2 小回合/每回合 1 次/冷却 0 不变；人类玩家手动施放不受影响。
- 验证：`verify_v1892.js` 22 项全 PASS（静态 5、版本 2、文档 5、运行时 10：目标选择 6 + 多回合 1 + 完整回合循环 1 + 就绪 2）；vm 真实代码复现修复前「纯被动敌方 0/20 回合眩晕」→ 修复后「20/20」；32 个 JS `node --check`；33 处 `?v=18.92`。部署需 `play/js/ai.js`+`skill-config.js`+`game-state.js`+`play/index.html`。

**双鱼座「无法命中」免疫补漏（v18.91）**

- 问题：双鱼座卡面「无法被伤害、控制、秒杀/斩杀和鼠疫命中」，但多条路径绕过免疫：①伤害咽喉 `isPisces` 判定带 `amount>0` 门槛——0 伤害实例（被魔矢压到 0 攻 + 凝血之刃/盟誓、鞑靼铳枪 0 伤段）先穿过免疫、再被链内攻击侧加成抬成 1 真实扣血；0 伤害还会触发手牌护盾弹窗、追刃 `attackedEnemyIds` 记录与 attacked 助攻埋点。②普攻后置标记（法师弱化/天蝎蝎毒/赫尔墨斯标记）与水瓶座横扫沉默不查 `isPisces`——双鱼座被弱化后自己攻击反而「伤害无效」，或被永久挂蝎毒。③魔矢/天罚/龙焰/共生死/谄媚/因果狙击可标记/锁定双鱼座——共生死伙伴死亡时 `partner.life=0` 直接带走双鱼座（绕过一切免疫）；魔矢把双鱼座攻击压到 0 后它失去攻击能力。④单体攻击/蓄力锁定/巫师转嫁/四眼仔干扰判定仍把双鱼座当合法目标，点它浪费攻击/蓄力/干扰；飞扇自动选目标会打空在双鱼座身上。
- 修复：①伤害咽喉改无条件 `isPisces(target)` 拦截（与伤害链「⓪ 入口拦截先于 ① 攻击侧加成」口径对齐）。②新增 `rejectPiscesAttackTarget`/`isPiscesAreaAttacker`：骑士/双刀三刀/通用普攻单体分支 + 斧兵/弩手/重斧兵自动蓄力与锁定接口 + 巫师转嫁目标集合/点击拒绝 + 四眼仔 `isNerdJamValidAttack` 统一拒绝双鱼座（不消耗攻击次数，与谄媚拦截同口径；AOE 分支掠影/银运/旋斧人/水瓶座/剑客/鞑靼/火神强化/大力士摔投按格结算不受影响）。③法师弱化/天蝎蝎毒/赫尔墨斯标记/水瓶座沉默补 `!isPisces`；魔矢/天罚/因果狙击/谄媚目标过滤加 `notCardName:"双鱼座"` + 效果层兜底（魔矢 preCheck 只剩双鱼座时拒绝）；爱神共生死选择阶段拒绝 + 效果层抛 `SKILL_CANCELLED`；飞扇自动选目标跳过双鱼座。④龙焰结算抽出 `resolveDragonFlame(side)`（行为不变、便于回归），灼烧/烙印两段都跳过双鱼座（含旧档遗留标记）。⑤双鱼座卡面 desc ③ 补「标记与锁定也不能选择它」；`CARD_LAST_CHANGED` 双鱼座 v18.91。
- 边界：位移（塞壬拉拽/牛仔拉动/歌女换位/稻草人吸引/风兵击退/大力士摔投）对双鱼座仍按 v16.44 口径允许；友方动作（同化/变形/反噬转移/圣盾祝福等）不受影响；普通单位的伤害/标记/蓄力/转嫁/共生死/嘲讽 redirect 全部不变（拒绝判定在 `enforceAttackTarget` 之后）。
- 验证：`verify_v1891.js` 101 项全 PASS（静态 27、版本 2、文档 6、运行时 66：伤害咽喉 12、攻击入口 22、标记技能 22、既有口径回归 8、就绪 2）；32 个 JS `node --check`；33 处 `?v=18.91`。部署需 `play/js/battle-engine.js`+`skill-charge.js`+`skill-config.js`+`skill-effects.js`+`game-flow-turn.js`+`game-state.js`+`cards.js`+`play/index.html`。

**爱妃移除自身法伤减免（v18.90）**

- 需求：删除爱妃「自身受法伤 -1」被动，只保留前方两格友方物伤/法伤 +1 光环。
- 实现：`applyAifeiAura` 删除 `reduce` 分支与返回值；`battle-engine.js` 法伤段删除爱妃减免/全免分支；`ai-eval.js` 删除 `aiAifeiMagicReduce`、目标爱妃减免、法伤放置排除；`ai.js` 斯巴达盾击估算不再扣爱妃减免；`cards.js` 爱妃 passive/desc/intro 同步；复盘面板标题由「爱妃庇护」改为「爱妃光环」。
- 验证：`rogue_assert` 71 爱妃受击按 1 点、75 改为有/无爱妃伤害都为 1、对爱妃伤害为 1；32 个 JS `node --check`；33 处 `?v=18.90`。部署需 `play/js/battle-engine.js`+`cards.js`+`ai-eval.js`+`ai.js`+`game-state.js`+`ui-panels.js`+`play/index.html`。

**鼓手数值调整（v18.89）**

- 需求：鼓手攻击 0→1、生命 3→2。
- 实现：`cards.js` 鼓手 `life:3→2, dmgValue:0→1, range:0→1`（射程一并改为 1，否则 1 攻 0 程只能打同格）；`CARD_LAST_CHANGED` 鼓手 v18.89；卡登记表/角色介绍/游戏机制说明同步；`ai.js` 把 `drummerBuff` 加入 `AI_PRE_ATTACK_SKILLS`，先鼓舞再普攻。
- 测试：`rogue_assert` 76 改为“鼓手 2血/1攻/1程 + v18.89”；56 的 0攻附魔样本移除鼓手；32 个 JS `node --check`；33 处 `?v=18.89`。部署需 `play/js/cards.js`+`game-state.js`+`ai.js`+`play/index.html`。

**expert / Extra AI 复杂技能跳过修复（v18.88）**

- 问题：`skipSkills` 用 `aiDifficulty !== 'hard' && !aiIsMaster()`，而 `aiIsMaster()` 默认要求 `__aiMasterLegacy=true`；expert（Extra 层）和 master 默认因此跳过变形、镜中人生镜像、赫菲斯托斯锻造、风女、反击兵蓄势、色欲者邪吻/谄媚、飞马座驮起等技能，Extra AI 偏弱。
- 修复：改为 `advancedSkillAi = hard || master || expert`，仅简单/普通跳过；`singerSwap` 仍保留单独跳过。
- 验证：expert 反击兵 `counterBrace` 成功、normal 仍拒绝；expert 镜中人 `mirrorSpawn` 成功生成镜像；expert 赫菲斯托斯 `hephaestusBlock` 不卡等待。32 个 JS `node --check`；33 处 `?v=18.88`。部署需 `play/js/ai.js`+`play/index.html`；旧 AI 基准（尤其 expert）需重跑。

**Extra 层云端存档 400 修复（v18.87）**

- 问题：Extra 存档含 `extra:true`、`floor:17`，服务端 `api/roguelike_save.php` 仍按 16 层校验键列表/楼层上限/胜利楼层，返回 400 `save_format`，控制台报 `api/roguelike_save.php:1 400`。
- 修复：服务端 `roguelikeRunKeys` 支持可选 extra（旧档兼容）、floor 1..17、`roguelikeFloorMarks(17)`、`won` 允许 floor17+extra、`reward/route` 拒绝 floor17。
- 验证：本地无 PHP 运行时，按客户端同口径静态修改；部署后需在 Extra 胜利/失败各触发一次云端存档确认 200。32 个 JS `node --check`；33 处 `?v=18.87`。部署需 `api/roguelike_save.php`（必须）+ `play/index.html`。

**绫罗眩晕解除后攻击次数修复（v18.86）**

- 问题：眩晕施法者死亡时，`removeUnit` 的内联恢复公式只算 `1 + extraAttacks`，漏了绫罗离身 +1（与射手座连射），绫罗恢复后只有 1 次攻击。
- 修复：该路径统一调用 `restoreActionsAfterStunCleanse`，使用与净化师/雅典娜解控相同的攻击次数公式；保留移动次数口径。
- 验证：`removeUnit` 实测绫罗离身恢复后 2 次、未离身 1 次、射手座蓄势 3 次；`CARD_LAST_CHANGED` 绫罗 → v18.86；32 个 JS `node --check`；33 处 `?v=18.86`。部署需 `play/js/battle-death.js`、`play/js/game-state.js`、`play/index.html`。

**奴隶变形后的当前回合行动修复（v18.85）**

- 问题：变形先写 `extraAttacks` 再 `resetUnitTransientState`，reset 把 `extraAttacks` 清零，且 `keepAction` 保留奴隶的 1 次攻击，双刀/三刀当前回合只有 1 次；`finishDeclarativeSkill` 又把 `skillUsedThisTurn` 置 true，新形态技能显示「已使用」。
- 修复：先 reset 再写入新形态；`extraAttacks=targetCard.extraAttacks`、`attacksLeftThisTurn=1+extraAttacks`；`slaveTransform` 加 `noGlobalSkillLock: true`，变形技能不再锁新形态技能位。
- 验证：浏览器实测双刀 2 次、三刀 3 次、技能位可用、骑士有目标时 `checkSkillPrerequisites` true；`CARD_LAST_CHANGED` 奴隶 → v18.85；32 个 JS `node --check`；33 处 `?v=18.85`。部署需 `play/js/skill-effects.js`、`play/js/skill-config.js`、`play/js/game-state.js`、`play/index.html`。

**Extra 层竖标改为金色 EXTRA（v18.84）**

- 需求：Extra 层右侧原来显示 starter 的 LUNATIC，按参考图的金色发光字色改成 EXTRA。
- 实现：`updateTowerDifficultyMark` 在 `run.extra===true || run.floor===17` 时使用 `tower-difficulty extra visible` 和「EXTRA」，不再走 starter 难度；CSS `.tower-difficulty.extra .td-en` 金色渐变 + 暖金 drop-shadow，字重 800；第 16 层仍为 LUNATIC。
- 验证：浏览器实测 Extra 竖标 `extra visible`/EXTRA/金色渐变，16 层仍 `lunatic visible`/LUNATIC；32 个 JS `node --check`；33 处 `?v=18.84`。部署需 `play/js/ui.js`、`play/css/style.css`、`play/index.html`。

**Lunatic 登顶后 Extra 层（v18.83）**

- 需求：通关狂乱（Lunatic）16 层、显示「登顶成功」后，额外提供「进入 Extra 层」；敌方本体 40 血、初始 9 费、使用玩家卡组的无附魔拷贝；右上角同 8/16 层显示「残影」。
- 实现：`ROGUELIKE_EXTRA_FLOOR=17`、`ROGUELIKE_EXTRA_HP=40`、`ROGUELIKE_EXTRA_MANA=9`；终局面板仅在 `starter===ROGUELIKE_RANDOM_STARTER_INDEX` 且第 16 层 `won` 时显示 Extra 按钮；`roguelikeStartExtra` 设 `run.extra=true/run.floor=17`，`roguelikeBattleSetup` 用 `expandDeck(run.deck.map(...enchant:null))` 生成敌方卡组，玩家卡组保留附魔；`roguelikeValidSave` 允许 Extra 存档；`ui.js` 在 floor 17 显示「残影」；胜利「残影已破」/失败「残影未破」，不发金币奖励。
- 验证：浏览器实测进入后玩家 10 血、敌方 40 血/9 费、敌方弓箭手 2 血无附魔而玩家同卡 3 血带附魔、右上「残影」；`roguelikeValidSave` Extra battle/won 通过；32 个 JS `node --check`；33 处 `?v=18.83`。部署需 `play/js/roguelike.js`、`play/js/ui.js`、`play/css/style.css`、`play/index.html`。

**AI 保护位/后排留守（v18.82）**

- 问题：普通 AI 把守卫/盾兵当作前排肉盾放在前排，移动时又没有保护位停留规则；`aiMasterScoreMove` 的保护逻辑默认关闭。守卫/盾兵一路前压，守卫离开同行、盾兵离开原列后保不到人。
- 修复：新增 `aiIsFragileProtectTarget` / `aiGuardShouldHold` / `aiCanAttackSomethingNow` / `aiBacklineShouldHold`；守卫/盾兵在保护线内或身后有脆弱友方时留守；放置优先脆弱友方同行/同列，否则靠后；远程当前位能打或已出手不再前压；常规与大师移动路径接入。
- 验证：浏览器实测（守卫+弓箭手同行 → 守卫不前进；弓箭手同列有目标 → 不前进；`aiFindBestPlacement` 守卫落城堡行）；32 个 JS `node --check`；33 处 `?v=18.82`。部署需 `play/js/ai.js`、`play/js/ai-eval.js`、`play/index.html`。

**费者改为 2 级（v18.81）**

- 需求：费者从 3 级改为 2 级。
- 实现：`cards.js` `feizhe.grade` 3→2；全卡池 249→248 张，2级/3级卡种 47/42→48/41；`PRESET_DECKS[1]` 费者从 g3 移到 g2，并以「鹰眼→剑客」保持 10/15/20 的 100 张配比；试炼塔 F8 敌方卡组 26→25、F9 加不死鸟保持 20 张（9~16 其余层各 -1：20/31/23/22/30/31/30/45）。
- 验证：`rogue_assert` 42 期望 25、49 期望 30/31/30/45；32 个 JS `node --check`；33 处 `?v=18.81`。部署需 `play/js/cards.js`、`play/js/decks.js`、`play/js/roguelike.js`、`play/js/game-state.js`、`play/index.html`。

**爱妃法伤庇护改为仅自身（v18.81）**

- 需求：爱妃的「受法伤 -1」只对她自己生效，不再保护前方友方。
- 实现：`applyAifeiAura` 的减伤分支改为仅 `unit.cardName === "爱妃"`；前方两格友方保留物伤/法伤 +1；`applyDamageWithSource` 日志改「爱妃庇护：自身…」；`cards.js` 爱妃 passive/desc/intro 同步；`ai-eval.js` 的 `aiAifeiMagicReduce` 现仅对爱妃返回 1，注释同步。
- 验证：`rogue_assert` 71 改为攻击爱妃本体（自身全免、费者仍加费）、75 改为验证仅自身减免；32 个 JS `node --check`；33 处 `?v=18.81`。部署需 `play/js/battle-engine.js`、`play/js/cards.js`、`play/js/ai-eval.js`、`play/js/game-state.js`、`play/index.html`。

**纱琳卡面补充定身格持续时间（v18.80）**

- 问题：卡面只写「之后踏入该格的敌人同样被定身 4 小回合」，没有写定身格本身持续多久；实际 `shaLinBoundCells` 的 `turnsLeft=4`（4 小回合 = 2 大回合），且 `applyShaLinCellBinding` 让踏入者按 `cell.turnsLeft` 定身，并非每次重新 4 小回合。
- 修复：`cards.js` 纱琳 desc 改为「① 该格持续 4 小回合（2 个大回合），期间踏入的敌人按剩余时长定身」；`skill-config.js` 短描述同步「定身格持续4小回合，踏入按剩余（限2次）」；纯文字修正，无数值/机制改动。
- 验证：`node --check` 32 个 JS 全通过；33 处 `?v=18.80`；`CARD_LAST_CHANGED` 纱琳 → v18.80，`卡登记表` 版本同步。部署需 `play/js/cards.js`、`play/js/skill-config.js`、`play/js/game-state.js`、`play/index.html`。

**回退「终局面板层名」——层名只在战斗界面显示（v18.79）**

- 需求：v18.78 在登顶/结束结算面板里加了一行「湛月/余霏」，按要求**回退**——只要「第 8 / 16 层局内（战斗界面）」能看到层名即可。
- 回退内容：删除 `roguelikeFinalSettlementPanel` 的 `.roguelike-final-floor-mark` 行与 `style.css` 对应样式；删除 v18.78 新增的 `roguelikeFloorMarkName` 映射；`ui.js` 的 `updateTowerFloorMark` 恢复 v18.00 原实现。
- 保留现状：第 8 层战斗右侧竖标「湛月」、第 16 层战斗「余霏」；其它楼层、结算状态（`won`/`lost`）隐藏；竖标位置/样式不变，不影响战斗数值/AI/战报。
- 验证：`verify_v1879.js` **21 项全 PASS**（静态回退检查 6 + 版本/文档 5 + 运行时 10：从 `ui.js` 抽取真实 `updateTowerFloorMark` 跑 8/16/9/结算/非 roguelike/空档/缺元素各分支）；浏览器实测（v18.79）：第 8 层战斗「湛月」、第 16 层战斗「余霏」、第 9 层隐藏、登顶结算无层名行；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.79`。部署需 `play/js/ui.js`、`play/js/roguelike.js`、`play/css/style.css`、`play/index.html`。

**试炼塔层名「湛月/余霏」在终局面板也显示（v18.78，已被 v18.79 回退）**

- 问题：`#towerMark` 右侧竖标只在 `roguelikeRun.status === 'battle'` 时显示，8 层「湛月」/16 层「余霏」到了登顶结算（`status === 'won'`）就隐藏；而 `roguelikeProgress()` 里显示的是敌人标题「终塔领主」，所以登顶成功面板上完全看不到「余霏」两个字（用户截图即此场景）。
- 修复：①`roguelike.js` 抽出唯一映射 `roguelikeFloorMarkName(floor)`（8→湛月 / 16→余霏 / 其它空），`ui.js` 的 `updateTowerFloorMark` 改用它（带 `typeof` 兜底，竖标仍只在战斗界面显示）；②`roguelikeFinalSettlementPanel` 在标题下新增一行层名（仅 8/16 层插入，其它楼层不插空行），样式 `.roguelike-final-floor-mark`（金色楷体 + 两侧细线）。
- 边界：终局面板同时覆盖「登顶成功」与「试炼塔结束」（第 8 层失败结算会显示「湛月」）；旧档 `floor` 为字符串/缺省时安全返回空；战斗界面竖标的位置/样式/显示条件不变；不改战斗数值、不改 `roguelikeProgress()` 的进度文案（敌人标题仍是终塔领主）。
- 验证：`verify_v1878.js` **16 项全 PASS**（静态 5 + 版本/文档 5 + 运行时 6）；浏览器实测 v18.78：伪造 `floor:16/status:'won'` 打开终局面板 → 标题下出现「余霏」（金色楷体 + 两侧细线）；`floor:8` → 「湛月」；`floor:9` → 不出现该行；战斗界面竖标仍只在 battle 显示。`rogue_assert` 87/87、`check.ps1` 32/0、33 处 `?v=18.78`。部署需 `play/js/roguelike.js`、`play/js/ui.js`、`play/css/style.css`、`play/index.html`。

**AI 威胁评估改为「下回合真实数值与价值」动态模型（v18.77）**

- 问题：`aiEvaluateThreat` 旧版只按**卡面数值**（攻击力×3 / 射程×2 / 本回合剩余攻击次数×5 / 生命）+ **固定卡名加分**（费机+25、武器商+35、重斧兵蓄力+40、公主+28…）算威胁。结果：面板漂亮但下回合打不出伤害的单位被高估；真实 buff/装备/护盾/蓄力/眩晕/经济剩余/光环覆盖完全没进模型（v18.76 的「晕费机」只是其中一个表象）。
- 修复：重写为**动态模型**（接口与 0~100 区间不变），四块按当前局面实时计算：
  ① **输出** = 真实单次伤害（鼓舞/祭献/送酒/炮手层数/懒惰蓄力/爱妃光环/星痕/妖刀/断脊/雷刃）× **下回合攻击次数**（startTurn 重置公式：额外攻速/绫罗/射手座）× **实际命中数**（按当前站位统计剑客/火神/水瓶座/旋斧人/懒惰者/双刀·三刀·双剑/标枪手/炮手的 AOE）。
  ② **生存** = 生命 + 各类护盾 + 碎镜减伤30% + 麻木者每次-1 + 雅典娜格挡 + 护身符免致命 / 复活甲 / 猫·蟑螂剩余复活 / 凤凰座 + 绝对免疫·无敌·圣盾 → 击杀成本。
  ③ **价值** = 技能就绪（按 `SKILL_DEFS` 效果类型计价；冷却下回合-1、沉默/致盲≥2 视为封禁）+ **经济剩余**（费机剩几次×6、国王）+ 爱妃光环**实际覆盖人数** + 牧师/中医可治疗人数 + 鼓手/号角兵可增益人数 + 武器商 combo + 嘲讽 + 悬赏。
  ④ **节奏** = 眩晕≥2（回合结束-1 后仍眩晕 → 下回合整回合跳过）、弱化≥2（下回合伤害无效）、蓄力释放（重斧兵/双剑/戟兵/斧兵/反击兵…）、本体压力（用清掉眩晕的浅拷贝判 `canAttackBase`）。
- 边界：双鱼座 ×0.5；死亡/镜像=0；结果夹 0~100；定身只禁移动、不影响普攻威胁；`attacksLeftThisTurn` 不再参与（那是本回合剩余，不是下回合）；v18.76 的纯控制目标过滤继续生效（联动断言通过）。
- 验证：`verify_v1877.js` **48 项全 PASS**（静态/版本/文档 18 + 运行时 30：buffs/装备/AOE/生存/节奏/技能/经济/光环/蓄力/本体压力/边界/与 v18.76 联动）；`rogue_assert` 87/87；`check.ps1` 32/0；AI 对战基准 hard 镜像 4 局 0 报错；33 处 `?v=18.77`。部署需 `play/js/ai-eval.js`、`play/index.html`。

**AI 催眠师不再浪费控制去晕「纯被动单位」（v18.76）**

- 问题：AI 的催眠师每回合都去眩晕玩家的**费机**。原因是纯控制技能（催眠 `hypnotistStun`）在 `aiSelectSkillTarget` 里按 `aiEvaluateThreat` 选目标，而威胁分为了「优先击杀经济单位」给费机 **+25**，费机常年是全场最高威胁——但眩晕只封锁**行动**（攻击/技能/移动），费机的加费是回合开始被动，**晕了完全没影响**（纯属浪费一次控制）。
- 修复：`ai-eval.js` 新增控制收益判定——`aiIsControlUselessTarget(unit)`（无攻击能力 `hasAttackAbility` 且无主动技能 = 纯被动单位）、`aiIsPureControlSkill(skillName)`（effects 含 stun/debuff/setShaLinBind/lustFlatter 等控制且不含伤害/斩杀）、`aiControlTargetScore`；`ai.js` 的 `aiSelectSkillTarget` 对纯控制技能先剔除「控制无用」目标，若敌方全是这类单位则**返回 null 跳过这记控制**（AI 改走普攻/移动），不再白晕费机。
- 边界：按**能力**判定而不是卡名——费机/军营/武器商/爱妃/牧师（0 攻 + 无主动技能）都算「控制无用」；中医/鼓手/催眠师等 0 攻但有主动技能的单位仍可被控制（封技能有收益）；有攻击能力的单位照常按威胁分选；**带伤害/斩杀的控制技能不过滤**（打费机这类脆皮仍有收益）；击杀优先的威胁分（费机 +25）与普攻/技能伤害目标逻辑完全不变。
- 验证：`verify_v1876.js` **31 项全 PASS**（静态/版本/文档 12 + 运行时 19，vm 加载真实 `cards.js`/`skill-config.js`/`ai-eval.js`/`ai.js` 跑 `aiSelectSkillTarget`）；`rogue_assert` 87/87；`check.ps1` 32/0；AI 对战基准 hard 镜像 4 局 0 报错；33 处 `?v=18.76`。部署需 `play/js/ai.js`、`play/js/ai-eval.js`、`play/index.html`。

**绝对免疫同样免疫大力士抱摔（v18.75）**

- 问题：绝对免疫单位被大力士攻击时伤害确实被完全免疫，但**抱摔（摔投位移）仍然生效**——大力士的 `performHerculesAttack` 只自列了「白羊座 / 纱琳定身 / 横扫蓄力」三种不能摔投，漏掉绝对免疫与霸体，与规则 17（绝对免疫/霸体/无敌免疫控制；霸体对位移只免疫敌方来源）不一致。
- 修复：`skill-charge.js` 的摔投判定改为**统一走规范函数** `isDisplacementImmune(actualTarget, attacker, false)`（`skill-config.js` 唯一实现：绝对免疫 / 白羊座 / 霸体蓄力 / 处女座圣盾 / 鞑靼野蛮意志 / 飞马座驮起中 / 被驮友方 / 纱琳定身 / 横扫蓄力），命中时提示「💪 X 免疫位移，无法摔投（仍造成伤害）」，战报写明具体免疫原因；伤害仍照常走伤害链（绝对免疫由伤害链自己判）。
- 边界：霸体只免疫**敌方**来源位移（规则 17 原口径不变，友方牛仔/歌女等仍可位移）；普通目标摔投手感、落点/越界/己方城池/落点有友方/落点已满、目标被击杀、玩家取消摔投等分支全部不变；其它位移技能（塞壬/牛仔/风兵/赫尔墨斯/稻草人）本来就调用同一函数，不受影响。
- 验证：`verify_v1875.js` **49 项全 PASS**（静态/版本/文档 11 + 运行时 38，vm 里真跑 `performHerculesAttack`）；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.75`。浏览器实测见机制说明 §三十四。部署需 `play/js/skill-charge.js`、`play/index.html`。

**暗影纱「穿戴当回合」也获得法术护盾（v18.74）**

- 问题：暗影纱（1 费）原本只在**每回合开始**给 1 点仅挡法伤的法术护盾，买来当回合穿上的单位要到下个我方回合开始才有盾，与「装备当回合生效」的手感不符（对比苍鹰之羽 v16.61 已改为穿戴当回合立即生效）。
- 修复：`equipment.js` 抽出**唯一实现** `applyShadowVeilShield(unit)`（`magicShieldValue > 0` 不叠加 → 补到 1 并写「🧥 X 的暗影纱获得1点法术护盾」）；暗影纱同时挂 `onEquip`（真实穿戴）与 `onTurnStart`（每回合开始），两处共用同一函数。
- 三条穿戴路径统一接入 `onEquip`：玩家/主机 `equipUnit`、旧客机兼容弹窗、AI 自动购买；并把「穿戴了/购买了」日志移到 `apply`/`onEquip` 之前，保证「获得1点法术护盾」排在穿戴之后（v16.61 同款口径）。
- 为什么用 `onEquip` 而非 `apply`：`apply` 会在猫/凤凰座复活时按「永久装备」重放，而复活紧接着 `initUnitEquipmentFields` 会把 `magicShieldValue` 清零 —— 用 `apply` 会留下「获得护盾」的假日志（规则 23）；复活后仍由同一次回合开始的 `onTurnStart` 正常补 1 点。
- 边界：护盾仍不可叠加（上限 1）、只挡法伤/真伤无视、与生命护盾/蓄势护盾/外来护盾互不影响；打掉后仍是下个我方回合开始重置；费用/购买/商店排序、护盾消耗顺序、伤害链均不变；装备描述同步为「穿戴当回合即获得1点；之后每回合开始无护盾时补1点，仅挡法伤，打掉后下回合重置」。
- 验证：`verify_v1874.js` **40 项全 PASS**（静态/版本/文档 15 + 运行时 25）；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.74`。浏览器实测见机制说明 §三十三。部署需 `play/js/equipment.js`、`play/index.html`。

**中键静默拷贝扩展到图鉴（v18.73）**

- 需求：图鉴（📖）内也要能中键拷卡——卡牌格与图鉴详情都支持，口径与 v18.72 完全一致（静默判定「开发者验证 + 本局测试模式」，开启则复制一张进本机手牌，否则无任何返回）。
- 实现：`ui-overlay.js` 图鉴网格 `renderGrid()` 为 `.pokedex-card` 挂 `__testCopyCard = card`；`showPokedexDetail()` **仅当详情由图鉴打开**（`parentOverlay` 内含 `#pokedexGrid`）时给详情面板挂同一钩子；`test-panel.js` 中键解析新增 `.pokedex-overlay #pokedexGrid .pokedex-card` 与 `.pokedex-detail-overlay .pokedex-detail-panel` 两条，仍调用同一个 `testAddCardToHand(card, localSide, { silent:true })`。
- 边界：**卡池（📚）不参与**（`#poolGrid` 卡片没有钩子，且选择器只认 `#pokedexGrid`）；卡池详情、单位右键详情（`parentOverlay=null`）同样不参与；图鉴内的筛选/排序/搜索重绘后钩子随元素重建；图鉴不含 token（龙兵等）故不会被拷到；满手牌走 v18.72 同款自动弃牌；未验证/未开启测试模式时图鉴内同样完全静默（不提示、不改默认行为）。
- 验证：`verify_v1873.js` **44 项全 PASS**（含 v18.72 全量回归）；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.73`。浏览器实测：图鉴卡格 + 图鉴详情中键均复制成功且无 toast/战报，卡池卡无反应。部署需 `play/js/ui-overlay.js`、`play/js/test-panel.js`、`play/index.html`。

**中键静默拷贝测试卡（v18.72）**

- 需求：玩家手牌 / 预牌堆（双方）/ 敌方手牌 / 场上单位按鼠标中键时，**静默**判定「开发者验证 + 本局测试模式是否开启」——开启则复制一张被中键的卡进本机手牌，否则**无任何返回**。
- 实现（复用测试模式添加手牌逻辑）：`test-panel.js` 把原测试面板点击卡牌的加牌逻辑抽成 `testAddCardToHand(card, side, opts)`，面板点击与中键拷贝共用同一实现（`_fromTestPanel` 生成牌、手牌满自动弃最旧一张/卡池牌洗回卡池、`selectedCardIdx` 同步、清空 `disabled/disabledBy/disabledTurns`）；新增 `testMiddleCopyHandle` 中键入口 + 捕获阶段 `mousedown` 监听；`ui.js` 为手牌/敌方手牌/预牌堆卡元素挂 `__testCopyCard` 直引、为场上单位写 `data-unit-id`。
- 门禁（静默）：`devIsVerified()` 且 `gameState.isTestMode === true`（与本局测试面板同一标志：本局打开过测试面板即视为开启、关掉面板后仍有效，新开局重置）；未验证/未开启 → 不拷贝、不弹 toast、不写战报、不打印、不改状态，也不拦截浏览器默认的中键滚动。
- 边界：手牌满（6/6）沿用测试面板规则自动弃掉最旧一张（测试卡销毁、卡池牌洗回卡池），加入后仍为 6 张；拷贝为「新卡」不继承禁用态；场上单位按 `cardName` 取 `CARD_LIBRARY` 定义（基础数值，不复制残血/buff，龙兵等 token 与测试面板列表同口径）；卡面上的「弃 / 用」按钮、非四区域、无卡牌定义一律静默跳过；`test-panel.js` 可移除（不加载则该功能与测试面板一起消失）。
- 验证：`verify_v1872.js` **57 项全 PASS**（17 静态/版本/文档 + 40 运行时）；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.72`。部署需 `play/js/test-panel.js`、`play/js/ui.js`、`play/index.html`。

**真伤单位手牌显示 🔪（v18.71）**

- 问题：手牌卡面直接输出 `card.dmgType`，猫/戟兵卡表为 ⚔️，手牌仍显示物伤图标（场上/图鉴已有 🔪 特判，手牌漏了）。
- 修复：`cards.js` 新增 `displayDmgType(unitOrCard)`；手牌、场上单位、图鉴、卡池/预牌堆、测试面板统一调用。只改展示，不改 `dmgType`/伤害计算/真伤判定。
- 验证：`verify_v1871.js` **5 项全 PASS**；浏览器实测手牌猫 `❤1 🔪1 📏1`、戟兵 🔪、士兵 ⚔️、法师 🔮；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.71`。部署需 `play/js/cards.js`、`ui.js`、`ui-overlay.js`、`decks.js`、`game-flow-turn.js`、`test-panel.js` 与 `play/index.html`。

**首页入口 /play/ + 旧地址自动规范化（v18.70）**

- 问题：首页按钮仍跳 `/play/index.html?v=18.51`；线上根路径 `/` 可能被 CDN 缓存成旧 HTML（实测响应头 `x-cache: HIT`，`/` 与 `/index.html` 的 ETag 不同），源站已更新但用户仍看到旧链接。
- 修复：①根目录 `index.html` 的「进入游戏」改为 `/play/`；②`play/index.html` 在 http(s) 下检测到 `/play/index.html` 时用 `history.replaceState` 规范为 `/play/`（保留 hash、不重载），旧首页/旧书签进入后地址栏也显示 `/play/`。
- 部署：线上 `/` 是独立 CDN 缓存对象，需要在 CDN/主机面板刷新 `https://darkagesaga.com/`（只刷 `/index.html` 不够）；未刷新前按钮源 HTML 仍旧，但点击后地址栏会被游戏页脚本规范。
- 验证：`verify_v1870.js` **4 项全 PASS**；浏览器实测 `/play/index.html?v=18.51` 打开后地址栏变为 `/play/`；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.70`。部署需根目录 `index.html`、`play/index.html`。

**新手教程屏蔽装备购买/穿戴（v18.69）**

- 问题：教程中允许打开装备商店，但选中装备后会真实扣费并进入穿戴，玩家可给单位穿装备。
- 修复：`equipment.js` 新增 `tutorialEquipmentLocked()`；`buyEquipment` / `equipUnit` / `openEquipmentShop` 三处拦截；商店面板在教程中显示「🎓 仅可查看装备，不能购买/穿戴」，点击装备只提示、不关闭面板；教程第七步与装备详解文案同步说明。
- 边界：教程中仍可查看全部装备与描述；退出教程后购买/穿戴恢复正常；不改数值/排序/费用/购买逻辑。
- 验证：`verify_v1869.js` **8 项全 PASS**；浏览器实测 `buyEquipment` 不扣费、`equipUnit` 不穿戴且清理待选状态，商店点击只提示不关闭；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.69`。部署需 `play/js/equipment.js`、`play/js/ui-overlay.js` 与 `play/index.html`。

**装备描述防词内断行（v18.68）**

- 问题：仅靠 `text-wrap:balance` 仍会出现「减/伤」「普/攻」「一/半」「生/命」「首/次」「本/回合」等词内断行。
- 修复：`equipment.js` 新增常用词 nowrap 保护（护盾/普攻/一半/生命/首次/本回合/敌方回合/冰冻/命中/法伤/物伤/复活等 36 个词）；碎镜、凝血、血魔三条改短句，避免长句在词中被迫断开。
- 边界：只改商店描述渲染与这三条文案，机制/数值/排序/费用/购买/穿戴不变；括号保护、居中、`text-wrap:balance` 保留。
- 验证：`verify_v1868.js` **5 项全 PASS**；浏览器实测断点均为词/标点边界；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.68`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**装备描述行宽均匀 + 括号不拆行（v18.67）**

- 需求：每行文字均匀，成对括号保持同一行。
- 实现：`equipment.js` 新增 `equipmentShopDescHtml`，先把描述转义、再把所有成对 `（...）` 包进 `white-space:nowrap` 的 span；`descLine` 加 `text-wrap: balance` 均衡分行。星痕去掉冗长「（普攻/技能）」后为「造成的法术伤害×1.5（向上取整）」，由 142/85 两行变为单行 160px。
- 边界：只改商店描述渲染与星痕文案，不改机制/数值/排序/费用/购买/穿戴；括号 span 不会拆行。
- 验证：`verify_v1867.js` **5 项全 PASS**；浏览器实测 14 件括号 span 全部单行，其他描述行宽差 ≤11px（如 155/151、167/171），星痕/虚无各单行；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.67`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**精简装备描述 + 详细描述居中（v18.66）**

- 需求：精简装备描述；商店右栏详细描述从顶左上改为居中。
- 实现：`equipment.js` 14 件装备 `desc` 全部改为短句（最长 40 字），保留关键数值/限制；右栏改用 `display:flex; align-items:center; justify-content:center; align-self:stretch; text-align:center`，详细描述水平+垂直居中。只改文案与排版，数值/触发/排序/费用/购买/穿戴不变。
- 精简示例：断脊「普攻/强化普攻额外造成目标生命上限25%的物伤（向上取整）」；妖刀「对生命≤50%的敌方单位物伤×2（不含敌方本体）」；暗影纱「每回合开始若自身无暗影纱护盾，获得1点仅挡法伤的护盾；不可叠加，打掉后下回合重置」。
- 验证：`verify_v1866.js` **5 项全 PASS**；浏览器实测 14 件最长 40 字、全部水平/垂直居中（描述中心与右栏中心偏差 ≤2px）；`rogue_assert` 87/87；`check.ps1` 32/0；33 处 `?v=18.66`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**断脊短标签改为「附加百分比伤害」（v18.65）**

- 问题：96px 固定左栏下，断脊原短标签「普攻附加目标25%上限物伤」被省略号截断。
- 修复：`equipment.js` 仅将 `brokenSpine.short` 改为 **「附加百分比伤害」**；完整描述仍为「每次普通攻击/强化普通攻击对敌方额外造成一次其生命上限25%的物伤（向上取整）」，战斗数值/触发逻辑完全不变。
- 验证：`verify_v1865.js` **5 项全 PASS**；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.65`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**装备商店推荐顺序：碎镜↔雷刃、甘泉↔苍鹰之羽（v18.64）**

- 需求：碎镜与雷刃互换位置；甘泉与苍鹰之羽互换位置。
- 实现：`equipment.js` 新增 `EQUIPMENT_SHOP_ORDER`：1 费暗影纱；2 费 **碎镜→凝血→霜痕→雷刃→血魔→妖刀**；3 费 **甘泉→断脊→复活甲→苍鹰→护身符→星痕→虚无**。`sortEquipmentShopIds` 仍先按费用升序，同费用按推荐 rank；未列入的新装备回退中文名排序。提示改为「按费用从低到高 · 同费用按推荐顺序」。
- 边界：只在原费用组内互换这两对位置，其他装备顺序不变；不改费用/购买/穿戴/左栏对齐；旧客机兼容选择弹窗同顺序。
- 验证：`verify_v1864.js` **8 项全 PASS**（静态 3 + 运行时 2 + 版本/文档 3）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.64`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**装备商店左栏 emoji / 名称对齐（v18.63）**

- 问题：商店卡片左栏使用 `min-width:80px` 自适应宽度，emoji/名称/费用/简介行高随字体或简介换行变化；按钮 `align-items:center`，导致不同装备的 emoji、名称在横向和纵向都不齐。
- 修复：`equipment.js` 商店卡片改为：①按钮 `align-items:flex-start`；②左栏固定 `flex:0 0 96px; width:96px`，纵向排列居中；③emoji 行固定 28px、名称 18px、费用 16px、简介 14px 单行省略；④右侧描述统一从 96px 左栏后开始。只改展示，不改排序/费用/购买/穿戴。
- 浏览器实测 14 件：左栏宽 93、左右两列 icon/名称中心 x 分别一致（581/909）、iconTop 全 8、nameTop 全 37，横纵均对齐；长简介省略但右侧完整描述仍可见。
- 验证：`verify_v1863.js` **7 项全 PASS**；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.63`。部署需 `play/js/equipment.js` 与 `play/index.html`。

**妖刀本体不生效 / 2 费 + 装备商店排序（v18.62）**

- 需求：①妖刀增伤对敌方本体改为不生效（对场上单位仍生效）；②妖刀费用 3→2；③装备商店排序做得更好。
- 实现：
  - `battle-engine.js` 删除 `applyBaseAttackDamage` 内妖刀的 `dmg *= 2` 与「敌方本体≤50%」日志；攻击本体不再翻倍。场上单位仍由 `applySourceDamageMods` 在目标≤50%血时物伤×2；蓄力单位攻击本体同样不翻倍。
  - `equipment.js` 妖刀 `cost: 3→2`，`desc` 改为「单位对生命≤50%的敌方单位（不含敌方本体）造成的物理伤害×2」，与行为一致。
  - 新增 `sortEquipmentShopIds(ids)`：**费用从低到高** → 同费用按中文名（`zh-Hans-CN` 拼音）→ `id` 兜底；`showEquipmentShopPanel` 用排序副本渲染并显示「按费用从低到高 · 同费用按名称排序」；旧客机兼容的远端选择弹窗也使用同一排序。
- 边界：本体≤50%血不翻倍；场上单位≤50%仍×2；真伤/法伤/双鱼座/碎镜/护盾等既有规则不变；妖刀 2 费后 AI 购买与装备价值按 `eqDef.cost` 自动生效；排序只改展示，不改 `gameState.equipmentShop` 和购买/替换逻辑。
- 验证：`node 校对文件/verify_v1862.js` **13 项全 PASS**（静态 3 + 运行时 7 + 版本/文档 3）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.62`。部署需 `play/js/battle-engine.js`、`equipment.js` 与 `play/index.html`。

**新卡·炮手（v18.61）**

- 需求：3级2费2血1物伤；攻击范围为正前方3格（按弓箭手处理）；若上回合攻击了，本回合攻击伤害+1（上限+4），类似射手座处理。
- 实现：
  - `cards.js` 新增 `gunner`（grade3/cost2/life2/⚔️1/range3/speed1，纯被动「炮击蓄势」）。图鉴 `intro` 一句话定位、`desc` 按 ①②③ 分行、被动标题带「炮击蓄势」，无主动技能段。
  - `game-flow-place.js` 新单位初始化 `gunnerBonus:0` / `gunnerAttackedLastTurn:false`；`battle-death.js resetUnitTransientState` 同步清零（死亡/复活/变形/同化重置）。
  - `game-flow-turn.js` 每方回合开始：上回合攻击过→`gunnerBonus = min(4, +1)`，否则清零；清攻击标记；层数>0 且未眩晕时写「💥 炮手 炮击蓄势 +N」。
  - `battle-engine.js` 新增 `markGunnerAttacked`：单位普攻/攻击本体成功发起时标记；标准普攻与 `applyBaseAttackDamage` 在固定增伤段后加 `min(4, gunnerBonus)`。
  - `ai-eval.js`：`aiEstimateDamage` 计入层数；`aiCardPlacePriority` +14；`aiMasterRole` 归后排。
  - 计数：卡池 119 条（含 token）/可玩 118，技能定义仍 65；`CARD_LAST_CHANGED`、卡登记表、README、AI_HANDOVER、更新日志统计同步。
  - 试炼塔：`roguelikeRewardCandidates` 按「非 token + 非功能卡」通用过滤，炮手自动进入试炼塔获取候选与许愿搜索池（不属于 `ROGUELIKE_FUNCTION_CARDS`）；并加入 **进攻型亲和表**（本系权重 ×2.5），防守/控制不偏系、混沌全量；固定开局卡组不含它，但随机/许愿可获取（混沌型开局随机抽卡池时也可能出现）。
- 边界：攻击单位或城池都算「攻击过」；每回合只累计 1 层（与该回合攻击次数无关）；眩晕/未攻击回合断档清零；上限 +4；固定加伤在爱妃/鼓舞/祭献/酒之后、装备倍率（妖刀）之前，不进入真伤/双鱼座分支；不额外消耗攻击次数；AI 估算/选牌/角色同步。
- 验证：`node 校对文件/verify_v1861.js` **19 项全 PASS**（静态卡数据/图鉴/接线/AI/登记 5 + 运行时卡池/累积/清零/上限/普攻/本体/重置/AI/进攻型亲和 10 + 版本/文档 4）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.61`。部署需 `play/js/cards.js`、`game-state.js`、`game-flow-place.js`、`game-flow-turn.js`、`battle-death.js`、`battle-engine.js`、`ai-eval.js`、`roguelike.js` 与 `play/index.html`。

**打开网页不再弹登录窗：默认游客 / 已登录静默恢复（v18.60）**

- 现象：每次打开游戏页，没有登录 token 就自动弹出「玩家账号」登录/注册窗，必须先点「游客模式进入」或登录后才能看到模式选择。
- 修复：`ensurePlayerAuth` 不再调用 `openPlayerAuthModal`，也删除原来 300ms 轮询 `.auth-overlay` 的等待逻辑。无 token 时直接按游客进入（右上角仍保留「🔐 登录」）；有 token 时后台验证，最多等 1.2 秒，超时先游客继续、验证成功/失效后再刷新 HUD；只有「明确无效」才清 token，网络失败保留 token 下次重试，不误登出。
- 手动登录/注册保留：右上角「🔐 登录」徽标点击、排行榜提交战绩前的登录引导均不变；徽标仍属 HUD，模式选择浮层打开时被正常遮盖，选好模式进入对局后即可手动登录/注册（不再在打开网页时弹窗），也不会抬层压住模式面板。
- 边界：localStorage 不可用、无后端、`skipAuth` 均按游客进入；退出登录后的 reload 不再弹窗；登录态恢复晚到只刷新 HUD，不打断当前对局；不写存档、不影响排行提交；联机/试炼塔/开发者验证不依赖启动弹窗。
- 验证：`node 校对文件/verify_v1860.js` **13 项全 PASS**（静态无弹窗/手动入口/main 注释 + 运行时无 token/有效/无效/网络失败/超时/旧 token 慢响应竞态 + 版本/文档）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.60`。部署需 `play/js/backend-auth.js`、`play/js/main.js` 与 `play/index.html`。

**试炼塔·仓库存入费用 5 → 3（v18.59）**

- 需求：卡牌扔进仓库（休整区「存入」）的花费由 5 金币改为 3 金币。
- 实现：`roguelike.js` 新增常量 `ROGUELIKE_WAREHOUSE_STORE_COST = 3` 与 `ROGUELIKE_WAREHOUSE_RETRIEVE_COST = 2`；`roguelikeStoreKind` 的余额校验/扣费/返回 `cost` 全部改读常量；休整面板「存入 · N 金币」按钮文案、金币不足禁用条件、存取 toast、`ROGUELIKE_HELP` 的「存入/取出」说明同步读常量。取出仍为 2 金币。
- 边界：存入后背包 ≥25 张、仓库上限 5 种、至少保留一个卡种、金币不足拒绝等既有校验不变；费用只在运行时计算、不写入存档/云档，旧档无需迁移；本次非卡牌改动，不提升 `CARD_LAST_CHANGED`。
- 验证：`node 校对文件/verify_v1859.js` **13 项全 PASS**（静态常量/函数/UI/帮助 + 运行时存入扣 3、取出扣 2、余额不足/仓库满/25 张下限/最后一种拒绝/帮助渲染 + 版本/文档）；`rogue_assert` 断言 12 改为存入 3/取出 2 后 **87/87**；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.59`。部署只需 `play/js/roguelike.js` 与 `play/index.html`。

**处女座·圣盾祝福多来源叠加修复（v18.58）**

- 现象：两个处女座给同一个友方圣盾祝福，只有祝福当回合能看到/拥有 2 点护盾，之后每个回合都只剩 1 点。
- 根因：`virgoBlessBy` 只能存一个来源（后祝福的处女座会覆盖前一个）；当回合两个 `externalShieldSources['virgo_*']` 都在所以是 2 点，但下回合 `startTurn` 只按 `virgoBlessBy` 刷新最后那个来源 → 只剩 1 点。
- 修复：`battle-shield.js` 新增多来源模型与唯一入口——`virgoBlessIds` 保存全部处女座来源；`getVirgoBlessIds`（旧快照懒迁移）/`addVirgoBless`（加层并立刻 +1）/`refreshVirgoBlessing`（每回合逐层补 1 点、清掉已死亡来源）/`removeVirgoBlessSource`（只移除指定处女座那一层）。`startTurn` 改为按 id 逐层刷新；`skill-effects.js` 祝福改用 `addVirgoBless`；`battle-death.js`（死亡/移除/被同化）与 `game-state.js`（爆牌/主动移除）都只移除该处女座自己的层；`virgoBlessed`/`virgoBlessBy` 保留为兼容字段（布尔/最后来源）。
- 边界：每层存储上限 1、每回合各恢复 1 点，N 个处女座 = 每回合 N 点；只移除死亡/离场/被同化那个处女座的层，其它层与 `virgoBlessed` 保留；霸体/禁疗/冰冻/技能封锁/鼠疫免疫仍按「有任意层即生效」；AI 仍只祝福未被祝福单位（不主动叠层）；旧快照只有 `virgoBlessBy` 时自动转成单层；联机快照携带 `virgoBlessIds`，同版本双端一致；护盾消耗仍按来源逐个扣，任一来源被打空不影响其它层下回合恢复。
- 验证：`node 校对文件/verify_v1858.js` **19 项全 PASS**（静态 3 + 运行时 11 + 版本/登记/文档 5）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.58`；`CARD_LAST_CHANGED` 处女座 v18.58。部署需同时上传 `play/js/battle-shield.js`、`game-flow-turn.js`、`skill-effects.js`、`battle-death.js`、`game-state.js` 与 `play/index.html`。战报口径仍为 v18.57，本版未改日志文案。

**局内战报去冗余 + 补实战信息（v18.57）**

- 需求：局内战报里既有同一回合「分界条 + 小回合开始，费用…」两行重复，也有每回合逐单位的冷却/致盲/无敌/庇护倒计时、AI 预牌与「获得」双写、死亡「回池 + 被消灭 + 击杀 + [助攻]」多行，长局刷屏；同时普通攻击只写「X 受到 N 伤害」，看不出是谁打的、什么伤害。要求删掉多余信息，同时让战报更能还原实战操作。
- 审计：`play/js` 审计前 **573 处 `addLog` / 506 种文案模板**（改动后 547 处 / 480 种）；AI 对战 9 局共 1454 行采样分类（`divider/turn/skill/kill/death/heal/dmg/place/move/ai/sys`）。审计结论与维护规则落到新增 `.Attention/战报规范.md`；`校对文件/log_inventory*.js` 为只读提取脚本，`.Attention/log_capture.js` 为页面内动态采样工具（仅开发用）。
- 删除/合并：
  - 回合分界条与「玩家X 小回合开始，费用 +N…」合并为一行标题（大回合号 + 阵营 + 费用 +阶段）；`turn` 分类不再产生。
  - 删除冷却/飞扇/旋风踢/致盲/无敌/绝对免疫/号角庇护/盟誓的逐回合「剩余 N」行；长冷却（≥2 小回合）完成时改播报一次「冷却就绪」，1 小回合短冷却不逐回合播报（避免双剑等每回合 1→0 刷屏）。
  - 删除「🤖 AI 从预牌堆选了 X」（随后「获得 X」已记录结果）。
  - 死亡链路：删除「死亡，回到卡池」独立行与「🗡️ 击杀…」+「💡 [助攻]…」两行；统一为「X（蓝方）被消灭！（被红方 Y 击杀；助攻：A、B；已回卡池）」单行（removeUnit 路径静默结算助攻，`resolveKillRewards` 兜底仍可单独播报）。
  - 移动后「剩余移动次数 N」改为仅 toast；眩晕跳过行动由逐单位一行合并为「💫 眩晕无法行动：A、B」一行。
  - 斩月「标记 0 个 / 共斩杀 0 个」空操作不再写；双剑延迟 AOE 删除逐目标重复伤害行，改为一次「横扫落下：命中 N 个，合计 M 点法伤」汇总；天罚/蝎毒/龙焰/地雷/戟兵横扫/白羊踩踏/飞扇/游击兵突袭/自爆炸伤/龙兵范围攻击的重复数字行删除，只保留机制事件行（汇总只保留汇总，不再逐目标重复）。
  - 0 伤害不再写「受到 0 伤害」扣血行（减伤/免疫原因行保留）；护盾吸收的「外来抵消/自带抵消/共抵消」最多三行合并为一行（含攻击来源与剩余护盾）。
- 新增/改造：
  - **伤害行**统一为「⚔️/🔮/🔪 蓝方 攻击者 对 红方 目标 造成 N 点物伤/法伤/真伤（剩余❤️X）」，同化者记共享生命；致死夹到 0，不显示负数；双方同名单位靠阵营区分。绝对免疫也补上「谁的伤害被免」。
  - **回合标题**：`===== 第15大回合 · 红方 回合 · 费用 +2（4/15） · 极速 =====`，标题仍以 `=====` 开头，分隔条/战斗过滤不变。
  - **移动**带起点：`X 从 (蓝方城池,左路) 移动至 (蓝方城下,左路)`；**放置**带费用：`放置 X 于 …（消耗 2 费，余 1 费）`。
  - **状态就绪**：`✨ X 技能冷却就绪`（仅长冷却完成）。
- 统计口径：`unitsLost` 仍解析「（蓝方|红方）被消灭」；本体伤害仍解析「攻击对方本体造成 N 伤害」；`controlApplied` 新增排除「无法行动/失效/中断/结束/解除/到期/剩余 N 回合/倒计时」，不再把状态提醒和跳过行动算成新施加控制；`categorizeEvent` 的 `damage` 增加新伤害行格式、`assist` 认「助攻：」。`totalDamage/unitsKilled/cardsPlayed/skillsUsed/unitDamage` 均为代码落点统计，不受文案影响。
- 边界：只改战报与统计分类，不改任何卡牌数值/机制/行动经济；联机双端同版本（日志文本随主机下发）；旧存档/旧快照不依赖日志文本；回合标题仍可被 `^=====` 识别；移动/放置/死亡/伤害的真实结算与统计逐局对照一致。
- 验证：`node 校对文件/verify_v1857.js` **44 项全 PASS**（16 静态 + 21 运行时 + 版本/文档）；同种子同卡组对照：预选1 hard 镜像 seed1 **340→242 行（−28.8%）**、预选3 seed2 **315→216 行（−31.4%）**；`unitsKilled/unitsLost/baseDamage/totalDamage/cardsPlayed` 完全一致，`controlApplied` 在去掉状态提醒虚增后按真实施加数（seed2 由 2/1 → 1/1，属预期修正）；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.57`。部署需同时上传 `play/js/battle-engine.js`、`battle-death.js`、`game-flow.js`、`game-flow-place.js`、`game-flow-turn.js`、`game-state.js`、`skill-effects.js`、`skill-charge.js` 与 `play/index.html`。

**懒惰者蓄力层数显示在单位状态框（v18.56）**

- 需求：懒惰者的蓄力层数（0~3，决定下次普攻法伤 = 1 + 层数）只有战报里能看到，玩家容易忘记攒到几层，希望直接显示在单位状态框里。
- 实现：`ui.js` 单位状态图标栏新增：`懒惰者` 且 `lazyCharge > 0` 时显示 `🦥N`（`title` 写明「懒惰蓄力 N 层 · 下次普攻法伤 1+N（主动移动或攻击后清零）」）；0 层不显示，避免常驻占位。`style.css` 加 `.si.lazy` 紫色底，便于一眼识别。
- 边界：层数仍按原规则每回合开始 +1（上限 3）、主动移动/攻击后清零、死亡/复活重置；只加展示，不改任何机制与数值；移动端小屏状态栏仍按原规则只在选中单位时展开。
- 验证：浏览器实测 2 层显示 `🦥2`（title 含「下次普攻法伤 3」）、3 层 `🦥3`、0 层隐藏；`verify_v1856.js` 全 PASS；`rogue_assert` 87/87；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.56`。

**修复浮层关闭后弹窗锁残留导致按钮偶发点击无效（v18.55）**

- 现象：点「图鉴」→ 点开一张卡的详情 → 关闭详情 → 关闭图鉴后，结束回合 / 选预牌 / 技能 / 投降求和等按钮偶发点了没反应；控制台会出现 `[recover] 释放残留的弹窗锁 isModalOpen`。手机切后台回来、关闭教程/设置等浮层后也可能遇到。
- 根因：`gameState.isModalOpen` 是多处弹窗入口的互斥锁。图鉴详情打开时会置 true，关闭时按「还有没有浮层」恢复成 true（父图鉴还在）；但图鉴 ✕、卡池 ✕、教程 ✕、机制说明、排行榜、设置、管理、开发者验证、测试面板等关闭路径只移除 DOM、没有同步锁，而且旧判断用了过宽的 `[class*="overlay"]`。残留 true 后 `showSelect / showConfirm / showPrepickPanel / discard…` 会直接在开头 `return -1/false`，表现为按钮静默失效，只能等 10 秒轮询的自愈或刷新页面。
- 修复：
  - `game-state.js` 新增统一口径：`hasBlockingOverlayDom()`（完整浮层清单，补齐图鉴详情/说明/设置/登录/测试面板/预设选择等）、`isWaitingForRemotePrompt()`（联机等待远端弹窗时不清锁）、`isModalLockedByRealOverlay()`（弹窗入口用：DOM 里确实没有浮层就释放残留锁并继续）、`releaseModalLockIfNoOverlay()`（关闭浮层后用：只在没有其它浮层时回收锁，不误伤父级弹窗）。
  - 图鉴 / 卡池（背包）/ 教程 / 机制说明 / 排行榜 / 个人设置 / 管理面板 / 开发者验证 / 测试面板的关闭与 ESC 关闭路径，以及 `onGlobalKeydown` 里直接移除浮层的 ESC 分支，全部补上回收；`showPokedexDetail` 关闭改用统一判断。
  - `game-flow-turn.js` 的 12 处弹窗入口（预牌/弃牌/选牌/确认/消息/投降/求和）与 `discardForNewCard*`、`cancelPendingInteraction`、快捷键门禁全部改走 `isModalLockedByRealOverlay()`：残留锁会自愈，真实浮层/远程等待仍照常拦截。
  - `recoverStuckUi` 与 `hasOpenModalOverlay` 复用同一份浮层清单，不再维护两份容易漂移的 selector。
- 边界：父级浮层还在时关闭子浮层（如图鉴详情）仍保持锁定；联机等待远端弹窗时不释放；AI 回合的自动确认/预牌逻辑不变；没有改动任何游戏机制与数值。
- 验证：浏览器实测「图鉴 → 详情 → 关闭详情 → 关闭图鉴」后 `isModalOpen=false`；人为制造残留锁后点结束回合，预牌弹窗仍正常打开；ESC 关闭详情/图鉴同样回收。`verify_v1855.js` 全 PASS；`rogue_assert` 86/86；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.55`。

**修复具体卡种附魔「返回」后卡种列表变宽、与进入时不一致（v18.54）**

- 现象：结算 →「附魔」进入的「选择附魔的卡种」是收窄面板（`.roguelike-sheet`，640px）；点某个卡种进入具体附魔界面后按「返回」，列表还在，但面板变回默认宽（约 960px），和刚进入时不是同一套样式。
- 根因：`roguelikeEnchantPanel` 的 `close()` 会 `panel.classList.remove('roguelike-sheet')` 再 resolve；`roguelikeChooseEnchant` 的 `renderChoose()` 复用同一块宿主面板重绘，但没有把类补回来 → 返回后的列表丢了收窄宽度类。
- 修复：`roguelikeChooseEnchant.renderChoose()` 每次重绘先 `panel.classList.add('roguelike-sheet')`（v18.54 注释写明原因），返回列表与进入列表的 class/宽度/按钮完全一致。
- 验证：浏览器实跑「进入列表（640px）→ 点卡种 → 返回」返回值 class 相同、`maxWidth=640px`、11 个卡种按钮/1 个 ? /1 个返回按钮；`verify_v1854.js` 全 PASS；`rogue_assert` 85/85；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.54`。

**图鉴详情全量重排：一句话定位 + ①②③ 分行（v18.53）**

- 需求：117 条图鉴条目（114 个单位 + 护盾/无中生有/鼠疫 3 张手牌）的详情要「更方便理解和阅读」：一眼看懂定位，机制分点，边界清楚。
- 改动：
  - `cards.js` 每张新增 `intro`（一句话定位，如「重合分身 · 空放 AOE + 镜像补刀」）；`desc` 统一改成 ①②③ 分行（`\n`）+ 短句，被动/主动仍用「。主动·」分段；术语统一为「小回合 / 每回合 N 次 / 冷却 N 小回合 / N 点物伤·法伤·真伤 / 每格 2 个友方」。
  - `ui-overlay.js`：图鉴「简介」优先读 `intro`（旧数据回退被动名·主动名）；被动段标题补上被动名（如「被动技能 · 镜像」）；没有被动/主动的卡不再显示「无」段；分段时保留被动段句末标点。
  - `style.css`：图鉴详情正文 `white-space: pre-line`，让 `desc` 里的换行真正分行（其它界面不受影响）。
  - 5 张「被动名=技能名」的卡（雷兵 / 金牛座 / 处女座 / 双子座 / 琴魔）`passive` 置空，不再出现只有名字、没有说明的「被动技能」段。
- 补漏（原文未写、实装存在，逐条核对代码后补进文字，**未改任何数值/机制**）：镜中人镜像持续 3 小回合且本体击杀刷新、换位后本体不会进敌方城池行；爱神·共生死「一方死亡，另一方立即跟随死亡」；火人自爆后自身死亡（自爆不算击杀、不发赏金）、同列无敌人不能自爆；风兵击退出棋盘会落到该方城池；雷兵同一时间只能有 1 颗待埋；骑士秒杀后「永久」减速；枷锁猎手是「自带护盾被击破时」触发；号角兵回血向下取整；掠影被定身时不位移但仍结算伤害。
- 版本号说明：117 张全部重排，若逐卡提升 `CARD_LAST_CHANGED` 会让图鉴「最新」排序全部并列、退化成按名称排，故本版按例外不逐卡提升（`game-state.js` 注释已写明）；后续单卡机制改动仍按原规则提升。`play/index.html` 33 处 `?v=` 升到 18.53。
- 验证：`verify_v1853.js` 全 PASS（117 张 intro/分段/数字不丢/关键词不丢/版本与文档）；`rogue_assert` 84/84；`check.ps1` 32/0；浏览器实测图鉴详情（简介/被动标题/分行/空段隐藏）。

**试炼塔入口先给新游戏/继续游戏/退出，点继续游戏才选本机/云端存档（v18.52）**

- 现象：点「试炼塔」时，如果本机有未同步的试炼塔进度、云端 revision 又不同，会**直接弹出「选择试炼塔存档」（保留本机 / 使用云端）**；入口面板的「新游戏 / 继续游戏 / 退出试炼塔」反而排在它后面，玩家以为点错了入口。
- 根因：`roguelikeOpenSave()` 把「云端读档 + 冲突选择」整套写在入口面板之前——读云端时一发现「本机 dirty 且 revision 不一致」就先 `roguelikeChoicePanel('选择试炼塔存档'…)`，选完才轮到入口面板。
- 修复（`play/js/roguelike.js`）：
  - 拆成三段：`roguelikeLoadSaveSlot()` 只读合并本机/云端、**不弹任何面板**（冲突只记在 `slot.conflict`）；`roguelikeResolveSaveChoice(slot)` 才是真正的「保留本机 / 使用云端」选择；`roguelikeOpenSave()` 负责入口面板。
  - 入口顺序固定 **新游戏 → 继续游戏 → 退出试炼塔**；只有点「继续游戏」且确有冲突时才弹「选择试炼塔存档」，无冲突直接续档。
  - 「继续游戏」可用性改为「本机可续 **或** 待选档里云端可续」——只有云端有进度（本机空）时按钮不再被禁用。
  - 「新游戏」遇到待选档时以云端 revision 为基线覆盖保存（否则下次同步会 409），并在本机/云端任一有未完成进度时先确认覆盖；卡组面板中途取消不改内存里的 revision/冲突记录。
  - 「选择试炼塔存档」在云端为空档时不再提供「使用云端空档」——原来点一下就会把本机进度写空，属于误操作陷阱；此时只保留「保留本机 / 返回模式选择」。
  - 「退出试炼塔」和「选择试炼塔存档 → 返回模式选择」都不写本机/云端，下次进入重新比对。
  - 试炼塔「？」机制说明（`ROGUELIKE_HELP.entry`）新增「进入方式」一节。
- 边界：非冲突路径（本机空→用云端、revision 相同→本机直推、云端 v1 旧档、云端格式不可读→记录 revision 暂停同步）全部保持 v18.08 云档修复的既有行为；本机 run 已结束（won/lost）且云端没有可续进度时，入口「继续游戏」置灰，但在有冲突的情况下它仍可作为待选档的「保留本机」选项（文案为「上次已登顶 / 上次已结束」）。
- 验证：`校对文件/verify_v1852.js` 全 PASS（含 11 个入口/存档流程运行时场景）；`rogue_assert` 83/83；`check.ps1` 32/0；`play/index.html` 33 处 `?v=18.52`。

**修复难度竖标定位，与两侧留白装饰一致并清理调试文件（v18.51）**

- 现象：试炼塔战斗的右侧难度竖标 `LUNATIC/HARD` 在 ≤1680 宽时被单独设成 `right:14px`，没有像两侧 `DARK AGE SAGA` / `黑暗中世纪` 留白装饰一样使用同一套 fixed 定位；窗口 1456 宽时它压到右侧手牌/日志面板边缘。
- 根因：`.tower-difficulty` 在 `@media (max-width:1680px)` 里独立覆盖为 `right:14px` 并保持显示，而两侧留白 `.side-deco` 在 `max-width:1680px`（或高度不足）时**整体隐藏**，两者行为不一致。
- 修复：
  - 难度竖标恢复/保持 `position: fixed`，`right: max(10px, calc(50vw - 720px - 120px))`，与 `.side-deco-title` 完全同一右缘；`top:306px` 与左侧英文装饰同高；
  - 隐藏断点与 `.side-deco` 对齐：`max-width:1680px` 或 `max-height:560px` 时隐藏，不再单独压在右面板上；
  - 删除 v18.49 适配残留的调试文件 `play/_mobile_preview.html`。
- 结果：宽屏（>1680）难度标与两侧留白装饰在同一右侧留白、同一 fixed 基准；1456 等窄窗口与两侧装饰一样隐藏，不再压住右面板。
- 验证：`verify_v1851.js` 全 PASS（CSS 定位/隐藏断点、调试文件不存在、v18.50 云存档等回归）；`rogue_assert` 82/82；`check.ps1` 32/0；33 处 `?v=18.51`；AI bench 0 errors。

**修复混沌型随机起手云存档 400 save_format（v18.50）**

- 现象：选择「混沌型（狂乱难度）」开始试炼塔后，`POST /api/roguelike_save.php` 持续 400，云存档无法写入。
- 根因：随机起手的 `starter` 编号是 **3**（`ROGUELIKE_RANDOM_STARTER_INDEX = 3`，四套起手 0~3）；客户端 `roguelikeValidSave` 按 `ROGUELIKE_STARTER_DECKS.length - 1` 允许 0~3，PHP `roguelikeValidRun` 却只允许 **0~2**，所有随机起手档被服务器判 `save_format` 并返回 400。
- 修复：`api/roguelike_save.php` 的 starter 范围改为 **0~3**；`php_contract_test.cjs` 将「starter 越界」改为 4，并新增「starter=3 合法」用例。
- 影响：固定三套起手不受影响；混沌型随机起手可正常云同步/续档。注意必须同时部署更新后的 `api/roguelike_save.php`（只更新前端不会修复后端 400）。
- 验证：`verify_v1850.js` 静态校验 PHP starter 0~3、JS 随机索引 3、契约用例；运行 `roguelikeNewRun(...,3)` 合法；`rogue_assert` 81/81；`check.ps1` 32/0；33 处 `?v=18.50`；AI bench 0 errors。

**手机「桌面网站」单栏适配（v18.49）**

- 现象：手机请求桌面站（布局视口约 980~1280 宽、竖长）时，页面仍按电脑双栏渲染，右侧手牌/日志被屏幕右边缘裁切；`max-width:768px` 断点因布局视口过宽不命中。
- 修复：`play/css/style.css` 把主要移动端断点扩展为
  `@media (max-width: 768px), (min-width: 769px) and (max-aspect-ratio: 4 / 5)`，
  并在文件末尾补充竖屏桌面站单栏规则：
  - `.game-container` 单栏、`min-height:0`；
  - 棋盘 3 列等分、`max-width:760px` 居中、行高 `clamp(63px, 10vh, 110px)`；
  - 右侧手牌/日志面板宽度 100%，不再有 640px 最小宽度；
  - 顶部 HUD、手牌标题按钮换行；日志固定 140px。
- 影响：正常电脑（横向）不命中；正常手机（<768）继续走原移动端样式；手机桌面站/竖屏平板获得单栏布局，不再横向裁切。
- 验证：980×1800 iframe 模拟手机桌面站，`.game-container` 计算为单列、棋盘 3×249px、行高 110px，右侧面板落到棋盘下方；`verify_v1849.js`、`rogue_assert` 80/80、`check.ps1` 32/0、33 处 `?v=18.49`；AI bench 0 errors。

**测试模式默认隐藏，仅开发者验证后显示（v18.48）**

- 现象：HUD 的「🧪 测试模式」按钮对所有玩家可见；未验证玩家点击后才弹「请先完成开发者验证」，入口本身不应暴露。
- 修复：`play/index.html` 的 `#testModeBtn` 默认 `display:none`；`ui.js` 新增 `updateTestModeButtonVisibility()`，仅在 `devIsVerified()` 或 `window.currentDev` 存在时设为 `inline-block`，否则隐藏。
- 联动：`dev-auth.js` 在开发者会话恢复、登录成功、退出登录三处调用该函数——验证通过后入口立即出现，退出后立即消失；`test-panel.js` 原有的验证门禁保留作为第二道防线（即使手动改 DOM 也无法直接使用）。
- 验证：`校对文件/verify_v1848.js` 全 PASS（默认隐藏、模拟开发者身份显示、移除身份后再次隐藏；v18.47 斯巴达等回归）；`rogue_assert` 新增断言 79；`check.ps1` 32/0；33 处 `?v=18.48`；AI bench 0 errors。

**斯巴达 AI 通用顺序规划：盾击/移动/普攻收益最大化（v18.47）**

- 需求：不再针对某个固定站位改 AI，而是让 AI 自己判断「盾击、移动、普攻」的最优顺序，最大化眩晕与伤害收益。
- 实现：`ai.js` 新增 `bestSpartanTurnPlan`：
  - 枚举 S（起点）与 D（本回合最多移动 1 格后的终点）；
  - 枚举盾击位置 B、普攻位置 A 的四种组合：B=S,A=S（原地盾击+普攻，之后可再走位）、B=D,A=D（先移动再盾击+普攻）、B=S,A=D（先盾击→移动→普攻）、B=D,A=S（先普攻→移动→盾击）；
  - 评分函数 `spartanCombatScore` 对每个敌人计算盾击 1 法伤（扣目标方爱妃/护盾）+ 普攻单体伤害（`aiEstimateDamage`）的合计：能击杀算击杀；不能击杀时盾击眩晕按威胁/是否已眩晕/控制免疫计控制分；多目标盾击奖励；普攻命中减 CD；击杀赏金；
  - 选择最高分组合并按其顺序执行；若最终停在原地，盾击/普攻后再用默认移动 AI 做一次收尾走位。
  - `aiFindBestPlacement` 对斯巴达直接调用 `bestSpartanTurnPlan`（伪单位放在候选格），放置分包含完整的「盾击+移动+普攻」最优收益，不再只按同列敌人数量或单一格评分。
- 效果示例：
  - 左路同格两个单位 + 中路 1 血敌人：AI 选择「左路盾击双晕 → 移动中路 → 普攻补刀」，既保留双晕又拿到击杀；
  - 右路城下同格两个骑士：AI 放置右上城池，盾击双晕两个骑士，再移动到中路补刀 1 血目标；
  - 右侧/前方分散目标：会根据「先移动再盾击」「先盾击再移动普攻」「先普攻再移动盾击」「原地」中得分最高的顺序执行。
- 验证：`校对文件/verify_v1847.js` 全 PASS（四种顺序的规划与执行、v18.39 左路双晕+中路补刀、v18.46 右路双骑士放置/双晕；v18.45/18.44 等回归）；`rogue_assert` 更新断言 70/77 并新增 78；`check.ps1` 32/0；33 处 `?v=18.47`；AI bench 0 errors。

**斯巴达放置计入盾击收益：同格双骑士优先（v18.46）**

- 纠正：两个蓝方骑士是**同一格叠在红方-右路城下 (1,2)**，不是分两行；盾击范围「所在格 + 正前方一格」从右上城池 (0,2) 会覆盖 (1,2)，并眩晕该格**所有敌人**，所以两个骑士会一起被晕。
- 遗留问题：v18.39 修的是**行动阶段**的 `spartanCellScore`（留左路/不中路单杀），但 `aiFindBestPlacement` 的**放置阶段**仍只按通用「同列敌人 +5 / 先到先得」选格，左/中/右同分时可能选不到右路同格双骑士。
- 修复：`aiFindBestPlacement` 对「斯巴达」把 `spartanCellScore`（盾击 AOE + 本回合普攻 + 眩晕/多目标/减 CD 评估）计入该候选格的放置分；同格多个高威胁敌人（如两个骑士）会明显高于单目标列。行动阶段 `aiTrySpartanBashMove` 保持原逻辑。
- 结果：同一局面 AI 现在放置到**右上城池 (0,2)**，盾击同时眩晕两个骑士（生命 5→4、4→3，均 stun 2），随后普攻再打其中一个（→3），技能冷却 5→4；不再站中路或左路。
- 验证：`校对文件/verify_v1846.js` 全 PASS（同格双骑士局面 `aiFindBestPlacement` 选 (0,2)，`aiTrySpartanBashMove` 停留右路且两个骑士均 stun 2；v18.45 数值调整等回归）；`rogue_assert` 新增断言 77；`check.ps1` 32/0；33 处 `?v=18.46`；AI bench 0 errors。

**数值调整：天龙座 2 费、鼓手 3 血（v18.45）**

- 天龙座：费用 **3 → 2**（等级 1 / 4 血 / 0 物伤不变）。
- 鼓手：生命 **2 → 3**（等级 3 / 1 费 / 0 物伤不变）。
- 登记：`CARD_LAST_CHANGED` 天龙座、鼓手均更新为 v18.45；`卡登记表` 费用/生命/版本同步。
- 验证：`校对文件/verify_v1845.js` 全 PASS（卡池 天龙座 cost=2、鼓手 life=3，CARD_LAST_CHANGED/卡登记表同步；v18.44 AI 法伤估算等回归）；`rogue_assert` 新增断言 76；`check.ps1` 32/0；33 处 `?v=18.45`；AI bench 0 errors。

**AI 法伤估算计入敌方爱妃减免（v18.44）**

- 现象：AI 放置法伤攻击单位、选择法伤目标时，把被玩家「爱妃」光环罩住的敌人按满伤计算；爱妃实际让这些单位受到的法伤 -1，AI 的法伤单位可能被放到只能打出 0 伤的位置。
- 根因：`aiEstimateDamage` 只计算了**攻击方**爱妃的增伤，没有计算**目标方**爱妃的「受到法伤 -1」；`aiFindBestPlacement` 的「同列敌人 +5」也把被爱妃覆盖的敌人按有效目标计数，且没有按实际法伤期望给法伤卡加分。
- 修复：`ai-eval.js` 新增 `aiAifeiMagicReduce(target)`（复用实战 `applyAifeiAura(target,false,'🔮')`，多个爱妃按实际叠加）；`aiEstimateDamage` 在护盾/魔抗等吸收之后、对 🔮 伤害减去目标方爱妃减免；`aiFindBestPlacement` 对法伤卡：
  - 同列敌人加分只统计**实际仍会掉血**的目标（被爱妃完全减免的不算）；
  - 额外按真实法伤期望（含击杀奖励）给该位置加分，避免只按「同列有几个敌人」放置。
- 边界：爱妃自身不在自己光环的「前方两格」内，仍可被正常选为目标；非 🔮 伤害不变；护盾/暗影纱等先吸收再减爱妃，与实战顺序一致。
- 验证：`校对文件/verify_v1844.js` 全 PASS（目标在爱妃光环内法伤 1→0、无爱妃 1；`aiAifeiMagicReduce`=1；法伤放置/估算静态；v18.43 丢弃/附魔等回归）；`rogue_assert` 新增断言 75；`check.ps1` 32/0；33 处 `?v=18.44`；AI bench 0 errors。

**丢弃界面隐藏编号并显示附魔；附魔详情返回选择列表（v18.43）**

- 丢弃界面（`roguelikeChooseDiscard`）：卡种按钮去掉 `#${kind.serial}` 编号，改为显示附魔情况（`未附魔` / `低级/中级/高级 · 词条名`），与附魔列表共用 `roguelikeKindAffixLabel`。丢弃费用、张数、金币提示不变。
- 具体卡种附魔界面（`roguelikeEnchantPanel`）：点「返回」由原来的 `{type:'back'}`（直接退回结算）改为 `{type:'backToChoose'}`；`roguelikeChooseEnchant` 改为可重绘的「选择附魔的卡种」列表，收到 `backToChoose` 时重新渲染列表，而不是关闭整个附魔流程。附魔列表的「返回」仍回结算。
- 验证：`校对文件/verify_v1843.js` 全 PASS（`roguelikeKindAffixLabel` 未附魔/已附魔文案；丢弃按钮模板不再含 `#serial` 且含附魔文案；附魔详情返回 `backToChoose`、选择列表处理重绘；v18.42 镜中人攻城等回归）；`rogue_assert` 新增断言 74（真实 DOM：丢弃按钮无编号、有附魔；附魔列表→详情→返回→回到选择列表）；`check.ps1` 32/0；33 处 `?v=18.43`；AI bench 0 errors。

**镜中人本体可正常攻击敌方本体（v18.42）**

- 现象：镜中人本体站在敌方城池前一格，用攻击按钮选中敌方本体格后，战报只有「镜中人 本体命中了0人，镜像命中了0人」，敌方本体不掉血；玩家反馈「镜中人的本体不能正常攻击本体」。
- 根因：`performMirrorPersonAttack` 只结算「选中格 + 镜像对称格」内的**单位**；敌方本体（base）不是单位，永远 0 伤害。`handleCellClick` 的 `awaitingMirrorAttack` 分支又优先拦截了本体格，所以永远走镜像 AOE，走不到 `attackBase`。
- 修复：`performMirrorPersonAttack` 在攻击范围校验后，若目标格是**敌方本体格**（敌方城池行、与本体同列）且 `canAttackBase(unit)` 成立，直接 `await attackBase(unit)` 按普通攻击本体结算（伤害/统计/攻击次数/四眼仔干扰/攻城胜利都由 `attackBase` 统一处理）。有同格/路径阻挡时 `canAttackBase` 为 false，仍按原 AOE 打阻挡单位，本体不掉血；没有镜像时同样生效；镜像对称格是己方本体，不会误伤己方本体。
- 其他：`CARD_LAST_CHANGED` 镜中人更新为 v18.42。
- 验证：`校对文件/verify_v1842.js` 全 PASS（有镜像/无镜像点敌方本体格均 base 10→8、攻击次数-1；敌方单位站本体格时 base 不掉血、单位受 AOE 2 伤；非本体格仍走 AOE）；`rogue_assert` 新增断言 73；`check.ps1` 32/0；33 处 `?v=18.42`；AI bench 0 errors。

**AI 回合卡死 / 人类可操作 AI 回合修复（v18.41）**

- 现象：试炼塔第 10 层红方 AI 回合突然卡住；闪过「选中的手牌不存在」toast；蓝方玩家可以选中红方单位/红方预牌堆、可以手动结束红方回合并替 AI 选预牌。
- 根因 1（卡死）：`_startTurnBody` 的国王征税段直接写 `gameState.kingCostMod[side]`。旧档/试炼塔/异常状态缺少 `kingCostMod`（或 `kingDamagedCount`）时抛 `TypeError: Cannot set properties of undefined (setting '0')`；AI 的 `endTurn → startTurn(人类)` 失败，回合停在红方。
- 根因 2（可操作 AI 回合）：界面点击只拦 `aiActing`，没有「回合归属」判断。AI 异常后 `aiActing=false`，手牌/单位/格子/结束回合全部放行：
  - 蓝方可以选中自己的手牌，但 `gameState.turn` 仍是红方，点格子时查的是**红方手牌**同一索引（空）→「选中的手牌不存在」；
  - 蓝方可以点中红方单位（`unit.side === gameState.turn`）；
  - 结束回合按钮放行，红方的预牌选择因为 `aiActing=false` 弹给了人类。
- 修复：
  - `startTurn` 开头兜底初始化 `kingCostMod`/`kingDamagedCount`，异常状态不再崩。
  - 新增 `isLocalHumanTurn()`（`game-state.js`）：非本机人类回合（AI 回合/联机对方回合）一律 false；联机主机重放 `networkReplaying` 放行。`handleUnitClick`、`handleCellClick`、手牌点击、结束回合按钮统一走该判断。
  - AI 的 `showConfirm/showPrepickPanel` 在 `isModalOpen` 检查**之前**自动完成（残留弹窗不再拦住 AI 结束回合）。
  - 新增 `forceEndStuckAITurn()`：清掉残留 `isModalOpen`/技能/滑步/镜中人/双剑/转嫁等待态与选中，AI 锁内强制 `endTurn`；仍切不过去则直接切回合并补 `startTurn`。`aiTakeTurn` 的 endTurn 后、异常 catch 及外层调度 catch 都调用；并写「⚠️ AI 回合异常」战报/提示，便于定位真实异常。
- 验证：`校对文件/verify_v1841.js` 全 PASS（按截图局面 + 缺 `kingCostMod` 的 state 跑 `aiTakeTurn`：无异常、红方正常结束、蓝方回合开始；AI 回合 `aiActing=false` 时单位/格子点击无效；残留 modal 下 AI 自动确认/选预牌；`forceEndStuckAITurn` 清等待态并切回蓝方）；`rogue_assert` 新增断言 72；`check.ps1` 32/0；33 处 `?v=18.41`；AI bench 0 errors。

**费者攻击加费不再被伤害免疫吞掉（v18.40）**

- 现象：费者攻击水瓶座，水瓶座受爱妃庇护「法术伤害被完全减免」，费者没有加费；玩家指出「伤害被免疫不代表他没打」。
- 根因：费者被动「每攻击一次我方加 1 费」原先只在 `applyDamageWithSource` 正常命中链末尾调用（`applyFeizheClashMana`）。伤害被爱妃/护盾/碎镜/血舞/魔女完全减免时走 `negateHit()` 提前返回；绝对免疫、无敌、旗手庇护也在各自分支提前 return，均不会走到末尾，加费被漏掉。
- 修复：在 `applyNegatedHitEffects`（所有完全减免/抵消）以及绝对免疫、无敌、旗手庇护的提前 return 前调用 `applyFeizheClashMana(source)`；正常命中路径保留原调用。加费口径改为「攻击已发生」，不再要求伤害落地。
- 边界：目标已死亡/攻击本身无效（未出手）不加费；爱妃全免、护盾全挡、碎镜/虚无/血舞/魔女归零、绝对免疫、无敌、旗手物免都 +1；正常命中仍只 +1，不重复；无限法力模式不触发。
- 验证：`校对文件/verify_v1840.js` 全 PASS（爱妃全免/绝对免疫/无敌/护盾/正常命中 5 场景均 +1，目标血量符合预期）；`rogue_assert` 新增断言 71；`check.ps1` 32/0；33 处 `?v=18.40`；AI bench 0 errors。

**斯巴达 AI 评估修复：盾击+普攻合计收益（v18.39）**

- 现象：AI 斯巴达放在左路城池（(1,0) 有敌方水瓶座+天蝎座），却先移动到中路城池，用盾击秒掉一个 1 血水瓶座；左路两个目标只被留在原地，也没有普攻减 CD。玩家疑问：为什么不先在右路晕两个骑士、再转中路击杀水瓶座并减 CD？
- 规则澄清：盾击范围是「自身格 + 正前方 **一格**」，不是前两格。右路城池 (0,2) 的盾击只能命中 (1,2) 的**一个**骑士；(2,2) 的第二个骑士在两格外，只可能被 range2 的**单体**普攻选中，不会被眩晕。左路 (0,0) 的盾击可以同时命中 (1,0) 的**两个**敌人（水瓶座+天蝎座）；随后普攻再收掉一个、另一个被眩晕，且普攻触发「每攻击一次技能冷却-1」。按实际规则，左路双目标控制+普攻减 CD 比右路单晕更优。
- 根因：旧 `spartanBashScore` 只评估盾击命中，且给「1 血目标 +18 斩杀奖励」；`10 + threat*0.1` 几乎不评估眩晕/多目标/普攻 AOE/普攻减 CD，所以 1 血单杀（~29.9）压过左路双目标（~24），AI 移动到中路。
- 修复：`ai.js` 新增 `spartanAttackCells`/`spartanCellScore`——按「盾击 AOE + 本回合一次普攻（range2 单体）」合计评估：击杀奖励、眩晕高威胁目标、已眩晕目标去重、多目标奖励、普攻命中减 CD；`aiTrySpartanBashMove` 把「原地」也纳入候选，只有相邻格评分更高才移动（不再为单杀强行走位）。同时把「斯巴达普攻是 AOE」的错误假设从 `AI_PRE_ATTACK_MOVE_UNITS`/`aiAoeCells` 移除（它的 range2 是单体选择，不是 AOE）。
- 结果：同一局面 AI 现在**留在左路**，盾击同时眩晕水瓶座+天蝎座，普攻收掉水瓶座、天蝎座剩 1 血眩晕 2 小回合，技能冷却 5→4；不再中路单杀。若 AI 先被放在右路，它会留在右路盾击前排骑士、普攻收掉，冷却 5→4，而不是再移动到中路追 1 血目标。
- 验证：`校对文件/verify_v1839.js` 全 PASS（同局面 `spartanCellScore(左) > (中)`，AI 停留左路、左路 1 杀+1 晕、中路水瓶座存活、CD=4、右路骑士未被攻击；v18.38 缓存/骑士与 v18.37 多步移动回归）；`rogue_assert` 新增断言 70；`check.ps1` 32/0；33 处 `?v=18.39`；AI bench 0 errors。

**可移动格缓存失效 + 骑士秒杀降速修复（v18.38）**

- 现象 1：移速 2 的水瓶座前方原本有敌方，敌方被清掉、前方变成空格后，选中水瓶座时前方格子仍然没有淡蓝可移动高亮。
- 根因 1：`ui.js` 的 `_movableCache` 缓存键只包含「选中单位 id/位置/剩余移动次数/回合」，不包含**战场上其他单位的变化**；敌方在单位未重新选中期间被清掉时，缓存仍复用旧集合（前方被旧敌方挡住）。
- 修复 1：`renderUI` 每次重绘开始时清空 `_movableCache.key`，本帧第一次 `isMovableCell` 按当前棋盘重新 BFS；同一帧 15 个格子仍复用一次计算结果，性能不变。
- 现象 2：骑士（移速 2）走 1 格后使用秒杀，技能把移速降为 1，但仍能再走 1 格；且这多出来的一格没有蓝格高亮。
- 根因 2：秒杀效果的 `buff speed=1` 只改 `unit.speed`，没有重算 `movesLeftThisTurn`（仍保留移速 2 走 1 格后的 1 次）；蓝格缺失是根因 1 的缓存旧集合（使用秒杀时前方敌人已死，前方空格未被缓存收录）。
- 修复 2：`game-flow-turn.js` 回合开始/复活/死亡重置新增 `_movesUsedThisTurn`；`tryMoveUnit` 每次成功消耗移动时 +1；`skill-effects.js` 的 `buff` 在**移速下降**时按 `新移速 - 本回合已走步数` 重算 `movesLeftThisTurn`（归零则 `moved=true`）并写日志。骑士走 1 格后秒杀 → 剩余 0；先秒杀再走 → 剩余 1。
- 边界：骑士先秒杀再移动时，前方空格在技能后立即显示蓝格并可移动；走 1 再秒杀时不能再移动（无蓝格是正确结果）；其他非降速 buff 不改移动次数；缓存每帧重算，联机/热座/AI 均走同一渲染路径。
- 验证：`校对文件/verify_v1838.js` 全 PASS（缓存失效：前方敌人清掉后重新选中即显示蓝格；骑士走 1 后秒杀剩余 0 且无法再走；先秒杀后剩 1 且前方空格蓝格/可走；v18.37 多步移动回归）；`rogue_assert` 新增断言 68/69；`check.ps1` 32/0；33 处 `?v=18.38`。浏览器实测：水瓶座场景前方空格恢复蓝格；骑士走 1 + 秒杀后 `movesLeft=0`、无法再移动；先秒杀后 `movesLeft=1`、前方蓝格可走；AI bench 0 errors。

**可移动格恢复多步高亮（v18.37）**

- 现象：移速>1 的单位（飞马座、机车党、蓄力释放的机车党等）选中后，淡蓝可移动格只标出「一步可达」；v13.9 起故意只标一步，导致剩余移动次数内的格子显示不全。
- 修复：①`ui.js` `computeMovableCells` 的 BFS 步数改为 `Math.ceil(剩余移动次数)`（移速 2 标 2 步、1.5 标 2 步），**白羊座仍只 1 步**；②新增 `findMovePath(unit, row, col)`，用 BFS 父指针还原最短路径；③`targeting.js` 点选多步外的淡蓝格时，沿最短路径**逐格** `tryMoveUnit`（每格仍走完整的移动校验/触发：地雷、白羊踩踏、机车党碰撞、镜中人镜像、风女风之步、摩羯座不消耗等），移动次数逐格扣除；④`computeMovableCells` 补齐与 `tryMoveUnit` 同口径的不可移动过滤（被驮起、本回合被友方位移、蓄力中、军营/稻草人/天龙座、身处敌方方块、飞马座驮着不可位移友方）。
- 边界：普通移速 1 只标 1 步；白羊座 1 步；中间格满员/敌方单位/敌方城池行/敌方方块/定身/载具限制不进入高亮；多步路径中途一步失败/单位死亡/终局即停止；AI 仍逐格移动（不受影响）；联机由主机按同一路径重放。
- 验证：`校对文件/verify_v1837.js` 全 PASS（移速 2 两步高亮/最短路径、移速 1 一步、白羊 1 步、阻挡/不可移动边界、真实 `handleCellClick` 两格移动与移动次数、逐格日志）；`rogue_assert` 新增断言 67；`check.ps1` 32/0；33 处 `?v=18.37`。浏览器实测：飞马座选中后两步外 (蓝方城池,中路) 为淡蓝格，点击后沿 (蓝方城下,中路) → (蓝方城池,中路) 两格移动、移动次数归零；AI bench 0 errors。

**霜痕首次攻击冰冻所有命中目标（v18.36）**

- 需求：装备霜痕后的**第一次攻击**命中的所有单位都要冰冻——包括 AOE 的全部目标，以及**守卫替伤时的原目标与替伤者**；不是只冻第一个命中目标。
- 实现：①`battle-engine.js` 攻击链序号 `_attackChainSeq`——`beginAttackDamageAcc`（performAttack / 蓄力突刺等一次攻击结算）每次 +1；②`tryIceGripFreeze` 重写：首次命中即置 `iceGripUsed = true` 并记录 `_iceGripChainSeq`，同一次攻击链内的后续命中（AOE 其余目标、替伤递归）继续冰冻，`_iceGripFrozenIds` 保证同一目标只冻一次；③移除旧的「延迟到下一次攻击才消耗」`_iceGripPendingConsume`；④替伤段先冰冻**原目标**，再以 `{ frostChain: true }` 递归让**替伤者**也冰冻；⑤`initUnitEquipmentFields` / 穿戴 / 复活路径重置 `_iceGripChainSeq`、`_iceGripFrozenIds`。
- 边界：①首次攻击后霜痕立即消耗，后续攻击不再冰冻；②同一次攻击同一目标只冻一次（不会重复刷 2 小回合/重复日志）；③AOE 全部目标都冻；④没有 `beginAttackDamageAcc` 攻击链的技能伤害仍只冻本次首个目标（替伤递归可通过 `frostChain` 跟随）；⑤0 伤害攻击 / 绝对免疫 / 无敌 / 圣盾霸体不冻；⑥新装备或复活重置霜痕充能。
- 验证：`校对文件/verify_v1836.js` 全 PASS（用户场景：水瓶座霜痕扫碎镜守卫 + 士兵，守卫与士兵都冰冻且血量不变；3 目标 AOE 全冻；第二次攻击不再冰冻；替伤双方；同目标去重；单目标/抵消入口回归）；`rogue_assert` 断言 66 更新为「守卫与替伤目标都冰冻」；`check.ps1` 32/0；33 处 `?v=18.36`。浏览器实测：18.36 下同一场景首次攻击 `guard.stun=2 / soldier.stun=2`、血量不变，第二次攻击两者 `stun=0`；AI bench（hard 镜像 2 seeds / 4 局）0 errors。

**命中类副作用统一（v18.35）**

- 现象：水瓶座带**霜痕**用技能扫「开了碎镜的守卫 + 士兵」，战报显示「对前一横行 2 个敌人造成 2 伤害」，但两名敌人都没被冰冻；同样地，**凝血禁疗 / 断脊 / 甘泉**在碎镜、虚无之衣、护盾（含手牌护盾/暗影纱/蓄势护盾）、血舞把伤害完全减到 0 时也不会触发。
- 根因：`applyDamageWithSource` 的防御链在「碎镜/虚无/护盾/暗影纱/手牌护盾/血舞/爱妃/魔女」把伤害减到 0 时直接 `return`；而命中类副作用（凝血/断脊/甘泉/霜痕/贡献统计）在伤害链末尾才结算，0 伤害的提前返回把它们一起吞掉了。规则 15「命中与造成伤害分离」与 v11.49 的「血舞全抵消时霜痕仍冰冻」记录因此失效。
- 修复：`play/js/battle-engine.js` 抽出命中类副作用唯一实现——`applyCoagulationHit` / `markSweetSpringHit` / `recordHitContribution` / `applyBrokenSpineHit` / `tryIceGripFreeze` / `applyFeizheClashMana`；主伤害链正常路径改调同一组函数。新增 `applyNegatedHitEffects`：在碎镜、虚无之衣、蓄势护盾、护盾值、暗影纱、手牌护盾、爱妃、魔女等 **8 处完全抵消点**调用后返回；血舞与「0 伤害走到链尾」的情况由 `hitLanded = attackHasDamage`（减伤前是否有伤害）覆盖，0 伤害也照常结算命中副作用（含统计/追刃、断脊派生伤害、霜痕冰冻）。
- 边界：①只对「减伤前伤害 > 0」的攻击生效（`attackHasDamage`），本来就是 0 伤害的攻击不会凭空触发；②**绝对免疫 / 无敌 / 旗手物免**仍视为未命中，不触发命中副作用；③处女座圣盾霸体仍免疫冰冻/禁疗；④AOE 仍按 `_iceGripPendingConsume` 只冰冻第一个命中目标；⑤血魔指环仍要求「造成伤害」，0 伤害不回血；⑥费者加费不属于命中副作用，完全抵消时仍不加费（与旧行为一致）；⑦「伤害被完全抵消」时不打印「受到 0 伤害」，只保留真实减伤日志与命中副作用日志。
- 验证：`校对文件/verify_v1835.js` 全 PASS（用户场景：水瓶座霜痕扫碎镜守卫仍冰冻首个目标；碎镜/虚无/护盾/暗影纱/蓄势盾/手牌护盾/血舞/爱妃/魔女各抵消入口；凝血/甘泉/断脊；正常伤害链回归；0 伤/绝对免疫/无敌/旗手/圣盾边界；AOE 防重入）；`rogue_assert` 新增断言 66；`check.ps1` 32/0；33 处 `?v=18.35`。浏览器实测：32 个脚本 + CSS 全部 `?v=18.35`、无 console 报错；页面内真实 `applyDamageWithSource` 对「碎镜守卫」造成 0 伤害但守卫获得 2 小回合冰冻（霜痕未消耗前 `_iceGripPendingConsume` 置位）；AI bench（hard 镜像 2 seeds / 4 局）0 errors。

**复活甲待复活尸体不再阻挡攻击本体（v18.34）**

- 现象：单位穿**复活甲**死在己方城池格后进入待复活（`pendingRevive`，`life=0`、不在棋盘渲染、不算占格），该城池格看起来**没有己方单位**；但敌方（近战/远程/公主/天秤座等）点该城池格仍然被判定「有守军阻挡」，无法攻击本体，只能等它下个我方回合复活后再打。
- 根因：`canAttackBase` 的阻挡判定分裂成三段旧写法——**近战同列循环**、**公主同列循环**、**远程城池行守军**——只排除了双鱼座，没有排除 `life=0` 的复活甲待复活尸体与镜像幽灵；而 v18.12 新增的同格检查、v18.13 新增的同列路径检查都用 `life>0` 排除了尸体。三条旧分支成了漏网，近战/远程/公主各中一条。
- 修复：`play/js/battle-engine.js` 的 `canAttackBase` 新增统一判定 **`isBaseBlocker(u)` = `life>0 && !pendingRevive && !isMirror && !isPisces`**；同格 / 同列路径 / 公主 / 近战 / 远程五处阻挡检查全部复用同一口径。待复活尸体、镜像幽灵、双鱼座都不再阻挡敌方攻击本体。
- 边界：①复活甲仍在下个我方回合**原地满血复活**（保留装备、行动刷新不变），复活后重新成为真实守军；②城池格「待复活尸体 + 存活守军」同格时，存活守军仍阻挡；③同格/城前**存活**守军的 v18.12/v18.13 规则完全不变；④斧兵/弩手/重斧兵蓄力、标枪手突刺原本就用 `life>0` 判定，行为不变；⑤不影响龙兵、AI 目标选择、就近/嘲讽、联机快照（待复活状态随 `gameState` 同步）。
- 验证：`校对文件/verify_v1834.js` 全 PASS（运行时加载真实 `canAttackBase`/`attackBase`/`removeUnit`/`revivePendingUnits`：近战/远程/公主/路径/同格尸体放行、活守军仍阻挡、复活后重新阻挡、真实复活甲拦截链路、蓄力回归、拒绝时本体不掉血）；`rogue_assert` 新增断言 65；`check.ps1` 32/0；33 处 `?v=18.34`。浏览器实测：32 个脚本 + CSS 全部 `?v=18.34`、无 console 报错，页面内真实 `attackBase` 对「城池格只有待复活尸体」造成 1 点本体伤害（本体 10→9，尸体保留待复活）。

**狂乱模式更名狂乱难度（v18.33）**

- 混沌型难度中文由「狂乱模式」统一改为「狂乱难度」，英文仍为 `Lunatic`。
- 同步更新开局卡组面板、帮助文案、敌费说明、`rogue_assert` 断言与规格文档。
- 右侧战斗难度竖标只显示英文 `LUNATIC`，不受中文改名影响。
- 验证：`rogue_assert` 64/64；`check.ps1` 32/0；33 处 `?v=18.33`。

**删除侧边装饰线（v18.32）**

- 删除右侧中文标题下的竖线+✦装饰（`.side-deco-title-orn`）。
- 删除左侧 `MEDIEVAL TACTICS` 旁的竖线（`.side-deco-art-rule`）。
- 两侧只保留文字本身，不再有额外竖向线条。
- 验证：`check.ps1` 32/0；33 处 `?v=18.32`；侧边装饰线元素和样式引用已清零。

**难度文字放大并去掉细线（v18.31）**

- 右侧难度英文由约 28px 放大到 32px（小屏 27px），字距略收紧。
- 删除文字下方的小细线，保持纯文字。
- 仍只显示 EASY/NORMAL/HARD/LUNATIC，无边框/底板/中文；位置不变。
- 验证：`rogue_assert` 64/64；`check.ps1` 32/0；33 处 `?v=18.31`。

**难度竖标去掉边框/卡片（v18.30）**

- 去掉难度文字周围的底板、边框、圆角和投影，只保留字面渐变与一层很轻的 drop-shadow。
- 仍只显示英文 `EASY / NORMAL / HARD / LUNATIC`；下方保留一条极短装饰线，不构成边框。
- 四档继续用字面颜色/字重区分；位置仍在右侧留白、首领土文字下方。
- 验证：`rogue_assert` 64/64；`check.ps1` 32/0；33 处 `?v=18.30`。

**难度竖标改为纯英文极简（v18.27）**

- 去掉难度竖标的中文和厚卡片/发光背景，只显示竖排英文 `EASY / NORMAL / HARD / LUNATIC`，风格参考侧边 DARK AGE SAGA。
- 四档只通过字重、字距和低饱和颜色区分；Lunatic 仅保留很轻的紫色文字光。
- 位置不变：右侧留白、首领土文字下方；≤920px 隐藏。
- 验证：`rogue_assert` 64 更新为只检查英文与首领文字不覆盖，**64/64 通过**；`check.ps1` 32/0；33 处 `?v=18.27`。

**试炼塔战斗难度竖标（v18.26）**

- 新增 `#towerDifficulty` 右侧固定竖标：简单/普通/困难/狂乱模式四档，中英双行，配色/边框/光晕各不同。
- 位置固定在右侧留白、`top` 最低 260px，位于「湛月/余霏」首领土标记下方；实测 floor8「湛月」底部 263px、难度标顶部 270px，不覆盖首领文字。
- 仅 `mode='roguelike' && status='battle'` 显示；starter 读 `ROGUELIKE_STARTER_DECKS`；底部窄屏（≤920px）隐藏，避免挡棋盘。
- 验证：`rogue_assert` 新增 64，四档 class/文案 + floor8 首领文字不被覆盖，**64/64 通过**；浏览器实测「湛月」与「狂乱模式 · Lunatic」上下分离；`check.ps1` 32/0；33 处 `?v=18.26`。

**狂乱模式与英文难度标识（v18.25）**

- 四套初始卡组统一显示中英难度：`简单难度 · Easy` / `普通难度 · Normal` / `困难难度 · Hard` / `狂乱模式 · Lunatic`。
- 新增第 4 套 **混沌型（狂乱模式 · Lunatic）**：
  - 25 张 / 11 种，3 级 5 种、2 级 4 种、1 级 2 种；
  - 11 种由全卡池按种子随机抽取，自带轻量输出保障；
  - 详情页生成随机预览并携带 seed 开局，返回重选重新随机；
  - 敌方每层初始费 +1。
- 展示顺序：进攻 → 控制 → 防守 → 混沌；内部 starter 索引 0/1/2 不变，旧档兼容，混沌为 3。
- 验证：`rogue_assert` 更新 34/62 并新增 63，**63/63 通过**；浏览器实测四套难度文案、混沌详情 11 行/25 张；`check.ps1` 32/0；33 处 `?v=18.25`。

**初始卡组难度标签与排序（v18.24）**

- 三套初始卡组加难度标签：进攻型「简单难度」、控制型「普通难度」、防守型「困难难度」。
- 面板按 进攻 → 控制 → 防守 从上到下展示；`ROGUELIKE_STARTER_ORDER=[0,2,1]`，只改展示顺序，**不改内部 starter 索引与亲和度数组**，旧档不受影响。
- 「控场型」用户可见名称改为「控制型」；详情标题也带难度角标。
- 验证：`rogue_assert` 新增 62（顺序/名称/难度），并更新旧 34（第三张展示卡内部索引=1），**62/62 通过**；`check.ps1` 32/0；33 处 `?v=18.24`。

**休整回血价格 9 → 4 金币（v18.23）**

- `ROGUELIKE_REST_HEAL_COST` 由 9 改为 4；结算按钮、扣费、余额判断、toast 全部读常量；帮助文案「9 金币」改为「4 金币」。
- 验证：`rogue_assert` 新增 61，**61/61 通过**；`check.ps1` 32/0；33 处 `?v=18.23`。

**魔矢人 expert 会使用标记（v18.22）**

- 问题：`magicArrowSkill` 在 `skipSkills` 里；该跳过条件只放行 `hard` 或大师，9~15 层是 **expert**，所以 AI 永远跳过魔矢标记。
- 修复：从 `skipSkills` 移除 `magicArrowSkill`；技能本身已在 `AI_PRE_ATTACK_SKILLS`，现在 expert 会先标记最近敌人（目标伤害-1、自己+1法伤）再普攻。
- 验证：`rogue_assert` 新增 60（expert 魔矢人标记目标，目标伤害 1→0、自己 1→2），**60/60 通过**；`check.ps1` 32/0；33 处 `?v=18.22`。

**斯巴达先走位再盾击（v18.21）**

- 问题：`spartanBash` 在 `AI_PRE_ATTACK_SKILLS` 里，AI 先加盾/原地盾击，再走位；不会先走到能覆盖更多敌人的格子。
- 修复：把斯巴达从通用先手技能集合移除，新增 `aiTrySpartanBashMove`：
  - 评估四个方向移动后「所在格 + 正前方一格」盾击覆盖的敌人；
  - 若移动能覆盖更多/更高威胁目标，先移动；
  - 再放盾击眩晕，最后普攻；
  - 若无更优走位，则原地盾击再普攻。
- 验证：`rogue_assert` 新增 59（斯巴达从 row2 走到 row3 后盾击，目标眩晕、攻击次数归零），**59/59 通过**；`check.ps1` 32/0；33 处 `?v=18.21`。

**大力士/旋斧人无目标时攻击本体（v18.20）**

- 问题：`aiTryAttack` 的大力士分支在没有前/后一格敌人时直接 `return false`；旋斧人分支附近没有敌人时也直接 `return false`。两者都走不到后面的「攻击本体」逻辑，AI 因此永远不会用它们攻城。
- 修复：分支改为「有特殊目标才处理，没有就继续往下走」；普通本体攻击路径再判断 `canAttackBase`。
- 验证：`rogue_assert` 新增 58（大力士无目标后本体 10→8，旋斧人无目标后本体掉血），**58/58 通过**；`check.ps1` 32/0；33 处 `?v=18.20`。

**许愿搜索框支持中文输入法（v18.19）**

- 问题：`roguelikeChooseGain` 的搜索框在每次 `input` 时调用整页 `render()`，输入框被销毁重建，中文输入法的 composition 被中断，只能敲进英文字母。
- 修复：输入框只创建一次；输入/搜索只更新下方卡牌网格 `grid`，不再重建输入框。加入 `compositionstart/compositionend`，组合输入期间不刷新网格，结束后再过滤。
- 验证：`node --check` 通过；`check.ps1` 32/0；`rogue_assert` 57/57；33 处 `?v=18.19`。

**联机弃牌面板统一（v18.18）**

- 新增共享 `showDiscardPromptLocal(payload)`：输入 `{hand, newCards, count}`，输出弃牌索引（1 张为数字，2 张为数组），渲染与本地同款的三列卡牌/6/6计数/新牌预览/新牌标/已选计数面板。
- 联机 host 端弃 1 张、弃 2 张不再发 `select` 选项列表，改发 `kind:'discard'` 结构化 prompt；`networkOnPrompt` 在远端直接渲染同款面板。
- 远端面板打开时锁 `gameState.isModalOpen`，关闭时释放；ESC 取消。
- 覆盖 `game-state.js` 弃 1、`game-flow-turn.js` 弃 2 的联机转发路径。
- 验证：浏览器直接调用共享面板，单张/双张标题、按钮、新牌标、已选计数正确；`check.ps1` 32/0；`rogue_assert` 57/57；33 处 `?v=18.18`。
- 未做双端实机联机测试（本机无第二个 peer）；协议为同版本 JSON 字段，旧客户端不支持该 kind。

**手牌已满/弃牌弹窗美化（v18.17）**

- 单张弃牌（普通/极速）与弃 2 张界面重做：
  - 标题显示「手牌已满」+ 红色 6/6 计数；
  - 新牌单独预览（名称 + 费用），多张新牌按项排列；
  - 手牌改为三列卡牌按钮，显示卡名/费用；新牌带绿色「新牌」标；
  - 弃 2 张界面显示「已选 x/2 · 确认弃牌」，未选满禁用；
  - 确认/取消按钮独立底部操作栏，移动端两列卡片布局。
- 覆盖 `game-state.js` 单张弃牌、`game-flow-turn.js` 弃 1/弃 2 的本地面板；网络 prompt 未改。
- 验证：浏览器构造 6 手牌面板，单张/双张标题、按钮、绿色新牌标、已选计数均正确；`check.ps1` 32/0；33 处 `?v=18.17`。

**选中手牌时的放置交互（v18.16）**

- 选中手牌后，点击**有单位的格子**不再选中/攻击单位，而是按「点格子放置」处理；点击己方单位不会取消手牌选中，也不会进入移动/攻击分支。
- 选中手牌后，合法放置格显示**绿色描边/底色**（`computePlaceableCells`），规则与 `placeUnit` 对齐：
  - 普通卡：己方城池行或军营九宫格；
  - 稻草人：己方城池行、城下、中线；
  - 军营/天龙座：己方城池行、城下；
  - 额外支持 `roguelikeCastlePlacement` 的城下放置；
  - 过滤敌方占格、容量、费用、禁用、无中生有/鼠疫/护盾。
- 验证：`rogue_assert` 新增 57（普通 3 / 稻草人 9 / 有军营普通 12 / 军营 6），**57/57 通过**；浏览器实测绿色高亮 3 格、`rgba(34,197,94,0.3)`；`check.ps1` 32/0；33 处 `?v=18.16`。

**浏览器标题精简为「黑暗中世纪」（v18.15）**

- `play/index.html` 的 `<title>` 与 `i18n.js` 的 `page.title` 同步改为 **黑暗中世纪**，不再显示「1.01 - 双人对战战棋」。
- `?v=` 33 处 18.14→18.15；浏览器标题实测为「黑暗中世纪」。
- `check.ps1` 32/0；`rogue_assert` 仍 56/56。

**0攻单位不再刷攻击附魔（v18.14）**

- 问题：爱妃等 0 攻、0 射程单位仍能刷到「攻击 +1」；固定 +1 后仍然没有攻击范围，实际无法普攻，属于无效成长。
- 修复：`roguelikeDrawEnchant` 的 `cannotDealDamage` 过滤补上 `attack-1`，0 攻单位现在排除**全部**攻击类词条（攻击 +1 / 攻击 ×1.5 / 攻击次数 +1 / ×2）。
- 验证：`rogue_assert` 新增 56，对爱妃/守卫/鼓手各 300 seed 检查，**56/56 通过**；`check.ps1` 32/0；33 处 `?v=18.14`。
- 注意：v18.12 曾把「爱妃可吃固定 +1」视为有意设计；按本轮实测口径已改为无效并排除。

**远程不再越过城前守军攻击本体（v18.13）**

- 截图场景：红方魔矢人与红方大力士同格，正前方同列是蓝方巫师（城前行），魔矢人仍直接攻击蓝方本体。
- 原因：`canAttackBase` 对远程只检查「敌方城池行」守军，城前行单位被当成可越过；这与玩家直觉和「同格/城前守军须先打」不一致。
- 修复：`canAttackBase` 增加**同列路径检查**——攻击者与敌方城池行之间的任意真实敌方单位（排除双鱼座/镜像）都会阻挡本体攻击；同格检查保留。远程仍可正常攻击单位，只是不能越过守军直接攻城。
- 验证：`rogue_assert` 新增 55（红/蓝魔矢人越过城前守军均被挡、无守军可攻），**55/55 通过**；`check.ps1` 32/0；33 处 `?v=18.13`。
- 说明：这是一次**规则收紧**，会影响所有远程单位的攻城判定；12 层体感偏难已记录，本轮不改数值。

**同格守军不能再被无视攻城（v18.12）**

- 实际约定：「同格敌人须先打」；旧 `canAttackBase` 只检查正前方近战阻挡/敌方城池行远程阻挡，**同格有敌方时仍放行**，AI 会反复无视同格单位直接攻城。
- 修复：`canAttackBase` 开头增加同格敌方检查（排除双鱼座/镜像），任何射程同格有守军都不能攻击本体。
- 验证：`rogue_assert` 新增 53（远程/近战同格阻挡、空格可攻）和 54（AI 不无视同格守军），**54/54 通过**；`check.ps1` 32/0；33 处 `?v=18.12`。
- 说明（按实际约定，不改）：
  - **大力士**只能攻击前一格/后一格，同格不能攻击，是卡面特殊攻击范围，不是 AI 漏判；
  - **爱妃** 0 攻仍可刷「攻击 +1」：`roguelikeDrawEnchant` 有意保留固定 +1，让 0 攻单位获得 1 点普攻；攻击次数/倍率类才排除；
  - **魔矢人等远程**可以越过中间单位，只有同格或敌方城池行守军阻挡；这不是「无视」，是远程规则。

**AI 学会使用催眠师技能（v18.11）**

- 不是 AI 等级不够：9~15 层敌方 AI 都是 `expert`，`skillUseRate=1.0`。
- 根因：`aiTryUnitsSequential` 只在「本回合没有攻击次数」或「技能在 `AI_PRE_ATTACK_SKILLS`」时先试技能；催眠师有 1 次攻击计数但 0 攻击，技能不在集合里，所以永远不会进入 `aiTrySkill`，只会尝试攻击（失败）再移动。
- 修复：把 `hypnotistStun` 加入 `AI_PRE_ATTACK_SKILLS`，催眠师现在会优先施放眩晕，再考虑移动。
- 验证：`rogue_assert` 新增 52（催眠师先手使用催眠、目标获得眩晕），**52/52 通过**；`check.ps1` 32/0；33 处 `?v=18.11`。

**9~15层卡组按实测难度重排（v18.10）**

- 依据 60 seeds 初始卡组单层通关率（越低越难）重排 9~15 的卡组，楼层角色（普通/精英/首领）保持不变：
  - 9 ← 原9（56.7%）；
  - 10 ← 原14（50.0%）；
  - 11 ← 原11（31.7%）；
  - 12 ← 原10（28.3%）；
  - 13 ← 原13（23.3%）；
  - 14 ← 原15（18.3%）；
  - 15 ← 原12（16.7%）。
- 15 层原12卡组不带爱妃，重排后补 **爱妃×3**，保持“13 层及之后都有爱妃”；15 层变为 31 张。
- 重排后张数：9=20、10=32、11=24、12=23、13=31、14=32、15=31、16=46。
- 只交换 `kinds/priority`，`elite/boss` 留在原楼层；12 仍是首领、14/15 仍是精英。
- 验证：`rogue_assert` 44 的 9~15 组合与 49 的张数/爱妃检查同步更新，**51/51 通过**；`check.ps1` 32/0；33 处 `?v=18.10`。
- **未重测**：重排后的 9~15 单层通关率（本次只做排序与结构校验）。

**第16层移除三刀/纱琳（v18.09）**

- 第16层删除 **三刀×1、纱琳×1**，48→**46 张**（21 种）；priority 同步移除。
- 保留高单卡质量：大力士2/麻木者2/蟑螂3/刀魔1/公主1；爱妃3。
- 复测（初始25张卡组、满血10、0复活、60/120 seeds）：60 局 **21.7%**，120 局 **24.2%**；上一版 25.0%，基本持平（差异在样本噪声内）。
- 验证：`rogue_assert` 49 更新为 31/32/32/46；51/51；`check.ps1` 32/0；33 处 `?v=18.09`。

**旧账号云存档暂停同步修复（v18.08）**

- 现象：旧账号进入试炼塔一直提示「此版本无法读取云存档」；开新游戏、覆盖本地档后仍提示；无痕新号正常。
- 根因：旧云端档不可读时 `slot.paused=true`；之后所有 `roguelikeSave()` 都被 `roguelikeQueueSync` 的 `slot.paused` 直接 return，**只写本地，不再写云端**。所以本地新开游戏覆盖了，云端仍是旧坏档。
- 修复：
  - 记录旧坏云档的 `cloud.revision`；
  - 旧坏云档 + 本地已有可继续进度：进入试炼塔时自动用本地覆盖云端；
  - 用户明确「新游戏」时解除暂停并覆盖；
  - 本机已有可继续进度时不再弹旧 toast。
- 验证：`rogue_assert` 新增 51 覆盖暂停/覆盖恢复，**51/51 通过**；`check.ps1` 32/0；入口 33 处 `?v=18.08`。
- 部署：上传 `play/js/roguelike.js` 与 `play/index.html`；旧账号更新后打开一次试炼塔即可触发覆盖。

**第 16 层加入高单卡质量牌（v18.07）**

- 第 16 层加入 **大力士×2、麻木者×2、蟑螂×3、刀魔×1、公主×1**；移除 **双刀×2**，避免 50 张上限和过多依赖标记的多段牌。卡组由 41→**48 张**（23 种）。
- 费用结构变为 1 费 22 / 2 费 20 / 3 费 6；高性价比单卡：大力士 1 费 3/2/1、蟑螂 1 费亡语复活、麻木者 2 费固定减伤、刀魔 3 费 10 血、公主 3 费无限射程。
- priority 同步加入：公主/蟑螂/大力士/麻木者/刀魔；双刀移除。
- 复测（30/60 seeds）：第 16 层单层 **25.0%**（60 局，15 胜），之前版本 30 局为 33.3%；爬塔 **0/60**，平均 4.63 层，最远 12 层。提升/削弱差异在样本噪声范围内，但费用曲线更顺。
- 验证：`rogue_assert` 49 更新为 31/32/32/48；50/50；`check.ps1` 32/0；33 处 `?v=18.07`。

**云端存档同步 16 层（v18.06）**

- `api/roguelike_save.php` 的 8 层硬编码已同步到 16 层：
  - `floor` 上限 8→16，`wishFloor` 上限 8→16；
  - `roguelikeFloorMarks` 补齐 9~16（11/14/15 精英，12/16 首领）；
  - 路线校验：4/12 层 `captain`，8/16 层 `warden`；
  - `won` 要求第 16 层；第 16 层不再进入奖励结算。
- 客户端/服务端现在同为 16 层，9~16 层云存档不再被旧 PHP 拒绝。
- 部署需上传 `api/roguelike_save.php`（PHP 服务端）与 `play/index.html`。
- 说明：本机没有 PHP CLI，PHP 语法未用 `php -l` 实跑；改动为数组/常量/条件替换，建议部署前在服务端跑一次 `php -l api/roguelike_save.php`。

**试炼塔本体生命/敌方费用上限提高（v18.05）**

- 敌方本体生命：仍按 `层数 × 2 + 5`，上限由 **25 → 35**。第 1~15 层依次 7/9/11/13/15/17/19/21/23/25/27/29/31/33/35，第 16 层锁 35。
- 敌方初始费用：按 3 层一档递推，上限 **8**：1~3=3、4~6=4、7~9=5、10~12=6、13~15=7、16=8。
- 帮助文案同步；`rogue_assert` 45/46 更新，**50/50 通过**；`check.ps1` 32/0；入口 33 处 `?v=18.05`。
- **云存档问题**：`api/roguelike_save.php` 仍硬编码 8 层（floor≤8、marks 1~8、route/won/reward 判 8），当前 16 层存档超过 8 层会被拒绝；按之前口径本轮未改 PHP。

**试炼塔 13~16 层加入爱妃 + AI 使用优化（v18.04）**

- 13/14/15/16 层各加入 **爱妃 ×3**（g3），卡组变为 **31 / 32 / 32 / 41 张**，仍在 20~50 张内；priority 中爱妃排在费者/费机之后、火神之前。
- AI 使用优化：
  - `aiCardPlacePriority` 给爱妃 +20，避免被当成低价值功能卡跳过。
  - `aiFindBestPlacement`：爱妃优先城堡行、同列有输出单位（+10/个），并避开敌人同列（-8/个）。
  - `aiHealerShouldAdvance`：爱妃只在前方友方已超出 2 格时跟进，不单独前压。
  - `aiTryMove`：爱妃确认需要跟队时只走正前方 1 格，不参与挡位/自由横移。
- 组合：爱妃站后排，光环覆盖前方两格，给剑客/旋斧人/弩手/射手/火神/魔矢人提供 **+1 物伤/法伤**、受法伤 -1；与坦奶/远程/AOE 阵容自然联动。
- 验证：`rogue_assert` 新增 49（13~16 含爱妃、31/32/32/41、无重斧）和 50（爱妃跟队/后排/同列优先/优先级），**50/50 通过**；AI bench 10 seeds/20 局 hard vs master 仍 **50%:50%**，0 errors；`check.ps1` 32/0；入口 33 处 `?v=18.04`。
- **未跑**：13~16 层实际通关率。

**试炼塔 9~16 层卡组重构 + 移除重斧兵（v18.03）**

- **9~16 层不再沿用同一套卡组**，按 20~50 张、费用曲线、主题组合分层：
  - 9 层（20 张）经济火神：费机/费者 → 火神/剑客；守卫/牧师保后排。
  - 10 层（23 张）控场 AOE：催眠师/纱琳/斯巴达 → 剑客/旋斧人/火神。
  - 11 层精英（24 张）坦奶远程：盾兵/守卫/刀魔 + 牧师保护弩手/射手/火神。
  - 12 层首领（28 张）控场爆发：费机/费者 + 催眠/纱琳/斯巴达 + 剑客/旋斧人/火神。
  - 13 层（28 张）AOE 眩晕：斯巴达/鞑靼/催眠 + 剑客/旋斧人/火神。
  - 14 层精英（29 张）远程标记：魔矢人/纱琳/催眠 + 弩手/射手/火神。
  - 15 层精英（29 张）多段标记：魔矢人 + 三刀/双刀/骑士 + 剑客/斯巴达。
  - 16 层首领（38 张）全组合：经济/控场/AOE/多段/坦奶混编。
- **AI 不再使用重斧兵**：第 5 层改为骑士、第 6 层改刀魔、第 7 层改斯巴达、第 8 层改刀魔；9~16 层也全部不含 `heavyAxeman`。原「重斧兵加入」主题文案同步改掉。
- 每层 `priority` 覆盖全部 `kinds`；有机组合示例（非写死）：费机/费者养火神、催眠/纱琳控住后剑客/旋斧人 AOE、盾兵+牧师保弩手/射手、魔矢人标记后三刀/双刀多段、斯巴达/鞑靼先手 AOE。
- 验证：`rogue_assert` 44 重写为「9~16 层 20~50 张、存在组合、无重斧、priority 全覆盖、层次标记正确」，**48/48 通过**；`check.ps1` 32/0；入口 33 处 `?v=18.03`。
- **未跑**：9~16 层实际通关率；本轮只保证卡组/费用/断言正确，平衡待实战。

**AI：剑客类先走再打（v18.02）**

- 新增 `AI_PRE_ATTACK_MOVE_UNITS`：**剑客、鞑靼、斯巴达、旋斧人**。
- `aiTryAoeMoveThenAttack` 在普攻前比较「当前格 AOE 得分」与「前进 1 格 AOE 得分」；只有前进后覆盖更高才先移动，再指定 AOE 目标攻击。
- 仅处理向前 1 格（斯巴达四向自由移动、参谋光环暂未扩展）；不能进敌方城池行，前方有阻挡敌人/格满时不移动。
- 验证：`rogue_assert` 新增 48（剑客从 row4 前进 row3 后 AOE 同时打中 row2/row1），**48/48 通过**；AI bench 10 seeds/20 局 hard vs master 仍 **50%:50%**，0 errors；`check.ps1` 32/0；入口 33 处 `?v=18.02`。

**AI：火神类先技能后普攻（v18.01）**

- `aiTryUnitsSequential` 新增 `AI_PRE_ATTACK_SKILLS` 技能优先集合：火神 `fireGodEmpower`、蔷薇 `roseOath`、鞑靼 `savageWill`、纱琳 `shaLinBind`、斩月 `zhanYueSkill`、标枪手 `spearmanThrust`、斯巴达 `spartanBash`、占星师 `starFall`、魔矢人 `magicArrowSkill`。
- 这些技能在有攻击次数时也会先尝试释放；成功后再由外层循环普攻，不再出现「火神先普攻、强化永远放不出来」。
- 蓄力类（炽炎/琴魔/摩托）仍不强制先放：蓄力占用本回合攻击，必须按局势评估；超雄祭献会消耗友方，也暂不纳入。
- 验证：`rogue_assert` 新增 47（火神先强化、保留攻击次数），47/47 通过；AI bench 10 seeds/20 局 hard vs master 仍 **50%:50%**，0 errors；`check.ps1` 32/0；入口 33 处 `?v=18.01`。

**第 8 层「湛月」、第 16 层「余霏」（v18.00）**

- `updateTowerFloorMark` 根据层数切换文字：第 8 层 **湛月**，第 16 层 **余霏**；其余楼层/模式隐藏。
- 样式、位置不变（宽屏右侧竖排、窄屏 header 回退）。
- 验证：`rogue_assert` 43 改为同时校验 8 层文字「湛月」、16 层文字「余霏」、7 层隐藏；46/46 通过；`check.ps1` 32/0；入口 33 处 `?v=18.00`。

**试炼塔扩展到 16 层（v17.99）**

- `ROGUELIKE_FLOORS` 8→**16**；新增第 9~16 层，全部沿用第 8 层「终塔卡组」（26 张）；`ROGUELIKE_FLOOR_ROUTES` 同步扩到 16 项（12 层首领用 `captain`，16 层终局 `warden`）。
- **层级别**按 1~8 的精英/首领节奏重复：9 普通、10 普通、11 精英、12 首领、13 普通、14 精英、15 精英、16 首领；9~16 层 AI 均为 `expert`。
- **敌方本体生命上限锁 25**：第 1~10 层 7/9/11/13/15/17/19/21/23/25，第 11~16 层固定 25（`ROGUELIKE_ENEMY_HP_CAP = 25`）。
- **敌方初始费用**：1~3 层 3、4~6 层 4、7~9 层 5、10~16 层 6（`ROGUELIKE_ENEMY_MANA_TIERS` 扩到 16 项）。
- 第 16 层战斗界面也会显示「湛月」；第 8 层保留。最终层通关仍回 7 点本体、进终局；第 8 层改为普通层奖励。
- 帮助文案/总览已改为 16 层、HP 上限 25、费用 5/6 档。
- 验证：`rogue_assert` **46/46**（新增 16 层/沿用卡组/HP 上限/费用阶梯/第 16 层湛月）；`check.ps1` 32/0；入口 33 处 `?v=17.99`。
- **云端存档**：按你的口径不处理；`api/roguelike_save.php` 仍硬编码 8 层，9~16 层云档会被旧 PHP 拒绝，本地存档不受影响。

**第 8 层「湛月」提亮（v17.98）**

- 去掉原来的暗金渐变（底部 `#b68135` 发黑），改为亮金实色 `#ffe9b0` + 四层 text-shadow 辉光；`opacity` 从 0.96 提到 1。
- 左右金线提亮到 `rgba(255,226,160,.95)`，加 8px 金色外发光；不再像暗色边框。
- 显示逻辑/位置不变：宽屏右侧留白竖排，窄屏回退 header；仅第 8 层战斗。
- 验证：浏览器 1699px 宽截图确认字明显变亮；`rogue_assert` 43/43；`check.ps1` 32/0；入口 33 处 `?v=17.98`。

**第 8 层「湛月」移到右侧留白（v17.97）**

- 宽屏（≥1681px，右侧有留白）：`#towerMark` 改为 `position:fixed`，位于「黑暗中世纪」竖排标题上方的右侧空白区，竖排金色渐变字 + 两侧细金线，`pointer-events:none`。
- 窄屏（≤1680px，右侧没有留白）：回退到 header 右侧的横向小字，仍然只在该层战斗显示。
- 显示条件不变：`roguelikeRun.floor===8 && status==='battle'`；第 7 层/普通模式/结算隐藏。
- 验证：`rogue_assert` 43/43；`check.ps1` 32/0；入口 33 处 `?v=17.97`；浏览器 1699px 宽截图确认竖排「湛月」+ 金线在右侧留白内，不压游戏面板。

**试炼塔第 8 层右上角「湛月」标记（v17.96）**

- 界面：`battle-header` 右侧新增 `#towerMark`，文字「湛月」；仅在 **roguelike 第 8 层战斗状态**（`gameState.mode === 'roguelike' && roguelikeRun.status === 'battle' && roguelikeRun.floor === 8`）显示，其余模式/楼层/结算界面隐藏。
- 样式：羊皮纸金色文字，`pointer-events:none`，不挡操作；窄屏（≤920px）自动换行到右侧，不挤压红方血条关键信息（桌面宽度足够时位于红方信息右侧）。
- 无战斗逻辑改动；`renderUI` 末尾调用 `updateTowerFloorMark()` 同步显隐。
- 验证：`rogue_assert.js` 新增 43（第 8 层显示/第 7 层隐藏），43/43 通过；`check.ps1` 32/0；入口 33 处 `?v=17.96`；浏览器截图确认右上角显示正常。

**试炼塔后三层敌方卡组加强（v17.95）**

- **第 6 层（精英）**：加入 **大力士（2 张）、剑客（3 张）**；卡组 11→16 张。`priority`：重斧兵 > 弩手 > 剑客 > 大力士 > 骑士 > 守卫 > 士兵。
- **第 7 层（精英）**：加入 **骑士（1 张）、剑客（3 张）**；卡组 13→17 张。`priority`：重斧兵 > 弩手 > 火神 > 剑客 > 牧师 > 骑士 > 守卫 > 士兵。
- **第 8 层（首领）**：加入 **骑士（1）、火神（1）、剑客（3）、费机（2）、费者（3）**，**不加双剑**；卡组 16→26 张。`priority`：重斧兵 > 弩手 > 火神 > 费者 > 费机 > 射手座 > 剑客 > 牧师 > 骑士 > 三刀 > 守卫 > 士兵。
- **不变**：敌方生命仍 17/19/21，初始费用仍 4/5/5，AI 仍 `expert`（当前=hard）。本轮只动卡组与 priority，避免多变量。
- **验证**：`rogue_assert.js` 新增 40~42 断言（第 6/7/8 层卡组、priority 覆盖、F8 含费机/费者且不含双剑、张数 16/17/26），42/42 通过；`check.ps1` 32/0；入口 33 处 `?v=17.95`。
- **待跑**：第 6/7/8 层实际通关率（建议各 20~30 局）尚未完成；本批只保证配置/生成/断言正确，不宣称平衡已调好。

**AI Batch 5 试验：回合级战略层 race/trade（v17.94，默认关闭）**

- **实现**：`aiMasterBasePressure` 估算双方「当前可攻城伤害 + 4 回合内可到位伤害」，`aiMasterPlanSelect` 选择 `race`（推进拆城）/`trade`（换血）/`defend`；race 模式下能攻城的单位强制攻城，不能攻城的单位只有在能击杀时才停下攻击，否则让位给前进。
- **结果（10 seeds / 20 局）**：`hard vs master` = **100% : 0%**，0 errors，avg 25.9；master `baseDamage` 0.95、`unitsKilled` 4.55（hard 10.75 / 12.05）→ 战略层把单位卡在“不攻击也不前进”的状态，完全崩坏。
- **结论**：当前小地图上 race 模式的条件过激，单纯“让位给前进”会破坏 hard 已有的攻击/移动节奏。默认关闭（`__aiMasterStrategy`），生产 master/expert 仍为 v17.90 常规循环 **50%**。
- **验证**：`check.ps1` → 32/0；`rogue_assert` → 39/39；入口 33 处 `?v=17.94`。

**AI Batch 4 试验：回合级攻击分配规划（v17.93，默认关闭）**

- **实现**：`aiMasterPlannerBeginTurn` 对 master/expert 每回合全局分配攻击：单位→敌方单位/本体，按「击杀价值 − 下回合被集火」排序；本体候选提高权重。`__aiMasterPlanner` 开启。
- **结果（10 seeds / 20 局）**：`hard vs master` = **80% : 20%**，0 errors，avg 43.5 大回合；master `unitsKilled` 15.95（高于 hard 14.25）但 `baseDamage` 仅 **2.05**（hard 8.7）→ 杀得多、拆不动城，被 hard 本体压力击败。
- **结论**：把攻击集中到单位会挤掉推进/攻城节奏；全局分配本身不足以让 master 强于 hard。默认关闭（`__aiMasterPlanner`），生产 master/expert 仍为 v17.90 常规循环 **50%**。
- **验证**：`check.ps1` → 32/0；`rogue_assert` → 39/39；入口 33 处 `?v=17.93`。

**AI Batch 3 试验：1-ply 攻击后评估（v17.92，默认关闭）**

- **实现**：`aiMasterPlus3SelectAttack` 对每个攻击目标估算「攻击后局面」：伤害/击杀价值 − 下回合被集火风险，并给本体候选独立价值；`__aiMasterPlus3` 开启。
- **结果（10 局快测，full 版本）**：hard 90% : master 10%，平均 41.7 大回合，master 本体伤害 0.5 → **明显更差**；原因是评估让 master 放弃 hard 的本体压力、偏向单位交换。已改为「只评估单位目标、不接管本体」的 target-only 版本，10 局 50% : 50%（avg 22.3），仍无正向证据；30 seeds 复测在 52/60 时基准卡住，未完成，不作为结论。
- **结论**：启发式 1-ply 不足以突破 hard；默认关闭（`__aiMasterPlus3`），生产 master/expert 保持 v17.90 的常规循环/50%。后续若继续，需要真正的搜索/局面模拟，或接受 master=hard 的基线。
- **验证**：`check.ps1` → 32/0；`rogue_assert` → 39/39；入口 33 处 `?v=17.92`。

**AI Batch 2 试验：终局攻城/防 overkill（v17.91，默认关闭）**

- **尝试**：以 v17.90 的常规循环为基线，增加 master-only 增量：①`aiMasterPlusBeginTurn` 评估「本回合可用总攻城伤害 ≥ 敌方本体生命」时，所有能攻城单位直接攻城；②`aiMasterAssignedKills` 记录已分配击杀目标，后续单位防 overkill。
- **结果**（30 seeds / 60 局，hard vs master）：**50% : 50%**，0 errors；与 v17.90 基线完全一致；计数显示终局攻城计划极少触发（2 局仅 1 次，且当回合没有实际攻城），防 overkill 对胜负无净收益。
- **结论**：常规循环已接近局部最优，这两个增量不足以突破 50%；不满足 ≥55%。相关代码保留为 `window.__aiMasterPlus`（默认关闭）、`__aiMasterFinish`/`__aiMasterOverkill` 诊断开关，生产默认行为不变（master/expert 仍走常规循环）。
- **诊断开关**：`__aiMasterPlacement`/`__aiMasterCards` 可单独对比 master 布局/卡牌价值；本轮未得到正向结果，默认关闭。
- **下一步**：Batch 3 改为真正的 1-ply/行动后局面评估（攻击/技能/移动候选的战后评分），而不是继续调整简单权重；目标 master ≥55%、expert > master。
- **验证**：`check.ps1` → 32/0；`rogue_assert` → 39/39；入口 33 处 `?v=17.91`。

**AI Batch 1：master 专属逻辑回退到常规循环（v17.90）**

- **A/B 结论**：在 30 seeds/60 局、preset 0、maxBigRounds 40 的基准里：
  - v17.89 基线（master 专属行动表/策略/卡牌评估）：`hard vs master` = **66.7% : 33.3%**，0 errors；
  - 启用 Batch 1（攻击目标一致性 + 有敌人时的本体候选）：**68.3% : 31.7%**，**未通过** 55% 门槛，默认关闭（`window.__aiBatch1`）；
  - 关闭 master 专属逻辑、保留 master 参数（等价常规单位循环 + 常规卡牌/装备评估）：`hard vs master` = **50% : 50%**，0 errors，`baseDamage` 6.7 : 7.3；
  - `hard vs expert` 同样 **50% : 50%**（expert 原先=master）。
- **诊断**：master 专属库（全局行动表 `/策略/角色布局/卡牌价值/费用序列/装备评估`）整体是**净负收益**：全部关闭后从 33.3% 提升到 50%，+16.7 个百分点。旧 `AI基准.md` 的“master 反而弱于 hard”由此得到复现与定位。
- **默认策略**：`aiIsMaster()` 默认返回 false（master/expert 都走常规单位循环与常规卡牌/装备评估，仍使用 master/expert 参数）；需要对比旧逻辑时设 `window.__aiMasterLegacy=true`。诊断开关：`__aiMasterSequential`、`__aiMasterHardCards`、`__aiMasterHardPlacement`、`__aiMasterEquip`。
- **未达目标**：Batch 1 目标是 master ≥55%，实际 50%；说明“移除负收益逻辑”只能回到 hard 水平，真正的正向加强需要 Batch 2/3 的新搜索/评估。master/expert 目前与 hard 持平，**不宣称更强**。
- **验证**：`check.ps1` → 32/0；`rogue_assert` → 39/39；`baseDamage`/`totalDamage` 统计继续有效；入口 33 处 `?v=17.90`。
- **部署**：上传 `play/js/ai.js`、`play/js/ai-eval.js`、`play/js/equipment.js`、`play/index.html`。

**AI 基础批次：本体伤害统计 + 斩杀检测（v17.89）**

- **本体伤害统计修复**：`attackBase`、斧兵/弩手/重斧兵蓄力攻击本体、戟兵突刺本体此前都没有 `statAdd(baseDamage/totalDamage)`（只有龙兵手动补了两行），导致排行榜/MVP/复盘/AI 基准的本体伤害恒为 0。现按普通攻击同口径补齐。
- **所有难度本体斩杀检测**：`aiTryAttack` 在选单位目标前先判断「本回合能否一击拆城」；能则直接 `attackBase`，不再因为同列有可击杀小兵而错过斩杀（蓄力单位除外：其攻击本体=开始蓄力，不是即时伤害）。
- **大师行动表接口预留**：`aiMasterScoreAttack` 返回 `base` 标记，`aiMasterEvaluateAllActions` 透传，`aiUseUnits` 通过 `forceBase` 执行；`aiTryAttack` 新增 `preferredTarget` 参数但目前**不启用**（试验中强制单位目标反而降低 master 胜率）。本体候选仍保持「无敌人可打才出」的旧口径，避免过度攻城；完整调整见 `.audit/AI更新加强方案.md`。
- **基准（10 seeds / 20 局，preset 0，maxBigRounds 40）**：`hard vs master` 60% : 40%（旧基线 55% : 45%，样本小、暂不视为显著变化；0 errors）；`baseDamage` 已从全 0 变为 hard 7.65 / master 5.65。后续按方案用 30 seeds 重测。
- **验证**：`check.ps1` → `检查完成：32 个文件，失败 0 个`；`rogue_assert.js` → 39/39；入口 33 处 `?v=17.89`。
- **部署**：上传 `play/js/ai.js`、`play/js/ai-eval.js`、`play/js/battle-engine.js`、`play/js/skill-charge.js`、`play/index.html`。

**试炼塔检查修复批次（v17.88）**

- **P1-1 无复活退出卡死**：`ui.js` 的「保存并退出」在最后一次复活用完后只 `await roguelikeContinue()`，终局面板关闭后没有 `startGame`，页面停在无浮层的战斗界面且 `isModalOpen=true`。现改为 `if (!await roguelikeContinue()) await startGame({ skipAuth: true });`；终局面板、试炼塔选项面板、开局卡组面板关闭时统一释放 `isModalOpen`。
- **P1-2 新放置敌方单位不继承狂暴**：`game-flow-place.js` 的 `placeUnit` 与凤凰座涅槃复活直接 `gameState.units.push`，绕过 `addUnit`/`roguelikeApplyEnrageToUnit`；第 20 大回合后 AI 新出的单位少 +N 攻击。两条路径均补 `roguelikeApplyEnrageToUnit(newUnit)`（helper 内部只对 side=1 生效）。
- **P2-1 背包面板每 300ms 重绘**：`ui-overlay.js` 的 `lastInventoryKey` 含金币、定时器 `currentKey` 不含，两者永远不等。抽出同口径 `roguelikeInventoryKey(pool)`，两处共用；实测空转 1.5 秒 DOM 变更为 0。
- **P2-2 丢弃入口拦截 + toast**：按操作者口径不置灰按钮；进入丢弃面板前先检查「至少一个卡种丢弃后仍 ≥25 张」，不满足直接 `showLocalToast('背包至少保留 25 张牌，当前没有可丢弃的卡种')`，不再打开全灰死路面板。休整存入原本已由 `roguelikeStoreKind` 拒绝并 toast，保持不变。
- **P2-3 许愿搜索失焦**：`roguelikeChooseGain` 的 `oninput` 重绘后恢复焦点与 caret；连续输入「火神」保持 `INPUT` 焦点。
- **P2-4 塔内 priority 在 expert/master 路径生效**：`aiMasterCardValue` 补 `cfg.priority.includes(card.id) → +24`，与 `aiCardPlacePriority` 同权重；实测第 7 层弩手评分 +24、第 1 层不变。**expert 自身仍复用 master 参数/策略（`aiIsExpert` 未接入），后三层强度需单独 AI 批次与基准，未在本批改动。**
- **P3-2 v2 存档迁移**：v2 与 v3~v5 合并迁移，补 `starter/wish/wishFloor/pity`；缺 `nextSerial` 时按现有 serial 最大值补。实测无 starter 的 v2 可读。
- **P3-3 清理死代码**：删除 `roguelikeApplyReward`（仍按旧版 +4/+5/+7 回血、且只在断言中使用）；抽 `roguelikeAdvanceFloor(run)` 作为结算「继续」的唯一状态推进，面板与断言 4/20 改用。
- **P3-4 附魔复活丢失派生属性**：新增 `roguelikeApplyAffixToUnit(unit, poolCard)`，在蟑螂/城池复活、猫复活、凤凰涅槃三条路径回填 `extraAttacks`/`speed`/`roguelikeFreeMove`/`roguelikeCastlePlacement`/serial；实测带「攻击次数×2」的猫复活后 `extraAttacks` 1→1（修复前 0），带自由移动的猫复活后仍为 true。
- **P3-6 试炼塔 HUD**：第 25 大回合起不再显示死亡回合计时骷髅（`gameState.mode === 'roguelike'` 时只保留 13 回合起的 ⚡ 极速样式）。
- **未处理（按操作者口径/待定）**：旧存档兼容（仓库 >5、revives=2）、PHP 上限对齐、丢弃二次确认、expert AI 强度重构。相关说明见 `.audit/试炼塔模式检查报告.md`。
- **验证**：`check.ps1` → `检查完成：32 个文件，失败 0 个`；`rogue_assert.js` → **39/39 通过**（新增 38 真实放位继承狂暴、39 复活保留附魔攻击次数）；浏览器实测 P1-1 终局返回模式选择、P2-1 空转 0 重绘、P2-2 拦截 toast、P2-3 连续输入、P3-2 v2 读档、P3-4 猫复活、P3-6 HUD、P2-4 优先卡 +24。入口 33 处 `?v=17.88`。
- **部署**：上传 `play/js/roguelike.js`、`play/js/ui.js`、`play/js/ui-overlay.js`、`play/js/game-flow-place.js`、`play/js/battle-death.js`、`play/js/ai-eval.js`、`play/index.html`（及 `.Attention` 文档）。

**无限费模式购买装备不再扣费（v17.87）**

- **问题**：🧪 测试模式开启「💰 无限费」后，出牌/技能/护盾都按既有逻辑跳过扣费，但装备购买链路仍有 4 处没有走无限费口径：①`buyEquipment` 的费用校验；②`equipUnit` 扣费；③旧客机兼容 `showEquipmentShop` 的远端弹窗扣费；④AI `aiUseEquipment` 扣费。表现为无限费下买一件装备费用 15→12；反复购买还会被「费用不足」拦住。
- **修复**：装备购买与出牌/技能统一口径——仅在 `!infiniteManaEnabled` 时扣除费用；费用校验（`buyEquipment` / 旧客机兼容 / 商店面板 `canAfford` / AI 的 `minMana`、`affordable`、`curAffordable`）在无限费下跳过；`statAdd(side, 'energySpent', cost)` 仍按名义花费记录，与 `placeUnit` / 无中生有 / 鼠疫一致。
- **边界**：无限费开启但当前费用为 0 时仍可购买（校验跳过、不扣费）；购买后若在「点单位穿戴」前关闭无限费且费用不足，`equipUnit` 会兜底拒绝并清除待穿戴状态，不会扣成负数；关闭无限费后 15→12 正常扣费；新客机 `equipBuy` 走主机 `buyEquipment`/`equipUnit` 自动生效；旧客机兼容路径同步；取消购买、非法装备、已穿戴、无可穿戴单位、双鱼座/龙兵等原有拒绝逻辑不变；AI 在无限费下购买同样不扣费。
- **验证**：浏览器实测 `mana 15 → 15`（修复前 15→12）、关闭无限费 `15 → 12`；无限费 + 0 费可购买且保持 0；AI `aiUseEquipment` 购买复活甲 `15 → 15`；商店面板在 0 费 + 无限费下装备按钮不置灰；`check.ps1` 输出 `检查完成：32 个文件，失败 0 个`；`play/index.html` 33 处 `?v=17.87`。
- **部署**：上传 `play/js/equipment.js` 与 `play/index.html`（`?v=` 已递增到 17.87）。

**机制说明补上「每层通关奖励」（v17.86）**

- **问题**：试炼塔各「机制说明」里没写「每攻破一层回多少血、给多少金币」，玩家只能在结算界面上看到结果数字，不知道来源。
- **实际规则**（读码确认 `roguelikeFinishBattle`）：
  - 第 1~7 层通关：`run.hp = Math.min(10, 当前 + 2)` → **回本体 2 点**（上限 10）；`run.coins += roguelikeClearCoins(run)` → **8~14 金币**（`8 + 派生种子 % 7`，进结算前已入账）。
  - 第 8 层登顶：`Math.min(10, Math.max(1, hp) + 7)` → **回 7 点**，随后直接终局，不再发金币。
- **放在哪（两处，互补）**：
  1. **「层间结算」机制说明首节**新增「通关奖励（每攻破一层固定发放）」——排在「四选一 / 休整」之前，先讲清这笔生命和金币从哪来，并补上第 8 层登顶 7 点的特例。
  2. **结算面板状态行下方**加一行提示：`本层通关奖励：回本体 2 点生命（上限 10）· +8~14 金币（本层 +N）`，N 用 `roguelikeClearCoins(run)` 现算，与已入账金额一致 —— 不开说明也能直接看到。
- **实测**（第 5 层结算面板）：提示文本 `本层通关奖励：回本体 2 点生命（上限 10）· +8~14 金币（本层 +9）`，`roguelikeClearCoins(run)` 同为 `9`；说明浮层分节变为 **通关奖励 / 四选一 / 休整 / 继续**。
- **验证**：`rogue_assert.js` 37 条全过；`roguelike.js` 用浏览器 `new Function(source)` 校验无语法错误（89,984 字节）。
  - ⚠️ 本次 **bash 沙箱运行时故障**（`EXECUTOR_UNAVAILABLE`，缺少 `%TEMP%\dsh-*` 目录），`check.ps1` 与 `node --check` 未能执行，故改用上面两个替代手段；环境恢复后建议补跑一次 `check.ps1`。
- **部署**：需上传 `play/js/roguelike.js`、`play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.86）。

**「？」按钮改用 flexbox 行内对齐（v17.85）**

- **背景**：v17.81 用固定像素凑中线、v17.84 改成「挂进标题 + 绝对定位 `top:50%`」，玩家仍反馈偏。
- **改法**（按建议改用 flexbox）：`roguelikeAttachHelp` 把标题 `<h2>` 与按钮包进一行 flex 容器——
  ```html
  <div class="roguelike-help-header">
    <span class="roguelike-help-spacer"></span><h2>标题</h2><button>?</button>
  </div>
  ```
  ```css
  .roguelike-help-header { display: flex; align-items: center; gap: 8px; }
  .roguelike-help-header > h2 { flex: 1 1 auto; min-width: 0; }
  .roguelike-help-spacer { flex: 0 0 28px; }
  .roguelike-help-btn { position: static; flex: 0 0 28px; display: inline-flex; align-items: center; justify-content: center; }
  ```
  `align-items: center` 由浏览器按行盒居中，两侧 28+8 对称 → 按钮与标题同中线、标题仍在面板正中。标题**原有的上下外边距在挂载时读出来搬到容器上**（24px 字号面板 19.92/10、20px 字号面板 0/4），所以垂直间距与改动前完全一致；不再有任何固定像素 `top/right`（无标题的面板才回退绝对定位）。图标从全角「？」换成半角「?」并用 `inline-flex` 居中，字面居中更稳。
- **实测**（缩放 100% / 125% / 150% / 200%，结算页与开局卡组页）：
  - 按钮中心与标题中心差 **dy = 0.00px**（四档缩放全部为 0）
  - **标题文字中心 − 面板中心 = 0.0px**（标题没有被按钮挤偏）
  - 容器为 `display:flex`；标题原外边距正确搬到容器（`19.92px` / `0px`）
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js`、`play/css/style.css` 与 `play/index.html`（`?v=` **17.85**；务必确认控制台里 `css/style.css?v=` 已是 17.85 再看效果，否则是缓存里的旧版）。

**「？」按钮改为挂进标题对齐（v17.84）**

- **问题**：v17.81 用像素常数（`top: 52px / right: 32px`、preset 页 `21/22px`）去凑标题中线，只要浏览器缩放、字体或某面板的内边距/字号与预期不同，就会歪；玩家反馈「还是歪的」。
- **改法**：不再猜像素——`roguelikeAttachHelp` 把按钮**挂进标题 `<h2>` 内部**，由 `.roguelike-help-title { position: relative }` + 按钮 `top: 50%; right: 0; transform: translateY(-50%)` 对齐；标题行盒就是参照物，所以任何缩放/字体下都严格居中，右缘天然贴标题右缘（= 内容区右缘）。面板内绝对定位只保留给「没有 h2」的兜底情况；`.preset-select-panel` 的单独偏移规则删除。
- **实测**（逐面板 + 逐缩放读取中心差）：
  - 8 个面板（入口 / 结算 / 获取 / 丢弃 / 附魔选种 / 单项附魔 / 终局 / 开局卡组）：按钮中心与标题中心差 **0.00px**、右缘差 **0px**、按钮父节点确为 `<h2>`。
  - 浏览器缩放 **100% / 125% / 150% / 200%**：结算页与开局卡组页均为 `dy=0、rightDelta=0`（v17.81 的固定像素在这些缩放下会漂）。
  - 点击「？」仍能正常弹出说明浮层（z-index 1300）。
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js`、`play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.84）。

**机制说明浮层：列表错位与层级被压（v17.83）**

- **现象**：
  1. 机制说明里的列表项左侧浮着几颗「游离圆点」，正文却是居中的；
  2. 从「开局卡组」面板点「？」时，说明浮层被压在面板**下面**（看不清也点不到）。
- **根因**：
  1. `.mode-select-panel { text-align: center }` 定义在文件后段，和 `.roguelike-help-panel { text-align: left }` 同特异性 → 后者被覆盖，正文继承居中；`<ul>` 的 marker 在整行最左、文字居中，就成了「左边几个点、正文在中间」。
  2. 全局 `button` 的 `margin` 与面板文字对齐同理；层级上 `.mode-select-overlay` z-index **1000**、`.preset-select-overlay` **1100**，而说明浮层复用的是 `.mode-select-overlay` → 从开局卡组（preset-select）打开时天然被压在下面。且单纯写 `.roguelike-help-overlay { z-index }` 也会被文件后段同特异性的 `.mode-select-overlay` 覆盖。
- **修复**：
  - 正文容器 `.roguelike-help-body` 及其 `h3/p/ul/li` 显式 `text-align: left`；列表 `list-style: none`、去掉 marker，改用 14px 缩进分层（不再有游离圆点）。
  - 层级用双类选择器 `.mode-select-overlay.roguelike-help-overlay { z-index: 1300; }`（0,2,0），高于 preset-select 1100 / restart-request 1200，不会被后段规则覆盖。
- **实测**：从开局卡组面板打开说明后，浮层 `z-index=1300`，`elementFromPoint` 在浮层顶部与中部都命中说明浮层（说明在最上）、「知道了」可点；正文 `text-align: left`、`ul` 的 `list-style-type: none`（圆点消失）。
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.83）。

**试炼塔「？」按钮对齐修正（v17.81）**

- **现象**：v17.80 的「？」按钮贴在面板右上角（`top/right: 10px`），正好压在圆角弧线上，也没和标题基线对齐，看着像挂在角外。
- **根因**：
  1. 全局 `button` 规则带 `margin`（计算值 4px），会顶偏绝对定位偏移；
  2. 两类面板内边距/标题字号不同：`.mode-select-panel` padding 32、`h2` margin-top 19.92、24px 字号（标题高 27）；`.preset-select-panel` padding 22、`h2` 无外边距、20px 字号（标题高 26），一套 `top/right` 不可能同时对齐。
- **修正**：按钮加 `margin: 0`；默认 `top: 52px / right: 32px`（与标题垂直居中、右缘对齐内容区）；`.preset-select-panel` 单独 `top: 21px / right: 22px`。
- **实测**（读 `getBoundingClientRect`，动画/位移清零后量）：结算 / 获取 / 终局 / 入口面板按钮中心与标题中心差 **+0.4px**，卡组列表 / 详情 **-0.3px**；按钮右缘与标题内容右缘差 **0px**；最长标题「丢弃卡种（本次免费）」文字右缘距按钮左缘仍有 **116px**，不会压字。
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.81）。

**试炼塔各专属界面加「？」机制说明（v17.80）**

- **需求**：试炼塔的规则（四选一、休整、获取/丢弃/附魔、许愿/保底、难度阶梯、失败条件）分散在文档里，游戏内看不到；目标是在每个试炼塔专属界面都能就地查看。
- **实现**：
  - 新增 `ROGUELIKE_HELP`：7 个主题——`entry`（总览）/ `starter`（开局卡组）/ `settlement`（层间结算）/ `gain`（获取与许愿）/ `discard`（丢弃）/ `enchant`（附魔）/ `final`（终局）。文案按**当前实装规则**写死：敌方本体 **2n+5**、敌方初始费用 **3/4/5 分档**、休整 **9 金币**回 1 血、狂暴（20 回合起每 2 回合 +1）、单层 **30 大回合**限时、背包 **25 张**下限、仓库 **5 种**、许愿 5 金币满 2 层必进候选、本系保底 2 层。
  - `roguelikeAttachHelp(panel, topic)`：在面板右上角挂一个圆形「？」按钮（绝对定位，重复渲染自动去重不会叠加）；点击由 `roguelikeShowHelp(topic)` 弹独立浮层（标题 + 分节正文 + 「知道了」，点遮罩也能关）。
  - 挂载点：开局卡组**列表页与详情页**（starter）、**模式入口选择**与**本层失利**（entry / final）、**层间结算**（settlement）、**获取与许愿**（gain）、**丢弃**（discard）、**附魔选种与单个卡种附魔**（enchant）、**终局结算**（final）。
  - 新样式：`.roguelike-help-host / .roguelike-help-btn / .roguelike-help-panel / .roguelike-help-body`。
- **实测**（逐面板点「？」，读浮层标题与分节数）：总览 5 节、层间结算 3 节、获取 4 节、丢弃 1 节、附魔 2 节、终局 2 节、开局卡组 3 节（列表页/详情页都有）；「知道了」正常关闭，按钮不重复叠加。
- **验证**：`rogue_assert.js` 37 条全过（面板类断言 31/33/34 未受影响）；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js`、`play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.80）。

**试炼塔难度阶梯：敌方本体 2n+5 血、初始费用分档（v17.79）**

- **改动**（只动两条常量与开战参数）：
  - **敌方本体生命**：固定 `ROGUELIKE_ENEMY_HP = 7` → 按层 **2n + 5**（`ROGUELIKE_ENEMY_HP_BASE = 5` + `roguelikeEnemyHp(floor)`）。1~8 层 = **7 / 9 / 11 / 13 / 15 / 17 / 19 / 21**。
  - **敌方初始费用**：固定 3 → 按层分档（`ROGUELIKE_ENEMY_MANA_TIERS = [3,3,3,4,4,4,5,5]` + `roguelikeEnemyMana(floor)`）。第 **1~3 层 3 费、4~6 层 4 费、7~8 层 5 费**。
  - `roguelikeBattleSetup` 改用两个 helper 取 `enemyHp` / `enemyMana`；旧常量 `ROGUELIKE_ENEMY_HP` / `ROGUELIKE_ENEMY_MANA` 删除（全项目仅该函数引用）。层数越界时夹到 1~8（floor 0 → 7/3，floor 99 → 21/5）。
- **玩家侧不变**：城池生命仍 10（回血 2/层、金币 8~14 不变）。也就是说后期攻城压力显著上升：第 8 层要打掉 21 点而敌方 5 费起手。
- **实测**：
  - VM 直跑 helper：生命 `7/9/11/13/15/17/19/21`，费用 `3/3/3/4/4/4/5/5`。
  - 真实 `roguelikeBattleSetup`：第 5 层 `enemyHp=15, enemyMana=4`；第 8 层 `enemyHp=21, enemyMana=5`。
  - 浏览器实开：第 5 层 `gameState.players[1]` → `hp=15, maxHp=15, mana=4`，HUD 显示 ❤15 / ◈4；第 8 层 → `hp=21, maxHp=21, mana=5`，HUD ❤21 / ◈5。
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js` 与 `play/index.html`（`?v=` 已递增到 17.79；本次无 CSS 改动）。

**休整回血价格 15 → 9 金币（v17.78）**

- **改动**：结算休整区「恢复 1 点城池生命」由 **15 金币下调到 9 金币**。顺带把价格抽成常量 `ROGUELIKE_REST_HEAL_COST = 9`——原先 15 在按钮文案、余额判断、扣费、toast 四处各写一遍，改价容易漏。
- **实测**（构造第 5 层结算，城池生命 8/10、金币 30）：按钮显示「9 金币 · 恢复 1 点城池生命」；点一次后金币 30→21、生命 8→9，toast「恢复 1 点城池生命：消耗 9 金币，共余 21 金币」，状态行即时刷成「城池生命 9/10 · 💰21」。
- **规格同步**：`肉鸽规格.md` §6 休整区改为「9 金币 +1 血（不限次；v17.78 由 15 金币下调，常量 `ROGUELIKE_REST_HEAL_COST`）」。
- **验证**：`rogue_assert.js` 37 条全过（断言 31 只校验金币文案格式，未受影响）；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js` 与 `play/index.html`（`?v=` 已递增到 17.78；本次无 CSS 改动）。

**结算「休整」区显示背包张数（v17.77）**

- **问题**：结算面板休整区里，仓库标题有「仓库 3/5 种」，背包标题却只有「背包」两个字，看不出背包总量（丢弃/存仓都有 25 张下限，这个数字直接影响能不能操作）。
- **改动**（纯展示）：背包标题改成 `背包 N 张 · M 种`（`roguelikeDeckSize(run.deck)` 与 `run.deck.length`），写入 `renderRest()`——存入/取出后重绘时同步刷新，和仓库标题同一行结构、同一处更新。
- **实测**（构造第 5 层结算面板）：开局 25 张/11 种先垫到 `背包 28 张 · 12 种`；点一次「存入 · 5 金币」后立刻变成 `背包 25 张 · 11 种`，仓库变为 `仓库 1/5 种`。
- **验证**：`rogue_assert.js` 37 条全过；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js` 与 `play/index.html`（`?v=` 已递增到 17.77；本次无 CSS 改动）。

**试炼塔层级角标：标出本层候选数量（v17.76）**

- **背景**：获取面板的候选数量是 **普通层 3 个 / 精英·首领层 4 个**（`const count = marks.elite || marks.boss ? 4 : 3`）。玩家看到 4 个容易以为是 bug（把「结算四选一」或「本系保底 0/2」记混），实际是层级决定的。
- **改动**（纯展示，不动任何规则/数值）：
  - 新增 `roguelikeLayerBadgeHtml(run, offerCount)`，按当前层的 `elite` / `boss` 标记产出角标：`普通层 · 3 选 1` / `🛡 精英层 · 4 选 1` / `👑 首领层 · 4 选 1`（数量优先取 `run.reward.offers.length`，没有候选时按层级兜底）。
  - **获取面板**状态行最前面加这个角标（`本层偏向 / 本系保底 / 金币` 之前）。
  - **结算主面板**状态行同样加角标，并把「获取」按钮标注成 `获取 · N 选 1`；`renderRest()` 重绘状态行时也保留角标。
  - 样式 `.roguelike-layer-badge`（普通灰 / 精英绿 / 首领红），与现有 `rg-coin-chip` 同一处方圆胶囊风格。
- **实测**（fabricate run + 直接开面板读 DOM）：
  - 精英层（第 3 层，4 个候选）：获取面板 `🛡 精英层 · 4 选 1`；结算面板 `🛡 精英层 · 4 选 1` + `获取 · 4 选 1`
  - 首领层（第 8 层）：获取面板 `👑 首领层 · 4 选 1`
  - 普通层（第 1 层，3 个候选）：获取面板 `普通层 · 3 选 1`；结算面板 `普通层 · 3 选 1` + `获取 · 3 选 1`
  - `rogue_assert.js` 37 条全过（面板类断言 31/33/34 未受影响）；`check.ps1` 32 文件 0 失败。
- **部署**：需上传 `play/js/roguelike.js`、`play/css/style.css` 与 `play/index.html`（`?v=` 已递增到 17.76）。

**AI 拿无攻击能力单位空挥、反复重试（v17.75）**

- **现象**：AI 回合时间明显变长，战报里不停出现「XX 无攻击能力」提示；典型是白羊座/机车党/炸弹兵这类 0 攻击、可与敌方重合的单位，站在敌人同格后一直尝试普通攻击。
- **根因**（三层叠加）：
  1. `aiTryAttack` 只在「攻击本体」分支里检查 `hasAttackAbility`，通用分支没有——同格敌人（`dist === 0`）或同列敌人照样进候选，`aiSelectAttackTarget` 也照样返回目标（嘲讽/斩杀线逻辑不看攻击力）。
  2. `performAttack` 在入口用 `hasAttackAbility` 拒绝并弹 toast，**但 `aiTryAttack` 无论结果都 `return true`**，`aiUseUnits` 据此认为「已行动」，于是同一单位被反复重试（`while (acted && iter < 35)`，每轮还有 `aiSleep`）。
  3. 攻击次数没被消耗，所以重试永远有效，最多空转 35 轮。
- **修复**：
  - `aiTryAttack` 开头加 `if (!hasAttackAbility(unit)) return false;`（0 攻卡按规则 8 本就永远没有攻击能力，含加伤 buff）。
  - 4 处「攻击后 `return true`」改为按 `performAttack` / `performMirrorPersonAttack` 的真实返回值（`xxOk !== false`），目标已死/被谄媚/被拦截时不再被误判成已行动。
  - 大师路径 `aiMasterEvaluateAllActions` 生成攻击行动时同样过滤 `hasAttackAbility`，避免评估表里出现无效攻击。
- **验证**：`rogue_assert.js` 新增断言 **37**（白羊座与敌兵同格 → `aiTryAttack` 返回 false、攻击次数 1→1 不变），37 条全过；断言 35/36 未受影响；`node --check`（ai.js / ai-eval.js）与 `check.ps1`（32 文件）全过。
- **部署**：需上传 `play/js/ai.js`、`play/js/ai-eval.js` 与 `play/index.html`（`?v=` 已递增到 17.75）。

**游击兵击杀被复活甲拦截时技能不刷新（v17.74）**

- **现象**：游击兵用「突袭」把敌方打死、敌方触发**复活甲**进入待复活后，本回合技能按钮仍是灰的（按卡面「造成击杀刷新本回合技能次数」应该可以再用）。
- **根因**：`applyDamageWithSource` 的死亡分支里，「复活甲拦截 → 跳过击杀奖励」是一条**提前 return**：
  ```js
  const revivedUnit = gameState.units.find(u => u.id === actualTarget.id);
  if (revivedUnit && revivedUnit.pendingRevive) { lastDamageDealer = null; return; }
  ```
  而游击兵的技能刷新写在这条 return **之后**，于是被一起吞掉（v17.50 修的是「声明式技能收尾把刷新覆盖回去」，与这次是两条独立路径）。猫九命/凤凰涅槃走的是「移除后新建单位」路径，不受影响，只有复活甲的 `pendingRevive` 会被这条 return 拦下。
- **修复**：把游击兵刷新抽成 `refreshGuerrillaKillSkill(source)` 单一入口，在「复活甲待复活」分支 return 前也调用一次。**只刷技能次数**，赏金/连杀/助攻等击杀奖励仍按原规则不结算（`resolveKillRewards` 依旧跳过），复活甲本身的优先权不变。
- **验证**：`rogue_assert.js` 新增断言 **36**（游击兵 + 穿复活甲的 1 血敌人，走真实 `startDeclarativeSkill` + `handleDeclarativeGrid` 路径）：输出 `击杀后技能已用=false, 敌人待复活=true, 仍在场=true`，36 条全过；`node --check` 与 `check.ps1`（32 文件）全过。
- **部署**：需上传 `play/js/battle-engine.js` 与 `play/index.html`（`?v=` 已递增到 17.74）。

**新手教程左上角模式标注纠正（v17.73）**

- **现象**：进新手教程后，宽屏左侧的模式标注显示成「全卡池对战」，而不是「新手教程」。
- **根因**：`startBeginnerTutorial()` 为跑「全卡池演示对局」把 `gameMode` 设成了 `'full'`；而模式标注读的是 `gameState.mode || gameMode`（`ui.js` renderUI 里那段），于是取到了 `full`。
- **修复**：模式标注改为以「教程是否进行中」优先——`tutorialState.active` 为真时固定取 `tutorial`，其余模式判定完全不变；只改 `ui.js` 里 mode 标注这一处，不动教程流程、不改 `gameMode` 本身（其余仍依赖 `full` 的逻辑不受影响）。
- **实测**（1699×901 宽屏，逐模式切换读取 `#sideModeText`）：`full`→「全卡池对战」、`ai`→「人机对战」、`roguelike`→「试炼塔」、教程进行中（`gameMode` 仍为 `full`、`gameState.mode` 为 `null`）→「新手教程」。
- **部署**：需上传 `play/js/ui.js` 与 `play/index.html`（`?v=` 已递增到 17.73）。

**手机「桌面网站」模式改为与电脑完全一致（v17.72）**

- **问题**：v17.70 给 `html.mobile-desktop` 另做了一套「紧凑两栏」布局（手牌 54~72px、棋格 88~132px、日志固定 150px、按钮 36px、容器列宽 1.06fr/1fr），手机桌面模式和电脑不是同一套样式；实际在手机上还出现「顶部一大条空白 + 棋盘下方一大片空棕色 + 日志被拉长」，玩家要求「和电脑 UI 完全一致」。
- **改动**：
  - **删掉** v17.70 的全部紧凑覆盖，以及 `index.html` 里那段「触屏 + UA + 屏宽」打 `mobile-desktop` 标记的内联脚本；手机桌面模式与电脑走同一套样式（布局列宽、棋格 165px、手牌、字号、日志全部不再分叉）。
  - 只补一条兜底（放在 `style.css` **文件最后**）：`@media (min-width: 769px) and (max-aspect-ratio: 4/5) { .game-container { min-height: 0; } }`。
- **为什么需要这条兜底**：手机请求桌面站时布局视口约 980~1280 宽、2000+ 高；桌面规则 `min-height: calc(100dvh - 16px)` 会把 `.game-container` 拉到这个「假想高度」，再被 grid 的 `align-content: stretch` 摊到头部行与棋盘行上——顶部空白把 HUD 垂直居中、棋盘被拉成 1400px 的空棕色长条、日志拉到 900+。只取消这一条拉伸，其余全部保持桌面值。正常电脑窗口是横向的（1220×903 纵横比 1.35），不会命中。
- **实测（iframe 模拟视口，同一份样式）**：
  - 980×2100（手机桌面模式）：容器 964×968、header 55、棋盘 471×863、`grid` 5×165=846、日志 380；改前为容器 964×2084、header 613、棋盘 471×1422、日志 939。
  - 1220×903（电脑）：容器 1204×968、header 55、棋盘 595×863、`grid` 846、日志 411，`min-height` 仍由 `100dvh` 规则给出（886.96），口径未变。
- **部署**：需同时上传 `play/index.html` 与 `play/css/style.css`（`?v=` 已递增到 17.72）。

**试炼塔防守型初始卡组调优（v17.71）**

- **问题**：防守型 11 种里有 5 种 0 伤害（守卫 / 显眼包 / 稻草人 / 牧师 / 护援兵），25 张里 12 张（48%）打不出伤害；面板 `总生命 109 · 总攻击 20`，是三套里攻击最低、总费用最高（43）的一套。第 3 层起的敌方弩手（5 伤）、第 5 层起的敌方重斧兵（10 血 8 伤）只能靠 1 点伤害的单位硬啃，30 大回合限时内常常打不动敌城。
- **改动**（只动数据、不动结构：`ROGUELIKE_STARTER_DECKS[1]` + 防守型亲和度表；仍是 5 种 3 级×3 + 4 种 2 级×2 + 2 种 1 级×1 = 25 张 / 11 种）：
  - 2 级：护援兵 → **斧兵**（5 伤 5 血 2 费，与护援兵同费同血，**总血量不变**；两击杀敌方重斧兵、一击杀弩手）
  - 2 级：反击兵 → **大力士**（1 费 2 伤，全池最便宜的伤害单位；摔投可把敌方重斧兵/弩手推回后排）
  - 1 级：蔷薇 → **三刀**（每回合 3 次 ×2 = 6 点，面板只显示 2；拆城同样吃 3 次攻击）
  - 亲和度表补 `axeman` / `hercules` / `tripleBlade`，否则许愿与本系保底抽不到它们
- **结果**：`总生命 109 → 106`、`总攻击 20 → 33`、`总费用 43 → 41`（均费 1.72 → 1.64）、有伤害的种 6 → 7、零伤害牌 12 → 10 张；四层承伤网（守卫/盾兵/显眼包/稻草人）、牧师治疗、重斧兵终结全部保留。
- **未采纳**：弩手（3 张会把总攻推到 42、压过进攻型，且同为蓄力、打城必须站城下）；双剑 / 琴魔 / 色欲者（3~4 伤但 1 血，被敌方弩手一枪就没）；双刀（2 次×1，被银运完爆）；狂战士 / 射手座（1 血站不住）；爱妃 / 鼓手（是伤害乘算器不是伤害单位，换了面板总攻反而降）。
- **实测**：`node --check play/js/roguelike.js` 通过；VM 加载 `cards.js` + `roguelike.js` 原始输出 `kinds = 11 | cards = 25 | life = 106 | dmg = 33 | cost = 41 | avgCost = 1.64`、`grade-bucket mismatch = none`、`affinity missing = none`；卡组详情页摘要「25 张 · 11 种 · 总生命 106 · 总攻击 33」；`check.ps1` 与 `rogue_assert.js` 结果见《试炼塔进度》v17.71 条目。
- 旧档不受影响（存档只存卡种列表，卡牌本身未改）；无卡牌数值改动，`CARD_LAST_CHANGED` 不变；入口 33 处 `?v=` 同步至 17.71。

**手机「桌面网站」模式的界面适配（v17.70）**

- **问题**：手机浏览器切到「桌面网站」后，布局视口通常变成 980~1280px，媒体查询按桌面布局走：棋盘格子高瘦、右侧面板被挤窄、
  触控目标偏小，且桌面规则里的 `min-height: calc(100dvh - 16px)` 会让棋盘/日志把页面拉得很长、留下一大片空区。
- **判定**（内联脚本，无新增文件）：
  - 触屏（`pointer: coarse` 或 `hover: none`）；
  - 且视口宽度 > 768（真正的小屏仍走原有移动布局）；
  - 且（物理屏幕短边 ≤ 900 **或** UA 仍是移动端）——桌面模式会换桌面 UA，所以不能只靠 UA。
  - 命中后给 `<html>` 加 `.mobile-desktop`，样式表里单独一套规则；旋转屏幕/改变窗口会重新判定。
- **紧凑两栏布局**：
  - 容器 `min-height: 0`、`max-width: 100%`、内边距 10px，消除 `100dvh` 造成的大片空白；
  - 棋盘行高改为 `clamp(88px, 11.5vw, 132px)`，格子不再高瘦；单位在格内自适应；
  - 手牌卡宽 `clamp(54px, 5.9vw, 72px)` 且 `min-width: 0`，**6 张一排**不再换行；
  - 日志固定 150px、右侧面板间距收紧、按钮最小高度 36px（触控更好点）；
  - 隐藏左右留白装饰（`side-deco`）；
  - 宽度 ≤900px 时进一步退化成单列。
- **实测（iframe 模拟桌面模式视口）**：
  - 980px：容器 968、棋盘 481、右栏 454、格子 151×113、6 张手牌一排、无横向滚动；
  - 1200px：容器 1188、棋盘 594、右栏 561、格子 189×132、6 张手牌一排（74px/张）、无横向滚动。

**联机「等待玩家选择」异步白名单收口（v17.69）**

- **问题**：联机时客机发起的选目标/选格，若主机快照带了 `hm=true`，客机的点击会被统一拦截吞掉。
  此前只有「技能选目标」有例外、巫师转嫁/装备穿戴有各自的特判，**影舞姬滑步、镜中人攻击、双剑选格**没有，
  点格子/点取消都发不出去，主机端会一直等待（表现为双端卡住）。
- **修复**：新增 `NETWORK_PENDING_ACTIONS` 白名单，按 7 种等待状态列出可用指令：
  - 技能目标：cellClick / unitClick / confirmSkill / cancelSkill
  - 影舞姬滑步：cellClick / skipGlide
  - 镜中人攻击：cellClick / cancelMirrorAttack
  - 双剑选格：cellClick / unitClick / cancelDualswordAttack
  - 装备穿戴：unitClick / cancelEquip
  - 巫师转嫁：unitClick / cancelWizardTransfer
  - 猎人秒杀：unitClick / cancelHunterExecute
- **客机侧** `networkForward`：处于等待选择时，只转发白名单指令，其余（结束回合/弃牌/爆牌/商店等）直接忽略，不再被 `hm` 快照卡死。
- **主机侧** `networkHandleActionInner`：同一张白名单校验，等待选择期间只处理必要指令，并发操作一律忽略。
- 保留原有兜底：远程提示 40s 超时、断线 `abortWizardTransfer`/`abortHunterExecute`、`hm` 快照同步等待状态。
- **实测（模拟主客机两端）**：7 种状态逐一验证——白名单指令全部能发出、取消能发出；结束回合/弃牌/爆牌/商店全部被拦。
  主机侧：滑步等待时结束回合被忽略、`skipGlide` 生效；装备等待时结束回合被忽略、点单位能正常穿戴；猎人等待时结束回合被忽略。

**修复选目标期间仍能打开装备商店等并发入口（v17.68）**

- **现象**：猎人亡语「点棋盘选秒杀目标」期间，右侧「⚔️ 装备商店」还能打开并购买，导致两套 pending 态并存。
- **根因**：各入口只零散挡了部分状态（如商店只挡了巫师转嫁、结束回合只挡了猎人），7 个「等待玩家选择」状态没有统一口径。
- **修复**：新增统一状态查询与拦截——
  - `getPendingChoiceState()`：技能选目标 / 影舞姬滑步 / 镜中人攻击 / 双剑选格 / 装备穿戴 / 巫师转嫁 / 猎人秒杀，任一存在即返回状态名；
  - `blockIfPendingChoice(label)`：提示「⏳ 正在等待「X」，请先完成或取消」并返回 true。
- **接入的位置**（不再漏）：
  - 装备商店按钮；`openEquipmentShop()`；`buyEquipment()`（含联机 `equipBuy` 重放）；
  - 结束回合；
  - 手牌点击 / 「弃」按钮 / 无中生有 / 鼠疫按钮；
  - 技能按钮（技能1、技能2）、镜中人攻击/换位、绫罗回身、装备主动技能；
  - `useSelectedUnitSkill()` 入口兜底（AI 之外的人类操作）；
  - `renderUI`：这 7 个状态下一律不渲染选中单位的技能/爆牌/装备按钮。
- 保留可用：点棋盘格子/单位完成选择、取消/确认按钮、ESC —— 与各状态原有交互一致。
- **实测**：7 个状态逐一开启后点「装备商店」均不打开、点「结束回合」均不推进；装备穿戴中点单位仍能正常穿装备；无 pending 时商店/结束回合正常；肉鸽断言 35 条全过。

**修管理员接口 403 控制台刷红错（v17.67）**

- **现象**：控制台出现 `Failed to load resource: 403` + `admin-api error: /admin_stats.php Error: HTTP 403` 整段红色堆栈，看起来像崩溃。
- **原因**：管理员面板的概览会请求 `/api/admin_stats.php`；本地/旧会话没有有效的管理员会话 token（或服务端会话已过期），接口返回 403，而 `adminApiFetch` 把所有失败都当异常 `console.error`。
- **修复**：
  - `adminApiFetch` 区分「未验证/会话过期（401/403）」与真实错误：前者只 `console.warn` 一次并置 `window.__adminAuthFailed`，不再打红色错误堆栈；
  - 管理面板概览在**没有会话 token 时直接不发请求**，显示「🔒 管理员会话已失效，请关闭面板后重新验证管理员身份」；
  - 概览加载失败的提示按原因区分：未验证 → 「🔒 管理员未验证或会话已过期，请重新验证」，其他 → 「❌ 加载失败」；
  - 管理面板按钮与 `openAdminPanel()` 都要求存在有效会话 token（旧会话下不再显示按钮/不再打开注定 403 的面板），重新验证后 `dev-auth` 会刷新按钮。
- 实测：模拟 403 → 返回 null、`console.error` 0 条、`console.warn` 1 条；无 token 时打开面板 **fetch 次数 0** 且显示提示；有 token 时按钮恢复。

**猎人亡语秒杀：先确认，再在棋盘上点选目标（v17.66）**

- **旧交互**：一次性弹出列表（`1. 士兵 2. 守卫 3. 不杀`），手滑容易选错。
- **新交互**：
  1. 先弹确认框：`猎人亡语：是否发动秒杀？（确定后点击棋盘上高亮的敌人）`；
  2. 确定后**关闭弹窗**，同列可秒杀的敌人**红色脉冲高亮**，直接点棋盘上的单位；
  3. `ESC` / 左下「不杀（取消秒杀）」按钮 / 点非法单位（只提示不取消）都按规则处理。
- **AI 猎手**：保持自动决策（是否发动 + 选谁），不打扰玩家。
- **联机**：决策方在远程时保留列表弹窗（跨端不能代替对方点棋盘）；本地/主机决策走棋盘点击，快照 `hm` 已含该等待态，对方端禁止抢点。
- **异步加固**（本轮重点）：
  - 确认框可被 `resetGame`/断线中止（关闭并解析为「不杀」），不会残留弹窗或把死亡链挂死；
  - 点选单例：极端情况多只猎手连续死亡时，旧的等待先按「不杀」收尾；
  - **代次守卫**：确认/点选期间对局被重开，解析后直接退出，不再继续执行旧目标；
  - 等待期间目标已离场则跳过秒杀并写日志；
  - 等待期间屏蔽点格子/选手牌/结束回合/快捷键（ESC 取消除外），AI 回合也能正常弹给玩家（`forceShow`）。
- 实测：确认→点杀、取消按钮、确认框取消、非法点击、ESC、Enter、AI 自动、重开对局（确认中/点选中）全部通过；肉鸽断言 35 条全过。

**弃牌/爆牌二次确认 + 本局不再提示（v17.65）**

- 手牌上的「弃」按钮、选中单位的「💥 爆牌」按钮、`Alt+Q` 快捷键（含联机客机转发给主机之前）都会先弹确认：
  - `确定弃掉「剑客」？` / `确定爆牌移除「剑客」？`
  - 勾选框 **本局不再提示**：勾上并确定后，本局同类操作不再弹窗（弃牌和爆牌分别记忆）。
- 取消不做任何改动；确认后才真正弃牌/爆牌。
- 「本局」随 `resetGame` 重置，不会影响下一局；新手教程的原有禁用/拦截逻辑保持不变。
- 实测：首次弃牌弹窗 → 取消手牌数不变；勾选后再弃不再弹窗；爆牌确认后单位移除；重开局后确认恢复。

**宽屏左右带字：海报风标题 + 去掉重复英文（v17.64）**

参考「左右带字」的封面排版：
- **左侧上方**：模式标注放大到 **34px**（层数 16px 小字），不再局促。
- **左侧下方**：整块 `DARK AGE SAGA` 旋转竖排（40px，金色渐变 + 深色描边 + 光晕），旁边一条 `MEDIEVAL TACTICS` 小字，像海报侧边英文主标题。
- **右侧下方**：「黑暗中世纪」42px 竖排，两侧加**细金线画框**，更像 logo 锁定组合；**删掉原来重复的 `DARK AGE SAGA` 副标**（左侧已有）。
- 自适应：宽 ≤1680px 或高 ≤560px 整体隐藏；高度 ≤820px 时单独省略左侧英文块，避免被裁切。

**修复宽屏模式标注初始误显与右侧标题发暗（v17.63）**

- 模式选择前隐藏左侧标注；选定模式后按实际游戏模式显示名称。
- 右侧标题取消字体描边与渐变裁切填充，改用不透明亮金字面并保留轻微柔光。
- `play/index.html` 的 33 处缓存版本统一升至 17.63。

**宽屏两侧留白装饰可读性优化（v17.60）**

- 左侧模式字放大至 26px 并拉开字距；试炼塔层数改为小字号次要信息。
- 右侧「黑暗中世纪」放大至 40px，增强金色明暗对比、深色描边与阴影；英文副标适度提亮。
- 保持固定定位、不可点击及空间不足时隐藏；`play/index.html` 的 33 处 `?v=` 统一升至 17.60。

**宽屏两侧留白装饰：模式标注 + 游戏中英文艺术字（v17.59）**

- 宽屏下游戏容器居中，左右留出黑边。现在利用这两块空白：
  - **左侧上方**：竖排模式标注 `试炼塔 · 第 4 层`（也支持 人机对战 / 远程联机 / 单人无限 / 新手教程 / 全卡池对战），金色细字 + 上方装饰线。
  - **右侧下方**：竖排艺术字 **「黑暗中世纪」**——楷/宋字体栈、金色渐变填充、深色描边 + 光晕，下方配 `DARK AGE SAGA` 小字与 ✦ 装饰线。
- 定位用 `position: fixed` + `calc(50vw - 720px - …)` 贴着容器边缘走，`pointer-events: none` 不挡点击。
- **留白不足时省略**：`@media (max-width: 1680px), (max-height: 560px)` 时整体隐藏（手机/平板/小窗不占位置，也不破坏布局）。
- 模式标注由 `renderUI` 按 `gameState.mode`（试炼塔额外带当前层数）实时更新。
- 实测（1699×901）：容器 130–1570，左标注 68–99、右标题 1603–1672，均不重叠；断言 35 条全过。

**修试炼塔结束叠出两个模式选择页（v17.58）**

- **现象**：试炼塔结束（登顶/失败）点「返回模式选择」后，会同时出现 **两个模式选择页**，点掉一个还有一个。
- **根因**：两条路径各调了一次 `startGame()`——
  1. 结束面板「返回模式选择」按钮里 `setTimeout(() => startGame({skipAuth:true}), 0)`；
  2. `roguelikeFinishBattle` 的收尾里 `if (!await roguelikeContinue()) await startGame(...)`。
  两个 `startGame` 各自跑模式选择循环，各建一个 `.mode-select-overlay`。
- **修复**：
  - 结束面板按钮只做「关闭面板 + resolve」，回模式选择交给调用方统一处理（`roguelikeContinue()` 返回 false 的那一处）；
  - `main.js` 的 `startGame` 加**单飞守卫**：已在运行就忽略重复调用（`console.warn` 一条），以后任何路径再撞车也不会叠页。
- **实测**：结束路径 `.mode-select-overlay` 数量 **1**；战斗内「重新开局」退出 **1**；在模式选择点「全卡池模式」能正常开局（守卫已释放）；断言 35 条全过。

**退出试炼塔确认文案写清复活代价（v17.57）**

- 原文案「回到模式选择？再次进入将从本层开局继续。」只说了会回来，**没说代价**。
- 现在按复活次数分两种：
  - 有复活：「退出将消耗一次复活（剩余 N 次），再次进入将从该层重新开局。」
  - 无复活：「退出将直接结束本次试炼（复活次数已用完）。」
- 与 `roguelikeAbandonBattle()` 的实际行为一致（`revives>0` → retry 并扣 1；否则 lost 进入结算），不会再出现「以为能继续、其实直接结束」的误解。

**悬停提示/高亮加过渡动画（v17.56）**

**一、悬停提示（`.tooltip`）**
- 原来 `showTooltip` 直接 `display:block`、隐藏直接 `display:none`，出现/消失都是「啪」一下。
- 现在：**0.14s 淡入 + 上浮**（`translateY(6px) scale(0.97)` → `0 / 1`），淡出同样 0.14s，**180ms 后才真正 `display:none`**，不会打断动画。
- 新增 `hideTooltip()` 统一收口：自动隐藏定时器、鼠标移出、点击、滚动全部走它。
- 快速「显示→隐藏→再显示」有守卫：旧的隐藏定时器不会把新提示藏掉。
- 附带 `aria-hidden` 状态与 `prefers-reduced-motion: reduce` 关闭动画。

**二、覆盖面（不遗漏）**
- 全站悬停提示只有一条通路：`[title]` / `[data-tip]` 委托 → `showTooltip`。卡牌、单位状态图标、附魔角标、按钮、图鉴详情 ✕、装备等全部走它，动画一次覆盖。
- 另外补齐 5 处「悬停高亮」的过渡：装备商店选项、单位选择列表项、预选按钮（`prepick-btn`）、机制说明按钮（filter 高亮）、开局卡组卡片（上浮）。
- 审计了全部 59 条 `:hover` 规则：凡是改 `opacity/transform/visibility/display/filter` 的规则现在都有过渡（`button` 基础规则本来就有 0.12s 过渡）。

**三、实测**
- 计算样式：`transition-property: opacity, transform`、`0.14s`；`getAnimations()` 返回两条 `CSSTransition` 运行中。
- 显示后 60ms 透明度 **0.66**、280ms **1**；隐藏后 30ms 仍在 0.81 过渡中，约 180ms 后 `display:none`。

**结算界面卡组展示规整化（v17.55）**

- **试炼塔结束面板**：原来是一整段 `名称 ×N · 附魔；名称 ×N · 附魔…` 的文字流，现在改为
  **按「3 级 / 2 级 / 1 级」分组的芯片网格**，每个种一张芯片（名称 ×张数 + 附魔档位色标：高/中/低），
  组头显示「N 张 / M 种」；顶部一行统计条：`到达第 N 层 · 卡组 N 张 · 剩余金币 N · 获取 N · 丢弃 N · 附魔 N · 刷新花费 N`。
- **结算主面板「背包 / 仓库」**：每行改成三列对齐 —— `名称 ×N ｜ 附魔档位 chip ｜ 存入/取出按钮`；
  物品编号 `#serial` 不再显示（保留在悬停 title 里），长列表不再参差。
- 附魔档位统一配色：低级绿、中级黄、高级红（芯片 + 结算行同一套 class）。
- 实测：结束面板宽度 621px、芯片 11 个、分组「3 级 15 张/5 种」「2 级 8 张/4 种」「1 级 2 张/2 种」；
  结算行三列对齐（`守卫 ×3 ｜ 低 ｜ 存入 · 5 金币`）。

**试炼塔浮窗宽度分级（v17.54）**

- 之前所有试炼塔浮窗都用宽面板（960px），只有两三个按钮的「试炼塔：新游戏/继续游戏/退出」也铺满整屏。
- 现在分三档：
  - **520px** `roguelike-dialog`：纯选项/确认类（试炼塔入口、覆盖进度确认、存档选择、最终结算的返回等）
  - **640px** `roguelike-sheet`：列表/详情类（丢弃选种、附魔选种、附魔详情、试炼塔结束结算）
  - **560px** `roguelike-compact`：卡牌获取面板（上一版已做）
  - **960px**：结算主面板（保留，休整区「背包 | 仓库」两栏需要宽度）
- 共享面板（`roguelikePanelHost`）在进入结算时重新设置宽度类，子面板关闭时清掉自己的类，切换不再残留。
- 实测宽度：入口 519 / 最终结算 639 / 丢弃 640 / 获取 560 / 结算主面板 959。
- 已覆盖 39 号发布文件夹（仅覆盖已有文件，未新增）。

**顶部 HUD 改版：血条 + 费用条（v17.53）**

- **生命**：`❤ 10` 文字改为红色渐变量条 + 右侧数字。
- **费用**：`◈ 3/15` 改为 **15 格分段量条** + `x/15`，一眼能数出还差几费（蓝方蓝条、红方紫条）。
- **手牌数**：`▤ 3/6` 删除，不再显示。
- **窄屏适配（≤768px）**：玩家卡改为「名称居中 / 血条满宽 / 费条满宽」三行，条子与数字左右对齐，修掉之前自动换行导致的错位；
  桌面端仍是「图标 → 条 → 数字」单行（条宽 72px、高 9px，手机 7px）。
- 实现：`index.html` 结构、`ui.js` 每次 `renderUI` 写条宽（0.28s 过渡）、`style.css` 新增 `.stat-bar/.stat-fill/.hp-fill/.mana-fill` 与窄屏规则。
- 已覆盖到 `D:\桌面\DAS\正式版本\1.01\39Dark Age Saga试炼塔模式`（仅覆盖已存在的 3 个文件，未引入新文件；旧版备份在 39 文件夹外）。

**修技能选目标：点无效处不取消 + 提示写战报刷屏（v17.52）**

- **问题一：点无效处不取消技能**
  - 单体 / 多选 / 两步类技能（催眠、弱化、换位、拉人等）进入选目标后，点在「没有任何单位的格子」上只会弹提示，技能一直挂着，必须再点一次右下角取消。
  - 现在：点空格 = **直接取消技能**（走 `cancelPendingInteraction`，退还本回合技能次数），和点棋盘外空白、ESC 的行为一致。
- **问题二：提示写进战报，取消后留着，反复进出刷屏**
  - 进入选目标时「请点击棋盘上一个格子 / 请点击一个敌方单位 / 请点击第一个友方单位 / 请选择友方单位（可多选）…」全部走 `addLog` 写进战斗日志；取消后这些行不会消失，反复进出同一技能就会刷屏（`addLog` 上限 300 条也会被挤占）。
  - 现在：这 7 处提示全部改 `showLocalToast`（本地飘字），战报只保留真实行动。
- **保留的行为**：选格类技能（游击兵突袭、雷兵埋雷、纱琳定身等）点无效格仍提示「距离/条件不符」**可继续重选** —— 位置误点不该直接退技能；点棋盘外空白 / ESC / 取消按钮 依然取消。
- **验证**（浏览器实测）：进入技能后战报 0 条；点空格 → 技能退出且 `skillUsedThisTurn=false`；点敌方 → 正常结算（催眠眩晕 2 回合、战报 1 条真实行动）；选格技能点无效格仍可重选、点空白取消。

**获取候选：本系亲和 + 保底 + 5 金币许愿（v17.51）**

**一、候选会认卡组了**

- 每套开局卡组有一张**亲和度表**（22 张「这套用得上」的卡，不是给卡打唯一标签）。
- 权重：本系卡 **×2.5**、许愿卡 **×6**，其余按稀有度。
- 实测（300 个种子）：候选里本系占比从 **20.5% → 40%**，**88% 的层至少出现 1 张本系**。

**二、本系保底**

- 连续 **2 层**候选里没有本系卡 → 下一层**第一张强制本系**（自然情况下很少触发，实测 700 层只触发 13 次，纯兜底）。
- 获取面板顶部实时显示：`本层偏向：进攻型 · 本系保底 1/2`。

**三、许愿（5 金币 · 单槽 · 获得前不可改）**

- 获取面板底部「许愿 · 5 金币」→ 打开卡池（可搜索，114 张）→ 点一张即许愿。
- 许愿卡权重 ×6；**许愿后第 3 层起必进候选**（不靠保底时每层约 16.5% 出现）。
- 许愿后按钮变「已许愿（获得后解锁）」，**获得该卡前不能更改**；拿到后自动解锁。
- 候选里的许愿卡带 `★` 前缀，本系卡标 `本系`。

**四、界面**

- 获取面板从 720px 收窄到 **560px**，不再左右拉太长。
- 许愿按钮放在「返回」左边，两个按钮同一行。

**五、存档 v6**

- 新增 `starter` / `wish` / `wishFloor` / `pity` 四个字段；旧 v3/v4/v5 存档读入时自动迁移（starter 按卡组重合度推断）。
- `api/roguelike_save.php` 同步 v6：starter 0~2、wish 必须是合法且非功能牌、wishFloor 与 wish 一致、pity 0~9；PHP 契约测试 **23/23**。
- ⚠️ 部署时必须同时上传新的 `api/roguelike_save.php`，否则新客户端存档会被旧服务端判为格式不符。

**修复游击兵突袭击杀后技能不刷新（v17.50）**

- **现象**：游击兵用「突袭」打死敌人后，本回合技能仍是灰的（按卡面「造成击杀刷新本回合技能次数」应可再用）。
- **根因**：执行顺序互相覆盖 —— `startDeclarativeSkill` 先把 `skillUsedThisTurn` 置 true；突袭伤害击杀时 `battle-engine` 置 false（刷新）；但 `finishDeclarativeSkill` 收尾又无条件置 true，把刷新吞掉。
- **修复**：
  - `battle-engine` 击杀刷新时额外写 `_skillKillRefresh` 标记（只在「本次施法过程中发生击杀」时保留）；
  - `skill-effects` 新增 `applyDeclarativeSkillLock()` 统一处理「本回合已用」标记：有击杀标记 → 保留可再用并清标记；否则锁住；
  - 技能起手清掉上一段（如普攻击杀）遗留的标记，回合开始统一重置。
- **验证**：断言 35 走真实路径（`startDeclarativeSkill` + `handleDeclarativeGrid`）：突袭击杀 → `skillUsedThisTurn=false`（可继续突袭）；下一次突袭无击杀 → `true`（锁住）。35 条断言全过。

**开局卡组详情页（v17.49）**

- 选择开局卡组后不再直接进第 1 层：先打开 **卡组详情**，确认后才开局。
- 详情页内容：`25 张 · 11 种 · 总生命 · 总攻击` 摘要条，按「3 级 / 2 级 / 1 级」分组，逐张列出
  **名称×张数 · 费用 · 生命 · 物伤/法伤 · 射程 · 机制摘要**（11 行，桌面一屏可见）。
- 底部按钮：**返回重选**（回到三套列表） / **确认进入第 1 层**。
- 面板桌面端加宽到 920px，窄屏自动变单列；长说明仍可滚动。
- 断言 34 覆盖：详情 11 行、摘要含「25 张」、返回后仍有 3 套、确认返回正确索引。

**三套初始卡组重做（v17.48）**

三套开局卡组按「有特性、适当偏科、不极端」重做，结构保持 **5 种 3 级×3 + 4 种 2 级×2 + 2 种 1 级×1 = 25 张 / 11 种**：

| 卡组 | 3 级（×3） | 2 级（×2） | 1 级（×1） | 特性 | 短板 |
|---|---|---|---|---|---|
| 进攻型 | 士兵、守卫、弓箭手、旋斧人、狂战士 | 斧兵、双刀、追刃、游击兵 | 火神、鞑靼 | 人海铺场 + 远程/AOE 压制，1 费占 60% | 无治疗、无双大肉（最高 5 血） |
| 防守型 | 守卫、盾兵、显眼包、弓箭手、剑客 | 稻草人、牧师、反击兵、护援兵 | 重斧兵、蔷薇 | 四层承伤网 + 治疗续航 + 重斧兵终结，总血 109 | 总攻 20，没有真伤/AOE 爆发 |
| 控场型 | 巨蟹座、水瓶座、天蝎座、风兵、催眠师 | 麻木者、护援兵、塞壬、标枪手 | 纱琳、骑士 | 眩晕/定身/免伤/位移 + 骑士点杀，血 75 | 仍怕铺场，缺 AOE |

- 三套的 3 级/2 级/1 级比例与旧版一致，旧存档继续可用（存档只记卡种）。
- 进攻型用 守卫、防守型用 弓箭手/剑客、控场型用 护援兵/标枪手，属于给偏科留出路的「越界补位」，不是分类错误。

**背包面板显示金币（v17.47）**

- 试炼塔「🎒 背包」面板的摘要行由「背包 N 张 / M 种」改为 **「背包 N 张 / M 种 · 💰 X 金币」**，随时能看余额规划花费。
- 金币纳入 `lastInventoryKey`：面板打开期间余额变化也会触发重绘（正常结算界面会盖住背包按钮，属于兜底）。
- 普通对战（非试炼塔）的「📚 卡池」不显示金币，保持原样。
- 断言 33 覆盖（摘要含 💰 37 金币）。

**金币提示改为 toast 报「消耗/获得 + 共余」（v17.46）**

- 金币 chip 只显示当前余额（去掉 `+N/-N` 上标与闪绿闪红），数值随操作即时刷新。
- 新增 `roguelikeGoldText(delta, coins)`：花钱/进钱统一播报 **「消耗 5 金币，共余 20 金币」** / **「获得 8 金币，共余 28 金币」**。
  - 休息回血：`恢复 1 点城池生命：消耗 15 金币，共余 N 金币`
  - 仓库存入/取出：`存入 士兵：消耗 5 金币，共余 N 金币` / `取出 士兵：消耗 2 金币，共余 N 金币`
  - 候选刷新：`刷新候选：消耗 3 金币，共余 N 金币`；附魔刷新：`刷新附魔：消耗 N 金币，共余 M 金币`
  - 额外金币：`获得 12 金币，共余 32 金币`；丢弃：`丢弃 猎人（3 张）：消耗 2 金币，共余 6 金币`（免费则「免费，共余 N 金币」）
- 断言 31 改为校验 chip 只含余额 + 三种文案格式。

**金币显示强化 + 丢弃界面可连续丢弃（v17.45）**

- 结算顶栏金币改为 `💰 <b>余额</b>` 的胶囊 chip（数字放大、金色），余额变化时旁边冒出 `+N` / `-N`（绿涨红跌）并让 chip 闪一下；增量在 1.5s 内复用，避免同一帧的第二次重绘把它冲掉。
- 所有花钱/进钱操作的提示统一 `💰` 前缀：休息回血 `-15`、仓库存入 `-5` / 取出 `-2`、候选刷新 `-3`、附魔刷新 `-N`、额外金币 `+N`、丢弃 `-N`（首丢 `0`）。
- 丢弃界面不再「丢一次弹回结算」：面板内直接执行 `roguelikeDiscardKind` 并原地重绘，可连续丢弃，每次重绘同步更新费用（0→2→3→4…）、背包张数与金币余额；点「返回结算」才回上一级。
- 断言 31（金币 chip 增减）、32（丢弃后仍在丢弃界面）覆盖；`rogueAssertAll` 改为 async 以支持 DOM 用例。

**背包张数下限 25（v17.44）**

- 新增 `ROGUELIKE_MIN_DECK_CARDS = 25`：**丢弃**（删该种全部张数）与**存入仓库**（移走整种）都会先算操作后的背包张数，低于 25 直接拒绝（`min-cards`）。
- 结算面板「丢弃」按钮、丢弃选种面板、休整「存入」按钮同步置灰并提示「背包至少保留 25 张牌」；旧接口 `roguelikeApplyReward('remove')` 同样守这条线。
- 开局正好 25 张，所以必须先靠「获取」攒出余量，才能丢弃/存仓 —— 这是本规则的设计后果，若要放宽改 `ROGUELIKE_MIN_DECK_CARDS` 一处即可。
- 历史存档不回补、存档校验仍只要求背包非空（≥1 个卡种），避免旧档直接作废。
- 断言 30 覆盖边界（25 张时丢弃/存仓被拒，28 张时各减 3 张后停在 25）。

**通关金币回调到 8~14（v17.43）**

- v17.40 把通关金币从 10~20 砍到 4~8，实测偏紧；本版回调为 **8~14**（`roguelikeClearCoins` = `8 + 派生值 % 7`），四选一的「额外金币」仍为 8~12 不变。
- 规格 §4/§7、断言 26（区间 8~14 且必须取到两端）同步。

**费用-1 可压到 0 费（v17.42）**

- 修复「1 费单位附到费用-1 仍是 1 费」：`expandDeck` 与 `roguelikeAffixedCard` 的费用下限由 `Math.max(1, …)` 改为 `Math.max(0, …)`，1 费卡附魔后为 **0 费**，2/3 费卡正常各减 1。
- 人类出牌路径本就按 `Math.max(0, cost + 国王征税)` 结算，0 费卡在 0 费时可直接打出；卡面费用徽章显示 0。
- 断言 10 改为「费用-1 不出现负数」，新增断言 29 覆盖 1 费→0 费、3 费→2 费与详情面板显示。

**治疗单位不再单独前冲（v17.41）**

- 排查「敌方 AI 牧师不回血」：`priestAuraHeal` 本身对双方都生效（3×3 含斜角、上限/禁疗/麻木者/自己/敌方/镜像均正确排除），实机验证红蓝双方都能治疗。真正的问题是 **AI 的走位**：`aiTryMove` 对所有单位一律「向前一格」，牧师/中医 0 伤害不能攻击，却会一路走到敌方城下，治疗范围内早已没有友方。
- 新增 `aiHealerShouldAdvance(unit, side)`：治疗单位（牧师/中医）只有在「前进后仍能罩住友方」或「能更靠近友方」时才前进，否则原地待命；无友方时也不单独前压。`aiTryMove` 在计算前进前先走这个判断。
- 断言新增 27（牧师治疗双方通用 + 3×3/禁疗/麻木者/敌方/自己不治疗）、28（治疗单位前进规则）。

**结算规则放宽 + 通关金币下调（v17.40）**

- 单层结算：**获取 / 丢弃 / 附魔 三者不再互斥**，同层各可用一次（丢弃仍按 0/2/3/4… 递增可多次）；但这三者与**额外金币**互斥——用过任一项就不能再选金币，选了金币也不能再做前三项。至少完成一项（或选金币）才能「继续」。
- 规则抽成纯函数 `roguelikeCanUseCategory()`，结算面板按钮禁用与断言共用同一套判断，避免界面/规则两处漂移。
- **通关金币**（不是四选一的额外金币）由 10~20 下调为 **4~8**，提取为 `roguelikeClearCoins()` 便于调参与断言。
- 存档 schema **v5**：`settlement` 新增 `gainUsed`，`choice` 只表示「已选额外金币」；v4 旧档自动迁移（`choice:gain` → `gainUsed`）。PHP 校验器同步 v5，契约脚本 16 条用例 + 3 条真实客户端 payload 全过。
- 断言新增 25（类别互斥矩阵）、26（通关金币区间）；断言 7 增加 `gameEndFinalized` 隔离，多次连跑不再误判。

**附魔角标换宝石 + 仓库调价（v17.39）**

- 附魔角标 ✨ → 💎：原 ✨ 是暖黄色，和米黄卡面撞色看不清；换成青色的宝石，9px、按低/中/高档位透明度 0.62/0.78/0.92，悬停仍走统一 `.tooltip` 显示「附魔 · 中级 · 生命上限 +2」。
- 试炼塔休整仓库：上限 **8 → 5 种**；费用由「存入 2 / 取出 5」改为 **「存入 5 / 取出 2」**——囤牌变贵、临时取回变便宜。休整按钮文案与禁用条件、规格 §6/§7、断言 12/13 同步。

**附魔角标（v17.38）**

- 试炼塔附魔不再把词条名拼进卡名（原「士兵 · 生命上限 +1」），改为卡名后一个 9px 的 ✨ 角标：低/中/高档位分别以透明度与饱和度区分，卡面保持干净。
- 悬停角标走游戏已有的统一 `.tooltip`（原生 title 被接管），显示「附魔 · 中级 · 生命上限 +2」；手机长按不会弹原生提示。
- 覆盖玩家手牌、敌方手牌、预牌堆三处卡面；断言 24 覆盖角标与提示文本。

**AI 装备选择与试炼塔审计修复（v17.37）**

- AI 不再给零攻击单位购买伤害类装备：`aiPickEquipmentUnit` 对物伤/法伤类装备精确筛选失败时返回 `null`（原来会掉进「生命最高」兜底，出现「给守卫买凝血之刃」）；`aiUseEquipment` 只把「队里有单位用得上」的装备列入候选，简单档也只在适配单位里随机。新增断言 23 覆盖。
- 同期试炼塔审计修复（明细见 `.Attention/肉鸽进度.md`）：休整不能存走最后一种卡种且空背包旧档自动救回、第 7 层按精英结算（精英/首领标记以敌人配置为唯一来源）、附魔池对零攻单位排除攻击次数类词条、`api/roguelike_save.php` 存档契约升到 schema v4。
- 新增 `.Attention/php_contract_test.cjs`：用 php-wasm 真跑存档校验器（14 条契约用例），改动存档结构后必须重跑。

**试炼塔附魔与固定敌城血量（v17.11）**

- 附魔改为 `{ tier, affixId }`，新增低/中/高词条池，档位率 55%/32%/13%，机制词条权重 0.3，数值词条权重 1。效果在 `expandDeck` 应用于该种全部实例。
- 每个卡种单独保存刷新次数和候选，价格从 5 金币起递增、单次封顶 10、每层重置；确认后不可重复附魔。旧整数附魔读档时清空。
- 敌方城池生命由 `ROGUELIKE_ENEMY_HP = 7` 固定，普通、精英与首领战一致。断言扩为 11 项，缓存版本更新到 v17.11。

**试炼塔种子化存档（v17.04）**

- 开局和结算存档记录种子、金币和结算进度。读档恢复候选、卡位刷新次数、附魔结果、刷新次数及已花金币。
- 洗牌、奖励候选与刷新抽取按种子重现，单位 ID 按战斗创建顺序分配。离开战斗消耗一次复活机会。
- 本地与云端读取 v2 时保留原进度与候选。

**试炼塔卡组种级模型（v17.03）**

- 背包和仓库按种保存，开战生成卡牌实例。同名种可独立附魔，背包取消张数上下限。
- 本地及云端存档升级为 schemaVersion 2，旧档提示重开。

**试炼塔初代（v17.02）**

- 模式菜单新增「试炼塔模式」，包含分支、精英与首领战。胜后可获得、升级或移除卡牌，也可以跳过奖励。
- 游客按关卡节点写本机存档。登录玩家可同步云端存档，云端并发修改时提示选档。

**棋格尺寸修复（v17.01）**

- 桌面棋格固定为 165 CSS 像素高，单位叠放超出可见区域时沿用格内滚动。

**🎨 主界面 UI 更新（v17.00，2026-11-20）**

- 移除对局页顶部标题，蓝红状态与回合指示居中排列。桌面棋盘填满可用高度，扩大格子以利用底部空间并保持横向比例。

- 统一模式选择与对局界面的暗金配色，棋盘用石色区分中线与蓝红城池。
- 双方生命、费用、手牌与当前回合集中在页首。结束回合、装备商店和重新开局移到手牌下方。
- 桌面棋盘随窗口宽度缩放，手机将双方资源面板纵向排列。

**⚔️ 刀魔调整为 10 血 / 每 4 次普攻刷新（v16.97，2026-11-13）：**

**需求：** 刀魔生命 9→10；被动「魔影」由每 3 次普攻触发改为每 4 次普攻触发，仍恢复技能次数并恢复 3 点生命。

**改动：**
- `cards.js`：`life: 9 → 10`；卡面 desc「每普通攻击3次」→「每普通攻击4次」；注释同步。
- `battle-engine.js`：`bladeDemonOnBasicAttack` 阈值 `3 → 4`；触发日志改为「第4次普攻」；调用点注释同步。
- `skill-config.js`：瞬斩 preCheck 提示「需每3次普攻恢复」→「需每4次普攻恢复」。
- `game-flow-place.js`：刀魔计数初始化注释同步「每4次」。
- `game-state.js`：`CARD_LAST_CHANGED` 刀魔 → v16.97。
- `ai-eval.js`：刀魔「9血」注释同步为「10血」（评分数值不变）。
- `play/index.html`：32 处 `?v=` 由 16.96 → 16.97；卡登记表、README、AI_HANDOVER、机制说明、发布清单、技术白皮书同步。
- `verify_v1697.js`：在 v16.96 火人回归基础上增加刀魔 10 血/4 次普攻阈值/回血/技能恢复/禁疗/攻击本体计数等断言。

**边界：**
- 普通攻击与攻击本体都计入，技能/反击/AOE 不计；计数跨回合累计，死亡/变形/复活初始化清零。
- 第 4 次触发时恢复 `bladeDemonSkillUsed=false`；非禁疗且未满血时恢复 3 点生命，不超生命上限；禁疗时只恢复技能。
- 瞬移斩的行动经济（用后锁移动/攻击）、重合、范围/眩晕/冷却/限 1 次等全部不变；攻击次数阈值不改变每回合行动次数。
- 卡池数量 118/可玩 117、技能定义 65 不变。

**验证：** `node 校对文件/verify_v1697.js` 全 PASS（静态 + 运行时：刀魔 10 血、第 4 次触发/第 3 次不触发、技能恢复、+3 回血/上限/禁疗、攻击本体计数、死亡/复活计数清零、火人回归）；31 个 JS `node --check`；32 处 `?v=16.97`。

**🩹 火人同列解控后恢复行动（v16.96，2026-11-13）：**

**问题：** 本回合开始后被眩晕的友方由 `startTurn` 写入「跳过行动」（`moved=true`、`attacksLeftThisTurn=0`、`skillUsedThisTurn=true`）；回合中放下火人解除眩晕时只清 `stun`，攻击次数仍为 0（不能攻击/技能），移动次数虽仍为速度值但 UI 因 `moved=true` 显示 ✓（看似已移动）。

**修复：**
- `skill-active.js` 新增 `restoreActionsAfterStunCleanse(unit)`：仅在「确实被眩晕跳过行动」时恢复；攻击次数按回合开始公式 `1 + extraAttacks + riluoPlaced`（射手座再加 `min(3, sagittariusBonus)`）；`skillUsedThisTurn=false`；`moved` 按本回合移动次数/友方位移状态重算（不凭空增加移动次数）。
- `game-flow-place.js` 的 `firemanColumnCleanse(restoreAction = false)`：放置火人时传 `true`，解除眩晕后调用 helper；`startTurn` 路径保持不传，交给随后统一刷新，避免重复恢复。
- 净化师 `purifyAllFriendly` 复用同一 helper，口径统一（额外攻速/绫罗/射手座/移动显示）。

**边界：**
- 未眩晕的已行动友方不解锁；不同列友方、敌方、已死亡火人不受影响；多个火人同列不重复恢复。
- 霸体蓄力（`superCharging`）只解控、不恢复行动；本回合已被友方位移（`displacedByAllySkillThisTurn`）或移动次数已为 0 时不恢复移动，但攻击/技能恢复。
- 恢复的攻击次数不覆盖 `weaponSmithBuffedThisTurn` 等已有状态；下个我方回合仍由常规 `startTurn` 刷新。
- `moved=false` 后 UI 的移动图标恢复 ⬆️、攻击图标恢复 ⚔（多攻击显示 ⚔×N），速度>1 时正常显示移动次数。

**验证：** `node 校对文件/verify_v1696.js` 全 PASS（静态 + 运行时：基础解控/攻击公式/移动 UI/实际移动、未眩晕/不同列/敌方/霸体/位移/多火人/死亡火人/回合开始路径边界、净化师复用回归、火人助攻事件）；31 个 JS `node --check`；32 处 `?v=16.96`。

**⚔️ 刀魔行动经济调整（v16.95，2026-11-11）：**

**改动：** 刀魔技能「魔影瞬斩」改为**可在移动/攻击后使用**；**使用后本回合不能再移动/攻击**。原「不消耗移动/攻击次数」文案与行为作废，改为使用技能后锁定本回合剩余行动。

**实现：**
- `skill-effects.js`：`bladeDemonStrike` 结算末尾置 `moved=true`、`movesLeftThisTurn=0`、`attacksLeftThisTurn=0`，并写日志「使用瞬斩后本回合不能再移动/攻击」。
- `cards.js` / `skill-config.js`：文案改为「可在移动/攻击后使用，使用后本回合不能移动/攻击」。
- 保留通用技能规则：技能可在已移动/攻击后使用（不以前置行动次数为门槛）；使用后仍占每回合一次技能；定身/致盲/沉默/绝对免疫等照常限制；`bladeDemonSkillUsed` 增加 preCheck，未恢复时真正拒绝（不再只靠按钮文案）。
- 落点校验失败（距离>2/敌方城池/友方已满）不锁行动；施法者被地雷炸死时单位已死亡，不继续锁；被动恢复技能次数不会恢复本回合已作废的移动/攻击；下个我方回合常规重置。
- 同步 `CARD_LAST_CHANGED` 刀魔 v16.95、卡登记表、README、AI_HANDOVER、机制说明、发布清单、技术白皮书；卡池 118/可玩 117、技能定义 65 不变。

**验证：** `verify_v1695.js` **22 项 PASS**（静态 + 运行时：移动/攻击后技能可用、使用后行动锁定、已用未恢复拒绝、非法落点不锁、被动恢复不解锁、版本/文档）；31 个 JS `node --check`；`play/index.html` 32 处 `?v=16.95`。

**⚔️ 新卡·刀魔（1级·3费·9血·1物伤）+ 魔影瞬斩（v16.94，2026-11-11）：**

**新卡：** 刀魔（`bladeDemon`）——1级 3费 9血 ⚔️1物伤 range1 speed1。被动「魔影」：可与敌方重合；每普通攻击3次，恢复技能次数并恢复3点生命（不超上限；禁疗时只恢复技能）。技能「魔影瞬斩」：位移至曼哈顿距离≤2格的任一格，对该格内所有敌人造成1物伤并眩晕2小回合（限1次，被动可恢复；不消耗移动/攻击次数）。

**实现：**
- `cards.js`：新增刀魔；`CARD_LAST_CHANGED` 刀魔 → v16.94。
- `game-state.js`：`OVERLAP_ENEMY_CARD_NAMES` 加入刀魔，放置/移动/拉拽/瞬移统一可与敌方重合。
- `battle-engine.js`：新增 `bladeDemonOnBasicAttack`；普通攻击与攻击本体两条路径都计数，累计3次清零并恢复 `bladeDemonSkillUsed`，非禁疗/未满血时+3（不超上限），仅实际恢复技能/生命时写日志。
- `battle-death.js` / `equipment.js` / `game-flow-place.js`：死亡/变形初始化、复活甲复活、新单位放置均初始化/清零 `bladeDemonAttackCount` 与 `bladeDemonSkillUsed`。
- `skill-config.js`：新增 `bladeDemonStrike`（grid / oneTime / gridFilter `bladeDemonTeleport` / 定身 preCheck）。
- `skill-effects.js`：瞬移斩校验距离≤2、禁敌方城池行、友方容量；移动后触发地雷/定身格，命中目标格内所有敌人1物伤，存活且非控制免疫者眩晕2并记 `control` 助攻。
- `targeting.js` / `ui.js`：落点校验与高亮；`ai.js`：选择格内收益最高落点；`ai-eval.js`：登记前排与价值。
- 卡池：118 条（含 token）/可玩 117；技能定义 65；卡登记表、README、AI_HANDOVER、机制说明、发布清单、技术白皮书同步。
- 刀魔不入预选卡组（与近期新卡一致），全卡池/自定义卡组可用。

**边界：**
- 技能不消耗移动/攻击次数，但仍受「每回合一次技能」、定身/致盲/沉默/绝对免疫等通用规则；不进入敌方城池行。
- 落点有友方时受同格上限；可重合敌方不阻挡；距离含0/1/2格，超过2格拒绝。
- 限1次；被动第3次普攻恢复；普攻计数跨回合累计，死亡/变形/复活初始化清零。
- +3生命不溢出，禁疗时只恢复技能；攻击本体也计入普攻次数；技能、反击不计入普攻次数。
- 瞬移先触发地雷；若被炸死则不结算斩击。目标格内所有存活敌人分别结算1物伤与眩晕2（控制免疫者只吃伤害不眩晕，死亡者不再眩晕）。
- 技能伤害按常规物理伤害链结算（可被护盾/减伤/免疫影响），不计 `attacked` 助攻；眩晕记 `control` 助攻。

**验证：** `verify_v1694.js` **29 项 PASS**（静态 14 + 运行时 15：卡数据/重合、3次普攻计数/回血/技能恢复/上限/禁疗、瞬移距离/禁城池/容量、AOE伤害/眩晕/死亡/免疫、不消耗行动、技能不计数、AI/版本/文档）；31 个 JS `node --check`；`play/index.html` 32 处 `?v=16.94`。

**🩹 新卡·牧师（2级·2费·2血·0物伤）+ 九宫格治疗（v16.93，2026-11-11）：**

**新卡：** 牧师（`priest`）——2级 2费 2血 ⚔️0物伤 range0 speed1，纯被动「九宫格治疗」：每个我方回合开始时，给所在格及周围3×3九宫格内所有友方（不包括自己）各恢复1点生命。

**实现：**
- `cards.js`：新增牧师卡；`CARD_LAST_CHANGED` 牧师 → v16.93。
- `game-flow-turn.js`：新增 `priestAuraHeal(side)`，在 `startTurn` 的不死鸟回血之后、眩晕行动封锁之前调用；遍历当前方存活牧师，对 `|Δrow|≤1 && |Δcol|≤1` 内同方友方治疗。
- 治疗规则：普通单位 `life = min(maxLife, life+1)`；同化者加到 `assimilatorHp` 共享池并 `syncAssimilators`；满血、禁疗、麻木者、待复活、镜像、离场、敌方均跳过；实际治疗才写「🩹 牧师 的九宫格治疗：N 名友方恢复1点生命」并记录 `buff` 助攻事件。
- `ai-eval.js`：牧师登记为后排，并补充放置优先级、选牌估值、单位价值与 `hasHeal` 识别。
- 卡池：117 条（含 token）/可玩 116；卡登记表、README、AI_HANDOVER、更新日志、机制说明、发布清单、技术白皮书同步。
- 牧师不入预选卡组（与近期新卡一致），全卡池/自定义卡组可用。

**边界：**
- 3×3 包含同格与斜角，不含距离2格；多个友方同格均分别治疗。
- 多个牧师各自独立触发，可叠加（同一友方在两个牧师范围内可 +2）。
- 只在**我方回合开始**触发；放置、移动、复活当回合不立即治疗。
- 不治疗敌方、自己、待复活/已离场/镜像；满血不溢出；禁疗（凝血/净化除外）与麻木者无法被治疗。
- 同化者治疗走共享生命池，不单独改个体生命；实际治疗才记战报/助攻，满血/无目标时静默。
- 卡牌+1不改变技能定义数量（仍 64）、装备 14、JS 文件 31。

**验证：** `verify_v1693.js` **20 项 PASS**（静态 13 + 运行时 7：卡数据/卡池数量、3×3同格斜角、排除自己/远处/敌方/满血/禁疗/麻木者/待复活/镜像、生命上限、同化者共享池、多牧师叠加、实际治疗日志/助攻、AI/版本/文档同步）；31 个 JS `node --check`；`play/index.html` 32 处 `?v=16.93`。

**🛡️ 雅典娜格挡判定后净化自身（v16.92，2026-11-11）：**

**需求：** 雅典娜在格挡判定后净化自身控制与负面效果；无论格挡成功还是失败都净化。

**实现：**
- `skill-active.js` 新增 `cleanseUnitNegativeEffects(unit, opts)`：口径与净化师卡面一致——**眩晕 / 沉默 / 弱化 / 致盲 / 定身 / 鼠疫**；顺带清 `stunnedBy`、定身行列、鼠疫归属。`opts.restoreAction` 只供净化师回合开始路径恢复被眩晕封锁的本回合行动；明确不解除蝎毒、魔矢、龙焰、水瓶技能封锁、禁卫手牌禁用，也不清任何正面状态。
- `skill-active.js` 新增 `cleanseAthenaAfterBlock(unit)`：只在真的清除状态时写「🛡️ X 格挡判定后净化自身：…」公开战报；纯自身强化，不记录助攻。
- `battle-engine.js`：格挡成功分支在成功判定/护盾结算后、反击前调用。
- `game-flow-turn.js`：从 `endTurn` 抽出 `resolveAthenaBlockFailure(cur)`；格挡失败先 -1生命与公开战报，再在死亡移除前调用同一净化，随后统一清除 `athenaAegis`。
- 卡面/技能 desc 补充「格挡判定后净化自身控制与负面效果（眩晕/沉默/弱化/致盲/定身/鼠疫；无论格挡成功或失败）」；`skillDesc` 改为「格挡+反击+护盾+净化」；`CARD_LAST_CHANGED` 雅典娜 → v16.92；卡登记表同步。

**边界：**
- 成功、失败都净化；没有任何负面/控制时不输出净化战报，避免刷屏。
- 净化发生在敌方回合，**不恢复攻击/移动/技能次数**；下个我方回合 `startTurn` 按正常规则刷新。
- 成功分支只处理“第一次伤害”的格挡（`hit` 置位后不再重复）；失败分支只在“被格挡的敌方回合结束且未命中”时触发。
- 成功分支在成功判定/护盾结算后、反击前净化：因此雅典娜若被弱化，成功格挡会先清弱化，随后 1 法伤反击正常生效（旧行为下弱化会吞掉这次反击）；基础反击数值不变。
- 失败扣血后、死亡移除前净化：本次失败即使致命也先净化再进入死亡处理（鼠疫等负面不会因这次死亡继续扩散）。
- 不改变格挡免疫、护盾上限2、反击1法伤、未受攻击-1生命、信息不对称（激活状态不跨端）。
- 不净化天蝎座蝎毒（卡面「无法被任何方式净化」）、魔矢人魔矢（卡面「不能被霸体/净化解除」）、天龙座龙焰、水瓶技能封锁、禁卫手牌禁用、凝血禁疗（noHeal）等特殊标记；不改变净化师原有口径（仍不解除禁卫手牌禁用/禁疗）。
- 净化战报列出的是“被清除”的控制名，`updateMatchStats` 不再把它计入 `controlApplied`（避免把净化误算成施加控制）；真实控制日志口径不变。

**验证：** `verify_v1692.js` **29 项 PASS**（静态 15 + 运行时 14：成功/失败净化、无状态静默、回合不符不触发、成功只格挡首次、失败致命边界、特殊标记不净化、净化师回归、净化战报不计控制统计、技能描述/版本/文档同步）；31 个 JS `node --check`；`play/index.html` 32 处 `?v=16.92`。

**♻️ 复活单位助攻去重（v16.91，2026-11-10）：**

**问题：** 蟑螂/猫/凤凰座/色欲者等死亡后复活会创建新对象（新 `id`）。当旧身体与新身体在同一个 5 小回合窗口内都参与同一次击杀时，`calculateAssists` 按两个 ID 各返回一次，死亡战报出现「助攻：蟑螂、蟑螂」，`matchStats.unitAssists` 同一次击杀 +2。

**修复：**
- `game-state.js`：新增助攻身份 `getAssistIdentityId` / `inheritAssistLineage` / `clearAssistLineage` / `findAssistUnitById`。复活单位用 `_assistLineageId` 指向复活链最初 ID；`_assistLineageAliases` 记录「新 id → 最初 id」，使已离场单位由地雷/延迟攻击等只带 id 的临时 source 造成的交互也能折算；`resolveAssistRealId` 在镜像/幻影折算后继续折算复活链；`rememberAssistUnitInfo` / `getAssistUnitInfo` 支持按 lineage 找回当前身体与死亡前名称缓存；`resetAssistTracking` 同步清空别名。
- `battle-death.js`：蟑螂城池复活、猫九命复活、色欲者死亡转化（新色欲者继承旧色欲者，与连杀/悬赏继承同口径）均调用 `inheritAssistLineage`；凤凰涅槃 `phoenixPending` 记录携带 `assistLineageId`；`clearUnitForAssimilation` 调用 `clearAssistLineage`。
- `game-flow-place.js`：`revivePhoenixUnits` 复活时继承助攻身份（连续涅槃保持最初 ID）。
- `skill-effects.js`：奴隶变形后清除助攻身份（变形是新卡牌身份，不沿用旧复活链）。
- `CARD_LAST_CHANGED`：蟑螂/猫/凤凰座/色欲者 → v16.91；`卡登记表.md` 同步。

**边界：**
- 只合并同一复活链，不按同名合并：两只独立蟑螂/同名单位仍各计 1 个助攻。
- 同一击杀多条件仍只算 1；击杀者/死者的排除覆盖复活前后——复活后的单位击杀时，其旧身体的交互不会被算成助攻。
- 事件结构仍为 `{turn,type,sourceId,targetId}`（不写 `_assistLineageId`）；5 小回合窗口、四条件、无助攻静默、MVP/战报/AI 点评口径不变。
- 旧快照/异常状态无 `_assistLineageId` 时默认按自身 id 处理；镜像/幻影本体复活后同样折算；同化/变形清除身份，避免新卡名串旧记录。
- 龙兵 token 不参与 MVP/助攻之王评选不变。

**验证：** `verify_v1691.js` **39 项 PASS**（静态 17 + 运行时 22：复活身份继承、连续复活、色欲者转化、独立同名单位、复活者击杀排除、旧 source 别名、旧 pending 兜底、同化清理、网络快照、原有助攻/生命周期/MVP 回归；含 6 份文档与 32 处版本号校验）；31 个 JS `node --check`；`play/index.html` 32 处 `?v=16.91`。

**🤝 新增助攻判定系统（v16.90，2026-11-09）：**

**需求：** 新增助攻判定：记录增益/攻击/控制交互，击杀时按四条件结算助攻，并计入 MVP、战报与 AI 点评；镜像/幻影归属本体；死人助攻仍播报；无助攻不输出文本。

**改动：**
- `game-state.js`：新增 `gameState.assistEvents: []`（事件 `{ turn, type, sourceId, targetId }`）与 `matchStats.unitAssists: {}`；新增 `recordAssistEvent` / `resolveAssistRealId`（镜像 `mirrorSourceId`、双子幻影 `twinMasterId` → 本体）/ `pruneAssistEvents` / `calculateAssists` / `getAssistUnitInfo` / `resetAssistTracking`。显示名/阵营使用模块级缓存，保证助攻者死亡离场后仍可播报。
- `game-flow.js` / `game-flow-place.js` / `game-flow-turn.js` / `skill-active.js` / `skill-config.js`：**被动增益补全**——爱妃光环实际加成/法伤减免、武器商攻速×2实际生效、火人同列实际解控/挡控、净化师实际净化均记录 `buff`；皇后/参谋按需求除外。
- `skill-effects.js`：**友方位移补全**——牛仔「拉人」、歌女「换位」实际位移友方时记录 `buff`（施法者→被位移友方），同样的 5 小回合窗口内该友方击杀时计入助攻；敌方被位移仍按 `control`。
- `ui-overlay.js` / `game-flow.js` / `game-flow-place.js` / `battle-engine.js` / `skill-effects.js`：**新手教程行动双锁**——士兵放置 4/1、旗手放置 4/0、士兵移动→3/1、士兵攻击弓箭手、旗手免物伤技能分别由 `placementConstraint` / `moveConstraint` / `attackConstraint` / `skillConstraint` 锁定；`placeUnit` / `tryMoveUnit` / `performAttack` / `attackBase` / `useSelectedUnitSkill` 在扣费或行动前调用对应 `tutorialValidate*`，错误单位/格子/目标/技能直接拒绝；讲解步骤不再允许结束回合或使用技能（仅保留打开装备商店）。
- `game-flow-turn.js`：`startTurn` 在 `matchStats.turnCount++` **之后**调用 `pruneAssistEvents`，清理 `turn < 当前小回合 - 5` 的事件并同步清理不再引用的名称缓存。
- `skill-effects.js` / `battle-engine.js`：`heal`、`addShield`、`buff` 实际执行完毕记录 `type=buff`；`stun`、`debuff`、`setShaLinBind`（并补盾击/旋风踢/霜痕/法师弱化/纱琳定身格踏入）生效记录 `type=control`；`applyDamageWithSource` 对 `source.id` 存在且 `!source.fromSkill` 的攻击记录 `type=attacked`（占星师星坠/涅墨西斯因果狙击/宿命反噬等纯技能结算用 `skipAssistAttack` 排除）。**特殊卡牌效果补全**：处女座圣盾祝福、魔女庇护、时之纱光阴逆流、色欲者邪吻/谄媚、飞马座驮起、天鹅座雅歌、魔矢标记、金牛天罚、斩月标记、涅墨西斯锁定、爱神共生死、风兵/塞壬/稻草人位移、赫尔墨斯/天蝎/天龙被动标记全部接入。
- `battle-death.js` / `battle-bounty.js`：新增 `settleAssistOnKill`。四条件任一命中即入选：C→A buff；B→C attacked；C→B control；C→B attacked。Set 严格去重，排除击杀者 A 与死者 B；`removeUnit` 主路径与 `resolveKillRewards` 兜底各结算一次（`_assistSettled` 防重入）。死亡战报输出 `🗡️ A 击杀 B！（助攻：…）` 与 `💡 [助攻] … 获得了助攻！`；无助攻不输出。
- `battle-engine.js`：**赫尔墨斯刷新修复**——`performAttack` 改为进入伤害链前先消耗本次攻击次数；击杀被标记目标时伤害链内的刷新（`attacksLeftThisTurn` 设为完整值）不再被伤害后的二次 `--` 扣掉，移动/攻击都能刷新。事件埋点仍按原逻辑记录。
- `ui-panels.js`：`calculateMVP` 中 1 助攻 = 3 分，详情展示助攻数；`generateRecapCommentary` 对 ≥3 助攻展示「助攻之王」；`ui-overlay.js` 复盘统计新增双方助攻总数与最高助攻单位；助攻日志纳入关键事件分类。
- `CARD_LAST_CHANGED` 赫尔墨斯升至 v16.90，卡登记表同步。
- 版本：`play/index.html` 32 处 `?v=16.90`。

**边界：**
- 事件只保留最近 5 个小回合（`turn >= 当前 - 5`，含当前共 6 个窗口）；`turn` 取 `matchStats.turnCount`（小回合计数），不是 `gameState.turn`（阵营）。
- 镜像/幻影的 buff、受击、控制、击杀全部折算给本体；同一单位同时满足多条件只算 1 个助攻。
- 击杀者 A 与死者 B 永远排除；被助攻者即使已死亡/已离场，仍记录 `unitAssists` 并正常播报。
- 无任何满足条件时不输出任何助攻文本；龙兵 token 不参与 MVP/助攻之王评选。
- 旧快照/异常状态缺少 `assistEvents` / `unitAssists` 时懒初始化；`removeUnit` 的助攻结算用 try/catch 兜底，不阻断死亡主流程。

**验证：** `verify_v1690.js` **41 项 PASS**（静态 17 + 运行时 20 + 版本/文档 4：事件四字段、镜像/幻影折算、四条件并集与去重、排除 A/B、死人助攻、无助攻静默、生命周期清理、效果埋点、普攻埋点、removeUnit 集成、赫尔墨斯刷新回归、处女座特殊 buff 回归、爱妃/武器商/火人/净化师被动增益回归、牛仔/歌女友方位移回归、教程放置/行动双锁回归、MVP 3 分、AI 点评）；31 JS `node --check`；`play/index.html` 32 处 `?v=16.90`。

**🔄 蓄力回合开始的「继续蓄力 / 释放」选择不再被残留弹窗锁吞掉（v16.89，2026-11-07）：**

**问题：** 无限龙兵模式长局中，AI 龙兵回合较长；手机切后台/长时间挂起后，旧弹窗的 Promise 可能不再 resolve，DOM 中已经没有弹窗，但 `gameState.isModalOpen` 仍残留为 true。`showSelect` 开头 `if (gameState.isModalOpen) return -1` 会直接返回取消值，机车党/炽炎射手回合开始的蓄力选择因此被跳过，调用方按「取消/跳过」默认释放蓄力——表现就是「没有弹窗，直接选择释放」。

**修复：** `game-flow-turn.js` 新增 `hasOpenModalOverlay()` 与 `showTurnChargeChoice()`：在弹出蓄力选择前，仅当 `isModalOpen === true` 且 DOM 中确实没有任何弹窗时自愈锁，再以 `{ forceShow: true }` 调用 `showSelect`；机车党与炽炎射手两处统一走该入口。真实弹窗存在时不自愈、不抢真实弹窗；玩家主动取消仍按既有规则默认释放，AI 回合仍自动继续蓄力至 3 回合。

**边界：** 正常无残留锁时行为完全不变；`forceShow` 防 AI 代选不变；蓄力 3 回合自动释放不变；玩家取消/跳过默认释放语义不变；其他弹窗流程不受影响。

**验证：** `verify_v1689.js` **18 项 PASS**（静态 4、版本/登记/文档 8、运行时 6）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.89`。运行时覆盖：残留锁无 DOM → 自愈并继续蓄力（机车党/炽炎射手）、真实弹窗 DOM 存在时不自愈、玩家主动取消仍释放蓄力。

**📉 龙兵伤害被法师/弱化师正常无效化（v16.88，2026-11-01）：**

**问题：** 法师/弱化师给龙兵挂上 `weakenedTurns` 后，龙兵攻击仍不正常无效化：
- 攻击单位：`applyDamageWithSource` 内虽有弱化拦截（HP 不变），但 `tryDragonAttack` 随后仍无条件补「范围攻击…各受 2 点物伤」战报和 `-2` 飘字，看起来像造成了伤害；
- 攻击本体：`tryDragonAttack` 直接调用 `applyBaseAttackDamage`，完全绕过弱化，实际掉 2 血并计入 `baseDamage`/`totalDamage`。

**修复：** `game-flow-turn.js` 的 `tryDragonAttack` 在确认「确实有可攻击单位/可攻击本体」后、伤害结算前统一检查 `weakenedTurns`（与普通单位 `performAttack`/`attackBase` 同口径）：弱化时写「被弱化，本回合造成的伤害无效」战报 + 提示、消耗本次攻击次数并返回已执行，不造成伤害、不写范围/本体伤害日志、不飘字、不计本体伤害统计；没有可攻击目标时不会凭空消耗攻击次数。

**边界：** 未弱化时龙兵的单位/本体伤害、统计、攻击次数不变；嘲讽/谄媚/就近目标选择不变；龙兵移动与赫菲斯托斯方块的 v16.87 修复不变；普通单位弱化逻辑不变。

**验证：** `verify_v1688.js` **25 项 PASS**（静态 4、版本/登记/文档 8、运行时 13）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.88`。运行时用真实 `tryDragonAttack` 覆盖：未弱化对照组（单位/本体各掉 2）、弱化单位伤害无效且无虚假日志/飘字、弱化本体不掉血且不计统计、弱化无目标不消耗攻击次数。

**🐉 龙兵不能从赫菲斯托斯的方块格中走出（v16.87，2026-11-01）：**

**问题：** `tryDragonMove` 只检查目标格是否有敌方方块，没有检查龙兵当前所在格；当赫菲斯托斯把方块盖在龙兵所在格后，龙兵下一回合仍能从方块格走出，与普通单位「敌方方块不能走入/走出」规则不一致。

**修复：** `game-flow-turn.js` 的 `tryDragonMove` 抽出 `_blockedByEnemyBlock(row,col)`（按 `b.side !== unit.side` 判敌方方块），同时检查目标格与当前格——目标格敌方方块不能走入、当前格敌方方块不能走出；己方方块不阻挡；检查失败仍静默返回（沿用 v16.59「无效行动不写战报」）。

**边界：** 定身/越界/进玩家城池行/可重合单位/堆叠上限等既有检查不变；方块到期/消失后正常恢复移动；龙兵攻击不受影响（与普通单位一致）；普通单位移动逻辑不变。

**验证：** `verify_v1687.js` **22 项 PASS**（静态 4、版本/登记/文档 8、运行时 10）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.87`。运行时用真实 `tryDragonMove` + `dragonSoldierAct` 覆盖：当前格敌方方块不能走出、目标格敌方方块不能走入、己方方块不阻挡、无方块正常推进、无效行动保持静默。

**🚩 旗手·免物伤目标选择排除麻木者（v16.86，2026-10-31）：**

**需求：** 把麻木者排除在「免物伤」的选择范围外。

**问题：** 麻木者不能获得任何减伤/免疫（绝对免疫除外），但旗手 `flagBearerBuff` 没有目标过滤，麻木者仍会高亮/可点击；选中后 `flagBearerProtectTurn` 对其实际无效，只是白耗一次技能。

**修复：**
- `skill-config.js` 的 `flagBearerBuff` 新增 `targetFilter: { notCardName: "麻木者" }`：高亮 `getSkillTargetableUnits` 与点击 `handleDeclarativeSingle` 共用 `skillTargetFilterOk`，麻木者不再高亮、点中也只提示不可选，并保留选目标态可重选（不消耗技能）。
- `ai-eval.js` 的 `flagBearerBuff` 价值评估同步在友方列表中排除麻木者：只有麻木者可能被威胁时不再评估使用免物伤。
- `cards.js` 卡面与 `skill-config.js` 按钮描述补「麻木者不可选」。

**边界：** 旗手自己与其他普通友方仍可选；麻木者自身机制（每次受伤只减 1、禁疗、不能获得减伤/免疫，绝对免疫除外）不变；其他友方 buff 数值/持续 2 小回合/每回合限一次/伤害链中旗手庇护判定不变；其他技能的 `targetFilter` 与目标选择流程不受影响。

**验证：** `verify_v1686.js` **25 项 PASS**（静态 4、版本/登记/文档 10、运行时 11）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.86`。运行时用真实 `getSkillTargetableUnits` + `handleDeclarativeSingle` 覆盖：麻木者不高亮、点麻木者被拒且不消耗、普通友方正常获得 `flagBearerProtectTurn=2`、AI 仅在存在可保护关键友方时评估免物伤。

**🛡️ 友方堆叠上限统一皇后加成：护援兵瞬移可进入 2 友方格（v16.85，2026-10-31）：**

**问题：** 护援兵的瞬移（`teleportToGrid`）在选格前置检查与效果结算层各写了一份容量判断：「目标格除自身外已有 ≥2 个友方即拒绝」。该判断没有走 `canAddUnit` 的皇后口径（皇后存活时每格同方上限 2→3），因此有己方皇后时，护援兵仍不能瞬移进入已有 2 个友方的格子（本应 3 叠）。同类写死上限的还有无限龙兵模式 `spawnDragonSoldiers` 的 `friendly >= 2`。

**修复：**
- `game-state.js`：抽出 `getSideStackCap(side)`（己方皇后存活 3，否则 2）；`getSideUnitCountAt(row,col,side,ignoreUnit)` 支持排除指定单位；`canAddUnit(row,col,side,ignoreUnit)` 统一委托这两者。
- `targeting.js` 选格前置检查、`skill-effects.js` 结算层：改为 `canAddUnit(row,col,caster.side,caster)`。传入 caster 排除「自身已在目标格」的占位，保留 v8.1「原地瞬移只加盾不瞬移」；非原地时目标格最多 cap-1 个其它友方。
- `ai.js` 护援兵瞬移选格同步传 caster，AI 也同样享受皇后上限/原地上盾。
- `game-flow-turn.js` 龙兵生成改用 `canAddUnit`，移除 `friendly >= 2` 硬编码（同时按不占格单位不计入的统一口径）。
- 容量提示去掉写死的「2 个单位 / 已有两个」等文案（game-flow / game-flow-place / battle-engine / battle-death / skill-charge / skill-effects），避免皇后上限 3 时提示与实际不符。

**边界：** 无皇后仍 2；皇后死亡/只在敌方时恢复 2；目标格已有 3 友方仍拒绝（不会 4 叠）；自身在目标格时含自身最多 cap 个可原地加盾（皇后在场 3 人原地上盾合法）；飞马座/被驮等不占格单位不计入；可重合敌方/敌方城池行/定身/冷却/外来盾按来源独立 2/瞬移消耗移动等原有规则不变；游击兵突袭等「跳格直达不检查占位」的特殊技能保持原样。

**验证：** `verify_v1685.js` **47 项 PASS**（静态 8、版本/登记/文档 10、运行时 29）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.85`。运行时用真实 `handleDeclarativeGrid` + `spawnDragonSoldiers` 覆盖：无皇后 2 友方拒绝（不冷却/可重选/不给盾）、皇后在场 2 友方成功 3 叠且 3 人各 +2 外来盾、3 友方拒绝、皇后死亡/仅敌方皇后仍拒绝、原地上盾（无后 2 人 / 有后 3 人）、飞马座不占格、龙兵 2→3 生成与 3 人上限。

**🌐 两台移动数据设备联机难以成功：定位与修复（v16.84，2026-10-31）：**

**现象：** 两台手机各自用移动数据（4G/5G）时，联机几乎连不上；同一 Wi-Fi 下正常。

**定位（2026-10-31 在生产站点实测，非推测）：**
1. **4 条免费公共 TURN 全部失效**（`openrelay.metered.ca` / `freeturn.net`）：ICE 收集被它们拖到 **20s+ 仍未结束**，且一条 relay 候选都拿不到——移动网络下更慢，玩家看到的就是「一直卡在连接中」。
2. **公共 STUN 也不可用**：`stun.qq.com` 无响应、`stun.aliyun.com` 不回 srflx，同样只制造等待。
3. **自建 coturn 本身是好的**：`turn:darkagesaga.com:3478`（域名）255ms 出 relay；`?transport=tcp` 约 1s 也出 relay。但原配置**只有 UDP 一条**——部分手机运营商封锁 UDP 3478 时，客户端就永远拿不到 relay 候选。
4. **关键限制**：两台设备都需要中继时，两端 relay 地址都是「同一台 ECS 的公网 IP」，而**阿里云 ECS 不能回环访问自己的弹性公网 IP**——实测两端 relay 之间**组不出可用候选对**（ICE 直接 failed），即「单台 TURN 救不了双对称 NAT」。

**修复：**
- **ICE 配置按实测重写**（`network.js`）：删除全部失效的免费 TURN 与无响应的公共 STUN；只保留 `stun:darkagesaga.com` + 自建 TURN 的 **UDP 与 TCP 两条**（封 UDP 的运营商走 TCP 拿 relay）+ 1 条海外 STUN 兜底。收集时间从 20s+ 降到 <1s。
- **客机两轮 WebRTC 尝试**：先常规（`all`）再强制中继（`iceTransportPolicy: 'relay'`），每次 8s；都失败才降级。
- **新增 HTTP 慢速中继传输**（`NetworkRelayConn` + `api/relay.php`）：复用站点现有 PHP/MySQL 存转消息，接口与 PeerJS DataConnection 完全对齐（`open/on/off/send/close`），上层游戏逻辑零改动。主机在「自动」模式下同时挂 WebRTC 与中继两条通道、**先到先用**；客机 WebRTC 打不通自动转中继。纯中继模式下状态快照推送限频 ≥150ms、连续快照在发送队列内合并（省移动数据流量）；切后台/锁屏回前台立即补收发，对端心跳超时放宽到 90s。
- **连接方式可选手动**：创建/加入房间面板新增「🔗 自动（推荐）/ ⚡ 仅直连 / 🐢 中继（移动数据）」，等待面板实时显示「正在尝试直连 / 正在通过中继服务器连接 / 已通过中继连接」。
- **服务端**：新增 `api/relay.php`（自动建表、事务+行锁、体积/队列/过期清理）；`deploy_coturn.sh` 补 `alt-listening-port=443`（部分运营商封 3478）、内网 peer 拒绝列表，并写明「单台 TURN 无法解决双对称 NAT」与第二台 TURN 方案。

**边界：** 同 Wi-Fi/可直连场景仍走 P2P（不增加延迟）；中继模式延迟约 +200~400ms（轮询 300ms），回合适配；`api/relay.php` 未部署时「自动」模式仍可正常 P2P，只是双对称 NAT 下会给出「中继服务不可用」的明确提示；旧版客机（无中继）与新版主机互通时仍可走 P2P。

**验证：** `verify_v1684.js` **40 项 PASS**（静态 21、部署 1、版本 2、文档 4、运行时 12：内存版 relay 服务 + 真实 `NetworkRelayConn` 双端握手 / 双向消息 / 关闭事件 / 无房等待 / 积压消息补送 / 快照合并 / ICE 配置结构）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.84`。浏览器实测（两标签页模拟两台设备）：①双方选「中继」→ 连接成功、开局、客机放单位主人主机重放并同步回客机；②主机「自动」+ 客机「自动」但把 PeerJS 指向不可达地址（模拟 P2P 打不通）→ **自动降级到中继**并成功开局；③双方「自动」+ 正常信令 → 仍走 P2P（回归通过，中继通道自动关闭）。

**🌹 蔷薇·盟誓数值调整：持续 6→7 小回合、冷却 12→11 小回合（v16.83，2026-10-31）：**

**需求：** 蔷薇技能「盟誓」持续时间 6 → 7 小回合，冷却 12 → 11 小回合。

**改动：**
- `skill-effects.js` 的 `roseOath` 效果：`roseOathTurns = 7`（原 6），施放日志/提示同步为「7小回合」；仍保留「冷却从持续结束才开始倒数」的既有口径（施放时 `skillCooldown = 0`）。
- `game-flow-turn.js`：盟誓到期（`roseOathTurns` 归零）时 `skillCooldown = 11`（原 12），战报同步「进入 11 小回合冷却」；递减/冻结逻辑不变（持续期间 `skillCooldown` 不倒数，结束后按小回合正常递减）。
- `skill-config.js`：`roseOath` 定义 `cooldown: 12 → 11`（按钮「冷却N小回合」与 `checkSkillPrerequisites` 同源）、`desc` 更新为 7 小回合 / 11 小回合冷却。
- `cards.js` 卡面 `desc` 同步；`game-flow-place.js` / `game-state.js` 注释同步；`CARD_LAST_CHANGED` 蔷薇 → v16.83。

**边界：** 持续时间仍按**小回合**递减（`startTurn` 每次递减，施放当回合不递减）；7 小回合下覆盖「施放回合 + 之后三个自己的回合」，第 7 小回合（归零前一次递减到 1）仍在生效；减伤 -1 / 物伤 +1 / 普攻回血 / 混沌锁（持续中不可刷新）等判定只看 `roseOathTurns > 0`，不受数值变化影响；野蛮意志（4 小回合 + 10 冷却）与其它技能冷却不变；时之纱·光阴逆流仍无法刷新持续中的盟誓。

**验证：** `verify_v1683.js` **26 项 PASS**（静态 7、版本/登记/文档 8、运行时 11）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.83`。运行时用真实 `startDeclarativeSkill` + `startTurn` 跑通完整生命周期：施放 → 记录 7（递减 7→6 仍生效、冷却冻结在 11）→ 到期置 11 → 下一小回合 11→10 → 走完归零；第 7 个小回合仍减伤（3 伤害→2）。

**💘 爱神·共生死：绑定失败不再消耗一次（v16.82，2026-10-31）：**

**问题：** 共生死是两步选目标技能（每回合1次、限2次）。若第二个目标与第一个相同、或任一目标已被绑定，`setCupidPair` 只打一条 toast 就 `break`，流程仍继续走到 `finishDeclarativeSkill` → `cupidUseCount +1`、`skillUsedThisTurn = true`——**没绑上却白扣一次**（最多2次，等于废掉半张卡）。

**修复（选择阶段先拦 + 结算阶段兜底）：**
- **两步技能的步骤级目标校验（通用能力）**：`step1`/`step2` 支持可选 `filter(caster, unit) → { ok, reason }`，由 `skillTargetFilterOk` 的 `filter.custom` 统一执行，**高亮（`getSkillTargetableUnits`）与点击校验（`handleDeclarativeTwoStep`）同源**——不高亮的也点不动，且只提示、留在当前步可重选。
- **爱神接入**：新增 `cupidCharmTargetCheck`——已被绑定的单位第一步就不可选；第二步额外排除「与第一步相同的单位」；待复活尸体与镜像幽灵同样不可选。
- **preCheck 收紧**：共生死改为要求「至少 2 个未被绑定、存活非镜像的其他单位」才允许开启——可绑定目标不足时直接拒绝并提示，不再让玩家进入一个必然绑不上的选目标流程（拒绝发生在 `startDeclarativeSkill` 之前，不消耗任何东西）。
- **结算兜底**：`setCupidPair` 的四个失败分支（无目标 / 两目标相同 / 第一目标已绑 / 第二目标已绑）改为 `showToast + throw SKILL_CANCELLED`，由 `finishDeclarativeAbort` 回滚 `skillUsedThisTurn` 并清空两步选择态——**绝不消耗 `useCountField`**（该计数只在 `finishDeclarativeSkill` 里 +1），失败后可立即重选。
- **顺带修**：`handleDeclarativeTwoStep` 的「第一个目标已失效」分支原先 `clearSkillTarget()` 但不回滚 `skillUsedThisTurn`（同样白耗一次），现改走 `finishDeclarativeAbort(caster, SKILL_CANCELLED, …)`。
- **AI 两步技能（本版一并修复）**：`ai.js` 的目标派发循环原先对 twoStep **无条件 `break`**——困难/大师 AI 用共生死/歌女换位时只选第一步就放弃，白占本回合技能且永远绑不上。现：①第二步仍为「选单位」时继续循环把第二个目标选完（第二步为格子仍走原有 `aiSelectGridCell`）；②第二步候选排除第一步已选目标，避免选回同一个来回空转；③找不到合法目标时按「取消」收尾（`finishDeclarativeAbort`）而不是只 `clearSkillTarget`，不白占技能。④**爱神 AI 策略**：只把两个敌人绑在一起（绝不自绑友方），第一步选当前生命最低的敌人（最可能先死→连带带走第二个），第二步选威胁最高的敌人；未被绑定的敌人不足 2 个时不尝试。⑤**歌女换位**：AI 无法可靠评估换位收益（盲换可能把后排换到前排），全难度不再尝试，留给人类玩家。

**边界：** 正常绑定仍消耗 1 次并双向写入 `cupidPair`；`skillUsedThisTurn` 只在失败时回滚（成功仍锁本回合）；第二个目标在失败后不会被写入 `cupidPair`；尸体/镜像不可作为目标；可绑定单位不足 2 个时 `preCheck` 直接拒绝（不会进入选目标，也不消耗）；仅爱神两步技能带 `filter`，牛仔拉人（step2 为格子）、歌女换位（允许同目标、由通用「必须不同」提示）不受影响；联机客机选择同样由主机按同一套校验判定；AI 侧 `getSkillTargetableUnits` 同步排除，不会选到非法目标。

**验证：** `verify_v1682.js` **41 项 PASS**（静态 10、版本/登记/文档 9、运行时 22）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.82`；`verify_v1681.js` 45 项仍全 PASS。浏览器实测：连续绑 A-B 后，第三步单元目标高亮里已无 A/B（无 "已被绑定" 的点击）；选到非法目标时只提示、次数不变；其余单位全被绑定时按钮仍可用但点击即被 preCheck 拒绝且不消耗。VM 实测困难 AI 能完整绑定两个敌人（残血兵 + 高威胁骑士，友方不被绑）。

**🎭 嘲讽（显眼包）补漏：巫师转嫁强判 + 同类可绕过路径（v16.81，2026-10-31）：**

**问题：** 巫师「转嫁」确认后可以任意选择敌方单位，敌方场上有显眼包时也能把伤害转到别人身上——嘲讽完全失效。排查同类路径后另发现 4 处与嘲讽同质的漏洞与 1 处死循环隐患。

**修复：**
- **嘲讽有效性统一入口** `getValidAttackTaunters(attacker)`（`battle-engine.js`）：`enforceAttackTarget` 与四眼仔 `isNerdJamValidAttack` 不再是两份拷贝，攻击侧嘲讽只此一处口径。
- **巫师转嫁强判**：新增 `getWizardTransferTaunters`；`getWizardTransferTargets` 在敌方有存活显眼包时**只返回显眼包**——高亮、点击校验、AI 选择（`pickWizardTransferAiTarget`）同源，玩家点普通敌人会被拒绝并提示「显眼包嘲讽，转嫁伤害只能落在显眼包身上」；转嫁等待提示同步说明。嘲讽只在**真实生效**时写战报/计 `tauntEffective`（攻击目标已被强制到同一显眼包时不重复记账，遵循日志真实性）。
- **懒惰者**：攻击范围为「全场任一敌方」，原按 `range=1` 判定嘲讽 → 远处显眼包不强制，可绕过嘲讽打任何目标；现全场任意存活显眼包都够得着、强制生效。
- **掠影**：「同列·无视就近·位移攻击」，原嘲讽判定仍走「更近敌人阻挡」→ 被前面小怪挡一下就能绕过；现掠影不吃该阻挡判定。
- **同格显眼包死循环**（隐患）：可重合单位与敌方显眼包重合时，`enforceAttackTarget` / `isNerdJamValidAttack` 的阻挡循环 `for (rr = attacker.row + forward; rr !== u.row; ...)` 在 `u.row === attacker.row` 时条件永不成立 → **页面卡死**。现距离 0 直接判定有效。
- **天秤座动态射程**：嘲讽判定改用 `getTianchengRange` 的实际射程——射程变大时不再绕过嘲讽，变小时也不会把攻击强制到一个够不到的显眼包上（原会误报「攻击距离不够」）。
- **技能嘲讽不认尸体**：`enforceSkillTarget` 的显眼包候选补 `life > 0 && !pendingRevive && !isMirror`，待复活尸体/镜像不再把技能骗走。

**边界：** 普通单位「射程内 + 同列 + 更近敌人阻挡」的嘲讽判定完全不变（就近优先于嘲讽）；双刀/三刀前方横行、双鱼座不算阻挡、绝对免疫不豁免等既有口径不变；AOE/格点类攻击（镜中人选格、双剑横扫、鞑靼铳枪、火神/水瓶座/剑客竖排）仍按各自范围结算，不对单位选择做嘲讽强制；无显眼包时巫师转嫁目标集合与 v16.80 完全一致；显眼包死亡/待复活后嘲讽立即失效。

**验证：** `verify_v1681.js` **45 项 PASS**（静态 12、版本/登记/文档 9、运行时 24）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.81`。`verify_v1680.js` 全部**行为项**仍 PASS（3 项版本/登记快照断言因本轮把 巫师/显眼包 等登记号递增到 v16.81 而置位，属预期）；`verify_v1655.js`/`verify_v1644.js` 全 PASS；`verify_v1663.js` 仅「版本号」与「四眼仔两处阻挡源码计数」置位——后者因两处内联判定合并为唯一入口 `getValidAttackTaunters` 而计数由 2 变 1，**行为不变**（双鱼座在嘲讽阻挡与就近阻挡两个判定点仍都被排除）。浏览器实测：巫师攻击 → 确认转移后**只有显眼包高亮**，点普通敌人被拒且提示嘲讽，点显眼包后伤害落在显眼包；懒惰者隔列远处显眼包被强制；同格显眼包不再卡死。

**🎯 巫师·转嫁改为「高亮 + 地图点击」选目标（v16.80，2026-10-31）：**

**需求：** 删除巫师「选择要转移伤害的目标」列表弹窗，改为「确认转移后高亮可选择的敌方单位，直接在地图上点击」。

**改动：**
- `battle-engine.js` 新增转嫁选择模块：`getWizardTransferTargets`（可选目标集合）/ `isWizardTransferTarget`（单点校验）/ `pickWizardTransferAiTarget`（AI 选目标）/ `waitWizardTransferClick`+`finishWizardTransfer`（等待地图点击）/ `chooseWizardTransferTarget`（人类完整流程）/ `resolveWizardTransferTarget`（地图点击命中）/ `cancelWizardTransfer`（取消）/ `abortWizardTransfer`（断线/重开强制中止）。
- 巫师分支删除 `showSelect(options, "选择要转移伤害的目标")`，改为：`showConfirm` 确认后——AI 直接按旧 `aiChoice` 口径（血量最低）选定；人类进入 `awaitingWizardTransfer` 等待状态，地图上高亮可选敌方单位，点中即完成转嫁。
- `ui.js` `handleUnitClick` 新增转嫁分支（放在装备/技能/isMirror 分支之前，非法目标给出明确提示）；`renderUI` 新增 `.wizard-transfer-target` 紫色光晕高亮（只在本机回合渲染）、`❌ 取消转移` 按钮；转嫁期间不再渲染「可攻击目标」红色高亮与选中单位操作按钮；`cancelPendingInteraction` 新增转嫁取消（含联机转发）；装备商店按钮在转嫁期间拦截。
- `targeting.js` 点格子（含空格）在转嫁期间只提示、不推进流程；`game-flow-turn.js` `endTurn` 拦截转嫁中结束回合；`ui-overlay.js` 非 ESC 快捷键在转嫁期间屏蔽。
- `network.js` 快照 `hm` 加入 `awaitingWizardTransfer`；`networkForward` 放行客机的 `unitClick` / `cancelWizardTransfer`；`networkHandleAction` 在转嫁等待期间只放行这两条指令并新增 `cancelWizardTransfer` 分支；`networkTeardown` 调用 `abortWizardTransfer` 解除等待。
- `decks.js`/`game-state.js` 新增 `awaitingWizardTransfer` / `wizardTransferUnitId` 状态初始化；`resetGame` 开新局、`finalizeGame` 收尾（投降/求和/攻击本体等结束路径）时调用 `abortWizardTransfer` 中止等待。
- `css/style.css` 新增 `.unit.wizard-transfer-target` 与 `wizardTransferPulse`。

**边界：** 可选目标集合与旧弹窗**完全一致**（敌方存活真实单位，排除镜像幽灵与复活甲待复活尸体）；转嫁伤害数值、不可抵挡、扣攻击次数、日志口径不变；AI 仍自动选血量最低者，不进入点击等待；取消（ESC/取消按钮/点空白）后本次攻击按普通攻击结算（与旧「弹窗取消」一致）；无可选目标时不进入等待、直接普通攻击；等待期间对局被重开/断线/结束（投降、求和、本体被摧毁）时施法者离场或 `gameEndFinalized` 置位则放弃本次攻击，不会悬挂、也不会对失效对象继续结算。

**验证：** `verify_v1680.js` **57 项 PASS**（静态 20、版本/登记/文档 8、运行时 29）；31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.80`。浏览器实测（真实页面 `?v=16.80`）：攻击确认 → 场上 2 个敌方单位出现紫色 `wizard-transfer-target` 高亮（`wizardTransferPulse` 1.3s、边框 `rgb(192,132,252)`）、**无「选择要转移伤害的目标」弹窗**、出现「❌ 取消转移」、攻击红高亮与选中单位操作按钮消失；点高亮敌方 → 只有该目标掉 1 血（战报 `受到 🔪1 伤害`）、原攻击目标不变、攻击次数 -1；点己方单位/空格子只提示不结束等待；结束回合/装备商店被拦截；ESC 与取消按钮 → 原目标掉 1 血；AI 回合自动选最低血敌方、不进入等待。联机层实测：快照 `hm=true` 且携带 `awaitingWizardTransfer`，客机 `unitClick`/`cancelWizardTransfer` 放行、`cellClick`/`skill` 被拦截，主机等待期忽略 `endTurn`。

**🌐 联机双方选中高亮隔离（v16.79，2026-10-30）：**

**问题：** 联机快照会同步 `selectedCardIdx` / `selectedUnitId`；房主选中手牌/单位后，客机用同一索引渲染自己的手牌/单位，出现「对方选中，本机也亮一张」的串台高亮（全卡池/自定义卡组均可能）。

**修复：** `ui.js` 新增 `isLocalTurn = (gameState.turn === localSide)`，所有选中态渲染只在「本机回合」生效：
- 手牌 `.selected-card` 仅本机回合；
- 单位 `.selected-unit` 仅本机回合；
- 可移动格 `isMovableCell` 非本机回合直接返回 false；
- 可攻击目标高亮/选中单位操作按钮同 gate；
- 联机对方回合不显示对方选中；热座 `localSide=turn` 仍随回合切换；人机 AI 回合隐藏 AI 选中、玩家回合正常显示。

**边界：** 不改变 `selectedCardIdx`/`selectedUnitId` 的游戏逻辑与快照字段，只隔离本地渲染；技能/装备/移动/攻击的联机转发逻辑不变。

**验证：** `verify_v1679.js` **16 项 PASS**（静态 5：手牌/单位/可攻击/可移动/操作按钮 gate；版本/文档 6；运行时 5：热座 turn0/turn1、联机蓝方客机、联机房主红方、人机玩家红方的本机回合判定）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.79`。浏览器实测：房主蓝方选中手牌索引1 → 客机红方同一索引不亮；客机蓝方选中 → 房主红方不亮；热座 turn0/turn1 各自高亮；人机 AI 蓝方回合 AI 选中不显示、玩家红方回合正常显示。单位 `.selected-unit` 同样隔离。

**🌐 全卡池联机/预牌堆本机视角修复（v16.78，2026-10-30）：**

**需求：** 联机模式下，蓝方的手牌、敌方手牌、预牌堆永远从蓝方视角看；红方永远从红方视角。双人热座共用一台设备，必须保留“随当前回合方来回切换”，不能固定。

**现状：** 手牌/敌方手牌已在 v16.76/v16.77 按 `localSide` 显示；预牌堆仍固定为“左蓝右红”两排，红方玩家会看到自己的预牌堆落在“🔵 蓝方”位置。

**修复：** `ui.js` 预牌堆两排按 `localSide` 设置 flex `order`（本机一排在上）与标签「我方 / 敌方」：
- 联机：`localSide=networkMySide()` 固定本方阵营，turn 变化不切换（全卡池/自定义卡组一致）；
- 人机：`localSide=1-aiSide` 固定人类一侧；
- 热座/本地：`localSide=gameState.turn`，每个回合切换回当前操作者视角（满足共用设备需求）。

手牌区、敌方手牌区、费用/国王修正/狂战士敌方计数沿用同一 `localSide`。

**边界：** 单人无限模式仍隐藏红方预牌堆；预牌堆牌面内容/数量不变，只调整排布与标签；不影响抽牌/预牌选择逻辑。

**验证：** `verify_v1678.js` **22 项 PASS**（静态 4：预牌堆 order/标签、手牌 localSide、getLocalSide 三层；版本/文档 6；运行时 12：联机蓝/红客机、蓝/红房主跨回合固定；热座 turn0/1 切换；人机玩家红/蓝双回合固定）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.78`。浏览器实测：联机蓝方看到「🔵 我方」在上、红方「🔴 敌方」在下；红方相反；热座 turn0/turn1 随回合翻转；人机玩家红方固定红方在上。

**🤖 人机模式检查：无回合锁死问题；修复玩家选边后的手牌/卡池视角（v16.77，2026-10-30）：**

**检查结论：** 人机模式**没有**联机「双方都能操作 / 红方回合双方卡死」的问题——`startTurn` 在 AI 回合开始立即 `aiActing=true`，手牌、单位操作、结束回合、装备商店、快捷键均有 aiActing 拦截；AI 结束回合切回人类时释放。黑方/红方先手由 `aiSide` 与 `gameState.turn` 正常推进。

**发现同类视角问题：** 玩家选择红方时（AI 蓝方先手），AI 蓝方回合的手牌区仍按 `gameState.turn` 显示 AI 手牌、敌方手牌区显示玩家自己的手牌；卡池「我方/敌方」也按当前回合方。玩家选蓝方、AI 红方先手时同理。

**修复：**
- `game-state.js` 新增 **`getLocalSide()`**：联机按 `networkMySide()` 优先；人机按 `1 - aiSide`（人类一侧）；热座/本地按 `gameState.turn`。
- `ui.js` 手牌区/费用/国王加减费/狂战士敌方计数/敌方手牌/手牌数统一按 `localSide=getLocalSide()`。
- `ui-overlay.js` 卡池「我方/敌方」切换按 `getLocalSide()`。

**边界：** 联机仍优先网络阵营；人机按人类一侧；热座/本地按当前回合方；AI 行动锁（`aiActing`）完全不变，不改变 AI 的行为/难度/节奏。

**验证：** `verify_v1677.js` **19 项 PASS**（静态 5：getLocalSide/AI回合锁/手牌与卡池入口；版本/文档 6；运行时 8：热座 turn0/1、人机玩家红方 AI 蓝/玩家红回合、玩家蓝方 AI 红/玩家蓝回合、联机客机/房主网络优先）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.77`。浏览器模拟：玩家红方、AI 蓝方回合，手牌区显示红方手牌、敌方显示蓝方 AI 手牌；结束回合按钮被 aiActing 拦截。

**🌐 联机主机选红方后手：回合门禁 / 手牌视角 / 自定义卡组阵营修复（v16.76，2026-10-30）：**

**问题：** 联机创建房间时房主选择红方（后手）后：① 第一个蓝方回合主客机都能操作；② 任意一方结束回合后，红方回合双方都无法操作。

**根因：** `networkHostRoom` 创建 `networkState` 时把 `hostSide` 固定为 0，没有采用房主选择的 `roomInfo.hostSide`。房主实际是红方却被当成蓝方，于是蓝方回合双方 `networkMySide()` 都等于 0、都能操作；结束回合后 `gameState.turn=1`，双方 `networkMySide()` 都不等于 1，又双双被拦截。

**修复：**
- `network.js`：`networkHostRoom` 用 `roomInfo.hostSide` 初始化 `state.hostSide`；房主/客机的 `networkMySide`、`networkGate`、`networkToast`、投降/求和/排行等全部按真实阵营。
- `ui.js`：手牌区按 `localSide = networkMySide()`（联机时本机阵营）展示手牌，费用/国王修正/狂战士敌方计数/敌方手牌/手牌数同步；热座/AI/本地仍按当前回合方。
- `decks.js`：自定义卡组等待室按 `hostSide` 映射 p0/p1——房主红方时房主卡组落 p1、客机落 p0，准备状态/取消/广播同口径，避免卡组与阵营错位。
- 房主蓝方（hostSide=0）的原流程保持不变。

**边界：** `hostSide=0/1` 对称；蓝方回合：红方房主只读、蓝方客机可操作；红方回合反之。手牌仅本机可见本地视角，联机操作入口仍受 `networkGate` 门禁；热座/AI 不受影响。

**验证：** `verify_v1676.js` **26 项 PASS**（静态 6：hostSide 初始化/自定义卡组 hostKey·guestKey/取消广播/手牌 localSide/费用与敌方计数；版本/文档 6；运行时 14：hostSide=1/0 两种阵营在蓝/红回合的 `networkMySide`/`networkGate`/`networkForward('endTurn')` 全部对称 + 自定义卡组房主红方时房主卡组落 p1、客机落 p0 并正确开局）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.76`。浏览器模拟：hostSide=1 蓝方回合房主只读/客机可操作，红方回合反之；手牌区显示本机阵营手牌。

**🌐 联机客机装备商店改为与主机同款面板（v16.75，2026-10-30）：**

**问题：** 联机客机点「装备商店」时走 `networkRequestPrompt` 的纯文本选择弹窗（标题 + 每件装备一行），与主机的 `equip-shop-panel`（图标/名称/费用/简介/完整描述网格）完全不同。

**修复：**
- `equipment.js` 抽出 **`showEquipmentShopPanel(side, available)`**：主机原 DOM/CSS 结构原样保留，主机与新客机共用同一套面板。
- 新客机自己的回合：`showEquipmentShop` 在客机本地渲染同款面板；选中装备后只发送 `{ type:'equipBuy', eqId }`，不再由主机弹纯文本装备列表。主机收到后校验商店/回合并调用 `buyEquipment`，进入与主机一致的「点击己方单位穿戴」状态（棋盘高亮 + 取消装备按钮）。
- `network.js`：新增 `equipBuy`（校验 `equipmentShop` 包含、当前回合方、调用 `buyEquipment`）与 `cancelEquip`（清除客机 pending）；`networkForward` 在 `awaitingEquipmentTarget` 期间只放行 `unitClick` / `cancelEquip`，其它操作仍被主机弹窗门禁拦截。
- `ui.js`：客机商店按钮在自己的回合直接本地 `openEquipmentShop()`，不再转发 `shop`；客机取消装备转发 `cancelEquip`。
- 旧客机兼容：仍发送 `{type:'shop'}` 的旧客机在主机 `networkReplaying` 分支继续走原远端选择弹窗，不影响旧版本。

**边界：** 费用不足 / 没有可穿戴单位 / 非法装备由主机二次校验；客机取消（✕ / ESC / ❌取消装备）同步清除主机 pending，不扣费；主机自己购买流程不变；商店/费用/单位数据来自主机快照。

**验证：** `verify_v1675.js` **27 项 PASS**（静态 8：共用面板/本地分支/旧兼容/网络放行/主机动作/客机按钮/取消；版本/文档 6；运行时 13：主机 equipBuy→点单位扣费穿戴、非法装备忽略、取消、客机 unitClick/cancelEquip 转发、cellClick 拦截、客机与主机面板同 class、选择后发送 equipBuy、modal 释放、主机原流程返回 eqId）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.75`。浏览器模拟实测：客机面板 class 与主机同为 `mode-select-panel equip-shop-panel`，选中装备发送 `equipBuy`；主机进入 awaiting，客机快照后点单位，主机完成穿戴并扣费；取消同步清除。

**🐑 删除替罪羊单位（v16.74，2026-10-30）：**

**需求：** 彻底删除替罪羊，除 `.Attention` 历史文档外不留任何痕迹。

**移除范围：**
- 卡牌数据 `cards.js` 的 `scapegoat` 条目（3级/0费/替死技能）；卡池 **117→116**（可玩 **116→115**）。
- 技能 `skill-config.js` 的 `scapegoatTransfer` 定义 + `setScapegoat` 效果类型；技能定义 **65→64**。
- `skill-effects.js` 的 `setScapegoat` 效果分支、多选空放特判、同化清理中的替死绑定。
- `battle-engine.js` 的「替罪羊替死」整段致死转移逻辑。
- 各初始化/复活/换装/回合开始模板中的 `scapegoatUsed` / `scapegoatProtectorId` 字段（battle-death / game-flow-place / game-flow-turn / equipment / game-state / ui-overlay）。
- AI 跳过技能 `scapegoatTransfer`；两个预设卡组中的替罪羊条目（快攻速推→守卫、控制锁场→法师 补齐，维持每档 20 张 / 共 100 张）。
- 战绩事件 `scapegoat_save`（game-state 分类 + ui-panels 文案/图标）。
- 色欲者谄媚 desc 中「替死」措辞、相关注释。

**当前态文档：** 卡登记表移除行（115 可获取 / 116 含 token）、README / AI_HANDOVER / 更新日志统计（116/115、技能 64）、`play/index.html` 32 处 `?v=16.74`。历史记录（更新日志旧条目、AI_HANDOVER 旧变更、RELEASE_CHECKLIST 旧审计）保留。

**验证：** `verify_v1674.js` **27 项 PASS**（静态零残留/计数/版本/登记/文档、运行时卡池/技能/预设/旧字段不替死/旧日志不归类）；31 个 JS `node --check`；`.Attention` 之外全项目 grep 0 命中。**浏览器实测：** 真实页面 `?v=16.74` 正常加载，`CARD_LIBRARY` 116（可玩 115）、`SKILL_DEFS` 64、卡池无替罪羊；带旧 `scapegoatProtectorId` 的目标受致死伤害正常死亡，没有替死转移。

**🌫️ 掠影爱妃光环改按「造成伤害的位置」判定（v16.73，2026-10-30）：**

**需求（用户反馈）：** v16.72 后确认——掠影不应永久不吃爱妃光环，应按它**造成伤害的位置**是否在爱妃的加成范围内决定。

**修复：**
- `applyAifeiAura(unit, isAttacking, damageType, at)` 新增可选 `at` 位置覆盖：传入时按该位置判定，不传仍按单位自身站位（其它单位行为不变）。
- 取消「掠影攻击加成恒为 0」的旧例外；仅保留**掠影不吃爱妃受法伤 -1** 的防守例外（本次不改变其生存能力）。
- `applyBasicAttackFixedBonuses(..., at)` 透传位置；掠影 AOE 分支传入 `{ row: aoeRow, col: aoeCol }`：
  - 正常攻击：位移后伤害落在目标格 → 按目标格判定（例如身位在光环外、跳进光环内 → **+1**）；
  - 被定身未位移：伤害仍落在目标格 → 仍按目标格判定（不看被定住的身位）；
  - 同格攻击：按自身格判定。
- `ai-eval.js` 的 `aiEstimateDamage` 对掠影改用目标格估算光环，AI 斩杀线与实战一致。

**边界：** 身位在光环内、伤害格在外 → **不加**；身位在外、伤害格在内 → **加**；只有「爱妃前方 1~2 格且同列」才生效（不同列/反向/超出 2 格不加）；掠影仍不吃爱妃法伤减免；其它单位默认按自身站位，v16.72 行为不变；真伤/双鱼座/攻击本体等既有规则不变。

**验证：** `verify_v1673.js` **28 项 PASS**——静态 6（`at` 参数/位置判定/helper 透传/掠影分支/AI 同步/旧例外收敛）；版本/登记/文档 8；运行时 14（身位外/伤害格内 +1、已位移、身位内/伤害格外不加、无爱妃/不同列对照、定身两例、边缘 2 格、城池行拦截、受法伤减免例外、骑士按身位回归、helper 直调、AI 估算 2/1）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.73`。

**浏览器实测（v16.73）：** 真实页面放置爱妃(2,1)/掠影(4,1)/红方士兵(1,1)，选中掠影 UI 点击攻击 → 掠影位移到 (1,1)、士兵 **20→18（2 伤）**、战报「增伤1」；随后爱妃(4,1)/掠影(3,1)（身位在光环内）再攻击 (1,1) → 士兵 **20→19（1 伤）**、战报「增伤0」，确认按伤害格而非身位判定。

**登记：** 掠影 `CARD_LAST_CHANGED` / 卡登记表 → **v16.73**（图鉴「🕐 最新」排序前列）。

**💪 大力士普攻吃不到爱妃加成 + 全部普攻分支攻击侧加成统一归口（v16.72，2026-10-30）：**

**问题（用户反馈）：** 爱妃站在大力士身后同列 1~2 格（光环范围）内时，大力士普攻仍只造成 **2** 点物伤，没有吃到爱妃光环的 +1。

**原因：** `performHerculesAttack` 是 `performAttack` 的提前分支，自行计算「鼓舞 → 祭献 → 酒类翻倍」后直接进入伤害链，漏掉了通用普攻路径末段的「**爱妃光环 → 反击增伤 → 炽炎加成**」。同类问题历史上已在鞑靼铳枪（v16.15）出现过一次——只要提前分支复制一份加成代码，就有漏算风险。

**修复：**
- `battle-engine.js` 新增唯一入口 **`applyBasicAttackFixedBonuses(attacker, dmg, bonusType, log)`**：顺序固定为「爱妃光环 → 反击增伤 → 炽炎加成」，与通用普攻末段完全同序；一次性 `counterBonus` 用后清零，`blazeBonusDmg` 持续整个蓄力释放回合不清零。
- **大力士**接入该函数：光环范围内 2 → **3**，战报/伤害提示同步为实际扣血；光环外仍为 2。
- 为避免其它提前分支继续各写一份，把 **镜中人 / 掠影 / 银运 / 骑士 / 双刀·三刀 / 旋斧人 / 火神强化 / 水瓶座 / 剑客 / 巫师转嫁 / 标枪手突刺 / 双剑延迟AOE / 通用普攻 / 攻击本体** 全部改调同一函数（掠影当时仍保留旧例外，v16.73 已改为按造成伤害的位置判定；鞑靼铳枪保留自有分段等价逻辑；各分支既有的「光环在翻倍前/后」顺序不变）。这样后续再新增攻击侧加成或普攻分支，不需要逐分支补代码。

**边界：** 无爱妃 / 不同列 / 超出 2 格 / 爱妃在大力士前方 → 仍为 2；大力士攻击前一格或后一格均按**大力士自身位置**判定光环；真伤（戟兵/猫/🔪）与双鱼座固定伤害仍不吃光环；鼓舞/祭献/酒类/反击/炽炎顺序不变；爱妃受法伤 -1 不变；攻击本体口径不变。

**验证：** `verify_v1672.js` **66 项 PASS**——静态归口 23（helper 定义/顺序/清零、15 条普攻分支接入、鞑靼自有逻辑、调用点数、aura 调用点）；版本/登记/文档 8；运行时 35（大力士 8：光环内/无爱妃/不同列/反向/2 格/3 格/身后目标/伤害提示；全加成顺序 2：`(2+1+1)×2+1+2+1=12`、一次性消费；其它分支 13：镜中人/骑士/双刀/三刀/旋斧人/火神/水瓶座/剑客/士兵/突刺/银运/鞑靼/掠影特殊；真伤/双鱼/本体 4；AI 估算 2；通用其它加成 5：法术/反击/炽炎/士兵首击/🔪真伤守护）。31 个 JS `node --check` 通过；`play/index.html` **32 处** `?v=16.72`。

**浏览器实测（v16.72）：** 本地静态服务加载 `?v=16.72` 真实页面；放置爱妃(4,1)/大力士(3,1)、红方士兵(2,1)，选中大力士后 UI 点击士兵 → 士兵 **20→17（3 伤）**、战报「士兵 受到 3 伤害」、提示「⚔️ 大力士 攻击造成 3 伤害」；把爱妃换到不同列再攻击 → **20→18（2 伤）**。摔投确认弹窗照常出现，取消后仅造成伤害。

**登记：** 大力士 `CARD_LAST_CHANGED` / 卡登记表 → **v16.72**（图鉴「🕐 最新」排序前列）。

**👑 费用徽章加减费改为 -1 白字 / +1 红字（v16.71，2026-10-30）：**

**反馈：** v16.70 的白色小底块看起来突兀。
**调整：** 仅改 CSS——去掉白色底块；`-1` 本身改为白字、`+1` 本身改为红字（`#ff5252`），直接压在徽章绿色/灰色底上，并用细描边保证可读；有加减费时徽章仍为胶囊形。费用数值、加减逻辑均不变。

**验证：** `verify_v1671.js` **14 项 PASS**；无 JS 改动。

**👑 国王加减费在手牌费用徽章上看不见（v16.70，2026-10-30）：**

**问题：** 手牌费用徽章可放置时背景为绿色（`#22c55e`），而费用修正 `.cost-down` 原色为 `#00cc00`，与底色几乎同色，导致「1-1」里的 `-1` 看不见；`.cost-up` 的 `#ff4444` 在绿色/灰色底上对比度也不足。

**修复：** 仅改 CSS——改为白色小底 + 深色字（深红/深绿），不再依赖与徽章底色做对比；有加减费时费用徽章由圆形变胶囊（`:has` 宽度自适应）。费用数值、加减逻辑、扣费判定均不变。

**验证：** `verify_v1670.js` 通过；无 JS 逻辑改动。

**🍷 联机选择弹窗被直接取消 + 送酒可加成真伤（v16.69，2026-10-30）：**

**问题 1（斩月/联机）：** `showSelect` 转发时把 `opts`（含 `aiChoice` 函数）原样交给 `networkRequestPrompt`；PeerJS 二进制序列化不支持 function，`conn.send` 抛错被 catch 后立即 `resolve(-1)`，于是斩月只弹「取消斩月技能」——所有带 `aiChoice` 的联机选择弹窗（色欲者转化、猎手秒杀、巫师转移等）都会直接取消。
**修复 1：** `networkRequestPrompt` 发送前对 payload 做 JSON 安全化（剔除函数/undefined 字段），弹窗正常到达客机。

**问题 2（送酒）：** 真伤攻击（戟兵/猫/🔪）在 `performAttack` 中被 `isTrueDamageAttacker` 整段排除，`nextAttackDouble`（送酒）不生效。
**修复 2：** 新增 `canApplyWineDouble`；真伤攻击也可吃「下次攻击×2」（其余物伤/法伤加成仍不吃），非真伤逻辑不变。

**验证：** `verify_v1669.js` **21 项 PASS**（含函数载荷的联机弹窗、戟兵真伤 2→4、登记表/文档）；31+ JS `node --check`。

**登记：** 调酒师 `CARD_LAST_CHANGED` / 卡登记表 → **v16.69**。

**💋 联机模式色欲者死亡转化没有弹窗（v16.68，2026-10-30）：**

**问题：** 色欲者「被移除时可夺舍带邪吻友方」的 `showSelect` 没有指定决策方，联机时 `decisionSide` 默认取 `gameState.turn`。当色欲者**死在对手回合**（例如被对手攻击打死），弹窗会被路由到对手（或对端拿不到弹窗），拥有方根本没有「转化谁 / 不转化」的选择，直接按取消（-1）走「未转化，正常移除」——表现为「默认不转化被打死」。

**修复：** 在色欲者转化 `showSelect` 之前加 `if (networkActive()) networkPromptSide = unit.side;`（与猎手亡语秒杀同一处理），把弹窗强制路由到色欲者拥有方：客机的色欲者死在主机回合 → 客机收到弹窗；主机的色欲者死在客机回合 → 主机收到弹窗。

**边界：** 热座/人机行为不变（AI 方仍自动选第一个转化，人类方照常弹窗）；超时（40s）或选「不转化」仍按未转化回卡池；邪吻标记/悬赏结算逻辑不变。

**验证：** `verify_v1668.js` **15 项 PASS**（静态检查弹窗前设置决策方、联机路由行为测试、版本/文档/登记表）；30 JS `node --check` 通过。

**📦 PeerJS 改为本地加载（v16.67，2026-10-30）：**

**背景：** 联机所需的 PeerJS 客户端库此前由 `network.js loadPeerJS()` 在点击「远程联机」时从 jsdelivr CDN 动态注入；当前网络下 `cdn.jsdelivr.net` 不可达（`ECONNRESET` / 浏览器 `Failed to fetch`），会直接卡住联机入口。

**改动：**
- 新增 `play/js/peerjs.min.js`（PeerJS 1.5.4，`window.Peer` 全局导出）。
- `play/index.html` 在游戏脚本之前加入 `<script src="js/peerjs.min.js?v=16.67"></script>`，页面加载即就绪，不再等待 CDN。
- `network.js loadPeerJS()` 保留兜底：检测到 `Peer` 已存在时立即返回 `true`；仅当本地脚本缺失时才尝试 CDN。
- `play/index.html` 全部 `?v=` → 16.67（31 个原资源 + peerjs.min.js，共 32 个）。

**边界：** 离线/本地打开也能加载 PeerJS；本地脚本加载失败时仍回退 CDN；联机 host/port/path/secure/key 等配置不变。

**验证：** `verify_v1667.js` **18 项 PASS**（脚本标签顺序、32 处版本、`window.Peer` 运行时导出、loadPeerJS 短路、文档）；30 JS `node --check` 通过；公网 `peerjs.min.js` 200、index 16.67。

**🌐 联机信令改走 Nginx /peerjs/ + 服务端 key（v16.66，2026-10-30）：**

**服务器（阿里云 ECS 203.0.113.10 / 宝塔面板）：**
- 重建 `peerjs-server` 容器：`-p 127.0.0.1:9000:9000`（不再 `0.0.0.0`），启动参数 `--key peerjs_xstuc3 --allow_discovery=false --concurrent_limit 500 --proxied=true`；镜像 Entrypoint 已是 `node peerjs.js`，**未**重复追加该命令。
- Nginx 站点 `203.0.113.10`（darkagesaga.com）新增 `location /peerjs/ { proxy_pass http://127.0.0.1:9000/; ... Upgrade/Connection ... }`，保留旧 `location /peerjs` 用于 `/peerjs/id` 探活；`nginx -t` 通过并 reload。
- 公网验收：`https://darkagesaga.com/peerjs/id` → 200 UUID；WSS `/peerjs/peerjs?key=...` → 101 Switching Protocols。

**前端（`play/js/network.js`）：**
- `PEERJS_SERVER_PATH = '/peerjs/'`、新增 `PEERJS_SERVER_KEY = 'peerjs_xstuc3'`，`peerJSOptions()` 传入 `key`；host/port/secure 保持 `darkagesaga.com` / 443 / true。
- `play/index.html` 31 处 `?v=` → 16.66。

**边界：**
- 旧缓存前端（key=peerjs、path=/）在新服务端 key 下无法建立 WS，刷新页面加载 16.66 后恢复。
- 9000 仍仅监听 `127.0.0.1`，阿里云安全组保持封禁；公网只经 443/WSS。
- key 会出现在公开 JS 中，仅用于 PeerServer 校验，不是秘密；真正加固是回环监听 + 安全组 + WSS。
- 服务端只做信令，P2P/TURN 逻辑不变；`--allow_discovery=false` 时 `/peers` 返回 401。

**验证：** `verify_v1666.js` 23 项 PASS；30 JS `node --check`；公网 HTTP/WSS 实测。已知问题（既有）：PeerJS 客户端库仍从 jsdelivr CDN 加载，当前网络不可达，建议后续自托管 `play/js/peerjs.min.js`。

**🌐 联机本地提示不再弹到对方屏幕（v16.65，2026-10-30）：**

**问题：** 主机在线期间 `showToast` 都会通过 `networkToast` 发给客机，而客机端的 toast 不会反向发给主机。于是**主机在客机回合乱点**（选牌/取消/重新开局/测试模式等）时，本端的这些提示会弹到客机屏幕上（如「⏳ 对方操作中，无法选中手牌」）；客机在主机回合乱点则不会打扰主机。

**修复：**
- `network.js` 的 `networkToast` 增加同步条件：只有 **①主机自己的回合**（`gameState.turn === hostSide`）、**②正在重放客机转发的操作**（`networkReplaying`）、**③回合开始自动结算**（`networkTurnSetupDepth`）才回传客机；其余（主机等待时乱点产生的本地提示）只在本端显示。
- `game-flow-turn.js` 把 `startTurn` 拆为 `_startTurnBody` + 外层包装，结算期间开/关 `networkTurnSetupBegin/End`，保证客机自己回合开始的事件（蓄力释放/复活等）仍会回传客机。
- 若干纯本地 UI 提示改用 `showLocalToast`（永不回传）：「对方操作中，无法选中手牌」、手牌选中/取消选中、联机中重新开局/使用测试模式的拦截、数字键/Alt 快捷键的本地提示、图鉴缺失提示、AI 行动中提示等。

**边界：**
- 主机自己的回合：toast 照常同步（不变）；
- 重放客机操作（客机选单位/移动/技能/装备/弃牌等）：反馈照常回传客机；
- 客机回合开始自动结算（蓄力释放/复活等）：照常回传；
- 客机端 toast 本来就不回传主机（保持）；`showLocalToast` 永不回传；热座/离线模式行为不变；
- 连杀特效走同一条 `networkToast`，主机等待态同样不回传。

**涉及文件：** `play/js/network.js`、`game-flow-turn.js`、`ui.js`、`ui-overlay.js`、`test-panel.js`、`play/index.html`（31 处 `?v=` → 16.65）。
**验证：** `verify_v1665.js` **27 项全 PASS**（网络层放行/拦截 9、startTurn 包装 5、本地提示改用 showLocalToast 7、版本 2、文档 4）；30 JS `node --check` 通过；浏览器实测主机等待态 toast 不再发送、主机回合与重放仍发送。

**🔱 标枪手突刺 AOE 改为「所在格 + 前一格」（v16.64，2026-10-30）：**

**需求：** 突刺的 AOE 范围改为「突刺后的所在格和前一格」（原来只打前一格）。

**改动：**
- `skill-charge.js` 的 `performSpearmanThrustEffect`：AOE 目标改为「突刺后的所在格（`caster.row/col`）+ 前一格（`frontRow/col`）」两格内的敌方（仍排除不可选中的双鱼座）；「有敌人时只打单位、两格都没有才打本体」的判定沿用；战报与落空提示同步为「所在格与前一格」；击杀统计与「击杀刷新攻击次数」对两格目标统一累计。
- `skill-config.js` 技能描述、`cards.js` 卡面描述同步为「突刺后所在格与前一格」。
- `ai.js` / `ai-eval.js`：AI 判断是否值得使用突刺时，把「所在格有敌人」也计入（与 AOE 口径一致）。
- `CARD_LAST_CHANGED` 标枪手 → v16.64；卡登记表同步。

**边界：**
- 原地突刺（未突进）：命中所在格 + 前一格；
- 突进后：命中突进后的所在格 + 新的前一格；
- 只有所在格有敌人、前方是空城池 → 打单位、不打本体；
- 两格都无敌人且前方是城池 → 仍打本体（回归）；
- 双鱼座仍不计入 AOE（v16.63 口径不变）；
- 两格击杀都计入「击杀刷新攻击次数」；
- 有强化普攻时不能普攻、技能扣次数等前置不变。

**涉及文件：** `play/js/skill-charge.js`、`skill-config.js`、`cards.js`、`ai.js`、`ai-eval.js`、`game-state.js`、`play/index.html`（31 处 `?v=` → 16.64）。
**验证：** `verify_v1664.js` **26 项全 PASS**（行为/边界 13：原地与突进后两格命中、只有所在格有敌人、两格无敌人打本体、双鱼座回归、两格击杀刷新；源码/卡面/登记 6；版本 2；文档 5）；30 JS `node --check` 通过；浏览器实测所在格+前一格双目标同时掉血。

**🌊 双鱼座不再阻挡攻城 / 不计入「就近原则」（v16.63，2026-10-29）：**

**需求：** ①我方城池内只有双鱼座时，不应阻挡敌方攻击本体；②双鱼座与敌方重合、或挡在路径上时，「就近原则」应排除这个不可选中单位。

**问题：** 攻击本体 / 就近 / 嘲讽 / 蓄力 / 突刺等判定都把双鱼座当成普通敌人：城池格里的双鱼座被算作守军（近战、远程、公主、斧兵/弩手/重斧兵、标枪手突刺全部被挡），路径上的双鱼座被算作「更近的敌人」阻挡后方真实目标；而双鱼座实际无法被伤害/击杀，导致这些组合下永远打不到本体或真实目标。

**修复：** 所有「阻挡 / 就近」判定统一排除双鱼座（不可选中单位）：
- `battle-engine.js`：`canAttackBase`（近战阻挡、远程城池行守军、公主路径）三处；`enforceAttackTarget` 嘲讽阻挡；`performAttack` 就近 `nearerEnemy` 与阻挡循环；`isNerdJamValidAttack`（四眼仔「本次攻击是否有效」）两处阻挡。
- `skill-charge.js`：斧兵/弩手/重斧兵「敌方城池有敌人」六处（开始蓄力 3 + 结算阶段 3，结算也不会改打双鱼座）；弩手蓄力「更近敌人阻挡」两处；标枪手突刺前方敌人列表（城池内只有双鱼座时改打本体）。
- `targeting.js`：蓄力点击解析新增 `findChargeEnemyAt`（排除双鱼座，点城池格会正确进入打本体）；`nearestOnly` / 飞扇就近过滤排除双鱼座。
- `ui.js`：攻击高亮「更近敌人」阻挡排除双鱼座。
- `game-flow-turn.js`：龙兵就近选格排除双鱼座（自身格只有双鱼座时改打正前方真实敌人）。
- `skill-effects.js` / `ai-eval.js`：风女风暴冲击的「最近敌人」、目标列表与 AI 风女评估的敌人列表都排除双鱼座。
- 卡面 desc 补「不会阻挡敌方攻击本体，也不计入敌方的攻击「就近原则」」；`CARD_LAST_CHANGED` 双鱼座 → v16.63。

**边界：** 城池格「双鱼座 + 真实守军」仍阻挡（真实守军照常要先消灭）；多个双鱼座同格同样不阻挡；双鱼座自身生命/免疫逻辑不变（不会成为伤害目标）；龙兵/嘲讽/弩手蓄力/技能 nearestOnly/风女等就近口径一致；普通单位阻挡行为不变。

**涉及文件：** `play/js/battle-engine.js`、`skill-charge.js`、`targeting.js`、`ui.js`、`game-flow-turn.js`、`skill-effects.js`、`ai-eval.js`、`cards.js`、`game-state.js`、`play/index.html`（31 处 `?v=` → 16.63）。
**验证：** `verify_v1663.js` **55 项全 PASS**（需求①「城池内只有双鱼座不阻挡攻城」20 项；需求②「就近/阻挡排除双鱼座」12 项；源码/卡面/登记 16 项；版本 2 项；文档 5 项）；30 JS `node --check` 通过；浏览器实测城池内只有双鱼座时近战/斧兵蓄力/标枪手突刺均可攻城，同格/路径上的真实敌人可被普攻命中。

**⚔️ 武器商攻速加持改为「每单位每回合一次」（v16.62，2026-10-29）：**

**问题：** `recheckAllWeaponSmithBuffs` 在「离开武器商格」时只清掉 `weaponSmithBoosted` 图标、**不回滚攻击次数**；同回合再次重合时又满足 `hasSmith && !weaponSmithBoosted` → 再乘一次 ×2。于是「先重合 → 分开 → 再重合」会把剩余攻击次数刷成 ×2 又 ×2（1 → 2 → 4），单回合内可以无限刷。

**修复：**
- 新增单位字段 `weaponSmithBuffedThisTurn`（本回合是否已吃过武器商加成）：`startTurn` 开始按阵营整体重置；`recheckAllWeaponSmithBuffs` 只在为 `false` 时 ×2 并置 `true`，本回合已加持过再次进格只恢复 ⚙️ 图标、不翻倍；离开格仍保留本回合已获得的攻击次数（原有设计不变）。
- 三条加持入口统一口径：回合开始同格、动态 recheck、两条放置路径（放武器商 / 放单位进武器商格）都按同一标记判断；多武器商同格也只算一次。
- 「离开武器商范围」战报改为「（本回合已获得的攻速加成保留，剩余 N 次攻击）」，不再用误导的「攻速恢复」。
- 卡面描述补充「同一单位每回合只加成一次（分开再重合不会再次翻倍）」；`CARD_LAST_CHANGED` 武器商 → v16.62。

**边界：**
- 同格重复 recheck 不会叠加（多次调用保持 ×2 一次）；
- 同回合分开再重合保持已得次数（1→2 后不再 2→4）；
- 攻击次数为 0 的单位 0×2=0，仍记账，不会凭空补出攻击；
- 双武器商同格只 ×2 一次；
- 敌方单位 / 非当前回合方不受影响；武器商死亡后已获得的加成保留、只清图标；
- 下个我方回合重置后可再次加成一次。

**涉及文件：** `play/js/game-flow.js`、`play/js/game-flow-turn.js`、`play/js/game-flow-place.js`、`play/js/cards.js`、`play/js/game-state.js`、`play/index.html`（31 处 `?v=` → 16.62）。
**验证：** `verify_v1662.js` **39 项全 PASS**（recheck 核心 14、回合准备阶段边界 2、真实放置路径 7、源码/卡面/登记 9、版本 2、文档 5）；30 JS `node --check` 通过；浏览器实测「重合→分开→再重合」攻击次数保持 2（不再 4）。

**🪶 苍鹰之羽穿戴当回合立即攻速 +1（v16.61，2026-10-29）：**

**问题：** 永久装备效果只增加 `unit.extraAttacks`，而 `attacksLeftThisTurn` 只在下个我方回合开始时按 `1 + extraAttacks` 重算；因此中途穿上苍鹰之羽的**当回合攻速没有 +1**，要等下回合才生效（玩家口径：装备上的那个回合就该 +1）。

**改动：**
- 新增 `applyExtraAttacksImmediately(unit, extraBefore)`：比较装备前后 `extraAttacks` 的差值，仅当 `delta > 0` 时把差值补进本回合剩余攻击次数（`attacksLeftThisTurn`），并写一条战报「🪶 … 装备攻速生效：本回合攻击次数 +1（剩余 N 次）」。
- 接入三条穿戴路径：`equipUnit`（玩家/热座）、`showEquipmentShop` 的联机客机购买分支（主机代执行）、`aiUseEquipment`（AI 局内购买）。
- 苍鹰之羽 `desc` 补「（穿戴当回合立即生效）」；回合开始的重算逻辑不变（仍按 `1 + extraAttacks + 绫罗`）。

**边界：**
- 已用完攻击次数（0）再穿 → 本回合补 1 次（可再攻击一次）；
- 自带额外攻速的卡（三刀 `extraAttacks=2`、本回合 3 次）→ 只按差值 +1（3 → 4），不重复叠加；
- 非攻速装备（如甘泉）差值 0 → 攻击次数不变、不写「攻速生效」日志；
- 重复穿戴 / 非本回合方 / 龙兵 token / 双鱼座 / 费用不足 → 均被拒绝且不改变攻击次数；
- `attacksLeftThisTurn` 缺失的旧快照按 0 处理 → +1；
- 复活与回合开始重算路径（`revivePendingUnits` → `startTurn` 的 `1 + extraAttacks`）不受影响，不会双加。

**涉及文件：** `play/js/equipment.js`、`play/index.html`（31 处 `?v=` → 16.61）。
**验证：** `verify_v1661.js` **39 项全 PASS**（helper 4、玩家穿戴与边界 17、端到端攻击 3、联机客机购买 2、AI 购买 2、源码 5、版本 2、文档 4）；30 JS `node --check` 通过；浏览器实测穿戴当回合攻击次数 1→2 且可连打两次。

**🐉 龙兵攻击本体修复为 2 点（v16.60，2026-10-29）：**

**问题：** 龙兵站到玩家城下攻击本体时，`applyBaseAttackDamage()` 内部已按 `players[enemySide].hp -= dmg` 扣血，`tryDragonAttack` 之后又执行一次 `players[0].hp -= dmg` → 一次攻击实际掉 **4** 点，而战报仍写「造成 2 点伤害」，与卡面「2 物伤」不符（v11.79「改走本体伤害函数」时遗留）。

**修复：**
- `game-flow-turn.js` 的 `tryDragonAttack`：删除外层二次扣血，改为「函数内已扣 → 这里只做 0 下限夹取」；仅当 `applyBaseAttackDamage` 不存在（旧快照/极端兜底环境）时才手动扣一次，避免兜底路径完全不掉血。
- 战报 / 飘字 / `baseDamage` / `totalDamage` / 致死结算口径不变；本体生命不会出现负数。

**边界：**
- 两只龙兵同回合各打一次 = 各 2 点（10 → 6），总伤害 4；
- 第 2 行的龙兵先推进到城下、同回合复查再打本体 = 仍只 2 点；
- 正前方有我方单位时优先打单位，本体不掉血；
- 致死一击（本体 2 → 0、1 → 0）夹到 0 且只结算一次；
- 打单位（2 点物伤）与推进日志完全不受影响。

**涉及文件：** `play/js/game-flow-turn.js`、`play/index.html`（31 处 `?v=` → 16.60）。
**验证：** `verify_v1660.js` **30 项全 PASS**（打本体 6、两只龙兵 3、推进后打本体 2、前方有单位 2、致死与夹 0 共 5、无本体函数兜底 1、回归 2、源码 3、版本 2、文档 4）；30 JS `node --check` 通过。

**🐉 龙兵无效行动不再写战报（v16.59，2026-10-29）：**

**需求：** 单人无限模式下，龙兵每个敌方回合只要「打不到人、也走不动」就会往战报写一条带坐标的失败提示；被普通单位挡住时每回合都刷，长局刷屏。要求删掉这条失败日志。

**改动：**
- `game-flow-turn.js` 的 `dragonSoldierAct`：删除行动循环之后的那条失败战报（整条 `addLog` 移除）。龙兵本回合无动作时**静默结束**——不写战报、不进复盘事件（`matchEvents`）、不写联机日志缓冲、不弹 toast。

**边界处理：**
- 行动循环本身不变：`attacked` / `moved` 标记仍防止重复攻击/移动，最多 4 次复查后 `break`；
- 龙兵移动中被地雷 / 白羊座踩踏 / 反击击杀 → 仍走死亡中断 `break`，不会再基于已离场单位输出任何后续条目；
- 被定身、生成当回合待机、被赫菲斯托斯方块 / 堆叠容量 / 城池行边界挡住等所有「无法行动」路径一律静默，且不抛错；
- 真实行动日志（范围攻击 / 攻击本体 / 推进）与 `baseDamage` / `totalDamage` 统计完全保留；
- 未新增任何 `console.*` 调试输出。

**涉及文件：** `play/js/game-flow-turn.js`、`play/index.html`（31 处 `?v=` → 16.59）。
**验证：** `verify_v1659.js` **38 项全 PASS**（静默路径 16 项：谄媚阻断 / 定身 / 赫菲斯托斯方块 / 堆叠容量满 / 待机 / 眩晕 / 已阵亡 / 已离场 / 连续 3 回合受阻 0 条战报；真实行动保留 11 项：范围攻击 / 推进 / 打本体 / 踩雷致死 / 踩踏致死；源码 5 项；版本 2 项；文档 4 项）；30 JS `node --check` 通过。

**🐉 无限龙兵模式：MVP 排除龙兵 + 龙兵可进入可重合单位格（v16.58，2026-10-29）：**

**需求：**
1. 无限龙兵模式的 MVP 单位不应评选龙兵（敌方专属 token）。
2. 龙兵应能进入「只含可与敌方重合的我方单位」的格子。

**改动：**
- `ui-panels.js` 的 `calculateMVP` 新增 `isDragonSoldierEntry`：伤害/击杀两处累计与最终评选均跳过龙兵；**伤害/击杀统计本身保留**，只是不参与 MVP。
- `game-flow-turn.js` 的 `tryDragonMove` 敌方占格检查改为 `hasBlockingEnemyAt(nextRow, unit.col, unit.side, unit)`：目标格只有可重合我方单位（掠影/影舞姬/镜中人/机车党/游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/被驮友方/双鱼座）时放行；含任一普通我方单位仍阻挡；容量/城池行/赫菲斯托斯方块/定身规则不变。
- 移动后按普通单位口径处理：踩雷 → 白羊座重合踩踏 → 纱琳定身。`tryDragonMove` 改 async；`dragonSoldierAct` 循环增加死亡中断，龙兵被踩雷/白羊踩踏击杀后不会继续攻击或移动。
- 龙兵卡面 desc 同步「可进入只含可与敌方重合的我方单位的格子」。

**涉及文件：** `play/js/ui-panels.js`、`play/js/game-flow-turn.js`、`play/js/cards.js`、`play/index.html`（31 处 `?v=` → 16.58）。
**验证：** `verify_v1658.js` **40 项全 PASS**（MVP 5 项；龙兵移动/阻挡/雷格/10 张可重合卡/混合同格/容量/城池行/方块/定身 20 项；白羊踩踏去重、离开重置、再次触发、击杀移除 7 项；死亡不攻击 1 项；源码/版本 7 项）；30 JS `node --check` 通过；浏览器实测 `?v=16.58` 正常，龙兵进入带盾白羊格后 6→3，MVP 排除龙兵并选出士兵。

**🦴 断脊提升至 25% 生命上限物伤（v16.57，2026-10-28）：**

**需求：** 断脊的额外物伤由目标生命上限 **15%** 提升到 **25%**（仍向上取整）。

**改动：**
- `battle-engine.js` 断脊结算：`Math.ceil(targetMax * 0.15)` → `Math.ceil(targetMax * 0.25)`。
- `equipment.js` 的 `short` / `desc` 同步为 25%；AI 装备价值注释同步（数值权重不变）。
- 其余规则不变：仅普通攻击/强化普通攻击触发；纯技能与攻击本体不触发；命中即触发（与主伤害是否被抵消无关）；派生伤害不吃攻击侧加成。

**涉及文件：** `play/js/battle-engine.js`、`play/js/equipment.js`、`play/index.html`（31 处 `?v=` → 16.57）。
**验证：** `verify_v1657.js` **15 项全 PASS**（上限 10/12/13/4 的真实伤害链、无装备/纯技能/防重入边界、装备文案、源码与版本）；30 JS `node --check` 通过；浏览器实测装备描述为 25%，上限 10 的目标主伤害 1 + 断脊 3 后剩余 6。

**🐗 鞑靼·野蛮意志不受水瓶座技能封锁限制（v16.56，2026-10-28）：**

**问题：** 水瓶座的技能封锁（`aquariusDisabledThisTurn`）统一拦截所有声明式技能，连鞑靼的野蛮意志也会被挡；但野蛮意志本身就是「被控制时也可使用」的霸体/净化技能，玩家口径要求它不应被水瓶座封锁限制。

**修复：**
- `SKILL_DEFS.savageWill` 新增 `ignoresAquariusLock: true`。
- `checkSkillLock(unit, def)` 的水瓶座判断加入豁免：只有 `unit.aquariusDisabledThisTurn && !(def && def.ignoresAquariusLock)` 才拦截。
- **只豁免该技能**：镜中人换位/碎镜/回绫罗等无 `def` 的按钮式操作、以及其它单位的声明式技能仍照常被水瓶座封锁；眩晕/沉默/致盲按 `usableWhileControlled` 原规则，冷却/本回合已用/野蛮意志持续中不可刷新等前置也照常生效。
- 仅放行施放，不额外清除水瓶座标记本身。
- 卡面与技能描述同步「被控制或水瓶座封锁时也可使用」。

**涉及文件：** `play/js/skill-config.js`、`play/js/cards.js`、`play/js/game-state.js`、`play/index.html`（31 处 `?v=` → 16.56）。
**验证：** `verify_v1656.js` **39 项全 PASS**（标记与描述、真实 `checkSkillLock`/`checkSkillPrerequisites`、玩家与 AI 真实施放、水瓶座+眩晕/沉默/致盲组合净化、其它单位/无封锁回归、冷却/已用/持续中等前置、源码与版本同步）；30 JS `node --check` 通过。

**🎃 稻草人吸引落点检查（v16.55，2026-10-28）：**

**问题：** 稻草人的 `pullToCaster` 直接把前一横行所有敌人的坐标改为 `稻草人前方格`，没有判断落点是否已有**不能与敌方重合**的友方单位，导致普通友方站在落点时敌人仍会被塞进同一格。

**修复：**
- 吸引前调用 `hasBlockingAllyAt(attractRow, attractCol, caster.side, null, t)`。
- 落点有普通友方，且**被吸引的敌方自身不能与友方重合** → 该敌人不被吸引，日志/Toast 提示「目标格有无法与敌方重合的友方单位」。
- **被吸引的敌方自身可与友方重合（双鱼座/镜中人/被驮等）** → 即使落点是普通友方，仍允许进入。
- 可重合友方（白羊座/双鱼座等）、待复活尸体、镜像不阻挡；白羊座等**位移免疫**仍优先拦截。
- `scarecrowAttract.preCheck`：如果前方所有敌人都被阻挡，直接拒绝释放，避免空耗技能。
- 被阻挡时不触发地雷/白羊踩踏等落点后续效果。
- 增加吸引目标越界兜底。
- 稻草人卡面描述同步补充该限制。

**涉及文件：** `play/js/skill-effects.js`、`play/js/cards.js`、`play/js/game-state.js`、`play/index.html`（31 处 `?v=` → 16.55）。
**验证：** `verify_v1655.js` **19 项全 PASS**；浏览器 effect 实测普通友方时普通敌人留在 (3,1)，白羊座时被吸到 (3,0)。

**🃏 出牌数 / 击杀数统计修复 + 移除组合技界面（v16.54，2026-10-28）：**

**问题：**
- 出牌数按日志含「放置」统计：骷髅分裂会多算 1 次、禁卫提示「不能放置」会误算，无中生有/鼠疫/护盾等功能卡又完全漏算。
- 击杀数按「（蓝方）被消灭 + 被红方…击杀」日志解析，鼠疫等直接扣血路径没有击杀归属。
- 结算页面仍显示「组合技」，但组合技日志只由 AI 连携产生，人类几乎永远为 0，且 AI 点评/关键事件也会出现组合技。

**修复：**
- 出牌数改为在实际消耗点 `statAdd(..., 'cardsPlayed', 1)`：`placeUnit`、`useWuzhong`、`applyPlagueCell`、`tryUseShieldToAbsorb`（AI/玩家）；`updateMatchStats` 的 card_play 分支不再计数。
- 击杀数改为 `removeUnit` 死亡落点直接 `statAdd(killerSide, 'unitsKilled', 1)`，同步 `comebackKills`；移除日志解析。
- 鼠疫直接击杀前设置 `lastDamageDealer={name:'鼠疫',side:ownerSide}`，使瘟疫击杀有归属。
- 结算面板删除「组合技」行；AI 点评、关键事件、战术亮点不再生成组合技内容。

**涉及文件：** `play/js/game-flow-place.js`、`play/js/skill-charge.js`、`play/js/battle-shield.js`、`play/js/battle-death.js`、`play/js/game-state.js`、`play/js/ui-overlay.js`、`play/js/ui-panels.js`、`play/index.html`（31 处 `?v=` → 16.54）。
**验证：** `verify_v1654.js` **14 项全 PASS**；浏览器实测：士兵放置 cards=1、骷髅分裂 3 个单位仍 cards=1、击杀 1:0、AI 点评无组合技。

**🛡️ 内联 SVG favicon（v16.53，2026-10-28）：**

- `play/index.html` 的 `<head>` 新增内联 SVG favicon，无外部图片文件。
- 64×64 viewBox：深黑圆角底 + 金色细边框 + 紫色魔法环/弧线 + 金色长剑（剑脊高光、护手、皮革剑柄、紫宝石剑首）+ 右上星芒。
- 使用 `data:image/svg+xml,...`，颜色统一 `rgb()` 避免 `#` 截断；`<`/`>` 编码为 `%3C`/`%3E`；`type="image/svg+xml" sizes="any"`。
- 浏览器验证：`Image` 加载成功、解码 SVG 完整、剑与魔法环路径存在。

**📉 弱化覆盖手工构造的伤害来源（v16.52，2026-10-28）：**

**问题：** `applyDamageWithSource` 的弱化判断只看 `source.weakenedTurns`。但技能伤害经常手工构造 source（镜中人换位路径伤害只带 `id/cardName/dmgType/fromSkill`，没有 `weakenedTurns`），所以被弱化的镜中人换位仍能对路径敌人造成 1 伤。机车党碰撞、滑步、自爆等同类构造 source 的路径也有同样风险。

**修复：**
- 弱化检查前按 `source.id` 反查 `gameState.units` 中的真实单位，用真实单位的 `weakenedTurns/cardName` 判断；找不到真实单位时回退 `source.weakenedTurns`。
- 蓄力单位（斧兵/弩手/重斧兵/双剑）继续豁免，与普攻/蓄力现有规则一致。
- 弱化时镜中人仍可换位/回血（技能本身不取消），但路径伤害为 0；总伤害同步不增加。

**涉及文件：** `play/js/battle-engine.js`、`play/index.html`（31 处 `?v=` → 16.52）。
**验证：** `verify_v1652.js` **12 项全 PASS**；浏览器实测弱化换位：敌人 3→3、总伤 0；未弱化对照：敌人 3→2、总伤 1。

**🔒 「我不清楚角色机制」说明浮层背景滚动锁（v16.51，2026-10-28）：**

**问题：** 说明浮层是 fixed 覆盖层，但打开后没有锁定 body 滚动，也没有拦截遮罩上的滚轮/触摸滑动，桌面和手机都会把下面的棋盘、日志一起滚动。

**修复：**
- 打开时记录 `scrollY` 与 body 原有的 `overflow/position/top/left/right/width`，加 `detail-help-scroll-lock` 类并设置 `overflow:hidden` + `position:fixed` + `top:-scrollY`，iOS 也能可靠锁住背景。
- 遮罩的 `wheel` / `touchmove` 使用 `{ passive: false }` 拦截面板外滚动。
- 面板内部保留正常滚动，`overscroll-behavior:contain` + `touch-action:pan-y`；滚到上下边缘时阻止链式滚动。
- 关闭时幂等恢复原样式，并 `window.scrollTo(0, scrollY)` 回到打开前位置。

**涉及文件：** `play/js/ui-overlay.js`、`play/css/style.css`、`play/index.html`（31 处 `?v=` → 16.51）。
**验证：** `verify_v1651.js` **11 项全 PASS**；浏览器实测：页面滚到 200px 打开说明 → body `fixed/top:-200px`、`scrollY=0`；遮罩 wheel 后仍 0、body top 仍 `-200px`；touchmove `defaultPrevented=true`；关闭后 body 样式恢复、`scrollY=200`。

**🧭 详情查看引导与长按交互（v16.50，2026-10-28）：**

**需求：** 让玩家在不同设备上一眼知道「右键 / 长按可以查看角色图鉴详情」，并在显眼处提供「❓我不清楚角色机制」按钮；说明需覆盖手牌、场上单位、敌方手牌、预牌堆、结束回合选预牌、选卡组等场景。

**实现：**
- `index.html` 信息条与手牌之间新增 `.detail-hint-bar`：桌面显示「🖱️ 右键点击」、手机/平板显示「👆 长按」，右侧固定「❓ 我不清楚角色机制」按钮。
- `ui-overlay.js` 新增 `showDetailHelp()`：电脑/手机两种操作卡、六个可用位置、打开完整图鉴/知道了；ESC、点遮罩、✕ 均可关闭（z-index 10020）。
- `ui.js` 新增统一 `bindCardDetailInspect(el, getCard)`：右键 + 480ms 长按，移动超过 10px 取消，触屏轻微震动；长按后拦截紧随 click，避免「看详情」误选卡/单位/预牌/卡组。
- 手牌、敌方手牌、预牌堆、场上单位全部接入；`game-flow-turn.js` 两处结束回合选预牌、`decks.js` 选卡组 chip 改用统一入口，并加 `.detail-hint-inline` 提示。
- CSS：引导条/按钮/说明浮层/移动端媒体查询（按钮全宽、说明网格 2 列、设备卡 1 列），全局 `-webkit-touch-callout:none`。
- 结束回合取消 toast 的中文句尾「。」删除。

**涉及文件：** `play/index.html`、`play/css/style.css`、`play/js/ui.js`、`play/js/ui-overlay.js`、`play/js/game-flow-turn.js`、`play/js/decks.js`。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1650.js` **25 项全 PASS**；浏览器实测桌面 1699px：引导条 640×55、按钮 143×32、说明浮层 599×465；手牌右键与长按均打开详情，长按后 click 不选中（selectedCardIdx=-1）；敌方手牌/预牌堆右键正常；结束回合选牌长按后不误选（面板仍在）；场上单位右键/长按正常且不选中（selectedUnitId=null）。

**🎯 结算页「技能使用次数」统计修复（v16.49，2026-10-28）：**

**问题：** 结算面板的「技能使用」按日志分类累加：
- `skill` 分类包含「技能 / 治疗 / 净化 / 定身 / 拉拽 / 弱化 / 致盲 / 眩晕 / 护盾…」，一次护盾吸收、一次眩晕、一次四眼仔干扰都会被算成技能；
- `charge` 分类把蓄力日志也算成技能；
- 游击兵「造成击杀，本回合技能次数已刷新」这类被动日志也含「技能」，同样被计数；
- 真正技能完成没有独立统计，导致结算数字虚高且与操作不符。

**修复：**
- 新增 `recordSkillUse(caster)`，只在技能**真正完成**时 +1：
  - `finishDeclarativeSkill`（普通/单体/多选/两段/确认技能完成）；
  - 自爆效果 `selfDestruct` / `bomberSelfDestruct`（施法者会被移除，走不到 finish）；
  - `preSelect === 'consumed'`（空放但已消耗冷却/攻击次数，如影舞姬飞扇无目标）。
- 每次 `startDeclarativeSkill` 重置 `_skillStatCounted`：取消、前置失败、四眼仔无效化都不计数；自爆先记 + finish 再记也不会重复。
- `updateMatchStats` 删除按日志 `skillsUsed++`，只保留控制统计；`skillsUsed` 同步用于 rank-score 操作分。

**涉及文件：** `play/js/skill-effects.js`、`play/js/game-state.js`、`play/index.html`（31 处 `?v=` → 16.49）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1649.js` **13 项全 PASS**（日志不计数 2、正常完成 3、空放 2、自爆 2、取消 1、静态 3）；VM 实测护盾/行动中断/被动刷新日志不再增加技能数，反击兵技能完成只 +1。

**📊 战绩「总伤害」统计修复（v16.48，2026-10-28）：**

**现象：** 对局复盘里「总伤害」等于「本体伤害」。例如蓝方总伤 10（本体 10）、红方总伤 9（本体 9），但击杀数 7:4、AI 点评还提到骷髅造成 6 点伤害——所有对敌方单位的伤害都没计入。

**根因：**
1. `categorizeEvent` 的 damage 条件仍匹配旧日志「攻击造成/AOE攻击」；`applyDamageWithSource` 现在实际输出「X 受到 2 伤害，剩余生命 3」，被归为 `other`。
2. `totalDamage` 只在 base_damage 分支累加，于是总伤害只剩本体伤害。
3. 此外：突刺本体日志「突刺攻击敌方本体」不匹配 base 条件；双剑 AOE 在 `applyDamageWithSource` 后重复 `trackUnitDamage`；无敌延迟死亡分支提前 return 漏记；鼠疫直接扣血不走伤害链。

**修复：**
- `categorizeEvent`：damage 改为匹配实际扣血格式 `受到...数字...伤害...（剩余|共享生命|当前生命）`，并排除减伤/鼓舞/护盾提示；base 条件补「攻击敌方本体」。
- **总伤害改为在伤害落点按 `source.side` 直接累计**：`applyDamageWithSource` 新增 `trackTotalDamage`（含反击、反伤、替伤递归、无敌分支），不再依赖「当前回合方」和日志解析；`updateMatchStats` 的 damage 分支不再二次累加，避免重复和错阵营。
- 鼠疫两处直接扣血补 `statAdd(ownerSide,'totalDamage',1)`；龙兵本体伤害显式补 totalDamage；删除双剑 AOE 重复 `trackUnitDamage`。

**涉及文件：** `play/js/battle-engine.js`、`play/js/game-state.js`、`play/js/battle-death.js`、`play/js/skill-charge.js`、`play/js/game-flow-turn.js`、`play/index.html`（31 处 `?v=` → 16.48）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1648.js` **19 项全 PASS**（实际伤害日志分类 8、日志不二次累加/本体 2、按 source.side 归属 5、无敌分支 2、鼠疫/双剑静态 2）；VM 实测「当前回合红方、蓝方反击」时伤害正确记到蓝方；v16.47/46/45/44/43 回归全 PASS。

**🧹 高频 UI 日志清理（v16.47，2026-10-28）：**

**问题：** 战报把纯 UI 反馈也当成历史记录——反复取消手牌选中每次都写「已取消手牌选中」；多选技能每点一次写「已选中/取消选中」；结束回合取消、装备选择、镜中人攻击提示也写日志，反复操作时容易刷屏。

**修复：**
- `ui.js`：取消手牌选中只保留 toast，不写战报；「选中的单位无效」、镜中人攻击提示改 toast。
- `targeting.js`：多选/取消多选删除逐次 addLog，改由单位高亮 + 确认按钮 `✅ 确认 (n/max)` 反馈。
- `game-flow-turn.js` 5 处 + `ui.js` 3 处「结束回合已取消」全部改 toast。
- `equipment.js` 选择装备提示、`network.js` 镜中人攻击提示改 toast。
- 真正的战斗/行动日志（移动/攻击/技能/死亡/伤害/悬赏）保持不变。

**涉及文件：** `play/js/ui.js`、`play/js/targeting.js`、`play/js/game-flow-turn.js`、`play/js/equipment.js`、`play/js/network.js`、`play/index.html`（31 处 `?v=` → 16.47）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1647.js` **13 项全 PASS**（取消手牌 2、结束回合取消 4、多选 2、提示语 4、战斗日志保留 1）；浏览器实测连续取消手牌无战报条目、结束回合取消只弹 toast。

**🎯 手牌/场上单位选中互斥（v16.46，2026-10-28）：**

**需求：** 选中手牌时自动取消原本选中的场上单位；选中场上单位时自动取消手牌，避免手牌高亮与单位操作按钮/攻击高亮同时存在。

**修复：**
- `game-state.js` 新增统一选中入口：
  - `selectHandCard(index)`：选中手牌并清空 `selectedUnitId`；`-1` 只取消手牌；
  - `selectFieldUnit(unitId)`：选中单位并清空 `selectedCardIdx`；`null` 只取消单位；
  - `clearSelectionState()`：双清（无效区域点击共用）。
- `ui.js`：
  - 手牌点击：`selectHandCard(idx)` / `selectHandCard(-1)`；
  - 单位点击：`selectFieldUnit(unit.id)`；
  - 点击空白：`clearSelectionState()`。
- `ui-overlay.js`：数字键 1–6 改走 `selectHandCard`，不再手写两个字段。
- `network.js`：`cellClick` 重放按 cardIdx/unitId 归一互斥（cardIdx 有值→清单位；unitId→清手牌）；`unitClick` 有攻击者时清手牌，保证联机主客机选中态一致。

**涉及文件：** `play/js/game-state.js`、`play/js/ui.js`、`play/js/ui-overlay.js`、`play/js/network.js`、`play/index.html`（31 处 `?v=` → 16.46）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1646.js` **11 项全 PASS**（helper 互斥 5、单位点击 1、数字键 1、源码入口 4）；浏览器实测双向互斥：选单位后点手牌 → 单位高亮/操作按钮消失、手牌高亮；选手牌后点单位 → 手牌高亮消失、单位选中。

**🤖 AI 行动干扰重复消费 + 切回合代选修复（v16.45，2026-10-27）：**

**问题（截图实测）：**
1. **四眼仔无效化后 AI 技能仍然生效**：`aiTrySkill` 在调用 `useSelectedUnitSkill` 之前手动清掉 `nerdJamPending` 并 `return true`。这次手动清理只写日志，没有置 `skillUsedThisTurn`；下一轮 `aiUseUnits` 循环再次尝试同一技能，`pending` 已被清空，技能就正常释放了——所以日志会先出现「技能被无效化」，紧接着又出现「发动蓄势反击」。
2. **AI 替人类选择蓄力**：`aiTakeTurn` 在 `aiActing = true` 时 `await endTurn()`；`endTurn` 会立即 `startTurn(人类)`。人类炽炎射手/机车党的蓄力 `showSelect` 命中 `showSelectLocal` 的 `aiActing` 自动应答，于是 AI 替玩家选了「继续蓄力」（日志「AI 选择：继续蓄力…」）。
3. **同类风险**：AI 的普攻/镜像/本体/双剑分支各自手动清 pending，部分分支不扣攻击次数，无效化后可在下一轮循环重试；异常兜底 `endTurn` 同样在 `aiActing=true` 时切回合。

**修复：**
- `ai.js` 删除所有 `gameState.nerdJamPending[unit.side] = false` 手动清理：
  - **技能**：交给 `useSelectedUnitSkill` 内部的 `consumeNerdJamPending(unit,"技能")` 统一消费；它会把 `skillUsedThisTurn` 置位，下一轮不会重试。
  - **普通普攻 / 大力士 / 旋斧人**：改调 `consumeNerdJamPending(unit,"攻击")`，它会扣除攻击次数，避免循环重试。
  - **镜像攻击 / 本体攻击 / 双剑蓄势**：删除 AI 侧预消费，交给 `performMirrorPersonAttack` / `attackBase` / `startDualswordCharge` 内部消费（这些函数已经会扣攻击次数），避免「先清 pending 再执行」绕过无效化。
- `startTurn` 顶部新增：`if (aiSide >= 0 && side !== aiSide) aiActing = false;`——AI 自己的 `endTurn` 预牌/弃牌/确认仍在 `aiActing=true` 时自动完成；切到人类回合的瞬间释放 AI 锁，人类的蓄力/预牌/防御弹窗不会再被自动应答。
- 机车党/炽炎射手蓄力 `showSelect` 增加 `forceShow: true`；即使未来再有 `aiActing` 残留，也必须弹给人类，不能被自动选 0。
- `battle-death.js` 色欲者转化提示按归属决定决策方：`forceShow: unit.side !== aiSide`、`aiSideForce: unit.side === aiSide`——人类色欲者死亡必须弹给人类，AI 方自动选第一项，不再互相代选。

**涉及文件：** `play/js/ai.js`、`play/js/game-flow-turn.js`、`play/index.html`（31 处 `?v=` → 16.45）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1645.js` **19 项全 PASS**——基础干扰语义 2、AI 技能防重试 4、AI 普攻防重试 3、镜像/本体分支 2、无干扰对照 2、源码约束 6；VM 实测被干扰技能不再释放、攻击次数被扣除；浏览器/VM 验证人类蓄力弹窗不被 AI 代选。

**🌊 双鱼座可与敌方单位重合（v16.44，2026-10-27）：**

**需求：** 双鱼座新增「可与敌方单位重合」——放置、双向移动、拉拽、瞬移、回绫罗等路径都要一致；同时不能因为同格有敌方双鱼座而把玩家/AI 锁在无法命中的目标上，也不能把它的 1 点法伤误算成「死亡回合能攻城」。

**一、核心重合规则（game-state.js）：**
- `OVERLAP_ENEMY_CARD_NAMES` 增加 **双鱼座**；新增 `canCardOverlapEnemy(cardName)`，卡牌放置与单位判定共用同一名单。
- `hasBlockingAllyAt(row, col, side, ignoreUnit, mover)` 增加 `mover` 参数：可重合单位（双鱼座/白羊座等）不受同方占格阻挡；`hasBlockingEnemyAt` 原本已有 mover 语义。
- 普通单位仍不能与普通敌方重合（回归项），双鱼座则双向都可通过。

**二、全路径接入：**
- **放置**（game-flow-place.js）：`canPlaceOnEnemy` 改走唯一名单；双鱼座可放在敌方格，普通单位也可放在「只有敌方双鱼座」的格。
- **骷髅分裂**（game-flow-place.js）：`hasEnemy` 改 `hasBlockingEnemyAt`，敌方双鱼座不阻挡分裂生成。
- **回绫罗**（game-flow.js）：目标格只有敌方双鱼座时允许回绫罗，普通敌方仍禁止。
- **拉拽**（skill-config.js `canPullForward` / skill-effects.js `pullForward`）：把被拉拽方 target 传入 `hasBlockingAllyAt`，双鱼座可被拉入普通敌方格。
- **双子幻影 / 绫罗位移留绫罗**（skill-config.js / skill-effects.js / targeting.js）：改走 `hasBlockingEnemyAt`，敌方双鱼座不阻挡；普通敌方仍阻挡。
- **UI 可移动格**（ui.js）：删除第二份硬编码重合名单，统一走 `canUnitOverlapEnemy`；双鱼座可移动格包含敌方格，普通单位也可走进「只有敌方双鱼座」的格。

**三、同格目标与攻击（避免「被双鱼座锁住」）：**
- `targeting.js` 新增 `findEnemyAt(row,col,side)`：点格子（非点具体单位）时同格多敌优先非双鱼座；五个格点回退统一使用。
- `ui.js`：同格自动攻击、就近优先、可攻击高亮计算均排除双鱼座；同格只有双鱼座时不再强制先打它，可正常选择前方目标。
- `ai.js` / `ai-eval.js`：AI 普攻目标排除双鱼座；AI 移动/放置改走 `hasBlockingEnemyAt` / `canCardOverlapEnemy`；技能目标有可命中替代时优先非双鱼座。
- `canSideDamageBase`（game-flow-turn.js）：场上/手牌/预牌堆中的双鱼座不再算作「可对城池造成伤害」，死亡回合判定更准确。

**四、文案与登记：**
- 卡面 `passive` → 「无法命中+重合+下场」，`desc` 补「可与敌方单位重合（放置/移动均可，敌方也可进入它的格子）」；`CARD_LAST_CHANGED` 双鱼座 → **v16.44**。
- 教程「攻击规则」「常见问题」补充：双鱼座可重合且无法命中，不会强制你攻击它；卡登记表同步。
- `?v=` 16.43→16.44（31 处）。

**涉及文件：** `play/js/game-state.js`、`game-flow-place.js`、`game-flow.js`、`game-flow-turn.js`、`skill-config.js`、`skill-effects.js`、`skill-charge.js`、`targeting.js`、`ui.js`、`ai.js`、`ai-eval.js`、`cards.js`、`ui-overlay.js`、`play/index.html`。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1644.js` **26 项全 PASS**——名单/阻挡 8、移动 3、放置 3、拉拽 2、回绫罗 2、同格目标 1、UI 可移动格 3、死亡回合可攻城判定 4；浏览器实测双鱼座走进敌方格、敌方走进双鱼座格、同格点选不自动攻击双鱼座。

**🕊️ 终局/僵局判定人性化：先预警、再宽限、最后结算（v16.43，2026-10-27）：**

**背景：** 原强制结算太急——死亡回合（第 25 大回合）一开始，只要双方暂时都打不到城池就**立即**按城池生命判平/判胜；「连续无城池伤害」计数从开局累计（10 大回合），慢节奏对局会被提前触发；50 大回合硬上限又没有任何预告、突然结束。长对局玩家容易在还有操作空间时被判平。

**一、阈值放宽（game-constants.js 新增 `ENDGAME`，集中可调）：**
- 死亡回合仍从 **25** 大回合开始（费用冻结，规则不变）。
- 连续无城池伤害：**10 → 15 大回合**，且改为**从进入死亡回合起算**（此前从开局累计，慢节奏属于正常铺垫，不应计入僵局）。
- 双方均无法威胁城池：新增 **3 大回合宽限**（原为立即结算），期间任一方恢复威胁即解除。
- 硬性回合上限：**50 → 60 大回合**，作为终极兜底。
- 距强制结算 **3 个大回合**起开始预警。

**二、先预警、再结算（game-flow-turn.js）：**
- `startTurn` 中的旧 `checkStalemate()` 删除，拆为：
  - `trackDeathRoundNoProgress(bigRound)`：只在蓝方回合（每个大回合一次）比较城池 HP，推进无进展计数；掉血立即清零。
  - `evaluateEndgame(side, bigRound)`：返回 `null` = 继续对局（仅更新预警）；返回对象 = 应结算（原因/比分/计数）。
  - `finishEndgameByJudgement(endgame)`：统一终局出口，战报写明「硬上限 / 双方受阻 / 连续无伤」+ 比分，再走既有 `finalizeGame`。
- 预警通过战报 + toast 提示；压力解除（城池掉血或恢复威胁）时提示「✅ 僵局解除」，不再无声结束。
- 结算仍按城池生命高者胜，**生命相同才是平局**；`finalizeGame` 收尾路径不变，联机/复盘/排行榜无需额外适配。

**三、UI 倒计时（ui.js / style.css）：**
- 死亡回合栏新增 `#deathRoundWarn` 提示条：`⏳ 僵局宽限：还剩 N 大回合` / `⏳ 距强制结算：还剩 N 大回合` / `⏳ 终局倒计时：还剩 N 大回合`。
- 三种状态分别用 blocked（红）/ noProgress（金）/ hardLimit（紫）配色；桌面与移动端都独占一行，不与「投降 / 求和」按钮挤在一起。

**四、状态初始化：**
- `game-state.js` 初始状态与 `decks.js resetGame` 同步补齐 `deathRoundNoProgressRounds` / `stalemateBlockedRounds` / `endgameWarning` / `_deathRoundPrevHp`；联机快照自动携带，不需要额外协议。

**五、文档与教程：**
- 教程「极速回合 & 死亡回合」文案更新（宽限 3 / 无伤 15 / 硬上限 60 / 倒计时）。
- `AI_HANDOVER` 新增一般规则 24；`游戏机制说明` 新增第十二节；README/CHECKLIST 版本与回归项同步。

**涉及文件：** `play/js/game-constants.js`（ENDGAME）、`play/js/game-flow-turn.js`（startTurn + 终局函数）、`play/js/game-state.js`、`play/js/decks.js`、`play/js/ui.js`、`play/css/style.css`、`play/js/ui-overlay.js`（教程）、`play/index.html`（31 处 `?v=` → 16.43）。
**验证：** 30 JS `node --check` 全通过；新增 `verify_v1643.js` **40 项全 PASS**——阈值 5 / 城池判决 3 / 双方受阻宽限 9 / 连续无伤 5 / 计数 3 / 硬上限 3 / 结算出口 6 / 源码静态 6；`?v=` 16.42→16.43。

**🔧 位移免疫/技能取消/双剑交互收口 + 文档校正（v16.42，2026-10-27）：**

**背景：** 对 v16.32~v16.41（另一批次改动）做代码级复核 + VM 实测，发现 4 个功能缺口与 2 个旧文档问题，一并修复。**30 JS `node --check` 全通过；新增 `verify_v1642.js`（vm 加载真实脚本 + 迷你 DOM）31 项断言全 PASS。**

**一、P1 飞马座「驮起」整条链路绕过位移免疫（skill-config.js / skill-effects.js / targeting.js / game-flow.js）：**
- **现象**：`isDisplacementImmune` 对白羊座恒 true，但「驮起」效果直接改坐标（target.row/col = 飞马座坐标），预检/高亮也不排除；实测白羊座、被纱琳定身、正在横扫蓄力的双剑、绝对免疫的友方都能被驮起，并在飞马座移动时被一起带走——v16.32「不可被**任何来源**位移」被整条路径绕过。
- **修复**：`isDisplacementImmune(target, source, quiet)` 增加 quiet 参数（高频高亮判定不刷日志）并新增「驮起中：被驮友方不可位移 → 整组不可位移」判定；`pegasusCarry` 目标过滤 `targetFilter.notDisplacementImmune` + preCheck 候选排除 + 效果层兜底；`skillTargetFilterOk` 新增 `notDisplacementImmune` 过滤键；`tryMoveUnit` 增加「驮着不可位移友方时飞马座不能移动」；飞马座卡面同步说明。
- **实战区别**：白羊座再也不会被飞马座搬家；驮着正在横扫蓄力的双剑也不能跑；驮普通友方/跟随/自由移动均不受影响（回归项通过）。

**二、P2 位移类技能被取消后「技能可重选」做不到（targeting.js / skill-effects.js）：**
- **现象**：牛仔拉人/歌女换位点到白羊座时走 `SKILL_CANCELLED`，但 twoStep 两个 handler 的 catch 只 `clearSkillTarget()`，没有回滚 `skillUsedThisTurn`，还打印 `console.error(..., {})`——技能本回合直接作废，与 v16.32 文案「不进入冷却、技能可重选」不符。
- **修复**：新增 `finishDeclarativeAbort(caster, e, tag)` 统一收尾（`SKILL_CANCELLED` → 回滚 `skillUsedThisTurn`、不打印错误；真异常 → 保留 console.error）；single/grid/twoStep/twoStepGrid/multi 五处 catch 全部接入。
- **实战区别**：牛仔/歌女误点白羊座后可以立即改选其他目标，不再白丢一个技能；控制台不再出现 `{}` 报错。

**三、N1 双剑选格：点击高亮格里的单位无法确认（ui.js）：**
- **现象**：v16.37 改为「攻击按钮 → 点高亮格确认」后，`handleUnitClick` 没有对应分支：点格子里的敌方会提示「请使用攻击按钮」、点其他友方会切换选中，而高亮格里的单位恰恰是最常见的情况（敌方站在横扫格内）。
- **修复**：`handleUnitClick` 在 `awaitingDualswordAttack` 时直接转 `handleCellClick(unit.row, unit.col)`（选格期间点任意单位=点该格；区域外单位被拒绝且不切换选中）。
- **实战区别**：横扫格里有敌人时点它即可确认蓄力；点错位置不会把选中单位换掉。

**四、战报相关两处（game-state.js / game-flow.js）：**
- **日志过滤对新条目失效**：`appendLogText` 未读取 `window.__logFilter`，切到「战斗」后新出现的系统/分隔条仍然显示——已在追加时按当前过滤设置 `display`。
- **数字高亮破坏 `&#39;`**：`highlightLogNums` 把转义实体里的数字也包成 `<b>`，含撇号的日志会显示 `&#39;` 乱码——正则改为跳过 HTML 数字实体。
- **双剑蓄力高亮被清空**：`clearSkillTarget` 里清 `dualswordAOEHighlight`，而 v16.37 的「蓄力锁定区域持续高亮」正是靠它，导致高亮永远不显示——已移除该清理（释放/resetGame 处照旧清理）。

**五、联机/防御性校验（network.js / skill-charge.js）：**
- `dualswordAttack` 主机侧要求 `u.side === gameState.turn`；`startDualswordCharge` 增加回合归属校验（防止客机越权/错误单位蓄力）。

**六、文档校正（非本次新增功能）：**
- `卡登记表`：删除表内模板行 `| 新卡名 | … |`；占星师 普攻/射程 1/2 → **2/1**（与 cards.js 一致）；19 张卡的版本列与 `CARD_LAST_CHANGED` 对齐（军营/血舞/斩月/天龙座/标枪手/超雄/反击兵/骷髅/绫罗/掠影/双剑/奴隶/替罪羊/护盾/守卫/四眼仔/巫师/盾兵/通讯员）；表头计数口径改为「116 张可获取卡（不含龙兵）」。
- `AI_HANDOVER` 规则 4 补「皇后在场时同方格上限 2→3」例外；`游戏机制说明` 自由移动名单补 **斯巴达**；`技术白皮书`/`游戏机制说明` 版本号与 `?v=` 同步；`RELEASE_CHECKLIST` 版本号 + 回归项 + 验证记录。

**验证：** 30 JS `node --check` 全通过；`verify_v1642.js` **31 项全 PASS**——P1 8 项（高亮排除白羊/定身/横扫/绝对免疫、普通友方可驮、驮着蓄力双剑不能移动、普通驮起跟随正常）、P2 5 项（牛仔/歌女取消回滚 + 可重选）、N1/双剑 6 项（区域计算/蓄力状态/高亮保留/点格内单位确认/点区域外不切选中/非本回合拒绝）、战报 5 项（过滤三态 + 数字实体）、放弃获得守恒 3 项、v16.31/32/33 回归 4 项；`play/index.html` 31 处 `?v=` 16.41→16.42；`CARD_LAST_CHANGED`：白羊座/飞马座/牛仔/歌女 → v16.42。

**⚔️ 双剑攻击方式改造（镜中人式选格蓄力）+ 日志清空按钮移除 + 分隔条半像素亮度修复（v16.38，2026-10-27）：**

**一、双剑攻击方式改造（skill-charge.js / battle-engine.js / ui.js / targeting.js / network.js / ai.js）：**

- **新交互（镜中人式）**：选中双剑 → 出现「⚔️ 攻击」按钮 → 点击进入选格状态（`awaitingDualswordAttack`）→ **高亮正前方 V 形 3 格**（前2行左右各1格 + 前3行同列1格，越界自动跳过）→ 点击任意高亮格**确定** → 开始蓄力（日志「⚔️ 双剑 开始蓄力横扫，锁定前方3个格子」）→ 下个我方回合自动释放 AOE（打全部 3 格，范围与强度不变）。
- **禁用普通攻击**：`isNerdJamValidAttack` 显式拦截双剑（点击敌人不再触发蓄力，toast「双剑请使用攻击按钮选择要横扫的格子」）；`performAttack` 双剑分支同样改为提示；**不能攻击本体**：`canAttackBase` 加双剑拦截（横扫只作用于格子上的敌人，永远不打城，AI 也不会砍城）。
- **普通攻击语义**：`startDualswordCharge` **不再受沉默拦截**、**不受致盲影响**（技能封锁/致盲均不禁用）；**不设 `skillUsedThisTurn`**（不占技能位）；眩晕/冷却/已在蓄力/已释放/已行动等攻击资格检查照常保留；仍消耗 1 次攻击次数。
- **伤害加成不变**：释放路径（game-flow-turn.js 延迟攻击块）原样保留——`tempAttackBonus`/`nextAttackBonus`（鼓舞/祭献等一次性加成）+ 爱妃光环 + `nextAttackDouble` 在释放时结算一次，星痕/傲慢经 `takeAttackDamageAcc` 正常生效，格内多敌人逐个结算不重复吃加成。
- **蓄力锁定区域持续高亮**：`dualswordAOEHighlight` 渲染条件从 `awaitingSkillTarget &&` 改为独立显示（蓄力期间金色 0.35 透明度）；支持 ❌ 取消攻击按钮 / ESC / 点空白取消（`cancelPendingInteraction` 双剑分支）；`awaitingDualswordAttack` 时结束回合被防呆拦截（先确定或取消）。
- **AI 适配**：`aiTryAttack` 双剑分支改为直接调用 `startDualswordCharge(unit)`（范围内有敌人才蓄力，跳过按钮交互）。
- **联机适配**：`network.js` 新增 `dualswordAttack` / `cancelDualswordAttack` 消息（按钮与取消双向同步，选格经既有 cellClick 转发在主机判定）；`networkSerializeState` 的 `isModalOpen` 判定纳入 `awaitingDualswordAttack`。
- **卡面文案**：cards.js 双剑 desc 更新为新交互描述；`CARD_LAST_CHANGED` 双剑 → **v16.38**（图鉴「🕐 最新」排序置顶）。
- **按钮残留修复（v16.38）**：「⚔️ 攻击」按钮补入 `renderUI` 开头与选中清理两处按钮移除名单（ui.js #dualswordAtkBtn）——此前取消选中/取消选格后按钮不消失、只要不攻击一直残留。
- **提示改 toast（v16.39）**：点「⚔️ 攻击」进入选格态的「请点击高亮格子确定横扫」提示从 addLog 改为 showToast（ui.js 按钮 onclick + network.js dualswordAttack case 两处）——该提示每次点按钮都会输出，写日志会刷屏。
- **自查补漏（v16.40）**：双剑点敌方城池格此前因 `canAttackBase=false` 静默失败无反馈，补专属 toast「⚔️ 双剑无法攻击敌方本体（请使用攻击按钮横扫）」（targeting.js，与双鱼座/掠影同款拦截提示模式）。其余自查全部通过：`dualswordAOEHighlight` 清理链完整（释放 game-flow-turn.js:132 / 死亡 battle-death.js:410 / 重开局 decks.js:1170 / game-flow.js:25）；联机快照为黑名单制、`awaitingDualswordAttack` 自动同步客机（与 awaitingMirrorAttack 一致）；ESC → cancelPendingInteraction 双剑取消分支生效；客机选格经 cellClick 转发在主机判定；AI 两处分支与四眼仔消耗时机正确。
- **文案修正（v16.41）**：双剑点城池格 toast 文案改为「⚔️ 双剑无法攻击敌方本体（请使用攻击按钮横扫**敌方单位**）」——横扫确实不能攻击本体（释放只对格子上的敌方单位结算伤害，不调用攻城逻辑）。

**二、日志清空按钮移除（game-state.js）：**

- 战报工具栏的「🗑 清空日志」按钮及其点击分支整体移除（保留 全部/战斗/系统 过滤 + ⬇ 自动滚动开关）。

**三、回合分隔条「蓝亮红暗」修复（style.css `.log`）：**

- **现象**：战报里「玩家蓝方 回合」分隔条比「玩家红方 回合」亮，完美交替。经浏览器 A/B 实测，两者 computed style（color/opacity/fontWeight/textShadow/filter）与 DOM 结构**完全一致**——非代码差异。
- **根因**：`.log` 容器 `line-height: 1.5` × 11px = **16.5px 半像素行盒**，每条日志高度带 0.5px 并逐条累积，分隔条交替落在整/半像素 y 坐标；Windows 亚像素栅格化在半像素位置发虚显暗。
- **修复**：`line-height` 改为 **16px 整数行盒**——日志区所有 y 坐标整像素化，全部条目栅格化一致锐利；`.log-dot` margin-top 5px 从「光学居中」变为「精确居中」（圆心 8px = 行中心 8px），注释同步。

**涉及文件：** `play/js/skill-charge.js`（autoDualswordCharge → startDualswordCharge 重构）、`play/js/battle-engine.js`（isNerdJamValidAttack/performAttack/canAttackBase 双剑拦截）、`play/js/ui.js`（攻击按钮 + 选格高亮 + 取消分支 + 点击提示）、`play/js/targeting.js`（awaitingDualswordAttack 选格分支）、`play/js/network.js`（dualswordAttack/cancelDualswordAttack 消息 + 快照判定）、`play/js/ai.js`（AI 双剑分支）、`play/js/ui-overlay.js`（ESC 屏蔽 + 卡死恢复）、`play/js/game-state.js`（状态初始化 + 日志工具栏）、`play/js/decks.js`（resetGame 状态重置）、`play/js/cards.js`（desc）、`play/js/skill-config.js`（注释）、`play/css/style.css`（line-height 整数化）、`play/index.html`（**31 处 `?v=` 统一 → 16.37**）。
**验证：** 12 个改动 JS `node --check` 全通过；新增 `play/verify_v1637.js`（Node + vm 加载真实脚本）**25 项断言全 PASS**——双剑不可点击敌人攻击/不可攻击本体/沉默+致盲下可蓄力/不占技能位/攻击次数消耗/V 形 3 格锁定/(重复蓄力·已释放·冷却·眩晕)四类拦截/攻击侧加成结算链存在/AI 分支经新函数蓄力/状态字段初始化/清空按钮源码清零。

**📢 战报日志全面人性化改造 + 放弃获得回卡池 + 分界条/对齐/汉化修复（v16.34 ~ v16.36，2026-10-27）：**

**一、战报日志全面改造（game-state.js `appendLogText` 重写 + style.css + index.html）：**

- **分类着色 10 类**：新增 `classifyLogMsg`（回合/费用金色、AI 紫、技能蓝、击杀红、死亡灰、治疗绿、伤害橙、放置青、移动、系统），条目渲染 `<i class="log-dot"></i><span>…</span>`，色点 + 左色条按 `--lc` 变量驱动。
- **金色数字高亮**：`highlightLogNums` 把消息中的数字包 `<b class="log-num">`（金色），费用/伤害/治疗数值一眼可辨。
- **回合分隔条**：`===== 玩家X 回合 =====` 类消息渲染为居中金色标题 + 两侧渐变线（替代纯文本 `=====` 堆）。
- **sticky 工具栏**：`ensureLogToolbar` 注入（📜 战报 + 全部/战斗/系统过滤 + ⬇自动滚动开关 + 🗑清空），事件委托，过滤按 `data-cat` 显示隐藏（战斗过滤隐藏分隔条）；自动滚动态存 `window.__logAutoScroll`。
- **智能滚动**：贴底（nearBottom）才跟随新日志，回看历史不被拽回；条目上限 300（按 `.log-entry, .log-divider` 计数裁剪）；条目淡入动画 + hover 高亮；空状态提示「暂无战报」；移动端 3 处媒体查询适配。

**二、放弃获得新牌规则变更（v16.34，game-flow-turn.js endTurn 3 个分支）：**

- **行为变更**：手牌满放弃获得新牌（含极速回合选 2 弃 1 让 2 / 弃 2 让 2 两种）时，被放弃的新牌**改用 `returnCardToPool` 回卡池**（洗入牌库），不再放回预牌堆（推翻 v16.30 第⑦项回归的「回预牌堆」行为）；随后由函数末尾既有补牌逻辑**从卡池随机抽牌补满预牌堆**。
- **闭环实测**：全卡池共享池总量 246 张全程恒定（230 牌库 + 蓝 9 + 红 7），无泄漏；日志格式与弃牌回池统一为 `🔄 X（放弃获得），回到卡池`。
- **注意**：「取消结束回合」（ESC / -2）仍放回预牌堆（回合继续，预牌堆不应变），勿改动。

**三、回合分界条修正（v16.35，game-flow-turn.js）：**

- `===== 玩家X 回合 =====` 分界条从 endTurn（startTurn 之后记录）**移入 startTurn 开头**：①开局首回合（decks.js 直接调 startTurn(0)，不走 endTurn）现在也有分界条；②顺序修正为**先分界条、后本回合小回合日志**（原先颠倒）；③ endTurn / 异常兜底切回合两处旧记录点删除，每回合恰好一条。

**四、日志条目对齐（v16.35，style.css）：**

- 圆点与首行文字光学居中：`.log-dot` 5px/margin 7px（圆心 9.5px，比 11px×1.5 行盒文字中心 8.25px 低 1.3px）→ **6px/margin 5px**（圆心 8px）；新增 `.log-entry > span { flex:1; min-width:0 }` 文字列严格对齐（换行悬挂缩进天然对齐）；gap 6→7px、padding 统一 `2px 6px`、光晕 4px→3px。

**五、大师策略日志汉化（v16.36，ai.js）：**

- `🤖 👑 大师策略：opening / even / tempo` 的内部枚举值汉化映射：opening/midgame/endgame→**开局/中期/残局**，ahead/even/behind→**优势/均势/劣势**，tempo/aggro/control/race/defend→**节奏/强攻/控制/竞速/防守**；英文枚举参数保留但英文语言模式现已移除（`i18n.js` 的 `trText(zh, en)` 只返回 `zh`，仅简体中文）。已全量扫描其余 addLog/showToast：英文均只在 trText 英文参数或 `${}` 变量代码中，无其他渲染泄漏。

**六、UI 交互键盘流（随本批，game-flow-turn.js showConfirmLocal + game-state.js）：**

- 确认弹窗补齐 **Enter 确认 / ESC 取消 / 确认按钮自动聚焦**；新增通用按键工具 `addKeyDown(keyName, onKey)`（返回解绑函数，三处统一清理）。

**涉及文件：** `play/js/game-state.js`（appendLogText/classifyLogMsg/ensureLogToolbar/setLogFilter/highlightLogNums/addKeyDown）、`play/js/game-flow-turn.js`（endTurn 3 分支 + startTurn 分界条 + showConfirmLocal 键盘流）、`play/js/ai.js`（大师策略汉化）、`play/css/style.css`（日志 UI + 对齐 + 移动端）、`play/index.html`（log 空状态 + **31 处 `?v=` 统一 → 16.36**）。
**验证：** 30 个 JS `node --check` 通过（0 失败）；浏览器实测：放弃回卡池 + 守恒 246、开局分界条与顺序、圆点/文字对齐截图核对、大师策略汉化行。

---

**🐏 白羊座移动次数限制恢复（v16.33）：**

**现象：** 白羊座移动一次后仍可继续移动，选中后 UI 也继续显示可移动格，等于没有「每回合只能移动 1 次」的限制。

**根因：** `tryMoveUnit` 的白羊座分支只设置 `unit.moved = true`，没有把 `unit.movesLeftThisTurn` 归零；而 `computeMovableCells` / `isMovableCell`（UI 高亮）优先读 `movesLeftThisTurn`，`tryMoveUnit` 入口也只检查 `movesLeftThisTurn <= 0`、不检查 `moved`，所以移动次数始终为 1，可反复移动。

**修复：**
- 白羊座移动后 `movesLeftThisTurn = 0`（即使有额外移动加成也清零，符合卡面「不受移速加成」）。
- `tryMoveUnit` 增加白羊座 `moved` 兜底：后续若有加移动次数的效果，仍不能二次移动。
- 卡面 desc 原本已写「只能正常移动1次（不受移速加成）」，无需改动。

**验证：** 30 JS `node --check` 全通过；新增 `verify_v1633.js` **25 项全 PASS**（v16.32 位移免疫 23 项回归 + 白羊移动后次数归零 / 同回合二次移动被拦 2 项）；`play/index.html` 31 处 `?v=` 16.32→16.33。

**🐏 白羊座不可被任何来源位移（v16.32）：**

**现象：** 白羊座此前只拦截友方牛仔/歌女的位移，敌方塞壬拉拽、稻草人吸引、风兵狂风、大力士摔投、赫尔墨斯换位仍能移动白羊座，与「白羊座不能被位移」的设计不符。

**修复：**
- `isDisplacementImmune`（skill-config.js）新增白羊座绝对位移免疫：不区分敌我，任何来源都返回 true（保留 `absoluteImmunityTurns`、纱琳定身、横扫蓄力的原有判定顺序）。
- `canPullForward` 直接把白羊座排除出塞壬可选目标（高亮/点击/AI 预检同源）。
- `pushBack`（风兵狂风）/ `pullForward`（塞壬）/ `pullToCaster`（稻草人）效果层走 `isDisplacementImmune` → 白羊座不移动，其余目标照常。
- `moveToGrid`（牛仔拉人）与 `swapPositions`（歌女换位）把白羊座检查提前到通用免疫之前，仍走 `SKILL_CANCELLED`（不进入冷却、技能可重选）。
- `performHerculesAttack`（大力士摔投）把白羊座并入 `cannotThrow`：伤害照常、不摔投、不弹窗。
- `performAttack` 的赫尔墨斯换位分支：目标为白羊座时跳过换位（日志/toast 提示），攻击伤害照常。
- 卡面 desc 补充「不可被任何来源位移（自身主动移动除外）」；`CARD_LAST_CHANGED` 白羊座 → v16.32。

**验证：** 30 JS `node --check` 全通过；新增 `verify_v1632.js` **23 项断言全 PASS**（敌我免疫判定 3 / 塞壬 2 / 狂风 2 / 稻草人 2 / 大力士 2 / 赫尔墨斯 2 / 牛仔 2 / 歌女 2 / 自身移动 1 / 敌方走入踩踏 2 / 塞壬拉入白羊格回归 3）；`play/index.html` 31 处 `?v=` 16.31→16.32。

**🧜 可重合单位判定统一 + 白羊座踩踏触发点（v16.31）：**

**现象：** 蓝方塞壬想把红方士兵拉进「蓝方白羊座」所在格时，该目标不可选、点击被直接拒绝、技能不进入冷却。但白羊座本身是**可与敌方重合**的单位（`tryMoveUnit` 的 `canOverlapEnemy` 名单含白羊座），这个格子并不算被占。

**根因：** `canPullForward`（skill-config.js）的 `hasAlly` 只判断 `u.side === caster.side`，没有排除「可与敌方重合的单位」；同类判定还分散在 `pullForward` 效果层、`moveToGrid`、`placeUnit`、`teleportToGrid`、`noEnemy` 格子过滤里各写一套，口径不一致。

**修复：**
- 新增**唯一实现**（game-state.js）：`canUnitOverlapEnemy(u)`（名单：掠影/影舞姬/镜中人/机车党/游击兵/炸弹兵/赫尔墨斯/白羊座/飞马座/被驮友方）、`hasBlockingEnemyAt(row,col,side,mover)`、`hasBlockingAllyAt(row,col,side,ignore)`；统一排除镜像幽灵与待复活尸体。
- 接入：`tryMoveUnit`（改为别名引用）、`placeUnit`（敌方格判定 + 可放置名单补上机车党）、`canPullForward`（`hasAlly` → `hasBlockingAllyAt`）、`pullForward` 效果层、`moveToGrid`（可重合敌方不阻挡；被拉友方本身可重合时普通敌方也不阻挡）、`teleportToGrid` 与 `noEnemy` 格子过滤。
- **AI 预检同源**：`canSirenPullTarget`（skill-charge.js，AI 专用）原本是第三份拷贝，且容量检查误用 `caster.side`、漏 `virgoBlessed/savageWillTurns/被驮` 免疫——改为直接 `return canPullForward(caster, target)`，AI 与玩家判定一致。
- 拉拽落点补 `canAddUnit(newRow, col, target.side)`：避免把同方单位拉成 3 连叠。
- 拉拽 / 吸引 / 拉人 / 换位 / 瞬移成功后**显式** `await triggerAriesTrample(...)`（同一重合段仍由 `_ariesHit` 去重，可安全重复调用）。
- `CARD_LAST_CHANGED`：塞壬 / 白羊座 / 稻草人 / 牛仔 / 歌女 / 护援兵 → v16.31。

**验证：** 30 JS `node --check` 全通过；`verify_v1630.js` 扩到 **62 项断言全 PASS**（新增 27 项：塞壬拉入白羊格 5 / 拉入守卫格 4 / 空格回归 3 / 敌方走入白羊格 2 / 稻草人吸引 2 / 牛仔拉人 2 / 歌女换位 1 / 阻挡判定 5 / AI 塞壬预检 3）；`play/index.html` 31 处 `?v=` 16.30→16.31。

**🧩 全量代码审计修复（v16.30）：**

**背景：** 对 30 个 JS + PHP 接口做了一次全量通读审计（`node --check` 全通过，均为「语法正确但行为反直觉」的问题），按可利用程度逐个修复。

| # | 问题 | 修复 |
|---|---|---|
| 1 | **爆牌能凭空造牌**：`popUnit` 回池只看卡名，不看 `_fromPool`/`_poolCard` → 骷髅（放置后场上 4 只 = 本体 + 3 个复制体）把复制体爆牌可无限增殖；奴隶变形后爆牌回错卡；同化者爆牌按「同化者」找不到定义 → **卡从牌池永久消失** | `popUnit` 回池口径与 `removeUnit` 对齐：`_fromPool !== false` + 优先 `_poolCard` + 同化者按 `_assimilatorOriginalName`；生成单位不回池（仅日志） |
| 2 | **白羊座踩踏无限重复**：`scanAriesTrample` 挂在每次技能结算末尾且无「仅重合瞬间」判定 → 白羊与敌人同格后，任何一方每放一次技能敌人再吃 3 伤 | 标记 `unit._ariesHit[白羊id]`：同一段重合只结算一次，分开后自动清除，离开又走进来会重新触发 |
| 3 | **管理接口提权**：`isAdminAuthorized` 只校验会话签名/过期、不校验 `admin` 标志 → 任意「开发者账号」可读全部玩家/IP、**改全服卡牌数值**、列开发者账号 | 要求会话 payload `admin === true`（`config_whitelist.php`） |
| 4 | **排行榜可刷分**：`save_score.php` 直接采信客户端算好的 `score`（仅 0~999999 范围检查）；且前端把「被拒绝」也当成功（只认 `error` 字段） | 客户端改交本局统计（`side/winner_side/stats`），服务端用与 `calcRankBreakdown` 同公式 **复算**；统一 `{ok}` 契约，`ok!==true` 视为失败 |
| 5 | **弱化仍能全额砍城**：`performAttack`/各蓄力/突刺都拦弱化，唯 `attackBase → applyBaseAttackDamage` 漏 → 被弱化单位可无视弱化砍本体 | `attackBase` 增加弱化拦截（蓄力三单位仍走上层分支），消耗本次攻击次数并提示 |
| 6 | **技能点击越界**：`handleDeclarativeSingle` 只校验部分 `targetFilter`，漏 `frontOrSelf/nearestOnly/minDmgValue/notMarked` → 金牛座天罚可点全场、魔矢人可点最远敌人（高亮不亮但能点中） | 抽出唯一实现 `skillTargetFilterOk()`，高亮/AI 预检/点击校验三处共用 |
| 7 | **「放弃获得新牌」吞卡**：预牌已从 prepool 取出，放弃分支只写日志 → 该牌从整局永久消失（破坏卡池闭环） | 放弃时把牌/新牌组放回 prepool（普通回合与极速回合 3 个分支） |
| 8 | **管理面板无法翻页**：服务端返回 `pagination.totalPages`，前端读 `total_pages/pages` → 恒为 1 页 | 前端兼容 `totalPages` |
| 9 | **复盘 MVP/击杀之王错乱**：`unitDamage/unitKills` 以卡名为 key，双方同名单位数据合并、`side` 被后写覆盖 | 新增 `trackUnitDamage/trackUnitKill`，key 改 `阵营\|卡名` 并保留 `name/side`；显示层兼容旧快照 |
| 10 | 暴食者击杀日志「当前物伤」永远显示加 1 之前的值 | 先增伤再写日志 |
| 11 | 双剑卡面写「曼哈顿距离3」与实际 AOE（前2行左右各1格+前3行同列）不符 | 卡面文案改为实际范围（行为不变），`CARD_LAST_CHANGED` 双剑 → v16.30 |
| 12 | **异步技能结算未被 await**：`SKILL_TARGET_HANDLERS.declarative` 直接调用 async 的 `handleDeclarative*` 却不 return → `await dispatchSkillTarget(...)`（AI 目标派发 / 联机指令重放）在技能真正结算前就返回，AI 可能紧接着 `endTurn`、主机可能推送中间态快照 | handler 改为 `async` 并 `return await` 各分支 |

**另修（代码卫生）：** `applyRedirectTargetDefense` 标记废弃（无调用点，另一种减伤顺序易误接）；`initPlayerDeck` 的 `gradeLimit` 补 `||1` 兜底；`user_change_password.php` 旧密码错误补 `code: OLD_PASSWORD_ERROR`（前端原本永远走通用提示）；`aiSelectPrepoolCard2` 简单难度改 Fisher-Yates（原 `sort(random)` 有偏且永远选不到第 4 张预牌）；`resetGame` 补齐 `sideTurnCount/nemesisSnipes/deathRoundActive`；`startTurn` 回合计数改为「先初始化再自增」（原顺序吞掉第一回合）。

**验证：** 30 JS `node --check` 全通过；新增 `verify_v1630.js`（Node + vm 加载真实脚本）**35 项断言全 PASS**（爆牌回池 4 项 + **真实 `placeUnit` 骷髅 4 项**：放置后 4 只=本体+3 复制体 / 3 只均 `_fromPool:false` / 3 个复制体全爆牌池不增加 / 本体爆牌正常回池 1 张；白羊踩踏 5 项含真实技能链回归；targetFilter 6 项 + 端到端点击 4 项；弱化本体 3 项；阵营分账 4 项；放弃新牌回预牌堆 2 项；高亮与点击一致；回合计数 2 项）；`play/index.html` 31 处 `?v=` 16.29→16.30。

**🍺 酒鬼无敌延迟死亡击杀归属（v16.29）：**

**问题：** 酒鬼技能「醉意无敌」期间受到致命伤只设置 `pendingDeath`，无敌结束由 `endTurn` 直接 `removeUnit`。此时没有伤害 source，全局 `lastDamageDealer` 早已被其他事件覆盖/清空，导致延迟死亡没有击杀归属，甚至可能误归因到无关单位。

**修复：** 记录**最后一个攻击该单位的敌方**，并在无敌结束死亡时据此结算：

| 场景 | 处理 |
|---|---|
| 无敌期间受到伤害 | `applyDamageWithSource` 记录 `_invincibleLastAttacker`（id/名字/侧） |
| 替伤到无敌单位 | `battle-shield.js` 记录最后攻击者 |
| 秒杀/斩杀 | `hunterExecute`、`skill-effects` 的 kill/斩月/秒杀分支记录施法者 |
| 无敌结束 | `handleInvincibleExpiry`：把 `lastDamageDealer` 设为最后攻击者（无则 `null`，避免残留误归因） |
| 酒鬼赏金 | `removeUnit` 的 `grantBountyOnRemoval` 正常兑现给敌方 |
| 击杀奖励 | `removeUnit` 后调用 `resolveKillRewards`，给最后攻击者连杀/悬赏升级/击杀被动 |
| 复活甲/猫九命拦截 | 未真正移除，不结算击杀/赏金，并清除记录 |
| 无最后攻击者 | 赏金仍正常兑现，不误用全局残留、不产生击杀归属 |

**登记：** `CARD_LAST_CHANGED` 酒鬼 v16.11→v16.29；`?v=` 31 处 16.28→16.29；卡登记表行同步。

**验证：** VM 加载真实 `applyDamageWithSource`/`handleInvincibleExpiry`/`removeUnit`/`resolveKillRewards` 跑 **22 项全 PASS**（首个→最后攻击者覆盖；击杀归属/日志/连杀/暴食者奖励；酒鬼 2 级赏金兑现；无攻击者不误用全局残留；友方不覆盖；复活甲拦截不结算并清记录；秒杀路径；无 pendingDeath 正常结束）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.29`。

**💋 色欲者夺舍赏金延迟结算（v16.28）：**

**问题：** `removeUnit` 在死亡亡语前就调用 `grantBountyOnRemoval(unit)`。带悬赏色欲者夺舍带悬赏友方时：
1. 旧色欲者自身赏金立即兑现；
2. 被夺舍友方的赏金也兑现；
3. v16.24 又让新色欲者继承旧色欲者的悬赏。

结果同一份旧色欲者悬赏被提前结算，且仍挂在新色欲者身上。

**修复：**

| 场景 | 处理 |
|---|---|
| 色欲者被移除（`removeUnit`） | **跳过即时赏金**，延迟到亡语判定后 |
| 转化成功 | **只结算被夺舍友方的悬赏**；旧色欲者自身悬赏不结算，由新色欲者继承（v16.24 已有连杀/悬赏继承） |
| 不转化 / 选「不转化」/ 无邪吻友方 | `returnLustToDeck()` 确认**回到卡池后**调用 `settleLustBounty()`，兑现旧色欲者延迟的赏金 |
| 转化目标已离场但新色欲者未能生成（极端兜底） | 旧色欲者回卡池并结算 |
| 爆牌 / 反噬等 `popUnit` | 不触发转化，仍**即时结算** |
| 重复结算 | `_lustBountySettled` 防重复 |

**登记：** `CARD_LAST_CHANGED` 色欲者 v16.24→v16.28；`?v=` 31 处 16.27→16.28；卡登记表行同步。

**验证：** VM 加载真实 `removeUnit`/`popUnit`/`lustConvert` 跑 **21 项全 PASS**（夺舍只兑现友方；旧色欲者悬赏继承不提前兑现；不转化/无邪吻友方回卡池时兑现；新色欲者最终回卡池兑现继承悬赏；连锁夺舍；爆牌即时；无悬赏边界）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.28`。

**🧬 同化彻底清理（v16.27）：**

**问题：** `assimilate` 只手动清了一部分状态，遗漏了**野蛮意志 `savageWillTurns`**、**圣盾祝福 `virgoBlessed/virgoBlessBy`**、蔷薇盟誓、反噬、龙焰/蝎毒、蓄势护盾、戟兵/炽炎/琴魔/机车党蓄力、各类技能计数、装备状态、邪吻/谄媚/斩月/赫尔墨斯/魔女庇护/处女座祝福/飞马座驮起/镜像/双子幻影/共生死/替死/魔矢等绑定与标记。

**修复：** 新增 `clearUnitForAssimilation(unit)`（battle-death.js），`assimilate` 在改 `cardName` 前调用：

| 类别 | 清理内容 |
|---|---|
| 标准状态 | `resetUnitTransientState(keepAction:true)`：眩晕/沉默/致盲/弱化/定身/野蛮意志/护盾/无敌/绝对免疫/旗手庇护/魔女减伤/禁疗/鼠疫/甘泉/攻击侧加成/蓄力等 |
| 遗漏状态 | 圣盾祝福、蔷薇盟誓、反噬、龙焰、蝎毒、蓄势护盾/反击增伤、火神/懒惰/愤怒/射手/天鹅/镜中人/赫菲斯托斯/绫罗/风女/爱神/纱琳/中医/替罪羊/费机/调酒师/强欲者/号角等技能计数 |
| 蓄力 | 戟兵/炽炎射手/琴魔/机车党蓄力与释放标记 |
| 装备 | `equipmentId=null` + `initUnitEquipmentFields`（复活甲/护身符/碎镜/霜痕/暗影纱等状态） |
| 标记 | 邪吻/谄媚/斩月/赫尔墨斯/涅墨西斯锁定 |
| 绑定 | 共生死（双向）、替死、魔矢（双向）、飞马座驮起（双向） |
| 光环 | 原卡为处女座→清其他友方圣盾祝福；魔女→清庇护；赫尔墨斯→清标记 |
| 分身 | 镜中人→移除镜像；双子座→移除幻影 |
| 连杀/悬赏 | 清零（同化不是移除，不结算赏金） |
| 保留 | 身份/位置/行动次数/生命（共享池）/卡池来源/原卡名记录 |

**登记：** `CARD_LAST_CHANGED` 同化师 v5.6→v16.27；`?v=` 31 处 16.26→16.27；卡登记表行同步。

**验证：** VM 加载真实 `applyEffect(assimilate)` 跑 **20 项全 PASS**（全状态清理；野蛮意志/圣盾祝福单独断言；装备/标记/绑定/光环/驮起/镜像/幻影清理；连杀悬赏清零；行动状态与原始卡名保留；处女座/魔女/赫尔墨斯/飞马座/被驮/镜中人/双子座各专项）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.27`。

**🔪 真伤不吃任何攻击侧加成（v16.26）：**

**问题：** 戟兵/猫的卡面 `dmgType` 仍为 ⚔️（普攻由 `performAttack` 按真伤标记），导致：
1. `performAttack` 在进入伤害链前已把鼓舞/祭献/酒类/爱妃光环/反击增伤/炽炎加成算进 `dmg`；
2. `applySourceDamageMods` 又按 ⚔️/🔮 给妖刀/凝血/盟誓/星痕/傲慢加成；
3. `applyBaseAttackDamage` 攻击本体同样吃这些加成。

结果真伤被物伤（或法伤）加成放大。

**修复：**

| 文件 | 改动 |
|---|---|
| `battle-engine.js` | 新增 `isTrueDamageAttacker(unit)`（`dmgType==="🔪"` 或 戟兵/猫）；`canApplyBonus` 对真伤返回 false；`getEffectiveAttackDmg` 不再叠加盟誓/凝血/反击；`performAttack` 真伤分支跳过全部攻击侧加成；`applyBaseAttackDamage` 真伤分支跳过全部加成/装备增伤；`applyDamageWithSource` 在 `isUnblockable` 时跳过 `applySourceDamageMods`（覆盖戟兵横扫/龙焰/蝎毒/涅墨西斯等真伤技能） |
| `ai-eval.js` | AI 伤害估算同步：真伤不计鼓舞/祭献/爱妃光环等攻击侧加成 |
| `cards.js` | 戟兵/猫 desc 补「不吃物伤/法伤加成」 |
| `game-state.js` | `CARD_LAST_CHANGED` 戟兵 v5.6→v16.26、猫 v11.25→v16.26 |

**保持不变：** 普通物理/法术单位的鼓舞、祭献、酒类、爱妃光环、反击增伤、凝血、妖刀、盟誓、星痕、傲慢等加成照常生效；断脊/雷刃派生伤害规则不变；真伤仍无视护盾与减伤。

**登记：** `CARD_LAST_CHANGED` 戟兵/猫 v16.26；`?v=` 31 处 16.25→16.26；卡登记表行同步。

**验证：** VM 加载真实 `applyDamageWithSource` / `applyBaseAttackDamage` / `performAttack` / `resolveHalberdierCharge` 跑 **17 项全 PASS**（戟兵/猫真伤无视凝血/妖刀/盟誓/星痕/傲慢及全部攻击侧加成；戟兵攻击本体/蓄力横扫固定伤害；普通物伤凝血、普通法伤星痕回归正常）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.26`。

**🌊 双鱼座不能攻击敌方本体 + 霸体只免疫敌方位移（v16.25）：**

**需求：**
1. 双鱼座新增「不能攻击敌方本体」。
2. 霸体单位不能被**敌方**位移（如塞壬拉拽）；但可以被我方牛仔/歌手等单位位移。准确说：霸体只免疫敌方位移。

**修复：**

| 文件 | 改动 |
|---|---|
| `battle-engine.js` | `canAttackBase` 开头 `isPisces(attacker)` 直接拒绝；`attackBase` 补「双鱼座无法攻击敌方本体」提示 |
| `targeting.js` | 点击敌方城池格时对双鱼座给出明确提示；歌手换位 `checkBind` 不再拦 `superCharging`（友方可位移霸体），定身/横扫蓄力仍拦 |
| `skill-config.js` | `isDisplacementImmune(target, source)` 增加敌我判定：绝对免疫仍挡所有来源；`superCharging`/`virgoBlessed`/`savageWillTurns`/飞马座驮起中/被驮友方等霸体只挡敌方位移，友方可位移；纱琳定身/横扫蓄力仍挡所有来源。`canPullForward`（塞壬拉拽目标过滤）同步排除上述霸体 |
| `skill-effects.js` | `pushBack`/`pullForward`/`pullToCaster`/`moveToGrid`/`swapPositions` 全部把 `caster` 传入 `isDisplacementImmune` |
| `cards.js` | 双鱼座 desc 补「不能攻击敌方本体」 |
| `game-state.js` | `CARD_LAST_CHANGED` 双鱼座 v16.22→v16.25 |

**规则：**
- 双鱼座仍可正常攻击敌方单位，只是**不能攻击敌方本体**；AI/高亮/点击均不再提供本体攻击。
- 霸体对敌方位移免疫；对友方位移不免疫（牛仔拉拽、歌手换位、被驮友方随飞马座移动等）。
- 绝对免疫、纱琳定身、横扫蓄力仍免疫所有来源的位移（不因本次改动放开）。

**登记：** `CARD_LAST_CHANGED` 双鱼座 v16.25；`?v=` 31 处 16.24→16.25；卡登记表行同步。

**验证：** VM 加载真实 `canAttackBase` / `attackBase` / `applyEffect` / `canPullForward` 跑 **31 项全 PASS**（双鱼座不能攻击本体且普通单位可；敌方位移对霸体蓄力/圣盾/野蛮意志/驮起飞马座/被驮友方全部无效；友方牛仔/歌手可位移上述霸体；定身/横扫蓄力友方也不能位移；塞壬目标过滤排除霸体；普通单位位移回归正常）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.25`。

**💋 色欲者夺舍赏金 + 新色欲者继承连杀/悬赏（v16.24）：**

**按用户口径：**
1. 被色欲者夺舍的友方若带悬赏，应给对方发放赏金；
2. 新生成的色欲者应继承旧色欲者的**连杀**与**悬赏等级**。

**问题：** 原转化逻辑直接把被夺舍友方从 `units` 中 splice 掉（`_lustConverted`），既不结算赏金；新色欲者的 `bountyLevel` 固定为 0、也没有继承 `killStreakMap`，旧色欲者的连杀记录在 `removeUnit` 开头就被删除。

**修复：**

| 文件 | 改动 |
|---|---|
| `battle-death.js` | `removeUnit` 删除旧色欲者连杀记录前先暂存 `unit._lustInheritKillStreak`；`lustConvert` 在置 `_lustConverted` 前调用 `grantBountyOnRemoval(chosen)`，并删除被夺舍友方的连杀记录；新色欲者 `bountyLevel` 继承旧色欲者，创建后写入 `gameState.killStreakMap[newLust.id] = { count, unitName: "色欲者" }`（无连杀记录时按 3/5/7/9 阈值兜底）并输出继承日志 |
| `battle-bounty.js` | 删除 `_lustConverted` 的赏金抑制：被夺舍友方有悬赏时按实际结算点正常发放 |
| `cards.js` | 色欲者被动 desc 补「被夺舍友方若有悬赏正常发给对方；新色欲者继承旧色欲者的连杀与悬赏」 |
| `game-state.js` | `CARD_LAST_CHANGED` 色欲者 v11.40→v16.24 |

**保持不变：** 夺舍仍不触发复活/亡语/鼠疫/共生死、不产生击杀归属；被夺舍友方仍正常回卡池；旧色欲者自身死亡时其赏金仍按普通死亡正常发给对方；旧色欲者未转化（选「不转化」/无邪吻友方）时不会凭空生成新色欲者。

**登记：** `CARD_LAST_CHANGED` 色欲者 v16.24；`?v=` 31 处 16.23→16.24；卡登记表行同步。

**验证：** VM 加载真实 `removeUnit` / `lustConvert` / `grantBountyOnRemoval` / `resolveKillRewards` 跑 **26 项全 PASS**（旧色欲者 + 被夺舍友方赏金叠加；新色欲者继承 6 连杀/2 级悬赏；仅一方有赏金；1 连杀也继承；连杀记录缺失按悬赏等级兜底；选「不转化」/无邪吻友方不创建新色欲者；新色欲者死亡时发放继承赏金；后续击杀 6→7 连杀并升级为 3 级悬赏；夺舍不计击杀；旧/被夺舍友方连杀记录清理；带 `_lustConverted` 标记单位移除也发赏金）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.24`。

**💰 反噬下场改为发放赏金（v16.23）：**

**按用户口径：** 反噬达到 2 层被驱逐下场时，对方应获得该单位的悬赏赏金。

**问题：** v16.16 起反噬驱逐走 `popUnit` 主动移除，`grantBountyOnRemoval` 用 `_stallRemoved` 一并抑制了赏金——反噬单位即使带着 1~4 级悬赏离场，对方也拿不到赏金。

**修复：**

| 文件 | 改动 |
|---|---|
| `battle-bounty.js` | `grantBountyOnRemoval` 删除 `_stallRemoved` 抑制：反噬下场按普通「被移除」发放赏金（当时保留 `_lustConverted` 转化离场不发；v16.24 起改为发放） |
| `skill-effects.js` | `removeUnitByStall` 仍走 `popUnit(unit.id, '反噬')`；注释更新为「不算击杀，但正常发赏金」 |
| `cards.js` / `skill-config.js` | 强欲者卡面与贪婪/转嫁技能 desc 补「不算击杀，但正常发放赏金」 |
| `game-state.js` | `CARD_LAST_CHANGED` 强欲者 v16.16→v16.23 |

**保持不变：** 反噬下场仍**不触发**复活甲/猫九命/城池复活/凤凰涅槃/色欲者转化/亡语/鼠疫/共生死，仍**不产生击杀归属/连杀**，仍正常回卡池；色欲者转化离场（`_lustConverted`）在 v16.23 时仍不发赏金（v16.24 起改为发放）；自爆死亡（v16.21）仍不发赏金。

**登记：** `CARD_LAST_CHANGED` 强欲者 v16.23；`?v=` 31 处 16.22→16.23；卡登记表行同步。

**验证：** VM 加载真实 `removeUnitByStall` / `popUnit` / `grantBountyOnRemoval` / `removeUnit` 跑 **12 项全 PASS**（2级悬赏反噬下场 → 对方 mana 10→12、有「悬赏兑现」日志、单位离场、正常回卡池、`unitKills` 不增加；无悬赏不加费；色欲者转化仍不发；自爆死亡仍不发；普通移除仍发；`_stallRemoved` 不再抑制；赏金封顶 15）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.23`。

**🌊 双鱼座免疫秒杀/斩杀/鼠疫 + 下场判定只认非双鱼真实友方（v16.22）：**

**问题：**
1. 双鱼座的「无法命中」只做在 `applyDamageWithSource`（普通伤害）和 `isControlImmune`（控制）里；**骑士秒杀、斩月斩杀、猎人亡语、鼠疫**都是直接改生命值/直接感染，绕过了这两处免疫。
2. 下场判定本来已写「不包括其他双鱼座」，但**奴隶变形为双鱼座后没有触发 `checkPiscesLeave`**——变形出的双鱼座可以和场上另一个双鱼座互相撑场。

**修复：**

| 路径 | 改动 |
|---|---|
| 统一判定 | `game-state.js` 新增 `isPisces(target)`，作为「双鱼座无法命中」的统一入口 |
| 骑士秒杀 | `knightExecute` 的 `targetFilter` 排除双鱼座；`preCheck` 在前方没有非双鱼目标时拒绝，避免浪费一次性技能；`knightKill` 效果层兜底 |
| 斩月 | 标记前两行时跳过双鱼座；斩杀列表/`preSelect` 可斩杀计数排除双鱼座；效果层兜底 |
| 猎人亡语 | 候选列表排除双鱼座；效果层兜底；本路只有双鱼座时提示「双鱼座无法被秒杀」而非「本路无敌人」 |
| 鼠疫 | 手牌选格跳过双鱼座（只有双鱼座时不感染、不扣费、不消耗手牌）；死亡扩散跳过双鱼座（不感染、不扣血）；死亡扩散源兜底 |
| 通用秒杀 | `kill` 效果补双鱼座兜底（当前无卡使用，防未来新增） |
| 下场判定 | `checkPiscesLeave` 抽出 `hasNonPiscesAlly`：只认**非双鱼真实友方**（其他双鱼座/镜像幽灵不算）；加防重入保护，避免多个双鱼座连续下场时重复日志/toast；`奴隶` 的 `transform` 变形后立即调用判定 |
| AI | 骑士/斩月/鼠疫的候选与估值同步排除双鱼座 |
| 卡面 | `cards.js` 双鱼座 desc 改为「无法被伤害、控制、秒杀/斩杀和鼠疫命中」 |

**保持不变：** 双鱼座仍正常占格/可被查看，但骑士/猎人等指定单位为目标的秒杀技能不会再把它列入候选；普通敌人走上述路径时一切照旧；双鱼座有**非双鱼友方**时正常留场。

**登记：** `CARD_LAST_CHANGED` 双鱼座 v10.6→v16.22；`?v=` 31 处 16.21→16.22；卡登记表行同步。

**验证：** VM 加载真实 `applyDamageWithSource` / `getSkillTargetableUnits` / `checkSkillPrerequisites` / `applyEffect` / `hunterExecute` / `applyPlagueCell` / `triggerPlagueDeath` / `checkPiscesLeave` 跑 **33 项全 PASS**（伤害与真伤免疫；骑士目标过滤+preCheck+直调兜底；斩月标记/斩杀跳过且普通敌人正常；猎人候选排除+只有双鱼座提示+普通敌人正常；鼠疫单双鱼座不消耗/同格只感染普通敌人/扩散不感染不扣血；两个双鱼座都下场且各只报一次、有普通友方留下、友方移除后立即下场、两个双鱼座+普通友方都留下且移除后都下场、镜像幽灵不能撑场、奴隶变形后两双鱼互相撑场被拆；普通敌人各路径回归正常）；30 个 JS `node --check` / `new Function` 通过；`play/index.html` **31 处** `?v=16.22`。

**💥 自爆死亡不发放悬赏（v16.21）：**

**按用户口径：** 被悬赏的炸弹兵自爆死亡，不应给对方赏金——自爆是**单位自己杀死自己**，不是被敌方移除。

**问题：** 悬赏原设计为「悬赏单位被任何原因移除（含自爆），另一方获得赏金」。炸弹兵 `bomberSelfDestruct` 与火人 `firemanDetonate`（`selfDestruct` 效果）都会在自爆后调用 `removeUnit`，于是自爆单位仍把自己的悬赏赏金送给对方。

**修复：**

| 文件 | 改动 |
|---|---|
| `battle-death.js` | `removeUnit(unitId, deathRow, deathCol, deathSide, opts)` 新增可选第 5 参 `opts`，透传给 `grantBountyOnRemoval(unit, opts)`；`opts.selfDestruct` 时清除残留的 `lastDamageDealer`（自杀不产生击杀归属） |
| `battle-bounty.js` | `grantBountyOnRemoval(unit, opts)` 在 `opts.selfDestruct` 时直接返回：不发赏金、不打「悬赏兑现」日志、不弹赏金 toast |
| `skill-effects.js` | 炸弹兵 `bomberSelfDestruct` 与火人 `selfDestruct` 两条自爆路径均传 `{ selfDestruct: true }` |
| `ui.js` | 悬赏标记 tooltip：炸弹兵/火人显示「（自爆死亡除外）」，其余单位不变 |

**保持不变：**

- 自爆单位正常离场、正常回卡池；
- **不产生击杀归属**：自爆死亡不计入 `unitKills`/击杀日志（即使 `lastDamageDealer` 有残留也清除）；
- 被自爆炸死的**敌方**若带悬赏，仍按击杀把赏金发给自爆方（伤害来源是自爆单位）；
- 普通移除、爆牌 `popUnit`、反噬驱逐等路径的赏金规则不变（反噬仍不发）。

**登记：** `CARD_LAST_CHANGED` 炸弹兵 v9.1→v16.21、火人 v11.16→v16.21；`?v=` 31 处 16.20→16.21；卡登记表行同步。

**验证：** VM 加载真实 `applyEffect` / `removeUnit` / `popUnit` / `grantBountyOnRemoval` 跑 **18 项全 PASS**（炸弹兵自爆有悬赏仍不发+无「悬赏兑现」日志+已离场+正常回池；普通移除对照仍发；火人自爆不发；被炸死的悬赏敌方仍给自爆方赏金；爆牌仍发；反噬驱逐仍不发；复活甲拦截自爆不死亡不发；无悬赏自爆费用不变；残留 `lastDamageDealer` 时自杀不被记为人头、`unitKills` 不增加且归属被清除）；30 个 JS `node --check` 通过；`play/index.html` **31 处** `?v=16.21`。

**⏳ 时之纱正常移动误报「免疫定身」日志修复（v16.20）：**

**问题：** `applyShaLinCellBinding` 在每次移动后都会被调用，但「免疫定身」检查原先放在**查找定身格之前**。结果时之纱即使没踩到任何定身格，普通移动也会输出「流沙之躯，免疫定身！」。

**修复：** 调整判定顺序（skill-charge.js）：
1. 先查 `gameState.shaLinBoundCells` 当前格是否有定身格；
2. 没有 → 直接返回；
3. 己方定身格 / 已处于定身 → 直接返回；
4. 确认是**敌方定身格**后，才调用 `isControlImmune(unit, { type: "bind" })` 判定并写日志。

定身效果本身不变：普通兵仍被定身 4 小回合，时之纱仍然免疫定身。

**验证：** VM 8 项全 PASS（无定身格不调用免疫/不改状态；敌方定身格调用 1 次且不定身；普通兵被定身；己方定身格不调用；已定身不重复判定）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.20**。

**⏳ 时之纱·光阴逆流修复：持续中的技能不可刷新（v16.19）：**

**问题：** 鞑靼·野蛮意志 / 蔷薇·盟誓持续期间 `skillCooldown` 被冻结为 0（结束后才强制置 10 / 12）。此时若被光阴逆流命中，目标没有可清的冷却，刷新无收益；持续结束后技能仍会照常进入冷却，看起来像「刷新了但结束时又进冷却」。

**修复：** 按用户口径——**正在持续的主动技能不能刷新**。
- 新增 `isActiveSkillDuration(unit)`，覆盖 `savageWillTurns`（鞑靼）与 `roseOathTurns`（蔷薇）；
- `targetFilter.hasCooldown`、单选点击校验、`preCheck`、AI 预检查 / 选目标、`timeReverse` 效果兜底全部排除持续中的目标；
- 直接调用效果也只提示「技能持续中，无法刷新」，不改目标状态、不给时之纱上冷却；
- 卡面 / 技能 desc 补「目标主动技能持续期间不可刷新」。

**验证：** VM 12 项全 PASS（持续判定；持续中的鞑靼/蔷薇不可选；仅持续目标时 preCheck 拒绝；效果直调不刷新/不进冷却；正常斯巴达 5→10 回归）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.19**。

**⏳ 新卡时之纱 + 流沙之躯 / 光阴逆流（v16.18）：**

**卡面：** 2级 · 2费 · 3血 · 0物伤（⚔️ 0 / 射程 0 / 速度 1）。

**被动·流沙之躯：** 免疫定身（只免疫定身；眩晕/沉默/弱化/致盲不免疫）。
- 纱琳主动定身 `setShaLinBind` 改为按 `bind` 判定，跳过时之纱；
- 走入/放置到定身格 `applyShaLinCellBinding` 增加 `bind` 免疫检查。

**主动·光阴逆流：** 选择一名友方，使其所有主动技能冷却立即清零；为该友方减少的冷却小回合数×2 = 时之纱本次技能进入的冷却小回合数。
- 统计字段：`skillCooldown` / `fanCooldown` / `kickCooldown`，合计后一次性清零；
- 只能选**存活、非镜像、至少一个主动技能冷却>0**的友方（`targetFilter.hasCooldown`）；无冷却目标不可选，`preCheck` 也会拦截；
- 动态冷却：`def.cooldownSetByEffect`，`finishDeclarativeSkill` 不再用固定 cooldown 覆盖效果写入的实际值；
- 例：目标 `skillCooldown 6` → 时之纱冷却 **12**；目标 `4+3+2=9` → 时之纱冷却 **18**。

**AI：** `ai-eval` 卡值 +12；技能评分按友方最高冷却总量；`aiSelectSkillTarget` 优先选冷却总量最高的友方。

**验证：** VM 17 项全 PASS（卡面数据；定身免疫 scope；走入定身格；纱琳定身格；6→12；4+3+2→18；无冷却不触发；finish 不覆盖；冷却门槛；目标过滤；按钮显示）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.18**。

**🪓 狂战士出场统计排除镜像（v16.17）：**

**问题：** 狂战士出场时用 `gameState.units.filter(u => u.side !== side)` 统计敌方单位数，镜中人的**镜像**（`isMirror` 幽灵实体）也被算入，导致生命加成与「≥5 变 2 费」判定虚高。

**修复：** 统一为 `u.side !== side && u.life > 0 && !u.isMirror`——只算**存活真实单位**，镜像与复活甲待复活尸体都不计入。

| 位置 | 用途 |
|---|---|
| `game-flow-place.js`（两处） | 放置费用判定（生命≥5→2费） + 入场实际生命 |
| `ui.js` | 手牌上的费用预览 |
| `ai-eval.js` | AI 的狂战士费用估算 |

- 卡面 passive/desc 补「镜像不计入」；`CARD_LAST_CHANGED` 狂战士 v5.6→v16.17。

**验证：** VM 8 项全 PASS（3 真实 + 1 镜像 + 1 尸体 → 生命 4/1 费；4 真实 + 1 镜像 → 生命 5/2 费；AI 费用 1/2；四处静态确认）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.17**。

**⏸️ 强欲者·反噬改为「直接走爆牌路径」（v16.16）：**

**按用户口径：** 反噬达到 2 层是**主动移除**，不是死亡——不触发任何复活，也不触发亡语/鼠疫。

**实现：** `removeUnitByStall` 不再调用 `removeUnit`，改为 `popUnit(unit.id, '反噬')`（爆牌路径）；`popUnit` 增加可选 `reason`，仅调整日志措辞（普通爆牌默认文案不变）。

| 被抑制的机制 | 结果 |
|---|---|
| 复活甲（reviveArmor） | 不触发，不进入 `pendingRevive` |
| 猫·九命（reviveCat） | 不原地复活 |
| 城池复活（蟑螂等 `revive`） | 不复活 |
| 凤凰座·涅槃（phoenixRevive） | 不进入 `phoenixPending` |
| 色欲者·转化（lustConvert） | 不弹转化选择 |
| 亡语（猎手秒杀等） | 不触发 |
| 鼠疫扩散 | 不扩散 |
| 爱神共生死 | 不连带死亡 |
| 击杀归属 / 悬赏 | 不产生击杀、不发赏金（`_stallRemoved` 拦截） |
| 回卡池 | 正常回卡池（爆牌路径） |

**文案：** 强欲者卡面 + 贪婪/转嫁技能说明改为「直接移除下场（不触发复活/亡语/鼠疫）」。

**验证：** VM 17 项全 PASS（复活甲/猫/凤凰/蟑螂/色欲者/猎手亡语/鼠疫/共生死/悬赏/击杀归属/普通爆牌回归）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.16**。

**🐗 鞑靼·铳枪：2/2/1 三段各自结算加成（v16.15）：**

**问题：** 鞑靼普攻在 `performAttack` 中提前分支，只调用 `applyDamageWithSource`（链内仅有星痕/妖刀/凝血等），绕过了通用普攻路径的鼓舞/祭献/酒类/爱妃光环/反击增伤等攻击侧加成 → 普攻「吃不到加成」。

**按用户口径调整（每一段分开计算，+1 → 3/3/2）：**

| 段位 | 基础 | 有 +1 加成 |
|---|---|---|
| 所在格 | 2 | 3 |
| 正前方第一格 | 2 | 3 |
| 正前方第二格 | 1 | 2 |

- 三段各自计算：鼓舞 +1、祭献 +1、爱妃光环 +1、反击增伤、炽炎加成逐段生效；酒类翻倍逐段翻倍。
- 一次性加成（祭献/酒类）只消费一次、但作用于每一段；无敌人/目标非法时不消费。
- 星痕/妖刀/凝血仍在伤害链内逐段结算（与改动前一致）。
- 野蛮意志转护盾按含加成后的每段伤害计算（本次意志上限 2 不变）。
- 日志改为输出「攻击力 3/3/2，实际总伤害 N；每段独立结算加成」，链内星痕/妖刀/凝血修正反映在总伤害里。

**改动文件：** `battle-engine.js`（鞑靼分支新增 `tatarSegmentDmg()`）、`cards.js`（卡面 desc）、`game-state.js`（`CARD_LAST_CHANGED` 鞑靼 v11.72→v16.15）、`play/index.html`（`?v=` 16.14→16.15）。

**验证：** VM 加载真实 `performAttack` 跑 9 项全 PASS（基础 2/2/1；鼓舞/祭献/爱妃 +1 → 3/3/2；酒类 → 4/4/2；反击+2 → 4/4/3；叠加 → 5/5/4；无敌人不消耗祭献；凝血+1 每段 → 3/3/2）；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.15**。

**👓 四眼仔（行动干扰）范围扩大：所有有效单位主动操作（v16.14）：**

**按用户口径：** 敌方回合里，敌方**主动进行且有效**的第一次操作都应被无效化，不再局限于移动/攻击/技能。

**新增覆盖（均在条件校验通过后消耗，无效操作不触发）：**
| 操作 | 入口 | 被无效化时的行动消耗 |
|---|---|---|
| **换位** | `performMirrorSwap`（检查技能封锁/镜像存在/本回合未换位后） | 标记 `mirrorSwappedThisTurn=true`，不能立刻重试 |
| **回绫罗** | `performRiluoReturn`（检查技能封锁/`canRiluoReturn`后） | 消耗本回合移动（`movesLeft=0, moved=true`） |
| **碎镜激活** | `activatePureSky`（检查技能封锁/`canActivatePureSky`后） | 视为已使用（`pureSkyUsed=true`） |

**保留已有覆盖：** 移动、攻击（普攻/本体/蓄力/镜像）、技能；无效移动/攻击/技能/本体仍不消耗。

**文案：** 卡面、技能说明、回合开始日志统一为「使敌方下个回合的第一次**有效操作**（移动/攻击/技能/换位/回绫罗/碎镜等）无效；无效操作不触发」。

**验证（浏览器实战，v16.14）：**
- `pending=true` → 回绫罗：`pending=false`、位置不变、`riluoPlaced=true`、`moved=true/moves=0`；
- `pending=true` → 碎镜：`pending=false`、`pureSkyUsed=true`、减伤未生效；
- `pending=true` → 换位：`pending=false`、位置不变、`mirrorSwappedThisTurn=true`；
- `pending=false` 回归：回绫罗成功到 (2,1) 并拾起、碎镜正常生效、换位成功交换位置；
- 30 个 JS `node --check` 通过；`?v=` 31 处 → **16.14**。

**说明：** 放置手牌、装备商店购买/穿戴、结束回合属于**玩家操作/卡牌操作**，不是单位主动操作，未纳入干扰。

**👓 四眼仔（行动干扰）Bug 修复：改为无效化「第一次一定有效的行动」（v16.13）：**

**① 用户报告的 Bug：无效移动可以骗掉干扰**
- 原逻辑在 `tryMoveUnit` **入口**就消耗 `nerdJamPending`，之后才检查眩晕/蓄力/移动次数/定身/方块/方向/占格等；点一个「不可能走进去」的格子也会把干扰用掉。
- 修复：把消耗移到**全部合法性检查之后、真正执行位移之前**（`game-flow.js`）；无效移动不再触发干扰。被干扰的**有效**移动仍然消耗移动次数（L-2 防重试）。
- 同类问题一并修复：
  - **技能**：原 `useSelectedUnitSkill` 在 `checkSkillPrerequisites` **之前**消耗，点冷却中/被沉默/已用过的技能也能骗掉干扰；改为前置检查通过后再消耗（`skill-effects.js`）。
  - **攻击**：原 UI 在点击敌方/同格敌方时先消耗，`performAttack` 才校验射程/同列/就近/攻击次数/0攻/眩晕/蓄力/谄媚等；改为新增 `isNerdJamValidAttack()` 纯判定，只有**这一击确实有效**才消耗（`battle-engine.js` + `ui.js`）。覆盖大力士/旋斧人/水瓶座/火神强化/天秤座/双剑/双刀三刀/懒惰者/掠影/银运/骑士/剑客/鞑靼/蓄力单位等特殊攻击规则。
  - **攻击本体**：改为 `hasAttackAbility + canAttackBase` 通过后才消耗；斧兵/弩手/重斧兵/双剑的蓄力分支在各自 `auto*Charge` 内校验通过后消耗。
  - **镜中人镜像攻击**：原实现完全没有消耗干扰（可绕过）；已在范围校验后接入消耗。
- `targeting.js` 中 `dispatchSkillTarget` / confirm 的二次消耗已移除（技能入口已处理，避免重复/无效目标消耗）。

**② 顺带修复**
- 多个四眼仔同时开干扰时，`startTurn` 原来只清 **一个** `nerdJamActive`，第二个会残留到下下个敌方回合；改为**一次清空所有**激活的干扰，只给一次 pending。
- 卡面/技能说明/回合开始日志统一为：「使敌方下个回合的第一次**有效行动（移动/攻击/技能）**无效；**无效操作不触发**」。

**验证（浏览器实战，v16.13）：**
- `nerdJamPending[0]=true` → 士兵侧移（无效）：`pending` 仍为 true、位置/移动次数不变；正前方有效移动：`pending=false`、移动次数 1→0、位置不变（被无效化）。
- 无效攻击（射程外+被更近敌人阻挡）：`pending=true`、攻击次数不变、双方无伤；正前方有效攻击：`pending=false`、攻击次数 1→0、敌人生命不变（被无效化）。
- 技能已用（`skillUsedThisTurn=true`）时点技能：`pending=true`；重置后有效技能：`pending=false`、技能被无效化。
- 士兵在城下打本体（无效）：`pending=true`、本体 10 血不变；公主有效打本体：`pending=false`、本体 10 血不变（被无效化）。
- 无干扰时回归：士兵普攻 5→3（首次攻击强化 2）、公主打本体 10→8，均正常。
- 30 个 JS `node --check` 通过；`?v=` 31 处 → **16.13**。

**🔧 标枪手文案微调 + 图鉴详情 ✕ 提示位置修复（v16.12）：**

**① 标枪手：** `本次物伤+1（标枪手基础为2点）` → `本次物伤+1（基础突刺为2点）`（`CARD_LAST_CHANGED` → v16.12）。

**② 图鉴单位详情 ✕ 的「关闭 (ESC)」提示：** 原按钮用原生 `title="关闭 (ESC)"`——桌面悬停会被浏览器原生白框显示，**手机长按会弹在屏幕/页面下方**。
- 改为 `data-tip="关闭 (ESC)"` + `aria-label`（**不再有原生 title**）；
- `ui.js` 悬停委托支持 `[title], [data-tip]`：悬停时用游戏内 `.tooltip` 样式显示，删除原生 title 的逻辑只对 `title` 元素生效；
- `.tooltip` 的 `z-index` 由 9999 提到 **10050**（高于图鉴详情浮层 10001），提示显示在 ✕ 旁边而不是被面板/遮罩盖住；
- 手机长按 ✕ 不再出现浏览器原生底部提示。

**验证：** 打开「标枪手」详情 → ✕ 的 `title` 已移除、`data-tip/aria-label="关闭 (ESC)"`；`mouseover` ✕ → `.tooltip` 显示「关闭 (ESC)」，位置 (1053,278) 紧邻按钮 (1041,286)，`z-index=10050` > 浮层 `10001`；详情主动技能段显示「基础突刺为2点」；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.12**。

**📖 图鉴定量描述补齐 + 日志英文残余清理（v16.11）：**

**① 图鉴「未定量」修复（以代码实际数值为准）**

| 卡 | 原描述问题 | 修订后关键信息 |
|---|---|---|
| **超雄** | 「献祭周围友方，提升下次攻击伤害」无任何数值 | 献祭**周围八格内任意数量**友方，**每个受1点不可抵挡伤害**；自身获得等量「**下次攻击伤害+1**」（可累计，**每回合限1次**） |
| 双剑 | 「自动释放AOE」无伤害值 | 下个我方回合对格内所有敌人造成 **4点法伤** |
| 护盾 | 「消耗此护盾抵挡」无消耗/抵挡量 | 消耗 **1费**，**完全抵挡本次伤害**（本体伤害不触发） |
| 替罪羊 | 无绑定数量/次数 | 最多绑定 **2个** 友方替死（**每局1次**）；修改错字「收到→受到」 |
| 奴隶 | 中文数字混用 | 手牌中 **2张** 奴隶；技能短描述「消耗 **3张** 奴隶变形」 |
| 通讯员 | 无使用频率 | 每回合可位移至任一友方处（**每回合限1次**） |
| 天龙座 | 「不叠加1点」表述错误 | 改为「多只天龙座**不叠加，每回合只结算1次**」 |
| 斩月 | 「HP≤2」英文 | 「**生命≤2**」 |
| 酒鬼 | 被动「免疫饮酒debuff」英文 | 「免疫饮酒**减益**」 |
| 掠影 | 公式 `1+round(...)` 英文函数 | `物伤 = 1 + 已损生命×0.5（**四舍五入**）` |
| 骷髅 | 中文数字 | **2只**骷髅、另外**2格各1只** |
| 军营 / 反击兵 / 绫罗 | 「九宫格」未注明范围 | 统一写明 **3×3 九宫格**（绫罗「正前方三格」→「正前方3格」） |
| 守卫 / 盾兵 | 未说明承担上限 | 承担**全部伤害（溢出伤害忽略）** |
| 巫师 | 「将伤害转移」不明确 | 转移**本次攻击的全部伤害** |
| 标枪手 | AOE 伤害未说明 | 本次物伤+1（**基础2点**），对前一格所有敌人造成该伤害 |

同时把以上 18 张卡的 `CARD_LAST_CHANGED` 更新为 **v16.11**（图鉴「🕐 最新」便于查看本次改动）。

**② 日志英文残余清理（全部按显示文本核对）**
- 献祭日志：`${effect.buff}`（显示 nextAttackBonus）→「**下次攻击伤害 +N**」；
- 「送酒只加**buff**不扣血」→「只加**增益**不扣血」；
- AI 连携日志「🤖 **combo**:」→「🤖 **连携：**」（5 处）；
- 死亡回合/回合上限日志「A **vs** B」→「**A 对 B**」（3 处）；
- 战斗日志中的 **AOE** → **范围攻击 / 范围伤害**（13 处：普攻/九宫格/竖排/铳枪/双剑延迟/龙兵/火神/蓄力横扫等）；
- 排行榜「缺少 **ID**」→「缺少**编号**」；
- 联机失败不再拼接浏览器英文原文（`e.message`/`err.message`/`err.type`），改为「请检查网络/房间码后重试」等中文提示，原始错误仅 `console.error` 记录；
- 卡面英文（HP/debuff/round）一并中文化（见上表）。

**验证：** 实际使用【超雄·祭献】献祭1个友方 → 日志「超雄 献祭了 1 个友方单位，下次攻击伤害 +1！」、`nextAttackBonus=1`、日志无 `nextAttackBonus/buff`；图鉴「超雄」主动技能段显示完整数值；扫库确认 `addLog/showToast` 中文文本除 AI/ESC（保留的通用词/按键名）外无英文单词；30 个 JS `node --check` 通过；`?v=` 31 处 → **16.11**。

**🐞 修复控制台报错 currentUser is not defined（HUD 初始化，v16.10）：**

**现象：** 打开页面控制台报 `Uncaught ReferenceError: currentUser is not defined at updatePlayerAuthHUD (backend-auth.js)`，由 `ui.js` 初始化时的 `updatePlayerAuthHUD()` 调用触发（首次 HUD 账号徽标无法正常渲染，后续登录/开发者流程会再次刷新）。

**根因：** 玩家登录态 `currentUser` 原先声明在 **ui-panels.js**（`let currentUser = null;`），而 `backend-auth.js` 的 `updatePlayerAuthHUD()` 直接引用裸 `currentUser`。脚本加载顺序是 `backend-auth.js(45) → ui.js(63) → ui-panels.js(68)`，`ui.js` 末尾的初始化调用**早于声明所在脚本执行**——此时全局词法绑定尚不存在（跨脚本 `let` 在声明脚本执行前不可见），于是 ReferenceError。

**修复（统一为单一来源 `window.currentUser`，彻底消除声明顺序依赖）：**
- **backend-auth.js**：`playerCurrentUser()` / `setCurrentUser()` 改为读写 `window.currentUser`；`updatePlayerAuthHUD()` 内部用 `const currentUser = window.currentUser || null`（本地变量，任何加载顺序都不会 ReferenceError）；移除裸变量与额外同步。
- **ui-panels.js**：删除 `let currentUser = null;`（保留 `window.currentUser = null` 初始化），并加注释禁止再声明裸变量。
- **rank-score.js**：4 处裸 `currentUser` 改为 `window.currentUser`，解除对声明脚本顺序的依赖。

**验证：**
- Node `vm` 直接加载 `backend-auth.js`（不加载 ui-panels）→ 调用 `updatePlayerAuthHUD()` 不再抛 ReferenceError；`setCurrentUser({nickname:'n'})` → `playerCurrentUser()`/`window.currentUser` 同步，`setCurrentUser(null)` 清零；
- 浏览器（16.10）：页面初始化调用无异常；模拟登录 → HUD 徽标「👤 测试玩家 / ⚙️ 设置 / 🚪 退出」；退出 → 恢复「🔐 登录」；
- **30 个 JS 语法检查通过；`?v=` 31 处 → 16.10。**

**🕶️ 致盲纳入技能封锁 + 「回绫罗」也受封锁（v16.9）：**

**背景：** v16.8 已把「按钮式技能」接入统一封锁检查（`checkSkillLock`：眩晕 / 水瓶座封锁 / 沉默 / 致盲）。本次确认并补齐两点：

1. **鹰眼·致盲属于技能封锁**：`eagleEyeTurns > 0` 时同样禁止镜中人换位、碎镜主动（这两处 v16.8 已调用 `checkSkillLock`，本次补充实测确认，提示为「被致盲，技能失效」）；
2. **绫罗·回绫罗也应被禁止**（修正 v16.8 审计中“回绫罗不是技能、不改”的结论）：`performRiluoReturn()` 入口加入 `checkSkillLock(unit)`，眩晕 / 水瓶座封锁 / 沉默 / 致盲时无法回绫罗，并弹对应提示。

> 注意：只拦**玩家主动点击的「回绫罗」**；绫罗在敌方回合受致命伤时的**自动免死回程**（`tryRiluoLethalEscape`）不走该入口，保持原有被动效果。

**实测（浏览器真实对局）：**
- 绫罗（4,0）绫罗标记在 (3,1)，`eagleEyeTurns=1` → 点「🧵 回绫罗」：toast「绫罗 被致盲，技能失效」、位置不变、标记保留；解除致盲后正常回到 (3,1)、标记清除；
- 同上状态挂 `aquariusDisabledThisTurn` → toast「🌊 绫罗 被水瓶座封锁，本回合不能使用技能」、位置不变；
- 镜中人（4,1）已有镜像 (0,1)，`eagleEyeTurns=1` → 点「🪞换位」：toast「镜中人 被致盲，技能失效」、未换位；解除后正常换位（本体→(1,1)、镜像→(3,1)）。
- **30 个 JS 语法检查通过；`?v=` 31 处 → 16.9。**

**🌊 技能封锁覆盖「按钮式技能」：镜中人换位 / 碎镜主动（v16.8）：**

**问题：** 水瓶座的封锁（命中后下回合 `aquariusDisabledThisTurn`）只拦 `SKILL_DEFS` 声明式技能（如镜中人「生成镜像」），而镜中人「换位」和碎镜「主动减伤」是独立按钮、直接调用函数，**绕过了全部技能前置检查**（水瓶座封锁 / 眩晕 / 沉默 / 致盲）。

**同类入口排查（全部玩家可触发的主动能力）：**

| 入口 | 性质 | 是否需技能封锁 | 处理 |
|---|---|---|---|
| 镜中人「生成镜像」 | 声明式技能 | 是 | 原本已拦（`checkSkillPrerequisites`） |
| **镜中人「换位」** | 卡面「技能：」段落内的主动能力 | **是** | **修复** |
| **碎镜「主动减伤」** | 装备主动技能（「主动使用减伤技能」） | **是** | **修复**（含 AI 自动激活） |
| 镜中人「攻击」 | 普通攻击（卡面「普通攻击为选中一格…」） | 否 | 不改 |
| 绫罗「回绫罗」 | 位移/回收动作（卡面「技能：」只含放绫罗/位移留绫罗） | 否 | 不改 |
| 影舞姬滑步 / 蓄力自动释放 / 复活·亡语 / 免死等 | 被动或自动结算 | 否 | 不改 |
| 手牌功能卡（护盾 / 无中生有 / 鼠疫） | 手牌使用，不是单位技能 | 否 | 不改 |
| 「✅确认」等技能确认按钮 | 属于已开始的技能 | 否（施放时已检查） | 不改 |

**修复：**
- `skill-config.js` 抽出 **`checkSkillLock(unit, def)`**：统一检查 **眩晕 / 水瓶座封锁 / 沉默 / 致盲**，并保留原 `usableWhileControlled`、`ignoresBlind` 豁免；
- `checkSkillPrerequisites` 改为复用该函数（行为不变，提示文案一致）；
- `battle-engine.js` `performMirrorSwap()` 入口、`equipment.js` `activatePureSky()` 入口调用 `checkSkillLock()`；因此玩家按钮、联机主机重放、AI 自动激活碎镜全部受封锁。

**实测（浏览器真实对局）：**
- 镜中人生成镜像后，给本体 `aquariusDisabledThisTurn=true` → 点「🪞换位」弹「🌊 被水瓶座封锁…」、位置不变、`mirrorSwappedThisTurn=false`；解除后可正常换位（本体 (4,0)↔镜像 (0,0) → (1,0)/(3,0)）；
- 沉默 `silenced=1` → 换位弹「被沉默，无法使用技能」；
- 碎镜：`equipmentId='pureSky'` 给本体 → 被封锁时点「🌌减伤」弹封锁提示、`pureSkyUsed=false`；解除后正常激活（`pureSkyUsed=true`）。
- **30 个 JS 语法检查通过；`?v=` 31 处 → 16.8。**

**🪞 镜中人「取消攻击」改为无日志 toast（v16.7）：**

取消镜中人的选格攻击时不再写战斗日志（原 ESC 路径会写「取消攻击。」），统一改为 toast「❌ 已取消攻击」。

三种入口都走同一个 `cancelPendingInteraction()`：
- 「❌ 取消攻击」按钮（`#cancelMirrorAtkBtn`，原本直接改状态，现改为调用统一函数）；
- ESC；
- 点击无效区域。

联机主机端重放 `cancelMirrorAttack` 也改为 toast（network.js）。

**实测：** 选中镜中人 →「⚔️ 攻击」→ 点「❌ 取消攻击」：`awaitingMirrorAttack=false`、按钮消失、toast「❌ 已取消攻击」、战斗日志**无**「取消攻击」；再进入该状态后点空白区域，同样 toast 且无日志。**30 个 JS 语法检查通过；`?v=` 31 处 → 16.7。**

**🎛️ 取消装备/技能补按钮与 toast + 悬停提示统一样式（v16.6）：**

**① 取消装备穿戴有按钮了：** 进入「选择穿戴单位」状态（`awaitingEquipmentTarget`）时，屏幕左下显示 **「❌ 取消装备」**（`#cancelEquipBtn`，与取消技能/取消攻击同风格，z-index 1000）——没有 ESC 键的手机玩家也能直接退出；点击走统一清理 `cancelPendingInteraction()`。`renderUI` 的两处按钮清理列表都加入 `cancelEquipBtn`，状态结束不会残留。

**② 取消反馈改为 toast（不再写日志）：** 取消技能 / 取消装备不再写战斗日志，改为屏幕提示「❌ 已取消技能释放」「❌ 已取消装备购买」；`#cancelSkillBtn` 改为调用统一清理，网络主机端重放 `cancelSkill` 也改用 toast。

**③ 悬停提示统一为游戏内样式：** 不再弹浏览器原生白色提示框。`showTooltip(content, x, y, autoHideMs)` 复用游戏内 `.tooltip` 样式（深色渐变 + 金色左边框 + 圆角阴影），鼠标悬停任意 `[title]` 元素（状态图标/装备/悬赏/按钮提示）时：移除原生 `title` → 按视口边界定位显示 → 移出 / 点击 / 滚动时关闭并恢复 `title`。

**实测（浏览器真实对局）：**
- 装备商店购买复活甲 → 出现「❌ 取消装备」按钮；点击后 `awaitingEquipmentTarget=false`、toast「❌ 已取消装备购买」、战斗日志**无**取消文案、按钮消失；
- 魔女·法伤庇护选目标后点「❌ 取消技能」→ toast「❌ 已取消技能释放」、日志**无**取消文案、`skillUsedThisTurn` 复位可重放；
- 悬停旗手的 🔮-3 图标 → 显示深色金边 `.tooltip`「魔女庇护法伤-3」、原生 `title` 被移除；移出后提示隐藏且 `title` 恢复。
- **30 个 JS 语法检查通过；`?v=` 31 处 → 16.6。**

**🖱️ 点击无效区域统一退出进行中的操作（技能选目标等，v16.5）：**

**问题：** 点击棋盘/面板外的无效区域只会「取消选中」，技能界面仍然保留——例如魔女已经不再选中，但「✅ 确认 (0/1)」「❌ 取消技能」还挂在屏幕上，必须再手动点一次取消才能回到未操作状态。

**修复：** 抽出 `cancelPendingInteraction()`（ui.js；ESC / 取消按钮 / 点击无效区域共用同一套清理，避免多份逻辑漂移）：
- **技能选目标**（`awaitingSkillTarget`）→ 重置施法者 `skillUsedThisTurn` + `clearSkillTarget()`（清空多选/确认/格子/两步选择等状态，可立即重新使用技能）；
- **滑步**（`awaitingGlide`）/ **镜中人攻击**（`awaitingMirrorAttack`）/ **装备穿戴**（`awaitingEquipmentTarget`）同样可被取消；
- 点击无效区域时：先清空选中（单位/手牌），再调用该函数，回到「尚未进行任何操作」的状态；
- 守卫：AI 行动中不打断；弹窗打开时不越权清理（由弹窗自己处理）；教程引导面板 `#tutorialGuidePanel` 加入排除列表（点教程说明不会误取消操作）；
- `onGlobalKeydown` 的 ESC 分支改为调用同一函数（行为保持不变）。

**实测（桌面 1280×720，真实对局）：**
- 魔女：放技能 → 选「庇护1个友方」→「✅ 确认 (0/1)」挂起时点击空白背景 → `awaitingSkillTarget=false`、`skillUsedThisTurn=false`、确认/取消按钮消失、`declarativeWitchReduce` 归 0、选中清空、日志「已取消技能释放」，可立即重新使用技能；
- 有效操作不受影响：点己方单位仍可加入多选、点「确认」正常结算（旗手获得 `witchProtectReduce=3`）；
- ESC 仍可取消技能；无挂起时点击空白仍只取消选中；点击教程引导面板不影响选中。
- **30 个 JS 语法检查通过；`?v=` 31 处 → 16.5。**

**📱 手机端新手教程面板遮挡手牌/预牌堆修复（v16.4）：**

**问题：** 手机上教程引导框（固定浮层）压住「手牌下方」区域——从第六步「结束回合」起，预牌堆与「结束回合」等按钮被盖住，**页面滚到最底也顶不出面板**，玩家无法点击，教程卡死（截图：步骤 11/20 面板盖住预牌堆与底部按钮）。

**根因：** ①引导面板是 `position:fixed` 底部停靠，直接压在页面内容上；②页面没有为面板预留滚动空间，`scrollIntoView({block:'center'})` 到达最大滚动量后目标仍在面板下面；③移动端面板 42vh 偏高。

**修复（ui-overlay.js / style.css）：**
- 新增 `tutorialSyncPanelSpace()`：按面板实际高度写入 `--tutorial-panel-h`，并给 `body` 加 `tutorial-dock-top/bottom` 类；`tutorialShowPanel` 每次渲染后同步，`tutorialPoll` 每 300ms 兜底同步（视口/横竖屏/换行变化），`tutorialEnd` 清理。
- 底部停靠：`body.tutorial-dock-bottom { padding-bottom: calc(var(--tutorial-panel-h) + 16px) }`（**全端生效**，桌面同样修掉「结束回合」被压住）；顶部停靠占位只在 ≤768px 生效。
- 移动端面板缩小占屏：`max-height 36vh`、字号 13px、内边距 10px 14px。
- `tutorialScrollToTarget` 改为**即时滚动**（部分移动端/省电/内嵌环境会忽略 `smooth`，目标停在面板下）；讲解型步骤（无目标元素）在移动端滚到页面底部，让手牌/预牌堆/按钮整体落在面板上方。

**实测（本地静态服务器 + 同源 iframe 模拟手机视口，完整教程）：**
- **390×844**：第六步「结束回合」页面自动滚到按钮可见处——手牌 29–129、预牌堆 264–395、结束回合 409–451、日志 459–579 全部在面板（592–836）上方；点结束回合→选牌→自动进入第十一步；第十一步面板（571–836）下方只剩预留空白，手牌/预牌堆/日志均在面板上方。
- **1280×720（桌面）**：结束回合 341–378，面板 500–712，同样可见。
- 退出教程后 `body` 类、`padding`、`--tutorial-panel-h` 全部清除，恢复原布局。
- **30 个 JS 语法检查通过；`?v=` 31 处（30 个 JS + 新增 CSS 版本号）→ 16.4。**

**顺带：** `play/index.html` 的样式表补上 `?v=16.4`（此前 CSS 无版本号，发版后手机可能一直命中旧样式，导致「代码改了但界面没变」）。

**🎓 教程「第五步：使用技能」改为完整释放后才跳步 + 清理残留步骤特判（v16.3）：**

**问题：** 新手教程「第五步：使用技能」只要点一下【免物伤】技能按钮，教程就自动跳到下一步——此时还在选目标，技能根本没有释放。

**根因：** 完成判定里带了 `旗手.skillUsedThisTurn`，而 `startDeclarativeSkill()`（skill-effects.js）在**开始释放**时就把 `skillUsedThisTurn = true` 置位（用于锁技能），早于「选目标 → 效果结算」，所以「点按钮」被误判成「已用完技能」。

**修复：** 判定改为「技能完整释放」——不在选目标中间态，且免物伤效果真正生效：
```js
check: (st) => {
    if (gameState.awaitingSkillTarget) return false;   // 还在选目标/等待结算，不算完成
    return gameState.units.some(u => u.side === 0 && (u.flagBearerProtectTurn || 0) > 0); // 旗手庇护已生效
}
```
步骤文案同步补充「【免物伤】还需要再点一个己方单位当目标」。

**同时修复（同一轮询函数）：** `tutorialPoll()` 里残留的「装备商店」特判 `tutorialState.step === 10` 与现行步骤表**错位**（下标 10 现在是「第六步：结束回合」），导致结束回合步骤的 `check` 永远被跳过、不会自动跳转。装备商店步骤早已改为讲解型（`requiresAction:false`，且 v15.8 起任意步骤都能开商店），该特判已成死代码——**整体删除**，无用的 `tutorialState.shopPhase` 字段一并移除。现在结束回合后会正常自动进入「极速回合 & 死亡回合」。

**顺带：移除操作型步骤的「跳过此步」按钮**（`tutSkipBtn` 按钮与点击处理，`tutorialShowPanel`）——操作型步骤必须按提示实际完成（或「退出教程」），与「完整释放才算完成」的判定保持一致，避免“没做也能过”导致后续步骤依赖的状态缺失。面板按钮现为「上一步 / 退出教程」（讲解型另有「下一步」）。

**实测（浏览器全流程）：** 操作型步骤面板只有「上一步 / 退出教程」；仅点技能按钮 → 停在第五步（`awaitingSkillTarget=true`、蓝方单位无旗手庇护）；点一个己方单位 → 士兵获得 `flagBearerProtectTurn=2` 并自动进入第六步；点结束回合选牌 → 自动进入下一步；此后逐步点到「教程完成」正常退出模式选择。**30 个 JS 语法检查通过；?v= 30/30 → 16.3。**

**🛠️ 修复：所有模式装备商店打不开（v16.2）：**

**根因：** v14.1 清理英文化残留时，删除范围（`const SKILL_LABELS_EN` → `// ── 棋盘坐标`）**连带删掉了 `equipDescDisplay` 与 `equipShortDisplay`** 两个中文显示助手。装备商店渲染时调用它们 → 抛 ReferenceError（在 async 点击处理器里被吞掉）→ 商店既不打开也无提示，且**所有模式**都受影响。

**修复：** 在 `i18n.js` 补回：
```js
function equipDescDisplay(eqDef) { return eqDef ? (eqDef.desc || '') : ''; }
function equipShortDisplay(eqDef) { return eqDef ? (eqDef.short || '') : ''; }
function cardDetailEN(card) { return null; }   // 防旧调用报错
```
同时移除排查用的临时调试注入。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 16.2。
**🎓 教程「结束回合」步骤完成后自动跳转（v16.1）：**

第 11 步「第六步：结束回合」原来是讲解步骤，点了结束回合不会推进。改为可检测操作步骤：
```js
requiresAction: true, allowedActions: ['endTurn'],
check: (st) => gameState.turn === 1   // 结束回合后轮到红方即完成
```
点 ⚡结束回合 → 「✅ 步骤完成！」→ 自动进入下一步；文案同步改为「（这里实际点一次，教程会自动进入下一步）」。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 16.1。
**🎓 教程「使用技能」步骤完成后自动跳转（v16.0）：**

第 10 步「第五步：使用技能」原来是纯讲解（`requiresAction:false`、`check:null`），使用旗手技能后不会推进。

**修复：** 改为可检测的操作步骤：`requiresAction: true` + `allowedActions: ['skill']`，并加完成判定：
```js
check: (st) => 有蓝方单位 flagBearerProtectTurn > 0 || 旗手 skillUsedThisTurn
```
即实际使用一次【免物伤】后，走「✅ 步骤完成！」→ 自动进入下一步。文案也补了一句提示。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 16.0。
**🎓 教程合并「极速回合 & 死亡回合」（v15.9）：**

原来极速回合散落在「结束回合」「卡池」两步，死亡回合在「卡住怎么办」里。现集中为一步「⏱️ 极速回合 & 死亡回合」（放在结束回合之后、对手回合之前）：
- **极速回合**：第 13 大回合起，每回合结束选 2 张预牌（手牌满时从手牌+新牌中选 2 张弃掉）；
- **死亡回合**：第 25 大回合起，费用不再自然增长；双方都无法伤害敌方城池时按城池生命判定平局/胜负。
其余步骤只保留指引（“特殊规则见下一步 / 见前面的合并步骤”），避免重复。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.9。
**🎓 教程装备商店彻底放行 + 换掉误导 emoji（v15.8）：**

1. **装备商店**：`openEquipmentShop` 里对教程的 `tutorialAllowAction('shop')` 拦截**整个移除**——教程任何步骤都能打开装备商店查看/试用，不再出现「装备商店暂不可用」；
2. **对手回合图标**：`🤖`（暗示对手是 AI，热座/人机误导）改为 `🔄`。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.8。
**🎓 教程步骤完成自动跳转（v15.7）：**

操作型步骤（放置/移动/攻击/放旗手）判定通过后：
1. 先弹出「✅ 步骤完成！」提示并写一条日志；
2. **650ms 后自动进入下一步**，不需要再点「下一步」；
3. 加 `completing` 防重入标记，避免轮询期间重复触发/重复跳步。

讲解型步骤（不需要操作）仍由玩家点「下一步」翻页。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.7。
**🎓 教程步骤完成自动跳转（v15.7）：**

操作型步骤（放置/移动/攻击/放旗手）判定通过后：先弹「✅ 步骤完成！」并写日志，**650ms 后自动进入下一步**；加 `completing` 防重入，避免轮询重复跳步。讲解型步骤仍由玩家点「下一步」翻页。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.7。
**🎓 教程补死亡回合/右键看详情 + 📱 装备介绍完整显示（v15.6）：**

1. **教程补充**：
   - 界面速览：新增「右键（手机长按）任意单位或手牌，可查看完整属性、被动与主动说明」；
   - 胜负说明：新增「死亡回合」（第 25 大回合起费用不再自然增长；双方都无法伤害敌方城池时按城池生命判定平局/胜负）。
2. **装备商店（手机端）**：`@media (max-width:480px)` 把 `.equip-desc` 的 2 行截断（`-webkit-line-clamp:2`）改为完整显示，并给面板加 `max-height:82vh + overflow-y:auto`，长介绍不再变成「……」。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.6。
**🎓 教程删除一句说明（v15.5）：**

按反馈删除「被控制时不一定是坏事——有些技能（如鞑靼的野蛮意志）被控时反而可以施放并净化自己。」一句（属于过细的例外说明，放教程里引导性过强）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.5。
**🎓 教程「装备商店」步骤不再被拦截（v15.4）：**

与 v15.3 的结束回合同类问题：第 13 步文案让玩家点 ⚔️装备商店，但讲解步骤被拦截并提示「装备商店暂不可用」。

**修复：** `tutorialAllowAction` 对讲解步骤同时放行 `shop`；文案改为「实际对局里点⚔️装备商店…（教程里也可以现在点开看看）」。现在讲解步骤允许：技能、结束回合、装备商店三种操作。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.4。
**🎓 教程「结束回合」不再自相矛盾（v15.3）：**

**问题：** 第 11 步文案让玩家「点击⚡结束回合」，但该步骤是讲解步骤，点击被拦截并提示「结束回合暂不可用」。

**修复：** ①`tutorialAllowAction` 对讲解步骤同时放行 `endTurn`（与技能按钮一致）；②文案改为「实际对局里，没有可做的事就点⚡结束回合（教程里也可以现在点，会进入对手回合）」，避免指示点了却不可用。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.3。
**🎓 修复教程里技能按钮不显示（v15.2）：**

**原因：** `ui.js` 渲染技能按钮时用 `tutorialAllowAction('skill')` 判断是否显示；而「第五步：使用技能」是讲解步骤（`requiresAction: false` 且没有 `allowedActions`），于是技能按钮被隐藏——玩家点旗手看不到「免物伤」。

**修复：** `tutorialAllowAction` 增加规则：**非操作型（讲解）步骤允许使用技能**（`!stepDef.requiresAction && action === 'skill'`）。这样讲解步骤里点单位就能看到/试用技能按钮，且不影响需要特定操作的步骤限制。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.2。
**🎓 教程手牌 3 张 + 「弃」按钮保留禁用（v15.1）：**

1. **开局手牌数**：正式对局为 3 张（`initPlayerDeck` 的 `deck.splice(0,3)`），教程之前给了 5 张——已改回 **3 张**（士兵、旗手、牛仔）；
2. **「弃」按钮**：原实现在教程中直接**隐藏**弃牌按钮，与正式对局界面不一致。现改为**保留按钮但禁用**（半透明 + 悬停提示“教程中不可用”，点击提示教程限制），AI 回合仍不显示。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.1。
**🎓 教程文案去掉方位词（v15.0）：**

手机与桌面端的手牌/日志/技能按钮位置不同，教程里“顶部/底部/右侧/右上角”的描述会误导。已统一改为按「区域名称」描述：城池信息、手牌区、战斗日志、技能按钮、爆牌按钮、快捷键提示——不再出现方位词。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 15.0。
**🎓 教程改为双方正常手牌 + 预牌堆（v14.9）：**

**问题：** 教程原来蓝方只有 2 张手牌、红方手牌/牌库/预牌堆全空 —— 界面显示「敌方手牌 0」「预牌堆只有蓝方」，误导性强。

**修复：** `startBeginnerTutorial` 现在给双方都填充演示牌（固定内容、`_fromTestPanel` 标记不回池）：
- 蓝方手牌 5 张：士兵、旗手、牛仔、鼓手、纱琳；预牌堆 3 张；牌库若干；
- 红方手牌 3 张：斧兵、中医、弓箭手；预牌堆 3 张；牌库若干；
- 开局日志注明「双方手牌与预牌堆为演示用固定牌（正式对局从卡池随机抽取）」，避免玩家以为正式对局也是固定牌。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.9。
**🛠️ 修复新手教程无法开启（v14.8）：**

**原因：** v14.6 重建步骤数组时用 `String(v)` 序列化字段，把 `allowedActions: ['place']` 之类的数组写成了**未加引号的标识符**（`allowedActions: place,`）。语法检查能通过（它是合法的 Identifier 表达式），但 **文件加载时会抛 ReferenceError**，导致教程入口失效。

**修复：** 三处改回数组写法：`['place']`、`['move']`、`['move', 'attack']`。

**验证：** 30 个 JS 语法检查通过；教程步骤 19 步齐全；?v= 30/30 → 14.8。
**🎓 教程「回合标记」文案修正（v14.7）：**

原写法「🔽标记表示当前轮到谁」不严谨（三角是带颜色的，颜色即阵营）。改为：「右上角会显示『▶ 蓝方回合』或『▶ 红方回合』——三角颜色与阵营对应（蓝=蓝方、红=红方），表示当前轮到谁。」

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.7。
**🎓 新手教程重建（v14.6）：**

v14.5 的重排脚本把步骤数组清空（标题正则未匹配导致“0 步”并写回空数组）。现**整份重建**教程步骤（19 步，按学习顺序）：
欢迎 → 认识棋盘 → 界面速览 → 费用与手牌 → 放置 → 移动（提到淡蓝可走格）→ 攻击 → 攻击规则 → 技能单位 → 使用技能 → 结束回合 → 对手回合 → 装备商店 → 进阶机制 → 护盾与状态 → 装备详解 → 卡池与弃牌 → 卡住怎么办 & 胜负 → 教程完成。

保留原有前三步的操作引导（放置士兵到中列 / 向前移动 / 攻击同列弓箭手）及其高亮与完成判定；其余为讲解步骤。

**注意**：原步骤 8–13 的具体文案在误删中丢失，本次按功能重写，语义一致但措辞可能与旧版不同。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.6。
**🎓 新手教程步骤去重与顺序修正（v14.5）：**

修复 v14.4 重排脚本造成的重复步骤（护盾/装备/卡池步骤出现两次、标题“卡住了怎么办”未匹配导致缺步）。现按标题去重并按学习顺序输出，共 19 步：欢迎 → 认识棋盘 → 界面速览 → 费用与手牌 → 放置 → 移动 → 攻击 → 攻击规则 → 技能引导（技能单位/使用技能/结束回合/对手回合/装备商店/进阶机制）→ 护盾与状态 → 装备商店详解 → 卡池与弃牌 → 卡住怎么办 & 胜负 → 教程完成。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.5。
**🎓 新手教程按学习顺序重排（v14.4）：**

v14.2 把 6 个知识步骤直接塞在「教程完成」之后，导致玩家在第 13/19 步就结束教程、看不到知识卡片。现整段重排为：
欢迎 → 认识棋盘 → **界面速览** → 费用与手牌 → 放置 → 移动 → 攻击 → **攻击规则** → 技能引导 → 其余原有操作步骤 → **护盾/伤害与状态** → **装备商店** → **卡池/预牌堆/弃牌** → **卡住怎么办 & 胜负** → 教程完成。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.4。
**🎓 教程去掉「费用」高亮（v14.3）：**

新手教程第 3 步「费用与手牌」原来同时高亮顶部的费用（`#p0Mana`）和手牌区；按反馈**去掉费用高亮**，只保留手牌高亮（步骤文案仍会说明费用机制）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.3。
**🎓 新手教程扩写（v14.2）：**

在原有的操作引导（放置/移动/攻击/技能/结束回合/装备）之后，新增 6 个知识型步骤，覆盖“什么是什么 / 不知道怎么做 / 完整游戏内容”：
1. **界面速览**：顶部城池与费用、棋盘行列、底部手牌与预牌堆、右侧日志与技能按钮、各功能按钮；
2. **攻击规则**：同列+前方+射程、同格优先、AOE/真伤、打不到时的排查顺序；
3. **护盾与状态**：血条三段（生命/护盾/法术护盾）、真伤、常见状态图标、被控也能施放的技能；
4. **装备商店**：购买→选单位→每单位 1 件、死亡消失、复活甲保留、只能给当前回合方穿；
5. **卡池与弃牌**：卡池闭环、预牌堆选牌（普通 1 张 / 极速 2 张）、手牌满弃牌、ESC 取消结束回合；
6. **卡住怎么办 & 胜负**：日志排查、快捷键、摧毁敌方城池获胜、平局判定、各模式差异（含单人无限模式）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.2。
**🧹 清理英文化残留（v14.1）：**

英文 UI 早已停用（`currentLang` 恒为 `zh`、`translateText`/`trText` 直接返回中文）。本次删除残留的英文数据与分支：
1. `i18n.js`：删除 `SKILL_LABELS_EN`、`TUTORIAL_QUICK_EN`、`cardDetailEN`、`ensurePhrasesSorted`/`_phrasesSorted`/`_translateCache` 死代码，以及 `lang.en` 词条；`setLanguage` 改为空函数（不再写 `das_lang`）；
2. `skill-config.js`：技能按钮去掉英文 label 分支；
3. `ui-overlay.js`：快速教程去掉 `TUTORIAL_QUICK_EN` 分支，图鉴详情去掉英文详情分支；
4. `game-state.js`：连杀播报去掉英文标签分支。

**未改动**：所有 `trText(中文, English)` 调用点（现在第二个参数只是被忽略，删除它们属于大面积改动，风险高且无行为收益）、`data-i18n` 属性、仍可正常工作的 `t()`/中文词典。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.1。
**📘 教程补充「可移动格」说明（v14.0）：**

快速教程「基本操作 → 移动」条目改为说明**淡蓝色可移动格**：选中单位后标出一步可走格；普通单位正前方一格，机车党/双鱼座/凤凰座/飞马座/镜中人/斯巴达与「参谋在场」时前后左右，狮子座同列前后；不能进敌方城池行/敌方方块/满格；被定身不能离开原格。英文教程同步加入对应段落。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 14.0。
**🔵 可移动格高亮只标一步（v13.9）：**

按反馈调整：淡蓝高亮**只显示「一步可达」**的格子（不再按剩余移动次数做多步 BFS），移动方式差异照旧（正前方 / 四向 / 狮子座同列前后）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.9。
**🔵 选中单位后高亮「可移动格」（v13.8）：**

- 选中己方单位时，把**可走入的格子**标成淡蓝色（`rgba(125,200,255,.30)` + 蓝色描边），与攻击目标高亮（橙/红）区分；
- **按移动方式生成不同集合**：普通单位=正前方一格；机车党/双鱼座/凤凰座/飞马座/镜中人/斯巴达/有参谋在场=前后左右一格；狮子座=同列前后一格；机动>1 的单位按剩余移动次数做 BFS 多步；
- 同时遵守：不能进敌方城池行、敌方方块（赫菲斯托斯）、格子上限 2、敌我重合规则（掠影系可重合）、纱琳定身不能离开原格；
- 实现：`ui.js` 新增 `computeMovableCells()` / `isMovableCell()`（按选中单位缓存），在格子渲染时叠加淡蓝高亮。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.8。
**📱 移动端挂起后按钮失效自愈（v13.7）：**

**现象：** 手机浏览器长时间挂起后返回，按钮偶发全部无响应，必须刷新。

**成因：** 页面挂起时未完成的弹窗 Promise 不会 resolve，`gameState.isModalOpen` / `aiActing` / `networkSkillBusy` 可能残留为 true，所有点击入口被这些“忙”标志拦住。

**修复：** `ui-overlay.js` 末尾新增 `recoverStuckUi()`：**仅当 DOM 中确实不存在任何弹窗容器时**才释放上述标志并 `renderUI()`（避免误伤真实弹窗）；在 `visibilitychange(visible)`、`pageshow`、`focus` 时触发，另有 10s 轻量兜底轮询。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.7。
**⎋ 弃牌面板 ESC = 取消结束回合（v13.6）：**

**问题：** v13.5 的弃牌面板把 ESC 当作「放弃获得新牌」，仍会结束回合；手牌溢出 2 张的弃牌面板（`discardForNewCards2Local`）ESC 也是「放弃新牌」。

**修复：** ESC 统一改为**取消结束回合**：弃 1 张面板返回 `-2`、弃 2 张面板返回 `[-2,-2]`；调用处检测到取消标记后**把已取出的新牌放回预牌堆**并 `return`（日志「结束回合已取消。」），与「选择 2 张新牌」面板（ESC 取消整个结束回合）保持一致。按钮「放弃获得新牌 / 取消（放弃新牌）」点击仍为 -1（放弃新牌但正常结束回合）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.6。
**🃏 无限模式/极速回合：手牌 5 张抽 2 张时可选弃哪张（v13.5）：**

**问题：** 手牌 5 张（上限 6）、回合结束获得 2 张预牌时，`overflow === 1` 走的是旧 `discardForNewCard`：只能**弃 1 张旧手牌**或**放弃两张新牌**，不能弃新牌、也不能自由选择。

**修复：** 新增 `discardOneFromAll(side, newCards)`：弹窗列出「原有手牌 + 新获得的牌」（新牌带 🆕），**任选 1 张弃掉**；弃新牌则只获得另一张，弃旧牌则两张新牌都获得；仍可「放弃获得新牌」。AI 走 `aiSelectDiscard2` 首选；ESC = 放弃。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.5。
**🏹 修复：鹰眼之羽对射手座无效（v13.4）：**

**问题：** `startTurn` 中射手座走特殊分支 `u.attacksLeftThisTurn = 1 + Math.min(3, bonus)`，没有像通用分支那样加 `extraAttacks`；鹰眼之羽的 `extraAttacks += 1` 对射手座完全失效。

**修复：** 射手座分支改为 `1 + Math.min(3, bonus) + (u.extraAttacks || 0)` —— 装备与其它额外攻速来源对射手座生效。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.4。
**🕊️ 净化解禁疗后不死鸟立即补回血（v13.3）：**

**规则：** 存活的不死鸟被禁疗后，若在本回合内通过**净化**（净化师/净化类技能、鞑靼野蛮意志）解除禁疗 → **立即补一次浴火重生**（+1，血≤4 时 +2），不再等到下个我方回合。

**实现：** 新增全局 `phoenixHealOnCleanse(unit)`（game-flow-turn.js）：
- 只对存活的不死鸟生效，要求 `noHeal === false` 且未满血；
- **每回合限一次**：用 `_phoenixHealToken = turnCount` 去重；回合开始的正常回血也会写入该标记，所以“正常回血 + 净化补血”不会同一回合叠加；
- 调用点：`skill-effects.js` 净化效果清 `noHeal` 后、野蛮意志净化清单命中「禁疗」后。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.3。

**🚫 禁疗纳入状态初始化（v13.2）：**

`resetUnitTransientState`（死亡初始化 / 变形共用）补清 `noHeal` 与 `gqDamaged` —— 之前死亡/变形后仍残留禁疗标记，与“死亡不残留状态 / 变身要清干净”的口径不一致。

**禁疗的解除途径（现状）：** ①净化师/净化类技能；②鞑靼·野蛮意志的净化；③复活（复活甲 `revivePendingUnits` 清 `noHeal`，凤凰/猫走新建单位天然无禁疗）；④本次新增：**死亡初始化与变形**也清禁疗。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.2。

**🔥 火人同列免疫改为「全部控制类型」（v13.1）：**

`getControlImmunityScope` 中火人同列的免疫范围由 `[stun]` 改为 `all` —— 火人提供的同列霸体对眩晕/定身/沉默/弱化/致盲等所有控制一视同仁，与其它霸体来源一致。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.1。

**⚒️🛡️ 复活重应用装备 + 控制免疫细分框架（v13.0）：**

**1. 复活后重新应用装备（#9）**：`revivePendingUnits` 在属性按卡面基线重置后，若单位仍穿着 `triggerType: permanent` 的装备，**重新执行一次 `apply()`** —— 复活不再丢失装备提供的生命上限/永久加成；因为只在基线之上应用一次，不会重复叠加。

**2. 控制免疫细分（#10）**：
- 新增 `getControlImmunityScope(target, effectType)`：按来源返回免疫范围（目前所有霸体来源 = `all`；火人同列 = 仅 `stun` 示例）；
- 新增控制类型名表 `CONTROL_TYPE_NAMES`（stun 眩晕 / bind 定身 / silence 沉默 / weaken 弱化 / blind 致盲 / displace 位移 / flatter 谄媚）；
- `isControlImmune(target, effect)` 现在**兼容字符串、对象、省略三种入参**，并按 `effectType` 细分判断与日志（例如「野蛮意志霸体，免疫眩晕！」）；后续新增“只免疫某类控制”的来源，只需在 `getControlImmunityScope` 返回对应数组。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 13.0。

**💀 复活甲复活当回合即可行动（v12.9）：**

v11.94 的「死亡即初始化」会把死亡单位标成 `moved = true / attacksLeftThisTurn = 0`，而复活甲复活函数 `revivePendingUnits` 只恢复属性与状态，没有解除这层行动封锁 → 复活当回合可能不能行动。

已补：复活时重置 `moved = false`、`attacksLeftThisTurn = 1 + extraAttacks`、`skillUsedThisTurn = false`、`movesLeftThisTurn = 速度`，即**复活当回合就能正常移动/攻击/使用技能**。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.9。

**🛡️ 替伤段整体重写 + 规则 9 落地（v12.8）：**

**1. 替伤段统一为唯一实现**（`battle-engine.js`）：
- 顺序固定：**旗手庇护（免疫物伤 → 直接结束）→ 血舞抵消（一次性询问完全抵消所需次数）→ 守卫/盾兵替伤（有替伤者则承受剩余全部伤害，溢出忽略，原目标退出）**；
- **删除旧替伤块**（原 262–303 行整段：重复血舞调用、谄媚取消替伤、第二次守卫查找、`_redirectHandledOnce` 标记与清理全部移除）——不再有“两条替伤路径”的维护陷阱；
- 无替伤者时：血舞/旗手在此处理完后继续走原目标防御链（碎镜/虚无/免疫/无敌/蓄势/护盾/暗影纱/手牌盾…），不会重复弹血舞；
- 谄媚不再拦截替伤（守卫/盾兵不可被邪吻的规则不变）。

**2. 规则 9（applyRule9）真正生效**：
- **伤害部分**：`applyDamageWithSource` 中若 `source.fromSkill && amount > 1` 且施法者卡表 `applyRule9 === true` → **清空施法者本回合全部攻击次数**（派生伤害 `derived` 不重复触发）；
- **位移部分**：新增全局函数 `applyRule9DisplaceCost(caster, movedUnit)` → 标记了 `applyRule9` 的施法者对自己/友方产生位移后，调用它即可**清空被位移单位的移动次数**；
- 老卡不带 `applyRule9` 标记 → 行为完全不变（符合“现有单位不回改”）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.8。

**🐗 野蛮意志「被控制时也可使用」覆盖沉默/致盲（v12.7）：**

**问题：** 卡面写「被控制时也可使用」，但 `checkSkillPrerequisites` 只对 `stun` 放行（`usableWhileControlled`），**沉默（silenced）与致盲（eagleEyeTurns）仍会拦截**，导致被沉默/致盲时反而放不出这个能净化它们的技能。

**修复：** 沉默、致盲两处拦截都加 `!(def && def.usableWhileControlled)` 例外；于是鞑靼在眩晕/催眠/沉默/致盲/定身状态下都能主动开启野蛮意志，开启后立即净化这些状态并获得霸体（`isControlImmune` 在 `savageWillTurns > 0` 时对任何控制返回免疫，含定身）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.7。
**🐗 修复：野蛮意志可被无限刷新（永久霸体漏洞，v12.6）：**

**问题：** `SKILL_DEFS.savageWill` 没有 `preCheck`，效果分支也不检查持续状态。因为持续期间冷却被冻结（`skillCooldown = 0`）且每回合 `skillUsedThisTurn` 会重置，所以**每回合都能重放一次野蛮意志**，把持续时间重置回 4 小回合 → 冷却永远不启动 → **永久霸体 + 永久伤害转盾**。

**修复（双保险）：**
1. `skill-config.js` 的 `savageWill` 增加 `preCheck`：`savageWillTurns > 0` 时拒绝施放（提示「野蛮意志仍在生效中」），与蔷薇「盟誓」一致；
2. `skill-effects.js` 的 `case "savageWill"` 入口再加防御性判断（防止其它路径绕过 preCheck）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.6。
**🌠 新卡：占星师（1级·3费·2血·星坠）+ 版本号 12.1：**

**单位：** 占星师（`astrologer`）——1级 3费 2血 🔮法伤2 射程1 移速1。
**主动·星坠**（`starFall`，自动锁定，冷却 14 小回合，不消耗攻击次数、不能空放）：
1. 施放时**统计每个含敌方单位的格子并锁定**：每有一个敌方锁定一次，同格多个敌人＝多次锁定；
2. **下个我方回合开始时结算**：对每个被锁格子造成 2 点 **AOE 法伤**（锁几次打几次，每次命中该格**当前所有**敌人），并**眩晕命中的敌方 2 小回合**（多次命中不叠加，取最大）；
3. 蓄力期间冷却不倒数；**结算完成立刻进入 14 小回合冷却**；
4. 施法者若在结算前死亡 → 锁定**失效**（`resetUnitTransientState` 清空 `starLocks`）；结算时格子已空 → 该次打击**打空不返还**。
**实现：** `cards.js`（占星师）、`skill-config.js`（`starFall` 定义 + 前置校验）、`skill-effects.js`（锁定逻辑）、`game-flow-turn.js`（`resolveStarLocks()` + 回合开始触发）、`battle-death.js`（死亡清锁定）、`ui.js`（🌠 锁定状态图标）。
**登记：** CARD_LAST_CHANGED `占星师: v12.1`、卡登记表、README/AI_HANDOVER 计数（115 卡 / 64 技能）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.1。

**🌠 占星师数值调整（v12.5）：**

- 费用 **3 → 2**；
- 星坠冷却 **14 → 12 小回合**（蓄力完成结算后开始倒数）；
- 卡面/技能描述、`resolveStarLocks` 冷却数值、`CARD_LAST_CHANGED`（v12.5）与卡登记表同步。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.5。

**🪞 镜中人：五格自由选 + 镜像影响归本体（v12.4）：**

1. **攻击范围**：严格保留「所在格 + 上下左右相邻一格」共五格，**没有就近原则**——想打哪格打哪格；命中格内的敌人全部由伤害链结算（不额外做目标优先级判断）。
2. **镜像影响归属本体**：镜像造成的伤害标签、击杀/人头、连杀/悬赏全部归镜中人本体——`performMirrorPersonAttack` 的 `source` 始终传本体 `unit`，从不传 `mirror`。
3. **镜像自身不算单位**：新增两道保护——`resolveKillRewards(source, victim)` 若 `victim.isMirror` 直接返回（镜像死亡不产生击杀归属/连杀/悬赏）；`removeUnit` 的 `unitKills` 统计也排除 `isMirror`。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.4。

**🪞 镜中人攻击范围恢复原设定（v12.3）：**

v12.2 误把镜中人的攻击范围改成了普通攻击的「同列 + 射程」判定。正确设定是：**所在格 + 上下左右相邻一格（曼哈顿距离 ≤ 1，任选一格）**。

已恢复：`performMirrorPersonAttack` 的合法性判定改回「自身格或相邻一格」，不再要求同列/射程；其余 v12.2 的语义保持不变（谄媚生效、对称格用 `{ derived: true }` 复制伤害、不叠攻击侧加成、不查嘲讽）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.3。

**🪞 镜中人攻击对齐「普通攻击」语义（v12.2）：**

保留原有交互（选中镜中人 → 技能按钮「攻击」→ 点格子），但本质按普通攻击处理：
1. **命中判定**：只校验「这一格能不能打到」——**必须同列、且在射程内**（射程外/不同列直接拒绝并提示）；**不考虑嘲讽/显眼包优先级**；
2. **谄媚生效**：被谄媚的镜中人不能攻击带邪吻的友方（本体格与对称格的目标都过滤 `isFlatterBlocked`）；
3. **伤害一致**：本体格仍打该格全部敌人；对称格复制**同一份最终伤害**，并改用 `{ derived: true }` 结算 —— 不再让攻击侧加成（星痕/妖刀/凝血/盟誓/傲慢等）在对称格上重复叠加；
4. 攻击次数、苍鹰之羽首击必中、`attackedEnemyIds` 记录保持原样。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.2。

**📜 战斗日志保留条数 100 → 300（v12.0）：**

`appendLogText` 的日志条数上限从 100 提高到 **300**（约 3 倍），长时间对局/无限模式可以回看更早的战斗记录；清空日志逻辑（重新开局）不变。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 12.0。

**🧹 重新开局清空界面日志（v11.99）：**

`resetGame` 在打印「=== 游戏开始 ===」之前清空 `#log` 容器与 `gameState.matchEvents`（复盘事件），避免重新开局后仍残留上一局的战斗日志 / 复盘记录；日志条数上限、事件记录重开后的新对局从零开始。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.99。

**🌹 蔷薇盟誓：冷却从效果结束后才开始（v11.98）：**

**口径：** 蔷薇「盟誓」与鞑靼「野蛮意志」一致 —— **持续时间之内技能冷却不倒数**，效果结束的瞬间才进入冷却。

**实现：**
1. `skill-effects.js` roseOath：施放时 `skillCooldown = 0`（持续期间显示就绪，冷却不启动）；
2. `game-flow-turn.js` 每小回合递减：冷却递减条件增加 `!(u.roseOathTurns > 0)`（与野蛮意志同款冻结）；
3. 盟誓结束（`roseOathTurns` 归零）时 `skillCooldown = 12` 并打印「进入 12 小回合冷却」；
4. 技能描述同步：「持续期间冷却不倒数；结束后进入12小回合冷却」。

**鞑靼**：此前已是该逻辑（持续 4 小回合期间冻结，结束置 10），本次仅核对未改。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.98。

**💋 夺舍移除的回池判定收严 + 击杀/连杀确认（v11.97）：**

1. **A 的回池判定**（直接移除路径）：`_fromPool !== false` 且「非测试卡 / 非镜像 / 非双子幻影」才回池；同化者按 `_assimilatorOriginalName` 回原卡；同化者被夺舍同样结算共享池 -3（满了会触发全体死亡），不再因为“不是死亡”而免掉同化代价。
2. **击杀/连杀已作数（确认）**：色欲者被 B 打死时，`applyDamageWithSource` 在单位死亡瞬间调用 `resolveKillRewards(B, 色欲者)` → `unitKills` +1、连杀计数与悬赏升级照常（含血舞击杀 +攻速、剑客 +范围等击杀被动）。夺舍分支只影响「A 的移除」，不影响 B 的击杀/连杀。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.97。

**💋 色欲者夺舍 ≠ 死亡：直接移除（v11.96）：**

**口径（主策）：** 被夺舍的单位 A **不是死亡**，而是直接从场上移除，按来源决定是否回卡池；**不触发任何复活机制**（复活甲/凤凰座/猫/城池复活都不会生效），也不触发死亡类被动（亡语/共生死/击杀归属等）。

**实现：** `battle-death.js` 的 `lustConvert` 分支不再调用 `removeUnit(chosen)`（那会走完整死亡链），改为：
1. 直接从 `gameState.units` 中移除 A（id 不变对象直接移出）；
2. `chosen._fromPool !== false` 时按 `_poolCard`（原始卡）调用 `returnCardToPool()` 回池；非卡池牌（骷髅分裂体/幻影/镜像/测试卡）不回池；
3. 清除 A 的邪吻标记、调用 `nemesisTargetRemoved` 清理因果狙击目标；
4. 随后在原位生成“全新的色欲者”（不额外占用卡池）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.96。

**🧥 暗影纱判定收窄：只看自身法术护盾（v11.95）：**

v11.94 把「没有盾才加」理解成了“任何护盾存在都不加”，正确口径应为：**只检查暗影纱自己提供的法术护盾**——只有已有法术护盾时才不加；生命护盾（护援兵）、蓄势护盾、外来护盾等其它来源**不影响**暗影纱给盾。

已把 `onTurnStart` 条件恢复为 `magicShieldValue > 0`，并同步描述：“每回合开始时，若自身没有「暗影纱提供的法术护盾」，则获得 1 点……只检查法术护盾是否已有；与其它护盾来源互不影响”。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.95。

**🧹 状态初始化 + 夺舍限制 + 暗影纱（v11.94）：**

1. **新增 `resetUnitTransientState(unit, opts)`**（battle-death.js，全局函数）：一次性清理 眩晕/沉默/定身/致盲/弱化/魔矢/野蛮意志/额外攻速/攻击与移动次数/蓄力/无敌/绝对免疫/旗手庇护/魔女庇护/鼠疫/护盾(含法术护盾)/临时增伤/血舞查询标记；**双向清理**：魔矢会归还魔矢人因标记获得的攻击力并解除标记、致盲/弱化/定身会清除施法者对该单位的绑定。
2. **死亡即初始化**：复活甲进入 `pendingRevive` 时调用该函数 → 复活后不残留任何临时状态（凤凰/猫等复活走新建单位模板，天然初始态）。
3. **变形清理**：奴隶变形（两卡换形态）后调用该函数（`keepAction: true`，保留本回合剩余行动），不继承旧形态的控制/减益/护盾/魔矢。
4. **色欲者夺舍限制**：带邪吻的 `镜像 / 双子幻影` 不再出现在夺舍候选里（`!isMirror && !isTwinPhantom`），避免污染卡池计数。
5. **暗影纱**：描述与逻辑改为「**没有任何护盾时才加**」——存在生命护盾/蓄势盾/法术护盾时当回合不加，被打破后下个我方回合重新获得 1 点法术护盾（仍不可叠加）。

**关于共生死**：A 死→复活符合预期；B 因共生死暴毙时若 B 带复活甲，`removeUnit` 会在最前面拦截并进入 `pendingRevive`，会正常复活。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.94。

**📌 登记补漏：血舞 CARD_LAST_CHANGED（v11.93）：**

血舞本次小重做（v11.92：一次确认按需消耗多次额外攻速、可完全抵消本次伤害）漏登记 `CARD_LAST_CHANGED`，导致图鉴「最新」排序不靠前。现补 `"血舞": "v11.92"`（原为 v5.6），并把卡面描述同步为新机制：每次消耗 1 次额外攻速抵消 2 点，一次性询问「完全抵消本次伤害所需次数」，次数不足时询问是否消耗全部剩余次数。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.93。

**🛒💃 装备限当前回合方 + 血舞按需消耗次数（v11.92）：**

1. **装备**：`equipUnit()` 增加严格校验 —— `equipmentBuyerSide !== gameState.turn` 或 `unit.side !== gameState.turn` 时拒绝；即「处于哪一方的回合，就只能给那一方的单位穿装备」（配合 v11.91 的“AI 方不可购买”）。
2. **血舞**：改为**一次性询问“完全抵消本次伤害所需次数”**（每次抵消 2 点）：
   - 受到 1 点 → 询问消耗 1 次（抵消 1）
   - 受到 2 点 → 询问消耗 1 次
   - 受到 3 点 → 询问消耗 2 次（抵消 3）
   - 受到 8 点、有 4 次以上 → 询问消耗 4 次并完全抵消（不再只消耗 1 次挨打）
   - 次数不足 → 询问「消耗全部 N 次（只能抵消 2N 点，剩余仍承受）」
   - 确认框文案会直接写明本次伤害、将消耗次数与可抵消点数；AI 也按需一次扣够次数。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.92。

**🛒 装备商店：禁止为敌方 / AI 购买装备（v11.91）：**

**问题：** 装备商店入口直接取 `side = gameState.turn`，在敌方回合（人机 / 单人无限模式的 AI 回合窗口）也能打开，于是可以给敌方单位（甚至龙兵）穿装备。

**修复：**
1. `openEquipmentShop()` 增加判断：`aiSide >= 0 && side === aiSide` 时直接拒绝并提示「不能为敌方（AI）购买装备」；
2. `equipUnit()` 增加判断：敌方专属 token（`_dragon` / 卡表 `token:true`，如龙兵）不可穿戴装备（即使通过其它路径进入装备选择）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.91。

**⚡ 雷刃主伤害落在「被攻击单位」本身上（v11.90）：**

**问题：** v11.89 把雷刃主伤害改成了直接打「预判的替伤者」（redirectPreview），绕过了被攻击单位自己的结算链 —— 于是血舞身上的 1 点雷刃法伤既不弹抵消确认、也不算它自己的减伤。

**修复：** 雷刃主伤害改回落在 `target`（被攻击单位）本身，由这次结算内部的「血舞 → 替伤 → 防御」链决定最终承受者；溅射保持「先随机一个相邻敌人，再走完整伤害链（链内自行判定替伤）」。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.90。
**📚 文档全量更新（2026-10-25，对应 v16.2）：**

本次只改文档，未改代码。按“不臆测、以源码为准”逐项核对后更新：
- 版本横幅统一为 **v16.2**（AI_HANDOVER / 游戏机制说明 / 技术白皮书 / RELEASE_CHECKLIST / README）；
- AI_HANDOVER 新增 **规则 12d**（替伤段 v12.8 重写、旧块删除、规则 9 已落地）与**工程约定 F/G**（禁止脚本序列化写 JS 数据；英文 UI 已移除但 `equipDescDisplay`/`equipShortDisplay`/`cardDetailEN` 不可删）；
- README 新增「文档与代码一致性核对」表：116 卡（可玩 115）/ 14 装备 / 64 技能 / 30 JS / 30 处 `?v=16.2` / 卡登记表 115 行；
- 卡登记表补充说明：敌方 token「龙兵」按规则不入表。

**核对方式：** Node 脚本直接统计 `cards.js`/`skill-config.js`/`equipment.js`/`index.html` 与卡登记表数据行，未使用记忆值。

**📘 交接文档补全：工程约定 + 伤害链 v11.89 定稿（文档，无代码改动）：**

AI_HANDOVER 顶部新增「🛠️ 工程约定」区块与规则 12c / 23：
1. **改代码方式（硬性）**：先 read 精确读取 → edit 替换单函数/单行；禁止按记忆锚点整段脚本替换（本项目多次因缩进/换行/全角标点 MISS 并留下半截代码）；大改输出完整函数；改完跑 30 JS 语法检查。
2. **部署**：`play/index.html` 的 30 处 `?v=` 必须与改动同时上传并递增，否则命中旧缓存（“上传了但线上没变”）；无 publish 脚本，手动上传。
3. **实测流程**：开发者验证 + 测试模式 + 无限费；加牌进当前回合方手牌；结束回合切阵营。已知坑：技能按钮 `.skill-btn` 的 offsetParent 为 null；技能选目标后必须点「❌ 取消技能」；结束回合需确定 → 选预牌 → 确认。
4. **规则 9 落地**：新卡默认带 `applyRule9: true`，技能结算读取标记扣次数；老卡不带标记维持现状。
5. **新卡登记清单**：cards → CARD_LAST_CHANGED → 卡登记表 → README 计数 → 更新日志 → ?v= → 语法检查。
6. **规则 12c**：旗手先于血舞；血舞完全抵消用 `_redirectHandledOnce` 跳过旧替伤块；伤害累计只计一次；雷刃主伤害打最终承受者、溅射随机目标再走完整链；减伤类日志只在真实生效时打印。
7. **规则 23**：日志真实性——伤害已为 0 时不得打印该段的减免/抵消日志。

**🩸 伤害链审查修复（v11.89）：**

1. 删除重复的 addAttackDamageAcc（v11.84 插入替伤块时留下两处）——攻击提示 / AOE 日志不再翻倍；
2. 碎镜 / 虚无之衣减伤日志只在 amount > 0 时判定，避免伤害本来就是 0 时打印假的减伤日志；
3. 旧链中「旗手庇护」提前到血舞之前（有 / 无替伤者顺序一致：旗手 → 血舞 → 替伤）；
4. 雷刃调整：主伤害落在最终被攻击的单位（有替伤者时是替伤者），溅射先随机一个相邻敌人，再走完整伤害链（链内自行判定替伤）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.89。

**🩸 伤害链收尾：血舞完全抵消只弹一次 + 删除误导日志（v11.88）：**

1. **替伤段去重**：新替伤块在「有替伤者 + 血舞把伤害抵消到 0」时置位 _redirectHandledOnce，旧替伤块入口改为 if (!effectiveUnblockable && !target._redirectHandledOnce) 整段跳过，段末清标记 → 血舞只弹一次、不再有 0 伤害替伤日志。
2. **误导日志**：法伤段「X 的法术减伤使伤害完全抵消」只在确实存在法伤减免（爱妃 reduce>0 / 魔女自带 -3 / 魔女庇护）时打印；伤害本来就是 0 时静默返回。

**验证：** 30 个 JS 语法检查通过；battle-engine.js 中 _redirectHandledOnce 共三处（置位 135、旧块入口 262、清理 302）；?v= 30/30 → 11.88。

**🔍 修正“法术减伤使伤害完全抵消”误导日志（v11.87）：**

**现象：** 血舞把伤害抵消到 0 之后，日志还会出现「守卫 的法术减伤使伤害完全抵消！」，但守卫并没有任何法伤减免属性。

**根因：** 该日志位于法伤减免段，只要进入时 `amount <= 0` 就会打印，不区分“是减免造成的”还是“进来时就已经是 0”（本例是血舞已把伤害清零）。

**修复：** 打印条件收紧为「确实存在法伤减免且生效」：爱妃光环 `reduce > 0`、目标为魔女（自带法伤-3）、或存在魔女庇护 `witchProtectReduce > 0`；否则静默返回（仍不扣血）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.87。

**🩸 血舞完全抵消时不再二次弹窗/替伤（v11.86）：**

**现象（线上实测）：** 血舞抵消进攻时出现**两次确认弹窗**，日志为「血舞先抵消 1 点伤害，剩余 0 点继续结算」→「血舞消耗1次额外攻速，抵消 0 点伤害」→「血舞受到伤害，由同行的守卫 守卫 代为承受！」→「守卫 的法术减伤使伤害完全抵消！」——两次弹窗、且对 0 伤害还走了替伤日志。

**根因：** v11.84 的新替伤块在「替伤者存在」时先调血舞，但血舞把伤害抵消到 0 后没有 return，继续落入旧替伤块，旧块又调用一次血舞并执行 0 伤害替伤。

**修复：** 新块在「替伤者存在」时，血舞抵消后（无论剩余是否为 0）标记 `_redirectHandledOnce`；旧块入口增加该标记判断整段跳过，结束后清标记。于是：有替伤者时血舞只弹一次；完全抵消时不再产生替伤日志；0 伤害分支继续走命中类副作用。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.86。

**🐉 无尽模式两处体验修正（v11.85）：**

1. **预选面板标题**：单人无限模式下从「⚡ 极速回合：请选择 2 张预牌」改为「🧟 无限模式：请选择 2 张预牌」（不再借用极速回合的文案）。
2. **龙兵待机图标改为玩家可见**：新增 `_dragonReady` 标记——生成时 `false`，首次真正行动时置 `true`；状态栏在 `_dragonReady === false` 期间持续显示 ⌛（含玩家回合），行动后消失。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.85。

**🛡️ 替伤块去重 + 邪吻兜底 + 规则 9 标注（v11.84）：**

1. **修复血舞双结算**：v11.81 提前插入的替伤块会无条件调用血舞，而无替伤者时代码继续走原链又调用一次血舞 → 血舞弹两次、抵消两次。现改为**只有确实存在替伤者时**新块才接管（旗手 → 血舞 → 记录追刃 → 递归替伤 → return）；**无替伤者完全放行**给原链按原顺序结算（碎镜/虚无/免疫/无敌/蓄势/护盾/暗影纱/手牌盾 → 血舞 → 旗手）。
2. **追刃记录**：替伤时在新块内记录最终承受单位（守卫/盾兵），保持追刃可选中替伤者。
3. **邪吻效果层兜底**：`skill-effects.js` 的 lustKiss 分支增加「守卫/盾兵不可被邪吻」判断（AI/联机/旧存档绕过 targeting 时同样拦截）。
4. **规则 9 标注**：在 AI_HANDOVER 规则 9 末尾注明「现有技能未回改，此条仅约束新增内容」。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.84。

**💋 邪吻目标过滤：守卫/盾兵不可被标记（v11.83）：**

- `targeting.js` 的 `targetFilter` 新增支持 `notCardNames`（数组），在高亮筛选与确认时各校验一次；
- 色欲者「邪吻」的 `targetFilter` 增加 `notCardNames: ["守卫","盾兵"]` —— 可替伤单位**无法被邪吻标记**（与卡面描述一致）；
- 规则 12/12b（完整伤害链 + 替伤优先级）已在 AI_HANDOVER「一般规则」区；

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.83。

**🛡️ 谄媚与替伤的关系（v11.82）：**

- **可替伤单位（守卫/盾兵）不能被邪吻**（写入色欲者卡面描述）；
- **移除「谄媚拦截替伤」逻辑**：被谄媚的敌方攻击带邪吻的友方且其有替伤者时，伤害**仍由替伤者承担**；
- AI_HANDOVER 规则 12 升级为**完整伤害链**（含替伤段 旗手→血舞→替伤 的优先级）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.82。

**🛡️ 替伤优先级细化：旗手庇护 > 血舞 > 替伤（v11.81）：**

在 v11.80「有替伤者就由替伤者承受全部伤害」的基础上，恢复两条更早的优先级：
1. **旗手庇护优先**：原目标处于旗手庇护且受到物伤 → 直接免疫结束，**不触发替伤**；
2. **血舞先抵消**：原目标（血舞）可先用额外攻速抵消伤害，**剩余部分**才交给替伤者承受（溢出仍忽略）。

顺序因此为：**旗手庇护 → 血舞抵消 → 替伤者承受（溢出忽略）→ 无替伤者才走原目标自身防御**。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.81。

**🛡️ 替伤规则重排：有替伤者就由替伤者承受全部伤害，溢出忽略（v11.80）：**

**问题：** 原实现里，守卫/盾兵的替伤判定排在「碎镜→虚无→免疫→无敌→蓄势盾→护盾→暗影纱→手牌护盾→血舞」之后——于是**先被扣掉的是被保护者自己的护盾**，剩下的才交给替伤者；替伤者防不住的溢出伤害还会继续落到原目标身上。

**现规则（按你的口径）：**
- **只要有替伤者（守卫/盾兵），就由替伤者承受全部伤害**（走它自己的防御链：护盾/减伤/免疫/无敌/爱妃等）；
- **溢出伤害忽略**：5 血守卫替 8 点 → 守卫掉 5 点血，多出的 3 点**不会**转给原目标；
- **只有没有替伤者时**，才按原目标自己的防御结算；
- 谄媚保护保留：替伤者带邪吻且攻击者被谄媚时，取消替伤。

**实现：** `battle-engine.js` 在攻击侧加成结算之后、进入原目标防御链之前插入替伤分支：命中替伤者时递归 `applyDamageWithSource(替伤者, …, { derived: true, redirected: true })`（不再重复叠攻击侧加成、不再二次替伤），随后 `return`，原目标不进入任何防御/扣血流程。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.80。

**🐉 龙兵两项体验修正（v11.79）：**

1. **龙兵攻击本体改走本体伤害函数**：不再直接扣血，而是调用 `applyBaseAttackDamage(unit, 0)` 取伤害值后再扣本体（与普通单位打本体同源，含增伤/装备等本体伤害修正）。
2. **龙兵「待机」状态图标**：生成当回合会显示 ⌛（tooltip「待机：下个敌方回合开始行动」），避免玩家误以为卡住不动。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.79。

**🐗 鞑靼：铳枪随攻击力缩放 + 净化魔矢时返还魔矢人攻击（v11.78）：**

1. **铳枪分段伤害不再写死**：改为按攻击力派生——所在格与正前方第一格 = `dmgValue`，正前方第二格 = `dmgValue - 1`。因此被魔矢人减攻（攻击力 2→1）时伤害变为 **1 / 1 / 0**；被鼓舞等加攻时同步提升。
2. **净化魔矢会返还魔矢人的攻击**：野蛮意志清除自身魔矢标记时，除了还原自己被扣的攻击力，还会把魔矢人因该标记获得的 `magicArrowBuff` 从它的 `dmgValue` 扣回，并解除双向标记（与同化/死亡时的清理逻辑一致）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.78。

**🐗 野蛮意志：使用即净化自身全部负面状态（v11.77）：**

**问题：** v11.74 只放开了「被控制时也能点出野蛮意志」，但施放后眩晕/定身等控制仍然挂着，本回合移动/攻击仍被封锁，观感像"开了霸体却还在被控"。

**修复：** 施放野蛮意志时立即——
- 清除自身所有负面控制/效果：眩晕、定身、沉默、致盲、弱化、禁疗、魔矢人减攻（魔矢会还原被扣攻击力并解除标记）；
- 若本回合是被眩晕封锁的（moved === true 且 attacksLeftThisTurn === 0）→ 恢复本回合的移动与攻击次数（与净化师解除眩晕的恢复逻辑一致）；
- 随后进入 4 小回合霸体（免疫新增控制）。

**验证：** 30 个 JS 语法检查通过；?v= 30/30 → 11.77。

**📌 登记补漏：鞑靼 `CARD_LAST_CHANGED`（v11.76）：**

新增鞑靼时漏登记 `game-state.js` 的 `CARD_LAST_CHANGED`，导致图鉴「🕐 最新」排序里鞑靼不会排在最前。现补：
- `"鞑靼": "v11.72"`（取首次上线版本号）；
- `.Attention/卡登记表.md` 补鞑靼一行（1级/3费/4血/⚔️2/射程2/移速1 + 机制摘要）。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.76。

**📖 龙兵图鉴完善（v11.75）：**

- 龙兵稀有度由 `grade: 0` 改为 **`grade: 3`（⭐⭐⭐ 普通）**，与「费者」等三星普通卡一致；
- 补 `passive: "敌城龙兵"`，图鉴「简介」不再显示"无"（被动区仍展示完整机制说明，主动区为"无"）；
- 仍保留 `token: true`：不进图鉴列表、不进卡组、不进任何卡池，只在单人无限模式生成；在图鉴外通过单位右键查看时显示为完整三星图鉴卡。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.75。

**🐗 修复：鞑靼在被控制时无法使用野蛮意志（v11.74）：**

**问题：** 眩晕/催眠的单位在回合开始时会被统一标记为「本回合技能已用」（`u.skillUsedThisTurn = true`，game-flow-turn.js 回合开始处），导致即使技能前置校验已放行（`usableWhileControlled`），点击野蛮意志仍提示「本回合已经使用过技能」。

**修复：** 回合开始的眩晕封锁改为——仍禁止移动/攻击，但**不再把「鞑靼」的技能标记为已用**：`if (u.cardName !== "鞑靼") u.skillUsedThisTurn = true;`。于是鞑靼在眩晕/催眠/定身/沉默等各种被控状态下都能主动开启野蛮意志 → 进入霸体并解除后续控制影响（眩晕回合数照常递减）。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.74。

**🐉 修复：龙兵混入全卡池（v11.73）：**

**问题：** `initSharedPool()` 用 `gradeLimit[card.grade] || 1` 取份数，龙兵 `grade: 0` 不在 `gradeLimit` 表里 → 落到 `|| 1` 分支，被塞进**全卡池模式的共享牌库**（玩家可能抽到/打出），违反「龙兵只出现在单人无限模式」。

**修复：**
- `initSharedPool()` 遍历 `CARD_LIBRARY` 时先 `if (card.token) continue;` → 龙兵不进共享卡池；
- `initPlayerDeck()` 的卡池构造同样加 `!c.token` 过滤（自定义卡组即便传入旧数据带「龙兵」也不会生成该卡）；
- 图鉴 / 卡组构建 / 全卡池预览此前已过滤 token（v11.62/11.67）。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.73。

**🐗 新卡：鞑靼（1级·3费·4血·同列分段 AOE）+ 野蛮意志（v11.72）：**

**单位：** 鞑靼（`tatar`）——1级 3费 4血 ⚔️物伤，range 2，speed 1。
**被动·铳枪：** 攻击范围为**自身所在格 + 正前方两格**（同列、距离 0~2，AOE 一次打这三格内的所有敌人）；**所在格与正前方第一格伤害 2，正前方第二格伤害 1**。属**非特殊攻击范围**（同列模板，只是 AOE + 分段伤害），因此同样可以攻击自身所在格。
**主动·野蛮意志**（`savageWill`，self，冷却 10 小回合，**被控制时也可使用**）：自身获得**霸体（免疫控制）**，且**每次攻击造成伤害的 100% 转化为自身护盾（本次意志期间上限 2 点）**；持续 **4 小回合**，结束时**护盾保留**，并**从此时开始进入 10 小回合冷却**（持续期间技能冷却冻结）。

**实现：** `cards.js`（鞑靼卡）、`skill-config.js`（`savageWill` 定义 + 眩晕门禁放行 `usableWhileControlled`）、`skill-effects.js`（`case "savageWill"`）、`game-flow-turn.js`（`tatarGainShield()` 伤害转护盾、野蛮意志计时/到期冷却/期间冻结冷却）、`battle-engine.js`（`鞑靼` 专属 AOE 分支：同列三格 2/2/1，命中后转护盾）。

**规则补充：** 「同列范围 + AOE + 分段伤害」仍属**非特殊攻击范围**（例：鞑靼）；只有把「同列」改成「横行/九宫格/全场/自选格」才算特殊范围。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.72。

**🐉 龙兵对齐「正常单位」规则（v11.71）：**

把龙兵当作普通单位审计后，补齐 4 处不一致：
1. **定身**：`tryDragonMove` 增加 `shaLinBindTurn > 0` 判定 → 被定身时不能移动（仍可攻击），与普通单位一致；
2. **踩格触发**：移动后调用 `applyShaLinCellBinding(unit)`（踏入纱琳定身格会被定身）与 `scanMinesTrigger()`（踩雷立即触发）；
3. **谄媚**：攻击目标用 `isFlatterBlocked(unit, e)` 过滤——被谄媚的龙兵不能伤害带邪吻的我方单位（与普通普攻一致）；
4. **嘲讽权**：攻击范围内若有「显眼包」，优先把显眼包所在格作为 AOE 目标（优先于就近原则，与普攻一致）；另外攻击后扣 `attacksLeftThisTurn`、移动后置 `moved` 并扣 `movesLeftThisTurn`，与普通单位的次数/UI 同步。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.71。

**🧱 龙兵现在会被赫菲斯托斯的方块挡住（v11.70）：**

**问题：** 龙兵的前进判定只查了「越界 / 玩家单位重合 / 友方堆叠上限」，**没有查赫菲斯托斯的方块**——方块挡不住龙兵，与「方块：敌方不可走入」的卡面规则不一致。

**修复：** `tryDragonMove()` 增加方块判定——目标格若存在 `gameState.hephaestusBlocks` 里的方块 → 不移动（停在原地，仍可攻击 / 打本体）；方块 3 个我方回合后消失，龙兵恢复推进。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.70。

**🎨 单人无限模式按钮配色（v11.69）：**

新增 `.mode-btn.endless` 配色（原先该按钮没有专属样式，文字在深色面板上对比度差、看着"不太好看"）：
- 底色 暗紫→墨绿渐变 `#3a2a5a → #1e2a3a`，主文字 `#d9f0e0`，描边 `rgba(120,170,150,0.45)`；
- 副标题 `small` 用 `#a8dcc0`（与主文字区分但保持可读）；
- hover 提亮为 `#4a3a72 → #28384c` 并上浮 2px，与其它模式按钮交互一致。
只改 CSS，无逻辑改动；`?v=` 30/30 → 11.69。

**🃏 选卡界面右键/长按查看图鉴：修复卡名匹配（v11.68）：**

**问题：** v11.67 用 `.card-name` + 文本**完全相等**匹配卡名；选卡界面（含单人无限模式的选卡组）卡面上常带「×2 / 已选 / 等级」等附加文字，导致匹配失败、右键/长按无反应。

**修复（`decks.js` 的 `findCard`）：**
- 依次尝试 `data-card-name` 属性 → 后代中 `[class*="name"]` 元素文本 → 当前节点整体文本；
- 匹配前先规范化：去空白、去尾部的「×N / xN」、去括号说明；
- 先尝试**完全相等**，再退化为「以卡名开头且长度接近」的宽松匹配；
- 仍用事件委托绑在 `.deck-builder-panel` 上，切换等级页/重绘后依然有效。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.68。

**🃏 选卡界面右键 / 长按查看卡牌图鉴（v11.67）：**

**需求：** 自定义卡组构建界面里，桌面右键、手机长按任意卡牌，直接弹出该卡的图鉴详情（简介 / 被动 / 主动 / 属性）。

**实现（`decks.js` 的 `showDeckBuilder`）：** 在 `.deck-builder-panel` 上用**事件委托**绑定——
- `contextmenu`：右键命中卡牌元素 → 反查 `CARD_LIBRARY`（依次尝试 `data-card-name`、`.card-name` 文本、最近的祖先文本）→ `showPokedexDetail(card, null)`；
- 触屏：`touchstart` 启动 480ms 长按计时（移动 >12px 取消、`touchend/touchcancel` 清除），触发时用 `elementFromPoint` 定位卡牌 → 震动反馈（若支持）→ 打开图鉴；
- 委托在面板上，卡牌列表重绘（增减选卡、切换等级页）后**依然生效**，无需逐卡绑定。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.67。

**📜 一般规则补充：新增第 12–22 条（文档，无代码改动）：**

按「只收录泛用性强的规则、不收录指向明确的具体机制（如嘲讽）」的口径，在 AI_HANDOVER 顶部规则区新增：
- 12 伤害结算顺序固定（攻击侧加成 → 防御侧 → 扣血）；
- 13 派生伤害（断脊/雷刃）不吃攻击侧加成；真伤无视护盾与减伤；
- 14 护盾消耗顺序（蓄势→外来→自带→暗影纱）与「同来源刷新、不同来源叠加」；
- 15「命中」与「造成伤害」分离（完全抵消时命中类副作用照常，要求造成伤害的效果不触发）；
- 16 伤害类型按 ⚔️/🔮 分别生效；
- 17 控制免疫与个别「只免疫伤害修正」的例外；
- 18 攻击/移动次数相互独立，技能默认不消耗次数；
- 19 基础资源数值（初始 3 费 / +1（特殊 +2）/ 上限 15 / 手牌 6 / 预牌堆 3（极速·无限 4）/ 同格 2）；
- 20 死亡与待复活单位的行动资格、非击杀离场不算击杀；
- 21 卡池闭环（只在四处流转、生成物不回池、按 `_poolCard` 回池）；
- 22 回合口径（计时按小回合、节奏按我方回合）。

**📜 一般规则入库（文档，无代码改动）：**

把这 11 条**默认准则**写入 `.Attention/AI_HANDOVER` 的**最顶部**（标题之后第一段，标注为「一般规则（默认准则，最高优先级）」）：

1. 一般只能在我方城池放置单位；
2. 我方单位最多移动到敌方城下，攻击范围 1/2 的单位站敌方城下且无阻挡可攻击本体；
3. 正常不能左右后移动，只能向前；
4. 同格最多 2 个同阵营单位；
5. 不同阵营不能重合；
6. 非特殊攻击范围的单位都能攻击自身所在格；
7. 蓄力完成的回合一般不能再次蓄力；
8. 攻击遵从就近原则，初始伤害为 0 的单位无法获得攻击能力；
9. 技能伤害 > 1 则消耗本回合所有攻击次数；技能对自己/友方有位移则消耗被位移单位的本回合所有移动次数；
10. 技能一回合只能用一次；
11. 加血不能超过血量上限。

**说明：** 无特殊声明时以这些规则为准，有特殊声明以声明为准；**现有单位不回头改动**，新内容需遵守。

**🐉 龙兵不能进入玩家城池行（v11.66）：**

`tryDragonMove()` 的边界判定由 `nextRow > 4` 收紧为 **`nextRow >= 4`（禁止进入第 4 行＝玩家城池行）**——龙兵最多推进到第 3 行（玩家城下），之后只能攻击本体或攻击范围内的单位，不能踏进玩家城池。30 JS 语法检查通过；`?v=` 30/30 → 11.66。

**🐉 龙兵不能与敌方重合 + 占友方堆叠上限（v11.65）：**

**改动：**
- `tryDragonMove()`：前进目标格若存在存活玩家单位（非镜像）→ **不移动**（龙兵不能与敌方重合）；随后仍用 `canAddUnit` 校验，**占友方堆叠上限（每格最多 2 只龙兵）**；
- `spawnDragonSoldiers()`：敌方城池格若被玩家单位占据 → **该格不生成**（避免生成即重合），其余仍按「每格不足 2 只则各生成 1 只」。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.65。

**🐉 龙兵行动改为「先攻击→再移动→循环复查」（v11.64）：**

**问题：** 原 `dragonSoldierAct` 每回合只做一次判定（攻击 or 移动），移动后不会重新检查新位置能否攻击，可能漏打；被阻挡时也不会再尝试攻击本体。

**改动：** 拆成 `tryDragonAttack()`（自身格 → 正前方一格，就近原则 AOE；否则城下打本体）与 `tryDragonMove()`（向玩家城池前进一格），`dragonSoldierAct` 改为**最多 4 次循环**：先攻击 → 再移动 → 再复查攻击（移动后新出现的可攻击目标也会打）→ 直到「攻击与移动都已完成」或无法继续；两者都无法执行时记录日志。每回合仍是最多 1 次攻击 + 1 次移动，不会变强。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.64。

**⚔️ 双剑：横扫释放当回合不能再蓄力（v11.63）：**

**问题：** 双剑的横扫蓄力在下一个我方回合开始时释放（`dualswordDelayedAttacks`），但释放后 `isSweepCharging` 立即被清空，导致**同一回合内还能再次点击蓄力**——与「蓄力完成攻击的回合不能再蓄力」的规则不符（对比机车党/炽炎射手/琴魔都有 `*ReleaseTurn` 限制）。

**改动：** 新增 `dualswordReleaseTurn` 标记——
- 释放横扫时置位（`game-flow-turn.js` 横扫结算处，日志同步提示「本回合不能再蓄力」）；
- `autoDualswordCharge` 蓄力入口检查该标记，命中则提示「横扫蓄力已在本回合释放，不能再蓄力」并拒绝；
- 每个我方回合开始时（`startTurn` 开头）先清除该标记，使限制只覆盖释放当回合，下一回合恢复可蓄力。

**验证：** 30 个 JS 语法检查通过；`?v=` 30/30 → 11.63。

**🧟 新模式：单人无限模式（v11.62）：**

**入口：** 模式选择新增「🧟 单人无限模式」→ 自定义卡组构建（与现有自定义卡组规则一致）→ 开局。**玩家固定先手（蓝方）**，敌方不出牌（空卡组）。

**规则：**
- 预牌堆 3 → **4 张**，每回合结束**选 2 张**入手（复用极速回合的选 2 与弃 2 流程）；
- **每回合 +2 费**（上限仍 15）；
- 关闭「第 50 大回合强制结算」与「第 25 大回合死亡回合」，全局无加速/极速/死亡回合变化，只认本体血量；
- 敌方城池行（红方第 1 行）的 **3 格**，每个敌方回合开始时，每格若不足 2 只则各生成 **1 只龙兵**（每回合最多 3 只；格子满了不生成）；
- **龙兵**（新 token 卡，6 血 / ⚔️2 / 移速1）：生成当回合**待机**，下个敌方回合开始行动；每回合按「**攻击 ＞ 攻击本体 ＞ 前进**」行动：
 - 攻击：攻击范围内「自身所在格」或「正前方一格」，按**就近原则**选一格，对该格内**所有**我方单位各造成 2 物伤（AOE）；
 - 攻击本体：推进到玩家城池前一格（城下）且该格无我方单位时，直接打本体 2 点；
 - 前进：向玩家城池方向前进一格（目标格已满则不动）；
- **胜利目标：摧毁敌方本体**（自己本体归零则失败）。
- 界面：单人无限模式下**隐藏敌方手牌与敌方预牌堆**（右侧只显示己方信息）。

**实现：** `decks.js`（模式按钮/`resetGame` 增加 `opts.mode`、预牌堆补到 4）、`main.js`（endless 分支：选卡组 + 空敌方卡组 + `mode:'endless'`）、`game-state.js`（`getPrepoolMax()`）、`game-flow-turn.js`（每回合 +2 费、预牌堆容量、选 2、关闭回合上限/死亡回合、AI 回合改走 `endlessEnemyTurn`，并新增 `spawnDragonSoldiers` / `dragonSoldierAct`）、`cards.js`（龙兵 token）、`ui.js`（隐藏敌方手牌/预牌堆）、`ui-overlay.js` + `decks.js`（token 不进图鉴/卡组/全卡池）、`i18n.js`（模式文案）。

**验证：** 30 个 JS 全部通过语法解析；龙兵为 `token:true`（不进图鉴/卡组/卡池，且 `_fromPool:false` 死亡不回池）。

**🧹 无中生有文案收尾：卡池不会不足（v11.61）：**

按卡池闭环设计，**卡池牌总数守恒、实际不可能出现"卡池不够抽 2 张"的情况**，因此去掉面向玩家的"不足兜底"说明，只保留代码内的静默保护：
- 卡面：「…可在己方回合使用：从卡池随机抽取 2 张牌加入手牌（用后本牌回到卡池）」（删除"卡池不足时抽到多少算多少"）；
- 确认弹窗：「从卡池随机抽取 2 张牌。」；
- 代码：`drawCount = Math.min(2, deck.length)` 与「卡池中没有牌了」仅作静默兜底，正常对局不会触发。

**验证：** 30 个 JS `node --check` 通过；`?v=` 30/30 → 11.61。

**✨ 无中生有：只从卡池抽牌，不再凭空补牌（v11.60）：**

**问题：** 原实现为了"保证一定抽到 2 张"，在卡池不足时会**从 `CARD_LIBRARY` 随机补一张新牌**（带 `_fromWuzhong` 标记）——这与「无中生有＝从卡池里随机抽牌」的设计不符，也破坏了卡牌守恒（凭空多出牌）。

**改动：**
- 删除凭空补牌兜底：现在只从玩家**卡池**（`deck`）随机抽取 `min(2, 卡池数量)` 张；
- 卡池为 0 → 不可使用（提示「卡池中没有牌了」）；卡池只剩 1 张 → 只抽 1 张；
- 抽到的牌就是真正的卡池牌 —— 死亡/弃掉/被用掉都照常回卡池；「无中生有」自身用后也回卡池（v11.58 已接）；
- 卡面文案同步：「不可放置到场上，可在己方回合使用：从卡池随机抽取 2 张牌加入手牌（卡池不足时抽到多少算多少；用后本牌回到卡池）」；
- 确认弹窗与日志文案统一改为「卡池」。

**验证：** 30 个 JS `node --check` 通过；抽牌路径只剩 `deck.splice`（已无 `CARD_LIBRARY` 兜底与 `_fromWuzhong` 生成）；`?v=` 30/30 → 11.60。

**🎴「怎么出卡池就怎么回卡池」：按原始卡名+属性回池（v11.59）：**

**问题：** v11.58 之前回池是按**当前卡名**查 `CARD_LIBRARY` 重建卡牌——变形/同化过的单位（例：奴隶变形为剑客、同化者）会按"新名字"回池：牌库凭空多出一张剑客、少一张奴隶，卡牌张数守恒但池内构成被改写。

**改动：** 单位从卡池打出时快照原始卡 —— `placeUnit` 里 `newUnit._poolCard = { ...card }`（清理测试/生成标记与禁用状态），之后：
- `removeUnit` 回池分支优先用 `unit._poolCard`（无快照的旧单位/旧存档回退按 `cardName` 查表，保持兼容）；
- **变形（奴隶→任意卡）**：卡的"身份"变了，但 `_poolCard` 仍是奴隶 → 死亡按**奴隶原名+原属性**回池；
- **同化者**：`_poolCard` 是原卡 → 死亡按原卡回池（`_assimilatorOriginalName` 仅作回退）；
- **复活传播**：猫九命 / 城池复活 / 凤凰座涅槃（`phoenixPending` 增加 `poolCard` 字段）/ 色欲者重生，均把 `_poolCard` 一起带过去，保证中途复活不会丢失原卡；
- 手牌功能卡（护盾 / 无中生有 / 鼠疫 / 奴隶手牌）本来就用原卡对象回池，无需快照。

**验证：** VM 实跑 8 项全 PASS——变形单位（当前名"剑客"，快照"奴隶"）死亡后回池的是**奴隶且 cost=0 / life=1 等原属性**；同化者按 `_poolCard` 回原卡；无快照老单位按名字回退；生成牌（`_fromPool:false`）即使有快照也不回池；30 JS `node --check` 通过；`?v=` 30/30 → 11.59。

**🎴 卡池闭环补全：功能卡 / 同化者 / 转化 / 奴隶变形 也回池（v11.58）：**

**统一助手：** 新增 `returnCardToPool(side, card, reason)`（`game-state.js`）——把从卡池取出的牌放回牌库并洗牌、清理禁用状态；带 `_fromWuzhong`（无中生有卡组不足时补的牌）或 `_fromTestPanel`（测试卡）的**生成牌判定为非卡池牌 → 直接销毁不回池**。

**接入点（本次补上的"卡消失"漏洞）：**
- **手牌护盾**（`battle-shield.js` 两处：AI 判定 / 人类确认）用掉后回池；
- **无中生有**（`skill-charge.js`）用掉后回池（它抽的牌本来就在池里；卡组不足补的牌带 `_fromWuzhong` 不回池）；
- **鼠疫**（`skill-charge.js`）用掉后回池；
- **奴隶变形**（`skill-effects.js`）消耗的 2 张奴隶手牌回池；
- **同化者**（`skill-effects.js` assimilate）：记录 `_assimilatorOriginalName`；同化者死亡时**按原卡名回池**（共享生命归零时全员同归于尽也会逐张回池）；
- **被色欲者转化的友方**：转化移除时按卡池牌照常回池（`_lustConverted` 现在只阻止亡语/击杀归属，不再阻止回池）；
- 手牌超上限弃牌（AI/人类两条通道）原本已回池，保持。

**验证：** VM 实跑 8 项全 PASS——护盾用掉回池 / 无中生有补牌不回池 / 测试卡不回池 / 同化者按原卡名回池 / 被转化友方回池 / 生成牌死亡不回池 / 牌库计数准确；30 个 JS `node --check` 通过；`?v=` 30/30 → 11.58。

**已知设计特性（非 bug）：** 奴隶变形后，场上那张牌的"身份"会变成目标卡（死亡时按新名字回池）；与消耗回池的 2 张奴隶牌合起来，**卡牌总数守恒**，但池内构成会变化。

**🎴 卡池闭环：只有「从卡池打出的牌」死亡才回池（v11.57）：**

**问题：** v11.56 只删掉了 `_stallRemoved` 这一条判断，「是否回池」仍靠几个零散标记（`isMirror` / `isTwinPhantom` / `_fromTestPanel`）推断，**漏了骷髅分裂体**——骷髅放置时会在目标格与同横行额外生成 2~3 只骷髅，这些"复制体"死亡时会被当成卡池牌回池，等于凭空给牌库加牌。

**改动：引入统一的「卡池来源」标记 `_fromPool`**
- **从手牌打出**（`game-flow-place.js` `placeUnit`）：`_fromPool = !card._fromWuzhong && !card._fromTestPanel` —— 真卡池牌 = true；「无中生有」在卡组不足时从 CARD_LIBRARY 补的牌（带 `_fromWuzhong`）与测试卡 = false；
- **生成单位显式 false**：骷髅分裂体（×2 处）、双子幻影、镜中人镜像（`createMirrorUnit`）、教程演示单位（`createTutorialUnit`）；
- **复活保留来源**：猫九命 / 城池复活 / 凤凰座涅槃 / 色欲者重生，均原样继承原单位的 `_fromPool`（复活不会改变这张牌的出身）；
- **`removeUnit` 回池条件**改为 `unit._fromPool !== false && （原有的 pendingRevive/reviveTimesLeft/同化者/镜像/幻影/测试卡/色欲者 排除项）`；无标记的旧单位/旧存档按卡池牌处理（向后兼容）。

**效果（你要的规则）：** 卡池牌只会在 **手牌 → 预牌堆 → 场上 → 卡池** 之间流转；骷髅分裂体、双子幻影、镜像、教程单位、测试卡、无中生有补牌死亡后**不再污染卡池**。

**验证：** VM 抽取真实 `removeUnit` 实跑 8 项全 PASS——卡池牌回池 / `_fromPool:false` 不回池 / 无标记兼容回池 / 双子幻影·镜像·测试卡不回池 / 待复活不回池 / 反噬驱逐的卡池牌仍回池；30 个 JS `node --check` 通过；`?v=` 30/30 → 11.57。

**遗留待确认（本次未改）：** ①手牌功能卡（护盾 / 无中生有 / 鼠疫）**使用后直接从手牌移除、不回池**；②色欲者转化友方、同化师同化单位属于「吞卡」设计。这两类是否也要回池，等你确认。

**🔄 反噬驱逐（强欲者）也回卡池（v11.56）：**

**问题：** `battle-death.js` 的 `removeUnit` 中「死亡回卡池」条件里带有 `&& !unit._stallRemoved`，导致**反噬达到 2 层被驱逐下场**的单位不会回到牌库 —— 强欲者每被反噬驱逐一次，卡池就永久少一张，卡牌闭环断裂（牌库只会越打越少）。

**改动：** 删除该条件（`removeUnit` 回池判断只保留 `pendingRevive / reviveTimesLeft / isAssimilator / isMirror / isTwinPhantom / _fromTestPanel / 色欲者` 这些排除项）；`_stallRemoved` 标记**仅保留**用于「不产生击杀归属」（`battle-death.js`）与「不发放悬赏」（`battle-bounty.js`）——反噬下场依旧不算被谁击杀。`skill-effects.js` 中反噬相关注释同步更正。

**验证：** VM 抽取真实 `removeUnit` 实跑 3 场景 PASS——①反噬驱逐（`_stallRemoved=true`）→ 卡池 +1 且日志「回到卡池」；②普通死亡 → 仍正常回池（回归）；③复活甲待复活（`pendingRevive`）→ 不回池；30 个 JS `node --check` 通过；`?v=` 30/30 → 11.56。

**📘 快速教程内容更新 + 结束回合按钮文案（v11.55）：**

**① 文案删除：** 结束回合按钮的「（喊"过"）」括号及其内容已删除 —— `i18n.js` 的 `hud.endTurn` 与 `play/index.html` 按钮文本同步改为纯「结束回合」（0 处残留）。

**② 教程内容更新（`ui-overlay.js` 速查教程面板）：**
- **基本操作**：明确「点<b>高亮空格</b>移动（自由移动单位可前后左右）」「点<b>高亮敌方</b>攻击（同列/射程内/无遮挡，<b>与自身同格的敌人也能打</b>）」；补齐「装备商店 → 给未穿装备单位买装备（每单位限 1 件）」；图鉴说明补上「查看所有单位**与装备**」。
- **快捷键**：新增 <kbd>ESC</kbd> 取消选择/关闭弹窗。
- **回合流程**：开始回合说明补充「刷新移动/攻击/技能次数与『每回合限一次』效果」；行动阶段补充「穿装备」。
- **通用机制**：新增「⏱️ 小回合 / 大回合」口径说明（计时类按小回合递减；『每回合/本回合/下回合』= 该单位一个我方回合 = 2 小回合）；护盾段补上<b>血条三段</b>（绿=生命 / 蓝=护盾 / 紫=暗影纱法术护盾，总长不变）与消耗顺序（蓄势 → 外来 → 自带 → 法术护盾）；新增「⚔️ 装备」条目（每单位 1 件，星痕/断脊/暗影纱等被动举例）。
- **常见问题**：新增两条——「提示数字与预想不一致？飘字/日志显示的是实际结算后伤害（含装备/增益/护盾吸收/减伤）」「有敌人与自己同格？只能先打同格（就近原则）」；费用说明补上加费单位示例（费机 / 国王）。

**验证：** 教程 HTML 标签平衡检查通过（ul/ol/li/h4/p/kbd/div/strong/b 全部成对，正文 2,323 字符）；30 个 JS `node --check` 通过；`?v=` 30/30 → 11.55。

**🔧 回合口径修正：区分「计时（小回合）」与「行动节奏（我方回合）」（v11.54）：**

**发现（v11.53 的错在哪里）：** v11.53 把「每回合 / 本回合 / 下回合」一股脑替换成「小回合」，但代码里两类机制的递减时机不同——
- **计时类**（`skillCooldown` / `fanCooldown` / `kickCooldown` / `stun` / `weakenedTurns` / `invincibleTurns` / `absoluteImmunityTurns` / `roseOathTurns` 等）在 `startTurn` 中遍历**所有单位**递减 → 每**小回合** −1；
- **行动节奏类**（蓄力解算 `isCharging` / `superCharging` / `halberdierCharging` / `motCharging` / `blazeChargeTurns`、攻击与移动次数、`skillUsedThisTurn` 等）只处理**当前行动方单位** → 每**我方回合**一次，即 **2 小回合**。

**修正内容：**
- **重斧兵**：蓄力在本方回合开始解算，`superChargeTurnsLeft = 2` 代表 **2 个我方回合** → 文案改为「蓄力 **2个我方回合（4小回合）** 后攻击」（v11.53 误写成 2小回合，此处纠正）；冷却 1大回合 → **2小回合**。
- **斧兵 / 弩手**：「下回合自动攻击」→「**下个我方回合（2小回合后）**自动攻击」；冷却 4 / 2 小回合（按 `skillCooldown` 原值）。
- **机车党 / 炽炎射手 / 琴魔**：蓄力按本方回合计数 → 「蓄力 1/2/3 **个我方回合**」「蓄力完成**的我方回合**」。
- 全量还原节奏类措辞（每/本/下/该/当/同一/某小回合 → 回合），只保留计时类的「N 小回合」：**13 个文件、176 行**。
- 游戏内规则说明更新为：「一方行动一次 = 1 小回合；双方各行动一次 = 1 大回合（=2 小回合）。计时类（冷却/眩晕/无敌/绝对免疫/弱化/持续效果/护盾次数）统一按小回合；『每回合 / 本回合 / 下回合』指该单位的一个我方回合（=2 小回合），用于蓄力、限次、行动次数这类行动节奏说明」。
- 保留已核对正确的小回合换算：酒鬼 **4小回合**（`invincibleTurns=4`）、枷锁猎手 **2小回合**（`absoluteImmunityTurns=2`）、禁卫 **2小回合**（`disabledTurns=2`）、纱琳 定身 **4小回合** / 冷却 **4小回合**、其余冷却 4 / 2 小回合。

**验证：** 30 个 JS `node --check` 通过；卡片文案抽查（重斧兵 / 斧兵 / 弩手 / 机车党 / 炽炎射手 / 琴魔 / 射手座）与代码节奏逐条对齐；`?v=` 30/30 → 11.54。

**📖 图鉴描述审计 + 回合单位统一为「小回合」（v11.53）：**

**一、图鉴描述审计（113 张卡逐条跑图鉴渲染逻辑）**
- 渲染规则：简介 = 被动名 · 技能名；被动区按 desc 拆分；主动区取 desc 的技能段（无则回退 skillDesc）。
- 结果：**结构错误 0 处**——无被动/主动错位、无主动区缺失、无文字截断、无重复段。唯一内容缺口：**巫师**（`passive` 为空导致简介显示"无"）→ 补被动名「转嫁」。
- 记录拆分规则（后续新卡须遵守）：被动+主动双技能卡 desc 必须写成「…被动文字。技能：…」或「…被动文字。主动：…」；纯主动卡 desc 以「技能/主动」开头；纯被动卡 desc 不写技能段。

**二、回合单位统一（1 大回合 = 2 小回合，全部改为小回合口径）**
- 按代码实际值换算（不是简单 ×2 的单独校准）：
 - **重斧兵**「蓄力2大回合」→「蓄力2小回合」（`superChargeTurnsLeft = 2` 本就是小回合），冷却 1大回合→2小回合；
 - **酒鬼**「两回合内免疫死亡」→「4小回合内免疫死亡」（`invincibleTurns = 4`）；
 - **枷锁猎手**「1回合绝对免疫」→「2小回合绝对免疫」（`absoluteImmunityTurns = 2`）；
 - **国王** → 「每当己方小回合开始时结算：若上一轮（2个小回合）内国王未受伤，本小回合手牌费用-1；受伤则+1」；
 - **天鹅座**「一回合内可先切形态再用当前形态的技能」→「同一个小回合内…」。
- 大回合→小回合（×2）批量：纱琳 / 影舞姬 / 调酒师 / 塞壬 / 号角兵 / 护援兵 / 牛仔 / 歌女 / 斧兵 冷却 **2大回合→4小回合**；弩手 / 双剑 冷却 **1大回合→2小回合**；禁卫 持续 **1大回合→2小回合**；影舞姬 眩晕 2回合→2小回合。
- 裸「回合」→「小回合」全量替换：**14 个文件、211 行**（cards / skill-config / equipment / ui / ui-overlay / skill-effects / battle-engine / game-flow-turn / ai / ai-eval / battle-death …），含「每回合→每小回合」「本回合→本小回合」「下回合→下个小回合」「蓄力完成的回合→蓄力完成的小回合」等；冷却日志的 `Math.ceil(x/2)大回合` 一并改为 `x小回合`（技能按钮提示同步）。
- 保留：`我方回合/敌方回合/友方回合`（本身就是半轮=小回合的时点引用）、HUD 的「第N大回合」计数器（回合数显示，非时长描述）。
- 游戏内规则说明同步：「双方各行动一次合称一个大回合（= 2 个小回合）；卡面与提示里的所有时长、冷却、持续回合统一按小回合描述（如"冷却4小回合"= 2 个大回合）」。
- 装备文案同步：霜痕「冰冻命中敌人一回合」→「2小回合」；暗影纱「每回合」→「每小回合」。

**验证：** 113 卡图鉴渲染复跑：0 结构问题、无「小小回合」重复前缀、无残留「大回合」；30 个 JS `node --check` 全通过；`?v=` 30/30 → 11.53。

**🛡️ 新卡：斯巴达（1级·2费·3血·1物伤）+ 主动技能「盾击」；同格攻击通用化（v11.52）：**

**新卡：** 斯巴达（`spartan`）——1级 2费 3血 ⚔️1物伤 range2 speed1。
**被动·重装方阵：** ①攻击范围为**自身所在格及正前方 2 格**（同列距离 0~2，走通用普攻路径）；②**可自由前后左右移动**（并入自由移动名单：移动 + AI 寻路）；③**每攻击一次，主动技能剩余冷却 -1**（普攻与攻击本体都算）。
**主动·盾击**（`spartanBash`，self，冷却 5 小回合，不消耗攻击次数）：①自身 **+2 护盾**——作为独立外来护盾来源，**重复释放只刷新为 2（不叠加）**，且可与**外来护盾/自带护盾叠加**；②对**所在格 + 正前方一格**内所有敌人造成 **1 法伤**并**眩晕 2 小回合**（受控制免疫判定）。

**通用化改动（同格攻击）：** 按「有攻击能力且非特殊攻击范围的单位都能攻击自身所在格」的原则，修正**骑士**的攻击距离判断（原 `distance <= 0` 拒绝同格，改为 `< 0`）；通用普攻、UI 高亮、AI 目标筛选本来就允许距离 0（`双刀/三刀/剑客/火神/水瓶座` 等特殊范围攻击保持原规则不变）。
**可复用钩子：** 新增 `onAttackReduceSkillCooldown(attacker)`（`battle-engine.js`）——「普攻一次 → 主动技能冷却 -1」，以 `SKILL_CD_ON_ATTACK_CARDS = ["斯巴达"]` 名单驱动，后续同机制卡只需加卡名；已接入通用普攻路径与攻击本体路径。

**注册同步：** `cards.js`、`skill-config.js`（SKILL_DEFS.spartanBash）、`skill-effects.js`（`case "spartanBash"`）、`battle-engine.js`（钩子 + 骑士同格修正）、`game-flow.js`（自由移动名单）、`ai.js`（自由移动寻路）、`ai-eval.js`（AI 估值 +13）、`game-state.js`（CARD_LAST_CHANGED v11.52）、`卡登记表`、`README`（113 卡 / 62 技能）。

**验证：** 30 个 JS `node --check` 全通过；VM 抽取真实代码实跑 14 项全 PASS——钩子 5→4→3、归零不变负、其它卡不受影响；盾击自身护盾 +2、同格/正前方敌人各 1 法伤 + 眩晕 2、距离 2 不被命中、重复释放护盾仍为 2、与外来护盾叠加为 4、与自带护盾叠加为 3。

**🧥 暗影纱法术护盾改为不可叠加（v11.51）：**

**问题：** 暗影纱的 `onTurnStart` 原为 `magicShieldValue += 1`，**每回合都叠加**，穿久了会攒出多层法术护盾（与「获得一点」的描述不符，法伤单位几乎无法穿透）。

**改动：** 改为**仅在当前没有法术护盾时获得 1 点**（上限 1；被打掉后下回合重新获得）；装备描述同步为「每回合开始时，若自身没有法术护盾，则获得1点只能抵挡法伤的护盾（不可叠加，被打掉后下回合重新获得）」，AI_HANDOVER 装备表同步。

**验证：** VM 抽取真实 `onTurnStart` 实跑：连续 3 回合 `magicShieldValue` 恒为 **1**（不叠加）；把它清零后，下一回合恢复为 **1**；30 个 JS `node --check` 全通过；`?v=` 30/30 → 11.51。

**🛡️ 护盾显示并入血条（v11.50）：**

**改动：** 单位血条改为三段——**绿 = 生命 / 蓝 = 护盾（含反击兵蓄势护盾）/ 紫 = 暗影纱法术护盾**；蓝段接在绿段右侧、紫段接在蓝段右侧，**血条总长度不变**（生命 + 护盾超过上限时按比例压缩，仍占满整条）。原先独立的「🛡️N」徽标与状态栏「🔮🛡N」图标**已移除**，数值并入血条文字：`❤当前生命 🛡护盾 🔮法术护盾`。

**实现：** `ui.js` 血条计算改为 `barDenom = max(上限, 生命+护盾+法术护盾)` 做等比缩放（`hpPct/shieldPct/magicPct`），血条颜色仍按「生命/上限」比例判定（>60% 绿 / >30% 黄 / 其余红）；新增 CSS `.hp-shield`（#3b82f6 蓝）、`.hp-magic`（#a855f7 紫）两段与 `.hp-shield-txt/.hp-magic-txt` 文字色；`.hp-bar` 改为 flex 排布，三段 `height:100%`，移动端高度自适应（8px/6px/5px）不变。

**验证（浏览器实测 5 种组合）：** 血条宽度在所有组合下**恒为 114px**（总长度不变）；三段实测比例——4/6+2盾 = 绿65.9% 蓝32.9%；3/4+1盾+2法术 = 绿49.4% 蓝16.5% 紫32.9%；1/3+1法术 = 绿32.9% 紫32.9%（余量留空）；满血6/6+2盾 = 绿74.1% 蓝24.7%（超上限等比压缩仍占满）；无护盾 = 绿98.8%（内容区 100%）。颜色值实测 #4ade80 / #3b82f6 / #a855f7，文字显示 `❤4🛡2`、`❤3🛡1🔮2`。

**⚖️ 伤害链口径统一（v11.49，按裁定落地）：**

①**血舞完全抵消伤害时，命中类副作用照常触发**（v11.48 审计存疑①）——移除「amount 归零即清 hitLanded」的逻辑：凝血禁疗、断脊追加（15% 上限物伤）、甘泉标记、霜痕冰冻、伤害贡献统计都照常；**血魔指环不回血**（其描述要求「每造成一次伤害」，抵消后实际伤害为 0，`heal=0` 自然不触发）。霜痕的触发条件由 `amount>0` 改为 `hitLanded`。
②**爱妃法伤减免改按「最终承受伤害的单位」**（替伤时即守卫/盾兵所在位置），与魔女/魔女庇护口径一致（存疑②）。
③**妖刀倍率改按「最终承受者」血量判定**（替伤时用守卫/盾兵血量；若替伤者带邪吻被谄媚拦截，则回退原目标）（存疑③）。
④**攻击提示/AOE 日志统一为「攻击输出」口径**：累计点移到「攻击侧修正之后、目标侧防御之前」，护盾吸收与减伤抵消的部分也计入，不再出现「实际打中但日志显示 0」（存疑④）。
⑤**血魔指环保持 `Math.round(伤害/2)`**——与装备描述「伤害一半数值（四舍五入）」一致，未改动（存疑⑤）。

**验证：** 30 个 JS `node --check` 全通过；VM 实跑 10 项全 PASS——血舞全抵消→不掉血但凝血禁疗触发 / 霜痕仍冰冻 / 血魔不回血 / 断脊仍追加 2 / 妖刀按替伤者 50% 血翻倍（守卫 5→1）、替伤者满血不翻倍 / 0攻+盟誓+断脊=2 / 护盾全吸收时提示显示 2（不再 0）。

**🔍 伤害结算链 & 战斗提示全面审计（v11.48）：**

**修复（显示值 ≠ 实际伤害）：**
①`performAttack` 各分支的提示原先用「攻击侧计算值」（`dmg`），不含星痕×1.5 / 妖刀×2 / 凝血+1 / 盟誓+1 / 断脊等链内修正——现全部改用「本次攻击实际扣血」累计（`beginAttackDamageAcc`/`takeAttackDamageAcc`，在 `performAttack` 入口开始累计）：骑士、双刀/三刀 的 toast，以及掠影 / 银运 / 旋斧人 / 火神 / 水瓶座 / 剑客 的 AOE 总伤害日志。
②同化者目标原先不计入累计（共享池在掉血、提示却是 0），现按共享池实际损失计入。
③标枪手「突刺」AOE 改为**结算后**按实际扣血总量提示（原先在结算前显示单目标计算值）。
④双剑延迟 AOE 的逐条日志改为实际扣血值（含星痕/傲慢等攻击侧修正）。

**验证：** 30 个 JS `node --check` 全通过；VM 实跑 10 项 PASS——AOE 累计=3×2=6、目标被护盾全吸收时只计实际扣血、同化者按共享池、0攻+盟誓+断脊=2、盟誓受击-1 / 外来护盾优先 / 攻击本体 1+1 回归。

**存疑（未改动，待决定）：**
①`hitLanded` 与既有日志条目冲突：血舞用攻速完全抵消伤害时会置 `hitLanded=false`，导致凝血禁疗 / 断脊 / 甘泉 / 血魔指环 / 伤害贡献 / 霜痕 被跳过（只有追刃记录仍触发），而更新日志明写「照常触发」。
②爱妃法伤减免按**原目标**结算、魔女按**替伤者**结算，顺序不一致。
③妖刀倍率判定用**原目标**血量，伤害被替伤到守卫时仍可能按原目标 ≤50% 血翻倍。
④AOE 日志改为「实际扣血」后，若目标被护盾完全吸收，日志会显示 0（旧版显示理论值）。
⑤血魔指环回血 `Math.round(伤害/2)`：1 点伤害回 1 血（等于 50% 向上取整）。

**🦴 断脊/雷刃的派生伤害不再叠加盟誓/凝血等攻击侧加成（v11.47）：**

**问题：** 盟誓「自己造成的物伤+1」、凝血之刃「物理伤害+1」原先加在**每一次**物理伤害结算上。断脊（目标生命上限 15% 物伤）和雷刃（每 2 次攻击闪电）是在同一次普攻内部**再次调用** `applyDamageWithSource` 的派生伤害，于是「被魔矢人压到 0 攻的蔷薇 + 盟誓 + 断脊」被算成 0+1（主伤害）+（1+1）（断脊）= 3；正确口径是 0（基础）+1（盟誓）+1（断脊）= **2**——盟誓只加在普攻本体那一次。

**修复：** `applyDamageWithSource` 新增 `opts.derived` 标记；断脊、雷刃的二次结算改为 `{ derived: true }` 调用并**跳过攻击侧修正**（盟誓/凝血/星痕/妖刀/傲慢），只按自身数值结算；普攻本体照常吃全部加成。

**验证：** 30 个 JS `node --check` 全通过；VM 实跑 14 项全 PASS——被标记0攻+盟誓+断脊 打 3 血 = **2**（toast 累计同为 2）、打 10 血 = 3、只有盟誓 = 1、只有断脊（主伤害 0 不触发）= 0、未减益时 主 2 + 断脊 2 = 4、雷刃 主 1 + 闪电 1 = 2、常规凝血 +1 仍生效；另含攻击本体 1+1、攻击能力判定、外来护盾优先。

**💬 攻击提示改为「本次攻击实际造成的总伤害」（v11.46）：**

**问题：** 一次普攻可能触发多次伤害结算——主伤害之外，**断脊**（目标生命上限 15% 物伤）和**雷刃**（每 2 次攻击闪电）都是在伤害链内部再调一次 `applyDamageWithSource`。v11.45 的 toast 只统计主伤害那一次，于是「被魔矢人减攻的蔷薇 + 盟誓 + 断脊」实际打出 1 +（1 + 盟誓 1）= 3 点，toast 却只显示 1。

**修复：** 在伤害链**实际扣血**的位置累计「本次攻击者对目标造成的伤害」——新增 `beginAttackDamageAcc` / `addAttackDamageAcc` / `takeAttackDamageAcc`：主伤害、断脊、雷刃闪电、以及守卫/盾兵替伤后落到替伤者身上的伤害都按真实扣血量累加；其它来源的伤害（如雅典娜格挡反击）不计入。`performAttack` 与大力士「摔投」的 toast 改为读取该累计值，因此**提示数字 = 目标实际掉的血**。

**注意：** 正因按实际扣血统计，伤害被护盾/免疫完全挡下时提示会是 0（护盾吸收另有独立日志）；标枪手「突刺」的 AOE 汇总提示保持原样。

**验证：** 30 个 JS `node --check` 全通过；VM 实跑 16 项全 PASS——盟誓+断脊 的提示值与实际掉血一致（4/4）、仅盟誓=1、无来源与其它来源伤害不计入、`take` 后归零、护盾全吸收时累计=0、盟誓受击-1、攻击本体 1+1、攻击能力判定、外来护盾吸收、替伤 -1。

**💬 战斗提示改为显示「实际结算伤害」（v11.45）：**

**问题：** `performAttack` 的 toast 用的是伤害链**之前**的 `dmg`（= dmgValue + 普攻内增伤），而星痕×1.5 / 妖刀×2 / 凝血+1 / 盟誓+1 / 傲慢+1 都是在 `applyDamageWithSource` 里才加上去的。于是「被魔矢人压到 0 攻的蔷薇 + 盟誓」实伤 1、toast 却显示「造成 0 伤害」；带凝血之刃 / 星痕之杖 / 妖刀 / 傲慢的单位，提示数值也一直偏低。

**修复：** 把攻击侧伤害修正抽成唯一函数 `applySourceDamageMods(sourceUnit, source, target, amount, dmgType, log)`（星痕/妖刀/凝血/盟誓/傲慢，`log=false` 时静默不写日志）；`applyDamageWithSource` 改为调用它，`performAttack` 在结算**前**用同一函数算出 `shownDmg` 供 toast 使用——显示值与实际伤害由同一份逻辑产生，不会再分叉。`attackBase` 原本就用 `applyBaseAttackDamage` 的返回值，无需改动。本次无卡牌数值改动，`CARD_LAST_CHANGED` 不变。

**验证：** 30 个 JS `node --check` 全通过；VM 载入真实 `battle-engine.js` + `battle-shield.js` 实跑 25 项全 PASS——预览函数：0攻+盟誓=1 / 2+盟誓=3 / 法伤不加盟誓 / 凝血+1 / 星痕×1.5 / 妖刀低血×2 / 傲慢≤2血+1 / 静默不写日志；伤害链：0+盟誓=1、2+盟誓=3（不重复计入）、凝血+1、星痕×1.5；另含攻击本体、攻击能力判定、盟誓减伤/护盾/替伤回归。**同类点：** 大力士「摔投」的单目标提示同步改用同一预览；标枪手「突刺」是 AOE 汇总提示，跨目标修正（妖刀低血）逐个不同，仍按汇总值显示、以实际结算为准。

**🎯 被魔矢人压到 0 攻时判「无攻击能力」，导致盟誓加伤失效（v11.44）：**

**问题：** 魔矢人「基础伤害-1」把 1 攻单位（如蔷薇）压到 `dmgValue 0` 后，`performAttack`、`ui.js` 点击攻击与可攻击高亮、AI 攻击本体判断、死亡回合判定全都按 `dmgValue <= 0` 直接判「无攻击能力」。于是蔷薇即使开了盟誓（物伤+1）也点不出攻击，加伤永远打不出来；同理，被标记单位若带**凝血之刃**（物伤+1）或带**反击增伤 counterBonus**，也同样打不出伤害。

**修复（新增统一判定，`battle-engine.js`）：**
- `getEffectiveAttackDmg(unit)` = `dmgValue` + 盟誓(+1，物伤) + 凝血之刃(+1，物伤) + 反击增伤(counterBonus)——与 `performAttack` / `applyBaseAttackDamage` / `applyDamageWithSource` 中**不经过 `canApplyBonus` 排除**的加伤项保持一致，不新增任何伤害项；
- `hasAttackAbility(unit)`：基础伤害 > 0 直接可攻击；被减益压到 0 时，**仅当卡牌模板本身有伤害**且有效攻击伤害 > 0 才放行。模板 0 攻的卡（爱妃/护盾/军营/白羊座等）保持永不攻击，与既有的「0 攻不受加成」规则（canApplyBonus）一致。

**接入点：** `performAttack` 攻击守卫、`attackBase` 攻击本体守卫（蓄力单位在上方分流，仍按原逻辑）、`ui.js:65` 点击攻击守卫、`ui.js:206` 可攻击目标高亮、`game-flow-turn.js` `canSideDamageBase`（死亡回合/僵局判定）、`ai.js` 攻击本体分支、`ai-eval.js` 攻击本体估值（改用有效攻击伤害）。

**验证：** 30 个 JS `node --check` 全通过；VM 载入真实 `battle-engine.js` + `battle-shield.js` 实跑 23 项全 PASS——魔矢标记(0攻)+盟誓 可攻击且端到端实伤 1、无盟誓不可攻击、0攻+凝血 可攻击、模板 0 攻卡即使带反击增伤也不可攻击、凝血加伤不吃法伤、0 基础伤害+盟誓 打出 1；另含盟誓减伤/护盾/真伤/攻击本体/回血/替伤等回归项。

**🔧 蔷薇·盟誓时长定稿为 6 小回合（v11.43）：**

**调整：** 持续时间 **5 小回合 → 6 小回合**（冷却仍 12 小回合）。取 6 的原因：技能在自己回合施放，而 `startTurn` 的递减在**每个小回合开始时**对全场统一执行，施放当回合不会再递减——因此 6 小回合正好覆盖「施放回合 + 接下来两个自己的回合」（5 只能覆盖一个半）。

**改动：** `skill-effects.js`（`roseOathTurns` 5→6 + 施放日志/提示）、`skill-config.js`（技能 desc）、`cards.js`（卡面 desc）、`game-flow-turn.js` / `game-flow-place.js`（注释）、`game-state.js`（CARD_LAST_CHANGED 蔷薇 v11.42→v11.43）、`卡登记表`。机制实现未变（受击 -1 / 物伤 +1 含攻击本体 / 普攻回血 / 替伤生效 / 真伤绕过）；v11.42 条目的「5 小回合」为当时实现，最终值以本条为准。

**验证：** 30 个 JS `node --check` 全通过；VM 载入真实 `battle-engine.js` + `battle-shield.js` 复跑 26 项全 PASS（`roseOathTurns` 统一改用 6，含「递减 6 次即 6 小回合」计时断言）；`?v=` 30/30 同步 11.43。

**🔧 蔷薇·盟誓改为小回合计时（v11.42）：**

**更正：** 需求口径是**小回合**（v11.41 误按大回合换算）——持续时间 **10 小回合 → 5 小回合**，冷却 **24 小回合 → 12 小回合**；卡面、技能描述、战斗日志统一改称「小回合」，`startTurn` 递减日志改为按小回合显示剩余（不再 `ceil(/2)`）。

**改动：** `skill-config.js`（cooldown 24→12 + desc）、`skill-effects.js`（`roseOathTurns` 10→5 + 施放日志/提示）、`cards.js`（卡面 desc）、`game-flow-turn.js`（递减日志）、`game-flow-place.js`（字段注释）、`game-state.js`（CARD_LAST_CHANGED 蔷薇 v11.41→v11.42）、`卡登记表`。机制实现未变：受击 -1（真伤绕过、替伤者同样生效）、物伤 +1（含攻击本体）、普攻回血 1、禁疗/满血规则不变。

**验证：** 30 个 JS `node --check` 全通过；VM 载入真实 `battle-engine.js` + `battle-shield.js` 复跑 25 项全 PASS（同 v11.41 用例，`roseOathTurns` 改用 5）；`?v=` 30/30 同步 11.42。

**🌹 新卡：蔷薇（1级·3费·6血·1物伤）+ 主动技能「盟誓」；伤害结算路径优化（v11.41）：**

**新卡：** 蔷薇（`rose`）——1级 3费 6血 ⚔️1物伤 range1 speed1，无被动。
**主动技能「盟誓」**（`roseOath`，targetType self，冷却 24 小回合 = **12 大回合**）：使用后 **5 大回合**（10 小回合）内——
①**每次受到的伤害 -1**（真伤无视减伤、麻木者不吃减伤，与碎镜/虚无之衣同一口径；作为替伤者时同样生效）；
②**自己造成的物伤 +1**（与凝血之刃同一结算位置，覆盖普攻/技能/机制物理伤害，**攻击本体同样 +1**）；
③**每次普攻回复 1 点生命**（攻击单位与攻击城池均计入；禁疗无效、满血不溢出）。
持续结束自动进入冷却，技能按钮由 `getSkillBtnText` 自动显示「冷却N大回合」。

**注册同步：** `cards.js`（CARD_TEMPLATES/desc/skill/skillTargetType）、`skill-config.js`（SKILL_DEFS.roseOath + preCheck 防重复施放）、`skill-effects.js`（applyEffect 新 case `roseOath`）、`battle-engine.js`（受击 -1 / 攻击 +1 / `roseOathHeal` / applyBaseAttackDamage +1）、`battle-shield.js`（替伤路径 -1）、`game-flow-turn.js`（持续回合递减，10 小回合）、`game-flow-place.js`（`roseOathTurns` 初始化）、`game-state.js`（CARD_LAST_CHANGED v11.41 + 镜像字段）、`ai-eval.js`（AI 估值 +12）；不入预选卡组（与近期新卡一致，全卡池/自定义卡组可用）。

**伤害结算路径优化（不改逻辑）：** ①`applyDamageWithSource` 中来源单位原先按同一 id 查两次（傲慢者受击侧一次、装备/增伤段一次），合并为一次 `sourceRec` 查询、按存活派生 `sourceUnit`（含「source 无 id 时取 source.life」「查不到为 undefined」两条边界，语义等价）；②`absorbUnitShield` 外来护盾总量只遍历一次来源表，`shieldValue` 改为 `自带 + max(0, 总量-已吸收)`，与 `recalcShieldValue` 数值完全一致。

**验证：** 30 个 JS `node --check` 全通过；VM 载入真实 `battle-engine.js` + `battle-shield.js`（DOM/状态打桩）实跑 23 项全 PASS——无盟誓受3伤→-3 / 盟誓→-2 / 盟誓+2盾受2伤→扣1盾且不掉血 / 真伤无视减伤与护盾 / 法伤同样-1 / 蔷薇物伤2→实伤3 / 无盟誓→2 / 攻击本体 1+1=2 与无盟誓=1 / 回血 4→5、满血不溢出、禁疗不回血、无盟誓不回血 / 多来源外来护盾（外来优先、自带未动、shieldValue 重算、自带破碎标记、最终归零）。

**🏹 攻击本体射程改为逐行递进——射程4 可站己方城下、射程5 可站己方城池——色欲者伤害改为3，攻击范围1（v11.40）：**

**问题：** `canAttackBase` 用的是「射程分档」而非真实距离：射程 1-2 → 只能敌方城下；射程 3-4 → 最远中线（row 2）；射程 ≥5 → 最远己方城下（row 3）。因此射程 4 的单位站在**己方城下**（蓝 row3 / 红 row1）点击敌方城池被判「当前位置无法攻击敌方基地」，射程 5 站在**己方城池**（蓝 row4 / 红 row0）同样被拒。

**修复（`battle-engine.js` `canAttackBase`）：** 改为逐行递进——射程 1-2 保持原设计（只能站敌方城下）；射程 ≥3 起每 +1 射程多覆盖一行：蓝方 `targetRow = Math.min(4, range - 1)`、红方 `targetRow = Math.max(0, 5 - range)`，可站行区间仍是「敌方城下 ↔ targetRow」（不越过敌方城池行）。射程取值统一 `Number()` 归一后再校验 `Number.isFinite(range) && range >= 1`——**因为剑客的射程是「击杀后 +1」无限成长的正整数**（base 2，无上限），且 `card_config.json` / 管理面板可能把 range 存成字符串，必须避免 `"99"-1`、`undefined`、NaN 之类的比较误放行。

**影响面：** 射程 1-3 的可站行与阻挡规则完全不变（远程仅城池行敌方守军阻挡、近战同列任意单位阻挡）；射程 4 站己方城下、射程 ≥5 站己方城池；**剑客**（初始 2，每击杀 +1）成长后：range 3 → 中线、range 4 → 己方城下、range ≥5 → 己方城池；公主 range 99 走无限射程特判、天秤座走动态射程，二者不经过该分档逻辑。

**验证：** 抽取 `canAttackBase` 跑完整矩阵——**射程 2~40 两侧逐项比对全部符合期望**（蓝方 2→[1]、3→[1,2]、4→[1,2,3]、≥5→[1,2,3,4]；红方对称 2→[3]、3→[2,3]、4→[1,2,3]、≥5→[0,1,2,3]），并验证单调性（射程↑ 可达行不减）；极大值 99/1000 与字符串 `"4"`/`"99"` 结果一致；异常值 0 / -1 / undefined / null / NaN / `"4px"` 一律 `false`；不可站敌方城池行（蓝 row0、红 row4 恒 false）；城池行有敌方守军仍拦截、同列中间友方不拦截、近战同列任意单位阻挡；天秤座动态射程 3 → row2 可攻、row3 不可；30 个 JS `node --check` 全通过；`?v=` 30/30 同步 11.40。

**🏹 射手座攻击城池不累计连射蓄势修复（v11.39）：**

**问题：** 「连射蓄势」的累加只写在 `performAttack`（攻击单位）尾部，`attackBase`（攻击城池）整条路径没有累加——攻击城池既不加 `sagittariusBonus`、也不置 `sagittariusAttackedLastTurn`，与卡面「每攻击1次，本回合攻击次数累计加成+1」及该处注释「攻击本体/攻击成功均计」不符。表现：射手座只用城池输出时，下回合攻击次数恒为 1 次，蓄势形同虚设。

**修复：** `battle-engine.js` 抽出公共函数 `applySagittariusCharge(attacker)`（每攻击 1 次 +1、上限 3、置 `sagittariusAttackedLastTurn`、写战斗日志），`performAttack` 原内联块改为调用它；`attackBase` 在伤害结算之后、扣减 `attacksLeftThisTurn` 之前调用——两条路径行为一致，且不改变「下回合生效」的既有节奏（`startTurn` 统一重置段未动）。

**同步：** `cards.js` 射手座 desc 补「（攻击城池同样计入）」；`CARD_LAST_CHANGED` 射手座 v11.11→v11.39（图鉴「🕐 最新」排前列）；`卡登记表` 版本列同步；`play/index.html` 30 处 `?v=` 11.38→11.39。

**验证：** 30 个 JS `node --check` 全部通过；抽取修复后的 `applySagittariusCharge` 实跑回合序列——T1 攻击城池 1 次 → T2 2 次 → T2 打 2 次 → T3 4 次 → 继续攻击封顶 4 次；连续两回合不攻击则回到 1 次（中断清零）；非射手座单位不被写入任何射手座字段；日志文案正常；`?v=` 30/30 已同步 11.39。

**🔧 .Attention 文档一致性维护（纯文档，无游戏代码改动；版本号仍为 ?v=11.38）：**

**改动：** ①`AI_HANDOVER` 第二节目录树按实际布局重写（隐藏目录 `.Attention/` 10 个文件 · `.server/` 3 个 · 根级 `config.php`/`config_whitelist.php` · `play/js` 30 个文件逐个列出并标注功能），新增文件数核对行（play/js 30 · css 1 · play HTML 1 · api 20 · .Attention 10 · .server 3 · 工程 68 个 / 约 1.85 MB）；加载顺序块 17→30（与 `play/index.html` 逐项一致）；第一节代码行数 19,440/3,330/230 → 20,471/3,631/241；第三节「各文件核心函数索引」16→30 行（v11.27 拆分后的函数归属修正 + 合并重复的 equipment.js 行 + i18n 英文表残留描述清理）；②`README` 补漏：check.ps1 说明 17→30 个 JS、标题 `Attention/`→`.Attention/`（v11.28 文档补漏时遗漏）；③《技术白皮书》接口清单 `api_*.php`→`api/` 目录 20 个接口（去 `api_` 前缀、补全 captcha/get_card_config/admin_*/dev_*/user_* 行）、管理员访问控制段更新为 `config_whitelist.php` 双通道（IP 白名单 **或** 24h 管理员会话）、当前版本号 ?v=11.28→11.38、域名状态更新为已备案 `darkagesaga.com`；④§17-14 版本控制条目改为「当前不使用 Git」，并移除 `.Attention/.gitignore`（工程内本无 `.git` 仓库）。

**验证：** 文档计数与磁盘逐项相等（play/js 30=30 · api 20=20 · .Attention 10=10 · .server 3=3 · 工程 68=68）；第三节表 30 行、无重复、与磁盘文件一一对应；加载顺序块与 `play/index.html` 完全一致；`check.ps1` 等价检查（node --check）全量 30 文件通过；本次无游戏代码改动，故 `?v=` 未递增。

**🎭 色欲者·谄媚改为「任何方式都伤不到邪吻友方」（v11.38）：**

**需求：** 被谄媚的敌方**无法通过任何方式**对带邪吻标记的友方造成任何伤害（原描述仅「不能攻击」，实现更窄）。

**问题（原实现的漏洞）：** 谄媚只在两处生效——`performAttack` 开头的普攻拦截 + `ui.js` 不高亮可攻击目标。被谄媚的敌方仍能通过**技能伤害/AOE（旋斧人/剑客/火神/水瓶座）/巫师转嫁/涅墨西斯狙击/装备特效（星痕·凝血·妖刀·雷刃）/机制伤害（龙焰/地雷/天罚/白羊踩踏/机车党碰撞/滑步）/秒杀（骑士秒杀·斩月斩杀·猎人亡语）**打到带邪吻的友方；守卫替伤还会把伤害转移到带邪吻的守卫身上。

**修复：** 新增统一判定 `isFlatteredEnemy(unit)` / `isKissMarkedUnit(unit)` / **`isFlatterBlocked(源, 目标)`**（battle-engine.js），并接到所有路径：

①**伤害咽喉（核心）** `applyDamageWithSource` 入口拦截——在任何副作用之前 return：普攻/技能/AOE/装备特效/机制伤害全覆盖；命中类副作用（追刃记录/凝血禁疗/护盾与蓄势护盾消耗/巨蟹座记忆/雷刃计数/血舞防御弹窗）**一律不发生**（真正「造成不了任何伤害」）。
②**秒杀/斩杀**：技能效果 `kill`、`knightKill`（骑士秒杀）、斩月 `zhanYue` 斩杀、猎人亡语 `hunterExecute`（候选直接排除）全部拦截。
③**替伤/替死**：守卫/盾兵替伤者带邪吻 → 取消本次替伤，伤害落回原目标（带邪吻的替伤者零伤害）；替罪羊带邪吻 → 本次不替死。
④**选择层**：`getSkillTargetableUnits` 目标过滤 + 声明式单选/多选点击校验（被谄媚者不能把带邪吻友方选为目标，附明确 toast）；普攻仍在 `performAttack` 提前拦截（不消耗攻击次数）；UI 状态图标说明同步；AI `aiSelectAttackTarget` 剔除带邪吻候选，避免空耗行动。
⑤**文案**：cards.js 色欲者卡面 desc、skill-config.js 谄媚 desc 与注释、game-state.js `flatter` 字段注释同步为新规则。

**边界（不变）：** 无来源 id 的伤害（蝎毒 `id: null`）无法归属不受此限；绝对免疫目标不可被谄媚；普通（未被谄媚）敌方打带邪吻友方一切照旧；替伤者未带邪吻时守卫替伤行为不变。

**验证：** check.ps1 全量 30 文件 `node --check` 通过；**VM 实测（加载真实 game 代码跑伤害管线）9 例全 PASS**——①无谄媚正常扣血 ②被谄媚+普攻=零伤害 ③被谄媚+技能伤害（临时源 id=施法者）=零伤害 ④被谄媚+机制真伤（地雷/龙焰式源）=零伤害 ⑤被谄媚打非邪吻目标正常 ⑥未谄媚打邪吻目标正常 ⑦无 id 来源按无法归属处理 ⑧替伤者带邪吻→不替伤（士兵掉血、守卫零伤害）⑨替伤者未带邪吻→正常替伤（旧行为未回归）；统一判定抽取实跑 8 组用例全 PASS。

**登记：** 游戏机制说明.md 色欲者条目重写（v11.38 修订）；CARD_LAST_CHANGED 色欲者 v11.24→**v11.38**（图鉴🕐排前列）；卡登记表同步；`play/index.html` 30 处 `?v=` 11.37→**11.38**。

**🥁 鼓手鼓舞对齐卡牌描述：物伤/法伤均生效（v11.37）：**

**问题：** 鼓手卡面 desc 写「本回合使周围八格内最多3个友方伤害+1（**物伤/法伤均生效**）」，技能 desc 与实现却更窄——15 处伤害结算点硬编码 `canApplyBonus(x, 'physical')`，**只有物伤单位吃得到鼓舞**，法伤单位（剑客/旋斧人/水瓶座/火神/双剑/号角兵等）点选后被鼓舞但完全不结算，描述与代码不符。

**修复：**
①`battle-engine.js` 新增统一判定 **`canApplyTempAttackBonus(unit)`** = `canApplyBonus(unit, unit.dmgType === "⚔️" ? 'physical' : 'magic')`——按单位**自身**伤害类型取加成通道，不再写死物伤。既有边界保持不变：`dmgValue === 0` 不吃加成、公主不受物伤加成（公主为 ⚔️）、真伤🔪不属于 ⚔️/🔮 仍不加。
②替换全部 **15 处** tempAttackBonus 判定：battle-engine（镜中人 / 掠影 / 银运 / 骑士 / 双刀·三刀 / 旋斧人 / 火神强化AOE / 水瓶座横扫 / 剑客AOE / 巫师转嫁 / 普攻主路径 / applyBaseAttackDamage 攻击本体）、skill-charge（大力士攻击 / 突刺）、game-flow-turn（双剑横扫延迟AOE）；顺带清掉普攻主路径注释里重复粘贴的 addLog 残句。
③`game-flow-turn.js` `canSideDamageBase`（僵局/死亡回合判定「该方是否还能对本体造成伤害」）临时加成条件由「仅 ⚔️」放宽为「**⚔️ 或 🔮**」——修复前带鼓舞的法伤单位会被误判为无法造成伤害。
④文案同步：`skill-config.js` 技能 desc → 「周围八格内最多3个友方伤害+1（物伤/法伤均生效，无数量限制）」；`cards.js` 机制注释 → 「增益/伤害+1（物伤/法伤均生效）」；`ui-panels.js` 复盘点评「提升物攻属性」→「提升物伤/法伤」（该文案是 v4.9「鼓手仅物攻」时期改的，前提已不成立）。

**文档/版本登记：** `游戏机制说明.md` 新增「九、鼓手鼓舞（伤害加成类增益）」权威条目；CARD_LAST_CHANGED 鼓手 v5.6→**v11.37**（图鉴🕐最新排前列）；卡登记表鼓手行版本同步；`play/index.html` 30 处 `?v=` 11.35→**11.37**（v11.36 那次漏改的 index.html `?v=` 一并补齐）。

**验证：** battle-engine / skill-charge / game-flow-turn / skill-config / cards / game-state / ui-panels `node --check` 通过；从改动后的 battle-engine.js 抽取 `canApplyTempAttackBonus` 实跑 10 组用例全 PASS（士兵/法师/剑客/火神/戟兵 → true，公主·物伤 / 鼓手·0攻 / 中医·0攻 / 真伤🔪 → false）；全库复扫无 `tempAttackBonus > 0 && canApplyBonus(…, 'physical')` 残留；卡牌 111 / 装备 14 / 技能 60 计数不变。

**🔧 Master AI 两个 ReferenceError 修复 + 僵局/超时判定优化（v11.36）：**

**Bug 修复：**
①ai-eval.js `aiMasterScoreMove` 函数中 `if (aiIsMaster())` 块的闭合括号 `}` 位置在第 1748 行——在「守卫/盾兵/显眼包/旗手」保护逻辑之后就闭合了，导致后面「法师/巫师贴脸」「影舞姬旋风踢位」「护援兵前支援」三段代码在块外引用 `role` 变量（ReferenceError: role is not defined）。修复：将闭合括号移至所有 `role` 引用之后（第 1768 行）。

②ai-eval.js `aiMasterScoreSkill` 函数中 `virgoBless` 分支（第 1634 行）引用 `friendAlive` 但该分支内未声明——其他分支（bartenderBuff/witchBuff/cupidBuff 等）各自有 `const friendAlive = ...`，唯独 virgoBless 遗漏。修复：补 `const friendAlive = gameState.units.filter(u => u.side === side && u.life > 0 && u.id !== unit.id)`。

**僵局判定优化：**
③`checkStalemate()` 新增无进展检测——追踪连续大回合双方本体 HP 无变化次数（`gameState.bigRoundsSinceBaseDamage`），连续 **10 大回合**（20 小回合）无本体伤害即按血量结算。原有逻辑（双方均无法对城池造成伤害）保留。修复前：只要有任何一方 `canSideDamageBase` 返回 true（场上有攻击力单位），即使双方互相控制打不进去也不判僵局，导致无限拖延。

④`startTurn()` 新增**硬性回合上限**——50 大回合（100 小回合）强制按血量结算作为终极兜底，防止任何遗漏的僵局场景。每个大回合开始时记录双方 HP 并检测是否有变化。

**模拟脚本修复：**
⑤`simulate.js` 胜负判定——移除 `gameEndFinalized → 直接判平局` 的错误逻辑，改为无论游戏如何结束（正常/僵局/硬上限），统一按 HP 比较判定胜负（不再产生 timeout=-2 标记）。

**验证：** VM 20 场 Master AI 对局 PASS（0 超时 / 0 错误 / 0 平局），修复前同一配置 50 场有大量超时和 ReferenceError；?v=11.36。

**🔧 镜中人新增自由移动被动（v11.35）：** 镜中人现在**可自由前后左右移动**（每步1格，与双鱼座/凤凰座/飞马座同级豁免）——game-flow tryMoveUnit 豁免名单加镜中人；镜像跟随逻辑（row=4-本体row）本就支持任意方向，自由移动不破坏中线对称；AI 自由方向探索加入镜中人；cards.js 卡面 desc 补充「可自由前后左右移动」；CARD_LAST_CHANGED 镜中人 v5.6→v11.35（图鉴🕐排前列）；卡登记表同步；?v=11.35。

**🔧 图鉴详情文字错放修复（v11.34）：** 图鉴被动/主动拆分旧逻辑只认「。主动·/。主动：/。技能N」分隔——天鹅座/色欲者用「主动技能N」、魔矢人/炽炎射手用「。主动：」（无被动前缀分支只认技能N）、风女用「。主动技能」、琴魔 desc 以「主动：」开头（旧正则要求后跟（(:：）——导致这些卡的整段主动技能文字错放进「被动技能」栏。重写 zh 拆分：识别「主动技能N（…）：/主动技能/主动·/主动：/技能N（：」全部变体，在首个「。主动/。技能N」处拆分（支持被动·/被动：前缀剥离与（…）限定剥离），兼容涅墨西斯 v11.28 格式；全 111 卡验证 0 错放、括号配对。

**🔧 二级浮层滚动隔离（v11.33）：** 浮层内滚动（图鉴/卡池/教程/测试/装备商店/排行榜等）不再传导到主界面——所有全屏浮层加 `overflow:hidden + overscroll-behavior:contain`（浮层自身成为滚动终点），浮层内滚动容器（pokedex-scroll/tutorial-content/test-panel-body/pokedex-detail-scroll 等）加 `overscroll-behavior:contain`，滚到内容区顶/底或在浮层背景上滚动都不会带动主页面。

**🔧 修复图鉴/卡池卡片重叠（v11.32）：** 上一版把 `flex:1 + overflow-y:auto` 直接加在 `display:grid` 的 `.pokedex-grid` 上，grid 自身作为滚动容器在限高下布局异常导致卡片叠在一起——改为在网格外包一层普通块级滚动容器 `.pokedex-scroll`（与教程 `tutorial-content`/测试 `test-panel-body` 已验证模式一致），grid 恢复自然高度；标题固定与 ✕ 不随滚动消失的行为不变。

**🔧 装备商店取消改 ✕ + 浮层标题固定（v11.31）：** 装备商店「取消 (ESC)」改为右上角 ✕（rank-close-btn，ESC 仍可关闭）；图鉴/卡池/教程/测试模式/图鉴详情/装备商店面板改为「标题固定 + 内容区滚动」（flex 纵向布局，overflow 下移内容区），保证 ✕ 不随内容往下翻动而消失。

**🔧 主界面浮层关闭按钮统一为右上角 ✕（v11.30）：** 图鉴/卡池/教程/测试模式四个面板删除底部「关闭」按钮，改为右上角 ✕（复用 `.rank-close-btn`，与排行榜/管理面板一致；面板加 `position: relative` 定位基准；ESC 关闭快捷键不变）。

**🔧 雷兵调整（v11.29）：** 雷兵生命 5→4；埋雷技能仅限 3→2 次（skill-config useCountMax/desc/preCheck、ai-eval 可用性判断、cards desc 同步）；CARD_LAST_CHANGED 雷兵 v9.6→v11.29（图鉴🕐时间排序排前列）；卡登记表同步；版本号 ?v=11.29。

## 2026 年 8 月 · 新卡天龙座/天鹅座（v11.26）

**🃏 天龙座（1级·3费·4血·0物伤）**：被动·龙焰——放置只能放在己方城池行或城下行；不能自主移动（可被位移）；天龙座自己方回合开始时对所在格及周围八格内所有敌方造成1真伤并标记龙焰（永久），下一回合起对周围八格内带龙焰的敌方造成2真伤。

**🃏 天鹅座（1级·2费·4血·1法伤）**：被动·形态——白天鹅/黑天鹅双形态（初始白天鹅）；技能1切换形态（每回合1次）；技能2按形态（每回合1次，可同回合用1+2）：白天鹅·雅歌（本竖列友方回1血）/黑天鹅·哀歌（所在格及正前方2格内敌人受1法伤）。

**验证：** cards/game-flow/skill-config/game-state/ui/i18n node --check 通过 + 龙焰结算/哀歌方向/雅歌治疗模拟 PASS；卡牌规模 108→110、技能 57→59；版本号升至 ?v=11.26；CARD_LAST_CHANGED 登记两卡 v11.26。

**🔧 修复（并入 v11.26）：** ①天龙座可在我方城下放置——玩家放置校验（placeUnit）原本已允许城池行/城下行；AI 放置（aiFindBestPlacement）未适配天龙座导致 AI 无法放置（按通用格选会被拦截）——ai.js 将天龙座加入军营分支（可选城池+城下共6格）。②天鹅座技能改为每回合限用——原 `swanSwitchUsedThisTurn`/`swanFormSkillUsedThisTurn` 未在回合开始重置导致全局只能各用一次；game-flow 回合开始循环加天鹅座标记重置（与色欲者一致）。③龙焰伤害去重——原已带龙焰的敌方每回合受 2+1=3 真伤（2真伤+再次1真伤标记）；改为带龙焰的只受 2 真伤一次（loop2 跳过 `dragonFlame` 单位），未标记的才受 1 真伤+标记。④天龙座城下放置修复（关键）：玩家放置走 targeting.js 前置校验（cellClick），此处只特判军营/稻草人、未加天龙座——玩家点城下被通用校验拦截、永远到不了 placeUnit；已把天龙座加入 targeting.js 前置校验（与军营同规则：己方城池/城下），玩家现可正常在我方城下放置。⑤放置 vs 可重合单位：目标格里的敌方单位若「可与己方重合」（飞马座/被驮友方/掠影等）不构成占格冲突——敌方可将单位放置进该格（`placeUnit` 的 `hasEnemy` 排除可重合单位，与移动重合规则一致）；目标格有普通敌方单位仍拦截（可重合卡如掠影除外）。⑥连杀悬赏修复（系统性）：`resolveKillRewards` 连杀判定原要求 `source.life > 0`，但技能/机制伤害（天龙座龙焰/金牛座天罚/琴女蓄力/天鹅座哀歌/雷兵地雷）的 source 只带 `id` 缺 `life`，导致击杀不记连杀悬赏——改为从 `gameState` 反查击杀者是否存活（`units.some(u=>u.id===source.id && u.life>0)`），所有带 id 的机制击杀自动计入连杀；蝎毒（id:null）仍不计（保留设计）。⑦被驮友方免疫范围修正：原在 `isControlImmune` 给被驮友方免疫全部控制（过度）——改为**只免疫定身**（setShaLinBind 施加处跳过 `carriedBy != null`），眩晕（催眠师等）/弱化/致盲仍可对被驮友方施加；飞马座本身驮起中霸体（免疫控制+位移）不变。⑧悬赏显示修复（写回真实单位）：`resolveKillRewards` 原 `source.bountyLevel = X` 只改临时 source（天龙座龙焰/金牛座天罚/琴女/天鹅座哀歌/雷兵地雷的 src 是临时对象），**没写回 gameState.units 里的击杀者本体** → UI 不显示悬赏标记；改为通过 `source.id` 反查真实单位写回 `bountyLevel`（连杀横幅/悬赏标记/悬赏兑现全链路生效）。⑨**真伤显示统一用 🔪**（区别于物伤⚔️/法伤🔮，与图鉴一致）：伤害浮字（applyDamageWithSource 内 `isUnblockable` → `🔪-N`）、伤害日志（🔪 前缀）、攻击 toast（戟兵/猫真伤普攻 🔪）、鼠疫（🔪-1 浮字+日志）、天龙座龙焰/天蝎座蝎毒日志；所有 isUnblockable=true 的真伤来源统一走 applyDamageWithSource 自动显示 🔪。⑨b**图鉴/卡面普攻属性显示真伤🔪**：原多处硬编码 `⚔️${card.dmgType}${card.dmgValue}`（前缀⚔️+dmgType⚔️=「两把双剑」）——ui-overlay 图鉴卡片 stats/图鉴详情、ui.js 场上单位、decks.js 卡池卡片，统一改为真伤单位（戟兵/猫）显示 `🔪${dmgValue}`，其他按 dmgType。

**🔧 新角色审查修复（3 子代理并行+自查，并入 v11.26）：** ①performAttack 开头加**眩晕守卫**（覆盖通用回退路径——被晕的懒惰者/愤怒者/猫不再能攻击，原仅特殊单位分支有检查）。②傲慢者减伤**反查攻击者生命**（技能伤害 source 缺 life 原被跳过，现从 gameState 反查，与「对任何来源生效」描述一致）。③懒惰者**豁免同格优先**（全场攻击不被同格敌方卡住——ui 高亮+点击拦截加 cardName!=='懒惰者'）。④飞马座 carry 同步补遗漏位移路径：掠影攻击位移/影舞姬滑步/赫尔墨斯换位/绫罗回绫罗（moveCarrierWithDisplaced+syncCarriedToPegasus）。⑤kissMarks **悬空标记清理**（长期保留但清除指向死单位的标记，防谄媚空耗）。⑥AI：天龙座列入不可移动名单、pegasusCarry 加入 skipSkills、天鹅座技能 preCheck 排除镜像。⑦龙焰**跳过绝对免疫/无敌**单位烙标记。⑧凤凰座涅槃复活**传播测试标记**（phoenixPending 记录 fromTestPanel）。⑨飞马座卡面 desc 修正「被驮友方不占位」与机制一致。

**🔧 .Attention 文档补漏（v11.28）：** ①check.ps1 改为**自动扫描 play/js/ 全部 30 个 JS**（原固定清单仅 17 个）；②README 版本历史补 v11.27（英文移除/代码拆分）；③AI_HANDOVER 顶部变更历史补 v11.27/v11.28；④AI_HANDOVER 入口/check.ps1 描述 17→30、机车党射程 1→0（实际 range0）；⑤RELEASE_CHECKLIST 17→30。

**🔧 .Attention 文档错误全面修正（v11.28，子代理核对）：** ①更新日志：天鹅座 3血→4血、涅墨西斯 4费→3费；②README：技能定义 69→**60**（实际 SKILL_DEFS=60）、强欲者骤停→反噬；③AI_HANDOVER：天鹅座 3血→4血、懒惰者 2血→1血、技能数 69/54→60、卡数 110→111、语言描述改仅简体中文；④技术白皮书：版本号 ?v=2.9→**11.28**、模块数 18→**30**、加载顺序清单更新、ui-overlay 职责更新、DEV_MASTER_HASH/密码标注已移除（v11.20 改后端会话）。

**🔧 .Attention 文档幻觉内容修正（v11.28）：** ①README.md：卡数 110→**111**、技能定义 59→**69**、英语支持标注已移除、补版本 28 条目；②AI_HANDOVER.md：卡数 110→111（3 处）、技能 59→69；③游戏机制说明.md 数值经代码验证正确（懒惰者life1/凤凰座3血/天龙座天鹅座4血/反噬7回合/猫复活8次/涅墨西斯3血2法伤）。

**🔧 卡登记表重建（v11.28）：** 原卡登记表卡清单为**误编造的推断内容**（含大量不存在的卡，如般若/吕布/赵云等）——已用脚本从 cards.js 实际提取**真实 111 张卡**（真实 grade/cost/life/dmgValue/dmgType/range/speed/passive/skill）+ CARD_LAST_CHANGED 真实版本号重建，按拼音排序。编造卡已全部清除。

**🔧 图鉴拆分兼容「被动·/主动·」格式（v11.28）：** 图鉴被动/主动拆分原只认「技能N：」——涅墨西斯 desc 用「被动·宿命反噬：…；主动·因果狙击：…」被整段归入被动（主动只剩技能名）。修复：识别「被动·/主动·」格式（被动+主动按；主动·拆分、纯主动·整段为主动），去掉「主动·」前缀。

**🔧 涅墨西斯目标消失全路径触发（v11.28）：** 锁定目标**从棋盘消失即触发狙击**——修复爆牌（popUnit 不走 removeUnit）不触发的 bug；补全所有移除路径：①popUnit 主 splice + 镜像/幻影 splice；②removeUnit 镜像/幻影 splice；③色欲者转化/反噬下场/双鱼座下场（走 removeUnit 已覆盖）。

**🔧 涅墨西斯锁定中禁用（v11.28）：** 因果狙击**锁定确认后、等待触发期间禁用**（preCheck 检查 nemesisSnipes 未结算锁定 → 拒绝使用）；触发后进入冷却 7 回合（冷却期间也禁用）；触发/全部目标死亡/涅墨西斯死亡后解除锁定中禁用（`_nemesisLocked` 清）。

**🔧 涅墨西斯触发时机修正（v11.28）：** 因果狙击触发时机修正为**「下个/下下个/下下下个我方回合开始」**（非全局回合）——新增 `sideTurnCount`（每方回合计数，startTurn 递增），锁定记录 `lockTurn + delay`，仅在**涅墨西斯方回合开始**时检查触发（sideTurnCount >= lockTurn + delay）。

**🔧 新卡·涅墨西斯（1级3费3血2法伤）（v11.28）：** 被动「宿命反噬」——首次受到伤害（伤害结算后触发，被打死也触发；复活/离场重置）对造成伤害者所在格所有敌方（含其自己）造成2法伤。主动「因果狙击」——锁定1~3个敌人（确认后不能切换追加），锁1→下回合、锁2→下下回合、锁3→下下下回合（我方回合开始）对被锁定敌人当前所在格内所有敌人造成3真伤；目标死亡/移除→立即对其消失时所在格结算；全部目标死亡→技能不冷却；部分死亡→已死立即结算、剩余正常触发、技能仍冷却；涅墨西斯死亡→锁定作废；触发后冷却7小回合。锁定显示🔗。

**🔧 后端验证/管理员/开发者/测试模式按类拆分（v11.27）：** ①**backend-auth.js**（新）：adminApiFetch + 玩家认证（token/登录/注册/ensurePlayerAuth）；②**admin-panel.js**（新）：管理员面板（概览/玩家/排行榜/开发者/卡牌数据）；③**rank-score.js**（新）：排行榜/成绩提交；④**test-panel.js**（新）：测试模式（openTestPanel/renderCardGrid）；⑤ui-panels.js 保留玩家设置+复盘注释；⑥核心调用加 typeof 守卫（openTestPanel/复盘等），**正式版可移除 5 个文件**（dev-auth/backend-auth/admin-panel/rank-score/test-panel）——25 文件核心版编译验证通过。

**🔧 英文代码全面清理 + bug 确认（v11.27）：** ①translateText 精简为直接返回中文（删除英文翻译死代码）；②equipDescDisplay/equipShortDisplay/cardNameDisplay/cardDetailEN/cardDescDisplay/cardPassiveText/cardSkillDescDisplay/tutorialStepDisplay 全部精简为中文路径（移除英文表引用）；③删除剩余英文数据 CARD_SKILL2_EN/ZH_EN_PHRASES（大数组）；④i18n.js 从 1334 → **376 行**；⑤验证：i18n 英文残留 0、关键函数 15 个齐全、26 文件编译通过。

**🔧 模式选择面板修复（v11.27）：** 移除语言面板时误删了 `wrap` 容器创建（decks.js），导致 `wrap.appendChild(modeCol)` 引用未定义变量 → 模式选择面板不跳出——**恢复 wrap 创建**（mode-select-wrap）。26 文件编译通过。

**🔧 移除英文 UI（仅简体中文）（v11.27）：** ①`currentLang` 恒为 'zh'（i18n.js）——所有英文翻译自动失效（translateText/trText/cardDetailEN 检查 currentLang==='en' 恒 false → 返回中文）；②**删除语言切换面板**（decks.js 左列语言选择 UI + 挂载）；③**删除英文翻译数据表**（i18n.js 的 CARD_NAMES_EN/CARD_DETAILS_EN/EQUIP_DESCS_EN/EQUIP_SHORT_EN/TUTORIAL_STEPS_EN/ZH_EN_RULES，约 190 行）；④删除 I18N_DICT 的 en 块；⑤保留函数签名（t/trText/translateText/applyI18n/setLanguage/cardDetailEN/SKILL_LABELS_EN）避免其他文件报错（setLanguage 固定中文）。26 文件编译通过。

**🔧 日志框最终方案（v11.27）：** right-panel 固定高度 **1092px（与棋盘等高）**——日志 flex:1 在框内占满剩余（无下方空余）、内容多时**内部滚动**、**不撑长容器**（面板固定高，game-container 由棋盘决定）；移动端 right-panel height:auto 不受影响。

**🔧 日志填满右下方空余修复（v11.27）：** right-panel 原固定 height calc(100vh-140px)=660px，但 game-container 高 1050px（棋盘决定）→ right-panel 下方空余 ~390px。去掉固定高度，用 **flex stretch 拉满容器高度** → 日志 flex:1 占满右面板全部剩余（无下方空白）、框固定、内部滚动。

**🔧 日志框占满右下方 + 固定大小（v11.27）：** right-panel 改**固定高度** `calc(100vh - 140px)`（桌面）——日志 flex:1 **占满右面板剩余空余**、框大小始终不变，overflow-y:auto **上下滚动查看**；去掉 40vh 上限（真正占满）；其他区域 flex:none 固定；移动端 right-panel 恢复 height:auto（日志保持 60px 固定）。

**🔧 日志恢复大框（填满右侧下方）+ 限高（v11.27）：** 恢复日志 flex:1 **填满右面板剩余空间**（利用右侧下方空余，还原扩展效果）；同时 right-panel 加 `max-height: calc(100vh - 140px)` + 日志 `max-height: 40vh` + 其他区域 flex:none——**日志框大且不无限撑长**（超限内部滚动）。

**🔧 日志固定高度滚动（v11.27）：** 桌面 .log 原含 `flex:1`——right-panel 无容器高度约束时日志随内容无限撑长页面。去掉 flex:1，固定 height 200px + overflow-y:auto（内容多时内部滚动）；移动端已固定（60/50/36px + flex:none）。

**🔧 移动端棋盘拉伸（v11.27）：** 移动端棋盘列原 `minmax(86/68px, 28/26vw)`——3列最多 84/78vw，棋盘容器 100% 宽 → **右侧空余**。改 `repeat(3, 1fr)` 均分占满（消除空余）；单位 max-width 100→120px 随格子放大。

**🔧 移动端 UI 重做适配（v11.27）：** 系统性重做移动端布局：①手牌卡 **顶部 padding 16/14px 给费用角标让位**（角标不再遮卡名，间距舒适）；②卡尺寸统一（768px 78×64、480px 66×56）；③敌方手牌/预牌堆卡名统一 11px、3列铺满；④弃/用按钮圆形 14/12px；⑤手牌区限高 150px 配合 2 排；⑥清理 CSS 中不规范的 `//` 注释为 `/* */`。

**🔧 移动端费用角标与牌面分开（v11.27）：** 移动端 cost-badge（左上角绝对定位）过大压住卡名——**缩小角标**（768px 18→14px、480px 16→12px）+ **卡名加 margin-top**（10/8px 让出角标空间）——费用显示与牌面信息不再紧凑。

**🔧 移动端弃按钮圆形化（v11.27）：** 「弃/用」按钮原扁长（宽>高）——改为**圆形小按钮**（768px 14×14、480px 12×12，border-radius 50%，flex 居中），宽高相等不再扁长。

**🔧 移动端手牌卡加高（v11.27）：** 移动端手牌卡原 85×44px（上下 padding 38px 吃掉内容）呈扁长——768px 改 62px 高（padding 10/12px）、480px 改 54px 高（padding 8/10px）——内容区扩大约 6 倍，卡更方正；2 排仍容纳（128/111px < 区限高）。

**🔧 移动端弃按钮缩小（v11.27）：** 移动端手牌 2 排时「弃」按钮（原 18px min-height）遮挡牌信息——768px 缩至 font 5px/min-height 12px、480px 缩至 font 4px/min-height 10px（「用」按钮同步），按钮占比从 41% 降至 27%，位于卡底部 padding 区不遮 card-stats。

**🔧 图鉴 ESC 关闭后主界面点击失灵修复（v11.27）：** 预牌界面 → 右键看图鉴 → ESC 时 addEscClose 监听先触发（关预牌、isModalOpen=false），detailEsc 后触发 closeDetail 用 prevModalOpen(true) 覆盖 → **isModalOpen 残留 true → 主界面点击被弹窗守卫拦截失灵**。修复：closeDetail 改为检查父弹窗是否存在（querySelector overlay），存在→true、不存在（含被 ESC 一并关闭）→**false**。

**🔧 隐藏滚动条（v11.27）：** 全局隐藏滚动条（`scrollbar-width: none` + `::-webkit-scrollbar display:none`），保留滚动功能；移除旧的自定义滚动条样式（会覆盖隐藏）。

**🔧 移动端牌铺满（v11.27）：** 移动端敌方手牌/预牌堆牌原固定小尺寸+居中（框大牌小、两侧空）——改 **grid 3列 1fr / flex:1 均分铺满框宽**（牌变大填满，无两侧空白），卡名 9/8px 居中完整显示。

**🔧 移动端牌居中 + 卡名完整（v11.27）：** 移动端敌方手牌/预牌堆牌原靠左（justify-content flex-start）→ **居中**（enemy-hand-cards center、prepool-list flex:1+center）；卡名原 12px 在 44/52px 窄卡截断 → **缩小**（768px 9px、480px 8px），长卡名完整显示。

**🔧 移动端布局修复（v11.27）：** 移动端（768/480px）side-info-row 未覆盖导致敌方手牌+预牌堆**左右并排太窄挤爆**——改为**上下排列**（各 100% 宽）；enemy-hand-cards grid **固定列宽**（768px 3×52、480px 3×44）避免拉伸变形，max-height 调至 2 行放得下（100/88px）。

**🔧 红方/蓝方标签加大 + 同字体（v11.27）：** 预牌堆「🔵蓝方/🔴红方」标签字号 12→**14px**、font-weight **600**（与敌方手牌标题同字体样式）、去 opacity 淡化——更大更醒目，蓝红颜色保留。

**🔧 预牌堆内容垂直分布（v11.27）：** 预牌堆区改 flex column（标题在上、内容填满剩余），`.prepool-both` 加 flex:1 + justify-content:space-evenly——蓝/红两排牌在框内**垂直分散**（不再贴靠顶部、底部不留大空白）。

**🔧 预牌堆蓝红两排间距（v11.27）：** 预牌堆蓝/红两排原 gap 2px 贴太紧（牌全部挤在上面）——加大到 **12px**（side 内 label 与牌 gap 4→8px），两排分布协调、与敌方手牌 2 排对称。

**🔧 预牌堆卡居中 + 红蓝方标签加大（v11.27）：** 预牌堆卡名**垂直水平居中**（flex center + height 42px 同敌方 + padding 4px，去掉原顶部 20px 白边导致的不居中）；「🔵蓝方/🔴红方」标签字号 9px→**12px**（显示更大更清晰）。

**🔧 预牌堆卡与敌方手牌完全一致（v11.27）：** 预牌堆卡 className 加 enemy-card 类（复用全部尺寸/字号/交互样式），.prepool-card 仅覆盖配色；删除截断（nowrap/ellipsis）、重复字号、移动端单独 font-size 覆盖——卡名/卡身字号、尺寸、hover 与敌方手牌**完全一致**（仅配色区分绿/红）。

**🔧 两框等高 + 预牌堆压窄（v11.27）：** 恢复 side-info-row stretch（**敌方手牌高度始终与预牌堆一致**）；预牌堆**整体压窄**——每方只显示 1 排（原固定两排→单排，蓝红共 2 排与敌方手牌 2 排对称），间距/label/padding 压缩（both gap 2px、side gap 4px、label 9px、padding 8px 10px），移动端同步单排。

**🔧 敌方手牌框紧凑（v11.27）：** 敌方手牌框原被 flex stretch 拉伸到预牌堆高度（下方多出空白）——side-info-row 改 align-items:flex-start，敌方手牌框**刚好容纳 6 张牌**（标题 + 3×2 grid，不多出位置），两框顶部对齐。

**🔧 敌方手牌/预牌堆两框等大并排（v11.27）：** 两个框**一模一样大**（flex 各占一半，等高 stretch，padding 统一 10px、圆角统一 r-lg），左右分居。

**🔧 预牌堆尺寸对齐 + 固定两排（v11.27）：** 预牌堆卡改为与**敌方手牌卡完全同尺寸**（width 68px / padding 20px 2px 6px / font 8px / 卡名 12px，移动端 52/44px 同步）；预牌堆容器**固定容纳两排的高度**（height 100px，不再 max-height 滚动/等溢出再加高）；移动端同步（768px 高 88px / 480px 高 84px）。

**🔧 预牌堆卡布局修复（v11.27）：** 预牌堆卡原复用敌方手牌的 padding:20px 顶部白边（给 cost-badge 留位但预牌堆卡没有）导致**文字不居中**——改为 flex 居中（align/justify center, padding 4px）+ 固定高 44px；**字号放大** 12px→15px bold；**间距放宽**（list/both gap 10px、side gap 8px）消除拥挤；移动端同步（52×34px font12 / 44×30px font11）。

**🔧 预牌堆显示统一（v11.27）：** 预牌堆卡改为**只显示卡名**（与敌方手牌卡统一，用同 card-name 样式）；「红方/蓝方」标签移到**牌的右边**并加代表性 emoji（🔵蓝方 / 🔴红方）。

**🔧 预牌堆牌尺寸统一 + 布局微调（v11.27）：** 预牌堆牌（.prepool-card）由胶囊样式改为与**敌方手牌卡同尺寸**的小卡（68px，移动端 52/44px 同步）；预牌堆区域比敌方手牌**略宽**（flex 1.35 vs 1）；「红方/蓝方」标签与预牌堆牌**同一横排**（.prepool-side 改 row）。

**🔧 敌方手牌 + 预牌堆并排布局（v11.27）：** 新增 side-info-row 容器让敌方手牌与预牌堆**左右并排**（原上下排列）；敌方手牌改 **grid 3列×2行**（恰好显示6张）；预牌堆改为**同时显示双方**（蓝方/红方各一排，prepoolList0/1），与左侧敌方手牌对称。

**🔧 预牌信息显示调整（v11.27）：** 预牌按钮的生命显示白心❤改**红心❤️**；费用「费X」改**💰emoji+数字**；**删除被动简介小字**（pp-passive）。过程中发现并修复 showPrepickPanelLocal 超长单行被历史替换破坏（缺括号致语法错误）——重写为多行规范代码。

**🔧 预牌选择界面优化 + 手牌简介去除（v11.27）：** ①预牌选择面板（三列）缩小左右宽度（max-width 700→460px），按钮显示更多信息（多行：卡名/费用/生命/攻击/属性/射程/速度/被动简介）；新增**右键或长按(550ms)查看图鉴**（showPokedexDetail）。②手牌卡不再显示被动简介小字（如骷髅「分裂放置」）——移除 passiveName 渲染与计算。

**🔧 手牌「用/弃」按钮分开（v11.27）：** 直接使用的手牌（无中生有/鼠疫）卡面上「用」按钮改用独立类 .use-btn（原与「弃」共用 .discard-btn 导致重叠/贴太近）——弃在 right:3px、用在 right:34px，间距 5px 不重叠；颜色保持（无中生有青绿/鼠疫深绿）。

**🔧 代码整理分类（v11.27）：** ①**常量文件 game-constants.js**：集中卡名/技能名/关键数值（CARD/SKILL_KEY/DMG/MECH），skill-effects 的 STALL_DURATION_TURNS 改为引用 MECH。②**battle-engine.js 拆分**：→ battle-bounty.js（悬赏/连杀）+ battle-death.js（死亡/移除/亡语）+ battle-shield.js（护盾/减伤）+ battle-engine.js（伤害/攻击）。③**game-flow.js 拆分**：→ game-flow-place.js（放置/复活）+ game-flow-turn.js（回合流程/选牌/对话框）+ game-flow.js（移动/核心）。④**机制文档 游戏机制说明.md**：记录关键机制权威实现（反噬/龙焰/邪吻/驮起/真伤/零攻等），改代码先改文档避免「注释与实现不符」。⑤**卡登记表.md**：新增/修改卡统一登记表（属性/版本/特殊标注 + 同步 6 处文档规范）。index.html 加载顺序同步（26 个 JS），全部 node --check + 按序拼接编译通过。

**🔧 图鉴被动/主动描述拆分修复（v11.27）：** 强欲者 desc 用「技能1（」格式，但图鉴拆分逻辑只匹配「技能：」——导致整个详细描述被错误放入「被动技能」、「主动技能」只剩「贪婪」。修复 ui-overlay 拆分逻辑兼容「技能N（/技能N：/技能：」变体；扫描 46 张含技能描述的卡，仅强欲者受影响（其余用「技能：」格式原本正常），回归验证骑士/爱神/强欲者均正确。

**🔧 英文 UI 渲染修复（v11.27）：** i18n.js 英文翻译表「凤凰座复活」后存在历史 `,,`（双逗号→数组空槽→英文模式 translateText 遍历 undefined 元素报错→主界面渲染中断）——修复为单逗号。

**🔧 强欲者「骤停」改名「反噬」+ 时长调整（v11.27）：** 骤停机制更名为反噬（技能/卡面 desc/状态图标/日志/翻译全部同步）；持续时间从「下下个我方回合结束」改为「下下下个我方回合结束」（STALL_DURATION_TURNS 5→7 小回合）；CARD_LAST_CHANGED 强欲者 v11.20→v11.27。

**🔧 管理面板新增卡牌数据修改（v11.27）：** 管理面板新增「🃏 卡牌数据」Tab——列出全部卡（CARD_LIBRARY），可编辑费用/等级/生命/普攻伤害/属性/攻击范围/移动速度；保存后立即应用本地 + 后端持久化（admin_cards.php 存 card_config.json）；游戏启动加载 get_card_config.php 使所有玩家生效；特殊牌处理：护盾/无中生有/鼠疫（手牌卡，禁改普攻/射程/速度）、嫉妒者（复制攻击，禁改普攻伤害）、0攻单位标注「零攻」。

**🔧 双鱼座放置修复（v11.27）：** 场上无其他友方（不包括其他双鱼座）时放置双鱼座，原本要到下个回合开始才被 checkPiscesLeave 移除——placeUnit 放置流程末尾新增 `checkPiscesLeave()` 调用，放置双鱼座后立即检查并当场下场。

**🔧 JS 文件拆分（v11.27）：** 按用户要求将 3 个大文件各拆为 2 个（全局作用域共享，仅调整加载顺序）：①`ui-overlay.js`(2812行)→`ui-overlay.js`(图鉴/卡池/教程/测试/快捷键/复盘) + **`ui-panels.js`**(管理面板/设置/玩家认证/排行榜/成绩/复盘注释)；②`ai.js`(2762行)→**`ai-eval.js`**(评估/威胁/放置评分/主脑分析) + `ai.js`(行动/决策)；③`skill-config.js`(2426行)→`skill-config.js`(SKILL_DEFS/前置检查/免疫/位移辅助) + **`skill-effects.js`**(applyEffect/效果链/目标处理/useSelectedUnitSkill)。index.html 加载顺序同步（skill-config→skill-effects、ui-overlay→ui-panels、ai-eval→ai），20 个 JS 全部 node --check 通过、按序拼接编译 OK、关键函数存在性验证通过。

**🔧 审查设计决策落地（并入 v11.26）：** ⑩**龙焰多龙不叠加**——只要有龙焰不管哪只龙打都是 2 真伤（flameProcessedIds 集合，同一敌方每回合只结算一次，多龙环绕不重复打）。⑪**AI 天鹅座技能2**——aiTrySkill 优先使用 skill2（雅歌/哀歌，`useSelectedUnitSkill(unit, sk)` 传技能名），skill2 已用回退切换形态。⑫**0攻单位不能攻击（统一规则）**——dmgValue<=0 的单位（军营/天龙座/调酒师/色欲者/辅助单位等）不能普攻：攻击高亮不显示目标 + 点击拦截（无攻击能力）+ performAttack 兜底（统一「范围1+0伤害」与「范围0」两种零攻单位的攻击行为）。⑬联机 id 核查：凤凰座/猫复活 id 随机化**不影响联机**（客机不运行游戏逻辑、不本地生成 id，全部单位由主机创建并经快照同步——子代理报告为误报）。⑭**零攻单位统一 range 0**（按用户要求，卡数据层彻底统一）：全部 29 个 `dmgValue: 0` 单位的 range 改为 0（含天龙座/调酒师/色欲者/嫉妒者/弱化师/中医/机车党/守卫/鼓手/催眠师/净化师/歌女/显眼包/爱妃/旗手/四眼仔等 17 个原 range 1 的；军营/护援兵/武器商/稻草人/雷兵/皇后/白羊座/金牛座等原本已是 0）——0 攻单位彻底无法普攻；特殊机制（机车党碰撞/炸弹兵/金牛座天罚/白羊座踩踏）为技能/触发伤害，不依赖普攻 range，不受影响；运行时拦截（⑫）保留为双保险。⑮**嫉妒者例外（改回正常单位）**：嫉妒者被动「复制全场最高攻击单位的攻击值作为初始法伤（上限4）」（game-flow 放置时更新 dmgValue），实际有攻击力——range 恢复为 1（可普攻），不属于零攻单位；复制到 0 攻时才被运行时拦截兜底。⑯**删除「取消选中」按钮及其 ESC 快捷键**（主界面手牌区 clearHandBtn，❌ 取消选中 ESC）：index.html 删除按钮、ui.js 删除 onclick 绑定、onGlobalKeydown 删除 ESC 取消手牌选择分支（**保留** ESC 关闭浮层/跳过滑步/取消镜中人攻击/取消装备/取消技能等其余快捷键）、i18n 删除 hud.clear 中英条目、教程文本去掉取消选中说明；多目标技能反选日志（targeting）与取消选中按钮无关，保留。⑰**点击无效区域自动取消选中**（替代被删除的取消选中按钮）：document click 监听——点击不在棋盘格/场上单位/手牌/按钮/弹窗内的区域（HUD 空白/日志区等）时，自动清空单位和手牌选中（selectedUnitId/selectedCardIdx）；棋盘格（.cell）走正常移动/攻击/放置逻辑、单位/手牌/按钮/弹窗点击不受影响。⑱**取消选中按钮残留清理**：英文教程（i18n 634）遗漏的「❌ Deselect」说明已删（中文教程 ui-overlay 344 已删）；CSS `.clear-hand-btn` 样式保留（与其他按钮共用选择器，无害）；**版本号升至 ?v=11.27**（17 处 JS ?v 同步）强制浏览器/服务器刷新缓存，清除服务器上残留的旧 hud.clear 按钮。⑲**色欲者描述修正**：「无色欲者时标记消失」改为「邪吻标记长期保留（被标记单位死亡/离场时清除该标记）」——cards.js 卡面 desc + skill-config/game-state/game-flow 注释同步；猫 desc 补充「普攻真伤 + 复活保留装备」（与实现一致）。⑳**飞马座描述修正**：「被位移，移走即脱离」→「被位移时带飞马座一起位移（始终重合）」——cards.js 卡面 desc + skill-config pegasusCarry 技能 desc 同步（与双向位置绑定机制一致）。㉑**重斧兵 desc 修正**：原「蓄力1大回合后攻击」与实现（skill-charge 超级蓄力 2 回合）不符——改为「蓄力2大回合后攻击」。（全面角色 desc 审查结果：2级/3级子代理完成，1级进行中）㉒**desc 与实际差异修复（子代理核对 110 卡）**：①风女卡面 desc 补充主动技能（风暴冲击/能量爆发）；②暴食者 desc 补充禁疗限制（禁疗时仅+1物伤不回血）；③净化师 desc 修正（实际不清除手牌禁用，改清除定身/鼠疫）；④护盾 desc 修正（本体伤害不触发护盾）；⑤鼓手 desc 修正（伤害+1 物伤/法伤均生效，非仅物理）；⑥火人 desc 修正（放置/回合开始清除控制，非免疫）。㉓**按用户要求修正 3 处实现（而非 desc）**：①**鼓手只加物伤**——tempAttackBonus 应用处统一 `canApplyBonus(attacker,'physical')`（11 处，法伤单位不再吃到鼓手加成）；②**火人恢复免疫控制**——isFireImmune 已在 isControlImmune 豁免控制（眩晕/定身/弱化/致盲），desc 恢复「本列友方免疫控制」（周期性净化保留为清除已有控制兜底）；③**无中生有保证抽 2 张**——卡组不足 2 张时从 CARD_LIBRARY 随机补充新卡（`_fromWuzhong` 标记），永不落空。修复过程中发现并修正 replace_all 误将注释写入括号内导致的语法破坏（battle-engine 1798/1928 等 5 处 if 块被吞）。

---

## 2026 年 8 月 · 新卡飞马座（自由移动/驮起/霸体）（v11.25）

**🃏 飞马座（1级·2费·4血·1物伤·speed2）**：
- 被动·飞马：每回合可移动2格且方向自由（前后左右）；自身不占用友方重合上限（unitNonOccupying 加入）、可与敌方重合（tryMoveUnit 可重叠敌方格）；
- 主动·驮起（无施放频率限制，有空位随时可驮）：选择所在格及周围八格内一个友方（不可驮镜像/飞马座自身）——被驮友方不可自主移动（tryMoveUnit 拦截）、可攻击/技能/被位移（移走即脱离 breakCarryIfDisplaced）、始终与飞马座重合（飞马座移动/被位移时同步跟随）；被驮友方正常占位；
- 驮起期间飞马座进入霸体（isControlImmune/isDisplacementImmune 免疫控制与位移）且不能主动放下；被驮友方死亡/移除后可再次驮起（removeUnit 双向绑定清理）；飞马座死亡时被驮友方留在原地；
- 敌友重合边界：飞马座可与敌方同格，但驮着「不能与敌方重合」的友方时不可进入有敌方的格；
- 实现：cards/skill-config(pegasusCarry 技能+效果)/game-flow(自由移动/被驮拦截/同步跟随/敌友边界)/battle-engine(霸体/绑定清理)/game-state(unitNonOccupying)/ui(🐴/🫳 标记)/i18n；
- 验证：7 文件 node --check 通过 + 驮起生命周期模拟（同格/跟随/位移脱离/死亡留原地）；卡牌规模 107→108；版本号升至 ?v=11.25；CARD_LAST_CHANGED 登记飞马座 v11.25。

**🔧 飞马座修正（并入 v11.25）：** ①被驮友方被位移时改为**带着飞马座一起位移**（保持重合，不脱离）——`moveCarrierWithDisplaced` 取代原 breakCarryIfDisplaced；飞马座自身被位移时被驮友方同步跟随（`syncCarriedToPegasus`，接入全部位移 case）。②**被驮友方也算不占友方重叠上限、可与敌方重合**（unitNonOccupying/canOverlapEnemy 加 `carriedBy!=null`），落在敌方/占满格子也不管。③自查修复：`popUnit`（爆牌/主动移除）补 carried 绑定清理（防被驮友方消失后飞马座仍处驮起）；霸体核对无遗漏（控制/位移免疫完整，无额外免疫伤害）；位置一致性核对（主动移动/被位移/被驮友方位移三向均同步）。④**双向位置绑定补全**：新增 `syncCarriedBindings()` 在全部技能效果链结束后统一兜底——被驮友方任何位移（含 shadowKick/guerrillaRush/换位/瞬移/拉推）后，飞马座确定性跟随到同格（以被驮友方位置为准，避免遍历顺序不确定）；`moveCarrierWithDisplaced`/`syncCarriedToPegasus` 保留于各位移 case 即时同步。⑤**镜中人镜像显示修复**：renderUI 的「尸体隐藏」原用 `life<=0` 过滤导致镜中人镜像（life=0, isMirror 幽灵实体）不显示；改为仅按 `pendingRevive` 隐藏尸体，镜像正常渲染。⑥**被驮绑定「死死绑定」补全**：`syncCarriedBindings()`（被驮友方位置为准、飞马座强制跟随同格）接入全部位置变更入口——技能效果链末尾（resolveSkillEffects/Multi/Grid）、**镜中人换位 performMirrorSwap 末尾**（此前遗漏致镜中人换位飞马座不跟随）、**回合开始 startTurn 兜底**、各位移 case 即时同步（moveCarrierWithDisplaced/syncCarriedToPegasus）——任何移动/位移/换位后被驮单位与飞马座位置恒相同。⑦**镜像中线对称约束**：`syncCarriedBindings` 内部补「镜中人镜像始终关于中线轴对称」（镜像 row=4-本体row、col=本体col）——被驮镜中人随飞马座移动/被位移/换位后，其镜像同步对称；接入 tryMoveUnit 末尾兜底（飞马座移动后被驮镜中人跟随+镜像对称）。⑧**重合对称规则**：当单位可与敌方重合时，敌方也可走入该单位所在格——`tryMoveUnit` 的 `hasNonLueyingEnemy` 统一用 `canOverlapEnemy`（含飞马座/被驮友方），目标格的可重合敌方不构成重叠冲突（此前 hasNonLueyingEnemy 列表漏飞马座/被驮友方，导致敌方不能走入可重合单位格子）。⑨**攻击就近·同格优先**：遵守攻击就近原则的单位与敌方重合时，必须攻击同格敌方（距离0最近），不能选择正前方一格内的敌方——renderUI 攻击高亮：同格有敌方时只高亮同格；handleUnitClick：点正前方敌方时拦截提示（先攻击同格）。⑩**被驮友方免疫定身**：飞马座驮起的友方在 `isControlImmune` 中豁免（免疫定身/控制）——被定身的被驮友方不受定身影响，始终跟随飞马座；飞马座本身霸体（免疫控制+位移）保持。⑪**蓄力锁定必命中**：指向性蓄力单位（斧兵/弩手/重斧兵等锁定 chargeTargetId 的）蓄力释放时必然命中锁定目标——`performAttack` 在 `_skipAutoCharge`（蓄力释放）时跳过射程/同列/就近阻挡校验，不因目标被位移出范围或被更近敌人阻挡而失败/换目标；本体攻击同理；目标消失仍按原逻辑处理（蓄力失效进冷却）。⑫**凤凰座复活重新应用永久装备**：凤凰座涅槃复活保留装备（如霜痕）但未重新调用装备 `apply`，导致复活出的凤凰座带装备 id 却缺装备加成（霜痕 +1 生命/上限缺失）——`revivePhoenixUnits` 复活时对永久类装备重新执行 `eqDef.apply`（霜痕 3血→4血）；排查其他复活路径（城池/猫/复活甲）均不保留装备（重置/脱下），无同类问题；穿戴路径（equipUnit/战前选择）原本就 apply，无遗漏。⑬**猫复活保留装备 + 普攻改真伤**：猫复活（reviveCat）与凤凰座一致保留装备——`onUnitDeathEquipmentCleanup` 对猫也记录 `_phoenixEquipmentId`，复活时恢复 equipmentId 并重新 apply 永久装备（霜痕 1血→2血）；猫普攻改为真伤（`performAttack` 通用路径 `isUnblockable` 加猫，无视护盾/减伤）。

---

## 2026 年 8 月 · 七宗罪新卡：愤怒者/懒惰者/色欲者（v11.24）

**🃏 愤怒者（2级·3费·4血·3物伤）**：被动·愤怒——每次普通攻击后本回合 50% 概率刷新移动（回移速值）与攻击次数（回1+额外攻速），每回合上限刷新 3 次（battle-engine performAttack 攻击后触发）。

**🃏 懒惰者（2级·2费·2血·1法伤）**：被动·懒惰——攻击范围为全场任一敌方（无视射程/同列/就近，battle-engine + ui 高亮均放行全场）；蓄力层数每回合若未主动移动且未攻击则+1（上限3），攻击时法伤=1+层数，主动移动或攻击后清零（game-flow startTurn 累加 + tryMoveUnit/performAttack 清零）。

**🃏 色欲者（2级·2费·1血·0物伤）**：被动·色欲——被任何方式移除时若有带邪吻标记的己方友方可选择其一在原位变为新色欲者（triggerDeathPassive lustConvert）；技能1邪吻（每回合1次，标记己方友方、全队共享、无色欲者时清除、色欲者自身不可被标记）；技能2谄媚（每回合1次，选中敌方下回合该敌方不能攻击带邪吻友方，performAttack 拦截）。AI 暂不主动使用邪吻/谄媚。

**验证：** 8 个改动 JS 全部 node --check 通过；卡牌规模 104→107；版本号升至 ?v=11.24；CARD_LAST_CHANGED 登记三卡 v11.24。

**🔧 修复（并入 v11.24）：** ①色欲者点击邪吻/谄媚无反应——根因 `resetGame`（decks.js）重建 gameState 时缺 `kissMarks`/`flatter`/`phoenixPending` 字段，导致 `gameState.kissMarks` 为 undefined，lustKiss/lustFlatter/lustConvert 的 `.some()` 抛 TypeError（控制台可见）。修复：resetGame 字面量补三个字段 + 相关判定处加 kissMarks 防御（`(gameState.kissMarks||[])`）。②懒惰者生命 2→1（cards.js）。③谄媚拦截 bug：performAttack 原 `k.side===attacker.side` 恒 false 致拦截失效（邪吻友方阵营与被谄媚敌方相反），改为按目标是否带邪吻判断；并补 renderUI 高亮过滤（被谄媚敌方不高亮带邪吻友方）。④谄媚持续时间 +1：原「目标敌方回合开始即清」导致受限回合未生效；改为 flatter 条目带 `turnsLeft:2`，到目标敌方回合开始 -1、再下个回合才清（skill-config 施放存 turnsLeft + game-flow 递减清除）。⑤邪吻目标校验：被邪吻标记的单位不可再被标记——`getSkillTargetableUnits`/`handleDeclarativeSingle` 加 `targetFilter.notKissMarked` + `notCardName(色欲者)` 拦截（不高亮+点击阻止），lustKiss effect 加双重标记兜底。⑥邪吻/谄媚标记 emoji：ui.js 给带邪吻友方显示 💋、被谄媚敌方显示 🎭（纯emoji·不带文字）。⑦绝对免疫阻止谄媚：`lustFlatter` effect 对绝对免疫目标拦截（绝对免疫，谄媚无效）+ `handleDeclarativeSingle` enemy 目标补绝对免疫复查（与 getSkillTargetableUnits 高亮排除一致，堵点击路径）。⑧邪吻对象规则修正：**色欲者不能被邪吻标记，色欲者A也不能给色欲者B邪吻**——`lustKiss` preCheck/targetFilter.notCardName(色欲者) + effect 兜底均排除色欲者为目标；同步更新 skill-config/cards desc 文案。⑨转化不清除全部邪吻 + 邪吻标记长期保留：色欲者死亡转化时原误清本阵营全部邪吻标记（首版 filter 误用 `k.side!==unit.side` 与本阵营全删）；修正为转化期间完全不动 kissMarks、转化完成后只移除被转化友方的悬空标记（`unitId!==chosen.id`），其余友方标记全部保留。**规则改为：邪吻标记长期保留**——移除 game-flow 回合开始的「无色欲者时清除该阵营标记」判定（hasLust），kissMarks 常驻；转化时仅清理被转化单位的悬空标记，不做整阵营清除判定。转化实现：**把被选友方直接移除（标记 `_lustConverted`：不触发亡语/鼠疫、不计击杀、不发悬赏，但正常回卡池——它是卡池角色被移除就回），再在其原位生成新的色欲者**。**回卡池规则（重要）：** 色欲者死亡默认不回卡池——若触发转化则重生为新色欲者（不回池）；若未转化（无带邪吻友方或选「不转化」）则手动放回卡池（returnLustToDeck）。被转化友方（士兵等）移除后按普通角色回卡池。⑩卡池面板排序：`showCardPool` 由 CARD_LIBRARY 数组顺序改为**始终按名称拼音 A→Z**（图鉴保留🕐最新/🔤名称切换）。⑪测试标记传播：最开始的色欲者若来自测试面板（`_fromTestPanel`），其后续转化出的新色欲者也带测试标记（不可上传战绩）。⑫卡池牌数修复：测试面板添加的卡**不占用卡池**——`buildCardPoolMap` 扣减占用时跳过 `_fromTestPanel` 的手牌/预牌/场上单位（测试添加爱神不再让卡池爱神变 0/负数；弃掉测试卡也不影响卡池）。

---

## 2026 年 8 月 · 新卡凤凰座（涅槃延时复活/自由移动）（v11.23）

**🃏 新卡：凤凰座（1级·3费·3血·🔮1法伤）**
- 被动·涅槃：可自由前后左右移动（加入 free-move 列表）；死亡后在下个我方回合开始时，在死亡所在竖列的我方城池复活（城池已满也可复活=突破同格上限强制放入）；复活**保留装备**，其余状态重置（清生命/悬赏/连杀等）；
- 实现：cards.js 加卡（phoenix，onDeathPassive=phoenixRevive）；battle-engine.js phoenixRevive 死亡时记入 gameState.phoenixPending（不入卡池）+ onUnitDeathEquipmentCleanup 记录 _phoenixEquipmentId 以保留装备；game-flow.js revivePhoenixUnits（回合开始结算、满格强制、保留 equipmentId）+ free-move 列表；game-state.js phoenixPending 字段；i18n；CARD_LAST_CHANGED 登记 v11.23；
- 验证：6 文件 node --check 通过；版本号升至 ?v=11.23；卡牌规模 103→104。

**🐐 狮子座移动规则修正（并入 v11.23）：** 狮子座从「自由前后左右」改为「**只能同列前后**移动（所在竖列内前进/后退各一格，不可左右横移）」——cards.js desc/被动名、game-flow.js tryMoveUnit 方向判断、i18n CARD_DETAILS_EN 同步；双鱼座/凤凰座仍为自由前后左右。

**🔥 凤凰座+复活甲优先级（并入 v11.23）：** 设计为**先消耗复活甲、再涅槃**——凤凰座穿复活甲首次死亡由复活甲拦截（原地复活、消耗复活甲、保留装备）；复活甲被消耗（reviveUsed=true）后再次死亡才走涅槃（城池复活、保留装备）。`removeUnit` 复活甲分支对凤凰座正常生效（不跳过）。

**🎭 显眼包嘲讽 + 就近原则（并入 v11.23）：** 规则修正为**就近优先于嘲讽**——显眼包若被更近的敌方单位挡在前面（攻击者到显眼包之间同一列有更近敌人），攻击者打不到该显眼包，嘲讽**不应强制转移**；只有显眼包在射程内且无更近敌人挡路时才嘲讽。修复 `enforceAttackTarget` 的 validTaunters：挡路显眼包判为不可嘲讽（双刀/三刀宽攻击者可跳过中间单位不受影响）。此前误改为「目标为显眼包跳过就近检查」已撤销。

**🛡️ 尸体隐藏 + 不可被打（普遍现象修复，并入 v11.23）：** 穿复活甲单位死亡后留下的待复活尸体（life=0, pendingRevive）此前留在原格可见、占格、可被打。修复：①renderUI 不渲染待复活尸体（隐藏，复活时回到原位）；②getSideUnitCountAt 排除待复活尸体（不占重叠格，可放置/移动入其格）；③ui.js handleUnitClick 忽略死亡/待复活点击；④battle-engine performAttack 拒绝攻击已死亡/待复活目标；⑤applyDamageWithSource 对已死亡/待复活目标 no-op。隐藏方式保留单位对象（复用待复活：复活时保留装备/buff）。

---

## 2026 年 8 月 · 新卡嫉妒者（残血压制·属性复制/条件放置）（v11.22）

**🃏 新卡：嫉妒者（2级·2费·range1·speed1·🔮法伤）**
- 被动·嫉妒：出场时复制全场（排除嫉妒者）最大生命最高单位的最大生命为初始生命/最大生命（如实不封顶）；复制全场攻击最高单位的攻击值为初始法伤（上限4、可为0）；场上除嫉妒者外无其他单位时无法放置（阻止出手不扣费）；固定复制（出场定死）；
- 实现：cards.js 加卡（jealousOne）；game-flow.js 放置校验（无可参考单位阻止）+ 属性复制；ai.js 空场跳过；i18n；CARD_LAST_CHANGED 登记 v11.22；
- 验证：5 文件 node --check 通过；版本号升至 ?v=11.22（本条目补记，实际随 v11.22 发布）；卡牌规模 102→103。

---

## 2026 年 8 月 · 新卡傲慢者（残血压制被动）（v11.21）

**🃏 新卡：傲慢者（2级·2费·4血·🔮1法伤）**
- 被动·傲慢（阈值≤2，实时判定）：攻击时若目标剩余生命≤2，本次法伤+1；被攻击时若攻击者剩余生命≤2，受到的伤害-1（对任何来源伤害生效）；
- 纯被动，无主动技能；实现：cards.js 加卡（arrogantOne）；battle-engine.js `applyDamageWithSource` 接入两处被动（受击减伤在结算前、攻击+1 在装备加成后）；i18n 卡名（Arrogant One）+ 被动日志英文；CARD_LAST_CHANGED 登记 v11.21（图鉴「最新」最前）；
- 验证：4 文件 node --check 通过 + 图鉴时间排序模拟（傲慢者最前）；版本号升至 ?v=11.21；卡牌规模 101→102。

---

## 2026 年 8 月 · 新卡强欲者（骤停机制）+ 全量 Bug 修复 + 会话安全修复（v11.20）

**🃏 新卡：强欲者（2级·2费·3血·🔮1法伤）**
- 被动「骤停」；主动技能1「贪婪」（每回合限1次，对自身）：给予自己绝对免疫（到下个我方回合开始）+ 给自己+1层骤停（持续到下下个我方回合结束，叠加重置持续时间；达2层立即下场）（技能1不影响普攻/移动）；
- 主动技能2「转嫁」（每回合限1次，选1个≠自身友方）：把自身全部骤停转移到该友方（转移立即算叠加、骤停持续回合重置为完整到下下个我方回合结束；达2层者同样立即下场）；1、2 可同回合各用一次；
- 骤停为纯计数标记，达2层叠加瞬间「驱逐下场」：不回卡池、不产生击杀归属/连杀/悬赏，但清理装备（_stallRemoved 标志→removeUnit 判别）；
- 实现：cards.js 加卡；skill-config.js 两 SKILL_DEFS（noGlobalSkillLock 双技能同回合解锁）+ grantStall/checkStallRemoval/removeUnitByStall + greedySelf/greedyTransfer 效果；game-flow.js 骤停字段初始化+每小回合递减+每回合限用重置；battle-engine.js 驱逐下场（跳过回池/悬赏/击杀归属）；ui.js 骤停层数图标 ⏸️N；i18n 卡名/技能/骤停日志英文 + CARD_LAST_CHANGED 登记 v11.20（图鉴「最新」最前）；ai.js 用「贪婪」防自毁；
- 验证：7 文件 node --check 通过 + 图鉴时间排序模拟（强欲者最前）；版本号升至 ?v=11.20。

**⚠️ 安全修复（config.php）**
- verifyAdminSession / verifyToken 原用 explode('.', $raw, 2) 按第一个点切分，但管理员会话 payload 含带点 ip 字段（"203.0.113.11"）→在 ip 点处错切→签名永远不匹配→所有 admin_* 接口 403 ip_forbidden；改为 strrpos 以「最后一个点」切分（签名串为纯 hex 不含点）；修复后管理面板立即恢复（已发 token 直接生效，无需重新登录）。
- 后端管理/开发者接口（dev_add/dev_remove/admin_delete/admin_user_delete）操作者认证从「客户端硬编码 DEV_MASTER_HASH」改为「已验证管理员会话 token（verifyAdminSession，绑定 operator 为会话 user）」；移除客户端 DEV_MASTER_HASH 常量（原 47 项报告 M-16）；
- dev-auth.js devFetchApi GET 请求补带 session_token（dev_list 等 GET 管理接口在动态 IP + 会话访问下不再 403）；
- php://input 只能读一次：dev_add/dev_remove/admin_user_delete 改为先读请求体再从其中取 session_token（修复二次读取导致 $input 为空、token 丢失）。

**🐞 大量 Bug 修复（DarkAgeSaga_Bug报告_2026-08-27.md 逐项核实）**
- 高危 H1~H4：i18n 翻译表 9 处空元素删除；ui.js HUD 数值更新/turnText/testModeBtn 空引用保护；admin_user_delete 事务逐条 execute 检查+回滚+禁删自己+Throwable catch。
- 中危 M1~M10：aiTrySkill 目标派发循环迭代复查 gameId；装备死亡清理统一入口 onUnitDeathEquipmentCleanup（removeUnit 改调共享函数）；（M2~M9 核实已有循环顶部复查，按设计保留；M1 补迭代复查）。
- 中危 M11~M17：ui-overlay 卡池/图鉴等级、段落标题国际化（trText）；card.name innerHTML 加 escapeHtml 防 XSS；adminOpBody/deleteRankingRecord 去掉硬编码 op_pass 改会话；（M11/M12/M14 核实现有代码已天然防护）。
- 中危 M18~M24：admin_user_delete 事务删改查/禁删自己；admin_stats 去重复连接检查/改 jsonExit/不关单例；admin_rankings/admin_users 关键词限长50+分页上限1000+prepare/execute 检查+totalPages 校验；user_change_nickname 新 token 刷新 expire 7 天。
- 低危 L1~L19：ai.js 重复 gameId 检查删除；行动干扰消耗行动次数（L2）；dev-auth 每账号随机盐（get_salt 两步登录，L6）；admin_delete 返回 affected_rows/catch Throwable；save_score test_mode 严格布尔；dev_list query 失败检查；（L4/L5/L15 为设计意图保留）。

**涉及文件：** cards / skill-config / game-flow / battle-engine / ui / i18n / ai / game-state / dev-auth / ui-overlay / config.php / admin_stats / admin_rankings / admin_users / admin_delete / admin_user_delete / dev_add / dev_remove / dev_login / dev_list / user_change_nickname / save_score

**验证：** 全部改动 JS 文件 node --check 通过；config.php 结构配平；管理员会话 token 用正确算法模拟验证通过（MATCH:true）；图鉴排序模拟通过。注：本环境无法运行 php -l，PHP 改动经结构化审查确认。

---

## 2026 年 8 月 · 大批量修复：战斗/AI/UI/代码质量（v11.19）

**战斗类：**
- 银运可攻击同格敌人（distance=0 允许，仅拒绝负距离身后目标）；
- 血舞用攻速完全抵消伤害（amount 归零）时不再提前 return——凝血之刃禁疗/甘泉标记/伤害贡献追踪/追刃记录/断脊/血魔指环/霜痕等命中类副作用照常触发（原跳过）；
- 行动干扰（四眼仔）拦截移动/攻击时同步消耗对应行动次数（移动扣 movesLeft、攻击扣 attacksLeft），无法无限重试；
- 斧兵/弩手蓄力目标消失时进入冷却（skillCooldown=4，与正常完成一致）；
- 风暴冲击/琴魔蓄力AOE/双剑延迟AOE 的伤害源改显式构造 { cardName, side, dmgType, id, fromSkill }（原直接展开 caster 对象，可能带入 life/shieldValue 等无关字段）；
- 暴食者击杀回血 maxLife 后备从硬编码 4 改为从 CARD_LIBRARY 取基础生命；

**AI 类：**
- aiUseEquipment 增加 aiGameId 异步校验（入口+购买循环内）；战前选装备从固定 3 种改为 3~5 种（与玩家范围一致）；
- aiSelectPrepoolCard2 简单难度随机选；comboRate 每回合统一掷骰（原每个 combo 独立掷骰）；
- aiPlanMana combo 预留费用修正为完整 combo 费用（5费，原只预留1费与实际出牌不匹配）；
- aiDetectCombos 的 hasWeaponSmith（卡对象）改名 smithCard，避免与布尔同名误导；aiShouldProtect 距离判断改为正前方同列语义；
- AI 回合异常兜底 nerdJam 索引修正：先清 AI 方 nerdJamPending 再切回合（原先切 turn 后清的是对方状态）；

**UI/联机/质量类：**
- 卡池面板「我方/敌方」切换按钮 active 类名写反修复；
- 开发者验证面板 keydown 监听器泄漏修复（模块级跟踪，重复打开不累积）；
- 图鉴详情弹窗补 ESC 关闭 + isModalOpen 管理（恢复父弹窗状态）；测试模式按钮 title 中英双语；
- trText(trText(...)) 嵌套全库清理（211 处标准 + 15 处非标准，保留外层英文语义）；showSelectLocal 取消按钮冗余 if-else 简化；
- 不死鸟卡定义移入 Grade 1 区域（原位置在 Grade 2 区间内）；
- startGame 递归调用改外层标签循环（continue 替代 return startGame()，防栈溢出）；
- showDeckBuilder allDone 改显式遍历 [1,2,3]；showPresetSelector escRemove 内层遮蔽加注释；
- startOnlineGame 进入时清理残留 networkOnDisconnect；translateText 正则字符类去重；ZH_EN_PHRASES 去重 63 条完全重复项；
- devFetchApi 超时 timer 改 try/finally 保证所有路径清除；

**涉及文件：** battle-engine / skill-charge / skill-config / game-flow / game-state / ui / ui-overlay / cards / i18n / main / decks / network / equipment / dev-auth（14 文件）

**验证：** 17 文件 node --check 全部通过；VM 测试 PASS（银运同格/行动干扰消耗/蓄力冷却/血舞副作用）；注：本次发现工作区 ai.js 曾被截断损坏（942 行 vs 正常 2876 行），已从正式版 v20 恢复完整文件并重新应用 AI 类修复。版本号升至 ?v=11.19。
**⚠️ 补充（登录网络错误修复）：**
**⚙️ 新增（管理员会话替代纯 IP 白名单）：** 为让路由器/手机等动态公网 IP 也能访问管理接口——
1. config.php 新增 createAdminSession / verifyAdminSession / extractAdminSessionToken（HMAC 签名会话，24h 有效，不绑定 IP）；
2. config_whitelist.php 新增 isAdminAuthorized（IP 白名单 **或** 有效会话 双通道放行）+ $ALLOW_ANY_IP 开关；
3. 9 个管理/开发者接口（admin_* / dev_*）改为 isAdminAuthorized 校验（GET 从 query/header、POST 从 body 读 session_token）；
4. dev_login.php 登录接口不再限制 IP（任何 IP 可尝试登录，安全靠密码哈希 + IP+用户 5 次锁定 60s），登录成功返回 session_token；
5. 前端 dev-auth.js devLogin 保存 sessionToken、新增 devSessionToken()；ui-overlay.js adminApiFetch 自动附带 session_token（POST body / GET query）。
**使用方式：** 任意 IP（含路由器/手机流量）访问 → 开发者验证登录一次 → 24h 内管理接口自动携带会话放行；IP 变化无需重新配置白名单。 新版 PHP 后端 config.php / config_whitelist.php 末尾注释「// 不闭合 ?> 标签...」中**字面 `?>` 被 PHP 当作结束标签**，导致其后的中文文本被当 HTML 输出，混入所有 `require config.php` 的接口 JSON 响应（login/register/admin 等）→ 前端 JSON.parse 失败显示「网络错误」+ 管理面板无法加载。已改写注释避免 `?>`（config.php + config_whitelist.php）；顺带修复 api/dev_login.php 缺失的右大括号（7/6）。

---

## 2026 年 8 月 · 修复玩家对象缺 maxHp 导致翻盘统计永不触发（v11.18）

**现象：** 复盘统计中的「翻盘反杀（comebackKills）/ 残血坚守（comebackDefends）」策略分恒为 0，即使残血反杀/坚守也永不触发。

**根因：** 玩家对象定义（game-state.js 初始对象、decks.js resetGame）均**缺少 `maxHp` 字段**（只有 hp: 10）。翻盘判定（game-state.js updateMatchStats）条件是 `kp.maxHp > 0 && kp.hp <= kp.maxHp * 0.3` —— `maxHp` 为 undefined 时 `undefined > 0` 恒 false，两处翻盘统计（残血反杀/残血坚守）永不触发；battle-engine.js 妖刀增伤判断（`hp <= maxHp*0.5`）同样受影响（有 `|| 10` 兜底故未出 bug）。

**修复：** game-state.js 初始玩家对象与 decks.js resetGame 玩家对象均补 `maxHp: 10`（与初始 hp 一致）。

**验证：** node --check 通过；VM 测试 PASS：蓝方 3/10 血（≤30%）击杀→comebackKills[0]=1、被攻击坚守→comebackDefends[0]=1；红方 8/10 血击杀→不触发（保持 0）。版本号升至 ?v=11.18。

---

## 2026 年 8 月 · 修复雅典娜格挡失败死亡时未移除（v11.17）

**现象：** 雅典娜激活格挡后敌方回合未攻击（格挡失败 -1 生命），生命归零时单位没有从棋盘移除。

**根因：** 格挡失败结算（game-flow.js endTurn）调用 `await removeUnit(athenaUnit)` —— **传的是单位对象**，而 `removeUnit(unitId, ...)` 第一个参数是**单位 id**（其余 16 处调用点全部传 `.id`）。对象与 `u.id`（字符串）比较 `idx === -1` → 提前 return，单位从未被移除。

**修复：**
- game-flow.js：格挡失败死亡改传 `athenaUnit.id, athenaUnit.row, athenaUnit.col, athenaUnit.side`（与其他调用点一致）；
- battle-engine.js removeUnit：雅典娜死亡时兜底清除 `athenaAegis` 激活状态（防止任何死亡路径残留）。

**验证：** node --check 通过；VM 测试 PASS：雅典娜 1 血格挡失败 → removeUnit 收到正确 id（ath1）→ 单位从 units 移除；全库 removeUnit( 调用点审计无其他传对象错误。版本号升至 ?v=11.17。

---

## 2026 年 8 月 · 修复火人放置后未立即给同列友方解控（v11.16）

**现象：** 火人放置到场上时，同列已被控制（眩晕/致盲/沉默/定身/弱化/鼠疫）的友方没有立刻解控，要等下一回合开始才生效。

**根因：** 火人同列解控逻辑只挂在 startTurn（回合开始兜底）；placeUnit 放置火人后没有立即触发（净化师放置即有 purifyAllFriendly 立即解控，火人缺失对应钩子）。

**修复（game-flow.js）：**
- 提取复用函数 `firemanColumnCleanse()`（同列友方清除眩晕/致盲/沉默/定身/弱化/鼠疫，与原有逻辑一致）；
- `placeUnit`：放置火人后立即调用 `firemanColumnCleanse()`（与净化师放置立即解控对齐）；
- `startTurn`：原内联逻辑改为调用同一函数（兜底不变）。

**验证：** node --check 通过；VM 测试 PASS：放置火人后同列友方 6 类控制全部立即解除，不同列友方与敌方同列不受影响；联机客机放置经 cellClick 转发主机执行 placeUnit，快照同步后客机同样生效。版本号升至 ?v=11.16。

---

## 2026 年 8 月 · 修复雅典娜护盾不抵挡伤害（v11.15）

**现象：** 雅典娜格挡成功获得护盾后，护盾不抵挡任何伤害。

**根因：** 格挡成功（battle-engine.js）直接写 `target.shieldValue = Math.min(2, ...)`，未写入 `nativeShieldValue` 或 `externalShieldSources`。而护盾吸收 `absorbUnitShield` 只消耗 `nativeShieldValue` + `externalShieldSources`，`recalcShieldValue` 又恒以「自带+外来」重算 `shieldValue` —— 雅典娜只写 `shieldValue` 会在下次重算时被归零，实际吸收时无护盾可消耗（**与 v10.8 白羊座护盾丢失完全同类**）。

**修复（battle-engine.js 雅典娜格挡成功分支）：** 护盾改走 `externalShieldSources['athena_'+id]` 承载（每次格挡 +1、上限 2，recalc 正确汇总、absorb 正确消耗），并调用 `recalcShieldValue`。

**护盾机制全面排查：** 全库 `shieldValue` 写入点核对——game-flow 枷锁猎手出场（native+shield 双写 ✓）、equipment 复活清理（三字段重置 ✓ + 枷锁猎手 native+shield 双写 ✓）、skill-config 同化清理（三字段重置 ✓）、recalcShieldValue 本身（native+external 汇总 ✓）——**其余均无同类问题**；联机快照 `networkSerializeState` 序列化整个 gameState，`externalShieldSources` 随单位同步，客机端正确显示/结算。

**验证：** node --check 通过；VM 测试 PASS：格挡1次→护盾1→受1伤护盾吸收归零；再格挡→护盾1→再格挡→上限2→受2伤护盾全部吸收。版本号升至 ?v=11.15。

---

## 2026 年 8 月 · 天蝎座蝎毒：无法被净化 + 持续到死亡（v11.14）

**需求：** 天蝎座蝎毒标记改为「无法被任何方式净化，持续到被感染单位死亡」。

**修改：**
- **描述更新**（cards.js / i18n.js 中英文）：蝎毒「无法被任何方式净化，持续到被感染单位死亡」（原「持续永久」）；
- **净化确认**：所有净化路径（净化师 purifyAllFriendly、火人同列庇护、同化清理、复活甲清理）均不含 scorpioStung——蝎毒天然不可被净化（原有行为，本次经全面排查确认并写入描述）；
- **持续到死亡**：蝎毒为永久标记，单位死亡随对象移除自然消失；**复活甲复活补清 scorpioStung/scorpioStungSide**（equipment.js revivePendingUnits）——单位死亡即蝎毒结束，复活甲复活后不再带毒（原实现复用同一对象导致复活后仍带毒）；
- 同化（变身非死亡）不清除蝎毒：被同化单位继续带毒，符合「持续到死亡」语义；镜像/猫复活等新建对象天然无蝎毒。

**验证：** node --check 通过；蝎毒结算（game-flow.js）确认：回合开始真伤、死亡随对象移除；复活甲复活后 scorpioStung=false。版本号升至 ?v=11.14。

---

## 2026 年 8 月 · 摩羯座费用 2→1（v11.13）

**需求：** 摩羯座费用 2 → 1（卡牌定义 cards.js）。

**修改：**
- play/js/cards.js：mojie cost 2 → 1（其余属性不变：3级 3血 ⚔️1伤 range1）；
- play/js/game-state.js：图鉴 `CARD_LAST_CHANGED` 摩羯座版本 v10.0 → v11.13（费用改动按映射维护规则更新为最新版本）；
- AI 放置评分保持 +13（与同为 1 费的其他 3 级卡持平：天秤座 1费 +13）；i18n 英文描述不含费用，无需改。

**验证：** node --check 通过；摩羯座卡定义 cost=1 确认。版本号升至 ?v=11.13。

---

## 2026 年 8 月 · 修复联机结算后点「继续」出现 2 个模式选择窗口（v11.12）

**现象：** 联机模式对局结束（含提交战绩后）点「继续」，会出现 2 个模式选择窗口。

**根因（两处叠加）：**
1. **skill-charge.js 的 4 处游戏结束路径（斧兵/弩手/重斧兵蓄力、标枪手突刺攻击本体获胜）完全没有联机分支**——`networkActive()` 时仍直接 `await startGame()`（不通知对方、不断开），先弹一个模式选择窗口；随后旧连接断开触发 `networkOnDisconnect` 回到 startGame 循环再弹第二个。
2. **showRecapPanel 防重入用 `return;`（返回 undefined）而非复用同一个 Promise**——多条结束路径（攻击本体 + 蓄力结算）几乎同时触发时，第二条路径 `await undefined` 立即继续，在结算面板仍打开时提前执行收尾，再叠加弹窗。

**修复（统一收尾 + 防重入）：**
- **新增统一收尾函数 `finalizeGame(winnerSide)`**（ui-overlay.js）：所有游戏结束路径（攻击本体/蓄力/突刺/死亡回合/投降/求和/联机 gameover）都改走它——联机分支（通知对方 + 结算面板 + 断开）/ 本地分支（结算面板 + 回模式选择）；`gameEndFinalized` 全局标志（game-state.js）保证整局只收尾一次，后续重复结束路径直接忽略。
- **skill-charge.js 4 处、battle-engine.js attackBase、game-flow.js 死亡回合×2/投降/求和、network.js 客机 gameover**：全部改调 `finalizeGame`（原各自内联的联机/本地双分支删除）。
- **showRecapPanel 防重入改为复用挂起的 Promise**（`_recapPromise` 模块变量）：面板已显示时返回同一个 Promise，等待同一个面板关闭后再继续；关闭时清空。
- **flag 复位**：`startGame()`（main.js）与 `resetGame()`（decks.js）重置 `gameEndFinalized = false`（新对局允许结束收尾）。

**涉及文件：** game-state.js / ui-overlay.js / battle-engine.js / skill-charge.js / game-flow.js / network.js / main.js / decks.js（8 文件）

**验证：** 8 文件 node --check 全部通过；VM 测试 PASS：① 双结束路径同时触发（攻击本体+蓄力）→ 只弹 1 个结算面板、只断开 1 次、只回 1 次模式选择，第二条路径被防重入跳过；② 联机完整流程（通知→结算→提交战绩→继续→断开→模式选择）顺序正确且只弹 1 个窗口；③ showRecapPanel 共享 Promise：两个调用方只创建 1 个面板、点一次继续都返回。版本号升至 ?v=11.12（play/index.html 17 处脚本 ?v= 同步）。

---

## 2026 年 8 月 · 十二宫第四批：射手座/天蝎座（v11.11）

**新增 2 张 3 级卡（cards.js + 战斗逻辑 + AI + i18n 英文描述）：**

- **射手座**（2费 1血 ⚔️1伤，range 3）：被动「连射蓄势」——攻击范围正前方3格；**每攻击1次，本回合攻击次数累计加成+1（上限+3，可累加）**：回合1攻击1次→回合2攻击2次→回合3攻击4次→已达上限保持4次；**若某回合一次都没攻击，加成中断清零，下回合恢复基础1次**。字段 sagittariusBonus（0~3）+ sagittariusAttackedLastTurn；startTurn 统一重置段（game-flow.js）处理中断与攻击次数，performAttack 公共尾部每次攻击后 +1（上限3）；
- **天蝎座**（1费 2血 🔮1伤）：被动「蝎毒刺」——攻击后标记敌方 `scorpioStung`，被标记敌方每回合开始受 1 点真伤（isUnblockable 无视护盾、标记永久，startTurn 目标方回合结算）；
- **AI 支持：** 天蝎座攻击目标优先未标记的高威胁敌方；两卡加入图鉴 `CARD_LAST_CHANGED` 映射（v11.11）。

**验证：** 16 文件 node --check 全部通过；VM 测试 14 场景 PASS：卡属性、射手座连射蓄势完整流程（1次→2次→4次→4次→中断回1次，上限3）、天蝎座蝎毒真伤无视护盾（目标10->9护盾保持2）且标记永久、图鉴映射。版本号升至 ?v=11.11。

---

## 2026 年 8 月 · 图鉴新增排序切换：时间（从新到旧）/ 名称（拼音 A-Z）（v11.10）

**功能：** 图鉴（showPokedex）controls 栏新增排序切换按钮「🕐 最新 / 🔤 名称」，默认按时间从新到旧：
- **时间顺序**：按每张卡的「加入 / 修复 / 最新改动」版本号从新到旧排序（game-state.js 新增 `CARD_LAST_CHANGED` 映射 + `cardVersionNum()` 版本比较）；版本号越大越新（v11.9 > v11.7 > v10.2 > v5.6），未收录卡按 v1.0 排最旧；
- **名称顺序**：按卡名拼音 A-Z 排序（`localeCompare('zh')`），与时间顺序互斥切换（当前模式按钮高亮）。

**映射表维护规则**（写入 CARD_LAST_CHANGED）：新增卡填加入版本；某卡有修复/机制改动时更新为最新改动版本；老卡（v5.6 计分重构前无逐卡记录）统一 v5.6 基线；98 张卡全部收录。

**验证：** 3 文件 node --check 通过；VM 测试 10 场景 PASS：时间排序（处女座/双子座 v11.9 最前 → 金牛 v11.7 → 白羊 v11.4 → 天秤 v10.2 → 摩羯 v10.0 → 老卡 v5.6）、cardVersionNum 解析、未收录=0、映射表覆盖全部 98 卡。版本号升至 ?v=11.10。

---

## 2026 年 8 月 · 双子座/处女座被爆牌移除时的联动清理补齐（v11.9）

**现象：** 双子座本体被爆牌/主动移除（走 popUnit，非 removeUnit）时，其幻影没有一同消失；处女座被爆牌时圣盾祝福也未失效。此前只在 removeUnit（死亡路径）加了联动清理，popUnit 漏了。

**修改：** play/js/game-state.js popUnit 增加与 removeUnit 对齐的三段清理：
- 双子座本体被移除 → 其幻影一同消失（splice 直接移除，不回卡池）；
- 幻影本体被移除 → 清除双子座的 geminiPhantomId（本体可重新生成）；
- 处女座被移除 → 其圣盾祝福全部失效（霸体清除 + externalShieldSources virgo_ 键清除 + recalcShieldValue）。

**验证：** 3 文件 node --check 通过；VM 测试 6 场景 PASS：双子座本体被爆牌→幻影消失；处女座被爆牌→祝福失效+护盾来源清除；幻影本体被爆牌→geminiPhantomId 清除。版本号升至 ?v=11.9。

---

## 2026 年 8 月 · 双子幻影生成条件放宽：满足一般放置条件即可，不要求空格（v11.8）

**双子座幻影生成条件调整：** 原来要求目标格必须是空格（preCheck/格选/effect/AI 四处都检查「目标格无单位」）。现改为与一般放置单位一致的条件：
- 目标格无普通敌方（双子座非可重合单位）；
- 友方重叠未超上限（canAddUnit：默认每格2个，皇后在场3个）；
- 非敌方城池行；
- **不要求空格**——目标格已有友方时可生成（与友方同格共存）。

**修改：** skill-config.js（geminiPhantom preCheck + effect）、targeting.js（geminiSide 格选过滤）、ai.js（评估 + aiSelectGridCell）四处统一为一般放置条件；描述文案同步（中/英）。

**验证：** 3 文件 node --check 通过；VM 测试 6 场景 PASS：目标格已有1友方→可生成并同格共存；已有2友方（超上限）→拒绝；有敌方→拒绝；空格→可生成（回归）；AI 选格在左侧不可用时选有友方的右侧。版本号升至 ?v=11.8。

---

## 2026 年 8 月 · 十二宫第三批按最终规格调整：金牛座属性/范围、处女座霸体扩展、双子座法伤（v11.7）

**按用户最终规格调整三张卡：**

- **金牛座**（1费 **4血** **0物伤** range 0，不普攻）：技能「天罚标记」目标范围改为**所在格及正前方一格内**（同列）的1个敌方——targetFilter.frontOrSelf（targeting.js getSkillTargetableUnits + AI 预检查/评估同步），preCheck 范围预检查；结算仍在金牛座自己方回合开始、伤害=金牛座当前剩余血量；
- **处女座**（2费 **2血** 1法伤）：技能「圣盾祝福」霸体扩展为**免疫控制和负面效果**——除原有眩晕/定身/沉默/弱化/致盲（isControlImmune）外，新增：鼠疫感染（battle-engine triggerPlagueDeath + skill-charge 鼠疫手牌两处）、凝血之刃禁疗（noHeal）、水瓶座技能封锁（aquariusSkillBlocked）、霜痕冰冻（已有）；「选定后不可切换」由 oneTime 保证（使用后即使祝福失效也不能再选新目标）；
- **双子座**（2费 **3血** 🔮1伤）：技能「双子幻影」——幻影复制初始属性（含法伤），机制同 v11.5/v11.6（独立行动、随本体消失）；

**验证：** 7 文件 node --check 通过；VM 测试 12 场景 PASS：三卡属性（金牛1费4血0伤range0/处女2费2血1法伤/双子2费3血1法伤）、金牛座 frontOrSelf 范围过滤（可选=所在格+正前方，远处不可选）、金牛座4血结算伤害4、处女座霸体免疫鼠疫、双子座幻影复制🔮1法伤+独立行动+标注。版本号升至 ?v=11.7。

---

## 2026 年 8 月 · 十二宫第三批修正：金牛座结算时机/费用、双子幻影独立行动与标注（v11.6）

**金牛座修正：**
- 费用 2 → 1（cards.js）；
- 结算时机修正：原 startTurn 结算段未检查 side，任何一方回合开始都会结算——现加 `u.side === side`，只在金牛座自己方回合开始触发（与描述「下个我方回合」一致）；
- 技能确认无范围限制（targetType enemy 无 range 字段 = 全场任意敌方）；描述文案同步更新（中/英）。

**双子幻影修正：**
- 独立行动：幻影生成时 `movesLeftThisTurn` 由 0 改为完整移速、`attacksLeftThisTurn` 改为 1+额外攻击次数——本体移动/攻击后幻影仍可独立行动（双方状态完全独立）；
- UI 标注：renderUI 给 `isTwinPhantom` 单位显示「幻影」角标（与镜像/同化同级）；
- 幻影无主动技能：UI 技能按钮与 AI aiTrySkill 均对 isTwinPhantom 豁免（不继承卡池定义的 geminiPhantom）；
- 卡牌闭环：removeUnit 与 popUnit 的死亡/爆牌回卡池均排除 isTwinPhantom（幻影不回卡池）。

**验证：** 9 文件 node --check 通过；VM 测试 12 场景 PASS：金牛座费用1/无范围/对方回合不结算/本方回合结算；幻影移动与攻击次数独立（本体已动幻影仍可动）/moved 独立/标注/无技能/随本体消失/死亡不回卡池。版本号升至 ?v=11.6。

---

## 2026 年 8 月 · 十二宫第三批：金牛座/处女座/双子座（v11.5）

**新增 3 张 3 级卡（cards.js + SKILL_DEFS + AI + i18n 英文描述）：**

- **金牛座**（2费 3血 ⚔️1伤）：主动技能「天罚标记」选1敌方标记，金牛座下一次回合开始时对目标造成等同金牛座当前剩余血量的物伤（可被护盾抵挡；金牛座已死亡则无伤害）——每局仅1次（oneTime: taurusMarkUsed）。结算挂 startTurn；
- **处女座**（2费 3血 🔮1伤）：主动技能「圣盾祝福」选1友方，目标获得持续霸体（免疫眩晕/定身/沉默/弱化/致盲，isControlImmune 检查 virgoBlessed）+ 每回合开始恢复1点护盾（externalShieldSources['virgo_'+id]=1，上限1）；处女座死亡/被移除后祝福失效（removeUnit 清理 + startTurn 兜底）——每局仅1次（virgoBlessUsed）；霜痕冰冻与法师弱化两处直赋控制也加了 virgoBlessed 保护；
- **双子座**（2费 3血 ⚔️2伤）：主动技能「双子幻影」选择左侧或右侧相邻格，生成1个复制双子座初始属性（生命/攻击/射程/移速）的幻影——正常单位可独立行动、无时间限制，但双子座被移除时幻影一同消失（removeUnit 绑定清理；幻影死亡时解除本体的 geminiPhantomId）——每局仅1次（geminiPhantomUsed）。

**AI 支持：** aiTrySkill 评估（金牛标记高威胁敌方、处女祝福受威胁友方、双子生成幻影价值）、aiSelectSkillTarget 处女座分支、aiSelectGridCell geminiSide 分支（选离敌方近的一侧）。

**验证：** 16 文件 node --check 全部通过；VM 测试 19 场景 PASS：金牛座结算伤害=剩余血量（10->7）/金牛死亡伤害0；处女座霸体免疫 stun/debuff/无祝福不受影响/护盾恢复1/处女座死亡祝福失效+护盾来源清除；双子座幻影生成（属性/位置/绑定）/**双子座移除幻影消失**/三卡 oneTime 字段。版本号升至 ?v=11.5。

---

## 2026 年 8 月 · 白羊座踩踏只认自带护盾：外来护盾不再重新激活踩踏（v11.4）

**现象：** 白羊座自带护盾破裂后，若获得外来护盾（如护援兵加盾），踩踏会被重新激活——因踩踏检查用的是 shieldValue（= 自带护盾 + 外来护盾总和）。

**修改：** play/js/game-state.js 三处白羊踩踏检查全部改为只认 nativeShieldValue（自带护盾）：
- triggerAriesTrample：筛选条件 `(u.shieldValue || 0) > 0` → `(u.nativeShieldValue || 0) > 0`；
- scanAriesTrample：提前返回检查与循环内 continue 同样改为 nativeShieldValue；
- 注释同步说明：自带护盾一旦破裂（=0），即使获得外来护盾也不再触发踩踏。

**验证：** 16 文件 node --check 全部通过；VM 测试 5 场景通过：①自带护盾完好（native=2）踩踏触发敌方 -3；②自带护盾破裂但有外来护盾（shieldValue=2）→ 不触发（核心修复）；③无任何护盾 → 不触发；④自带护盾+外来护盾叠加 → 仍触发；⑤scanAriesTrample 全盘扫描同样不认外来护盾。版本号升至 ?v=11.4。

---

## 2026 年 8 月 · 护援兵可进入「可与己方重合的敌方」的格子（v11.3，纠正 v11.2 方向）

**纠正：** v11.2 误将护援兵「不可与敌方重叠」理解为不能进入任何敌方格子并加了移动拦截。正确设计：可与敌方重合的单位（掠影/影舞姬/镜中人/游击兵/炸弹兵/赫尔墨斯/白羊座）**不构成重叠冲突**——护援兵应能**通过移动和瞬移**进入这类敌方的格子；普通敌方的格子仍不可进入。

**修改：**
- play/js/game-flow.js：移除 v11.2 加的护援兵移动拦截（恢复 hasNonLueyingEnemy 逻辑——可重合敌方不拦截）；
- play/js/skill-config.js teleportToGrid：hasEnemy 排除可与己方重合的敌方（护援兵可瞬移进入其格）；
- play/js/targeting.js noEnemy 过滤：同样排除可重合敌方（护援兵选格允许选这类格）。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 场景通过（护援兵移动进掠影格允许、瞬移到掠影格允许、瞬移到普通敌方格仍拒绝）。版本号升至 ?v=11.3。

---

## 2026 年 8 月 · 修复护援兵可移入有可重合敌方的格子（v11.2）

**问题：** 护援兵（不可与敌方重叠）可以通过移动进入有「可与己方重合的敌方」（掠影/影舞姬/游击兵等）的格子。

**根因：** tryMoveUnit 的敌方检查 hasNonLueyingEnemy 把「可与敌方重合的单位」（掠影等）排除在目标格敌方判定外——目标格只有这类可重合敌方时 hasNonLueyingEnemy=false，不拦截任何移动单位，护援兵因此能移入（瞬移路径 hasEnemy 无此排除、已正确拦截）。

**修复（play/js/game-flow.js tryMoveUnit）：** 护援兵特判——目标格存在任意存活敌方（含可与己方重合的敌方）时拒绝移动（提示「护援兵不可与敌方重叠」）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（护援兵移动进掠影格被拒 moved=false 位置不变；护援兵瞬移到掠影格本就被拒）。版本号升至 ?v=11.2。

---

## 2026 年 8 月 · 修复鼠疫真伤被护盾抵挡（v11.1）

**问题：** 鼠疫（真伤）被白羊座等单位的护盾吸收——真伤不应被护盾抵挡。

**根因：** 鼠疫伤害走独立的 triggerPlagueDeath 路径（不经过 applyDamageWithSource），其内部有独立的护盾吸收块（absorbUnitShield 消耗 shieldValue），**没有真伤（isUnblockable）判断**——与主伤害路径（865 行 `!isUnblockable` 无视护盾）不一致。

**修复（play/js/battle-engine.js triggerPlagueDeath）：** 移除鼠疫路径的普通护盾吸收块——鼠疫真伤直接扣血、不消耗护盾（与 applyDamageWithSource 的真伤逻辑一致；无敌/蓄势护盾/护身符等特殊防御保留）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（白羊座带 2 护盾被鼠疫感染 → 真伤直接掉血 life 2→1、护盾保持 2 不变）。版本号升至 ?v=11.1。

---

## 2026 年 8 月 · 白羊座被友方位移拒绝时走取消技能流程（v11.0）

**问题：** 对白羊座使用友方位移（牛仔拉人/歌女换位）被拒后，技能仍进入冷却/消耗（break 后 finishDeclarativeSkill 照常结算）。

**修复（play/js/skill-config.js）：** moveToGrid 与 swapPositions 中「目标为同方白羊」的拒绝分支由 break 改为 `throw SKILL_CANCELLED`——走取消技能流程：skillUsedThisTurn 恢复 false、不设置冷却、declarative 状态清理，技能保留可重选（与护援兵瞬移失败、禁卫取消禁用等一致）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（牛仔 moveToGrid 拉白羊 → 抛 SKILL_CANCELLED + 白羊未位移）。版本号升至 ?v=11.0。

---

## 2026 年 8 月 · 火神强化修正：攻击范围3 + 范围内AOE（v10.9，纠正 v10.7）

**纠正：** v10.7 将火神强化后攻击范围误改为「正前方所有格」（无限射程）。实际设计应为：**强化后攻击范围 = 正前方 3 格，且对攻击范围内所有敌人造成伤害（AOE）**。

**修改（play/js/battle-engine.js 火神强化分支）：** 距离检查恢复为正前方 1~3 格（distance<1 或 >3 拒绝）；AOE 覆盖攻击者正前方 3 格（rel 1~3）内所有敌人（可越过中间敌人）；cards.js / skill-config.js / i18n.js 描述同步为「攻击范围变为正前方3格，且普通攻击变为AOE（对攻击范围内所有敌人造成伤害）」。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（火神强化后从 (3,1) 攻击：正前方 3 格（2,1/1,1/0,1）敌人各受2法伤 3→1，范围外（row4 同列）不受伤害）。版本号升至 ?v=10.9。

---

## 2026 年 8 月 · 修复白羊座护盾不实际抵挡伤害（v10.8）

**问题：** 白羊座出场自带 2 护盾（shieldValue=2），但被攻击时护盾不抵挡伤害。

**根因：** 护盾吸收逻辑（battle-engine absorbUnitShield）只消耗 `nativeShieldValue`（自带护盾）和 `externalShieldSources`（外来护盾），且 `recalcShieldValue` 会把 `shieldValue` 重算为 `native + external`。白羊只在 placeUnit 设置了 `shieldValue: 2`（nativeShieldValue=0）——吸收时无可消耗护盾、重算后 shieldValue 归 0，护盾完全无效。

**修复（play/js/game-flow.js placeUnit）：** 白羊座自带护盾同时设置 `nativeShieldValue: 2` 与 `shieldValue: 2`——absorbUnitShield 正常消耗 nativeShieldValue，recalc 后 shieldValue 保持 2（护盾破后归 0，踩踏停止）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（白羊放置后 shieldValue/nativeShieldValue=2；受 2 物伤→自带护盾抵消 2 点不掉血、护盾归 0；再受 1 伤→护盾已破掉血 life 2→1）。版本号升至 ?v=10.8。

---

## 2026 年 8 月 · 火神描述修正 + 强化攻击范围改为正前方所有格（v10.7）

**需求：** ① 火神描述简化——强化后「普通攻击变为AOE」即可（去掉"竖排3格/前方2格"细节）；② 强化后的攻击范围**不是正前方3格，而是正前方所有格**。

**修改：**
- play/js/battle-engine.js 火神强化 AOE 分支：攻击范围无距离上限（正前方同列任意格）、去掉就近/阻挡限制（可越过中间敌人点后方目标）、AOE 覆盖**攻击者正前方所有格**（从攻击者起 rel>=1，直到棋盘边界）；日志同步；
- play/js/cards.js / skill-config.js / i18n.js：中英文描述更新为「普通攻击变为AOE，攻击范围变为正前方所有格」。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（火神强化后从 (3,1) 攻击，前方 3 格（2,1/1,1/0,1）全部命中各受2法伤 3→1；注：盾兵替伤场景同样正确——同列盾兵替伤全承受）。版本号升至 ?v=10.7。

---

## 2026 年 8 月 · 修复双鱼座下场判定延迟（v10.6）

**问题：** 双鱼座在友方被主动移除（爆牌/回手牌 popUnit）后没有立即下场，判定延迟到回合开始。

**根因：** popUnit（game-state.js）直接 splice 移除单位，**不走 removeUnit**，因此不会触发 checkPiscesLeave（只在 removeUnit/startTurn/placeUnit 调用）——友方被 popUnit 移除后双鱼要等下次回合才开始判定。

**修复：** ① popUnit 末尾补调 checkPiscesLeave（友方被主动移除后立即判定双鱼下场）；② checkPiscesLeave 移除双鱼后立即 renderUI()，消除界面视觉延迟（友方死亡/移除瞬间双鱼马上消失）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（popUnit 移除友方 → 双鱼立即下场 + renderUI 被调用）。版本号升至 ?v=10.6。

---

## 2026 年 8 月 · 白羊座位移规则：不可被友方位移、可被敌方位移（v10.5）

**需求：** 白羊座不能被任何友方位移（如牛仔拉人、歌女换位），但可以被敌方位移（如塞壬拉拽）。

**实现（play/js/skill-config.js）：** 位移类效果中，目标 t 为白羊座且施法者与其同方（友方施法）时拒绝位移：
- moveToGrid（牛仔拉人/位移友方）：t 为同方白羊 → 拒绝；
- swapPositions（歌女换位）：first 或 t 为同方白羊 → 拒绝；
- 敌方位移（pullForward 塞壬拉 / pullToCaster / pushBack 击退，目标均为敌方）不拦截——白羊可被敌方位移。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 场景通过（友方牛仔 moveToGrid 拉白羊被拒位置不变；敌方塞壬 pullForward 拉白羊成功位移）。版本号升至 ?v=10.5。

---

## 2026 年 8 月 · 第二批修复：白羊护盾丢失 + 双鱼下场时机（v10.4）

**问题：** ① 白羊座出场不自带2护盾；② 双鱼座友方死亡后没有立即下场（仅回合开始检查）。

**根因与修复：**
- ① game-flow.js placeUnit 的 newUnit 对象里 shieldValue 出现两次（前面设白羊2、后面统一 shieldValue: 0 覆盖）——JS 对象重复键后者胜，白羊恒为0护盾。修复：删除重复键，白羊判断合并到最终 shieldValue 字段；
- ② 双鱼下场只挂在 startTurn。修复：新增 checkPiscesLeave()（检查所有双鱼座，无其他友方（不含双鱼）则移除），调用点 = startTurn（兜底）+ placeUnit 放置后（只放双鱼时立即下场）+ removeUnit 友方死亡后（battle-engine 末尾，立即下场）。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 场景通过（白羊 placeUnit 后 shieldValue=2；双鱼友方死亡瞬间下场；双鱼有友方时不下场）。版本号升至 ?v=10.4。

---

## 2026 年 8 月 · 新卡（3级·第二批3张）：白羊座/狮子座/双鱼座 + 赫尔墨斯刷新修正（v10.3）

**新卡（全部3级；第二批）：**
- 白羊座（2费2血0物伤）：可与敌方重合（放置/移动列表）；出场自带2点护盾（placeUnit shieldValue=2）；带自带护盾时重合（白羊移入敌方格/敌方移入白羊格/位移/滑步）→ 该格敌方各受3物伤（triggerAriesTrample/scanAriesTrample，护盾不消耗）；只能正常移动1次（不受移速加成，tryMoveUnit 白羊分支 moved=true）；
- 狮子座（2费3血2法伤）：可自由移动（任意方向，加入自由移动列表）；主动技能「吸移动」——选择场上1~3个仍有移动次数的友方（multi+confirmButton），消耗其全部剩余移动次数并各+1至自身（每回合限用一次，skill-config leoAbsorbMove）；
- 双鱼座（1费2血1法伤）：自由移动；无法被伤害命中（applyDamageWithSource 双鱼座免疫）和控制命中（isControlImmune）；场上无其他友方（不含其他双鱼座）时下场（startTurn 检查移除）；固定伤害1（performAttack 跳过增伤）；不能穿戴装备（equipUnit 拦截）。

**赫尔墨斯刷新修正：** 被标记目标死亡 → 攻击次数与移动次数**恢复为1**（初始值，不叠加），仍每回合上限2次。

**验证：** 17 文件 node --check 全部通过；VM 测试 5 场景通过（白羊踩踏敌方4→1+移动1次结束、狮子吸移动自身1→3友方清零、双鱼伤害免疫、双鱼无友方下场、赫尔墨斯恢复为1）。版本号升至 ?v=10.3。

---

## 2026 年 8 月 · 修复天秤座射程3时中线无法攻击本体（v10.2）

**问题：** 天秤座动态射程为 3（我方单位少）时，在中线（row 2）点击敌方城池格无法攻击本体。

**根因：** canAttackBase 仍用静态 attacker.range（天秤座基础 2），射程 3 时中线到本体距离 2 在射程内，但静态 range=2 只允许站在 row≤1 攻击本体（蓝方），中线被误判不可攻击。

**修复（play/js/battle-engine.js canAttackBase）：** 天秤座在攻击本体检查时也使用动态射程 getTianchengRange（targetRow 计算与近战/远程阻挡判断同步用动态值）。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 场景通过（天秤中线+射程3→canAttackBase=true；天秤射程1（我方多）→false）。版本号升至 ?v=10.2。

---

## 2026 年 8 月 · 第一批修正：巨蟹首次不减伤 + 水瓶改横行AOE（v10.1）

**修正：**
- 巨蟹座：**首次被某单位攻击时只记录不减伤**（实受全额），该攻击者之后每次对巨蟹伤害-1（applyDamageWithSource cancerHaters：首次记录、后续减伤）；
- 水瓶座：改为**对前一横行（3格）所有敌方造成伤害并沉默**（AOE）——点前一横行任一敌方触发，该行全部敌方各受伤害且 aquariusSkillBlocked（下回合不能使用技能）。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 场景通过（巨蟹首次受2实受2、二次受2减1实受1；水瓶前一横行 3 敌方全部受伤2→1且全部沉默标记）。版本号升至 ?v=10.1。

---

## 2026 年 8 月 · 新卡（3级·第一批4张）：摩羯座/天秤座/水瓶座/巨蟹座（v10.0）

**新卡（用户设计，全部3级；按难度分批，本批为简单被动类）：**
- 摩羯座（2费3血1物伤）被动：移动到有友方的格子时不消耗移动次数（tryMoveUnit）；
- 天秤座（1费3血1法伤）被动：攻击范围正前方2格，我方单位多于敌方→-1、少于→+1（getTianchengRange 动态射程，performAttack 生效）；
- 水瓶座（1费2血1法伤）被动：攻击范围为正前方一整行（3格）；被攻击的敌方下回合不能使用技能（performAttack 水瓶分支 + checkSkillPrerequisites + startTurn 标记转换）；
- 巨蟹座（2费4血1法伤）被动：被某单位攻击后，该单位以后对巨蟹的伤害-1（applyDamageWithSource 记录 cancerHaters，每个攻击者各-1、同一单位不叠加）。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 场景通过（摩羯移入友方格 movesLeft 1→1；天秤我方单位少 range=3 可攻击距离3；水瓶横行攻击+封锁标记；巨蟹两次2伤各减1不叠加 life 4→2）。版本号升至 ?v=10.0（后续批次继续递增）。

---

## 2026 年 8 月 · 新卡：皇后（v9.9）

**新卡（用户设计，2级1费2血0物伤）：**
- 被动「重叠上限+1」：皇后在场时，我方每格友方重叠上限 +1（2 → 3）；皇后死亡后，已超限重叠的友方**保持不强制分开**（直到自然分开），之后新放置/移动仍受原上限（2）约束。

**实现：**
- play/js/cards.js：新增 huanghou 卡；
- play/js/game-state.js：canAddUnit 加入皇后检查——我方皇后存活（u.side === side && cardName === "皇后" && life > 0）时容量上限 3，否则 2（皇后死亡后立即恢复 2，但已超限格不做任何清理，天然保持）；
- play/js/ai.js：放置评分 +13；play/js/i18n.js：英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 场景通过（皇后在场 2 友方格 canAddUnit=true（上限3）、皇后死亡后恢复 false（上限2）、皇后死亡后超限格 3 友方保持、无皇后方仍上限2）。版本号升至 ?v=9.9。

---

## 2026 年 8 月 · 修复赫尔墨斯直接击杀不触发刷新/换位（v9.8）

**问题：** 单位被赫尔墨斯**直接击杀**（普攻 2 法伤打死）时不触发次数刷新——标记逻辑在伤害结算后且要求目标存活（life>0），目标已死导致标记未打上，死亡结算读不到标记。

**修复（play/js/battle-engine.js performAttack）：** 赫尔墨斯的标记**提前到伤害结算前**打上（只要发起攻击就标记，即使目标被直接击杀标记也生效）——死亡结算据此触发刷新；换位弹窗仍仅当**攻击未击杀目标**（目标存活）且满足城池条件时弹出（目标已死无法换位，合理）。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 场景通过（直接击杀 2 血目标→标记生效+死亡结算刷新（攻击次数消耗后+1恢复、移动+1、刷新计数1）；未击杀 4 血目标→标记+换位弹窗+位置互换正常）。版本号升至 ?v=9.8。

---

## 2026 年 8 月 · 新卡：赫尔墨斯（v9.7）

**新卡（用户设计，2级2费3血2法伤）：**
- 被动「重合+标记换位」：可与敌方单位共存一格（放置/移动均可）；攻击敌方时将其标记（标记仅存在于本回合）；若自己不在我方城池且敌方不在敌方城池，可主动选择是否互换位置；若本回合被标记敌方死亡（任意方式），本回合自己的攻击次数与移动次数各+1（每回合上限刷新2次）。

**实现（按用户确认：攻击后立即弹窗、双方都不在各自城池行才可换、任意方式死亡都刷新、各+1次）：**
- play/js/cards.js：新增 hermes 卡（可与敌方重合，加入 game-flow/ai 放置/移动列表）；
- play/js/battle-engine.js：performAttack 默认普攻路径——攻击命中后标记（hermesMarkedBy，仅本回合）；满足条件（赫尔墨斯不在我方城池行且目标不在敌方城池行）时 showConfirm 弹窗「是否互换位置」，确认则互换并 scanMinesTrigger 检查雷格；
- play/js/battle-engine.js：死亡结算——被标记敌方死亡（任意来源）→ 赫尔墨斯 attacksLeftThisTurn+1、movesLeftThisTurn+1、moved=false（可再移动），hermesRefreshCount 上限 2；
- play/js/game-flow.js：startTurn 清除本回合标记（hermesMarkedBy=null）+ 重置 hermesRefreshCount=0；
- play/js/ai.js：放置评分 +14；play/js/i18n.js：英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 场景通过（卡定义；攻击命中→标记+弹窗确认→换位；被标记敌方任意方式死亡→攻击/移动次数各+1；刷新上限2次后不再刷）。版本号升至 ?v=9.7。

---

## 2026 年 8 月 · 雷兵：位移进入雷格触发改为通用扫描（修复突刺等遗漏，v9.6）

**问题：** 部分位移进入埋雷格不会触发雷（如标枪手突刺等未显式接入的位移路径）。

**修复（改为通用检查——雷格上有敌方就触发）：**
- play/js/game-state.js：新增 `scanMinesTrigger()`——遍历所有已埋雷格，只要雷格上存在敌方（对雷方）就触发（该格所有敌方各受4物伤、雷消失、击杀归雷兵）；
- play/js/skill-config.js：`resolveSkillEffects / resolveSkillEffectsMulti / resolveSkillEffectsGrid` 三个效果链结束后统一调用 `scanMinesTrigger()`——覆盖所有技能效果产生的位移（突刺、以及任何未显式调用的入口）；
- play/js/game-flow.js：startTurn 末尾兜底调用（敌方若停在雷格上未被触发，回合开始补触发）；
- 原 tryMoveUnit/滑步/位移效果的 `triggerMinesAt` 保留（立即触发，scanMinesTrigger 兜底不重复——雷已消失）。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 场景通过（scanMinesTrigger 通用扫描直接触发；标枪手突刺位移进雷格→效果链结束后触发，标枪手受4物伤死亡、雷消失）。版本号升至 ?v=9.6。

---

## 2026 年 8 月 · 雷兵修复：城池埋雷防御 + 雷阵营标识 + 技能计数显示（v9.5）

**问题：** ① 可在（我方）城池行埋雷；② 已埋雷格子无标识（或未区分阵营）；③ 技能按钮未显示埋雷次数。

**修复：**
- play/js/skill-config.js：minePlant 效果加防御性检查——目标格为我方城池行 / 已埋雷格 / 其他雷兵待埋格时拒绝（正常路径已由 mineSpot 过滤拦截，此为兜底）；
- play/js/ui.js：renderUI 雷显示按阵营区分底色——蓝方雷=蓝底（rgba(70,120,220)）、红方雷=红底（rgba(200,60,40)），均显示 💣；待埋雷 ⚠️ 橙底不变；
- play/js/skill-config.js + game-flow.js：minePlant 定义加 useCountField: "mineCount"/useCountMax: 3 → 技能按钮自动显示「💣 埋雷 (0/3)」；计数改由 finishDeclarativeSkill 在选雷时 +1（选雷即占用一次机会，埋成/直接引爆都算），移除 startTurn 里的重复 +1（避免双计）。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 场景通过（按钮初始 (0/3)、选雷后 (1/3)、效果层城池防御拒绝、埋好后 mineCount 不双计且雷正常落格）。版本号升至 ?v=9.5。

---

## 2026 年 8 月 · 新卡：雷兵（v9.4）

**新卡（用户设计，2级2费5血0物伤）：**
- 主动技能「埋雷」：本回合选择周围（所在格及周围八格）一格埋雷（不能为我方城池或已埋雷的格子），下个我方回合埋好（埋好雷的回合不能再次选择格子）；仅限3次。敌方走入（含位移进入）埋有我方雷的格子，该格内所有敌方受到4点物伤；若埋好时该格已有敌方则直接触发。

**实现：**
- play/js/cards.js：新增 leibing 卡（skill: minePlant）；
- play/js/skill-config.js：minePlant 技能定义（gridFilter: mineSpot，preCheck 检查定身/埋好回合禁选/3次上限/待埋中）+ 效果（记录 caster.minePending）；
- play/js/game-flow.js：startTurn 处理待埋雷——格内有敌方直接引爆（该格敌方各4物伤，不落雷），无敌方则落雷（gameState.mineCells）；mineCount+1（直接引爆也算一次）、埋好回合 mineJustPlanted=true 禁选；tryMoveUnit 移动后触发踩雷（triggerMinesAt）；
- play/js/game-state.js：mineCells 初始化 + triggerMinesAt（单位移动/位移进入雷格 → 该格所有敌方各受4物伤、雷消失、击杀归雷兵）；decks.js resetGame 补 mineCells；
- play/js/targeting.js：mineSpot 过滤（3×3、非我方城池行、非已埋雷格、非待埋雷格）；影舞姬滑步后触发踩雷；
- play/js/skill-config.js：位移类效果（shadowKick/guerrillaRush/teleportToGrid/teleportToTarget/pullForward/pullToCaster/moveToGrid/swapPositions）位移后触发踩雷；
- play/js/ui.js：renderUI 显示已埋雷（💣 红底）与待埋雷（⚠️ 橙底）；
- play/js/ai.js：埋雷评估（优先敌方前锋前方格）+ aiSelectGridCell mineSpot 选格 + 放置评分 +13；
- play/js/i18n.js：英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 6 场景通过（选雷→下回合埋好+计数+禁选、埋好回合 preCheck 禁选、敌方走入踩雷 4物伤+雷消失+击杀归雷兵、埋好时格内有敌方直接引爆不落雷、埋满3颗 preCheck 拒绝、我方城池埋雷被拒）。版本号升至 ?v=9.4。

---

## 2026 年 8 月 · 修复不死鸟回血未被凝血之刃阻止（v9.3）

**现象：** 不死鸟被凝血之刃（禁疗）命中后，回合开始仍能浴火重生回血。

**根因：** 凝血之刃普攻命中后给目标置 `noHeal = true`（battle-engine.js），游戏内所有回血点（号角/治疗/吸血等）都检查 `!u.noHeal`——唯独 v9.2 新增的不死鸟回合开始被动漏掉了该检查。

**修复（play/js/game-flow.js startTurn 不死鸟被动）：** 回血前检查 `u.noHeal`（凝血之刃禁疗）/ 麻木者——禁疗时跳过加血并提示「🩸 被凝血之刃禁疗，浴火重生无效」（日志+toast）。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 场景通过（禁疗 5 血不加、正常 5 血 +1→6、禁疗 4 血同样被拦）。版本号升至 ?v=9.3。

---

## 2026 年 8 月 · 新卡：不死鸟（v9.2）

**新卡（用户设计，1级3费8血1法伤）：**
- 被动「浴火重生」：每个**我方**回合开始时 +1 生命；若**当前生命 ≤4** 则 +2 生命（不超最大生命，满血不加）。

**实现：**
- play/js/cards.js：新增 businiao 卡（grade 1，cost 3，life 8，1法伤，无主动技能）；
- play/js/game-flow.js（startTurn）：新增不死鸟被动——仅本方回合（u.side === side）触发，当前生命 ≤4 加 2 否则加 1，Math.min 封顶 maxLife（满血跳过），日志/toast/飘字；
- play/js/ai.js：放置评分 +14（残血加速恢复的耐久单位）；
- play/js/i18n.js：CARD_DETAILS_EN 英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 5 场景通过（6血+1→7、4血+2→6、8血满不加、7血+1→8封顶、红方回合蓝方不死鸟不加血）。版本号升至 ?v=9.2。

---

## 2026 年 8 月 · 修复炸弹兵自爆移除单位延迟（v9.1）

**现象：** 炸弹兵使用自爆后，棋盘上的炸弹兵没有立即消失，要等下一次交互才移除（移除有延迟）。

**根因：** 自爆效果内 removeUnit 已立即移除单位（splice 无延迟），但技能按钮 onClick 调用 useSelectedUnitSkill 后无 renderUI；且 startDeclarativeSkill 在「立即执行」分支检测到施法者已被移除（!gameState.units.includes(unit)）提前 return，跳过了 finishDeclarativeSkill 里的 renderUI——界面残留炸弹兵直到下一次渲染。

**修复（play/js/skill-config.js bomberSelfDestruct 效果）：** 自爆移除自身后立即调用 renderUI()，保证棋盘立即刷新（单位瞬间消失，无延迟残留）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（hook renderUI 计数：自爆后 renderUI 被调用 1 次且 units 中炸弹兵已移除；3×3 伤害正常）。版本号升至 ?v=9.1。

---

## 2026 年 8 月 · 新卡：炸弹兵（v9.0）

**新卡（用户设计，2级2费2血0物伤）：**
- 被动「重合」：可与敌方单位共存一格（放置/移动均可）；
- 主动技能「自爆」：对自身所在格及周围八格（3×3 九宫格，切比雪夫距离≤1，含斜角/含重合敌方）内所有敌方造成4点物理伤害，随后自身死亡；可空爆（范围内无敌方也能引爆，用于腾格子/自杀）。

**实现：**
- play/js/cards.js：新增 zhadanbing 卡（skill: bomberSelfDestruct，dmgValue 0）；
- play/js/skill-config.js：bomberSelfDestruct 技能定义（targetType self，无选格立即执行，cooldown 0）+ applyEffect case（3×3 内敌方各受4物伤 → removeUnit 自身死亡）；
- play/js/game-flow.js + ai.js：可与敌方重合（放置 canPlaceOnEnemy / 移动 hasNonLueyingEnemy 列表加"炸弹兵"）；
- play/js/ai.js：aiEvaluateSkill 自爆评估（3×3 内敌方越多/可击杀价值越高，无敌人不自爆）+ 放置评分 +12；
- play/js/i18n.js：CARD_DETAILS_EN 英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 5 场景通过（卡定义、技能定义、自爆 3×3 敌方各-4+范围外/友方不受+自身死亡、空爆仍死亡、移动进敌方格可重合）。版本号升至 ?v=9.0。

---

## 2026 年 8 月 · 游击兵突袭位移规则修正：落点距离 1 或 3 + 深绿色高亮可达格（v8.9）

**需求：** 位移三格不一定是向一个方向直走 3 格——允许折返（如「前后前」落在原本位置前面 1 格）。原实现仅允许曼哈顿距离恰好=3，排除了折返落点。

**修正（play/js/network 相关文件）：**
- play/js/targeting.js（handleDeclarativeGrid guerrillaDist3）：落点距离条件 `≠3` → `≠1 且 ≠3`（3 步可折返，净位移只能是奇数 1 或 3）；
- play/js/skill-config.js（guerrillaRush 效果）：距离检查同步为 1 或 3；描述更新为「位移3格（可折返，如'前后前'）……落点为距离1或3的任意格」；
- play/js/ui.js（renderUI）：新增游击兵突袭可达格**深绿色高亮**（rgba(0,128,0,0.40)，距离 1 或 3 的格）——与旋风踢紫色高亮并列；
- play/js/cards.js + i18n.js：中英文描述同步；
- play/js/ai.js：aiSelectGridCell 与 aiEvaluateSkill 的距离条件同步为 1 或 3。

**验证：** 17 文件 node --check 全部通过；VM 测试 5 场景通过（折返落点距离1：从(3,1)位移到(2,1)成功且终点敌方-1物伤；距离3落点正常；距离2被拒；敌方城池行被拒；AI 选格返回距离1或3的格）。版本号升至 ?v=8.9。

---

## 2026 年 8 月 · 新卡：游击兵（v8.8）

**新卡（用户设计，2级2费3血1物伤）：**
- 被动「重合+击杀刷新」：可与敌方单位共存一格（放置/移动均可）；造成击杀（普攻或技能）刷新本回合技能次数（不设上限，任意击杀都刷新）；
- 主动技能「突袭」：自由位移恰好3格（曼哈顿距离=3，跳格直达、可与敌方重合、不可入敌方城池）并对终点格内所有敌方造成1点物理伤害；使用后仍可普攻，但本回合不能再移动。

**实现：**
- play/js/cards.js：新增 youjibing 卡（skill: guerrillaRush）；
- play/js/skill-config.js：guerrillaRush 技能定义（gridFilter: guerrillaDist3，cooldown 0）+ applyEffect case（位移 + 终点格敌方-1物伤，moved=true/movesLeftThisTurn=0）；
- play/js/targeting.js：handleDeclarativeGrid 新增 guerrillaDist3 过滤（曼哈顿距离=3 + 非敌方城池行）；
- play/js/battle-engine.js：applyDamageWithSource 击杀分支——击杀者（source）是游击兵时 skillUsedThisTurn=false（击杀刷新）；
- play/js/game-flow.js：放置（canPlaceOnEnemy）与移动（hasNonLueyingEnemy/自身可进入）列表加入"游击兵"（可与敌方重合）；
- play/js/ai.js：canPlaceOnEnemy 加游击兵、aiSelectGridCell 加 guerrillaRush 选格（距离3且有敌人的格，敌人多/可击杀优先）、aiEvaluateSkill 加技能评估、放置评分 +14；
- play/js/i18n.js：CARD_DETAILS_EN 英文描述。

**验证：** 17 文件 node --check 全部通过；VM 测试 7 场景通过（卡定义、技能定义、位移3格+终点物伤+移动消耗+attacksLeft保留、非3格拒绝、敌方城池行拒绝、击杀刷新 skillUsedThisTurn=false、AI 选格返回距离3有敌人格）。版本号升至 ?v=8.8。

---

## 2026 年 8 月 · 修复联机创建房间 404（PeerJS path 路径重复，v8.6）

**现象：** 创建房间时控制台出现 `GET https://darkagesaga.com/peerjs/peerjs/id` 404。

**根因：** 分析 PeerJS 1.5.4 客户端源码：请求 URL = `scheme://host:port{path}{key}/...`（key 默认 'peerjs'；WS 为 `{path}peerjs?key=`）。v8.5 前端配置 `path:'/peerjs'` → 客户端请求 `/peerjs/peerjs/id`（path 与 key 拼接重复）；而 `path:''`（空串）会产生无效 URL（`host:portpeerjs` 缺斜杠，WebSocket 无法解析）。正确值应为 `path:'/'`（默认）——请求 `/peerjs/id`、`/peerjs?key=`，与服务器挂载路径一致。

**修复：**
- play/js/network.js：PEERJS_SERVER_PATH `'/peerjs'` → `'/'`（peerJSOptions path 同步）；注释说明 URL 构造规则与三种取值（/peerjs 重复、'' 无效、'/' 正确）；
- server/deploy_peerjs_server.sh：systemd ExecStart `--path /peerjs` → `--path /`（默认挂载，服务器 WS 端点 = /peerjs）；nginx_peerjs_wss.conf 保持不变（location /peerjs 原样反代，proxy_pass 不带尾部斜杠）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（peerJSOptions 返回 path='/'；按源码公式模拟：WS `wss://darkagesaga.com:443/peerjs?key=peerjs`、REST `https://darkagesaga.com:443/peerjs/id`——路径无重复无 404；对比 path='/peerjs' 得到 `/peerjs/peerjs/id` 即原 404 路径）。版本号升至 ?v=8.6。

**服务器操作：** 重启 peerjs-server 使 --path / 生效：`systemctl restart peerjs-server`；nginx 无需改动（已按 nginx_peerjs_wss.conf 反代 /peerjs）。

---

## 2026 年 8 月 · 修复 HTTPS 下联机创建房间失败（v8.5）

**需求：** HTTPS 页面下联机创建房间失败——PeerJS 客户端尝试连接 ws://203.0.113.10:9000，被浏览器按非安全 WebSocket 拦截（混合内容/连接错误）。

**修复（play/js/network.js）：**
- PeerJS 信令改经 Nginx 反代 WSS 访问：host='darkagesaga.com'、port=443、path='/peerjs'、secure=true（wss://darkagesaga.com/peerjs → nginx → ws://127.0.0.1:9000/peerjs），不再使用 203.0.113.10:9000；
- 常量区更新（PEERJS_SERVER_HOST/PORT/PATH/SECURE），ICE 配置保留（STUN/TURN 走 WebRTC 层，非页面混合内容范畴）；
- 增强主机/客机 peer.on('error')：console.error('[PeerJS Error]', type, message) + showToast 展示联机失败原因，便于排查。

**服务器端配套（需在阿里云 ECS 执行）：**
- server/nginx_peerjs_wss.conf：HTTPS server 块加 /peerjs 反代（proxy_pass ws://127.0.0.1:9000 + WebSocket Upgrade 头 + 300s 超时）；
- server/deploy_peerjs_server.sh：systemd ExecStart 加 --path /peerjs（与客户端 path 匹配）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（peerJSOptions 返回 host=darkagesaga.com/port=443/path=/peerjs/secure=true；mock Peer 捕获主机 new Peer 构造参数为域名配置；触发 error handler 输出 console.error('[PeerJS Error]', type, message)）。版本号升至 ?v=8.5。

---

## 2026 年 8 月 · 修复 HTTPS + 域名切换后 API 请求被阻止（v8.4）

**需求：** 部署 SSL 证书并强制 HTTPS 后，所有 API 请求（登录/注册/排行榜/提交分数/管理面板）失败——浏览器阻止 HTTPS 页面请求 HTTP 资源（混合内容 Mixed Content）。

**根因：** 前端多个 JS 文件硬编码 `http://203.0.113.10/api/...` 作为请求地址，HTTPS 页面下被浏览器拦截。

**修复（改用相对路径 /api/，不依赖域名）：**
- play/js/dev-auth.js：DEV_API_BASE `http://203.0.113.10/api` → `/api`；
- play/js/ui-overlay.js：ADMIN_API_BASE、PLAYER_API_BASE → `/api`；硬编码 fetch 的 get_rankings2.php / admin_delete.php / save_score.php → `/api/...`；相关注释同步更新；
- play/js/network.js：PeerJS `PEERJS_SERVER_SECURE` 改为跟随页面协议（https 页面 → true 走 wss，需服务器 nginx 反代 WSS 443→9000 或给 peerjs-server 配 TLS；http 页面 → false 走 ws）——避免 HTTPS 下 ws:// 信令也被混合内容拦截。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（三个 API_BASE 常量均为 /api；mock fetch 捕获排行榜/管理/玩家/删除记录请求 URL 全部以 /api/ 开头；https 页面下 peerJSOptions().secure=true）。版本号升至 ?v=8.4。

**注意：** ① 相对路径要求 api/ 目录与游戏部署在同一域名根目录下（https://<域名>/api/...）；② 本地 file:// 直接打开时相对路径无法请求 API（需通过 http/https 部署访问或本地起服务器）；③ 服务器端需确保 peerjs-server 有 WSS（nginx 反代 443→9000 或 TLS），否则 HTTPS 页面联机信令连不上。

---

## 2026 年 8 月 · 落地页底部悬挂 ICP 备案信息

**修改（根目录 index.html，非游戏 play/）：** 页面底部 footer 增加备案信息「湘ICP备2026036358号-1」，链接到工信部备案查询官网 https://beian.miit.gov.cn/（新窗口打开）；新增 .footer a 样式（继承底色、去下划线、hover 加下划线）。不影响游戏版本号（play/index.html ?v= 不变，仍为 v8.3）。

---

## 2026 年 8 月 · 远程联机改自建 PeerJS 信令服务器（v8.3）

**需求：** PeerJS 官方免费云 PeerServer 已停止服务，跨网络（不同省份 / Wi-Fi↔4G）无法建立 P2P 连接；改用阿里云 203.0.113.10 自建 peerjs-server 作信令服务器，并配 coturn 作 STUN/TURN 中继。

**修改（play/js/network.js）：**
- 新增 PEERJS_SERVER_HOST/PORT/SECURE + PEERJS_ICE_CONFIG 配置常量与 peerJSOptions()；
- 主机创建房间（new Peer(peerId, peerJSOptions())）与客机加入房间（new Peer(peerJSOptions())）均指向自建服务器：host=203.0.113.10, port=9000, path=/, secure=false（当前 http 部署走 ws；https/WSS 部署需改 true）；
- ICE 配置自建 STUN/TURN：stun:203.0.113.10:3478 + turn:203.0.113.10:3478（账号密码见部署配置，公开版已移除）。

**服务器端（需用户在阿里云 ECS 执行，本机无 SSH 通道）：**
- server/deploy_peerjs_server.sh：安装 Node.js + npm -g peerjs-server，注册 systemd 服务（9000 端口，开机自启/崩溃重启）；
- server/deploy_coturn.sh：安装 coturn，配置 STUN/TURN（3478，external-ip=公网 IP，user=<你的TURN用户名>:<你的TURN密码>，中继端口池 49152-65535）；
- 阿里云安全组放行：9000/TCP（信令 WS）、3478/TCP+UDP、49152-65535/UDP（TURN 中继池）、443/TCP（可选 HTTPS/WSS）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（peerJSOptions 返回 host/port/path/secure/iceServers 正确；mock Peer 捕获主机与客机 new Peer 的构造参数均为自建服务器配置）。版本号升至 ?v=8.3。

---

## 2026 年 8 月 · 图鉴简介去重：护援兵不再显示"瞬移+护盾·瞬移+护盾"（v8.2）

**需求：** 护援兵图鉴（卡牌详情）简介重复显示「瞬移+护盾ㆍ瞬移+护盾」，应只显示一次「瞬移+护盾」。

**根因：** 图鉴简介（ui-overlay.js showPokedexDetail）把 passive 与 skillDesc 用「 · 」拼接显示（中文 264 行 / 英文 236 行）；护援兵的 passive 与 skillDesc 相同（均为「瞬移+护盾」/「Teleport + Shield」），导致重复。

**修复（play/js/ui-overlay.js）：** 中文、英文两处简介片段拼接改为 Set 保序去重——passive 与 skillDesc 相同时只保留一个；其他卡（passive 与 skillDesc 不同）显示不受影响。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（中文简介片段去重为 ["瞬移+护盾"]、英文去重为 ["Teleport + Shield"]、实际调用 showPokedexDetail 渲染出的简介文本为「瞬移+护盾」无重复）。版本号升至 ?v=8.2。

---

## 2026 年 8 月 · 护援兵瞬移失败不进入冷却（v8.1）

**需求：** 护援兵因目标格己方已满（或其他非法目标格）无法瞬移时，技能不应进入冷却——失败仅提示，技能保留可重选或取消。

**根因：** 护援兵瞬移的容量检查（v7.9 加入）位于 teleportToGrid 效果内部，失败仅 break 跳过该效果；但 handleDeclarativeGrid（targeting.js）在效果结算后无条件调用 finishDeclarativeSkill → skillCooldown=4。且格子前置过滤（gridFilter "noEnemy"）只拦敌方单位，不拦「己方已满」与「敌方城池行」，玩家点到这些格都会进结算并吃冷却。

**修复：**
- play/js/targeting.js handleDeclarativeGrid：对含 teleportToGrid 效果的技能（护援兵）新增目标格前置合法性检查（敌方城池行 / 除自身外己方已满 ≥2）——失败 return，不进入结算（不调用 finishDeclarativeSkill → 不冷却），技能状态保留可重选或取消；
- play/js/skill-config.js teleportToGrid：容量检查改为「除自身外己方 ≥2 才拦截」——护援兵原地使用（自身已在目标格，只给同格友方和自己加盾）允许，不再被 canAddUnit（含自身计数）误拦。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 场景通过（① 选已满格：不冷却、不瞬移、awaitingSkillTarget 保留可重选；② 选敌方城池行：不冷却；③ 原地使用同格 1 友方：允许原地加盾 +2（护援兵自身+反击兵各 +2）且正常冷却；④ 选合法空格：正常瞬移 + 冷却 4）。版本号升至 ?v=8.1。

---

## 2026 年 8 月 · 修复人机对战 AI 回合无法正常启动（v8.0）

**现象：** 人机对战切到 AI 回合时界面无「🤖思考中...」提示，且玩家可以自由操作 AI 方的单位（回合疑似卡在 AI 侧）。

**根因：** ① aiTakeTurn（ai.js）的「大师策略初始化 + 首次 renderUI」在 try 块之外——这些代码抛错会直接冒泡到 game-flow.js startTurn 的 setTimeout catch，导致 aiActing 被重置为 false 而回合仍停在 AI 侧（玩家可操作 AI 单位、界面无思考中）；② aiTakeTurn catch 的兜底条件 `!aiActing` 永假——AI 回合执行期间 aiActing 恒为 true，异常时兜底 endTurn 从不触发，回合永久卡在 AI 侧；③ startTurn 设置 aiActing=true 后没有立即 renderUI——900ms 延迟窗口（含 AI 内部首帧渲染前）界面无任何 AI 提示。

**修复：**
- play/js/ai.js aiTakeTurn：整个 AI 回合（大师策略、首次 renderUI、行动、结束）全部纳入 try，任何异常都进入兜底强制切回合；
- play/js/ai.js aiTakeTurn catch 兜底：去掉永假的 `!aiActing` 条件，`gameState.turn === aiSide`（回合仍在 AI 侧）即强制 endTurn 切回玩家；兜底仍失败再强制 `gameState.turn = 1 - aiSide` 切回合；
- play/js/game-flow.js startTurn：AI 回合启动时 `aiActing = true` 后立即 `renderUI()`——切到 AI 回合的瞬间界面即显示「🤖思考中...」（覆盖 900ms 延迟窗口）。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 场景通过（① 正常 AI 回合：endTurn 后立即 aiActing=true，renderUI 携带思考中状态；② 注入 AI 内部异常：回合被强制切回玩家、不再卡在 AI 侧、玩家无法操作 AI 单位；③ AI 蓝方先手：开局即 aiActing=true 思考中立即显示，注入异常同样强制切回）。版本号升至 ?v=8.0。

---

## 2026 年 8 月 · 护援兵改为占用友方重叠上限（v7.9）

**需求：** 护援兵不再「不占位置」，改为占用友方重叠上限（与其他单位一样受每格 2 个单位上限约束）。

**修改：**
- play/js/game-state.js：unitNonOccupying 移除护援兵（仅镜中人/镜像不占位），canAddUnit 计数时护援兵计入；
- play/js/game-flow.js：tryMoveUnit 移动、placeUnit 放置的护援兵「可超限」特判移除；
- play/js/skill-config.js：teleportToGrid（护援兵瞬移）加 canAddUnit 容量检查——目标格已满不可瞬移（原为不占位可任意瞬移）；
- play/js/ai.js：放置（569）、瞬移选格（2034）、combo 放置（2358/2376）的护援兵超限特判移除；
- play/js/cards.js + i18n.js：被动/描述同步更新（占用位置、瞬移目标格须有友方空位）。

**验证：** 17 文件 node --check 全部通过；VM 测试 4 项断言全部通过（护援兵计入占用计数、已满格无法移入、瞬移目标已满被拒、瞬移至空格成功）。版本号升至 ?v=7.9。

---

## 2026 年 8 月 · 人机模式猎人亡语选择权归属 AI（v7.8）

**需求：** 人机模式下，AI 方猎人的亡语（死后选择本路一个敌人秒杀或放弃）不应弹窗给玩家决定，选择权应交给人机自己。

**根因：** hunterExecute（battle-engine.js）调用 showSelect 时固定 `forceShow: true` 强制向人类弹窗；且 showSelectLocal 的 AI 自动选择仅看 `aiActing`——玩家回合击杀 AI 猎手时 `aiActing=false`，即使去掉 forceShow 也仍会弹窗给玩家。

**修复：** ① showSelectLocal（game-flow.js）新增 `opts.aiSideForce`：指定决策方为 AI 时（即使 `aiActing=false`，如玩家回合击杀 AI 单位触发的亡语）也走 AI 自动选择；② hunterExecute 判定猎手归属——猎手属于 AI 方时 `aiSideForce: true`（AI 自动选，不弹窗），猎手属于玩家方时 `forceShow: true`（AI 回合击杀玩家猎手也弹窗给玩家决策）。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 项断言全部通过（AI 猎手玩家回合击杀→AI 自动秒杀威胁最高目标弩手、玩家猎手 AI 回合击杀→forceShow 弹窗）。版本号升至 ?v=7.8。

---

## 2026 年 8 月 · 大力士普攻伤害提升至 2 物伤（v7.7）

**需求：** 大力士的普攻伤害由 1 物伤改为 2 物伤。

**修改（play/js/cards.js）：** hercules 卡 dmgValue 1→2（performHerculesAttack 直接用 attacker.dmgValue，无需改攻击逻辑；AI 评估读卡面数值同步生效）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（大力士攻击骑士造成 2 物伤：4 血→2 血，攻击次数正常消耗）。版本号升至 ?v=7.7。

---

## 2026 年 8 月 · 蓄力攻击豁免致盲（v7.6）

**需求：** 弩手、斧兵、双剑、重斧兵的蓄力攻击是普通攻击设计（与弱化豁免 isChargeTriggerUnit 理念一致），不应被致盲（技能失效）拦截。

**修复（play/js/skill-charge.js）：** 移除 autoChargeAttack（斧兵/弩手）、autoSuperChargeAttack（重斧兵）、autoDualswordCharge（双剑）三处的 `attacker.eagleEyeTurns > 0 → 蓄力失效` 拦截；被致盲时这些单位仍可正常蓄力攻击（蓄力释放走 performAttack 普通攻击路径，不受致盲影响）。

**验证：** 17 文件 node --check 全部通过；VM 测试通过（被致盲 eagleEyeTurns=2 的弩手 autoChargeAttack 返回 true，isCharging=true 正常锁定目标蓄力）。版本号升至 ?v=7.6。

---

## 2026 年 8 月 · 修复致盲/弱化效果日志显示字段名（v7.5）

**现象：** 鹰眼使用致盲、弱化师使用弱化时，日志显示「骑士 被施加eagleEyeTurns」「骑士 被施加weakenedTurns」等英文字段名，而非中文「被施加致盲/弱化」。

**根因：** skill-config.js 的 debuff 效果（case "debuff"）日志直接拼接效果字段名 `${effect.debuff}`（= "eagleEyeTurns"/"weakenedTurns"），未映射为可读的中文/英文名称。

**修复（play/js/skill-config.js debuff case）：** 新增 DEBUFF_LABELS 映射表（weakenedTurns→弱化/weakened、eagleEyeTurns→致盲/blinded），日志改用映射后的名称，未映射字段回退为原字段名。

**验证：** 17 文件 node --check 全部通过；VM 测试 2 项断言全部通过（鹰眼致盲日志「骑士 被施加致盲」+ eagleEyeTurns=2、弱化师日志「骑士 被施加弱化」+ weakenedTurns=2）。版本号升至 ?v=7.5。

---

## 2026 年 8 月 · 修复 resetGame 计分字段缺失导致眩晕流程崩溃（v7.5 补充）

**现象：** 催眠师催眠或影舞姬旋风踢眩晕单位后：① 回合开始时所有友方单位的移动/攻击/技能次数恢复和冷却递减全部失效（B、C 等未被催眠的单位也「永不恢复」）；② 催眠师受到致命伤害时不即时移除（0 血残留），攻击者不消耗普攻次数；③ 渲染/回合切换异常。

**根因：** resetGame（play/js/decks.js）重建的 matchStats 只含 11 个基础字段，**缺少 v5.6 计分系统的 7 个字段**（energySpent/energyGained/shieldAbsorbed/controlApplied/tauntEffective/comebackKills/comebackDefends，仅 game-state.js 初始化的完整 matchStats 有）。任何包含「眩晕」的日志（催眠师/旋风踢 stun 效果、startTurn 568 行「处于眩晕，无法行动」、击杀日志）→ recordMatchEvent → updateMatchStats 356 行访问 `stats.controlApplied[side]` 抛 TypeError：
- startTurn 中该错误中断回合开始流程 → 594-761 行所有单位的次数恢复/冷却递减被跳过 → 未被催眠的单位也永不恢复；
- 技能效果中该错误中断 resolveSkillEffects → finishDeclarativeSkill 未执行；
- removeUnit 日志抛错 → 击杀流程中断 → 催眠师 0 血未移除、攻击次数未消耗。

**修复：** ① play/js/decks.js resetGame 的 matchStats 补齐 7 个计分字段（与 game-state.js 初始化一致）；② play/js/game-state.js updateMatchStats 开头加字段级防御（计分字段缺失时自动补 {0:0,1:0}），杜绝旧快照/异常状态再崩。

**验证：** 17 文件 node --check 全部通过；VM 测试（resetGame 完整流程）：催眠 A → 红方回合 A 被标记无法行动而 B/C 正常 → 红方第 2 回合 A 眩晕结束恢复、B/C 全程正常；日志无 ERROR，回合正常切换，眩晕恢复日志出现。

## 2026 年 8 月 · 修复结束回合流程后未切回合（endTurn 兜底）（v7.4）

**现象：** 有时进行了结束回合流程（确认+预牌选择）却没有结束回合轮到对方回合。

**根因：** endTurn 确认后的流程无 try/catch 保护——任何 await（预牌选择/弃牌/雅典娜 removeUnit/startTurn）抛错都会中断函数，回合切换代码（1447-1448）不执行；极速回合 showPrepickPanel2 返回非数组时 selectedIndices[0] 直接抛错。

**修复（play/js/game-flow.js endTurn）：** ① 确认后流程整体包 try/catch，catch 兜底：清弹窗/选中状态、按原回合方计算 next2 强制切到对方回合、startTurn 再包 try（失败则 renderUI 兜底）；② 极速回合 selectedIndices 加非数组防御。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 项断言全部通过（正常切回合、蓝方 startTurn 抛错兜底切红方、红方抛错兜底切蓝方）。版本号升至 ?v=7.4。



## 2026 年 8 月 · 大师 AI 单位角色动态调整机制（v7.3）

**需求：** 大师 AI 的角色分类目前是静态的（前排/后排），但「贴脸才强型」（法师弱化攻击/巫师伤害转移）与「时机关键型」（影舞姬旋风踢/护援兵护盾支援）单位需要随局势切换站位与行动策略。

**实现（play/js/ai.js）：** ① 新增动态角色系统 aiMasterDynamicRole + aiUnitDynamicRoles（每回合 aiMasterSelectStrategy 评估每个己方单位的当前局势最优角色 front/back/mid，存 map）；② 贴脸才强型：法师/巫师在「对方单位血量≤2 或无护盾或 AI 有控制技能在手（满足其一）」时临时从 back 切换为 front，aiMasterScoreMove 贴脸型前推距离+2 并覆盖默认后移惩罚（贴脸进攻+15、移动后能贴脸+12）；③ 时机关键型：影舞姬检测对方同行/同列≥2 密集时切 front 并优先移动到可旋风踢位置（落点行/列敌人多+25）；护援兵检测前排友方血量<50% 时切 front 并主动向前支援（+20）；④ aiFindBestPlacement/aiMasterScoreMove 改用动态角色。

**验证：** 17 文件 node --check 全部通过；VM 测试 6 项断言全部通过（法师敌人有护盾时保持后排/无护盾或低血时切前排、影舞姬敌人密集切前排、护援兵友方低血切前排、动态角色 map 初始化、控制技能标志识别）。版本号升至 ?v=7.3。



## 2026 年 8 月 · 大师 AI 布局与移动时宜优化（v7.2）

**需求：** 大师 AI 应懂得单位布局——功能性/远程进攻单位放后排、肉盾/近战进攻单位放前排、防御单位保护脆皮，并懂得移动时宜。

**实现（play/js/ai.js）：** ① 新增 aiMasterRole 单位角色分类（front：守卫/盾兵/士兵/骑士/重斧兵/双刀/三刀等 17 种近战肉盾；back：弩手/法师/风女/琴魔/费机/武器商/国王/参谋等 27 种远程功能）；② aiFindBestPlacement 大师放置布局：back 单位放城堡行（后排 +30）、front 单位放前排（+18）、防御单位（守卫/盾兵/显眼包/旗手）优先放在高价值脆皮（费机/武器商/远程等）同格或相邻格保护；③ aiMasterScoreMove 大师移动时宜：front 单位前压（+10）、back 单位移动后仍不能攻击则降前移价值（-12）+ 敌方逼近时后撤倾向（-10）、防御单位后方有脆皮未保护则留在后方（-8）或已在保护位不轻易走（+5）。

**验证：** 17 文件 node --check 全部通过；VM 测试 3 项断言全部通过（远程单位倾向城堡后排、肉盾单位倾向军营周围前排、无军营时兜底）。版本号升至 ?v=7.2。



## 2026 年 8 月 · 大师 AI 全面战略增强（v7.1）

**需求：** 大师 AI 缺乏战略思考——不会看双方手牌动态调整、单位价值评估与针对集火不精准、决策无前瞻、技能释放死板、费用管理随意、不能识别玩家风格。

**实现（play/js/ai.js）：** ① 新增对方手牌分析 aiMasterAnalyzeOppHand（威胁/反制/攻防构成/可出牌数）；② 新增玩家风格追踪 aiMasterTrackStyle + 分类（aggro/defensive/economic/balanced），aiMasterSelectStrategy 按风格转化（对方猛攻→防守反击、龟缩→压制、攒经济→施压）；③ 新增精准单位价值 aiMasterUnitValue（威胁×可击杀性×悬赏）与集火规划 aiMasterPlanFocus（嘲讽强制>可击杀性×威胁），aiGetFocusTarget 大师优先用战略集火目标；④ 新增前瞻推演 aiMasterForesight（下回合双方伤害预算/城池压力），压力方向修正模式选择；⑤ aiMasterCardValue 接入对方手牌反制（有净化师→buff卡降权）+ 风格加权；⑥ aiMasterPlanCardSequence 动态预留费（对方威胁大/combo 缺件留费）；⑦ aiMasterEvaluateAllActions 行动动态加成（集火目标攻击+15、对方猛攻风格攻击+6、防守压力下技能+8）。

**验证：** 17 文件 node --check 全部通过；VM 测试 6 项断言全部通过（策略接入风格/手牌/前瞻/集火、对方手牌威胁与反制识别、前瞻压力、1血集火目标、对方有净化师时武器商价值降权 23.5<35.5、单位价值）。版本号升至 ?v=7.1。



## 2026 年 8 月 · 修正提交战绩页分数计算说明文案（v7.0）

**现象：** 提交战绩页面说明仍显示旧的「分数 = 胜负基础 + 速胜奖励 + 该方总伤害（上限封顶）」，与实际多维度计分不符。

**修复（play/js/ui-overlay.js）：** scoreNote 文案更新为「分数 = 胜负基础（胜30/负0/平25）+ 效率(0~40) + 操作(0~40) + 策略(0~40)」（中英双语）；同步更新 calcRankBreakdown 附近过时注释。

**验证：** node --check 通过；版本号升至 ?v=7.0。



## 2026 年 8 月 · 评分机制调整：抬高总分 + 加大难度 + 胜负基础改为 胜+30/负+0（v6.9）

**改动（play/js/ui-overlay.js calcRankBreakdown）：** ① 胜负基础分：胜利 +30 / 失败 +0 / 平局 +25（原 40/10/25）；② 三维度上限从 0~30 抬高到 0~40——满分 150（原 130）；③ 加大得分难度：效率分改为非线性（util^1.5×40，低费用利用率得分骤减——25% 利用率仅 5 分），操作分/策略分子项阈值更苛刻（技能×0.9、护盾×0.4、控制×1.2、嘲讽×2、净击杀×1.5+翻盘×2，各子项上限 14/12）。

**效果：** 满分 150；高质量局败方 57 分（难度加大后），「输了但打得好」(57) 仍高于「赢了但乱打」(32)。

**验证：** node --check 通过；VM 测试 9 项断言全部通过（胜负基础 30/0/25、满分 150 且三维度上限 40、低利用率非线性 5 分、输打得好>赢乱打）。版本号升至 ?v=6.9。



## 2026 年 8 月 · 修复 AI 回合拦截失效根因（900ms 延迟窗口 + 手牌弃牌按钮）（v6.8）

**现象：** 玩家反馈人机回合所有操作拦截都没生效（爆牌/弃牌等仍可操作）。

**根因：** ① AI 回合触发有 900ms setTimeout 延迟窗口——startTurn(aiSide) 到 aiTakeTurn() 之间 aiActing 仍为 false，玩家在此窗口操作畅通无阻；② 手牌「弃」/无中生有「用」/鼠疫「用」按钮渲染条件未排除 AI 回合（onclick 虽有拦截但按钮仍显示可点）。

**修复：** ① game-flow.js startTurn：AI 回合分支立即 aiActing=true（覆盖 900ms 窗口），setTimeout 回调条件不满足时释放锁（防残留）；② ui.js 手牌渲染：弃牌/无中生有/鼠疫按钮显示条件加 !aiActing（AI 回合不显示）。

**验证：** 17 文件 node --check 全部通过；VM 测试（startTurn 立即锁、AI 回合无弃牌按钮、AI 回合操作按钮不显示）通过。版本号升至 ?v=6.8。



## 2026 年 8 月 · 人机回合全面屏蔽玩家操作（v6.7）

**需求：** 人机对战中 AI 回合（aiActing）屏蔽玩家所有游戏操作（含爆牌/弃牌/移动/攻击/出牌/技能/装备/快捷键等）。

**实现（play/js/ui.js 等）：** 系统性确认并补齐所有玩家操作入口的 aiActing 拦截——① 棋盘格子点击（handleCellClick）、单位点击（handleUnitClick）已有 aiActing return；② 手牌点击/弃牌/无中生有/鼠疫已有；③ 单位操作按钮（爆牌/技能/装备/镜像/绫罗）上轮已加 !aiActing 渲染条件 + 爆牌 onclick 兜底；④ 结束回合/重置/装备商店已有；⑤ 快捷键 onGlobalKeydown 已有；⑥ 本轮补 clearHandBtn 的 aiActing 拦截。保留玩家合法操作：投降/求和（死亡回合玩家决策）与查看类（图鉴/卡池/教程/排行榜）。

**验证：** node --check 通过；VM 测试 7 项断言全部通过（格子/单位点击拦截、弃牌/爆牌拦截、快捷键/结束回合守卫存在、玩家回合正常）。版本号升至 ?v=6.7。



## 2026 年 8 月 · 修复人机回合玩家可操作（爆牌弃 AI 方单位/牌）（v6.6）

**现象：** 人机对战中 AI 回合（aiActing）玩家仍可操作——爆牌按钮可直接移除 AI 方单位，技能/装备/镜像等按钮也可作用于 AI 方单位。

**根因：** 单位操作按钮（爆牌/技能/装备/绫罗回位/镜像攻击与换位等，js/ui.js renderUI 423-540）的显示条件只有 selectedUnit.side === gameState.turn，未排除 AI 回合（aiActing）——AI 回合 turn=aiSide，玩家选中 AI 方单位即显示并触发操作。handleCellClick/handleUnitClick/手牌点击/弃牌/结束回合/快捷键均有 aiActing 拦截，唯独这些按钮遗漏。

**修复（js/ui.js）：** ① 操作按钮显示条件加 !aiActing——AI 回合（aiActing=true）不渲染任何单位操作按钮（源头拦截，覆盖爆牌/技能/装备/镜像等全部按钮）；② 爆牌按钮 onclick 增加 if (aiActing) return; 兜底。

**验证：** node --check 通过；VM 测试（AI 回合不显示爆牌/技能按钮、玩家回合正常显示、爆牌 onclick 在 aiActing 时不执行、空闲时正常执行）全部通过。版本号升至 ?v=6.6。



## 2026 年 8 月 · 注册验证码前端支持（v6.5）

**需求：** 注册流程增加图形验证码（后端 /api/captcha.php）。

**实现（play/js/ui-overlay.js）：** ① 注册表单昵称行下方新增验证码行：验证码图片（src=/api/captcha.php?t=时间戳，点击刷新防复用）+ 输入框（id=regCaptcha，maxlength 4，placeholder 请输入验证码，宽度 100px），布局与现有 auth-row 一致；② playerRegister 增加 captcha 参数并写入 /api/register.php 请求体；③ doRegister 读取 regCaptcha 值（trim）传入；④ 后端 msg（如「验证码错误」）经 res.reason 直接显示在 rMsg 错误区域，无需额外逻辑；⑤ 登录流程不变（playerLogin 不带 captcha）。

**验证：** 17 文件 node --check 全部通过；VM 测试 7 项断言全部通过（输入框/图片渲染、点击刷新时间戳更新、注册请求体含 captcha 且其他字段正常、登录请求不带 captcha）。版本号升至 ?v=6.5。



## 2026 年 8 月 · 雅典娜图鉴主动技能显示完整描述（v6.4）

**现象：** 图鉴（中文模式）中雅典娜的「主动技能」只显示简介「格挡+反击+护盾」，未显示完整技能描述——desc 不含「技能：」分隔，activeDesc 提取为空后回退到 skillDesc。

**修复（js/ui-overlay.js showPokedexDetail）：** zh 分支 activeText 逻辑：纯技能卡（无被动）时 desc 即完整技能描述（card.desc），否则沿用 activeDesc/skillDesc。图鉴现符合预期结构：简介=格挡+反击+护盾；被动=无；主动=完整描述（在我方回合决定…每回合使用一次）。英文模式本已正确，未改动；其他技能卡（如风女）显示不受影响。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 6 项断言全部通过（图鉴渲染、简介、被动无、主动完整描述、非仅简介、风女不受影响）。版本号升至 ?v=6.4。



## 2026 年 8 月 · 雅典娜技能按钮不再显示「已使用」（信息不对称修复）（v6.3）

**现象：** 联机中对方仍能从雅典娜技能按钮看到「格挡（已使用）」（两端 UI 同步，对方点己方单位时按钮渲染 + skillUsedThisTurn 随快照同步）——泄露格挡是否已激活。

**修复：** skill-config.js ① getSkillBtnText 兜底分支增加 hideUsedState 判断；② athenaAegisSkill 加 hideUsedState: true——雅典娜按钮使用后保持「格挡」永不显示「(已使用)」，其他技能不受影响。激活反馈（本地 toast「格挡已激活」/重复点击「本回合已经使用过技能」）仍仅己方可见（showLocalToast 不跨端），激活状态仍不进快照。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 5 项断言全部通过（雅典娜使用后按钮保持「格挡」、未使用时一致、其他技能仍显示已使用、快照零泄漏、本地 toast 保留）。版本号升至 ?v=6.3。



## 2026 年 8 月 · 修复客机卡组等待室开局后未移除（v6.2）

**现象：** 联机自定义卡组模式下，游戏开始后客机的等待室界面未被移除。

**根因分析：** 等待室关闭依赖 init 消息触发 networkOnGameStart 回调；主机开局时会先推 state 快照（resetGame→renderUI→200ms 轮询）再发 init，若 init 延迟/到达顺序异常，客机已显示游戏画面但等待室仍等待 init 而残留。

**修复：** ① network.js state 消息处理增加兜底：客机收到状态快照（游戏已开始）时若等待室还开着（networkOnGameStart 未触发）则触发关闭；② decks.js closeDeckLobbyUI 增强：直接调用 overlay.remove()（不依赖 parentNode 判断），更健壮。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试（含完整 DOM stub）：init 关闭等待室、state 兜底关闭、host 等待室完整流程（构建→等客机→双方 ready 开局关闭）、等待室期间不误关闭。版本号升至 ?v=6.2。



## 2026 年 8 月 · 雅典娜技能介绍文案更新（v6.1）

**改动：** 按用户提供的文案更新雅典娜主动技能介绍（机制不变，简介「格挡+反击+护盾」不变）：

「在我方回合决定是否将下一敌方回合受到的第一次伤害格挡（格挡可以免疫此次伤害，敌方不知道我方的选择）。若格挡成功则自己获得1护盾（通过格挡上限叠加2护盾）并对攻击者-1法伤，若敌方未攻击自己则-1生命。（每回合使用一次）」

**位置：** cards.js（zh desc）、i18n.js CARD_DETAILS_EN（en desc）、skill-config.js athenaAegisSkill（技能 desc）；英文翻译同步更新。

**验证：** Attention/check.ps1 17 文件全部通过；skillDesc 简介保持不变。版本号升至 ?v=6.1。



## 2026 年 8 月 · 联机新增「自定义卡组」模式（v6.0）

**需求：** 联机创建房间的卡组模式改为「全卡池 / 自定义卡组」（去掉预设卡组）；自定义卡组时双方连接后进入「卡组构建等待室」各自构建卡组，都确定后自动开局。

**实现：** ① decks.js showOnlineSetup 房主选项改为 全卡池/自定义卡组（去预设）；② 新增卡组构建等待室 showDeckLobbyHost/Guest（深色金边样式、双方状态「未准备/已准备」、构建卡组/取消确定/离开对局按钮，复用 showDeckBuilder）；③ network.js 新增消息协议：roomInfo（host 连接后告知 deckMode/hostSide，guest join 据此返回 setup）、deckReady（guest→host 携带卡组列表）、deckCancel（guest→host）、deckState（host→guest 广播双方准备状态）+ networkInitReceived 标志；④ main.js startOnlineGame 按 deckMode 分流：custom → 等待室（双方 ready 后 host resetGame(p0=房主卡组, p1=客机卡组) + 发 init），full → 原全卡池流程不受影响；⑤ 客机 join 改为等 roomInfo 返回，custom 进等待室、full 等 init。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 30 项断言全部通过（设置界面无预设有自定义、等待室创建/构建/确定/取消/按钮切换、双方 ready 自动开局返回双方卡组、取消后重新构建可再次开局、deckReady/deckCancel/deckState/roomInfo 消息协议、init 等待机制、客机状态同步与开局关闭）。版本号升至 ?v=6.0。



## 2026 年 8 月 · 雅典娜格挡激活反馈（己方可见、对方不可见）（v5.9）

**需求：** 点击「格挡」后技能按钮无任何反馈（不变为「格挡（已使用）」），重复点击也无提示——玩家无法确认技能是否激活。

**实现（信息不对称安全）：** ① game-state.js 新增 showLocalToast（本地-only toast，不调 networkToast，绝不跨端同步）；② 激活成功 → 本地提示「🛡️ 格挡已激活」，按钮自动变为「格挡 (已使用)」（getSkillBtnText 已有 skillUsedThisTurn 兜底，按钮仅在己方面板显示）；③ 重复点击 → 本地提示「本回合已经使用过技能」（主机端经 athenaActivate 检测、客机端经按钮 onClick 特判 skillUsedThisTurn 快照值），不改变激活状态、不回滚 skillUsedThisTurn（已移除 preCheck 避免 startDeclarativeSkill 回滚）；④ 激活状态 athenaAegis 仍不进快照，对方无法从任何 UI 得知是否激活。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 10 项断言全部通过（showLocalToast 不跨端/showToast 跨端对照、首次激活提示+状态+按钮文字、重复点击提示+状态保留、客机重复点击提示、快照零泄漏）。版本号升至 ?v=5.9。



## 2026 年 8 月 · 新增角色「雅典娜」——信息不对称格挡技能（v5.8）

**新单位（1级/2费/4血/1法伤）：** 主动技能「格挡+反击+护盾」——我方回合静默激活，下一敌方回合雅典娜受到的第一次伤害被免疫；格挡成功 +1 护盾（多轮叠加上限 2）并对攻击者造成 1 点普通法术伤害；若敌方回合未攻击雅典娜则 -1 生命；每回合一次。

**信息不对称设计（核心）：** ① 激活状态 athenaAegis 存模块级变量（game-state.js），不随联机快照同步——对方无法得知是否已激活格挡；② 激活完全静默（无日志/toast/UI 变化），已激活后继续点击技能也无任何提示；③ 结算日志公开（格挡成功/失败均 addLog 显示，双方可见）——隐藏的是「选择」，结果公开；④ 伤害结算在主机端判定（客机操作转发主机重放），客机端恒无激活状态。

**实现：** cards.js 卡片 + i18n 中英文案；skill-config.js 技能定义（preCheck 静默拒绝重复激活）+ applyEffect athenaActivate；battle-engine.js applyDamageWithSource 格挡判定（仅敌方回合、第一次伤害、免疫+护盾+反击1法伤）；game-flow.js endTurn 敌方回合结束结算（未被打→-1生命+清除状态）；main.js startGame 重置；AI 走通用技能路径自动激活。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 17 项断言全部通过（卡片/技能定义、激活静默、重复点击静默拒绝、格挡免疫+护盾+反击、格挡后第二次伤害正常、多轮格挡护盾上限2、快照不含激活状态、仅敌方回合触发、格挡失败-1生命、结算清除状态、格挡成功不扣血）。版本号升至 ?v=5.8。



## 2026 年 8 月 · 联机等待方误选手牌修复（v5.7）

**现象：** 联机中某方操作时，等待方可点击对方手牌并本地高亮（选中状态/toast 短暂出现），造成界面混淆。

**根因：** 手牌卡片本体点击（js/ui.js cardEl.onclick）缺少联机拦截——格子点击(handleCellClick)、单位点击(unitClick)、弃牌/无中生有/鼠疫/技能等按钮均有 networkForward 拦截，唯独手牌选中逻辑漏掉，等待方（非自己回合）会本地设置 selectedCardIdx。

**修复（js/ui.js）：** cardEl.onclick 开头增加 networkGate() === 'block' 拦截（非自己回合 / 对方弹窗中），block 时 toast「对方操作中，无法选中手牌」并直接返回；自己回合（local/forward）与技能选目标放行逻辑保持不变。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 10 项断言全部通过（主机自己回合 local/等待 block、客机自己回合 forward/等待 block、主机弹窗中 block、选技能目标放行、主机重放 local、非联机 local、block 时不选中、自己回合可选中）。版本号升至 ?v=5.7。



## 2026 年 8 月 · 多维度真实水平计分系统重构（v5.6）

**背景：** 原计分规则（胜负基础 + 速胜奖励 + 伤害封顶）过于简单：胜方碾压局得分高，势均力敌的高质量对局败方得分极低（约 20 分），无法反映运营/决策/操作/策略水平。

**新公式：** 总分 = 胜负基础分（胜+40 / 负+10 / 平+25）+ 效率分(0~30) + 操作分(0~30) + 策略分(0~30)。
**效率分（运营）：** 费用利用率 = 实际消耗费用(energySpent) / 回合加费累计(energyGained)，×30。
**操作分（微操）：** 技能使用(≤10) + 护盾吸收(≤10) + 连携组合(≤10)。
**策略分（大局观）：** 控制链覆盖(≤10) + 显眼包嘲讽有效(≤10) + 净击杀/残血翻盘(≤10)。

**数据采集：** ① game-state.js matchStats 新增 energySpent/energyGained/shieldAbsorbed/controlApplied/tauntEffective/comebackKills/comebackDefends 字段 + statAdd 安全累加辅助；② updateMatchStats 扩展：控制日志(眩晕/定身/沉默等)→controlApplied、残血击杀→comebackKills、残血被攻→comebackDefends；③ 费用埋点：出牌(game-flow)、护盾牌(battle-engine)、技能无中生有/鼠疫(skill-charge)、装备(equipment) 共 7 处；④ 护盾吸收埋点 6 处 + 嘲讽埋点 2 处(battle-engine)。

**界面：** 提交战绩弹窗新增分数构成行「胜负+X ⚡效率+X 🎯操作+X 🧠策略+X」（rank-score-breakdown 样式）。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试：高质量 15 回合败方 69 分（原 20 分）、胜方 108 分；「输了但打得好」69 分 > 「赢了但乱打」44 分；碾压 5 回合速胜胜方 90 分（优势体现在效率/操作/策略）；维度上限校验满分 130；平局 base 25；空 stats 安全；新字段随联机快照同步。版本号升至 ?v=5.6。



## 2026 年 8 月 · 联机双方结算分数不一致（客机 matchStats 双倍累加）

**现象：** 联机对局结束后，主客机复盘面板显示的总伤害/分数不一致（如主机蓝方 130 分、客机蓝方 132 分）。

**根因：** 客机本地不执行操作，matchStats 以主机快照为权威；但 networkApplyState 应用快照后，又对快照携带的 logs 调用 addLog(m)——addLog → recordMatchEvent → updateMatchStats 会把日志中的伤害/击杀统计再次累加，导致最后一批快照日志在客机被双倍计数（客机 > 主机）。

**修复：** ① game-state.js 抽出 appendLogText（仅显示日志文本，不记录事件/不统计），networkApplyState 改用 appendLogText 重放快照日志，matchStats 完全以主机快照为权威，不再重复累加；② network.js networkNotifyGameOver 先推送最终状态快照（含最终 matchStats 与剩余日志）再发 gameover，保证客机结算数据与主机完全一致。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 6 项断言全部通过（客机不再双倍、日志仍显示、多次快照后客机=主机、空日志快照一致、appendLogText 不污染统计）。版本号升至 ?v=5.5。



## 2026 年 8 月 · 联机模式结算面板增加「提交战绩」按钮（排行榜可上传联机分数）

**现象：** 联机对战（online 模式）结束后复盘面板没有「📤 提交战绩」按钮——按钮渲染条件只放行 gameMode === 'full'，联机模式 gameMode 为 'online' 被排除，导致联机分数无法上传排行榜。

**修复（js/ui-overlay.js）：** 结算面板按钮条件由 `gameMode === 'full'` 放宽为 `gameMode === 'full' || gameMode === 'online'`；openScoreSubmit 本已支持联机（networkActive/networkMySide 固定上传己方阵营，双方各自上传自己的分数），入口补齐后即生效。测试模式污染仍禁止上传（isTestMode 检查保留）。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试 11 项断言全部通过（联机固定己方阵营+无切换按钮+已登录昵称/游客提示+热座胜方默认选中+可切换+calcRankScore 胜负/平局/速胜分数）。版本号升至 ?v=5.4。



## 2026 年 8 月 · 净化师不再解除禁卫的手牌禁用

**现象：** 禁卫的「禁用对方手牌」是独立机制，但净化师使用净化时会把受影响手牌的禁用一并清除，让禁卫的禁用形同虚设。

**修复（js/skill-active.js）：** purifyAllFriendly 只净化单位身上的负面效果（眩晕+行动恢复/沉默/弱化/致盲/定身/鼠疫），不再清除手牌的 disabled/disabledBy/disabledTurns——手牌禁用仅随回合递减自然解除。

**验证：** Attention/check.ps1 17 文件全部通过；VM 测试确认净化后手牌 disabled 保持 true、disabledBy/disabledTurns 不变，单位眩晕等负面效果仍被正常清除。版本号升至 ?v=5.3。



## 2026 年 8 月 · 联机斩月/风女选择弹窗修复（networkPromptSide 未指定决策方）

**现象：** 联机中客机使用斩月/风女（self 技能 + showSelect 选择弹窗）时，主客机都显示「取消技能」且从未弹出选择框。

**根因：** 斩月 preSelect 与风女 windGirlChoice 的 showSelect 未设置 networkPromptSide——决策方默认取 gameState.turn。主机重放客机 skill 时，主机本地 turn 可能尚未同步为客机阵营 → decisionSide 算成主机阵营 → networkShouldForwardPrompt false → 主机本地弹窗（客机玩家看不到）→ 40s 超时按取消处理 → 两端显示取消。

**修复（js/skill-config.js）：** 斩月 preSelect 与风女 windGirlChoice 的 showSelect 前设置 `networkPromptSide = 施法者阵营`（unit.side / caster.side）——确保主机转发决策 prompt 给施法者所在端（客机）。

**涉及文件：** js/skill-config.js、index.html（?v=5.1 → 5.2）

**验证：** 17 个 JS 语法检查通过；VM 测试（主机 turn 未同步场景）prompt 正确转发（修复前不转发）。

## 2026 年 8 月 · 催眠/眩晕施法者死亡解除后本回合可行动修复

**现象：** 解除催眠（眩晕）的单位本回合依旧无法使用技能。

**根因：** 催眠师（眩晕施法者）死亡解除眩晕（battle-engine removeUnit 162 行）只清 stun，不恢复行动标志——单位本回合已被回合开始标记（moved=true/attacksLeftThisTurn=0/skillUsedThisTurn=true），解除后仍无法攻击/移动/技能。

**修复（js/battle-engine.js）：** removeUnit 解除眩晕时，若单位本回合被「眩晕跳过行动」标记，恢复其行动能力（moved=false、attacksLeftThisTurn=1+extraAttacks、skillUsedThisTurn=false）——与净化师解除眩晕的恢复逻辑一致。

**涉及文件：** js/battle-engine.js、index.html（?v=5.0 → 5.1）

**验证：** 17 个 JS 语法检查通过；VM 测试 2 项 PASS（催眠师死亡→眩晕解除 / 行动能力恢复含技能可用）。

## 2026 年 8 月 · 麻木者不能获得减伤和免疫加成（绝对免疫除外）

**改动（js/battle-engine.js）：** 麻木者（每次受伤只减1血）不受任何减伤/免疫加成影响：
- **跳过**：碎镜减伤、虚无之衣、护盾（自带/外来/手牌）、蓄势护盾、暗影纱法盾、血舞防御、旗手庇护（物伤免疫）、无敌（invincible）、爱妃法伤减免、魔女自身/庇护法伤减、鼠疫无敌、秒杀无敌
- **保留**：绝对免疫（absoluteImmunity）仍生效
- 覆盖主伤害路径（applyDamageWithSource）与替伤者防御（applyRedirectTargetDefense），含鼠疫伤害与猎手秒杀路径

**涉及文件：** js/battle-engine.js、index.html（?v=4.9 → 5.0）

**验证：** 17 个 JS 语法检查通过；VM 测试 3 项 PASS（带护盾+旗手无效仅-1血 / 带无敌无效仅-1血 / 绝对免疫仍生效）。

## 2026 年 8 月 · 鼓手鼓舞描述修正（范围保持周围八格 / 仅提升物攻）

**修正：**
- 范围**保持「周围八格」**（自己所在格 + 周围8格，range 保持 1）——不改为 1~3 格
- 描述同步：cards.js「周围八格内最多3个友方物理伤害+1」、skill-config「周围八格内最多3个友方物伤+1（无数量限制）」、i18n en「surrounding tiles (own + 8 around)」
- 复盘点评（ui-overlay）：「提升攻防属性」→「提升物攻属性」（鼓手只提升物攻）

**涉及文件：** js/skill-config.js、js/cards.js、js/i18n.js、js/ui-overlay.js、index.html（?v=4.8 → 4.9）

**验证：** 17 个 JS 语法检查通过；VM 回归测试 6 项 PASS（range=1 / maxSelect=3 / 无 preCheck / 相邻可选 / 远距离不可选 / 0 友方可启动）。

## 2026 年 8 月 · 鼓手鼓舞强化（取消数量限制 + 1~3 格范围）

**改动（js/skill-config.js drummerBuff + js/cards.js + js/i18n.js）：**
- 移除 preCheck「周围友方不足2个」限制——0 个友方也能使用技能（不再被拦截）
- range 保持 1（周围=自己+周围8格，描述不变）
- maxSelect 2 → 3（最多 3 个友方物伤+1）+ confirmButton
- 描述同步：中文「周围八格内最多3个友方物伤+1（无数量限制）」、英文「up to 3 allies in surrounding tiles (own + 8 around)」；复盘点评「提升攻防属性」改「提升物攻属性」

**涉及文件：** js/skill-config.js、js/cards.js、js/i18n.js、index.html（?v=4.7 → 4.8）

**验证：** 17 个 JS 语法检查通过；VM 测试 7 项 PASS（无 preCheck / maxSelect 3 / range 3 / confirmButton / 0 友方可启动 / maxSelect 3 生效 / 3 格远友方可选）。

## 2026 年 8 月 · 戟兵真伤被旗手庇护吞掉修复

**现象：** 戟兵普攻（真伤）攻击带旗手庇护（免疫物伤）的目标时，伤害被完全吞掉。

**根因：** applyDamageWithSource 中有两处旗手庇护检查——845 行（原目标）在 `!effectiveUnblockable` 内（真伤跳过 ✓）；897 行（替伤后最终目标）**在条件块外无条件执行**——戟兵真伤（effectiveUnblockable=true）仍触发 897 行旗手免疫，伤害被吞。

**修复（js/battle-engine.js）：** 897 行旗手庇护检查加 `!effectiveUnblockable`——真伤/不可格挡伤害无视旗手庇护（与无视护盾/减伤一致）。

**涉及文件：** js/battle-engine.js、index.html（?v=4.6 → 4.7）

**验证：** 17 个 JS 语法检查通过；VM 测试 2 项 PASS（戟兵真伤无视旗手庇护伤害生效 / 普通物伤仍被旗手庇护免疫）。

## 2026 年 8 月 · 旗手改为 2 级卡 + 预设卡组同步

**改动：**
- **js/cards.js**：旗手 grade 3 → 2（免物伤辅助降为 2 级卡）
- **js/decks.js**：旗手从 g3 移入 g2（各 g2 保持 15 张）——
  - 卡组1 均衡推进：g2 弱化师 → 旗手
  - 卡组3 控制锁场：g2 琴魔 → 旗手
  - 卡组5 铺场大军：g2 暴食者 → 旗手；g3 补弩手（恢复 20 张）
  - 卡组2 快攻/卡组4 法术炮台：不加（旗手免物伤对快攻/法伤流收益低）

**涉及文件：** js/cards.js、js/decks.js、index.html（?v=4.5 → 4.6）

**验证：** 17 个 JS 语法检查通过；VM 测试 21 项 PASS（旗手 grade=2 / 卡组1·3·5 g2 含旗手 / 全部卡组 g1=10·g2=15·g3=20 / 全卡池旗手在 grade2）。

## 2026 年 8 月 · 追刃替伤者护盾抵挡补充（护盾牌/外来护盾全覆盖）

**补充（js/battle-engine.js）：** 替伤者（守卫/盾兵）防御结算前立即记录 attackedEnemyIds——即使其护盾（护盾牌/外来护盾/自带护盾/暗影纱）完全抵挡提前 return，追刃也能对最终承受单位追加伤害。至此护盾抵挡场景全覆盖：主伤害路径（护盾前记录原目标 + 替伤后记录守卫）与替伤者防御路径（护盾前记录守卫）。

**涉及文件：** js/battle-engine.js、index.html（?v=4.4 → 4.5）

**验证：** 17 个 JS 语法检查通过；VM 测试 2 项 PASS（守卫替伤+自带护盾全挡 → attackedEnemyIds 记录守卫 / 守卫护盾保持不扣血）。

## 2026 年 8 月 · 四项战斗逻辑修复（戟兵真伤/爱妃描述/净化恢复行动/追刃护盾记录）

**1. 戟兵真伤：** performAttack 已传 isUnblockable（护盾/减伤/替伤均无视），VM 实测护盾不消耗；无需代码改动（逻辑本就正确）。

**2. 爱妃描述修正（js/cards.js + js/i18n.js + battle-engine 注释）：** desc 由「普攻/法伤+1」改为「普攻物伤/法伤+1」（实际效果：物理普攻与法术普攻/法伤各+1，与代码 applyAifeiAura 一致）。

**3. 净化师解除眩晕后仍不能攻击（js/skill-active.js purifyAllFriendly）：** 回合开始时眩晕单位被标记 moved=true/attacksLeftThisTurn=0/skillUsedThisTurn=true（game-flow 566），净化只清 stun 不恢复行动标志 → 净化后仍无法行动。修复：清除眩晕时若因眩晕被跳过行动（moved && attacksLeftThisTurn===0），恢复攻击次数/移动/技能。

**4. 追刃护盾抵挡后不追加（js/battle-engine.js）：** 护盾全挡时多处 return 在追刃记录（996）之前，attackedEnemyIds 未记录。修复：护盾结算前先记录被攻击目标（攻击已发生即使被盾挡），替伤后记录最终承受单位（守卫/盾兵）。

**涉及文件：** js/cards.js、js/i18n.js、js/skill-active.js、js/battle-engine.js、index.html（?v=4.3 → 4.4）

**验证：** 17 个 JS 语法检查通过；VM 测试 3 项 PASS（戟兵真伤无视护盾 / 净化恢复行动能力 / 护盾抵挡后追刃目标仍记录）。

## 2026 年 8 月 · 切换账号后 HUD 不显示设置按钮修复

**现象：** 先登录开发者 WhereIt 再登录普通玩家 123，HUD 显示「123 退出」但无设置按钮；软刷新后正常。

**根因：** updatePlayerAuthHUD 的**徽标更新分支只改昵称文本不重建**——先登开发者创建了无设置按钮的徽标（isDevOnly=true），再登玩家时 badge 已存在 → 走 else 只更新文本 → 设置按钮缺失。玩家优先级本身正确（currentUser || showDevOnly），问题在徽标结构未随身份切换重建。

**修复（js/ui-overlay.js updatePlayerAuthHUD）：** 更新前检测徽标结构与当前身份是否匹配——玩家身份应有「设置」按钮、开发者-only 不应有；不匹配（如开发者→玩家切换时旧徽标缺设置按钮）则移除重建。

**涉及文件：** js/ui-overlay.js、index.html（?v=4.2 → 4.3）

**验证：** 17 个 JS 语法检查通过；VM 测试 4 项 PASS（开发者-only 无设置按钮 / 开发者→玩家切换显示设置按钮 / 玩家退出→开发者无设置按钮 / 全退出→登录入口）。

## 2026 年 8 月 · 登录后 HUD 立即显示「设置」按钮修复

**现象：** 登录普通玩家后 HUD 显示昵称+退出，但缺「设置」按钮；软刷新（Ctrl+F5）后出现。

**根因：** playerLogin / playerVerifyToken 登录成功后未调用 updatePlayerAuthHUD() 重新渲染 HUD——「设置」按钮（在身份徽标内按 currentUser 创建）未生成。

**修复（js/ui-overlay.js）：**
- **playerLogin** 成功分支：setCurrentUser 后调用 updatePlayerAuthHUD()（登录后 HUD 立即刷新，含设置按钮）
- **playerVerifyToken** 成功分支：同样补充（启动恢复登录态时即时渲染）
- 附带：updatePlayerAuthHUD 中「登录按钮残留」判断增加 className.indexOf 兜底（不依赖 classList 同步，更稳健）

**涉及文件：** js/ui-overlay.js、index.html（?v=4.1 → 4.2）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 3 项 PASS（登录后 HUD 含设置按钮 / verifyToken 后含设置按钮 / 退出后恢复登录入口）。

## 2026 年 8 月 · 前端接口路径统一迁移到 /api/ 前缀

**背景：** 所有 PHP 接口已迁移到 /api/ 子目录，前端 fetch 调用同步更新（去掉文件名 api_ 前缀）。

**改动：**
- **js/dev-auth.js**：DEV_API_BASE → http://203.0.113.10/api；路径 /api_dev_login.php → /dev_login.php、/api_dev_add.php → /dev_add.php、/api_dev_remove.php → /dev_remove.php、/api_dev_list.php → /dev_list.php
- **js/ui-overlay.js**：ADMIN_API_BASE / PLAYER_API_BASE → http://203.0.113.10/api；玩家接口 /api_login.php → /login.php、/api_register.php → /register.php、/api_verify_token.php → /verify_token.php；设置接口 /api_user_*.php → /user_*.php；管理接口 /api_admin_*.php → /admin_*.php；直接 URL get_rankings2.php / save_score.php / api_admin_delete.php → /api/ 前缀
- **index.html**：17 个 script ?v=4.1

**涉及文件：** js/dev-auth.js、js/ui-overlay.js、index.html

**验证：** 17 个 JS 语法检查通过；全部接口调用点确认统一到 /api/。

## 2026 年 8 月 · 联机技能选目标卡死修复（客机选目标时 networkGate 误拦截）

**现象：** 联机模式进入选择单位时，既不能取消技能（ESC 无效）也不能选择单位——客机使用需选目标的技能后操作全部无响应。

**根因：** 客机激活技能 → 转发 skill 指令给主机 → 主机重放进入 awaitingSkillTarget → 主机 renderUI 推送快照 hm=true（含 awaitingSkillTarget）→ 客机收快照 networkHostModalOpen=true → **networkGate 51 行 block 客机** → 客机点格子（handleCellClick 139 行 networkForward）与 ESC 取消（ui-overlay 968 行 networkForward）全被吞 → 技能永久卡死。

**修复（js/network.js networkGate）：** 主机弹窗拦截增加例外——**客机本地正在技能选目标（awaitingSkillTarget）时放行**（此时客机需转发 cellClick/cancelSkill 给主机完成选目标）；其余情况（主机弹窗中、非自己回合）保持 block。

**涉及文件：** js/network.js、index.html（?v=4.0 → 4.1）

**验证：** 17 个 JS 语法检查通过；VM 测试 4 项 PASS（客机未选目标+主机弹窗→block / **客机选目标+主机 hm→forward** / 选完目标→恢复 block / 非自己回合→block）。

## 2026 年 8 月 · 公主攻击本体修复（友方单位不再阻挡无限射程）

**现象：** 公主不能正常攻击本体——站在己方城堡行时，前方同列的己方单位（如城下守军）被误判为阻挡，导致永远无法攻击本体。

**根因：** canAttackBase 中公主的阻挡检查 `gameState.units.find(u => u.col === c && u.row === r)` **不区分阵营**——己方单位也阻挡。与远程（range≥2）不一致（远程仅城上敌方阻挡、可越过中间含友方）。

**修复（js/battle-engine.js canAttackBase）：** 公主阻挡检查加 `u.side !== attacker.side`——只算敌方单位（城上守军需先消灭），友方单位不再阻挡。与远程攻击本体规则统一。

**涉及文件：** js/battle-engine.js、index.html（?v=3.9 → 4.0）

**验证：** 17 个 JS 语法检查通过；VM 测试 8 项（蓝/红公主任意行可攻击、友军不阻挡、敌方仍阻挡、点击流程正常）。

## 2026 年 8 月 · 用户端个人设置（修改密码 / 修改昵称 / 删除我的分数）

**背景：** 只有管理员能管理玩家数据，玩家无法修改密码、昵称或删除自己的分数。

**改动：**
- **js/ui-overlay.js**：新增 openUserSettings() 弹窗（三个功能区）+ HUD 昵称徽标内「⚙️ 设置」按钮（仅玩家 currentUser 登录时创建，开发者-only 不显示）
  - ① 修改密码：POST api_user_change_password.php {token, old_password, new_password}；成功 toast「密码已修改，请重新登录」+ 清登录态 + 刷新；旧密码错误提示「旧密码错误」
  - ② 修改昵称：POST api_user_change_nickname.php {token, nickname}；成功更新 currentUser.nickname + 新 Token + HUD 同步
  - ③ 删除我的分数：红色危险警告 + 二次确认 → POST api_user_delete_scores.php {token}；成功 toast + 刷新排行榜
  - 三处均处理 USER_NOT_EXISTS（用户被删自动清登录态）
- **js/i18n.js**：新增 30 个 settings.* 双语文案
- **css/style.css**：设置面板样式（settings-section/row/msg/危险操作区红色高亮）

**涉及文件：** js/ui-overlay.js、js/i18n.js、css/style.css、index.html（?v=3.8 → 3.9）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 4 项 PASS（登录显示设置按钮 / 游客不显示 / 未登录打开被拦截 / 登录可打开）；三个 API 端点与请求体源码确认。

## 2026 年 8 月 · 处理 USER_NOT_EXISTS 错误码（被删用户自动清登录态）

**背景：** 管理员在后台删除玩家后，该玩家仍能继续游戏并提交分数。后端已在 api_verify_token.php 和 save_score.php 增加用户存在性检查，删除后返回 { code: 'USER_NOT_EXISTS' }。

**修复（js/ui-overlay.js）：**
- 新增 `handleUserNotExists()`：清除 game_token + currentUser + 更新 HUD/管理按钮 + toast「用户已被删除，请重新登录」+ 800ms 后刷新页面
- 新增 `isUserNotExists(data)`：判断 `data.code === 'USER_NOT_EXISTS'`
- **playerApiFetch**：所有玩家 API（login/register/verify_token）响应含该 code 时自动调用 handleUserNotExists
- **submitScore**：直接 fetch 路径同样检查（返回 USER_NOT_EXISTS 时拦截提交并清登录态）

**涉及文件：** js/ui-overlay.js、index.html（?v=3.7 → 3.8）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 4 项全部 PASS（正常登录 / verify_token 返回 USER_NOT_EXISTS→token+currentUser 清除+toast / submitScore 返回 USER_NOT_EXISTS→提交拦截+清除登录态）。

## 2026 年 8 月 · 删除玩家时 toast 被管理面板遮挡修复

**现象：** 管理面板删除玩家时，toast（已删除/删除失败）显示在面板下层。

**根因：** .game-toast z-index 为 3500，低于 .admin-overlay（管理面板）的 6000——toast 被面板盖住。

**修复（css/style.css）：** .game-toast z-index 提升到 9999（高于一切浮层：管理面板 6000 / 排行榜 5000 / 结算 4000 / 普通浮层 3000）。

**涉及文件：** css/style.css、index.html（?v=3.6 → 3.7）

**验证：** 层级链确认（toast 9999 > admin 6000 > rank 5000 > recap 4000）。

## 2026 年 8 月 · 管理面板玩家列表字段名修复（register_ip / created_at）

**现象：** 管理面板 → 玩家管理，注册IP和时间两列显示「-」，但数据库 users 表 register_ip 和 created_at 字段有数据。

**根因：** 前端渲染读的是 `u.reg_ip` / `u.create_time`，与数据库字段 `register_ip` / `created_at` 不一致（后端返回数据库原始字段名）。

**修复（js/ui-overlay.js）：**
- 玩家列表注册IP：`u.register_ip || u.reg_ip || u.ip`（优先数据库字段，兼容旧名）
- 玩家列表时间：`u.created_at || u.create_time || u.reg_time`（优先数据库字段，兼容旧名）
- 排行榜管理列表时间：`item.created_at || item.create_time`（同样双字段兼容）

**涉及文件：** js/ui-overlay.js、index.html（?v=3.5 → 3.6）

**验证：** 17 个 JS 语法检查通过；字段解析逻辑实测（register_ip→IP、created_at→2026-08-01 10:00:00 格式化）。

## 2026 年 8 月 · 登录/注册按钮卡死修复（try/catch/finally 恢复按钮 + 超时确认）

**背景：** 点击登录按钮后文字变为「登录中…」并一直保持，必须刷新页面才能继续——登录请求完成后按钮状态未正确恢复。

**根因：** doLogin/doRegister 用 .then() 链且无 catch——任何异常路径（fetch 超时 abort 等）都会跳过按钮恢复代码。

**修复（js/ui-overlay.js）：**
- **doLogin**：改为 async IIFE + try/catch/finally——finally 中无条件恢复 `lBtn.disabled = false` 与文字「🔑 登录」（无论成功/失败/异常）
- **doRegister**：同样重构（finally 恢复 rBtn 为「📝 注册」），注册后自动登录也纳入同一 try
- **超时**：playerApiFetch 已有 10s AbortController 超时（网络卡死时 abort → catch 返回 null → 走失败分支恢复按钮），本次确认保留
- **附带修复**：updatePlayerAuthHUD 中 devName/dev 访问加 null 保护（玩家已登录但 currentDev 为 null 时不再崩溃）

**涉及文件：** js/ui-overlay.js、index.html（?v=3.4 → 3.5）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 3 项 PASS（fetch reject→登录返回 network 错误不卡死 / 正常登录成功 / 注册 fetch reject→network 错误）；finally 块源码确认 2 处（登录+注册）。

## 2026 年 8 月 · 管理按钮不显示修复（window.currentDev 赋值时机与结构）

**背景：** index.html 已有 adminPanelBtn 元素、das_dev_session 已存 {user:'WhereIt', admin:true}，但 window.currentDev 未被赋值（undefined），管理按钮无法显示。

**修复（js/dev-auth.js + js/ui-overlay.js）：**
- **devLogin 成功分支**：统一设置 `window.currentDev = { username: res.user || name, admin: !!res.admin }`（不再区分 WhereIt/普通开发者分支；结构按 {username, admin} 简化），随后调用 updateAdminButtonVisibility()
- **devLoadSession**：任何已恢复的 devSession 都设置 `window.currentDev = { username: devSession.user, admin: !!devSession.admin }`（之前仅 WhereIt 管理员才设）——刷新后按钮仍显示
- **devLogout**：清空 `window.currentDev = null` + updateAdminButtonVisibility()
- **ui-overlay.js HUD**：开发者显示名加 fallback（dev.nickname || dev.username || dev.user || '管理员'），兼容 {username, admin} 结构（之前读 dev.nickname 会显示 undefined）

**涉及文件：** js/dev-auth.js、js/ui-overlay.js、index.html（?v=3.3 → 3.4）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 7 项全部 PASS（devLogin 设置 currentDev+按钮显示 / devLoadSession 恢复+按钮显示 / 普通开发者 admin:false+按钮隐藏 / devLogout 清空+按钮隐藏）。

## 2026 年 8 月 · 分离玩家身份与开发者身份（window.currentUser / window.currentDev）

**背景：** 普通玩家登录（123）与开发者登录（WhereIt）共用 window.currentUser——开发者登录覆盖玩家身份，HUD 显示错误。

**正确设计：** 玩家身份 = window.currentUser（来自 game_token）；开发者/管理员身份 = window.currentDev（来自 das_dev_session），两者共存互不覆盖。

**改动：**
- **js/dev-auth.js**：
  - 初始化 `window.currentDev = null`
  - devLogin：设置 `window.currentDev`（WhereIt 管理员或普通开发者），**不再触碰 window.currentUser**
  - devLogout：清 `window.currentDev`，**保留 window.currentUser**
  - devLoadSession：启动恢复时同步 `window.currentDev`
- **js/ui-overlay.js**：
  - openAdminPanel 权限检查改用 `window.currentDev`（admin && username==='WhereIt'）
  - updatePlayerAuthHUD：身份显示优先级「玩家 currentUser > 开发者 currentDev（昵称（管理员）标注）> 登录入口」；退出按钮按当前显示身份调用 playerLogout 或 devLogout
  - 提交分数只读玩家身份（currentUser + game_token），开发者身份不参与提交
- **js/ui.js**：updateAdminButtonVisibility 改用 `window.currentDev` 判断

**涉及文件：** js/dev-auth.js、js/ui-overlay.js、js/ui.js、index.html（?v=3.2 → 3.3）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 6 项全部 PASS（只登录玩家123→无管理按钮 / 玩家+开发者共存→按钮显示 / HUD 优先玩家 / 退出玩家保留开发者身份+按钮仍在 / 降级显示开发者（管理员） / 退出开发者按钮消失）。

## 2026 年 8 月 · 开发者登录后管理面板按钮显隐修复（统一 updateAdminButtonVisibility）

**背景：** 开发者入口登录 WhereIt 后 HUD 正确显示「WhereIt 退出」，但管理面板按钮未出现——devLogin 设置了 window.currentUser，但没有代码检查并切换按钮 display。

**修复：**
- **js/ui.js**：新增全局函数 `updateAdminButtonVisibility()`——按 `window.currentUser.admin===true && username==='WhereIt'` 切换 adminPanelBtn 的 display（inline-block/none）；加载时初始化调用一次
- **js/dev-auth.js devLogin**：WhereIt 管理员登录成功后调用 `updateAdminButtonVisibility()`（按钮立即出现）
- **js/dev-auth.js devLogout**：退出时调用（按钮立即隐藏）
- **js/ui-overlay.js playerLogout**：退出时调用（按钮立即隐藏）
- **js/ui-overlay.js updatePlayerAuthHUD**：原有 admin 按钮同步逻辑改为统一调用 `updateAdminButtonVisibility()`（单一职责，消除两处判断不一致）

**涉及文件：** js/ui.js、js/dev-auth.js、js/ui-overlay.js、index.html（?v=3.1 → 3.2）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 5 项全部 PASS（初始隐藏 / 普通玩家123登录隐藏 / 开发者登录WhereIt按钮出现 / devLogout 隐藏 / playerLogout 隐藏）。

## 2026 年 8 月 · 开发者登录同步 window.currentUser（管理面板按钮识别管理员）

**背景：** 开发者（dev-auth）登录成功后未赋值 window.currentUser，导致管理面板按钮（按 window.currentUser.admin 判断）不显示。

**修复（js/dev-auth.js）：**
- **devLogin 成功分支**：WhereIt 管理员登录后同步 window.currentUser = { id:0, username:'WhereIt', nickname:'WhereIt', admin:true }（优先走 setCurrentUser，缺省直接赋 window）；非管理员登录则清空 currentUser
- **devLogout**：清空 window.currentUser
- **devLoadSession（启动恢复）**：恢复 WhereIt 管理员会话时同步 window.currentUser——刷新页面后管理面板按钮仍显示（验证标准要求）；登录/退出后调用 updatePlayerAuthHUD 刷新 HUD

**涉及文件：** js/dev-auth.js、index.html（?v=3.0 → 3.1）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 5 项全部 PASS（WhereIt 开发者登录→currentUser 同步+按钮显示 / devLogout 清空 / devLoadSession 刷新恢复 / 非管理员不误设 admin）。

## 2026 年 8 月 · 最高管理员管理面板（统一 WhereIt 管理入口）

**背景：** WhereIt 分散在多处管理数据（排行榜删记录、开发者验证面板），统一到一个管理面板。

**改动：**
- **index.html**：HUD 排行榜按钮旁新增「⚙️ 管理面板」按钮（默认 display:none，登录态控制显隐）
- **js/ui-overlay.js**：新增 openAdminPanel()（4 Tab：📊 概览 / 👤 玩家管理 / 🏆 排行榜管理 / 👨‍💻 开发者管理）+ adminApiFetch 封装（GET 时间戳防缓存、POST 带 operator+op_pass）
  - 概览：GET api_admin_stats.php → 4 统计卡片（总玩家/总提交/最高分/今日新增）
  - 玩家管理：GET api_admin_users.php（keyword+page 搜索分页）、POST api_admin_user_delete.php（二次确认删除）
  - 排行榜管理：GET api_admin_rankings.php（keyword+page 搜索分页）、删除复用 deleteRankingRecord
  - 开发者管理：跳转复用 openDevAuthPanel
- **js/ui.js**：adminPanelBtn 点击绑定 + 初始显隐（window.currentUser.admin===true && username==='WhereIt'）
- **js/ui-overlay.js updatePlayerAuthHUD**：登录态变化时同步 admin 按钮显隐
- **js/i18n.js**：新增 29 个 admin.* 双语文案（zh/en）
- **css/style.css**：管理面板样式（admin-tabs/stat-card/table/search/page）

**涉及文件：** index.html、js/ui-overlay.js、js/ui.js、js/i18n.js、css/style.css（?v=2.9 → 3.0）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 4 项全部 PASS（非 WhereIt 隐藏按钮 / 非 WhereIt 拦截 / WhereIt 显示按钮 / WhereIt 打开面板并请求 stats 接口）。

## 2026 年 8 月 · 退出登录后禁止继续操作与提交分数

**背景：** 退出登录只清 localStorage token，未清 window.currentUser 且不刷新页面——玩家仍可继续操作旧对局并提交分数（提交时仍用旧账号缓存）。

**修复（js/ui-overlay.js）：**
- **playerLogout**：清除 token + currentUser 后**强制刷新页面**（setTimeout 400ms → window.location.reload()），重置所有游戏状态，退出后无法继续操作旧对局；刷新后重新走 ensurePlayerAuth 弹登录窗
- **submitScore**：函数开头检查 token——无 token 时 toast「请先登录」并 return false，杜绝用旧账号缓存提交
- main.js 启动检查（ensurePlayerAuth）已存在：无 token / token 失效弹登录窗（可游客进入）

**涉及文件：** js/ui-overlay.js、index.html（?v=2.8 → 2.9）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 4 项核心逻辑 PASS（登录后 token+currentUser 同步 / 已登录可提交且 body 带 token / 退出后 token+currentUser 清空 / 退出后提交被拦截并提示登录）；reload 调用已 grep 确认存在（浏览器原生生效）。

## 2026 年 8 月 · 大力士/骑士可攻击本体（移除 canAttackBase 硬编码排除）

**背景：** 用户反馈使用大力士在敌方城下攻击敌方本体时错误提示「当前无法攻击敌方本体（前方有阻挡或位置不符）」。原则：所有普攻有伤害的单位都应能攻击本体。

**修复：**
- **js/battle-engine.js canAttackBase**：移除 `if (attacker.cardName === "大力士") return false;` 与 `if (attacker.cardName === "骑士") return false;`——大力士（摔投为主动技能）与骑士（秒杀为主动技能）不再被排除，可正常攻击本体（前提：敌方城下 + 距离 ≤ 射程 + 无守军阻挡）
- **js/ai.js**：AI 攻击本体判断同步移除大力士/骑士排除（1498 行），AI 与玩家行为一致
- 保留：大力士攻击**单位**仍走摔投（performHerculesAttack，battle-engine 1267/1467 不变）；骑士攻击单位仍走秒杀技能路径

**涉及文件：** js/battle-engine.js、js/ai.js、index.html（?v=2.7 → 2.8）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 7 项全部 PASS（蓝/红双方大力士·骑士·士兵在城下均可攻击本体；远距离 false；城上有守军阻挡 false）。

## 2026 年 8 月 · 测试模式禁止上传分数（isTestMode 污染标志）

**背景：** 测试模式（无限费、添加手牌等）导致不公平分数，应禁止该对局上传。

**改动：**
- **js/game-state.js**：gameState 初始化增加 `isTestMode: false`
- **js/decks.js**：resetGame 重置时 `isTestMode: false`（新对局恢复干净状态）
- **js/ui-overlay.js openTestPanel**：打开测试模式面板时 `gameState.isTestMode = true`——即使中途关闭面板也保持 true（本局已污染）
- **js/ui-overlay.js openScoreSubmit**：开头拦截——`isTestMode` 时 toast「测试模式分数不可上传」并 return（不弹提交窗）
- **js/ui-overlay.js showRecapPanel**：测试模式下结算面板不渲染「提交战绩」按钮
- **js/ui-overlay.js submitScore**：请求体新增 `test_mode: gameState.isTestMode`（后端可据此拒绝/标记）

**涉及文件：** js/game-state.js、js/decks.js、js/ui-overlay.js、index.html（?v=2.6 → 2.7）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 5 项全部 PASS（默认 false / 开面板置 true / 测试模式拦截不弹窗 / 请求体 test_mode=true / 正常对局 test_mode=false）。

## 2026 年 8 月 · 普通玩家注册登录系统（前端对接后端账号体系）

**背景：** 此前昵称可随便填、无真实身份，任何人都能冒充别人上榜。后端已部署账号接口（/api_register.php、/api_login.php、/api_verify_token.php），本项完成前端 UI 与逻辑对接。

**改动（js/ui-overlay.js 为主 + js/i18n.js + js/main.js + js/ui.js + index.html + css/style.css）：**
- **账号模块**（ui-overlay.js）：PLAYER_API_BASE + token 存取（localStorage game_token）+ currentUser 全局（window.currentUser 同步）+ playerApiFetch（POST、10s 超时、cache: no-store）+ playerLogin / playerRegister / playerVerifyToken / playerLogout + makeAuthRow
- **登录/注册弹窗** openPlayerAuthModal：登录/注册 Tab 切换、表单校验（用户名 2-20 仅字母数字下划线 / 密码 4-32 / 昵称 1-20 禁危险字符 / 两次密码一致）、注册成功后自动登录、支持 onSuccess 回调（登录后自动续传战绩）、游客模式进入
- **启动检查** ensurePlayerAuth（main.js startGame 开头调用）：有 token 则验证；无效/无 token 弹登录窗（可游客进入）
- **提交战绩携带 token**：submitScore 改 POST { token, score, nickname }（不再传 name）；openScoreSubmit 已登录显示「以昵称提交」、游客点提交强制登录（登录后自动重开提交页）
- **排行榜适配**：玩家昵称展示（player_name）；用 user_id 匹配高亮当前玩家记录（rank-my-row 金色高亮）；不暴露用户名
- **HUD 账号徽标** updatePlayerAuthHUD：登录显示昵称+退出、游客显示登录入口；renderUI 末尾挂接同步
- **i18n**：新增 24 个 auth.* 双语文案 key（zh/en 各 24）

**涉及文件：** js/ui-overlay.js、js/i18n.js、js/main.js、js/ui.js、index.html（?v=2.5 → 2.6）、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 13 项全部 PASS（token 存取/注册 body/登录保存 token/验证/提交携带 token 无 name/用户名昵称校验/HUD 徽标登录与游客/排行榜 user_id 高亮/游客无 token/登录后 currentUser 更新）。

## 2026 年 8 月 · GitHub 推送准备（凭据脱敏 · dev-auth.js 不推送）

**背景：** 用户要求推送到 GitHub，但明确「不要泄露隐私（账户和密码）」。推送时 github.com:443 连接失败（网络不可达），commit 已生成待推送。

**凭据脱敏（避免公开仓库泄露开发者验证凭据）：**
- **js/dev-auth.js 加入 .gitignore 不推送**——该文件含开发者验证凭据（内置管理员账户名、主哈希、盐），本地/服务器保留使用，公开仓库不含；index.html 的引用保留（服务器上文件存在）
- **js/ui-overlay.js**：硬编码的管理员账户名与主哈希改为引用常量（DEV_MASTER_NAME / DEV_MASTER_HASH，带 typeof 保护；常量缺失时删除按钮不显示，安全降级）
- **Attention 文档**：更新日志与 AI_HANDOVER 中的账户名/哈希/密码相关描述全部改为中性表述（「内置管理员」「固定盐哈希」），具体值不出现
- **Attention/publish.ps1**：本地发布路径 `C:\Users\<用户名>\Desktop\DAS` 改为 `Join-Path $env:USERPROFILE "Desktop\DAS"`（通用化，不含用户名）
- **Attention/RELEASE_CHECKLIST.md**：示例路径改为 `<用户桌面>\DAS` 占位

**状态：** 本次所有改动（含脱敏）已提交为 commit b3efd02（23 文件），推送失败（github.com:443 超时，无代理可用）；后续网络可用时执行 `git push origin main` 即可。

**涉及文件：** .gitignore、js/ui-overlay.js、Attention/publish.ps1、Attention/RELEASE_CHECKLIST.md、Attention/Dark Age Saga更新日志.md、Attention/AI_HANDOVER

**验证：** `git grep` staged 树确认无账户名/哈希/明文密码残留；17 个 JS 语法检查通过。

## 2026 年 8 月 · 蓄力/突刺攻击本体统一伤害结算 + 断脊/雷刃攻击本体不触发

**背景：** 用户澄清：断脊（普攻附加目标15%上限物伤）与雷刃（每2次攻击闪电）是**攻击单位**的被动，攻击**本体**时不应触发。同时蓄力单位（斧兵/弩手/重斧兵/标枪手突刺）攻击本体此前只结算基础+部分 buff，凝血/妖刀/星痕等装备增伤缺失。

**修复（js/battle-engine.js）：**
- 抽取共享函数 `applyBaseAttackDamage(attacker, enemySide, baseDmg?)` 统一结算攻击本体伤害：基础 + tempAttackBonus 鼓舞 + nextAttackBonus 祭献 + 士兵首击×2 + nextAttackDouble 酒类翻倍 + 爱妃光环 + counterBonus + blazeBonusDmg + 星痕之杖法伤×1.5 + 妖刀低血×2 + 凝血之刃+1 + 血魔指环吸血；扣血后返回实际伤害，附双语日志。
- **断脊/雷刃不在此函数内**——攻击本体时不触发（与普攻路径的被动设计意图一致）；攻击单位路径（applyDamageWithSource）的断脊/雷刃逻辑保留不变。
- attackBase 重构为调用该函数（移除原重复的装备增伤/吸血代码段，避免双份加伤/双份扣血与未定义变量 `dmg`）。

**修复（js/skill-charge.js）：** 4 处攻击本体路径统一改调该函数：
- resolveAxemanCharge 斧兵蓄力（279）
- resolveCrossbowCharge 弩手蓄力（416）
- resolveHeavyAxemanCharge 重斧兵超蓄（554，enemySide = unit.superChargeBaseSide）
- performSpearmanThrustEffect 标枪手突刺（946，baseDmg = caster.dmgValue + 1）

**涉及文件：** js/battle-engine.js、js/skill-charge.js、index.html（?v=2.3 → 2.4 → 2.5）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 5 项全部 PASS：
- 攻击本体不触发被动：斧兵蓄力+断脊 → 3（hp 10→7）；弩手蓄力+雷刃第2次 → 3（hp 10→7）；重斧兵超蓄+断脊 → 4（hp 10→6）；标枪手突刺+断脊 → 4（hp 10→6）
- 攻击单位回归：剑士普攻+断脊 → 2+2=4（敌盾兵 life 10→6，断脊仍触发）

## 2026 年 8 月 · 攻击本体补齐全部增伤收益（装备特效 + 回归确认）

**背景：** 用户要求一并修复所有「攻击本体不受增伤收益」的问题。

**此前已修复：** 攻击本体应用纯 buff 增伤（tempAttackBonus 鼓舞 / nextAttackBonus 祭献 / 士兵首击×2 / nextAttackDouble 酒类翻倍 / 爱妃光环 / counterBonus 反击增伤）与炽炎射手蓄力（blazeBonusDmg）、基础装备增伤（凝血之刃+1 / 妖刀低血×2 / 星痕之杖×1.5）。

**本次补齐（js/battle-engine.js attackBase）：**
- **雷刃**：每第 2 次攻击本体触发闪电 +1 法伤（lightningCounter 计数与普攻路径一致）
- **断脊**：攻击本体附加目标生命上限 15% 物伤（本体上限 10 → +2，向上取整）
- **血魔指环**：攻击本体造成伤害后吸血（回血 = 伤害/2，禁疗/麻木者无效，同化者走共享池），附双语日志

**涉及文件：** js/battle-engine.js

**验证：** 17 个 JS 语法检查通过；VM 测试 7 项全部 PASS（雷刃第2次+1法伤/断脊+2/血魔指环吸血/tempAttackBonus 回归/源码断言三件装备特效接入）。

---
## 2026 年 8 月 · 确认弹窗层级修复（删除确认被排行榜压在下层）

**问题：** 排行榜（rank-overlay z-index 5000）内点击删除时，确认弹窗（custom-modal z-index 3000）被排行榜压在下层，看不到确认框。

**修复（css/style.css）：** 将 .custom-modal（确认/消息弹窗）从 3000 拆出单独提到 6000——显示在一切浮层之上（含排行榜 5000 / 结算 4000）；prepick/discard/pokedex/tutorial/test-panel 保持 3000 不变。

**层级链：** custom-modal(6000) > rank-overlay(5000) > recap-overlay(4000) > 普通浮层(3000)

**涉及文件：** css/style.css

**验证：** z-index 层级链断言通过（6000 > 5000 > 4000）；17 个 JS 语法检查通过。

---
## 2026 年 8 月 · 炽炎射手蓄力增伤对攻击本体生效

**问题：** 炽炎射手蓄力释放回合的攻击增伤（blazeBonusDmg，每次攻击+0/1/1法伤）只应用于普攻路径（performAttack），攻击本体（attackBase）未应用。

**修复（js/battle-engine.js）：** attackBase 伤害计算中补充 blazeBonusDmg 增伤（canApplyBonus 检查与普攻一致，按 dmgType 选 physical/magic），附双语日志「🔥 蓄力增伤：攻击本体 +N 法伤」。

**涉及文件：** js/battle-engine.js

**验证：** 17 个 JS 语法检查通过；VM 测试 5 项全部 PASS（蓄力增伤攻击本体生效/无蓄力无加成/普攻路径蓄力增伤保留回归）。

---
## 2026 年 8 月 · 攻击本体装备增伤 + 远程攻击本体越过中间单位

**1. 攻击本体时未触发装备增伤**
- 根因：attackBase 直接扣本体 hp，未经过 applyDamageWithSource 的装备增伤逻辑（凝血之刃/妖刀/星痕之杖对普攻/技能生效，但攻击本体不生效）
- 修复：battle-engine.js attackBase 扣血前应用装备增伤——凝血之刃物理+1 / 妖刀（敌方本体生命≤50%）物伤×2 / 星痕之杖法伤×1.5，与普攻/技能一致，附双语日志

**2. 绫罗（射程3远程）放出绫罗后在中线攻击本体被误判「前方有阻挡」**
- 根因：canAttackBase 的阻挡检查对**所有单位**生效（同列任意单位含中间单位均阻挡），但普攻路径（performAttack）远程只查距离不查中间阻挡——攻击本体与普攻不一致
- 修复：canAttackBase 远程单位（range≥2）可越过中间单位（与普攻一致），仅「城池行上的敌方单位」阻挡（需先消灭守城敌人）；近战（range≤1）保持原有全阻挡

**涉及文件：** js/battle-engine.js

**验证：** 17 个 JS 语法检查通过；VM 测试 9 项全部 PASS（攻击本体：凝血+1/妖刀低血×2/星痕×1.5/无装备无加成；远程越过中间阻挡/城上敌人仍阻挡/近战全阻挡）。

---
## 2026 年 8 月 · 提交战绩弹窗层级修复（被结算界面压在下层）

**问题：** 用户在结算界面点击提交战绩时看不到提交页——提交战绩弹窗（.rank-overlay）z-index 为 1200，而结算界面 .recap-overlay 为 4000，弹窗被压在下层无法显示/操作。

**修复（css/style.css）：** .rank-overlay z-index 1200 → 5000（高于 recap-overlay 4000 与其余浮层），排行榜/提交弹窗均在最顶层；DOM 顺序（body 追加）同时保证在结算之后。

**涉及文件：** css/style.css

**验证：** z-index 层级断言通过（rank 5000 > recap 4000）；17 个 JS 语法检查通过。

---
## 2026 年 8 月 · 提交成绩顺序最终确认 + 全量 JS 版本号刷新

**背景：** 用户再次反馈「提交成绩顺序问题在本地全卡组模式似乎没有解决」。核查确认：提交流程代码此前已按需求实现（点击提交战绩→立即显示提交页/取消或提交后回结算/取消可再提交/提交成功按钮变已提交只能继续），**未生效的根因是浏览器缓存旧版 JS**——index.html 只有 ui-overlay.js 带 ?v=2.2 旧版本号，且 targeting/dev-auth/equipment 等多次改动文件无版本号。

**改动：**
1. index.html：全部 17 个 script 标签统一加版本号 ?v=2.3，强制浏览器加载最新 JS（后续改动需同步递增）
2. ui-overlay.js openScoreSubmit 防御补强：开头检查 recap-submit 按钮已提交状态（disabled）时拒绝再次打开提交页（toast「战绩已提交，只能继续」），确保「已提交后只能继续」在所有路径生效

**涉及文件：** index.html、js/ui-overlay.js

**验证：** 17 个 JS 语法检查通过；VM 测试 9 项全部 PASS（点击提交战绩立即显示提交页且无继续按钮/取消回结算可再提交/提交成功回结算+按钮已提交禁用+不自动弹排行榜/已提交状态拒绝再开提交页）。

---
## 2026 年 8 月 · 点击敌方城池攻击本体不再误报「移动次数已用完」

**问题：** 射程3单位（如绫罗）在中线点击敌方城池攻击本体时，若 canAttackBase 为 false（前方有阻挡或点击列与单位不同列），handleCellClick 会落到移动路径，报「XXX 本回合移动次数已用完」。

**根因：** handleCellClick 仅在 `canAttackBase(unit)` 为 true 时走攻击本体分支，否则继续走 tryMoveUnit 移动逻辑——但城池格本不可进入/移动，提示错误。

**修复（js/targeting.js）：** 点击敌方城池行（row === enemyBaseRow）时绝不落入移动路径：
- 同列且可攻击（canAttackBase true）→ 正常攻击本体
- 同列但被阻挡/位置不符 → 明确提示「当前无法攻击敌方本体（前方有阻挡或位置不符）」
- 不同列 → 提示「请点击与单位同列的城池格来攻击本体」

**涉及文件：** js/targeting.js

**验证：** 17 个 JS 语法检查通过；VM 测试 10 项全部 PASS（射程3中线同列点击城池→攻击本体执行且不走移动/城下阻挡→明确提示不攻击不移动/不同列→同列提示/普通格→正常移动）。

---
## 2026 年 8 月 · 排行榜管理员删除分数记录（管理员）

**需求：** 管理员登录后，在排行榜每个分数项最右侧显示「删除」按钮，点击确认后删除该条记录。

**接口（后端稍后部署，前端已就绪）：**
- POST http://203.0.113.10/api_admin_delete.php
- 入参 { operator: 管理员账号, op_pass: DEV_MASTER_HASH（固定盐哈希）, target:记录主键 id }
- 鉴权与 api_dev_*.php 一致（后端验证 operator + op_pass）

**实现（js/ui-overlay.js + css/style.css）：**
- deleteRankingRecord(recordId)：fetch POST api_admin_delete.php（10s 超时、错误校验、返回 boolean）
- renderRankingModal：仅当 devIsVerified() 且当前用户为管理员时，表头追加「操作」列（5 列）且每条记录最右侧显示「删除」按钮；未登录/普通开发者 4 列无按钮
- 删除流程：点击「删除」→ showConfirmLocal 确认 → 调接口 → 成功：toast「记录已删除」+ 关闭当前弹窗 + fetchRankings 刷新最新列表；失败：toast「删除失败」+ 按钮恢复
- 记录无 id 字段时（后端 get_rankings2.php 需返回 id）：点击提示「该记录缺少ID，无法删除」且不调接口
- 样式：.rank-del-btn（红色小按钮，disabled 态）

**涉及文件：** js/ui-overlay.js、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 测试 15 项全部 PASS（未登录无删除按钮/管理员显示 5 列+每行删除/删除确认+POST body 校验 operator+op_pass+target/成功刷新+toast/失败 toast+弹窗保持/无 id 提示且不调接口）。

---
## 2026 年 8 月 · 开发者账号迁移到后端数据库（dev-auth API 化）

**背景：** 开发者账号原存 localStorage，换设备/清缓存丢失。后端已部署 4 个接口（http://203.0.113.10/api_dev_*.php），前端对接。

**改动（js/dev-auth.js）：**
- **移除 localStorage 账号存储**：DEV_STORE_KEY / devGetAccounts / devEnsureAccounts / devSaveAccounts / devRandomSalt 全部删除，本地不再存账号列表（旧数据残留不读取）
- **登录**：devLogin → fetch POST api_dev_login.php，入参 { user, pass }（pass 为固定盐哈希 devHashPassword(pass, 'das-master-v1')，与管理员主哈希同算法同盐，明文密码不出客户端）；失败/网络错误计数，网络失败不计入防爆破锁定
- **列表**：devListUsers → fetch GET api_dev_list.php，返回 [{name, admin}] 排序后渲染
- **添加/删除**：devAddUser / devRemoveUser → fetch POST api_dev_add.php / api_dev_remove.php，携带 { operator: 管理员账号, op_pass: DEV_MASTER_HASH, new_user, new_salt:'das-master-v1', new_hash } / { operator, op_pass, target }；仅管理员会话可操作（前端 + 后端双重校验）；master/self 保护保留
- **会话**：登录成功后仍存 localStorage DEV_SESSION_KEY（仅用户信息，刷新不失效）
- **错误提示**：所有操作明确 toast（网络错误/无权限/已存在/删除失败等，devRemoveReasonText 新增 network 分支）
- **API 封装**：devFetchApi（10s AbortController 超时、POST JSON/GET、网络失败返回 null）
- UI 调用方全部 async 化（doLogin / doAdd / renderList / 删除按钮）

**涉及文件：** js/dev-auth.js

**验证：** 17 个 JS 语法检查通过；VM 测试 23 项全部 PASS（管理员登录 fetch+哈希校验+会话持久化+本地无账号列表/失败计数+网络失败不计/开发者登录/列表 API/非管理员禁增删/管理员增删 body 校验 operator+op_pass+new_salt+new_hash/master 保护/会话恢复）。

---
## 2026 年 8 月 · 射程3单位城下攻击本体误判修复 + 提交成绩顺序修复

**1. 射程正前方3格单位在敌方城下攻击本体被误判「不能越过城下」**
- 根因：canAttackBase 用精确 targetRow 判断（射程3-4 单位只允许站在中线 row 2），单位站在敌方城下（row 1/3）时返回 false → handleCellClick 落到移动路径 → 触发「蓝方/红方单位不能越过另一方城下」提示
- 修复：battle-engine.js canAttackBase 改为射程范围判断——允许站在「敌方城下」到「射程对应行」之间的任意行攻击本体（蓝方 row ∈ [1, targetRow]，红方 row ∈ [targetRow, 3]），前方阻挡检查与「不可站敌方城池行」保留；射程1-2 单位仍只能城下攻击（原设计不变）

**2. 提交成绩顺序（本地全卡组）**
- 根因：提交成功后 setTimeout 800ms 自动调用 fetchRankings() 打开排行榜弹窗，打断「回到结算页面」流程（玩家看不到已提交状态）
- 修复：提交成功只关闭提交弹窗回到结算页面（「提交战绩」按钮变「✅ 已提交」禁用，只能继续）；排行榜改为玩家下次点击时刷新（fetch 已加 cache: no-cache 防缓存旧数据）

**涉及文件：** js/battle-engine.js、js/ui-overlay.js

**验证：** 17 个 JS 语法检查通过；VM 测试 11 项全部 PASS（射程3蓝方城下/中线可攻、row3拒绝、射程1保持原设计、红方对称、阻挡检查保留；提交成功弹窗关闭回结算、不再自动弹排行榜、按钮已提交）。

---
## 2026 年 8 月 · 联机卡死修复 + 移动端/英文残留修复（4 项）

**1. 联机卡死（严重）**
- 根因：上一轮在 networkHandleActionInner 加的「选目标状态门禁」误伤——客机使用需选目标的技能时，host 正在 awaitingSkillTarget，客机选择技能目标（cellClick/unitClick）的指令被门禁忽略 → 技能永久等待目标 → 联机卡死
- 修复：移除 awaitingSkillTarget/awaitingGlide/awaitingMirrorAttack/awaitingEquipmentTarget 门禁（客机选目标指令必须放行，各操作自身已有 awaiting 状态检查）；保留 isModalOpen 门禁（主机弹窗期间忽略客机操作，弹窗答案走 answer 消息不受影响）

**2. 结束回合选牌显示「预card」中文残留**
- 根因：prepick 标题走 translateText 短语翻译，「预牌」被拆成「预」+ phrase 表 [牌→card] → 「预card」
- 修复：prepick 普通/极速回合标题改用 trText 双语（英文准确，不依赖短语拆分）；phrase 表补 [预牌→Pre-Card][加入手牌→to your hand][请选择一张预牌加入手牌→Choose a Pre-Card to add to your hand]

**3. 提交战绩按钮英文化 + 结算界面中文残留**
- 补 phrase 表：[提交战绩→Submit Score][出牌数→Cards Played]；结算模板其余词（对局复盘/战绩统计/AI 点评/战术亮点/关键事件/指标/总回合数/击杀数/总伤害/本体伤害/技能使用/组合技/继续等）核查均有条目

**4. 装备商店移动端显示不佳**
- 根因：商店面板 inline max-width:720px 覆盖移动端媒体查询（窄屏溢出）；装备按钮固定 width:330px
- 修复：面板改 CSS 类 .equip-shop-panel（桌面 max-width 720 / ≤768 96% / ≤480 98%）；装备按钮 width:100%; max-width:330px 自适应

**涉及文件：** js/network.js、js/game-flow.js、js/i18n.js、js/equipment.js、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 测试 14 项全部 PASS（选目标指令放行且技能执行/isModalOpen 仍拦截/prepick 标题英文干净/提交战绩与出牌数英文化/结算模板无中文/装备商店 CSS 类与按钮自适应）。

---
## 2026 年 8 月 · 联机模式支持分数上传 + 提交流程优化

**需求1：联机全卡组模式也支持分数上传**
- 此前联机结束直接断开回模式选择，无结算界面。现改为：
  - networkNotifyGameOver(winnerSide) 发送 gameover 消息携带胜负结果；客机收到后先显示结算面板，点「继续」再断开回模式选择
  - 全部联机结束路径（攻击本体获胜 / 死亡回合平局胜负 / 投降 / 求和）统一：host 通知结果 → 双方各自显示结算面板 → 点继续后断开
  - 新增 networkEndedCleanly 正常结束标志：正常结束时忽略 conn close 的「对方已断开连接」断线流程，避免结算面板被提前打断（teardown 重置）
  - 联机结算面板提交弹窗：显示双方分数（🔵蓝方 X 分 🔴红方 Y 分），本端固定己方阵营（networkMySide），输入昵称提交自己的分数；热座保留阵营选择
  - 模式限制沿用：仅全卡池（gameMode==='full'）显示提交按钮，联机全卡池同样支持

**需求2：提交流程优化**
- 点击「提交战绩」→ 立即显示提交战绩页（无需再点继续）
- 提交页选择「取消」→ 回到结算页面，可再次点击提交战绩
- 提交成功 → 回到结算页面，「提交战绩」按钮变为「✅ 已提交」且禁用，只能点「继续」
- 实现：提交成功后 openScoreSubmit 通过 document.querySelector('.recap-submit') 更新结算面板按钮

**涉及文件：** js/network.js、js/game-flow.js、js/battle-engine.js、js/ui-overlay.js、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 测试 16 项全部 PASS（联机提交弹窗：双方分数可见/固定己方/提交己方分数/提交后按钮变已提交禁用；热座：阵营选择保留/取消关闭且可再次提交；gameover 携带 winnerSide/clean-end 标志/各结束路径传结果；英文无中文）。

---
## 2026 年 8 月 · 排行榜计分规则与模式区分

**背景：** 用户提出：分数怎么计算的？任何模式都可以上传吗？要不要区分？——原实现分数为玩家手动输入（可乱填刷分）、所有本地模式均可上传、无模式区分。

**改动：**
- **自动算分**（ui-overlay.js calcRankScore）：分数 = 胜负基础 + 速胜奖励 + 该方总伤害（上限封顶），提交时不再读取手动输入：
  - 胜方：100 + 速胜奖励（≤8回合 +40 / ≤12回合 +20 / 否则 0）+ 总伤害(≤30)
  - 败方：10 + 总伤害(≤10)
  - 平局：双方各 50 + 总伤害(≤20)
- **模式区分**：仅「全卡池模式」（gameMode === 'full'，标准竞技规则）在复盘界面显示「📤 提交战绩」按钮；自定义卡组 / 人机对战（难度可调、自组卡组，分数不公平）不显示、不可上传。后端接口无模式字段，无法在榜单上按模式筛选，故采用提交端限制
- **提交弹窗改造**（openScoreSubmit(winnerSide, stats)）：移除手动分数输入；显示本局结果摘要（哪方获胜/平局 + 回合数）；阵营选择（蓝方/红方，默认胜方，平局默认蓝方），切换时自动刷新分数；分数说明文案（分数 = 胜负基础 + 速胜奖励 + 伤害加成）
- 样式补充：.rank-side-btn（阵营按钮，active 高亮）/ .rank-match-result / .rank-score-label / .rank-score-note（含移动端适配）

**涉及文件：** js/ui-overlay.js、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 测试 19 项全部 PASS（算分公式：胜方速胜/败方/伤害封顶/长局无奖励/平局；提交弹窗：仅昵称输入/阵营按钮/胜方默认/自动分数/切换刷新/POST 用自动分；模式区分：full 显示提交、custom/ai 不显示；英文模式无中文）。

---
## 2026 年 8 月 · 排行榜过滤测试玩家记录

**需求：** 排行榜里显示的「测试」玩家记录删去（服务器数据中残留的测试条目）。

**实现：** ui-overlay.js renderRankingModal 渲染前过滤玩家名为「测试」的记录（trim 后精确匹配），其余记录正常显示；若过滤后为空则显示「暂无记录」。

**涉及文件：** js/ui-overlay.js

**验证：** 17 个 JS 语法检查通过；VM 测试 5 项全部 PASS（含测试记录被过滤/正常记录保留/全为测试显示暂无记录/带空格的测试名也过滤）。

---
## 2026 年 8 月 · 前端战绩查询（排行榜）功能

**需求：** 游戏主界面增加「🏆 排行榜」入口，点击展示服务器前 10 名玩家分数（排名/玩家名/分数/时间）；结算界面可提交战绩。

**接口（按指南）：**
- GET http://203.0.113.10/get_rankings2.php → JSON 数组（player_name/score/create_time），无数据返回 []，CORS 后端已处理
- POST http://203.0.113.10/save_score.php，Body {name:玩家名, score:数字}

**实现：**
- index.html：主界面 HUD 新增 rankBtn（data-i18n hud.rank：🏆 排行榜 / 🏆 Rankings）；ui.js 绑定 onclick → fetchRankings()
- ui-overlay.js：fetchRankings（GET + 10s AbortController 超时 + 失败 toast 降级不卡游戏）/ renderRankingModal（深色金色风格模态框，排名/玩家/分数/时间列，空数据显示「暂无记录」，ESC/遮罩/✕ 关闭）/ submitScore（POST + 超时 + 错误校验）/ openScoreSubmit（结算界面提交弹窗：昵称+分数，空昵称拦截，成功后 800ms 自动刷新排行榜）
- showRecapPanel 按钮行新增「📤 提交战绩」按钮 → openScoreSubmit
- css/style.css：.rank-overlay/.rank-modal/.rank-table/.rank-form-*（深色金色、玻璃效果、移动端 480px 适配）
- **安全**：玩家名/分数/时间一律 textContent 渲染（防 XSS 注入，不用 innerHTML 拼数据）；昵称截断 20 字符、分数取整非负
- **i18n**：弹窗全部 trText 双语（标题/表头/提示/按钮），玩家名等服务器数据保留原文

**涉及文件：** index.html、js/ui-overlay.js、js/ui.js、js/i18n.js、css/style.css

**验证：** 17 个 JS 语法检查通过；VM 集成测试 23 项全部 PASS（GET 请求+渲染/防注入 textContent/<script> 玩家名安全/时间 T 替换/空数据/网络失败降级/POST body 校验/提交成功自动刷新/空昵称拦截/英文模式 UI 无中文/按钮与绑定源码断言）。

**说明：** 接口为 HTTP，若游戏部署在 HTTPS 页面（如 GitHub Pages）浏览器会拦截混合内容请求，将显示「无法加载排行榜」提示（已降级处理，不影响游戏）；本地 file:// 或 HTTP 环境可直接使用。

---
## 2026 年 8 月 · 绫罗放绫罗/位移留绫罗范围修正（斜对角四格可选）

**需求：** 绫罗的「放绫罗」与「位移留绫罗」格子范围不正确——斜着的四格（斜对角）也应该可选。

**根因：** targeting.js handleDeclarativeGrid 的 filter 用曼哈顿距离判断：
- nearby1（放绫罗）：`dist > 1` 拒绝——只允许十字 5 格（自己+上下左右），斜对角四格被拒，与「九宫格」描述不符
- adjacent1（位移留绫罗）：`dist !== 1` 拒绝——只允许上下左右 4 格，斜对角被拒

**修复：**
- nearby1 改为切比雪夫判断 `abs(dr) > 1 || abs(dc) > 1` → 拒绝：允许完整 3x3 九宫格（含斜对角四格）
- adjacent1 改为 `dr > 1 || dc > 1 || (dr === 0 && dc === 0)` → 拒绝：允许周围一圈 8 格（含斜对角四格），原地不可
- 新增范围高亮（ui.js renderUI）：选格时 nearby1/adjacent1 格子紫色高亮提示可选范围（与旋风踢 distance2 高亮风格一致），让斜对角格可视化

**涉及文件：** js/targeting.js、js/ui.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 15 项全部 PASS（放绫罗对角格允许+攻击+1/远处拒绝/同格允许；位移留绫罗对角允许+攻击+1/原地拒绝/远处拒绝；UI 高亮与 filter 源码断言）。

---
## 2026 年 8 月 · 绫罗：放出绫罗的当回合攻击次数立即 +1

**需求：** 绫罗放出绫罗（放绫罗 / 位移留绫罗）的那个回合，攻击次数就应该 +1（原实现只在回合开始时按离身状态计算，放出的当回合要等下回合才生效）。

**改动：**
- skill-config.js 效果执行器：riluoRelease（放绫罗）与 riluoDash（位移留绫罗）在 riluoPlaced 置 true 后，`caster.attacksLeftThisTurn + 1` 立即生效，并加日志/toast（中英双语：攻击次数+1 / attack count +1）
- 语义说明：回绫罗（拾起）当回合不扣减攻击次数（保持 +1 直到下回合开始按离身状态重新计算）；回合开始重置（game-flow.js 603 行 `1 + extraAttacks + (riluoPlaced ? 1 : 0)`）保持不变
- 文案同步：cards.js 卡牌 desc、i18n.js 英文卡牌详情（takes effect immediately on the turn you release it / dash & leave）、skill-config 放绫罗/位移留绫罗技能描述均补充「当回合攻击次数+1」

**涉及文件：** js/skill-config.js、js/cards.js、js/i18n.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 17 项全部 PASS（放绫罗当回合+1/位移留绫罗当回合+1/回绫罗不扣减/回合开始重置仍按 riluoPlaced 计算/英文日志与 toast 干净/技能描述双语同步）。

---
## 2026 年 8 月 · 联系作者/开发者验证即时中英文切换 + 投降求和英文适配确认

**问题 1：联系作者与开发者验证未做即时中英文切换**
- 根因：模式选择页的 dev-verify-btn / contact-author 是动态创建元素，textContent 用 trText 在创建时求值一次，语言切换（setLanguage → applyI18n）只刷新 data-i18n 元素，这两个按钮不更新
- 修复：
  - i18n.js 字典新增 dev.entry（🔐 开发者验证 / 🔐 Developer）、dev.contact（📧 联系作者：959432841@qq.com / 📧 Contact: 959432841@qq.com）、dev.contact.copy（点击复制邮箱 / Click to copy email）
  - applyI18n 增加通用 data-i18n-title 支持（html 根元素除外，页面标题仍走 document.title）
  - decks.js：两个按钮改用 data-i18n / data-i18n-title + t()，语言切换即时生效

**问题 2：确认投降与求和英文适配**
- 核查结论：英文适配完整——死亡回合按钮文本与 title（renderUI 重建时按当前语言求值）、投降确认弹窗、求和弹窗（联机 handleDrawOffer）、showSelect 选项、AI 应答日志、联机发送提示全部 trText 双参；deathSideName 返回的中文「蓝方/红方」插值进英文模板后由显示层 translateText 兜底翻译为 Blue/Red（phrase 表已有条目）
- 无遗漏需修复；仅前次已补 phrase 表「投降/求和/投降请求」条目

**涉及文件：** js/i18n.js、js/decks.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 20 项全部 PASS——即时切换 7 项（初始中文→切英文 dev/contact/title 全变→切回中文）、投降求和英文 13 项（按钮文本+title/确认弹窗/求和弹窗/showSelect 选项/日志/deathSideName 插值兜底为 Blue/Red/联机提示）。

---
## 2026 年 8 月 · 新增内容英文词典同步核查（含 2 处补全）

**背景：** 用户要求核查近期全部新增内容（开发者验证 / 死亡回合投降求和 / 联系作者 / 纱琳定身 4 回合 / 凝血之刃物理化 / 联机异步修复 / 移动端优化）的英文词典与显示同步情况。

**核查结论：**
- **调用点双语**：全部新增文案均使用 trText(中文, English) 双参——逐文件正则核查（game-flow / dev-auth / ui-overlay / ui / decks）无单参调用；开发者验证面板、死亡回合按钮与日志、联系作者、门禁 toast 等英文模板完整
- **显示层兜底**：showToast / addLog / showConfirmLocal 显示前均过 translateText 短语级翻译；死亡回合文案中插值的「蓝方/红方」虽来自 deathSideName（返回中文），但 phrase 表已有 [蓝方→Blue][红方→Red]，英文模式下被兜底翻译为 Blue/Red
- **词典同步**：纱琳定身（CARD_DETAILS_EN：root for 4 turns）、凝血之刃（EQUIP_DESCS_EN / EQUIP_SHORT_EN：Phys DMG +1, Heal Block）均已同步；联机/移动端改动无新增用户可见文本

**本次补全（2 处）：**
- i18n.js ZH_EN_PHRASES 补 [投降→Surrender][求和→Offer Draw][投降请求→surrender request]——用于 tutorialBlock('投降'/'求和') 的英文兜底（教程模式实际不会进入死亡回合，属防御性补全）

**验证：** VM 英文模式集成测试 24 项全部 PASS——死亡回合 7 条文案、HUD 按钮、tutorialBlock 2 条、开发者验证 14 条、联系作者 2 条、纱琳卡牌详情、凝血装备详情全部无中文字符；5 个新增文件 trText 双参完整性检查通过；17 个 JS 语法检查通过。

---
## 2026 年 8 月 · 移动端显示优化（桌面端不受影响）

**原则：** 全部改动置于媒体查询内（≤768px / ≤480px / 手机横屏），桌面端（>768px 且非小高度窗口）样式零变化。

**新增元素移动端适配（此前缺失）：**
- 开发者验证入口（.dev-verify-btn）：右上角紧凑（padding 6x10 / 字号11 / 圆角8）+ 顶部安全区 calc(env(safe-area-inset-top))
- 联系作者（.contact-author）：右下角紧凑 + 底部安全区 + 超长邮箱截断（white-space:nowrap + ellipsis + max-width:100vw-16px）防窄屏溢出
- 开发者验证面板（.dev-auth-panel）：≤768 宽 94%、≤480 宽 96%；表单 label 减小、输入框 16px（iOS 聚焦不放大）+ 大 padding、按钮 12px padding 大触摸目标
- 死亡回合操作栏（.death-round-bar/.death-round-btn）：≤768 紧凑、≤480 与横屏 flex:1 平分宽度防溢出

**通用移动端交互优化：**
- 去除点击灰色高亮（-webkit-tap-highlight-color: transparent）
- 按钮类统一 touch-action: manipulation（防双击缩放延迟，含 mode-btn/dev-auth-btn/select-item 等）
- iOS 输入框聚焦不自动放大：开发者输入、图鉴/卡池/测试面板搜索框统一 16px 字号
- 搜索框窄屏自适应宽度（max-width 220px）
- 棋盘区域 -webkit-overflow-scrolling: touch（iOS 惯性滚动）
- 主操作按钮触摸目标增大（min-height 42px）
- toast 底部安全区（calc(60px + env(safe-area-inset-bottom))）

**手机横屏适配（max-height: 520px + landscape）：**
- 布局保持左右并排（棋盘+右栏），棋盘/单位/手牌/按钮/日志全部紧凑缩放（行 minmax(46px,13vh)），保证棋盘与操作区同屏可见
- 单位状态图标/底部行动条仅选中单位显示（节省空间，与竖屏 480px 行为一致）
- 快捷键提示/键盘标记隐藏

**涉及文件：** css/style.css（追加 3 个媒体查询块，原桌面与既有移动端规则未改动）

**验证：** CSS 括号平衡检查通过（584/584）；6 个媒体查询结构完整；17 个 JS 语法检查通过（本次无 JS 改动）；新增选择器与 HTML/JS 生成结构逐一核对存在。

---
## 2026 年 8 月 · 联机技能异步修复（Bug1-3）+ 性能优化（translateText 缓存 / renderUI 增量）

**Bug 1：技能异步未等待，主机技能未完成就推送快照，客机状态错乱**
- 根因：startDeclarativeSkill / _startDeclarativePhase2 / confirmDeclarativeMulti / confirmDeclarativeSkill / dispatchSkillTarget 及全部声明式 handler（Single/Multi/TwoStep/TwoStepGrid/Grid）内部用 `(async () => {...})()` fire-and-forget；useSelectedUnitSkill 返回同步值，AI 与联机主机不等待技能完成，renderUI → markDirty 推送中间态快照
- 修复：整条技能链 async 化——startDeclarativeSkill（含 preSelect await）、_startDeclarativePhase2（立即执行分支 await）、confirmDeclarativeMulti、confirmDeclarativeSkill、dispatchSkillTarget（await handler）、6 个 handler（IIFE 改直接 try/await）；useSelectedUnitSkill `return await`；network case 'confirmSkill' await；ai.js 全部 confirmDeclarativeSkill/dispatchSkillTarget 调用点 await
- **兜底**：全局 networkSkillBusy 计数（resolveSkillEffects/Multi/Grid 进入 +1、finally -1），networkPushState 检查 busy>0 时延迟 80ms 重推——即使 onclick 事件驱动路径无法 await，主机也不会在技能完成前推送中间态

**Bug 2：客机在主机弹窗期间仍可操作**
- 根因：isModalOpen 是本地 UI 状态，序列化强制 false 不跨端同步，客机不知道主机弹窗/选目标，继续发指令
- 修复：快照顶层新增 hm 标志（isModalOpen / awaitingSkillTarget / awaitingGlide / awaitingMirrorAttack / awaitingEquipmentTarget），客机 networkApplyState 存 networkHostModalOpen，networkGate 客机+主机忙 → 'block'（不转发）；networkHandleActionInner 开头纵深防御（主机弹窗/选目标中忽略客机操作指令，弹窗答案走 answer 消息不受影响）；teardown 重置标志

**Bug 3：AI 不等待技能完成** —— 随 Bug 1 修复自然解决：ai.js 1951 已 await useSelectedUnitSkill，技能链 async 化后 AI 在技能完成前不再继续行动

**优化 1：translateText 翻译缓存**
- zh→en 结果 Map 缓存（上限 5000 条，超限重建防膨胀），语言切换 setLanguage 清空；高频日志/toast/渲染文案不再反复遍历 ~1500 条短语表

**优化 2：renderUI 棋盘增量渲染**
- 15 个格子元素首次创建后缓存（_gridCellCache），后续 renderUI 仅重置样式与单位内容（保留 coord 与 onclick），省 createElement/appendChild/onclick 重绑开销；单位/手牌内容仍按状态重建

**涉及文件：** js/skill-config.js、js/targeting.js、js/network.js、js/ai.js、js/i18n.js、js/ui.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 29 项全部 PASS（技能链全部 async/网络弹窗 hm 序列化与门禁/applyState 与 teardown/networkSkillBusy 计数/翻译缓存命中与切换清空/renderUI 5x3 缓存与 cell 复用+单位渲染）；另附独立调试验证 9 项全绿。

---
## 2026 年 8 月 · 修复 5 个战斗结算 Bug

**Bug 1：断脊在纯技能中错误触发**
- 症状：琴魔蓄力释放（game-flow releaseQinmo）、双剑延迟AOE（game-flow 延迟横扫）、风女风暴冲击（skill-config windGirl 技能）调用 applyDamageWithSource 时 source 未带 fromSkill，被断脊误判为普攻，额外附加目标15%上限物伤
- 修复：3 处技能调用 source 改为 { ...施法者, fromSkill: true }（id 不变，装备判定不受影响，仅断脊/霜痕等按 fromSkill 区分的逻辑正确跳过）

**Bug 2：霜痕对技能伤害不触发冰冻**
- 症状：装备描述为「攻击后冰冻命中的敌人」，但代码 `!source.fromSkill` 排除了技能伤害
- 修复：移除 fromSkill 排除（技能伤害也触发冰冻）；同时加 `_iceGripPendingConsume` 防重入——AOE 技能一次伤害链只冰冻首个目标（避免 AOE 全冰冻），延迟消费机制保持不变

**Bug 3：弱化效果未作用于技能伤害**
- 症状：弱化（weakenedTurns）只在普攻入口 performAttack 拦截，技能伤害直接调 applyDamageWithSource 绕过检查
- 修复：applyDamageWithSource 开头统一拦截「来源单位被弱化 → 伤害无效」（日志「📉 技能伤害无效」）；蓄力单位（斧兵/弩手/重斧兵/双剑）豁免，与普攻拦截逻辑一致；手牌技能假体（无 weakenedTurns）不受影响

**Bug 4：猎人亡语异步未等待，导致弹窗失效**
- 症状：triggerDeathPassive 对 execute 亡语用 `(async () => { await hunterExecute() })()` fire-and-forget。猎人死于 AI 回合时，弹窗期间 AI 流程继续并可能结束回合（aiActing 翻转），showSelectLocal 的 `wasActing && !aiActing` 检测把玩家选择判为 -1 → 秒杀被跳过/弹窗失效
- 修复：removeUnit / triggerDeathPassive / triggerPlagueDeath / killAllAssimilators / popUnit 全部 async 化，猎手亡语改为 `await hunterExecute(unit, deathCol)`；全部 17 处 removeUnit 调用点与 killAllAssimilators/popUnit 调用点补 await（跨 battle-engine / game-state / game-flow / skill-config / network），确保死亡链等待弹窗完成

**Bug 5：护身符触发绝对免疫后未清除 pendingDeath 标志**
- 症状：目标在无敌状态受到致命伤（pendingDeath=true）后，护身符触发免疫致命伤并进入绝对免疫，但 pendingDeath 未清除 → 无敌结束时被误判死亡
- 修复：护身符主路径（applyDamageWithSource）与鼠疫路径（triggerPlagueDeath）触发时补 `pendingDeath = false`

**涉及文件：** js/battle-engine.js、js/game-flow.js、js/skill-config.js、js/game-state.js、js/network.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 17 项全部 PASS（断脊普攻触发+技能不触发/霜痕技能冰冻+防重入/弱化技能无效+蓄力单位豁免/猎手亡语弹窗出现并完成处决/护身符免疫+清 pendingDeath+绝对免疫/源码断言 await 化）。

---
## 2026 年 8 月 · 凝血之刃：仅物理伤害+1（法伤不加），禁疗逻辑保留

**目标：** 凝血之刃改为仅物理普攻/技能+1，法伤普攻/技能不加；禁疗（noHeal = true）逻辑保留不变。

**改动：**
- **结算判定**（js/battle-engine.js applyDamageWithSource）：新增「凝血之刃：仅物理伤害（普攻/技能）+1」——按 `effectiveDmgType === '⚔️'` 判断，物理普攻与物理技能都 +1，法伤普攻/法伤技能（含物理单位施放的固定法伤技能 dmgTypeOverride=🔮）均不加；加 log「🩸 凝血之刃：物理伤害+1」
- **移除佩戴即改 dmgValue**（js/equipment.js）：删除原 `apply: unit.dmgValue+1`（该实现会让法伤单位也 +1，且死亡/换装不还原），装备描述/短名更新为「物理伤害+1（普攻/技能），法伤不加」
- **禁疗保留不变**：battle-engine.js noHeal 触发条件（装备=凝血之刃 且 非技能伤害 且 伤害>0 → 目标 noHeal=true）原样保留——普攻命中（物理或法伤）都触发禁疗，技能不触发
- **AI 估值**（js/ai.js）：原已按 `attacker.dmgType === '⚔️'` 加 1，与结算一致，无需改动
- 文案同步：js/i18n.js 英文装备描述（Phys DMG +1（normal attacks & skills）, magic unchanged）与短名（Phys DMG +1, Heal Block）

**涉及文件：** js/battle-engine.js、js/equipment.js、js/i18n.js

**验证：** 17 个 JS 语法检查通过；VM 集成测试 14 项全部 PASS（物理普攻+1/物理技能+1/法伤普攻不加/法伤技能不加/物理单位固定法伤技能不加/未佩戴无加成/普攻触发禁疗+技能不触发+noHeal 拦截治疗/治疗恢复/AI 估值物理+1法伤不加）。

---
## 2026 年 8 月 · 联系作者 + 死亡回合投降/求和 + 纱琳定身改为4回合

**1. 模式选择页右下角「联系作者」**
- 固定显示「📧 联系作者：959432841@qq.com」，点击复制邮箱（navigator.clipboard，不可用时降级隐藏 textarea + execCommand），toast 提示已复制
- 实现：js/decks.js（showGameModeSelect 右下角 contact-author 元素 + copyAuthorEmail 函数）、css/style.css（.contact-author）

**2. 死亡回合（>=25大回合）主动投降 / 申请求和**
- 进入死亡回合且双方仍可击败对方本体时，回合栏下方常驻显示「🏳️ 投降」「🤝 求和」两个按钮（ui.js renderUI 渲染 deathRoundBar，gameState.deathRoundActive 标记）
- **投降**：确认后对方获胜 → 复盘 + 回到模式选择。热座先选投降方（蓝/红）；人机默认玩家阵营；联机客机把本方投降指令直发主机重放（不经过回合门禁）
- **求和**：需对方同意才平局。热座选发起方后向另一方确认；人机 AI 按血量判断（血量不吃亏即同意，否则 30% 同意）；联机走现有远程弹窗转发（networkPromptSide=接受方 → showConfirm 转发到客机/主机本地），接受方同意则平局，拒绝则继续
- 结束路径复用死亡回合判定：finishGameBySurrender(投降方)/finishGameByDraw()，联机时主机 networkNotifyGameOver + networkDisconnect，本地 showRecapPanel(获胜方/-1) + startGame
- 实现：js/game-flow.js（requestSurrender/requestDraw/handleDrawOffer/aiAcceptDraw/finishGameBySurrender/finishGameByDraw/deathSideName）、js/network.js（action case surrender/drawOffer）、js/ui.js、js/game-state.js（deathRoundActive 字段）、css/style.css（.death-round-bar/.death-round-btn）

**3. 纱琳定身（格子、敌人）回合统一改为 4**
- 敌人定身 shaLinBindTurn 由 3 改为 4（skill-config.js setShaLinBind）；定身格 turnsLeft 保持 4；踏入定身格沿用格子剩余回合
- 同步更新文案：skill-config.js 技能描述与生效日志、cards.js 卡牌 desc、i18n.js 英文卡牌详情（root for 4 turns）

**涉及文件：** js/decks.js、js/game-flow.js、js/network.js、js/ui.js、js/game-state.js、js/skill-config.js、js/cards.js、js/i18n.js、css/style.css

**验证：** 17 个 JS 语法检查通过；全量 VM 集成测试 27 项全部 PASS（联系作者元素+复制/纱琳定身4回合+格子4回合+4次递减解除/死亡回合栏显示与移除/热座投降与求和同意拒绝/人机AI求和/联机客机转发投降与求和/主机求和弹窗/主机重放客机 action/投降取消）。

---
## 2026 年 8 月 · 开发者验证系统（测试模式门禁）

**需求：** 模式选择页右上角新增「开发者验证」入口；登录后才能使用测试模式；最高权限管理员可添加/删除其他开发者账号。

**账号与权限：**
- 最高权限管理员：**内置管理员**（不可删除、不可改名、不可被覆盖；代码中不出现明文密码，仅存加盐迭代哈希）
- 管理员登录后可添加 / 删除其他开发者账号；普通开发者仅可登录并使用测试模式

**防注入 / 安全设计（纯前端无后端，按防 SQL 等价防护实现）：**
- 输入白名单校验：用户名仅允许中英文/数字/下划线/连字符（2-20 字符），密码 4-32 字符且拒绝全部控制字符——引号、分号、尖括号、空格等注入字符一律拒绝
- 密码不落明文：FNV-1a 32 位 + 盐 + 1000 轮迭代哈希存 localStorage（das_dev_accounts），UI 展示用户名一律 textContent，杜绝 HTML 注入
- 防爆破：连续 5 次登录失败锁定 60 秒
- 会话持久化：登录后写入 localStorage（das_dev_session），刷新不失效，面板内可退出登录

**UI 与门禁：**
- 模式选择页右上角固定「🔐 开发者验证」按钮（js/decks.js showGameModeSelect + css dev-verify-btn）
- 验证面板：登录表单 / 身份徽章 / 退出登录 / 添加开发者（用户名+密码+确认）/ 开发者列表（管理员视图）；ESC 关闭
- 测试模式门禁：未完成验证时点击测试模式 → toast 提示 + 自动弹出验证面板（js/ui-overlay.js openTestPanel 首行检查）

**涉及文件：** 新增 js/dev-auth.js（i18n.js 之后加载）；js/decks.js、js/ui-overlay.js、index.html（script 标签）、css/style.css、Attention/check.ps1（17 个文件）

**验证：** 17 个 JS 语法检查通过；VM 运行时测试 46 项全部 PASS（登录/防注入 6 类恶意输入/大小写不敏感/管理员增删/权限边界/防爆破锁定/会话持久化/UI 冒烟/门禁拦截与放行）。

---
## 2026 年 8 月 · 各浮层增加 ESC 关闭

**新增 ESC 关闭的界面（之前只能点按钮）：**

- 确认/消息弹窗（custom-modal）：showConfirmLocal ESC = 取消（resolve false）、showMessage ESC = 关闭
- 预牌选择（prepick1/prepick2）：ESC = 取消结束回合/放弃新牌
- 卡组构建器（deck-builder）：ESC = 返回（resolve back）
- 预设选择器 / 卡组导入 / 卡组导出：ESC = 关闭
- 复盘面板（recap-overlay）：ESC = 关闭
- 战前装备选择（showEquipmentSelect）：ESC = 取消

**实现：** game-state.js 新增通用 addEscClose(onEsc) 工具（注册 document keydown 监听，返回移除函数，浮层关闭时自动清理，避免监听泄漏）；各浮层在 append 后注册、确认/取消/关闭按钮同时移除监听。

（此前已支持 ESC：测试面板/图鉴/卡池/教程/图鉴详情/技能取消/滑步/镜像攻击/装备穿戴取消）

**涉及文件：** js/game-state.js、js/game-flow.js、js/decks.js、js/equipment.js、js/ui-overlay.js

**验证：** 16 个 JS 语法检查通过；ESC 运行时测试 10 项（工具/确认弹窗关闭+resolve false/消息关闭/卡组构建器返回）全部 PASS。

---

## 2026 年 8 月 · 重新设计预设卡组（修正放错等级的卡）

**症状：** 自定义卡组界面少牌——预设填充后部分卡未出现在列表中。根因：预设卡组里的「旗手」实际是 3 级卡，却被放在 g2（2 级），构建器按等级分组填充时（grouped[g] 只含该等级卡）被静默跳过。

**修复：** 按 CARD_LIBRARY 实际等级重新设计全部 5 套预设卡组：

| 预设 | g1 (1级10张) | g2 (2级15张) | g3 (3级20张) |
|------|------|------|------|
| 1 均衡推进 | 重斧兵/骑士/枷锁猎手/猫/爱神/参谋/血舞/国王/三刀/火神 | 调酒师/斧兵/大力士/塞壬/号角兵/弱化师/鹰眼/中医/护援兵/武器商/双剑/暴食者/反击兵/标枪手/机车党 | 士兵/弓箭手/猎人/酒鬼/守卫/鼓手/净化师/牛仔/显眼包/通讯员/护盾/狂战士/盾兵/奴隶/巫师/爱妃/禁卫/弩手/戟兵/剑客 |
| 2 快攻速推 | 骑士/猫/爱神/血舞/参谋/斩月/公主/三刀/重斧兵/纱琳 | 斧兵/大力士/双剑/暴食者/武器商/号角兵/弱化师/鹰眼/追刃/护援兵/无中生有/银运/骷髅/超雄/机车党 | 士兵/弓箭手/蟑螂/猎人/酒鬼/鼓手/催眠师/净化师/牛仔/显眼包/通讯员/奴隶/巫师/爱妃/禁卫/风兵/火人/替罪羊/费者/盾兵 |
| 3 控制锁场 | 骑士/枷锁猎手/猫/爱神/纱琳/参谋/血舞/国王/斩月/公主 | 调酒师/斧兵/超雄/大力士/塞壬/号角兵/弱化师/鹰眼/中医/护援兵/稻草人/鼠疫/魔女/琴魔/风女 | 士兵/弓箭手/猎人/酒鬼/守卫/鼓手/催眠师/净化师/显眼包/通讯员/护盾/狂战士/盾兵/奴隶/巫师/爱妃/禁卫/火人/替罪羊/四眼仔 |
| 4 法术炮台 | 重斧兵/骑士/枷锁猎手/猫/爱神/纱琳/参谋/血舞/斩月/公主 | 调酒师/斧兵/超雄/大力士/塞壬/号角兵/弱化师/鹰眼/中医/魔女/双剑/银运/骷髅/鼠疫/同化师 | 士兵/弓箭手/蟑螂/猎人/酒鬼/守卫/鼓手/催眠师/净化师/歌女/显眼包/通讯员/护盾/狂战士/盾兵/奴隶/巫师/爱妃/禁卫/法师 |
| 5 铺场大军 | 猫/爱神/纱琳/血舞/参谋/军营/国王/斩月/公主/枷锁猎手 | 调酒师/斧兵/超雄/大力士/塞壬/号角兵/弱化师/鹰眼/中医/护援兵/暴食者/双剑/骷髅/机车党/风女 | 士兵/弓箭手/蟑螂/猎人/酒鬼/守卫/鼓手/催眠师/净化师/牛仔/显眼包/通讯员/护盾/狂战士/盾兵/奴隶/巫师/爱妃/禁卫/旗手 |

**涉及文件：** js/decks.js（PRESET_DECKS）

**验证：** 16 个 JS 语法检查通过；31 项校验（5 套 × g1/g2/g3 长度 10/15/20 + 每张卡实际等级匹配 + 无重复）全部 PASS。

---

## 2026 年 8 月 · 修复人机对战 3 个 Bug（中医技能/无中生有/自定义卡组）

**Bug 1：AI 中医治疗技能无法释放** — zhongyiHeal 为多选（maxSelect:3）但缺 confirmButton，场上友方不足 3 个时 AI 无法确认释放、卡住后强制取消。修复：skill-config.js zhongyiHeal 添加 confirmButton: true（未达上限可手动确认）。

**Bug 2：AI 手牌 5 张时不用无中生有** — 使用条件 `hand.length <= handMax - 2`（≤4）过于保守。修复：ai.js 改为 `handMax - 1`（≤5，useWuzhong 内置溢出弃牌兜底）。

**Bug 3：人机对战不支持自定义卡组** — showAISetup 仅有全卡池/预设。采用方案 B 完整支持：showAISetup 新增「🎯 自定义卡组」按钮（i18n ai.deck.custom）；main.js AI 分支新增 custom 流程——玩家用 showDeckBuilder 构建卡组，AI 使用同一卡组（双方同卡池，与预设模式一致）。

**涉及文件：** js/skill-config.js、js/ai.js、js/decks.js、js/main.js、js/i18n.js

**验证：** 16 个 JS 语法检查通过；10 项校验（confirmButton/multi 保留/条件 -1/旧条件移除/custom 按钮/高亮/main 分支/i18n 双语/模拟选卡）全部 PASS。

---

## 2026 年 8 月 · 卡组构建器增强：未识别卡名提示 / 预设覆盖确认 / 截断卡名明细

**本次改动（js/decks.js）：**

1. **applyDeck（导入分享码）未识别卡名列表**：分享码中包含不存在/已改名的卡（旧版分享码）时逐张跳过并收集，导入后提示「⚠️ 以下卡名未识别，已跳过：xxx、yyy」（中英双语）
2. **预设选择器覆盖确认**：点击预设时若当前卡组已有选卡，先弹 showConfirm「当前卡组已有选卡，使用预设将覆盖现有选择，确定继续吗？」确认后才覆盖
3. **截断明细提示**：预设填充与导入的截断逻辑（超限时）提示改为列出**被移除的具体卡名**：「已自动移除：反击兵、机车党」

**验证：** 16 个 JS 语法检查通过；代码结构 4 项 + 逻辑模拟 7 项（未识别收集/截断 15/removed 3/提示生成/hasSelection）全部 PASS。

---

## 2026 年 8 月 · 修复：预设卡组 2 级卡超限被静默截断

**症状：** 自定义卡组/人机对战（预设卡组）点击「📋 预设」后，2 级卡（史诗）无故丢失——PRESET_DECKS 的 g2 数组为 17-18 张，超过自定义卡组 2 级上限 15 张，被静默截断（只保留前 15 张，如「反击兵」「机车党」消失）。

**修复：**

- 方案 A（核心）：PRESET_DECKS 5 套预设 g2 精确缩减为恰好 15 张（g1=10/g3=20 不受影响）
- 方案 B（防御）：showPresetSelector 与 applyDeck（导入分享码）的截断逻辑加入长度校验 + showToast 提示（`⚠️ 预设卡组 2 级超出上限 15 张，多余的卡已被自动移除`），版本差异导致的超限不再静默

**涉及文件：** js/decks.js（PRESET_DECKS g2 + 两处截断防护）

**验证：** 16 个 JS 语法检查通过；预设数据规则（g1=10/g2=15/g3=20）+ 填充 + 截断防护 6 项全部 PASS。

---

## 2026 年 8 月 · 全卡池模式改为双方共用一套卡池

**改动内容：**

- 全卡池模式（resetGame(null, null)）不再为双方各生成一套卡组副本，改为**双方共用同一个 deck 数组引用**（initSharedPool）：
  - 开局生成一套完整卡池（CARD_LIBRARY 按 grade 上限 1级×1/2级×2/3级×3）并洗牌一次
  - 双方各自从公共池抽初始手牌 3 + 预牌堆 3（手牌/预牌互不共享，只共享 deck）
  - 弃牌/爆牌/死亡回牌都回到公共池（deck.push 天然生效），可能被对方抽到
  - 预牌堆补牌（deck.shift）从公共池取
- 卡池查看器（📚 卡池）：共享后统计天然正确（一个池减去双方占用，不再出现负数）；文案由「双方共享卡池」改为「公共卡池」
- 自定义/预设卡组模式不受影响（仍各自独立卡组）
- 联机：deck 共享引用在主机权威下成立（主机序列化整个数组给客机，客机恢复内容一致；客机乐观流程只回传选择索引，实际抽补由主机执行）

**涉及文件：** js/game-state.js（新增 initSharedPool）、js/decks.js（resetGame 全卡池共享分支）、js/ui-overlay.js（卡池文案）、js/i18n.js（公共卡池词条）

**验证：** 16 个 JS 语法检查通过；共享池单元测试 10 项 + 完整游戏流程 E2E 9 项（共享引用/手牌预牌独立/弃牌回池双方可见/对方抽牌本方可见/卡池剩余非负/自定义模式独立）全部 PASS。

---

## 2026 年 8 月 · 联机模式全面审查：修复快照覆盖弹窗锁 / 重放并发 / 弹窗应答兜底

**审查发现的 3 个新问题及修复：**

1. **快照覆盖客机弹窗锁**：networkSerializeState 强制 isModalOpen=false（避免跨端锁冲突），但客机 networkApplyState 用 data.g 整体覆盖 gameState——客机正在显示防御弹窗（护盾/血舞）时收到快照，本地弹窗锁被清掉，弹窗期间可操作。修复：networkApplyState 保留客机本地 isModalOpen。
2. **主机重放客机操作并发**：networkHandleAction 不 await 异步操作（handleCellClick/handleUnitClick/endTurn/useSelectedUnitSkill 等内部有 await 挂起），多个 action 重放可能并发执行导致状态竞争。修复：改为串行队列（networkActionChain），逐个 await 执行。
3. **客机弹窗异常无应答**：networkOnPrompt 弹窗逻辑无 try/catch，客机端弹窗抛错时 answer 不发送，主机端 await 卡满 40s 超时。修复：try/catch 兜底，异常也回 answer=-1。

**验证：** 16 个 JS 语法检查通过；网络审计 6 项（快照锁保留/空闲锁复位/队列结构/async 重放/操作锁/应答兜底）全部 PASS。

---

## 2026 年 8 月 · 修复：联机弹窗转发错方 + 等待对方决策时可继续操作

**症状：**

- 联机模式：某方点击结束回合时，确认弹窗可能弹在另一方界面，而点击方不弹
- 联机模式：某方回合等待对方操作（护盾抗伤、血舞抵挡等防御弹窗）期间，等待方可继续操作

**根因：**

- 操作入口（unitClick/cellClick/手牌/技能/结束回合等）均经 networkForward 转发，但 networkForward 不检查 gameState.isModalOpen——主机等待对方防御弹窗（isModalOpen=true 仅逻辑锁）期间仍可点击操作
- showConfirm/showSelect/showPrepickPanel 开头 if(gameState.isModalOpen) return 提前返回时不清空 networkPromptSide——残留值导致下一次结束回合确认按错误决策方转发到对方

**修复：**

- network.js networkForward 开头增加 if(gameState.isModalOpen) return true：联机等待对方决策弹窗期间锁定本端全部操作（吞掉点击）
- game-flow.js showConfirm/showSelect/showPrepickPanel/showPrepickPanel2 的弹窗提前返回分支先清空 networkPromptSide，杜绝残留转发错方

**验证：** 16 个 JS 语法检查通过；联机模拟 6 项（转发锁定/消费/拦截/解锁/本地显示/残留清理）全部 PASS。

---

## 2026 年 8 月 · 日志/toast/弹窗消息模板 100% 人工翻译（零中文残留）

**本次改动：全部 showToast/addLog/showMessage/showConfirm 含中文调用（1006 处）改为 trText(中文模板, 英文模板) 包裹**

### 实现方式

- 自动生成：对 851 个唯一模板，插值（${}）保护后经短语词典翻译主干生成英文模板，自动应用 950+ 处；插值表达式原样保留（运行时展开的中文由咽喉层 translateText 二次翻译）
- 人工精修：73 个顽固模板（悬赏兑现/护盾抵消/摔投/纱琳定身/武器商加持等）逐个人工撰写英文
- 词典扩充：补充 200+ 组合词条（被消灭/已用完/替伤伤害/外来护盾/受法伤/回绫罗/摔落位置/下咒等）
- 逻辑兼容：categorizeEvent/detectTactic 增加英文关键词镜像（复盘分类不失效）；showMessage 结束消息判断改为中英双语正则（AI 对战结束消息不再被跳过）

### 结果

- 未翻译的中文消息调用：**0**（全量源码扫描确认）
- en 模式日志/toast/弹窗全部英文：Action Jam takes effect! Heavy Axeman's attack was negated! / Game Start! both sides start with 3 mana, cap 15 / Restart the game? All match progress will be lost!
- zh 模式完全不变（trText 原样返回中文）

**涉及文件：** 全部 15 个 js 文件（消息调用点 trText 包裹）、js/i18n.js（词典扩充）、js/game-state.js（categorizeEvent/detectTactic 双语）、js/game-flow.js（showMessage 判断）

**验证：** 16 个 JS 语法检查通过；100% 专项测试（en 日志零中文/zh 原样/confirm/图鉴/装备）+ 逻辑测试（英文消息分类/战术识别/结束消息判断）全部 PASS。

---

## 2026 年 8 月 · 全面核查：残留中文清零 + Attention 文档同步

**全面扫描所有渲染路径（innerHTML/innerText/textContent/placeholder/title）后修复的遗漏：**

- ui.js：镜中人换位按钮（换位/换位(已用)）、状态图标 title 词条补全（秒杀已用/首击加成/已变形/复活甲待机/本回合被位移/下次攻击翻倍等，24 个状态图标 title 全部英文）
- ui-overlay.js：镜像变形搜索框 placeholder（搜索单位名称）
- decks.js：卡组导入/导出面板整体接入 translateText（输入卡组名称/粘贴分享码/房间码等 placeholder）；保存卡组列表删除按钮 title 单独翻译（不误翻用户自定义卡组名）
- i18n.js：关闭大写（close→Close）、补 已用/首击/待机 等词条
- 验证：16 个 JS 语法通过；状态图标 12 项、模式选择回归 5 项、E2E 全过；日志/toast 字符覆盖 96.3%；81 卡详情/装备名/装备介绍/装备短介绍/教程/技能标签全部零中文

**涉及文件：** js/i18n.js、js/ui.js、js/ui-overlay.js、js/decks.js

---

## 2026 年 8 月 · 修复：装备名/介绍本地化遗漏（战斗商店卡片 + 单位装备 tooltip）

**本次改动：**

- 战斗中装备商店（showEquipmentShop）卡片：装备名 nameLine 改用 translateText()，介绍 descLine 改用 equipDescDisplay()（之前直接用原文，完全未翻译）
- 单位装备图标 tooltip（getEquipmentDisplay）：返回翻译后的 name/desc（en 时），悬停单位装备图标显示英文名 + 完整人工翻译介绍
- 验证：商店卡片三元素（名/短介绍/介绍）、单位 tooltip、14 件装备名全部英文无中文

**涉及文件：** js/equipment.js（nameLine/descLine/getEquipmentDisplay）

**验证：** 16 个 JS 语法检查通过；装备显示 7 项校验全部 PASS。

---

## 2026 年 8 月 · 修复：测试模式/装备商店本地化 + 图鉴详情完整信息

**本次改动：**

- 测试模式面板（openTestPanel）：标题/调试工具/清除所有单位/无限费开关/添加手牌/等级筛选/关闭 全部接入翻译
- 装备商店：新增 EQUIP_SHORT_EN（14 件装备短介绍），shortLine 与 AI 商店选项改用 equipShortDisplay()
- 图鉴详情 EN 分支：修复"太简单"问题——有被动的卡显示完整 desc（而非只显示被动名）；被动+技能卡按 Skill:/Active: 拆分完整展示；仅技能卡显示完整技能描述
- 补充测试模式/日志高频词条（调试工具/清除所有单位/无限费/添加手牌等）

**涉及文件：** js/i18n.js（EQUIP_SHORT_EN + 词条）、js/ui-overlay.js（测试面板包裹、图鉴 EN 分支）、js/equipment.js（short 显示）

**验证：** 16 个 JS 语法检查通过；测试面板/装备商店/图鉴详情 10 项 + 冒烟 5 项全部 PASS。

---

## 2026 年 8 月 · 英文 100% 干净覆盖（人工翻译内容字典）

**本次改动：为全部用户可见内容人工撰写英文翻译，切换 English 后图鉴/单位名/日志/toast/教程/装备/技能/复盘不再中英混杂**

### 新增内容字典（js/i18n.js）

| 字典 | 内容 | 接入点 |
|------|------|--------|
| CARD_DETAILS_EN | 81 张卡 desc/passive/skillDesc 完整人工翻译（零中文残留） | 图鉴详情（showPokedexDetail EN 分支）、手牌被动名（cardPassiveText） |
| CARD_SKILL2_EN | 双技能卡第二技能描述（影舞姬/绫罗） | cardSkillDescDisplay |
| SKILL_LABELS_EN | 43 个技能按钮 label 英译 | getSkillBtnText |
| EQUIP_DESCS_EN | 14 件装备描述 | equipDescDisplay（装备商店） |
| TUTORIAL_STEPS_EN | 13 步新手引导英文（title/text/buttonText） | tutorialStepDisplay |
| TUTORIAL_QUICK_EN | 速查教程整页英文版 | showTutorial |
| 短语词典扩充 | 日志/toast/复盘/AI 策略高频词 + 长模板精确翻译（~1200 条） | translateText 咽喉入口 |

### 效果

- 图鉴详情：81 张卡描述/被动/技能全部零中文残留
- 关键日志/toast：Restart the game? All match progress will be lost! / Scapegoat instead of Heavy Axeman took lethal damage! / Death-round check: neither side can defeat the opponent's base, Blue Victory!
- 日志/toast 消息模板字符覆盖率 96.1%，剩余为生僻词（词典可继续扩充）
- 中文模式（默认）完全不变

**涉及文件：** js/i18n.js（内容字典 + 助手函数）、js/ui-overlay.js（图鉴详情 EN 分支、教程英文版）、js/ui.js（手牌被动名）、js/skill-config.js（技能按钮 label）、js/equipment.js（装备描述）

**验证：** 16 个 JS 语法检查全通过；15 项内容校验（81 卡零中文残留、教程/装备/技能字典、zh 回退）+ 8 项 E2E 运行时测试全部 PASS。

---

## 2026 年 8 月 · 英文全量本地化（局内单位名/toast/日志/图鉴/教程/联机等动态内容）

**本次改动：切换 English 后，游戏内全部用户可见文本均显示英文（短语级机器翻译，未覆盖词保留中文原样）**

### 实现方式：咽喉入口翻译 + 渲染点包裹

| 层 | 方式 | 位置 |
|----|------|------|
| 卡牌名（81张） | `CARD_NAMES_EN` 字典 + `cardNameDisplay()` | i18n.js |
| toast/日志/弹窗 | `showToast`/`addLog`/`showConfirmLocal`/`showMessage` 显示层调用 `translateText()`（事件记录/网络同步仍用原文，对端各自翻译） | game-state.js、game-flow.js |
| 图鉴/卡池/详情 | 渲染模板整串包 `translateText()` | ui-overlay.js |
| 手牌/棋盘/预牌堆/按钮 | 渲染模板包 `translateText()`；技能按钮文本在 `getSkillBtnText` 出口翻译 | ui.js、skill-config.js |
| 卡组构建器/联机对话框/预牌面板/装备商店/复盘/MVP/教程 | 渲染模板包 `translateText()` | decks.js、game-flow.js、equipment.js、ui-overlay.js |
| 翻译引擎 | `ZH_EN_PHRASES`（~600条短语）+ `ZH_EN_RULES`（数字规则/标点）+ 最长匹配；词典未覆盖中文原样保留 | i18n.js |

### 关键设计

- **零逻辑改动风险**：翻译只在显示层，中文模式（默认）下 `translateText()` 原样返回，行为与之前完全一致
- **联机同步**：日志/toast 网络传输仍用原文，各端按自己的语言显示
- **图鉴描述**：81 张卡 desc 经短语级翻译为可读英文（约 90% 字符覆盖率）

**涉及文件：** `js/i18n.js`（CARD_NAMES_EN + 短语词典 + translateText + cardNameDisplay + trText）、`js/game-state.js`（showToast/addLog/showKillStreak 显示层翻译）、`js/game-flow.js`（showConfirmLocal/showMessage/showSelect/预牌面板）、`js/ui.js`（棋盘/手牌/按钮渲染）、`js/ui-overlay.js`（图鉴/卡池/教程/复盘/测试面板）、`js/decks.js`（联机对话框/卡组构建器）、`js/equipment.js`（装备商店）、`js/skill-config.js`（getSkillBtnText）

**验证：** 16 个 JS 文件语法检查全通过；E2E 运行时测试（addLog/showToast/showConfirm/showMessage 英文翻译、中文原样、卡名、t() 占位符、图鉴描述）全部 PASS；模式选择并列布局回归 PASS；全语料覆盖率 **93.7%**（残留为长卡牌描述中的生僻词，可在 ZH_EN_PHRASES 词典补词条提升）。

---

## 2026 年 8 月 · 语言选择（简体中文 / English）

**本次改动：新增与「模式选择」并列的语言选择面板 + i18n 语言切换框架**

### 新增功能

| 项 | 说明 |
|----|------|
| 语言选择面板 | 模式选择页改为左右两列并列：左列语言选择（简体中文 / English），右列模式选择；点击即时切换，窄屏自动上下堆叠 |
| i18n 框架 | 新增 `js/i18n.js`：中英文对照字典、`t(key, {n})` 翻译函数、`data-i18n` 属性自动填充、`setLanguage()` 即时切换并持久化到 localStorage（`das_lang`） |
| 已本地化范围 | 语言/模式选择页、AI 对战设置页、主界面 HUD 静态文案（蓝方/红方/手牌/敌方手牌/预牌堆/各按钮/快捷键提示）、回合提示、页面标题、红方选卡提示语 |
| 未本地化（扩展点） | 卡牌名、技能描述、战斗日志、卡组构建器、图鉴、教程、远程联机子对话框 —— 仍为中文，后续在 `I18N_DICT` 按 key 扩展并在生成处改用 `t()`/data-i18n 即可 |

**涉及文件：** `js/i18n.js`（新增）、`index.html`（加载 i18n.js + 静态文案 data-i18n 标记）、`js/decks.js`（模式选择并列布局 + AI 设置翻译）、`js/ui.js`（回合提示翻译）、`js/main.js`（启动应用语言 + 选卡提示翻译）、`css/style.css`（并列布局与语言按钮样式）

**验证：** 4 个 JS 文件语法检查通过；i18n 逻辑冒烟测试（中英切换/持久化/占位符替换/缺 key 回退）全部通过。

---

## 2026 年 8 月 · 新增角色与机制（魔矢人/炽炎射手/琴魔/法师/剑客/风女 + 极速/死亡回合 + 弱化/霸体）

**本次改动：新增 6 个角色、3 种游戏机制、弱化效果与多处 bug 修复**

### 新增角色（6 个）

| 角色 | 等级/费用 | 生命/伤害 | 核心机制 |
|------|----------|----------|---------|
| 魔矢人 | 2级/2费 | 2血/1法伤 | 被动攻击范围正前方3格（同列1~3格） |
| 炽炎射手 | 2级/2费 | 3血/1法伤 | 蓄力1/2/3回合，释放回合攻速+1/2/3且每次+0/1/1法伤；蓄力期间可移动不能攻击，最多3回合自动结束 |
| 琴魔 | 史诗/2费 | 1血/3法伤 | 蓄力选中一横行，下个我方回合对该行所有敌人造成3法伤；蓄力中可移动不能攻击；被眩晕/定身/沉默中断 |
| 法师 | 3级/1费 | 2血/1法伤 | 被动攻击正前方2格，命中后施加弱化（weakenedTurns=2，持续2小回合）；被弱化的单位造成的伤害无效 |
| 剑客 | 3级/2费 | 3血/1法伤 | AOE攻击正前方同列2格内所有敌人；造成击杀后攻击范围+1（永久成长） |
| 风女 | 2级/2费 | 2血/1法伤 | 被动攻击范围正前方3格，普攻后可自由移动一格（不消耗移速，每回合1次）；二选一技能：1.风暴冲击（对正前方3格内最近敌人所在格所有敌人造成1法伤+1能量，上限3，不可空放）2.能量爆发（消耗所有能量，每点+1普攻次数） |

### 新增游戏机制（3 种）

| 机制 | 触发条件 | 效果 |
|------|---------|------|
| 极速回合 | 第13大回合起 | 每回合从预牌堆选2张牌（必须选2张），先选后确定；溢出2张时从全部牌中选2张弃牌 |
| 死亡回合 | 第25大回合起 | 不再自然加费（费用冻结） |
| 平局判定 | 死亡回合每回合开始 | 检查双方场上+手牌+预牌堆是否有dmgValue>0，均无则比较HP判平局/胜负；费用不足的伤害牌被忽略 |

### 弱化效果与霸体免疫

- **弱化（weakenedTurns）**：法师攻击命中后施加，持续2小回合；被弱化的单位造成的伤害无效
- **弱化不阻止蓄力触发**：斧兵/弩手/重斧兵/双剑被弱化时仍可通过攻击触发蓄力（即时伤害为0但蓄力正常进入）
- **弱化阻止蓄力释放**：斧兵/弩手蓄力释放时如有弱化，伤害无效并消耗蓄力（与戟兵横扫一致）
- **霸体免疫弱化**：霸体（superCharging）单位免疫法师弱化施加

### Bug 修复（7 项）

| Bug | 文件 | 修复 |
|-----|------|------|
| AI 风女技能方向反转（forward 与 getForwardDelta 相反） | ai.js | 改用 getForwardDelta(side) |
| 攻击城池不触发风女风之步 | battle-engine.js | attackBase 添加风之步触发 |
| AI 移动门控忽略风女风之步（6 处） | ai.js | 添加风女风之步例外条件 |
| 斧兵/弩手蓄力释放无弱化检查 | skill-charge.js | 添加弱化检查（与戟兵一致） |
| AI 能量爆发无脑使用（有能量即用，不看可攻击目标） | ai.js | 添加 canAttack 前置条件+风暴冲击AOE缩放评分 |
| AI 弱化伤害估算对蓄力触发单位不一致 | ai.js | 被弱化的蓄力触发单位添加蓄力价值 |
| AI 风女技能评分缺少 isMirror 过滤 | ai.js | filter 添加 !u.isMirror |

**涉及文件：** `js/cards.js`（6张新卡）、`js/skill-config.js`（6个新技能+弱化检查+风女SKILL_CANCELLED修复）、`js/skill-charge.js`（炽炎射手/琴魔蓄力+斧兵/弩手弱化检查）、`js/battle-engine.js`（法师弱化+剑客AOE+风女风之步+霸体免疫弱化）、`js/game-flow.js`（极速/死亡回合/平局判定+风女属性+自由移动+回合重置）、`js/ai.js`（6角色AI评分+移动门控+弱化估算修复）、`js/ui.js`（风女状态标签）、`js/equipment.js`（复活状态重置）、`js/ui-overlay.js`（测试面板+极速回合UI）、`js/network.js`（联机同步）、`css/style.css`（极速回合样式）

**验证：** 15 个 JS 语法检查通过。

---

## 2025 年 1.01 · 卡牌闭环

**本次改动：卡牌循环从"半开环（弃牌/死亡永久消失）"改为"闭环（回卡池可再次抽到）"**

| 项 | 说明 |
|---|---|
| 弃牌回池 | `discardCard()`（game-state.js）：弃掉的手牌回到 deck，Fisher-Yates 洗牌 |
| 死亡回池 | `removeUnit()`（battle-engine.js）：单位死亡时卡牌回 deck，排除复活甲/猫复活/同化者/镜像/测试卡 |
| 爆牌回池 | `popUnit()`（game-state.js）：爆牌移除的单位回 deck，排除镜像/同化者/测试卡 |
| 测试卡标记 | `openTestPanel()`（ui-overlay.js）：测试模式添加的卡打 `_fromTestPanel: true` 标记，弃牌/死亡时直接销毁不回池 |
| 手牌超限弃牌 | `useCreateFromNothing()`（skill-charge.js）：AI/玩家手牌超上限时弃掉的卡同样回 deck |
| 联机同步 | `networkSlimCard()`（network.js）：快照只传 `{n,d,db,dt}`，`_fromTestPanel` 字段自动剔除不传播 |
| 洗牌函数 | `shuffleDeck(side)`（game-state.js）：Fisher-Yates 洗牌算法 |

**排除特殊情况（防止无限资源）：** 复活甲 `pendingRevive` / 猫复活 `reviveTimesLeft` / 城池复活 `onDeathPassive==="revive"` / 同化者 `isAssimilator` / 镜像 `isMirror` / 测试卡 `_fromTestPanel`

**额外修复：** `_fromTestPanel` 标记从手牌→单位（`placeCard` in game-flow.js）→猫复活新单位（`triggerDeathPassive` in battle-engine.js）三处传递，防止测试卡变为单位后丢失标记导致错误回流。

**验证：** 15 个 JS 语法检查通过。

---

## 2025 年 1.01 · 全卡描述与机制核对修复

**本次改动：系统核对 75 张卡描述与实现，修复 5 处不符**

| 项 | 描述 | 实现 | 处理 |
|---|---|---|---|
| 爱妃光环 | "友方普攻/法伤+1" | 原来只给法伤单位+1（物伤单位拿不到） | ✅ 修复：物伤攻击+1、法伤攻击+1，掠影仍除外 |
| 酒鬼被动 | "调酒师的送酒不会对其造成伤害" | 送酒会真的对酒鬼造成1法伤 | ✅ 修复：送酒对酒鬼豁免伤害（buff 仍生效） |
| 弱化师 | "使本行一敌…" | sameColumn（同列） | ✅ 描述更正为「本列」 |
| 巫师 | "转移到场上任一单位" | 只能转移敌方 | ✅ 描述更正为「敌方场上任一单位」 |
| 影舞姬飞扇 | "距离3内最近的敌方" | 同列距离3内任意可选 | ✅ 实现改为强制最近目标（同格并列均可选） |

**验证：** 15 个 JS 语法检查通过；修复逻辑 14 项单元测试全 PASS。

---

## 2025 年 1.01 · 修复火人自爆误标真伤

**本次改动：火人自爆伤害不再被错误标记为不可抵挡（unblockable）**

| 项 | 说明 |
|---|---|
| Bug | `firemanDetonate` 效果被错误标记 `unblockable: true`，自爆伤害跳过血舞防御/手牌护盾/护盾吸收/守卫盾兵替伤/替罪羊替死 |
| 依据 | 卡牌描述仅"造成1法伤"（无真伤字样），且交接文档「真伤来源」清单（戟兵/追刃/超雄/巫师转移）不含自爆；对比追刃/巫师均明确标注"不可抵挡" |
| 修复 | 移除 `unblockable: true`，自爆伤害现在走完整防御链（血舞可消耗额外攻速抵消） |
| 保留 | 追刃追击/戟兵横扫/超雄献祭/巫师转移等描述明确标注的真伤来源不受影响 |

**验证：** 15 个 JS 语法检查通过；自爆路径 5 项单元测试全 PASS。

---

## 2025 年 1.01 · 取消后手多费

**本次改动：红方（后手）开局费用 4→3，双方初始费用相同**

| 项 | 说明 |
|---|---|
| 机制变更 | 后手方不再多 1 费：蓝方/红方开局均为 3 费（费用上限 15 不变） |
| 涉及位置 | `game-state.js` 初始状态、`decks.js` resetGame 重建状态、开局日志文案 |
| 保留项 | 「先手/后手」回合顺序概念不变（蓝方仍先行动），仅取消费用补偿 |

**验证：** 15 个 JS 语法检查通过。

---

## 2025 年 1.01 · 新增 AI 大师难度

**本次改动：人机对战新增「👑 大师」难度（身经百战级完美预判）**

| 模块 | 内容 |
|---|---|
| 难度参数 | comboRate 1.0 / skillUseRate 1.0 / mistakeRate 0 / skipActionRate 0（零失误零跳过，全 combo 全技能运用） |
| 反击预判 | `aiMasterPredictIncomingDamage`：移动/放置前模拟敌方所有单位（含未行动可移动者）下回合对该位置的总伤害，低攻单位不冒死推进、脆弱关键单位避开火力 |
| 交换评估 | `aiMasterTradeEvaluation`：攻击前计算净收益（造成伤害−反击伤害），无法击杀且会被反杀时自动更换更优目标 |
| 秒杀预判 | 高价值单位（高攻/悬赏/费机/武器商/国王/参谋）移动时躲避敌方骑士正前方（秒杀范围） |
| 技能全开 | 同化/共生死/滑步/方块/奴隶变换等 14 个复杂技能全部放开（原 hard 限制） |
| 装备 100% | 每回合必买装备（原 hard 70%） |

**涉及文件：** `js/ai.js`（AI_DIFFICULTY_CONFIG.master + aiIsMaster + 两个预判函数 + 攻击/移动/放置三处接入）、`js/decks.js`（难度按钮）、`js/equipment.js`（购买率）

**验证：** 15 个 JS 语法检查通过；大师逻辑 10 项单元测试全 PASS。

---

## 2025 年 1.01 · AI 全面升级

**本次改动：AI 成熟运用悬赏机制与全部 1.01 新内容**

| 模块 | 升级内容 |
|---|---|
| 悬赏运用 | 威胁评估给敌方悬赏单位加权重（`bountyLevel×10+6`）；斩杀线优先杀高悬赏；骑士秒杀高悬赏单位（无敌/绝对免疫目标不浪费秒杀）；己方高悬赏单位纳入保护与挡位列表；悬赏单位自保（不走进必死格）；优先清悬赏再打城池 |
| 伤害估算 | 补齐无敌/绝对免疫（有效伤害=0）、旗手庇护免疫物伤、枷锁猎手破盾仅清盾、凝血之刃物伤+1、虚无之衣-1、碎镜30%、蓄势护盾、暗影纱法盾 |
| 威胁评估 | 新增暴食者（击杀成长）、护援兵（持续加盾）、麻木者（只掉1血）、枷锁猎手（破盾免疫）；无敌/绝对免疫/弱化中的威胁修正 |
| 技能运用 | 护援兵瞬移目标改为「同格友方多+靠近敌人」（+2盾收益最大化）；治疗目标排除麻木者/禁疗 |
| 机车党 | 移动方向优先选择「有敌方可碰撞」的格子（碰撞1物伤） |
| 装备系统 | 新增 `aiEquipmentValue` 价值评估表（凝血之刃2费性价比高）；`aiPickEquipmentUnit` 按装备类型匹配穿戴者（物伤装备给高攻、星痕之杖给法伤、复活甲给关键单位）；价值相近优先买便宜 |

**涉及文件：** `js/ai.js`（主要）、`js/equipment.js`（装备 AI）

**验证：** 15 个 JS 语法检查通过；AI 评估逻辑 22 项单元测试全 PASS。

---

## 2025 年 1.01 · 新增悬赏机制

**本次改动：连杀悬赏（击杀累积 → 悬赏状态 → 移除发赏金）**

| 项 | 说明 |
|---|---|
| 悬赏触发 | 单位达成 3/5/7/9 连杀 → 进入 1/2/3/4 级悬赏状态（只升不降） |
| 赏金发放 | 悬赏期间单位因**任何原因**被移除（死亡、自爆、同化清理、无敌结束死亡、爆牌等），**另一方**获得 1/2/3/4 费（上限封顶 15） |
| 排除项 | 镜像幽灵不参与；复活甲拦截死亡（未真正移除）不发赏金；猫九命/复活甲复活的新单位悬赏清零 |
| 牌面显示 | 单位牌面右上「💰xN」金色脉冲标记，悬停提示"被移除时对方获得N费" |
| 覆盖路径 | 连杀统计在 `applyDamageWithSource`（killStreakMap）；发放集中在 `grantBountyOnRemoval`，接入 `removeUnit` 与 `popUnit` |

**涉及文件：** `js/battle-engine.js`（grantBountyOnRemoval + 连杀处升级判定）、`js/game-state.js`（popUnit 发放 + 镜像字段）、`js/game-flow.js`（placeUnit 字段）、`js/ui.js`（牌面💰标记）、`js/ui-overlay.js`（教程单位字段）、`css/style.css`（bounty-tag 样式）

**验证：** 15 个 JS 语法检查通过；悬赏逻辑 7 项单元测试全 PASS（等级映射/发放/无悬赏不发/镜像不发/上限封顶/只升不降）。

---

## 2025 年 1.01 · 新增卡池查看

**本次改动：游戏主界面新增「📚 卡池」查看功能**

| 项 | 说明 |
|---|---|
| 入口 | 主界面手牌区「📚 卡池」按钮 → `showCardPool()` |
| 全卡池模式 | 双方共享一个卡池 = 完整牌池（CARD_LIBRARY 按 1级×1/2级×2/3级×3）− 双方手牌 − 双方预牌堆 − 场上单位 |
| 预设/自定义卡组 | 分我方/敌方卡池，某方卡池 = 该方卡组按 grade 上限 − 该方手牌 − 该方预牌堆 − 该方场上单位；顶部切换「🔵我方/🔴敌方」 |
| 动态计算 | 死亡/爆牌移除的单位自动回到卡池（无需额外状态）；镜像幽灵不占用 |
| 展示 | 按 CARD_LIBRARY 已有顺序排序，等级筛选（全部/1/2/3级）+ 名称搜索，显示剩余张数（0 张置灰），点击看详情 |
| 联机 | init 消息新增 `cd`/`gm` 字段同步卡池模式给客机 |

**涉及文件：** `js/ui-overlay.js`（showCardPool/buildCardPoolMap）、`index.html`（卡池按钮）、`js/ui.js`（按钮绑定）、`css/style.css`（卡池样式）、`js/network.js` + `js/main.js`（联机 init 同步）

**验证：** 15 个 JS 语法检查通过；卡池计算 4 场景单元测试 PASS（全卡池共享/预设我方/预设敌方/死亡回池）。

---

## 2025 年 1.01 · 启动性能优化版

**本次改动：修复模式选择界面卡顿（两处性能问题）**

| 问题 | 原因 | 修复 |
|------|------|------|
| 页面启动卡顿/模式选择迟迟不出现 | `index.html` 同步加载 PeerJS CDN（jsdelivr 慢/不可达时阻塞全部后续脚本执行） | PeerJS 移除同步标签，改为 `loadPeerJS()`（network.js）在首次点击「远程联机」时动态注入，15s 超时兜底，失败 toast 提示 |
| 全屏界面掉帧 | 模式选择/图鉴/商店/教程/复盘等全屏 overlay 使用 `backdrop-filter: blur()` 全屏模糊，低端设备重绘开销大 | 移除全部全屏 overlay 的 backdrop-filter（保留 tooltip/toast 小面积 blur） |

**涉及文件：**

- `index.html`（删除 PeerJS 同步 script 标签）
- `js/network.js`（新增 `loadPeerJS()` 按需加载）
- `js/decks.js`（联机入口改用按需加载 + 加载提示）
- `css/style.css`（移除 6 处全屏 overlay 的 backdrop-filter）

**验证：** 15 个 JS 文件语法检查全部通过；非联机模式（全卡池/自定义/人机/教程）启动不再依赖外部 CDN。

---

## 2025 年 1.01 · 单位改名版

**本次改动：8 个单位改名（中文名 + 英文标识同步）**

| 旧名 | 新名 | 旧英文标识 | 新英文标识 |
|------|------|-----------|-----------|
| 皇帝 | 国王 | emperor | king |
| 锦衣卫 | 禁卫 | jinYiWei | jinWei |
| 军师 | 参谋 | strategist | canMou |
| 饿饿 | 暴食者 | hungry | baoShiZhe |
| 哭哭 | 旋斧人 | crying | xuanFuRen |
| 卤蛋 | 巫师 | egg | wizard |
| 72 | 护援兵 | sevenTwo | huYuanBing |
| 西施 | 纱琳 | xishi | shaLin |

**同步范围（随英文标识一并更新）：**

- 技能标识：`shaLinBind` / `setShaLinBind`（纱琳定身）、`huYuanBingTeleport`（护援兵瞬移）、`jinWeiDisable`（禁卫禁用手牌）
- 状态字段：`shaLinBindTurn` / `shaLinBindRow` / `shaLinBindCol`、`hasCanMou` 等
- 事件 key：`shaLin_lockdown`、`jinwei_disable`
- 界面文本、战斗日志、AI 评分引用

**验证结果：**

- 15 个 JS 文件 `node --check` 语法检查全部通过
- 全目录（js/html/css）旧名残留清零（`720px`、`#6b7280` 为 CSS 误报已排除）
- 发布副本 23 文件：新名引用 125 处，旧名残留 0 处

**发布位置：**

`<用户桌面>\DAS\正式版本\1.01\Dark Age Saga工程化完成-单位改名版\`

---
