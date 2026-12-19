# SkyGuard AI frontend

## Setup

From this directory, run:

```sh
npm ci
npm run dev
```

Copy .env.example to .env.local and set VITE_API_URL to the agreed backend base URL. Vite exposes VITE_ variables to the browser, so use this URL only for public configuration and keep secrets on the backend.

## Commands

- npm run dev — start the development server.
- npm run lint — check the source code.
- npm run build — type-check and produce a production bundle.
- npm run preview — preview the production bundle.

## Structure

- components — reusable UI components
- pages — route-level screens
- layouts — shared page structure
- services — backend communication
- hooks — reusable React hooks
- types — shared TypeScript models
- utilities — general configuration and helpers
- assets — application imagery and static assets
