"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { half, transformPoint } = require("./Build-LeadingEdgeIceTest.cjs");

const attributes = {
    POSITION: [0, 0, 5126, "VEC3"],
    TANGENT: [12, 12, 5120, "VEC4"],
    NORMAL: [28, 16, 5120, "VEC4"],
    TEXCOORD_0: [40, 20, 5122, "VEC2"],
    TEXCOORD_1: [48, 24, 5122, "VEC2"],
    COLOR_0: [56, 28, 5123, "VEC4"]
};

function staticBounds(model) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    function visit(index, parents) {
        assert.ok(!parents.includes(index), "Cycle in model node hierarchy");
        const node = model.nodes[index], chain = [index, ...parents];
        if (node.mesh !== undefined) {
            for (const primitive of model.meshes[node.mesh].primitives) {
                const position = model.accessors[primitive.attributes.POSITION];
                assert.ok(position.min?.length === 3 && position.max?.length === 3,
                    "Mesh position bounds are missing");
                for (let mask = 0; mask < 8; mask++) {
                    let point = [0, 1, 2].map(axis =>
                        mask & (1 << axis) ? position.max[axis] : position.min[axis]);
                    for (const ancestor of chain) point = transformPoint(point, model.nodes[ancestor]);
                    for (let axis = 0; axis < 3; axis++) {
                        min[axis] = Math.min(min[axis], point[axis]);
                        max[axis] = Math.max(max[axis], point[axis]);
                    }
                }
            }
        }
        for (const child of node.children || []) visit(child, chain);
    }
    for (const node of model.scenes[model.scene || 0].nodes) visit(node, []);
    assert.ok(min.every(Number.isFinite) && max.every(Number.isFinite), "No model bounds");
    const margin = 2;
    return { min: min.map(value => value - margin), max: max.map(value => value + margin) };
}

function packProjectedModel(model, binary) {
    assert.equal(model.buffers.length, 1, "Expected one model buffer");
    assert.ok(!model.skins?.length, "Skinned meshes are not supported");
    const vertexIndex = model.bufferViews.findIndex(view => view.target === 34962);
    const indexIndex = model.bufferViews.findIndex(view => view.target === 34963);
    assert.ok(vertexIndex >= 0 && indexIndex >= 0 && vertexIndex !== indexIndex,
        "Expected vertex and index buffer views");
    assert.equal(model.bufferViews.filter(view => view.target === 34962).length, 1);
    assert.equal(model.bufferViews.filter(view => view.target === 34963).length, 1);
    const vertexView = model.bufferViews[vertexIndex], indexView = model.bufferViews[indexIndex];
    assert.equal(vertexView.buffer || 0, 0);
    assert.equal(indexView.buffer || 0, 0);
    assert.equal(vertexView.byteStride, 72);
    const vertexStart = vertexView.byteOffset || 0, indexStart = indexView.byteOffset || 0;
    const vertexLength = indexStart - vertexStart;
    assert.ok(vertexLength >= 0 && vertexLength % 72 === 0, "Invalid projected vertex range");
    assert.ok(indexStart + indexView.byteLength <= binary.length, "Index buffer exceeds source");
    for (let i = 0; i < model.bufferViews.length; i++) {
        if (i === vertexIndex || i === indexIndex) continue;
        const view = model.bufferViews[i];
        assert.equal(view.buffer || 0, 0);
        assert.ok((view.byteOffset || 0) + view.byteLength <= vertexStart,
            "Non-geometry data overlaps vertex buffer");
    }
    const bounds = staticBounds(model);
    const seen = new Set();
    for (const mesh of model.meshes) {
        for (const primitive of mesh.primitives) {
            assert.equal(primitive.mode ?? 4, 4, "Expected triangle primitive");
            assert.ok(!primitive.targets?.length, "Morph targets are not supported");
            assert.deepEqual(Object.keys(primitive.attributes).sort(), Object.keys(attributes).sort(),
                "Unexpected vertex attributes");
            const position = model.accessors[primitive.attributes.POSITION];
            assert.equal(position.bufferView, vertexIndex);
            assert.equal(position.componentType, 5126);
            assert.equal(position.type, "VEC3");
            const sourceOffset = position.byteOffset || 0;
            assert.equal(sourceOffset % 72, 0);
            assert.ok(sourceOffset + position.count * 72 <= vertexLength);
            for (const [name, [oldOffset, newOffset, type, shape]] of Object.entries(attributes)) {
                const accessorIndex = primitive.attributes[name];
                assert.ok(!seen.has(accessorIndex), "Shared vertex accessors are not supported");
                seen.add(accessorIndex);
                const accessor = model.accessors[accessorIndex];
                assert.equal(accessor.bufferView, vertexIndex);
                assert.equal(accessor.componentType, 5126);
                assert.equal(accessor.count, position.count);
                assert.equal(accessor.byteOffset || 0, sourceOffset + oldOffset);
                accessor.byteOffset = sourceOffset / 2 + newOffset;
                accessor.componentType = type;
                accessor.type = shape;
            }
            const indices = model.accessors[primitive.indices];
            assert.equal(indices.bufferView, indexIndex);
            assert.equal(indices.componentType, 5123);
            assert.equal(indices.count % 3, 0);
            const start = indexStart + (indices.byteOffset || 0);
            assert.ok(start + indices.count * 2 <= indexStart + indexView.byteLength);
            for (let i = 0; i < indices.count; i++)
                assert.ok(binary.readUInt16LE(start + i * 2) < position.count, "Index exceeds vertex count");
            primitive.extras = { ...primitive.extras, ASOBO_primitive: {
                PrimitiveCount: indices.count / 3, VertexType: "VTX", VertexVersion: 2
            } };
        }
    }
    const packedLength = vertexLength / 2, packedIndexStart = vertexStart + packedLength;
    const output = Buffer.alloc(packedIndexStart + indexView.byteLength);
    binary.copy(output, 0, 0, vertexStart);
    for (let src = vertexStart, dst = vertexStart; src < indexStart; src += 72, dst += 36) {
        for (let axis = 0; axis < 3; axis++) {
            const value = binary.readFloatLE(src + axis * 4);
            assert.ok(Number.isFinite(value), "Invalid vertex position");
            output.writeFloatLE(value, dst + axis * 4);
        }
        for (let axis = 0; axis < 7; axis++) {
            const value = binary.readFloatLE(src + 12 + axis * 4);
            assert.ok(Number.isFinite(value) && value >= -1.001 && value <= 1.001, "Invalid normal or tangent");
            output.writeInt8(Math.round(Math.max(-1, Math.min(1, value)) * 127),
                dst + (axis < 4 ? 12 + axis : 16 + axis - 4));
        }
        output.writeInt8(127, dst + 19);
        for (let axis = 0; axis < 8; axis++) {
            const value = binary.readFloatLE(src + 40 + axis * 4);
            if (axis >= 4) assert.ok(value >= 0 && value <= 1, "Invalid vertex color");
            output.writeUInt16LE(half(value), dst + 20 + axis * 2);
        }
    }
    binary.copy(output, packedIndexStart, indexStart, indexStart + indexView.byteLength);
    vertexView.byteLength = packedLength;
    vertexView.byteStride = 36;
    indexView.byteOffset = packedIndexStart;
    model.buffers[0].byteLength = output.length;
    model.asset.extensions = { ...model.asset.extensions, ASOBO_asset_optimized: {
        BoundingBoxMin: bounds.min, BoundingBoxMax: bounds.max, MajorVersion: 4, MinorVersion: 4,
        UseCheckerboardMaterialForMissingTextures: true, UseOnlyFilenameForImageURI: true
    } };
    for (const image of model.images) {
        assert.ok(typeof image.uri === "string" && /\.png$/i.test(image.uri), "Expected PNG source texture");
        image.uri = `${path.win32.basename(image.uri)}.DDS`;
        image.extras = "ASOBO_image_converted_meta";
    }
    for (const texture of model.textures) {
        assert.ok(Number.isInteger(texture.source), "Expected texture source");
        texture.extensions = { ...texture.extensions, MSFT_texture_dds: { source: texture.source } };
        delete texture.source;
    }
    model.extensionsUsed = [...new Set([...(model.extensionsUsed || []),
        "ASOBO_asset_optimized", "MSFT_texture_dds"])];
    return { binary: output, bounds, vertices: vertexLength / 72 };
}

function packPackage(source, destination) {
    const input = path.resolve(source), output = path.resolve(destination);
    assert.ok(fs.existsSync(path.join(input, "manifest.json")), "Source package is incomplete");
    assert.ok(!fs.existsSync(output), "Destination already exists");
    fs.cpSync(input, output, { recursive: true, errorOnExist: true, force: false });
    const aircraftDir = path.join(output, "SimObjects", "Airplanes");
    const previousAircraft = path.join(aircraftDir, "lovis-dc3-airframe-frost-direct-test");
    const aircraft = path.join(aircraftDir, "lovis-dc3-packed-frost-offline-test");
    assert.ok(fs.existsSync(previousAircraft), "Source aircraft is missing");
    assert.ok(!fs.existsSync(aircraft), "Packed aircraft path already exists");
    fs.renameSync(previousAircraft, aircraft);
    const modelDir = path.join(aircraft, "model.IceProbe");
    const results = [];
    for (let lod = 0; lod < 4; lod++) {
        const stem = `LovisAirframeFrostDirectLOD0${lod}`;
        const jsonPath = path.join(modelDir, `${stem}.gltf`);
        const binaryPath = path.join(modelDir, `${stem}.bin`);
        const model = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        const result = packProjectedModel(model, fs.readFileSync(binaryPath));
        fs.writeFileSync(jsonPath, JSON.stringify(model));
        fs.writeFileSync(binaryPath, result.binary);
        results.push({ lod, vertices: result.vertices, bounds: result.bounds });
    }
    const configPath = path.join(aircraft, "aircraft.cfg");
    const config = fs.readFileSync(configPath, "utf8");
    assert.match(config, /LoVis DC-3 - Direct Airframe Frost Alpha Test/);
    fs.writeFileSync(configPath, config.replace(
        "LoVis DC-3 - Direct Airframe Frost Alpha Test",
        "LoVis DC-3 - Packed Frost Model Offline Candidate")
        .replace("LoVis DC-3 Frost Alpha Test", "LoVis DC-3 Packed Frost Model Test"));
    const manifestPath = path.join(output, "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.title = "LoVis DC-3 Packed Frost Model Offline Candidate";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    fs.writeFileSync(path.join(output, "TEST-INSTRUCTIONS.txt"),
        "Experimental packed exterior frost model. NOT FOR FLIGHT.\n" +
        "Prepared offline only; model loading, textures and frost response are unverified.\n" +
        "Do not start, taxi, fly, or modify controls or maintenance records.\n");
    require("./Build-AirframeFrostMaterialTest.cjs").refreshLayout(output);
    return { output, lods: results };
}

if (require.main === module) {
    assert.equal(process.argv.length, 4,
        "Usage: Pack-ProjectedFrostTest.cjs <existing-test-package> <new-offline-output-directory>");
    console.log(JSON.stringify(packPackage(process.argv[2], process.argv[3]), null, 2));
}

module.exports = { packProjectedModel, packPackage };
