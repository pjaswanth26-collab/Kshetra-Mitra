"""
Kshetra Mitra — Main Simulation Entry Point
Precision Aerospace & Agronomic Swarm UI
Pixel-perfect alignment with high-fidelity reference UI.

Controls:
  P          → Pause / Resume
  +  / -     → Speed up / slow down (×1–×8)
  O          → Toggle pheromone overlay
  R          → Respawn 10 ripe crops instantly
  ESC / Q    → Quit + save CSV report
"""

import sys, math, random, os, csv, datetime
os.chdir(os.path.dirname(os.path.abspath(__file__)))

import pygame
import numpy as np

from config    import *
from entities  import Crop, ChargingStation, Obstacle, PheromoneMap, WeatherSystem
from robot     import Robot
from auction   import AuctionCoordinator
from dashboard import Dashboard


# ─── Viewport Constants ───────────────────────────────────────────────────────
FIELD_VIEW_X = 70
FIELD_VIEW_Y = 52
FIELD_VIEW_W = 896
FIELD_VIEW_H = 754
MARGIN       = 24


def to_screen(x, y):
    """Map simulation coordinate space to on-screen field viewport."""
    sx = (FIELD_VIEW_W - 2 * MARGIN) / max(1, FIELD_W)
    sy = (FIELD_VIEW_H - 2 * MARGIN) / max(1, SCREEN_H)
    return int(FIELD_VIEW_X + MARGIN + x * sx), int(FIELD_VIEW_Y + MARGIN + y * sy)


def to_dist(d):
    """Scale simulation radius/distance to on-screen pixels."""
    sx = (FIELD_VIEW_W - 2 * MARGIN) / max(1, FIELD_W)
    return max(1, int(d * sx))


# ─── Helpers ──────────────────────────────────────────────────────────────────
def rand_field_pos(margin=40):
    return (random.randint(margin, FIELD_W - margin),
            random.randint(margin, SCREEN_H - margin))


def spawn_ripe_crops(n):
    crops = []
    for _ in range(n):
        x, y = rand_field_pos(30)
        c = Crop(x, y)
        c.state   = c.RIPE
        c.age     = c.grow_time
        c.ripe_at = c.grow_time
        crops.append(c)
    return crops


def save_report(stats, robots, frame):
    ts  = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    path = os.path.join(os.path.dirname(__file__), f"../report_{ts}.csv")
    path = os.path.abspath(path)
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Metric", "Value"])
        w.writerow(["Total Frames", frame])
        w.writerow(["Crops Deposited", stats['deposited']])
        w.writerow(["Crops Harvested", stats['total_harvested']])
        w.writerow(["Crops Lost", stats['total_lost']])
        eff = stats['total_harvested'] / max(1, stats['total_harvested'] + stats['total_lost'])
        w.writerow(["Efficiency %", f"{eff*100:.1f}"])
        w.writerow([])
        w.writerow(["Robot", "Harvested", "Deposited", "Energy", "Distance", "ChargeCycles"])
        for r in robots:
            w.writerow([f"R{r.rid+1}", r.total_harvested, r.total_deposited,
                        f"{r.energy_used:.1f}", f"{r.distance_traveled:.0f}",
                        r.charge_cycles])
    print(f"[Report saved] {path}")


# ─── Field Renderer ───────────────────────────────────────────────────────────
def draw_field(surf, crops, chargers, obstacles, robots, pheromone,
               weather, show_overlay, fonts, frame):

    ui_font = "segoeui" if "segoeui" in pygame.font.get_fonts() else "trebuchetms"
    if ui_font not in pygame.font.get_fonts():
        ui_font = "arial"

    font_lbl = pygame.font.SysFont(ui_font, 11, bold=True)
    font_hud = pygame.font.SysFont(ui_font, 10)
    font_dock = pygame.font.SysFont("Consolas", 12, bold=True)

    # 1. Master rounded field container
    pygame.draw.rect(surf, C_FIELD_BG,
                     (FIELD_VIEW_X, FIELD_VIEW_Y, FIELD_VIEW_W, FIELD_VIEW_H),
                     border_radius=16)
    pygame.draw.rect(surf, C_FIELD_BORDER,
                     (FIELD_VIEW_X, FIELD_VIEW_Y, FIELD_VIEW_W, FIELD_VIEW_H),
                     1, border_radius=16)

    # 2. Subtle tactical grid lines
    grid_gap = 32
    for gx in range(FIELD_VIEW_X + grid_gap, FIELD_VIEW_X + FIELD_VIEW_W, grid_gap):
        pygame.draw.line(surf, C_GRID, (gx, FIELD_VIEW_Y + 1), (gx, FIELD_VIEW_Y + FIELD_VIEW_H - 2), 1)
    for gy in range(FIELD_VIEW_Y + grid_gap, FIELD_VIEW_Y + FIELD_VIEW_H, grid_gap):
        pygame.draw.line(surf, C_GRID, (FIELD_VIEW_X + 1, gy), (FIELD_VIEW_X + FIELD_VIEW_W - 2, gy), 1)

    # 3. Pheromone Map Overlay (Optional)
    if show_overlay:
        rgb = pheromone.to_numpy_rgb()
        psurf = pygame.surfarray.make_surface(np.transpose(rgb, (1, 0, 2)))
        psurf = pygame.transform.scale(psurf, (FIELD_VIEW_W - 20, FIELD_VIEW_H - 20))
        psurf.set_alpha(35)
        surf.blit(psurf, (FIELD_VIEW_X + 10, FIELD_VIEW_Y + 10))

    # 4. Atmospheric / Weather zones
    for z in weather.zones:
        alpha = int(z.alpha(frame) * 40)
        col   = C_WEATHER_WIND if z.kind == z.WIND else C_WEATHER_RAIN
        cx, cy = to_screen(z.x, z.y)
        r     = to_dist(z.r)
        ws    = pygame.Surface((r * 2, r * 2), pygame.SRCALPHA)
        pygame.draw.circle(ws, (*col, alpha), (r, r), r)
        pygame.draw.circle(ws, (*col, min(220, alpha + 30)), (r, r), r, 1)
        surf.blit(ws, (cx - r, cy - r))
        label = "GALE ZONE" if z.kind == z.WIND else "RAIN ZONE"
        lt    = font_hud.render(label, True, col)
        surf.blit(lt, (cx - lt.get_width() // 2, cy - r - 12))

    # 5. Resources (Crops)
    for crop in crops:
        if not crop.alive:
            continue
        cx, cy = to_screen(crop.x, crop.y)
        cr = to_dist(crop.radius())

        # Prime vibrant green dot
        pygame.draw.circle(surf, C_ACCENT_GREEN, (cx, cy), max(3, cr))

        # Soft halo for ripe crops
        if crop.state == crop.RIPE:
            pygame.draw.circle(surf, (150, 255, 180), (cx, cy), max(2, cr - 2), 1)
            if crop.urgency > 0.65:
                pulse_r = cr + 4
                ring_surf = pygame.Surface((pulse_r * 2, pulse_r * 2), pygame.SRCALPHA)
                ring_a = int(60 + 50 * crop.urgency)
                pygame.draw.circle(ring_surf, (*C_ACCENT_CRIT, ring_a), (pulse_r, pulse_r), pulse_r, 1)
                surf.blit(ring_surf, (cx - pulse_r, cy - pulse_r))

    # 6. Obstacles (Orange Hazard Rings with Center Core)
    for i, obs in enumerate(obstacles):
        ox, oy = to_screen(obs.x, obs.y)
        obr = to_dist(obs.r)

        # Distinguish: 4 are Threat (moving red) and 3 are Obstacles (orange static ring)
        is_threat = (i < 4)

        if is_threat:
            # Coral red circle
            pygame.draw.circle(surf, C_ACCENT_RED, (ox, oy), obr)
            # White velocity directional indicator pin
            l = math.hypot(obs.vx, obs.vy)
            if l > 0:
                nx, ny = obs.vx / l, obs.vy / l
                tip_x = int(ox + nx * (obr + 10))
                tip_y = int(oy + ny * (obr + 10))
                pygame.draw.line(surf, C_WHITE, (ox, oy), (tip_x, tip_y), 2)
                pygame.draw.circle(surf, C_WHITE, (tip_x, tip_y), 2)
        else:
            # Orange ring with center dot (Obstacle)
            pygame.draw.circle(surf, (30, 20, 10), (ox, oy), obr)
            pygame.draw.circle(surf, C_ACCENT_ORANGE, (ox, oy), obr, 2)
            pygame.draw.circle(surf, C_ACCENT_ORANGE, (ox, oy), 3)

    # 7. Charging Stations (Cyan Circular Docks C1, C2, C3 with Upward Arrow)
    for cs in chargers:
        cx, cy = to_screen(cs.x, cs.y)
        cr = to_dist(CHARGER_RADIUS)

        # Dark core + Cyan outer ring
        pygame.draw.circle(surf, C_CHARGER_BG, (cx, cy), cr)
        pygame.draw.circle(surf, C_ACCENT_CYAN, (cx, cy), cr, 2)

        # Upward arrow inside circle (↑)
        arrow_pts = [
            (cx, cy - 6),
            (cx - 4, cy - 1),
            (cx - 2, cy - 1),
            (cx - 2, cy + 6),
            (cx + 2, cy + 6),
            (cx + 2, cy - 1),
            (cx + 4, cy - 1),
        ]
        pygame.draw.polygon(surf, C_ACCENT_CYAN, arrow_pts)

        # Station ID underneath: C1, C2, C3
        dock_txt = font_dock.render(f"C{cs.idx + 1}", True, C_ACCENT_CYAN)
        surf.blit(dock_txt, (cx - dock_txt.get_width() // 2, cy + cr + 4))

    # 8. Robot Motion Trails
    for robot in robots:
        hist = robot.path_history
        n    = len(hist)
        if n < 2:
            continue
        for i, (tx, ty) in enumerate(hist):
            sx_t, sy_t = to_screen(tx, ty)
            a  = int(40 * i / n)
            tr = max(1, int(2 * i / n))
            ts = pygame.Surface((tr * 2 + 1, tr * 2 + 1), pygame.SRCALPHA)
            pygame.draw.circle(ts, (*robot.colour, a), (tr, tr), tr)
            surf.blit(ts, (sx_t - tr, sy_t - tr))

    # 9. Swarm Robots (Calibrated Telemetry Nodes)
    for robot in robots:
        rx, ry = to_screen(robot.x, robot.y)
        rr = to_dist(ROBOT_RADIUS)
        rsense = to_dist(ROBOT_SENSE_RADIUS)

        # Large faint sense radius (radar sweep)
        ss = pygame.Surface((rsense * 2, rsense * 2), pygame.SRCALPHA)
        pygame.draw.circle(ss, (*robot.colour, 18), (rsense, rsense), rsense)
        pygame.draw.circle(ss, (*robot.colour, 35), (rsense, rsense), rsense, 1)
        surf.blit(ss, (rx - rsense, ry - rsense))

        # Task vector to target crop
        if robot.target_crop and robot.target_crop.alive:
            tcx, tcy = to_screen(robot.target_crop.x, robot.target_crop.y)
            line_s = pygame.Surface((FIELD_VIEW_W, FIELD_VIEW_H), pygame.SRCALPHA)
            pygame.draw.line(line_s, (*robot.colour, 40),
                             (rx - FIELD_VIEW_X, ry - FIELD_VIEW_Y),
                             (tcx - FIELD_VIEW_X, tcy - FIELD_VIEW_Y), 1)
            surf.blit(line_s, (FIELD_VIEW_X, FIELD_VIEW_Y))

        # Robot chassis: Outer ring in robot color, dark core, center dot
        pygame.draw.circle(surf, (15, 20, 25), (rx, ry), rr)
        pygame.draw.circle(surf, robot.colour, (rx, ry), rr, 2)
        pygame.draw.circle(surf, robot.colour, (rx, ry), max(2, rr - 5))

        # Rover ID label below: R1..R6
        id_lbl = font_lbl.render(f"R{robot.rid + 1}", True, C_TEXT_PRI)
        surf.blit(id_lbl, (rx - id_lbl.get_width() // 2, ry + rr + 4))

    # 10. Bottom-Left Field HUD: Compass Rose & Scale Bar
    hud_y = FIELD_VIEW_Y + FIELD_VIEW_H - 28

    # Compass badge
    cmp_x = FIELD_VIEW_X + 28
    pygame.draw.circle(surf, (18, 24, 30), (cmp_x, hud_y), 13)
    pygame.draw.circle(surf, (35, 45, 56), (cmp_x, hud_y), 13, 1)
    # North arrow
    pts_n = [(cmp_x, hud_y - 7), (cmp_x - 3, hud_y + 2), (cmp_x + 3, hud_y + 2)]
    pygame.draw.polygon(surf, C_WHITE, pts_n)
    n_txt = font_hud.render("N", True, C_TEXT_SEC)
    surf.blit(n_txt, (cmp_x - n_txt.get_width() // 2, hud_y - 1))

    # Scale Bar
    sc_x = cmp_x + 22
    pygame.draw.line(surf, C_TEXT_MUTED, (sc_x, hud_y + 4), (sc_x + 48, hud_y + 4), 1)
    pygame.draw.line(surf, C_TEXT_MUTED, (sc_x, hud_y + 1), (sc_x, hud_y + 7), 1)
    pygame.draw.line(surf, C_TEXT_MUTED, (sc_x + 48, hud_y + 1), (sc_x + 48, hud_y + 7), 1)
    scale_lbl = font_hud.render("1 km", True, C_TEXT_SEC)
    surf.blit(scale_lbl, (sc_x + 54, hud_y - 2))


# ─── Main Simulation Loop ─────────────────────────────────────────────────────
def main():
    pygame.init()
    pygame.display.set_caption("Kshetra Mitra — Field Operations")
    screen = pygame.display.set_mode((SCREEN_W, SCREEN_H))
    clock  = pygame.time.Clock()

    ui_font = "segoeui" if "segoeui" in pygame.font.get_fonts() else "trebuchetms"
    if ui_font not in pygame.font.get_fonts():
        ui_font = "arial"
    font_sm = pygame.font.SysFont("Consolas", 13)
    font_md = pygame.font.SysFont(ui_font, 14)
    font_lg = pygame.font.SysFont(ui_font, 16, bold=True)

    # ── World Setup ───────────────────────────────────────────────────────────
    charger_positions = [
        (FIELD_W * 0.18, SCREEN_H * 0.80),
        (FIELD_W * 0.42, SCREEN_H * 0.18),
        (FIELD_W * 0.78, SCREEN_H * 0.82),
    ]
    chargers = [ChargingStation(x, y, i) for i, (x, y) in enumerate(charger_positions)]

    robot_spawn_positions = [
        (FIELD_W * 0.28, SCREEN_H * 0.28),
        (FIELD_W * 0.65, SCREEN_H * 0.28),
        (FIELD_W * 0.72, SCREEN_H * 0.32),
        (FIELD_W * 0.10, SCREEN_H * 0.58),
        (FIELD_W * 0.28, SCREEN_H * 0.62),
        (FIELD_W * 0.62, SCREEN_H * 0.82),
    ]
    robots = []
    for i in range(NUM_ROBOTS):
        rx, ry = robot_spawn_positions[i % len(robot_spawn_positions)]
        rx += random.uniform(-15, 15)
        ry += random.uniform(-15, 15)
        rx = max(ROBOT_RADIUS + 5, min(FIELD_W - ROBOT_RADIUS - 5, rx))
        ry = max(ROBOT_RADIUS + 5, min(SCREEN_H - ROBOT_RADIUS - 5, ry))
        r  = Robot(i, rx, ry, ROBOT_COLOURS[i % len(ROBOT_COLOURS)])
        r.battery = BATTERY_MAX - random.uniform(0, 15)
        robots.append(r)

    crops = []
    for _ in range(NUM_CROPS_INIT):
        x, y = rand_field_pos(30)
        c = Crop(x, y)
        if random.random() < 0.65:
            c.state   = c.RIPE
            c.age     = c.grow_time + random.randint(0, c.ripe_time // 2)
            c.ripe_at = c.grow_time
        crops.append(c)

    obstacles = [Obstacle() for _ in range(NUM_OBSTACLES)]
    pheromone = PheromoneMap()
    weather   = WeatherSystem()
    auction   = AuctionCoordinator()
    dashboard = Dashboard()

    stats = {'deposited': 0, 'total_harvested': 0, 'total_lost': 0}

    frame       = 0
    paused      = False
    speed_mult  = 1
    show_overlay= False

    running = True
    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN:
                if event.key in (pygame.K_ESCAPE, pygame.K_q):
                    running = False
                elif event.key == pygame.K_p:
                    paused = not paused
                elif event.key in (pygame.K_EQUALS, pygame.K_PLUS, pygame.K_KP_PLUS):
                    speed_mult = min(8, speed_mult + 1)
                elif event.key in (pygame.K_MINUS, pygame.K_KP_MINUS):
                    speed_mult = max(1, speed_mult - 1)
                elif event.key == pygame.K_o:
                    show_overlay = not show_overlay
                elif event.key == pygame.K_r:
                    crops.extend(spawn_ripe_crops(10))

        if not paused:
            for _ in range(speed_mult):
                frame += 1

                for crop in crops:
                    crop.update()
                for c in crops:
                    if c.state == c.OVERRIPE and not c._counted:
                        c._counted = True
                        stats['total_lost'] += 1
                crops = [c for c in crops if c.alive or c.state == c.GROWING]

                if len(crops) < CROP_MAX_ON_FIELD and random.random() < CROP_RESPAWN_RATE:
                    x, y = rand_field_pos(30)
                    crops.append(Crop(x, y))

                for obs in obstacles:
                    obs.update()

                weather.update(frame)
                pheromone.decay()
                auction.run(robots, crops, frame)

                for robot in robots:
                    robot.update(crops, chargers, obstacles, robots,
                                 pheromone, weather, stats)

                stats['total_harvested'] = sum(r.total_harvested for r in robots)
                dashboard.update(stats)

        # ── Render Frame ──────────────────────────────────────────────────────
        screen.fill(C_BG)

        # Field Viewport
        draw_field(screen, crops, chargers, obstacles, robots,
                   pheromone, weather, show_overlay, (font_sm, font_md), frame)

        # Telemetry Dashboard Deck
        dashboard.draw(screen, robots, chargers, stats, frame,
                       pheromone, obstacles, weather)

        # Pause / Speed Overlay
        if speed_mult > 1:
            bw, bh = 96, 26
            bx, by = FIELD_VIEW_X + FIELD_VIEW_W - bw - 14, FIELD_VIEW_Y + 14
            pygame.draw.rect(screen, (17, 24, 20), (bx, by, bw, bh), border_radius=6)
            pygame.draw.rect(screen, C_ACCENT_GREEN, (bx, by, bw, bh), 1, border_radius=6)
            spd = font_md.render(f"Speed: {speed_mult}x", True, C_ACCENT_GREEN)
            screen.blit(spd, (bx + (bw - spd.get_width()) // 2, by + 4))

        if paused:
            pw, ph = 280, 36
            px = FIELD_VIEW_X + (FIELD_VIEW_W - pw) // 2
            py = FIELD_VIEW_Y + (FIELD_VIEW_H - ph) // 2
            pygame.draw.rect(screen, (15, 20, 26), (px, py, pw, ph), border_radius=8)
            pygame.draw.rect(screen, C_ACCENT_AMBER, (px, py, pw, ph), 1, border_radius=8)
            ps  = font_lg.render("PAUSED — Press P to resume", True, C_TEXT_PRI)
            screen.blit(ps, (px + (pw - ps.get_width()) // 2, py + 8))

        pygame.display.flip()
        clock.tick(FPS)

    save_report(stats, robots, frame)
    pygame.quit()
    sys.exit()


if __name__ == "__main__":
    main()
