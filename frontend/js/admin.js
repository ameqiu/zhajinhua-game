let ws = null;
let currentPanel = 'dashboard';
let adjustTargetUserId = null;

// 面板配置
const PANEL_CONFIG = {
    dashboard: { title: '📊 数据仪表盘', desc: '实时数据监控中心' },
    recharge: { title: '💰 充值审核', desc: '审核玩家充值订单' },
    withdraw: { title: '💸 提现审核', desc: '审核玩家提现申请' },
    address: { title: '💳 收款地址', desc: '配置 USDT 收款地址' },
    users: { title: '👥 用户列表', desc: '管理所有注册用户' },
    online: { title: '🟢 在线玩家', desc: '实时监控在线状态' },
    rooms: { title: '🏠 房间管理', desc: '查看游戏房间状态' },
    settings: { title: '⚙️ 系统设置', desc: '配置游戏参数' }
};

document.addEventListener('DOMContentLoaded', () => {
    if (!localStorage.getItem('isAdmin')) {
        window.location.href = 'admin.html';
        return;
    }

    initWebSocket();
    bindSidebarNav();
    bindLogout();
    bindAddressSave();
    bindChipsModal();
    bindFilters();
    bindSearch();
});

window.addEventListener('beforeunload', () => {
    if (ws) {
        ws.close();
        ws = null;
    }
});

// ========== WebSocket ==========
function initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Admin] WebSocket连接成功');
        updateWsStatus(true);
        sendAdminLogin();
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };

    ws.onclose = () => {
        console.log('[Admin] WebSocket连接关闭');
        updateWsStatus(false);
        setTimeout(() => {
            if (!ws || ws.readyState === WebSocket.CLOSED) {
                initWebSocket();
            }
        }, 3000);
    };

    ws.onerror = (err) => {
        console.error('[Admin] WebSocket错误:', err);
    };
}

function sendAdminLogin() {
    const token = localStorage.getItem('adminToken');
    const username = localStorage.getItem('adminUser');
    const password = localStorage.getItem('adminPassword');
    
    // 优先使用用户名密码登录（更可靠）
    if (username && password) {
        send({ type: 'admin_login', username: username, password: password });
    } else if (token) {
        send({ type: 'admin_login', token: token });
    } else {
        // 没有登录信息，跳转到登录页
        window.location.href = 'admin.html';
    }
}

function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    } else {
        showToast('网络连接失败，请刷新页面重试', 'error');
    }
}

function updateWsStatus(connected) {
    const el = document.getElementById('ws-status');
    if (el) {
        el.className = `ws-status ${connected ? 'connected' : 'disconnected'}`;
        el.textContent = connected ? '● 已连接' : '● 未连接';
    }
}

// ========== 消息处理 ==========
function handleMessage(data) {
    console.log('[Admin] 收到消息:', data.type, data);

    switch (data.type) {
        case 'admin_login_success':
            console.log('[Admin] 登录成功，加载面板数据');
            loadCurrentPanel();
            break;

        case 'admin_login_failed':
            console.log('[Admin] 登录失败:', data.message);
            showToast(data.message || '登录失败，请重新登录', 'error');
            // 清除登录状态，跳转到登录页
            localStorage.removeItem('isAdmin');
            localStorage.removeItem('adminToken');
            localStorage.removeItem('adminUser');
            localStorage.removeItem('adminPassword');
            setTimeout(() => {
                window.location.href = 'admin.html';
            }, 2000);
            break;

        case 'admin_statistics':
            if (data.success !== false) {
                renderStatistics(data.data || {});
            } else {
                showToast(data.message || '获取统计失败', 'error');
            }
            break;

        case 'admin_config':
            if (data.success !== false) {
                renderConfig(data.data || {});
            } else {
                showToast(data.message || '获取配置失败', 'error');
            }
            break;

        case 'admin_set_recharge_address_result':
            if (data.success) {
                showToast('✅ 收款地址已更新', 'success');
                send({ type: 'admin_get_config' });
            } else {
                showToast(data.message || '设置失败', 'error');
            }
            break;

        case 'admin_recharge_orders':
            if (data.success !== false) {
                const rechargeData = data.data || {};
                renderRechargeOrders(rechargeData.records || rechargeData.orders || rechargeData.list || []);
                updateBadge('recharge', rechargeData.pendingCount || 0);
            } else {
                showToast(data.message || '获取充值订单失败', 'error');
            }
            break;

        case 'admin_withdraw_orders':
            if (data.success !== false) {
                const withdrawData = data.data || {};
                renderWithdrawOrders(withdrawData.records || withdrawData.orders || withdrawData.list || []);
                updateBadge('withdraw', withdrawData.pendingCount || 0);
            } else {
                showToast(data.message || '获取提现订单失败', 'error');
            }
            break;

        case 'admin_users':
            if (data.success !== false) {
                const usersData = data.data || {};
                renderUsers(usersData.users || usersData.list || [], usersData);
            } else {
                showToast(data.message || '获取用户列表失败', 'error');
            }
            break;

        case 'admin_online_players':
            if (data.success !== false) {
                const onlineData = data.data || {};
                renderOnlinePlayers(onlineData.players || []);
                updateBadge('online', onlineData.total || 0);
                // 更新顶部在线人数
                const onlineCountEl = document.getElementById('online-count');
                if (onlineCountEl) onlineCountEl.textContent = onlineData.total || 0;
            } else {
                showToast(data.message || '获取在线玩家失败', 'error');
            }
            break;

        case 'admin_rooms':
            if (data.success !== false) {
                const roomsData = data.data || {};
                renderRooms(roomsData.rooms || []);
            } else {
                showToast(data.message || '获取房间列表失败', 'error');
            }
            break;

        case 'admin_approve_recharge_result':
            if (data.success) {
                showToast('✅ 充值订单已通过', 'success');
                send({ type: 'admin_get_recharge_orders' });
                send({ type: 'admin_get_statistics' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_reject_recharge_result':
            if (data.success) {
                showToast('❌ 充值订单已拒绝', 'success');
                send({ type: 'admin_get_recharge_orders' });
                send({ type: 'admin_get_statistics' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_approve_withdraw_result':
            if (data.success) {
                showToast('✅ 提现订单已通过', 'success');
                send({ type: 'admin_get_withdraw_orders' });
                send({ type: 'admin_get_statistics' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_reject_withdraw_result':
            if (data.success) {
                showToast('❌ 提现订单已拒绝', 'success');
                send({ type: 'admin_get_withdraw_orders' });
                send({ type: 'admin_get_statistics' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_update_user_status_result':
            if (data.success) {
                showToast('✅ 用户状态已更新', 'success');
                send({ type: 'admin_get_users' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_adjust_chips_result':
            if (data.success) {
                showToast('✅ 筹码调整成功', 'success');
                closeChipsModal();
                send({ type: 'admin_get_users' });
                send({ type: 'admin_get_statistics' });
            } else {
                showToast(data.message || '操作失败', 'error');
            }
            break;

        case 'admin_settings':
            if (data.success !== false) {
                renderSettings(data.data || {});
            } else {
                showToast(data.message || '获取设置失败', 'error');
            }
            break;

        case 'admin_save_settings_result':
            if (data.success) {
                showToast('✅ 设置已保存', 'success');
            } else {
                showToast(data.message || '保存失败', 'error');
            }
            break;

        case 'error':
            showToast(data.message || '操作失败', 'error');
            break;
    }
}

// ========== 导航 ==========
function bindSidebarNav() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const panel = item.dataset.panel;
            if (!panel) return;

            document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
            item.classList.add('active');

            document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
            document.getElementById(`panel-${panel}`).classList.add('active');

            currentPanel = panel;
            updatePageTitle(panel);
            loadPanelData(panel);
        });
    });
}

function updatePageTitle(panel) {
    const config = PANEL_CONFIG[panel];
    if (config) {
        document.getElementById('page-title').textContent = config.title;
        document.getElementById('page-desc').textContent = config.desc;
    }
}

function switchPanel(panel) {
    const navItem = document.querySelector(`.nav-item[data-panel="${panel}"]`);
    if (navItem) navItem.click();
}

function loadCurrentPanel() {
    loadPanelData(currentPanel);
}

function loadPanelData(panel) {
    switch (panel) {
        case 'dashboard':
            send({ type: 'admin_get_statistics' });
            break;
        case 'address':
            send({ type: 'admin_get_config' });
            break;
        case 'recharge':
            send({ type: 'admin_get_recharge_orders' });
            break;
        case 'withdraw':
            send({ type: 'admin_get_withdraw_orders' });
            break;
        case 'users':
            usersCurrentPage = 1;
            if (document.getElementById('user-search')) document.getElementById('user-search').value = '';
            send({ type: 'admin_get_users', page: 1, pageSize: USERS_PAGE_SIZE });
            break;
        case 'online':
            send({ type: 'admin_get_online_players' });
            break;
        case 'rooms':
            send({ type: 'admin_get_rooms' });
            break;
        case 'settings':
            send({ type: 'admin_get_settings' });
            break;
    }
}

function refreshData() {
    showToast('🔄 正在刷新数据...', 'info');
    loadPanelData(currentPanel);
}

// ========== 渲染统计 ==========
function renderStatistics(data) {
    const formatMoney = (val) => {
        const num = parseFloat(val) || 0;
        return '¥' + num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setVal('stat-total-recharge', formatMoney(data.totalRecharge));
    setVal('stat-total-withdraw', formatMoney(data.totalWithdraw));
    setVal('stat-net-flow', formatMoney((data.totalRecharge || 0) - (data.totalWithdraw || 0)));
    setVal('stat-pending-count', (data.pendingRecharge || 0) + (data.pendingWithdraw || 0));

    setVal('today-recharge', formatMoney(data.todayRecharge));
    setVal('today-withdraw', formatMoney(data.todayWithdraw));
    setVal('week-recharge', formatMoney(data.weekRecharge));
    setVal('week-withdraw', formatMoney(data.weekWithdraw));
    setVal('month-recharge', formatMoney(data.monthRecharge));
    setVal('month-withdraw', formatMoney(data.monthWithdraw));

    // 更新顶部快捷统计
    setVal('pending-total', (data.pendingRecharge || 0) + (data.pendingWithdraw || 0));
}

function renderConfig(data) {
    const el = document.getElementById('current-address');
    if (el) {
        const address = data.usdt_trc20_address || data.rechargeAddress;
        if (address && address.length > 10) {
            el.innerHTML = `<span class="address-text">${address}</span>`;
        } else {
            el.innerHTML = '<span class="address-placeholder">⚠️ 未设置收款地址</span>';
        }
    }
}

// ========== 渲染订单 ==========
function renderRechargeOrders(orders) {
    const tbody = document.getElementById('recharge-tbody');
    if (!tbody) return;

    if (!orders.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-text">📭 暂无充值订单</td></tr>';
        return;
    }

    tbody.innerHTML = orders.map(order => {
        const statusHtml = getStatusBadge(order.status);
        const actionsHtml = order.status === 0 || order.status === 1
            ? `<button class="btn-approve" onclick="approveRecharge('${order.order_no}')">✅ 通过</button>
               <button class="btn-reject" onclick="rejectRecharge('${order.order_no}')">❌ 拒绝</button>`
            : '<span style="color:var(--text-muted)">-</span>';

        return `<tr>
            <td><code>${order.order_no}</code></td>
            <td>${renderUserCell(order.username, order.user_id)}</td>
            <td><span style="color:var(--accent-green);font-weight:600">¥${order.amount}</span></td>
            <td>${order.chips || Math.floor(order.amount * 100)}</td>
            <td>${statusHtml}</td>
            <td>${formatDate(order.created_at)}</td>
            <td>${actionsHtml}</td>
        </tr>`;
    }).join('');
}

function renderWithdrawOrders(orders) {
    const tbody = document.getElementById('withdraw-tbody');
    if (!tbody) return;

    if (!orders.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-text">📭 暂无提现订单</td></tr>';
        return;
    }

    tbody.innerHTML = orders.map(order => {
        const statusHtml = getWithdrawStatusBadge(order.status);
        const actionsHtml = order.status === 0
            ? `<button class="btn-approve" onclick="approveWithdraw('${order.order_no}')">✅ 通过</button>
               <button class="btn-approve" style="background:rgba(255,165,0,0.15);color:#ff9500;border-color:rgba(255,165,0,0.3)" onclick="manualApproveWithdraw('${order.order_no}')">📝 手动通过</button>
               <button class="btn-reject" onclick="rejectWithdraw('${order.order_no}')">❌ 拒绝</button>`
            : '<span style="color:var(--text-muted)">-</span>';

        return `<tr>
            <td><code>${order.order_no}</code></td>
            <td>${renderUserCell(order.username, order.user_id)}</td>
            <td><span style="color:var(--accent-red);font-weight:600">¥${order.amount}</span></td>
            <td><code style="font-size:11px">${truncateAddress(order.to_address)}</code></td>
            <td>${statusHtml}</td>
            <td>${formatDate(order.created_at)}</td>
            <td>${actionsHtml}</td>
        </tr>`;
    }).join('');
}

// ========== 渲染用户 ==========
let usersCurrentPage = 1;
const USERS_PAGE_SIZE = 15;

function renderUsers(users, pageData) {
    const tbody = document.getElementById('users-tbody');
    if (!tbody) return;

    if (!users.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-text">📭 暂无用户</td></tr>';
        document.getElementById('users-pagination').innerHTML = '';
        return;
    }

    tbody.innerHTML = users.map(user => {
        const isBanned = user.status === 0 || user.status === 'banned';
        const statusHtml = isBanned
            ? '<span class="status-badge status-banned">🚫 已封禁</span>'
            : '<span class="status-badge status-active">✅ 正常</span>';

        const banBtn = isBanned
            ? `<button class="btn-unban" onclick="updateUserStatus(${user.id}, 'active')">🔓 解封</button>`
            : `<button class="btn-ban" onclick="updateUserStatus(${user.id}, 'banned')">🔒 封禁</button>`;

        const nickname = user.nickname || '-';
        const username = user.username || '-';

        return `<tr>
            <td><code>#${user.id}</code></td>
            <td><span style="color:#60a5fa;font-weight:500">${escapeHtml(username)}</span></td>
            <td>${escapeHtml(nickname)}</td>
            <td><span style="color:var(--accent-green);font-weight:600">${user.chips?.toLocaleString() || 0}</span></td>
            <td>${formatDate(user.created_at)}</td>
            <td>${statusHtml}</td>
            <td>${banBtn}<button class="btn-adjust" onclick="openChipsModal(${user.id}, '${escapeHtml(user.username)}', ${user.chips || 0})">💰 调整</button></td>
        </tr>`;
    }).join('');

    // 分页
    if (pageData && pageData.total) {
        usersCurrentPage = pageData.page || 1;
        renderUsersPagination(pageData.total, pageData.pageSize || USERS_PAGE_SIZE, usersCurrentPage);
    }
}

function renderUsersPagination(total, pageSize, currentPage) {
    const container = document.getElementById('users-pagination');
    if (!container) return;
    const totalPages = Math.ceil(total / pageSize);
    if (totalPages <= 1) { container.innerHTML = `<span class="pagination-info">共 ${total} 个用户</span>`; return; }

    let html = `<span class="pagination-info">共 ${total} 个用户，第 ${currentPage}/${totalPages} 页</span>`;
    html += `<div class="pagination-btns">`;
    html += `<button class="page-btn" ${currentPage <= 1 ? 'disabled' : ''} onclick="goUsersPage(${currentPage - 1})">上一页</button>`;

    // 显示页码
    const maxShow = 5;
    let start = Math.max(1, currentPage - Math.floor(maxShow / 2));
    let end = Math.min(totalPages, start + maxShow - 1);
    if (end - start < maxShow - 1) start = Math.max(1, end - maxShow + 1);

    if (start > 1) html += `<button class="page-btn" onclick="goUsersPage(1)">1</button>`;
    if (start > 2) html += `<span class="page-dots">...</span>`;
    for (let i = start; i <= end; i++) {
        html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="goUsersPage(${i})">${i}</button>`;
    }
    if (end < totalPages - 1) html += `<span class="page-dots">...</span>`;
    if (end < totalPages) html += `<button class="page-btn" onclick="goUsersPage(${totalPages})">${totalPages}</button>`;

    html += `<button class="page-btn" ${currentPage >= totalPages ? 'disabled' : ''} onclick="goUsersPage(${currentPage + 1})">下一页</button>`;
    html += `</div>`;
    container.innerHTML = html;
}

function goUsersPage(page) {
    const searchQuery = (document.getElementById('user-search')?.value || '').trim();
    send({ type: 'admin_get_users', page: page, pageSize: USERS_PAGE_SIZE, search: searchQuery || undefined });
}

// ========== 渲染在线玩家 ==========
function renderOnlinePlayers(players) {
    const tbody = document.getElementById('online-tbody');
    if (!tbody) return;

    const totalEl = document.getElementById('online-total');
    const inRoomEl = document.getElementById('online-inroom');
    const idleEl = document.getElementById('online-idle');

    const total = players.length;
    const inRoom = players.filter(p => p.status === '游戏中').length;
    const idle = total - inRoom;

    if (totalEl) totalEl.textContent = total;
    if (inRoomEl) inRoomEl.textContent = inRoom;
    if (idleEl) idleEl.textContent = idle;

    if (!players.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-text">📭 暂无在线玩家</td></tr>';
        return;
    }

    tbody.innerHTML = players.map(p => {
        const timeStr = p.onlineTime > 3600
            ? `${Math.floor(p.onlineTime / 3600)}小时${Math.floor((p.onlineTime % 3600) / 60)}分钟`
            : p.onlineTime > 60
                ? `${Math.floor(p.onlineTime / 60)}分钟`
                : `${p.onlineTime}秒`;
        return `<tr>
            <td>${renderUserCell(p.username, p.id, p.nickname)}</td>
            <td>${p.location}</td>
            <td><span class="status-badge ${p.status === '游戏中' ? 'status-approved' : 'status-active'}">${p.status === '游戏中' ? '🎮 游戏中' : '🟢 在线'}</span></td>
            <td>${timeStr}</td>
        </tr>`;
    }).join('');
}

// ========== 渲染房间列表 ==========
function renderRooms(rooms) {
    const tbody = document.getElementById('rooms-tbody');
    if (!tbody) return;

    if (!rooms.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-text">📭 暂无房间</td></tr>';
        return;
    }

    tbody.innerHTML = rooms.map(r => {
        const typeMap = { standard: '标准', advanced: '高级', vip: 'VIP' };
        const statusMap = { waiting: '🟡 等待中', playing: '🟢 游戏中', finished: '⚪ 已结束' };
        return `<tr>
            <td><code>#${r.id}</code></td>
            <td>${escapeHtml(r.name)}</td>
            <td>${typeMap[r.type] || r.type || '标准'}</td>
            <td>${r.playerCount}/${r.maxPlayers}</td>
            <td><span class="status-badge ${r.status === 'playing' ? 'status-approved' : 'status-pending'}">${statusMap[r.status] || r.status}</span></td>
            <td>${r.baseBet || 0}</td>
            <td>-</td>
        </tr>`;
    }).join('');
}

// ========== 辅助函数 ==========
function renderUserCell(username, userId, nickname) {
    const displayName = nickname || username || '未知用户';
    return `<div class="user-cell">
        <span class="user-avatar-sm">👤</span>
        <div class="user-info-sm">
            <span class="user-name-sm">${escapeHtml(displayName)}</span>
            <span class="user-id-sm">ID: ${userId}</span>
        </div>
    </div>`;
}

function getStatusBadge(status) {
    const map = {
        0: { text: '⏳ 待支付', class: 'status-pending' },
        1: { text: '✅ 已支付', class: 'status-approved' },
        2: { text: '🎉 已完成', class: 'status-approved' },
        3: { text: '❌ 已取消', class: 'status-rejected' }
    };
    const s = map[status] || { text: '未知', class: 'status-pending' };
    return `<span class="status-badge ${s.class}">${s.text}</span>`;
}

function getWithdrawStatusBadge(status) {
    const map = {
        0: { text: '⏳ 待审核', class: 'status-pending' },
        1: { text: '✅ 已通过', class: 'status-approved' },
        2: { text: '❌ 已拒绝', class: 'status-rejected' },
        3: { text: '🗑️ 已取消', class: 'status-rejected' }
    };
    const s = map[status] || { text: '未知', class: 'status-pending' };
    return `<span class="status-badge ${s.class}">${s.text}</span>`;
}

function formatDate(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function truncateAddress(addr) {
    if (!addr || addr.length < 20) return addr || '-';
    return addr.substring(0, 10) + '...' + addr.substring(addr.length - 8);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function updateBadge(type, count) {
    const badge = document.getElementById(`nav-badge-${type}`);
    if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? 'inline-block' : 'none';
    }
}

// ========== 操作函数 ==========
function approveRecharge(orderNo) {
    if (!confirm('确认通过该充值订单？')) return;
    send({ type: 'admin_approve_recharge', orderNo: orderNo });
}

function rejectRecharge(orderNo) {
    if (!confirm('确认拒绝该充值订单？')) return;
    send({ type: 'admin_reject_recharge', orderNo: orderNo });
}

function approveWithdraw(orderNo) {
    if (!confirm('确认通过该提现订单？（将自动执行链上转账）')) return;
    send({ type: 'admin_approve_withdraw', orderNo: orderNo });
}

function manualApproveWithdraw(orderNo) {
    if (!confirm('确认手动标记该提现订单为已通过？（不执行链上转账，需线下手动打款）')) return;
    send({ type: 'admin_approve_withdraw', orderNo: orderNo, manual: true });
}

function rejectWithdraw(orderNo) {
    if (!confirm('确认拒绝该提现订单？')) return;
    send({ type: 'admin_reject_withdraw', orderNo: orderNo });
}

function updateUserStatus(userId, status) {
    const action = status === 'banned' ? '封禁' : '解封';
    if (!confirm(`确认${action}该用户？`)) return;
    const statusCode = status === 'banned' ? 0 : 1;
    send({ type: 'admin_update_user_status', userId: userId, status: statusCode });
}

// ========== 筹码调整弹窗 ==========
function openChipsModal(userId, username, currentChips) {
    adjustTargetUserId = userId;
    document.getElementById('modal-username').textContent = username;
    document.getElementById('modal-user-id').textContent = `ID: ${userId}`;
    document.getElementById('modal-current-chips').textContent = currentChips.toLocaleString();
    document.getElementById('modal-chips-amount').value = '';
    document.getElementById('chips-modal').classList.remove('hidden');
}

function closeChipsModal() {
    document.getElementById('chips-modal').classList.add('hidden');
    adjustTargetUserId = null;
}

function setChipsAmount(amount) {
    document.getElementById('modal-chips-amount').value = amount;
}

function bindChipsModal() {
    document.getElementById('btn-confirm-chips').addEventListener('click', () => {
        const amount = parseInt(document.getElementById('modal-chips-amount').value);
        if (isNaN(amount) || amount === 0) {
            showToast('请输入有效的调整数量', 'error');
            return;
        }
        send({ type: 'admin_adjust_chips', userId: adjustTargetUserId, amount: amount });
    });

    document.getElementById('btn-cancel-chips').addEventListener('click', closeChipsModal);

    document.getElementById('chips-modal').addEventListener('click', (e) => {
        if (e.target.classList.contains('modal-overlay')) {
            closeChipsModal();
        }
    });
}

// ========== 订单详情弹窗 ==========
function closeOrderModal() {
    document.getElementById('order-modal').classList.add('hidden');
}

// ========== 筛选和搜索 ==========
function bindFilters() {
    const rechargeFilter = document.getElementById('recharge-filter');
    if (rechargeFilter) {
        rechargeFilter.addEventListener('change', (e) => {
            // TODO: 实现筛选逻辑
            console.log('充值筛选:', e.target.value);
        });
    }

    const withdrawFilter = document.getElementById('withdraw-filter');
    if (withdrawFilter) {
        withdrawFilter.addEventListener('change', (e) => {
            // TODO: 实现筛选逻辑
            console.log('提现筛选:', e.target.value);
        });
    }
}

function bindSearch() {
    const searchInput = document.getElementById('user-search');
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') searchUsers();
        });
    }
}

function searchUsers() {
    const query = (document.getElementById('user-search')?.value || '').trim();
    send({ type: 'admin_get_users', page: 1, pageSize: USERS_PAGE_SIZE, search: query || undefined });
}

function filterUsers(query) {
    // 不再使用客户端过滤，搜索由服务端完成
}

function debounce(fn, delay) {
    let timer = null;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

// ========== 地址保存 ==========
function bindAddressSave() {
    document.getElementById('btn-save-address').addEventListener('click', () => {
        const address = document.getElementById('new-address').value.trim();
        if (!address || address.length < 20) {
            showToast('请输入有效的收款地址', 'error');
            return;
        }
        if (!confirm('确认更新收款地址？错误的地址将导致资金丢失！')) return;
        send({ type: 'admin_set_recharge_address', address: address });
    });
}

// ========== 退出登录 ==========
function bindLogout() {
    document.getElementById('btn-logout').addEventListener('click', () => {
        if (!confirm('确认退出登录？')) return;
        localStorage.removeItem('isAdmin');
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUser');
        window.location.href = 'admin.html';
    });
}

// ========== 设置保存 ==========
function saveSettings() {
    const settings = {
        minRecharge: document.getElementById('setting-min-recharge')?.value,
        maxRecharge: document.getElementById('setting-max-recharge')?.value,
        chipRate: document.getElementById('setting-chip-rate')?.value,
        turnTimeout: document.getElementById('setting-turn-timeout')?.value,
        maxRechargePerRound: document.getElementById('setting-max-recharge-per-round')?.value,
        withdrawAudit: document.getElementById('setting-withdraw-audit')?.value
    };
    send({ type: 'admin_save_settings', settings: settings });
    showToast('💾 设置已保存', 'success');
}

// ========== 渲染设置 ==========
function renderSettings(data) {
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
    };
    setVal('setting-min-recharge', data.min_recharge);
    setVal('setting-max-recharge', data.max_recharge);
    setVal('setting-chip-rate', data.chip_to_usdt_rate);
    setVal('setting-turn-timeout', data.turn_timeout);
    setVal('setting-max-recharge-per-round', data.max_recharge_per_round);
    setVal('setting-withdraw-audit', data.withdraw_audit);
}

// ========== Toast 提示 ==========
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;

    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}
