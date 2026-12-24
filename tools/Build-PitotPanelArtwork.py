import argparse
import io
import json
import struct
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from Move_OilDilutionLabels import relocate_labels


WIDTH = 4096
HEIGHT = 4096
FONT = Path(r"C:\Windows\Fonts\bahnschrift.ttf")
LABEL_REPAIRS = [
    ((2785, 1956, 2890, 1992), "HEATER", (2838, 1974), 30),
    ((2608, 2198, 2752, 2232), "FORWARD", (2680, 2215), 30),
    ((2768, 2198, 2912, 2232), "AFT", (2840, 2215), 30),
]


def restore_labels(image: Image.Image) -> Image.Image:
    if image.size != (WIDTH, HEIGHT):
        raise ValueError(f"Unexpected panel texture dimensions: {image.size}")

    image = image.convert("RGB")
    for (left, top, right, bottom), _, _, _ in LABEL_REPAIRS:
        padding = 25
        patch = image.crop((
            left - padding, top - padding, right + padding, bottom + padding
        )).filter(ImageFilter.MedianFilter(51))
        image.paste(patch.crop((
            padding, padding, padding + right - left, padding + bottom - top
        )), (left, top))

    draw = ImageDraw.Draw(image)
    if not FONT.is_file():
        raise FileNotFoundError(f"Required label font not found: {FONT}")
    for _, text, center, size in LABEL_REPAIRS:
        draw.text(
            center, text, font=ImageFont.truetype(str(FONT), size),
            fill=(255, 255, 255), anchor="mm"
        )
    return image


def encode_mipmapped_dds(image: Image.Image) -> bytes:
    levels = []
    current = image
    header = None

    while True:
        stream = io.BytesIO()
        current.save(stream, format="DDS", pixel_format="DXT5")
        encoded = stream.getvalue()
        if encoded[:4] != b"DDS " or encoded[84:88] != b"DXT5":
            raise ValueError("Pillow did not produce the expected DXT5 DDS level")
        if header is None:
            header = bytearray(encoded[:128])
        levels.append(encoded[128:])

        if current.width == 1 and current.height == 1:
            break
        current = current.resize(
            (max(1, current.width // 2), max(1, current.height // 2)),
            Image.Resampling.BOX
        )

    flags = struct.unpack_from("<I", header, 8)[0] | 0x20000
    struct.pack_into("<I", header, 8, flags)
    struct.pack_into("<I", header, 28, len(levels))
    caps = struct.unpack_from("<I", header, 108)[0] | 0x400008
    struct.pack_into("<I", header, 108, caps)
    return bytes(header) + b"".join(levels)


def build(source: Path, output: Path) -> None:
    metadata_path = source.with_name(source.name + ".json")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    if not {"FL_BITMAP_COMPRESSION", "FL_BITMAP_MIPMAP"}.issubset(metadata.get("Flags", [])):
        raise ValueError("Source panel texture metadata must enable compression and mipmaps")

    with Image.open(source) as source_image:
        corrected, _ = relocate_labels(restore_labels(source_image))

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(encode_mipmapped_dds(corrected))
    output.with_name(output.name + ".json").write_text(
        json.dumps(metadata, separators=(",", ":")) + "\n", encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build the LoVis overhead panel texture with corrected labels."
    )
    parser.add_argument("source", type=Path, help="Duckworks PANELSB_ALB.PNG.DDS input")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1]
        / "SimObjects" / "Airplanes" / "douglas-dc3" / "texture"
        / "PANELSB_ALB.PNG.DDS",
        help="Output DDS path (defaults to the LoVis package override location)",
    )
    args = parser.parse_args()
    build(args.source, args.output)


if __name__ == "__main__":
    main()
