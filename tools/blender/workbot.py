"""Track-mounted field mechanic with a gripper and a powered driver."""
from math import cos, sin, pi
from model import part, box, ball, rod, tube
from courier import p, paint, shell, ring_mesh, turn, EDGE, INK, GLASS, RUBBER


def crawler(side, body, belt, trim):
    part('Left crawler' if side < 0 else 'Right crawler')
    # Sweep the tread around the end sprockets with a bevel at each shoulder.
    verts = []
    for x, radius in [(32, 21), (35, 25), (59, 25), (62, 22), (62, 18)]:
        for sign in (1, -1):
            for i in range(9):
                a = i*pi/8
                verts.append(p(side*x, 26+radius*sign*cos(a), side*sign*(45+radius*sin(a))))
    ring_mesh(verts, 18, [INK, RUBBER, INK, '#475061'])
    for z in (-45, 0, 45):
        turn(p(0, 26, z), (side, 0, 0), [(61, 16), (64, 16), (65, 12), (66, 7), (67, 4)],
             [INK, body, belt, trim], 12)
    for z in range(-42, 43, 14):
        for y in (2, 50):
            box(p(side*47, y, z), p(27, 4, 7), '#30384a')
    for sign in (-1, 1):
        for i in range(1, 6):
            a = i*pi/6
            box(p(side*47, 26+25*cos(a), sign*(45+25*sin(a))), p(27, 4, 7), '#30384a',
                rotation=(a*sign, 0, 0))


def build(coop=False):
    body, top, belt, trim, light = paint(coop)
    part('Motorized base')
    box(p(0, 33, 0), p(74, 39, 113), INK, .007, 1)
    for side in (-1, 1):
        crawler(side, body, belt, trim)
    turn(p(0, 0, 0), (0, 1, 0), [(45, 43), (56, 44), (60, 39), (66, 38)],
         [body, trim, INK], 14)

    part('Armored power pack')
    shell(p(0, 0, -4), [(64, 32, 29, 7), (76, 43, 38, 12), (91, 44, 39, 13),
          (96, 45, 40, 13), (121, 47, 41, 14), (135, 45, 39, 15), (144, 34, 30, 13)],
          [body, body, trim, belt, body, top], steps=3)
    box(p(0, 106, 37), p(59, 28, 7), INK, .003, 1)
    for i, color in enumerate((light, light, light, '#faaa55', '#546681')):
        box(p((i-2)*10, 106, 41), p(7, 14, 2), color, rotation=(0, 0, -.16))
    for i in range(2):
        box(p(0, 79+6*i, 35), p(42, 3, 3), GLASS)
    for s in (-1, 1):
        turn(p(s*20, 0, -50), (0, 1, 0), [(73, 9), (79, 14), (118, 14), (124, 10), (131, 7)],
             [INK, body, trim, INK], 8)
        tube([p(s*20, 130, -50), p(s*20, 142, -50), p(s*16, 150, -42), p(s*16, 151, -15)],
             .003, INK, 5)
    part('Swivel head with safety brow')
    rod(p(0, 140, -4), p(0, 162, -4), .021, INK, 10)
    shell(p(0, 0, 1), [(155, 37, 28, 14), (163, 48, 37, 16), (193, 49, 38, 17),
          (198, 54, 43, 15), (203, 54, 42, 15), (213, 44, 34, 17),
          (218, 29, 22, 14)], [body, body, belt, trim, belt, top], steps=3)
    shell(p(0, 179, 0), [(34, 45, 20, 16), (40, 43, 19, 16), (44, 39, 16, 14)],
          [INK, GLASS], front=True, steps=3)
    for s in (-1, 1):
        ball(p(s*16, 180, 44), p(5.2, 8.5, 1.8), light, 8, 4)
        box(p(s*28, 174, 44), p(7, 2.6, 1.5), trim)
        turn(p(0, 179, -2), (s, 0, 0), [(47, 14), (53, 14), (55, 10)], [INK, trim], 10)
    turn(p(0, 215, -7), (0, 1, 0), [(0, 11), (6, 11), (13, 8), (16, 5)],
         [INK, '#ff8434', '#ffd37b'], 10)

    for s in (-1, 1):
        part('Articulated arm ' + ('left' if s < 0 else 'right'))
        end_y = 159 if s > 0 else 91
        turn(p(0, 122, -10), (s, 0, 0), [(42, 14), (54, 19), (73, 19), (76, 13), (78, 8)],
             [INK, body, top, belt], 10)
        a, b = p(s*61, 118, -8), p(s*75, 98, 22)
        c = p(s*79, end_y, 48)
        rod(a, b, .011, EDGE, 8, caps=False)
        rod(a-p(0, 8, 3), b-p(0, 8, 3), .004, INK, 6, caps=False)
        turn(p(0, 98, 22), (s, 0, 0), [(62, 13), (84, 15), (89, 10)], [INK, trim], 10)
        rod(b, c, .011, body, 8, .014, False)
        rod(b.lerp(c, .46), b.lerp(c, .76), .0145, belt, 8, .0155)
        rod(c-p(0, 0, 4), c+p(0, 0, 8), .014, INK, 9)
    part('Opposed gripper jaws')
    for s in (-1, 1):
        tube([p(79, 159+s*5, 53), p(79, 159+s*16, 63), p(79, 159+s*15, 78),
              p(79, 159+s*9, 84)], .006, EDGE, 6)
        box(p(79, 159+s*9, 84), p(11, 7, 8), INK)
    part('Powered driver')
    turn(p(-79, 91, 0), (0, 0, 1), [(55, 11), (61, 12), (69, 8), (71, 6), (85, 4)],
         [trim, INK, EDGE, '#687488'], 8)
