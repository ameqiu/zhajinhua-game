---
## Goal

用户在开发一个炸金花游戏项目 (G:\zhajinhweb4.0)，主要目标是：
1. 修复游戏各种bug，确保游戏稳定运行
2. 优化玩家体验，防止掉线
3. 确保游戏逻辑正确：超时弃牌、游戏结束判定、赢家显示

## Instructions

- 用户要求使用简体中文回复
- 游戏配置：最大99回合、最大99分钟、禁用自动比牌、60秒决策超时
- 玩家超时未操作算弃牌，但**不能让玩家掉线**
- 新手引导仅对新注册玩家显示一次
- 不要让玩家因为任何原因掉线（除了主动退出）

## Discoveries

### 掉线问题的根本原因（已修复多处）：
1. `visibilitychange` 事件会主动断开WebSocket（已注释）
2. 心跳超时35秒太短（改为120秒）
3. 重连次数限制20次（改为999次）
4. `connect()` 中 `this.ws.close()` 触发 `onclose` → `attemptReconnect()` → 无限循环（已修复：临时禁用重连）
5. 后端检测"相同用户名"会关闭旧连接（已修复：区分同一玩家重连和不同设备登录）

### 60秒超时弃牌流程（已验证正常）：
- `checkPlayerTimeout()` 检测超时 → `autoPlay('conservative')` → `fold()` → `nextPlayer()` → `checkAndProceedTurn()` → `handleGameEnd()`
- 测试通过：玩家超时弃牌后游戏正确结束并宣布赢家

## Accomplished

### 已完成：
- ✅ 数据库schema设计和初始化脚本
- ✅ 管理员登录消息类型修复
- ✅ UI增强样式 (ui-enhance.css, ui-enhance.js)
- ✅ 新手引导系统
- ✅ 快速匹配功能
- ✅ 战绩统计
- ✅ 庄家标记位置修复
- ✅ 倒计时60秒配置
- ✅ 多处掉线修复
- ✅ 稳定性测试通过（5人30秒零掉线）
- ✅ 60秒超时弃牌流程测试通过

### 待验证：
- 用户反馈的"对方也没获胜"可能是显示问题（前端）

## Relevant files / directories

```
G:\zhajinhweb4.0\
├── backend\
│   ├── server.js          # 主要后端逻辑，handleDisconnect、handleGameEnd、checkAndProceedTurn
│   ├── rooms\
│   │   └── roomManager.js # fold()、nextPlayer()、getActivePlayers()、checkPlayerTimeout()、endGame()
│   └── .env               # 数据库配置
├── frontend\
│   ├── js\
│   │   ├── game.js        # 前端游戏逻辑
│   │   ├── websocket.js   # WebSocket客户端
│   │   ├── tutorial.js    # 新手引导
│   │   └── visual-guide.js # 视觉引导
│   ├── css\
│   │   ├── ui-enhance.css
│   │   └── visual-guide.css
│   └── index.html
├── database\
│   └── schema.sql
└── test-60s-final.js      # 60秒超时测试（已通过）
```

## Next Steps

1. 如果用户仍有问题，检查前端 `game.js` 是否正确显示赢家信息
2. 验证 `player_folded` 消息是否被错误显示为"掉线"而非"弃牌"
3. 检查 `game_over` 消息的前端渲染逻辑

---
