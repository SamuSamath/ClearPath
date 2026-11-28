import { useMemo } from 'react';
import { JUNCTION_BY_ID } from '../data/corridorData';
import type { LatLng } from '../lib/geo';
import { ExpandableMap } from './ExpandableMap';

/**
 * FILE: src/components/JunctionMap.tsx
 * PURPOSE: Mobile map framed around one signal: its position plus the cross road it sits on.
 * CONNECTS TO: src/data/corridorData.ts (junction geometry), src/components/ExpandableMap.tsx (map card), src/pages/JunctionMobile.tsx (caller)
 */

/** Padding in degrees around the junction and cross road, matching the road-user view. */
const PAD = 0.0025;

/**
 * Corner points framing a junction and its cross road.
 * @param {string} junctionId A key of JUNCTION_BY_ID.
 * @returns {LatLng[]} [[south, west], [north, east]] with padding.
 */
function junctionFocus(junctionId: string): LatLng[] {
  const j = JUNCTION_BY_ID[junctionId];
  const pts: LatLng[] = [j.position, ...j.cross_road_coords];
  const lat = pts.map((p) => p[0]);
  const lng = pts.map((p) => p[1]);
  return [
    [Math.min(...lat) - PAD, Math.min(...lng) - PAD],
    [Math.max(...lat) + PAD, Math.max(...lng) + PAD],
  ];
}

/**
 * Renders the expandable map centred on one junction.
 * @param {{ junctionId: string }} props
 * @returns {JSX.Element}
 */
export function JunctionMap({ junctionId }: { junctionId: string }) {
  const focus = useMemo(() => junctionFocus(junctionId), [junctionId]);
  return <ExpandableMap focus={focus} />;
}
