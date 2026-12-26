"""Sunnyside Grocer. A slate mansard, two little dormers and a street market."""
from math import pi, sin, cos
from mainstreet import (part, block, pin, shell, canvas, beam, parlor, stack,
                        label, CREAM, GOLD, SILL, WOOD, PANE, INK)
from model import mesh, ball
from pickup import xyz

SAGE = '#518464'
GREEN = '#21594c'
ROOF = '#3d5863'
RED = '#ce4630'


def crate(x,y,z,fruit):
    for d in [-31,31]:
        for h in [9,27]:
            block((x,y+h,z+d),(119,14,5),WOOD if d<0 else '#d38443')
        for end in [-52,52]:
            block((x+end,y+20,z+d),(9,42,9),SILL)
    for end in [-57,57]:
        block((x+end,y+17,z),(6,34,62),WOOD)
    for i in range(4):
        for j in range(2):
            ball(xyz(x-39+26*i,y+32+(i%2)*5,z-13+j*25),.015,fruit,5,3)
    block((x,y+21,z+38),(46,21,5),GREEN)
    label('FRESH',x,y+21,z+41,39,11)


def build():
    shell(631,'#ebb568',SAGE,GREEN,'SUNNYSIDE GROCER',635,44)
    canvas('#e49732','#ffedbb',True)
    part('Produce and pantry goods')
    for x in [-218,218]:
        for i in range(2):
            y=72+i*62
            block((x,y,269),(243,7,60),WOOD)
            for j in range(6):
                a=x-100+40*j
                block((a,y+24,260),(32,41,32),[SAGE,GOLD,RED,CREAM][(j+i)%4])
                block((a,y+24,278),(22,19,5),CREAM)
    for i,x in enumerate([-298,-170,170,298]):
        block((x,35,396),(123,68,69),SILL)
        for h in [16,36,56]:
            block((x,h,431),(122,16,6),WOOD)
        crate(x,68,396,[RED,GOLD,'#9abb47','#ff7e1e'][i])
    part('Apartment above the market')
    for x in [-234,0,234]:
        parlor(x,539,GREEN,PANE,129)
        for s in [-1,1]:
            block((x+s*93,531,313),(40,158,20),SAGE)
            for y in range(474,608,22):
                block((x+s*93,y,325),(37,7,8),GREEN)
    part('Standing seam mansard')
    block((0,648,-40),(847,27,736),CREAM)
    block((0,662,-40),(865,12,753),GREEN)
    pts = [xyz(i*w,y,-40+j*d) for y,w,d in [(665,428,370),(814,362,278)]
           for i,j in [(-1,1),(1,1),(1,-1),(-1,-1)]]
    mesh(pts,[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]+[(4,5,6,7,)],ROOF)
    for i in range(-9,10):
        pin((i*46,665,331),(i*39,814,239),3,'#668185',5)
    block((0,816,-40),(739,16,570),'#476f70')
    stack(-246,816,-179,'#aa593b')
    for x in [-235,235]:
        block((x,718,285),(133,114,100),CREAM)
        block((x,718,337),(111,97,7),GREEN)
        for dx in [-24,24]:
            block((x+dx,718,342),(42,79,7),'#628caa')
        block((x,781,285),(162,17,157),GREEN)
    part('The sun over the orchard')
    for i in range(14):
        a=i*pi/7
        beam(67*cos(a),734+67*sin(a),95*cos(a),734+95*sin(a),368,18,14,GOLD)
    for r,d,col in [(67,376,GREEN),(57,388,GOLD),(42,394,'#ffe68a')]:
        pin((0,734,332),(0,734,d),r,col,24)
