"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
    strengthenAirframeFrost, directAirframeExterior, reidentifyPackage,
    alphaFloor, alphaScale, materialName
} = require("../tools/Build-AirframeFrostMaterialTest.cjs");

function sourceFixture() {
    const stride = 72;
    const binary = Buffer.alloc(stride * 2);
    [0.04, 0.5].forEach((alpha, index) => {
        const offset = index * stride;
        [1, 1, 1, alpha].forEach((value, channel) =>
            binary.writeFloatLE(value, offset + 56 + channel * 4));
    });
    return {
        binary,
        model: {
            buffers: [{ byteLength: binary.length }],
            bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binary.length, byteStride: stride }],
            accessors: [{ bufferView: 0, byteOffset: 56, componentType: 5126, count: 2, type: "VEC4" }],
            materials: [{ name: "FROST", extras: { ASOBO_material_code: "GeoDecalFrosted" } }],
            meshes: [
                { primitives: [{ material: 0, attributes: { COLOR_0: 0 } }] },
                { primitives: [{ material: 0, attributes: { COLOR_0: 0 } }] }
            ],
            nodes: [{ name: "frost_fuse", mesh: 0 }, { name: "propblade_frost_00", mesh: 1 }]
        }
    };
}

test("airframe frost mask is raised in place and the propeller keeps its original material", () => {
    const source = sourceFixture();
    const untouchedBefore = Buffer.from(source.binary);
    const result = strengthenAirframeFrost(source.model, source.binary);

    assert.equal(result.vertexCount, 2);
    assert.equal(result.changedVertices, 2);
    assert.ok(Math.abs(result.originalAlpha.min - 0.04) < 1e-7);
    assert.equal(result.originalAlpha.max, 0.5);
    assert.ok(Math.abs(result.updatedAlpha.min - alphaFloor) < 1e-7);
    assert.ok(Math.abs(result.updatedAlpha.max - alphaScale * 0.5) < 1e-7);
    assert.equal(source.model.meshes[0].primitives[0].material, result.clonedMaterialIndex);
    assert.equal(source.model.meshes[1].primitives[0].material, result.originalMaterialIndex);
    assert.equal(source.model.materials[result.clonedMaterialIndex].name, materialName);
    assert.deepEqual(source.model.materials[0], {
        name: "FROST",
        extras: { ASOBO_material_code: "GeoDecalFrosted" }
    });

    for (let index = 0; index < source.binary.length; index++) {
        const isAlpha = (index >= 68 && index < 72) || (index >= 140 && index < 144);
        if (!isAlpha) assert.equal(source.binary[index], untouchedBefore[index], `byte ${index}`);
    }
    assert.ok(Math.abs(source.binary.readFloatLE(68) - alphaFloor) < 1e-7);
    assert.ok(Math.abs(source.binary.readFloatLE(140) - alphaScale * 0.5) < 1e-7);
});

test("airframe frost candidate rejects missing or ambiguous frost surfaces", () => {
    const missing = sourceFixture();
    missing.model.nodes[0].name = "not_frost";
    assert.throws(() => strengthenAirframeFrost(missing.model, missing.binary), /frost_fuse/);

    const ambiguous = sourceFixture();
    ambiguous.model.nodes.push({ name: "frost_fuse", mesh: 0 });
    assert.throws(() => strengthenAirframeFrost(ambiguous.model, ambiguous.binary), /exactly one/);
});

test("direct frost test replaces only the four frost-bearing LODs and removes duplicate attachments", () => {
    const lods = [120, 80, 50, 20, 10, 3, 0.5]
        .map((minSize, index) => {
            const model = `..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo_LOD0${index}.gltf`;
            const attachment = index < 5 ? '<AttachModel id="LovisLeadingEdgeIceProbe"/>' : "";
            return `<LOD minSize="${minSize}" ModelFile="${model}">${attachment}</LOD>`;
        }).join("\n");
    const source = `<ModelInfo><LODS>${lods}</LODS><Behaviors><Component ID="Existing"/></Behaviors>` +
        `<ModelAttachments><ModelAttachment id="LovisLeadingEdgeIceProbe">probe</ModelAttachment>` +
        `</ModelAttachments></ModelInfo>`;
    const result = directAirframeExterior(source);

    for (let lod = 0; lod <= 3; lod++)
        assert.match(result, new RegExp(`ModelFile="LovisAirframeFrostDirectLOD0${lod}\\.gltf"`));
    for (let lod = 4; lod <= 6; lod++)
        assert.match(result, new RegExp(`ModelFile="[^"]*dc3_Cargo_LOD0${lod}\\.gltf"`));
    assert.doesNotMatch(result, /AttachModel|ModelAttachments|LovisLeadingEdgeIceProbe/);
    assert.match(result, /<Component ID="Existing"\/>/);
});

test("direct frost package gets a unique aircraft path without altering its source", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lovis-frost-package-"));
    const source = path.join(root, "source");
    const destination = path.join(root, "destination");
    const oldAircraft = path.join(source, "SimObjects", "Airplanes", "lovis-dc3-leading-edge-ice-test");
    fs.mkdirSync(path.join(oldAircraft, "model.IceProbe"), { recursive: true });
    fs.writeFileSync(path.join(source, "manifest.json"), "{\"title\":\"test\"}\n");
    fs.writeFileSync(path.join(oldAircraft, "aircraft.cfg"), "test aircraft\n");
    fs.writeFileSync(path.join(oldAircraft, "model.IceProbe", "model.cfg"), "model config\n");
    try {
        reidentifyPackage(source, destination);
        const newAircraft = path.join(destination, "SimObjects", "Airplanes",
            "lovis-dc3-airframe-frost-direct-test");
        assert.ok(fs.existsSync(path.join(newAircraft, "aircraft.cfg")));
        assert.equal(fs.existsSync(path.join(destination, "SimObjects", "Airplanes",
            "lovis-dc3-leading-edge-ice-test")), false);
        assert.ok(fs.existsSync(path.join(oldAircraft, "aircraft.cfg")), "Source package remains untouched");
        const layout = JSON.parse(fs.readFileSync(path.join(destination, "layout.json"), "utf8"));
        assert.ok(layout.content.some(entry =>
            entry.path === "SimObjects/Airplanes/lovis-dc3-airframe-frost-direct-test/aircraft.cfg"));
        assert.ok(layout.content.every(entry => !entry.path.includes("lovis-dc3-leading-edge-ice-test")));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
