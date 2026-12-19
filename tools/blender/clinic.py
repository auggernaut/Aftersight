"""Valley Health. A Streamline Moderne corner clinic with a glazed day room."""
from math import cos, sin, pi, tau
from model import part, mesh
from pickup import block, line, pin, xyz
from civic import Wall, letters, planter, GOLD, GLASS, INK, IVORY

JADE = '#158887'
LAGOON = '#07545d'
FOAM = '#8bdfc9'
WHITE = '#fff6e3'
SAND = '#dac9ab'
CORAL = '#ec7755'
SLATE = '#445867'
TIMBER = '#b46135'


def corners(x, z, width, depth, radius, steps):
    for i,(sx,sz) in enumerate(((1,1),(1,-1),(-1,-1),(-1,1))):
        for j in range(steps+1):
            a = (i+j/steps)*pi/2
            yield (x+sx*(width/2-radius)+radius*sin(a),
                   z+sz*(depth/2-radius)+radius*cos(a))


def curve(x, z, yl, yh, w, d, radius, paint, steps=5):
    ring = list(corners(x,z,w,d,radius,steps))
    pts = [xyz(u,y,v) for y in (yl,yh) for u,v in ring]
    n = len(ring)
    sides = [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    faces = sides+[tuple(range(n,2*n)),tuple(reversed(range(n)))]
    mesh(pts, faces, paint)


def condenser(x,y,z):
    """Fan grille visible from the map."""
    block((x,y+8,z), (122,18,105), SLATE)
    block((x,y+39,z), (139,48,117), '#899795')
    block((x,y+67,z), (143,11,121), '#b6b8aa')
    pin((x,y+71,z),(x,y+77,z),48,INK,16)
    for i in range(-4,5):
        length = 90-i*i*2.4
        block((x+i*10,y+78,z), (3,5,length), '#a5b4af')
    for s in (-1,1):
        for dy in range(25,56,8):
            block((x,dy+y,z+s*59), (122,4,4), SLATE)


def waiting_room():
    part('Wraparound waiting room and tiled plinth')
    for low,high,r,paint in (
        (0,16,107,LAGOON),(16,59,98,JADE),(59,64,108,FOAM),(64,72,112,WHITE),
        (72,92,90,GLASS[0]),(92,197,90,GLASS[1]),(197,203,95,LAGOON),
        (203,251,90,GLASS[2]),(251,270,90,GLASS[0]),(270,288,103,SAND),
        (288,304,123,WHITE),(304,348,100,WHITE),(348,366,105,FOAM),
        (366,374,110,JADE),(374,390,102,WHITE),(390,400,118,SAND),
        (400,413,126,WHITE),(413,428,124,JADE),(428,432,110,LAGOON),
        (432,436,82,SLATE),
    ):
        curve(0,-77,low,high,600+2*r,354+2*r,r,paint,6)
    part('Brass mullions and enameled pilasters')
    for i,(x,z) in enumerate(corners(0,-77,794,548,97,6)):
        if i%2==0:
            block((x,171,z), (11,202,11), WHITE)
    for side,xs,depth in (
        (0,(-240,-180,-120,-60,0,60,120,180,240),187),
        (2,(-240,-180,-120,-60,0,60,120,180,240),341),
        (-1,(-189,-133,-77,-21,35),390), (1,(-35,21,77,133,189),390),
    ):
        wall = Wall(side,depth)
        for i,x in enumerate(xs):
            if not side and -250 < x < 195:
                continue
            if i%3:
                wall.block(x,171,3,7,202,13,WHITE)
                wall.block(x,195,8,6,19,7,GOLD)
            else:
                wall.block(x,144,3,23,288,24,WHITE)
                wall.block(x,72,9,32,144,26,SAND)
                wall.block(x,148,14,36,9,23,WHITE)
    part('Roof air handling and light monitors')
    for x in (130,291):
        condenser(x,436,-191)
    line([(133,441,-125),(133,462,-112),(291,462,-112),(291,441,-125)],8,'#8c9c9e')
    for x in (-276,-175,-74):
        block((x,453,-164), (79,40,232), SAND)
        block((x,477,-164), (89,13,238), LAGOON)
        for z in (-240,-164,-88):
            block((x,486,z), (76,9,67), GLASS[2])
    # Light well with a cedar brise-soleil.
    block((130,443,61),(258,16,121),LAGOON)
    block((130,457,61),(244,16,100),GLASS[2])
    for z in (7,115):
        block((130,460,z),(258,25,11),TIMBER)
    for i in range(-3,4):
        block((130+40*i,453,61), (10,48,108), TIMBER)


def tower():
    part('Tiled entrance pylon and two-sided beacon')
    curve(-180,147,0,553,155,226,33,JADE)
    for y in (347,377,407,437,467,497,527):
        curve(-180,147,y,y+7,159,229,33,FOAM,4)
    for y,h,w,d,c in ((553,14,173,236,WHITE),(567,15,176,244,JADE),
                      (582,15,152,222,WHITE),(597,8,138,198,LAGOON)):
        curve(-180,147,y,y+h,w,d,32,c)
    for x in (-232,-128):
        block((x,278,256),(12,556,13),WHITE)
    for z,r,c in ((260,83,LAGOON),(269,77,GOLD),(278,72,LAGOON)):
        pin((-180,475,z-10),(-180,475,z),r,c,24)
    cross = [(-17,-52),(17,-52),(17,-17),(52,-17),(52,17),(17,17),
             (17,52),(-17,52),(-17,17),(-52,17),(-52,-17),(-17,-17)]
    Wall(0,278).panel([(x-180,y+475) for x,y in cross],15,WHITE,16)
    for x in (-208,-180,-152):
        block((x,197,264),(9,388,11),LAGOON)
        block((x,197,271),(4,355,4),FOAM)
    planter(-180,0,343,JADE,CORAL)


def dropoff():
    part('Drop-off and curved cantilever')
    # Full-depth opaque vestibule replaces the band window behind the doors.
    block((62,139,193), (313,277,34), LAGOON)
    front = Wall(0,210)
    front.door(60,7,164,JADE,IVORY,True)
    for s in (-1,1):
        x = 60+s*116
        front.window(x,111,48,188,WHITE,1,1,False)
        front.tile(x,128,11,48,17,FOAM)
    front.window(60,238,275,35,FOAM,6,2,False)
    front.tile(0,133,18,38,10,FOAM)
    front.tile(120,133,18,38,10,FOAM)
    curve(74,312,0,8,376,264,27,'#c0aa8e',4)
    for x in (-83,231):
        pin((x,8,333),(x,273,333),10,FOAM,10)
        pin((x,8,333),(x,68,333),15,LAGOON)
        pin((x,249,333),(x,273,333),17,GOLD)
    for y,h,w,d,c in ((264,12,451,231,SAND),(276,9,470,241,WHITE),
                      (285,58,464,234,LAGOON),(343,8,471,241,FOAM),(351,12,466,232,WHITE)):
        curve(76,265,y,y+h,w,d,42,c)
    for x in range(-97,259,24):
        block((x,262,285),(13,7,141),TIMBER)
    letters('VALLEY HEALTH',76,315,384,347,31,WHITE)
    part('Wayfinding and garden')
    block((318,93,351), (16,186,14), LAGOON)
    block((318,156,353), (144,68,19), WHITE)
    block((318,157,365), (131,56,8), JADE)
    letters('ENTRY', 336, 157, 370, 74, 16, WHITE)
    front.panel([(261,157),(283,141),(283,153),(296,153),
                 (296,161),(283,161),(283,173)],161,WHITE)
    for x in (291,367):
        planter(x,0,251,LAGOON,CORAL)
    for x in (-424,-319):
        block((x,26,213),(12,52,36),INK)
        block((x,58,196),(10,81,7),INK)
    for z in (197,211,225):
        block((-372,51,z),(153,7,11),TIMBER)
    for y in (76,93):
        block((-372,y,201),(153,13,8),TIMBER)


def build():
    waiting_room()
    tower()
    dropoff()
