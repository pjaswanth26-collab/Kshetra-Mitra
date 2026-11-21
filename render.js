/**
 * render.js — Kshetra Mitra Swarm Canvas Simulation & Renderer
 *
 * Implements:
 *  - Seeded PRNG for reproducible runs
 *  - Multi-agent harvest swarm simulation with battery & state machines
 *  - Canvas drawing with high-contrast projector-ready visual design
 *  - Interactive robot selection with sensing radius projection
 *  - Play, Pause, Step, Speed slider, Seed input, and Reset controls
 *  - Live metric reporting (Harvested, Strandings, Collisions, Avg Charger Wait)
 */

(function () {
  "use strict";

  // ─── Configuration Constants ─────────────────────────────────
  const CONFIG = {
    FIELD_W: 1000,
    FIELD_H: 700,
    CELL_SIZE: 25,
    FPS: 60,

    NUM_ROBOTS: 6,
    ROBOT_RADIUS: 11,
    ROBOT_SPEED: 2.2,
    ROBOT_SENSE_RADIUS: 130,
    BATTERY_MAX: 100,
    BATTERY_DRAIN_MOVE: 0.045,
    BATTERY_DRAIN_IDLE: 0.008,
    BATTERY_CHARGE_RATE: 0.45,
    BATTERY_LOW_THRESH: 30,
    CARRY_CAPACITY: 4,

    NUM_CROPS_INIT: 55,
    CROP_MAX: 75,
    CROP_RADIUS: 6.5,
    CROP_GROW_TIME: 320,
    CROP_RIPE_TIME: 750,
    CROP_RESPAWN_RATE: 0.025,

    NUM_OBSTACLES: 7,
    OBSTACLE_RADIUS: 14,
    OBSTACLE_SPEED_MIN: 0.5,
    OBSTACLE_SPEED_MAX: 1.3,

    NUM_CHARGERS: 3,
    CHARGER_RADIUS: 20,
    CHARGER_SLOTS: 2,

    DEPOT: { x: 920, y: 15, w: 68, h: 60 },

    ROBOT_COLOURS: [
      { hex: "#e06c53", name: "Terracotta" }, // R1
      { hex: "#38bdf8", name: "Sky Steel" },  // R2
      { hex: "#57ba74", name: "Meadow Leaf" },// R3
      { hex: "#e0a944", name: "Warm Ochre" }, // R4
      { hex: "#a77de0", name: "Heather Violet"}, // R5
      { hex: "#44bba4", name: "Seafoam Jade" }, // R6
    ]
  };

  // ─── Seeded Pseudo-Random Number Generator (Mulberry32) ──────
  class SeededRNG {
    constructor(seed = 42) {
      this.setSeed(seed);
    }
    setSeed(seed) {
      this.s = Math.imul(seed ^ 0x6d2b79f5, 1);
    }
    next() {
      this.s = (this.s + 0x6d2b79f5) | 0;
      let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(min, max) {
      return min + this.next() * (max - min);
    }
    choice(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    }
  }

  // ─── Entity Classes ──────────────────────────────────────────

  let nextCropId = 1;

  class Crop {
    constructor(x, y, age = 0) {
      this.id = nextCropId++;
      this.x = x;
      this.y = y;
      this.age = age;
      this.state = "GROWING"; // GROWING | RIPE | OVERRIPE
      this.assignedTo = null;
      this.alive = true;
      this.pulsePhase = ((this.x * 17 + this.y * 31) % 628) / 100;
    }

    update() {
      if (!this.alive) return;
      this.age++;
      this.pulsePhase += 0.08;

      if (this.age < CONFIG.CROP_GROW_TIME) {
        this.state = "GROWING";
      } else if (this.age < CONFIG.CROP_GROW_TIME + CONFIG.CROP_RIPE_TIME) {
        this.state = "RIPE";
      } else {
        this.state = "OVERRIPE";
        this.alive = false;
      }
    }

    get urgency() {
      if (this.state !== "RIPE") return 0;
      const ripeAge = this.age - CONFIG.CROP_GROW_TIME;
      return ripeAge / CONFIG.CROP_RIPE_TIME;
    }
  }

  class ChargingStation {
    constructor(id, x, y) {
      this.id = id;
      this.x = x;
      this.y = y;
      this.occupants = []; // robots currently plugged in
      this.queue = [];     // robots waiting in queue
    }

    get isFull() {
      return this.occupants.length >= CONFIG.CHARGER_SLOTS;
    }
  }

  class Obstacle {
    constructor(x, y, vx, vy) {
      this.x = x;
      this.y = y;
      this.vx = vx;
      this.vy = vy;
      this.r = CONFIG.OBSTACLE_RADIUS;
    }

    update() {
      this.x += this.vx;
      this.y += this.vy;

      // Bounce off field boundaries with margin
      const m = this.r + 5;
      if (this.x < m) { this.x = m; this.vx *= -1; }
      if (this.x > CONFIG.FIELD_W - m) { this.x = CONFIG.FIELD_W - m; this.vx *= -1; }
      if (this.y < m) { this.y = m; this.vy *= -1; }
      if (this.y > CONFIG.FIELD_H - m) { this.y = CONFIG.FIELD_H - m; this.vy *= -1; }
    }
  }

  class Robot {
    constructor(id, x, y, color) {
      this.id = id;
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.heading = 0;
      this.color = color;
      this.battery = CONFIG.BATTERY_MAX;
      this.carrying = 0;
      this.state = "IDLE"; // IDLE, HARVESTING, SEEKING_CHARGE, CHARGING, DEPOSITING, STRANDED
      this.target = null;
      this.assignedCharger = null;
      this.totalHarvested = 0;
      this.chargeCycles = 0;
      this.strandedReported = false;
      this.queueWaitTicks = 0;
      this.drainOffset = 0; // Deterministic per-robot battery drain variation offset [-1.0, +1.0]
      this.memory = {}; // Persistent strategy memory across cycles
    }

    getDrainMultiplier(sim) {
      if (!sim || !sim.realism || !sim.realism.batteryDrainEnabled) return 1.0;
      return Math.max(0.1, 1.0 + (this.drainOffset * (sim.realism.batteryDrainVariation || 0)));
    }

    buildObservation(sim) {
      // Sensor noise: seeded chance to miss detecting an entity
      const shouldDropSensor = () => {
        if (!sim || !sim.realism || !sim.realism.sensorNoiseEnabled) return false;
        const dropped = sim.rng.next() < (sim.realism.sensorNoiseRate || 0);
        if (dropped && sim.metrics) sim.metrics.sensorDrops = (sim.metrics.sensorDrops || 0) + 1;
        return dropped;
      };

      return {
        robot: {
          id: this.id,
          x: this.x,
          y: this.y,
          battery: this.battery,
          carrying: this.carrying,
          capacity: CONFIG.CARRY_CAPACITY,
          speed: CONFIG.ROBOT_SPEED,
          radius: CONFIG.ROBOT_RADIUS,
          senseRadius: CONFIG.ROBOT_SENSE_RADIUS,
          drainMultiplier: this.getDrainMultiplier(sim),
          heading: this.heading
        },
        visibleCrops: sim.crops
          .filter(c => c.alive && Math.hypot(c.x - this.x, c.y - this.y) <= CONFIG.ROBOT_SENSE_RADIUS)
          .filter(() => !shouldDropSensor())
          .map(c => {
            const d = Math.hypot(c.x - this.x, c.y - this.y);
            return {
              id: c.id,
              x: c.x,
              y: c.y,
              state: c.state,
              age: c.age,
              urgency: c.urgency,
              dist: d,
              dx: c.x - this.x,
              dy: c.y - this.y
            };
          }),
        chargers: sim.chargers.map(cs => {
          const d = Math.hypot(cs.x - this.x, cs.y - this.y);
          return {
            id: cs.id,
            x: cs.x,
            y: cs.y,
            isFull: cs.isFull,
            queueLength: cs.queue.length,
            dist: d,
            dx: cs.x - this.x,
            dy: cs.y - this.y
          };
        }),
        visibleObstacles: sim.obstacles
          .filter(o => Math.hypot(o.x - this.x, o.y - this.y) <= CONFIG.ROBOT_SENSE_RADIUS)
          .filter(() => !shouldDropSensor())
          .map(o => {
            const d = Math.hypot(o.x - this.x, o.y - this.y);
            return {
              x: o.x,
              y: o.y,
              vx: o.vx,
              vy: o.vy,
              r: o.r,
              dist: d,
              dx: o.x - this.x,
              dy: o.y - this.y
            };
          }),
        visiblePeers: sim.robots
          .filter(r => r !== this && Math.hypot(r.x - this.x, r.y - this.y) <= CONFIG.ROBOT_SENSE_RADIUS)
          .filter(() => !shouldDropSensor())
          .map(r => {
            const d = Math.hypot(r.x - this.x, r.y - this.y);
            return {
              id: r.id,
              x: r.x,
              y: r.y,
              dist: d,
              dx: r.x - this.x,
              dy: r.y - this.y
            };
          }),
        depot: {
          x: CONFIG.DEPOT.x,
          y: CONFIG.DEPOT.y,
          w: CONFIG.DEPOT.w,
          h: CONFIG.DEPOT.h,
          centerX: CONFIG.DEPOT.x + CONFIG.DEPOT.w / 2,
          centerY: CONFIG.DEPOT.y + CONFIG.DEPOT.h / 2,
          dist: Math.hypot(CONFIG.DEPOT.x + CONFIG.DEPOT.w / 2 - this.x, CONFIG.DEPOT.y + CONFIG.DEPOT.h / 2 - this.y),
          dx: (CONFIG.DEPOT.x + CONFIG.DEPOT.w / 2) - this.x,
          dy: (CONFIG.DEPOT.y + CONFIG.DEPOT.h / 2) - this.y
        },
        field: { width: CONFIG.FIELD_W, height: CONFIG.FIELD_H },
        cycle: sim.cycle,
        realism: sim.realism,
        rng: sim.rng
      };
    }

    executeStrategyStep(sim) {
      const observation = this.buildObservation(sim);
      const decision = sim.strategy.decide(observation, this.memory) || {};
      const action = decision.action || { type: "wait" };

      switch (action.type) {
        case "move":
          this.state = "MOVING";
          this.navigateToward(this.x + action.dx, this.y + action.dy, sim);
          break;

        case "harvest":
          let targetCrop = null;
          if (action.cropId !== null && action.cropId !== undefined) {
            targetCrop = sim.crops.find(c => c.id === action.cropId && c.alive && c.state === "RIPE");
          }
          if (!targetCrop) {
            targetCrop = sim.crops.find(c => c.alive && c.state === "RIPE" && Math.hypot(c.x - this.x, c.y - this.y) <= CONFIG.ROBOT_RADIUS + 8);
          }

          if (targetCrop && Math.hypot(targetCrop.x - this.x, targetCrop.y - this.y) <= CONFIG.ROBOT_RADIUS + 8) {
            targetCrop.alive = false;
            this.carrying++;
            this.totalHarvested++;
            sim.metrics.harvested++;
            this.state = "HARVESTING";
          } else {
            this.state = "IDLE";
          }
          this.battery -= CONFIG.BATTERY_DRAIN_IDLE * this.getDrainMultiplier(sim);
          break;

        case "unload":
          const depotCenter = {
            x: CONFIG.DEPOT.x + CONFIG.DEPOT.w / 2,
            y: CONFIG.DEPOT.y + CONFIG.DEPOT.h / 2
          };
          if (Math.hypot(this.x - depotCenter.x, this.y - depotCenter.y) <= 45) {
            sim.metrics.deposited += this.carrying;
            this.carrying = 0;
            this.state = "UNLOADING";
          } else {
            this.navigateToward(depotCenter.x, depotCenter.y, sim);
          }
          this.battery -= CONFIG.BATTERY_DRAIN_IDLE * this.getDrainMultiplier(sim);
          break;

        case "charge":
          let cs = null;
          if (action.stationId !== null && action.stationId !== undefined) {
            cs = sim.chargers.find(c => c.id === action.stationId);
          }
          if (!cs) {
            cs = sim.chargers.reduce((best, cur) => {
              const d = Math.hypot(cur.x - this.x, cur.y - this.y);
              return !best || d < best.d ? { cs: cur, d } : best;
            }, null)?.cs;
          }

          if (cs) {
            const dist = Math.hypot(this.x - cs.x, this.y - cs.y);
            if (dist <= CONFIG.CHARGER_RADIUS + 12) {
              if (cs.occupants.includes(this)) {
                this.battery = Math.min(CONFIG.BATTERY_MAX, this.battery + CONFIG.BATTERY_CHARGE_RATE);
                this.state = "CHARGING";
              } else if (cs.occupants.length < CONFIG.CHARGER_SLOTS) {
                cs.occupants.push(this);
                const qIdx = cs.queue.indexOf(this);
                if (qIdx >= 0) cs.queue.splice(qIdx, 1);
                this.chargeCycles++;
                this.state = "CHARGING";
              } else {
                if (!cs.queue.includes(this)) {
                  cs.queue.push(this);
                  sim.metrics.totalQueueEvents++;
                }
                this.queueWaitTicks++;
                sim.metrics.totalWaitTicks++;
                this.state = "WAITING_FOR_CHARGE";
                this.battery -= CONFIG.BATTERY_DRAIN_IDLE * this.getDrainMultiplier(sim);
              }
            } else {
              this.navigateToward(cs.x, cs.y, sim);
            }
          }
          break;

        case "wait":
        default:
          this.state = "IDLE";
          this.battery -= CONFIG.BATTERY_DRAIN_IDLE * this.getDrainMultiplier(sim);
          break;
      }

      // If robot is no longer charging, vacate charger slot
      if (this.state !== "CHARGING" && this.state !== "WAITING_FOR_CHARGE") {
        for (const station of sim.chargers) {
          const occIdx = station.occupants.indexOf(this);
          if (occIdx >= 0) {
            station.occupants.splice(occIdx, 1);
            if (station.queue.length > 0) {
              const next = station.queue.shift();
              station.occupants.push(next);
              next.state = "CHARGING";
              next.chargeCycles++;
            }
          }
          const qIdx = station.queue.indexOf(this);
          if (qIdx >= 0) station.queue.splice(qIdx, 1);
        }
      }
    }

    update(sim) {
      if (this.state === "STRANDED") return;

      // Check battery exhaustion
      if (this.battery <= 0) {
        this.battery = 0;
        this.state = "STRANDED";
        if (!this.strandedReported) {
          sim.metrics.strandings++;
          this.strandedReported = true;
        }
        if (this.target && this.target.assignedTo === this) {
          this.target.assignedTo = null;
        }
        return;
      }

      // Delegate decision to strategy
      if (sim.strategy && typeof sim.strategy.decide === "function") {
        this.executeStrategyStep(sim);
        return;
      }

      // Fallback FSM
      switch (this.state) {
        case "IDLE":
          this.battery -= CONFIG.BATTERY_DRAIN_IDLE;
          if (this.battery < CONFIG.BATTERY_LOW_THRESH) {
            this.state = "SEEKING_CHARGE";
            this.assignedCharger = sim.assignBestCharger(this);
          } else if (this.carrying >= CONFIG.CARRY_CAPACITY) {
            this.state = "DEPOSITING";
          } else {
            const targetCrop = sim.findBestCropFor(this);
            if (targetCrop) {
              this.target = targetCrop;
              targetCrop.assignedTo = this;
              this.state = "HARVESTING";
            }
          }
          break;

        case "HARVESTING":
          if (!this.target || !this.target.alive || this.target.state !== "RIPE") {
            this.target = null;
            this.state = "IDLE";
            break;
          }
          if (this.battery < CONFIG.BATTERY_LOW_THRESH) {
            this.target.assignedTo = null;
            this.target = null;
            this.state = "SEEKING_CHARGE";
            this.assignedCharger = sim.assignBestCharger(this);
            break;
          }

          this.navigateToward(this.target.x, this.target.y, sim);
          if (Math.hypot(this.x - this.target.x, this.y - this.target.y) < CONFIG.ROBOT_RADIUS + 4) {
            this.target.alive = false;
            this.target.assignedTo = null;
            this.target = null;
            this.carrying++;
            this.totalHarvested++;
            sim.metrics.harvested++;

            if (this.carrying >= CONFIG.CARRY_CAPACITY || this.battery < CONFIG.BATTERY_LOW_THRESH) {
              this.state = "DEPOSITING";
            } else {
              this.state = "IDLE";
            }
          }
          break;

        case "DEPOSITING":
          const depotCenter = {
            x: CONFIG.DEPOT.x + CONFIG.DEPOT.w / 2,
            y: CONFIG.DEPOT.y + CONFIG.DEPOT.h / 2
          };
          this.navigateToward(depotCenter.x, depotCenter.y, sim);
          if (Math.hypot(this.x - depotCenter.x, this.y - depotCenter.y) < 30) {
            sim.metrics.deposited += this.carrying;
            this.carrying = 0;
            this.state = this.battery < CONFIG.BATTERY_LOW_THRESH ? "SEEKING_CHARGE" : "IDLE";
            if (this.state === "SEEKING_CHARGE") {
              this.assignedCharger = sim.assignBestCharger(this);
            }
          }
          break;

        case "SEEKING_CHARGE":
          if (!this.assignedCharger) {
            this.assignedCharger = sim.assignBestCharger(this);
          }
          const cs = this.assignedCharger;
          this.navigateToward(cs.x, cs.y, sim);

          const distToDock = Math.hypot(this.x - cs.x, this.y - cs.y);
          if (distToDock < CONFIG.CHARGER_RADIUS + 8) {
            if (!cs.occupants.includes(this)) {
              if (cs.occupants.length < CONFIG.CHARGER_SLOTS) {
                cs.occupants.push(this);
                const qIdx = cs.queue.indexOf(this);
                if (qIdx >= 0) cs.queue.splice(qIdx, 1);
                this.state = "CHARGING";
                this.chargeCycles++;
              } else {
                if (!cs.queue.includes(this)) {
                  cs.queue.push(this);
                  sim.metrics.totalQueueEvents++;
                }
                this.queueWaitTicks++;
                sim.metrics.totalWaitTicks++;
              }
            }
          }
          break;

        case "CHARGING":
          this.battery = Math.min(CONFIG.BATTERY_MAX, this.battery + CONFIG.BATTERY_CHARGE_RATE);
          if (this.battery >= CONFIG.BATTERY_MAX * 0.98) {
            const cstation = this.assignedCharger;
            if (cstation) {
              const occIdx = cstation.occupants.indexOf(this);
              if (occIdx >= 0) cstation.occupants.splice(occIdx, 1);

              if (cstation.queue.length > 0) {
                const nextRobot = cstation.queue.shift();
                cstation.occupants.push(nextRobot);
                nextRobot.state = "CHARGING";
                nextRobot.chargeCycles++;
              }
            }
            this.assignedCharger = null;
            this.state = "IDLE";
          }
          break;
      }
    }

    navigateToward(tx, ty, sim) {
      // Realism: Move actuator failure check (5% default, seeded RNG)
      if (sim && sim.realism && sim.realism.moveFailureEnabled && sim.rng.next() < (sim.realism.moveFailureRate || 0)) {
        this.battery -= CONFIG.BATTERY_DRAIN_IDLE * this.getDrainMultiplier(sim);
        if (sim.metrics) sim.metrics.moveFailures = (sim.metrics.moveFailures || 0) + 1;
        return;
      }

      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 1) return;

      let desiredVx = (dx / dist) * CONFIG.ROBOT_SPEED;
      let desiredVy = (dy / dist) * CONFIG.ROBOT_SPEED;

      // Obstacle avoidance vector
      let repulseX = 0;
      let repulseY = 0;
      for (const obs of sim.obstacles) {
        const ox = this.x - obs.x;
        const oy = this.y - obs.y;
        const odist = Math.hypot(ox, oy);
        const minDist = CONFIG.ROBOT_RADIUS + obs.r + 20;
        if (odist < minDist && odist > 0.01) {
          const force = (minDist - odist) / minDist;
          repulseX += (ox / odist) * force * 3.5;
          repulseY += (oy / odist) * force * 3.5;

          // Record collision if very close
          if (odist < CONFIG.ROBOT_RADIUS + obs.r) {
            sim.recordCollision(this, obs);
          }
        }
      }

      // Robot-to-robot peer avoidance
      for (const other of sim.robots) {
        if (other === this || other.state === "STRANDED") continue;
        const rx = this.x - other.x;
        const ry = this.y - other.y;
        const rdist = Math.hypot(rx, ry);
        const minPeerDist = CONFIG.ROBOT_RADIUS * 2 + 10;
        if (rdist < minPeerDist && rdist > 0.01) {
          const force = (minPeerDist - rdist) / minPeerDist;
          repulseX += (rx / rdist) * force * 2.0;
          repulseY += (ry / rdist) * force * 2.0;

          if (rdist < CONFIG.ROBOT_RADIUS * 2) {
            sim.recordCollision(this, other);
          }
        }
      }

      this.vx = desiredVx + repulseX;
      this.vy = desiredVy + repulseY;

      const currentSpeed = Math.hypot(this.vx, this.vy);
      if (currentSpeed > CONFIG.ROBOT_SPEED) {
        this.vx = (this.vx / currentSpeed) * CONFIG.ROBOT_SPEED;
        this.vy = (this.vy / currentSpeed) * CONFIG.ROBOT_SPEED;
      }

      this.x += this.vx;
      this.y += this.vy;

      // Keep within field boundary
      this.x = Math.max(CONFIG.ROBOT_RADIUS + 2, Math.min(CONFIG.FIELD_W - CONFIG.ROBOT_RADIUS - 2, this.x));
      this.y = Math.max(CONFIG.ROBOT_RADIUS + 2, Math.min(CONFIG.FIELD_H - CONFIG.ROBOT_RADIUS - 2, this.y));

      this.heading = Math.atan2(this.vy, this.vx);
      this.battery -= CONFIG.BATTERY_DRAIN_MOVE * this.getDrainMultiplier(sim);
    }
  }

  // ─── Simulation Engine ───────────────────────────────────────

  class SwarmSimulation {
    constructor(seed = 42, strategyName = "greedy", realism = null) {
      this.seed = seed;
      this.strategyName = strategyName;
      this.rng = new SeededRNG(seed);
      this.cycle = 0;
      this.collisionCooldown = new Map();

      // Realism settings (seeded RNG ensures complete reproducibility)
      this.realism = Object.assign({
        sensorNoiseEnabled: true,
        sensorNoiseRate: 0.08,        // 8% chance to miss detection (spec: 5-10%)
        messageLossEnabled: true,
        messageLossRate: 0.15,        // 15% packet drop rate
        batteryDrainEnabled: true,
        batteryDrainVariation: 0.15,  // +/-15% variation per robot
        moveFailureEnabled: true,
        moveFailureRate: 0.05         // 5% move failure chance
      }, realism || {});

      // Instantiate selected strategy
      this.strategy = null;
      if (strategyName === "greedy") {
        if (typeof window !== "undefined" && window.GreedyStrategy) {
          this.strategy = new window.GreedyStrategy();
        } else if (typeof require !== "undefined") {
          const G = require("./strategies/greedy");
          this.strategy = new G();
        }
      } else if (strategyName === "auction") {
        if (typeof window !== "undefined" && window.AuctionStrategy) {
          this.strategy = new window.AuctionStrategy();
        } else if (typeof require !== "undefined") {
          const A = require("./strategies/auction");
          this.strategy = new A();
        }
      } else if (strategyName === "zones") {
        if (typeof window !== "undefined" && window.ZoneStrategy) {
          this.strategy = new window.ZoneStrategy();
        } else if (typeof require !== "undefined") {
          const Z = require("./strategies/zones");
          this.strategy = new Z();
        }
      } else if (strategyName === "coordinated") {
        if (typeof window !== "undefined" && window.CoordinatedStrategy) {
          this.strategy = new window.CoordinatedStrategy();
        } else if (typeof require !== "undefined") {
          const C = require("./strategies/coordinated");
          this.strategy = new C();
        }
      }

      this.metrics = {
        harvested: 0,
        deposited: 0,
        lost: 0,
        strandings: 0,
        collisions: 0,
        totalWaitTicks: 0,
        totalQueueEvents: 0,
        moveFailures: 0,
        sensorDrops: 0
      };

      this.initWorld();
    }

    initWorld() {
      this.crops = [];
      this.robots = [];
      this.chargers = [];
      this.obstacles = [];

      // 1. Charging Stations (3 stations distributed across the field)
      const cPositions = [
        { x: CONFIG.FIELD_W * 0.20, y: CONFIG.FIELD_H * 0.80 },
        { x: CONFIG.FIELD_W * 0.50, y: CONFIG.FIELD_H * 0.16 },
        { x: CONFIG.FIELD_W * 0.80, y: CONFIG.FIELD_H * 0.80 }
      ];
      for (let i = 0; i < CONFIG.NUM_CHARGERS; i++) {
        this.chargers.push(new ChargingStation(i, cPositions[i].x, cPositions[i].y));
      }

      // 2. Swarm Robots (6 agents with spread out initial coordinates)
      const rPositions = [
        { x: CONFIG.FIELD_W * 0.15, y: CONFIG.FIELD_H * 0.25 },
        { x: CONFIG.FIELD_W * 0.48, y: CONFIG.FIELD_H * 0.25 },
        { x: CONFIG.FIELD_W * 0.82, y: CONFIG.FIELD_H * 0.30 },
        { x: CONFIG.FIELD_W * 0.20, y: CONFIG.FIELD_H * 0.65 },
        { x: CONFIG.FIELD_W * 0.52, y: CONFIG.FIELD_H * 0.65 },
        { x: CONFIG.FIELD_W * 0.78, y: CONFIG.FIELD_H * 0.65 }
      ];
      for (let i = 0; i < CONFIG.NUM_ROBOTS; i++) {
        const p = rPositions[i];
        const r = new Robot(i, p.x + this.rng.range(-15, 15), p.y + this.rng.range(-15, 15), CONFIG.ROBOT_COLOURS[i]);
        r.battery = CONFIG.BATTERY_MAX - this.rng.range(0, 10);
        r.drainOffset = (this.rng.next() * 2 - 1); // Deterministic per-robot variation [-1, 1]
        this.robots.push(r);
      }

      // 3. Initial Crops
      for (let i = 0; i < CONFIG.NUM_CROPS_INIT; i++) {
        const x = this.rng.range(30, CONFIG.FIELD_W - 30);
        const y = this.rng.range(30, CONFIG.FIELD_H - 30);
        const initialAge = this.rng.next() < 0.65
          ? CONFIG.CROP_GROW_TIME + this.rng.range(0, CONFIG.CROP_RIPE_TIME * 0.5)
          : this.rng.range(0, CONFIG.CROP_GROW_TIME * 0.8);
        this.crops.push(new Crop(x, y, initialAge));
      }

      // 4. Moving Obstacles
      for (let i = 0; i < CONFIG.NUM_OBSTACLES; i++) {
        const x = this.rng.range(50, CONFIG.FIELD_W - 50);
        const y = this.rng.range(50, CONFIG.FIELD_H - 50);
        const angle = this.rng.range(0, Math.PI * 2);
        const spd = this.rng.range(CONFIG.OBSTACLE_SPEED_MIN, CONFIG.OBSTACLE_SPEED_MAX);
        this.obstacles.push(new Obstacle(x, y, Math.cos(angle) * spd, Math.sin(angle) * spd));
      }
    }

    recordCollision(a, b) {
      const key = `${Math.min(a.id || 0, b.id || 0)}_${Math.max(a.id || 0, b.id || 0)}`;
      const lastTick = this.collisionCooldown.get(key) || -100;
      if (this.cycle - lastTick > 30) {
        this.metrics.collisions++;
        this.collisionCooldown.set(key, this.cycle);
      }
    }

    assignBestCharger(robot) {
      let best = this.chargers[0];
      let bestScore = Infinity;
      for (const cs of this.chargers) {
        const dist = Math.hypot(robot.x - cs.x, robot.y - cs.y);
        const load = cs.occupants.length + cs.queue.length;
        const score = dist + load * 90;
        if (score < bestScore) {
          bestScore = score;
          best = cs;
        }
      }
      return best;
    }

    findBestCropFor(robot) {
      let bestCrop = null;
      let lowestBid = Infinity;

      for (const crop of this.crops) {
        if (!crop.alive || crop.state !== "RIPE" || crop.assignedTo) continue;
        const dist = Math.hypot(robot.x - crop.x, robot.y - crop.y);
        // Only bid on crops within reasonable proximity
        const bid = dist - crop.urgency * 180;
        if (bid < lowestBid) {
          lowestBid = bid;
          bestCrop = crop;
        }
      }
      return bestCrop;
    }

    tick() {
      this.cycle++;

      // Update crops
      for (const crop of this.crops) {
        if (crop.alive) {
          crop.update();
          if (crop.state === "OVERRIPE" && !crop._counted) {
            crop._counted = true;
            this.metrics.lost++;
          }
        }
      }

      // Filter dead crops & respawn
      this.crops = this.crops.filter(c => c.alive);
      if (this.crops.length < CONFIG.CROP_MAX && this.rng.next() < CONFIG.CROP_RESPAWN_RATE) {
        const nx = this.rng.range(30, CONFIG.FIELD_W - 30);
        const ny = this.rng.range(30, CONFIG.FIELD_H - 30);
        this.crops.push(new Crop(nx, ny, 0));
      }

      // Update obstacles
      for (const obs of this.obstacles) {
        obs.update();
      }

      // Update robots
      for (const robot of this.robots) {
        robot.update(this);
      }
    }
  }

  // ─── UI & Renderer Controller ────────────────────────────────

  class SwarmApp {
    constructor() {
      this.canvas = document.getElementById("simCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.container = document.getElementById("canvasContainer");

      this.selectedRobotId = 0; // Default R1 selected
      this.isRunning = true;
      this.speed = 1;
      this.seed = 42;
      this.strategyName = "greedy";

      const strategySelect = document.getElementById("strategySelect");
      if (strategySelect) {
        this.strategyName = strategySelect.value || "greedy";
      }

      this.realism = {
        sensorNoiseEnabled: true,
        sensorNoiseRate: 0.08,
        messageLossEnabled: true,
        messageLossRate: 0.15,
        batteryDrainEnabled: true,
        batteryDrainVariation: 0.15,
        moveFailureEnabled: true,
        moveFailureRate: 0.05
      };

      this.sim = new SwarmSimulation(this.seed, this.strategyName, this.realism);
      this.chaos = (typeof window !== "undefined" && window.ChaosDirector) ? new window.ChaosDirector() : null;
      this.isDemoRunning = false;

      this.bindDOM();
      this.setupCanvasDPI();
      this.renderRobotPills();

      window.addEventListener("resize", () => this.setupCanvasDPI());

      // Start main animation loop
      this.lastFrameTime = performance.now();
      requestAnimationFrame(time => this.loop(time));
    }

    bindDOM() {
      const btnPlay = document.getElementById("btnPlay");
      const btnPause = document.getElementById("btnPause");
      const btnStep = document.getElementById("btnStep");
      const btnReset = document.getElementById("btnReset");
      const speedSlider = document.getElementById("speedSlider");
      const speedValue = document.getElementById("speedValue");
      const seedInput = document.getElementById("seedInput");
      const strategySelect = document.getElementById("strategySelect");

      if (strategySelect) {
        strategySelect.addEventListener("change", (e) => {
          this.strategyName = e.target.value;
          this.reset();
        });
      }

      btnPlay.addEventListener("click", () => {
        this.isRunning = true;
        btnPlay.classList.add("primary");
        btnPause.classList.remove("primary");
      });

      btnPause.addEventListener("click", () => {
        this.isRunning = false;
        btnPause.classList.add("primary");
        btnPlay.classList.remove("primary");
      });

      btnStep.addEventListener("click", () => {
        this.isRunning = false;
        btnPause.classList.add("primary");
        btnPlay.classList.remove("primary");
        this.sim.tick();
        this.draw();
        this.updateMetricsDOM();
      });

      speedSlider.addEventListener("input", (e) => {
        this.speed = parseInt(e.target.value, 10);
        speedValue.textContent = `${this.speed}x`;
      });

      seedInput.addEventListener("change", (e) => {
        const val = parseInt(e.target.value, 10);
        if (!isNaN(val) && val > 0) {
          this.seed = val;
          this.reset();
        }
      });

      btnReset.addEventListener("click", () => this.reset());

      // Realism Module Controls
      const toggleSensorNoise = document.getElementById("toggleSensorNoise");
      const sliderSensorNoise = document.getElementById("sliderSensorNoise");
      const valSensorNoise = document.getElementById("valSensorNoise");

      const toggleMsgLoss = document.getElementById("toggleMsgLoss");
      const sliderMsgLoss = document.getElementById("sliderMsgLoss");
      const valMsgLoss = document.getElementById("valMsgLoss");

      const toggleDrainVariation = document.getElementById("toggleDrainVariation");
      const sliderDrainVariation = document.getElementById("sliderDrainVariation");
      const valDrainVariation = document.getElementById("valDrainVariation");

      const toggleMoveFailure = document.getElementById("toggleMoveFailure");
      const sliderMoveFailure = document.getElementById("sliderMoveFailure");
      const valMoveFailure = document.getElementById("valMoveFailure");

      if (toggleSensorNoise && sliderSensorNoise && valSensorNoise) {
        const updateSensorNoise = () => {
          this.realism.sensorNoiseEnabled = toggleSensorNoise.checked;
          this.realism.sensorNoiseRate = parseFloat(sliderSensorNoise.value) / 100;
          valSensorNoise.textContent = toggleSensorNoise.checked ? `${sliderSensorNoise.value}%` : "OFF";
          valSensorNoise.style.color = toggleSensorNoise.checked ? "var(--accent-amber)" : "var(--text-muted)";
          if (this.sim) this.sim.realism = this.realism;
        };
        toggleSensorNoise.addEventListener("change", updateSensorNoise);
        sliderSensorNoise.addEventListener("input", updateSensorNoise);
      }

      if (toggleMsgLoss && sliderMsgLoss && valMsgLoss) {
        const updateMsgLoss = () => {
          this.realism.messageLossEnabled = toggleMsgLoss.checked;
          this.realism.messageLossRate = parseFloat(sliderMsgLoss.value) / 100;
          valMsgLoss.textContent = toggleMsgLoss.checked ? `${sliderMsgLoss.value}%` : "OFF";
          valMsgLoss.style.color = toggleMsgLoss.checked ? "var(--accent-amber)" : "var(--text-muted)";
          if (this.sim) this.sim.realism = this.realism;
        };
        toggleMsgLoss.addEventListener("change", updateMsgLoss);
        sliderMsgLoss.addEventListener("input", updateMsgLoss);
      }

      if (toggleDrainVariation && sliderDrainVariation && valDrainVariation) {
        const updateDrainVariation = () => {
          this.realism.batteryDrainEnabled = toggleDrainVariation.checked;
          this.realism.batteryDrainVariation = parseFloat(sliderDrainVariation.value) / 100;
          valDrainVariation.textContent = toggleDrainVariation.checked ? `±${sliderDrainVariation.value}%` : "OFF";
          valDrainVariation.style.color = toggleDrainVariation.checked ? "var(--accent-amber)" : "var(--text-muted)";
          if (this.sim) this.sim.realism = this.realism;
          this.updateSelectedTelemetry();
        };
        toggleDrainVariation.addEventListener("change", updateDrainVariation);
        sliderDrainVariation.addEventListener("input", updateDrainVariation);
      }

      if (toggleMoveFailure && sliderMoveFailure && valMoveFailure) {
        const updateMoveFailure = () => {
          this.realism.moveFailureEnabled = toggleMoveFailure.checked;
          this.realism.moveFailureRate = parseFloat(sliderMoveFailure.value) / 100;
          valMoveFailure.textContent = toggleMoveFailure.checked ? `${sliderMoveFailure.value}%` : "OFF";
          valMoveFailure.style.color = toggleMoveFailure.checked ? "var(--accent-amber)" : "var(--text-muted)";
          if (this.sim) this.sim.realism = this.realism;
        };
        toggleMoveFailure.addEventListener("change", updateMoveFailure);
        sliderMoveFailure.addEventListener("input", updateMoveFailure);
      }

      // Demo Mode Button
      const btnDemoMode = document.getElementById("btnDemoMode");
      if (btnDemoMode) {
        btnDemoMode.addEventListener("click", () => this.runDemoMode());
      }

      // Chaos Director Controls
      const btnConvertScenario = document.getElementById("btnConvertScenario");
      const scenarioTextInput = document.getElementById("scenarioTextInput");
      const chaosActivePill = document.getElementById("chaosActivePill");

      if (btnConvertScenario && scenarioTextInput) {
        btnConvertScenario.addEventListener("click", () => {
          const text = scenarioTextInput.value.trim();
          if (text && this.chaos) {
            const evts = this.chaos.loadScenario(text);
            if (chaosActivePill) {
              chaosActivePill.textContent = `Applied (${evts.length} evts)`;
              chaosActivePill.style.background = "rgba(56, 189, 248, 0.25)";
              chaosActivePill.style.color = "#38bdf8";
            }
          }
        });
      }

      document.querySelectorAll(".preset-btn[data-preset]").forEach(btn => {
        btn.addEventListener("click", () => {
          const pKey = btn.getAttribute("data-preset");
          if (this.chaos) {
            const evts = this.chaos.loadScenario(pKey);
            if (chaosActivePill) {
              chaosActivePill.textContent = `Preset: ${pKey} (${evts.length} evts)`;
              chaosActivePill.style.background = "rgba(251, 191, 36, 0.25)";
              chaosActivePill.style.color = "#fbbf24";
            }
          }
        });
      });

      // Incident Report Generation
      const btnGenerateReport = document.getElementById("btnGenerateReport");
      const incidentReportModal = document.getElementById("incidentReportModal");
      const btnCloseIncidentModal = document.getElementById("btnCloseIncidentModal");

      if (btnGenerateReport) {
        btnGenerateReport.addEventListener("click", () => {
          if (!window.ChaosDirectorModule) return;
          const metrics = { ...this.sim.metrics, cycles: this.sim.cycle };
          const eventLog = this.chaos ? this.chaos.eventLog : [];
          const prompts = window.ChaosDirectorModule.PROMPTS.incidentReport(metrics, eventLog, this.strategyName);
          const report = window.ChaosDirectorModule.generateOfflineIncidentReport(metrics, eventLog, this.strategyName);

          const promptDisplay = document.getElementById("promptTextDisplay");
          if (promptDisplay) promptDisplay.textContent = `SYSTEM:\n${prompts.system}\n\nUSER PROMPT:\n${prompts.user}`;

          const reportDisplay = document.getElementById("reportContentDisplay");
          if (reportDisplay) reportDisplay.textContent = report;

          if (incidentReportModal) incidentReportModal.style.display = "flex";
        });
      }

      if (btnCloseIncidentModal && incidentReportModal) {
        btnCloseIncidentModal.addEventListener("click", () => {
          incidentReportModal.style.display = "none";
        });
      }

      // Results Modal Close
      const demoResultsModal = document.getElementById("demoResultsModal");
      const btnCloseResultsModal = document.getElementById("btnCloseResultsModal");
      if (btnCloseResultsModal && demoResultsModal) {
        btnCloseResultsModal.addEventListener("click", () => {
          demoResultsModal.style.display = "none";
        });
      }

      // Keyboard Shortcuts
      window.addEventListener("keydown", (e) => {
        if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
        if (e.code === "Space") {
          e.preventDefault();
          this.isRunning = !this.isRunning;
          if (this.isRunning) {
            btnPlay.classList.add("primary");
            btnPause.classList.remove("primary");
          } else {
            btnPause.classList.add("primary");
            btnPlay.classList.remove("primary");
          }
        } else if (e.code === "KeyS") {
          this.isRunning = false;
          btnPause.classList.add("primary");
          btnPlay.classList.remove("primary");
          this.sim.tick();
          this.draw();
          this.updateMetricsDOM();
        } else if (e.code === "KeyR") {
          this.reset();
        } else if (e.code === "KeyD") {
          this.runDemoMode();
        }
      });

      // Canvas Click: Select robot or deselect
      this.canvas.addEventListener("click", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = CONFIG.FIELD_W / rect.width;
        const scaleY = CONFIG.FIELD_H / rect.height;
        const clickX = (e.clientX - rect.left) * scaleX;
        const clickY = (e.clientY - rect.top) * scaleY;

        let found = null;
        for (const r of this.sim.robots) {
          if (Math.hypot(clickX - r.x, clickY - r.y) < CONFIG.ROBOT_RADIUS + 12) {
            found = r.id;
            break;
          }
        }

        this.selectedRobotId = found;
        this.renderRobotPills();
        this.updateSelectedTelemetry();
      });
    }

    reset() {
      this.sim = new SwarmSimulation(this.seed, this.strategyName, this.realism);
      this.chaos = (typeof window !== "undefined" && window.ChaosDirector) ? new window.ChaosDirector() : null;
      this.isDemoRunning = false;
      this.updateMetricsDOM();
      this.updateSelectedTelemetry();
    }

    async runDemoMode() {
      if (this.isDemoRunning) return;
      this.isDemoRunning = true;
      this.isRunning = false;

      const toast = document.getElementById("demoToastBanner");
      const resultsModal = document.getElementById("demoResultsModal");
      const showToast = (msg) => {
        if (toast) {
          toast.textContent = msg;
          toast.style.display = "block";
        }
      };

      const runTicksAsync = async (count, tickDelay = 14) => {
        for (let i = 0; i < count; i++) {
          this.sim.tick();
          if (this.chaos) this.chaos.tick(this.sim);
          if (i % 2 === 0) {
            this.draw();
            this.updateMetricsDOM();
            await new Promise(r => setTimeout(r, tickDelay));
          }
        }
      };

      try {
        // Phase 1: Greedy struggles / strands
        showToast("🎬 Phase 1/4: Greedy Baseline (Seed 42) — Watch rover battery exhaustion & stranding...");
        this.strategyName = "greedy";
        const stratSelect = document.getElementById("strategySelect");
        if (stratSelect) stratSelect.value = "greedy";
        this.seed = 42;
        this.reset();
        await runTicksAsync(220, 12);

        // Phase 2: Coordinated on identical seed
        showToast("🎬 Phase 2/4: Coordinated Swarm (Same Seed 42) — Decentralized claims & safe-return guarantee 0 strandings!");
        this.strategyName = "coordinated";
        if (stratSelect) stratSelect.value = "coordinated";
        this.reset();
        await runTicksAsync(200, 12);

        // Phase 3: Obstacle surge
        showToast("🎬 Phase 3/4: Obstacle Surge! — Rovers use predictive repulsive potential fields to weave through hazards!");
        if (this.chaos) {
          this.chaos.loadScenario([
            { type: "obstacle_surge", time: this.sim.cycle, params: { count: 6, speedMultiplier: 2.2, durationTicks: 400 } }
          ]);
        }
        await runTicksAsync(180, 12);

        // Phase 4: Kill robot R2
        showToast("🎬 Phase 4/4: Rover R2 Motor Failure! — Peers detect failure and salvage abandoned crops!");
        if (this.sim.robots[1]) {
          this.sim.robots[1].state = "STRANDED";
          this.sim.robots[1].battery = 0;
        }
        await runTicksAsync(180, 12);

        // Phase 5: Final results screen
        if (toast) toast.style.display = "none";
        if (resultsModal) resultsModal.style.display = "flex";
      } catch (err) {
        console.error("Demo Mode error:", err);
      } finally {
        this.isDemoRunning = false;
        this.isRunning = false;
      }
    }

    setupCanvasDPI() {
      const rect = this.container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      this.canvas.width = rect.width * dpr;
      this.canvas.height = rect.height * dpr;

      this.ctx.resetTransform?.();
      this.ctx.scale((rect.width / CONFIG.FIELD_W) * dpr, (rect.height / CONFIG.FIELD_H) * dpr);
    }

    renderRobotPills() {
      const container = document.getElementById("robotPills");
      container.innerHTML = "";

      CONFIG.ROBOT_COLOURS.forEach((c, idx) => {
        const pill = document.createElement("div");
        pill.className = `robot-pill ${this.selectedRobotId === idx ? "selected" : ""}`;
        pill.style.setProperty("--accent-color", c.hex);
        pill.textContent = `R${idx + 1}`;
        pill.title = `${c.name} (R${idx + 1})`;

        pill.addEventListener("click", () => {
          this.selectedRobotId = this.selectedRobotId === idx ? null : idx;
          this.renderRobotPills();
          this.updateSelectedTelemetry();
        });

        container.appendChild(pill);
      });
    }

    updateSelectedTelemetry() {
      const elId = document.getElementById("selId");
      const elState = document.getElementById("selState");
      const elBattery = document.getElementById("selBattery");
      const elCargo = document.getElementById("selCargo");
      const elHarvested = document.getElementById("selHarvested");
      const elCharges = document.getElementById("selCharges");

      if (this.selectedRobotId === null || this.selectedRobotId === undefined) {
        elId.textContent = "None (Click robot)";
        elState.textContent = "—";
        elBattery.textContent = "—";
        elCargo.textContent = "—";
        elHarvested.textContent = "—";
        elCharges.textContent = "—";
        return;
      }

      const r = this.sim.robots[this.selectedRobotId];
      if (!r) return;

      elId.innerHTML = `<span style="color: ${r.color.hex}; font-weight: bold;">R${r.id + 1} (${r.color.name})</span>`;
      elState.textContent = r.state;
      const drainMult = r.getDrainMultiplier(this.sim);
      const diff = Math.round((drainMult - 1.0) * 100);
      const diffBadge = diff !== 0
        ? ` <span style="font-size: 10px; color: ${diff > 0 ? '#f87171' : '#34d399'};">(${diff > 0 ? '+' : ''}${diff}% drain)</span>`
        : '';
      elBattery.innerHTML = `<span style="color: ${r.battery > 40 ? '#34d399' : (r.battery > 20 ? '#fbbf24' : '#f87171')};">${r.battery.toFixed(1)}%</span>${diffBadge}`;
      elCargo.textContent = `${r.carrying} / ${CONFIG.CARRY_CAPACITY}`;
      elHarvested.textContent = r.totalHarvested;
      elCharges.textContent = `${r.chargeCycles} cycles`;
    }

    updateMetricsDOM() {
      const m = this.sim.metrics;

      // 1. Harvested Total
      document.getElementById("valHarvested").textContent = m.harvested;
      document.getElementById("subHarvested").textContent = `${m.deposited} stored • ${m.lost} lost`;

      // 2. Strandings
      document.getElementById("valStrandings").textContent = m.strandings;
      const strandPct = ((m.strandings / CONFIG.NUM_ROBOTS) * 100).toFixed(0);
      document.getElementById("subStrandings").textContent = `${strandPct}% of swarm lost`;

      // 3. Collisions
      document.getElementById("valCollisions").textContent = m.collisions;
      document.getElementById("subCollisions").textContent = "Obstacle + peer events";

      // 4. Avg Charger Wait
      const avgTicks = m.totalQueueEvents > 0 ? (m.totalWaitTicks / m.totalQueueEvents) : 0;
      const avgSeconds = (avgTicks / CONFIG.FPS).toFixed(1);
      document.getElementById("valChargerWait").innerHTML = `${avgSeconds}<span style="font-size: 16px;">s</span>`;
      document.getElementById("subChargerWait").textContent = `${m.totalQueueEvents} queue events total`;

      // 5. Realism Disturbances Telemetry
      const elFailures = document.getElementById("realismFailuresCount");
      if (elFailures) elFailures.textContent = m.moveFailures || 0;
      const elDrops = document.getElementById("realismDropsCount");
      if (elDrops) elDrops.textContent = m.sensorDrops || 0;

      // Cycle Counter
      document.getElementById("txtCycle").textContent = `Cycle: #${this.sim.cycle}`;

      this.updateSelectedTelemetry();
    }

    loop(time) {
      if (this.isRunning) {
        for (let i = 0; i < this.speed; i++) {
          this.sim.tick();
          if (this.chaos) this.chaos.tick(this.sim);
        }
        this.updateMetricsDOM();
      }

      this.draw();
      requestAnimationFrame(t => this.loop(t));
    }

    // ─── Canvas Drawing Pipeline ───────────────────────────────

    draw() {
      const ctx = this.ctx;
      const W = CONFIG.FIELD_W;
      const H = CONFIG.FIELD_H;

      // 1. Base Agricultural Field & Mowed Lawn Swaths
      ctx.fillStyle = "#1c2a1c";
      ctx.fillRect(0, 0, W, H);

      const stripeW = CONFIG.CELL_SIZE * 2;
      for (let x = 0; x < W; x += stripeW) {
        ctx.fillStyle = (Math.floor(x / stripeW) % 2 === 0) ? "#223322" : "#1e2e1e";
        ctx.fillRect(x, 0, Math.min(stripeW, W - x), H);
      }

      // 2. Plot Lines / Grid
      ctx.strokeStyle = "rgba(45, 68, 45, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= W; gx += CONFIG.CELL_SIZE) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
      }
      for (let gy = 0; gy <= H; gy += CONFIG.CELL_SIZE) {
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
      }
      ctx.stroke();

      // 3. Dhanya Kosh Grain Depot
      const dep = CONFIG.DEPOT;
      ctx.fillStyle = "#2d3a24";
      ctx.fillRect(dep.x, dep.y, dep.w, dep.h);
      ctx.strokeStyle = "#c59b27";
      ctx.lineWidth = 2;
      ctx.strokeRect(dep.x, dep.y, dep.w, dep.h);

      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 11px monospace";
      ctx.textAlign = "center";
      ctx.fillText("DHANYA", dep.x + dep.w / 2, dep.y + 24);
      ctx.fillStyle = "#94a3b8";
      ctx.fillText("KOSH", dep.x + dep.w / 2, dep.y + 40);

      // 4. Charging Stations
      for (const cs of this.sim.chargers) {
        ctx.beginPath();
        ctx.arc(cs.x, cs.y, CONFIG.CHARGER_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = cs.isFull ? "#fbbf24" : "#38bdf8";
        ctx.stroke();

        // Bolt icon
        ctx.fillStyle = cs.isFull ? "#fbbf24" : "#38bdf8";
        ctx.beginPath();
        ctx.moveTo(cs.x + 1, cs.y - 7);
        ctx.lineTo(cs.x - 5, cs.y + 1);
        ctx.lineTo(cs.x - 1, cs.y + 1);
        ctx.lineTo(cs.x - 2, cs.y + 7);
        ctx.lineTo(cs.x + 5, cs.y - 1);
        ctx.lineTo(cs.x + 1, cs.y - 1);
        ctx.closePath();
        ctx.fill();

        // Station label & occupancy dots
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = "#e2e8f0";
        ctx.fillText(`C${cs.id + 1}`, cs.x, cs.y + CONFIG.CHARGER_RADIUS + 12);

        // Queue badge if waiting
        if (cs.queue.length > 0) {
          ctx.fillStyle = "#ef4444";
          ctx.beginPath();
          ctx.arc(cs.x + CONFIG.CHARGER_RADIUS - 2, cs.y - CONFIG.CHARGER_RADIUS + 2, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 9px monospace";
          ctx.fillText(`+${cs.queue.length}`, cs.x + CONFIG.CHARGER_RADIUS - 2, cs.y - CONFIG.CHARGER_RADIUS + 5);
        }
      }

      // 5. Crops (Green when ripe)
      for (const crop of this.sim.crops) {
        if (!crop.alive) continue;

        ctx.beginPath();
        const r = CONFIG.CROP_RADIUS;
        ctx.arc(crop.x, crop.y, r, 0, Math.PI * 2);

        if (crop.state === "RIPE") {
          // Vibrant green when ripe!
          ctx.fillStyle = "#22c55e";
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = "#86efac";
          ctx.stroke();

          // High urgency pulse ring for almost-overripe crops
          if (crop.urgency > 0.6) {
            const pulseR = r + 3 + Math.sin(crop.pulsePhase) * 2;
            ctx.beginPath();
            ctx.arc(crop.x, crop.y, pulseR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(248, 113, 113, ${0.4 + crop.urgency * 0.5})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        } else if (crop.state === "GROWING") {
          // Young shoot seedling
          ctx.fillStyle = "#4d7c0f";
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = "#65a30d";
          ctx.stroke();
        } else {
          // Expiring / overripe
          ctx.fillStyle = "#ea580c";
          ctx.fill();
        }
      }

      // 6. Moving Obstacles (Hazards)
      for (const obs of this.sim.obstacles) {
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
        ctx.fillStyle = "#450a0a";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ef4444";
        ctx.stroke();

        // Inner hazard core
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#f87171";
        ctx.fill();

        // Velocity vector notch
        const spd = Math.hypot(obs.vx, obs.vy);
        if (spd > 0.05) {
          ctx.beginPath();
          ctx.moveTo(obs.x, obs.y);
          ctx.lineTo(obs.x + (obs.vx / spd) * (obs.r + 6), obs.y + (obs.vy / spd) * (obs.r + 6));
          ctx.strokeStyle = "#fca5a5";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // 7. Selected Robot Sensing Radius Outline
      if (this.selectedRobotId !== null && this.sim.robots[this.selectedRobotId]) {
        const sel = this.sim.robots[this.selectedRobotId];

        // Sensing radius translucent disk & crisp outline
        ctx.beginPath();
        ctx.arc(sel.x, sel.y, CONFIG.ROBOT_SENSE_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Target guidance vector line
        if (sel.target && sel.target.alive) {
          ctx.beginPath();
          ctx.moveTo(sel.x, sel.y);
          ctx.lineTo(sel.target.x, sel.target.y);
          ctx.strokeStyle = sel.color.hex;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Selection beacon ring around chassis
        ctx.beginPath();
        ctx.arc(sel.x, sel.y, CONFIG.ROBOT_RADIUS + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 8. Swarm Robots (Colored + Battery bar above each)
      for (const robot of this.sim.robots) {
        const rx = robot.x;
        const ry = robot.y;

        // Robot Chassis
        ctx.beginPath();
        ctx.arc(rx, ry, CONFIG.ROBOT_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = robot.state === "STRANDED" ? "#334155" : "#1e293b";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = robot.state === "STRANDED" ? "#94a3b8" : robot.color.hex;
        ctx.stroke();

        // Inner chassis color core
        ctx.beginPath();
        ctx.arc(rx, ry, CONFIG.ROBOT_RADIUS - 4, 0, Math.PI * 2);
        ctx.fillStyle = robot.color.hex;
        ctx.fill();

        // Heading directional nose pointer
        const noseX = rx + Math.cos(robot.heading) * (CONFIG.ROBOT_RADIUS + 3);
        const noseY = ry + Math.sin(robot.heading) * (CONFIG.ROBOT_RADIUS + 3);
        ctx.beginPath();
        ctx.arc(noseX, noseY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();

        // ── Battery Bar Above Robot (Required by prompt) ──────
        const barW = 28;
        const barH = 4.5;
        const barX = rx - barW / 2;
        const barY = ry - CONFIG.ROBOT_RADIUS - 9;

        // Background / Border
        ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
        ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
        ctx.lineWidth = 1;
        ctx.strokeRect(barX - 1, barY - 1, barW + 2, barH + 2);

        // Battery Fill
        const batPct = Math.max(0, Math.min(1, robot.battery / CONFIG.BATTERY_MAX));
        let batColor = "#34d399"; // Green
        if (batPct < 0.25) batColor = "#ef4444"; // Red critical
        else if (batPct < 0.50) batColor = "#fbbf24"; // Amber warning

        ctx.fillStyle = batColor;
        ctx.fillRect(barX, barY, barW * batPct, barH);

        // Cargo payload badge
        if (robot.carrying > 0) {
          const badgeX = rx + CONFIG.ROBOT_RADIUS - 2;
          const badgeY = ry - CONFIG.ROBOT_RADIUS + 2;
          ctx.beginPath();
          ctx.arc(badgeX, badgeY, 6, 0, Math.PI * 2);
          ctx.fillStyle = "#eab308";
          ctx.fill();
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = "#000000";
          ctx.font = "bold 8px monospace";
          ctx.textAlign = "center";
          ctx.fillText(robot.carrying, badgeX, badgeY + 3);
        }

        // Rover ID Pill below robot
        ctx.font = "bold 10px monospace";
        ctx.textAlign = "center";
        const idText = `R${robot.id + 1}`;
        const idY = ry + CONFIG.ROBOT_RADIUS + 12;

        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(rx - 11, idY - 9, 22, 12);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
        ctx.lineWidth = 1;
        ctx.strokeRect(rx - 11, idY - 9, 22, 12);

        ctx.fillStyle = robot.state === "STRANDED" ? "#f87171" : "#f8fafc";
        ctx.fillText(idText, rx, idY);
      }

      // 9. Field Perimeter Border
      ctx.strokeStyle = "#3f5b45";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, W, H);
    }
  }

  // ─── Export to Environment (Browser & Node.js) ───────────────
  if (typeof window !== "undefined") {
    window.SwarmSimulation = SwarmSimulation;
    window.CONFIG = CONFIG;
    window.SeededRNG = SeededRNG;
    window.Robot = Robot;
    window.Crop = Crop;
    window.ChargingStation = ChargingStation;
    window.Obstacle = Obstacle;
    window.SwarmApp = SwarmApp;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      SwarmSimulation,
      CONFIG,
      SeededRNG,
      Robot,
      Crop,
      ChargingStation,
      Obstacle,
      SwarmApp
    };
  }

  // ─── Initialize on DOM Ready (if canvas present) ──────────────
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("DOMContentLoaded", () => {
      if (typeof document !== "undefined" && document.getElementById("simCanvas")) {
        window.app = new SwarmApp();
      }
    });
  }
})();
