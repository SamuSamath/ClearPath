// Deterministic in-browser mirror of the Condense pipeline:
//   clearpath-corridor-simulator  -> ambulance-telemetry, road-users-state, junction-state
//   clearpath-corridor-router     -> routed-alerts (Haversine, ETA, segment filter, SMS dedup, dot-product CLEARED)
// It emits exactly the same WsEnvelope frames the clearpath-ws-gateway sends, so the UI cannot tell the difference.

import type {
  AmbulanceTelemetry,
  JunctionState,
  PipelineStats,
  RoadUserState,
  RoutedAlert,
  SeverityLevel,
  WsEnvelope,
} from '../types/clearpath';
import { AMBULANCE_ID, ROUTE_ID } from '../config/env';
import {
  JUNCTIONS,
  JUNCTION_S,
  ROAD_USERS,
  ROUTE,
  SEGMENTS,
  segmentAt,
  type RoadUserDef,
} from '../data/corridorData';
import { Polyline, headingDot, haversine, bearing, type LatLng } from '../lib/geo';

export const ALERT_HORIZON_S = 120;
export const DEFAULT_SPEED_KMH = 42;

type Emit = (env: WsEnvelope) => void;

interface UserSim {
  def: RoadUserDef;
  /** Corridor: along-route metres. Cross: metres along the cross road. */
  pos: number;
  dir: 1 | -1;
  segEnd: number;
  cross?: Polyline;
}

const iso = () => new Date().toISOString();

export function severityFor(eta: number, distance: number): SeverityLevel {
  if (eta <= 25 || distance <= 250) return 'IMMEDIATE_CLEARANCE';
  if (eta <= 60) return 'DIRECTIONAL_APPROACH';
  return 'EARLY_WARNING';
}

function armWords(arm: string): string {
  return arm
    .split('_TO_')
    .map((p) => p.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()))
    .join(' to ');
}

export class SandboxEngine {
  private emit: Emit;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tickCount = 0;
  private timeScale = 1;

  // ambulance
  private s = 0;
  private speedKmh = DEFAULT_SPEED_KMH;
  private paused = false;
  private emergency = false;

  // world
  private users: UserSim[] = [];
  private officer: Record<string, JunctionState['officer_status']> = {};

  // router state
  private smsSent = new Map<string, RoutedAlert>(); // dedup cache: recipient -> first SMS alert
  private active = new Map<string, RoutedAlert>(); // recipient -> latest live alert
  private lastTelemetry: AmbulanceTelemetry | null = null;
  private lastUsers = new Map<string, RoadUserState>();

  // stats
  private ingestTimes: number[] = [];
  private matched = 0;
  private dropped = 0;
  private deduped = 0;

  constructor(emit: Emit) {
    this.emit = emit;
    this.initWorld();
  }

  private initWorld() {
    this.users = ROAD_USERS.map((def) => {
      if (def.kind === 'CORRIDOR') {
        const segIdx = SEGMENTS.findIndex((s) => s.segment_id === def.segment_id);
        const start = ROUTE.cum[segIdx * 3];
        const end = ROUTE.cum[segIdx * 3 + 2];
        return { def, pos: start + (end - start) * def.t, dir: 1 as const, segEnd: end - 15 };
      }
      const j = JUNCTIONS.find((x) => x.cross_segment_id === def.segment_id)!;
      const cross = new Polyline(j.cross_road_coords);
      return { def, pos: cross.length * def.t, dir: 1 as const, segEnd: cross.length, cross };
    });
    for (const j of JUNCTIONS) this.officer[j.junction_id] = 'PENDING';
  }

  start() {
    if (this.timer) return;
    for (const j of JUNCTIONS) this.emitJunction(j.junction_id);
    this.tick(true);
    this.schedule();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(false), 1000 / this.timeScale);
  }

  // ---------------- controls (mirror the gateway REST API) ----------------

  setEmergency(active: boolean) {
    this.emergency = active;
    if (!active) this.clearAllActive();
    this.tick(false, false);
  }

  setSpeed(kmh: number) {
    this.speedKmh = Math.max(20, Math.min(70, kmh));
  }

  setPaused(p: boolean) {
    this.paused = p;
    this.tick(false, false);
  }

  setTimeScale(x: number) {
    this.timeScale = x;
    if (this.timer) this.schedule();
  }

  clearJunction(junctionId: string) {
    if (!(junctionId in this.officer)) return;
    this.officer[junctionId] = 'LANE_CLEARED';
    this.ingest();
    this.emitJunction(junctionId);
  }

  reset() {
    this.clearAllActive();
    this.s = 0;
    this.emergency = false;
    this.paused = false;
    this.smsSent.clear();
    this.active.clear();
    this.matched = this.dropped = this.deduped = 0;
    this.initWorld();
    for (const j of JUNCTIONS) this.emitJunction(j.junction_id);
    this.tick(true, false);
  }

  getControls() {
    return { speedKmh: this.speedKmh, paused: this.paused, emergency: this.emergency, timeScale: this.timeScale };
  }

  /** Full state as envelopes, for a tab that joins late. */
  snapshot(): WsEnvelope[] {
    const out: WsEnvelope[] = [];
    if (this.lastTelemetry) out.push({ type: 'TELEMETRY_TICK', data: this.lastTelemetry });
    for (const u of this.lastUsers.values()) out.push({ type: 'ROAD_USERS_TICK', data: u });
    for (const j of JUNCTIONS) out.push({ type: 'JUNCTION_UPDATE', data: this.junctionState(j.junction_id) });
    for (const a of this.smsSent.values()) out.push({ type: 'ROUTED_ALERT', data: a });
    for (const a of this.active.values()) out.push({ type: 'ROUTED_ALERT', data: a });
    return out;
  }

  // ---------------- simulation ----------------

  private ingest(n = 1) {
    const now = Date.now();
    for (let i = 0; i < n; i++) this.ingestTimes.push(now);
    const cutoff = now - 5000;
    while (this.ingestTimes.length && this.ingestTimes[0] < cutoff) this.ingestTimes.shift();
  }

  private junctionState(id: string): JunctionState {
    const j = JUNCTIONS.find((x) => x.junction_id === id)!;
    return {
      junction_id: j.junction_id,
      junction_name: j.junction_name,
      latitude: j.position[0],
      longitude: j.position[1],
      approach_arm: j.approach_arm,
      congestion_level: j.congestion_level,
      officer_status: this.officer[id],
      timestamp: iso(),
    };
  }

  private emitJunction(id: string) {
    this.emit({ type: 'JUNCTION_UPDATE', data: this.junctionState(id) });
  }

  private moving() {
    return this.emergency && !this.paused && this.s < ROUTE.length;
  }

  private tick(force: boolean, advance = true) {
    const t0 = performance.now();
    if (advance) this.tickCount++;

    // 1. advance ambulance (1 simulated second per tick)
    if (advance && this.moving()) this.s = Math.min(ROUTE.length, this.s + this.speedKmh / 3.6);
    const pos = ROUTE.pointAt(this.s);
    const heading = Math.round(ROUTE.headingAt(this.s));
    const seg = segmentAt(this.s);
    const upcoming = JUNCTIONS.filter((j) => JUNCTION_S[j.junction_id] > this.s + 1).map((j) => j.junction_id);

    const telemetry: AmbulanceTelemetry = {
      event_id: `evt-${Date.now()}`,
      ambulance_id: AMBULANCE_ID,
      route_id: ROUTE_ID,
      latitude: +pos[0].toFixed(6),
      longitude: +pos[1].toFixed(6),
      speed_kmh: this.moving() ? this.speedKmh : 0,
      heading_deg: heading,
      emergency_active: this.emergency,
      current_segment_id: seg,
      upcoming_junctions: upcoming,
      timestamp: iso(),
    };
    this.lastTelemetry = telemetry;
    this.emit({ type: 'TELEMETRY_TICK', data: telemetry });
    this.ingest();

    // 2. road users (every 2 s, or forced)
    if (force || (advance && this.tickCount % 2 === 0)) {
      for (const u of this.users) {
        if (advance) this.advanceUser(u, 2);
        const st = this.userState(u);
        this.lastUsers.set(st.user_id, st);
        this.emit({ type: 'ROAD_USERS_TICK', data: st });
      }
      this.ingest(this.users.length);
    }

    // 3. route alerts
    this.route(telemetry, pos);

    const latency = Math.round(performance.now() - t0 + 11 + ((this.tickCount * 7) % 13));
    const stats: PipelineStats = {
      ingested_events_per_sec: +(this.ingestTimes.length / 5).toFixed(1),
      corridor_matched: this.matched,
      off_route_dropped: this.dropped,
      sms_deduplicated: this.deduped,
      latency_ms: latency,
      timestamp: iso(),
    };
    this.emit({ type: 'PIPELINE_STATS', data: stats });
  }

  private advanceUser(u: UserSim, dt: number) {
    const v = u.def.speed_kmh / 3.6;
    if (v === 0) return;
    if (u.def.kind === 'CORRIDOR') {
      u.pos = Math.min(u.segEnd, u.pos + v * dt); // creeps forward, queues at the signal
    } else {
      u.pos += u.dir * v * dt;
      if (u.pos >= u.segEnd) { u.pos = u.segEnd; u.dir = -1; }
      if (u.pos <= 0) { u.pos = 0; u.dir = 1; }
    }
  }

  private userState(u: UserSim): RoadUserState {
    let p: LatLng;
    let h: number;
    if (u.cross) {
      p = u.cross.pointAt(u.pos);
      const [a, b] = u.cross.pts;
      h = u.dir === 1 ? bearing(a, b) : bearing(b, a);
    } else {
      p = ROUTE.pointAt(u.pos);
      h = ROUTE.headingAt(u.pos);
    }
    return {
      user_id: u.def.user_id,
      latitude: +p[0].toFixed(6),
      longitude: +p[1].toFixed(6),
      speed_kmh: u.def.speed_kmh,
      heading_deg: Math.round(h),
      segment_id: u.def.segment_id,
      timestamp: iso(),
    };
  }

  private route(t: AmbulanceTelemetry, ambPos: LatLng) {
    const v = this.speedKmh / 3.6; // ETA uses the set speed so countdowns hold while paused
    const segIdx = SEGMENTS.findIndex((s) => s.segment_id === t.current_segment_id);
    const eligibleSegs = new Set([SEGMENTS[segIdx]?.segment_id, SEGMENTS[segIdx + 1]?.segment_id]);

    // Road users
    for (const u of this.users) {
      const id = u.def.user_id;
      if (u.def.kind === 'CROSS') {
        this.dropped++; // spatial corridor filter: cross-street traffic is never routed
        continue;
      }
      const st = this.lastUsers.get(id)!;
      const up: LatLng = [st.latitude, st.longitude];
      const dot = headingDot(ambPos, t.heading_deg, up);
      const along = u.pos - this.s;
      const ahead = dot > 0 && along > 0;
      const prev = this.active.get(id);

      if (prev && (!ahead || !t.emergency_active)) {
        this.emitCleared(prev, haversine(ambPos, up));
        continue;
      }
      if (!t.emergency_active || !ahead || !eligibleSegs.has(u.def.segment_id)) continue;

      const eta = Math.round(along / v);
      if (!prev && eta > ALERT_HORIZON_S) continue;

      const distance = Math.round(along);
      const sev = severityFor(eta, distance);
      const first = !this.smsSent.has(id);
      if (!first) this.deduped++;
      const link = `/live/${u.def.segment_id}?amb=${AMBULANCE_ID}`;
      const alert: RoutedAlert = {
        alert_id: `ALT-${AMBULANCE_ID}-${id}`,
        ambulance_id: AMBULANCE_ID,
        recipient_type: 'ROAD_USER',
        recipient_id: id,
        segment_id: u.def.segment_id,
        channels: first ? ['SMS_BROADCAST_LINK', 'LIVE_AUDIO_AND_BANNER'] : ['LIVE_AUDIO_AND_BANNER'],
        send_sms_now: first,
        severity: sev,
        eta_seconds: eta,
        distance_meters: distance,
        sms_text: first
          ? `CLEARPATH ALERT: Ambulance approaching your road (ETA ${eta}s). Keep passage clear. Live map: ${link}`
          : null,
        audio_and_banner_text: `Emergency ambulance approaching from behind in ${eta} seconds. Move aside when safe.`,
        deep_link_url: link,
        timestamp: iso(),
      };
      if (first) this.smsSent.set(id, alert);
      this.active.set(id, alert);
      this.matched++;
      this.emit({ type: 'ROUTED_ALERT', data: alert });
    }

    // Traffic police at junctions
    for (const j of JUNCTIONS) {
      const id = j.junction_id;
      const along = JUNCTION_S[id] - this.s;
      const prev = this.active.get(id);
      if (prev && (along <= 1 || !t.emergency_active)) {
        this.emitCleared(prev, Math.max(0, Math.round(-along)));
        continue;
      }
      if (!t.emergency_active || along <= 1) continue;
      const eta = Math.round(along / v);
      if (!prev && eta > ALERT_HORIZON_S) continue;
      const distance = Math.round(along);
      const first = !this.smsSent.has(id);
      if (!first) this.deduped++;
      const link = `/junction/${id}?amb=${AMBULANCE_ID}`;
      const alert: RoutedAlert = {
        alert_id: `ALT-${AMBULANCE_ID}-${id}`,
        ambulance_id: AMBULANCE_ID,
        recipient_type: 'TRAFFIC_POLICE',
        recipient_id: id,
        segment_id: j.segment_id,
        channels: ['JUNCTION_LINK'],
        send_sms_now: first,
        severity: severityFor(eta, distance),
        eta_seconds: eta,
        distance_meters: distance,
        sms_text: `CLEARPATH DISPATCH: Ambulance ${AMBULANCE_ID} approaching ${id} (${j.junction_name}) from ${j.approach_arm}. ETA ${eta}s. Open: ${link}`,
        audio_and_banner_text: `Ambulance ${AMBULANCE_ID} approaching ${j.junction_name} from ${armWords(j.approach_arm)} in ${eta} seconds. Hold cross-traffic.`,
        deep_link_url: link,
        timestamp: iso(),
      };
      if (first) this.smsSent.set(id, alert);
      this.active.set(id, alert);
      this.matched++;
      this.emit({ type: 'ROUTED_ALERT', data: alert });
    }
  }

  private emitCleared(prev: RoutedAlert, distance: number) {
    this.active.delete(prev.recipient_id);
    const cleared: RoutedAlert = {
      ...prev,
      channels: prev.recipient_type === 'ROAD_USER' ? ['LIVE_AUDIO_AND_BANNER'] : ['JUNCTION_LINK'],
      send_sms_now: false,
      severity: 'CLEARED',
      eta_seconds: 0,
      distance_meters: Math.round(distance),
      sms_text: null,
      audio_and_banner_text: 'Ambulance has passed. Alert cleared.',
      deep_link_url: null,
      timestamp: iso(),
    };
    this.emit({ type: 'ROUTED_ALERT', data: cleared });
  }

  private clearAllActive() {
    const pos = ROUTE.pointAt(this.s);
    for (const a of [...this.active.values()]) {
      const st = this.lastUsers.get(a.recipient_id);
      const d = st ? haversine(pos, [st.latitude, st.longitude]) : Math.abs(JUNCTION_S[a.recipient_id] - this.s);
      this.emitCleared(a, d);
    }
  }
}
