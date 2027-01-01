import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { PlayerState } from '@/game/types';
import type { RewardGrant } from '@/game/rewards';

export const SPIN_MS = 3600;

/** The next rotation that puts slice `index` of `count` under the pointer, a few turns on from `from`. */
export function rotationFor(index: number, count: number, from: number): number {
  const slice = 360 / count;
  const jitter = (Math.random() - 0.5) * slice * 0.7; // off-centre, but never near the edge
  // Slices are drawn clockwise from 3 o'clock; the pointer is at 12 o'clock (270°).
  const target = (((270 - (index + 0.5) * slice - jitter) % 360) + 360) % 360;
  return (Math.floor(from / 360) + 5 + Math.floor(Math.random() * 4)) * 360 + target;
}

function samePrize(a: RewardGrant, b: RewardGrant): boolean {
  if (a.type === 'coins') return b.type === 'coins' && a.amount === b.amount;
  if (a.type === 'nets') return b.type === 'nets' && a.amount === b.amount;
  if (a.type === 'multiplier') return b.type === 'multiplier' && a.kind === b.kind;
  return a.type === b.type && 'skinId' in b && a.skinId === b.skinId;
}

/**
 * Asks for the reward first, then spins the wheel to it: the draw belongs to the
 * server (or the local rule), and the wheel must never show a different prize.
 */
export function useWheel(
  player: PlayerState,
  onSpin: () => Promise<RewardGrant | null>,
  /** The prize on each slice, in order. */
  prizesFor: (player: PlayerState) => RewardGrant[],
) {
  const reduce = useReducedMotion();
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<RewardGrant | null>(null);
  const [failed, setFailed] = useState(false);
  // The player changes as soon as the prize is drawn. The slices and the balance must not give it away.
  const [before, setBefore] = useState(player);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  const prizes = prizesFor(spinning || result ? before : player);

  const spin = useCallback(async () => {
    const onWheel = prizesFor(player);
    setBefore(player);
    setSpinning(true);
    setResult(null);
    setFailed(false);

    const reward = await onSpin();
    if (!reward) {
      setSpinning(false);
      setFailed(true);
      return;
    }
    const slices = onWheel.flatMap((prize, i) => (samePrize(prize, reward) ? [i] : []));
    if (slices.length > 0) {
      const index = slices[Math.floor(Math.random() * slices.length)];
      setRotation(from => rotationFor(index, onWheel.length, from));
    }
    timer.current = setTimeout(() => {
      setSpinning(false);
      setResult(reward);
    }, reduce ? 0 : SPIN_MS);
  }, [player, onSpin, prizesFor, reduce]);

  return { spin, spinning, rotation, result, failed, prizes, coins: spinning ? before.coins : player.coins };
}
