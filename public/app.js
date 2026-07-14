// ---- tiny helpers ----------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const api = async (path, method = "GET", body) => {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
};
let toastTimer;
function toast(msg, isErr = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 2600);
}

// ---- state -----------------------------------------------------------------
const state = {
  user: JSON.parse(localStorage.getItem("rm_user") || "null"),
  tab: "find",
  pinTarget: null, // which field is waiting for a map click
  points: {}, // { origin, destination, pickup, dropoff } -> {lng,lat,label}
};

// ---- map -------------------------------------------------------------------
const map = L.map("map").setView([37.7749, -122.4194], 12); // San Francisco
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap contributors",
  maxZoom: 19,
}).addTo(map);

const markers = {};
const layers = { route: null };
const markerColors = {
  origin: "#3ddc84", destination: "#ff6b6b",
  pickup: "#3ddc84", dropoff: "#ff6b6b",
};

function setPoint(key, latlng) {
  state.points[key] = { lng: latlng.lng, lat: latlng.lat, label: labelFor(latlng) };
  if (markers[key]) map.removeLayer(markers[key]);
  markers[key] = L.circleMarker(latlng, {
    radius: 9, color: "#0f1216", weight: 2,
    fillColor: markerColors[key] || "#4aa8ff", fillOpacity: 1,
  }).addTo(map).bindTooltip(keyLabel(key), { permanent: false });
  const inp = document.querySelector(`[data-point="${key}"]`);
  if (inp) inp.value = state.points[key].label;
}
const keyLabel = (k) => ({ origin: "Start", destination: "End", pickup: "Pick-up", dropoff: "Drop-off" }[k] || k);
const labelFor = (ll) => `${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)}`;

map.on("click", (e) => {
  if (!state.pinTarget) return;
  setPoint(state.pinTarget, e.latlng);
  const key = state.pinTarget;
  state.pinTarget = null;
  render(); // refresh hints
});

function drawRoute(coords, fit = true) {
  if (layers.route) map.removeLayer(layers.route);
  const latlngs = coords.map(([lng, lat]) => [lat, lng]);
  layers.route = L.polyline(latlngs, { color: "#4aa8ff", weight: 5, opacity: 0.85 }).addTo(map);
  if (fit) map.fitBounds(layers.route.getBounds(), { padding: [50, 50] });
}
function clearRoute() {
  if (layers.route) { map.removeLayer(layers.route); layers.route = null; }
}

// ---- rendering -------------------------------------------------------------
function render() {
  renderWho();
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.classList.toggle("active", b.dataset.tab === state.tab)
  );
  if (state.tab === "find") renderFind();
  else renderOffer();
}

function renderWho() {
  const who = $("#who");
  if (!state.user) {
    who.innerHTML = `<span class="name">Not signed in</span>
      <button class="ghost" id="signin">Sign in</button>`;
    $("#signin").onclick = signIn;
  } else {
    const initial = state.user.name[0].toUpperCase();
    who.innerHTML = `<div class="avatar">${initial}</div>
      <span class="name">${state.user.name}</span>
      <button class="ghost" id="signout">Switch</button>`;
    $("#signout").onclick = () => {
      state.user = null;
      localStorage.removeItem("rm_user");
      render();
    };
  }
}

function signIn() {
  // In-page modal (native prompt() blocks the renderer and looks cheap).
  if ($("#signin-modal")) return;
  const overlay = document.createElement("div");
  overlay.id = "signin-modal";
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal">
      <h2>Welcome to RideMatch</h2>
      <p>Enter a name to start. This is a demo login — no password.</p>
      <input id="signin-name" placeholder="e.g. Alex" autocomplete="off" />
      <button class="primary" id="signin-go">Continue</button>
    </div>`;
  document.body.appendChild(overlay);
  const input = $("#signin-name");
  input.focus();
  const submit = async () => {
    const name = input.value.trim();
    if (!name) return input.focus();
    try {
      const user = await api("/api/users", "POST", { name });
      state.user = user;
      localStorage.setItem("rm_user", JSON.stringify(user));
      overlay.remove();
      toast(`Welcome, ${user.name}`);
      render();
    } catch (e) { toast(e.message, true); }
  };
  $("#signin-go").onclick = submit;
  input.onkeydown = (e) => { if (e.key === "Enter") submit(); };
}

function pinButton(key) {
  const active = state.pinTarget === key;
  return `<div class="pin-hint ${active ? "pin-active" : ""}" data-pin="${key}">
    ${active ? "<b>Click the map</b> to set" : "📍 Click to set"} <b>${keyLabel(key)}</b>
    ${state.points[key] ? `— ${state.points[key].label}` : ""}
  </div>`;
}

// ---- OFFER a ride ----------------------------------------------------------
function renderOffer() {
  $("#panel-body").innerHTML = `
    <label>Where are you starting?</label>
    ${pinButton("origin")}
    <label>Where are you going?</label>
    ${pinButton("destination")}
    <div class="row">
      <div><label>Date</label><input type="date" id="o-date"></div>
      <div><label>Time</label><input type="time" id="o-time" value="08:00"></div>
    </div>
    <div class="row">
      <div><label>Seats</label><input type="number" id="o-seats" min="1" max="6" value="2"></div>
      <div><label>Price / seat ($)</label><input type="number" id="o-price" min="0" step="0.5" value="6"></div>
    </div>
    <label>Vehicle (optional)</label>
    <input id="o-vehicle" placeholder="Blue Honda Civic">
    <button class="primary" id="o-submit">Post trip</button>
  `;
  $("#o-date").value = new Date().toISOString().slice(0, 10);
  wirePins();
  $("#o-submit").onclick = submitTrip;
}

async function submitTrip() {
  if (!state.user) return toast("Sign in first", true);
  const { origin, destination } = state.points;
  if (!origin || !destination) return toast("Set start and end on the map", true);
  const btn = $("#o-submit");
  btn.disabled = true; btn.textContent = "Finding road route…";
  try {
    const trip = await api("/api/trips", "POST", {
      driverId: state.user.id,
      origin, destination,
      departureDate: $("#o-date").value,
      departureTime: $("#o-time").value,
      seatsAvailable: $("#o-seats").value,
      pricePerSeat: $("#o-price").value,
      vehicle: $("#o-vehicle").value.trim() || null,
    });
    drawRoute(trip.route.coords);
    toast(`Trip posted! ${trip.route.source === "fallback" ? "(offline route)" : ""}`);
    // clear point pins for start/end
    ["origin", "destination"].forEach((k) => {
      if (markers[k]) map.removeLayer(markers[k]);
      delete state.points[k];
    });
    render();
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false; btn.textContent = "Post trip";
  }
}

// ---- FIND a ride -----------------------------------------------------------
let lastMatches = [];
function renderFind() {
  $("#panel-body").innerHTML = `
    <label>Pick-up point</label>
    ${pinButton("pickup")}
    <label>Drop-off point</label>
    ${pinButton("dropoff")}
    <label>Date (optional filter)</label>
    <input type="date" id="s-date">
    <button class="primary" id="s-submit">Search rides</button>
    <div class="divider"></div>
    <div id="results"></div>
  `;
  wirePins();
  $("#s-submit").onclick = search;
  renderMatches(lastMatches);
}

async function search() {
  const { pickup, dropoff } = state.points;
  if (!pickup || !dropoff) return toast("Set pick-up and drop-off on the map", true);
  const btn = $("#s-submit");
  btn.disabled = true; btn.textContent = "Searching…";
  try {
    const matches = await api("/api/search", "POST", {
      pickup, dropoff, date: $("#s-date").value || undefined,
    });
    lastMatches = matches;
    renderMatches(matches);
    if (!matches.length) toast("No matching drivers yet — try posting a trip");
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false; btn.textContent = "Search rides";
  }
}

function renderMatches(matches) {
  const el = $("#results");
  if (!el) return;
  if (!matches.length) {
    el.innerHTML = `<div class="empty">No rides yet.<br>Matches show drivers whose route
      passes within ~1.5&nbsp;km of both your points, in your direction of travel.</div>`;
    return;
  }
  el.innerHTML = `<div class="matches">${matches
    .map(
      (m, i) => `
    <div class="match-card" data-idx="${i}">
      <div class="match-head">
        <span class="driver">${m.driverName}</span>
        <span class="price">$${m.total.toFixed(2)}</span>
      </div>
      <div class="match-sub">
        ${m.departureDate || ""} ${m.departureTime || ""}
        ${m.vehicle ? "· " + m.vehicle : ""}
        <span class="badge-src">${m.routeSource === "fallback" ? "· offline route" : ""}</span>
      </div>
      <div class="chips">
        <span class="chip">${m.match.sharedKm} km together</span>
        <span class="chip ${m.match.detourKm > 3 ? "warn" : ""}">+${m.match.detourKm} km detour</span>
        <span class="chip">${m.match.pickupWalkM} m to pick-up</span>
        <span class="chip">$${m.fare.toFixed(2)} + $${m.serviceFee.toFixed(2)} fee</span>
      </div>
    </div>`
    )
    .join("")}</div>`;

  el.querySelectorAll(".match-card").forEach((card) => {
    card.onclick = () => {
      el.querySelectorAll(".match-card").forEach((c) => c.classList.remove("sel"));
      card.classList.add("sel");
      const m = matches[+card.dataset.idx];
      drawRoute(m.routeCoords);
      showBook(m);
    };
  });
}

function showBook(m) {
  const existing = $("#book-btn");
  if (existing) existing.remove();
  const btn = document.createElement("button");
  btn.className = "primary";
  btn.id = "book-btn";
  btn.textContent = `Book with ${m.driverName} — $${m.total.toFixed(2)}`;
  btn.onclick = () => book(m);
  $("#results").prepend(btn);
}

async function book(m) {
  if (!state.user) return toast("Sign in first", true);
  const btn = $("#book-btn");
  btn.disabled = true; btn.textContent = "Reserving seat…";
  try {
    await api("/api/bookings", "POST", {
      tripId: m.tripId,
      passengerId: state.user.id,
      pickup: state.points.pickup,
      dropoff: state.points.dropoff,
    });
    toast(`Booked! $${m.total.toFixed(2)} authorized (held in escrow until the ride).`);
    // remove from list
    lastMatches = lastMatches.filter((x) => x.tripId !== m.tripId);
    renderMatches(lastMatches);
  } catch (e) {
    toast(e.message, true);
    btn.disabled = false; btn.textContent = `Book with ${m.driverName} — $${m.total.toFixed(2)}`;
  }
}

// ---- wiring ----------------------------------------------------------------
function wirePins() {
  document.querySelectorAll("[data-pin]").forEach((el) => {
    el.onclick = () => {
      state.pinTarget = el.dataset.pin;
      render();
    };
  });
}

document.querySelectorAll(".tabs button").forEach((b) => {
  b.onclick = () => {
    state.tab = b.dataset.tab;
    state.pinTarget = null;
    clearRoute();
    render();
  };
});

// boot
if (!state.user) signIn();
render();
