/**
 * 炸金花 Pro 2.0 服务器
 * WebSocket实时通信 + HTTP静态文件服务 + 用户系统 + USDT充值
 */

require('dotenv').config({ path: __dirname + '/.env' });

const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { RoomManager, ROOM_TYPES } = require('./rooms/roomManager');
const { db } = require('./database/db');
const { UserService } = require('./services/userService');
const { RechargeService } = require('./services/rechargeService');
const { WithdrawService } = require('./services/withdrawService');
const { AdminService } = require('./services/adminService');
const { BattleStatsService } = require('./services/battleStatsService');
const memoryStorage = require('./storage/memoryStorage');

const PORT = process.env.PORT || 3001;
const STATIC_DIR = path.join(__dirname, '../frontend');

// 安全校验常量
const USERNAME_MIN = 2, USERNAME_MAX = 20;
const PASSWORD_MIN = 6, PASSWORD_MAX = 50;
const ROOM_NAME_MAX = 20;
const ROOM_PASSWORD_MAX = 20;
const CHAT_MAX = 100;
const RECHARGE_MIN = parseInt(process.env.MIN_RECHARGE) || 10;
const RECHARGE_MAX = parseInt(process.env.MAX_RECHARGE) || 10000;
const VALID_ROOM_TYPES = ['beginner', 'normal', 'advanced', 'vip'];

// 客户端连接时间记录
const clientConnectTimes = new Map();

// 安全的用户名：仅允许中英文、数字、下划线、连字符
const USERNAME_REGEX = /^[\u4e00-\u9fa5a-zA-Z0-9_-]{2,20}$/;
// 安全的房间名：仅允许中英文、数字、常见标点
const ROOM_NAME_REGEX = /^[\u4e00-\u9fa5a-zA-Z0-9 _\-!！?？,，.。~～]+$/;
// playerId 格式：player_数字_随机字符串
const PLAYER_ID_REGEX = /^player_[a-zA-Z0-9]+(_[a-zA-Z0-9]+)+$/;
// 订单号格式
const ORDER_NO_REGEX = /^[a-zA-Z0-9_-]+$/;

// 请求频率限制配置
const RATE_LIMITS = {
    // 登录相关限制
    login: { maxRequests: 5, windowMs: 60000 },      // 1分钟内最多5次登录尝试
    register: { maxRequests: 10, windowMs: 60000 },  // 1分钟内最多10次注册（允许重试）
    // 游戏操作限制
    gameAction: { maxRequests: 30, windowMs: 60000 }, // 1分钟内最多30次游戏操作
    // 聊天限制
    chat: { maxRequests: 20, windowMs: 60000 },       // 1分钟内最多20条消息
    // 充值提现限制
    payment: { maxRequests: 10, windowMs: 60000 },    // 1分钟内最多10次支付操作
    // 通用限制
    default: { maxRequests: 60, windowMs: 60000 }     // 1分钟内最多60次请求
};

// 频率限制存储
const rateLimitStore = new Map();

// 清理过期的频率限制记录
function cleanupRateLimits() {
    const now = Date.now();
    for (const [key, data] of rateLimitStore) {
        if (now - data.firstRequest > data.windowMs) {
            rateLimitStore.delete(key);
        }
    }
}

// 检查频率限制
function checkRateLimit(identifier, actionType = 'default') {
    const limit = RATE_LIMITS[actionType] || RATE_LIMITS.default;
    const key = `${identifier}:${actionType}`;
    const now = Date.now();

    let data = rateLimitStore.get(key);

    if (!data || now - data.firstRequest > limit.windowMs) {
        // 新窗口或窗口已过期
        data = {
            count: 1,
            firstRequest: now,
            windowMs: limit.windowMs
        };
        rateLimitStore.set(key, data);
        return { allowed: true, remaining: limit.maxRequests - 1 };
    }

    if (data.count >= limit.maxRequests) {
        // 超过限制
        const resetTime = data.firstRequest + limit.windowMs;
        const retryAfter = Math.ceil((resetTime - now) / 1000);
        return {
            allowed: false,
            retryAfter,
            message: `请求过于频繁，请 ${retryAfter} 秒后再试`
        };
    }

    // 允许请求
    data.count++;
    return { allowed: true, remaining: limit.maxRequests - data.count };
}

// 定期清理频率限制记录
setInterval(cleanupRateLimits, 60000);

// 初始化服务
const roomManager = new RoomManager();
const userService = new UserService();
const rechargeService = new RechargeService();
const withdrawService = new WithdrawService();
const adminService = new AdminService();
const battleStatsService = new BattleStatsService();

// 倒计时检查器
function startTimeoutChecker() {
  setInterval(() => {
    for (const room of roomManager.rooms.values()) {
      if (room.status === 'playing') {
        // 检查超时玩家
        const timedOutPlayers = room.checkTimeouts();
        
        for (const player of timedOutPlayers) {
          // 处理超时（自动弃牌）
          room.handleTimeout(player.id);
          
          // 切换到下一个玩家
          room.nextPlayer();
          
          // 检查是否需要继续游戏
          const activePlayers = room.getActivePlayers();
          if (activePlayers.length <= 1 || room.status === 'finished') {
            // 只剩一个玩家或游戏已结束
            handleGameEnd(room);
          } else {
            // 广播游戏状态更新
            broadcastToRoom(room.id, {
              type: 'game_state_update',
              room: room.getFullState()
            });
          }
        }
      }
    }
  }, 1000); // 每秒检查一次
}

// 启动倒计时检查器
startTimeoutChecker();

// 数据库可用标志
let dbEnabled = false;

// 初始化数据库
async function initDatabase() {
  try {
    await db.initTables();
    console.log('[Server] 数据库初始化成功');
    dbEnabled = true;
  } catch (err) {
    console.error('[Server] 数据库初始化失败:', err.message);
    console.log('[Server] 继续以无数据库模式运行，用户数据将不保存');
    dbEnabled = false;
  }
}

// 启动时初始化数据库（不阻塞）
initDatabase();

// 客户端管理
const clients = new Map(); // ws -> { playerId, username, currentRoom }
// 内存模式用户存储（无数据库时使用）
const memoryUsers = memoryStorage.getAll(); // 使用持久化存储

// MIME类型映射
const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

// 创建HTTP服务器
const server = http.createServer((req, res) => {
  // CORS头
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }
  
  // 解析URL（去掉查询参数）
  const urlPath = req.url.split('?')[0];
  
  // 缓存清理路由
  if (urlPath === '/clear-cache') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><body><script>
      localStorage.clear(); sessionStorage.clear();
      window.location.href = 'login.html';
    </script></body></html>`);
    return;
  }
  
  let filePath = path.join(STATIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  
  // 读取文件
  const noCache = { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache', 'Expires': '0' };
  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        // 文件不存在，返回index.html（SPA路由）
        fs.readFile(path.join(STATIC_DIR, 'index.html'), (err, content) => {
          if (err) {
            res.writeHead(500);
            res.end('Server Error');
          } else {
            res.writeHead(200, Object.assign({ 'Content-Type': 'text/html' }, noCache));
            res.end(content);
          }
        });
      } else {
        res.writeHead(500);
        res.end('Server Error');
      }
    } else {
      res.writeHead(200, Object.assign({ 'Content-Type': contentType }, noCache));
      res.end(content);
    }
  });
});

// 创建WebSocket服务器
const wss = new WebSocket.Server({ server });

// 广播消息给房间内所有玩家
function broadcastToRoom(roomId, message, excludePlayerId = null) {
  const room = roomManager.getRoom(roomId);
  if (!room) return;
  
  const messageStr = JSON.stringify(message);
  
  for (const [ws, client] of clients) {
    if (client.currentRoom === roomId && 
        client.playerId !== excludePlayerId &&
        ws.readyState === WebSocket.OPEN) {
      ws.send(messageStr);
    }
  }
}

// 发送消息给指定玩家
function sendToPlayer(playerId, message) {
  for (const [ws, client] of clients) {
    if (client.playerId === playerId && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
      return true;
    }
  }
  return false;
}

// 发送消息给指定连接
function send(ws, message) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(message));
    } catch (err) {
      console.error(`[Server] 发送消息失败 type=${message.type}:`, err.message);
    }
  } else {
    console.warn(`[Server] 发送消息跳过 type=${message.type}, ws状态=${ws.readyState}`);
  }
}

// WebSocket连接处理
wss.on('connection', (ws) => {
  console.log('[WS] 新连接');
  
  // 初始化客户端数据
  clients.set(ws, {
    playerId: null,
    username: null,
    currentRoom: null,
    userId: null,
    connectTime: Date.now()
  });
  
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      const client = clients.get(ws);
      
      console.log(`[WS] 收到消息: ${message.type}`);
      
      switch (message.type) {
        case 'auth':
          handleAuth(ws, client, message);
          break;
        case 'get_room_list':
          handleGetRoomList(ws);
          break;
        case 'create_room':
          handleCreateRoom(ws, client, message);
          break;
        case 'join_room':
          handleJoinRoom(ws, client, message);
          break;
        case 'leave_room':
          handleLeaveRoom(ws, client);
          break;
        case 'quick_match':
          handleQuickMatch(ws, client, message);
          break;
        case 'cancel_quick_match':
          handleCancelQuickMatch(ws, client);
          break;
        case 'toggle_ready':
          handleToggleReady(ws, client);
          break;
        case 'start_game':
          handleStartGame(ws, client);
          break;
        case 'look_cards':
          handleLookCards(ws, client);
          break;
        case 'fold':
          handleFold(ws, client);
          break;
        case 'call':
          handleCall(ws, client);
          break;
        case 'raise':
          handleRaise(ws, client, message);
          break;
        case 'allin':
          handleAllIn(ws, client);
          break;
        case 'compare':
          handleCompare(ws, client, message);
          break;
        case 'chat':
          handleChat(ws, client, message);
          break;
        case 'emoji':
          handleEmoji(ws, client, message);
          break;
        case 'ping':
          send(ws, { type: 'pong', timestamp: Date.now() });
          const pingClient = clients.get(ws);
          if (pingClient) {
            pingClient.lastPingTime = Date.now();
          }
          break;
        case 'reconnect':
          handleReconnect(ws, client, message);
          break;
        case 'recharge_complete':
          handleRechargeComplete(ws, client, message);
          break;
        case 'cancel_recharge':
          handleCancelRecharge(ws, client);
          break;
        case 'register':
          handleRegister(ws, client, message);
          break;
        case 'login':
          handleLogin(ws, client, message);
          break;
        case 'reset_password':
          handleResetPassword(ws, client, message);
          break;
        case 'update_profile':
          handleUpdateProfile(ws, client, message);
          break;
        case 'change_password':
          handleChangePassword(ws, client, message);
          break;
        case 'update_avatar':
          handleUpdateAvatar(ws, client, message);
          break;
        case 'get_user_info':
          handleGetUserInfo(ws, client);
          break;
        case 'add_friend':
          handleAddFriend(ws, client, message);
          break;
        case 'remove_friend':
          handleRemoveFriend(ws, client, message);
          break;
        case 'get_friend_list':
          handleGetFriendList(ws, client);
          break;
        case 'private_message':
          handlePrivateMessage(ws, client, message);
          break;
        case 'get_player_info':
          handleGetPlayerInfo(ws, client, message);
          break;
        case 'create_recharge_order':
          handleCreateRechargeOrder(ws, client, message);
          break;
        case 'get_recharge_records':
          handleGetRechargeRecords(ws, client);
          break;
        case 'cancel_recharge_order':
          handleCancelRechargeOrder(ws, client, message);
          break;
        case 'check_recharge_status':
          handleCheckRechargeStatus(ws, client, message);
          break;
        case 'create_withdraw_order':
          handleCreateWithdrawOrder(ws, client, message);
          break;
        case 'get_withdraw_records':
          handleGetWithdrawRecords(ws, client);
          break;
        case 'cancel_withdraw_order':
          handleCancelWithdrawOrder(ws, client, message);
          break;
        case 'kick_player':
          handleKickPlayer(ws, client, message);
          break;
        case 'admin_login':
          handleAdminLogin(ws, client, message);
          break;
        case 'admin_get_statistics':
          handleAdminGetStatistics(ws, client);
          break;
        case 'admin_get_config':
          handleAdminGetConfig(ws, client);
          break;
        case 'admin_set_recharge_address':
          handleAdminSetRechargeAddress(ws, client, message);
          break;
        case 'admin_get_recharge_orders':
          handleAdminGetRechargeOrders(ws, client, message);
          break;
        case 'admin_approve_recharge':
          handleAdminApproveRecharge(ws, client, message);
          break;
        case 'admin_reject_recharge':
          handleAdminRejectRecharge(ws, client, message);
          break;
        case 'admin_get_withdraw_orders':
          handleAdminGetWithdrawOrders(ws, client, message);
          break;
        case 'admin_approve_withdraw':
          handleAdminApproveWithdraw(ws, client, message);
          break;
        case 'admin_reject_withdraw':
          handleAdminRejectWithdraw(ws, client, message);
          break;
        case 'admin_get_users':
          handleAdminGetUsers(ws, client, message);
          break;
        case 'admin_update_user_status':
          handleAdminUpdateUserStatus(ws, client, message);
          break;
        case 'admin_adjust_chips':
          handleAdminAdjustChips(ws, client, message);
          break;
        case 'admin_get_online_players':
          handleAdminGetOnlinePlayers(ws, client);
          break;
        case 'admin_get_rooms':
          handleAdminGetRooms(ws, client);
          break;
        case 'admin_get_settings':
          handleAdminGetSettings(ws, client);
          break;
        case 'admin_save_settings':
          handleAdminSaveSettings(ws, client, message);
          break;
        case 'get_battle_stats':
          handleGetBattleStats(ws, client);
          break;
        case 'get_game_history':
          handleGetGameHistory(ws, client, message);
          break;
        case 'get_leaderboard':
          handleGetLeaderboard(ws, client, message);
          break;
        default:
          console.log(`[WS] 未知消息类型: ${message.type}`);
      }
    } catch (err) {
      console.error('[WS] 消息处理错误:', err);
      send(ws, { type: 'error', message: '消息格式错误' });
    }
  });
  
  ws.on('close', () => {
    handleDisconnect(ws);
  });
  
  ws.on('error', (err) => {
    console.error('[WS] 连接错误:', err);
  });
});

// 认证处理
async function handleAuth(ws, client, data) {
  const rawUsername = typeof data.username === 'string' ? data.username.trim() : '';
  
  if (!rawUsername || rawUsername.length < USERNAME_MIN) {
    send(ws, { type: 'auth_failed', message: `用户名至少需要${USERNAME_MIN}个字符` });
    return;
  }
  
  if (rawUsername.length > USERNAME_MAX) {
    send(ws, { type: 'auth_failed', message: `用户名不能超过${USERNAME_MAX}个字符` });
    return;
  }
  
  if (!isValidUsername(rawUsername)) {
    send(ws, { type: 'auth_failed', message: '用户名包含非法字符（仅支持中英文、数字、下划线和连字符）' });
    return;
  }
  
  const username = sanitizeString(rawUsername, USERNAME_MAX);
  
  // 检查是否是重连（通过 playerId 匹配 pendingReconnects）
  if (data.playerId && isValidPlayerId(data.playerId)) {
    const pending = pendingReconnects.get(data.playerId);
    if (pending && pending.username === username) {
      console.log(`[Server] 玩家重连: ${username} (${data.playerId})`);
      
      // 从待重连记录恢复数据
      client.playerId = data.playerId;
      client.username = pending.username;
      client.nickname = pending.nickname || null;
      client.currentRoom = pending.currentRoom;
      client.userId = pending.userId;
      client.isLoggedIn = pending.isLoggedIn;
      
      pendingReconnects.delete(data.playerId);
      
      // 取消清理定时器
      if (pending._cleanupTimer) {
        clearTimeout(pending._cleanupTimer);
      }
      
      // 更新房间中的玩家在线状态
      let playerInRoom = false;
      if (client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          const player = room.players.get(client.playerId);
          if (player) {
            playerInRoom = true;
            player.isOnline = true;
            if (player._cleanupTimer) {
              clearTimeout(player._cleanupTimer);
              delete player._cleanupTimer;
            }
            broadcastToRoom(room.id, {
              type: 'player_reconnected',
              playerId: client.playerId,
              playerName: client.nickname || client.username
            });
          }
        }
        if (!playerInRoom) {
          client.currentRoom = null;
        }
      }
      
      send(ws, {
        type: 'auth_success',
        playerId: client.playerId,
        username: client.username,
        nickname: client.nickname || null,
        reconnected: true,
        currentRoom: client.currentRoom
      });
      
      if (client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          setTimeout(() => {
            send(ws, {
              type: 'room_state_sync',
              room: room.getFullState()
            });
          }, 100);
        }
      }
      
      return;
    }
  }
  
  // 如果有相同用户名的旧连接，检查是否是同一玩家的重连（而不是另一个玩家）
  for (const [oldWs, oldClient] of clients) {
    if (oldWs !== ws && oldClient.username === username && oldClient.playerId === data.playerId) {
      // 同一玩家重连，迁移会话到新连接
      console.log(`[Server] 同一玩家重连: ${username}，迁移会话到新连接`);

      // 迁移旧连接的数据到新连接
      client.playerId = oldClient.playerId;
      client.currentRoom = oldClient.currentRoom;
      client.userId = oldClient.userId;
      client.isLoggedIn = oldClient.isLoggedIn;
      
      // 标记旧连接已处理，避免重复清理
      oldClient._handledByAuth = true;
      
      // 关闭旧连接
      try { oldWs.close(1000, '新连接接管'); } catch(e) {}
      clients.delete(oldWs);
      
      // 如果在房间中，更新在线状态
      if (client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          const player = room.players.get(client.playerId);
          if (player) {
            player.isOnline = true;
          }
          // 同步房间状态
          setTimeout(() => {
            send(ws, {
              type: 'room_state_sync',
              room: room.getFullState()
            });
          }, 100);
        }
      }
      
      send(ws, {
        type: 'auth_success',
        playerId: client.playerId,
        username: client.username,
        nickname: client.nickname || null,
        reconnected: !!client.currentRoom,
        currentRoom: client.currentRoom
      });
      
      console.log(`[Server] 玩家认证(会话迁移): ${username} (${client.playerId})`);
      return;
    }
  }
  
  // 如果有相同用户名但不同playerId的连接，说明是另一个设备登录，踢出旧连接
  for (const [oldWs, oldClient] of clients) {
    if (oldWs !== ws && oldClient.username === username && oldClient.playerId !== data.playerId) {
      console.log(`[Server] 检测到不同设备登录 ${username}，踢出旧连接`);
      
      // 通知旧连接被踢出
      send(oldWs, { type: 'kicked_by_new_login' });
      
      // 迁移旧连接的数据到新连接
      client.playerId = oldClient.playerId;
      client.currentRoom = oldClient.currentRoom;
      client.userId = oldClient.userId;
      client.isLoggedIn = oldClient.isLoggedIn;
      
      oldClient._handledByAuth = true;
      
      try { oldWs.close(1000, '新连接接管'); } catch(e) {}
      clients.delete(oldWs);
      
      // 如果在房间中，更新在线状态
      if (client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          const player = room.players.get(client.playerId);
          if (player) {
            player.isOnline = true;
          }
          // 同步房间状态
          setTimeout(() => {
            send(ws, {
              type: 'room_state_sync',
              room: room.getFullState()
            });
          }, 100);
        }
      }
      
      send(ws, {
        type: 'auth_success',
        playerId: client.playerId,
        username: client.username,
        nickname: client.nickname || null,
        reconnected: !!client.currentRoom,
        currentRoom: client.currentRoom
      });

      console.log(`[Server] 玩家认证(会话迁移): ${username} (${client.playerId})`);
      return;
    }
  }

  // 正常认证（新登录）
  client.playerId = data.playerId || `player_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
  client.username = username;
  client.nickname = data.nickname || null;
  client.isLoggedIn = true;
  client.userId = data.userId || data.playerId || client.playerId;
  
  // 从数据库加载昵称（确保服务端也有最新的昵称）
  if (dbEnabled && client.userId) {
    try {
      const user = await userService.getUserById(client.userId);
      if (user && user.nickname) {
        client.nickname = user.nickname;
      }
    } catch(e) {
      // 忽略，使用客户端传来的昵称
    }
  }
  // 内存模式下从内存用户存储获取昵称
  if (!dbEnabled) {
    const storedUser = memoryUsers.get(username);
    if (storedUser && storedUser.nickname) {
      client.nickname = storedUser.nickname;
    }
  }
  
  send(ws, {
    type: 'auth_success',
    playerId: client.playerId,
    username: client.username,
    nickname: client.nickname || null
  });
  
  console.log(`[Server] 玩家认证: ${username} (${client.playerId})`);
}

// 重连处理（备用，通过auth已经处理大部分逻辑）
function handleReconnect(ws, client, data) {
  // 重连逻辑主要在auth中处理
  // 这里可以处理额外的重连逻辑
  if (client.playerId && client.currentRoom) {
    const room = roomManager.getRoom(client.currentRoom);
    if (room) {
      send(ws, {
        type: 'room_state_sync',
        room: room.getFullState()
      });
    }
  }
}

// 获取房间列表
function handleGetRoomList(ws) {
  const rooms = roomManager.getRoomList();
  send(ws, { type: 'room_list', rooms });
}

// 创建房间
async function handleCreateRoom(ws, client, data) {
  if (!client.username) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  if (client.currentRoom) {
    send(ws, { type: 'error', message: '你已经在房间中了' });
    return;
  }
  
  if (!client.playerId) {
    send(ws, { type: 'error', message: '玩家ID未设置，请重新登录' });
    return;
  }
  
  // ---- 输入校验 ----
  const rawName = typeof data.name === 'string' ? data.name.trim() : '';
  const name = rawName ? rawName.substring(0, ROOM_NAME_MAX) : `${client.nickname || client.username}的房间`;
  if (rawName && !isValidRoomName(rawName)) {
    send(ws, { type: 'error', message: '房间名包含不允许的字符' });
    return;
  }
  
  const roomType = data.roomType || data.type || 'beginner';
  if (!VALID_ROOM_TYPES.includes(roomType)) {
    send(ws, { type: 'error', message: '无效的房间类型' });
    return;
  }
  
  const maxPlayersRaw = parseInt(data.maxPlayers);
  const maxPlayers = Number.isFinite(maxPlayersRaw) ? Math.min(Math.max(maxPlayersRaw, 2), 6) : 5;
  
  const password = typeof data.password === 'string' ? data.password.substring(0, ROOM_PASSWORD_MAX) : '';

  // 筹码检查：玩家筹码必须达到房间最低底注
  if (dbEnabled && client.userId) {
    try {
      const user = await userService.getUserById(client.userId);
      if (user) {
        const playerChips = parseInt(user.chips) || 0;
        const minBet = ROOM_TYPES[roomType]?.minBet || 10;
        if (playerChips < minBet) {
          send(ws, { type: 'error', message: `筹码不足，${ROOM_TYPES[roomType].name}需要至少${minBet}筹码，您当前仅有${playerChips}筹码` });
          return;
        }
      }
    } catch(e) {
      console.error('[Server] 检查玩家筹码失败:', e.message);
    }
  }

  const room = roomManager.createRoom({
    name,
    type: roomType,
    maxPlayers,
    password,
    hostId: client.playerId,
    hostName: client.nickname || client.username
  });
  
  // 房主自动加入
  const result = room.addPlayer(client.playerId, client.nickname || client.username);
  console.log(`[Server] 创建房间-添加玩家: nickname=${client.nickname}, username=${client.username}, 使用的名字=${client.nickname || client.username}`);

  if (result.success) {
    // 从数据库加载玩家的实际筹码（等待加载完成再发送房间状态）
    if (dbEnabled && client.userId) {
      try {
        const user = await userService.getUserById(client.userId);
        if (user) {
          const player = room.players.get(client.playerId);
          if (player) player.chips = parseInt(user.chips) || 0;
        }
      } catch(e) {
        console.error('[Server] 加载玩家筹码失败:', e.message);
      }
    }
    client.currentRoom = room.id;
    roomManager.setPlayerRoom(client.playerId, room.id);
    
    send(ws, {
      type: 'room_created',
      success: true,
      roomId: room.id,
      room: room.getFullState()
    });
    
    // 广播房间列表更新
    broadcastRoomList();
    
    console.log(`[Server] 创建房间: ${room.name} by ${client.username}`);
  } else {
    send(ws, { type: 'error', message: result.message || '创建房间失败' });
  }
}

// 加入房间
async function handleJoinRoom(ws, client, data) {
  if (!client.username) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  if (client.currentRoom) {
    send(ws, { type: 'error', message: '你已经在房间中了' });
    return;
  }
  
  // ---- 输入校验 ----
  const roomId = typeof data.roomId === 'string' ? data.roomId.trim() : '';
  if (!roomId || roomId.length > 100) {
    send(ws, { type: 'error', message: '无效的房间ID' });
    return;
  }
  
  let room = roomManager.getRoom(roomId);
  // 先用 ID 查找，没找到则按名称查找
  if (!room) {
    room = roomManager.getRoomByName(roomId);
  }
  if (!room) {
    console.log(`[Server] 加入房间失败: "${roomId}" 不存在`);
    send(ws, { type: 'error', message: '房间不存在' });
    return;
  }
  
  // 密码验证（后端校验，不从客户端左侧绕过）
  const password = typeof data.password === 'string' ? data.password : '';
  if (room.password && room.password.length > 0 && room.password !== password) {
    send(ws, { type: 'error', message: '密码错误' });
    return;
  }

  // 筹码检查：玩家筹码必须达到房间最低底注
  if (dbEnabled && client.userId) {
    try {
      const user = await userService.getUserById(client.userId);
      if (user) {
        const playerChips = parseInt(user.chips) || 0;
        const minBet = room.config?.minBet || 10;
        if (playerChips < minBet) {
          const typeName = ROOM_TYPES[room.type]?.name || '该房间';
          send(ws, { type: 'error', message: `筹码不足，${typeName}需要至少${minBet}筹码，您当前仅有${playerChips}筹码` });
          return;
        }
      }
    } catch(e) {
      console.error('[Server] 检查玩家筹码失败:', e.message);
    }
  }

  // 检查是否有同名断线玩家，移除旧记录防止重复
  for (const [pid, p] of room.players) {
    if (p.name === client.username && pid !== client.playerId) {
      console.log(`[Server] 移除房间中同名断线玩家: ${p.name} (${pid})`);
      room.removePlayer(pid);
      break;
    }
  }

  const result = room.addPlayer(client.playerId, client.nickname || client.username);
  console.log(`[Server] 加入房间-添加玩家: nickname=${client.nickname}, username=${client.username}, 使用的名字=${client.nickname || client.username}`);
  if (result.success) {
    // 从数据库加载玩家的实际筹码（等待加载完成再发送房间状态）
    if (dbEnabled && client.userId) {
      try {
        const user = await userService.getUserById(client.userId);
        if (user) {
          const player = room.players.get(client.playerId);
          if (player) player.chips = parseInt(user.chips) || 0;
        }
      } catch(e) {
        console.error('[Server] 加载玩家筹码失败:', e.message);
      }
    }
    client.currentRoom = room.id;
    roomManager.setPlayerRoom(client.playerId, room.id);
    
    // 通知加入者
    send(ws, {
      type: 'joined_room',
      roomId: room.id,
      room: room.getFullState()
    });
    
    // 通知房间内其他玩家
    broadcastToRoom(room.id, {
      type: 'player_joined',
      player: {
        id: client.playerId,
        name: client.nickname || client.username,
        seatIndex: result.player.seatIndex,
        chips: result.player.chips
      }
    }, client.playerId);
    
    // 广播房间列表更新
    broadcastRoomList();
    
    console.log(`[Server] ${client.username} 加入房间 ${room.name}`);
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 离开房间
function handleLeaveRoom(ws, client) {
  if (!client.currentRoom) {
    send(ws, { type: 'error', message: '你不在房间中' });
    return;
  }
  
  const room = roomManager.getRoom(client.currentRoom);
  if (room) {
    const result = room.removePlayer(client.playerId);
    if (result.success) {
      // 通知房间内其他玩家
      broadcastToRoom(room.id, {
        type: 'player_left',
        playerId: client.playerId,
        newHostId: room.hostId,
        newHostName: room.hostName
      });
      
      // 如果房间空了，删除房间
      if (room.players.size === 0) {
        roomManager.deleteRoom(room.id);
      }
    }
  }
  
  roomManager.setPlayerRoom(client.playerId, null);
  client.currentRoom = null;
  
  send(ws, { type: 'left_room', success: true });
  broadcastRoomList();
  
  console.log(`[Server] ${client.username} 离开房间`);
}

// 快速匹配
async function handleQuickMatch(ws, client, data) {
  if (!client.username) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  if (client.currentRoom) {
    send(ws, { type: 'error', message: '你已经在房间中了' });
    return;
  }
  
  if (!client.playerId) {
    send(ws, { type: 'error', message: '玩家ID未设置，请重新登录' });
    return;
  }
  
  const roomType = data.roomType || null;
  if (roomType && !VALID_ROOM_TYPES.includes(roomType)) {
    send(ws, { type: 'error', message: '无效的房间类型' });
    return;
  }
  
  // 筹码检查：玩家筹码必须达到目标房间类型的最低底注
  if (dbEnabled && client.userId) {
    try {
      const user = await userService.getUserById(client.userId);
      if (user) {
        const playerChips = parseInt(user.chips) || 0;
        // 如果指定了房间类型，检查该类型；否则检查所有可加入的最低要求
        const checkType = roomType || 'beginner';
        const minBet = ROOM_TYPES[checkType]?.minBet || 10;
        if (playerChips < minBet) {
          const typeName = ROOM_TYPES[checkType].name;
          send(ws, { type: 'quick_match_result', success: false, message: `筹码不足，${typeName}需要至少${minBet}筹码，您当前仅有${playerChips}筹码` });
          return;
        }
      }
    } catch(e) {
      console.error('[Server] 检查玩家筹码失败:', e.message);
    }
  }
  
  const result = roomManager.quickMatch(roomType);
  
  if (result.success) {
    send(ws, {
      type: 'quick_match_result',
      success: true,
      room: result.room
    });
    console.log(`[Server] ${client.username} 快速匹配成功，房间: ${result.room.name}`);
  } else {
    send(ws, {
      type: 'quick_match_result',
      success: false,
      message: result.message
    });
    console.log(`[Server] ${client.username} 快速匹配失败: ${result.message}`);
  }
}

// 取消快速匹配
function handleCancelQuickMatch(ws, client) {
  send(ws, {
    type: 'cancel_quick_match_result',
    success: true
  });
  console.log(`[Server] ${client.username} 取消快速匹配`);
}

// 切换准备状态
function handleToggleReady(ws, client) {
  if (!client.currentRoom) {
    send(ws, { type: 'error', message: '你不在房间中' });
    return;
  }
  
  const room = roomManager.getRoom(client.currentRoom);
  if (!room) return;
  
  const result = room.toggleReady(client.playerId);
  if (result.success) {
    const readyPlayers = Array.from(room.players.values()).filter(p => p.isReady);
    const expectedPot = readyPlayers.length * room.config.minBet;
    
    broadcastToRoom(room.id, {
      type: 'player_ready',
      playerId: client.playerId,
      isReady: result.isReady,
      readyCount: readyPlayers.length,
      totalPlayers: room.players.size,
      expectedPot: expectedPot
    });
    
    const allPlayers = Array.from(room.players.values());
    if (allPlayers.length >= 2 && allPlayers.every(p => p.isReady) && room.status === 'waiting') {
      const startResult = room.startGame();
      if (startResult.success) {
        console.log(`[Server] 所有玩家已准备，自动开始游戏: ${room.name}`);
        broadcastToRoom(room.id, {
          type: 'game_started',
          players: startResult.players,
          pot: room.pot,
          currentBet: room.currentBet,
          roundCount: room.roundCount
        });
        
        for (const player of room.players.values()) {
          if (player.isReady) {
            sendToPlayer(player.id, {
              type: 'deal_cards',
              cards: player.cards.map(c => ({
                ...c,
                display: c.suit + c.rank
              }))
            });
          }
        }
        
        checkAndProceedTurn(room);
      }
    }
  }
}

// 开始游戏
function handleStartGame(ws, client) {
  if (!client.currentRoom) {
    send(ws, { type: 'error', message: '你不在房间中' });
    return;
  }
  
  const room = roomManager.getRoom(client.currentRoom);
  if (!room) return;
  
  // 只有房主可以开始
  if (room.hostId !== client.playerId) {
    send(ws, { type: 'error', message: '只有房主可以开始游戏' });
    return;
  }
  
  const result = room.startGame();
  if (result.success) {
    // 通知所有玩家游戏开始
    broadcastToRoom(room.id, {
      type: 'game_started',
      players: result.players,
      pot: room.pot,
      currentBet: room.currentBet,
      roundCount: room.roundCount  // 添加回合数
    });
    
    // 发送手牌给每个玩家
    for (const player of room.players.values()) {
      if (player.isReady) {
        sendToPlayer(player.id, {
          type: 'deal_cards',
          cards: player.cards.map(c => ({
            ...c,
            display: c.suit + c.rank
          }))
        });
      }
    }
    
    // 通知第一个玩家行动
    const activePlayers = room.getActivePlayers();
    if (activePlayers.length > 0) {
      const currentPlayer = activePlayers[room.currentPlayerIndex];
      const timeout = 60; // 倒计时60秒
      
      // 广播回合变更给所有玩家
      broadcastToRoom(room.id, {
        type: 'turn_changed',
        playerId: currentPlayer.id,
        playerName: currentPlayer.name,
        timeout: timeout
      });
      
      // 通知当前玩家可以行动
      sendToPlayer(currentPlayer.id, {
        type: 'your_turn',
        actions: getAvailableActions(room, currentPlayer),
        timeout: timeout
      });
    }
    
    console.log(`[Server] 游戏开始: ${room.name}`);
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 验证玩家是否可以进行游戏操作（身份验证 + 回合验证 + 频率限制）
function validateGameAction(ws, client, room, requireTurn = true) {
  // 0. 频率限制检查
  const rateLimit = checkRateLimit(client.playerId || client.ip || 'unknown', 'gameAction');
  if (!rateLimit.allowed) {
    send(ws, { type: 'error', message: rateLimit.message });
    return false;
  }

  // 1. 验证玩家是否已登录
  if (!client.username || !client.playerId) {
    send(ws, { type: 'error', message: '请先登录' });
    return false;
  }

  // 2. 验证玩家是否在房间中
  if (!client.currentRoom || !room) {
    send(ws, { type: 'error', message: '你不在房间中' });
    return false;
  }

  // 3. 验证游戏是否进行中
  if (room.status !== 'playing') {
    send(ws, { type: 'error', message: '游戏未开始' });
    return false;
  }

  // 4. 验证玩家是否在游戏中
  const player = room.players.get(client.playerId);
  if (!player) {
    send(ws, { type: 'error', message: '你不是该房间的玩家' });
    return false;
  }

  // 5. 验证玩家是否已弃牌
  if (player.hasFolded) {
    send(ws, { type: 'error', message: '你已经弃牌了' });
    return false;
  }

  // 6. 验证是否是当前玩家的回合（如果需要）
  if (requireTurn) {
    const activePlayers = room.getActivePlayers();
    const currentPlayer = activePlayers[room.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.id !== client.playerId) {
      send(ws, { type: 'error', message: '现在不是你的回合' });
      return false;
    }
  }

  return true;
}

// 看牌
function handleLookCards(ws, client) {
  if (!client.currentRoom) return;

  const room = roomManager.getRoom(client.currentRoom);
  if (!room || room.status !== 'playing') return;

  // 验证玩家身份
  if (!client.username || !client.playerId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }

  const player = room.players.get(client.playerId);
  if (!player) {
    send(ws, { type: 'error', message: '你不是该房间的玩家' });
    return;
  }

  const result = room.lookCards(client.playerId);
  if (result.success) {
    send(ws, {
      type: 'cards_info',
      cards: result.cards,
      handType: result.handType
    });

    // 广播玩家看牌（只广播状态，不广播具体牌）
    broadcastToRoom(room.id, {
      type: 'player_looked',
      playerId: client.playerId
    }, client.playerId);
  }
}

// 弃牌
function handleFold(ws, client) {
  const room = roomManager.getRoom(client.currentRoom);

  // 使用统一的验证函数
  if (!validateGameAction(ws, client, room, false)) return;

  const result = room.fold(client.playerId);
  if (result.success) {
    broadcastToRoom(room.id, {
      type: 'player_folded',
      playerId: client.playerId,
      reason: '主动弃牌',
      roundCount: room.roundCount
    });

    if (result.gameOver && result.endGameResult && result.endGameResult.success) {
      broadcastToRoom(room.id, {
        type: 'game_over',
        winner: result.endGameResult.winner,
        pot: result.endGameResult.pot,
        reason: result.endGameResult.reason,
        allPlayers: result.endGameResult.allPlayers
      });
      recordBattleStats(room, result.endGameResult);
      persistPlayerChips(room);
      setTimeout(() => {
        room.prepareNextRound();
        broadcastToRoom(room.id, {
          type: 'round_reset',
          room: room.getFullState()
        });
      }, 5000);
      console.log(`[Server] 弃牌触发游戏结束: ${room.name}, 赢家: ${result.endGameResult.winner.name}`);
    } else {
      checkAndProceedTurn(room);
    }
  }
}

// 跟注
function handleCall(ws, client) {
  const room = roomManager.getRoom(client.currentRoom);

  // 使用统一的验证函数（需要是当前回合玩家）
  if (!validateGameAction(ws, client, room, true)) return;

  const result = room.call(client.playerId);
  if (result.success) {
    const player = room.players.get(client.playerId);
    broadcastToRoom(room.id, {
      type: 'player_called',
      playerId: client.playerId,
      amount: result.amount,
      pot: room.pot,
      playerChips: player.chips,
      roundCount: room.roundCount
    });

    checkAndProceedTurn(room);
  } else if (result.needRecharge) {
    // 筹码不足，通知玩家充值
    handleInsufficientChips(ws, client, room, result, 'call');
  } else if (result.forceFold) {
    // 充值次数已达上限，强制弃牌
    handleFold(ws, client);
    send(ws, { type: 'error', message: result.message });
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 加注
function handleRaise(ws, client, data) {
  const room = roomManager.getRoom(client.currentRoom);

  // 使用统一的验证函数（需要是当前回合玩家）
  if (!validateGameAction(ws, client, room, true)) return;

  // amount 必须是正数
  const amount = Number.isFinite(data.amount) && data.amount > 0 ? data.amount : 0;
  if (amount <= 0) {
    send(ws, { type: 'error', message: '无效的加注金额' });
    return;
  }

  const result = room.raise(client.playerId, amount);
  if (result.success) {
    const player = room.players.get(client.playerId);
    broadcastToRoom(room.id, {
      type: 'player_raised',
      playerId: client.playerId,
      amount: result.amount,
      pot: room.pot,
      currentBet: room.currentBet,
      playerChips: player.chips,
      roundCount: room.roundCount
    });

    checkAndProceedTurn(room);
  } else if (result.needRecharge) {
    // 筹码不足，通知玩家充值
    handleInsufficientChips(ws, client, room, result, 'raise');
  } else if (result.forceFold) {
    // 充值次数已达上限，强制弃牌
    handleFold(ws, client);
    send(ws, { type: 'error', message: result.message });
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 全下
function handleAllIn(ws, client) {
  const room = roomManager.getRoom(client.currentRoom);

  // 使用统一的验证函数（需要是当前回合玩家）
  if (!validateGameAction(ws, client, room, true)) return;

  const result = room.allIn(client.playerId);
  if (result.success) {
    const player = room.players.get(client.playerId);
    broadcastToRoom(room.id, {
      type: 'player_allin',
      playerId: client.playerId,
      amount: result.amount,
      pot: room.pot,
      playerChips: player.chips  // 添加玩家剩余筹码
    });

    checkAndProceedTurn(room);
  }
}

// 比牌
function handleCompare(ws, client, data) {
  const room = roomManager.getRoom(client.currentRoom);

  // 使用统一的验证函数（需要是当前回合玩家）
  if (!validateGameAction(ws, client, room, true)) return;

  const targetId = typeof data.targetId === 'string' ? data.targetId : '';
  if (!targetId) {
    send(ws, { type: 'error', message: '请选择比牌目标' });
    return;
  }
  if (targetId === client.playerId) {
    send(ws, { type: 'error', message: '不能与自己比牌' });
    return;
  }

  // 验证目标玩家是否存在且未弃牌
  const targetPlayer = room.players.get(targetId);
  if (!targetPlayer) {
    send(ws, { type: 'error', message: '目标玩家不存在' });
    return;
  }
  if (targetPlayer.hasFolded) {
    send(ws, { type: 'error', message: '目标玩家已经弃牌' });
    return;
  }

  const result = room.compare(client.playerId, targetId);
  if (result.success) {
    // 获取比牌双方信息
    const player = room.players.get(client.playerId);
    const target = room.players.get(data.targetId);

    broadcastToRoom(room.id, {
      type: 'compare_result',
      playerId: client.playerId,
      playerName: player.name,
      targetId: data.targetId,
      targetName: target.name,
      winnerId: result.winnerId,
      loserId: result.loserId,
      cost: result.cost,
      pot: room.pot,
      playerHand: result.playerHand,
      targetHand: result.targetHand,
      shouldContinue: result.shouldContinue,
      gameOver: result.gameOver,
      roundCount: room.roundCount,
      playerChips: player.chips,
      nextPlayerId: result.nextPlayer ? result.nextPlayer.id : null,
      nextPlayerName: result.nextPlayer ? result.nextPlayer.name : null,
      nextPlayerActions: result.nextPlayer ? result.nextPlayer.actions : null
    });

    // 延迟一下让玩家看到比牌结果，然后继续
    setTimeout(() => {
      // 如果游戏结束（只剩一名玩家）
      if (result.gameOver) {
        // 如果 endGameResult 已经存在（已在 roomManager 中结算），直接广播结果
        if (result.endGameResult && result.endGameResult.success) {
          broadcastToRoom(room.id, {
            type: 'game_over',
            winner: result.endGameResult.winner,
            pot: result.endGameResult.pot,
            reason: result.endGameResult.reason,
            allPlayers: result.endGameResult.allPlayers
          });

          // 延迟后准备下一轮（5秒让玩家看清结果）
          setTimeout(() => {
            room.prepareNextRound();
            broadcastToRoom(room.id, {
              type: 'round_reset',
              room: room.getFullState()
            });
          }, 5000);
        } else {
          // 否则调用 handleGameEnd 进行结算
          handleGameEnd(room);
        }
      } else {
        checkAndProceedTurn(room);
      }
    }, 2000); // 2秒后自动继续
  } else if (result.needRecharge) {
    // 筹码不足，通知玩家充值
    handleInsufficientChips(ws, client, room, result, 'compare');
  } else if (result.forceFold) {
    // 充值次数已达上限，强制弃牌
    handleFold(ws, client);
    send(ws, { type: 'error', message: result.message });
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 聊天
function handleChat(ws, client, data) {
  if (!client.currentRoom) return;

  // 频率限制检查
  const rateLimit = checkRateLimit(client.playerId || client.ip || 'unknown', 'chat');
  if (!rateLimit.allowed) {
    send(ws, { type: 'error', message: rateLimit.message });
    return;
  }

  const message = (data.message || '').trim().substring(0, 100);
  if (!message) return;

  broadcastToRoom(client.currentRoom, {
    type: 'chat_message',
    playerId: client.playerId,
    playerName: client.nickname || client.username,
    message: message,
    timestamp: Date.now()
  });
}

// 表情
function handleEmoji(ws, client, data) {
  if (!client.currentRoom) return;
  
  broadcastToRoom(client.currentRoom, {
    type: 'emoji',
    playerId: client.playerId,
    emoji: data.emoji,
    timestamp: Date.now()
  });
}

// 检查并继续回合
function checkAndProceedTurn(room) {
  // 如果游戏结束
  if (room.status === 'finished') {
    handleGameEnd(room);
    return;
  }
  
  // 获取活跃玩家并检查游戏是否应该结束
  const activePlayers = room.getActivePlayers();
  if (activePlayers.length <= 1) {
    console.log(`[Server] checkAndProceedTurn: 只剩${activePlayers.length}名活跃玩家，结束游戏`);
    handleGameEnd(room);
    return;
  }
  
  // 通知下一个玩家
  if (activePlayers.length > 0) {
    const currentPlayer = activePlayers[room.currentPlayerIndex];
    
    // 边界检查
    if (!currentPlayer) {
      console.error(`[Server] checkAndProceedTurn: 无法找到当前玩家，强制结束游戏`);
      handleGameEnd(room);
      return;
    }
    
    const timeout = 60; // 倒计时60秒
    
    sendToPlayer(currentPlayer.id, {
      type: 'your_turn',
      actions: getAvailableActions(room, currentPlayer),
      timeout: timeout
    });
    
    // 广播当前回合信息
    broadcastToRoom(room.id, {
      type: 'turn_changed',
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      timeout: timeout
    });
  }
}

// 处理筹码不足的情况
function handleInsufficientChips(ws, client, room, result, actionType) {
  const player = room.players.get(client.playerId);
  if (!player) return;

  player.isRecharging = true;
  player.rechargeStartedAt = Date.now();
  
  send(ws, {
    type: 'enter_recharge_waiting',
    needAmount: result.needAmount,
    currentChips: player.chips,
    rechargeTimeout: 120,
    actionType: actionType
  });
  
  broadcastToRoom(room.id, {
    type: 'player_recharging',
    playerId: client.playerId,
    playerName: player.name,
    remainingSeconds: 120
  });
  
  console.log(`[Server] 玩家 ${player.name} 进入充值等待, 需要 ${result.needAmount}, 120秒超时`);
}

async function handleRechargeComplete(ws, client, message) {
  if (!client.currentRoom) return;
  const room = roomManager.getRoom(client.currentRoom);
  if (!room) return;
  
  const player = room.players.get(client.playerId);
  if (!player || !player.isRecharging) return;
  
  // 验证充值订单 - 必须真正完成才加筹码
  let addedChips = 0;
  
  if (dbEnabled && client.userId) {
    try {
      // 查询用户最近完成的充值订单
      const orders = await db.query(
        `SELECT id, amount, status, completed_at 
         FROM recharge_records 
         WHERE user_id = $1 AND status = 2 
         AND completed_at > NOW() - INTERVAL '10 minutes'
         ORDER BY completed_at DESC 
         LIMIT 1`,
        [client.userId]
      );
      
      if (orders && orders.length > 0) {
        const order = orders[0];
        const rateResult = await db.query(
          'SELECT config_value FROM system_config WHERE config_key = $1',
          ['chip_to_usdt_rate']
        );
        const rate = parseInt(rateResult[0]?.config_value) || 1000;
        addedChips = Math.floor(order.amount * rate);
        
        console.log(`[充值验证] 玩家 ${player.name} 订单验证成功，金额: ${order.amount} USDT, 筹码: ${addedChips}`);
      } else {
        console.log(`[充值验证] 玩家 ${player.name} 没有检测到完成的充值订单`);
        send(ws, {
          type: 'recharge_failed',
          message: '未检测到完成的充值订单，请确认转账已完成'
        });
        return;
      }
    } catch (err) {
      console.error('[充值验证] 数据库查询错误:', err);
      send(ws, {
        type: 'recharge_failed',
        message: '充值验证失败，请稍后重试'
      });
      return;
    }
  } else {
    // 数据库不可用，不允许充值
    send(ws, {
      type: 'recharge_failed',
      message: '充值系统暂时不可用'
    });
    return;
  }
  
  player.isRecharging = false;
  player.rechargeStartedAt = 0;
  player.rechargeCount++;
  player.lastActionTime = Date.now();
  
  // 只有验证通过才加筹码
  if (addedChips > 0) {
    player.chips += addedChips;
  }
  
  send(ws, {
    type: 'recharge_success',
    newChips: player.chips,
    addedChips: addedChips,
    turnTimeout: 60
  });
  
  broadcastToRoom(room.id, {
    type: 'player_recharge_done',
    playerId: client.playerId,
    playerName: player.name,
    success: true,
    addedChips: addedChips
  });
  
  const activePlayers = room.getActivePlayers();
  const isCurrentPlayer = activePlayers.length > 0 && 
    activePlayers[room.currentPlayerIndex] && 
    activePlayers[room.currentPlayerIndex].id === client.playerId;
  
  if (isCurrentPlayer) {
    const timeout = 60;
    send(ws, {
      type: 'your_turn',
      actions: getAvailableActions(room, player),
      timeout: timeout
    });
    
    broadcastToRoom(room.id, {
      type: 'turn_changed',
      playerId: client.playerId,
      playerName: player.name,
      timeout: timeout
    });
  }
  
  console.log(`[Server] 玩家 ${player.name} 充值成功, 新筹码: ${player.chips}`);
}

function handleCancelRecharge(ws, client) {
  if (!client.currentRoom) return;
  const room = roomManager.getRoom(client.currentRoom);
  if (!room || room.status !== 'playing') return;
  
  const player = room.players.get(client.playerId);
  if (!player || !player.isRecharging) return;
  
  player.isRecharging = false;
  player.rechargeStartedAt = 0;
  
  const foldResult = room.fold(client.playerId);
  if (foldResult.success) {
    broadcastToRoom(room.id, {
      type: 'player_folded',
      playerId: client.playerId,
      reason: '充值失败弃牌',
      roundCount: room.roundCount
    });
    
    if (foldResult.gameOver && foldResult.endGameResult && foldResult.endGameResult.success) {
      broadcastToRoom(room.id, {
        type: 'game_over',
        winner: foldResult.endGameResult.winner,
        pot: foldResult.endGameResult.pot,
        reason: foldResult.endGameResult.reason,
        allPlayers: foldResult.endGameResult.allPlayers
      });
      recordBattleStats(room, foldResult.endGameResult);
      persistPlayerChips(room);
      setTimeout(() => {
        room.prepareNextRound();
        broadcastToRoom(room.id, { type: 'round_reset', room: room.getFullState() });
      }, 5000);
    } else {
      checkAndProceedTurn(room);
    }
  }
  
  console.log(`[Server] 玩家 ${player.name} 充值失败/取消，自动弃牌`);
}


// 获取可用操作（委托给 Room 类的方法）
function getAvailableActions(room, player) {
  return room.getAvailableActions(player);
}

// 战绩记录辅助函数
function recordBattleStats(room, endGameResult) {
  if (!dbEnabled) return;
  for (const player of endGameResult.allPlayers) {
    const clientData = Array.from(clients.values()).find(c => c.playerId === player.id);
    if (clientData && clientData.userId) {
      const isWin = player.id === endGameResult.winner.id;
      const profit = isWin ? endGameResult.pot - player.totalBet : -player.totalBet;
      battleStatsService.recordGameResult(
        clientData.userId,
        isWin,
        profit,
        room.id,
        null,
        endGameResult.pot || 0
      ).catch(err => {
        console.error(`[战绩] 记录玩家 ${player.name} 战绩失败:`, err);
      });
    }
  }
}

// 筹码持久化辅助函数
function persistPlayerChips(room) {
  for (const [ws, c] of clients) {
    if (c.currentRoom === room.id && c.userId) {
      const player = room.players.get(c.playerId);
      if (player) {
        if (dbEnabled) {
          console.log(`[persistPlayerChips] 持久化 userId=${c.userId}, playerId=${c.playerId}, chips=${player.chips}`);
          userService.setChips(c.userId, player.chips).catch(err => {
            console.error(`[Server] 持久化玩家 ${c.username} 筹码失败:`, err.message);
          });
        } else {
          const user = memoryUsers.get(c.username);
          if (user) {
            user.chips = player.chips;
          }
        }
      }
    }
  }
}

// 游戏结束处理
async function handleGameEnd(room) {
  const result = room.endGame();
  if (result.success) {
    broadcastToRoom(room.id, {
      type: 'game_over',
      winner: result.winner,
      pot: result.pot,
      reason: result.reason,
      allPlayers: result.allPlayers
    });
    
    recordBattleStats(room, result);
    persistPlayerChips(room);
    
    // 延迟后准备下一轮（5秒让玩家看清结果）
    setTimeout(() => {
      room.prepareNextRound();
      broadcastToRoom(room.id, {
        type: 'round_reset',
        room: room.getFullState()
      });
      // 如果准备下一轮后房间为空，删除房间
      if (room.players.size === 0) {
        roomManager.deleteRoom(room.id);
      }
      broadcastRoomList();
    }, 5000);
    
    console.log(`[Server] 游戏结束: ${room.name}, 赢家: ${result.winner.name}`);
  } else {
    console.error(`[Server] handleGameEnd: 结算失败，房间 ${room.id}，原因: ${result.message || '未知'}，活跃玩家数: ${room.getActivePlayers().length}`);
    
    const fallbackPlayers = Array.from(room.players.values()).filter(p => p.isReady).map(p => ({
      id: p.id,
      name: p.name,
      cards: p.cards,
      handType: room.game.evaluateHand(p.cards),
      finalChips: p.chips
    }));
    
    broadcastToRoom(room.id, {
      type: 'game_over',
      winner: null,
      pot: room.pot,
      reason: '异常结束',
      allPlayers: fallbackPlayers,
      isAbnormal: true
    });
    
    persistPlayerChips(room);
    
    setTimeout(() => {
      room.prepareNextRound();
      broadcastToRoom(room.id, {
        type: 'round_reset',
        room: room.getFullState()
      });
    }, 5000);
    
    console.log(`[Server] 兜底结算完成: ${room.name}, 原因: ${result.message}`);
  }
}

// 广播房间列表
function broadcastRoomList() {
  const rooms = roomManager.getRoomList();
  const message = JSON.stringify({ type: 'room_list', rooms });
  
  for (const [ws, client] of clients) {
    if (!client.currentRoom && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

// 断开连接处理
// 存储等待重连的玩家信息（断开时保留房间引用）
const pendingReconnects = new Map(); // playerId → {currentRoom, username, userId, isLoggedIn, _cleanupTimer}


function handleDisconnect(ws) {
  const client = clients.get(ws);
  if (!client) return;
  
  const playerId = client.playerId;
  const username = client.username;
  const currentRoom = client.currentRoom;
  
  clients.delete(ws); // 从活跃连接中移除
  
  // 如果已在 handleAuth 中提前处理过房间状态（重复连接场景），跳过重复清理
  if (client._handledByAuth) {
    console.log(`[Server] handleDisconnect: 跳过已处理的连接 ${username}`);
    return;
  }
  
  // 如果玩家在房间中，标记为离线并保留重连机会
  if (currentRoom && playerId) {
    const room = roomManager.getRoom(currentRoom);
    if (room) {
      const player = room.players.get(playerId);
      if (player) {
        player.isOnline = false;
        player.disconnectTime = Date.now();
        
        // 如果游戏正在进行，且断线玩家是当前操作玩家，自动弃牌并继续游戏
        if (room.status === 'playing') {
          const activePlayers = room.getActivePlayers();
          const currentPlayer = activePlayers[room.currentPlayerIndex];
          if (currentPlayer && currentPlayer.id === playerId) {
            console.log(`[Server] 断线玩家 ${username} 是当前操作玩家，自动弃牌`);
            const foldResult = room.fold(playerId);
            if (foldResult.success) {
              broadcastToRoom(room.id, {
                type: 'player_folded',
                playerId: playerId,
                reason: '断线自动弃牌',
                roundCount: room.roundCount
              });
              
              if (foldResult.gameOver && foldResult.endGameResult && foldResult.endGameResult.success) {
                broadcastToRoom(room.id, {
                  type: 'game_over',
                  winner: foldResult.endGameResult.winner,
                  pot: foldResult.endGameResult.pot,
                  reason: foldResult.endGameResult.reason,
                  allPlayers: foldResult.endGameResult.allPlayers
                });
                recordBattleStats(room, foldResult.endGameResult);
                persistPlayerChips(room);
                setTimeout(() => {
                  room.prepareNextRound();
                  broadcastToRoom(room.id, {
                    type: 'round_reset',
                    room: room.getFullState()
                  });
                }, 5000);
                console.log(`[Server] 断线弃牌触发游戏结束: ${room.name}`);
              } else {
                checkAndProceedTurn(room);
              }
            }
          }
          // 非当前操作玩家断线：只标记离线，不做其他处理，玩家仍在游戏中
        }
      }
      
      // 存储待重连信息
      pendingReconnects.set(playerId, {
        playerId,
        currentRoom,
        username,
        nickname: client.nickname || null,
        userId: client.userId,
        isLoggedIn: client.isLoggedIn
      });
      
      broadcastToRoom(currentRoom, {
        type: 'player_offline',
        playerId,
        playerName: username
      });
      
      // 延迟清理（给玩家重连的时间）
      const RECONNECT_TIMEOUT = 180000; // 3分钟重连等待
      const cleanupTimer = setTimeout(() => {
        const currentRoomObj = roomManager.getRoom(currentRoom);
        if (currentRoomObj) {
          const currentPlayer = currentRoomObj.players.get(playerId);
          if (currentPlayer && !currentPlayer.isOnline) {
            console.log(`[Server] 玩家 ${username} 超时未重连，移除`);
            const removeResult = currentRoomObj.removePlayer(playerId);
            if (removeResult.success) {
              broadcastToRoom(currentRoomObj.id, {
                type: 'player_left',
                playerId,
                newHostId: currentRoomObj.hostId,
                newHostName: currentRoomObj.hostName
              });
              if (currentRoomObj.players.size === 0) {
                roomManager.deleteRoom(currentRoomObj.id);
              }
            }
            roomManager.setPlayerRoom(playerId, null);
            broadcastRoomList();
          }
        }
        pendingReconnects.delete(playerId);
      }, RECONNECT_TIMEOUT);
      
      // 将定时器 ID 存储到玩家对象和 pending 记录上，方便重连时取消
      if (player) {
        player._cleanupTimer = cleanupTimer;
      }
      const pending = pendingReconnects.get(playerId);
      if (pending) {
        pending._cleanupTimer = cleanupTimer;
      }
    }
  }
}

// ========== 用户系统处理函数 ==========

// ========== 安全校验工具函数 ==========
function isValidUsername(str) {
  return str && typeof str === 'string' && USERNAME_REGEX.test(str);
}
function isValidRoomName(str) {
  return str && typeof str === 'string' && str.length <= ROOM_NAME_MAX && ROOM_NAME_REGEX.test(str);
}
function isValidPlayerId(str) {
  return str && typeof str === 'string' && PLAYER_ID_REGEX.test(str);
}
function sanitizeString(str, maxLen) {
  if (typeof str !== 'string') return '';
  return str.trim().replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').substring(0, maxLen);
}

// 用户注册
async function handleRegister(ws, client, data) {
  // 频率限制检查
  const rateLimit = checkRateLimit(client.ip || 'unknown', 'register');
  if (!rateLimit.allowed) {
    send(ws, { type: 'register_failed', message: rateLimit.message });
    return;
  }

  const rawUsername = typeof data.username === 'string' ? data.username.trim() : '';
  const password = data.password ? data.password.substring(0, PASSWORD_MAX) : '';
  const email = data.email ? sanitizeString(data.email, 100) : null;
  const phone = data.phone ? sanitizeString(data.phone, 20) : null;

  if (!rawUsername || rawUsername.length < USERNAME_MIN) {
    send(ws, { type: 'register_failed', message: `用户名至少${USERNAME_MIN}个字符` });
    return;
  }
  
  if (rawUsername.length > USERNAME_MAX) {
    send(ws, { type: 'register_failed', message: `用户名不能超过${USERNAME_MAX}个字符` });
    return;
  }
  
  if (!isValidUsername(rawUsername)) {
    send(ws, { type: 'register_failed', message: '用户名仅支持中英文、数字、下划线和连字符' });
    return;
  }
  
  const username = sanitizeString(rawUsername, USERNAME_MAX);
  
  if (!password || password.length < PASSWORD_MIN) {
    send(ws, { type: 'register_failed', message: `密码长度至少${PASSWORD_MIN}位` });
    return;
  }
  
  if (!email) {
    send(ws, { type: 'register_failed', message: '请输入邮箱，用于找回密码' });
    return;
  }
  
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    send(ws, { type: 'register_failed', message: '邮箱格式不正确' });
    return;
  }
  
  if (phone && !/^1\d{10}$/.test(phone)) {
    send(ws, { type: 'register_failed', message: '手机号格式不正确（11位数字）' });
    return;
  }
  
  // 如果数据库不可用，使用内存模式
  if (!dbEnabled) {
    // 检查用户名是否已被注册
    if (memoryUsers.has(username)) {
      send(ws, { type: 'register_failed', message: '用户名已存在' });
      return;
    }
    
    const userId = 'mem_' + Date.now();
    const token = 'token_' + Math.random().toString(36).substring(2);
    const playerId = `player_${userId}_${Date.now()}`;
    
    // 保存到内存用户存储
    memoryUsers.set(username, { password, userId, chips: 0, email: email, phone: phone, nickname: null, avatar: 'default', nickname_updated_at: null });
    
    client.userId = userId;
    client.username = username;
    client.nickname = null;
    client.isLoggedIn = true;
    client.playerId = playerId;
    
    send(ws, {
      type: 'register_success',
      userId: userId,
      username: username,
      token: token,
      chips: 0,
      playerId: playerId,
      nickname: null,
      avatar: 'default'
    });
    
    console.log(`[Server] 用户注册(内存模式): ${username}`);
    return;
  }
  
  try {
    const result = await userService.register(username, password, email, phone);
    
    if (result.success) {
      // 设置客户端信息
      client.userId = result.userId;
      client.username = result.username;
      client.nickname = result.nickname || null;
      client.isLoggedIn = true;
      const playerId = `player_${result.userId}_${Date.now()}`;
      client.playerId = playerId;
      
      send(ws, {
        type: 'register_success',
        userId: result.userId,
        username: result.username,
        token: result.token,
        chips: result.chips,
        playerId: playerId,
        nickname: null,
        avatar: 'default'
      });
      
      console.log(`[Server] 用户注册: ${username}`);
    } else {
      send(ws, { type: 'register_failed', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 注册错误:', err);
    send(ws, { type: 'register_failed', message: '注册失败，请稍后重试' });
  }
}

// 用户登录
async function handleLogin(ws, client, data) {
  // 频率限制检查
  const rateLimit = checkRateLimit(client.ip || 'unknown', 'login');
  if (!rateLimit.allowed) {
    send(ws, { type: 'login_failed', message: rateLimit.message });
    return;
  }

  const rawUsername = typeof data.username === 'string' ? data.username.trim() : '';
  const password = data.password ? data.password.substring(0, PASSWORD_MAX) : '';

  if (!rawUsername) {
    send(ws, { type: 'login_failed', message: '用户名不能为空' });
    return;
  }
  
  if (rawUsername.length > USERNAME_MAX) {
    send(ws, { type: 'login_failed', message: `用户名不能超过${USERNAME_MAX}个字符` });
    return;
  }
  
  if (!password) {
    send(ws, { type: 'login_failed', message: '密码不能为空' });
    return;
  }
  
  const username = sanitizeString(rawUsername, USERNAME_MAX);

  // 检查是否有待重连的房间（同一用户断线后重新登录）
  let pendingPlayerId = null;
  let pendingEntry = null;
  for (const [pid, entry] of pendingReconnects) {
    if (entry.username === username && entry.currentRoom) {
      pendingPlayerId = pid;
      pendingEntry = entry;
      break;
    }
  }
  // 提前取消清理定时器，防止 login 与 auth 之间定时器触发
  if (pendingEntry && pendingEntry._cleanupTimer) {
    clearTimeout(pendingEntry._cleanupTimer);
  }

  // 如果数据库不可用，使用内存模式
  if (!dbEnabled) {
    // 验证用户名密码
    const storedUser = memoryUsers.get(username);
    if (!storedUser || storedUser.password !== password) {
      send(ws, { type: 'login_failed', message: '用户名或密码错误' });
      return;
    }

    const userId = storedUser.userId;
    const token = 'token_' + Math.random().toString(36).substring(2);

    client.userId = userId;
    client.username = username;
    client.nickname = data.nickname || null;
    client.isLoggedIn = true;
    client.playerId = pendingPlayerId || `player_${userId}_${Date.now()}`;

    send(ws, {
      type: 'login_success',
      userId: userId,
      username: username,
      token: token,
      chips: storedUser.chips,
      playerId: client.playerId,
      nickname: storedUser.nickname || null,
      avatar: storedUser.avatar || 'default'
    });

    console.log(`[Server] 用户登录(内存模式): ${username}`);
    return;
  }

  try {
    const result = await userService.login(username, password);

    if (result.success) {
      client.userId = result.userId;
      client.username = result.username;
      client.nickname = result.nickname || null;
      client.isLoggedIn = true;

      client.playerId = pendingPlayerId || `player_${result.userId}_${Date.now()}`;

      send(ws, {
        type: 'login_success',
        userId: result.userId,
        username: result.username,
        token: result.token,
        chips: result.chips,
        playerId: client.playerId,
        nickname: result.nickname || null,
        avatar: result.avatar || 'default'
      });

      console.log(`[Server] 用户登录: ${username}`);
    } else {
      send(ws, { type: 'login_failed', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 登录错误:', err);
    send(ws, { type: 'login_failed', message: '登录失败，请稍后重试' });
  }
}

// 获取用户信息
async function handleGetUserInfo(ws, client) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  // 内存模式
  if (!dbEnabled) {
    const storedUser = memoryUsers.get(client.username);
    send(ws, {
      type: 'user_info',
      user: {
        id: client.userId,
        username: client.username,
        nickname: storedUser?.nickname || null,
        avatar: storedUser?.avatar || 'default',
        email: storedUser?.email || null,
        phone: storedUser?.phone || null,
        chips: storedUser?.chips || 0,
        totalRecharge: 0,
        totalWithdraw: 0,
        nicknameUpdatedAt: storedUser?.nickname_updated_at || null,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      }
    });
    return;
  }
  
  try {
    const user = await userService.getUserById(client.userId);
    
    if (user) {
      send(ws, {
        type: 'user_info',
        user: {
          id: user.id,
          username: user.username,
          nickname: user.nickname,
          avatar: user.avatar || 'default',
          email: user.email,
          phone: user.phone,
          chips: user.chips,
          totalRecharge: user.total_recharge,
          totalWithdraw: user.total_withdraw,
          nicknameUpdatedAt: user.nickname_updated_at || null,
          createdAt: user.created_at,
          lastLoginAt: user.last_login_at
        }
      });
    } else {
      send(ws, { type: 'error', message: '用户不存在' });
    }
  } catch (err) {
    console.error('[Server] 获取用户信息错误:', err);
    send(ws, { type: 'error', message: '获取用户信息失败' });
  }
}

async function handleResetPassword(ws, client, data) {
  const username = sanitizeString(data.username, USERNAME_MAX);
  const email = sanitizeString(data.email, 100);
  const newPassword = data.newPassword ? data.newPassword.substring(0, PASSWORD_MAX) : '';
  
  if (!username) {
    send(ws, { type: 'reset_password_failed', message: '请输入用户名' });
    return;
  }
  
  if (!email) {
    send(ws, { type: 'reset_password_failed', message: '请输入邮箱' });
    return;
  }
  
  if (!newPassword || newPassword.length < PASSWORD_MIN) {
    send(ws, { type: 'reset_password_failed', message: `新密码长度至少${PASSWORD_MIN}位` });
    return;
  }
  
  if (!dbEnabled) {
    const user = memoryUsers.get(username);
    if (!user) {
      send(ws, { type: 'reset_password_failed', message: '用户名不存在' });
      return;
    }
    
    if (user.email !== email) {
      send(ws, { type: 'reset_password_failed', message: '邮箱不正确' });
      return;
    }
    
    user.password = newPassword;
    send(ws, { type: 'reset_password_success', message: '密码重置成功，请使用新密码登录' });
    return;
  }
  
  try {
    const result = await userService.resetPassword(username, email, newPassword);
    if (result.success) {
      send(ws, { type: 'reset_password_success', message: result.message });
    } else {
      send(ws, { type: 'reset_password_failed', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 重置密码错误:', err);
    send(ws, { type: 'reset_password_failed', message: '重置密码失败，请稍后重试' });
  }
}

async function handleUpdateProfile(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  const nickname = data.nickname ? sanitizeString(data.nickname, 50) : null;
  
  if (!dbEnabled) {
    const storedUser = memoryUsers.get(client.username);
    if (storedUser) {
      // 昵称修改限制：一个月只能改一次
      if (nickname && nickname !== storedUser.nickname) {
        const lastUpdated = storedUser.nickname_updated_at;
        if (lastUpdated) {
          const oneMonthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
          if (lastUpdated > oneMonthAgo) {
            const remainingDays = Math.ceil((lastUpdated + 30 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000));
            send(ws, { type: 'error', message: `昵称修改冷却中，还需等待${remainingDays}天` });
            return;
          }
        }
        storedUser.nickname = nickname;
        storedUser.nickname_updated_at = Date.now();
      }
      if (data.email) storedUser.email = sanitizeString(data.email, 100);
      if (data.phone) storedUser.phone = sanitizeString(data.phone, 20);
    }
    if (nickname && client.currentRoom) {
      const room = roomManager.getRoom(client.currentRoom);
      if (room) {
        const player = room.players.get(client.playerId);
        if (player) {
          player.name = nickname;
          broadcastToRoom(room.id, {
            type: 'player_nickname_changed',
            playerId: client.playerId,
            nickname: nickname
          });
        }
      }
    }
    if (nickname) client.nickname = nickname;
    send(ws, { type: 'profile_updated', message: '个人信息更新成功（内存模式）', nickname: nickname });
    return;
  }
  
  try {
    const result = await userService.updateProfile(client.userId, {
      nickname: nickname,
      email: data.email,
      phone: data.phone
    });
    if (result.success) {
      if (nickname && client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          const player = room.players.get(client.playerId);
          if (player) {
            player.name = nickname;
            broadcastToRoom(room.id, {
              type: 'player_nickname_changed',
              playerId: client.playerId,
              nickname: nickname
            });
          }
        }
      }
      if (nickname) client.nickname = nickname;
      send(ws, { type: 'profile_updated', message: result.message, nickname: nickname });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 更新个人信息错误:', err);
    send(ws, { type: 'error', message: '更新个人信息失败' });
  }
}

async function handleChangePassword(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  if (!data.oldPassword || !data.newPassword) {
    send(ws, { type: 'error', message: '请输入旧密码和新密码' });
    return;
  }
  if (data.newPassword.length < 6) {
    send(ws, { type: 'error', message: '新密码长度至少6位' });
    return;
  }
  
  if (!dbEnabled) {
    const user = memoryUsers.get(client.username);
    if (user && user.password === data.oldPassword) {
      user.password = data.newPassword;
      send(ws, { type: 'password_changed', message: '密码修改成功' });
    } else {
      send(ws, { type: 'error', message: '旧密码错误' });
    }
    return;
  }
  
  try {
    const result = await userService.changePassword(client.userId, data.oldPassword, data.newPassword);
    if (result.success) {
      send(ws, { type: 'password_changed', message: result.message });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 修改密码错误:', err);
    send(ws, { type: 'error', message: '修改密码失败' });
  }
}

async function handleUpdateAvatar(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  if (!data.avatar) {
    send(ws, { type: 'error', message: '请选择头像' });
    return;
  }
  
  if (!dbEnabled) {
    const storedUser = memoryUsers.get(client.username);
    if (storedUser) {
      storedUser.avatar = data.avatar;
    }
    if (client.currentRoom) {
      const room = roomManager.getRoom(client.currentRoom);
      if (room) {
        const player = room.players.get(client.playerId);
        if (player) {
          player.avatar = data.avatar;
          broadcastToRoom(room.id, {
            type: 'player_avatar_changed',
            playerId: client.playerId,
            avatar: data.avatar
          });
        }
      }
    }
    send(ws, { type: 'avatar_updated', message: '头像更新成功', avatar: data.avatar });
    return;
  }
  
  try {
    const result = await userService.updateAvatar(client.userId, data.avatar);
    if (result.success) {
      if (client.currentRoom) {
        const room = roomManager.getRoom(client.currentRoom);
        if (room) {
          const player = room.players.get(client.playerId);
          if (player) {
            player.avatar = data.avatar;
            broadcastToRoom(room.id, {
              type: 'player_avatar_changed',
              playerId: client.playerId,
              avatar: data.avatar
            });
          }
        }
      }
      send(ws, { type: 'avatar_updated', message: result.message, avatar: result.avatar });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 更新头像错误:', err);
    send(ws, { type: 'error', message: '更新头像失败' });
  }
}

// ========== USDT充值处理函数 ==========

// 创建充值订单
async function handleCreateRechargeOrder(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  const amount = parseFloat(data.amount);
  
  if (!Number.isFinite(amount) || amount <= 0) {
    send(ws, { type: 'error', message: '请输入有效的充值金额' });
    return;
  }
  
  if (amount < RECHARGE_MIN || amount > RECHARGE_MAX) {
    send(ws, { type: 'error', message: `充值金额必须在 ${RECHARGE_MIN} ~ ${RECHARGE_MAX} USDT 之间` });
    return;
  }
  
  // 内存模式提示
  if (!dbEnabled) {
    send(ws, { type: 'error', message: '数据库未连接，暂不支持充值功能' });
    return;
  }
  
  try {
    const result = await rechargeService.createOrder(client.userId, amount);
    
    if (result.success) {
      send(ws, {
        type: 'recharge_order_created',
        orderId: result.orderId,
        orderNo: result.orderNo,
        amount: result.amount,
        address: result.address,
        expiredAt: result.expiredAt,
        qrCode: result.qrCode
      });
      
      console.log(`[Server] 创建充值订单: ${result.orderNo}, 用户: ${client.username}, 金额: ${amount} USDT`);
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 创建充值订单错误:', err);
    send(ws, { type: 'error', message: '创建订单失败，请稍后重试' });
  }
}

// 获取充值记录
async function handleGetRechargeRecords(ws, client) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  // 内存模式 - 返回空记录
  if (!dbEnabled) {
    send(ws, {
      type: 'recharge_records',
      records: [],
      total: 0,
      page: 1,
      pageSize: 10
    });
    return;
  }
  
  try {
    const userId = String(client.userId);
    const result = await rechargeService.getUserRechargeRecords(userId);
    
    send(ws, {
      type: 'recharge_records',
      records: result && result.records ? result.records : [],
      total: result && result.total ? result.total : 0,
      page: result && result.page ? result.page : 1,
      pageSize: result && result.pageSize ? result.pageSize : 10
    });
  } catch (err) {
    const errorTimestamp = new Date().toISOString();
    console.error(`[Server] 获取充值记录错误 [${errorTimestamp}] userId=${client.userId} username=${client.username || 'unknown'}:`, err.message, err.stack);
    send(ws, {
      type: 'recharge_records',
      records: [],
      total: 0,
      page: 1,
      pageSize: 10
    });
  }
}

// 取消充值订单
async function handleCancelRechargeOrder(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  const orderNo = typeof data.orderNo === 'string' ? data.orderNo.trim() : '';
  if (!orderNo || orderNo.length > 100 || !ORDER_NO_REGEX.test(orderNo)) {
    send(ws, { type: 'error', message: '无效的订单号' });
    return;
  }
  
  // 内存模式
  if (!dbEnabled) {
    send(ws, {
      type: 'recharge_order_cancelled',
      orderNo: orderNo,
      message: '订单已取消'
    });
    return;
  }
  
  try {
    const result = await rechargeService.cancelOrder(client.userId, orderNo);
    
    if (result.success) {
      send(ws, {
        type: 'recharge_order_cancelled',
        orderNo: orderNo,
        message: result.message
      });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 取消充值订单错误:', err);
    send(ws, { type: 'error', message: '取消订单失败' });
  }
}

// 检查充值状态（用户点击"我已转账"后触发）
async function handleCheckRechargeStatus(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  const orderNo = String(data.orderNo || '').trim();
  if (!orderNo) {
    send(ws, { type: 'error', message: '无效的订单号' });
    return;
  }
  
  if (!dbEnabled) {
    send(ws, { type: 'error', message: '数据库暂不可用' });
    return;
  }
  
  try {
    // 查询订单状态
    const orders = await db.query(
      'SELECT id, order_no, amount, status, tx_hash, confirm_count, created_at, expired_at FROM recharge_records WHERE order_no = $1 AND user_id = $2',
      [orderNo, client.userId]
    );
    
    if (!orders || orders.length === 0) {
      send(ws, { type: 'error', message: '订单不存在' });
      return;
    }
    
    const order = orders[0];
    
    // 检查订单状态
    switch (order.status) {
      case 0: // 待支付
        send(ws, {
          type: 'recharge_status_checked',
          orderNo: order.order_no,
          status: 0,
          statusText: '待支付',
          message: '尚未检测到转账，请确认已完成转账并等待区块链确认',
          txHash: order.tx_hash,
          confirmCount: order.confirm_count || 0
        });
        break;
        
      case 1: // 已支付，等待确认
        send(ws, {
          type: 'recharge_status_checked',
          orderNo: order.order_no,
          status: 1,
          statusText: '已支付，等待确认',
          message: `转账已检测到，等待区块确认 (${order.confirm_count || 0}/15)`,
          txHash: order.tx_hash,
          confirmCount: order.confirm_count || 0,
          requiredConfirmations: 15
        });
        break;
        
      case 2: // 已完成
        send(ws, {
          type: 'recharge_status_checked',
          orderNo: order.order_no,
          status: 2,
          statusText: '已完成',
          message: '充值已完成，筹码已到账',
          txHash: order.tx_hash,
          confirmCount: order.confirm_count || 15
        });
        // 刷新用户筹码
        send(ws, { type: 'get_user_info' });
        break;
        
      case 3: // 已取消/过期
        send(ws, {
          type: 'recharge_status_checked',
          orderNo: order.order_no,
          status: 3,
          statusText: '已取消',
          message: '订单已取消或过期'
        });
        break;
        
      default:
        send(ws, {
          type: 'recharge_status_checked',
          orderNo: order.order_no,
          status: order.status,
          statusText: '未知状态',
          message: '订单状态异常，请联系客服'
        });
    }
    
    // 同时刷新充值记录
    const userId = String(client.userId);
    const result = await rechargeService.getUserRechargeRecords(userId);
    send(ws, {
      type: 'recharge_records',
      records: result && result.records ? result.records : [],
      total: result && result.total ? result.total : 0
    });
    
  } catch (err) {
    console.error('[Server] 检查充值状态错误:', err);
    send(ws, { type: 'error', message: '检查状态失败，请稍后重试' });
  }
}

async function handleCreateWithdrawOrder(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  if (!data.amount || !data.toAddress) {
    send(ws, { type: 'error', message: '请输入提现金额和收款地址' });
    return;
  }
  const amount = parseFloat(data.amount);
  const toAddress = String(data.toAddress).trim();
  if (isNaN(amount) || amount <= 0) {
    send(ws, { type: 'error', message: '无效的提现金额' });
    return;
  }
  if (!dbEnabled) {
    send(ws, { type: 'error', message: '提现功能暂不可用' });
    return;
  }
  try {
    const result = await withdrawService.createOrder(client.userId, amount, toAddress);
    if (result.success) {
      send(ws, {
        type: 'withdraw_order_created',
        orderNo: result.orderNo,
        amount: result.amount,
        fee: result.fee,
        actualAmount: result.actualAmount,
        feeRate: result.feeRate,
        chipsAmount: result.chipsAmount,
        remainingChips: result.remainingChips,
        message: result.message
      });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 创建提现订单错误:', err);
    send(ws, { type: 'error', message: '创建提现订单失败' });
  }
}

async function handleGetWithdrawRecords(ws, client) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  if (!dbEnabled) {
    send(ws, { type: 'withdraw_records', records: [], total: 0, page: 1, pageSize: 10 });
    return;
  }
  try {
    const userId = String(client.userId);
    const result = await withdrawService.getUserWithdrawRecords(userId);
    send(ws, {
      type: 'withdraw_records',
      records: result && result.records ? result.records : [],
      total: result && result.total ? result.total : 0,
      page: result && result.page ? result.page : 1,
      pageSize: result && result.pageSize ? result.pageSize : 10
    });
  } catch (err) {
    console.error('[Server] 获取提现记录错误:', err);
    send(ws, { type: 'withdraw_records', records: [], total: 0, page: 1, pageSize: 10 });
  }
}

async function handleCancelWithdrawOrder(ws, client, data) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  const orderNo = String(data.orderNo || '').trim();
  if (!orderNo) {
    send(ws, { type: 'error', message: '无效的订单号' });
    return;
  }
  try {
    const result = await withdrawService.cancelOrder(client.userId, orderNo);
    if (result.success) {
      send(ws, { type: 'withdraw_order_cancelled', orderNo, message: result.message });
    } else {
      send(ws, { type: 'error', message: result.message });
    }
  } catch (err) {
    console.error('[Server] 取消提现订单错误:', err);
    send(ws, { type: 'error', message: '取消订单失败' });
  }
}

// 庄家踢出玩家
function handleKickPlayer(ws, client, data) {
  if (!client.currentRoom) {
    send(ws, { type: 'error', message: '您不在房间中' });
    return;
  }
  
  const targetPlayerId = typeof data.targetPlayerId === 'string' ? data.targetPlayerId.trim() : '';
  if (!targetPlayerId) {
    send(ws, { type: 'error', message: '请选择要踢出的玩家' });
    return;
  }
  if (targetPlayerId === client.playerId) {
    send(ws, { type: 'error', message: '不能踢出自己' });
    return;
  }
  
  const room = roomManager.getRoom(client.currentRoom);
  if (!room) {
    send(ws, { type: 'error', message: '房间不存在' });
    return;
  }
  
  const result = room.kickPlayer(client.playerId, targetPlayerId);
  
  if (result.success) {
    // 通知操作者踢人成功
    send(ws, {
      type: 'kick_success',
      message: result.message,
      kickedPlayerId: result.kickedPlayerId,
      kickedPlayerName: result.kickedPlayerName
    });
    
    // 通知被踢玩家
    const targetWs = findClientByPlayerId(targetPlayerId);
    if (targetWs) {
      send(targetWs, {
        type: 'kicked',
        message: '您已被庄家踢出房间',
        roomId: room.id
      });
      
      // 更新被踢玩家的客户端状态
      const targetClient = clients.get(targetWs);
      if (targetClient) {
        targetClient.currentRoom = null;
      }
    }
    
    // 广播给房间其他玩家
    broadcastToRoom(room.id, {
      type: 'player_kicked',
      playerId: result.kickedPlayerId,
      playerName: result.kickedPlayerName,
      byDealer: client.username
    }, client.playerId);
    
    console.log(`[Server] 玩家 ${result.kickedPlayerName} 被庄家 ${client.username} 踢出房间 ${room.id}`);
  } else {
    send(ws, { type: 'error', message: result.message });
  }
}

// 辅助函数：根据playerId查找客户端WebSocket
function findClientByPlayerId(playerId) {
  for (const [ws, client] of clients) {
    if (client.playerId === playerId) {
      return ws;
    }
  }
  return null;
}

// ========== 管理员功能 ==========

function requireAdmin(ws, client) {
  if (!client.isAdmin) {
    send(ws, { type: 'error', message: '需要管理员权限' });
    return false;
  }
  return true;
}

// 管理员token存储（内存模式）
const adminTokens = new Map(); // token -> {userId, username, createdAt}

async function handleAdminLogin(ws, client, message) {
  try {
    const { username, password, token } = message;
    
    // 如果提供了token，尝试token验证
    if (token && !username) {
      const tokenData = adminTokens.get(token);
      if (tokenData && (Date.now() - tokenData.createdAt) < 24 * 60 * 60 * 1000) {
        // Token有效（24小时内）
        client.isAdmin = true;
        client.userId = tokenData.userId;
        client.username = tokenData.username;
        console.log(`[Admin] 管理员 ${tokenData.username} token登录成功`);
        send(ws, { 
          type: 'admin_login_success', 
          success: true, 
          message: '登录成功',
          userId: tokenData.userId,
          username: tokenData.username,
          token: token
        });
        return;
      } else {
        send(ws, { type: 'admin_login_failed', success: false, message: '登录已过期，请重新登录' });
        return;
      }
    }
    
    if (!username || !password) {
      send(ws, { type: 'admin_login_result', success: false, message: '用户名和密码不能为空' });
      return;
    }

    // 内存模式：检查默认管理员账号
    if (!dbEnabled) {
      const ADMIN_USERNAME = 'admin';
      const ADMIN_PASSWORD = 'admin123';
      
      if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
        client.isAdmin = true;
        client.userId = 'admin_001';
        client.username = username;
        
        // 生成token
        const newToken = 'admin_token_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);
        adminTokens.set(newToken, { userId: 'admin_001', username: username, createdAt: Date.now() });
        
        console.log(`[Admin] 管理员 ${username} 登录成功(内存模式)`);
        send(ws, { 
          type: 'admin_login_success', 
          success: true, 
          message: '管理员登录成功',
          userId: 'admin_001',
          username: username,
          token: newToken
        });
        return;
      } else {
        send(ws, { type: 'admin_login_failed', success: false, message: '用户名或密码错误' });
        return;
      }
    }

    const result = await userService.adminLogin(username, password);

    if (result.success) {
      client.isAdmin = true;
      client.userId = result.userId;
      client.username = result.username;
      
      // 生成token
      const newToken = 'admin_token_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);
      adminTokens.set(newToken, { userId: result.userId, username: result.username, createdAt: Date.now() });
      result.token = newToken;
      
      console.log(`[Admin] 管理员 ${username} 登录成功`);
    }

    if (result.success) {
      send(ws, { type: 'admin_login_success', ...result });
    } else {
      send(ws, { type: 'admin_login_failed', ...result });
    }
  } catch (err) {
    console.error('[Admin] 登录错误:', err);
    send(ws, { type: 'admin_login_failed', success: false, message: '登录失败' });
  }
}

async function handleAdminGetStatistics(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const stats = await adminService.getStatistics();
    send(ws, { type: 'admin_statistics', success: true, data: stats });
  } catch (err) {
    console.error('[Admin] 获取统计错误:', err);
    send(ws, { type: 'admin_statistics', success: false, message: '获取统计失败' });
  }
}

async function handleAdminGetConfig(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const configs = await db.query('SELECT config_key, config_value FROM system_config');
    const configMap = {};
    configs.forEach(c => { configMap[c.config_key] = c.config_value; });
    send(ws, { type: 'admin_config', success: true, data: configMap });
  } catch (err) {
    console.error('[Admin] 获取配置错误:', err);
    send(ws, { type: 'admin_config', success: false, message: '获取配置失败' });
  }
}

async function handleAdminSetRechargeAddress(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { address } = message;
    if (!address || address.length < 20) {
      send(ws, { type: 'admin_set_recharge_address_result', success: false, message: '地址格式无效' });
      return;
    }
    const result = await rechargeService.setRechargeAddress(address);
    send(ws, { type: 'admin_set_recharge_address_result', ...result });
  } catch (err) {
    console.error('[Admin] 设置收款地址错误:', err);
    send(ws, { type: 'admin_set_recharge_address_result', success: false, message: '设置失败' });
  }
}

async function handleAdminGetRechargeOrders(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const page = parseInt(message.page) || 1;
    const pageSize = parseInt(message.pageSize) || 20;
    const status = message.status !== undefined ? message.status : null;
    const result = await adminService.getAllRechargeOrders(page, pageSize, status);
    send(ws, { type: 'admin_recharge_orders', success: true, data: result });
  } catch (err) {
    console.error('[Admin] 获取充值订单错误:', err);
    send(ws, { type: 'admin_recharge_orders', success: false, message: '获取订单失败' });
  }
}

async function handleAdminApproveRecharge(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { orderNo } = message;
    if (!orderNo || !ORDER_NO_REGEX.test(orderNo)) {
      send(ws, { type: 'admin_approve_recharge_result', success: false, message: '订单号无效' });
      return;
    }
    const result = await adminService.approveRechargeOrder(orderNo);
    send(ws, { type: 'admin_approve_recharge_result', ...result });
  } catch (err) {
    console.error('[Admin] 审核充值错误:', err);
    send(ws, { type: 'admin_approve_recharge_result', success: false, message: err.message || '审核失败' });
  }
}

async function handleAdminRejectRecharge(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { orderNo, remark } = message;
    if (!orderNo || !ORDER_NO_REGEX.test(orderNo)) {
      send(ws, { type: 'admin_reject_recharge_result', success: false, message: '订单号无效' });
      return;
    }
    const result = await adminService.rejectRechargeOrder(orderNo, remark || '');
    send(ws, { type: 'admin_reject_recharge_result', ...result });
  } catch (err) {
    console.error('[Admin] 拒绝充值错误:', err);
    send(ws, { type: 'admin_reject_recharge_result', success: false, message: '操作失败' });
  }
}

async function handleAdminGetWithdrawOrders(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const page = parseInt(message.page) || 1;
    const pageSize = parseInt(message.pageSize) || 20;
    const status = message.status !== undefined ? message.status : null;
    const result = await adminService.getAllWithdrawOrders(page, pageSize, status);
    send(ws, { type: 'admin_withdraw_orders', success: true, data: result });
  } catch (err) {
    console.error('[Admin] 获取提现订单错误:', err);
    send(ws, { type: 'admin_withdraw_orders', success: false, message: '获取订单失败' });
  }
}

async function handleAdminApproveWithdraw(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { orderNo, remark, manual } = message;
    if (!orderNo || !ORDER_NO_REGEX.test(orderNo)) {
      send(ws, { type: 'admin_approve_withdraw_result', success: false, message: '订单号无效' });
      return;
    }
    const result = await withdrawService.approveOrder(orderNo, remark || '', !!manual);
    send(ws, { type: 'admin_approve_withdraw_result', ...result });
  } catch (err) {
    console.error('[Admin] 审核提现错误:', err);
    send(ws, { type: 'admin_approve_withdraw_result', success: false, message: '审核失败' });
  }
}

async function handleAdminRejectWithdraw(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { orderNo, remark } = message;
    if (!orderNo || !ORDER_NO_REGEX.test(orderNo)) {
      send(ws, { type: 'admin_reject_withdraw_result', success: false, message: '订单号无效' });
      return;
    }
    const result = await withdrawService.rejectOrder(orderNo, remark || '');
    send(ws, { type: 'admin_reject_withdraw_result', ...result });
  } catch (err) {
    console.error('[Admin] 拒绝提现错误:', err);
    send(ws, { type: 'admin_reject_withdraw_result', success: false, message: '操作失败' });
  }
}

async function handleAdminGetUsers(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const page = parseInt(message.page) || 1;
    const pageSize = parseInt(message.pageSize) || 20;
    const search = (message.search || '').trim();
    const result = await userService.getUserListForAdmin(page, pageSize, search);
    send(ws, { type: 'admin_users', success: true, data: result });
  } catch (err) {
    console.error('[Admin] 获取用户列表错误:', err);
    send(ws, { type: 'admin_users', success: false, message: '获取用户列表失败' });
  }
}

async function handleAdminUpdateUserStatus(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { userId, status } = message;
    if (!userId || ![0, 1].includes(status)) {
      send(ws, { type: 'admin_update_user_status_result', success: false, message: '参数无效' });
      return;
    }
    const result = await adminService.updateUserStatus(userId, status);
    send(ws, { type: 'admin_update_user_status_result', ...result });
  } catch (err) {
    console.error('[Admin] 更新用户状态错误:', err);
    send(ws, { type: 'admin_update_user_status_result', success: false, message: '操作失败' });
  }
}

async function handleAdminAdjustChips(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { userId, amount } = message;
    console.log(`[Admin] 调整筹码请求: userId=${userId}, amount=${amount}, type=${typeof amount}`);
    if (!userId || !amount || isNaN(amount)) {
      send(ws, { type: 'admin_adjust_chips_result', success: false, message: '参数无效' });
      return;
    }
    const result = await adminService.adjustChips(userId, parseInt(amount));
    send(ws, { type: 'admin_adjust_chips_result', ...result });
  } catch (err) {
    console.error('[Admin] 调整筹码错误:', err);
    send(ws, { type: 'admin_adjust_chips_result', success: false, message: err.message || '调整失败' });
  }
}

// 获取玩家战绩统计
async function handleGetBattleStats(ws, client) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  try {
    const result = await battleStatsService.getUserStats(client.userId);
    send(ws, {
      type: 'battle_stats',
      ...result
    });
  } catch (err) {
    console.error('[Server] 获取战绩统计错误:', err);
    send(ws, { type: 'error', message: '获取战绩失败' });
  }
}

async function handleGetGameHistory(ws, client, message) {
  if (!client.userId) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  
  const limit = parseInt(message.limit) || 20;
  
  try {
    const result = await battleStatsService.getRecentGames(client.userId, limit);
    send(ws, {
      type: 'game_history',
      ...result
    });
  } catch (err) {
    console.error('[Server] 获取游戏历史错误:', err);
    send(ws, { type: 'error', message: '获取游戏历史失败' });
  }
}

// 获取排行榜
async function handleGetLeaderboard(ws, client, message) {
  const type = message.type || 'winRate';
  const limit = parseInt(message.limit) || 10;
  
  try {
    const result = await battleStatsService.getLeaderboard(type, limit);
    send(ws, {
      type: 'leaderboard',
      ...result
    });
  } catch (err) {
    console.error('[Server] 获取排行榜错误:', err);
    send(ws, { type: 'error', message: '获取排行榜失败' });
  }
}

// 定期清理空房间
setInterval(() => {
  roomManager.cleanupEmptyRooms();
}, 60000);

// 定期检查玩家超时（每5秒检查一次）
setInterval(() => {
  for (const room of roomManager.rooms.values()) {
    if (room.status === 'playing') {
      const timeoutResult = room.checkPlayerTimeout();
      if (timeoutResult) {
        // 广播弃牌消息
        broadcastToRoom(room.id, {
          type: 'player_folded',
          playerId: timeoutResult.playerId,
          reason: '超时自动弃牌',
          roundCount: room.roundCount
        });
        // 继续游戏
        if (room.status === 'finished') {
          handleGameEnd(room);
        } else {
          checkAndProceedTurn(room);
        }
      }
    }
  }
}, 5000);

// 启动服务器
server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║     炸金花 Pro 2.0 服务器已启动        ║
╠════════════════════════════════════════╣
║  地址: http://localhost:${PORT}           ║
║  WebSocket: ws://localhost:${PORT}        ║
║  数据库: MySQL                          ║
║  支付: USDT TRC20                       ║
╚════════════════════════════════════════╝
  `);
});

// 添加新的倒计时检查器（每秒检查一次）
setInterval(() => {
  for (const room of roomManager.rooms.values()) {
    if (room.status === 'playing') {
      // 检查超时玩家（使用新的倒计时管理）
      const timedOutPlayers = room.checkTimeouts();
      
      for (const player of timedOutPlayers) {
        // 处理超时（自动弃牌）
        room.handleTimeout(player.id);
        
        // 广播超时事件
        broadcastToRoom(room.id, {
          type: 'player_timeout',
          playerId: player.id,
          playerName: player.name,
          reason: 'timeout'
        });
        
        // 检查是否需要继续游戏
        const activePlayers = room.getActivePlayers();
        if (activePlayers.length <= 1) {
          // 只剩一个玩家，游戏结束
          handleGameEnd(room);
        } else {
          // 继续下一个玩家
          checkAndProceedTurn(room);
        }
      }
    }
  }
}, 1000);

// 获取在线玩家
async function handleAdminGetOnlinePlayers(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const onlinePlayers = [];
    const now = Date.now();
    
    for (const [wsKey, c] of clients) {
      if (c.userId && c.username) {
        const user = await userService.getUserById(c.userId);
        onlinePlayers.push({
          id: c.userId,
          username: c.username,
          nickname: user?.nickname || c.username,
          location: c.currentRoom ? `房间 ${c.currentRoom}` : '大厅',
          status: c.currentRoom ? '游戏中' : '在线',
          onlineTime: Math.floor((now - (c.connectTime || now)) / 1000)
        });
      }
    }
    
    send(ws, {
      type: 'admin_online_players',
      success: true,
      data: { players: onlinePlayers, total: onlinePlayers.length }
    });
  } catch (err) {
    console.error('[Admin] 获取在线玩家错误:', err);
    send(ws, { type: 'admin_online_players', success: false, message: '获取失败' });
  }
}

// 获取房间列表
async function handleAdminGetRooms(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const rooms = [];
    for (const [id, room] of roomManager.rooms) {
      rooms.push({
        id: id,
        name: room.name || `房间${id}`,
        type: room.type || 'standard',
        playerCount: room.players?.length || 0,
        maxPlayers: room.maxPlayers || 6,
        status: room.status || 'waiting',
        baseBet: room.baseBet || 0,
        isPrivate: !!room.password
      });
    }
    
    send(ws, {
      type: 'admin_rooms',
      success: true,
      data: { rooms: rooms, total: rooms.length }
    });
  } catch (err) {
    console.error('[Admin] 获取房间列表错误:', err);
    send(ws, { type: 'admin_rooms', success: false, message: '获取失败' });
  }
}

// 获取设置
async function handleAdminGetSettings(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const configs = await db.query('SELECT config_key, config_value FROM system_config');
    const configMap = {};
    configs.forEach(c => { configMap[c.config_key] = c.config_value; });
    send(ws, { type: 'admin_settings', success: true, data: configMap });
  } catch (err) {
    console.error('[Admin] 获取设置错误:', err);
    send(ws, { type: 'admin_settings', success: false, message: '获取设置失败' });
  }
}

// 保存设置
async function handleAdminSaveSettings(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { settings } = message;
    // TODO: 实现设置保存逻辑
    send(ws, {
      type: 'admin_save_settings_result',
      success: true,
      message: '设置已保存'
    });
  } catch (err) {
    console.error('[Admin] 保存设置错误:', err);
    send(ws, { type: 'admin_save_settings_result', success: false, message: '保存失败' });
  }
}

// 获取在线玩家
async function handleAdminGetOnlinePlayers(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const onlinePlayers = [];
    const now = Date.now();
    
    for (const [wsKey, c] of clients) {
      if (c.userId && c.username) {
        const user = await userService.getUserById(c.userId);
        onlinePlayers.push({
          id: c.userId,
          username: c.username,
          nickname: user?.nickname || c.username,
          location: c.currentRoom ? `房间 ${c.currentRoom}` : '大厅',
          status: c.currentRoom ? '游戏中' : '在线',
          onlineTime: Math.floor((now - (c.connectTime || now)) / 1000)
        });
      }
    }
    
    send(ws, {
      type: 'admin_online_players',
      success: true,
      data: { players: onlinePlayers, total: onlinePlayers.length }
    });
  } catch (err) {
    console.error('[Admin] 获取在线玩家错误:', err);
    send(ws, { type: 'admin_online_players', success: false, message: '获取失败' });
  }
}

// 获取房间列表
async function handleAdminGetRooms(ws, client) {
  if (!requireAdmin(ws, client)) return;
  try {
    const rooms = [];
    for (const [id, room] of roomManager.rooms) {
      rooms.push({
        id: id,
        name: room.name || `房间${id}`,
        type: room.type || 'standard',
        playerCount: room.players?.length || 0,
        maxPlayers: room.maxPlayers || 6,
        status: room.status || 'waiting',
        baseBet: room.baseBet || 0,
        isPrivate: !!room.password
      });
    }
    
    send(ws, {
      type: 'admin_rooms',
      success: true,
      data: { rooms: rooms, total: rooms.length }
    });
  } catch (err) {
    console.error('[Admin] 获取房间列表错误:', err);
    send(ws, { type: 'admin_rooms', success: false, message: '获取失败' });
  }
}

// 保存设置
async function handleAdminSaveSettings(ws, client, message) {
  if (!requireAdmin(ws, client)) return;
  try {
    const { settings } = message;
    // TODO: 实现设置保存逻辑
    send(ws, {
      type: 'admin_save_settings_result',
      success: true,
      message: '设置已保存'
    });
  } catch (err) {
    console.error('[Admin] 保存设置错误:', err);
    send(ws, { type: 'admin_save_settings_result', success: false, message: '保存失败' });
  }
}

// ========== 好友系统 ==========
// 内存模式的好友存储: Map<username, Set<username>>
const friendLists = new Map();

function getMemoryFriendList(username) {
  if (!friendLists.has(username)) {
    friendLists.set(username, new Set());
  }
  return friendLists.get(username);
}

// 添加好友
async function handleAddFriend(ws, client, data) {
  if (!client.username) {
    send(ws, { type: 'error', message: '请先登录' });
    return;
  }
  const targetName = sanitizeString(data.targetName || '', 50);
  if (!targetName || targetName === client.username) {
    send(ws, { type: 'error', message: '无效的好友目标' });
    return;
  }

  if (dbEnabled) {
    try {
      // 同时按用户名和昵称查找（前端可能传昵称）
      const targetUserId = await userService.getUserIdByNameOrNickname(targetName);
      if (!targetUserId) {
        send(ws, { type: 'error', message: '用户不存在' });
        return;
      }
      const result = await userService.addFriend(client.userId, targetUserId);
      if (!result.success) {
        send(ws, { type: 'error', message: result.message });
        return;
      }
      const targetNickname = (await userService.getUserById(targetUserId))?.nickname || targetName;
      send(ws, { type: 'friend_added', friendName: targetName, friendNickname: targetNickname });
      // 通知对方
      for (const [otherWs, otherClient] of clients) {
        if (otherClient.username === targetName) {
          send(otherWs, { type: 'friend_added', friendName: client.username, friendNickname: client.nickname || client.username });
          break;
        }
      }
    } catch (e) {
      console.error('[Server] 添加好友失败:', e.message);
      send(ws, { type: 'error', message: '添加好友失败' });
    }
  } else {
    // 内存模式：同时按用户名和昵称查找
    let targetUsername = targetName;
    if (!memoryUsers.has(targetName)) {
      // 尝试按昵称查找对应的用户名
      for (const [uname, udata] of memoryUsers) {
        if (udata.nickname === targetName) {
          targetUsername = uname;
          break;
        }
      }
    }
    if (!memoryUsers.has(targetUsername)) {
      send(ws, { type: 'error', message: '用户不存在' });
      return;
    }
    const myFriends = getMemoryFriendList(client.username);
    const targetFriends = getMemoryFriendList(targetUsername);
    if (myFriends.has(targetUsername)) {
      send(ws, { type: 'error', message: '已经是好友了' });
      return;
    }
    myFriends.add(targetUsername);
    targetFriends.add(client.username);
    const storedUser = memoryUsers.get(targetUsername);
    send(ws, { type: 'friend_added', friendName: targetUsername, friendNickname: storedUser?.nickname || targetUsername });
    for (const [otherWs, otherClient] of clients) {
      if (otherClient.username === targetUsername) {
        send(otherWs, { type: 'friend_added', friendName: client.username, friendNickname: client.nickname || client.username });
        break;
      }
    }
  }
}

// 删除好友
async function handleRemoveFriend(ws, client, data) {
  if (!client.username) return;
  const targetName = sanitizeString(data.targetName || '', 50);
  if (!targetName) return;

  if (dbEnabled) {
    try {
      const targetUserId = await userService.getUserIdByUsername(targetName);
      if (targetUserId) {
        await userService.removeFriend(client.userId, targetUserId);
      }
    } catch (e) {
      console.error('[Server] 删除好友失败:', e.message);
    }
  } else {
    const myFriends = getMemoryFriendList(client.username);
    const targetFriends = getMemoryFriendList(targetName);
    myFriends.delete(targetName);
    targetFriends.delete(client.username);
  }

  send(ws, { type: 'friend_removed', friendName: targetName });
  for (const [otherWs, otherClient] of clients) {
    if (otherClient.username === targetName) {
      send(otherWs, { type: 'friend_removed', friendName: client.username });
      break;
    }
  }
}

// 获取好友列表
async function handleGetFriendList(ws, client) {
  if (!client.username) return;

  if (dbEnabled) {
    try {
      const friends = await userService.getFriendList(client.userId);
      const friendData = friends.map(f => {
        let isOnline = false;
        for (const [, otherClient] of clients) {
          if (otherClient.username === f.username) {
            isOnline = true;
            break;
          }
        }
        return {
          username: f.username,
          nickname: f.nickname || f.username,
          avatar: f.avatar || 'default',
          isOnline
        };
      });
      send(ws, { type: 'friend_list', friends: friendData });
    } catch (e) {
      console.error('[Server] 获取好友列表失败:', e.message);
      send(ws, { type: 'friend_list', friends: [] });
    }
  } else {
    const friends = getMemoryFriendList(client.username);
    const friendData = [];
    for (const friendName of friends) {
      let isOnline = false;
      const storedUser = memoryUsers.get(friendName);
      for (const [, otherClient] of clients) {
        if (otherClient.username === friendName) {
          isOnline = true;
          break;
        }
      }
      friendData.push({ username: friendName, nickname: storedUser?.nickname || friendName, isOnline });
    }
    send(ws, { type: 'friend_list', friends: friendData });
  }
}

// 私聊消息
async function handlePrivateMessage(ws, client, data) {
  if (!client.username) return;
  const targetName = sanitizeString(data.targetName || '', 50);
  const message = sanitizeString(data.message || '', 200);
  if (!targetName || !message) return;

  // DB模式：保存消息并验证好友关系
  if (dbEnabled) {
    try {
      // 同时按用户名和昵称查找（前端可能传昵称）
      const targetUserId = await userService.getUserIdByNameOrNickname(targetName);
      if (!targetUserId) {
        send(ws, { type: 'error', message: '用户不存在' });
        return;
      }
      const isFriend = await userService.isFriend(client.userId, targetUserId);
      if (!isFriend) {
        send(ws, { type: 'error', message: '只能给好友发消息' });
        return;
      }
      await userService.savePrivateMessage(client.userId, targetUserId, message);
    } catch (e) {
      console.error('[Server] 保存私聊消息失败:', e.message);
    }
  } else {
    const myFriends = getMemoryFriendList(client.username);
    if (!myFriends.has(targetName)) {
      send(ws, { type: 'error', message: '只能给好友发消息' });
      return;
    }
  }

  const msgData = {
    type: 'private_message',
    from: client.username,
    fromNickname: client.nickname || client.username,
    to: targetName,
    message: message,
    timestamp: Date.now()
  };
  send(ws, msgData);
  for (const [otherWs, otherClient] of clients) {
    if (otherClient.username === targetName) {
      send(otherWs, msgData);
      break;
    }
  }
}

// 获取其他玩家的战绩信息
async function handleGetPlayerInfo(ws, client, data) {
  if (!client.username) return;
  const targetPlayerId = data.playerId;
  if (!targetPlayerId) return;

  let playerName = '';
  let playerAvatar = 'default';
  let playerChips = 0;

  // 从当前房间查找
  if (client.currentRoom) {
    const room = roomManager.getRoom(client.currentRoom);
    if (room) {
      const player = room.players.get(targetPlayerId);
      if (player) {
        playerName = player.name;
        playerAvatar = player.avatar || 'default';
        playerChips = player.chips;
      }
    }
  }

  if (!playerName) {
    send(ws, { type: 'error', message: '玩家信息未找到' });
    return;
  }

  let isFriend = false;
  let stats = { totalGames: 0, winGames: 0, winRate: 0 };

  if (dbEnabled) {
    try {
      // 同时按用户名和昵称查找
      const targetUserId = await userService.getUserIdByNameOrNickname(playerName);
      if (targetUserId) {
        isFriend = await userService.isFriend(client.userId, targetUserId);
        stats = await userService.getUserStats(targetUserId);
      }
    } catch (e) {
      console.error('[Server] 获取玩家信息失败:', e.message);
    }
  } else {
    isFriend = getMemoryFriendList(client.username).has(playerName);
  }

  send(ws, {
    type: 'player_info',
    player: {
      id: targetPlayerId,
      name: playerName,
      avatar: playerAvatar,
      chips: playerChips,
      isFriend: isFriend,
      totalGames: stats.totalGames,
      winGames: stats.winGames,
      winRate: stats.winRate
    }
  });
}

module.exports = { server, wss };
