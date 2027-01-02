"""Pebble. A compact driverless coupe with a smoked glass canopy.

Section coordinates are thousandths of a tile, with the lamps facing +Z.
"""
from math import sin, cos, pi, tau

from model import mesh, part
from pickup import block, line, pin, shell, surface, turned, xyz


CARBON = '#242531'
TIRE = '#191a26'
BODY = '#43425f'
PEARL = '#625e87'
INK = '#15182b'
PLUM = '#4c32a3'
IRIS = '#7950f4'
LILAC = '#b195ff'
ICE = '#9aedff'
FROST = '#edfeff'
GOLD = '#f6d7a2'
COPPER = '#ae8260'
RUBY = '#ff334b'


def running_gear():
    part('Four hub motors and air curtains')
    shell([(24,61,-151,151,31,None), (30,70,-163,163,31,TIRE),
           (47,75,-169,169,30,CARBON), (65,75,-171,171,29,BODY),
           (83,78,-171,171,28,BODY)], 3)
    for axle in (-108,108):
        for s in (-1,1):
            # Spun graphite wheels with concentric anodised diffraction rings.
            turned((s*64,36,axle), s, [
                (0,32,None), (4,36,TIRE), (24,36,CARBON), (28,33,TIRE),
                (29,27,TIRE), (29,25,GOLD), (28,23,INK), (29,21,IRIS),
                (30,20,ICE), (31,14,PLUM), (32,10,BODY), (32.5,6,CARBON),
                (33,4,LILAC)
            ],16)
            profile = [(67,51,None), (84,51,BODY), (92,46,PEARL),
                       (94.5,40,BODY), (94,39,PLUM), (73,39,INK)]
            rows = [[(s*x,36+r*sin(i*pi/12),axle+r*cos(i*pi/12))
                     for i in range(13)] for x,r,_ in profile]
            surface(rows,[p[2] for p in profile[1:]],reverse=s>0,closed=False,capped=False)


def bubble():
    part('Violet monocoque and continuous panoramic glass')
    shell([
        (71,81,-166,166,31,None), (78,87,-171,171,32,CARBON),
        (86,91,-172,172,35,BODY), (93,91,-172,172,35,PEARL),
        (96,91,-171,171,35,PLUM), (99,91,-170,170,35,IRIS),
        (101,90,-169,169,35,LILAC), (103,89,-168,167,35,GOLD),
        (107,86,-164,160,35,INK), (120,84,-158,145,37,'#223354'),
        (135,81,-149,129,39,'#30486c'), (148,77,-137,115,41,'#47658f'),
        (153,75,-131,109,42,'#617ca1'), (165,69,-112,94,43,'#475778'),
        (174,60,-92,79,42,'#314667'), (181,47,-71,62,38,'#253759'),
        (185,27,-47,36,25,'#2b3e69')
    ], 5)
    part('Floating window surrounds and sliding doors')
    for s in (-1,1):
        def p(x,y,z):
            return (x*s,y,z)

        # Sculpted rocker panels taper into the wheel wells.
        shell_offset = [(27,70,51),(32,81,60),(36,87,66),(40,88,67),
                        (44,88,68),(62,86,74),(77,88,83),(90,91,90)]
        rows = [[p(x,y,z) for z in (-span,span)] for y,x,span in shell_offset]
        surface(rows,[INK,BODY,IRIS,ICE,BODY,BODY,BODY],
                closed=False,capped=False,reverse=s>0)
        for end in (-1,1):
            def q(x,y,z):
                return p(x,y,end*z)
            line([q(88,45,54),q(87,61,60),q(89,77,69),q(92,91,72),
                  q(91,101,72)],.85,INK,4)
            # The tinted canopy has two sweeping magnesium roof bows.
            arc = [q(89,104,73),q(84,121,71),q(81,136,68),q(77,148,65),
                   q(69,165,57),q(60,174,48),q(47,180,37),q(24,185,26),q(0,186,20)]
            line(arc,3.6,CARBON,6)
            line([q(x,y,z) for x,y,z in [(88,104,68),(84,121,66),(81,136,63),
                  (77,148,60),(69,165,52),(60,174,43),(47,180,32),(24,185,21),(0,186,15)]],
                 1.15,GOLD,4)
        line([p(88,105,-8),p(82,134,-8),p(75,154,-8),p(69,165,-8)],2.1,INK)
        line([p(89,110,13),p(84,135,36),p(79,149,48)],.9,'#87b7cf',4)
        line([p(87,118,12),p(84,134,26)],.55,'#6598c9',4)
        block(p(92,88,-48),(2,4,18),GOLD,1,1)
        # Double diamond inlaid into the door and visible around town.
        for j,(radius,paint) in enumerate([(19,IRIS),(14,PLUM),(9,ICE),(5,INK)]):
            pts = [xyz(*p(89+j*.38,66+radius*cos(t),radius*sin(t)))
                   for t in [0,pi/2,pi,3*pi/2]]
            mesh(pts,[(0,1,2,3) if s>0 else (3,2,1,0)],paint)


def lamps():
    part('Horizon running lights and optical camera clusters')
    for end in (-1,1):
        def p(x,y,z):
            return (x,y,end*z)
        side = 'front' if end==1 else 'rear'
        light = FROST if end==1 else RUBY
        beam = ICE if end==1 else '#ff6452'
        for s in (-1,1):
            # Tubular running lights wrap around the turning corners.
            arc = [p(s*x,y,z) for x,y,z in
                   [(7,81,172),(44,81,173),(55,81,173),(67,82,170),
                    (74,84,166),(83,87,159),(87,90,151)]]
            line(arc,4.5,INK,6)
            line([(x*1.016,y,z+end*4.25) for x,y,z in arc],1.55,beam,5)
            block(p(s*52,81,177),(22,5.2,2.5),light,1,1)
            line([p(s*10,51,170),p(s*34,51,170),p(s*49,54,170),p(s*60,61,167)],
                 2.5,INK)
            line([p(s*11,51,172),p(s*34,51,172),p(s*49,54,172),p(s*60,61,169)],
                 .85,GOLD,4)
            turned(p(s*54,64,166),side,[(0,5,None),(4,5,COPPER),
                   (5,4,INK),(6,2,IRIS)],8)
        # A pair of pale sky reflections across the tinted glass.
        if end > 0:
            line([(-6,127,139),(14,135,130.5),(35,143,122)],1.1,'#87b7cf',4)
            line([(-3,124,142.1),(20,133,132.5)],.55,'#8da7cc',4)
        else:
            line([(-28,124,-156.5),(-11,133,-151.5),(13,142,-143.8)],1.1,'#81a6c3',4)
        turned(p(0,81,170),side,[(0,9,None),(4,9,CARBON),
               (5,7,GOLD),(6,5,INK),(7,3,ICE)],12)
        if end < 0:
            block(p(0,60,171),(36,14,3),INK)
            block(p(0,60,173),(31,11,1.5),GOLD)
            for i in (-9,-5,1,5,9):
                block(p(i,60,174),(1.65,6,.8),INK)


def sensor():
    part('Floating panoramic lidar and champagne halo')
    rings = [(181,21,None),(187,18,BODY),(191,12,INK),(194,22,PLUM),
             (196,23,GOLD),(198,23,IRIS),(206,23,INK),(209,22,ICE),
             (212,21,IRIS),(215,15,LILAC)]
    rows = [[(r*sin(i*tau/18),y,-6+r*cos(i*tau/18)) for i in range(18)] for y,r,_ in rings]
    surface(rows,[ring[2] for ring in rings[1:]])
    for i in range(12):
        a = i*pi/6
        pin((22*sin(a),202,-6+22*cos(a)), (24*sin(a),202,-6+24*cos(a)),1.8,ICE,5)


def build():
    running_gear()
    bubble()
    lamps()
    sensor()
