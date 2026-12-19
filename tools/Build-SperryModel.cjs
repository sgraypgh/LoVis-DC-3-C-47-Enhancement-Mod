"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const definitions = [
    ["Lovis_Sperry_Rudder_Knob", "SPERRY_Switch_hdghold", 2, [0, 90, 180, 270, 360]],
    ["Lovis_Sperry_Aileron_Knob", "SPERRY_Switch_althold", 2, [-90, 0, 90]],
    ["Lovis_Sperry_Aileron_Followup", "Sperry_aileron_alignment_anim", 2, [-60, 0, 60]],
    ["Lovis_Sperry_Rudder_Speed", "SperrySpeedDialInop", 2, [150,100,50,0,-50,-100,-150]],
    ["Lovis_Sperry_Aileron_Speed", "SpeedDialB", 2, [150,100,50,0,-50,-100,-150]],
    ["Lovis_Sperry_Elevator_Speed", "SpeedDialC", 2, [150,100,50,0,-50,-100,-150]]
];
function half(value) {
    assert.ok(value >= 0 && value <= 1);
    if(value === 0) return 0;
    if(value < 2**-14) return Math.round(value*2**24);
    const exponent = Math.floor(Math.log2(value));
    return ((exponent+15)<<10) + Math.round((value/2**exponent-1)*1024);
}
function artwork(model) {
    const parent = model.nodes.find(node => node.name === "SPERRYshow");
    assert.ok(parent, "Missing Sperry assembly");
    function material(name, filename, original) {
        const matches = model.materials.map((entry,index) => ({entry,index})).filter(({entry}) => entry.name === name);
        assert.ok(matches.length <= 1, "Duplicate Sperry material: "+name);
        if(matches.length) return matches[0].index;
        const image = model.images.length, texture = model.textures.length;
        model.images.push({uri:"BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\"+filename+".DDS",
            extras:"ASOBO_image_converted_meta"});
        model.textures.push({extensions:{MSFT_texture_dds:{source:image}}});
        const entry = original ? JSON.parse(JSON.stringify(original)) :
            {pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:0.85}};
        entry.name = name;
        entry.pbrMetallicRoughness.baseColorTexture = {index:texture};
        model.materials.push(entry);
        return model.materials.length-1;
    }
    const original = model.materials.find(entry => entry.name === "Sperry");
    assert.ok(original, "Missing original Sperry material");
    const originalIndex = model.materials.indexOf(original);
    const paint = material("Lovis_Sperry_Paint","LOVIS_SPERRY_ALB.PNG",original);
    const dial = material("Lovis_Sperry_Valve_Paint","LOVIS_SPERRY_VALVE_ALB.PNG");
    let pointer = model.materials.findIndex(entry => entry.name === "Lovis_Sperry_Index_Paint");
    if(pointer < 0) {
        pointer = model.materials.length;
        model.materials.push({name:"Lovis_Sperry_Index_Paint",
            pbrMetallicRoughness:{baseColorFactor:[0.8,0.75,0.6,1],metallicFactor:0,roughnessFactor:0.8}});
    }
    function repaint(index) {
        const node = model.nodes[index];
        if(node.mesh !== undefined) for(const primitive of model.meshes[node.mesh].primitives)
            if(primitive.material === originalIndex) primitive.material = paint;
        for(const child of node.children || []) repaint(child);
    }
    repaint(model.nodes.indexOf(parent));
    return {parent,paint,dial,pointer};
}
function geometry(model, append) {
    const {parent,paint,dial,pointer} = artwork(model);
    function mesh(name, vertices, indices, material) {
        let index = model.meshes.findIndex(entry => entry.name === name);
        if(index < 0) {
            index = model.meshes.length;
            model.meshes.push({name,primitives:[{attributes:{},material,mode:4}]});
        }
        const primitive = model.meshes[index].primitives[0];
        assert.equal(model.meshes[index].primitives.length,1,"Changed Sperry mesh primitives");
        const bytes = Buffer.alloc(vertices.length*36), elements = Buffer.alloc(indices.length*2);
        const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
        vertices.forEach(({position,normal,uv,tangent},i) => {
            const offset = i*36;
            position.forEach((value,c) => {
                bytes.writeFloatLE(value,offset+c*4);
                min[c] = Math.min(min[c],value); max[c] = Math.max(max[c],value);
            });
            (tangent || [1,0,0,-1]).forEach((value,c) => bytes.writeInt8(Math.round(value*127),offset+12+c));
            [...normal,1].forEach((value,c) => bytes.writeInt8(Math.round(value*127),offset+16+c));
            for(let c = 0; c < 2; ++c) {
                bytes.writeUInt16LE(half(uv[c]),offset+20+c*2);
                bytes.writeUInt16LE(half(uv[c]),offset+24+c*2);
            }
            for(let c = 0; c < 4; ++c) bytes.writeUInt16LE(0x3c00,offset+28+c*2);
        });
        // Optimized MSFS meshes use clockwise faces, unlike standard glTF.
        for(let i = 0; i < indices.length; i += 3) {
            elements.writeUInt16LE(indices[i],i*2);
            elements.writeUInt16LE(indices[i+2],(i+1)*2);
            elements.writeUInt16LE(indices[i+1],(i+2)*2);
        }
        function accessor(previous, view, metadata) {
            const index = previous === undefined ? model.accessors.length : previous;
            if(previous === undefined) model.accessors.push({});
            model.accessors[index] = {bufferView:view,...metadata};
            return index;
        }
        const oldPosition = primitive.attributes.POSITION;
        const view = append(bytes, oldPosition === undefined ? undefined : model.accessors[oldPosition].bufferView,36,34962);
        for(const [name,offset,type,componentType,bounds] of [
            ["POSITION",0,"VEC3",5126,{min,max}],["TANGENT",12,"VEC4",5120,{}],
            ["NORMAL",16,"VEC4",5120,{}],["TEXCOORD_0",20,"VEC2",5122,{}],
            ["TEXCOORD_1",24,"VEC2",5122,{}],["COLOR_0",28,"VEC4",5123,{}]
        ]) primitive.attributes[name] = accessor(primitive.attributes[name],view,
            {byteOffset:offset,componentType,count:vertices.length,type,...bounds});
        const oldIndex = primitive.indices;
        const indexView = append(elements,oldIndex === undefined ? undefined : model.accessors[oldIndex].bufferView,undefined,34963);
        primitive.indices = accessor(oldIndex,indexView,{componentType:5123,count:indices.length,type:"SCALAR"});
        primitive.extras = {ASOBO_primitive:{PrimitiveCount:indices.length/3,VertexType:"VTX",VertexVersion:2}};
        assert.equal(primitive.material,material,"Changed Sperry mesh material");
        return index;
    }
    function node(name, entry) {
        const matches = model.nodes.filter(candidate => candidate.name === name);
        assert.ok(matches.length <= 1,"Duplicate Sperry node: "+name);
        if(matches.length) {
            assert.ok(parent.children.includes(model.nodes.indexOf(matches[0])),"Changed Sperry parent");
            assert.deepEqual(matches[0],{name,...entry},"Changed generated Sperry node");
        } else {
            parent.children.push(model.nodes.length);
            model.nodes.push({name,...entry});
        }
    }
    const vertices = [], indices = [], segments = 96, radius = 0.039;
    function vertex(position, normal, uv, tangent) {
        vertices.push({position,normal,uv,tangent}); return vertices.length-1;
    }
    const center = vertex([0,0,0.002],[0,0,-1],[0.5,0.5]);
    for(let i = 0; i <= segments; ++i) {
        const angle = i/segments*Math.PI*2, r = radius-(i%2)*0.001;
        vertex([Math.sin(angle)*r,Math.cos(angle)*r,0.002],[0,0,-1],
            [(1+Math.sin(angle)*r/radius)/2,(1-Math.cos(angle)*r/radius)/2]);
        if(i > 0) indices.push(center,i,i+1);
    }
    for(let i = 0; i < segments; ++i) {
        const a = vertices[i+1].position, b = vertices[i+2].position;
        const length = Math.hypot(a[1]-b[1],b[0]-a[0]), normal = [(a[1]-b[1])/length,(b[0]-a[0])/length,0];
        const first = vertices.length;
        const tangent = [-normal[1],normal[0],0,-1];
        vertex(a,normal,[0.5,0.5],tangent); vertex([a[0],a[1],0.010],normal,[0.5,0.5],tangent);
        vertex([b[0],b[1],0.010],normal,[0.5,0.5],tangent); vertex(b,normal,[0.5,0.5],tangent);
        indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const bottom = vertex([0,0,0.010],[0,0,1],[0.5,0.5]);
    for(let i = 0; i <= segments; ++i) {
        const [x,y] = vertices[i+1].position;
        vertex([x,y,0.010],[0,0,1],[0.5,0.5]);
        if(i > 0) indices.push(bottom,bottom+i+1,bottom+i);
    }
    const valveMesh = mesh("Lovis_Sperry_Integrated_Valve",vertices,indices,dial);
    const pointerMesh = mesh("Lovis_Sperry_Fixed_Index",[
        {position:[-0.002,0,0.001],normal:[0,0,-1],uv:[0.5,0.5]},
        {position:[0.002,0,0.001],normal:[0,0,-1],uv:[0.5,0.5]},
        {position:[0,0.007,0.001],normal:[0,0,-1],uv:[0.5,0.5]}
    ],[0,2,1],pointer);
    for(const [axis,name] of [["Rudder","SperrySpeedDialInop"],["Aileron","SpeedDialB"],["Elevator","SpeedDialC"]]) {
        const target = model.nodes.find(entry => entry.name === name);
        assert.ok(target && parent.children.includes(model.nodes.indexOf(target)),"Missing integrated valve: "+name);
        if(target.mesh !== valveMesh) {
            assert.ok(["SperrySpeedDialInop","SpeedDialB","SpeedDialC"].includes(model.meshes[target.mesh].name),
                "Changed integrated valve mesh");
            target.mesh = valveMesh; target.rotation = [0,0,0,1];
        }
        node("Lovis_Sperry_"+axis+"_Speed_Index",{mesh:pointerMesh,
            translation:[target.translation[0],target.translation[1]+0.031,target.translation[2]]});
    }
    const blankVertices = [{position:[0,-0.0031,0],normal:[0,1,0],uv:[169.46/2048,778.59/2048]}], blankIndices = [];
    for(let i = 0; i <= 48; ++i) {
        const angle = i/48*Math.PI*2, x = Math.cos(angle), z = Math.sin(angle);
        blankVertices.push({position:[x*0.008,-0.0031,z*0.008],normal:[0,1,0],
            uv:[(169.46+x*11.4)/2048,(778.59+z*11.4)/2048]});
        if(i > 0) blankIndices.push(0,i+1,i);
    }
    const blankMesh = mesh("Lovis_Sperry_Master_Blank",blankVertices,blankIndices,paint);
    node("Lovis_Sperry_Master_Blank",{mesh:blankMesh,translation:[-0.0487871319,0.0035,0.05753088]});
}
function multiply(a, b) {
    return [
        a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
        a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
        a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
        a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
    ];
}
function build(model) {
    const uri = "LovisSperryControls.bin";
    let buffer = model.buffers.findIndex(entry => entry.uri === uri);
    if (buffer < 0) {
        buffer = model.buffers.length;
        model.buffers.push({uri, byteLength:0});
    }
    const chunks = [];
    let offset = 0;
    function append(bytes, previous, stride, target) {
        const padding = (4-offset%4)%4;
        if(padding) {chunks.push(Buffer.alloc(padding)); offset += padding;}
        const view = previous === undefined ? model.bufferViews.length : previous;
        if(previous !== undefined)
            assert.equal(model.bufferViews[view].buffer,buffer,"Sperry buffer-view ownership changed");
        model.bufferViews[view] = {buffer,byteOffset:offset,byteLength:bytes.length};
        if(stride !== undefined) model.bufferViews[view].byteStride = stride;
        if(target !== undefined) model.bufferViews[view].target = target;
        chunks.push(bytes); offset += bytes.length;
        return view;
    }
    geometry(model,append);
    for (const [name, nodeName, axis, angles] of definitions) {
        const targets = model.nodes.map((node, index) => ({node, index}))
            .filter(entry => entry.node.name === nodeName);
        assert.equal(targets.length, 1, "Unique Sperry node required: " + nodeName);
        const {node, index} = targets[0];
        const matches = model.animations.filter(entry => entry.name === name);
        assert.ok(matches.length <= 1, "Duplicate Sperry animation: " + name);
        let animation = matches[0];
        if (!animation) {
            const input = model.accessors.length, output = input + 1;
            model.accessors.push({}, {});
            animation = {name, channels:[{sampler:0, target:{node:index, path:"rotation"}}],
                samplers:[{input, output, interpolation:"LINEAR"}]};
            model.animations.push(animation);
        }
        assert.ok(!model.animations.some(entry => entry !== animation && entry.channels.some(channel =>
            channel.target.node === index && channel.target.path === "rotation")),
        "Competing rotation animation: " + nodeName);
        assert.equal(animation.channels.length, 1, "Unexpected Sperry animation channels");
        assert.equal(animation.samplers.length, 1, "Unexpected Sperry animation samplers");
        assert.equal(animation.channels[0].sampler, 0, "Sperry channel sampler changed");
        assert.equal(animation.channels[0].target.path, "rotation", "Sperry animation path changed");
        const sampler = animation.samplers[0];
        assert.equal(animation.channels[0].target.node, index, "Sperry animation target changed");
        const time = Buffer.alloc(angles.length * 4), rotation = Buffer.alloc(angles.length * 16);
        for (let i = 0; i < angles.length; ++i) {
            time.writeFloatLE(i / (angles.length - 1) * 2, i * 4);
            const half = angles[i] * Math.PI / 360;
            const turn = [0, 0, 0, Math.cos(half)];
            turn[axis] = Math.sin(half);
            const value = multiply(node.rotation || [0,0,0,1], turn);
            const length = Math.hypot(...value);
            value.forEach((component, j) => rotation.writeFloatLE(component / length, i * 16 + j * 4));
        }
        for (const [accessor, bytes, type, bounds] of [
            [sampler.input, time, "SCALAR", {min:[0], max:[2]}],
            [sampler.output, rotation, "VEC4", {}]
        ]) {
            const previous = model.accessors[accessor].bufferView;
            const view = append(bytes,previous);
            model.accessors[accessor] = {bufferView:view, componentType:5126, count:angles.length, type, ...bounds};
        }
    }
    model.buffers[buffer].byteLength = offset;
    return Buffer.concat(chunks);
}
if (require.main === module) {
    const directory = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3", "model.PaxLeftDoor");
    const filename = path.join(directory, "dc3PAXL_interior_LOD00.gltf");
    const model = JSON.parse(fs.readFileSync(filename, "utf8"));
    const binary = build(model);
    fs.writeFileSync(path.join(directory, "LovisSperryControls.bin"), binary);
    fs.writeFileSync(filename, JSON.stringify(model));
    console.log("Built Classic Sperry integrated speed valves, indices, panel blank and control animations.");
}
module.exports = {build};
