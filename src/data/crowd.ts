// Synthetic extra traffic for load-testing the UI (sandbox only). Deterministic, so a given
// crowd size always produces the same vehicles in every tab.

import { JUNCTIONS, SEGMENTS, type RoadUserDef } from './corridorData';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CROWD_SIZES = [0, 100, 500, 2000] as const;

export function makeCrowd(n: number): RoadUserDef[] {
  const rnd = mulberry32(20261128);
  const out: RoadUserDef[] = [];
  for (let i = 0; i < n; i++) {
    const id = `SYN-${String(i + 1).padStart(4, '0')}`;
    if (rnd() < 0.8) {
      const seg = SEGMENTS[Math.floor(rnd() * SEGMENTS.length)];
      const jam = JUNCTIONS.find((j) => j.junction_id === seg.junction_id)!.congestion_level === 'HIGH' && rnd() < 0.35;
      out.push({
        user_id: id,
        label: 'Synthetic traffic',
        kind: 'CORRIDOR',
        segment_id: seg.segment_id,
        t: rnd() * 0.95,
        speed_kmh: jam ? 0 : Math.round(5 + rnd() * 25),
      });
    } else {
      const j = JUNCTIONS[Math.floor(rnd() * JUNCTIONS.length)];
      out.push({
        user_id: id,
        label: 'Synthetic cross traffic',
        kind: 'CROSS',
        segment_id: j.cross_segment_id,
        t: rnd(),
        speed_kmh: Math.round(10 + rnd() * 20),
      });
    }
  }
  return out;
}
