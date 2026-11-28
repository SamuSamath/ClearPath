import type { RoadUserState } from '../types/clearpath';
import { ROUTE, isOffRouteSegment } from '../data/corridorData';

/** Sideways distance (m) from the corridor centre line beyond which a vehicle counts as pulled aside. */
export const ASIDE_THRESHOLD_M = 2;

/** True when an in-corridor vehicle has moved towards the kerb (inferred from its position, so it works for live data too). */
export function isPulledAside(u: RoadUserState | undefined): boolean {
  if (!u || isOffRouteSegment(u.segment_id)) return false;
  const off = Math.abs(ROUTE.locate([u.latitude, u.longitude]).offset);
  return off > ASIDE_THRESHOLD_M && off < 60;
}
