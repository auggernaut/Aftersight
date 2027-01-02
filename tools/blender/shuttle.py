"""Cedar Loop No. 1. A low-floor electric tram on rubber tires.

All dimensions are in thousandths of one tile. The green and honey livery,
river badge and route boards appear on both ends of the shuttle.
"""
from math import sin, cos, pi, tau

from model import mesh, part
from pickup import block, line, pin, shell, surface, turned, xyz

JADE = '#137761'
MINT = '#3eb396'
PINE = '#0d5047'
INK = '#123037'
TIRE = '#20232c'
IVORY = '#ffeecb'
CREAM = '#efd8a9'
PALE = '#fff9e4'
BRASS = '#dca958'
HONEY = '#ffb739'
ORANGE = '#ed6b2b'
LEMON = '#fff39e'
GLASS = '#285066'


def chassis():
    part('Low deck and jade wheel arches')
    shell([(30,78,-225,225,25,None), (40,87,-237,237,31,INK),
           (52,91,-240,240,32,PINE), (81,92,-241,241,33,JADE),
           (91,92,-241,241,33,JADE)])
    for s in (-1,1):
        block((s*96,63,0),(17,53,219),JADE,5,1)
        block((s*103,38,0),(14,7,193),PINE,3,1)
        block((s*109,38,0),(3,3,191),BRASS)
        for axle in (-162,162):
            turned((s*79,41,axle),s,[
                (0,36,None),(4,41,TIRE),(22,41,'#2b2933'),(27,37,TIRE),
                (28,28,TIRE),(28,24,IVORY),(27,22,BRASS),(28,18,JADE),
                (31,12,MINT),(32,9,IVORY),(33,5,ORANGE)
            ],16)
            arch = [(89,57,None),(106,57,JADE),(111,54,MINT),
                    (112,48,JADE),(111,46,BRASS),(87,46,INK)]
            rows = [[(s*x,41+r*sin(i*pi/12),axle+r*cos(i*pi/12))
                     for i in range(13)] for x,r,_ in arch]
            surface(rows,[a[2] for a in arch[1:]],reverse=s>0,closed=False,capped=False)


def carbody():
    part('Enamel body and amber belt')
    shell([
        (80,94,-239,239,30,None),(88,102,-242,242,30,PINE),
        (99,104,-242,242,31,JADE),(104,105,-242,242,31,MINT),
        (106,105,-242,242,31,IVORY),(114,105,-242,242,31,ORANGE),
        (117,105,-242,242,31,HONEY),(125,105,-242,242,31,IVORY),
        (128,105,-242,242,31,BRASS),(133,105,-242,242,32,INK),
        (155,105,-240,240,32,GLASS),(176,105,-238,238,32,'#39677e'),
        (190,105,-237,237,32,'#5086a0'),(204,105,-236,236,32,'#729cb0'),
        (213,105,-235,235,32,'#678893'),(217,105,-235,235,32,INK)
    ],4)
    part('Observation bays and folding vestibule')
    for s in (-1,1):
        def p(x,y,z):
            return (s*x,y,z)
        for k in (-1,1):
            for z in [65,137,202]:
                block(p(105,171,z*k),(6,91,8),IVORY)
                block(p(108,171,z*k),(2,89,2),BRASS)
            for z in (96,165):
                line([p(106,169,k*(z-13)),p(106,189,k*(z+13)),
                      p(106,197,k*(z+19))],1.55,'#a9c6ce',4)
                line([p(106,180,k*(z-14)),p(106,198,k*(z+8))],.65,'#e4d7b2',4)
            block(p(106,171,134*k),(3,4,140),INK)
            block(p(106,207,134*k),(3,3,139),HONEY)
            # Decorative raised ribs flanking the double doors.
            for y in (56,66,76):
                block(p(105,y,90*k),(3,2.4,32),MINT)
        block(p(105,126,0),(5,179,121),INK)
        block(p(105,36,0),(13,6,128),BRASS,2,1)
        # Flush door glazing and painted panels. Leave the frame and the
        # handrails solid so they retain their relief at oblique angles.
        def pane(x,y,z,h,w,color):
            verts = [xyz(*p(x,y+dh*h/2,z+dw*w/2))
                     for dh,dw in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            mesh(verts,[(0,1,2,3) if s>0 else (3,2,1,0)],color)
        for k in (-1,1):
            z=k*29
            block(p(107,128,z),(4,164,55),IVORY)
            pane(109.3,136,z,134,43,PINE)
            pane(109.7,113,z,81,36,GLASS)
            pane(109.7,174,z,41,36,'#497c92')
            pane(109.7,197,z,6,36,'#7ba7b1')
            pane(110,142,z,4,39,BRASS)
            pin(p(111,96,k*15),p(111,138,k*15),1.6,HONEY,5)
            pane(109.3,55,z,10,43,ORANGE)


def crest(end):
    # A cedar rising from two bends in the river, set in raised enamel.
    def panel(points, depth, color):
        area = sum(a*d-b*c for (a,b),(c,d) in zip(points,points[1:]+points[:1]))
        if area < 0:
            points = points[::-1]
        mesh([xyz(end*x,88+y,end*depth) for x,y in points],[tuple(range(len(points)))],color)
    for depth,r,color in [(244,23,BRASS),(245,20,IVORY),(246,17,JADE)]:
        panel([(r*cos(j*tau/16),r*sin(j*tau/16)) for j in range(16)],depth,color)
    panel([(-12,-3),(-6,3),(-9,3),(-4,8),(-6,8),(0,15),(6,8),(4,8),
           (9,3),(6,3),(12,-3)],247,IVORY)
    panel([(-13,-5),(11,-5),(-2,-11),(8,-11),(3,-15),(-10,-12),
           (1,-8),(-11,-8)],247,HONEY)
    for x in (-1,1):
        for i in range(3):
            w = 27 - i*4
            block((x*(19+w/2),94-i*6,end*243),(w,3,2),IVORY)


def destination(end):
    # Ivory LED segments on a dark route board, readable from either end.
    block((0,232,end*238),(114,29,10),PINE,4,1)
    block((0,232,end*243),(105,24,3),BRASS,1,1)
    block((0,232,end*245),(102,21,2),INK)
    def pixel(x,y,w,h,color=LEMON):
        verts = [xyz(end*(x+dx*w/2),232+y+dy*h/2,end*246.6)
                 for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        mesh(verts,[(0,1,2,3)],color)
    for x in (-14,-3,10):
        pixel(x,0,2.7,15)
    for y in (-7,7):
        pixel(-8.5,y,13,2.4)
    pixel(8,6,6,2.4)
    pixel(10,-7,10,2.4)
    for side in (-1,1):
        for z in (24,33,42):
            pixel(side*z,0,4,4,HONEY)


def fascia():
    part('Twin destination boards and Cedar Loop badges')
    for end in (-1,1):
        forward = 'front' if end>0 else 'rear'
        block((0,80,end*237),(166,42,10),JADE,5,1)
        block((0,46,end*240),(180,15,14),PINE,5,1)
        block((0,51,end*247),(161,3,3),BRASS)
        for s in (-1,1):
            turned((s*70,92,end*236),forward,[
                (0,16,None),(6,16,INK),(9,14,BRASS),(10,12,IVORY),
                (11,11,INK),(13,9,HONEY if end>0 else '#fc382d'),
                (14,6,PALE if end>0 else '#ff6856')
            ],12)
            pin((s*68,66,end*241),(s*68,66,end*246),4,ORANGE,8)
            # Broad panoramic screen, slender upright wipers and glints.
            line([(s*14,132,end*243),(s*19,144,end*242),(s*48,151,end*242)],1.4,INK,5)
            line([(s*20,170,end*240),(s*58,197,end*238)],1,'#b2d3d7',4)
            pin((s*77,128,end*242),(s*77,217,end*235),3.8,IVORY)
        crest(end)
        destination(end)


def roof():
    part('Clerestory roof, longitudinal ribs and scanner pods')
    shell([
        (216,105,-236,236,33,None),(220,107,-238,238,34,BRASS),
        (224,108,-240,240,35,IVORY),(228,107,-238,238,34,PALE),
        (232,104,-234,234,34,JADE),(245,101,-230,230,37,JADE),
        (249,99,-228,228,37,HONEY),(253,96,-225,225,37,IVORY),
        (262,85,-214,214,34,IVORY),(268,66,-200,200,31,PALE),
        (270,46,-186,186,28,IVORY)
    ],4)
    shell([(266,51,-156,156,14,None),(273,48,-156,156,15,PINE),
           (278,45,-152,152,13,MINT),(280,39,-149,149,12,INK),
           (281,35,-145,145,9,GLASS)],2)
    for x in (-60,60):
        block((x,268,0),(4,4,337),CREAM)
    for z in (-107,-65,-23,23,65,107):
        block((0,281,z),(80,4,4),IVORY)
    for end in (-1,1):
        z = end*179
        for y,h,r,color in [(270,6,14,BRASS),(276,5,12,INK),(281,4,13,MINT),
                            (285,4,13,INK),(289,3,12,IVORY)]:
            pin((0,y,z),(0,y+h,z),r,color,10)
        for s in (-1,1):
            for i in range(3):
                block((s*105,239,end*(28+i*15)),(3,5,10),HONEY)


def build():
    chassis()
    carbody()
    fascia()
    roof()
