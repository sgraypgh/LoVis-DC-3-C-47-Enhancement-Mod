"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const paxDirectory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.PaxLeftDoor");
const cargoDirectory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.Cargo");

function animation(model, name) {
    const matches = model.animations.filter(entry => entry.name === name);
    assert.equal(matches.length, 1, "Expected one animation: " + name);
    return matches[0];
}

function node(model, name) {
    const matches = model.nodes.filter(entry => entry.name === name);
    assert.equal(matches.length, 1, "Expected one node: " + name);
    return matches[0];
}

function split(model, name, firstName, secondName, newName) {
    const source = animation(model, name);
    assert.equal(source.channels.length, 2, "Unexpected channels: " + name);
    const part = target => {
        const channels = source.channels.filter(channel => model.nodes[channel.target.node].name === target);
        assert.equal(channels.length, 1, "Missing animation target: " + target);
        const channel = channels[0];
        assert.equal(channel.target.path, "rotation");
        return {channels:[{...channel, sampler:0}], samplers:[source.samplers[channel.sampler]]};
    };
    const first = part(firstName), second = part(secondName);
    source.channels = first.channels;
    source.samplers = first.samplers;
    assert.ok(!model.animations.some(entry => entry.name === newName), "Animation already exists: " + newName);
    model.animations.push({name:newName, ...second});
}

function accessorBytes(model, directory, index, elementSize) {
    const accessor = model.accessors[index], view = model.bufferViews[accessor.bufferView];
    assert.ok(!view.byteStride || view.byteStride === elementSize, "Unexpected animation stride");
    const data = fs.readFileSync(path.join(directory, model.buffers[view.buffer].uri));
    const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    assert.ok(offset + accessor.count * elementSize <= data.length, "Truncated animation buffer");
    return data.subarray(offset, offset + accessor.count * elementSize);
}

function meshPositions(model, directory, entry) {
    const mesh = model.meshes[entry.mesh];
    assert.equal(mesh.primitives.length, 1, "Unexpected sight mesh");
    const accessor = model.accessors[mesh.primitives[0].attributes.POSITION];
    assert.equal(accessor.componentType, 5126);
    assert.equal(accessor.type, "VEC3");
    const view = model.bufferViews[accessor.bufferView];
    const data = fs.readFileSync(path.join(directory, model.buffers[view.buffer].uri));
    const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const stride = view.byteStride || 12;
    assert.ok(offset + (accessor.count - 1) * stride + 12 <= data.length, "Truncated sight mesh");
    const result = Buffer.alloc(accessor.count * 12);
    for (let i = 0; i < accessor.count; i++) data.copy(result, i * 12, offset + i * stride, offset + i * stride + 12);
    return result;
}

// Applies the Classic gear-selector and hydraulic sight-glass animations to a Duckworks cockpit model.
function alignHydraulics(model, sourceDirectory) {
    const pax = JSON.parse(fs.readFileSync(path.join(paxDirectory, "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    split(model, "LANDING_GEAR_Lever_Gear", "gearselectorhub", "C47_gearlever_handle", "Lovis_Gear_Handle_Gate");
    split(model, "GAUGE_ndl_total_HydPress", "PRESSURENEEDLEB", "GAUGE_ndl_total_HydPress", "Lovis_Gear_HydPress");

    for (const name of ["HydSightBall", "sightglass"]) {
        const cargoNode = node(model, name), paxNode = node(pax, name);
        for (const field of ["translation", "rotation", "scale"])
            assert.deepEqual(cargoNode[field], paxNode[field], "Sight geometry differs: " + name + " " + field);
        assert.ok(meshPositions(model, sourceDirectory, cargoNode).equals(meshPositions(pax, paxDirectory, paxNode)),
            "Sight mesh differs: " + name);
    }
    const original = animation(model, "hydsightball_anim");
    const extended = animation(pax, "Lovis_Hyd_SightBall");
    assert.equal(original.channels.length, 1);
    assert.equal(extended.channels.length, 1);
    assert.equal(model.nodes[original.channels[0].target.node].name, "HydSightBall");
    const oldSampler = original.samplers[original.channels[0].sampler];
    const newSampler = extended.samplers[extended.channels[0].sampler];
    for (const [field, size] of [["input", 4], ["output", 12]]) {
        const oldBytes = accessorBytes(model, sourceDirectory, oldSampler[field], size);
        const newBytes = accessorBytes(pax, paxDirectory, newSampler[field], size);
        assert.ok(newBytes.subarray(0, oldBytes.length).equals(oldBytes), "Cargo sight poses differ: " + field);
    }
    const sightBinary = fs.readFileSync(path.join(paxDirectory, "DC3_Hyd_SightBall.bin"));
    const bufferIndex = model.buffers.length;
    model.buffers.push({uri:"DC3_Hyd_SightBall.bin", byteLength:sightBinary.length});
    const indices = {};
    for (const field of ["input", "output"]) {
        const oldAccessor = pax.accessors[newSampler[field]];
        const view = pax.bufferViews[oldAccessor.bufferView];
        assert.equal(pax.buffers[view.buffer].uri, "DC3_Hyd_SightBall.bin");
        const viewIndex = model.bufferViews.length;
        model.bufferViews.push({...view, buffer:bufferIndex});
        indices[field] = model.accessors.length;
        model.accessors.push({...oldAccessor, bufferView:viewIndex});
    }
    original.name = "Lovis_Hyd_SightBall";
    original.samplers = [{...newSampler, ...indices}];
    original.channels[0].sampler = 0;
    return sightBinary;
}

function build(sourceDirectory, targetDirectory = cargoDirectory, modelName = "dc3_Cargo") {
    const sourcePath = path.join(sourceDirectory, modelName + "_interior_LOD00.gltf");
    const model = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
    const sightBinary = alignHydraulics(model, sourceDirectory);
    const sperryBinary = require("./Build-SperryModel.cjs").build(model);
    fs.mkdirSync(targetDirectory, {recursive:true});
    fs.writeFileSync(path.join(targetDirectory, modelName + "_interior_LOD00.gltf"), JSON.stringify(model));
    fs.writeFileSync(path.join(targetDirectory, "DC3_Hyd_SightBall.bin"), sightBinary);
    fs.writeFileSync(path.join(targetDirectory, "LovisSperryControls.bin"), sperryBinary);
}

if (require.main === module) {
    assert.ok(process.argv[2], "Provide the installed Duckworks model.Cargo directory");
    build(path.resolve(process.argv[2]));
    console.log("Built LoVis Classic cargo cockpit from the installed Duckworks model.");
}
module.exports = {build, alignHydraulics};
