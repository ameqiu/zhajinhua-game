# 炸金花 Pro 2.0

专业级炸金花游戏平台，支持用户注册、USDT TRC20充值、实时对战等功能。

## 功能特性

- 🎮 **实时对战** - WebSocket实现低延迟实时游戏
- 👤 **用户系统** - 注册/登录、游客试玩
- 💎 **USDT充值** - TRC20网络USDT充值，自动到账
- 🏆 **多场次** - 新手场、普通场、高手场、VIP场
- 💬 **实时聊天** - 游戏内聊天和表情
- 📱 **响应式设计** - 支持桌面和移动设备
- 🤖 **AI托管** - 断线或超时自动操作（保守/激进策略）
- 📊 **战绩统计** - 胜率、盈亏、排行榜等数据统计
- ⚡ **性能优化** - 房间列表缓存、决策超时优化

## 技术栈

### 后端
- Node.js
- WebSocket (ws)
- MySQL2
- 自定义游戏引擎

### 前端
- HTML5 + CSS3
- WebSocket
- Canvas粒子效果

## 游戏配置参数

### 游戏时长优化
- 玩家决策超时：**20秒**（原60秒）
- 最大游戏时长：**3分钟**（原5分钟）
- 最大回合数：**15轮**（原20轮）
- 自动比牌阈值：**60%**（原70%）

### AI托管策略
- **保守策略**：断线玩家自动弃牌
- **激进策略**：在线超时玩家尝试跟注

### 房间类型
| 类型 | 底注范围 | 最大人数 |
|------|----------|----------|
| 新手场 | 10-100 | 5人 |
| 普通场 | 50-500 | 5人 |
| 高手场 | 200-2000 | 5人 |
| VIP场 | 1000-10000 | 5人 |

## 安装部署

### 1. 安装依赖

```bash
cd backend
npm install
```

### 2. 配置数据库

1. 安装MySQL并创建数据库
2. 复制 `.env.example` 为 `.env` 并配置数据库连接
3. 初始化数据库表：

```bash
node scripts/init-db.js
```

### 3. 配置USDT收款地址

在 `.env` 文件中设置：
```
USDT_TRC20_ADDRESS=你的TRC20地址
```

### 4. 启动服务器

```bash
npm start
```

服务器将在 http://localhost:3001 启动

### 5. 启动区块链监听（可选）

```bash
# 自动监听模式
node scripts/trc20-monitor.js

# 手动确认交易
node scripts/trc20-monitor.js --manual
```

## 项目结构

```
zhajinhweb2.0.1/
├── backend/
│   ├── database/
│   │   └── db.js              # 数据库连接和表结构
│   ├── game/
│   │   └── zhajinhua.js       # 炸金花游戏逻辑
│   ├── rooms/
│   │   └── roomManager.js     # 房间管理
│   ├── services/
│   │   ├── userService.js     # 用户服务
│   │   └── rechargeService.js # 充值服务
│   ├── scripts/
│   │   ├── init-db.js         # 数据库初始化
│   │   └── trc20-monitor.js   # 区块链监听
│   ├── server.js              # 主服务器
│   └── package.json
├── frontend/
│   ├── css/
│   │   ├── style.css          # 主样式
│   │   ├── auth.css           # 登录注册样式
│   │   └── recharge.css       # 充值页面样式
│   ├── js/
│   │   ├── game.js            # 游戏逻辑
│   │   ├── auth.js            # 登录注册
│   │   └── recharge.js        # 充值功能
│   ├── index.html             # 游戏主页面
│   ├── login.html             # 登录注册页面
│   └── recharge.html          # 充值页面
└── README.md
```

## 数据库表结构

### users - 用户表
- id, username, password, email, phone
- chips, total_recharge, total_withdraw
- status, created_at, last_login_at

### recharge_records - 充值记录表
- id, user_id, order_no, amount
- tx_hash, from_address, to_address
- status, confirm_count, created_at, expired_at

### game_records - 游戏记录表
- id, room_id, user_id, action, amount
- pot, cards, hand_type, created_at

### battle_stats - 战绩统计表（新增）
- id, user_id, total_games, win_games, lose_games
- total_profit, max_win, max_lose
- win_rate, avg_profit, updated_at

## API接口

### WebSocket消息类型

#### 用户相关
- `register` - 用户注册
- `login` - 用户登录
- `get_user_info` - 获取用户信息
- `get_battle_stats` - 获取战绩统计（新增）
- `get_leaderboard` - 获取排行榜（新增）

#### 充值相关
- `create_recharge_order` - 创建充值订单
- `get_recharge_records` - 获取充值记录
- `cancel_recharge_order` - 取消充值订单

#### 游戏相关
- `auth` - 游戏认证
- `create_room` - 创建房间
- `join_room` - 加入房间
- `start_game` - 开始游戏
- `look_cards` - 看牌
- `fold` - 弃牌
- `call` - 跟注
- `raise` - 加注
- `allin` - 全下
- `compare` - 比牌
- `chat` - 聊天
- `emoji` - 表情

## 充值流程

1. 用户在充值页面输入金额
2. 系统创建充值订单，生成唯一收款地址
3. 用户将USDT转账到指定地址
4. 区块链监听脚本检测到交易
5. 系统自动确认并增加用户筹码

## 注意事项

1. **收款地址**：请确保配置的USDT TRC20地址是有效的
2. **区块链监听**：生产环境建议使用专业的区块链API服务
3. **安全性**：生产环境请使用HTTPS和WSS
4. **数据库**：建议定期备份数据库

## 许可证

MIT License
