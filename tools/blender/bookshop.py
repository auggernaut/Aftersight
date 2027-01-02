"""Main St. Books. A former savings bank, with a reading room over the shop."""
from mainstreet import (part, block, pin, shell, parlor, canvas, cornice, arch, beam,
                        stack, label, GOLD, CREAM, INK, SILL, SHADE, BRICK, WOOD, PANE)

FIR = '#184d44'
LEAF = '#337565'
RUBY = '#a22e39'
COVERS = (RUBY, GOLD, LEAF, '#c67745', '#7e4249', '#7d93ab', '#faf1cc', '#46899a')


def build():
    shell(762, '#c47150', LEAF, FIR, 'MAIN ST. BOOKS', 602)
    canvas(RUBY, '#e9b481')
    cornice(762, CREAM)
    stack(-258,762,-186,BRICK)
    part('Arched reading room and balcony')
    for i,x in enumerate([-239,0,239]):
        parlor(x,555,FIR, [PANE,'#628caa',PANE][i])
        pin((x,646,302),(x,646,310),80,INK,20)
        pin((x,646,310),(x,646,312),68,PANE,20)
        for a,b in [(-47,47),(0,66),(47,47)]:
            beam(x,646,x+a,646+b,315,8,6,CREAM)
        arch(x,646,325,79,78,17,SILL)
        block((x,729,324),(28,39,17),CREAM)
        block((x,648,333),(203,13,23),SILL)
    block((0,454,364),(698,19,131),FIR)
    block((0,449,424),(706,11,14),GOLD)
    for y in [474,531]:
        block((0,y,423),(680,7,8),INK)
    for x in range(-336,337,28):
        block((x,502,423),(5,78,5),INK)
        if x%112 == 0:
            pin((x,539,422),(x,553,422),9,GOLD,6)
    part('Open book carved in the pediment')
    for y,w,col in [(801,444,BRICK),(834,354,BRICK),(858,248,SILL)]:
        block((0,y,278),(w,39,87),col)
        block((0,y+18,278),(w+21,9,95),CREAM)
    for s in [-1,1]:
        beam(0,798,s*95,823,341,20,24,FIR)
        for y in [807,818,829]:
            beam(s*5,y,s*84,y+22,353,14,9,CREAM if y!=818 else GOLD)
    part('Oak bookshelves, colored spines and reading tables')
    for side in (-218,218):
        for row in range(3):
            y=68+row*49
            block((side,y,260),(245,6,51),WOOD)
            for i in range(14):
                h=26+(i*17+row*5)%18
                x=side-107+i*16
                block((x,y+h/2+4,264),(14,h,30),COVERS[(i*5+row*3+(side>0))%8])
                if i%3==0:
                    block((x,y+h-4,280),(13,3,3),GOLD)
        for i in [-1,1]:
            for j in range(3):
                block((side+68*i+3*j,72+10*j,315),(61,9,37),COVERS[(j+5*i)%8])
    for s in [-1,1]:
        block((s*220,153,320),(6,174,12),FIR)
    part('Secondhand book cart')
    for i in [-1,1]:
        pin((-213+i*64,17,430),(-213+i*64,17,443),17,INK,10)
        block((-213+i*79,64,401),(8,83,69),WOOD)
    for y in [32,73]:
        block((-213,y,401),(159,7,65),WOOD)
        for i in range(9):
            block((-274+i*15,y+19,403),(13,32,43),COVERS[(i+y)%8])
    block((-213,78,438),(158,35,8),FIR)
    label('USED BOOKS',-213,78,443,133,19)
