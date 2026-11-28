"""Kenney 우주복 GLB에 굽힘 관절을 추가한다.

Blender 배경 모드에서 실행한다. 원본 GLB의 리그와 액션을 불러와 팔다리
변형 본과 웨이트를 추가하고, 편집용 .blend와 자체 텍스처를 포함한 GLB를 출력한다.
인자는 Smooth Weight의 operator.py 경로, 출력 폴더, 선택할 캐릭터 이름 순서다.
"""
import importlib.util
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform


sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from kenney_face import add_face_shapes
from kenney_motions import add_game_motions


SOURCE = Path(__file__).resolve().parents[1] / 'src/assets/kenney-platformer-kit'
CHARACTERS = ('Oobi', 'Oodi', 'Ooli', 'Oopi', 'Oozi')
# 관절 위치와 웨이트 전환 폭. Blender 좌표계에서 앞은 -Y, 위는 +Z다.
ARM_JOINTS = (0.103, 0.200)
LEG_JOINTS = (0.089, 0.175)
ARM_BLEND = (0.064, 0.046)
LEG_BLEND = (0.065, 0.048)


def load_smoothing_operator(path):
    """지정한 Smooth Weight 소스에서 인접 정점 평활화·정규화 함수를 불러온다."""
    spec = importlib.util.spec_from_file_location('kenney_weight_smooth', path)
    if spec is None or spec.loader is None:
        raise ValueError(f'Smooth Weight 소스를 읽을 수 없습니다: {path}')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.smooth_all_weights


def add_limb_bones(rig):
    """원본 애니메이션 본을 유지하고 자식 변형 본을 만든 뒤 구간별 스킨 정보를 반환한다."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    limbs = {}
    for direction, suffix, sign in (('left', 'L', 1), ('right', 'R', -1)):
        for kind, labels, axis, joints, blend, length in (
            ('arm', ('upper-arm', 'forearm', 'hand'), Vector((sign, 0, 0)), ARM_JOINTS, ARM_BLEND, 0.258),
            ('leg', ('thigh', 'shin', 'foot'), Vector((0, 0, -1)), LEG_JOINTS, LEG_BLEND, 0.206),
        ):
            source = bones[f'{kind}-{direction}']
            origin = source.head.copy()
            source.use_deform = False
            # 무릎을 살짝 앞으로 두면 굽힘 축이 정면에서 자연스럽게 읽힌다.
            first = origin + axis * joints[0]
            second = origin + axis * joints[1]
            end = origin + axis * length
            if kind == 'leg':
                first.y -= 0.012
                end.y -= 0.063
            points = (origin, first, second, end)
            parent = source
            names = []
            for index, label in enumerate(labels):
                name = f'{label}.{suffix}'
                bone = bones.new(name)
                bone.head = points[index]
                bone.tail = points[index + 1]
                bone.parent = parent
                # 던지기에서만 전완·손의 위치 키로 짧은 팔의 앞쪽 도달 범위를 보완한다.
                bone.use_connect = index > 0 and kind == 'leg'
                parent = bone
                names.append(name)
            limbs[source.name] = (origin, axis, joints, blend, names)
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.show_in_front = True
    rig.data.display_type = 'STICK'
    return limbs


def subdivide_limb_edges(mesh, limbs):
    """팔다리의 긴 간격만 나눠 관절 웨이트가 적용될 정점을 만든다. UV와 표면 위치를 유지한다."""
    group_indices = {mesh.vertex_groups[name].index for name in limbs}
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    deform = bm.verts.layers.deform.active

    # GLB의 UV/노멀 경계에서 중복된 정점은 같은 파트 안에서만 용접한다.
    for group in group_indices:
        vertices = [vertex for vertex in bm.verts if vertex[deform].get(group, 0) > 0.99]
        bmesh.ops.remove_doubles(bm, verts=vertices, dist=0.000002)

    edges = []
    for edge in bm.edges:
        a, b = edge.verts
        shared = set(a[deform].keys()) & set(b[deform].keys()) & group_indices
        if shared and (a.co - b.co).length >= 0.095:
            edges.append(edge)
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=3, use_grid_fill=True)
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()


def snapshot_normals(data):
    """원본 표면의 삼각형과 코너 노멀을 캡처해 변형 전 노멀 조회에 사용한다."""
    data.calc_loop_triangles()
    points = [vertex.co.copy() for vertex in data.vertices]
    triangles = [tuple(face.vertices) for face in data.loop_triangles]
    normals = [tuple(data.corner_normals[index].vector.copy() for index in face.loops)
               for face in data.loop_triangles]
    tree = BVHTree.FromPolygons(points, triangles, all_triangles=True)
    return points, triangles, normals, tree


def restore_normals(data, source_surface):
    """분할된 정점에 원본 삼각형의 음영을 보간해 정지 자세의 표면을 보존한다."""
    points, triangles, normals, tree = source_surface
    split_normals = [None] * len(data.loops)
    for face in data.polygons:
        _, _, source, distance = tree.find_nearest(face.center)
        if source is None or distance > 0.00001:
            raise ValueError(f'분할 면 {face.index}가 원본 표면과 일치하지 않습니다.')
        corners = [points[index] for index in triangles[source]]
        for loop in face.loop_indices:
            position = data.vertices[data.loops[loop].vertex_index].co
            normal = barycentric_transform(position, *corners, *normals[source])
            split_normals[loop] = normal.normalized()
    data.normals_split_custom_set(split_normals)


def blend_at(progress, joint, width):
    """관절 중심 기준으로 0~1 사이의 완만한 웨이트를 반환한다."""
    t = min(1, max(0, (progress - joint + width / 2) / width))
    return t * t * (3 - 2 * t)


def bind_limb_weights(mesh, limbs, smooth):
    """원래 팔다리 영역을 새 본에 나누고 Smooth Weight로 각 관절의 경계를 다듬는다."""
    original = {mesh.vertex_groups[name].index: limb for name, limb in limbs.items()}
    groups = {name: mesh.vertex_groups.new(name=name)
              for *_, names in limbs.values() for name in names}
    mixed = 0
    for vertex in mesh.data.vertices:
        source = max(vertex.groups, key=lambda group: group.weight).group
        vertex.select = False
        if source not in original:
            continue
        origin, axis, joints, widths, names = original[source]
        progress = (vertex.co - origin).dot(axis)
        middle = blend_at(progress, joints[0], widths[0])
        end = blend_at(progress, joints[1], widths[1])
        weights = (1 - middle, middle - end, end)
        mesh.vertex_groups[source].remove([vertex.index])
        for name, value in zip(names, weights):
            if value > 0.00001:
                groups[name].add([vertex.index], value, 'REPLACE')
        vertex.select = 0 < middle < 1 or 0 < end < 1
        mixed += int(vertex.select)

    selected, smoothed = smooth(mesh, factor=0.30, iterations=2)
    if selected != mixed or not smoothed:
        raise ValueError(f'관절 웨이트 평활화에 실패했습니다 ({selected}, {smoothed}, {mixed}).')
    for vertex in mesh.data.vertices:
        if not math.isclose(sum(group.weight for group in vertex.groups), 1.0, abs_tol=0.0001):
            raise ValueError(f'정점 {vertex.index}의 웨이트 합이 1이 아닙니다.')
    return smoothed


def local_rotation(bone, axis, degrees):
    """정지 자세의 모델 축과 각도(도)를 포즈 본의 로컬 쿼터니언으로 변환한다."""
    local_axis = bone.bone.matrix_local.to_quaternion().inverted() @ Vector(axis)
    return Quaternion(local_axis, math.radians(degrees))


def add_pose_preview(rig, tracks):
    """어깨·팔꿈치·무릎의 움직임을 확인하는 검사용 액션을 추가한다."""
    scene = bpy.context.scene
    animation = rig.animation_data
    for track in animation.nla_tracks:
        track.mute = True
    animation.action = None
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()

    action = bpy.data.actions.new('rig-joint-preview')
    action.use_fake_user = True
    animation.action = action
    root = rig.pose.bones['root']
    for frame, lift, bend_up, bend_in, squat in (
        (0, 0, 0, 0, 0),
        (9, 7, 34, 8, 0),
        (17, 0, 0, 0, 0),
        (26, 2, 0, 43, 31),
        (36, 0, 0, 0, 0),
    ):
        scene.frame_set(frame)
        for side, sign in (('L', 1), ('R', -1)):
            for name, axis, degrees in (
                ('upper-arm', (0, 1, 0), -sign * lift),
                ('thigh', (1, 0, 0), -squat),
                ('shin', (1, 0, 0), squat * 1.85),
                ('foot', (1, 0, 0), -squat * 0.85),
            ):
                bone = rig.pose.bones[f'{name}.{side}']
                bone.rotation_quaternion = local_rotation(bone, axis, degrees)
                bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=bone.name)
            forearm = rig.pose.bones[f'forearm.{side}']
            upward = local_rotation(forearm, (0, 1, 0), -sign * bend_up)
            inward = local_rotation(forearm, (0, 0, 1), -sign * bend_in)
            forearm.rotation_quaternion = inward @ upward
            forearm.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=forearm.name)
        down = 0.030 * squat / 31
        root.location = root.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, -down))
        root.keyframe_insert(data_path='location', frame=frame, group=root.name)

    slot = animation.action_slot
    animation.action = None
    preview = animation.nla_tracks.new()
    preview.name = action.name
    strip = preview.strips.new(action.name, 0, action)
    if slot:
        strip.action_slot = slot
    preview.mute = True
    for name, original_action in tracks.items():
        original_action.use_fake_user = True
        track = animation.nla_tracks[name]
        track.mute = True
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    scene.frame_start = 0
    scene.frame_end = 36
    animation.action = action
    animation.action_slot = slot
    scene.frame_set(0)


def arrange_viewport(rig):
    """편집 파일의 기본 화면을 캐릭터에 맞추고 포즈 본을 바로 선택할 수 있게 한다."""
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                view = area.spaces.active
                view.region_3d.view_distance = 1.8
                view.region_3d.view_location = (0, 0, 0.45)
                view.region_3d.view_rotation = Vector((-1, 4, -0.7)).to_track_quat('-Z', 'Y')
                view.region_3d.view_perspective = 'ORTHO'
                view.shading.color_type = 'TEXTURE'
                view.overlay.show_floor = False


def build_character(name, output, smooth):
    """캐릭터 GLB 하나를 열어 변형 골격을 적용하고 편집 파일과 웹용 모델을 저장한다."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE / f'character-{name.lower()}.glb'))
    mesh = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.find_armature())
    rig = mesh.find_armature()
    tracks = {track.name: track.strips[0].action for track in rig.animation_data.nla_tracks}
    source_surface = snapshot_normals(mesh.data)
    limbs = add_limb_bones(rig)
    subdivide_limb_edges(mesh, limbs)
    smoothed = bind_limb_weights(mesh, limbs, smooth)
    restore_normals(mesh.data, source_surface)
    add_pose_preview(rig, tracks)
    add_face_shapes(mesh, name)
    add_game_motions(rig, mesh)
    arrange_viewport(rig)

    for image in bpy.data.images:
        if image.source == 'FILE':
            image.pack()
    game = output / 'game'
    game.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output / f'{name}.blend'), compress=True)
    # 편집 파일은 검사용 액션으로 열고, 내보낼 때는 트랙에서 액션을 하나씩 샘플링한다.
    rig.animation_data.action = None
    result = bpy.ops.export_scene.gltf(
        filepath=str(game / f'{name}.glb'),
        export_format='GLB',
        export_animation_mode='ACTIONS',
        export_force_sampling=False,
        export_anim_slide_to_zero=True,
        export_morph_normal=False,
    )
    if 'FINISHED' not in result:
        raise RuntimeError(f'{name} GLB 내보내기에 실패했습니다.')
    print(f'{name}: {len(rig.data.bones)}개 본, {smoothed}개 정점 평활화, 원본 액션 {len(tracks)}개', flush=True)


def main():
    """명령줄에서 지정된 후보를 처리한다. 이름이 없으면 우주복 5종을 만든다."""
    arguments = sys.argv[sys.argv.index('--') + 1:]
    module_path, output = map(lambda path: Path(path).resolve(), arguments[:2])
    names = tuple(arguments[2:]) or CHARACTERS
    if not all(name in CHARACTERS for name in names):
        raise ValueError(f'지원하는 캐릭터: {", ".join(CHARACTERS)}')
    smooth = load_smoothing_operator(module_path)
    for name in names:
        build_character(name, output, smooth)


if __name__ == '__main__':
    main()
