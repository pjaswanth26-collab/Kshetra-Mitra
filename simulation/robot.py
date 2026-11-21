"""
Robot agent — full rewrite with:
  • Local-only observation (sense radius)
  • Task-auction bidding
  • Battery + emergency charging + load-balanced queue selection
  • Velocity-obstacle avoidance (moving obstacles + peers)
  • Hard separation push-apart (no overlap)
  • Pheromone read/write
  • Gossip/broadcast: share discovered crop clusters with nearby robots
  • Weather-aware speed adjustment
  • Carry capacity & depot deposit
"""
import math, random
from config import *


def dist(ax, ay, bx, by):
    return math.hypot(bx - ax, by - ay)


def normalize(dx, dy):
    l = math.hypot(dx, dy)
    if l < 1e-6:
        return 0.0, 0.0
    return dx / l, dy / l


class GossipMessage:
    """A short-lived tip a robot broadcasts about a crop cluster it spotted."""
    def __init__(self, cx, cy, count, ttl=120):
        self.cx    = cx
        self.cy    = cy
        self.count = count
        self.ttl   = ttl

    def tick(self):
        self.ttl -= 1
        return self.ttl > 0


class Robot:
    IDLE       = "idle"
    MOVING     = "moving_to_crop"
    HARVEST    = "harvesting"
    DEPOSITING = "depositing"
    CHARGING   = "charging"
    QUEUING    = "queuing"

    def __init__(self, rid, x, y, colour):
        self.rid     = rid
        self.x       = float(x)
        self.y       = float(y)
        self.colour  = colour
        self.battery = BATTERY_MAX
        self.state   = self.IDLE
        self.target_crop    = None
        self.target_charger = None
        self.carrying        = 0
        self.total_harvested = 0
        self.total_deposited = 0
        self.energy_used     = 0.0
        self.distance_traveled = 0.0
        self.path_history    = []
        self.flash_timer     = 0
        self.message_log     = []
        # Gossip
        self.gossip_inbox    = []          # GossipMessage list from peers
        self.gossip_timer    = 0
        self.known_clusters  = []          # (cx, cy) hints from gossip
        # Weather
        self.weather_slow    = 1.0         # updated each frame
        # Stats
        self.charge_cycles   = 0

    # ── Sensing ───────────────────────────────────────────────────────────────
    def sense_crops(self, crops):
        return [c for c in crops
                if c.alive and c.state == c.RIPE
                and dist(self.x, self.y, c.x, c.y) <= ROBOT_SENSE_RADIUS]

    def sense_obstacles(self, obstacles):
        return [o for o in obstacles
                if dist(self.x, self.y, o.x, o.y) <= ROBOT_SENSE_RADIUS + o.r + 15]

    def sense_robots(self, robots):
        return [r for r in robots
                if r.rid != self.rid
                and dist(self.x, self.y, r.x, r.y) <= ROBOT_SENSE_RADIUS]

    # ── Bidding ───────────────────────────────────────────────────────────────
    def bid(self, crop):
        d   = dist(self.x, self.y, crop.x, crop.y)
        bat = self.battery / BATTERY_MAX
        return (BID_W_DIST * d
                - BID_W_BATTERY * bat * 200
                - BID_W_RIPE * crop.urgency * 300)

    # ── Gossip ────────────────────────────────────────────────────────────────
    def broadcast_gossip(self, nearby_robots, visible_crops):
        """Share cluster info with robots in gossip range."""
        if not visible_crops:
            return
        # Centroid of visible ripe crops
        cx = sum(c.x for c in visible_crops) / len(visible_crops)
        cy = sum(c.y for c in visible_crops) / len(visible_crops)
        msg = GossipMessage(cx, cy, len(visible_crops))
        for r in nearby_robots:
            if dist(self.x, self.y, r.x, r.y) <= GOSSIP_RANGE:
                r.gossip_inbox.append(msg)

    def process_gossip(self):
        self.known_clusters = []
        new_inbox = []
        for msg in self.gossip_inbox:
            if msg.tick():
                self.known_clusters.append((msg.cx, msg.cy))
                new_inbox.append(msg)
        self.gossip_inbox = new_inbox

    # ── Avoidance ─────────────────────────────────────────────────────────────
    def compute_avoidance(self, obstacles):
        adx, ady = 0.0, 0.0
        for obs in obstacles:
            rel_x = obs.x - self.x
            rel_y = obs.y - self.y
            d     = math.hypot(rel_x, rel_y)
            combined_r = ROBOT_RADIUS + obs.r + 8
            if d < 1e-3:
                continue
            if d < combined_r * 2.8:
                w = max(0.0, 1.0 - d / (combined_r * 2.8))
                adx -= (rel_x / d) * w * 3.5
                ady -= (rel_y / d) * w * 3.5
        return normalize(adx, ady)

    def peer_repulsion(self, robots):
        dx, dy = 0.0, 0.0
        for r in robots:
            d = dist(self.x, self.y, r.x, r.y)
            if d < ROBOT_RADIUS * 3.2 and d > 0:
                w = 1.0 - d / (ROBOT_RADIUS * 3.2)
                dx += (self.x - r.x) / d * w * 2.0
                dy += (self.y - r.y) / d * w * 2.0
        return normalize(dx, dy)

    def hard_separate(self, robots):
        """Hard push-apart: resolve physical overlap instantly."""
        for r in robots:
            d = dist(self.x, self.y, r.x, r.y)
            min_d = ROBOT_RADIUS * 2 + 2
            if 0 < d < min_d:
                push = (min_d - d) / 2.0
                nx   = (self.x - r.x) / d
                ny   = (self.y - r.y) / d
                self.x += nx * push
                self.y += ny * push

    # ── Movement ──────────────────────────────────────────────────────────────
    def move_toward(self, tx, ty, obstacles, robots, weather, speed_mult=1.0):
        dx = tx - self.x
        dy = ty - self.y
        d  = math.hypot(dx, dy)
        if d < 8.0:
            return True

        ndx, ndy = dx / d, dy / d
        av  = self.compute_avoidance(obstacles)
        pr  = self.peer_repulsion(robots)

        goal_w = 0.30
        av_w   = 0.50
        pr_w   = 0.20

        fdx = ndx * goal_w + av[0] * av_w + pr[0] * pr_w
        fdy = ndy * goal_w + av[1] * av_w + pr[1] * pr_w
        fdx, fdy = normalize(fdx, fdy)

        # Weather effect
        wfac = weather.speed_factor_at(self.x, self.y)
        wpx, wpy = weather.wind_push_at(self.x, self.y)
        self.weather_slow = wfac

        spd = ROBOT_SPEED * speed_mult * wfac
        self.x += fdx * spd + wpx
        self.y += fdy * spd + wpy

        # Clamp
        self.x = max(ROBOT_RADIUS, min(FIELD_W - ROBOT_RADIUS, self.x))
        self.y = max(ROBOT_RADIUS, min(SCREEN_H - ROBOT_RADIUS, self.y))

        drain = BATTERY_DRAIN * speed_mult
        self.battery -= drain
        self.energy_used += drain
        self.distance_traveled += spd

        self.path_history.append((int(self.x), int(self.y)))
        if len(self.path_history) > 30:
            self.path_history.pop(0)

        return False

    # ── Main update ───────────────────────────────────────────────────────────
    def update(self, crops, chargers, obstacles, robots, pheromone, weather, stats):
        self.flash_timer = max(0, self.flash_timer - 1)

        nearby_obs  = self.sense_obstacles(obstacles)
        nearby_robs = self.sense_robots(robots)
        visible_crops = self.sense_crops(crops)

        # Gossip
        self.process_gossip()
        self.gossip_timer += 1
        if self.gossip_timer >= GOSSIP_INTERVAL and visible_crops:
            self.broadcast_gossip(nearby_robs, visible_crops)
            self.gossip_timer = 0

        # Pheromone: deposit repulsion near obstacles
        for obs in nearby_obs:
            if dist(self.x, self.y, obs.x, obs.y) < ROBOT_RADIUS + obs.r + 20:
                pheromone.deposit(self.x, self.y, 1, PHER_REPULSE)

        # Emergency
        if self.battery <= BATTERY_CRITICAL and self.state not in (self.CHARGING, self.QUEUING):
            self._seek_charger(chargers, reason="CRIT")

        # FSM
        if self.state == self.IDLE:
            self._idle(crops, chargers, pheromone)
        elif self.state == self.MOVING:
            self._moving(crops, chargers, obstacles, robots, weather, nearby_obs)
        elif self.state == self.HARVEST:
            self._harvest(pheromone, stats)
        elif self.state == self.DEPOSITING:
            self._deposit(obstacles, robots, weather, stats)
        elif self.state in (self.CHARGING, self.QUEUING):
            self._charge(chargers, obstacles, robots, weather)

        # Idle drain
        if self.state == self.IDLE:
            self.battery -= BATTERY_DRAIN_IDLE
            self.energy_used += BATTERY_DRAIN_IDLE

        self.battery = max(0.0, min(BATTERY_MAX, self.battery))

        # Hard separation
        self.hard_separate(nearby_robs)
        self.x = max(ROBOT_RADIUS, min(FIELD_W - ROBOT_RADIUS, self.x))
        self.y = max(ROBOT_RADIUS, min(SCREEN_H - ROBOT_RADIUS, self.y))

    # ── FSM behaviours ────────────────────────────────────────────────────────
    def _idle(self, crops, chargers, pheromone):
        if self.carrying >= CARRY_CAPACITY:
            self.state = self.DEPOSITING
            return
        if self.battery <= BATTERY_LOW:
            self._seek_charger(chargers)
            return
        # Pheromone wander: gentle drift toward attraction gradient
        # (auction will assign specific target; gradient just biases idle wander)
        self.state = self.IDLE

    def _moving(self, crops, chargers, obstacles, robots, weather, nearby_obs):
        if self.target_crop is None or not self.target_crop.alive \
                or self.target_crop.state != self.target_crop.RIPE:
            self.target_crop = None
            self.state = self.IDLE
            return
        if self.battery <= BATTERY_LOW:
            self._seek_charger(chargers)
            return
        arrived = self.move_toward(self.target_crop.x, self.target_crop.y,
                                   obstacles, robots, weather)
        if arrived:
            self.state = self.HARVEST

    def _harvest(self, pheromone, stats):
        if self.target_crop is None or not self.target_crop.alive \
                or self.target_crop.state != self.target_crop.RIPE:
            self.target_crop = None
            self.state = self.IDLE
            return
        self.target_crop.alive = False
        self.carrying += 1
        self.total_harvested += 1
        pheromone.deposit(self.x, self.y, 0, PHER_DEPOSIT)
        self.flash_timer = 15
        self._log(f"Harvested #{self.total_harvested}")
        self.target_crop = None
        self.state = self.DEPOSITING if self.carrying >= CARRY_CAPACITY else self.IDLE

    def _deposit(self, obstacles, robots, weather, stats):
        tx = DEPOT_RECT_X + DEPOT_RECT_W // 2
        ty = DEPOT_RECT_Y + DEPOT_RECT_H // 2
        arrived = self.move_toward(tx, ty, obstacles, robots, weather)
        if arrived:
            stats['deposited'] += self.carrying
            self.total_deposited += self.carrying
            self._log(f"Deposited {self.carrying} crops")
            self.carrying = 0
            self.state = self.IDLE

    def _charge(self, chargers, obstacles, robots, weather):
        if self.target_charger is None:
            self._seek_charger(chargers)
            return
        cs = self.target_charger
        d  = dist(self.x, self.y, cs.x, cs.y)
        if d > CHARGER_RADIUS + 6:
            self.move_toward(cs.x, cs.y, obstacles, robots, weather, speed_mult=0.85)
            self.state = self.QUEUING
        else:
            if cs.request(self.rid):
                self.state = self.CHARGING
                self.battery += BATTERY_CHARGE_RATE
            else:
                self.state = self.QUEUING
        if self.battery >= 86.0:
            cs.release(self.rid)
            self.target_charger = None
            self.charge_cycles += 1
            self.state = self.IDLE
            self._log("Fully charged!")

    def _seek_charger(self, chargers, reason="LOW"):
        best, best_score = None, float('inf')
        for cs in chargers:
            d     = dist(self.x, self.y, cs.x, cs.y)
            score = d + cs.total_load() * 130
            if score < best_score:
                best_score = score
                best = cs
        if best:
            if self.target_charger and self.target_charger != best:
                self.target_charger.release(self.rid)
            self.target_charger = best
            self.state = self.QUEUING
            self._log(f"→ C{best.idx+1} [{reason}]")

    def _log(self, msg):
        self.message_log.append(msg)
        if len(self.message_log) > 6:
            self.message_log.pop(0)
