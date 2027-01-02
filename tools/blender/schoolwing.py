"""Cedar Valley field house. Barrel vault, fan trusses and a practice court."""
from math import sin, cos, pi, tau
from model import part, torus, ball
from pickup import block, pin, line, xyz
from civic import Wall, letters, GOLD, GLASS, INK, IVORY, STONE
from schoolhouse import BRICK, OXIDE, CLAY, RUBY, SLATE, RIDGE, OAK, bricks, crest


def arch(i, inset=0):
    a = (i/20-.5)*1.97
    return (-(504-inset)*sin(a), 210+(504-inset)*cos(a))


def roof():
    part('Zinc barrel vault and standing seams')
    wall = Wall(0,244)
    wall.panel([arch(i,26) for i in range(21)], 0, BRICK, 601)
    wall.panel([arch(i,0) for i in range(21)]+[arch(i,26) for i in range(20,-1,-1)], 23, SLATE, 647)
    for i in range(21):
        x,y = arch(i)
        pin((x,y,-380), (x,y,268), 3, RIDGE, 4)
    for side,z in ((0,244), (2,357)):
        part('Fanlights and timber stringers')
        wall = Wall(side,z)
        wall.panel([arch(i,47) for i in range(2,19)], 2, GLASS[1])
        wall.panel([arch(i,53) for i in range(3,18)], 4, GLASS[0])
        for i in range(2,19):
            x,y = arch(i,47)
            wall.line((x*.30,530,7), (x,y,7), 4, STONE, 5)
        for inset, paint, radius in ((3,RIDGE,7),(25,STONE,8),(48,IVORY,6)):
            path = [wall.at(*arch(i,inset),25) for i in range(21)]
            line(path,radius,paint,5)
        wall.block(0,526,11,618,20,29,IVORY)
        for y in (542,572):
            wall.block(0,y,9,546 if y==542 else 511,5,8,STONE)
        crest(wall,0,590,28,57)
        for s in (-1,1):
            wall.block(171*s,524,10,174,29,30,OXIDE)
            for x in range(108,251,23):
                wall.block(x*s,524,27,13,24,9,CLAY)


def gym():
    part('Field house walls and buttresses')
    block((0,246,-56.5),(787,492,601),BRICK)
    for y,h,w,d,paint in (
        (24,48,805,615,'#ac9277'),(50,11,821,636,STONE),
        (455,22,808,623,OXIDE),(470,11,837,648,STONE),(485,20,847,656,IVORY),
    ):
        block((0,y,-56.5),(w,h,d),paint)
    for side, depth, centres, pillars in (
        (0,244,(),(-368,6,368)), (2,357,(-274,-90,90,274),(-368,-181,0,181,368)),
        (-1,393.5,(-249,-56,137),(-337,-152,40,224)),
        (1,393.5,(-137,56,249),(-224,-40,152,337)),
    ):
        wall = Wall(side,depth)
        for x in pillars:
            wall.block(x,245,6,38,432,24,OXIDE)
            wall.block(x,213,17,27,320,10,CLAY)
            wall.block(x,52,15,47,24,28,STONE)
            wall.block(x,430,15,48,25,29,STONE)
            wall.block(x,401,19,32,32,16,IVORY)
            wall.block(x,401,27,17,16,9,CLAY)
        for i,x in enumerate(centres):
            wall.window(x,303,115,216,IVORY,3,1+i%2)
            for y in (240,288):
                wall.block(x,y,12,115,5,5,IVORY)
            bricks(wall,x,63,151,116)
            # Dark ventilators beneath the tall windows.
            wall.block(x,123,5,99,54,14,STONE)
            wall.block(x,123,12,91,44,7,INK)
            for y in (110,122,134):
                wall.block(x,y,16,91,5,8,RIDGE)


def entry():
    part('Sliding doors and field house canopy')
    wall = Wall(0,244)
    wall.door(-183,5,171,SLATE,GOLD,True)
    wall.block(-183,223,7,240,46,19,INK)
    for x in (-285,-234,-183,-132,-81):
        wall.tile(x,222,17,40,34,GLASS[2])
    for x in (-288,-78):
        wall.block(x,105,5,31,197,17,IVORY)
        wall.light(x,163)
    block((-183,3,354),(304,6,227), '#c9b294')
    for i in range(7):
        block((-183,6.5,271+i*30),(304,2,2), '#aa8e77')
    for x in (-321,-45):
        for z in (266,357):
            block((x,131,z),(14,262,14),SLATE)
        pin((x,184,358),(x,252,288),5,SLATE)
    block((-183,262,309),(334,17,141), GOLD)
    block((-183,298,309),(330,61,138), RUBY)
    block((-183,337,310),(337,16,142),SLATE)
    letters('FIELD HOUSE', -183, 299, 380, 289, 29, IVORY)
    for y in (372,405,438):
        wall.block(-183,y,8,293,16,16,OXIDE)
        for i in range(6):
            wall.tile(-302+i*48,y,17,36,9,CLAY)


def court():
    part('Outdoor hoop with knotted net')
    wall = Wall(0,244)
    bricks(wall,185,65,300,347)
    for x in (129,241):
        wall.line((x,282,10), (x,308,47), 4, SLATE)
        wall.line((x,380,10), (x,380,46), 4, SLATE)
        wall.block(x,331,4,12,110,12,SLATE)
    wall.block(185,340,46,182,109,10,SLATE)
    wall.block(185,340,53,171,99,6,IVORY)
    wall.block(185,328,57,62,48,4,RUBY)
    wall.tile(185,328,60,52,38,IVORY)
    wall.block(185,304,65,16,6,22,'#ee6734')
    torus(xyz(185,305,340),(0,1,0),.024,.0024,'#f45124',16,5)
    for i in range(12):
        a = i*tau/12
        def knot(t,y,r):
            return (185+r*cos(a+t),y,340+r*sin(a+t))
        line([knot(0,304,23),knot(pi/12,287,16),knot(0,270,15)],1.1,IVORY,4)
        line([knot(pi/6,304,23),knot(pi/12,287,16),knot(pi/6,270,15)],1,IVORY,4)
    part('Practice court and cedar bench')
    block((185,2,356),(314,4,229),'#cd8d5e')
    for x in (55,315):
        block((x,4.5,357),(5,2,227),IVORY)
    block((185,4.5,274),(262,2,5),IVORY)
    for i in range(6):
        block((79+i*42,4.5,388),(1,2,160),'#b46a48')
    for x in (65,264):
        block((x,23,277),(13,41,46),INK)
        block((x,55,260),(10,73,7),INK)
    for z in range(261,304,14):
        block((164,47,z),(246,7,11),OAK)
    for y in (66,84):
        block((164,y,267),(246,14,8),OAK)
    ball(xyz(232,63,285),.013,'#de682c',12,6)
    for axis in ((1,0,0),(0,1,0)):
        torus(xyz(232,63,285),axis,.013,.0008,INK,12,4)


def build():
    gym()
    roof()
    entry()
    court()
