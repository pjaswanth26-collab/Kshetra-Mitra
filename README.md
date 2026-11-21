# 🌾 Harvest-Bot Swarm Simulation

A multi-agent simulation of autonomous harvesting robots coordinating in a dynamic crop field — built for hackathon demonstration.

---

## ✨ Features

### Core Mechanics
| Feature | Description |
|---|---|
| **Multi-robot coordination** | 6 robots with FSM-driven behaviour, each seeing only their local radius |
| **Task auction (Contract Net)** | Decentralised bid protocol assigns crops to best-suited robot every 45 frames |
| **Battery management** | Drain while moving, idle trickle, emergency charger seek at critical levels |
| **Shared charging stations** | 3 stations × 2 slots each; robots queue and are promoted FIFO |
| **Moving obstacle avoidance** | Velocity-obstacle algorithm blended with peer-repulsion steering |
| **Crop lifecycle** | Seed → Growing → Ripe → Overripe (lost) with per-crop random timing |
| **Carry capacity + depot** | Robots carry up to 5 crops then deposit at the shared depot |

### Hackathon-Winning Extras 🏆
| Feature | Description |
|---|---|
| **🧠 Digital Pheromone Map** | 2-channel stigmergy grid: attraction trail where crops were harvested, repulsion trail near obstacles. Robots bias movement toward attraction, away from repulsion — emergent swarm intelligence without explicit communication |
| **📊 Live Analytics Dashboard** | Right-panel telemetry: per-robot battery bars, state labels, carry status, energy consumed, charger queue viewer, efficiency sparkline graph |
| **🌱 Dynamic Crop Respawn** | New seed crops appear probabilistically; crops pulse orange as they near expiry to signal urgency visually |
| **⚡ Speed Control & Overlay** | Real-time speed (×1–×8), pheromone overlay toggle, pause, manual crop respawn |

---

## 🚀 Running

```bash
# From the hackathon new directory
python run_simulation.py

# Or directly
cd simulation
python main.py
```

**Requirements:** Python 3.9+, `pygame`, `numpy` (both are pre-installed)

---

## 🎮 Controls

| Key | Action |
|---|---|
| `P` | Pause / Resume |
| `+` / `-` | Speed up / slow down (×1 to ×8) |
| `O` | Toggle pheromone heatmap overlay |
| `R` | Respawn 10 new ripe crops instantly |
| `ESC` / `Q` | Quit |

---

## 🏗 Architecture

```
simulation/
├── config.py      # All tunable constants (speeds, radii, rates, colours)
├── entities.py    # Crop, ChargingStation, Obstacle, PheromoneMap
├── robot.py       # Robot FSM + local sensing + VO avoidance + bidding
├── auction.py     # AuctionCoordinator (Contract-Net Protocol)
├── dashboard.py   # Right-panel live telemetry renderer
└── main.py        # World init, game loop, field renderer
```

---

## 🧠 Algorithm Details

### Task Auction (Contract-Net Protocol)
Every 45 frames the coordinator broadcasts all unclaimed ripe crops. Each robot bids:

```
bid = dist_weight × distance
    − battery_weight × (battery / 100) × 200   ← prefer full batteries
    − ripe_weight × urgency × 300               ← prefer almost-overripe crops
```

Lowest bid wins. Tasks assigned greedily by urgency priority.

### Velocity-Obstacle Avoidance
For each nearby obstacle, the robot computes a repulsion vector weighted by:
- `proximity` = 1 − distance / (combined_radius × 2.5)
- Scaled relative velocity contribution

This is blended 55% with the goal direction and 20% with peer-repulsion.

### Pheromone Stigmergy
- **Attraction** (green overlay): deposited at crop harvest sites. Robots passively bias toward high-gradient areas.
- **Repulsion** (red overlay): deposited near recent obstacle close-calls.
- Decays by factor `0.992` each frame (~30s half-life at 60fps).

### Charger Queue Management
- Each station has `CHARGER_SLOTS = 2` simultaneous slots
- Robots pick the charger with lowest `distance + 120 × total_load`
- Load-balancing prevents all robots crowding one station
