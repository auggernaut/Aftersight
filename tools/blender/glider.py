"""Glider, Cedar Valley's low two-seat driverless coupe.

Body stations are in centimetres. +Z is the nose. The skirt folds up around
the wheel openings so the tires sit inside full-depth matte wheel wells.
"""
from math import cos, pi, sin, tau

from model import mesh, part
from pickup import block, line, turned, xyz

INK = '#161629'
RUBBER = '#23212e'
METAL = '#58588d'
INDIGO = '#3e3083'
SHADOW = '#5241bc'
IRIS = '#7160f5'
PERIWINKLE = '#9185ff'
LILAC = '#b8acff'
GLASS = '#171a38'
ICE = '#b6f4ff'
FROST = '#f4ffff'
RUBY = '#fa2849'

# Each cross-section records longitudinal position, half-width at shoulder,
# shoulder height, window sill inset, roof half-width and crown height.
STATIONS = [
    (-219,  66, 99,  3, 53, 103),
    (-217,  76,100,  4, 57, 104),
    (-208,  86,100,  6, 61, 106),
    (-191,  92,100,  7, 62, 109),
    (-158,  95, 99,  9, 62, 115),
    (-125,  95, 98, 11, 62, 123),
    ( -93,  93, 97, 10, 62, 131),
    ( -76,  92, 96,  8, 62, 135),
    ( -57,  91, 95,  6, 62, 139),
    ( -36,  91, 94,  5, 62, 142),
    ( -12,  91, 93,  5, 62, 143),
    (  10,  91, 92,  5, 62, 142),
    (  29,  91, 91,  5, 63, 138),
    (  46,  91, 90,  6, 63, 132),
    (  68,  91, 89,  7, 64, 122),
    (  92,  92, 88,  9, 65, 110),
    ( 107,  93, 87, 10, 65, 103),
    ( 134,  94, 85, 10, 65,  93),
    ( 156,  93, 81,  9, 64,  86),
    ( 182,  89, 74,  7, 62,  79),
    ( 204,  84, 67,  6, 60,  72),
    ( 215,  77, 64,  5, 57,  69),
    ( 219,  66, 63,  3, 54,  68),
]
AXLES = (-140, 136)


def station(z):
    for a, b in zip(STATIONS, STATIONS[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return [x + t*(y-x) for x, y in zip(a[1:], b[1:])]
    raise ValueError(z)


def skin(side, rows, paints, smooth=True):
    """Mirror a painted grid across the centre seam."""
    n = len(rows[0])
    verts = [xyz(side*x, y, z) for row in rows for x, y, z in row]
    faces, colors, corners = [], [], []
    for i, row in enumerate(paints):
        for j, color in enumerate(row):
            a = i*n + j
            face = (a, a+1, a+1+n, a+n)
            faces.append(face if side == 1 else face[::-1])
            shades = (color,)*4 if isinstance(color, str) else color
            corners.extend(shades if side == 1 else shades[::-1])
            colors.append(shades[0])
    data = mesh(verts, faces, colors, smooth).data
    # Keep the station-to-station reflections smooth on the game mesh. A
    # separate material per panel still makes the base colour easy to edit.
    if any(isinstance(c, tuple) for row in paints for c in row):
        paint = data.color_attributes.new(name='Iris', type='BYTE_COLOR', domain='CORNER')
        for v, c in zip(paint.data, corners):
            v.color_srgb = (*[x / 255 for x in bytes.fromhex(c[1:])], 1)
        data.color_attributes.active_color = paint


def upper(z):
    w, h, inset, cap, apex = station(z)
    gap = apex - h
    # Taper the window sill under the two pillars. Each roof post leans
    # away from the middle of the window when seen from the pavement.
    dz = {-76: -13, -57: -5, 68: 4, 92: 12}.get(z,0)
    return [
        (w, h, z),
        (w-1.3, h+min(2, gap*.3), z),
        (w-inset, h+min(3, gap*.4), z+dz),
        (cap+7, apex-min(9, gap*.5), z+.42*dz),
        (cap+3, apex-min(5, gap*.36), z),
        (cap, apex-min(3, gap*.29), z),
        (cap-9, apex-min(1.5, gap*.14), z),
        (0, apex, z),
    ]


def canopy(side):
    part('Glider • panoramic glass and folded deck')
    # Paint the glass in the sheet itself so that the reflection follows its
    # curvature, including the corners of the swept windshield.
    rows = [upper(z) for z, *_ in STATIONS]
    sky = {
        -76: '#283c63', -57: '#354b77', -36: '#243456', -12: '#13152e',
        10: '#161939', 29: '#222c52', 46: '#394f7f', 68: '#495e91',
        92: '#293858', 107: '#181c3d'
    }
    colors = []
    for (a, *_), (b, *_) in zip(STATIONS, STATIONS[1:]):
        side_window = -76 < b <= 92
        pane = ('#151631','#455a87','#455a87','#151631')
        colors.append([
            LILAC, PERIWINKLE,
            pane if side_window else IRIS,
            INK if side_window else PERIWINKLE,
            PERIWINKLE if side_window else IRIS,
            IRIS, PERIWINKLE
        ])
        if -76 < b <= 107:
            colors[-1][-2] = (GLASS, sky[a], sky[b], GLASS)
            colors[-1][-1] = (sky[a], sky[a], sky[b], sky[b])
        else:
            colors[-1][-1] = (PERIWINKLE, LILAC, LILAC, PERIWINKLE)
    skin(side, rows, colors)
    # Reflections break across the windscreen on one side only.
    if side > 0:
        line([(9,124,65), (23,118.7,75), (32,115.4,81)], .84, '#7a9fc3', 4)
        line([(15,118.2,76), (24,114.5,83)], .44, '#acccdc', 4)
    # A swept A pillar carries a dark silicone seal. The rear pillar and
    # boot lid are a single, uninterrupted wedge of painted metal.
    def p(i, z, dx=0, dy=0):
        x, y, q = upper(z)[i]
        return (side*(x + dx), y + dy, q)
    for i, r, paint in [(2, 1.2, INK), (4, 1, LILAC)]:
        line([p(i,z,.35,.16) for z,*_ in STATIONS if -76 <= z <= 92], r, paint, 5)
    for z in (-76, 92):
        line([p(i,z,.45,.2) for i in (2,3,4)], 1.2, INK, 5)
    for z in (-76, 107):
        line([p(i,z,0,.1) for i in (5,6,7)], .85, INK, 5)
    for lo, hi in [(-217,-76), (107,215)]:
        line([p(5,z,0,.2) for z,*_ in STATIONS if lo<=z<=hi], .65, SHADOW, 4)


def sill(z):
    return 15 + max(0, abs(z)-168)*.155


def arch_points(axle):
    # Cut down to a flat skirt at the two ends of the semicircle.
    return ([(axle-42, sill(axle-42))] +
            [(axle-40*cos(pi*i/16), 36+40*sin(pi*i/16)) for i in range(17)] +
            [(axle+42, sill(axle+42))])


def sidewall(side):
    part('Continuous wheel wells and sill')
    base = [(z, sill(z)) for z,*_ in STATIONS if all(abs(z-a)>42 for a in AXLES)]
    for axle in AXLES:
        base.extend(arch_points(axle))
    rows = []
    for z, foot in sorted(base):
        w,h,*_ = station(z)
        # Fade the rocker undercut into the wheel flares.
        lift = max(0, min(1, (foot-sill(z))/18))
        curve = min(1, (h-foot)/35)
        rows.append([
            (min(65,w-8), foot, z),
            (w-6+6*lift, foot, z),
            (w-2+3*lift, foot+4*curve, z),
            (w-2+3*lift, foot+7*curve, z),
            (w-6+6*lift, foot+10*curve, z),
            (w-3+3*lift, foot+(h-foot)*(.52-.0006*z), z),
            (w, h, z)
        ])
    colors = []
    finish = ('#594acc', '#9688ff', '#9688ff', '#594acc')
    sill_reflection = ('#382577', '#7666f8', '#7666f8', '#382577')
    for a, b in zip(rows, rows[1:]):
        raised = (a[0][1]+b[0][1])*.5 > 30
        colors.append([INK, INK, INDIGO if raised else SHADOW,
                       PERIWINKLE if raised else INDIGO, IRIS if raised else sill_reflection, finish])
    skin(side, rows, colors)
    # Return from the edge of each arch down to the flat battery tray.
    for axle in AXLES:
        wall = [xyz(side*65,foot,z) for z,foot in arch_points(axle)]
        face = tuple(range(len(wall)))
        mesh(wall, [face if side > 0 else face[::-1]], INK)
    floor = [[(0,sill(z),z), (min(65,station(z)[0]-8),sill(z),z)]
             for z in (-219,-217,-168,168,215,219)]
    skin(side, floor, [[INK]]*(len(floor)-1), False)
    part('Flush butterfly doors and camera insets')
    for z in (-76, 79):
        w,h,*_ = station(z)
        def p(dx, y):
            return (side*(w+dx),y,z)
        line([p(0, h), p(-2.5, 60 if z < 0 else 50), p(-5.5, 26), p(-2,22)], .67, INDIGO, 4)
    line([(side*(station(z)[0]-1.6), 22, z) for z in (-76,0,79)], .65, PERIWINKLE, 4)
    line([(side*91,84,-65),(side*91,83,-47)], 1.3, INK, 5)
    line([(side*92,84,-64),(side*92,83,-48)], .65, LILAC, 4)
    line([(side*90.5,83,81),(side*92,86,91),(side*92.5,87,96)], 1.8, INK, 5)
    line([(side*92.4,84,85),(side*93.5,86,91)], .72, ICE, 4)


def wheels(side):
    part('Induction rims with dished aero covers')
    for z in AXLES:
        turned((side*66,36,z), side, [
            (0,32,None), (4,36,RUBBER), (21,36,RUBBER),
            (25,33,INK), (26,28,RUBBER),
            (25,27,INK), (26,25,LILAC), (27,24,PERIWINKLE),
            (28,16,IRIS), (28,5,IRIS), (28.5,4,METAL),
            (29,2.25,ICE)
        ], 24)
        # Thin, handed inlet cuts around the compressed outer turbine ring.
        for j in range(9):
            def slot(r, t):
                a = (j+t)*tau/9
                return xyz(side*(96.3-r/8), 36+r*cos(a), z+side*r*sin(a))
            mesh([slot(24,.02), slot(24,.62), slot(22.2,.6), slot(20.7,.3)],
                 [(0,1,2,3)], SHADOW)


def endcap(sign):
    nose = sign == 1
    z = sign * 219
    w,h,*_ = station(z)
    part('Blade lights and air curtains' if nose else 'Brake strip and diffuser')
    for s in (-1, 1):
        rows = [
            [(0,sill(z),z), (w-6,sill(z),z)],
            [(0,sill(z)+4,z), (w-2,sill(z)+4,z)],
            [(0,sill(z)+7,z), (w-2,sill(z)+7,z)],
            [(0,sill(z)+14,z), (w-6,sill(z)+10,z)],
            [(0,h*.68,z), (w-3,sill(z)+(h-sill(z))*(.52-.0006*z),z)],
            [(0,h,z), (w,h,z)]
        ]
        bumper = [[INK], [INK], [INDIGO], [SHADOW], [(SHADOW, SHADOW, PERIWINKLE, PERIWINKLE)]]
        # Reverse the loft direction at the tail to keep outward normals.
        if not nose:
            bumper[-1][0] = bumper[-1][0][::-1]
        skin(s, rows if nose else rows[::-1], bumper if nose else bumper[::-1], False)
        # Cap the roof edge, matching every bevel station.
        pts = upper(z)
        verts = [xyz(s*x,y,q) for x,y,q in pts]+[xyz(0,h,z)]
        order = tuple(range(len(verts)))
        mesh(verts, [order if s*sign > 0 else order[::-1]], PERIWINKLE)
        path = [(0,61,219), (63,61,219), (75,62,216), (82,65,207)] if nose else [
            (0,93,219), (64,93,219), (76,93,217), (85,92,208)]
        def rail(delta, r, paint, lift=0):
            line([(s*(x+delta*max(0,x-63)/25), y+lift, sign*(d+delta))
                  for x,y,d in path], r, paint, 6)
        rail(0, 4.2, INK)
        rail(3.4, 1.65, ICE if nose else RUBY)
        rail(4.8, .7, FROST if nose else '#ff7b5b', .5)
        if nose:
            block((s*58,61,223), (18,4,2), FROST)
            line([(s*44,34,220),(s*57,35,220),(s*64,38,220),
                  (s*76,50,214)], 2.3, INK)
        else:
            line([(s*40,40,-220),(s*58,44,-220),(s*70,50,-218)], 1.4, RUBY)
            for k in (20, 35, 49):
                block((s*k,25,-209), (2,8,24), INK)
    if nose:
        block((0,32,219),(92,6,4),INK)
        block((0,34,221),(84,1.2,1),METAL)
    else:
        block((0,56,-219),(43,17,4),INDIGO,1,1)
        block((0,36,-219),(100,9,3),INK)
        block((0,56,-221),(36,12,2),INK)
        for k in (-13,-10,-4,0,4,10,13):
            block((k,56,-222),(1.8,6,1),LILAC)


def build():
    for side in (-1, 1):
        sidewall(side)
        canopy(side)
        wheels(side)
        endcap(side)
