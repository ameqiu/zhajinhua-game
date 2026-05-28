/**
 * 炸金花核心算法 - Pro 2.0
 * 牌型判断、大小比较
 */

const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

// 牌型等级（越大越强）
const HAND_TYPES = {
  HIGH_CARD: 1,      // 单张
  PAIR: 2,           // 对子
  STRAIGHT: 3,       // 顺子
  FLUSH: 4,          // 金花
  STRAIGHT_FLUSH: 5, // 顺金
  TRIPLET: 6         // 豹子
};

class ZhaJinHua {
  constructor() {
    this.deck = [];
    this.initDeck();
  }

  // 初始化牌组
  initDeck() {
    this.deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        this.deck.push({ suit, rank, value: RANKS.indexOf(rank) });
      }
    }
  }

  // 洗牌 - Fisher-Yates算法
  shuffle() {
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    return this.deck;
  }

  // 发牌
  deal(count = 1) {
    return this.deck.splice(0, count);
  }

  // 判断牌型
  evaluateHand(cards) {
    if (cards.length !== 3) return null;

    const sorted = [...cards].sort((a, b) => b.value - a.value);
    const isFlush = sorted[0].suit === sorted[1].suit && sorted[1].suit === sorted[2].suit;
    
    // 检查豹子
    if (sorted[0].value === sorted[1].value && sorted[1].value === sorted[2].value) {
      return {
        type: HAND_TYPES.TRIPLET,
        name: '豹子',
        cards: sorted,
        power: 600 + sorted[0].value,
        isSpecial235: sorted[0].value === 0 // 222最小豹子
      };
    }

    // 检查顺子
    const isStraight = this.isStraight(sorted);
    
    if (isFlush && isStraight) {
      return {
        type: HAND_TYPES.STRAIGHT_FLUSH,
        name: '顺金',
        cards: sorted,
        power: 500 + sorted[0].value,
        isA23: sorted[0].value === 12 && sorted[2].value === 0 // A23特殊顺子
      };
    }

    if (isFlush) {
      return {
        type: HAND_TYPES.FLUSH,
        name: '金花',
        cards: sorted,
        power: 400 + sorted[0].value
      };
    }

    if (isStraight) {
      return {
        type: HAND_TYPES.STRAIGHT,
        name: '顺子',
        cards: sorted,
        power: 300 + sorted[0].value,
        isA23: sorted[0].value === 12 && sorted[2].value === 0
      };
    }

    // 检查对子
    if (sorted[0].value === sorted[1].value || sorted[1].value === sorted[2].value) {
      const pairValue = sorted[1].value;
      const kicker = sorted[0].value === sorted[1].value ? sorted[2].value : sorted[0].value;
      return {
        type: HAND_TYPES.PAIR,
        name: '对子',
        cards: sorted,
        power: 200 + pairValue * 10 + kicker,
        pairValue,
        kicker
      };
    }

    // 单张
    return {
      type: HAND_TYPES.HIGH_CARD,
      name: '单张',
      cards: sorted,
      power: sorted[0].value + sorted[1].value * 0.01 + sorted[2].value * 0.0001
    };
  }

  // 检查是否为顺子
  isStraight(sorted) {
    const values = sorted.map(c => c.value);
    // 普通顺子
    if (values[0] - values[1] === 1 && values[1] - values[2] === 1) return true;
    // A23特殊顺子
    if (values[0] === 12 && values[1] === 1 && values[2] === 0) return true;
    return false;
  }

  // 比较两手牌
  compareHands(hand1, hand2) {
    const eval1 = typeof hand1 === 'object' && hand1.type ? hand1 : this.evaluateHand(hand1);
    const eval2 = typeof hand2 === 'object' && hand2.type ? hand2 : this.evaluateHand(hand2);

    if (eval1.power > eval2.power) return 1;
    if (eval1.power < eval2.power) return -1;
    
    // 牌型相同，比较花色（黑桃>红桃>梅花>方块）
    const suitPower = { '♠': 4, '♥': 3, '♣': 2, '♦': 1 };
    const maxSuit1 = Math.max(...eval1.cards.map(c => suitPower[c.suit]));
    const maxSuit2 = Math.max(...eval2.cards.map(c => suitPower[c.suit]));
    
    if (maxSuit1 > maxSuit2) return 1;
    if (maxSuit1 < maxSuit2) return -1;
    
    return 0;
  }

  // 获取牌型描述
  getHandDescription(evalResult) {
    const cards = evalResult.cards.map(c => c.suit + c.rank).join(' ');
    return `${evalResult.name} [${cards}]`;
  }

  // 检查235（特殊规则：235可以吃豹子）
  is235(cards) {
    const sorted = [...cards].sort((a, b) => a.value - b.value);
    return sorted[0].value === 0 && sorted[1].value === 1 && sorted[2].value === 2;
  }
}

module.exports = { ZhaJinHua, HAND_TYPES, SUITS, RANKS };
