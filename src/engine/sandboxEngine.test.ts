import { describe, it, expect } from 'vitest';
import { SandboxEngine, severityFor } from './sandboxEngine';
import type { RoutedAlert, WsEnvelope } from '../types/clearpath';
import { ROUTE } from '../data/corridorData';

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
  const alerts = frames.filter((f) => f.type === 'ROUTED_ALERT').map((f) => f.data as RoutedAlert);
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
    const sms = frames.filter((f) => f.type === 'ROUTED_ALERT' && (f.data as RoutedAlert).send_sms_now);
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
