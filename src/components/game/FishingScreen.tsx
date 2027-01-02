import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { FishingScene3D, RodOverlayCanvas } from './FishingScene';
import PullMinigame from './PullMinigame';
import { useWeather } from './scene/atmosphere';
import { FishingLocation, Fish, PlayerState } from '@/game/types';
import type { Hooked, RodHooked } from '@/game/fishing';
import { FISH_IMAGES } from '@/game/fishImages';
import BlurImage from './shell/BlurImage';
import { getWaitTime } from '@/game/fishingLogic';
import { useI18n, getRarityLabel } from '@/game/i18n';
import * as THREE from 'three';

type Phase = 'idle' | 'casting' | 'waiting' | 'hooked' | 'pulling' | 'caught' | 'lost';

interface Props {
  location: FishingLocation;
  player: PlayerState;
  onCast: (locationId: string, mode?: 'rod' | 'net' | 'submarine') => Promise<Hooked | null>;
  onLand: (hooked: Hooked, locationId: string, catchId?: string) => Promise<{ outcome: 'landed' | 'failed'; caught?: { fishId: string; weight: number; location: string } }>;
  onBack: () => void;
  onCastNet?: () => void;
  onOpenNetShop?: () => void;
}

export default function FishingScreen({ location, player, onCast, onLand, onBack, onCastNet, onOpenNetShop }: Props) {
  const { lang, t } = useI18n();
  const weather = useWeather();
  const [phase, setPhase] = useState<Phase>('idle');
  const [bobberPos, setBobberPos] = useState<[number, number, number]>([0, 0, 0]);
  const [currentFish, setCurrentFish] = useState<Fish | null>(null);
  const [currentWeight, setCurrentWeight] = useState(0);
  const [hooked, setHooked] = useState<RodHooked | null>(null);
  const [message, setMessage] = useState(t('fish.castPrompt'));
  const [luckyMode, setLuckyMode] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const clearFishingTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  useEffect(() => {
    return clearFishingTimer;
  }, [clearFishingTimer]);

  const handleBack = useCallback(() => {
    clearFishingTimer();
    onBack();
  }, [clearFishingTimer, onBack]);

  const handleWaterClick = useCallback((point: THREE.Vector3) => {
    if (phase !== 'idle') return;
    setBobberPos([point.x, 0, point.z]);
    setPhase('casting');
    setMessage(t('fish.casting'));

    // Realistic fishing reel sound — metallic clicks + drag + line whizz
    try {
      const AudioContextConstructor = window.AudioContext ?? (window as Window & {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;
      if (!AudioContextConstructor) throw new Error('AudioContext unavailable');
      const audioCtx = new AudioContextConstructor();
      const duration = 3.0;
      const sampleRate = audioCtx.sampleRate;
      const bufferSize = Math.floor(sampleRate * duration);
      const buffer = audioCtx.createBuffer(1, bufferSize, sampleRate);
      const data = buffer.getChannelData(0);

      let noiseState1 = 0;
      let noiseState2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const t = i / sampleRate;
        const progress = t / duration;
        // Reel slows down as line extends
        const reelSpeed = 1 - progress * 0.5;

        // === Metallic click pattern (real reel anti-reverse clicks) ===
        const clickRate = 35 * reelSpeed; // clicks per second
        const clickPhase = (t * clickRate) % 1;
        const click = clickPhase < 0.08 ? Math.sin(clickPhase / 0.08 * Math.PI) * 0.6 : 0;
        // Higher metallic ping on each click
        const ping = clickPhase < 0.05 ? Math.sin(t * 3200 * Math.PI * 2) * 0.15 * (1 - clickPhase / 0.05) : 0;

        // === Drag mechanism — buzzy metallic whine ===
        const dragFreq = 220 * reelSpeed;
        const drag = (Math.sin(t * dragFreq * Math.PI * 2) * 0.5 +
                      Math.sin(t * dragFreq * 1.5 * Math.PI * 2) * 0.25 +
                      Math.sin(t * dragFreq * 2.5 * Math.PI * 2) * 0.12) * 0.18 * reelSpeed;

        // === Spool rotation hum ===
        const spoolFreq = 60 * reelSpeed;
        const spool = Math.sin(t * spoolFreq * Math.PI * 2) * 0.1;

        // === Line friction — filtered noise (zzzzz sound) ===
        noiseState1 = noiseState1 * 0.92 + (Math.random() - 0.5) * 0.08;
        noiseState2 = noiseState2 * 0.85 + noiseState1 * 0.15;
        const lineFriction = noiseState2 * 0.5 * reelSpeed;

        // === High-frequency line whizz ===
        const whizz = Math.sin(t * 1800 * reelSpeed * Math.PI * 2) * 0.04 * reelSpeed *
                       (0.5 + 0.5 * Math.sin(t * 12 * Math.PI * 2));

        // === Handle wobble (low thump) ===
        const handleRate = 6 * reelSpeed;
        const handlePhase = (t * handleRate) % 1;
        const handle = handlePhase < 0.15 ? Math.sin(handlePhase / 0.15 * Math.PI) * 0.08 : 0;

        // Envelope
        const fadeIn = Math.min(1, t * 15);
        const fadeOut = Math.min(1, (duration - t) * 6);
        const envelope = fadeIn * fadeOut;

        data[i] = (click + ping + drag + spool + lineFriction + whizz + handle) * envelope * 0.9;
      }

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      // Bandpass to focus on metallic frequencies
      const lpf = audioCtx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 4500;
      lpf.Q.value = 0.5;
      const hpf = audioCtx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 60;
      hpf.Q.value = 0.5;
      const gain = audioCtx.createGain();
      gain.gain.value = 1.2;
      source.connect(hpf);
      hpf.connect(lpf);
      lpf.connect(gain);
      gain.connect(audioCtx.destination);
      source.start();
      source.onended = () => audioCtx.close();
    } catch {
      // Audio is optional and may be unavailable in restricted browsers.
    }

    timerRef.current = setTimeout(() => {
      setPhase('waiting');
      setMessage(t('fish.waiting'));

      const wait = getWaitTime();
      timerRef.current = setTimeout(async () => {
        const h = await onCast(location.id, 'rod');
        if (!h || h.kind !== 'rod') {
          setPhase('idle');
          setMessage(t('fish.castPrompt'));
          return;
        }
        setHooked(h);
        setCurrentFish(h.fish);
        setCurrentWeight(h.weight);
        setLuckyMode(h.lucky);
        setPhase('hooked');
        setMessage(t('fish.hooked'));
      }, wait);
    }, 800);
  }, [phase, location.id, onCast, t]);

  const handlePull = useCallback(() => {
    setPhase('pulling');
  }, []);

  const handleWin = useCallback(async () => {
    if (!hooked) return;
    const res = await onLand(hooked, location.id);
    setPhase(res.outcome === 'landed' ? 'caught' : 'lost');
  }, [hooked, location.id, onLand]);

  const handleLose = useCallback(() => {
    setPhase('lost');
  }, []);

  const handleReset = useCallback(() => {
    clearFishingTimer();
    setPhase('idle');
    setCurrentFish(null);
    setCurrentWeight(0);
    setHooked(null);
    setMessage(t('fish.castPrompt'));
  }, [clearFishingTimer, t]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-abyss">
      {/* 3D Scene */}
      <FishingScene3D
        location={location}
        weather={weather}
        bobberVisible={phase === 'casting' || phase === 'waiting' || phase === 'hooked'}
        bobberPosition={bobberPos}
        biting={phase === 'hooked'}
        onWaterClick={handleWaterClick}
      />

      {/* First-person boat (ocean only) and rod */}
      <div className="absolute inset-0 z-6 pointer-events-none">
        <RodOverlayCanvas
          activeSkin={player.activeSkin}
          boatSkin={location.type === 'ocean' ? player.activeBoatSkin : undefined}
          location={location}
          weather={weather}
        />
      </div>

      {/* Lucky mode banner */}
      <AnimatePresence>
        {luckyMode && (
          <motion.div
            className="absolute top-[calc(3.5rem+env(safe-area-inset-top))] left-0 right-0 z-20 flex justify-center pointer-events-none"
            initial={{ opacity: 0, y: -30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -30 }}
          >
            <motion.div
              className="rounded-full border border-lure/40 bg-abyss/80 px-6 py-2 shadow-[0_0_24px_hsl(var(--lure)/0.35)] backdrop-blur-sm"
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            >
              <span className="text-lg font-extrabold tracking-wide text-lure">
                {t('fish.lucky')}
              </span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HUD overlay */}
      <div className="absolute left-0 right-0 top-0 z-10 flex items-start justify-between gap-2 hud-safe-top pointer-events-none">
        <div className="pointer-events-auto">
          <Button variant="outline" size="sm" onClick={handleBack} className="touch-target hud-panel">
            {t('fish.back')}
          </Button>
          {location.type === 'lake' && onCastNet && (
            <div className="mt-2 flex items-center gap-2">
              <Button
                size="sm"
                onClick={onCastNet}
                disabled={(player.nets ?? 0) <= 0}
                className="touch-target bg-lure font-semibold text-lure-foreground hover:bg-lure/90"
              >
                {t('fish.castNet')}
              </Button>
              <div className="hud-panel rounded-lg px-2 py-1 text-xs font-bold text-foreground">
                {t('fish.nets')}: {player.nets ?? 0}/10
              </div>
              {onOpenNetShop && (
                <Button variant="outline" size="sm" onClick={onOpenNetShop} className="touch-target hud-panel font-semibold">
                  {t('fish.netShop')}
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="hud-panel max-w-[55%] rounded-lg px-2 py-1.5 text-right sm:max-w-none sm:px-4 sm:py-2">
          <div className="text-sm font-bold text-foreground">{location.emoji} {location.name}</div>
          <div className="text-xs text-muted-foreground">Nv. {player.level} • XP: {player.xp}/{player.xpToNextLevel}</div>
          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-menu-raised sm:w-32" aria-label={`XP ${player.xp}/${player.xpToNextLevel}`}>
            <div className="h-full rounded-full bg-lure transition-all" style={{ width: `${Math.min(100, (player.xp / Math.max(1, player.xpToNextLevel)) * 100)}%` }} />
          </div>
        </div>
      </div>

      {/* Bottom message */}
      <div className="absolute bottom-0 left-0 right-0 z-10 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pointer-events-none sm:px-4 sm:pt-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="wait">
          <motion.div
            key={phase}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center"
          >
            <div className="hud-panel pointer-events-auto inline-block max-w-full rounded-xl px-4 py-3 sm:px-6">
              <p className="text-foreground font-medium mb-2">{message}</p>

              {phase === 'hooked' && (
                <Button
                  onClick={handlePull}
                  size="lg"
                  className="animate-pulse bg-lure text-lg font-bold text-lure-foreground hover:bg-lure/90"
                >
                  {t('fish.pull')}
                </Button>
              )}

              {phase === 'waiting' && (
                <div className="flex gap-1 justify-center">
                  {[0, 1, 2].map(i => (
                    <motion.div
                      key={i}
                      className="w-2 h-2 rounded-full bg-lure"
                      animate={{ y: [0, -8, 0] }}
                      transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.2 }}
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Pull minigame */}
      {phase === 'pulling' && currentFish && (
        <PullMinigame fish={currentFish} strengthPower={player.strengthMultiplierPower} strengthActive={!!(player.strengthMultiplierEnd && player.strengthMultiplierEnd > Date.now())} onWin={handleWin} onLose={handleLose} />
      )}

      {/* Caught result */}
      <AnimatePresence>
        {phase === 'caught' && currentFish && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-abyss/90 backdrop-blur-xs"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              className="menu-panel mx-4 max-w-sm rounded-2xl border border-lure/40 p-8 text-center"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', damping: 15 }}
            >
              <motion.div
                className="mb-4"
                animate={{ rotate: [0, -15, 15, 0] }}
                transition={{ duration: 0.5 }}
              >
                {FISH_IMAGES[currentFish.id] ? (
                  <BlurImage
                    imageId={currentFish.id}
                    src={FISH_IMAGES[currentFish.id]}
                    alt={currentFish.name}
                    className="w-40 h-40 object-contain mx-auto drop-shadow-lg"
                  />
                ) : (
                  <span className="text-7xl">{currentFish.emoji}</span>
                )}
              </motion.div>
              <h2 className="text-3xl font-bold text-foreground mb-1">{t('fish.caught')}</h2>
              <h3 className="text-xl font-bold text-foreground">{currentFish.name}</h3>
              <p className={`text-sm font-bold text-rarity-${currentFish.rarity} mb-2`}>
                {getRarityLabel(currentFish.rarity, lang)}
              </p>
              <p className="text-muted-foreground text-sm mb-1">{currentWeight} kg</p>
              <p className="mb-2 text-sm font-semibold text-biolume">+{currentFish.xp} XP</p>
              <div className="mx-auto mb-4 w-full max-w-xs text-left">
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>{t('col.level')} {player.level}</span>
                  <span>{player.xp}/{player.xpToNextLevel} XP</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-menu-raised">
                  <div className="h-full rounded-full bg-lure transition-all" style={{ width: `${Math.min(100, (player.xp / Math.max(1, player.xpToNextLevel)) * 100)}%` }} />
                </div>
              </div>
              <p className="text-muted-foreground text-xs mb-6">{currentFish.description}</p>
              <Button onClick={handleReset} size="lg" className="w-full bg-lure font-semibold text-lure-foreground hover:bg-lure/90">
                {t('fish.fishAgain')}
              </Button>
            </motion.div>
          </motion.div>
        )}

        {phase === 'lost' && currentFish && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-abyss/90 backdrop-blur-xs"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              className="menu-panel mx-4 max-w-sm rounded-2xl border border-lure/40 p-8 text-center"
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
            >
              <div className="text-7xl mb-4">💨</div>
              <h2 className="text-3xl font-bold text-foreground mb-1">{t('fish.escaped')}</h2>
              <h3 className="text-lg text-muted-foreground mb-2">
                <span className={`font-bold text-rarity-${currentFish.rarity}`}>{currentFish.name}</span> {t('fish.escapedMsg')}
              </h3>
              <p className="text-muted-foreground text-sm mb-6">{t('fish.tryAgain')}</p>
              <Button onClick={handleReset} size="lg" className="w-full bg-lure font-semibold text-lure-foreground hover:bg-lure/90">
                {t('fish.tryAgainBtn')}
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
