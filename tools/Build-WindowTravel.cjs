"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const models = [
    ["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
    ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"],
    ["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
    ["model.PaxCargoMOD", "dc3_PaxCargo"]
];
const windows = [
    ["DC3_Pilot_sliding_window", "MouseZone_DC3_PilotSlider", "inner_window_pilot",
        [0.820932269, 0.721981466, 4.32563543], [0.862491667, 0.7186785, 4.09893]],
    ["DC3_CoPilot_sliding_window", "MouseZone_DC3_CoPilotSlider", "copilot_side_interior_window001",
        [-0.8130834, 0.7209867, 4.338703], [-0.863095045, 0.7146283, 4.0835]]
];
const near = (a, b) => Math.abs(a - b) < 0.000002;
const pilotTravel = Math.hypot(...windows[0][4].map((value, axis) => value - windows[0][3][axis])) * 1.5;
const target = (closed, nativeOpen) => {
    const distance = Math.hypot(...nativeOpen.map((value, axis) => value - closed[axis]));
    return closed.map((value, axis) => value + (nativeOpen[axis] - value) * pilotTravel / distance);
};

function build(model, original) {
    const output = Buffer.from(original);
    for (const [name, nodeName, childName, closed, nativeOpen] of windows) {
        const animations = model.animations.filter(animation => animation.name === name);
        assert.equal(animations.length, 1, `Expected one animation: ${name}`);
        const animation = animations[0];
        assert.equal(animation.channels.length, 1);
        assert.equal(animation.samplers.length, 1);
        const channel = animation.channels[0];
        assert.equal(channel.sampler, 0);
        assert.equal(channel.target.path, "translation");
        const node = model.nodes[channel.target.node];
        assert.equal(node.name, nodeName);
        assert.ok((node.children || []).some(index => model.nodes[index].name === childName),
            `Missing window geometry: ${childName}`);
        const sampler = animation.samplers[0];
        assert.equal(sampler.interpolation, "LINEAR");
        assert.equal(model.animations.flatMap(item => item.samplers)
            .filter(item => item.output === sampler.output).length, 1, `Shared animation output: ${name}`);
        const accessor = model.accessors[sampler.output];
        assert.equal(accessor.componentType, 5126);
        assert.equal(accessor.count, 2);
        assert.equal(accessor.type, "VEC3");
        assert.equal(accessor.sparse, undefined);
        const view = model.bufferViews[accessor.bufferView];
        assert.equal(view.buffer, 0, `Unexpected window buffer: ${name}`);
        const stride = view.byteStride || 12;
        assert.ok(stride >= 12);
        const localOffset = accessor.byteOffset || 0;
        assert.ok(localOffset + stride + 12 <= view.byteLength, `Short buffer view: ${name}`);
        const start = (view.byteOffset || 0) + localOffset;
        assert.ok(start + stride + 12 <= original.length, `Short buffer: ${name}`);
        const end = start + stride;
        for (const [index, other] of model.accessors.entries()) {
            if (index === sampler.output || other.bufferView !== accessor.bufferView) continue;
            const otherStart = other.byteOffset || 0;
            const components = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16}[other.type];
            const bytes = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[other.componentType];
            assert.ok(components && bytes && other.count > 0, `Unexpected shared view: ${name}`);
            const otherEnd = otherStart + (other.count - 1) * (view.byteStride || components * bytes) + components * bytes;
            assert.ok(otherEnd <= localOffset + stride || otherStart >= localOffset + stride + 12,
                `Overlapping window accessor: ${name}`);
        }
        const first = closed.map((_, axis) => original.readFloatLE(start + axis * 4));
        const last = closed.map((_, axis) => original.readFloatLE(end + axis * 4));
        const extended = closed.map((value, axis) => value + (nativeOpen[axis] - value) * 1.5);
        const desired = target(closed, nativeOpen);
        assert.ok(first.every((value, axis) => near(value, closed[axis])), `Unexpected closed position: ${name}`);
        const native = last.every((value, axis) => near(value, nativeOpen[axis]));
        const alreadyExtended = last.every((value, axis) => near(value, extended[axis]));
        const alreadyDesired = last.every((value, axis) => near(value, desired[axis]));
        assert.ok(native || alreadyExtended || alreadyDesired, `Unexpected open position: ${name}`);
        if (!alreadyDesired)
            desired.forEach((value, axis) => output.writeFloatLE(value, end + axis * 4));
    }
    return output;
}

function write(root) {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    for (const [directory, name] of models) {
        const folder = path.join(aircraft, directory);
        const model = JSON.parse(fs.readFileSync(path.join(folder, `${name}_interior_LOD00.gltf`), "utf8"));
        assert.equal(model.buffers[0].uri, `${name}_interior_LOD00.bin`);
        const binary = path.join(folder, model.buffers[0].uri);
        const original = fs.readFileSync(binary);
        const result = build(model, original);
        if (!result.equals(original)) fs.writeFileSync(binary, result);
    }
}

if (require.main === module) write(path.resolve(__dirname, ".."));
module.exports = {build, models, windows, target, write};
