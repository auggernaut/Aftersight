"""Cedar Valley Diner. Old brick corner café with an upstairs roof garden.
The game clips the kitchen painting, two striped canopies, neon and carved
cornices to the two public elevations. Recesses below follow those dimensions.
"""
from mainstreet import (part, block, pin, label, GOLD, CREAM, SILL, INK,
                        BRICK, WOOD, TAR, COPPER, PANE)
from pickup import line, xyz
from model import rod, ball

WALL = '#e1835c'
FOREST = '#155649'


def build():
    part('Two storey brick shell and window reveals')
    block((-66.5,425,-61.5),(773,850,783),WALL)
    for side in [False,True]:
        def panel(x,y,z,w,h,d,color):
            if side:
                block((320+z,y,330-x),(d,h,w),color)
            else:
                block((x-453,y,330+z),(w,h,d),color)
        for edge in [24,750]:
            panel(edge,151,5,32,302,15,FOREST)
            for y in [25,51,285,306,508,788]:
                panel(edge,y,13,46,20,28,SILL)
            for i in range(4):
                panel(edge-12+i*8,166,17,4,213,4,GOLD)
        for x in [229,561]:
            panel(x,616,2,226,191,3,PANE)
            for offset in [-113,0,113]:
                panel(x+offset,608,2,9,197,4,CREAM)
            panel(x,624,2,232,10,5,CREAM)
            for i in [-1,0,1]:
                panel(x+i*59,756,8,48,24,19,BRICK)
                panel(x+i*59,755,18,32,13,5,SILL)
        panel(387,151,1,663,295,4,INK)
        for i in range(4):
            panel(147+i*160,177,4,139,219,4,PANE)
        panel(385,440,3,579,94,7,FOREST)
        for y in [377,500]:
            panel(386,y,8,765,14,22,WOOD)
            panel(386,y+8,14,768,6,24,GOLD)
        if not side:
            label('CEDAR VALLEY DINER',-66,440,338,537,43)
            panel(386,159,4,137,310,5,FOREST)
            panel(386,184,6,115,226,4,PANE)
        else:
            for j in range(9):
                panel(109+68*j,440,7,44,21,6,GOLD)
    part('Alley doors and rear windows')
    for y in [159,605]:
        for i in range(3):
            x=-319+258*i
            for col,w,h,d in [(SILL,157,207,4),(INK,134,184,9),(PANE,116,167,14)]:
                block((x,y,-453-d),(w,h,7),col)
                block((-453-d,y,x),(7,h,w),col)
            block((x,y+20,-472),(134,9,10),CREAM)
            block((-472,y+20,x),(10,9,134),CREAM)
    part('Art deco parapet and copper seam roof')
    for y,h,w,c in [(852,25,788,WOOD),(873,26,798,CREAM),(891,14,809,COPPER)]:
        block((-66,y,-61),(w,h,w+10),c)
    block((-66,899,-61),(761,6,765),TAR)
    for s in [-1,1]:
        block((-66+383*s,909,-61),(21,31,773),SILL)
        block((-66,909,-61+373*s),(777,31,21),SILL)
    part('Rooftop greenhouse and herbs')
    for x in [-355,-161]:
        block((x,979,-245),(13,153,264),FOREST)
    block((-258,978,-245),(189,153,261),'#649393')
    for x in [-355,-294,-222,-161]:
        for d in [-379,-110]:
            block((x,978,d),(8,157,9),CREAM)
    for y in [920,1014,1052]:
        block((-258,y,-245),(215,9,281),CREAM)
    rod(xyz(-258,1053,-245),xyz(-258,1111,-245),.184,COPPER,4,.082,smooth=False)
    for s in [-1,1]:
        for j in range(6):
            x=44+j*37
            z=s*262-18
            block((x,925,z),(38,42,53),WOOD)
            ball(xyz(x,958+j%2*8,z),(.026,.034,.027),['#668849','#85984d'][j%2],6,4)
    part('Roof patio, café tables and bistro chairs')
    for x,z in [(-255,178),(106,-75)]:
        pin((x,904,z),(x,988,z),6,INK,6)
        pin((x,979,z),(x,991,z),56,WOOD,16)
        for s in [-1,1]:
            for dx in [-19,19]:
                block((x+s*83+dx,934,z),(6,62,8),INK)
            block((x+s*83,958,z),(49,8,46),CREAM)
            block((x+s*104,984,z),(7,52,45),FOREST)
        pin((x,991,z),(x,1014,z),10,CREAM,7)
        ball(xyz(x,1017,z),.013,'#dd6048',6,4)
    for i in range(9):
        for j in range(2):
            x,z=(-422+90*i,302) if not j else (294,-420+90*i)
            pin((x,909,z),(x,1003,z),4,INK,6)
            pin((x,1000,z),(x,1010,z),7,GOLD,6)
    for y in [950,995]:
        line([(-422,y,302),(294,y,302),(294,y,-420)],4,INK)
