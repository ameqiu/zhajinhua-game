const WebSocket = require('ws');

console.log('=== 比牌结束游戏测试 ===\n');

const clients = [];
const names = ['CompareA', 'CompareB'];
let roomId = null;
let gameStarted = false;
let gameOver = false;
let winner = null;
let compareResult = null;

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
        
        if (m.type === 'auth_success' && i === 0) {
            setTimeout(() => {
                ws.send(JSON.stringify({ 
                    type: 'create_room', 
                    roomName: '比牌测试', 
                    roomType: 'beginner', 
                    maxPlayers: 6, 
                    isPrivate: false 
                }));
            }, 300);
        }
        
        if (m.type === 'room_created') {
            roomId = m.roomId;
            console.log(`[${name}] 房间创建成功`);
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 200);
            setTimeout(() => clients[1].send(JSON.stringify({ type: 'join_room', roomId })), 300);
        }
        
        if (m.type === 'joined_room') {
            console.log(`[${name}] 加入房间`);
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 200);
        }
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0) {
            setTimeout(() => {
                console.log(`[${name}] 开始游戏`);
                ws.send(JSON.stringify({ type: 'start_game' }));
            }, 500);
        }
        
        if (m.type === 'game_started') {
            gameStarted = true;
            console.log(`[${name}] 🎮游戏开始`);
        }
        
        if (m.type === 'deal_cards') {
            console.log(`[${name}] 收到手牌: ${m.cards.map(c => c.display).join(' ')}`);
        }
        
        if (m.type === 'your_turn') {
            console.log(`[${name}] 轮到我 actions=${m.actions.join(',')}`);
            if (i === 0) {
                // 玩家A先看牌，然后比牌
                setTimeout(() => {
                    console.log(`[${name}] 看牌`);
                    ws.send(JSON.stringify({ type: 'look_cards' }));
                }, 500);
            } else {
                // 环家B也看牌
                setTimeout(() => {
                    console.log(`[${name}] 看牌`);
                    ws.send(JSON.stringify({ type: 'look_cards' }));
                }, 500);
            }
        }
        
        if (m.type === 'cards_looked') {
            console.log(`[${name}] 看牌成功 handType=${m.handType}`);
            // 玩家A看牌后跟注一轮，第2回合比牌
            if (i === 0 && m.handType) {
                setTimeout(() => {
                    console.log(`[${name}] 跟注`);
                    ws.send(JSON.stringify({ type: 'call' }));
                }, 500);
            }
        }
        
        if (m.type === 'turn_changed') {
            console.log(`[${name}] 回合切换 -> ${m.playerName}`);
        }
        
        if (m.type === 'player_called') {
            console.log(`[${name}] 有人跟注`);
        }
        
        if (m.type === 'compare_result') {
            compareResult = m;
            console.log(`[${name}] 🔥比牌结果！winnerId=${m.winnerId} loserId=${m.loserId} gameOver=${m.gameOver || '未设置'} shouldContinue=${m.shouldContinue}`);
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
}

setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    console.log(`游戏开始: ${gameStarted ? '✅' : '❌'}`);
    console.log(`比牌结果: ${compareResult ? '✅' : '❌'}`);
    if (compareResult) {
        console.log(`  winnerId: ${compareResult.winnerId}`);
        console.log(`  gameOver: ${compareResult.gameOver}`);
    }
    console.log(`游戏结束: ${gameOver ? '✅' : '❌'}`);
    console.log(`赢家: ${winner ? winner.name : '无'}`);
    
    if (gameOver && winner) {
        console.log('\n✅ 比牌后游戏正确结束！');
    } else if (!gameOver) {
        console.log('\n❌ 比牌后游戏未结束！');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 30000);
