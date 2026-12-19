"""Cedar Valley Diner's thrown stoneware tub with coneflowers and ivy.

Dimensions below are in thousandths of a tile. The apricot flowers face
the street, with scarlet and ivory on the reverse for the second planting.
"""
from math import cos, sin, tau
from random import Random

from mathutils import Vector

from model import ball, mesh, part, rod, tube


UP = Vector((0, 1, 0))
GREENS = ('#477140', '#5b873a', '#739b3f', '#87a842', '#94ad46')
CREAM = ('#fff3c5', '#ffe59d', '#d88a46')
PEACH = ('#ffaf74', '#ff8952', '#be5033')
SCARLET = ('#ff725b', '#e94638', '#9e3030')


def radial(a):
    return Vector((sin(a), 0, cos(a)))


def sculpt(points, faces, colors):
    mesh([v * .001 for v in points], faces, colors)


def stoneware():
    # Turning the wet clay leaves flutes on the belly, with an ochre
    # slip band near the foot and a rounded rolled lip of exposed clay.
    profile = [
        (36, 0, 0, '#4f3931'), (38, 2, 0, '#956142'),
        (38, 5, 0, '#ac7650'), (41, 7, 0, '#e9b274'),
        (49, 22, .8, '#45605b'), (54, 46, 1, '#52756b'),
        (52, 61, .7, '#628376'), (49, 69, 0, '#375652'),
        (56, 71, 0, '#945436'), (56, 76, 0, '#dd965b'),
        (54, 78, 0, '#ffcc89'), (48, 78, 0, '#e6af72'),
        (46, 71, 0, '#764538'),
    ]
    count = 24
    points, faces, colors = [], [], []
    for level, (r, y, flute, color) in enumerate(profile):
        for i in range(count):
            a = tau*i/count
            points.append(radial(a) * (r + (-1)**i * flute) + y * UP)
            if level:
                start = (level-1)*count
                p, q = start + i, start + (i+1) % count
                faces.append((p, q, q+count, p+count))
                colors.append(color)
    top = count * (len(profile)-1)
    faces.extend([tuple(reversed(range(count))), tuple(range(top, top+count))])
    colors.extend(['#513325', '#423123'])
    sculpt(points, faces, colors)


def leaf(root, tip, breadth, across, arch, color):
    # Fold both sides over a midrib. Give the underside real volume so
    # the leaves hold their shape from below or across the sidewalk.
    normal = (tip - root).cross(across).normalized()
    arch = normal * max(arch.dot(normal), arch.length * .5)
    mid = root.lerp(tip, .51) + arch
    ridge = mid + arch * .35
    p = [root, mid - breadth * across, tip, mid + breadth * across,
         ridge, mid - arch * .33]
    faces = [(i, (i+1) % 4, 4) for i in range(4)]
    faces += [((i+1) % 4, i, 5) for i in range(4)]
    sculpt(p, faces, [color] * 4 + ['#345736'] * 4)


def foliage(rng):
    # Overlap the skirts of the lower leaves and send spears up
    # through the crown between the taller flower stems.
    for n, r, y, reach, height, breadth in (
        (23, 27, 75, 81, 89, 14),
        (19, 23, 79, 78, 109, 14),
        (15, 15, 78, 62, 129, 12),
        (12, 6, 75, 37, 148, 11),
    ):
        for i in range(n):
            a = (i + rng.uniform(-.16, .16)) * tau/n + y
            root = radial(a)*r + y*UP
            tip = (radial(a + rng.uniform(-.24, .24)) * (reach + rng.uniform(-6, 5))
                   + (height + rng.uniform(-9, 10)) * UP)
            across = radial(a + tau/4) + rng.uniform(-.35, .35)*UP
            arch = rng.uniform(11, 23)*UP + radial(a) * 5
            leaf(root, tip, breadth*rng.uniform(.8, 1.15), across, arch, rng.choice(GREENS))


def ivy():
    for a, length in ((-.53, 7), (.92, 5), (2.84, 7), (4.25, 4)):
        vine = [radial(a) * 36 + UP * 73, radial(a) * 52 + UP * 87]
        for j in range(length):
            angle = a + .09*sin(.8*j)
            out, side = radial(angle), radial(angle + tau/4)
            node = out * (59 + .5 * sin(j)) + UP*(83 - 7*j)
            vine.append(node)
            size = 1 - .06*j
            tip = node + size * ((-1)**j * side*13 - UP*15 + out*4)
            leaf(node, tip, 8*size, side, out*3, GREENS[2+j % 3])
        tube([p*.001 for p in vine], .0011, '#566f2c', sides=3)


def blossom(center, a, tilt, radius, palette, rng):
    # Orient each flower to its own patch of sky. The swept-back
    # petals use a lighter upper face against an ochre lower surface.
    tangent = radial(a + tau/4)
    up = UP*sin(tilt) - radial(a)*cos(tilt)
    normal = UP*cos(tilt) + radial(a)*sin(tilt)
    points, faces, colors = [], [], []
    rays = 7
    for i in range(rays):
        t = i * tau/rays
        along = tangent*cos(t) + up*sin(t)
        across = up*cos(t) - tangent*sin(t)
        start = len(points)
        size = radius*rng.uniform(.88, 1.07)
        for u, v, h in ((0, 0, 0), (.55, -.31, 0), (.95, -.19, -.19),
                        (1, .17, -.22), (.57, .31, 0), (.61, 0, .13)):
            points.append(center + size*(along*u + across*v + normal*h))
        for k in range(5):
            faces.append((start+k, start+(k+1) % 5, start+5))
            colors.append(palette[0 if k in (1, 2, 3) else 1])
        faces.append(tuple(reversed(range(start, start+5))))
        colors.append(palette[2])
    # Crown of pollen with a burnt-orange rim.
    start = len(points)
    for i in range(rays):
        t = i*tau/rays
        points.append(center + radius*(.29*(cos(t)*tangent + sin(t)*up) + normal*.126))
    points.extend((center + normal*radius*.32, center - normal*radius*.25))
    for i in range(rays):
        p, q = start+i, start+(i+1) % rays
        faces.extend([(p, q, start+rays), (q, p, start+rays+1)])
        colors.extend(['#ffc232' if i % 2 else '#ffdb57', '#b55921'])
    sculpt(points, faces, colors)


def build():
    rng = Random(438)
    part('Celadon and ochre')
    stoneware()
    part('Greenery')
    foliage(rng)
    part('Trailing ivy')
    ivy()
    part('Coneflowers')
    for count, r, y, tilt, size, offset in (
        (3, 19, 164, .53, 20, .5), (7, 44, 144, .86, 19, -.4),
        (10, 66, 119, 1.14, 17, .1),
    ):
        for i in range(count):
            a = offset + (i + rng.uniform(-.12, .12))*tau/count
            base = radial(a) * r*.41 + UP*72
            tip = radial(a)*r + UP*(y + rng.uniform(-7, 8))
            rod(base*.001, tip*.001, .0016, '#558138', sides=4, caps=False)
            shade = cos(a) + rng.uniform(-.6, .6) + (y - 137)*.016
            palette = CREAM if shade > .53 else SCARLET if shade < -.17 else PEACH
            blossom(tip, a, tilt + rng.uniform(-.18, .18), size, palette, rng)
    part('Buds')
    for i in range(14):
        a = i * 2.4
        r = rng.uniform(23, 63)
        tip = radial(a) * r + UP * (170 - .66*r + rng.uniform(-5, 7))
        rod((radial(a)*r*.45 + UP*78)*.001, tip*.001, .001, '#68933c', sides=3, caps=False)
        ball(tip*.001, (.005, .007, .005), rng.choice(('#ffc961', '#fff3c5', '#ff8758')),
             segments=5, rings=3)
