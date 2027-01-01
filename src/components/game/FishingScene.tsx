import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { BOAT_SKINS, FishingLocation, LocationType, ROD_SKINS, RodSkin } from '@/game/types';
import OceanScene from './scene/OceanScene';
import RiverScene from './scene/RiverScene';
import LakeScene from './scene/LakeScene';
import { WeatherSystem } from './scene/WeatherSystem';
import { SkyLight } from './scene/SkyDome';
import { Water } from './scene/Water';
import { BoatBow } from './scene/BoatBow';
import { FishingLine, Floating, poseRod } from './scene/props';
import { depthTexture, lakeHeight, riverHeight } from './scene/terrain';
import { getAtmosphere, SUN_DIR, waveUniform, type WeatherType } from './scene/atmosphere';

/* ═══════ BOBBER (realistic slip bobber) ═══════ */
function FishingBobber({ position, waves, biting }: { position: [number, number, number]; waves: THREE.Vector4[]; biting: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    // a hooked fish drags it under in short tugs
    ref.current.position.y = biting ? -0.16 - Math.abs(Math.sin(t * 7)) * 0.16 : Math.sin(t * 2.7) * 0.02;
    ref.current.rotation.z = Math.sin(t * 1.1) * 0.08 + (biting ? Math.sin(t * 11) * 0.22 : 0);
  });
  return (
    <Floating x={position[0]} z={position[2]} waves={waves}>
    <group ref={ref} scale={1.7}>
      {/* Submerged lead weight */}
      <mesh position={[0, -0.45, 0]}>
        <sphereGeometry args={[0.02, 8, 8]} />
        <meshStandardMaterial color="#555555" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Line below bobber */}
      <mesh position={[0, -0.25, 0]}>
        <cylinderGeometry args={[0.003, 0.003, 0.45]} />
        <meshStandardMaterial color="#cccccc" transparent opacity={0.4} />
      </mesh>
      {/* Lower body — white (submerged portion) */}
      <mesh position={[0, -0.02, 0]}>
        <cylinderGeometry args={[0.06, 0.09, 0.12, 16]} />
        <meshPhysicalMaterial color="#f0f0f0" roughness={0.25} clearcoat={0.6} clearcoatRoughness={0.15} />
      </mesh>
      {/* Main body — red egg shape */}
      <mesh position={[0, 0.1, 0]}>
        <sphereGeometry args={[0.11, 20, 20]} />
        <meshPhysicalMaterial color="#cc2020" roughness={0.2} clearcoat={0.8} clearcoatRoughness={0.1} metalness={0.05} />
      </mesh>
      {/* Red/white dividing band */}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.095, 0.006, 8, 20]} />
        <meshStandardMaterial color="#222222" roughness={0.5} />
      </mesh>
      {/* Top taper — red narrowing */}
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.025, 0.08, 0.1, 14]} />
        <meshPhysicalMaterial color="#cc2020" roughness={0.2} clearcoat={0.7} />
      </mesh>
      {/* Antenna stem — thin yellow */}
      <mesh position={[0, 0.35, 0]}>
        <cylinderGeometry args={[0.008, 0.012, 0.22, 8]} />
        <meshPhysicalMaterial color="#ffcc00" roughness={0.3} clearcoat={0.5} />
      </mesh>
      {/* Antenna tip — bright orange ball */}
      <mesh position={[0, 0.47, 0]}>
        <sphereGeometry args={[0.018, 10, 10]} />
        <meshPhysicalMaterial color="#ff6600" roughness={0.15} clearcoat={0.9} emissive="#ff4400" emissiveIntensity={0.15} />
      </mesh>
      {/* Line clip at top */}
      <mesh position={[0, 0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.015, 0.004, 6, 10]} />
        <meshStandardMaterial color="#888888" metalness={0.9} roughness={0.1} />
      </mesh>
    </group>
    </Floating>
  );
}

/* ═══════ FISHING ROD (follows camera) ═══════ */
function FishingRod({ skin }: { skin: RodSkin }) {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();

  useFrame(({ clock }) => {
    if (ref.current) poseRod(ref.current, camera, clock.getElapsedTime());
  });

  const emissiveColor = skin.emissive || '#000000';
  const emissiveIntensity = skin.emissive ? 0.15 : 0;

  return (
    <group ref={ref}>
      {/* Cork grip - textured with multiple segments */}
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={`cork-${i}`} position={[0, 0, 0.05 + i * 0.05]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.024 + Math.sin(i * 0.8) * 0.003, 0.024 + Math.sin((i + 1) * 0.8) * 0.003, 0.05, 12]} />
          <meshStandardMaterial color={i % 2 === 0 ? skin.gripColor : skin.gripColor} roughness={0.95} />
        </mesh>
      ))}
      {/* Cork grip rings (decorative bands) */}
      {[0.05, 0.15, 0.25, 0.35, 0.5, 0.6].map((z, i) => (
        <mesh key={`ring-${i}`} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.026, 0.003, 8, 16]} />
          <meshStandardMaterial color={skin.accentColor} metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
      {/* Fore grip */}
      <mesh position={[0, 0, -0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.024, 0.15, 12]} />
        <meshStandardMaterial color={skin.gripColor} roughness={0.85} />
      </mesh>
      {/* Reel seat */}
      <mesh position={[0, 0, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.028, 0.028, 0.08, 12]} />
        <meshStandardMaterial color={skin.reelColor} metalness={0.85} roughness={0.15} />
      </mesh>
      {/* Reel seat locking rings */}
      <mesh position={[0, 0, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.029, 0.004, 8, 16]} />
        <meshStandardMaterial color={skin.accentColor} metalness={0.9} roughness={0.1} />
      </mesh>
      <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.029, 0.004, 8, 16]} />
        <meshStandardMaterial color={skin.accentColor} metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Spinning reel body */}
      <group position={[0, -0.055, 0.08]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.038, 0.042, 0.05, 16]} />
          <meshStandardMaterial color={skin.reelColor} metalness={0.9} roughness={0.1} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.03, 0, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.02, 16]} />
          <meshStandardMaterial color={skin.accentColor} metalness={0.95} roughness={0.05} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.04, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.036, 0.005, 16]} />
          <meshStandardMaterial color={skin.accentColor} metalness={0.9} roughness={0.1} />
        </mesh>
        <mesh position={[0.04, 0.02, 0]} rotation={[0.3, 0, 0.5]}>
          <cylinderGeometry args={[0.003, 0.003, 0.07, 6]} />
          <meshStandardMaterial color={skin.accentColor} metalness={0.95} roughness={0.05} />
        </mesh>
        <mesh position={[-0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.004, 0.004, 0.06, 8]} />
          <meshStandardMaterial color={skin.reelColor} metalness={0.8} roughness={0.2} />
        </mesh>
        <mesh position={[-0.07, 0, 0]}>
          <capsuleGeometry args={[0.01, 0.02, 8, 8]} />
          <meshStandardMaterial color={skin.gripColor} roughness={0.6} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.05, 0, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 0.008, 12]} />
          <meshStandardMaterial color={skin.reelColor} metalness={0.7} roughness={0.3} />
        </mesh>
      </group>
      {/* Rod blank sections */}
      <mesh position={[0, 0, -0.45]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.016, 0.021, 0.85, 10]} />
        <meshStandardMaterial color={skin.rodColor} roughness={0.3} metalness={skin.metalness} emissive={emissiveColor} emissiveIntensity={emissiveIntensity} />
      </mesh>
      <mesh position={[0, 0, -1.15]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.01, 0.016, 0.85, 10]} />
        <meshStandardMaterial color={skin.rodColor} roughness={0.3} metalness={skin.metalness} emissive={emissiveColor} emissiveIntensity={emissiveIntensity} />
      </mesh>
      <mesh position={[0, 0, -1.8]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.006, 0.01, 0.75, 8]} />
        <meshStandardMaterial color={skin.rodColor} roughness={0.25} metalness={skin.metalness} emissive={emissiveColor} emissiveIntensity={emissiveIntensity * 1.2} />
      </mesh>
      <mesh position={[0, 0, -2.3]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.002, 0.006, 0.5, 6]} />
        <meshStandardMaterial color={skin.rodColor} roughness={0.2} metalness={skin.metalness} emissive={emissiveColor} emissiveIntensity={emissiveIntensity * 1.5} />
      </mesh>
      {/* Line guides */}
      {[
        { z: -0.15, r: 0.012, h: 0.025 },
        { z: -0.5, r: 0.011, h: 0.022 },
        { z: -0.85, r: 0.010, h: 0.020 },
        { z: -1.2, r: 0.008, h: 0.017 },
        { z: -1.55, r: 0.007, h: 0.015 },
        { z: -1.85, r: 0.006, h: 0.012 },
        { z: -2.1, r: 0.005, h: 0.010 },
      ].map(({ z, r, h }, i) => (
        <group key={`guide-${i}`} position={[0, 0, z]}>
          <mesh position={[0, h, 0]}>
            <torusGeometry args={[r, 0.0015, 8, 12]} />
            <meshStandardMaterial color={skin.accentColor} metalness={0.9} roughness={0.1} />
          </mesh>
          <mesh position={[0, h * 0.5, 0]}>
            <cylinderGeometry args={[0.002, 0.002, h, 4]} />
            <meshStandardMaterial color={skin.accentColor} metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      ))}
      {/* Tip-top guide */}
      <mesh position={[0, 0.008, -2.55]}>
        <torusGeometry args={[0.004, 0.0015, 6, 10]} />
        <meshStandardMaterial color={skin.accentColor} metalness={0.95} roughness={0.05} />
      </mesh>
      {/* Thread wraps */}
      {[-0.15, -0.5, -0.85, -1.2, -1.55, -1.85, -2.1].map((z, i) => (
        <mesh key={`wrap-${i}`} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018 - i * 0.002, 0.018 - i * 0.002, 0.015, 10]} />
          <meshStandardMaterial color={skin.accentColor} roughness={0.5} metalness={0.1} emissive={emissiveColor} emissiveIntensity={emissiveIntensity * 0.5} />
        </mesh>
      ))}
      {/* Unique skin charm — dangles from grip area */}
      <SkinCharm skin={skin} />
    </group>
  );
}

/* ═══════ UNIQUE CHARM PER SKIN ═══════ */
function SkinCharm({ skin }: { skin: RodSkin }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.z = Math.sin(t * 2) * 0.25;
    ref.current.rotation.y = Math.sin(t * 1.3) * 0.3;
  });

  // Each skin has a distinctive 3D ornament hanging from the rod butt
  const renderOrnament = () => {
    switch (skin.id) {
      case 'shark':
        // Shark tooth
        return (
          <mesh rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.018, 0.05, 4]} />
            <meshStandardMaterial color="#f5f5f0" roughness={0.4} metalness={0.2} />
          </mesh>
        );
      case 'fish':
        // Small fish-shaped lure
        return (
          <group>
            <mesh>
              <sphereGeometry args={[0.022, 12, 8]} />
              <meshPhysicalMaterial color={skin.accentColor} metalness={0.7} roughness={0.2} clearcoat={0.8} />
            </mesh>
            <mesh position={[0, 0, 0.025]}>
              <coneGeometry args={[0.018, 0.03, 6]} />
              <meshStandardMaterial color={skin.rodColor} metalness={0.5} roughness={0.3} />
            </mesh>
            <mesh position={[0.012, 0.005, -0.01]}>
              <sphereGeometry args={[0.004, 6, 6]} />
              <meshStandardMaterial color="#ffffff" emissive="#000000" />
            </mesh>
          </group>
        );
      case 'octopus':
        // Octopus head with little tentacles
        return (
          <group>
            <mesh>
              <sphereGeometry args={[0.025, 12, 12]} />
              <meshPhysicalMaterial color={skin.color} roughness={0.3} clearcoat={0.6} />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map(i => {
              const a = (i / 6) * Math.PI * 2;
              return (
                <mesh key={i} position={[Math.cos(a) * 0.018, -0.015, Math.sin(a) * 0.018]} rotation={[0.4, 0, 0]}>
                  <cylinderGeometry args={[0.003, 0.001, 0.03, 6]} />
                  <meshStandardMaterial color={skin.color} roughness={0.4} />
                </mesh>
              );
            })}
          </group>
        );
      case 'dragon':
        // Dragon claw / spiked horn
        return (
          <group>
            <mesh rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.014, 0.06, 6]} />
              <meshPhysicalMaterial color={skin.accentColor} metalness={0.7} roughness={0.2} emissive={skin.emissive} emissiveIntensity={0.4} />
            </mesh>
            <mesh position={[0, -0.01, 0]}>
              <torusGeometry args={[0.018, 0.004, 8, 12]} />
              <meshStandardMaterial color={skin.rodColor} metalness={0.8} roughness={0.2} emissive={skin.emissive} emissiveIntensity={0.3} />
            </mesh>
          </group>
        );
      case 'phoenix':
        // Flame-shaped charm with glow
        return (
          <group>
            <mesh>
              <coneGeometry args={[0.02, 0.05, 8]} />
              <meshPhysicalMaterial color={skin.accentColor} emissive={skin.emissive} emissiveIntensity={0.8} roughness={0.3} />
            </mesh>
            <pointLight color={skin.emissive || '#ff6600'} intensity={0.4} distance={0.5} />
          </group>
        );
      case 'kraken':
        // Tentacle with suction cups + glow
        return (
          <group>
            <mesh rotation={[0.3, 0, 0]}>
              <cylinderGeometry args={[0.012, 0.005, 0.06, 8]} />
              <meshPhysicalMaterial color={skin.accentColor} emissive={skin.emissive} emissiveIntensity={0.5} roughness={0.4} />
            </mesh>
            {[0, 1, 2].map(i => (
              <mesh key={i} position={[0, -0.015 - i * 0.015, 0.005 + i * 0.005]}>
                <sphereGeometry args={[0.004, 6, 6]} />
                <meshStandardMaterial color="#ffffff" />
              </mesh>
            ))}
          </group>
        );
      case 'gold':
        // Gold coin medallion
        return (
          <group>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.022, 0.022, 0.005, 24]} />
              <meshPhysicalMaterial color={skin.color} metalness={1} roughness={0.05} clearcoat={1} emissive={skin.emissive} emissiveIntensity={0.3} />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0, 0.003]}>
              <torusGeometry args={[0.016, 0.002, 8, 24]} />
              <meshStandardMaterial color="#fff8b0" metalness={1} roughness={0.1} />
            </mesh>
          </group>
        );
      case 'diamond':
        // Diamond gem
        return (
          <group>
            <mesh rotation={[Math.PI, 0, 0]}>
              <octahedronGeometry args={[0.025, 0]} />
              <meshPhysicalMaterial color={skin.color} metalness={0.2} roughness={0.05} clearcoat={1} clearcoatRoughness={0} transmission={0.6} thickness={0.5} ior={2.4} emissive={skin.emissive} emissiveIntensity={0.2} />
            </mesh>
            <pointLight color={skin.emissive || '#00ccff'} intensity={0.3} distance={0.4} />
          </group>
        );
      default:
        // Default: simple wooden bobber charm
        return (
          <mesh>
            <sphereGeometry args={[0.018, 10, 10]} />
            <meshStandardMaterial color="#cc2020" roughness={0.4} />
          </mesh>
        );
    }
  };

  return (
    <group position={[0, -0.04, 0.7]}>
      {/* Hanging cord */}
      <mesh position={[0, -0.025, 0]}>
        <cylinderGeometry args={[0.0015, 0.0015, 0.05, 4]} />
        <meshStandardMaterial color={skin.accentColor} roughness={0.7} />
      </mesh>
      {/* Small clip ring */}
      <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.005, 0.0015, 6, 10]} />
        <meshStandardMaterial color={skin.accentColor} metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Animated ornament */}
      <group ref={ref} position={[0, -0.06, 0]}>
        {renderOrnament()}
      </group>
    </group>
  );
}

/** Trees and rocks do not move: draw their shadow map for the first frames, then keep it. */
function StaticShadows() {
  const gl = useThree(s => s.gl);
  const frames = useRef(0);
  useEffect(() => { gl.shadowMap.autoUpdate = false; }, [gl]);
  useFrame(() => { if (frames.current++ < 20) gl.shadowMap.needsUpdate = true; });
  return null;
}

/** A phone held upright sees a narrow strip at 55°. The scene and the rod overlay must share this, or the line leaves the rod tip. */
function FitFov() {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const portrait = useThree(s => s.size.width < s.size.height);
  useEffect(() => {
    camera.fov = portrait ? 70 : 55;
    camera.updateProjectionMatrix();
  }, [camera, portrait]);
  return null;
}

/* ═══════ SCENE CONFIGS ═══════ */
/** `swing`: how far the camera turns to each side. On rivers and lakes a full circle ends up inside the trees. */
const CAMERA: Record<LocationType, { position: [number, number, number]; target: [number, number, number]; minDist: number; maxDist: number; swing: number; maxPolar: number }> = {
  ocean: { position: [0, 4, 14], target: [0, -1, -12], minDist: 8, maxDist: 30, swing: Infinity, maxPolar: Math.PI / 2.2 },
  river: { position: [5, 3.6, 10], target: [0, -1, -5], minDist: 5, maxDist: 18, swing: 0.7, maxPolar: 1.31 },
  lake: { position: [0, 4.2, 14], target: [0, -1, -5], minDist: 7, maxDist: 21, swing: 0.8, maxPolar: 1.31 },
};

const CLICK_PLANE: Record<LocationType, [number, number]> = { ocean: [140, 140], river: [15, 100], lake: [34, 34] };

const DEPTH = {
  ocean: null,
  river: { height: riverHeight, size: 150 },
  lake: { height: lakeHeight, size: 64 },
};

interface Props {
  location: FishingLocation;
  weather: WeatherType;
  bobberVisible: boolean;
  bobberPosition: [number, number, number];
  /** A fish is on: the bobber dips and the line tightens */
  biting?: boolean;
  onWaterClick: (point: THREE.Vector3) => void;
}

export function FishingScene3D({ location, weather, bobberVisible, bobberPosition, biting = false, onWaterClick }: Props) {
  const { type } = location;
  const cam = CAMERA[type];
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, 1.75));
  const atmosphere = useMemo(() => getAtmosphere(location, weather), [location, weather]);
  const waves = useMemo(() => waveUniform(type, atmosphere.wave), [type, atmosphere.wave]);
  const depthMap = useMemo(() => {
    const d = DEPTH[type];
    return d ? { texture: depthTexture(d.height, d.size), size: d.size } : undefined;
  }, [type]);

  return (
    <Canvas
      camera={{ position: cam.position, fov: 55, far: 1000 }}
      style={{ position: 'absolute', inset: 0 }}
      dpr={dpr}
      shadows="percentage"
    >
      <FitFov />
      <PerformanceMonitor onDecline={() => setDpr(d => Math.max(0.65, d * 0.8))} />
      <Suspense fallback={null}>
        <SkyLight atmosphere={atmosphere} />
      </Suspense>
      <fogExp2 attach="fog" args={[atmosphere.horizon, atmosphere.fog]} />

      <directionalLight
        position={SUN_DIR.clone().multiplyScalar(60)}
        intensity={atmosphere.sun}
        color={atmosphere.sunColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.06}
        shadow-camera-far={130}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={34}
        shadow-camera-bottom={-34}
      />

      <StaticShadows />
      {type === 'ocean' && <OceanScene atmosphere={atmosphere} waves={waves} />}
      {type === 'river' && <RiverScene atmosphere={atmosphere} />}
      {type === 'lake' && <LakeScene atmosphere={atmosphere} />}
      <Water type={type} atmosphere={atmosphere} waves={waves} depthMap={depthMap} bobber={bobberVisible ? bobberPosition : null} />
      <WeatherSystem weather={weather} mist={atmosphere.horizon} calmWater={type !== 'ocean'} />

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.3, 0]}
        onClick={(e) => {
          e.stopPropagation();
          // `delta` is how far the finger moved: a drag turns the camera, only a tap casts
          if (e.delta < 10) onWaterClick(e.point);
        }}
      >
        <planeGeometry args={CLICK_PLANE[type]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>

      {bobberVisible && (
        <>
          <FishingBobber position={bobberPosition} waves={waves} biting={biting} />
          <FishingLine target={bobberPosition} waves={waves} taut={biting} />
        </>
      )}

      <OrbitControls
        maxPolarAngle={cam.maxPolar}
        minAzimuthAngle={-cam.swing}
        maxAzimuthAngle={cam.swing}
        minPolarAngle={Math.PI / 7}
        enablePan={false}
        minDistance={cam.minDist}
        maxDistance={cam.maxDist}
        target={cam.target}
      />
    </Canvas>
  );
}

/* ═══════ FIRST-PERSON CANVAS — the boat and rod, drawn above the scene ═══════ */
export function RodOverlayCanvas({ activeSkin, boatSkin, location, weather }: {
  activeSkin?: string;
  /** Omit when fishing from the shore */
  boatSkin?: string;
  location: FishingLocation;
  weather: WeatherType;
}) {
  const skin = ROD_SKINS.find(s => s.id === activeSkin) || ROD_SKINS[0];
  const boat = BOAT_SKINS.find(s => s.id === boatSkin) || BOAT_SKINS[0];
  const atmosphere = useMemo(() => getAtmosphere(location, weather), [location, weather]);
  return (
    <Canvas
      camera={{ position: [0, 0, 0.01], fov: 55, near: 0.05, far: 1000 }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      gl={{ alpha: true, antialias: true }}
      dpr={[1, 1.5]}
      shadows={boatSkin ? 'percentage' : false}
    >
      <FitFov />
      <Suspense fallback={null}>
        <SkyLight atmosphere={atmosphere} visible={false} />
      </Suspense>
      <directionalLight
        position={[2.4, 3, -3.2]}
        intensity={atmosphere.sun * 0.9}
        color={atmosphere.sunColor}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.001}
        shadow-normalBias={0.02}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
      />
      {/* fill from behind the player, so gear facing them never goes black */}
      <directionalLight position={[-1, 2, 3]} intensity={0.55 + atmosphere.sun * 0.2} color="#dbe9ff" />
      {boatSkin && <BoatBow skin={boat} />}
      <FishingRod skin={skin} />
    </Canvas>
  );
}
