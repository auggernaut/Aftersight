"""Cedar Valley's shopkeepers share a building tradition, not a shop display.
All dimensions in centimetres. A recessed display is 70 cm deep.
"""
from math import cos, sin, pi, atan2, hypot
import bpy
from model import mesh, part, box, rod
from pickup import xyz, block, pin

INK = '#21343b'
CREAM = '#ffe7b7'
GOLD = '#edab4e'
LAMP = '#ffed9d'
BRASS = '#a76a34'
SHADE = '#38262b'
BRICK = '#bc5f40'
SILL = '#dbaf83'
COPPER = '#609283'
WOOD = '#a7512e'
TAR = '#423b41'
PANE = '#436786'


def label(text, x, y, z, w, h, color=CREAM, italic=0):
    """A painted bank of lettering. Use Blender's built-in face outlines."""
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body = text
    curve.size = 1
    curve.resolution_u = 3
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.space_character = 1.14
    curve.shear = italic
    curve.fill_mode = 'FRONT'
    letters = bpy.data.objects.new(text, curve)
    bpy.context.scene.collection.objects.link(letters)
    data = bpy.data.meshes.new_from_object(letters)
    bounds = list(zip(*(v.co for v in data.vertices)))
    def along(a, i):
        return (a-min(bounds[i]))/(max(bounds[i])-min(bounds[i]))-.5
    pts = [xyz(x+w*along(p.co.x, 0), y+h*along(p.co.y, 1), z) for p in data.vertices]
    mesh(pts, [list(f.vertices) for f in data.polygons], color).name = text
    bpy.data.objects.remove(letters, do_unlink=True)
    bpy.data.meshes.remove(data)
    bpy.data.curves.remove(curve)


def arch(x, y, z, radius, rise, band, color, count=14):
    ring = []
    for i in range(count+1):
        t = pi*i/count
        ring += [xyz(x+r*cos(t), y+h*sin(t), z+d) for r,h,d in (
            (radius, rise, 0), (radius+band, rise+band, 0),
            (radius+band, rise+band, -13), (radius, rise, -13))]
    faces = []
    for i in range(0,count*4,4):
        for j in range(4):
            a, b = i+j, i+(j+1)%4
            faces.append((a,b,b+4,a+4))
    mesh(ring, faces, color)


def beam(x1, y1, x2, y2, z, depth, width, color):
    box(xyz((x1+x2)/2, (y1+y2)/2, z), xyz(hypot(x2-x1,y2-y1), width, depth),
        color, rotation=(0,0,atan2(y2-y1,x2-x1)))


def course(h, depth, rise, col):
    block((0,h,-40),(780+2*depth,rise,680+2*depth),col)


def shell(h, wall, trim, doors, title, width=626, height=49, italic=0):
    part('Masonry and the delivery entrance')
    block((0,h/2,-75),(780,h,610),wall)
    block((0,(h+310)/2,265),(780,h-310,70),wall)
    block((0,22,-76),(795,44,620),'#75655f')
    for x in [-315, -178, 206, 330]:
        block((x,161,-385),(95,165,12),INK)
        block((x,164,-393),(78,143,5),PANE)
        block((x,184,-398),(95,9,10),CREAM)
        block((x,76,-393),(114,12,24),SILL)
    block((0,120,-386),(142,240,14),SHADE)
    block((0,112,-395),(121,224,8),trim)
    for x in [-43,0,43]:
        block((x,156,-402),(33,85,8),PANE)
    block((0,245,-410),(176,13,84),INK)
    course(320,11,17,trim)
    course(310,8,6,GOLD)
    for sign in [-1,1]:
        for d in [-365,283]:
            block((sign*380,h/2,d),(30,h,36),trim)
            block((sign*380,37,d),(44,74,51),SILL)
            block((sign*380,295,d),(47,18,48),CREAM)
        for level in range(0,h-200,334):
            for side in (-240,-43,149):
                def sidebox(y, z, a, b, c, col):
                    block((sign*(390+c),level+y,z),(14,a,b),col)
                sidebox(176,side,161,121,3,trim)
                sidebox(176,side,140,102,7,PANE)
                sidebox(177,side,146,7,14,CREAM)
                sidebox(207,side,8,115,14,CREAM)
                sidebox(95,side,17,140,13,SILL)
                sidebox(261,side,15,138,13,SILL)
        pin((sign*345,20,-405),(sign*345,h,-405),7,'#637277')
    part('Shop windows and recessed door')
    block((0,157,231),(740,310,5),SHADE)
    block((0,8,296),(744,16,135),SILL)
    for x in [-360,-77,77,360]:
        block((x,156,274),(23,312,89),trim)
        block((x,48,281),(34,96,85),doors)
        block((x,185,321),(6,179,7),GOLD)
        block((x,286,304),(39,25,42),doors)
    block((0,143,249),(127,265,26),doors)
    block((0,168,264),(106,176,6),INK)
    block((0,169,268),(92,163,4),PANE)
    block((0,44,265),(95,42,7),trim)
    block((0,213,272),(97,7,7),doors)
    pin((46,104,276),(46,151,276),3,GOLD)
    block((0,12,355),(155,24,78),CREAM)
    block((0,7,408),(174,14,39),SILL)
    block((0,169,271),(69,28,5),INK)
    label('OPEN',0,169,276,53,15,LAMP)
    for x in [-218,218]:
        block((x,33,279),(254,57,81),trim)
        block((x,35,320),(232,34,6),doors)
        block((x,60,291),(272,9,90),SILL)
        for a in [-93,0,93]:
            block((x+a,262,288),(5,55,6),GOLD)
            block((x+a,256,269),(5,43,6),GOLD)
            rod(xyz(x+a,217,268),xyz(x+a,245,268),.021,BRASS,9,.006)
            pin((x+a,214,268),(x+a,218,268),16,LAMP,10)
    part('Framed fascia and gilded lettering')
    block((0,367,314),(804,99,41),trim)
    block((0,368,337),(776,81,8),GOLD)
    block((0,368,342),(766,74,6),doors)
    label(title,0,368,347,width,height,CREAM,italic)
    for s in [-1,1]:
        pin((350*s,368,346),(350*s,368,353),15,BRASS,8)
        pin((350*s,368,353),(350*s,368,355),10,LAMP,8)
    course(424,26,17,SILL)
    course(435,18,7,CREAM)


def canvas(color, stripe, full=False):
    part('Sloping sailcloth and scalloped hems')
    for x,w,n in [(0,770,19)] if full else [(-219,277,9),(219,277,9)]:
        for j in range(n):
            p=x-w/2+w/n*(j+.5)
            col = color if j%2==0 else stripe
            box(xyz(p,284,377),xyz(w/n+.1,7,151),col,rotation=(.37,0,0))
            block((p,248,446),(w/n,20,7),col)
            # Silhouette of the scallop, shaded piping along the lower edge.
            arc = [xyz(p-w/n*.5*cos(i*pi/6),238-9*sin(i*pi/6),450) for i in range(7)]
            mesh(arc,[list(range(7))],col)
        for end in [x-w*.47,x+w*.47]:
            pin((end,203,315),(end,254,440),3,BRASS,5)


def cornice(h, color):
    part('Limestone caps, drains and shadow bands')
    course(h-20,12,22,INK)
    course(h-7,26,15,color)
    course(h+6,32,10,GOLD)
    course(h+17,36,13,INK)
    block((0,h+24,-40),(757,8,643),TAR)
    for j in range(-10,11):
        block((j*37,h-24,319),(20,27,20),CREAM)
    for s in [-1,1]:
        block((s*398,h+29,-40),(24,31,716),color)
    block((0,h+29,-385),(786,33,30),color)


def parlor(x, y, trim, color, w=156):
    block((x,y,306),(w+19,187,20),trim)
    block((x,y,317),(w,167,5),INK)
    for s in [-1,1]:
        block((x+s*w*.24,y-23,321),(w*.43,111,6),color)
        block((x+s*w*.24,y+56,321),(w*.43,42,6),'#91b7c2')
        block((x+s*w*.48,y,329),(8,169,16),CREAM)
    block((x,y,326),(7,162,12),CREAM)
    block((x,y+33,327),(w,8,16),CREAM)
    block((x,y-96,322),(w+45,19,55),SILL)
    block((x,y+96,317),(w+38,13,34),SILL)


def stack(x, h, z, color):
    block((x,h+46,z),(75,152,84),color)
    for y in [98,132]:
        block((x,h+y,z),(91,14,96),SILL)
    for d in [-18,18]:
        pin((x+d,h+134,z),(x+d,h+172,z),14,WOOD,8)
        pin((x+d,h+168,z),(x+d,h+177,z),17,BRICK,8)
