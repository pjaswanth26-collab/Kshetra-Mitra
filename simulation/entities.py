"""
Entities: Crop, ChargingStation, Obstacle, PheromoneMap, WeatherSystem
"""
import math, random
import numpy as np
from config import *


# ─────────────────────────────────────────────────────────────────────────────
class Crop:
    GROWING   = "growing"
    RIPE      = "ripe"
    OVERRIPE  = "overripe"

    def __init__(self, x, y):
        self.x     = float(x)
        self.y     = float(y)
        self.age   = 0
        self.state = self.GROWING
        self.alive = True
        self._counted = False
        self.grow_time = CROP_GROW_TIME + random.randint(-60, 60)
        self.ripe_time = CROP_RIPE_WINDOW + random.randint(-120, 120)
        self.ripe_at   = None

    def update(self):
        if not self.alive:
            return
        self.age += 1
        if self.state == self.GROWING and self.age >= self.grow_time:
            self.state   = self.RIPE
            self.ripe_at = self.age
        elif self.state == self.RIPE and (self.age - self.ripe_at) >= self.ripe_time:
            self.state = self.OVERRIPE
            self.alive = False

    @property
    def urgency(self):
        """0→1; 1 = just about to overripe."""
        if self.state != self.RIPE or self.ripe_at is None:
            return 0.0
        elapsed = self.age - self.ripe_at
        return min(1.0, elapsed / max(1, self.ripe_time))

    def colour(self):
        if self.state == self.GROWING:
            t = min(1.0, self.age / max(1, self.grow_time))
            return tuple(int(C_CROP_SEED[i] + (C_CROP_RIPE[i] - C_CROP_SEED[i]) * t)
                         for i in range(3))
        elif self.state == self.RIPE:
            t = self.urgency
            return tuple(int(C_CROP_RIPE[i] + (C_CROP_OVERRIPE[i] - C_CROP_RIPE[i]) * t)
                         for i in range(3))
        return C_CROP_OVERRIPE

    def radius(self):
        if self.state == self.GROWING:
            return max(3, int(CROP_RADIUS * min(1.0, self.age / max(1, self.grow_time))))
        return CROP_RADIUS


# ─────────────────────────────────────────────────────────────────────────────
class ChargingStation:
    def __init__(self, x, y, idx):
        self.x       = float(x)
        self.y       = float(y)
        self.idx     = idx
        self.queue   = []
        self.slots   = []
        self.total_charge_sessions = 0

    @property
    def busy(self):
        return len(self.slots) >= CHARGER_SLOTS

    def total_load(self):
        return len(self.slots) + len(self.queue)

    def request(self, robot_id):
        if robot_id in self.slots:
            return True
        if robot_id not in self.queue:
            if len(self.slots) < CHARGER_SLOTS:
                self.slots.append(robot_id)
                self.total_charge_sessions += 1
                return True
            else:
                self.queue.append(robot_id)
                return False
        return False

    def release(self, robot_id):
        if robot_id in self.slots:
            self.slots.remove(robot_id)
            if self.queue:
                next_r = self.queue.pop(0)
                self.slots.append(next_r)
        elif robot_id in self.queue:
            self.queue.remove(robot_id)

    def is_charging(self, robot_id):
        return robot_id in self.slots


# ─────────────────────────────────────────────────────────────────────────────
class Obstacle:
    def __init__(self):
        margin = 60
        self.x   = float(random.randint(margin, FIELD_W - margin))
        self.y   = float(random.randint(margin, SCREEN_H - margin))
        angle    = random.uniform(0, 2 * math.pi)
        speed    = random.uniform(OBS_SPEED_MIN, OBS_SPEED_MAX)
        self.vx  = math.cos(angle) * speed
        self.vy  = math.sin(angle) * speed
        self.r   = OBS_RADIUS
        self.hue_offset = random.randint(0, 60)

    def update(self):
        self.x += self.vx
        self.y += self.vy
        if self.x - self.r < 0:
            self.x = self.r;         self.vx = abs(self.vx)
        if self.x + self.r > FIELD_W:
            self.x = FIELD_W - self.r; self.vx = -abs(self.vx)
        if self.y - self.r < 0:
            self.y = self.r;         self.vy = abs(self.vy)
        if self.y + self.r > SCREEN_H:
            self.y = SCREEN_H - self.r; self.vy = -abs(self.vy)


# ─────────────────────────────────────────────────────────────────────────────
class PheromoneMap:
    """
    Channel 0: attraction (deposited at harvest sites)
    Channel 1: repulsion  (deposited near obstacle close-calls)
    """
    def __init__(self):
        pw = FIELD_W  // PHER_GRID_SCALE + 2
        ph = SCREEN_H // PHER_GRID_SCALE + 2
        self.grid = np.zeros((ph, pw, 2), dtype=np.float32)
        self._surface_cache = None

    def deposit(self, x, y, channel, amount):
        gx = int(x // PHER_GRID_SCALE)
        gy = int(y // PHER_GRID_SCALE)
        h, w = self.grid.shape[:2]
        if 0 <= gx < w and 0 <= gy < h:
            self.grid[gy, gx, channel] = min(255.0,
                                              self.grid[gy, gx, channel] + amount)
        self._surface_cache = None  # invalidate cache

    def sample(self, x, y, channel):
        gx = int(x // PHER_GRID_SCALE)
        gy = int(y // PHER_GRID_SCALE)
        h, w = self.grid.shape[:2]
        gx = max(0, min(gx, w - 1))
        gy = max(0, min(gy, h - 1))
        return float(self.grid[gy, gx, channel])

    def gradient(self, x, y, channel):
        gx = int(x // PHER_GRID_SCALE)
        gy = int(y // PHER_GRID_SCALE)
        h, w = self.grid.shape[:2]
        def v(r, c):
            return float(self.grid[max(0, min(r, h-1)), max(0, min(c, w-1)), channel])
        dx = v(gy, gx + 1) - v(gy, gx - 1)
        dy = v(gy + 1, gx) - v(gy - 1, gx)
        return dx, dy

    def decay(self):
        self.grid *= PHER_DECAY
        self._surface_cache = None

    def to_numpy_rgb(self):
        """Return H×W×3 uint8 for rendering."""
        attract = np.clip(self.grid[:, :, 0], 0, 255).astype(np.uint8)
        repulse = np.clip(self.grid[:, :, 1], 0, 255).astype(np.uint8)
        rgb = np.zeros((*self.grid.shape[:2], 3), dtype=np.uint8)
        rgb[:, :, 1] = attract          # green = attraction
        rgb[:, :, 0] = repulse          # red   = repulsion
        return rgb


# ─────────────────────────────────────────────────────────────────────────────
class WeatherZone:
    """A weather event (wind or rain) covering a circular area of the field."""
    WIND = "wind"
    RAIN = "rain"

    def __init__(self, frame):
        self.kind      = random.choice([self.WIND, self.RAIN])
        self.x         = float(random.randint(WEATHER_ZONE_R, FIELD_W - WEATHER_ZONE_R))
        self.y         = float(random.randint(WEATHER_ZONE_R, SCREEN_H - WEATHER_ZONE_R))
        self.r         = WEATHER_ZONE_R + random.randint(-40, 40)
        self.start     = frame
        self.duration  = WEATHER_DURATION + random.randint(-120, 120)
        # Wind has a drift direction that pushes robots slightly off course
        angle          = random.uniform(0, 2 * math.pi)
        self.wind_dx   = math.cos(angle) * 0.4
        self.wind_dy   = math.sin(angle) * 0.4

    def active(self, frame):
        return (frame - self.start) < self.duration

    def alpha(self, frame):
        """0→1 opacity for fade-in/out."""
        age    = frame - self.start
        fade   = 60
        if age < fade:
            return age / fade
        remaining = self.duration - age
        if remaining < fade:
            return max(0.0, remaining / fade)
        return 1.0

    def speed_factor(self):
        return WIND_SLOW_FACTOR if self.kind == self.WIND else RAIN_SLOW_FACTOR

    def contains(self, x, y):
        return math.hypot(x - self.x, y - self.y) <= self.r


class WeatherSystem:
    def __init__(self):
        self.zones         = []
        self._next_event   = WEATHER_INTERVAL + random.randint(-300, 300)

    def update(self, frame):
        # Spawn new event?
        if frame >= self._next_event:
            self.zones.append(WeatherZone(frame))
            self._next_event = frame + WEATHER_INTERVAL + random.randint(-200, 200)
        # Remove expired
        self.zones = [z for z in self.zones if z.active(frame)]

    def speed_factor_at(self, x, y):
        """Return the worst (minimum) speed factor at a point."""
        factor = 1.0
        for z in self.zones:
            if z.contains(x, y):
                factor = min(factor, z.speed_factor())
        return factor

    def wind_push_at(self, x, y):
        """Return (dx, dy) wind push at a point."""
        wx, wy = 0.0, 0.0
        for z in self.zones:
            if z.kind == z.WIND and z.contains(x, y):
                wx += z.wind_dx
                wy += z.wind_dy
        return wx, wy
