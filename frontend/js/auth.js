/**
 * 登录注册模块
 * 用户认证和注册功能
 */

// WebSocket连接
let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;
let connectionTimeout = null;

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    initWebSocket();
    bindEvents();
});

// 初始化WebSocket
function initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    ws = new WebSocket(wsUrl);
    
    // 连接超时检测
    connectionTimeout = setTimeout(() => {
        if (ws && ws.readyState === WebSocket.CONNECTING) {
            ws.close();
            showToast('连接超时，请检查后端服务是否启动', 'error');
        }
    }, 5000);
    
    ws.onopen = () => {
        clearTimeout(connectionTimeout);
        console.log('[Auth] WebSocket连接成功');
        reconnectAttempts = 0;
    };
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };
    
    ws.onclose = () => {
        clearTimeout(connectionTimeout);
        console.log('[Auth] WebSocket连接关闭');
        attemptReconnect();
    };
    
    ws.onerror = (err) => {
        clearTimeout(connectionTimeout);
        console.error('[Auth] WebSocket错误:', err);
    };
}

// 重连
function attemptReconnect() {
    if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        reconnectAttempts++;
        setTimeout(() => {
            console.log(`[Auth] 尝试重连 (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);
            initWebSocket();
        }, 3000);
    }
}

// 绑定事件
function bindEvents() {
    // 切换登录/注册
    document.getElementById('show-register').addEventListener('click', (e) => {
        e.preventDefault();
        showRegisterForm();
    });
    
    document.getElementById('show-login').addEventListener('click', (e) => {
        e.preventDefault();
        showLoginForm();
    });
    
    document.getElementById('show-forgot').addEventListener('click', (e) => {
        e.preventDefault();
        showForgotForm();
    });
    
    document.getElementById('show-login-from-forgot').addEventListener('click', (e) => {
        e.preventDefault();
        showLoginForm();
    });
    
    // 登录
    document.getElementById('btn-login').addEventListener('click', handleLogin);
    document.getElementById('login-password').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleLogin();
    });
    
    // 注册
    document.getElementById('btn-register').addEventListener('click', handleRegister);
    document.getElementById('reg-phone').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleRegister();
    });
    
    // 找回密码
    document.getElementById('btn-reset-password').addEventListener('click', handleResetPassword);
    document.getElementById('forgot-confirm-password').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleResetPassword();
    });
}

// 显示登录表单
function showLoginForm() {
    document.getElementById('login-form').classList.remove('hidden');
    document.getElementById('register-form').classList.add('hidden');
    document.getElementById('forgot-form').classList.add('hidden');
}

// 显示注册表单
function showRegisterForm() {
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
    document.getElementById('forgot-form').classList.add('hidden');
}

// 显示找回密码表单
function showForgotForm() {
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.add('hidden');
    document.getElementById('forgot-form').classList.remove('hidden');
}

// 处理登录
function handleLogin() {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    
    if (!username) {
        showToast('请输入用户名', 'error');
        return;
    }
    
    if (username.length < 2) {
        showToast('用户名至少2位字符', 'error');
        return;
    }
    
    if (username.length > 20) {
        showToast('用户名不能超过20位字符', 'error');
        return;
    }
    
    if (!password) {
        showToast('请输入密码', 'error');
        return;
    }
    
    if (password.length < 6) {
        showToast('密码长度至少6位', 'error');
        return;
    }
    
    // 按钮loading状态
    const btn = document.getElementById('btn-login');
    btn.disabled = true;
    btn.textContent = '登录中...';
    
    send({
        type: 'login',
        username: username,
        password: password
    });
}

// 处理注册
function handleRegister() {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const email = document.getElementById('reg-email').value.trim();
    const phone = document.getElementById('reg-phone').value.trim();
    
    if (!username) {
        showToast('请输入用户名', 'error');
        return;
    }
    
    if (username.length < 2) {
        showToast('用户名至少2位字符', 'error');
        return;
    }
    
    if (username.length > 20) {
        showToast('用户名不能超过20位字符', 'error');
        return;
    }
    
    if (!password || password.length < 6) {
        showToast('密码至少6位', 'error');
        return;
    }
    
    if (!email) {
        showToast('请输入邮箱，用于找回密码', 'error');
        return;
    }
    
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('邮箱格式不正确', 'error');
        return;
    }
    
    // 按钮loading状态
    const btn = document.getElementById('btn-register');
    btn.disabled = true;
    btn.textContent = '注册中...';
    
    send({
        type: 'register',
        username: username,
        password: password,
        email: email,
        phone: phone || null
    });
}

// 处理重置密码
function handleResetPassword() {
    const username = document.getElementById('forgot-username').value.trim();
    const email = document.getElementById('forgot-email').value.trim();
    const newPassword = document.getElementById('forgot-new-password').value;
    const confirmPassword = document.getElementById('forgot-confirm-password').value;
    
    if (!username) {
        showToast('请输入用户名', 'error');
        return;
    }
    
    if (!email) {
        showToast('请输入邮箱', 'error');
        return;
    }
    
    if (!newPassword || newPassword.length < 6) {
        showToast('新密码至少6位', 'error');
        return;
    }
    
    if (newPassword !== confirmPassword) {
        showToast('两次输入的密码不一致', 'error');
        return;
    }
    
    const btn = document.getElementById('btn-reset-password');
    btn.disabled = true;
    btn.textContent = '重置中...';
    
    send({
        type: 'reset_password',
        username: username,
        email: email,
        newPassword: newPassword
    });
}

// 处理消息
function handleMessage(data) {
    console.log('[Auth] 收到消息:', data.type);
    
    switch (data.type) {
         case 'login_success':
             // 保存登录信息
             localStorage.setItem('token', data.token);
             localStorage.setItem('userId', data.userId);
             localStorage.setItem('username', data.username);
             localStorage.setItem('playerId', data.playerId);
             localStorage.setItem('chips', data.chips);
             localStorage.setItem('isGuest', 'false');
             if (data.nickname) localStorage.setItem('nickname', data.nickname);
             if (data.avatar) localStorage.setItem('avatar', data.avatar);
            
            showToast('登录成功！', 'success');
            
            // 断开旧WS连接再跳转，避免与index.html的WS冲突
            document.getElementById('btn-login').disabled = true;
            setTimeout(() => {
                if (ws) { ws.close(); ws = null; }
                window.location.href = 'index.html';
            }, 500);
            break;
            
        case 'login_failed':
            document.getElementById('btn-login').disabled = false;
            document.getElementById('btn-login').textContent = '登录';
            showToast(data.message, 'error');
            break;
            
         case 'register_success':
             // 保存登录信息
             localStorage.setItem('token', data.token);
             localStorage.setItem('userId', data.userId);
             localStorage.setItem('username', data.username);
             localStorage.setItem('playerId', data.playerId);
             localStorage.setItem('chips', data.chips);
             localStorage.setItem('isGuest', 'false');
             if (data.nickname) localStorage.setItem('nickname', data.nickname);
             if (data.avatar) localStorage.setItem('avatar', data.avatar);
             
             // 新注册玩家，设置新手引导标记为 false，首次登录时显示
             localStorage.setItem('hasSeenTutorial', 'false');
            
            showToast('注册成功！', 'success');
            
            // 断开旧WS连接再跳转
            document.getElementById('btn-register').disabled = true;
            setTimeout(() => {
                if (ws) { ws.close(); ws = null; }
                window.location.href = 'index.html';
            }, 500);
            break;
            
        case 'register_failed':
            document.getElementById('btn-register').disabled = false;
            document.getElementById('btn-register').textContent = '注册';
            showToast(data.message, 'error');
            break;
            
        case 'reset_password_success':
            document.getElementById('btn-reset-password').disabled = false;
            document.getElementById('btn-reset-password').textContent = '重置密码';
            showToast(data.message || '密码重置成功！', 'success');
            setTimeout(() => {
                showLoginForm();
            }, 1500);
            break;
            
        case 'reset_password_failed':
            document.getElementById('btn-reset-password').disabled = false;
            document.getElementById('btn-reset-password').textContent = '重置密码';
            showToast(data.message, 'error');
            break;
            
        case 'error':
            showToast(data.message, 'error');
            break;
    }
}

// 发送消息
function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    } else {
        showToast('网络连接失败，请刷新页面重试', 'error');
        // 恢复按钮状态
        const loginBtn = document.getElementById('btn-login');
        const registerBtn = document.getElementById('btn-register');
        const resetBtn = document.getElementById('btn-reset-password');
        if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = '登录'; }
        if (registerBtn) { registerBtn.disabled = false; registerBtn.textContent = '注册'; }
        if (resetBtn) { resetBtn.disabled = false; resetBtn.textContent = '重置密码'; }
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
