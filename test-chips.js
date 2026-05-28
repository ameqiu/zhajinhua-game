const WebSocket = require('ws');

console.log('=== 比牌筹码测试 ===\n');

const clients = [];
const names = ['ChipTestA', 'ChipTestB'];
let roomId = null;
let playerBId = null;
let gameOverData = null;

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
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '筹码测试', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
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
        
        if (m.type === 'game_started') {
            console.log(`[${name}] 游戏开始`);
        }
        
        if (m.type === 'deal_cards') console.log(`[${name}] 发牌: ${m.cards.map(c => c.display).join(' ')}`);
        
        if (m.type === 'your_turn') {
            setTimeout(() => {
                if (i === 0) {
                    if (m.actions.includes('look')) {
                        ws.send(JSON.stringify({ type: 'look_cards' }));
                    } else if (m.actions.includes('compare') && playerBId) {
                        console.log(`[${name}] 发起比牌`);
                        ws.send(JSON.stringify({ type: 'compare', targetId: playerBId }));
                    } else {
                        ws.send(JSON.stringify({ type: 'call' }));
                    }
                } else {
                    if (m.actions.includes('look')) {
                        ws.send(JSON.stringify({ type: 'look_cards' }));
                    } else {
                        ws.send(JSON.stringify({ type: 'call' }));
                    }
                }
            }, 500);
        }
        
        if (m.type === 'cards_info') {
            console.log(`[${name}] 看牌 hand=${m.handType?.name}`);
            setTimeout(() => ws.send(JSON.stringify({ type: 'call' })), 300);
        }
        
        if (m.type === 'turn_changed') console.log(`[${name}] 切换 -> ${m.playerName}`);
        if (m.type === 'player_called') console.log(`[${name}] 有人跟注`);
        
        if (m.type === 'compare_result') {
            console.log(`[${name}] 比牌结果 winner=${m.winnerId} gameOver=${m.gameOver} pot=${m.pot}`);
        }
        
        if (m.type === 'game_over') {
            gameOverData = m;
            console.log(`[${name}] 🏆游戏结束！`);
            console.log(`  赢家: ${m.winner?.name} chips=${m.winner?.chips}`);
            console.log(`  底池: ${m.pot}`);
            console.log(`  allPlayers:`);
            if (m.allPlayers) {
                m.allPlayers.forEach(p => {
                    console.log(`    ${p.name}: finalChips=${p.finalChips}`);
                });
            }
        }
        
        if (m.type === 'round_reset') {
            console.log(`[${name}] 🔄新一局准备`);
        }
        
        if (m.type === 'error') console.log(`[${name}] 错误: ${m.message}`);
    });
}

setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    if (gameOverData) {
        const winner = gameOverData.winner;
        console.log(`赢家: ${winner?.name} 筹码: ${winner?.chips}`);
        console.log(`底池: ${gameOverData.pot}`);
        if (gameOverData.allPlayers) {
            gameOverData.allPlayers.forEach(p => console.log(`  ${p.name}: finalChips=${p.finalChips}`));
        }
        console.log('\n✅ 比牌后筹码测试完成');
    } else {
        console.log('❌ 没有收到game_over');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch {} });
    process.exit(0);
}, 15000);
