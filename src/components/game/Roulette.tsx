import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { PlayerState } from '@/game/types';
import type { RewardGrant } from '@/game/rewards';
import { dailyRouletteRewards } from '@/game/stateRules';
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

const SLICE_COLORS = ['#d9a441', '#0e7490', '#c08a35', '#155e75'];
const todayUtc = () => new Date().toISOString().slice(0, 10);
const prizesToday = (player: PlayerState) => dailyRouletteRewards(player, todayUtc());

export default function Roulette({ player, onSpin, busy = false, onBack }: Props) {
  const { t } = useI18n();
  const { spin, spinning, rotation, result, failed, prizes, coins } = useWheel(player, onSpin, prizesToday);

  const alreadyUsed = player.lastRouletteDate === todayUtc();

  return (
    <GameScreen title={t('roulette.name')} onBack={onBack} coins={coins} width="narrow">
      <div className="flex flex-col items-center gap-5">
        <Wheel prizes={prizes} colors={SLICE_COLORS} rotation={rotation} spinning={spinning} />

        {alreadyUsed && !result && !spinning ? (
          <p className="text-center font-medium text-muted-foreground">{t('roulette.used')}</p>
        ) : (
          <Button
            onClick={spin}
            disabled={spinning || alreadyUsed || busy}
            size="lg"
            className="bg-lure px-10 text-base font-black uppercase tracking-wide text-lure-foreground hover:bg-lure/90"
          >
            {spinning ? t('roulette.spinning') : t('roulette.spin')}
          </Button>
        )}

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
          </motion.div>
        )}

        <p className="text-center text-xs text-muted-foreground">{t('roulette.daily')}</p>
      </div>
    </GameScreen>
  );
}
