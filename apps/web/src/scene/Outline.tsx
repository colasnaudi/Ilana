import { Line } from "@react-three/drei";
import { useMemo } from "react";
import { densifyRing, type AreaGeometry, type Position } from "../lib/geo";
import { RESIN_HEX } from "./colors";
import { sampleTerrain, type TerrainGrid } from "./terrainGrid";

/** Contour de la parcelle drapé sur le terrain (résine, comme en 2D). */
export function Outline({
  parcel,
  origin,
  grid,
  fallbackZ,
}: {
  parcel: AreaGeometry;
  origin: [number, number];
  grid: TerrainGrid | null;
  fallbackZ: number;
}) {
  const lines = useMemo(() => {
    const polys = parcel.type === "Polygon" ? [parcel.coordinates] : parcel.coordinates;
    return polys.flatMap((p) =>
      p.map((ring) =>
        densifyRing(ring as Position[], 2).map(
          ([x, y]) =>
            [
              x - origin[0],
              (grid ? sampleTerrain(grid, x, y) : fallbackZ) + 0.6,
              -(y - origin[1]),
            ] as [number, number, number],
        ),
      ),
    );
  }, [parcel, origin, grid, fallbackZ]);

  return (
    <>
      {lines.map((pts, i) => (
        <Line
          key={i}
          points={pts}
          color={RESIN_HEX}
          lineWidth={3}
          depthTest={false}
          renderOrder={2}
        />
      ))}
    </>
  );
}
