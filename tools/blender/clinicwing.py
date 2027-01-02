"""Valley diagnostics. Privacy glazing and a folded roof over the waiting room."""
from model import part
from pickup import block, pin, line
from civic import Wall, letters, planter, GOLD, GLASS
from clinic import JADE, LAGOON, FOAM, WHITE, SAND, CORAL, SLATE, TIMBER, curve


def shell():
    part('Limestone base and clerestory')
    block((0,175,-65), (772,350,558), WHITE)
    for y,h,w,d,paint in ((20,40,798,582,LAGOON),(45,12,810,598,JADE),(57,12,805,590,FOAM),
                          (292,16,785,566,SAND),(310,19,805,592,TIMBER),(325,12,803,588,LAGOON)):
        if y > 60:
            block((0,y,-65), (w,h,d), paint)
        else:
            # Leave a level threshold at each door. Facing the back reverses X.
            block((0,y,-65), (w,h,d-116), paint)
            for a,b in ((-w/2,-161),(55,w/2)):
                block(((a+b)/2,y,d/2-94), (b-a,h,58), paint)
            for a,b in ((-w/2,-274),(-80,w/2)):
                block(((a+b)/2,y,-d/2-36), (b-a,h,58), paint)
    # Folded roof and high corner glazing.
    peaks = ((-433,571),(-57,404),(430,530))
    def section(h1,h2):
        return [(x,y+h1) for x,y in peaks]+[(x,y+h2) for x,y in reversed(peaks)]
    wall = Wall(0,211)
    wall.panel([(-386,331),(386,331),(386,524),(-57,411),(-386,559)],1,GLASS[1],550)
    for side,depth in ((0,213),(2,340)):
        face = Wall(side,depth)
        for x in range(-377,386,47):
            y = max(404-(x+57)*.444,404+(x+57)*.259)
            face.block(x if not side else -x,(y+330)/2,2,8,y-330,11,SAND)
    wall.panel(section(-6,8),71,TIMBER,697)
    wall.panel(section(8,24),78,LAGOON,711)
    wall.panel(section(24,31),76,FOAM,706)
    for z in range(-384,269,58):
        line([(x,y+31,z) for x,y in peaks],4,JADE,4)
        for x,y in (peaks[0],peaks[-1]):
            block((x*.94,y-25,z),(53,15,12),TIMBER)
    for side,depth,h in ((-1,386,535),(1,386,509)):
        face = Wall(side,depth)
        center = -65 if side==-1 else 65
        for i in range(-2,3):
            x = center+i*107
            face.window(x,181,82,176,JADE,2,0 if i%2 else 1)
            face.block(x,(328+h)/2,2,107,h-328,7,GLASS[1])
            face.block(x-55,(325+h)/2,9,10,h-325,17,WHITE)
        for i in range(6):
            x = center+107*(i-2.5)
            face.block(x,174,32,12,237,64,TIMBER)
            face.block(x,175,59,14,196,20,WHITE)
    part('Back counter and service entry')
    back = Wall(2,344)
    for x in (-255,-84):
        back.window(x,179,137,116,JADE,3)
        for y in (87,102,117):
            back.block(x,y,12,137,6,8,SAND)
    back.door(177,4,145,SLATE,GOLD,True)
    back.block(177,2,39,192,4,88,SAND)
    back.light(75,187)
    back.block(177,237,38,253,18,107,JADE)
    for x in (76,278):
        back.line((x,170,10),(x,232,70),5,SLATE)
    for x in (-349,347):
        back.line((x,16,23),(x,332,23),7,LAGOON,8)
        for y in (65,188,279):
            back.block(x,y,21,17,8,22,JADE)


def medallion():
    part('Projecting gilt enamel sign')
    x,y = -284,434
    for h in (386,470):
        block((x,h,268), (64,17,135), SLATE)
    for z,r,paint in ((313,101,LAGOON),(322,96,GOLD),(331,90,JADE),(340,82,LAGOON)):
        pin((x,y,z-20),(x,y,z),r,paint,24)
    return Wall(0,343), x, y


def entrance(name):
    part('Public entrance')
    face = Wall(0,214)
    face.door(-53,6,157,LAGOON,WHITE,True)
    face.window(-53,235,165,46,FOAM,4,2,False)
    for x in (-153,48):
        face.light(x,181)
        face.block(x,94,7,18,128,14,SAND)
    curve(-56,305,0,7,252,257,32,'#c6b798',4)
    for x in (-163,55):
        pin((x,6,340),(x,268,318),9,LAGOON)
        pin((x,6,340),(x,27,338),15,JADE)
    curve(-51,281,261,281,266,177,38,GOLD)
    curve(-51,281,281,298,271,178,41,LAGOON)
    part('Enamel lettering')
    curve(104,233,312,390,552,72,31,LAGOON)
    curve(104,233,389,403,558,75,32,WHITE)
    letters(name,104,354,271,438,42,WHITE)
    for x in (-130,338):
        face.block(x,355,59,11,43,7,GOLD)


def flask():
    face, x, y = medallion()
    face.panel([(x-53,y-45),(x+53,y-45),(x+16,y+14),(x+16,y+52),
                (x-16,y+52),(x-16,y+14)], 14, WHITE, 9)
    face.block(x,y+53,13,51,10,19,GOLD)
    face.panel([(x-39,y-37),(x+39,y-37),(x+22,y-10),
                (x+7,y-16),(x-16,y-4)], 17, JADE)
    for a,b,r in ((-12,-22,6),(12,-28,4),(-5,10,5),(5,25,4)):
        face.line((x+a,y+b,17),(x+a,y+b,21),r,FOAM if b < 0 else JADE)


def dayroom():
    part('Privacy glass, timber screens and waiting area')
    face = Wall(0,214)
    for x,w,n in ((-274,155,2),(215,251,3)):
        face.window(x,157,w,171,LAGOON,n,2)
        for y in range(93,170,24):
            for i in range(n):
                dx = x+w*((i+.5)/n-.5)
                face.tile(dx,y,11,w/n-6,17,FOAM if y==165 else '#d2e9dc')
        face.block(x,255,33,w+24,16,84,JADE)
        face.block(x,263,33,w+28,6,89,FOAM)
        for offset in (-w/2,w/2):
            face.block(x+offset,164,49,9,184,20,TIMBER)
            face.line((x+offset,200,50), (x+offset,250,71), 4, LAGOON)
        face.block(x,69,31,w+22,11,75,WHITE)
    part('Cedar bench and planting pockets')
    for x in (132,277):
        block((x,26,336), (14,52,41), LAGOON)
        block((x,61,319), (13,74,9), LAGOON)
    for z in (321,335,349):
        block((204,50,z), (211,8,12), TIMBER)
    for y in (78,97):
        block((204,y,325), (211,15,9), TIMBER)
    for x,z in ((369,347), (-327,319), (-243,319)):
        planter(x,0,z,LAGOON,CORAL)


def build():
    shell()
    entrance('DIAGNOSTICS')
    flask()
    dayroom()
