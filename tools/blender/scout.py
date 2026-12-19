"""Compact survey aircraft with ducted fans and a suspended camera."""
from math import sin, cos, tau
from model import part, rod, box, ball, mesh, tube
from courier import INK, EDGE, GLASS, p, paint, shell, turn


def fan(s, t, body, crown, belt, trim, light):
    # The intake lip curves into the duct. A bright rim stays legible
    # from above while the lower band is visible from the street.
    center = p(s*84, 8, t*84)
    part(('Port' if s < 0 else 'Starboard') + (' forward' if t > 0 else ' aft') + ' impeller')
    turn(center, (0, 1, 0),
         [(-11, 37), (-10, 42), (-6, 45), (4, 46), (9, 43), (10, 36), (6, 34), (-7, 35)],
         [INK, trim, body, belt, crown, EDGE, INK, INK], 20, True)
    turn(center, (0, 1, 0), [(-17, 8), (-10, 13), (7, 10), (12, 8), (15, 4)],
         [INK, body, belt, trim], 10)
    # Sweep the tips of the blades in opposite directions on alternate motors.
    for i in range(3):
        angle = tau*i/3 + s*.32 + t
        u = p(cos(angle), 0, sin(angle))
        v = p(-sin(angle), 0, cos(angle))
        # Chord increases toward the tip. The tilted section catches highlights.
        blade = [center + u*r + v*(a+offset*s*t) + p(0, 3+h-a*.24*s*t, 0)
                 for h in (-1.3, 1.3)
                 for r, a, offset in ((7, -3, 0), (7, 3, 0), (31, 6, 5), (31, -6, 5))]
        mesh(blade, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
                     (2, 3, 7, 6), (3, 0, 4, 7)], [INK, '#536179', INK, INK, trim, INK])
        rod(center - p(0, 9, 0), center + u*37 - p(0, 6, 0), .002, INK, 5, caps=False)
    # Two converging spars attach the impeller to the fuselage.
    rod(p(s*27, -4, t*24), p(s*60, 7, t*54), .009, INK, 7, .006, False)
    rod(p(s*13, 6, t*37), p(s*55, 12, t*59), .005, belt, 7, .003, False)
    rod(p(s*36, 3, t*33), p(s*51, 8, t*46), .006, crown, 7, .005, False)
    ball(center + p(s*43, 0, 0), p(4, 4, 8), light if t > 0 else '#ff594e', 6, 3)


def build(coop=False):
    body, top, belt, trim, light = paint(coop)
    for s in (-1, 1):
        for t in (-1, 1):
            fan(s, t, body, top, belt, trim, light)

    part('Composite belly and fairing')
    shell(p(0, 0, 0), [(-21, 20, 32, 12), (-14, 32, 46, 16), (-9, 36, 53, 21),
          (-4, 37, 55, 22), (5, 38, 56, 23), (13, 37, 54, 23), (20, 30, 44, 22),
          (24, 21, 35, 16)], [INK, body, trim, belt, body, body, top])
    part('Transponder')
    turn(p(0, 22, -13), (0, 1, 0), [(0, 15), (7, 13), (10, 10)], [INK, trim], 12)
    ball(p(0, 31, -13), p(9, 5, 9), light, 8, 4)
    for z in (10, 17, 24):
        box(p(0, 24, z), p(26, 1.5, 3.3), INK)

    part('Optical gimbal')
    rod(p(-23, -16, 40), p(23, -16, 40), .011, EDGE, 8)
    ball(p(0, -18, 41), p(19, 20, 20), INK, 10, 5)
    turn(p(0, -18, 40), (0, 0, 1),
         [(9, 16), (17, 17), (21, 16), (22, 13), (23, 12)],
         [body, trim, EDGE, GLASS], 14)
    ball(p(0, -18, 61), p(10, 10, 5), '#117eae', 10, 4)
    ball(p(-3, -15, 65), p(3.5, 3.5, 1.4), '#e4ffff', 6, 3)
    for s in (-1, 1):
        ball(p(s*13, 6, 55), p(6, 3, 2), light, 6, 3)
        box(p(s*11, 1, -56), p(14, 4, 2), '#ff594e')

    part('Landing rails')
    for s in (-1, 1):
        for z in (-29, 23):
            rod(p(s*19, -14, z), p(s*33, -39, z), .0037, INK, 6, .0027, False)
        tube([p(s*33, -33, -45), p(s*33, -40, -36), p(s*33, -40, 34), p(s*33, -33, 45)],
             .003, body, 6)
