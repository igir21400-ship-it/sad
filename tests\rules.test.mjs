import test from 'node:test';
import assert from 'node:assert/strict';
import { buyItem, determineRoundWinner, formatClock, makeLoadout, nextRoundState } from '../src/game/rules.js';

function player({ team = 'ct', money = 3700, loadout = makeLoadout() } = {}) { return { team, money, loadout }; }

test('team restricted rifles cannot be bought by the other side', () => {
  assert.equal(buyItem(player({ team: 'ct' }), 'vektor').reason, 'team_restricted');
  assert.equal(buyItem(player({ team: 't' }), 'car4').reason, 'team_restricted');
});

test('buying a weapon spends money and fills its magazine', () => {
  const result = buyItem(player(), 'car4');
  assert.equal(result.ok, true);
  assert.equal(result.player.money, 1000);
  assert.equal(result.player.loadout.weaponId, 'car4');
  assert.equal(result.player.loadout.ammo, 30);
  assert.equal(result.player.loadout.reserve, 90);
});

test('buying works when the player carries non-cloneable 3D objects', () => {
  const original = { ...player(), group: { onRotationChange() {} } };
  const result = buyItem(original, 'car4');
  assert.equal(result.ok, true);
  assert.equal(result.player.money, 1000);
  assert.equal(result.player.group, original.group);
  assert.equal(original.money, 3700);
  assert.equal(original.loadout.weaponId, 'sidearm');
});

test('purchases fail without changing the player when funds are too low', () => {
  const original = player({ money: 1000 });
  const result = buyItem(original, 'scout');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'insufficient_funds');
  assert.equal(result.player.money, 1000);
});

test('armor and grenade limits are enforced', () => {
  let current = player();
  current = buyItem(current, 'armor').player;
  assert.equal(current.loadout.armor, 100);
  assert.equal(current.loadout.helmet, true);
  assert.equal(buyItem(current, 'armor').reason, 'already_owned');
  current = buyItem(current, 'flash').player;
  current = buyItem(current, 'flash').player;
  assert.equal(current.loadout.grenades.flash, 2);
  assert.equal(buyItem(current, 'flash').reason, 'inventory_full');
});

test('round winner follows elimination, bomb and timeout rules', () => {
  assert.equal(determineRoundWinner({ aliveCt: 5, aliveT: 0, bombPlanted: false, bombTimer: 0, timeLeft: 20 }), 'ct');
  assert.equal(determineRoundWinner({ aliveCt: 2, aliveT: 4, bombPlanted: false, bombTimer: 0, timeLeft: 0 }), 'ct');
  assert.equal(determineRoundWinner({ aliveCt: 1, aliveT: 0, bombPlanted: true, bombTimer: 14, timeLeft: 40 }), null);
  assert.equal(determineRoundWinner({ aliveCt: 0, aliveT: 2, bombPlanted: true, bombTimer: 8, timeLeft: 40 }), 't');
  assert.equal(determineRoundWinner({ aliveCt: 2, aliveT: 1, bombPlanted: true, bombTimer: 0, timeLeft: 40 }), 't');
});

test('next round carries scores, increases loser reward and resets the buy phase', () => {
  const result = nextRoundState({ scoreCt: 2, scoreT: 1, round: 4, previousWinner: 'ct', moneyCt: 5000, moneyT: 3400, lossStreakCt: 1, lossStreakT: 2 });
  assert.equal(result.scoreCt, 3);
  assert.equal(result.scoreT, 1);
  assert.equal(result.moneyCt, 8250);
  assert.equal(result.moneyT, 5800);
  assert.equal(result.round, 5);
  assert.equal(result.phase, 'buy');
  assert.equal(result.secondsLeft, 15);
});

test('clock formatting never returns negative time', () => {
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(-3), '00:00');
});


