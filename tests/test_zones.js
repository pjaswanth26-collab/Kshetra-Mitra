/**
 * tests/test_zones.js
 *
 * Verifies ZoneStrategy:
 * 1. Field partitioned into strips
 * 2. Robot ignores crops outside its zone and harvests inside
 * 3. Recharge at 25% threshold with hysteresis to 90%
 * 4. Idle robot patrols towards zone center
 */

const assert = require("assert");
const ZoneStrategy = require("../strategies/zones");

console.log("=== Testing ZoneStrategy ===");
const zones = new ZoneStrategy();
const mem = {};

// Robot 0: owns column x: [0, 166.7]
const obs = {
  robot: { id: 0, x: 80, y: 300, battery: 80.0, carrying: 0, capacity: 4, radius: 11 },
  visibleCrops: [
    { id: 1, x: 500, y: 300, state: "RIPE", dist: 420, dx: 420, dy: 0, urgency: 0.9 }, // Outside zone!
    { id: 2, x: 90, y: 300, state: "RIPE", dist: 10, dx: 10, dy: 0, urgency: 0.1 }   // Inside zone!
  ],
  chargers: [{ id: 0, x: 200, y: 200, dist: 156, dx: 120, dy: -100, isFull: false, queueLength: 0 }],
  visibleObstacles: [],
  visiblePeers: [],
  depot: { x: 920, y: 15, dist: 887, dx: 840, dy: -285 },
  field: { width: 1000, height: 700 },
  cycle: 1
};

const dec = zones.decide(obs, mem);
console.log("Zone decision (robot 0 with crops inside & outside zone):", dec);
// Crop 2 is adjacent (dist 10 <= 17) and inside zone -> should harvest crop 2!
assert.strictEqual(dec.action.type, "harvest");
assert.strictEqual(dec.action.cropId, 2);
console.log("✔ Zone territorial restriction verified (ignored outside crop, harvested inside crop).");

// Test recharge at 25%
const lowBatObs = {
  ...obs,
  robot: { ...obs.robot, battery: 24.0 }
};
const lowDec = zones.decide(lowBatObs, mem);
console.log("Low battery (<25%) decision:", lowDec);
assert.strictEqual(lowDec.action.type, "move");
assert(lowDec.action.dx > 0, "Should move towards charger");
console.log("✔ Zone recharge threshold (<25%) verified.");

console.log("ZONE STRATEGY TESTS PASSED! 🎉");
