"""Morales Hardware. 1930s stepped parapet, cross peen hammers and hand tools."""
from mainstreet import (part, block, pin, shell, canvas, cornice, beam, label, stack,
                        BRICK, CREAM, INK, GOLD, SILL, BRASS, WOOD, SHADE)

BLUE = '#294966'
RED = '#b53d2a'


def build():
    shell(516,'#e4b279',BLUE,RED,'MORALES HARDWARE',644,44)
    cornice(516,CREAM)
    canvas(BLUE,'#4d7192')
    stack(269,516,-211,BRICK)
    part('Stepped false front')
    for i,w in enumerate([675,551,411,287]):
        block((0,543+i*35,265),(w,42,83),BRICK)
        block((0,561+i*35,269),(w+15,9,96),SILL)
    block((0,463,307),(624,38,11),BLUE)
    label('TOOLS    •    PAINT    •    SUPPLIES',0,463,315,538,21)
    pin((0,588,294),(0,588,342),89,BLUE,28)
    pin((0,588,342),(0,588,349),80,GOLD,28)
    pin((0,588,349),(0,588,355),72,BLUE,28)
    for s in [-1,1]:
        beam(-s*38,552,s*28,615,367,16,14,WOOD)
        beam(s*11,633,s*47,597,367,15,24,CREAM)
        for i in range(3):
            block((s*(174+i*52),540,329),(32,12,13),GOLD)
    part('Paint cans in the left window')
    for row in range(3):
        y=68+row*48
        block((-216,y,266),(250,9,59),WOOD)
        for i in range(5):
            x=-307+i*45
            paint=(RED,'#379086',GOLD,BLUE,CREAM)[(i+2*row)%5]
            pin((x,y+4,266),(x,y+42,266),19,paint,8)
            pin((x,y+39,266),(x,y+44,266),20,'#b7c2b6',8)
            block((x,y+23,285),(23,10,3),CREAM)
    part('Tool wall and saw horses')
    block((218,143,240),(243,150,6),BRASS)
    for i in range(5):
        x=125+i*46
        block((x,145,260),(9,99,11),WOOD)
        block((x,183,269),(37,19+i%2*13,19),INK)
        block((x,112,260),(12,43,14),RED)
    for x in [146,279]:
        for s in [-1,1]:
            beam(x+s*37,66,x,115,311,17,12,GOLD)
    block((217,121,311),(216,15,28),RED)
    part('Sidewalk tool rack')
    for y in (23,74):
        block((257,y,390),(159,27,67),WOOD)
        block((257,y+10,390),(168,6,75),GOLD)
    for x in range(193,337,32):
        block((x,83,404),(7,149,8),SILL)
        block((x,164,404),(28,29,9),INK)
        block((x,177,404),(37,6,13),CREAM)
    for x in [-327,-253]:
        beam(x,6,x+59,197,407,23,11,GOLD)
    for i in range(8):
        block((-286+7*i,24+i*22,406),(74,8,17),GOLD)
    block((-99,58,431),(112,109,9),BLUE)
    for x in [-154,-43]:
        block((x,60,432),(8,120,12),WOOD)
    for y,t in [(87,'KEYS'),(57,'CUT'),(27,'HERE')]:
        label(t,-99,y,439,78,22)
