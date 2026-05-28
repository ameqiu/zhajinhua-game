/**
 * 炸金花 Pro 2.0 - 自动化测试脚本
 * 模拟3个玩家进行完整游戏流程
 */

const WebSocket = require('ws');

const SERVER_URL = 'ws://localhost:3001';
const DELAY = 1000; // 操作间隔

// 测试玩家（使用唯一名称）
const timestamp = Date.now().toString().slice(-4);
const players = [
    { name: `玩家A_${timestamp}`, id: null, ws: null },
    { name: `玩家B_${timestamp}`, id: null, ws: null },
    { name: `玩家C_${timestamp}`, id: null, ws: null }
];

let roomId = null;
let testResults = [];

function log(msg, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const prefix = type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️';
    console.log(`[${timestamp}] ${prefix} ${msg}`);
    testResults.push({ time: timestamp, msg, type });
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// 创建WebSocket连接
function createConnection(playerIndex) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(SERVER_URL);
        const player = players[playerIndex];
        player.ws = ws;
        
        ws.on('open', () => {
            log(`玩家${playerIndex + 1} 已连接`);
            resolve(ws);
        });
        
        ws.on('message', (data) => {
            try {
                const msg = JSON.parse(data);
                handleMessage(playerIndex, msg);
            } catch (e) {
                log(`玩家${playerIndex + 1} 消息解析错误: ${e.message}`, 'error');
            }
        });
        
        ws.on('error', (err) => {
            log(`玩家${playerIndex + 1} 连接错误: ${err.message}`, 'error');
            reject(err);
        });
        
        ws.on('close', () => {
            log(`玩家${playerIndex + 1} 连接关闭`);
        });
    });
}

// 发送消息
function send(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    }
}

// 处理消息
function handleMessage(playerIndex, msg) {
    const player = players[playerIndex];
    
    switch (msg.type) {
        case 'auth_success':
            player.id = msg.playerId;
            log(`玩家${playerIndex + 1}(${player.name}) 认证成功, ID: ${msg.playerId}`, 'success');
            break;
            
        case 'auth_failed':
            log(`玩家${playerIndex + 1} 认证失败: ${msg.message}`, 'error');
            break;
            
        case 'room_created':
            if (msg.success) {
                roomId = msg.room.id;
                log(`玩家${playerIndex + 1} 创建房间成功: ${msg.room.name}(${roomId})`, 'success');
            }
            break;
            
        case 'joined_room':
            log(`玩家${playerIndex + 1} 加入房间成功: ${msg.room.name}`, 'success');
            break;
            
        case 'player_joined':
            log(`玩家${playerIndex + 1} 看到新玩家加入: ${msg.player.name}`);
            break;
            
        case 'game_started':
            log(`玩家${playerIndex + 1} 游戏开始！底池: ${msg.pot}`, 'success');
            break;
            
        case 'deal_cards':
            log(`玩家${playerIndex + 1} 收到手牌: ${msg.cards.map(c => c.suit + c.rank).join(' ')}`);
            break;
            
        case 'your_turn':
            log(`玩家${playerIndex + 1} 轮到行动，可用操作: ${msg.actions.join(', ')}`);
            handlePlayerTurn(playerIndex, msg.actions);
            break;
            
        case 'game_over':
            log(`玩家${playerIndex + 1} 游戏结束，赢家: ${msg.winner.name}(${msg.winner.handType?.name || '未知'})`, 'success');
            break;
            
        case 'error':
            log(`玩家${playerIndex + 1} 错误: ${msg.message}`, 'error');
            break;
    }
}

// 处理玩家回合
async function handlePlayerTurn(playerIndex, actions) {
    await delay(500);
    const ws = players[playerIndex].ws;
    
    // 随机选择操作
    const action = actions[Math.floor(Math.random() * actions.length)];
    
    switch (action) {
        case 'look':
            send(ws, { type: 'look_cards' });
            log(`玩家${playerIndex + 1} 选择看牌`);
            break;
        case 'call':
            send(ws, { type: 'call' });
            log(`玩家${playerIndex + 1} 选择跟注`);
            break;
        case 'raise':
            send(ws, { type: 'raise', amount: 100 });
            log(`玩家${playerIndex + 1} 选择加注`);
            break;
        case 'fold':
            send(ws, { type: 'fold' });
            log(`玩家${playerIndex + 1} 选择弃牌`);
            break;
        case 'allin':
            send(ws, { type: 'allin' });
            log(`玩家${playerIndex + 1} 选择梭哈！`);
            break;
    }
}

// 主测试流程
async function runTest() {
    log('=== 炸金花 Pro 2.0 自动化测试开始 ===');
    
    try {
        // 1. 连接所有玩家
        log('步骤1: 连接3个玩家...');
        await Promise.all([
            createConnection(0),
            createConnection(1),
            createConnection(2)
        ]);
        await delay(DELAY);
        
        // 2. 认证所有玩家
        log('步骤2: 认证所有玩家...');
        players.forEach((p, i) => {
            send(p.ws, { type: 'auth', username: p.name });
        });
        await delay(DELAY);
        
        // 3. 玩家1创建房间
        log('步骤3: 玩家1创建房间...');
        send(players[0].ws, {
            type: 'create_room',
            name: '测试房间',
            roomType: 'beginner',
            maxPlayers: 5,
            password: ''
        });
        await delay(DELAY * 3);
        
        if (!roomId) {
            log('房间创建失败! 重试一次...', 'warning');
            // 重试创建房间
            send(players[0].ws, {
                type: 'create_room',
                name: '测试房间2',
                roomType: 'beginner',
                maxPlayers: 5,
                password: ''
            });
            await delay(DELAY * 3);
            
            if (!roomId) {
                log('房间创建确实失败!', 'error');
                return;
            }
        }
        
        // 4. 其他玩家加入房间
        log('步骤4: 玩家2、3加入房间...');
        send(players[1].ws, { type: 'join_room', roomId, password: '' });
        await delay(DELAY);
        send(players[2].ws, { type: 'join_room', roomId, password: '' });
        await delay(DELAY * 2);
        
        // 5. 所有玩家准备
        log('步骤5: 所有玩家准备...');
        players.forEach(p => {
            send(p.ws, { type: 'toggle_ready' });
        });
        await delay(DELAY * 2);
        
        // 6. 开始游戏
        log('步骤6: 玩家1开始游戏...');
        send(players[0].ws, { type: 'start_game' });
        await delay(DELAY * 3);
        
        // 7. 等待游戏进行（自动处理回合）
        log('步骤7: 等待游戏自动进行...');
        await delay(10000);
        
        // 8. 离开房间
        log('步骤8: 清理 - 离开房间...');
        players.forEach(p => {
            send(p.ws, { type: 'leave_room' });
        });
        await delay(DELAY);
        
        // 9. 断开连接
        log('步骤9: 断开所有连接...');
        players.forEach(p => {
            if (p.ws) p.ws.close();
        });
        
        log('=== 测试完成 ===');
        
        // 输出测试摘要
        console.log('\n=== 测试摘要 ===');
        const successCount = testResults.filter(r => r.type === 'success').length;
        const errorCount = testResults.filter(r => r.type === 'error').length;
        console.log(`总操作: ${testResults.length}`);
        console.log(`成功: ${successCount}`);
        console.log(`失败: ${errorCount}`);
        console.log(`成功率: ${((successCount / testResults.length) * 100).toFixed(1)}%`);
        
    } catch (err) {
        log(`测试出错: ${err.message}`, 'error');
    }
    
    process.exit(0);
}

// 运行测试
runTest();
