"""Line crew van with a modular equipment bay and a folding roof ladder."""
from math import cos, sin, pi, tau
from model import part, mesh
from pickup import block, line, pin, xyz, turned, shell, SHADOW, NICKEL, CHROME


def build(coop=False):
    base, belt, accent, edge, metal, light = (
        ('#fff1d0', '#06796a', '#f69a27', '#ffc451', '#26635c', '#ffe997') if coop else
        ('#343851', '#6435ae', '#ad8ffd', '#b8eaff', '#596583', '#5af6ff'))
    glass = '#153545' if coop else '#121831'
    part('Low chassis • battery and insulated step')
    block((0, 36, 0), (148, 24, 346), SHADOW, 5, 1)
    shell([(31,78,-180,177,21,None),(40,88,-187,184,25,metal),
           (67,91,-188,188,25,base),(83,92,-188,188,24,belt),
           (87,92,-188,188,24,edge),(108,91,-186,183,25,base),
           (122,89,-184,174,25,base)],steps=4)
    part('Windshield • curved, divided canopy')
    shell([(112,90,35,181,22,None),(120,91,34,178,20,glass),
           (173,84,39,150,26,'#2a4e60' if coop else '#333b5e'),
           (187,82,41,140,24,glass),(197,78,43,136,26,metal),
           (203,69,54,128,23,base)])
    line([(0,118,181),(0,170,154),(0,189,142)],2.4,metal)
    for side in [-1,1]:
        line([(side*88,113,79),(side*83,184,72),(side*70,198,72)],3,base)
        pin((side*79,128,137),(side*98,128,130),2,metal)
        block((side*98,130,130),(9,18,12),belt,3,1)
    part('Power module • rear lockers and twin roller doors')
    shell([(97,87,-188,62,14,None),(118,92,-188,61,16,belt),
           (193,92,-188,61,16,base),(204,91,-186,62,17,base),
           (211,86,-183,55,16,belt),(216,70,-174,46,12,metal)])
    for side in [-1,1]:
        def panel(y,z,h,w,color,d=93,r=2):
            block((side*d,y,z),(3,h,w),color,r,1)
        panel(148,-64,95,203,SHADOW)
        panel(148,-67,90,198,belt,95)
        for k in range(6):
            panel(112+13*k,-12,9,66,base,97,1)
        panel(190,-12,3,66,edge,97)
        panel(140,-54,75,3,metal,97)
        panel(100,-63,5,200,accent,96)
        for z in (-144,8,19):
            panel(82,z,6,5,light,93,0)
        for z in (-140,7):
            panel(72,z,6,16,metal)
        # Gold or electric blue enamel thunderbolt on circular service plate.
        for x,r,tint in [(97,36,metal),(99,32,edge),(100,29,glass)]:
            pin((side*x,149,-107),(side*(x+1),149,-107),r,tint,20)
        for tri in [[(-5,23),(17,-4),(-2,-4)],[(6,-23),(-17,4),(2,4)]]:
            vertices=[xyz(102*side,149+y,-107+z*side) for z,y in tri]
            mesh(vertices, [(0,1,2)], light)
    for x in (-37,37):
        block((x,146,-188),(70,97,4),belt,5,1)
        block((x,152,-191),(64,78,2),metal)
        for y in range(123,182,10):
            block((x,y,-193),(55,5,3),base)
        block((x,110,-193),(19,4,4),CHROME)
    part('Split rail ladder • telescopic sections')
    for z in (-136,23):
        block((0,219,z),(148,8,11),SHADOW,2,1)
    for x in (-55,-12):
        block((x,228,-49),(7,12,241),accent,2,1)
    for z in range(-157,69,24):
        pin((-54,227,z),(-12,227,z),2.4,CHROME,6)
    part('Fibre reel and twin warning strobes')
    for z in (-117,-34):
        pin((12,233,z),(60,233,z),18,belt,16)
        for x in (10,59):
            pin((x,233,z),(x+4,233,z),22,accent,16)
            pin((x-1,233,z),(x+5,233,z),11,metal,12)
        for x in range(16,58,7):
            pin((x,233,z),(x+3,233,z),18.9,edge,12)
    block((0,208,99),(112,9,20),metal,3,1)
    for s in (-1,1):
        block((s*38,216,99),(31,10,15),light,3,1)
    part('In-wheel motors and split hubs')
    for s in (-1,1):
        for z in (-119,119):
            turned((s*66,35,z),s,[(0,31,None),(5,35,SHADOW),(26,35,SHADOW),
                   (31,32,'#171826'),(31,26,SHADOW),(32,24,edge),(32,20,metal),
                   (30,14,base),(32,10,belt),(34,5,accent)],18)
    part('Soft bumpers and wraparound LEDs')
    for end in (-1,1):
        block((0,49,186*end),(146,13,11),metal,4,1)
        block((0,79,187*end),(148,21,8),glass,3,1)
        for s in (-1,1):
            block((s*62,81,192*end),(28,8,4),light if end==1 else '#ff4225',1,1)
        for x in (-18,0,18):
            block((x,79,192*end),(12,4,3),edge)
        block((0,52,192*end),(34,9,3),CHROME)
