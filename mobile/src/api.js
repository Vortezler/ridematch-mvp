import { API_URL } from "./config";

async function request(path, method = "GET", body) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  signIn: (name) => request("/api/users", "POST", { name }),
  postTrip: (trip) => request("/api/trips", "POST", trip),
  search: (pickup, dropoff, date) =>
    request("/api/search", "POST", { pickup, dropoff, date }),
  book: (booking) => request("/api/bookings", "POST", booking),
  bookings: (userId) => request(`/api/bookings?userId=${userId}`),
};
