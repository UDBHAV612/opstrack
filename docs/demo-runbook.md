# OpsTrack demo runbook

Vite serves the React dashboard and proxies its API requests to Express. The Express API is unauthenticated and listens on loopback for local use. Standalone MongoDB stores services, incidents, and their status history.

## Setup on a local runner with loopback access

1. Install the dependencies listed in the [root README](../README.md).
2. Start a disposable local `mongod` with a dedicated `--dbpath` and keep that path for the restart check. Set `MONGODB_URI` in `backend/.env` to the disposable instance and database. Use the API default of `127.0.0.1:5001` for this walkthrough.
3. Run the checks below from the repository root. The integration suite starts a separate disposable standalone MongoDB instance and Express server on ephemeral loopback ports. It needs `mongod` on `PATH`.
4. In separate terminals, run `npm --prefix backend start` and `npm --prefix frontend run dev`. Use Vite's printed URL. For the CORS check below, verify port 5173 is available.

```sh
npm --prefix backend test
npm --prefix backend run test:integration
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Health and CORS

```sh
curl --fail --include -H 'Origin: http://localhost:5173' http://127.0.0.1:5001/api/health
curl --fail --include -X OPTIONS -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: PATCH' -H 'Access-Control-Request-Headers: Content-Type' http://127.0.0.1:5001/api/incidents
```

Expect HTTP 200 with `{"status":"ok"}` for health and HTTP 204 for the CORS preflight. Both responses should include `Access-Control-Allow-Origin: *`. The sidebar should show **API connected**.

## Walkthrough

1. In **Services**, create **Demo API**, then edit its description. Verify the list reflects the change.
2. In **Incidents**, create **Replica [A] unavailable** for Demo API with critical severity and assignee **Demo operator**. Add a second low-severity incident for the same service.
3. Combine service, critical severity, open status, and title search `[a]`. Expect the first incident only. Clear filters and verify both return. Open the first incident and save its direct link for the archive check.
4. Edit the incident and clear its assignee. Choose **Investigate**, then **Resolve**. Confirm that history shows creation, investigation, and resolution, and that the detail includes a resolution timestamp.
5. Filter to resolved incidents for Demo API. On a fresh database with this single resolution, expect one qualifying sample. MTTR should be the time between creation and first resolution and show the scope **resolved, unarchived incidents in the current filtered results**.
6. Archive the resolved incident. The detail should remain readable, show its archive time, and have read-only history. The incident should leave the queue and the scoped MTTR sample. Reopen the saved link to verify historical access.
7. Stop Express and `mongod` while Vite stays running. Restart `mongod` with the same disposable `--dbpath`, then restart Express with the same `MONGODB_URI`. Check that the service edit, cleared assignee, archive timestamp, and status history persisted. Use the saved direct link to check the archived incident.
8. Delete Demo API from the service list. It should disappear from active service choices. The second incident and the saved archived incident should still open by ID and show their retained service reference.
9. In Safari, open the new and edit dialogs for services and incidents. Verify that Tab stays within the open editor and that Escape and Cancel each return focus to the button that opened it. In the new incident editor, select a service and submit a title made of spaces. The server validation error should appear with the editor still open. Correct the title, save, and confirm that focus moves to the new incident detail. Repeat key actions at 1280 px and 390 px viewport widths.
10. To check the dashboard retry, stop Express and reload the dashboard while Vite stays running. Use the retry button, restart Express, then retry again and verify that the list loads.

## Standalone MongoDB recovery

Incident creation reserves a private slot on the active service with a journal-acknowledged write. If service deletion wins that race, a valid create request returns 404. If the reservation wins, deletion finishes materializing the incident before returning 204. The incident keeps the original service ID.

Startup recovery runs before Express listens. A periodic sweep retries unfinished reservations, including ones on deleted services. Materialization inserts only if the reserved ID is absent. Cleanup clears only the slot for that ID after materialization. This lets recovery finish the same reservation repeatedly without overwriting an incident or clearing a newer reservation. If the original response is lost after a reservation commits, a fresh POST can create a duplicate incident.

## Shutdown and verification record

Stop Vite and Express with Ctrl+C in their own terminals. Stop the disposable MongoDB process if you started it for this demo. Keep unrelated local database processes and data in place.

- The local runner passed 4 backend unit tests, 7 backend integration tests, 5 frontend tests, and frontend lint and build. Health returned HTTP 200 and the CORS preflight returned HTTP 204.
- The service edit, incident assignee change, archive state, and status history persisted after restarting Express and `mongod` with the same disposable MongoDB `dbpath` while Vite stayed running. In a separate startup check, one interrupted reservation produced exactly one incident.
- Safari verification covered service and incident mutations, status history, archive, and dashboard retry. An independent follow-up verified that Tab stayed within the editor, Escape and Cancel returned focus to the opener, a server validation error kept the editor open, and saving corrected input moved focus to the new incident detail. Screenshots were captured at 1280 px and 390 px viewport widths.
