"""Cedar Ridge. Modular compute hall with louver banks and a service yard.

The game changes the livery with ownership. It installs the player's own
power and cooling equipment on the clear roof deck at 666 cm.
"""
from math import cos, sin, tau
from model import box, mesh, part, torus
from pickup import block, line, pin, xyz
from machineshop import lettering

GRAPHITE = '#3b4250'
SLATE = '#4d5669'
SILVER = '#686f82'
DARK = '#191f32'
METAL = '#aebdd2'
VIOLET = '#b25cff'
ICE = '#dcfaff'
SAFETY = '#ffa832'


def courses(rows):
    """Join chamfered metal panels, with a discrete color per course."""
    verts, faces, paints = [], [], []
    for i, (y, x, depth, radius, paint) in enumerate(rows):
        for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
            a, b = (s*(x-radius), t*depth), (s*x, t*(depth-radius))
            for u, v in ((a, b) if s*t == 1 else (b, a)):
                verts.append(xyz(u, y, v-10))
        if i:
            for j in range(8):
                a, b = 8*(i-1)+j, 8*(i-1)+(j+1)%8
                faces.append((a, b, b+8, a+8))
                paints.append(paint)
    faces.extend((tuple(range(7,-1,-1)), tuple(range(len(verts)-8, len(verts)))))
    paints.extend([GRAPHITE, SLATE])
    mesh(verts, faces, paints)


def intake(side):
    """Louver banks, exposed rails and service disconnects."""
    part('Intake banks and breaker panels')
    for z in (-230, -10, 210):
        block((side*421, 267, z), (9, 348, 210), DARK)
        for y in range(114, 431, 23):
            box(xyz(side*432, y, z), xyz(23, 11, 190), SILVER, rotation=(0, 0, -.38*side))
        for d in (-96, 0, 96):
            block((side*438, 267, z+d), (20, 351, 9), SLATE)
        for y in (94, 445):
            block((side*439, y, z), (17, 11, 208), SILVER)
        for y, paint in [(355, VIOLET), (379, METAL), (403, VIOLET)]:
            block((side*450, y, z-96), (6, 14, 9), paint)
    for z in (-351, 331):
        block((side*426, 260, z), (30, 378, 20), SLATE)
        block((side*441, 260, z), (12, 370, 9), METAL)
    for z in range(-325, 321, 32):
        block((side*430, 603, z), (20, 60, 13), SILVER)
    for y in (29, 48):
        pin((side*432, y, -342), (side*432, y, 305), 8, METAL, 6)


def extractors():
    part('Twin dry coolers and insulated lines')
    for x in (-191, 191):
        block((x, 256, -407), (316, 317, 20), SLATE, 9, 1)
        pin((x, 255, -407), (x, 255, -427), 136, DARK, 24)
        torus(xyz(x, 255, -424), (0,0,1), .136, .009, METAL, 24, 5)
        for i in range(9):
            a = tau*i/9
            def p(r, b):
                return xyz(x+r*cos(a+b), 255+r*sin(a+b), -431)
            mesh([p(14, 0), p(85, .41), p(124, .45), p(122, .09), p(92, -.03)],
                 [(0,1,2,3,4)], SILVER)
        pin((x, 255, -422), (x, 255, -443), 30, SLATE, 16)
        pin((x, 255, -443), (x, 255, -446), 13, VIOLET, 12)
        for r in (.06, .095):
            torus(xyz(x,255,-439), (0,0,1), r, .003, GRAPHITE, 24, 4)
        for s in (-1, 1):
            pin((x-s*98, 157, -438), (x+s*98, 353, -438), 5, GRAPHITE, 5)
        for u in (-115, 115):
            for v in (-115, 115):
                pin((x+u, 255+v, -412), (x+u, 255+v, -429), 8, METAL, 6)
    for s in (-1, 1):
        line([(s*24, 201, -401), (s*24, 201, -448), (s*24, 93, -448),
              (s*48, 65, -448), (s*356, 65, -448), (s*364, 65, -401)], 14, SILVER, 8)
        for x in (115, 241):
            pin((s*x, 65, -448), (s*(x+18), 65, -448), 18, VIOLET)
    for x in range(-330, 331, 30):
        block((x, 601, -404), (15, 58, 20), SILVER)


def facade():
    part('Armored freight airlock')
    block((153, 187, 385), (380, 374, 24), DARK)
    for x in (-21, 327):
        block((x, 176, 400), (38, 352, 44), SILVER, 9, 1)
        block((x, 158, 422), (12, 268, 6), DARK)
        block((x, 245, 427), (7, 84, 6), VIOLET)
        pin((x, 0, 456), (x, 87, 456), 12, SAFETY)
        for y in (46, 69):
            pin((x, y, 456), (x, y+12, 456), 13, DARK)
    for i in range(11):
        block((153, 21+28*i, 398), (298, 25, 12), SILVER)
    for x in (60, 153, 246):
        block((x, 217, 405), (77, 26, 6), DARK)
        block((x, 217, 410), (66, 14, 6), '#628caa')
    block((153, 343, 408), (382, 49, 58), GRAPHITE, 11, 1)
    block((153, 345, 438), (311, 12, 5), VIOLET)
    block((153, 345, 442), (267, 6, 5), ICE)
    block((153, 5, 430), (312, 10, 92), '#90929c')
    for x in (21, 285):
        block((x, 11, 447), (11, 2, 51), SAFETY)
    part('Airlock control and access reader')
    block((-249, 138, 383), (174, 276, 36), DARK)
    for s in (-1, 1):
        x = -249+35*s
        block((x, 131, 399), (66, 228, 20), SILVER)
        block((x, 162, 411), (44, 121, 8), GRAPHITE)
        block((x, 162, 416), (30, 108, 6), '#234968')
        block((x, 168, 420), (30, 8, 2), '#91b7c2')
        block((x-19*s, 98, 425), (8, 54, 11), METAL)
    block((-249, 6, 425), (187, 12, 81), METAL)
    block((-249, 278, 418), (222, 22, 103), SLATE, 10, 1)
    block((-249, 276, 469), (154, 6, 4), ICE)
    block((-105, 116, 393), (46, 84, 30), SLATE, 8, 1)
    block((-105, 125, 409), (34, 56, 5), DARK)
    block((-105, 139, 414), (26, 16, 6), VIOLET)
    for y in (109, 121):
        for x in (-115, -105, -95):
            block((x, y, 413), (6, 6, 4), METAL)
    for x in (-361, -137, -67, 361):
        block((x, 249, 388), (13, 449, 22), SILVER)
    for x in (-322, -248, -174):
        block((x, 367, 384), (68, 114, 14), DARK)
        for y in range(319, 420, 17):
            block((x, y, 399), (59, 9, 17), SILVER)
    part('Compute emblem and status strip')
    block((0, 600, 381), (670, 65, 17), GRAPHITE)
    lettering('COMPUTE', 44, 600, 392, 371, 35, ICE)
    for i in range(3):
        box(xyz(-228+i*24, 600, 393), xyz(13, 41, 8), VIOLET, rotation=(0, 0, -.36))
    for x in (-307, 307):
        for i in range(3):
            block((x, 583+i*17, 396), (43, 8, 10), METAL)
    for i in range(5):
        block((60+i*47, 418, 388), (31, 10, 19), VIOLET if i < 3 else SILVER)
    part('Dock camera and warning plate')
    block((328, 452, 394), (32, 32, 37), GRAPHITE)
    pin((328, 450, 403), (328, 440, 437), 7, SILVER)
    block((328, 432, 435), (48, 26, 52), METAL, 6, 1)
    pin((328, 430, 460), (328, 430, 470), 10, DARK)
    pin((328, 430, 470), (328, 430, 473), 5, '#628caa')
    block((-115, 219, 401), (37, 48, 7), DARK)
    block((-115, 219, 405), (33, 44, 3), SAFETY)
    mesh([xyz(x, y, 408) for x, y in ((-125,235),(-113,235),(-117,221),
                                     (-104,221),(-119,203),(-115,217),(-125,217))],
         [(6,5,4,3,2,1,0)], DARK)


def deck():
    part('Modular roof deck and safety markings')
    # The flush central pad accommodates the simulation's cooling systems.
    block((0, 661, -10), (734, 10, 686), SLATE)
    for s in (-1, 1):
        for j in range(7):
            block((s*394, 661, j*94-292), (47, 10, 89), SILVER)
            block((j*97-291, 661, s*366-10), (92, 10, 47), SILVER)
        for r in (-1, 1):
            for j in range(4):
                box(xyz(r*(240+j*22), 664, s*366-10), xyz(10, 6, 35),
                    SAFETY, rotation=(0, s*r*.54, 0))
            block((r*343, 662, s*305-10), (27, 11, 66), DARK)
            for j in range(4):
                block((r*343, 666, s*305-10+j*13-20), (18, 5, 5), METAL)


def build():
    part('Chamfered shell and livery belt')
    courses([(0, 425, 395, 50, None), (59, 425, 395, 50, GRAPHITE),
             (71, 420, 390, 48, SILVER), (463, 420, 390, 48, GRAPHITE),
             (480, 437, 407, 60, SLATE), (492, 437, 407, 60, DARK),
             (499, 437, 407, 60, VIOLET), (516, 437, 407, 60, DARK),
             (538, 437, 407, 60, VIOLET), (544, 437, 407, 60, ICE),
             (558, 425, 395, 52, GRAPHITE), (637, 425, 395, 52, SLATE),
             (650, 434, 404, 55, SILVER), (657, 434, 404, 55, GRAPHITE)])
    for s in (-1, 1):
        intake(s)
    extractors()
    facade()
    deck()
