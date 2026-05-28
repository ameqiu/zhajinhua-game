/**
 * 炸金花游戏测试脚本
 * 模拟6个玩家进行游戏操作测试
 */

const WebSocket = require('ws');

const PORT = 3001;
const PLAYER_COUNT = 6;
const TEST_PLAYERS = [];

for (let i = 1; i <= PLAYER_COUNT; i++) {
    TEST_PLAYERS.push({
        username: `测试玩家${i}`,
        password: 'test123456',
        email: `player${i}@test.com`,
        ws: null,
        playerId: null,
        chips: 0,
        isReady: false,
        hasCards: false,
        hasLooked: false,
        currentRoom: null,
        isHost: false
    });
}

let currentPhase = 'register';
let testResults = {
    register: { success: 0, failed: 0 },
    login: { success: 0, failed: 0 },
    createRoom: { success: 0, failed: 0 },
    joinRoom: { success: 0, failed: 0 },
    ready: { success: 0, failed: 0 },
    startGame: { success: false },
    gameActions: { look: 0, call: 0, raise: 0, compare: 0, fold: 0 },
    errors: []
};

function log(player, message) {
    const name = player ? player.username : '系统';
    console.log(`[${name}] ${message}`);
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function connectPlayer(player) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://localhost:${PORT}`);
        let resolved = false;
        
        ws.on('open', () => {
            player.ws = ws;
            resolved = true;
            resolve();
        });
        
        ws.on('message', (data) => {
            try {
                const msg = JSON.parse(data.toString());
                handleMessage(player, msg);
            } catch (e) {
                log(player, `消息解析错误: ${e.message}`);
            }
        });
        
        ws.on('error', (err) => {
            if (!resolved) reject(err);
        });
        
        ws.on('close', () => {
            player.ws = null;
        });
        
        setTimeout(() => {
            if (!resolved) reject(new Error('连接超时'));
        }, 5000);
    });
}

function send(player, data) {
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(JSON.stringify(data));
    } else {
        log(player, 'WebSocket未连接');
    }
}

function handleMessage(player, data) {
    switch (data.type) {
        case 'register_success':
            testResults.register.success++;
            log(player, `✓ 注册成功，初始筹码: ${data.chips}`);
            player.playerId = data.playerId;
            player.chips = data.chips;
            break;
            
        case 'register_failed':
            testResults.register.failed++;
            log(player, `✗ 注册失败: ${data.message}`);
            testResults.errors.push(`${player.username} 注册失败: ${data.message}`);
            break;
            
        case 'login_success':
            testResults.login.success++;
            log(player, `✓ 登录成功，筹码: ${data.chips}`);
            player.playerId = data.playerId;
            player.chips = data.chips;
            break;
            
        case 'login_failed':
            testResults.login.failed++;
            log(player, `✗ 登录失败: ${data.message}`);
            break;
            
        case 'room_created':
            testResults.createRoom.success++;
            const roomId = data.room ? data.room.id : data.roomId;
            log(player, `✓ 创建房间成功: ${roomId}`);
            player.currentRoom = roomId;
            player.isHost = true;
            break;
            
        case 'joined_room':
            testResults.joinRoom.success++;
            const joinedRoomId = data.room ? data.room.id : data.roomId;
            log(player, `✓ 加入房间成功: ${joinedRoomId}`);
            player.currentRoom = joinedRoomId;
            break;
            
        case 'player_joined':
            log(player, `玩家 ${data.player.name || data.username} 加入房间`);
            break;
            
        case 'player_ready':
            if (data.playerId === player.playerId) {
                testResults.ready.success++;
                player.isReady = data.isReady;
                log(player, `✓ ${data.isReady ? '准备成功' : '取消准备'} (准备人数: ${data.readyCount}/${data.totalPlayers})`);
            } else {
                log(player, `玩家准备状态变化: ${data.readyCount}/${data.totalPlayers}`);
            }
            break;
            
        case 'game_started':
            testResults.startGame.success = true;
            log(player, '✓ 游戏开始！');
            break;
            
        case 'deal_cards':
            player.hasCards = true;
            player.cards = data.cards;
            log(player, `收到手牌 (${data.cards.length}张): ${data.cards.map(c => c.display || (c.suit + c.rank)).join(', ')}`);
            break;
            
        case 'cards_info':
            log(player, `查看手牌: ${data.cards.map(c => c.display || (c.suit + c.rank)).join(', ')}`);
            break;
            
        case 'your_turn':
            log(player, '轮到你行动！');
            handlePlayerAction(player);
            break;
            
        case 'player_looked':
            testResults.gameActions.look++;
            log(player, '✓ 看牌成功');
            break;
            
        case 'player_called':
            testResults.gameActions.call++;
            log(player, '✓ 跟注');
            break;
            
        case 'player_raised':
            testResults.gameActions.raise++;
            log(player, `✓ 加注，当前下注: ${data.currentBet}, 底池: ${data.pot}`);
            break;
            
        case 'compare_result':
            testResults.gameActions.compare++;
            log(player, `比牌结果: ${data.winner === player.playerId ? '你赢了！' : '你输了'}`);
            break;
            
        case 'player_folded':
            testResults.gameActions.fold++;
            log(player, '弃牌');
            break;
            
        case 'game_over':
            log(player, `游戏结束！赢家: ${data.winner}, 奖池: ${data.pot}`);
            break;
            
        case 'error':
            log(player, `错误: ${data.message}`);
            testResults.errors.push(`${player.username}: ${data.message}`);
            break;
            
        case 'room_list':
            if (data.rooms && data.rooms.length > 0) {
                player.availableRooms = data.rooms;
            }
            break;
    }
}

function handlePlayerAction(player) {
    if (!player.hasCards) return;
    
    const actionIndex = Math.floor(Math.random() * 10);
    
    setTimeout(() => {
        switch (actionIndex) {
            case 0:
            case 1:
                if (!player.hasLooked) {
                    send(player, { type: 'look_cards' });
                    player.hasLooked = true;
                } else {
                    send(player, { type: 'call' });
                }
                break;
            case 2:
            case 3:
            case 4:
                send(player, { type: 'call' });
                break;
            case 5:
            case 6:
                send(player, { type: 'raise', amount: 2 });
                break;
            case 7:
                send(player, { type: 'fold' });
                break;
            default:
                send(player, { type: 'call' });
        }
    }, 500 + Math.random() * 1000);
}

async function testRegister() {
    console.log('\n========== 测试注册 ==========\n');
    
    for (const player of TEST_PLAYERS) {
        try {
            await connectPlayer(player);
            send(player, {
                type: 'register',
                username: player.username,
                password: player.password,
                email: player.email
            });
            await delay(500);
        } catch (e) {
            log(player, `连接失败: ${e.message}`);
            testResults.errors.push(`${player.username} 连接失败`);
        }
    }
    
    await delay(2000);
}

async function testLogin() {
    console.log('\n========== 测试登录 ==========\n');
    
    for (const player of TEST_PLAYERS) {
        if (!player.ws) {
            try {
                await connectPlayer(player);
            } catch (e) {
                continue;
            }
        }
        send(player, {
            type: 'login',
            username: player.username,
            password: player.password
        });
        await delay(300);
    }
    
    await delay(2000);
}

async function testCreateRoom() {
    console.log('\n========== 测试创建房间 ==========\n');
    
    const host = TEST_PLAYERS[0];
    send(host, {
        type: 'create_room',
        roomName: '测试房间',
        roomType: 'beginner',
        maxPlayers: 6,
        isPrivate: false
    });
    
    await delay(1000);
}

async function testJoinRoom() {
    console.log('\n========== 测试加入房间 ==========\n');
    
    const roomId = TEST_PLAYERS[0].currentRoom;
    if (!roomId) {
        console.log('房间未创建，无法加入');
        return;
    }
    
    for (let i = 1; i < TEST_PLAYERS.length; i++) {
        const player = TEST_PLAYERS[i];
        if (player.ws && player.ws.readyState === WebSocket.OPEN) {
            send(player, {
                type: 'join_room',
                roomId: roomId
            });
            await delay(300);
        }
    }
    
    await delay(1500);
}

async function testReady() {
    console.log('\n========== 测试准备 ==========\n');
    
    for (const player of TEST_PLAYERS) {
        if (player.currentRoom && player.ws) {
            send(player, { type: 'toggle_ready' });
            await delay(200);
        }
    }
    
    await delay(1000);
}

async function testStartGame() {
    console.log('\n========== 测试开始游戏 ==========\n');
    
    const host = TEST_PLAYERS[0];
    if (host.isHost && host.ws) {
        send(host, { type: 'start_game' });
    }
    
    await delay(3000);
}

async function testGameActions() {
    console.log('\n========== 测试游戏操作 ==========\n');
    
    await delay(15000);
}

function printResults() {
    console.log('\n========== 测试结果汇总 ==========\n');
    
    console.log(`注册: 成功 ${testResults.register.success}/${PLAYER_COUNT}, 失败 ${testResults.register.failed}`);
    console.log(`登录: 成功 ${testResults.login.success}/${PLAYER_COUNT}, 失败 ${testResults.login.failed}`);
    console.log(`创建房间: ${testResults.createRoom.success > 0 ? '成功' : '失败'}`);
    console.log(`加入房间: ${testResults.joinRoom.success}/${PLAYER_COUNT - 1}`);
    console.log(`准备: ${testResults.ready.success}/${PLAYER_COUNT}`);
    console.log(`开始游戏: ${testResults.startGame.success ? '成功' : '未开始'}`);
    console.log(`游戏操作: 看牌${testResults.gameActions.look} 跟注${testResults.gameActions.call} 加注${testResults.gameActions.raise} 比牌${testResults.gameActions.compare} 弃牌${testResults.gameActions.fold}`);
    
    if (testResults.errors.length > 0) {
        console.log('\n错误列表:');
        testResults.errors.forEach(e => console.log(`  - ${e}`));
    }
    
    console.log('\n========== 建议修复的问题 ==========\n');
    
    if (testResults.register.failed > 0) {
        console.log('1. 部分玩家注册失败，检查用户名重复验证逻辑');
    }
    if (testResults.joinRoom.success < PLAYER_COUNT - 1) {
        console.log('2. 部分玩家无法加入房间，检查房间容量和状态判断');
    }
    if (!testResults.startGame.success && testResults.ready.success >= 2) {
        console.log('3. 玩家已准备但游戏未开始，检查开始游戏的条件判断');
    }
    if (testResults.gameActions.look === 0 && testResults.startGame.success) {
        console.log('4. 游戏开始后无看牌操作，检查回合轮转逻辑');
    }
}

async function runTests() {
    console.log('========================================');
    console.log('   炸金花游戏测试 - 6个模拟玩家');
    console.log('========================================\n');
    
    try {
        await testRegister();
        await testLogin();
        await testCreateRoom();
        await testJoinRoom();
        await testReady();
        await testStartGame();
        await testGameActions();
        
        printResults();
        
    } catch (e) {
        console.error('测试异常:', e);
    }
    
    setTimeout(() => {
        TEST_PLAYERS.forEach(p => p.ws && p.ws.close());
        process.exit(0);
    }, 1000);
}

runTests();
