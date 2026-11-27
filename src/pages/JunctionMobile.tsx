import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUp, CheckCircle2, ShieldAlert, Volume2 } from 'lucide-react';
import { JUNCTION_BY_ID } from '../data/corridorData';
import { useJunctionLive } from '../components/PoliceConsole';
import { controls } from '../engine/transport';
import { fmtMeters } from '../lib/geo';
import { SEV_COLOR, SEV_LABEL, armArrow, cx } from '../lib/ui';
import { speak } from '../lib/speech';
import { MobileShell } from './MobileShell';

export function JunctionMobile() {
  const { junctionId = '' } = useParams();
  const [q] = useSearchParams();
  const amb = q.get('amb') ?? 'AMB-101';
  if (!JUNCTION_BY_ID[junctionId]) {
    return (
      <MobileShell title="Unknown junction">
        <p className="text-sm text-slate-400">No signal called “{junctionId}” on BLR-CORRIDOR-01.</p>
      </MobileShell>
    );
  }
  return <JunctionView id={junctionId} amb={amb} />;
}

function JunctionView({ id, amb }: { id: string; amb: string }) {
  const L = useJunctionLive(id);
  const arrow = armArrow(L.arm);
  const color = L.live && L.alert ? SEV_COLOR[L.alert.severity] : L.passed ? SEV_COLOR.CLEARED : '#94A3B8';
  const cleared = L.status === 'LANE_CLEARED';

  return (
    <MobileShell title="Traffic Police • Signal Console">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-400">
          <ShieldAlert className="h-4 w-4" /> {id}
        </div>
        <h1 className="mt-1 text-xl font-bold text-white">{L.def.junction_name}</h1>
        <div className="text-sm text-slate-400">× {L.def.cross_street}</div>
        <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2 text-sm">
          <span className="text-slate-400">Incoming</span>
          <span className="font-mono font-bold text-red-400">{amb}</span>
        </div>
      </div>

      <div className="mt-4 grid place-items-center rounded-2xl border border-slate-800 bg-slate-900 py-6">
        <div className="relative grid h-40 w-40 place-items-center rounded-full border-2 border-slate-700">
          {['N', 'E', 'S', 'W'].map((d, i) => (
            <span
              key={d}
              className="absolute text-[11px] font-bold text-slate-500"
              style={{ transform: `rotate(${i * 90}deg) translateY(-68px) rotate(${-i * 90}deg)` }}
            >
              {d}
            </span>
          ))}
          <ArrowUp className="h-20 w-20 transition-transform" style={{ color, transform: `rotate(${arrow.deg}deg)` }} />
        </div>
        <div className="mt-3 font-mono text-sm font-semibold text-slate-200">
          {arrow.from} → {arrow.to}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border p-5 text-center" style={{ borderColor: `${color}80`, background: `${color}14` }}>
        {L.passed ? (
          <div className="text-4xl font-black text-emerald-400">PASSED</div>
        ) : (
          <>
            <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color }}>
              {L.live && L.alert ? SEV_LABEL[L.alert.severity] : L.emergency ? 'Approaching' : 'Standby'}
            </div>
            <div className={cx('font-mono text-7xl font-black text-white', L.live && L.alert?.severity === 'IMMEDIATE_CLEARANCE' && 'animate-pulse')}>
              {Number.isFinite(L.eta) ? `${L.eta}s` : '—'}
            </div>
            <div className="font-mono text-lg text-slate-300">{fmtMeters(L.dist)} away</div>
          </>
        )}
        <div className="mt-2 text-xs text-slate-400">Congestion: {L.congestion}</div>
      </div>

      {L.alert && L.alert.severity !== 'CLEARED' && (
        <button
          onClick={() => speak(L.alert!.audio_and_banner_text, { interrupt: true })}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-800 py-2.5 text-sm text-slate-200"
        >
          <Volume2 className="h-4 w-4" /> Play voice instruction
        </button>
      )}

      <button
        disabled={cleared}
        onClick={() => controls.clearJunction(id, `OFFICER-${id}`)}
        className={cx(
          'mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-5 text-lg font-black tracking-wide',
          cleared ? 'bg-emerald-500/15 text-emerald-300 ring-2 ring-emerald-500/60' : 'bg-emerald-600 text-white active:scale-[0.99]',
        )}
      >
        <CheckCircle2 className="h-6 w-6" />
        {cleared ? 'LANE CLEARED ✓' : 'CONFIRM LANE CLEARED'}
      </button>

      <Link to="/" className="mt-5 inline-flex items-center gap-1 text-sm text-cyan-400">
        <ArrowLeft className="h-4 w-4" /> Return to Control Tower
      </Link>
    </MobileShell>
  );
}
