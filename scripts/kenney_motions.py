"""우주복 리그의 게임 모션을 생성한다.

Blender의 골격을 받아 발목과 손목 목표점을 두 본으로 푼 뒤, 웹에서도
재생할 수 있는 FK 키를 담은 액션을 만든다. 시간은 24fps 프레임, 길이는 미터다.
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector


FPS = 24
THROW_RELEASE_FRAME = 16
SIDES = (('L', 1), ('R', -1))

# 좌우 손목 폭, 앞뒤 Y, 바닥 기준 손목 높이, 발목 들림을 포즈별로 기록한다.
STAND = (-0.017, 0.289, -0.005, 0.166, 0)
WIDE = (-0.002, 0.335, -0.051, 0.345, 0)
CROUCH = (-0.043, 0.280, -0.095, 0.149, 0)
POSES = {
    'game-idle': (
        (0, STAND), (20, (-0.012, 0.294, -0.007, 0.173, 0)),
        (40, STAND), (60, (-0.019, 0.284, 0.004, 0.162, 0)), (80, STAND),
    ),
    'game-jump': (
        (0, STAND), (6, CROUCH), (11, (0.098, 0.315, -0.056, 0.367, 0.107)),
        (15, (0.164, 0.330, -0.052, 0.470, 0.224)),
        (20, (0.083, 0.326, -0.042, 0.343, 0.100)), (24, CROUCH), (33, STAND),
    ),
    'game-throw': (
        (0, (-0.019, 0.165, -0.259, 0.161, 0)),
        (7, (-0.033, 0.165, -0.257, 0.158, 0)),
        (12, (-0.014, 0.165, -0.266, 0.180, 0)),
        (THROW_RELEASE_FRAME, (0.006, 0.165, -0.275, 0.204, 0)),
        (21, (-0.009, 0.295, -0.175, 0.188, 0)),
        (29, STAND), (38, STAND),
    ),
    'game-celebrate': (
        (0, STAND), (5, CROUCH), (11, (0.131, 0.332, -0.050, 0.474, 0.172)),
        (17, CROUCH), (22, (0.096, 0.330, -0.064, 0.421, 0.129)),
        (29, CROUCH), (36, WIDE), (44, STAND),
    ),
    'game-hands-up': ((0, STAND), (10, WIDE), (28, WIDE), (39, STAND)),
    'game-disappointed': (
        (0, STAND), (7, (-0.038, 0.253, -0.044, 0.142, 0)),
        (22, (-0.032, 0.246, -0.042, 0.134, 0)), (35, STAND),
    ),
}

# Oobi의 큰 헬멧 아래에서 양손이 몸 앞을 돌아 나오는 던지기 포즈다.
OOBI_THROW_POSES = (
    (0, (-0.020, 0.172, -0.323, 0.169, 0)),
    (7, (-0.037, 0.172, -0.317, 0.163, 0)),
    (12, (-0.017, 0.172, -0.330, 0.185, 0)),
    (THROW_RELEASE_FRAME, (0.008, 0.172, -0.341, 0.202, 0)),
    (20, (-0.008, 0.276, -0.266, 0.197, 0)),
    (24, (-0.014, 0.329, -0.161, 0.178, 0)),
    (29, (-0.016, 0.319, -0.064, 0.163, 0)),
    (34, STAND),
    (38, STAND),
)


def smooth_unit(value):
    """0~1 구간의 진행률을 부드러운 시작과 끝을 가진 값으로 바꾼다."""
    return value * value * (3 - 2 * value)


def sample_pose(keys, frame):
    """포즈 타이밍 표에서 현재 프레임의 목표값을 보간한다."""
    for (start, a), (end, b) in zip(keys, keys[1:]):
        if frame <= end:
            t = smooth_unit((frame - start) / (end - start))
            return tuple(x + (y - x) * t for x, y in zip(a, b))
    return keys[-1][1]


def aim_matrix(bone, origin, direction):
    """본의 +Y를 목표 방향에 맞추고 원본의 회전 방향을 기준으로 행렬을 만든다."""
    rest = bone.bone.matrix_local.to_quaternion()
    along = rest @ Vector((0, 1, 0))
    rotation = along.rotation_difference(direction.normalized()) @ rest
    return Matrix.Translation(origin) @ rotation.to_matrix().to_4x4()


def solve_limb(rig, names, target, pole, flat_end, reach_scale=1):
    """목표점과 도달 길이 배율을 받아 편집 가능한 로컬 FK 위치와 회전을 적용한다."""
    upper, lower, end = (rig.pose.bones[name] for name in names)
    parent = upper.parent
    shoulder = parent.matrix @ (parent.bone.matrix_local.inverted() @ upper.bone.head_local)
    ray = target - shoulder
    distance = ray.length
    axis = ray.normalized()
    length_a = upper.bone.length * reach_scale
    length_b = lower.bone.length * reach_scale
    reach = min(length_a + length_b - 0.0002, max(abs(length_a - length_b) + 0.0002, distance))
    elbow_axis = (pole - axis * pole.dot(axis)).normalized()
    along = (length_a ** 2 + reach ** 2 - length_b ** 2) / (2 * reach)
    height = math.sqrt(max(0, length_a ** 2 - along ** 2))
    elbow = shoulder + axis * along + elbow_axis * height
    wrist = shoulder + axis * reach
    upper_mat = aim_matrix(upper, shoulder, elbow - shoulder)
    lower_mat = aim_matrix(lower, elbow, wrist - elbow)
    end_mat = Matrix.Translation(wrist) @ end.bone.matrix_local.to_quaternion().to_matrix().to_4x4()
    if not flat_end:
        end_mat = aim_matrix(end, wrist, wrist - elbow)
    for bone, matrix, parent_matrix in (
        (upper, upper_mat, parent.matrix), (lower, lower_mat, upper_mat), (end, end_mat, lower_mat),
    ):
        bone.matrix_basis = bone.bone.convert_local_to_pose(
            matrix, bone.bone.matrix_local,
            parent_matrix=parent_matrix, parent_matrix_local=bone.parent.bone.matrix_local,
            invert=True,
        )


def foot_step(phase, stride, contact, height):
    """보행 주기에서 발목의 앞뒤 좌표와 발을 들어 올릴 높이를 반환한다."""
    if phase < contact:
        return stride * (phase / contact - 0.5), 0
    swing = (phase - contact) / (1 - contact)
    y = stride * (0.5 - smooth_unit(swing))
    return y, height * math.sin(math.pi * swing) ** 2


def motion_targets(clip, frame, duration, oobi_throw=False):
    """한 프레임의 골반 높이, 몸통 기울기, 좌우 손목·발목 목표를 반환한다."""
    cycle = frame / duration
    if clip in ('game-walk', 'game-run'):
        running = clip == 'game-run'
        stride, contact, swing_height = (0.190, 0.37, 0.079) if running else (0.146, 0.60, 0.065)
        airborne = 0
        phase = cycle % 0.5
        if running and phase > contact:
            airborne = 0.046 * math.sin(math.pi * (phase - contact) / (0.5 - contact)) ** 2
        height = -0.032 + airborne + 0.009 * math.sin(2 * math.pi * cycle) ** 2
        lean = -0.110 if running else -0.045
        wrists = {}
        ankles = {}
        for side, sign in SIDES:
            side_phase = (cycle + (0.5 if sign < 0 else 0)) % 1
            foot_y, foot_z = foot_step(side_phase, stride, contact, swing_height)
            swing = math.cos(2 * math.pi * side_phase)
            ankles[side] = (0.0074 + sign * 0.100, -0.065 + foot_y, 0.045 + foot_z + airborne)
            wrists[side] = (0.0074 + sign * 0.249, -0.020 + stride * 0.47 * swing,
                            0.169 + airborne + 0.017 * abs(swing))
        return height, lean, wrists, ankles

    keys = OOBI_THROW_POSES if oobi_throw else POSES[clip]
    height, spread, depth, wrist_z, lift = sample_pose(keys, frame)
    lean = {
        'game-disappointed': 0.095, 'game-throw': -0.08, 'game-celebrate': 0.025,
    }.get(clip, 0)
    lean = (-0.12 if oobi_throw else lean) * math.sin(math.pi * cycle)
    wrists = {side: (0.0074 + sign * spread, depth, wrist_z) for side, sign in SIDES}
    ankles = {side: (0.0074 + sign * 0.100, -0.065, 0.045 + lift) for side, sign in SIDES}
    return height, lean, wrists, ankles


def add_motion(rig, mesh, clip, duration):
    """지정된 길이의 게임 액션을 키프레임으로 구워 숨겨진 NLA 트랙에 보관한다."""
    scene = bpy.context.scene
    animation = rig.animation_data
    action = bpy.data.actions.new(clip)
    action.use_fake_user = True
    animation.action = action
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
        bone.rotation_mode = 'QUATERNION'
    root = rig.pose.bones['root']
    torso = rig.pose.bones['torso']
    throwing = clip == 'game-throw'
    oobi_throw = throwing and rig.name == 'character-oobi'
    for frame in range(duration + 1):
        scene.frame_set(frame)
        height, lean, wrists, ankles = motion_targets(clip, frame, duration, oobi_throw)
        root.location = root.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, height))
        back_axis = torso.bone.matrix_local.to_quaternion().inverted() @ Vector((1, 0, 0))
        torso.rotation_quaternion = Quaternion(back_axis, lean)
        arm_pole_depth = 0.26
        arm_pole_height = -0.38
        reach_scale = 1
        if throwing:
            # 놓기 전에는 팔꿈치를 옆과 아래로 열고, 놓은 뒤 손을 바깥으로 벌려 돌아온다.
            push = smooth_unit(min(1, max(0, (frame - 7) / 9)))
            recovery = smooth_unit(min(1, max(0, (frame - THROW_RELEASE_FRAME) / 13)))
            arm_pole_depth = (-0.65 + 1.45 * push) * (1 - recovery) + 0.26 * recovery
            arm_pole_height = (-0.35 - 0.65 * push) * (1 - recovery) - 0.38 * recovery
            reach_scale += 0.33 * (1 - recovery)
            if oobi_throw:
                # 어깨를 앞으로 열어 소매가 헬멧 아래를 지나고, 손을 양옆으로 벌린 뒤 복귀한다.
                opening = 1 - smooth_unit(min(1, max(0, (frame - 20) / 12)))
                arm_pole_depth = -0.50 * opening + 0.26 * (1 - opening)
                arm_pole_height = -0.97 * opening - 0.38 * (1 - opening)
                reach_scale = 1 + 0.46 * (1 - recovery)
                for direction, sign in (('left', 1), ('right', -1)):
                    anchor = rig.pose.bones[f'arm-{direction}']
                    offset = Vector((sign * 0.080, -0.082, -0.034)) * opening
                    anchor.location = anchor.bone.matrix_local.to_quaternion().inverted() @ offset
                    anchor.keyframe_insert(data_path='location', frame=frame, group=anchor.name)
        bpy.context.view_layer.update()
        for side, sign in SIDES:
            solve_limb(rig, [f'{part}.{side}' for part in ('thigh', 'shin', 'foot')],
                       Vector(ankles[side]), Vector((0, -1, 0)), flat_end=True)
            solve_limb(rig, [f'{part}.{side}' for part in ('upper-arm', 'forearm', 'hand')],
                       Vector(wrists[side]), Vector((sign, arm_pole_depth, arm_pole_height)),
                       flat_end=False, reach_scale=reach_scale)
        # 발목 목적점 외에 실제 스킨의 밑창도 본다. 부츠 웨이트가 펴지거나
        # 접힐 때 생기는 높이 차이를 캐릭터 전체에 보정한다.
        bpy.context.view_layer.update()
        surface = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        sole = min(vertex.co.z for vertex in surface.data.vertices)
        clearance = min(ankle[2] for ankle in ankles.values()) - 0.045
        root.location += root.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, clearance - sole))
        root.keyframe_insert(data_path='location', frame=frame, group=root.name)
        torso.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=torso.name)
        for side, _ in SIDES:
            for part in ('upper-arm', 'forearm', 'hand', 'thigh', 'shin', 'foot'):
                bone = rig.pose.bones[f'{part}.{side}']
                bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=bone.name)
                if throwing and part in ('forearm', 'hand'):
                    bone.keyframe_insert(data_path='location', frame=frame, group=bone.name)

    slot = animation.action_slot
    bag = action.layers[0].strips[0].channelbag(slot)
    for curve in bag.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'

    animation.action = None
    track = animation.nla_tracks.new()
    track.name = clip
    strip = track.strips.new(clip, 0, action)
    strip.action_slot = slot
    track.mute = True
    return action, slot


def add_game_motions(rig, mesh):
    """모든 게임 액션을 추가하고 .blend의 기본 재생을 대기 동작으로 설정한다."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    game_clips = {clip: keys[-1][0] for clip, keys in POSES.items()}
    game_clips.update({'game-walk': 28, 'game-run': 22})
    clips = {clip: add_motion(rig, mesh, clip, duration) for clip, duration in game_clips.items()}
    animation = rig.animation_data
    animation.action, animation.action_slot = clips['game-idle']
    scene.frame_start = 0
    scene.frame_end = game_clips['game-idle']
    scene.frame_set(0)
