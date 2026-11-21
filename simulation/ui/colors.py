"""
Kshetra Mitra — Precision Aerospace & Agronomic Command Palette
Directly calibrated to high-fidelity reference UI.
"""

# ─── Foundations (Dark Charcoal / Obsidian) ──────────────────────────────────
C_BG            = ( 11,  14,  17)   # App root background #0B0E11
C_TOPBAR        = ( 11,  14,  17)   # Header bar
C_CARD_BG       = ( 17,  22,  27)   # Floating telemetry cards #11161B
C_CARD_BORDER   = ( 31,  38,  48)   # Card hairline borders #1F2630
C_SIDEBAR_BG    = ( 15,  19,  23)   # Left navigation rail #0F1317
C_SIDEBAR_BORDER= ( 30,  37,  46)   # Sidebar hairline #1E252E

# ─── Simulation Canvas ───────────────────────────────────────────────────────
C_FIELD_BG      = ( 12,  16,  20)   # Center field background #0C1014
C_FIELD_BORDER  = ( 30,  37,  46)   # Field viewport border #1E252E
C_GRID          = ( 20,  26,  34)   # Tactical coordinate grid #141A22
C_BAR_BG        = ( 30,  37,  46)   # Meter track background

# ─── Typography Ramp ─────────────────────────────────────────────────────────
C_TEXT_PRI      = (248, 250, 252)   # High-contrast readout #F8FAFC
C_TEXT_SEC      = (148, 163, 184)   # Secondary metadata #94A3B8
C_TEXT_MUTED    = (100, 116, 139)   # Quiet subtext #64748B
C_DIVIDER       = ( 36,  44,  54)   # Vertical & horizontal pipes #242C36
C_WHITE         = (255, 255, 255)

# ─── Semantic Accents ────────────────────────────────────────────────────────
C_ACCENT_GREEN  = ( 34, 197,  94)   # Resource / Live dot / Optimal #22C55E
C_ACCENT_RED    = (239,  68,  68)   # Threat / Critical #EF4444
C_ACCENT_ORANGE = (249, 115,  22)   # Obstacle warning #F97316
C_ACCENT_BLUE   = ( 59, 130, 246)   # Rover legend blue #3B82F6
C_ACCENT_CYAN   = ( 56, 189, 248)   # Charging station cyan #38BDF8
C_ACCENT_AMBER  = (245, 158,  11)   # Caution / Ripening #F59E0B

# Aliases for compatibility
C_ACCENT_YIELD  = C_ACCENT_GREEN
C_ACCENT_WARN   = C_ACCENT_AMBER
C_ACCENT_CRIT   = C_ACCENT_RED
C_PANEL_BG      = C_BG
C_PANEL_SURF    = C_CARD_BG
C_PANEL_SURF_ALT= ( 20,  26,  32)
C_PANEL_BORDER  = C_CARD_BORDER

# ─── Field Entities ──────────────────────────────────────────────────────────
C_CROP_SEED     = ( 22, 101,  52)   # Growing shoot
C_CROP_RIPE     = ( 34, 197,  94)   # Luminous prime ripe crop
C_CROP_OVERRIPE = (249, 115,  22)   # Expiring / spoiled
C_CHARGER       = ( 56, 189, 248)   # Dock idle
C_CHARGER_BUSY  = (245, 158,  11)   # Dock occupied
C_CHARGER_BG    = ( 14,  34,  50)   # Dock dark inner core
C_OBSTACLE      = (249, 115,  22)   # Static obstacle
C_THREAT        = (239,  68,  68)   # Moving threat
C_DEPOT         = ( 17,  22,  27)
C_DEPOT_ACCENT  = ( 34, 197,  94)
C_WEATHER_WIND  = ( 71,  85, 105)
C_WEATHER_RAIN  = ( 51,  65,  85)

# ─── Swarm Telemetry Identifiers ─────────────────────────────────────────────
ROBOT_COLOURS = [
    (239,  68,  68),   # R1: Coral Red
    ( 56, 189, 248),   # R2: Sky Blue
    ( 34, 197,  94),   # R3: Vibrant Green
    (245, 158,  11),   # R4: Amber Gold
    (168,  85, 247),   # R5: Purple / Violet
    ( 16, 185, 129),   # R6: Emerald Mint
]
