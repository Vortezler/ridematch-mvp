// Route fetching. Uses the public OSRM demo server for real road geometry, and
// falls back to a straight line so the app still works with no network.

import { haversine } from "./geo.js";

const OSRM = "https://router.project-osrm.org/route/v1/driving";

// Fetch a driving route between two [lng,lat] points.
// Returns { coords: [[lng,lat]...], distance (m), duration (s), source }.
export async function getRoute(origin, destination) {
  const coordStr = `${origin[0]},${origin[1]};${destination[0]},${destination[1]}`;
  try {
    const url = `${OSRM}/${coordStr}?overview=full&geometries=geojson`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = await res.json();
    const route = json.routes?.[0];
    if (!route) throw new Error("no route");
    return {
      coords: route.geometry.coordinates,
      distance: route.distance,
      duration: route.duration,
      source: "osrm",
    };
  } catch (err) {
    // Fallback: straight line, distance from haversine, assume 40 km/h average.
    const distance = haversine(origin, destination);
    return {
      coords: [origin, destination],
      distance,
      duration: (distance / 1000 / 40) * 3600,
      source: "fallback",
    };
  }
}
