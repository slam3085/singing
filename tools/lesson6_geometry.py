"""Source-local landmark assembly for the four disputed lesson-6 signs.
Coordinates describe measurements, not traced output contours: all paths start
from native Mezenets components. Do not propagate these layouts to other signs.
"""

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path


def bounds(path):
    p = BoundsPen(None)
    parse_path(path, p)
    return p.bounds


def lower_flag(vectors):
    recording = RecordingPen()
    parse_path(vectors["a2"]["d"], recording)
    contour = RecordingPen()
    result = SVGPathPen(None)
    for op, args in recording.value:
        getattr(contour, op)(*args)
        if op == "closePath":
            b = BoundsPen(None)
            contour.replay(b)
            if b.bounds[1] < 0:
                contour.replay(result)
            contour = RecordingPen()
    return result.getCommands()


def assemble(vectors, plan):
    scale = plan["scale"]
    left, base = plan["origin"]

    def point(p):
        return ((p[0] - left) * scale, (base - p[1]) * scale)

    pen = SVGPathPen(None)

    def fit(path, box, mirror=False):
        x, y, r, t = bounds(path)
        l, top, right, bottom = box
        tx, ty = point((l, bottom))
        w, h = (right - l) * scale, (bottom - top) * scale
        sx, sy = w / (r - x), h / (t - y)
        transform = (
            (-sx, 0, 0, sy, tx + w + x * sx, ty - y * sy)
            if mirror
            else (sx, 0, 0, sy, tx - x * sx, ty - y * sy)
        )
        parse_path(
            path, TransformPen(ReverseContourPen(pen) if mirror else pen, transform)
        )
        return transform

    def stem(start, end, width):
        # Remove the native stroke's diagonal before applying the measured axis.
        native = SVGPathPen(None)
        parse_path(
            vectors["stroke"]["d"], TransformPen(native, (1, 0, -0.097, 1, 0, 0))
        )
        path = native.getCommands()
        x, y, r, t = bounds(path)
        ax, ay = point(start)
        bx, by = point(end)
        sx = width * scale / (r - x)
        sy = (ay - by) / (t - y)
        shear = (ax - bx) / (t - y)
        parse_path(
            path,
            TransformPen(pen, (sx, 0, shear, sy, bx - x * sx - y * shear, by - y * sy)),
        )

    if plan["kind"] == "flag":
        fit(lower_flag(vectors), plan["body"])
        for axis in plan["axes"]:
            stem(axis["top"], axis["bottom"], axis["width"])
    else:
        cap = fit(vectors["plain-palka"]["d"], plan["cap"])
        # The upper counter is shallower than the lower one on this source.
        rec = RecordingPen()
        parse_path(vectors["cup"]["d"], rec)
        upper = SVGPathPen(None)
        for index, (op, args) in enumerate(rec.value):
            if 8 <= index <= 15:
                args = tuple((x, 0.3 + (y - 0.3) * 0.45) for x, y in args)
            getattr(upper, op)(*args)
        fit(upper.getCommands(), plan["upperCup"], mirror=True)
        fit(vectors["cup"]["d"], plan["lowerCup"])
        # Join the actual font descender to the measured upper cup, not empty space.
        xx, xy, yx, yy, dx, dy = cap
        fx, fy = xx * 18.2 + yx * 0.6 + dx, xy * 18.2 + yy * 0.6 + dy
        source = ((fx / scale) + left, base - (fy / scale))
        stem(source, plan["capJoin"], 3)
        stem(*plan["cupJoin"], 3)
    return pen.getCommands()
