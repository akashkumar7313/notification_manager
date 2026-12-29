#!/usr/bin/env python3
"""Generate the README feature cards and before/after comparison as SVG.

Pure vector SVG (no raster images, no external fonts/resources) so the same files
render crisply on pub.dev, npm and GitHub.

The cards are shown in two-column README tables, so typography is intentionally
large and the UI mockups stay simple enough to read at ~475 px display width.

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

W = 1000
H = 540


def esc(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def rect(x, y, w, h, r=0, fill="#111937", stroke=None, sw=1, opacity=None, fill_opacity=None, stroke_opacity=None, filter_id=None):
    attrs = [f'x="{x:.2f}"', f'y="{y:.2f}"', f'width="{w:.2f}"', f'height="{h:.2f}"', f'rx="{r:.2f}"', f'fill="{fill}"']
    if stroke:
        attrs += [f'stroke="{stroke}"', f'stroke-width="{sw}"']
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    if fill_opacity is not None:
        attrs.append(f'fill-opacity="{fill_opacity}"')
    if stroke_opacity is not None:
        attrs.append(f'stroke-opacity="{stroke_opacity}"')
    if filter_id:
        attrs.append(f'filter="url(#{filter_id})"')
    return "<rect " + " ".join(attrs) + "/>"


def circle(cx, cy, r, fill, opacity=None, stroke=None, sw=1, fill_opacity=None, stroke_opacity=None):
    attrs = [f'cx="{cx:.2f}"', f'cy="{cy:.2f}"', f'r="{r:.2f}"', f'fill="{fill}"']
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    if fill_opacity is not None:
        attrs.append(f'fill-opacity="{fill_opacity}"')
    if stroke:
        attrs += [f'stroke="{stroke}"', f'stroke-width="{sw}"']
    if stroke_opacity is not None:
        attrs.append(f'stroke-opacity="{stroke_opacity}"')
    return "<circle " + " ".join(attrs) + "/>"


def text(x, y, value, size=14, weight=400, fill=TEXT, anchor="start", spacing=None, family=None, opacity=None):
    attrs = [
        f'x="{x:.2f}"', f'y="{y:.2f}"', f'font-size="{size}"', f'font-weight="{weight}"',
        f'fill="{fill}"', f'font-family="{esc(family or FONT)}"',
    ]
    if anchor != "start":
        attrs.append(f'text-anchor="{anchor}"')
    if spacing is not None:
        attrs.append(f'letter-spacing="{spacing}"')
    if opacity is not None:
        attrs.append(f'opacity="{opacity}"')
    return "<text " + " ".join(attrs) + ">" + esc(value) + "</text>"


def rich_text(x, y, spans, size=18.0, family=MONO, weight=500, anchor="start"):
    attrs = [
        f'x="{x:.2f}"', f'y="{y:.2f}"', f'font-size="{size}"', f'font-family="{esc(family)}"',
        f'font-weight="{weight}"', 'xml:space="preserve"',
    ]
    if anchor != "start":
        attrs.append(f'text-anchor="{anchor}"')
    inner = "".join(f'<tspan fill="{c}">{esc(t)}</tspan>' for t, c in spans)
    return "<text " + " ".join(attrs) + ">" + inner + "</text>"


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


GLYPHS = {
    "bell": '<path d="M12 3c-3.4 0-6 2.6-6 6v4.2L4 16v1.4h16V16l-2-2.8V9c0-3.4-2.6-6-6-6z" fill="{c}"/><path d="M9.4 19.2a2.8 2.8 0 0 0 5.2 0z" fill="{c}"/>',
    "chat": '<path d="M4.5 5.5A3.5 3.5 0 0 1 8 2h8a3.5 3.5 0 0 1 3.5 3.5v6.8A3.5 3.5 0 0 1 16 15.8H9.6L4.5 20V5.5z" fill="{c}"/><circle cx="8.6" cy="9" r="1.1" fill="#0b1020" fill-opacity="0.35"/><circle cx="12" cy="9" r="1.1" fill="#0b1020" fill-opacity="0.35"/><circle cx="15.4" cy="9" r="1.1" fill="#0b1020" fill-opacity="0.35"/>',
    "cart": '<path d="M3 4h3l2.3 10.3a2.2 2.2 0 0 0 2.1 1.7h7.2a2.1 2.1 0 0 0 2-1.5L22 8H7.2" fill="none" stroke="{c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="20.2" r="1.7" fill="{c}"/><circle cx="18" cy="20.2" r="1.7" fill="{c}"/>',
    "check": '<path d="M4.5 12.6l4.8 4.8L19.6 6.6" fill="none" stroke="{c}" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>',
    "music": '<path d="M9 18.2V5.2L20 3v13" fill="none" stroke="{c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="18.4" r="3.1" fill="{c}"/><circle cx="17" cy="16.2" r="3.1" fill="{c}"/>',
    "play": '<path d="M8 5.2v13.6a1 1 0 0 0 1.52.85l11-6.8a1 1 0 0 0 0-1.7l-11-6.8A1 1 0 0 0 8 5.2z" fill="{c}"/>',
    "pause": '<rect x="6" y="4.5" width="4.4" height="15" rx="1.4" fill="{c}"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4" fill="{c}"/>',
    "prev": '<path d="M6 5h2.4v14H6zM20 5.4v13.2a1 1 0 0 1-1.5.86l-9.6-6.6a1 1 0 0 1 0-1.7l9.6-6.6A1 1 0 0 1 20 5.4z" fill="{c}"/>',
    "next": '<path d="M15.6 5H18v14h-2.4zM4 5.4v13.2a1 1 0 0 0 1.5.86l9.6-6.6a1 1 0 0 0 0-1.7L5.5 4.54A1 1 0 0 0 4 5.4z" fill="{c}"/>',
    "spark": '<path d="M12 2l2.5 6.7L21 9.4l-5 4.4 1.5 7-5.5-4-5.5 4 1.5-7-5-4.4 6.5-.7L12 2z" fill="{c}"/>',
    "arrow": '<path d="M5 12h13M12 5l7 7-7 7" fill="none" stroke="{c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    "back": '<path d="M15.5 5L8.5 12l7 7" fill="none" stroke="{c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    "image": '<rect x="3" y="4.5" width="18" height="15" rx="3" fill="{c}"/><circle cx="9" cy="10" r="2" fill="#0b1020" fill-opacity="0.45"/><path d="M5.5 17l4.4-4.6 3.2 3 2.6-2.6L19 17z" fill="#0b1020" fill-opacity="0.45"/>',
}


def glyph(name: str, x: float, y: float, size: float, color: str) -> str:
    fragment = GLYPHS[name].replace("{c}", color)
    return f'<g transform="translate({x:.2f} {y:.2f}) scale({size / 24:.4f})">{fragment}</g>'


def app_tile(x, y, size, color, glyph_name, icon_color="#ffffff"):
    return (
        rect(x, y, size, size, size * 0.29, fill=color, stroke="#ffffff", sw=0.8, stroke_opacity=0.28)
        + rect(x + 1.5, y + 1.5, size - 3, (size - 3) * 0.42, size * 0.24, fill="#ffffff", fill_opacity=0.14)
        + glyph(glyph_name, x + size * 0.24, y + size * 0.24, size * 0.52, icon_color)
    )


def bullet_list(x, y, items, accent):
    out = []
    for i, item in enumerate(items):
        cy = y + i * 43
        out.append(circle(x + 6, cy - 8, 5.5, accent))
        out.append(text(x + 26, cy, item, size=23.5, weight=600, fill="#dde6ff"))
    return "".join(out)


def common_defs(accent: str) -> str:
    return (
        f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{INK}"/><stop offset="0.55" stop-color="#0e1633"/><stop offset="1" stop-color="{INK2}"/>'
        f'</linearGradient>'
        f'<radialGradient id="glowA" cx="0.9" cy="0.08" r="0.62">'
        f'<stop offset="0" stop-color="{accent}" stop-opacity="0.26"/><stop offset="0.62" stop-color="{accent}" stop-opacity="0"/>'
        f'</radialGradient>'
        f'<radialGradient id="glowB" cx="0.06" cy="1" r="0.55">'
        f'<stop offset="0" stop-color="#22d3ee" stop-opacity="0.17"/><stop offset="0.65" stop-color="#22d3ee" stop-opacity="0"/>'
        f'</radialGradient>'
        f'<pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse">'
        f'<circle cx="1.3" cy="1.3" r="1.1" fill="#a8baff" fill-opacity="0.09"/></pattern>'
        f'<linearGradient id="phoneGrad" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="#3b4774"/><stop offset="0.45" stop-color="#141b36"/><stop offset="1" stop-color="#2b355f"/>'
        f'</linearGradient>'
        f'<filter id="phoneShadow" x="-40%" y="-40%" width="180%" height="180%">'
        f'<feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000000" flood-opacity="0.5"/></filter>'
        f'<filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%">'
        f'<feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000000" flood-opacity="0.45"/></filter>'
        f'<filter id="floatShadow" x="-40%" y="-40%" width="180%" height="180%">'
        f'<feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000000" flood-opacity="0.55"/></filter>'
    )


def card_frame(accent: str, eyebrow: str, title_lines: list[str], subtitle: str, bullets: list[str], visual: str, visual_defs: str = "") -> str:
    sub_lines = wrap_lines(subtitle, 31)
    eyebrow_width = max(210, int(len(eyebrow) * 11.2 + 64))
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-label="{esc(" ".join(title_lines))}">',
        "<defs>",
        common_defs(accent),
        visual_defs,
        "</defs>",
        rect(0, 0, W, H, fill="url(#bg)"),
        rect(0, 0, W, H, fill="url(#glowA)"),
        rect(0, 0, W, H, fill="url(#glowB)"),
        rect(0, 0, W, H, fill="url(#dots)"),
        # top eyebrow chip
        rect(44, 38, eyebrow_width, 38, 19, fill=accent, fill_opacity=0.15, stroke=accent, sw=1.4, stroke_opacity=0.6),
        circle(68, 57, 5.5, accent),
        text(84, 63.5, eyebrow.upper(), size=18.5, weight=800, fill="#e7ecff", spacing=1.1),
    ]
    # big two-line title
    parts.append(text(44, 132, title_lines[0], size=48, weight=800, fill=TEXT, spacing=-1.0))
    if len(title_lines) > 1:
        parts.append(text(44, 184, title_lines[1], size=48, weight=800, fill=TEXT, spacing=-1.0))
    last_title = 132 + (len(title_lines) - 1) * 52
    parts.append(rect(44, last_title + 20, 68, 4, 2, fill=accent))
    # subtitle
    sub_top = last_title + 64
    for i, line in enumerate(sub_lines):
        parts.append(text(44, sub_top + i * 33, line, size=24.5, weight=450, fill="#b9c6e9"))
    # bullets anchored at a consistent baseline for all cards
    parts.append(bullet_list(44, 360, bullets, accent))
    parts.append(visual)
    parts.append("</svg>")
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# Phone & notification components
# ---------------------------------------------------------------------------

PHONE_X = 586
PHONE_Y = 18
PHONE_W = 364
PHONE_H = 504


def phone(inner: str, x: float = PHONE_X, y: float = PHONE_Y, w: float = PHONE_W, h: float = PHONE_H, screen: str = "#070b1d") -> str:
    cx = x + w / 2
    parts = [
        rect(x, y + 14, w, h, 54, fill="#000000", opacity=0.4, filter_id="phoneShadow"),
        rect(x - 2, y - 2, w + 4, h + 4, 53, fill="url(#phoneGrad)", stroke="#6a7bb4", sw=1.2, stroke_opacity=0.7),
        rect(x + 6, y + 6, w - 12, h - 12, 47, fill="#04060e"),
        rect(x + 12, y + 12, w - 24, h - 24, 40, fill=screen),
        f'<path d="M{x + 18:.1f} {y + 18:.1f} h{w * 0.42:.1f} l-{w * 0.24:.1f} {h - 38:.1f} h-{w * 0.1:.1f} z" fill="#ffffff" fill-opacity="0.028"/>',
        rect(cx - 40, y + 24, 80, 24, 12, fill="#010205"),
        circle(cx + 27, y + 36, 3.6, "#14213d"),
        text(x + 34, y + 42, "9:41", size=16.5, weight=700, fill="#eef2ff"),
    ]
    # status icons
    rx = x + w - 30
    for i, bh in enumerate([4.5, 6.8, 9.2, 11.5]):
        parts.append(rect(rx - 54 + i * 5.2, y + 42 - bh, 3.5, bh, 1.2, fill="#eef2ff", fill_opacity=0.9))
    parts.append(f'<path d="M{rx - 24:.1f} {y + 37:.1f} a11.8 11.8 0 0 1 16.4 0" fill="none" stroke="#eef2ff" stroke-width="2.1" stroke-linecap="round"/>')
    parts.append(f'<path d="M{rx - 20:.1f} {y + 41:.1f} a6.8 6.8 0 0 1 9.6 0" fill="none" stroke="#eef2ff" stroke-width="2.1" stroke-linecap="round"/>')
    parts.append(circle(rx - 15, y + 44.4, 1.55, "#eef2ff"))
    parts.append(rect(rx - 2, y + 33, 23, 12.5, 3.4, fill="none", stroke="#eef2ff", sw=1.6))
    parts.append(rect(rx, y + 35.3, 16, 8, 1.8, fill="#eef2ff"))
    parts.append(rect(rx + 23, y + 37, 2.4, 4.5, 1.1, fill="#eef2ff"))
    parts.append(inner)
    return "".join(parts)


def notif_card(x, y, w, accent, app, icon_name, title, body, time_label="now", meta=None, icon_color="#ffffff"):
    height = 118 if meta else 104
    parts = [
        rect(x + 1, y + 4, w, height, 22, fill="#000000", opacity=0.32, filter_id="cardShadow"),
        rect(x, y, w, height, 22, fill="#1a2343", stroke="#46568c", sw=1.1, stroke_opacity=0.85),
        app_tile(x + 14, y + 14, 44, accent, icon_name, icon_color),
        text(x + 68, y + 32, app.upper(), size=14.5, weight=800, fill="#9fb0dd", spacing=0.5),
        text(x + w - 14, y + 32, time_label, size=14.5, weight=500, fill="#8b9bcb", anchor="end"),
        text(x + 68, y + 63, title, size=21.5, weight=750, fill="#f8faff"),
        text(x + 68, y + 86, body, size=17.2, weight=450, fill="#b8c5e7"),
    ]
    if meta:
        parts.append(text(x + 68, y + 107, meta, size=14.2, weight=800, fill=accent, spacing=0.3))
    return "".join(parts)


# ---------------------------------------------------------------------------
# Feature visuals
# ---------------------------------------------------------------------------

def visual_push(accent):
    px, py = PHONE_X, PHONE_Y
    cx = px + PHONE_W / 2
    inner = [
        text(cx, py + 82, "Tuesday, December 29", size=16.5, weight=600, fill="#9fb0de", anchor="middle"),
        text(cx, py + 132, "9:41", size=56, weight=750, fill="#f5f8ff", anchor="middle", spacing=-1.5),
        notif_card(px + 28, py + 152, 308, "#22d3ee", "Shop", "cart", "New order #2481", "2 items · $34.50", "now", icon_color="#041421"),
        notif_card(px + 28, py + 268, 308, "#34d399", "Wallet", "check", "Payment received", "$1,250 credited", "now", icon_color="#04140d"),
        notif_card(px + 28, py + 384, 308, "#a78bfa", "Shop", "spark", "Flash sale 30% off", "Ends in 02:14:09", "1m"),
    ]
    return phone("".join(inner))


def visual_local(accent):
    px, py = PHONE_X, PHONE_Y
    inner = [
        text(px + PHONE_W / 2, py + 76, "NOTIFICATION CENTER", size=15.5, weight=800, fill="#9fb0de", anchor="middle", spacing=1.2),
        notif_card(px + 28, py + 96, 308, "#8b5cf6", "MyApp", "bell", "Welcome", "Thanks for installing!", "now", meta="SHOWN", icon_color="#ffffff"),
        notif_card(px + 28, py + 224, 308, "#34d399", "Orders", "check", "Order ready", "Pickup today at 6:30 PM", "now", meta="SCHEDULED · 5 MIN", icon_color="#04140d"),
        notif_card(px + 28, py + 352, 308, "#38bdf8", "Health", "bell", "Drink water", "Keep your streak going", "1m", meta="CHANNEL · HEALTH", icon_color="#041421"),
    ]
    return phone("".join(inner))


def visual_inapp(accent):
    px, py = PHONE_X, PHONE_Y
    sx = px + 12
    inner = [
        text(sx + 16, py + 86, "Good morning, Akash", size=21, weight=750, fill="#eef3ff"),
        circle(sx + 322, py + 78, 17, "#26325c", stroke="#4c5c96", sw=1.2),
        text(sx + 322, py + 84, "A", size=15, weight=800, fill="#cfd9ff", anchor="middle"),
        # dimmed app content behind the in-app banners
        rect(sx + 16, py + 300, 150, 172, 18, fill="#141c3b", stroke="#2e3c6e", sw=1),
        rect(sx + 16, py + 300, 150, 84, 18, fill="#1b2a52"),
        rect(sx + 32, py + 400, 104, 11, 5.5, fill="#3a4a80"),
        rect(sx + 32, py + 422, 74, 10, 5, fill="#2b3866"),
        rect(sx + 176, py + 300, 150, 172, 18, fill="#141c3b", stroke="#2e3c6e", sw=1),
        rect(sx + 176, py + 300, 150, 84, 18, fill="#1d2b56"),
        rect(sx + 192, py + 400, 104, 11, 5.5, fill="#3a4a80"),
        rect(sx + 192, py + 422, 74, 10, 5, fill="#2b3866"),
    ]
    b1 = "".join([
        rect(sx + 12, py + 104, 316, 128, 22, fill="#132b4a", stroke="#22d3ee", sw=1.4, stroke_opacity=0.65, filter_id="cardShadow"),
        rect(sx + 12, py + 104, 316, 128, 22, fill="#22d3ee", fill_opacity=0.06),
        app_tile(sx + 26, py + 120, 46, "#22d3ee", "cart", "#041421"),
        text(sx + 84, py + 136, "ORDER", size=14.5, weight=800, fill="#22d3ee", spacing=1),
        text(sx + 84, py + 166, "Order shipped", size=23.5, weight=800, fill="#f7faff"),
        text(sx + 84, py + 194, "Order #2481 is on the way", size=17.2, weight=450, fill="#b9c7e8"),
        rect(sx + 258, py + 120, 56, 30, 15, fill="#22d3ee"),
        text(sx + 286, py + 140, "Track", size=14.5, weight=800, fill="#041421", anchor="middle"),
    ])
    b2 = "".join([
        rect(sx + 12, py + 246, 316, 128, 22, fill="#2a1b41", stroke="#fb7185", sw=1.4, stroke_opacity=0.65, filter_id="cardShadow"),
        rect(sx + 12, py + 246, 316, 128, 22, fill="#fb7185", fill_opacity=0.06),
        app_tile(sx + 26, py + 262, 46, "#fb7185", "chat", "#ffffff"),
        text(sx + 84, py + 278, "MESSAGES", size=14.5, weight=800, fill="#fb7185", spacing=1),
        text(sx + 84, py + 308, "Message from Priya", size=22.5, weight=800, fill="#f7faff"),
        text(sx + 84, py + 336, "Are we still on for 6?", size=17.2, weight=450, fill="#b9c7e8"),
    ])
    inner.extend([b1, b2])
    return phone("".join(inner))


def visual_inbox(accent):
    px, py = PHONE_X, PHONE_Y
    sx = px + 12
    inner = [
        text(sx + 16, py + 86, "Inbox", size=30, weight=800, fill="#f5f8ff"),
        rect(sx + 232, py + 58, 92, 32, 16, fill=accent, fill_opacity=0.16, stroke=accent, sw=1.1),
        text(sx + 278, py + 79, "3 unread", size=14.5, weight=700, fill=accent, anchor="middle"),
        # search bar
        rect(sx + 16, py + 102, 308, 40, 20, fill="#111a38", stroke="#2f3d70", sw=1.1),
        circle(sx + 38, py + 122, 6.2, "none", stroke="#7788bd", sw=1.8),
        f'<path d="M{sx + 43} {py + 127} l6 6" stroke="#7788bd" stroke-width="2" stroke-linecap="round"/>',
        text(sx + 60, py + 128, "Search notifications", size=17, weight=500, fill="#7c8bbd"),
        # tabs
        rect(sx + 16, py + 152, 148, 36, 18, fill=accent),
        text(sx + 90, py + 176, "All", size=17, weight=800, fill="#041421", anchor="middle"),
        rect(sx + 172, py + 152, 152, 36, 18, fill="#131c3b", stroke="#2f3d70", sw=1.1),
        text(sx + 248, py + 176, "Unread", size=17, weight=650, fill="#a9b8e2", anchor="middle"),
    ]
    rows = [
        ("now", "New order #2481", "2 items · $34.50", "cart", "#22d3ee", "#041421", True),
        ("2m", "Message from Priya", "Are we still on for 6?", "chat", "#fb7185", "#ffffff", True),
        ("9m", "Flash sale — 30% off", "Use code NOTIFY30", "spark", "#fbbf24", "#1f1500", True),
        ("1h", "Payment received", "$1,250 credited", "check", "#34d399", "#04140d", False),
    ]
    for i, (time_label, title, preview, glyph_name, col, ink, unread) in enumerate(rows):
        y = py + 198 + i * 70
        inner.append(rect(sx + 14, y, 312, 62, 17, fill="#151e3e" if unread else "#111832", stroke="#33427a" if unread else "#263259", sw=1.1))
        inner.append(app_tile(sx + 25, y + 11, 40, col, glyph_name, ink))
        inner.append(text(sx + 75, y + 26, title, size=19.5, weight=750, fill="#f2f6ff" if unread else "#c6d1ef"))
        inner.append(text(sx + 75, y + 48, preview, size=15.5, weight=450, fill="#9eadd8"))
        inner.append(text(sx + 314, y + 25, time_label, size=14, weight=600, fill="#8b9bcb", anchor="end"))
        if unread:
            inner.append(circle(sx + 310, y + 48, 4.5, accent))
    return phone("".join(inner))


def visual_navigation(accent):
    px, py = PHONE_X, PHONE_Y
    sx = px + 12
    inner = [
        glyph("back", sx + 18, py + 60, 21, "#dfe8ff"),
        text(sx + 48, py + 79, "Order details", size=23, weight=750, fill="#f5f8ff"),
        # order hero card
        rect(sx + 16, py + 98, 308, 116, 20, fill="#16203f", stroke="#36477d", sw=1),
        text(sx + 32, py + 134, "Order #2481", size=25, weight=800, fill="#f7faff"),
        rect(sx + 242, py + 112, 68, 28, 14, fill="#34d399", fill_opacity=0.16, stroke="#34d399", sw=1),
        text(sx + 276, py + 131, "Shipped", size=14, weight=800, fill="#34d399", anchor="middle"),
        text(sx + 32, py + 160, "Arriving today · 2 items", size=17, weight=500, fill="#a9b8e2"),
        # tracker
        rect(sx + 44, py + 178, 234, 5, 2.5, fill="#2a3766"),
        rect(sx + 44, py + 178, 156, 5, 2.5, fill="#38bdf8"),
    ]
    for i, (label, col) in enumerate([("Ordered", "#38bdf8"), ("Packed", "#38bdf8"), ("Shipped", "#38bdf8"), ("Delivered", "#46568c")]):
        cx = sx + 44 + i * 78.0
        inner.append(circle(cx, py + 180.5, 6.5, col, stroke="#0b1129", sw=2))
        inner.append(text(cx, py + 204, label, size=12.5, weight=600, fill="#b8c6ea" if i < 3 else "#7f8ebc", anchor="middle"))
    # items
    for i, (name, price, col) in enumerate([("Wireless earbuds", "$24.50", "#8b5cf6"), ("USB-C fast charger", "$10.00", "#22d3ee")]):
        y = py + 228 + i * 64
        inner.append(rect(sx + 16, y, 308, 56, 15, fill="#131c3b", stroke="#2b3969", sw=1))
        inner.append(rect(sx + 27, y + 10, 38, 38, 11, fill=col, fill_opacity=0.22, stroke=col, sw=1))
        inner.append(glyph("image", sx + 36, y + 19, 20, col))
        inner.append(text(sx + 76, y + 27, name, size=18.5, weight=650, fill="#eaf0ff"))
        inner.append(text(sx + 76, y + 46, "Qty 1", size=14, weight=500, fill="#93a3d4"))
        inner.append(text(sx + 310, y + 34, price, size=17.5, weight=750, fill="#f4f8ff", anchor="end"))
    # bottom action
    inner.extend([
        rect(sx + 16, py + 368, 308, 48, 16, fill="#38bdf8"),
        text(sx + 170, py + 399, "Track package", size=19.5, weight=800, fill="#041421", anchor="middle"),
    ])
    callout_inner = "".join([
        text(456, 454, "DEEP LINK", size=13.5, weight=800, fill=accent, spacing=1.1),
        text(456, 480, "/orders/2481", size=21, weight=800, fill="#f7faff", family=MONO),
        text(456, 500, "go_router · fallback ready", size=13.5, weight=550, fill="#a9b8e2"),
    ])
    callout = "".join([
        rect(439, 438, 238, 84, 20, fill="#000000", opacity=0.38, filter_id="floatShadow"),
        rect(438, 430, 238, 84, 20, fill="#101a38", stroke=accent, sw=1.3, stroke_opacity=0.55, fill_opacity=0.97),
        callout_inner,
    ])
    return phone("".join(inner)) + callout


def visual_audio(accent):
    px, py = PHONE_X, PHONE_Y
    sx = px + 12
    cx = sx + 170
    inner = [
        # album art
        rect(cx - 110, py + 56, 220, 220, 32, fill="url(#albumGrad)", stroke="#ffd77a", sw=1.1, stroke_opacity=0.45),
        circle(cx, py + 166, 70, "#ffffff", opacity=0.08),
        circle(cx, py + 166, 47, "#ffffff", opacity=0.1),
        glyph("music", cx - 36, py + 130, 72, "#2b1c00"),
        # meta
        text(cx, py + 318, "New order", size=32, weight=800, fill="#f8faff", anchor="middle"),
        text(cx, py + 344, "MyApp · Audio notification", size=17.2, weight=500, fill="#aab9e2", anchor="middle"),
        # progress
        rect(sx + 40, py + 368, 260, 6, 3, fill="#2a355f"),
        rect(sx + 40, py + 368, 108, 6, 3, fill=accent),
        circle(sx + 148, py + 371, 7.5, "#ffffff"),
        text(sx + 40, py + 396, "01:12", size=15, weight=600, fill="#9fb0dd"),
        text(sx + 300, py + 396, "02:48", size=15, weight=600, fill="#9fb0dd", anchor="end"),
        # controls
        glyph("prev", sx + 66, py + 420, 36, "#dfe8ff"),
        circle(cx, py + 440, 36, accent),
        glyph("pause", cx - 15, py + 424, 30, "#261a00"),
        glyph("next", sx + 238, py + 420, 36, "#dfe8ff"),
    ]
    defs = (
        '<linearGradient id="albumGrad" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#fbbf24"/><stop offset="0.5" stop-color="#f97316"/><stop offset="1" stop-color="#7c2d12"/>'
        '</linearGradient>'
    )
    return phone("".join(inner)), defs


def visual_events(accent):
    x, y, w, h = 470, 28, 484, 484
    parts = [
        rect(x + 2, y + 12, w, h, 22, fill="#000000", opacity=0.42, filter_id="floatShadow"),
        rect(x, y, w, h, 22, fill="#0b1126", stroke="#3c4c84", sw=1.2),
        rect(x, y, w, 48, 22, fill="#111a38"),
        rect(x, y + 26, w, 22, 0, fill="#111a38"),
        circle(x + 22, y + 24, 5.2, "#fb7185"),
        circle(x + 38, y + 24, 5.2, "#fbbf24"),
        circle(x + 54, y + 24, 5.2, "#34d399"),
        text(x + 72, y + 30, "notification_manager.events", size=15.5, weight=600, fill="#b7c4ea", family=MONO),
        rect(x + w - 80, y + 11, 62, 27, 13.5, fill="#34d399", fill_opacity=0.14, stroke="#34d399", sw=1),
        circle(x + w - 65, y + 24.5, 3.6, "#34d399"),
        text(x + w - 56, y + 29, "LIVE", size=12, weight=800, fill="#34d399", spacing=0.5),
    ]
    events = [
        ("12:04:21.084", "sdk_initialized", "appName = 'my_app'", "#e879f9"),
        ("12:04:21.192", "token_generated", "token_length = 163", "#22d3ee"),
        ("12:04:22.560", "notification_received", "id = order_2481", "#fb7185"),
        ("12:04:22.741", "notification_clicked", "route = /orders/2481", "#34d399"),
        ("12:04:22.806", "inbox_updated", "unread = 3", "#fbbf24"),
        ("12:04:23.018", "audio_state_changed", "playing = true", "#38bdf8"),
    ]
    for i, (ts, name, payload, col) in enumerate(events):
        ry = y + 62 + i * 59
        parts += [
            rect(x + 14, ry, w - 28, 54, 13, fill="#121a36", stroke="#2c3a6c", sw=0.9, fill_opacity=0.9),
            circle(x + 30, ry + 27, 4.4, col),
            text(x + 44, ry + 23, name, size=18.5, weight=700, fill=col, family=MONO),
            text(x + w - 26, ry + 22, ts, size=13.2, weight=500, fill="#8b9bc8", family=MONO, anchor="end"),
            text(x + 44, ry + 44, payload, size=14.5, weight=500, fill="#a9b8e2", family=MONO),
        ]
    parts += [
        text(x + 24, y + h - 48, "Stream broadcast + 100-event ring buffer", size=15.5, weight=650, fill="#b7c4ea"),
        text(x + 24, y + h - 24, "onEvent callback · canonical names shared with Dart / Kotlin / Swift", size=13.5, weight=500, fill="#8b9bc8"),
    ]
    return "".join(parts)


def visual_fiam(accent):
    px, py = PHONE_X, PHONE_Y
    sx = px + 12
    inner = [
        # app behind the modal
        text(sx + 20, py + 82, "Shop", size=26, weight=800, fill="#9aa9d4"),
        rect(sx + 18, py + 102, 304, 108, 20, fill="#131c3a", stroke="#2b3969", sw=1),
        rect(sx + 18, py + 226, 148, 140, 18, fill="#121a36", stroke="#2a3766", sw=1),
        rect(sx + 174, py + 226, 148, 140, 18, fill="#121a36", stroke="#2a3766", sw=1),
        rect(sx + 8, py + 48, 324, 424, 24, fill="#03060f", opacity=0.58),
        # modal
        rect(sx + 22, py + 104, 308, 348, 26, fill="#17142a", stroke="#fb923c", sw=1.4, stroke_opacity=0.65, filter_id="cardShadow"),
        rect(sx + 34, py + 116, 284, 132, 20, fill="url(#fiamHero)"),
        circle(sx + 258, py + 148, 40, "#ffffff", opacity=0.12),
        circle(sx + 78, py + 224, 30, "#ffffff", opacity=0.1),
        text(sx + 176, py + 155, "SUMMER SALE", size=16, weight=800, fill="#fff4e6", anchor="middle", spacing=1.5),
        text(sx + 176, py + 207, "30% OFF", size=46, weight=850, fill="#ffffff", anchor="middle", spacing=-1.0),
        text(sx + 176, py + 234, "Use code SUMMER30", size=17, weight=700, fill="#ffe4c7", anchor="middle"),
        text(sx + 52, py + 286, "Weekend flash sale", size=24, weight=800, fill="#f8faff"),
        text(sx + 52, py + 316, "Unlock 30% off all orders", size=17.2, weight=450, fill="#b7c4e6"),
        text(sx + 52, py + 340, "before midnight.", size=17.2, weight=450, fill="#b7c4e6"),
        rect(sx + 52, py + 358, 268, 46, 15, fill="#fb923c"),
        text(sx + 186, py + 389, "Shop now", size=19, weight=850, fill="#2a1300", anchor="middle"),
        text(sx + 186, py + 430, "No thanks", size=16, weight=650, fill="#95a4cf", anchor="middle"),
    ]
    defs = (
        '<linearGradient id="fiamHero" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#fb923c"/><stop offset="0.55" stop-color="#f43f5e"/><stop offset="1" stop-color="#7c1d3f"/>'
        '</linearGradient>'
    )
    return phone("".join(inner)), defs


def code_window(x, y, w, h, title, badge, accent, lines, badge_color=None, font_size=17.5, line_gap=24.0, first_baseline=68.0):
    bc = badge_color or accent
    parts = [
        rect(x + 2, y + 10, w, h, 18, fill="#000000", opacity=0.38, filter_id="floatShadow"),
        rect(x, y, w, h, 18, fill="#0b1125", stroke="#3a4a82", sw=1.2),
        rect(x, y, w, 42, 18, fill="#121a38"),
        rect(x, y + 21, w, 21, 0, fill="#121a38"),
        circle(x + 20, y + 21, 4.6, "#fb7185"),
        circle(x + 35, y + 21, 4.6, "#fbbf24"),
        circle(x + 50, y + 21, 4.6, "#34d399"),
        text(x + 68, y + 27, title, size=14.2, weight=600, fill="#c4d0ee", family=MONO),
    ]
    bw = max(86, int(len(badge) * 7.7 + 26))
    parts += [
        rect(x + w - bw - 12, y + 8, bw, 26, 13, fill=bc, fill_opacity=0.14, stroke=bc, sw=1, stroke_opacity=0.6),
        text(x + w - bw / 2 - 12, y + 25.5, badge, size=11.6, weight=800, fill=bc, anchor="middle", spacing=0.2),
    ]
    for i, spans in enumerate(lines):
        ly = y + first_baseline + i * line_gap
        parts.append(text(x + 16, ly, f"{i + 1}", size=13, weight=500, fill="#52618f", family=MONO))
        parts.append(rich_text(x + 42, ly, spans, size=font_size, weight=500))
    return "".join(parts)


def visual_native(accent):
    kw = "#c792ea"
    typ = "#82aaff"
    fn = "#ffcb6b"
    st = "#c3e88d"
    pn = "#9aa7d0"
    pl = "#d7e0ff"
    kt_lines = [
        [("package", kw), (" com.myapp.notifications", pl)],
        [("class", kw), (" NotificationEngine", typ), (" : ", pn), ("Plugin", pl), (" {", pn)],
        [("  override fun ", kw), ("configure", fn), ("(ctx: Context) {", pl)],
        [("    NotificationChannel", typ), ("(\"orders\", ", st), ("\"Orders\"", st), (")", pn)],
        [("    AlarmManager", typ), (".schedule(ctx, payload)", pl)],
        [("  }", pn)],
        [("}", pn)],
    ]
    swift_lines = [
        [("final class ", kw), ("NotificationEngine", typ), (" {", pn)],
        [("  func ", kw), ("configure", fn), ("() {", pn)],
        [("    UNUserNotificationCenter", typ), (".current()", pl)],
        [("      .delegate = ", pl), ("self", kw)],
        [("    NotificationCenter", typ), (".add(request)", pl)],
        [("  }", pn)],
        [("}", pn)],
    ]
    top = code_window(470, 22, 488, 224, "NotificationEngine.kt", "ANDROID · KOTLIN", accent, kt_lines, accent, font_size=16.8, line_gap=23.5, first_baseline=67)
    bottom = code_window(496, 256, 462, 212, "NotificationEngine.swift", "iOS · SWIFT + NSE", accent, swift_lines, "#a78bfa", font_size=17.2, line_gap=22.5, first_baseline=66)
    footer = (
        rect(496, 480, 462, 44, 14, fill="#101a38", stroke=accent, sw=1, stroke_opacity=0.5, fill_opacity=0.9)
        + glyph("check", 510, 493, 19, accent)
        + text(538, 508, "~4,300 native lines included · NSE template ready", size=15.2, weight=700, fill="#dbe4ff")
    )
    return top + bottom + footer


def visual_protocol(accent):
    pn = "#9aa7d0"
    st = "#c3e88d"
    strc = "#a5d6ff"
    lines = [
        [("{", pn)],
        [("  \"id\"", st), (": ", pn), ("\"order_2481\"", strc), (",", pn)],
        [("  \"type\"", st), (": ", pn), ("\"order\"", strc), (",", pn)],
        [("  \"title\"", st), (": ", pn), ("\"Order shipped\"", strc), (",", pn)],
        [("  \"body\"", st), (": ", pn), ("\"Your order is on the way\"", strc), (",", pn)],
        [("  \"navigation\"", st), (": {", pn)],
        [("    \"route\"", st), (": ", pn), ("\"/orders/2481\"", strc)],
        [("  },", pn)],
        [("  \"android\"", st), (": { ", pn), ("\"channel\"", st), (": ", pn), ("\"orders\"", strc), (" }", pn)],
        [("}", pn)],
    ]
    top = code_window(470, 22, 488, 330, "notify_payload.json", "SHARED SCHEMA", accent, lines, accent, font_size=18.2, line_gap=25.8, first_baseline=69)
    card1 = "".join([
        rect(470, 360, 488, 62, 15, fill="#101a38", stroke="#3d4d84", sw=1),
        text(486, 385, "NotifyPayloadParser.parse()", size=17.5, weight=700, fill=accent, family=MONO),
        text(486, 407, "validation + normalization", size=15, weight=500, fill="#a9b8e2"),
    ])
    card2 = "".join([
        rect(470, 430, 488, 62, 15, fill="#101a38", stroke="#3d4d84", sw=1),
        text(486, 455, "FcmCodec.toFcm()", size=17.5, weight=700, fill=accent, family=MONO),
        text(486, 477, "FCM HTTP v1 mapping", size=15, weight=500, fill="#a9b8e2"),
    ])
    footer = text(486, 522, "Dart · TypeScript · backend use the same schema and fixtures", size=15.4, weight=600, fill="#aebce6")
    return top + card1 + card2 + footer


# ---------------------------------------------------------------------------
# Before / after comparison card
# ---------------------------------------------------------------------------

def comparison_svg(flutter_version: str, rn_version: str) -> str:
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="560" viewBox="0 0 1000 560" role="img" aria-label="Same features, 74 percent less integration code">',
        "<defs>",
        f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{INK}"/><stop offset="0.6" stop-color="#101837"/><stop offset="1" stop-color="{INK2}"/></linearGradient>',
        '<radialGradient id="red" cx="0.12" cy="0.08" r="0.55"><stop offset="0" stop-color="#fb7185" stop-opacity="0.22"/><stop offset="0.64" stop-color="#fb7185" stop-opacity="0"/></radialGradient>',
        '<radialGradient id="green" cx="0.88" cy="0.92" r="0.58"><stop offset="0" stop-color="#34d399" stop-opacity="0.24"/><stop offset="0.64" stop-color="#34d399" stop-opacity="0"/></radialGradient>',
        "</defs>",
        rect(0, 0, 1000, 560, fill="url(#bg)"),
        rect(0, 0, 1000, 560, fill="url(#red)"),
        rect(0, 0, 1000, 560, fill="url(#green)"),
        text(34, 50, "Same features. 74% less integration code.", size=36, weight=800, fill=TEXT, spacing=-0.8),
        text(34, 80, "FCM push + local notification + tap navigation + inbox — same sample app, Flutter & React Native", size=18.5, weight=500, fill=MUTED),
        rect(804, 24, 162, 34, 17, fill="#8b5cf6", fill_opacity=0.16, stroke="#8b5cf6", sw=1, stroke_opacity=0.45),
        text(885, 47, "BEFORE vs AFTER", size=14, weight=800, fill="#c4b5fd", anchor="middle", spacing=1.0),
        # left panel
        rect(34, 104, 448, 368, 20, fill="#301622", fill_opacity=0.94, stroke="#fb7185", sw=1.2, stroke_opacity=0.55),
        text(52, 144, "WITHOUT PACKAGE", size=24, weight=800, fill="#fb7185"),
        text(52, 210, "187", size=70, weight=800, fill="#fb7185", spacing=-2),
        text(176, 202, "lines of app code", size=20, weight=500, fill="#c3cdec"),
        rect(52, 228, 412, 104, 13, fill="#060a1c", stroke="#5064aa", sw=1, fill_opacity=0.68),
        text(66, 252, "dependencies:", size=15, weight=600, fill="#8d9ecf", family=MONO),
        text(66, 277, "firebase_core + firebase_messaging", size=15.5, weight=600, fill="#cfe0ff", family=MONO),
        text(66, 300, "flutter_local_notifications", size=15.5, weight=600, fill="#cfe0ff", family=MONO),
        text(66, 323, "shared_preferences", size=15.5, weight=600, fill="#cfe0ff", family=MONO),
    ]
    left_items = [
        "Manual FCM init, token, refresh, taps",
        "Manual local notification channel + payload",
        "Manual inbox JSON + SharedPreferences glue",
        "Basic MaterialBanner only (no 8 styles)",
    ]
    for i, item in enumerate(left_items):
        parts.append(text(52, 364 + i * 29, "• " + item, size=18.5, fill="#dbe3ff"))
    # right panel
    parts += [
        rect(518, 104, 448, 368, 20, fill="#10342c", fill_opacity=0.94, stroke="#34d399", sw=1.2, stroke_opacity=0.65),
        text(536, 144, "WITH notification_manager", size=24, weight=800, fill="#34d399"),
        text(536, 210, "83", size=70, weight=800, fill="#34d399", spacing=-2),
        text(640, 202, "lines of app code", size=20, weight=500, fill="#c3cdec"),
        rect(536, 228, 412, 104, 13, fill="#060a1c", stroke="#5064aa", sw=1, fill_opacity=0.68),
        text(550, 250, "dependencies:", size=14.5, weight=600, fill="#8d9ecf", family=MONO),
        text(550, 274, "notification_manager_flutter: ^" + flutter_version, size=14.5, weight=600, fill="#cfe0ff", family=MONO),
        text(550, 297, "notification-manager-react-native: ^" + rn_version, size=14.5, weight=600, fill="#cfe0ff", family=MONO),
        text(550, 321, "(protocol + platform interface + engines transitively)", size=12.6, weight=600, fill="#8fa1d6", family=MONO),
    ]
    right_items = [
        "configure() + InAppHost + navigation adapter",
        "Typed payload parser + local show/schedule",
        "Persistent inbox, sync and unread counts",
        "8 in-app styles, audio, events, native engines",
    ]
    for i, item in enumerate(right_items):
        parts.append(text(536, 364 + i * 29, "• " + item, size=18.5, fill="#dbe3ff"))
    parts += [
        # arrow between panels
        circle(500, 286, 21, "#131c3d", stroke="#8ea0d8", sw=1.2, stroke_opacity=0.6),
        text(500, 294, "→", size=24, weight=700, fill="#c5d1ff", anchor="middle"),
        # footer
        rect(34, 486, 932, 58, 15, fill="#111937", stroke="#485ca0", sw=1, fill_opacity=0.88),
        text(52, 511, "Integration logic only: 146 lines → 38 lines (74% less)", size=17.5, weight=800, fill=TEXT),
        text(948, 532, "Extra features already inside: ~4,300 native lines + scheduling, audio, deep links, badges", size=14.2, weight=600, fill="#b9c4ea", anchor="end"),
        "</svg>",
    ]
    return "\n".join(parts)


FEATURES = [
    ("feature-push", "#22d3ee", "Feature 01 · Push", ["FCM Push", "Transport"],
     "Token, refresh, foreground, background and cold-start taps in one pipeline.",
     ["Token + automatic refresh", "Foreground in-app handling", "Tap & cold-start routing"], visual_push),
    ("feature-local", "#8b5cf6", "Feature 02 · Local", ["Local", "Notifications"],
     "Show, schedule, cancel and pending list with Android channels.",
     ["showLocalNotification()", "scheduleLocalNotification()", "getPending / cancel / channels"], visual_local),
    ("feature-in-app", "#fb7185", "Feature 03 · In-App", ["Custom", "In-App UI"],
     "8 built-in styles, animations, queue and full theming.",
     ["8 styles + custom builder", "Queue, swipe, auto-dismiss", "Image / icon / theme builders"], visual_inapp),
    ("feature-inbox", "#34d399", "Feature 04 · Inbox", ["Persistent", "Inbox"],
     "Unread counts, paging, read/delete and optional backend sync.",
     ["SharedPreferences / custom store", "Unread filter + paging", "Two-way sync contract"], visual_inbox),
    ("feature-navigation", "#38bdf8", "Feature 05 · Navigation", ["Navigation &", "Deep Links"],
     "Readiness queue, fallback routes, safe deep links and adapters.",
     ["Navigator + GoRouter adapters", "Queued until router ready", "Unsafe link schemes rejected"], visual_navigation),
    ("feature-audio", "#fbbf24", "Feature 06 · Audio", ["Audio", "Notifications"],
     "HTTPS streaming playback with lock-screen controls and state events.",
     ["play / pause / resume / seek", "Android + iOS native player", "ValueListenable state"], visual_audio),
    ("feature-events", "#e879f9", "Feature 07 · Events", ["Unified Event", "Stream"],
     "Canonical event names shared across Flutter, React Native, Kotlin & Swift.",
     ["Stream + ring buffer", "25+ canonical events", "Optional onEvent callback"], visual_events),
    ("feature-fiam", "#fb923c", "Feature 08 · FIAM", ["Firebase In-App", "Messaging"],
     "Optional FIAM bridge with events and impression hooks.",
     ["Toggle via config.fiam", "isAvailable check", "Emits FIAM events"], visual_fiam),
    ("feature-native", "#818cf8", "Included engines", ["Native Engines", "Bundled"],
     "Kotlin engine for Android + Swift engine & NSE template for iOS.",
     ["Android: Kotlin engine", "iOS: Swift + service extension", "No extra native code to write"], visual_native),
    ("feature-protocol", "#2dd4bf", "Shared protocol", ["One Payload", "Schema"],
     "Same validation and FCM mapping across Dart, TypeScript and your backend.",
     ["NotifyPayloadParser", "NotificationManagerFcmCodec", "Shared schema + fixtures"], visual_protocol),
]


def main() -> None:
    for name, accent, eyebrow, title_lines, subtitle, bullets, visual_fn in FEATURES:
        result = visual_fn(accent)
        if isinstance(result, tuple):
            visual, visual_defs = result
        else:
            visual, visual_defs = result, ""
        svg = card_frame(accent, eyebrow, title_lines, subtitle, bullets, visual, visual_defs)
        path = ASSETS / f"{name}.svg"
        path.write_text(svg, encoding="utf-8")
        print(f"  {path.relative_to(ROOT)}  ({path.stat().st_size / 1024:.1f} KB)")
    comp = comparison_svg("1.0.6", "1.0.4")
    path = ASSETS / "comparison.svg"
    path.write_text(comp, encoding="utf-8")
    print(f"  {path.relative_to(ROOT)}  ({path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
