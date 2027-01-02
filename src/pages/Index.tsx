import { useState, useCallback, useEffect, useLayoutEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { syncCurrentPlayer } from '@/game/leaderboard';
import MainMenu from '@/components/game/MainMenu';
import LocationSelect from '@/components/game/LocationSelect';
import FishingScreen from '@/components/game/FishingScreen';
import Collection from '@/components/game/Collection';
import Warehouse from '@/components/game/Warehouse';
import SubmarineFishing from '@/components/game/SubmarineFishing';
import NetFishing from '@/components/game/NetFishing';
import NetShop from '@/components/game/NetShop';
import MultiplierShop from '@/components/game/MultiplierShop';
import SkinsShop from '@/components/game/SkinsShop';
import BoatSkinsShop from '@/components/game/BoatSkinsShop';
import Roulette from '@/components/game/Roulette';
import SkinRoulette from '@/components/game/SkinRoulette';
import Ranking from '@/components/game/Ranking';
import Aquarium from '@/components/game/Aquarium';
import DailyGifts from '@/components/game/DailyGifts';
import { useGameState } from '@/game/useGameState';
import { useBackgroundMusic } from '@/game/useBackgroundMusic';
import { I18nProvider, useI18n } from '@/game/i18n';
import { AuthProvider } from '@/game/auth/AuthProvider';
import { useGameStateSync } from '@/game/auth/gameStateSync';
import {
  sellWarehouse as sellWarehouseApi,
  purchaseNet as purchaseNetApi,
  purchaseMultiplier as purchaseMultiplierApi,
  purchaseSkin as purchaseSkinApi,
  equipSkin as equipSkinApi,
  spinRoulette as spinRouletteApi,
  spinSkinRoulette as spinSkinRouletteApi,
  claimDailyGift as claimDailyGiftApi,
  placeAquariumFish as placeAquariumFishApi,
  castLine as castLineApi,
  landCatch as landCatchApi,
  type RewardEnvelope,
} from '@/api/endpoints';
import type { GameStateEnvelope } from '@/api/types';
import type { RewardGrant } from '@/game/rewards';
import type { Hooked } from '@/game/fishing';
import { rollFish, rollWeight, rollSubmarineBatch, SUBMARINE_ROSTER_SIZE } from '@/game/fishingLogic';
import { rollNet } from '@/game/netTypes';
import { resolveLuckyMode } from '@/game/stateRules';
import { FISH, LOCATIONS, getFishForLocation, SUBMARINE_LOCATION_ID } from '@/game/data';
import { FishingLocation, Fish } from '@/game/types';

type Screen = 'menu' | 'locations' | 'fishing' | 'collection' | 'warehouse' | 'submarine' | 'multiplier' | 'skins' | 'boatSkins' | 'roulette' | 'skinRoulette' | 'ranking' | 'aquarium' | 'dailyGifts' | 'net' | 'netShop';

const IndexInner = () => {
  const { t } = useI18n();
  const {
    player, catchFish, catchFishBatch, resetProgress, sellWarehouse,
    buyMultiplier, buySkin, equipSkin,
    buyBoatSkin, equipBoatSkin,
    claimDailyGiftLocal, spinDailyRouletteLocal, spinSkinRouletteLocal,
    moveAquariumFishToSector, buyNet,
    replaceFromServer,
  } = useGameState();
  const { isPlaying: musicPlaying, toggle: toggleMusic, trackId: musicTrack, setTrack: setMusicTrack } = useBackgroundMusic();
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [busyOp, setBusyOp] = useState<null | 'sell' | 'net' | 'multiplier' | 'skin' | 'equipSkin' | 'roulette' | 'skinRoulette' | 'dailyGift' | 'aquariumPlace' | 'cast' | 'land'>(null);
  const { start: startSync, applyServerResult } = useGameStateSync({ player, enabled: syncEnabled, replace: replaceFromServer });
  const [screen, setScreen] = useState<Screen>('menu');
  const [selectedLocation, setSelectedLocation] = useState<FishingLocation | null>(null);
  const [world, setWorld] = useState<1 | 2 | 3>(() => {
    const saved = localStorage.getItem('fishing-game-world');
    return saved === '3' ? 3 : saved === '2' ? 2 : 1;
  });

  // Screens share the page scroll: without this, one opened from low in the menu hides its Back button.
  useLayoutEffect(() => { document.documentElement.scrollTop = 0; }, [screen]);

  useEffect(() => { localStorage.setItem('fishing-game-world', String(world)); }, [world]);

  // Auto revert if player drops below level 12
  useEffect(() => {
    if (player.level < 12 && world > 1) setWorld(1);
    else if (player.level < 20 && world === 3) setWorld(2);
  }, [player.level, world]);

  // Keep current player in the leaderboard in sync
  useEffect(() => { syncCurrentPlayer(player); }, [player]);

  const handleSelectLocation = useCallback((loc: FishingLocation) => {
    setSelectedLocation(loc);
    setScreen('fishing');
  }, []);

  const notifyFailure = useCallback((err: unknown) => {
    // Without a 4xx answer the server may still have applied the op, so don't claim nothing changed.
    const refused = err instanceof ApiError && err.status < 500;
    toast.error(t(refused ? 'toast.refused' : 'toast.unconfirmed'), { id: 'op-failed' });
  }, [t]);

  // A value-granting economy op: anonymous / degraded → the local pure rule;
  // authenticated → the server op, then adopt its authoritative result. Every
  // authenticated mutation (including cosmetic equip) is its own op, so there
  // is never a pending local-only change to flush first. Failure shows a toast
  // and leaves local state untouched.
  const runEconomyOp = useCallback(async (
    op: 'sell' | 'net' | 'multiplier' | 'skin' | 'equipSkin' | 'aquariumPlace',
    local: () => void,
    api: (idempotencyKey: string) => Promise<GameStateEnvelope>,
  ) => {
    if (!syncEnabled) { local(); return; }
    setBusyOp(op);
    try {
      applyServerResult(await api(crypto.randomUUID()));
    } catch (err) {
      notifyFailure(err);
      console.warn(`economy op "${op}" failed; state unchanged`);
    } finally {
      setBusyOp(null);
    }
  }, [syncEnabled, applyServerResult, notifyFailure]);

  const handleSellWarehouse = useCallback(
    () => runEconomyOp('sell', sellWarehouse, sellWarehouseApi),
    [runEconomyOp, sellWarehouse],
  );
  const handleBuyNet = useCallback(
    () => runEconomyOp('net', buyNet, purchaseNetApi),
    [runEconomyOp, buyNet],
  );
  const handleBuyMultiplier = useCallback(
    (type: 'luck' | 'strength', power: number = 2) => {
      const p: 2 | 4 = power === 4 ? 4 : 2;
      return runEconomyOp('multiplier', () => buyMultiplier(type, p), key => purchaseMultiplierApi(key, type, p));
    },
    [runEconomyOp, buyMultiplier],
  );
  const handleBuySkin = useCallback(
    (skinId: string, price: number) =>
      runEconomyOp('skin', () => buySkin(skinId, price), key => purchaseSkinApi(key, 'rod', skinId)),
    [runEconomyOp, buySkin],
  );
  const handleBuyBoatSkin = useCallback(
    (skinId: string, price: number) =>
      runEconomyOp('skin', () => buyBoatSkin(skinId, price), key => purchaseSkinApi(key, 'boat', skinId)),
    [runEconomyOp, buyBoatSkin],
  );
  const handleEquipSkin = useCallback(
    (skinId: string) => runEconomyOp('equipSkin', () => equipSkin(skinId), key => equipSkinApi(key, 'rod', skinId)),
    [runEconomyOp, equipSkin],
  );
  const handleEquipBoatSkin = useCallback(
    (skinId: string) => runEconomyOp('equipSkin', () => equipBoatSkin(skinId), key => equipSkinApi(key, 'boat', skinId)),
    [runEconomyOp, equipBoatSkin],
  );
  const handleMoveAquarium = useCallback(
    (timestamp: number, sector: number) =>
      runEconomyOp('aquariumPlace', () => moveAquariumFishToSector(timestamp, sector),
        key => placeAquariumFishApi(key, timestamp, sector)),
    [runEconomyOp, moveAquariumFishToSector],
  );

  // Reward ops: anonymous / degraded → the local pure rule; authenticated → flush,
  // run the server op, adopt its state, and return its `reward` for the screen to
  // reveal. Failure leaves local state untouched and returns null; the roulettes show it
  // themselves, the daily gift needs the toast.
  const runRewardOp = useCallback(async (
    op: 'roulette' | 'skinRoulette' | 'dailyGift',
    local: () => RewardGrant,
    api: (idempotencyKey: string) => Promise<RewardEnvelope>,
  ): Promise<RewardGrant | null> => {
    if (!syncEnabled) {
      try { return local(); } catch { return null; }
    }
    setBusyOp(op);
    try {
      const res = await api(crypto.randomUUID());
      applyServerResult(res);
      return res.reward;
    } catch (err) {
      if (op === 'dailyGift') notifyFailure(err);
      console.warn(`reward op "${op}" failed; state unchanged`);
      return null;
    } finally {
      setBusyOp(null);
    }
  }, [syncEnabled, applyServerResult, notifyFailure]);

  const handleSpinRoulette = useCallback(
    () => runRewardOp('roulette', spinDailyRouletteLocal, spinRouletteApi),
    [runRewardOp, spinDailyRouletteLocal],
  );
  const handleSpinSkinRoulette = useCallback(
    () => runRewardOp('skinRoulette', spinSkinRouletteLocal, spinSkinRouletteApi),
    [runRewardOp, spinSkinRouletteLocal],
  );
  const handleClaimDailyGift = useCallback(
    () => runRewardOp('dailyGift', claimDailyGiftLocal, claimDailyGiftApi),
    [runRewardOp, claimDailyGiftLocal],
  );

  // Fishing: the server rolls the fish/batch at cast time (authenticated) — the
  // client keeps only the minigame. Anonymous / degraded → roll locally. Net spends
  // a net on the cast (server, or the local roll).
  const handleCast = useCallback(async (locationId: string, mode: 'rod' | 'net' | 'submarine' = 'rod'): Promise<Hooked | null> => {
    if (syncEnabled) {
      setBusyOp('cast');
      try {
        const r = await castLineApi(crypto.randomUUID(), locationId, mode);
        applyServerResult(r);
        if (r.mode === 'submarine') {
          const catches = r.catches
            .map(c => ({ id: c.id, fish: FISH.find(f => f.id === c.fishId), weight: c.weight }))
            .filter((c): c is { id: string; fish: Fish; weight: number } => !!c.fish);
          return { kind: 'submarine', catches, sessionId: r.sessionId };
        }
        if (r.mode === 'net') {
          const catches = r.catches
            .map(c => ({ fish: FISH.find(f => f.id === c.fishId), weight: c.weight }))
            .filter((c): c is { fish: Fish; weight: number } => !!c.fish);
          return { kind: 'net', net: { rarity: r.net.rarity as Fish['rarity'], fishCount: r.net.fishCount, greenZoneSize: r.net.greenZoneSize, speed: r.net.speed }, catches, lucky: r.lucky, sessionId: r.sessionId };
        }
        const fish = FISH.find(f => f.id === r.fishId);
        if (!fish) return null;
        return { kind: 'rod', fish, weight: r.weight, lucky: r.lucky, sessionId: r.sessionId };
      } catch {
        // Net and submarine have their own "unavailable" screen.
        if (mode === 'rod') toast.error(t('toast.castFailed'), { id: 'op-failed' });
        console.warn('cast failed; no fish hooked');
        return null;
      } finally {
        setBusyOp(null);
      }
    }
    try {
      if (mode === 'submarine') {
        const batch = rollSubmarineBatch(SUBMARINE_ROSTER_SIZE, player.level);
        const catches = batch.map(f => ({ id: crypto.randomUUID(), fish: f, weight: rollWeight(f) }));
        return { kind: 'submarine', catches, sessionId: '' };
      }
      const location = LOCATIONS.find(l => l.id === locationId);
      if (!location) return null;
      const now = Date.now();
      const luck = resolveLuckyMode(player, now);
      const luckActive = !!player.luckMultiplierEnd && player.luckMultiplierEnd > now;
      const luckPower = luckActive ? (player.luckMultiplierPower ?? 2) : 2;
      if (mode === 'net') {
        if ((player.nets ?? 0) < 1) return null;
        const net = rollNet();
        const pool = getFishForLocation(location);
        const tier = pool.filter(f => f.rarity === net.rarity);
        const draw = tier.length > 0 ? tier : pool;
        const catches = Array.from({ length: net.fishCount }, () => {
          const f = draw[Math.floor(Math.random() * draw.length)];
          return { fish: f, weight: rollWeight(f) };
        });
        replaceFromServer(() => ({ nets: (player.nets ?? 0) - 1, luckyUntil: luck.luckyUntil, luckyCooldownUntil: luck.luckyCooldownUntil }));
        return { kind: 'net', net: { rarity: net.rarity, fishCount: net.fishCount, greenZoneSize: net.greenZoneSize, speed: net.speed }, catches, lucky: luck.lucky, sessionId: '' };
      }
      replaceFromServer(() => ({ luckyUntil: luck.luckyUntil, luckyCooldownUntil: luck.luckyCooldownUntil }));
      const fish = rollFish(location, player.level, luck.lucky || luckActive, luckPower);
      return { kind: 'rod', fish, weight: rollWeight(fish), lucky: luck.lucky, sessionId: '' };
    } catch {
      return null;
    }
  }, [syncEnabled, applyServerResult, player, replaceFromServer, t]);

  const handleLand = useCallback(async (
    hooked: Hooked, locationId: string, catchId?: string,
  ): Promise<{ outcome: 'landed' | 'failed'; caught?: { fishId: string; weight: number; location: string } }> => {
    if (syncEnabled) {
      setBusyOp('land');
      try {
        const r = await landCatchApi(crypto.randomUUID(), hooked.sessionId, catchId);
        applyServerResult(r);
        return { outcome: 'landed', caught: r.caught[0] };
      } catch {
        toast.error(t('toast.landFailed'), { id: 'op-failed' });
        console.warn('land failed; the catch was lost');
        return { outcome: 'failed' };
      } finally {
        setBusyOp(null);
      }
    }
    if (hooked.kind === 'submarine') {
      const entry = hooked.catches.find(c => c.id === catchId);
      if (!entry) return { outcome: 'failed' };
      catchFish(entry.fish, entry.weight, SUBMARINE_LOCATION_ID, false);
      return { outcome: 'landed', caught: { fishId: entry.fish.id, weight: entry.weight, location: SUBMARINE_LOCATION_ID } };
    }
    if (hooked.kind === 'net') {
      catchFishBatch(hooked.catches.map(c => ({ fish: c.fish, weight: c.weight, location: locationId })), true);
    } else {
      catchFishBatch([{ fish: hooked.fish, weight: hooked.weight, location: locationId }], false);
    }
    return { outcome: 'landed' };
  }, [syncEnabled, applyServerResult, catchFishBatch, catchFish, t]);

  const handleReset = useCallback(() => {
    const before = player;
    const worldBefore = world;
    resetProgress();
    toast(t('toast.resetDone'), {
      id: 'reset',
      duration: 10_000,
      action: {
        label: t('toast.undo'),
        onClick: () => { replaceFromServer(() => before); setWorld(worldBefore); },
      },
    });
  }, [player, world, resetProgress, replaceFromServer, t]);

  let content: JSX.Element;
  if (screen === 'locations') {
    content = <LocationSelect playerLevel={player.level} unlockedLocations={player.unlockedLocations} world={world} onSelect={handleSelectLocation} onBack={() => setScreen('menu')} />;
  } else if (screen === 'fishing' && selectedLocation) {
    content = <FishingScreen location={selectedLocation} player={player} onCast={handleCast} onLand={handleLand} onBack={() => setScreen('locations')} onCastNet={() => { if ((player.nets ?? 0) > 0) setScreen('net'); }} onOpenNetShop={() => setScreen('netShop')} />;
  } else if (screen === 'net' && selectedLocation) {
    content = <NetFishing location={selectedLocation} player={player} onCast={handleCast} onLand={handleLand} onOpenShop={() => setScreen('netShop')} onBack={() => setScreen('locations')} />;
  } else if (screen === 'netShop') {
    content = <NetShop player={player} onBuy={handleBuyNet} buying={busyOp === 'net'} onBack={() => setScreen(selectedLocation ? 'fishing' : 'menu')} />;
  } else if (screen === 'collection') {
    content = <Collection player={player} onBack={() => setScreen('menu')} />;
  } else if (screen === 'warehouse') {
    content = <Warehouse player={player} onSell={handleSellWarehouse} selling={busyOp === 'sell'} onBack={() => setScreen('menu')} />;
  } else if (screen === 'submarine') {
    content = <SubmarineFishing player={player} onCast={handleCast} onLand={handleLand} onBack={() => setScreen('menu')} />;
  } else if (screen === 'multiplier') {
    content = <MultiplierShop player={player} onBuy={handleBuyMultiplier} buying={busyOp === 'multiplier'} onBack={() => setScreen('menu')} />;
  } else if (screen === 'skins') {
    content = <SkinsShop player={player} onBuy={handleBuySkin} buying={busyOp === 'skin' || busyOp === 'equipSkin'} onEquip={handleEquipSkin} onBack={() => setScreen('menu')} onOpenBoatVisuals={() => setScreen('boatSkins')} />;
  } else if (screen === 'boatSkins') {
    content = <BoatSkinsShop player={player} onBuy={handleBuyBoatSkin} buying={busyOp === 'skin' || busyOp === 'equipSkin'} onEquip={handleEquipBoatSkin} onBack={() => setScreen('skins')} />;
  } else if (screen === 'roulette') {
    content = <Roulette player={player} onSpin={handleSpinRoulette} busy={busyOp === 'roulette'} onBack={() => setScreen('menu')} />;
  } else if (screen === 'skinRoulette') {
    content = <SkinRoulette player={player} onSpin={handleSpinSkinRoulette} busy={busyOp === 'skinRoulette'} onBack={() => setScreen('menu')} />;
  } else if (screen === 'ranking') {
    content = <Ranking player={player} onBack={() => setScreen('menu')} />;
  } else if (screen === 'aquarium') {
    content = <Aquarium player={player} onMoveToSector={handleMoveAquarium} onBack={() => setScreen('menu')} />;
  } else if (screen === 'dailyGifts') {
    content = <DailyGifts player={player} onClaim={handleClaimDailyGift} onBack={() => setScreen('menu')} />;
  } else {
    content = (
      <MainMenu
        player={player}
        onPlay={() => setScreen('locations')}
        onCollection={() => setScreen('collection')}
        onWarehouse={() => setScreen('warehouse')}
        onSubmarine={() => setScreen('submarine')}
        onMultiplier={() => setScreen('multiplier')}
        onSkins={() => setScreen('skins')}
        onRoulette={() => setScreen('roulette')}
        onSkinRoulette={() => setScreen('skinRoulette')}
        onRanking={() => setScreen('ranking')}
        onAquarium={() => setScreen('aquarium')}
        onDailyGifts={() => setScreen('dailyGifts')}
        onReset={handleReset}
        musicPlaying={musicPlaying}
        onToggleMusic={toggleMusic}
        musicTrack={musicTrack}
        onSetMusicTrack={setMusicTrack}
        world={world}
        onSetWorld={setWorld}
      />
    );
  }

  const afterAuth = async () => {
    toast.dismiss('reset'); // undoing now would overwrite the account's progress
    // The server blob is authoritative: load it and replace local state, seeding the
    // sync hook's version. On a first login with no server state, `start` adopts the
    // local save. Only a hard GET failure leaves the client read-only (sync disabled).
    const kind = await startSync();
    setSyncEnabled(kind !== 'error');
  };

  const handleLoggedOut = () => {
    setSyncEnabled(false);
    resetProgress();
  };

  return (
    <AuthProvider onAuthenticated={afterAuth} onLoggedOut={handleLoggedOut}>
      {content}
    </AuthProvider>
  );
};

const Index = () => (
  <I18nProvider>
    <MotionConfig reducedMotion="user">
      <IndexInner />
    </MotionConfig>
  </I18nProvider>
);

export default Index;
