"""Mill Street. Tapered stack, south bay and two banks of northlight glass."""
from math import atan2, cos, hypot, sin, tau
from random import Random

import bpy
from model import box, mesh, part, rod, torus
from pickup import block, line, pin, xyz

IRON = '#313842'
SLATE = '#506274'
SKY = '#91b7c2'
GLASS = '#436786'
PALE = '#f5e5ba'
GOLD = '#ffb647'
BRICK = '#af5940'
TEAL = '#205565'


# The industrial buildings share milling profiles, cast windows, and signs.
def beam(x1, y1, x2, y2, z, w, d, paint):
    box(xyz((x1+x2)/2, (y1+y2)/2, z), xyz(hypot(x2-x1, y2-y1), w, d),
        paint, rotation=(0, 0, atan2(y2-y1, x2-x1)))


def slope(x, span, z1, y1, z2, y2, depth, paint):
    box(xyz(x, (y1+y2)/2, (z1+z2)/2), xyz(span, depth, hypot(z2-z1, y2-y1)),
        paint, rotation=(-atan2(y2-y1, z2-z1), 0, 0))


def lettering(text, x, y, z, width, height, paint):
    """Convert Blender's own vector type into editable, flat sign paint."""
    curve = bpy.data.curves.new('Sign', 'FONT')
    curve.body = text
    curve.space_character = 1.13
    curve.resolution_u = 2
    obj = bpy.data.objects.new('Sign', curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    data = obj.to_mesh()
    x0, y0 = (min(v.co[i] for v in data.vertices) for i in range(2))
    dx, dy = (max(v.co[i] for v in data.vertices) for i in range(2))
    pts = [xyz(x+width*((a-x0)/(dx-x0)-.5), y+height*((b-y0)/(dy-y0)-.5), z)
           for a, b, _ in (v.co for v in data.vertices)]
    faces = [tuple(t.vertices) for t in data.polygons if t.normal.z > 0 and t.area > 1e-8]
    mesh(pts, faces, paint).name = 'Sign lettering'
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)


def bricks(half, rear, front, start, end, colors, pitch=14):
    """Break up the walls with patches of painted running bond."""
    rng = Random(12)
    verts, faces, paints = [], [], []
    for side in (-1, 1):
        for across, start_x, end_x in ((True, -half, half), (False, rear, front)):
            def world(a, y):
                if across:
                    return xyz(a, y, front+1 if side == 1 else rear-1)
                return xyz(side*(half+1), y, a)

            for row, y in enumerate(range(start, end-pitch, pitch)):
                for x in range(start_x+(row%2)*pitch, end_x-2*pitch, pitch*2):
                    if rng.random() > .32:
                        continue
                    n = len(verts)
                    verts.extend([world(x, y), world(x+2*pitch-2, y),
                                  world(x+2*pitch-2, y+pitch-2), world(x, y+pitch-2)])
                    face = tuple(range(n, n+4))
                    faces.append(face if (side > 0) == across else face[::-1])
                    paints.append(rng.choice(colors))
    mesh(verts, faces, paints).name = 'Painted brick accents'


def sash(x, y, z, w, h, side, paint, cols=3, rows=3):
    """Cast-iron sash above a projecting sill, oriented by its wall normal."""
    def panel(dx, dy, depth, width, height, thick, color):
        if side in ('left', 'right'):
            block((x+depth*(-1 if side == 'left' else 1), y+dy, z+dx),
                  (thick, height, width), color)
        else:
            block((x+dx, y+dy, z+depth*(-1 if side == 'back' else 1)),
                  (width, height, thick), color)
    panel(0, 0, 4, w+15, h+16, 10, IRON)
    panel(0, 0, 7, w+9, h+10, 8, paint)
    for i in range(rows):
        panel(0, h*((i+.5)/rows-.5), 11, w, h/rows, 3,
              (['#234968', GLASS, '#628caa', SKY] if rows > 2 else [GLASS, SKY])[i])
    for i in range(1, cols):
        panel(w*(i/cols-.5), 0, 14, 4, h, 5, paint)
    for i in range(1, rows):
        panel(0, h*(i/rows-.5), 14, w, 4, 5, paint)
    panel(0, -h/2-10, 10, w+28, 10, 25, PALE)


def yardlight(x, y, z, shade):
    pin((x, y, z), (x, y, z+12), 10, IRON)
    line([(x, y, z+9), (x, y+8, z+27), (x, y+6, z+44), (x, y-8, z+49)], 4, IRON)
    rod(xyz(x, y-6, z+49), xyz(x, y-23, z+49), .007, shade, 10, .024)
    pin((x, y-23, z+49), (x, y-31, z+49), 12, '#ffe2a3', 10)


def drum(x, z, color):
    pin((x, 0, z), (x, 88, z), 33, color, 12)
    for y in (5, 28, 63, 87):
        pin((x, y-2, z), (x, y+2, z), 35, IRON, 12)
    pin((x, 89, z), (x, 90, z), 31, color, 12)
    pin((x+18, 90, z), (x+18, 93, z), 4, IRON)


def roof():
    part('Twin banks of north lights')
    for z in (-45, 280):
        for x in (-390, 390):
            pts = [xyz(x, 421, z-325), xyz(x, 421, z), xyz(x, 562, z)]
            mesh(pts, [(2, 1, 0) if x > 0 else (0, 1, 2)], BRICK)
            block((x, 481, z-12), (17, 112, 18), TEAL)
            block((x, 446, z-135), (17, 20, 260), '#924638')
            for i in range(3):
                block((x, 474+i*16, z-65), (20, 8, 54), '#5d3735')
        block((0, 492, z-5), (780, 141, 10), TEAL)
        block((0, 497, z+1), (760, 106, 6), GLASS)
        block((0, 523, z+5), (760, 51, 4), SKY)
        for x in range(-380, 381, 38):
            block((x, 497, z+7), (6, 125, 12), IRON)
        block((0, 496, z+11), (770, 5, 9), IRON)
        slope(0, 812, z-326, 427, z+17, 565, 13, '#426074')
        for x in range(-400, 401, 50):
            slope(x, 5, z-327, 436, z+15, 574, 9, '#7d9a9d')
        block((0, 563, z+16), (816, 16, 13), TEAL)
    part('Tapered flue and iron bands')
    rod(xyz(258, 455, -198), xyz(258, 761, -198), .053, BRICK, 14, .041, smooth=False)
    for y, r, paint in [(590, 50, IRON), (682, 46, IRON), (742, 45, PALE),
                        (753, 47, BRICK), (765, 51, '#924638'), (776, 48, '#b07756')]:
        pin((258, y-5, -198), (258, y+5, -198), r, paint, 14)
    pin((258, 780, -198), (258, 782, -198), 36, IRON, 14)
    for z in (56, 194):
        pin((-291, 460, z), (-291, 579, z), 18, SLATE)
        pin((-291, 556, z), (-291, 570, z), 25, IRON)
        rod(xyz(-291, 579, z), xyz(-291, 593, z), .032, '#a8ada8', 10, .013)


def build():
    part('Masonry and limestone bands')
    block((0, 214, -45), (780, 422, 650), BRICK)
    bricks(390, -370, 280, 55, 405, ['#c36549', '#d47856', '#924638', '#984d3f'])
    for y, w, h, d, color in [(22, 801, 44, 676, '#716967'), (46, 810, 9, 678, '#d6bf9f'),
                              (399, 793, 28, 667, '#924638'), (414, 813, 6, 684, PALE),
                              (425, 823, 16, 692, SLATE)]:
        block((0, y, -45), (w, h, d), color)
    for s, side in ((-1, 'left'), (1, 'right')):
        for z in (-355, -150, 60, 265):
            block((s*390, 223, z), (36, 368, 34), '#984733')
            block((s*390, 373, z), (43, 18, 50), PALE)
        for z in (-252, -45, 165):
            sash(s*390, 216, z, 125, 201, side, TEAL, 3, 4)
            block((s*403, 339, z), (30, 18, 164), '#d2a372')
    for x in (-240, 0, 240):
        sash(x, 218, -370, 162, 176, 'back', IRON)
    roof()
    part('Front office and roll-up bay')
    block((140, 157, 290), (424, 314, 40), IRON)
    for row in range(9):
        block((140, 20+32*row, 312), (382, 30, 13), '#e17238' if row != 6 else '#ad4926')
    for x in (9, 96, 183, 270):
        block((x, 211, 320), (74, 25, 8), IRON)
        block((x, 211, 325), (63, 17, 5), '#628caa')
    for x in (-4, 284):
        for y in (45, 109, 173, 237):
            block((x, y, 320), (12, 14, 6), '#ad4926')
    for x in (76, 140, 204):
        block((x, 20, 320), (35, 6, 6), GOLD)
    for i in range(2):
        block((140, 135+i*27, 321), (275, 5, 6), '#ffd389')
    lettering('REPAIRS', 140, 149, 322, 119, 17, '#ffdfaa')
    for s in (-1, 1):
        block((140+s*197, 155, 319), (12, 310, 20), SLATE)
        block((140+s*107, 70, 319), (34, 7, 12), IRON)
    block((140, 303, 319), (420, 33, 43), '#677e8b', 8, 1)
    block((140, 6, 391), (427, 12, 154), '#a89f92')
    for x in (-76, 352):
        pin((x, 0, 379), (x, 89, 379), 13, GOLD)
        for y in (49, 73):
            pin((x, y, 379), (x, y+10, 379), 14, IRON)
    block((-168, 127, 293), (135, 228, 28), IRON)
    block((-168, 125, 308), (112, 214, 10), TEAL)
    block((-168, 55, 313), (77, 39, 6), '#193d4b')
    block((-168, 55, 316), (60, 27, 4), TEAL)
    sash(-168, 162, 313, 75, 89, 'front', IRON, 2, 2)
    block((-132, 85, 318), (20, 6, 8), GOLD)
    block((-168, 12, 332), (155, 24, 94), '#dad1be')
    sash(-304, 167, 280, 95, 145, 'front', IRON, 2, 3)
    slope(-231, 288, 283, 294, 408, 263, 12, TEAL)
    for x in (-344, -117):
        line([(x, 222, 280), (x, 261, 386), (x, 261, 283)], 6, IRON, 4)
    for x in range(-359, -93, 33):
        slope(x, 4, 284, 301, 407, 270, 6, '#357684')
    drum(-329, 347, '#b4482f')
    drum(-285, 410, TEAL)
    part('Mill Street enamel sign and gear')
    block((66, 360, 303), (571, 79, 29), TEAL, 8, 1)
    for y in (329, 391):
        block((66, y, 320), (553, 4, 7), GOLD)
    lettering('MILL STREET', 66, 360, 321, 478, 42, PALE)
    for x in (-147, 281):
        yardlight(x, 416, 303, GOLD)
    torus(xyz(-302, 353, 304), (0, 0, 1), .036, .011, GOLD, 18, 4)
    for i in range(10):
        a = i*tau/10
        box(xyz(-302+49*cos(a), 353+49*sin(a), 304), xyz(18, 15, 17), GOLD, rotation=(0, 0, a))
    pin((-302, 353, 274), (-302, 353, 304), 41, TEAL, 16)
    pin((-302, 353, 304), (-302, 353, 312), 13, GOLD, 6)
