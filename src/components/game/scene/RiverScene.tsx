import { useMemo } from 'react';
import type { Atmosphere } from './atmosphere';
import { seeded, WATER_Y } from './atmosphere';
import { riverEdge, riverHeight, Terrain } from './terrain';
import { Placement, Planting, Vegetation } from './vegetation';
import { Bird } from './props';
import { LilyPads } from './LilyPads';

export default function RiverScene({ atmosphere }: { atmosphere: Atmosphere }) {
  const { theme } = atmosphere;

  const { plants, lilies } = useMemo(() => {
    const rand = seeded('river');
    /** `count` spots on both banks, `from`–`to` metres from the waterline */
    const banks = (count: number, from: number, to: number, scale: number, sink = 0.05): Placement[] =>
      Array.from({ length: count }, (_, i) => {
        const z = (rand() - 0.55) * 110, x = (riverEdge(z) + from + rand() * (to - from)) * (i % 2 ? 1 : -1);
        return { p: [x, riverHeight(x, z) - sink, z], s: scale * (0.7 + rand() * 0.6), r: rand() * 6.3 };
      });
    // Keep the trees clear of where the player stands and orbits.
    const dry = (p: Placement) => p.p[1] > WATER_Y + 0.25 && !(Math.abs(p.p[0]) < 17 && p.p[2] > 3);
    const trees = banks(230, 2.5, 34, 1.25, 0.2).filter(dry);
    const palms = Math.round(trees.length * theme.palms);
    const plants: Planting = {
      palms: trees.slice(0, palms),
      broadleaf: trees.slice(palms),
      bushes: banks(150, 1.5, 14, 1.1).filter(dry),
      grass: banks(1700, 1, 14, 1).filter(p => p.p[1] > WATER_Y + 0.25),
      reeds: theme.glow ? [] : banks(170, -1.1, 0.8, 0.85, 0.15),
      rocks: [
        ...banks(56, -1.3, 5, 0.9, 0.1),
        ...([[-4.5, -12, 1.5], [3.8, -4, 0.9], [-3, -28, 1.9], [5, -25, 1.3]])
          .map(([x, z, s]): Placement => ({ p: [x, WATER_Y - s * 0.12, z], s, r: z })),
      ],
    };
    return { plants, lilies: theme.glow ? [] : banks(70, -3.2, -1, 1) };
  }, [theme]);

  return (
    <group>
      <Terrain height={riverHeight} theme={theme} size={240} segments={190} />
      <Vegetation theme={theme} plants={plants} />
      <LilyPads items={lilies} />
      <Bird centre={[0, 7, -16]} radius={9} speed={0.8} />
      <Bird centre={[-4, 9, -24]} radius={12} phase={3} />
    </group>
  );
}
