"""
Vector glyphs and icons for Kshetra Mitra — Precision Aerospace UI.
Pixel-matched to high-fidelity reference design.
"""
import pygame
import math


def draw_logo_apex(surf, x, y, size=18, col=(248, 250, 252)):
    """Draw the stylized lambda/apex logo (▲ with chevron notch)."""
    # Stylized open lambda chevron
    h = size
    w = int(size * 1.1)
    pts = [
        (x + w // 2, y),
        (x + w, y + h),
        (x + int(w * 0.72), y + h),
        (x + w // 2, y + int(h * 0.45)),
        (x + int(w * 0.28), y + h),
        (x, y + h),
    ]
    pygame.draw.polygon(surf, col, pts)


def draw_glyph_map(surf, cx, cy, col=(34, 197, 94), size=18):
    """Folded map icon (3 accordion panels)."""
    w = size
    h = int(size * 0.9)
    x = cx - w // 2
    y = cy - h // 2
    p1 = (x, y + 2)
    p2 = (x + w // 3, y)
    p3 = (x + 2 * w // 3, y + 3)
    p4 = (x + w, y + 1)
    p5 = (x + w, y + h)
    p6 = (x + 2 * w // 3, y + h + 2)
    p7 = (x + w // 3, y + h - 1)
    p8 = (x, y + h + 1)

    # Outline of folded map
    pts = [p1, p2, p3, p4, p5, p6, p7, p8]
    pygame.draw.lines(surf, col, True, pts, 2)
    # Inner fold lines
    pygame.draw.line(surf, col, p2, p7, 1)
    pygame.draw.line(surf, col, p3, p6, 1)


def draw_glyph_barchart(surf, cx, cy, col=(100, 116, 139), size=16):
    """3 vertical bar chart columns."""
    bw = 3
    gap = 2
    x = cx - (3 * bw + 2 * gap) // 2
    # Bar 1 (short)
    pygame.draw.rect(surf, col, (x, cy + 1, bw, 6), border_radius=1)
    # Bar 2 (tall)
    pygame.draw.rect(surf, col, (x + bw + gap, cy - 6, bw, 13), border_radius=1)
    # Bar 3 (medium)
    pygame.draw.rect(surf, col, (x + 2 * (bw + gap), cy - 2, bw, 9), border_radius=1)


def draw_glyph_gear(surf, cx, cy, col=(100, 116, 139), r=7):
    """Settings gear / cog icon."""
    pygame.draw.circle(surf, col, (cx, cy), r, 2)
    pygame.draw.circle(surf, col, (cx, cy), 2)
    for i in range(6):
        ang = i * (math.pi / 3)
        tx = int(cx + (r + 2) * math.cos(ang))
        ty = int(cy + (r + 2) * math.sin(ang))
        bx = int(cx + (r - 1) * math.cos(ang))
        by = int(cy + (r - 1) * math.sin(ang))
        pygame.draw.line(surf, col, (bx, by), (tx, ty), 2)


def draw_glyph_sun(surf, cx, cy, col=(100, 116, 139), r=4):
    """Brightness / Sun toggle icon."""
    pygame.draw.circle(surf, col, (cx, cy), r, 1)
    for i in range(8):
        ang = i * (math.pi / 4)
        x1 = int(cx + (r + 2) * math.cos(ang))
        y1 = int(cy + (r + 2) * math.sin(ang))
        x2 = int(cx + (r + 5) * math.cos(ang))
        y2 = int(cy + (r + 5) * math.sin(ang))
        pygame.draw.line(surf, col, (x1, y1), (x2, y2), 1)


def draw_glyph_pin(surf, cx, cy, col=(34, 197, 94)):
    """Location pin icon."""
    # Head circle
    pygame.draw.circle(surf, col, (cx, cy - 2), 3, 1)
    pygame.draw.circle(surf, col, (cx, cy - 2), 1)
    # Point
    pts = [(cx - 2, cy - 1), (cx, cy + 4), (cx + 2, cy - 1)]
    pygame.draw.polygon(surf, col, pts)


def draw_glyph_chevron_down(surf, cx, cy, col=(100, 116, 139)):
    """Dropdown chevron."""
    pts = [(cx - 4, cy - 2), (cx, cy + 2), (cx + 4, cy - 2)]
    pygame.draw.lines(surf, col, False, pts, 2)


def draw_glyph_rover_car(surf, cx, cy, col=(241, 245, 249)):
    """Chassis / vehicle icon for Rover Telemetry header."""
    # Hood & cabin
    x = cx - 6
    y = cy - 4
    # Body roof
    pts = [
        (x + 2, y),
        (x + 10, y),
        (x + 12, y + 4),
        (x + 12, y + 7),
        (x, y + 7),
        (x, y + 4),
    ]
    pygame.draw.polygon(surf, col, pts, 1)
    # Wheels
    pygame.draw.circle(surf, col, (x + 3, y + 7), 2)
    pygame.draw.circle(surf, col, (x + 9, y + 7), 2)


def draw_glyph_dock_warehouse(surf, cx, cy, col=(241, 245, 249)):
    """Docking bay / hangar icon."""
    x = cx - 6
    y = cy - 5
    # Roof triangle
    pts = [(x + 6, y), (x + 12, y + 4), (x, y + 4)]
    pygame.draw.polygon(surf, col, pts)
    # Warehouse walls + door arch
    pygame.draw.rect(surf, col, (x + 1, y + 4, 10, 6), 1)
    pygame.draw.arc(surf, col, (x + 4, y + 5, 4, 6), 0, math.pi, 1)
