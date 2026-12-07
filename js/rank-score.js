// ========== 排行榜与成绩提交（后端）==========
// 本地正式版可移除本文件
    async function fetchRankings() {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            // 时间戳参数强制每次请求不同 URL，彻底避免浏览器缓存 GET 结果（删除/提交后刷新排行榜拿到最新数据）
            const url = '/api/get_rankings2.php?t=' + Date.now();
            const response = await fetch(url, { signal: controller.signal });
            clearTimeout(timer);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            renderRankingModal(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error('获取排行榜失败:', e);
            showToast(trText('🏆 无法加载排行榜，请稍后重试', '🏆 Unable to load rankings, please try again later'));
        }
    }

    // 删除排行榜分数记录（仅管理员；后端校验 operator + op_pass + target=记录主键 id）
    async function deleteRankingRecord(recordId) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const _admSession = (typeof devSessionToken === 'function') ? devSessionToken() : '';
            const response = await fetch('/api/admin_delete.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ operator: (typeof DEV_MASTER_NAME !== 'undefined' ? DEV_MASTER_NAME : ''), session_token: _admSession, target: recordId }),  // M-16：以会话认证，不再下发硬编码哈希
                signal: controller.signal
            });
            clearTimeout(timer);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const result = await response.json().catch(() => ({}));
            if (result && result.error) throw new Error(String(result.error));
            return !!(result && result.ok === true);
        } catch (e) {
            console.error('删除排行榜记录失败:', e);
            return false;
        }
    }

    function renderRankingModal(rankings) {
        if (document.querySelector('.rank-overlay')) return;
        // 过滤测试数据：玩家名为「测试」的记录不展示（服务器上残留的测试条目）
        const clean = (rankings || []).filter(item => !(item && String(item.player_name).trim() === '测试'));
        rankings = clean;
        // 仅管理员登录时显示删除按钮
        const isAdmin = typeof devIsVerified === 'function' && devIsVerified()
            && typeof devCurrentUser === 'function' && (function () { const u = devCurrentUser(); return !!(u && u.admin && u.name === (typeof DEV_MASTER_NAME !== 'undefined' ? DEV_MASTER_NAME : '')); })();
        const overlay = document.createElement('div');
        overlay.className = 'rank-overlay';
        const panel = document.createElement('div');
        panel.className = 'rank-modal';

        const h2 = document.createElement('h2');
        h2.textContent = trText('🏆 排行榜', '🏆 Rankings');
        panel.appendChild(h2);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'rank-close-btn';
        closeBtn.textContent = '✕';
        panel.appendChild(closeBtn);

        const table = document.createElement('table');
        table.className = 'rank-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        const headers = ['#', trText('玩家', 'Player'), trText('分数', 'Score'), trText('时间', 'Time')];
        if (isAdmin) headers.push(trText('操作', 'Action'));
        headers.forEach((h) => {
            const th = document.createElement('th');
            th.textContent = h;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        if (!rankings || rankings.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = isAdmin ? 5 : 4;
            td.className = 'rank-empty';
            td.textContent = trText('暂无记录', 'No records yet');
            tr.appendChild(td);
            tbody.appendChild(tr);
        } else {
            rankings.forEach((item, index) => {
                const tr = document.createElement('tr');
                // 高亮当前登录玩家的记录（用 user_id 匹配，昵称可重复但 id 唯一）
                if (window.currentUser && item.user_id == window.currentUser.id) {
                    tr.classList.add('rank-my-row');
                }
                const tdRank = document.createElement('td');
                tdRank.textContent = String(index + 1);
                const tdName = document.createElement('td');
                tdName.textContent = (item && item.player_name != null) ? String(item.player_name) : '-';
                const tdScore = document.createElement('td');
                tdScore.textContent = (item && item.score != null) ? String(item.score) : '-';
                const tdTime = document.createElement('td');
                tdTime.textContent = (item && item.create_time != null) ? String(item.create_time).replace('T', ' ').slice(0, 19) : '-';
                tr.appendChild(tdRank); tr.appendChild(tdName); tr.appendChild(tdScore); tr.appendChild(tdTime);
                if (isAdmin) {
                    const tdOp = document.createElement('td');
                    const delBtn = document.createElement('button');
                    delBtn.type = 'button';
                    delBtn.className = 'rank-del-btn';
                    delBtn.textContent = trText('删除', 'Delete');
                    delBtn.onclick = async () => {
                        const recId = item && item.id != null ? item.id : null;
                        if (recId === null) { showToast(trText('❌ 该记录缺少编号，无法删除', '❌ This record has no ID, cannot delete')); return; }
                        const confirmed = await showConfirmLocal(trText('确认删除该条分数记录？', 'Delete this score record?'), true);
                        if (!confirmed) return;
                        delBtn.disabled = true;
                        const ok = await deleteRankingRecord(recId);
                        if (ok) {
                            showToast(trText('✅ 记录已删除', '✅ Record deleted'));
                            closeRank();
                            fetchRankings();
                        } else {
                            delBtn.disabled = false;
                            showToast(trText('❌ 删除失败，请稍后重试', '❌ Delete failed, please try again later'));
                        }
                    };
                    tdOp.appendChild(delBtn);
                    tr.appendChild(tdOp);
                }
                tbody.appendChild(tr);
            });
        }
        table.appendChild(tbody);
        panel.appendChild(table);

        function closeRank() { overlay.remove(); releaseModalLockIfNoOverlay(); window.removeEventListener('keydown', onKey); }
        function onKey(e) { if (e.key === 'Escape') closeRank(); }
        closeBtn.onclick = closeRank;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeRank(); });
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.addEventListener('keydown', onKey);
    }

    // 提交战绩：POST /api/save_score.php
    // v16.30：服务端不再直接采信客户端算出的分数。提交本局该方的原始统计，由后端用同一套公式复算
    //         （原先只校验 0~999999，任何登录玩家直接 POST score:999999 即可刷榜）。
    //         客户端仍会带 score 字段，仅作为服务端日志/排查用的参考值。
    async function submitScore(score, detail) {
        // 未登录禁止提交：退出登录后 token 已清除，不能再用旧账号提交
        const token = getPlayerToken();
        if (!token) {
            showToast(trText('请先登录', 'Please login first'));
            return false;
        }
        try {
            const body = { score: Math.max(0, Math.floor(Number(score) || 0)) };
            body.token = token;
            if (window.currentUser && window.currentUser.nickname) body.nickname = String(window.currentUser.nickname).slice(0, 20);
            body.test_mode = !!(gameState && gameState.isTestMode);  // 测试模式污染标志，后端可据此拒绝/标记
            // 本局统计（服务端复算分数所需；字段与服务端 calcRankBreakdown 一一对应）
            // matchStats 里的字段是「按方索引的对象」{0:x,1:y}，这里取出本方的数值再发
            if (detail && detail.stats) {
                const st = detail.stats;
                const mySide = (detail.side === 1 ? 1 : 0);
                const pick = (k) => {
                    const raw = st ? st[k] : 0;
                    const v = (raw && typeof raw === 'object') ? raw[mySide] : raw;
                    return Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
                };
                body.side = mySide;
                body.winner_side = (detail.winnerSide === -1 ? -1 : (detail.winnerSide === 1 ? 1 : 0));
                body.stats = {
                    energyGained: pick('energyGained'),
                    energySpent: pick('energySpent'),
                    skillsUsed: pick('skillsUsed'),
                    shieldAbsorbed: pick('shieldAbsorbed'),
                    comboCount: pick('comboCount'),
                    controlApplied: pick('controlApplied'),
                    tauntEffective: pick('tauntEffective'),
                    unitsKilled: pick('unitsKilled'),
                    unitsLost: pick('unitsLost'),
                    comebackKills: pick('comebackKills'),
                };
            }
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const response = await fetch('/api/save_score.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal
            });
            clearTimeout(timer);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const result = await response.json().catch(() => ({}));
            // 用户已被管理员删除：清除登录态并提示重新登录（不能再提交分数）
            if (isUserNotExists(result)) {
                handleUserNotExists();
                return false;
            }
            // v16.30：服务端统一返回 {ok:true} / {ok:false,error,msg}；旧实现只在有 error 字段时抛错，
            // 导致「测试模式拒绝/缺统计/保存失败」也被前端当成提交成功（按钮变「已提交」）。
            if (!result || result.ok !== true) {
                throw new Error(String((result && (result.error || result.msg)) || 'submit_failed'));
            }
            return true;
        } catch (e) {
            console.error('提交战绩失败:', e);
            return false;
        }
    }

    // 结算界面：提交战绩弹窗（昵称 + 分数），成功后自动打开最新排行榜
    // 排行榜自动算分：多维度计分（胜负基础 + 效率/操作/策略），防止手动乱填刷分
    // ===== 多维度真实水平计分（v5.6）=====
    // 总分 = 胜负基础分（胜+30 / 负+0 / 平+25）+ 效率分(0~40) + 操作分(0~40) + 策略分(0~40)（v6.9）
    // 胜负差距缩小、能力分占大头：让「输了但打得好」的玩家也能高于「赢了但乱打」的玩家
    function calcRankBreakdown(side, winnerSide, stats) {
        if (!stats) return { base: 0, eff: 0, op: 0, st: 0, total: 0 };
        // 胜负基础分（v6.9：胜利+30 / 失败+0 / 平局+25）
        let base;
        if (winnerSide === -1) base = 25;         // 平局
        else if (side === winnerSide) base = 30;  // 胜
        else base = 0;                            // 负
        // 效率分 0~40：费用利用率（运营水平；非线性——低利用率得分骤减，加大难度）
        const gained = (stats.energyGained && stats.energyGained[side]) || 0;
        const spent = (stats.energySpent && stats.energySpent[side]) || 0;
        const util = gained > 0 ? Math.min(1, spent / gained) : 0;
        const eff = Math.round(Math.pow(util, 1.5) * 40);
        // 操作分 0~40：技能使用 + 护盾利用 + 连携组合（微操；阈值更苛刻）
        const skills = (stats.skillsUsed && stats.skillsUsed[side]) || 0;
        const shields = (stats.shieldAbsorbed && stats.shieldAbsorbed[side]) || 0;
        const combos = (stats.comboCount && stats.comboCount[side]) || 0;
        const opSkill = Math.min(14, Math.round(skills * 0.9));
        const opShield = Math.min(14, Math.round(shields * 0.4));
        const opCombo = Math.min(12, combos * 2);
        const op = Math.min(40, opSkill + opShield + opCombo);
        // 策略分 0~40：控制链 + 嘲讽执行 + 净击杀/翻盘（大局观；阈值更苛刻）
        const controls = (stats.controlApplied && stats.controlApplied[side]) || 0;
        const taunts = (stats.tauntEffective && stats.tauntEffective[side]) || 0;
        const kills = (stats.unitsKilled && stats.unitsKilled[side]) || 0;
        const lost = (stats.unitsLost && stats.unitsLost[side]) || 0;
        const netKill = Math.max(0, kills - lost);
        const comeback = (stats.comebackKills && stats.comebackKills[side]) || 0;
        const stControl = Math.min(14, Math.round(controls * 1.2));
        const stTaunt = Math.min(14, Math.round(taunts * 2));
        const stKill = Math.min(14, Math.round(netKill * 1.5 + comeback * 2));
        const st = Math.min(40, stControl + stTaunt + stKill);
        return { base, eff, op, st, total: base + eff + op + st };
    }

    function calcRankScore(side, winnerSide, stats) {
        return calcRankBreakdown(side, winnerSide, stats).total;
    }

    // 提交战绩弹窗：选择阵营 + 输入昵称，分数自动计算（不再手动填写）
    function openScoreSubmit(winnerSide, stats) {
        // 测试模式污染：本局使用过测试模式（无限费/添加手牌等），分数不公平，禁止上传
        if (gameState && gameState.isTestMode) {
            showToast(trText('测试模式分数不可上传', 'Test mode scores cannot be submitted'));
            return;  // 不弹出提交弹窗
        }
        if (document.querySelector('.rank-submit-overlay')) return;
        // 已提交状态：只能继续，不再打开提交页
        const doneBtn = document.querySelector('.recap-submit');
        if (doneBtn && doneBtn.disabled) { showToast(trText('✅ 战绩已提交，只能继续', '✅ Score already submitted, continue only')); return; }
        const overlay = document.createElement('div');
        overlay.className = 'rank-overlay rank-submit-overlay';
        const panel = document.createElement('div');
        panel.className = 'rank-modal rank-submit-modal';

        const h2 = document.createElement('h2');
        h2.textContent = trText('📤 提交战绩', '📤 Submit Score');
        panel.appendChild(h2);

        // 本局结果摘要
        const result = document.createElement('div');
        result.className = 'rank-match-result';
        const turns = (stats && stats.turnCount) ? stats.turnCount : 0;
        result.textContent = winnerSide === -1
            ? trText('本局：平局 · ' + turns + ' 回合', 'Match: Draw · ' + turns + ' turns')
            : trText('本局：' + (winnerSide === 0 ? '蓝方' : '红方') + ' 获胜 · ' + turns + ' 回合', 'Match: ' + (winnerSide === 0 ? 'Blue' : 'Red') + ' wins · ' + turns + ' turns');
        panel.appendChild(result);

        // 双方分数可见（联机/热座均显示，各自选择是否上传己方战绩）
        const bothScores = document.createElement('div');
        bothScores.className = 'rank-both-scores';
        bothScores.textContent = trText('🔵 蓝方：' + calcRankScore(0, winnerSide, stats) + ' 分　🔴 红方：' + calcRankScore(1, winnerSide, stats) + ' 分', '🔵 Blue: ' + calcRankScore(0, winnerSide, stats) + '　🔴 Red: ' + calcRankScore(1, winnerSide, stats));
        panel.appendChild(bothScores);

        // 阵营：联机固定己方（上传自己的分数）；热座选择（默认胜方；平局默认蓝方）
        const online = networkActive();
        let selectedSide = 0;
        const sideRow = document.createElement('div');
        sideRow.className = 'rank-side-btns';
        const sideBtns = [];
        if (online) {
            selectedSide = networkMySide();
            const myLabel = document.createElement('div');
            myLabel.className = 'rank-my-side';
            myLabel.textContent = trText('上传己方战绩（' + (selectedSide === 0 ? '蓝方' : '红方') + '）', 'Submit your score (' + (selectedSide === 0 ? 'Blue' : 'Red') + ')');
            panel.appendChild(myLabel);
        } else {
            selectedSide = (winnerSide === 0 || winnerSide === 1) ? winnerSide : 0;
            [0, 1].forEach((s) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'rank-side-btn' + (s === selectedSide ? ' active' : '');
                btn.textContent = trText(s === 0 ? '🔵 蓝方' : '🔴 红方', s === 0 ? '🔵 Blue' : '🔴 Red');
                btn.onclick = () => { selectedSide = s; sideBtns.forEach(b => b.classList.remove('active')); btn.classList.add('active'); updateScore(); };
                sideBtns.push(btn);
                sideRow.appendChild(btn);
            });
            panel.appendChild(sideRow);
        }

        // 账号身份：已登录显示昵称归属；游客提示需登录后才能提交
        const identityRow = document.createElement('div');
        identityRow.className = 'rank-form-row rank-identity-row';
        const identityLabel = document.createElement('label');
        identityLabel.textContent = trText('账号', 'Account');
        const identityValue = document.createElement('span');
        identityValue.className = 'rank-identity-value';
        const token = getPlayerToken();
        if (token && window.currentUser) {
            identityValue.textContent = trText('👤 ' + window.currentUser.nickname, '👤 ' + window.currentUser.nickname);
        } else {
            identityValue.textContent = trText('🎮 游客（提交前需登录）', '🎮 Guest (login required to submit)');
            identityValue.classList.add('rank-identity-guest');
        }
        identityRow.appendChild(identityLabel); identityRow.appendChild(identityValue);
        panel.appendChild(identityRow);

        // 自动分数显示
        const scoreLabel = document.createElement('div');
        scoreLabel.className = 'rank-score-label';
        panel.appendChild(scoreLabel);
        const brkLabel = document.createElement('div');
        brkLabel.className = 'rank-score-breakdown';
        panel.appendChild(brkLabel);
        const scoreNote = document.createElement('div');
        scoreNote.className = 'rank-score-note';
        scoreNote.textContent = trText('分数 = 胜负基础（胜30/负0/平25）+ 效率(0~40) + 操作(0~40) + 策略(0~40)', 'Score = result base (Win30/Lose0/Draw25) + Efficiency(0-40) + Operation(0-40) + Strategy(0-40)');
        panel.appendChild(scoreNote);
        function updateScore() {
            const b = calcRankBreakdown(selectedSide, winnerSide, stats);
            scoreLabel.textContent = trText('本次战绩分：' + b.total + ' 分', 'Score: ' + b.total);
            brkLabel.textContent = trText('胜负+' + b.base + '　⚡效率+' + b.eff + '　🎯操作+' + b.op + '　🧠策略+' + b.st, 'Result+' + b.base + ' ⚡Eff+' + b.eff + ' 🎯Op+' + b.op + ' 🧠Strat+' + b.st);
        }
        updateScore();

        const msg = document.createElement('div');
        msg.className = 'rank-form-msg';
        panel.appendChild(msg);

        const btnRow = document.createElement('div');
        btnRow.className = 'rank-form-buttons';
        const submitBtn = document.createElement('button');
        submitBtn.type = 'button';
        submitBtn.className = 'custom-modal-btn confirm';
        submitBtn.textContent = trText('提交', 'Submit');
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'custom-modal-btn cancel';
        cancelBtn.textContent = trText('取消', 'Cancel');
        btnRow.appendChild(submitBtn); btnRow.appendChild(cancelBtn);
        panel.appendChild(btnRow);

        function closeSubmit() { overlay.remove(); releaseModalLockIfNoOverlay(); window.removeEventListener('keydown', onKey); }
        function onKey(e) { if (e.key === 'Escape') closeSubmit(); }
        cancelBtn.onclick = closeSubmit;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSubmit(); });

        submitBtn.onclick = async () => {
            const score = calcRankScore(selectedSide, winnerSide, stats);  // 本地预览分；服务端会用 stats 复算
            const submitDetail = { side: selectedSide, winnerSide: winnerSide, stats: stats };
            // 游客：必须登录后才能提交 → 打开登录弹窗，登录成功后自动重新打开提交页
            if (!getPlayerToken() || !window.currentUser) {
                msg.textContent = trText('🔐 ' + t('auth.needLogin'), '🔐 ' + t('auth.needLogin'));
                setTimeout(() => { closeSubmit(); }, 500);
                setTimeout(() => {
                    if (typeof openPlayerAuthModal === 'function') {
                        openPlayerAuthModal(() => {
                            showToast(trText('✅ ' + t('auth.login.success'), '✅ ' + t('auth.login.success')));
                            if (typeof openScoreSubmit === 'function') openScoreSubmit(winnerSide, stats);
                        });
                    }
                }, 600);
                return;
            }
            submitBtn.disabled = true;
            submitBtn.textContent = trText('提交中…', 'Submitting…');
            const ok = await submitScore(score, submitDetail);
            if (ok) {
                msg.className = 'rank-form-msg ok';
                msg.textContent = trText('✅ 战绩已提交！', '✅ Score submitted!');
                // 结算面板：提交战绩按钮变为「已提交」，只能继续（取消后仍可再次提交）
                const recapBtn = document.querySelector('.recap-submit');
                if (recapBtn) { recapBtn.textContent = trText('✅ 已提交', '✅ Submitted'); recapBtn.disabled = true; recapBtn.classList.add('submitted'); }
                // 提交成功：回到结算页面（按钮已变「已提交」，只能继续）；排行榜由玩家下次打开时刷新（fetch 已加 cache: no-cache）
                setTimeout(() => { closeSubmit(); }, 800);
            } else {
                submitBtn.disabled = false;
                submitBtn.textContent = trText('提交', 'Submit');
                msg.textContent = trText('❌ 提交失败，请稍后重试', '❌ Submit failed, please try again later');
            }
        };

        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        window.addEventListener('keydown', onKey);
    }
    // AI 复盘点评生成：根据统计数据生成分析文本