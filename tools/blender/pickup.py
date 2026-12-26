"""The Orchard Special. A short wheelbase, apple-red stepside for Cedar Valley.

Dimensions below are thousandths of a tile. The nose faces +Z. All four wheels
have radial symmetry so the same instanced mesh can travel at any road speed.
"""
from math import cos, sin, pi, tau

from model import box, rod, mesh, tube, part, ball


RED = '#cc392d'
CHERRY = '#9d2423'
SUN = '#f35b3e'
CREAM = '#ffe8ba'
WINE = '#641c24'
IRON = '#322c35'
CHROME = '#e4e4d9'
NICKEL = '#849398'
SHADOW = '#20222d'
GLASS = '#293d52'


def xyz(*values):
    return tuple(n * .001 for n in values)


def block(pos, size, paint, bevel=0, segments=2):
    box(xyz(*pos), xyz(*size), paint, bevel * .001, segments)


def line(path, width, paint, sides=5):
    tube([xyz(*point) for point in path], width * .001, paint, sides)


def pin(a, b, r, paint, sides=8):
    rod(xyz(*a), xyz(*b), r * .001, paint, sides)


def surface(rows, colors, reverse=False, closed=True, capped=True):
    """Stitch equally sized cross-sections. Preserve hard trim color breaks."""
    n = len(rows[0])
    vertices = [xyz(*p) for row in rows for p in row]
    faces, paints = [], []
    for k, color in enumerate(colors):
        for i in range(n if closed else n - 1):
            a = k * n + i
            b = k * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
            paints.append(color)
    if capped:
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(len(vertices) - n, len(vertices))))
        paints.extend([colors[0], colors[-1]])
    if reverse:
        faces = [tuple(reversed(f)) for f in faces]
    mesh(vertices, faces, paints, smooth=True)


def shell(sections, steps=3, front=None):
    """Loft rounded rectangular rings to form the cab, bonnet and grille."""
    rows = []
    for height, half, rear, nose, r, _ in sections:
        row = []
        for i, (x, z) in enumerate(((half-r, nose-r), (half-r, rear+r),
                                   (-half+r, rear+r), (-half+r, nose-r))):
            for j in range(steps + 1):
                angle = (i + j / steps) * pi / 2
                a, b = x + sin(angle) * r, z + cos(angle) * r
                row.append((a, height, b) if front is None else (a, front-b, height))
        rows.append(row)
    surface(rows, [s[-1] for s in sections[1:]])


def turned(origin, axis, sections, steps=20):
    """Revolved profile for a whitewall tire, recessed rim or lamp bezel."""
    x, y, z = origin
    rows = []
    for depth, radius, _ in sections:
        ring = []
        for j in range(steps):
            a = j * tau / steps
            u, v = cos(a) * radius, sin(a) * radius
            if axis == 'front':
                ring.append((x + u, y + v, z + depth))
            elif axis == 'rear':
                ring.append((x - u, y + v, z - depth))
            else:
                ring.append((x + axis * depth, y + u, z + axis * v))
        rows.append(ring)
    surface(rows, [s[-1] for s in sections[1:]])


def running_gear():
    part('Box frame and running boards')
    block((0, 36, -3), (115, 16, 295), SHADOW)
    for side in (-1, 1):
        block((side*69, 36, 1), (39, 7, 128), IRON, 3, 1)
        block((side*88, 35, 1), (2, 4, 121), CHROME)
        for x in (75, 80, 85):
            block((side*x, 40, 2), (2, 1, 111), NICKEL)
    part('Whitewalls and polished moon caps')
    for axle in (-103, 107):
        pin((-70, 35, axle), (70, 35, axle), 8, SHADOW)
        for side in (-1, 1):
            turned((side*61, 35, axle), side, [
                (0, 31, None), (3, 35, SHADOW), (20, 35, '#28252f'),
                (23, 33, '#181926'), (24, 28, '#25212b'), (24, 22.5, CREAM),
                (23.8, 20, IRON), (25, 19, CHROME), (24, 17, NICKEL),
                (22, 15, CHERRY), (24, 13, RED), (27, 10, NICKEL),
                (29, 5, CHROME), (29.3, 3, '#fff6df')
            ])


def fender(side, axle):
    # Sweep a rolled lip around the tire. At the front the crown extends
    # over the wheel and out to form the headlight nacelle.
    profile = [
        (47, 55, None), (69, 57, RED), (83, 55, SUN),
        (90, 50, RED), (92, 44, RED), (92, 40, CHERRY),
        (91, 39, CHROME), (88, 38.5, NICKEL), (52, 38.5, SHADOW),
    ]
    # Roll the front edge around the headlight rather than cutting the
    # fender square at the bumper. Bed returns stop outside the wood deck.
    nose = axle > 0
    nose_profile = [(46,97), (59,97), (69,93), (75,87), (78,79),
                    (79,46), (78,44), (77,42), (53,42)]
    rows = []
    for (x, radius, _), (nx, ny) in zip(profile, nose_profile):
        row = []
        for i in range(15):
            t = pi * i / 14
            crest = max(0, cos(t)) if nose else 0
            lift = (1 - sin(t)) * min(1, max(0, (radius - 39) / 15))
            y = 35 + radius * sin(t) + 6 * lift
            y += (ny - 35 - 6 * lift) * (1 - sin(t)) * crest
            z = axle + radius * cos(t) + crest**4 * (60 - radius)
            width = x + (nx - x) * crest**6 if nose else max(58, x)
            row.append((side * width, y, z))
        rows.append(row)
    # Row tangent points up at the nose. Up cross right points to -Z.
    surface(rows, [p[-1] for p in profile[1:]], reverse=side > 0, closed=False, capped=False)
    for k in (0, -1):
        face = [xyz(*row[k]) for row in rows]
        mesh(face, [tuple(range(len(face))) if (k == 0) == (side < 0)
                    else tuple(reversed(range(len(face))))], CHERRY)


def cab():
    part('Cherry cab and split windshield')
    shell([
        (38, 65, -33, 66, 10, None), (43, 70, -37, 70, 13, CHERRY),
        (85, 73, -37, 69, 14, RED), (95, 72, -37, 68, 14, RED),
        (99, 71, -36, 67, 14, SUN), (101, 70, -36, 66, 14, CREAM),
        (104, 69, -36, 66, 14, RED), (107, 66, -34, 65, 13, SUN),
        (108, 66, -34, 65, 13, CHROME), (110, 65, -34, 64, 13, SHADOW),
        (124, 64, -33, 58, 12, GLASS), (129, 63, -32, 56, 12, '#344c60'),
        (139, 62, -31, 51.5, 12, '#547990'), (144, 62, -31, 49, 12, '#46677d'),
        (146, 62, -31, 48, 12, SHADOW), (147, 63, -32, 49, 12, CHROME),
    ])
    # A cream roof wraps around the cab, rolled out over the glass as a visor.
    shell([
        (147, 63, -33, 50, 14, None), (149, 68, -37, 53, 15, NICKEL),
        (151, 68, -37, 53, 15, '#fff7d6'), (152, 65, -36, 50, 16, CREAM),
        (158, 61, -32, 46, 17, CREAM), (162, 53, -27, 42, 19, '#fff1cc'),
        (164, 41, -19, 34, 20, '#fff2cc')
    ])
    pin((0, 107, 65), (0, 148, 48), 1.6, CHROME)
    for side in (-1, 1):
        def p(x, y, z):
            return (side*x, y, z)
        pin(p(59, 106, 62), p(56, 149, 45), 4.1, RED)
        pin(p(65, 107, 34), p(62, 148, 30), 1, NICKEL, 5)
        pin(p(58, 107, -31), p(55, 149, -28), 5, RED)
        pin(p(65, 106, -19), p(62, 149, -17), 3.9, RED)
        # Fine reflections on both sides of the glass.
        line([p(22, 132, 55.3), p(32, 137, 52.9), p(37, 139, 52.1)], .53, '#a0cbda', 4)
        line([p(13, 109, 66), p(16, 113, 64.5), p(43, 116, 62.5)], .95, IRON, 4)
        line([p(68, 104, 41), p(85, 117, 45), p(93, 117, 45)], 1.2, CHROME)
        turned(p(93, 117, 45), 'rear', [(-3, 4, None), (0, 7, RED),
                                        (2, 7, CHROME), (2.5, 5, '#a7c4cd')], 10)
        line([p(72, 100, -19), p(73.5, 84, -19), p(71, 47, -19),
              p(71, 46, 50), p(73.5, 85, 50), p(72, 100, 50)], .65, WINE, 4)
        block(p(74, 89, -8), (4, 3, 15), CHROME, 1, 1)
        pin(p(72, 79, -11), p(74, 79, -11), 2, NICKEL)
        # Cream teardrop painted into the door panel.
        points = [p(73.35, 84, -16), p(73.45, 84, 42), p(73.2, 76, 38),
                  p(72.9, 72, 19), p(72.9, 72, 3)]
        mesh([xyz(*q) for q in points], [tuple(range(5)) if side > 0 else (4,3,2,1,0)], CREAM)
        # Orchard logo. Two overlapping lobes and a leaf in the enamel.
        for z in (8, 11):
            ball(xyz(*p(73.6, 77, z)), xyz(.4,3.4,3), CHERRY, 7, 4)
        ball(xyz(*p(73.7, 81.4, 12)), xyz(.5,1.1,2.4), '#417458', 7, 4, (-.3,0,0))


def bonnet():
    part('Clamshell hood and winged crest')
    shell([
        (37, 54, 43, 163, 14, None), (48, 59, 42, 166, 15, CHERRY),
        (86, 59, 43, 166, 16, RED), (94, 55, 45, 165, 15, RED),
        (96, 54, 46, 164, 15, WINE), (103, 51, 46, 161, 16, RED),
        (110, 43, 47, 155, 18, RED), (114, 32, 48, 142, 16, SUN),
        (115, 19, 49, 123, 13, SUN)
    ])
    line([(0,115,67), (0,116,122), (0,114.5,142), (0,110,156), (0,103,162)], 1, CHROME)
    for s in (-1, 1):
        line([(0,101,163), (s*8,102,162), (s*19,105,161)], 1.2, CHROME)
        for z in (82, 87, 92, 97):
            pin((s*54,96,z), (s*51,103,z+2), .95, WINE, 5)

    part('Waterfall grille and lamps')
    shell([
        (163, 41, -19, 19, 10, None), (168, 41, -19, 19, 10, CHROME),
        (169, 38, -16, 16, 8, NICKEL), (169.2, 36, -15, 15, 7, SHADOW)
    ], front=73)
    for y, w in ((63,33), (70,36), (77,36), (84,33)):
        block((0,y,170), (w*2,2.4,3), CHROME)
    block((0,73,171), (3,30,2.5), NICKEL)
    block((0,73,172), (7,6,1), RED)
    for s in (-1, 1):
        turned((s*54,81,160), 'front', [
            (-8,16,None), (5,16,RED), (8,14,SUN), (11,14,CHROME),
            (12,12,NICKEL), (11,11,IRON), (13,10,'#ffe8a5'), (14,6,'#fff8d7')
        ], 16)
        pin((s*55,60,165), (s*55,60,170), 4, '#ffb329', 10)


def bed():
    part('Maple bed and rolled rails')
    block((0,48,-101), (128,13,124), WINE)
    for i in range(9):
        x = (i - 4) * 12
        block((x,55,-101), (11.5,3,119), ('#c78a4a','#dba25c','#aa6e3d')[i % 3])
    for end in (-157,-46):
        block((0,57,end), (114,1,3), NICKEL)
    for s in (-1, 1):
        block((s*60,73,-102), (11,46,126), RED, 2, 1)
        block((s*66,92,-103), (2,3,118), CREAM)
        pin((s*64,97,-166), (s*64,97,-38), 3.2, SUN, 10)
        for z in (-155,-48):
            block((s*66,74,z), (5,44,6), CHERRY)
    block((0,73,-42), (115,45,6), CHERRY)
    block((0,72,-163), (128,49,7), RED, 2, 1)
    block((0,75,-167), (93,29,2), CHERRY, 1, 1)
    block((0,75,-168), (89,25,2), RED, 1, 1)
    for y in (68,75,82):
        block((0,y,-169), (70,2,1), SUN)
    block((0,75,-170), (28,12,2), CREAM, 1, 1)
    for x in (-1.5, 1.5):
        ball(xyz(x,74,-171), xyz(3.5,3.8,.6), CHERRY, 7, 4)
    ball(xyz(2,78.5,-171), xyz(2.5,1.1,.5), '#417458', 7, 4, (0,0,.3))
    for s in (-1, 1):
        turned((s*53,81,-166), 'rear', [(0,7,None), (3,8,CHROME),
                                        (5,7,IRON), (7,6,'#ff352b')], 12)
        block((s*36,50,-167), (9,4,4), NICKEL)


def build():
    running_gear()
    cab()
    bed()
    bonnet()
    part('Rolled fenders')
    for side in (-1, 1):
        for axle in (-103, 107):
            fender(side, axle)
    part('Bumpers and plates')
    for end in (-1, 1):
        block((0,43,end*169), (155,14,10), CHROME, 4, 2)
        block((0,40,end*174), (141,2,1), NICKEL)
        block((0,42,end*175), (29,13,2), IRON)
        block((0,42,end*176), (26,10,1), '#ffefc7')
        for x in (-9,-6,-1,2,5,8):
            block((x,42,end*176.65), (1.6,5,.55), '#6d7776')
        for x in (-43,43):
            block((x,45,end*174), (6,19,5), NICKEL, 2, 1)
