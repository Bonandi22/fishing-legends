import { useEffect, type ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import Index from '@/pages/Index';
import { Toaster } from '@/components/ui/sonner';
import { ApiError } from '@/api/client';
import { getXpForLevel } from '@/game/types';

const auth = vi.hoisted(() => ({ status: 'anonymous' as 'anonymous' | 'authenticated' }));
const purchaseMultiplier = vi.hoisted(() => vi.fn());

vi.mock('@/game/auth/AuthProvider', () => ({
  OFFLINE: false,
  AuthProvider: ({ children, onAuthenticated }: { children: ReactNode; onAuthenticated: () => void }) => {
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { if (auth.status === 'authenticated') onAuthenticated(); }, []);
    return children;
  },
  useAuth: () => ({ status: auth.status, user: null }),
}));
vi.mock('@/game/auth/gameStateSync', () => ({
  useGameStateSync: () => ({ start: async () => 'adopted', applyServerResult: vi.fn() }),
}));
vi.mock('@/api/endpoints', async original => ({
  ...(await original<typeof import('@/api/endpoints')>()),
  purchaseMultiplier,
}));

function renderGame() {
  localStorage.setItem('fishing-game-state', JSON.stringify({
    schemaVersion: 1,
    player: {
      level: 5, xp: 40, xpToNextLevel: getXpForLevel(5), totalFishCaught: 0, collection: [],
      unlockedLocations: ['atlantic'], heaviestFish: null, warehouse: [], coins: 9999,
      activeSkin: 'default', ownedSkins: ['default'], activeBoatSkin: 'classic', ownedBoatSkins: ['classic'],
      luckMultiplierEnd: null, strengthMultiplierEnd: null, lastRouletteDate: null, aquariumWarehouse: [],
      aquariumSectors: { 1: [], 2: [], 3: [], 4: [], 5: [] }, dailyGiftsLastClaim: null,
      dailyGiftsDay: 1, dailyGiftsWeek: 1, nets: 10,
    },
  }));
  render(<><Toaster /><Index /></>);
}

const xpToLevel = (n: number) => screen.findByText(new RegExp(`para o nível ${n}$`, 'i'));

beforeEach(() => {
  cleanup();
  toast.dismiss();
  localStorage.clear();
  purchaseMultiplier.mockReset();
  auth.status = 'anonymous';
});

describe('navigation', () => {
  it('opens every screen at the top, where the Back button is', async () => {
    renderGame();
    await xpToLevel(6);
    document.documentElement.scrollTop = 500;
    fireEvent.click(screen.getByRole('button', { name: /multiplicador/i }));
    expect(document.documentElement.scrollTop).toBe(0);
  });
});

describe('progress reset', () => {
  it('can be undone from the toast', async () => {
    renderGame();
    await xpToLevel(6);
    fireEvent.click(screen.getByRole('button', { name: /definições/i }));
    fireEvent.click(screen.getByRole('button', { name: /resetar/i }));
    fireEvent.click(screen.getByRole('button', { name: /resetar/i }));
    await xpToLevel(2);

    fireEvent.click(await screen.findByText('Anular'));
    await xpToLevel(6);
  });
});

describe('failed server action', () => {
  async function buy() {
    auth.status = 'authenticated';
    renderGame();
    await waitFor(() => screen.getByRole('button', { name: /multiplicador/i }));
    fireEvent.click(screen.getByRole('button', { name: /multiplicador/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /comprar/i })[0]);
  }

  it('says nothing changed when the server refused it', async () => {
    purchaseMultiplier.mockRejectedValue(new ApiError(409, 'INSUFFICIENT_COINS', 'no'));
    await buy();
    expect(await screen.findByText(/nada mudou/i)).toBeInTheDocument();
  });

  it('does not claim nothing changed when the answer was lost', async () => {
    purchaseMultiplier.mockRejectedValue(new TypeError('Failed to fetch'));
    await buy();
    expect(await screen.findByText(/não foi possível confirmar/i)).toBeInTheDocument();
  });
});
