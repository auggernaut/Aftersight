# /// script
# requires-python = "==3.11.*"
# dependencies = ["bpy==4.5.18"]
# ///
"""Build Cedar Valley game meshes from scripted or hand-edited Blender scenes."""
import argparse
import importlib
from pathlib import Path
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import model
import building_bake

SOURCES = ROOT / 'shots' / 'blender' / 'sources'
OUTPUT = ROOT / 'public' / 'assets' / 'models'
PROPS = ('pickup', 'planter', 'bicycle', 'awning', 'marquee', 'cornice', 'lantern', 'freight',
          'robotaxi', 'shuttle', 'hauler', 'cooperative', 'courier', 'scout', 'parcel', 'kestrel',
          'service', 'repair', 'sedan', 'workbot', 'partner', 'bench', 'glider', 'arcvan', 'stride')
BUILDINGS = ('bungalow', 'victorian', 'craftsman', 'townhall', 'schoolhouse', 'schoolwing', 'clinic', 'clinicwing', 'pharmacy',
          'barn', 'machineshop', 'railshed', 'serverhall', 'diner', 'hardware', 'bookshop', 'grocer', 'bikeshop')
PEOPLE = ('dale', 'rosa', 'tessa', 'jaylen', 'mei', 'priya', 'neighbor',
          'neighbor_curls', 'neighbor_beanie', 'neighbor_bun', 'neighbor_hardhat')
MODELS = PROPS + BUILDINGS + PEOPLE


def author(name, path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    model.part(name.title())
    if name in PEOPLE:
        import person
        person.build(name)
    else:
        importlib.import_module(name).build()
    bpy.context.view_layer.update()
    bounds = [obj.matrix_world @ Vector(corner) for obj in bpy.context.scene.objects
              if obj.type == 'MESH' for corner in obj.bound_box]
    low = Vector(tuple(map(min, zip(*bounds))))
    high = Vector(tuple(map(max, zip(*bounds))))
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                view = area.spaces.active
                view.shading.color_type = 'MATERIAL'
                view.shading.show_cavity = True
                view.overlay.show_floor = False
                view.region_3d.view_distance = (high - low).length * 1.55
                view.region_3d.view_location = (low + high) / 2
                view.region_3d.view_rotation = Vector((.52, -1, .36)).to_track_quat('Z', 'Y')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True)


def compile_mesh(name):
    # Evaluate bevels and custom normals in Blender. The game gets one indexed,
    # vertex-painted primitive per model. Leave all editable parts in the source.
    graph = bpy.context.evaluated_depsgraph_get()
    verts, faces, normals, colors = [], [], [], []
    # Rigid robot plates are parented to bones in the editable file. Merge
    # them into one draw, keeping each plate's exact joint assignment.
    joints = {}
    rig = None
    objects = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render]
    architecture = name in BUILDINGS
    overview_indices = 0
    if architecture:
        objects.sort(key=building_bake.visible_from_above, reverse=True)
    for obj in objects:
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.data
        if architecture and building_bake.visible_from_above(obj):
            overview_indices += len(mesh.loop_triangles) * 3
        matrix = evaluated.matrix_world
        normal_matrix = matrix.to_3x3().inverted().transposed()
        offset = len(verts)
        verts.extend((matrix @ v.co) / model.METRES for v in mesh.vertices)
        if obj.parent_type == 'BONE':
            rig = obj.parent
            joints.setdefault(obj.parent_bone, []).extend(range(offset, len(verts)))
        corner_normals = mesh.corner_normals
        enamel = mesh.color_attributes.active_color
        painted = enamel.data if enamel and enamel.domain == 'CORNER' else None
        for poly in mesh.polygons:
            faces.append([offset + i for i in poly.vertices])
            color = mesh.materials[poly.material_index].diffuse_color
            for loop in poly.loop_indices:
                normals.append((normal_matrix @ corner_normals[loop].vector).normalized())
                colors.append(tuple(painted[loop].color if painted is not None else color))

    if architecture:
        building_bake.occlusion(verts, faces, normals, colors)
    elif name in PEOPLE:
        # Contact shading for seams and hair. Use short rays so movable hands
        # don't leave a phantom shadow on a coat when the arms swing.
        building_bake.occlusion(verts, faces, normals, colors, radius=.006, strength=.51)
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    data.shade_smooth()
    data.normals_split_custom_set(normals)
    paint = data.color_attributes.new(name="Enamel", type='BYTE_COLOR', domain='CORNER')
    for dest, rgba in zip(paint.data, colors):
        dest.color = rgba
    data.color_attributes.active_color = paint
    model_obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(model_obj)
    bpy.ops.object.select_all(action='DESELECT')
    model_obj.select_set(True)
    if architecture:
        model_obj['overviewIndices'] = overview_indices
    if rig:
        # The source armature is in metres. Scale a copy into town units.
        armature = bpy.data.objects.new(name + ' Rig', rig.data.copy())
        bpy.context.scene.collection.objects.link(armature)
        from mathutils import Matrix
        armature.data.transform(Matrix.Scale(1 / model.METRES, 4))
        armature.select_set(True)
        model_obj.parent = armature
        model_obj.modifiers.new('Rig', 'ARMATURE').object = armature
        for bone, indices in joints.items():
            model_obj.vertex_groups.new(name=bone).add(indices, 1, 'REPLACE')
        if name in PEOPLE:
            # A coat follows the hips at its hem and the rib cage above the
            # waist. Ease the sleeve and trouser fabric through bent joints.
            for bone, indices in joints.items():
                if bone == 'Spine':
                    other, start, end, maximum = 'Pelvis', .083, .108, 1
                elif bone.startswith('Elbow'):
                    other, start, end, maximum = 'Shoulder' + bone[-1], .102, .090, .54
                elif bone.startswith('Knee'):
                    other, start, end, maximum = 'Thigh' + bone[-1], .050, .035, .6
                else:
                    continue
                for i in indices:
                    t = min(1, max(0, (end - verts[i].z) / (end - start)))
                    if t:
                        w = maximum * t * t * (3 - 2 * t)
                        model_obj.vertex_groups[bone].add([i], 1 - w, 'REPLACE')
                        model_obj.vertex_groups[other].add([i], w, 'REPLACE')
    bpy.context.view_layer.objects.active = model_obj
    bpy.context.view_layer.update()
    out = OUTPUT / (name + '.glb')
    result = bpy.ops.export_scene.gltf(
        filepath=str(out), export_format='GLB', use_selection=True,
        export_extras=architecture, export_animations=False, export_materials='NONE', export_vertex_color='ACTIVE',
        export_active_vertex_color_when_no_material=True, export_yup=True,
        export_texcoords=False, export_normals=True)
    if 'FINISHED' not in result:
        raise RuntimeError(result)
    print(name, len(data.loop_triangles), 'triangles', out.stat().st_size, 'bytes',
          'x,z,y sizes', tuple(round(c, 4) for c in model_obj.dimensions))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('names', nargs='*', help=', '.join(MODELS))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--edited', action='store_true', help='Export meshes from existing .blend files')
    mode.add_argument('--replace', action='store_true', help='Rebuild and overwrite existing .blend files')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
    SOURCES.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    names = args.names or MODELS
    for name in names:
        if name not in MODELS:
            parser.error(f"Unknown model {name}")
        source = SOURCES / (name + '.blend')
        if args.edited and not source.exists():
            parser.error(f'Missing {source}')
        if source.exists() and not (args.edited or args.replace):
            parser.error(f'{source} exists. Use --edited to export it or --replace to rebuild it.')
    for name in names:
        source = SOURCES / (name + '.blend')
        if args.edited:
            bpy.ops.wm.open_mainfile(filepath=str(source))
        else:
            author(name, source)
        compile_mesh(name)


if __name__ == '__main__':
    main()
