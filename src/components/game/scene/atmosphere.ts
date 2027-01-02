import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { FishingLocation, LocationType } from '@/game/types';

/** Live query: read `.matches` at use, so a system change applies without a reload. */
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export const WATER_Y = -0.5;
/** Towards the sun. In front of the default cameras, so the glitter path is on screen. */
export const SUN_DIR = new THREE.Vector3(0.5, 0.36, -0.72).normalize();

/* ═══════ Weather ═══════ */
export type WeatherType = 'clear' | 'cloudy' | 'rainy' | 'stormy' | 'foggy';

const WEATHER_DURATION = 5 * 60 * 1000;
const WEATHER_TYPES: WeatherType[] = ['clear', 'cloudy', 'rainy', 'stormy', 'foggy'];

function randomWeather(except?: WeatherType): WeatherType {
  const options = WEATHER_TYPES.filter(w => w !== except);
  return options[Math.floor(Math.random() * options.length)];
}

export function useWeather(): WeatherType {
  const [weather, setWeather] = useState<WeatherType>(() => randomWeather());
  useEffect(() => {
    const id = setInterval(() => setWeather(w => randomWeather(w)), WEATHER_DURATION);
    return () => clearInterval(id);
  }, []);
  return weather;
}

const WEATHER: Record<WeatherType, { grey: number; light: number; cover: number; sun: number; fog: number; wave: number; rain: number }> = {
  clear: { grey: 0, light: 1, cover: 0.42, sun: 3.2, fog: 0.0042, wave: 1, rain: 0 },
  cloudy: { grey: 0.4, light: 0.85, cover: 0.68, sun: 1.5, fog: 0.007, wave: 1.25, rain: 0 },
  rainy: { grey: 0.72, light: 0.72, cover: 0.9, sun: 1, fog: 0.013, wave: 1.5, rain: 0.6 },
  stormy: { grey: 0.82, light: 0.5, cover: 1, sun: 0.7, fog: 0.016, wave: 2.1, rain: 1 },
  foggy: { grey: 0.75, light: 0.75, cover: 0.8, sun: 0.7, fog: 0.032, wave: 0.5, rain: 0 },
};

/* ═══════ Per-location look ═══════ */
export interface Theme {
  night: boolean;
  /** Molten veins in the water, 0–1 */
  glow: number;
  /** Floating ice plates, 0–1 */
  ice: number;
  snow: boolean;
  /** Share of palms among the trees, 0–1 */
  palms: number;
  sand: string;
  grass: string;
  rock: string;
  leaf: string;
  /** Overrides the catalogue water colour where it would look painted */
  water?: string;
}

const DAY: Theme = { night: false, glow: 0, ice: 0, snow: false, palms: 0, sand: '#b39b6c', grass: '#4c7030', rock: '#77736a', leaf: '#5d8f34' };

const THEMES: Record<string, Partial<Theme>> = {
  caribbean: { sand: '#ead9ab', palms: 1 },
  amazon: { palms: 0.35, grass: '#3c6424', leaf: '#48822a', sand: '#8a6a40' },
  nile: { palms: 0.85, grass: '#8b8a48', sand: '#d6b272', leaf: '#7d9a42', rock: '#a98f66' },
  mississippi: { grass: '#5b7434', leaf: '#6c8f3c' },
  danube: { leaf: '#6e9a3e', grass: '#587f38', water: '#2f7480' },
  titicaca: { grass: '#8a8a4c', sand: '#b8a274' },
  baikal: { grass: '#4b6a3c', leaf: '#4b7a3a' },
  'abyss-trench': { night: true, rock: '#3a4150' },
  'mystic-river': { night: true, leaf: '#7a55b8', grass: '#4d3d78', sand: '#6c5c90', rock: '#57507a' },
  'volcano-river': { glow: 1, leaf: '#6b4a2c', grass: '#3d3330', sand: '#3a302d', rock: '#35302f' },
  'frozen-lake': { ice: 1, snow: true, leaf: '#8fb0a8', grass: '#dfe9f0', sand: '#c9d8e2', rock: '#8795a2' },
  'celestial-lake': { night: true, leaf: '#6d62c4', grass: '#3d3a78', sand: '#6f6aa8', rock: '#55518a' },
  'titan-abyss': { night: true, rock: '#2c443c' },
  'ember-river': { glow: 0.7, leaf: '#b5602a', grass: '#5c4a2c', sand: '#5a4434', rock: '#4a3d37' },
  'astral-lake': { night: true, leaf: '#3fae86', grass: '#1f5c48', sand: '#4d8270', rock: '#3d6458' },
};

const themes = new Map<string, Theme>();

/** Same object every time, so a weather change does not replant the scene. */
export function getTheme(location: FishingLocation): Theme {
  const theme = themes.get(location.id) ?? { ...DAY, ...THEMES[location.id] };
  themes.set(location.id, theme);
  return theme;
}

export interface Atmosphere {
  theme: Theme;
  top: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  cloudLit: THREE.Color;
  cloudDark: THREE.Color;
  deep: THREE.Color;
  shallow: THREE.Color;
  cover: number;
  sun: number;
  fog: number;
  wave: number;
  rain: number;
}

export function getAtmosphere(location: FishingLocation, weather: WeatherType): Atmosphere {
  const w = WEATHER[weather];
  const theme = getTheme(location);
  // World 1 is Earth: the catalogue sky colour is only a hint there.
  const tint = (location.world ?? 1) > 1 ? 0.75 : 0.18;
  const sky = new THREE.Color(location.skyColor);
  const light = w.light * (theme.night ? 0.16 : 1);

  const shade = (base: string, tintScale: number, grey: string) =>
    new THREE.Color(base)
      .lerp(sky.clone().multiplyScalar(tintScale), tint)
      .lerp(new THREE.Color(grey), w.grey)
      .multiplyScalar(light);

  const water = new THREE.Color(theme.water ?? location.waterColor).lerp(new THREE.Color('#5b7079'), w.grey * 0.6);
  const waterLight = theme.night ? 0.5 : 0.2 + w.light * 0.8;
  return {
    theme,
    top: shade('#1f63b8', 0.4, '#66727f'),
    horizon: shade('#bcd9ec', 1, '#b4bcc2'),
    sunColor: new THREE.Color(theme.night ? '#b9ccff' : '#ffe3b8').lerp(new THREE.Color('#dfe6ee'), w.grey),
    cloudLit: new THREE.Color('#ffffff').lerp(sky, tint * 0.4).multiplyScalar(light * (1.15 - w.grey * 0.45)),
    cloudDark: shade('#8fa3b8', 0.6, '#59626c').multiplyScalar(0.8),
    // open sea reads as paint when it keeps the full catalogue saturation
    deep: water.clone().lerp(new THREE.Color('#1f6f86'), location.type === 'ocean' ? 0.5 : 0.1).multiplyScalar(0.27 * waterLight),
    shallow: water.clone().lerp(new THREE.Color(location.type === 'river' ? '#9a8a5a' : '#4fd0c4'), 0.4).multiplyScalar(0.8 * waterLight),
    cover: w.cover,
    sun: w.sun * (theme.night ? 0.3 : 1),
    fog: w.fog,
    wave: w.wave,
    rain: w.rain,
  };
}

/* ═══════ Waves — one definition for the shader and for things that float ═══════ */
/** kx, kz, amplitude, speed */
const WAVES: Record<LocationType, [number, number, number, number][]> = {
  ocean: [[0.1, 0.27, 0.34, 1.1], [-0.28, 0.34, 0.19, 1.5], [0.55, 0.42, 0.1, 2], [-0.35, 1.05, 0.05, 2.6]],
  river: [[0.15, -1, 0.035, 1.9], [-0.7, -1.5, 0.022, 2.6], [1.4, -1.9, 0.012, 3.2], [0.1, -0.35, 0.03, 1]],
  lake: [[0.5, 0.45, 0.026, 0.9], [-0.9, 0.7, 0.016, 1.3], [1.5, -0.9, 0.009, 1.8], [0.2, -1.9, 0.006, 2.2]],
};

export function waveUniform(type: LocationType, strength: number): THREE.Vector4[] {
  return WAVES[type].map(([kx, kz, a, s]) => new THREE.Vector4(kx, kz, a * strength, s));
}

/** World height of the water surface; mirrors `waves()` in Water.tsx. */
export function waterHeight(waves: THREE.Vector4[], x: number, z: number, t: number): number {
  return waves.reduce((h, w) => h + w.z * (Math.exp(Math.sin(w.x * x + w.y * z + t * w.w) - 1) * 2 - 0.93), WATER_Y);
}

/* ═══════ Noise, for shaders and for geometry ═══════ */
export const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm3(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.3 + 5.0) * 0.28 + vnoise(p * 5.1 + 9.0) * 0.17; }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
    return v;
  }
`;

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const top = hash2(ix, iy) * (1 - ux) + hash2(ix + 1, iy) * ux;
  const bottom = hash2(ix, iy + 1) * (1 - ux) + hash2(ix + 1, iy + 1) * ux;
  return top * (1 - uy) + bottom * uy;
}

/** 0–1 fractal noise */
export function fbm(x: number, y: number): number {
  return valueNoise(x, y) * 0.5 + valueNoise(x * 2.1 + 5, y * 2.1) * 0.27 + valueNoise(x * 4.3, y * 4.3 + 9) * 0.15 + valueNoise(x * 8.7, y * 8.7) * 0.08;
}

/** Seeded generator, so a location keeps the same trees on every visit. */
export function seeded(seed: string): () => number {
  let a = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
