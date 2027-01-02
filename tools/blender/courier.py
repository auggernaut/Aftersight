"""Six-wheel grocery courier. Dimensions in thousandths of one town tile."""
from math import cos, sin, pi, tau
from mathutils import Vector
from model import part, mesh, box, ball, rod


def paint(coop):
    # Ceramic shell, crown, enamel belt, trim, illuminated details.
    if coop:
        return '#e8dfc3', '#fff9e7', '#087955', '#efa034', '#ffdc6f'
    return '#37445f', '#5d6b88', '#7241d8', '#b697ff', '#67f6ff'


INK, RUBBER, GLASS, EDGE = '#172332', '#242737', '#071625', '#95acbd'


def p(*xyz):
    return Vector(xyz) * .001


def shell(center, layers, colors, front=False, steps=4):
    """Rounded rectangular sections. Each layer sets station, radii and corner."""
    verts = []
    for station, w, h, r in layers:
        for quadrant, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
            for i in range(steps + 1):
                angle = (quadrant + i / steps) * pi / 2
                x = sx * (w - r) + cos(angle) * r
                y = sy * (h - r) + sin(angle) * r
                verts.append(center + (p(x, y, station) if front else p(x, station, -y)))
    ring_mesh(verts, (steps+1)*4, colors)


def ring_mesh(vertices, count, colors, closed=False):
    faces, paints = [], []
    for k, color in enumerate(colors):
        for i in range(count):
            a, b = k*count + i, k*count + (i+1) % count
            faces.append((a, b, (b+count) % len(vertices), (a+count) % len(vertices)))
            paints.append(color)
    if not closed:
        faces.extend([tuple(reversed(range(count))), tuple(range(len(vertices)-count, len(vertices)))])
        paints.extend([colors[0], colors[-1]])
    obj = mesh(vertices, faces, paints, smooth=True)
    if not closed:
        for poly in list(obj.data.polygons)[-2:]:
            poly.use_smooth = False


def turn(center, axis, profile, colors, count=16, closed=False):
    n = Vector(axis).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    vertices = [center + (n*d + r*(u*cos(i*tau/count)+v*sin(i*tau/count))) * .001
                for d, r in profile for i in range(count)]
    ring_mesh(vertices, count, colors, closed)


def build(coop=False):
    body, top, belt, trim, light = paint(coop)
    part('Suspended chassis')
    shell(p(0, 0, 0), [(14, 37, 57, 16), (25, 49, 71, 20), (40, 49, 70, 20)], [INK, RUBBER])
    for side in (-1, 1):
        for z in (-49, 0, 49):
            part(('Left' if side < 0 else 'Right') + ' wheel ' + str(z))
            turn(p(0, 21, z), (side, 0, 0),
                 [(45, 18), (48, 21), (60, 21), (63, 18), (63.5, 14), (62, 12), (64, 9), (65, 5)],
                 [INK, RUBBER, INK, RUBBER, EDGE, belt, top], count=16)
            rod(p(64*side, 21, z), p(65.5*side, 21, z), .0038, trim, 8)
    part('Rounded parcel locker')
    shell(p(0, 0, -1), [(33, 43, 67, 18), (40, 54, 75, 22), (44, 56, 76, 22),
          (49, 57, 76, 23), (52, 56, 75, 22), (83, 56, 75, 22), (91, 56, 75, 22),
          (93, 55, 74, 21), (96, 55, 74, 21)],
          [body, EDGE, INK, body, body, belt, trim, INK])
    part('Weather seal and opening lid')
    shell(p(0, 0, -1), [(96, 55, 74, 22), (101, 57, 76, 23), (109, 53, 72, 24),
          (115, 44, 63, 25), (117, 32, 51, 22)], [belt, body, top, top])
    box(p(0, 117, 1), p(42, 2, 13), INK, .0008, 1)
    box(p(0, 118, 2), p(33, 2, 5), trim, .0008, 1)

    part('Navigation visor')
    shell(p(0, 71, 0), [(70, 43, 22, 19), (75, 42, 22, 18),
          (79, 39, 19, 17), (81, 34, 16, 15)], [INK, top, GLASS], front=True)
    for s in (-1, 1):
        ball(p(s*15, 72, 81), p(4.5, 8, 1.6), light, 10, 4)
        ball(p(s*15-1, 75, 82), p(1.8, 2.1, .9), '#f7ffff', 6, 3)
        box(p(s*26, 66, 81), p(6, 2, 1), trim)
        box(p(s*27, 47, 75), p(13, 4, 2), '#fff2af', .0008, 1)
        box(p(s*27, 48, -77.5), p(14, 6, 3), '#ff5742', .001, 1)

    part('Parcel insignia and vents')
    for s in (-1, 1):
        for z in (-28, -22, -16):
            box(p(s*56.2, 63, z), p(1.8, 13, 3), INK, rotation=(-.27, 0, 0))
        for z in (10, 20):
            for h in (-1, 1):
                box(p(s*56.5, 67+h*4.1, z), p(2, 12, 4.4), trim, rotation=(-h*.69, 0, 0))
    part('Whip aerial with amber safety pennant')
    turn(p(-31, 106, -40), (0, 1, 0), [(0, 7), (9, 7), (15, 4)], [INK, EDGE], 10)
    rod(p(-31, 119, -40), p(-31, 165, -47), .0019, INK, 7, .0012)
    ball(p(-31, 165, -47), .0047, light, 8, 4)
    flag = [p(x, y, z) for x in (-31.6, -30.4) for y, z in ((162, -46), (156, -72), (149, -45))]
    mesh(flag, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], '#ff9235')
