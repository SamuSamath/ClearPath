import { CheckCircle2, ExternalLink, MessageSquareText, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { controls } from '../engine/transport';
import { isJunctionPassed, policeStatus, setState, useStore, type AppState } from '../state/store';
import { JUNCTIONS, JUNCTION_BY_ID, JUNCTION_S, ROUTE } from '../data/corridorData';
import { fmtMeters } from '../lib/geo';
import { SEV_COLOR, SEV_LABEL, cx } from '../lib/ui';

export function autoJunction(s: AppState): string {
  const up = s.telemetry.upcoming_junctions;
  return up.find((id) => s.alerts[id] && s.alerts[id].severity !== 'CLEARED') ?? up[0] ?? JUNCTIONS[JUNCTIONS.length - 1].junction_id;
}

/** Live numbers for one junction: from the routed alert when present, else estimated from telemetry. */
export function useJunctionLive(id: string) {
  const alert = useStore((s) => s.alerts[id]);
  const sms = useStore((s) => s.sms[id]);
  const t = useStore((s) => s.telemetry);
  const speed = useStore((s) => s.speedKmh);
  const status = useStore((s) => policeStatus(s, id));
  const passed = useStore((s) => isJunctionPassed(s, id));
  const j = useStore((s) => s.junctions[id]);
  const def = JUNCTION_BY_ID[id];
  const live = alert && alert.severity !== 'CLEARED';
  const dist = live ? alert.distance_meters : Math.max(0, Math.round(JUNCTION_S[id] - ROUTE.project([t.latitude, t.longitude])));
  const eta = live ? alert.eta_seconds : Math.round(dist / (speed / 3.6));
  return {
    def,
    alert,
    sms,
    status,
    passed,
    live: Boolean(live),
    dist,
    eta,
    arm: j?.approach_arm ?? def.approach_arm,
    congestion: j?.congestion_level ?? def.congestion_level,
    ambulanceId: t.ambulance_id,
    emergency: t.emergency_active,
  };
}

export function PoliceConsole() {
  const selected = useStore((s) => s.selectedJunctionId);
  const auto = useStore(autoJunction);
  const id = selected ?? auto;
  const L = useJunctionLive(id);
  const link = L.sms?.deep_link_url ?? `/junction/${id}?amb=${L.ambulanceId}`;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <ShieldAlert className="h-4 w-4 text-amber-400" /> Traffic Police Console
        </h2>
        {selected && (
          <button onClick={() => setState({ selectedJunctionId: null })} className="text-[10px] text-cyan-400 hover:underline">
            auto-follow
          </button>
        )}
      </div>
      <select
        value={id}
        onChange={(e) => setState({ selectedJunctionId: e.target.value })}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
      >
        {JUNCTIONS.map((j) => (
          <option key={j.junction_id} value={j.junction_id}>
            {j.junction_id}: {j.junction_name}
          </option>
        ))}
      </select>

      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <MessageSquareText className="h-3.5 w-3.5" /> Officer SMS / Dispatch
        </div>
        {L.sms ? (
          <>
            <p className="font-mono text-[11px] leading-relaxed text-slate-200">{L.sms.sms_text}</p>
            <Link
              to={link}
              target="_blank"
              rel="noopener"
              className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-cyan-400 hover:underline"
            >
              {link} <ExternalLink className="h-3 w-3" />
            </Link>
          </>
        ) : (
          <p className="text-[11px] text-slate-500">
            No dispatch yet. Condense sends one SMS + link when the ambulance is within 120s of this signal.
          </p>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        <Stat label="Approach arm" value={L.arm.replace(/_/g, ' ')} small />
        <Stat
          label="Countdown"
          value={L.passed ? 'PASSED' : Number.isFinite(L.eta) ? `${L.eta}s` : '—'}
          color={L.live && L.alert ? SEV_COLOR[L.alert.severity] : undefined}
        />
        <Stat label="Distance" value={L.passed ? '—' : fmtMeters(L.dist)} />
        <Stat
          label="Congestion"
          value={L.congestion}
          color={L.congestion === 'HIGH' ? '#EF4444' : L.congestion === 'MODERATE' ? '#F59E0B' : '#10B981'}
        />
      </div>
      {L.live && L.alert && (
        <div className="mt-2 text-center text-[10px] font-bold tracking-wider" style={{ color: SEV_COLOR[L.alert.severity] }}>
          {SEV_LABEL[L.alert.severity]}
        </div>
      )}

      <button
        disabled={L.status === 'LANE_CLEARED'}
        onClick={() => controls.clearJunction(id, `OFFICER-${id}`)}
        className={cx(
          'mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold tracking-wide transition',
          L.status === 'LANE_CLEARED'
            ? 'cursor-default bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/50'
            : 'bg-emerald-600 text-white hover:bg-emerald-500 active:scale-[0.99]',
        )}
      >
        <CheckCircle2 className="h-5 w-5" />
        {L.status === 'LANE_CLEARED' ? 'LANE CLEARED ✓' : 'MARK LANE CLEARED'}
      </button>
    </section>
  );
}

function Stat({ label, value, color, small }: { label: string; value: string; color?: string; small?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={cx('font-mono font-semibold text-slate-100', small ? 'text-[10px] leading-5' : 'text-sm')} style={color ? { color } : undefined}>
        {value}
      </div>
    </div>
  );
}
