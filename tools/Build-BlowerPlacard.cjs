"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {encode} = require("./Build-SperryArtwork.cjs");

function artwork(template,pixels) {
    return encode(template,pixels,512,256);
}

function build(model,options={}) {
    const uri="LovisBlowerPlacard.bin";
    let buffer=model.buffers.findIndex(entry=>entry.uri===uri);
    if(buffer<0){buffer=model.buffers.length;model.buffers.push({uri,byteLength:0});}
    const chunks=[];let offset=0;
    function append(bytes,previous,stride,target) {
        const padding=(4-offset%4)%4;if(padding){chunks.push(Buffer.alloc(padding));offset+=padding;}
        const index=previous===undefined?model.bufferViews.length:previous;
        if(previous===undefined) model.bufferViews.push({});
        else assert.equal(model.bufferViews[index].buffer,buffer,"Unexpected blower buffer ownership");
        model.bufferViews[index]={buffer,byteOffset:offset,byteLength:bytes.length};
        if(stride) model.bufferViews[index].byteStride=stride;
        if(target) model.bufferViews[index].target=target;
        chunks.push(bytes);offset+=bytes.length;return index;
    }
    function material(name,entry) {
        const matches=model.materials.map((value,index)=>({value,index})).filter(item=>item.value.name===name);
        assert.ok(matches.length<=1,"Duplicate material: "+name);
        if(matches.length) return matches[0].index;
        model.materials.push({name,...entry});return model.materials.length-1;
    }
    function placardMaterial(name) {
        const filename="LOVIS_"+name+"_PLACARD_ALB.PNG.DDS";
        let image=model.images.findIndex(entry=>entry.uri.endsWith(filename));
        if(image<0){image=model.images.length;model.images.push({
            uri:"BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\"+filename,
            extras:"ASOBO_image_converted_meta"});}
        let texture=model.textures.findIndex(entry=>entry.extensions?.MSFT_texture_dds?.source===image);
        if(texture<0){texture=model.textures.length;model.textures.push({extensions:{MSFT_texture_dds:{source:image}}});}
        const label={BLOWER:"Blower",OXYGEN:"Oxygen",AUTOPILOT_INOP:"Autopilot_Inop",
            PUMP_SELECTOR_INOP:"Pump_Selector_Inop",DEICER_BOOT:"Deicer_Boot"}[name];
        assert.ok(label,"Unknown placard: "+name);
        return material("Lovis_"+label+"_Placard_Paint",{
            doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:texture},metallicFactor:0,roughnessFactor:0.85}});
    }
    const plate=placardMaterial("BLOWER"),oxygenPlate=placardMaterial("OXYGEN");
    const wire=material("Lovis_Blower_Safety_Wire",{
        doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[0.6,0.6,0.56,1],metallicFactor:0.5,roughnessFactor:0.65}});
    function mesh(name,vertices,indices,materialIndex) {
        let index=model.meshes.findIndex(entry=>entry.name===name);
        if(index<0){index=model.meshes.length;model.meshes.push({name,primitives:[{attributes:{},material:materialIndex,mode:4}]});}
        const primitive=model.meshes[index].primitives[0];
        assert.equal(primitive.material,materialIndex,"Unexpected blower material");
        const data=Buffer.alloc(vertices.length*36), elements=Buffer.alloc(indices.length*2);
        const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
        vertices.forEach((vertex,i)=>{
            const at=i*36;
            vertex.position.forEach((v,c)=>{data.writeFloatLE(v,at+c*4);min[c]=Math.min(min[c],v);max[c]=Math.max(max[c],v);});
            [127,0,0,-127].forEach((v,c)=>data.writeInt8(v,at+12+c));
            [0,0,-127,127].forEach((v,c)=>data.writeInt8(v,at+16+c));
            for(let c=0;c<2;c++) {
                const half=vertex.uv[c]===0?0:0x3c00;
                data.writeUInt16LE(half,at+20+c*2);data.writeUInt16LE(half,at+24+c*2);
            }
            for(let c=0;c<4;c++) data.writeUInt16LE(0x3c00,at+28+c*2);
        });
        for(let i=0;i<indices.length;i+=3) {
            elements.writeUInt16LE(indices[i],i*2);
            elements.writeUInt16LE(indices[i+2],(i+1)*2);
            elements.writeUInt16LE(indices[i+1],(i+2)*2);
        }
        function accessor(old,view,metadata) {
            const i=old===undefined?model.accessors.length:old;
            if(old===undefined) model.accessors.push({});
            model.accessors[i]={bufferView:view,...metadata};return i;
        }
        const old=primitive.attributes.POSITION;
        const view=append(data,old===undefined?undefined:model.accessors[old].bufferView,36,34962);
        for(const [name,byteOffset,type,componentType,bounds] of [
            ["POSITION",0,"VEC3",5126,{min,max}],["TANGENT",12,"VEC4",5120,{}],
            ["NORMAL",16,"VEC4",5120,{}],["TEXCOORD_0",20,"VEC2",5122,{}],
            ["TEXCOORD_1",24,"VEC2",5122,{}],["COLOR_0",28,"VEC4",5123,{}]
        ]) primitive.attributes[name]=accessor(primitive.attributes[name],view,
            {byteOffset,componentType,count:vertices.length,type,...bounds});
        const oldIndex=primitive.indices;
        const indexView=append(elements,oldIndex===undefined?undefined:model.accessors[oldIndex].bufferView,undefined,34963);
        primitive.indices=accessor(oldIndex,indexView,{componentType:5123,count:indices.length,type:"SCALAR"});
        primitive.extras={ASOBO_primitive:{PrimitiveCount:indices.length/3,VertexType:"VTX",VertexVersion:2}};
        return index;
    }
    function node(name,entry,parent,replace=false) {
        let index=model.nodes.findIndex(value=>value.name===name);
        if(index<0){index=model.nodes.length;model.nodes.push({name,...entry});parent.push(index);}
        else {
            assert.ok(parent.includes(index));
            if(replace) model.nodes[index]={name,...entry};
            else assert.deepEqual(model.nodes[index],{name,...entry},"Changed blower node: "+name);
        }
    }
    const warning=model.nodes.find(entry=>entry.name==="warnplatecopilot");
    assert.ok(warning && model.scenes[model.scene||0].nodes.includes(model.nodes.indexOf(warning)),
        "Missing panel warning reference");
    const face=mesh("Lovis_Blower_Placard",[
        {position:[-0.062,-0.030,0],uv:[0,1]},{position:[0.062,-0.030,0],uv:[1,1]},
        {position:[0.062,0.030,0],uv:[1,0]},{position:[-0.062,0.030,0],uv:[0,0]}
    ],[0,1,2,0,2,3],plate);
    node("Lovis_Blower_Placard",{mesh:face,translation:[0.152,warning.translation[1],warning.translation[2]],
        rotation:warning.rotation},model.scenes[model.scene||0].nodes);
    const oxygenFace=mesh("Lovis_Oxygen_Placard",[
        {position:[-0.030,-0.012,0],uv:[1,1]},{position:[0.030,-0.012,0],uv:[0,1]},
        {position:[0.030,0.012,0],uv:[0,0]},{position:[-0.030,0.012,0],uv:[1,0]}
    ],[0,1,2,0,2,3],oxygenPlate);
    const oxygenCord=mesh("Lovis_Oxygen_Tag_Cord",[
        {position:[0.0157,0.050,0],uv:[0,0]},{position:[0.0163,0.050,0],uv:[0,0]},
        {position:[0.0003,0.012,0],uv:[0,0]},{position:[-0.0003,0.012,0],uv:[0,0]}
    ],[0,1,2,0,2,3],wire);
    for(const [suffix,reference] of [["","OXYKNOB001"],["_Copilot","OXYKNOB004"]]) {
        const regulator=model.nodes.find(entry=>entry.name===reference);
        assert.ok(regulator,"Missing oxygen regulator: "+reference);
        const transform={
            translation:[regulator.translation[0]+0.016,regulator.translation[1]-0.050,regulator.translation[2]-0.025],
            rotation:regulator.rotation
        };
        node("Lovis_Oxygen"+suffix+"_Placard",{mesh:oxygenFace,...transform},model.scenes[model.scene||0].nodes,true);
        node("Lovis_Oxygen"+suffix+"_Cord",{mesh:oxygenCord,...transform},model.scenes[model.scene||0].nodes,true);
    }
    for(const [side,parentName,x,y,z,anchor] of [
        ["Left","leftSuperchargerLever",0.0002,0.148,0,0.010],
        ["Right","rightSuperchagerLever",0.0182,0.148,0,-0.010]
    ]) {
        const parent=model.nodes.find(entry=>entry.name===parentName);
        assert.ok(parent && parent.children,"Missing blower lever: "+parentName);
        const vertices=[],indices=[],segments=32,radius=0.004,thickness=0.0003;
        for(let i=0;i<=segments;i++) {
            const angle=i*2*Math.PI/segments;
            for(const dy of [-thickness,thickness])
                vertices.push({position:[x+Math.cos(angle)*radius,y+dy,z+Math.sin(angle)*radius],uv:[0,0]});
            if(i){const a=(i-1)*2,b=i*2;indices.push(a,a+1,b,a+1,b+1,b);}
        }
        for(const sideOffset of [-1,1]) {
            const start=vertices.length, a=x+sideOffset*radius, b=x+anchor+sideOffset*thickness;
            vertices.push(
                {position:[a-thickness,y,z],uv:[0,0]},
                {position:[a+thickness,y,z],uv:[0,0]},
                {position:[b-thickness,0.112,z+0.003],uv:[0,0]},
                {position:[b+thickness,0.112,z+0.003],uv:[0,0]}
            );
            indices.push(start,start+1,start+2,start+1,start+3,start+2);
        }
        const wireMesh=mesh("Lovis_Blower_"+side+"_Wire",vertices,indices,wire);
        node("Lovis_Blower_"+side+"_Wire",{mesh:wireMesh},parent.children);
    }
    {
        // The fuel crossfeed lever became the de-icer boot valve when electric boost pumps were fitted.
        // Placard mirrors the Retrofit autopilot INOP placard position about the pedestal centreline.
        const roots=model.scenes[model.scene||0].nodes;
        const lever=model.nodes.findIndex(entry=>entry.name==="PumpCrossfeed");
        assert.ok(lever>=0 && roots.includes(lever),"Missing boot valve lever");
        assert.ok(model.nodes[lever].translation.every((v,i)=>Math.abs(v-[-0.1443,-0.302,4.8214][i])<0.001),
            "Moved boot valve lever");
        const face=mesh("Lovis_Deicer_Boot_Placard",[
            {position:[-0.030,-0.013,0],uv:[0,1]},{position:[0.030,-0.013,0],uv:[1,1]},
            {position:[0.030,0.013,0],uv:[1,0]},{position:[-0.030,0.013,0],uv:[0,0]}
        ],[0,1,2,0,2,3],placardMaterial("DEICER_BOOT"));
        node("Lovis_Deicer_Boot_Placard",{mesh:face,translation:[-0.062,-0.288,4.8232],rotation:[0,-1,0,0]},roots,true);
    }
    if(options.retrofit) {
        // Retrofit has only the electronic autopilot; cover the inherited Sperry/hydraulic AP controls.
        const roots=model.scenes[model.scene||0].nodes;
        for(const [name,translation] of [
            ["AutoPilotMaster",[0.1477,-0.302,4.8214]],["sightglassplacard",[-0.2174,0.6967,3.9899]]
        ]) {
            const reference=model.nodes.findIndex(entry=>entry.name===name);
            assert.ok(reference>=0 && roots.includes(reference),"Missing Retrofit placard reference: "+name);
            assert.ok(model.nodes[reference].translation.every((v,i)=>Math.abs(v-translation[i])<0.001),
                "Moved Retrofit placard reference: "+name);
        }
        for(const [name,material,halfWidth,halfHeight,translation,rotation] of [
            ["Lovis_Autopilot_Inop_Placard","AUTOPILOT_INOP",0.030,0.013,[0.065,-0.288,4.8232],[0,-1,0,0]],
            ["Lovis_Pump_Selector_Inop_Placard","PUMP_SELECTOR_INOP",0.060,0.0345,[-0.2195,0.44925,3.92655],
                [0,Math.SQRT1_2,0,Math.SQRT1_2]]
        ]) {
            const face=mesh(name,[
                {position:[-halfWidth,-halfHeight,0],uv:[0,1]},{position:[halfWidth,-halfHeight,0],uv:[1,1]},
                {position:[halfWidth,halfHeight,0],uv:[1,0]},{position:[-halfWidth,halfHeight,0],uv:[0,0]}
            ],[0,1,2,0,2,3],placardMaterial(material));
            node(name,{mesh:face,translation,rotation},roots,true);
        }
    }
    model.buffers[buffer].byteLength=offset;
    return Buffer.concat(chunks);
}
module.exports={artwork,build};
