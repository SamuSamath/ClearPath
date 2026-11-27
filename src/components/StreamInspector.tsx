import { X } from 'lucide-react';
import { setState, useStore } from '../state/store';
import { TOPICS } from '../config/env';
import { cx } from '../lib/ui';

const HIGHLIGHT_KEYS = ['channels', 'send_sms_now', 'eta_seconds', 'severity'];

function JsonView({ value, highlight }: { value: unknown; highlight?: boolean }) {
  if (value == null) return <div className="p-3 text-[11px] text-slate-500">Waiting for the first packet…</div>;
  const lines = JSON.stringify(value, null, 2).split('\n');
  return (
    <pre className="overflow-x-auto p-2.5 font-mono text-[10.5px] leading-[1.45] text-slate-300">
      {lines.map((ln, i) => {
        const key = /^\s*"([^"]+)":/.exec(ln)?.[1];
        const hot = highlight && key && HIGHLIGHT_KEYS.includes(key);
        const cleared = hot && key === 'severity' && ln.includes('CLEARED');
        return (
          <div key={i} className={cx(hot && 'rounded bg-cyan-500/10 text-cyan-200', cleared && 'bg-emerald-500/15 text-emerald-300')}>
            {ln}
          </div>
        );
      })}
    </pre>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="font-mono text-sm font-semibold text-slate-100">{value}</div>
    </div>
  );
}

export function StreamInspector() {
  const open = useStore((s) => s.inspectorOpen);
  const stats = useStore((s) => s.stats);
  const tel = useStore((s) => s.lastInputTelemetry);
  const ru = useStore((s) => s.lastInputRoadUser);
  const out = useStore((s) => s.lastOutput);
  const recent = useStore((s) => s.recentOutputs);
  const mode = useStore((s) => s.mode);

  return (
    <aside
      className={cx(
        'fixed bottom-0 right-0 top-16 z-[1100] flex w-full max-w-[480px] flex-col border-l border-slate-800 bg-slate-950 shadow-2xl transition-transform duration-300',
        open ? 'translate-x-0' : 'translate-x-full',
      )}
      aria-hidden={!open}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <div className="text-sm font-bold text-white">Condense Stream Inspector</div>
          <div className="text-[10px] text-slate-500">{mode === 'LIVE' ? 'Live gateway frames' : 'Sandbox engine frames (same envelope format)'}</div>
        </div>
        <button onClick={() => setState({ inspectorOpen: false })} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2 px-4 py-3">
        <Metric label="Ingested ev/s" value={stats?.ingested_events_per_sec ?? '—'} />
        <Metric label="Corridor matched" value={stats?.corridor_matched ?? '—'} />
        <Metric label="Off-route dropped" value={stats?.off_route_dropped ?? '—'} />
        <Metric label="SMS deduplicated" value={stats?.sms_deduplicated ?? '—'} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto px-4 pb-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/60">
            <div className="border-b border-slate-800 px-2.5 py-1.5 font-mono text-[10px] text-sky-300">IN • {TOPICS.ambulanceTelemetry}</div>
            <JsonView value={tel} />
          </div>
          <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/60">
            <div className="border-b border-slate-800 px-2.5 py-1.5 font-mono text-[10px] text-sky-300">IN • {TOPICS.roadUsersState}</div>
            <JsonView value={ru} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="min-w-0 rounded-lg border border-cyan-900/60 bg-slate-900/60">
            <div className="border-b border-slate-800 px-2.5 py-1.5 font-mono text-[10px] text-cyan-300">OUT • {TOPICS.routedAlerts}</div>
            <JsonView value={out} highlight />
          </div>
          <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/60">
            <div className="border-b border-slate-800 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Recent routed alerts</div>
            <ul className="max-h-56 overflow-y-auto p-1.5 font-mono text-[10px]">
              {recent.map((a, i) => (
                <li key={i} className="flex justify-between gap-2 px-1 py-0.5 text-slate-400">
                  <span className="truncate">{a.recipient_id}</span>
                  <span className={cx(a.severity === 'CLEARED' ? 'text-emerald-400' : a.send_sms_now ? 'text-amber-300' : 'text-slate-300')}>
                    {a.severity === 'CLEARED' ? 'CLEARED' : `${a.eta_seconds}s`}
                    {a.send_sms_now ? ' • SMS' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </aside>
  );
}
