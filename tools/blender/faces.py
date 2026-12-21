"""Cedar Valley portraits. All measurements in cm, Y up, eyes at 151.

Each collection is attached to a joint by person.build. Preserve the exact
skin and hair colors on neighbors so the game can recolor their meshes.
"""
from math import cos, sin, pi, tau, sqrt, exp
from random import Random

from mathutils import Vector
import model

SIDES = (-1, 1)
GOLD = '#e7ac52'


def rgb(color):
    return Vector(bytes.fromhex(color.lstrip('#')))


def mix(a, b, t):
    return '#' + bytes(round(v) for v in rgb(a).lerp(rgb(b), t)).hex()


def bell(x):
    return exp(-x*x)


def cm(point):
    return Vector(point) / 1000


def oval(center, size, color, n=10, m=6, angle=0):
    model.ball(cm(center), cm(size), color, n, m, (0, angle, 0))


def grid(rows, color, wrap=False, paint=None, reverse=False):
    """Each row runs left to right. The first row is at the bottom."""
    n = len(rows[0])
    faces = []
    for i in range(len(rows)-1):
        for j in range(n if wrap else n-1):
            a, b = i*n+j, i*n+(j+1)%n
            faces.append((a, b, b+n, a+n) if not reverse else (a, a+n, b+n, b))
    obj = model.mesh([cm(p) for row in rows for p in row], faces, color, True)
    if paint:
        data = obj.data
        layer = data.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='CORNER')
        for loop, dest in zip(data.loops, layer.data):
            dest.color_srgb = (*[min(1, max(v, 0)/255) for v in paint[loop.vertex_index]], 1)
        data.color_attributes.active_color = layer
    return obj


def strand(points, color, n=6, smooth=False):
    """Parallel-transport a tapering cross section along a lock of hair or a crease."""
    pts = [Vector(p) for p in points]
    if smooth:
        path = [pts[0]]
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            prev, nxt = pts[max(0, i-1)], pts[min(len(pts)-1, i+2)]
            path.extend([.5625*(a+b)-.0625*(prev+nxt), b])
        pts = path
    rows = []
    for i, pt in enumerate(pts):
        axis = (pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).xyz.normalized()
        if not i:
            u = axis.orthogonal()
        u = (u - axis * u.dot(axis)).normalized()
        v = axis.cross(u)
        rows.append([pt.xyz + max(.015,pt.w)*(u*cos(tau*j/n)+v*sin(tau*j/n)) for j in range(n)])
    grid(rows, color, wrap=True)


# Widths are independent of neck size. A broader jaw, cheek fullness, projection
# of the nose, shape of the eyes and asymmetry in the smile distinguish profiles.
#            jaw cheek nose  eyeH tilt  brow smile lift gap    iris
PROFILES = {
    'dale': (1.085, .75, 1.26, 1.68, .08, .99, 5.40, 1.07, .34, '#507889'),
    'rosa': (1.03, 1.3, 1.00, 2.10, .29, .72, 5.34, 1.17, .59, '#7f4726'),
    'tessa': (.96, 1.1, .95, 2.08, .08, .66, 5.70, 1.39, .98, '#54714b'),
    'jaylen': (.99, .9, .86, 2.28, .28, .87, 5.88, 1.40, 1.01, '#8f5229'),
    'mei': (.97, 1.2, .79, 1.67, .51, .63, 4.98, 1.25, .40, '#633728'),
    'priya': (.91, .93, 1.12, 2.13, .37, .76, 5.24, 1.34, .53, '#6e4228'),
    'neighbor': (1, 1, 1, 2, .2, .79, 5.1, 1.38, .80, '#7e5735')
}


class Portrait:
    def __init__(self, who, app):
        self.who = who
        self.skin, self.hair = app['skin'], app['hair']
        self.outfit, self.accent = app['outfit'], app['accent']
        (jaw, self.cheek, self.nose, self.eye, self.tilt, self.brow,
         self.width, self.lift, self.gap, self.iris) = PROFILES[who]
        # height, half width, half depth, forward displacement
        self.rings = [
            (133, .3, .32, 7), (133.45, 4*jaw, 5.5, 7), (134.6, 7*jaw, 9.7, 5),
            (137, 10.35*jaw, 12.4, 3), (140, 12.3*jaw, 13.8, 1.85),
            (144, 13.9+.8*(jaw-1), 14.75, .72), (147, 14.78, 15, .28),
            (151, 15, 15.1, 0), (155, 15.38, 15.65, -.25), (159, 15, 15.1, -.45),
            (162, 13.45, 13.64, -.56), (165, 10.5, 10.9, -.73),
            (167, 7.13, 7.65, -.8), (168.4, 3.2, 3.3, -.9), (168.8, .1, .1, -1)
        ]

    def section(self, y):
        for a, b in zip(self.rings, self.rings[1:]):
            if y <= b[0]:
                t = (y-a[0])/(b[0]-a[0])
                return [lo+(hi-lo)*t for lo, hi in zip(a[1:], b[1:])]
        return self.rings[-1][1:]

    def relief(self, x, y):
        x = abs(x)
        return (1.13*self.cheek*bell((x-8.3)/3.8)*bell((y-146.5)/3.6)
                + .78*bell(x/5)*bell((y-136.6)/2.4)
                - .47*bell((x-self.width)/1.3)*bell((y-142.5)/1.55)
                + bell((x-6)/3.9)*(.61*bell((y-154.8)/1.8)-.72*bell((y-151)/2.18))
                + self.nose*(1.64*bell(x/1.9)*bell((y-150)/5.6)
                             + 3.64*bell(x/2.25)*bell((y-146)/1.87))
                + 1.6*bell((x-2.55)/1.25)*bell((y-145.45)/1.13))

    def depth(self, x, y):
        rx, rz, z = self.section(y)
        return z+rz*sqrt(max(0,1-(x/rx)**2))+self.relief(x,y)

    def sculpt(self):
        model.part('Head')
        rows, paint = [], []
        # Extra rings through the bridge of the nose and around the eyes.
        levels = [133, 133.45, 134.6, 135.8, 137, 138, 139, 140, 141, 142, 143]
        levels += [143.5+.5*i for i in range(13)] + [150,151,152,153,154,155,156.5,158,159,162,165,167,168.4,168.8]
        for y in levels:
            rx, rz, oz = self.section(y)
            row = []
            for i in range(52):
                a = tau*i/52
                a -= .61*sin(a)
                x, c = rx*sin(a), cos(a)
                z = oz+rz*c + (self.relief(x, y) if c>0 else 0)
                row.append((x,y,z))
                x = abs(x)
                blush = .41*bell((x-8.87)/3.7)*bell((y-146.2)/2.7) + .35*bell(x/3.2)*bell((y-146)/1.8)
                contact = (.38*bell(x/3.4)*bell((y-144)/.88)
                           + .27*bell((x-6)/3.4)*bell((y-152.85)/1.7)
                           + .25*bell((x-self.width)/1.3)*bell((y-142.4)/1.23)
                           + .22*bell(x/4.8)*bell((y-139)/.95))
                skin = rgb(self.skin)
                if c>0:
                    skin = skin.lerp(Vector((skin.x, skin.y*.47, skin.z*.56)), blush)*(1-contact)
                if self.who == 'dale':
                    skin = skin.lerp(rgb(self.hair), min(.72, max(0, (138.5+.42*x-y)/4)))
                paint.append(skin*(.85+.15*c)*(1-.27*bell((y-133)/2.7)))
            rows.append(row)
        grid(rows, self.skin, wrap=True, paint=paint if self.who!='neighbor' else None)
        ear = self.skin if self.who=='neighbor' else mix(self.skin,'#c35f4a',.22)
        for s in SIDES:
            oval((s*15.05,149,.45),(3.26,4.86,2.42),ear,12,8,s*.37)
            oval((s*16.28,149.63,2.29),(1.48,2.85,.48),mix(self.skin,'#822719',.53),9,6,s*.37)
            oval((s*15.29,148.33,2.83),(1.07,1.48,.6),self.skin,8,5,s*.37)
            if self.who in ('rosa','tessa','priya','mei'):
                oval((s*15.86,145.55,2.1),(.82,.88,.72), GOLD if self.who!='mei' else '#fdf5dd')
            nostril = []
            for i in range(7):
                t = i/6
                x, y = s*(1.05+2.03*t), 144.38+.49*sin(t*pi)+.31*t
                nostril.append((x,y,self.depth(x,y)+.05,.05+.22*sin(t*pi)))
            strand(nostril, mix(self.skin,'#491611',.86))
            if self.who in ('tessa','jaylen','rosa'):
                rng = Random(30+s)
                for j in range({'tessa':15,'rosa':2,'jaylen':6}[self.who]):
                    x,y = s*rng.uniform(3.8,10),rng.uniform(145.5,148.4)
                    r = rng.uniform(.11,.24)
                    oval((x,y,self.depth(x,y)+.04),(r,r,.12),mix(self.skin,'#5b2a14',rng.uniform(.25,.56)),6,4,s*.4)

    def eyes(self):
        lash = mix(self.hair, '#130d15', .72)
        for s in SIDES:
            model.part('Eyes')
            def cornea(t, h):
                x = 6.05+t*3.34
                y = 151+h+self.tilt*t
                z = 14.35-1.37*t-.59*t*t+.58*(1-(h/self.eye)**2)
                return (s*x,y,z)
            rows, paint, upper, lower, crease = [], [], [], [], []
            for j in range(7):
                row = []
                for i in range(17):
                    t = -cos(pi*i/16)
                    a = sqrt(max(.0001,1-t*t))
                    q = j/6
                    h = self.eye*(q*1.9-.87)*a
                    x,y,z = cornea(t,h)
                    row.append((x,y,z))
                    paint.append(rgb('#fff6e9')*(1-.26*t*t-.38*q**4))
                    if j==0:
                        lower.append((x,y,z,.07+.05*a))
                    if j==6:
                        upper.append((x,y,z+.09,.11+.21*a+.08*t))
                        cy = y+.93*a
                        crease.append((x,cy,self.depth(x,cy)+.04,.11*a))
                rows.append(row)
            grid(rows, '#fff6e9', reverse=s<0, paint=paint)
            for direction, arc in ((-1, lower), (1, upper)):
                ring = []
                for j in range(4):
                    row = []
                    for i, (x,y,z,r) in enumerate(arc):
                        t = j/3
                        px = x-s*.53*cos(pi*i/16)*t
                        py = y+direction*t*1.24*sin(pi*i/16)
                        pz = (z-.05)*(1-t)+(self.depth(px,py)-.13)*t+.13*sin(pi*t)
                        row.append((px,py,pz))
                    ring.append(row)
                lid = self.skin if self.who=='neighbor' else mix(self.skin,'#ab503c',.18 if direction>0 else .06)
                grid(ring, lid, reverse=direction*s<0)
            strand(lower,mix(self.skin, lash, .46),5)
            strand(upper,lash)
            strand(crease,mix(self.skin,lash,.33),5)
            if self.who in ('rosa','tessa','mei','priya'):
                x,y,z,_ = upper[-4]
                strand([(x,y,z,.24),(x+s*.8,y-.28,z-.06,.19),(x+s*1.55,y+.31,z-.32,.01)],lash)
            model.part('Iris')
            rows, paint = [], []
            # Dark limbal ring and a gradient from the shaded top to amber at the bottom.
            for radius,color in ((1,'#2e1717'),(.89,'#311b18'),(.85,self.iris),
                                 (.63,self.iris),(.61,'#160f16'),(.01,'#20191c')):
                row = []
                for i in range(18):
                    u,v = radius*cos(tau*i/18),radius*sin(tau*i/18)
                    x,y,z = cornea(.012+u*.616,self.eye*(.135+.968*v))
                    row.append((x,y,z+.10+.2*(1-radius)))
                    paint.append(rgb(color)*(1-.56*v))
                rows.append(row)
            grid(rows,'#2e1717',wrap=True,reverse=s<0,paint=paint)
            for dx,dy,r in [(-.68,.34,.436),(.75,-.34,.2)]:
                x,y,z = cornea(.012+s*dx/3.34,self.eye*(.135+dy))
                oval((x,y,z+.325),(r,r,.19),'#fffbed' if dx<0 else '#ffdda2',8,4,s*.32)
            model.part('Brows')
            brow = []
            arch = .83 if self.who in ('jaylen','dale') else 1.21
            raise_brow = -.47 if self.who in ('rosa','jaylen','priya') else .26
            for i in range(11):
                t = i/10
                x = s*(2.66+7.65*t)
                y = 154.88+arch*sin(pi*t)-.32*t+raise_brow*s
                brow.append((x,y,self.depth(x,y)+.11,self.brow*(.29 if i==0 else 1-.93*t**2.1)))
            # Sculpt the brow into the ridge. The back edge stays embedded
            # when dialogue moves the brows up and down independently.
            rows = []
            for j in range(7):
                angle = pi*j/6
                row = []
                for x,y,z,r in brow:
                    py = y-r*cos(angle)
                    pz = z-.42+(.52+.49*r)*sin(angle)
                    row.append((x,py,pz))
                rows.append(row)
            pigment = self.hair if self.who=='neighbor' else mix(self.hair,'#160d11',.19)
            grid(rows, pigment, reverse=s<0)

    def smile(self):
        model.part('Mouth')
        lip = mix(self.skin, '#9d3441', .66)
        lower = mix(self.skin, '#db4f53', .51)
        gap = self.gap
        asymmetry = {'dale':.39, 'tessa':-.42, 'jaylen':.62, 'mei':-.21}.get(self.who,.22)
        rows, paint = [], []
        for h, color, offset in [
                (-gap-.71,lip,0),(-gap-.31,lower,.47),(-gap,lip,.45),(-gap+.025,'#42121d',.37),
                (-gap*.34,'#581f26',.31),(-gap*.3,'#fce9d5',.34),(.55*gap,'#fff6eb',.42),
                (.59*gap,'#421219',.44),(.82*gap,lip,.5),(.8*gap+.43,lip,.12)]:
            row = []
            for i in range(21):
                t = -cos(pi*i/20)
                x = self.width*t
                y = 141.09+self.lift*(.69*t*t+.31*t**4)+asymmetry*t+h*(1-t*t)**.57
                if h>.8*gap:
                    y += .21*bell((abs(x)-1.39)/.84)
                row.append((x,y,self.depth(x,y)+.29+offset*(1-.8*t*t)))
                paint.append(rgb(color)*(1-.71*t**4))
            rows.append(row)
        grid(rows, lip, paint=paint)


class Hair:
    def __init__(self, face, style):
        self.face, self.style = face, style
        self.base = face.hair
        self.light = mix(face.hair,'#f5c18b',.16)
        self.deep = mix(face.hair,'#100913',.38)
        self.tint = (face.hair, face.hair, self.light, self.deep) if face.who!='neighbor' else (face.hair,)*4

    def cap(self):
        # The cut follows both ear arches and drops to the nape.
        rows = []
        for j in range(13):
            row = []
            for i in range(32):
                a = i*tau/32
                end = 1.52-.46*cos(a)+.6*max(0,-cos(a))+.075*sin(3*a)
                b = .02+(end-.02)*min(1,(12-j)/11)
                r = (16.65 if j else 14)*sin(b)
                row.append((sin(a)*r,153+17.25*cos(b),1.045*r*cos(a)-.74))
            rows.append(row)
        grid(rows,self.base,wrap=True)
        for s in SIDES:
            strand([(s*9,163,4,2.73),(s*12.68,157.69,6.84,2.61),(s*14,153,6,1.67),
                    (s*13.33,149,6.88,.05)],self.base,9,True)
            for i in range(4):
                a = s*(1.91+i*.33)
                strand([(sin(a)*r,y,cos(a)*r-1,w) for r,y,w in
                        [(10,162,3.6),(14,155,3.05),(14,148,2.36),(11,141,.05)]],
                       self.tint[i%4],8,True)

    def sweep(self, high=False):
        # Wide swept locks with an asymmetric crest and a tapered forelock.
        direction = -1 if self.style == 'laptop' else 1
        def lock(path, color):
            strand([(direction*x,y,z,w) for x,y,z,w in path], color,10,True)

        for i in range(4):
            h = (1.73 if high else 1.48)*i
            lock([(-10.1,161+h*.56,6.6-1.1*i,.53),
                  (-7,164+h*.62,10.6-i*1.39,2.41),
                  (-3.31,163.3+h*.8,13.7-1.52*i,2.94),
                  (3.2,161.98+h,14.47-1.54*i,3.18),
                  (10.6,161.5+h,10.94-.6*i,2.72),
                  (14.2,161.68+.41*h,6.5-.43*i,1.92),
                  (15.02,158.8,3.4-.5*i,.19)],self.tint[(0,1,3,1)[i]])
        lock([(-10,163,7.5,.25),(-10.12,162.55,10.24,2.29),(-12.08,160.04,10.02,2.11),
              (-14.83,157.23,7.35,1.62),(-15.24,154,4.62,.06)],self.base)
        if self.face.who!='neighbor':
            for i in range(2):
                lock([(-6,163.9+i,13.84,.09),(-3.73,163.19+i,16.42,.24),
                      (2.6,162+i,17.66,.33),(8.21,161.29+i,15.4,.19),
                      (13.1,161.41+i,11.53,.06)],self.light if not i else self.deep)
            if not high:
                lock([(-5,163.89,10.21,.09),(-4.61,161.21,14.98,1.25),(-.14,159.4,15.49,.72),
                      (7.87,158.61,13.48,.21),(13.83,160.85,8.16,.07)],self.base)

    def bun(self):
        self.sweep(True)
        oval((-3.5,166.2,-12.5),(8.43,4.4,8.4), self.face.outfit,16,8)
        oval((-3.5,170,-13),(9.24,7.65,8.4),self.base,16,9)
        for i in range(9):
            path = []
            for a,r,y,w in [(0,5,166.7,1.06),(.22,7.91,170,2.13),(.56,6.43,174,2.1),
                            (.93,3.1,176.5,1.76),(1.2,.8,177.2,.07)]:
                a += tau*i/9
                path.append((-3.5+r*sin(a),y,-13+r*cos(a),w))
            strand(path,self.tint[i%4],8,True)
        for s in SIDES:
            strand([(11.5*s,161,7.8,1.9),(14.38*s,157,8.54,1.48),
                    (14.56*s,151,7.68,.66),(13.67*s,146,8.34,.05)],self.base,7,True)
        if self.face.who == 'rosa':
            for s in SIDES:
                model.torus(cm((s*16.16,143.64,2.1)),(s*.45,0,1),.00225,.00024,GOLD,16,5)
            # Scrub-blue slides.
            for i in range(2):
                strand([(-10.65,160.79+i,12.64,.29),(-13.34,159.16+i,11.91,.4),
                        (-15.26,157.85+i,9.42,.29)],self.face.outfit if i else GOLD,7)

    def curls(self):
        rng = Random(17)
        for y, radius, count, size in ((159,14.48,15,3.18),(163.7,13.52,13,4.08),
                                      (167.53,9.43,10,4.02),(169.18,4.18,6,3.9)):
            for i in range(count):
                a = tau*i/count+y
                x, z = radius*sin(a),radius*cos(a)
                cy = y+rng.uniform(-1.1,1.1)+max(cos(a),0)*2.6
                w = size*rng.uniform(.83,1.17)
                oval((x,cy,z),(w,1.07*w,w),self.tint[rng.choice((0,0,1,1,3))],9,5)
                if cos(a)>-.13:
                    oval((x+w*.24,cy+.18*w,z+.68*w),(.61*w,.59*w,.56*w),self.tint[i%2],7,5)
        for i in range(3):
            x = (i-1)*3.74-1.65
            strand([(x,165,14.77,1.61),(x-1.34,163.4-i*.57,17.22,1.91),
                    (x-1,161,17.3,1.41),(x+1.24,159.43-i*.38,16.22,.22)],self.base,7,True)

    def bob(self):
        # A folded-under bob with a swept fringe and enamel blossom clip.
        for i in range(15):
            a = 1.22+(tau-2.44)*i/14
            path = [(sin(a)*r,y,cos(a)*r-.95,w) for r,y,w in
                    [(8,165,3),(13.42,160,4.54),(15.23,151,4.2),
                     (15.92,142,4.05),(14.86,137.33+.77*sin(i),2.13),(11.57,137,.03)]]
            strand(path,self.tint[i%4 if i>2 and i%4!=2 else 0],9,True)
        for i in range(7):
            x = -12.3+i*3.81
            z = sqrt(16**2-x**2)
            y = 158.4+.014*x*x+.53*sin(i*1.45)
            strand([(x*.42,167,.3*z,3.18),(x*.72,165,.68*z,3.18),
                    (x-1.32,y+3.3,z*.971,2.81),(x+.31,y+.84,z*1.024,1.67),
                    (x+2.37,y-.19,z, .06)],self.tint[i%2],9,True)
        for i in range(3):
            x = i*4.22-5.21
            z = sqrt(16**2-x**2)
            strand([(x-1.46,166,12,.04),(x-1.32,162.98,z+1.78,.19),
                    (x,160.24,z+2.32,.25),(x+1.2,159.27,z+1.83,.07)],self.light,5,True)
        flower((13.8,158.34,13.34), '#f4a4af', GOLD, .79)

    def waves(self):
        self.sweep()
        for i in range(14):
            a = 1.37+(tau-2.74)*i/13
            path = [(r*sin(a+da),y,r*cos(a+da)-1,w) for r,da,y,w in
                    [(10,0,164,3.43),(14.93,0,155,3.6),(14.87,.12,148,3.94),
                     (14.93,0,140,3.24),(14.1,-.16,133,2.79),(11.47,-.17,127,2.01),
                     (11.1,.07,123+sin(i)*1.5,.05)]]
            strand(path,self.tint[i%4 if i%4!=2 else 0],8,True)
        for s in SIDES:
            strand([(s*12,162,8,2.81),(s*15.12,155,7.32,2.62),(s*14.34,148,9.1,2.02),
                    (s*16.7,142,7,1.87),(s*15.9,137,6.4,1.16),(s*13.45,134,7,.04)],self.base,8,True)
            strand([(s*12.86,161,9,.06),(s*14.74,155.36,9.94,.31),(s*13.97,148.47,11.13,.26),
                    (s*16.46,142,8.92,.19),(s*15.74,136.52,7.52,.04)],self.light,6,True)
            # Rounded acetate frames with brass hinges.
            frame = '#462344'
            loop = []
            for i in range(28):
                a = i*tau/28
                loop.append(cm((s*(6.12+4.89*cos(a)),150.8+4.02*sin(a)+.48*cos(a),
                                17.2-1.28*cos(a))))
            model.tube(loop,.00039,frame,7,True)
            strand([(s*10.51,152.7,15.97,.44),(s*13,152.87,14.7,.37),
                    (s*15,153.54,4,.26),(s*15.39,152,0,.26)],frame)
            oval((s*10.51,152.7,16.27),(.47,.37,.29),GOLD,8,4)
        strand([(-1.34,151,18.45,.31),(0,151.52,18.7,.31),(1.34,151,18.45,.31)],GOLD,7,True)

    def beard(self):
        rows, paint = [], []
        for j in range(11):
            row = []
            for i in range(29):
                a = (i/14-1)*1.63
                alpha = abs(a)/1.63
                y = 133.16 + (4.66+12.44*alpha**1.78)*j/10
                rx, rz, oz = self.face.section(y)
                x = rx*sin(a)
                z = oz+rz*cos(a)+self.face.relief(x,y)
                shell = (.03,1.46,2.02,2.04,1.89,1.79,1.68,1.48,1.22,.86,.06)[j]
                shell *= min(1, (1-alpha)*11)
                row.append((x+shell*sin(a),y-max(0,1-j/3)*1.32,z+shell*cos(a)))
                # A hint of silver at the temples, following the surface.
                grey = .37*bell((alpha-.81)/.13)*bell((y-146.9)/4.1)
                tone = rgb(self.base).lerp(rgb('#c3bcae'), grey)
                paint.append(tone*(.95+.12*sin(21*a)+.08*cos(42*a)))
            rows.append(row)
        grid(rows,self.base,paint=paint)
        for s in SIDES:
            strand([(s*13.94,154,6,1.42),(s*13.65,149,6.39,1.62),
                    (s*13.34,145,6.74,1.37),(s*12.3,141,6.59,.09)],mix(self.base,'#ad9c90',.13),9,True)
            # Separated wings of the moustache follow the smile.
            strand([(s*.02,143.31,17.41,.58),(s*2.2,143.59,17.2,1.02),
                    (s*4.71,143.67,16,1.12),(s*6.33,142.42,15.11,.87),
                    (s*7.68,141.25,14.35,.06)],self.base,10,True)
            strand([(s*.77,143.38,18.19,.06),(s*2.72,143.68,18.2,.18),
                    (s*5.33,143.4,16.88,.1),(s*6.3,142.7,15.92,.06)],self.light,5,True)
            # Fine smile lines at the temples.
            for i in range(2):
                path = []
                for j in range(5):
                    x, y = s*(9.94+.61*j), 150.93-.48*i+.14*j*(1-i*2)
                    path.append((x,y,self.face.depth(x,y)+.08,.08*sin(j*pi/4)))
                strand(path,mix(self.face.skin,'#822719',.33),5)

    def crown(self, profile, base, panel=None):
        rows, colors = [], []
        for y,r in profile:
            row = []
            for i in range(32):
                a = i*tau/32
                row.append((sin(a)*r,y,1.04*r*cos(a)-.66))
                colors.append(panel if panel and cos(a+pi/32)>.55 else base)
            rows.append(row)
        grid(rows, colors[:-32], wrap=True)

    def trucker(self):
        self.beard()
        red, blue, cream = '#bb372d', '#203a59', '#f2dec1'
        profile = [(158.2,15),(158.3,17.2),(159.1,17.86),(162,17.65),(165,17),
                   (168,15.45),(170.7,12.57),(172.5,9.14),(173.7,4.3),(173.92,.01)]
        self.crown(profile,red,cream)
        for i in range(1,6):
            a = i*tau/6
            strand([((r+.1)*sin(a),y,(r+.1)*1.04*cos(a)-.66,.12)
                    for y,r in profile[1:]],mix(red,blue,.2),5)
        oval((0,174,0),(1.53,.8,1.53),blue)
        # Curved visor, sandwich edge and topstitch.
        rows = []
        for d,h in ((0,.1),(.5,.11),(.98,.05),(1,-.23),(1,-.48),(.98,-.71),(.4,-.72),(0,-.68)):
            row = []
            for i in range(27):
                t = i/13-1
                row.append((16.37*t,159.51-1.53*t*t-.86*d,
                            16.7-10.81*t*t+d*(8.43*sqrt(max(0,1-t*t)))))
            rows.append([(x,y+h,z) for x,y,z in row])
        grid(rows,[c for c in (blue,blue,blue,red,blue,blue,blue) for _ in range(26)],reverse=True)
        strand([(x,y+.08,z-.72,.08) for x,y,z in rows[2]],'#7193af',5)
        # Embroidered sunset behind a valley, shaped to the front panel.
        def panel(x,y,offset=0):
            for (y1,r1),(y2,r2) in zip(profile,profile[1:]):
                if y<=y2:
                    r = r1+(r2-r1)*(y-y1)/(y2-y1)
                    return (x,y,sqrt(r*r-x*x)*1.04-.45+offset)
        for level,color in [(0,red),(1,blue)]:
            rows = []
            for j in range(5):
                row = []
                for i in range(17):
                    t = i/8-1
                    if level:
                        x = t*7.24
                        y = 160.34+j*.25*max(.03,4.26-1.31*abs(abs(x)-3.42))
                    else:
                        x = t*4.87
                        y = 161.04+j*1.86*sqrt(max(.001,1-t*t))
                    row.append(panel(x,y,level*.19))
                rows.append(row)
            grid(rows,color)
        strand([(*panel(x,160.56,.44),.14) for x in range(-7,8)],GOLD,6)

    def straw(self):
        straw, honey = '#e5b662','#bf7936'
        self.crown([(158.6,16.76),(159.8,18.17),(164,17.68),(168,16.46),
                    (171,14.54),(172.45,11.1),(172.3,7.72),(171.5,.02)],straw)
        self.crown([(159,18.44),(162.56,18.21),(162.88,17.71)],self.face.outfit)
        # Undulating turned brim, with two bands of woven straw.
        rows = []
        for r,h in ((16,-.3),(22,-.35),(25,-.19),(26,.12),(26.22,.5),(26,.89),(24.45,.98),
                    (23.21,.91),(22.87,.91),(21.28,.87),(20.9,.86),(19.33,.82),(18.86,.78),(16,.7)):
            row = []
            for i in range(40):
                a = i*tau/40
                rise = ((r-16)/10)*(1.59*sin(2*a+.4)-.82*sin(a)+.46*cos(3*a))
                row.append((sin(a)*r,158.41+rise+h,1.01*r*cos(a)-.61))
            rows.append(row)
        grid(rows,[honey if j in (2,3,7,9,11) else straw for j in range(13) for _ in range(40)],wrap=True)
        flower((-10,162.26,15.45),'#fff3c1','#d27525',1.03)
        for s in SIDES:
            # Waves across the temples and short working braids.
            strand([(s*1,162,13,2.2),(s*7,159.27,13.19,2.38),
                    (s*12.7,157.28,9.1,2.3),(s*14.14,151,7.6,.11)],self.base,9,True)
            strand([(s*13.81,158,3.94,2),(s*14.72,151,6.91,1.73),
                    (s*14.13,146,7.5,1.18),(s*14.93,143,7.62,.04)],self.light,7,True)
            for k in range(3):
                path = []
                for j in range(16):
                    a = tau*k/3+j*1.07
                    path.append((s*(12.38+3.01*sin(j*pi/19)+1.4*sin(a)),
                                 151-j*1.63,-4.92+j*.98+1.3*cos(a*2),1.96-j*.048))
                strand(path, (self.base,self.light,self.deep)[k],7)
            oval((s*14.29,126.65,9.78),(2.31,1.71,2.32),self.face.outfit)
            strand([(s*14.29,126.3,9.81,1.8),(s*13.84,124.13,11.2,2.24),
                    (s*14.9,121.33,12.8,.08)],self.base,7,True)

    def work_hat(self):
        if self.style == 'beanie':
            self.crown([(155.98,16.45),(156.32,18.07),(157.12,18.68),(161,18.7),
                        (162.34,17.9),(162.41,17.39),(166.93,16.32),(171.37,12.15),
                        (173.86,7.79),(175,.01)],self.face.outfit)
            for i in range(42):
                a = i*tau/42
                strand([(r*sin(a),y,r*1.04*cos(a)-.66,w) for r,y,w in
                        [(18.3,156.8,.18),(18.45,159,.47),(18.33,161.74,.24)]],
                       self.face.outfit,5)
            oval((7,159.42,17.52),(1.68,1.97,.66),self.face.accent,10,6,.41)
        else:
            self.crown([(157.84,16),(157.91,20.44),(158.19,20.71),(158.79,20.74),
                        (159.22,17.87),(161.8,17.77),(165.24,17.19),(169.2,15.12),
                        (172.12,11.87),(173.8,6.93),(174.34,.01)],self.face.accent)
            for x in (-7,0,7):
                strand([(x,y-.17*abs(x),z,w) for y,z,w in
                        [(161.9,16.01,.95),(167,15,1.28),(172,10,1.51),(174,1,1.59),
                         (172,-10,1.41),(167,-15,1.34),(163,-16,.87)]],self.face.accent,8,True)
            oval((0,164,17.47),(3.41,3.38,.83),self.face.outfit,12,7)


def flower(center, petals, core, scale=1):
    x,y,z = center
    for i in range(6):
        a = i*tau/6
        oval((x+scale*1.56*cos(a),y+scale*1.56*sin(a),z),
             (1.27*scale,1.27*scale,.66*scale),petals,8,5)
    oval((x,y,z+.58*scale),(1.18*scale,1.18*scale,.83*scale),core,9,5)


def build(id, app):
    face = Portrait(id, app)
    face.sculpt()
    face.eyes()
    face.smile()
    model.part('Head')
    hair = Hair(face,app['prop'])
    hair.cap()
    if hair.style in ('book','curls'):
        hair.curls()
    elif hair.style in ('nurse_cross','bun'):
        hair.bun()
    elif hair.style == 'apron':
        hair.bob()
    elif hair.style == 'laptop':
        hair.waves()
    elif hair.style == 'part':
        hair.sweep()
    elif hair.style == 'trucker_cap':
        hair.trucker()
    elif hair.style == 'straw_hat':
        hair.straw()
    elif hair.style in ('hardhat','beanie'):
        hair.work_hat()
