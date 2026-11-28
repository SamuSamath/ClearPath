// One store fed by WsEnvelope frames, whether they come from the live gateway or the sandbox engine.
//
// Scaling notes (road users can number in the thousands):
//  - Entity maps (roadUsers, alerts, sms, junctions) are keyed by id. Frames arriving in the same
//    microtask are folded into ONE copy of each touched map (copy-on-first-write per flush), instead
//    of one full-object copy per frame, so a burst of N updates costs O(N + map size), not O(N * size).
//  - Subscribers are notified once per flush.
//  - `userIds` only changes identity when a user appears or disappears, so lists keyed on it do not
//    re-render on every position tick.
//  - Derived counts are memoised on the identity of the maps they read.
//  - The message log only records message events (SMS sends, severity changes, clearances, officer
//    acknowledgements), not every once-per-second countdown tick, and is capped.

import { useSyncExternalStore } from 'react';
import type {
  AmbulanceTelemetry,
  DeliveryChannel,
  InitialSnapshot,
  JunctionState,
  PipelineStats,
  RoadUserState,
  RoutedAlert,
  SeverityLevel,
  WsEnvelope,
} from '../types/clearpath';
import { AMBULANCE_ID, ROUTE_ID } from '../config/env';
import { JUNCTIONS, JUNCTION_FOR_SEGMENT, ROUTE, isOffRouteSegment } from '../data/corridorData';

export type Mode = 'LIVE' | 'SANDBOX';
export type ConnState = 'CONNECTING' | 'OPEN' | 'CLOSED';

export interface StoredAlert extends RoutedAlert {
  received_at: number;
}

export interface DeviceGps {
  latitude: number;
  longitude: number;
  accuracy: number;
  heading: number | null;
  speed_kmh: number | null;
  timestamp: string;
}

export type LogKind = SeverityLevel | 'LANE_CLEARED';

/** One row of the junction alerts and messages dashboard. */
export interface LogEntry {
  seq: number;
  at: number;
  kind: LogKind;
  recipient_type: 'ROAD_USER' | 'TRAFFIC_POLICE';
  recipient_id: string;
  /** Junction this message belongs to (the officer's junction, or the one the user's segment leads to). */
  junction_id: string | null;
  segment_id: string;
  channels: DeliveryChannel[];
  sms: boolean;
  text: string;
  eta_seconds: number | null;
  distance_meters: number | null;
  deep_link_url: string | null;
  alert_id: string | null;
}

export const MESSAGE_LOG_MAX = 3000;

export interface AppState {
  mode: Mode;
  conn: ConnState;
  notice: string | null;
  telemetry: AmbulanceTelemetry;
  roadUsers: Record<string, RoadUserState>;
  /** All known road-user ids, sorted. Identity changes only when the set changes. */
  userIds: string[];
  junctions: Record<string, JunctionState>;
  /** Latest alert per recipient (road user id or junction id). */
  alerts: Record<string, StoredAlert>;
  /** First (send_sms_now) alert per recipient: what landed in their SMS inbox. */
  sms: Record<string, StoredAlert>;
  /** Message events, oldest first, capped at MESSAGE_LOG_MAX. */
  messageLog: LogEntry[];
  stats: PipelineStats | null;
  lastInputTelemetry: AmbulanceTelemetry | null;
  lastInputRoadUser: RoadUserState | null;
  lastOutput: RoutedAlert | null;
  recentOutputs: RoutedAlert[];
  // UI / controls
  voiceOn: boolean;
  inspectorOpen: boolean;
  selectedJunctionId: string | null;
  selectedUserId: string;
  speedKmh: number;
  paused: boolean;
  timeScale: number;
  crowd: number;
  followAmbulance: boolean;
  deviceGps: DeviceGps | null;
  gpsStreaming: boolean;
}

const start = ROUTE.pointAt(0);

function initialTelemetry(): AmbulanceTelemetry {
  return {
    event_id: 'evt-init',
    ambulance_id: AMBULANCE_ID,
    route_id: ROUTE_ID,
    latitude: start[0],
    longitude: start[1],
    speed_kmh: 0,
    heading_deg: Math.round(ROUTE.headingAt(0)),
    emergency_active: false,
    current_segment_id: 'SEG-01',
    upcoming_junctions: JUNCTIONS.map((j) => j.junction_id),
    timestamp: new Date().toISOString(),
  };
}

function initialState(): AppState {
  return {
    mode: 'SANDBOX',
    conn: 'CONNECTING',
    notice: null,
    telemetry: initialTelemetry(),
    roadUsers: {},
    userIds: [],
    junctions: {},
    alerts: {},
    sms: {},
    messageLog: [],
    stats: null,
    lastInputTelemetry: null,
    lastInputRoadUser: null,
    lastOutput: null,
    recentOutputs: [],
    voiceOn: false,
    inspectorOpen: false,
    selectedJunctionId: null,
    selectedUserId: 'USR-204',
    speedKmh: 42,
    paused: false,
    timeScale: 1,
    crowd: 0,
    followAmbulance: false,
    deviceGps: null,
    gpsStreaming: false,
  };
}

let state: AppState = initialState();
const listeners = new Set<() => void>();
let pending = false;

// Maps already copied during the current flush window (safe to mutate in place until notify runs).
const draft = { roadUsers: false, alerts: false, sms: false, junctions: false, log: false };
let newUserSeen = false;
let logSeq = 0;
/** recipient -> last severity written to the log, so countdown ticks are not logged. */
const loggedSeverity = new Map<string, SeverityLevel>();

/** Named brief users (USR-…) first, then synthetic ones, each in id order. */
function sortIds(ids: string[]): string[] {
  return ids.sort((a, b) => {
    const sa = a.startsWith('SYN-');
    const sb = b.startsWith('SYN-');
    return sa === sb ? (a < b ? -1 : a > b ? 1 : 0) : sa ? 1 : -1;
  });
}

function notify() {
  if (pending) return;
  pending = true;
  queueMicrotask(() => {
    pending = false;
    if (newUserSeen) {
      newUserSeen = false;
      state = { ...state, userIds: sortIds(Object.keys(state.roadUsers)) };
    }
    draft.roadUsers = draft.alerts = draft.sms = draft.junctions = draft.log = false;
    listeners.forEach((l) => l());
  });
}

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  // A patch that replaces a map hands us a fresh object we do not own yet.
  if ('roadUsers' in p) draft.roadUsers = false;
  if ('alerts' in p) draft.alerts = false;
  if ('sms' in p) draft.sms = false;
  if ('junctions' in p) draft.junctions = false;
  if ('messageLog' in p) draft.log = false;
  notify();
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

function own<K extends 'roadUsers' | 'alerts' | 'sms' | 'junctions'>(key: K): AppState[K] {
  if (!draft[key]) {
    state = { ...state, [key]: { ...state[key] } };
    draft[key] = true;
  }
  return state[key];
}

function ownLog(): LogEntry[] {
  if (!draft.log) {
    state = { ...state, messageLog: state.messageLog.slice() };
    draft.log = true;
  }
  return state.messageLog;
}

function pushLog(e: Omit<LogEntry, 'seq'>) {
  const log = ownLog();
  log.push({ ...e, seq: ++logSeq });
  if (log.length > MESSAGE_LOG_MAX + 200) log.splice(0, log.length - MESSAGE_LOG_MAX);
}

/** Clear stream-derived data (on reset or mode switch). */
export function clearStreamState() {
  loggedSeverity.clear();
  setState({
    telemetry: initialTelemetry(),
    alerts: {},
    sms: {},
    messageLog: [],
    stats: null,
    lastOutput: null,
    recentOutputs: [],
    lastInputRoadUser: null,
    lastInputTelemetry: null,
  });
}

export function clearRoadUsers() {
  setState({ roadUsers: {}, userIds: [] });
}

/** Drop synthetic users above the new crowd size (SYN-0001.. are numbered from 1). */
export function applyCrowdSize(n: number) {
  const drop = state.userIds.filter((id) => id.startsWith('SYN-') && Number(id.slice(4)) > n);
  if (!drop.length) {
    setState({ crowd: n });
    return;
  }
  const users = { ...state.roadUsers };
  const alerts = { ...state.alerts };
  const sms = { ...state.sms };
  for (const id of drop) {
    delete users[id];
    delete alerts[id];
    delete sms[id];
    loggedSeverity.delete(id);
  }
  setState({ crowd: n, roadUsers: users, alerts, sms, userIds: sortIds(Object.keys(users)) });
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

function junctionOf(a: RoutedAlert): string | null {
  if (a.recipient_type === 'TRAFFIC_POLICE') return a.recipient_id;
  return JUNCTION_FOR_SEGMENT[a.segment_id] ?? null;
}

function logAlert(a: RoutedAlert, at: number) {
  const prev = loggedSeverity.get(a.recipient_id);
  if (!a.send_sms_now && prev === a.severity) return; // a countdown tick, not a new message
  loggedSeverity.set(a.recipient_id, a.severity);
  pushLog({
    at,
    kind: a.severity,
    recipient_type: a.recipient_type,
    recipient_id: a.recipient_id,
    junction_id: junctionOf(a),
    segment_id: a.segment_id,
    channels: a.channels,
    sms: a.send_sms_now,
    text: a.send_sms_now && a.sms_text ? a.sms_text : a.audio_and_banner_text,
    eta_seconds: a.severity === 'CLEARED' ? null : a.eta_seconds,
    distance_meters: a.distance_meters,
    deep_link_url: a.deep_link_url,
    alert_id: a.alert_id,
  });
}

/** Replace the stream state with a gateway snapshot (sent once on connect). Alerts keep only the latest per recipient. */
function hydrateSnapshot(snap: InitialSnapshot) {
  const roadUsers: Record<string, RoadUserState> = {};
  for (const u of snap.roadUsers ?? []) roadUsers[u.user_id] = u;
  const junctions: Record<string, JunctionState> = {};
  for (const j of snap.junctions ?? []) junctions[j.junction_id] = j;
  const alerts: AppState['alerts'] = {};
  const now = Date.now();
  for (const a of snap.alerts ?? []) alerts[a.recipient_id] = { ...a, received_at: now };
  const sms = snap.smsAlerts && Object.fromEntries(Object.entries(snap.smsAlerts).map(([id, a]) => [id, { ...a, received_at: now }]));
  setState({
    telemetry: snap.ambulance ?? state.telemetry,
    lastInputTelemetry: snap.ambulance ?? state.lastInputTelemetry,
    roadUsers,
    userIds: sortIds(Object.keys(roadUsers)),
    junctions,
    alerts,
    ...(sms && { sms }),
    stats: snap.stats ?? state.stats,
  });
}

export function ingest(env: WsEnvelope) {
  const items = Array.isArray(env.data) ? env.data : [env.data];
  if (!items.length) return;
  const now = Date.now();
  switch (env.type) {
    case 'TELEMETRY_TICK': {
      const t = items[items.length - 1];
      if (isObj(t)) state = { ...state, telemetry: t as unknown as AmbulanceTelemetry, lastInputTelemetry: t as unknown as AmbulanceTelemetry };
      break;
    }
    case 'ROAD_USERS_TICK': {
      const users = own('roadUsers');
      let last: RoadUserState | null = null;
      for (const d of items) {
        if (!isObj(d) || typeof d.user_id !== 'string') continue;
        const u = d as unknown as RoadUserState;
        if (!(u.user_id in users)) newUserSeen = true;
        users[u.user_id] = u;
        last = u;
      }
      if (last) state = { ...state, lastInputRoadUser: last };
      break;
    }
    case 'JUNCTION_UPDATE': {
      const junctions = own('junctions');
      for (const d of items) {
        if (!isObj(d) || typeof d.junction_id !== 'string') continue;
        const j = d as unknown as JunctionState;
        const before = junctions[j.junction_id];
        junctions[j.junction_id] = j;
        if (j.officer_status === 'LANE_CLEARED' && before?.officer_status !== 'LANE_CLEARED' && before) {
          pushLog({
            at: now,
            kind: 'LANE_CLEARED',
            recipient_type: 'TRAFFIC_POLICE',
            recipient_id: j.junction_id,
            junction_id: j.junction_id,
            segment_id: JUNCTIONS.find((x) => x.junction_id === j.junction_id)?.segment_id ?? '',
            channels: ['JUNCTION_LINK'],
            sms: false,
            text: `Officer at ${j.junction_name} confirmed the lane is cleared.`,
            eta_seconds: null,
            distance_meters: null,
            deep_link_url: null,
            alert_id: null,
          });
        }
      }
      break;
    }
    case 'ROUTED_ALERT': {
      const alerts = own('alerts');
      let sms: AppState['sms'] | null = null;
      const fresh: RoutedAlert[] = [];
      for (const d of items) {
        if (!isObj(d) || typeof d.recipient_id !== 'string') continue;
        const a = d as unknown as RoutedAlert;
        const stored: StoredAlert = { ...a, received_at: now };
        alerts[a.recipient_id] = stored;
        if (a.send_sms_now) {
          sms ??= own('sms');
          sms[a.recipient_id] = stored;
        }
        logAlert(a, now);
        fresh.push(a);
      }
      if (fresh.length) {
        const recent = fresh.length >= 30 ? fresh.slice(-30).reverse() : [...fresh.reverse(), ...state.recentOutputs].slice(0, 30);
        state = { ...state, lastOutput: recent[0], recentOutputs: recent };
      }
      break;
    }
    case 'PIPELINE_STATS': {
      const st = items[items.length - 1];
      if (isObj(st)) state = { ...state, stats: st as unknown as PipelineStats };
      break;
    }
    case 'INITIAL_SNAPSHOT': {
      if (isObj(env.data)) hydrateSnapshot(env.data as unknown as InitialSnapshot);
      break;
    }
  }
  notify();
}

// ---------------- derived helpers ----------------

export const CLEARED_HOLD_MS = 4000;

/** Memoise a derivation on the identity of its inputs. */
function memo<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  let last: A | null = null;
  let out: R;
  return (...a: A) => {
    if (last && last.length === a.length && last.every((x, i) => x === a[i])) return out;
    last = a;
    out = fn(...a);
    return out;
  };
}

export function isOffRouteUser(s: AppState, userId: string): boolean {
  return isOffRouteSegment(s.roadUsers[userId]?.segment_id);
}

export type UserVisual = 'FILTERED' | 'IDLE' | 'EARLY' | 'DIRECTIONAL' | 'IMMEDIATE' | 'CLEARED';

export function userVisual(s: AppState, userId: string, now = Date.now()): UserVisual {
  if (isOffRouteUser(s, userId)) return 'FILTERED';
  const a = s.alerts[userId];
  if (!a) return 'IDLE';
  switch (a.severity) {
    case 'CLEARED':
      return now - a.received_at < CLEARED_HOLD_MS ? 'CLEARED' : 'IDLE';
    case 'IMMEDIATE_CLEARANCE':
      return 'IMMEDIATE';
    case 'DIRECTIONAL_APPROACH':
      return 'DIRECTIONAL';
    default:
      return 'EARLY';
  }
}

const countActiveUserAlerts = memo((alerts: AppState['alerts']) => {
  let n = 0;
  for (const id in alerts) {
    const a = alerts[id];
    if (a.recipient_type === 'ROAD_USER' && a.severity !== 'CLEARED') n++;
  }
  return n;
});

export function activeUserAlerts(s: AppState): number {
  return countActiveUserAlerts(s.alerts);
}

const countCorridorUsers = memo((ids: string[]) => {
  const users = state.roadUsers;
  let corridor = 0;
  for (const id of ids) if (!isOffRouteSegment(users[id]?.segment_id)) corridor++;
  return { total: ids.length, corridor, offRoute: ids.length - corridor };
});

/** Total, in-corridor and off-route user counts. Recomputed only when the user set changes. */
export function userCounts(s: AppState) {
  // Segment membership is fixed per user, so keying on userIds (not every position tick) is enough.
  return countCorridorUsers(s.userIds);
}

export type PoliceStatus = 'IDLE' | 'ALERTED' | 'LANE_CLEARED';

export function policeStatus(s: AppState, junctionId: string): PoliceStatus {
  if (s.junctions[junctionId]?.officer_status === 'LANE_CLEARED') return 'LANE_CLEARED';
  if (s.sms[junctionId] || s.alerts[junctionId]) return 'ALERTED';
  return 'IDLE';
}

export function junctionsPreAlerted(s: AppState): number {
  return JUNCTIONS.filter((j) => policeStatus(s, j.junction_id) !== 'IDLE').length;
}

export function isJunctionPassed(s: AppState, junctionId: string): boolean {
  return !s.telemetry.upcoming_junctions.includes(junctionId);
}
