"""Cedar Valley Town Hall. Limestone portico and patinated four-dial clock."""
from math import cos, sin, pi
from model import part, rod
from pickup import block, line, pin, xyz
from civic import (Wall, letters, taper, planter, INK, COPPER, GOLD, STONE, IVORY, SHADOW)

BRICK = '#bd6d4c'
BRIGHT = '#d98458'
RUST = '#a4533e'
BASE = '#a6886f'
DARK = '#235657'
SEAM = '#61a897'


def assembly():
    part('Limestone footings and sandstone walls')
    block((0,242,-79), (778,484,530), BRICK)
    for y,w,d,h,paint in (
        (29,810,558,58,BASE), (62,814,564,11,STONE),
        (77,788,540,20,'#d1ac82'), (407,790,542,10,STONE),
        (443,804,558,18,SHADOW), (458,824,570,17,STONE),
        (475,840,586,18,IVORY), (489,846,594,10,DARK),
    ):
        block((0,y,-79), (w,h,d), paint)
    # Eight identical bays wrap around all four walls.
    for side,depth,centres,edges in (
        (0,186,[-292,292],[-360,360]), (2,344,[-290,-96,96,290],[-360,360]),
        (1,389,[-89,79,247],[-141,299]), (-1,389,[-247,-79,89],[-299,141]),
    ):
        wall = Wall(side,depth)
        part('Dressed stone and arched sashes')
        for x in edges:
            wall.block(x,244,2,54,324,9,STONE)
            for i in range(7):
                wall.block(x,109+45*i,6,56 if i%2 else 63,40,10,IVORY)
        for i,x in enumerate(centres):
            wall.window(x,211,89,161,IVORY, tint=i%2+1, ledge=False)
            wall.arch(x,296,10,46,17,[STONE,IVORY],keys=9)
            wall.block(x,121,9,126,16,26,IVORY)
            for s in (-1,1):
                wall.block(x+55*s,214,8,14,164,17,STONE)
                wall.block(x+40*s,108,8,14,13,15,BASE)
            wall.block(x,283,13,96,5,7,IVORY)
            for dx, y, paint in ((-76,132,RUST), (71,350,BRIGHT),(-54,373,RUST),(66,154,BRIGHT)):
                wall.tile(x+dx,y,.6,22,8,paint)
    part('Standing seam hipped roof')
    taper(0,-79,(494,850,596),(635,304,50),COPPER)
    for s in (-1,1):
        for x in range(-372,373,62):
            pin((x,494,-79+s*298),(x*.365,635,-79+s*25),3,SEAM,4)
        for dz in range(-252,253,63):
            pin((s*425,494,-79+dz),(s*152,635,-79+dz*.085),3,SEAM,4)


def portico():
    part('Grand stair and cheek walls')
    for i in range(5):
        end = 476-27*i
        block((0,6.8+i*13.6,(end+175)/2), (383,13.6,end-175), '#d0af8d')
        block((0,11.6+i*13.6,end-6), (386,4,15), IVORY)
    for s in (-1,1):
        x = s*192
        for z,y,d in ((252,93,145),(368,75,85),(441,50,61)):
            block((x,y/2,z), (44,y,d), BASE)
            block((x,y+3,z), (50,8,d+2), STONE)
        planter(s*292,0,320,DARK,'#ef7062')
    part('Fluted oak doors and fanlight')
    wall = Wall(0,186)
    wall.block(0,197,4,380,260,9,RUST)
    wall.door(0,68,145)
    wall.arch(0,265,19,76,26,[STONE,IVORY],keys=15)
    wall.block(0,267,22,161,9,9,GOLD)
    for s in (-1,1):
        wall.block(s*91,168,14,23,203,26,STONE)
        wall.block(s*91,260,19,32,16,27,IVORY)
        wall.light(s*134,238)
        wall.block(s*140,155,11,43,62,9,INK)
        for i,w in enumerate((26,32,26,21)):
            wall.tile(s*140,171-8*i,16,w,3,GOLD)
    part('Tuscan order')
    for x in (-180,-108,108,180):
        for y,h,w,paint in ((85,34,49,STONE),(110,16,53,IVORY),
                            (340,16,44,STONE),(355,16,52,IVORY)):
            block((x,y,307), (w,h,w), paint)
        rod(xyz(x,118,307),xyz(x,332,307),.018,IVORY,12,.015)
        for y in (123,320):
            pin((x,y,307),(x,y+8,307),21,STONE,12)
    part('Carved pediment and gilt letters')
    for y,w,d,h,paint in (
        (374,414,148,25,STONE), (391,434,163,10,IVORY),
        (418,425,155,44,DARK), (447,451,174,14,STONE), (458,470,181,8,IVORY),
    ):
        block((0,y,260), (w,h,d), paint)
    letters('TOWN HALL',0,418,339,320,26,'#ffdc88')
    wall.panel([(-233,462),(233,462),(0,550)],165,IVORY,175)
    wall.panel([(-177,471),(177,471),(0,535)],166,BASE)
    wall.panel([(-246,465),(0,558),(246,465),(246,471),(0,564),(-246,471)],168,COPPER,172)
    for s in (-1,1):
        line([(s*247,463,357),(0,556,357)], 8, STONE, 5)
        line([(s*247,470,358),(0,563,358)], 5, DARK, 4)
    # Sun and valley seal in the tympanum.
    pin((0,498,352),(0,498,359),24,DARK,16)
    pin((0,500,359),(0,500,363),14,GOLD,12)
    for s in (-1,1):
        for dx in (42,65,88):
            wall.panel([(s*dx-9,491),(s*dx+9,491),(s*dx,507)],169,COPPER)


def clock():
    part('Four dial tower')
    block((0,717,0), (226,372,226), '#eac893')
    for y,w,h,paint in ((643,251,15,SHADOW),(659,268,18,STONE),(676,238,14,IVORY),
                        (881,244,20,STONE),(896,256,13,IVORY),(909,272,14,DARK)):
        block((0,y,0), (w,h,w), paint)
    for side in range(4):
        wall = Wall(side,113)
        wall.block(0,776,3,179,187,12,BRICK)
        for dx in (-99,99):
            wall.block(dx,776,6,22,185,14,IVORY)
        wall.line((0,776,7),(0,776,20),86,DARK,24)
        for z,r,paint in ((21,76,GOLD),(22,69,'#fff2c8')):
            wall.panel([(r*cos(i*pi/12), 776+r*sin(i*pi/12)) for i in range(24)], z, paint)
        for i in range(12):
            a = i*pi/6
            w = 4 if not i%3 else 2.5
            wall.panel([(r*cos(a)-d*sin(a), 776+r*sin(a)+d*cos(a))
                        for r,d in ((51,-w),(63,-w),(63,w),(51,w))], 23, INK)
        wall.line((-36,796,28),(0,776,28),5,INK)
        wall.line((43,813,29),(0,776,29),4,INK)
        wall.line((0,776,30),(0,776,35),8,GOLD,8)
    part('Bell louvres and patinated spire')
    taper(0,0,(916,279,279),(979,158,158),COPPER)
    block((0,1020,0),(140,101,140),DARK)
    for side in range(4):
        wall = Wall(side,70)
        for dx in (-60,60):
            wall.block(dx,1020,3,20,95,15,STONE)
        for y in range(988,1060,16):
            wall.block(0,y,5,96,6,18,COPPER)
    block((0,1068,0),(173,15,173),GOLD)
    for a,b,c in ((1075,1124,185),(1124,1230,84)):
        end = 84 if a==1075 else 6
        taper(0,0,(a,c,c),(b,end,end),COPPER)
        for s in (-1,1):
            for d in (-1,1):
                pin((s*c/2,a,d*c/2),(s*end/2,b,d*end/2),3,SEAM,4)
    pin((0,1217,0),(0,1290,0),4,GOLD)
    pin((0,1231,0),(0,1248,0),12,GOLD)
    Wall(0,2).panel([(0,1254),(66,1270),(0,1286)],0,'#da5343',4)


def build():
    assembly()
    portico()
    clock()
