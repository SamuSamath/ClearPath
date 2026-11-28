import { Link } from 'react-router-dom';
import { ArrowUp, CheckCircle2, ExternalLink, MessageSquareText, MessagesSquare, ShieldAlert, Volume2 } from 'lucide-react';
import { useJunctionLive } from '../components/PoliceConsole';
import { CorridorMap } from '../components/CorridorMap';
import { KindBadge, fmtClock } from '../components/Badges';
import { JUNCTIONS } from '../data/corridorData';
import { controls } from '../engine/transport';
import { setState, useStore, type AppState } from '../state/store';
import { fmtMeters } from '../lib/geo';
import { SEV_COLOR, SEV_LABEL, armArrow, cx } from '../lib/ui';
import { speak } from '../lib/speech';
import { Panel, RoleShell } from './RoleShell';

let approachCache: { alerts: AppState['alerts']; out: Record<string, number> } | null = null;
/** Live road-user alerts on the approach to each junction (users on the segment that ends there). */
function approachCounts(s: AppState): Record<string, number> {
  if (approachCache?.alerts === s.alerts) return approachCache.out;
  const out: Record<string, number> = {};
  const bySeg: Record<string, string> = Object.fromEntries(JUNCTIONS.map((j) => [j.segment_id, j.junction_id]));
  for (const id in s.alerts) {
    const a = s.alerts[id];
    if (a.recipient_type !== 'ROAD_USER' || a.severity === 'CLEARED') continue;
    const j = bySeg[a.segment_id];
    if (j) out[j] = (out[j] ?? 0) + 1;
  }
  approachCache = { alerts: s.alerts, out };
  return out;
}

function JunctionCard({ id }: { id: string }) {
  const L = useJunctionLive(id);
  const approaching = useStore((s) => approachCounts(s)[id] ?? 0);
  const selected = useStore((s) => s.selectedJunctionId === id);
  const arrow = armArrow(L.arm);
  const color = L.passed ? SEV_COLOR.CLEARED : L.live && L.alert ? SEV_COLOR[L.alert.severity] : '#475569';
  const cleared = L.status === 'LANE_CLEARED';
  const link = L.sms?.deep_link_url ?? `/junction/${id}?amb=${L.ambulanceId}`;

  return (
    <section
      onClick={() => setState({ selectedJunctionId: id })}
      className={cx(
        'flex flex-col rounded-xl border bg-slate-900/90 p-3 transition',
        selected ? 'border-cyan-500/60' : 'border-slate-800',
        L.live && L.alert?.severity === 'IMMEDIATE_CLEARANCE' && 'shadow-[0_0_24px_rgba(239,68,68,0.25)]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-[11px] font-bold text-amber-400">{id}</div>
          <div className="truncate text-sm font-bold text-white">{L.def.junction_name}</div>
          <div className="truncate text-[11px] text-slate-500">× {L.def.cross_street}</div>
        </div>
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-slate-700">
          <ArrowUp className="h-7 w-7" style={{ color, transform: `rotate(${arrow.deg}deg)` }} />
        </div>
      </div>

      <div className="mt-3 rounded-lg px-3 py-2 text-center" style={{ background: `${color}14`, boxShadow: `inset 0 0 0 1px ${color}55` }}>
        {L.passed ? (
          <div className="text-2xl font-black text-emerald-400">PASSED</div>
        ) : (
          <>
            <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color }}>
              {L.live && L.alert ? SEV_LABEL[L.alert.severity] : L.emergency ? 'Approaching' : 'Standby'}
            </div>
            <div className="font-mono text-3xl font-black text-white">{Number.isFinite(L.eta) ? `${L.eta}s` : '—'}</div>
            <div className="font-mono text-xs text-slate-300">{fmtMeters(L.dist)} away</div>
          </>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <Mini label="Arm" value={`${arrow.from} → ${arrow.to}`} />
        <Mini label="Congestion" value={L.congestion} color={L.congestion === 'HIGH' ? '#EF4444' : L.congestion === 'MODERATE' ? '#F59E0B' : '#10B981'} />
        <Mini label="Vehicles alerted" value={String(approaching)} />
      </div>

      <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2">
        <div className="mb-1 flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
          <MessageSquareText className="h-3 w-3" /> Officer SMS / Dispatch
        </div>
        {L.sms ? (
          <>
            <p className="font-mono text-[10.5px] leading-relaxed text-slate-200">{L.sms.sms_text}</p>
            <div className="mt-1 text-[9.5px] text-slate-500">Received {fmtClock(L.sms.received_at)}</div>
          </>
        ) : (
          <p className="text-[10.5px] text-slate-500">No dispatch yet. One SMS + link arrives when the ambulance is within 120 s.</p>
        )}
      </div>

      <div className="mt-auto flex gap-1.5 pt-2">
        <Link
          to={link}
          target="_blank"
          rel="noopener"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Mobile view
        </Link>
        {L.alert && L.alert.severity !== 'CLEARED' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              speak(L.alert!.audio_and_banner_text, { interrupt: true });
            }}
            className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-2.5 py-2 text-slate-200 hover:bg-slate-700"
            title="Play voice instruction"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          disabled={cleared}
          onClick={(e) => {
            e.stopPropagation();
            controls.clearJunction(id, `OFFICER-${id}`);
          }}
          className={cx(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold tracking-wide',
            cleared ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/50' : 'bg-emerald-600 text-white hover:bg-emerald-500',
          )}
        >
          <CheckCircle2 className="h-4 w-4" />
          {cleared ? 'LANE CLEARED ✓' : 'MARK LANE CLEARED'}
        </button>
      </div>
    </section>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-md bg-slate-950/70 px-1.5 py-1">
      <div className="text-[8.5px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="truncate font-mono text-[10.5px] font-semibold text-slate-100" style={color ? { color } : undefined}>
        {value}
      </div>
    </div>
  );
}

function OfficerFeed() {
  const log = useStore((s) => s.messageLog);
  const rows: typeof log = [];
  for (let i = log.length - 1; i >= 0 && rows.length < 40; i--) if (log[i].recipient_type === 'TRAFFIC_POLICE') rows.push(log[i]);
  return (
    <Panel
      title="Officer dispatch feed"
      icon={<ShieldAlert className="h-4 w-4 text-amber-400" />}
      right={
        <Link to="/alerts?r=TRAFFIC_POLICE" className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:underline">
          <MessagesSquare className="h-3.5 w-3.5" /> Filter in dashboard
        </Link>
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-slate-500">No officer messages yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {rows.map((r) => (
              <li key={r.seq} className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-100">
                    {r.recipient_id} <span className="text-slate-500">• {fmtClock(r.at)}</span>
                  </span>
                  <KindBadge kind={r.kind} />
                </div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">{r.text}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

export function PolicePage() {
  return (
    <RoleShell fill>
      <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[1fr_400px]">
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {JUNCTIONS.map((j) => (
            <JunctionCard key={j.junction_id} id={j.junction_id} />
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          <div className="h-[340px] shrink-0">
            <CorridorMap />
          </div>
          <OfficerFeed />
        </div>
      </div>
    </RoleShell>
  );
}
