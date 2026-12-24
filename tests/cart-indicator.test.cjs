"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {build, models} = require("../tools/Build-CartIndicator.cjs");
const {parse, Machine} = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const root = path.join(__dirname, "..");

test("the cart indicator isolates the original button material in every cockpit", () => {
    for (const [directory, name] of models) {
        const file = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", directory,
            `${name}_interior_LOD00.gltf`);
        const model = JSON.parse(fs.readFileSync(file, "utf8"));
        const node = model.nodes.find(entry => entry.name === "hornswitch");
        const primitive = model.meshes[node.mesh].primitives[0];
        const source = model.materials.find(entry => entry.name === "PanelsB");
        const originalSource = JSON.stringify(source);
        const previousCount = model.materials.length;
        const alreadyBuilt = model.materials[primitive.material].name === "Lovis_Cart_Indicator";
        assert.ok(alreadyBuilt, `${directory} has not been generated`);
        build(model);
        const material = model.materials[primitive.material];
        assert.equal(material.name, "Lovis_Cart_Indicator", directory);
        assert.deepEqual(material.emissiveTexture, source.pbrMetallicRoughness.baseColorTexture);
        assert.equal(JSON.stringify(source), originalSource);
        assert.equal(model.materials.length, previousCount + (alreadyBuilt ? 0 : 1));
        assert.equal(model.nodes.filter(entry => entry.mesh === node.mesh).length, 1);
        const snapshot = JSON.stringify(material);
        build(model);
        assert.equal(JSON.stringify(model.materials[primitive.material]), snapshot);
        assert.equal(model.materials.length, previousCount + (alreadyBuilt ? 0 : 1));
    }
});

test("classic and retrofit indicators follow cart deployment, not electrical selection", () => {
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
            "model.common", file), "utf8");
        const component = xml.match(/<Component ID="Lovis_Cart_Deployed_Indicator" Node="hornswitch">([\s\S]*?)<\/Component>/);
        assert.ok(component, file);
        const code = component[1].match(/<EMISSIVE_CODE>([\s\S]*?)<\/EMISSIVE_CODE>/)[1];
        const machine = new Machine({"L:DUCKWORKS_SWITCH_BATCART_Position": 0});
        for (const [position, expected] of [[0, 1], [1, 0]]) {
            machine.set("L:DUCKWORKS_SWITCH_BATCART_Position", position);
            machine.execute(parse(code));
            assert.equal(machine.pop(), expected, file);
            assert.equal(machine.stack.length, 0);
        }
    }
});
