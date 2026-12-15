"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { write, aircraft } = require("./Build-LeadingEdgeIceTest.cjs");

function isolationExterior(xml) {
    assert.doesNotMatch(xml, /<ModelAttachments>/i, "Exterior already has model attachments");
    assert.doesNotMatch(xml, /<IncludeBase\b|RelativeFile\s*=/i, "Relative exterior includes require review");
    assert.equal((xml.match(/<Behaviors>/g) || []).length, 1, "Expected one exterior Behaviors section");
    let lods = 0, attachableLods = 0;
    let updated = xml.replace(/<LOD\b([^>]*\bModelFile="dc3_Cargo_LOD0([0-6])\.gltf"[^>]*)\s*\/>/gi,
        (_, attributes, lod) => {
            lods++;
            const minSize = Number(/\bminSize="([^"]+)"/i.exec(attributes)?.[1]);
            const canAttach = Number.isFinite(minSize) && minSize >= 5 && lod !== "6";
            if (canAttach) attachableLods++;
            const path = `..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo_LOD0${lod}.gltf`;
            return canAttach
                ? `<LOD${attributes.replace(/ModelFile="[^"]+"/i, `ModelFile="${path}"`)}>` +
                    `<AttachModel id="LovisLeadingEdgeIceProbe"/></LOD>`
                : `<LOD${attributes.replace(/ModelFile="[^"]+"/i, `ModelFile="${path}"`)}/>`;
        });
    assert.equal(lods, 7, "Expected seven cargo exterior LODs");
    assert.equal(attachableLods, 5, "Expected attachments only on LODs with minSize >= 5");
    const modelAttachments = `<ModelAttachments>
        <ModelAttachment id="LovisLeadingEdgeIceProbe">
            <AttachToNode>frost_fuse</AttachToNode>
            <Model>LovisLeadingEdgeIceProbe.xml</Model>
        </ModelAttachment>
    </ModelAttachments>`;
    assert.equal((updated.match(/<\/ModelInfo>/g) || []).length, 1, "Expected one ModelInfo root");
    updated = updated.replace("</ModelInfo>", `${modelAttachments}\n</ModelInfo>`);
    return updated;
}

function isolationCockpit(xml) {
    assert.match(xml, /<AttachModel id="LovisLeadingEdgeIceProbe"\/>/,
        "Expected the obsolete cockpit attachment");
    let updated = xml.replace(/\s*<AttachModel id="LovisLeadingEdgeIceProbe"\/>/g, "");
    updated = updated.replace(/\s*<ModelAttachments>\s*<ModelAttachment id="LovisLeadingEdgeIceProbe">[\s\S]*?<\/ModelAttachment>\s*<\/ModelAttachments>/,
        "");
    assert.doesNotMatch(updated, /LovisLeadingEdgeIceProbe/,
        "Cockpit must not retain an attachment after moving it to the exterior");
    return updated;
}

function attachMeshToFrostNode(glTF) {
    const model = JSON.parse(glTF);
    const nodes = model.nodes.filter(node => node.name === "Lovis_Earlier_Airframe_Frost");
    assert.equal(nodes.length, 1, "Expected one generated frost mesh root");
    const node = nodes[0];
    for (const transform of ["translation", "rotation", "scale", "matrix"]) delete node[transform];
    const primitive = model.meshes[node.mesh].primitives[0];
    const positionAccessor = model.accessors[primitive.attributes.POSITION];
    assert.ok(positionAccessor.min && positionAccessor.max, "Frost mesh requires local position bounds");
    const optimized = model.asset.extensions?.ASOBO_asset_optimized;
    assert.ok(optimized, "Frost mesh is missing optimized asset bounds");
    optimized.BoundingBoxMin = positionAccessor.min.join(" ");
    optimized.BoundingBoxMax = positionAccessor.max.join(" ");
    return JSON.stringify(model);
}

function refreshLayout(root) {
    const layoutPath = path.join(root, "layout.json");
    const layout = JSON.parse(fs.readFileSync(layoutPath, "utf8"));
    for (const entry of layout.content) {
        const stat = fs.statSync(path.join(root, ...entry.path.split("/")));
        entry.size = stat.size;
        entry.date = (BigInt(Math.trunc(stat.mtimeMs)) * 10000n + 116444736000000000n).toString();
    }
    const entries = layout.content.map(entry =>
        `    {"path":${JSON.stringify(entry.path)},"size":${entry.size},"date":${entry.date}}`);
    fs.writeFileSync(layoutPath, `{\n  "content": [\n${entries.join(",\n")}\n  ]\n}\n`);
}

function buildFromPackage(sourcePackage, destination, exteriorPath) {
    const source = path.resolve(sourcePackage), output = path.resolve(destination);
    assert.ok(fs.existsSync(path.join(source, "manifest.json")), "Source test package is incomplete");
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    fs.cpSync(source, output, { recursive: true, errorOnExist: true, force: false });
    const modelDir = path.join(output, "SimObjects", "Airplanes", aircraft, "model.IceProbe");
    const exterior = isolationExterior(fs.readFileSync(exteriorPath, "utf8"));
    fs.writeFileSync(path.join(modelDir, "IceIsolationExterior.xml"), exterior);
    const cockpitPath = path.join(modelDir, "IceProbeCockpit.xml");
    fs.writeFileSync(cockpitPath, isolationCockpit(fs.readFileSync(cockpitPath, "utf8")));
    const meshPath = path.join(modelDir, "LovisLeadingEdgeIceProbe.gltf");
    fs.writeFileSync(meshPath, attachMeshToFrostNode(fs.readFileSync(meshPath, "utf8")));
    fs.writeFileSync(path.join(output, "TEST-INSTRUCTIONS.txt"),
        "Isolated ground-only exterior frost attachment diagnostic. NOT FOR FLIGHT.\n" +
        "The added airframe frost attaches directly to frost_fuse on each eligible exterior LOD.\n" +
        "Stock airframe, windshield and propeller frost remain visible. Do not start, taxi or fly.\n");
    refreshLayout(output);
    return { output, files: [...walkFiles(output)].length, exteriorLods: 5 };
}

function* walkFiles(root) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const full = path.join(root, entry.name);
        if (entry.isDirectory()) yield* walkFiles(full);
        else yield full;
    }
}

function build(destination, repoRoot, vfsRoot, exteriorPath) {
    const exterior = isolationExterior(fs.readFileSync(exteriorPath, "utf8"));
    const result = write(destination, repoRoot, vfsRoot, { attachToSourceNode: true });
    const modelDir = path.join(result.output, "SimObjects", "Airplanes", aircraft, "model.IceProbe");
    const modelCfgPath = path.join(modelDir, "model.cfg");
    const cfg = fs.readFileSync(modelCfgPath, "utf8");
    const normal = "normal=..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo.xml";
    assert.equal(cfg.split(normal).length, 2, "Unexpected test exterior reference");
    fs.writeFileSync(modelCfgPath, cfg.replace(normal, "normal=IceIsolationExterior.xml"));
    const cockpitPath = path.join(modelDir, "IceProbeCockpit.xml");
    fs.writeFileSync(cockpitPath, isolationCockpit(fs.readFileSync(cockpitPath, "utf8")));
    fs.writeFileSync(path.join(modelDir, "IceIsolationExterior.xml"), exterior, { flag: "wx" });
    const instructionsPath = path.join(result.output, "TEST-INSTRUCTIONS.txt");
    fs.writeFileSync(instructionsPath,
        "Isolated ground-only exterior frost attachment diagnostic. NOT FOR FLIGHT.\n" +
        "The added airframe frost attaches directly to frost_fuse on each eligible exterior LOD.\n" +
        "Stock airframe, windshield and propeller frost remain visible. Do not start, taxi or fly.\n");
    const layoutPath = path.join(result.output, "layout.json");
    const layout = JSON.parse(fs.readFileSync(layoutPath, "utf8"));
    const newPath = path.join("SimObjects", "Airplanes", aircraft, "model.IceProbe", "IceIsolationExterior.xml")
        .split(path.sep).join("/");
    layout.content.push({ path: newPath });
    for (const entry of layout.content) {
        const stat = fs.statSync(path.join(result.output, ...entry.path.split("/")));
        entry.size = stat.size;
        entry.date = (BigInt(Math.trunc(stat.mtimeMs)) * 10000n + 116444736000000000n).toString();
    }
    const entries = layout.content.map(entry =>
        `    {"path":${JSON.stringify(entry.path)},"size":${entry.size},"date":${entry.date}}`);
    fs.writeFileSync(layoutPath, `{\n  "content": [\n${entries.join(",\n")}\n  ]\n}\n`);
    return { ...result, files: result.files + 1 };
}

if (require.main === module) {
    assert.equal(process.argv.length, 6,
        "Usage: Build-FrostIsolationTest.cjs <new-output-directory> <repo-root> <read-only-vfs-model-directory> <cargo-exterior-xml>");
    console.log(JSON.stringify(build(...process.argv.slice(2)), null, 2));
}

module.exports = {
    isolationExterior, isolationCockpit, attachMeshToFrostNode, buildFromPackage, build
};
