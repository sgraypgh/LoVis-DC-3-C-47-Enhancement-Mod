"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function reduceAlpha(source) {
    assert.ok(Buffer.isBuffer(source) && source.length >= 104 &&
        source.subarray(0, 12).equals(Buffer.from([171, 75, 84, 88, 32, 50, 48, 187, 13, 10, 26, 10])),
        "Expected a KTX2 texture");
    assert.equal(source.readUInt32LE(12), 91, "Expected R16G16B16A16_UNORM");
    assert.equal(source.readUInt32LE(16), 2, "Expected 16-bit components");
    assert.equal(source.readUInt32LE(28), 0, "Expected a 2D texture");
    assert.equal(source.readUInt32LE(32), 0, "Texture arrays are unsupported");
    assert.equal(source.readUInt32LE(36), 1, "Expected one texture face");
    assert.equal(source.readUInt32LE(44), 0, "Compressed textures are unsupported");
    const width = source.readUInt32LE(20), height = source.readUInt32LE(24);
    const levels = source.readUInt32LE(40);
    assert.ok(width > 0 && height > 0 && levels > 0 &&
        levels === Math.floor(Math.log2(Math.max(width, height))) + 1 &&
        80 + levels * 24 <= source.length, "Expected a complete mip chain");
    const result = Buffer.from(source), ranges = [];
    for (let level = 0; level < levels; level++) {
        const offset = Number(source.readBigUInt64LE(80 + level * 24));
        const length = Number(source.readBigUInt64LE(88 + level * 24));
        const unpacked = Number(source.readBigUInt64LE(96 + level * 24));
        const expected = Math.max(1, Math.floor(width / 2 ** level)) *
            Math.max(1, Math.floor(height / 2 ** level)) * 8;
        assert.ok(Number.isSafeInteger(offset) && Number.isSafeInteger(length) &&
            offset >= 80 + levels * 24 && length === expected && unpacked === length &&
            offset + length <= source.length, "Invalid mip data");
        assert.ok(ranges.every(([start, end]) => offset >= end || offset + length <= start),
            "Overlapping mip data");
        ranges.push([offset, offset + length]);
        for (let pixel = offset; pixel < offset + length; pixel += 8) {
            result.writeUInt16LE(Math.round(source.readUInt16LE(pixel + 6) * 0.2), pixel + 6);
        }
    }
    return result;
}

if (require.main === module) {
    const [input, output] = process.argv.slice(2);
    assert.ok(input && output && process.argv.length === 4,
        "Usage: Build-PropTransparency.cjs <original.ktx2> <output.ktx2>");
    assert.notEqual(path.resolve(input).toLowerCase(), path.resolve(output).toLowerCase(),
        "Never overwrite the original texture");
    fs.writeFileSync(output, reduceAlpha(fs.readFileSync(input)));
}

module.exports = { reduceAlpha };
