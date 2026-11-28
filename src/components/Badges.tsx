import type { LogKind } from '../state/store';
import { SEV_COLOR, SEV_LABEL } from '../lib/ui';

export const KIND_LABEL: Record<LogKind, string> = { ...SEV_LABEL, LANE_CLEARED: 'LANE CLEARED ✓' };
export const KIND_COLOR: Record<LogKind, string> = {
  IMMEDIATE_CLEARANCE: SEV_COLOR.IMMEDIATE_CLEARANCE,
  DIRECTIONAL_APPROACH: SEV_COLOR.DIRECTIONAL_APPROACH,
  EARLY_WARNING: SEV_COLOR.EARLY_WARNING,
  CLEARED: SEV_COLOR.CLEARED,
  LANE_CLEARED: '#22d3ee',
};

export function KindBadge({ kind }: { kind: LogKind }) {
  const c = KIND_COLOR[kind];
  return (
    <span
      className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide"
      style={{ color: c, background: `${c}1f`, boxShadow: `inset 0 0 0 1px ${c}55` }}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
