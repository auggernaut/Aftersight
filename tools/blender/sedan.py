"""Sunbird, a butter-yellow small-town fastback with a white roof."""
from math import sin, cos, tau, pi
from model import part, ball
from pickup import block, line, pin, turned, shell, xyz, CHROME, SHADOW, NICKEL

GOLD = '#f5b335'
LEMON = '#ffda66'
AMBER = '#bc681e'
CREAM = '#fff2cf'
GLASS = '#243849'


def build():
    part('Sunbird • sculpted wraparound belt')
    shell([(29,66,-147,144,27,None),(40,80,-163,156,25,AMBER),
           (57,86,-168,166,28,GOLD),(82,88,-167,165,29,GOLD),
           (89,88,-165,164,29,LEMON),(98,84,-160,156,32,GOLD),
           (103,74,-141,123,28,LEMON),(105,68,-120,93,19,GOLD)],4)
    for s in (-1,1):
        line([(s*69,77,-163),(s*84,72,-150),(s*88,70,-128),(s*88,67,112),
              (s*85,68,146),(s*77,69,156)],1.8,CHROME)
        block((s*86,91,-44),(3,4,16),CHROME,1,1)
        line([(s*80,96,59),(s*95,111,54)],2,AMBER)
        ball(xyz(s*96,113,54),xyz(5,7,10),GOLD,8,4)
    part('Pillarless glass and ivory canopy')
    shell([(99,78,-141,107,35,None),(104,81,-137,105,35,CHROME),
           (111,80,-131,102,35,GLASS),(149,68,-87,61,32,'#395d72'),
           (155,66,-80,55,30,GLASS),(158,65,-77,52,30,CHROME)],4)
    shell([(154,67,-84,58,29,None),(159,69,-85,59,29,CREAM),
           (164,63,-80,56,29,CREAM),(169,45,-68,43,26,'#fffae6')],4)
    for s in (-1,1):
        for z,t in [(-116,-65),(-32,-32),(80,39)]:
            line([(s*77,104,z),(s*67,155,t)],2.8,CREAM if z != -32 else NICKEL)
        for z in (-65,58):
            line([(s*83,44,z),(s*88,72,z),(s*84,97,z)],.85,AMBER,4)
        block((s*84,42,0),(6,6,119),CHROME,1,1)
    part('Rolled wheel arches and whitewalls')
    for z in (-105,106):
        for s in (-1,1):
            for r,w,paint in [(41,5.5,GOLD),(38,1.6,CHROME)]:
                line([(s*86,35+r*sin(i*pi/14),z+r*cos(i*pi/14)) for i in range(15)],w,paint,6)
            turned((s*65,35,z),s,[(0,30,None),(4,35,SHADOW),(22,35,SHADOW),
                    (26,32,'#1b1d2d'),(27,27,SHADOW),(27,22,CREAM),
                    (26,20,GLASS),(27,19,CHROME),(26,14,NICKEL),(27,11,GOLD),
                    (30,9,CHROME),(32,4,CREAM)],18)
    part('Oval grille and hood ornament')
    block((0,70,165),(78,25,6),GLASS,3,2)
    for y in (62,67,72,77):
        block((0,y,169),(70,1.8,3),CHROME)
    for s in (-1,1):
        for side,r in [('front',14),('rear',11)]:
            f = 1 if side=='front' else -1
            turned((s*53,81,f*161),side,[(0,r,None),(5,r+2,NICKEL),(9,r+1,CHROME),
                (10,r-1,GLASS),(12,r-2,'#fff4ba' if f==1 else '#fb4320')],14)
        line([(0,105,97),(s*8,104,130),(0,99,145)],1.5,CHROME)
        block((0,47,s*163),(139,10,14),CHROME,4,2)
        for d in (-1,1):
            block((d*45,48,s*168),(7,16,8),NICKEL,2,1)
        block((0,49,s*171),(34,11,3),GLASS)
        block((0,49,s*173),(30,8,2),CREAM)
        pin((0,86,-170),(s*26,90,-167),1.5,CHROME)
    block((0,72,-168),(7,9,4),AMBER,1,1)
