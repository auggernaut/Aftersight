"""Cedar Valley Rail. Arched sashes, station clock and timber freight dock."""
from math import cos, pi, sin
from model import mesh, part, torus
from pickup import block, line, pin, xyz
from machineshop import beam, lettering, sash, slope, yardlight, IRON, PALE, SKY, GOLD

OCHRE = '#d39c55'
SEPIA = '#8a4e3a'
TIMBER = '#713f2d'
TEA = '#397163'
PINE = '#1d4a48'
COPPER = '#539283'
HONEY = '#ffc46c'


def fanlight(x, y, z, side):
    """Inset arch with a radial transom, voussoirs and keystone."""
    def p(a, r, depth):
        return (x+side*depth, y+sin(a)*r, z+cos(a)*r)

    for r, d, paint in ((68, 11, TIMBER), (62, 13, SKY)):
        pts = [xyz(*p(i*pi/12, r, d)) for i in range(13)]
        face = tuple(range(len(pts)))
        mesh(pts, [face[::-1] if side == 1 else face], paint)
    for i in range(1, 6):
        pin(p(0, 0, 15), p(i*pi/6, 60, 15), 2, PINE, 4)
    line([p(i*pi/12, 63, 14) for i in range(13)], 6, PINE, 5)
    for i in range(9):
        _, y1, z1 = p((i+.03)*pi/9, 79, 10)
        _, y2, z2 = p((i+.97)*pi/9, 79, 10)
        slope(x+side*10, 25, z1, y1, z2, y2,
              26 if i == 4 else 16, PALE if i%2 == 0 else '#e2b36e')


def shell():
    part('Ochre clapboard and wainscot')
    block((0, 205, -70), (716, 410, 604), OCHRE)
    block((0, 43, -70), (736, 86, 620), TEA)
    block((0, 87, -70), (744, 15, 635), PINE)
    block((0, 21, -70), (748, 42, 635), '#908279')
    for y in range(100, 402, 16):
        block((0, y, -70), (721, 4, 610), '#b97c43')
    for side in (-1, 1):
        for z in (-354, -172, 32, 214):
            block((side*357, 225, z), (31, 359, 32), TIMBER)
            block((side*371, 236, z), (14, 290, 16), '#ae6740')
            block((side*357, 382, z), (46, 39, 53), TIMBER)
            block((side*357, 363, z), (50, 10, 57), PALE)
        part('Arched clerestory windows')
        for z in (-263, -70, 123):
            x = side*358
            sash(x, 185, z, 116, 135, 'left' if side < 0 else 'right', PINE, 3, 3)
            fanlight(x, 251, z, side)
        for z in (-311, -70, 171):
            slope(side*391, 14, z-40, 330, z, 391, 10, TIMBER)
            slope(side*391, 14, z+40, 330, z, 391, 10, TIMBER)
    for x in (-226, 0, 226):
        sash(x, 213, -375, 152, 166, 'back', PINE, 3, 3)


def roof():
    part('Copper gable and chamfered truss')
    for sign, z in ((-1, -372), (1, 232)):
        pts = [xyz(-358, 410, z), xyz(358, 410, z), xyz(0, 599, z)]
        mesh(pts, [(0,1,2) if sign == 1 else (0,2,1)], OCHRE)
        for x in range(-342, 343, 18):
            h = 188-abs(x)*.52
            block((x, 410+h*.5, z), (8, h, 15), '#ad6c3a')
        block((0, 399, z+sign*25), (715, 24, 48), TIMBER)
        block((0, 406, z+sign*50), (717, 6, 7), HONEY)
        block((0, 498, z+sign*19), (24, 173, 38), TIMBER)
        for side in (-1, 1):
            beam(70*side, 421, 147*side, 519, z+sign*21, 13, 24, TIMBER)
            beam(148*side, 507, 241*side, 417, z+sign*21, 13, 24, TIMBER)
            beam(293*side, 399, 373*side, 350, z+sign*22, 16, 31, TIMBER)
    for s in (-1, 1):
        beam(s*429, 382, 0, 607, -58, 18, 737, TEA)
        for z in range(-415, 314, 26):
            beam(s*430, 392, 0, 617, z, 6, 6, COPPER)
        for z in (-427, 315):
            beam(s*430, 382, 0, 607, z, 31, 16, PINE)
            beam(s*430, 394, 0, 619, z, 9, 20, PALE)
        block((s*429, 381, -56), (21, 18, 761), PINE)
        line([(s*424, 374, -376), (s*424, 352, -376), (s*387, 321, -376),
              (s*387, 39, -376), (s*402, 21, -391)], 8, TEA, 7)
    pin((0, 610, -436), (0, 610, 330), 15, PINE, 10)
    part('Freight clock')
    pin((0, 479, 238), (0, 479, 296), 63, TIMBER, 20)
    pin((0, 479, 296), (0, 479, 304), 55, PALE, 20)
    torus(xyz(0, 479, 302), (0,0,1), .054, .005, GOLD, 20, 5)
    for i in range(12):
        a = pi*i/6
        beam(37*cos(a), 479+37*sin(a), 46*cos(a), 479+46*sin(a), 305, 5, 3, SEPIA)
    beam(-20, 495, 0, 479, 308, 7, 6, PINE)
    beam(0, 479, 35, 500, 310, 5, 6, IRON)
    pin((0, 479, 311), (0, 479, 320), 6, '#c34928')


def dock():
    part('Freight platform and timber treads')
    block((0, 18, 332), (743, 36, 201), TIMBER)
    for i in range(10):
        block((0, 40, 244+i*20), (765, 10, 19), ('#b67942', '#c58b56', '#cb955e')[i%3])
    for x in (-344, -240, -118, 0, 118, 240, 344):
        block((x, 21, 433), (29, 40, 23), SEPIA)
    block((0, 12, 453), (304, 24, 52), '#a98e71')
    part('Sliding freight doors and iron rails')
    for s in (-1, 1):
        sash(267*s, 184, 235, 110, 115, 'front', TEA, 2, 2)
        x = s*91
        block((x, 169, 249), (182, 248, 28), PINE)
        for u in range(-66, 68, 19):
            block((x+u, 169, 264), (15, 218, 7), TEA)
        for y in (61, 178, 281):
            block((x, y, 271), (179, 13, 11), PINE)
        beam(x-s*78, 62, x+s*78, 172, 271, 12, 10, PINE)
        sash(x, 227, 268, 123, 64, 'front', PINE, 3, 2)
        for u in (-57, 57):
            block((x+u, 290, 272), (12, 41, 12), IRON)
            pin((x+u, 303, 277), (x+u, 303, 288), 10, '#99835a')
        block((s*22, 137, 277), (8, 35, 9), GOLD)
    block((0, 300, 268), (691, 10, 14), IRON)
    part('Bracketed platform shelter')
    slope(0, 827, 232, 328, 465, 297, 14, TEA)
    for x in range(-400, 401, 40):
        slope(x, 7, 236, 336, 463, 307, 7, COPPER)
    block((0, 295, 460), (832, 17, 15), PINE)
    block((0, 299, 469), (837, 6, 7), PALE)
    for x in (-356, 356):
        block((x, 164, 397), (22, 259, 22), PINE)
        block((x, 80, 397), (32, 77, 32), TEA)
        for y in (51, 118, 221, 276):
            block((x, y, 397), (36, 11, 36), PALE)
        beam(x, 225, x*.8, 287, 397, 13, 15, TEA)
        slope(x, 14, 397, 214, 280, 304, 14, PINE)
        yardlight(x, 257, 397, TIMBER)
    block((0, 293, 397), (804, 18, 25), TIMBER)
    part('Gold leaf station board')
    block((0, 364, 268), (610, 74, 42), PINE, 7, 1)
    lettering('CEDAR VALLEY RAIL', 0, 365, 294, 529, 38, PALE)
    for s in (-1, 1):
        block((0, 364+s*30, 290), (594, 5, 7), GOLD)
        pin((s*281, 364, 289), (s*281, 364, 298), 9, GOLD)
    part('Freight crates')
    for x, y, z in [(-286, 87, 337), (-198, 87, 334), (-262, 171, 338), (267, 87, 333)]:
        block((x, y, z), (82, 82, 78), '#bb7948')
        for d in (-32, 32):
            block((x+d, y, z), (9, 85, 83), '#795439')
            block((x, y+d, z+42), (82, 10, 7), '#e2ae6e')
        beam(x-31, y-28, x+31, y+28, z+41, 10, 9, '#e2ae6e')
        block((x+15, y-16, z+40), (19, 10, 5), PALE)


def build():
    shell()
    roof()
    dock()
