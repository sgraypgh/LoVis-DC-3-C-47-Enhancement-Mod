import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def build(source: Path, output: Path, preview: Path) -> None:
    image = Image.open(source)
    if image.size != (8192, 8192):
        raise ValueError(f"Unexpected panel texture dimensions: {image.size}")
    panel = image.convert("RGBA").crop((6904, 4992, 8140, 8156))
    for top, bottom, donor in [(2535, 2680, 2700), (2870, 3010, 2700)]:
        panel.paste(panel.crop((200, donor, 1050, donor + bottom - top)), (200, top))
    draw = ImageDraw.Draw(panel)
    font = ImageFont.truetype(r"C:\Windows\Fonts\bahnschrift.ttf", 62)
    for text, x in [("CHOCKS", 300), ("DOOR", 610), ("CARGO", 905)]:
        draw.text((x, 2930), text, font=font, fill=(225, 225, 225, 255), anchor="mt")
    patch = panel.crop((0, 2500, 1236, 3040))
    patch.save(preview)
    pixels = bytearray()
    for component in patch.tobytes():
        pixels.extend((component, component))
    output.write_bytes(pixels)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build switch-panel label pixels from a local Duckworks texture.")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("preview", type=Path)
    args = parser.parse_args()
    build(args.source, args.output, args.preview)
