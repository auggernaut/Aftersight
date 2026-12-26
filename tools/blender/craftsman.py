"""Cedar Street. A timber Craftsman with a stone chimney and shaded terrace."""
from math import pi
from model import part, rod, mesh
from pickup import block, xyz
from bungalow import (Wall, IVORY, BRASS, cottage_shell,
                      flowers, porch, railing)

MOSS = ('#506750','#66805c','#74895f','#5f7756','#6e8359')
BARK = ('#493c3b','#342f36','#70544a','#735a4f','#685049','#72544b')
HONEY = '#d29049'
CIDER = '#8c492f'
TAN = '#f1ca8b'
PINE = '#503837'
RUBBLE = ('#ab8570','#b59376','#ad8b77','#c09c76','#977466')


def masonry(x,z,w,d,low,high):
    """A fieldstone plinth, with staggered smaller stones at the corners."""
    block((x,(low+high)/2,z),(w,high-low,d),'#796056')
    rows = round((high-low)/18)
    for i in range(rows):
        h = (high-low)/rows
        split = w*(.39 if i%2 else .6)
        y = low+h*(i+.5)
        for span,offset in [(split, (split-w)/2), (w-split,split/2)]:
            block((x+offset,y,z),(span-1,h-2,d+5),RUBBLE[(i*7+int(offset))%5])
        block((x,y,z),(w+4,h-2,d-3),RUBBLE[i%5])
    block((x,high-4,z),(w+15,12,d+14),TAN)


def piers():
    part('Fieldstone piers and tapered chestnut posts')
    for x in (-328,-112,112,328):
        masonry(x,336,53,52,0,147)
        taper = [xyz(x+s*w,h,336+t*w) for h,w in [(147,21),(270,12)]
                 for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))]
        mesh(taper, [(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], HONEY)
        for h,w,ht,color in [(152,48,9,PINE),(163,44,11,CIDER),
                             (249,34,11,CIDER),(260,45,12,HONEY),(272,56,12,PINE)]:
            block((x,h,336),(w,ht,w),color)
        for sign in (-1,1):
            if abs(x+sign*82)<350:
                Wall().beam(x,202,x+sign*81,276,341,13,14,CIDER)
    for s in (-1,1):
        railing(s*220-86,s*220+86,336,48,HONEY)
        flowers(s*220,104,351,135,'#9e4f38')


def terrace():
    part('Deep terrace with a raised eyebrow over the front steps')
    porch(-370,370,195,360,48,0)
    block((0,288,336),(795,30,38),CIDER)
    block((0,301,336),(807,14,42),TAN)
    side = Wall(0,0,pi/2)
    # Swept roof with exposed rafter tails and a copper drip edge.
    side.beam(-181,360,-409,298,0,17,828,BARK[2])
    side.beam(-180,374,-407,312,0,12,837,BARK[3])
    for x in range(-400,401,50):
        side.beam(-181,380,-403,320,x,5,5,BARK[2])
        side.beam(-180,355,-418,288,x,14,12,HONEY)
    for s in (-1,1):
        side.beam(-174,361,-421,295,s*421,23,17,CIDER)
    block((0,302,406),(844,17,19),PINE)
    block((0,317,413),(855,8,11),'#6a8d7a')
    portico = Wall(0,413)
    portico.roof(0,160,-196,28,301,391,BARK,HONEY,gable=MOSS[0],valley=-58)
    portico.block(0,308,16,295,15,20,CIDER)
    portico.block(0,343,24,16,81,18,HONEY)
    for s in (-1,1):
        portico.beam(s*76,312,s*4,368,27,9,18,TAN)
    portico.circle(0,342,35,19,5,PINE,8)
    portico.circle(0,342,40,12,7,BRASS,8)
    piers()


def chairs():
    part('Slatted chairs, pottery and morning coffee')
    for s in (-1,1):
        chair = Wall(223*s,260,-s*.21)
        for side in (-1,1):
            for z in (-24,24):
                chair.block(31*side,74,z,8,51,7,CIDER)
            chair.block(31*side,105,16,8,25,7,HONEY)
            chair.block(31*side,116,0,12,6,71,CIDER)
        chair.block(0,96,0,59,11,59,HONEY)
        chair.block(0,99,0,55,12,56,'#cd6245')
        for i in range(-2,3):
            chair.block(i*12,118-2*abs(i),-29,10,74-i*i*4,7,HONEY)
        stand = Wall(148*s,264)
        stand.block(0,72,0,14,47,14,PINE)
        stand.block(0,97,0,42,7,41,HONEY)
        rod(stand.at(0,100,0),stand.at(0,113,0),.006,IVORY,8)
        stand.block(7,107,0,6,7,5,IVORY)


def truss():
    part('Half-timbering and attic vent')
    gable = Wall(0,195)
    for i in range(-8,9):
        height = 205-abs(i)*22
        gable.block(i*38,576+height/2,5,36,height,10,MOSS[i%5])
    gable.block(0,578,29,676,25,66,CIDER)
    gable.block(0,594,23,633,11,53,TAN)
    for s in (-1,1):
        gable.beam(s*373,545,0,770,24,21,51,HONEY)
        gable.beam(s*266,580,s*139,684,38,14,32,CIDER)
        gable.block(s*136,639,37,21,113,41,CIDER)
        gable.block(s*137,582,60,36,43,24,HONEY)
        gable.circle(s*137,582,73,8,6,PINE,8)
        gable.block(s*296,578,58,36,36,27,HONEY)
        gable.circle(s*296,578,73,8,6,PINE,8)
    gable.block(0,685,31,22,179,48,CIDER)
    gable.block(0,663,57,123,94,32,HONEY)
    gable.block(0,663,76,99,75,18,PINE)
    for i in range(5):
        gable.block(0,633+15*i,89,104,7,13,TAN)


def build():
    part('Forest green boards and cedar trim')
    cottage_shell(370,-360,195,48,565,MOSS,HONEY)
    front = Wall(0,195)
    front.roof(0,430,-583,92,530,789,BARK,HONEY,gable=MOSS[0],tails=True)
    truss()
    part('Leaded transoms and projecting breakfast room')
    front.entry(0,48,'#af472f','#7c302d',TAN)
    for s in (-1,1):
        front.window(s*214,178,181,137,TAN,PINE,4,curtain=True)
        front.window(s*245,462,110,138,TAN,PINE,3)
        front.block(s*245,377,6,117,9,14,CIDER)
        for t in (-1,1):
            front.block(s*245+t*57,459,11,11,164,18,HONEY)
    block((0,452,218),(311,194,53),MOSS[0])
    nook = Wall(0,244.5)
    nook.siding(0,311,359,549,MOSS)
    nook.window(0,467,252,120,TAN,PINE,6,curtain=True)
    nook.block(0,546,6,335,14,31,HONEY)
    for s in (-1,1):
        nook.block(s*153,460,2,16,167,14,HONEY)
        nook.block(s*132,385,10,26,33,15,CIDER)
        nook.block(s*46,468,15,10,137,11,HONEY)
    # Keep the terrace roof tight against the projecting bay.
    nook.block(0,366,2,333,17,24,PINE)
    part('Side bedrooms and kitchen')
    for s in (-1,1):
        side = Wall(370*s,-82.5,s*pi/2)
        for y in (182,456):
            for x in (-164,154):
                side.window(x*s,y,123,128,TAN,PINE,3,curtain=x*s<0)
        side.block(0,316,5,564,28,16,CIDER)
        side.block(0,333,7,578,9,22,HONEY)
    rear = Wall(0,-360,pi)
    for y in (183,463):
        for x in (-233,0,233):
            rear.window(x,y,145,119,TAN,PINE,3)
    rear.block(0,318,4,754,24,21,CIDER)
    rear.window(0,660,110,85,HONEY,PINE,3)
    part('Stone chimney and twin flues')
    masonry(-374,-93,71,106,0,337)
    masonry(-374,-93,61,92,337,687)
    for z in (-116,-70):
        block((-374,697,z),(37,24,37),CIDER)
        block((-374,710,z),(26,3,26),PINE)
    terrace()
    chairs()
