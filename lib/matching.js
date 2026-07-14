// The core value of the app: given a passenger's desired pickup + dropoff, find
// driver trips whose existing route passes close enough to both, in the right
// order, without too much of a detour.

import { pointToPolyline } from "./geo.js";

// Tunable thresholds.
const CORRIDOR_METERS = 1500; // how far off the driver's route we'll still match
const MAX_DETOUR_METERS = 8000; // reject matches that add more than this

// Score a single trip against a passenger request.
// Returns null if it doesn't qualify, otherwise a match summary.
export function scoreTrip(trip, pickup, dropoff) {
  const route = trip.route?.coords;
  if (!route || route.length < 2) return null;

  const p = pointToPolyline(pickup, route);
  const d = pointToPolyline(dropoff, route);

  // Both endpoints must sit within the corridor.
  if (p.distance > CORRIDOR_METERS || d.distance > CORRIDOR_METERS) return null;

  // Direction check: pickup must come before dropoff along the driver's path.
  if (p.alongMeters >= d.alongMeters) return null;

  // Detour estimate: the driver leaves the route to reach the pickup and again to
  // reach the dropoff, then returns. Round-trip off-route distance for each point
  // is a conservative proxy for added driving.
  const detour = 2 * (p.distance + d.distance);
  if (detour > MAX_DETOUR_METERS) return null;

  // Shared-distance = how much of the passenger's journey overlaps the driver's route.
  const sharedMeters = d.alongMeters - p.alongMeters;

  return {
    corridorPickup: Math.round(p.distance),
    corridorDropoff: Math.round(d.distance),
    detourMeters: Math.round(detour),
    sharedMeters: Math.round(sharedMeters),
    // Lower is better: prioritise low detour, tie-break on more shared distance.
    score: detour - sharedMeters * 0.1,
  };
}

// Filter + rank all candidate trips for a passenger request.
export function findMatches(trips, pickup, dropoff, { date } = {}) {
  const results = [];
  for (const trip of trips) {
    if (trip.status !== "open") continue;
    if (trip.seatsAvailable < 1) continue;
    if (date && trip.departureDate !== date) continue;
    const match = scoreTrip(trip, pickup, dropoff);
    if (match) results.push({ trip, match });
  }
  results.sort((a, b) => a.match.score - b.match.score);
  return results;
}
