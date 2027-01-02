"""Construct editable Blender objects in the game's Y-up coordinate system."""
from math import sin, cos, pi, tau
import bpy
from mathutils import Vector, Euler

# One town tile is ten metres. Keep metre-sized models in the artist file.
METRES = 10
_collection = None


def part(label):
    global _collection
    _collection = bpy.data.collections.get(label)
    if not _collection:
        _collection = bpy.data.collections.new(label)
        bpy.context.scene.collection.children.link(_collection)


def _paint(color):
    material = bpy.data.materials.get(color)
    if not material:
        material = bpy.data.materials.new(color)
        srgb = [v / 255 for v in bytes.fromhex(color.lstrip('#'))]
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in srgb]
        material.diffuse_color = (*linear, 1)
        material.roughness = .48
    return material


def mesh(vertices, faces, color, smooth=False):
    if _collection is None:
        part("Body")
    coords = [Vector((x, -z, y)) * METRES for x, y, z in vertices]
    pivot = sum(coords, Vector()) / len(coords)
    data = bpy.data.meshes.new(_collection.name)
    data.from_pydata([p - pivot for p in coords], [], faces)
    obj = bpy.data.objects.new(_collection.name, data)
    obj.location = pivot
    _collection.objects.link(obj)
    palette = [color] if isinstance(color, str) else list(dict.fromkeys(color))
    for name in palette:
        data.materials.append(_paint(name))
    for i, face in enumerate(data.polygons):
        face.use_smooth = smooth
        if len(palette) > 1:
            face.material_index = palette.index(color[i])
    data.update()
    return obj


def box(center, size, color, bevel=0, segments=2, rotation=(0, 0, 0)):
    m = Euler(rotation).to_matrix()
    x, y, z = Vector(size) / 2
    v = [Vector(center) + m @ Vector((a,b,c)) for c in (-z,z)
         for a,b in [(-x,-y),(x,-y),(x,y),(-x,y)]]
    faces = [(3,2,1,0), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)]
    obj = mesh(v, faces, color, smooth=bool(bevel))
    if bevel:
        mod = obj.modifiers.new("Edge radius", 'BEVEL')
        mod.width = min(min(size) * .485, bevel) * METRES
        mod.segments = segments
        mod.limit_method = 'NONE'
        mod.harden_normals = True
        obj.modifiers.new("Weighted highlights", 'WEIGHTED_NORMAL')
    return obj


def _ring(point, tangent, radial, radius, sides):
    other = tangent.cross(radial)
    return [point + radius * (cos(i*tau/sides)*radial + sin(i*tau/sides)*other)
            for i in range(sides)]


def _join(count, sides, closed=False):
    return [(i*sides+j, i*sides+(j+1)%sides, (i+1)%count*sides+(j+1)%sides,
             (i+1)%count*sides+j) for i in range(count if closed else count-1)
            for j in range(sides)]


def rod(a, b, radius, color, sides=8, end_radius=None, caps=True, smooth=True):
    a, b = Vector(a), Vector(b)
    axis = (b-a).normalized()
    radial = axis.orthogonal().normalized()
    verts = _ring(a, axis, radial, radius, sides)
    if end_radius == 0:
        verts.append(b)
        faces = [(i, (i+1)%sides, sides) for i in range(sides)]
    else:
        verts += _ring(b, axis, radial, end_radius or radius, sides)
        faces = _join(2, sides)
        if caps:
            faces.append(tuple(range(sides, 2*sides)))
    if caps:
        faces.append(tuple(reversed(range(sides))))
    obj = mesh(verts, faces, color, smooth)
    if caps and smooth:
        for poly in obj.data.polygons[sides:]:
            poly.use_smooth = False
    return obj


def ball(center, radii, color, segments=10, rings=6, rotation=(0, 0, 0)):
    x, y, z = (radii,)*3 if isinstance(radii, (int,float)) else radii
    m = Euler(rotation).to_matrix()
    v = []
    for i in range(1, rings):
        a = pi * i / rings
        v.extend((x*sin(a)*cos(j*tau/segments), -y*cos(a), -z*sin(a)*sin(j*tau/segments))
                 for j in range(segments))
    n = len(v)
    v += [(0,-y,0), (0,y,0)]
    faces = _join(rings-1, segments)
    for i in range(segments):
        j = (i+1)%segments
        faces += [(n,j,i), (n+1,n-segments+i,n-segments+j)]
    return mesh([Vector(center) + m @ Vector(p) for p in v], faces, color, True)


def tube(points, radius, color, sides=6, closed=False):
    pts = list(map(Vector, points))
    n = len(pts)
    verts = []
    for i, p in enumerate(pts):
        prev = pts[i-1] if i or closed else p
        nxt = pts[(i+1)%n] if i+1 < n or closed else p
        t = ((p-prev).normalized()+(nxt-p).normalized()).normalized()
        if i == 0:
            radial = t.orthogonal().normalized()
        else:
            radial = (radial - t * radial.dot(t)).normalized()
        verts += _ring(p, t, radial, radius, sides)
    return mesh(verts, _join(n, sides, closed), color, True)


def torus(center, axis, radius, thickness, color, segments=20, sides=6):
    normal = Vector(axis).normalized()
    u = normal.orthogonal().normalized()
    v = normal.cross(u)
    points = [Vector(center) + radius*(cos(i*tau/segments)*u + sin(i*tau/segments)*v)
              for i in range(segments)]
    return tube(points, thickness, color, sides, True)
