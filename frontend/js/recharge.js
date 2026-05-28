/**
 * USDT充值模块
 * 处理充值订单创建、查询、状态更新
 */

// WebSocket连接
let ws = null;
let currentOrder = null;
let countdownInterval = null;
let shouldReconnect = true;

// 兑换比例
const CHIP_RATE = 1000; // 1 USDT = 1000 筹码

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    initWebSocket();
    bindEvents();
    loadUserInfo();
});

// 初始化WebSocket
function initWebSocket() {
    shouldReconnect = true;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
        console.log('[Recharge] WebSocket连接成功');
        
        const userId = localStorage.getItem('userId');
        const username = localStorage.getItem('username');
        const token = localStorage.getItem('token');
        const playerId = localStorage.getItem('playerId');
        
        if (userId && username) {
            const authId = playerId || userId;
            send({ type: 'auth', username: username, playerId: authId, userId: userId });
        } else {
            console.log('[Recharge] 用户未登录，跳转至登录页');
            window.location.href = 'login.html';
        }
    };
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };
    
    ws.onclose = () => {
        console.log('[Recharge] WebSocket连接关闭');
        if (shouldReconnect) {
            setTimeout(initWebSocket, 3000);
        }
    };
    
    ws.onerror = (err) => {
        console.error('[Recharge] WebSocket错误:', err);
    };
}

window.addEventListener('beforeunload', () => {
    if (ws) {
        shouldReconnect = false;
        ws.close();
    }
});

// 绑定事件
function bindEvents() {
    // 金额输入
    const amountInput = document.getElementById('recharge-amount');
    amountInput.addEventListener('input', updateExpectedChips);
    
    // 快捷金额按钮
    document.querySelectorAll('.quick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const amount = btn.dataset.amount;
            amountInput.value = amount;
            updateExpectedChips();
            
            // 更新按钮状态
            document.querySelectorAll('.quick-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });
    
    // 创建订单
    document.getElementById('btn-create-order').addEventListener('click', createOrder);
    
    // 取消订单
    document.getElementById('btn-cancel-order').addEventListener('click', cancelOrder);
    
    // 刷新状态
    document.getElementById('btn-check-status').addEventListener('click', () => {
        loadRechargeRecords();
        showToast('状态已刷新', 'success');
    });
    
    // 我已转账按钮
    document.getElementById('btn-confirm-transfer').addEventListener('click', confirmTransfer);
    
    // 复制按钮
    document.querySelectorAll('.btn-copy').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.target;
            const text = document.getElementById(targetId).textContent;
            copyToClipboard(text);
        });
    });
}

// 更新预计到账筹码
function updateExpectedChips() {
    const amount = parseFloat(document.getElementById('recharge-amount').value) || 0;
    const chips = Math.floor(amount * CHIP_RATE);
    document.getElementById('expected-chips').textContent = chips.toLocaleString();
}

// 加载用户信息
function loadUserInfo() {
    const chips = localStorage.getItem('chips') || 0;
    document.getElementById('current-chips').textContent = parseInt(chips).toLocaleString();
}

// 创建订单
function createOrder() {
    const amount = parseFloat(document.getElementById('recharge-amount').value);
    
    if (!amount || amount < 10) {
        showToast('最小充值金额为 10 USDT', 'error');
        return;
    }
    
    if (amount > 10000) {
        showToast('最大充值金额为 10000 USDT', 'error');
        return;
    }
    
    send({
        type: 'create_recharge_order',
        amount: amount
    });
}

// 取消订单
function cancelOrder() {
    if (!currentOrder) return;
    
    if (confirm('确定要取消这个充值订单吗？')) {
        send({
            type: 'cancel_recharge_order',
            orderNo: currentOrder.orderNo
        });
    }
}

// 加载充值记录
function loadRechargeRecords() {
    send({ type: 'get_recharge_records' });
}

// 我已转账 - 手动触发状态检查
function confirmTransfer() {
    if (!currentOrder) {
        showToast('请先创建充值订单', 'error');
        return;
    }
    
    // 检查订单是否还在有效期内
    const now = Date.now();
    if (currentOrder.expiredAt && now > currentOrder.expiredAt) {
        showToast('订单已过期，请重新创建', 'error');
        hidePaymentSection();
        currentOrder = null;
        return;
    }
    
    // 发送检查请求
    send({
        type: 'check_recharge_status',
        orderNo: currentOrder.orderNo
    });
    
    showToast('正在检查转账状态，请稍候...', 'info');
}

// 处理消息
function handleMessage(data) {
    console.log('[Recharge] 收到消息:', data.type);
    
    switch (data.type) {
        case 'auth_success':
            console.log('[Recharge] 认证成功:', data.playerId);
            send({ type: 'get_user_info' });
            send({ type: 'get_recharge_records' });
            break;
            
        case 'auth_failed':
            console.log('[Recharge] 认证失败:', data.message);
            showToast('认证失败，请重新登录', 'error');
            setTimeout(() => {
                window.location.href = 'login.html';
            }, 1500);
            break;
            
        case 'user_info':
            document.getElementById('current-chips').textContent = 
                parseInt(data.user.chips).toLocaleString();
            localStorage.setItem('chips', data.user.chips);
            break;
            
        case 'recharge_order_created':
            currentOrder = data;
            showPaymentSection(data);
            showToast('订单创建成功，请完成转账', 'success');
            break;
            
        case 'recharge_records':
            renderRechargeRecords(data.records);
            break;
            
        case 'recharge_order_cancelled':
            hidePaymentSection();
            currentOrder = null;
            showToast('订单已取消', 'info');
            loadRechargeRecords();
            break;
            
        case 'recharge_status_checked':
            // 处理状态检查结果
            if (data.status === 2) {
                // 已完成
                showToast(data.message, 'success');
                hidePaymentSection();
                currentOrder = null;
                loadUserInfo(); // 刷新筹码显示
            } else if (data.status === 1) {
                // 已支付，等待确认
                showToast(data.message, 'info');
            } else if (data.status === 0) {
                // 待支付
                showToast(data.message, 'warning');
            } else {
                // 其他状态
                showToast(data.message, 'error');
                if (data.status === 3) {
                    hidePaymentSection();
                    currentOrder = null;
                }
            }
            break;
            
        case 'error':
            showToast(data.message, 'error');
            break;
            
        case 'kicked_by_new_login':
            shouldReconnect = false;
            if (ws) ws.close();
            alert('您的账号在其他网页登录，如非本人操作请尽快修改密码');
            localStorage.clear();
            window.location.replace('login.html');
            break;
    }
}

// 显示支付信息
function showPaymentSection(data) {
    document.getElementById('create-order-section').classList.add('hidden');
    document.getElementById('payment-section').classList.remove('hidden');
    
    // 填充订单信息
    document.getElementById('order-no').textContent = data.orderNo;
    document.getElementById('order-amount').textContent = data.amount;
    document.getElementById('order-chips').textContent = 
        Math.floor(data.amount * CHIP_RATE).toLocaleString();
    document.getElementById('step-amount').textContent = data.amount;
    document.getElementById('wallet-address').textContent = data.address;
    
    // 启动倒计时
    startCountdown(data.expiredAt);
    
    // 生成二维码（实际项目中使用二维码库）
    generateQRCode(data.address, data.amount);
}

// 隐藏支付信息
function hidePaymentSection() {
    document.getElementById('create-order-section').classList.remove('hidden');
    document.getElementById('payment-section').classList.add('hidden');
    
    // 清除倒计时
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
}

// 启动倒计时
function startCountdown(expiredAt) {
    if (countdownInterval) {
        clearInterval(countdownInterval);
    }
    
    const updateCountdown = () => {
        const now = Date.now();
        const remaining = expiredAt - now;
        
        if (remaining <= 0) {
            document.getElementById('order-countdown').textContent = '已过期';
            clearInterval(countdownInterval);
            hidePaymentSection();
            showToast('订单已过期', 'error');
            return;
        }
        
        const minutes = Math.floor(remaining / 60000);
        const seconds = Math.floor((remaining % 60000) / 1000);
        document.getElementById('order-countdown').textContent = 
            `${minutes}:${seconds.toString().padStart(2, '0')}`;
    };
    
    updateCountdown();
    countdownInterval = setInterval(updateCountdown, 1000);
}

// 渲染充值记录
function renderRechargeRecords(records) {
    const container = document.getElementById('recharge-list');
    
    if (!records || records.length === 0) {
        container.innerHTML = '<p class="empty">暂无充值记录</p>';
        return;
    }
    
    const statusClass = {
        '待支付': 'pending',
        '已支付': 'paid',
        '已完成': 'completed',
        '已取消': 'cancelled'
    };
    
    container.innerHTML = records.map(record => `
        <div class="recharge-item">
            <div class="recharge-info">
                <div class="recharge-amount">${record.amount} USDT</div>
                <div class="recharge-time">${formatTime(record.created_at)}</div>
            </div>
            <div class="recharge-status ${statusClass[record.statusText] || 'pending'}">
                ${record.statusText}
            </div>
        </div>
    `).join('');
}

// 生成二维码
function generateQRCode(address, amount) {
    const qrContainer = document.getElementById('qr-code');
    
    // 使用Google Charts API生成二维码（实际项目中可以使用qrcode.js）
    const qrData = `tron:${address}?amount=${amount}&token=USDT`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrData)}`;
    
    qrContainer.innerHTML = `<img src="${qrUrl}" alt="收款二维码" style="width: 100%; height: 100%; object-fit: contain;">`;
}

// 复制到剪贴板
function copyToClipboard(text) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => {
            showToast('已复制到剪贴板', 'success');
        }).catch(() => {
            showToast('复制失败', 'error');
        });
    } else {
        // 降级方案
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast('已复制到剪贴板', 'success');
    }
}

// 格式化时间
function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

// 发送消息
function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    } else {
        showToast('网络连接失败，请刷新页面重试', 'error');
    }
}

// 显示Toast提示
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}
