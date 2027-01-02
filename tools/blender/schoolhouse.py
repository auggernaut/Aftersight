"""Cedar Valley High School. Red sandstone, leaded glazing and a cedar crest."""
from model import part
from pickup import block, pin
from civic import (Wall, letters, taper, planter, GOLD, GLASS, INK, IVORY, STONE,
                   BROWN, SHADOW)

BRICK = '#9e4235'
CLAY = '#bc5d43'
OXIDE = '#80393a'
SLATE = '#374559'
RIDGE = '#526580'
RUBY = '#9e2340'
OAK = '#965036'


def bricks(wall, x, low, width, height):
    """A scattering of sun-faded headers and darker courses."""
    for row in range(0,height-12,17):
        for n in range(max(1,width//165)):
            dx = (row**2*31+n*133+low) % (width-27)
            wall.tile(x+dx-width/2+13, low+row+6, .6, 23, 10, CLAY if (n+row)%3 else OXIDE)


def crest(wall, x, y, z, r):
    """Enamel and brass school shield inset with a cedar."""
    for inset, paint in ((0,GOLD), (6,RUBY)):
        w = r-inset
        wall.panel([(x,y-w*1.2),(x+w*.88,y-w*.58),(x+w,y+w*.8),
                    (x,y+w),(x-w,y+w*.8),(x-w*.88,y-w*.58)],z+inset,paint,7)
    for i in range(3):
        level = y+r*(.23-i*.33)
        size = r*(.29+i*.11)
        wall.panel([(x-size,level),(x+size,level),(x,level+.5*r)],z+7+i,IVORY)
    wall.tile(x,y-.56*r,z+7,.13*r,.25*r,GOLD)


def walkway():
    part('School steps, lamp boxes and memorial stones')
    for i in range(4):
        end = 469-30*i
        block((0,i*14+7,(end+245)/2), (318,14,end-245), '#b8a58c')
        block((0,i*14+12,end), (321,5,5), IVORY)
    for s in (-1,1):
        x = s*152
        for z,h in ((337,139),(451,88)):
            block((x,h/2,z), (37,h,38), BRICK)
            block((x,h,z), (47,10,48), STONE)
        for y in (70,117):
            pin((x,y,325),(x,y-49,445),4,INK)
        for z in (357,388,419):
            pin((x,0,z),(x,117-.4*(z-325),z),2.5,INK)
        planter(s*238,0,300,SLATE,'#de4662')
    wall = Wall(0,301)
    wall.door(0,56,157,OAK)
    wall.arch(0,256,17,90,25,[STONE,IVORY],GLASS[0],15)
    wall.block(0,258,20,185,8,8,GOLD)
    for s in (-1,1):
        wall.block(s*102,156,13,29,200,30,STONE)
        wall.block(s*102,252,19,44,17,31,IVORY)
        wall.light(s*139,222)


def academy():
    part('Classrooms and cut stone window bays')
    block((0,314,-61), (798,628,546), BRICK)
    for y,h,w,d,paint in (
        (26,52,819,567,'#ae8f74'),(58,15,837,579,STONE),(310,20,807,554,OXIDE),
        (325,13,818,566,STONE),(592,20,811,557,OXIDE),
        (611,11,831,578,STONE),(624,15,854,593,IVORY),
    ):
        block((0,y,-61), (w,h,d), paint)
    for side, depth, centres, ends in (
        (0,212,(-293,293),(-381,381)), (2,334,(-281,-94,94,281),(-381,381)),
        (-1,399,(-233,-61,111),(-315,193)), (1,399,(-111,61,233),(-193,315)),
    ):
        wall = Wall(side,depth)
        for x in ends:
            wall.block(x,321,6,38,541,21,OXIDE)
            wall.block(x,324,17,46,19,19,IVORY)
            wall.block(x,569,17,46,39,19,STONE)
            wall.block(x,301,14,17,465,9,CLAY)
        for i,x in enumerate(centres):
            for y in (188,457):
                wall.window(x,y,118,161,IVORY,3,(1 if (i*3+y)%2 else 0))
                wall.block(x,y-15,13,118,4,4,IVORY)
                wall.block(x,y+92,11,19,22,16,IVORY)
            bricks(wall,x,72,162,509)
        for x in ((-190,0,190) if side==2 else [sum(ends)/2-86,sum(ends)/2+86] if side else []):
            wall.line((x,5,14),(x,601,14),5,BROWN,6)
            for y in (89,274,510):
                wall.block(x,y,13,16,5,16,STONE)
    part('Slate roof and paired chimneys')
    taper(0,-61,(630,870,614),(827,566,14),SLATE)
    for s in (-1,1):
        for i in range(1,13):
            y = 630+i*15.5
            z = -61+s*(307-(y-630)*300/197)
            w = 870-(y-630)*304/197
            block((0,y,z),(w,3,4),RIDGE)
        for y,h,w,d,paint in (
            (774,206,78,107,BRICK),(852,22,92,118,OXIDE),(874,21,106,128,STONE),
            (892,15,85,102,SLATE),
        ):
            block((s*348,y,-118), (w,h,d), paint)
        for z in (-146,-90):
            pin((s*348,897,z),(s*348,926,z),18,CLAY)
    block((0,828,-61),(583,11,22),RIDGE)


def entrance():
    part('Projecting entrance and stepped parapet')
    block((0,365,192),(351,730,218),BRICK)
    front = Wall(0,301)
    for s in (-1,1):
        x = s*167
        for y,h,w,d,paint in (
            (39,78,48,157,STONE),(406,672,38,144,OXIDE),(388,41,50,167,IVORY),
            (702,33,49,167,IVORY),(768,90,38,144,BRICK),(812,12,53,163,STONE),
        ):
            block((x,y,248), (w,h,d), paint)
        taper(x,248,(818,45,154),(841,7,36),SLATE)
        front.block(x,560,21,21,231,8,CLAY)
        front.block(x,560,27,11,236,6,STONE)
        # Long split-tail pennants either side of the auditorium.
        x = s*109
        front.line((x-31,648,21),(x+31,648,21),3,GOLD)
        front.panel([(x-23,475),(x,501),(x+23,475),(x+23,648),(x-23,648)],24,RUBY,6)
        front.tile(x,629,25,46,7,GOLD)
        crest(front,x,581,26,19)
    for y,w in ((748,309),(782,245),(816,173),(850,104)):
        front.block(0,y,-48,w,37,95,BRICK)
        front.block(0,y+17,-48,w+12,10,111,STONE)
    for y,h,w,d,paint in (
        (386,14,304,36,STONE), (421,54,297,32,SLATE), (455,14,313,41,IVORY),
        (692,10,296,31,STONE), (723,52,293,25,OXIDE), (754,14,302,30,IVORY),
    ):
        front.block(0,y,9,w,h,d,paint)
    letters('HIGH SCHOOL',0,421,328,265,28,'#ffdc8d')
    letters('CEDAR VALLEY',0,723,325,242,23,IVORY)
    front.window(0,537,128,127,IVORY,4,1,False)
    front.arch(0,603,12,68,11,[STONE,IVORY],keys=9)
    front.block(0,602,14,145,7,8,STONE)
    crest(front,0,801,12,38)
    walkway()


def build():
    academy()
    entrance()
