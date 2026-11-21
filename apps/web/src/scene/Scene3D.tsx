import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { fetchTerrain } from "../api/client";
import { useLiveEstimate } from "../hooks/useLiveEstimate";
import { useThrottled } from "../hooks/useThrottled";
import { bbox, type AreaGeometry } from "../lib/geo";
import { treeBuffer, useSession } from "../session";
import { robustDomain, treeColors } from "./colors";
import { Outline } from "./Outline";
import { SceneOverlay } from "./SceneOverlay";
import { Terrain } from "./Terrain";
import { decodeTerrain, type TerrainGrid } from "./terrainGrid";
import { Trees } from "./Trees";

const SUN: [number, number, number] = [0.6, 0.45, 0.35];
/** Fond de la scène : token night d'Ilana. */
const NIGHT = "#0e1d15";

/** Cadre la parcelle : vue oblique depuis le sud-est, cible au centre. */
function CameraRig({
  size,
  ground,
  fitSeq,
  autoRotate,
}: {
  size: number;
  ground: number;
  fitSeq: number;
  autoRotate: boolean;
}) {
  // Caméra lue via get() dans l'effet : les objets Three.js sont modifiés impérativement.
  const get = useThree((s) => s.get);
  const controls = useRef<OrbitControlsImpl>(null);
  useEffect(() => {
    const { camera, invalidate } = get();
    const d = Math.max(size, 60) * 1.4;
    camera.position.set(d * 0.45, ground + d * 0.7, d * 0.75);
    camera.near = 1;
    camera.far = d * 20;
    camera.updateProjectionMatrix();
    controls.current?.target.set(0, ground, 0);
    controls.current?.update();
    invalidate();
  }, [get, size, ground, fitSeq]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      maxPolarAngle={Math.PI / 2 - 0.05}
      minDistance={8}
      maxDistance={Math.max(size, 60) * 6}
      autoRotate={autoRotate}
      autoRotateSpeed={1.2}
    />
  );
}

/** Compteur d'images (mesure de performance en mode démonstration). */
function FpsProbe() {
  useFrame(() => {
    const w = window as unknown as { __sylvaFrames?: number };
    w.__sylvaFrames = (w.__sylvaFrames ?? 0) + 1;
  });
  return null;
}

export default function Scene3D({
  perf = false,
  terrainOverride,
}: {
  perf?: boolean;
  terrainOverride?: TerrainGrid | null;
}) {
  const est = useSession((s) => s.estimation)!;
  const stream = useSession((s) => s.stream);
  // Recalcul des couleurs limité pendant la diffusion (les matrices restent incrémentales).
  const version = useThrottled(
    useSession((s) => s.treesVersion),
    250,
  );
  const colorMode = useSession((s) => s.colorMode);
  const hovered = useSession((s) => s.hovered);
  const pinned = useSession((s) => s.pinned);
  const live = useLiveEstimate();
  const [fitSeq, setFitSeq] = useState(0);

  const parcel = est.geometry_l93 as unknown as AreaGeometry;
  const origin = useMemo<[number, number]>(() => [treeBuffer.originX, treeBuffer.originY], [est]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = useMemo(() => {
    const [x0, y0, x1, y1] = bbox(parcel);
    return Math.max(x1 - x0, y1 - y0);
  }, [parcel]);

  const terrainQuery = useQuery({
    queryKey: ["terrain", est.id],
    queryFn: () => fetchTerrain(est.id).then(decodeTerrain),
    enabled: !terrainOverride && (stream?.terrainReady ?? false),
    staleTime: Infinity,
  });
  const grid = terrainOverride ?? terrainQuery.data ?? null;

  // Altitude de référence de la caméra : milieu du relief, ou sol du premier arbre reçu.
  const hasTrees = version > 0 && treeBuffer.count > 0;
  const ground = useMemo(
    () => (grid ? (grid.zMin + grid.zMax) / 2 : hasTrees ? treeBuffer.zGround[0]! : 0),
    [grid, hasTrees],
  );

  const { values, domain } = useMemo(() => {
    const v = treeBuffer.view();
    let vals: ArrayLike<number> = v.height;
    if (colorMode !== "height" && live && live.per_tree.volume_m3.length === v.height.length) {
      vals = colorMode === "volume" ? live.per_tree.volume_m3 : live.per_tree.value_eur;
    }
    return { values: vals, domain: robustDomain(vals) };
  }, [colorMode, live, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const colors = useMemo(
    () => treeColors(values, domain, [hovered, pinned]),
    [values, domain, hovered, pinned],
  );
  const capacity = treeBuffer.capacity;

  return (
    <div className="absolute inset-0">
      <Canvas
        frameloop={perf ? "always" : "demand"}
        dpr={[1, 2]}
        camera={{ fov: 45 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => useSession.getState().pin(null)}
        role="img"
        aria-label="Vue 3D de la parcelle et des arbres détectés. Les mêmes informations figurent dans le panneau de résultats et l'export CSV."
      >
        <color attach="background" args={[NIGHT]} />
        <fog attach="fog" args={[NIGHT, size * 3, size * 12]} />
        <hemisphereLight args={["#f5f1e6", "#2a4234", 1.2]} />
        <directionalLight position={[SUN[0] * 100, SUN[1] * 100, SUN[2] * 100]} intensity={1.7} />
        <CameraRig size={size} ground={ground} fitSeq={fitSeq} autoRotate={perf} />
        {grid && <Terrain grid={grid} origin={origin} parcel={parcel} />}
        <Outline parcel={parcel} origin={origin} grid={grid} fallbackZ={ground} />
        {/* Changer de groupe d'essences change la géométrie, donc recrée le maillage
            d'instances : la clé remonte le composant pour réécrire matrices et couleurs. */}
        <Trees
          key={`${est.id}-${capacity}-${live?.group ?? "resineux"}`}
          group={live?.group ?? "resineux"}
          capacity={capacity}
          colors={colors}
        />
        {perf && <FpsProbe />}
      </Canvas>
      <SceneOverlay domain={domain} live={live} onRecenter={() => setFitSeq((s) => s + 1)} />
    </div>
  );
}
