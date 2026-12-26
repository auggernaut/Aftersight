"""Maple Avenue. A blue clapboard cottage, clay tiles and a porch swing.

All house measurements are centimetres. The shared wall tools work in a
local frame so that the joinery wraps around bays, gables and rear windows.
"""
from math import sin, cos, pi, atan2, hypot
from mathutils import Euler
from model import mesh, box, rod, part, ball
from pickup import xyz, block, pin

IVORY = '#fff0c8'
SHADE = '#caa87f'
DARK = '#423435'
BRASS = '#efa83c'
BRICK = '#ac5443'
STONE = '#9e8d79'
OAK = '#aa633a'
GLASS = ['#234968', '#436786', '#628caa', '#91b7c2']


class Wall:
    """Local +Z points out from the wall, local X runs along its length."""

    def __init__(self, x=0, z=0, angle=0):
        self.x, self.z, self.angle = x, z, angle
        self.c, self.s = cos(angle), sin(angle)

    def at(self, x, y, z):
        return xyz(self.x + self.c*x + self.s*z, y, self.z - self.s*x + self.c*z)

    def block(self, x, y, z, w, h, d, color, slope=0):
        rotation = Euler((0, self.angle, slope), "ZYX").to_matrix().to_euler()
        box(self.at(x, y, z), xyz(w, h, d), color, rotation=rotation)

    def relief(self, x, y, z, w, h, d, color):
        """Applied trim. Omit the reverse side embedded in the wall."""
        vertices = [self.at(x+u*w/2,y+v*h/2,z+t*d/2) for t in (-1,1)
                    for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
        mesh(vertices, [(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], color)

    def polygon(self, points, color):
        mesh([self.at(*p) for p in points], [tuple(range(len(points)))], color)

    def circle(self, x, y, z, radius, depth, color, sides=16):
        vertices = [self.at(x+radius*cos(i*2*pi/sides), y+radius*sin(i*2*pi/sides), d)
                    for d in (z,z+depth) for i in range(sides)]
        faces = [(i, (i+1)%sides, (i+1)%sides+sides, i+sides) for i in range(sides)]
        mesh(vertices, faces+[tuple(range(sides,2*sides))], color)

    def beam(self, x1, y1, x2, y2, z, w, d, color):
        self.block((x1+x2)/2, (y1+y2)/2, z, hypot(x2-x1,y2-y1), w, d,
                   color, atan2(y2-y1,x2-x1))

    def siding(self, x, w, base, top, colors, step=19):
        # A folded shadow lip on each horizontal course of painted wood.
        n = max(1, round((top-base)/step))
        for i in range(n):
            y = base + (top-base)*i/n
            next_y = base + (top-base)*(i+1)/n
            left, right = x-w/2, x+w/2
            color = colors[(i*7 + i//3 + 1) % len(colors)]
            self.polygon([(left,y,2),(right,y,2),(right,next_y,.2),(left,next_y,.2)], color)
            self.polygon([(left,y,0),(right,y,0),(right,y,2),(left,y,2)], DARK)

    def window(self, x, y, w, h, trim=IVORY, reveal=DARK, lights=2,
               shutters=None, curtain=False, head=True):
        p = self.relief
        l, r, b, t = x-w/2, x+w/2, y-h/2, y+h/2
        p(x,y-2,2,w+18,h+19,4,reveal)
        p(x,y,5,w+10,h+10,6,trim)
        p(x,y,8,w,h,3,reveal)
        # A cool upper sash, reflections of trees and the darker room below.
        for i, col in enumerate(GLASS):
            yy = b+4 + (h-8)*i*.25
            self.polygon([(l+4,yy,10),(r-4,yy,10),
                          (r-4,yy+(h-8)/4,10),(l+4,yy+(h-8)/4,10)], col)
        if curtain:
            for side in (-1, 1):
                xx = x+side*(w/2-4)
                inset = -side*w*.19
                points = [(xx,b+4,10.5),(xx+inset*.6,b+4,10.5),
                          (xx+inset*.28,y-h*.17,10.5),(xx+inset,t-4,10.5),(xx,t-4,10.5)]
                self.polygon(points if side == -1 else points[::-1], '#fedba4')
        for i in range(1, lights):
            p(l+4+(w-8)*i/lights,y,11,4,h-5,4,trim)
        p(x,y+1,11,w,5,5,trim)
        if head:
            p(x,t+6,9,w+22,8,18,trim)
            p(x,t+11,10,w+27,4,22,reveal)
        p(x,b-6,10,w+24,8,22,trim)
        if shutters:
            for sign in (-1,1):
                sx = x + sign*(w/2+25)
                p(sx,y,6,30,h+8,6,shutters[0])
                p(sx,y,10,23,h-4,3,shutters[1])
                for yy in (-.33,0,.33):
                    p(sx,y+h*yy,13,29,6,5,shutters[0])

    def entry(self, x, floor, paint, inset, casing=IVORY):
        p = self.relief
        y = floor
        p(x,y+111,4,125,224,8,DARK)
        p(x,y+109,8,118,222,9,casing)
        p(x,y+108,13,99,216,3,DARK)
        p(x,y+107,15,91,210,4,paint)
        p(x,y+223,12,137,7,20,casing)
        for xx in (-20,20):
            p(x+xx,y+55,17,34,84,2,inset)
            p(x+xx,y+54,19,27,75,3,paint)
        p(x,y+154,18,73,88,4,inset)
        p(x,y+154,21,65,78,3,GLASS[1])
        p(x,y+173,23,65,38,2,GLASS[2])
        p(x,y+154,25,71,5,4,casing)
        for xx in (-11,11):
            p(x+xx,y+154,25,3,82,5,casing)
        p(x+36,y+98,21,8,22,6,DARK)
        self.circle(x+36,y+98,21,5,9,BRASS,8)
        p(x,y+4,22,112,8,18,SHADE)
        p(x,y+2,48,81,3,35,'#765349')
        p(x,y+4,48,68,2,25,'#c69668')
        self.lamp(x+77,y+168)

    def lamp(self, x, y):
        self.block(x,y,9,14,25,16,DARK)
        self.block(x,y,22,17,24,16,'#ffdc86')
        for i in (-1,1):
            self.block(x,y+i*13,22,23,5,21,DARK)
        self.block(x,y+18,22,14,6,14,BRASS)

    def roof(self, x, half, back, front, bottom, peak, colors, trim=IVORY,
             gable=None, tails=False, valley=None):
        """A projecting gable ends diagonally where it meets the main roof."""
        eave = back if valley is None else valley
        if gable:
            self.polygon([(x-half,bottom,.1),(x+half,bottom,.1),(x,peak,.1)],gable)
            if valley is None:
                rear = back+28
                self.polygon([(x,peak,rear),(x+half,bottom,rear),(x-half,bottom,rear)],gable)
        length = hypot(half,peak-bottom)
        steps = max(4, round(length/35))
        for side in (-1,1):
            outer = x+side*half
            deck = [self.at(xx, yy+dy, zz)
                    for xx,yy,rear in [(outer,bottom,eave),(x,peak,back)]
                    for dy,zz in [(-9,rear),(-9,front),(9,front),(9,rear)]]
            faces = [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
            mesh(deck,faces if side == -1 else [f[::-1] for f in faces],colors[0])
            self.beam(outer,bottom-6,x,peak-6,front,16,12,trim)
            if valley is None:
                self.beam(outer,bottom-6,x,peak-6,back,16,12,trim)
            self.block(outer,bottom-2,(eave+front)/2,13,21,front-eave+16,colors[1])
            for j in range(steps):
                t, t2 = j/steps, (j+1)/steps
                x1, x2 = outer-side*half*t, outer-side*half*t2
                y1, y2 = bottom+(peak-bottom)*t+13, bottom+(peak-bottom)*t2+10
                col = colors[2 + (j*7) % (len(colors)-2)]
                z1, z2 = eave-8+t*(back-eave), eave-8+t2*(back-eave)
                points = [(x1,y1,z1),(x1,y1,front+8),(x2,y2,front+8),(x2,y2,z2)]
                self.polygon(points if side == -1 else points[::-1], col)
                lip = [(x1,y1-5,z1),(x1,y1-5,front+8),(x1,y1,front+8),(x1,y1,z1)]
                self.polygon(lip if side == -1 else lip[::-1], colors[0])
            if tails:
                for z in range(back+28,front-15,77):
                    self.block(outer-side*29,bottom-12,z,54,13,11,trim,
                               -side*atan2(peak-bottom,half))
        self.block(x,peak+9,(back+front)/2,22,15,front-back+27,colors[1])


def cottage_shell(w, rear, front, floor, eave, paint, trim=IVORY):
    """An ashlar base, clapboard walls, and cased corners all round."""
    z, depth = (rear+front)/2, front-rear
    block((0,floor/2,z),(2*w+4,floor,depth+4),STONE)
    block((0,floor-6,z),(2*w+12,10,depth+12),SHADE)
    block((0,(floor+eave)/2,z),(2*w,eave-floor,depth),paint[0])
    for s in (-1,1):
        Wall(s*w,z,s*pi/2).siding(0,depth,floor,eave,paint)
        for edge in (rear,front):
            block((s*w,(floor+eave)/2,edge),(12,eave-floor,12),trim)
    Wall(0,rear,pi).siding(0,2*w,floor,eave,paint)
    Wall(0,front).siding(0,2*w,floor,eave,paint)


def chimney(x,z,base,top,w=59):
    block((x,(base+top)/2,z),(w,top-base,w),BRICK)
    block((x,top-19,z),(w+8,23,w+8),'#82423d')
    block((x,top-5,z),(w+16,10,w+16),'#d49566')
    block((x,top,z),(w-15,2,w-15),DARK)
    for i in range(8):
        block((x+(-13 if i%2 else 13),top-44-i*18,z+w/2),(22,10,2),
              '#d08056' if i%3 else '#96493d')


def porch(x1,x2,rear,front,floor,entry,steps=3):
    middle, span, z = (x1+x2)/2,x2-x1,(rear+front)/2
    block((middle,floor/2-3,z),(span,floor-6,front-rear),STONE)
    block((middle,floor-9,z),(span+10,15,front-rear+8),OAK)
    for i in range(steps):
        y = floor*(steps-i)/steps
        block((entry,(y-6)/2,front+14+i*27),(143,y-6,27),STONE)
        block((entry,y-4,front+16+i*27),(149,8,29),'#e3c6a0')
    block((middle,floor-3,z),(span+9,6,front-rear+10),'#c09064')


def railing(start,end,z,base,trim=IVORY):
    w = end-start
    for h in (13,75):
        block(((end+start)/2,base+h,z),(w,7,9),trim)
    n = int(w/17)
    for j in range(n):
        block((start+w*(j+.5)/n,base+43,z),(5,59,5),trim)
    block(((end+start)/2,base+81,z),(w,5,13),OAK)


def bloom(x,y,z,size,paint,center):
    # Six folded petals, pitched up to catch light from above.
    verts = [xyz(x+sin(a)*r,y+cos(a)*r*.85+rise*.5,z-cos(a)*r*.5+rise*.85)
             for rise in (0,3) for j in range(12)
             for a in [j*pi/6] for r in [size*(.57 if j%2 else 1) if not rise else size*.32]]
    faces = [(i,(i+1)%12,(i+1)%12+12,i+12) for i in range(12)]
    mesh(verts, [f[::-1] for f in faces]+[tuple(range(23,11,-1))], [paint]*12+[center])


def flowers(x,y,z,width,pot=OAK):
    for sign in (-1,1):
        block((x+sign*width*.32,y-9,z-10),(11,8,29),DARK)
    block((x,y,z),(width,21,22),pot)
    block((x,y+10,z),(width+5,6,27),'#d79867')
    block((x,y+16,z),(width-3,10,21),'#476639')
    n = round(width/20)
    for i in range(n):
        xx = x+width*((i+.5)/n-.5)
        ball(xyz(xx,y+22+(i%3)*3,z),xyz(16,12,14),
             ('#668b40','#8da948','#4c853f')[i%3],5,3)
        bloom(xx-1,y+26+(i%3)*3,z+13,9+(i%2),
              ('#ef5357','#ffca62','#fff0b7','#ff7e74')[i%4],BRASS)


def build():
    blue = ('#5daea9','#71b9b0','#69b6ab','#64ada7','#6ab5b1')
    clay = ('#984936','#803d35','#be5d3d','#d0704c','#c76342','#cd6543')
    shutter = ('#305864','#527e77')
    part('Maple Avenue • white corner boards and blue clapboard')
    cottage_shell(340,-340,185,48,326,blue)
    for s in (-1,1):
        side = Wall(340*s,-77.5,s*pi/2)
        for dx in (-162,21,179):
            side.window(dx,190,87,134,shutters=shutter if dx == -162 else None)
        side.polygon([(-263,325,0),(263,325,0),(0,536,0)],blue[1])
        side.window(0,391,76,83,curtain=True)
    back = Wall(0,-340,pi)
    for x in (-222,0,222):
        back.window(x,201,125,131,shutters=shutter)
    front = Wall(0,185)
    front.window(-216,186,126,148,curtain=True, lights=3)
    front.entry(-60,48,'#f3aa31','#b14e32')
    part('Fired clay roof and chimney')
    Wall(340,-77.5,pi/2).roof(0,301,-712,32,300,537,clay,tails=True)
    chimney(-226,-151,390,579)
    part('Projecting garden gable and loft porthole')
    block((182,24,248),(320,48,136),STONE)
    block((182,184,248),(314,272,134),blue[0])
    garden = Wall(182,315)
    garden.siding(0,314,48,320,blue)
    for s in (-1,1):
        block((182+s*157,182,315),(12,280,12),IVORY)
        Wall(182+s*157,250,s*pi/2).window(0,186,69,134)
    garden.window(0,186,174,147,lights=4,curtain=True,shutters=shutter)
    garden.roof(0,181,-298,33,298,462,clay,gable=blue[2],valley=-134)
    garden.block(0,305,12,332,12,20,IVORY)
    for z,r,col in [(1,44,IVORY),(6,35,DARK),(11,31,GLASS[2])]:
        garden.circle(0,370,z,r,6,col,24)
    garden.block(0,370,17,66,5,4,IVORY)
    garden.block(0,370,17,5,66,4,IVORY)
    flowers(182,94,336,190)
    part('Veranda • brackets, painted rail and swing')
    porch(-340,25,185,370,48,-60)
    # Shed roof cantilevers above the porch and meets the main tiles.
    side = Wall(0,0,pi/2)
    side.beam(-399,281,-126,386,-166,15,395,clay[2])
    side.beam(-399,275,-126,380,-363,16,12,IVORY)
    for i in range(12):
        side.beam(-399,290,-126,395,-360+33*i,5,6,clay[1])
    block((-165,276,393),(405,19,16),clay[1])
    block((-160,268,351),(369,20,21),IVORY)
    for x in (-319,-146,12):
        for y,w,h in [(63,32,30),(158,17,188),(243,24,16),(254,30,8)]:
            block((x,y,351),(w,h,w),IVORY)
        for s in (-1,1):
            if -315 < x+s*54 < 20:
                front.beam(x,207,x+s*54,260,166,10,11,IVORY)
    railing(-319,-146,351,48)
    for x in (-308,-174):
        for z in (234,282):
            pin((x,82,z),(x,293,259),1.7,DARK,5)
        block((x,104,258),(7,7,55),OAK)
    block((-241,87,258),(139,10,53),OAK)
    block((-241,93,261),(129,9,43),'#f8c267')
    for y in (97,113,129):
        block((-241,y,234),(139,12,7),OAK)
    flowers(-231,94,364,121)
    part('Curbside letterbox')
    block((75,41,437),(13,82,13),OAK)
    block((75,94,438),(31,30,43),'#b53736',6,2)
    block((75,94,460),(25,25,4),'#e4543e',3,1)
    block((75,99,463),(14,4,4),IVORY)
    block((93,108,448),(4,31,4),DARK)
    block((93,121,455),(4,10,17),BRASS)

    part('Kitchen garden • sunflowers in a terracotta pot')
    rod(xyz(307,0,369),xyz(307,44,369),.022,'#c46849',10,.031,smooth=False)
    pin((307,39,369),(307,49,369),34,'#e79367',10)
    pin((307,47,369),(307,50,369),29,DARK,10)
    for u,h,v in [(284,95,370),(312,125,353),(335,84,382)]:
        pin((307,48,369),(u,h,v),2.4,'#547543',5)
        for j in (-1,1):
            a = (h-48)*.46
            ball(xyz((u+307)/2+j*9,48+a+j*5,(v+369)/2),xyz(14,7,7),
                 '#77a546',6,3,(0,.3,j*.47))
        bloom(u,h,v+3,21,'#ffbf21','#763a29')
    part('Copper chimes above the swing')
    pin((-239,229,341),(-239,267,341),2,DARK,5)
    pin((-239,228,341),(-239,235,341),18,OAK,8)
    for i in range(6):
        x,z = -239+13*sin(i*pi/3),341+13*cos(i*pi/3)
        pin((x,182+i*5,z),(x,224,z),2.2,BRASS,6)
        pin((x,222,z),(x,231,z),1,DARK,5)
    part('Garden barrel, downpipe and herb boxes')
    pin((-304,0,-385),(-304,88,-385),37,OAK,12)
    for y in (12,63,84):
        pin((-304,y,-385),(-304,y+6,-385),39,DARK,12)
    pin((-304,89,-385),(-304,91,-385),32,'#377379',12)
    pin((-304,102,-353),(-304,322,-353),6,'#7d5343')
    pin((-304,106,-353),(-304,92,-380),6,'#7d5343')
    for h in (145,225):
        block((-304,h,-352),(18,7,21),DARK)
    for x in (-222,0,222):
        for y in (104,127):
            back.block(x,y,15,142,8,33,OAK)
        back.block(x,114,18,137,21,24,'#8d4e38')
        for j in range(-3,4):
            ball(back.at(x+j*19,137+j%3*4,15),xyz(16,17,14),
                 ('#476639','#75a441','#689143')[j%3],5,3)
