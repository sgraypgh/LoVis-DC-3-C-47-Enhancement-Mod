"use strict";
const assert = require("node:assert/strict");

const controls = [
    ["Lovis_Oxy1_AutoMix_Anim", "OXYTAP001", 2, 45],
    ["Lovis_Oxy2_AutoMix_Anim", "OXYTAP004", 2, 45],
    ["Lovis_Oxy1_Valve_Anim", "oxypipevalve", 2, 60],
    ["Lovis_Oxy2_Valve_Anim", "oxypipevalve002", 2, 60],
    ["Lovis_Oxy1_Emergency_Anim", "OXYKNOB001", 2, 90],
    ["Lovis_Oxy2_Emergency_Anim", "OXYKNOB004", 2, 90],
    // Former fuel crossfeed lever, repurposed as the de-icer boot valve; mirrors the Sperry lever's 110 degree throw.
    ["Lovis_Boot_Valve_Anim", "PumpCrossfeed", 2, -110]
];

function multiply(a, b) {
    return [
        a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
        a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
        a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
        a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
    ];
}

function build(model) {
    const uri = "LovisOxygenControls.bin";
    let buffer = model.buffers.findIndex(entry => entry.uri === uri);
    if (buffer < 0) {
        buffer = model.buffers.length;
        model.buffers.push({uri, byteLength:0});
    }
    const chunks = [];
    let offset = 0;
    for (const [name, nodeName, axis, degrees] of controls) {
        const nodes = model.nodes.map((node, index) => ({node, index})).filter(entry => entry.node.name === nodeName);
        assert.equal(nodes.length, 1, "Unique oxygen control required: " + nodeName);
        const {node, index} = nodes[0];
        const matches = model.animations.filter(entry => entry.name === name);
        assert.ok(matches.length <= 1, "Duplicate oxygen animation: " + name);
        let animation = matches[0];
        if (!animation) {
            const input = model.accessors.length, output = input + 1;
            model.accessors.push({}, {});
            animation = {name, channels:[{sampler:0, target:{node:index, path:"rotation"}}],
                samplers:[{input, output, interpolation:"LINEAR"}]};
            model.animations.push(animation);
        }
        assert.equal(animation.channels.length, 1);
        assert.equal(animation.samplers.length, 1);
        assert.equal(animation.channels[0].target.node, index);
        assert.equal(animation.channels[0].target.path, "rotation");
        assert.ok(!model.animations.some(entry => entry !== animation && entry.channels.some(channel =>
            channel.target.node === index && channel.target.path === "rotation")), "Competing oxygen animation: " + nodeName);
        const time = Buffer.alloc(8), rotation = Buffer.alloc(32);
        time.writeFloatLE(2, 4);
        for (let frame=0; frame<2; frame++) {
            const angle = frame * degrees * Math.PI / 360;
            const turn = [0,0,0,Math.cos(angle)];
            turn[axis] = Math.sin(angle);
            const value = multiply(node.rotation || [0,0,0,1], turn);
            const length = Math.hypot(...value);
            value.forEach((component, j) => rotation.writeFloatLE(component / length, frame*16+j*4));
        }
        for (const [accessorIndex, bytes, type, bounds] of [
            [animation.samplers[0].input,time,"SCALAR",{min:[0],max:[2]}],
            [animation.samplers[0].output,rotation,"VEC4",{}]
        ]) {
            const accessor = model.accessors[accessorIndex];
            let view = accessor.bufferView;
            if (view === undefined) view = model.bufferViews.length;
            else assert.equal(model.bufferViews[view].buffer, buffer, "Oxygen buffer-view ownership changed");
            model.bufferViews[view] = {buffer,byteOffset:offset,byteLength:bytes.length};
            model.accessors[accessorIndex] = {bufferView:view,componentType:5126,count:2,type,...bounds};
            chunks.push(bytes);
            offset += bytes.length;
        }
    }
    model.buffers[buffer].byteLength = offset;
    return Buffer.concat(chunks);
}

module.exports = {build, controls};
