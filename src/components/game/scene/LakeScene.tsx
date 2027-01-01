import { useMemo } from 'react';
import type { Atmosphere } from './atmosphere';
import { seeded, WATER_Y } from './atmosphere';
import { lakeEdge, lakeHeight, Terrain } from './terrain';
import { Placement, Planting, Vegetation } from './vegetation';
import { Bird } from './props';
import { LilyPads } from './LilyPads';

export default function LakeScene({ atmosphere }: { atmosphere: Atmosphere }) {
  const { theme } = atmosphere;

  const { plants, lilies } = useMemo(() => {
    const rand = seeded('lake');
    /** `count` spots in a ring `from`–`to` metres outside the shoreline */
    const ring = (count: number, from: number, to: number, scale: number, sink = 0.05): Placement[] =>
      Array.from({ length: count }, () => {
        const a = rand() * Math.PI * 2, d = lakeEdge(a) + from + rand() * (to - from);
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        return { p: [x, lakeHeight(x, z) - sink, z], s: scale * (0.7 + rand() * 0.6), r: rand() * 6.3 };
      });
    const dry = (p: Placement) => p.p[1] > WATER_Y + 0.25;
    const plants: Planting = {
      pines: ring(theme.snow ? 150 : 115, 4, 34, 1.15, 0.2).filter(dry),
      broadleaf: theme.snow ? [] : ring(45, 5, 24, 1.1, 0.2).filter(dry),
      bushes: ring(70, 2.5, 12, 1).filter(dry),
      grass: theme.snow ? [] : ring(1000, 1.5, 13, 1).filter(dry),
      reeds: ring(150, -1.4, 0.9, 0.9, 0.15),
      rocks: ring(60, -1, 7, 0.95, 0.1),
    };
    return { plants, lilies: theme.ice ? [] : ring(70, -4.2, -1.4, 1) };
  }, [theme]);

  return (
    <group>
      <Terrain height={lakeHeight} theme={theme} size={280} segments={150} />
      <Vegetation theme={theme} plants={plants} />
      <LilyPads items={lilies} />
      <Bird centre={[0, 8, -14]} radius={12} speed={0.8} />
      <Bird centre={[-6, 10, -18]} radius={15} speed={0.9} phase={2.5} />
    </group>
  );
}
