import React, { forwardRef, useImperativeHandle, useRef, useCallback } from "react";
import { WebView } from "react-native-webview";

// Leaflet + OpenStreetMap in a WebView. Avoids react-native-maps' hard
// requirement of a Google Maps API key on Android, and keeps the map identical
// to the web app. Taps are posted back to React Native.
const HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>
  html,body,#map{height:100%;margin:0;background:#0f1216}
  .leaflet-control-attribution{font-size:9px}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var map = L.map('map', { zoomControl: false }).setView([37.7749, -122.4194], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap', maxZoom: 19
  }).addTo(map);

  var markers = {}, routeLine = null;
  var COLORS = { pickup:'#3ddc84', dropoff:'#ff6b6b', origin:'#3ddc84', destination:'#ff6b6b' };

  function send(obj){
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(obj));
  }

  map.on('click', function(e){
    send({ type:'tap', lat:e.latlng.lat, lng:e.latlng.lng });
  });

  // --- commands invoked from React Native -----------------------------------
  window.setPin = function(key, lat, lng){
    if (markers[key]) map.removeLayer(markers[key]);
    markers[key] = L.circleMarker([lat,lng], {
      radius:9, color:'#0f1216', weight:2,
      fillColor: COLORS[key] || '#4aa8ff', fillOpacity:1
    }).addTo(map);
  };
  window.clearPin = function(key){
    if (markers[key]) { map.removeLayer(markers[key]); delete markers[key]; }
  };
  window.clearPins = function(){
    Object.keys(markers).forEach(window.clearPin);
  };
  window.drawRoute = function(coords){
    if (routeLine) map.removeLayer(routeLine);
    var latlngs = coords.map(function(c){ return [c[1], c[0]]; });
    routeLine = L.polyline(latlngs, { color:'#4aa8ff', weight:5, opacity:.85 }).addTo(map);
    map.fitBounds(routeLine.getBounds(), { padding:[40,40] });
  };
  window.clearRoute = function(){
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  };
  window.centerOn = function(lat, lng, zoom){
    map.setView([lat,lng], zoom || 13);
  };

  send({ type:'ready' });
</script>
</body>
</html>`;

const MapPane = forwardRef(({ onTap, onReady, style }, ref) => {
  const webRef = useRef(null);

  const run = useCallback((js) => {
    webRef.current?.injectJavaScript(`${js}; true;`);
  }, []);

  useImperativeHandle(ref, () => ({
    setPin: (key, lat, lng) => run(`window.setPin(${JSON.stringify(key)}, ${lat}, ${lng})`),
    clearPin: (key) => run(`window.clearPin(${JSON.stringify(key)})`),
    clearPins: () => run(`window.clearPins()`),
    drawRoute: (coords) => run(`window.drawRoute(${JSON.stringify(coords)})`),
    clearRoute: () => run(`window.clearRoute()`),
    centerOn: (lat, lng, zoom) => run(`window.centerOn(${lat}, ${lng}, ${zoom ?? 13})`),
  }));

  const handleMessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === "tap") onTap?.(msg.lat, msg.lng);
    if (msg.type === "ready") onReady?.();
  };

  return (
    <WebView
      ref={webRef}
      style={style}
      originWhitelist={["*"]}
      source={{ html: HTML }}
      onMessage={handleMessage}
      javaScriptEnabled
      domStorageEnabled
      // Leaflet handles its own gestures; let the WebView own the touches.
      scrollEnabled={false}
      androidLayerType="hardware"
    />
  );
});

export default MapPane;
