# 炸金花 Pro 2.0 数据库设计文档

## 数据库信息
- **数据库名**: zhajinhua
- **字符集**: utf8mb4
- **排序规则**: utf8mb4_unicode_ci
- **存储引擎**: InnoDB

---

## ER 关系图

```
┌─────────────────┐
│     users       │
│  (用户表)        │
├─────────────────┤
│ PK id           │
│    username     │
│    password     │
│    email        │
│    phone        │
│    nickname     │
│    avatar       │
│    chips        │◄──────────────┐
│    total_recharge│             │
│    total_withdraw│             │
│    status        │             │
└────────┬────────┘             │
         │                      │
         │ 1:N                  │ 1:N
         │                      │
┌────────▼────────┐   ┌─────────▼─────────┐
│ recharge_records│   │ withdraw_records  │
│  (充值记录表)    │   │   (提现记录表)    │
├─────────────────┤   ├───────────────────┤
│ PK id           │   │ PK id             │
│ FK user_id      │   │ FK user_id        │
│    order_no     │   │    order_no       │
│    amount       │   │    amount         │
│    tx_hash      │   │    chips_amount   │
│    status       │   │    to_address     │
└─────────────────┘   │    status         │
                      └───────────────────┘

┌─────────────────┐
│  game_records   │
│  (游戏记录表)    │
├─────────────────┤
│ PK id           │
│ FK user_id      │
│    room_id      │
│    action       │
│    amount       │
│    pot          │
│    cards (JSON) │
│    hand_type    │
└─────────────────┘

┌─────────────────┐
│ game_settlements│
│ (游戏结算表)     │
├─────────────────┤
│ PK id           │
│ FK winner_id    │
│    room_id      │
│    total_pot    │
│    player_count │
└─────────────────┘

┌─────────────────┐   ┌─────────────────┐
│     admins      │   │   login_logs    │
│   (管理员表)     │   │  (登录日志表)   │
├─────────────────┤   ├─────────────────┤
│ PK id           │   │ PK id           │
│    username     │   │ FK user_id      │
│    password     │   │ FK admin_id     │
│    role         │   │    login_type   │
│    permissions  │   │    login_status │
└─────────────────┘   └─────────────────┘

┌─────────────────┐
│  system_config  │
│  (系统配置表)    │
├─────────────────┤
│ PK id           │
│    config_key   │
│    config_value │
│    description  │
└─────────────────┘
```

---

## 表详细说明

### 1. users (用户表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 用户ID |
| username | VARCHAR(32) | UNIQUE, NOT NULL | - | 用户名 |
| password | VARCHAR(255) | NOT NULL | - | 密码哈希(bcrypt) |
| email | VARCHAR(100) | UNIQUE | NULL | 邮箱 |
| phone | VARCHAR(20) | UNIQUE | NULL | 手机号 |
| nickname | VARCHAR(32) | - | NULL | 昵称 |
| avatar | VARCHAR(50) | - | 'default' | 头像标识 |
| chips | BIGINT | - | 10000 | 游戏筹码 |
| total_recharge | DECIMAL(18,6) | - | 0 | 累计充值USDT |
| total_withdraw | DECIMAL(18,6) | - | 0 | 累计提现USDT |
| status | TINYINT | - | 1 | 状态: 0-禁用 1-正常 |
| created_at | TIMESTAMP | - | CURRENT | 注册时间 |
| updated_at | TIMESTAMP | - | CURRENT | 更新时间 |
| last_login_at | TIMESTAMP | - | NULL | 最后登录时间 |

**索引**:
- idx_username (username)
- idx_status (status)
- idx_created_at (created_at)

---

### 2. recharge_records (充值记录表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 记录ID |
| user_id | INT | FK, NOT NULL | - | 用户ID |
| order_no | VARCHAR(64) | UNIQUE, NOT NULL | - | 订单号 |
| amount | DECIMAL(18,6) | NOT NULL | - | 充值金额USDT |
| tx_hash | VARCHAR(100) | - | NULL | 区块链交易哈希 |
| from_address | VARCHAR(50) | - | NULL | 付款TRC20地址 |
| to_address | VARCHAR(50) | NOT NULL | - | 收款TRC20地址 |
| status | TINYINT | - | 0 | 状态: 0-待支付 1-已支付 2-已完成 3-已取消 |
| confirm_count | INT | - | 0 | 区块链确认数 |
| chips_amount | BIGINT | - | 0 | 兑换筹码数量 |
| created_at | TIMESTAMP | - | CURRENT | 创建时间 |
| paid_at | TIMESTAMP | - | NULL | 支付时间 |
| completed_at | TIMESTAMP | - | NULL | 完成时间 |
| expired_at | TIMESTAMP | NOT NULL | - | 过期时间 |
| remark | VARCHAR(255) | - | NULL | 备注 |

**状态流转**:
```
待支付(0) → 已支付(1) → 已完成(2)
    ↓
已取消(3)
```

---

### 3. withdraw_records (提现记录表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 记录ID |
| user_id | INT | FK, NOT NULL | - | 用户ID |
| order_no | VARCHAR(64) | UNIQUE, NOT NULL | - | 订单号 |
| amount | DECIMAL(18,6) | NOT NULL | - | 提现金额USDT |
| chips_amount | BIGINT | NOT NULL | - | 扣除筹码数量 |
| to_address | VARCHAR(50) | NOT NULL | - | TRC20收款地址 |
| status | TINYINT | - | 0 | 状态: 0-待审核 1-已通过 2-已拒绝 3-已取消 |
| admin_remark | VARCHAR(255) | - | NULL | 管理员备注 |
| created_at | TIMESTAMP | - | CURRENT | 申请时间 |
| processed_at | TIMESTAMP | - | NULL | 处理时间 |

**状态流转**:
```
待审核(0) → 已通过(1)
    ↓
已拒绝(2) / 已取消(3)
```

---

### 4. game_records (游戏记录表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 记录ID |
| room_id | VARCHAR(50) | NOT NULL | - | 房间ID |
| room_name | VARCHAR(100) | - | NULL | 房间名称 |
| room_type | VARCHAR(20) | - | NULL | 场次类型 |
| user_id | INT | FK, NOT NULL | - | 用户ID |
| username | VARCHAR(32) | - | NULL | 用户名 |
| action | VARCHAR(20) | NOT NULL | - | 操作类型 |
| amount | BIGINT | - | 0 | 操作金额 |
| pot | BIGINT | - | 0 | 当前底池 |
| cards | JSON | - | NULL | 手牌 |
| hand_type | VARCHAR(50) | - | NULL | 牌型 |
| is_winner | TINYINT | - | 0 | 是否获胜 |
| win_amount | BIGINT | - | 0 | 赢得金额 |
| created_at | TIMESTAMP | - | CURRENT | 操作时间 |

**操作类型(action)**:
- `look` - 看牌
- `fold` - 弃牌
- `call` - 跟注
- `raise` - 加注
- `allin` - 全下
- `compare` - 比牌

**牌型(hand_type)**:
- `baozi` - 豹子(三条)
- `shunjin` - 顺金(同花顺)
- `jinhu` - 金花(同花)
- `shunzi` - 顺子
- `duizi` - 对子
- `danzhang` - 单张

---

### 5. game_settlements (游戏结算表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 记录ID |
| room_id | VARCHAR(50) | NOT NULL | - | 房间ID |
| room_name | VARCHAR(100) | - | NULL | 房间名称 |
| room_type | VARCHAR(20) | - | NULL | 场次类型 |
| winner_id | INT | FK, NOT NULL | - | 赢家用户ID |
| winner_name | VARCHAR(32) | - | NULL | 赢家用户名 |
| total_pot | BIGINT | NOT NULL | - | 总底池 |
| player_count | INT | - | 0 | 参与人数 |
| round_count | INT | - | 0 | 回合数 |
| duration_seconds | INT | - | 0 | 游戏时长(秒) |
| created_at | TIMESTAMP | - | CURRENT | 结算时间 |

---

### 6. admins (管理员表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 管理员ID |
| username | VARCHAR(32) | UNIQUE, NOT NULL | - | 用户名 |
| password | VARCHAR(255) | NOT NULL | - | 密码哈希 |
| nickname | VARCHAR(32) | - | NULL | 昵称 |
| role | VARCHAR(20) | - | 'admin' | 角色 |
| permissions | JSON | - | NULL | 权限列表 |
| status | TINYINT | - | 1 | 状态 |
| last_login_at | TIMESTAMP | - | NULL | 最后登录时间 |
| created_at | TIMESTAMP | - | CURRENT | 创建时间 |
| updated_at | TIMESTAMP | - | CURRENT | 更新时间 |

**角色(role)**:
- `super_admin` - 超级管理员(全部权限)
- `admin` - 管理员(大部分权限)
- `operator` - 运营(部分权限)

---

### 7. login_logs (登录日志表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 日志ID |
| user_id | INT | FK | NULL | 用户ID |
| admin_id | INT | FK | NULL | 管理员ID |
| username | VARCHAR(32) | NOT NULL | - | 用户名 |
| login_type | VARCHAR(20) | NOT NULL | - | 登录类型 |
| ip_address | VARCHAR(50) | - | NULL | IP地址 |
| user_agent | VARCHAR(255) | - | NULL | 浏览器标识 |
| login_status | TINYINT | NOT NULL | - | 登录状态 |
| fail_reason | VARCHAR(100) | - | NULL | 失败原因 |
| created_at | TIMESTAMP | - | CURRENT | 登录时间 |

---

### 8. system_config (系统配置表)

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| id | INT | PK, AI | - | 配置ID |
| config_key | VARCHAR(50) | UNIQUE, NOT NULL | - | 配置键 |
| config_value | TEXT | - | NULL | 配置值 |
| description | VARCHAR(255) | - | NULL | 配置描述 |
| updated_at | TIMESTAMP | - | CURRENT | 更新时间 |

**默认配置**:

| config_key | 默认值 | 说明 |
|------------|--------|------|
| usdt_trc20_address | TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0 | USDT TRC20收款地址 |
| min_recharge | 10 | 最小充值金额(USDT) |
| max_recharge | 10000 | 最大充值金额(USDT) |
| recharge_expire_minutes | 30 | 充值订单过期时间(分钟) |
| required_confirmations | 15 | TRC20所需确认数 |
| chip_to_usdt_rate | 1000 | 筹码兑换比例(1 USDT = 1000筹码) |
| min_withdraw | 10 | 最小提现金额(USDT) |
| max_withdraw | 50000 | 最大提现金额(USDT) |
| auto_approve_threshold | 100 | 充值自动审核阈值(USDT) |
| game_timeout_seconds | 30 | 游戏操作超时时间(秒) |
| max_reconnect_attempts | 5 | 最大重连次数 |

---

## 使用说明

### 初始化数据库

```bash
# 方式1: 使用MySQL命令行
mysql -u root -p < database/schema.sql

# 方式2: 使用后端自动初始化
cd backend
node server.js  # 首次运行会自动创建表
```

### 数据库连接配置

编辑 `backend/.env` 文件:

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=zhajinhua
```

### 常用查询

```sql
-- 查询用户统计
SELECT * FROM v_user_stats WHERE id = 1;

-- 查询今日充值统计
SELECT * FROM v_recharge_stats WHERE date = CURDATE();

-- 查询用户游戏记录
SELECT * FROM game_records WHERE user_id = 1 ORDER BY created_at DESC LIMIT 20;

-- 查询待审核提现
SELECT * FROM withdraw_records WHERE status = 0 ORDER BY created_at DESC;

-- 查询在线玩家(最近1小时登录)
SELECT * FROM users WHERE last_login_at > DATE_SUB(NOW(), INTERVAL 1 HOUR);
```
