/**
 * strategies/coordinated.js — Coordinated Multi-Agent Strategy
 *
 * Five rules, three message types, fully decentralized.
 *
 * ═══════════════════════════════════════════════════════════════════
 *  RULE                 HOW IT USES LOCAL DATA               MESSAGES
 * ─────────────────────────────────────────────────────────────────
 *  1. Safe-return       battery vs dist(nearest charger)+15%   —
 *  2. Crop claiming     visibleCrops → broadcast "claim"      claim
 *  3. Charger reserve   chargers + queue → "reserve"/"release" reserve, release
 *  4. Obstacle avoid    visibleObstacles → repulsive field      —
 *  5. Deadlock          idle-tick counter → random backoff      —
 * ═══════════════════════════════════════════════════════════════════
 *
 * Message protocol (range-limited — only peers within sensing radius
 * can read each other's board; simulated via a shared static board
 * that each robot filters by distance):
 *
 *   { type: "claim",   robotId, cropId, dist, cropX, cropY, urgency }
 *   { type: "reserve", robotId, chargerId }
 *   { type: "release", robotId, chargerId }
 *
 * All decisions use only the observation object (local sensors) and
 * the filtered message board (range-limited communication).
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const { Strategy, Actions } = require("./interface");
    module.exports = factory(Strategy, Actions);
  } else {
    const { Strategy, Actions } = root.StrategyInterface;
    root.CoordinatedStrategy = factory(Strategy, Actions);
  }
})(typeof self !== "undefined" ? self : this, function (Strategy, Actions) {
  "use strict";

  // ═══════════════════════════════════════════════════════════════
  // Shared message board (static, lives across all robots per tick)
  // ═══════════════════════════════════════════════════════════════
  const Board = {
    _messages: [],      // current tick's messages
    _prevMessages: [],  // previous tick's messages (for reading)
    _currentCycle: -1,

    /**
     * Advance to a new cycle — swap buffers so writes this tick
     * become readable next tick (simulates 1-tick broadcast delay).
     */
    tick(cycle) {
      if (cycle !== this._currentCycle) {
        this._prevMessages = this._messages.slice();
        this._messages = [];
        this._currentCycle = cycle;
      }
    },

    /** Post a message (visible to others next tick). */
    post(msg) {
      this._messages.push(msg);
    },

    /**
     * Read messages from peers within communication range.
     * Purely local: each robot only sees messages from robots within its sensing radius.
     * Supports message loss realism with seeded RNG.
     */
    read(robotId, robotX, robotY, senseRadius, allPeerPositions, dropRate = 0, rng = null) {
      return this._prevMessages.filter(m => {
        if (m.robotId === robotId) return false; // skip own messages
        const peer = allPeerPositions.find(p => p.id === m.robotId);
        if (!peer) return false;
        const d = Math.hypot(peer.x - robotX, peer.y - robotY);
        if (d > senseRadius) return false;
        if (dropRate > 0 && rng && typeof rng.next === "function") {
          if (rng.next() < dropRate) return false;
        }
        return true;
      });
    },

    readOwn(robotId) {
      return this._prevMessages.filter(m => m.robotId === robotId);
    },

    reset() {
      this._messages = [];
      this._prevMessages = [];
      this._currentCycle = -1;
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Helpers
  // ═══════════════════════════════════════════════════════════════

  function normalize(dx, dy, speed) {
    const len = Math.hypot(dx, dy);
    if (len < 0.001) return { dx: 0, dy: 0 };
    return { dx: (dx / len) * speed, dy: (dy / len) * speed };
  }

  /** Nearest charger by Euclidean distance. */
  function nearestCharger(chargers) {
    let best = chargers[0];
    for (let i = 1; i < chargers.length; i++) {
      if (chargers[i].dist < best.dist) best = chargers[i];
    }
    return best;
  }

  /**
   * Best charger considering reservations and slot congestion.
   */
  function bestAvailableCharger(chargers, reservedSet, robotId) {
    let best = null;
    let bestScore = Infinity;
    for (const cs of chargers) {
      let penalty = 0;
      // Heavy penalty if reserved by someone else
      if (reservedSet.has(cs.id) && !reservedSet.get(cs.id).has(robotId)) {
        penalty = 180;
      }
      // Congestion penalty: heavy penalty if already full
      const fullPenalty = cs.isFull ? 140 : 0;
      const score = cs.dist + (cs.queueLength || 0) * 90 + fullPenalty + penalty;
      if (score < bestScore) {
        bestScore = score;
        best = cs;
      }
    }
    return best || chargers[0];
  }

  // ═══════════════════════════════════════════════════════════════
  // RULE 4: Obstacle avoidance — repulsive potential field
  // ═══════════════════════════════════════════════════════════════

  /**
   * Compute a repulsive force vector from nearby obstacles.
   * Uses an inverse-square potential field with a one-step look-ahead
   * on obstacle motion (obstacles have velocity -> predict next position).
   *
   * Local-only: uses visibleObstacles from the observation.
   */
  function obstacleRepulsion(robot, obstacles) {
    let fx = 0, fy = 0;
    const REPULSE_RANGE = 55;  // influence radius
    const REPULSE_STRENGTH = 450;

    for (const obs of obstacles) {
      const d = obs.dist;
      if (d > REPULSE_RANGE || d < 0.01) continue;

      // Predict obstacle's next position (one-step look-ahead)
      const predX = (obs.x !== undefined ? obs.x : (robot.x + obs.dx)) + (obs.vx || 0);
      const predY = (obs.y !== undefined ? obs.y : (robot.y + obs.dy)) + (obs.vy || 0);
      const predDx = robot.x - predX;
      const predDy = robot.y - predY;
      const predD = Math.hypot(predDx, predDy);

      if (predD < 0.01) continue;

      // Inverse-square repulsion from predicted position
      const force = REPULSE_STRENGTH / (predD * predD);
      fx += (predDx / predD) * force;
      fy += (predDy / predD) * force;
    }

    return { fx, fy };
  }

  /**
   * Apply obstacle avoidance to a desired movement vector.
   * Blends the attractive (goal) vector with the repulsive (obstacle) field.
   */
  function avoidObstacles(desiredDx, desiredDy, robot, obstacles) {
    const { fx, fy } = obstacleRepulsion(robot, obstacles);
    const blendX = desiredDx + fx;
    const blendY = desiredDy + fy;
    const len = Math.hypot(blendX, blendY);
    if (len < 0.01) return { dx: 0, dy: 0 };
    return { dx: blendX, dy: blendY };
  }

  // Waypoints for idle sector exploration (ensures complete field coverage)
  const PATROL_SECTORS = [
    { x: 180, y: 200 }, // R0: Northwest
    { x: 500, y: 160 }, // R1: North-Central
    { x: 820, y: 220 }, // R2: Northeast
    { x: 180, y: 540 }, // R3: Southwest
    { x: 500, y: 550 }, // R4: South-Central
    { x: 820, y: 540 }  // R5: Southeast
  ];

  // ═══════════════════════════════════════════════════════════════
  // Main Strategy
  // ═══════════════════════════════════════════════════════════════

  class CoordinatedStrategy extends Strategy {
    constructor() {
      super(
        "Coordinated",
        "Safe-return + crop claiming + charger reservations + obstacle avoidance + deadlock handling. Three message types: claim, reserve, release."
      );
      this._reservations = new Map();
      Board.reset();
    }

    /**
     * @param {Object} observation
     * @param {Object} memory  — persistent per-robot memory
     * @returns {{ action: Object, message?: Object }}
     */
    decide(observation, memory) {
      const { robot, visibleCrops, chargers, visibleObstacles,
              visiblePeers, depot, field, cycle } = observation;

      // ── Advance the shared message board ───────────────────────
      Board.tick(cycle);

      // Build peer position list for range filtering
      const allPeers = (visiblePeers || []).map(p => ({
        id: p.id, x: p.x !== undefined ? p.x : (robot.x + p.dx), y: p.y !== undefined ? p.y : (robot.y + p.dy)
      }));

      // Read messages from peers within sensing radius (purely local range-limited)
      const senseRange = robot.senseRadius || 130;
      let dropRate = 0;
      if (observation.realism && observation.realism.messageLossEnabled) {
        dropRate = observation.realism.messageLossRate || 0;
      }
      const inbox = Board.read(robot.id, robot.x, robot.y, senseRange, allPeers, dropRate, observation.rng);

      // ── Process incoming reservation messages ─────────────────
      this._processInbox(inbox, robot.id);

      // Initialize memory defaults
      if (!memory.idleSteps) memory.idleSteps = 0;
      if (!memory.isCharging) memory.isCharging = false;
      if (!memory.claimedCrop) memory.claimedCrop = null;
      if (!memory.cropMemory) memory.cropMemory = new Map(); // cropId -> { x, y, urgency, seenAt }

      // ── Spatial Memory: Update known ripe crops from visibility ─
      for (const c of visibleCrops) {
        if (c.state === "RIPE") {
          const absX = c.x !== undefined ? c.x : (robot.x + c.dx);
          const absY = c.y !== undefined ? c.y : (robot.y + c.dy);
          memory.cropMemory.set(c.id, { x: absX, y: absY, urgency: c.urgency, seenAt: cycle });
        } else {
          memory.cropMemory.delete(c.id);
        }
      }

      // ── Process incoming peer claims ──────────────────────────
      const peerClaims = new Map(); // cropId -> { robotId, dist }
      for (const msg of inbox) {
        if (msg.type === "claim") {
          const existing = peerClaims.get(msg.cropId);
          if (!existing || msg.dist < existing.dist ||
              (msg.dist === existing.dist && msg.robotId < existing.robotId)) {
            peerClaims.set(msg.cropId, { robotId: msg.robotId, dist: msg.dist });
          }
          if (msg.cropX !== undefined && !memory.cropMemory.has(msg.cropId)) {
            memory.cropMemory.set(msg.cropId, {
              x: msg.cropX,
              y: msg.cropY,
              urgency: msg.urgency || 0.4,
              seenAt: cycle
            });
          }
        }
      }

      // Prune known crops if reached location and crop is no longer ripe
      for (const [cid, cm] of memory.cropMemory.entries()) {
        const d = Math.hypot(cm.x - robot.x, cm.y - robot.y);
        if (d <= senseRange) {
          if (!visibleCrops.some(c => c.id === cid && c.state === "RIPE")) {
            memory.cropMemory.delete(cid);
          }
        } else if (cycle - cm.seenAt > 400) {
          memory.cropMemory.delete(cid);
        }
      }

      // ══════════════════════════════════════════════════════════
      // RULE 1: Safe-return — never move to a target if battery
      // is too low to reach the nearest charger + 15% margin.
      //
      // Uses only: robot.battery, chargers[].dist (local sensors).
      // ══════════════════════════════════════════════════════════

      const nearest = nearestCharger(chargers);
      const DRAIN_PER_STEP = 0.045;
      const SPEED = robot.speed || 2.2;
      const drainFactor = (robot.drainMultiplier || 1.0) * 1.15;
      const stepsToCharger = (nearest.dist * 1.20) / SPEED;
      const energyToCharger = stepsToCharger * DRAIN_PER_STEP * drainFactor;
      // Safe-return rule: trip energy + 15% margin + safety buffer
      const safeThreshold = Math.max(9.0, energyToCharger * 1.15 + 4.5);

      if (robot.battery <= safeThreshold) {
        memory.isCharging = true;
        memory.claimedCrop = null;
      }

      // Exit charging mode when sufficiently recharged
      if (robot.battery >= 88) {
        memory.isCharging = false;
        // RULE 3: Release charger reservation on exit
        if (memory.reservedCharger !== undefined && memory.reservedCharger !== null) {
          Board.post({
            type: "release",
            robotId: robot.id,
            chargerId: memory.reservedCharger
          });
          this._removeReservation(memory.reservedCharger, robot.id);
          memory.reservedCharger = null;
        }
      }

      // ══════════════════════════════════════════════════════════
      // RULE 3: Charger reservations
      //
      // When battery nears the safe threshold, the robot broadcasts
      // "reserve charger C slot" to claim a charger. If that charger
      // is fully reserved, it queues or picks the next-best charger.
      // On finishing charging, it broadcasts "release" so others know
      // the slot is free.
      // ══════════════════════════════════════════════════════════

      if (memory.isCharging) {
        const target = bestAvailableCharger(chargers, this._reservations, robot.id);

        if (target && memory.reservedCharger !== target.id) {
          if (memory.reservedCharger !== undefined && memory.reservedCharger !== null) {
            Board.post({
              type: "release",
              robotId: robot.id,
              chargerId: memory.reservedCharger
            });
            this._removeReservation(memory.reservedCharger, robot.id);
          }
          Board.post({
            type: "reserve",
            robotId: robot.id,
            chargerId: target.id
          });
          this._addReservation(target.id, robot.id);
          memory.reservedCharger = target.id;
        }

        if (target) {
          if (target.dist <= 26) {
            memory.idleSteps = 0;
            return {
              action: Actions.charge(target.id),
              message: { type: "reserve", robotId: robot.id, chargerId: target.id }
            };
          }
          const mv = avoidObstacles(target.dx, target.dy, robot, visibleObstacles);
          memory.idleSteps = 0;
          return {
            action: Actions.move(mv.dx, mv.dy),
            message: { type: "reserve", robotId: robot.id, chargerId: target.id }
          };
        }
      }

      // ── Cargo Management: Deposit at Dhanya Kosh Depot ────────
      // Unload when carrying full capacity (4), or when carrying > 0 and adjacent (<= 65px)
      if (robot.carrying >= robot.capacity || (robot.carrying > 0 && depot.dist <= 65)) {
        memory.claimedCrop = null;
        if (depot.dist <= 35) {
          memory.idleSteps = 0;
          return { action: Actions.unload() };
        }
        const mv = avoidObstacles(depot.dx, depot.dy, robot, visibleObstacles);
        memory.idleSteps = 0;
        return { action: Actions.move(mv.dx, mv.dy) };
      }

      // ══════════════════════════════════════════════════════════
      // RULE 2: Crop claiming with conflict resolution
      //
      // The robot scans visibleCrops for ripe targets, then broadcasts
      // "claim crop X" with its distance. If two robots claim the same
      // crop, the closer one wins; ties broken by lower robot id.
      // Target commitment eliminates inter-robot oscillation.
      // Urgency-weighted deadline ranking prioritizes near-spoilage crops.
      // ══════════════════════════════════════════════════════════

      const ripeCrops = visibleCrops.filter(c => c.state === "RIPE");

      // Safe-return check: can we afford to go harvest this crop and return?
      const canAffordTrip = (cropDist, cropAbsX, cropAbsY) => {
        const totalSteps = (cropDist * 1.20) / SPEED;
        const totalDrain = totalSteps * DRAIN_PER_STEP * drainFactor;
        let minDistFromCrop = Infinity;
        for (const cs of chargers) {
          const d = Math.hypot(cs.x - cropAbsX, cs.y - cropAbsY);
          if (d < minDistFromCrop) minDistFromCrop = d;
        }
        const returnSteps = (minDistFromCrop * 1.20) / SPEED;
        const returnDrain = returnSteps * DRAIN_PER_STEP * drainFactor;
        return robot.battery > (totalDrain + returnDrain * 1.15 + 4.5);
      };

      let chosenCrop = null;

      // 1. Maintain commitment to current claimed crop if still valid (prevents oscillation)
      if (memory.claimedCrop !== null && memory.claimedCrop !== undefined) {
        const existing = ripeCrops.find(c => c.id === memory.claimedCrop);
        if (existing) {
          const peerClaim = peerClaims.get(existing.id);
          const peerWins = peerClaim && (peerClaim.dist < existing.dist || (peerClaim.dist === existing.dist && peerClaim.robotId < robot.id));
          const cropX = existing.x !== undefined ? existing.x : (robot.x + existing.dx);
          const cropY = existing.y !== undefined ? existing.y : (robot.y + existing.dy);
          if (!peerWins && canAffordTrip(existing.dist, cropX, cropY)) {
            chosenCrop = existing;
          }
        }
      }

      // 2. Select best ripe crop by Deadline-Aware Scoring (Earliest Deadline First)
      if (ripeCrops.length > 0) {
        ripeCrops.sort((a, b) => {
          const uA = a.urgency || 0;
          const uB = b.urgency || 0;
          // Exponential bonus for crops approaching overripe spoilage
          const bonusA = Math.pow(uA, 2.0) * 350;
          const bonusB = Math.pow(uB, 2.0) * 350;
          return (a.dist - bonusA) - (b.dist - bonusB);
        });

        for (const crop of ripeCrops) {
          const cropX = crop.x !== undefined ? crop.x : (robot.x + crop.dx);
          const cropY = crop.y !== undefined ? crop.y : (robot.y + crop.dy);
          if (!canAffordTrip(crop.dist, cropX, cropY)) continue;

          const peerClaim = peerClaims.get(crop.id);
          if (peerClaim) {
            if (peerClaim.dist < crop.dist) continue;
            if (peerClaim.dist === crop.dist && peerClaim.robotId < robot.id) continue;
          }

          // Preempt existing commitment only if candidate is markedly more urgent
          if (chosenCrop && chosenCrop.id !== crop.id) {
            const uA = crop.urgency || 0;
            const uCur = chosenCrop.urgency || 0;
            if (uA > 0.45 && uA > uCur + 0.20) {
              chosenCrop = crop; // Save near-spoilage crop!
            }
          } else if (!chosenCrop) {
            chosenCrop = crop;
          }
          break;
        }
      }

      if (chosenCrop) {
        const cropX = chosenCrop.x !== undefined ? chosenCrop.x : (robot.x + chosenCrop.dx);
        const cropY = chosenCrop.y !== undefined ? chosenCrop.y : (robot.y + chosenCrop.dy);

        // Broadcast claim with distance and coordinates
        Board.post({
          type: "claim",
          robotId: robot.id,
          cropId: chosenCrop.id,
          dist: chosenCrop.dist,
          cropX: cropX,
          cropY: cropY,
          urgency: chosenCrop.urgency
        });
        memory.claimedCrop = chosenCrop.id;
        memory.idleSteps = 0;

        // If adjacent, harvest and clear claim
        if (chosenCrop.dist <= (robot.radius || 11) + 6) {
          memory.claimedCrop = null;
          memory.cropMemory.delete(chosenCrop.id);
          return {
            action: Actions.harvest(chosenCrop.id),
            message: {
              type: "claim",
              robotId: robot.id,
              cropId: chosenCrop.id,
              dist: chosenCrop.dist
            }
          };
        }

        // Navigate with obstacle avoidance (RULE 4)
        const mv = avoidObstacles(chosenCrop.dx, chosenCrop.dy, robot, visibleObstacles);
        return {
          action: Actions.move(mv.dx, mv.dy),
          message: {
            type: "claim",
            robotId: robot.id,
            cropId: chosenCrop.id,
            dist: chosenCrop.dist
          }
        };
      }

      // ── Known crops search from spatial memory ────────────────
      if (memory.cropMemory.size > 0) {
        let bestCandidate = null;
        let bestScore = Infinity;

        for (const [cid, cm] of memory.cropMemory.entries()) {
          const peerClaim = peerClaims.get(cid);
          if (peerClaim && peerClaim.dist < 80) continue;

          const d = Math.hypot(cm.x - robot.x, cm.y - robot.y);
          if (canAffordTrip(d, cm.x, cm.y)) {
            const u = cm.urgency || 0.4;
            const score = d - Math.pow(u, 2.0) * 350;
            if (score < bestScore) {
              bestScore = score;
              bestCandidate = { id: cid, dist: d, dx: cm.x - robot.x, dy: cm.y - robot.y, ...cm };
            }
          }
        }

        if (bestCandidate) {
          memory.claimedCrop = bestCandidate.id;
          memory.idleSteps = 0;
          Board.post({
            type: "claim",
            robotId: robot.id,
            cropId: bestCandidate.id,
            dist: bestCandidate.dist,
            cropX: bestCandidate.x,
            cropY: bestCandidate.y,
            urgency: bestCandidate.urgency
          });
          const mv = avoidObstacles(bestCandidate.dx, bestCandidate.dy, robot, visibleObstacles);
          return {
            action: Actions.move(mv.dx, mv.dy),
            message: {
              type: "claim",
              robotId: robot.id,
              cropId: bestCandidate.id,
              dist: bestCandidate.dist
            }
          };
        }
      }

      // ── Unload partial cargo if idle with no ripe crops anywhere ─
      if (robot.carrying > 0) {
        if (depot.dist <= 35) {
          memory.idleSteps = 0;
          return { action: Actions.unload() };
        }
        const mv = avoidObstacles(depot.dx, depot.dy, robot, visibleObstacles);
        memory.idleSteps = 0;
        return { action: Actions.move(mv.dx, mv.dy) };
      }

      // ══════════════════════════════════════════════════════════
      // RULE 5: Deadlock handling — stall detector + random backoff
      //
      // If the robot has been idle for N consecutive steps, it
      // moves in a random direction to break potential deadlocks
      // (e.g., two robots blocking each other, or stuck near an
      // obstacle). Pure local counter — no communication.
      //
      // Uses: memory.idleSteps (local counter only).
      // ══════════════════════════════════════════════════════════

      const STALL_THRESHOLD = 25; // consecutive idle ticks before backoff

      memory.idleSteps = (memory.idleSteps || 0) + 1;

      if (memory.idleSteps >= STALL_THRESHOLD) {
        const angle = ((cycle * 7 + robot.id * 137) % 360) * (Math.PI / 180);
        const backoffDist = 40 + (cycle % 30);
        const bx = Math.cos(angle) * backoffDist;
        const by = Math.sin(angle) * backoffDist;
        memory.idleSteps = 0; // reset after backoff
        const mv = avoidObstacles(bx, by, robot, visibleObstacles);
        return { action: Actions.move(mv.dx, mv.dy) };
      }

      // ── Dispersed Field Exploration (Sector Patrol) ───────────
      // Instead of all 6 clustering at center, each roams its assigned quadrant
      const pt = PATROL_SECTORS[robot.id % PATROL_SECTORS.length];
      const pDx = pt.x - robot.x;
      const pDy = pt.y - robot.y;
      const pDist = Math.hypot(pDx, pDy);

      if (pDist > 40) {
        const mv = avoidObstacles(pDx, pDy, robot, visibleObstacles);
        return { action: Actions.move(mv.dx, mv.dy) };
      }

      // Orbit sweep around sector waypoint to maintain dynamic sensor coverage
      const sweepAngle = ((cycle * 3 + robot.id * 70) % 360) * (Math.PI / 180);
      const swDx = Math.cos(sweepAngle) * 45;
      const swDy = Math.sin(sweepAngle) * 45;
      const mv = avoidObstacles(swDx, swDy, robot, visibleObstacles);
      return { action: Actions.move(mv.dx, mv.dy) };
    }

    // ── Reservation ledger helpers ──────────────────────────────
    _processInbox(inbox, selfId) {
      for (const msg of inbox) {
        if (msg.type === "reserve") {
          this._addReservation(msg.chargerId, msg.robotId);
        } else if (msg.type === "release") {
          this._removeReservation(msg.chargerId, msg.robotId);
        }
      }
    }

    _addReservation(chargerId, robotId) {
      if (!this._reservations.has(chargerId)) {
        this._reservations.set(chargerId, new Set());
      }
      this._reservations.get(chargerId).add(robotId);
    }

    _removeReservation(chargerId, robotId) {
      if (this._reservations.has(chargerId)) {
        this._reservations.get(chargerId).delete(robotId);
      }
    }
  }

  return CoordinatedStrategy;
});
