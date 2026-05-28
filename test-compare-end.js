const WebSocket = require('ws');

console.log('=== 比牌结束+下一局完整测试 ===\n');

const clients = [];
const names = ['EndA', 'EndB'];
let roomId = null;
let playerBId = null;
let phase = 0;
let gameOverReceived = false;
let roundResetReceived = false;
let newGameStarted = false;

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
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '结束测试', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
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
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0 && phase === 0) {
            setTimeout(() => ws.send(JSON.stringify({ type: 'start_game' })), 300);
        }
        
        if (m.type === 'game_started') {
            console.log(`[${name}] 🎮游戏开始 phase=${phase}`);
        }
        
        if (m.type === 'deal_cards') console.log(`[${name}] 发牌: ${m.cards.map(c => c.display).join(' ')}`);
        
        if (m.type === 'your_turn') {
            console.log(`[${name}] 轮到我 phase=${phase} actions=${m.actions.join(',')}`);
            setTimeout(() => {
                if (phase === 0) {
                    // 第一局：看牌→跟注→比牌
                    if (i === 0) {
                        if (m.actions.includes('look')) {
                            ws.send(JSON.stringify({ type: 'look_cards' }));
                        } else if (m.actions.includes('compare') && playerBId) {
                            console.log(`[${name}] ★发起比牌！`);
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
                } else if (phase === 1) {
                    // 第二局：准备
                    ws.send(JSON.stringify({ type: 'call' }));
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
            console.log(`[${name}] 🔥比牌结果 winner=${m.winnerId} gameOver=${m.gameOver}`);
        }
        
        if (m.type === 'game_over') {
            gameOverReceived = true;
            console.log(`[${name}] 🏆游戏结束！赢家=${m.winner?.name} 筹码=${m.winner?.chips}`);
            if (m.allPlayers) {
                m.allPlayers.forEach(p => console.log(`    ${p.name}: finalChips=${p.finalChips}`));
            }
        }
        
        if (m.type === 'round_reset') {
            roundResetReceived = true;
            phase = 1;
            console.log(`[${name}] 🔄round_reset 收到！准备下一局`);
            // 收到round_reset后自动准备
            setTimeout(() => {
                ws.send(JSON.stringify({ type: 'toggle_ready' }));
                console.log(`[${name}] 发送准备`);
            }, 500);
        }
        
        if (m.type === 'player_ready' && m.readyCount === 2 && phase === 1 && i === 0) {
            setTimeout(() => {
                console.log(`[${name}] 开始第二局！`);
                ws.send(JSON.stringify({ type: 'start_game' }));
            }, 300);
        }
        
        if (m.type === 'game_started' && phase === 1) {
            newGameStarted = true;
            console.log(`[${name}] 🎮🎮第二局游戏开始！`);
        }
        
        if (m.type === 'error') console.log(`[${name}] 错误: ${m.message}`);
    });
}

setTimeout(() => {
    console.log('\n=== 最终结果 ===');
    console.log(`比牌后收到game_over: ${gameOverReceived ? '✅' : '❌'}`);
    console.log(`收到round_reset: ${roundResetReceived ? '✅' : '❌'}`);
    console.log(`第二局开始: ${newGameStarted ? '✅' : '❌'}`);
    
    if (gameOverReceived && roundResetReceived && newGameStarted) {
        console.log('\n✅✅✅ 全部通过！比牌→结束→下一局 流程正确！');
    } else {
        console.log('\n❌ 流程不完整');
        if (!gameOverReceived) console.log('  缺少: game_over');
        if (!roundResetReceived) console.log('  缺少: round_reset');
        if (!newGameStarted) console.log('  缺少: 第二局开始');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch {} });
    process.exit(0);
}, 25000);
