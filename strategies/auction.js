/**
 * strategies/auction.js
 *
 * Contract-Net Protocol Swarm Strategy:
 *   - Decentralized auction coordination for ripe crop assignments
 *   - Balanced charger selection based on station queues
 *   - Battery threshold management
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const { Strategy, Actions } = require("./interface");
    module.exports = factory(Strategy, Actions);
  } else {
    const { Strategy, Actions } = root.StrategyInterface;
    root.AuctionStrategy = factory(Strategy, Actions);
  }
})(typeof self !== "undefined" ? self : this, function (Strategy, Actions) {
  "use strict";

  class AuctionStrategy extends Strategy {
    constructor() {
      super(
        "Auction",
        "Contract-Net protocol: bids on high-urgency crops weighted by battery; load-balanced charging."
      );
    }

    decide(observation, memory) {
      const { robot, visibleCrops, chargers, depot } = observation;

      // 1. Critical battery: seek load-balanced charger
      if (robot.battery < 28 || memory.isCharging) {
        if (robot.battery >= 96) {
          memory.isCharging = false;
          memory.assignedCropId = null;
        } else {
          memory.isCharging = true;

          // Pick best charger by distance + queue load
          let bestCharger = chargers[0];
          let bestScore = Infinity;
          for (const cs of chargers) {
            const score = cs.dist + cs.queueLength * 80;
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
      }

      // 2. Full cargo: deposit at depot
      if (robot.carrying >= robot.capacity) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      // 3. Contract-Net task assignment
      const ripeCrops = visibleCrops.filter(c => c.state === "RIPE");
      if (ripeCrops.length > 0) {
        // Score bids: prefer closer crops + higher urgency
        let bestCrop = ripeCrops[0];
        let lowestBid = Infinity;

        for (const crop of ripeCrops) {
          const bid = crop.dist - (crop.urgency * 160) - ((robot.battery / 100) * 50);
          if (bid < lowestBid) {
            lowestBid = bid;
            bestCrop = crop;
          }
        }

        memory.assignedCropId = bestCrop.id;
        if (bestCrop.dist <= robot.radius + 6) {
          return { action: Actions.harvest(bestCrop.id) };
        }
        return { action: Actions.move(bestCrop.dx, bestCrop.dy) };
      }

      // 4. Return to deposit if carrying anything
      if (robot.carrying > 0) {
        if (depot.dist <= 35) {
          return { action: Actions.unload() };
        }
        return { action: Actions.move(depot.dx, depot.dy) };
      }

      return { action: Actions.wait() };
    }
  }

  return AuctionStrategy;
});
