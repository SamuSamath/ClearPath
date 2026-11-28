# ClearPath Control Tower

ClearPath is a real-time emergency-vehicle priority system. It tracks an ambulance along corridor `BLR-CORRIDOR-01` (Koramangala to Indiranagar, four signalised junctions), warns road users and traffic police ahead of it, and lets officers confirm when a lane is clear. It was built for the Configure 2026 Mobility Hackathon on the Condense streaming platform.

This repository is the frontend: a React control room for operators, plus mobile screens for traffic police and road users, reached by SMS deep links.

## What you see

- **Control room (`/`):** the ambulance console and junction timeline, a live map of the corridor with 220 vehicles, the police console, and the road-user phone view.
- **Operator pages:** `/ambulance`, `/police`, `/road-users`, `/alerts`.
- **Traffic police on a phone (`/junction/:id`):** the signal's map, the ETA and distance to the ambulance, and a button to confirm the lane is clear.
- **Road user on a phone (`/live/:segmentId`):** a map of the road, the alert banner, and voice playback. The map opens full-screen with **Enlarge**.

The frontend runs in one of two modes:

- **Live:** connected to the Condense backend through `clearpath-ws-gateway`.
- **Sandbox:** a simulation running in the browser. It needs no backend and is used when no gateway is configured, or when the live connection fails.

## Architecture

The full design is in [ARCHITECTURE.md](./ARCHITECTURE.md): the dual-plane design, the Condense deployment matrix, the Kafka topic contract and the alert algorithms.

The backend is three services, each a separate repository:

- [clearpath-corridor-simulator](https://github.com/SamuSamath/clearpath-corridor-simulator): the Condense input connector that produces the corridor's telemetry.
- [clearpath-corridor-router](https://github.com/SamuSamath/clearpath-corridor-router): the Condense transform that decides which road users and junctions get alerts.
- [clearpath-ws-gateway](https://github.com/SamuSamath/clearpath-ws-gateway): the Condense output connector that serves the browser over WebSocket and proxies controls to the simulator.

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

Condense internal pipeline and topic topology (stages, exposure settings, consumer groups):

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

## Prerequisites

- Node.js 20 or later, with npm.
- For Live mode: the three backend services running (or deployed on Condense), and their Kafka credentials. Without them the app runs in Sandbox mode.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build to dist/
npm test           # unit tests (vitest)
```

With no `VITE_WS_URL` the app runs the in-browser **Sandbox** engine. To use Live mode, copy `.env.example` to `.env` and set the variables below. For local development with the backend, the gateway runs on port 8082:

```
VITE_WS_URL=ws://localhost:8082
VITE_API_URL=http://localhost:8082
```

| Variable | Purpose |
|---|---|
| `VITE_WS_URL` | `ws://` or `wss://` address of `clearpath-ws-gateway`. Enables **Live WS** mode. |
| `VITE_API_URL` | Base for REST actions. Defaults to the WS URL's origin over https. (`VITE_API_BASE_URL` is still read as a fallback.) |
| `VITE_TOPIC_PREFIX` | Team ACL prefix, shown in the stream inspector. |
| `VITE_CARTO_API_KEY` | Optional. Uses CARTO Dark Matter tiles with this key; falls back to OSM if they fail. |
| `VITE_MAP_TILE_URL` | Optional tile URL template (overrides the CARTO key). Empty = free OSM tiles with a dark CSS filter. |
| `VITE_MAP_TILE_ATTRIBUTION` | Attribution for a custom tile URL. |

Vite reads `.env` only when the dev server starts. After you change it, restart `npm run dev` and reload the browser tab.

## How to verify it works

1. **Sandbox first.** Run `npm run dev` with no `VITE_WS_URL`. Open `http://localhost:5173`. The map shows the corridor and the ambulance waiting. Press the emergency control and the ambulance starts moving. Open `/live/SEG-02` and `/junction/JNC-02` in a new tab: both show the same simulation.
2. **Live mode.** Start the simulator (port 8080), router (8081) and gateway (8082). Check `curl http://localhost:8082/health` shows `connectedClients` and `simulatorUrl: "http://localhost:8080"`. Set `VITE_WS_URL` and `VITE_API_URL` as above, restart the dev server and reload. The header should show Live, not Sandbox.
3. **Controls.** In Live mode, press Emergency. The request should return 200 and the ambulance should move on the map. Pause from the speed control; the ambulance should stop.
4. **Mobile views.** Open `/junction/JNC-02` and `/live/SEG-02` on a phone-sized window. The map is visible on both. Press **Enlarge** on either map; it opens full-screen, and **Close** or Escape returns to the screen.
5. **Tests.** `npm test` runs the unit tests. `npm run build` runs the type check and the production build.

## Status

| Item | Status |
|---|---|
| Typecheck, unit tests (34), production build | passing |
| Simulator, router and gateway connected to the live Kafka cluster | verified on the developer's machine |
| Frontend connected to the gateway (Live mode) | verified on the developer's machine |
| Mobile map enlarge and police map | implemented; not yet checked on a real phone |
| Docker images | `Dockerfile`s written for the three backend services; not yet built or run |

## Routes

- `/` Unified Control Tower: ambulance console and junction timeline, live map, police console, road-user phone, stream inspector.
- `/ambulance` Ambulance operator page.
- `/police` Traffic police page.
- `/road-users` Road users table and per-user simulator.
- `/alerts` Alerts and messages dashboard.
- `/junction/:junctionId?amb=AMB-101` Traffic police mobile screen (map and lane-cleared control).
- `/live/:segmentId?amb=AMB-101` Road user mobile screen (map with fullscreen enlarge; optional `&u=USR-204` to pin a user).

## How the modes work

Both modes feed the same store with the same message shapes (`src/state/store.ts`):

- **Live WS** (`src/engine/transport.ts`): WebSocket to the gateway, and REST calls to `/api/emergency`, `/api/junction/:id/clear`, `/api/sim/speed`, `/api/sim/reset` and `/api/gps/live`. If the socket can't open within 5 s, or drops 3 times, the app falls back to Sandbox and says so.
- **Sandbox** (`src/engine/sandboxEngine.ts`): runs the same rules in the browser: distance and ETA along the route, the current and next segment filter, cross-street drop, SMS deduplication, and `CLEARED` once the ambulance passes. Tabs share one simulation over `BroadcastChannel`, so a deep link opened from the control room shows the same ambulance, and "lane cleared" in that tab updates the control room.

## Deploy to Vercel

Framework preset **Vite**, build `npm run build`, output `dist`. `vercel.json` rewrites all routes to `index.html` so deep links work. Set the `VITE_*` env vars in the Vercel project; they are baked in at build time.

## Scope, licence and AI disclosure

- **Synthetic sandbox only.** All vehicles, road users and signals are simulated. ClearPath never controls real vehicles or touches live traffic infrastructure. This follows the Configure 2026 rule "Stay in a Sandbox".
- **AI-assisted development.** The code was drafted with AI assistance (Devin) and reviewed by the team.
- **Licence:** MIT. See `LICENSE`.
