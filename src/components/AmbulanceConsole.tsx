import { useEffect, useRef } from 'react';
import { CheckCircle2, Crosshair, MapPin, Pause, Play, RotateCcw, Siren, Timer } from 'lucide-react';
import { controls } from '../engine/transport';
import { getState, isJunctionPassed, policeStatus, setState, useStore } from '../state/store';
import { JUNCTIONS, JUNCTION_S, ROUTE } from '../data/corridorData';
import { fmtMeters } from '../lib/geo';
import { cx } from '../lib/ui';

function useGpsStream() {
  const streaming = useStore((s) => s.gpsStreaming);
  const watchId = useRef<number | null>(null);
  useEffect(() => {
    if (!streaming) return;
    if (!('geolocation' in navigator)) {
      setState({ gpsStreaming: false, notice: 'Browser GPS is not available on this device.' });
      return;
    }
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const g = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
          heading: p.coords.heading,
          speed_kmh: p.coords.speed == null ? null : p.coords.speed * 3.6,
          timestamp: new Date(p.timestamp).toISOString(),
        };
        setState({ deviceGps: g });
        controls.pushGps(g);
      },
      (err) => setState({ gpsStreaming: false, notice: `Browser GPS: ${err.message}` }),
      { enableHighAccuracy: true, maximumAge: 1000 },
    );
    return () => {
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    };
  }, [streaming]);
}

function JunctionStep({ id, index }: { id: string; index: number }) {
  const j = JUNCTIONS.find((x) => x.junction_id === id)!;
  const status = useStore((s) => policeStatus(s, id));
  const passed = useStore((s) => isJunctionPassed(s, id));
  const alert = useStore((s) => s.alerts[id]);
  const t = useStore((s) => s.telemetry);
  const speed = useStore((s) => s.speedKmh);
  const selected = useStore((s) => s.selectedJunctionId === id);
  const congestion = useStore((s) => s.junctions[id]?.congestion_level ?? j.congestion_level);

  // ETA: from the routed alert if one exists, otherwise estimated from telemetry.
  const sAmb = ROUTE.project([t.latitude, t.longitude]);
  const dist = Math.max(0, JUNCTION_S[id] - sAmb);
  const eta = alert && alert.severity !== 'CLEARED' ? alert.eta_seconds : Math.round(dist / (speed / 3.6));
  const shownDist = alert && alert.severity !== 'CLEARED' ? alert.distance_meters : dist;

  const dot = passed ? 'bg-emerald-500' : status === 'ALERTED' ? 'bg-amber-500' : status === 'LANE_CLEARED' ? 'bg-emerald-500' : 'bg-slate-600';

  return (
    <li className="relative pl-8">
      {index < JUNCTIONS.length - 1 && <span className="absolute left-[11px] top-7 h-[calc(100%-4px)] w-px bg-slate-700" />}
      <span className={cx('absolute left-1 top-3 grid h-[15px] w-[15px] place-items-center rounded-full ring-4 ring-slate-950', dot)} />
      <button
        onClick={() => setState({ selectedJunctionId: id })}
        className={cx(
          'w-full rounded-lg border px-3 py-2 text-left transition',
          selected ? 'border-cyan-500/60 bg-cyan-500/5' : 'border-slate-800 bg-slate-900/60 hover:border-slate-700',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-100">
              <span className="font-mono text-cyan-300">{id}</span> • {j.junction_name}
            </div>
            <div className="truncate text-[11px] text-slate-500">× {j.cross_street}</div>
          </div>
          <div className="shrink-0 text-right font-mono text-xs">
            {passed ? (
              <span className="text-emerald-400">PASSED</span>
            ) : (
              <span className={cx(status === 'ALERTED' ? 'text-amber-300' : 'text-slate-300')}>
                ETA {Number.isFinite(eta) ? `${eta}s` : '—'} • {fmtMeters(shownDist)}
              </span>
            )}
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span
            className={cx(
              'rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold',
              congestion === 'HIGH' ? 'bg-red-500/15 text-red-300' : congestion === 'MODERATE' ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300',
            )}
          >
            {congestion}
            {congestion === 'HIGH' ? ' • 0 km/h JAM' : ''}
          </span>
          <span
            className={cx(
              'rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide',
              status === 'LANE_CLEARED'
                ? 'bg-emerald-500/20 text-emerald-300'
                : status === 'ALERTED'
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'bg-slate-800 text-slate-400',
            )}
          >
            {status === 'LANE_CLEARED' ? 'LANE CLEARED ✓' : status === 'ALERTED' ? 'POLICE ALERTED (SMS + LINK)' : 'IDLE'}
          </span>
        </div>
      </button>
    </li>
  );
}

export function AmbulanceConsole() {
  useGpsStream();
  const t = useStore((s) => s.telemetry);
  const speed = useStore((s) => s.speedKmh);
  const paused = useStore((s) => s.paused);
  const mode = useStore((s) => s.mode);
  const timeScale = useStore((s) => s.timeScale);
  const gps = useStore((s) => s.gpsStreaming);
  const deviceGps = useStore((s) => s.deviceGps);
  const active = t.emergency_active;
  const speedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onSpeed = (v: number) => {
    setState({ speedKmh: v });
    if (speedTimer.current) clearTimeout(speedTimer.current);
    speedTimer.current = setTimeout(() => controls.setSpeed(v), 250);
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ambulance Operator Console</h2>
          <span className="font-mono text-[11px] text-slate-500">{t.ambulance_id}</span>
        </div>
        <button
          onClick={() => controls.setEmergency(!active)}
          className={cx(
            'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-4 text-sm font-extrabold tracking-wide transition active:scale-[0.99]',
            active
              ? 'bg-red-600 text-white shadow-[0_0_28px_rgba(239,68,68,0.55)] ring-2 ring-red-400 hover:bg-red-500'
              : 'bg-slate-800 text-red-300 ring-1 ring-red-500/40 hover:bg-slate-700',
          )}
        >
          <Siren className={cx('h-5 w-5', active && 'animate-pulse')} />
          {active ? 'DEACTIVATE EMERGENCY MODE' : 'ACTIVATE EMERGENCY MODE'}
        </button>
        <div className="mt-3 rounded-lg bg-slate-950/60 px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Route</div>
          <div className="text-xs font-semibold text-slate-200">
            <span className="font-mono text-cyan-300">{t.route_id}</span> (Koramangala → Indiranagar)
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
            <span>{t.current_segment_id}</span>
            <span>{Math.round(t.speed_kmh)} km/h</span>
            <span>HDG {t.heading_deg}°</span>
          </div>
        </div>

        <label className="mt-3 block">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Speed</span>
            <span className="font-mono text-slate-200">{speed} km/h</span>
          </div>
          <input
            type="range"
            min={20}
            max={70}
            step={1}
            value={speed}
            onChange={(e) => onSpeed(Number(e.target.value))}
            className="mt-1 w-full accent-red-500"
          />
        </label>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            onClick={() => controls.setPaused(!paused)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            onClick={() => controls.reset()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Route
          </button>
        </div>
        <button
          onClick={() => setState({ gpsStreaming: !getState().gpsStreaming })}
          className={cx(
            'mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ring-1',
            gps ? 'bg-sky-500/15 text-sky-200 ring-sky-500/50' : 'bg-slate-900 text-slate-300 ring-slate-700 hover:bg-slate-800',
          )}
        >
          <Crosshair className="h-4 w-4" />
          {gps ? 'Stop Streaming Browser GPS' : 'Stream My Browser GPS'}
        </button>
        {gps && deviceGps && (
          <div className="mt-1 flex items-center gap-1 font-mono text-[10px] text-sky-300">
            <MapPin className="h-3 w-3" /> {deviceGps.latitude.toFixed(5)}, {deviceGps.longitude.toFixed(5)} ±{Math.round(deviceGps.accuracy)}m
          </div>
        )}
        {mode === 'SANDBOX' && (
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" /> Sim speed
            </span>
            <div className="flex overflow-hidden rounded-md ring-1 ring-slate-700">
              {[1, 2, 4].map((x) => (
                <button
                  key={x}
                  onClick={() => controls.setTimeScale(x)}
                  className={cx('px-2 py-0.5 font-mono', timeScale === x ? 'bg-slate-700 text-white' : 'bg-slate-900 hover:bg-slate-800')}
                >
                  ×{x}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Junction Pre-Clearance Timeline</h2>
          <CheckCircle2 className="h-4 w-4 text-slate-600" />
        </div>
        <ol className="flex flex-col gap-2">
          {JUNCTIONS.map((j, i) => (
            <JunctionStep key={j.junction_id} id={j.junction_id} index={i} />
          ))}
        </ol>
      </section>
    </div>
  );
}
