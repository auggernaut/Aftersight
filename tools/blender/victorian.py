"""Elmwood duplex. A painted octagonal stair tower and pierced porch fretwork."""
from math import sin, cos, pi
from bungalow import (Wall, BRASS, GLASS, IVORY, STONE, chimney, cottage_shell,
                      flowers, porch, railing)
from model import part, rod, mesh, ball
from pickup import block, xyz, pin

ROSE = ('#ba646c','#dc8383','#cc757c','#d57b81','#d88281')
PLUM = ('#492e48','#342c42','#624560','#68506b','#734f68','#6a4968')
WINE = '#7f3e52'
TEAL = '#347876'
GOLD = '#f5b557'
PALE = '#fae1b2'


def tower_course(x,z,y,r,top,r2,colors,capped=False):
    """Eight faces, aligned with the bay windows below. Sizes are apothems."""
    ring = [pi*(i+.5)/4 for i in range(8)]
    vertices = [xyz(x+size*sin(a)/cos(pi/8),height,z+size*cos(a)/cos(pi/8))
                for height,size in [(y,r),(top,r2)] for a in ring]
    faces = [(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)]
    paints = [colors[i%len(colors)] for i in range(8)]
    if capped:
        faces.extend([tuple(range(8)),tuple(reversed(range(8,16)))])
        paints.extend([colors[0],colors[0]])
    mesh(vertices,faces,paints)


def turret():
    part('Octagonal stair tower • double strapwork')
    x,z = -200,228
    for floor,height,width,color in [
        (0,52,155,STONE),(52,599,150,ROSE[1]),(49,9,158,PALE),
        (282,28,153,WINE),(287,5,157,PALE),(302,10,161,IVORY),
        (310,28,163,PLUM[3]),(338,10,153,IVORY),(584,50,154,TEAL),
        (581,14,161,IVORY),(632,9,163,PALE),(641,10,169,WINE)]:
        tower_course(x,z,floor,width,floor+height,width,[color],width>150)
    tower_course(x,z,319,173,355,150,PLUM[2:],True)
    for i in (-2,-1,0,1,2):
        angle = i*pi/4
        side = Wall(x+150*sin(angle), z+150*cos(angle),angle)
        for floor in (0,265):
            side.window(0,188+floor,77,138,IVORY,WINE,2,curtain=(i+floor)%2==0)
            side.block(0,275+floor,6,106,12,12,PALE)
            for s in (-1,1):
                side.beam(0,292+floor,54*s,274+floor,11,7,11,IVORY)
                side.block(s*43,96+floor,5,8,27,9,IVORY)
                side.block(s*55,610,16,11,43,17,IVORY)
            side.circle(0,276+floor,9,8,7,GOLD,8)
        side.block(0,94,5,72,25,10,WINE)
        side.block(0,94,10,63,18,7,ROSE[3])
        side.circle(0,609,6,17,6,PALE,8)
        side.circle(0,609,13,10,6,GOLD,8)
        for floor,ht in [(57,226),(348,234)]:
            side.block(-62,floor+ht/2,0,11,ht,12,IVORY)
    part('Witch hat • brass seams and finial')
    bands = [(646,184),(656,186),(683,147),(701,134),(869,36),(911,9)]
    for i, ((a,r),(b,r2)) in enumerate(zip(bands,bands[1:])):
        colors = [PLUM[1]] if i == 0 else PLUM[2:] if i % 2 else PLUM[2:][::-1]
        tower_course(x,z,a,r,b,r2,colors,i==0)
        for j in range(8):
            angle = (j+.5)*pi/4
            u,v = sin(angle)/cos(pi/8), cos(angle)/cos(pi/8)
            rod(xyz(x+u*r,a,z+v*r),xyz(x+u*r2,b,z+v*r2),.0027,PLUM[1],4,caps=False)
    pin((x,906,z),(x,967,z),4,WINE)
    ball(xyz(x,921,z),xyz(14,16,14),GOLD,8,4)
    rod(xyz(x,931,z),xyz(x,977,z),.007,BRASS,8,0)


def gingerbread():
    part('Fish scales and sunburst fretwork')
    front = Wall(155,218)
    front.roof(0,225,-287,59,561,782,PLUM,trim=PALE,gable=ROSE[0],valley=0)
    for i in range(8):
        y = 587+i*22
        w = (771-y)*.94
        if w<35:
            break
        front.block(0,y,3,w*2,18,6,ROSE[i%5])
    front.block(0,588,13,374,17,21,IVORY)
    front.block(0,573,18,381,12,19,TEAL)
    for i in range(-6,7):
        front.block(i*29,569,31,11,18,16,IVORY)
    front.circle(0,663,8,63,15,IVORY,24)
    front.circle(0,663,23,54,5,WINE,24)
    front.circle(0,663,28,47,4,GLASS[1],24)
    for i in range(8):
        a = i*pi/4
        front.beam(0,663,49*sin(a),663+49*cos(a),35,5,5,PALE)
    front.circle(0,663,38,12,5,GOLD,8)
    for s in (-1,1):
        front.beam(s*60,710,s*167,604,45,9,9,IVORY)
        front.beam(s*121,661,s*121,601,45,9,9,IVORY)
        front.circle(s*120,612,46,9,4,BRASS,8)
    front.block(0,764,56,10,98,11,IVORY)
    front.circle(0,803,47,14,14,BRASS,8)


def veranda():
    part('Twin doors, curved fretwork and carved posts')
    facing = Wall(0,218)
    for x in (77,231):
        facing.entry(x,48,TEAL,'#21535d')
    porch(-39,352,218,367,48,154)
    for s in (-1,1):
        x = 154+s*157
        for h,w,d,paint in [(84,26,71,IVORY),(124,31,11,PALE),(192,17,137,IVORY),
                            (254,24,15,TEAL),(266,29,15,IVORY)]:
            block((x,h,349),(w,d,w),paint)
        block((x,193,360),(8,88,9),TEAL)
        for y in (143,241):
            block((x,y,349),(23,10,23),PALE)
        bracket = Wall(x,349)
        for i in range(5):
            height = 86-round(81*sin((i+1)*pi/12))
            bracket.block(-s*(20+i*13),268-height/2,0,14,height,10,IVORY)
        bracket.beam(0,209,-s*61,271,8,7,9,TEAL)
        railing(min(x,154+s*82),max(x,154+s*82),349,48)
        flowers(x-s*44,95,364,72,WINE)
    side = Wall(0,0,pi/2)
    side.beam(-387,294,-211,347,160,17,416,PLUM[2])
    for i in range(13):
        side.beam(-387,303,-211,356,-43+i*34,6,5,PLUM[1])
    block((160,290,384),(431,23,16),PLUM[1])
    block((160,280,372),(424,12,23),PALE)
    block((160,272,349),(411,12,26),IVORY)
    for i in range(15):
        block((4+i*22,257,351),(9,23,8),IVORY)
        block((4+i*22,246,351),(16,11,11),TEAL)


def build():
    part('Elmwood • rose siding, ivory trim and a side chimney')
    cottage_shell(352,-360,218,48,598,ROSE)
    roof = Wall(352,-71,pi/2)
    roof.roof(0,326,-728,24,572,788,PLUM)
    chimney(234,-165,595,818)
    for sign in (-1,1):
        end = Wall(352*sign,-71,sign*pi/2)
        end.polygon([(-290,596,0),(290,596,0),(0,782,0)],ROSE[0])
        end.window(0,655,72,77,IVORY,WINE)
        for x in (-173,56):
            for y in (181,457):
                shutters = (WINE,TEAL) if x < 0 or sign > 0 else None
                end.window(x*sign,y,114,147,IVORY,WINE,2,shutters)
        end.block(0,319,1,588,17,14,WINE)
        end.block(0,331,4,588,9,16,PALE)
    rear = Wall(0,-360,pi)
    for y in (181,457):
        for x in (-220,0,220):
            rear.window(x,y,103,142,IVORY,WINE,curtain=x==0)
    rear.block(0,325,3,716,22,15,PALE)
    facing = Wall(0,218)
    for x in (76,232):
        facing.window(x,457,94,147,IVORY,WINE,curtain=True)
        facing.block(x,547,12,142,6,18,PALE)
    gingerbread()
    turret()
    veranda()
