const WebSocket = require('ws');
const clients = [];
const names = ['A', 'B', 'C'];

for (let i = 0; i < 3; i++) {
    const name = names[i];
    const ws = new WebSocket('ws://localhost:3001');
    let inRoom = false;
    let roomId = null;

    ws.on('open', () => {
        console.log(`[${name}] 连接成功`);
        ws.send(JSON.stringify({ type: 'auth', username: '测试' + name }));
    });

    ws.on('message', (d) => {
        const m = JSON.parse(d);
        if (m.type === 'auth_success') {
            console.log(`[${name}] auth成功 pid=${m.playerId}`);
            if (i === 0) {
                setTimeout(() => {
                    ws.send(JSON.stringify({ type: 'create_room', roomName: '掉线测试', roomType: 'beginner', maxPlayers: 6, isPrivate: false }));
                }, 1000);
            }
        }
        if (m.type === 'room_created') {
            roomId = m.roomId || (m.room && m.room.id);
            console.log(`[${name}] 创建房间 ${roomId}`);
            setTimeout(() => clients[1].send(JSON.stringify({ type: 'join_room', roomId })), 500);
            setTimeout(() => clients[2].send(JSON.stringify({ type: 'join_room', roomId })), 1000);
        }
        if (m.type === 'joined_room') {
            inRoom = true;
            console.log(`[${name}] 加入房间`);
            setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 500);
        }
        if (m.type === 'player_ready') {
            console.log(`[${name}] 准备:${m.readyCount}/${m.totalPlayers}`);
            if (m.readyCount === 3 && i === 0) {
                setTimeout(() => ws.send(JSON.stringify({ type: 'start_game' })), 500);
            }
        }
        if (m.type === 'game_started') console.log(`[${name}] 🎮游戏开始!`);
        if (m.type === 'deal_cards') console.log(`[${name}] 收到手牌`);
        if (m.type === 'your_turn') {
            console.log(`[${name}] ⏰轮到我! timeout=${m.timeout}`);
            setTimeout(() => {
                if (ws.readyState === 1) {
                    ws.send(JSON.stringify({ type: 'call' }));
                    console.log(`[${name}] 跟注`);
                }
            }, 2000);
        }
        if (m.type === 'player_folded') console.log(`[${name}] 有人弃牌 playerId=${m.playerId}`);
        if (m.type === 'player_called') console.log(`[${name}] 有人跟注`);
        if (m.type === 'game_over') console.log(`[${name}] 🏆游戏结束`);
        if (m.type === 'kicked_by_new_login') console.log(`[${name}] ❌❌❌被踢出!重复登录!`);
        if (m.type === 'error') console.log(`[${name}] 错误: ${m.message}`);
    });

    ws.on('close', (code, reason) => {
        const r = reason.toString() || '无';
        console.log(`[${name}] ❌❌❌连接关闭! code=${code} reason=${r}`);
    });

    ws.on('error', (e) => console.log(`[${name}] 连接错误: ${e.message}`));

    clients.push(ws);
}

setTimeout(() => {
    console.log('\n=== 25秒后最终状态 ===');
    clients.forEach((ws, i) => {
        const state = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][ws.readyState];
        console.log(`[${names[i]}] 状态=${state}`);
    });
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 25000);
