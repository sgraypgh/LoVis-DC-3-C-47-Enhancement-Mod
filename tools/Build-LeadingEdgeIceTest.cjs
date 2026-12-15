"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { cockpitXml } = require("./Build-GrimeAttachmentTest.cjs");

const stem = "LovisLeadingEdgeIceProbe";
const aircraft = "lovis-dc3-leading-edge-ice-test";
const alphaScale = 1.75;
const surfaceOffset = 0.005;

function half(value) {
    assert.ok(Number.isFinite(value) && Math.abs(value) <= 65504, "Invalid half-float value");
    const sign = value < 0 || Object.is(value, -0) ? 0x8000 : 0;
    const absolute = Math.abs(value);
    if (absolute < 2 ** -14) return sign | Math.round(absolute * 2 ** 24);
    const exponent = Math.floor(Math.log2(absolute));
    const mantissa = Math.round((absolute / 2 ** exponent - 1) * 1024);
    return sign | ((exponent + 15 + (mantissa >> 10)) << 10) | (mantissa & 0x3ff);
}

function transformPoint(point, node) {
    if (node.matrix) {
        const m = node.matrix, [x, y, z] = point;
        assert.equal(m.length, 16, "Invalid source node matrix");
        return [0, 1, 2].map(axis => m[axis] * x + m[axis + 4] * y + m[axis + 8] * z + m[axis + 12]);
    }
    const scale = node.scale || [1, 1, 1], rotation = node.rotation || [0, 0, 0, 1];
    const translation = node.translation || [0, 0, 0];
    const [x, y, z] = point.map((value, axis) => value * scale[axis]);
    const [qx, qy, qz, qw] = rotation;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    return [
        x + qw * tx + qy * tz - qz * ty + translation[0],
        y + qw * ty + qz * tx - qx * tz + translation[1],
        z + qw * tz + qx * ty - qy * tx + translation[2]
    ];
}

function textureUri(model, textureIndex) {
    const texture = model.textures[textureIndex];
    assert.ok(texture, `Missing frost texture ${textureIndex}`);
    let imageIndex = texture.source;
    if (imageIndex === undefined) {
        imageIndex = Object.values(texture.extensions || {})
            .map(extension => extension.source)
            .find(source => source !== undefined);
    }
    assert.ok(Number.isInteger(imageIndex), `Texture ${textureIndex} has no image source`);
    const uri = model.images[imageIndex] && model.images[imageIndex].uri;
    assert.ok(typeof uri === "string" && uri.length > 0, `Missing image URI for texture ${textureIndex}`);
    return path.win32.basename(uri.replaceAll("/", "\\"));
}

function cloneFrostMaterial(sourceModel) {
    const source = sourceModel.materials.find(material =>
        material.name === "FROST" || material.extras?.ASOBO_material_code === "GeoDecalFrosted");
    assert.ok(source, "Could not find the native FROST material");
    const material = structuredClone(source);
    const textureNames = [], textureIndexes = new Map();
    function remap(info) {
        if (!info || !Number.isInteger(info.index)) return;
        if (!textureIndexes.has(info.index)) {
            textureIndexes.set(info.index, textureNames.length);
            textureNames.push(textureUri(sourceModel, info.index));
        }
        info.index = textureIndexes.get(info.index);
    }
    remap(material.pbrMetallicRoughness?.baseColorTexture);
    remap(material.pbrMetallicRoughness?.metallicRoughnessTexture);
    remap(material.normalTexture);
    remap(material.occlusionTexture);
    remap(material.emissiveTexture);
    for (const extension of Object.values(material.extensions || {})) {
        for (const [key, value] of Object.entries(extension)) {
            if (/Texture$/.test(key)) remap(value);
        }
    }
    return {
        material,
        textureNames,
        images: textureNames.map(uri => ({
            uri: uri.endsWith(".DDS") ? uri : `${uri}.DDS`,
            extras: "ASOBO_image_converted_meta"
        })),
        textures: textureNames.map((_, source) => ({ extensions: { MSFT_texture_dds: { source } } }))
    };
}

function buildFromModel(sourceModel, sourceBinary, options = {}) {
    assert.ok(Buffer.isBuffer(sourceBinary));
    const matches = sourceModel.nodes.map((node, index) => node.name === "frost_fuse" ? index : -1)
        .filter(index => index !== -1);
    assert.equal(matches.length, 1, "Expected exactly one frost_fuse in the projected exterior model");
    const sourceNodeIndex = matches[0];
    const sourceNode = sourceModel.nodes[sourceNodeIndex];
    assert.equal(sourceNode.skin, undefined, "Skinned frost meshes are not supported");
    const parents = new Map();
    sourceModel.nodes.forEach((node, index) => (node.children || []).forEach(child => {
        assert.ok(!parents.has(child), "Source node has multiple parents");
        parents.set(child, index);
    }));
    const chain = [];
    for (let index = sourceNodeIndex; index !== undefined; index = parents.get(index)) {
        assert.ok(!chain.includes(index), "Cycle in frost node hierarchy");
        chain.push(index);
    }
    chain.reverse();
    const scene = sourceModel.scenes[sourceModel.scene || 0];
    assert.ok(scene && scene.nodes.includes(chain[0]), "Frost node is not in the active scene");
    for (const animation of sourceModel.animations || []) {
        for (const channel of animation.channels || []) {
            assert.ok(!chain.includes(channel.target.node), "Animated frost node hierarchy is not supported");
        }
    }
    const sourceMesh = sourceModel.meshes[sourceNode.mesh];
    const primitive = sourceMesh.primitives.find(item =>
        sourceModel.materials[item.material]?.name === "FROST");
    assert.ok(primitive, "Could not find the FROST primitive on frost_fuse");

    const sourceAccessors = primitive.attributes;
    const inputLayout = {
        POSITION: "VEC3", TANGENT: "VEC4", NORMAL: "VEC3",
        TEXCOORD_0: "VEC2", TEXCOORD_1: "VEC2", COLOR_0: "VEC4"
    };
    for (const [name, type] of Object.entries(inputLayout)) {
        const accessor = sourceModel.accessors[sourceAccessors[name]];
        assert.ok(accessor, `FROST primitive is missing ${name}`);
        assert.equal(accessor.componentType, 5126, `Expected float ${name} values`);
        assert.equal(accessor.type, type, `Unexpected ${name} type`);
    }
    assert.deepEqual(Object.keys(sourceAccessors).sort(), Object.keys(inputLayout).sort(),
        "Unexpected frost vertex attributes");

    const positionAccessor = sourceModel.accessors[sourceAccessors.POSITION];
    const vertexCount = positionAccessor.count;
    const vertexViewIndex = positionAccessor.bufferView;
    const vertexView = sourceModel.bufferViews[vertexViewIndex];
    const stride = vertexView.byteStride;
    assert.ok(stride > 0, "FROST vertices must use an interleaved buffer");
    const vertexBufferIndex = vertexView.buffer || 0;
    assert.equal(vertexBufferIndex, 0, "Only a single source vertex buffer is supported");
    for (const [name, accessorIndex] of Object.entries(sourceAccessors)) {
        const accessor = sourceModel.accessors[accessorIndex];
        assert.equal(accessor.bufferView, vertexViewIndex, `${name} is not in the shared vertex buffer`);
        assert.equal(accessor.count, vertexCount, `${name} vertex count mismatch`);
    }
    const attributeOffsets = Object.fromEntries(Object.entries(sourceAccessors).map(([name, accessorIndex]) =>
        [name, sourceModel.accessors[accessorIndex].byteOffset || 0]));
    const baseOffset = Math.min(...Object.values(attributeOffsets));
    for (const [name, type] of Object.entries(inputLayout)) {
        const components = Number(type.slice(-1));
        assert.ok(attributeOffsets[name] - baseOffset + components * 4 <= stride,
            `${name} exceeds the source vertex stride`);
    }
    const vertexByteLength = vertexCount * stride;
    const sourceVertexOffset = vertexView.byteOffset + baseOffset;
    assert.ok(sourceVertexOffset + vertexByteLength <= sourceBinary.length,
        "Projected frost vertices exceed their source buffer");
    const outputStride = 36;
    const vertices = Buffer.alloc(vertexCount * outputStride);
    const readAttribute = (index, name, axis) => sourceBinary.readFloatLE(
        sourceVertexOffset + index * stride + attributeOffsets[name] - baseOffset + axis * 4);
    const packedDirection = value => {
        assert.ok(Number.isFinite(value) && value >= -1.001 && value <= 1.001, "Invalid frost direction");
        return Math.round(Math.max(-1, Math.min(1, value)) * 127);
    };
    const positionMin = [Infinity, Infinity, Infinity];
    const positionMax = [-Infinity, -Infinity, -Infinity];
    const worldMin = [Infinity, Infinity, Infinity], worldMax = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < vertexCount; index++) {
        const offset = index * outputStride;
        const [nx, ny, nz] = [0, 1, 2].map(axis => readAttribute(index, "NORMAL", axis));
        const normalLength = Math.hypot(nx, ny, nz);
        assert.ok(normalLength > 0 && Number.isFinite(normalLength), "Invalid frost surface normal");
        const point = [];
        for (let axis = 0; axis < 3; axis++) {
            const normal = [nx, ny, nz][axis] / normalLength;
            const position = readAttribute(index, "POSITION", axis) +
                normal * surfaceOffset;
            assert.ok(Number.isFinite(position), "Invalid frost position");
            vertices.writeFloatLE(position, offset + axis * 4);
            point.push(position);
            positionMin[axis] = Math.min(positionMin[axis], position);
            positionMax[axis] = Math.max(positionMax[axis], position);
        }
        const transformed = chain.slice().reverse().reduce(
            (current, sourceIndex) => transformPoint(current, sourceModel.nodes[sourceIndex]), point);
        assert.ok(transformed.every(Number.isFinite), "Invalid transformed frost position");
        for (let axis = 0; axis < 3; axis++) {
            worldMin[axis] = Math.min(worldMin[axis], transformed[axis]);
            worldMax[axis] = Math.max(worldMax[axis], transformed[axis]);
        }
        for (let axis = 0; axis < 4; axis++) {
            vertices.writeInt8(packedDirection(readAttribute(index, "TANGENT", axis)), offset + 12 + axis);
            vertices.writeInt8(axis === 3 ? 127 : packedDirection([nx, ny, nz][axis]), offset + 16 + axis);
        }
        for (const [name, target] of [["TEXCOORD_0", 20], ["TEXCOORD_1", 24]]) {
            for (let axis = 0; axis < 2; axis++)
                vertices.writeUInt16LE(half(readAttribute(index, name, axis)), offset + target + axis * 2);
        }
        const alpha = readAttribute(index, "COLOR_0", 3);
        assert.ok(Number.isFinite(alpha) && alpha >= 0 && alpha <= 1, "Invalid source frost vertex alpha");
        for (let axis = 0; axis < 4; axis++) {
            const color = axis === 3 ? Math.min(1, alpha * alphaScale) : readAttribute(index, "COLOR_0", axis);
            assert.ok(color >= 0 && color <= 1, "Invalid source frost vertex color");
            vertices.writeUInt16LE(half(color), offset + 28 + axis * 2);
        }
    }

    const indexAccessor = sourceModel.accessors[primitive.indices];
    assert.ok(indexAccessor, "FROST primitive is missing triangle indices");
    const indexView = sourceModel.bufferViews[indexAccessor.bufferView];
    assert.equal(indexView.buffer || 0, 0, "Only a single source index buffer is supported");
    const componentSize = indexAccessor.componentType === 5123 ? 2 :
        indexAccessor.componentType === 5125 ? 4 : 0;
    assert.ok(componentSize, "Unsupported FROST index component type");
    const indexOffset = indexView.byteOffset + (indexAccessor.byteOffset || 0);
    const indexByteLength = indexAccessor.count * componentSize;
    assert.ok(indexOffset + indexByteLength <= sourceBinary.length,
        "Projected frost indices exceed their source buffer");
    const indices = Buffer.from(sourceBinary.subarray(indexOffset, indexOffset + indexByteLength));
    for (let i = 0; i < indexAccessor.count; i++) {
        const vertex = componentSize === 2 ? indices.readUInt16LE(i * 2) : indices.readUInt32LE(i * 4);
        assert.ok(vertex < vertexCount, "FROST index exceeds vertex count");
    }

    const indexBufferOffset = (vertices.length + 3) & ~3;
    const binary = Buffer.alloc(indexBufferOffset + indices.length);
    vertices.copy(binary, 0);
    indices.copy(binary, indexBufferOffset);
    const accessors = [];
    const attributes = {};
    for (const [name, offset, componentType, type] of [
        ["POSITION", 0, 5126, "VEC3"], ["TANGENT", 12, 5120, "VEC4"],
        ["NORMAL", 16, 5120, "VEC4"], ["TEXCOORD_0", 20, 5122, "VEC2"],
        ["TEXCOORD_1", 24, 5122, "VEC2"], ["COLOR_0", 28, 5123, "VEC4"]
    ]) {
        const accessor = { bufferView: 0, byteOffset: offset, componentType, count: vertexCount, type };
        if (name === "POSITION") Object.assign(accessor, { min: positionMin, max: positionMax });
        attributes[name] = accessors.length;
        accessors.push(accessor);
    }
    const outputIndexAccessor = structuredClone(indexAccessor);
    outputIndexAccessor.bufferView = 1;
    outputIndexAccessor.byteOffset = 0;
    delete outputIndexAccessor.name;
    const outputIndicesIndex = accessors.length;
    accessors.push(outputIndexAccessor);
    const materialData = cloneFrostMaterial(sourceModel);
    const extensionsUsed = new Set(["ASOBO_asset_optimized", "MSFT_texture_dds"]);
    for (const name of Object.keys(materialData.material.extensions || {})) extensionsUsed.add(name);
    const normalConvention = sourceModel.asset.extensions?.ASOBO_normal_map_convention;
    if (normalConvention) extensionsUsed.add("ASOBO_normal_map_convention");
    const nodes = options.attachToSourceNode
        ? [{ name: "Lovis_Earlier_Airframe_Frost", mesh: 0 }]
        : chain.map((sourceIndex, index) => {
            const source = sourceModel.nodes[sourceIndex];
            const node = { name: index === chain.length - 1 ? "Lovis_Earlier_Airframe_Frost" :
                `Lovis_Frost_Parent_${index}` };
            for (const transform of ["translation", "rotation", "scale", "matrix"]) {
                if (source[transform] !== undefined) node[transform] = structuredClone(source[transform]);
            }
            if (index === chain.length - 1) node.mesh = 0;
            else node.children = [index + 1];
            return node;
        });
    const model = {
        asset: { version: "2.0", generator: "LoVis native-airframe frost response probe" },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes,
        meshes: [{
            name: "Lovis_Earlier_Airframe_Frost",
            primitives: [{
                attributes,
                indices: outputIndicesIndex,
                material: 0,
                mode: primitive.mode === undefined ? 4 : primitive.mode,
                extras: structuredClone(primitive.extras || {
                    ASOBO_primitive: {
                        PrimitiveCount: indexAccessor.count / 3,
                        VertexType: "VTX",
                        VertexVersion: 2
                    }
                })
            }]
        }],
        materials: [materialData.material],
        images: materialData.images,
        textures: materialData.textures,
        buffers: [{ uri: stem + ".bin", byteLength: binary.length }],
        bufferViews: [
            { buffer: 0, byteOffset: 0, byteLength: vertices.length, byteStride: outputStride, target: 34962 },
            { buffer: 0, byteOffset: indexBufferOffset, byteLength: indices.length, target: 34963 }
        ],
        accessors,
        extensionsUsed: [...extensionsUsed]
    };
    model.asset.extensions = {
        ASOBO_asset_optimized: {
            MajorVersion: 4,
            MinorVersion: 4,
            BoundingBoxMin: (options.attachToSourceNode ? positionMin : worldMin).join(" "),
            BoundingBoxMax: (options.attachToSourceNode ? positionMax : worldMax).join(" ")
        }
    };
    if (normalConvention) model.asset.extensions.ASOBO_normal_map_convention = structuredClone(normalConvention);
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<ModelInfo>
  <LODS><LOD minSize="0" ModelFile="${stem}.gltf"/></LODS>
</ModelInfo>
`;
    return { model, binary, xml, vertexCount, indexCount: indexAccessor.count, textureNames: materialData.textureNames };
}

function readVfsModel(vfsModelRoot) {
    const modelPath = path.join(vfsModelRoot, "dc3_paxcargo_lod00.gltf");
    const model = JSON.parse(fs.readFileSync(modelPath, "utf8"));
    const bufferPath = path.join(vfsModelRoot, model.buffers[0].uri);
    return { model, binary: fs.readFileSync(bufferPath) };
}

function write(destination, repoRoot, vfsModelRoot, options = {}) {
    const output = path.resolve(destination), root = path.resolve(repoRoot);
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    const source = readVfsModel(vfsModelRoot);
    const result = buildFromModel(source.model, source.binary, options);
    const base = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const cockpitDir = path.join(base, "model.PaxCargo");
    const cockpit = cockpitXml(
        fs.readFileSync(path.join(cockpitDir, "dc3_PaxCargo_interior.xml"), "utf8"),
        JSON.parse(fs.readFileSync(path.join(cockpitDir, "dc3_PaxCargo_interior_LOD00.gltf"), "utf8")))
        .replaceAll("LovisGrimeAttachmentProbe", stem)
        .replace("LovisNacelleGrimeTestR5.xml", stem + ".xml");
    const modelDir = path.join("SimObjects", "Airplanes", aircraft, "model.IceProbe");
    const aircraftDir = path.join("SimObjects", "Airplanes", aircraft);
    const files = new Map([
        [path.join(aircraftDir, "aircraft.cfg"), `[VERSION]
major=1
minor=0
[VARIATION]
base_container=..\\lovis-dc3-cargo
[FLTSIM.0]
title="LoVis DC-3 - Leading Edge Ice VISUAL TEST ONLY"
model="IceProbe"
panel="NoMaintenance"
sound="\\..\\..\\douglas-dc3\\sound"
texture="Test"
ui_manufacturer="Douglas"
ui_type="LoVis DC-3 Ice Visual Test"
ui_variation="Ground-only native frost response test - NOT FOR FLIGHT"
ui_typerole="Twin Engine Prop"
ui_createdby="LoVis"
description="Isolated airframe frost response test. Do not start or fly."
isUserSelectable=1
isFlyable=1
`],
        [path.join(modelDir, "model.cfg"), `[model.options]
withExterior_showInterior=true
withExterior_showInterior_hideFirstLod=false
withInterior_forceFirstLod=true
withInterior_showExterior=true
[models]
normal=..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo.xml
interior=IceProbeCockpit.xml
`],
        [path.join(modelDir, "IceProbeCockpit.xml"), cockpit],
        [path.join(modelDir, stem + ".xml"), result.xml],
        [path.join(modelDir, stem + ".gltf"), JSON.stringify(result.model)],
        [path.join(modelDir, stem + ".bin"), result.binary],
        [path.join(aircraftDir, "panel.NoMaintenance", "panel.cfg"), "[Window Titles]\n"],
        [path.join(aircraftDir, "texture.Test", "texture.cfg"),
            fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3-cargo", "texture.Lovis", "texture.cfg"), "utf8")],
        ["TEST-INSTRUCTIONS.txt", `Isolated ground-only native airframe frost response test. NOT FOR FLIGHT.
The added surface uses the simulator's existing frost_fuse geometry and
FROST material. Its original vertex-alpha coverage has been increased by
${alphaScale}x (clamped to 1), with a 5 mm normal offset to reduce z-fighting.
Only the separate airframe-frost mesh is changed; native structural ice,
propeller frost, windshield frost, controls and aircraft files are untouched.
The result has not yet been visually accepted. Do not start, taxi or fly.
`]
    ]);
    fs.mkdirSync(output);
    const entries = [];
    for (const [relative, data] of files) {
        const target = path.join(output, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data, { flag: "wx" });
        const stat = fs.statSync(target);
        entries.push({
            path: relative.split(path.sep).join("/"),
            size: stat.size,
            date: (BigInt(Math.trunc(stat.mtimeMs)) * 10000n + 116444736000000000n).toString()
        });
    }
    const content = entries.map(entry =>
        `    {"path":${JSON.stringify(entry.path)},"size":${entry.size},"date":${entry.date}}`);
    fs.writeFileSync(path.join(output, "layout.json"),
        `{\n  "content": [\n${content.join(",\n")}\n  ]\n}\n`, { flag: "wx" });
    fs.writeFileSync(path.join(output, "manifest.json"), JSON.stringify({
        dependencies: [{ name: "zzzzzz-duckworks-lovis-fixes-dc-3", package_version: "0.3.0" }],
        content_type: "AIRCRAFT",
        title: "LoVis DC-3 Earlier Airframe Ice Visual Test",
        manufacturer: "Douglas",
        creator: "LoVis",
        package_version: "0.1.0",
        minimum_game_version: "1.0.0"
    }, null, 2) + "\n", { flag: "wx" });
    return {
        output,
        files: files.size + 2,
        vertexCount: result.vertexCount,
        indexCount: result.indexCount,
        textureNames: result.textureNames
    };
}

if (require.main === module) {
    assert.equal(process.argv.length, 5,
        "Usage: Build-LeadingEdgeIceTest.cjs <new-output-directory> <repo-root> <read-only-vfs-model-directory>");
    console.log(JSON.stringify(write(process.argv[2], process.argv[3], process.argv[4]), null, 2));
}

module.exports = { buildFromModel, write, half, transformPoint, alphaScale, surfaceOffset, aircraft, stem };
