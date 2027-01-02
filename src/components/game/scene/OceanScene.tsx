import { useMemo } from 'react';
import * as THREE from 'three';
import { Atmosphere, fbm, seeded, WATER_Y } from './atmosphere';
import { HeightFn, Terrain } from './terrain';
import { Placement, Planting, Vegetation } from './vegetation';
import { Bird, Buoy } from './props';

const ISLANDS: { x: number; z: number; r: number; h: number }[] = [
  { x: -46, z: -74, r: 24, h: 9 },
  { x: 62, z: -118, r: 34, h: 17 },
];

const islandHeight = (r: number, h: number): HeightFn => (x, z) => {
  const d = Math.hypot(x, z * 1.5) / r + (fbm(x * 0.09 + r, z * 0.09) - 0.5) * 0.7;
  const k = 1 - THREE.MathUtils.smoothstep(d, 0.05, 1);
  return WATER_Y - 1.6 + k * 2.6 + k * k * h * fbm(x * 0.13, z * 0.13 + r) * 1.6;
};

export default function OceanScene({ atmosphere, waves }: { atmosphere: Atmosphere; waves: THREE.Vector4[] }) {
  const { theme } = atmosphere;
  const heights = useMemo(() => ISLANDS.map(i => islandHeight(i.r, i.h)), []);

  const plants = useMemo<Planting>(() => {
    const rand = seeded('ocean');
    const trees: Placement[] = [], bushes: Placement[] = [];
    ISLANDS.forEach((island, n) => {
      for (let i = 0; i < 260; i++) {
        const x = (rand() - 0.5) * island.r * 2, z = (rand() - 0.5) * island.r * 1.4, y = heights[n](x, z);
        if (y < WATER_Y + 0.7 || y > 9) continue;
        const at: Placement = { p: [island.x + x, y - 0.1, island.z + z], s: 0.7 + rand() * 0.7, r: rand() * 6.3 };
        (i % 3 === 0 ? trees : bushes).push(i % 3 === 0 ? at : { ...at, s: at.s * 2 });
      }
    });
    const rocks: Placement[] = ([[-22, -40, 3.4], [-25.5, -42, 2], [-19, -43, 1.5], [30, -52, 4.4], [34.5, -50, 2.4], [26, -55, 2], [9, -95, 6], [-88, -96, 9]])
      .map(([x, z, s]) => ({ p: [x, WATER_Y - s * 0.08, z], s, r: x }));
    return theme.palms > 0.5 ? { palms: trees, bushes, rocks } : { broadleaf: trees, bushes, rocks };
  }, [heights, theme]);

  return (
    <group>
      {ISLANDS.map((i, n) => (
        <Terrain key={n} height={heights[n]} theme={theme} size={i.r * 2.4} segments={70} position={[i.x, 0, i.z]} />
      ))}
      <Vegetation theme={theme} plants={plants} />
      <Buoy x={-9} z={-14} waves={waves} />
      <Buoy x={17} z={-32} waves={waves} color="#2c9a4b" />
      <Bird centre={[-3, 7, -20]} radius={11} phase={0} />
      <Bird centre={[6, 9, -26]} radius={15} speed={0.9} phase={2} />
      <Bird centre={[-8, 11, -34]} radius={18} speed={1.1} phase={4} />
      <Bird centre={[14, 8, -38]} radius={12} speed={0.8} phase={1} />
    </group>
  );
}
