import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { PlayerState } from '@/game/types';
import { SKIN_ROULETTE_COST, SKIN_ROULETTE_REWARDS, type RewardGrant } from '@/game/rewards';
import { useI18n } from '@/game/i18n';
import GameScreen from './shell/GameScreen';
import { rewardEmoji, rewardLabel } from './dailygifts/rewards';
import Wheel from './roulette/Wheel';
import { useWheel } from './roulette/useWheel';

interface Props {
  player: PlayerState;
  /** Resolves the reward the server (or the local rule) granted, or null on failure. */
  onSpin: () => Promise<RewardGrant | null>;
  busy?: boolean;
  onBack: () => void;
}

const SLICE_COLORS = ['#0e7490', '#155e75', '#0891b2', '#164e63'];
const allPrizes = () => SKIN_ROULETTE_REWARDS;

export default function SkinRoulette({ player, onSpin, busy = false, onBack }: Props) {
  const { t } = useI18n();
  const { spin, spinning, rotation, result, failed, prizes, coins } = useWheel(player, onSpin, allPrizes);

  const canAfford = player.coins >= SKIN_ROULETTE_COST;

  return (
    <GameScreen title={t('skinRoulette.name')} onBack={onBack} coins={coins} width="narrow">
      <div className="flex flex-col items-center gap-5">
        <Wheel prizes={prizes} colors={SLICE_COLORS} rotation={rotation} spinning={spinning} />

        <div className="text-center">
          <Button
            onClick={spin}
            disabled={!canAfford || spinning || busy}
            size="lg"
            className="bg-lure px-10 text-base font-black uppercase tracking-wide text-lure-foreground hover:bg-lure/90"
          >
            {spinning ? t('roulette.spinning') : `${t('roulette.spin')} · 💰 ${SKIN_ROULETTE_COST}`}
          </Button>
          {!canAfford && !spinning && <p className="mt-2 text-sm text-destructive">{t('skinRoulette.noCoins')}</p>}
        </div>

        {failed && <p className="text-center text-sm text-destructive">{t('roulette.failed')}</p>}

        {result && (
          <motion.div
            className="menu-panel w-full max-w-xs rounded-2xl border border-lure/40 p-6 text-center"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', damping: 15 }}
          >
            <div className="mb-2 text-4xl">{rewardEmoji(result)}</div>
            <p className="text-lg font-bold text-foreground">{t('roulette.won')}</p>
            <p className="font-semibold text-lure">{rewardLabel(result, t)}</p>
            {(result.type === 'rodSkin' || result.type === 'boatSkin') && result.duplicate && (
              <p className="mt-2 text-xs text-muted-foreground">{t('roulette.duplicate')}</p>
            )}
          </motion.div>
        )}

        <p className="text-center text-xs text-muted-foreground">{t('skinRoulette.hint')}</p>
      </div>
    </GameScreen>
  );
}
