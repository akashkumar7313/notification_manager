#!/usr/bin/env python3
"""Generate the README feature cards and before/after comparison as SVG.

Pure vector SVG (no raster images, no external fonts/resources) so the same files
render crisply on pub.dev, npm and GitHub.

Run from the repository root:

    python3 scripts/generate_feature_svg.py
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "docs" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
MONO = "Menlo, Consolas, 'Courier New', monospace"

INK = "#070b1f"
INK2 = "#131b40"
TEXT = "#f4f7ff"
MUTED = "#9daad6"
PANEL = "#111937"
PANEL2 = "#19234b"
BORDER = "#3a4c8c"


def esc(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def rect(x, y, w, h, r=0, fill="#111937", stroke=None, sw=1, opacity=None, fill_opacity=None, stroke_opacity=None):
    attrs = [f'x="{x}"', f'y="{y}"', f'width="{w}"', f'height="{h}"', f'rx="{r}"', f'fill="{fill}"']
    if stroke:
        attrs += [f'stroke="{stroke}"', f'stroke-width="{sw}"']
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    if fill_opacity is not None:
        attrs.append(f'fill-opacity="{fill_opacity}"')
    if stroke_opacity is not None:
        attrs.append(f'stroke-opacity="{stroke_opacity}"')
    return "<rect " + " ".join(attrs) + "/>"


def circle(cx, cy, r, fill, opacity=None, stroke=None, sw=1):
    attrs = [f'cx="{cx}"', f'cy="{cy}"', f'r="{r}"', f'fill="{fill}"']
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    if stroke:
        attrs += [f'stroke="{stroke}"', f'stroke-width="{sw}"']
    return "<circle " + " ".join(attrs) + "/>"


def text(x, y, value, size=12, weight=400, fill=TEXT, anchor="start", spacing=None, family=None, opacity=None):
    attrs = [
        f'x="{x}"', f'y="{y}"', f'font-size="{size}"', f'font-weight="{weight}"',
        f'fill="{fill}"', f'font-family="{esc(family or FONT)}"',
    ]
    if anchor != "start":
        attrs.append(f'text-anchor="{anchor}"')
    if spacing is not None:
        attrs.append(f'letter-spacing="{spacing}"')
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    return "<text " + " ".join(attrs) + ">" + esc(value) + "</text>"


def wrap_lines(value: str, max_chars: int) -> list[str]:
    words = value.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = (current + " " + word).strip()
        if len(candidate) <= max_chars or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def chip(x, y, label, accent=None, size=9):
    width = max(42, len(label) * size * 0.62 + 20)
    fill = "#222c58"
    stroke = "#5b70be"
    fg = "#dbe3ff"
    if accent:
        fill = accent
        stroke = accent
        fg = accent
    parts = [
        rect(x, y, width, 24, 12, fill=fill, stroke=stroke, sw=1, fill_opacity=0.9 if not accent else 0.16),
        text(x + width / 2, y + 16, label, size=size, weight=700, fill=fg if accent else "#dbe3ff", anchor="middle"),
    ]
    return "".join(parts), width


def bullet_list(x, y, items, accent):
    out = []
    for i, item in enumerate(items):
        cy = y + i * 24
        out.append(rect(x, cy - 7, 8, 8, 2.5, fill=accent))
        out.append(text(x + 17, cy, item, size=12.5, fill="#dbe3ff"))
    return "".join(out)


def card_frame(accent: str, eyebrow: str, title: str, subtitle: str, bullets: list[str], visual: str, visual_defs: str = "") -> str:
    title_size = min(34, max(24, int(386 / (max(len(title), 1) * 0.56))))
    sub_lines = wrap_lines(subtitle, 47)
    bullets_top = 168 + len(sub_lines) * 19 + 10
    eyebrow_width = max(150, int(len(eyebrow) * 7.4 + 44))
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420" viewBox="0 0 900 420" role="img" aria-label="{esc(title)}">',
        "<defs>",
        f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{INK}"/><stop offset="0.58" stop-color="#101837"/><stop offset="1" stop-color="{INK2}"/></linearGradient>',
        f'<radialGradient id="glowA" cx="0.88" cy="0.12" r="0.62"><stop offset="0" stop-color="{accent}" stop-opacity="0.24"/><stop offset="0.62" stop-color="{accent}" stop-opacity="0"/></radialGradient>',
        '<radialGradient id="glowB" cx="0.08" cy="0.96" r="0.55"><stop offset="0" stop-color="#22d3ee" stop-opacity="0.16"/><stop offset="0.64" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>',
        '<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#a0b4ff" fill-opacity="0.10"/></pattern>',
        visual_defs,
        "</defs>",
        rect(0, 0, 900, 420, fill="url(#bg)"),
        rect(0, 0, 900, 420, fill="url(#glowA)"),
        rect(0, 0, 900, 420, fill="url(#glowB)"),
        rect(0, 0, 900, 420, fill="url(#dots)"),
        # eyebrow
        rect(40, 36, eyebrow_width, 28, 14, fill=accent, fill_opacity=0.16, stroke=accent, sw=1, stroke_opacity=0.5),
        circle(56, 50, 4, accent),
        text(67, 54, eyebrow.upper(), size=10.5, weight=800, fill="#c4b5fd", spacing=1.2),
        # title
        text(40, 103 + (34 - title_size) * 0.4, title, size=title_size, weight=800, fill=TEXT, spacing=-0.8),
        # subtitle
    ]
    for i, line in enumerate(sub_lines):
        parts.append(text(40, 138 + i * 19, line, size=14.5, fill=MUTED))
    parts.append(bullet_list(40, bullets_top, bullets, accent))
    parts.append(visual)
    parts.append("</svg>")
    return "\n".join(p for p in parts if p)


# ---------------------------------------------------------------------------
# Shared mockup pieces (SVG coordinates inside the 900x420 card)
# ---------------------------------------------------------------------------

def notif_card(x, y, w, icon, title, body, meta, accent):
    out = [
        rect(x, y, w, 66, 13, fill="#19234b", stroke="#485ca0", sw=1),
        rect(x + 10, y + 11, 28, 28, 8, fill=accent),
        text(x + 24, y + 30, icon, size=13, weight=800, fill="#080c1e", anchor="middle"),
        text(x + 48, y + 20, title, size=10.5, weight=800, fill=TEXT),
        text(x + 48, y + 34, body, size=8, fill=MUTED),
        text(x + 48, y + 50, meta, size=7.2, weight=700, fill=accent, spacing=0.4),
    ]
    return "".join(out)


def phone(x, y, title, cards, accent):
    w, h = 218, 340
    out = [
        rect(x, y, w, h, 34, fill="#131c40", stroke="#3a4c8c", sw=2),
        rect(x + 10, y + 12, w - 20, h - 24, 24, fill="#090e24", stroke="#253366", sw=1),
        rect(x + 75, y + 20, 68, 10, 5, fill="#030614"),
        text(x + 22, y + 52, title, size=10, weight=800, fill="#8e9bc9", spacing=0.4),
    ]
    cw = w - 32
    for i, (icon, ct, cb, meta) in enumerate(cards):
        out.append(notif_card(x + 16, y + 62 + i * 76, cw, icon, ct, cb, meta, accent))
    return "".join(out)


def phone_defs(accent: str) -> str:
    return (
        f'<linearGradient id="phoneBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#131c40"/><stop offset="1" stop-color="#0b1028"/></linearGradient>'
        f'<filter id="shot" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10"/></filter>'
    )


# ---------------------------------------------------------------------------
# Feature visuals
# ---------------------------------------------------------------------------

def visual_push(accent):
    parts = [
        circle(720, 190, 150, "none", stroke="#8b5cf6", sw=1, opacity=0.35),
        phone(520, 30, "NOTIFICATIONS", [
            ("↑", "New order #2481", "2 items · $34.50 · Tap to open", "FOREGROUND · FCM"),
            ("✓", "Payment received", "$1,250 credited to your wallet", "BACKGROUND"),
            ("↗", "Flash sale — 30% off", "Ends in 02:14:09", "COLD START"),
        ], accent),
    ]
    c1, _ = chip(447, 40, "FCM token · auto refresh", accent=accent, size=8.5)
    c2, _ = chip(790, 140, "onMessage", size=8.5)
    c3, _ = chip(742, 302, "onMessageOpenedApp", size=8.5)
    parts += [c1, c2, c3]
    return "".join(parts)


def visual_local(accent):
    parts = [
        circle(720, 190, 150, "none", stroke="#8b5cf6", sw=1, opacity=0.35),
        phone(520, 30, "LOCAL NOTIFICATIONS", [
            ("1", "Welcome", "Thanks for installing Notification Manager", "SHOWN"),
            ("2", "Order ready", "Pickup at 6:30 PM", "SCHEDULED · 5 MIN"),
            ("3", "Reminder", "Drink water", "CHANNEL · HEALTH"),
        ], accent),
    ]
    c1, _ = chip(440, 62, "showLocalNotification()", accent=accent, size=8.5)
    c2, _ = chip(744, 166, "scheduleLocalNotification()", size=8.5)
    c3, _ = chip(470, 330, "getPending · cancel", size=8.5)
    parts += [c1, c2, c3]
    return "".join(parts)


def mini_banner(x, y, w, accent, eyebrow, title, body, glyph, action=None, bg="#1b2450"):
    out = [
        rect(x, y, w, 68, 15, fill=bg, stroke=accent, sw=1.2, fill_opacity=0.96),
        rect(x + 12, y + 14, 40, 40, 12, fill=accent, fill_opacity=0.18, stroke=accent, sw=1),
        text(x + 32, y + 40, glyph, size=16, weight=800, fill=accent, anchor="middle"),
        text(x + 64, y + 20, eyebrow, size=8.5, weight=800, fill=accent, spacing=1.0),
        text(x + 64, y + 38, title, size=14, weight=800, fill=TEXT),
        text(x + 64, y + 54, body, size=9.2, fill=MUTED),
    ]
    if action:
        aw = len(action) * 5.4 + 24
        out.append(rect(x + w - aw - 14, y + 21, aw, 26, 13, fill=accent))
        out.append(text(x + w - aw / 2 - 14, y + 38, action, size=9.5, weight=800, fill="#081022", anchor="middle"))
    return "".join(out)


def visual_inapp(accent):
    parts = [
        mini_banner(452, 28, 404, "#22d3ee", "ORDER", "Order shipped", "Your order #2481 is on the way", "#", action="Track", bg="#132a48"),
        mini_banner(474, 108, 382, "#fb7185", "CHAT", "New message from Priya", "Are we still on for 6?", "@", bg="#2a1b41"),
        mini_banner(496, 188, 360, "#fbbf24", "PROMO", "Flash sale — 30% off", "Use code NOTIFY30 before midnight", "%", action="Shop", bg="#2c2a2c"),
    ]
    x, y = 456, 278
    for label in ["minimal", "material", "card", "promo", "image", "fullscreen", "chat", "order"]:
        accent_chip = accent if label == "promo" else None
        c, w = chip(x, y, label, accent=accent_chip, size=8.5)
        parts.append(c)
        x += w + 6
        if x > 800:
            x, y = 456, y + 30
    return "".join(parts)


def visual_inbox(accent):
    parts = [
        rect(452, 30, 406, 340, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.5),
        text(470, 56, "INBOX", size=9, weight=800, fill=accent, spacing=1.2),
        text(470, 80, "Notifications", size=17, weight=800, fill=TEXT),
        rect(716, 56, 60, 24, 12, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
        text(746, 72, "Unread 3", size=9, weight=700, fill=accent, anchor="middle"),
        rect(782, 56, 58, 24, 12, fill="#222c58", stroke="#5b70be", sw=1),
        text(811, 72, "All 24", size=9, weight=700, fill="#dbe3ff", anchor="middle"),
    ]
    rows = [
        ("now", "New order #2481", "2 items • $34.50", "#34d399"),
        ("2m", "Priya sent a message", "Are we still on for 6?", "#34d399"),
        ("9m", "Flash sale — 30% off", "Use code NOTIFY30", "#34d399"),
        ("1h", "Payment received", "$1,250 credited", "#64748b"),
    ]
    for i, (time, title, sub, dot) in enumerate(rows):
        y = 96 + i * 58
        parts += [
            rect(468, y, 374, 48, 13, fill="#161f42", stroke="#485ca0", sw=1),
            circle(484, y + 24, 4, dot),
            rect(496, y + 10, 28, 28, 9, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
            text(510, y + 29, "↑" if i == 0 else ("@" if i == 1 else ("%" if i == 2 else "✓")), size=11, weight=800, fill=accent, anchor="middle"),
            text(534, y + 21, title, size=11, weight=800, fill=TEXT),
            text(534, y + 36, sub, size=9, fill=MUTED),
            text(828, y + 27, time, size=8, fill="#8e9bc9", anchor="end"),
        ]
    parts += [
        text(470, 352, "markRead(id)", size=9, fill=MUTED),
        text(556, 352, "markAllRead()", size=9, fill=MUTED),
        text(646, 352, "remove(id)", size=9, fill=MUTED),
        text(726, 352, "syncNow()", size=9, fill=MUTED),
    ]
    return "".join(parts)


def visual_navigation(accent):
    parts = [
        rect(452, 30, 406, 340, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.5),
        text(470, 56, "DEEP LINK → ROUTE", size=9, weight=800, fill=accent, spacing=1.2),
        text(470, 80, "Navigation queue is ready-safe", size=17, weight=800, fill=TEXT),
        rect(470, 100, 84, 26, 13, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
        text(512, 117, "payload", size=9, weight=700, fill=accent, anchor="middle"),
        text(564, 117, "navigation: { route: '/orders/2481' }", size=10.5, weight=600, fill="#dbe3ff", family=MONO),
        circle(478, 158, 6, "none", stroke=accent, sw=2),
        text(492, 162, "NotificationManagerNavigatorAdapter / GoRouter adapter", size=10.5, fill=MUTED),
        rect(470, 190, 180, 66, 13, fill="#142848", stroke=accent, sw=1.2),
        text(484, 212, "ROUTE", size=9, weight=800, fill=accent),
        text(484, 236, "/orders/2481", size=14, weight=800, fill=TEXT),
        rect(660, 190, 180, 66, 13, fill="#142848", stroke=accent, sw=1.2),
        text(674, 212, "PARAMS", size=9, weight=800, fill=accent),
        text(674, 236, "{ tab: 'details' }", size=12.5, weight=700, fill=TEXT, family=MONO),
    ]
    x, y = 470, 276
    for label, acc in [("queued until ready", True), ("fallbackRoute", False), ("dedup", False), ("unsafe schemes rejected", False)]:
        c, w = chip(x, y, label, accent=accent if acc else None, size=8.5)
        parts.append(c)
        x += w + 7
        if x > 790:
            x, y = 470, y + 30
    return "".join(parts)


def visual_audio(accent):
    heights = [14, 26, 42, 20, 54, 34, 48, 18, 38, 58, 30, 46, 22, 50, 32, 40, 16, 28, 44, 24, 36, 52, 26, 18, 42]
    parts = [
        rect(452, 30, 406, 340, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.5),
        text(470, 56, "AUDIO NOTIFICATION", size=9, weight=800, fill=accent, spacing=1.2),
        text(470, 80, "New order", size=17, weight=800, fill=TEXT),
        text(470, 98, "MyApp · HTTPS stream", size=10, fill=MUTED),
        rect(772, 52, 68, 24, 12, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
        text(806, 68, "PLAYING", size=8.5, weight=800, fill=accent, anchor="middle"),
    ]
    # waveform
    bar_w = 10
    gap = 4.4
    base_y = 210
    for i, h in enumerate(heights):
        x = 472 + i * (bar_w + gap)
        parts += [
            f'<linearGradient id="bar{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{accent}"/><stop offset="1" stop-color="{accent}" stop-opacity="0.22"/></linearGradient>',
            rect(round(x, 1), base_y - h, bar_w, h, 4, fill=f"url(#bar{i})"),
        ]
    parts += [
        circle(490, 252, 19, accent),
        text(490, 258, "▶", size=16, weight=800, fill="#261a00", anchor="middle"),
        circle(538, 252, 17, "#222c58", stroke="#5b70be", sw=1),
        text(538, 258, "⏸", size=14, weight=800, fill="#dbe3ff", anchor="middle"),
        rect(572, 249, 220, 5, 2.5, fill="#5063a5", fill_opacity=0.7),
        rect(572, 249, 92, 5, 2.5, fill=accent),
        circle(664, 251.5, 7, "#ffffff"),
        text(800, 256, "01:12 / 02:48", size=9.5, fill=MUTED, anchor="end"),
    ]
    x, y = 470, 300
    for i, label in enumerate(["play()", "pause()", "resume()", "seek()", "stop()"]):
        c, w = chip(x, y, label, accent=accent if i == 0 else None, size=8.5)
        parts.append(c)
        x += w + 7
    return "".join(parts)


def visual_events(accent):
    rows = [
        ("sdk_initialized", "appName", "#e879f9"),
        ("token_generated", "token_length", "#22d3ee"),
        ("notification_received", "id", "#fb7185"),
        ("notification_clicked", "route", "#34d399"),
        ("inbox_updated", "unread", "#fbbf24"),
    ]
    parts = [
        rect(452, 30, 406, 340, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.5),
        text(470, 54, "LIVE EVENT STREAM", size=9, weight=800, fill=accent, spacing=1.2),
        text(470, 78, "notification_manager.events", size=16, weight=800, fill=TEXT),
        rect(760, 50, 72, 24, 12, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
        text(796, 66, "25+ events", size=8.5, weight=700, fill=accent, anchor="middle"),
    ]
    for i, (name, attr, color) in enumerate(rows):
        y = 96 + i * 44
        parts += [
            rect(468, y, 374, 36, 11, fill="#161f42", stroke="#485ca0", sw=1),
            circle(484, y + 18, 4, color),
            text(496, y + 22, name, size=10.5, weight=700, fill=color, family=MONO),
            text(824, y + 22, attr, size=8.5, fill=MUTED, anchor="end"),
        ]
    parts.append(chip(468, 324, "Stream + ring buffer", accent=accent, size=8.5)[0])
    parts.append(chip(620, 324, "onEvent callback", size=8.5)[0])
    return "".join(parts)


def visual_fiam(accent):
    parts = [
        rect(452, 30, 406, 340, 18, fill="#2a1f2e", stroke=accent, sw=1, stroke_opacity=0.55),
        text(470, 56, "FIREBASE IN-APP MESSAGING", size=9, weight=800, fill=accent, spacing=1.2),
        text(470, 80, "FIAM bridge is ready", size=17, weight=800, fill=TEXT),
        rect(470, 102, 368, 118, 15, fill="#1e1a1f", stroke=accent, sw=1, stroke_opacity=0.55),
        rect(486, 120, 42, 42, 13, fill=accent, fill_opacity=0.2, stroke=accent, sw=1),
        text(507, 148, "✦", size=18, weight=800, fill=accent, anchor="middle"),
        text(540, 138, "Summer campaign", size=14, weight=800, fill=TEXT),
        text(540, 156, "In-app message · triggered by analytics", size=10, fill=MUTED),
        rect(540, 178, 74, 28, 14, fill=accent),
        text(577, 196, "Explore", size=10, weight=800, fill="#2a1500", anchor="middle"),
        rect(624, 178, 76, 28, 14, fill="#323c69"),
        text(662, 196, "Dismiss", size=10, weight=700, fill="#dbe3ff", anchor="middle"),
    ]
    x, y = 470, 244
    for label, acc in [("isAvailable", True), ("fiam_trigger_sent", False), ("inapp_message_impression", False), ("inapp_message_clicked", False)]:
        c, w = chip(x, y, label, accent=accent if acc else None, size=8.5)
        parts.append(c)
        x += w + 7
        if x > 780:
            x, y = 470, y + 32
    return "".join(parts)


def visual_native(accent):
    def panel(x, title, subtitle, items):
        out = [
            rect(x, 38, 196, 294, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.55),
            rect(x + 16, 54, 68, 24, 12, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
            text(x + 50, 70, title, size=8.5, weight=800, fill=accent, anchor="middle"),
            text(x + 16, 104, subtitle, size=15, weight=800, fill=TEXT),
        ]
        for i, item in enumerate(items):
            y = 122 + i * 38
            out += [
                rect(x + 16, y, 164, 30, 8, fill="#161f42", stroke="#3a4c8c", sw=0.8),
                text(x + 26, y + 19, "✓ " + item, size=8.8, weight=600, fill="#dbe3ff"),
            ]
        return "".join(out)

    parts = [
        panel(448, "ANDROID", "Kotlin engine", ["Notification display + channels", "AlarmManager scheduling", "Boot / delete receivers", "Audio service + lock screen"]),
        panel(660, "iOS", "Swift engine", ["Delegate proxy + categories", "Attachments + badge store", "Audio player", "NSE rich-media template"]),
        rect(566, 140, 172, 26, 13, fill="#131a3a", stroke=accent, sw=1.2),
        text(652, 157, "~4,300 lines included", size=8.8, weight=800, fill=accent, anchor="middle"),
        text(660, 208, "+ Notification Service", size=9, fill=MUTED, anchor="middle"),
        text(660, 222, "Extension template", size=9, fill=MUTED, anchor="middle"),
    ]
    return "".join(parts)


def visual_protocol(accent):
    code_lines = [
        ("{", "#cfe0ff"),
        ('  "id": "order_2481",', "#cfe0ff"),
        ('  "type": "order",', "#cfe0ff"),
        ('  "title": "Order shipped",', "#cfe0ff"),
        ('  "body": "Your order is on the way",', "#cfe0ff"),
        ('  "navigation": { "route": "/orders/2481" }', accent),
        ("}", "#cfe0ff"),
    ]
    parts = [
        rect(452, 30, 406, 340, 18, fill="#111937", stroke=accent, sw=1, stroke_opacity=0.55),
        text(470, 56, "SHARED JSON PAYLOAD", size=9, weight=800, fill=accent, spacing=1.2),
        rect(690, 44, 46, 22, 11, fill=accent, fill_opacity=0.16, stroke=accent, sw=1),
        text(713, 59, "Dart", size=8.5, weight=700, fill=accent, anchor="middle"),
        rect(742, 44, 56, 22, 11, fill="#222c58", stroke="#5b70be", sw=1),
        text(770, 59, "TypeScript", size=8.5, weight=700, fill="#dbe3ff", anchor="middle"),
        rect(804, 44, 42, 22, 11, fill="#222c58", stroke="#5b70be", sw=1),
        text(825, 59, "Server", size=8.5, weight=700, fill="#dbe3ff", anchor="middle"),
        rect(470, 78, 370, 152, 12, fill="#080d22", stroke="#485ca0", sw=1),
    ]
    y = 99
    for line, color in code_lines:
        parts.append(text(484, y, line, size=10.2, weight=500, fill=color, family=MONO))
        y += 17
    parts += [
        rect(470, 244, 370, 34, 9, fill="#161f42", stroke="#3a4c8c", sw=0.8),
        text(482, 265, "NotifyPayloadParser.parse()", size=10, weight=700, fill=accent, family=MONO),
        text(676, 265, "validation + normalisation", size=9, fill=MUTED),
        rect(470, 286, 370, 34, 9, fill="#161f42", stroke="#3a4c8c", sw=0.8),
        text(482, 307, "NotificationManagerFcmCodec", size=10, weight=700, fill=accent, family=MONO),
        text(700, 307, "FCM HTTP v1 mapping", size=9, fill=MUTED),
        text(470, 348, "Same schema + fixtures across Flutter, React Native and backend.", size=9, fill=MUTED),
    ]
    return "".join(parts)


FEATURES = [
    ("feature-push", "#22d3ee", "Feature 01 · Push", "FCM Push Transport",
     "Token, refresh, foreground, background and cold-start taps in one pipeline.",
     ["Token + automatic refresh", "Foreground in-app handling", "Tap & cold-start routing"], visual_push),
    ("feature-local", "#8b5cf6", "Feature 02 · Local", "Local Notifications",
     "Show, schedule, cancel and pending list with Android channels.",
     ["showLocalNotification()", "scheduleLocalNotification()", "getPending / cancel / channels"], visual_local),
    ("feature-in-app", "#fb7185", "Feature 03 · In-App", "Custom In-App UI",
     "8 built-in styles, animations, queue and full theming.",
     ["8 styles + custom builder", "Queue, swipe, auto-dismiss", "Image / icon / theme builders"], visual_inapp),
    ("feature-inbox", "#34d399", "Feature 04 · Inbox", "Persistent Inbox",
     "Unread counts, paging, read/delete and optional backend sync.",
     ["SharedPreferences / custom store", "Unread filter + paging", "Two-way sync contract"], visual_inbox),
    ("feature-navigation", "#38bdf8", "Feature 05 · Navigation", "Navigation & Deep Links",
     "Readiness queue, fallback routes, safe deep links and adapters.",
     ["Navigator + GoRouter adapters", "Queued until router ready", "Unsafe link schemes rejected"], visual_navigation),
    ("feature-audio", "#fbbf24", "Feature 06 · Audio", "Audio Notifications",
     "HTTPS streaming playback with lock-screen controls and state events.",
     ["play / pause / resume / seek", "Android + iOS native player", "ValueListenable state"], visual_audio),
    ("feature-events", "#e879f9", "Feature 07 · Events", "Unified Event Stream",
     "Canonical event names shared across Flutter, React Native, Kotlin & Swift.",
     ["Stream + ring buffer", "25+ canonical events", "Optional onEvent callback"], visual_events),
    ("feature-fiam", "#fb923c", "Feature 08 · FIAM", "Firebase In-App Messaging",
     "Optional FIAM bridge with events and impression hooks.",
     ["Toggle via config.fiam", "isAvailable check", "Emits FIAM events"], visual_fiam),
    ("feature-native", "#818cf8", "Included engines", "Native Engines Bundled",
     "Kotlin engine for Android + Swift engine & NSE template for iOS.",
     ["Android: Kotlin engine", "iOS: Swift + service extension", "No extra native code to write"], visual_native),
    ("feature-protocol", "#2dd4bf", "Shared protocol", "One Payload Schema",
     "Same validation and FCM mapping across Dart, TypeScript and your backend.",
     ["NotifyPayloadParser", "NotificationManagerFcmCodec", "Shared schema + fixtures"], visual_protocol),
]


def comparison_svg(flutter_version: str, rn_version: str) -> str:
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="460" viewBox="0 0 1000 460" role="img" aria-label="Same features, 74 percent less integration code">',
        "<defs>",
        f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{INK}"/><stop offset="0.6" stop-color="#101837"/><stop offset="1" stop-color="{INK2}"/></linearGradient>',
        '<radialGradient id="red" cx="0.12" cy="0.08" r="0.55"><stop offset="0" stop-color="#fb7185" stop-opacity="0.22"/><stop offset="0.64" stop-color="#fb7185" stop-opacity="0"/></radialGradient>',
        '<radialGradient id="green" cx="0.88" cy="0.92" r="0.58"><stop offset="0" stop-color="#34d399" stop-opacity="0.24"/><stop offset="0.64" stop-color="#34d399" stop-opacity="0"/></radialGradient>',
        "<filter id=\"shadow\" x=\"-20%\" y=\"-20%\" width=\"140%\" height=\"140%\"><feGaussianBlur stdDeviation=\"8\"/></filter>",
        "</defs>",
        rect(0, 0, 1000, 460, fill="url(#bg)"),
        rect(0, 0, 1000, 460, fill="url(#red)"),
        rect(0, 0, 1000, 460, fill="url(#green)"),
        text(34, 54, "Same features. 74% less integration code.", size=27, weight=800, fill=TEXT, spacing=-0.5),
        text(34, 78, "FCM push + local notification + tap navigation + inbox — same sample app, Flutter & React Native", size=11.5, fill=MUTED),
        rect(832, 30, 134, 28, 14, fill="#8b5cf6", fill_opacity=0.16, stroke="#8b5cf6", sw=1, stroke_opacity=0.45),
        text(899, 48, "BEFORE vs AFTER", size=10, weight=800, fill="#c4b5fd", anchor="middle", spacing=1.2),

        # LEFT column
        rect(34, 98, 438, 304, 18, fill="#301622", fill_opacity=0.92, stroke="#fb7185", sw=1.1, stroke_opacity=0.55),
        text(52, 132, "WITHOUT PACKAGE", size=13, weight=800, fill="#fb7185"),
        text(52, 180, "187", size=36, weight=800, fill="#fb7185", spacing=-1),
        text(122, 178, "lines of app code", size=11, fill=MUTED),
        rect(52, 198, 402, 78, 11, fill="#060a1c", stroke="#5064aa", sw=1, fill_opacity=0.65),
        text(64, 218, "dependencies:", size=9.5, weight=600, fill="#7d8ec4", family=MONO),
        text(64, 234, "firebase_core + firebase_messaging", size=9.5, weight=600, fill="#cfe0ff", family=MONO),
        text(64, 248, "flutter_local_notifications", size=9.5, weight=600, fill="#cfe0ff", family=MONO),
        text(64, 262, "shared_preferences", size=9.5, weight=600, fill="#cfe0ff", family=MONO),
    ]
    left_items = [
        "Manual FCM init, token, refresh, taps",
        "Manual local notification channel + payload",
        "Manual inbox JSON + SharedPreferences glue",
        "Basic MaterialBanner only (no 8 styles)",
    ]
    for i, item in enumerate(left_items):
        y = 300 + i * 19
        parts.append(text(52, y, "• " + item, size=10, fill="#dbe3ff"))

    # RIGHT column
    parts += [
        rect(528, 98, 438, 304, 18, fill="#10342c", fill_opacity=0.92, stroke="#34d399", sw=1.1, stroke_opacity=0.65),
        text(546, 132, "WITH notification_manager", size=13, weight=800, fill="#34d399"),
        text(546, 180, "83", size=36, weight=800, fill="#34d399", spacing=-1),
        text(602, 178, "lines of app code", size=11, fill=MUTED),
        rect(546, 198, 402, 78, 11, fill="#060a1c", stroke="#5064aa", sw=1, fill_opacity=0.65),
        text(558, 218, "dependencies:", size=9.5, weight=600, fill="#7d8ec4", family=MONO),
        text(558, 234, "notification_manager_flutter: ^" + flutter_version, size=9.5, weight=600, fill="#cfe0ff", family=MONO),
        text(558, 250, "notification-manager-react-native: ^" + rn_version, size=9.5, weight=600, fill="#cfe0ff", family=MONO),
        text(558, 266, "(protocol + platform interface + engines transitively)", size=9.0, weight=600, fill="#8fa1d6", family=MONO),
    ]
    right_items = [
        "configure() + InAppHost + navigation adapter",
        "Typed payload parser + local show/schedule",
        "Persistent inbox, sync and unread counts",
        "8 in-app styles, audio, events, native engines",
    ]
    for i, item in enumerate(right_items):
        y = 300 + i * 19
        parts.append(text(546, y, "• " + item, size=10, fill="#dbe3ff"))

    parts += [
        text(500, 262, "→", size=28, weight=700, fill="#8ea0d8", anchor="middle"),
        rect(34, 414, 932, 34, 13, fill="#111937", stroke="#485ca0", sw=1, fill_opacity=0.85),
        text(50, 436, "Integration logic only: 146 lines → 38 lines (74% less)", size=10.5, weight=800, fill=TEXT),
        text(950, 436, "Extra features already inside: ~4,300 native lines + scheduling, audio, deep links, badges", size=9.5, weight=600, fill="#b9c4ea", anchor="end"),
        "</svg>",
    ]
    return "\n".join(parts)


def main() -> None:
    for name, accent, eyebrow, title, subtitle, bullets, visual_fn in FEATURES:
        svg = card_frame(accent, eyebrow, title, subtitle, bullets, visual_fn(accent), phone_defs(accent))
        path = ASSETS / f"{name}.svg"
        path.write_text(svg, encoding="utf-8")
        print(f"  {path.relative_to(ROOT)}  ({path.stat().st_size / 1024:.1f} KB)")
    comp = comparison_svg("1.0.6", "1.0.4")
    path = ASSETS / "comparison.svg"
    path.write_text(comp, encoding="utf-8")
    print(f"  {path.relative_to(ROOT)}  ({path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
