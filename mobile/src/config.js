// Where the phone looks for the RideMatch backend.
//
// Emulator note: the Android emulator cannot see "localhost" of the host
// machine — 10.0.2.2 is the special alias that maps to it. A real phone must
// use the machine's LAN IP and be on the same Wi-Fi.
//
// Set EXPO_PUBLIC_API_URL to override (e.g. your deployed backend URL).

import { Platform } from "react-native";

const LAN_IP = "192.168.68.50"; // this machine's Wi-Fi address
const PORT = 5178;

const fallback = Platform.select({
  android: `http://${LAN_IP}:${PORT}`,
  default: `http://${LAN_IP}:${PORT}`,
});

export const API_URL = process.env.EXPO_PUBLIC_API_URL || fallback;

// Emulator alias, handy when running `npm run android` on an AVD.
export const EMULATOR_API_URL = `http://10.0.2.2:${PORT}`;
