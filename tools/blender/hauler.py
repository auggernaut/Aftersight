"""Meridian autonomous freight tractor and modular cargo pod.

The original Orchard and Meridian liveries share an electric six-wheel tram
chassis and a standard pod coupling. Distances below are thousandths of a
tile, in the same drawing coordinates as the Orchard pickup.
"""
from math import cos, sin, tau, pi
from model import part, mesh
from pickup import block, line, pin, shell, surface, turned, xyz

TIRE = '#1d1c27'
STEEL = '#606b83'
EDGE = '#a8bccc'
DARK = '#111a2a'
TINT = '#1b2c45'
BLUE = '#426788'
WHITE = '#f4fbff'
RED = '#fb4246'

# Base enamel, highlight, shadow, stripe, deep stripe, accent and luminous trim.
MERIDIAN = ('#363e59', '#566483', '#272d42', '#9050e7', '#6338ad', '#c6a8ff', '#9cfcff')
ORCHARD = ('#f4ead3', '#fffae8', '#288572', '#139977', '#0e6358', '#ff943b', '#ffe799')


def gear(paint, coop):
    """Powered axles, alloy wheel discs and regenerative battery packs."""
    body, top, shade, stripe, deep, accent, glow = paint
    part('Six wheel drive and protective skids')
    block((0, 54, -1), (146, 48, 453), DARK, 9, 1)
    block((0, 73, -13), (181, 28, 409), STEEL)
    for axle in (-181, -82, 153):
        pin((-85, 40, axle), (85, 40, axle), 11, DARK)
        for s in (-1, 1):
            turned((s*75, 40, axle), s, [
                (0, 40, None), (26, 40, '#32323e'),
                (30, 37, TIRE), (31, 27, '#212332'),
                (29, 23, DARK), (31, 20, stripe), (32, 18, glow),
                (34, 9, body if coop else STEEL), (35, 5, accent),
            ], 16)
            # Rolled arch lips carry a thin line of reflected light.
            profile = [(80, 49, None), (109, 49, shade), (115, 46, top),
                       (116, 42.5, body), (91, 42.5, DARK)]
            rows = [[(s*x, 40+r*sin(i*pi/9), axle+r*cos(i*pi/9))
                     for i in range(10)] for x, r, _ in profile]
            surface(rows, [a[2] for a in profile[1:]], reverse=s > 0,
                    closed=False, capped=False)

    part('Battery cassettes and service sockets')
    for s in (-1, 1):
        block((s*90, 58, 38), (32, 52, 136), shade, 7, 1)
        block((s*106, 56, 37), (3, 30, 115), DARK)
        block((s*108, 56, 37), (2, 21, 109), deep)
        block((s*109, 37, 37), (3, 3, 120), EDGE)
        for j in range(9):
            z = 83 - j*11
            mesh([xyz(s*110, 56+y, z+w*s) for y,w in
                  [(-7,-3), (7,-3), (7,3), (-7,3)]],
                 [(0,1,2,3)], glow if j < 6 else stripe)
        for z in (-231, 203):
            block((s*94, 60, z), (31, 51, 22), shade)


def side_mark(s, coop, paint):
    """A harvest sunrise for the co-op and a faceted prism for Meridian."""
    body, top, shade, stripe, deep, accent, glow = paint

    def face(depth, points, color):
        if s:
            verts = [xyz((110.3 + .44*depth)*s, 184+y, -86+z) for z,y in points]
        else:
            verts = [xyz(-z*.61, 170+y*.61, -248.4-.25*depth) for z,y in points]
        area = sum(x*b-y*a for (x,y), (a,b) in zip(points, points[1:]+points[:1]))
        if (s and area*s > 0) or (not s and area < 0):
            verts.reverse()
        mesh(verts, [tuple(range(len(verts)))], color)

    if coop:
        # Overlapping layers of rolling fields meet at the foot of the sun.
        face(0, [(37*cos(i*tau/20), 6+37*sin(i*tau/20)) for i in range(20)], accent)
        face(1, [(26*cos(i*tau/20), 6+26*sin(i*tau/20)) for i in range(20)], '#ffd16d')
        face(2, [(-127,-17),(-89,-8),(-55,8),(-23,11),(23,-5),(67,4),
                 (96,5),(122,0),(122,-39),(-127,-39)], deep)
        face(3, [(-127,-27),(-72,-11),(-36,-6),(10,-20),(47,-6),
                 (90,-4),(122,-12),(122,-43),(-127,-43)], '#4bc090')
        face(4, [(-127,-31),(-84,-21),(-54,-19),(7,-31),(55,-18),
                 (90,-19),(122,-24),(122,-47),(-127,-47)], stripe)
        face(5, [(-58,-44),(-12,-33),(7,-24),(-2,-16),(-9,-15),
                 (0,-11),(37,-9),(13,-13),(7,-16),(20,-24),
                 (9,-35),(-3,-44)], top)
        for i in range(7):
            a = pi*(.12+i*.13)
            v, w = cos(a), sin(a)
            face(2, [(v*44+w*2,6+w*44-v*2), (v*61,6+w*61),
                     (v*44-w*2,6+w*44+v*2)], accent)
    else:
        # Three folded blades and a suspended, pale center. The leading
        # tips point in the direction of travel on either side.
        face(0, [(-127,-49),(-127,-2),(-52,19),(-22,-49)], deep)
        face(0, [(8,-49),(65,2),(123,24),(123,-49)], stripe)
        face(1, [(-127,-49),(-127,-31),(-36,-6),(-7,-49)], stripe)
        face(1, [(-105,3),(-118,4),(-60,30),(-49,29)], accent)
        face(1, [(64,12),(100,27),(112,27),(79,12)], glow)
        face(2, [(-58,0),(-20,52),(57,14),(16,-48)], DARK)
        face(3, [(-47,1),(-17,44),(44,14),(-9,20)], accent)
        face(3, [(-47,1),(-12,13),(9,-36)], stripe)
        face(3, [(14,-36),(-4,12),(45,8)], '#b88bff')
        face(4, [(-4,12),(45,8),(28,3)], glow)
        face(4, [(-47,1),(-17,44),(-9,20)], WHITE)
        for z in (-101,-91,-81):
            face(3, [(z,-30),(z+4,-30),(z+11,-19),(z+7,-19)], glow)


def pod(paint, coop):
    body, top, shade, stripe, deep, accent, glow = paint
    part('Quick release pod and corner castings')
    block((0, 148, 59), (166, 138, 39), DARK, 8, 1)
    for z in (54, 61, 68):
        block((0, 156, z), (180, 139, 4), STEEL, 1.5, 1)
    shell([
        (80, 99,-235,46,13,None), (89,110,-244,53,17,shade),
        (101,110,-244,53,17,body), (106,110,-244,53,17,accent),
        (113,110,-244,53,17,deep), (138,110,-244,53,17,stripe),
        (140,110,-244,53,17,accent), (244,110,-244,53,17,body),
        (249,110,-244,53,17,shade), (255,110,-244,53,17,top),
        (263,106,-240,49,17,body), (270,97,-236,45,16,top),
        (273,81,-229,39,15,body),
    ], steps=3 if coop else 2)
    part('Hand cut side enamel')
    for s in (-1, 1):
        side_mark(s, coop, paint)
        for z in (-219, 31):
            block((s*111, 184, z), (3, 121, 6), shade)
            block((s*113, 189, z), (2, 103, 2), top)
            for y in (115, 241):
                block((s*111, y, z), (7, 12, 16), deep)
                block((s*115, y, z), (2, 5, 9), accent if coop else glow)
        for z in (-178, -158, -138):
            block((s*111, 233, z), (2, 4, 15), shade)
        for z in (-132, -24):
            block((s*110, 95, z), (4, 7, 23), DARK)
            block((s*113, 95, z), (2, 4, 18), '#ffb643')

    part('Roof energy collector')
    block((0, 273, -95), (147, 6, 229), shade, 2, 1)
    if coop:
        # Two banks of solar cells with metallic busbars.
        for s in (-1, 1):
            block((s*36, 276, -95), (66, 3, 219), TINT)
            for i in range(9):
                mesh([xyz(s*36+x, 278, -192+i*24+z) for x,z in
                      [(-31,-11), (-31,11), (31,11), (31,-11)]],
                     [(0,1,2,3)], BLUE if i%3 else '#386386')
            block((s*36, 279, -95), (1.5, 1, 218), EDGE)
    else:
        # The deck carries five flush radiators edged in violet.
        for i in range(5):
            z = -177+i*41
            block((0, 276, z), (136, 5, 32), DARK)
            block((0, 279, z+6), (109, 2, 4), stripe)
            block((0, 278.6, z-6), (109, 1, 2), STEEL)

    part('Loading shutter and bumper')
    block((0, 165,-244), (173,157,6), DARK, 2, 1)
    for i in range(8):
        block((0,100+i*18,-247), (160,16.5,2), shade if i == 0 else body)
        mesh([xyz(x,107+i*18+y,-248.2) for x,y in
              [(78,-1),(-78,-1),(-78,1),(78,1)]], [(0,1,2,3)], top)
    side_mark(None, coop, paint)
    block((0, 60,-234), (209,49,23), shade, 6, 1)
    block((0, 46,-245), (194,6,7), STEEL)
    block((0, 66,-246), (38,14,4), DARK)
    block((0, 66,-248), (32,9,2), accent)
    for s in (-1,1):
        block((s*89, 175,-245), (10,122,5), deep)
        block((s*89, 201,-248), (4,59,2), RED)
        block((s*78, 100,-248), (30,10,4), RED)
        block((s*59, 110,-248), (16,3,3), WHITE)
        block((s*54, 73,-246), (10,20,7), EDGE)
        for j in range(3):
            block((s*(11+12*j), 225,-249), (7,6,2), stripe)


def cockpit(paint, coop):
    body, top, shade, stripe, deep, accent, glow = paint
    part('Autonomous drive module')
    # The visor tapers back into a sensor turret. The dark belt hides the
    # camera array. The pod is removable at the ribbed bellows behind it.
    r = 47 if coop else 32
    shell([
        (37, 91,190,231,13,None), (46,102,189,244,21,DARK),
        (55,106,176,247,24,STEEL), (75,107,65,247,26,shade),
        (86,111,65,247,27,body), (91,111,65,246,27,top),
        (108,111,65,246,27,DARK), (112,111,65,246,27,glow),
        (125,111,65,243,28,stripe), (133,111,65,239,28,deep),
        (148,110,65,236,r,body), (153,110,65,235,r,accent),
        (160,108,65,232,r,DARK), (183,106,65,224,r,TINT),
        (198,104,65,215,r,BLUE), (201,103,65,213,r,'#7099b1'),
        (222,100,65,197,r,'#375276'), (226,100,65,194,r,DARK),
        (231,103,62,198,r,stripe), (234,102,63,198,r,top),
        (242,93,67,191,r,body), (247,79,72,184,36,top),
    ], steps=3)
    part('Cyclops radar and parking optics')
    for s in (-1,1):
        block((s*78,100,245), (39,14,8), DARK, 3, 1)
        block((s*78,100,249), (34,7,2), WHITE)
        block((s*62,95,249), (3,6,2), glow)
        block((s*78,71,245), (29,4,5), accent)
        for i in range(4):
            block((s*(24+8*i),99,247), (4,5,2), glow if i == 0 else stripe)
        line([(s*106,169,190), (s*103,199,177), (s*97,223,162)], 2, DARK)
        turned((s*106, 181, 123), s, [
            (0,13,None),(3,13,shade),(6,10,accent),(8,8,DARK),(9,3,glow)
        ], 10)
        block((s*110,127,157), (4,4,68), glow)
    turned((0,99,243), 'front', [(0,13,None),(4,13,DARK),(6,9,STEEL),(7,5,glow)], 12)
    for i in range(3):
        block((0,58+7*i,248), (102-i*9,3,2), DARK)

    part('Lidar array')
    profile = [(245,43,None), (252,43,DARK), (257,37,accent),
               (265,34,TINT), (269,34,glow), (274,35,DARK),
               (278,32,top), (279,23,top), (280,23,stripe)]
    rows = [[(r*cos(i*tau/16), y, 130-r*sin(i*tau/16))
             for i in range(16)] for y,r,_ in profile]
    surface(rows,[p[2] for p in profile[1:]])


def build(coop=False):
    paint = ORCHARD if coop else MERIDIAN
    gear(paint, coop)
    pod(paint, coop)
    cockpit(paint, coop)
