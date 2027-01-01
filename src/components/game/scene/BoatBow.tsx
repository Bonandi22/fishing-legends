import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BoatSkin } from '@/game/types';
import { reducedMotion, seeded } from './atmosphere';

const LENGTH = 3.3;
const FLOOR_Y = -1.42;

/** Half-beam, height and distance of the gunwale; t = 0 beside the player, 1 at the stem. */
const halfBeam = (t: number) => 1.62 * Math.pow(1 - Math.pow(t, 2.3), 0.72);
const sheer = (t: number) => -0.98 + 0.27 * t * t;
const along = (t: number) => 0.25 - LENGTH * t;
const gunwale = (t: number, side: number) => new THREE.Vector3(halfBeam(t) * side, sheer(t), along(t));

function woodTexture(colors: string[], planks: number, seed: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rand = seeded(seed), h = 512 / planks;
    for (let p = 0; p < planks; p++) {
      ctx.fillStyle = colors[1 + Math.floor(rand() * (colors.length - 1))];
      ctx.fillRect(0, p * h, 512, h);
      for (let i = 0; i < 26; i++) {
        const y = p * h + rand() * h, bend = (rand() - 0.5) * 8;
        ctx.strokeStyle = rand() > 0.5 ? `rgba(0,0,0,${0.05 + rand() * 0.13})` : `rgba(255,235,200,${0.03 + rand() * 0.09})`;
        ctx.lineWidth = 0.6 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + bend, 340, y - bend, 512, y);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.fillRect(0, p * h, 512, 3);
      ctx.fillStyle = 'rgba(255,240,210,0.22)';
      ctx.fillRect(0, p * h + 3, 512, 2);
      const butt = rand() * 512;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(butt, p * h, 2, h);
      for (const x of [butt - 9, butt + 10]) {
        for (const y of [0.25, 0.75]) { ctx.beginPath(); ctx.arc(x, p * h + h * y, 2.4, 0, 6.3); ctx.fill(); }
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Surface between two curves of t; u runs along the boat, v across the strip. */
function loft(a: (t: number) => THREE.Vector3, b: (t: number) => THREE.Vector3, from = 0, to = 1, bulge = 0): THREE.BufferGeometry {
  const nu = 40, nv = 8, pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const t = from + (to - from) * (i / nu), p = a(t), q = b(t);
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, out = 1 + Math.sin(v * Math.PI) * bulge;
      pos.push((p.x + (q.x - p.x) * v) * out, p.y + (q.y - p.y) * v, p.z + (q.z - p.z) * v);
      uv.push(t * 1.6, v);
      if (i < nu && j < nv) {
        const k = i * (nv + 1) + j;
        index.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const floorEdge = (t: number, side: number) => new THREE.Vector3(halfBeam(t) * 0.74 * side, FLOOR_Y + 0.3 * t ** 6, along(t) + 0.12 * t);

function tube(points: THREE.Vector3[], radius: number, segments = 48): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 10);
}

/** First-person wooden bow, drawn in the overlay canvas whose camera sits at the origin. */
export function BoatBow({ skin }: { skin: BoatSkin }) {
  const ref = useRef<THREE.Group>(null);

  const kit = useMemo(() => {
    const steps = Array.from({ length: 30 }, (_, i) => i / 29);
    const rope = (r: number, y: number, tube = 0.028) => new THREE.TorusGeometry(r, tube, 8, 36).rotateX(Math.PI / 2).translate(0, y, 0);
    const deck = woodTexture(skin.deck, 7, `deck-${skin.id}`);
    const hull = woodTexture([skin.hull[0], skin.deck[1], skin.deck[2], skin.hull[0]], 5, `hull-${skin.id}`);
    const floorTexture = deck.clone();
    floorTexture.rotation = 0;
    floorTexture.repeat.set(1, 1.6);
    return {
      textures: [deck, hull, floorTexture],
      geometries: {
        port: loft(t => gunwale(t, -1), t => floorEdge(t, -1), 0, 1, 0.05),
        starboard: loft(t => gunwale(t, 1), t => floorEdge(t, 1), 0, 1, 0.05),
        floor: loft(t => floorEdge(t, -1), t => floorEdge(t, 1)),
        foredeck: loft(t => gunwale(t, -1).add(new THREE.Vector3(0, -0.02, 0)), t => gunwale(t, 1).add(new THREE.Vector3(0, -0.02, 0)), 0.79, 1),
        rail: tube([...steps.map(t => gunwale(t, -1)), ...steps.slice(0, -1).reverse().map(t => gunwale(t, 1))], 0.05, 120),
        strip: tube([...steps.map(t => gunwale(t, -1).add(new THREE.Vector3(0.05, -0.1, 0.02))), ...steps.slice(0, -1).reverse().map(t => gunwale(t, 1).add(new THREE.Vector3(-0.05, -0.1, 0.02)))], 0.018, 120),
        breast: new THREE.TubeGeometry(new THREE.LineCurve3(gunwale(0.79, -1), gunwale(0.79, 1)), 1, 0.04, 8),
        ropes: [rope(0.19, 0.03), rope(0.15, 0.06), rope(0.19, 0.085), rope(0.14, 0.115), rope(0.17, 0.14)],
      },
    };
  }, [skin]);

  useEffect(() => () => {
    kit.textures.forEach(t => t.dispose());
    const { ropes, ...rest } = kit.geometries;
    [...ropes, ...Object.values(rest)].forEach(g => g.dispose());
  }, [kit]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = reducedMotion.matches ? 0 : clock.getElapsedTime();
    ref.current.position.y = Math.sin(t * 1.1) * 0.022;
    ref.current.rotation.set(Math.sin(t * 0.9) * 0.01, 0, Math.sin(t * 0.7) * 0.013);
  });

  const [deck, hull, floorTexture] = kit.textures;
  const { geometries: g } = kit;
  const varnish = <meshPhysicalMaterial color={skin.rail[1]} roughness={0.32} clearcoat={0.9} clearcoatRoughness={0.18} />;
  const brass = <meshStandardMaterial color="#d8a851" metalness={1} roughness={0.28} />;

  return (
    <group ref={ref}>
      {[g.port, g.starboard].map((side, i) => (
        <mesh key={i} geometry={side} castShadow receiveShadow>
          <meshStandardMaterial map={hull} bumpMap={hull} bumpScale={1.5} roughness={0.72} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh geometry={g.floor} receiveShadow>
        <meshStandardMaterial map={floorTexture} bumpMap={floorTexture} bumpScale={1.5} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={g.foredeck} castShadow receiveShadow>
        <meshPhysicalMaterial map={deck} roughness={0.4} clearcoat={0.5} clearcoatRoughness={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={g.rail} castShadow>{varnish}</mesh>
      <mesh geometry={g.strip}>{varnish}</mesh>
      <mesh geometry={g.breast} castShadow>{varnish}</mesh>

      {/* ribs */}
      {[0.3, 0.45, 0.6, 0.73].flatMap(t => [-1, 1].map(side => {
        const a = gunwale(t, side), b = floorEdge(t, side), mid = a.clone().add(b).multiplyScalar(0.5);
        return (
          <mesh key={`${t}${side}`} position={[mid.x * 0.985, mid.y, mid.z]} rotation={[0, 0, Math.atan2(b.x - a.x, a.y - b.y)]} castShadow receiveShadow>
            <boxGeometry args={[0.05, a.distanceTo(b), 0.07]} />
            <meshStandardMaterial color={skin.rail[2]} roughness={0.6} />
          </mesh>
        );
      }))}

      {/* mooring cleat and lantern on the foredeck */}
      <group position={[0, sheer(0.88) + 0.02, along(0.87)]}>
        <mesh position={[0, 0.03, 0]} castShadow><boxGeometry args={[0.05, 0.05, 0.1]} />{brass}</mesh>
        <mesh position={[0, 0.065, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.018, 0.2, 6, 12]} />{brass}</mesh>
      </group>
      {[-1, 1].map(side => {
        const p = gunwale(0.66, side);
        return (
          <group key={side} position={[p.x, p.y + 0.05, p.z]} rotation={[0, side * -0.35, 0]} scale={0.6}>
            <mesh castShadow><boxGeometry args={[0.07, 0.03, 0.16]} />{brass}</mesh>
            <mesh position={[0, 0.07, 0]} castShadow><torusGeometry args={[0.05, 0.013, 8, 18, Math.PI * 1.6]} />{brass}</mesh>
          </group>
        );
      })}

      {/* gear on the floor */}
      <group position={[-0.72, FLOOR_Y + 0.02, -1.75]}>
        {g.ropes.map((rope, i) => <mesh key={i} geometry={rope} castShadow receiveShadow><meshStandardMaterial color="#cfae78" roughness={0.95} /></mesh>)}
      </group>
      <group position={[-0.12, FLOOR_Y + 0.13, -2.15]} rotation={[0, 0.25, 0]}>
        <mesh castShadow receiveShadow><boxGeometry args={[0.46, 0.2, 0.24]} /><meshPhysicalMaterial color="#2c5f92" roughness={0.38} clearcoat={0.4} /></mesh>
        <mesh position={[0, 0.125, 0]} castShadow><boxGeometry args={[0.48, 0.06, 0.26]} /><meshPhysicalMaterial color="#4583bd" roughness={0.35} clearcoat={0.5} /></mesh>
        <mesh position={[0, 0.16, 0]} castShadow><torusGeometry args={[0.08, 0.012, 8, 18, Math.PI]} /><meshStandardMaterial color="#1b2c3d" /></mesh>
        {[-0.14, 0.14].map(x => <mesh key={x} position={[x, 0.09, 0.126]}><boxGeometry args={[0.045, 0.06, 0.02]} />{brass}</mesh>)}
      </group>
      <group position={[0.5, FLOOR_Y + 0.15, -2.0]}>
        <mesh castShadow receiveShadow><cylinderGeometry args={[0.17, 0.13, 0.28, 28, 1, true]} /><meshStandardMaterial color="#aab4bd" metalness={0.85} roughness={0.38} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.158, 28]} /><meshStandardMaterial color="#29424d" roughness={0.1} metalness={0.3} /></mesh>
        <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.17, 0.01, 8, 28]} /><meshStandardMaterial color="#d3dbe2" metalness={0.9} roughness={0.25} /></mesh>
      </group>
    </group>
  );
}
