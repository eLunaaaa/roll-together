"""까마귀 상점 NPC의 게임용 메시를 추출한다.
Blender --background 원본.blend --python scripts/export-crow.py 로 실행한다.
원본 리그·파일은 보존하고 현재 포즈의 body/beak만 평가해 GLB로 내보낸다.
리그 컨트롤러·배경·조명은 게임 자산에 포함하지 않는다.
"""
from pathlib import Path
import bpy


def export_crow():
    """열린 Crow_rig의 83프레임 포즈와 재질을 GLB로 저장한다. 원본 blend는 저장하지 않는다."""
    bpy.context.scene.frame_set(83)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    meshes = []
    for name in ('body', 'beak'):
        original = bpy.data.objects[name]
        mesh = bpy.data.meshes.new_from_object(original.evaluated_get(depsgraph))
        obj = bpy.data.objects.new('Crow_' + name, mesh)
        obj.matrix_world = original.matrix_world.copy()
        bpy.context.collection.objects.link(obj)
        meshes.append(obj)
    # glTF에서 지원하지 않는 Diffuse/Glossy 노드는 동일 색의 Principled 표면으로 바꾼다.
    for mat in {m for obj in meshes for m in obj.data.materials if m}:
        nodes = mat.node_tree.nodes
        output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
        source = output.inputs['Surface'].links[0].from_node
        if source.type != 'BSDF_PRINCIPLED':
            p = nodes.new('ShaderNodeBsdfPrincipled')
            p.inputs['Base Color'].default_value = source.inputs['Color'].default_value
            p.inputs['Roughness'].default_value = source.inputs['Roughness'].default_value
            mat.node_tree.links.new(p.outputs['BSDF'], output.inputs['Surface'])
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    path = Path(__file__).resolve().parents[1] / 'src/assets/npc/crow/shopkeeper.glb'
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_animations=False, export_cameras=False, export_lights=False)
    print('CROW_EXPORTED', path, 'vertices', sum(len(o.data.vertices) for o in meshes))


export_crow()
