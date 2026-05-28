# 炸金花 Pro 2.0 游戏配置说明

## 游戏保护机制配置

### 当前配置参数

| 参数 | 值 | 说明 |
|------|-----|------|
| maxRounds | **99** | 最大回合数限制 |
| maxGameDuration | **99分钟** | 最大游戏时长 |
| autoCompareThreshold | **0（禁用）** | 自动比牌阈值 |
| turnTimeout | **30秒** | 玩家决策超时 |

---

## 配置详情

### 1. 最大回合数限制 (maxRounds)
- **当前值**: 99 回合
- **说明**: 游戏进行超过99个回合后，自动强制结束并按牌面大小结算
- **触发条件**: `roundCount >= 99`
- **目的**: 防止玩家都不弃牌导致的无限循环

### 2. 最大游戏时长 (maxGameDuration)
- **当前值**: 99 分钟（5,940,000 毫秒）
- **说明**: 游戏从开始计时，超过99分钟自动强制结束
- **触发条件**: `当前时间 - gameStartTime >= 99分钟`
- **目的**: 防止游戏无限挂起

### 3. 自动比牌阈值 (autoCompareThreshold)
- **当前值**: 0（已禁用）
- **说明**: 当设置为0时，自动比牌机制完全禁用
- **原机制**: 当底池达到总筹码的指定百分比时自动触发比牌
- **禁用原因**: 让玩家自主决定是否比牌，增加游戏策略性

### 4. 玩家决策超时 (turnTimeout)
- **当前值**: 30 秒
- **说明**: 玩家轮到操作后，30秒内未操作将自动弃牌
- **触发条件**: `当前时间 - lastActionTime >= 30秒`

---

## 修改方法

编辑文件: `backend/rooms/roomManager.js`

找到第79-84行的配置参数：

```javascript
// 游戏保护机制
this.maxRounds = 99;           // 最大回合数限制
this.gameStartTime = null;     // 游戏开始时间
this.maxGameDuration = 5940000; // 最大游戏时长（99分钟）
this.autoCompareThreshold = 0;  // 自动比牌阈值（0表示禁用）
this.turnTimeout = 30000;      // 玩家决策超时时间（30秒）
```

### 修改示例

**启用自动比牌（底池达60%时触发）**:
```javascript
this.autoCompareThreshold = 0.6;  // 设置为0.6表示60%
```

**缩短游戏时长（改为30分钟）**:
```javascript
this.maxGameDuration = 1800000;  // 30分钟 = 30 * 60 * 1000
```

**减少最大回合数（改为50回合）**:
```javascript
this.maxRounds = 50;
```

---

## 保护机制触发顺序

```
游戏开始
    ↓
每回合检查:
    1. 是否只剩1名玩家 → 正常结束
    2. 回合数 >= 99 → 强制结束（最大回合数）
    3. 游戏时长 >= 99分钟 → 强制结束（超时）
    4. 自动比牌（如启用）→ 强制结束
    ↓
继续下一回合
```

---

## 注意事项

1. **maxRounds 设置过大** 可能导致游戏时间过长
2. **maxGameDuration 设置过大** 可能占用过多服务器资源
3. **autoCompareThreshold 启用** 会减少玩家策略空间
4. **turnTimeout 设置过短** 可能导致新手玩家体验不佳

---

## 推荐配置

### 快速游戏模式
```javascript
this.maxRounds = 20;
this.maxGameDuration = 180000;  // 3分钟
this.autoCompareThreshold = 0.7;
this.turnTimeout = 15000;  // 15秒
```

### 标准游戏模式（当前）
```javascript
this.maxRounds = 99;
this.maxGameDuration = 5940000;  // 99分钟
this.autoCompareThreshold = 0;   // 禁用
this.turnTimeout = 30000;  // 30秒
```

### 竞技模式
```javascript
this.maxRounds = 50;
this.maxGameDuration = 600000;  // 10分钟
this.autoCompareThreshold = 0;  // 禁用
this.turnTimeout = 20000;  // 20秒
```
