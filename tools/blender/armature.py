"""Make the original Blender parts poseable before baking a single game mesh."""
import bpy
from mathutils import Vector


def attach(label, bones):
    data = bpy.data.armatures.new(label)
    armature = bpy.data.objects.new(label + ' joints', data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    for name,parent,start,end in bones:
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = [Vector((x,-z,y))*.01 for x,y,z in (start,end)]
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        matrix = obj.matrix_world.copy()
        if obj.users_collection[0].name not in data.bones:
            raise ValueError('Unknown joint for ' + obj.name)
        obj.parent = armature
        obj.parent_type = 'BONE'
        obj.parent_bone = obj.users_collection[0].name
        obj.matrix_world = matrix
