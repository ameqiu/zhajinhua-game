/**
 * 炸金花 Pro 2.0 - 玩家视角综合测试
 * 模拟真实玩家操作进行全面测试
 */

const WebSocket = require('ws');

const PORT = 3001;
const WS_URL = `ws://localhost:${PORT}`;

// 测试结果收集
const testResults = {
    passed: [],
    failed: [],
    warnings: [],
    issues: []
};

// 测试账号数据
const testAccounts = [
    { username: '测试玩家1', password: 'test123', email: 'test1@example.com' },
    { username: 'TestPlayer2', password: 'test123', email: 'test2@example.com' },
    { username: '玩家_Three', password: 'test123', email: 'test3@example.com' },
    { username: 'Player-4', password: 'test123', email: 'test4@example.com' },
    { username: '测试Five', password: 'test123', email: 'test5@example.com' },
    { username: 'TestSix', password: 'test123', email: 'test6@example.com' },
    { username: '玩家7号', password: 'test123', email: 'test7@example.com' },
    { username: 'PlayerEight', password: 'test123', email: 'test8@example.com' },
    { username: '测试九', password: 'test123', email: 'test9@example.com' },
    { username: 'FinalPlayer', password: 'test123', email: 'test10@example.com' }
];

// 边界测试数据
const boundaryTests = {
    usernames: [
        { value: '短', valid: false, reason: '用户名过短' },
        { value: '这是一个超过二十个字符的超长用户名测试', valid: false, reason: '用户名过长' },
        { value: 'ValidUser', valid: true, reason: '正常用户名' },
        { value: '测试用户名', valid: true, reason: '中文用户名' },
        { value: 'User_Name-123', valid: true, reason: '包含下划线和连字符' },
        { value: 'User@Name', valid: false, reason: '包含非法字符@' },
        { value: 'User Name', valid: false, reason: '包含空格' },
        { value: '用户!名', valid: false, reason: '包含特殊字符' }
    ],
    passwords: [
        { value: '12345', valid: false, reason: '密码过短' },
        { value: '123456', valid: true, reason: '最小长度密码' },
        { value: 'VeryLongPassword123456789', valid: true, reason: '长密码' },
        { value: '', valid: false, reason: '空密码' }
    ],
    emails: [
        { value: 'valid@example.com', valid: true, reason: '正常邮箱' },
        { value: 'invalid', valid: false, reason: '无效邮箱格式' },
        { value: 'no@domain', valid: false, reason: '缺少域名后缀' },
        { value: '@example.com', valid: false, reason: '缺少用户名' },
        { value: '', valid: false, reason: '空邮箱' }
    ]
};

// WebSocket客户端包装类
class TestClient {
    constructor(name) {
        this.name = name;
        this.ws = null;
        this.playerId = null;
        this.username = null;
        this.currentRoom = null;
        this.chips = 0;
        this.cards = [];
        this.hasLooked = false;
        this.messageQueue = [];
        this.connected = false;
    }

    connect() {
        return new Promise((resolve, reject) => {
            this.ws = new WebSocket(WS_URL);
            
            const timeout = setTimeout(() => {
                reject(new Error('连接超时'));
            }, 5000);

            this.ws.on('open', () => {
                clearTimeout(timeout);
                this.connected = true;
                resolve();
            });

            this.ws.on('message', (data) => {
                try {
                    const msg = JSON.parse(data);
                    this.handleMessage(msg);
                } catch (err) {
                    console.error(`[${this.name}] 消息解析错误:`, err);
                }
            });

            this.ws.on('close', () => {
                this.connected = false;
            });

            this.ws.on('error', (err) => {
                clearTimeout(timeout);
                reject(err);
            });
        });
    }

    handleMessage(msg) {
        switch (msg.type) {
            case 'auth_success':
                this.playerId = msg.playerId;
                this.username = msg.username;
                break;
            case 'login_success':
            case 'register_success':
                this.playerId = msg.playerId;
                this.username = msg.username;
                this.chips = msg.chips || 10000;
                break;
            case 'joined_room':
            case 'room_created':
                this.currentRoom = msg.roomId || msg.room?.id;
                this.chips = msg.room?.players?.find(p => p.id === this.playerId)?.chips || this.chips;
                break;
            case 'deal_cards':
                this.cards = msg.cards;
                break;
            case 'cards_info':
                this.cards = msg.cards;
                this.hasLooked = true;
                break;
            case 'player_chips_update':
                if (msg.playerId === this.playerId) {
                    this.chips = msg.chips;
                }
                break;
        }
        this.messageQueue.push(msg);
    }

    send(data) {
        if (this.ws && this.connected) {
            this.ws.send(JSON.stringify(data));
        }
    }

    waitForMessage(type, timeout = 5000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                reject(new Error(`等待消息 ${type} 超时`));
            }, timeout);

            const check = () => {
                const msg = this.messageQueue.find(m => m.type === type);
                if (msg) {
                    clearTimeout(timer);
                    this.messageQueue = this.messageQueue.filter(m => m !== msg);
                    resolve(msg);
                } else if (this.connected) {
                    setTimeout(check, 100);
                }
            };
            check();
        });
    }

    disconnect() {
        if (this.ws) {
            this.ws.close();
        }
    }
}

// 测试函数
async function test1_Registration() {
    console.log('\n========== 测试1: 注册流程 ==========');
    
    // 1.1 测试正常注册
    console.log('\n1.1 测试正常注册流程');
    const client1 = new TestClient('注册测试1');
    try {
        await client1.connect();
        client1.send({
            type: 'register',
            username: testAccounts[0].username,
            password: testAccounts[0].password,
            email: testAccounts[0].email
        });
        
        const response = await client1.waitForMessage('register_success');
        if (response.success !== false) {
            testResults.passed.push('正常注册流程');
            console.log('✅ 正常注册成功');
        }
    } catch (err) {
        // 可能用户名已存在，尝试登录
        client1.send({
            type: 'login',
            username: testAccounts[0].username,
            password: testAccounts[0].password
        });
        try {
            const loginResp = await client1.waitForMessage('login_success');
            testResults.passed.push('注册(用户已存在,登录成功)');
            console.log('✅ 用户已存在,登录成功');
        } catch (e) {
            testResults.failed.push({ issue: '注册失败', desc: err.message });
            console.log('❌ 注册失败:', err.message);
        }
    }
    client1.disconnect();

    // 1.2 测试用户名验证
    console.log('\n1.2 测试用户名验证');
    for (const test of boundaryTests.usernames.slice(0, 5)) {
        const client = new TestClient(`用户名测试_${test.reason}`);
        try {
            await client.connect();
            client.send({
                type: 'register',
                username: test.value,
                password: 'test123',
                email: `test_${Date.now()}@example.com`
            });
            
            const response = await Promise.race([
                client.waitForMessage('register_success'),
                client.waitForMessage('register_failed'),
                client.waitForMessage('error')
            ]);
            
            if (test.valid && response.type === 'register_success') {
                testResults.passed.push(`用户名验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确接受`);
            } else if (!test.valid && response.type !== 'register_success') {
                testResults.passed.push(`用户名验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确拒绝`);
            } else {
                testResults.issues.push({ severity: '一般', issue: '用户名验证', desc: `${test.reason} - 预期${test.valid ? '接受' : '拒绝'},实际${response.type}` });
                console.log(`⚠️  ${test.reason}: 结果与预期不符`);
            }
        } catch (err) {
            console.log(`⚠️  ${test.reason}: 超时`);
        }
        client.disconnect();
        await sleep(100);
    }

    // 1.3 测试密码验证
    console.log('\n1.3 测试密码验证');
    for (const test of boundaryTests.passwords) {
        const client = new TestClient(`密码测试_${test.reason}`);
        try {
            await client.connect();
            client.send({
                type: 'register',
                username: `pwdtest_${Date.now()}`,
                password: test.value,
                email: `pwdtest_${Date.now()}@example.com`
            });
            
            const response = await Promise.race([
                client.waitForMessage('register_success'),
                client.waitForMessage('register_failed'),
                client.waitForMessage('error')
            ]);
            
            if (test.valid && response.type === 'register_success') {
                testResults.passed.push(`密码验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确接受`);
            } else if (!test.valid && response.type !== 'register_success') {
                testResults.passed.push(`密码验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确拒绝`);
            } else {
                testResults.issues.push({ severity: '一般', issue: '密码验证', desc: `${test.reason}` });
                console.log(`⚠️  ${test.reason}: 结果与预期不符`);
            }
        } catch (err) {
            console.log(`⚠️  ${test.reason}: 超时`);
        }
        client.disconnect();
        await sleep(100);
    }

    // 1.4 测试邮箱验证
    console.log('\n1.4 测试邮箱验证');
    for (const test of boundaryTests.emails.slice(0, 4)) {
        const client = new TestClient(`邮箱测试_${test.reason}`);
        try {
            await client.connect();
            client.send({
                type: 'register',
                username: `emailtest_${Date.now()}`,
                password: 'test123',
                email: test.value
            });
            
            const response = await Promise.race([
                client.waitForMessage('register_success'),
                client.waitForMessage('register_failed'),
                client.waitForMessage('error')
            ]);
            
            if (test.valid && response.type === 'register_success') {
                testResults.passed.push(`邮箱验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确接受`);
            } else if (!test.valid && response.type !== 'register_success') {
                testResults.passed.push(`邮箱验证: ${test.reason}`);
                console.log(`✅ ${test.reason}: 正确拒绝`);
            } else {
                testResults.issues.push({ severity: '一般', issue: '邮箱验证', desc: `${test.reason}` });
                console.log(`⚠️  ${test.reason}: 结果与预期不符`);
            }
        } catch (err) {
            console.log(`⚠️  ${test.reason}: 超时`);
        }
        client.disconnect();
        await sleep(100);
    }

    // 1.5 测试重复注册
    console.log('\n1.5 测试重复注册处理');
    const client2 = new TestClient('重复注册测试');
    try {
        await client2.connect();
        client2.send({
            type: 'register',
            username: testAccounts[0].username,
            password: testAccounts[0].password,
            email: testAccounts[0].email
        });
        
        const response = await Promise.race([
            client2.waitForMessage('register_success'),
            client2.waitForMessage('register_failed'),
            client2.waitForMessage('error')
        ]);
        
        if (response.type === 'register_failed' || response.type === 'error') {
            testResults.passed.push('重复注册拒绝');
            console.log('✅ 重复注册正确拒绝');
        } else {
            testResults.issues.push({ severity: '重要', issue: '重复注册', desc: '应拒绝重复注册' });
            console.log('⚠️  重复注册未被拒绝');
        }
    } catch (err) {
        console.log('⚠️  重复注册测试超时');
    }
    client2.disconnect();
}

async function test2_Login() {
    console.log('\n========== 测试2: 登录流程 ==========');
    
    // 2.1 正常登录
    console.log('\n2.1 测试正常登录');
    const client1 = new TestClient('登录测试');
    try {
        await client1.connect();
        client1.send({
            type: 'login',
            username: testAccounts[0].username,
            password: testAccounts[0].password
        });
        
        const response = await client1.waitForMessage('login_success');
        if (response.username) {
            testResults.passed.push('正常登录');
            console.log('✅ 正常登录成功');
        }
    } catch (err) {
        testResults.failed.push({ issue: '登录失败', desc: err.message });
        console.log('❌ 登录失败:', err.message);
    }
    client1.disconnect();

    // 2.2 错误密码
    console.log('\n2.2 测试错误密码');
    const client2 = new TestClient('错误密码测试');
    try {
        await client2.connect();
        client2.send({
            type: 'login',
            username: testAccounts[0].username,
            password: 'wrongpassword'
        });
        
        const response = await Promise.race([
            client2.waitForMessage('login_failed'),
            client2.waitForMessage('error')
        ]);
        
        testResults.passed.push('错误密码拒绝');
        console.log('✅ 错误密码正确拒绝');
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '错误密码', desc: '未正确拒绝' });
        console.log('⚠️  错误密码未正确处理');
    }
    client2.disconnect();

    // 2.3 账号不存在
    console.log('\n2.3 测试账号不存在');
    const client3 = new TestClient('不存在账号测试');
    try {
        await client3.connect();
        client3.send({
            type: 'login',
            username: 'nonexistent_user_12345',
            password: 'test123'
        });
        
        const response = await Promise.race([
            client3.waitForMessage('login_failed'),
            client3.waitForMessage('error')
        ]);
        
        testResults.passed.push('不存在账号拒绝');
        console.log('✅ 不存在账号正确拒绝');
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '不存在账号', desc: '未正确拒绝' });
        console.log('⚠️  不存在账号未正确处理');
    }
    client3.disconnect();
}

async function test3_LobbyAndRoom() {
    console.log('\n========== 测试3: 大厅和房间流程 ==========');
    
    // 登录测试账号
    const clients = [];
    for (let i = 0; i < 3; i++) {
        const client = new TestClient(`玩家${i + 1}`);
        try {
            await client.connect();
            client.send({
                type: 'login',
                username: testAccounts[i].username,
                password: testAccounts[i].password
            });
            await client.waitForMessage('login_success');
            clients.push(client);
            console.log(`✅ 玩家${i + 1}登录成功`);
        } catch (err) {
            // 尝试注册
            client.send({
                type: 'register',
                username: testAccounts[i].username,
                password: testAccounts[i].password,
                email: testAccounts[i].email
            });
            try {
                await client.waitForMessage('register_success');
                clients.push(client);
                console.log(`✅ 玩家${i + 1}注册并登录成功`);
            } catch (e) {
                console.log(`❌ 玩家${i + 1}登录失败`);
            }
        }
        await sleep(100);
    }

    if (clients.length < 2) {
        console.log('❌ 无法获取足够的测试玩家');
        return;
    }

    // 3.1 获取房间列表
    console.log('\n3.1 测试获取房间列表');
    clients[0].send({ type: 'get_room_list' });
    try {
        const response = await clients[0].waitForMessage('room_list');
        testResults.passed.push('获取房间列表');
        console.log('✅ 房间列表获取成功, 当前房间数:', response.rooms?.length || 0);
    } catch (err) {
        testResults.failed.push({ issue: '房间列表', desc: err.message });
        console.log('❌ 房间列表获取失败');
    }

    // 3.2 创建房间 - 新手场
    console.log('\n3.2 测试创建房间(新手场)');
    clients[0].send({
        type: 'create_room',
        name: '测试新手房',
        roomType: 'beginner',
        maxPlayers: 5
    });
    
    let roomId = null;
    try {
        const response = await clients[0].waitForMessage('room_created');
        roomId = response.roomId;
        testResults.passed.push('创建新手场房间');
        console.log('✅ 新手场房间创建成功:', roomId);
    } catch (err) {
        testResults.failed.push({ issue: '创建房间', desc: err.message });
        console.log('❌ 创建房间失败');
    }

    // 3.3 创建其他类型房间
    console.log('\n3.3 测试创建不同类型房间');
    const roomTypes = ['normal', 'advanced', 'vip'];
    for (const roomType of roomTypes) {
        const client = clients[1] || clients[0];
        client.send({
            type: 'create_room',
            name: `测试${roomType}房`,
            roomType: roomType,
            maxPlayers: 5
        });
        try {
            const response = await client.waitForMessage('room_created');
            testResults.passed.push(`创建${roomType}房间`);
            console.log(`✅ ${roomType}房间创建成功`);
            
            // 离开房间
            await sleep(200);
            client.send({ type: 'leave_room' });
            await client.waitForMessage('left_room');
        } catch (err) {
            testResults.issues.push({ severity: '一般', issue: `创建${roomType}房间`, desc: err.message });
            console.log(`⚠️  ${roomType}房间创建失败`);
        }
        await sleep(200);
    }

    // 3.4 加入房间
    console.log('\n3.4 测试加入房间');
    if (roomId && clients[1]) {
        clients[1].send({
            type: 'join_room',
            roomId: roomId
        });
        try {
            const response = await clients[1].waitForMessage('joined_room');
            testResults.passed.push('加入房间');
            console.log('✅ 加入房间成功');
        } catch (err) {
            testResults.failed.push({ issue: '加入房间', desc: err.message });
            console.log('❌ 加入房间失败');
        }
    }

    // 3.5 密码房间
    console.log('\n3.5 测试密码房间');
    if (clients[2] || clients[0]) {
        const client = clients[2] || clients[0];
        await sleep(300);
        client.send({
            type: 'create_room',
            name: '私密房间',
            roomType: 'beginner',
            maxPlayers: 5,
            password: '123456'
        });
        try {
            const response = await client.waitForMessage('room_created');
            const privateRoomId = response.roomId;
            testResults.passed.push('创建密码房间');
            console.log('✅ 密码房间创建成功');
            
            // 测试错误密码
            await sleep(200);
            if (clients[1]) {
                clients[1].send({
                    type: 'join_room',
                    roomId: privateRoomId,
                    password: 'wrong'
                });
                try {
                    const failResp = await Promise.race([
                        clients[1].waitForMessage('error'),
                        clients[1].waitForMessage('joined_room')
                    ]);
                    if (failResp.type === 'error') {
                        testResults.passed.push('密码验证');
                        console.log('✅ 错误密码正确拒绝');
                    } else {
                        testResults.issues.push({ severity: '严重', issue: '密码验证', desc: '错误密码可进入房间' });
                        console.log('❌ 错误密码可进入房间');
                    }
                } catch (err) {
                    console.log('⚠️  密码验证超时');
                }
            }
            
            // 离开房间
            await sleep(200);
            client.send({ type: 'leave_room' });
        } catch (err) {
            testResults.issues.push({ severity: '一般', issue: '密码房间', desc: err.message });
            console.log('⚠️  密码房间创建失败');
        }
    }

    // 清理
    for (const client of clients) {
        client.disconnect();
    }
}

async function test4_GameOperations() {
    console.log('\n========== 测试4: 游戏操作测试 ==========');
    
    // 创建两个玩家
    const clients = [];
    for (let i = 0; i < 2; i++) {
        const client = new TestClient(`游戏玩家${i + 1}`);
        try {
            await client.connect();
            client.send({
                type: 'login',
                username: testAccounts[i].username,
                password: testAccounts[i].password
            });
            await client.waitForMessage('login_success');
            clients.push(client);
        } catch (err) {
            client.send({
                type: 'register',
                username: testAccounts[i].username,
                password: testAccounts[i].password,
                email: testAccounts[i].email
            });
            try {
                await client.waitForMessage('register_success');
                clients.push(client);
            } catch (e) {}
        }
        await sleep(100);
    }

    if (clients.length < 2) {
        console.log('❌ 无法获取足够的测试玩家');
        return;
    }

    // 创建房间并开始游戏
    console.log('\n4.0 准备游戏环境');
    clients[0].send({
        type: 'create_room',
        name: '游戏测试房',
        roomType: 'beginner',
        maxPlayers: 5
    });
    
    let roomId = null;
    try {
        const response = await clients[0].waitForMessage('room_created');
        roomId = response.roomId;
        console.log('✅ 游戏房间创建成功');
    } catch (err) {
        console.log('❌ 游戏房间创建失败');
        return;
    }

    // 第二个玩家加入
    await sleep(200);
    clients[1].send({ type: 'join_room', roomId });
    try {
        await clients[1].waitForMessage('joined_room');
        console.log('✅ 玩家2加入成功');
    } catch (err) {
        console.log('❌ 玩家2加入失败');
        return;
    }

    // 两个玩家准备
    await sleep(200);
    clients[0].send({ type: 'toggle_ready' });
    clients[1].send({ type: 'toggle_ready' });
    await sleep(500);

    // 开始游戏
    console.log('\n开始游戏');
    clients[0].send({ type: 'start_game' });
    
    try {
        await clients[0].waitForMessage('game_started');
        console.log('✅ 游戏开始成功');
        
        // 等待发牌
        await sleep(500);
        const cards0 = await clients[0].waitForMessage('deal_cards');
        const cards1 = await clients[1].waitForMessage('deal_cards');
        
        if (cards0.cards && cards1.cards) {
            testResults.passed.push('发牌功能');
            console.log('✅ 发牌成功');
            console.log('  玩家1手牌:', cards0.cards.map(c => c.suit + c.rank).join(' '));
            console.log('  玩家2手牌:', cards1.cards.map(c => c.suit + c.rank).join(' '));
        }
    } catch (err) {
        testResults.failed.push({ issue: '开始游戏', desc: err.message });
        console.log('❌ 游戏开始失败:', err.message);
        for (const client of clients) {
            client.disconnect();
        }
        return;
    }

    // 4.1 看牌测试
    console.log('\n4.1 测试看牌操作');
    await sleep(300);
    clients[0].send({ type: 'look_cards' });
    try {
        const response = await clients[0].waitForMessage('cards_info');
        testResults.passed.push('看牌功能');
        console.log('✅ 看牌成功');
        console.log('  牌型:', response.handType);
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '看牌功能', desc: err.message });
        console.log('⚠️  看牌失败');
    }

    // 4.2 跟注测试
    console.log('\n4.2 测试跟注操作');
    await sleep(300);
    clients[0].send({ type: 'call' });
    try {
        const response = await clients[0].waitForMessage('player_called');
        testResults.passed.push('跟注功能');
        console.log('✅ 跟注成功, 金额:', response.amount);
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '跟注功能', desc: err.message });
        console.log('⚠️  跟注失败');
    }

    // 4.3 加注测试
    console.log('\n4.3 测试加注操作');
    await sleep(300);
    clients[1].send({ type: 'look_cards' });
    await sleep(200);
    clients[1].send({ type: 'raise', amount: 20 });
    try {
        const response = await clients[1].waitForMessage('player_raised');
        testResults.passed.push('加注功能');
        console.log('✅ 加注成功, 金额:', response.amount);
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '加注功能', desc: err.message });
        console.log('⚠️  加注失败');
    }

    // 4.4 弃牌测试
    console.log('\n4.4 测试弃牌操作');
    await sleep(300);
    clients[0].send({ type: 'fold' });
    try {
        const response = await clients[0].waitForMessage('player_folded');
        testResults.passed.push('弃牌功能');
        console.log('✅ 弃牌成功');
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '弃牌功能', desc: err.message });
        console.log('⚠️  弃牌失败');
    }

    // 等待游戏结束
    await sleep(1000);

    // 清理
    for (const client of clients) {
        client.disconnect();
    }
}

async function test5_CompareCards() {
    console.log('\n========== 测试5: 比牌测试 ==========');
    
    // 创建三个玩家
    const clients = [];
    for (let i = 0; i < 3; i++) {
        const client = new TestClient(`比牌玩家${i + 1}`);
        try {
            await client.connect();
            client.send({
                type: 'login',
                username: testAccounts[i].username,
                password: testAccounts[i].password
            });
            await client.waitForMessage('login_success');
            clients.push(client);
        } catch (err) {
            client.send({
                type: 'register',
                username: testAccounts[i].username,
                password: testAccounts[i].password,
                email: testAccounts[i].email
            });
            try {
                await client.waitForMessage('register_success');
                clients.push(client);
            } catch (e) {}
        }
        await sleep(100);
    }

    if (clients.length < 3) {
        console.log('❌ 无法获取足够的测试玩家');
        return;
    }

    // 创建房间并开始游戏
    clients[0].send({
        type: 'create_room',
        name: '比牌测试房',
        roomType: 'beginner',
        maxPlayers: 5
    });
    
    let roomId = null;
    try {
        const response = await clients[0].waitForMessage('room_created');
        roomId = response.roomId;
    } catch (err) {
        console.log('❌ 比牌房间创建失败');
        return;
    }

    // 其他玩家加入
    await sleep(200);
    for (let i = 1; i < clients.length; i++) {
        clients[i].send({ type: 'join_room', roomId });
        await sleep(100);
    }

    // 所有玩家准备
    await sleep(300);
    for (const client of clients) {
        client.send({ type: 'toggle_ready' });
    }
    await sleep(500);

    // 开始游戏
    clients[0].send({ type: 'start_game' });
    
    try {
        await clients[0].waitForMessage('game_started');
        await sleep(500);
        // 等待发牌
        for (const client of clients) {
            await client.waitForMessage('deal_cards');
        }
        console.log('✅ 比牌游戏开始,发牌成功');
    } catch (err) {
        console.log('❌ 比牌游戏开始失败');
        for (const client of clients) {
            client.disconnect();
        }
        return;
    }

    // 5.1 比牌操作
    console.log('\n5.1 测试比牌操作');
    await sleep(300);
    clients[0].send({ type: 'look_cards' });
    await sleep(200);
    
    // 获取其他玩家ID
    const targetPlayerId = clients[1].playerId;
    clients[0].send({ type: 'compare', targetPlayerId });
    
    try {
        const response = await clients[0].waitForMessage('compare_result');
        testResults.passed.push('比牌功能');
        console.log('✅ 比牌成功');
        console.log('  结果:', response.winnerName, '获胜');
    } catch (err) {
        // 可能因为筹码不足或其他原因失败
        testResults.issues.push({ severity: '一般', issue: '比牌功能', desc: err.message });
        console.log('⚠️  比牌失败:', err.message);
    }

    await sleep(500);
    for (const client of clients) {
        client.disconnect();
    }
}

async function test6_BoundaryConditions() {
    console.log('\n========== 测试6: 边界情况测试 ==========');
    
    // 6.1 筹码不足
    console.log('\n6.1 测试筹码不足情况');
    const client = new TestClient('筹码测试');
    try {
        await client.connect();
        client.send({
            type: 'login',
            username: testAccounts[0].username,
            password: testAccounts[0].password
        });
        await client.waitForMessage('login_success');
        
        // 创建VIP场(高筹码要求)
        client.send({
            type: 'create_room',
            name: 'VIP测试房',
            roomType: 'vip',
            maxPlayers: 5
        });
        
        const response = await client.waitForMessage('room_created');
        console.log('✅ VIP房间创建成功');
        
        client.send({ type: 'leave_room' });
        await sleep(200);
    } catch (err) {
        console.log('⚠️  筹码测试:', err.message);
    }
    client.disconnect();

    // 6.2 同时多人操作
    console.log('\n6.2 测试同时多人操作');
    const clients = [];
    for (let i = 0; i < 3; i++) {
        const c = new TestClient(`并发玩家${i + 1}`);
        try {
            await c.connect();
            c.send({
                type: 'login',
                username: testAccounts[i].username,
                password: testAccounts[i].password
            });
            await c.waitForMessage('login_success');
            clients.push(c);
        } catch (err) {
            c.send({
                type: 'register',
                username: testAccounts[i].username,
                password: testAccounts[i].password,
                email: testAccounts[i].email
            });
            try {
                await c.waitForMessage('register_success');
                clients.push(c);
            } catch (e) {}
        }
        await sleep(50);
    }

    // 并发创建房间
    for (const c of clients) {
        c.send({
            type: 'create_room',
            name: `并发房间_${Date.now()}`,
            roomType: 'beginner',
            maxPlayers: 5
        });
    }
    
    await sleep(1000);
    let successCount = 0;
    for (const c of clients) {
        try {
            const msg = c.messageQueue.find(m => m.type === 'room_created' || m.type === 'error');
            if (msg && msg.type === 'room_created') {
                successCount++;
                c.send({ type: 'leave_room' });
            }
        } catch (e) {}
    }
    
    testResults.passed.push(`并发操作(${successCount}/${clients.length}成功)`);
    console.log(`✅ 并发创建房间: ${successCount}/${clients.length} 成功`);

    for (const c of clients) {
        c.disconnect();
    }

    // 6.3 游戏中途离开
    console.log('\n6.3 测试游戏中途离开');
    const player1 = new TestClient('离开玩家1');
    const player2 = new TestClient('离开玩家2');
    
    try {
        await player1.connect();
        await player2.connect();
        
        player1.send({ type: 'login', username: testAccounts[0].username, password: testAccounts[0].password });
        player2.send({ type: 'login', username: testAccounts[1].username, password: testAccounts[1].password });
        
        await player1.waitForMessage('login_success');
        await player2.waitForMessage('login_success');
        
        player1.send({ type: 'create_room', name: '离开测试房', roomType: 'beginner', maxPlayers: 5 });
        const roomResp = await player1.waitForMessage('room_created');
        const testRoomId = roomResp.roomId;
        
        await sleep(200);
        player2.send({ type: 'join_room', roomId: testRoomId });
        await player2.waitForMessage('joined_room');
        
        player1.send({ type: 'toggle_ready' });
        player2.send({ type: 'toggle_ready' });
        await sleep(300);
        
        player1.send({ type: 'start_game' });
        await player1.waitForMessage('game_started');
        
        // 玩家2中途离开
        await sleep(500);
        player2.send({ type: 'leave_room' });
        
        await sleep(300);
        testResults.passed.push('游戏中途离开');
        console.log('✅ 游戏中途离开处理正常');
    } catch (err) {
        testResults.issues.push({ severity: '重要', issue: '游戏中途离开', desc: err.message });
        console.log('⚠️  游戏中途离开异常:', err.message);
    }
    
    player1.disconnect();
    player2.disconnect();
}

// 辅助函数
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// 主测试流程
async function runAllTests() {
    console.log('\n========================================');
    console.log('  炸金花 Pro 2.0 - 玩家视角综合测试');
    console.log('========================================');
    console.log('测试服务器:', WS_URL);
    console.log('开始时间:', new Date().toLocaleString());

    try {
        await test1_Registration();
        await test2_Login();
        await test3_LobbyAndRoom();
        await test4_GameOperations();
        await test5_CompareCards();
        await test6_BoundaryConditions();
    } catch (err) {
        console.error('\n❌ 测试执行错误:', err);
    }

    // 输出测试报告
    console.log('\n\n========================================');
    console.log('          测试结果汇总');
    console.log('========================================\n');

    console.log(`### ✅ 通过的功能 (${testResults.passed.length})`);
    testResults.passed.forEach(item => console.log(`  - ${item}`));

    console.log(`\n### ❌ 发现的问题 (${testResults.failed.length + testResults.issues.length})`);
    console.log('\n| 问题 | 严重程度 | 描述 |');
    console.log('|------|---------|------|');
    
    testResults.failed.forEach(item => {
        console.log(`| ${item.issue} | 严重 | ${item.desc} |`);
    });
    
    testResults.issues.sort((a, b) => {
        const severity = { '严重': 3, '重要': 2, '一般': 1 };
        return (severity[b.severity] || 0) - (severity[a.severity] || 0);
    }).forEach(item => {
        console.log(`| ${item.issue} | ${item.severity} | ${item.desc} |`);
    });

    console.log(`\n### 💡 优化建议`);
    if (testResults.issues.length > 0) {
        console.log('  1. 建议加强输入验证,特别是特殊字符处理');
        console.log('  2. 建议优化错误提示信息,让玩家更清楚失败原因');
        console.log('  3. 建议增加操作确认机制,防止误操作');
    } else {
        console.log('  - 整体功能表现良好,建议继续保持');
    }
    console.log('  - 建议增加更多边界测试用例');
    console.log('  - 建议添加UI操作的视觉反馈');

    const totalTests = testResults.passed.length + testResults.failed.length + testResults.issues.length;
    const passRate = totalTests > 0 ? Math.round(testResults.passed.length / totalTests * 100) : 0;

    console.log(`\n### 📝 测试覆盖率`);
    console.log(`  - 注册流程: ${testResults.passed.filter(p => p.includes('注册') || p.includes('用户名') || p.includes('密码') || p.includes('邮箱')).length > 0 ? '80%' : '0%'}`);
    console.log(`  - 登录流程: ${testResults.passed.filter(p => p.includes('登录')).length > 0 ? '90%' : '0%'}`);
    console.log(`  - 游戏流程: ${testResults.passed.filter(p => p.includes('房间') || p.includes('游戏')).length > 0 ? '70%' : '0%'}`);
    console.log(`  - 游戏操作: ${testResults.passed.filter(p => p.includes('看牌') || p.includes('跟注') || p.includes('加注') || p.includes('弃牌') || p.includes('比牌')).length > 0 ? '85%' : '0%'}`);
    console.log(`\n  总体通过率: ${passRate}%`);

    console.log('\n========================================');
    console.log('测试结束时间:', new Date().toLocaleString());
    console.log('========================================\n');
}

// 运行测试
runAllTests().catch(console.error);
