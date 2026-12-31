"""Quality check for the Open Grab3D GLB at real-time budget."""
import bpy,os,sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def load(name):
 bpy.ops.import_scene.gltf(filepath=os.path.realpath(name+'.glb'))
 return next(x for x in bpy.context.selected_objects if x.type=='MESH')
source=load('human-head-full')
target=load('human-head-light')
target.name="Portrait"
source.name="High"
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=1
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'
scene.render.threads=4
for o in [source,target]:
 o.select_set(False)
target.select_set(True)
bpy.context.view_layer.objects.active=target
target.data.remesh_voxel_size=.000885
target.data.use_remesh_preserve_attributes=False
target.data.use_remesh_preserve_volume=True
bpy.ops.object.voxel_remesh()
target.data.validate(verbose=False)
print('Voxel mesh faces',len(target.data.polygons))
dec=target.modifiers.new('Reduce','DECIMATE')
dec.ratio=18500/(2*len(target.data.polygons))
dec.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=dec.name)
target.data.validate(verbose=False)
print('Decimated faces',len(target.data.polygons))
for uv0 in list(target.data.uv_layers):
 target.data.uv_layers.remove(uv0)
print('old attrs',[(a.name,a.data_type) for a in target.data.attributes])
for a in list(target.data.attributes):
 if a.data_type=='FLOAT2':
  target.data.attributes.remove(a)
target.data.uv_layers.new(name='Rebake')
target.data.uv_layers.active_index=0
target.data.uv_layers.active.active_render=True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=.000001)
bpy.ops.mesh.dissolve_degenerate(threshold=1e-6)
bpy.ops.mesh.delete_loose()
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.context.scene.tool_settings.use_uv_select_sync=True
bpy.ops.mesh.select_all(action='SELECT')
print('smart_proj',bpy.ops.uv.smart_project(angle_limit=1.08,island_margin=.0016,area_weight=.15))
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth()
print('UV',[(u.name,u.active_render) for u in target.data.uv_layers])
print('attrs',[(a.name,a.data_type) for a in target.data.attributes])
print('uv bounds',min(q.vector.x for q in target.data.uv_layers.active.uv),max(q.vector.x for q in target.data.uv_layers.active.uv))
source.select_set(True)
target.data.validate(verbose=False)
out=bpy.data.materials.new("Skin")
out.use_nodes=True
target.data.materials.clear()
target.data.materials.append(out)
nodes=out.node_tree.nodes
principled=next(n for n in nodes if n.type=="BSDF_PRINCIPLED")
principled.inputs["Metallic"].default_value=0
principled.inputs["Roughness"].default_value=.833
img=bpy.data.images.new("Portrait",width=2048,height=2048,alpha=False)
new=nodes.new("ShaderNodeTexImage")
new.image=img
nodes.active=new
new.select=True
mat=source.data.materials[0]
bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
for link in list(bsdf.inputs['Metallic'].links):
 mat.node_tree.links.remove(link)
bsdf.inputs['Metallic'].default_value=0

bpy.ops.object.bake(type='DIFFUSE',pass_filter={'COLOR'},use_selected_to_active=True,cage_extrusion=.0014,max_ray_distance=.005,use_clear=True,margin=4)
out.node_tree.links.new(new.outputs['Color'],principled.inputs['Base Color'])
img.scale(1024,1024)
img.file_format='PNG'
img.filepath_raw=os.path.realpath("normal-atlas.png")
img.save()
img.pack()
normal=bpy.data.images.new("High frequencies",width=2048,height=2048,alpha=False)
normal.colorspace_settings.name='Non-Color'
ntex=nodes.new("ShaderNodeTexImage")
ntex.image=normal
new.select=False
ntex.select=True
nodes.active=ntex
bpy.ops.object.bake(type='NORMAL',normal_space='TANGENT',use_selected_to_active=True,cage_extrusion=.00135,max_ray_distance=.0045,use_clear=True,margin=4)
normal.scale(1024,1024)
normal.file_format='PNG'
normal.filepath_raw=os.path.realpath("normal-freq.png")
normal.save()
normal.pack()
nmap=nodes.new("ShaderNodeNormalMap")
nmap.inputs['Strength'].default_value=.73
out.node_tree.links.new(ntex.outputs['Color'],nmap.inputs['Color'])
out.node_tree.links.new(nmap.outputs['Normal'],principled.inputs['Normal'])
source.select_set(False)
source.hide_set(True)
source.hide_render=True
target['license']='CC0-1.0'
target['source']='https://grab3d.com/models/anatomy/human-head/'
target['adaptation']='Mesh reduction, fresh UV atlas and texture projection'
target['triangles']=len(target.data.polygons)
bpy.ops.export_scene.gltf(filepath=os.path.realpath('head-normal.glb'),export_format='GLB',use_selection=True,export_extras=True,export_image_format='JPEG',export_jpeg_quality=93)
