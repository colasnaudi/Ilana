import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedBufferAttribute, MeshLambertMaterial, type InstancedMesh } from "three";
import { treeBuffer, useSession } from "../session";
import { broadleafGeometry, coniferGeometry } from "./treeGeometry";

/** Angle de rotation pseudo-aléatoire mais stable par arbre (variété visuelle). */
const yaw = (id: number) => ((Math.imul(id + 1, 2654435761) >>> 0) / 4294967296) * Math.PI * 2;

/**
 * Tous les arbres en un seul InstancedMesh (un appel de dessin pour 50 000 arbres).
 * Les matrices sont écrites directement dans le tampon d'instances, seulement pour les
 * nouveaux arbres à chaque lot reçu.
 */
export function Trees({
  group,
  capacity,
  colors,
}: {
  group: "resineux" | "feuillus";
  capacity: number;
  colors: Float32Array | null;
}) {
  const ref = useRef<InstancedMesh>(null);
  const written = useRef(0);
  const version = useSession((s) => s.treesVersion);
  const hover = useSession((s) => s.hover);
  const pin = useSession((s) => s.pin);
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(
    () => (group === "feuillus" ? broadleafGeometry() : coniferGeometry()),
    [group],
  );
  const material = useMemo(() => new MeshLambertMaterial({ vertexColors: true }), []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    written.current = 0;
  }, [capacity]);

  // Nouveaux arbres : matrices d'instance.
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const v = treeBuffer.view();
    const n = Math.min(v.id.length, capacity);
    if (n < written.current) written.current = 0; // nouvelle estimation
    const m = mesh.instanceMatrix.array as Float32Array;
    for (let i = written.current; i < n; i++) {
      const h = Math.max(v.height[i]!, 0.5);
      const d = Math.max(v.crown[i]!, 0.6);
      const a = yaw(v.id[i]!);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const o = i * 16;
      // Colonnes : X mis à l'échelle et tourné, Y = hauteur, Z tourné, translation.
      m[o] = d * c;
      m[o + 1] = 0;
      m[o + 2] = -d * s;
      m[o + 3] = 0; // prettier-ignore
      m[o + 4] = 0;
      m[o + 5] = h;
      m[o + 6] = 0;
      m[o + 7] = 0; // prettier-ignore
      m[o + 8] = d * s;
      m[o + 9] = 0;
      m[o + 10] = d * c;
      m[o + 11] = 0; // prettier-ignore
      m[o + 12] = v.x[i]!;
      m[o + 13] = v.zGround[i]!;
      m[o + 14] = -v.y[i]!;
      m[o + 15] = 1; // prettier-ignore
    }
    if (n > written.current) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(written.current * 16, (n - written.current) * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
    written.current = n;
    mesh.count = n;
    mesh.computeBoundingSphere();
    invalidate();
  }, [version, capacity, invalidate]);

  // Couleurs (mode, données, survol).
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh?.instanceColor || !colors) return;
    const arr = mesh.instanceColor.array as Float32Array;
    arr.set(colors.subarray(0, Math.min(colors.length, arr.length)));
    mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [colors, invalidate]);

  const last = useRef(0);
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const now = performance.now();
    if (now - last.current < 40) return; // ~25 lancers de rayon par seconde au plus
    last.current = now;
    hover(e.instanceId ?? null, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
  };

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, capacity]}
      frustumCulled={false}
      onPointerMove={onMove}
      onPointerOut={() => hover(null)}
      onClick={(e) => {
        e.stopPropagation();
        pin(e.instanceId ?? null);
      }}
    />
  );
}
