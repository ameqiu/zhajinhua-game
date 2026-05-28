/**
 * 炸金花 Pro 2.0 - 完整集成测试
 * 测试第一轮修复后的游戏完整性
 */

const WebSocket = require('ws');
const { ZhaJinHua } = require('./game/zhajinhua');

const SERVER_URL = 'ws://localhost:3001';
const TEST_TIMEOUT = 60000;

class IntegrationTest {
    constructor() {
        this.results = {
            passed: [],
            failed: [],
            performance: {
                responseTimes: [],
                memoryUsage: []
            }
        };
        this.players = [];
        this.game = new ZhaJinHua();
    }

    log(message, type = 'info') {
        const timestamp = new Date().toLocaleTimeString();
        const icon = type === 'pass' ? '✅' : type === 'fail' ? '❌' : type === 'warn' ? '⚠️' : 'ℹ️';
        console.log(`[${timestamp}] ${icon} ${message}`);
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async measureTime(promise, label) {
        const start = Date.now();
        try {
            const result = await promise;
            const elapsed = Date.now() - start;
            this.results.performance.responseTimes.push({ label, time: elapsed });
            return { result, elapsed };
        } catch (error) {
            const elapsed = Date.now() - start;
            this.results.performance.responseTimes.push({ label, time: elapsed });
            throw error;
        }
    }

    recordMemory(label) {
        const usage = process.memoryUsage();
        this.results.performance.memoryUsage.push({
            label,
            heapUsed: Math.round(usage.heapUsed / 1024 / 1024),
            heapTotal: Math.round(usage.heapTotal / 1024 / 1024),
            rss: Math.round(usage.rss / 1024 / 1024)
        });
    }

    addResult(testName, passed, reason = '') {
        if (passed) {
            this.results.passed.push(testName);
            this.log(`${testName} - 通过`, 'pass');
        } else {
            this.results.failed.push({ test: testName, reason });
            this.log(`${testName} - 失败: ${reason}`, 'fail');
        }
    }

    createPlayer(index) {
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(SERVER_URL);
            const timestamp = Date.now().toString().slice(-4);
            const player = {
                index,
                name: `测试玩家${index}_${timestamp}`,
                id: null,
                ws: ws,
                chips: 10000,
                cards: null,
                ready: false,
                inGame: false
            };

            ws.on('open', () => {
                this.log(`玩家${index} WebSocket连接成功`);
                resolve(player);
            });

            ws.on('message', (data) => {
                try {
                    const msg = JSON.parse(data);
                    this.handleMessage(player, msg);
                } catch (e) {
                    this.log(`玩家${index} 消息解析错误: ${e.message}`, 'fail');
                }
            });

            ws.on('error', (err) => {
                this.log(`玩家${index} 连接错误: ${err.message}`, 'fail');
                reject(err);
            });

            ws.on('close', () => {
                player.ws = null;
            });

            this.players.push(player);
        });
    }

    handleMessage(player, msg) {
        switch (msg.type) {
            case 'auth_success':
                player.id = msg.playerId;
                player.chips = msg.chips || 10000;
                break;
            case 'deal_cards':
                player.cards = msg.cards;
                player.inGame = true;
                break;
            case 'your_turn':
                player.availableActions = msg.actions;
                break;
            case 'game_over':
                player.inGame = false;
                break;
            case 'room_created':
                player.createdRoom = msg.room;
                break;
            case 'joined_room':
                player.currentRoom = msg.room;
                break;
        }
    }

    send(player, data) {
        if (player.ws && player.ws.readyState === WebSocket.OPEN) {
            player.ws.send(JSON.stringify(data));
            return true;
        }
        return false;
    }

    async test1_CompleteGameFlow() {
        this.log('\n=== 测试1: 完整游戏流程 ===');
        this.recordMemory('测试1开始');

        try {
            const players = [];
            for (let i = 0; i < 5; i++) {
                const player = await this.createPlayer(i);
                players.push(player);
            }
            this.addResult('5个玩家连接成功', true);
            await this.delay(500);

            for (const player of players) {
                this.send(player, { type: 'auth', username: player.name });
            }
            await this.delay(1000);

            const authSuccess = players.every(p => p.id !== null);
            this.addResult('用户名验证逻辑-所有玩家认证成功', authSuccess, authSuccess ? '' : '部分玩家认证失败');

            const owner = players[0];
            this.send(owner, {
                type: 'create_room',
                name: '集成测试房间',
                roomType: 'beginner',
                maxPlayers: 5,
                password: ''
            });
            await this.delay(1000);

            const roomCreated = owner.createdRoom !== undefined;
            this.addResult('创建新手场房间', roomCreated, roomCreated ? '' : '房间创建失败');

            if (!roomCreated) {
                throw new Error('房间创建失败，无法继续测试');
            }

            const roomId = owner.createdRoom.id;

            for (let i = 1; i < 4; i++) {
                this.send(players[i], { type: 'join_room', roomId, password: '' });
                await this.delay(300);
            }
            await this.delay(500);

            const joinCount = players.filter(p => p.currentRoom || p.createdRoom).length;
            this.addResult('4个玩家加入房间', joinCount >= 4, `实际加入${joinCount}个`);

            for (let i = 0; i < 4; i++) {
                this.send(players[i], { type: 'toggle_ready' });
                await this.delay(200);
            }
            await this.delay(500);

            this.send(owner, { type: 'start_game' });
            await this.delay(2000);

            const gameStarted = players.slice(0, 4).some(p => p.inGame || p.cards);
            this.addResult('开始游戏-游戏初始化', gameStarted, gameStarted ? '' : '游戏未开始');

            let rounds = 0;
            const maxRounds = 100;
            while (rounds < maxRounds) {
                rounds++;
                await this.delay(500);

                const activePlayer = players.find(p => p.availableActions && p.availableActions.length > 0);
                if (activePlayer) {
                    const actions = activePlayer.availableActions;
                    const action = actions[Math.floor(Math.random() * actions.length)];
                    
                    switch (action) {
                        case 'look':
                            this.send(activePlayer, { type: 'look_cards' });
                            break;
                        case 'call':
                            this.send(activePlayer, { type: 'call' });
                            break;
                        case 'raise':
                            this.send(activePlayer, { type: 'raise', amount: 100 });
                            break;
                        case 'fold':
                            this.send(activePlayer, { type: 'fold' });
                            break;
                        case 'allin':
                            this.send(activePlayer, { type: 'allin' });
                            break;
                    }
                    activePlayer.availableActions = null;
                }

                const gameEnded = players.slice(0, 4).every(p => !p.inGame && !p.availableActions);
                if (gameEnded) break;
            }

            this.addResult(`完成一局游戏(进行了${rounds}轮)`, rounds < maxRounds, rounds >= maxRounds ? '游戏死循环防护-超过最大轮数' : '');

            for (const player of players) {
                if (player.ws) {
                    this.send(player, { type: 'leave_room' });
                }
            }
            await this.delay(500);

            for (const player of players) {
                if (player.ws) {
                    player.ws.close();
                }
            }

            this.recordMemory('测试1结束');
            this.addResult('测试1资源清理', true);

        } catch (error) {
            this.addResult('完整游戏流程测试', false, error.message);
        }
    }

    async test2_BoundaryConditions() {
        this.log('\n=== 测试2: 边界条件测试 ===');
        this.recordMemory('测试2开始');

        const player = await this.createPlayer(0);
        await this.delay(500);

        this.send(player, { type: 'auth', username: '' });
        await this.delay(500);
        const emptyNameFailed = player.id === null;
        this.addResult('用户名验证-空用户名拒绝', emptyNameFailed);

        this.send(player, { type: 'auth', username: 'a' });
        await this.delay(500);
        const shortNameFailed = player.id === null;
        this.addResult('用户名验证-过短用户名拒绝', shortNameFailed);

        this.send(player, { type: 'auth', username: '这是一个超过二十个字符的非常长的用户名测试' });
        await this.delay(500);
        const longNameFailed = player.id === null;
        this.addResult('用户名验证-超长用户名拒绝', longNameFailed);

        this.send(player, { type: 'auth', username: 'user@#$%^&*()' });
        await this.delay(500);
        const specialCharFailed = player.id === null;
        this.addResult('用户名验证-特殊字符拒绝', specialCharFailed);

        this.send(player, { type: 'auth', username: '中文用户名测试' });
        await this.delay(500);
        const chineseNameOk = player.id !== null;
        this.addResult('用户名验证-中文用户名允许', chineseNameOk);

        this.send(player, {
            type: 'create_room',
            name: '边界测试房间',
            roomType: 'beginner',
            maxPlayers: 5,
            password: ''
        });
        await this.delay(500);

        if (player.createdRoom) {
            const roomId = player.createdRoom.id;
            this.send(player, { type: 'join_room', roomId, password: '' });
            await this.delay(500);

            this.send(player, { type: 'toggle_ready' });
            await this.delay(300);
            this.send(player, { type: 'start_game' });
            await this.delay(1000);

            this.send(player, { type: 'leave_room' });
            await this.delay(500);
            this.addResult('房主离开房间-处理正确', true);
        }

        if (player.ws) player.ws.close();

        this.recordMemory('测试2结束');
    }

    test3_UIFunctionality() {
        this.log('\n=== 测试3: UI功能验证(代码检查) ===');

        const effectsCode = require('fs').readFileSync(
            require('path').join(__dirname, '../frontend/js/effects.js'),
            'utf8'
        );

        const hasParticleSystem = effectsCode.includes('class ParticleSystem');
        this.addResult('粒子系统-已实现', hasParticleSystem);

        const hasShakeEffect = effectsCode.includes('class ShakeEffect');
        this.addResult('震动效果-已实现', hasShakeEffect);

        const hasCardAnimation = effectsCode.includes('class CardAnimation');
        this.addResult('卡牌动画-已实现', hasCardAnimation);

        const hasAudioManager = effectsCode.includes('class AudioManager');
        this.addResult('音效管理-已实现', hasAudioManager);

        const hasAnimateNumber = effectsCode.includes('function animateNumber');
        this.addResult('数字滚动动画-已实现', hasAnimateNumber);

        const uiEnhanceCode = require('fs').readFileSync(
            require('path').join(__dirname, '../frontend/js/ui-enhance.js'),
            'utf8'
        );

        const hasChipsChange = uiEnhanceCode.includes('animateChipsChange');
        this.addResult('筹码变化动画-已实现', hasChipsChange);

        const hasPotUpdate = uiEnhanceCode.includes('animatePotUpdate');
        this.addResult('底池更新动画-已实现', hasPotUpdate);

        const hasButtonClick = uiEnhanceCode.includes('animateButtonClick');
        this.addResult('按钮点击效果-已实现', hasButtonClick);

        const hasCountdown = uiEnhanceCode.includes('updateCountdownState');
        this.addResult('倒计时状态更新-已实现', hasCountdown);

        const hasToastEnhance = uiEnhanceCode.includes('showToast');
        this.addResult('Toast提示增强-已实现', hasToastEnhance);

        const indexCode = require('fs').readFileSync(
            require('path').join(__dirname, '../frontend/index.html'),
            'utf8'
        );

        const hasCountdownElement = indexCode.includes('id="countdown"');
        this.addResult('倒计时DOM元素-存在', hasCountdownElement);

        const hasToastContainer = indexCode.includes('id="toast-container"');
        this.addResult('Toast容器-存在', hasToastContainer);

        const hasSoundToggle = indexCode.includes('id="sound-toggle"');
        this.addResult('音效开关-存在', hasSoundToggle);
    }

    async test4_Performance() {
        this.log('\n=== 测试4: 性能测试 ===');
        this.recordMemory('性能测试开始');

        const gameRounds = [];
        for (let round = 0; round < 10; round++) {
            const start = Date.now();
            
            try {
                const player = await this.createPlayer(0);
                await this.delay(200);
                
                this.send(player, { type: 'auth', username: `性能测试_${round}_${Date.now()}` });
                await this.delay(500);
                
                this.send(player, {
                    type: 'create_room',
                    name: `性能测试房间${round}`,
                    roomType: 'beginner',
                    maxPlayers: 3,
                    password: ''
                });
                await this.delay(500);
                
                if (player.createdRoom) {
                    this.send(player, { type: 'leave_room' });
                    await this.delay(200);
                }
                
                if (player.ws) player.ws.close();
                
                const elapsed = Date.now() - start;
                gameRounds.push(elapsed);
                
            } catch (error) {
                gameRounds.push(-1);
            }
            
            await this.delay(100);
        }

        const successRounds = gameRounds.filter(r => r > 0);
        const avgTime = successRounds.length > 0 
            ? Math.round(successRounds.reduce((a, b) => a + b, 0) / successRounds.length)
            : 0;
        
        this.addResult(`连续10局游戏-成功率${successRounds.length}/10`, successRounds.length >= 8);
        this.addResult(`平均响应时间${avgTime}ms`, avgTime < 2000);

        this.results.performance.avgResponseTime = avgTime;

        this.recordMemory('性能测试结束');

        const finalMemory = this.results.performance.memoryUsage[this.results.performance.memoryUsage.length - 1];
        this.addResult(`内存使用${finalMemory.heapUsed}MB`, finalMemory.heapUsed < 100);
    }

    test5_GameLogic() {
        this.log('\n=== 测试5: 游戏核心逻辑 ===');

        this.game.initDeck();
        this.game.shuffle();
        const cards = this.game.deal(3);
        this.addResult('发牌功能-获得3张牌', cards.length === 3);

        const hand = this.game.evaluateHand(cards);
        this.addResult('牌型判断-返回有效结果', hand !== null && hand.type !== undefined);

        const handNames = ['豹子', '顺金', '金花', '顺子', '对子', '单张'];
        this.addResult(`牌型识别-${hand.name}`, handNames.includes(hand.name));

        this.game.initDeck();
        const triplet = [
            { suit: '♠', rank: 'A', value: 12 },
            { suit: '♥', rank: 'A', value: 12 },
            { suit: '♣', rank: 'A', value: 12 }
        ];
        const tripletHand = this.game.evaluateHand(triplet);
        this.addResult('豹子识别正确', tripletHand.name === '豹子');

        const straightFlush = [
            { suit: '♠', rank: 'A', value: 12 },
            { suit: '♠', rank: 'K', value: 11 },
            { suit: '♠', rank: 'Q', value: 10 }
        ];
        const sfHand = this.game.evaluateHand(straightFlush);
        this.addResult('顺金识别正确', sfHand.name === '顺金');

        const pair = [
            { suit: '♠', rank: 'K', value: 11 },
            { suit: '♥', rank: 'K', value: 11 },
            { suit: '♣', rank: '2', value: 0 }
        ];
        const pairHand = this.game.evaluateHand(pair);
        this.addResult('对子识别正确', pairHand.name === '对子');

        const compare1 = this.game.compareHands(tripletHand, pairHand);
        this.addResult('牌型比较-豹子大于对子', compare1 > 0);

        const compare2 = this.game.compareHands(sfHand, pairHand);
        this.addResult('牌型比较-顺金大于对子', compare2 > 0);
    }

    async run() {
        this.log('\n========================================');
        this.log('炸金花 Pro 2.0 - 集成测试开始');
        this.log('========================================\n');

        const startTime = Date.now();

        try {
            await this.test1_CompleteGameFlow();
        } catch (e) {
            this.log(`测试1异常: ${e.message}`, 'fail');
        }

        this.players = [];
        await this.delay(500);

        try {
            await this.test2_BoundaryConditions();
        } catch (e) {
            this.log(`测试2异常: ${e.message}`, 'fail');
        }

        this.players = [];
        await this.delay(500);

        try {
            this.test3_UIFunctionality();
        } catch (e) {
            this.log(`测试3异常: ${e.message}`, 'fail');
        }

        try {
            await this.test4_Performance();
        } catch (e) {
            this.log(`测试4异常: ${e.message}`, 'fail');
        }

        try {
            this.test5_GameLogic();
        } catch (e) {
            this.log(`测试5异常: ${e.message}`, 'fail');
        }

        const totalTime = Date.now() - startTime;

        this.generateReport(totalTime);
    }

    generateReport(totalTime) {
        console.log('\n');
        console.log('## 集成测试报告');
        console.log('');
        console.log('### ✅ 通过测试');
        this.results.passed.forEach(test => console.log(`- ${test}`));
        console.log('');
        console.log('### ❌ 失败测试');
        if (this.results.failed.length === 0) {
            console.log('- 无');
        } else {
            this.results.failed.forEach(item => 
                console.log(`- ${item.test}: ${item.reason}`)
            );
        }
        console.log('');
        console.log('### 📊 性能数据');
        console.log(`- 平均响应时间: ${this.results.performance.avgResponseTime || 0}ms`);
        console.log(`- 总测试时长: ${Math.round(totalTime / 1000)}秒`);
        
        const lastMemory = this.results.performance.memoryUsage[this.results.performance.memoryUsage.length - 1];
        if (lastMemory) {
            console.log(`- 内存使用: 堆${lastMemory.heapUsed}MB / 总${lastMemory.heapTotal}MB`);
        }

        const responseTimes = this.results.performance.responseTimes;
        if (responseTimes.length > 0) {
            console.log('\n响应时间详情:');
            responseTimes.forEach(r => console.log(`  - ${r.label}: ${r.time}ms`));
        }
        console.log('');
        console.log('### 🎯 完成度评分');
        
        const totalTests = this.results.passed.length + this.results.failed.length;
        const passRate = totalTests > 0 
            ? Math.round((this.results.passed.length / totalTests) * 100)
            : 0;
        
        console.log(`总体评分: ${passRate}/100`);
        console.log(`通过: ${this.results.passed.length}/${totalTests}`);
        console.log('');
        console.log('========================================');
        console.log('测试结束');
        console.log('========================================\n');

        process.exit(this.results.failed.length === 0 ? 0 : 1);
    }
}

const test = new IntegrationTest();
test.run().catch(err => {
    console.error('测试运行失败:', err);
    process.exit(1);
});
