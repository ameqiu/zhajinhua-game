const WebSocket = require('ws');

console.log('=== 60秒超时弃牌测试（修正版）===\n');

const clients = [];
const names = ['玩家A', '玩家B'];
let roomId = null;
let gameStarted = false;
let gameOver = false;
let winner = null;
let foldReceived = false;
let playerCount = 0;

function createPlayer(i) {
    const name = names[i];
    const ws = new WebSocket('ws://localhost:3001');
    clients.push(ws);

    ws.on('open', () => {
        console.log(`[${name}] 连接成功`);
        ws.send(JSON.stringify({ type: 'auth', username: name }));
    });

    ws.on('message', (d) => {
        const m = JSON.parse(d);
        
        if (m.type === 'auth_success') {
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ 
                        type: 'create_room', 
                        roomName: '超时测试', 
                        roomType: 'beginner', 
                        maxPlayers: 6, 
                        isPrivate: false 
                    }));
                }, 500);
            } else {
                // 玩家B等待房间ID后加入
            }
        }
        
        if (m.type === 'room_created') {
            roomId = m.roomId;
            console.log(`[${name}] 创建房间 ${roomId}`);
            // 玩家B加入
            setTimeout(() => {
                clients[1].send(JSON.stringify({ type: 'join_room', roomId }));
            }, 300);
        }
        
        if (m.type === 'joined_room') {
            console.log(`[${name}] 加入房间`);
            playerCount++;
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 200);
        }
        
        if (m.type === 'player_ready') {
            console.log(`[${name}] 准备就绪 readyCount=${m.readyCount}/${m.totalPlayers}`);
            if (m.readyCount === 2 && i === 0) {
                setTimeout(() => {
                    console.log(`[${name}] 开始游戏`);
                    ws.send(JSON.stringify({ type: 'start_game' }));
                }, 500);
            }
        }
        
        if (m.type === 'game_started') {
            gameStarted = true;
            console.log(`[${name}] 🎮游戏开始`);
        }
        
        if (m.type === 'deal_cards') {
            console.log(`[${name}] 收到手牌`);
        }
        
        if (m.type === 'your_turn') {
            console.log(`[${name}] ⏰轮到我 timeout=${m.timeout}秒`);
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'call' }));
                    console.log(`[${name}] 跟注`);
                }, 1000);
            } else {
                console.log(`[${name}] 不操作，等待超时弃牌...`);
            }
        }
        
        if (m.type === 'turn_changed') {
            console.log(`[${name}] 回合切换 -> ${m.playerName}`);
        }
        
        if (m.type === 'player_folded') {
            foldReceived = true;
            console.log(`[${name}] 🗑️有人弃牌 playerId=${m.playerId} reason=${m.reason || '主动'}`);
        }
        
        if (m.type === 'player_called') {
            console.log(`[${name}] 有人跟注`);
        }
        
        if (m.type === 'game_over') {
            gameOver = true;
            winner = m.winner;
            console.log(`[${name}] 🏆游戏结束！赢家=${m.winner && m.winner.name} reason=${m.reason}`);
        }
        
        if (m.type === 'error') {
            console.log(`[${name}] 错误: ${m.message}`);
        }
    });

    ws.on('close', () => console.log(`[${name}] 连接关闭`));
    ws.on('error', (e) => console.log(`[${name}] 错误: ${e.message}`));
}

// 创建两个玩家
createPlayer(0);
setTimeout(() => createPlayer(1), 100);

// 90秒后检查结果
setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    console.log(`游戏开始: ${gameStarted ? '✅' : '❌'}`);
    console.log(`收到弃牌: ${foldReceived ? '✅' : '❌'}`);
    console.log(`游戏结束: ${gameOver ? '✅' : '❌'}`);
    console.log(`赢家: ${winner ? winner.name : '无'}`);
    
    if (gameOver && winner && winner.name === '玩家A') {
        console.log('\n✅✅✅ 测试通过！');
    } else if (!gameOver) {
        console.log('\n❌❌❌ 游戏未结束！');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 90000);
