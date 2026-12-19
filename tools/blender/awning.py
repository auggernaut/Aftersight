"""Eleven sewn canvas gores with a weighted valance and brass tie bars."""
from math import sin, cos, pi
from model import box, mesh, rod, tube, part


def build():
    span = .745
    pitch = span / 11

    def profile(i, u, t):
        x = (i + u)*pitch - span / 2
        billow = sin(pi*u) * (.65 + .35*sin(pi*t))
        a = t*pi*.5
        return (x, (.075+.006*billow)*cos(a), .006+(.151+.009*billow)*sin(a))

    for i in range(11):
        green = i % 2 == 0
        color = '#14665c' if green else '#ffe6c1'
        under = '#164440' if green else '#c8a582'
        piping = '#468376' if green else '#fff5d6'
        part('Duck cloth' if green else 'Linen')
        verts, faces = [], []
        for j in range(9):
            for k in range(5):
                verts.append(profile(i,k/4,j/8))
                if j and k:
                    p = 5*j+k
                    faces.append((p-1,p,p-5,p-6))
        mesh(verts, faces, color, True)
        mesh([(x,y-.001,z-.001) for x,y,z in verts],
             [tuple(reversed(f)) for f in faces], under, True)

        # Folded edge with a little irregularity in how far each panel hangs.
        seam = []
        hem = []
        for k in range(9):
            t = k/8
            x, y, z = profile(i,t,1)
            seam.append((x,y,z))
            hem.append((x,-.013-(.011+.001*sin(i*8))*sin(pi*t)**.68,z+.002))
        quads = [(k,k+9,k+10,k+1) for k in range(8)]
        mesh(seam+hem, quads, color, True)
        mesh([(x,y,z-.001) for x,y,z in seam+hem],
             [tuple(reversed(f)) for f in quads], under, True)
        tube(hem, .0014, '#e5b36d', 5)
        tube([profile(i,0,j/8) for j in range(9)], .00085, piping, 4)

    part('End cheeks and iron brackets')
    for side in (-1,1):
        edge = [profile(0 if side < 0 else 10, 0 if side < 0 else 1, j/8) for j in range(9)]
        x = side * span/2
        mesh([(x,0,.006)]+edge, [(0,i,i+1) if side > 0 else (0,i+1,i)
                                   for i in range(1,9)], '#11554e')
        tube(edge,.0018,'#468376',5)
        x *= .91
        box((x,-.017,.027),(.012,.054,.01),'#715039',.002)
        rod((x,-.031,.026),(x,-.003,.154),.0026,'#51453b')
        rod((x,-.008,.054),(x,-.018,.09),.002,'#ca924c')
    rod((-span/2,0,.156),(span/2,0,.156),.003,'#c48c4b')
