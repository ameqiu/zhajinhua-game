const WebSocket = require('ws');

console.log('=== 比牌结束游戏测试（简化版）===\n');

const clients = [];
const names = ['TestA', 'TestB'];
let roomId = null;
let playerBId = null;
let compareResult = null;
let gameOver = false;
let winner = null;

for (let i = 0; i < 2; i++) {
    const name = names[i];
    const ws = new WebSocket('ws://localhost:3001');
    clients.push(ws);

    ws.on('open', () => {
        console.log(`[${name}] 连接`);
        ws.send(JSON.stringify({ type: 'auth', username: name }));
    });

    ws.on('message', (d) => {
        const m = JSON.parse(d);
        
        if (m.type === 'auth_success') {
            if (i === 1) playerBId = m.playerId;
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '比牌测试', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
                }, 200);
            }
        }
        
        if (m.type === 'room_created') {
            roomId = m.roomId;
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 100);
            setTimeout(() => clients[1].send(JSON.stringify({ type: 'join_room', roomId })), 150);
        }
        
        if (m.type === 'joined_room') {
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 100);
        }
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0) {
            setTimeout(() => ws.send(JSON.stringify({ type: 'start_game' })), 300);
        }
        
        if (m.type === 'game_started') console.log(`[${name}] 游戏开始`);
        
        if (m.type === 'deal_cards') console.log(`[${name}] 发牌: ${m.cards.map(c => c.display).join(' ')}`);
        
        if (m.type === 'your_turn') {
            console.log(`[${name}] 轮到我 actions=${m.actions.join(',')}`);
            
            setTimeout(() => {
                if (i === 0) {
                    if (m.actions.includes('look')) {
                        console.log(`[${name}] 发送 look_cards`);
                        ws.send(JSON.stringify({ type: 'look_cards' }));
                    } else if (m.actions.includes('compare') && playerBId) {
                        console.log(`[${name}] 发送 compare targetId=${playerBId}`);
                        ws.send(JSON.stringify({ type: 'compare', targetId: playerBId }));
                    } else {
                        console.log(`[${name}] 发送 call`);
                        ws.send(JSON.stringify({ type: 'call' }));
                    }
                } else {
                    if (m.actions.includes('look')) {
                        console.log(`[${name}] 发送 look_cards`);
                        ws.send(JSON.stringify({ type: 'look_cards' }));
                    } else {
                        console.log(`[${name}] 发送 call`);
                        ws.send(JSON.stringify({ type: 'call' }));
                    }
                }
            }, 500);
        }
        
        if (m.type === 'cards_info') {
            console.log(`[${name}] 看牌成功 hand=${m.handType}`);
            // 看牌后直接跟注
            setTimeout(() => {
                ws.send(JSON.stringify({ type: 'call' }));
                console.log(`[${name}] 看牌后跟注`);
            }, 300);
        }
        if (m.type === 'turn_changed') console.log(`[${name}] 切换回合 -> ${m.playerName}`);
        if (m.type === 'player_called') console.log(`[${name}] 有人跟注`);
        
        if (m.type === 'compare_result') {
            compareResult = m;
            console.log(`[${name}] 比牌结果 winner=${m.winnerId} gameOver=${m.gameOver}`);
        }
        
        if (m.type === 'game_over') {
            gameOver = true;
            winner = m.winner;
            console.log(`[${name}] 游戏结束 赢家=${m.winner?.name}`);
        }
        
        if (m.type === 'error') console.log(`[${name}] 错误: ${m.message}`);
    });
}

setTimeout(() => {
    console.log('\n=== 结果 ===');
    console.log(`比牌: ${compareResult ? '✅' : '❌'}`);
    console.log(`游戏结束: ${gameOver ? '✅' : '❌'}`);
    console.log(`赢家: ${winner?.name || '无'}`);
    
    if (gameOver && winner) {
        console.log('\n✅✅✅ 通过！');
    } else {
        console.log('\n❌❌❌ 失败！');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch {} });
    process.exit(0);
}, 20000);
