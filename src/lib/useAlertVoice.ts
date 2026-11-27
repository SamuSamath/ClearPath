import { useEffect, useRef } from 'react';
import type { RoutedAlert } from '../types/clearpath';
import { speak } from './speech';

/**
 * Speaks a recipient's live banner text when Voice Audio is on.
 * GUESS: the banner refreshes every second, but speaking every second is unusable, so it speaks on
 * first alert, on each severity escalation, every 15 s while active, and once on CLEARED.
 */
export function useAlertVoice(alert: RoutedAlert | undefined, enabled: boolean) {
  const last = useRef<{ id: string; sev: string; at: number } | null>(null);
  useEffect(() => {
    if (!alert) {
      last.current = null;
      return;
    }
    const prev = last.current;
    const now = Date.now();
    const changed = !prev || prev.id !== alert.recipient_id || prev.sev !== alert.severity;
    const repeat = prev && alert.severity !== 'CLEARED' && now - prev.at > 15000;
    if (!changed && !repeat) return;
    last.current = { id: alert.recipient_id, sev: alert.severity, at: now };
    if (!enabled) return;
    if (!prev && alert.severity === 'CLEARED') return; // don't announce a stale clear on selection
    speak(alert.audio_and_banner_text, { interrupt: true });
  }, [alert, enabled]);
}
