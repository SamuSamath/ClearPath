import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline as LPolyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { LocateFixed } from 'lucide-react';
import type { LatLngBoundsLiteral } from 'leaflet';
import { CORRIDOR_AHEAD_M, JUNCTIONS, ROAD_USERS, ROUTE, ROUTE_WAYPOINTS } from '../data/corridorData';
import { isJunctionPassed, policeStatus, setState, userVisual, useStore, type AppState } from '../state/store';
import { ambulanceIcon, deviceIcon, junctionIcon, userIcon } from './mapIcons';
import { SEV_COLOR, VISUAL_COLOR, cx } from '../lib/ui';
import { useNow } from '../lib/useNow';
import type { LatLng } from '../lib/geo';

// Tile source, in priority order:
//  1. VITE_MAP_TILE_URL (any template, full control)
//  2. VITE_CARTO_API_KEY -> CARTO Dark Matter with the key appended
//  3. Default: OpenStreetMap tiles (no key), darkened with a CSS filter (.cp-tiles-dark)
// If the keyed/custom source keeps failing, the map falls back to (3) on its own.
interface TileSource { url: string; attribution: string; className: string; subdomains: string }
const OSM_TILES: TileSource = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; OpenStreetMap contributors',
  className: 'cp-tiles-dark',
  subdomains: 'abc',
};
const CUSTOM_TILE_URL = (import.meta.env.VITE_MAP_TILE_URL || '').trim();
const CARTO_KEY = (import.meta.env.VITE_CARTO_API_KEY || '').trim();
const PRIMARY_TILES: TileSource = CUSTOM_TILE_URL
  ? {
      url: CUSTOM_TILE_URL,
      attribution: (import.meta.env.VITE_MAP_TILE_ATTRIBUTION || '&copy; OpenStreetMap contributors').trim(),
      className: '',
      subdomains: 'abcd',
    }
  : CARTO_KEY
    ? {
        // GUESS: query parameter name for the CARTO key; use VITE_MAP_TILE_URL if CARTO documents another form.
        url: `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?api_key=${encodeURIComponent(CARTO_KEY)}`,
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        className: '',
        subdomains: 'abcd',
      }
    : OSM_TILES;

let tileFallback = false; // shared by every map on the page once the primary source has failed

function BaseTiles() {
  const [useOsm, setUseOsm] = useState(tileFallback || PRIMARY_TILES === OSM_TILES);
  const errors = useRef(0);
  const t = useOsm ? OSM_TILES : PRIMARY_TILES;
  return (
    <TileLayer
      key={t.url}
      url={t.url}
      attribution={t.attribution}
      className={t.className}
      subdomains={t.subdomains}
      maxZoom={19}
      eventHandlers={
        useOsm
          ? undefined
          : {
              tileerror: () => {
                if (++errors.current >= 4) {
                  tileFallback = true;
                  setUseOsm(true);
                }
              },
            }
      }
    />
  );
}

function junctionColor(s: AppState, id: string): string {
  if (isJunctionPassed(s, id) || policeStatus(s, id) === 'LANE_CLEARED') return SEV_COLOR.CLEARED;
  const a = s.alerts[id];
  if (a && a.severity !== 'CLEARED') return SEV_COLOR[a.severity];
  return '#334155';
}

function AmbulanceMarker() {
  const t = useStore((s) => s.telemetry);
  const icon = useMemo(() => ambulanceIcon(t.heading_deg, t.emergency_active), [t.heading_deg, t.emergency_active]);
  return (
    <Marker position={[t.latitude, t.longitude]} icon={icon} zIndexOffset={1000}>
      <Tooltip direction="top" offset={[0, -18]}>
        {t.ambulance_id} • {Math.round(t.speed_kmh)} km/h • {t.current_segment_id}
      </Tooltip>
    </Marker>
  );
}

function JunctionMarker({ id, compact }: { id: string; compact?: boolean }) {
  const j = JUNCTIONS.find((x) => x.junction_id === id)!;
  const color = useStore((s) => junctionColor(s, id));
  const passed = useStore((s) => isJunctionPassed(s, id));
  const eta = useStore((s) => {
    const a = s.alerts[id];
    return a && a.severity !== 'CLEARED' ? a.eta_seconds : null;
  });
  const selected = useStore((s) => s.selectedJunctionId === id);
  const label = passed ? `${id} ✓` : eta != null ? `${id} • ${eta}s` : id;
  const icon = useMemo(() => junctionIcon(id, color, label, selected), [id, color, label, selected]);
  return (
    <Marker
      position={j.position}
      icon={icon}
      zIndexOffset={500}
      eventHandlers={compact ? undefined : { click: () => setState({ selectedJunctionId: id }) }}
    >
      <Tooltip direction="right" offset={[14, 0]}>
        {j.junction_name} × {j.cross_street}
      </Tooltip>
    </Marker>
  );
}

function UserMarker({ id, now, compact }: { id: string; now: number; compact?: boolean }) {
  const u = useStore((s) => s.roadUsers[id]);
  const vis = useStore((s) => userVisual(s, id, now));
  const selected = useStore((s) => s.selectedUserId === id);
  const icon = useMemo(() => userIcon(VISUAL_COLOR[vis], vis === 'IMMEDIATE', selected && !compact), [vis, selected, compact]);
  if (!u) return null;
  return (
    <Marker
      position={[u.latitude, u.longitude]}
      icon={icon}
      eventHandlers={compact ? undefined : { click: () => setState({ selectedUserId: id }) }}
    >
      <Tooltip direction="top" offset={[0, -8]}>
        {id} • {u.segment_id} • {Math.round(u.speed_kmh)} km/h
      </Tooltip>
    </Marker>
  );
}

function CorridorRibbon() {
  const t = useStore((s) => s.telemetry);
  const pts = useMemo(() => {
    if (!t.emergency_active) return [] as LatLng[];
    const s0 = ROUTE.project([t.latitude, t.longitude]);
    return ROUTE.slice(s0, s0 + CORRIDOR_AHEAD_M);
  }, [t.latitude, t.longitude, t.emergency_active]);
  if (pts.length < 2) return null;
  return (
    <>
      <LPolyline positions={pts} pathOptions={{ color: '#22d3ee', weight: 10, opacity: 0.45, className: 'cp-glow' }} />
      <LPolyline positions={pts} pathOptions={{ color: '#ef4444', weight: 4, opacity: 0.95 }} />
    </>
  );
}

function Follow() {
  const map = useMap();
  const follow = useStore((s) => s.followAmbulance);
  const t = useStore((s) => s.telemetry);
  useEffect(() => {
    if (follow) map.panTo([t.latitude, t.longitude], { animate: true });
  }, [follow, t.latitude, t.longitude, map]);
  return null;
}

function FitTo({ bounds }: { bounds: LatLng[] }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { padding: [24, 24] });
  }, []);
  return null;
}

function DeviceMarker() {
  const g = useStore((s) => s.deviceGps);
  const on = useStore((s) => s.gpsStreaming);
  const icon = useMemo(() => deviceIcon(), []);
  if (!g || !on) return null;
  return (
    <Marker position={[g.latitude, g.longitude]} icon={icon}>
      <Tooltip>Your browser GPS</Tooltip>
    </Marker>
  );
}

export function Legend() {
  const items: [string, string][] = [
    ['Immediate clearance', SEV_COLOR.IMMEDIATE_CLEARANCE],
    ['Directional / early', SEV_COLOR.DIRECTIONAL_APPROACH],
    ['Cleared (4s)', SEV_COLOR.CLEARED],
    ['Filtered out / idle', SEV_COLOR.FILTERED_OUT],
    ['Active corridor', '#06B6D4'],
  ];
  return (
    <div className="pointer-events-auto rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-2 text-[10px] text-slate-300">
      {items.map(([l, c]) => (
        <div key={l} className="flex items-center gap-1.5 py-0.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
          {l}
        </div>
      ))}
    </div>
  );
}

interface Props {
  /** Restrict to one segment's area (mobile live page). */
  focus?: LatLng[];
  compact?: boolean;
  className?: string;
}

export function CorridorMap({ focus, compact, className }: Props) {
  const now = useNow(500);
  const follow = useStore((s) => s.followAmbulance);
  const bounds = focus ?? ROUTE_WAYPOINTS;

  return (
    <div className={cx('relative h-full w-full overflow-hidden rounded-xl border border-slate-800', className)}>
      <MapContainer
        bounds={bounds as LatLngBoundsLiteral}
        className="h-full w-full"
        zoomControl={!compact}
        attributionControl
        preferCanvas={false}
      >
        <BaseTiles />
        <FitTo bounds={bounds} />
        {JUNCTIONS.map((j) => (
          <LPolyline key={`x-${j.junction_id}`} positions={j.cross_road_coords} pathOptions={{ color: '#475569', weight: 6, opacity: 0.9 }} />
        ))}
        <LPolyline positions={ROUTE_WAYPOINTS} pathOptions={{ color: '#64748b', weight: 3, dashArray: '6 8', opacity: 0.9 }} />
        <CorridorRibbon />
        {ROAD_USERS.map((u) => (
          <UserMarker key={u.user_id} id={u.user_id} now={now} compact={compact} />
        ))}
        {JUNCTIONS.map((j) => (
          <JunctionMarker key={j.junction_id} id={j.junction_id} compact={compact} />
        ))}
        <DeviceMarker />
        <AmbulanceMarker />
        {!compact && <Follow />}
      </MapContainer>

      {!compact && (
        <>
          <button
            onClick={() => setState({ followAmbulance: !follow })}
            className={cx(
              'absolute right-3 top-3 z-[500] inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold shadow-lg ring-1',
              follow ? 'bg-cyan-500/20 text-cyan-100 ring-cyan-400/60' : 'bg-slate-950/90 text-slate-200 ring-slate-700 hover:bg-slate-900',
            )}
          >
            <LocateFixed className="h-4 w-4" />
            {follow ? 'Following Ambulance' : 'Re-center on Ambulance'}
          </button>
          <div className="pointer-events-none absolute bottom-3 left-3 z-[500]">
            <Legend />
          </div>
        </>
      )}
    </div>
  );
}
