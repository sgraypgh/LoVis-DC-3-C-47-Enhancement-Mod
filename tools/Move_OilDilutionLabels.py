import argparse
import io
import struct
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps


SIZE = 4096
MOVES = (
    ((3094, 1760, 3300, 1785), (3037, 1970)),
    ((3010, 1960, 3265, 1985), (3010, 2165)),
)


def relocate_labels(image: Image.Image) -> tuple[Image.Image, list[tuple[int, int, int, int]]]:
    if image.size != (SIZE, SIZE):
        raise ValueError(f"Unexpected panel dimensions: {image.size}")

    image = image.convert("RGBA")
    source = image.copy()
    changed = []
    for (left, top, right, bottom), _ in MOVES:
        region = (left - 5, top - 4, right + 5, bottom + 4)
        padding = 25
        x0, y0, x1, y1 = region
        background = source.crop((x0 - padding, y0 - padding, x1 + padding, y1 + padding))
        background = background.filter(ImageFilter.MedianFilter(51))
        image.paste(background.crop((padding, padding, padding + x1 - x0, padding + y1 - y0)),
                    (x0, y0))
        changed.append(region)

    for bounds, (x, y) in MOVES:
        label = source.crop(bounds)
        luminance = ImageOps.grayscale(label)
        mask = luminance.point(lambda value: max(0, min(255, (value - 100) * 255 // 115)))
        if sum(mask.histogram()[100:]) < 100:
            raise ValueError(f"Expected original label not found at {bounds}")
        image.paste(label, (x, y), mask)
        changed.append((x, y, x + label.width, y + label.height))
    return image, changed


def encode_changed_blocks(source: bytes, image: Image.Image,
                          changed: list[tuple[int, int, int, int]]) -> bytes:
    if (source[:4] != b"DDS " or source[84:88] != b"DXT5" or
            struct.unpack_from("<II", source, 12) != (SIZE, SIZE)):
        raise ValueError("Expected a 4096 x 4096 DXT5 DDS")
    levels = struct.unpack_from("<I", source, 28)[0]
    if levels != 13:
        raise ValueError(f"Expected 13 mip levels, got {levels}")

    result = bytearray(source)
    offset = 128
    current = image
    for level in range(levels):
        width, height = current.size
        columns, rows = max(1, (width + 3) // 4), max(1, (height + 3) // 4)
        length = columns * rows * 16
        if offset + length > len(source):
            raise ValueError("Truncated DDS mip chain")
        stream = io.BytesIO()
        current.save(stream, format="DDS", pixel_format="DXT5")
        encoded = stream.getvalue()
        if encoded[84:88] != b"DXT5" or len(encoded) != length + 128:
            raise ValueError(f"Unexpected DXT5 encoding at mip level {level}")
        for left, top, right, bottom in changed:
            for block_y in range(top // 4, min(rows, (bottom + 3) // 4)):
                for block_x in range(left // 4, min(columns, (right + 3) // 4)):
                    at = (block_y * columns + block_x) * 16
                    result[offset + at:offset + at + 16] = encoded[128 + at:128 + at + 16]
        offset += length
        if level + 1 < levels:
            current = current.resize((max(1, width // 2), max(1, height // 2)), Image.Resampling.BOX)
            changed = [(left // 2, top // 2, (right + 1) // 2, (bottom + 1) // 2)
                       for left, top, right, bottom in changed]
    if offset != len(source):
        raise ValueError("Unexpected trailing DDS data")
    return bytes(result)


def main() -> None:
    parser = argparse.ArgumentParser(description="Move the existing primer and oil dilution panel labels.")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        raise ValueError("Source and output must be separate files")
    source = args.source.read_bytes()
    with Image.open(io.BytesIO(source)) as original:
        image, changed = relocate_labels(original)
    args.output.write_bytes(encode_changed_blocks(source, image, changed))


if __name__ == "__main__":
    main()
