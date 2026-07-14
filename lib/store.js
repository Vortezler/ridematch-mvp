// Dead-simple JSON-file persistence. No database to install; fine for an MVP.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seed } from "./seed.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(__dirname, "..", "data", "db.json");

// On Vercel (and any serverless host) the filesystem is read-only and instances
// are ephemeral, so we run purely in-memory, initialized from the baked seed.
const EPHEMERAL = !!process.env.VERCEL;

const empty = { users: [], trips: [], bookings: [], seq: 1 };

function load() {
  if (EPHEMERAL) return structuredClone(seed);
  if (existsSync(DATA_FILE)) {
    try {
      return JSON.parse(readFileSync(DATA_FILE, "utf8"));
    } catch {
      /* fall through to seed */
    }
  }
  return structuredClone(seed);
}

let db = load();

function persist() {
  if (EPHEMERAL) return; // read-only FS — keep everything in memory
  try {
    mkdirSync(dirname(DATA_FILE), { recursive: true });
    writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
  } catch {
    /* best-effort; non-fatal for the MVP */
  }
}

export const nextId = () => String(db.seq++);

export const store = {
  get data() {
    return db;
  },
  users: {
    all: () => db.users,
    find: (id) => db.users.find((u) => u.id === id),
    findByName: (name) =>
      db.users.find((u) => u.name.toLowerCase() === name.toLowerCase()),
    create(user) {
      const rec = { id: nextId(), rating: null, verified: false, ...user };
      db.users.push(rec);
      persist();
      return rec;
    },
  },
  trips: {
    all: () => db.trips,
    find: (id) => db.trips.find((t) => t.id === id),
    create(trip) {
      const rec = { id: nextId(), status: "open", createdAt: Date.now(), ...trip };
      db.trips.push(rec);
      persist();
      return rec;
    },
    save() {
      persist();
    },
  },
  bookings: {
    all: () => db.bookings,
    forTrip: (tripId) => db.bookings.filter((b) => b.tripId === tripId),
    create(booking) {
      const rec = {
        id: nextId(),
        status: "confirmed",
        createdAt: Date.now(),
        ...booking,
      };
      db.bookings.push(rec);
      persist();
      return rec;
    },
  },
  reset() {
    db = structuredClone(empty);
    persist();
  },
};
