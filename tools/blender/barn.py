"""Gambrel hay barn with a shingled cupola, quilt star and ribbed silo."""
from math import cos, sin, tau
from model import mesh, part, rod, torus
from pickup import block, line, pin, xyz
from machineshop import beam, sash, yardlight, IRON, PALE

CENTER = -115
RED = '#b53832'
SUN = '#d55039'
OXIDE = '#902929'
WALNUT = '#774035'
CORN = '#df9f36'
HAY = '#ffcf65'
ROOF = '#344859'
SLATE = '#556876'


def silo():
    part('Concrete grain silo')
    x, z = 324, -186
    pin((x, 0, z), (x, 32, z), 118, '#8c8275', 18)
    pin((x, 30, z), (x, 754, z), 106, '#d6cbb6', 18)
    for i in range(18):
        a = tau*i/18
        u, v = x+106*sin(a), z+106*cos(a)
        pin((u, 31, v), (u, 740, v), 4, '#bdb5a8', 4)
    for y in (40, 124, 208, 292, 376, 460, 544, 628, 712, 748):
        pin((x, y-3, z), (x, y+3, z), 111, SLATE, 18)
    for y0, y1, r0, r1, color in ((750, 778, 118, 112, ROOF), (778, 805, 112, 94, SLATE),
                                   (805, 826, 94, 69, '#768a91'), (826, 842, 69, 19, '#9aacac')):
        rod(xyz(x, y0, z), xyz(x, y1, z), r0*.001, color, 18, r1*.001)
    pin((x, 840, z), (x, 860, z), 18, IRON, 12)
    for u in (-22, 22):
        line([(x+u, 24, z+129), (x+u, 776, z+129), (x+u, 793, z+114), (x+u, 788, z+91)],
             4, IRON)
    for y in range(53, 770, 30):
        block((x, y, z+129), (46, 4, 6), '#766354')
    for y in range(92, 750, 150):
        block((x, y, z+116), (56, 7, 33), IRON)
    line([(234, 684, z), (145, 684, z), (78, 509, z)], 18, '#958e84', 8)
    pin((207, 684, z), (228, 684, z), 25, SLATE, 8)


def roof():
    part('Gambrel tin and rolled battens')
    for s in (-1, 1):
        for u, y, v, h in ((307, 329, 195, 570), (197, 567, -4, 655)):
            x1, x2 = CENTER+s*u, CENTER+s*v
            beam(x1, y, x2, h, -30, 20, 699, ROOF)
            for z in range(-352, 300, 55):
                beam(x1+s*10, y+8, x2+s*10, h+8, z, 7, 6, SLATE)
            for z in (-382, 322):
                beam(x1, y, x2, h, z, 23, 12, PALE)
        block((CENTER+s*308, 329, -30), (18, 22, 726), PALE)
        block((CENTER+s*196, 571, -30), (26, 25, 704), SLATE)
    block((CENTER, 658, -30), (33, 16, 712), SLATE)
    part('Louvered cupola and wind arrow')
    block((CENTER, 676, -59), (118, 111, 120), PALE)
    for s in (-1, 1):
        block((CENTER, 687, -59+s*60), (84, 60, 7), IRON)
        block((CENTER+s*60, 687, -59), (7, 60, 84), IRON)
        for y in range(670, 716, 13):
            block((CENTER, y, -59+s*66), (80, 6, 9), '#ac997e')
            block((CENTER+s*66, y, -59), (9, 6, 80), '#ac997e')
    block((CENTER, 730, -59), (151, 13, 151), ROOF)
    corners = [xyz(CENTER+u, 736, v-59) for u, v in [(-75, 75), (75, 75), (75, -75), (-75,-75)]]
    mesh(corners+[xyz(CENTER, 796, -59)], [(i,(i+1)%4,4) for i in range(4)], SLATE)
    pin((CENTER, 789, -59), (CENTER, 851, -59), 4, IRON)
    pin((CENTER-48, 834, -59), (CENTER+48, 834, -59), 3, IRON, 5)
    rod(xyz(CENTER+34, 834, -59), xyz(CENTER+61, 834, -59), .014, CORN, 5, 0)
    block((CENTER-44, 834, -59), (26, 24, 6), CORN)


def gables():
    part('Vermilion board and batten')
    block((CENTER, 181, -30), (560, 348, 630), RED)
    block((CENTER, 17, -30), (576, 34, 644), '#8d7662')
    block((CENTER, 37, -30), (571, 9, 642), OXIDE)
    for s, side in ((-1, 'left'), (1, 'right')):
        x = CENTER+280*s
        for z in range(-333, 286, 24):
            block((x, 190, z), (7, 295, 6), SUN)
        for z in (-247, -42, 161):
            sash(x+4*s, 183, z, 106, 118, side, PALE, 2, 2)
    for s, z in ((-1, -345), (1, 285)):
        profile = [(-280, 346), (280, 346), (195, 562), (0, 651), (-195, 562)]
        mesh([xyz(CENTER+u, y, z) for u,y in profile],
             [tuple(range(5)) if s == 1 else tuple(reversed(range(5)))], RED)
        for u in range(-264, 265, 24):
            y = 651-abs(u)*.46 if abs(u)<195 else 562-(abs(u)-195)*2.56
            block((CENTER+u, (y+42)/2, z+s*3), (7, y-42, 7), OXIDE if u%72 == 0 else SUN)
        for sign in (-1, 1):
            block((CENTER+sign*277, 185, z), (20, 345, 20), PALE)
            if s == 1:
                sash(CENTER+sign*212, 186, 291, 68, 92, 'front', PALE, 2, 2)
            else:
                sash(CENTER+sign*141, 193, -352, 132, 136, 'back', PALE, 3, 2)
        block((CENTER, 338, z+s*9), (565, 19, 15), PALE)
        sash(CENTER, 451, z+s*7, 153, 136, 'front' if s == 1 else 'back', PALE, 3, 3)
    part('Sunburst barn quilt')
    for i in range(8):
        a = tau*i/8
        def p(b, r):
            return xyz(CENTER+r*cos(b), 583+r*sin(b), 295)
        mesh([p(a,0),p(a-tau/16,23),p(a,48),p(a+tau/16,23)],
             [(0, 1, 2), (0, 2, 3)], [PALE, HAY if i%2 else CORN])


def doors():
    part('Double sliding doors and open hay shutters')
    block((CENTER, 156, 296), (303, 305, 14), '#571d24')
    for s in (-1, 1):
        x = CENTER+s*72
        block((x, 152, 304), (139, 283, 8), OXIDE)
        for i in range(7):
            block((x+(i-3)*19, 153, 308), (17, 280, 8), RED)
        for d in (-1, 1):
            block((x+d*62, 153, 316), (12, 283, 8), PALE)
            beam(x-d*61, 22, x+d*61, 211, 316, 10, 8, PALE)
            for y in (204, 232, 258):
                block((x+d*28, y, 314), (51, 5, 6), SUN)
        for y in (18, 213, 286):
            block((x, y, 317), (135, 12, 9), PALE)
        for y in (47, 191, 261):
            block((x+s*43, y, 324), (49, 9, 6), IRON)
        block((x-s*52, 110, 322), (6, 29, 8), IRON)
        block((x, 298, 322), (12, 35, 8), IRON)
        pin((x, 308, 323), (x, 308, 331), 9, '#aaa493')
        yardlight(CENTER+s*205, 300, 291, IRON)
        center = CENTER+s*130
        block((center, 453, 304), (73, 146, 11), OXIDE)
        for y in (398, 507):
            block((center, y, 312), (69, 9, 5), PALE)
        beam(center-s*31, 399, center+s*31, 507, 312, 8, 5, PALE)
    block((CENTER, 307, 317), (392, 10, 13), IRON)
    block((CENTER, 322, 318), (399, 10, 24), PALE)
    block((CENTER, 5, 372), (303, 10, 133), '#bea883')


def field():
    part('Honey straw, binder twine and spare wagon wheel')
    def bale(x, y, z):
        block((x, y, z), (106, 58, 64), CORN, 9, 1)
        for i in range(6):
            block((x+(i%2)*5-3, y-19+i*8, z+31), (82, 3, 5), HAY if i%2 else '#c68c34')
        for d in (-28, 28):
            block((x+d, y, z), (4, 60, 71), WALNUT)
    for x in (141, 251):
        bale(x, 30, 350)
    bale(203, 90, 350)
    for radius, paint in ((63, WALNUT), (70, IRON)):
        torus(xyz(-334, 76, 349), (0, 0, 1), radius*.001, .006, paint, 18, 4)
    for i in range(10):
        a = tau*i/10
        pin((-334, 76, 349), (-334+60*cos(a), 76+60*sin(a), 349), 4, WALNUT, 4)
    pin((-334, 76, 329), (-334, 76, 369), 13, '#a66637', 10)
    part('Split-rail pasture fence')
    for z in (18, 225, 437):
        block((423, 59, z), (18, 118, 18), WALNUT)
    for y in (43, 94):
        block((415, y, 227), (14, 18, 445), '#bd8447')


def build():
    gables()
    roof()
    doors()
    silo()
    field()
