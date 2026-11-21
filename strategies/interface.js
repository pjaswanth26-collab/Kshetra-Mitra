/**
 * strategies/interface.js
 *
 * Defines the standard Strategy interface and action factory helpers
 * for autonomous robots in the Kshetra Mitra Swarm simulation.
 *
 * Strategy Contract:
 *   decide(observation, memory) -> { action, message? }
 *
 * Actions:
 *   - move(dx, dy): directional delta or target vector
 *   - harvest: collect an adjacent ripe crop
 *   - unload: deposit carried crops at Dhanya Kosh depot
 *   - charge: dock and recharge at an adjacent charging station
 *   - wait: idle in place
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.StrategyInterface = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ── Action Factory Helpers ─────────────────────────────────────
  const Actions = Object.freeze({
    move: (dx, dy) => ({ type: "move", dx: Number(dx) || 0, dy: Number(dy) || 0 }),
    harvest: (cropId = null) => ({ type: "harvest", cropId }),
    unload: () => ({ type: "unload" }),
    charge: (stationId = null) => ({ type: "charge", stationId }),
    wait: () => ({ type: "wait" })
  });

  // ── Base Strategy Interface ────────────────────────────────────
  class Strategy {
    constructor(name = "BaseStrategy", description = "") {
      this.name = name;
      this.description = description;
    }

    /**
     * Compute the next action for a robot given its observation and memory.
     *
     * @param {Object} observation
     *   - robot: { id, x, y, battery, carrying, capacity, speed, radius, heading }
     *   - visibleCrops: Array<{ id, x, y, state, age, urgency, dist, dx, dy }>
     *   - chargers: Array<{ id, x, y, isFull, queueLength, dist, dx, dy }>
     *   - visibleObstacles: Array<{ x, y, r, dist, dx, dy }>
     *   - visiblePeers: Array<{ id, x, y, dist, dx, dy }>
     *   - depot: { x, y, w, h, centerX, centerY, dist, dx, dy }
     *   - field: { width, height }
     *   - cycle: number
     *
     * @param {Object} memory
     *   Persistent key-value state for this specific robot across cycles.
     *
     * @returns {{ action: { type: string, ... }, message?: any }}
     */
    decide(observation, memory) {
      throw new Error(`Strategy "${this.name}" must implement decide(observation, memory).`);
    }
  }

  return {
    Strategy,
    Actions
  };
});
