import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2 } from 'lucide-react';
import { CorridorMap } from '../components/CorridorMap';
import { LiveBanner } from '../components/RoadUserSimulator';
import { ROUTE, SEGMENT_BY_ID, SEGMENT_START } from '../data/corridorData';
import { CLEARED_HOLD_MS, setState, useStore, type AppState, type StoredAlert } from '../state/store';
import { useNow } from '../lib/useNow';
import { useAlertVoice } from '../lib/useAlertVoice';
import { speak } from '../lib/speech';
import { fmtMeters } from '../lib/geo';
import { MobileShell } from './MobileShell';

/**
 * The SMS link carries only the segment, not the user. GUESS: show `?u=USR-xxx` if present,
 * otherwise the most urgent live alert on that segment (or one that just cleared).
 */
function pickAlert(s: AppState, segmentId: string, userParam: string | null, now: number): StoredAlert | undefined {
  if (userParam) return s.alerts[userParam];
  const onSeg: StoredAlert[] = [];
  for (const id in s.alerts) {
    const a = s.alerts[id];
    if (a.recipient_type === 'ROAD_USER' && a.segment_id === segmentId) onSeg.push(a);
  }
  const live = onSeg.filter((a) => a.severity !== 'CLEARED').sort((a, b) => a.eta_seconds - b.eta_seconds);
  if (live.length) return live[0];
  return onSeg.filter((a) => now - a.received_at < CLEARED_HOLD_MS).sort((a, b) => b.received_at - a.received_at)[0];
}

export function LiveMobile() {
  const { segmentId = '' } = useParams();
  const [q] = useSearchParams();
  const seg = SEGMENT_BY_ID[segmentId];
  if (!seg) {
    return (
      <MobileShell title="Unknown road">
        <p className="text-sm text-slate-400">No segment called “{segmentId}” on BLR-CORRIDOR-01.</p>
      </MobileShell>
    );
  }
  return <LiveView segmentId={segmentId} amb={q.get('amb') ?? 'AMB-101'} user={q.get('u')} />;
}

function LiveView({ segmentId, amb, user }: { segmentId: string; amb: string; user: string | null }) {
  const now = useNow(500);
  const alert = useStore((s) => pickAlert(s, segmentId, user, now));
  const voiceOn = useStore((s) => s.voiceOn);
  const t = useStore((s) => s.telemetry);
  useAlertVoice(alert, voiceOn);
  const seg = SEGMENT_BY_ID[segmentId];

  const focus = useMemo(() => {
    const pts = seg.waypoints;
    const lat = pts.map((p) => p[0]);
    const lng = pts.map((p) => p[1]);
    const pad = 0.0025;
    return [
      [Math.min(...lat) - pad, Math.min(...lng) - pad],
      [Math.max(...lat) + pad, Math.max(...lng) + pad],
    ] as [number, number][];
  }, [seg]);

  const ambS = ROUTE.project([t.latitude, t.longitude]);
  const toSeg = SEGMENT_START[segmentId] - ambS;

  return (
    <MobileShell title={`Live road view • ${segmentId}`}>
      <div className="h-64 overflow-hidden rounded-2xl">
        <CorridorMap focus={focus} compact className="rounded-2xl" />
      </div>

      <div className="mt-4">
        <LiveBanner alert={alert} now={now} big />
      </div>
      {(!alert || (alert.severity === 'CLEARED' && now - alert.received_at >= CLEARED_HOLD_MS)) && (
        <p className="mt-2 text-center text-xs text-slate-500">
          {t.emergency_active
            ? toSeg > 0
              ? `${amb} is ${fmtMeters(toSeg)} from your road.`
              : `${amb} is on or past your road.`
            : `${amb} is not in emergency mode.`}
        </p>
      )}

      <button
        onClick={() => {
          setState({ voiceOn: true });
          speak(alert?.audio_and_banner_text ?? 'No active ambulance alert on your road.', { interrupt: true });
        }}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 py-3.5 text-base font-semibold text-slate-100 active:scale-[0.99]"
      >
        <Volume2 className="h-5 w-5" /> Replay Voice Alert
      </button>
      <p className="mt-1 text-center text-[10px] text-slate-500">Voice alerts {voiceOn ? 'on' : 'start after you tap once'}.</p>

      <Link to="/" className="mt-5 inline-flex items-center gap-1 text-sm text-cyan-400">
        <ArrowLeft className="h-4 w-4" /> Return to Control Tower
      </Link>
    </MobileShell>
  );
}
