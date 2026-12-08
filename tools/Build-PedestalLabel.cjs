"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {inspect, encode} = require("./Build-SperryArtwork.cjs");

// PEDESTALC_ALB texels: the patch copied from the original, the overlay clipped from the ON/OFF placard face,
// and the original FUEL / CROSSFEED lettering painted out before the new words are drawn.
const patch = {x:1700, y:896, width:1024, height:128};
const clip = {left:1880, top:920, right:2500, bottom:1000};
const erase = [[2008,934,2128,981], [2197,934,2461,981]];
const donorOffset = -52;
const textureName = "LOVIS_DEICING_BOOT_LABEL_ALB.PNG.KTX2";

function artwork(source, mask) {
    const info = inspect(source), level = info.levels[0];
    assert.equal(info.width, 4096); assert.equal(info.height, 4096);
    assert.equal(mask.length, patch.width * patch.height, "Unexpected lettering mask size");
    const read = (x, y, c) => source.readUInt16LE(level.offset + (y * info.width + x) * 8 + c * 2);
    const ink = [0, 0, 0];
    let count = 0;
    for (const [left, top, right, bottom] of erase) for (let y = top; y < bottom; ++y) for (let x = left; x < right; ++x) {
        if ((read(x,y,0) + read(x,y,1) + read(x,y,2)) / 3 < 52000) continue;
        for (let c = 0; c < 3; ++c) ink[c] += read(x,y,c);
        ++count;
    }
    assert.ok(count > 1000, "Original lettering not found");
    for (let c = 0; c < 3; ++c) ink[c] /= count;
    const pixels = Buffer.alloc(patch.width * patch.height * 8);
    for (let y = 0; y < patch.height; ++y) for (let x = 0; x < patch.width; ++x) for (let c = 0; c < 4; ++c)
        pixels.writeUInt16LE(read(patch.x + x, patch.y + y, c), (y * patch.width + x) * 8 + c * 2);
    for (const [left, top, right, bottom] of erase) {
        assert.ok(top + donorOffset >= 0 && left >= patch.x && right <= patch.x + patch.width &&
            top >= patch.y && bottom <= patch.y + patch.height, "Erase outside patch");
        // Grime is noisy, so match the donor to a wide, shallow sample outside each edge of the painted-out box.
        function edge(x, y, c, outward) {
            let sum = 0, count = 0;
            for (let dy = 0; dy < 3; ++dy) for (let dx = -8; dx <= 8; ++dx) {
                const sx = Math.max(left, Math.min(right - 1, x + dx)), sy = y + outward * dy;
                // Skip the white border ring and lettering halos so only grime sets the match.
                if (read(sx, sy, 0) > 20000 || read(sx, sy + donorOffset, 0) > 20000) continue;
                sum += read(sx, sy, c) - read(sx, sy + donorOffset, c); ++count;
            }
            return count ? sum / count : 0;
        }
        for (let y = top; y < bottom; ++y) for (let x = left; x < right; ++x) {
            const fraction = (y - top + 1) / (bottom - top + 1);
            for (let c = 0; c < 3; ++c) {
                const correction = (1 - fraction) * edge(x, top - 1, c, -1) + fraction * edge(x, bottom, c, 1);
                pixels.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(read(x, y + donorOffset, c) + correction))),
                    ((y - patch.y) * patch.width + x - patch.x) * 8 + c * 2);
            }
        }
    }
    for (let i = 0; i < mask.length; ++i) {
        if (!mask[i]) continue;
        const alpha = mask[i] / 255;
        for (let c = 0; c < 3; ++c) {
            const at = i * 8 + c * 2;
            pixels.writeUInt16LE(Math.round(pixels.readUInt16LE(at) * (1 - alpha) + ink[c] * alpha), at);
        }
    }
    return encode(source, pixels, patch.width, patch.height);
}

if (require.main === module) {
    assert.equal(process.argv.length, 4, "Usage: Build-PedestalLabel.cjs <original-pedestalc_alb.png.ktx2> <mask>");
    const bytes = artwork(fs.readFileSync(process.argv[2]), fs.readFileSync(process.argv[3]));
    inspect(bytes);
    const directory = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3", "texture");
    fs.writeFileSync(path.join(directory, textureName), bytes);
    fs.copyFileSync(path.join(directory, "LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json"), path.join(directory, textureName + ".json"));
    console.log("Built DEICING BOOT pedestal label patch; source untouched.");
}
module.exports = {patch, clip, erase, textureName, artwork};
