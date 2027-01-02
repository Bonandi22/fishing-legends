import { motion, useReducedMotion } from 'framer-motion';
import { MAX_LEVEL, PlayerState } from '@/game/types';
import { useI18n } from '@/game/i18n';

const R = 42;
const C = 2 * Math.PI * R;

interface Props {
  player: PlayerState;
}

export default function DepthGauge({ player }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();

  const maxed = player.level >= MAX_LEVEL;
  const pct = maxed ? 1 : Math.min(1, player.xp / Math.max(1, player.xpToNextLevel));
  const targetOffset = C * (1 - pct);

  return (
    <div className="menu-panel mx-auto flex w-full max-w-md items-center gap-4 rounded-2xl p-4 text-left sm:gap-5 sm:p-5">
      <div className="relative shrink-0">
        <svg viewBox="0 0 104 104" className="h-20 w-20 -rotate-90 sm:h-[104px] sm:w-[104px]">
          <circle cx="52" cy="52" r={R} fill="none" stroke="hsl(var(--menu-raised))" strokeWidth="7" />
          <motion.circle
            cx="52"
            cy="52"
            r={R}
            fill="none"
            stroke="hsl(var(--lure))"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={C}
            initial={reduce ? false : { strokeDashoffset: C }}
            animate={{ strokeDashoffset: targetOffset }}
            transition={{ duration: reduce ? 0 : 1.1, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted-foreground">{t('menu.level')}</span>
          <span className="font-display text-2xl font-black leading-none text-lure sm:text-3xl">{player.level}</span>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <dl className="grid grid-cols-2 gap-2 tabular-nums">
          <div className="min-w-0">
            <dt className="truncate text-xs text-muted-foreground">{t('menu.fish')}</dt>
            <dd className="text-base font-bold text-foreground sm:text-lg">{player.totalFishCaught.toLocaleString()}</dd>
          </div>
          <div className="min-w-0">
            <dt className="truncate text-xs text-muted-foreground">{t('menu.species')}</dt>
            <dd className="text-base font-bold text-foreground sm:text-lg">{player.collection.length}</dd>
          </div>
        </dl>

        <p className="mt-3 text-xs leading-snug tabular-nums text-muted-foreground">
          {maxed ? t('menu.maxLevel') : (
            <>
              <span className="block text-sm font-semibold text-foreground">
                {player.xp.toLocaleString()} / {player.xpToNextLevel.toLocaleString()} XP
              </span>
              {t('menu.xpToNext')
                .replace('{xp}', Math.max(0, player.xpToNextLevel - player.xp).toLocaleString())
                .replace('{level}', String(player.level + 1))}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
