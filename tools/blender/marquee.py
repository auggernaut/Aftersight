"""Porcelain and chased brass diner marquee with hand-bent neon tubing."""
from math import pi, cos, sin
from model import part, box, tube, ball, rod


def bezel(width, height, radius, z):
    pts = []
    for i,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for j in range(5):
            a = (i+j/4)*pi/2
            pts.append(((width*.5-radius)*sx+radius*cos(a),
                        (height*.5-radius)*sy+radius*sin(a),z))
    return pts


def build():
    part('Fluted mounting wings')
    for s in (-1,1):
        for i in range(-1,2):
            box((s*.255,i*.016,.014),(.092-.032*abs(i),.009,.017),'#c88043',.004)
            rod((s*.246,i*.016,.023),(s*(.296-.016*abs(i)),i*.016,.023),
                .0013,'#ffe8a2',6)
    part('Maroon porcelain and brass frame')
    box((0,0,.019),(.5,.108,.038),'#601922',.016,4)
    box((0,0,.037),(.479,.089,.008),'#912323',.004,2)
    tube(bezel(.486,.094,.013,.038),.0045,'#e8a14a',6,True)
    tube(bezel(.467,.079,.012,.042),.0016,'#ffde89',5,True)
    for s in (-1,1):
        for i in range(3):
            x = [.161,.184,.207][i] * s
            ball((x,0,.042),.009 if i==1 else .0063,'#da6a2e',8,4)
            ball((x,0,.046),.006 if i==1 else .004,'#fff6b9',8,4)
    part('Cream neon with amber channels')
    letters = [
        [[(-16,-26),(-16,26),(-5,26),(6,24),(13,18),(17,9),(17,-9),(13,-18),
          (6,-24),(-5,-26),(-16,-26)]],
        [[(0,-26),(0,26)],[(-10,26),(10,26)],[(-10,-26),(10,-26)]],
        [[(-16,-26),(-16,26),(16,-26),(16,26)]],
        [[(15,-26),(-15,-26),(-15,26),(15,26)],[(-15,1),(8,1)]],
        [[(-16,-26),(-16,26),(5,26),(12,23),(16,17),(16,10),(13,4),(6,0),
          (-15,0)],[(0,0),(17,-26)]],
    ]
    for i, paths in enumerate(letters):
        for stroke in paths:
            loop = stroke[0] == stroke[-1]
            for z, r, paint in ((.044,.0057,'#d55b28'),(.048,.0034,'#fff8bd')):
                points = [((i-2)*.057+x*.001, y*.001,z) for x,y in stroke]
                tube(points[:-1] if loop else points,r,paint,6,loop)
                if not loop:
                    for pos in (points[0],points[-1]):
                        ball(pos,r,paint,6,3)
