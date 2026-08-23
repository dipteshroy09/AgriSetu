# AgriSetu 2.0

AgriSetu is an intelligent LoRa sensor network built for agricultural environments. The core idea is straightforward: instead of having every sensor node transmit whenever it has data, the network learns over time when it is actually worth transmitting. It does this through Q-Learning, a form of reinforcement learning that runs continuously in the background and gets better at its job the longer it runs.

The name "AgriSetu" means agricultural bridge in Sanskrit — a bridge between raw field data and actionable insight.

---

## What the Project Does

Most LoRa deployments use a simple protocol where nodes transmit at fixed intervals or as soon as data is ready. This works fine at low node counts, but degrades quickly as the network grows. Collisions increase, energy is wasted, and critical alerts from high-priority sensors can get lost in the noise.

AgriSetu addresses this by giving the network a brain. Each node is observed by a Q-Learning agent that tracks four channel conditions — signal strength (RSSI), spreading factor (SF), coding rate (CR), and channel entropy — and uses that to decide when a node should transmit and when it should hold back. The agent's action space covers five choices: transmit immediately, or wait 1, 2, 4, or 8 slots. The reward function is designed to favor successful delivery, penalize energy waste, and give extra weight to critical-priority packets so that urgent data always gets through.

The system runs a live comparison between AgriSetu and a standard Slotted-ALOHA baseline so you can see the difference in real time.

---

## Architecture

The project is split into three layers that can run independently or together.

**Firmware (ESP32)**
The firmware layer is a reference Arduino sketch that defines the serial protocol an ESP32 node uses to communicate with the backend. Each node sends telemetry frames (RSSI, SF, coding rate, battery level) every 500ms and transmission-result frames after each packet attempt. The protocol is plain JSON over serial at 115200 baud, so it can be adapted to any LoRa library.

**Backend (Python / FastAPI)**
The backend is the engine of the system. It runs a software simulation of up to 20 sensor nodes by default, ticking through the Q-Learning loop at a configurable speed. When a real ESP32 is connected, the backend reads its serial frames and injects them into the same simulation loop, so real hardware data and simulated data can coexist. The API exposes both REST endpoints for one-off queries and a WebSocket endpoint that pushes live snapshots to all connected dashboard clients. Q-Learning hyperparameters (learning rate, discount factor, reward weights) can be updated live from the settings panel without restarting the server.

**Dashboard (HTML / CSS / JavaScript)**
The dashboard is a single-page interface that connects to the backend WebSocket and renders live charts, a node health table, an alert log, and a Q-table heatmap. It includes a hardware panel for connecting to an ESP32 over serial, a simulation control panel for pausing, resetting, and adjusting tick speed, and a benchmark view that plots the theoretical Slotted-ALOHA PDR curve against AgriSetu's learned performance across different network densities.

---

## Q-Learning Details

The agent uses a tabular Q-table with 108 states and 5 actions.

States are formed by discretizing the four channel features into bins:
- RSSI: 3 bins (weak, moderate, strong)
- Spreading Factor: 3 bins (SF7-8, SF9-10, SF11-12)
- Coding Rate: 3 bins
- Channel Entropy: 4 bins (idle, low, medium, high)

Actions correspond to how long a node should wait before transmitting: 0, 1, 2, 4, or 8 slots.

The reward function is:

```
R = w_delivery * delivery_reward - w_energy * energy_cost + w_urgency * urgency_bonus
```

Default weights are 1.0 for delivery, 0.1 for energy, and 2.0 for urgency. Critical-priority packets receive a bonus on success and a harsher penalty on loss, which teaches the agent to reserve channel access for them. Exploration decays from 1.0 down to a floor of 0.05 using an epsilon-decay of 0.997 per update.

---

## Project Structure

```
AgriSetu_2.0/
|
├── index.html              # Landing page
├── landing.css             # Landing page styles
├── landing.js              # Landing page scripts
├── start.bat               # One-click startup for Windows
|
├── backend/
│   ├── main.py             # FastAPI app, WebSocket, REST routes, simulation loop
│   ├── requirements.txt
│   ├── simulator/
│   │   ├── environment.py  # Orchestrates nodes, channels, Q-Learning, and benchmarks
│   │   ├── qlearning.py    # Q-Learning agent (state, action, reward, update)
│   │   ├── node.py         # Node model with channel state and telemetry
│   │   ├── channel.py      # Channel model with collision and noise simulation
│   │   └── packet.py       # Packet model and priority definitions
│   └── hardware/
│       └── serial_bridge.py # Serial port reader for real ESP32 hardware
|
├── dashboard/
│   ├── index.html          # Dashboard UI
│   ├── app.js              # WebSocket client, charts, controls
│   └── style.css           # Dashboard styles
|
└── firmware/
    └── esp32_serial_protocol.ino  # Reference firmware for ESP32 nodes
```

---

## Getting Started

### Requirements

- Python 3.10 or later
- pip
- A modern browser
- (Optional) An ESP32 with a LoRa module for hardware mode

### Running on Windows

Double-click `start.bat`. It installs backend dependencies, starts the FastAPI server on port 8000, and opens the landing page in your browser.

### Running Manually

```bash
# Install dependencies
pip install -r backend/requirements.txt

# Start the backend
cd backend
uvicorn main:app --reload --port 8000 --host 0.0.0.0
```

Then open `index.html` in your browser to reach the landing page, or navigate to `http://localhost:8000/ui` to go directly to the dashboard.

The interactive API documentation is available at `http://localhost:8000/docs`.

### Connecting Real Hardware

1. Flash the reference sketch from `firmware/esp32_serial_protocol.ino` onto your ESP32. Adapt the sensor reading functions to your actual hardware.
2. Open the dashboard and go to the Hardware panel.
3. Select the correct serial port and baud rate (default 115200), then click Connect.
4. The backend will begin ingesting real telemetry frames alongside the software simulation. Enable hardware-only mode in the settings to disable the software simulation entirely.

---

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/status` | Simulation running state, tick count, speed |
| GET | `/api/snapshot` | Full environment snapshot (nodes, metrics, alerts) |
| GET | `/api/nodes` | Per-node state list |
| GET | `/api/alerts` | Recent alert log |
| GET | `/api/logs` | Recent transmission log |
| GET | `/api/rl` | Q-table, hyperparameters, reward history |
| GET | `/api/benchmark` | PDR benchmark curves |
| POST | `/api/control` | Start, stop, reset, set node count, set tick speed |
| POST | `/api/settings/rl` | Update Q-Learning hyperparameters live |
| POST | `/api/trigger/critical` | Inject a manual critical alert (for demos) |
| GET | `/api/hardware/ports` | List available serial ports |
| POST | `/api/hardware/connect` | Connect to an ESP32 |
| POST | `/api/hardware/disconnect` | Disconnect from ESP32 |
| GET | `/ws` | WebSocket — live snapshots pushed every tick |

---

## Dependencies

**Backend**
- FastAPI — REST and WebSocket server
- Uvicorn — ASGI server
- NumPy — Q-table operations
- PySerial — Serial communication with ESP32
- WebSockets — WebSocket support

**Frontend**
- Vanilla HTML, CSS, and JavaScript — no build step required
- Chart.js — for live charts in the dashboard (loaded from CDN)

---

## Notes

The simulation is designed to be a faithful stand-in for a real LoRa deployment. The channel model introduces noise and collision probabilities that scale with node count, so the Q-Learning agent faces a genuinely difficult environment as the network grows. The benchmark curves are computed from the theoretical Slotted-ALOHA formula so the comparison is grounded in reality rather than tuned to look good.

If you are using this for research or coursework, the Q-table can be inspected live from the dashboard's RL panel, and the reward history is plotted as a running average to show learning progress.
