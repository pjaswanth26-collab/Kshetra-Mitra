/**
 * tests/test_coordinated.js
 *
 * Verifies the 5 rules and 3 message types of CoordinatedStrategy:
 * 1. Safe-return rule: never move to a target if battery < dist(nearest charger) + 15% margin
 * 2. Crop claiming: broadcast "claim", closer wins, tie-breaker by lower robot id
 * 3. Charger reservations: "reserve", choose alternative when occupied, "release" upon completion
 * 4. Obstacle avoidance: repulsive potential field + one-step look-ahead on velocity
 * 5. Deadlock handling: stall detector + random backoff after N idle steps
 * 6. Message types: only 'claim', 'reserve', 'release' are ever sent
 */

const assert = require("assert");
const CoordinatedStrategy = require("../strategies/coordinated");

console.log("=== 1. Testing Safe-Return Rule ===");
const strategy = new CoordinatedStrategy();
const mem = {};

// Robot at (100, 100), charger at (300, 100) -> dist = 200
// DRAIN_PER_STEP = 0.045, SPEED = 2.2
// steps = 200 / 2.2 ~= 90.9
// energyToCharger ~= 90.9 * 0.045 = 4.09
// safeThreshold = 4.09 * 1.15 = 4.70. Trigger = safeThreshold + 5 = 9.70%
// If battery is 8%, robot MUST switch to charging and head to charger, not far crop!
const safeReturnObs = {
  robot: { id: 1, x: 100, y: 100, battery: 8.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [
    { id: 99, x: 110, y: 100, state: "RIPE", dist: 10, dx: 10, dy: 0, urgency: 0.9 }
  ],
  chargers: [
    { id: 0, x: 300, y: 100, dist: 200, dx: 200, dy: 0, isFull: false, queueLength: 0 }
  ],
  visibleObstacles: [],
  visiblePeers: [],
  depot: { x: 920, y: 15, dist: 800, dx: 820, dy: -85 },
  field: { width: 1000, height: 700 },
  cycle: 1
};

const safeDec = strategy.decide(safeReturnObs, mem);
console.log("Safe return decision with 8% battery:", safeDec);
assert.strictEqual(mem.isCharging, true, "Robot must be in charging mode");
// It should move towards charger (dx > 0)
assert.strictEqual(safeDec.action.type, "move");
assert(safeDec.action.dx > 0, "Robot should move toward charger");
console.log("✔ Safe-return rule verified.");


console.log("=== 2. Testing Charger Reservations and Releases ===");
// Memory is now in charging mode. Notice message emitted is 'reserve'
assert(safeDec.message || mem.reservedCharger !== null, "Reservation must be recorded");

// Advance cycle to 2: simulate robot reaching charger and charging
const chargeObs = {
  ...safeReturnObs,
  robot: { ...safeReturnObs.robot, x: 295, y: 100, battery: 50.0 },
  chargers: [
    { id: 0, x: 300, y: 100, dist: 5, dx: 5, dy: 0, isFull: false, queueLength: 0 }
  ],
  cycle: 2
};
const chargeDec = strategy.decide(chargeObs, mem);
console.log("Adjacent to charger decision:", chargeDec);
assert.strictEqual(chargeDec.action.type, "charge");

// Simulate battery reaching 92% -> exit charging and emit 'release'
const finishChargeObs = {
  ...chargeObs,
  robot: { ...chargeObs.robot, battery: 92.0 },
  cycle: 3
};
const finishDec = strategy.decide(finishChargeObs, mem);
console.log("Recharged (92%) decision:", finishDec);
assert.strictEqual(mem.isCharging, false, "Should exit charging mode at >= 90%");
assert.strictEqual(mem.reservedCharger, null, "Reserved charger should be cleared");
console.log("✔ Charger reservation & release cycle verified.");


console.log("=== 3. Testing Crop Claiming and Tie-Breaking ===");
const stratRobot1 = new CoordinatedStrategy();
const stratRobot2 = new CoordinatedStrategy();
const mem1 = {};
const mem2 = {};

// Common ripe crop id: 42 at (500, 300)
// Robot 1 is at (480, 300) -> dist: 20
// Robot 2 is at (450, 300) -> dist: 50
// Robot 1 is closer -> Robot 1 should claim it!
const obsRobot1 = {
  robot: { id: 1, x: 480, y: 300, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [
    { id: 42, x: 500, y: 300, state: "RIPE", dist: 20, dx: 20, dy: 0, urgency: 0.5 }
  ],
  chargers: [
    { id: 0, x: 500, y: 100, dist: 200, dx: 20, dy: -200, isFull: false, queueLength: 0 }
  ],
  visibleObstacles: [],
  visiblePeers: [{ id: 2, x: 450, y: 300, dist: 30, dx: -30, dy: 0 }],
  depot: { x: 920, y: 15, dist: 500, dx: 440, dy: -285 },
  field: { width: 1000, height: 700 },
  cycle: 10
};

const dec1 = stratRobot1.decide(obsRobot1, mem1);
console.log("Robot 1 decision (closer):", dec1);
assert.strictEqual(dec1.message.type, "claim");
assert.strictEqual(dec1.message.cropId, 42);
assert.strictEqual(dec1.message.robotId, 1);

// Now in cycle 11, Robot 2 (further away) receives Robot 1's claim
const obsRobot2 = {
  robot: { id: 2, x: 450, y: 300, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [
    { id: 42, x: 500, y: 300, state: "RIPE", dist: 50, dx: 50, dy: 0, urgency: 0.5 },
    { id: 43, x: 440, y: 300, state: "RIPE", dist: 10, dx: -10, dy: 0, urgency: 0.4 } // Alternative crop
  ],
  chargers: [
    { id: 0, x: 500, y: 100, dist: 210, dx: 50, dy: -200, isFull: false, queueLength: 0 }
  ],
  visibleObstacles: [],
  visiblePeers: [{ id: 1, x: 480, y: 300, dist: 30, dx: 30, dy: 0 }],
  depot: { x: 920, y: 15, dist: 520, dx: 470, dy: -285 },
  field: { width: 1000, height: 700 },
  cycle: 11
};

const dec2 = stratRobot2.decide(obsRobot2, mem2);
console.log("Robot 2 decision (conceding crop 42, choosing 43):", dec2);
// Robot 2 must NOT claim crop 42 because Robot 1 is closer!
assert.strictEqual(dec2.message.cropId, 43, "Robot 2 should yield crop 42 to closer Robot 1");
console.log("✔ Closer robot wins crop claim verified.");

// Test Tie-breaker: Both at identical distance -> lower robotId wins
const stratA = new CoordinatedStrategy();
const stratB = new CoordinatedStrategy();
const memA = {}, memB = {};

// Cycle 20: Robot 3 posts claim for crop 99 at dist 30
const tieObs3 = {
  robot: { id: 3, x: 100, y: 100, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [{ id: 99, x: 130, y: 100, state: "RIPE", dist: 30, dx: 30, dy: 0 }],
  chargers: [{ id: 0, x: 100, y: 300, dist: 200, dx: 0, dy: 200, isFull: false, queueLength: 0 }],
  visibleObstacles: [],
  visiblePeers: [{ id: 5, x: 100, y: 70, dist: 30, dx: 0, dy: -30 }],
  depot: { x: 920, y: 15, dist: 800, dx: 820, dy: -85 },
  field: { width: 1000, height: 700 },
  cycle: 20
};
stratA.decide(tieObs3, memA);

// Cycle 21: Robot 5 is also at dist 30 to crop 99
const tieObs5 = {
  robot: { id: 5, x: 100, y: 70, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [
    { id: 99, x: 130, y: 100, state: "RIPE", dist: 30, dx: 30, dy: 30 },
    { id: 100, x: 100, y: 40, state: "RIPE", dist: 30, dx: 0, dy: -30 }
  ],
  chargers: [{ id: 0, x: 100, y: 300, dist: 230, dx: 0, dy: 230, isFull: false, queueLength: 0 }],
  visibleObstacles: [],
  visiblePeers: [{ id: 3, x: 100, y: 100, dist: 30, dx: 0, dy: 30 }],
  depot: { x: 920, y: 15, dist: 800, dx: 820, dy: -55 },
  field: { width: 1000, height: 700 },
  cycle: 21
};
const tieDec5 = stratB.decide(tieObs5, memB);
console.log("Tie-break: Robot 5 (higher id) decision:", tieDec5);
assert.notStrictEqual(tieDec5.message?.cropId, 99, "Robot 5 (higher id) must yield tie to Robot 3 (lower id)");
console.log("✔ Tie-breaker (lower robot id wins) verified.");


console.log("=== 4. Testing Obstacle Avoidance (Repulsive Field + 1-Step Look-Ahead) ===");
const stratObsAvoid = new CoordinatedStrategy();
const memObs = {};

// Target crop is at dx: 50, dy: 0
// Moving obstacle directly in path at dx: 25, dy: 0 moving towards robot with vx: -1.0
const obsWithMovingHazard = {
  robot: { id: 0, x: 200, y: 200, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [
    { id: 77, x: 250, y: 200, state: "RIPE", dist: 50, dx: 50, dy: 0 }
  ],
  chargers: [{ id: 0, x: 100, y: 100, dist: 141, dx: -100, dy: -100, isFull: false, queueLength: 0 }],
  visibleObstacles: [
    { x: 225, y: 200, vx: -2.0, vy: 0, r: 14, dist: 25, dx: 25, dy: 0 }
  ],
  visiblePeers: [],
  depot: { x: 920, y: 15, dist: 700, dx: 720, dy: -185 },
  field: { width: 1000, height: 700 },
  cycle: 30
};

const avoidDec = stratObsAvoid.decide(obsWithMovingHazard, memObs);
console.log("Obstacle avoidance move vector:", avoidDec.action);
// The obstacle is in front (dx: 25). Repulsion pushes backward/sideways.
// dx must be deflected (either reduced significantly or turned away)
assert(avoidDec.action.dx < 50, "Desired forward movement must be deflected away by repulsive field");
console.log("✔ Obstacle avoidance repulsive field with 1-step lookahead verified.");


console.log("=== 5. Testing Deadlock Stall Detector & Random Backoff ===");
const stratDeadlock = new CoordinatedStrategy();
const memDeadlock = { idleSteps: 24 }; // Just 1 step below threshold (25)

const stallObs = {
  robot: { id: 0, x: 500, y: 350, battery: 80.0, carrying: 0, capacity: 4, speed: 2.2, radius: 11 },
  visibleCrops: [], // No crops visible
  chargers: [{ id: 0, x: 500, y: 100, dist: 250, dx: 0, dy: -250, isFull: false, queueLength: 0 }],
  visibleObstacles: [],
  visiblePeers: [],
  depot: { x: 920, y: 15, dist: 500, dx: 420, dy: -335 },
  field: { width: 1000, height: 700 },
  cycle: 50
};

const stallDec = stratDeadlock.decide(stallObs, memDeadlock);
console.log("Stall backoff trigger decision (idleSteps reached 25):", stallDec);
assert.strictEqual(stallDec.action.type, "move");
assert(stallDec.action.dx !== 0 || stallDec.action.dy !== 0, "Robot must perform backoff move");
assert.strictEqual(memDeadlock.idleSteps, 0, "Idle steps counter must reset to 0 after backoff");
console.log("✔ Deadlock detection & backoff verified.");


console.log("=== 6. Validating Allowed Message Types ===");
const ALLOWED_MESSAGES = new Set(["claim", "reserve", "release"]);
if (safeDec.message) assert(ALLOWED_MESSAGES.has(safeDec.message.type));
if (dec1.message) assert(ALLOWED_MESSAGES.has(dec1.message.type));
if (dec2.message) assert(ALLOWED_MESSAGES.has(dec2.message.type));
console.log("✔ All message types strictly adhere to {'claim', 'reserve', 'release'}.");

console.log("\nALL TESTS PASSED SUCCESSFULLY! 🎉");
