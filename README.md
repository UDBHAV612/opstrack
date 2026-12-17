# OpsTrack

OpsTrack is a React dashboard and an Express API for tracking operational incidents. Register services, assign incidents, capture status changes, and archive incidents while retaining their history in MongoDB.

## Run locally

Use Node.js 22.13+ on the 22.x line or Node.js 24+, npm, and a local MongoDB server. Use a runner that permits local listening sockets.

From the repository root, install both packages:

```sh
npm --prefix backend ci
npm --prefix frontend ci
```

For a first run, copy `backend/.env.example` to `backend/.env`. Set `MONGODB_URI` to your local MongoDB URI. The example uses `mongodb://127.0.0.1:27017/opstrack`. The API listens on `127.0.0.1:5001` by default. Set `PORT` to override the port. The backend loads its environment and connects to MongoDB before it starts serving requests.

Start the API and the frontend in separate terminals, both from the repository root:

```sh
npm --prefix backend start
```

```sh
npm --prefix frontend run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. The Vite development and preview servers forward `/api` to `http://127.0.0.1:5001`. For a different local API origin, set the public `VITE_API_BASE_URL` to the origin without `/api` and restart Vite or rebuild. Keep the MongoDB URI in the backend environment.

## Architecture and limits

The React dashboard calls the Express JSON API. Express uses Mongoose to store services and incidents in standalone MongoDB, with status history stored on each incident. The API listens on loopback and has no authentication. It is intended for local use.

A lost response can follow a committed incident reservation. Recovery can finish that reservation, so sending a fresh POST after an uncertain result can create a duplicate incident.

## API and dashboard behavior

| Path | Methods | Behavior |
| --- | --- | --- |
| `/api/health` | GET | Return the JSON health response |
| `/api/services` | GET, POST | List active services or create a service |
| `/api/services/:id` | GET, PATCH, DELETE | Read, update, or soft-delete an active service |
| `/api/incidents` | GET, POST | List unarchived incidents or create an incident for an active service |
| `/api/incidents/:id` | GET, PATCH, DELETE | Read, update, or archive an incident |

The incident list combines `status`, `severity`, `serviceId`, and `q`. Title search matches a case-insensitive literal substring. Incident status advances from open to investigating or resolved, or from investigating to resolved. Archived incidents stay readable by direct link and are excluded from the list. Soft-deleted services retain their references in historical incidents.

On standalone MongoDB, the service document orders incident creation against service deletion. Deletion first causes a valid create request to return 404. A reservation first durably records one pending incident with a stable ID. Deletion finishes that incident before returning 204, and the incident keeps its service reference. Startup recovery runs before the API listens, and periodic recovery retries interrupted reservations, including those on deleted services. Retrying the same reservation preserves the existing incident and clears only the matching pending slot. Each new POST starts a new creation attempt.

The dashboard reports mean time to resolve (MTTR) for **resolved, unarchived incidents in the current filtered results**. The sample count includes incidents with valid creation and first-resolution timestamps.

## Checks

```sh
npm --prefix backend test
npm --prefix backend run test:integration
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

The local runner passed 4 backend unit tests, 7 backend integration tests, 5 frontend tests, and frontend lint and build. Health returned HTTP 200 and the CORS preflight returned HTTP 204. The integration suite requires `mongod` on `PATH` and loopback access.

The service edit, incident assignee change, archive state, and status history persisted after Express and `mongod` restarted with the same disposable MongoDB `dbpath`. Vite stayed running. A separate startup check recovered one interrupted reservation as exactly one incident.

Local Safari checks covered service and incident mutations, history, archive, and retry. An independent Safari follow-up verified that Tab stayed within the editor, Escape and Cancel returned focus to the opener, a server validation error kept the editor open, and correcting the input and saving moved focus to the new incident detail. Screenshots were captured at 1280 px and 390 px viewport widths.

See the [demo runbook](docs/demo-runbook.md) for the local verification sequence, expected results, and shutdown steps.
