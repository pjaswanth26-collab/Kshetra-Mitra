"""Headless integration test — 1500 simulation frames."""
import os, sys, math, random
os.environ['SDL_VIDEODRIVER'] = 'dummy'
os.environ['SDL_AUDIODRIVER'] = 'dummy'
sys.path.insert(0, os.path.dirname(__file__))

import pygame
pygame.init()

from config   import *
from entities import Crop, ChargingStation, Obstacle, PheromoneMap, WeatherSystem
from robot    import Robot
from auction  import AuctionCoordinator

chargers = [
    ChargingStation(200, 660, 0),
    ChargingStation(490, 115, 1),
    ChargingStation(784, 660, 2),
]
spawn_pts = [
    (FIELD_W*0.15, SCREEN_H*0.25),
    (FIELD_W*0.50, SCREEN_H*0.15),
    (FIELD_W*0.80, SCREEN_H*0.30),
    (FIELD_W*0.20, SCREEN_H*0.70),
    (FIELD_W*0.55, SCREEN_H*0.65),
    (FIELD_W*0.75, SCREEN_H*0.70),
]
robots = [
    Robot(i, spawn_pts[i][0] + random.uniform(-15,15),
             spawn_pts[i][1] + random.uniform(-15,15),
          ROBOT_COLOURS[i])
    for i in range(NUM_ROBOTS)
]
for r in robots:
    r.battery = BATTERY_MAX - random.uniform(0, 20)

crops = []
for _ in range(NUM_CROPS_INIT):
    x, y = random.randint(50, 900), random.randint(50, 780)
    c = Crop(x, y)
    if random.random() < 0.65:
        c.state   = c.RIPE
        c.age     = c.grow_time + random.randint(0, c.ripe_time // 2)
        c.ripe_at = c.grow_time
    crops.append(c)

obstacles = [Obstacle() for _ in range(NUM_OBSTACLES)]
pm        = PheromoneMap()
weather   = WeatherSystem()
auction   = AuctionCoordinator()
stats     = {'deposited': 0, 'total_harvested': 0, 'total_lost': 0}

for f in range(3000):
    for c in crops:
        c.update()
    for c in crops:
        if c.state == c.OVERRIPE and not c._counted:
            c._counted = True
            stats['total_lost'] += 1
    crops = [c for c in crops if c.alive or c.state == c.GROWING]
    if len(crops) < CROP_MAX_ON_FIELD and random.random() < CROP_RESPAWN_RATE:
        x, y = random.randint(50, 900), random.randint(50, 780)
        crops.append(Crop(x, y))
    for o in obstacles:
        o.update()
    weather.update(f)
    pm.decay()
    auction.run(robots, crops, f)
    for r in robots:
        r.update(crops, chargers, obstacles, robots, pm, weather, stats)
    stats['total_harvested'] = sum(r.total_harvested for r in robots)

print("=== 1500-frame headless test PASSED ===")
print("Harvested :", stats['total_harvested'])
print("Deposited :", stats['deposited'])
print("Lost      :", stats['total_lost'])
total = stats['total_harvested'] + stats['total_lost']
eff   = stats['total_harvested'] / max(1, total)
print(f"Efficiency: {eff*100:.1f}%")
print("States    :", [r.state for r in robots])
print("Gossip    :", [len(r.known_clusters) for r in robots])
print("Weather   :", len(weather.zones), "active zones")
print("Charges   :", [r.charge_cycles for r in robots])
