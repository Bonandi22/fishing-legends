import { describe, expect, it } from 'vitest';
import {
  DAILY_ROULETTE_SLOTS,
  SKIN_ROULETTE_COST,
  SKIN_ROULETTE_REWARDS,
  DAILY_GIFT_DUPLICATE_COINS,
  ROULETTE_DUPLICATE_COINS,
} from '@/game/rewards';
import { BOAT_SKINS, ROD_SKINS } from '@/game/types';

describe('rewards module', () => {
  it('has a 12-slot daily roulette table', () => {
    expect(DAILY_ROULETTE_SLOTS).toHaveLength(12);
    expect(DAILY_ROULETTE_SLOTS.filter(s => s.kind === 'multiplier')).toHaveLength(2);
    expect(DAILY_ROULETTE_SLOTS.filter(s => s.kind === 'skinOrCoins')).toHaveLength(2);
    const coinTotals = DAILY_ROULETTE_SLOTS
      .filter((s): s is { kind: 'coins'; amount: number } => s.kind === 'coins')
      .map(s => s.amount);
    expect(coinTotals).toEqual([100, 250, 500, 1000, 150, 2000, 750]);
  });

  it('puts every skin that can be won on the skin roulette, once', () => {
    const ids = SKIN_ROULETTE_REWARDS.flatMap(p => ('skinId' in p ? [`${p.type}:${p.skinId}`] : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(ROD_SKINS.length + BOAT_SKINS.length - 2); // not the two starter skins
  });

  it('never pays more on average than a spin of the skin roulette costs', () => {
    const coins = SKIN_ROULETTE_REWARDS.map(p => (p.type === 'coins' ? p.amount : 'skinId' in p ? ROULETTE_DUPLICATE_COINS : 0));
    expect(coins.reduce((a, b) => a + b, 0) / coins.length).toBeLessThan(SKIN_ROULETTE_COST);
  });

  it('carries the legacy economy constants unchanged', () => {
    expect(SKIN_ROULETTE_COST).toBe(1500);
    expect(DAILY_GIFT_DUPLICATE_COINS).toBe(1000);
    expect(ROULETTE_DUPLICATE_COINS).toBe(500);
  });
});
