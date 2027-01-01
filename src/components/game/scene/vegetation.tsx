import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, seeded, Theme } from './atmosphere';
import { addGrain } from './terrain';

export interface Placement {
  p: [number, number, number];
  s: number;
  /** Yaw in radians */
  r: number;
}

const wind = { value: 0 };

/* ═══════ Foliage textures, painted once ═══════ */
type Painter = (ctx: CanvasRenderingContext2D, rand: () => number) => void;
const textures = new Map<string, THREE.CanvasTexture>();

function paint(name: string, draw: Painter): THREE.CanvasTexture {
  const cached = textures.get(name);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, seeded(name));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textures.set(name, texture);
  return texture;
}

/** Near-white greens: the material colour does the tinting. */
const tone = (rand: () => number, low = 55) => `hsl(${70 + rand() * 30}, ${18 + rand() * 22}%, ${low + rand() * 38}%)`;

const paintLeaves: Painter = (ctx, rand) => {
  for (let i = 0; i < 230; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 108;
    ctx.save();
    ctx.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    ctx.rotate(rand() * 6.3);
    ctx.fillStyle = tone(rand, 42 + (i / 230) * 16);
    ctx.beginPath();
    ctx.ellipse(0, 0, 6 + rand() * 7, 3 + rand() * 3.5, 0, 0, 6.3);
    ctx.fill();
    ctx.restore();
  }
};

const paintNeedles: Painter = (ctx, rand) => {
  ctx.lineCap = 'round';
  // twigs fan out from the trunk end (bottom centre)
  for (let t = 0; t < 9; t++) {
    const spread = (t - 4) * 0.19, length = 235 - Math.abs(t - 4) * 24;
    for (let k = 0; k < 42; k++) {
      const d = (k / 42) * length;
      const x = 128 + Math.sin(spread) * d, y = 254 - Math.cos(spread) * d;
      for (const side of [-1, 1]) {
        const a = spread + side * (0.75 + rand() * 0.3), l = 16 + rand() * 9;
        ctx.strokeStyle = tone(rand, 38 + (d / 235) * 24);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
        ctx.stroke();
      }
    }
  }
};

const paintFrond: Painter = (ctx, rand) => {
  ctx.lineCap = 'round';
  for (let k = 0; k < 64; k++) {
    const y = 250 - k * 3.85, w = 118 * Math.sin(Math.min(1, (k + 6) / 24) * 1.57) * (1 - Math.max(0, k - 42) / 30);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = tone(rand, 50);
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * w * 0.6, y - 16, 128 + side * w, y - 12 + rand() * 12);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#d8cf9a';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 8); ctx.stroke();
};

const blades = (count: number, width: number, heads: boolean): Painter => (ctx, rand) => {
  for (let i = 0; i < count; i++) {
    const x = 30 + rand() * 196, lean = (rand() - 0.5) * 90, h = 130 + rand() * 115;
    ctx.fillStyle = tone(rand, 46);
    ctx.beginPath();
    ctx.moveTo(x - width, 256);
    ctx.quadraticCurveTo(x + lean * 0.2, 256 - h * 0.6, x + lean, 256 - h);
    ctx.quadraticCurveTo(x + lean * 0.2 + width, 256 - h * 0.55, x + width, 256);
    ctx.fill();
    if (heads && i % 4 === 0) {
      ctx.fillStyle = '#8a5a34';
      ctx.beginPath();
      ctx.ellipse(x + lean * 0.9, 256 - h * 0.93, 5, 21, lean * 0.004, 0, 6.3);
      ctx.fill();
    }
  }
};

/* ═══════ Materials ═══════ */
function foliageMaterial(map: THREE.Texture, color: THREE.ColorRepresentation, sway: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = shader => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
        float bendBy = position.y * ${sway.toFixed(3)};
        transformed.x += (sin(uWind * 1.1 + phase) + sin(uWind * 2.7 + phase * 2.0 + position.z * 2.0) * 0.35) * bendBy;
        transformed.z += cos(uWind * 0.9 + phase + position.x) * bendBy * 0.6;`);
    // Cards carry the crown's normal; flipping it on back faces would speckle the shading.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // leaves facing a low sun would otherwise glare white
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= 0.06;
        reflectedLight.indirectSpecular *= 0.3;
        reflectedLight.indirectDiffuse *= 1.35;`);
  };
  m.customProgramCacheKey = () => `foliage-${sway}`;
  return m;
}

/* ═══════ Geometry ═══════ */
/** Point every normal away from `centre`, so a cloud of flat cards shades like a volume. */
function puff(g: THREE.BufferGeometry, centre: THREE.Vector3, lift = 0.25): THREE.BufferGeometry {
  const pos = g.attributes.position, n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i).sub(centre).normalize();
    n.y += lift;
    n.normalize();
    g.attributes.normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

function crown(clumps: [number, number, number, number][], cards: number, size: number, seed: string): THREE.BufferGeometry {
  const rand = seeded(seed);
  const middle = new THREE.Vector3(0, clumps.reduce((y, c) => y + c[1], 0) / clumps.length - 0.4, 0);
  return mergeGeometries(clumps.flatMap(([cx, cy, cz, r]) => Array.from({ length: cards }, () => {
    const a = rand() * 6.283, up = rand() * 2 - 0.85, h = Math.sqrt(Math.max(0, 1 - Math.min(1, up * up)));
    const s = size * (0.75 + rand() * 0.5);
    const g = new THREE.PlaneGeometry(s, s);
    g.rotateZ(rand() * 6.3).rotateX((rand() - 0.5) * 1.8).rotateY(a + (rand() - 0.5));
    g.translate(cx + Math.cos(a) * h * r * 0.82, cy + up * r * 0.72, cz + Math.sin(a) * h * r * 0.82);
    return puff(g, middle);
  })));
}

function limb(points: [number, number, number][], r0: number, r1: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, 8, 1, 7);
  const pos = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 8) / 8;
    curve.getPointAt(t, c);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(r0 + (r1 - r0) * t).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const broadleafTrunk = () => mergeGeometries([
  limb([[0, -0.3, 0], [0.05, 0.8, 0], [-0.05, 1.7, 0.05], [0.05, 2.7, 0]], 0.2, 0.08),
  limb([[0, 1.3, 0], [0.45, 1.9, 0.1], [0.8, 2.6, 0.2]], 0.09, 0.03),
  limb([[0, 1.5, 0], [-0.4, 2.1, -0.2], [-0.7, 2.7, -0.3]], 0.08, 0.03),
]);

const broadleafCrown = () => crown(
  [[0, 3.3, 0, 1.15], [0.85, 2.75, 0.3, 0.85], [-0.8, 2.85, -0.3, 0.9], [0.1, 2.7, -0.85, 0.8], [-0.1, 2.65, 0.85, 0.8]], 24, 0.85, 'broadleaf');

function pineCrown(): THREE.BufferGeometry {
  const rand = seeded('pine');
  const cards: THREE.BufferGeometry[] = [];
  for (let tier = 0; tier < 12; tier++) {
    const t = tier / 11, length = 1.75 * (1 - t) ** 0.85 + 0.28, count = 8 - Math.floor(t * 3);
    for (let i = 0; i < count; i++) {
      const g = new THREE.PlaneGeometry(length * 0.85, length, 1, 2).translate(0, length / 2, 0);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.setZ(k, -((pos.getY(k) / length) ** 2) * length * 0.22);
      g.rotateX(Math.PI / 2 + 0.12 + rand() * 0.16 - t * 0.5);
      g.rotateY((i / count) * 6.283 + tier * 0.7 + rand() * 0.3);
      g.translate(0, 0.9 + t * 4.3, 0);
      cards.push(puff(g, new THREE.Vector3(0, 0.3 + t * 4.3, 0), 0.35));
    }
  }
  return mergeGeometries(cards);
}

const pineTrunk = () => limb([[0, -0.3, 0], [0, 1.6, 0], [0, 3.4, 0], [0, 5.3, 0]], 0.15, 0.02);

const PALM_TOP: [number, number, number] = [0.75, 5, 0.2];
const palmTrunk = () => mergeGeometries([
  limb([[0, -0.3, 0], [0.12, 1.5, 0], [0.38, 3.3, 0.08], PALM_TOP], 0.2, 0.1),
  ...[0, 2.1, 4.2].map(a => new THREE.SphereGeometry(0.13, 8, 6).translate(PALM_TOP[0] + Math.cos(a) * 0.17, PALM_TOP[1] - 0.14, PALM_TOP[2] + Math.sin(a) * 0.17)),
]);

function palmCrown(): THREE.BufferGeometry {
  const rand = seeded('palm');
  return mergeGeometries(Array.from({ length: 15 }, (_, i) => {
    const length = 2.3 + rand() * 0.7, rise = i % 3 === 0 ? 0.95 : 0.5 + rand() * 0.2;
    const g = new THREE.PlaneGeometry(1.05, length, 2, 7).translate(0, length / 2, 0);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const d = pos.getY(k), x = pos.getX(k);
      // out along +z, arching up and then drooping; the leaflets hang off the midrib
      pos.setXYZ(k, x, d * rise - d * d * 0.34 - Math.abs(x) * 0.35, d * 0.86);
    }
    g.computeVertexNormals();
    g.rotateY((i / 15) * 6.283 * 2.4 + rand() * 0.3).translate(...PALM_TOP);
    return puff(g, new THREE.Vector3(PALM_TOP[0], PALM_TOP[1] - 1.6, PALM_TOP[2]), 0.3);
  }));
}

function tuft(width: number, height: number): THREE.BufferGeometry {
  return mergeGeometries([0, 1.05, 2.1].map(a => {
    const g = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0).rotateY(a);
    for (let i = 0; i < 4; i++) g.attributes.normal.setXYZ(i, 0, 1, 0);
    return g;
  }));
}

function boulder(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.6, 4);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 0.62 + fbm(v.x * 2.2 + v.y * 1.7 + 4, v.z * 2.2 - v.y * 1.3 + 9) * 0.75;
    pos.setXYZ(i, v.x * k * 1.15, v.y * k * 0.85, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/* ═══════ Instancing ═══════ */
function Instances({ geometry, material, items, tint = 0.18, shadow = true }: {
  geometry: THREE.BufferGeometry; material: THREE.Material; items: Placement[]; tint?: number; shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(...it.p);
      o.rotation.set(0, it.r, 0);
      o.scale.setScalar(it.s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const k = Math.sin(it.r * 57.3 + i) * tint;
      mesh.setColorAt(i, c.setRGB(1 + k * 0.9, 1 + k * 0.5, 1 - k * 0.3));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, tint]);
  if (items.length === 0) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geometry, material, items.length]} castShadow={shadow} receiveShadow />;
}

export interface Planting {
  broadleaf?: Placement[];
  pines?: Placement[];
  palms?: Placement[];
  bushes?: Placement[];
  grass?: Placement[];
  reeds?: Placement[];
  rocks?: Placement[];
}

export function Vegetation({ theme, plants }: { theme: Theme; plants: Planting }) {
  const kit = useMemo(() => {
    const leaf = new THREE.Color(theme.leaf);
    const bark = new THREE.MeshStandardMaterial({ color: theme.glow > 0.8 ? '#2a211d' : '#6b523b', roughness: 0.95 });
    const rock = new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 0.9 });
    addGrain(bark, 6, 0.9);
    addGrain(rock, 3, 0.9);
    const pineLeaf = theme.snow ? new THREE.Color('#dbe9ee') : leaf.clone().lerp(new THREE.Color('#2f5a3a'), 0.6);
    const geometries = {
      broadleafTrunk: broadleafTrunk(), broadleafCrown: broadleafCrown(), pineTrunk: pineTrunk(), pineCrown: pineCrown(),
      palmTrunk: palmTrunk(), palmCrown: palmCrown(), grass: tuft(0.75, 0.5), reeds: tuft(0.8, 1.5), boulder: boulder(),
      bush: crown([[0, 0.35, 0, 0.55], [0.45, 0.25, 0.1, 0.42], [-0.4, 0.28, -0.1, 0.45]], 14, 0.55, 'bush'),
    };
    const materials = {
      bark, rock,
      leaves: foliageMaterial(paint('leaves', paintLeaves), leaf, 0.012),
      bush: foliageMaterial(paint('leaves', paintLeaves), leaf.clone().multiplyScalar(0.8), 0.02),
      needles: foliageMaterial(paint('needles', paintNeedles), pineLeaf, 0.006),
      fronds: foliageMaterial(paint('fronds', paintFrond), leaf.clone().lerp(new THREE.Color('#8fae3c'), 0.25), 0.014),
      grass: foliageMaterial(paint('grass', blades(46, 3.5, false)), new THREE.Color(theme.grass).multiplyScalar(1.5), 0.12),
      reeds: foliageMaterial(paint('reeds', blades(30, 3.2, true)), theme.snow ? '#c9c3a4' : '#9a9a4a', 0.06),
    };
    return { geometries, materials };
  }, [theme]);

  useEffect(() => () => {
    Object.values(kit.geometries).forEach(g => g.dispose());
    Object.values(kit.materials).forEach(m => m.dispose());
  }, [kit]);

  useFrame(({ clock }) => { wind.value = clock.getElapsedTime(); });

  const { geometries: g, materials: m } = kit;
  const { broadleaf = [], pines = [], palms = [], bushes = [], grass = [], reeds = [], rocks = [] } = plants;
  return (
    <group>
      <Instances geometry={g.broadleafTrunk} material={m.bark} items={broadleaf} />
      <Instances geometry={g.broadleafCrown} material={m.leaves} items={broadleaf} tint={0.28} />
      <Instances geometry={g.pineTrunk} material={m.bark} items={pines} />
      <Instances geometry={g.pineCrown} material={m.needles} items={pines} />
      <Instances geometry={g.palmTrunk} material={m.bark} items={palms} />
      <Instances geometry={g.palmCrown} material={m.fronds} items={palms} />
      <Instances geometry={g.bush} material={m.bush} items={bushes} />
      <Instances geometry={g.grass} material={m.grass} items={grass} shadow={false} />
      <Instances geometry={g.reeds} material={m.reeds} items={reeds} shadow={false} />
      <Instances geometry={g.boulder} material={m.rock} items={rocks} tint={0.08} />
    </group>
  );
}
