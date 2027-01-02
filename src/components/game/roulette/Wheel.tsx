import type { RewardGrant } from '@/game/rewards';
import { rewardEmoji } from '../dailygifts/rewards';
import { SPIN_MS } from './useWheel';

const INK = '#0a141b';
const POINTER = '#2bd4ee';
const R = 140;

/** Under the prize: the amount, or whether the skin is for the rod or the boat. */
function sliceLabel(prize: RewardGrant): string | undefined {
  if (prize.type === 'coins') return String(prize.amount);
  if (prize.type === 'nets') return `+${prize.amount}`;
  if (prize.type === 'rodSkin') return '🎣';
  if (prize.type === 'boatSkin') return '⛵';
}

interface Props {
  prizes: RewardGrant[];
  colors: string[];
  rotation: number;
  spinning: boolean;
}

const point = (deg: number) => {
  const rad = (deg * Math.PI) / 180;
  return `${150 + R * Math.cos(rad)},${150 + R * Math.sin(rad)}`;
};

export default function Wheel({ prizes, colors, rotation, spinning }: Props) {
  const size = 360 / prizes.length;

  return (
    <div className="relative" style={{ width: 300, height: 300 }}>
      <div
        data-testid="wheel"
        className="absolute inset-0 rounded-full ring-1 ring-lure/25"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.15, 0.6, 0.2, 1)` : 'none',
        }}
      >
        <svg viewBox="0 0 300 300" width="300" height="300" className="rounded-full">
          {prizes.map((prize, i) => (
            <g key={i}>
              <path d={`M150,150 L${point(i * size)} A${R},${R} 0 0,1 ${point((i + 1) * size)} Z`} fill={colors[i % colors.length]} stroke={INK} strokeWidth="2" />
              {/* turned so that it reads upright when the slice is under the pointer */}
              <g
                transform={`rotate(${(i + 0.5) * size + 90} 150 150)`}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}
              >
                <text x="150" y="36" fontSize="20">{rewardEmoji(prize)}</text>
                <text x="150" y="59" fontSize="11" fontWeight="700" fill="#fff">{sliceLabel(prize)}</text>
              </g>
            </g>
          ))}
          <circle cx="150" cy="150" r="20" fill="#12212b" stroke={POINTER} strokeWidth="3" />
        </svg>
      </div>
      <div
        className="absolute left-1/2 top-0 z-10 -translate-x-1/2"
        style={{ width: 0, height: 0, borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderTop: `24px solid ${POINTER}` }}
      />
    </div>
  );
}
