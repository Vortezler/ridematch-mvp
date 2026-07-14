import express from "express";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { store } from "./lib/store.js";
import { getRoute } from "./lib/routing.js";
import { findMatches } from "./lib/matching.js";
import { polylineLength } from "./lib/geo.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json());
app.use(express.static(join(__dirname, "public")));

const PORT = process.env.PORT || 5178;

// Platform economics.
const SERVICE_FEE_RATE = 0.18; // 18% platform cut

// --- Users ------------------------------------------------------------------
// Lightweight "login": pick or create a user by name. Real auth is out of scope
// for the MVP but the seams are here (verified flag, rating).
app.post("/api/users", (req, res) => {
  const { name } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "name required" });
  const existing = store.users.findByName(name.trim());
  const user = existing || store.users.create({ name: name.trim() });
  res.json(user);
});

// --- Driver posts a trip ----------------------------------------------------
app.post("/api/trips", async (req, res) => {
  const {
    driverId,
    origin, // { label, lng, lat }
    destination,
    departureDate,
    departureTime,
    seatsAvailable,
    pricePerSeat,
    vehicle,
  } = req.body;

  const driver = store.users.find(driverId);
  if (!driver) return res.status(400).json({ error: "unknown driver" });
  if (!origin || !destination)
    return res.status(400).json({ error: "origin and destination required" });

  const route = await getRoute([origin.lng, origin.lat], [destination.lng, destination.lat]);

  const trip = store.trips.create({
    driverId,
    driverName: driver.name,
    origin,
    destination,
    departureDate,
    departureTime,
    seatsAvailable: Number(seatsAvailable) || 1,
    pricePerSeat: Number(pricePerSeat) || 0,
    vehicle: vehicle || null,
    route,
  });

  res.json(trip);
});

app.get("/api/trips", (req, res) => {
  // Strip heavy route geometry from the list view.
  const trips = store.trips.all().map(({ route, ...t }) => ({
    ...t,
    distanceKm: route ? +(polylineLength(route.coords) / 1000).toFixed(1) : null,
    routeSource: route?.source,
  }));
  res.json(trips);
});

app.get("/api/trips/:id", (req, res) => {
  const trip = store.trips.find(req.params.id);
  if (!trip) return res.status(404).json({ error: "not found" });
  res.json(trip);
});

// --- Passenger searches for a ride ------------------------------------------
app.post("/api/search", (req, res) => {
  const { pickup, dropoff, date } = req.body;
  if (!pickup || !dropoff)
    return res.status(400).json({ error: "pickup and dropoff required" });

  const matches = findMatches(
    store.trips.all(),
    [pickup.lng, pickup.lat],
    [dropoff.lng, dropoff.lat],
    { date }
  );

  const out = matches.map(({ trip, match }) => {
    const fare = +(trip.pricePerSeat).toFixed(2);
    const serviceFee = +(fare * SERVICE_FEE_RATE).toFixed(2);
    return {
      tripId: trip.id,
      driverName: trip.driverName,
      origin: trip.origin,
      destination: trip.destination,
      departureDate: trip.departureDate,
      departureTime: trip.departureTime,
      seatsAvailable: trip.seatsAvailable,
      vehicle: trip.vehicle,
      routeCoords: trip.route.coords,
      routeSource: trip.route.source,
      fare,
      serviceFee,
      total: +(fare + serviceFee).toFixed(2),
      match: {
        detourKm: +(match.detourMeters / 1000).toFixed(1),
        sharedKm: +(match.sharedMeters / 1000).toFixed(1),
        pickupWalkM: match.corridorPickup,
        dropoffWalkM: match.corridorDropoff,
      },
    };
  });

  res.json(out);
});

// --- Passenger books a matched trip -----------------------------------------
app.post("/api/bookings", (req, res) => {
  const { tripId, passengerId, pickup, dropoff } = req.body;
  const trip = store.trips.find(tripId);
  const passenger = store.users.find(passengerId);
  if (!trip) return res.status(404).json({ error: "trip not found" });
  if (!passenger) return res.status(400).json({ error: "unknown passenger" });
  if (trip.seatsAvailable < 1) return res.status(409).json({ error: "no seats left" });

  const fare = +trip.pricePerSeat.toFixed(2);
  const serviceFee = +(fare * SERVICE_FEE_RATE).toFixed(2);

  const booking = store.bookings.create({
    tripId,
    passengerId,
    passengerName: passenger.name,
    driverId: trip.driverId,
    pickup,
    dropoff,
    fare,
    serviceFee,
    total: +(fare + serviceFee).toFixed(2),
    // In production this is a Stripe Connect PaymentIntent held in escrow until
    // the ride completes; here we just mark it authorized.
    payment: { status: "authorized", provider: "mock" },
  });

  trip.seatsAvailable -= 1;
  if (trip.seatsAvailable < 1) trip.status = "full";
  store.trips.save();

  res.json(booking);
});

app.get("/api/bookings", (req, res) => {
  const { userId } = req.query;
  let bookings = store.bookings.all();
  if (userId)
    bookings = bookings.filter(
      (b) => b.passengerId === userId || b.driverId === userId
    );
  res.json(bookings);
});

// Convenience for demos.
app.post("/api/reset", (req, res) => {
  store.reset();
  res.json({ ok: true });
});

// Only start a listening server for local dev. On Vercel the app is imported by
// api/index.js and invoked per-request as a serverless function.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`RideMatch MVP running at http://localhost:${PORT}`);
  });
}

export default app;
