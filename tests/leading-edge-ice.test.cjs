"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildFromModel, alphaScale, surfaceOffset } = require("../tools/Build-LeadingEdgeIceTest.cjs");
const {
    isolationExterior, isolationCockpit, attachMeshToFrostNode
} = require("../tools/Build-FrostIsolationTest.cjs");

function sourceFixture() {
    const stride = 72, count = 4;
    const vertices = Buffer.alloc(stride * count);
    const positions = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
    const alphas = [0.1, 0.4, 0.75, 1];
    for (let i = 0; i < count; i++) {
        const offset = i * stride;
        positions[i].forEach((value, axis) => vertices.writeFloatLE(value, offset + axis * 4));
        [1, 0, 0, -1].forEach((value, axis) => vertices.writeFloatLE(value, offset + 12 + axis * 4));
        [0, 0, 1].forEach((value, axis) => vertices.writeFloatLE(value, offset + 28 + axis * 4));
        [i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0]
            .forEach((value, axis) => {
                vertices.writeFloatLE(value, offset + 40 + axis * 4);
                vertices.writeFloatLE(value, offset + 48 + axis * 4);
            });
        [1, 1, 1, alphas[i]].forEach((value, axis) =>
            vertices.writeFloatLE(value, offset + 56 + axis * 4));
    }
    const indices = Buffer.from([0, 0, 1, 0, 2, 0, 0, 0, 2, 0, 3, 0]);
    const binary = Buffer.concat([vertices, indices]);
    const images = [
        "FROST_ALBD.PNG", "FROST_COMP.PNG", "FROST_NORM.PNG",
        "FROST_DETAIL_COMP.PNG", "FROST_DETAIL_NORM.PNG"
    ].map(uri => ({ uri: `C:\\stock\\${uri}` }));
    return {
        binary,
        model: {
            asset: { version: "2.0", extensions: {
                ASOBO_normal_map_convention: { tangent_space_convention: "DirectX" }
            } },
            buffers: [{ uri: "source.bin", byteLength: binary.length }],
            bufferViews: [
                { buffer: 0, byteOffset: 0, byteLength: vertices.length, byteStride: stride },
                { buffer: 0, byteOffset: vertices.length, byteLength: indices.length }
            ],
            accessors: [
                { bufferView: 0, byteOffset: 0, componentType: 5126, count, type: "VEC3" },
                { bufferView: 0, byteOffset: 12, componentType: 5126, count, type: "VEC4" },
                { bufferView: 0, byteOffset: 28, componentType: 5126, count, type: "VEC3" },
                { bufferView: 0, byteOffset: 40, componentType: 5126, count, type: "VEC2" },
                { bufferView: 0, byteOffset: 48, componentType: 5126, count, type: "VEC2" },
                { bufferView: 0, byteOffset: 56, componentType: 5126, count, type: "VEC4" },
                { bufferView: 1, componentType: 5123, count: indices.length / 2, type: "SCALAR" }
            ],
            nodes: [{ name: "frost_fuse", mesh: 0, translation: [0, -0.5, 2.8], rotation: [0, -1, 0, 0] }],
            meshes: [{ primitives: [
                { attributes: { POSITION: 0, TANGENT: 1, NORMAL: 2, TEXCOORD_0: 3, TEXCOORD_1: 4, COLOR_0: 5 },
                    indices: 6, material: 0, mode: 4 },
                { attributes: { POSITION: 0 }, indices: 6, material: 1, mode: 4 }
            ] }],
            materials: [
                {
                    name: "FROST", alphaMode: "BLEND",
                    pbrMetallicRoughness: {
                        baseColorTexture: { index: 0 },
                        metallicRoughnessTexture: { index: 1 }
                    },
                    normalTexture: { index: 2, scale: 0.81 },
                    extensions: { ASOBO_material_detail_map: {
                        detailMetalRoughAOTexture: { index: 3 },
                        detailNormalTexture: { index: 4 }
                    } },
                    extras: { ASOBO_material_code: "GeoDecalFrosted" }
                },
                { name: "FROST_BLAST" }
            ],
            images,
            textures: images.map((_, source) => ({ source })),
            scenes: [{ nodes: [0] }],
            scene: 0
        }
    };
}

test("airframe frost candidate uses the existing surface and earlier vertex-alpha response", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary);
    const primitive = result.model.meshes[0].primitives[0];
    const colorAccessor = result.model.accessors[primitive.attributes.COLOR_0];
    const colorView = result.model.bufferViews[colorAccessor.bufferView];
    const stride = colorView.byteStride;
    const actualAlpha = [];
    for (let i = 0; i < colorAccessor.count; i++) {
        const bits = result.binary.readUInt16LE(colorView.byteOffset + colorAccessor.byteOffset +
            i * stride + 6);
        const exponent = (bits >> 10) & 31, fraction = bits & 1023;
        actualAlpha.push(exponent ? (1 + fraction / 1024) * 2 ** (exponent - 15) : fraction * 2 ** -24);
    }
    const expectedAlpha = [0.1, 0.4, 0.75, 1].map(alpha =>
        Math.min(1, alpha * alphaScale));
    actualAlpha.forEach((value, index) =>
        assert.ok(Math.abs(value - expectedAlpha[index]) < 0.0005));
    assert.equal(result.vertexCount, 4);
    assert.equal(result.indexCount, 6);
    assert.equal(result.model.nodes[0].name, "Lovis_Earlier_Airframe_Frost");
    assert.deepEqual(result.model.nodes[0].translation, [0, -0.5, 2.8]);
    assert.equal(result.model.materials[0].name, "FROST");
    assert.deepEqual(result.textureNames, [
        "FROST_ALBD.PNG", "FROST_COMP.PNG", "FROST_NORM.PNG",
        "FROST_DETAIL_COMP.PNG", "FROST_DETAIL_NORM.PNG"
    ]);
});

test("frost vertices use the simulator's packed VTX format", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary);
    const primitive = result.model.meshes[0].primitives[0];
    const layout = {
        POSITION: [0, 5126, "VEC3"], TANGENT: [12, 5120, "VEC4"],
        NORMAL: [16, 5120, "VEC4"], TEXCOORD_0: [20, 5122, "VEC2"],
        TEXCOORD_1: [24, 5122, "VEC2"], COLOR_0: [28, 5123, "VEC4"]
    };
    assert.equal(result.model.bufferViews[0].byteStride, 36);
    assert.equal(result.model.bufferViews[0].byteLength, 4 * 36);
    for (const [name, expected] of Object.entries(layout)) {
        const accessor = result.model.accessors[primitive.attributes[name]];
        assert.deepEqual([accessor.byteOffset, accessor.componentType, accessor.type], expected);
    }
    assert.deepEqual([...result.binary.subarray(12, 16)], [127, 0, 0, 129]);
    assert.deepEqual([...result.binary.subarray(16, 20)], [0, 0, 127, 127]);
    assert.equal(result.binary.readUInt16LE(36 + 20), 0x3c00);
    assert.equal(result.binary.readUInt16LE(36 + 28), 0x3c00);
    assert.equal(result.binary.readUInt16LE(36 + 34), 0x399a);
    assert.deepEqual(primitive.extras.ASOBO_primitive, {
        PrimitiveCount: 2, VertexType: "VTX", VertexVersion: 2
    });
});

test("frost surface stays aligned, with a minimal anti-z-fighting offset", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary);
    const primitive = result.model.meshes[0].primitives[0];
    const positionAccessor = result.model.accessors[primitive.attributes.POSITION];
    const view = result.model.bufferViews[positionAccessor.bufferView];
    for (let i = 0; i < positionAccessor.count; i++) {
        const z = result.binary.readFloatLE(view.byteOffset + positionAccessor.byteOffset +
            i * view.byteStride + 8);
        assert.ok(Math.abs(z - surfaceOffset) < 1e-8);
    }
    assert.deepEqual(positionAccessor.min, [0, 0, surfaceOffset]);
    assert.deepEqual(positionAccessor.max, [1, 1, surfaceOffset]);
});

test("candidate preserves native material references and omits prop and windshield meshes", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary);
    const primitive = result.model.meshes[0].primitives[0];
    assert.equal(primitive.material, 0);
    assert.equal(result.model.meshes.length, 1);
    assert.equal(result.model.materials[0].extras.ASOBO_material_code, "GeoDecalFrosted");
    assert.equal(result.model.materials[0].extensions.ASOBO_material_detail_map.detailNormalTexture.index, 4);
    assert.deepEqual(result.model.images[4], {
        uri: "FROST_DETAIL_NORM.PNG.DDS", extras: "ASOBO_image_converted_meta"
    });
    assert.deepEqual(result.model.textures[4], { extensions: { MSFT_texture_dds: { source: 4 } } });
    assert.deepEqual(result.model.asset.extensions.ASOBO_normal_map_convention,
        { tangent_space_convention: "DirectX" });
    assert.deepEqual(result.model.extensionsUsed.sort(), [
        "ASOBO_asset_optimized", "ASOBO_material_detail_map", "ASOBO_normal_map_convention",
        "MSFT_texture_dds"
    ]);
    assert.ok(result.model.bufferViews.every(view =>
        view.byteOffset + view.byteLength <= result.binary.length));
    assert.equal(result.model.buffers[0].byteLength, result.binary.length);
});

test("candidate preserves source parent transforms and rejects animated ancestry", () => {
    const source = sourceFixture();
    source.model.nodes.push({ name: "parent", translation: [2, 3, 4], children: [0] });
    source.model.scenes[0].nodes = [1];
    const result = buildFromModel(source.model, source.binary);
    assert.deepEqual(result.model.scenes[0].nodes, [0]);
    assert.deepEqual(result.model.nodes[0].translation, [2, 3, 4]);
    assert.deepEqual(result.model.nodes[0].children, [1]);
    assert.deepEqual(result.model.nodes[1].translation, [0, -0.5, 2.8]);
    assert.equal(result.model.nodes[1].mesh, 0);
    const bounds = result.model.asset.extensions.ASOBO_asset_optimized;
    const min = bounds.BoundingBoxMin.split(" ").map(Number);
    const max = bounds.BoundingBoxMax.split(" ").map(Number);
    [1, 2.5, 6.795].forEach((value, axis) => assert.ok(Math.abs(min[axis] - value) < 1e-8));
    [2, 3.5, 6.795].forEach((value, axis) => assert.ok(Math.abs(max[axis] - value) < 1e-8));
    source.model.animations = [{ channels: [{ target: { node: 1, path: "translation" } }] }];
    assert.throws(() => buildFromModel(source.model, source.binary), /Animated frost/);
});

test("exterior attachment keeps frost vertices local to the frost_fuse anchor", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary, { attachToSourceNode: true });
    assert.deepEqual(result.model.scenes[0].nodes, [0]);
    assert.equal(result.model.nodes.length, 1);
    assert.equal(result.model.nodes[0].mesh, 0);
    assert.equal(result.model.nodes[0].translation, undefined);
    assert.equal(result.model.nodes[0].rotation, undefined);
    const bounds = result.model.asset.extensions.ASOBO_asset_optimized;
    const min = bounds.BoundingBoxMin.split(" ").map(Number);
    const max = bounds.BoundingBoxMax.split(" ").map(Number);
    assert.deepEqual(min, [0, 0, surfaceOffset]);
    assert.deepEqual(max, [1, 1, surfaceOffset]);
});

test("candidate rejects malformed source frost geometry", () => {
    const source = sourceFixture();
    delete source.model.nodes[0].name;
    assert.throws(() => buildFromModel(source.model, source.binary), /frost_fuse/);
});

test("exterior frost attachment is added to each eligible exterior LOD", () => {
    const minSizes = [120, 80, 50, 20, 10, 3, 0.5];
    const lods = minSizes.map((minSize, index) =>
        `<LOD minSize="${minSize}" ModelFile="dc3_Cargo_LOD0${index}.gltf"/>`).join("\n");
    const source = `<ModelInfo><LODS>${lods}</LODS><Behaviors><Component ID="Existing"/></Behaviors></ModelInfo>`;
    const result = isolationExterior(source);
    assert.equal((result.match(/<AttachModel id="LovisLeadingEdgeIceProbe"\/>/g) || []).length, 5);
    assert.match(result, /<AttachToNode>frost_fuse<\/AttachToNode>/);
    assert.match(result, /<Model>LovisLeadingEdgeIceProbe\.xml<\/Model>/);
    assert.doesNotMatch(result, /VISIBILITY_CODE|Node="frost_fuse"/);
    assert.match(result, /<Component ID="Existing"\/>/);
    assert.equal((result.match(/douglas-dc3-livery-oledusty\\model\.cargostd\\/g) || []).length, 7);
    assert.throws(() => isolationExterior(source.replace("LOD06", "LOD07")), /seven cargo/);
    assert.throws(() => isolationExterior(source.replace("<Behaviors>", "<Behaviors><IncludeBase RelativeFile=\"elsewhere\"/>")),
        /Relative exterior includes/);
});

test("exterior attachment is removed from the cockpit LOD to prevent duplicates", () => {
    const source = `<ModelInfo><LODS>
        <LOD minSize="80" ModelFile="original.gltf"><AttachModel id="LovisLeadingEdgeIceProbe"/></LOD>
        <LOD minSize="20" ModelFile="lower.gltf"/>
    </LODS><Behaviors/><ModelAttachments><ModelAttachment id="LovisLeadingEdgeIceProbe">
        <AttachToNode>frost_fuse</AttachToNode><Model>frost.xml</Model>
    </ModelAttachment></ModelAttachments></ModelInfo>`;
    const result = isolationCockpit(source);
    assert.equal((result.match(/<LOD /g) || []).length, 2);
    assert.match(result, /<LOD minSize="80" ModelFile="original.gltf"><\/LOD>/);
    assert.doesNotMatch(result, /LovisLeadingEdgeIceProbe/);
    assert.match(result, /<Behaviors\/>/);
    assert.throws(() => isolationCockpit(source.replaceAll("LovisLeadingEdgeIceProbe", "Other")),
        /obsolete cockpit attachment/);
});

test("attached frost mesh inherits frost_fuse transform without applying it twice", () => {
    const source = sourceFixture();
    const result = buildFromModel(source.model, source.binary);
    const modified = attachMeshToFrostNode(JSON.stringify(result.model));
    const model = JSON.parse(modified);
    assert.equal(model.nodes[0].translation, undefined);
    assert.equal(model.nodes[0].rotation, undefined);
    assert.deepEqual(model.accessors[model.meshes[0].primitives[0].attributes.POSITION].min,
        [0, 0, surfaceOffset]);
    assert.deepEqual(model.accessors[model.meshes[0].primitives[0].attributes.POSITION].max,
        [1, 1, surfaceOffset]);
    assert.equal(model.asset.extensions.ASOBO_asset_optimized.BoundingBoxMin,
        [0, 0, surfaceOffset].join(" "));
    assert.equal(model.asset.extensions.ASOBO_asset_optimized.BoundingBoxMax,
        [1, 1, surfaceOffset].join(" "));
});
