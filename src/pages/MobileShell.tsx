import type { ReactNode } from 'react';
import { Activity } from 'lucide-react';
import { useStore } from '../state/store';
import { cx } from '../lib/ui';
import { NavMenu } from '../components/NavMenu';

export function MobileShell({ title, children }: { title: string; children: ReactNode }) {
  const mode = useStore((s) => s.mode);
  const conn = useStore((s) => s.conn);
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-md px-4 pb-10 pt-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-red-400" />
            <div className="leading-tight">
              <div className="text-sm font-bold">ClearPath</div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">{title}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
          <span
            className={cx(
              'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ring-1',
              mode === 'LIVE' ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40' : 'bg-amber-500/15 text-amber-300 ring-amber-500/40',
            )}
          >
            {mode === 'LIVE' ? (conn === 'OPEN' ? 'Live' : 'Connecting') : 'Sandbox'}
          </span>
          <NavMenu always />
          </div>
        </div>
        {children}
        <p className="mt-8 text-center text-[10px] text-slate-600">
          Synthetic telemetry only; does not control real vehicles or live traffic infrastructure.
        </p>
      </div>
    </div>
  );
}
