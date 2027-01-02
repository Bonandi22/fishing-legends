import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { waterHeight } from './atmosphere';

/** Keeps its children on the waves, tilting with the slope. */
export function Floating({ x, z, waves, lift = 0, children }: {
  x: number; z: number; waves: THREE.Vector4[]; lift?: number; children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime(), h = waterHeight(waves, x, z, t);
    ref.current.position.set(x, h + lift, z);
    ref.current.rotation.set(
      Math.atan(waterHeight(waves, x, z + 0.5, t) - h) * 1.4, 0, -Math.atan(waterHeight(waves, x + 0.5, z, t) - h) * 1.4);
  });
  return <group ref={ref}>{children}</group>;
}

export function Buoy({ x, z, waves, color = '#d42f2a' }: { x: number; z: number; waves: THREE.Vector4[]; color?: string }) {
  return (
    <Floating x={x} z={z} waves={waves}>
      <mesh castShadow position={[0, 0.05, 0]}>
        <latheGeometry args={[[[0, -0.5], [0.45, -0.4], [0.75, -0.05], [0.78, 0.12], [0.6, 0.3], [0.26, 0.42], [0, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 28]} />
        <meshPhysicalMaterial color={color} roughness={0.35} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, 0.13, 0]}>
        <cylinderGeometry args={[0.785, 0.785, 0.13, 28]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.5} />
      </mesh>
      {[0, 2.09, 4.19].map(a => (
        <mesh key={a} castShadow position={[Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2]} rotation={[-Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12]}>
          <cylinderGeometry args={[0.025, 0.025, 1.3, 6]} />
          <meshStandardMaterial color="#d9d9d4" metalness={0.5} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 1.72, 0]}>
        <sphereGeometry args={[0.13, 16, 12]} />
        <meshStandardMaterial color="#ffdf80" emissive="#ffb300" emissiveIntensity={2.5} />
      </mesh>
    </Floating>
  );
}

function wing(points: [number, number][]): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2);
}

/** Seagull gliding in wide circles; faces -z. */
export function Bird({ centre, radius, speed = 1, phase = 0 }: {
  centre: [number, number, number]; radius: number; speed?: number; phase?: number;
}) {
  const ref = useRef<THREE.Group>(null);
  const inner = useRef<(THREE.Group | null)[]>([]);
  const outer = useRef<(THREE.Group | null)[]>([]);
  const geometry = useMemo(() => ({
    inner: wing([[0, 0.16], [0.5, 0.2], [0.5, -0.06], [0, -0.16]]),
    outer: wing([[0, 0.2], [0.34, 0.1], [0.72, -0.16], [0.3, -0.08], [0, -0.06]]),
    tail: wing([[-0.04, 0], [0.04, 0], [0.11, -0.24], [-0.11, -0.24]]),
  }), []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const time = clock.getElapsedTime(), a = (time * speed * 3.2) / radius + phase;
    ref.current.position.set(centre[0] + Math.cos(a) * radius, centre[1] + Math.sin(a * 2.3) * 0.9, centre[2] + Math.sin(a) * radius * 0.6);
    ref.current.rotation.set(0, Math.atan2(Math.sin(a), -Math.cos(a) * 0.6), 0);
    ref.current.rotateZ(-0.28);
    // a few beats, then a long glide
    const beat = THREE.MathUtils.smoothstep(Math.sin(time * 0.55 + phase * 3), -0.1, 0.35);
    const flap = Math.sin(time * 7.5 + phase) * 0.55 * beat + 0.14;
    const tip = Math.sin(time * 7.5 + phase - 0.9) * 0.45 * beat - 0.12;
    inner.current.forEach(g => { if (g) g.rotation.z = flap; });
    outer.current.forEach(g => { if (g) g.rotation.z = tip; });
  });

  return (
    <group ref={ref}>
      <mesh scale={[0.1, 0.1, 0.34]}><sphereGeometry args={[1, 14, 10]} /><meshStandardMaterial color="#f6f5f1" roughness={0.7} /></mesh>
      <mesh position={[0, 0.05, -0.33]}><sphereGeometry args={[0.075, 12, 10]} /><meshStandardMaterial color="#ffffff" roughness={0.7} /></mesh>
      <mesh position={[0, 0.03, -0.45]} rotation={[-Math.PI / 2, 0, 0]}><coneGeometry args={[0.022, 0.13, 8]} /><meshStandardMaterial color="#f0a030" /></mesh>
      <mesh geometry={geometry.tail} position={[0, 0.01, 0.26]}><meshStandardMaterial color="#e9e9e6" side={THREE.DoubleSide} /></mesh>
      {[1, -1].map((side, i) => (
        <group key={side} scale={[side, 1, 1]}>
          <group ref={g => { inner.current[i] = g; }} position={[0.05, 0.04, 0]}>
            <mesh geometry={geometry.inner}><meshStandardMaterial color="#b4bac2" side={THREE.DoubleSide} roughness={0.8} /></mesh>
            <group ref={g => { outer.current[i] = g; }} position={[0.5, 0, 0]}>
              <mesh geometry={geometry.outer}><meshStandardMaterial color="#6d747e" side={THREE.DoubleSide} roughness={0.8} /></mesh>
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}

/* ═══════ Rod pose, shared by the rod overlay and the line ═══════ */
export const ROD_TIP = new THREE.Vector3(0, 0.008, -2.55);

export function poseRod(rod: THREE.Object3D, camera: THREE.Camera, t: number) {
  rod.position.set(0.95, -0.7, -1.05).applyQuaternion(camera.quaternion).add(camera.position);
  rod.quaternion.copy(camera.quaternion);
  rod.rotateX(0.5 + Math.sin(t * 0.9) * 0.005);
  rod.rotateY(0.32);
  rod.rotateZ(-0.05 + Math.sin(t * 1.2) * 0.008);
}

const LINE_POINTS = 32;

/** Nylon from the rod tip to the bobber, sagging until a fish pulls it tight. */
export function FishingLine({ target, waves, taut }: { target: [number, number, number]; waves: THREE.Vector4[]; taut: boolean }) {
  const camera = useThree(s => s.camera);
  const rod = useMemo(() => new THREE.Object3D(), []);
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINE_POINTS * 3), 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#f2f6fa', transparent: true, opacity: 0.65 }));
    l.frustumCulled = false;
    l.layers.set(1); // the mirror camera only draws layer 0: a reflected hairline turns into scribbles
    return l;
  }, []);
  const sag = useRef(1);
  useEffect(() => { camera.layers.enable(1); }, [camera]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    poseRod(rod, camera, t);
    rod.updateMatrixWorld();
    const tip = ROD_TIP.clone().applyMatrix4(rod.matrixWorld);
    const end = new THREE.Vector3(target[0], waterHeight(waves, target[0], target[2], t) + 0.55, target[2]);
    sag.current = THREE.MathUtils.damp(sag.current, taut ? 0.05 : 1, 6, delta);
    const drop = tip.distanceTo(end) * 0.055 * sag.current;
    const pos = line.geometry.attributes.position;
    for (let i = 0; i < LINE_POINTS; i++) {
      const k = i / (LINE_POINTS - 1);
      pos.setXYZ(i, THREE.MathUtils.lerp(tip.x, end.x, k), THREE.MathUtils.lerp(tip.y, end.y, k) - Math.sin(k * Math.PI) * drop, THREE.MathUtils.lerp(tip.z, end.z, k));
    }
    pos.needsUpdate = true;
  });

  return <primitive object={line} />;
}
