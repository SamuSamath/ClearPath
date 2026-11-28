import { ArrowUp, BellRing, CheckCircle2, ExternalLink, Signal, Smartphone, Wifi } from 'lucide-react';
import { Link } from 'react-router-dom';
import { isOffRouteSegment, roadUserLabel } from '../data/corridorData';
import { CLEARED_HOLD_MS, getState, isOffRouteUser, setState, useStore } from '../state/store';
import { useNow } from '../lib/useNow';
import { useAlertVoice } from '../lib/useAlertVoice';
import { SEV_COLOR, SEV_LABEL, cx } from '../lib/ui';
import { fmtMeters } from '../lib/geo';
import type { StoredAlert } from '../state/store';

export function LiveBanner({ alert, now, offRoute, big }: { alert?: StoredAlert; now: number; offRoute?: boolean; big?: boolean }) {
  if (offRoute) {
    return (
      <div className="rounded-xl border border-slate-700 bg-slate-800/50 p-3 text-center">
        <div className="text-xs font-semibold text-slate-300">No Active Alerts</div>
        <div className="mt-0.5 text-[11px] text-slate-500">Filtered out by Condense spatial corridor routing</div>
      </div>
    );
  }
  if (alert?.severity === 'CLEARED' && now - alert.received_at < CLEARED_HOLD_MS) {
    return (
      <div className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 p-3 text-center">
        <CheckCircle2 className={cx('mx-auto text-emerald-400', big ? 'h-14 w-14' : 'h-7 w-7')} />
        <div className={cx('mt-1 font-bold text-emerald-300', big ? 'text-xl' : 'text-sm')}>Ambulance Passed — Alert Auto-Cleared ✓</div>
      </div>
    );
  }
  if (!alert || alert.severity === 'CLEARED') {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-center text-[11px] text-slate-500">
        Idle. Listening for corridor alerts…
      </div>
    );
  }
  const c = SEV_COLOR[alert.severity];
  const urgent = alert.severity === 'IMMEDIATE_CLEARANCE';
  return (
    <div
      className={cx('rounded-xl border p-3', urgent && 'animate-pulse')}
      style={{ borderColor: `${c}99`, background: `${c}22` }}
    >
      <div className="flex items-center gap-3">
        <div className="grid shrink-0 place-items-center rounded-full" style={{ background: `${c}33`, width: big ? 64 : 40, height: big ? 64 : 40 }}>
          <ArrowUp className={big ? 'h-9 w-9' : 'h-6 w-6'} style={{ color: c }} />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-bold tracking-wider" style={{ color: c }}>
            {SEV_LABEL[alert.severity]} • APPROACHING FROM BEHIND
          </div>
          <div className={cx('font-mono font-bold text-white', big ? 'text-3xl' : 'text-lg')}>
            ETA {alert.eta_seconds}s • {fmtMeters(alert.distance_meters)}
          </div>
          <div className="text-xs text-slate-200">Move aside when safe</div>
        </div>
      </div>
    </div>
  );
}

const SYNTHETIC_IN_PICKER = 150;

let groupCache: { ids: string[]; out: ReturnType<typeof buildGroups> } | null = null;
function buildGroups(ids: string[]) {
  const users = getState().roadUsers;
  const corridor: string[] = [];
  const cross: string[] = [];
  const synthetic: string[] = [];
  for (const id of ids) {
    if (id.startsWith('SYN-')) {
      if (synthetic.length < SYNTHETIC_IN_PICKER) synthetic.push(id);
    } else if (isOffRouteSegment(users[id]?.segment_id)) cross.push(id);
    else corridor.push(id);
  }
  const all = new Set([...corridor, ...cross, ...synthetic]);
  return { corridor, cross, synthetic, has: (id: string) => all.has(id) };
}
/** Picker groups, rebuilt only when the set of users changes. */
function userGroups(ids: string[]) {
  if (groupCache?.ids !== ids) groupCache = { ids, out: buildGroups(ids) };
  return groupCache.out;
}

export function RoadUserSimulator() {
  const userId = useStore((s) => s.selectedUserId);
  const alert = useStore((s) => s.alerts[userId]);
  const sms = useStore((s) => s.sms[userId]);
  const voiceOn = useStore((s) => s.voiceOn);
  const now = useNow(500);
  const offRoute = useStore((s) => isOffRouteUser(s, userId));
  const groups = useStore((s) => userGroups(s.userIds));
  useAlertVoice(offRoute ? undefined : alert, voiceOn);
  const { corridor, cross, synthetic } = groups;
  const clock = new Date(sms?.received_at ?? now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
      <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
        <Smartphone className="h-4 w-4 text-cyan-400" /> Road User Dual-Channel Simulator
      </h2>
      <select
        value={userId}
        onChange={(e) => setState({ selectedUserId: e.target.value })}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
      >
        {!groups.has(userId) && <option value={userId}>{roadUserLabel(userId)}</option>}
        <optgroup label="In-Corridor Users">
          {corridor.map((id) => (
            <option key={id} value={id}>
              {roadUserLabel(id)}
            </option>
          ))}
        </optgroup>
        <optgroup label="Cross-Street / Off-Route Users">
          {cross.map((id) => (
            <option key={id} value={id}>
              {roadUserLabel(id)}
            </option>
          ))}
        </optgroup>
        {synthetic.length > 0 && (
          <optgroup label={`Synthetic traffic (first ${synthetic.length})`}>
            {synthetic.map((id) => (
              <option key={id} value={id}>
                {roadUserLabel(id)}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      {/* Phone frame */}
      <div className="mx-auto mt-3 max-w-sm rounded-[22px] border border-slate-700 bg-gradient-to-b from-indigo-950/70 via-slate-950 to-slate-950 p-2.5 shadow-inner">
        <div className="flex items-center justify-between px-2 text-[10px] text-slate-400">
          <span className="font-mono">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <span className="flex items-center gap-1">
            <Signal className="h-3 w-3" /> <Wifi className="h-3 w-3" />
          </span>
        </div>

        <div className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Channel A — SMS / Cell Broadcast</div>
        {sms && !offRoute ? (
          <div className="mt-1 rounded-2xl bg-slate-100/95 p-2.5 text-slate-900 shadow">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span className="flex items-center gap-1 font-semibold">
                <BellRing className="h-3 w-3 text-red-600" /> CLEARPATH • Cell Broadcast
              </span>
              <span>{clock}</span>
            </div>
            <span className="mt-1 inline-block rounded bg-emerald-600/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
              SENT ONCE (DEDUPLICATED)
            </span>
            <p className="mt-1 text-[11px] leading-snug">{sms.sms_text}</p>
            {sms.deep_link_url && (
              <Link
                to={sms.deep_link_url}
                target="_blank"
                rel="noopener"
                className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-blue-700 hover:underline"
              >
                {sms.deep_link_url} <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-1 rounded-2xl border border-dashed border-slate-700 p-2.5 text-center text-[11px] text-slate-500">
            {offRoute ? 'No SMS. Off-route users are never messaged.' : 'No SMS yet.'}
          </div>
        )}

        <div className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Channel B — Live Audio + Banner</div>
        <div className="mt-1">
          <LiveBanner alert={alert} now={now} offRoute={offRoute} />
        </div>
        {!offRoute && alert && alert.severity !== 'CLEARED' && (
          <p className="mt-1.5 px-1 text-[10px] italic text-slate-400">“{alert.audio_and_banner_text}”</p>
        )}
      </div>
    </section>
  );
}
