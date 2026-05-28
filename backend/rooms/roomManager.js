/**
 * 房间管理器 - Pro 2.0
 * 完整的房间状态管理、游戏流程控制
 */

const { ZhaJinHua, HAND_TYPES } = require('../game/zhajinhua');

// 房间类型配置
const ROOM_TYPES = {
  beginner: { name: '新手场', minBet: 10, maxBet: 100, maxPlayers: 5 },
  normal: { name: '普通场', minBet: 50, maxBet: 500, maxPlayers: 5 },
  advanced: { name: '高手场', minBet: 200, maxBet: 2000, maxPlayers: 5 },
  vip: { name: 'VIP场', minBet: 1000, maxBet: 10000, maxPlayers: 5 }
};

class Player {
  constructor(id, name) {
    this.id = id;
    this.name = name;
    this.chips = 0;         // 初始筹码（需充值）
    this.cards = [];          // 手牌
    this.hasLooked = false;   // 是否看牌
    this.hasFolded = false;   // 是否弃牌
    this.isReady = false;     // 是否准备
    this.isDealer = false;    // 是否庄家
    this.currentBet = 0;      // 当前轮下注
    this.totalBet = 0;        // 总下注
    this.seatIndex = -1;      // 座位号
    this.isOnline = true;     // 是否在线
    this.joinTime = Date.now();
    this.winStreak = 0;       // 连胜次数
    this.totalWins = 0;       // 总胜场
    this.rechargeCount = 0;   // 本回合充值次数（每回合限制2次）
    this.isAuto = false;      // AI托管状态（断线或超时自动操作）
    this.lastActionTime = Date.now(); // 最后操作时间
    this.isRecharging = false; // 是否正在充值等待中
    this.rechargeStartedAt = 0; // 充值等待开始时间戳
    
    // 倒计时相关字段
    this.turnTimeoutStart = 0;    // 倒计时开始时间
    this.turnTimeoutDuration = 0; // 倒计时持续时间
    this.isTimeout = false;       // 是否超时
    this.wasOnline = true;        // 上次是否在线（用于检测掉线）
  }

  resetForNewRound() {
    this.cards = [];
    this.hasLooked = false;
    this.hasFolded = false;
    this.currentBet = 0;
    this.isDealer = false;
    this.rechargeCount = 0;
  }

  resetForNewGame() {
    this.resetForNewRound();
    this.totalBet = 0;
  }
  
  // 更新玩家在线状态并检查掉线
  updatePlayerOnlineStatus(playerId, isOnline) {
    const player = this.players.get(playerId);
    if (!player) return;
    
    const wasOffline = !player.isOnline && isOnline;
    player.isOnline = isOnline;
    
    if (wasOffline) {
      console.log(`[Room ${this.id}] 玩家 ${player.name} 重新上线`);
      
      // 如果玩家重新上线，重置超时状态
      if (player.isTimeout) {
        player.isTimeout = false;
        console.log(`[Room ${this.id}] 玩家 ${player.name} 重新上线，重置超时状态`);
      }
    }
  }
}

class Room {
  constructor(options) {
    this.id = options.id || `room_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    this.name = options.name || '炸金花房间';
    this.type = options.type || 'beginner';
    this.config = ROOM_TYPES[this.type];
    this.maxPlayers = options.maxPlayers || this.config.maxPlayers;
    this.password = options.password || '';
    this.hostId = options.hostId;
    this.hostName = options.hostName;
    
    this.players = new Map();     // playerId -> Player
    this.seats = new Array(this.maxPlayers).fill(null); // 座位数组
    this.status = 'waiting';      // waiting, playing, showdown, finished
    this.game = new ZhaJinHua();  // 游戏实例
    
    this.pot = 0;                 // 底池
    this.currentBet = 0;          // 当前单注
    this.roundCount = 0;          // 回合数（从第一名玩家操作开始到最后一名玩家操作结束为一个回合）
    this.currentPlayerIndex = 0;  // 当前行动玩家索引
    this.dealerIndex = 0;         // 庄家索引
    this.actionHistory = [];      // 操作历史
    this.firstPlayerIndex = -1;   // 当前回合第一个行动的玩家索引（用于判断回合结束）
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    
    // 游戏保护机制
    this.maxRounds = 99;           // 最大回合数限制
    this.gameStartTime = null;     // 游戏开始时间
    this.maxGameDuration = 5940000; // 最大游戏时长（99分钟）
    this.autoCompareThreshold = 0;  // 自动比牌阈值（0表示禁用）
    this.turnTimeout = 60000;      // 玩家决策超时时间（60秒）
    
    this._gameSettled = false;
    this._lastEndGameResult = null;

    // 游戏统计
    this.stats = {
      totalHands: 0,
      biggestPot: 0,
      longestGame: 0
    };
  }

  // 添加玩家
  addPlayer(playerId, playerName) {
    if (this.players.size >= this.maxPlayers) {
      return { success: false, message: '房间已满' };
    }
    if (this.status !== 'waiting') {
      return { success: false, message: '游戏进行中，无法加入' };
    }
    
    const player = new Player(playerId, playerName);
    
    // 分配座位
    for (let i = 0; i < this.seats.length; i++) {
      if (this.seats[i] === null) {
        this.seats[i] = playerId;
        player.seatIndex = i;
        break;
      }
    }
    
    this.players.set(playerId, player);
    this.lastActivity = Date.now();
    
    return { success: true, player };
  }

  // 移除玩家
  removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return { success: false, message: '玩家不在房间' };
    
    // 清空座位
    if (player.seatIndex >= 0) {
      this.seats[player.seatIndex] = null;
    }
    
    this.players.delete(playerId);
    
    // 如果房主离开，转移房主
    if (playerId === this.hostId && this.players.size > 0) {
      const newHost = this.players.values().next().value;
      this.hostId = newHost.id;
      this.hostName = newHost.name;
    }
    
    this.lastActivity = Date.now();
    return { success: true };
  }

  // 玩家准备
  toggleReady(playerId) {
    const player = this.players.get(playerId);
    if (!player) return { success: false, message: '玩家不在房间' };
    if (this.status !== 'waiting' && this.status !== 'finished') return { success: false, message: '游戏进行中' };
    
    player.isReady = !player.isReady;
    this.lastActivity = Date.now();
    
    return { success: true, isReady: player.isReady };
  }

  // 开始游戏
  startGame() {
    if (this.status !== 'waiting') {
      return { success: false, message: '游戏已在进行中' };
    }
    
    const allPlayers = Array.from(this.players.values());
    const readyPlayers = allPlayers.filter(p => p.isReady);
    
    if (readyPlayers.length < 2) {
      return { success: false, message: '至少需要2名玩家准备' };
    }
    
    // 检查是否所有玩家都已准备
    const notReadyPlayers = allPlayers.filter(p => !p.isReady);
    if (notReadyPlayers.length > 0) {
      const notReadyNames = notReadyPlayers.map(p => p.name).join(', ');
      return { success: false, message: `以下玩家未准备: ${notReadyNames}` };
    }
    
    // 初始化游戏
    this.status = 'playing';
    this.pot = 0;
    this.currentBet = this.config.minBet;
    this.roundCount = 1;
    this.actionHistory = [];
    
    // 重置所有玩家
    for (const player of this.players.values()) {
      player.resetForNewGame();
      player.lastActionTime = Date.now();
    }
    
    // 洗牌发牌
    this.game.initDeck();
    this.game.shuffle();
    
    for (const player of this.players.values()) {
      if (player.isReady) {
        player.cards = this.game.deal(3);
      }
    }
    
    // 确定庄家（轮流）
    const activePlayers = Array.from(this.players.values()).filter(p => p.isReady).sort((a, b) => a.seatIndex - b.seatIndex);
    if (activePlayers.length === 0) {
      return { success: false, message: '没有准备玩家' };
    }
    if (this.nextDealerId) {
      const dealerIdx = activePlayers.findIndex(p => p.id === this.nextDealerId);
      if (dealerIdx >= 0) {
        this.dealerIndex = dealerIdx;
      } else {
        this.dealerIndex = this.dealerIndex % activePlayers.length;
      }
      this.nextDealerId = null;
    } else {
      this.dealerIndex = this.dealerIndex % activePlayers.length;
    }
    activePlayers[this.dealerIndex].isDealer = true;
    
// 收取底注
    for (const player of activePlayers) {
      const ante = this.config.minBet;
      if (player.chips < ante) {
        const remaining = player.chips;
        player.chips = 0;
        player.totalBet += remaining;
        this.pot += remaining;
      } else {
        player.chips -= ante;
        player.totalBet += ante;
        this.pot += ante;
      }
    }
    
    // 确定第一个行动玩家（庄家下家）
    this.currentPlayerIndex = (this.dealerIndex + 1) % activePlayers.length;
    this.firstPlayerIndex = this.currentPlayerIndex;  // 记录当前回合第一个玩家
    
    this.stats.totalHands++;
    this.lastActivity = Date.now();
    this.gameStartTime = Date.now(); // 记录游戏开始时间
    
    return { 
      success: true, 
      players: activePlayers.map(p => ({
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        isDealer: p.isDealer,
        chips: p.chips
      }))
    };
  }

  // 玩家看牌
  lookCards(playerId) {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded) return { success: false };
    if (player.hasLooked) return { success: false, message: '已经看牌了' };
    
    player.hasLooked = true;
    player.lastActionTime = Date.now();
    this.lastActivity = Date.now();
    
    return { 
      success: true, 
      cards: player.cards,
      handType: this.game.evaluateHand(player.cards)
    };
  }

  // 玩家弃牌
  fold(playerId) {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded) return { success: false };
    
    player.hasFolded = true;
    player.lastActionTime = Date.now();
    this.actionHistory.push({
      playerId,
      action: 'fold',
      timestamp: Date.now()
    });
    
    this.nextPlayer();
    this.lastActivity = Date.now();
    
    if (this.status === 'finished') {
      const endGameResult = this.endGame();
      return { success: true, gameOver: true, endGameResult: endGameResult };
    }
    
    return { success: true };
  }

  // 玩家跟注
  call(playerId) {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded) return { success: false };
    
    player.lastActionTime = Date.now();
    const needToCall = player.hasLooked ? this.currentBet * 2 : this.currentBet;
    
    if (player.chips < needToCall) {
      // 检查充值次数限制
      if (player.rechargeCount >= 2) {
        return {
          success: false,
          message: '本回合充值次数已达上限（2次），请弃牌',
          forceFold: true
        };
      }
      // 筹码不足，进入充值等待状态
      return { 
        success: false, 
        message: '筹码不足',
        needRecharge: true,
        needAmount: needToCall - player.chips,
        playerId: playerId,
        rechargeCount: player.rechargeCount || 0
      };
    }
    
    player.chips -= needToCall;
    player.totalBet += needToCall;
    this.pot += needToCall;
    
    this.actionHistory.push({
      playerId,
      action: 'call',
      amount: needToCall,
      timestamp: Date.now()
    });
    
    this.nextPlayer();
    this.lastActivity = Date.now();
    
    return { success: true, amount: needToCall };
  }

  // 玩家加注
  raise(playerId, amount) {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded) return { success: false };
    
    player.lastActionTime = Date.now();
    const minRaise = player.hasLooked ? this.currentBet * 4 : this.currentBet * 2;
    const actualAmount = Math.max(amount, minRaise);
    
    if (player.chips < actualAmount) {
      // 检查充值次数限制
      if (player.rechargeCount >= 2) {
        return {
          success: false,
          message: '本回合充值次数已达上限（2次），请弃牌',
          forceFold: true
        };
      }
      // 筹码不足，进入充值等待状态
      return { 
        success: false, 
        message: '筹码不足',
        needRecharge: true,
        needAmount: actualAmount - player.chips,
        playerId: playerId,
        rechargeCount: player.rechargeCount || 0
      };
    }
    
    player.chips -= actualAmount;
    player.totalBet += actualAmount;
    this.pot += actualAmount;
    
    // 更新当前单注
    this.currentBet = player.hasLooked ? actualAmount / 2 : actualAmount;
    
    this.actionHistory.push({
      playerId,
      action: 'raise',
      amount: actualAmount,
      timestamp: Date.now()
    });
    
    this.nextPlayer();
    this.lastActivity = Date.now();
    
    return { success: true, amount: actualAmount };
  }

  // 全下
  allIn(playerId) {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded || player.chips <= 0) {
      return { success: false };
    }
    
    player.lastActionTime = Date.now();
    const amount = player.chips;
    player.chips = 0;
    player.totalBet += amount;
    this.pot += amount;
    
    this.actionHistory.push({
      playerId,
      action: 'allin',
      amount,
      timestamp: Date.now()
    });
    
    this.nextPlayer();
    this.lastActivity = Date.now();
    
    return { success: true, amount };
  }

  // 检查是否可以比牌
  canCompare(player) {
    const activePlayers = this.getActivePlayers();
    const otherPlayers = activePlayers.filter(p => p.id !== player.id);
    
    // 只剩两名玩家时，随时可比
    if (activePlayers.length === 2) {
      return { canCompare: true, reason: '' };
    }
    
    // 检查是否有玩家闷牌（未看牌）
    const hasUnlookedPlayers = activePlayers.some(p => !p.hasLooked);
    
    if (hasUnlookedPlayers) {
      // 有人闷牌时，从第三回合开始才能比牌
      if (this.roundCount < 3) {
        return { canCompare: false, reason: '有玩家闷牌，第3回合后才能比牌' };
      }
    }
    
    // 其他情况随时可比（都看牌或只剩两人）
    return { canCompare: true, reason: '' };
  }

  // 获取玩家可用操作
  getAvailableActions(player) {
    const actions = ['fold'];

    if (!player.hasLooked) {
      actions.push('look');
    }

    // 始终允许call/raise/compare，筹码不足时前端会触发充值弹窗
    // 这样玩家可以点击按钮，然后选择充值或弃牌
    actions.push('call');
    actions.push('raise');

    // 比牌（检查条件）
    const canCompare = this.canCompare(player);
    const otherPlayers = this.getActivePlayers().filter(p => p.id !== player.id && !p.hasFolded);

    if (otherPlayers.length > 0 && canCompare.canCompare) {
      actions.push('compare');
    }

    return actions;
  }

  // 比牌
  compare(playerId, targetId) {
    const player = this.players.get(playerId);
    const target = this.players.get(targetId);
    
    if (!player || !target || player.hasFolded || target.hasFolded) {
      return { success: false, message: '无法比牌' };
    }
    
    player.lastActionTime = Date.now();
    
    // 检查比牌条件
    const canCompareCheck = this.canCompare(player);
    if (!canCompareCheck.canCompare) {
      return { success: false, message: canCompareCheck.reason };
    }
    
    // 比牌费用：看牌2倍，闷牌1倍
    const cost = player.hasLooked ? this.currentBet * 2 : this.currentBet;
    if (player.chips < cost) {
      // 检查充值次数限制
      if (player.rechargeCount >= 2) {
        return {
          success: false,
          message: '本回合充值次数已达上限（2次），请弃牌',
          forceFold: true
        };
      }
      return {
        success: false,
        message: '筹码不足',
        needRecharge: true,
        needAmount: cost - player.chips,
        playerId: playerId,
        rechargeCount: player.rechargeCount || 0
      };
    }
    
    player.chips -= cost;
    player.totalBet += cost;
    this.pot += cost;
    
    // 比较牌型
    const result = this.game.compareHands(player.cards, target.cards);
    const playerHand = this.game.evaluateHand(player.cards);
    const targetHand = this.game.evaluateHand(target.cards);
    
    let winner, loser;
    if (result > 0) {
      winner = player;
      loser = target;
    } else {
      winner = target;
      loser = player;
    }
    
    // 输家弃牌
    loser.hasFolded = true;
    
    this.actionHistory.push({
      playerId,
      action: 'compare',
      targetId,
      winnerId: winner.id,
      timestamp: Date.now()
    });
    
    this.lastActivity = Date.now();
    
    // 检查是否只剩1人，如果是则结束游戏
    let remainingPlayers = this.getActivePlayers();
    if (remainingPlayers.length <= 1) {
      // 游戏结束，进行结算
      this.status = 'finished';
      const endGameResult = this.endGame();
      return { 
        success: true, 
        winnerId: remainingPlayers[0].id, 
        loserId: loser.id, 
        cost, 
        playerHand, 
        targetHand, 
        shouldContinue: false, 
        gameOver: true,
        endGameResult: endGameResult
      };
    }
    
    // 切换到下一个玩家（如果游戏继续）
    let nextPlayerInfo = null;
    if (remainingPlayers.length > 1) {
      const winnerIndex = remainingPlayers.findIndex(p => p.id === winner.id);
      const nextIndex = (winnerIndex + 1) % remainingPlayers.length;
      
      this.currentPlayerIndex = nextIndex;
      
      // 获取新的当前玩家（即下一位要行动的玩家）
      const nextPlayer = remainingPlayers[this.currentPlayerIndex];
      if (nextPlayer) {
        nextPlayerInfo = {
          id: nextPlayer.id,
          name: nextPlayer.name,
          actions: this.getAvailableActions(nextPlayer)
        };
      }
      
      // 检查是否完成一圈
      if (this.currentPlayerIndex === this.firstPlayerIndex) {
        this.roundCount++;
        console.log(`[Room ${this.id}] 第 ${this.roundCount - 1} 回合结束，进入第 ${this.roundCount} 回合`);
      }
    }
    
    // 构建比牌结果（不包含具体牌面，只返回牌型信息）
    // 游戏结束前，具体牌面信息不应该暴露给所有玩家
    const playerHandInfo = {
      name: playerHand.name,
      type: playerHand.type,
      power: playerHand.power
      // 注意：不包含 cards 字段，避免暴露具体牌面
    };
    
    const targetHandInfo = {
      name: targetHand.name,
      type: targetHand.type,
      power: targetHand.power
      // 注意：不包含 cards 字段，避免暴露具体牌面
    };
    
    return {
      success: true,
      winnerId: winner.id,
      loserId: loser.id,
      playerHand: playerHandInfo,      // 比牌发起者的牌型（不包含具体牌面）
      targetHand: targetHandInfo,      // 被比牌者的牌型（不包含具体牌面）
      winnerHand: player.id === winner.id ? playerHandInfo : targetHandInfo,
      loserHand: player.id === loser.id ? playerHandInfo : targetHandInfo,
      cost,
      shouldContinue: remainingPlayers.length > 1,
      nextPlayer: nextPlayerInfo
    };
  }

  // 下一个玩家
  nextPlayer() {
    const activePlayers = this.getActivePlayers();
    if (activePlayers.length <= 1) {
      this.status = 'finished';
      return;
    }
    
    // 游戏超时检查
    if (this.gameStartTime && (Date.now() - this.gameStartTime > this.maxGameDuration)) {
      console.warn(`[Room ${this.id}] 游戏超时（${this.maxGameDuration/1000}秒），强制结束`);
      this.status = 'finished';
      return;
    }
    
    // 最大回合数检查
    if (this.roundCount >= this.maxRounds) {
      console.warn(`[Room ${this.id}] 达到最大回合数（${this.maxRounds}），强制结束`);
      this.status = 'finished';
      return;
    }
    
    // 底池过大的自动比牌检查（threshold为0时禁用）
    if (this.autoCompareThreshold > 0) {
      const totalChips = Array.from(this.players.values()).reduce((sum, p) => sum + p.chips, 0);
      if (totalChips > 0 && this.pot / totalChips >= this.autoCompareThreshold && activePlayers.length === 2) {
        console.warn(`[Room ${this.id}] 底池达到自动比牌阈值（${(this.autoCompareThreshold * 100).toFixed(0)}%），强制结束`);
        this.status = 'finished';
        return;
      }
    }
    
    let attempts = 0;
    const maxAttempts = activePlayers.length;
    
    do {
      this.currentPlayerIndex = (this.currentPlayerIndex + 1) % activePlayers.length;
      attempts++;
      
      if (attempts > maxAttempts) {
        console.error(`[Room ${this.id}] nextPlayer死循环检测，强制结束游戏`);
        this.status = 'finished';
        return;
      }
    } while (activePlayers[this.currentPlayerIndex] && activePlayers[this.currentPlayerIndex].hasFolded);
    
    const currentPlayer = activePlayers[this.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.hasFolded) {
      console.error(`[Room ${this.id}] 无法找到下一个活跃玩家，强制结束游戏`);
      this.status = 'finished';
      return;
    }
    
    if (this.currentPlayerIndex === this.firstPlayerIndex) {
      this.roundCount++;
      console.log(`[Room ${this.id}] 第 ${this.roundCount - 1} 回合结束，进入第 ${this.roundCount} 回合`);
      
      for (const player of this.players.values()) {
        player.rechargeCount = 0;
      }
      console.log(`[Room ${this.id}] 新回合开始，重置所有玩家充值次数`);
    }
  }

  // 获取活跃玩家（未弃牌）
  getActivePlayers() {
    return Array.from(this.players.values()).filter(p => p.isReady && !p.hasFolded).sort((a, b) => a.seatIndex - b.seatIndex);
  }

  endGame() {
    if (this._gameSettled && this._lastEndGameResult) {
      console.log(`[Room ${this.id}] endGame: 已结算，跳过重复执行`);
      return this._lastEndGameResult;
    }

    const activePlayers = this.getActivePlayers();
    
    if (activePlayers.length === 0) {
      console.error(`[Room ${this.id}] endGame: 没有活跃玩家`);
      this.status = 'finished';
      const result = {
        success: false,
        message: '没有活跃玩家'
      };
      this._gameSettled = true;
      this._lastEndGameResult = result;
      return result;
    }
    
    // 记录结束原因
    let endReason = '正常比牌结束';
    if (this.roundCount >= this.maxRounds) {
      endReason = `达到最大回合数限制（${this.maxRounds}轮）`;
    } else if (this.gameStartTime && (Date.now() - this.gameStartTime > this.maxGameDuration)) {
      endReason = `游戏超时（${this.maxGameDuration/1000}秒）`;
    } else if (activePlayers.length === 1) {
      endReason = '其他玩家弃牌';
    }
    
    console.log(`[Room ${this.id}] 游戏结束原因: ${endReason}`);
    
    if (activePlayers.length === 1) {
      const winner = activePlayers[0];
      winner.chips += this.pot;
      winner.totalWins++;
      winner.winStreak++;
      
      this.status = 'finished';
      this.nextDealerId = winner.id;
      
      console.log(`[Room ${this.id}] 游戏结束，赢家: ${winner.name}（唯一剩余玩家）`);
      
      const result = {
        success: true,
        winner: {
          id: winner.id,
          name: winner.name,
          chips: winner.chips,
          winStreak: winner.winStreak,
          cards: winner.cards,
          handType: this.game.evaluateHand(winner.cards)
        },
        pot: this.pot,
        reason: endReason,
        roundCount: this.roundCount,
        allPlayers: Array.from(this.players.values()).filter(p => p.isReady).map(p => ({
          id: p.id,
          name: p.name,
          cards: p.cards,
          handType: this.game.evaluateHand(p.cards),
          finalChips: p.chips
        }))
      };
      this._gameSettled = true;
      this._lastEndGameResult = result;
      return result;
    }
    
    let winner = activePlayers[0];
    let bestHand = this.game.evaluateHand(winner.cards);
    
    for (let i = 1; i < activePlayers.length; i++) {
      const player = activePlayers[i];
      const hand = this.game.evaluateHand(player.cards);
      
      if (this.game.compareHands(hand, bestHand) > 0) {
        winner = player;
        bestHand = hand;
      }
    }
    
    winner.chips += this.pot;
    winner.totalWins++;
    winner.winStreak++;
    
    for (const player of activePlayers) {
      if (player.id !== winner.id) {
        player.winStreak = 0;
      }
    }
    
    this.status = 'finished';
    this.stats.biggestPot = Math.max(this.stats.biggestPot, this.pot);
    this.nextDealerId = winner.id;
    
    console.log(`[Room ${this.id}] 游戏结束，赢家: ${winner.name}，底池: ${this.pot}`);
    
    const result2 = {
      success: true,
      winner: {
        id: winner.id,
        name: winner.name,
        cards: winner.cards,
        handType: bestHand,
        chips: winner.chips,
        winStreak: winner.winStreak
      },
      pot: this.pot,
      reason: endReason,
      roundCount: this.roundCount,
      allPlayers: Array.from(this.players.values()).filter(p => p.isReady).map(p => ({
        id: p.id,
        name: p.name,
        cards: p.cards,
        handType: this.game.evaluateHand(p.cards),
        finalChips: p.chips
      }))
    };
    this._gameSettled = true;
    this._lastEndGameResult = result2;
    return result2;
  }

  // 准备下一轮
  prepareNextRound() {
    this.status = 'waiting';
    this.pot = 0;
    this.currentBet = 0;
    this.roundCount = 0;
    this.actionHistory = [];
    this.gameStartTime = null;
    this._gameSettled = false;
    this._lastEndGameResult = null;
    
    // nextDealerId保留到startGame时使用（不在此处设置dealerIndex）
    
    for (const player of this.players.values()) {
      player.resetForNewRound();
      player.isReady = false;
      if (player.chips <= 0) {
        player.chips = 1000;
      }
    }
  }

  // 房主踢出未准备的玩家
  kickPlayer(hostId, targetPlayerId) {
    // 验证操作者是否是房主
    if (hostId !== this.hostId) {
      return { success: false, message: '只有房主可以踢人' };
    }
    
    // 验证游戏状态
    if (this.status !== 'waiting') {
      return { success: false, message: '游戏进行中无法踢人' };
    }
    
    // 验证目标玩家是否存在
    const targetPlayer = this.players.get(targetPlayerId);
    if (!targetPlayer) {
      return { success: false, message: '目标玩家不存在' };
    }
    
    // 验证目标玩家是否未准备
    if (targetPlayer.isReady) {
      return { success: false, message: '该玩家已准备，无法踢出' };
    }
    
    // 不能踢自己
    if (hostId === targetPlayerId) {
      return { success: false, message: '不能踢出自己' };
    }
    
    // 执行踢出
    const playerName = targetPlayer.name;
    const seatIndex = targetPlayer.seatIndex;
    
    // 清理座位
    if (seatIndex >= 0 && seatIndex < this.seats.length) {
      this.seats[seatIndex] = null;
    }
    
    // 移除玩家
    this.players.delete(targetPlayerId);
    
    this.lastActivity = Date.now();
    
    return { 
      success: true, 
      message: `已将 ${playerName} 踢出房间`,
      kickedPlayerId: targetPlayerId,
      kickedPlayerName: playerName
    };
  }

  // AI托管：自动决策（保守策略：弃牌）
  autoPlay(playerId, strategy = 'conservative') {
    const player = this.players.get(playerId);
    if (!player || player.hasFolded || this.status !== 'playing') {
      return { success: false };
    }
    
    player.isAuto = true;
    console.log(`[AI托管] 玩家 ${player.name} 进入AI托管模式，策略: ${strategy}`);
    
    if (strategy === 'conservative') {
      // 保守策略：直接弃牌
      return this.fold(playerId);
    } else if (strategy === 'aggressive') {
      // 激进策略：尝试跟注
      const needToCall = player.hasLooked ? this.currentBet * 2 : this.currentBet;
      if (player.chips >= needToCall) {
        return this.call(playerId);
      } else {
        // 筹码不足，弃牌
        return this.fold(playerId);
      }
    }
    
    return { success: false };
  }
  
  // 检查超时玩家（server.js调用的方法）
  checkTimeouts() {
    if (this.status !== 'playing') return [];
    
    const now = Date.now();
    const timedOutPlayers = [];
    
    const activePlayers = this.getActivePlayers();
    if (activePlayers.length === 0) return [];
    
    const currentPlayer = activePlayers[this.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.hasFolded) return [];
    
    // 检查充值超时
    if (currentPlayer.isRecharging) {
      const rechargeElapsed = now - currentPlayer.rechargeStartedAt;
      if (rechargeElapsed > 120000) {
        console.log(`[超时检查] 玩家 ${currentPlayer.name} 充值超时(120秒)，自动弃牌`);
        currentPlayer.isRecharging = false;
        currentPlayer.rechargeStartedAt = 0;
        timedOutPlayers.push(currentPlayer);
      }
      return timedOutPlayers;
    }
    
    // 检查操作超时
    const timeSinceLastAction = now - currentPlayer.lastActionTime;
    if (timeSinceLastAction > this.turnTimeout) {
      console.log(`[超时检查] 玩家 ${currentPlayer.name} 操作超时(${this.turnTimeout/1000}秒)，自动弃牌`);
      timedOutPlayers.push(currentPlayer);
    }
    
    return timedOutPlayers;
  }
  
  // 处理超时玩家（自动弃牌）
  handleTimeout(playerId) {
    const player = this.players.get(playerId);
    if (!player) return false;
    
    console.log(`[Room ${this.id}] 处理玩家 ${player.name} 超时，自动弃牌`);
    
    player.isTimeout = true;
    player.hasFolded = true;
    
    this.actionHistory.push({
      playerId: playerId,
      action: 'timeout_fold',
      timestamp: Date.now()
    });
    
    this.lastActivity = Date.now();
    return true;
  }
  
  // 检查玩家超时，返回超时玩家ID（由server.js处理广播和继续游戏）
  checkPlayerTimeout() {
    if (this.status !== 'playing') return null;
    
    const activePlayers = this.getActivePlayers();
    const currentPlayer = activePlayers[this.currentPlayerIndex];
    
    if (!currentPlayer) return null;
    
    const now = Date.now();
    
    if (currentPlayer.isRecharging) {
      const rechargeElapsed = now - currentPlayer.rechargeStartedAt;
      if (rechargeElapsed > 120000) {
        console.log(`[超时检查] 玩家 ${currentPlayer.name} 充值超时(120秒)，自动弃牌`);
        currentPlayer.isRecharging = false;
        currentPlayer.rechargeStartedAt = 0;
        const result = this.autoPlay(currentPlayer.id, 'conservative');
        if (result.success) {
          return { playerId: currentPlayer.id, playerName: currentPlayer.name, reason: '充值超时' };
        }
      }
      return null;
    }
    
    const timeSinceLastAction = now - currentPlayer.lastActionTime;
    
    if (timeSinceLastAction > this.turnTimeout) {
      console.log(`[超时检查] 玩家 ${currentPlayer.name} 操作超时(${this.turnTimeout/1000}秒)，自动弃牌`);
      const result = this.autoPlay(currentPlayer.id, 'conservative');
      if (result.success) {
        return { playerId: currentPlayer.id, playerName: currentPlayer.name, reason: '操作超时' };
      }
    }
    return null;
  }

  // 获取房间信息（对外展示）
  getRoomInfo() {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      typeName: this.config.name,
      minBet: this.config.minBet,
      maxBet: this.config.maxBet,
      maxPlayers: this.maxPlayers,
      playerCount: this.players.size,
      status: this.status,
      hasPassword: !!this.password,
      hostId: this.hostId,
      hostName: this.hostName,
      pot: this.pot,
      createdAt: this.createdAt
    };
  }

  // 获取完整房间状态（给房间内玩家）
  getFullState() {
    const activePlayers = Array.from(this.players.values()).filter(p => !p.hasFolded && p.isReady);
    const currentPlayer = activePlayers[this.currentPlayerIndex] || null;
    
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      typeName: this.config.name,
      status: this.status,
      pot: this.pot,
      currentBet: this.currentBet,
      roundCount: this.roundCount,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      currentPlayerId: currentPlayer ? currentPlayer.id : null,
      players: Array.from(this.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        chips: p.chips,
        seatIndex: p.seatIndex,
        isReady: p.isReady,
        isDealer: p.isDealer,
        hasLooked: p.hasLooked,
        hasFolded: p.hasFolded,
        currentBet: p.currentBet,
        totalBet: p.totalBet,
        isOnline: p.isOnline,
        winStreak: p.winStreak,
        avatar: p.avatar
      })),
      seats: this.seats,
      currentPlayerIndex: this.currentPlayerIndex,
      dealerIndex: this.dealerIndex,
      actionHistory: this.actionHistory.slice(-10)
    };
  }
}

class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.playerRooms = new Map(); // playerId -> roomId
    this.roomListCache = null; // 房间列表缓存
    this.cacheTime = 0; // 缓存时间
    this.cacheTTL = 5000; // 缓存有效期（5秒）
  }

  createRoom(options) {
    const room = new Room(options);
    this.rooms.set(room.id, room);
    this.invalidateCache(); // 创建房间时清除缓存
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getRoomByName(name) {
    for (const room of this.rooms.values()) {
      if (room.name === name) return room;
    }
    return null;
  }

  deleteRoom(roomId) {
    const room = this.rooms.get(roomId);
    if (room) {
      // 清理玩家房间映射
      for (const playerId of room.players.keys()) {
        this.playerRooms.delete(playerId);
      }
      this.rooms.delete(roomId);
      this.invalidateCache(); // 删除房间时清除缓存
    }
    return { success: true };
  }

  // 获取房间列表（带缓存）
  getRoomList() {
    const now = Date.now();
    
    // 如果缓存有效，直接返回缓存
    if (this.roomListCache && (now - this.cacheTime < this.cacheTTL)) {
      return this.roomListCache;
    }
    
    // 重新生成缓存
    this.roomListCache = Array.from(this.rooms.values())
      .filter(r => r.status === 'waiting')
      .map(r => r.getRoomInfo());
    this.cacheTime = now;
    
    return this.roomListCache;
  }
  
  // 清除缓存
  invalidateCache() {
    this.roomListCache = null;
    this.cacheTime = 0;
  }

  getPlayerRoom(playerId) {
    const roomId = this.playerRooms.get(playerId);
    return roomId ? this.rooms.get(roomId) : null;
  }

  setPlayerRoom(playerId, roomId) {
    if (roomId) {
      this.playerRooms.set(playerId, roomId);
    } else {
      this.playerRooms.delete(playerId);
    }
  }

  // 清理空房间
  cleanupEmptyRooms() {
    const now = Date.now();
    for (const [roomId, room] of this.rooms) {
      if (room.players.size === 0 && now - room.lastActivity > 300000) {
        this.rooms.delete(roomId);
        console.log(`[RoomManager] 清理空房间: ${roomId}`);
      }
    }
    this.invalidateCache(); // 清理后清除缓存
  }

  quickMatch(roomType = null) {
    let rooms = Array.from(this.rooms.values())
      .filter(r => {
        if (r.status !== 'waiting') return false;
        if (r.players.size >= r.maxPlayers) return false;
        if (r.password && r.password.length > 0) return false;
        if (roomType && r.type !== roomType) return false;
        return true;
      });

    if (rooms.length === 0) {
      return { success: false, message: '没有找到合适的房间' };
    }

    rooms.sort((a, b) => {
      const aPriority = (a.maxPlayers - a.players.size) * 100 + (a.status === 'waiting' ? 10 : 0);
      const bPriority = (b.maxPlayers - b.players.size) * 100 + (b.status === 'waiting' ? 10 : 0);
      return bPriority - aPriority;
    });

    const selectedRoom = rooms[0];
    
    return {
      success: true,
      room: selectedRoom.getRoomInfo()
    };
  }
}

module.exports = { RoomManager, Room, Player, ROOM_TYPES };
