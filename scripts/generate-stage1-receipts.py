"""Regenerate the synthetic Stage 1 receipt JPEGs and exact-cents manifest."""
from datetime import date
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


OUT = Path(__file__).resolve().parents[1] / "tests/fixtures/stage1-receipts"
FONT = Path("/usr/share/fonts/truetype/dejavu")
CASES = [
    ("corner-cafe", "Corner Cafe", 1240, True),
    ("green-grocer", "Green Grocer", 4687, True),
    ("station-books", "Station Books", 2499, True),
    ("oak-hardware", "Oak Hardware", 10235, True),
    ("main-street-bakery", "Main Street Bakery", 735, True),
    ("westside-fuel", "Westside Fuel", 5512, True),
    ("mill-market", "Mill Market", 8344, True),
    ("city-transit", "City Transit", 325, True),
    ("cedar-prints", "Cedar Prints", 1800, True),
    ("lakeside-deli", "Lakeside Deli", 1675, True),
    ("faded-flowers", "Meadow Flowers", 2873, False),
    ("tilted-paper", "Paper Store", 962, False),
]


def dollars(cents):
    return f"${cents // 100:,}.{cents % 100:02d}"


def render(index, name, vendor, total, clean):
    issued = date(2026, 11, index + 1)
    date_styles = [issued.isoformat(), issued.strftime("%m/%d/%Y"), issued.strftime("%d %b %Y")]
    tax = round(total * 0.07)
    page = Image.new("L", (670, 490), 252 if index % 2 else 242)
    draw = ImageDraw.Draw(page)
    body = ImageFont.truetype(str(FONT / ("DejaVuSansMono.ttf" if index % 2 else "DejaVuSans.ttf")), 32)
    heading = ImageFont.truetype(str(FONT / "DejaVuSans-Bold.ttf"), 40)
    ink = 135 if index == 10 else 24
    draw.text((40, 32), vendor, font=heading, fill=ink)
    draw.text((42, 94), f"Date: {date_styles[index % 3]}", font=body, fill=ink)
    draw.line((42, 162, 628, 162), fill=ink, width=2)
    rows = [("Subtotal", total - tax), ("Tax", tax), ("TOTAL", total)]
    if index == 9:
        rows.extend([("Cash", 2000), ("Change", 2000 - total)])
    for line, (label, amount) in enumerate(rows):
        y = 183 + line * 48
        draw.text((42, y), label, font=body, fill=ink)
        draw.text((625, y + 5), dollars(amount), anchor="ra", font=body, fill=ink)
    draw.text((42, 445), "Thank you", font=body, fill=ink)
    if index == 10:
        page = page.filter(ImageFilter.GaussianBlur(2))
    elif index == 11:
        page = page.rotate(10, expand=True, fillcolor=220)
    page.convert("RGB").save(OUT / f"{name}.jpg", quality=86 if clean else 55, optimize=True)
    return {"file": f"{name}.jpg", "vendor": vendor, "date": issued.isoformat(), "totalCents": total, "clean": clean}


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    manifest = [render(index, *case) for index, case in enumerate(CASES)]
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")
