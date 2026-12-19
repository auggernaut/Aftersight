"""Arc. A six-metre autonomous coach with a continuous sunroof.

All points use centimetres in the town's Y-up coordinates. The full-width
lamp blades and coachwork share cross sections so the trim follows the flares.
"""
from math import cos, sin, pi

from model import _paint, mesh, part
from pickup import block, line, pin, surface, turned, xyz


INK = '#0a1725'
TIRE = '#1e212b'
DEEP = '#0d4e58'
JADE = '#09948d'
TIDE = '#18b6a3'
MINT = '#56dec5'
SEAFOAM = '#a3f6d6'
COPPER = '#c66738'
EMBER = '#ff8b3c'
GOLD = '#ffd591'
ICE = '#d3fafc'
RED = '#ff403a'

# Height, half beam, half length, radius along Z, half-width of the
# central screen, paint at the flanks, paint at the ends. The last
# few rows turn the windshield up over the full length of the roof.
STATIONS = [
    ( 10, 105,   287, 61, 53, TIRE, TIRE),
    ( 13, 117,   297, 66, 54, INK, INK),
    ( 16, 121,   301, 68, 55, DEEP, INK),
    ( 19, 122,   302, 68, 55, MINT, '#164956'),
    ( 21, 122,   302, 68, 55, TIDE, '#164956'),
    ( 25, 120,   301, 68, 55, '#05646f', INK),
    ( 31, 120,   302, 69, 55, DEEP, '#182534'),
    ( 41, 121,   304, 70, 55, '#097774', '#141d2c'),
    ( 62, 122,   305, 71, 55, JADE, INK),
    ( 94, 122,   303, 71, 55, TIDE, INK),
    (107, 121,   301, 71, 55, '#25bda8', INK),
    (110, 121,   300, 71, 55, SEAFOAM, INK),
    (114, 120.5, 299, 71, 55, TIDE, INK),
    (127, 120,   295, 71, 55, INK, INK),
    (151, 119,   285, 71, 55, '#142638', '#142638'),
    (171, 118,   274, 71, 55, '#193449', '#193449'),
    (187, 117,   263, 71, 55, '#25475d', '#25475d'),
    (204, 115,   249, 71, 55, '#32556b', '#32556b'),
    (210, 114,   243, 71, 55, '#446978', '#446978'),
    (215, 113,   238, 71, 55, '#243e56', '#243e56'),
    (221, 111,   231, 71, 55, INK, '#365565'),
    (224, 110,   227, 71, 55, MINT, '#2f4f67'),
    (233, 106,   214, 71, 55, TIDE, '#213853'),
    (244, 100,   195, 70, 55, JADE, '#1c2e45'),
    (253,  93,   175, 68, 55, TIDE, '#182b44'),
    (260,  86,   154, 64, 54, MINT, '#243b51'),
    (267,  77,   126, 55, 51, MINT, '#264054'),
    (271,  69,   104, 50, 47, TIDE, '#293f52'),
    (274,  61,    79, 38, 43, JADE, '#20354b'),
    (276,  51,    55, 29, 39, DEEP, '#20354b'),
    (277,  41,    37, 19, 34, '#20354b', '#20354b'),
]


def profile(y):
    for a, b in zip(STATIONS, STATIONS[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return [lo + t * (hi - lo) for lo, hi in zip(a[1:5], b[1:5])]
    raise ValueError(y)


def corner(y, k, offset=0):
    """Quarter-ellipse section between the windshield and the side."""
    w, z, r, jamb = profile(y)
    a = k * pi / 16
    return (jamb + (w - jamb + offset) * sin(a), y, z - 2 - r + (r + offset) * cos(a))


def enamel(vertices, faces, colors):
    """Blend reflections vertically while retaining crisp trim edges."""
    paint = {key: tuple(_paint(key).diffuse_color) for pair in colors for key in pair}
    data = mesh(vertices, faces, [hi for lo, hi in colors], smooth=True).data
    layer = data.color_attributes.new(name='Sky reflections', type='BYTE_COLOR', domain='CORNER')
    for poly, (lo, hi) in zip(data.polygons, colors):
        for i, index in enumerate(poly.loop_indices):
            layer.data[index].color = paint[lo if i < 2 else hi]
    data.color_attributes.active_color = layer


def coachwork():
    part('Teal fairings, smoked wraparound glass and panoramic roof')
    vertices, faces, palette = [], [], []
    for i, (y, w, z, _, _, flank, glass) in enumerate(STATIONS):
        # Cross the nose and follow the rolled corner, then reflect the
        # quarter across both axes. Share the vertices at the mirrors.
        quarter = [(0, y, z)] + [corner(y, k) for k in range(9)]
        half = quarter + [(x,y,-z) for x,y,z in reversed(quarter)]
        loop = half + [(-x,y,z) for x,y,z in reversed(half[1:-1])]
        n = len(loop)
        j = len(vertices)
        vertices.extend(xyz(*v) for v in loop)
        if not i:
            faces.append(tuple(reversed(range(n))))
            palette.append((TIRE, TIRE))
            continue
        for k in range(n):
            a = j + k
            b = j + (k + 1) % n
            faces.append((a-n, b-n, b, a))
            # The end screens start deep in the split bumpers, widen into
            # the passenger windows and taper at the roofline.
            sector = k % (n//2)
            arc = min(sector, n//2 - sector - 1)
            if arc < 3:
                palette.append((STATIONS[i-1][-1], glass))
            else:
                previous = STATIONS[i-1][-2]
                if y in (19, 110, 127, 224):
                    previous = flank
                palette.append((previous, flank))
    faces.append(tuple(range(j, j+n)))
    palette.append(('#20354b', '#20354b'))
    enamel(vertices, faces, palette)
    part('Recessed drive wheels')
    for side in (-1, 1):
        for z in (-185, 185):
            turned((side*70,38,z), side, [
                (0,38,None), (24,38,TIRE), (28,33,INK)
            ], 12)


def blades(end):
    part('Ice running lights' if end > 0 else 'Sunset brake lights')
    light = ICE if end > 0 else RED
    edge = '#68dbf0' if end > 0 else '#b71946'
    # Polished upper faces, projected lenses and deep undersides give
    # each light blade a real profile even when viewed from above.
    for y, length, thickness in ((49, 5, 2.5), (63, 6, 2.9), (78, 7, 3.4), (94, 8, 5.5)):
        rows = []
        for h, relief in ((-.78,-1.5), (-.4,3.5), (.4,3.5), (.55,2.5), (.74,-1.5)):
            level = y + h*thickness
            q = [(0, level, profile(level)[1] + relief)]
            for k in range(length + 1):
                t = k/length
                q.append(corner(level, k, relief - t**4*1.2))
            row = [(-x,y,z) for x,y,z in reversed(q[1:])] + q
            rows.append([(x,y,end*z) for x,y,z in row])
        surface(rows, [INK, light, edge, DEEP], reverse=end<0, closed=False, capped=False)
        for side in (-1,1):
            cap = [xyz(*row[-1 if side > 0 else 0]) for row in rows]
            mesh(cap, [(4,3,2,1,0) if side == end else (0,1,2,3,4)], edge)
    for side in (-1,1):
        def p(k):
            x,y,z = corner(94,k,4)
            return (side*x,y,end*z)
        line([p(k) for k in (1,2,3)], 2.5, '#ffffff' if end > 0 else '#ff7a53', 6)
        # Small amber repeaters tucked under the light blades.
        for y in (41, 69):
            x,_,z = corner(y, 7, .5)
            pin((side*x,y,end*z), (side*(x+2),y,end*z), 3, INK, 8)
            pin((side*(x+2),y,end*z), (side*(x+2.6),y,end*z), 2, EMBER, 8)
    # Central sensor well and a flush rear registration plate.
    if end > 0:
        block((0,33,302), (48,11,4), INK, 2, 1)
        for x in (-11,0,11):
            pin((x,33,303), (x,33,305), 3, '#24405b', 8)
            pin((x,33,305), (x,33,305.5), 1.8, '#75c4e5', 8)
    else:
        block((0,33,-302), (44,17,4), INK, 2, 1)
        block((0,33,-304), (38,12,2), GOLD)
        for x in (-13,-8,-2,4,8,13):
            block((x,33,-305.3), (2,7,1), DEEP)


def route(end):
    """Small amber 01 display on the glass, just above the light blades."""
    part('Line 01 destination lights')

    def panel(x, y, width, height, offset, paint):
        pts = []
        for sign, sign_y in ((-1,-1),(1,-1),(1,1),(-1,1)):
            px, py = x + sign*width/2, y + sign_y*height/2
            z = profile(py)[1] - 2*abs(px)/55 + offset
            pts.append(xyz(end*px, py, end*z))
        mesh(pts, [(0,1,2,3)], paint)

    for s in (-1,1):
        panel(21*s, 139, 42, 23, 1, '#365067')
        panel(20*s, 139, 40, 21, 1.5, '#061020')
        for i in range(3):
            panel(s*(20+i*7), 139, 3.7, 3.7, 2, EMBER)
    for x in (-12,-3,9):
        panel(x,139,2.7,14,2,GOLD)
    for y in (132.5,145.5):
        panel(-7.5,y,11,2,2.2,GOLD)
    panel(7,145,5,2.5,2.2,GOLD)
    panel(9,132.5,9,2,2.2,GOLD)


def doors(side):
    part('Paired flush sliding doors and amber boarding beacons')

    def flank(y, z, depth=1):
        return (side*(profile(y)[0]+depth),y,z)

    def strip(levels, colors, depth):
        points = [xyz(*flank(y,side*z,depth)) for y,w in levels for z in (w,-w)]
        faces = [(k,k+1,k+3,k+2) for k in range(0,len(points)-2,2)]
        enamel(points, faces, list(zip(colors, colors[1:])))

    levels = [(20,55),(23,61),(31,64),(62,64),(94,64),(114,64),(151,64),
              (187,64),(210,64),(221,62),(227,56),(229,50)]
    strip(levels, [INK]*len(levels), 1.2)
    strip([(24,53),(31,59),(51,59),(53,59),(94,59),(127,59),(151,59),
           (171,59),(187,59),(204,59),(210,59),(215,58),(220,57),(223,50)],
          [MINT,JADE,TIDE,INK,'#142636',INK,'#142638','#193449',
           '#25475d','#32556b','#446978','#243e56',INK,DEEP], 1.85)
    line([flank(y,0,2.3) for y in (25,31,62,94,114,151,187,210,220,228)], 1.7, INK, 5)
    block(flank(19,0), (4,4,125), INK, 1, 1)
    block(flank(19,0,3), (1.2,2,102), GOLD)
    for sign in (-1,1):
        line([flank(y,sign*w,1.75) for y,w in levels], 1.25, COPPER, 5)
        line([flank(y,sign*11,2.7) for y in (80,108,131)], 1.4, MINT, 5)
        for y, length, paint in ((35, 209, DEEP), (39, 212, MINT), (94, 218, SEAFOAM), (99, 218, EMBER)):
            line([flank(y,sign*z,.55) for z in (65,length)], 1.55, paint, 5)
        # Two light streaks in each of the side observation windows.
        for y, z, size in ((148,90,1.4),(175,93,.68)):
            line([flank(y+k,sign*(z+1.27*k),.6) for k in (0,20,32)], size, '#7191a2', 4)


def build():
    coachwork()
    for sign in (-1,1):
        blades(sign)
        route(sign)
        doors(sign)
