"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {encode} = require("./Build-SperryArtwork.cjs");

const width = 1236, height = 540;
const textureName = "LOVIS_DOOR_SWITCH_ALB.PNG.KTX2";
const bufferName = "LovisDoorSwitchLabels.bin";
const root = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3");
const models = [
    ["model.Cargo", "dc3_Cargo"], ["model.cargoMOD", "dc3_Cargo"],
    ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxCargoMOD", "dc3_PaxCargo"],
    ["model.PaxLeftDoor", "dc3PAXL"], ["model.PaxLeftDoorMOD", "dc3PAXL"],
    ["model.PaxRightDoor", "dc3PAXR"]
];

function half(value) {
    assert.ok(value >= 0 && value <= 1);
    if (value === 0) return 0;
    if (value < 2 ** -14) return Math.round(value * 2 ** 24);
    let exponent = Math.floor(Math.log2(value));
    let fraction = Math.round((value / 2 ** exponent - 1) * 1024);
    if (fraction === 1024) { exponent++; fraction = 0; }
    return ((exponent + 15) << 10) | fraction;
}

function build(model) {
    const plate = model.nodes.filter(node => node.name === "doorswitchplate");
    assert.equal(plate.length, 1, "Expected one original switch plate");
    const original = model.meshes[plate[0].mesh].primitives[0];
    assert.equal(model.materials[original.material].name, "PanelsA");
    const roots = model.scenes[model.scene || 0].nodes;
    assert.ok(roots.includes(model.nodes.indexOf(plate[0])), "Unexpected plate hierarchy");

    function named(items, name, create) {
        const matches = items.map((item, index) => ({item, index})).filter(entry => entry.item.name === name);
        assert.ok(matches.length <= 1, "Duplicate " + name);
        if (matches.length) return matches[0].index;
        items.push(create());
        return items.length - 1;
    }
    let image = model.images.findIndex(item => item.uri.endsWith("LOVIS_DOOR_SWITCH_ALB.PNG.DDS"));
    if (image < 0) {
        image = model.images.length;
        model.images.push({uri: "BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\LOVIS_DOOR_SWITCH_ALB.PNG.DDS",
            extras: "ASOBO_image_converted_meta"});
    }
    let texture = model.textures.findIndex(item => item.extensions?.MSFT_texture_dds?.source === image);
    if (texture < 0) {
        texture = model.textures.length;
        model.textures.push({extensions: {MSFT_texture_dds: {source: image}}});
    }
    const material = named(model.materials, "Lovis_Door_Switch_Labels", () => {
        const item = JSON.parse(JSON.stringify(model.materials[original.material]));
        item.name = "Lovis_Door_Switch_Labels";
        item.doubleSided = true;
        item.pbrMetallicRoughness.baseColorTexture = {index: texture};
        for (const map of [item.normalTexture, item.occlusionTexture, item.pbrMetallicRoughness.metallicRoughnessTexture])
            if (map) map.texCoord = 1;
        return item;
    });
    const buffer = model.buffers.findIndex(item => item.uri === bufferName);
    const bufferIndex = buffer < 0 ? model.buffers.push({uri: bufferName, byteLength: 156}) - 1 : buffer;
    assert.equal(model.buffers[bufferIndex].byteLength, 156);
    const data = Buffer.alloc(156);
    const x = 0.055383503437042236, z = 0.15676349401474;
    const z0 = -z + 2 * z * 2500 / 3164, z1 = -z + 2 * z * 3040 / 3164;
    const points = [
        [-x, z0, 0, 0], [x, z0, 1, 0], [-x, z1, 0, 1], [x, z1, 1, 1]
    ];
    for (let i = 0; i < points.length; i++) {
        const [px, pz, u, v] = points[i], at = i * 36;
        data.writeFloatLE(px, at); data.writeFloatLE(0.0004, at + 4); data.writeFloatLE(pz, at + 8);
        [127, 0, 0, -127].forEach((value, j) => data.writeInt8(value, at + 12 + j));
        [0, 127, 0, 127].forEach((value, j) => data.writeInt8(value, at + 16 + j));
        data.writeUInt16LE(half(u), at + 20); data.writeUInt16LE(half(v), at + 22);
        data.writeUInt16LE(half((6904 + u * width) / 8192), at + 24);
        data.writeUInt16LE(half((4992 + 2500 + v * height) / 8192), at + 26);
        for (let j = 0; j < 4; j++) data.writeUInt16LE(0x3c00, at + 28 + j * 2);
    }
    [1, 2, 0, 2, 1, 3].forEach((value, i) => data.writeUInt16LE(value, 144 + i * 2));
    const mesh = named(model.meshes, "Lovis_Door_Switch_Labels", () => {
        const vertexView = model.bufferViews.push({buffer: bufferIndex, byteOffset: 0, byteLength: 144,
            byteStride: 36, target: 34962}) - 1;
        const indexView = model.bufferViews.push({buffer: bufferIndex, byteOffset: 144, byteLength: 12, target: 34963}) - 1;
        const attributes = {};
        for (const [name, offset, componentType, type, bounds] of [
            ["POSITION", 0, 5126, "VEC3", {min: [-x - 0.000001, 0.00039, z0 - 0.000001],
                max: [x + 0.000001, 0.00041, z1 + 0.000001]}],
            ["TANGENT", 12, 5120, "VEC4", {}], ["NORMAL", 16, 5120, "VEC4", {}],
            ["TEXCOORD_0", 20, 5122, "VEC2", {}], ["TEXCOORD_1", 24, 5122, "VEC2", {}],
            ["COLOR_0", 28, 5123, "VEC4", {}]
        ]) attributes[name] = model.accessors.push({bufferView: vertexView, byteOffset: offset,
            componentType, count: 4, type, ...bounds}) - 1;
        const indices = model.accessors.push({bufferView: indexView, componentType: 5123, count: 6, type: "SCALAR"}) - 1;
        return {name: "Lovis_Door_Switch_Labels", primitives: [{attributes, indices, material, mode: 4,
            extras: {ASOBO_primitive: {PrimitiveCount: 2, VertexType: "VTX", VertexVersion: 2}}}]};
    });
    const position = model.accessors[model.meshes[mesh].primitives[0].attributes.POSITION];
    position.min = [-x - 0.000001, 0.00039, z0 - 0.000001];
    position.max = [x + 0.000001, 0.00041, z1 + 0.000001];
    const node = named(model.nodes, "Lovis_Door_Switch_Labels", () =>
        ({name: "Lovis_Door_Switch_Labels", mesh, translation: plate[0].translation, rotation: plate[0].rotation}));
    if (!roots.includes(node)) roots.push(node);
    return data;
}

function removeLateOverlay(model) {
    const previous = model.extras?.LovisPreheater;
    const index = model.nodes.findIndex(node => node.name === "Lovis_Door_Switch_Labels");
    if (!previous || index < previous.end.nodes) return;
    const additions = {nodes: 1, meshes: 1, materials: 1, buffers: 1, bufferViews: 2,
        accessors: 7, images: 1, textures: 1, animations: 0};
    for (const [field, count] of Object.entries(additions))
        assert.equal(model[field].length, previous.end[field] + count, "Unexpected late additions: " + field);
    assert.equal(index, model.nodes.length - 1);
    assert.equal(model.meshes.at(-1).name, "Lovis_Door_Switch_Labels");
    assert.equal(model.materials.at(-1).name, "Lovis_Door_Switch_Labels");
    assert.equal(model.buffers.at(-1).uri, bufferName);
    assert.equal(model.scenes[0].nodes.pop(), index);
    for (const field of Object.keys(additions)) model[field].length = previous.end[field];
}

if (require.main === module) {
    assert.equal(process.argv.length, 3, "Usage: Build-DoorSwitchLabels.cjs <RGBA16 pixels>");
    const pixels = fs.readFileSync(process.argv[2]);
    const textureDir = path.join(root, "texture");
    const template = fs.readFileSync(path.join(textureDir, "LOVIS_SPERRY_VALVE_ALB.PNG.KTX2"));
    const bytes = encode(template, pixels, width, height);
    fs.writeFileSync(path.join(textureDir, textureName), bytes);
    fs.copyFileSync(path.join(textureDir, "LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json"),
        path.join(textureDir, textureName + ".json"));
    const preheater = require("./Build-PreheaterModel.cjs");
    const equipment = JSON.parse(fs.readFileSync(path.join(root, "model.Preheater", "LovisPreheater.gltf"), "utf8"));
    for (const [directory, name] of models) {
        const folder = path.join(root, directory), filename = path.join(folder, name + "_interior_LOD00.gltf");
        const model = JSON.parse(fs.readFileSync(filename, "utf8"));
        removeLateOverlay(model);
        preheater.detach(model);
        const binary = build(model);
        fs.writeFileSync(path.join(folder, bufferName), binary);
        fs.writeFileSync(filename, JSON.stringify(preheater.integrate(model, equipment)));
    }
    console.log("Generated switch labels for seven cockpit models.");
}

module.exports = {build, models, root, width, height, textureName, bufferName};
