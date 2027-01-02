"""Bluebird Cycle Works. A converted motor garage with a glazed barrel vault."""
from math import cos, sin, pi, tau
from mainstreet import (part, block, pin, shell, canvas, arch, beam, label,
                        GOLD, CREAM, INK, PANE, BRASS)
from model import mesh, tube
from pickup import xyz

NAVY = '#153655'
IRIS = '#34829c'
RIM = '#6d969b'
RUBBER = '#282834'


def wheel(x,y,z,r,color=RUBBER,spokes=8):
    tube([xyz(x+r*cos(i*tau/20),y+r*sin(i*tau/20),z) for i in range(20)],r*.107*.001,color,5,True)
    for i in range(spokes//2):
        a=pi*i/(spokes//2)
        dx,dy=cos(a)*r,sin(a)*r
        pin((x-dx,y-dy,z),(x+dx,y+dy,z),2,CREAM,4)
    pin((x,y,z-8),(x,y,z+8),7,GOLD,8)


def build():
    shell(489,'#dfc99d',IRIS,NAVY,'BLUEBIRD',508,54,.21)
    canvas(IRIS,'#69adc0')
    part('Vaulted steel garage roof')
    n=26
    arc=[(401*cos(i*pi/n),489+238*sin(i*pi/n)) for i in range(n+1)]
    pts=[xyz(x,y,z) for z in [304,-389] for x,y in arc]
    faces=[tuple(range(n+1)),tuple(reversed(range(n+1,2*n+2)))]
    faces += [(i+1,i,i+n+1,i+n+2) for i in range(n)]
    mesh(pts,faces,[IRIS,NAVY]+[NAVY if i%2 else '#224864' for i in range(n)])
    for d in range(-385,305,86):
        arch(0,489,d,400,237,8,RIM,24)
    arch(0,489,336,377,215,28,CREAM,28)
    arch(0,489,348,362,203,13,GOLD,28)
    block((0,452,323),(514,41,17),NAVY)
    label('BICYCLES   &   REPAIR',0,452,334,419,24)
    part('Winged wheel emblem')
    pin((0,581,310),(0,581,333),104,NAVY,32)
    wheel(0,581,355,78,CREAM,12)
    pin((0,581,353),(0,581,368),19,GOLD,12)
    for s in [-1,1]:
        for i in range(4):
            x=146+i*39
            beam(s*99,522+23*i,s*x,530+29*i,333,24,16,CREAM if i<3 else GOLD)
    part('Cycle in the large window')
    for x in [-288,-156]:
        wheel(x,111,274,40)
    for a,b in [((-288,111),(-251,190)),((-263,168),(-194,168)),
                ((-263,168),(-220,111)),((-220,111),(-188,194)),
                ((-194,168),(-156,111)),((-220,111),(-156,111))]:
        beam(*a,*b,281,9,9,'#f2643a')
    block((-188,194,286),(41,10,15),INK)
    block((-251,192,286),(22,8,15),CREAM)
    part('Spare wheels and tool chest')
    for i in range(3):
        x=141+i*76
        wheel(x,167,255+i*16,48,[GOLD,'#c94c30',RUBBER][i])
    for i in range(3):
        block((219,74+i*16,275),(188,14,55),'#c94c30')
        block((219,74+i*16,306),(107,4,6),CREAM)
    for x in [-309,-143]:
        pin((x,6,424),(x,108,424),5,RIM)
    pin((-309,108,424),(-143,108,424),5,RIM)
    part('Air pump and hose')
    pin((236,2,403),(236,101,403),18,'#b73628',12)
    pin((236,101,403),(236,120,403),6,INK)
    pin((212,120,403),(261,120,403),6,INK)
    pin((236,88,412),(236,88,432),15,CREAM,12)
    tube([xyz(*p) for p in [(249,97,403),(282,79,403),(293,28,403),(313,21,403),
                             (323,48,403),(319,86,403)]],.004,INK,6)
