/**
 * USDT提现模块
 * 处理提现订单创建、查询、状态更新
 */

let ws = null;
let shouldReconnect = true;

const CHIP_RATE = 1000;
const WITHDRAW_FEE_RATE = 0.05;

document.addEventListener('DOMContentLoaded', () => {
    initWebSocket();
    bindEvents();
    loadUserInfo();
});

function initWebSocket() {
    shouldReconnect = true;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
        console.log('[Withdraw] WebSocket连接成功');
        
        const userId = localStorage.getItem('userId');
        const username = localStorage.getItem('username');
        const token = localStorage.getItem('token');
        const playerId = localStorage.getItem('playerId');
        
        if (userId && username) {
            const authId = playerId || userId;
            send({ type: 'auth', username: username, playerId: authId, userId: userId });
        } else {
            console.log('[Withdraw] 用户未登录，跳转至登录页');
            window.location.href = 'login.html';
        }
    };
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };
    
    ws.onclose = () => {
        console.log('[Withdraw] WebSocket连接关闭');
        if (shouldReconnect) {
            setTimeout(initWebSocket, 3000);
        }
    };
    
    ws.onerror = (err) => {
        console.error('[Withdraw] WebSocket错误:', err);
    };
}

window.addEventListener('beforeunload', () => {
    if (ws) {
        shouldReconnect = false;
        ws.close();
    }
});

function bindEvents() {
    const amountInput = document.getElementById('withdraw-amount');
    amountInput.addEventListener('input', updateExpectedChips);
    
    document.querySelectorAll('.quick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const amount = btn.dataset.amount;
            amountInput.value = amount;
            updateExpectedChips();
            
            document.querySelectorAll('.quick-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });
    
    document.getElementById('btn-create-order').addEventListener('click', createOrder);
}

function updateExpectedChips() {
    const amount = parseFloat(document.getElementById('withdraw-amount').value) || 0;
    const chips = Math.ceil(amount * CHIP_RATE);
    const fee = (amount * WITHDRAW_FEE_RATE).toFixed(2);
    const actualAmount = (amount * (1 - WITHDRAW_FEE_RATE)).toFixed(2);
    document.getElementById('expected-chips').textContent = chips.toLocaleString();
    
    const feeInfoEl = document.getElementById('fee-info');
    if (feeInfoEl) {
        if (amount > 0) {
            feeInfoEl.innerHTML = `手续费: <strong>${fee} USDT</strong> (5%) | 实际到账: <strong>${actualAmount} USDT</strong>`;
            feeInfoEl.style.display = 'block';
        } else {
            feeInfoEl.style.display = 'none';
        }
    }
}

function loadUserInfo() {
    const chips = localStorage.getItem('chips') || 0;
    document.getElementById('current-chips').textContent = parseInt(chips).toLocaleString();
}

function createOrder() {
    const amount = parseFloat(document.getElementById('withdraw-amount').value);
    const toAddress = document.getElementById('withdraw-address').value.trim();
    
    if (!amount || amount < 10) {
        showToast('最小提现金额为 10 USDT', 'error');
        return;
    }
    
    if (amount > 10000) {
        showToast('最大提现金额为 10000 USDT', 'error');
        return;
    }
    
    if (!toAddress) {
        showToast('请输入TRC20收款地址', 'error');
        return;
    }
    
    if (!/^T[A-Za-z1-9]{33}$/.test(toAddress)) {
        showToast('请输入有效的TRC20地址（以T开头，34位字符）', 'error');
        return;
    }
    
    send({
        type: 'create_withdraw_order',
        amount: amount,
        toAddress: toAddress
    });
}

function loadWithdrawRecords() {
    send({ type: 'get_withdraw_records' });
}

function handleMessage(data) {
    console.log('[Withdraw] 收到消息:', data.type);
    
    switch (data.type) {
        case 'auth_success':
            console.log('[Withdraw] 认证成功:', data.playerId);
            send({ type: 'get_user_info' });
            send({ type: 'get_withdraw_records' });
            break;
            
        case 'auth_failed':
            console.log('[Withdraw] 认证失败:', data.message);
            showToast('认证失败，请重新登录', 'error');
            setTimeout(() => {
                window.location.href = 'login.html';
            }, 1500);
            break;
            
        case 'kicked_by_new_login':
            showToast('账号在其他设备登录，您已被踢出', 'error');
            shouldReconnect = false;
            if (ws) ws.close();
            localStorage.clear();
            setTimeout(() => {
                window.location.href = 'login.html';
            }, 2000);
            break;
            
        case 'user_info':
            document.getElementById('current-chips').textContent = 
                parseInt(data.user.chips).toLocaleString();
            localStorage.setItem('chips', data.user.chips);
            break;
            
        case 'withdraw_order_created':
            if (data.fee !== undefined && data.actualAmount !== undefined) {
                showToast(`提现申请已提交！手续费: ${data.fee} USDT，实际到账: ${data.actualAmount} USDT`, 'success');
            } else {
                showToast('提现申请已提交，等待审核', 'success');
            }
            document.getElementById('withdraw-amount').value = '';
            document.getElementById('withdraw-address').value = '';
            document.getElementById('expected-chips').textContent = '0';
            const feeInfoEl = document.getElementById('fee-info');
            if (feeInfoEl) feeInfoEl.style.display = 'none';
            document.querySelectorAll('.quick-btn').forEach(b => b.classList.remove('active'));
            loadWithdrawRecords();
            break;
            
        case 'withdraw_records':
            renderWithdrawRecords(data.records);
            break;
            
        case 'withdraw_order_cancelled':
            showToast('提现订单已取消', 'info');
            loadWithdrawRecords();
            break;
            
        case 'error':
            showToast(data.message, 'error');
            break;
    }
}

function renderWithdrawRecords(records) {
    const container = document.getElementById('withdraw-list');
    
    if (!records || records.length === 0) {
        container.innerHTML = '<p class="empty">暂无提现记录</p>';
        return;
    }
    
    const statusClass = {
        '待审核': 'pending',
        '已通过': 'completed',
        '已拒绝': 'cancelled',
        '已取消': 'cancelled'
    };
    
    container.innerHTML = records.map(record => `
        <div class="recharge-item">
            <div class="recharge-info">
                <div class="recharge-amount">${record.amount} USDT ${record.fee > 0 ? `<span class="fee-detail">(手续费: ${parseFloat(record.fee).toFixed(2)} → 到账: ${parseFloat(record.actual_amount).toFixed(2)})</span>` : ''}</div>
                <div class="recharge-time">${formatTime(record.created_at)}</div>
            </div>
            <div class="recharge-status ${statusClass[record.statusText] || 'pending'}">
                ${record.statusText}
            </div>
        </div>
    `).join('');
}

function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    } else {
        showToast('网络连接失败，请刷新页面重试', 'error');
    }
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}
