"""Pull the capitals out of the variable font at its narrowest and widest, so the page can blend
between the two and give every letter the width of its key press. Writes ../letters.js."""
import json, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen

here = os.path.dirname(os.path.abspath(__file__)) + "/../"

def master(width):
    font = instantiateVariableFont(TTFont(here + "font/anybody.woff2"), {"wdth": width, "wght": 800})
    glyphs, cmap, cap = font.getGlyphSet(), font.getBestCmap(), font["OS/2"].sCapHeight
    out = {}
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        pen = DecomposingRecordingPen(glyphs); glyphs[cmap[ord(ch)]].draw(pen)
        ops, xy = "", []
        for op, pts in pen.value:
            if op == "qCurveTo":  # split runs of quadratic points into single curves
                for i in range(len(pts) - 1):
                    c = pts[i]; end = pts[i + 1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                    ops += "Q"; xy += [c, end]
            elif op in ("moveTo", "lineTo"): ops += op[0].upper(); xy += pts
            elif op == "closePath": ops += "Z"
            else: raise ValueError(op)
        left, right = min(p[0] for p in xy), max(p[0] for p in xy)
        out[ch] = (ops, [round(v, 3) for x, y in xy for v in ((x - left) / (right - left), 1 - y / cap)], round((right - left) / cap, 3))
    return out

thin, wide = master(50), master(150)
# The font's I is a plain block, which gets lost when it is stretched. Give it feet.
i_shape = [0, 0, 1, 0, 1, .17, .72, .17, .72, .83, 1, .83, 1, 1, 0, 1, 0, .83, .28, .83, .28, .17, 0, .17]
thin["I"], wide["I"] = ("MLLLLLLLLLLLZ", i_shape, .3), ("MLLLLLLLLLLLZ", i_shape, 1.2)
data = {}
for ch in thin:
    assert thin[ch][0] == wide[ch][0], ch
    data[ch] = [thin[ch][0], thin[ch][1], wide[ch][1], thin[ch][2], wide[ch][2]]
open(here + "letters.js", "w").write("// Made by tools/letters.py from Anybody (SIL Open Font License).\n// letter: [path commands, points when narrow, points when wide, narrow width, wide width], all in cap heights.\nconst LETTERS = " + json.dumps(data, separators=(",", ":")) + "\n")
print({c: (d[3], d[4]) for c, d in data.items()})
