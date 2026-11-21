/**
 * strategies/zones.js — Zone-Based Territorial Strategy ("Strong Baseline")
 *
 * Divides the field into one vertical strip per robot (6 robots → 6 columns).
 * Each robot exclusively harvests inside its own zone:
 *
 *   ┌──────┬──────┬──────┬──────┬──────┬──────┐
 *   │  R1  │  R2  │  R3  │  R4  │  R5  │  R6  │
 *   │ zone │ zone │ zone │ zone │ zone │ zone │
 *   └──────┴──────┴──────┴──────┴──────┴──────┘
 *
 * Priority hierarchy:
 *   1. Recharge when battery < 25% (sensible threshold with hysteresis to 90%)
 *      — picks the nearest charger by distance + queue-load score
 *   2. Deposit when cargo is full at Dhanya Kosh depot
 *   3. Harvest the most urgent ripe crop within own zone
 *   4. Patrol towards zone center when idle
 *   5. No cross-zone poaching — zero communication
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const { Strategy, Actions } = require("./interface");
    module.exports = factory(Strategy, Actions);
  } else {
    const { Strategy, Actions } = root.StrategyInterface;
    root.ZoneStrategy = factory(Strategy, Actions);
  }
})(typeof self !== "undefined" ? self : this, function (Strategy, Actions) {
  "use strict";

  // Number of robots the field is divided among
  const NUM_ZONES = 6;

  class ZoneStrategy extends Strategy {
    constructor() {
      super(
        "Zones",
        "Territorial: each robot owns a vertical strip and only harvests there; nearest-charger recharge at 25%."
      );
    }

    /**
     * Compute the zone boundaries for a given robot id.
     * Zones are vertical strips spanning the full field height.
     */
    _zoneBounds(robotId, fieldWidth, fieldHeight) {
      const stripW = fieldWidth / NUM_ZONES;
      return {
        xMin: stripW * robotId,
        xMax: stripW * (robotId + 1),
        yMin: 0,
        yMax: fieldHeight,
        centerX: stripW * robotId + stripW / 2,
        centerY: fieldHeight / 2
      };
    }

    /**
     * @param {Object} observation
     * @param {Object} memory
     * @returns {{ action: Object }}
     */
    decide(observation, memory) {
      const { robot, visibleCrops, chargers, depot, field } = observation;

      const zone = this._zoneBounds(robot.id, field.width, field.height);

      // ── 1. Battery Management ──────────────────────────────────
      // Sensible threshold: start seeking at 25%, finish charging at 90%
      const BATTERY_SEEK = 25.0;
      const BATTERY_DONE = 90.0;

      if (robot.battery < BATTERY_SEEK) {
        memory.isCharging = true;
      }
      if (robot.battery >= BATTERY_DONE) {
        memory.isCharging = false;
      }

      if (memory.isCharging) {
        // Pick nearest charger scored by distance + queue penalty
        let bestCharger = chargers[0];
        let bestScore = Infinity;
        for (const cs of chargers) {
          const score = cs.dist + cs.queueLength * 70;
          if (score < bestScore) {
            bestScore = score;
            bestCharger = cs;
          }
        }

        if (bestCharger.dist <= 26) {
          return { action: Actions.charge(bestCharger.id) };
        }
        return { action: Actions.move(bestCharger.dx, bestCharger.dy) };
      }

      // ── 2. Full Cargo → Deposit ────────────────────────────────
      if (robot.carrying >= robot.capacity) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      // ── 3. Harvest Most-Urgent Ripe Crop Inside Own Zone ───────
      const inZone = visibleCrops.filter(c =>
        c.state === "RIPE" &&
        c.x >= zone.xMin &&
        c.x < zone.xMax
      );

      if (inZone.length > 0) {
        // Sort by urgency descending, then distance ascending (tie-break)
        inZone.sort((a, b) => {
          const urgDiff = (b.urgency || 0) - (a.urgency || 0);
          if (Math.abs(urgDiff) > 0.05) return urgDiff;
          return a.dist - b.dist;
        });

        const target = inZone[0];

        if (target.dist <= robot.radius + 6) {
          return { action: Actions.harvest(target.id) };
        }
        return { action: Actions.move(target.dx, target.dy) };
      }

      // ── 4. Deposit partial cargo if no crops left in zone ──────
      if (robot.carrying > 0) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      // ── 5. Patrol: drift back toward zone center ───────────────
      const dxCenter = zone.centerX - robot.x;
      const dyCenter = zone.centerY - robot.y;
      if (Math.hypot(dxCenter, dyCenter) > 40) {
        return { action: Actions.move(dxCenter, dyCenter) };
      }

      return { action: Actions.wait() };
    }
  }

  return ZoneStrategy;
});
