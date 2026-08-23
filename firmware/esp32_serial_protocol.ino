/**
 * AgriSetu — ESP32 Firmware Serial Protocol
 * =================================================
 * Paste the functions below into your ESP32 Arduino sketch.
 * Baud rate: 115200 (or match what you set in the dashboard Settings)
 * 
 * The Python backend at http://localhost:8000 reads this serial stream
 * and feeds it directly into the Q-Learning engine and dashboard.
 */

#include <Arduino.h>

// ── 1. Send node telemetry every 500 ms ─────────────────────────────────────
//    Call this in your main loop with real RSSI/SF/CR/battery values.
//
void sendTelemetry(int nodeId, float rssi, int sf, float cr, float batteryPct) {
  Serial.print(F("{\"t\":\"nd\",\"id\":"));
  Serial.print(nodeId);
  Serial.print(F(",\"rssi\":"));  Serial.print(rssi, 1);
  Serial.print(F(",\"sf\":"));    Serial.print(sf);
  Serial.print(F(",\"cr\":"));    Serial.print(cr, 2);
  Serial.print(F(",\"bat\":"));   Serial.print(batteryPct, 1);
  Serial.println(F("}"));
}

// ── 2. Send TX result after every packet attempt ─────────────────────────────
//    ok      : true if ACK received from gateway, false if collision/timeout
//    priority: "normal" | "warning" | "critical"
//    energyMwh: energy used in mWh (measure with INA219 or estimate)
//    latencyMs : round-trip latency in ms
//    action  : which action your on-device Q-table chose (0-4)
//               0=TX now, 1=wait1slot, 2=wait2slots, 3=wait4slots, 4=wait8slots
//
void sendTxResult(int nodeId, bool ok, const char* priority,
                  float energyMwh, float latencyMs, int action) {
  Serial.print(F("{\"t\":\"tx\",\"id\":"));
  Serial.print(nodeId);
  Serial.print(F(",\"ok\":"));    Serial.print(ok ? 1 : 0);
  Serial.print(F(",\"pri\":\""));  Serial.print(priority);
  Serial.print(F("\",\"e\":"));   Serial.print(energyMwh, 4);
  Serial.print(F(",\"lat\":"));   Serial.print(latencyMs, 1);
  Serial.print(F(",\"act\":"));   Serial.print(action);
  Serial.println(F("}"));
}

// ── 3. Heartbeat ping every 2 s ─────────────────────────────────────────────
void sendPing(int nodeId) {
  Serial.print(F("{\"t\":\"ping\",\"id\":"));
  Serial.print(nodeId);
  Serial.println(F("}"));
}

// ── 4. Reading RSSI from SX1276/SX1278 (RadioLib example) ───────────────────
//    float rssi = radio.getRSSI();   // from RadioLib
//    float rssi = LoRa.packetRssi(); // from arduino-LoRa

// ── 5. Example main loop skeleton ────────────────────────────────────────────
/*
#define NODE_ID   1       // Unique ID for this ESP32 node
#define BAUD      115200

unsigned long lastTelemetry = 0;
unsigned long lastPing      = 0;

void setup() {
  Serial.begin(BAUD);
  // ... init LoRa, sensors ...
}

void loop() {
  unsigned long now = millis();

  // Send telemetry every 500 ms
  if (now - lastTelemetry > 500) {
    lastTelemetry = now;
    float rssi    = radio.getRSSI();     // or LoRa.packetRssi()
    int   sf      = 9;                   // your current SF
    float cr      = 0.5;                 // your current coding rate
    float battery = analogRead(A0) / 40.96f;  // crude battery %
    sendTelemetry(NODE_ID, rssi, sf, cr, battery);
  }

  // Send heartbeat every 2 s
  if (now - lastPing > 2000) {
    lastPing = now;
    sendPing(NODE_ID);
  }

  // --- After a LoRa TX attempt ---
  // bool acked    = waitForAck();  // your ACK logic
  // float energy  = measureEnergy_mWh();  // INA219 reading
  // float latency = (float)(millis() - txStart);
  // int   action  = onDeviceQLearning(rssi, sf, cr, entropy);  // or fixed = 0
  // sendTxResult(NODE_ID, acked, "normal", energy, latency, action);
}
*/

// ── Priority mapping ─────────────────────────────────────────────────────────
// Use a potentiometer or sensor threshold to set priority:
//
//   int knob = analogRead(A1);
//   const char* priority;
//   if      (knob > 3000) priority = "critical";
//   else if (knob > 1500) priority = "warning";
//   else                  priority = "normal";
//   sendTxResult(NODE_ID, acked, priority, energy, latency, action);
