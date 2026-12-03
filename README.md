# Forms Platform — web app (`ipp_frontend`)

React 18 + TypeScript + Vite single-page app for the multi-tenant Forms Platform. It talks only to the API of
`../ipp_backend` (`/api/v1`).

| Path | Who | What |
|---|---|---|
| `/` | everyone | Platform landing page |
| `/super-admin/login`, `/super-admin/…` | Platform Super Admins | Dashboard, projects (create with first administrator, limits, subscription, status, credential reset), Super Admins, platform activity, own password |
| `/manage/login`, `/manage/…` | every project's staff | One sign-in; project selector for several memberships; dashboard, forms & builder, applications, progress, reports, master data, branding, dashboard settings, notifications, users, roles & permissions, activity log, trash, exports, settings |
| `/:projectSlug`, `/:projectSlug/:formSlug` | candidates | The project's published forms with its branding, schedule messages, sign-in mode, autosave, uploads, review, submission and acknowledgement |

The sidebar, buttons and routes follow the member's permissions (loaded from `/manage/context`); the API enforces them
independently.

The form engine in `src/engine` is a **copy** of `ipp_backend/src/engine` (same validation and conditions on both sides):
change it in the backend and run `npm run engine:sync` there; `npm run engine:check` and the test suite fail when the copies
differ.

## Run locally

```bash
npm ci
npm run dev        # http://localhost:5176; /api is proxied to VITE_API_PROXY_TARGET (default http://localhost:5101)
npm test           # vitest + Testing Library
npm run build      # dist/: static files; serve index.html for every path that is not /api (see ../ipp_backend/docs/DEPLOYMENT.md)
```

Configuration (`.env`, see `.env.example`): `VITE_API_BASE_URL` (default `/api/v1`), `VITE_API_PROXY_TARGET` (dev server only).
