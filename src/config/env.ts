// Single place for environment-driven settings. Change the topic prefix here or via VITE_TOPIC_PREFIX.

export const TOPIC_PREFIX: string = (import.meta.env.VITE_TOPIC_PREFIX || 'clearpath').trim();

export const TOPICS = {
  ambulanceTelemetry: `${TOPIC_PREFIX}.ambulance-telemetry`,
  roadUsersState: `${TOPIC_PREFIX}.road-users-state`,
  junctionState: `${TOPIC_PREFIX}.junction-state`,
  routedAlerts: `${TOPIC_PREFIX}.routed-alerts`,
} as const;

export const WS_URL: string = (import.meta.env.VITE_WS_URL || '').trim();

function deriveApiBase(ws: string): string {
  if (!ws) return '';
  try {
    const u = new URL(ws);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    return u.origin;
  } catch {
    return '';
  }
}

export const API_BASE_URL: string = ((import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '').trim() || deriveApiBase(WS_URL)).replace(/\/$/, '');

export const AMBULANCE_ID = 'AMB-101';
export const ROUTE_ID = 'BLR-CORRIDOR-01';
