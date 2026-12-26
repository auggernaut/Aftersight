"""The Main Street cast-iron standard. The engine supplies the glowing glass."""

from math import cos, pi, sin, tau

from model import mesh, part, tube


IRON = '#16383a'
INK = '#102329'
PATINA = '#35615a'
BRASS = '#cf9445'
GILT = '#ffcf78'
UMBER = '#754229'


def point(angle, radius, height, offset=0):
    # Follow the horizontal and vertical scales of streets3d.buildLamp.
    x = radius * cos(angle) - offset * sin(angle)
    z = radius * sin(angle) + offset * cos(angle)
    return x * .001, height * .00036, z * .001


def turn(profile, sides=8, smooth=False):
    """Turn a profile of (height, radius, finish of next course) about the pole."""
    vertices = [point(tau * i / sides, radius, height)
                for height, radius, _ in profile for i in range(sides)]
    faces = [tuple(range(sides))]
    colors = [INK]
    for j, (_, _, color) in enumerate(profile[:-1]):
        for i in range(sides):
            a = j * sides + i
            b = j * sides + (i + 1) % sides
            faces.append((a, a + sides, b + sides, b))
            colors.append(color)
    faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
    colors.append(profile[-1][2])
    mesh(vertices, faces, colors, smooth)


def leaf(angle, base, top, radius, width, relief):
    """Folded lancet in relief on the cast foot and the underside of the cup."""
    low = base + .34 * (top - base)
    high = base + .65 * (top - base)
    vertices = [point(angle, r, h, offset) for r, h, offset in [
        (radius - 2, base, 0), (radius, low, -width), (radius - 1, high, -width * .66),
        (radius - 3, top, 0), (radius - 1, high, width * .66), (radius, low, width),
        (radius + relief, low, 0),
    ]]
    mesh(vertices, [(i, (i + 1) % 6, 6) for i in range(6)],
         [INK, PATINA, BRASS, GILT, IRON, INK])


def build():
    part('Octagonal plinth and acanthus collar')
    turn([
        (25, 32, INK), (39, 32, PATINA), (49, 30, IRON),
        (54, 33, UMBER), (68, 33, BRASS), (73, 31, IRON),
        (86, 28, PATINA), (94, 26, IRON), (163, 23, PATINA),
        (177, 26, INK), (187, 26, BRASS), (194, 25, GILT),
        (198, 22, IRON), (211, 22, PATINA), (224, 17, IRON),
    ])
    for i in range(8):
        leaf((i + .5) * pi / 4, 91, 170, 24, 6, 4)

    part('Tapered shaft and rolled brass mouldings')
    # Keep the two sign mounts from 0.279 to 0.408 clear of the cast ornament.
    turn([
        (220, 17, IRON), (238, 15, BRASS), (246, 15, IRON),
        (711, 12, PATINA), (722, 14, BRASS), (730, 14, IRON),
        (746, 12, IRON), (1149, 11, PATINA), (1156, 16, BRASS),
        (1165, 16, GILT), (1171, 14, IRON), (1196, 12, IRON),
    ], 10, True)
    for i in range(6):
        angle = i * pi / 3
        tube([point(angle, r, y) for r, y in [(13, 247), (15, 262), (12, 700), (10, 718)]],
             .0014, PATINA, 3)

    part('Lantern cup and gallery')
    turn([
        (1191, 12, PATINA), (1206, 17, IRON), (1227, 18, BRASS),
        (1236, 16, IRON), (1252, 14, PATINA), (1277, 18, IRON),
        (1298, 26, PATINA), (1323, 34, INK), (1327, 38, BRASS),
        (1336, 38, GILT), (1341, 37, IRON), (1345, 37, IRON),
    ])
    for i in (1, 3, 5, 7):
        a = i * pi / 4
        tube([point(a, r, y) for r, y in [(14, 1251), (21, 1264), (29, 1292), (32, 1328)]],
             .0022, BRASS, 4)
    # Four bowed ribs follow the octagonal glass. Each has a pair of
    # small arch braces just below the roof, leaving a broad clear pane.
    for i in (1, 3, 5, 7):
        a = i * pi / 4
        tube([point(a, r, y) for r, y in [(33, 1340), (37, 1385), (43, 1490), (46, 1539)]],
             .0027, IRON, 5)
        for side in (-1, 1):
            tube([point(a, r, y, side * offset) for r, y, offset in
                  [(43, 1486, 0), (44, 1514, 5), (43, 1526, 12), (41, 1539, 21)]],
                 .0015, BRASS, 4)

    part('Copper bonnet and gilded finial')
    turn([
        (1535, 54, BRASS), (1541, 54, IRON), (1550, 54, PATINA),
        (1555, 49, IRON), (1573, 44, PATINA), (1592, 34, IRON),
        (1605, 24, INK), (1609, 24, BRASS), (1614, 20, PATINA),
        (1624, 11, BRASS), (1633, 7, UMBER), (1642, 10, BRASS),
        (1655, 11, GILT), (1665, 8, BRASS), (1685, 1, GILT),
    ])
    for i in (1, 3, 5, 7):
        a = i * pi / 4
        tube([point(a, r, y) for r, y in [(52, 1551), (45, 1575), (35, 1594), (23, 1606)]],
             .0015, BRASS, 4)
