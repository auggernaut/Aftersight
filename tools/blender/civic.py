"""Trim, joinery and lettering shared by the public buildings. Units are cm."""
from math import pi, cos, sin
import bpy
from model import mesh, rod, part
from pickup import block, pin, xyz

INK = '#243544'
COPPER = '#478982'
GOLD = '#efb758'
STONE = '#e2c496'
IVORY = '#ffedcd'
BROWN = '#6a3b31'
SHADOW = '#775a4e'
GLASS = ('#234968', '#436786', '#628caa', '#91b7c2')


class Wall:
    """Local coordinates looking straight at one elevation."""
    def __init__(self, side, depth):
        self.cos = round(cos(side*pi/2))
        self.sin = round(sin(side*pi/2))
        self.depth = depth

    def at(self, x, y, z):
        z += self.depth
        return (self.cos*x+self.sin*z, y, self.cos*z-self.sin*x)

    def block(self, x, y, z, w, h, d, color):
        block(self.at(x, y, z), (w,h,d) if self.cos else (d,h,w), color)

    def line(self, a, b, r, color, sides=5):
        pin(self.at(*a), self.at(*b), r, color, sides)

    def panel(self, outline, z, color, thickness=0):
        n = len(outline)
        pts = [xyz(*self.at(x, y, z)) for x, y in outline]
        faces = [tuple(range(n))]
        if thickness:
            pts += [xyz(*self.at(x, y, z-thickness)) for x, y in outline]
            faces += [(i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n)]
            faces.append(tuple(reversed(range(n, n*2))))
        mesh(pts, faces, color)

    def tile(self, x, y, z, w, h, color):
        self.panel([(x-w/2,y-h/2), (x+w/2,y-h/2), (x+w/2,y+h/2),
                    (x-w/2,y+h/2)], z, color)

    def window(self, x, y, w, h, frame=IVORY, n=2, tint=1, ledge=True):
        """Two levels of inset trim, variable transom and reflection."""
        self.block(x, y, 2, w+14, h+16, 8, SHADOW)
        self.block(x, y+1, 6, w+8, h+9, 6, frame)
        self.tile(x, y, 9.2, w, h, INK)
        self.tile(x, y, 9.6, w-5, h-5, GLASS[tint])
        self.tile(x, y+h*.32, 10, w-5, h*.30, GLASS[tint+1])
        self.tile(x, y-h*.41, 10, w-5, h*.13, GLASS[max(0, tint-1)])
        self.block(x, y+h*.16, 11, w, 5, 5, frame)
        for i in range(1, n):
            self.block(x-w/2+i*w/n, y, 11, 4, h, 5, frame)
        if ledge:
            self.block(x, y-h/2-7, 8, w+24, 12, 22, STONE)
            self.block(x, y+h/2+11, 6, w+22, 9, 17, IVORY)

    def arch(self, x, y, z, r, trim, stone, glass=GLASS[1], keys=11):
        def p(i, radius):
            a = i*pi/keys
            return (x+radius*cos(a), y+radius*sin(a))
        self.panel([p(i, r+1) for i in range(keys+1)], z-1, glass)
        for i in range(keys):
            t = trim*(1.35 if i == keys//2 else 1)
            self.panel([p(i,r), p(i,r+t), p(i+1,r+t), p(i+1,r)], z+6, stone[i%len(stone)], 10)
        for i in (2,4,6,8):
            self.line((x, y, z), (*p(keys*i/10,r), z), 2, IVORY)

    def light(self, x, y):
        self.block(x, y+13, 9, 7, 5, 23, INK)
        self.block(x, y, 20, 17, 29, 17, '#ffdd89')
        self.block(x, y+16, 20, 24, 5, 22, INK)
        self.block(x, y-16, 20, 20, 6, 20, INK)
        for dx in (-8, 8):
            self.block(x+dx, y, 28, 2, 29, 2, INK)

    def door(self, x, floor, w, frame=BROWN, trim=GOLD, glazed=False):
        self.block(x, floor+100, 4, w+16, 200, 13, INK)
        for s in (-1,1):
            dx = x+s*w/4
            self.block(dx, floor+99, 11, w/2-3, 196, 8, frame)
            self.tile(dx, floor+101 if glazed else floor+131, 15.5, w/2-16, 171 if glazed else 103, GLASS[0])
            self.tile(dx, floor+144, 16, w/2-16, 72, GLASS[1])
            if not glazed:
                self.block(dx, floor+39, 16, w/2-19, 54, 4, trim)
                self.block(dx, floor+39, 18, w/2-23, 50, 4, frame)
                self.block(dx, floor+131, 16, 4, 103, 4, frame)
                self.block(dx, floor+159, 16, w/2-15, 4, 4, frame)
            self.line((x+s*9,floor+79,21), (x+s*9,floor+117,21), 2.6, trim)
            for y in (84,113):
                self.block(x+s*9, floor+y, 18, 4, 4, 8, trim)


def letters(text, x, y, z, width, height, paint):
    """Use Blender's built-in outlines and size the final ink to a signboard."""
    font = bpy.data.curves.new(text, 'FONT')
    font.body = text
    font.resolution_u = 2
    font.space_character = 1.12
    obj = bpy.data.objects.new(text, font)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    data = obj.to_mesh()
    xs = [v.co.x for v in data.vertices]
    ys = [v.co.y for v in data.vertices]
    def fit(v, coords):
        a, b = min(coords), max(coords)
        return (v-a)/(b-a)-.5
    out = mesh([xyz(x+width*fit(a,xs), y+height*fit(b,ys), z)
                for a,b in zip(xs,ys)], [tuple(p.vertices) for p in data.polygons], paint)
    out.name = text
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(font)


def taper(x, z, bottom, top, paint):
    """Rectangular frustum. Cross sections are height, width, depth."""
    pts = [xyz(x+a*w/2, y, z+b*d/2) for y,w,d in (bottom,top)
           for a,b in ((-1,1),(1,1),(1,-1),(-1,-1))]
    faces = [(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    mesh(pts, faces+[(4,5,6,7), (3,2,1,0)], paint)


def planter(x, y, z, color=BROWN, flower='#ff9a4e'):
    taper(x, z, (y,43,43), (y+52,58,58), color)
    block((x,y+49,z), (63,10,63), STONE)
    for dx,dz,h,c in ((-16,8,77,'#579354'), (16,4,81,'#78ab4a'), (0,-10,97,'#49905c')):
        rod(xyz(x+dx,y+51,z+dz), xyz(x+dx,y+h,z+dz), .023, c, 5, .012, smooth=False)
        for s in (-1,1):
            rod(xyz(x+dx+s*9,y+h-8,z+dz+5), xyz(x+dx+s*9,y+h+6,z+dz+5), .009,
                flower if s>0 else '#ffe6a3', 5, .006, smooth=False)
