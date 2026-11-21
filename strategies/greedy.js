/**
 * strategies/greedy.js
 *
 * Baseline Greedy Swarm Strategy:
 *   1. Recharge when battery < 20% (moves to nearest charger, docks, and charges).
 *   2. Unload when cargo is full (carrying >= capacity) at Dhanya Kosh depot.
 *   3. Go to nearest visible ripe crop and harvest it.
 *   4. No communication (message is omitted).
 *
 * Implements: decide(observation, memory) -> { action, message? }
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const { Strategy, Actions } = require("./interface");
    module.exports = factory(Strategy, Actions);
  } else {
    const { Strategy, Actions } = root.StrategyInterface;
    root.GreedyStrategy = factory(Strategy, Actions);
  }
})(typeof self !== "undefined" ? self : this, function (Strategy, Actions) {
  "use strict";

  class GreedyStrategy extends Strategy {
    constructor() {
      super(
        "Greedy",
        "Harvests nearest visible ripe crop; seeks charger when battery < 20%; no communication."
      );
    }

    /**
     * @param {Object} observation
     * @param {Object} memory
     * @returns {{ action: Object, message?: any }}
     */
    decide(observation, memory) {
      const { robot, visibleCrops, chargers, depot } = observation;

      // ── 1. Battery Management (< 20% threshold) ─────────────────
      const BATTERY_CRITICAL_THRESHOLD = 20.0;
      const BATTERY_FULL_THRESHOLD = 95.0;

      // Maintain charging state in memory so robot finishes charging before leaving
      if (robot.battery < BATTERY_CRITICAL_THRESHOLD) {
        memory.isCharging = true;
      } else if (robot.battery >= BATTERY_FULL_THRESHOLD) {
        memory.isCharging = false;
      }

      if (memory.isCharging) {
        // Find nearest charging station
        let nearestCharger = null;
        let minDist = Infinity;
        for (const cs of chargers) {
          if (cs.dist < minDist) {
            minDist = cs.dist;
            nearestCharger = cs;
          }
        }

        if (nearestCharger) {
          // If within docking distance, dock/charge
          if (nearestCharger.dist <= 26) {
            return { action: Actions.charge(nearestCharger.id) };
          }
          // Otherwise, navigate towards it
          return { action: Actions.move(nearestCharger.dx, nearestCharger.dy) };
        }
      }

      // ── 2. Full Capacity Unload ──────────────────────────────────
      if (robot.carrying >= robot.capacity) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      // ── 3. Harvest Nearest Visible Ripe Crop ─────────────────────
      const visibleRipeCrops = visibleCrops.filter(c => c.state === "RIPE");

      if (visibleRipeCrops.length > 0) {
        // Find the ripe crop with minimum Euclidean distance
        let nearestCrop = visibleRipeCrops[0];
        for (let i = 1; i < visibleRipeCrops.length; i++) {
          if (visibleRipeCrops[i].dist < nearestCrop.dist) {
            nearestCrop = visibleRipeCrops[i];
          }
        }

        // If adjacent, harvest
        if (nearestCrop.dist <= robot.radius + 6) {
          return { action: Actions.harvest(nearestCrop.id) };
        }

        // Move towards the nearest ripe crop
        return { action: Actions.move(nearestCrop.dx, nearestCrop.dy) };
      }

      // ── 4. Fallback: If carrying any crops, deposit; else wander ──
      if (robot.carrying > 0) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      // Explore towards field center if idle with no visible targets
      const centerDx = (observation.field.width / 2) - robot.x;
      const centerDy = (observation.field.height / 2) - robot.y;
      if (Math.hypot(centerDx, centerDy) > 60) {
        return { action: Actions.move(centerDx, centerDy) };
      }

      return { action: Actions.wait() };
    }
  }

  return GreedyStrategy;
});
