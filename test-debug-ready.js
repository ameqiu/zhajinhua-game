const WebSocket = require('ws');

console.log('=== 调试准备流程 ===\n');

const clients = [];
const names = ['TestPlayerA', 'TestPlayerB'];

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
        
        // 打印关键消息
        if (['auth_success', 'room_created', 'joined_room', 'player_ready', 'error'].includes(m.type)) {
            console.log(`[${name}] ${m.type}: ${JSON.stringify(m)}`);
        }
        
        if (m.type === 'auth_success') {
            console.log(`[${name}] playerId=${m.playerId}`);
            if (i === 0) {
                setTimeout(() => {
                    console.log(`[${name}] 发送 create_room`);
                    ws.send(JSON.stringify({ 
                        type: 'create_room', 
                        roomName: '调试房间', 
                        roomType: 'beginner', 
                        maxPlayers: 6, 
                        isPrivate: false 
                    }));
                }, 500);
            }
        }
        
        if (m.type === 'room_created') {
            const roomId = m.roomId;
            setTimeout(() => {
                console.log(`[${names[1]}] 发送 join_room`);
                clients[1].send(JSON.stringify({ type: 'join_room', roomId }));
            }, 300);
        }
        
        if (m.type === 'joined_room') {
            console.log(`[${name}] 准备发送 toggle_ready`);
            setTimeout(() => {
                console.log(`[${name}] 发送 toggle_ready`);
                ws.send(JSON.stringify({ type: 'toggle_ready' }));
            }, 300);
        }
    });
}

setTimeout(() => {
    console.log('\n测试结束');
    clients.forEach(ws => { try { ws.close(); } catch (e) { } });
    process.exit(0);
}, 8000);
