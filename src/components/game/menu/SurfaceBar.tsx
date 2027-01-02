import { Gift } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/game/i18n';
import type { PlayerState } from '@/game/types';
import CoinChip from '../shell/CoinChip';
import SettingsSheet from './SettingsSheet';
import type { MusicTrackId } from '@/game/useBackgroundMusic';

interface Props {
  player: PlayerState;
  /** Absent when there is nothing to reset (new player) or the progress lives on the server. */
  onReset?: () => void;
  giftAvailable: boolean;
  onDailyGifts: () => void;
  musicPlaying: boolean;
  onToggleMusic: () => void;
  musicTrack: MusicTrackId;
  onSetMusicTrack: (id: MusicTrackId) => void;
}

export default function SurfaceBar({
  player,
  onReset,
  giftAvailable,
  onDailyGifts,
  musicPlaying,
  onToggleMusic,
  musicTrack,
  onSetMusicTrack,
}: Props) {
  const { t } = useI18n();

  return (
    <div className="sticky top-0 z-30 -ml-(--edge-l) -mr-(--edge-r) flex items-center justify-between gap-2 border-b border-lure/10 bg-abyss/70 pl-(--edge-l) pr-(--edge-r) pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-md">
      <CoinChip coins={player.coins} />

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onDailyGifts}
          className={`gap-1.5 backdrop-blur-sm ${
            giftAvailable
              ? 'border-biolume bg-biolume/20 font-semibold text-biolume hover:bg-biolume/30 hover:text-biolume'
              : 'border-lure/25 bg-menu-panel/70 text-foreground hover:border-lure/50'
          }`}
        >
          <Gift className="h-4 w-4" />
          {t('menu.dailyGifts')}
          {giftAvailable && <span className="sr-only">({t('menu.giftReady')})</span>}
        </Button>
        <SettingsSheet
          player={player}
          onReset={onReset}
          musicPlaying={musicPlaying}
          onToggleMusic={onToggleMusic}
          musicTrack={musicTrack}
          onSetMusicTrack={onSetMusicTrack}
        />
      </div>
    </div>
  );
}
