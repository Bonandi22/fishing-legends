import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import MainMenu from '@/components/game/MainMenu';
import { I18nProvider } from '@/game/i18n';
import { getXpForLevel, PlayerState } from '@/game/types';

// MainMenu only needs useAuth() to not throw and to report a status. Stub the
// module so these nav/world/chip tests stay fully synchronous — no getMe() on
// mount, no async status transition mid-assertion. AuthProvider has its own suite.
// `authState` is mutable so individual tests can switch to 'authenticated'.
const authState = vi.hoisted(() => ({
  status: 'anonymous' as 'anonymous' | 'authenticated' | 'loading',
}));

vi.mock('@/game/auth/AuthProvider', () => ({
  OFFLINE: false,
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    status: authState.status,
    user: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }),
}));

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    level: 1, xp: 0, xpToNextLevel: getXpForLevel(1), totalFishCaught: 0,
    collection: [], unlockedLocations: ['amazon'], heaviestFish: null, warehouse: [],
    coins: 0, activeSkin: 'default', ownedSkins: ['default'], activeBoatSkin: 'classic',
    ownedBoatSkins: ['classic'], luckMultiplierEnd: null, strengthMultiplierEnd: null,
    lastRouletteDate: null, aquariumWarehouse: [], aquariumSectors: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    dailyGiftsLastClaim: null, dailyGiftsDay: 1, dailyGiftsWeek: 1, nets: 10,
    ...overrides,
  };
}

function renderMenu(overrides: Partial<PlayerState> = {}) {
  const handlers = {
    onPlay: vi.fn(), onCollection: vi.fn(), onWarehouse: vi.fn(), onSubmarine: vi.fn(),
    onMultiplier: vi.fn(), onSkins: vi.fn(), onRoulette: vi.fn(), onSkinRoulette: vi.fn(),
    onRanking: vi.fn(), onAquarium: vi.fn(), onDailyGifts: vi.fn(), onReset: vi.fn(),
    onToggleMusic: vi.fn(), onSetMusicTrack: vi.fn(), onSetWorld: vi.fn(),
  };
  render(
    <I18nProvider>
      <MainMenu
        player={makePlayer(overrides)}
        musicPlaying={false}
        musicTrack="calm"
        world={1}
        {...handlers}
      />
    </I18nProvider>,
  );
  return handlers;
}

beforeEach(() => {
  localStorage.clear();
  cleanup();
  authState.status = 'anonymous';
});

describe('MainMenu navigation', () => {
  it('starts a fishing trip when the play button is pressed', () => {
    const { onPlay } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: /pescar/i }));

    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('routes to every hub destination from its button', () => {
    const h = renderMenu();

    const cases: Array<[RegExp, ReturnType<typeof vi.fn>]> = [
      [/submarina/i, h.onSubmarine],
      [/coleção/i, h.onCollection],
      [/armazém/i, h.onWarehouse],
      [/multiplicador/i, h.onMultiplier],
      [/roleta de skins/i, h.onSkinRoulette],
      [/^(🎰\s*)?roleta$/i, h.onRoulette],
      [/ranking/i, h.onRanking],
      [/aquário/i, h.onAquarium],
      [/^(🎨\s*)?skins$/i, h.onSkins],
    ];

    for (const [name, handler] of cases) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(handler, `handler for ${name}`).toHaveBeenCalledTimes(1);
    }
  });

  it('opens daily gifts from the surface bar', () => {
    const { onDailyGifts } = renderMenu({ dailyGiftsLastClaim: null });

    fireEvent.click(screen.getByRole('button', { name: /presentes/i }));

    expect(onDailyGifts).toHaveBeenCalledTimes(1);
  });
});

describe('MainMenu world switching', () => {
  it('keeps world 2 locked until level 12', () => {
    renderMenu({ level: 11 });
    expect(screen.getByRole('button', { name: /mundo 2/i })).toBeDisabled();
  });

  it('unlocks world 2 at level 12 and reports the choice', () => {
    const { onSetWorld } = renderMenu({ level: 12 });

    const world2 = screen.getByRole('button', { name: /mundo 2/i });
    expect(world2).toBeEnabled();
    fireEvent.click(world2);

    expect(onSetWorld).toHaveBeenCalledWith(2);
  });

  it('keeps world 3 locked until level 20', () => {
    renderMenu({ level: 19 });
    expect(screen.getByRole('button', { name: /mundo 3/i })).toBeDisabled();
  });

  it('marks the current world as the active dial segment', () => {
    renderMenu({ level: 25 });
    expect(screen.getByRole('button', { name: /mundo 1/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /mundo 2/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects world 3 directly from the dial once unlocked', () => {
    const { onSetWorld } = renderMenu({ level: 25 });

    fireEvent.click(screen.getByRole('button', { name: /mundo 3/i }));

    expect(onSetWorld).toHaveBeenCalledWith(3);
  });
});

describe('MainMenu progress reset', () => {
  const openSettings = () => fireEvent.click(screen.getByRole('button', { name: /definições/i }));

  it('hides the reset control for a fresh player', () => {
    renderMenu({ level: 1 });
    openSettings();
    expect(screen.queryByRole('button', { name: /resetar/i })).not.toBeInTheDocument();
  });

  it('only resets after the player confirms what will be lost', () => {
    const { onReset } = renderMenu({ level: 3, coins: 70 });
    openSettings();

    fireEvent.click(screen.getByRole('button', { name: /resetar/i }));
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/nível 3, 70 moedas/i);

    fireEvent.click(screen.getByRole('button', { name: /resetar/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('keeps the progress when the player cancels', () => {
    const { onReset } = renderMenu({ level: 3 });
    openSettings();
    fireEvent.click(screen.getByRole('button', { name: /resetar/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));

    expect(onReset).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('hides the reset control while authenticated, even past level 1', () => {
    authState.status = 'authenticated';
    renderMenu({ level: 3 });
    openSettings();

    expect(screen.queryByRole('button', { name: /resetar/i })).not.toBeInTheDocument();
  });
});

describe('MainMenu progress', () => {
  it('says how much XP is missing for the next level', () => {
    renderMenu({ level: 3, xp: 40, xpToNextLevel: 300 });
    expect(screen.getByText(/40 \/ 300 XP/)).toBeInTheDocument();
    expect(screen.getByText(/faltam 260 XP para o nível 4/i)).toBeInTheDocument();
  });

  it('shows the cap instead of a target at the max level', () => {
    renderMenu({ level: 30, xp: 40, xpToNextLevel: 6000 });
    expect(screen.getByText('Nível máximo')).toBeInTheDocument();
  });

  it('shows the level that unlocks a locked world without hovering', () => {
    renderMenu({ level: 1 });
    expect(screen.getByRole('button', { name: /mundo 2/i })).toHaveTextContent('Nível 12');
  });
});

describe('MainMenu account chip', () => {
  it('shows the register label while anonymous', () => {
    renderMenu();

    expect(screen.getByRole('button', { name: /cadastro/i })).toBeInTheDocument();
  });
});
