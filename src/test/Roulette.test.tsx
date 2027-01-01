import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import Roulette from '@/components/game/Roulette';
import SkinRoulette from '@/components/game/SkinRoulette';
import { rotationFor } from '@/components/game/roulette/useWheel';
import { SKIN_ROULETTE_REWARDS } from '@/game/rewards';
import { dailyRouletteRewards } from '@/game/stateRules';
import { I18nProvider } from '@/game/i18n';
import { getXpForLevel, PlayerState } from '@/game/types';

function makePlayer(over: Partial<PlayerState> = {}): PlayerState {
  return {
    level: 5, xp: 0, xpToNextLevel: getXpForLevel(5), totalFishCaught: 0,
    collection: [], unlockedLocations: ['atlantic'], heaviestFish: null, warehouse: [],
    coins: 5000, activeSkin: 'default', ownedSkins: ['default'], activeBoatSkin: 'classic',
    ownedBoatSkins: ['classic'], luckMultiplierEnd: null, strengthMultiplierEnd: null,
    lastRouletteDate: null, aquariumWarehouse: [], aquariumSectors: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    dailyGiftsLastClaim: null, dailyGiftsDay: 1, dailyGiftsWeek: 1, nets: 10,
    ...over,
  };
}

const today = new Date().toISOString().slice(0, 10);

beforeEach(() => cleanup());

const AFTER_SPIN = { timeout: 6000 };

/** Which slice the pointer (12 o'clock) is on, read from the wheel actually drawn. */
async function sliceUnderPointer(count: number): Promise<number> {
  const wheel = screen.getByTestId('wheel');
  await waitFor(() => expect(wheel.style.transform).not.toBe('rotate(0deg)'));
  const rotation = Number(/rotate\((.+)deg\)/.exec(wheel.style.transform)![1]);
  return Math.floor((((270 - rotation) % 360) + 360) % 360 / (360 / count));
}

describe('rotationFor', () => {
  it('always lands inside the slice and always moves forward', () => {
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 50; n++) {
        const from = Math.random() * 5000;
        const to = rotationFor(i, 8, from);
        expect(to - from).toBeGreaterThan(360 * 4);
        expect(Math.floor((((270 - to) % 360) + 360) % 360 / 45)).toBe(i);
      }
    }
  });
});

describe('Roulette', () => {
  function renderRoulette(
    over: Partial<PlayerState> = {},
    onSpin: () => Promise<unknown> = vi.fn().mockResolvedValue({ type: 'coins', amount: 250 }),
  ) {
    const onBack = vi.fn();
    render(
      <I18nProvider>
        <Roulette player={makePlayer(over)} onSpin={onSpin as () => Promise<never>} onBack={onBack} />
      </I18nProvider>,
    );
    return { onBack, onSpin };
  }

  it('offers a spin when the daily roulette is available', () => {
    renderRoulette({ lastRouletteDate: null });
    expect(screen.getByRole('button', { name: /girar/i })).toBeEnabled();
  });

  it('reports that the daily spin is used up', () => {
    renderRoulette({ lastRouletteDate: today });
    expect(screen.getByText(/já girou/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /girar/i })).not.toBeInTheDocument();
  });

  it('calls onSpin and reveals the returned reward', async () => {
    const onSpin = vi.fn().mockResolvedValue({ type: 'coins', amount: 250 });
    renderRoulette({ lastRouletteDate: null }, onSpin);
    fireEvent.click(screen.getByRole('button', { name: /girar/i }));
    expect(onSpin).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/250 moedas/, {}, AFTER_SPIN)).toBeInTheDocument();
  });

  it('disables the control while busy', () => {
    render(
      <I18nProvider>
        <Roulette player={makePlayer()} onSpin={vi.fn()} busy onBack={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: /girar/i })).toBeDisabled();
  });

  it('goes back', () => {
    const { onBack } = renderRoulette();
    fireEvent.click(screen.getByRole('button', { name: /voltar/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('the pointer shows the prize', () => {
  it.each(dailyRouletteRewards(makePlayer(), today).map((prize, i) => [i, prize] as const))('daily roulette, slice %i: %o', async (i, prize) => {
    // the owned list grows while the wheel spins, as in the real screen: the slices must not change
    const won = 'skinId' in prize ? { ownedSkins: ['default', prize.skinId], ownedBoatSkins: ['classic', prize.skinId] } : {};
    const ui = (player: PlayerState) => <I18nProvider><Roulette player={player} onSpin={async () => prize} onBack={vi.fn()} /></I18nProvider>;
    const { rerender } = render(ui(makePlayer()));
    fireEvent.click(screen.getByRole('button', { name: /girar/i }));
    const drawn = screen.getByTestId('wheel').textContent;
    rerender(ui(makePlayer({ ...won, lastRouletteDate: today })));
    expect(await sliceUnderPointer(12)).toBe(i);
    expect(screen.getByTestId('wheel').textContent).toBe(drawn);
  });

  it.each(SKIN_ROULETTE_REWARDS.map((prize, i) => [i, prize] as const))('skin roulette, slice %i: %o', async (i, prize) => {
    const reward = 'skinId' in prize ? { ...prize, duplicate: true } : prize;
    render(<I18nProvider><SkinRoulette player={makePlayer()} onSpin={async () => reward} onBack={vi.fn()} /></I18nProvider>);
    fireEvent.click(screen.getByRole('button', { name: /girar.*1500/i }));
    expect(await sliceUnderPointer(SKIN_ROULETTE_REWARDS.length)).toBe(i);
  });

  it('does not spin to any prize when the draw fails', async () => {
    render(<I18nProvider><SkinRoulette player={makePlayer()} onSpin={async () => null} onBack={vi.fn()} /></I18nProvider>);
    fireEvent.click(screen.getByRole('button', { name: /1500/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /1500/ })).toBeEnabled());
    expect(screen.getByTestId('wheel').style.transform).toBe('rotate(0deg)');
  });
});

describe('SkinRoulette', () => {
  function renderSkinRoulette(
    over: Partial<PlayerState> = {},
    onSpin: () => Promise<unknown> = vi.fn().mockResolvedValue({ type: 'rodSkin', skinId: 'shark' }),
  ) {
    const onBack = vi.fn();
    render(
      <I18nProvider>
        <SkinRoulette player={makePlayer(over)} onSpin={onSpin as () => Promise<never>} onBack={onBack} />
      </I18nProvider>,
    );
    return { onBack, onSpin };
  }

  it('shows the spin cost on the control', () => {
    renderSkinRoulette({ coins: 5000 });
    expect(screen.getByRole('button', { name: /1500/ })).toBeEnabled();
  });

  it('blocks the spin when the player cannot afford it', () => {
    const { onSpin } = renderSkinRoulette({ coins: 1000 });
    expect(screen.getByRole('button', { name: /1500/ })).toBeDisabled();
    expect(screen.getByText(/moedas insuficientes/i)).toBeInTheDocument();
    expect(onSpin).not.toHaveBeenCalled();
  });

  it('calls onSpin and reveals the returned skin', async () => {
    const onSpin = vi.fn().mockResolvedValue({ type: 'rodSkin', skinId: 'shark' });
    renderSkinRoulette({ coins: 5000 }, onSpin);
    fireEvent.click(screen.getByRole('button', { name: /1500/ }));
    expect(onSpin).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/tubarão/i, {}, AFTER_SPIN)).toBeInTheDocument();
  });

  it('disables the control while busy', () => {
    render(
      <I18nProvider>
        <SkinRoulette player={makePlayer({ coins: 5000 })} onSpin={vi.fn()} busy onBack={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: /1500/ })).toBeDisabled();
  });

  it('goes back', () => {
    const { onBack } = renderSkinRoulette();
    fireEvent.click(screen.getByRole('button', { name: /voltar/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
