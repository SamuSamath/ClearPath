import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, MessagesSquare, Search, Users } from 'lucide-react';
import { CorridorMap } from '../components/CorridorMap';
import { RoadUserSimulator } from '../components/RoadUserSimulator';
import { KindBadge } from '../components/Badges';
import { SEGMENTS, isOffRouteSegment, roadUserLabel } from '../data/corridorData';
import { CROWD_SIZES } from '../data/crowd';
import { controls } from '../engine/transport';
import { getState, setState, userCounts, userVisual, useStore } from '../state/store';
import { useNow } from '../lib/useNow';
import { isPulledAside } from '../lib/vehicles';
import { VISUAL_COLOR, cx } from '../lib/ui';
import { Panel, RoleShell } from './RoleShell';

type StatusFilter = 'ALL' | 'ALERTED' | 'ASIDE' | 'SMS' | 'OFF_ROUTE';
const ROWS = 150;

function UserTable() {
  const ids = useStore((s) => s.userIds);
  // Re-read positions/alerts on each 1 s clock tick instead of on every stream frame.
  const now = useNow(1000);
  const selected = useStore((s) => s.selectedUserId);
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');

  const rows = useMemo(() => {
    const s = getState();
    const needle = q.trim().toUpperCase();
    const out: { id: string; aside: boolean }[] = [];
    let matched = 0;
    for (const id of ids) {
      const u = s.roadUsers[id];
      if (!u) continue;
      if (needle && !id.includes(needle)) continue;
      if (seg !== 'ALL' && (seg === 'CROSS' ? !isOffRouteSegment(u.segment_id) : u.segment_id !== seg)) continue;
      const a = s.alerts[id];
      const aside = isPulledAside(u);
      if (status === 'ALERTED' && !(a && a.severity !== 'CLEARED')) continue;
      if (status === 'ASIDE' && !aside) continue;
      if (status === 'SMS' && !s.sms[id]) continue;
      if (status === 'OFF_ROUTE' && !isOffRouteSegment(u.segment_id)) continue;
      matched++;
      if (out.length < ROWS) out.push({ id, aside });
    }
    return { out, matched };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, now, q, seg, status]);

  const s = getState();
  return (
    <Panel
      title="Road users"
      icon={<Users className="h-4 w-4 text-cyan-400" />}
      right={<span className="font-mono text-[10px] text-slate-500">{rows.matched} match{rows.matched === 1 ? '' : 'es'}</span>}
      className="flex min-h-0 flex-col"
    >
      <div className="grid grid-cols-[1fr_auto_auto] gap-1.5">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find vehicle id"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-7 pr-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
          />
        </label>
        <select value={seg} onChange={(e) => setSeg(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100">
          <option value="ALL">All roads</option>
          {SEGMENTS.map((sg) => (
            <option key={sg.segment_id} value={sg.segment_id}>
              {sg.segment_id}
            </option>
          ))}
          <option value="CROSS">Cross streets</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100">
          <option value="ALL">Any status</option>
          <option value="ALERTED">Alert live</option>
          <option value="SMS">Got SMS</option>
          <option value="ASIDE">Pulled aside</option>
          <option value="OFF_ROUTE">Off-route</option>
        </select>
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-900 text-[9.5px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-1 pl-1 font-semibold">Vehicle</th>
              <th className="font-semibold">Road</th>
              <th className="text-right font-semibold">km/h</th>
              <th className="pl-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.out.map(({ id, aside }) => {
              const u = s.roadUsers[id];
              const a = s.alerts[id];
              const vis = userVisual(s, id, now);
              return (
                <tr
                  key={id}
                  onClick={() => setState({ selectedUserId: id })}
                  className={cx('cursor-pointer border-t border-slate-800/70 hover:bg-slate-800/40', selected === id && 'bg-cyan-500/10')}
                >
                  <td className="py-1.5 pl-1">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: VISUAL_COLOR[vis], boxShadow: aside ? '0 0 0 2px #22d3ee' : undefined }} />
                    <span className="font-mono text-slate-100">{id}</span>
                  </td>
                  <td className="font-mono text-slate-400">{u?.segment_id}</td>
                  <td className="text-right font-mono text-slate-300">{u ? u.speed_kmh.toFixed(0) : '—'}</td>
                  <td className="pl-2">
                    {isOffRouteSegment(u?.segment_id) ? (
                      <span className="text-[10px] text-slate-500">Filtered out</span>
                    ) : a && (a.severity !== 'CLEARED' || vis === 'CLEARED') ? (
                      <span className="inline-flex items-center gap-1">
                        <KindBadge kind={a.severity} />
                        {a.severity !== 'CLEARED' && <span className="font-mono text-[10px] text-slate-400">{a.eta_seconds}s</span>}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">Idle</span>
                    )}
                    {aside && <span className="ml-1 text-[10px] font-semibold text-cyan-300">aside</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.matched > rows.out.length && (
          <p className="py-2 text-center text-[10px] text-slate-500">Showing the first {rows.out.length}. Narrow the filters to see others.</p>
        )}
      </div>
    </Panel>
  );
}

function SelectedUser() {
  const id = useStore((s) => s.selectedUserId);
  const u = useStore((s) => s.roadUsers[id]);
  const count = useStore((s) => {
    let n = 0;
    for (const e of s.messageLog) if (e.recipient_id === id) n++;
    return n;
  });
  const aside = isPulledAside(u);
  return (
    <Panel
      title="Selected vehicle"
      icon={<Car className="h-4 w-4 text-cyan-400" />}
      right={
        <Link to={`/alerts?v=${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:underline">
          <MessagesSquare className="h-3.5 w-3.5" /> {count} message{count === 1 ? '' : 's'}
        </Link>
      }
    >
      <div className="text-xs font-semibold text-slate-100">{roadUserLabel(id)}</div>
      {u ? (
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
          <Mini label="Road" value={u.segment_id} />
          <Mini label="Speed" value={`${u.speed_kmh.toFixed(1)} km/h`} />
          <Mini label="Lane" value={isOffRouteSegment(u.segment_id) ? 'Off-route' : aside ? 'Pulled aside' : 'In lane'} />
        </div>
      ) : (
        <p className="mt-1 text-[11px] text-slate-500">No position received yet.</p>
      )}
    </Panel>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-slate-950/70 px-1.5 py-1">
      <div className="text-[8.5px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="truncate font-mono text-[10.5px] font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function CrowdControl() {
  const mode = useStore((s) => s.mode);
  const crowd = useStore((s) => s.crowd);
  const counts = useStore(userCounts);
  return (
    <Panel title="Traffic volume" icon={<Users className="h-4 w-4 text-slate-400" />}>
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>
          <span className="font-mono text-slate-100">{counts.total}</span> vehicles • {counts.corridor} in corridor • {counts.offRoute} off-route
        </span>
      </div>
      {mode === 'SANDBOX' ? (
        <>
          <div className="mt-2 flex overflow-hidden rounded-md ring-1 ring-slate-700">
            {CROWD_SIZES.map((n) => (
              <button
                key={n}
                onClick={() => controls.setCrowd(n)}
                className={cx('flex-1 px-2 py-1 font-mono text-[11px]', crowd === n ? 'bg-slate-700 text-white' : 'bg-slate-900 text-slate-400 hover:bg-slate-800')}
              >
                {n === 0 ? 'Brief 12' : `+${n}`}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10px] text-slate-500">Adds synthetic vehicles to load-test the map, routing and dashboard.</p>
        </>
      ) : (
        <p className="mt-1.5 text-[10px] text-slate-500">Live mode shows every vehicle the gateway streams.</p>
      )}
    </Panel>
  );
}

export function RoadUsersPage() {
  return (
    <RoleShell fill>
      <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[1fr_400px_360px]">
        <div className="h-[50vh] min-w-0 lg:h-auto lg:min-h-0">
          <CorridorMap />
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          <CrowdControl />
          <UserTable />
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <SelectedUser />
          <RoadUserSimulator />
        </div>
      </div>
    </RoleShell>
  );
}
