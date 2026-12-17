# OpsTrack

OpsTrack is a local incident-tracking dashboard. It lets operators register services, triage incidents, and retain a record of what happened through resolution and archival.

## Features

- Create, edit, and soft-delete services while preserving their references in historical incidents.
- Create incidents, set severity and assignee, and track status changes from open through investigation and resolution. Archived incidents leave the queue and remain readable by direct link.
- Combine service, status, and severity filters with case-insensitive literal title search.
- See mean time to resolve (MTTR) from creation to first resolution for resolved, unarchived incidents in the current filtered results. The dashboard shows how many incidents have valid timestamps and contribute to the measure.

## Screenshots

These application-only captures come from an earlier live browser check using disposable fixtures. The Safari follow-up was separate.

**Desktop · 1280 CSS px**

![OpsTrack dashboard at desktop width](docs/screenshots/desktop.jpg)

**Mobile · 390 CSS px**

![OpsTrack dashboard at mobile width](docs/screenshots/mobile.jpg)

## MERN stack and architecture

React renders the dashboard. Vite serves it locally and proxies `/api` to an Express JSON API running on Node.js. Express uses Mongoose to store services and incidents in standalone MongoDB, with status history embedded in each incident.

On standalone MongoDB, a conditional write on the service document orders incident creation against service deletion. If deletion wins, a valid create request returns HTTP 404. If reservation wins, the service stores a journal-acknowledged intent with a stable incident ID. Deletion finishes materializing that incident before returning HTTP 204. Startup recovery runs before the API listens, and periodic recovery retries unfinished reservations, including those on deleted services. Retrying a reservation preserves the incident and clears only the matching pending slot.

## Setup and run locally

Use Node.js 22.13+ on the 22.x line or Node.js 24+, npm, and local standalone MongoDB. Use a runner that permits loopback sockets.

From the repository root, install both packages:

```sh
npm --prefix backend ci
npm --prefix frontend ci
```

Start local MongoDB. Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` to your local URI. The example uses `mongodb://127.0.0.1:27017/opstrack`. The API defaults to `127.0.0.1:5001`. Set `PORT` to override the port.

Start the API and the frontend in separate terminals, both from the repository root:

```sh
npm --prefix backend start
```

```sh
npm --prefix frontend run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. The Vite development and preview servers forward `/api` to port 5001 by default. For another local API origin, set `VITE_API_BASE_URL` to the origin without `/api`, then restart Vite or rebuild. Keep the MongoDB URI in the backend environment.

## API endpoints

| Path | Methods | Behavior |
| --- | --- | --- |
| `/api/health` | GET | Return API health |
| `/api/services` | GET, POST | List active services or create a service |
| `/api/services/:id` | GET, PATCH, DELETE | Read, edit, or soft-delete an active service |
| `/api/incidents` | GET, POST | List or filter unarchived incidents, or create an incident for an active service |
| `/api/incidents/:id` | GET, PATCH, DELETE | Read, edit, or archive an incident |

## AI-assisted development

Code0 implemented the changes and ran the checks listed under its contributions. Codex coordinated the work and independently verified the live API, persistence, and Safari behavior on a local runner.

| Task | Code0 contribution | Independent verifier | Result |
| --- | --- | --- | --- |
| Express startup and health | Implemented startup, MongoDB connection, and the health endpoint. | Codex checked local HTTP responses. | `/api/health` returned HTTP 200. The CORS preflight returned HTTP 204. |
| MongoDB CRUD and incident lifecycle | Implemented service and incident CRUD, lifecycle history, search, and archive behavior. Ran backend unit checks. | Codex exercised the live API and verified persistence across a restart. | The service edit, assignee change, archive state, and status history persisted after Express and `mongod` restarted using the same disposable `dbpath`. Vite stayed running. |
| React dashboard, MTTR, and editor focus | Implemented the dashboard, scoped MTTR, and editor focus handling. Ran frontend checks. | Codex checked the live layouts, calculated MTTR from two live API timestamp intervals, and separately exercised the Safari editor flow. | MTTR was **19 ms** and the UI rounded it to **0 sec**. In Safari, Tab stayed in the editor, Escape and Cancel restored focus to the opener, and a server validation error kept the editor open. Saving corrected input focused the new incident detail. |
| Incident creation and service deletion race | Implemented durable reservation and recovery. Added integration tests for both write orders and interrupted operations. | Codex ran the standalone MongoDB integration suite and a separate startup recovery check. | All 7 MongoDB integration tests passed. Startup recovery materialized one interrupted reservation as exactly one incident. |

## Checks

```sh
npm --prefix backend test
npm --prefix backend run test:integration
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

Final local results were **4 backend unit tests, 7 MongoDB integration tests, and 5 frontend tests passed**, with frontend lint and build passing. The integration suite requires `mongod` on `PATH` and loopback access.

## Known limits

- The API listens on loopback and is unauthenticated. It is intended for local use.
- A lost response can follow a committed incident reservation. Recovery can finish that reservation, so a fresh POST after an uncertain result can create a duplicate incident.

See the [demo runbook](docs/demo-runbook.md) for the local verification sequence, expected results, and shutdown steps.
