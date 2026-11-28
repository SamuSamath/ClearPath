# ClearPath Architecture

ClearPath is a real-time emergency-vehicle priority system for corridor `BLR-CORRIDOR-01` (Koramangala to Indiranagar, 4 signalised junctions). It runs as four repositories on the Condense streaming platform and Vercel:

| Repository | Role | Deployed as |
|---|---|---|
| `clearpath` (this repo) | React control tower and mobile views | Vercel static site |
| `clearpath-corridor-simulator` | synthetic ambulance and traffic telemetry | Condense Input Connector |
| `clearpath-corridor-router` | geospatial alert routing | Condense Custom Transform |
| `clearpath-ws-gateway` | WebSocket fan-out and REST control proxy | Condense Output Connector |

Each backend repository has a service-level `ARCHITECTURE.md` that covers its own code.

> **Synthetic sandbox only.** All vehicles, road users and signals are simulated. ClearPath never controls real vehicles or touches live traffic infrastructure (Configure 2026 rule "Stay in a Sandbox").

## 1. System overview and dual-plane design

ClearPath uses two planes that never share a transport:

- **Asynchronous Kafka data plane.** The simulator publishes state to four topics. The router reads those topics and publishes alerts. The gateway reads everything and fans it out to browsers. Nothing in this plane waits for a reply.
- **Synchronous HTTPS control plane.** The browser sends commands (emergency on or off, speed, reset, lane cleared, live GPS) to the gateway. The gateway forwards them to the simulator over HTTP at `SIMULATOR_URL` and returns the simulator's answer. The simulator is the single owner of control state.

The browser is therefore never a Kafka client. It only holds a WebSocket and makes REST calls to the gateway.

## 2. End-to-end architecture

### 2.1 Main end-to-end dual-plane architecture

Solid arrows are the asynchronous Kafka data plane. Dashed arrows are synchronous, human-triggered HTTPS commands.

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

### 2.2 Condense internal pipeline and topic topology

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

## 3. Condense deployment and exposure matrix

Values below come from the team's deployment specification. They have not been checked against the Condense console. Placeholders replace all credentials and the team prefix.

| Service | Condense role | Expose HTTP(s) | Expose TCP | PORT | Consumer group | Environment variables (names only) |
|---|---|---|---|---|---|---|
| clearpath-corridor-simulator | Input Connector | ON | OFF | 8080 | none (producer only) | `KAFKA_BROKER`, `KAFKA_SASL_MECHANISM`, `KAFKA_SSL`, `KAFKA_SSL_REJECT_UNAUTHORIZED`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `TEAM_PREFIX`, `PORT`, `TICK_INTERVAL_MS` |
| clearpath-corridor-router | Custom Transform | OFF | OFF | 8080 | `<TEAM_PREFIX>router-group` | `KAFKA_BROKER`, `KAFKA_SASL_MECHANISM`, `KAFKA_SSL`, `KAFKA_SSL_REJECT_UNAUTHORIZED`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `TEAM_PREFIX`, `PORT` |
| clearpath-ws-gateway | Output Connector | ON | OFF | 8080 | `<TEAM_PREFIX>ws-gateway-group` | the same Kafka variables, plus `SIMULATOR_URL` (the simulator's public HTTPS ingress) |
| clearpath (Vercel) | static frontend | n/a | n/a | n/a | n/a | `VITE_WS_URL`, `VITE_API_URL`, `VITE_TOPIC_PREFIX` (optional: `VITE_CARTO_API_KEY`, `VITE_MAP_TILE_URL`, `VITE_MAP_TILE_ATTRIBUTION`) |

Notes:

- Each backend is one independent container built from its own `Dockerfile`, with no compose file.
- With HTTP exposure OFF the router's `/health` endpoint is reachable only inside Condense.
- Local development uses different ports: simulator 8080, router 8081, gateway 8082. Set `PORT` accordingly.
- `SIMULATOR_URL` must point at the simulator from the gateway's network. `localhost` inside a container means the container itself.

## 4. Kafka topic and partition contract

Topic names use the team prefix: `<TEAM_PREFIX>.<topic>`. Consumer assignments in the running logs show two partitions (`[0,1]`) per topic.

| Topic | Producer | Consumers | Cadence | Key | Payload |
|---|---|---|---|---|---|
| `<TEAM_PREFIX>.ambulance-telemetry` | simulator | router, gateway | every 1 s; immediately on emergency toggle | `ambulance_id` | `AmbulanceTelemetry` (one per message) |
| `<TEAM_PREFIX>.road-users-state` | simulator | router, gateway | every 2 s, one batched send of all 220 users; also on reset | `user_id` | `RoadUserState` (one per message) |
| `<TEAM_PREFIX>.junction-state` | simulator | router, gateway | at start, every 5 s, immediately on lane clear, on reset | `junction_id` | `JunctionState` (one per message) |
| `<TEAM_PREFIX>.routed-alerts` | router | gateway | event driven, per alert | `recipient_id` | `RoutedAlert` (one per message) |

Message keys decide partitioning, so all updates for one user, junction or ambulance land in the same partition and keep their order.

## 5. Geospatial and alert algorithms

All constants below come from `clearpath-corridor-router/src/domain/AlertPolicy.js` and `src/services/RoutingProcessor.js`.

**Corridor isolation.** A road user is in the corridor only if its `segment_id` starts with `SEG-`. The simulated fleet has 220 users: 145 in-corridor (`SEG-01..04`) and 75 off-route (`CROSS-01..04`). Off-route users are counted and never alerted.

**Distance and direction.**

- Distance is the haversine great-circle distance between the ambulance and the target.
- A target is "ahead" when the dot product of the ambulance heading vector and the vector to the target is `>= 0`.

**Horizons.**

| Target | Horizon |
|---|---|
| Road user | 1500 m, ahead of the ambulance only |
| Junction | 1800 m, junctions listed in the ambulance's `upcoming_junctions` |

**ETA (road user).** Closing speed is `max((ambulance_kmh - user_kmh) * 1000/3600, 4 m/s)`. ETA is `max(1, round(distance / closing_speed))` seconds.

**ETA (junction).** Speed is `max(ambulance_kmh * 1000/3600, 5 m/s)`.

**Severity.**

| Target | IMMEDIATE_CLEARANCE | DIRECTIONAL_APPROACH | EARLY_WARNING |
|---|---|---|---|
| Road user | ETA <= 25 s or distance <= 250 m | ETA <= 60 s or distance <= 650 m | otherwise |
| Junction | ETA <= 35 s | otherwise | not used |

**SMS deduplication.** The router keeps a set of keys `${ambulance_id}:${recipient_id}`. The first alert for a key carries `send_sms_now: true`; later alerts carry `false`. Keys are cleared when the alert ends.

**Automatic expiry.**

- A road user that is no longer ahead and is more than 35 m away gets a `CLEARED` alert. Its key is then removed.
- A junction that leaves `upcoming_junctions` gets a `CLEARED` alert.
- When `emergency_active` becomes `false`, every active alert for that ambulance gets a `CLEARED` alert.

## 6. Gateway performance and hydration

- **`INITIAL_SNAPSHOT` on connect.** A new browser receives the cached state at once: ambulance, road users, junctions, alerts, the first SMS per recipient (`smsAlerts`), and the latest stats. This is why a deep link such as `/live/SEG-02` or `/junction/JNC-02`, opened in a new tab, renders immediately without waiting for the next tick.
- **`ROAD_USERS_TICK` micro-batching.** Road-user messages arrive individually. The gateway collects them for a 50 ms window and sends one array frame. For 220 users this means one frame per window instead of up to 220.
- **`PIPELINE_STATS` every 2 s.** Exactly six fields: `ingested_events_per_sec`, `corridor_matched`, `off_route_dropped`, `sms_deduplicated`, `latency_ms`, `timestamp`.
- **Alert cache.** A `CLEARED` alert removes the recipient from the active alerts but keeps the recipient's first SMS record. `sms_deduplicated` counts only non-CLEARED alerts with `send_sms_now: false`.
- **Cold start.** The gateway reads from the latest offsets. After a restart, the snapshot fills again as the next messages arrive (road users every 2 s, junctions every 5 s).

## 7. Scalability and judge FAQ

**Q: How does ClearPath scale?**
Each topic has partitions keyed by the entity: `user_id` for road users, `junction_id` for junctions, `ambulance_id` for telemetry, `recipient_id` for alerts. Consumers in the same group split partitions between instances, and per-entity order is preserved.

**Q: What about several ambulances?**
The router keys all alert state by `${ambulance_id}`, so alerts for different ambulances never collide. The gateway is different: its snapshot keeps one `ambulance` slot, the last telemetry received (`clearpath-ws-gateway/src/state/SnapshotCache.js`). Multi-ambulance support therefore needs a gateway change, which is not implemented.

**Q: Why are no external databases needed?**
Every service keeps its state in memory and rebuilds it from Kafka. The state is small and short-lived: one corridor, 220 users, 4 junctions, and alerts that clear within minutes. Kafka topics are the durable event log. The services have no database dependency in their `package.json` files.

**Q: How is safety handled?**
ClearPath is advisory and sandboxed. It sends alerts and displays a view. Each service validates its environment variables, reports only variable names in errors, and never logs credentials.

## 8. Known limitations

- The router does not act on `officer_status: LANE_CLEARED`. It stores the junction and nothing more.
- The router's ETA uses 40 km/h when the ambulance reports 0 km/h, so a paused ambulance still gets a finite ETA.
- The router alerts by distance (1500 m and 1800 m). The frontend sandbox alerts by a 120 s ETA. The two are close at 42 km/h but not identical.
- Every alert lists the SMS channel in `channels`, even when `send_sms_now` is `false`. The sandbox drops the SMS channel on follow-ups.
- The gateway holds a single ambulance snapshot (see FAQ).
- The browser overwrites `stats.latency_ms` with its own measurement on each `TELEMETRY_TICK`, so the gateway's latency is informational in the live UI.
- Live Condense end-to-end testing is pending. The unit and HTTP test suites run without a broker.

## 9. Verification status

| Item | Status |
|---|---|
| Unit and HTTP test suites (simulator 60, router 67, gateway 66) | passing |
| Frontend typecheck, unit tests (34), production build | passing |
| Simulator and router `npm start` against the live Kafka cluster | verified on the developer's machine (router joined `<TEAM_PREFIX>router-group`; simulator started and shut down cleanly) |
| Gateway end-to-end with the frontend | in progress |
| Docker images built and run | not verified (Docker not installed on the build machine) |
| Condense Expose settings | per team specification, not verified in the console |

## 10. Authorship and licence

This project is MIT licensed (see `LICENSE` in each repository). The code was drafted with AI assistance (Devin) and reviewed by the team.
