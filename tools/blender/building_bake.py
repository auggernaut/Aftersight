"""Compute static contact shading and a cheaper overview for the same building."""
from math import cos, sin, sqrt
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def visible_from_above(obj):
    # Keep whole architectural parts. Cutting individual triangles would
    # leave gaps in the roof as the camera pulled away from a building.
    a, b, c = sorted(obj.dimensions, reverse=True)
    if obj.name.startswith('Painted brick accents') or obj.get('streetOnly'):
        return False
    # Flat text and ornamental spokes are smaller than a pixel on the map.
    if c < .001 and len(obj.data.polygons) > 16:
        return False
    if a*b < 2.6 and len(obj.data.polygons) > 40:
        return False
    return a*b >= .76 and b >= .1


def occlusion(vertices, faces, normals, colors, radius=.115, strength=.71):
    """Store ambient visibility in vertex alpha, keeping RGB swatches editable."""
    tree = BVHTree.FromPolygons(vertices, faces)
    samples = []
    for i in range(12):
        r = sqrt((i + .5) / 12)
        angle = 2.399963 * i
        samples.append((r * cos(angle), r * sin(angle), sqrt(1 - r**2)))
    cache = {}
    loop = 0
    for face in faces:
        for index in face:
            n = normals[loop]
            key = (index, *n)
            if key not in cache:
                x = n.orthogonal().normalized()
                y = n.cross(x)
                origin = vertices[index] + min(.0018, radius * .02) * n
                amount = 0
                for a, b, c in samples:
                    hit = tree.ray_cast(origin, a*x + b*y + c*n, radius)[3]
                    if hit is not None:
                        amount += 1 - hit / radius
                cache[key] = 1 - strength * amount / len(samples)
            colors[loop] = (*colors[loop][:3], cache[key])
            loop += 1
