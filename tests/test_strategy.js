/**
 * tests/test_strategy.js
 *
 * Automated verification of:
 * 1. Strategy interface action contracts
 * 2. Greedy strategy battery threshold (< 20%) seeking charger
 * 3. Greedy strategy nearest ripe crop harvesting
 * 4. Greedy strategy no communication (message is undefined)
 * 5. End-to-end 500-tick simulation headless run
 */

const assert = require("assert");
const { Strategy, Actions } = require("../strategies/interface");
const GreedyStrategy = require("../strategies/greedy");

console.log("=== 1. Testing Strategy Interface & Action Creators ===");
const actMove = Actions.move(10, -5);
assert.strictEqual(actMove.type, "move");
assert.strictEqual(actMove.dx, 10);
assert.strictEqual(actMove.dy, -5);

const actHarvest = Actions.harvest(42);
assert.strictEqual(actHarvest.type, "harvest");
assert.strictEqual(actHarvest.cropId, 42);

const actUnload = Actions.unload();
assert.strictEqual(actUnload.type, "unload");

const actCharge = Actions.charge(1);
assert.strictEqual(actCharge.type, "charge");
assert.strictEqual(actCharge.stationId, 1);

const actWait = Actions.wait();
assert.strictEqual(actWait.type, "wait");
console.log("✔ Actions contract verified.");


console.log("=== 2. Testing GreedyStrategy Battery < 20% Recharge Rule ===");
const greedy = new GreedyStrategy();
const memory = {};

// Mock observation: battery 18% (critical), nearby charger at dist 50
const lowBatteryObs = {
  robot: { id: 0, x: 100, y: 100, battery: 18.0, carrying: 0, capacity: 4, radius: 10 },
  visibleCrops: [
    { id: 1, x: 105, y: 105, state: "RIPE", dist: 7, dx: 5, dy: 5 }
  ],
  chargers: [
    { id: 0, x: 150, y: 100, dist: 50, dx: 50, dy: 0, isFull: false, queueLength: 0 }
  ],
  visibleObstacles: [],
  visiblePeers: [],
  depot: { x: 900, y: 50, dist: 800, dx: 800, dy: -50 },
  field: { width: 1000, height: 700 },
  cycle: 1
};

const lowBatDecision = greedy.decide(lowBatteryObs, memory);
console.log("Low battery decision (<20%):", lowBatDecision);
// Must head towards charger (move towards dx: 50, dy: 0), ignoring the nearby ripe crop!
assert.strictEqual(lowBatDecision.action.type, "move");
assert.strictEqual(lowBatDecision.action.dx, 50);
assert.strictEqual(lowBatDecision.message, undefined, "Greedy strategy must have no communication");
console.log("✔ Battery < 20% recharge rule verified (no communication).");


console.log("=== 3. Testing GreedyStrategy Docking when Adjacent to Charger ===");
const dockObs = {
  ...lowBatteryObs,
  chargers: [
    { id: 0, x: 110, y: 100, dist: 10, dx: 10, dy: 0, isFull: false, queueLength: 0 }
  ]
};
const dockDecision = greedy.decide(dockObs, memory);
console.log("Adjacent to charger decision:", dockDecision);
assert.strictEqual(dockDecision.action.type, "charge");
assert.strictEqual(dockDecision.action.stationId, 0);
console.log("✔ Docking charge action verified.");


console.log("=== 4. Testing GreedyStrategy Nearest Visible Ripe Crop Harvest ===");
const normalMemory = {};
const harvestObs = {
  robot: { id: 0, x: 200, y: 200, battery: 85.0, carrying: 0, capacity: 4, radius: 10 },
  visibleCrops: [
    { id: 10, x: 280, y: 200, state: "RIPE", dist: 80, dx: 80, dy: 0 },
    { id: 11, x: 220, y: 200, state: "RIPE", dist: 20, dx: 20, dy: 0 }, // Nearest ripe!
    { id: 12, x: 205, y: 200, state: "GROWING", dist: 5, dx: 5, dy: 0 } // Closer, but not ripe!
  ],
  chargers: [
    { id: 0, x: 500, y: 500, dist: 400, dx: 300, dy: 300, isFull: false, queueLength: 0 }
  ],
  visibleObstacles: [],
  visiblePeers: [],
  depot: { x: 900, y: 50, dist: 700, dx: 700, dy: -150 },
  field: { width: 1000, height: 700 },
  cycle: 10
};

const harvestDecision = greedy.decide(harvestObs, normalMemory);
console.log("Harvest decision with ripe crop at dist 20:", harvestDecision);
assert.strictEqual(harvestDecision.action.type, "move");
assert.strictEqual(harvestDecision.action.dx, 20); // Moving towards nearest RIPE crop (id 11), ignoring growing crop (id 12)
console.log("✔ Nearest visible ripe crop selection verified.");

// Adjacent harvest
harvestObs.visibleCrops[1].dist = 12; // adjacent
const adjacentDecision = greedy.decide(harvestObs, normalMemory);
console.log("Adjacent ripe crop decision:", adjacentDecision);
assert.strictEqual(adjacentDecision.action.type, "harvest");
assert.strictEqual(adjacentDecision.action.cropId, 11);
console.log("✔ Harvest action when adjacent verified.");

console.log("=== 5. Testing Multi-Cycle Simulation Run with GreedyStrategy ===");
// Mock a simple simulation loop for 500 ticks
const simRobot = { id: 0, x: 200, y: 200, battery: 100, carrying: 0, capacity: 4, radius: 10, speed: 2.2, heading: 0 };
const simMemory = {};
let totalHarvested = 0;
let chargeEvents = 0;

for (let tick = 0; tick < 500; tick++) {
  // Crop at 210, 200
  const crops = [{ id: 100, x: 208, y: 200, state: "RIPE", dist: Math.hypot(208 - simRobot.x, 200 - simRobot.y), dx: 208 - simRobot.x, dy: 200 - simRobot.y }];
  const chargers = [{ id: 0, x: 50, y: 50, dist: Math.hypot(50 - simRobot.x, 50 - simRobot.y), dx: 50 - simRobot.x, dy: 50 - simRobot.y, isFull: false, queueLength: 0 }];
  const obs = {
    robot: simRobot,
    visibleCrops: crops,
    chargers: chargers,
    visibleObstacles: [],
    visiblePeers: [],
    depot: { x: 900, y: 50, dist: 700, dx: 700 - simRobot.x, dy: 50 - simRobot.y },
    field: { width: 1000, height: 700 },
    cycle: tick
  };

  const dec = greedy.decide(obs, simMemory);
  if (dec.action.type === "harvest") {
    totalHarvested++;
    simRobot.carrying++;
  } else if (dec.action.type === "charge") {
    chargeEvents++;
    simRobot.battery = Math.min(100, simRobot.battery + 2.0);
  } else if (dec.action.type === "move") {
    const len = Math.hypot(dec.action.dx, dec.action.dy);
    if (len > 0) {
      simRobot.x += (dec.action.dx / len) * 2.2;
      simRobot.y += (dec.action.dy / len) * 2.2;
    }
    simRobot.battery -= 0.05;
  }
}
console.log(`Simulation finished 500 ticks: Harvests=${totalHarvested}, ChargeEvents=${chargeEvents}, FinalBattery=${simRobot.battery.toFixed(1)}%`);
assert.ok(totalHarvested > 0, "Robot should have harvested crops");
console.log("✔ 500-tick greedy simulation loop executed cleanly.");

console.log("\nALL STRATEGY UNIT TESTS PASSED SUCCESSFULLY! 🎉\n");
