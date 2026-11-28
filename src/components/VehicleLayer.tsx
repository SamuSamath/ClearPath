// Vehicles on the map, drawn so they always sit on the road they are driving on.
//
// Every incoming position (sandbox or live gateway) is projected onto its path: the corridor route
// for SEG-xx traffic and the ambulance, the cross-street line for CROSS-xx traffic. Between samples
// the marker glides ALONG that path (interpolating distance-along-path, not lat/lng), so it follows
// every bend instead of cutting corners, and GPS jitter never pulls it off the road. A small sideways
// offset (up to PULL_ASIDE_SHOW_M) is kept so vehicles that pulled aside for the ambulance show it.
//
// Road users are drawn as canvas circle markers driven imperatively from one requestAnimationFrame
// loop, outside React, so thousands of them stay smooth.

import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { Marker, Tooltip, useMap } from 'react-leaflet';
import { CROSS_ROADS, ROUTE, isOffRouteSegment } from '../data/corridorData';
import { getState, setState, subscribe, userVisual, useStore, type UserVisual } from '../state/store';
import { offsetPoint, type LatLng, type Polyline } from '../lib/geo';
import { VISUAL_COLOR } from '../lib/ui';
import { ambulanceIcon } from './mapIcons';

/** Sideways offsets up to this are real (pulling aside) and drawn. */
const PULL_ASIDE_SHOW_M = 8;
/** Offsets up to this are treated as GPS noise and snapped onto the path. Beyond it, draw raw. */
const SNAP_M = 60;
/** A jump longer than this along the path is a teleport (loop re-entry, reset): no glide. */
const TELEPORT_M = 150;

export class PathTrack {
  private fromS = 0;
  private fromOff = 0;
  private toS = 0;
  private toOff = 0;
  private t0 = 0;
  private dur = 1;
  private lastAt = 0;
  private interval: number;
  private started = false;
  raw: LatLng | null = null;
  path: Polyline | null;

  constructor(path: Polyline | null, defaultIntervalMs: number) {
    this.path = path;
    this.interval = defaultIntervalMs;
  }

  /** Feed a new reported position. */
  sample(p: LatLng, now: number) {
    if (!this.path) {
      this.raw = p;
      return;
    }
    const { s, offset } = this.path.locate(p);
    const abs = Math.abs(offset);
    if (abs > SNAP_M) {
      this.raw = p; // genuinely off this path: show where it really is
      return;
    }
    this.raw = null;
    const off = abs <= PULL_ASIDE_SHOW_M ? offset : 0;
    if (!this.started) {
      this.started = true;
      this.fromS = this.toS = s;
      this.fromOff = this.toOff = off;
      this.t0 = now;
      this.dur = 1;
      this.lastAt = now;
      return;
    }
    const gap = now - this.lastAt;
    this.lastAt = now;
    if (gap > 50 && gap < 10000) this.interval = this.interval * 0.6 + gap * 0.4;
    const cur = this.at(now);
    if (Math.abs(s - cur.s) > TELEPORT_M) {
      this.fromS = s;
      this.fromOff = off;
    } else {
      this.fromS = cur.s;
      this.fromOff = cur.off;
    }
    this.toS = s;
    this.toOff = off;
    this.t0 = now;
    this.dur = Math.max(250, Math.min(4000, this.interval));
  }

  private at(now: number) {
    const k = Math.max(0, Math.min(1, (now - this.t0) / this.dur));
    return { s: this.fromS + (this.toS - this.fromS) * k, off: this.fromOff + (this.toOff - this.fromOff) * k, k };
  }

  /** Position and heading to draw at `now`. `moving` is false once the glide has finished. */
  frame(now: number): { p: LatLng; heading: number | null; off: number; moving: boolean } | null {
    if (this.raw || !this.path) return this.raw ? { p: this.raw, heading: null, off: 0, moving: false } : null;
    if (!this.started) return null;
    const { s, off, k } = this.at(now);
    const h = this.path.headingAt(s);
    let p = this.path.pointAt(s);
    if (Math.abs(off) > 0.05) p = offsetPoint(p, h - 90, off);
    return { p, heading: h, off, moving: k < 1 };
  }
}

function pathFor(segmentId: string | undefined): Polyline | null {
  if (!segmentId) return null;
  if (!isOffRouteSegment(segmentId)) return ROUTE;
  return CROSS_ROADS[segmentId] ?? null;
}

interface Dot {
  m: L.CircleMarker;
  track: PathTrack;
  seg: string;
  last: unknown;
  vis: UserVisual;
  aside: boolean;
  sel: boolean;
}

export function VehicleLayer({ compact }: { compact?: boolean }) {
  const map = useMap();

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.4 });
    const group = L.layerGroup().addTo(map);
    const dots = new Map<string, Dot>();
    let raf = 0;
    let frameNo = 0;

    const style = (d: Dot) => {
      const color = VISUAL_COLOR[d.vis];
      d.m.setStyle({
        fillColor: color,
        color: d.sel ? '#e2e8f0' : d.aside ? '#22d3ee' : '#020617',
        weight: d.sel ? 3 : 2,
      });
      d.m.setRadius(d.sel ? 8 : 6);
    };

    const sync = () => {
      const s = getState();
      const now = Date.now();
      const t = performance.now();
      const interval = 2000 / (s.timeScale || 1);
      const seen = new Set<string>();
      for (const id of s.userIds) {
        const u = s.roadUsers[id];
        if (!u) continue;
        seen.add(id);
        let d = dots.get(id);
        if (!d || d.seg !== u.segment_id) {
          if (d) group.removeLayer(d.m);
          const m = L.circleMarker([u.latitude, u.longitude], {
            renderer,
            radius: 6,
            weight: 2,
            color: '#020617',
            fillColor: VISUAL_COLOR.IDLE,
            fillOpacity: 1,
            interactive: true,
            bubblingMouseEvents: false,
          });
          m.bindTooltip(
            () => {
              const cur = getState().roadUsers[id];
              const aside = dots.get(id)?.aside;
              return cur ? `${id} • ${cur.segment_id} • ${Math.round(cur.speed_kmh)} km/h${aside ? ' • pulled aside' : ''}` : id;
            },
            { direction: 'top', offset: [0, -6] },
          );
          if (!compact) m.on('click', () => setSelected(id));
          m.addTo(group);
          d = { m, track: new PathTrack(pathFor(u.segment_id), interval), seg: u.segment_id, last: null, vis: 'IDLE', aside: false, sel: false };
          dots.set(id, d);
        }
        if (d.last !== u) {
          d.last = u;
          d.track.sample([u.latitude, u.longitude], t);
        }
        const vis = userVisual(s, id, now);
        const sel = !compact && s.selectedUserId === id;
        if (vis !== d.vis || sel !== d.sel) {
          d.vis = vis;
          d.sel = sel;
          style(d);
          if (sel) d.m.bringToFront();
        }
      }
      for (const [id, d] of dots) {
        if (!seen.has(id)) {
          group.removeLayer(d.m);
          dots.delete(id);
        }
      }
    };

    const setSelected = (id: string) => setState({ selectedUserId: id });

    const loop = () => {
      raf = requestAnimationFrame(loop);
      frameNo++;
      // Above ~800 dots, redraw at 30 fps: still smooth, half the canvas work.
      if (dots.size > 800 && frameNo % 2) return;
      const t = performance.now();
      const pulse = 6 + 2 * (0.5 + 0.5 * Math.sin(t / 140));
      for (const d of dots.values()) {
        const f = d.track.frame(t);
        if (!f) continue;
        if (f.moving || frameNo < 3) d.m.setLatLng(f.p);
        const aside = Math.abs(f.off) > 2;
        if (aside !== d.aside) {
          d.aside = aside;
          style(d);
        }
        if (d.vis === 'IMMEDIATE' && !d.sel) d.m.setRadius(pulse);
      }
    };

    sync();
    const unsub = subscribe(sync);
    const clock = setInterval(sync, 500); // lets the 4 s CLEARED hold expire without new frames
    raf = requestAnimationFrame(loop);
    return () => {
      unsub();
      clearInterval(clock);
      cancelAnimationFrame(raf);
      group.remove();
      // When the whole map unmounts first, removing our paths queues a canvas redraw on a renderer that
      // has already dropped its context. Cancel it so it cannot fire.
      const r = renderer as unknown as { _redrawRequest?: number | null };
      if (r._redrawRequest) L.Util.cancelAnimFrame(r._redrawRequest);
      r._redrawRequest = null;
    };
  }, [map, compact]);

  return null;
}

/** The ambulance glides along the corridor route between telemetry ticks and turns with the road. */
export function AmbulanceMarker() {
  const ref = useRef<L.Marker | null>(null);
  const active = useStore((s) => s.telemetry.emergency_active);
  const label = useStore((s) => `${s.telemetry.ambulance_id} • ${Math.round(s.telemetry.speed_kmh)} km/h • ${s.telemetry.current_segment_id}`);
  const initial = useMemo(() => {
    const t = getState().telemetry;
    return [t.latitude, t.longitude] as LatLng;
  }, []);
  const icon = useMemo(() => ambulanceIcon(getState().telemetry.heading_deg, active), [active]);

  useEffect(() => {
    const track = new PathTrack(ROUTE, 1000);
    let last: unknown = null;
    let lastHeading = getState().telemetry.heading_deg;
    const sync = () => {
      const t = getState().telemetry;
      if (t === last) return;
      last = t;
      lastHeading = t.heading_deg;
      track.sample([t.latitude, t.longitude], performance.now());
    };
    sync();
    const unsub = subscribe(sync);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const m = ref.current;
      const f = track.frame(performance.now());
      if (!m || !f) return;
      m.setLatLng(f.p);
      const svg = m.getElement()?.querySelector('svg');
      if (svg) svg.style.transform = `rotate(${Math.round(f.heading ?? lastHeading)}deg)`;
    };
    raf = requestAnimationFrame(loop);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <Marker ref={ref} position={initial} icon={icon} zIndexOffset={1000}>
      <Tooltip direction="top" offset={[0, -18]}>
        {label}
      </Tooltip>
    </Marker>
  );
}
