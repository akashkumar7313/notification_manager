#!/usr/bin/env python3
"""Generate the README banner and demo assets for Notification Manager.

Pure Pillow (no network or AI service required). Run from the repository root:

    python3 scripts/generate_assets.py
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "docs" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_REGULAR = "/System/Library/Fonts/Supplemental/Arial.ttf"
FONT_MONO = "/System/Library/Fonts/Menlo.ttc"

INK = (7, 11, 31)
INK_2 = (19, 26, 58)
CARD = (17, 25, 55)
CARD_2 = (25, 36, 78)
BORDER = (58, 76, 140)
TEXT = (244, 247, 255)
MUTED = (157, 170, 214)
VIOLET = (139, 92, 246)
CYAN = (34, 211, 238)
EMERALD = (52, 211, 153)
AMBER = (251, 191, 36)
ROSE = (251, 113, 133)


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def vertical_gradient(size: tuple[int, int], top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    w, h = size
    base = Image.new("RGB", (1, h))
    px = base.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
    return base.resize((w, h))


def radial_glow(size: tuple[int, int], center: tuple[int, int], radius: int, color: tuple[int, int, int], strength: int = 110) -> Image.Image:
    """Return an RGBA layer with a soft radial glow."""
    w, h = size
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = center
    steps = 26
    for i in range(steps, 0, -1):
        r = int(radius * i / steps)
        alpha = int(strength * (1 - i / (steps + 1)) ** 1.7)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color + (alpha,))
    return layer.filter(ImageFilter.GaussianBlur(radius / 4))


def rounded_panel(draw: ImageDraw.ImageDraw, box, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def pill(draw: ImageDraw.ImageDraw, xy, text: str, fnt, bg, fg, outline=None, pad_x=14, pad_y=7):
    x, y = xy
    bbox = draw.textbbox((0, 0), text, font=fnt)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    w = tw + pad_x * 2
    h = th + pad_y * 2
    draw.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=bg, outline=outline, width=1)
    draw.text((x + pad_x, y + pad_y - bbox[1]), text, font=fnt, fill=fg)
    return w, h


def draw_banner_frame(t: float, scale: int = 2) -> Image.Image:
    """One frame of the hero banner animation. t cycles 0..1."""
    W, H = 1000 * scale, 420 * scale
    S = scale
    phase = t * math.tau

    bg = vertical_gradient((W, H), INK, INK_2).convert("RGBA")
    bg.alpha_composite(radial_glow((W, H), (int(820 * S + math.sin(phase) * 12 * S), int(110 * S)), int(260 * S), VIOLET, 115))
    bg.alpha_composite(radial_glow((W, H), (int(210 * S + math.cos(phase) * 14 * S), int(370 * S)), int(230 * S), CYAN, 62))
    bg.alpha_composite(radial_glow((W, H), (int(560 * S), int(30 * S)), int(170 * S), ROSE, 36))

    draw = ImageDraw.Draw(bg, "RGBA")

    # Subtle grid dots
    for gx in range(40, 1000, 48):
        for gy in range(32, 420, 48):
            a = 16 + int(10 * math.sin(phase + gx * 0.02 + gy * 0.03))
            draw.ellipse((gx * S - 1 * S, gy * S - 1 * S, gx * S + 1 * S, gy * S + 1 * S), fill=(160, 180, 255, a))

    # Small overline pill
    f_small = font(FONT_BOLD, 12 * S)
    pill(draw, (56 * S, 48 * S), "OPEN SOURCE  •  MIT LICENSE", f_small, (139, 92, 246, 38), (196, 181, 253, 255), outline=(139, 92, 246, 120))

    # Title with animated sheen
    f_title = font(FONT_BOLD, 54 * S)
    title = "Notification Manager"
    draw.text((54 * S, 88 * S), title, font=f_title, fill=TEXT)
    bbox = draw.textbbox((54 * S, 88 * S), title, font=f_title)
    title_w = bbox[2] - bbox[0]
    sheen_x = 54 + ((t * 2.2) % 1.25) * (title_w / S + 220) - 140
    sheen = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sx = int(sheen_x * S)
    sd.polygon(
        [(sx, 70 * S), (sx + 38 * S, 70 * S), (sx + 10 * S, 170 * S), (sx - 28 * S, 170 * S)],
        fill=(255, 255, 255, 34),
    )
    sheen = sheen.filter(ImageFilter.GaussianBlur(5 * S))
    text_mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(text_mask).text((54 * S, 88 * S), title, font=f_title, fill=255)
    mask = Image.composite(sheen.split()[3], Image.new("L", (W, H), 0), text_mask)
    sheen.putalpha(mask)
    bg.alpha_composite(sheen)
    draw = ImageDraw.Draw(bg, "RGBA")

    f_sub = font(FONT_REGULAR, 20 * S)
    draw.text((56 * S, 170 * S), "One payload. One pipeline.", font=f_sub, fill=TEXT)
    draw.text((56 * S, 200 * S), "Push, local, in-app UI, inbox, navigation & audio", font=font(FONT_REGULAR, 17 * S), fill=MUTED)
    draw.text((56 * S, 226 * S), "for Flutter and React Native.", font=font(FONT_REGULAR, 17 * S), fill=MUTED)

    # Feature pills with a moving highlight
    features = [
        ("Push", CYAN),
        ("Local", VIOLET),
        ("In-App UI", ROSE),
        ("Inbox", EMERALD),
        ("Audio", AMBER),
    ]
    f_pill = font(FONT_BOLD, 13 * S)
    x = 56 * S
    active = int(t * len(features) * 2) % len(features)
    for i, (label, color) in enumerate(features):
        is_active = i == active
        bgc = color + ((58 if is_active else 26),)
        outline = color + ((210 if is_active else 95),)
        draw.rounded_rectangle(
            (x, 274 * S, x + (int(draw.textlength(label, font=f_pill)) + 40 * S), 306 * S),
            radius=16 * S,
            fill=bgc,
            outline=outline,
            width=1 * S,
        )
        draw.ellipse((x + 14 * S, 285 * S, x + 24 * S, 295 * S), fill=color + (255,))
        draw.text((x + 31 * S, 282 * S), label, font=f_pill, fill=(244, 247, 255, 255))
        x += int(draw.textlength(label, font=f_pill)) + 56 * S

    # Author attribution line
    f_author = font(FONT_REGULAR, 13 * S)
    draw.text((56 * S, 356 * S), "by Akash Kumar Prajapati", font=f_author, fill=(207, 216, 246, 230))
    draw.text((264 * S, 356 * S), "github.com/akashkumar7313/notification_manager", font=font(FONT_MONO, 11 * S), fill=(140, 156, 206, 230))

    # ---------------- Phone mock ----------------
    phone_w, phone_h = 206, 352
    px = 754 * S
    py = int((34 + math.sin(phase) * 4) * S)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (px - 10 * S, py + 12 * S, px + (phone_w + 10) * S, py + (phone_h + 18) * S),
        radius=38 * S,
        fill=(2, 5, 18, 150),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(16 * S))
    bg.alpha_composite(shadow)
    draw = ImageDraw.Draw(bg, "RGBA")

    # Pulsing ring around phone
    ring_r = int((210 + 18 * math.sin(phase)) * S)
    cx, cy = int((px + phone_w * S / 2) // 1), int((py + phone_h * S / 2) // 1)
    ring = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(ring).ellipse((cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r), outline=(139, 92, 246, 48), width=2 * S)
    ring = ring.filter(ImageFilter.GaussianBlur(3 * S))
    bg.alpha_composite(ring)
    draw = ImageDraw.Draw(bg, "RGBA")

    rounded_panel(draw, (px, py, px + phone_w * S, py + phone_h * S), 34 * S, (13, 20, 47, 255), outline=BORDER + (255,), width=2 * S)
    # Screen
    rounded_panel(draw, (px + 10 * S, py + 12 * S, px + (phone_w - 10) * S, py + (phone_h - 12) * S), 26 * S, (8, 13, 34, 255), outline=(37, 51, 102, 255), width=1 * S)
    # Notch
    draw.rounded_rectangle((px + 68 * S, py + 18 * S, px + 138 * S, py + 30 * S), radius=6 * S, fill=(3, 6, 18, 255))
    # Status dots
    draw.text((px + 22 * S, py + 38 * S), "9:41", font=font(FONT_BOLD, 9 * S), fill=MUTED)
    draw.ellipse((px + 150 * S, py + 42 * S, px + 156 * S, py + 48 * S), fill=EMERALD)
    draw.ellipse((px + 162 * S, py + 42 * S, px + 168 * S, py + 48 * S), fill=CYAN)

    heading_f = font(FONT_BOLD, 13 * S)
    draw.text((px + 22 * S, py + 60 * S), "Notifications", font=heading_f, fill=TEXT)
    badge_n = 1 + int(t * 3) % 3
    draw.rounded_rectangle((px + 138 * S, py + 57 * S, px + 162 * S, py + 73 * S), radius=8 * S, fill=VIOLET + (255,))
    draw.text((px + 148 * S, py + 60 * S), str(badge_n), font=font(FONT_BOLD, 9 * S), fill=TEXT)

    # Animated notification cards inside phone
    cards = [
        ("New order #2481", "2 items • $34.50", CYAN, "order"),
        ("Priya sent a message", "Are we still on for 6?", ROSE, "chat"),
        ("Flash sale — 30% off", "Ends in 02:14:09", AMBER, "promo"),
    ]
    f_card_t = font(FONT_BOLD, 10 * S)
    f_card_b = font(FONT_REGULAR, 8 * S)
    for i, (ct, cb, col, _) in enumerate(cards):
        bob = math.sin(phase + i * 1.9) * 3
        cy0 = py + int((92 + i * 76 + bob) * S)
        # Slide the active card in gently
        slide = 0
        active_card = int(t * 4) % 3
        if i == active_card:
            slide = int(math.sin(t * math.tau * 4) * 4 * S)
        cx0 = px + int(20 * S) + slide
        cx1 = px + int(186 * S) + slide
        rounded_panel(draw, (cx0, cy0, cx1, cy0 + int(62 * S)), 14 * S, CARD + (255,), outline=(48, 65, 127, 255), width=1 * S)
        draw.rounded_rectangle((cx0 + 8 * S, cy0 + 10 * S, cx0 + 12 * S, cy0 + 52 * S), radius=2 * S, fill=col + (255,))
        draw.ellipse((cx0 + 22 * S, cy0 + 13 * S, cx0 + 44 * S, cy0 + 35 * S), fill=col + (50,), outline=col + (210,), width=1 * S)
        draw.text((cx0 + 30 * S, cy0 + 18 * S), {"order": "#", "chat": "@", "promo": "%"}[cards[i][3]], font=font(FONT_BOLD, 11 * S), fill=col)
        draw.text((cx0 + 52 * S, cy0 + 13 * S), ct, font=f_card_t, fill=TEXT)
        draw.text((cx0 + 52 * S, cy0 + 30 * S), cb, font=f_card_b, fill=MUTED)
        # action bars
        draw.rounded_rectangle((cx0 + 52 * S, cy0 + 45 * S, cx0 + 102 * S, cy0 + 55 * S), radius=5 * S, fill=col + (210,))
        draw.text((cx0 + 63 * S, cy0 + 47 * S), "Open", font=font(FONT_BOLD, 6 * S), fill=(8, 12, 30, 255))

    # Bottom dock
    dock_y = py + 318 * S
    for j, c in enumerate([VIOLET, CYAN, ROSE, AMBER]):
        dx = px + (29 + j * 43) * S
        draw.rounded_rectangle((dx, dock_y, dx + 26 * S, dock_y + 18 * S), radius=7 * S, fill=(24, 34, 74, 255))
        draw.ellipse((dx + 9 * S, dock_y + 5 * S, dx + 17 * S, dock_y + 13 * S), fill=c + (230,))

    # Floating mini badges outside phone
    float_f = font(FONT_BOLD, 10 * S)
    fx = px - 46 * S + math.sin(phase) * 5 * S
    fy = py + 78 * S + math.cos(phase) * 4 * S
    rounded_panel(draw, (fx, fy, fx + 72 * S, fy + 28 * S), 14 * S, (17, 25, 55, 240), outline=CYAN + (170,), width=1 * S)
    draw.ellipse((fx + 9 * S, fy + 9 * S, fx + 19 * S, fy + 19 * S), fill=CYAN)
    draw.text((fx + 25 * S, fy + 8 * S), "FCM push", font=font(FONT_BOLD, 8 * S), fill=TEXT)

    fx2 = px + 186 * S + math.cos(phase + 1) * 5 * S
    fy2 = py + 186 * S + math.sin(phase + 1) * 4 * S
    rounded_panel(draw, (fx2, fy2, fx2 + 64 * S, fy2 + 28 * S), 14 * S, (17, 25, 55, 240), outline=EMERALD + (170,), width=1 * S)
    draw.ellipse((fx2 + 9 * S, fy2 + 9 * S, fx2 + 19 * S, fy2 + 19 * S), fill=EMERALD)
    draw.text((fx2 + 25 * S, fy2 + 8 * S), "Inbox", font=font(FONT_BOLD, 8 * S), fill=TEXT)

    return bg.convert("RGB").resize((W // S, H // S), Image.LANCZOS)


def draw_style_frame(t: float, scale: int = 2) -> Image.Image:
    """A looping animation that cycles three in-app notification styles."""
    W, H = 760 * scale, 300 * scale
    S = scale
    phase = t * math.tau
    bg = vertical_gradient((W, H), (9, 13, 35), (19, 27, 62)).convert("RGBA")
    bg.alpha_composite(radial_glow((W, H), (int(380 * S), int(260 * S)), int(260 * S), VIOLET, 70))
    draw = ImageDraw.Draw(bg, "RGBA")

    draw.text((34 * S, 24 * S), "Custom in-app notification styles", font=font(FONT_BOLD, 18 * S), fill=TEXT)
    draw.text((34 * S, 50 * S), "8 built-in styles • themeable • dark-surface ready", font=font(FONT_REGULAR, 12 * S), fill=MUTED)

    styles = [
        ("order", "Order shipped", "Your order #2481 is on the way", "Track order", CYAN, "#"),
        ("chat", "New message from Priya", "Are we still on for 6?", "Reply", ROSE, "@"),
        ("promo", "Flash sale — 30% off", "Use code NOTIFY30 before midnight", "Shop now", AMBER, "%"),
    ]
    seg = 3
    idx = int(t * seg) % 3
    local = (t * seg) % 1.0
    # ease in/out slide
    ease = 0.5 - 0.5 * math.cos(min(1.0, local * 3.2) * math.pi) if local < 0.32 else (1.0 if local < 0.8 else 0.5 + 0.5 * math.cos((local - 0.8) / 0.2 * math.pi))
    ease = max(0.0, min(1.0, ease))
    label, title, body, action, color, glyph = styles[idx]

    card_w = 520
    cx0 = int((380 - card_w / 2) * S + (1 - ease) * 26 * S)
    cx1 = cx0 + card_w * S
    cy0, cy1 = 112 * S, 240 * S
    # shadow
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((cx0, cy0 + 8 * S, cx1, cy1 + 10 * S), radius=22 * S, fill=(2, 5, 18, 130))
    bg.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(12 * S)))
    draw = ImageDraw.Draw(bg, "RGBA")

    rounded_panel(draw, (cx0, cy0, cx1, cy1), 22 * S, CARD + (255,), outline=BORDER + (230,), width=2 * S)
    tint = tuple(int(CARD[i] * 0.78 + color[i] * 0.22) for i in range(3)) + (255,)
    draw.rounded_rectangle((cx0 + 18 * S, cy0 + 24 * S, cx0 + 74 * S, cy0 + 80 * S), radius=16 * S, fill=tint, outline=color + (230,), width=2 * S)
    draw.text((cx0 + 38 * S, cy0 + 38 * S), glyph, font=font(FONT_BOLD, 24 * S), fill=color)
    draw.text((cx0 + 94 * S, cy0 + 22 * S), label.upper(), font=font(FONT_BOLD, 10 * S), fill=color)
    draw.text((cx0 + 94 * S, cy0 + 40 * S), title, font=font(FONT_BOLD, 19 * S), fill=TEXT)
    draw.text((cx0 + 94 * S, cy0 + 68 * S), body, font=font(FONT_REGULAR, 13 * S), fill=MUTED)
    draw.rounded_rectangle((cx0 + 94 * S, cy0 + 94 * S, cx0 + 194 * S, cy0 + 124 * S), radius=15 * S, fill=color + (235,))
    draw.text((cx0 + 122 * S, cy0 + 102 * S), action, font=font(FONT_BOLD, 12 * S), fill=(8, 12, 30, 255))
    # close button
    draw.ellipse((cx1 - 48 * S, cy0 + 18 * S, cx1 - 20 * S, cy0 + 46 * S), fill=(36, 48, 96, 255))
    draw.line((cx1 - 40 * S, cy0 + 26 * S, cx1 - 28 * S, cy0 + 38 * S), fill=MUTED, width=2 * S)
    draw.line((cx1 - 28 * S, cy0 + 26 * S, cx1 - 40 * S, cy0 + 38 * S), fill=MUTED, width=2 * S)

    # Progress dots
    for i in range(3):
        active = i == idx
        dot_color = (styles[i][4] + (255,)) if active else (88, 105, 165, 255)
        r = 5 if active else 3
        dx = 380 + (i - 1) * 26
        draw.ellipse(((dx - r) * S, (266 - r) * S, (dx + r) * S, (266 + r) * S), fill=dot_color)

    # Audio waveform decoration bottom-left
    for i in range(18):
        h = 6 + int(10 * abs(math.sin(phase * 2 + i * 0.6)))
        x = (38 + i * 7) * S
        draw.rounded_rectangle((x, (274 - h) * S, x + 3 * S, 274 * S), radius=2 * S, fill=CYAN + (150,))

    return bg.convert("RGB").resize((W // S, H // S), Image.LANCZOS)


def save_gif(frames: list[Image.Image], path: Path, duration: int = 70):
    """Save frames as an optimized looping GIF with a shared adaptive palette."""
    palette_src = frames[len(frames) // 2]
    pal = palette_src.quantize(colors=64, method=Image.Quantize.MEDIANCUT)
    p_frames = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    p_frames[0].save(
        path,
        save_all=True,
        append_images=p_frames[1:],
        duration=duration,
        loop=0,
        optimize=True,
        disposal=2,
    )


def main():
    frames = [draw_banner_frame(i / 24) for i in range(24)]
    frames[6].save(ASSETS / "banner.png", optimize=True)
    save_gif(frames, ASSETS / "banner.gif", duration=100)

    style_frames = [draw_style_frame(i / 24) for i in range(24)]
    style_frames[6].save(ASSETS / "in-app-styles.png", optimize=True)
    save_gif(style_frames, ASSETS / "in-app-styles.gif", duration=100)

    print("Generated:")
    for name in ("banner.png", "banner.gif", "in-app-styles.png", "in-app-styles.gif"):
        p = ASSETS / name
        print(f"  {p.relative_to(ROOT)}  ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
