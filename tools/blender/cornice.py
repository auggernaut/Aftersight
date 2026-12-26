"""Carved limestone lintel, copper drip cap and inset running dentils."""
from model import part, box, rod


def build():
    part('Honed limestone')
    for height, depth, size, color in [
        (-.018,.019,.012,'#ae7655'),(-.009,.029,.008,'#e7be89'),
        (.005,.031,.026,'#e1b382'),(.022,.034,.009,'#ffe4ad'),
        (.032,.041,.009,'#98644d'),(.040,.044,.007,'#ddb686'),
        (.059,.036,.023,'#f3cd99'),(.071,.041,.006,'#ffdca9'),
        (.075,.043,.004,'#7e8b76')]:
        box((0,height,depth/2),(.78+depth*2,size,depth),color,.0017,1)
    part('Dentils and brackets')
    for i in range(-12,13):
        if abs(i) in (0,1,11,12):
            continue
        x = i*.032
        box((x,.003,.033),(.018,.022,.013),'#fff0be',.0018,1)
    for x in [-.337,0,.337]:
        for y,w,d,h,color in [
            (-.034,.046,.029,.017,'#ce986a'),(-.022,.049,.032,.006,'#ffe3a3'),
            (-.003,.057,.041,.031,'#eabd83'),(.016,.066,.046,.009,'#fff1be')]:
            box((x,y,d*.5),(w,h,d),color,.002,1)
        rod((x,-.003,.041),(x,-.003,.044),.011,'#98604b',8)
        rod((x,-.003,.044),(x,-.003,.046),.008,'#ffe2a6',8,.006)
