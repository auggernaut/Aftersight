"""Cedar Valley step-through roadster with a morning market basket."""

from math import cos, pi, sin, tau

from model import ball, box, mesh, part, rod, torus, tube


# Coordinates on this shop drawing are thousandths of one tile.
TEAL = '#288f88'
SHADE = '#175957'
RUBBER = '#27283a'
CREAM = '#ffe7b8'
CHROME = '#c1ccd5'
STEEL = '#566773'
BRASS = '#eeb666'
LEATHER = '#a4522e'


def point(x, y, z):
    return (x / 1000, y / 1000, z / 1000)


def pipe(points, radius, color=TEAL, sides=6):
    tube([point(*p) for p in points], radius / 1000, color, sides)


def bar(a, b, radius, color=CHROME, sides=6, caps=False):
    rod(point(*a), point(*b), radius / 1000, color, sides, caps=caps)


def wheel_profile(x, profile, colors, divisions, start=0, sweep=tau):
    """Spin the cross section around the axle, including the sidewall stripes."""
    count = len(profile)
    closed = sweep == tau
    vertices = []
    for i in range(divisions if closed else divisions + 1):
        a = start + sweep * i / divisions
        vertices.extend(point(x + r * cos(a), 52 + r * sin(a), z) for r, z in profile)
    quads = []
    for i in range(divisions):
        row = count * i
        nxt = (row + count) % len(vertices)
        for j in range(count):
            k = (j + 1) % count
            quads.append((row + j, nxt + j, nxt + k, row + k))
    mesh(vertices, quads, colors * divisions, smooth=True)


def wheel(x):
    front = x < 0
    part('Front wheel and fork' if front else 'Rear wheel and stays')
    wheel_profile(x, [
        (48, -5), (51, -3.6), (52, 0), (51, 3.6), (48, 5),
        (45, 4), (44, 3), (42, 3), (42, -3), (44, -3), (45, -4),
    ], [RUBBER] * 4 + [CREAM, RUBBER, CHROME, STEEL, CHROME, RUBBER, CREAM], 28)
    # Offset alternate nipples at the hub, lacing each spoke to the opposite flange.
    for i in range(18):
        side = 1 if i % 2 else -1
        a = tau * i / 18
        offset = a + side * 1.1
        bar((x + 4 * cos(offset), 52 + 4 * sin(offset), side * 4),
            (x + 42 * cos(a), 52 + 42 * sin(a), side),
            .48, CHROME if i % 3 else BRASS, 3)

    bar((x, 52, -7), (x, 52, 7), 5.5, STEEL, 10, True)
    bar((x, 52, -11), (x, 52, 11), 3.0, BRASS, 6, True)
    # Rolled enamel fender with bright edging, mounted on the axle stays.
    start, end = (-.37, 2.36) if front else (-.19, 2.85)
    wheel_profile(x, [(55, -7), (58, -5), (59, 0), (58, 5), (55, 7)],
                  [BRASS, TEAL, TEAL, BRASS, SHADE], 14, start, end - start)
    for side in (-1, 1):
        a = start + .1 if front else start + .22
        bar((x, 52, side * 8), (x + 56 * cos(a), 52 + 56 * sin(a), side * 6),
            .82, CHROME, 4)
        if front:
            pipe([(x, 52, side * 8), (-83, 61, side * 8), (-76, 80, side * 9),
                  (-68, 111, side * 9), (-67, 115, 0)], 2.7, TEAL)
        else:
            bar((x, 52, side * 9), (3, 46, side * 9), 2.1, SHADE)
            pipe([(x, 52, side * 8), (39, 108, side * 9), (21, 123, 0)], 1.8)


def frame():
    part('Enamel step-through frame')
    bar((3, 46, 0), (21, 124, 0), 3.9, TEAL, 8)
    bar((-68, 111, 0), (-61, 137, 0), 4.6, TEAL, 8, True)
    for y in (113, 135):
        x = -68 + (y - 111) * 7 / 26
        bar((x, y - 1, 0), (x + .5, y + 1, 0), 5.2, BRASS, 8, True)
    pipe([(-66, 117, 0), (-55, 94, 0), (-41, 71, 0), (-29, 58, 0),
          (-15, 49, 0), (3, 46, 0)], 4.2, TEAL, 8)
    pipe([(-62, 129, 0), (-44, 107, 0), (-27, 92, 0), (-11, 85, 0),
          (11, 84, 0)], 2.5)
    bar((-31, 60, 0), (-23, 90, 0), 1.6, BRASS)

    part('Drive and kickstand')
    bar((3, 46, -12), (3, 46, 14), 5.5, STEEL, 8, True)
    torus(point(3, 46, 13), (0, 0, 1), .013, .0018, BRASS, 14, 4)
    for i in range(5):
        a = tau * i / 5
        bar((3, 46, 13), (3 + 13 * cos(a), 46 + 13 * sin(a), 13), 1.3, STEEL, 4)
    for side in (-1, 1):
        bar((3, 46 + side * 13, 13), (90, 52 + side * 6, 13), .94, STEEL, 4)
        p = (3 + side * 13, 46 + side * 17, 17 * side)
        bar((3, 46, side * 15), p, 1.9)
        box(point(*p), point(13, 3.6, 11), RUBBER)
        box(point(p[0], p[1], side * 22.8), point(8, 2, 1), '#ffa638')
    bar((90, 52, 11), (90, 52, 14), 6.3, STEEL, 8, True)
    bar((12, 47, -8), (32, 1.7, -36), 1.6, STEEL)
    box(point(32, 1.7, -36), point(8, 3.4, 5), RUBBER)


def fittings():
    part('Saddle and handlebar')
    bar((21, 122, 0), (24, 136, 0), 2.5)
    bar((20, 122, 0), (21, 125, 0), 4.6, BRASS, 8, True)
    # A saddle that flares toward the back, with dark leather binding.
    outline = [(3, -3), (17, -6), (30, -14), (39, -13), (43, -8),
               (43, 8), (39, 13), (30, 14), (17, 6), (3, 3)]
    vertices = [point(24 + (x - 24) * scale, h, z * scale)
                for scale, h in [(.9, 133), (1, 135), (1, 138), (.87, 141)]
                for x, z in outline]
    faces = [(i, i + 10, j + 10, j) for i in range(30)
             for j in [i // 10 * 10 + (i + 1) % 10]]
    faces.extend([tuple(range(10)), tuple(reversed(range(30, 40)))])
    mesh(vertices, faces, ['#4b3028'] * 10 + [LEATHER] * 20 + ['#4b3028', '#c66e43'])
    for side in (-1, 1):
        bar((22, 129, 0), (36, 133, side * 8), 1.7, STEEL)
        pipe([(-67, 148, 0), (-67, 149, side * 16), (-65, 154, side * 30),
              (-60, 156, side * 34), (-44, 156, side * 40)], 1.9, CHROME)
        bar((-54, 156, side * 36), (-42, 156, side * 40), 3.2, LEATHER, 8, True)
        bar((-56, 156, side * 35), (-54, 156, side * 36), 3.4, BRASS, 6, True)
        pipe([(-55, 155, side * 34), (-52, 151, side * 34), (-43, 150, side * 39)],
             1, STEEL, 4)
    pipe([(-61, 135, 0), (-59, 145, 0), (-67, 148, 0)], 2.8, CHROME)
    ball(point(-64, 156, 27), point(4.8, 3.8, 4.8), BRASS, 8, 4)
    # Headlamp below the basket, rear reflector at the fender tip.
    bar((-125, 98, 0), (-131, 98, 0), 6.2, TEAL, 8, True)
    bar((-131, 98, 0), (-133, 98, 0), 5.4, CREAM, 8, True)
    ball(point(146, 59, 0), point(5, 6, 4), '#ff3c24', 8, 4)


def basket():
    part('Wicker basket')
    for side in (-1, 1):
        pipe([(-90, 52, side * 8), (-108, 108, side * 11),
              (-108, 115, side * 13)], 1.1, STEEL, 4)
        bar((-62, 128, 0), (-90, 133, side * 10), 1.1, STEEL, 4)

    # Alternating wicker over and under the upright staves.
    count = 16
    levels = [(112, 18), (115, 19), (118, 19), (121, 20), (124, 20), (127, 21),
              (130, 21), (133, 22), (136, 22), (139, 23), (141, 24), (144, 24),
              (144, 21), (128, 18.5)]
    vertices = []
    for j, (y, r) in enumerate(levels):
        for i in range(count):
            a = tau * i / count
            weave = .8 * (-1) ** (i + j) if j < 10 else 0
            vertices.append(point(-104 + (r + weave) * cos(a), y, (r + weave) * 1.23 * sin(a)))
    faces, colors = [], []
    for j in range(len(levels) - 1):
        for i in range(count):
            start = j * count + i
            end = j * count + (i + 1) % count
            faces.append((start, start + count, end + count, end))
            color = ('#b7763c', '#dc9b53')[(i + j) % 2]
            colors.append(color if j < 9 else ['#955224', '#bc7531', '#f2bd6f', '#834224'][j - 9])
    faces.extend([tuple(range(count)), tuple(reversed(range(len(vertices) - count, len(vertices))))])
    mesh(vertices, faces, colors + ['#90481b', '#67341f'])
    for i in range(8):
        a = tau * i / 8
        bar((-104 + 18 * cos(a), 112, 22 * sin(a)),
            (-104 + 23 * cos(a), 141, 28.3 * sin(a)), 1.25, '#f2b05f', 4)

    part('Market haul')
    ball(point(-108, 154, -12), point(7.4, 25, 7.4), '#e69947', 8, 6, (0, 0, .4))
    for i in range(3):
        x, y = -109 - 2.9 * i, 157 + 7 * i
        bar((x - 3, y - 2, -5), (x + 3, y + 1, -5), 1.25, CREAM, 5)
    for x, z, color in [(-111, 9, '#ee4837'), (-96, 13, '#94bb42')]:
        ball(point(x, 145, z), point(9, 9, 8), color, 7, 4)
        bar((x, 153, z), (x + 2, 157, z), .95, '#70442a', 4)
    for i in range(7):
        a = tau * i / 7
        mid = (-93 + 7 * cos(a), 157 + 3 * sin(2 * a), -8 + 7 * sin(a))
        ball(point(*mid), point(4.6, 14, 3.8), ('#78b742', '#51913b', '#398154')[i % 3],
             5, 3, (.62 * sin(a), 0, -.62 * cos(a)))


def build():
    wheel(-90)
    wheel(90)
    frame()
    fittings()
    basket()
