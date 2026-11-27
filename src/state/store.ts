// One store fed by WsEnvelope frames, whether they come from the live gateway or the sandbox engine.

import { useSyncExternalStore } from 'react';
import type {
  AmbulanceTelemetry,
  JunctionState,
  PipelineStats,
  RoadUserState,
  RoutedAlert,
  WsEnvelope,
} from '../types/clearpath';
import { AMBULANCE_ID, ROUTE_ID } from '../config/env';
import { JUNCTIONS, ROUTE, ROAD_USERS } from '../data/corridorData';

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

export interface AppState {
  mode: Mode;
  conn: ConnState;
  notice: string | null;
  telemetry: AmbulanceTelemetry;
  roadUsers: Record<string, RoadUserState>;
  junctions: Record<string, JunctionState>;
  /** Latest alert per recipient (road user id or junction id). */
  alerts: Record<string, StoredAlert>;
  /** First (send_sms_now) alert per recipient: what landed in their SMS inbox. */
  sms: Record<string, StoredAlert>;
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
    junctions: {},
    alerts: {},
    sms: {},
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
    followAmbulance: false,
    deviceGps: null,
    gpsStreaming: false,
  };
}

let state: AppState = initialState();
const listeners = new Set<() => void>();
let pending = false;

function notify() {
  if (pending) return;
  pending = true;
  queueMicrotask(() => {
    pending = false;
    listeners.forEach((l) => l());
  });
}

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  notify();
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

/** Clear stream-derived data (on reset or mode switch). */
export function clearStreamState() {
  setState({
    telemetry: initialTelemetry(),
    alerts: {},
    sms: {},
    stats: null,
    lastOutput: null,
    recentOutputs: [],
    lastInputRoadUser: null,
    lastInputTelemetry: null,
  });
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

export function ingest(env: WsEnvelope) {
  const items = Array.isArray(env.data) ? env.data : [env.data];
  for (const d of items) {
    if (!isObj(d)) continue;
    switch (env.type) {
      case 'TELEMETRY_TICK': {
        const t = d as unknown as AmbulanceTelemetry;
        state = { ...state, telemetry: t, lastInputTelemetry: t };
        break;
      }
      case 'ROAD_USERS_TICK': {
        const u = d as unknown as RoadUserState;
        state = { ...state, roadUsers: { ...state.roadUsers, [u.user_id]: u }, lastInputRoadUser: u };
        break;
      }
      case 'JUNCTION_UPDATE': {
        const j = d as unknown as JunctionState;
        state = { ...state, junctions: { ...state.junctions, [j.junction_id]: j } };
        break;
      }
      case 'ROUTED_ALERT': {
        const a = d as unknown as RoutedAlert;
        const stored: StoredAlert = { ...a, received_at: Date.now() };
        const sms = a.send_sms_now ? { ...state.sms, [a.recipient_id]: stored } : state.sms;
        state = {
          ...state,
          alerts: { ...state.alerts, [a.recipient_id]: stored },
          sms,
          lastOutput: a,
          recentOutputs: [a, ...state.recentOutputs].slice(0, 30),
        };
        break;
      }
      case 'PIPELINE_STATS': {
        state = { ...state, stats: d as unknown as PipelineStats };
        break;
      }
    }
  }
  notify();
}

// ---------------- derived helpers ----------------

export const CLEARED_HOLD_MS = 4000;

export type UserVisual = 'FILTERED' | 'IDLE' | 'EARLY' | 'DIRECTIONAL' | 'IMMEDIATE' | 'CLEARED';

export function userVisual(s: AppState, userId: string, now = Date.now()): UserVisual {
  const def = ROAD_USERS.find((u) => u.user_id === userId);
  if (def?.kind === 'CROSS') return 'FILTERED';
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

export function activeUserAlerts(s: AppState): number {
  return ROAD_USERS.filter((u) => {
    const a = s.alerts[u.user_id];
    return a && a.severity !== 'CLEARED';
  }).length;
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
