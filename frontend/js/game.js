/**
 * 炸金花 Pro 2.0 - 主游戏逻辑
 * 界面控制、游戏状态管理、交互处理
 */

// ========== 游戏状态 ==========
const SETTLEMENT_EFFECTS_CONFIG = {
    TIMING: { CHIP_FLIGHT_DELAY: 400, CELEBRATION_DELAY: 700, MODAL_DELAY: 1000 },
    CHIP_FLIGHT: { MIN_COUNT: 3, MAX_COUNT_DESKTOP: 12, MAX_COUNT_MOBILE: 6, FLIGHT_DURATION: 800, CHIP_INTERVAL: 75 },
    CELEBRATION: {
        PARTICLE_COUNT_DESKTOP: 100, PARTICLE_COUNT_MOBILE: 50,
        COLORS: ['#ffd700', '#ff3366', '#00ff88', '#00d4ff', '#9d4edd', '#ff9500'],
        DECAY_MIN: 0.01, DECAY_MAX: 0.02, VELOCITY_RANGE: 8, SIZE_MIN: 3, SIZE_MAX: 9
    }
};

const gameState = {
    screen: 'login',      // login, lobby, game
    playerId: null,
    username: null,
    currentRoom: null,
    isHost: false,
    isReady: false,
    hasLooked: false,
    hasFolded: false,
    myCards: [],
    mySeatIndex: 2,       // 自己固定在座位2
    players: [],
    pot: 0,
    currentBet: 0,
    roundCount: 0,        // 回合数
    isMyTurn: false,
    availableActions: [],
    settlementModalVisible: false,
    settlementModalTimestamp: 0
};

const MIN_SETTLEMENT_DISPLAY_DURATION = 1000;

const RECHARGE_STATE = {
    isRecharging: false,
    needAmount: 0,
    currentChips: 0,
    rechargeTimeout: 120,
    actionType: '',
    countdownInterval: null,
    remainingSeconds: 0,
    modalVisible: false
};

const RECHARGE_CONFIG = {
    CHIP_RATE: 1000,
    MIN_AMOUNT: 10,
    MAX_AMOUNT: 10000,
    DEFAULT_WALLET_ADDRESS: 'TRXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
};

// ========== DOM元素缓存 ==========
const $ = {};

// ========== WebSocket客户端 ==========
let wsClient = null;

// 全局错误处理
window.addEventListener('error', (e) => {
    console.error('[Game] 全局错误:', e.message, e.filename, e.lineno);
});

// 捕获未处理的Promise错误
window.addEventListener('unhandledrejection', (e) => {
    console.error('[Game] 未处理的Promise错误:', e.reason);
});

// 立即执行的调试日志
console.log('[Game] ====== 脚本开始执行 v3 ======');
console.log('[Game] 当前时间:', new Date().toISOString());
console.log('[Game] document.readyState:', document.readyState);

// ========== 房间列表自动刷新 ==========
let roomListRefreshInterval = null;

function startRoomListAutoRefresh() {
    stopRoomListAutoRefresh();
    roomListRefreshInterval = setInterval(() => {
        if (gameState.screen === 'lobby' && wsClient && wsClient.connected) {
            wsClient.getRoomList();
        }
    }, 15000);
}

function stopRoomListAutoRefresh() {
    if (roomListRefreshInterval) {
        clearInterval(roomListRefreshInterval);
        roomListRefreshInterval = null;
    }
}

// ========== 初始化 ==========
console.log('[Game] 脚本加载完成，等待DOMContentLoaded...');
console.log('[Game] 当前document.readyState:', document.readyState);

// 如果DOM已经加载完成，立即执行init
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    console.log('[Game] DOM已经加载完成，立即执行init');
    setTimeout(init, 0);
} else {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('[Game] DOMContentLoaded 触发');
        init();
    });
}

function init() {
    console.log('[Game] init 开始');
    const userId = localStorage.getItem('userId');
    const username = localStorage.getItem('username');
    console.log('[Game] localStorage:', { userId, username });
    if (!userId || !username) {
        console.log('[Game] No login info, redirecting to login.html');
        window.location.replace('login.html');
        return;
    }
    try {
        cacheElements();
        console.log('[Game] cacheElements OK');
    } catch (err) {
        console.error('[Game] cacheElements 错误:', err);
    }
    try {
        bindEvents();
        console.log('[Game] bindEvents OK');
    } catch (err) {
        console.error('[Game] bindEvents 错误:', err);
    }
    try {
        initWebSocket();
        console.log('[Game] initWebSocket OK');
    } catch (err) {
        console.error('[Game] initWebSocket 错误:', err);
    }
    
    // 网络状态监听
    window.addEventListener('online', () => {
        console.log('[Game] 网络恢复');
        showToast('网络已恢复', 'success');
        if (wsClient && !wsClient.connected) {
            wsClient.reconnectAttempts = 0;
            wsClient.connect();
        }
    });
    
    window.addEventListener('offline', () => {
        console.log('[Game] 网络断开');
        showToast('网络连接断开，正在尝试恢复...', 'warning');
    });
    
    // 阻止意外关闭
    window.addEventListener('beforeunload', (e) => {
        if (gameState.currentRoom && gameState.currentRoom.status === 'playing') {
            e.preventDefault();
            e.returnValue = '游戏正在进行中，确定要离开吗？';
        }
    });
    
    if (window.TutorialSystem) {
        window.TutorialSystem.addButtonTooltips();
    }
    
    console.log('[Game] init 完成');
}

window.addEventListener('beforeunload', () => {
    if (wsClient && typeof wsClient.disconnect === 'function') {
        wsClient.disconnect();
    }
});

// 不再因页面隐藏就断开连接，保持游戏在线
// document.addEventListener('visibilitychange', () => {
//     if (document.hidden && wsClient && typeof wsClient.disconnect === 'function') {
//         wsClient.disconnect();
//     }
// });

// 缓存DOM元素
function cacheElements() {
    console.log('[Game] cacheElements 开始');
    
    // 屏幕
    $.lobbyScreen = document.getElementById('lobby-screen');
    $.gameScreen = document.getElementById('game-screen');
    
    // 登录界面已移除 - 登录统一在 login.html 处理
    
    // 大厅
    $.currentUsername = document.getElementById('current-username');
    $.userChips = document.getElementById('user-chips');
    $.logoutBtn = document.getElementById('logout-btn');
    $.roomName = document.getElementById('room-name');
    $.roomType = document.getElementById('room-type');
    $.roomPlayers = document.getElementById('room-players');
    $.roomPrivate = document.getElementById('room-private');
    $.roomPassword = document.getElementById('room-password');
    $.passwordGroup = document.getElementById('password-group');
    $.createRoomBtn = document.getElementById('create-room-btn');
    console.log('[Game] createRoomBtn 元素:', $.createRoomBtn);
    $.joinRoomId = document.getElementById('join-room-id');
    $.joinRoomPassword = document.getElementById('join-room-password');
    $.joinPasswordGroup = document.getElementById('join-password-group');
    $.joinRoomBtn = document.getElementById('join-room-btn');
    $.refreshRooms = document.getElementById('refresh-rooms');
    $.roomList = document.getElementById('room-list');
    
    // 游戏
    $.gameRoomName = document.getElementById('game-room-name');
    $.gameRoomType = document.getElementById('game-room-type');
    $.potAmount = document.getElementById('pot-amount');
    $.currentBet = document.getElementById('current-bet');
    $.roundCount = document.getElementById('round-count');  // 回合数显示
    $.leaveRoomBtn = document.getElementById('leave-room-btn');
    $.myChips = document.getElementById('my-chips');
    $.myStatus = document.getElementById('my-status');
    $.myCards = document.getElementById('my-cards');
    $.myBet = document.getElementById('my-bet');
    $.myDealer = document.getElementById('my-dealer');
    
    // 等待区域
    $.waitingArea = document.getElementById('waiting-area');
    $.playersStatusList = document.getElementById('players-status-list');
    $.readyBtn = document.getElementById('ready-btn');
    $.startGameBtn = document.getElementById('start-game-btn');
    
    // 游戏控制
    $.gameControls = document.getElementById('game-controls');
    $.handInfo = document.getElementById('hand-info');
    $.handType = document.getElementById('hand-type');
    $.btnFold = document.getElementById('btn-fold');
    $.btnLook = document.getElementById('btn-look');
    $.btnCall = document.getElementById('btn-call');
    $.callAmount = document.getElementById('call-amount');
    $.btnRaise = document.getElementById('btn-raise');
    // 梭哈按钮已移除: $.btnAllIn = document.getElementById('btn-allin');
    $.btnCompare = document.getElementById('btn-compare');
    $.raiseSelector = document.getElementById('raise-selector');
    $.compareSelector = document.getElementById('compare-selector');
    $.compareTargets = document.getElementById('compare-targets');
    
    // 聊天
    $.chatMessages = document.getElementById('chat-messages');
    $.chatInput = document.getElementById('chat-input');
    $.sendChat = document.getElementById('send-chat');
    $.emojiBtn = document.getElementById('emoji-btn');
    $.emojiPanel = document.getElementById('emoji-panel');
    
    // 游戏日志
    $.gameLog = document.getElementById('game-log');
    
    // 弹窗
    $.gameOverModal = document.getElementById('game-over-modal');
    $.winnerName = document.getElementById('winner-name');
    $.winnerHand = document.getElementById('winner-hand');
    $.winnerAmount = document.getElementById('winner-amount');
    $.continueBtn = document.getElementById('continue-btn');
    
    // Toast
    $.toastContainer = document.getElementById('toast-container');
    
    // 座位
    $.seats = document.querySelectorAll('.seat');
}

// Toast
function showToast(message, type = 'info') {
    // 游戏大厅不显示任何提示
    if (!gameState.currentRoom) return;
    
    const toast = document.getElementById('toast-container');
    if (!toast) return;
    
    const toastEl = document.createElement('div');
    toastEl.className = `toast ${type}`;
    toastEl.textContent = message;
    
    toast.appendChild(toastEl);
    
    setTimeout(() => {
        toastEl.remove();
    }, 3000);
}

const AVATAR_MAP = {
    default: '👤', cool: '😎', cowboy: '🤠', ninja: '🥷',
    fox: '🦊', cat: '🐱', lion: '🦁', panda: '🐼'
};

function updateHeaderAvatar(avatarKey) {
    const emoji = AVATAR_MAP[avatarKey] || AVATAR_MAP.default;
    const headerAvatar = document.getElementById('header-avatar');
    if (headerAvatar) headerAvatar.textContent = emoji;
    const playerAvatar = document.getElementById('player-avatar');
    if (playerAvatar) playerAvatar.textContent = emoji;
}

// 显示个人信息弹窗
function showProfile() {
    console.log('[Game] showProfile called');
    try {
    const userId = localStorage.getItem('userId');
    const username = localStorage.getItem('username');
    const playerId = localStorage.getItem('playerId');
    
    // 优先从大厅显示元素获取最新筹码，fallback到localStorage
    let chips = 0;
    if ($.userChips) {
        chips = parseInt($.userChips.textContent.replace(/,/g, '')) || 0;
    } else {
        chips = parseInt(localStorage.getItem('chips')) || 0;
    }
    
    document.getElementById('profile-username').textContent = username || '--';
    document.getElementById('profile-playerid').textContent = playerId || '--';
    document.getElementById('profile-chips').textContent = chips.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    
    // 同步更新localStorage
    localStorage.setItem('chips', chips.toString());
    
    const displayName = document.getElementById('profile-display-name');
    const savedNickname = localStorage.getItem('nickname');
    displayName.textContent = savedNickname || username || '--';
    
    const savedAvatar = localStorage.getItem('avatar') || 'default';
    document.getElementById('profile-avatar-display').textContent = AVATAR_MAP[savedAvatar] || AVATAR_MAP.default;
    
    const savedEmail = localStorage.getItem('email') || '';
    const savedPhone = localStorage.getItem('phone') || '';
    document.getElementById('profile-nickname').value = savedNickname || '';
    document.getElementById('profile-email').value = savedEmail;
    document.getElementById('profile-phone').value = savedPhone;
    
    document.getElementById('profile-old-pwd').value = '';
    document.getElementById('profile-new-pwd').value = '';
    document.getElementById('profile-confirm-pwd').value = '';
    
    const avatarPanel = document.getElementById('avatar-select-panel');
    avatarPanel.classList.add('hidden');
    
    // 重置到第一个选项卡
    switchProfileTab('profile-tab-info');
    
    // 加载好友列表
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'get_friend_list' });
    }
    
    const modal = document.getElementById('profile-modal');
    modal.classList.remove('hidden');
    
    document.getElementById('profile-close-btn').onclick = () => {
        modal.classList.add('hidden');
    };
    
    // 选项卡切换
    document.querySelectorAll('.profile-tab').forEach(tab => {
        tab.onclick = () => {
            switchProfileTab(tab.dataset.tab);
        };
    });
    
    // 好友搜索
    const searchInput = document.getElementById('friends-search-input');
    if (searchInput) {
        searchInput.value = '';
        searchInput.oninput = () => {
            const keyword = searchInput.value.trim().toLowerCase();
            filterFriendsInProfile(keyword);
        };
    }
    
    document.getElementById('profile-change-avatar-btn').onclick = () => {
        avatarPanel.classList.toggle('hidden');
        if (!avatarPanel.classList.contains('hidden')) {
            const grid = document.getElementById('avatar-grid');
            grid.innerHTML = '';
            for (const [key, emoji] of Object.entries(AVATAR_MAP)) {
                const item = document.createElement('div');
                item.className = 'avatar-item' + (key === savedAvatar ? ' selected' : '');
                item.textContent = emoji;
                item.onclick = () => {
                    grid.querySelectorAll('.avatar-item').forEach(i => i.classList.remove('selected'));
                    item.classList.add('selected');
                    showToast('正在保存头像...', 'info');
                    if (wsClient && wsClient.connected) {
                        wsClient.send({ type: 'update_avatar', avatar: key });
                    }
                };
                grid.appendChild(item);
            }
        }
    };
    
    document.getElementById('profile-save-btn').onclick = () => {
        const nickname = document.getElementById('profile-nickname').value.trim();
        const email = document.getElementById('profile-email').value.trim();
        const phone = document.getElementById('profile-phone').value.trim();
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'update_profile', nickname, email, phone });
        }
    };
    
    document.getElementById('profile-change-pwd-btn').onclick = () => {
        const oldPwd = document.getElementById('profile-old-pwd').value;
        const newPwd = document.getElementById('profile-new-pwd').value;
        const confirmPwd = document.getElementById('profile-confirm-pwd').value;
        if (!oldPwd || !newPwd) {
            showToast('请输入旧密码和新密码', 'error');
            return;
        }
        if (newPwd.length < 6) {
            showToast('新密码长度至少6位', 'error');
            return;
        }
        if (newPwd !== confirmPwd) {
            showToast('两次密码输入不一致', 'error');
            return;
        }
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'change_password', oldPassword: oldPwd, newPassword: newPwd });
        }
    };
    
    document.getElementById('profile-logout-btn').onclick = () => {
        modal.classList.add('hidden');
    };
    
    document.getElementById('refresh-stats-btn').onclick = () => {
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'get_battle_stats' });
            showToast('正在刷新战绩...', 'info');
        }
    };
    
    const historyContainer = document.getElementById('game-history-container');
    const toggleHistoryBtn = document.getElementById('toggle-history-btn');
    toggleHistoryBtn.onclick = () => {
        const isHidden = historyContainer.classList.contains('hidden');
        if (isHidden) {
            historyContainer.classList.remove('hidden');
            toggleHistoryBtn.textContent = '收起';
            if (wsClient && wsClient.connected) {
                wsClient.send({ type: 'get_game_history', limit: 15 });
            }
        } else {
            historyContainer.classList.add('hidden');
            toggleHistoryBtn.textContent = '展开';
        }
    };
    
    modal.onclick = (e) => {
        if (e.target === modal) {
            modal.classList.add('hidden');
        }
    };
    
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'get_user_info' });
        wsClient.send({ type: 'get_battle_stats' });
    }
    } catch (err) {
        console.error('[Game] showProfile error:', err);
    }
}

// 处理用户信息响应
function handleUserInfo(data) {
    if (data.user) {
        const user = data.user;
        if (user.nickname) {
            document.getElementById('profile-nickname').value = user.nickname;
            document.getElementById('profile-display-name').textContent = user.nickname;
            localStorage.setItem('nickname', user.nickname);
        }
        // 昵称修改冷却提示
        const nicknameHint = document.getElementById('profile-nickname-hint');
        if (nicknameHint) {
            if (user.nicknameUpdatedAt) {
                const lastUpdated = new Date(user.nicknameUpdatedAt);
                const nextUpdate = new Date(lastUpdated.getTime() + 30 * 24 * 60 * 60 * 1000);
                const now = Date.now();
                if (nextUpdate > now) {
                    const remainingDays = Math.ceil((nextUpdate - now) / (24 * 60 * 60 * 1000));
                    nicknameHint.textContent = `昵称修改冷却中，还需等待${remainingDays}天`;
                    nicknameHint.style.color = '#ff6b6b';
                } else {
                    nicknameHint.textContent = '可以修改昵称（每月限改一次）';
                    nicknameHint.style.color = '#aaa';
                }
            } else {
                nicknameHint.textContent = '可以修改昵称（每月限改一次）';
                nicknameHint.style.color = '#aaa';
            }
        }
        if (user.avatar) {
            document.getElementById('profile-avatar-display').textContent = AVATAR_MAP[user.avatar] || AVATAR_MAP.default;
            localStorage.setItem('avatar', user.avatar);
            updateHeaderAvatar(user.avatar);
        }
        if (user.email !== undefined) {
            document.getElementById('profile-email').value = user.email || '';
            localStorage.setItem('email', user.email || '');
        }
        if (user.phone !== undefined) {
            document.getElementById('profile-phone').value = user.phone || '';
            localStorage.setItem('phone', user.phone || '');
        }
        const userChips = parseInt(user.chips) || 0;
        document.getElementById('profile-chips').textContent = userChips.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        localStorage.setItem('chips', userChips.toString());
        if ($.userChips) {
            $.userChips.textContent = userChips.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        }
    }
}

function handleBattleStats(data) {
    if (data.success && data.stats) {
        const stats = data.stats;
        document.getElementById('stats-total').textContent = stats.totalGames || 0;
        document.getElementById('stats-wins').textContent = stats.winGames || 0;
        document.getElementById('stats-loses').textContent = stats.loseGames || 0;
        const winrateText = (stats.winRate || 0).toFixed(1) + '%';
        document.getElementById('stats-winrate').textContent = winrateText;
        
        // 更新profile卡片中的胜率
        const cardWinrate = document.getElementById('profile-card-winrate');
        if (cardWinrate) cardWinrate.textContent = winrateText;
        
        const profitEl = document.getElementById('stats-profit');
        const profit = stats.totalProfit || 0;
        profitEl.textContent = (profit >= 0 ? '+' : '') + profit.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        profitEl.className = 'stat-value ' + (profit >= 0 ? 'stat-win' : 'stat-lose');
        
        document.getElementById('stats-maxwin').textContent = (stats.maxWin || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        document.getElementById('stats-maxlose').textContent = (stats.maxLose || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        document.getElementById('stats-streak').textContent = stats.maxWinStreak || 0;
    }
}

function handleGameHistory(data) {
    const listEl = document.getElementById('game-history-list');
    if (!data.success || !data.records || data.records.length === 0) {
        listEl.innerHTML = '<div class="history-empty">暂无对局记录</div>';
        return;
    }
    
    listEl.innerHTML = data.records.map(record => {
        const time = new Date(record.created_at).toLocaleString('zh-CN');
        const isWin = record.action === 'win';
        const amount = record.amount || 0;
        const amountClass = amount >= 0 ? 'history-win' : 'history-lose';
        const amountText = (amount >= 0 ? '+' : '') + amount.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        
        return `
            <div class="history-item">
                <div class="history-time">${time}</div>
                <div class="history-room">房间: ${record.room_id}</div>
                <div class="history-action ${isWin ? 'history-win' : 'history-lose'}">
                    ${isWin ? '胜利' : '失败'}
                </div>
                <div class="history-hand">${record.hand_type || '--'}</div>
                <div class="history-amount ${amountClass}">${amountText}</div>
            </div>
        `;
    }).join('');
}

// 绑定事件
function bindEvents() {
    console.log('[Game] bindEvents 开始');
    
    // 登录按钮已移除 - 登录统一在 login.html 处理
    // 但保留 handleLogin 函数用于 WebSocket 连接后的自动认证
    
    // 大厅
    if ($.logoutBtn) {
        $.logoutBtn.addEventListener('click', handleLogout);
    }
    
    console.log('[Game] 绑定 createRoomBtn:', $.createRoomBtn);
    $.createRoomBtn.addEventListener('click', () => {
        console.log('[Game] createRoomBtn 被点击');
        handleCreateRoom();
    });
    $.joinRoomBtn.addEventListener('click', handleJoinRoom);
$.refreshRooms.addEventListener('click', () => {
        wsClient.getRoomList();
    });
    
    // 快速匹配
    const quickMatchBtn = document.getElementById('quick-match-btn');
    const quickMatchType = document.getElementById('quick-match-type');
    const cancelQuickMatchBtn = document.getElementById('cancel-quick-match-btn');
    
    if (quickMatchBtn) {
        quickMatchBtn.addEventListener('click', handleQuickMatch);
    }
    if (cancelQuickMatchBtn) {
        cancelQuickMatchBtn.addEventListener('click', handleCancelQuickMatch);
    }
    
    // 私密房间切换
    $.roomPrivate.addEventListener('change', () => {
        $.passwordGroup.style.display = $.roomPrivate.checked ? 'block' : 'none';
    });
    
    // 游戏
    $.leaveRoomBtn.addEventListener('click', handleLeaveRoom);
    $.readyBtn.addEventListener('click', handleToggleReady);
    $.startGameBtn.addEventListener('click', handleStartGame);
    
    // 操作按钮
    $.btnFold.addEventListener('click', () => handleAction('fold'));
    $.btnLook.addEventListener('click', () => handleAction('look'));
    $.btnCall.addEventListener('click', () => handleAction('call'));
    $.btnRaise.addEventListener('click', showRaiseSelector);
    // 梭哈按钮已移除: $.btnAllIn.addEventListener('click', () => handleAction('allin'));
    $.btnCompare.addEventListener('click', showCompareSelector);
    
    // 添加按钮提示
    if (window.TutorialSystem) {
        window.TutorialSystem.addButtonTooltips();
    }
    
    // 加注选择
    document.querySelectorAll('.raise-option').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const multiplier = parseInt(e.target.dataset.multiplier);
            handleRaise(multiplier);
        });
    });
    document.getElementById('cancel-raise').addEventListener('click', hideRaiseSelector);
    document.getElementById('cancel-compare').addEventListener('click', hideCompareSelector);
    
    // 聊天
    $.sendChat.addEventListener('click', sendChatMessage);
    $.chatInput.addEventListener('keypress', e => {
        if (e.key === 'Enter') sendChatMessage();
    });
    $.emojiBtn.addEventListener('click', toggleEmojiPanel);
    
    // 表情选择
    document.querySelectorAll('.emoji').forEach(emoji => {
        emoji.addEventListener('click', (e) => {
            sendEmoji(e.target.dataset.emoji);
            toggleEmojiPanel();
        });
    });
    
    // 继续游戏
    if ($.continueBtn) {
        $.continueBtn.style.display = 'none';
    }
}

// 初始化WebSocket
function initWebSocket() {
    console.log('[Game] initWebSocket 开始');
    wsClient = new GameWebSocket();
    console.log('[Game] GameWebSocket 实例创建完成');
    
    // 先注册回调，再连接
    console.log('[Game] 开始注册回调...');
    registerCallbacks();
    console.log('[Game] 回调注册完成');
    
    // 连接
    console.log('[Game] 开始连接...');
    wsClient.connect();
    console.log('[Game] initWebSocket 完成');
}

// 注册所有回调
function registerCallbacks() {
    // 连接事件
    wsClient.on('open', () => {
        try {
            console.log('[Game] WebSocket已连接');
            
            // 从 login.html 保存的信息中获取用户数据
            const userId = localStorage.getItem('userId');
            const username = localStorage.getItem('username');
            const token = localStorage.getItem('token');
            const playerId = localStorage.getItem('playerId');
            
            console.log('[Game] 登录信息:', { userId, username, playerId, token: token ? '有' : '无' });
            
            if (userId && username) {
                console.log('[Game] 用户已登录，自动认证...');
                const authId = playerId || userId;
                console.log('[Game] 发送认证请求:', { username, authId, userId });
                
                wsClient.auth(username, authId, userId);
            } else {
                // 未登录，跳转到登录页
                console.log('[Game] 用户未登录，跳转至登录页');
                window.location.href = 'login.html';
            }
        } catch (err) {
            console.error('[Game] open回调错误:', err);
        }
    });
    
    wsClient.on('close', () => {
        console.log('[Game] WebSocket已断开，将自动重连');
        clearRechargeCountdown();
        hideRechargeModal();
        RECHARGE_STATE.isRecharging = false;
        RECHARGE_STATE.modalVisible = false;
    });
    
    wsClient.on('error', (err) => {
        console.error('[Game] WebSocket错误:', err);
        // 不再弹窗提示，自动重连
    });
    
    // 认证事件
    wsClient.on('auth_success', handleAuthSuccess);
    wsClient.on('auth_failed', (data) => {
        showToast(data.message || '认证失败', 'error');
        // 清除保存的登录信息
        localStorage.removeItem('playerId');
        localStorage.removeItem('username');
    });
    
    // 重连相关事件
    wsClient.on('player_offline', (data) => {
        addLog(`${data.playerName} 掉线了`);
        showToast(`${data.playerName} 掉线`, 'warning');
        
        if (gameState.currentRoom && gameState.currentRoom.players) {
            const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
            if (player) {
                player.isOnline = false;
                const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
                if (seatEl) {
                    seatEl.classList.add('player-offline');
                    const avatarEl = seatEl.querySelector('.player-avatar');
                    if (avatarEl) {
                        let offlineBadge = avatarEl.querySelector('.offline-badge');
                        if (!offlineBadge) {
                            offlineBadge = document.createElement('div');
                            offlineBadge.className = 'offline-badge';
                            offlineBadge.textContent = '掉线';
                            avatarEl.appendChild(offlineBadge);
                        }
                    }
                }
            }
        }
    });
    
    wsClient.on('player_reconnected', (data) => {
        addLog(`${data.playerName} 重新连接`);
        showToast(`${data.playerName} 重新连接`, 'success');
        
        if (gameState.currentRoom && gameState.currentRoom.players) {
            const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
            if (player) {
                player.isOnline = true;
                const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
                if (seatEl) {
                    seatEl.classList.remove('player-offline');
                    const avatarEl = seatEl.querySelector('.player-avatar');
                    if (avatarEl) {
                        const offlineBadge = avatarEl.querySelector('.offline-badge');
                        if (offlineBadge) {
                            offlineBadge.remove();
                        }
                    }
                }
            }
        }
    });
    
    wsClient.on('room_state_sync', (data) => {
        console.log('[Game] 房间状态同步', data);
        if (data.room) {
            gameState.currentRoom = data.room;
            gameState.isHost = data.room.hostId === gameState.playerId;
            gameState.pot = data.room.pot || 0;
            gameState.currentBet = data.room.currentBet || 0;
            gameState.roundCount = data.room.roundCount || 0;
            
            const me = data.room.players ? data.room.players.find(p => p.id === gameState.playerId) : null;
            if (me) {
                gameState.mySeatIndex = me.seatIndex;
                gameState.hasLooked = me.hasLooked || false;
                gameState.hasFolded = me.hasFolded || false;
                gameState.isReady = me.isReady || false;
                gameState.myCards = me.cards || [];
            }
            
            updateGameUI();
            setupSeats(data.room.maxPlayers);
            updatePlayersUI();
            
            if (data.room.status === 'waiting') {
                showWaitingArea();
            } else if (data.room.status === 'playing') {
                hideWaitingArea();
                
                // 恢复游戏控制区状态
                if (me && !me.hasFolded) {
                    $.gameControls.classList.remove('hidden');
                    
                    // 恢复看牌按钮状态
                    if (me.hasLooked) {
                        $.btnLook.classList.add('looked');
                        $.btnLook.innerHTML = '<span>👁️ 已看牌</span>';
                    } else {
                        $.btnLook.classList.remove('looked');
                        $.btnLook.innerHTML = '<span>👁️ 看牌</span>';
                    }
                    
                    // 恢复手牌显示
                    if (me.hasLooked && gameState.myCards.length > 0) {
                        updateMyCards(gameState.myCards, true);
                        const handInfo = evaluateHand(gameState.myCards);
                        $.handInfo.classList.remove('hidden');
                        $.handType.textContent = handInfo.typeName;
                    }
                }
                
                // 检查是否轮到当前玩家
                const activePlayers = data.room.players ? data.room.players.filter(p => p.isReady && !p.hasFolded) : [];
                const currentPlayer = activePlayers[data.room.currentPlayerIndex];
if (currentPlayer && currentPlayer.id === gameState.playerId) {
                    gameState.isMyTurn = true;
                    gameState.availableActions = data.room.availableActions || ['fold', 'look', 'call', 'raise'];
                    
                    // 高亮当前玩家
                    highlightCurrentPlayer(gameState.mySeatIndex);
                    
                    // 重连后启动倒计时
                    const timeout = data.turnTimeout || 60;
                    showCountdown(timeout);
                } else {
                    gameState.isMyTurn = false;
                    if (currentPlayer) {
                        highlightCurrentPlayer(currentPlayer.seatIndex);
                    }
                }
                
                // 更新底池和当前下注显示
                if ($.potAmount) $.potAmount.textContent = gameState.pot.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
                if ($.currentBet) $.currentBet.textContent = gameState.currentBet.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
                if ($.roundCount) $.roundCount.textContent = gameState.roundCount;
            }
            
            showToast('已恢复游戏状态', 'success');
        }
    });
    
    // 房间事件
    wsClient.on('room_list', handleRoomList);
    wsClient.on('room_created', handleRoomCreated);
    wsClient.on('joined_room', handleJoinedRoom);
    wsClient.on('player_joined', handlePlayerJoined);
    wsClient.on('player_left', handlePlayerLeft);
    wsClient.on('player_ready', handlePlayerReady);
    wsClient.on('left_room', handleLeftRoom);
    wsClient.on('player_kicked', handlePlayerKicked);
    
    // 快速匹配事件
    wsClient.on('quick_match_result', handleQuickMatchResult);
    wsClient.on('cancel_quick_match_result', handleCancelQuickMatchResult);
    wsClient.on('kicked', handleKicked);
    wsClient.on('kick_success', handleKickSuccess);
    
     // 用户信息事件
     wsClient.on('user_info', handleUserInfo);
     wsClient.on('battle_stats', handleBattleStats);
     wsClient.on('game_history', handleGameHistory);
     wsClient.on('profile_updated', (data) => {
         showToast(data.message || '个人信息更新成功', 'success');
         const nick = data.nickname || document.getElementById('profile-nickname').value.trim();
         localStorage.setItem('nickname', nick);
         localStorage.setItem('email', document.getElementById('profile-email').value.trim());
         localStorage.setItem('phone', document.getElementById('profile-phone').value.trim());
         document.getElementById('profile-display-name').textContent = nick || localStorage.getItem('username') || '--';
         const displayName = nick || localStorage.getItem('username') || '--';
         if ($.currentUsername) $.currentUsername.textContent = displayName;
         
         if (gameState.currentRoom && gameState.currentRoom.players) {
             const myPlayer = gameState.currentRoom.players.find(p => p.id === gameState.playerId);
             if (myPlayer) {
                 myPlayer.name = displayName;
                 updatePlayersUI();
             }
         }
     });
     
     wsClient.on('player_nickname_changed', (data) => {
         if (gameState.currentRoom && gameState.currentRoom.players) {
             const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
             if (player) {
                 player.name = data.nickname;
                 updatePlayersUI();
                 addLog(`${player.name} 更改了昵称`);
             }
         }
     });
     
     wsClient.on('password_changed', (data) => {
         showToast(data.message || '密码修改成功', 'success');
         document.getElementById('profile-old-pwd').value = '';
         document.getElementById('profile-new-pwd').value = '';
         document.getElementById('profile-confirm-pwd').value = '';
     });
     wsClient.on('avatar_updated', (data) => {
         showToast(data.message || '头像更新成功', 'success');
         if (data.avatar) {
             document.getElementById('profile-avatar-display').textContent = AVATAR_MAP[data.avatar] || AVATAR_MAP.default;
             localStorage.setItem('avatar', data.avatar);
             updateHeaderAvatar(data.avatar);
             const panel = document.getElementById('avatar-select-panel');
             panel.classList.add('hidden');
             
             if (gameState.currentRoom && gameState.currentRoom.players) {
                 const myPlayer = gameState.currentRoom.players.find(p => p.id === gameState.playerId);
                 if (myPlayer) {
                     myPlayer.avatar = data.avatar;
                     updatePlayersUI();
                 }
             }
         }
     });
     
     wsClient.on('player_avatar_changed', (data) => {
         if (gameState.currentRoom && gameState.currentRoom.players) {
             const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
             if (player) {
                 player.avatar = data.avatar;
                 updatePlayersUI();
                 addLog(`${player.name} 更改了头像`);
             }
         }
     });
     
     wsClient.on('chips_updated', (data) => {
         if (data.chips !== undefined) {
             localStorage.setItem('chips', data.chips.toString());
             if ($.userChips) {
                 $.userChips.textContent = parseInt(data.chips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
             }
             if ($.myChips && data.seatIndex !== undefined) {
                 updatePlayerChips(data.seatIndex, data.chips);
             }
         }
     });
     
     // 游戏事件
     wsClient.on('game_started', handleGameStarted);
    wsClient.on('deal_cards', handleDealCards);
    wsClient.on('cards_info', handleCardsInfo);
    wsClient.on('player_looked', handlePlayerLooked);
    wsClient.on('player_folded', handlePlayerFolded);
    wsClient.on('player_called', handlePlayerCalled);
    wsClient.on('player_raised', handlePlayerRaised);
    wsClient.on('player_allin', handlePlayerAllIn);
    wsClient.on('compare_result', handleCompareResult);
    wsClient.on('turn_changed', handleTurnChanged);
    wsClient.on('your_turn', handleYourTurn);
    wsClient.on('game_over', handleGameOver);
    wsClient.on('round_reset', handleRoundReset);
    
    // 聊天事件
    wsClient.on('chat_message', handleChatMessage);
    wsClient.on('emoji', handleEmoji);
    
    // 好友系统
    initFriendEvents();
    
    // 筹码不足 - 进入游戏内充值等待
    wsClient.on('enter_recharge_waiting', handleEnterRechargeWaiting);
    
    // 其他玩家充值中
    wsClient.on('player_recharging', handlePlayerRecharging);
    
    // 充值成功
    wsClient.on('recharge_success', handleRechargeSuccess);
    
    // 其他玩家充值完成
    wsClient.on('player_recharge_done', handlePlayerRechargeDone);
    
    wsClient.on('kicked_by_new_login', () => {
        wsClient.kickedByNewLogin = true;
        wsClient.shouldReconnect = false;
        const modalHtml = `
            <div id="kickedModal" style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.85);display:flex;justify-content:center;align-items:center;z-index:9999;backdrop-filter:blur(5px);">
                <div style="background:#1a1a2e;padding:32px;border-radius:16px;border:2px solid #d4af37;max-width:400px;text-align:center;color:#fff;">
                    <h3 style="color:#d4af37;margin:0 0 16px;">⚠️ 账号安全提醒</h3>
                    <p style="margin:0 0 8px;line-height:1.6;">您的账号在其他网页登录</p>
                    <p style="margin:0 0 24px;color:#ff6b6b;line-height:1.6;">如非本人操作，请尽快修改密码</p>
                    <div style="display:flex;gap:12px;justify-content:center;">
                        <button id="kickedOkBtn" style="padding:8px 24px;border-radius:8px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#fff;cursor:pointer;">我知道了</button>
                        <button id="kickedChangePwdBtn" style="padding:8px 24px;border-radius:8px;background:rgba(212,175,55,0.2);border:1px solid rgba(212,175,55,0.4);color:#d4af37;cursor:pointer;">修改密码</button>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        document.getElementById('kickedOkBtn').onclick = () => {
            document.getElementById('kickedModal').remove();
            localStorage.clear();
            window.location.replace('login.html');
        };
        document.getElementById('kickedChangePwdBtn').onclick = () => {
            document.getElementById('kickedModal').remove();
            localStorage.clear();
            window.location.replace('login.html');
        };
    });
    
    // 错误
    wsClient.on('error', (data) => {
        showToast(data.message, 'error');
        // 恢复创建按钮
        $.createRoomBtn.disabled = false;
        $.createRoomBtn.innerHTML = '<span>⚔️ 创建战场</span>';
    });
}

// ========== 登录相关 ==========
// 登录现在统一在 login.html 处理，这里只处理已登录用户的认证
function handleLogin() {
    // 从 localStorage 读取登录信息
    const userId = localStorage.getItem('userId');
    const username = localStorage.getItem('username');
    const token = localStorage.getItem('token');
    
    const playerId = localStorage.getItem('playerId');
    
    if (!userId || !username) {
        // 未登录，跳转到登录页
        window.location.href = 'login.html';
        return;
    }
    
    gameState.username = username;
    wsClient.auth(username, playerId || userId, userId);
}

function handleAuthSuccess(data) {
    gameState.playerId = data.playerId;
    gameState.username = data.username;
    
    const nickname = data.nickname || localStorage.getItem('nickname');
    if (nickname) {
        localStorage.setItem('nickname', nickname);
    }
    const avatar = data.avatar || localStorage.getItem('avatar');
    if (avatar) {
        localStorage.setItem('avatar', avatar);
    }
    
    $.currentUsername.textContent = nickname || data.username;
    
    if (avatar) {
        updateHeaderAvatar(avatar);
    }
    
    const savedChips = localStorage.getItem('chips');
    if (savedChips) {
        $.userChips.textContent = parseInt(savedChips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    }
    
    startRoomListAutoRefresh();
    
    if (data.reconnected) {
        showToast(`欢迎回来 ${nickname || data.username}！正在恢复游戏...`, 'success');
        
        if (data.currentRoom) {
            gameState.currentRoom = { id: data.currentRoom };
            showScreen('game');
            
            // 请求房间状态同步
            setTimeout(() => {
                if (wsClient && wsClient.connected) {
                    wsClient.send({ type: 'reconnect', playerId: data.playerId });
                }
            }, 500);
        } else {
            showScreen('lobby');
            wsClient.getRoomList();
        }
    } else {
        showToast(`欢迎 ${nickname || data.username}！`, 'success');
        showScreen('lobby');
        wsClient.getRoomList();
    }
}

function handleLogout() {
    console.log('[Game] handleLogout 被调用');
    localStorage.clear();
    if (wsClient && typeof wsClient.disconnect === 'function') {
        try { wsClient.disconnect(); } catch(e) {}
    }
    window.location.replace('login.html');
}

// ========== 大厅相关 ==========
function handleRoomList(data) {
    const rooms = data.rooms || [];
    
    if (rooms.length === 0) {
        $.roomList.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">🏠</div>
                <p>暂无房间，创建一个吧！</p>
            </div>
        `;
        return;
    }
    
    $.roomList.innerHTML = rooms.map(room => `
        <div class="room-item" data-id="${room.id}" data-password="${room.hasPassword}">
            <div class="room-item-header">
                <span class="room-name">${room.name}</span>
                <span class="room-type-badge ${room.type}">${room.typeName}</span>
            </div>
            <div class="room-info-row">
                <span>👤 ${room.playerCount}/${room.maxPlayers}</span>
                <span>💰 ${room.minBet}-${room.maxBet}</span>
                ${room.hasPassword ? '<span class="room-password-icon">🔒</span>' : ''}
            </div>
        </div>
    `).join('');
    
    // 绑定点击事件
    document.querySelectorAll('.room-item').forEach(item => {
        item.addEventListener('click', () => {
            const roomId = item.dataset.id;
            const hasPassword = item.dataset.password === 'true';
            
            $.joinRoomId.value = roomId;
            
            if (hasPassword) {
                $.joinPasswordGroup.style.display = 'block';
                $.joinRoomPassword.value = '';
                $.joinRoomPassword.focus();
                showToast('请输入密码后点击"立即加入"', 'info');
            } else {
                $.joinPasswordGroup.style.display = 'none';
                $.joinRoomPassword.value = '';
                if (wsClient && wsClient.connected) {
                    wsClient.joinRoom(roomId);
                } else {
                    showToast('网络未连接，请稍后再试', 'error');
                }
            }
        });
    });
}

function handleCreateRoom() {
    console.log('[Game] handleCreateRoom 被调用');
    try {
        const name = ($.roomName && $.roomName.value.trim()) || `玩家${gameState.username || '未知'}的房间`;
        const type = $.roomType ? $.roomType.value : 'beginner';
        const maxPlayers = $.roomPlayers ? parseInt($.roomPlayers.value) : 5;
        const password = ($.roomPrivate && $.roomPrivate.checked) ? ($.roomPassword ? $.roomPassword.value : '') : '';
        
        console.log('[Game] 创建房间参数:', { name, type, maxPlayers, hasPassword: !!password });
        
        if (!wsClient || !wsClient.connected) {
            console.log('[Game] wsClient未连接');
            showToast('网络未连接，请刷新页面后重试', 'error');
            return;
        }
        
        // 密码校验
        if ($.roomPrivate && $.roomPrivate.checked && !password) {
            showToast('请输入房间密码', 'error');
            return;
        }
        
        // 按钮反馈
        $.createRoomBtn.disabled = true;
        $.createRoomBtn.innerHTML = '<span>⏳ 创建中...</span>';
        
        wsClient.createRoom({ name, type, maxPlayers, password });
        console.log('[Game] createRoom 消息已发送');
    } catch (err) {
        console.error('[Game] handleCreateRoom 错误:', err);
        showToast('操作失败: ' + err.message, 'error');
        $.createRoomBtn.disabled = false;
        $.createRoomBtn.innerHTML = '<span>⚔️ 创建战场</span>';
    }
}

function handleJoinRoom() {
    const roomId = $.joinRoomId.value.trim();
    const password = $.joinRoomPassword.value;
    const isPasswordProtected = $.joinPasswordGroup.style.display !== 'none';
    
    console.log('[Game] 尝试加入房间:', { roomId, isPasswordProtected });
    
    if (!roomId) {
        showToast('请输入房间ID', 'error');
        return;
    }
    
    if (isPasswordProtected && !password) {
        showToast('请输入房间密码', 'error');
        return;
    }
    
    if (!wsClient || !wsClient.connected) {
        showToast('网络未连接，请稍后再试', 'error');
        return;
    }
    
    wsClient.joinRoom(roomId, password);
}

let quickMatchTimer = null;
let quickMatchCountdown = 0;

function handleQuickMatch() {
    const quickMatchBtn = document.getElementById('quick-match-btn');
    const quickMatchType = document.getElementById('quick-match-type');
    const quickMatchStatus = document.getElementById('quick-match-status');
    const quickMatchBtnText = document.getElementById('quick-match-btn-text');
    
    if (!wsClient || !wsClient.connected) {
        showToast('网络未连接，请稍后再试', 'error');
        return;
    }
    
    const roomType = quickMatchType ? quickMatchType.value : null;
    
    quickMatchBtn.disabled = true;
    quickMatchBtnText.textContent = '匹配中...';
    quickMatchStatus.style.display = 'block';
    
    quickMatchCountdown = 30;
    updateQuickMatchCountdown();
    
    quickMatchTimer = setInterval(() => {
        quickMatchCountdown--;
        updateQuickMatchCountdown();
        
        if (quickMatchCountdown <= 0) {
            handleCancelQuickMatch();
            showToast('匹配超时，请重试', 'warning');
        }
    }, 1000);
    
    wsClient.quickMatch(roomType);
}

function updateQuickMatchCountdown() {
    const statusText = document.getElementById('quick-match-status-text');
    if (statusText) {
        statusText.textContent = `匹配中... ${quickMatchCountdown}秒`;
    }
}

function handleCancelQuickMatch() {
    const quickMatchBtn = document.getElementById('quick-match-btn');
    const quickMatchStatus = document.getElementById('quick-match-status');
    const quickMatchBtnText = document.getElementById('quick-match-btn-text');
    
    if (quickMatchTimer) {
        clearInterval(quickMatchTimer);
        quickMatchTimer = null;
    }
    
    if (quickMatchBtn) {
        quickMatchBtn.disabled = false;
    }
    if (quickMatchBtnText) {
        quickMatchBtnText.textContent = '⚡ 快速匹配';
    }
    if (quickMatchStatus) {
        quickMatchStatus.style.display = 'none';
    }
    
    if (wsClient && wsClient.connected) {
        wsClient.cancelQuickMatch();
    }
}

// ========== 房间相关 ==========
function handleRoomCreated(data) {
    // 恢复创建按钮
    $.createRoomBtn.disabled = false;
    $.createRoomBtn.innerHTML = '<span>⚔️ 创建战场</span>';
    
    if (data.success) {
        gameState.currentRoom = data.room;
        gameState.isHost = true;
        gameState.players = data.room.players;
        
        // 初始化准备状态
        const me = data.room.players.find(p => p.id === gameState.playerId);
        if (me) {
            gameState.isReady = me.isReady || false;
            gameState.mySeatIndex = me.seatIndex;
        }
        
        showScreen('game');
        setupSeats(data.room.maxPlayers);
        updateGameUI();
        updatePlayersUI();
        showWaitingArea();
        
        // 更新准备按钮状态
        $.readyBtn.innerHTML = gameState.isReady ? '<span>❌ 取消准备</span>' : '<span>✅ 准备</span>';
        $.readyBtn.disabled = false;
        
        // 停止自动刷新（进入房间后不再刷新列表）
stopRoomListAutoRefresh();
        
    } else {
        showToast(data.message || '创建房间失败', 'error');
    }
}

function handleJoinedRoom(data) {
    gameState.currentRoom = data.room;
    gameState.isHost = data.room.hostId === gameState.playerId;
    gameState.players = data.room.players;
    
    // 找到自己的座位和准备状态
    const me = data.room.players.find(p => p.id === gameState.playerId);
    if (me) {
        gameState.mySeatIndex = me.seatIndex;
        gameState.isReady = me.isReady || false;
    }
    
    showScreen('game');
    setupSeats(data.room.maxPlayers);
    updateGameUI();
    updatePlayersUI();

    // 进入房间后停止刷新列表
    stopRoomListAutoRefresh();

    if (data.room.status === 'waiting') {
        showWaitingArea();
        // 更新准备按钮状态
        $.readyBtn.innerHTML = gameState.isReady ? '<span>❌ 取消准备</span>' : '<span>✅ 准备</span>';
        $.readyBtn.disabled = false;
    } else {
        hideWaitingArea();
    }
}

function handleQuickMatchResult(data) {
    console.log('[快速匹配] 收到结果:', data);
    
    // 立即停止倒计时
    handleCancelQuickMatch();
    
if (data.success && data.room && data.room.id) {
        setTimeout(() => {
            wsClient.joinRoom(data.room.id);
        }, 300);
    } else {
        showToast(data.message || '没有找到合适的房间', 'warning');
        
        setTimeout(() => {
            const shouldCreate = confirm('没有找到合适的房间，是否创建一个新房间？');
            if (shouldCreate) {
                const quickMatchType = document.getElementById('quick-match-type');
                const roomType = quickMatchType ? quickMatchType.value : 'beginner';
                
                const roomNameInput = document.getElementById('room-name');
                const roomTypeSelect = document.getElementById('room-type');
                const roomPlayersSelect = document.getElementById('room-players');
                
                if (roomNameInput && !roomNameInput.value.trim()) {
                    roomNameInput.value = `快速匹配房间${Date.now() % 10000}`;
                }
                if (roomTypeSelect && roomType) {
                    roomTypeSelect.value = roomType;
                }
                if (roomPlayersSelect) {
                    roomPlayersSelect.value = '5';
                }
                
                handleCreateRoom();
            }
        }, 300);
    }
}

function handleCancelQuickMatchResult(data) {
    console.log('[Game] 取消快速匹配结果:', data);
}

function handlePlayerJoined(data) {
    if (!gameState.currentRoom) return;
    
    gameState.currentRoom.players.push(data.player);
    
    updatePlayersUI();
    updateWaitingArea();
    
addLog(`${data.player.name} 加入了房间`);
}

function handlePlayerLeft(data) {
    if (!gameState.currentRoom) return;
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
if (player) {
        addLog(`${player.name} 离开了房间`);
    }
    
    gameState.currentRoom.players = gameState.currentRoom.players.filter(
        p => p.id !== data.playerId
    );
    
    // 更新房主
    if (data.newHostId) {
        gameState.currentRoom.hostId = data.newHostId;
        gameState.isHost = data.newHostId === gameState.playerId;
    }
    
    updatePlayersUI();
    updateWaitingArea();
}

function handleLeaveRoom() {
    if (!wsClient || !wsClient.connected) {
        showToast('网络未连接，请稍后再试', 'error');
        return;
    }
    
    if (gameState.currentRoom && gameState.currentRoom.status === 'playing') {
        showToast('游戏进行中，无法退出房间', 'error');
        return;
    }
    
    wsClient.leaveRoom();
}

function handleLeftRoom(data) {
    gameState.currentRoom = null;
    gameState.isHost = false;
    gameState.isReady = false;
    gameState.hasLooked = false;
    gameState.hasFolded = false;
    gameState.myCards = [];
    gameState.players = [];
    gameState.isMyTurn = false;
    gameState.availableActions = [];
    
    showScreen('lobby');
    wsClient.getRoomList();
    
// 回到大厅后重新开始自动刷新
    startRoomListAutoRefresh();
}

function handlePlayerKicked(data) {
    console.log('[handlePlayerKicked] ========== 收到踢人消息 ==========');
    console.log('[handlePlayerKicked] 数据:', JSON.stringify(data));
    console.log('[handlePlayerKicked] 当前房间状态:', gameState.currentRoom ? '存在' : '无');

    if (!gameState.currentRoom) {
        console.log('[handlePlayerKicked] 无当前房间，返回');
        return;
    }

    console.log('[handlePlayerKicked] 当前房间玩家列表:', JSON.stringify(gameState.currentRoom.players.map(p => ({id: p.id, name: p.name, seatIndex: p.seatIndex}))));

    // 先找到被踢玩家的座位索引
    const kickedPlayer = gameState.currentRoom.players.find(p => p.id === data.playerId);
    console.log('[handlePlayerKicked] 被踢玩家:', kickedPlayer ? JSON.stringify({id: kickedPlayer.id, name: kickedPlayer.name, seatIndex: kickedPlayer.seatIndex}) : '未找到');
    const seatIndex = kickedPlayer ? kickedPlayer.seatIndex : -1;
    console.log('[handlePlayerKicked] 座位索引:', seatIndex);

    // 从房间中移除被踢玩家
    const beforeCount = gameState.currentRoom.players.length;
    gameState.currentRoom.players = gameState.currentRoom.players.filter(
        p => p.id !== data.playerId
    );
    const afterCount = gameState.currentRoom.players.length;
    console.log(`[handlePlayerKicked] 移除前: ${beforeCount} 人, 移除后: ${afterCount} 人`);
    console.log('[handlePlayerKicked] 移除后玩家列表:', JSON.stringify(gameState.currentRoom.players.map(p => ({id: p.id, name: p.name}))));

    // 更新座位
    if (seatIndex >= 0) {
        const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
        console.log('[handlePlayerKicked] 座位元素:', seatEl);
        if (seatEl) {
            seatEl.classList.remove('occupied');
            seatEl.querySelector('.player-name').textContent = '等待加入';
            seatEl.querySelector('.player-chips').textContent = '--';
            // 重置头像为默认
            const avatarEl = seatEl.querySelector('.player-avatar');
            if (avatarEl) {
                avatarEl.textContent = '👤';
            }
            // 移除庄家标记
            const dealerBadge = seatEl.querySelector('.dealer-badge');
            if (dealerBadge) dealerBadge.style.display = 'none';
            // 移除踢人按钮
            const kickBtn = seatEl.querySelector('.kick-btn');
            if (kickBtn) kickBtn.remove();
            console.log('[handlePlayerKicked] 座位已清空');
        }
    }

    updatePlayersUI();
    updateWaitingArea();

    addLog(`${data.playerName} 被房主踢出房间`);
    showToast(`${data.playerName} 被踢出房间`, 'info');
}

function handleKicked(data) {
    gameState.currentRoom = null;
    gameState.isHost = false;
    gameState.isReady = false;
    gameState.hasLooked = false;
    gameState.hasFolded = false;
    gameState.myCards = [];
    gameState.players = [];
    gameState.isMyTurn = false;
    gameState.availableActions = [];
    
    showScreen('lobby');
    wsClient.getRoomList();
    startRoomListAutoRefresh();
    
    showToast('您已被庄家踢出房间', 'error');
}

function handleKickSuccess(data) {
    console.log('[handleKickSuccess] ========== 踢人成功 ==========');
    console.log('[handleKickSuccess] 数据:', JSON.stringify(data));
    
    showToast(data.message, 'success');
    addLog(`你踢出了 ${data.kickedPlayerName}`);

    // 更新本地玩家列表（房主自己踢人后需要手动更新）
    if (gameState.currentRoom) {
        console.log('[handleKickSuccess] 当前房间玩家:', JSON.stringify(gameState.currentRoom.players.map(p => ({id: p.id, name: p.name, seatIndex: p.seatIndex}))));
        
        const kickedPlayer = gameState.currentRoom.players.find(p => p.id === data.kickedPlayerId);
        console.log('[handleKickSuccess] 被踢玩家:', kickedPlayer ? JSON.stringify({id: kickedPlayer.id, name: kickedPlayer.name, seatIndex: kickedPlayer.seatIndex}) : '未找到');
        const seatIndex = kickedPlayer ? kickedPlayer.seatIndex : -1;

        // 从房间中移除被踢玩家
        const beforeCount = gameState.currentRoom.players.length;
        gameState.currentRoom.players = gameState.currentRoom.players.filter(
            p => p.id !== data.kickedPlayerId
        );
        console.log(`[handleKickSuccess] 移除前: ${beforeCount} 人, 移除后: ${gameState.currentRoom.players.length} 人`);

        // 更新座位
        if (seatIndex >= 0) {
            const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
            if (seatEl) {
                seatEl.classList.remove('occupied');
                seatEl.querySelector('.player-name').textContent = '等待加入';
                seatEl.querySelector('.player-chips').textContent = '--';
                // 重置头像为默认
                const avatarEl = seatEl.querySelector('.player-avatar');
                if (avatarEl) {
                    avatarEl.textContent = '👤';
                }
                // 移除庄家标记
                const dealerBadge = seatEl.querySelector('.dealer-badge');
                if (dealerBadge) dealerBadge.style.display = 'none';
                // 移除踢人按钮
                const kickBtn = seatEl.querySelector('.kick-btn');
                if (kickBtn) kickBtn.remove();
            }
        }

        updatePlayersUI();
        updateWaitingArea();
    }
}

function handleToggleReady() {
    wsClient.toggleReady();
}

function handlePlayerReady(data) {
    if (!gameState.currentRoom) return;
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.isReady = data.isReady;
    }
    
    // 更新底池显示（准备阶段的预期底池）
    if (data.expectedPot !== undefined) {
        gameState.pot = data.expectedPot;
        updatePotDisplay();
    }
    
    updateWaitingArea();
    
    if (data.playerId === gameState.playerId) {
        gameState.isReady = data.isReady;
        $.readyBtn.innerHTML = data.isReady ? '<span>❌ 取消准备</span>' : '<span>✅ 准备</span>';
    }
    
    // 显示准备状态提示
    if (player) {
        const statusText = data.isReady ? '已准备' : '取消准备';
        addLog(`${player.name} ${statusText} (${data.readyCount || 0}/${data.totalPlayers || 0})`);
    }
}

function handleStartGame() {
    wsClient.startGame();
}

// ========== 游戏相关 ==========
function handleGameStarted(data) {
    clearRechargeCountdown();
    hideRechargeModal();
    clearAllRechargeBadges();
    RECHARGE_STATE.isRecharging = false;
    RECHARGE_STATE.modalVisible = false;
    
    gameState.currentRoom.status = 'playing';
    gameState.pot = data.pot;
    gameState.currentBet = data.currentBet;
    gameState.roundCount = data.roundCount || 1;
    gameState.hasLooked = false;
    gameState.hasFolded = false;
    gameState.myCards = [];
    
    // BUG FIX: 同步服务端发来的玩家列表（含座位、庄家标记、筹码等）
    if (data.players && Array.isArray(data.players)) {
        gameState.currentRoom.players.forEach(localPlayer => {
            const serverPlayer = data.players.find(p => p.id === localPlayer.id);
            if (serverPlayer) {
                localPlayer.isDealer = serverPlayer.isDealer;
                localPlayer.seatIndex = serverPlayer.seatIndex;
                if (serverPlayer.chips !== undefined) {
                    localPlayer.chips = serverPlayer.chips;
                }
            }
    });
    }
    
    hideWaitingArea();
    updateGameUI();
    updatePlayersUI();
    updatePotDisplay();
    
    document.querySelectorAll('.player-cards').forEach(el => el.innerHTML = '');
    
    data.players.forEach(p => {
        if (p.isDealer) {
            updateDealerBadge(p.seatIndex);
        }
    });
    
    addLog(`游戏开始！第 ${gameState.roundCount} 回合`);
    
    // 随机切换牌桌背景
    randomizeTableBackground();
    
    if (window.gameEffects) {
        window.gameEffects.audio.play('alert');
    }
}

// ========== 好友系统 ==========
let myFriends = []; // [{username, nickname, isOnline}]
let currentChatTarget = null; // 当前私聊对象 username
let privateMessages = {}; // {username: [{from, fromNickname, message, timestamp}]}

function showPlayerInfo(playerId) {
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'get_player_info', playerId });
    }
}

function handlePlayerInfo(data) {
    if (!data.player) return;
    const p = data.player;
    document.getElementById('pi-name').textContent = p.name;
    document.getElementById('pi-avatar').textContent = AVATAR_MAP[p.avatar] || AVATAR_MAP.default;

    const onlineDot = document.querySelector('.pi-online-dot');
    if (onlineDot) {
        onlineDot.classList.toggle('offline', p.isOnline === false);
    }
    
    document.getElementById('pi-total').textContent = p.totalGames !== undefined ? p.totalGames : '--';
    document.getElementById('pi-wins').textContent = p.winGames !== undefined ? p.winGames : '--';
    document.getElementById('pi-winrate').textContent = p.winRate !== undefined ? (typeof p.winRate === 'number' ? p.winRate.toFixed(1) + '%' : p.winRate) : '--';

    const addBtn = document.getElementById('pi-add-friend-btn');
    const removeBtn = document.getElementById('pi-remove-friend-btn');
    
    if (p.isFriend) {
        addBtn.style.display = 'none';
        removeBtn.style.display = 'block';
    } else {
        addBtn.style.display = 'block';
        removeBtn.style.display = 'none';
    }
    
    addBtn.onclick = () => {
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'add_friend', targetName: p.name });
        }
        document.getElementById('player-info-modal').classList.add('hidden');
    };
    
    removeBtn.onclick = () => {
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'remove_friend', targetName: p.name });
        }
        document.getElementById('player-info-modal').classList.add('hidden');
    };
    
    document.getElementById('player-info-modal').classList.remove('hidden');
}

function toggleFriendList() {
    // 好友列表已移至profile-modal，直接打开profile-modal并切换到好友选项卡
    showProfile();
    setTimeout(() => switchProfileTab('profile-tab-friends'), 50);
}

// 切换profile-modal选项卡
function switchProfileTab(tabId) {
    document.querySelectorAll('.profile-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.profile-tab-panel').forEach(p => p.classList.remove('active'));
    const tab = document.querySelector(`.profile-tab[data-tab="${tabId}"]`);
    const panel = document.getElementById(tabId);
    if (tab) tab.classList.add('active');
    if (panel) panel.classList.add('active');
}

// 在profile面板中过滤好友
function filterFriendsInProfile(keyword) {
    const items = document.querySelectorAll('#profile-friends-list .friend-item');
    items.forEach(item => {
        const name = (item.dataset.name || '').toLowerCase();
        if (!keyword || name.includes(keyword)) {
            item.style.display = '';
        } else {
            item.style.display = 'none';
        }
    });
}

function handleFriendList(data) {
    myFriends = data.friends || [];
    
    // 更新profile卡片中的好友数
    const cardFriends = document.getElementById('profile-card-friends');
    if (cardFriends) cardFriends.textContent = myFriends.length;
    
    // 更新好友选项卡中的数量
    const countEl = document.getElementById('friends-count');
    if (countEl) countEl.textContent = myFriends.length + ' 位好友';
    
    const container = document.getElementById('profile-friends-list');
    if (!container) return;
    
    if (myFriends.length === 0) {
        container.innerHTML = '<div class="friends-empty"><div class="friends-empty-icon">&#128101;</div><div>暂无好友</div><div class="friends-empty-hint">游戏中点击其他玩家头像可添加好友</div></div>';
        return;
    }
    
    container.innerHTML = myFriends.map(f => `
        <div class="friend-item" data-username="${f.username}" data-name="${(f.nickname || f.username).toLowerCase()}">
            <div class="friend-item-avatar">${AVATAR_MAP[f.avatar] || AVATAR_MAP['default']}</div>
            <div class="friend-item-info">
                <div class="friend-item-name">${f.nickname || f.username}</div>
                <div class="friend-item-status ${f.isOnline ? '' : 'offline'}">${f.isOnline ? '在线' : '离线'}</div>
            </div>
            <div class="friend-item-actions">
                <div class="friend-item-chat" onclick="event.stopPropagation();openPrivateChat('${f.username}','${(f.nickname || f.username).replace(/'/g, "\\'")}')">💬</div>
                <div class="friend-item-remove" onclick="event.stopPropagation();removeFriend('${f.username}')">✕</div>
            </div>
        </div>
    `).join('');
}

function removeFriend(targetName) {
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'remove_friend', targetName });
    }
}

function handleFriendAdded(data) {
    showToast(`已添加好友: ${data.friendNickname || data.friendName}`, 'success');
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'get_friend_list' });
    }
}

function handleFriendRemoved(data) {
    showToast(`已删除好友: ${data.friendName}`, 'info');
    if (wsClient && wsClient.connected) {
        wsClient.send({ type: 'get_friend_list' });
    }
}

function openPrivateChat(username, nickname) {
    currentChatTarget = username;
    document.getElementById('pc-name').textContent = nickname || username;
    
    const msgContainer = document.getElementById('pc-messages');
    const messages = privateMessages[username] || [];
    msgContainer.innerHTML = messages.map(m => renderChatBubble(m)).join('');
    msgContainer.scrollTop = msgContainer.scrollHeight;
    
    document.getElementById('private-chat-modal').classList.remove('hidden');
    document.getElementById('profile-modal').classList.add('hidden');
    
    // 清除该用户的通知
    removePmNotification(username);
}

// 渲染单个聊天气泡
function renderChatBubble(m) {
    const isMine = m.from === localStorage.getItem('username');
    return `
        <div class="pc-bubble-wrap ${isMine ? 'pc-mine' : 'pc-theirs'}">
            <div class="pc-bubble">
                <div class="pc-bubble-text">${m.message}</div>
                <div class="pc-bubble-time">${m.timestamp ? new Date(m.timestamp).toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit'}) : ''}</div>
            </div>
        </div>
    `;
}

function handlePrivateMessage(data) {
    const chatPartner = data.from === localStorage.getItem('username') ? data.to : data.from;
    const chatPartnerNickname = data.from === localStorage.getItem('username') ? data.toNickname : data.fromNickname;
    if (!privateMessages[chatPartner]) {
        privateMessages[chatPartner] = [];
    }
    privateMessages[chatPartner].push(data);
    
    if (currentChatTarget === chatPartner && !document.getElementById('private-chat-modal').classList.contains('hidden')) {
        const msgContainer = document.getElementById('pc-messages');
        msgContainer.innerHTML += renderChatBubble(data);
        msgContainer.scrollTop = msgContainer.scrollHeight;
    } else if (data.from !== localStorage.getItem('username')) {
        showPrivateMessageNotification(data.from, data.fromNickname, data.message);
    }
}

// 管理右下角私聊通知（支持多条，不自动退出）
const pmNotifications = {};

function showPrivateMessageNotification(fromUsername, fromNickname, message) {
    const container = document.getElementById('pm-notif-container');
    if (!container) return;
    
    // 如果已有该用户通知，更新消息
    let notif = pmNotifications[fromUsername];
    if (notif) {
        // 更新消息计数和最后一条消息
        notif.count = (notif.count || 1) + 1;
        notif.lastMessage = message;
        const el = document.getElementById('pm-notif-' + CSS.escape(fromUsername));
        if (el) {
            el.querySelector('.pm-notif-count').textContent = notif.count > 1 ? notif.count + '条消息' : '';
            el.querySelector('.pm-notif-msg').textContent = message.substring(0, 40) + (message.length > 40 ? '...' : '');
            // 闪烁动画
            el.classList.remove('pm-flash');
            requestAnimationFrame(() => el.classList.add('pm-flash'));
        }
        return;
    }
    
    // 新建通知
    pmNotifications[fromUsername] = { count: 1, lastMessage: message };
    
    const el = document.createElement('div');
    el.id = 'pm-notif-' + CSS.escape(fromUsername);
    el.className = 'pm-notif-item';
    el.innerHTML = `
        <div class="pm-notif-icon">💬</div>
        <div class="pm-notif-body">
            <div class="pm-notif-name">${fromNickname || fromUsername}</div>
            <div class="pm-notif-msg">${message.substring(0, 40)}${message.length > 40 ? '...' : ''}</div>
            <div class="pm-notif-count"></div>
        </div>
        <button class="pm-notif-close" title="关闭">&times;</button>
    `;
    
    el.querySelector('.pm-notif-body').onclick = () => {
        removePmNotification(fromUsername);
        openPrivateChat(fromUsername, fromNickname || fromUsername);
    };
    
    el.querySelector('.pm-notif-close').onclick = (e) => {
        e.stopPropagation();
        removePmNotification(fromUsername);
    };
    
    container.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
}

function removePmNotification(username) {
    delete pmNotifications[username];
    const el = document.getElementById('pm-notif-' + CSS.escape(username));
    if (el) {
        el.classList.remove('show');
        setTimeout(() => el.remove(), 300);
    }
}

function initFriendEvents() {
    wsClient.on('player_info', handlePlayerInfo);
    wsClient.on('friend_list', handleFriendList);
    wsClient.on('friend_added', handleFriendAdded);
    wsClient.on('friend_removed', handleFriendRemoved);
    wsClient.on('private_message', handlePrivateMessage);
    
    document.getElementById('pc-send-btn').onclick = () => {
        const input = document.getElementById('pc-input');
        const message = input.value.trim();
        if (!message || !currentChatTarget) return;
        if (wsClient && wsClient.connected) {
            wsClient.send({ type: 'private_message', targetName: currentChatTarget, message });
            input.value = '';
        }
    };
    
    document.getElementById('pc-input').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            document.getElementById('pc-send-btn').click();
        }
    });

    document.getElementById('pc-minimize-btn').addEventListener('click', () => {
        const modal = document.getElementById('private-chat-modal');
        modal.classList.toggle('minimized');
        const btn = document.getElementById('pc-minimize-btn');
        if (modal.classList.contains('minimized')) {
            btn.textContent = '□';
            btn.title = '还原';
        } else {
            btn.textContent = '─';
            btn.title = '最小化';
        }
    });
}

function handleDealCards(data) {
    gameState.myCards = data.cards;
    
    // 显示自己的牌（背面）
    renderMyCards(false);
    
    // 显示其他玩家的牌（背面）
    gameState.currentRoom.players.forEach(player => {
        if (player.id !== gameState.playerId && player.isReady) {
            renderPlayerCards(player.seatIndex, null, false);
        }
    });
}

function handleCardsInfo(data) {
    try {
        gameState.hasLooked = true;
        
        // 显示自己的牌（正面）
        renderMyCards(true, data.cards);
        
        // 显示牌型
        if (data.handType) {
            if ($.handType) $.handType.textContent = `${data.handType.name} (${getHandPower(data.handType)})`;
            if ($.handInfo) $.handInfo.style.display = 'block';
            
            addLog(`你看牌了：${data.handType.name}`);
        }
        
        // 看牌后保持操作按钮显示（如果还是我的回合）
        if (gameState.isMyTurn) {
            $.gameControls.classList.remove('hidden');
        }
    } catch(e) {
        console.error('[CardsInfo] 处理看牌数据时出错:', e.message);
        // 即使出错也要确保 hasLooked 被设置
        gameState.hasLooked = true;
    }
    
// 更新按钮状态
    updateActionButtons();
    
// 看牌后立即更新跟注金额显示（翻倍）- 多层防御，确保一定执行
    refreshCallAmountAfterLook();
    
    // 视觉引导增强
    if (window.visualGuideSystem) {
        window.visualGuideSystem.onLookedCards();
    }
}

/**
 * 看牌后刷新跟注金额显示（翻倍）
 * 独立函数，可被多处调用，确保翻倍逻辑一定生效
 */
function refreshCallAmountAfterLook() {
    const currentBet = parseInt(gameState.currentBet) || 0;
    const newCallAmount = currentBet * 2;
    console.log('[CardsInfo] 看牌后强制刷新跟注金额: currentBet=' + currentBet + ' → callAmount=' + newCallAmount + ' (hasLooked=' + gameState.hasLooked + ')');
    
    if ($.callAmount) {
        $.callAmount.textContent = newCallAmount;
        console.log('[CardsInfo] ✓ DOM已更新: callAmount.textContent =', $.callAmount.textContent);
    } else {
        console.error('[CardsInfo] ✗ $.callAmount 元素不存在!');
    }
}

function handlePlayerLooked(data) {
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.hasLooked = true;
        updatePlayerStatus(player.seatIndex, 'looked');
        addLog(`${player.name} 看牌了`);
    }
}

function handlePlayerFolded(data) {
    // 更新回合数
    if (data.roundCount !== undefined) {
        gameState.roundCount = data.roundCount;
        updateGameUI();
    }
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.hasFolded = true;
        updatePlayerStatus(player.seatIndex, 'folded');
        
        // 弃牌动画
        const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
        if (seatEl) {
            seatEl.classList.add('folded');
        }
        
        // 清除该玩家的倒计时
        const timerEl = document.getElementById(`timer-${player.seatIndex}`);
        if (timerEl) {
            timerEl.remove();
        }
        if (avatarTimerIntervals[player.seatIndex]) {
            clearInterval(avatarTimerIntervals[player.seatIndex]);
            delete avatarTimerIntervals[player.seatIndex];
        }
        
        addLog(`${player.name} 弃牌了`);
        
        if (data.playerId === gameState.playerId) {
            gameState.hasFolded = true;
            $.gameControls.classList.add('hidden');
        }
    }
    
    // 确保庄家标记保持显示
    gameState.currentRoom.players.forEach(p => {
        if (p.isDealer) {
            const badge = document.querySelector(`.seat[data-seat="${p.seatIndex}"] .dealer-badge`);
            if (badge) badge.style.display = 'flex';
        }
    });
}

function handlePlayerCalled(data) {
    gameState.pot = data.pot;
    
    // 更新回合数
    if (data.roundCount !== undefined) {
        gameState.roundCount = data.roundCount;
        updateGameUI();
    }
    
    // 如果充值弹窗开着且是自己跟注成功，关闭充值弹窗
    if (data.playerId === gameState.playerId && RECHARGE_STATE.modalVisible) {
        clearRechargeCountdown();
        hideRechargeModal();
        RECHARGE_STATE.isRecharging = false;
        RECHARGE_STATE.modalVisible = false;
        removeMyRechargeBadge();
    }
    
    updatePotDisplay();
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.currentBet += data.amount;
        // 更新玩家剩余筹码
        if (data.playerChips !== undefined) {
            player.chips = data.playerChips;
            updatePlayerChips(player.seatIndex, player.chips);
        }
        updatePlayerBet(player.seatIndex, player.currentBet);
        addLog(`${player.name} 跟注 ${data.amount}`);
    }
}

function handlePlayerRaised(data) {
    gameState.pot = data.pot;
    gameState.currentBet = data.currentBet;
    gameState.roundCount = data.roundCount || gameState.roundCount + 1;  // 更新回合数
    
    // 如果充值弹窗开着且是自己加注成功，关闭充值弹窗
    if (data.playerId === gameState.playerId && RECHARGE_STATE.modalVisible) {
        clearRechargeCountdown();
        hideRechargeModal();
        RECHARGE_STATE.isRecharging = false;
        RECHARGE_STATE.modalVisible = false;
        removeMyRechargeBadge();
    }
    
    updatePotDisplay();
    $.currentBet.textContent = gameState.currentBet;
    
    // 更新回合数显示
    if ($.roundCount) {
        $.roundCount.textContent = gameState.roundCount;
    }
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.currentBet += data.amount;
        // 更新玩家剩余筹码
        if (data.playerChips !== undefined) {
            player.chips = data.playerChips;
            updatePlayerChips(player.seatIndex, player.chips);
        }
        updatePlayerBet(player.seatIndex, player.currentBet);
        addLog(`${player.name} 加注到 ${data.amount} (第${gameState.roundCount}回合)`);
    }
}

function handlePlayerAllIn(data) {
    gameState.pot = data.pot;
    
    updatePotDisplay();
    
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        player.currentBet += data.amount;
        // 更新玩家剩余筹码（梭哈后应为0）
        if (data.playerChips !== undefined) {
            player.chips = data.playerChips;
            updatePlayerChips(player.seatIndex, player.chips);
        }
        updatePlayerBet(player.seatIndex, player.currentBet);
        updatePlayerStatus(player.seatIndex, 'allin');
        addLog(`${player.name} 梭哈 ${data.amount}！`, 'warning');
        
        // 震动效果
        if (window.gameEffects) {
            window.gameEffects.shake.trigger('medium');
        }
    }
}

function handleCompareResult(data) {
    gameState.pot = data.pot;
    
    // 更新回合数
    if (data.roundCount !== undefined) {
        gameState.roundCount = data.roundCount;
        updateGameUI();
    }
    
    updatePotDisplay();
    
    const winner = gameState.currentRoom.players.find(p => p.id === data.winnerId);
    const loser = gameState.currentRoom.players.find(p => p.id === data.loserId);
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    
    if (winner && loser) {
        // 更新发起比牌者的筹码
        if (data.playerChips !== undefined && player) {
            player.chips = data.playerChips;
            updatePlayerChips(player.seatIndex, player.chips);
        }
        
        // 显示比牌详情
        const costText = data.cost === gameState.currentBet ? '闷牌比牌' : '看牌比牌';
        addLog(`${data.playerName} 发起比牌 (${costText} ${data.cost}) vs ${data.targetName}`);
        addLog(`${winner.name} [${data.playerHand?.name || '未知'}] 战胜 ${loser.name} [${data.targetHand?.name || '未知'}]`);
        
        // 输家弃牌
        loser.hasFolded = true;
        updatePlayerStatus(loser.seatIndex, 'folded');
        
        // 比牌结果处理
        // 注意：游戏结束前，所有人的牌都应该是背面
        // 只有游戏结束后才显示所有人的牌正面
        
        // 输家弃牌，显示弃牌状态（牌保持背面）
        const loserSeatIndex = loser.seatIndex;
        const seatEl = document.querySelector(`.seat[data-seat="${loserSeatIndex}"]`);
        if (seatEl) {
            seatEl.classList.add('folded');
        }
        
// 显示比牌结果弹窗
        showCompareModal(winner, loser, data.playerHand, data.targetHand, data.cost);
        
        // 比牌后处理
        if (data.gameOver) {
            // 游戏结束，等待后端发送game_over消息，不做额外处理
        } else if (data.nextPlayerId) {
            setTimeout(() => {
                handleTurnChanged({
                    playerId: data.nextPlayerId,
                    playerName: data.nextPlayerName
                });
                
                if (data.nextPlayerId === gameState.playerId) {
                    handleYourTurn({ actions: data.nextPlayerActions || ['fold', 'look', 'call', 'raise', 'compare'] });
                }
            }, 1500);
        }
    }
}

// 显示比牌结果弹窗
function showCompareModal(winner, loser, winnerHand, loserHand, cost) {
    const modal = document.createElement('div');
    modal.className = 'compare-modal';
    modal.innerHTML = `
        <div class="compare-modal-content">
            <h3>⚔️ 比牌结果</h3>
            <div class="compare-players">
                <div class="compare-player winner">
                    <span class="compare-name">${winner.name}</span>
                    <span class="compare-hand">${winnerHand?.name || '未知'}</span>
                    <span class="compare-badge">胜</span>
                </div>
                <div class="compare-vs">VS</div>
                <div class="compare-player loser">
                    <span class="compare-name">${loser.name}</span>
                    <span class="compare-hand">${loserHand?.name || '未知'}</span>
                    <span class="compare-badge">负</span>
                </div>
            </div>
            <div class="compare-cost">比牌费用: ${cost}</div>
        </div>
    `;
    document.body.appendChild(modal);
    
    setTimeout(() => {
        modal.remove();
    }, 3000);
}

function handleTurnChanged(data) {
    // 获取倒计时时间（后端发送或默认60秒）
    const timeout = data.timeout || 60;
    
    // 移除所有当前回合标记和倒计时
    document.querySelectorAll('.seat').forEach(seat => {
        seat.classList.remove('current-turn');
    });
    
    // 清除之前的所有头像倒计时
    clearAvatarTimers();
    
    // 如果不是我的回合，隐藏控制区
    if (data.playerId !== gameState.playerId) {
        gameState.isMyTurn = false;
        hideCountdown();
        // 隐藏整个控制区
        $.gameControls.classList.add('hidden');
    }
    
    // 找到玩家的座位
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (player) {
        const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
        if (seatEl) {
            seatEl.classList.add('current-turn');
            // 在头像上添加倒计时（只给其他玩家显示）
            const avatarEl = seatEl.querySelector('.player-avatar');
            if (avatarEl && data.playerId !== gameState.playerId) {
                const timerEl = document.createElement('div');
                timerEl.className = 'avatar-timer';
                timerEl.textContent = timeout.toString();
                timerEl.id = `timer-${player.seatIndex}`;
                avatarEl.appendChild(timerEl);
                
                // 启动倒计时，使用后端指定的时间
                startAvatarTimer(player.seatIndex, timeout);
            }
        }
    }
    
    // 重新显示庄家标记（确保不移除）
    gameState.currentRoom.players.forEach(p => {
        if (p.isDealer) {
            const badge = document.querySelector(`.seat[data-seat="${p.seatIndex}"] .dealer-badge`);
            if (badge) badge.style.display = 'flex';
        }
    });
    
    addLog(`轮到 ${data.playerName} 行动`);
}

// 头像倒计时
let avatarTimerIntervals = {};

function startAvatarTimer(seatIndex, seconds) {
    // 清除之前的倒计时
    if (avatarTimerIntervals[seatIndex]) {
        clearInterval(avatarTimerIntervals[seatIndex]);
    }
    
    const timerEl = document.getElementById(`timer-${seatIndex}`);
    if (!timerEl) return;
    
    let remaining = seconds;
    
    avatarTimerIntervals[seatIndex] = setInterval(() => {
        remaining--;
        timerEl.textContent = remaining;
        
        // 根据剩余时间改变颜色
        if (remaining <= 5) {
            timerEl.classList.add('danger');
        } else if (remaining <= 10) {
            timerEl.classList.add('warning');
        }
        
        if (remaining <= 0) {
            clearInterval(avatarTimerIntervals[seatIndex]);
            delete avatarTimerIntervals[seatIndex];
            timerEl.remove();
        }
    }, 1000);
}

function clearAvatarTimers() {
    Object.values(avatarTimerIntervals).forEach(interval => clearInterval(interval));
    avatarTimerIntervals = {};
    document.querySelectorAll('.avatar-timer').forEach(el => el.remove());
}

function handleYourTurn(data) {
    if (RECHARGE_STATE.isRecharging) {
        console.log('[Game] 充值中，暂不处理your_turn');
        return;
    }
    
    gameState.isMyTurn = true;
    gameState.availableActions = data.actions;
    
    // 显示控制区
    $.gameControls.classList.remove('hidden');
    
    updateActionButtons();
    
    // 清除其他玩家的头像倒计时
    clearAvatarTimers();
    
    // 显示倒计时（使用后端指定的时间或默认60秒）
    const timeout = data.timeout || 60;
showCountdown(timeout);
    
    // 震动提醒
    if (window.gameEffects) {
        window.gameEffects.shake.trigger('light', 200);
    }
    
    // 视觉引导增强
    if (window.visualGuideSystem) {
        window.visualGuideSystem.onMyTurn();
    }
}

// ========== 结算特效工具函数 ==========
function isMobile() {
    return navigator.maxTouchPoints > 0 || /Mobi|Android/i.test(navigator.userAgent);
}

function getChipFlightCount(pot) {
    if (!pot || pot <= 0 || isNaN(pot)) return SETTLEMENT_EFFECTS_CONFIG.CHIP_FLIGHT.MIN_COUNT;
    const maxCount = isMobile() ? SETTLEMENT_EFFECTS_CONFIG.CHIP_FLIGHT.MAX_COUNT_MOBILE : SETTLEMENT_EFFECTS_CONFIG.CHIP_FLIGHT.MAX_COUNT_DESKTOP;
    let count;
    if (pot <= 1000) count = 3 + Math.floor(Math.random() * 3);
    else if (pot <= 10000) count = 5 + Math.floor(Math.random() * 4);
    else count = 8 + Math.floor(Math.random() * 5);
    return Math.min(count, maxCount);
}

function playChipFlightEffect(pot, winner, winnerSeatEl) {
    try {
        if (!window.gameEffects || !window.gameEffects.cards || !winnerSeatEl || !$.potAmount) {
            console.warn('[Game] 筹码飞行特效: 必要DOM元素不存在，跳过');
            return;
        }
        const chipCount = getChipFlightCount(pot);
        const chipAmount = Math.ceil(pot / chipCount);
        const potEl = $.potAmount;
        for (let i = 0; i < chipCount; i++) {
            setTimeout(() => {
                try {
                    window.gameEffects.cards.flyChips(potEl, winnerSeatEl, chipAmount);
                } catch (e) {
                    console.warn('[Game] 单个筹码飞行失败:', e);
                }
            }, i * SETTLEMENT_EFFECTS_CONFIG.CHIP_FLIGHT.CHIP_INTERVAL);
        }
    } catch (e) {
        console.warn('[Game] 筹码飞行特效失败:', e);
    }
}

function cleanupSettlementEffects() {
    try {
        document.querySelectorAll('.flying-chip').forEach(el => el.remove());
        if (window.gameEffects && window.gameEffects.particles) {
            window.gameEffects.particles.clearParticles();
        }
        document.querySelector('.game-over-details')?.remove();
    } catch (e) {
        console.warn('[Game] 特效清理失败:', e);
    }
}

function handleGameOver(data) {
    try {
        if (gameState.currentRoom) {
            gameState.currentRoom.status = 'finished';
        } else {
            console.warn('[Game] handleGameOver: currentRoom为null，使用降级模式');
        }
        
        clearAvatarTimers();
        hideCountdown();
        if (typeof clearRechargeCountdown === 'function') {
            clearRechargeCountdown();
        }
        hideRechargeModal();
        clearAllRechargeBadges();
        RECHARGE_STATE.isRecharging = false;
        RECHARGE_STATE.modalVisible = false;
        
        const winner = data.winner;
        const hasEffects = !!window.gameEffects;
        const currentPlayers = gameState.currentRoom?.players || [];
        
        if (!winner) {
            showToast('游戏异常结束', 'warning');
            if (data.allPlayers && currentPlayers.length > 0) {
                data.allPlayers.forEach(p => {
                    const player = currentPlayers.find(cp => cp.id === p.id);
                    if (player && p.finalChips !== undefined) {
                        player.chips = p.finalChips;
                        updatePlayerChips(player.seatIndex, player.chips);
                    }
                });
            }
            setTimeout(() => {
                if ($.winnerName) $.winnerName.textContent = '无';
                if ($.winnerHand) $.winnerHand.textContent = '';
                if ($.winnerAmount) $.winnerAmount.textContent = '0';
                if ($.gameOverModal) {
                    $.gameOverModal.classList.remove('hidden');
                    gameState.settlementModalVisible = true;
                    gameState.settlementModalTimestamp = Date.now();
                }
            }, 1000);
            addLog('游戏异常结束', 'warning');
            return;
        }
        
        if ($.winnerName) $.winnerName.textContent = winner.name;
        if ($.winnerHand) $.winnerHand.textContent = winner.handType ? winner.handType.name : '';
        if ($.winnerAmount) $.winnerAmount.textContent = data.pot.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        
        let winnerSeatEl = null;
        const winnerPlayer = currentPlayers.find(p => p.id === winner.id);
        if (winnerPlayer) {
            winnerSeatEl = document.querySelector(`.seat[data-seat="${winnerPlayer.seatIndex}"]`);
            if (winnerSeatEl) {
                winnerSeatEl.classList.add('winner');
            }
        }
        
        if (data.allPlayers) {
            data.allPlayers.forEach(p => {
                const player = currentPlayers.find(cp => cp.id === p.id);
                if (player) {
                    renderPlayerCards(player.seatIndex, p.cards, true);
                    
                    if (p.finalChips !== undefined) {
                        player.chips = p.finalChips;
                        updatePlayerChips(player.seatIndex, player.chips);
                        
                        if (p.id === gameState.playerId) {
                            localStorage.setItem('chips', p.finalChips.toString());
                            if ($.userChips) {
                                $.userChips.textContent = parseInt(p.finalChips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
                            }
                        }
                    }
                    
                    if (p.handType) {
                        const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
                        if (seatEl) {
                            const statusEl = seatEl.querySelector('.player-status');
                            if (statusEl) {
                                statusEl.innerHTML = `<span class="status-badge hand-type">${p.handType.name}</span>`;
                            }
                        }
                    }
                }
            });
        }
        
        showGameOverDetails(data);
        
        const T = SETTLEMENT_EFFECTS_CONFIG.TIMING;
        
        try {
            setTimeout(() => {
                playChipFlightEffect(data.pot, winner, winnerSeatEl);
                if (hasEffects && $.potAmount) {
                    const currentPot = parseInt($.potAmount.textContent.replace(/,/g, '')) || 0;
                    window.gameEffects.animateNumber && window.gameEffects.animateNumber($.potAmount, currentPot, 0);
                }
            }, T.CHIP_FLIGHT_DELAY);
            
            setTimeout(() => {
                if (hasEffects) {
                    if (winner.id === gameState.playerId) {
                        const particleCount = isMobile() ? SETTLEMENT_EFFECTS_CONFIG.CELEBRATION.PARTICLE_COUNT_MOBILE : SETTLEMENT_EFFECTS_CONFIG.CELEBRATION.PARTICLE_COUNT_DESKTOP;
                        if (winnerSeatEl) {
                            const rect = winnerSeatEl.getBoundingClientRect();
                            const cx = rect.left + rect.width / 2;
                            const cy = rect.top + rect.height / 2;
                            window.gameEffects.particles.explode(cx, cy, particleCount, 'celebrate');
                        }
                        window.gameEffects.particles.coinRain(100);
                        window.gameEffects.shake.win();
                        window.gameEffects.audio.play('win');
                    } else {
                        window.gameEffects.shake.lose();
                        window.gameEffects.audio.play('lose');
                    }
                }
            }, T.CELEBRATION_DELAY);
        } catch (e) {
            console.warn('[Game] 结算特效播放失败:', e);
        }
        
        setTimeout(() => {
            if ($.gameOverModal) {
                $.gameOverModal.classList.remove('hidden');
                gameState.settlementModalVisible = true;
                gameState.settlementModalTimestamp = Date.now();
            }
        }, T.MODAL_DELAY);
        
        addLog(`游戏结束！${winner.name} [${winner.handType?.name || ''}] 赢得 ${data.pot} 筹码`, 'win');
    } catch (error) {
        console.error('[Game] handleGameOver 异常:', error);
        try {
            if ($.gameOverModal) {
                if ($.winnerName) $.winnerName.textContent = data?.winner?.name || '游戏结束';
                if ($.winnerHand) $.winnerHand.textContent = data?.winner?.handType?.name || '';
                if ($.winnerAmount) $.winnerAmount.textContent = data?.pot?.toLocaleString() || '0';
                $.gameOverModal.classList.remove('hidden');
                gameState.settlementModalVisible = true;
                gameState.settlementModalTimestamp = Date.now();
            }
        } catch (fallbackError) {
            console.error('[Game] 结算弹窗降级显示也失败:', fallbackError);
        }
    }
}

// 显示游戏结束详情（所有玩家牌面）
function showGameOverDetails(data) {
    const allPlayers = data.allPlayers || [];
    const winnerId = data.winner?.id || null;
    
    const detailsPanel = document.createElement('div');
    detailsPanel.className = 'game-over-details';
    detailsPanel.innerHTML = `
        <div class="details-content">
            <h3>📋 本局牌面</h3>
            <div class="all-hands">
                ${allPlayers.map(p => `
                    <div class="hand-row ${winnerId && p.id === winnerId ? 'winner-row' : ''}">
                        <span class="hand-player">${p.name} ${winnerId && p.id === winnerId ? '👑' : ''}</span>
                        <span class="hand-cards">${p.cards ? p.cards.map(c => c.suit + c.rank).join(' ') : ''}</span>
                        <span class="hand-type">${p.handType?.name || ''}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    
    document.body.appendChild(detailsPanel);
    
    // 5秒后自动移除
    setTimeout(() => {
        detailsPanel.remove();
    }, 8000);
}

function handleRoundReset(data) {
    cleanupSettlementEffects();
    clearRechargeCountdown();
    hideRechargeModal();
    clearAllRechargeBadges();
    RECHARGE_STATE.isRecharging = false;
    RECHARGE_STATE.modalVisible = false;
    
    gameState.currentRoom = data.room;
    gameState.isReady = false;
    gameState.hasLooked = false;
    gameState.hasFolded = false;
    gameState.myCards = [];
    gameState.isMyTurn = false;
    gameState.pot = 0;
    gameState.roundCount = 0;
    gameState.availableActions = [];
    
    try {
        document.querySelectorAll('.seat').forEach(seat => {
            seat.classList.remove('winner', 'folded', 'current-turn');
            seat.classList.remove('folded');
        });
        document.querySelectorAll('.player-cards').forEach(el => el.innerHTML = '');
        document.querySelectorAll('.player-bet').forEach(el => el.textContent = '');
        document.querySelectorAll('.player-status').forEach(el => el.innerHTML = '');
        
        const compareModal = document.querySelector('.compare-modal');
        if (compareModal) compareModal.remove();
        const detailsPanel = document.querySelector('.game-over-details');
        if (detailsPanel) detailsPanel.remove();
        
        if (gameState.settlementModalVisible && $.gameOverModal) {
            const elapsed = Date.now() - gameState.settlementModalTimestamp;
            const remaining = Math.max(0, MIN_SETTLEMENT_DISPLAY_DURATION - elapsed);
            if (remaining > 0) {
                setTimeout(() => {
                    if ($.gameOverModal) $.gameOverModal.classList.add('hidden');
                    gameState.settlementModalVisible = false;
                    gameState.settlementModalTimestamp = 0;
                }, remaining);
            } else {
                $.gameOverModal.classList.add('hidden');
                gameState.settlementModalVisible = false;
                gameState.settlementModalTimestamp = 0;
            }
        } else if ($.gameOverModal) {
            $.gameOverModal.classList.add('hidden');
        }
        
        if ($.handInfo) $.handInfo.style.display = 'none';
        if ($.gameControls) $.gameControls.classList.add('hidden');
        
        if ($.readyBtn) {
            $.readyBtn.innerHTML = '<span>✅ 准备</span>';
            $.readyBtn.disabled = false;
        }
        
        updateGameUI();
        updatePlayersUI();
        showWaitingArea();
        updateWaitingArea();
        
        addLog('新一轮开始，请点击准备');
        showToast('请点击"准备"按钮开始新一轮', 'info');
    } catch (e) {
        console.error('[Game] handleRoundReset UI更新异常:', e);
    }
}

// ========== 聊天相关 ==========
function handleChatMessage(data) {
    const div = document.createElement('div');
    div.className = 'chat-message';
    div.innerHTML = `<span class="sender">${data.playerName}:</span> ${data.message}`;
    $.chatMessages.appendChild(div);
    $.chatMessages.scrollTop = $.chatMessages.scrollHeight;
}

function handleEmoji(data) {
    const player = gameState.currentRoom.players.find(p => p.id === data.playerId);
    if (!player) return;
    
    const seatEl = document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
    if (!seatEl) return;
    
    // 创建表情动画
    const emoji = document.createElement('div');
    emoji.textContent = data.emoji;
    emoji.style.cssText = `
        position: absolute;
        top: -30px;
        left: 50%;
        transform: translateX(-50%);
        font-size: 40px;
        animation: emojiFloat 2s ease-out forwards;
        z-index: 100;
        pointer-events: none;
    `;
    
    seatEl.appendChild(emoji);
    
    setTimeout(() => emoji.remove(), 2000);
}

function sendChatMessage() {
    const message = $.chatInput.value.trim();
    if (!message) return;
    
    wsClient.chat(message);
    $.chatInput.value = '';
}

function sendEmoji(emoji) {
    wsClient.emoji(emoji);
}

function toggleEmojiPanel() {
    $.emojiPanel.classList.toggle('hidden');
}

// ========== UI更新 ==========
function showScreen(name) {
    gameState.screen = name;
    
    // loginScreen 已移除
    $.lobbyScreen.classList.remove('active');
    $.gameScreen.classList.remove('active');
    
    if (name === 'lobby') $.lobbyScreen.classList.add('active');
    else if (name === 'game') $.gameScreen.classList.add('active');
}

// ========== 座位动态布局 ==========
function setupSeats(maxPlayers) {
    const container = document.querySelector('.seats-container');
    if (!container) return;
    
    // 设置 data-players 属性，CSS 根据此属性控制座位显示和位置
    container.setAttribute('data-players', maxPlayers || 5);
    
    // 重新缓存座位元素
    $.seats = document.querySelectorAll('.seat');
    
    // 动态更新自己座位的元素引用（mySeatIndex 已在 handleRoomCreated/handleJoinedRoom 中设置）
    const mySeat = document.querySelector(`.seat[data-seat="${gameState.mySeatIndex}"]`);
    if (mySeat) {
        $.myChips = mySeat.querySelector('.player-chips');
        $.myStatus = mySeat.querySelector('.player-status');
        $.myBet = mySeat.querySelector('.player-bet');
        $.myDealer = mySeat.querySelector('.dealer-badge');
        
        // 查找自己的牌容器：可能在 seat 内，也可能之前被移到了 game-screen
        let myCards = mySeat.querySelector('.player-cards');
        if (!myCards) {
            // 之前被移到了 game-screen，找回来
            myCards = $.gameScreen.querySelector('.player-cards.my-cards-fixed');
        }
        if (!myCards) {
            // 找不到则创建一个
            myCards = document.createElement('div');
            myCards.className = 'player-cards my-cards-fixed';
        }
        $.myCards = myCards;
        
        // 将自己的牌容器移到 game-screen 下，避免 seat 的 transform 导致 fixed 定位失效
        myCards.classList.add('my-cards-fixed');
        if (myCards.parentElement !== $.gameScreen) {
            $.gameScreen.appendChild(myCards);
        }
    }
    
    console.log('[Seats] 设置座位布局: maxPlayers=' + maxPlayers + ', mySeat=' + gameState.mySeatIndex);
}

function updateGameUI() {
    if (!gameState.currentRoom) return;
    
    const room = gameState.currentRoom;
    
    $.gameRoomName.textContent = room.name;
    $.gameRoomType.textContent = room.typeName || room.type;
    $.potAmount.textContent = (gameState.pot != null ? gameState.pot : room.pot || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    $.currentBet.textContent = room.currentBet;
    
    // 更新回合数显示
    if ($.roundCount) {
        $.roundCount.textContent = gameState.roundCount || room.roundCount || 0;
    }
    
    // 视觉引导增强
    if (window.visualGuideSystem) {
        window.visualGuideSystem.onRoundChanged(gameState.roundCount || room.roundCount || 0);
    }
}

function updatePlayersUI() {
    if (!gameState.currentRoom) return;

    const isHost = gameState.currentRoom.hostId === gameState.playerId;
    const isWaiting = gameState.currentRoom.status === 'waiting';

    document.querySelectorAll('.seat').forEach(seat => {
        const seatIndex = parseInt(seat.dataset.seat);
        const player = gameState.currentRoom.players.find(p => p.seatIndex === seatIndex);

        if (player) {
            seat.classList.add('occupied');
            
            // 动态设置my-seat类
            if (player.id === gameState.playerId) {
                seat.classList.add('my-seat');
            } else {
                seat.classList.remove('my-seat');
            }
            
            let displayName = player.name;
            seat.querySelector('.player-name').textContent = displayName;
            seat.querySelector('.player-chips').textContent = Math.floor(player.chips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
            
            const avatarEl = seat.querySelector('.player-avatar');
            if (avatarEl) {
                let avatarKey = player.avatar || 'default';
                if (player.id === gameState.playerId) {
                    avatarKey = localStorage.getItem('avatar') || 'default';
                }
                const emoji = AVATAR_MAP[avatarKey] || AVATAR_MAP.default;
                
                let offlineBadge = avatarEl.querySelector('.offline-badge');
                let rechargeBadge = avatarEl.querySelector('.avatar-recharge-badge');
                avatarEl.innerHTML = emoji;
                
                if (rechargeBadge) {
                    avatarEl.appendChild(rechargeBadge);
                }
                
                if (player.isOnline === false) {
                    seat.classList.add('player-offline');
                    if (!offlineBadge) {
                        offlineBadge = document.createElement('div');
                        offlineBadge.className = 'offline-badge';
                        offlineBadge.textContent = '掉线';
                    }
                    avatarEl.appendChild(offlineBadge);
                } else {
                    seat.classList.remove('player-offline');
                }
            }

            // 点击其他玩家头像查看信息
            if (player.id !== gameState.playerId) {
                const avatarClickEl = seat.querySelector('.player-avatar');
                if (avatarClickEl) {
                    avatarClickEl.style.cursor = 'pointer';
                    avatarClickEl.onclick = (e) => {
                        e.stopPropagation();
                        showPlayerInfo(player.id);
                    };
                }
            }

            if (player.isDealer) {
                updateDealerBadge(seatIndex);
            }

            let kickBtn = seat.querySelector('.kick-btn');
            if (isHost && isWaiting && !player.isReady && player.id !== gameState.playerId) {
                if (!kickBtn) {
                    kickBtn = document.createElement('button');
                    kickBtn.className = 'kick-btn';
                    kickBtn.textContent = '踢出';
                    kickBtn.onclick = () => kickPlayer(player.id);
                    seat.appendChild(kickBtn);
                }
            } else if (kickBtn) {
                kickBtn.remove();
            }
        } else {
            seat.classList.remove('occupied', 'player-offline', 'my-seat');
            seat.querySelector('.player-name').textContent = '等待加入';
            seat.querySelector('.player-chips').textContent = '--';
            const avatarEl = seat.querySelector('.player-avatar');
            if (avatarEl) {
                avatarEl.textContent = '👤';
            }
            const dealerBadge = seat.querySelector('.dealer-badge');
            if (dealerBadge) dealerBadge.style.display = 'none';
            const kickBtn = seat.querySelector('.kick-btn');
            if (kickBtn) kickBtn.remove();
        }
    });
}

// 踢出玩家
function kickPlayer(targetPlayerId) {
    if (!confirm('确定要踢出该玩家吗？')) return;
    wsClient.kickPlayer(targetPlayerId);
}

function updateWaitingArea() {
    if (!gameState.currentRoom) return;
    
    const players = gameState.currentRoom.players;
    const readyCount = players.filter(p => p.isReady).length;
    const isHost = gameState.currentRoom.hostId === gameState.playerId;
    
    const myNickname = localStorage.getItem('nickname');
    const myUsername = localStorage.getItem('username');
    
    $.playersStatusList.innerHTML = players.map(p => {
        let displayName = p.name;
        if (p.id === gameState.playerId && (myNickname || myUsername)) {
            displayName = myNickname || myUsername;
        }
        return `
        <div class="status-item ${p.isReady ? 'ready' : ''}">
            <span class="player-name-with-kick">
                ${displayName}
                ${isHost && !p.isReady && p.id !== gameState.playerId ? `<span class="kick-x" onclick="kickPlayer('${p.id}')" title="踢出">×</span>` : ''}
            </span>
            <span>${p.isReady ? '✅' : '⏳'}</span>
        </div>
    `}).join('');
    
    if (gameState.isHost && readyCount >= 2) {
        $.startGameBtn.style.display = 'inline-block';
    } else {
        $.startGameBtn.style.display = 'none';
    }
    
    const expectedPot = readyCount * (gameState.currentRoom.config?.minBet || 10);
    gameState.pot = expectedPot;
    updatePotDisplay();
}

function showWaitingArea() {
    $.waitingArea.classList.remove('hidden');
    $.gameControls.classList.add('hidden');
    updateWaitingArea();
    
    if ($.leaveRoomBtn) {
        $.leaveRoomBtn.disabled = false;
        $.leaveRoomBtn.style.opacity = '1';
        $.leaveRoomBtn.style.cursor = 'pointer';
    }
}

function hideWaitingArea() {
    $.waitingArea.classList.add('hidden');
    
    if ($.leaveRoomBtn) {
        $.leaveRoomBtn.disabled = true;
        $.leaveRoomBtn.style.opacity = '0.5';
        $.leaveRoomBtn.style.cursor = 'not-allowed';
    }
}

function updateDealerBadge(seatIndex) {
    // 清除所有庄家标记
    document.querySelectorAll('.dealer-badge').forEach(el => el.style.display = 'none');
    
    // 显示当前庄家（直接根据seatIndex找座位）
    const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
    if (seatEl) {
        const badge = seatEl.querySelector('.dealer-badge');
        if (badge) badge.style.display = 'flex';
    }
}

function updatePlayerStatus(seatIndex, status) {
    const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
    if (!seatEl) return;
    
    const statusEl = seatEl.querySelector('.player-status');
    const statusMap = {
        ready: '<span class="status-badge ready">准备</span>',
        looked: '<span class="status-badge looked">看牌</span>',
        folded: '<span class="status-badge folded">弃牌</span>',
        allin: '<span class="status-badge allin">梭哈</span>'
    };
    
    statusEl.innerHTML = statusMap[status] || '';
}

function updatePlayerBet(seatIndex, amount) {
    const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
    if (!seatEl) return;
    
    const betEl = seatEl.querySelector('.player-bet');
    betEl.textContent = amount > 0 ? amount.toLocaleString() : '';
}

function updatePlayerChips(seatIndex, chips) {
    const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
    if (seatEl) {
        const chipsEl = seatEl.querySelector('.player-chips');
        if (chipsEl) {
            const oldChips = parseInt(chipsEl.textContent.replace(/,/g, '')) || 0;
            console.log('[Chips] 更新筹码: seat=' + seatIndex + ' old=' + oldChips + ' new=' + chips);
            chipsEl.textContent = Math.floor(chips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
            
            chipsEl.classList.add('chips-changed');
            setTimeout(() => {
                chipsEl.classList.remove('chips-changed');
            }, 500);
        } else {
            console.warn('[Chips] 未找到 .player-chips 元素, seat=' + seatIndex);
        }
    } else {
        console.warn('[Chips] 未找到 .seat 元素, seat=' + seatIndex);
    }
    
    if (seatIndex === gameState.mySeatIndex) {
        const myChipsEl = $.myChips;
        if (myChipsEl) {
            myChipsEl.textContent = Math.floor(chips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        }
        
        if ($.userChips) {
            $.userChips.textContent = Math.floor(chips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        }
        
        localStorage.setItem('chips', chips.toString());
        
        // 视觉引导增强
        if (window.visualGuideSystem) {
            window.visualGuideSystem.onChipsUpdated();
        }
    }
}

function renderMyCards(showFront, cards = null) {
    // 使用已移到 game-screen 下的牌容器
    const cardsContainer = $.myCards;
    if (showFront && cards) {
        cardsContainer.innerHTML = cards.map(card => `
            <div class="card ${getSuitColor(card.suit)}">
                <span>${card.rank}</span>
                <span>${card.suit}</span>
            </div>
        `).join('');
    } else {
        cardsContainer.innerHTML = `
            <div class="card card-back"></div>
            <div class="card card-back"></div>
            <div class="card card-back"></div>
        `;
    }
    
    // 动态定位自己的牌在操作框上方
    positionMyCards();
}

// 将自己的牌定位在游戏操作框正上方
function positionMyCards() {
    const cardsContainer = $.myCards;
    if (!cardsContainer) return;
    
    const controls = document.querySelector('.game-controls:not(.hidden)');
    if (controls) {
        const controlsRect = controls.getBoundingClientRect();
        const bottomOffset = window.innerHeight - controlsRect.top + 8;
        cardsContainer.style.bottom = bottomOffset + 'px';
    } else {
        cardsContainer.style.bottom = '150px';
    }
}

function renderPlayerCards(seatIndex, cards, showFront) {
    // 如果是自己的座位，牌容器已移到 game-screen 下
    let cardsEl;
    if (seatIndex === gameState.mySeatIndex) {
        cardsEl = $.myCards;
    } else {
        const seatEl = document.querySelector(`.seat[data-seat="${seatIndex}"]`);
        if (!seatEl) return;
        cardsEl = seatEl.querySelector('.player-cards');
    }
    if (!cardsEl) return;
    
    if (showFront && cards) {
        cardsEl.innerHTML = cards.map(card => `
            <div class="card ${getSuitColor(card.suit)}">
                <span>${card.rank}</span>
                <span>${card.suit}</span>
            </div>
        `).join('');
    } else {
        cardsEl.innerHTML = `
            <div class="card card-back"></div>
            <div class="card card-back"></div>
            <div class="card card-back"></div>
        `;
    }
}

function getSuitColor(suit) {
    return (suit === '♥' || suit === '♦') ? 'red' : 'black';
}

// ========== 牌桌背景随机切换 ==========
const TABLE_BACKGROUNDS = [
    // 高级多方向渐变主题
    { type: 'gradient', value: 'radial-gradient(ellipse at 40% 40%, #2e6b3e 0%, #1f4d2d 30%, #143a20 60%, #0a1f10 100%)', name: '翡翠绒布' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 60% 35%, #1a4a6e 0%, #0f3352 30%, #0a2040 60%, #050e1a 100%)', name: '深海星空' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 45% 50%, #4a2848 0%, #331a35 30%, #1f0f20 60%, #0d060d 100%)', name: '暗夜玫瑰' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 50% 40%, #5a3d20 0%, #3d2a15 30%, #261a0d 60%, #120d05 100%)', name: '威士忌棕' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 55% 45%, #1a4a3a 0%, #0f3528 30%, #0a2218 60%, #04100a 100%)', name: '墨绿丝绒' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 40% 55%, #4a1a1a 0%, #331010 30%, #1f0808 60%, #0d0303 100%)', name: '暗红赌场' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 50% 50%, #1a2a4a 0%, #0f1a35 30%, #080f20 60%, #03060d 100%)', name: '午夜深蓝' },
    { type: 'gradient', value: 'radial-gradient(ellipse at 50% 45%, #3a3a2a 0%, #28281a 30%, #1a1a0d 60%, #0d0d05 100%)', name: '古铜金光' },
];

let lastBgIndex = -1;

function randomizeTableBackground() {
    const surface = document.querySelector('.table-surface');
    if (!surface) return;
    
    // 随机选一个（避免连续重复）
    let idx;
    do {
        idx = Math.floor(Math.random() * TABLE_BACKGROUNDS.length);
    } while (idx === lastBgIndex && TABLE_BACKGROUNDS.length > 1);
    lastBgIndex = idx;
    
    const bg = TABLE_BACKGROUNDS[idx];
    
    if (bg.type === 'image') {
        surface.style.backgroundImage = `url(${bg.value})`;
        surface.style.backgroundSize = 'cover';
        surface.style.backgroundPosition = 'center';
        surface.classList.add('bg-image');
        // 叠加半透明渐变，保证文字可读性
        surface.style.backgroundColor = 'rgba(0, 0, 0, 0.4)';
    } else {
        surface.style.backgroundImage = bg.value;
        surface.style.backgroundSize = '';
        surface.style.backgroundPosition = '';
        surface.style.backgroundColor = '';
        surface.classList.remove('bg-image');
    }
    
    console.log(`[BG] 牌桌背景切换: ${bg.name}`);
}

function getHandPower(handType) {
    if (!handType) return '';
    
    const powerMap = {
        6: '最大',
        5: '很大',
        4: '较大',
        3: '中等',
        2: '较小',
        1: '单张'
    };
    
    return powerMap[handType.type] || '';
}

function updatePotDisplay() {
    if (window.gameEffects) {
        window.gameEffects.animateNumber($.potAmount, 
            parseInt($.potAmount.textContent.replace(/,/g, '')), 
            gameState.pot
        );
    } else {
        $.potAmount.textContent = gameState.pot.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    }
}

// ========== 操作处理 ==========
function handleAction(action) {
    switch (action) {
        case 'fold':
            disableAllActionButtons();
            wsClient.fold();
            gameState.isMyTurn = false;
            hideCountdown();
            break;
        case 'look':
            // 看牌不结束回合，保持倒计时和按钮可用
            $.btnLook.disabled = true;  // 只禁用看牌按钮（已看过）
            // 乐观更新：点击看牌时立即标记并翻倍跟注金额，不等服务端响应
            gameState.hasLooked = true;
            refreshCallAmountAfterLook();
            wsClient.lookCards();
            break;
        case 'call':
            disableAllActionButtons();
            const callMyPlayer = gameState.currentRoom?.players?.find(p => p.id === gameState.playerId);
            const callMyChips = callMyPlayer?.chips ?? 0;
            const needToCall = (gameState.hasLooked ? (gameState.currentBet || 0) * 2 : (gameState.currentBet || 0)) || 0;
            if (callMyChips < needToCall) {
                showRechargeImmediately(needToCall - callMyChips, callMyChips, 'call');
                wsClient.call();
                break;
            }
            wsClient.call();
            gameState.isMyTurn = false;
            hideCountdown();
            break;
        // 梭哈已移除
    }
}

// 禁用所有操作按钮
function disableAllActionButtons() {
    $.btnFold.disabled = true;
    $.btnLook.disabled = true;
    $.btnCall.disabled = true;
    $.btnRaise.disabled = true;
    // 梭哈已移除: $.btnAllIn.disabled = true;
    $.btnCompare.disabled = true;
}

function showRaiseSelector() {
    $.raiseSelector.classList.remove('hidden');
}

function hideRaiseSelector() {
    $.raiseSelector.classList.add('hidden');
}

function handleRaise(multiplier) {
    disableAllActionButtons();
    const raiseMyPlayer = gameState.currentRoom?.players?.find(p => p.id === gameState.playerId);
    const raiseMyChips = raiseMyPlayer?.chips ?? 0;
    const raiseAmount = (gameState.currentBet || 0) * multiplier;
    if (raiseMyChips < raiseAmount) {
        showRechargeImmediately(raiseAmount - raiseMyChips, raiseMyChips, 'raise');
        wsClient.raise(raiseAmount);
        hideRaiseSelector();
        return;
    }
    wsClient.raise(raiseAmount);
    hideRaiseSelector();
    gameState.isMyTurn = false;
    hideCountdown();
}

function showCompareSelector() {
    const targets = gameState.currentRoom.players.filter(
        p => p.id !== gameState.playerId && !p.hasFolded
    );
    
    $.compareTargets.innerHTML = targets.map(p => `
        <div class="compare-target" data-id="${p.id}">
            ${p.name}
        </div>
    `).join('');
    
    document.querySelectorAll('.compare-target').forEach(el => {
        el.addEventListener('click', () => {
            disableAllActionButtons();
            const compareMyPlayer = gameState.currentRoom?.players?.find(p => p.id === gameState.playerId);
            const compareMyChips = compareMyPlayer?.chips ?? 0;
            const compareCost = (gameState.hasLooked ? (gameState.currentBet || 0) * 2 : (gameState.currentBet || 0)) || 0;
            if (compareMyChips < compareCost) {
                showRechargeImmediately(compareCost - compareMyChips, compareMyChips, 'compare');
                wsClient.compare(el.dataset.id);
                hideCompareSelector();
                return;
            }
            wsClient.compare(el.dataset.id);
            hideCompareSelector();
            gameState.isMyTurn = false;
            hideCountdown();
        });
    });
    
    $.compareSelector.classList.remove('hidden');
}

function hideCompareSelector() {
    $.compareSelector.classList.add('hidden');
}

function updateActionButtons() {
    const actions = gameState.availableActions || [];
    
    $.btnFold.disabled = !actions.includes('fold');
    $.btnLook.disabled = !actions.includes('look') || gameState.hasLooked;
    $.btnCall.disabled = !actions.includes('call');
    $.btnRaise.disabled = !actions.includes('raise');
    // 梭哈已移除: $.btnAllIn.disabled = !actions.includes('allin');
    $.btnCompare.disabled = !actions.includes('compare');
    
    // 更新跟注金额显示（始终更新，不受 actions 限制）
    const betAmount = parseInt(gameState.currentBet) || 0;
    const displayAmount = gameState.hasLooked ? betAmount * 2 : betAmount;
    if ($.callAmount) {
        $.callAmount.textContent = displayAmount;
    }
    
    // 显示/隐藏控制区 - 只要是我的回合且没弃牌就显示
    if (gameState.isMyTurn && !gameState.hasFolded) {
        $.gameControls.classList.remove('hidden');
    } else if (gameState.hasFolded) {
        // 弃牌后才隐藏
        $.gameControls.classList.add('hidden');
    }
    // 注意：看牌后不隐藏控制区，保持可操作
    
    // 更新牌的位置
    positionMyCards();
}

// ========== 倒计时 ==========
let countdownInterval = null;

function showCountdown(seconds) {
    hideCountdown();
    
    const countdownEl = document.getElementById('countdown');
    const numberEl = countdownEl.querySelector('.countdown-number');
    
    countdownEl.classList.remove('hidden');
    
    let remaining = seconds;
    numberEl.textContent = remaining;
    
    countdownInterval = setInterval(() => {
        remaining--;
        numberEl.textContent = remaining;
        
        if (remaining <= 5) {
            numberEl.style.color = '#ff3366';
        }
        
        if (remaining <= 0) {
            hideCountdown();
            // 60秒超时自动弃牌，玩家不掉线
            if (gameState.isMyTurn) {
console.log('[Game] 超时60秒未操作，自动弃牌');
                wsClient.fold();
                gameState.isMyTurn = false;
            }
        }
    }, 1000);
}

function hideCountdown() {
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
    
    const countdownEl = document.getElementById('countdown');
    if (countdownEl) {
        countdownEl.classList.add('hidden');
    }
}

// ========== 工具函数 ==========
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    $.toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

function addLog(message, type = 'normal') {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    
    $.gameLog.appendChild(entry);
    $.gameLog.scrollTop = $.gameLog.scrollHeight;
    
    // 限制日志数量
    while ($.gameLog.children.length > 50) {
        $.gameLog.removeChild($.gameLog.firstChild);
    }
}

// BUG FIX: 全局发送函数的健壮性处理
function send(data) {
    if (wsClient && wsClient.ws && wsClient.ws.readyState === WebSocket.OPEN) {
        wsClient.send(data);
    } else {
        console.error('[Game] WebSocket 未就绪，消息丢失:', data.type);
    }
}

// ========== 游戏内充值机制 ==========

// 客户端前置充值弹窗 - 在发送请求前本地检查筹码不足时立即弹出
function showRechargeImmediately(needAmount, currentChips, actionType) {
    RECHARGE_STATE.isRecharging = true;
    RECHARGE_STATE.needAmount = needAmount;
    RECHARGE_STATE.currentChips = currentChips;
    RECHARGE_STATE.rechargeTimeout = 120;
    RECHARGE_STATE.actionType = actionType;
    RECHARGE_STATE.remainingSeconds = 120;
    RECHARGE_STATE.modalVisible = true;

    hideCountdown();
    showRechargeModal();
    startRechargeCountdown();
    showMyRechargeBadge();

    addLog(`筹码不足，还需 ${needAmount} 筹码，请充值`, 'warning');
    showToast(`筹码不足，请在120秒内完成充值`, 'warning');
}

function handleEnterRechargeWaiting(data) {
    try {
        RECHARGE_STATE.isRecharging = true;
        RECHARGE_STATE.needAmount = typeof data.needAmount === 'number' && isFinite(data.needAmount) ? data.needAmount : 0;
        RECHARGE_STATE.currentChips = typeof data.currentChips === 'number' && isFinite(data.currentChips) ? data.currentChips : 0;
        RECHARGE_STATE.rechargeTimeout = data.rechargeTimeout || 120;
        RECHARGE_STATE.actionType = data.actionType || '';
        RECHARGE_STATE.remainingSeconds = RECHARGE_STATE.rechargeTimeout;
        RECHARGE_STATE.modalVisible = true;

        hideCountdown();
        showRechargeModal();
        startRechargeCountdown();
        showMyRechargeBadge();

        addLog(`筹码不足，还需 ${RECHARGE_STATE.needAmount} 筹码，请充值`, 'warning');
        showToast(`筹码不足，请在120秒内完成充值`, 'warning');
    } catch (e) {
        console.error('[Game] handleEnterRechargeWaiting 异常:', e);
    }
}

function handlePlayerRecharging(data) {
    try {
        if (data.playerId === gameState.playerId) return;

        const seatEl = findSeatByPlayerId(data.playerId);
        if (seatEl) {
            showAvatarRechargeBadge(seatEl, data.remainingSeconds || 120);
        }

        addLog(`${data.playerName || '玩家'} 正在充值中...`, 'info');
    } catch (e) {
        console.error('[Game] handlePlayerRecharging 异常:', e);
    }
}

function handleRechargeSuccess(data) {
    try {
        clearRechargeCountdown();
        hideRechargeModal();

        RECHARGE_STATE.isRecharging = false;
        RECHARGE_STATE.modalVisible = false;

        if (data.newChips !== undefined) {
            updatePlayerChips(gameState.mySeatIndex, data.newChips);
            if ($.userChips) {
                $.userChips.textContent = parseInt(data.newChips).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
            }
            localStorage.setItem('chips', data.newChips.toString());
        }

        const turnTimeout = data.turnTimeout || 60;
        showCountdown(turnTimeout);

        removeMyRechargeBadge();

        addLog('充值成功！筹码已到账', 'success');
        showToast('充值成功！请继续操作', 'success');
    } catch (e) {
        console.error('[Game] handleRechargeSuccess 异常:', e);
    }
}

function handlePlayerRechargeDone(data) {
    try {
        if (data.playerId === gameState.playerId) return;

        const seatEl = findSeatByPlayerId(data.playerId);
        if (seatEl) {
            removeAvatarRechargeBadge(seatEl);
        }

        if (data.success) {
            addLog(`${data.playerName || '玩家'} 充值成功`, 'info');
        }
    } catch (e) {
        console.error('[Game] handlePlayerRechargeDone 异常:', e);
    }
}

function showRechargeModal() {
    let modal = document.getElementById('ingame-recharge-modal');
    if (modal) {
        modal.classList.remove('hidden');
        return;
    }

    const needAmount = typeof RECHARGE_STATE.needAmount === 'number' && isFinite(RECHARGE_STATE.needAmount) ? RECHARGE_STATE.needAmount : 0;
    const currentChips = typeof RECHARGE_STATE.currentChips === 'number' && isFinite(RECHARGE_STATE.currentChips) ? RECHARGE_STATE.currentChips : 0;
    const minUsdt = Math.max(RECHARGE_CONFIG.MIN_AMOUNT, Math.ceil(needAmount / RECHARGE_CONFIG.CHIP_RATE));

    const html = `
        <div id="ingame-recharge-modal" class="recharge-modal">
            <div class="recharge-content">
                <h3>💎 筹码不足 - 游戏内充值</h3>
                <p>当前筹码: <strong>${currentChips.toLocaleString()}</strong></p>
                <p>还需: <strong style="color:#ff6b6b;">${needAmount.toLocaleString()}</strong> 筹码</p>
                
                <div class="recharge-timeout">
                    充值倒计时: <span id="recharge-countdown-number">${RECHARGE_STATE.remainingSeconds}</span>秒
                </div>
                
                <div class="recharge-input">
                    <label>充值金额 (USDT)</label>
                    <input type="number" id="ingame-recharge-amount" 
                           value="${minUsdt}" min="${RECHARGE_CONFIG.MIN_AMOUNT}" 
                           max="${RECHARGE_CONFIG.MAX_AMOUNT}" step="1">
                    <p class="recharge-expected">预计到账: <strong id="ingame-expected-chips">${(minUsdt * RECHARGE_CONFIG.CHIP_RATE).toLocaleString()}</strong> 筹码</p>
                </div>
                
                <div class="recharge-quick-amounts">
                    <button class="quick-recharge-btn" data-amount="${minUsdt}">${minUsdt}U</button>
                    <button class="quick-recharge-btn" data-amount="50">50U</button>
                    <button class="quick-recharge-btn" data-amount="100">100U</button>
                    <button class="quick-recharge-btn" data-amount="500">500U</button>
                </div>
                
                <div class="recharge-payment-info">
                    <h4>🔹 TRC20 转账地址</h4>
                    <div class="recharge-address-box">
                        <code id="ingame-wallet-address">${RECHARGE_CONFIG.DEFAULT_WALLET_ADDRESS}</code>
                        <button class="btn-copy-address" onclick="copyRechargeAddress()">复制</button>
                    </div>
                    <p class="recharge-steps">1.打开USDT钱包(TRC20) → 2.转账到上方地址 → 3.输入金额后点击"已完成充值"</p>
                </div>
                
                <div class="recharge-buttons">
                    <button class="btn-primary" onclick="confirmRechargeComplete()">✅ 已完成充值</button>
                    <button class="btn-warning" onclick="cancelRecharge()">❌ 放弃充值</button>
                </div>
                
                <div class="recharge-hint">
                    ⚠️ 充值超时将自动弃牌，请尽快完成转账
                </div>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);

    const amountInput = document.getElementById('ingame-recharge-amount');
    amountInput.addEventListener('input', updateIngameExpectedChips);

    document.querySelectorAll('.quick-recharge-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const amount = btn.dataset.amount;
            amountInput.value = amount;
            updateIngameExpectedChips();
            document.querySelectorAll('.quick-recharge-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });
}

function updateIngameExpectedChips() {
    const amountEl = document.getElementById('ingame-recharge-amount');
    const expectedEl = document.getElementById('ingame-expected-chips');
    if (amountEl && expectedEl) {
        const amount = parseFloat(amountEl.value) || 0;
        expectedEl.textContent = Math.floor(amount * RECHARGE_CONFIG.CHIP_RATE).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    }
}

function hideRechargeModal() {
    const modal = document.getElementById('ingame-recharge-modal');
    if (modal) {
        modal.classList.add('hidden');
        setTimeout(() => {
            if (modal.parentNode) modal.remove();
        }, 300);
    }
}

function startRechargeCountdown() {
    clearRechargeCountdown();

    RECHARGE_STATE.remainingSeconds = RECHARGE_STATE.rechargeTimeout;

    RECHARGE_STATE.countdownInterval = setInterval(() => {
        RECHARGE_STATE.remainingSeconds--;

        const numberEl = document.getElementById('recharge-countdown-number');
        if (numberEl) {
            numberEl.textContent = RECHARGE_STATE.remainingSeconds;
            if (RECHARGE_STATE.remainingSeconds <= 10) {
                numberEl.style.color = '#ff3366';
                numberEl.style.animation = 'recharge-pulse 0.5s ease-in-out infinite';
            }
        }

        updateMyRechargeBadgeCountdown(RECHARGE_STATE.remainingSeconds);

        if (RECHARGE_STATE.remainingSeconds <= 0) {
            clearRechargeCountdown();
            hideRechargeModal();
            RECHARGE_STATE.isRecharging = false;
            RECHARGE_STATE.modalVisible = false;
            showToast('充值超时，已自动弃牌', 'error');
            addLog('充值超时，自动弃牌', 'warning');
        }
    }, 1000);
}

function clearRechargeCountdown() {
    if (RECHARGE_STATE.countdownInterval) {
        clearInterval(RECHARGE_STATE.countdownInterval);
        RECHARGE_STATE.countdownInterval = null;
    }
}

function confirmRechargeComplete() {
    const amountInput = document.getElementById('ingame-recharge-amount');
    const amount = parseFloat(amountInput?.value) || 0;

    if (amount < RECHARGE_CONFIG.MIN_AMOUNT) {
        showToast(`最小充值金额为 ${RECHARGE_CONFIG.MIN_AMOUNT} USDT`, 'error');
        return;
    }

    if (amount > RECHARGE_CONFIG.MAX_AMOUNT) {
        showToast(`最大充值金额为 ${RECHARGE_CONFIG.MAX_AMOUNT} USDT`, 'error');
        return;
    }

    // 前端不再发送金额，只发送完成信号
    // 后端会验证实际的充值订单
    wsClient.send({
        type: 'recharge_complete'
        // 不再发送 addedChips 和 usdtAmount，防止篡改
    });

    showToast('充值确认已发送，系统正在验证...', 'info');
    addLog('充值确认已发送，等待系统验证...');
}

function cancelRecharge() {
    if (!RECHARGE_STATE.isRecharging) return;

    if (!confirm('放弃充值将自动弃牌，确定吗？')) return;

    clearRechargeCountdown();
    hideRechargeModal();

    RECHARGE_STATE.isRecharging = false;
    RECHARGE_STATE.modalVisible = false;

    wsClient.send({ type: 'cancel_recharge' });

    removeMyRechargeBadge();
    addLog('取消充值，自动弃牌', 'warning');
}

function copyRechargeAddress() {
    const addressEl = document.getElementById('ingame-wallet-address');
    if (!addressEl) return;

    const text = addressEl.textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            showToast('地址已复制', 'success');
        }).catch(() => {
            fallbackCopy(text);
        });
    } else {
        fallbackCopy(text);
    }
}

function fallbackCopy(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
        document.execCommand('copy');
        showToast('地址已复制', 'success');
    } catch (e) {
        showToast('复制失败，请手动复制', 'error');
    }
    document.body.removeChild(textarea);
}

// ========== 头像充值标识 ==========

function showAvatarRechargeBadge(seatEl, remainingSeconds) {
    removeAvatarRechargeBadge(seatEl);

    const avatarEl = seatEl.querySelector('.player-avatar');
    if (!avatarEl) return;

    const badge = document.createElement('div');
    badge.className = 'avatar-recharge-badge';
    badge.innerHTML = `<span class="recharge-icon">💰</span><span class="recharge-text">充值中</span><span class="recharge-timer">${remainingSeconds}s</span>`;
    avatarEl.appendChild(badge);

    if (!seatEl._rechargeBadgeInterval) {
        let secs = remainingSeconds;
        seatEl._rechargeBadgeInterval = setInterval(() => {
            secs--;
            const timerEl = badge.querySelector('.recharge-timer');
            if (timerEl && secs > 0) {
                timerEl.textContent = secs + 's';
            } else {
                clearInterval(seatEl._rechargeBadgeInterval);
                seatEl._rechargeBadgeInterval = null;
                removeAvatarRechargeBadge(seatEl);
            }
        }, 1000);
    }
}

function removeAvatarRechargeBadge(seatEl) {
    if (!seatEl) return;
    const badge = seatEl.querySelector('.avatar-recharge-badge');
    if (badge) badge.remove();
    if (seatEl._rechargeBadgeInterval) {
        clearInterval(seatEl._rechargeBadgeInterval);
        seatEl._rechargeBadgeInterval = null;
    }
}

function showMyRechargeBadge() {
    const seatEl = document.querySelector(`.seat[data-seat="${gameState.mySeatIndex}"]`);
    if (seatEl) {
        showAvatarRechargeBadge(seatEl, RECHARGE_STATE.remainingSeconds);
    }
}

function removeMyRechargeBadge() {
    const seatEl = document.querySelector(`.seat[data-seat="${gameState.mySeatIndex}"]`);
    if (seatEl) {
        removeAvatarRechargeBadge(seatEl);
    }
}

function updateMyRechargeBadgeCountdown(remaining) {
    const seatEl = document.querySelector(`.seat[data-seat="${gameState.mySeatIndex}"]`);
    if (!seatEl) return;
    const timerEl = seatEl.querySelector('.recharge-timer');
    if (timerEl) {
        timerEl.textContent = remaining + 's';
    }
}

function findSeatByPlayerId(playerId) {
    if (!gameState.currentRoom || !gameState.currentRoom.players) return null;
    const player = gameState.currentRoom.players.find(p => p.id === playerId);
    if (!player) return null;
    return document.querySelector(`.seat[data-seat="${player.seatIndex}"]`);
}

function clearAllRechargeBadges() {
    document.querySelectorAll('.avatar-recharge-badge').forEach(b => b.remove());
    document.querySelectorAll('.seat').forEach(seat => {
        if (seat._rechargeBadgeInterval) {
            clearInterval(seat._rechargeBadgeInterval);
            seat._rechargeBadgeInterval = null;
        }
    });
}
