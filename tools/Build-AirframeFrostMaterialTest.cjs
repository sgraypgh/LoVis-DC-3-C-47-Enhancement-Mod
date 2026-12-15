"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const sourceModelStem = "dc3_cargo_lod";
const candidateModelStem = "LovisAirframeFrostDirectLOD";
const materialName = "LOVIS_AIRFRAME_FROST_DIRECT_TEST";
const packageAircraft = "lovis-dc3-airframe-frost-direct-test";
const alphaScale = 1.75;
const alphaFloor = 0.35;

function strengthenAirframeFrost(model, binary) {
    assert.ok(model && typeof model === "object", "A parsed glTF model is required");
    assert.ok(Buffer.isBuffer(binary), "A model binary buffer is required");
    const matches = model.nodes.map((node, index) => node.name === "frost_fuse" ? index : -1)
        .filter(index => index !== -1);
    assert.equal(matches.length, 1, "Expected exactly one frost_fuse node");
    const nodeIndex = matches[0];
    const node = model.nodes[nodeIndex];
    assert.ok(Number.isInteger(node.mesh), "frost_fuse has no mesh");
    const mesh = model.meshes[node.mesh];
    assert.ok(mesh, "frost_fuse references a missing mesh");
    const frostPrimitives = mesh.primitives.filter(primitive =>
        model.materials[primitive.material]?.name === "FROST");
    assert.equal(frostPrimitives.length, 1, "Expected one FROST primitive on frost_fuse");
    const primitive = frostPrimitives[0];
    const colorAccessorIndex = primitive.attributes.COLOR_0;
    const colorAccessor = model.accessors[colorAccessorIndex];
    assert.ok(colorAccessor, "FROST primitive is missing COLOR_0");
    assert.equal(colorAccessor.componentType, 5126, "Expected float COLOR_0 values");
    assert.equal(colorAccessor.type, "VEC4", "Expected VEC4 COLOR_0 values");
    const view = model.bufferViews[colorAccessor.bufferView];
    assert.ok(view, "COLOR_0 references a missing buffer view");
    assert.equal(view.buffer || 0, 0, "Only a single source binary buffer is supported");
    const stride = view.byteStride || 16;
    assert.ok(stride >= ((colorAccessor.byteOffset || 0) % stride) + 16,
        "COLOR_0 exceeds its buffer stride");
    const start = (view.byteOffset || 0) + (colorAccessor.byteOffset || 0) + 12;
    assert.ok(start + (colorAccessor.count - 1) * stride + 4 <= binary.length,
        "COLOR_0 exceeds the source binary");

    const originalMaterialIndex = primitive.material;
    const originalMaterial = model.materials[originalMaterialIndex];
    assert.ok(originalMaterial, "FROST primitive references a missing material");
    const clonedMaterial = structuredClone(originalMaterial);
    clonedMaterial.name = materialName;
    const clonedMaterialIndex = model.materials.push(clonedMaterial) - 1;
    primitive.material = clonedMaterialIndex;

    let originalMin = Infinity, originalMax = -Infinity;
    let updatedMin = Infinity, updatedMax = -Infinity;
    let changedVertices = 0;
    for (let index = 0; index < colorAccessor.count; index++) {
        const offset = start + index * stride;
        const alpha = binary.readFloatLE(offset);
        assert.ok(Number.isFinite(alpha) && alpha >= 0 && alpha <= 1,
            `Invalid frost alpha at vertex ${index}`);
        const updated = Math.min(1, Math.max(alphaFloor, alpha * alphaScale));
        originalMin = Math.min(originalMin, alpha);
        originalMax = Math.max(originalMax, alpha);
        updatedMin = Math.min(updatedMin, updated);
        updatedMax = Math.max(updatedMax, updated);
        if (updated !== alpha) changedVertices++;
        binary.writeFloatLE(updated, offset);
    }
    assert.ok(changedVertices > 0, "Airframe frost alpha was unchanged");
    return {
        nodeIndex,
        primitive,
        originalMaterialIndex,
        clonedMaterialIndex,
        vertexCount: colorAccessor.count,
        changedVertices,
        originalAlpha: { min: originalMin, max: originalMax },
        updatedAlpha: { min: updatedMin, max: updatedMax }
    };
}

function directAirframeExterior(xml) {
    const attachModel = /<AttachModel id="LovisLeadingEdgeIceProbe"\s*\/>/gi;
    const attachmentCount = (xml.match(attachModel) || []).length;
    assert.equal(attachmentCount, 5, "Expected the five existing exterior frost attachments");
    let updated = xml.replace(attachModel, "");
    const attachmentBlock = /<ModelAttachments>[\s\S]*?<\/ModelAttachments>/i;
    assert.match(updated, attachmentBlock, "Expected the existing frost model attachment block");
    updated = updated.replace(attachmentBlock, "");
    let replacedLods = 0;
    updated = updated.replace(/ModelFile="[^"]*dc3_Cargo_LOD0([0-3])\.gltf"/gi, (_, lod) => {
        replacedLods++;
        return `ModelFile="${candidateModelStem}0${lod}.gltf"`;
    });
    assert.equal(replacedLods, 4, "Expected CargoStd frost-bearing LODs 00 through 03");
    assert.doesNotMatch(updated, /LovisLeadingEdgeIceProbe/,
        "Direct-mesh candidate must not retain the overlapping attachment");
    return updated;
}

function* walkFiles(root) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const full = path.join(root, entry.name);
        if (entry.isDirectory()) yield* walkFiles(full);
        else yield full;
    }
}

function refreshLayout(root) {
    const files = [...walkFiles(root)];
    const content = files.filter(file => path.basename(file) !== "layout.json").map(file => {
        const stat = fs.statSync(file);
        return {
            path: path.relative(root, file).split(path.sep).join("/"),
            size: stat.size,
            date: (BigInt(Math.trunc(stat.mtimeMs)) * 10000n + 116444736000000000n).toString()
        };
    });
    const entries = content.map(entry =>
        `    {"path":${JSON.stringify(entry.path)},"size":${entry.size},"date":${entry.date}}`);
    fs.writeFileSync(path.join(root, "layout.json"),
        `{\n  "content": [\n${entries.join(",\n")}\n  ]\n}\n`);
}

function writeCandidateModel(sourceRoot, destinationRoot, lod) {
    const sourceStem = `${sourceModelStem}${String(lod).padStart(2, "0")}`;
    const outputStem = `${candidateModelStem}${String(lod).padStart(2, "0")}`;
    const model = JSON.parse(fs.readFileSync(path.join(sourceRoot, `${sourceStem}.gltf`), "utf8"));
    const binary = Buffer.from(fs.readFileSync(path.join(sourceRoot, `${sourceStem}.bin`)));
    const result = strengthenAirframeFrost(model, binary);
    assert.equal(model.buffers.length, 1, `LOD ${lod} must use one binary buffer`);
    model.buffers[0].uri = `${outputStem}.bin`;
    fs.writeFileSync(path.join(destinationRoot, `${outputStem}.gltf`),
        JSON.stringify(model), { flag: "wx" });
    fs.writeFileSync(path.join(destinationRoot, `${outputStem}.bin`), binary, { flag: "wx" });
    return { lod, vertexCount: result.vertexCount, changedVertices: result.changedVertices };
}

function buildPackage(sourceModelRoot, sourcePackage, destination) {
    const modelRoot = path.resolve(sourceModelRoot);
    const source = path.resolve(sourcePackage);
    const output = path.resolve(destination);
    assert.ok(fs.existsSync(path.join(source, "manifest.json")), "Source diagnostic package is incomplete");
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    fs.cpSync(source, output, { recursive: true, errorOnExist: true, force: false });

    const previousAircraftRoot = path.join(output, "SimObjects", "Airplanes", "lovis-dc3-leading-edge-ice-test");
    const aircraftRoot = path.join(output, "SimObjects", "Airplanes", packageAircraft);
    assert.ok(fs.existsSync(previousAircraftRoot), "Copied diagnostic aircraft folder is missing");
    assert.ok(!fs.existsSync(aircraftRoot), "Unique aircraft folder already exists");
    fs.renameSync(previousAircraftRoot, aircraftRoot);
    const modelDir = path.join(aircraftRoot, "model.IceProbe");
    const sourceExterior = path.join(modelDir, "IceIsolationExterior.xml");
    const exterior = directAirframeExterior(fs.readFileSync(sourceExterior, "utf8"));
    fs.writeFileSync(sourceExterior, exterior);
    const modelCfgPath = path.join(modelDir, "model.cfg");
    const modelCfg = fs.readFileSync(modelCfgPath, "utf8");
    assert.match(modelCfg, /^normal=IceIsolationExterior\.xml$/m);
    fs.writeFileSync(modelCfgPath, modelCfg);

    const obsoleteFiles = [
        "LovisLeadingEdgeIceProbe.xml",
        "LovisLeadingEdgeIceProbe.gltf",
        "LovisLeadingEdgeIceProbe.bin"
    ];
    for (const name of obsoleteFiles) {
        const file = path.join(modelDir, name);
        assert.ok(fs.existsSync(file), `Expected obsolete attachment asset ${name}`);
        fs.rmSync(file);
    }
    const lodResults = [];
    for (let lod = 0; lod <= 3; lod++)
        lodResults.push(writeCandidateModel(modelRoot, modelDir, lod));

    const aircraftCfgPath = path.join(aircraftRoot, "aircraft.cfg");
    let aircraftCfg = fs.readFileSync(aircraftCfgPath, "utf8");
    aircraftCfg = aircraftCfg
        .replace("LoVis DC-3 - Leading Edge Ice VISUAL TEST ONLY",
            "LoVis DC-3 - Direct Airframe Frost Alpha Test")
        .replace("LoVis DC-3 Ice Visual Test", "LoVis DC-3 Frost Alpha Test")
        .replace("Ground-only native frost response test - NOT FOR FLIGHT",
            "Ground-only direct airframe frost test - NOT FOR FLIGHT")
        .replace("Isolated airframe frost response test. Do not start or fly.",
            "Direct airframe frost-alpha test. Do not start or fly.");
    fs.writeFileSync(aircraftCfgPath, aircraftCfg);
    const manifestPath = path.join(output, "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.title = "LoVis DC-3 Direct Airframe Frost Alpha Test";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    fs.writeFileSync(path.join(output, "TEST-INSTRUCTIONS.txt"),
        "Isolated ground-only direct airframe frost test. NOT FOR FLIGHT.\n" +
        "Uses the active CargoStd exterior model and its original frost_fuse surface.\n" +
        "LOD00-03 only: airframe COLOR_0 alpha becomes max(original * 1.75, 0.35),\n" +
        "clamped to 1. The airframe primitive gets a cloned FROST material; propeller,\n" +
        "spinner, windshield, and blast material assignments remain unchanged.\n" +
        "The former overlapping attachment is removed. LOD04-06 remain stock.\n" +
        "Do not start, taxi, fly, or modify controls or maintenance records.\n");
    refreshLayout(output);
    return { output, lods: lodResults, exteriorAttachmentRemoved: true };
}

function reidentifyPackage(sourcePackage, destination) {
    const source = path.resolve(sourcePackage);
    const output = path.resolve(destination);
    assert.ok(fs.existsSync(path.join(source, "manifest.json")), "Source test package is incomplete");
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    fs.cpSync(source, output, { recursive: true, errorOnExist: true, force: false });
    const aircraftRoot = path.join(output, "SimObjects", "Airplanes");
    const previousRoot = path.join(aircraftRoot, "lovis-dc3-leading-edge-ice-test");
    const uniqueRoot = path.join(aircraftRoot, packageAircraft);
    assert.ok(fs.existsSync(previousRoot), "Source test aircraft folder is missing");
    assert.ok(!fs.existsSync(uniqueRoot), "Unique aircraft folder already exists");
    fs.renameSync(previousRoot, uniqueRoot);
    refreshLayout(output);
    return { output, aircraftFolder: packageAircraft };
}

function build(vfsModelRoot, destination) {
    const sourceRoot = path.resolve(vfsModelRoot);
    const output = path.resolve(destination);
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    const model = JSON.parse(fs.readFileSync(path.join(sourceRoot, `${sourceModelStem}00.gltf`), "utf8"));
    const binary = Buffer.from(fs.readFileSync(path.join(sourceRoot, `${sourceModelStem}00.bin`)));
    const result = strengthenAirframeFrost(model, binary);
    model.buffers[0].uri = `${candidateModelStem}00.bin`;
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, `${candidateModelStem}00.gltf`), JSON.stringify(model), { flag: "wx" });
    fs.writeFileSync(path.join(output, `${candidateModelStem}00.bin`), binary, { flag: "wx" });
    return {
        output,
        ...result,
        model: `${candidateModelStem}00.gltf`,
        buffer: `${candidateModelStem}00.bin`
    };
}

if (require.main === module) {
    if (process.argv[2] === "--package") {
        assert.equal(process.argv.length, 6,
            "Usage: Build-AirframeFrostMaterialTest.cjs --package <read-only-CargoStd-model-directory> <source-test-package> <new-output-directory>");
        console.log(JSON.stringify(buildPackage(
            process.argv[3], process.argv[4], process.argv[5]), null, 2));
    } else if (process.argv[2] === "--reidentify") {
        assert.equal(process.argv.length, 5,
            "Usage: Build-AirframeFrostMaterialTest.cjs --reidentify <source-direct-test-package> <new-output-directory>");
        console.log(JSON.stringify(reidentifyPackage(
            process.argv[3], process.argv[4]), null, 2));
    } else {
        assert.equal(process.argv.length, 4,
            "Usage: Build-AirframeFrostMaterialTest.cjs <read-only-CargoStd-model-directory> <new-output-directory>");
        console.log(JSON.stringify(build(process.argv[2], process.argv[3]), null, 2));
    }
}

module.exports = {
    strengthenAirframeFrost,
    directAirframeExterior,
    buildPackage,
    reidentifyPackage,
    refreshLayout,
    alphaScale,
    alphaFloor,
    materialName
};
