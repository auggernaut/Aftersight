"""Pharmacy upgrade. Dispensing window, bottle display and mortar and pestle."""
from math import pi, sin, cos
from model import part
from civic import Wall, letters, planter, GOLD, IVORY
from clinic import JADE, LAGOON, FOAM, WHITE, CORAL, TIMBER
from clinicwing import shell, entrance, medallion


def mortar():
    face, x, y = medallion()
    face.line((x-18,y-21,10),(x+38,y+51,10),10,FOAM,9)
    face.line((x+33,y+45,10),(x+44,y+58,10),14,WHITE,9)
    face.panel([(x+55*cos(i*pi/16),y+14+52*sin(i*pi/16)) for i in range(16,33)],22,WHITE,8)
    face.block(x,y+12,23,121,12,10,GOLD)
    face.block(x,y-40,21,42,17,12,WHITE)
    face.block(x,y-53,21,84,10,15,WHITE)
    face.block(x,y-57,16,86,8,10,GOLD)


def window_display():
    part('Dispensary shelves and colored glass bottles')
    face = Wall(0,214)
    face.window(222,159,232,173,JADE,3,1)
    for row in range(3):
        y = 104+row*39
        face.block(222,y,26,235,5,28,WHITE)
        colors = (CORAL,FOAM,'#d48534','#f0bc49',JADE,'#d47ec4')
        for i in range(12):
            x = 123+i*18
            h = 19+(row*7+i*11)%14
            c = colors[(i//2+row)%len(colors)]
            if i%3:
                face.block(x,y+1+h/2,26,13,h,13,c)
                face.tile(x,y+h/2,33,11,h*.6,IVORY)
                face.tile(x,y+h/2,33.5,7,3,JADE)
            else:
                face.line((x,y+2,26),(x,y+h-4,26),7,c,6)
                face.line((x,y+h-4,26),(x,y+h,26),5,WHITE,6)
    for x in (100,182,262,344):
        face.block(x,158,42,8,178,7,JADE)
    face.block(222,72,26,269,11,51,LAGOON)
    # Short striped sunshade.
    for i in range(13):
        x = 87+i*21
        color = JADE if not i%2 else WHITE
        face.block(x+10.5,257,54,21,14,109,color)
        face.block(x+10.5,244,104,21,17,11,color)
        face.panel([(x+10.5+10.5*cos(j*pi/6),235+11*sin(j*pi/6)) for j in range(6,13)],109,color,9)


def counter():
    part('Prescription counter and glass entry')
    face = Wall(0,214)
    face.window(-273,180,148,121,LAGOON,2,1)
    face.block(-273,114,29,196,15,62,TIMBER)
    face.block(-273,119,31,201,7,64,IVORY)
    face.block(-273,213,16,151,38,7,JADE)
    letters('PICK UP',-273,213,235,116,20,WHITE)
    face.block(-273,257,49,223,16,98,JADE)
    for x in (-354,-191):
        face.line((x,207,11),(x,252,72),4,LAGOON)


def build():
    shell()
    entrance('PHARMACY')
    counter()
    mortar()
    window_display()
    planter(-269,0,417,JADE,CORAL)
    planter(159,0,363,LAGOON,CORAL)
    planter(299,0,363,LAGOON,CORAL)
