import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Car, ExternalLink, FilterX, MessageSquareText, MessagesSquare, Search, ShieldAlert, TrafficCone } from 'lucide-react';
import { KindBadge, KIND_LABEL, fmtClock } from '../components/Badges';
import { JUNCTIONS, JUNCTION_BY_ID, isOffRouteSegment, roadUserLabel } from '../data/corridorData';
import { MESSAGE_LOG_MAX, policeStatus, useStore, type AppState, type LogEntry, type LogKind } from '../state/store';
import { fmtMeters } from '../lib/geo';
import { isPulledAside } from '../lib/vehicles';
import { cx } from '../lib/ui';
import { Panel, RoleShell } from './RoleShell';

const ROWS = 250;
const KINDS: LogKind[] = ['EARLY_WARNING', 'DIRECTIONAL_APPROACH', 'IMMEDIATE_CLEARANCE', 'CLEARED', 'LANE_CLEARED'];

interface Filters {
  j: string; // junction id or ''
  r: '' | 'ROAD_USER' | 'TRAFFIC_POLICE';
  type: '' | 'SMS' | LogKind;
  v: string; // vehicle / recipient id
  q: string;
}

function useFilters(): [Filters, (patch: Partial<Filters>) => void, () => void] {
  const [sp, setSp] = useSearchParams();
  const f: Filters = {
    j: sp.get('j') ?? '',
    r: (sp.get('r') as Filters['r']) ?? '',
    type: (sp.get('type') as Filters['type']) ?? '',
    v: sp.get('v') ?? '',
    q: sp.get('q') ?? '',
  };
  const set = (patch: Partial<Filters>) => {
    const next = new URLSearchParams(sp);
    for (const [k, val] of Object.entries(patch)) {
      if (val) next.set(k, String(val));
      else next.delete(k);
    }
    setSp(next, { replace: true });
  };
  return [f, set, () => setSp(new URLSearchParams(), { replace: true })];
}

function matches(e: LogEntry, f: Filters, needle: string): boolean {
  if (f.j && e.junction_id !== f.j) return false;
  if (f.r && e.recipient_type !== f.r) return false;
  if (f.type === 'SMS' ? !e.sms : f.type && e.kind !== f.type) return false;
  if (f.v && e.recipient_id !== f.v) return false;
  if (needle && !(e.recipient_id.toUpperCase().includes(needle) || e.text.toUpperCase().includes(needle))) return false;
  return true;
}

interface JunctionSummary {
  messages: number;
  sms: number;
  vehiclesMessaged: number;
  last: LogEntry | null;
}

let sumCache: { log: LogEntry[]; out: Record<string, JunctionSummary> } | null = null;
function junctionSummaries(s: AppState): Record<string, JunctionSummary> {
  if (sumCache?.log === s.messageLog) return sumCache.out;
  const out: Record<string, JunctionSummary> = {};
  const vehicles: Record<string, Set<string>> = {};
  for (const j of JUNCTIONS) {
    out[j.junction_id] = { messages: 0, sms: 0, vehiclesMessaged: 0, last: null };
    vehicles[j.junction_id] = new Set();
  }
  for (const e of s.messageLog) {
    if (!e.junction_id || !out[e.junction_id]) continue;
    const o = out[e.junction_id];
    o.messages++;
    if (e.sms) o.sms++;
    o.last = e;
    if (e.recipient_type === 'ROAD_USER') vehicles[e.junction_id].add(e.recipient_id);
  }
  for (const id in out) out[id].vehiclesMessaged = vehicles[id].size;
  sumCache = { log: s.messageLog, out };
  return out;
}

function JunctionTiles({ active, onPick }: { active: string; onPick: (id: string) => void }) {
  const sums = useStore(junctionSummaries);
  const statuses = useStore((s) => JUNCTIONS.map((j) => policeStatus(s, j.junction_id)).join('|'));
  const st = statuses.split('|');
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {JUNCTIONS.map((j, i) => {
        const sum = sums[j.junction_id];
        const on = active === j.junction_id;
        return (
          <button
            key={j.junction_id}
            onClick={() => onPick(on ? '' : j.junction_id)}
            className={cx(
              'rounded-xl border bg-slate-900/90 p-3 text-left transition',
              on ? 'border-cyan-500/70 ring-1 ring-cyan-500/40' : 'border-slate-800 hover:border-slate-700',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-amber-400">{j.junction_id}</span>
              <span
                className={cx(
                  'rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide',
                  st[i] === 'LANE_CLEARED' ? 'bg-emerald-500/20 text-emerald-300' : st[i] === 'ALERTED' ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-800 text-slate-400',
                )}
              >
                {st[i] === 'LANE_CLEARED' ? 'LANE CLEARED ✓' : st[i] === 'ALERTED' ? 'OFFICER ALERTED' : 'IDLE'}
              </span>
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-slate-100">{j.junction_name}</div>
            <div className="mt-2 grid grid-cols-3 gap-1 text-center">
              <Stat label="Messages" value={sum.messages} />
              <Stat label="SMS" value={sum.sms} />
              <Stat label="Vehicles" value={sum.vehiclesMessaged} />
            </div>
            <div className="mt-2 h-4 truncate text-[10px] text-slate-500">
              {sum.last ? `${fmtClock(sum.last.at)} • ${sum.last.recipient_id} • ${KIND_LABEL[sum.last.kind]}` : 'No messages yet'}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-slate-950/70 px-1 py-1">
      <div className="text-[8.5px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="font-mono text-xs font-semibold text-slate-100">{value}</div>
    </div>
  );
}

const selectCls = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none';

function FilterBar({ f, set, reset, recipients }: { f: Filters; set: (p: Partial<Filters>) => void; reset: () => void; recipients: string[] }) {
  const any = f.j || f.r || f.type || f.v || f.q;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Junction" value={f.j} onChange={(e) => set({ j: e.target.value })} className={selectCls}>
        <option value="">All junctions</option>
        {JUNCTIONS.map((j) => (
          <option key={j.junction_id} value={j.junction_id}>
            {j.junction_id}: {j.short_name}
          </option>
        ))}
      </select>
      <select aria-label="Recipient" value={f.r} onChange={(e) => set({ r: e.target.value as Filters['r'] })} className={selectCls}>
        <option value="">All recipients</option>
        <option value="ROAD_USER">Road users</option>
        <option value="TRAFFIC_POLICE">Traffic police</option>
      </select>
      <select aria-label="Alert type" value={f.type} onChange={(e) => set({ type: e.target.value as Filters['type'] })} className={selectCls}>
        <option value="">All alert types</option>
        <option value="SMS">SMS sent</option>
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <label className="relative">
        <Car className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
        <input
          aria-label="Vehicle"
          list="cp-recipients"
          value={f.v}
          onChange={(e) => set({ v: e.target.value.trim().toUpperCase() })}
          placeholder="Vehicle or junction id"
          className={cx(selectCls, 'w-48 pl-7')}
        />
        <datalist id="cp-recipients">
          {recipients.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
      </label>
      <label className="relative min-w-[12rem] flex-1">
        <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
        <input
          aria-label="Search messages"
          value={f.q}
          onChange={(e) => set({ q: e.target.value })}
          placeholder="Search message text"
          className={cx(selectCls, 'w-full pl-7')}
        />
      </label>
      {any && (
        <button onClick={reset} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-cyan-400 hover:bg-slate-900">
          <FilterX className="h-3.5 w-3.5" /> Clear filters
        </button>
      )}
    </div>
  );
}

function VehicleDetail({ id, entries }: { id: string; entries: number }) {
  const u = useStore((s) => s.roadUsers[id]);
  const alert = useStore((s) => s.alerts[id]);
  const sms = useStore((s) => s.sms[id]);
  const junction = JUNCTION_BY_ID[id];
  const offRoute = !junction && isOffRouteSegment(u?.segment_id);
  return (
    <Panel
      title={junction ? 'Selected junction' : 'Selected vehicle'}
      icon={junction ? <TrafficCone className="h-4 w-4 text-amber-400" /> : <Car className="h-4 w-4 text-cyan-400" />}
      right={<span className="font-mono text-[10px] text-slate-500">{entries} messages</span>}
    >
      <div className="text-sm font-semibold text-slate-100">{junction ? `${id} • ${junction.junction_name}` : roadUserLabel(id)}</div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 text-center sm:grid-cols-4">
        {junction ? (
          <>
            <Cell label="Cross street" value={junction.cross_street} />
            <Cell label="Approach arm" value={junction.approach_arm.replace(/_/g, ' ')} />
          </>
        ) : (
          <>
            <Cell label="Road" value={u?.segment_id ?? '—'} />
            <Cell label="Speed" value={u ? `${u.speed_kmh.toFixed(1)} km/h` : '—'} />
          </>
        )}
        <Cell label="Latest alert" value={alert ? KIND_LABEL[alert.severity] : offRoute ? 'Filtered out' : 'None'} />
        <Cell
          label={junction ? 'ETA' : 'Lane'}
          value={
            junction
              ? alert && alert.severity !== 'CLEARED'
                ? `${alert.eta_seconds}s • ${fmtMeters(alert.distance_meters)}`
                : '—'
              : offRoute
                ? 'Off-route'
                : isPulledAside(u)
                  ? 'Pulled aside'
                  : 'In lane'
          }
        />
      </div>
      <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2">
        <div className="mb-1 flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
          <MessageSquareText className="h-3 w-3" /> SMS inbox (sent once)
        </div>
        {sms ? (
          <>
            <p className="font-mono text-[10.5px] leading-relaxed text-slate-200">{sms.sms_text}</p>
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
              <span>{fmtClock(sms.received_at)}</span>
              {sms.deep_link_url && (
                <Link to={sms.deep_link_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-mono text-cyan-400 hover:underline">
                  {sms.deep_link_url} <ExternalLink className="h-3 w-3" />
                </Link>
              )}
            </div>
          </>
        ) : (
          <p className="text-[10.5px] text-slate-500">{offRoute ? 'Off-route vehicles are never messaged.' : 'No SMS yet.'}</p>
        )}
      </div>
    </Panel>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-slate-950/70 px-1.5 py-1">
      <div className="text-[8.5px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="truncate font-mono text-[10.5px] font-semibold text-slate-100">{value}</div>
    </div>
  );
}

export function AlertsDashboard() {
  const [f, set, reset] = useFilters();
  const log = useStore((s) => s.messageLog);
  const needle = f.q.trim().toUpperCase();

  const { rows, matched, recipients, vehicleEntries } = useMemo(() => {
    const rows: LogEntry[] = [];
    let matched = 0;
    let vehicleEntries = 0;
    const rec = new Set<string>();
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      rec.add(e.recipient_id);
      if (f.v && e.recipient_id === f.v) vehicleEntries++;
      if (!matches(e, f, needle)) continue;
      matched++;
      if (rows.length < ROWS) rows.push(e);
    }
    const recipients = [...rec].sort().slice(0, 500);
    return { rows, matched, recipients, vehicleEntries };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, f.j, f.r, f.type, f.v, needle]);

  return (
    <RoleShell>
      <div className="flex flex-col gap-3">
        <JunctionTiles active={f.j} onPick={(j) => set({ j })} />

        <div className={cx('grid gap-3', f.v && 'xl:grid-cols-[1fr_380px]')}>
          <Panel
            title="Junction alerts & vehicle messages"
            icon={<MessagesSquare className="h-4 w-4 text-cyan-400" />}
            right={
              <span className="font-mono text-[10px] text-slate-500">
                {matched} of {log.length} messages{log.length >= MESSAGE_LOG_MAX ? ' (latest kept)' : ''}
              </span>
            }
            className="min-w-0"
          >
            <FilterBar f={f} set={set} reset={reset} recipients={recipients} />
            <p className="mt-1.5 text-[10px] text-slate-500">
              Each row is a message event: an SMS, a change of alert level, a clearance or an officer confirmation. The once-a-second countdown
              updates in between are not repeated here.
            </p>
            <div className="mt-2 max-h-[62vh] overflow-auto rounded-lg border border-slate-800">
              <table className="w-full min-w-[760px] text-left text-[11px]">
                <thead className="sticky top-0 z-10 bg-slate-900 text-[9.5px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Time</th>
                    <th className="px-2 font-semibold">Junction</th>
                    <th className="px-2 font-semibold">Recipient</th>
                    <th className="px-2 font-semibold">Type</th>
                    <th className="px-2 font-semibold">Channel</th>
                    <th className="px-2 text-right font-semibold">ETA / dist</th>
                    <th className="px-2 font-semibold">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-2 py-8 text-center text-slate-500">
                        {log.length === 0 ? 'No messages yet. Activate emergency mode on the Ambulance Operator page.' : 'No messages match these filters.'}
                      </td>
                    </tr>
                  )}
                  {rows.map((e) => (
                    <tr key={e.seq} className={cx('border-t border-slate-800/70 align-top', f.v === e.recipient_id && 'bg-cyan-500/5')}>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-400">{fmtClock(e.at)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {e.junction_id ? (
                          <button onClick={() => set({ j: e.junction_id! })} className="font-mono text-amber-300 hover:underline">
                            {e.junction_id}
                          </button>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <button onClick={() => set({ v: e.recipient_id })} className="inline-flex items-center gap-1 font-mono text-slate-100 hover:text-cyan-300 hover:underline">
                          {e.recipient_type === 'TRAFFIC_POLICE' ? <ShieldAlert className="h-3 w-3 text-amber-400" /> : <Car className="h-3 w-3 text-cyan-400" />}
                          {e.recipient_id}
                        </button>
                        <div className="text-[9.5px] text-slate-500">{e.segment_id}</div>
                      </td>
                      <td className="px-2 py-1.5">
                        <KindBadge kind={e.kind} />
                        {e.sms && <div className="mt-0.5 text-[9px] font-bold text-emerald-400">SMS SENT</div>}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[10px] text-slate-400">{e.channels.map((c) => c.replace(/_/g, ' ')).join(' + ')}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-slate-300">
                        {e.eta_seconds != null ? `${e.eta_seconds}s` : '—'}
                        {e.distance_meters != null && <div className="text-[10px] text-slate-500">{fmtMeters(e.distance_meters)}</div>}
                      </td>
                      <td className="px-2 py-1.5 text-slate-300">
                        {e.text}
                        {e.deep_link_url && (
                          <Link to={e.deep_link_url} target="_blank" rel="noopener" className="ml-1 inline-flex items-center gap-0.5 font-mono text-[10px] text-cyan-400 hover:underline">
                            open <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {matched > rows.length && <p className="mt-1.5 text-center text-[10px] text-slate-500">Showing the newest {rows.length}. Narrow the filters to see older ones.</p>}
          </Panel>
          {f.v && <VehicleDetail id={f.v} entries={vehicleEntries} />}
        </div>
      </div>
    </RoleShell>
  );
}
