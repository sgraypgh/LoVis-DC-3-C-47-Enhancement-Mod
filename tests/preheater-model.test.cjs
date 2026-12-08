"use strict";
const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {build,attach,detach,integrate,integrateBehaviors,visibility,exhaustCode,
    restraintVisibility,controlLockCode}=require("../tools/Build-PreheaterModel.cjs");
const {buildWave,buildCockpitWave,integrateSound}=require("../tools/Build-PreheaterSound.cjs");
const aircraft=path.join(__dirname,"..","SimObjects","Airplanes","lovis-dc3");
function fixture() {
    return build(fs.readFileSync(path.join(aircraft,"engines.cfg"),"utf8"),fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8"));
}
test("oxygen and boot valve control animation builder is bounded, targets only listed controls and is idempotent",()=>{
    const oxygen=require("../tools/Build-OxygenAnimations.cjs");
    const model=JSON.parse(fs.readFileSync(path.join(aircraft,"model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    detach(model);
    const binary=oxygen.build(model), once=structuredClone(model);
    assert.deepEqual(oxygen.build(model),binary);
    assert.deepEqual(model,once);
    const buffer=model.buffers.findIndex(entry=>entry.uri==="LovisOxygenControls.bin");
    assert.equal(binary.length,model.buffers[buffer].byteLength);
    for(const [name,nodeName] of oxygen.controls){
        const animation=model.animations.find(entry=>entry.name===name);
        assert.equal(model.nodes[animation.channels[0].target.node].name,nodeName);
        const accessors=animation.samplers[0];
        for(const index of [accessors.input,accessors.output]){
            const view=model.bufferViews[model.accessors[index].bufferView];
            assert.equal(view.buffer,buffer);
            assert.ok(view.byteOffset+view.byteLength<=binary.length);
        }
    }
});
test("native heat lenses gain lit counterparts without moving geometry or breaking preheater ownership",()=>{
    const {build: heatLights}=require("../tools/Build-CabinHeat.cjs");
    const model=JSON.parse(fs.readFileSync(path.join(aircraft,"model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    detach(model);
    const original=structuredClone(model);
    heatLights(model);
    for(const side of ["left","right"]){
        const off=model.nodes.find(node=>node.name===side+"heatwarnOFF");
        const on=model.nodes.find(node=>node.name===side+"heatwarnON");
        assert.deepEqual(on.translation,[off.translation[0],off.translation[1],off.translation[2]-0.0005]);
        assert.deepEqual(on.rotation,off.rotation);
        const offGeometry=model.meshes[off.mesh].primitives;
        const onGeometry=model.meshes[on.mesh].primitives;
        assert.equal(onGeometry.length,offGeometry.length);
        for(const [index,primitive] of onGeometry.entries()){
            assert.equal(model.materials[primitive.material].name,"WarningLightsON");
            assert.deepEqual(primitive.attributes,offGeometry[index].attributes);
            assert.equal(primitive.indices,offGeometry[index].indices);
        }
    }
    for(const field of ["buffers","bufferViews","accessors","materials","animations"])
        assert.deepEqual(model[field],original[field]);
    const once=structuredClone(model);
    heatLights(model);
    assert.deepEqual(model,once);
    integrate(model,fixture().model);
    detach(model);
    heatLights(model);
    assert.deepEqual(model,once);
});
test("all Retrofit models ship oxygen animations and heat lamp geometry",()=>{
    const oxygen=require("../tools/Build-OxygenAnimations.cjs");
    for(const [directory,name] of [["PaxLeftDoorMOD","dc3PAXL"],["cargoMOD","dc3_Cargo"],["PaxCargoMOD","dc3_PaxCargo"]]){
        const location=path.join(aircraft,"model."+directory);
        const model=JSON.parse(fs.readFileSync(path.join(location,name+"_interior_LOD00.gltf"),"utf8"));
        detach(model);
        for(const [animation,node] of oxygen.controls){
            const bound=model.animations.filter(entry=>entry.name===animation);
            assert.equal(bound.length,1,directory+": "+animation);
            assert.equal(model.nodes[bound[0].channels[0].target.node].name,node);
        }
        assert.deepEqual(oxygen.build(model),fs.readFileSync(path.join(location,"LovisOxygenControls.bin")));
        for(const side of ["left","right"])
            assert.equal(model.nodes.filter(node=>node.name===side+"heatwarnON").length,1,directory+": "+side);
    }
});

test("preheater generates valid bounded geometry and keeps covers behind both propellers",()=>{
    const result=fixture();
    assert.equal(result.binary.length,result.model.buffers[0].byteLength);
    for(const mesh of result.model.meshes){
        const primitive=mesh.primitives[0];
        const normal=result.model.accessors[primitive.attributes.NORMAL];
        assert.equal(normal.componentType,5120);
        assert.equal(normal.type,"VEC4");
        assert.equal(result.model.bufferViews[normal.bufferView].byteStride,36);
        assert.equal(primitive.extras.ASOBO_primitive.VertexType,"VTX");
    }
    for (const view of result.model.bufferViews) {
        assert.equal(view.byteOffset%4,0);
        assert.ok(view.byteOffset+view.byteLength<=result.binary.length);
    }
    for (const [index,engine] of result.engines.entries()) {
        const cover=result.metadata.find(entry=>entry.name==="Cover_"+index);
        assert.ok(cover.max[2]<=engine[2]-0.30, "Cover intrudes into propeller plane");
        const left=result.metadata.find(entry=>entry.name==="Cover_front_left_"+index);
        const right=result.metadata.find(entry=>entry.name==="Cover_front_right_"+index);
        assert.ok(left.max[0]<engine[0] && right.min[0]>engine[0],"Removable halves have no separation at the hub");
        for(const front of [left,right]){
            assert.ok(front.max[2]<=engine[2]-0.55,"Front panel has not moved aft of the cowling nose");
            assert.ok((front.min[1]+front.max[1])/2>engine[1]+0.30,"Front opening remains below the visual hub");
        }
        assert.ok(cover.min[0]<engine[0] && cover.max[0]>engine[0]);
        const flight=fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8");
        const datum=Number(/reference_datum_position\s*=\s*([-\d.]+)/i.exec(flight)[1]);
        const wing=Number(/wing_pos_apex_lon\s*=\s*([-\d.]+)/i.exec(flight)[1]);
        assert.ok(cover.min[2]<(datum+wing)*0.3048-1.30,"Blanket stops short of the aft wing overlap");
        assert.ok(cover.max[2]-cover.min[2]>2,"Blanket extension was lost");
        const pitch=Number(/static_pitch\s*=\s*([-\d.]+)/i.exec(flight)[1])*Math.PI/180;
        const heater=result.metadata.find(entry=>entry.name==="Heater_"+index);
        assert.ok(Math.abs((heater.min[2]+heater.max[2])/2-(engine[2]-0.25+0.48*Math.sin(pitch)))<1e-5,
            "Cover adjustment moved the ground heater");
        assert.ok(result.metadata.some(entry=>entry.name==="Heater_"+index && entry.triangles>0));
    }
    assert.ok(result.metadata.reduce((sum,entry)=>sum+entry.triangles,0)<25000);
    assert.deepEqual(fixture().binary,result.binary);
});
test("aft blanket collar tapers inward instead of standing away from the nacelle",()=>{
    const {model,binary,engines}=fixture();
    for(const [index,engine] of engines.entries()){
        const mesh=model.meshes.find(entry=>entry.name==="Cover_"+index);
        const accessor=model.accessors[mesh.primitives[0].attributes.POSITION];
        const view=model.bufferViews[accessor.bufferView];
        const radiusAt=(vertex,centerY)=>{
            const offset=view.byteOffset+accessor.byteOffset+vertex*view.byteStride;
            return Math.hypot(binary.readFloatLE(offset)-engine[0],binary.readFloatLE(offset+4)-centerY);
        };
        const rear=Array.from({length:64},(_,j)=>radiusAt(j*4,engine[1]+0.44));
        const front=Array.from({length:64},(_,j)=>radiusAt(accessor.count-64*4+j*4+2,engine[1]+0.40));
        assert.ok(Math.max(...rear)<Math.min(...front)*0.94,"Rear collar remains oversized");
    }
});
test("exterior attachment preserves existing model references and is idempotent",()=>{
    const original="[model.options]\nwithExterior_showInterior_hideFirstLod=true\n[models]\nnormal=Original.xml\ninterior=Cockpit.xml\n\n[model.4]\nmodel=Existing.xml\nparent=interior\n";
    const attached=attach(original);
    assert.match(attached,/normal=Original.xml\ninterior=Cockpit.xml/);
    assert.match(attached,/\[model\.4\]\nmodel=Existing.xml\nparent=interior/);
    assert.match(attached,/withExterior_showInterior_hideFirstLod=false/);
    assert.doesNotMatch(attached,/LovisPreheater\.xml/);
    assert.equal(attach(attached),attached);
});
test("both hoses retain continuous cross sections through the ground-to-cowling bend",()=>{
    const {model,binary}=fixture(), segments=12;
    for(const name of ["Hose_0","Hose_1"]){
        const mesh=model.meshes.find(entry=>entry.name===name);
        const accessor=model.accessors[mesh.primitives[0].attributes.POSITION];
        const view=model.bufferViews[accessor.bufferView];
        const position=index=>[0,1,2].map(axis=>binary.readFloatLE(view.byteOffset+accessor.byteOffset+index*view.byteStride+axis*4));
        for(let first=0;first<accessor.count;first+=segments*4){
            const centers=[0,3].map(corner=>[0,1,2].map(axis=>
                Array.from({length:segments},(_,j)=>position(first+j*4+corner)[axis]).reduce((sum,value)=>sum+value,0)/segments));
            const radial=[0,3].map((corner,i)=>position(first+corner).map((value,axis)=>value-centers[i][axis]));
            const cosine=radial[0].reduce((sum,value,axis)=>sum+value*radial[1][axis],0)/
                (Math.hypot(...radial[0])*Math.hypot(...radial[1]));
            assert.ok(cosine>0.5,`${name}: abruptly twisted cross section at vertex ${first}`);
        }
    }
});
test("direct integration preserves existing geometry and remaps shared buffer references without duplication",()=>{
    const original={asset:{extensions:{ASOBO_asset_optimized:{BoundingBoxMin:"-1 -1 -1",BoundingBoxMax:"1 1 1"}}},
        scenes:[{nodes:[0]}],nodes:[{name:"Original"}],meshes:[],materials:[],
        buffers:[],bufferViews:[],accessors:[]};
    const equipment=fixture().model;
    const model=integrate(structuredClone(original),equipment);
    assert.deepEqual(model.nodes[0],original.nodes[0]);
    assert.deepEqual(model.scenes[0].nodes,[0,1]);
    assert.equal(model.nodes[1].name,"Lovis_Ground_Equipment");
    const heaterGroup=model.nodes.find(node=>node.name==="Lovis_Preheater_Equipment");
    const restraintGroup=model.nodes.find(node=>node.name==="Lovis_Restraint_Equipment");
    assert.deepEqual(model.nodes[1].children,[model.nodes.indexOf(heaterGroup),model.nodes.indexOf(restraintGroup)]);
    for(const name of ["Lovis_Preheater_Exhaust_0","Lovis_Preheater_Exhaust_1"]){
        const node=model.nodes.find(entry=>entry.name===name);
        assert.ok(heaterGroup.children.includes(model.nodes.indexOf(node)),"Exhaust helper detached from equipment");
        assert.ok(node.translation.every(Number.isFinite));
    }
    assert.equal(model.buffers[0].uri,"..\\model.Preheater\\LovisPreheater.bin");
    const bounds=model.asset.extensions.ASOBO_asset_optimized;
    assert.ok(Number(bounds.BoundingBoxMin.split(" ")[1])<-3);
    assert.ok(Number(bounds.BoundingBoxMax.split(" ")[0])>4);
    const first=structuredClone(model);
    integrate(model,equipment);
    assert.deepEqual(model,first);
});
test("exhaust behaviors preserve aircraft components and rebuild without duplicate emitters",()=>{
    const original='<ModelInfo><Behaviors><Component ID="Original"><UseTemplate Name="Original"/></Component></Behaviors></ModelInfo>';
    const {components,model}=fixture();
    const integrated=integrateBehaviors(original,components);
    assert.ok(integrated.includes('<Component ID="Original"><UseTemplate Name="Original"/></Component>'));
    assert.equal(integrateBehaviors(integrated,components),integrated);
    assert.equal((integrated.match(/ModelBehaviorFile="Asobo\\Generic\\FX\.xml"/g)||[]).length,1,
        "Smoke template is not explicitly loaded");
    for(const component of components.slice(1).filter(component=>/Node="/.test(component))){
        const name=/Node="([^"]+)"/.exec(component)[1];
        assert.ok(model.nodes.some(node=>node.name===name),"Effect references a missing chimney helper");
    }
});
test("equipment visibility uses existing connection and ground safeguards without writes",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const program=parse(visibility.replace(/&lt;/g,"<"));
    const exhaust=parse(exhaustCode);
    const values={
        "L:Lovis_Preheat_Connected":1, "L:Lovis_Persistence_Ready":2,
        "A:SIM ON GROUND":1, "A:BRAKE PARKING INDICATOR":1, "A:GROUND VELOCITY":0,
        "A:GENERAL ENG RPM:1":0, "A:GENERAL ENG RPM:2":0,
        "A:GENERAL ENG COMBUSTION:1":0, "A:GENERAL ENG COMBUSTION:2":0,
        "A:GENERAL ENG STARTER:1":0, "A:GENERAL ENG STARTER:2":0,
        "A:GENERAL ENG STARTER ACTIVE:1":0, "A:GENERAL ENG STARTER ACTIVE:2":0
    };
    assert.deepEqual(new Machine(values).execute(program).stack,[1]);
    for(const time of [0,0.59,0.6,2.9,3.01,5,8,30]){
        const machine=new Machine({...values,"E:ABSOLUTE TIME":time}).execute(exhaust);
        assert.deepEqual(machine.stack,[1],"Connected exhaust must remain active without timed gaps");
        assert.deepEqual(machine.writes,[]);
    }
    for (const [name,value] of [
        ["L:Lovis_Preheat_Connected",0],["L:Lovis_Persistence_Ready",-2],
        ["A:SIM ON GROUND",0],["A:BRAKE PARKING INDICATOR",0],["A:GROUND VELOCITY",0.5],
        ["A:GENERAL ENG RPM:1",1],["A:GENERAL ENG RPM:2",1],
        ["A:GENERAL ENG COMBUSTION:1",1],["A:GENERAL ENG COMBUSTION:2",1],
        ["A:GENERAL ENG STARTER:1",1],["A:GENERAL ENG STARTER ACTIVE:2",1]
    ]){
        assert.deepEqual(new Machine({...values,[name]:value}).execute(program).stack,[0],name);
        assert.deepEqual(new Machine({...values,[name]:value,"E:ABSOLUTE TIME":0.1}).execute(exhaust).stack,[0],
            "Unsafe heater exhaust: "+name);
    }
    assert.doesNotMatch(visibility,/>[LAK]:/);
});
test("original heater loops are audible, unclipped and continuous across the loop boundary",()=>{
    const loops=[0,1].map(buildWave);
    assert.notDeepEqual(loops[0],loops[1],"Both heaters use an identical synchronized loop");
    for(const wav of loops){
        assert.equal(wav.toString("ascii",0,4),"RIFF");
        assert.equal(wav.readUInt32LE(4),wav.length-8);
        assert.equal(wav.readUInt16LE(20),1);
        assert.equal(wav.readUInt16LE(22),1);
        assert.equal(wav.readUInt16LE(34),16);
        const count=wav.readUInt32LE(40)/2;
        assert.equal(count/wav.readUInt32LE(24),8);
        let energy=0, peak=0, step=0, previous=wav.readInt16LE(44);
        for(let i=0;i<count;i++){
            const value=wav.readInt16LE(44+i*2);
            peak=Math.max(peak,Math.abs(value));energy+=(value/32768)**2;
            step=Math.max(step,Math.abs(value-previous));previous=value;
        }
        assert.ok(peak<32767 && peak>16384,"Silent or clipped heater loop");
        assert.ok(Math.sqrt(energy/count)>0.1,"Heater loop too quiet");
        assert.ok(Math.abs(previous-wav.readInt16LE(44))<=step,"Discontinuity at loop wrap");
    }
    assert.deepEqual(buildWave(0),loops[0],"Sound generation is not reproducible");
});
test("cockpit heater WAVs retain loop timing with one-fifth PCM amplitude",()=>{
    for(const index of [0,1]){
        const exterior=buildWave(index), interior=buildCockpitWave(index);
        assert.equal(interior.length,exterior.length);
        assert.deepEqual(interior.subarray(0,44),exterior.subarray(0,44));
        let outsideEnergy=0, insideEnergy=0;
        for(let offset=44;offset<exterior.length;offset+=2){
            const outside=exterior.readInt16LE(offset), inside=interior.readInt16LE(offset);
            assert.ok(Math.abs(inside-outside*0.2)<=0.5,"Interior PCM attenuation changed");
            outsideEnergy+=outside**2;insideEnergy+=inside**2;
        }
        assert.ok(Math.abs(Math.sqrt(insideEnergy/outsideEnergy)-0.2)<0.0001,
            "Interior RMS amplitude is not one-fifth of exterior");
    }
});
test("heater sound uses ground-level sources and lower cockpit volume",()=>{
    const original='<SoundInfo><WwisePackages><MainPackage Name="Existing"/></WwisePackages>'+
        '<EngineSoundPresets><Sound WwiseEvent="Combustion" WwiseData="true"/></EngineSoundPresets>'+
        '<SimVarSounds><Sound WwiseEvent="Existing" WwiseData="true"/></SimVarSounds></SoundInfo>';
    const {soundPositions,model,binary}=fixture();
    const xml=integrateSound(original,soundPositions);
    assert.equal(integrateSound(xml,soundPositions),xml);
    assert.ok(xml.includes('<EngineSoundPresets><Sound WwiseEvent="Combustion" WwiseData="true"/></EngineSoundPresets>'));
    assert.ok(xml.includes('<WwisePackages><MainPackage Name="Existing"/></WwisePackages>'));
    const sounds=[...xml.matchAll(/<Sound WwiseData="false"[\s\S]*?<\/Sound>/g)].map(match=>match[0]);
    assert.equal(sounds.length,4);
    assert.equal(sounds.filter(sound=>sound.includes('ViewPoint="Outside"')).length,2);
    assert.equal(sounds.filter(sound=>sound.includes('ViewPoint="Inside"')).length,2);
    assert.equal(new Set(sounds.map(sound=>/WwiseEvent="([^"]+)"/.exec(sound)[1])).size,4);
    const flight=fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8");
    const pitch=Number(/static_pitch\s*=\s*([-\d.]+)/i.exec(flight)[1])*Math.PI/180;
    const datum=Number(/reference_datum_position\s*=\s*([-\d.]+)/i.exec(flight)[1]);
    const contact=/^point\.1\s*=\s*1,\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)/mi.exec(flight);
    const contactY=Number(contact[3])*0.3048, contactZ=(datum+Number(contact[1]))*0.3048;
    for(const sound of sounds){
        const index=Number(/FileName="LovisPreheaterEngine(?:Inside)?_([01])"/.exec(sound)[1]);
        const viewpoint=/ViewPoint="([^"]+)"/.exec(sound)[1];
        assert.ok(sound.includes('FileName="LovisPreheaterEngine'+(viewpoint==="Inside"?"Inside":"")+'_'+index+'"'),
            "Interior source shares the full-volume exterior WAV");
        assert.doesNotMatch(sound,/NodeName=/,"Exterior audio still depends on a cockpit helper");
        const position=["X","Y","Z"].map(axis=>Number(new RegExp('Position'+axis+'="([^"]+)"').exec(sound)[1]));
        assert.deepEqual(position,soundPositions[index]);
        const heater=model.meshes.find(entry=>entry.name==="Heater_"+index);
        const accessor=model.accessors[heater.primitives[0].attributes.POSITION];
        const view=model.bufferViews[accessor.bufferView];
        // The first box is the heater body; overall bounds also include the fuel tank.
        const center=[0,1,2].map(axis=>Array.from({length:24},(_,vertex)=>
            binary.readFloatLE(view.byteOffset+accessor.byteOffset+vertex*view.byteStride+axis*4))
            .reduce((sum,value)=>sum+value,0)/24);
        assert.ok(Math.abs(position[0]-center[0])<1e-5);
        const groundHeight=(position[1]-contactY)*Math.cos(pitch)+(position[2]-contactZ)*Math.sin(pitch);
        assert.ok(Math.abs(groundHeight)<1e-5,"Sound origin is not at modeled ground level");
        assert.ok(Math.abs((position[2]-center[2])*Math.cos(pitch)-(position[1]-center[1])*Math.sin(pitch))<1e-5,
            "Sound origin is not directly beneath the visible heater");
        assert.ok(viewpoint==="Outside" || viewpoint==="Inside","Unattenuated all-view source remains");
        const volume=Number(/<Point SimValue="1" Output="([^"]+)"/.exec(sound)[1]);
        assert.equal(volume,viewpoint==="Outside"?75:12,"Viewpoint-specific sound level changed");
        const cameraGuard=/<Requires SimVar="CAMERA STATE" Units="ENUM"><Range ([^>]+)\/><\/Requires>/.exec(sound);
        assert.ok(cameraGuard,"Heater source relies only on viewpoint filtering");
        const lower=Number(/LowerBound="([^"]+)"/.exec(cameraGuard[1])[1]);
        const upper=/UpperBound="([^"]+)"/.exec(cameraGuard[1]);
        for(const camera of [2,3,4,5]){
            const eligible=camera>=lower && (!upper || camera<=Number(upper[1]));
            assert.equal(eligible,viewpoint==="Inside"?camera===2:camera!==2,
                `Wrong ${viewpoint} source eligibility for camera state ${camera}`);
        }
        assert.ok(sound.includes('WwiseEvent="custom_ground_sound_0'+(index+(viewpoint==="Outside"?1:3))+'"'),
            "Exterior event slots were changed");
        const distance=Number(/FullScaleDistance="([^"]+)"/.exec(sound)[1]);
        assert.equal(distance,viewpoint==="Outside"?6:2.5,"Exterior distance tuning changed the interior falloff");
        assert.match(sound,/MuteOnVPChange="false"/);
        assert.match(sound,/LocalVar="Lovis_Preheat_Connected"/);
        assert.match(sound,/Continuous="true"/);
        assert.match(sound,/Requires LocalVar="Lovis_Persistence_Ready"/);
        assert.match(sound,/Requires SimVar="BRAKE PARKING INDICATOR"/);
        assert.match(sound,/Requires SimVar="GENERAL ENG RPM" Units="RPM" Index="1"/);
        assert.match(sound,/Requires SimVar="GENERAL ENG STARTER ACTIVE" Units="BOOLEAN" Index="2"/);
    }
    assert.throws(()=>integrateSound(original.replace('WwiseEvent="Existing"','WwiseEvent="custom_ground_sound_01"'),soundPositions),
        /slots already in use/);
});
test("restraints install five external gust locks, a yoke bungee and two pitot covers in their own group",()=>{
    const {model,metadata,restraints}=fixture();
    const group=model.nodes.find(node=>node.name==="Lovis_Restraint_Equipment");
    const names=group.children.map(index=>model.nodes[index].name);
    for(const name of ["Gust_lock_aileron_left","Gust_lock_aileron_right","Gust_lock_elevator_left",
        "Gust_lock_elevator_right","Gust_lock_rudder","Yoke_bungee","Pitot_cover_upper","Pitot_cover_lower"])
        assert.ok(names.includes(name),name);
    assert.equal(names.filter(name=>/^Gust_lock_[a-z]+(_left|_right)?$/.test(name)).length,5);
    assert.equal(names.filter(name=>/streamer/.test(name)).length,7,"Every external lock and cover carries a streamer");
    const heater=model.nodes.find(node=>node.name==="Lovis_Preheater_Equipment");
    assert.ok(!heater.children.some(index=>/Gust|Pitot|Yoke/.test(model.nodes[index].name)),
        "Restraints must not inherit preheater visibility");
    for(const entry of metadata.filter(entry=>/streamer/.test(entry.name))){
        const parent=restraints.find(item=>entry.name.startsWith(item.name));
        assert.ok(entry.max[1]<=parent.point[1]+0.01 && entry.min[1]<parent.point[1]-0.6,entry.name+" does not hang below its lock");
    }
    const lock=side=>metadata.find(entry=>entry.name==="Gust_lock_aileron_"+side);
    assert.ok(Math.abs((lock("left").min[0]+lock("left").max[0])+(lock("right").min[0]+lock("right").max[0]))<1e-5,
        "Aileron locks are not mirrored");
    const pitot=name=>restraints.find(item=>item.name===name).point;
    assert.ok(pitot("Pitot_cover_upper")[1]>pitot("Pitot_cover_lower")[1]+0.05,"Pitot heads are stacked on one mast");
    assert.equal(pitot("Pitot_cover_upper")[0],pitot("Pitot_cover_lower")[0]);
    const cord=metadata.find(entry=>entry.name==="Yoke_bungee"), anchor=restraints.find(item=>item.name==="Yoke_bungee").point;
    assert.ok(cord.min[1]<anchor[1]-0.05,"Bungee cord should sag between the wheels");
    assert.ok(names.includes("Yoke_bungee_hooks"),"Bungee cord hooks onto the wheel rims");
    const streamerMaterial=model.materials.find(material=>material.name==="Remove before flight streamer");
    const image=model.images[model.textures[streamerMaterial.pbrMetallicRoughness.baseColorTexture.index]
        .extensions.MSFT_texture_dds.source];
    assert.match(image.uri,/LOVIS_REMOVE_BEFORE_FLIGHT_ALB\.PNG\.DDS$/);
    const embedded=JSON.parse(fs.readFileSync(path.join(aircraft,"model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    detach(embedded);
    const before={images:embedded.images.length,textures:embedded.textures.length};
    integrate(embedded,model);
    const material=embedded.materials.find(entry=>entry.name==="Remove before flight streamer");
    const texture=embedded.textures[material.pbrMetallicRoughness.baseColorTexture.index];
    assert.match(embedded.images[texture.extensions.MSFT_texture_dds.source].uri,/REMOVE_BEFORE_FLIGHT/);
    detach(embedded);
    assert.deepEqual({images:embedded.images.length,textures:embedded.textures.length},before);
});
test("every committed cockpit model embeds the shared preheater and restraint meshes",()=>{
    for(const [directory,name] of [["PaxLeftDoor","dc3PAXL"],["Cargo","dc3_Cargo"],["PaxCargo","dc3_PaxCargo"],
        ["PaxRightDoor","dc3PAXR"],["PaxLeftDoorMOD","dc3PAXL"],["cargoMOD","dc3_Cargo"],["PaxCargoMOD","dc3_PaxCargo"]]) {
        const embedded=JSON.parse(fs.readFileSync(path.join(aircraft,"model."+directory,name+"_interior_LOD00.gltf"),"utf8"));
        assert.ok(embedded.buffers.some(buffer=>/model\.Preheater[\\/]LovisPreheater\.bin$/.test(buffer.uri)),directory+" preheater buffer");
        const nodes=new Set(embedded.nodes.map(node=>node.name));
        for(const required of ["Lovis_Restraint_Equipment","Gust_lock_aileron_left","Pitot_cover_upper","Yoke_bungee_hooks"])
            assert.ok(nodes.has(required),directory+" is missing "+required);
    }
});
test("restraint visibility and control locks act only while restrained on the ground",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const show=parse(restraintVisibility.replace(/&lt;/g,"<")), hold=parse(controlLockCode.replace(/&gt;/g,">"));
    const values={"L:Lovis_Gust_Locks_Installed":1,"A:SIM ON GROUND":1,"A:GROUND VELOCITY":0};
    assert.deepEqual(new Machine(values).execute(show).stack,[1]);
    const held=new Machine(values).execute(hold);
    assert.deepEqual(held.writes.map(write=>write[0]||write.name||write).map(String).sort().length,3);
    for(const [name,value] of [["L:Lovis_Gust_Locks_Installed",0],["A:SIM ON GROUND",0]]){
        assert.deepEqual(new Machine({...values,[name]:value}).execute(show).stack,[0],name);
        assert.deepEqual(new Machine({...values,[name]:value}).execute(hold).writes,[],name);
    }
    assert.deepEqual(new Machine({...values,"A:GROUND VELOCITY":2}).execute(show).stack,[0]);
    assert.ok(!/SWITCH_security/.test(restraintVisibility+controlLockCode),"Duckworks chocks must stay independent");
});
