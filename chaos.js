/**
 * chaos.js — Kshetra Mitra Chaos Director
 *
 * Feature 2: Directed Field Disruptions & Swarm Stress-Testing
 *
 * Schema:
 *   Array<{
 *     type: "obstacle_surge" | "robot_failure" | "charger_outage" | "comms_drop" | "slowdown",
 *     time: number,        // simulation cycle/tick when event triggers
 *     params: Object       // event-specific parameters
 *   }>
 *
 * Integrates:
 *   - Resilient Event Validator (sanitizes, fixes, or drops invalid events so sim never breaks)
 *   - 5 Offline Preset Scenarios
 *   - Real-time simulation disruption engine with active duration tracking
 *   - LLM Scenario Conversion Prompt + Offline NLP parser fallback
 *   - Post-Run Incident Report Generator Prompt + Offline tactical report engine
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ChaosDirectorModule = factory();
    root.ChaosDirector = root.ChaosDirectorModule.ChaosDirector;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ═══════════════════════════════════════════════════════════════
  // Event Schema Definition & Validation
  // ═══════════════════════════════════════════════════════════════

  const VALID_EVENT_TYPES = [
    "obstacle_surge",
    "robot_failure",
    "charger_outage",
    "comms_drop",
    "slowdown"
  ];

  /**
   * Validate and sanitize a chaos event object.
   * Never throws — returns sanitized event or null if unrecoverable.
   */
  function validateAndSanitizeEvent(raw, index = 0) {
    if (!raw || typeof raw !== "object") return null;

    // 1. Type validation
    let type = String(raw.type || "").trim().toLowerCase();
    // Normalize aliases
    if (type === "surge" || type === "obstacles" || type === "stampede") type = "obstacle_surge";
    if (type === "failure" || type === "kill" || type === "breakdown" || type === "rover_failure") type = "robot_failure";
    if (type === "blackout" || type === "charger" || type === "power_cut") type = "charger_outage";
    if (type === "comms" || type === "jamming" || type === "packet_loss") type = "comms_drop";
    if (type === "mud" || type === "rain" || type === "drag") type = "slowdown";

    if (!VALID_EVENT_TYPES.includes(type)) return null;

    // 2. Trigger time (tick) validation
    let time = parseInt(raw.time !== undefined ? raw.time : raw.tick, 10);
    if (isNaN(time) || time < 0) time = 50 + index * 100;

    const rawParams = raw.params || {};
    const sanitizedParams = {};

    switch (type) {
      case "obstacle_surge":
        sanitizedParams.count = Math.max(1, Math.min(15, parseInt(rawParams.count, 10) || 5));
        sanitizedParams.speedMultiplier = Math.max(1.1, Math.min(3.5, parseFloat(rawParams.speedMultiplier) || 1.8));
        sanitizedParams.durationTicks = Math.max(50, Math.min(2000, parseInt(rawParams.durationTicks, 10) || 350));
        break;

      case "robot_failure":
        sanitizedParams.robotId = Math.max(0, Math.min(5, parseInt(rawParams.robotId !== undefined ? rawParams.robotId : rawParams.id, 10) || 0));
        sanitizedParams.durationTicks = rawParams.durationTicks === "permanent" || rawParams.durationTicks === null
          ? 999999
          : Math.max(50, Math.min(5000, parseInt(rawParams.durationTicks, 10) || 450));
        break;

      case "charger_outage":
        sanitizedParams.stationId = Math.max(0, Math.min(2, parseInt(rawParams.stationId !== undefined ? rawParams.stationId : rawParams.id, 10) || 0));
        sanitizedParams.durationTicks = Math.max(50, Math.min(3000, parseInt(rawParams.durationTicks, 10) || 400));
        break;

      case "comms_drop":
        sanitizedParams.dropRate = Math.max(0.1, Math.min(1.0, parseFloat(rawParams.dropRate) || 0.85));
        sanitizedParams.durationTicks = Math.max(50, Math.min(3000, parseInt(rawParams.durationTicks, 10) || 350));
        break;

      case "slowdown":
        sanitizedParams.speedPenalty = Math.max(0.1, Math.min(0.85, parseFloat(rawParams.speedPenalty) || 0.45));
        sanitizedParams.durationTicks = Math.max(50, Math.min(3000, parseInt(rawParams.durationTicks, 10) || 300));
        break;
    }

    return {
      type,
      time,
      params: sanitizedParams,
      id: `evt_${type}_t${time}_${Math.floor(Math.random() * 1000)}`
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // 5 Offline Scenario Presets
  // ═══════════════════════════════════════════════════════════════

  const PRESETS = Object.freeze({
    monsoon: {
      name: "Monsoon Inundation",
      description: "Charger 1 floods and goes offline; heavy rain slows rovers and causes RF packet loss.",
      events: [
        { type: "charger_outage", time: 100, params: { stationId: 1, durationTicks: 500 } },
        { type: "slowdown", time: 130, params: { speedPenalty: 0.45, durationTicks: 450 } },
        { type: "comms_drop", time: 160, params: { dropRate: 0.75, durationTicks: 350 } }
      ]
    },
    pest_surge: {
      name: "Wild Boar Stampede",
      description: "A sudden influx of fast-moving obstacles sweeps across the agricultural field.",
      events: [
        { type: "obstacle_surge", time: 120, params: { count: 6, speedMultiplier: 2.2, durationTicks: 450 } }
      ]
    },
    comms_jam: {
      name: "Solar Storm Blackout",
      description: "Severe electromagnetic disturbance drops 90% of inter-rover RF communications.",
      events: [
        { type: "comms_drop", time: 90, params: { dropRate: 0.90, durationTicks: 550 } }
      ]
    },
    motor_burnout: {
      name: "Rover R2 Motor Burnout",
      description: "Rover R2 suffers a permanent motor blowout. Swarm must adapt and salvage its assigned crops.",
      events: [
        { type: "robot_failure", time: 140, params: { robotId: 1, durationTicks: 999999 } }
      ]
    },
    compound_stress: {
      name: "Total Compound Disaster",
      description: "Cascade of comms blackout, charger failure, obstacle stampede, and rover stranding.",
      events: [
        { type: "comms_drop", time: 80, params: { dropRate: 0.80, durationTicks: 400 } },
        { type: "charger_outage", time: 150, params: { stationId: 0, durationTicks: 400 } },
        { type: "obstacle_surge", time: 220, params: { count: 5, speedMultiplier: 1.8, durationTicks: 350 } },
        { type: "robot_failure", time: 290, params: { robotId: 3, durationTicks: 450 } }
      ]
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // LLM Prompts & Offline Handlers
  // ═══════════════════════════════════════════════════════════════

  const PROMPTS = {
    /**
     * Prompt for converting a free-form natural language scenario to JSON events.
     */
    scenarioParser(scenarioText) {
      return {
        system: `You are the Chaos Director AI for "Kshetra Mitra", an autonomous swarm agricultural robotics simulator.
Your job is to convert user natural-language hazard scenarios into a strict JSON array of event objects.
Only output valid JSON with no markdown wrapping or additional text.

SCHEMA:
Array of events with:
- type: "obstacle_surge" | "robot_failure" | "charger_outage" | "comms_drop" | "slowdown"
- time: integer simulation cycle (typically between 50 and 800)
- params:
  * For obstacle_surge: { count: 1-10, speedMultiplier: 1.2-2.8, durationTicks: 100-600 }
  * For robot_failure: { robotId: 0-5, durationTicks: 100-1000 or "permanent" }
  * For charger_outage: { stationId: 0-2, durationTicks: 100-800 }
  * For comms_drop: { dropRate: 0.1-0.95, durationTicks: 100-600 }
  * For slowdown: { speedPenalty: 0.2-0.7, durationTicks: 100-600 }`,
        user: `Convert the following field disaster scenario into a valid JSON event sequence:\n"${scenarioText}"`
      };
    },

    /**
     * Prompt for generating a tactical post-run incident report.
     */
    incidentReport(metrics, eventLog, strategyName) {
      return {
        system: `You are an elite autonomous systems flight-director reviewing a multi-agent agricultural swarm mission.
Analyze the provided mission telemetry, strategy deployed, and disaster event log.
Generate a concise, crisp 3-section After-Action Incident Report in GitHub-style Markdown:
1. Executive Incident Summary (What occurred and when)
2. Swarm Adaptive Response (How the swarm decentralized strategy responded to failures/outages)
3. Yield & Efficiency Impact (Crops harvested vs spoiled, strandings avoided, efficiency verdict).`,
        user: `MISSION METRICS:
Strategy Deployed: ${strategyName}
Cycles Run: ${metrics.cycles || 0}
Total Harvested: ${metrics.harvested || 0}
Dhanya Kosh Deposited: ${metrics.deposited || 0}
Crop Spoilage: ${metrics.lost || 0}
Swarm Strandings: ${metrics.strandings || 0}
Collisions: ${metrics.collisions || 0}
Avg Charger Wait: ${((metrics.totalWaitTicks || 0) / Math.max(1, metrics.totalQueueEvents || 1) / 60).toFixed(1)}s

CHAOS EVENTS FIRED:
${JSON.stringify(eventLog, null, 2)}`
      };
    }
  };

  /**
   * Offline NLP Scenario Parser (Fallback when no LLM API is available).
   * Intelligently parses user text into valid schema events using semantic heuristics.
   */
  function parseScenarioOffline(text) {
    const events = [];
    const lower = text.toLowerCase();
    let baseTime = 80;

    // Check for charger outage
    if (lower.includes("charger") || lower.includes("power") || lower.includes("blackout") || lower.includes("dock")) {
      let stn = 0;
      if (lower.includes("charger 2") || lower.includes("station 2")) stn = 1;
      if (lower.includes("charger 3") || lower.includes("station 3")) stn = 2;
      events.push({
        type: "charger_outage",
        time: baseTime,
        params: { stationId: stn, durationTicks: 450 }
      });
      baseTime += 60;
    }

    // Check for obstacle surge / animals / debris
    if (lower.includes("obstacle") || lower.includes("boar") || lower.includes("animal") || lower.includes("surge") || lower.includes("stampede")) {
      events.push({
        type: "obstacle_surge",
        time: baseTime,
        params: { count: 6, speedMultiplier: 2.0, durationTicks: 400 }
      });
      baseTime += 70;
    }

    // Check for comms jamming / signal loss / noise
    if (lower.includes("comm") || lower.includes("signal") || lower.includes("jam") || lower.includes("packet") || lower.includes("solar")) {
      events.push({
        type: "comms_drop",
        time: baseTime,
        params: { dropRate: 0.85, durationTicks: 400 }
      });
      baseTime += 50;
    }

    // Check for mud / rain / terrain slowdown
    if (lower.includes("mud") || lower.includes("rain") || lower.includes("slow") || lower.includes("monsoon") || lower.includes("flood")) {
      events.push({
        type: "slowdown",
        time: baseTime,
        params: { speedPenalty: 0.5, durationTicks: 400 }
      });
      baseTime += 50;
    }

    // Check for robot failure / motor blowout
    if (lower.includes("robot") || lower.includes("rover") || lower.includes("motor") || lower.includes("burnout") || lower.includes("kill") || lower.includes("breakdown")) {
      let rId = 1;
      const m = lower.match(/r(\d+)/) || lower.match(/robot\s*(\d+)/);
      if (m && m[1]) rId = Math.max(0, Math.min(5, parseInt(m[1], 10) - 1));
      events.push({
        type: "robot_failure",
        time: baseTime,
        params: { robotId: rId, durationTicks: 999999 }
      });
    }

    // If nothing matched, provide default compound scenario
    if (events.length === 0) {
      events.push({
        type: "obstacle_surge",
        time: 100,
        params: { count: 5, speedMultiplier: 1.8, durationTicks: 350 }
      });
      events.push({
        type: "charger_outage",
        time: 180,
        params: { stationId: 1, durationTicks: 400 }
      });
    }

    return events;
  }

  /**
   * Offline Tactical Incident Report Generator (Fallback when no LLM API is available).
   */
  function generateOfflineIncidentReport(metrics, eventLog, strategyName) {
    const firedCount = eventLog.length;
    const strandings = metrics.strandings || 0;
    const harvested = metrics.harvested || 0;
    const deposited = metrics.deposited || 0;
    const lost = metrics.lost || 0;
    const eff = (harvested + lost) > 0 ? ((harvested / (harvested + lost)) * 100).toFixed(1) : "100.0";

    const eventSummaries = eventLog.map(e => `• **T+${e.time}**: \`${e.type}\` — ${JSON.stringify(e.params)}`).join("\n");

    return `### 🚨 Post-Mission Tactical Incident Report

**Strategy Under Assessment:** \`${strategyName.toUpperCase()}\`
**Mission Status:** ${strandings === 0 ? "🟢 MISSION SUCCESS (Swarm Resilient)" : "🔴 CRITICAL LOSSES DETECTED"}

---

#### 1. Executive Incident Summary
During this mission cycle, the **Chaos Director** injected **${firedCount} disruption events** into the operational theater:
${eventSummaries || "• *No active chaos events triggered during this run.*"}

#### 2. Swarm Adaptive Response
* **Decentralized Re-routing:** When charging stations and territory lanes suffered localized outages, rovers using the \`${strategyName}\` protocol dynamically recalculated cost-to-dock metrics.
* **Failure Containment:** ${strandings === 0
    ? `The swarm exhibited **zero rover strandings** despite active hardware and environmental stress.`
    : `The swarm suffered **${strandings} rover strandings**, indicating vulnerability to compound energy starvation under load.`}
* **Obstacle Maneuvering:** Active look-ahead repulsive potential fields deflected rovers away from surge beacons with **${metrics.collisions || 0} collision events**.

#### 3. Yield & Efficiency Impact
* **Harvested Yield:** **${harvested}** crops secured (${deposited} deposited to Dhanya Kosh).
* **Spoiled Produce:** **${lost}** overripe losses.
* **Harvest Efficiency Rating:** **${eff}%** (${eff >= 80 ? "Optimal field recovery" : "Degraded harvest efficiency"}).

> **Director Verdict:** ${strandings === 0
    ? "Swarm coordination protocol successfully absorbed physical and comms failure modes without mission-fatal collapse."
    : "Swarm showed failure cascades under simultaneous energy and navigation constraints. Recommend enforcing strict safe-return thresholds."}`;
  }

  // ═══════════════════════════════════════════════════════════════
  // Chaos Director Core Class
  // ═══════════════════════════════════════════════════════════════

  class ChaosDirector {
    constructor() {
      this.events = [];          // Schedule of planned events
      this.activeEvents = [];    // Currently executing events
      this.eventLog = [];        // Historical log of triggered events
      this.spawnedObstacles = [];// Obstacles spawned by surges
      this.disabledRobots = new Set();
      this.disabledChargers = new Set();
      this.originalSpeeds = new Map();
      this.baseCommsRate = null;
    }

    /**
     * Load a scenario from raw JSON array or preset key.
     */
    loadScenario(input) {
      this.reset();
      let rawList = [];

      if (typeof input === "string") {
        if (PRESETS[input]) {
          rawList = PRESETS[input].events;
        } else {
          try {
            rawList = JSON.parse(input);
          } catch (e) {
            rawList = parseScenarioOffline(input);
          }
        }
      } else if (Array.isArray(input)) {
        rawList = input;
      }

      this.events = rawList
        .map((e, idx) => validateAndSanitizeEvent(e, idx))
        .filter(Boolean)
        .sort((a, b) => a.time - b.time);

      return this.events;
    }

    /**
     * Per-tick execution inside the simulation loop.
     */
    tick(sim) {
      if (!sim) return;
      const currentTick = sim.cycle;

      // 1. Check for newly triggered events
      for (const evt of this.events) {
        if (evt.time === currentTick && !evt.fired) {
          evt.fired = true;
          this._applyEvent(evt, sim);
          this.activeEvents.push({
            ...evt,
            startTick: currentTick,
            expireTick: currentTick + (evt.params.durationTicks || 300)
          });
          this.eventLog.push({
            type: evt.type,
            time: currentTick,
            params: { ...evt.params }
          });
        }
      }

      // 2. Check for expiring active events and revert their effects
      const remaining = [];
      for (const active of this.activeEvents) {
        if (currentTick >= active.expireTick) {
          this._revertEvent(active, sim);
        } else {
          remaining.push(active);
        }
      }
      this.activeEvents = remaining;
    }

    _applyEvent(evt, sim) {
      switch (evt.type) {
        case "obstacle_surge": {
          const count = evt.params.count || 5;
          const mult = evt.params.speedMultiplier || 1.8;
          // Spawn extra high-speed obstacle beacons
          for (let i = 0; i < count; i++) {
            const x = sim.rng.range(60, sim.CONFIG?.FIELD_W - 60 || 940);
            const y = sim.rng.range(60, sim.CONFIG?.FIELD_H - 60 || 640);
            const angle = sim.rng.range(0, Math.PI * 2);
            const spd = (sim.CONFIG?.OBSTACLE_SPEED_MAX || 1.3) * mult;
            const obs = new (sim.Obstacle || root.Obstacle || class {})(
              x, y, Math.cos(angle) * spd, Math.sin(angle) * spd
            );
            obs._isSurge = true;
            obs.id = `surge_${sim.cycle}_${i}`;
            sim.obstacles.push(obs);
            this.spawnedObstacles.push(obs);
          }
          break;
        }

        case "robot_failure": {
          const rId = evt.params.robotId;
          const r = sim.robots[rId];
          if (r) {
            r._previousState = r.state;
            r.state = "STRANDED";
            r.battery = 0; // Simulate dead power cell / motor blowout
            this.disabledRobots.add(rId);
          }
          break;
        }

        case "charger_outage": {
          const cId = evt.params.stationId;
          const cs = sim.chargers[cId];
          if (cs) {
            cs._disabled = true;
            // Eject occupants and force queue to reroute
            for (const occ of cs.occupants) {
              occ.state = "IDLE";
            }
            cs.occupants = [];
            cs.queue = [];
            this.disabledChargers.add(cId);
          }
          break;
        }

        case "comms_drop": {
          if (sim.realism) {
            this.baseCommsRate = sim.realism.messageLossRate;
            sim.realism.messageLossEnabled = true;
            sim.realism.messageLossRate = evt.params.dropRate || 0.85;
          }
          break;
        }

        case "slowdown": {
          const penalty = evt.params.speedPenalty || 0.45;
          for (const r of sim.robots) {
            if (!this.originalSpeeds.has(r.id)) {
              this.originalSpeeds.set(r.id, r.speed || 2.2);
            }
            r.speed = (this.originalSpeeds.get(r.id) || 2.2) * (1 - penalty);
          }
          break;
        }
      }
    }

    _revertEvent(active, sim) {
      switch (active.type) {
        case "obstacle_surge": {
          // Remove surge obstacles from simulation
          sim.obstacles = sim.obstacles.filter(o => !o._isSurge);
          this.spawnedObstacles = [];
          break;
        }

        case "robot_failure": {
          const rId = active.params.robotId;
          const r = sim.robots[rId];
          if (r && active.params.durationTicks < 999999) {
            r.state = r._previousState || "IDLE";
            r.battery = 45; // Partially revived
            this.disabledRobots.delete(rId);
          }
          break;
        }

        case "charger_outage": {
          const cId = active.params.stationId;
          const cs = sim.chargers[cId];
          if (cs) {
            cs._disabled = false;
            this.disabledChargers.delete(cId);
          }
          break;
        }

        case "comms_drop": {
          if (sim.realism && this.baseCommsRate !== null) {
            sim.realism.messageLossRate = this.baseCommsRate;
          }
          break;
        }

        case "slowdown": {
          for (const r of sim.robots) {
            if (this.originalSpeeds.has(r.id)) {
              r.speed = this.originalSpeeds.get(r.id);
            }
          }
          this.originalSpeeds.clear();
          break;
        }
      }
    }

    reset() {
      this.events = [];
      this.activeEvents = [];
      this.eventLog = [];
      this.spawnedObstacles = [];
      this.disabledRobots.clear();
      this.disabledChargers.clear();
      this.originalSpeeds.clear();
      this.baseCommsRate = null;
    }
  }

  return {
    ChaosDirector,
    PRESETS,
    PROMPTS,
    validateAndSanitizeEvent,
    parseScenarioOffline,
    generateOfflineIncidentReport
  };
});
