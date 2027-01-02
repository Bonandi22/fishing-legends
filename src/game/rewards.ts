import { BOAT_SKINS, ROD_SKINS } from './types.js';

export type RewardGrant =
  | { type: 'coins'; amount: number }
  | { type: 'multiplier'; kind: 'luck' | 'strength' }
  | { type: 'nets'; amount: number }
  | { type: 'rodSkin'; skinId: string; duplicate?: boolean }
  | { type: 'boatSkin'; skinId: string; duplicate?: boolean };

export type RouletteSlot =
  | { kind: 'coins'; amount: number }
  | { kind: 'multiplier'; mult: 'luck' | 'strength' }
  | { kind: 'netOrCoins'; fallbackCoins: number }
  | { kind: 'skinOrCoins'; skin: 'rod' | 'boat'; fallbackCoins: number };

/** Uniform slots, in wheel order. `dailyRouletteRewards` turns them into the exact prizes of the day. */
export const DAILY_ROULETTE_SLOTS: RouletteSlot[] = [
  { kind: 'coins', amount: 100 },
  { kind: 'multiplier', mult: 'luck' },
  { kind: 'coins', amount: 250 },
  { kind: 'skinOrCoins', skin: 'boat', fallbackCoins: 500 },
  { kind: 'coins', amount: 500 },
  { kind: 'multiplier', mult: 'strength' },
  { kind: 'coins', amount: 1000 },
  { kind: 'netOrCoins', fallbackCoins: 1500 },
  { kind: 'coins', amount: 150 },
  { kind: 'skinOrCoins', skin: 'rod', fallbackCoins: 1000 },
  { kind: 'coins', amount: 2000 },
  { kind: 'coins', amount: 750 },
];

const winnable = (skin: { price: number; exclusive?: boolean }) => skin.price > 0 || skin.exclusive;
const rods = ROD_SKINS.filter(winnable).map((s): RewardGrant => ({ type: 'rodSkin', skinId: s.id }));
const boats = BOAT_SKINS.filter(winnable).map((s): RewardGrant => ({ type: 'boatSkin', skinId: s.id }));
const extras: RewardGrant[] = [
  { type: 'coins', amount: 3000 },
  { type: 'multiplier', kind: 'luck' },
  { type: 'coins', amount: 5000 },
  { type: 'multiplier', kind: 'strength' },
];

/** Every prize of the skin roulette, uniform and in wheel order: each winnable skin plus a few extras. */
export const SKIN_ROULETTE_REWARDS: RewardGrant[] = Array.from(
  { length: Math.max(rods.length, boats.length, extras.length) },
  (_, i) => [rods[i], boats[i], extras[i]],
).flat().filter(reward => reward !== undefined);

export const SKIN_ROULETTE_COST = 1500;
export const DAILY_GIFT_DUPLICATE_COINS = 1000;
export const ROULETTE_DUPLICATE_COINS = 500;
