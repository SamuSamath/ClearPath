// Two interchangeable sources behind one control API:
//  - LIVE: WebSocket to clearpath-ws-gateway + REST actions
//  - SANDBOX: SandboxEngine in the browser, shared across tabs with BroadcastChannel so a deep-link tab
//    opened from the Control Tower follows the same simulation (and its "lane cleared" click reaches it).

import type { WsEnvelope } from '../types/clearpath';
import { API_BASE_URL, WS_URL } from '../config/env';
import { SandboxEngine } from './sandboxEngine';
import { applyCrowdSize, clearRoadUsers, clearStreamState, getState, ingest, setState, type DeviceGps, type Mode } from '../state/store';

export interface Controls {
  setEmergency(active: boolean): void;
  clearJunction(junctionId: string, clearedBy?: string): void;
  setSpeed(kmh: number): void;
  setPaused(p: boolean): void;
  reset(): void;
  pushGps(g: DeviceGps): void;
  setTimeScale(x: number): void;
  /** Sandbox load test: number of extra synthetic vehicles. */
  setCrowd(n: number): void;
}

interface Source extends Controls {
  stop(): void;
}

// ---------------- Sandbox ----------------

type BcMsg =
  | { kind: 'env'; from: string; env: WsEnvelope; controls: ReturnType<SandboxEngine['getControls']> }
  | { kind: 'hello'; from: string }
  | { kind: 'snapshot'; to: string; envs: WsEnvelope[] }
  | { kind: 'action'; from: string; action: string; args: unknown[] }
  | { kind: 'reset'; from: string };

const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

class SandboxSource implements Source {
  private engine: SandboxEngine | null = null;
  private bc: BroadcastChannel | null = null;
  private role: 'PENDING' | 'LEADER' | 'FOLLOWER' = 'PENDING';
  private leaderId: string | null = null;
  private lastLeaderMsg = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private electTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    try {
      this.bc = new BroadcastChannel('clearpath-sandbox');
      this.bc.onmessage = (e) => this.onBc(e.data as BcMsg);
    } catch {
      this.bc = null;
    }
    setState({ conn: 'CONNECTING' });
    if (!this.bc) {
      this.becomeLeader();
      return;
    }
    this.bc.postMessage({ kind: 'hello', from: TAB_ID } satisfies BcMsg);
    this.electTimer = setTimeout(() => {
      if (this.role === 'PENDING') this.becomeLeader();
    }, 700);
    this.watchdog = setInterval(() => {
      if (this.role === 'FOLLOWER' && Date.now() - this.lastLeaderMsg > 3500) this.becomeLeader();
    }, 1000);
  }

  private becomeLeader() {
    this.role = 'LEADER';
    this.leaderId = TAB_ID;
    const s = getState();
    this.engine = new SandboxEngine((env) => {
      ingest(env);
      this.bc?.postMessage({ kind: 'env', from: TAB_ID, env, controls: this.engine!.getControls() } satisfies BcMsg);
    });
    this.engine.setSpeed(s.speedKmh);
    this.engine.setTimeScale(s.timeScale);
    if (s.crowd) this.engine.setCrowd(s.crowd);
    this.engine.start();
    setState({ conn: 'OPEN', paused: false });
  }

  private onBc(m: BcMsg) {
    if (m.kind === 'hello') {
      if (this.role === 'LEADER' && this.engine) {
        this.bc?.postMessage({ kind: 'snapshot', to: m.from, envs: this.engine.snapshot() } satisfies BcMsg);
      }
      return;
    }
    if (m.kind === 'snapshot') {
      if (m.to === TAB_ID && this.role !== 'LEADER') m.envs.forEach(ingest);
      return;
    }
    if (m.kind === 'env') {
      if (this.role === 'LEADER') {
        // Two leaders: the older id wins, the other steps down.
        if (m.from < TAB_ID) this.stepDown(m.from);
        else return;
      }
      if (this.role === 'PENDING') {
        this.role = 'FOLLOWER';
        setState({ conn: 'OPEN' });
      }
      this.leaderId = m.from;
      this.lastLeaderMsg = Date.now();
      ingest(m.env);
      const s = getState();
      if (s.speedKmh !== m.controls.speedKmh || s.paused !== m.controls.paused || s.timeScale !== m.controls.timeScale) {
        setState({ speedKmh: m.controls.speedKmh, paused: m.controls.paused, timeScale: m.controls.timeScale });
      }
      if (s.crowd !== m.controls.crowd) applyCrowdSize(m.controls.crowd);
      return;
    }
    if (m.kind === 'reset') {
      if (this.role !== 'LEADER') clearStreamState();
      return;
    }
    if (m.kind === 'action' && this.role === 'LEADER' && this.engine) {
      this.apply(m.action, m.args);
    }
  }

  private stepDown(leader: string) {
    this.engine?.stop();
    this.engine = null;
    this.role = 'FOLLOWER';
    this.leaderId = leader;
    this.bc?.postMessage({ kind: 'hello', from: TAB_ID } satisfies BcMsg);
  }

  private apply(action: string, args: unknown[]) {
    const e = this.engine!;
    switch (action) {
      case 'setEmergency': e.setEmergency(args[0] as boolean); break;
      case 'clearJunction': e.clearJunction(args[0] as string); break;
      case 'setSpeed': e.setSpeed(args[0] as number); break;
      case 'setPaused': e.setPaused(args[0] as boolean); break;
      case 'setTimeScale': e.setTimeScale(args[0] as number); break;
      case 'setCrowd':
        applyCrowdSize(args[0] as number);
        e.setCrowd(args[0] as number);
        break;
      case 'reset':
        e.reset();
        clearStreamState();
        e.snapshot().forEach(ingest);
        this.bc?.postMessage({ kind: 'reset', from: TAB_ID } satisfies BcMsg);
        break;
    }
  }

  private send(action: string, ...args: unknown[]) {
    if (this.role === 'LEADER' && this.engine) this.apply(action, args);
    else this.bc?.postMessage({ kind: 'action', from: TAB_ID, action, args } satisfies BcMsg);
  }

  setEmergency(a: boolean) { this.send('setEmergency', a); }
  clearJunction(id: string) { this.send('clearJunction', id); }
  setSpeed(k: number) { setState({ speedKmh: k }); this.send('setSpeed', k); }
  setPaused(p: boolean) { setState({ paused: p }); this.send('setPaused', p); }
  setTimeScale(x: number) { setState({ timeScale: x }); this.send('setTimeScale', x); }
  setCrowd(n: number) { this.send('setCrowd', n); }
  reset() { this.send('reset'); }
  pushGps() { /* sandbox: device GPS is shown on the map only */ }

  stop() {
    this.engine?.stop();
    this.engine = null;
    if (this.watchdog) clearInterval(this.watchdog);
    if (this.electTimer) clearTimeout(this.electTimer);
    this.bc?.close();
    this.bc = null;
    void this.leaderId;
  }
}

// ---------------- Live (Condense gateway) ----------------

const VALID_TYPES = new Set(['INITIAL_SNAPSHOT', 'TELEMETRY_TICK', 'ROAD_USERS_TICK', 'JUNCTION_UPDATE', 'ROUTED_ALERT', 'PIPELINE_STATS']);

class LiveSource implements Source {
  private ws: WebSocket | null = null;
  private stopped = false;
  private everOpened = false;
  private failures = 0;
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private onGiveUp: (reason: string) => void;

  constructor(onGiveUp: (reason: string) => void) {
    this.onGiveUp = onGiveUp;
    this.connect();
  }

  private connect() {
    if (this.stopped) return;
    setState({ conn: 'CONNECTING' });
    let ws: WebSocket;
    try {
      ws = new WebSocket(WS_URL);
    } catch {
      this.fail();
      return;
    }
    this.ws = ws;
    this.openTimer = setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) ws.close();
    }, 5000);
    ws.onopen = () => {
      if (this.openTimer) clearTimeout(this.openTimer);
      this.everOpened = true;
      this.failures = 0;
      setState({ conn: 'OPEN', notice: null });
    };
    ws.onmessage = (ev) => {
      try {
        const env = JSON.parse(typeof ev.data === 'string' ? ev.data : '') as WsEnvelope;
        if (!env || !VALID_TYPES.has(env.type)) return;
        ingest(env);
        if (env.type === 'TELEMETRY_TICK') {
          // Measured end-to-end latency: emission timestamp -> browser receipt (needs synced clocks).
          const ts = Date.parse((env.data as { timestamp?: string }).timestamp ?? '');
          if (!Number.isNaN(ts)) {
            const latency = Math.max(0, Date.now() - ts);
            const st = getState().stats;
            if (st) setState({ stats: { ...st, latency_ms: latency } });
          }
        }
      } catch {
        /* ignore malformed frame */
      }
    };
    ws.onclose = () => {
      if (this.openTimer) clearTimeout(this.openTimer);
      if (this.stopped) return;
      this.fail();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private fail() {
    this.failures++;
    setState({ conn: 'CLOSED' });
    if (!this.everOpened || this.failures >= 3) {
      this.onGiveUp(this.everOpened ? 'Lost the live Condense stream.' : 'Live Condense stream unreachable.');
      return;
    }
    this.retryTimer = setTimeout(() => this.connect(), 1000 * 2 ** this.failures);
  }

  private post(path: string, body: unknown) {
    if (!API_BASE_URL) return;
    fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => setState({ notice: `Request to ${path} failed.` }));
  }

  setEmergency(active: boolean) { this.post('/api/emergency', { active }); }
  clearJunction(id: string, clearedBy?: string) {
    this.post(`/api/junction/${encodeURIComponent(id)}/clear`, { cleared_by: clearedBy ?? `OFFICER-${id}` });
  }
  setSpeed(kmh: number) {
    setState({ speedKmh: kmh });
    if (!getState().paused) this.post('/api/sim/speed', { speed_kmh: kmh });
  }
  // GUESS: the contract has no pause endpoint, so pause sends speed 0 and resume restores the slider speed.
  setPaused(p: boolean) {
    setState({ paused: p });
    this.post('/api/sim/speed', { speed_kmh: p ? 0 : getState().speedKmh });
  }
  reset() {
    clearStreamState();
    this.post('/api/sim/reset', {});
  }
  // GUESS: /api/gps/live is named in the brief but its body is not defined.
  pushGps(g: DeviceGps) {
    this.post('/api/gps/live', {
      source_id: 'BROWSER-GPS',
      latitude: g.latitude,
      longitude: g.longitude,
      accuracy_m: g.accuracy,
      heading_deg: g.heading,
      speed_kmh: g.speed_kmh,
      timestamp: g.timestamp,
    });
  }
  setTimeScale() { /* sandbox only */ }
  setCrowd() { setState({ notice: 'Synthetic crowd is a Sandbox feature; live mode shows whatever the gateway streams.' }); }

  stop() {
    this.stopped = true;
    if (this.openTimer) clearTimeout(this.openTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
  }
}

// ---------------- Mode manager ----------------

let current: Source | null = null;
const MODE_KEY = 'clearpath.mode';

export const liveAvailable = Boolean(WS_URL);

export function startMode(mode: Mode) {
  current?.stop();
  clearStreamState();
  setState({ mode, junctions: {} });
  clearRoadUsers();
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* storage unavailable */
  }
  if (mode === 'LIVE' && liveAvailable) {
    current = new LiveSource((reason) => {
      setState({ notice: `${reason} Switched to Sandbox Demo Mode.` });
      startMode('SANDBOX');
      setState({ notice: `${reason} Switched to Sandbox Demo Mode.` });
    });
  } else {
    current = new SandboxSource();
  }
}

export function initialMode(): Mode {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(MODE_KEY);
  } catch {
    saved = null;
  }
  if (!liveAvailable) return 'SANDBOX';
  return saved === 'SANDBOX' ? 'SANDBOX' : 'LIVE';
}

export const controls: Controls = {
  setEmergency: (a) => current?.setEmergency(a),
  clearJunction: (id, by) => current?.clearJunction(id, by),
  setSpeed: (k) => current?.setSpeed(k),
  setPaused: (p) => current?.setPaused(p),
  reset: () => current?.reset(),
  pushGps: (g) => current?.pushGps(g),
  setTimeScale: (x) => current?.setTimeScale(x),
  setCrowd: (n) => current?.setCrowd(n),
};
