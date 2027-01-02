import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { fbm, NOISE_GLSL, Theme, WATER_Y } from './atmosphere';

/** World height of the ground at (x, z). */
export type HeightFn = (x: number, z: number) => number;

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
const ridge = (x: number, z: number) => (1 - Math.abs(fbm(x, z) * 2 - 1)) ** 2;

export const lakeEdge = (angle: number) => 18 + Math.sin(angle * 3) * 2 + Math.cos(angle * 5);
export const riverEdge = (z: number) => 8 + Math.sin(z * 0.15) * 1.5 + Math.cos(z * 0.08) * 0.8;

export const lakeHeight: HeightFn = (x, z) => {
  const dist = Math.hypot(x, z);
  const d = dist - lakeEdge(Math.atan2(z, x)) + (fbm(x * 0.4, z * 0.4) - 0.5) * 1.6;
  if (d < 0) return WATER_Y - Math.min(2.6, -d * 0.32);
  return WATER_Y + d * 0.11 + (fbm(x * 0.12, z * 0.12) - 0.4) * smooth(1, 10, d) * 2.4
    + ridge(x * 0.021 + 3, z * 0.021) * 22 * smooth(50, 125, dist) + smooth(38, 70, dist) * 2;
};

export const riverHeight: HeightFn = (x, z) => {
  const d = Math.abs(x) - riverEdge(z) + (fbm(x * 0.4, z * 0.4) - 0.5) * 1.4;
  if (d < 0) return WATER_Y - Math.min(2.2, -d * 0.45);
  return WATER_Y + Math.min(d * 0.16, 2) + (fbm(x * 0.14, z * 0.14) - 0.4) * smooth(1, 8, d) * 2
    + ridge(x * 0.03, z * 0.03 + 2) * 20 * smooth(22, 75, Math.abs(x));
};

export function depthTexture(height: HeightFn, size: number): THREE.DataTexture {
  const n = 192;
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      data[j * n + i] = WATER_Y - height(((i + 0.5) / n - 0.5) * size, ((j + 0.5) / n - 0.5) * size);
    }
  }
  const half = Uint16Array.from(data, v => THREE.DataUtils.toHalfFloat(v));
  const texture = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Break up flat colour with world-space grain, so the ground holds up close to the camera. */
export function addGrain(material: THREE.MeshStandardMaterial, scale: number, amount: number) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;\nvarying float vSteep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = (modelMatrix * vec4(position, 1.0)).xyz;\nvSteep = 1.0 - abs(normal.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGrain;\nvarying float vSteep;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // project from above on flats and from the side on slopes, or cliffs smear
        float grain = fbm3(vGrain.xz * ${scale.toFixed(2)});
        if (vSteep > 0.12) grain = mix(grain, fbm3(vec2(vGrain.x + vGrain.z, vGrain.y * 1.3) * ${scale.toFixed(2)}), smoothstep(0.12, 0.4, vSteep));
        diffuseColor.rgb *= ${(1 - amount * 0.5).toFixed(3)} + grain * ${amount.toFixed(3)};`);
  };
  material.customProgramCacheKey = () => `grain-${scale}-${amount}`;
}

interface Props {
  height: HeightFn;
  theme: Theme;
  size: number;
  segments: number;
  position?: [number, number, number];
}

export function Terrain({ height, theme, size, segments, position = [0, 0, 0] }: Props) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, segments, segments).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
    g.computeVertexNormals();

    const sand = new THREE.Color(theme.sand), grass = new THREE.Color(theme.grass), rock = new THREE.Color(theme.rock);
    const wet = sand.clone().multiplyScalar(0.45), snow = new THREE.Color('#eef4fa'), c = new THREE.Color();
    const colors = new Float32Array(pos.count * 3), snowLine = theme.snow ? 16 : 21;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), n = fbm(x * 0.3, z * 0.3);
      const above = pos.getY(i) - WATER_Y, flat = g.attributes.normal.getY(i);
      c.copy(wet).lerp(sand, smooth(-0.15, 0.25, above));
      c.lerp(grass, smooth(0.3, 0.75, above + (n - 0.5) * 0.7));
      c.lerp(rock, Math.max(smooth(0.86, 0.68, flat), smooth(9, 17, above + n * 5)) * smooth(0.5, 1.4, above));
      c.lerp(snow, smooth(snowLine, snowLine + 4, above + n * 8) * smooth(0.45, 0.72, flat));
      c.multiplyScalar(0.8 + n * 0.4);
      c.toArray(colors, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [height, theme, size, segments]);

  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    addGrain(m, 2.2, 0.7);
    return m;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  return <mesh geometry={geometry} material={material} position={position} receiveShadow />;
}
