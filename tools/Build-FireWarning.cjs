"use strict";
const assert = require("node:assert/strict");

function build(model) {
    const uri = "LovisFireWarning.bin";
    let buffer = model.buffers.findIndex(entry => entry.uri === uri);
    if (buffer < 0) {
        buffer = model.buffers.length;
        model.buffers.push({uri, byteLength: 0});
    }
    const chunks = [];
    let offset = 0;
    function append(bytes, previous, stride, target) {
        const padding = (4 - offset % 4) % 4;
        if (padding) { chunks.push(Buffer.alloc(padding)); offset += padding; }
        const index = previous === undefined ? model.bufferViews.length : previous;
        if (previous === undefined) model.bufferViews.push({});
        else assert.equal(model.bufferViews[index].buffer, buffer);
        model.bufferViews[index] = {buffer, byteOffset: offset, byteLength: bytes.length, target};
        if (stride) model.bufferViews[index].byteStride = stride;
        chunks.push(bytes); offset += bytes.length;
        return index;
    }
    function material(name, properties) {
        let index = model.materials.findIndex(entry => entry.name === name);
        if (index < 0) {
            index = model.materials.length;
            model.materials.push({name, ...properties});
        }
        return index;
    }
    const filename = "LOVIS_FIRE_WARNING_ALB.PNG.DDS";
    let image = model.images.findIndex(entry => entry.uri.endsWith(filename));
    if (image < 0) {
        image = model.images.length;
        model.images.push({uri: "BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\" + filename,
            extras: "ASOBO_image_converted_meta"});
    }
    let texture = model.textures.findIndex(entry => entry.extensions?.MSFT_texture_dds?.source === image);
    if (texture < 0) {
        texture = model.textures.length;
        model.textures.push({extensions: {MSFT_texture_dds: {source: image}}});
    }
    const paint = material("Lovis_Fire_Panel_Paint", {doubleSided: true, alphaMode: "BLEND",
        pbrMetallicRoughness: {baseColorTexture: {index: texture}, metallicFactor: 0, roughnessFactor: 0.85}});
    model.materials[paint].alphaMode = "BLEND";
    const bezel = material("Lovis_Fire_Bezel", {doubleSided: true,
        pbrMetallicRoughness: {baseColorFactor: [0.28, 0.27, 0.24, 1], metallicFactor: 0.65, roughnessFactor: 0.55}});
    const button = material("Lovis_Fire_Test_Button", {doubleSided: true,
        pbrMetallicRoughness: {baseColorFactor: [0.005, 0.005, 0.005, 1], metallicFactor: 0, roughnessFactor: 0.6}});
    model.materials[button].pbrMetallicRoughness.baseColorFactor = [0.005, 0.005, 0.005, 1];
    function mesh(name, vertices, indices, materialIndex) {
        let index = model.meshes.findIndex(entry => entry.name === name);
        if (index < 0) {
            index = model.meshes.length;
            model.meshes.push({name, primitives: [{attributes: {}, material: materialIndex, mode: 4}]});
        }
        const primitive = model.meshes[index].primitives[0];
        assert.equal(primitive.material, materialIndex);
        const data = Buffer.alloc(vertices.length * 36), elements = Buffer.alloc(indices.length * 2);
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        vertices.forEach((v, i) => {
            const at = i * 36;
            v.position.forEach((value, c) => {
                data.writeFloatLE(value, at + c * 4);
                min[c] = Math.min(min[c], value); max[c] = Math.max(max[c], value);
            });
            [127, 0, 0, -127].forEach((value, c) => data.writeInt8(value, at + 12 + c));
            const normal = v.normal || [0, 0, -1];
            [...normal.map(value => Math.round(value * 127)), 127]
                .forEach((value, c) => data.writeInt8(value, at + 16 + c));
            for (let c = 0; c < 2; ++c) {
                const half = v.uv[c] === 0 ? 0 : 0x3c00;
                data.writeUInt16LE(half, at + 20 + c * 2);
                data.writeUInt16LE(half, at + 24 + c * 2);
            }
            for (let c = 0; c < 4; ++c) data.writeUInt16LE(0x3c00, at + 28 + c * 2);
        });
        for (let i = 0; i < indices.length; i += 3) {
            elements.writeUInt16LE(indices[i], i * 2);
            elements.writeUInt16LE(indices[i + 2], (i + 1) * 2);
            elements.writeUInt16LE(indices[i + 1], (i + 2) * 2);
        }
        function accessor(old, view, metadata) {
            const i = old === undefined ? model.accessors.length : old;
            if (old === undefined) model.accessors.push({});
            model.accessors[i] = {bufferView: view, ...metadata};
            return i;
        }
        const old = primitive.attributes.POSITION;
        const view = append(data, old === undefined ? undefined : model.accessors[old].bufferView, 36, 34962);
        for (const [attribute, byteOffset, type, componentType, bounds] of [
            ["POSITION", 0, "VEC3", 5126, {min, max}], ["TANGENT", 12, "VEC4", 5120, {}],
            ["NORMAL", 16, "VEC4", 5120, {}], ["TEXCOORD_0", 20, "VEC2", 5122, {}],
            ["TEXCOORD_1", 24, "VEC2", 5122, {}], ["COLOR_0", 28, "VEC4", 5123, {}]
        ]) primitive.attributes[attribute] = accessor(primitive.attributes[attribute], view,
            {byteOffset, componentType, count: vertices.length, type, ...bounds});
        const oldIndex = primitive.indices;
        const indexView = append(elements, oldIndex === undefined ? undefined : model.accessors[oldIndex].bufferView, 0, 34963);
        primitive.indices = accessor(oldIndex, indexView, {componentType: 5123, count: indices.length, type: "SCALAR"});
        primitive.extras = {ASOBO_primitive: {PrimitiveCount: indices.length / 3, VertexType: "VTX", VertexVersion: 2}};
        return index;
    }
    function node(name, entry, parent) {
        let index = model.nodes.findIndex(value => value.name === name);
        if (index < 0) { index = model.nodes.length; model.nodes.push({name, ...entry}); parent.push(index); }
        else {
            assert.ok(parent.includes(index));
            assert.deepEqual(Object.keys(model.nodes[index]).sort(), ["mesh", "name", "rotation", "scale", "translation"]);
            model.nodes[index] = {name, ...entry};
        }
    }
    const sperry = model.nodes.find(entry => entry.name === "SPERRYshow");
    const roots = model.scenes[model.scene || 0].nodes;
    assert.ok(sperry && roots.includes(model.nodes.indexOf(sperry)), "Missing root Sperry assembly");
    function multiply(a, b) {
        return [
            a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
            a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
            a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
        ];
    }
    function placement(position) {
        const q = sperry.rotation, p = position.map((value, i) => value * sperry.scale[i]);
        const rotated = multiply(multiply(q, [...p, 0]), [-q[0], -q[1], -q[2], q[3]]);
        return {
            translation: sperry.translation.map((value, i) => value + rotated[i]),
            rotation: multiply(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]),
            scale: sperry.scale
        };
    }
    const plate = mesh("Lovis_Fire_Panel", [
        {position: [-0.105, -0.015, 0], uv: [0, 1]}, {position: [0.105, -0.015, 0], uv: [1, 1]},
        {position: [0.105, 0.015, 0], uv: [1, 0]}, {position: [-0.105, 0.015, 0], uv: [0, 0]}
    ], [0, 1, 2, 0, 2, 3], paint);
    function disc(name, radius, depth, materialIndex) {
        const vertices = [{position: [0, 0, depth], uv: [0, 0]}], indices = [];
        for (let i = 0; i <= 32; ++i) {
            const angle = i * Math.PI * 2 / 32;
            vertices.push({position: [Math.cos(angle) * radius, Math.sin(angle) * radius, depth], uv: [0, 0]});
            if (i) indices.push(0, i, i + 1);
        }
        return mesh(name, vertices, indices, materialIndex);
    }
    function pushButton() {
        const radius = 0.006, back = 0.001, front = 0.006;
        const vertices = [{position: [0, 0, front], uv: [0, 0]}], indices = [];
        for (let i = 0; i <= 32; ++i) {
            const angle = i * Math.PI * 2 / 32;
            vertices.push({position: [Math.cos(angle) * radius, Math.sin(angle) * radius, front], uv: [0, 0]});
            if (i) indices.push(0, i, i + 1);
        }
        for (let i = 0; i < 32; ++i) {
            const a = i * Math.PI * 2 / 32, b = (i + 1) * Math.PI * 2 / 32;
            const start = vertices.length;
            for (const [angle, depth] of [[a, back], [b, back], [b, front], [a, front]]) {
                const normal = [Math.cos(angle), Math.sin(angle), 0];
                vertices.push({position: [normal[0] * radius, normal[1] * radius, depth], normal, uv: [0, 0]});
            }
            indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
        }
        return mesh("Lovis_Fire_Test_Button", vertices, indices, button);
    }
    disc("Lovis_Fire_Bezel", 0.008, 0.002, bezel);
    const test = pushButton();
    for (const name of ["Lovis_Fire_Warning_Lens", "Lovis_Fire_Warning_Lens_Eng1", "Lovis_Fire_Warning_Lens_Eng2"]) {
        const previous = model.meshes.find(entry => entry.name === name);
        if (previous) disc(name, 0.006, 0.003, previous.primitives[0].material);
    }
    const doorOff = model.nodes.find(entry => entry.name === "PAXDoor_WARNoff");
    const doorOn = model.nodes.find(entry => entry.name === "PAXDoor_WARNon");
    const housing = model.nodes.find(entry => entry.name === "warninglight006");
    assert.ok(doorOff && doorOn && housing && doorOff.mesh !== undefined &&
        doorOn.mesh !== undefined && housing.mesh !== undefined,
        "Missing door warning lamp meshes");
    const height = -0.132;
    // The shared door-lamp lens texture reads as lit under warm cockpit light, so the fire lamps get a darker copy.
    const offPrimitive = model.meshes[doorOff.mesh].primitives[0];
    const offSource = model.materials[offPrimitive.material];
    const offLens = material("Lovis_Fire_Lens_Off", {});
    model.materials[offLens] = {...JSON.parse(JSON.stringify(offSource)), name: "Lovis_Fire_Lens_Off"};
    model.materials[offLens].pbrMetallicRoughness.baseColorFactor = [0.3, 0.3, 0.3, 1];
    const offPrimitiveCopy = {...JSON.parse(JSON.stringify(offPrimitive)), material: offLens};
    let offMesh = model.meshes.findIndex(entry => entry.name === "Lovis_Fire_Lens_Off");
    if (offMesh < 0) { offMesh = model.meshes.length; model.meshes.push({}); }
    model.meshes[offMesh] = {name: "Lovis_Fire_Lens_Off", primitives: [offPrimitiveCopy]};
    node("Lovis_Fire_Panel", {mesh: plate, ...placement([-0.025, -0.002, height])}, roots);
    const testTransform = placement([-0.113, -0.002, height]);
    function housingAt(transform) {
        return {mesh: housing.mesh,
            translation: transform.translation.map((value, i) => value + housing.translation[i] - doorOff.translation[i]),
            rotation: housing.rotation || [0, 0, 0, 1], scale: transform.scale};
    }
    node("Lovis_Fire_Test_Bezel", housingAt(testTransform), roots);
    node("Lovis_Fire_Test", {mesh: test, ...testTransform}, roots);
    for (const [x, name] of [[-0.018, "Eng1"], [0.052, "Eng2"]]) {
        const transform = placement([x - 0.025, -0.002, height]);
        const translation = transform.translation;
        const off = {mesh: offMesh, translation, rotation: doorOff.rotation || [0, 0, 0, 1], scale: transform.scale};
        const on = {mesh: doorOn.mesh,
            translation: translation.map((value, i) => value + doorOn.translation[i] - doorOff.translation[i]),
            rotation: doorOn.rotation || [0, 0, 0, 1], scale: transform.scale};
        node("Lovis_Fire_" + name + "_Bezel", off, roots);
        node("Lovis_Fire_" + name, on, roots);
        node("Lovis_Fire_" + name + "_Housing", housingAt(transform), roots);
    }
    model.buffers[buffer].byteLength = offset;
    return Buffer.concat(chunks);
}
module.exports = {build};
