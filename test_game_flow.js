const WebSocket = require('ws');
const delay = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function assert(cond, msg) {
  if (cond) { pass++; console.log(`  [PASS] ${msg}`); }
  else { fail++; console.log(`  [FAIL] ${msg}`); }
}

async function gameFlowTest() {
  console.log('=== E2E Game Flow Test ===\n');
  const ts = Date.now();
  const u1 = 'flow_a_' + ts;
  const u2 = 'flow_b_' + ts;

  // ---- Register 2 users ----
  const w1 = new WebSocket('ws://localhost:3001');
  await new Promise(r => w1.on('open', r));
  const buf1 = []; w1.on('message', d => buf1.push(JSON.parse(d.toString())));
  w1.send(JSON.stringify({type:'register',username:u1,password:'pass123'}));
  await delay(200);
  const reg1 = buf1.find(m => m.type==='register_success');
  assert(!!reg1, `User1 registered: ${u1}`);

  const w2 = new WebSocket('ws://localhost:3001');
  await new Promise(r => w2.on('open', r));
  const buf2 = []; w2.on('message', d => buf2.push(JSON.parse(d.toString())));
  w2.send(JSON.stringify({type:'register',username:u2,password:'pass123'}));
  await delay(200);
  const reg2 = buf2.find(m => m.type==='register_success');
  assert(!!reg2, `User2 registered: ${u2}`);

  const pid1 = reg1.playerId;
  const pid2 = reg2.playerId;

  // ---- Auth both ----
  w1.send(JSON.stringify({type:'auth',username:u1,playerId:pid1}));
  await delay(100);
  assert(buf1.find(m => m.type==='auth_success'), 'User1 auth');

  w2.send(JSON.stringify({type:'auth',username:u2,playerId:pid2}));
  await delay(100);
  assert(buf2.find(m => m.type==='auth_success'), 'User2 auth');

  // ---- Create room ----
  w1.send(JSON.stringify({type:'create_room',name:'flow-test',roomType:'beginner',maxPlayers:4,password:''}));
  await delay(200);
  const created = buf1.find(m => m.type==='room_created');
  assert(!!created, 'Room created');
  const roomId = created.room.id;

  // ---- Join room ----
  w2.send(JSON.stringify({type:'join_room',roomId,password:''}));
  await delay(200);
  assert(buf2.find(m => m.type==='joined_room'), 'User2 joined room');

  // ---- Ready both ----
  w1.send(JSON.stringify({type:'toggle_ready'}));
  await delay(100);
  w2.send(JSON.stringify({type:'toggle_ready'}));
  await delay(300);

  // ---- Start game ----
  w1.send(JSON.stringify({type:'start_game'}));
  await delay(300);
  const gs1 = buf1.find(m => m.type==='game_started');
  assert(!!gs1, 'Game started');
  if (gs1) console.log('       Hands dealt:', gs1.holeCards ? gs1.holeCards.length : 'N/A', 'rounds:', gs1.roundCount);

  // ---- Round 1: Ante auto-collected, now it's someone's turn ----
  // Determine whose turn from turn_changed message
  const turnMsg = buf1.find(m => m.type==='turn_changed') || buf2.find(m => m.type==='turn_changed');
  assert(!!turnMsg, 'Turn assigned');
  const currentPlayerId = turnMsg ? turnMsg.playerId : null;
  console.log('       Current turn:', turnMsg ? turnMsg.playerName : 'unknown');

  // ---- Test: Current player 看牌 (look) ----
  const curBuf = currentPlayerId === pid1 ? buf1 : buf2;
  const curWS = currentPlayerId === pid1 ? w1 : w2;
  // ---- Test: Current player 看牌 (look_cards) ----
  curWS.send(JSON.stringify({type:'look_cards'}));
  await delay(200);
  const cardsInfo = curBuf.find(m => m.type==='cards_info');
  assert(!!cardsInfo, `${turnMsg.playerName} looked (cards_info)`);
  if (cardsInfo) console.log('       Cards:', cardsInfo.cards.map(c=>c.rank+c.suit).join(' '), '-', cardsInfo.handType);

  const otherWS = currentPlayerId === pid1 ? w2 : w1;
  const otherBuf = currentPlayerId === pid1 ? buf2 : buf1;

  // ---- Test: Current player 加注 (raise) ----
  curWS.send(JSON.stringify({type:'raise',amount:50}));
  await delay(200);
  const raised = curBuf.find(m => m.type==='player_raised');
  assert(!!raised, `${turnMsg.playerName} raise 50`);

  // ---- Next player 跟注 (call) ----

  otherWS.send(JSON.stringify({type:'call'}));
  await delay(200);
  const called = otherBuf.find(m => m.type==='player_called');
  assert(!!called, 'Next player call');

  // Wait for next turn and then fold to end game
  await delay(2000); // wait for potential turn changes

  let goEarly = buf1.find(m => m.type==='game_over') || buf2.find(m => m.type==='game_over');

  if (!goEarly) {
    // Find the latest turn_changed message
    const allTurn1 = buf1.filter(m => m.type==='turn_changed');
    const allTurn2 = buf2.filter(m => m.type==='turn_changed');
    const lastTurn = allTurn1.length > 0 ? allTurn1[allTurn1.length-1] : (allTurn2.length > 0 ? allTurn2[allTurn2.length-1] : null);
    
    if (lastTurn) {
      console.log('       Current turn:', lastTurn.playerName);
      const foldWS = lastTurn.playerId === pid1 ? w1 : w2;
      foldWS.send(JSON.stringify({type:'fold'}));
      await delay(1000);
      goEarly = buf1.find(m => m.type==='game_over') || buf2.find(m => m.type==='game_over');
    } else {
      console.log('       No turn_changed found');
    }
  }

  // If still not ended, try compare on the next turn
  if (!goEarly) {
    const allTurn1 = buf1.filter(m => m.type==='turn_changed');
    const allTurn2 = buf2.filter(m => m.type==='turn_changed');
    const lastTurn = allTurn1.length > 0 ? allTurn1[allTurn1.length-1] : (allTurn2.length > 0 ? allTurn2[allTurn2.length-1] : null);
    if (lastTurn) {
      const cmpWS = lastTurn.playerId === pid1 ? w1 : w2;
      cmpWS.send(JSON.stringify({type:'compare',targetPlayerId:lastTurn.playerId === pid1 ? pid2 : pid1}));
      await delay(1000);
      goEarly = buf1.find(m => m.type==='game_over') || buf2.find(m => m.type==='game_over');
    }
  }

  assert(!!goEarly, 'Game ended');
  if (goEarly) console.log('       Winner:', goEarly.winner.name, 'Pot:', goEarly.pot);

  // ---- Test: Round reset triggers after game over ----
  await delay(5500); // server delays 5s before round_reset
  const reset = buf1.find(m => m.type==='round_reset');
  assert(!!reset, 'Round reset received');
  if (reset) console.log('       New round ready, status:', reset.room.status);

  // ---- Play a second round ----
  if (reset && reset.room.status === 'betting') {
    const turn2Msg = buf1.find(m => m.type==='turn_changed');
    if (turn2Msg) {
      console.log('       Round 2 turn:', turn2Msg.playerName);
      const curWS2 = turn2Msg.playerId === pid1 ? w1 : w2;
      curWS2.send(JSON.stringify({type:'fold'}));
      await delay(600);
      const go2 = buf1.find(m => m.type==='game_over') || buf2.find(m => m.type==='game_over');
      assert(!!go2, 'Round 2 ended by fold');
      if (go2) console.log('       Round 2 winner:', go2.winner.name);
    }
  } else {
    console.log('       NOTE: Could not test round 2 (status:', reset ? reset.room.status : 'no reset', ')');
  }

  w1.close();
  w2.close();

  console.log(`\n=== Results: ${pass} passed, ${fail} failed ===`);
  process.exit(fail > 0 ? 1 : 0);
}

gameFlowTest().catch(e => { console.error('FATAL:', e); process.exit(1); });
