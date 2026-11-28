"""Kenney 기본 모델의 색상 텍스처를 바꿔 인원 8명을 위한 세 변형 GLB를 만든다.

게임 에셋 폴더의 원본 GLB와 내장 PNG를 읽으며, UV·스킨·애니메이션을 유지한다.
Pillow가 있는 Python에서 실행하면 같은 폴더에 모델 세 개를 기록한다.
"""
import colorsys
import io
import json
from pathlib import Path
import struct

from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / 'src/assets/characters/kenney/game'
VARIANTS = (
    ('Oodi', 'Oomi', 0.947, 0.596),
    ('Ooli', 'Oona', 0.117, 0.015),
    ('Oopi', 'Ooru', 0.461, 0.236),
)


def recolor_texture(encoded, original, target):
    """PNG에서 의상과 얼굴에 쓰는 기준 색상 계열의 색조를 바꾼다."""
    image = Image.open(io.BytesIO(encoded)).convert('RGBA')

    def recolor(pixel):
        """RGBA 한 픽셀을 입력받아 기준 색역에 속할 때만 색조를 바꾼다."""
        hue, saturation, brightness = colorsys.rgb_to_hsv(*(value / 255 for value in pixel[:3]))
        difference = (hue - original + 0.5) % 1 - 0.5
        if abs(difference) > 0.05 or saturation < 0.21:
            return pixel
        rgb = colorsys.hsv_to_rgb((target + difference * 0.4) % 1, saturation, brightness)
        return (*[round(value * 255) for value in rgb], pixel[3])

    image.putdata([recolor(pixel) for pixel in image.get_flattened_data()])
    output = io.BytesIO()
    image.save(output, format='PNG', optimize=True)
    return output.getvalue()


def create_variant(source, destination, original, target):
    """GLB 내장 이미지만 바꾸고 뒤에 오는 버퍼 뷰의 오프셋을 갱신한다."""
    binary = source.read_bytes()
    json_length = struct.unpack_from('<I', binary, 12)[0]
    model = json.loads(binary[20:20 + json_length])
    payload = binary[28 + json_length:]
    views = model['bufferViews']
    texture = views[model['images'][0]['bufferView']]
    start, length = texture.get('byteOffset', 0), texture['byteLength']
    image = recolor_texture(payload[start:start + length], original, target)
    old_end = start + (length + 3) // 4 * 4
    padded = image + bytes(-len(image) % 4)
    shift = start + len(padded) - old_end
    for view in views:
        if view.get('byteOffset', 0) >= old_end:
            view['byteOffset'] += shift
    texture['byteLength'] = len(image)
    payload = payload[:start] + padded + payload[old_end:]
    model['buffers'][0]['byteLength'] = len(payload)
    header = json.dumps(model, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    destination.write_bytes(
        struct.pack('<4sII', b'glTF', 2, 28 + len(header) + len(payload))
        + struct.pack('<I4s', len(header), b'JSON') + header
        + struct.pack('<I4s', len(payload), b'BIN\0') + payload,
    )


if __name__ == '__main__':
    for model, variant, original, target in VARIANTS:
        create_variant(ASSETS / f'{model}.glb', ASSETS / f'{variant}.glb', original, target)
