"""Cedar Valley's residents. Rest pose in centimetres, facing +Z."""
from armature import attach
import faces
import wardrobe

# Keep the colour keys in sync with src/data/residents.js and render/people.js.
SWATCHES = {
    'dale': ('#2e5c8a', '#d84d37', '#f0c4a2', '#5a4332', 'trucker_cap'),
    'rosa': ('#2896b5', '#e0483e', '#dba581', '#352620', 'nurse_cross'),
    'tessa': ('#458547', '#e8ca68', '#ecc0a2', '#784d2c', 'straw_hat'),
    'jaylen': ('#a94438', '#f0c24b', '#8c5a3c', '#241b18', 'book'),
    'mei': ('#c94c6d', '#fff8ea', '#f2ccb2', '#242228', 'apron'),
    'priya': ('#6b4bb8', '#63d0ff', '#b87e55', '#1f1b24', 'laptop'),
}


def build(name):
    who = name if name in SWATCHES else 'neighbor'
    appearance = SWATCHES.get(name, ('#527c85', '#e4a354', '#c68760', '#493447',
                                    name.partition('_')[2] or 'part'))
    app = dict(zip(('outfit', 'accent', 'skin', 'hair', 'prop'), appearance))
    wardrobe.build(who, app)
    faces.build(who, app)
    bones = [
        ('Pelvis', None, (0,80,0), (0,91,0)),
        ('Spine', 'Pelvis', (0,91,0), (0,136,0)),
        ('Head', 'Spine', (0,136,0), (0,168,0)),
        ('Eyes', 'Head', (0,151,15), (0,153,15)),
        ('Iris', 'Eyes', (0,151,16), (0,152,16)),
        ('Brows', 'Head', (0,155,14.5), (0,157,14.5)),
        ('Mouth', 'Head', (0,141,16.2), (0,143,16.2)),
    ]
    for s, side in [(-1, 'R'), (1, 'L')]:
        bones.extend([
            ('Shoulder'+side, 'Spine', (s*21,124,0), (s*24,97,0)),
            ('Elbow'+side, 'Shoulder'+side, (s*24,97,0), (s*25,74,2)),
            ('Hand'+side, 'Elbow'+side, (s*25,74,2), (s*25,62,4)),
            ('Thigh'+side, 'Pelvis', (s*10,80,0), (s*10,44,0)),
            ('Knee'+side, 'Thigh'+side, (s*10,44,0), (s*10,8,0)),
            ('Ankle'+side, 'Knee'+side, (s*10,8,0), (s*10,3,15)),
        ])
    attach(name.title(), bones)
