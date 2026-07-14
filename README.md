# RideMatch — peer carpooling MVP

Catch a ride with someone already driving your way. Drivers post trips they're
already taking; passengers search for a pick-up/drop-off and get matched to any
driver whose route passes close to both points, in the right direction, without
a big detour. The platform adds an 18% service fee.

This is an early MVP: the route-matching engine, road routing, search, booking,
and seat management are real; payments and identity are stubbed.

## Run locally

```bash
npm install
npm start
# open http://localhost:5178
```

Data persists to `data/db.json` locally.

## How matching works

- **Corridor check** — both the pick-up and drop-off must sit within ~1.5 km of
  the driver's road route (`lib/geo.js` point-to-polyline distance).
- **Direction check** — the pick-up must come before the drop-off along the
  driver's direction of travel.
- **Detour estimate** — matches adding more than ~8 km of detour are rejected.

See `lib/matching.js`.

## Tech

- **Backend:** Node + Express (`server.js`, `lib/`)
- **Routing:** free OpenStreetMap / OSRM, with a straight-line fallback (no API key)
- **Frontend:** vanilla JS + Leaflet map (`public/`)
- **Storage:** JSON file locally; in-memory (seeded) on serverless hosts

## Deploying to Vercel

The app is wired for Vercel: `api/index.js` exposes the Express app as a
serverless function and `vercel.json` routes all traffic to it.

> ⚠️ **Serverless storage is ephemeral.** Vercel's filesystem is read-only and
> instances are short-lived, so posted trips/bookings do not durably persist —
> the app boots from a baked demo seed (`lib/seed.js`) on every cold start. For
> real persistence, swap `lib/store.js` for a hosted store (Vercel KV/Postgres,
> Upstash, etc.).

## Roadmap

- Stripe Connect for real escrow payouts
- ID / driver's-license verification
- Two-way ratings, in-app chat, trip sharing + SOS
- Real-time (Uber-style) trips and live driver location
- Durable database
