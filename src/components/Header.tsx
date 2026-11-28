import { useLocation } from 'react-router-dom';
import { Activity, Ambulance, Gauge, ScanSearch, TrafficCone, Users, Volume2, VolumeX, Wifi, FlaskConical } from 'lucide-react';
import { activeUserAlerts, junctionsPreAlerted, setState, userCounts, useStore } from '../state/store';
import { liveAvailable, startMode } from '../engine/transport';
import { JUNCTIONS } from '../data/corridorData';
import { speechSupported, stopSpeech, unlockSpeech } from '../lib/speech';
import { cx } from '../lib/ui';
import { WS_URL } from '../config/env';
import { NavMenu } from './NavMenu';

function Kpi({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5">
      <span className={cx('shrink-0', accent ?? 'text-slate-400')}>{icon}</span>
      <div className="min-w-0 leading-tight">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
        <div className="truncate font-mono text-[11px] text-slate-100">{value}</div>
      </div>
    </div>
  );
}

export function Header() {
  const { pathname } = useLocation();
  const mode = useStore((s) => s.mode);
  const conn = useStore((s) => s.conn);
  const t = useStore((s) => s.telemetry);
  const alerted = useStore(activeUserAlerts);
  const preAlerted = useStore(junctionsPreAlerted);
  const totalUsers = useStore((s) => userCounts(s).total);
  const latency = useStore((s) => s.stats?.latency_ms ?? null);
  const voiceOn = useStore((s) => s.voiceOn);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const live = mode === 'LIVE';

  const toggleVoice = () => {
    if (voiceOn) {
      stopSpeech();
      setState({ voiceOn: false });
    } else {
      unlockSpeech();
      setState({ voiceOn: true });
    }
  };

  return (
    <header className="fixed inset-x-0 top-0 z-[1000] flex h-16 items-center gap-3 border-b border-slate-800 bg-slate-950/95 px-3 backdrop-blur lg:px-4">
      {/* On the main page there is no page nav bar, so the menu shows at every width there. */}
      <NavMenu always={pathname === '/'} />
      <div className="flex shrink-0 items-center gap-2">
        <div className="relative grid h-9 w-9 place-items-center rounded-lg bg-red-500/15 ring-1 ring-red-500/40">
          <Activity className="h-5 w-5 text-red-400" />
          {t.emergency_active && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-red-500" />}
        </div>
        <div className="hidden leading-tight sm:block">
          <div className="text-sm font-bold tracking-wide text-white">ClearPath</div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Control Tower</div>
        </div>
        <span
          className={cx(
            'ml-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider',
            live ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40' : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40',
          )}
        >
          <span
            className={cx(
              'h-2 w-2 rounded-full',
              live ? (conn === 'OPEN' ? 'bg-emerald-400' : 'animate-pulse bg-slate-400') : 'bg-amber-400',
            )}
          />
          {live ? (conn === 'OPEN' ? 'Live Condense Stream' : 'Connecting…') : 'Sandbox Simulation'}
        </span>
      </div>

      <div className="hidden min-w-0 flex-1 grid-cols-[1.4fr_1fr_1fr_1fr] gap-2 xl:grid">
        <Kpi
          icon={<Ambulance className="h-4 w-4" />}
          accent={t.emergency_active ? 'text-red-400' : undefined}
          label="Ambulance"
          value={`${t.ambulance_id} • ${Math.round(t.speed_kmh)} km/h • ${t.current_segment_id}`}
        />
        <Kpi icon={<Users className="h-4 w-4" />} accent="text-cyan-400" label="Corridor targets" value={`${alerted} / ${totalUsers} Alerted`} />
        <Kpi icon={<TrafficCone className="h-4 w-4" />} accent="text-amber-400" label="Junctions pre-alerted" value={`${preAlerted} / ${JUNCTIONS.length} Signals`} />
        <Kpi
          icon={<Gauge className="h-4 w-4" />}
          accent="text-emerald-400"
          label={live ? 'Pipeline latency' : 'Pipeline latency (sim)'}
          value={latency == null ? '—' : `${latency} ms`}
        />
      </div>
      <div className="flex-1 xl:hidden" />

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          onClick={toggleVoice}
          disabled={!speechSupported()}
          title="Speak road-user alerts aloud"
          className={cx(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ring-1 transition',
            voiceOn ? 'bg-cyan-500/15 text-cyan-200 ring-cyan-500/50' : 'bg-slate-900 text-slate-300 ring-slate-700 hover:bg-slate-800',
          )}
        >
          {voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          <span className="hidden md:inline">Voice Audio: {voiceOn ? 'ON' : 'OFF'}</span>
        </button>
        <button
          onClick={() => setState({ inspectorOpen: !inspectorOpen })}
          className={cx(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ring-1 transition',
            inspectorOpen ? 'bg-cyan-500/15 text-cyan-200 ring-cyan-500/50' : 'bg-slate-900 text-slate-300 ring-slate-700 hover:bg-slate-800',
          )}
        >
          <ScanSearch className="h-4 w-4" />
          <span className="hidden md:inline">Condense Stream Inspector</span>
        </button>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-slate-700">
          <button
            onClick={() => !live && startMode('LIVE')}
            disabled={!liveAvailable}
            title={liveAvailable ? `Connect to ${WS_URL}` : 'Set VITE_WS_URL to enable live mode'}
            className={cx(
              'inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold',
              live ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-900 text-slate-400 hover:bg-slate-800',
              !liveAvailable && 'cursor-not-allowed opacity-50 hover:bg-slate-900',
            )}
          >
            <Wifi className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Live WS</span>
          </button>
          <button
            onClick={() => live && startMode('SANDBOX')}
            className={cx(
              'inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold',
              !live ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-900 text-slate-400 hover:bg-slate-800',
            )}
            title="Sandbox Demo Mode"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sandbox</span>
          </button>
        </div>
      </div>
    </header>
  );
}
