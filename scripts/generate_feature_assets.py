#!/usr/bin/env python3
"""Generate the feature showcase cards used in the READMEs.

Renders small HTML mockups with headless Chrome so text is crisp and the
illustrations match the dark purple/cyan theme of the banner and GIFs.

Run from the repository root:

    python3 scripts/generate_feature_assets.py
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "docs" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

CHROME_CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
]

BASE_CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 900px; height: 420px; overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Arial, sans-serif;
  color: #f4f7ff;
  background: #070b1f;
}
.card {
  position: relative; width: 900px; height: 420px;
  padding: 36px 40px;
  background:
    radial-gradient(520px 320px at 88% 12%, rgba(139, 92, 246, .32), transparent 62%),
    radial-gradient(420px 300px at 8% 96%, rgba(34, 211, 238, .18), transparent 64%),
    linear-gradient(135deg, #070b1f 0%, #101837 58%, #131b40 100%);
  overflow: hidden;
}
.card::after {
  content: ""; position: absolute; inset: 0;
  background-image: radial-gradient(rgba(160, 180, 255, .10) 1px, transparent 1px);
  background-size: 24px 24px; pointer-events: none;
}
.content { position: relative; z-index: 2; display: flex; gap: 30px; height: 100%; }
.left { flex: 1 1 48%; min-width: 0; display: flex; flex-direction: column; }
.right { flex: 1 1 52%; min-width: 0; position: relative; }
.eyebrow {
  display: inline-flex; align-items: center; gap: 8px; width: fit-content;
  padding: 6px 12px; border-radius: 999px; font-size: 11px; font-weight: 800;
  letter-spacing: 1.4px; text-transform: uppercase; color: #c4b5fd;
  background: rgba(139, 92, 246, .16); border: 1px solid rgba(139, 92, 246, .45);
}
.eyebrow .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 12px var(--accent); }
h1 { margin-top: 18px; font-size: 36px; line-height: 1.06; letter-spacing: -1px; font-weight: 800; }
.sub { margin-top: 12px; font-size: 14.5px; line-height: 1.45; color: #9daad6; max-width: 360px; }
ul { list-style: none; margin-top: 18px; display: flex; flex-direction: column; gap: 9px; }
li { display: flex; align-items: center; gap: 9px; font-size: 12.5px; color: #dbe3ff; }
li::before {
  content: ""; width: 8px; height: 8px; border-radius: 3px; background: var(--accent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 70%, transparent); flex: none;
}
.panel {
  border-radius: 20px; border: 1px solid rgba(88, 108, 180, .55);
  background: linear-gradient(160deg, rgba(22, 31, 66, .96), rgba(13, 20, 47, .96));
  box-shadow: 0 20px 50px rgba(2, 5, 18, .55);
}
.phone {
  width: 218px; height: 340px; margin: 6px 0 0 16px; padding: 12px;
  border-radius: 34px; border: 2px solid #3a4c8c;
  background: linear-gradient(180deg, #131c40, #0b1028);
  box-shadow: 0 24px 60px rgba(2, 5, 18, .65), 0 0 50px rgba(139, 92, 246, .22);
  position: relative;
}
.phone::before {
  content: ""; position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
  width: 68px; height: 10px; border-radius: 999px; background: #030614;
}
.screen {
  width: 100%; height: 100%; border-radius: 24px; background: #090e24;
  border: 1px solid #253366; padding: 26px 10px 10px; overflow: hidden;
}
.screen-title { font-size: 10px; font-weight: 800; color: #8e9bc9; letter-spacing: .4px; margin-bottom: 9px; padding-left: 2px; }
.notif {
  display: flex; gap: 8px; padding: 10px; border-radius: 13px; margin-bottom: 8px;
  background: rgba(25, 35, 75, .95); border: 1px solid rgba(72, 92, 160, .65);
}
.notif .ico {
  width: 26px; height: 26px; border-radius: 8px; flex: none; display: grid; place-items: center;
  font-size: 12px; font-weight: 800; color: #080c1e; background: var(--accent);
}
.notif .t { font-size: 10px; font-weight: 800; line-height: 1.2; }
.notif .b { margin-top: 3px; font-size: 8px; color: #9daad6; line-height: 1.3; }
.notif .meta { margin-top: 5px; font-size: 7px; color: var(--accent); font-weight: 700; letter-spacing: .3px; }
.chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px;
  font-size: 9px; font-weight: 700; color: #dbe3ff;
  background: rgba(34, 44, 88, .95); border: 1px solid rgba(91, 112, 190, .65);
}
.chip.accent { color: var(--accent); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.floating { position: absolute; z-index: 5; }
.glow-ring {
  position: absolute; width: 300px; height: 300px; border-radius: 50%;
  border: 1px solid rgba(139, 92, 246, .35); filter: blur(.4px);
}
"""

HTML = """<!doctype html><html><head><meta charset="utf-8"><style>{css}
:root {{ --accent: {accent}; }}
</style></head><body><div class="card"><div class="content">
<div class="left">
  <div class="eyebrow"><span class="dot"></span>{eyebrow}</div>
  <h1>{title}</h1>
  <div class="sub">{sub}</div>
  <ul>{bullets}</ul>
</div>
<div class="right">{visual}</div>
</div></div></body></html>"""


def bullets(items: list[str]) -> str:
    return "".join(f"<li>{item}</li>" for item in items)


def notif(icon: str, title: str, body: str, meta: str = "") -> str:
    meta_html = f'<div class="meta">{meta}</div>' if meta else ""
    return (
        '<div class="notif">'
        f'<div class="ico">{icon}</div>'
        f'<div><div class="t">{title}</div><div class="b">{body}</div>{meta_html}</div>'
        "</div>"
    )


def feature(name: str, accent: str, eyebrow: str, title: str, sub: str, items: list[str], visual: str) -> tuple[str, str]:
    html = HTML.format(
        css=BASE_CSS,
        accent=accent,
        eyebrow=eyebrow,
        title=title,
        sub=sub,
        bullets=bullets(items),
        visual=visual,
    )
    return name, html


PUSH_VISUAL = f"""
<div class="glow-ring" style="right:-40px; top:40px;"></div>
<div class="phone" style="margin-left:34px;">
  <div class="screen">
    <div class="screen-title">NOTIFICATIONS</div>
    {notif("↑", "New order #2481", "2 items • $34.50 · Tap to open", "FOREGROUND · FCM")}
    {notif("✓", "Payment received", "₹1,250 credited to your wallet", "BACKGROUND")}
    {notif("↗", "Flash sale — 30% off", "Ends in 02:14:09", "COLD START")}
  </div>
</div>
<div class="floating chip accent" style="left:0; top:18px;">FCM token · auto refresh</div>
<div class="floating chip" style="right:0; top:128px;">onMessage</div>
<div class="floating chip" style="right:6px; bottom:56px;">onMessageOpenedApp</div>
"""

LOCAL_VISUAL = f"""
<div class="glow-ring" style="right:-30px; top:60px;"></div>
<div class="phone" style="margin-left:34px;">
  <div class="screen">
    <div class="screen-title">LOCAL NOTIFICATIONS</div>
    {notif("1", "Welcome 👋", "Thanks for installing Notification Manager", "SHOWN")}
    {notif("2", "Order ready", "Pickup at 6:30 PM", "SCHEDULED · 5 MIN")}
    {notif("3", "Reminder", "Drink water", "CHANNEL · HEALTH")}
  </div>
</div>
<div class="floating chip accent" style="left:0; top:30px;">showLocalNotification()</div>
<div class="floating chip" style="right:0; top:150px;">scheduleLocalNotification()</div>
<div class="floating chip" style="left:16px; bottom:42px;">getPending · cancel</div>
"""

IN_APP_VISUAL = """
<div style="position:absolute; inset:22px 0 0 0; display:flex; flex-direction:column; gap:11px;">
  <div class="panel" style="padding:14px 15px; display:flex; gap:12px; align-items:center; border-color:rgba(34,211,238,.75); background:linear-gradient(150deg, rgba(15,44,66,.95), rgba(18,26,62,.95));">
    <div style="width:42px;height:42px;border-radius:13px;background:rgba(34,211,238,.2);border:1px solid #22d3ee;display:grid;place-items:center;color:#22d3ee;font-weight:800;">#</div>
    <div style="flex:1;"><div style="font-size:9px;font-weight:800;color:#22d3ee;letter-spacing:1px;">ORDER</div><div style="font-size:15px;font-weight:800;margin-top:2px;">Order shipped</div><div style="font-size:10px;color:#9daad6;margin-top:2px;">Your order #2481 is on the way</div></div>
    <div style="padding:7px 13px;border-radius:999px;background:#22d3ee;color:#071022;font-size:10px;font-weight:800;">Track</div>
  </div>
  <div class="panel" style="padding:14px 15px; display:flex; gap:12px; align-items:center; margin-left:22px; border-color:rgba(251,113,133,.75); background:linear-gradient(150deg, rgba(60,22,48,.95), rgba(18,26,62,.95));">
    <div style="width:42px;height:42px;border-radius:13px;background:rgba(251,113,133,.2);border:1px solid #fb7185;display:grid;place-items:center;color:#fb7185;font-weight:800;">@</div>
    <div style="flex:1;"><div style="font-size:9px;font-weight:800;color:#fb7185;letter-spacing:1px;">CHAT</div><div style="font-size:15px;font-weight:800;margin-top:2px;">New message from Priya</div><div style="font-size:10px;color:#9daad6;margin-top:2px;">Are we still on for 6?</div></div>
  </div>
  <div class="panel" style="padding:14px 15px; display:flex; gap:12px; align-items:center; margin-left:44px; border-color:rgba(251,191,36,.75); background:linear-gradient(150deg, rgba(60,48,18,.95), rgba(18,26,62,.95));">
    <div style="width:42px;height:42px;border-radius:13px;background:rgba(251,191,36,.2);border:1px solid #fbbf24;display:grid;place-items:center;color:#fbbf24;font-weight:800;">%</div>
    <div style="flex:1;"><div style="font-size:9px;font-weight:800;color:#fbbf24;letter-spacing:1px;">PROMO</div><div style="font-size:15px;font-weight:800;margin-top:2px;">Flash sale — 30% off</div><div style="font-size:10px;color:#9daad6;margin-top:2px;">Use code NOTIFY30 before midnight</div></div>
    <div style="padding:7px 13px;border-radius:999px;background:#fbbf24;color:#241600;font-size:10px;font-weight:800;">Shop</div>
  </div>
  <div style="display:flex; gap:7px; flex-wrap:wrap; margin-top:4px; margin-left:4px; max-width:320px;">
    <span class="chip">minimal</span><span class="chip">material</span><span class="chip">card</span>
    <span class="chip accent" style="--accent:#fb7185;">promo</span><span class="chip">image</span>
    <span class="chip">fullscreen</span><span class="chip">chat</span><span class="chip">order</span>
  </div>
</div>
"""

INBOX_VISUAL = """
<div class="panel" style="position:absolute; inset:8px 0 0 0; padding:18px;">
  <div style="display:flex; align-items:center; justify-content:space-between;">
    <div><div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#34d399;">INBOX</div><div style="font-size:17px;font-weight:800;margin-top:3px;">Notifications</div></div>
    <div style="display:flex; gap:6px;"><span class="chip accent" style="--accent:#34d399;">Unread 3</span><span class="chip">All 24</span></div>
  </div>
  <div style="margin-top:14px; display:flex; flex-direction:column; gap:8px;">
""" + "".join(
    f"""
    <div style="display:flex; gap:10px; align-items:center; padding:10px 12px; border-radius:13px; background:rgba(22,31,66,.85); border:1px solid rgba(72,92,160,.45);">
      <div style="width:9px;height:9px;border-radius:50%;background:{dot}; box-shadow:0 0 10px {dot};"></div>
      <div style="width:28px;height:28px;border-radius:9px;background:rgba(52,211,153,.16);border:1px solid #34d399;display:grid;place-items:center;color:#34d399;font-weight:800;font-size:11px;">{icon}</div>
      <div style="flex:1;"><div style="font-size:11px;font-weight:800;">{title}</div><div style="font-size:9px;color:#9daad6;margin-top:2px;">{sub}</div></div>
      <div style="font-size:8px;color:#8e9bc9;">{time}</div>
    </div>
    """
    for dot, icon, title, sub, time in [
        ("#34d399", "↑", "New order #2481", "2 items • $34.50", "now"),
        ("#34d399", "@", "Priya sent a message", "Are we still on for 6?", "2m"),
        ("#34d399", "%", "Flash sale — 30% off", "Use code NOTIFY30", "9m"),
        ("#475569", "✓", "Payment received", "₹1,250 credited", "1h"),
    ]
) + """
  </div>
  <div style="position:absolute; left:18px; right:18px; bottom:14px; display:flex; gap:8px; justify-content:space-between; font-size:9px; color:#9daad6;">
    <span>markRead(id)</span><span>markAllRead()</span><span>remove(id)</span><span>syncNow()</span>
  </div>
</div>
"""

NAV_VISUAL = """
<div class="panel" style="position:absolute; inset:16px 0 0 0; padding:18px;">
  <div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#38bdf8;">DEEP LINK → ROUTE</div>
  <div style="font-size:18px;font-weight:800;margin-top:4px;">Navigation queue is ready-safe</div>
  <div style="margin-top:16px; display:flex; flex-direction:column; gap:10px;">
    <div style="display:flex; gap:10px; align-items:center;">
      <span class="chip accent" style="--accent:#38bdf8;">payload</span>
      <code style="font:600 11px Menlo, monospace; color:#dbe3ff;">navigation: { route: '/orders/2481' }</code>
    </div>
    <div style="height:38px; display:flex; align-items:center; gap:10px; padding-left:12px; color:#8ea0d8; font-size:11px;">
      <span style="width:10px;height:10px;border-radius:50%;border:2px solid #38bdf8;"></span>
      <span style="flex:1;height:1px;background:linear-gradient(90deg,#38bdf8,transparent);"></span>
      <span>NotificationManagerNavigatorAdapter / GoRouter adapter</span>
    </div>
    <div style="display:flex; gap:10px;">
      <div style="flex:1; padding:12px; border-radius:13px; background:rgba(20,40,72,.95); border:1px solid rgba(56,189,248,.75);">
        <div style="font-size:9px;color:#38bdf8;font-weight:800;">ROUTE</div>
        <div style="font-size:14px;font-weight:800;margin-top:3px;">/orders/2481</div>
      </div>
      <div style="flex:1; padding:12px; border-radius:13px; background:rgba(20,40,72,.95); border:1px solid rgba(56,189,248,.75);">
        <div style="font-size:9px;color:#38bdf8;font-weight:800;">PARAMS</div>
        <div style="font-size:12px;font-weight:700;margin-top:4px;">{ tab: 'details' }</div>
      </div>
    </div>
    <div style="display:flex; gap:7px; flex-wrap:wrap; margin-top:2px;">
      <span class="chip accent" style="--accent:#38bdf8;">queued until ready</span>
      <span class="chip">fallbackRoute</span>
      <span class="chip">dedup</span>
      <span class="chip">unsafe schemes rejected</span>
    </div>
  </div>
</div>
"""

AUDIO_VISUAL = """
<div class="panel" style="position:absolute; inset:8px 0 0 0; padding:18px;">
  <div style="display:flex; justify-content:space-between; align-items:center;">
    <div><div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#fbbf24;">AUDIO NOTIFICATION</div><div style="font-size:17px;font-weight:800;margin-top:3px;">New order</div><div style="font-size:10px;color:#9daad6;margin-top:2px;">MyApp · HTTPS stream</div></div>
    <span class="chip accent" style="--accent:#fbbf24;">PLAYING</span>
  </div>
  <div style="margin-top:22px; display:flex; align-items:flex-end; gap:4px; height:62px; padding:0 4px;">
""" + "".join(
    f'<div style="flex:1; height:{h}px; border-radius:4px; background:linear-gradient(180deg,#fbbf24,rgba(251,191,36,.25));"></div>'
    for h in [14, 26, 42, 20, 54, 34, 48, 18, 38, 58, 30, 46, 22, 50, 32, 40, 16, 28, 44, 24, 36, 52, 26, 18, 42]
) + """
  </div>
  <div style="margin-top:18px; display:flex; align-items:center; gap:12px;">
    <div style="width:38px;height:38px;border-radius:50%;background:#fbbf24;display:grid;place-items:center;color:#261a00;font-weight:900;">▶</div>
    <div style="width:34px;height:34px;border-radius:50%;background:rgba(34,44,88,.95);border:1px solid #5b70be;display:grid;place-items:center;color:#dbe3ff;font-weight:800;">⏸</div>
    <div style="flex:1; height:5px; border-radius:999px; background:rgba(80,99,165,.55); position:relative;">
      <div style="width:42%; height:5px; border-radius:999px; background:#fbbf24;"></div>
      <div style="position:absolute; left:42%; top:-4px; width:13px; height:13px; border-radius:50%; background:#fff;"></div>
    </div>
    <span style="font-size:10px;color:#9daad6;">01:12 / 02:48</span>
  </div>
  <div style="margin-top:16px; display:flex; gap:7px; flex-wrap:wrap;">
    <span class="chip accent" style="--accent:#fbbf24;">play()</span><span class="chip">pause()</span>
    <span class="chip">resume()</span><span class="chip">seek()</span><span class="chip">stop()</span>
  </div>
</div>
"""

EVENTS_VISUAL = """
<div class="panel" style="position:absolute; inset:8px 0 0 0; padding:18px;">
  <div style="display:flex; justify-content:space-between; align-items:center;">
    <div><div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#e879f9;">LIVE EVENT STREAM</div><div style="font-size:17px;font-weight:800;margin-top:3px;">notification_manager.events</div></div>
    <span class="chip accent" style="--accent:#e879f9;">25+ events</span>
  </div>
  <div style="margin-top:16px; display:flex; flex-direction:column; gap:9px;">
""" + "".join(
    f"""
    <div style="display:flex; gap:10px; align-items:center; padding:9px 11px; border-radius:11px; background:rgba(22,31,66,.85); border:1px solid rgba(72,92,160,.45);">
      <div style="width:8px;height:8px;border-radius:50%;background:{color}; box-shadow:0 0 10px {color};"></div>
      <code style="font:700 11px Menlo, monospace; color:{color};">{name}</code>
      <div style="flex:1; height:1px; background:linear-gradient(90deg, rgba(94,114,192,.55), transparent);"></div>
      <span style="font-size:9px;color:#9daad6;">{attr}</span>
    </div>
    """
    for color, name, attr in [
        ("#e879f9", "sdk_initialized", "appName"),
        ("#22d3ee", "token_generated", "token_length"),
        ("#fb7185", "notification_received", "id"),
        ("#34d399", "notification_clicked", "route"),
        ("#fbbf24", "inbox_updated", "unread"),
    ]
) + """
  </div>
  <div style="margin-top:12px; display:flex; gap:7px;">
    <span class="chip accent" style="--accent:#e879f9;">Stream + ring buffer</span>
    <span class="chip">onEvent callback</span>
  </div>
</div>
"""

FIAM_VISUAL = """
<div class="panel" style="position:absolute; inset:8px 0 0 0; padding:18px; background:linear-gradient(155deg, rgba(64,34,14,.92), rgba(18,26,62,.96)); border-color:rgba(251,146,60,.55);">
  <div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#fb923c;">FIREBASE IN-APP MESSAGING</div>
  <div style="font-size:18px;font-weight:800;margin-top:4px;">FIAM bridge is ready</div>
  <div style="margin-top:16px; padding:16px; border-radius:15px; background:rgba(30,24,18,.85); border:1px solid rgba(251,146,60,.55);">
    <div style="display:flex; gap:11px; align-items:center;">
      <div style="width:42px;height:42px;border-radius:13px;background:rgba(251,146,60,.2);border:1px solid #fb923c;display:grid;place-items:center;color:#fb923c;font-weight:900;font-size:18px;">✦</div>
      <div><div style="font-size:14px;font-weight:800;">Summer campaign</div><div style="font-size:10px;color:#9daad6;margin-top:3px;">In-app message · triggered by analytics</div></div>
    </div>
    <div style="margin-top:14px; display:flex; gap:8px;">
      <div style="padding:8px 14px;border-radius:999px;background:#fb923c;color:#2a1500;font-size:10px;font-weight:800;">Explore</div>
      <div style="padding:8px 14px;border-radius:999px;background:rgba(50,60,105,.85);color:#dbe3ff;font-size:10px;font-weight:700;">Dismiss</div>
    </div>
  </div>
  <div style="margin-top:14px; display:flex; gap:7px; flex-wrap:wrap;">
    <span class="chip accent" style="--accent:#fb923c;">isAvailable</span>
    <span class="chip">fiam_trigger_sent</span>
    <span class="chip">inapp_message_impression</span>
    <span class="chip">inapp_message_clicked</span>
  </div>
</div>
"""

NATIVE_VISUAL = """
<div style="position:absolute; inset:10px 0 0 0; display:flex; gap:14px; align-items:flex-start;">
  <div class="panel" style="flex:1; padding:16px; height:250px; position:relative; border-color:rgba(129,140,248,.65);">
    <div class="chip accent" style="--accent:#818cf8;">ANDROID</div>
    <div style="font-size:15px;font-weight:800;margin-top:12px;">Kotlin engine</div>
    <div style="font-size:10px;color:#9daad6;margin-top:4px;line-height:1.5;">Bundled inside platform_interface</div>
    <div style="margin-top:14px; display:flex; flex-direction:column; gap:7px;">
""" + "".join(f'<div style="font-size:10px;color:#dbe3ff;padding:7px 9px;border-radius:8px;background:rgba(22,31,66,.9);">✓ {x}</div>' for x in ["Notification display + channels", "AlarmManager scheduling", "Boot / delete receivers", "Audio service + lock screen"]) + """
    </div>
  </div>
  <div class="panel" style="flex:1; padding:16px; height:250px; position:relative; border-color:rgba(129,140,248,.65);">
    <div class="chip accent" style="--accent:#818cf8;">iOS</div>
    <div style="font-size:15px;font-weight:800;margin-top:12px;">Swift engine</div>
    <div style="font-size:10px;color:#9daad6;margin-top:4px;line-height:1.5;">+ Notification Service Extension</div>
    <div style="margin-top:14px; display:flex; flex-direction:column; gap:7px;">
""" + "".join(f'<div style="font-size:10px;color:#dbe3ff;padding:7px 9px;border-radius:8px;background:rgba(22,31,66,.9);">✓ {x}</div>' for x in ["Delegate proxy + categories", "Attachments + badge store", "Audio player", "NSE rich-media template"]) + """
    </div>
  </div>
  <div class="floating chip accent" style="--accent:#818cf8; left:50%; top:110px; transform:translateX(-50%); background:#131a3a;">~4,300 lines included</div>
</div>
"""

PROTOCOL_VISUAL = """
<div class="panel" style="position:absolute; inset:8px 0 0 0; padding:16px; border-color:rgba(45,212,191,.55);">
  <div style="display:flex; justify-content:space-between; align-items:center;">
    <div style="font-size:9px;font-weight:800;letter-spacing:1px;color:#2dd4bf;">SHARED JSON PAYLOAD</div>
    <div style="display:flex; gap:6px;"><span class="chip accent" style="--accent:#2dd4bf;">Dart</span><span class="chip">TypeScript</span><span class="chip">Server</span></div>
  </div>
  <pre style="margin-top:12px; padding:13px; border-radius:12px; background:rgba(8,13,34,.9); border:1px solid rgba(72,92,160,.45); font:500 10.5px/1.55 Menlo, monospace; color:#cfe0ff; overflow:hidden;">{
  "id": "order_2481",
  "type": "order",
  "title": "Order shipped",
  "body": "Your order is on the way",
  "navigation": { "route": "/orders/2481" }
}</pre>
  <div style="margin-top:12px; display:flex; flex-direction:column; gap:7px;">
    <div style="font-size:10px;color:#dbe3ff;padding:8px 10px;border-radius:9px;background:rgba(22,31,66,.9);"><b style="color:#2dd4bf;">NotifyPayloadParser.parse()</b> — validation + normalisation</div>
    <div style="font-size:10px;color:#dbe3ff;padding:8px 10px;border-radius:9px;background:rgba(22,31,66,.9);"><b style="color:#2dd4bf;">NotificationManagerFcmCodec</b> — FCM HTTP v1 mapping</div>
  </div>
</div>
"""

FEATURES = [
    feature("feature-push", "#22d3ee", "Feature 01 · Push", "FCM Push Transport", "Token, refresh, foreground, background and cold-start taps in one pipeline.", ["Token + automatic refresh", "Foreground in-app handling", "Tap & cold-start routing"], PUSH_VISUAL),
    feature("feature-local", "#8b5cf6", "Feature 02 · Local", "Local Notifications", "Show, schedule, cancel and pending list with Android channels.", ["showLocalNotification()", "scheduleLocalNotification()", "getPending / cancel / channels"], LOCAL_VISUAL),
    feature("feature-in-app", "#fb7185", "Feature 03 · In-App", "Custom In-App UI", "8 built-in styles, animations, queue and full theming.", ["8 styles + custom builder", "Queue, swipe, auto-dismiss", "Image / icon / theme builders"], IN_APP_VISUAL),
    feature("feature-inbox", "#34d399", "Feature 04 · Inbox", "Persistent Inbox", "Unread counts, paging, read/delete and optional backend sync.", ["SharedPreferences / custom store", "Unread filter + paging", "Two-way sync contract"], INBOX_VISUAL),
    feature("feature-navigation", "#38bdf8", "Feature 05 · Navigation", "Navigation & Deep Links", "Readiness queue, fallback routes, safe deep links and adapters.", ["Navigator + GoRouter adapters", "Queued until router ready", "Unsafe link schemes rejected"], NAV_VISUAL),
    feature("feature-audio", "#fbbf24", "Feature 06 · Audio", "Audio Notifications", "HTTPS streaming playback with lock-screen controls and state events.", ["play / pause / resume / seek", "Android + iOS native player", "ValueListenable state"], AUDIO_VISUAL),
    feature("feature-events", "#e879f9", "Feature 07 · Events", "Unified Event Stream", "Canonical event names shared across Flutter, React Native, Kotlin & Swift.", ["Stream + ring buffer", "25+ canonical events", "Optional onEvent callback"], EVENTS_VISUAL),
    feature("feature-fiam", "#fb923c", "Feature 08 · FIAM", "Firebase In-App Messaging", "Optional FIAM bridge with events and impression hooks.", ["Toggle via config.fiam", "isAvailable check", "Emits FIAM events"], FIAM_VISUAL),
    feature("feature-native", "#818cf8", "Included engines", "Native Engines Bundled", "Kotlin engine for Android + Swift engine & NSE template for iOS.", ["Android: Kotlin engine", "iOS: Swift + service extension", "No extra native code to write"], NATIVE_VISUAL),
    feature("feature-protocol", "#2dd4bf", "Shared protocol", "One Payload Schema", "Same validation and FCM mapping across Dart, TypeScript and your backend.", ["NotifyPayloadParser", "NotificationManagerFcmCodec", "Shared schema + fixtures"], PROTOCOL_VISUAL),
]


COMPARISON_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 1000px; height: 460px; overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Arial, sans-serif;
  color: #f4f7ff; background: #070b1f;
}
.card {
  width: 1000px; height: 460px; padding: 30px 34px;
  background:
    radial-gradient(480px 300px at 12% 8%, rgba(251, 113, 133, .20), transparent 62%),
    radial-gradient(520px 320px at 88% 92%, rgba(52, 211, 153, .22), transparent 64%),
    linear-gradient(135deg, #070b1f 0%, #101837 60%, #131b40 100%);
}
.head { display: flex; justify-content: space-between; align-items: center; }
.head h1 { font-size: 25px; font-weight: 800; letter-spacing: -.5px; }
.head .sub { font-size: 11.5px; color: #9daad6; margin-top: 4px; }
.pill { padding: 7px 13px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 1px; color: #c4b5fd; background: rgba(139,92,246,.16); border: 1px solid rgba(139,92,246,.45); }
.cols { margin-top: 18px; display: flex; gap: 18px; align-items: stretch; }
.col { flex: 1; border-radius: 18px; padding: 16px 18px; border: 1px solid; }
.col.without { background: linear-gradient(160deg, rgba(48, 22, 34, .92), rgba(20, 18, 40, .95)); border-color: rgba(251, 113, 133, .55); }
.col.with { background: linear-gradient(160deg, rgba(16, 52, 44, .92), rgba(16, 24, 56, .95)); border-color: rgba(52, 211, 153, .65); }
.col h2 { font-size: 13px; font-weight: 800; letter-spacing: .3px; }
.col.without h2 { color: #fb7185; }
.col.with h2 { color: #34d399; }
.metric { display: flex; align-items: baseline; gap: 8px; margin-top: 8px; }
.metric b { font-size: 34px; font-weight: 800; letter-spacing: -1px; line-height: 1; }
.metric span { font-size: 11px; color: #9daad6; }
.mono { margin-top: 12px; padding: 10px 12px; border-radius: 11px; background: rgba(6, 10, 28, .65); border: 1px solid rgba(80, 100, 170, .45); font: 600 9.5px/1.65 Menlo, monospace; color: #cfe0ff; }
.mono .dim { color: #7d8ec4; }
.col ul { list-style: none; margin-top: 11px; display: flex; flex-direction: column; gap: 6px; font-size: 10px; color: #dbe3ff; }
.col li { display: flex; gap: 7px; align-items: flex-start; }
.col li::before { content: "•"; color: inherit; opacity: .7; }
.arrow { align-self: center; font-size: 26px; color: #8ea0d8; font-weight: 700; }
.footer { margin-top: 16px; display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 11px 15px; border-radius: 13px; background: rgba(17, 25, 55, .85); border: 1px solid rgba(72, 92, 160, .45); font-size: 10px; color: #b9c4ea; }
.footer b { color: #fff; }
.footer .stat { color: #34d399; font-weight: 800; }
</style></head><body><div class="card">
  <div class="head">
    <div><h1>Same features. 74% less integration code.</h1><div class="sub">Flutter · FCM push + local notification + tap navigation + inbox (same sample app)</div></div>
    <div class="pill">BEFORE vs AFTER</div>
  </div>
  <div class="cols">
    <div class="col without">
      <h2>WITHOUT PACKAGE</h2>
      <div class="metric"><b style="color:#fb7185;">187</b><span>lines of app code</span></div>
      <div class="mono"><span class="dim">dependencies:</span><br>firebase_core + firebase_messaging<br>flutter_local_notifications<br>shared_preferences</div>
      <ul>
        <li>Manual FCM init, token, refresh, taps</li>
        <li>Manual local notification channel + payload</li>
        <li>Manual inbox JSON + SharedPreferences glue</li>
        <li>Basic MaterialBanner only (no 8 styles)</li>
      </ul>
    </div>
    <div class="arrow">→</div>
    <div class="col with">
      <h2>WITH notification_manager_flutter</h2>
      <div class="metric"><b style="color:#34d399;">83</b><span>lines of app code</span></div>
      <div class="mono"><span class="dim">dependencies:</span><br>notification_manager_flutter: ^1.0.4<br><span class="dim">(everything else comes transitively)</span></div>
      <ul>
        <li>configure() + InAppHost + navigation adapter</li>
        <li>Typed payload parser + local show/schedule</li>
        <li>Persistent inbox, sync and unread counts</li>
        <li>8 in-app styles, audio, events, native engines</li>
      </ul>
    </div>
  </div>
  <div class="footer">
    <span><b>Integration logic only:</b> 146 lines → 38 lines (<span class="stat">74% less</span>)</span>
    <span><b>Extra features already inside:</b> ~4,300 native lines + scheduling, audio, deep links, badges</span>
  </div>
</div></body></html>"""


def find_chrome() -> str:
    for candidate in CHROME_CANDIDATES:
        if Path(candidate).exists():
            return candidate
    found = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    if found:
        return found
    raise SystemExit("Chrome/Chromium not found. Install Chrome or render docs/assets manually.")


def render_html(chrome: str, html: str, out_path: Path, width: int, height: int) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "card.html"
        page.write_text(html, encoding="utf-8")
        command = [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=2",
            f"--window-size={width},{height}",
            f"--screenshot={out_path}",
            page.as_uri(),
        ]
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> None:
    chrome = find_chrome()
    for name, html in FEATURES:
        out = ASSETS / f"{name}.png"
        render_html(chrome, html, out, 900, 420)
        print(f"  {out.relative_to(ROOT)}  ({out.stat().st_size / 1024:.1f} KB)")
    out = ASSETS / "comparison.png"
    render_html(chrome, COMPARISON_HTML, out, 1000, 460)
    print(f"  {out.relative_to(ROOT)}  ({out.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
