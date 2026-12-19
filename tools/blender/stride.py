"""Stride, an articulated courier. Dimensions in cm, forward is +Z."""
from math import sin, cos, tau
import bpy
from mathutils import Vector
from model import part, mesh
from pickup import block, line, pin, surface, turned, xyz

CORAL = '#fa5236'
SUN = '#ff8556'
RED = '#ab2b32'
CHERRY = '#691e30'
IVORY = '#fff4d5'
SAND = '#dec3a2'
INK = '#121729'
CARBON = '#283046'
SLATE = '#434d68'
STEEL = '#8babc4'
GLASS = '#0a1327'
ICE = '#59eeff'
LIME = '#fffabb'


def casing(cx, sections, sides=12, power=.82):
    """Sections are (height, half width, rear, front, band enamel)."""
    def squircle(v):
        return abs(v)**power * (-1 if v < 0 else 1)
    outline = [(squircle(sin(tau*i/sides)), squircle(cos(tau*i/sides))) for i in range(sides)]
    rows = [[(cx + w*x, y, (a+b + z*(b-a))*.5) for x,z in outline]
            for y,w,a,b,_ in sections]
    surface(rows, [r[4] for r in sections[1:]])


def hinge(s, x, y, z, radius, width, enamel=CORAL):
    turned((s*x, y, z), s, [(-width,radius*.78,None), (-width*.86,radius,INK),
           (width*.7,radius,CARBON), (width,radius*.85,SLATE), (width+.15,radius*.62,INK),
           (width+.28,radius*.44,enamel), (width+.42,radius*.24,INK)], 10)


def head():
    part('Head')
    # Continuous dark faceplate framed by a temple hoop and a ceramic crown.
    casing(0, [(151,4.4,-4,8,None),(153,7,-7.2,10.6,CARBON),(157,8.8,-9,11.6,INK),
               (165,10,-10,12.3,GLASS),(168,10,-10,12.1,'#18253e'),
               (171,9.8,-9.6,11,'#243554'),(172,9.6,-9,10.7,INK),
               (175,8,-7,9,CORAL),(177.6,5,-4,6,SUN),(178,3,-2,4,IVORY)],16,.77)
    casing(0, [(154,6.8,-8,1,None),(158,9.2,-10.6,2,RED),(165,10.5,-11.4,2,CORAL),
               (170,10.1,-10.4,2,CORAL),(173,9,-9,3,SUN)],12)
    for s in (-1,1):
        # A thin luminous sweep returns up both temples, under smoked glass.
        line([(0,164.5,12.38),(s*4.9,164.7,11.83),(s*7.8,165.1,9.75),
              (s*9.4,166,6.5)],.42,ICE,5)
        line([(s*3.6,164.7,12.22),(s*5.3,164.82,11.7)],.42,'#e9ffff',5)
        line([(s*9.9,169,5.3),(s*8.8,172.2,6.1),(s*5,174.4,8.5),(0,175,9.1)],.5,IVORY)
        line([(s*9.5,159,3),(s*8.5,156,5),(s*6,154,8.5)],.55,CORAL)
        hinge(s,9.5,163,1,3.95,1.55,IVORY)
        for y in (159,161,163):
            block((s*7.45,y,-8.5),(1.4,.65,1.5),CHERRY)
    line([(-3.3,169.6,11.4),(-.8,170.1,11.5),(3,170.5,11.1)],.23,'#56799d',4)


def trunk():
    part('Pelvis')
    casing(0, [(84,8,-5,6,None),(89,14.8,-9,9,INK),(96,15.7,-10,9.5,CARBON),
               (99,15.5,-9.5,10,RED),(103,14,-9,9,CORAL),(104,12,-7,8,SUN)])
    for s in (-1,1):
        hinge(s,10.5,92,0,6.3,5.3)
        block((s*10.8,100,6.4),(4.8,4,3.8),IVORY,1,1)
    block((0,99,9.5),(10,6,1.7),INK,.8,1)
    for x in (-2.5,0,2.5):
        block((x,99,10.45),(1.5,1,.35),ICE)
    part('Spine')
    casing(0, [(101,10,-7,7,None),(106,11.7,-7.7,8,INK),(116,11,-7,8,CARBON),
               (124,14,-9,9,INK),(129,14,-9,9,SLATE)],10)
    for i in range(3):
        y = 105+5*i
        casing(0, [(y,10,-7,7,None),(y+2.1,11,-8.1,8.6,SLATE),
                   (y+3.5,10.5,-8.1,8.6,CARBON)], 10)
    for s in (-1,1):
        pin((s*10,103,-3.5),(s*15,123,-6),1.5,STEEL)
        pin((s*12,112,-4.5),(s*15,123,-6),2.1,INK)
        line([(s*9,102,5),(s*13,112,2),(s*15,123,2)],.82,RED)
    # Deep sternum, scalloped shoulder sockets and a swept breastplate.
    casing(0, [(117,10.5,-7,9,None),(120,14.4,-9,10,CHERRY),
               (123,15,-10,11,RED),(132,18.1,-11.3,13.3,CORAL),
               (137,19.3,-11.4,13.4,CORAL),(141,19.7,-11,12.4,SUN),
               (145,16,-10,8.5,CORAL),(147.5,10,-8,6,IVORY)],16,.8)
    for s in (-1,1):
        line([(0,128,13),(s*7,129.5,12.3),(s*14,132,9.4),(s*17.8,135,6)],.7,CHERRY)
        line([(0,129,13.16),(s*7,130.5,12.55),(s*14,133,9.47),(s*17.8,136,6)],.46,IVORY)
        line([(s*6,145,8),(s*11,141,10.94),(s*14.6,138,9.65)],.46,IVORY)
    block((0,136.8,13.2),(8.2,3.5,1.2),INK,.58,2)
    block((0,136.8,13.91),(5.9,.92,.3),ICE)
    for y,color in [(146,INK),(148,STEEL),(149,INK),(151,CARBON),(153,SLATE)]:
        pin((0,y,0),(0,y+2.6,0),5.7 if y!=148 else 6.2,color,12)

    # An insulated delivery pack with two clasps and a power indicator.
    block((0,129,-11.4),(25,29,7),INK,3,2)
    block((0,128,-16),(28,28,12),IVORY,3.5,3)
    block((0,136,-16),(28.5,7,12.5),CORAL,2.6,2)
    block((0,132.5,-16),(28.5,1.3,12.5),INK,.5,1)
    for s in (-1,1):
        block((s*9,132.4,-22.1),(3,6,1.6),CARBON,.55,1)
        block((s*9,132.4,-23),(2,2,.4),STEEL)
    block((0,123,-22),(14,5,1),CARBON,.4,1)
    for x in (-4,0,4):
        block((x,123,-22.55),(2.6,1.35,.3),ICE)


def arm(s, side):
    x = 23*s
    part('Shoulder'+side)
    hinge(s,20,138,0,7.1,6.8)
    casing(x, [(132,6,-6,6,None),(135,7.9,-8,8,SAND),(142,7.8,-8,8,IVORY),
               (145,6,-6.2,6.2,IVORY),(146.5,3,-3.5,3.5,IVORY)],10)
    hinge(s,29.6,138,0,3.4,1.15,ICE)
    casing(24*s, [(111,3.5,-3,3,None),(115,5,-5,4,INK),(124,5.7,-5.5,5.2,CARBON),
                   (126,5.7,-5.4,5,RED),(132,5.9,-5.1,5,CORAL),(134,5,-4.5,4.5,SUN)],10)
    pin((s*26,113,2.3),(s*27,124,4),1,STEEL,6)
    part('Elbow'+side)
    hinge(s,24,110,0,4.7,4.8)
    casing(s*24.6, [(85,3.2,-2,5,None),(87,3.8,-3,6,INK),(89,4,-3,6,IVORY),
                     (97,5.3,-5,6.6,CORAL),(103,5.6,-6,6,SUN),
                     (106,5,-5,5,RED),(109,3.8,-3,3,CARBON)],10)
    pin((s*28.4,90,2),(s*30.2,102,1),.8,CHERRY,6)
    pin((25*s,82,2),(25*s,86,2),3.2,SLATE)
    # Five individually articulated-looking fingers, held in a relaxed grip.
    block((s*25,79,2.6),(5,8,8.7),CARBON,1.8,2)
    block((s*27,79.2,2.6),(2.2,7,8),IVORY,1,1)
    for j in range(4):
        z = 5.7 - j*2.1
        end = 70.5 + (1,.3,.9,1.9)[j]
        pin((25*s,76,z),(24.8*s,end+1,z),.91,INK,6)
        pin((24.9*s,end+2,z),(23*s,end-1,z+.35),.84,SLATE,6)
        pin((26.1*s,75.6,z),(26.1*s,end+2,z),.51,STEEL,5)
    line([(s*24,81,6),(s*23.4,78,8.5),(s*21.8,74.5,8)],1.55,INK,6)


def leg(s, side):
    x = s*10.5
    part('Thigh'+side)
    casing(x, [(52,4.4,-4,5,None),(57,6.4,-5,6.2,CARBON),
               (62,6.6,-6,7.9,RED),(65,6.9,-6.2,8.3,SUN),
               (78,7.9,-8,9.1,IVORY),(82,7.9,-8.3,9,IVORY),
               (86,7,-6.4,7,SAND),(91,5.2,-5,5,INK)])
    line([(s*16,58,0),(s*17.1,67,-1),(s*18.3,78,-1),(s*17,85,-1)],1,SLATE)
    pin((x,53,-3.7),(x,75,-8.3),1.6,INK,6)
    pin((x,62,-5.5),(x,82,-9.1),2.1,CARBON,8)
    part('Knee'+side)
    hinge(s,10.5,51,0,6.4,6.4,IVORY)
    block((x,51,6),(9.5,10,4),CORAL,1.8,2)
    block((x,52,8.1),(5.6,1.1,.4),IVORY)
    casing(x, [(12,3,-3,3,None),(18,4.2,-4,4.5,INK),(29,5,-6.2,5.3,SLATE),
               (39,6.4,-8.4,6,INK),(45,5.6,-6,5.6,CARBON),(49,3.5,-3.5,4,SLATE)],10)
    casing(x, [(15,3.4,-.8,5,None),(17,4.2,-1.1,6.2,RED),(33,5.7,-1.4,8,CORAL),
               (41,6.3,-2.5,8.1,SUN),(45,5.1,-2.2,7.5,CORAL)],10)
    for a in (-1,1):
        pin((x+a*2.7,12,-3),(x+a*3.5,38,-7.2),1,STEEL,6)
        pin((x+a*3.3,27,-5.8),(x+a*3.5,40,-7.2),1.7,CARBON,6)
    part('Ankle'+side)
    hinge(s,10.5,10,0,4.8,5.2)
    casing(x, [(0,5.9,-7,17,None),(1,6.35,-7.5,18,INK),(3,6.35,-7.5,18,CARBON),
               (4,6.25,-7.4,18,IVORY),(6,6.05,-7,17.2,CORAL),
               (8,5.8,-6.5,11.6,RED),(10,4.7,-4.6,6,INK)],12,.65)
    line([(x-4.1,7,11),(x,7.7,13.4),(x+4.1,7,11)],.65,IVORY,5)


def rig():
    # Parent each physical plate to its joint. The artist can pose the rig
    # directly. The exporter bakes the same assignments into a single skin.
    bones = [('Pelvis',None,(0,92,0),(0,103,0)),
             ('Spine','Pelvis',(0,103,0),(0,146,0)),
             ('Head','Spine',(0,151,0),(0,175,0))]
    for s, side in [(-1,'R'), (1,'L')]:
        bones.extend([
            ('Shoulder'+side,'Spine',(s*23,138,0),(s*24,110,0)),
            ('Elbow'+side,'Shoulder'+side,(s*24,110,0),(s*25,84,2)),
            ('Thigh'+side,'Pelvis',(s*10.5,92,0),(s*10.5,51,0)),
            ('Knee'+side,'Thigh'+side,(s*10.5,51,0),(s*10.5,10,0)),
            ('Ankle'+side,'Knee'+side,(s*10.5,10,0),(s*10.5,3,15))])
    data = bpy.data.armatures.new('Stride')
    armature = bpy.data.objects.new('Stride joints',data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    for name,parent,start,end in bones:
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = [Vector((x,-z,y))*.01 for x,y,z in (start,end)]
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        matrix = obj.matrix_world.copy()
        obj.parent = armature
        obj.parent_type = 'BONE'
        obj.parent_bone = obj.users_collection[0].name
        obj.matrix_world = matrix


def build():
    trunk()
    head()
    for s, side in [(-1,'R'),(1,'L')]:
        arm(s,side)
        leg(s,side)
    rig()
