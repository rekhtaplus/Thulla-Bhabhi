import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, playCard, botChoose, legalCards, GameError, requestCards, respondRequest, trickPause } from '../engine.js';

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const totalCards = (s) =>
  Object.values(s.hands).reduce((n, h) => n + h.length, 0) + s.trick.length + s.discarded;

test('deal: sab cards baante gaye aur AS wala pehle khelta hai', () => {
  for (let n = 2; n <= 6; n++) {
    const s = newGame(Array.from({ length: n }, (_, i) => 'p' + i), seeded(n));
    assert.equal(totalCards(s), 52);
    assert.ok(s.hands[s.turn].includes('AS'));
    assert.deepEqual(legalCards(s, s.turn), ['AS']);
  }
});

test('galat baari aur suit na follow karna reject hota hai', () => {
  const s = newGame(['a', 'b', 'c'], seeded(1));
  const other = s.order.find((u) => u !== s.turn);
  assert.throws(() => playCard(s, other, s.hands[other][0]), GameError);
  const s2 = playCard(s, s.turn, 'AS');
  const p = s2.turn;
  const offSuit = s2.hands[p].find((c) => !c.endsWith('S'));
  if (s2.hands[p].some((c) => c.endsWith('S')) && offSuit) {
    assert.throws(() => playCard(s2, p, offSuit), /follow suit/);
  }
});

test('thulla: sab se bara led-suit card wala cards uthata hai', () => {
  const s = {
    order: ['a', 'b', 'c'],
    hands: { a: ['5H', '2C'], b: ['KH', '3C'], c: ['9D', '4C'] },
    turn: 'a', leader: 'a', trick: [], ledSuit: null, trickPlayers: ['a', 'b', 'c'],
    firstTrick: false, finished: [], bhabhi: null, over: false, moveNo: 0, lastTrick: null, discarded: 46,
  };
  let x = playCard(s, 'a', '5H');
  x = playCard(x, 'b', 'KH');
  x = playCard(x, 'c', '9D'); // c ke paas heart nahi: thulla
  assert.equal(x.lastTrick.type, 'thulla');
  assert.equal(x.lastTrick.winner, 'b');
  assert.deepEqual([...x.hands.b].sort(), ['3C', '5H', '9D', 'KH'].sort());
  assert.equal(x.turn, 'b');
  assert.equal(totalCards(x), 52);
});

test('pehli trick mein thulla nahi lagta', () => {
  const s = {
    order: ['a', 'b'],
    hands: { a: ['AS', '2H'], b: ['3D', '4D'] },
    turn: 'a', leader: 'a', trick: [], ledSuit: null, trickPlayers: ['a', 'b'],
    firstTrick: true, finished: [], bhabhi: null, over: false, moveNo: 0, lastTrick: null, discarded: 48,
  };
  let x = playCard(s, 'a', 'AS');
  x = playCard(x, 'b', '3D');
  assert.equal(x.lastTrick.type, 'clean');
  assert.equal(x.hands.a.length + x.hands.b.length, 2);
  assert.equal(x.turn, 'a');
});

test('aakhri player Bhabi banta hai', () => {
  const s = {
    order: ['a', 'b'],
    hands: { a: ['5H'], b: ['KH', '2C'] },
    turn: 'a', leader: 'a', trick: [], ledSuit: null, trickPlayers: ['a', 'b'],
    firstTrick: false, finished: [], bhabhi: null, over: false, moveNo: 0, lastTrick: null, discarded: 49,
  };
  let x = playCard(s, 'a', '5H');
  x = playCard(x, 'b', 'KH');
  assert.equal(x.over, true);
  assert.deepEqual(x.finished, ['a']);
  assert.equal(x.bhabhi, 'b');
});

test('jeetne wala bach jaye to agla player chaal chalta hai', () => {
  const s = {
    order: ['a', 'b', 'c'],
    hands: { a: ['5H', '2C'], b: ['KH'], c: ['9H', '4C'] },
    turn: 'a', leader: 'a', trick: [], ledSuit: null, trickPlayers: ['a', 'b', 'c'],
    firstTrick: false, finished: [], bhabhi: null, over: false, moveNo: 0, lastTrick: null, discarded: 46,
  };
  let x = playCard(s, 'a', '5H');
  x = playCard(x, 'b', 'KH');
  x = playCard(x, 'c', '9H');
  assert.deepEqual(x.finished, ['b']);
  assert.equal(x.turn, 'c');
  assert.deepEqual(x.trickPlayers, ['a', 'c']);
});

test('2000 random bot games: har game khatam hoti hai aur cards poore rehte hain', () => {
  let thullas = 0;
  for (let g = 0; g < 2000; g++) {
    const n = 2 + (g % 5);
    const rng = seeded(g + 7);
    let s = newGame(Array.from({ length: n }, (_, i) => 'p' + i), rng);
    let moves = 0;
    while (!s.over) {
      const legal = legalCards(s, s.turn);
      const card = g % 2 ? botChoose(s, s.turn) : legal[Math.floor(rng() * legal.length)];
      s = playCard(s, s.turn, card);
      if (s.lastTrick?.type === 'thulla' && s.lastTrick.moveNo === s.moveNo) thullas++;
      assert.equal(totalCards(s), 52);
      assert.ok(++moves < 20000, 'game atak gayi');
    }
    assert.equal(s.finished.length + (s.bhabhi ? 1 : 0), n);
  }
  assert.ok(thullas > 0);
});

const thullaSetup = () => {
  const s = {
    order: ['a', 'b', 'c', 'd'],
    hands: { a: ['5H', '2C'], b: ['KH', '3C'], c: ['9D', '4C', '7S'], d: ['6H', '8C'] },
    turn: 'a', leader: 'a', trick: [], ledSuit: null, trickPlayers: ['a', 'b', 'c', 'd'],
    firstTrick: false, finished: [], bhabhi: null, over: false, moveNo: 0, lastTrick: null, discarded: 43,
  };
  let x = playCard(s, 'a', '5H');
  x = playCard(x, 'b', 'KH');
  return playCard(x, 'c', '9D'); // thulla: b uthata hai
};

test('patte maangna: thulla ke baad b, c se maang sakta hai; haan pe c safe', () => {
  const x = thullaSetup();
  assert.deepEqual(x.canRequest, { by: 'b', to: 'c' });
  assert.throws(() => requestCards(x, 'a'), GameError);
  const r = requestCards(x, 'b');
  assert.deepEqual(r.pendingRequest, { from: 'b', to: 'c' });
  assert.throws(() => playCard(r, 'b', '3C'), /Waiting/);
  assert.throws(() => respondRequest(r, 'b', true), GameError);
  assert.equal(trickPause(r), 0);
  const y = respondRequest(r, 'c', true);
  assert.equal(y.hands.c.length, 0);
  assert.ok(y.finished.includes('c'));
  assert.equal(y.hands.b.length, 4 + 2);
  assert.equal(y.turn, 'b');
  assert.equal(y.pendingRequest, null);
  assert.equal(totalCards(y), 52);
  assert.deepEqual(y.transfer, { from: 'b', to: 'c', count: 2, n: 1 });
});

test('patte maangna: na karne pe kuch nahi badalta; chaal chalne ke baad maang nahi sakte', () => {
  const x = thullaSetup();
  const n = respondRequest(requestCards(x, 'b'), 'c', false);
  assert.equal(n.hands.c.length, 2);
  assert.equal(n.canRequest, null);
  assert.throws(() => requestCards(n, 'b'), GameError);
  const p = playCard(x, 'b', '3C');
  assert.equal(p.canRequest, null);
});
