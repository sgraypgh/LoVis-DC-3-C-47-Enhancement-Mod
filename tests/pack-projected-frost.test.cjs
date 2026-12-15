"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { packProjectedModel, packPackage } = require("../tools/Pack-ProjectedFrostTest.cjs");

function fixture() {
    const binary = Buffer.alloc(4 + 3 * 72 + 6);
    binary.writeUInt32LE(1234, 0);
    for (let i = 0; i < 3; i++) {
        const values = [i, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0.5, 0.25, 0.5, 0.25, 1, 1, 1, 0.35];
        values.forEach((value, j) => binary.writeFloatLE(value, 4 + i * 72 + j * 4));
        binary.writeUInt16LE(i, 4 + 3 * 72 + i * 2);
    }
    const specs = [
        ["POSITION", 0, "VEC3"], ["TANGENT", 12, "VEC4"], ["NORMAL", 28, "VEC3"],
        ["TEXCOORD_0", 40, "VEC2"], ["TEXCOORD_1", 48, "VEC2"], ["COLOR_0", 56, "VEC4"]
    ];
    const accessors = specs.map(([, byteOffset, type]) =>
        ({ bufferView: 1, byteOffset, componentType: 5126, count: 3, type }));
    accessors[0].min = [0, 0, 0];
    accessors[0].max = [2, 0, 0];
    accessors.push({ bufferView: 2, componentType: 5123, count: 3, type: "SCALAR" });
    const attrs = Object.fromEntries(specs.map(([name], index) => [name, index]));
    return { binary, model: {
        asset: { version: "2.0" }, buffers: [{ byteLength: binary.length }],
        bufferViews: [
            { buffer: 0, byteLength: 4 },
            { buffer: 0, byteOffset: 4, byteLength: 222, byteStride: 72, target: 34962 },
            { buffer: 0, byteOffset: 220, byteLength: 6, target: 34963 }
        ],
        accessors, meshes: [{ primitives: [{ attributes: attrs, indices: 6, material: 0 }] }],
        nodes: [{ mesh: 0, translation: [10, 0, 0] }], scenes: [{ nodes: [0] }],
        images: [{ uri: "E:\\developer\\texture\\FROST.PNG" }], textures: [{ source: 0 }],
        extensionsUsed: []
    } };
}

test("packs projected aircraft vertices and retains animation, indices, geometry and texture identity", () => {
    const { model, binary } = fixture();
    const { binary: output, bounds, vertices } = packProjectedModel(model, binary);
    assert.equal(vertices, 3);
    assert.deepEqual(bounds, { min: [8, -2, -2], max: [14, 2, 2] });
    assert.equal(output.readUInt32LE(0), 1234);
    assert.equal(output.readFloatLE(4 + 2 * 36), 2);
    assert.equal(output.readInt8(4 + 12), 127);
    assert.equal(output.readInt8(4 + 17), 127);
    assert.equal(output.readUInt16LE(4 + 20), 0x3800);
    assert.equal(output.readUInt16LE(4 + 34), 0x359a);
    assert.deepEqual([...output.subarray(112)], [...binary.subarray(220)]);
    assert.equal(model.bufferViews[1].byteStride, 36);
    assert.equal(model.bufferViews[2].byteOffset, 112);
    assert.equal(model.meshes[0].primitives[0].extras.ASOBO_primitive.PrimitiveCount, 1);
    assert.equal(model.images[0].uri, "FROST.PNG.DDS");
    assert.deepEqual(model.textures[0].extensions.MSFT_texture_dds, { source: 0 });
});

test("rejects indices outside their primitive instead of producing a broken candidate", () => {
    const { model, binary } = fixture();
    binary.writeUInt16LE(3, 220);
    assert.throws(() => packProjectedModel(model, binary), /Index exceeds vertex count/);
});

test("offline package has its own aircraft identity and leaves the source untouched", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lovis-packed-frost-"));
    const source = path.join(root, "source"), output = path.join(root, "output");
    const old = path.join(source, "SimObjects", "Airplanes", "lovis-dc3-airframe-frost-direct-test");
    const models = path.join(old, "model.IceProbe");
    fs.mkdirSync(models, { recursive: true });
    fs.writeFileSync(path.join(source, "manifest.json"), "{}");
    fs.writeFileSync(path.join(old, "aircraft.cfg"),
        'title="LoVis DC-3 - Direct Airframe Frost Alpha Test"\nui_type="LoVis DC-3 Frost Alpha Test"\n');
    for (let lod = 0; lod < 4; lod++) {
        const { model, binary } = fixture();
        const stem = `LovisAirframeFrostDirectLOD0${lod}`;
        model.buffers[0].uri = `${stem}.bin`;
        fs.writeFileSync(path.join(models, `${stem}.gltf`), JSON.stringify(model));
        fs.writeFileSync(path.join(models, `${stem}.bin`), binary);
    }
    try {
        packPackage(source, output);
        const packed = path.join(output, "SimObjects", "Airplanes", "lovis-dc3-packed-frost-offline-test");
        assert.ok(fs.existsSync(path.join(packed, "aircraft.cfg")));
        assert.match(fs.readFileSync(path.join(packed, "aircraft.cfg"), "utf8"), /Packed Frost Model Offline Candidate/);
        assert.ok(fs.existsSync(path.join(old, "aircraft.cfg")));
        const layout = JSON.parse(fs.readFileSync(path.join(output, "layout.json"), "utf8"));
        assert.ok(layout.content.some(item => item.path.includes("lovis-dc3-packed-frost-offline-test/aircraft.cfg")));
        assert.ok(layout.content.every(item => !item.path.includes("lovis-dc3-airframe-frost-direct-test/")));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
