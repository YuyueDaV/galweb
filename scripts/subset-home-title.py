"""Rebuild the fixed homepage headline after changing its copy or vendored fonts."""
import json
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

public = Path(__file__).resolve().parents[1] / "apps/web/public"
fonts = json.loads((public / "fonts/manifest.json").read_text(encoding="utf-8"))["ui"]["fonts"]
points = set(map(ord, "故事之外，总有新的回响。"))
cmap, glyphs, metrics = {}, {}, {}
for entry in fonts:
    if entry["family"] != "Noto Serif SC":
        continue
    with TTFont(public / entry["file"].lstrip("/")) as source:
        selected = sorted(points.intersection(source.getBestCmap()) - cmap.keys())
        if not selected:
            continue
        font = instantiateVariableFont(source, {"wght": 700})
        outlines = font.getGlyphSet()
        if not glyphs:
            builder = FontBuilder(font["head"].unitsPerEm, isTTF=True)
            builder.font["head"].created = font["head"].created
            builder.font["head"].modified = font["head"].modified
            builder.font.recalcTimestamp = False
            for table in ("hhea", "OS/2", "name"):
                builder.font[table] = font[table]
            glyphs[".notdef"] = font["glyf"][".notdef"]
            metrics[".notdef"] = font["hmtx"][".notdef"]
        for point in selected:
            original = font.getBestCmap()[point]
            name = cmap[point] = f"uni{point:04X}"
            pen = TTGlyphPen(outlines)
            outlines[original].draw(pen)
            glyphs[name] = pen.glyph()
            metrics[name] = font["hmtx"][original]

assert set(cmap) == points, "Missing homepage glyphs"
builder.setupGlyphOrder(list(glyphs))
builder.setupCharacterMap(cmap)
builder.setupGlyf(glyphs)
builder.setupHorizontalMetrics(metrics)
builder.setupPost()
builder.font.flavor = "woff2"
output = public / "fonts/generated/noto-serif-sc-home-700.woff2"
builder.save(output)
with TTFont(output) as verified:
    assert set(verified.getBestCmap()) == points
print(output, output.stat().st_size)
