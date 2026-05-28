const WebSocket = require('ws');

console.log('=== 调试测试 ===\n');

const ws = new WebSocket('ws://localhost:3001');
let allMessages = [];

ws.on('open', () => {
    console.log('[连接成功]');
    ws.send(JSON.stringify({ type: 'auth', username: '测试玩家' }));
});

ws.on('message', (d) => {
    const m = JSON.parse(d);
    allMessages.push(m);
    console.log(`[收到消息] ${JSON.stringify(m, null, 2).substring(0, 200)}`);
    
    if (m.type === 'auth_success') {
        setTimeout(() => {
            ws.send(JSON.stringify({ 
                type: 'create_room', 
                roomName: '测试房', 
                roomType: 'beginner', 
                maxPlayers: 6, 
                isPrivate: false 
            }));
        }, 300);
    }
    
    if (m.type === 'room_created') {
        console.log('[房间创建成功]');
        setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 500);
    }
    
    if (m.type === 'joined_room') {
        console.log('[加入房间]');
        setTimeout(() => ws.send(JSON.stringify({ type: 'toggle_ready' })), 500);
    }
    
    if (m.type === 'player_ready') {
        console.log(`[玩家准备] readyCount=${m.readyCount}, totalPlayers=${m.totalPlayers}`);
    }
});

ws.on('error', (e) => console.log('[错误]', e.message));

setTimeout(() => {
    console.log('\n=== 所有收到的消息类型 ===');
    allMessages.forEach(m => console.log(m.type));
    ws.close();
    process.exit(0);
}, 5000);
