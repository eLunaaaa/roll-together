"""Kenney 표정 셰이프 키 생성기.

리깅된 우주복 메시를 받아 기존 눈·입 파트를 찾고 Blender와 GLB에서 같은
이름으로 조절할 수 있는 표정과 눈 깜빡임을 추가한다. 좌표는 미터, 앞쪽은 -Y다.
"""
import math
from collections import Counter, defaultdict

from mathutils import Vector


EXPRESSIONS = ('Happy', 'Sad', 'Angry', 'Surprised', 'Blink', 'MouthOpen')


def connected_parts(data):
    """UV 경계의 같은 위치를 연결해 얼굴 파트별 정점 인덱스 목록을 반환한다."""
    positions = defaultdict(list)
    keys = []
    for vertex in data.vertices:
        key = tuple(round(axis, 5) for axis in vertex.co)
        positions[key].append(vertex.index)
        keys.append(key)
    links = {key: set() for key in positions}
    for edge in data.edges:
        a, b = (keys[index] for index in edge.vertices)
        links[a].add(b)
        links[b].add(a)
    while links:
        part = []
        pending = {next(iter(links))}
        while pending:
            key = pending.pop()
            neighbours = links.pop(key, None)
            if neighbours is not None:
                part.extend(positions[key])
                pending.update(neighbours)
        yield part


def bounds(data, indices):
    """주어진 메시 정점의 축별 최솟값과 최댓값을 반환한다."""
    points = [data.vertices[index].co for index in indices]
    return (
        Vector(min(point[axis] for point in points) for axis in range(3)),
        Vector(max(point[axis] for point in points) for axis in range(3)),
    )


def find_face(data, name):
    """기존 입 하나와 눈 파트를 찾는다. Oodi의 흰자와 동공은 같은 중심을 사용한다."""
    eyes = []
    mouths = []
    for part in connected_parts(data):
        low, high = bounds(data, part)
        if high.y >= -0.19 or low.z < 0.35 or high.z > 0.605:
            continue
        if high.z < 0.42:
            mouths.append(part)
        elif low.z > 0.41:
            eyes.append(part)
    expected_eyes = {'Oobi': 3, 'Oodi': 2, 'Ooli': 2, 'Oopi': 2, 'Oozi': 1}
    if len(mouths) != 1 or len(eyes) != expected_eyes[name]:
        raise ValueError(f'{name} 얼굴 파트 수가 예상과 다릅니다 ({len(mouths)} / {len(eyes)}).')
    if name == 'Oodi':
        eyes = [eyes[0] + eyes[1]]
    return mouths[0], eyes


def eye_pose(point, center, face_x, expression, visor):
    """눈의 중심과 캐릭터 중심을 기준으로 눈 높이·폭·기울기를 바꾼 위치를 반환한다."""
    if expression == 'MouthOpen':
        return point
    result = point.copy()
    x, _, z = point - center
    side = 1 if center.x >= face_x else -1
    center_eye = abs(center.x - face_x) < 0.02
    width, height, tilt, lift = {
        'Happy': (1.08, 0.55, 0, 0.006),
        'Sad': (0.96, 0.70, -0.32, -0.005),
        'Angry': (1.02, 0.64, 0.42, -0.007),
        'Surprised': (1.03, 1.27, 0, 0.013),
        'Blink': (1.00, 0.11, 0, -0.006),
    }[expression]
    if center_eye:
        # 중앙 눈과 바이저는 한쪽으로 기울이는 대신 가운데 높이를 바꾼다.
        lean = -tilt * (0.046 if visor else 0.022) * (1 - min(1, abs(x) / (0.135 if visor else 0.07)))
    else:
        lean = tilt * side * x
    result.x = center.x + x * width
    result.z = center.z + z * height + lean + lift
    return result


def mouth_pose(point, center, radius, expression):
    """입의 기본 미소선을 편 뒤 표정별 곡률과 열림 폭을 적용한다."""
    if expression == 'Blink':
        return point
    width, thickness, curve, lift = {
        'Happy': (1.27, 1.28, -0.024, 0.003),
        'Sad': (0.83, 0.68, 0.020, -0.002),
        'Angry': (0.92, 0.67, 0.006, -0.004),
    }[expression]
    u = max(-1, min(1, (point.x - center.x) / radius))
    # 굽은 입술의 두께를 유지한 채 중심선만 교체한다.
    base_line = center.z - 0.005 + 0.011 * u * u
    baseline_offset = (point.z - base_line) * thickness
    result = point.copy()
    result.x = center.x + (point.x - center.x) * width
    result.z = center.z + lift + curve * (1 - u * u) + baseline_offset
    # 확대된 입 끝이 얼굴 곡면 안으로 잠기지 않도록 작은 여유를 준다.
    result.y -= 0.0015 + abs(result.x - point.x) * 0.12
    return result


def mouth_loop(data, indices):
    """입술 외곽을 순회하고 중복 UV 정점에도 동일한 각도를 매긴다."""
    positions = {index: tuple(round(value, 5) for value in data.vertices[index].co) for index in indices}
    edge_counts = Counter()
    for face in data.polygons:
        vertices = tuple(face.vertices)
        if all(index in positions for index in vertices):
            for a, b in zip(vertices, vertices[1:] + vertices[:1]):
                edge_counts[tuple(sorted((positions[a], positions[b])))] += 1
    boundary = defaultdict(list)
    for (a, b), count in edge_counts.items():
        if count == 1:
            boundary[a].append(b)
            boundary[b].append(a)
    start = min(boundary, key=lambda point: (point[0], point[2]))
    order = [start, min(boundary[start], key=lambda point: point[2])]
    while len(order) < len(boundary):
        order.append(next(point for point in boundary[order[-1]] if point != order[-2]))
    if len(set(order)) != len(set(positions.values())):
        raise ValueError('입술 외곽에서 순환 경로를 찾지 못했습니다.')
    lengths = [math.dist(a, b) for a, b in zip(order, order[1:] + order[:1])]
    direction = 1 if order[1][2] <= order[0][2] else -1
    theta = {}
    travelled = 0
    for point, length in zip(order, lengths):
        theta[point] = math.pi + direction * math.tau * travelled / sum(lengths)
        travelled += length
    return {index: theta[point] for index, point in positions.items()}


def add_face_shapes(mesh, name):
    """기본 얼굴과 6개 슬라이더를 생성한다. 각 키는 단독으로 0~1을 받는다."""
    mouth, eyes = find_face(mesh.data, name)
    low, high = bounds(mesh.data, mouth)
    center = (low + high) / 2
    radius = (high.x - low.x) / 2
    mouth_angles = mouth_loop(mesh.data, mouth)
    eye_centers = []
    for indices in eyes:
        eye_low, eye_high = bounds(mesh.data, indices)
        eye_centers.append((eye_low + eye_high) / 2)

    basis = mesh.shape_key_add(name='Basis')
    for expression in EXPRESSIONS:
        key = mesh.shape_key_add(name=expression, from_mix=False)
        for index in mouth:
            if expression in ('Surprised', 'MouthOpen'):
                theta = mouth_angles[index]
                width, height = (0.026, 0.034) if expression == 'Surprised' else (0.036, 0.022)
                key.data[index].co = (center.x + width * math.cos(theta),
                                      -0.291 + 0.006 * abs(math.cos(theta)),
                                      center.z - 0.006 + height * math.sin(theta))
            else:
                key.data[index].co = mouth_pose(basis.data[index].co, center, radius, expression)
        for indices, eye_center in zip(eyes, eye_centers):
            for index in indices:
                key.data[index].co = eye_pose(basis.data[index].co, eye_center, center.x, expression, name == 'Oozi')
        key.value = 0
