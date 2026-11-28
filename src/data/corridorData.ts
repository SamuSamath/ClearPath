import type { LatLng } from '../lib/geo';
import { Polyline } from '../lib/geo';

// BLR-CORRIDOR-01: Koramangala -> Indiranagar, 4 segments, 4 signalised 4-way junctions.
// Coordinates are exactly as given in the team brief.

export type Congestion = 'HIGH' | 'MODERATE' | 'CLEAR';

export interface SegmentDef {
  segment_id: string;
  waypoints: LatLng[];
  junction_id: string;
}

export interface JunctionDef {
  junction_id: string;
  junction_name: string;
  short_name: string;
  area: string;
  cross_street: string;
  cross_road_coords: LatLng[];
  position: LatLng;
  segment_id: string;
  cross_segment_id: string;
  congestion_level: Congestion;
  /** GUESS: brief only gives SOUTH_TO_NORTH for JNC-02 and names SOUTH_WEST_TO_NORTH_EAST as the other value. */
  approach_arm: string;
}

export const SEGMENTS: SegmentDef[] = [
  { segment_id: 'SEG-01', junction_id: 'JNC-01', waypoints: [[12.9332, 77.6228], [12.9342, 77.6248], [12.9352, 77.6268]] },
  { segment_id: 'SEG-02', junction_id: 'JNC-02', waypoints: [[12.9371, 77.6279], [12.939, 77.629], [12.941, 77.6301]] },
  { segment_id: 'SEG-03', junction_id: 'JNC-03', waypoints: [[12.9475, 77.6328], [12.954, 77.6355], [12.9606, 77.6382]] },
  { segment_id: 'SEG-04', junction_id: 'JNC-04', waypoints: [[12.9668, 77.6391], [12.973, 77.64], [12.9784, 77.6408]] },
];

export const JUNCTIONS: JunctionDef[] = [
  {
    junction_id: 'JNC-01',
    junction_name: 'Sony World Signal',
    short_name: 'Sony World',
    area: 'Koramangala',
    cross_street: '80 Feet Main Rd',
    cross_road_coords: [[12.937, 77.6242], [12.9334, 77.6294]],
    position: [12.9352, 77.6268],
    segment_id: 'SEG-01',
    cross_segment_id: 'CROSS-01',
    congestion_level: 'MODERATE',
    approach_arm: 'SOUTH_WEST_TO_NORTH_EAST',
  },
  {
    junction_id: 'JNC-02',
    junction_name: 'Ejipura Main Signal',
    short_name: 'Ejipura',
    area: 'Ejipura',
    cross_street: 'Ejipura Cross Rd',
    cross_road_coords: [[12.9422, 77.6272], [12.9398, 77.633]],
    position: [12.941, 77.6301],
    segment_id: 'SEG-02',
    cross_segment_id: 'CROSS-02',
    congestion_level: 'HIGH',
    approach_arm: 'SOUTH_TO_NORTH',
  },
  {
    junction_id: 'JNC-03',
    junction_name: 'Domlur Signal & Flyover Ramp',
    short_name: 'Domlur',
    area: 'Domlur',
    cross_street: 'Old Airport Rd',
    cross_road_coords: [[12.9614, 77.6345], [12.9598, 77.6419]],
    position: [12.9606, 77.6382],
    segment_id: 'SEG-03',
    cross_segment_id: 'CROSS-03',
    congestion_level: 'HIGH',
    approach_arm: 'SOUTH_TO_NORTH',
  },
  {
    junction_id: 'JNC-04',
    junction_name: '100ft Rd & CMH Rd Junction',
    short_name: 'CMH Rd',
    area: 'Indiranagar',
    cross_street: 'CMH Main Rd',
    cross_road_coords: [[12.9788, 77.6372], [12.978, 77.6444]],
    position: [12.9784, 77.6408],
    segment_id: 'SEG-04',
    cross_segment_id: 'CROSS-04',
    congestion_level: 'MODERATE',
    approach_arm: 'SOUTH_TO_NORTH',
  },
];

export const ROUTE_WAYPOINTS: LatLng[] = SEGMENTS.flatMap((s) => s.waypoints);
export const ROUTE = new Polyline(ROUTE_WAYPOINTS);

/** Along-route distance where each segment starts (its first waypoint). */
export const SEGMENT_START: Record<string, number> = Object.fromEntries(
  SEGMENTS.map((s, i) => [s.segment_id, ROUTE.cum[i * 3]]),
);

export const JUNCTION_S: Record<string, number> = Object.fromEntries(
  JUNCTIONS.map((j) => [j.junction_id, ROUTE.project(j.position)]),
);

export function segmentAt(s: number): string {
  let id = SEGMENTS[0].segment_id;
  for (const seg of SEGMENTS) if (s >= SEGMENT_START[seg.segment_id]) id = seg.segment_id;
  return id;
}

export const JUNCTION_BY_ID: Record<string, JunctionDef> = Object.fromEntries(JUNCTIONS.map((j) => [j.junction_id, j]));
export const SEGMENT_BY_ID: Record<string, SegmentDef> = Object.fromEntries(SEGMENTS.map((s) => [s.segment_id, s]));

// ---- Road users ----

export interface RoadUserDef {
  user_id: string;
  label: string;
  kind: 'CORRIDOR' | 'CROSS';
  segment_id: string;
  /** Corridor users: fraction along their segment (0..1). Cross users: fraction along the cross road. */
  t: number;
  speed_kmh: number;
}

// GUESS: the brief fixes which users are stopped and which are off-route, but not exact positions
// or speeds for the rest. Positions below are placed along each segment so the demo reads well.
export const ROAD_USERS: RoadUserDef[] = [
  { user_id: 'USR-201', label: 'Corridor Car #1', kind: 'CORRIDOR', segment_id: 'SEG-01', t: 0.62, speed_kmh: 8 },
  { user_id: 'USR-202', label: 'Corridor Jam #2', kind: 'CORRIDOR', segment_id: 'SEG-02', t: 0.25, speed_kmh: 0 },
  { user_id: 'USR-203', label: 'Corridor Jam #3', kind: 'CORRIDOR', segment_id: 'SEG-02', t: 0.5, speed_kmh: 0 },
  { user_id: 'USR-204', label: 'Corridor Jam #4', kind: 'CORRIDOR', segment_id: 'SEG-02', t: 0.82, speed_kmh: 0 },
  { user_id: 'USR-205', label: 'Corridor Bike #5', kind: 'CORRIDOR', segment_id: 'SEG-03', t: 0.3, speed_kmh: 12 },
  { user_id: 'USR-206', label: 'Corridor Jam #6', kind: 'CORRIDOR', segment_id: 'SEG-03', t: 0.72, speed_kmh: 0 },
  { user_id: 'USR-207', label: 'Corridor Auto #7', kind: 'CORRIDOR', segment_id: 'SEG-04', t: 0.35, speed_kmh: 10 },
  { user_id: 'USR-208', label: 'Corridor Cab #8', kind: 'CORRIDOR', segment_id: 'SEG-04', t: 0.7, speed_kmh: 6 },
  { user_id: 'USR-215', label: '80ft Cross-Street', kind: 'CROSS', segment_id: 'CROSS-01', t: 0.2, speed_kmh: 18 },
  { user_id: 'USR-216', label: 'Ejipura Side Rd', kind: 'CROSS', segment_id: 'CROSS-02', t: 0.75, speed_kmh: 14 },
  { user_id: 'USR-217', label: 'Old Airport Rd West', kind: 'CROSS', segment_id: 'CROSS-03', t: 0.15, speed_kmh: 20 },
  { user_id: 'USR-218', label: 'CMH Rd East', kind: 'CROSS', segment_id: 'CROSS-04', t: 0.85, speed_kmh: 16 },
];

export const ROAD_USER_BY_ID: Record<string, RoadUserDef> = Object.fromEntries(ROAD_USERS.map((u) => [u.user_id, u]));

export function roadUserLabel(id: string): string {
  const u = ROAD_USER_BY_ID[id];
  if (!u) return id.startsWith('SYN-') ? `${id} — Synthetic traffic` : id;
  if (u.kind === 'CROSS') return `${id} — ${u.label} (Off-Route)`;
  return `${id} — ${u.label}${u.speed_kmh === 0 ? ' (Stopped 0 km/h)' : ''}`;
}

export const CORRIDOR_AHEAD_M = 650;

/** Cross-street polylines keyed by their segment id (CROSS-01..CROSS-04). */
export const CROSS_ROADS: Record<string, Polyline> = Object.fromEntries(
  JUNCTIONS.map((j) => [j.cross_segment_id, new Polyline(j.cross_road_coords)]),
);

/** Corridor segment id -> the junction it ends at; cross segment id -> the junction it crosses. */
export const JUNCTION_FOR_SEGMENT: Record<string, string> = Object.fromEntries([
  ...SEGMENTS.map((s) => [s.segment_id, s.junction_id]),
  ...JUNCTIONS.map((j) => [j.cross_segment_id, j.junction_id]),
]);

/** Anything not on SEG-xx is off-route (cross-street) traffic. Works for streamed ids we have no def for. */
export function isOffRouteSegment(segmentId: string | undefined): boolean {
  return !segmentId || !(segmentId in SEGMENT_BY_ID);
}

/** Along-route start and end (metres) of each corridor segment. */
export const SEGMENT_RANGE: Record<string, [number, number]> = Object.fromEntries(
  SEGMENTS.map((s, i) => [s.segment_id, [ROUTE.cum[i * 3], ROUTE.cum[i * 3 + 2]]]),
);
