"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const models = [
    ["model.PaxLeftDoor", "dc3PAXL"],
    ["model.Cargo", "dc3_Cargo"],
    ["model.PaxCargo", "dc3_PaxCargo"],
    ["model.PaxRightDoor", "dc3PAXR"],
    ["model.PaxLeftDoorMOD", "dc3PAXL"],
    ["model.cargoMOD", "dc3_Cargo"],
    ["model.PaxCargoMOD", "dc3_PaxCargo"],
];

function build(model) {
    const nodes = model.nodes.filter(node => node.name === "hornswitch");
    assert.equal(nodes.length, 1, "Expected one hornswitch node");
    const node = nodes[0];
    assert.ok(Number.isInteger(node.mesh), "The indicator node must have a mesh");
    assert.equal(model.nodes.filter(other => other.mesh === node.mesh).length, 1,
        "The indicator mesh must not be shared");
    const primitives = model.meshes[node.mesh].primitives;
    assert.equal(primitives.length, 1, "Unexpected indicator mesh");
    const primitive = primitives[0];
    const current = model.materials[primitive.material];
    assert.ok(current && ["PanelsB", "Lovis_Cart_Indicator"].includes(current.name),
        "Unexpected indicator material");
    const source = model.materials.find(material => material.name === "PanelsB");
    assert.ok(source && source.pbrMetallicRoughness.baseColorTexture, "Missing panel texture");
    const material = JSON.parse(JSON.stringify(source));
    material.name = "Lovis_Cart_Indicator";
    material.emissiveTexture = JSON.parse(JSON.stringify(source.pbrMetallicRoughness.baseColorTexture));
    material.emissiveFactor = [1, 1, 1];
    let index = model.materials.findIndex(entry => entry.name === material.name);
    if (index < 0) {
        index = model.materials.length;
        model.materials.push(material);
    } else {
        assert.ok(model.meshes.every(mesh => mesh.primitives.every(other =>
            other === primitive || other.material !== index)), "Indicator material is shared");
        model.materials[index] = material;
    }
    primitive.material = index;
}

function write(root) {
    for (const [directory, name] of models) {
        const file = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", directory,
            `${name}_interior_LOD00.gltf`);
        const model = JSON.parse(fs.readFileSync(file, "utf8"));
        build(model);
        fs.writeFileSync(file, JSON.stringify(model));
    }
}

if (require.main === module) write(path.resolve(__dirname, ".."));
module.exports = {build, models, write};
