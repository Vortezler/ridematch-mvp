// Geospatial helpers. Coordinates are [lng, lat] pairs to match GeoJSON/OSRM order.

const R = 6371000; // Earth radius, meters

const toRad = (d) => (d * Math.PI) / 180;

// Great-circle distance between two [lng,lat] points, in meters.
export function haversine(a, b) {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Total length of a polyline (array of [lng,lat]) in meters.
export function polylineLength(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += haversine(coords[i - 1], coords[i]);
  return total;
}

// Project point p onto segment a->b using a local equirectangular approximation
// (accurate enough at city scale). Returns { distance (m), t } where t in [0,1] is
// how far along the segment the closest point sits.
function pointToSegment(p, a, b) {
  const lat0 = toRad((a[1] + b[1]) / 2);
  // Convert lng/lat to local meters relative to `a`.
  const proj = (pt) => [
    R * toRad(pt[0] - a[0]) * Math.cos(lat0),
    R * toRad(pt[1] - a[1]),
  ];
  const P = proj(p);
  const B = proj(b);
  const len2 = B[0] * B[0] + B[1] * B[1];
  let t = len2 === 0 ? 0 : (P[0] * B[0] + P[1] * B[1]) / len2;
  t = Math.max(0, Math.min(1, t));
  const closest = [B[0] * t, B[1] * t];
  const dx = P[0] - closest[0];
  const dy = P[1] - closest[1];
  return { distance: Math.sqrt(dx * dx + dy * dy), t };
}

// Closest approach of point p to a whole polyline.
// Returns { distance (m), index, alongMeters } where alongMeters is the distance
// travelled along the route to reach the closest point — used to enforce that a
// passenger's pickup comes before their dropoff in the driver's direction of travel.
export function pointToPolyline(p, coords) {
  let best = { distance: Infinity, index: 0, alongMeters: 0 };
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const seg = pointToSegment(p, coords[i - 1], coords[i]);
    const segLen = haversine(coords[i - 1], coords[i]);
    if (seg.distance < best.distance) {
      best = {
        distance: seg.distance,
        index: i - 1,
        alongMeters: acc + seg.t * segLen,
      };
    }
    acc += segLen;
  }
  return best;
}
