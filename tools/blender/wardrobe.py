"""Cedar Valley clothing patterns. Dimensions are centimetres, +Z faces the camera."""
from math import cos, sin, tau
from model import part, ball, box
from pickup import block, line, pin, surface, xyz

IVORY = '#ffefd2'
BRASS = '#e8ab58'
BOOTS = '#934e2c'
INK = '#292735'
SLATE = '#3d5263'
STEEL = '#b4c9cb'
TEAL = '#285362'
DENIM = '#386287'
BOTH = (-1, 1)


def tint(color, factor):
    return '#' + ''.join(f'{min(255,round(c*factor)):02x}' for c in bytes.fromhex(color[1:]))


def oval(pos, size, paint, n=10, rings=6, rot=(0,0,0)):
    ball(xyz(*pos), xyz(*size), paint, n, rings, rot)


def form(rows, color, n=12, power=1):
    """Loft sections (height, x radius, z radius, z, x, hem slope) into one sewn piece."""
    def curve(v):
        return abs(v)**power * (-1 if v < 0 else 1)
    ring = [(curve(sin(tau*i/n)), curve(cos(tau*i/n))) for i in range(n)]
    vertices = []
    for y, w, d, *offsets in rows:
        z, x, slope = (offsets + [0,0,0])[:3]
        vertices.append([(x+w*u, y+slope*u, z+d*v) for u,v in ring])
    surface(vertices, [color]*(len(rows)-1) if isinstance(color, str) else color)


def band(x, y, z, radius, width, colors, depth=1):
    length = len(colors)
    form([(y+width*(i/length-.5), radius, radius*depth, z, x)
          for i in range(length+1)], colors)


def stud(x, y, z, color=BRASS, r=1):
    pin((x,y,z-.75), (x,y,z+.3), r, tint(color,.65), 10)
    oval((x,y,z+.3), (r*.86,r*.86,.42*r), color, 8, 4)


class Shirt:
    """Use one curved pattern for the garment, appliqué, seams and piping."""
    def __init__(self, name, app):
        self.name = name
        self.outfit = app['outfit']
        self.accent = app['accent']
        self.skin = app['skin']
        self.style = app['prop']
        self.crew = self.style == 'hardhat'
        self.casual = name == 'neighbor'
        self.cloth = self.outfit
        if name == 'dale':
            self.shape = [(84,19,13.5),(86,20,14),(90,20.6,14.6),(91,20,14.2),
                          (93,21.4,15,1),(96,21.7,15.6,1),(105,21.9,16,.8),
                          (115,22.8,15.7),(121,23.8,14.8),(126,23,12),(129,18,10),(132,9,8)]
        elif name in ('jaylen','priya','neighbor'):
            self.shape = [(82,17.4,12.5),(84,19,13.5),(88,18.8,13),(89,18.6,12.8),
                          (90,20,14),(93,20.8,14.8),(96,19.8,14),(103,19.4,13),
                          (114,20.4,14),(122,22,13.5),(126,21,11),(129,16,9),(131,8.6,7.5)]
        else:
            self.shape = [(82,18.8,12.5),(83,19.5,13.7),(91,18.8,12.8),(96,17.6,12),
                          (101,16.7,11.8),(105,17.4,12.3),(113,19.6,14.5,1),
                          (117,20.5,14.1,1),(123,21,12.1),(126,20,10.5),(129,15,9),(131,8,6.5)]
        form(self.shape, self.cloth, 24)
        form([(120,10,8),(128,8,7),(135,7.6,7.1),(144,8,7.8)],
             self.skin if self.casual else [tint(self.skin,.87),self.skin,tint(self.skin,.83)], 16)

    def point(self, x, y, lift=.6, back=False):
        rows = self.shape
        for i in range(1,len(rows)):
            if y <= rows[i][0]:
                break
        a, b = rows[i-1], rows[i]
        t = min(1,max(0,(y-a[0])/(b[0]-a[0])))
        w,d,z = [v+t*(u-v) for v,u in zip((*a,0)[1:4],(*b,0)[1:4])]
        height = d*max(.01,1-(x/w)**2)**.5 + lift
        return x,y,z-height if back else z+height

    def patch(self, rows, color, lift=.6, n=10, back=False):
        # Each row gives height, half-width, optional centre and depth.
        pts = []
        for y,w,*opts in rows:
            x = opts[0] if opts else 0
            height = opts[1] if len(opts)>1 else lift
            pts.append([self.point(x + w*(i*2/n-1),y,height,back) for i in range(n+1)])
        surface(pts, [color]*(len(rows)-1) if isinstance(color,str) else color,
                reverse=back, closed=False, capped=False)

    def seam(self, path, width, color, lift=.8, back=False):
        line([self.point(x,y,lift,back) for x,y in path],width,color)

    def neckline(self, rows, lift=1):
        # Carry the opening to the neck itself. A flat cutoff along the
        # shoulder looks like a horizontal stripe at street level.
        top = self.shape[-1][0]
        end = [(129,7.53),(top,7.58)]
        self.patch(rows+end,self.skin,lift,12)
        rim = [self.point(7.58*i/6,top,lift) for i in range(-6,7)]
        join = [(6.84*sin(1.35*i/6),134.1,6.48*cos(1.35*i/6)) for i in range(-6,7)]
        surface([rim,join],[self.skin],closed=False,capped=False)

    def opening(self, inner, width, trim):
        o = self.outfit
        hem = self.shape[0][0]
        rows = [(max(hem+1,y),w) for y,w in [(83,width),(88,width),(91,width+.4),
                (96,width+.5),(105,width+1),(114,width+2.7),(122,7),(126,8),(129,9)]]
        self.patch(rows,inner,.87)
        self.neckline([(122.2,.1),(123.35,4.16),(126,6.97)],1.38)
        self.seam([(-7,126),(-4,123.4),(0,122.2),(4,123.4),(7,126)],.87,tint(inner,.78),1.66)
        for s in BOTH:
            track = [(s*w,y) for y,w in rows]
            self.seam(track,1.26,INK if self.casual else tint(o,.67),.92)
            self.seam([(x+s*.65,y) for x,y in track],.76,trim,1.65)
            self.seam([(x+s*2,y) for x,y in track[:-1]],.2,trim,1.1)
            self.seam([(s*7,91),(s*11,95),(s*15,99)],1.1,INK if self.casual else tint(o,.68))
            self.seam([(s*7,92),(s*11,96),(s*15,100)],.7,o,1.1)


def hand(s, skin):
    x = 25*s
    form([(64,1,2,1.8,x),(65,2.2,4.15,2,x),(67,2.55,4.5,2,x),
          (71,2.85,4,2,x),(74,2.6,3.3,2,x),(77,2.6,3,2,x)],skin,10)
    # Fingers curl successively further into the palm, thumb opposes them.
    for i, tip in enumerate((59.4,58.6,59.2,60.6)):
        z = 5.1-i*2.06
        bend = 1.95+i*.27
        form([(tip,.34,.4,z,x-s*bend),(tip+.5,.94,.96,z,x-s*bend),
              (tip+2.4,1,1,z,x-s*bend*.32),(64.7,1.37,1.12,z,x),
              (67,1.65,1.22,z,x)],skin,7)
    form([(62,.36,.52,7.55,x-s*3.3),(62.6,1.1,1.2,7.5,x-s*3.1),
          (65,1.35,1.6,7,x-s*2.15),(68,1.7,1.96,5.7,x-s*1.38),
          (71,1.9,2.4,4.15,x-s*1.2),(72,1.2,1.35,3.4,x-s)],skin,9)


def arm(shirt, s, side):
    name, skin, accent = shirt.name,shirt.skin,shirt.accent
    varsity = name == 'jaylen'
    short = name in ('rosa','mei','tessa')
    c = IVORY if varsity else SLATE if shirt.style=='beanie' else shirt.cloth
    dark = SLATE if shirt.casual else tint(c,.8)
    part('Shoulder'+side)
    if short:
        form([(92,1.4,2,0,s*24),(93,4,4.3,0,s*24),(97,5.55,6,0,s*24),
              (105,6.3,6.7,0,s*23.3),(117,6.35,7.6,0,s*22)],skin,12)
        end = 109 if name=='rosa' else 104
        shoulder = [(end,7.4,8,0,s*23), (end+2,7.8,8.4,0,s*23),
                    (end+4,7.5,8,0,s*22.8,-s)]
        band(s*23,end+1.3,0,7.93,3.7,[dark,c,
             IVORY if name in ('mei','rosa') else tint(c,1.22)],1.09)
    else:
        shoulder = [(91,2,3,0,24*s),(92,4.6,5,0,24*s),(95,6.7,7,0,s*24),
                    (99,7.3,7.5,0,s*24),(102,7,7.3,0,s*23.6,s*.4),
                    (104,7.8,8.4,0,s*23.2,-s),(106,7.9,8.2,0,s*23,-s*.5),
                    (109,7,7.6,0,s*23,s*.8)]
    form(shoulder+[(116,8,8.8,0,22*s),(121,8.1,9,0,21.5*s),(125,7,8,0,21*s),
                   (128,5.3,6.2,0,20*s),(130,2,2,0,19*s)],c,14)
    if varsity or name=='dale':
        band(s*22.1,115,0,8.16,5,[shirt.outfit,accent,shirt.outfit] if varsity
             else [tint(c,.87),tint(c,1.15),tint(c,.87)],1.12)
    if name=='dale' and s<0:
        # A sunset freight-company patch on the driver's sleeve.
        oval((-29.4,116,0),(1.18,4.6,5),INK)
        oval((-30.1,116,0),(.86,3.8,4.2),BRASS)
        oval((-30.5,114.7,0),(.84,2.2,3.77),accent)
        for z in (-2,0,2):
            line([(-31.2,114,z),(-31.3,116,z)],.37,IVORY)
    part('Elbow'+side)
    if short:
        form([(71,1.75,2,2,25*s),(74,3,3.5,2,25*s),(81,3.7,4.6,1,25*s),
              (90,5.75,6,0,24.6*s),(94,5.85,6,0,24*s),(98,5.5,5.5,0,24*s),
              (101,4,4,0,24*s),(102,1,1,0,24*s)],skin)
    else:
        form([(73,3.1,3.8,2,25*s),(75,5.5,5.9,2,25*s),(79,6.2,7,1.7,25*s),
              (82,7,7.6,1.25,25*s,s*1.2),(84,6.4,7,1,25*s,-s),
              (87,7,7.2,1,24.8*s,s*.82),(95,7.2,7.6,0,24*s),
              (98,6.6,7,0,24*s),(101,4.8,5,0,24*s),(103,1,1,0,s*24)],c)
        band(25*s,76.2,1.95,6.67,6,[shirt.outfit,accent,shirt.outfit,IVORY,shirt.outfit]
             if varsity else [dark,c,c,dark],1.12)
    if (name=='rosa' and s==1) or (name=='priya' and s==-1):
        band(25*s,77,1.65,4 if short else 6.3,3.3,[INK],1.17)
        k = 29.3 if short else 31
        pin((s*(k-1),77,1.65),(s*k,77,1.65),2.66,STEEL,12)
        pin((s*k,77,1.65),(s*(k+.3),77,1.65),2.19,INK,12)
        line([(s*(k+.4),78.5,1.65),(s*(k+.4),77,1.65),(s*(k+.4),76.2,.45)],.22,accent)
    if name=='mei' and s==1:
        for y in (76,77.7,79.5):
            band(25*s,y,1.55,3.85,1,[BRASS],1.18)
    part('Hand'+side)
    hand(s,skin)


def leg(name, accent, pants, s, side):
    boots = name in ('dale','tessa')
    x = s*10
    dark = tint(pants,.78)
    light = tint(pants,1.26)
    part('Thigh'+side)
    form([(37.7,2,2,0,x),(39,5.5,5.5,0,x),(42,7.1,7.7,.3,x),(45,7.4,8,.32,x),
          (47,7.8,8.4,.24,x,s*1.13),(49,7.5,8.1,0,x,-s*.6),
          (51,7.9,8.7,.18,x,-s*1.31),(54,8,9,0,x),(65,9,10.2,0,x),
          (75,9.6,11.2,0,x),(79,9.48,11.08,0,x),(82,8.4,9.3,0,x),
          (85,6.1,7.25,0,x),(88,3,3,0,x)],pants)
    line([(s*17.5,47,.4),(s*17.75,54,.5),(s*18.95,65,.5),(s*19.5,75,.5),
          (s*19.38,79,.5)],.28,light)
    if name in ('dale','rosa') and s==1:
        block((18.5,66,0),(2.66,14,13.5),dark,1.15,2)
        block((19.25,70,0),(3,4.5,14),light,1.3,2)
        pin((20.6,70,0),(21,70,0),1,BRASS if boots else STEEL)
    part('Knee'+side)
    form([(7.3,4.5,5,0,x),(10,5.72,5.73,0,x),(13,6.5,6.8,0,x),
          (15,7,7.4,-.4,x,s),(17,6.5,7.1,-.6,x,-s),(20,6.6,7.4,-.8,x),
          (29,7.35,8,-1.45,x),(34,7.45,8.15,-1.26,x),(37.6,7.05,7.6,-.52,x,-s*.8),
          (39,7.56,8.31,-.35,x,s*.74),(40.5,7.02,7.8,0,x,s*.93),
          (42.5,6.96,7.1,.3,x),(45,6.6,7,.23,x),(48,5,5,0,x),(50,1.6,1.7,0,x)],pants)
    line([(s*16.4,18,-.2),(s*17.27,29,-.65),(s*17.4,34,-.5),(s*17.14,42,.4)],.26,light)
    if name=='tessa':
        form([(6,6.6,7,0,x),(12,7.4,8,0,x),(22,7.7,9,-1,x),
              (24,8.2,9.4,-1,x),(26,8,9,-1,x)],['#4c352b',BOOTS,'#613b2b','#ce8643'])
    else:
        band(x,14.7 if boots else 12,0,7.24,4.3,[dark,light,light],1.17)
    part('Ankle'+side)
    c = BOOTS if boots else {'jaylen':'#ad493c','rosa':'#f4f1e8','priya':'#504971'}.get(name,INK)
    sole = '#402a28' if boots else '#efe0ca'
    form([(0,6.45,11.8,5,x),(1,7.12,12.65,5.4,x),(2.7,7.15,12.7,5.4,x),
          (3.6,7.13,12.65,5.4,x),(4.2,6.96,12.5,5.4,x),(6.1,6.8,12,5.4,x),
          (7.1,6.62,11,4.8,x),(8,6.5,8.5,2.6,x),(10,6.4,7.4,.67,x),
          (12,6.3,6.8,0,x)], [INK,sole,sole,tint(c,.88),c,c,c,c,tint(c,.78)],16,.7)
    for i in range(3):
        y,z = 8.08+i*1.21,11.36-i*1.61
        line([(x-3.6,y-.55,z-.7),(x,y,z+.2),(x+3.6,y-.55,z-.7)],.4,
             IVORY if not boots and name!='rosa' else '#c98751' if boots else '#3898b5')
    line([(x+s*5.8,6.2,12),(x+s*6.7,5.4,8),(x+s*6.97,5.2,5),
          (x+s*6.75,7.4,2),(x+s*6.5,8.1,-1)],.69,accent if not boots else '#c9834a')


def dale(t):
    # A shearling-lined denim trucker jacket over a henley. Raised seams catch
    # the light along the yoke and the snapped pocket flaps.
    o = t.outfit
    light = tint(o,1.23)
    dark = tint(o,.72)
    thread = '#d6ab70'
    t.opening(t.accent,2.7,thread)
    t.seam([(0,122.5),(0,118),(0,113)],1.19,'#ad3528',1.35)
    for y in (115,120):
        stud(*t.point(0,y,2.4),IVORY,.68)
    for s in BOTH:
        t.seam([(s*7,115),(s*11,116.3),(s*15,117.5),(s*19,119.4)],1.05,dark)
        t.seam([(s*7,115.5),(s*11,116.8),(s*15,118),(s*19,119.9)],.35,thread,1.5)
        t.patch([(101,1,11*s),(103,5,11*s),(113.7,5,11*s)],tint(o,1.08),1.2)
        t.patch([(108,.5,11*s),(110,5.45,11*s),(114,5.5,11*s)],light,1.94)
        t.seam([(s*6,112),(s*6,103),(s*11,101),(s*16,103),(s*16,112)],.23,thread,1.36)
        t.seam([(s*5.5,110),(s*11,108),(s*16.5,110)],.42,dark,2.25)
        stud(*t.point(s*11,111,2.52))
        t.seam([(s*14,87),(s*15,94),(s*16,101)],.32,thread)
        # Loft the folded collar, rolled edge and lining separately.
        t.patch([(115,.3,s*14,2.3),(119,4,s*13,2.7),(125,5.9,s*11,3.5),
                 (129,3.5,s*11,3.2),(131,1.2,s*9,2)],'#c59763')
        t.patch([(116,.25,s*14,3),(119,4,s*13,3.2),(125,6,s*11,4),
                 (129,3.5,s*11,3.8),(131,1.2,s*9,2.65)],'#eed7b0')
        t.seam([(s*14,116.4),(s*9,119.3),(s*6,124),(s*7,129)],.93,IVORY,4)
    for y in range(89,112,7):
        stud(*t.point(4+(y-89)*.116,y,2.3),BRASS,.68)
    t.patch([(116,3),(119,18),(123,18),(126,16),(129,11)],light,.63,14,True)
    t.seam([(-17,119),(-10,118),(-3,116),(3,116),(10,118),(17,119)],.41,
           thread,1.15,True)
    oval((0,129,-5.5),(15.1,4.1,8), '#ead2aa',16)


def rosa(t):
    # Cross-over scrub neckline, stethoscope, clip-on clinic ID and pens.
    o = t.outfit
    dark = tint(o,.68)
    bright = '#a3e8e1'
    t.neckline([(114,.15),(117,2),(123,5.4),(126,7.5)],.72)
    for s in BOTH:
        v = [(s*8.1,128.7),(s*5.4,123),(s*2.75,118.5),(0,114)]
        t.seam(v,1.64,dark,.88)
        t.seam(v,1.08,bright,1.72)
        line([(s*12.4,113,14.8),(s*12.2,117,14.2),(s*10.2,122,12.92),
              (s*8.7,128,10),(s*8.7,131,4),(s*8.7,131,-4.6),(s*5.8,130,-8),
              (0,129,-10)],.86,INK,7)
    line([(12.4,116,14.2),(12.4,112,14.8),(11.5,107,14.2),(9.9,103,14.6)],.83,TEAL)
    pin((9.9,102.6,12),(9.9,102.6,15.1),3.45,INK,16)
    stud(9.9,102.6,15.2,STEEL,3.25)
    stud(9.9,102.6,16.2,TEAL,2.18)
    line([(-12.4,115,14.5),(-12.3,111,15),(-10,107,15.7)],.87,TEAL)
    for s in BOTH:
        line([(-10,108,15.6),(-10+2*s,105.5,15.5),(-10+3*s,102,14.5),
              (-10+2.7*s,100.7,14.3),(-10+1.3*s,100,14.2)],.53,STEEL,6)
        oval((-10+s*1.25,100,14.2),(.84,.68,.88),INK,8,4)
    # Encased badge sits clear of the crossed trim.
    block((4.4,110,16.5),(8.6,8.9,1.04),TEAL,.45,1)
    block((4.4,110,17.1),(7.5,7.7,.64),IVORY,.28,1)
    block((4.4,114.5,17.2),(2.4,2.6,1.4),STEEL,.6,1)
    for wh in ((1.54,4.6),(4.6,1.54)):
        block((4.4,111,17.52),(*wh,.33),t.accent)
    for x in (2,4,6):
        block((x,107.7,17.52),(1.05,.55,.21),TEAL)
    for s in BOTH:
        t.patch([(84,4.5,9*s),(86,6,9*s),(95,5.4,9*s)],tint(o,1.07),1)
        t.seam([(s*3.7,94.8),(s*8.7,94.8),(s*14.5,94.8)],.68,dark,1.27)
    for i,color in enumerate([t.accent,IVORY]):
        x = -6.1-i*1.85
        line([t.point(x,95,1), t.point(x-.5,99,1.5)],.72,color)


def pinafore(t, denim):
    # Curved bib with two buckled shoulder straps. The apron ties around the
    # back. The denim overalls have a full back and a little peach pin.
    c = DENIM if denim else t.accent
    edge = tint(c,.77)
    trim = '#e9bd76' if denim else '#c88e66'
    strap = 2.55 if denim else 1.7
    t.neckline([(122,.12),(123,4),(125,6.6)])
    for s in BOTH:
        t.patch([(109,strap,9*s),(113,strap,9*s),(117,strap,9.4*s),
                 (123,strap,10*s),(126,strap,10.5*s),(129,strap,10.5*s)],c,1)
        line([(10.5*s,128,8),(10.5*s,129.5,6.2),(10.5*s,130,2),
              (10.5*s,130,-3),(10.5*s,129,-7.6)],strap*.77,c)
        t.patch([(93,strap,15*s),(100,strap,12*s),(114,strap,10*s),
                 (123,strap,10*s),(129,strap,10.5*s)],c,1.21,6,True)
        t.seam([(10.8*s,111),(11.1*s,117),(11.8*s,123),(12*s,129)],.22,trim,1.34)
    t.patch([(83,18),(91,17.6),(96,14),(101,12.9),(105,12.5),
             (113,12.25)],c,1.52,14)
    t.seam([(-12.25,113),(-8,113),(-3,113),(3,113),(8,113),(12.25,113)],.52,edge,1.87)
    for s in BOTH:
        t.seam([(s*18,83),(s*17.5,91),(s*13.85,96),(s*12.9,101),(s*12.35,113)],.61,edge,1.69)
        t.seam([(s*16,85),(s*16,91),(s*13,96),(s*12,101),(s*11.4,112)],.21,trim,1.98)
        stud(*t.point(s*9,111.25,2.51),BRASS,1.24)
        if denim:
            line([(s*6.15,113,15.7),(s*6.15,116,15.9),(s*11.8,116,13.84),
                  (s*11.8,113,13.8)],.5,BRASS)
    t.patch([(97,3.6),(98.4,7.25),(104.7,7.25),(106,7.25)],[c,c,edge],2.1)
    t.seam([(-7.1,105),(-7.1,98.4),(-3,97),(3,97),(7.1,98.4),(7.1,105)],.26,trim,2.45)
    if denim:
        form([(80.5,19.8,13.86),(82,20.4,14.17),(87,20.22,13.98),(92.5,19.63,13.45)],
             [edge,c,c],20)
        t.patch([(85,17),(93,14),(103,9.6),(110,10.5)],c,1.6,10,True)
        for s in BOTH:
            oval((s*.97,108.3,17.8),(1.79,2.24,.97),'#fc8453',10,6,(0,0,-s*.3))
        oval((1.64,110.9,18.12),(2,.84,.74),'#95bc59',10,5,(0,0,.36))
        # Knotted neck kerchief with short tails.
        for s in BOTH:
            t.seam([(s*9,129),(s*8,126),(s*6.4,123),(s*4,120),(0,118)],
                   2.25,t.accent,2.4)
        t.seam([(-8,128),(-6,125),(-4,123),(0,122),(4,123),(6,125),(8,128)],1.15,
               tint(t.outfit,1.15),1.57)
        oval((0,118,17.6),(3.9,2.6,2.7),t.accent)
        t.patch([(112,.1,5),(117,2.25,3),(119,.8,1)],t.accent,4.38)
    else:
        for y in (86,88.6):
            t.seam([(-15,y),(-10,y),(-5,y),(0,y),(5,y),(10,y),(15,y)],.56,t.outfit,2.01)
        # Café cup and two curls of steam stitched onto the front pocket.
        t.patch([(98.7,2.35),(99.6,3.25),(102.9,3.8)],t.outfit,2.75)
        t.seam([(3.37,102.7),(4.88,102.1),(4.93,100.65),(3.12,100.15)],.52,t.outfit,2.92)
        for x in (-1.6,1.21):
            t.seam([(x,104.17),(x+.57,105.4),(x-.47,106.63),(x,108.3)],.37,t.outfit,3)
        band(0,92,0,19.43,3.8,[edge,c,c],.693)
        for s in BOTH:
            oval((s*5.25,92.38,-16),(6,3.45,1.85),c,12,6,(0,0,s*.3))
            oval((s*5.71,84.8,-15.6),(2.3,8.66,1.02),c,10,6,(0,0,s*.57))
        oval((0,92,-17.57),(3.2,3.21,2.27),c)
        t.seam([(-9,129),(-7,125),(-4,123),(0,122),(4,123),(7,125),(9,129)],1.5,c,1)
        for y in (116,120):
            stud(*t.point(0,y,.82),c,.85)


def jaylen(t):
    # Varsity jacket with striped ribbing and a chenille Cedar Valley patch.
    c, a = t.outfit,t.accent
    band(0,85,0,19.93,6,[c,IVORY,c,a,c],.728)
    band(0,130,0,11.21,4,[c,IVORY,a,c],.861)
    t.seam([(0,y) for y,_w,*_ in t.shape],1.52,tint(c,.8),1.23)
    for y in range(91,129,7):
        stud(*t.point(0,y,2.81),IVORY,.96)
    for s in BOTH:
        t.seam([(s*6,93),(s*9.3,96),(s*12.6,99)],1.45,'#713039')
        t.seam([(s*6,94.2),(s*9.3,97.2),(s*12.6,100.2)],.86,a,1)
        # Padded straps contour over the shoulder and down to the side of the pack.
        line([(s*17,93,-15),(s*19,96,-5),(s*19.3,98,1),(s*17,102,6),
              (s*15,111,10),(s*14,119,10.8),(s*14,125,8.5),
              (s*14,128.9,6.51),(s*14,129.7,1),(s*14,127,-8),(s*14,119,-16)],2.61,TEAL,8)
        line([(s*15,111,12.52),(s*14,119,13.35),(s*14,125,11.05),
              (s*14,129.9,8.91),(s*14,132.2,1),(s*14,129.4,-8)],.51,'#6faeb1')
        block((s*16,107,10.67),(5.5,2.85,2.9),INK,.87,1)
        block((s*16,107.2,12.16),(3.65,.85,.57),BRASS)
    letter = [(10.27,115.5),(10.27,117),(5.8,117),(4.3,115.4),
              (4.3,110.4),(5.8,109),(10.27,109),(10.27,110.85)]
    t.seam(letter,1.76,IVORY,1.65)
    t.seam(letter,1.06,a,2.91)
    for y in (112,115):
        t.seam([(-9.7,y),(-4.8,y)],.79,IVORY,1)
    block((0,106,-18.2),(34,39,17),TEAL,7.5,4)
    block((0,103,-24.71),(33,29.5,7.45),'#40777b',3.3,3)
    block((0,100,-28.4),(26,18,7.45),TEAL,3.3,3)
    block((0,105,-31.65),(23,2,1.38),INK,.64,1)
    block((-8.4,104,-32.68),(1.34,4.2,1.55),BRASS,.61,1)
    block((0,98.75,-32.22),(10,5,1.44),a,.67,1)
    block((0,98.75,-33.04),(6,1.1,.53),TEAL)
    line([(-6,124,-17),(-5,128,-17),(-3,129,-17),(3,129,-17),(5,128,-17),(6,124,-17)],1.34,INK)
    # Paper edges and the two boards of the notebook peeking out at the side.
    block((-15,109,-19.1),(4.2,19,12),IVORY,.78,2)
    for i in (-1,1):
        block((-15+i*2.16,109,-19.1),(.65,20,12.6),a,.29,1)
    block((-15,101,-19.1),(7.44,13,14.2),'#37696d',2.1,2)


def priya(t):
    c, a = t.outfit, t.accent
    t.opening('#eed6c8',4.1,a)
    # Folded hood and stereo headphones resting around the neck.
    oval((0,123,-10.62),(21.4,10.9,10.19),'#453771',16,8)
    oval((0,126.3,-9.12),(19.5,7.75,8.6),c,16)
    for s in BOTH:
        line([(0,124,-14),(s*8,125,-13),(s*13,127,-9.1),(s*14,128,-3),
              (s*14,127,4),(s*13,123,10),(s*11,120,13)],1.76,INK,8)
        line([(s*13.52,128,-9),(s*14.38,129,-3),(s*14.75,128,4),(s*13.84,124,10)],.57,a)
        oval((s*10.53,120,12.22),(5.96,6.95,4.5),INK,14,7)
        oval((s*11.5,120,14.32),(5.38,6.29,3.51),STEEL,14,7)
        oval((s*11.8,120,15.24),(5.16,5.93,3.51),SLATE,14,7)
        oval((s*11.82,120.2,16.92),(3.94,4.56,2.09),a,12)
        oval((s*11.82,120.2,17.5),(3.02,3.61,1.85),INK,12)
    # Crossbody shoulder strap and a padded laptop satchel against the back.
    strap = [(14,128.6,-7),(14,130,2),(14,126,10),(12,121,12),
             (11,116,14),(9,113,16),(5,109,17.3),(0,104,17.4),(-5,99,17.45),
             (-10,94,16.21),(-15,90,12.63),(-18,87,8),(-19,86,-5),(-16,86,-14)]
    line(strap,2.36,INK,8)
    line([(x,y,z+2.35) for x,y,z in strap[5:-2]],.44,a)
    box(xyz(-6.5,97.47,19.71),xyz(5.43,4.7,2.4),STEEL,.00087,2,(0,0,.8))
    box(xyz(-6.5,97.47,21),xyz(4.16,2.5,.52),INK,.0002,1,(0,0,.8))
    block((-1,92,-16.59),(38.5,26.8,8.24),INK,2.85,3)
    block((-1,95,-18.25),(35.55,24,4.2),STEEL,1.45,2)
    block((-1,90,-19.78),(37.68,22,6.8),SLATE,2.7,2)
    block((-1,96,-22.14),(37.92,12.74,6.2),TEAL,2.65,2)
    for s in BOTH:
        block((-1+11*s,90,-25),(3.7,7,2.03),INK,.94,2)
        block((-1+11*s,90,-26.24),(2.68,1.4,.58),a)
    for x,h in ((-4,3),(-1,6),(2,4)):
        block((x,96,-25.49),(1.33,h,1),a,.41,1)


def neighbor(t):
    # Keep jacket, skin, hair and trim as exact colour keys for the town palette.
    o, a = t.outfit,t.accent
    if t.style=='beanie':
        # Quilted gilet, knit collar and sleeves.
        for y,w,d in [(86,19.7,14),(94,21.1,15.3),(103,20.6,14),
                      (112,21.4,15),(121,22.63,14.72)]:
            form([(y-4,w-.7,d-1.32),(y-2,w,d),(y+2,w,d),(y+4,w-.7,d-1.32)],o,16)
        band(0,129,0,11.21,6,[SLATE,a,SLATE],.86)
        track = [(0,83,14.4),(0,90,15.27),(0,94,15.4),(0,103,14.1),
                 (0,112,15.35),(0,121,14.9),(0,125,13.67),(0,130,9.9)]
        line(track,1.25,SLATE)
        line([(x,y,z+1) for x,y,z in track],.55,a)
        for s in BOTH:
            line([(s*8,92,14.13),(s*11,96,12.93),(s*15,100,10.65)],1.15,SLATE)
        return
    if t.style=='curls':
        # Team warmup with striped ribbing and a contrasting hood.
        band(0,85,0,19.93,6,[o,a,o,IVORY,o],.728)
        band(0,130,0,10.39,4,[o,a,o],.89)
        oval((0,121,-12.62),(18.35,12.62,9.94),a,14,7)
        for s in BOTH:
            t.seam([(0,106),(s*6,109),(s*12,113),(s*18,118)],2.01,a,1)
            t.seam([(0,101),(s*6,104),(s*12,108),(s*18,113)],.81,IVORY,1)
            t.seam([(s*3.45,129.84),(s*4,126),(s*4,122),(s*4.82,116)],.65,SLATE,1.43)
            stud(*t.point(s*4.82,115.5,1.65),a,.73)
        return
    t.opening('#f5e4d1',3.62,SLATE)
    band(0,85,0,19.9,5,[SLATE,o,o],.727)
    for s in BOTH:
        t.patch([(115,.32,s*11,2.8),(120,4,s*11,3.39),(126,4.9,s*10,3.39),
                 (129,2.9,s*10,3.35)],o)
        t.seam([(s*11,116),(s*7,120),(s*5.2,126),(s*7,129)],.63,SLATE,3.57)
        if not t.crew:
            t.seam([(s*7,110),(s*10,111),(s*14,112)],.86,a,1.2)
        if t.crew:
            for back in (False,True):
                t.patch([(89,2.43,11*s),(93,2.43,11*s),(101,2.43,11*s),
                         (114,2.43,11*s),(118,2.43,11*s)],a,2.61,6,back)
                t.seam([(11*s,89),(11*s,93),(11*s,101),(11*s,114),
                        (11*s,118)],.82,'#fffabe',3,back)
    oval((0,129,-6),(13.6,3.51,6.37),o,14)
    if t.crew:
        band(0,95,0,21.07,5.65,[a,'#fffabe',a],.82)
    elif t.style=='bun':
        oval((0,127,1),(14.65,5.41,13.6),a,16,8)
        oval((0,123,4),(14.46,4.68,13.45),a,16,8)
        oval((8,116,15.5),(3.65,10.89,2.72),a,12,6,(0,0,.34))
        oval((6,121,15.5),(4.7,3.68,3.31),a)
    else:
        stud(*t.point(-9,115.5,1.2),a,1.91)
        stud(*t.point(-9,115.5,2.1),TEAL,.86)


def build(name, app):
    pants = {'dale':'#384866','rosa':'#236b88','tessa':DENIM,'jaylen':'#455872',
             'mei':'#44415a','priya':'#373457'}.get(name,'#36475e')
    part('Pelvis')
    # Taper above the hip pivots to stay inside the coat even when twisted.
    form([(73,8,6.5),(75,14.6,9.4),(78.5,18.4,11.54),
          (80.7,18.5,11.52),(83,16.3,10.2),(86,15,9.4),(91,12,8)],pants,18,.86)
    part('Spine')
    shirt = Shirt(name,app)
    if name in ('tessa','mei'):
        pinafore(shirt,name=='tessa')
    else:
        {'rosa':rosa,'dale':dale,'jaylen':jaylen,'priya':priya,'neighbor':neighbor}[name](shirt)
    for s,side in [(-1,'R'),(1,'L')]:
        arm(shirt,s,side)
        leg(name,app['accent'],pants,s,side)
