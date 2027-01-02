import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { LocationType } from '@/game/types';
import { Atmosphere, NOISE_GLSL, SUN_DIR, WATER_Y } from './atmosphere';

const WAVES_GLSL = /* glsl */ `
  uniform vec4 uWaves[4];
  uniform float uTime;
  // x: height, yz: gradient. Mirrored by waterHeight() in atmosphere.ts.
  vec3 waves(vec2 p) {
    vec3 r = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec4 w = uWaves[i];
      float th = dot(w.xy, p) + uTime * w.w;
      float e = exp(sin(th) - 1.0) * 2.0;
      r.x += w.z * (e - 0.93);
      r.yz += w.z * e * cos(th) * w.xy;
    }
    return r;
  }
`;

const vertexShader = /* glsl */ `
  uniform mat4 textureMatrix;
  varying vec4 vMirror;
  varying vec3 vWorld;
  varying float vHeight;
  ${WAVES_GLSL}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vMirror = textureMatrix * vec4(position, 1.0);
    vHeight = waves(world.xz).x;
    world.y += vHeight;
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec4 vMirror;
  varying vec3 vWorld;
  varying float vHeight;
  uniform sampler2D tDiffuse, uDepth;
  uniform vec3 color, uDeep, uShallow, uSunColor, uSunDir, uFogColor;
  uniform vec2 uFlow;
  uniform vec4 uBob;
  uniform float uSun, uFog, uRain, uDepthSize, uChop, uGlow, uIce, uCrest;
  ${WAVES_GLSL}
  ${NOISE_GLSL}

  float ripple(vec2 p) {
    return vnoise(p * 1.3 + uFlow * uTime) * 0.55 + vnoise(p * 3.1 - uFlow.yx * uTime * 0.8 + 11.0) * 0.3 + vnoise(p * 7.3 + uFlow * uTime * 1.7) * 0.15;
  }

  vec2 rainRings(vec2 p) {
    vec2 g = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      vec2 q = p * (1.4 + float(i) * 0.9) + float(i) * 7.7;
      vec2 cell = floor(q);
      float h = hash(cell);
      float t = fract(uTime * (0.9 + h * 0.5) + h * 7.0);
      vec2 d = fract(q) - 0.3 - 0.4 * vec2(hash(cell + 3.1), hash(cell + 9.2));
      float r = length(d);
      g += d / max(r, 0.001) * sin((r - t * 0.45) * 50.0) * smoothstep(0.07, 0.0, abs(r - t * 0.45)) * (1.0 - t);
    }
    return g;
  }

  void main() {
    vec2 p = vWorld.xz;
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    float calm = 1.0 / (1.0 + dist * 0.035);

    float e = 0.06 + dist * 0.004;
    float n = ripple(p);
    vec2 grad = waves(p).yz * mix(1.0, 0.5, 1.0 - calm);
    grad += vec2(ripple(p + vec2(e, 0.0)) - n, ripple(p + vec2(0.0, e)) - n) / e * uChop * (0.35 + 0.65 * calm);
    if (uRain > 0.0) grad += rainRings(p) * uRain * 0.35 * calm;

    vec2 toBob = p - uBob.xz;
    float br = length(toBob);
    grad += uBob.w * toBob / max(br, 0.05) * sin(br * 11.0 - uTime * 5.0) * exp(-br * 1.5) * 0.22;

    float depth = uDepthSize > 0.0 ? texture2D(uDepth, p / uDepthSize + 0.5).r : 20.0;
    float floe = uIce > 0.0 ? fbm(p * 0.28 + 3.0) : 0.0;
    float ice = smoothstep(0.5, 0.51, floe) * uIce;
    grad *= 1.0 - ice * 0.85;
    vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

    // body colour: what the water itself scatters back
    float absorb = 1.0 - exp(-depth * 0.85);
    vec3 body = mix(uShallow, uDeep, absorb);
    float towardsSun = pow(max(dot(-V, uSunDir) * 0.5 + 0.5, 0.0), 3.0);
    body += uShallow * smoothstep(0.0, 0.9, vHeight) * (0.25 + towardsSun) * 0.6;
    if (uGlow > 0.0) {
      float vein = 1.0 - abs(fbm(p * 0.45 + uFlow * uTime * 0.12) * 2.0 - 1.0);
      body += vec3(1.0, 0.2, 0.02) * (pow(vein, 9.0) * 2.6 + 0.05) * uGlow;
    }

    vec2 uv = vMirror.xy / vMirror.w + N.xz * vec2(0.22, 0.3) * (0.35 + calm);
    vec3 mirror = min(texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb, 1.3);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    fresnel = min(fresnel, 0.82);
    vec3 col = mix(body, mirror, fresnel);

    // broad sheen plus sharp glitter
    float spec = max(dot(reflect(-uSunDir, N), V), 0.0);
    col += uSunColor * uSun * (pow(spec, 420.0) * 3.2 + pow(spec, 48.0) * 0.05) * (1.0 - ice * 0.9);

    float grain = fbm(p * 2.3 + uFlow * uTime * 0.35);
    float foam = smoothstep(uCrest, uCrest + 0.35, vHeight + grain * 0.5 - 0.25) * smoothstep(0.42, 0.7, grain) * (0.45 + 0.55 * vnoise(p * 9.0)) * 0.9;
    float lap = depth + sin(uTime * 0.9 + p.x * 0.35 + p.y * 0.2) * 0.05;
    foam = max(foam, smoothstep(0.22, 0.02, lap) * smoothstep(0.3, 0.62, grain) * 0.8);
    vec3 white = uFogColor * 0.95 + uSunColor * uSun * 0.1;
    col = mix(col, white, foam * (1.0 - uGlow));
    if (ice > 0.0) {
      float crack = smoothstep(0.035, 0.0, abs(fbm(p * 0.55 + 20.0) - 0.5)) * 0.5 + smoothstep(0.02, 0.0, abs(fbm(p * 1.3 + 40.0) - 0.48)) * 0.3;
      vec3 plate = white * mix(vec3(0.34, 0.62, 0.74), vec3(0.78, 0.9, 0.98), smoothstep(0.5, 0.58, floe)) * (0.66 + grain * 0.4);
      col = mix(col, plate * (1.0 - crack * vec3(0.6, 0.35, 0.25)) + mirror * 0.14, ice * 0.94);
    }

    float alpha = max(mix(0.25, 1.0, 1.0 - exp(-max(depth, 0.0) * 3.2)), max(foam, fresnel));
    col = mix(uFogColor, col, exp(-uFog * uFog * dist * dist));
    gl_FragColor = vec4(col, max(alpha, ice));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Square grid that is dense around the middle and reaches `size / 2`. */
function waterGeometry(size: number, segments: number, warp: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 2, segments, segments);
  const pos = g.attributes.position;
  const bend = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), warp) * size / 2;
  for (let i = 0; i < pos.count; i++) pos.setXY(i, bend(pos.getX(i)), bend(pos.getY(i)));
  g.computeBoundingSphere();
  return g;
}

const SHAPE: Record<LocationType, { size: number; warp: number; chop: number; crest: number; flow: [number, number] }> = {
  ocean: { size: 900, warp: 2.6, chop: 0.2, crest: 0.42, flow: [0.35, 0.22] },
  river: { size: 150, warp: 1, chop: 0.13, crest: 0.3, flow: [0.06, -0.95] },
  lake: { size: 64, warp: 1, chop: 0.07, crest: 0.3, flow: [0.14, 0.09] },
};

interface Props {
  type: LocationType;
  atmosphere: Atmosphere;
  waves: THREE.Vector4[];
  /** Water depth in metres over a square centred on the origin; absent = open sea */
  depthMap?: { texture: THREE.Texture; size: number };
  bobber: [number, number, number] | null;
}

export function Water({ type, atmosphere: a, waves, depthMap, bobber }: Props) {
  const shape = SHAPE[type];

  const mirror = useMemo(() => {
    const m = new Reflector(waterGeometry(shape.size, 150, shape.warp), {
      textureWidth: 640,
      textureHeight: 360,
      multisample: 0,
      clipBias: 0.02,
      shader: {
        name: 'FishingWater',
        vertexShader,
        fragmentShader,
        uniforms: {
          color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
          uTime: { value: 0 }, uSunDir: { value: SUN_DIR }, uBob: { value: new THREE.Vector4() },
          uWaves: { value: [] }, uDepth: { value: null }, uDepthSize: { value: 0 },
          uDeep: { value: null }, uShallow: { value: null }, uSunColor: { value: null }, uFogColor: { value: null },
          uSun: { value: 0 }, uFog: { value: 0 }, uRain: { value: 0 }, uGlow: { value: 0 }, uIce: { value: 0 },
          uFlow: { value: new THREE.Vector2(...shape.flow) }, uChop: { value: shape.chop }, uCrest: { value: shape.crest },
        },
      },
    });
    // Mirroring draws the scene twice; every other frame is enough under ripples.
    const render = m.onBeforeRender;
    let frame = 0;
    m.onBeforeRender = (...args) => { if (frame++ % 2 === 0) render.apply(m, args); };
    m.rotation.x = -Math.PI / 2;
    m.position.y = WATER_Y;
    return m;
  }, [shape]);

  useEffect(() => () => { mirror.geometry.dispose(); mirror.dispose(); }, [mirror]);

  const material = mirror.material as THREE.ShaderMaterial;
  material.transparent = true;
  const u = material.uniforms;
  u.uWaves.value = waves;
  u.uDepth.value = depthMap?.texture ?? null;
  u.uDepthSize.value = depthMap?.size ?? 0;
  u.uDeep.value = a.deep;
  u.uShallow.value = a.shallow;
  u.uSunColor.value = a.sunColor;
  u.uFogColor.value = a.horizon;
  u.uSun.value = a.sun;
  u.uFog.value = a.fog;
  u.uRain.value = a.rain;
  u.uGlow.value = a.theme.glow;
  u.uIce.value = a.theme.ice;
  u.uBob.value.set(bobber?.[0] ?? 0, 0, bobber?.[2] ?? 0, bobber ? 1 : 0);

  useFrame(({ clock }) => { u.uTime.value = clock.getElapsedTime(); });

  return <primitive object={mirror} />;
}
