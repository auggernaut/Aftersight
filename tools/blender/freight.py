"""Cedar Valley Express. Streamlined parcel van with the sunrise and river crest.

The pickup and the express van share a coachbuilder's tools. Dimensions are in
thousandths of a tile. Lettering would be too small to read at this scale, so
the van carries a shaped, layered enamel badge instead.
"""

from math import sin, cos, pi, tau

from model import part, mesh
from pickup import (xyz, block, pin, line, shell, surface, turned, SHADOW, GLASS,
                    CHROME, NICKEL)

TEAL = '#12776f'
GREEN = '#0c514f'
BLUE = '#153d44'
SURF = '#48a79a'
GOLD = '#ed862d'
AMBER = '#ffbe4d'
CREAM = '#ffe7ba'
IVORY = '#fff4d3'
HONEY = '#ca9b62'


def crest(origin, side=None, scale=1):
    """A sunrise over two snow peaks with the Cedar River and wing bars."""
    x, y, z = origin

    def face(layer, outline, color):
        vertices = []
        for u, v in outline:
            w, h, d = scale * u, scale * v, layer * .32
            if side:
                vertices.append(xyz(x + side*d, y+h, z - side*w))
            else:
                vertices.append(xyz(x-w, y+h, z-d))
        # Maintain outward winding on the two sides and rear door.
        pts = outline + [outline[0]]
        area = sum(a*b1 - b*a1 for (a,b),(a1,b1) in zip(pts,pts[1:]))
        if area < 0:
            vertices.reverse()
        mesh(vertices, [tuple(range(len(vertices)))], color)

    def disc(layer, radius, color):
        n = 20 if side else 14
        face(layer, [(radius*cos(i*tau/n), radius*sin(i*tau/n))
                     for i in range(n)], color)

    for s in (-1, 1):
        for i, length in enumerate([100, 86, 69]):
            top = 15 - i*11
            face(0, [(s*30, top), (s*length, top), (s*(length-10), top-7),
                     (s*30, top-7)], GOLD if i == 0 else GREEN)
    disc(1, 45, GREEN)
    disc(2, 42, IVORY)
    disc(3, 39, GOLD)
    disc(4, 31, AMBER)
    disc(5, 18, IVORY)
    face(6, [(-39,0),(-32,3),(-17,23),(1,5),(12,16),(28,1),(36,-4),
             (39,-5),(35,-15),(27,-25),(18,-32),(0,-38),(-14,-34),
             (-28,-26),(-35,-16)], TEAL)
    face(7, [(-32,-4),(-12,6),(-2,-2),(11,4),(24,-7),(36,-9),(32,-20),
             (23,-28),(9,-36),(-5,-37),(-23,-29),(-34,-17)], GREEN)
    face(8, [(-25,12),(-17,23),(-6,12),(-16,16),(-17,12),(-20,16)], IVORY)
    face(8, [(6,9),(12,16),(21,8),(12,12),(11,10)], IVORY)
    face(8, [(-20,-9),(18,-9),(-6,-17),(22,-25),(5,-36),(-7,-36),
             (10,-26),(-13,-17),(8,-11)], IVORY)


def frame():
    part('Steel chassis and step rails')
    block((0,48,-5), (139,35,391), BLUE)
    for x in (-1, 1):
        block((x*83,60,-2), (26,48,190), GREEN, 4, 1)
        block((x*97,39,10), (14,9,165), NICKEL, 3, 1)
        block((x*99,44,10), (6,2,162), SHADOW)
        block((x*104,40,10), (2,2,161), CHROME)
        block((x*96,70,9), (1.5,2,164), SURF)

    part('Wheel arches and moon caps')
    for axle in (-139, 139):
        pin((-77,40,axle), (77,40,axle), 9, SHADOW)
        for s in (-1, 1):
            turned((s*68,40,axle), s, [
                (0,36,None), (4,40,SHADOW), (22,40,'#272632'),
                (27,36,SHADOW), (28,26,'#2b3034'), (29,23,CREAM),
                (28,20,NICKEL), (28,17,TEAL), (32,12,CHROME), (33,4,GOLD),
            ], 16)
            profile = [(73,55,None), (97,55,TEAL), (104,51,SURF),
                       (105,45,TEAL), (104,43,CHROME), (75,43,BLUE)]
            rows = []
            for x, r, _ in profile:
                rows.append([(s*x, 40 + r*sin(i*pi/12), axle + r*cos(i*pi/12))
                             for i in range(13)])
            surface(rows, [p[-1] for p in profile[1:]], reverse=s > 0, closed=False, capped=False)


def body():
    part('Express body and sunset belt')
    shell([
        (78,94,-216,174,22,None), (87,98,-220,178,23,GREEN),
        (99,99,-220,178,23,TEAL), (103,99,-220,178,23,SURF),
        (106,99,-220,178,23,CHROME), (114,99,-220,178,23,GOLD),
        (117,99,-220,178,23,AMBER), (121,99,-220,178,23,IVORY),
        (126,99,-220,178,23,TEAL), (134,99,-220,178,23,CREAM),
        (213,99,-220,164,23,CREAM), (218,99,-220,163,23,IVORY),
        (221,101,-222,166,24,NICKEL), (224,101,-222,166,24,IVORY),
        (233,97,-218,164,25,CREAM), (241,89,-213,160,26,CREAM),
        (246,77,-207,152,24,IVORY), (248,60,-198,143,22,IVORY),
    ])
    # Raised pressed channels on the box roof, visible from town view.
    for x in (-50,-25,0,25,50):
        block((x,248,-35), (6,3.5,302), CREAM)
    for s in (-1, 1):
        crest((s*99.5,169,-71), side=s)
        for x in (-183, 43):
            block((s*99.6,169,x), (1.5,79,2), HONEY)
        for z in (-170, 25):
            block((s*99.6,109,z), (2,7,14), BLUE)
            block((s*101,109,z), (2,4,10), AMBER)

    part('Cab windows and gull wing mirrors')
    # Both glass panels follow the slope of the body. The visor projects
    # out over the black rubber seal so it catches sun from the side.
    def windshield(y, x, depth):
        return (x, y, 178 - (y-134)*14/79 + depth)

    def front_panel(width, y0, y1, depth, color):
        verts = [windshield(y, x, depth) for x, y in [
            (-width+6,y0), (width-6,y0), (width,y0+6), (width,y1-5),
            (width-5,y1), (-width+5,y1), (-width,y1-5), (-width,y0+6)]]
        mesh([xyz(*p) for p in verts], [tuple(range(len(verts)))], color)

    front_panel(81,134,210,1,BLUE)
    front_panel(78,137,207,2,GLASS)
    front_panel(78,157,205,3,'#3f5b70')
    front_panel(78,168,201,4,'#537d94')
    front_panel(78,188,207,5,'#436274')
    pin(windshield(133,0,6), windshield(210,0,6), 2.4, IVORY)
    block((0,213,173), (168,7,25), TEAL, 3, 2)
    block((0,213,185), (159,2,2), CHROME)
    for s in (-1, 1):
        line([windshield(136,s*14,6), windshield(145,s*23,6),
              windshield(149,s*58,6)], 1.4, SHADOW)
        line([windshield(181,s*41-14,6), windshield(193,s*41+14,6)], 1, '#7eafc0', 4)
        def panel(x, length, bottom, height, color):
            block((s*x, bottom + height*.5, 98), (2,height,length), color)
        panel(99.7,83,134,76,BLUE)
        panel(100.8,77,137,69,GLASS)
        panel(101.9,77,156,46,'#426177')
        panel(103,77,168,23,'#50788e')
        pin((s*104,137,114), (s*104,206,114), 1.6, NICKEL)
        block((s*103,128,66), (4,5,18), CHROME, 1.8, 1)
        line([(s*98,133,136),(s*112,148,136),(s*112,176,136)], 1.9, BLUE)
        block((s*112,170,136), (14,28,8), TEAL, 3, 1)
        block((s*112,170,132), (10,23,2), '#91a9b4')
        for x in (52,70):
            block((s*x,227,166), (10,7,5), GOLD, 2, 1)


def nose():
    part('Clamshell nose, grille and headlamps')
    shell([
        (38,86,172,203,14,None), (47,94,169,210,19,GREEN),
        (71,94,168,210,19,TEAL), (88,92,160,210,20,TEAL),
        (96,87,157,207,21,SURF), (101,74,154,201,17,TEAL),
        (105,60,154,196,15,TEAL), (109,40,154,185,13,SURF),
    ])
    shell([(207,49,-24,24,11,None), (212,49,-24,24,11,CHROME),
           (214,45,-20,20,9,NICKEL), (214.5,43,-18,18,7,BLUE)], front=77)
    for y, w in ((64,39), (71,42), (78,43), (85,42), (92,39)):
        block((0,y,215.7), (2*w,2,2), CHROME)
    for s in (-1,1):
        turned((s*67,81,203), 'front',
               [(0,16,None), (7,16,TEAL),(11,14,CHROME),
                (13,12,BLUE),(15,10,'#ffe9ae'),(16,6,IVORY)], 12)
        pin((s*67,59,208), (s*67,59,213), 4, AMBER)
        line([(0,115,180), (s*12,119,180), (s*25,120,180)], 1.4, IVORY)
    block((0,78,217), (5,39,2.5), CHROME)
    pin((0,78,217), (0,78,220), 7, GOLD)
    block((0,46,211), (197,15,14), CHROME, 5, 1)
    block((0,45,218), (32,13,2), BLUE)
    block((0,45,219), (27,9,1), CREAM)


def rear():
    part('Double rear doors, warm lamps and fittings')
    block((0,61,-201), (181,49,39), GREEN, 5, 1)
    for s in (-1,1):
        block((s*40,171,-221), (77,84,3), HONEY, 1, 1)
        block((s*40,171,-222), (73,81,3), CREAM, 1, 1)
        block((s*40,187,-224), (59,34,2), BLUE)
        block((s*40,187,-225), (54,29,2), GLASS)
        block((s*40,191,-226), (54,13,1), '#4b6d81')
        for height in (89,149,200):
            pin((s*68,height,-224), (s*85,height,-224), 2.6, NICKEL, 6)
        turned((s*67,81,-218), 'rear', [(0,9,None), (5,9,CHROME),
                                        (7,8,BLUE), (10,7,'#fe4032')], 12)
        block((s*7,134,-225), (5,26,4), NICKEL)
        line([(s*7,143,-225),(s*7,143,-229),(s*7,126,-229),
              (s*7,126,-225)], 1.5, CHROME, 5)
    block((0,134,-221), (2,163,5), BLUE)
    block((0,43,-218), (195,13,19), NICKEL, 4, 1)
    block((0,41,-227), (187,3,3), CHROME)
    block((0,72,-223), (34,16,4), CREAM)
    for s in (-1,1):
        for x in (4,8,12):
            block((s*x,72,-225), (2,7,2), SHADOW)
    crest((41,146,-224), scale=.31)


def build():
    frame()
    body()
    nose()
    rear()
