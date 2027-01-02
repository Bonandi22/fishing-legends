import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { reducedMotion, type WeatherType } from './atmosphere';
import { flash } from './SkyDome';

const RAIN_BOX = 46;

/** Streaks falling in a box around the camera. All motion is in the vertex shader. */
function Rain({ count, wind }: { count: number; wind: number }) {
  const { geometry, material } = useMemo(() => {
    const base = new THREE.PlaneGeometry(0.014, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.attributes.position);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uWind: { value: wind } },
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform float uTime, uWind;
        varying float vFade;
        void main() {
          float box = ${RAIN_BOX.toFixed(1)};
          float speed = 19.0 + seed.w * 9.0;
          vec3 drop = seed.xyz * box;
          drop.y -= uTime * speed;
          drop.x += uTime * speed * uWind;
          drop = mod(drop - cameraPosition, box) - box * 0.5 + cameraPosition;
          vec3 fall = normalize(vec3(uWind, -1.0, 0.0));
          vec3 side = normalize(cross(fall, drop - cameraPosition));
          vec3 world = drop + side * position.x * (0.7 + seed.w) + fall * position.y * (0.5 + seed.w * 0.6);
          vFade = smoothstep(box * 0.5, 4.0, distance(drop, cameraPosition)) * step(-0.5, world.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vFade;
        void main() { gl_FragColor = vec4(0.72, 0.8, 0.88, vFade * 0.34); }`,
    });
    return { geometry, material };
  }, [count, wind]);

  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(({ clock }) => { material.uniforms.uTime.value = clock.getElapsedTime(); });

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

function boltGeometry(): THREE.BufferGeometry {
  const points = [new THREE.Vector3(0, 46, 0)];
  while (points[points.length - 1].y > 0) {
    const p = points[points.length - 1];
    points.push(new THREE.Vector3(p.x + (Math.random() - 0.5) * 5, p.y - 2 - Math.random() * 3, p.z + (Math.random() - 0.5) * 2));
  }
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) path.add(new THREE.LineCurve3(points[i - 1], points[i]));
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 60, 0.13, 4);
}

function Lightning() {
  const light = useRef<THREE.DirectionalLight>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const bolts = useMemo(() => [boltGeometry(), boltGeometry(), boltGeometry()], []);
  const strike = useRef({ start: -1, next: 3 });

  useEffect(() => () => { flash.value = 0; bolts.forEach(b => b.dispose()); }, [bolts]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime(), s = strike.current;
    if (s.start < 0 && t > s.next) {
      s.start = t;
      s.next = t + 5 + Math.random() * 10;
      if (bolt.current) {
        bolt.current.geometry = bolts[Math.floor(Math.random() * bolts.length)];
        bolt.current.position.set((Math.random() - 0.5) * 110, -1, -85 - Math.random() * 40);
      }
    }
    const age = t - s.start;
    // one strike with a single softer afterglow; kept slow on purpose (photosensitivity)
    const power = s.start < 0 ? 0 : Math.exp(-age * 4) + (age > 0.35 ? Math.exp(-(age - 0.35) * 5) * 0.5 : 0);
    if (s.start >= 0 && age > 1.6) s.start = -1;
    flash.value = power * 0.8;
    if (light.current) light.current.intensity = power * 3;
    if (bolt.current) bolt.current.visible = power > 0.25;
  });

  return (
    <>
      <directionalLight ref={light} position={[-10, 30, -60]} intensity={0} color="#cfdcff" />
      <mesh ref={bolt} visible={false} geometry={bolts[0]}>
        <meshBasicMaterial color={[6, 7, 10]} fog={false} />
      </mesh>
    </>
  );
}

function mistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Soft banks drifting just above the water. */
function Mist({ color, count, opacity }: { color: THREE.Color; count: number; opacity: number }) {
  const ref = useRef<THREE.Group>(null);
  const texture = useMemo(mistTexture, []);
  const banks = useMemo(() => Array.from({ length: count }, () => ({
    x: (Math.random() - 0.5) * 90, y: 0.3 + Math.random() * 1.6, z: -4 - Math.random() * 55,
    w: 16 + Math.random() * 20, speed: 0.25 + Math.random() * 0.4,
  })), [count]);
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    ref.current?.children.forEach((sprite, i) => {
      sprite.position.x = THREE.MathUtils.euclideanModulo(banks[i].x + t * banks[i].speed + 50, 100) - 50;
    });
  });

  return (
    <group ref={ref}>
      {banks.map((b, i) => (
        <sprite key={i} position={[b.x, b.y, b.z]} scale={[b.w, b.w * 0.2, 1]}>
          <spriteMaterial map={texture} color={color} opacity={opacity} depthWrite={false} fog={false} />
        </sprite>
      ))}
    </group>
  );
}

export function WeatherSystem({ weather, mist, calmWater }: { weather: WeatherType; mist: THREE.Color; calmWater: boolean }) {
  return (
    <>
      {weather === 'rainy' && <Rain count={2600} wind={0.12} />}
      {weather === 'stormy' && <Rain count={5200} wind={0.3} />}
      {weather === 'stormy' && !reducedMotion.matches && <Lightning />}
      {weather === 'foggy' && <Mist color={mist} count={26} opacity={0.5} />}
      {weather !== 'foggy' && calmWater && <Mist color={mist} count={9} opacity={weather === 'clear' ? 0.16 : 0.3} />}
    </>
  );
}
