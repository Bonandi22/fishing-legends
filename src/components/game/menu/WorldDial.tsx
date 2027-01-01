import { Lock } from 'lucide-react';
import { useI18n } from '@/game/i18n';

type World = 1 | 2 | 3;

const UNLOCK_LEVEL: Record<World, number> = { 1: 1, 2: 12, 3: 20 };

interface Props {
  world: World;
  level: number;
  onSetWorld: (w: World) => void;
}

export default function WorldDial({ world, level, onSetWorld }: Props) {
  const { t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t('menu.worldLabel')}
      className="mx-auto flex w-full max-w-xs gap-1 rounded-2xl border border-lure/20 bg-menu-panel/60 p-1"
    >
      {([1, 2, 3] as World[]).map(w => {
        const locked = level < UNLOCK_LEVEL[w];
        const active = world === w;
        return (
          <button
            key={w}
            type="button"
            aria-pressed={active}
            disabled={locked}
            onClick={() => onSetWorld(w)}
            className={`flex min-h-11 flex-1 flex-col items-center justify-center rounded-xl px-2 py-1 text-xs font-semibold tracking-wide transition-colors disabled:cursor-not-allowed ${
              active
                ? 'bg-lure text-lure-foreground shadow-[0_0_18px_hsl(var(--lure)/0.45)]'
                : 'text-muted-foreground enabled:hover:text-foreground'
            }`}
          >
            <span>{t('menu.worldLabel')} {w}</span>
            {locked && (
              <span className="flex items-center gap-1 font-normal">
                <Lock className="h-3 w-3" aria-hidden="true" />
                {t('menu.level')} {UNLOCK_LEVEL[w]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
