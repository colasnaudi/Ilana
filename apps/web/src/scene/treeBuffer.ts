import type { TreesBatch } from "../api/client";

/**
 * Arbres reçus, en tableaux typés extensibles (hors de React : 50 000 arbres ne doivent pas
 * passer par l'état React). Coordonnées relatives à une origine Lambert-93 choisie au centre
 * de la parcelle, pour garder une précision centimétrique en float32.
 */
export class TreeBuffer {
  originX = 0;
  originY = 0;
  count = 0;
  capacity = 0;
  id = new Uint32Array(0);
  x = new Float32Array(0);
  y = new Float32Array(0);
  zGround = new Float32Array(0);
  height = new Float32Array(0);
  crown = new Float32Array(0);
  regen = new Uint8Array(0);

  reset(originX: number, originY: number, capacity = 4096) {
    this.originX = originX;
    this.originY = originY;
    this.count = 0;
    this.alloc(capacity);
  }

  private alloc(capacity: number) {
    const grow = <T extends Float32Array | Uint32Array | Uint8Array>(
      old: T,
      make: (n: number) => T,
    ) => {
      const a = make(capacity);
      a.set(old.subarray(0, Math.min(this.count, capacity)));
      return a;
    };
    this.id = grow(this.id, (n) => new Uint32Array(n));
    this.x = grow(this.x, (n) => new Float32Array(n));
    this.y = grow(this.y, (n) => new Float32Array(n));
    this.zGround = grow(this.zGround, (n) => new Float32Array(n));
    this.height = grow(this.height, (n) => new Float32Array(n));
    this.crown = grow(this.crown, (n) => new Float32Array(n));
    this.regen = grow(this.regen, (n) => new Uint8Array(n));
    this.capacity = capacity;
  }

  append(b: TreesBatch) {
    const n = b.id.length;
    if (this.count + n > this.capacity) {
      let cap = Math.max(this.capacity, 1024);
      while (cap < this.count + n) cap *= 2;
      this.alloc(cap);
    }
    const o = this.count;
    for (let i = 0; i < n; i++) {
      this.id[o + i] = b.id[i]!;
      this.x[o + i] = b.x[i]! - this.originX;
      this.y[o + i] = b.y[i]! - this.originY;
      this.zGround[o + i] = b.z_ground[i]!;
      this.height[o + i] = b.height[i]!;
      this.crown[o + i] = b.crown_diameter_m[i]!;
      this.regen[o + i] = b.regen[i] ? 1 : 0;
    }
    this.count += n;
  }

  /** Vues sur les arbres reçus (sans copie). */
  view() {
    const n = this.count;
    return {
      id: this.id.subarray(0, n),
      x: this.x.subarray(0, n),
      y: this.y.subarray(0, n),
      zGround: this.zGround.subarray(0, n),
      height: this.height.subarray(0, n),
      crown: this.crown.subarray(0, n),
      regen: this.regen.subarray(0, n),
    };
  }
}
