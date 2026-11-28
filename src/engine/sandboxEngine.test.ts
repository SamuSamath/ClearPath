import { describe, it, expect } from 'vitest';
import { SandboxEngine, severityFor } from './sandboxEngine';
import type { RoadUserState, RoutedAlert, WsEnvelope } from '../types/clearpath';
import { ROUTE } from '../data/corridorData';
import { haversine } from '../lib/geo';

/** Frames may carry one object or a batch (array) of them. */
function flat<T>(frames: WsEnvelope[], type: WsEnvelope['type']): T[] {
  return frames.filter((f) => f.type === type).flatMap((f) => (Array.isArray(f.data) ? f.data : [f.data]) as T[]);
}
const alertsOf = (frames: WsEnvelope[]) => flat<RoutedAlert>(frames, 'ROUTED_ALERT');

function runTrip(speed = 42) {
  const frames: WsEnvelope[] = [];
  const e = new SandboxEngine((f) => frames.push(f));
  const tick = (e as any).tick.bind(e);
  tick(true); // initial frame, like start()
  e.setSpeed(speed);
  e.setEmergency(true);
  let n = 0;
  while ((e as any).s < ROUTE.length && n < 2000) { tick(false); n++; }
  for (let i = 0; i < 3; i++) tick(false); // settle at the end
  const alerts = alertsOf(frames);
  const by = new Map<string, RoutedAlert[]>();
  for (const a of alerts) by.set(a.recipient_id, [...(by.get(a.recipient_id) ?? []), a]);
  return { e, frames, alerts, by };
}

describe('severityFor', () => {
  it('uses the brief thresholds', () => {
    expect(severityFor(25, 900)).toBe('IMMEDIATE_CLEARANCE');
    expect(severityFor(90, 250)).toBe('IMMEDIATE_CLEARANCE');
    expect(severityFor(26, 400)).toBe('DIRECTIONAL_APPROACH');
    expect(severityFor(60, 400)).toBe('DIRECTIONAL_APPROACH');
    expect(severityFor(61, 800)).toBe('EARLY_WARNING');
    expect(severityFor(120, 1400)).toBe('EARLY_WARNING');
  });
});

describe.each([20, 42, 70])('full ambulance trip at %i km/h', (speed) => {
  const { by, alerts, e } = runTrip(speed);

  it('never routes cross-street users', () => {
    for (const id of ['USR-215', 'USR-216', 'USR-217', 'USR-218']) expect(by.get(id)).toBeUndefined();
  });

  it('alerts every corridor user, including 0 km/h ones', () => {
    for (const id of ['USR-201', 'USR-202', 'USR-203', 'USR-204', 'USR-205', 'USR-206', 'USR-207', 'USR-208'])
      expect(by.get(id)?.length, id).toBeGreaterThan(0);
  });

  it('alerts every junction officer', () => {
    for (const id of ['JNC-01', 'JNC-02', 'JNC-03', 'JNC-04']) expect(by.get(id)?.length, id).toBeGreaterThan(0);
  });

  it('sends the SMS exactly once per recipient', () => {
    for (const [id, list] of by) {
      const sms = list.filter((a) => a.send_sms_now);
      expect(sms.length, id).toBe(1);
      expect(list[0].send_sms_now, id).toBe(true);
    }
  });

  it('ends each recipient with exactly one CLEARED, and only at the end', () => {
    for (const [id, list] of by) {
      const cleared = list.filter((a) => a.severity === 'CLEARED');
      expect(cleared.length, `${id}: ${list.map((a) => a.severity[0]).join('')}`).toBe(1);
      expect(list[list.length - 1].severity, id).toBe('CLEARED');
    }
  });

  it('never alerts with ETA over 120 s on first contact', () => {
    for (const list of by.values()) expect(list[0].eta_seconds).toBeLessThanOrEqual(120);
  });

  it('ETA counts down monotonically for each live alert', () => {
    for (const [id, list] of by) {
      const live = list.filter((a) => a.severity !== 'CLEARED');
      for (let i = 1; i < live.length; i++) expect(live[i].eta_seconds, id).toBeLessThanOrEqual(live[i - 1].eta_seconds + 1);
    }
  });

  it('counts dedup hits', () => {
    expect(e['deduped']).toBeGreaterThan(0);
    expect(alerts.length).toBeGreaterThan(20);
  });
});

describe('deactivation and reset', () => {
  it('clears active alerts when emergency is switched off, and reset re-arms the SMS', () => {
    const frames: WsEnvelope[] = [];
    const e = new SandboxEngine((f) => frames.push(f));
    const tick = (e as any).tick.bind(e);
    tick(true);
    e.setEmergency(true);
    for (let i = 0; i < 20; i++) tick(false);
    const activeBefore = (e as any).active.size;
    expect(activeBefore).toBeGreaterThan(0);
    e.setEmergency(false);
    expect((e as any).active.size).toBe(0);
    e.reset();
    frames.length = 0;
    e.setEmergency(true);
    for (let i = 0; i < 5; i++) tick(false);
    const sms = alertsOf(frames).filter((a) => a.send_sms_now);
    expect(sms.length).toBeGreaterThan(0);
  });
});

describe('pipeline counters', () => {
  it('reports matched, dropped and deduped', () => {
    const { frames } = runTrip();
    const last = frames.filter((f) => f.type === 'PIPELINE_STATS').pop()!.data as any;
    console.log('final stats', last);
    expect(last.corridor_matched).toBeGreaterThan(0);
  });
});

describe('road-user movement', () => {
  function sim() {
    const frames: WsEnvelope[] = [];
    const e = new SandboxEngine((f) => frames.push(f));
    const tick = (e as any).tick.bind(e);
    tick(true);
    const users = () => (e as any).users as any[];
    const user = (id: string) => users().find((u) => u.id === id);
    return { e, frames, tick, user, users };
  }

  it('moves corridor users at their speed when no ambulance is near', () => {
    const { tick, user } = sim();
    const u = user('USR-205'); // 12 km/h on SEG-03, far from the junction queue
    const p0 = u.pos;
    for (let i = 0; i < 10; i++) tick(false);
    expect(u.pos - p0).toBeGreaterThan(25); // ~33 m in 10 s at 12 km/h
    expect(u.speed).toBeGreaterThan(10);
  });

  it('publishes the moving position and real speed in road-users-state', () => {
    const { frames, tick } = sim();
    const first = flat<RoadUserState>(frames, 'ROAD_USERS_TICK').find((u) => u.user_id === 'USR-207')!;
    frames.length = 0;
    for (let i = 0; i < 10; i++) tick(false);
    const later = flat<RoadUserState>(frames, 'ROAD_USERS_TICK').filter((u) => u.user_id === 'USR-207').pop()!;
    expect(haversine([first.latitude, first.longitude], [later.latitude, later.longitude])).toBeGreaterThan(15);
    expect(later.speed_kmh).toBeGreaterThan(0);
  });

  it('keeps gridlocked users at 0 km/h longitudinally', () => {
    const { tick, user } = sim();
    const u = user('USR-203');
    const p0 = u.pos;
    for (let i = 0; i < 20; i++) tick(false);
    expect(u.pos).toBe(p0);
  });

  it('slows users down as the ambulance closes in, then lets them recover', () => {
    const { e, tick, user } = sim();
    const u = user('USR-207');
    e.setEmergency(true);
    e.setSpeed(70);
    let minSpeed = Infinity;
    let n = 0;
    while (n++ < 600 && (e as any).s < u.pos + 200) {
      tick(false);
      if (u.pos - (e as any).s < 120 && u.pos - (e as any).s > 0) minSpeed = Math.min(minSpeed, u.speed);
    }
    expect(minSpeed).toBeLessThan(u.cruise * 0.6);
    for (let i = 0; i < 15; i++) tick(false);
    expect(u.speed).toBeGreaterThan(minSpeed);
  });

  it('has some, but not all, congested users pull aside while the ambulance passes', () => {
    const { e, tick, users } = sim();
    e.setEmergency(true);
    const jam = users().filter((u) => u.segment_id === 'SEG-02');
    const asideSeen = new Set<string>();
    let n = 0;
    while (n++ < 400 && (e as any).s < 1200) {
      tick(false);
      for (const u of jam) if (u.lateral > 3) asideSeen.add(u.id);
    }
    expect(asideSeen.size).toBeGreaterThan(0);
    expect(asideSeen.size).toBeLessThan(jam.length);
    for (let i = 0; i < 10; i++) tick(false);
    for (const u of jam) expect(u.lateral, u.id).toBe(0); // back in lane once it has passed
  });

  it('keeps every corridor user on its own segment of the route', () => {
    const { tick, users } = sim();
    for (let i = 0; i < 300; i++) tick(false);
    for (const u of users().filter((x) => x.kind === 'CORRIDOR')) {
      expect(u.pos, u.id).toBeGreaterThanOrEqual(u.segStart);
      expect(u.pos, u.id).toBeLessThan(u.segEnd);
    }
  });

  it('handles a large synthetic crowd in one batched frame per tick', () => {
    const { e, frames, tick } = sim();
    e.setCrowd(2000);
    frames.length = 0;
    e.setEmergency(true);
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) tick(false);
    const ms = performance.now() - t0;
    const userFrames = frames.filter((f) => f.type === 'ROAD_USERS_TICK');
    expect(userFrames.length).toBe(30); // one frame every 2 ticks, not one per user
    expect((userFrames[0].data as unknown[]).length).toBe(2012);
    expect(ms / 60).toBeLessThan(50);
  });
});
