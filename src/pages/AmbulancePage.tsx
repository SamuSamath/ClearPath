import { Link } from 'react-router-dom';
import { MessagesSquare, Radio } from 'lucide-react';
import { AmbulanceConsole } from '../components/AmbulanceConsole';
import { CorridorMap } from '../components/CorridorMap';
import { KindBadge } from '../components/Badges';
import { JUNCTION_BY_ID } from '../data/corridorData';
import { useStore, type AppState, type StoredAlert } from '../state/store';
import { fmtMeters } from '../lib/geo';
import { Panel, RoleShell } from './RoleShell';

const SHOWN = 60;

let cache: { alerts: AppState['alerts']; out: { live: StoredAlert[]; total: number; police: number } } | null = null;
function liveAlerts(s: AppState) {
  if (cache?.alerts === s.alerts) return cache.out;
  const live: StoredAlert[] = [];
  let police = 0;
  for (const id in s.alerts) {
    const a = s.alerts[id];
    if (a.severity === 'CLEARED') continue;
    live.push(a);
    if (a.recipient_type === 'TRAFFIC_POLICE') police++;
  }
  // Officers first, then the nearest vehicles.
  live.sort((a, b) => (a.recipient_type === b.recipient_type ? a.eta_seconds - b.eta_seconds : a.recipient_type === 'TRAFFIC_POLICE' ? -1 : 1));
  const out = { live: live.slice(0, SHOWN), total: live.length, police };
  cache = { alerts: s.alerts, out };
  return out;
}

function OutboundAlerts() {
  const { live, total, police } = useStore(liveAlerts);
  const stats = useStore((s) => s.stats);
  const smsSent = useStore((s) => Object.keys(s.sms).length);
  const emergency = useStore((s) => s.telemetry.emergency_active);

  return (
    <Panel
      title="Alerts this ambulance is driving"
      icon={<Radio className="h-4 w-4 text-red-400" />}
      right={
        <Link to="/alerts" className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:underline">
          <MessagesSquare className="h-3.5 w-3.5" /> All messages
        </Link>
      }
      className="flex min-h-0 flex-col"
    >
      <div className="grid grid-cols-3 gap-2 text-center">
        <Tile label="Live alerts" value={total} />
        <Tile label="Officers" value={police} />
        <Tile label="SMS sent" value={smsSent} />
        <Tile label="Matched" value={stats?.corridor_matched ?? 0} />
        <Tile label="Off-route dropped" value={stats?.off_route_dropped ?? 0} />
        <Tile label="SMS deduped" value={stats?.sms_deduplicated ?? 0} />
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {live.length === 0 ? (
          <p className="py-6 text-center text-[11px] text-slate-500">
            {emergency ? 'No one within 120 s ahead right now.' : 'Activate emergency mode to start routing alerts.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {live.map((a) => (
              <li key={a.recipient_id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] text-slate-100">
                    {a.recipient_id}
                    <span className="text-slate-500">
                      {' '}
                      • {a.recipient_type === 'TRAFFIC_POLICE' ? JUNCTION_BY_ID[a.recipient_id]?.short_name ?? 'Officer' : a.segment_id}
                    </span>
                  </span>
                  <KindBadge kind={a.severity} />
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                  ETA {a.eta_seconds}s • {fmtMeters(a.distance_meters)} • {a.channels.join(' + ')}
                </div>
              </li>
            ))}
            {total > live.length && <li className="py-1 text-center text-[10px] text-slate-500">+{total - live.length} more</li>}
          </ul>
        )}
      </div>
    </Panel>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="font-mono text-sm font-semibold text-slate-100">{value}</div>
    </div>
  );
}

export function AmbulancePage() {
  return (
    <RoleShell fill>
      <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[320px_1fr_330px]">
        <div className="order-2 min-w-0 lg:order-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <AmbulanceConsole />
        </div>
        <div className="order-1 h-[58vh] min-w-0 lg:order-2 lg:h-auto lg:min-h-0">
          <CorridorMap />
        </div>
        <div className="order-3 flex min-w-0 flex-col lg:min-h-0">
          <OutboundAlerts />
        </div>
      </div>
    </RoleShell>
  );
}
