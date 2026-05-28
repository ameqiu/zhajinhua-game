const WebSocket = require('ws');

const PORT = 3001;
const PLAYERS = [];
const LOG = [];

function log(tag, msg) {
    const line = `[${new Date().toLocaleTimeString()}] [${tag}] ${msg}`;
    console.log(line);
    LOG.push(line);
}

function delay(ms) {
    return new Promise(r => setTimeout(r, ms));
}

class TestPlayer {
    constructor(name) {
        this.name = name;
        this.ws = null;
        this.playerId = null;
        this.inRoom = false;
        this.isMyTurn = false;
        this.hasFolded = false;
        this.disconnectCount = 0;
        this.reconnectCount = 0;
        this.lastMsgTime = Date.now();
    }

    connect() {
        return new Promise((resolve, reject) => {
            this.ws = new WebSocket(`ws://localhost:${PORT}`);
            let done = false;

            this.ws.on('open', () => {
                log(this.name, '连接成功');
                done = true;
                resolve();
            });

            this.ws.on('message', (data) => {
                try {
                    const msg = JSON.parse(data.toString());
                    this.lastMsgTime = Date.now();
                    this.handleMessage(msg);
                } catch(e) {}
            });

            this.ws.on('close', () => {
                this.disconnectCount++;
                log(this.name, `⚠️ 连接断开! (第${this.disconnectCount}次)`);
            });

            this.ws.on('error', (e) => {
                if (!done) reject(e);
            });

            setTimeout(() => { if (!done) reject(new Error('连接超时')); }, 5000);
        });
    }

    send(data) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
        } else {
            log(this.name, '❌ 无法发送，WS未连接');
        }
    }

    handleMessage(msg) {
        switch(msg.type) {
            case 'auth_success':
                this.playerId = msg.playerId;
                log(this.name, `认证成功 playerId=${msg.playerId}`);
                break;
            case 'login_success':
                this.playerId = msg.playerId;
                log(this.name, `登录成功 筹码=${msg.chips}`);
                break;
            case 'room_created':
                this.inRoom = true;
                this.currentRoom = msg.roomId || (msg.room && msg.room.id);
                log(this.name, `创建房间成功 roomId=${this.currentRoom}`);
                break;
            case 'joined_room':
                this.inRoom = true;
                this.currentRoom = msg.roomId || (msg.room && msg.room && msg.room.id);
                log(this.name, '加入房间成功');
                break;
            case 'player_ready':
                log(this.name, `准备状态: ${msg.readyCount}/${msg.totalPlayers}`);
                break;
            case 'game_started':
                log(this.name, '🎮 游戏开始!');
                break;
            case 'deal_cards':
                log(this.name, `收到手牌: ${msg.cards.map(c => c.display || (c.suit+c.rank)).join(' ')}`);
                break;
            case 'your_turn':
                this.isMyTurn = true;
                log(this.name, '⏰ 轮到我操作!');
                // 随机2-4秒后操作
                setTimeout(() => this.autoAction(), 2000 + Math.random() * 2000);
                break;
            case 'turn_changed':
                if (msg.playerName !== this.name) {
                    this.isMyTurn = false;
                }
                break;
            case 'player_folded':
                if (msg.playerId === this.playerId) {
                    this.hasFolded = true;
                    log(this.name, '弃牌了');
                }
                break;
            case 'player_called':
                log(this.name, '跟注');
                break;
            case 'player_looked':
                log(this.name, '看牌');
                break;
            case 'game_over':
                log(this.name, `🏆 游戏结束! 赢家=${msg.winner}`);
                this.isMyTurn = false;
                break;
            case 'pong':
                break;
            case 'error':
                log(this.name, `错误: ${msg.message}`);
                break;
            default:
                break;
        }
    }

    autoAction() {
        if (!this.isMyTurn || this.hasFolded) return;
        
        const actions = ['look', 'call', 'call', 'call', 'fold'];
        const action = actions[Math.floor(Math.random() * actions.length)];
        
        switch(action) {
            case 'look':
                this.send({ type: 'look_cards' });
                setTimeout(() => this.send({ type: 'call' }), 1000);
                break;
            case 'call':
                this.send({ type: 'call' });
                break;
            case 'fold':
                this.send({ type: 'fold' });
                break;
        }
        this.isMyTurn = false;
    }

    isAlive() {
        return this.ws && this.ws.readyState === WebSocket.OPEN;
    }

    getNoMessageDuration() {
        return Date.now() - this.lastMsgTime;
    }
}

async function runTest() {
    console.log('========================================');
    console.log('  炸金花连接稳定性测试');
    console.log('========================================\n');

    // 1. 创建5个测试玩家
    const names = ['测试A', '测试B', '测试C', '测试D', '测试E'];
    
    console.log('--- 第1步: 连接5个玩家 ---\n');
    for (const name of names) {
        const p = new TestPlayer(name);
        PLAYERS.push(p);
        try {
            await p.connect();
            // 先认证再登录
            p.send({ type: 'auth', username: name });
            await delay(300);
            p.send({ type: 'login', username: name, password: 'test123' });
            await delay(500);
        } catch(e) {
            log(name, `连接失败: ${e.message}`);
        }
    }
    
    await delay(2000);
    
    // 检查连接状态
    console.log('\n--- 第2步: 检查初始连接状态 ---\n');
    PLAYERS.forEach(p => {
        const status = p.isAlive() ? '✅ 在线' : '❌ 断开';
        log(p.name, `连接状态: ${status}, playerId: ${p.playerId}`);
    });

    // 2. 创建房间
    console.log('\n--- 第3步: 创建房间 ---\n');
    PLAYERS[0].send({ type: 'create_room', roomName: '测试房间', roomType: 'beginner', maxPlayers: 6, isPrivate: false });
    await delay(2000);

    // 3. 其他玩家加入
    console.log('\n--- 第4步: 其他玩家加入 ---\n');
    const roomId = PLAYERS[0].currentRoom;
    log('系统', `房间ID: ${roomId}`);
    for (let i = 1; i < PLAYERS.length; i++) {
        PLAYERS[i].send({ type: 'join_room', roomId });
        await delay(800);
    }
    await delay(2000);

    // 4. 所有玩家准备
    console.log('\n--- 第5步: 所有玩家准备 ---\n');
    for (const p of PLAYERS) {
        p.send({ type: 'toggle_ready' });
        await delay(500);
    }
    await delay(2000);

    // 5. 开始游戏
    console.log('\n--- 第6步: 开始游戏 ---\n');
    PLAYERS[0].send({ type: 'start_game' });
    
    // 6. 等待游戏进行，持续监控连接状态
    console.log('\n--- 第7步: 监控连接状态(30秒) ---\n');
    for (let i = 0; i < 30; i++) {
        await delay(1000);
        const aliveCount = PLAYERS.filter(p => p.isAlive()).length;
        const deadPlayers = PLAYERS.filter(p => !p.isAlive()).map(p => p.name);
        const maxNoMsg = Math.max(...PLAYERS.map(p => p.getNoMessageDuration()));
        
        if (deadPlayers.length > 0) {
            console.log(`[${i+1}s] 在线:${aliveCount}/5 ❌ 掉线:${deadPlayers.join(',')} 最大无消息:${Math.round(maxNoMsg/1000)}s`);
        } else {
            process.stdout.write(`[${i+1}s] 在线:${aliveCount}/5 ✅ 最大无消息:${Math.round(maxNoMsg/1000)}s\n`);
        }
    }

    // 7. 汇总结果
    console.log('\n========================================');
    console.log('  测试结果汇总');
    console.log('========================================\n');

    let allOk = true;
    PLAYERS.forEach(p => {
        const alive = p.isAlive();
        const status = alive ? '✅ 正常' : '❌ 掉线';
        console.log(`${p.name}: ${status}, 断开次数:${p.disconnectCount}, 最后消息:${Math.round(p.getNoMessageDuration()/1000)}秒前`);
        if (!alive) allOk = false;
    });

    console.log('\n--- 结论 ---\n');
    if (allOk) {
        console.log('✅✅✅ 所有玩家全程在线，没有掉线！测试通过！');
    } else {
        console.log('❌❌❌ 有玩家掉线，需要继续修复！');
        
        // 打印掉线玩家的最后日志
        PLAYERS.filter(p => !p.isAlive()).forEach(p => {
            console.log(`\n${p.name} 的相关日志:`);
            LOG.filter(l => l.includes(p.name)).slice(-10).forEach(l => console.log('  ' + l));
        });
    }

    // 清理
    PLAYERS.forEach(p => { try { p.ws.close(); } catch(e) {} });
    setTimeout(() => process.exit(0), 1000);
}

runTest().catch(e => {
    console.error('测试异常:', e);
    process.exit(1);
});
