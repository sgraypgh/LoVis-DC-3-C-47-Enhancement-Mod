"use strict";
const assert = require("node:assert/strict");

function build(model) {
    const material = model.materials.findIndex(entry => entry.name === "WarningLightsON");
    assert.ok(material >= 0, "Missing native illuminated warning-light material");
    for (const side of ["left", "right"]) {
        const name = side + "heatwarnOFF";
        const source = model.nodes.find(entry => entry.name === name);
        assert.ok(source && source.mesh !== undefined, "Missing cabin heat lens: " + name);
        const litName = side + "heatwarnON";
        let mesh = model.meshes.findIndex(entry => entry.name === litName);
        const geometry = structuredClone(model.meshes[source.mesh]);
        geometry.name = litName;
        for (const primitive of geometry.primitives) primitive.material = material;
        if (mesh < 0) {
            mesh = model.meshes.length;
            model.meshes.push(geometry);
        } else model.meshes[mesh] = geometry;
        const node = structuredClone(source);
        node.name = litName;
        node.mesh = mesh;
        // Keep the original lens as a stable pick target behind the lit overlay.
        node.translation = [...source.translation];
        node.translation[2] -= 0.0005;
        assert.ok(!node.children, "Unexpected cabin heat lens children");
        const originalIndex = model.nodes.indexOf(source);
        const parents = [...model.scenes, ...model.nodes].filter(entry =>
            (entry.children || entry.nodes || []).includes(originalIndex));
        assert.equal(parents.length, 1, "Cabin heat lens must have one parent");
        const parent = parents[0].children || parents[0].nodes;
        const existing = model.nodes.findIndex(entry => entry.name === litName);
        if (existing < 0) {
            parent.push(model.nodes.length);
            model.nodes.push(node);
        } else {
            assert.ok(parent.includes(existing), "Cabin heat lens parent changed");
            model.nodes[existing] = node;
        }
    }
    return model;
}

module.exports = {build};
