"""Civic square bench, facing +Z. Dimensions in centimetres."""
from math import cos, sin, pi

from model import mesh, part
from pickup import xyz, block, line, turned, pin

IRON = '#143d42'
JADE = '#256263'
INK = '#123338'
BRASS = '#df9f46'
GILT = '#ffe3a1'
CEDAR = ['#b96536', '#d48541', '#c67138', '#d68549']


def board(y, z, width, thick, color, upright=False):
    # A bevel along each edge catches sunlight on the individual boards.
    rows = []
    h, w = thick*.5, width*.5
    edge = [(h,-w+1),(h,w-1),(h-1,w),(-h+1,w),(-h,w-1),(-h,-w+1),(-h+1,-w),(h-1,-w)]
    for x in (-100,100):
        for a,b in edge:
            dy,dz = (-b-.15*a,a-.15*b) if upright else (a,b)
            rows.append(xyz(x,y+dy,z+dz))
    faces = [(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)]
    faces.extend([tuple(reversed(range(8))),tuple(range(8,16))])
    mesh(rows,faces,[color,'#eead68',color,'#aa582b','#904629',
                     '#914927',color,'#e59b55','#9f5029','#9f5029'])


def casting(x):
    # Each pair of feet is one continuous scroll casting under the seat.
    line([(x,3,-26),(x,8,-26),(x,23,-19),(x,31,-12),
          (x,35,-4),(x,35,12),(x,31,19),(x,23,24),
          (x,8,28),(x,3,28)],3.7,IRON,6)
    for z in (-26,28):
        block((x,2,z),(14,4,13),IRON)
        block((x,4.7,z),(10,1.6,9),BRASS)
    block((x,36,3),(10,6,58),JADE)
    line([(x,9,-25),(x,23,-22),(x,44,-24),
          (x,80,-29.4),(x,95,-32)],4,IRON,6)
    # Tall elliptical arm with a curled end and a brass inset button.
    line([(x,56,18),(x,54,21),(x,56,26),(x,62,27),
          (x,67,21),(x,69,12),(x,69,-13),(x,71,-26)],3,JADE,6)
    line([(x,35,11),(x,42,14),(x,55,19),(x,59,18),(x,66,11)],3,IRON,5)
    pin((x-4,57,19),(x+4,57,19),3.6,BRASS,8)
    pin((x,72,-24),(x,72,16),2.4,BRASS,6)
    pin((x,94,-32),(x,99,-32),4.25,BRASS,8)
    for y in (57,72,87):
        z = -20-(y-57)*.15
        pin((x,y,z+2),(x,y,z+4.2),1.75,BRASS,6)


def badge():
    part('Cedar tree medallion and sunburst')
    for s in (-1,1):
        for i in range(3):
            y = 89-4*i
            z = -20-(y-57)*.15+3.5
            block((s*(32-i*3),y,z),(39-i*6,2,1.5),BRASS)
    turned((0,85,-23),'front',[(0,15,None),(2,15,IRON),(4,14,BRASS),
           (4.5,12,GILT),(5,11,JADE)],16)
    # Inlaid cedar, rising above the base of the medallion.
    shape = [(0,9),(-5,2),(-2,2),(-8,-5),(-1,-5),(-1,-9),
             (1,-9),(1,-5),(8,-5),(2,2),(5,2)]
    mesh([xyz(x,y+85,-17.5) for x,y in shape],[tuple(range(len(shape)))],GILT)


def build():
    part('Cedar seat and raked back')
    for i,y in enumerate([41,40,39.6,40,41]):
        board(y,-15+i*10.8,9.8,6,CEDAR[i%4])
    for i in range(3):
        board(57+15*i,-20-2.25*i,13.5,6,CEDAR[3-i],True)
    part('Patinated cast iron')
    for side in (-1,1):
        casting(81*side)
    pin((-82,20,-18),(82,20,-18),2.8,INK,6)
    # Arched top rail with a stepped brass pinstripe.
    for y,z,r,paint in [(96,-27,3.4,IRON),(98,-24.8,1.2,BRASS)]:
        line([(x,y+3.6*cos(pi*x/180),z) for x in range(-90,91,18)],r,paint,6)
    badge()
