# ClearPath Control Tower

Frontend for **ClearPath: Real-Time Emergency Vehicle Priority & Traffic Clearance** (Configure 2026 Mobility Hackathon, Condense backbone).
React 18 + Vite + TypeScript + Tailwind, Leaflet (OpenStreetMap tiles darkened in CSS, no API key).

Architecture: see [ARCHITECTURE.md](./ARCHITECTURE.md) for the dual-plane design, the Condense deployment matrix and the alert algorithms. Backend services: [simulator](https://github.com/SamuSamath/clearpath-corridor-simulator), [router](https://github.com/SamuSamath/clearpath-corridor-router), [gateway](https://github.com/SamuSamath/clearpath-ws-gateway).

```mermaid
flowchart TB
  subgraph EDGE["Frontend Edge (Vercel)"]
    UI_DASH["Control Room Dashboard<br/>Live Map • 220 Fleet • Junction Console"]
    UI_MOBILE["Mobile SMS Deep Links<br/>/live/:segment • /junction/:id"]
  end
  subgraph CONDENSE["Condense Streaming Platform (Docker Containers • PORT=8080)"]
    GW["clearpath-ws-gateway<br/>Output Connector • Expose HTTP(s): ON<br/>SnapshotCache RAM • 50ms WS Micro-Batcher"]
    KAFKA[("Condense Apache Kafka (SASL_PLAINTEXT)<br/>no-name_.ambulance-telemetry<br/>no-name_.road-users-state<br/>no-name_.junction-state<br/>no-name_.routed-alerts")]
    ROUTER["clearpath-corridor-router<br/>Custom Transform • Expose HTTP(s): OFF<br/>SEG-* Filter • Heading Dot-Product • 1x SMS Dedup"]
    SIM["clearpath-corridor-simulator<br/>Input Connector • Expose HTTP(s): ON<br/>BLR-CORRIDOR-01 • 220 Vehicles • 4 Junctions"]
  end
  UI_DASH & UI_MOBILE <-->|"WSS Real-Time Frames<br/>(INITIAL_SNAPSHOT, TELEMETRY_TICK, ROUTED_ALERT)"| GW
  UI_DASH & UI_MOBILE -.->|"HTTPS Operator Commands<br/>(POST /api/emergency, /speed, /clear, /gps/live, /reset)"| GW
  GW -.->|"Internal HTTPS BFF Proxy (SIMULATOR_URL)<br/>Human-Triggered Control Plane Only"| SIM
  SIM -->|"Produces 3 Telemetry Topics"| KAFKA
  KAFKA -->|"Consumes 3 Topics"| ROUTER
  ROUTER -->|"Produces Filtered Alerts"| KAFKA
  KAFKA -->|"Consumes All 4 Topics"| GW
  classDef client fill:#e0f2fe,stroke:#0284c7,stroke-width:2px,color:#0f172a
  classDef connector fill:#e0e7ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef transform fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
  classDef kafka fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  class UI_DASH,UI_MOBILE client
  class GW,SIM connector
  class ROUTER transform
  class KAFKA kafka
```

Condense internal pipeline and topic topology: see [ARCHITECTURE.md](./ARCHITECTURE.md) (section 2.2 and the full schemas, matrix and algorithms).

```mermaid
flowchart LR
  subgraph S1["Stage 1: Input Connector"]
    SIM["clearpath-corridor-simulator<br/>Role: Input Connector<br/>Expose HTTP(s): ON (:8080) • Expose TCP: OFF<br/>Emitters: 1000ms Ambulance • 2000ms 220-Fleet Batch • 5000ms + Instant Clear"]
  end
  subgraph S2["Stage 2: ACL-Prefixed Kafka Topics (no-name_.*)"]
    T1["no-name_.ambulance-telemetry<br/>Key: ambulance_id • 1000ms"]
    T2["no-name_.road-users-state<br/>Key: user_id • 2000ms (145 SEG + 75 CROSS)"]
    T3["no-name_.junction-state<br/>Key: junction_id • 5000ms + Interrupt"]
    T4["no-name_.routed-alerts<br/>Key: recipient_id • Event-Driven"]
  end
  subgraph S3["Stage 3: Custom Transform"]
    RT["clearpath-corridor-router<br/>Role: Custom Transform<br/>Expose HTTP(s): OFF • Expose TCP: OFF<br/>Group: no-name_router-group<br/>Drop 75 CROSS-* -> Haversine and Heading >= 0 -> 1x SMS Set Dedup -> CLEARED Gate"]
  end
  subgraph S4["Stage 4: Output Connector"]
    GW["clearpath-ws-gateway<br/>Role: Output Connector<br/>Expose HTTP(s): ON (:8080) • Expose TCP: OFF<br/>Group: no-name_ws-gateway-group<br/>SnapshotCache hydration • 50ms ROAD_USERS_TICK coalescing<br/>SIMULATOR_URL human-command proxy"]
  end
  SIM --> T1 & T2 & T3
  T1 & T2 & T3 --> RT
  RT --> T4
  T1 & T2 & T3 & T4 --> GW
  GW -.->|"Human-triggered commands"| SIM
  classDef connector fill:#e0e7ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef transform fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
  classDef kafka fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a
  class SIM,GW connector
  class RT transform
  class T1,T2,T3,T4 kafka
```

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build to dist/
```

With no `VITE_WS_URL` the app runs the in-browser **Sandbox** engine. Copy `.env.example` to `.env` to point at the gateway.

| Variable | Purpose |
|---|---|
| `VITE_WS_URL` | `wss://…` of `clearpath-ws-gateway`. Enables **Live WS** mode. |
| `VITE_API_URL` | Base for REST actions. Defaults to the WS URL's origin over https. (`VITE_API_BASE_URL` is still read as a fallback.) |
| `VITE_TOPIC_PREFIX` | Team ACL prefix. All topic names come from `src/config/env.ts`. |
| `VITE_CARTO_API_KEY` | Optional. Uses CARTO Dark Matter tiles with this key; falls back to OSM if they fail. |
| `VITE_MAP_TILE_URL` | Optional tile URL template (overrides the CARTO key). Empty = free OSM tiles with a dark CSS filter. |
| `VITE_MAP_TILE_ATTRIBUTION` | Attribution for a custom tile URL. |

## Routes

- `/` Unified Control Tower: ambulance console + junction timeline, live map, police console, road-user dual-channel phone, stream inspector drawer.
- `/ambulance` Ambulance operator page.
- `/police` Traffic police page.
- `/road-users` Road users table and per-user simulator.
- `/alerts` Alerts and messages dashboard.
- `/junction/:junctionId?amb=AMB-101` Traffic police mobile screen (map and lane-cleared control).
- `/live/:segmentId?amb=AMB-101` Road user mobile screen (map with fullscreen enlarge; optional `&u=USR-204` to pin a user).

## How the modes work

Both modes feed the same store with the same `WsEnvelope` frames (`src/state/store.ts`):

- **Live WS** (`src/engine/transport.ts`): WebSocket to the gateway, REST to `/api/emergency`, `/api/junction/:id/clear`, `/api/sim/speed`, `/api/sim/reset`, `/api/gps/live`. If the socket can't open within 5 s, or drops 3 times, the app falls back to Sandbox and says so.
- **Sandbox** (`src/engine/sandboxEngine.ts`): mirrors the Condense transform: Haversine/along-route distance, ETA, current+next segment filter, cross-street drop, SMS dedup cache, dot-product post-passage `CLEARED`. Tabs share one simulation over `BroadcastChannel`, so a deep link opened from the Control Tower shows the same ambulance, and "Confirm lane cleared" in that tab updates the tower.

## Deploy to Vercel

Framework preset **Vite**, build `npm run build`, output `dist`. `vercel.json` rewrites all routes to `index.html` so deep links work. Set the `VITE_*` env vars in the Vercel project (they are baked in at build time).

## Assumptions to confirm with the team

These are marked `GUESS` in the code:

1. `PIPELINE_STATS` payload shape is not in the contract. Used: `ingested_events_per_sec, corridor_matched, off_route_dropped, sms_deduplicated, latency_ms, timestamp` (`src/types/clearpath.ts`).
2. Pause/Resume has no endpoint. Live mode sends `POST /api/sim/speed {speed_kmh: 0}` to pause and the slider speed to resume.
3. `/api/gps/live` body is undefined. Sending `{source_id, latitude, longitude, accuracy_m, heading_deg, speed_kmh, timestamp}`.
4. Alert eligibility: user on the ambulance's current or next segment, ahead of it (dot product > 0), ETA ≤ 120 s. Once alerted, the countdown continues until passage or deactivation.
5. ETA uses the set speed, so countdowns freeze (rather than go infinite) while paused.
6. Follow-up ticks for a road user carry `channels: ["LIVE_AUDIO_AND_BANNER"]` and `sms_text: null`; only the first tick has the SMS.
7. Approach arms: JNC-01 `SOUTH_WEST_TO_NORTH_EAST`, JNC-02..04 `SOUTH_TO_NORTH`.
8. Road-user positions/speeds other than the ones the brief fixes (stopped 202/203/204/206, off-route 215–218).
9. Reset also turns emergency mode off.
10. Voice speaks on first alert, on each severity change, every 15 s while active, and once on CLEARED (not every second).
11. `/live/:segmentId` has no user in the link, so it shows the most urgent alert on that segment.
12. Sandbox latency is simulated (processing time + ~11–24 ms). Live latency is browser receipt minus telemetry timestamp, so it needs synced clocks.
13. Added a sandbox-only ×1/×2/×4 sim speed: the corridor as given is ~5.6 km (not 4.2 km), about 8 minutes at 42 km/h.

## Scope, licence and AI disclosure

- **Synthetic sandbox only.** All vehicles, road users and signals are simulated. ClearPath never controls real vehicles or touches live traffic infrastructure. This follows the Configure 2026 rule "Stay in a Sandbox".
- **AI-assisted development.** The code was drafted with AI assistance (Devin) and reviewed by the team.
- **Licence:** MIT. See `LICENSE`.

