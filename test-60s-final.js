const WebSocket = require('ws');

console.log('=== 60秒超时弃牌测试（最终版）===\n');

const clients = [];
const names = ['FinalTestA', 'FinalTestB'];
let roomId = null;
let readyCount = 0;
let gameStarted = false;
let gameOver = false;
let winner = null;
let foldReceived = false;

for (let i = 0; i < 2; i++) {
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
            console.log(`[${name}] 认证成功 playerId=${m.playerId}`);
            if (i === 0) {
                setTimeout(() => {
                    console.log(`[${name}] 创建房间`);
                    ws.send(JSON.stringify({ 
                        type: 'create_room', 
                        roomName: '超时测试', 
                        roomType: 'beginner', 
                        maxPlayers: 6, 
                        isPrivate: false 
                    }));
                }, 300);
            }
        }
        
        if (m.type === 'room_created') {
            roomId = m.roomId;
            console.log(`[${name}] 房间创建成功 ${roomId}`);
            // 玩家A准备
            setTimeout(() => {
                console.log(`[${name}] 发送准备`);
                ws.send(JSON.stringify({ type: 'toggle_ready' }));
            }, 200);
            // 玩家B加入
            setTimeout(() => {
                console.log(`[${names[1]}] 加入房间`);
                clients[1].send(JSON.stringify({ type: 'join_room', roomId }));
            }, 300);
        }
        
        if (m.type === 'joined_room') {
            console.log(`[${name}] 加入房间成功`);
            // 玩家B准备
            setTimeout(() => {
                console.log(`[${name}] 发送准备`);
                ws.send(JSON.stringify({ type: 'toggle_ready' }));
            }, 200);
        }
        
        if (m.type === 'player_ready') {
            console.log(`[${name}] 玩家准备 playerId=${m.playerId} readyCount=${m.readyCount}`);
            if (m.readyCount === 2 && i === 0 && !gameStarted) {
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
                    console.log(`[${name}] 跟注`);
                    ws.send(JSON.stringify({ type: 'call' }));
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
            console.log(`[${name}] 🗑️有人弃牌 playerId=${m.playerId} reason=${m.reason}`);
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

setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    console.log(`游戏开始: ${gameStarted ? '✅' : '❌'}`);
    console.log(`收到弃牌: ${foldReceived ? '✅' : '❌'}`);
    console.log(`游戏结束: ${gameOver ? '✅' : '❌'}`);
    console.log(`赢家: ${winner ? winner.name : '无'}`);
    
    if (gameOver && winner && winner.name === 'FinalTestA') {
        console.log('\n✅✅✅ 测试通过！超时弃牌后游戏正确结束并宣布赢家！');
    } else if (!gameStarted) {
        console.log('\n❌❌❌ 游戏未开始！');
    } else if (!foldReceived) {
        console.log('\n❌❌❌ 未收到弃牌消息！');
    } else if (!gameOver) {
        console.log('\n❌❌❌ 弃牌后游戏未结束！');
    } else {
        console.log(`\n❌❌❌ 赢家错误：${winner ? winner.name : '无'}`);
    }
    
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 90000);
