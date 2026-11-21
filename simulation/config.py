"""
Configuration constants for Kshetra Mitra — Swarm Field Simulation
"""

# ─── Window & Grid ───────────────────────────────────────────────────────────
SCREEN_W        = 1420
SCREEN_H        = 820
FIELD_W         = 980   # left panel: field
PANEL_W         = 440   # right panel: dashboard
FPS             = 60

CELL_SIZE       = 28
COLS            = FIELD_W  // CELL_SIZE
ROWS            = SCREEN_H // CELL_SIZE

# ─── Robots ──────────────────────────────────────────────────────────────────
NUM_ROBOTS          = 6
ROBOT_SPEED         = 1.9          # pixels per frame (base)
ROBOT_RADIUS        = 10
ROBOT_SENSE_RADIUS  = 130          # local observation radius (pixels)
BATTERY_MAX         = 100.0
BATTERY_DRAIN       = 0.040        # per frame while moving
BATTERY_DRAIN_IDLE  = 0.008        # per frame while idle
BATTERY_CHARGE_RATE = 0.40         # per frame at charger
BATTERY_LOW         = 28.0         # threshold → seek charger
BATTERY_CRITICAL    = 10.0         # threshold → emergency charge
CARRY_CAPACITY      = 4            # crops per trip before must deposit

# ─── Charging Stations ───────────────────────────────────────────────────────
NUM_CHARGERS        = 3
CHARGER_RADIUS      = 18
CHARGER_SLOTS       = 2            # simultaneous robots per charger

# ─── Crops ───────────────────────────────────────────────────────────────────
NUM_CROPS_INIT      = 55
CROP_RADIUS         = 7
CROP_GROW_TIME      = 380
CROP_RIPE_WINDOW    = 850
CROP_RESPAWN_RATE   = 0.003
CROP_MAX_ON_FIELD   = 72

# ─── Moving Obstacles ────────────────────────────────────────────────────────
NUM_OBSTACLES       = 7
OBS_RADIUS          = 14
OBS_SPEED_MIN       = 0.4
OBS_SPEED_MAX       = 1.1

# ─── Weather ─────────────────────────────────────────────────────────────────
WEATHER_INTERVAL    = 1800         # frames between weather events
WEATHER_DURATION    = 600          # frames a weather event lasts
WIND_SLOW_FACTOR    = 0.55         # speed multiplier inside wind zone
RAIN_SLOW_FACTOR    = 0.70         # speed multiplier inside rain zone
WEATHER_ZONE_R      = 180          # radius of weather zone (pixels)

# ─── Pheromone Map ───────────────────────────────────────────────────────────
PHER_DECAY          = 0.993
PHER_DEPOSIT        = 45.0
PHER_REPULSE        = 25.0
PHER_GRID_SCALE     = 4

# ─── Task Auction ─────────────────────────────────────────────────────────────
AUCTION_INTERVAL    = 40
BID_W_DIST          = 1.0
BID_W_BATTERY       = 0.65
BID_W_RIPE          = 0.45

# ─── Gossip / Broadcast ───────────────────────────────────────────────────────
GOSSIP_RANGE        = 180          # pixels within which robots share info
GOSSIP_INTERVAL     = 60           # frames between gossip broadcasts

# ─── Deposit Zone (Dhanya Kosh) ───────────────────────────────────────────────
DEPOT_RECT_X        = FIELD_W - 78
DEPOT_RECT_Y        = 10
DEPOT_RECT_W        = 68
DEPOT_RECT_H        = 62

# ─── Neutral Palette (Precision Aerospace & Dark Obsidian) ────────────────────
from ui.colors import *

