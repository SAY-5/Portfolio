import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { projects } from '../../data/projects';
import { categoryBuckets } from '../../data/stats';
import { buildCells, CELL, COLS, GAP, ROWS, type ClusterCell } from '../../lib/cluster';
import {
  blendPoses,
  buildMark,
  buildRing,
  buildRows,
  buildSkyline,
  buildSlab,
  buildTowers,
  CAMERA_TALL,
  CAMERA_WIDE,
  easeInOut,
  FORMATIONS,
  hash01,
  lerpCamera,
  STRIDE,
  type FormationKey,
  type RowsLayout,
} from '../../lib/formations';
import { blendPhase, sceneBlend } from '../../lib/scrollTimeline';
import { sceneStore } from '../../lib/sceneStore';
import { isScrollLocked, subscribeScrollLock } from '../../lib/smoothScroll';
import ErrorBoundary from '../ErrorBoundary';

type Props = {
  // Element that receives pointer events for the scene (the page root).
  eventSource: RefObject<HTMLElement | null>;
  // Called when the hovered block changes, with where the pointer was.
  onHover?: (cell: ClusterCell | null, clientX: number, clientY: number) => void;
  onSelect?: (name: string) => void;
  onReady?: () => void;
  onFail?: () => void;
};

const CELLS = buildCells(projects);
const ROW_ORDER = categoryBuckets.map((b) => b.label);
const NAME_INDEX = new Map(CELLS.map((c, i) => [c.name, i]));

const BG = '#0b0c0a';
const LIME = new THREE.Color('#cdf53a');
const LIME_SOFT = new THREE.Color('#e6ff7a');
const GRAPHITE = new THREE.Color('#1e221e');
const GRAPHITE_LIT = new THREE.Color('#3a4a1e');
const CAP_DARK = new THREE.Color('#343a31');
const CAP_HOVER = new THREE.Color('#f4f7e8');
const WIRE = new THREE.Color('#77805f');
const CAP_H = 0.026;

type SceneData = {
  poses: Record<FormationKey, Float32Array>;
  rows: RowsLayout;
  stagger: Float32Array;
  current: Float32Array;
  lift: Float32Array;
  phase: number;
  started: boolean;
  px: number;
  py: number;
  // 0 to 1 as the blocks rise from the floor on entry, and each block's delay.
  intro: number;
  introDelay: Float32Array;
  // How strongly the blocks answer the pointer right now (0 when it is away).
  field: number;
  // Top centre and up axis of every block this frame, for the pulses.
  tops: Float32Array;
  ups: Float32Array;
  pulses: Pulse[];
};

// A spark that hops from one selected project's block to another.
type Pulse = { from: number; to: number; t: number; seconds: number; hops: number };

const LIT = CELLS.flatMap((c, i) => (c.lit ? [i] : []));
const PULSE_COUNT = LIT.length > 1 ? 16 : 0;
// Reach of the pointer's pull on the blocks, in world units.
const FIELD_RADIUS = 1.35;

function nextStop(k: number, hops: number, not: number): number {
  const pick = LIT[Math.floor(hash01(k * 31 + hops, 5) * LIT.length) % LIT.length];
  return pick === not ? LIT[(LIT.indexOf(pick) + 1) % LIT.length] : pick;
}

function buildData(): SceneData {
  const grid = { cols: COLS, rows: ROWS, cell: CELL, gap: GAP };
  const rows = buildRows(CELLS, ROW_ORDER, { step: 0.44, pitch: 1.7 });
  const n = CELLS.length;
  return {
    poses: {
      slab: buildSlab(CELLS, grid),
      skyline: buildSkyline(CELLS, grid),
      towers: buildTowers(CELLS, grid),
      rows: rows.poses,
      ring: buildRing(CELLS, 0),
      mark: buildMark(CELLS),
    },
    rows,
    stagger: Float32Array.from({ length: n }, (_, i) => hash01(i, 7)),
    current: new Float32Array(n * STRIDE),
    lift: new Float32Array(n),
    phase: 0,
    started: false,
    px: 0,
    py: 0,
    intro: 0,
    // A ripple out from the middle of the slab.
    introDelay: Float32Array.from(CELLS, (c) => {
      const dx = (c.col - (COLS - 1) / 2) / COLS;
      const dz = (c.row - (ROWS - 1) / 2) / Math.max(1, ROWS);
      return Math.min(1, Math.hypot(dx, dz) * 1.5);
    }),
    field: 0,
    tops: new Float32Array(n * 3),
    ups: new Float32Array(n * 3),
    pulses: Array.from({ length: PULSE_COUNT }, (_, k) => {
      const from = LIT[k % LIT.length];
      return {
        from,
        to: nextStop(k, 0, from),
        t: hash01(k, 3),
        seconds: 1.2 + hash01(k, 9) * 1.6,
        hops: 0,
      };
    }),
  };
}

// True when the pointer is over open stage, not over text, links or panels.
function overOpenStage(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.dataset.sceneOpen !== undefined;
}

// x, y: where the pointer is, -1 to 1, recentred when it leaves the window (the
// camera leans on these). fx, fy: its last real position, which the blocks
// answer to while `inside` is true.
type Pointer = { x: number; y: number; fx: number; fy: number; inside: boolean };

type BlocksProps = Pick<Props, 'onHover' | 'onSelect' | 'onReady'> & {
  pointer: RefObject<Pointer>;
  // True when the bloom pass is on: additive layers then blend in linear light
  // and need far less opacity to read the same.
  glow: boolean;
  // False on touch screens, where there is no resting pointer to answer.
  field: boolean;
};

function Blocks({ onHover, onSelect, onReady, pointer, glow, field }: BlocksProps) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const beam = useRef<THREE.Mesh>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const grid = useRef<THREE.GridHelper>(null);
  const data = useRef<SceneData | null>(null);
  const hovered = useRef(-1);
  const hoverScroll = useRef(0);
  const announced = useRef(false);
  const scratch = useRef<{
    dummy: THREE.Object3D;
    color: THREE.Color;
    v: THREE.Vector3;
    w: THREE.Vector3;
    ndc: THREE.Vector2;
    caster: THREE.Raycaster;
    ray: THREE.Ray;
    inverse: THREE.Matrix4;
  } | null>(null);

  useEffect(() => {
    return () => {
      document.body.style.cursor = '';
    };
  }, []);

  useFrame((state, dt) => {
    const g = group.current;
    const b = body.current;
    const c = caps.current;
    if (!g || !b || !c) return;
    const d = data.current ?? (data.current = buildData());
    const s =
      scratch.current ??
      (scratch.current = {
        dummy: new THREE.Object3D(),
        color: new THREE.Color(),
        v: new THREE.Vector3(),
        w: new THREE.Vector3(),
        ndc: new THREE.Vector2(),
        caster: new THREE.Raycaster(),
        ray: new THREE.Ray(),
        inverse: new THREE.Matrix4(),
      });
    const { camera, size } = state;
    // A block hovered before the page moved is no longer under the pointer.
    if (hovered.current >= 0 && Math.abs(window.scrollY - hoverScroll.current) > 4) {
      hovered.current = -1;
      document.body.style.cursor = '';
      onHover?.(null, 0, 0);
    }
    // The blocks keep moving under a still pointer, so re-test what it is over.
    if (hovered.current >= 0) state.events.update?.();
    const time = state.clock.elapsedTime;
    const step = Math.min(dt, 0.05);

    // Where the page is, eased so a wheel tick never snaps the scene.
    const target = blendPhase(sceneBlend(window.scrollY, window.innerHeight, sceneStore.stops));
    if (!d.started) {
      d.phase = target;
      d.started = true;
    } else {
      d.phase += (target - d.phase) * (1 - Math.exp(-step * 5.5));
      if (Math.abs(target - d.phase) < 0.0004) d.phase = target;
    }
    const last = FORMATIONS.length - 1;
    const from = Math.min(last, Math.max(0, Math.floor(d.phase)));
    const to = Math.min(last, from + 1);
    const t = Math.min(1, Math.max(0, d.phase - from));
    const keyA = FORMATIONS[from];
    const keyB = FORMATIONS[to];
    const weight = (key: FormationKey) =>
      (keyA === key ? 1 - t : 0) + (keyB === key && to !== from ? t : 0);

    if (keyA === 'ring' || keyB === 'ring') buildRing(CELLS, time * 0.1, d.poses.ring);
    blendPoses(d.current, d.poses[keyA], d.poses[keyB], t, d.stagger);

    if (sceneStore.entered && d.intro < 1) d.intro = Math.min(1, d.intro + step / 1.9);
    const intro = d.intro;

    // The pointer pulls nearby blocks up and warms their caps. The ray uses
    // last frame's camera, which is where the picture on screen came from.
    const wanted = field && pointer.current.inside ? 1 : 0;
    d.field += (wanted - d.field) * (1 - Math.exp(-step * 5));
    const pull = d.field > 0.01 ? d.field : 0;
    if (pull) {
      s.ndc.set(pointer.current.fx, -pointer.current.fy);
      s.caster.setFromCamera(s.ndc, camera);
      s.ray.copy(s.caster.ray).applyMatrix4(s.inverse.copy(g.matrixWorld).invert());
    }

    // Wire view: the same blocks as outlines, so the scene reads as a drawing.
    const wire = sceneStore.wire;
    const skin = b.material as THREE.MeshStandardMaterial;
    if (skin.wireframe !== wire) {
      skin.wireframe = wire;
      skin.needsUpdate = true;
    }

    const towersW = weight('towers');
    const rowsW = weight('rows');
    const active = sceneStore.activeName ? (NAME_INDEX.get(sceneStore.activeName) ?? -1) : -1;
    const hoverRow = sceneStore.hoverRow;
    const rate = 1 - Math.exp(-step * 10);
    const cur = d.current;
    let beamX = 0;
    let beamZ = 0;
    let beamLift = 0;

    for (let i = 0; i < CELLS.length; i++) {
      const o = i * STRIDE;
      let goal = 0;
      if (i === hovered.current) goal = 1;
      else if (i === active) goal = towersW;
      else if (hoverRow >= 0 && d.rows.rowOf[i] === hoverRow) goal = rowsW * 0.7;
      d.lift[i] += (goal - d.lift[i]) * rate;
      const e = d.lift[i];

      const rx = cur[o + 6];
      const ry = cur[o + 7];
      const sx = cur[o + 3];
      const sz = cur[o + 5];
      const isActive = i === active;
      let rise = 1;
      if (intro < 1) {
        const local = Math.min(1, Math.max(0, (intro - d.introDelay[i] * 0.55) / 0.45));
        rise = 1 - Math.pow(1 - local, 3);
      }
      const sinX = Math.sin(rx);
      const ux = sinX * Math.sin(ry);
      const uy = Math.cos(rx);
      const uz = sinX * Math.cos(ry);
      const tall0 = cur[o + 4];
      let near = 0;
      if (pull) {
        s.v.set(cur[o] + ux * tall0, cur[o + 1] + uy * tall0, cur[o + 2] + uz * tall0);
        near = pull * Math.exp(-s.ray.distanceSqToPoint(s.v) / (2 * FIELD_RADIUS * FIELD_RADIUS));
      }
      // A slow swell runs across the blocks so the scene never sits dead still.
      const swell = 0.04 * Math.sin(time * 0.9 + cur[o] * 0.6 + cur[o + 2] * 0.45);
      const sy = Math.max(
        0.012,
        (tall0 + swell + near * 0.55 + e * (isActive ? 2.4 * towersW + 0.3 : 0.3)) * rise,
      );
      const lit = Math.max(cur[o + 8], e, near * 0.5) * rise;
      d.tops[i * 3] = cur[o] + ux * sy;
      d.tops[i * 3 + 1] = cur[o + 1] + uy * sy;
      d.tops[i * 3 + 2] = cur[o + 2] + uz * sy;
      d.ups[i * 3] = ux;
      d.ups[i * 3 + 1] = uy;
      d.ups[i * 3 + 2] = uz;

      s.dummy.rotation.set(rx, ry, 0, 'YXZ');
      s.dummy.position.set(
        cur[o] + (ux * sy) / 2,
        cur[o + 1] + (uy * sy) / 2,
        cur[o + 2] + (uz * sy) / 2,
      );
      s.dummy.scale.set(sx, sy, sz);
      s.dummy.updateMatrix();
      b.setMatrixAt(i, s.dummy.matrix);
      const top = sy + CAP_H / 2;
      s.dummy.position.set(cur[o] + ux * top, cur[o + 1] + uy * top, cur[o + 2] + uz * top);
      // In wire view an unlit cap would hide the outline under it.
      const plate = wire ? Math.min(1, lit * 3) : 1;
      s.dummy.scale.set(sx * plate, CAP_H, sz * plate);
      s.dummy.updateMatrix();
      c.setMatrixAt(i, s.dummy.matrix);

      if (wire) s.color.copy(WIRE).lerp(LIME, Math.max(lit, e));
      else
        s.color
          .copy(GRAPHITE)
          .lerp(GRAPHITE_LIT, lit)
          .lerp(LIME_SOFT, e * 0.4);
      b.setColorAt(i, s.color);
      s.color.copy(CAP_DARK).lerp(LIME, lit);
      if (i === hovered.current) s.color.lerp(CAP_HOVER, e * 0.85);
      c.setColorAt(i, s.color);

      if (isActive) {
        beamX = cur[o];
        beamZ = cur[o + 2];
        beamLift = e;
      }
    }
    b.instanceMatrix.needsUpdate = true;
    c.instanceMatrix.needsUpdate = true;
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    if (c.instanceColor) c.instanceColor.needsUpdate = true;

    // Sparks hop between the selected projects' blocks, as streaks along an arc.
    const sp = sparks.current;
    if (sp) {
      const show = intro * (1 - rowsW) * (1 - 0.7 * weight('mark'));
      const at = (out: THREE.Vector3, pulse: Pulse, u: number) => {
        const a = pulse.from * 3;
        const z = pulse.to * 3;
        const k = easeInOut(Math.min(1, Math.max(0, u)));
        const span = Math.hypot(
          d.tops[z] - d.tops[a],
          d.tops[z + 1] - d.tops[a + 1],
          d.tops[z + 2] - d.tops[a + 2],
        );
        const arc = Math.sin(Math.PI * k) * (0.45 + span * 0.1);
        out.set(
          d.tops[a] + (d.tops[z] - d.tops[a]) * k + ((d.ups[a] + d.ups[z]) / 2) * arc,
          d.tops[a + 1] +
            (d.tops[z + 1] - d.tops[a + 1]) * k +
            ((d.ups[a + 1] + d.ups[z + 1]) / 2) * arc,
          d.tops[a + 2] +
            (d.tops[z + 2] - d.tops[a + 2]) * k +
            ((d.ups[a + 2] + d.ups[z + 2]) / 2) * arc,
        );
      };
      d.pulses.forEach((pulse, k) => {
        pulse.t += step / pulse.seconds;
        if (pulse.t >= 1) {
          pulse.hops += 1;
          pulse.from = pulse.to;
          pulse.to = nextStop(k, pulse.hops, pulse.from);
          pulse.seconds = 1.2 + hash01(k + pulse.hops, 9) * 1.6;
          pulse.t = 0;
        }
        at(s.v, pulse, pulse.t);
        at(s.w, pulse, pulse.t + 0.04);
        const fade = Math.sin(Math.PI * pulse.t) * show;
        s.dummy.position.copy(s.v);
        s.dummy.rotation.set(0, 0, 0);
        s.dummy.lookAt(s.w);
        s.dummy.scale.set(0.07 * fade, 0.07 * fade, 0.08 + 0.42 * fade);
        s.dummy.updateMatrix();
        sp.setMatrixAt(k, s.dummy.matrix);
      });
      sp.visible = PULSE_COUNT > 0 && show > 0.01;
      sp.instanceMatrix.needsUpdate = true;
    }

    // The floor grid would show through the standing panel, so it fades out.
    if (grid.current) (grid.current.material as THREE.Material).opacity = 1 - weight('mark');

    if (beam.current) {
      const show = beamLift * towersW;
      beam.current.visible = show > 0.02;
      beam.current.position.set(beamX, 9, beamZ);
      (beam.current.material as THREE.MeshBasicMaterial).opacity = show * (glow ? 0.07 : 0.22);
    }

    // Camera: blend the two formation cameras, then lean with the pointer.
    const aspect = size.width / Math.max(1, size.height);
    const tall = Math.min(1, Math.max(0, (1.45 - aspect) / 0.83));
    const camA = lerpCamera(CAMERA_WIDE[keyA], CAMERA_TALL[keyA], tall);
    const camB = lerpCamera(CAMERA_WIDE[keyB], CAMERA_TALL[keyB], tall);
    const cam = lerpCamera(camA, camB, easeInOut(t));
    const ease = 1 - Math.exp(-step * 4);
    d.px += (pointer.current.x - d.px) * ease;
    d.py += (pointer.current.y - d.py) * ease;
    const lean = 1 - rowsW;
    camera.position.set(
      cam.position[0] + d.px * 1.1 * lean,
      cam.position[1] - d.py * 0.6 * lean,
      cam.position[2],
    );
    camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    const fog = state.scene.fog;
    if (fog instanceof THREE.Fog) {
      const reach = Math.hypot(
        cam.position[0] - cam.target[0],
        cam.position[1] - cam.target[1],
        cam.position[2] - cam.target[2],
      );
      fog.near = reach - 4;
      fog.far = reach + 44;
    }
    const persp = camera as THREE.PerspectiveCamera;
    if (Math.abs(persp.fov - cam.fov) > 0.01) {
      persp.fov = cam.fov;
      persp.updateProjectionMatrix();
    }
    g.rotation.y = cam.yaw + Math.sin(time * 0.21) * cam.sway + d.px * 0.07 * lean;

    // Pin the catalog labels to the ends of the rows they name.
    const stage = sceneStore.rowStage;
    if (stage) {
      const visible = rowsW > 0.5 && tall < 0.5;
      const opacity = visible ? String(Math.min(1, (rowsW - 0.5) * 2.4)) : '0';
      if (visible) {
        g.updateMatrixWorld();
        camera.updateMatrixWorld();
        const rect = stage.getBoundingClientRect();
        const place = (el: HTMLElement | null, src: Float32Array, r: number, shift: string) => {
          if (!el) return;
          s.v
            .set(src[r * 3], src[r * 3 + 1], src[r * 3 + 2])
            .applyMatrix4(g.matrixWorld)
            .project(camera);
          const x = (s.v.x * 0.5 + 0.5) * size.width - rect.left;
          const y = (-s.v.y * 0.5 + 0.5) * size.height - rect.top;
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ${shift}`;
          el.style.opacity = opacity;
        };
        for (let r = 0; r < ROW_ORDER.length; r++) {
          place(sceneStore.rowLabels[r] ?? null, d.rows.anchors, r, 'translate(-100%, -50%)');
          place(sceneStore.rowCounts[r] ?? null, d.rows.ends, r, 'translate(0, -50%)');
        }
      } else {
        for (const el of sceneStore.rowLabels) if (el) el.style.opacity = '0';
        for (const el of sceneStore.rowCounts) if (el) el.style.opacity = '0';
      }
      const pinned = visible ? 'true' : 'false';
      if (stage.dataset.pinned !== pinned) stage.dataset.pinned = pinned;
    }

    if (!announced.current) {
      announced.current = true;
      onReady?.();
    }
  });

  const setHovered = (id: number, e: ThreeEvent<PointerEvent>) => {
    if (id === hovered.current) return;
    hovered.current = id;
    hoverScroll.current = window.scrollY;
    document.body.style.cursor = id >= 0 ? 'pointer' : '';
    onHover?.(id >= 0 ? CELLS[id] : null, e.clientX, e.clientY);
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(overOpenStage(e.nativeEvent.target) ? (e.instanceId ?? -1) : -1, e);
  };
  const onOut = (e: ThreeEvent<PointerEvent>) => {
    setHovered(-1, e);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const id = e.instanceId;
    if (id === undefined || !overOpenStage(e.nativeEvent.target)) return;
    e.stopPropagation();
    onSelect?.(CELLS[id].name);
  };

  return (
    <>
      <gridHelper
        ref={grid}
        args={[160, 80, '#161a13', '#10130e']}
        position={[0, -0.04, 0]}
        material-transparent
      />
      <group ref={group}>
        <instancedMesh
          ref={body}
          args={[undefined, undefined, CELLS.length]}
          frustumCulled={false}
          onPointerMove={onMove}
          onPointerOut={onOut}
          onClick={onClick}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.55} metalness={0.35} />
        </instancedMesh>
        <instancedMesh
          ref={caps}
          args={[undefined, undefined, CELLS.length]}
          frustumCulled={false}
          raycast={() => null}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
        <instancedMesh
          ref={sparks}
          args={[undefined, undefined, Math.max(1, PULSE_COUNT)]}
          frustumCulled={false}
          raycast={() => null}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#e6ff7a" toneMapped={false} />
        </instancedMesh>
        <mesh ref={beam} visible={false} raycast={() => null}>
          <boxGeometry args={[0.5, 18, 0.5]} />
          <meshBasicMaterial
            color="#cdf53a"
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
}

// Soft lime light pooled on the floor under the blocks.
function Pool({ glow }: { glow: boolean }) {
  const texture = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 256;
    el.height = 256;
    const ctx = el.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(205, 245, 58, 0.5)');
      grad.addColorStop(0.45, 'rgba(205, 245, 58, 0.12)');
      grad.addColorStop(1, 'rgba(205, 245, 58, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    return new THREE.CanvasTexture(el);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.03, 0]} raycast={() => null}>
      <planeGeometry args={[54, 54]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={glow ? 0.05 : 0.24}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}

// Slow motes in the air, for depth when the camera is low.
function Dust() {
  const points = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const count = 320;
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      out[i * 3] = (hash01(i, 11) - 0.5) * 56;
      out[i * 3 + 1] = hash01(i, 12) * 16 + 0.4;
      out[i * 3 + 2] = (hash01(i, 13) - 0.5) * 56;
    }
    return out;
  }, []);
  // A soft round dot, so a mote close to the camera is not a hard square.
  const dot = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 32;
    el.height = 32;
    const ctx = el.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    return new THREE.CanvasTexture(el);
  }, []);
  useEffect(() => () => dot.dispose(), [dot]);
  useFrame((state) => {
    if (points.current) points.current.rotation.y = state.clock.elapsedTime * 0.012;
  });
  return (
    <points ref={points} raycast={() => null}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#dfe8c0"
        map={dot}
        size={0.11}
        sizeAttenuation
        transparent
        opacity={0.5}
        depthWrite={false}
      />
    </points>
  );
}

// Renders the scene through a bloom pass so the lit caps glow. Taking a
// positive frame priority makes this the only render call.
function Glow() {
  const composer = useRef<EffectComposer | null>(null);
  const sized = useRef({ w: 0, h: 0, dpr: 0 });
  useEffect(() => {
    return () => {
      // The composer frees its own targets but not the passes added to it.
      composer.current?.passes.forEach((pass) => pass.dispose());
      composer.current?.dispose();
      composer.current = null;
    };
  }, []);
  useFrame((state) => {
    const { gl, scene, camera, size } = state;
    const dpr = gl.getPixelRatio();
    let c = composer.current;
    if (!c) {
      const target = new THREE.WebGLRenderTarget(size.width * dpr, size.height * dpr, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      c = new EffectComposer(gl, target);
      c.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.22, 0.2, 0.8);
      // Keep the glow tight around the caps instead of hazing the whole frame.
      bloom.compositeMaterial.uniforms.bloomFactors.value = [1, 0.5, 0.16, 0.03, 0];
      c.addPass(bloom);
      c.addPass(new OutputPass());
      composer.current = c;
    }
    const s = sized.current;
    if (s.w !== size.width || s.h !== size.height || s.dpr !== dpr) {
      s.w = size.width;
      s.h = size.height;
      s.dpr = dpr;
      c.setPixelRatio(dpr);
      c.setSize(size.width, size.height);
    }
    c.render();
  }, 1);
  return null;
}

// Watches the frame time and asks for a cheaper tier when the device cannot
// hold roughly 34 frames a second.
function Governor({ onSlow }: { onSlow: () => void }) {
  const acc = useRef({ warmup: 0, frames: 0, total: 0 });
  useFrame((_, dt) => {
    const a = acc.current;
    // Skip shader warm-up, and frames that only look long because the tab slept.
    if (a.warmup < 40) {
      a.warmup += 1;
      return;
    }
    if (dt > 0.25 || document.hidden || isScrollLocked()) return;
    a.frames += 1;
    a.total += dt;
    if (a.frames < 90) return;
    const average = a.total / a.frames;
    a.frames = 0;
    a.total = 0;
    if (average > 1 / 34) {
      a.warmup = 0;
      onSlow();
    }
  });
  return null;
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#454a40', BG, 0.7]} />
      <ambientLight intensity={0.16} />
      <directionalLight position={[-6, 9, 4]} intensity={2.4} color="#cdf53a" />
      <directionalLight position={[8, 6, -6]} intensity={0.9} color="#dfe6ff" />
    </>
  );
}

function SceneCanvas({ eventSource, onHover, onSelect, onReady, onFail }: Props) {
  const pointer = useRef<Pointer>({ x: 0, y: 0, fx: 0, fy: 0, inside: false });
  const fine = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    [],
  );
  // 2: full resolution with bloom. 1: capped resolution, no bloom. 0: 1x, no bloom.
  const [tier, setTier] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? 1 : 2,
  );
  const stepDown = useCallback(() => setTier((t) => Math.max(0, t - 1)), []);
  const glow = tier === 2;
  // A dialog over the page hides the scene, so it stops drawing until it closes.
  const paused = useSyncExternalStore(subscribeScrollLock, isScrollLocked, () => false);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = pointer.current;
      p.x = p.fx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      p.y = p.fy = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      p.inside = true;
    };
    const onLeave = () => {
      const p = pointer.current;
      p.x = 0;
      p.y = 0;
      p.inside = false;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <ErrorBoundary onError={onFail}>
      <Canvas
        flat
        frameloop={paused ? 'never' : 'always'}
        dpr={tier === 2 ? [1, 2] : tier === 1 ? [1, 1.5] : 1}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ fov: 30, position: [0, 15.5, 24], near: 0.1, far: 160 }}
        eventSource={eventSource as RefObject<HTMLElement>}
        eventPrefix="client"
      >
        <color attach="background" args={[BG]} />
        <fog attach="fog" args={[BG, 24, 70]} />
        <Lights />
        <Pool glow={glow} />
        <Dust />
        <Blocks
          onHover={onHover}
          onSelect={onSelect}
          onReady={onReady}
          pointer={pointer}
          glow={glow}
          field={fine}
        />
        {glow && <Glow />}
        {tier > 0 && <Governor onSlow={stepDown} />}
      </Canvas>
    </ErrorBoundary>
  );
}

export default memo(SceneCanvas);
