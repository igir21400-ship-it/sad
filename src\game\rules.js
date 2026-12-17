export const WEAPONS = Object.freeze({
  sidearm: { id: 'sidearm', name: 'M-9', category: 'ПИСТОЛЕТ', price: 0, damage: 28, range: 48, rpm: 360, magazine: 15, reserve: 60, spread: 0.009, recoil: 0.014, glyph: '◈', team: 'both' },
  car4: { id: 'car4', name: 'CAR-4', category: 'ШТУРМОВАЯ ВИНТОВКА', price: 2700, damage: 31, range: 100, rpm: 650, magazine: 30, reserve: 90, spread: 0.006, recoil: 0.018, glyph: '╱╲', team: 'ct' },
  vektor: { id: 'vektor', name: 'V-74', category: 'ШТУРМОВАЯ ВИНТОВКА', price: 2950, damage: 34, range: 96, rpm: 600, magazine: 30, reserve: 90, spread: 0.007, recoil: 0.021, glyph: '╲╱', team: 't' },
  smg: { id: 'smg', name: 'MP-12', category: 'ПИСТОЛЕТ-ПУЛЕМЁТ', price: 1250, damage: 22, range: 58, rpm: 800, magazine: 30, reserve: 120, spread: 0.012, recoil: 0.012, glyph: '╴╶', team: 'both' },
  scout: { id: 'scout', name: 'S-90', category: 'МАРКСМАНСКАЯ ВИНТОВКА', price: 3900, damage: 80, range: 180, rpm: 48, magazine: 5, reserve: 25, spread: 0.001, recoil: 0.05, glyph: '⟍', team: 'both' },
  shotgun: { id: 'shotgun', name: 'B-12', category: 'ДРОБОВИК', price: 2100, damage: 13, range: 23, rpm: 72, magazine: 7, reserve: 35, spread: 0.038, recoil: 0.04, glyph: '⌁', team: 'both', pellets: 7 },
});

export const SHOP = Object.freeze([
  { id: 'car4', type: 'rifle', label: 'Сбалансированная винтовка', slot: 'Основное' },
  { id: 'vektor', type: 'rifle', label: 'Высокий урон', slot: 'Основное' },
  { id: 'smg', type: 'smg', label: 'Ближний бой', slot: 'Основное' },
  { id: 'scout', type: 'rifle', label: 'Точная стрельба', slot: 'Основное' },
  { id: 'shotgun', type: 'shotgun', label: 'Сражение в помещениях', slot: 'Основное' },
  { id: 'armor', type: 'gear', name: 'Бронежилет + шлем', price: 1000, label: 'Защита', slot: 'Снаряжение', glyph: '▰' },
  { id: 'smoke', type: 'gear', name: 'Дымовая граната', price: 300, label: 'Маскировка', slot: 'Гранаты', glyph: '◌' },
  { id: 'flash', type: 'gear', name: 'Светошумовая граната', price: 200, label: 'Ослепление', slot: 'Гранаты', glyph: '✳' },
  { id: 'frag', type: 'gear', name: 'Осколочная граната', price: 300, label: 'Урон по области', slot: 'Гранаты', glyph: '◉' },
]);

export const ROUND_SECONDS = 105;
export const BUY_SECONDS = 15;
export const BOMB_SECONDS = 35;

export function makeLoadout() {
  return { weaponId: 'sidearm', ammo: WEAPONS.sidearm.magazine, reserve: WEAPONS.sidearm.reserve, armor: 0, helmet: false, grenades: { smoke: 0, flash: 0, frag: 0 } };
}

export function buyItem(player, itemId) {
  const item = SHOP.find((entry) => entry.id === itemId);
  if (!item) return { ok: false, reason: 'unknown_item', player };
  const cost = item.type === 'rifle' || item.type === 'smg' || item.type === 'shotgun' ? WEAPONS[item.id].price : item.price;
  if (player.money < cost) return { ok: false, reason: 'insufficient_funds', player };
  if (player.team === 'ct' && item.id === 'vektor') return { ok: false, reason: 'team_restricted', player };
  if (player.team === 't' && item.id === 'car4') return { ok: false, reason: 'team_restricted', player };
  if (item.id === 'armor' && player.loadout.armor >= 100 && player.loadout.helmet) return { ok: false, reason: 'already_owned', player };
  if (item.type === 'gear' && item.id !== 'armor' && player.loadout.grenades[item.id] >= (item.id === 'flash' ? 2 : 1)) return { ok: false, reason: 'inventory_full', player };

  const next = {
    ...player,
    loadout: {
      ...player.loadout,
      grenades: { ...player.loadout.grenades },
    },
  };
  next.money -= cost;
  if (item.type !== 'gear') {
    const weapon = WEAPONS[item.id];
    next.loadout.weaponId = item.id;
    next.loadout.ammo = weapon.magazine;
    next.loadout.reserve = weapon.reserve;
  } else if (item.id === 'armor') {
    next.loadout.armor = 100;
    next.loadout.helmet = true;
  } else {
    next.loadout.grenades[item.id] += 1;
  }
  return { ok: true, cost, player: next };
}

export function roundReward({ won, lossStreak = 0, bombObjective = false, planted = false }) {
  if (won) return 3250 + (bombObjective ? 300 : 0);
  const lossBase = Math.min(1400 + Math.max(0, lossStreak) * 500, 3400);
  return lossBase + (planted ? 300 : 0);
}

export function determineRoundWinner({ aliveCt, aliveT, bombPlanted, bombTimer, timeLeft }) {
  if (bombPlanted && bombTimer <= 0) return 't';
  if (bombPlanted && aliveCt === 0) return 't';
  if (!bombPlanted && aliveT === 0) return 'ct';
  if (aliveCt === 0 && !bombPlanted) return 't';
  if (!bombPlanted && timeLeft <= 0) return 'ct';
  return null;
}

export function nextRoundState({ scoreCt, scoreT, round, previousWinner, moneyCt, moneyT, lossStreakCt = 0, lossStreakT = 0 }) {
  const rewardCt = roundReward({ won: previousWinner === 'ct', lossStreak: lossStreakCt });
  const rewardT = roundReward({ won: previousWinner === 't', lossStreak: lossStreakT });
  return {
    round: round + 1,
    scoreCt: scoreCt + (previousWinner === 'ct' ? 1 : 0),
    scoreT: scoreT + (previousWinner === 't' ? 1 : 0),
    moneyCt: Math.min(16000, moneyCt + rewardCt),
    moneyT: Math.min(16000, moneyT + rewardT),
    lossStreakCt: previousWinner === 'ct' ? 0 : lossStreakCt + 1,
    lossStreakT: previousWinner === 't' ? 0 : lossStreakT + 1,
    phase: 'buy',
    secondsLeft: BUY_SECONDS,
  };
}

export function formatClock(seconds) {
  const safe = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

