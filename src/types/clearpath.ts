// Canonical ClearPath data contract (from the shared team brief). Keep field-for-field in sync
// with the Condense apps and the clearpath-ws-gateway.

export type SeverityLevel =
  | 'EARLY_WARNING'
  | 'DIRECTIONAL_APPROACH'
  | 'IMMEDIATE_CLEARANCE'
  | 'CLEARED';

export type DeliveryChannel = 'SMS_BROADCAST_LINK' | 'LIVE_AUDIO_AND_BANNER' | 'JUNCTION_LINK';

export interface AmbulanceTelemetry {
  event_id: string;
  ambulance_id: string;
  route_id: string;
  latitude: number;
  longitude: number;
  speed_kmh: number;
  heading_deg: number;
  emergency_active: boolean;
  current_segment_id: string;
  upcoming_junctions: string[];
  timestamp: string;
}

export interface RoadUserState {
  user_id: string;
  latitude: number;
  longitude: number;
  speed_kmh: number;
  heading_deg: number;
  segment_id: string;
  timestamp: string;
}

export interface JunctionState {
  junction_id: string;
  junction_name: string;
  latitude: number;
  longitude: number;
  approach_arm: string;
  congestion_level: 'HIGH' | 'MODERATE' | 'CLEAR';
  officer_status: 'PENDING' | 'LANE_CLEARED';
  timestamp: string;
}

export interface RoutedAlert {
  alert_id: string;
  ambulance_id: string;
  recipient_type: 'ROAD_USER' | 'TRAFFIC_POLICE';
  recipient_id: string;
  segment_id: string;
  channels: DeliveryChannel[];
  send_sms_now: boolean;
  severity: SeverityLevel;
  eta_seconds: number;
  distance_meters: number;
  sms_text: string | null;
  audio_and_banner_text: string;
  deep_link_url: string | null;
  timestamp: string;
}

export interface WsEnvelope {
  type: 'INITIAL_SNAPSHOT' | 'TELEMETRY_TICK' | 'ROAD_USERS_TICK' | 'JUNCTION_UPDATE' | 'ROUTED_ALERT' | 'PIPELINE_STATS';
  data: unknown;
}

/** Sent once by the gateway on connect so a freshly opened tab renders without waiting for the next tick. */
export interface InitialSnapshot {
  ambulance: AmbulanceTelemetry | null;
  roadUsers: RoadUserState[];
  junctions: JunctionState[];
  alerts: RoutedAlert[];
  /** First SMS-bearing alert per recipient, keyed by recipient_id. Optional: older gateways omit it. */
  smsAlerts?: Record<string, RoutedAlert>;
  stats: PipelineStats | null;
}

// ---- Frontend-side additions (not part of the shared contract) ----

/**
 * GUESS: the brief names a PIPELINE_STATS envelope but does not define its payload.
 * This is the shape the sandbox emits and the shape the gateway is expected to send.
 */
export interface PipelineStats {
  ingested_events_per_sec: number;
  corridor_matched: number;
  off_route_dropped: number;
  sms_deduplicated: number;
  latency_ms: number;
  timestamp: string;
}
