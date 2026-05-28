const WebSocket = require('ws');

console.log('=== 比牌结算完整验证 ===\n');

const clients = [];
const names = ['SettleA', 'SettleB'];
let roomId = null;
let playerBId = null;
let gameOverData = null;
let roundResetData = null;
let newGameStarted = false;

for (let i = 0; i < 2; i++) {
    const name = names[i];
    const ws = new WebSocket('ws://localhost:3001');
    clients.push(ws);

    ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', username: name }));
    });

    ws.on('message', (d) => {
        const m = JSON.parse(d);
        
        if (m.type === 'auth_success') {
            if (i === 1) playerBId = m.playerId;
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '结算测试', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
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
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0 && !gameOverData) {
            setTimeout(() => ws.send(JSON.stringify({ type: 'start_game' })), 300);
        }
        
        if (m.type === 'your_turn' && !gameOverData) {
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
            }, 300);
        }
        
        if (m.type === 'cards_info') {
            setTimeout(() => ws.send(JSON.stringify({ type: 'call' })), 200);
        }
        
        if (m.type === 'compare_result' && i === 0) {
            console.log(`比牌结果: winner=${m.winnerId} gameOver=${m.gameOver} pot=${m.pot}`);
        }
        
        if (m.type === 'game_over' && i === 0) {
            gameOverData = m;
            console.log(`\n=== 结算结果 ===`);
            console.log(`赢家: ${m.winner?.name} 筹码=${m.winner?.chips}`);
            console.log(`底池: ${m.pot} 原因: ${m.reason}`);
            if (m.allPlayers) {
                m.allPlayers.forEach(p => {
                    console.log(`  ${p.name}: finalChips=${p.finalChips} handType=${p.handType?.name}`);
                });
            }
        }
        
        if (m.type === 'round_reset' && i === 0) {
            roundResetData = m;
            console.log(`\n=== round_reset ===`);
            console.log(`room.status=${m.room?.status} pot=${m.room?.pot}`);
            if (m.room?.players) {
                m.room.players.forEach(p => {
                    console.log(`  ${p.name}: chips=${p.chips} isReady=${p.isReady} hasFolded=${p.hasFolded}`);
                });
            }
            // 自动准备
            setTimeout(() => {
                ws.send(JSON.stringify({ type: 'toggle_ready' }));
                clients[1].send(JSON.stringify({ type: 'toggle_ready' }));
            }, 500);
        }
        
        if (m.type === 'player_ready' && m.readyCount === 2 && i === 0 && gameOverData) {
            setTimeout(() => {
                ws.send(JSON.stringify({ type: 'start_game' }));
                console.log('开始第二局');
            }, 300);
        }
        
        if (m.type === 'game_started' && gameOverData) {
            newGameStarted = true;
            console.log('第二局已开始');
        }
    });
}

setTimeout(() => {
    console.log('\n=== 最终验证 ===');
    if (gameOverData) {
        const w = gameOverData.winner;
        const totalChips = gameOverData.allPlayers.reduce((sum, p) => sum + p.finalChips, 0);
        console.log(`结算: ${w.name}赢得${gameOverData.pot}筹码`);
        console.log(`总筹码守恒: ${totalChips} (应为20000)`);
        console.log(`round_reset: ${roundResetData ? '✅' : '❌'}`);
        console.log(`第二局: ${newGameStarted ? '✅' : '❌'}`);
        
        if (roundResetData && roundResetData.room?.status === 'waiting' && newGameStarted) {
            console.log('\n✅✅✅ 全部正确！比牌→结算→重置→下一局');
        } else {
            console.log('\n❌ 存在问题');
        }
    } else {
        console.log('❌ 没有收到game_over');
    }
    
    clients.forEach(ws => { try { ws.close(); } catch {} });
    process.exit(0);
}, 15000);
