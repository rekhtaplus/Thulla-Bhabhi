// Room logic ke tests (Cloudflare ke baghair). Chalane ka tareeqa: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.js';
import * as P from '../src/profile.js';
import * as catalog from '../../shared/catalog.js';

const host = (uid = 'u_a', name = 'Ali') => L.newPlayer(uid, name, false, P.freshProfile(name));

test('private room: bots, start, game plays to the end with rewards', () => {
  const R = L.newRoom({ id: 'r1', code: 'ABCDEF', type: 'private', maxPlayers: 4, host: host() });
  assert.throws(() => L.addBot(R, 'u_x'), /host/);
  L.addBot(R, 'u_a'); L.addBot(R, 'u_a');
  L.start(R, 'u_a');
  assert.equal(R.room.status, 'playing');
  assert.equal(R.room.game.order.length, 3);
  let effects = [];
  let guard = 0;
  // Sab ko bot ki tarah time out karwa ke game poori
  while (R.room.status === 'playing' && guard++ < 500) {
    effects = L.timeoutTurn(R, R.room.turnDeadline + 1) || effects;
  }
  assert.equal(R.room.status, 'finished');
  assert.ok(R.room.result.bhabhi);
  assert.equal(effects.length, 1, 'only the human gets a profile update');
  assert.equal(effects[0].uid, 'u_a');
  assert.equal(effects[0].inc.games, 1);
  // insaan 2 baari time out hua to autoplay
  assert.equal(R.room.players[0].autoplay, true);
  L.rematch(R, 'u_a');
  assert.equal(R.room.round, 2);
});

test('public room fills with bots and starts', () => {
  const R = L.newRoom({ id: 'r2', code: 'QWERTY', type: 'public', maxPlayers: 4, host: host() });
  L.join(R, 'u_b', 'Babar', P.freshProfile('Babar'));
  assert.equal(R.room.openSeats, 2);
  assert.throws(() => L.join(R, 'u_x', 'Extra', {}), /partner/, 'party is only 2');
  assert.equal(L.fillTick(R, Date.now() + 60000), false, 'no bots before Start');
  assert.throws(() => L.startSearch(R, 'u_b'), /host/);
  L.startSearch(R, 'u_a');
  assert.equal(L.fillTick(R, Date.now()), false, 'too early');
  assert.equal(L.fillTick(R, R.room.fillAt), true);
  assert.equal(R.room.players.length, 3);
  L.fillTick(R, R.room.fillAt);
  assert.equal(R.room.status, 'playing');
  assert.throws(() => L.join(R, 'u_c', 'Chand', {}), /already started/);
});

test('fourth human starts a public game; leaving hands over to a bot', () => {
  const R = L.newRoom({ id: 'r3', code: 'ZXCVBN', type: 'public', maxPlayers: 4, host: host() });
  L.join(R, 'u_b', 'P b', { coins: 500 });
  // Doosri table ki party yahan aa jaye
  const other = L.newRoom({ id: 'r3b', code: 'PARTYY', type: 'public', maxPlayers: 4, host: host('u_c', 'Chand') });
  L.join(other, 'u_d', 'Dani', { coins: 500 });
  const party = L.partyFor(other, 'u_c');
  assert.throws(() => L.joinMany(R, party), /not available/, 'not searching yet');
  L.startSearch(R, 'u_a');
  L.joinMany(R, party);
  L.moveTo(other, 'r3');
  assert.equal(other.room.movedTo, 'r3');
  assert.equal(R.room.status, 'playing');
  L.leave(R, 'u_a');
  assert.equal(R.room.players[0].left, true);
  assert.notEqual(R.room.hostUid, 'u_a');
  for (const u of ['u_b', 'u_c', 'u_d']) L.leave(R, u);
  assert.equal(R.room.status, 'closed');
});

test('reactions: locked emotes and spam are blocked', () => {
  const R = L.newRoom({ id: 'r4', code: 'ASDFGH', type: 'private', maxPlayers: 2, host: host() });
  L.reaction(R, 'u_a', 'c1');
  assert.throws(() => L.reaction(R, 'u_a', 'c2'), /Slow down/);
  R.room.reactions.u_a.t = 0;
  assert.throws(() => L.reaction(R, 'u_a', 'e7'), /locked/);
  assert.throws(() => L.reaction(R, 'u_z', 'c1'), /not at this table/);
  assert.equal(L.publicRoom(R.room).players[0].emotes, undefined);
});

test('profile: buy, equip, spin cooldown', () => {
  const p = P.freshProfile('Ali');
  assert.throws(() => P.equip(p, 'deck', 'onyx'), /Buy/);
  p.coins = 100000; p.gems = 100;
  P.buy(p, 'deck', 'onyx');
  P.equip(p, 'deck', 'onyx');
  assert.equal(p.equip.deck, 'onyx');
  const r = P.spin(p);
  assert.ok(r.nextAt > Date.now());
  assert.equal(p.pending.length, 1);
  assert.throws(() => P.spin(p), /not ready/);
});

test('classic bet: Bhabhi pays, safe players share, trophies and table wins', () => {
  const R = L.newRoom({ id: 'r9', code: 'BETBET', type: 'public', maxPlayers: 4, tableId: 'karachi', host: host() });
  assert.equal(R.room.fee, 500);
  assert.throws(() => L.join(R, 'u_p', 'Poor', { coins: 100 }), /500 coins/);
  L.startSearch(R, 'u_a');
  for (let i = 0; i < 3; i++) L.fillTick(R, R.room.fillAt);
  assert.equal(R.room.status, 'playing');
  let effects = [];
  let g = 0;
  while (R.room.status === 'playing' && g++ < 500) effects = L.timeoutTurn(R, R.room.turnDeadline + 1) || effects;
  const res = R.room.result;
  const me = effects[0].inc;
  if (res.bhabhi === 'u_a') { assert.equal(me.coins, -500); assert.equal(me.trophies, -5); assert.equal(me.tableWin, 0); }
  else { assert.equal(me.coins, 186); assert.equal(me.trophies, 3); assert.equal(me.tableWin, 1); }
  assert.throws(() => L.rematch(R, 'u_a'), /new Classic/);
});

test('profile: rewards wait for claim, stage once, table unlock, streak', () => {
  const p = P.freshProfile('Ali');
  P.addStats(p, { xp: 40, coins: 53, table: 'lahore', tableWin: 1, trophies: 3 });
  assert.equal(p.coins, 500, 'nothing added before claim');
  assert.deepEqual(p.pending.map((r) => r.kind), ['game', 'level']);
  assert.equal(p.streak, 1);
  const r = P.claim(p, p.pending[0].id);
  assert.equal(r.coins, 53);
  assert.equal(p.coins, 553);
  P.claim(p, 'all');
  assert.equal(p.coins, 653);
  assert.equal(p.pending.length, 0);
  P.addStats(p, { trophies: 22 });
  assert.equal(p.trophies, 25);
  assert.deepEqual(p.pending.map((r) => r.road), [0, 1], '10 and 20 reached');
  P.addStats(p, { trophies: -20 }); P.addStats(p, { trophies: 20 });
  assert.equal(p.pending.length, 2, 'road reward only once');
  P.claim(p, 'all');
  P.addStats(p, { coins: -50000, table: 'lahore', tableWin: 0 });
  assert.equal(p.coins, 0);
  assert.equal(p.streak, 0);
  assert.equal(p.bestStreak, 1);
  for (let i = 0; i < 2; i++) P.addStats(p, { table: 'lahore', tableWin: 1 });
  assert.equal(catalog.tableUnlocked(p, 'karachi'), true);
  const s = P.spin(p);
  assert.equal(p.pending.at(-1).kind, 'spin');
  assert.ok(s.prize.coins || s.prize.gems);
});

test('reports: 3 different players pause chat; name reports reset the name', () => {
  const p = P.freshProfile('BadName');
  P.addReport(p, 'u_r1', 'chat');
  P.addReport(p, 'u_r1', 'chat');
  P.addReport(p, 'u_r2', 'chat');
  assert.ok(!p.chatBanUntil, 'same reporter counts once');
  const r = P.addReport(p, 'u_r3', 'chat');
  assert.equal(r.action, 'chat-paused');
  assert.ok(p.chatBanUntil > Date.now());
  for (const u of ['u_a1', 'u_a2', 'u_a3']) P.addReport(p, u, 'name');
  assert.match(p.name, /^Player\d{4}$/);
  // Room: paused player cannot send custom text, quick chat still works
  const R = L.newRoom({ id: 'r5', code: 'CHATBN', type: 'private', maxPlayers: 2, host: L.newPlayer('u_a', 'Ali', false, p) });
  assert.throws(() => L.reaction(R, 'u_a', 't:hello'), /paused/);
  L.reaction(R, 'u_a', 'c1');
  assert.equal(L.publicRoom(R.room).players[0].chatBan, undefined);
});
