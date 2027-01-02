import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { WATER_Y } from './atmosphere';
import type { Placement } from './vegetation';

/** Notched pads lying on the surface, with a few pink flowers. */
export function LilyPads({ items }: { items: Placement[] }) {
  const pads = useRef<THREE.InstancedMesh>(null);
  const flowers = useRef<THREE.InstancedMesh>(null);
  const flowering = useMemo(() => items.filter((_, i) => i % 6 === 0), [items]);

  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(it.p[0], WATER_Y + 0.075, it.p[2]);
      o.rotation.set(-Math.PI / 2, 0, it.r);
      o.scale.setScalar(it.s * 0.42);
      o.updateMatrix();
      pads.current?.setMatrixAt(i, o.matrix);
      pads.current?.setColorAt(i, c.setHSL(0.24 + Math.sin(it.r * 9) * 0.03, 0.5, 0.24 + Math.cos(it.r * 7) * 0.05));
    });
    flowering.forEach((it, i) => {
      o.position.set(it.p[0], WATER_Y + 0.13, it.p[2]);
      o.rotation.set(0, it.r, 0);
      o.scale.setScalar(it.s * 0.15);
      o.updateMatrix();
      flowers.current?.setMatrixAt(i, o.matrix);
    });
    [pads.current, flowers.current].forEach(m => {
      if (!m) return;
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    });
  }, [items, flowering]);

  if (items.length === 0) return null;
  return (
    <group>
      <instancedMesh ref={pads} args={[undefined, undefined, items.length]} receiveShadow>
        <circleGeometry args={[1, 22, 0.2, Math.PI * 2 - 0.4]} />
        <meshStandardMaterial roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={flowers} args={[undefined, undefined, flowering.length]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#f3a9c8" emissive="#b0406c" emissiveIntensity={0.25} roughness={0.6} flatShading />
      </instancedMesh>
    </group>
  );
}
