"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { build } = require("./Build-NacelleGrimeTest.cjs");

function cockpitXml(xml, model) {
    const roots = model.scenes[model.scene || 0].nodes;
    const anchors = roots.map(index => model.nodes[index]).filter(node => node.name === "Lovis_Ground_Equipment");
    assert.equal(anchors.length, 1, "Expected one ground equipment root");
    const anchor = anchors[0];
    assert.ok(!anchor.matrix && !anchor.translation && !anchor.rotation && !anchor.scale,
        "Ground equipment root must have an identity transform");
    const lod = '<LOD minSize="80" ModelFile="dc3_PaxCargo_interior_LOD00.gltf"/>';
    assert.equal(xml.split(lod).length, 2, "Unexpected cockpit LOD");
    const include = '<IncludeBase RelativeFile="..\\model.common\\dc3_interior.xml" />';
    assert.equal(xml.split(include).length, 2, "Unexpected cockpit behavior include");
    assert.equal((xml.match(/<\/ModelInfo>/g) || []).length, 1, "Unexpected model XML");
    assert.doesNotMatch(xml, /<ModelAttachments>/, "Cockpit already has model attachments");
    return xml.replace(lod,
        '<LOD minSize="80" ModelFile="..\\..\\lovis-dc3\\model.PaxCargo\\dc3_PaxCargo_interior_LOD00.gltf">\n' +
        '            <AttachModel id="LovisGrimeAttachmentProbe"/>\n        </LOD>')
        .replace(include, '<IncludeBase RelativeFile="..\\..\\lovis-dc3\\model.common\\dc3_interior.xml" />')
        .replace("</ModelInfo>", '    <ModelAttachments>\n' +
            '        <ModelAttachment id="LovisGrimeAttachmentProbe">\n' +
            '            <AttachToNode>Lovis_Ground_Equipment</AttachToNode>\n' +
            '            <Model>LovisNacelleGrimeTestR5.xml</Model>\n' +
            '        </ModelAttachment>\n    </ModelAttachments>\n</ModelInfo>');
}

function write(destination, repoRoot) {
    const output = path.resolve(destination), root = path.resolve(repoRoot);
    assert.ok(!fs.existsSync(output), "Destination already exists; choose a new test directory");
    const base = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const cockpitDir = path.join(base, "model.PaxCargo");
    const cockpit = cockpitXml(fs.readFileSync(path.join(cockpitDir, "dc3_PaxCargo_interior.xml"), "utf8"),
        JSON.parse(fs.readFileSync(path.join(cockpitDir, "dc3_PaxCargo_interior_LOD00.gltf"), "utf8")));
    const grime = build(fs.readFileSync(path.join(base, "engines.cfg"), "utf8"),
        fs.readFileSync(path.join(base, "flight_model.cfg"), "utf8"), { additionalGrime: true });
    const aircraft = path.join("SimObjects", "Airplanes", "lovis-dc3-grime-attachment-test");
    const model = path.join(aircraft, "model.GrimeAttachmentTest");
    const files = new Map([
        [path.join(aircraft, "aircraft.cfg"), `[VERSION]
major=1
minor=0
[VARIATION]
base_container=..\\lovis-dc3-cargo
[FLTSIM.0]
title="LoVis DC-3 - Grime Attachment VISUAL TEST ONLY"
model="GrimeAttachmentTest"
panel="NoMaintenance"
sound="\\..\\..\\douglas-dc3\\sound"
texture="Test"
ui_manufacturer="Douglas"
ui_type="LoVis DC-3 Grime Attachment Test"
ui_variation="Ground-only attachment probe - NOT FOR FLIGHT"
ui_typerole="Twin Engine Prop"
ui_createdby="LoVis"
description="Isolated cockpit attachment probe; no maintenance owner. Do not start or fly."
isUserSelectable=1
isFlyable=1
`],
        [path.join(model, "model.cfg"), `[model.options]
withExterior_showInterior=true
withExterior_showInterior_hideFirstLod=false
withInterior_forceFirstLod=true
withInterior_showExterior=true
[models]
normal=..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo.xml
interior=GrimeAttachmentCockpit.xml
`],
        [path.join(model, "GrimeAttachmentCockpit.xml"), cockpit],
        [path.join(model, "LovisNacelleGrimeTestR5.xml"), grime.xml],
        [path.join(model, "LovisNacelleGrimeTestR5.gltf"), JSON.stringify(grime.model)],
        [path.join(model, "LovisNacelleGrimeTestR5.bin"), grime.binary],
        [path.join(aircraft, "panel.NoMaintenance", "panel.cfg"), "[Window Titles]\n"],
        [path.join(aircraft, "texture.Test", "texture.cfg"),
            fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3-cargo", "texture.Lovis", "texture.cfg"), "utf8")],
        ["TEST-INSTRUCTIONS.txt", `Separate ground-only attachment probe; no maintenance owner.
Do not start, taxi or fly. Do not use maintenance or servicing.
The existing cockpit model hosts a separately attached Version 2 R5 stain.
The two floating reference boards are intentional. The original board has
fixed opacity levels; the additional board has four squares, ordered from
front to tail: REGULAR, RUNWAY, MUD, DUST. Each square follows its slider.
The normal exterior and cockpit must remain visible. Independent slider
response is already verified; the current check is surface fit and appearance,
not the accepted R5 oil artwork. These procedural patterns are provisional.
The fit-grid screenshot locates a wing-underside test area outboard of the gear
opening. The four new layers now occupy only this local panel, approximately
0.45 m across and 1.35 m aft, starting 0.10 m behind the wheel station.
Skin heights are interpolated from approximate screenshot ruler intersections;
this is an image-guided fit candidate, not an exact stock-mesh measurement.
The colored rulers are removed for the comparison; both reference boards remain.
Compare MUD 0/1 on the wing underside immediately OUTBOARD of the gear opening
and behind the wheel station, not on the exhaust or nacelle flank.
Check for floating edges, clipping and visible splashes. Oil is unchanged.
No new nacelle, inboard-wing, fuselage or opposite-engine coverage is included.
Automatic accumulation, full-airframe coverage and production integration are not proven.
`]
    ]);
    fs.mkdirSync(output);
    const entries = [];
    for (const [relative, data] of files) {
        const target = path.join(output, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data, { flag: "wx" });
        const stat = fs.statSync(target);
        entries.push({ path: relative.split(path.sep).join("/"), size: stat.size,
            date: (BigInt(Math.trunc(stat.mtimeMs)) * 10000n + 116444736000000000n).toString() });
    }
    // File times are emitted as JSON numbers, matching MSFS layout metadata.
    const content = entries.map(entry => `    {"path":${JSON.stringify(entry.path)},"size":${entry.size},"date":${entry.date}}`);
    fs.writeFileSync(path.join(output, "layout.json"), `{\n  "content": [\n${content.join(",\n")}\n  ]\n}\n`, { flag: "wx" });
    fs.writeFileSync(path.join(output, "manifest.json"), JSON.stringify({
        dependencies: [{ name: "zzzzzz-duckworks-lovis-fixes-dc-3", package_version: "0.3.0" }],
        content_type: "AIRCRAFT", title: "LoVis DC-3 Grime Attachment Test",
        manufacturer: "Douglas", creator: "LoVis", package_version: "0.1.0", minimum_game_version: "1.0.0"
    }, null, 2) + "\n", { flag: "wx" });
    return { output, files: files.size + 2 };
}

if (require.main === module) {
    assert.equal(process.argv.length, 4, "Usage: Build-GrimeAttachmentTest.cjs <new-output-directory> <repo-root>");
    console.log(JSON.stringify(write(process.argv[2], process.argv[3]), null, 2));
}
module.exports = { cockpitXml, write };
