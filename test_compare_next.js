const WebSocket = require('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function test() {
    console.log('=== 测试比牌结束→自动下一局 ===\n');
    const ws1 = new WebSocket('ws://localhost:3001');
    const ws2 = new WebSocket('ws://localhost:3001');
    const q1 = [], q2 = [];
    ws1.on('message', d => { const m = JSON.parse(d); q1.push(m); console.log('[P1]', m.type, m.gameOver||'', m.winner?.name||'', m.shouldContinue!==undefined?`cont=${m.shouldContinue}`:''); });
    ws2.on('message', d => { const m = JSON.parse(d); q2.push(m); console.log('[P2]', m.type, m.gameOver||'', m.winner?.name||''); });
    const wait = (q, t, ms=12000) => new Promise((ok,no) => { const ti=setTimeout(()=>no(t+'超时'),ms); const c=()=>{const m=q.find(x=>x.type===t);if(m){clearTimeout(ti);q.splice(q.indexOf(m),1);ok(m)}else setTimeout(c,100)};c(); });
    try {
        await Promise.all([new Promise(r=>ws1.on('open',r)), new Promise(r=>ws2.on('open',r))]);
        ws1.send(JSON.stringify({type:'auth',userId:'t1',username:'P1'}));
        ws2.send(JSON.stringify({type:'auth',userId:'t2',username:'P2'}));
        await sleep(500);
        ws1.send(JSON.stringify({type:'create_room',name:'T',roomType:'beginner'}));
        const rc = await wait(q1,'room_created');
        const rid = rc.roomId;
        ws2.send(JSON.stringify({type:'join_room',roomId:rid}));
        await wait(q2,'joined_room');
        await sleep(300);
        ws1.send(JSON.stringify({type:'toggle_ready'}));
        await sleep(300);
        ws2.send(JSON.stringify({type:'toggle_ready'}));
        await wait(q1,'game_started',10000);
        console.log('第1局开始!');
        await wait(q1,'deal_cards');
        await wait(q2,'deal_cards');
        await sleep(1000);
        
        // 获取对方playerId
        const p1Auth = q1.find(m => m.type === 'auth_success');
        const p2Auth = q2.find(m => m.type === 'auth_success');
        const p1Id = p1Auth?.playerId;
        const p2Id = p2Auth?.playerId;
        console.log(`P1=${p1Id}, P2=${p2Id}`);
        
        // P1看牌
        ws1.send(JSON.stringify({type:'look_cards'}));
        await sleep(500);
        
        // P1比牌P2
        console.log('P1比牌P2...');
        ws1.send(JSON.stringify({type:'compare', targetId: p2Id}));
        
        // 等待compare_result
        const cr = await wait(q1,'compare_result',10000);
        console.log(`比牌结果: gameOver=${cr.gameOver}, shouldContinue=${cr.shouldContinue}, winnerId=${cr.winnerId}`);
        
        // 等待game_over
        console.log('等待game_over...');
        const go = await wait(q1,'game_over',15000);
        console.log('第1局结束! 赢家:', go.winner?.name||'无', 'isAbnormal:', go.isAbnormal||false);
        
        // 等待round_reset
        console.log('等待round_reset...');
        await wait(q1,'round_reset',10000);
        console.log('收到round_reset! 自动准备...');
        
        ws1.send(JSON.stringify({type:'toggle_ready'}));
        await sleep(300);
        ws2.send(JSON.stringify({type:'toggle_ready'}));
        
        console.log('等待第2局game_started...');
        await wait(q1,'game_started',15000);
        console.log('\n========== 成功! 比牌后第2局自动开始! ==========');
        ws1.close(); ws2.close(); process.exit(0);
    } catch(e) {
        console.error('失败:', e);
        console.log('P1消息:', q1.map(m=>m.type).join(','));
        console.log('P2消息:', q2.map(m=>m.type).join(','));
        ws1.close(); ws2.close(); process.exit(1);
    }
}
test();
