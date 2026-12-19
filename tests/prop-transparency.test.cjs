"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { reduceAlpha } = require("../tools/Build-PropTransparency.cjs");

function texture() {
    const bytes = Buffer.alloc(224);
    Buffer.from([171, 75, 84, 88, 32, 50, 48, 187, 13, 10, 26, 10]).copy(bytes);
    for (const [offset, value] of [[12, 91], [16, 2], [20, 2], [24, 2], [36, 1], [40, 2]])
        bytes.writeUInt32LE(value, offset);
    for (const [level, start, size] of [[0, 192, 32], [1, 184, 8]]) {
        bytes.writeBigUInt64LE(BigInt(start), 80 + level * 24);
        bytes.writeBigUInt64LE(BigInt(size), 88 + level * 24);
        bytes.writeBigUInt64LE(BigInt(size), 96 + level * 24);
        for (let pixel = start; pixel < start + size; pixel += 8) {
            bytes.writeUInt16LE(12000, pixel);
            bytes.writeUInt16LE(23000, pixel + 2);
            bytes.writeUInt16LE(34000, pixel + 4);
            bytes.writeUInt16LE(pixel === start ? 0 : 45746, pixel + 6);
        }
    }
    bytes.writeUInt16LE(32896, 190);
    bytes.fill(37, 128, 184);
    return bytes;
}

test("prop opacity drops 80 percent across all mips without changing artwork or metadata", () => {
    const original = texture(), before = Buffer.from(original), output = reduceAlpha(original);
    const expected = Buffer.from(original);
    for (const pixel of [184, 192, 200, 208, 216])
        expected.writeUInt16LE(Math.round(original.readUInt16LE(pixel + 6) * 0.2), pixel + 6);
    assert.deepEqual(output, expected);
    assert.deepEqual(original, before);
    assert.equal(output.readUInt16LE(198), 0);
    assert.equal(output.readUInt16LE(206), 9149);
    assert.equal(output.readUInt16LE(190), 6579);
});

test("prop texture conversion refuses unsupported or corrupt formats instead of producing an asset", () => {
    for (const change of [
        bytes => bytes.writeUInt32LE(98, 12),
        bytes => bytes.writeUInt32LE(1, 44),
        bytes => bytes.writeUInt32LE(3, 40),
        bytes => bytes.writeBigUInt64LE(220n, 80),
        bytes => bytes.writeBigUInt64LE(192n, 104),
    ]) {
        const bytes = texture();
        change(bytes);
        assert.throws(() => reduceAlpha(bytes));
    }
    assert.throws(() => reduceAlpha(texture().subarray(0, 200)));
});
