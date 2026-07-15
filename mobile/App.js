import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import MapPane from "./src/MapPane";
import { api } from "./src/api";
import { API_URL } from "./src/config";
import { C } from "./src/theme";

const notify = (msg) =>
  Platform.OS === "android"
    ? ToastAndroid.show(msg, ToastAndroid.SHORT)
    : Alert.alert(msg);

const fmtPoint = (p) => `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
const today = () => new Date().toISOString().slice(0, 10);

const LABELS = {
  pickup: "pick-up",
  dropoff: "drop-off",
  origin: "start",
  destination: "end",
};

export default function App() {
  const map = useRef(null);

  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState("find");
  const [pinTarget, setPinTarget] = useState(null);
  const [points, setPoints] = useState({});
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  // Offer-a-ride form
  const [seats, setSeats] = useState("2");
  const [price, setPrice] = useState("6");
  const [time, setTime] = useState("08:00");
  const [vehicle, setVehicle] = useState("");

  useEffect(() => {
    AsyncStorage.getItem("rm_user")
      .then((raw) => raw && setUser(JSON.parse(raw)))
      .finally(() => setBooting(false));
  }, []);

  const onTap = useCallback(
    (lat, lng) => {
      if (!pinTarget) return;
      setPoints((prev) => ({ ...prev, [pinTarget]: { lat, lng } }));
      map.current?.setPin(pinTarget, lat, lng);
      setPinTarget(null);
    },
    [pinTarget]
  );

  const signIn = async (name) => {
    const u = await api.signIn(name);
    await AsyncStorage.setItem("rm_user", JSON.stringify(u));
    setUser(u);
    notify(`Welcome, ${u.name}`);
  };

  const signOut = async () => {
    await AsyncStorage.removeItem("rm_user");
    setUser(null);
  };

  const switchTab = (next) => {
    setTab(next);
    setPinTarget(null);
    setPoints({});
    setMatches([]);
    setSelected(null);
    map.current?.clearPins();
    map.current?.clearRoute();
  };

  const search = async () => {
    const { pickup, dropoff } = points;
    if (!pickup || !dropoff) return notify("Set pick-up and drop-off on the map");
    setBusy(true);
    try {
      const res = await api.search(pickup, dropoff);
      setMatches(res);
      setSelected(null);
      map.current?.clearRoute();
      if (!res.length) notify("No drivers going your way yet");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const pick = (m) => {
    setSelected(m.tripId);
    map.current?.drawRoute(m.routeCoords);
  };

  const book = async (m) => {
    setBusy(true);
    try {
      await api.book({
        tripId: m.tripId,
        passengerId: user.id,
        pickup: points.pickup,
        dropoff: points.dropoff,
      });
      notify(`Booked! $${m.total.toFixed(2)} authorized`);
      setMatches((prev) => prev.filter((x) => x.tripId !== m.tripId));
      setSelected(null);
      map.current?.clearRoute();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const postTrip = async () => {
    const { origin, destination } = points;
    if (!origin || !destination) return notify("Set start and end on the map");
    setBusy(true);
    try {
      const trip = await api.postTrip({
        driverId: user.id,
        origin: { ...origin, label: fmtPoint(origin) },
        destination: { ...destination, label: fmtPoint(destination) },
        departureDate: today(),
        departureTime: time,
        seatsAvailable: seats,
        pricePerSeat: price,
        vehicle: vehicle.trim() || null,
      });
      map.current?.drawRoute(trip.route.coords);
      map.current?.clearPins();
      setPoints({});
      notify("Trip posted!");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (booting) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={C.accent} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.panel} />

      <SignInModal visible={!user} onSubmit={signIn} />

      <View style={styles.header}>
        <View style={styles.logo}>
          <Text style={{ fontSize: 16 }}>🚗</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.brand}>RideMatch</Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {user ? `Signed in as ${user.name}` : "catch a ride going your way"}
          </Text>
        </View>
        {user && (
          <Pressable onPress={signOut} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>Switch</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.tabs}>
        {[
          ["find", "Find a ride"],
          ["offer", "Offer a ride"],
        ].map(([key, label]) => (
          <Pressable key={key} onPress={() => switchTab(key)} style={styles.tab}>
            <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
            <View style={[styles.tabBar, tab === key && styles.tabBarOn]} />
          </Pressable>
        ))}
      </View>

      <View style={styles.mapWrap}>
        <MapPane ref={map} onTap={onTap} style={{ flex: 1 }} />
        {pinTarget && (
          <View style={styles.pinBanner} pointerEvents="none">
            <Text style={styles.pinBannerText}>Tap the map to set {LABELS[pinTarget]}</Text>
          </View>
        )}
      </View>

      <ScrollView style={styles.panel} contentContainerStyle={{ padding: 16 }}>
        {tab === "find" ? (
          <>
            <PinRow
              label="Pick-up"
              point={points.pickup}
              active={pinTarget === "pickup"}
              onPress={() => setPinTarget("pickup")}
            />
            <PinRow
              label="Drop-off"
              point={points.dropoff}
              active={pinTarget === "dropoff"}
              onPress={() => setPinTarget("dropoff")}
            />
            <Primary label="Search rides" onPress={search} busy={busy} />

            {matches.length === 0 ? (
              <Text style={styles.empty}>
                Matches show drivers whose route passes within ~1.5 km of both your points,
                heading your direction.
              </Text>
            ) : (
              matches.map((m) => (
                <MatchCard
                  key={m.tripId}
                  m={m}
                  selected={selected === m.tripId}
                  onPress={() => pick(m)}
                  onBook={() => book(m)}
                  busy={busy}
                />
              ))
            )}
          </>
        ) : (
          <>
            <PinRow
              label="Start"
              point={points.origin}
              active={pinTarget === "origin"}
              onPress={() => setPinTarget("origin")}
            />
            <PinRow
              label="End"
              point={points.destination}
              active={pinTarget === "destination"}
              onPress={() => setPinTarget("destination")}
            />
            <View style={styles.row}>
              <Field label="Time" value={time} onChangeText={setTime} placeholder="08:00" />
              <Field label="Seats" value={seats} onChangeText={setSeats} keyboardType="number-pad" />
              <Field label="$ / seat" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
            </View>
            <Field
              label="Vehicle (optional)"
              value={vehicle}
              onChangeText={setVehicle}
              placeholder="Blue Honda Civic"
            />
            <Primary label="Post trip" onPress={postTrip} busy={busy} />
          </>
        )}

        <Text style={styles.apiNote}>backend: {API_URL}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function SignInModal({ visible, onSubmit }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <Text style={styles.modalTitle}>Welcome to RideMatch</Text>
          <Text style={styles.modalSub}>Enter a name to start. Demo login — no password.</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Alex"
            placeholderTextColor="#5c6774"
            autoCapitalize="words"
            onSubmitEditing={go}
          />
          <Primary label="Continue" onPress={go} busy={busy} />
        </View>
      </View>
    </Modal>
  );
}

function PinRow({ label, point, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.pinRow, active && styles.pinRowOn]}>
      <Text style={[styles.pinLabel, active && { color: C.text }]}>📍 {label}</Text>
      <Text style={styles.pinValue}>
        {point ? fmtPoint(point) : active ? "tap the map…" : "tap to set"}
      </Text>
    </Pressable>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#5c6774" {...props} />
    </View>
  );
}

function Primary({ label, onPress, busy }) {
  return (
    <Pressable onPress={busy ? undefined : onPress} style={[styles.primary, busy && { opacity: 0.5 }]}>
      {busy ? <ActivityIndicator color="#04120a" /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

function MatchCard({ m, selected, onPress, onBook, busy }) {
  return (
    <Pressable onPress={onPress} style={[styles.card, selected && styles.cardOn]}>
      <View style={styles.cardHead}>
        <Text style={styles.driver}>{m.driverName}</Text>
        <Text style={styles.price}>${m.total.toFixed(2)}</Text>
      </View>
      <Text style={styles.cardSub}>
        {m.departureDate} {m.departureTime}
        {m.vehicle ? ` · ${m.vehicle}` : ""}
      </Text>
      <View style={styles.chips}>
        <Chip text={`${m.match.sharedKm} km together`} />
        <Chip text={`+${m.match.detourKm} km detour`} warn={m.match.detourKm > 3} />
        <Chip text={`${m.match.pickupWalkM} m to pick-up`} />
        <Chip text={`$${m.fare.toFixed(2)} + $${m.serviceFee.toFixed(2)} fee`} />
      </View>
      {selected && <Primary label={`Book — $${m.total.toFixed(2)}`} onPress={onBook} busy={busy} />}
    </Pressable>
  );
}

const Chip = ({ text, warn }) => (
  <View style={[styles.chip, warn && styles.chipWarn]}>
    <Text style={[styles.chipText, warn && { color: C.warn }]}>{text}</Text>
  </View>
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: "center", justifyContent: "center" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    backgroundColor: C.panel,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  logo: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: C.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { color: C.text, fontSize: 16, fontWeight: "700" },
  brandSub: { color: C.muted, fontSize: 11 },
  ghostBtn: {
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.panel2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  ghostBtnText: { color: C.text, fontSize: 12 },

  tabs: { flexDirection: "row", backgroundColor: C.panel },
  tab: { flex: 1 },
  tabText: {
    color: C.muted,
    textAlign: "center",
    paddingVertical: 12,
    fontWeight: "600",
    fontSize: 13,
  },
  tabTextOn: { color: C.text },
  tabBar: { height: 2, backgroundColor: "transparent" },
  tabBarOn: { backgroundColor: C.accent },

  mapWrap: { height: "38%", borderBottomWidth: 1, borderBottomColor: C.line },
  pinBanner: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
    backgroundColor: "rgba(15,18,22,.9)",
    borderColor: C.accent,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  pinBannerText: { color: C.text, fontSize: 12 },

  panel: { flex: 1, backgroundColor: C.panel },

  pinRow: {
    backgroundColor: C.panel2,
    borderWidth: 1,
    borderColor: C.line,
    borderStyle: "dashed",
    borderRadius: 9,
    padding: 12,
    marginBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  pinRowOn: { borderColor: C.accent, borderStyle: "solid" },
  pinLabel: { color: C.muted, fontSize: 13, fontWeight: "600" },
  pinValue: { color: C.muted, fontSize: 12 },

  label: { color: C.muted, fontSize: 12, marginBottom: 5, marginTop: 10 },
  input: {
    backgroundColor: C.panel2,
    borderWidth: 1,
    borderColor: C.line,
    color: C.text,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  row: { flexDirection: "row", gap: 10 },

  primary: {
    backgroundColor: C.accent,
    borderRadius: 9,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 14,
  },
  primaryText: { color: "#04120a", fontWeight: "700", fontSize: 14 },

  empty: { color: C.muted, fontSize: 13, textAlign: "center", paddingVertical: 26 },

  card: {
    backgroundColor: C.panel2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  cardOn: { borderColor: C.accent },
  cardHead: { flexDirection: "row", justifyContent: "space-between" },
  driver: { color: C.text, fontWeight: "700", fontSize: 15 },
  price: { color: C.accent, fontWeight: "700", fontSize: 15 },
  cardSub: { color: C.muted, fontSize: 12, marginTop: 3, marginBottom: 9 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    backgroundColor: "#12303f",
    borderWidth: 1,
    borderColor: "#1c4257",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipWarn: { backgroundColor: "#3a2a12", borderColor: "#5a3f18" },
  chipText: { color: C.accent2, fontSize: 11 },

  overlay: {
    flex: 1,
    backgroundColor: "rgba(6,9,12,.75)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modal: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 16,
    padding: 24,
    width: "100%",
    maxWidth: 340,
  },
  modalTitle: { color: C.text, fontSize: 20, fontWeight: "700", marginBottom: 6 },
  modalSub: { color: C.muted, fontSize: 13, marginBottom: 14 },

  apiNote: { color: "#4c5763", fontSize: 10, textAlign: "center", marginTop: 18 },
});
