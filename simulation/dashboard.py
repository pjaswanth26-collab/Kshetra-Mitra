"""
Kshetra Mitra — Precision Aerospace & Agronomic Telemetry Dashboard
Pixel-perfect implementation of the reference UI design.
"""

import pygame
import math
from config import *
from ui.colors import *
from robot import Robot
from ui.glyphs import (
    draw_logo_apex,
    draw_glyph_map,
    draw_glyph_barchart,
    draw_glyph_gear,
    draw_glyph_sun,
    draw_glyph_pin,
    draw_glyph_chevron_down,
    draw_glyph_rover_car,
    draw_glyph_dock_warehouse,
)


def _rect(surf, col, x, y, w, h, r=0):
    pygame.draw.rect(surf, col, (int(x), int(y), int(w), int(h)), border_radius=r)


def _rect_outline(surf, col, x, y, w, h, r=0, width=1):
    pygame.draw.rect(surf, col, (int(x), int(y), int(w), int(h)), width, border_radius=r)


def _bar(surf, x, y, w, h, pct, col, bg=C_BAR_BG, r=2):
    _rect(surf, bg, x, y, w, h, r)
    fw = int(w * max(0.0, min(1.0, pct)))
    if fw > 0:
        _rect(surf, col, x, y, fw, h, r)


class Dashboard:
    def __init__(self):
        ui_font = "segoeui" if "segoeui" in pygame.font.get_fonts() else "trebuchetms"
        if ui_font not in pygame.font.get_fonts():
            ui_font = "arial"

        # Typography scale
        self.font_brand    = pygame.font.SysFont(ui_font, 12)
        self.font_title    = pygame.font.SysFont(ui_font, 17, bold=True)
        self.font_header   = pygame.font.SysFont(ui_font, 13, bold=True)
        self.font_ui       = pygame.font.SysFont(ui_font, 11)
        self.font_ui_bold  = pygame.font.SysFont(ui_font, 11, bold=True)
        self.font_ui_sm    = pygame.font.SysFont(ui_font, 10)
        self.font_ui_xs    = pygame.font.SysFont(ui_font, 9)

        # Tabular monospace numerals
        self.font_mono_xl  = pygame.font.SysFont("Consolas", 20, bold=True)
        self.font_mono_md  = pygame.font.SysFont("Consolas", 13, bold=True)
        self.font_mono_sm  = pygame.font.SysFont("Consolas", 11)

        self.eff_hist = [1.0]

    def update(self, stats):
        total = stats['total_harvested'] + stats['total_lost']
        eff   = stats['total_harvested'] / max(1, total) if total > 0 else 1.0
        self.eff_hist.append(eff)
        if len(self.eff_hist) > 150:
            self.eff_hist.pop(0)

    def draw_chrome(self, surf, frame):
        """Draw top navigation header bar and left sidebar rail."""
        # ── 1. Top Header Bar ────────────────────────────────────────────────
        _rect(surf, C_TOPBAR, 0, 0, SCREEN_W, 46)

        # Apex logo
        draw_logo_apex(surf, 26, 14, size=16, col=C_WHITE)

        # Vertical divider
        pygame.draw.line(surf, C_DIVIDER, (58, 14), (58, 30), 1)

        # "FIELD OPERATIONS" (spaced text)
        title_text = "F I E L D   O P E R A T I O N S"
        t_surf = self.font_brand.render(title_text, True, C_TEXT_SEC)
        surf.blit(t_surf, (72, 16))

        # Right side: ● LIVE pill
        live_x = SCREEN_W - 170
        live_w = 58
        live_h = 22
        live_y = 12
        _rect(surf, (14, 35, 23), live_x, live_y, live_w, live_h, r=11)
        _rect_outline(surf, (26, 67, 41), live_x, live_y, live_w, live_h, r=11)
        # Green pulsing dot
        pygame.draw.circle(surf, C_ACCENT_GREEN, (live_x + 12, live_y + 11), 3)
        live_txt = self.font_ui_bold.render("LIVE", True, C_ACCENT_GREEN)
        surf.blit(live_txt, (live_x + 22, live_y + 4))

        # Divider
        pygame.draw.line(surf, C_DIVIDER, (live_x + live_w + 12, 14), (live_x + live_w + 12, 30), 1)

        # Mission elapsed timer
        mins = frame // (60 * 60)
        secs = (frame // 60) % 60
        time_str = f"T {mins:02d}:{secs:02d}"
        time_surf = self.font_mono_md.render(time_str, True, C_TEXT_PRI)
        surf.blit(time_surf, (live_x + live_w + 22, 15))

        # ── 2. Left Navigation Rail ──────────────────────────────────────────
        sb_x = 16
        sb_y = 52
        sb_w = 44
        sb_h = SCREEN_H - sb_y - 14

        # Sleek vertical capsule
        _rect(surf, C_SIDEBAR_BG, sb_x, sb_y, sb_w, sb_h, r=16)
        _rect_outline(surf, C_SIDEBAR_BORDER, sb_x, sb_y, sb_w, sb_h, r=16)

        # Active indicator bar for Map icon on left edge
        _rect(surf, C_ACCENT_GREEN, sb_x, sb_y + 16, 3, 24, r=2)

        # Icons
        cx = sb_x + sb_w // 2
        draw_glyph_map(surf, cx + 1, sb_y + 28, col=C_ACCENT_GREEN, size=18)
        draw_glyph_barchart(surf, cx + 1, sb_y + 80, col=C_TEXT_MUTED)
        draw_glyph_gear(surf, cx + 1, sb_y + 132, col=C_TEXT_MUTED, r=7)

        # Subtle separator
        pygame.draw.line(surf, C_SIDEBAR_BORDER, (sb_x + 10, sb_y + 182), (sb_x + sb_w - 10, sb_y + 182), 1)

        # Bottom sun icon
        draw_glyph_sun(surf, cx + 1, sb_y + sb_h - 26, col=C_TEXT_MUTED, r=4)

    def draw(self, surf, robots, chargers, stats, frame,
             pheromone, obstacles, weather):
        """Draw the right dashboard panel matching reference image."""
        self.draw_chrome(surf, frame)

        px = 980
        pw = 424

        # ── Card 1: Mission Header KPI Card ──────────────────────────────────
        c1_y = 52
        c1_h = 116
        _rect(surf, C_CARD_BG, px, c1_y, pw, c1_h, r=14)
        _rect_outline(surf, C_CARD_BORDER, px, c1_y, pw, c1_h, r=14)

        # Left green vertical accent strip
        _rect(surf, C_ACCENT_GREEN, px, c1_y + 14, 3, 38, r=2)

        # Row 1: Title + Chevron
        title_surf = self.font_title.render("Kshetra Mitra", True, C_TEXT_PRI)
        surf.blit(title_surf, (px + 18, c1_y + 14))
        draw_glyph_chevron_down(surf, px + pw - 24, c1_y + 22, col=C_TEXT_MUTED)

        # Row 2: Location Pill + Efficiency Readout
        pill_x = px + 18
        pill_y = c1_y + 45
        pill_w = 112
        pill_h = 24
        _rect(surf, (19, 36, 26), pill_x, pill_y, pill_w, pill_h, r=12)
        _rect_outline(surf, (27, 66, 43), pill_x, pill_y, pill_w, pill_h, r=12)
        draw_glyph_pin(surf, pill_x + 12, pill_y + 11, col=C_ACCENT_GREEN)
        loc_txt = self.font_ui.render("Tavana Kosh", True, C_ACCENT_GREEN)
        surf.blit(loc_txt, (pill_x + 24, pill_y + 4))

        # Efficiency calculation
        total = stats['total_harvested'] + stats['total_lost']
        eff   = stats['total_harvested'] / max(1, total) if total > 0 else 1.0
        eff_pct = eff * 100

        if eff_pct < 40.0:
            eff_col = C_ACCENT_RED
            eff_status = "Critical"
        elif eff_pct < 75.0:
            eff_col = C_ACCENT_AMBER
            eff_status = "Moderate"
        else:
            eff_col = C_ACCENT_GREEN
            eff_status = "Optimal"

        # Big percentage readout on right
        pct_surf = self.font_mono_xl.render(f"{eff_pct:.1f}%", True, eff_col)
        stat_surf = self.font_ui.render(eff_status, True, eff_col)
        eff_rx = px + pw - 20
        surf.blit(stat_surf, (eff_rx - stat_surf.get_width(), pill_y + 5))
        surf.blit(pct_surf, (eff_rx - stat_surf.get_width() - pct_surf.get_width() - 8, pill_y + 1))

        # Row 3: Horizontal stats with dividers
        stats_y = c1_y + 84
        h_val = f"{stats['total_harvested']}" if stats['total_harvested'] > 0 else "—"
        s1 = f"Harvested:  {h_val}"
        s2 = f"Spoiled:  {stats['total_lost']}"
        s3 = f"Cycle:  # {frame}"

        t1 = self.font_ui_sm.render(s1, True, C_TEXT_SEC)
        t2 = self.font_ui_sm.render(s2, True, C_TEXT_SEC)
        t3 = self.font_ui_sm.render(s3, True, C_TEXT_SEC)

        surf.blit(t1, (px + 18, stats_y))
        pygame.draw.line(surf, C_DIVIDER, (px + 155, stats_y + 2), (px + 155, stats_y + 14), 1)
        surf.blit(t2, (px + 172, stats_y))
        pygame.draw.line(surf, C_DIVIDER, (px + 278, stats_y + 2), (px + 278, stats_y + 14), 1)
        surf.blit(t3, (px + 295, stats_y))

        # ── Card 2: Rover Telemetry Card ─────────────────────────────────────
        c2_y = 178
        c2_h = 368
        _rect(surf, C_CARD_BG, px, c2_y, pw, c2_h, r=14)
        _rect_outline(surf, C_CARD_BORDER, px, c2_y, pw, c2_h, r=14)

        # Header
        draw_glyph_rover_car(surf, px + 24, c2_y + 20, col=C_TEXT_PRI)
        c2_title = self.font_header.render("Rover Telemetry", True, C_TEXT_PRI)
        surf.blit(c2_title, (px + 36, c2_y + 13))

        # Status badge on right: ● 6 active
        act_x = px + pw - 76
        pygame.draw.circle(surf, C_ACCENT_GREEN, (act_x, c2_y + 20), 3)
        act_txt = self.font_ui.render(f"{len(robots)} active", True, C_ACCENT_GREEN)
        surf.blit(act_txt, (act_x + 8, c2_y + 14))

        # 6 Rover Rows
        row_y = c2_y + 44
        state_labels = {
            Robot.IDLE:       "Standby",
            Robot.MOVING:     "En Route",
            Robot.HARVEST:    "Harvest",
            Robot.DEPOSITING: "Docking",
            Robot.CHARGING:   "Charging",
            Robot.QUEUING:    "In Queue",
        }

        for i, robot in enumerate(robots):
            ry = row_y + i * 53

            # Left vertical indicator bar in robot colour
            _rect(surf, robot.colour, px + 10, ry + 2, 3, 30, r=2)

            # Rover ID (bold, in color)
            id_surf = self.font_ui_bold.render(f"R{robot.rid + 1}", True, robot.colour)
            surf.blit(id_surf, (px + 22, ry + 1))

            # State text
            st_text = state_labels.get(robot.state, "Active")
            st_surf = self.font_ui.render(st_text, True, C_TEXT_PRI)
            surf.blit(st_surf, (px + 52, ry + 1))

            # Subtext under ID/State: (coord) H:0 H:0 Charges:0
            mins_r = int((robot.distance_traveled // 60) % 60)
            secs_r = int(robot.distance_traveled % 60)
            sub_text = f"({mins_r}:{secs_r:02d})   H:{robot.total_harvested}  H:{robot.total_deposited}  Charges:{robot.charge_cycles}"
            if robot.carrying > 0:
                sub_text = f"Harvested: {robot.carrying}"
            sub_surf = self.font_ui_xs.render(sub_text, True, C_TEXT_MUTED)
            surf.blit(sub_surf, (px + 22, ry + 19))

            # Cargo indicator (middle)
            cargo_x = px + 208
            if robot.carrying == 0:
                # Hollow cross/plus glyph ⊕ 0/4
                pygame.draw.circle(surf, C_TEXT_MUTED, (cargo_x, ry + 8), 4, 1)
                pygame.draw.line(surf, C_TEXT_MUTED, (cargo_x - 3, ry + 8), (cargo_x + 3, ry + 8), 1)
                pygame.draw.line(surf, C_TEXT_MUTED, (cargo_x, ry + 5), (cargo_x, ry + 11), 1)
                c_txt = self.font_ui_sm.render(f"0/{CARRY_CAPACITY}", True, C_TEXT_MUTED)
                surf.blit(c_txt, (cargo_x + 9, ry + 2))
            else:
                # Green filled dots for cargo + text
                for p in range(CARRY_CAPACITY):
                    pip_col = C_ACCENT_GREEN if p < robot.carrying else (30, 42, 34)
                    pygame.draw.circle(surf, pip_col, (cargo_x + p * 8, ry + 8), 3)
                c_txt = self.font_ui_sm.render(f"{robot.carrying}/{CARRY_CAPACITY}", True, C_ACCENT_GREEN)
                surf.blit(c_txt, (cargo_x + CARRY_CAPACITY * 8 + 4, ry + 2))

            # Battery bar (right)
            bar_x = px + 288
            bar_w = 68
            bat_pct = max(0.0, min(1.0, robot.battery / BATTERY_MAX))
            bat_col = C_ACCENT_GREEN if bat_pct > 0.40 else (C_ACCENT_AMBER if bat_pct > 0.18 else C_ACCENT_RED)
            _bar(surf, bar_x, ry + 7, bar_w, 5, bat_pct, bat_col, bg=(26, 33, 42), r=2)

            # Battery percentage
            bat_txt = self.font_mono_sm.render(f"{int(robot.battery):>2}%", True, bat_col)
            surf.blit(bat_txt, (bar_x + bar_w + 10, ry + 2))

        # ── Card 3: Docking Bays Card ────────────────────────────────────────
        c3_y = 556
        c3_h = 110
        _rect(surf, C_CARD_BG, px, c3_y, pw, c3_h, r=14)
        _rect_outline(surf, C_CARD_BORDER, px, c3_y, pw, c3_h, r=14)

        # Header
        draw_glyph_dock_warehouse(surf, px + 24, c3_y + 20, col=C_TEXT_PRI)
        c3_title = self.font_header.render("Docking Bays", True, C_TEXT_PRI)
        surf.blit(c3_title, (px + 36, c3_y + 13))

        st_count = self.font_ui.render(f"{len(chargers)} stations", True, C_TEXT_MUTED)
        surf.blit(st_count, (px + pw - 20 - st_count.get_width(), c3_y + 14))

        # 3 Station Columns
        bay_w = (pw - 40) // len(chargers)
        for i, cs in enumerate(chargers):
            bx = px + 22 + i * (bay_w + 6)
            by = c3_y + 46

            is_busy = cs.busy
            col_dot = C_ACCENT_AMBER if is_busy else C_ACCENT_GREEN
            status_text = f"Charging R{cs.slots[0]+1}" if cs.slots else "Ready"

            # Top: ● Bay N
            pygame.draw.circle(surf, col_dot, (bx + 3, by + 6), 3)
            bay_txt = self.font_ui_bold.render(f"Bay {i + 1}", True, C_TEXT_PRI)
            surf.blit(bay_txt, (bx + 12, by - 1))

            # Bottom: ● Ready / Charging
            pygame.draw.circle(surf, col_dot, (bx + 3, by + 26), 3)
            stat_lbl = self.font_ui.render(status_text, True, col_dot)
            surf.blit(stat_lbl, (bx + 12, by + 19))

        # ── Bottom Legend ────────────────────────────────────────────────────
        leg_y = 688
        items = [
            ("Rover", C_ACCENT_BLUE),
            ("Resource", C_ACCENT_GREEN),
            ("Obstacle", C_ACCENT_ORANGE),
            ("Threat", C_ACCENT_RED),
        ]

        lx = px + 14
        for name, col in items:
            pygame.draw.circle(surf, col, (lx + 3, leg_y + 7), 3)
            lbl = self.font_ui.render(name, True, C_TEXT_SEC)
            surf.blit(lbl, (lx + 12, leg_y + 1))
            lx += 20 + lbl.get_width() + 16
