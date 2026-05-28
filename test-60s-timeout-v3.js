const WebSocket = require('ws');

console.log('=== 60秒超时弃牌测试（v3）===\n');

const clients = [];
const names = ['TimeoutTestA', 'TimeoutTestB'];
let roomId = null;
let gameStarted = false;
let gameOver = false;
let winner = null;
let foldReceived = false;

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
        
        // 打印所有消息类型
        if (['room_created', 'joined_room', 'player_ready', 'game_started', 'your_turn', 
             'player_folded', 'game_over', 'error'].includes(m.type)) {
            console.log(`[${name}] ${m.type}: ${JSON.stringify(m).substring(0, 150)}`);
        }
        
        if (m.type === 'auth_success' && i === 0) {
            setTimeout(() => {
                ws.send(JSON.stringify({ 
                    type: 'create_room', 
                    roomName: '超时测试', 
                    roomType: 'beginner', 
                    maxPlayers: 6, 
                    isPrivate: false 
                }));
            }, 500);
        }
        
        if (m.type === 'room_created') {
            roomId = m.roomId;
            setTimeout(() => {
                clients[1].send(JSON.stringify({ type: 'join_room', roomId }));
            }, 300);
        }
        
        if (m.type === 'joined_room') {
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 300);
        }
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0) {
            setTimeout(() => {
                ws.send(JSON.stringify({ type: 'start_game' }));
            }, 500);
        }
        
        if (m.type === 'game_started') {
            gameStarted = true;
        }
        
        if (m.type === 'your_turn') {
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'call' }));
                    console.log(`[${name}] 跟注`);
                }, 1000);
            } else {
                console.log(`[${name}] 等待超时弃牌...`);
            }
        }
        
        if (m.type === 'player_folded') {
            foldReceived = true;
        }
        
        if (m.type === 'game_over') {
            gameOver = true;
            winner = m.winner;
        }
    });
}

createPlayer(0);
setTimeout(() => createPlayer(1), 100);

setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    console.log(`游戏开始: ${gameStarted ? '✅' : '❌'}`);
    console.log(`收到弃牌: ${foldReceived ? '✅' : '❌'}`);
    console.log(`游戏结束: ${gameOver ? '✅' : '❌'}`);
    console.log(`赢家: ${winner ? winner.name : '无'}`);
    
    if (gameOver && winner && winner.name === 'TimeoutTestA') {
        console.log('\n✅✅✅ 测试通过！');
    } else if (!gameOver) {
        console.log('\n❌❌❌ 游戏未结束！');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 90000);
