const WebSocket = require('ws');

const clients = [];
const names = ['玩家22', '玩家11'];

for (let i = 0; i < 2; i++) {
    const name = names[i];
    const ws = new WebSocket('ws://localhost:3001');
    let roomId = null;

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
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '测试房间', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
                }, 500);
            }
        }
        if (m.type === 'room_created') {
            roomId = m.roomId || (m.room && m.room.id);
            console.log(`[${name}] 创建房间 ${roomId}`);
            setTimeout(() => clients[1].send(JSON.stringify({ type: 'join_room', roomId })), 500);
        }
        if (m.type === 'joined_room') {
            console.log(`[${name}] 加入房间`);
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 300);
        }
        if (m.type === 'player_ready') {
            console.log(`[${name}] 准备状态: ${m.readyCount}/${m.totalPlayers} (playerId=${m.playerId})`);
            // 房主在所有人都准备好时开始游戏
            if (m.readyCount === 2 && i === 0) {
                setTimeout(() => {
                    console.log(`[${name}] 发送开始游戏`);
                    ws.send(JSON.stringify({ type: 'start_game' }));
                }, 1000);
            }
        }
        if (m.type === 'game_started') console.log(`[${name}] 🎮游戏开始`);
        if (m.type === 'deal_cards') console.log(`[${name}] 收到手牌`);
        if (m.type === 'your_turn') {
            console.log(`[${name}] ⏰轮到我操作 timeout=${m.timeout}秒`);
            if (i === 0) {
                // 玩家22立即跟注
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'call' }));
                    console.log(`[${name}] 跟注`);
                }, 1000);
            } else {
                // 玩家11什么都不做，等超时弃牌
                console.log(`[${name}] 不操作，等待超时弃牌...`);
            }
        }
        if (m.type === 'turn_changed') {
            console.log(`[${name}] 回合切换，轮到 ${m.playerName}`);
        }
        if (m.type === 'player_folded') {
            console.log(`[${name}] 有人弃牌 playerId=${m.playerId} reason=${m.reason || '主动'}`);
        }
        if (m.type === 'player_called') {
            console.log(`[${name}] 有人跟注`);
        }
        if (m.type === 'game_over') {
            console.log(`[${name}] 🏆游戏结束！赢家=${m.winner && m.winner.name} 底池=${m.pot}`);
        }
        if (m.type === 'error') console.log(`[${name}] 错误: ${m.message}`);
    });

    ws.on('close', (code, reason) => {
        console.log(`[${name}] ❌连接关闭 code=${code} reason=${reason.toString() || '无'}`);
    });

    ws.on('error', (e) => console.log(`[${name}] 连接错误: ${e.message}`));

    clients.push(ws);
}

// 70秒后检查结果
setTimeout(() => {
    console.log('\n=== 测试结果 ===');
    clients.forEach((ws, i) => {
        const state = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][ws.readyState];
        console.log(`[${names[i]}] 状态=${state}`);
    });
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 70000);

console.log('测试开始: 2人游戏，玩家11超时不操作应该弃牌，玩家22获胜');
