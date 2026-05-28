/**
 * 炸金花 Pro 2.0 - WebSocket客户端
 * 实时通信、自动重连、心跳检测
 */

class GameWebSocket {
    constructor() {
        this.ws = null;
        this.url = this.getWebSocketUrl();
        this.reconnectAttempts = 0;
        this.shouldReconnect = true;
        this.maxReconnectAttempts = 999; // 几乎无限重连，绝不让玩家掉线
        this.reconnectDelay = 1000;
        this.callbacks = {};
        this.connected = false;
        this.authenticated = false;
        this.messageQueue = [];
        this.heartbeatInterval = null;
        this.lastPong = 0;
        this.pingInterval = 10000; // 10秒心跳
        this.pongTimeout = 120000;  // 120秒超时（容忍网络波动，不让玩家掉线）
        this.kickedByNewLogin = false;
        this.visibilityHandler = null;
        this.pageHiddenTime = 0;
    }

    // 获取WebSocket URL
    getWebSocketUrl() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const host = window.location.host || 'localhost:3001';
        return `${protocol}//${host}`;
    }

    // 连接WebSocket
    connect() {
        // 先清理旧的ws（不触发onclose重连）
        if (this.ws) {
            // 临时禁用重连，防止close触发新的重连循环
            const oldShouldReconnect = this.shouldReconnect;
            this.shouldReconnect = false;
            try { this.ws.close(); } catch(e) {}
            this.ws = null;
            this.shouldReconnect = oldShouldReconnect;
        }

        console.log('[WS] 连接到:', this.url);

        try {
            this.ws = new WebSocket(this.url);

            this.ws.onopen = () => {
                console.log('[WS] 连接成功');
                this.connected = true;
                this.authenticated = false;
                this.reconnectAttempts = 0;
                this.flushMessageQueue();
                this.startHeartbeat();
                this.setupVisibilityHandler();
                
                const cb = this.callbacks['open'] || this.callbacks['onopen'];
                if (cb) {
                    cb();
                }
            };

            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    this.handleMessage(message);
                } catch (err) {
                    console.error('[WS] 消息解析错误:', err);
                }
            };

            this.ws.onclose = (event) => {
                console.log('[WS] 连接关闭:', event.code);
                this.connected = false;
                this.stopHeartbeat();
                
                const cb = this.callbacks['close'] || this.callbacks['onclose'];
                if (cb) {
                    cb(event);
                }
                
                // 只有不被踢出才重连，绝不让玩家掉线
                if (!this.kickedByNewLogin) {
                    this.shouldReconnect = true;
                    this.attemptReconnect();
                }
            };

            this.ws.onerror = (error) => {
                console.error('[WS] 连接错误:', error);
                
                const cb = this.callbacks['error'] || this.callbacks['onerror'];
                if (cb) {
                    cb(error);
                }
            };

        } catch (err) {
            console.error('[WS] 连接失败:', err);
            
            if (this.callbacks.onerror) {
                this.callbacks.onerror(err);
            }
        }
    }

    // 断开连接
    disconnect() {
        this.stopHeartbeat();
        this.removeVisibilityHandler();
        this.shouldReconnect = false;
        
        if (this.ws) {
            try { this.ws.close(1000, '用户主动断开'); } catch(e) {}
            this.ws = null;
        }
        
        this.connected = false;
    }

    // 页面可见性处理
    setupVisibilityHandler() {
        this.removeVisibilityHandler();
        
        this.visibilityHandler = () => {
            if (document.visibilityState === 'visible') {
                if (this.pageHiddenTime > 0) {
                    const hiddenDuration = Date.now() - this.pageHiddenTime;
                    console.log(`[WS] 页面恢复可见，隐藏了 ${hiddenDuration}ms`);
                    this.pageHiddenTime = 0;
                    
                    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
                        console.log('[WS] 页面恢复但连接断开，立即重连');
                        this.reconnectAttempts = 0;
                        this.connect();
                    } else {
                        this.send({ type: 'ping' });
                        this.lastPong = Date.now();
                    }
                }
            } else {
                this.pageHiddenTime = Date.now();
                console.log('[WS] 页面隐藏');
            }
        };
        
        document.addEventListener('visibilitychange', this.visibilityHandler);
    }

    removeVisibilityHandler() {
        if (this.visibilityHandler) {
            document.removeEventListener('visibilitychange', this.visibilityHandler);
            this.visibilityHandler = null;
        }
    }

    // 尝试重连
    attemptReconnect() {
        if (!this.shouldReconnect) return;
        this.reconnectAttempts++;
        
        // 延迟最多5秒，不会无限增长
        const delay = Math.min(this.reconnectDelay * Math.pow(1.2, this.reconnectAttempts - 1), 5000);
        console.log(`[WS] 尝试重连... 第${this.reconnectAttempts}次，${Math.round(delay)}ms后`);
        
        setTimeout(() => {
            if (this.shouldReconnect) this.connect();
        }, delay);
    }

    // 启动心跳
    startHeartbeat() {
        this.stopHeartbeat();
        this.lastPong = Date.now();
        
        this.heartbeatInterval = setInterval(() => {
            if (this.connected && this.ws.readyState === WebSocket.OPEN) {
                if (Date.now() - this.lastPong > this.pongTimeout) {
                    console.log('[WS] 心跳超时，尝试重新连接...');
                    this.connected = false;
                    this.stopHeartbeat();
                    // 重置重连次数，快速重连
                    this.reconnectAttempts = 0;
                    this.attemptReconnect();
                    return;
                }
                
                this.send({ type: 'ping' });
            }
        }, this.pingInterval);
    }

    // 停止心跳
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }

    // 发送消息
    send(data) {
        console.log('[WS] 尝试发送消息:', data.type, 'readyState:', this.ws ? this.ws.readyState : 'no ws');
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            console.log('[WS] 未连接，消息入队:', data.type);
            this.messageQueue.push(data);
            return false;
        }

        try {
            const json = JSON.stringify(data);
            console.log('[WS] 发送成功:', data.type, json.substring(0, 100));
            this.ws.send(json);
            return true;
        } catch (err) {
            console.error('[WS] 发送失败:', err);
            this.messageQueue.push(data);
            return false;
        }
    }

    // 刷新消息队列
    flushMessageQueue() {
        while (this.messageQueue.length > 0) {
            const message = this.messageQueue.shift();
            this.send(message);
        }
    }

    // 处理接收到的消息
    handleMessage(message) {
        // 更新心跳时间
        if (message.type === 'pong') {
            this.lastPong = Date.now();
            return;
        }

        console.log('[WS] 收到消息:', message.type);

        // 调用对应的回调
        if (this.callbacks[message.type]) {
            this.callbacks[message.type](message);
        }
    }

    // 注册回调
    on(event, callback) {
        console.log('[WS] 注册回调:', event);
        this.callbacks[event] = callback;
        console.log('[WS] 回调已注册:', event, typeof this.callbacks[event]);
    }

    // 移除回调
    off(event) {
        delete this.callbacks[event];
    }

    // 认证 - 支持传入 playerId（从 login.html 登录后）
    auth(username, playerId = null, userId = null) {
        const data = { type: 'auth', username };
        if (playerId) {
            data.playerId = playerId;
        }
        if (userId) {
            data.userId = userId;
        }
        const nickname = localStorage.getItem('nickname');
        if (nickname) {
            data.nickname = nickname;
        }
        console.log('[WS] 发送认证:', data);
        return this.send(data);
    }

    // 重连
    reconnect(playerId, username) {
        return this.send({ type: 'auth', playerId, username });
    }

    // 获取房间列表
    getRoomList() {
        return this.send({ type: 'get_room_list' });
    }

    // 创建房间
    createRoom(options) {
        console.log('[WS] createRoom 被调用:', JSON.stringify({...options, password: options.password ? '有' : '无'}));
        return this.send({
            type: 'create_room',
            name: options.name || '',
            roomType: options.type || 'beginner',
            maxPlayers: options.maxPlayers || 5,
            password: options.password || ''
        });
    }

    // 加入房间
    joinRoom(roomId, password = '') {
        console.log('[WS] joinRoom:', roomId, password ? '有密码' : '无密码');
        return this.send({
            type: 'join_room',
            roomId,
            password
        });
    }

    // 离开房间
    leaveRoom() {
        return this.send({ type: 'leave_room' });
    }

    // 快速匹配
    quickMatch(roomType = null) {
        return this.send({ type: 'quick_match', roomType });
    }

    // 取消快速匹配
    cancelQuickMatch() {
        return this.send({ type: 'cancel_quick_match' });
    }

    // 切换准备状态
    toggleReady() {
        return this.send({ type: 'toggle_ready' });
    }

    // 开始游戏
    startGame() {
        return this.send({ type: 'start_game' });
    }

    // 踢出玩家
    kickPlayer(targetPlayerId) {
        return this.send({ type: 'kick_player', targetPlayerId });
    }

    // 看牌
    lookCards() {
        return this.send({ type: 'look_cards' });
    }

    // 弃牌
    fold() {
        return this.send({ type: 'fold' });
    }

    // 跟注
    call() {
        return this.send({ type: 'call' });
    }

    // 加注
    raise(amount) {
        return this.send({ type: 'raise', amount });
    }

    // 全下
    allIn() {
        return this.send({ type: 'allin' });
    }

    // 比牌
    compare(targetId) {
        return this.send({ type: 'compare', targetId });
    }

    // 发送聊天
    chat(message) {
        return this.send({ type: 'chat', message });
    }

    // 发送表情
    emoji(emoji) {
        return this.send({ type: 'emoji', emoji });
    }

    // 充值（已弃用 - 请通过充值页面 recharge.html 进行充值）
    recharge(amount) {
        throw new Error('游戏内直接充值已禁用，请通过充值页面进行充值');
    }

    // 取消充值（已弃用）
    cancelRecharge() {
        throw new Error('游戏内充值已禁用');
    }
}

// 暴露到全局
window.GameWebSocket = GameWebSocket;
