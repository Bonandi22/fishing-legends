import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import * as THREE from 'three';
import { Atmosphere, NOISE_GLSL, SUN_DIR } from './atmosphere';

/** Lightning brightness, written by the storm and read by every sky. */
export const flash = { value: 0 };

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 uTop, uHorizon, uSunColor, uSunDir, uCloudLit, uCloudDark;
  uniform float uCover, uTime, uNight, uSun, uFlash;
  ${NOISE_GLSL}

  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    float y = max(dir.y, 0.0);
    float s = max(dot(dir, uSunDir), 0.0);
    vec3 col = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, y), 0.6));

    // warm scattering around the sun, strongest at the horizon
    col += uSunColor * uSun * (pow(s, 6.0) * 0.05 * (1.0 - y) + pow(s, 60.0) * 0.09);

    if (uNight > 0.5) {
      vec3 p = dir * 140.0;
      vec3 cell = floor(p);
      float r = hash(cell.xy + cell.z * 17.3);
      float star = step(0.985, r) * smoothstep(0.45, 0.0, length(fract(p) - 0.5));
      col += star * (0.6 + 0.4 * sin(uTime * 2.0 + r * 900.0)) * smoothstep(0.02, 0.2, y) * 1.6;
      float neb = fbm(dir.xy * 3.0 + dir.z * 2.0);
      col += uTop * 5.0 * smoothstep(0.45, 0.85, neb) + uHorizon * smoothstep(0.55, 0.9, fbm(dir.yx * 4.0 + 7.0));
    }

    vec2 cp = dir.xz / (y + 0.14) * 0.9 + vec2(uTime * 0.006, uTime * 0.003);
    float d = fbm(cp * 1.7);
    float lo = 0.86 - uCover * 0.62;
    float density = smoothstep(lo, lo + 0.26, d) * smoothstep(0.0, 0.14, dir.y);
    // one step towards the sun: thinner there means this side is lit
    float towards = fbm(cp * 1.7 + normalize(uSunDir.xz) * 0.16);
    float lit = clamp(0.55 + (d - towards) * 3.2, 0.0, 1.0);
    vec3 cloud = mix(uCloudDark, uCloudLit, lit) + uSunColor * uSun * pow(s, 10.0) * 0.12 * (1.0 - density * 0.6);

    // the disc sits behind the clouds
    float disc = smoothstep(0.9993, 0.9997, s);
    col += uSunColor * disc * (uNight > 0.5 ? 2.0 : uSun * 6.0);
    col = mix(col, cloud, density * (uNight > 0.5 ? 0.45 : 0.94));
    col += vec3(0.55, 0.62, 0.8) * uFlash * (0.25 + density * 0.75);

    gl_FragColor = vec4(mix(uHorizon, col, smoothstep(-0.02, 0.06, dir.y)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function Dome({ atmosphere: a }: { atmosphere: Atmosphere }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: a.top }, uHorizon: { value: a.horizon }, uSunColor: { value: a.sunColor },
      uSunDir: { value: SUN_DIR }, uCloudLit: { value: a.cloudLit }, uCloudDark: { value: a.cloudDark },
      uCover: { value: a.cover }, uSun: { value: a.sun }, uNight: { value: a.theme.night ? 1 : 0 },
      uTime: { value: 0 }, uFlash: flash,
    },
  }), [a]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => { material.uniforms.uTime.value = clock.getElapsedTime(); });

  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[450, 32, 24]} />
    </mesh>
  );
}

/** The sky, plus the image-based light it casts on every PBR material. */
export function SkyLight({ atmosphere, visible = true }: { atmosphere: Atmosphere; visible?: boolean }) {
  return (
    <>
      {visible && <Dome atmosphere={atmosphere} />}
      <Environment key={`${atmosphere.cover}-${atmosphere.fog}`} frames={1} resolution={64} environmentIntensity={atmosphere.theme.night ? 2.2 : 0.75}>
        <Dome atmosphere={atmosphere} />
      </Environment>
    </>
  );
}
