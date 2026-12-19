"use strict";
const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {build,attach,detach,integrate,integrateBehaviors,registerGraph,visibility,exhaustCode,
    restraintVisibility,controlLockCode}=require("../tools/Build-PreheaterModel.cjs");
const {buildWave,buildCockpitWave,integrateSound}=require("../tools/Build-PreheaterSound.cjs");
const aircraft=process.env.LOVIS_PREHEATER_AIRCRAFT_ROOT || path.join(__dirname,"..","SimObjects","Airplanes","lovis-dc3");
function fixture() {
    return build(fs.readFileSync(path.join(aircraft,"engines.cfg"),"utf8"),fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8"));
}
test("security and cart equipment use aircraft velocity rather than avatar GPS speed without changing other exterior rules",()=>{
    const {patchGroundEquipmentVisibility}=require("../tools/Build-GroundEquipmentVisibility.cjs");
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const unrelated='<UseTemplate Name="Duckworks_Visibility_Code_Template"><NODE_ID>unrelated</NODE_ID>'+
        '<VISIBILITY_CODE>(A:GPS GROUND SPEED,knots) 0.1 &lt;</VISIBILITY_CODE></UseTemplate>\n';
    const controlled=["security","powercord","batterydoorOPEN","batterydoorCLOSED"].map(name=>
        '<UseTemplate Name="Duckworks_'+(name==="batterydoorCLOSED"?"EXTERNAL_BATCART":"Visibility_Code")+
        '_Template"><NODE_ID>'+name+'</NODE_ID><VISIBILITY_CODE>(A:GPS GROUND SPEED,knots) 0.1 &lt;</VISIBILITY_CODE></UseTemplate>').join("\n");
    const source=unrelated+controlled,result=patchGroundEquipmentVisibility(source);
    assert.equal(result,unrelated+controlled.replaceAll("A:GPS GROUND SPEED","A:GROUND VELOCITY"));
    assert.equal(patchGroundEquipmentVisibility(result),result);
    assert.throws(()=>patchGroundEquipmentVisibility(source+controlled),/exactly one/);
    assert.throws(()=>patchGroundEquipmentVisibility(source.replace("security","unrelated")),/exactly one/);
    assert.throws(()=>patchGroundEquipmentVisibility(source.replace("security</NODE_ID><VISIBILITY_CODE>(A:GPS GROUND SPEED,knots) 0.1",
        "security</NODE_ID><VISIBILITY_CODE>(A:GPS GROUND SPEED,knots) 9")),/Unexpected ground-equipment/);
    const override=fs.readFileSync(path.join(__dirname,"..","SimObjects","Airplanes","douglas-dc3",
        "model.PaxCargo","dc3_PaxCargo.xml"),"utf8");
    assert.equal(patchGroundEquipmentVisibility(override),override,"Committed exterior override must contain the fix");
    const block=override.match(/<NODE_ID>security<\/NODE_ID>\s*<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1];
    const code=parse(block.replace(/&lt;/g,"<"));
    for(const [restraints,aircraftSpeed,avatarSpeed,visible] of [
        [1,0,0,1],[1,0,4.77,1],[1,0,9,1],[1,0.099,0,1],[1,0.1,0,0],[1,5,0,0],[0,0,4.77,0]
    ]) {
        const machine=new Machine({"L:SWITCH_security":restraints,"A:GROUND VELOCITY":aircraftSpeed,
            "A:GPS GROUND SPEED":avatarSpeed});
        assert.deepEqual(machine.execute(code).stack,[visible]);
        assert.equal(machine.writes.length,0);
    }
    for(const name of ["powercord","batterydoorOPEN","batterydoorCLOSED"]) {
        const expression=override.match(new RegExp("<NODE_ID>"+name+"</NODE_ID>\\s*<VISIBILITY_CODE>([\\s\\S]*?)</VISIBILITY_CODE>"))[1];
        for(const [position,speed,gps,shown] of [[0,0,0,1],[0,0,4.77,1],[0,0,9,1],[0,0.1,0,0],[0,5,0,0],[1,0,0,0]]) {
            const machine=new Machine({"L:DUCKWORKS_SWITCH_BATCART_Position":position,
                "A:GROUND VELOCITY":speed,"A:GPS GROUND SPEED":gps});
            assert.deepEqual(machine.execute(parse(expression)).stack,[name==="batterydoorCLOSED"?1-shown:shown]);
            assert.equal(machine.writes.length,0);
        }
    }
});
test("engine starts retain chocks and the brake interlock while manual removal and brake control remain independent",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const xml=fs.readFileSync(path.join(__dirname,"..","ModelBehaviorDefs","LovisDC3","GroundEquipment.xml"),"utf8");
    const code=parse(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/.exec(xml)[1]);
    const baseline={"L:SWITCH_security":1,"L:DUCKWORKS_PARKING_BRAKE_SET":1,
        "A:BRAKE PARKING POSITION":1,"A:GROUND VELOCITY":0,"A:GPS GROUND SPEED":9,
        "A:MASTER IGNITION SWITCH":1,"A:ENG CYLINDER HEAD TEMPERATURE:1":180,
        "L:DUCKWORKS_INIT_CHECK_SAFTEY":0};
    for(const [left,right] of [[0,0],[1,0],[0,1],[1,1]]) {
        const machine=new Machine({...baseline,"A:GENERAL ENG COMBUSTION:1":left,"A:GENERAL ENG COMBUSTION:2":right});
        machine.execute(code);
        assert.equal(machine.get("L:SWITCH_security"),1,"Starting either/both engines must not stow restraints");
        assert.deepEqual(machine.writes,[]);
    }
    const run=changes=>new Machine({...baseline,...changes}).execute(code);
    assert.deepEqual(run({"A:BRAKE PARKING POSITION":0,"L:DUCKWORKS_PARKING_BRAKE_SET":0}).events,
        [["K:PARKING_BRAKE_SET",1]],"Chocks hold the brake even while the avatar moves");
    assert.deepEqual(run({"L:SWITCH_security":0}).writes,[],"Removing chocks must not release a set parking-brake handle");
    assert.deepEqual(run({"L:SWITCH_security":0,"L:DUCKWORKS_PARKING_BRAKE_SET":0}).events,
        [["K:PARKING_BRAKE_SET",0]],"With chocks out, the pilot can release the brake");
    assert.deepEqual(run({"L:SWITCH_security":0,"A:BRAKE PARKING POSITION":0}).events,
        [["K:PARKING_BRAKE_SET",1]],"Normal parking-brake application is retained");
    for (const temperature of [20, 140, 180]) {
        const shutdown=run({"L:SWITCH_security":0,"A:MASTER IGNITION SWITCH":0,
            "A:ENG CYLINDER HEAD TEMPERATURE:1":temperature});
        assert.equal(shutdown.get("L:SWITCH_security"),0,"Shutdown must not deploy restraints");
        assert.deepEqual(shutdown.writes,[]);
    }
    for(const name of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const cockpit=fs.readFileSync(path.join(aircraft,"model.common",name),"utf8");
        assert.ok(cockpit.includes('ModelBehaviorFile="LovisDC3\\GroundEquipment.xml"'));
        assert.equal((cockpit.match(/UseTemplate Name="Lovis_Parking_Brake_Template"/g)||[]).length,1);
        assert.ok(!cockpit.includes('UseTemplate Name="Duckworks_PARKING_BRAKE_Template"'));
    }
});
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
    assert.ok(result.metadata.reduce((sum,entry)=>sum+entry.triangles,0)<30000);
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
test("paired drip pans follow wheel compression and use the airframe finish",()=>{
    const {model,binary,components,engines,metadata}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    for(let i=1;i<=2;i++) {
        const node=model.nodes.find(item=>item.name==="Lovis_Oil_Pan_"+i);
        assert.equal(node.translation[0],engines[2-i][0]);
        const floor=metadata.find(item=>item.name==="Oil_Pan_Inside_"+i);
        assert.ok(Math.abs(floor.max[0]-floor.min[0]-42*0.0254)<1e-10);
        assert.ok(Math.abs(floor.max[2]-floor.min[2]-54*0.0254)<1e-10);
        const animation=model.animations.find(item=>item.name==="Lovis_Oil_Pan_"+i+"_Height");
        assert.equal(model.nodes[animation.channels[0].target.node],node);
        const output=model.accessors[animation.samplers[0].output], view=model.bufferViews[output.bufferView];
        const lift=binary.readFloatLE(view.byteOffset+16)-binary.readFloatLE(view.byteOffset+4);
        assert.ok(Math.abs(lift-0.704*2.5*0.3048)<1e-6);
        const xml=components.find(item=>item.includes('ID="Lovis_Oil_Pan_'+i+'"'));
        const expression=tag=>new RegExp("<"+tag+">(.*?)</"+tag+">").exec(xml)[1]
            .replace(/&gt;/g,">").replace(/&lt;/g,"<");
        const state={"L:Lovis_Oil_Pans_Installed":1,"A:SIM ON GROUND":1,
            ["A:CONTACT POINT COMPRESSION:"+i]:0.3355,"A:PLANE PITCH DEGREES":-11.8765};
        assert.equal(new Machine({...state}).execute(parse(expression("VISIBILITY_CODE"))).stack[0],1);
        const height=new Machine({...state}).execute(parse(expression("ANIM_CODE"))).stack[0];
        assert.ok(height>30 && height<34);
        state["L:Lovis_Oil_Pans_Installed"]=0;
        assert.equal(new Machine({...state}).execute(parse(expression("VISIBILITY_CODE"))).stack[0],0);
        for(const [style,civil] of [["Military",0],["Civil",1]]) {
            const component=components.find(item=>item.includes('ID="Lovis_Oil_Pan_'+style+'_'+i+'"'));
            const code=/<VISIBILITY_CODE>(.*?)<\/VISIBILITY_CODE>/.exec(component)[1];
            const visible={"L:Lovis_Oil_Pans_Installed":1,"A:SIM ON GROUND":1,"L:Lovis_Airframe_Civil":civil};
            assert.equal(new Machine({...visible}).execute(parse(code)).stack[0],1);
            assert.equal(new Machine({...visible,"L:Lovis_Airframe_Civil":1-civil}).execute(parse(code)).stack[0],0);
            assert.equal(new Machine({...visible,"L:Lovis_Oil_Pans_Installed":0}).execute(parse(code)).stack[0],0);
            assert.equal(new Machine({...visible,"A:SIM ON GROUND":0}).execute(parse(code)).stack[0],0);
        }
        const fluid=model.nodes.find(item=>item.name==="Oil_Pan_Fluid_"+i);
        const fluidAnimation=model.animations.find(item=>item.name==="Lovis_Oil_Pan_Fluid_"+i+"_Anim");
        assert.ok(fluidAnimation.channels.every(channel=>model.nodes[channel.target.node]===fluid));
        const size=model.accessors[fluidAnimation.samplers[0].output],sizeView=model.bufferViews[size.bufferView];
        assert.ok(Math.abs(binary.readFloatLE(sizeView.byteOffset+4*12)-0.5)<1e-6);
        const heights=model.accessors[fluidAnimation.samplers[1].output],heightView=model.bufferViews[heights.bufferView];
        assert.ok(Math.abs(binary.readFloatLE(heightView.byteOffset+(heights.count-1)*12+4)-0.0488)<1e-6);
        const component=components.find(item=>item.includes('ID="Lovis_Oil_Pan_Fluid_'+i+'"'));
        const visibleCode=/<VISIBILITY_CODE>(.*?)<\/VISIBILITY_CODE>/.exec(component)[1].replace(/&gt;/g,">");
        assert.equal(new Machine({["L:Lovis_Oil_Pan_Content_"+i]:0}).execute(parse(visibleCode)).stack[0],0);
        assert.equal(new Machine({["L:Lovis_Oil_Pan_Content_"+i]:8/128}).execute(parse(visibleCode)).stack[0],1);
    }
});
test("empty pan floors have no permanent dark marks and collected oil has an irregular bounded footprint",()=>{
    const {model,binary}=fixture();
    assert.ok(!model.meshes.some(mesh=>/^Oil_Pan_(Stains|Wear)_/.test(mesh.name)),
        "Fixed floor artwork must not look like fresh oil in an empty pan");
    for(let i=1;i<=2;i++) {
        const mesh=model.meshes.find(item=>item.name==="Oil_Pan_Fluid_"+i);
        const positions=model.accessors[mesh.primitives[0].attributes.POSITION];
        const view=model.bufferViews[positions.bufferView],radii=[];
        for(let vertex=0;vertex<positions.count;vertex++) {
            const offset=(view.byteOffset||0)+(positions.byteOffset||0)+vertex*view.byteStride;
            const x=binary.readFloatLE(offset)/(42*0.0254/2-0.008);
            const z=binary.readFloatLE(offset+8)/(54*0.0254/2-0.008);
            assert.ok(Math.abs(x)<1 && Math.abs(z)<1,"Oil must stay inside the pan rim");
            const radius=Math.hypot(x,z);
            if(radius>1e-6) radii.push(radius);
            assert.ok(binary.readInt8(offset+17)>0,"Pool normals must face upward");
        }
        assert.ok(radii.length>=32,"Pool edge must not be a four-corner rectangle");
        assert.ok(Math.max(...radii)<1,"A rounded pool must not retain rectangular corners");
        assert.ok(Math.max(...radii)-Math.min(...radii)>0.15,"Pool must be irregular, not a perfect ellipse");
    }
});
test("pan and spill pitch compensate the live parked attitude",()=>{
    const {model,binary,components}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const actual=11.87675*Math.PI/180,base=11.5*Math.PI/180;
    for(const prefix of ["Lovis_Fuel_Puddle_","Lovis_Oil_Pan_","Lovis_Oil_Puddle_"]) for(const i of [1,2]) {
        const group=model.nodes.find(item=>item.name===prefix+i);
        const node=model.nodes[group.children[0]];
        assert.equal(node.name,prefix+i+"_Pitch");
        const animation=model.animations.find(item=>item.name===node.name);
        assert.equal(model.nodes[animation.channels[0].target.node],node);
        const output=model.accessors[animation.samplers[0].output];
        assert.equal(output.type,"VEC4");
        assert.equal(output.count,2);
        const view=model.bufferViews[output.bufferView];
        const component=components.find(item=>item.includes('ID="'+node.name+'"'));
        const code=/<ANIM_CODE>(.*?)<\/ANIM_CODE>/.exec(component)[1];
        const position=new Machine({"A:PLANE PITCH DEGREES":-11.87675}).execute(parse(code)).stack[0]/100;
        const x0=binary.readFloatLE(view.byteOffset),w0=binary.readFloatLE(view.byteOffset+12);
        const x1=binary.readFloatLE(view.byteOffset+16),w1=binary.readFloatLE(view.byteOffset+28);
        const rotation=2*Math.atan2(x0*(1-position)+x1*position,w0*(1-position)+w1*position);
        const y=-Math.tan(base)*Math.cos(rotation)-Math.sin(rotation);
        const z=-Math.tan(base)*Math.sin(rotation)+Math.cos(rotation);
        assert.ok(Math.abs((y*Math.cos(actual)+z*Math.sin(actual))*10)<0.001);
    }
});
test("oil puddles are independently sized under each nacelle",()=>{
    const {model,binary,components,engines,metadata}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    for(const i of [1,2]) {
        const name="Lovis_Oil_Puddle_"+i;
        const node=model.nodes.find(entry=>entry.name===name);
        assert.equal(node.translation[0],engines[2-i][0]);
        const mesh=model.meshes.find(entry=>entry.name==="Oil_spill_"+i);
        assert.equal(model.materials[mesh.primitives[0].material].alphaMode,"BLEND");
        const animation=model.animations.find(entry=>entry.name===name+"_Anim");
        assert.equal(model.nodes[animation.channels[0].target.node].name,name+"_Growth");
        const times=model.accessors[animation.samplers[0].input],timeView=model.bufferViews[times.bufferView];
        const key=Array.from({length:times.count},(_,j)=>binary.readFloatLE(timeView.byteOffset+j*4))
            .findIndex(value=>value===8/128);
        assert.ok(key>=0);
        const output=model.accessors[animation.samplers[0].output],view=model.bufferViews[output.bufferView];
        const scale=binary.readFloatLE(view.byteOffset+key*12);
        const geometry=metadata.find(entry=>entry.name==="Oil_spill_"+i);
        const diameter=(geometry.max[0]-geometry.min[0])*scale/0.3048;
        assert.ok(diameter>=2 && diameter<=3,"Eight ounces should span approximately 2-3 feet");
        const xml=components.find(entry=>entry.includes('ID="'+name+'"'));
        const code=/<VISIBILITY_CODE>(.*?)<\/VISIBILITY_CODE>/.exec(xml)[1]
            .replace(/&gt;/g,">").replace(/&lt;/g,"<");
        const state={["L:"+name]:8/128,"A:SIM ON GROUND":1,"A:GROUND VELOCITY":0,
            "L:Lovis_Oil_Pans_Installed":1};
        assert.equal(new Machine(state).execute(parse(code)).stack[0],1);
        assert.equal(new Machine({...state,["L:"+name]:0}).execute(parse(code)).stack[0],0);
        assert.equal(new Machine({...state,"A:GROUND VELOCITY":1}).execute(parse(code)).stack[0],0);
        const growth=components.find(entry=>entry.includes('ID="'+name+'_Growth"'));
        const growthCode=/<ANIM_CODE>(.*?)<\/ANIM_CODE>/.exec(growth)[1];
        assert.equal(new Machine(state).execute(parse(growthCode)).stack[0],3.125);
    }
});
test("fuel puddles have independent ground visibility and remapped growth animations",()=>{
    const {model,binary,components,engines,metadata}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const original={asset:{},scenes:[{nodes:[0]}],nodes:[{name:"Original"}],meshes:[],materials:[],
        buffers:[],bufferViews:[],accessors:[],animations:[]};
    const integrated=integrate(structuredClone(original),model);
    for(let i=1;i<=2;i++) {
        const name="Lovis_Fuel_Puddle_"+i;
        const node=model.nodes.find(entry=>entry.name===name);
        assert.equal(node.translation[0],engines[2-i][0]);
        const bounds=model.asset.extensions.ASOBO_asset_optimized;
        const min=bounds.BoundingBoxMin.split(" ").map(Number),max=bounds.BoundingBoxMax.split(" ").map(Number);
        const geometry=metadata.find(entry=>entry.name==="Fuel_spill_"+i);
        for(let axis=0;axis<3;axis++) {
            assert.ok(geometry.min[axis]+node.translation[axis]>=min[axis]);
            assert.ok(geometry.max[axis]+node.translation[axis]<=max[axis]);
        }
        const mesh=model.meshes.find(entry=>entry.name==="Fuel_spill_"+i);
        assert.equal(model.materials[mesh.primitives[0].material].alphaMode,"BLEND");
        const colors=model.accessors[mesh.primitives[0].attributes.COLOR_0];
        const colorView=model.bufferViews[colors.bufferView];
        const alpha=vertex=>binary.readUInt16LE(colorView.byteOffset+colors.byteOffset+
            vertex*colorView.byteStride+6);
        assert.equal(alpha(0),0x3c00);
        assert.equal(alpha(64),0);
        const anim=model.animations.find(entry=>entry.name===name+"_Anim");
        const growth=model.nodes[anim.channels[0].target.node];
        assert.equal(growth.name,name+"_Growth");
        assert.equal(anim.channels[0].target.path,"scale");
        const output=model.accessors[anim.samplers[0].output],view=model.bufferViews[output.bufferView];
        const times=model.accessors[anim.samplers[0].input],timeView=model.bufferViews[times.bufferView];
        const shiftAnimation=model.animations.find(entry=>entry.name===name+"_Growth");
        assert.equal(model.nodes[shiftAnimation.channels[0].target.node],growth);
        const shiftOutput=model.accessors[shiftAnimation.samplers[0].output],shiftView=model.bufferViews[shiftOutput.bufferView];
        let referenceFront;
        for(const [gallons,diameterFeet] of [[1,70/Math.sqrt(200)],[10,70/Math.sqrt(20)],[200,70]]) {
            const key=Array.from({length:times.count},(_,j)=>binary.readFloatLE(timeView.byteOffset+j*4))
                .findIndex(value=>Math.abs(value-gallons/100)<1e-6);
            assert.ok(key>=0,"Missing gallon calibration key");
            const sx=binary.readFloatLE(view.byteOffset+key*12);
            const sz=binary.readFloatLE(view.byteOffset+key*12+8);
            const shift=binary.readFloatLE(shiftView.byteOffset+key*12+8);
            const width=(geometry.max[0]-geometry.min[0])*sx/0.3048;
            const length=(geometry.max[2]-geometry.min[2])*sz/0.3048;
            assert.ok(Math.abs(width-diameterFeet)<diameterFeet*0.2,"Unexpected spill width");
            assert.ok(Math.abs(length-diameterFeet)<diameterFeet*0.2,"Unexpected spill length");
            const positions=model.accessors[mesh.primitives[0].attributes.POSITION];
            const positionView=model.bufferViews[positions.bufferView];
            const front=Math.max(...Array.from({length:32},(_,j)=>
                binary.readFloatLE(positionView.byteOffset+positions.byteOffset+(32+j)*positionView.byteStride+8)));
            if(gallons===10) { referenceFront=front*sz+shift; assert.equal(shift,0); }
            if(gallons===10) {
                const originalOuter=Math.max(...Array.from({length:32},(_,j)=>{
                    const angle=j/32*Math.PI*2;
                    const irregular=1+0.12*Math.sin(3*angle+i-1)+0.06*Math.cos(5*angle);
                    return 0.75*Math.min(2/35,-1+2/35+irregular*Math.sin(angle));
                }))*sz;
                assert.ok((originalOuter-geometry.max[2]*sz)/0.3048<0.2,
                    "Medium spill's transparent fringe changed by more than 0.2 feet");
            }
            if(gallons===200) {
                assert.ok(Math.abs(front*sz+shift-referenceFront)<1e-5,"Large spill moved the visible leading edge");
                assert.ok((geometry.max[2]*sz+shift)/0.3048<=8.001,"Spill extends too far ahead of the pan");
                assert.ok((geometry.min[2]*sz+shift)/0.3048 < -60,"Spill does not reach aft");
                const near=i===1 ? node.translation[0]+geometry.min[0]*sx
                    : -(node.translation[0]+geometry.max[0]*sx);
                assert.ok(near/0.3048>=-8.01 && near/0.3048<=-5,"Unexpected centerline reach");
            }
        }
        const bound=integrated.animations.find(entry=>entry.name===name+"_Anim");
        assert.equal(integrated.nodes[bound.channels[0].target.node].name,name+"_Growth");
        const xml=components.find(entry=>entry.includes('ID="'+name+'"'));
        const code=/<VISIBILITY_CODE>(.*?)<\/VISIBILITY_CODE>/.exec(xml)[1]
            .replace(/&gt;/g,">").replace(/&lt;/g,"<");
        const state={["L:"+name]:1,"A:SIM ON GROUND":1,"A:GROUND VELOCITY":0};
        const evaluate=()=>new Machine(state).execute(parse(code)).stack[0];
        assert.equal(evaluate(),1);
        state["A:GROUND VELOCITY"]=0.11;assert.equal(evaluate(),0);
        state["A:GROUND VELOCITY"]=0;state["L:"+name]=0;assert.equal(evaluate(),0);
        const click=components.find(entry=>entry.includes('ID="Lovis_Fuel_Puddle_Click_'+i+'"'));
        assert.match(click,new RegExp('Node="Fuel_spill_'+i+'"'));
        const clickCode=/<LEFT_SINGLE_CODE>(.*?)<\/LEFT_SINGLE_CODE>/.exec(click)[1]
            .replace(/&gt;/g,">").replace(/&lt;/g,"<");
        const request="L:"+name+"_Clean_Request";
        const machine=new Machine({[request]:0,"L:Lovis_Persistence_Ready":2}).execute(parse(clickCode));
        assert.equal(machine.get(request),1);
        assert.deepEqual(new Machine({[request]:0,"L:Lovis_Persistence_Ready":0}).execute(parse(clickCode)).writes,[]);
    }
    const once=structuredClone(integrated);
    integrate(integrated,model);
    assert.deepEqual(integrated,once);
    const behaviors="<ModelInfo><Behaviors></Behaviors></ModelInfo>";
    const withInteractions=integrateBehaviors(behaviors,components);
    assert.equal(integrateBehaviors(withInteractions,components),withInteractions);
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
test("Classic wheels have rounded rubber sidewalls and solid hub end faces",()=>{
    const {model,binary}=fixture();
    for(const index of [0,1]) for(const side of [-1,1]) {
        const tyre=model.meshes.find(entry=>entry.name==="Classic_tyre_"+index+"_"+side);
        const hub=model.meshes.find(entry=>entry.name==="Classic_wheel_hub_"+index+"_"+side);
        assert.ok(tyre && hub);
        assert.equal(model.materials[tyre.primitives[0].material].name,"Heater tyre rubber");
        const position=model.accessors[tyre.primitives[0].attributes.POSITION];
        assert.ok(position.count>=48*7*4,"Rounded sidewall profile is missing");
        const normals=model.accessors[tyre.primitives[0].attributes.NORMAL];
        const view=model.bufferViews[normals.bufferView];
        const at=vertex=>[0,1,2].map(axis=>binary.readInt8(view.byteOffset+normals.byteOffset+vertex*view.byteStride+axis)/127);
        assert.notDeepEqual(at(48*3*4),at(48*3*4+1),"Tyre tread shading is still flat across each sector");
        const vertices=model.accessors[hub.primitives[0].attributes.POSITION];
        assert.equal(vertices.count,32*4+32*3*2,"Wheel hubs must close both tyre openings");
    }
    for(const index of [0,1]) for(const zone of ["Forward","Aft"]) {
        const hose=model.meshes.find(entry=>entry.name==="Classic_hose_"+zone+"_"+index);
        const normal=model.accessors[hose.primitives[0].attributes.NORMAL],view=model.bufferViews[normal.bufferView];
        const at=vertex=>[0,1,2].map(axis=>binary.readInt8(view.byteOffset+normal.byteOffset+vertex*view.byteStride+axis));
        assert.notDeepEqual(at(0),at(1),"Classic hoses require smooth radial normals");
    }
});
test("rotated carts keep paired end outlets and move only the aft hose attachment forward ten inches",()=>{
    const {model,binary,engines}=fixture();
    const config=fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8");
    const angle=Number(/static_pitch\s*=\s*([-\d.]+)/i.exec(config)[1])*Math.PI/180;
    const datum=Number(/reference_datum_position\s*=\s*([-\d.]+)/i.exec(config)[1]);
    const contact=/^point\.1\s*=\s*1,\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)/mi.exec(config);
    const ground=z=>Number(contact[3])*0.3048-Math.tan(angle)*(z-(datum+Number(contact[1]))*0.3048);
    const cartLocal=([x,y,z])=>{
        const height=(y-ground(z))*Math.cos(angle);
        return [x,height,z-height*Math.sin(angle)];
    };
    const vertices=name=>{
        const mesh=model.meshes.find(entry=>entry.name===name);
        const accessor=model.accessors[mesh.primitives[0].attributes.POSITION],view=model.bufferViews[accessor.bufferView];
        return Array.from({length:accessor.count},(_unused,index)=>[0,1,2].map(axis=>
            binary.readFloatLE(view.byteOffset+accessor.byteOffset+index*view.byteStride+axis*4)));
    };
    const mean=points=>[0,1,2].map(axis=>points.reduce((sum,point)=>sum+point[axis],0)/points.length);
    const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,`${actual} != ${expected}`);
    for(const [index,engine] of engines.entries()) {
        const [x,configuredY,configuredZ]=engine,side=Math.sign(x),cartX=x+side*1.9,cartZ=configuredZ-0.25;
        const exhaust=cartLocal(model.nodes.find(node=>node.name==="Lovis_Preheater_Exhaust_"+index).translation);
        near(exhaust[0],cartX-0.25);
        near(exhaust[2],cartZ+0.27);
        const tow=vertices("Classic_heater_tow_gear_"+index).map(cartLocal);
        assert.ok(Math.max(...tow.map(point=>point[2]))>cartZ+1.09,"Handle did not rotate to the opposite end");
        assert.ok(Math.min(...tow.map(point=>point[2]))>cartZ-0.34,"Tow gear remains on the old end");
        for(const wheel of [-1,1]) {
            const center=cartLocal(mean(vertices("Classic_tyre_"+index+"_"+wheel)));
            near(center[0],cartX-wheel*0.555);
            near(center[2],cartZ-0.30);
        }
        const roots=[];
        for(const zone of ["Forward","Aft"]) {
            const points=vertices("Classic_hose_"+zone+"_"+index),segments=16;
            const mouth=mean(Array.from({length:segments},(_unused,j)=>points[j*4])),root=cartLocal(mouth);
            near(root[0],cartX+side*(zone==="Forward"?-0.20:0.20));
            near(root[1],0.48);
            near(root[2],cartZ-0.525);
            for(let section=0;section<3;section++) {
                const ring=Array.from({length:segments},(_unused,j)=>points[section*segments*4+j*4]);
                const center=cartLocal(mean(ring));
                near(center[0],root[0]);
                near(center[1],root[1]);
                near(center[2],root[2]-section*0.10*Math.cos(angle));
                for(const point of ring) near(cartLocal(point)[2],center[2]);
            }
            const straightEnd=mean(Array.from({length:segments},(_unused,j)=>points[2*segments*4+j*4+3]));
            near(Math.hypot(...straightEnd.map((value,axis)=>value-mouth[axis])),0.30);
            roots.push(root);
            const tip=mean(Array.from({length:segments},(_unused,j)=>points[points.length-segments*4+j*4+3]));
            near(tip[0],x+side*0.32);
            near(tip[1],configuredY+0.40-0.75);
            near(tip[2],cartZ+(zone==="Forward"?-0.65:-2.35+0.254));
        }
        near(Math.abs(roots[0][0]-roots[1][0]),0.40);
        near(roots[0][2],roots[1][2]);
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
    assert.ok(model.nodes[1].children.includes(model.nodes.indexOf(heaterGroup)));
    assert.ok(model.nodes[1].children.includes(model.nodes.indexOf(restraintGroup)));
    for(const [index,name] of ["Lovis_Preheater_Exhaust_0","Lovis_Preheater_Exhaust_1"].entries()){
        const node=model.nodes.find(entry=>entry.name===name);
        const unit=model.nodes.find(entry=>entry.name==="Lovis_Preheater_Unit_"+(index+1));
        assert.ok(heaterGroup.children.includes(model.nodes.indexOf(unit)));
        assert.ok(unit.children.includes(model.nodes.indexOf(node)),"Exhaust helper detached from equipment");
        assert.ok(node.translation.every(Number.isFinite));
    }
    assert.equal(model.buffers[0].uri,"..\\model.Preheater\\LovisPreheater-20261215.bin");
    const bounds=model.asset.extensions.ASOBO_asset_optimized;
    assert.ok(Number(bounds.BoundingBoxMin.split(" ")[1])<-3);
    assert.ok(Number(bounds.BoundingBoxMax.split(" ")[0])>4);
    const first=structuredClone(model);
    integrate(model,equipment);
    assert.deepEqual(model,first);
});
test("heater units follow loaded gear compression and pitch at the cart",()=>{
    const {model,binary,components}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    for(let i=1;i<=2;i++) for(const prefix of ["Lovis_Preheater_Unit_","Lovis_Classic_Preheater_Unit_"]) {
        const name=prefix+i, node=model.nodes.find(entry=>entry.name===name);
        const animation=model.animations.find(entry=>entry.name===name+"_Height");
        assert.equal(model.nodes[animation.channels[0].target.node],node);
        const output=model.accessors[animation.samplers[0].output], view=model.bufferViews[output.bufferView];
        const stroke=binary.readFloatLE(view.byteOffset+16);
        assert.ok(Math.abs(stroke-0.704*2.5*0.3048)<1e-6);
        const component=components.find(entry=>entry.includes('ID="'+name+'_Height"'));
        const expression=/<ANIM_CODE>(.*?)<\/ANIM_CODE>/.exec(component)[1];
        const position=new Machine({["A:CONTACT POINT COMPRESSION:"+i]:0.338,
            "A:PLANE PITCH DEGREES":-11.871}).execute(parse(expression)).stack[0];
        const lift=stroke*position/100;
        assert.ok(lift>0.15 && lift<0.20,`${name} lift ${lift}`);
    }
});
test("heater child visibility cannot override disconnected equipment or removed covers",()=>{
    const {components}=fixture();
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const state={"L:Lovis_Preheat_Connected":1,"L:Lovis_Persistence_Ready":2,
        "A:SIM ON GROUND":1,"A:BRAKE PARKING INDICATOR":1,"A:GROUND VELOCITY":0,
        "A:GENERAL ENG RPM:1":0,"A:GENERAL ENG RPM:2":0,
        "A:GENERAL ENG COMBUSTION:1":0,"A:GENERAL ENG COMBUSTION:2":0,
        "A:GENERAL ENG STARTER:1":0,"A:GENERAL ENG STARTER:2":0,
        "A:GENERAL ENG STARTER ACTIVE:1":0,"A:GENERAL ENG STARTER ACTIVE:2":0,
        "L:Lovis_Preheat_Classic":1,"L:Lovis_Airframe_Civil":0,"L:Lovis_Engine_Covers_Installed":1};
    const evaluate=(id,values)=>{
        const component=components.find(entry=>entry.includes('ID="'+id+'"'));
        const code=/<VISIBILITY_CODE>(.*?)<\/VISIBILITY_CODE>/.exec(component)[1]
            .replace(/&lt;/g,"<").replace(/&gt;/g,">");
        return new Machine(values).execute(parse(code)).stack[0];
    };
    for(const id of ["Lovis_Preheater_Classic_Extras","Lovis_Preheater_Paint_Military_0"]) {
        assert.equal(evaluate(id,state),1,id);
        assert.equal(evaluate(id,{...state,"L:Lovis_Preheat_Connected":0}),0,id);
    }
    assert.equal(evaluate("Lovis_Preheater_Classic_Cover_Extras",
        {...state,"L:Lovis_Preheat_Connected":0}),1);
    assert.equal(evaluate("Lovis_Preheater_Classic_Cover_Extras",
        {...state,"L:Lovis_Engine_Covers_Installed":0}),0);
    const retrofit={...state,"L:Lovis_Preheat_Classic":0};
    assert.equal(evaluate("Lovis_Preheater_Legacy_Hose_0",retrofit),1);
    assert.equal(evaluate("Lovis_Preheater_Legacy_Hose_0",{...retrofit,"L:Lovis_Preheat_Connected":0}),0);
    assert.equal(evaluate("Lovis_Preheater_Legacy_Front_left_0",retrofit),1);
    assert.equal(evaluate("Lovis_Preheater_Legacy_Front_left_0",{...retrofit,"L:Lovis_Preheat_Connected":0}),0);
});
test("exhaust behaviors preserve aircraft components and rebuild without duplicate emitters",()=>{
    const original='<ModelInfo><Behaviors><Component ID="Original"><UseTemplate Name="Original"/></Component></Behaviors></ModelInfo>';
    const {components,model}=fixture();
    const integrated=integrateBehaviors(original,components);
    assert.ok(integrated.includes('<Component ID="Original"><UseTemplate Name="Original"/></Component>'));
    assert.equal(integrateBehaviors(integrated,components),integrated);
    assert.equal((integrated.match(/ModelBehaviorFile="Asobo\\Generic\\FX\.xml"/g)||[]).length,1,
        "Smoke template is not explicitly loaded");
    const smoke=components.filter(component=>/ID="Lovis_Preheater_(?:Classic_)?Exhaust_[01]"/.test(component));
    assert.equal(smoke.length,4);
    for(const component of smoke)
        assert.match(component,/<FX_GUID>\{CE420D0A-0446-4B53-A053-16600419C383\}<\/FX_GUID>/,
            "The heater must use the compiled custom effect");
    for(const component of components.slice(1).filter(component=>/Node="/.test(component))){
        const name=/Node="([^"]+)"/.exec(component)[1];
        assert.ok(model.nodes.some(node=>node.name===name),"Effect references a missing chimney helper");
    }
});
test("compiled heater effect includes its referenced material and texture",()=>{
    const root=path.join(__dirname,"..");
    const source=fs.readFileSync(path.join(root,"src","preheater","PackageSources","VisualEffectLibs",
        "lovis-preheater","LoVisHeaterSmoke.xml"),"utf8");
    assert.match(source,/InstanceId="\{CE420D0A-0446-4B53-A053-16600419C383\}"/);
    const color=/<ParticleColor>\s*<ColorIn>(\{[^}]+\})/.exec(source)[1];
    assert.notEqual(color,"{00000000-0000-0000-0000-000000000000}",
        "Smoke opacity must come from a floating-point colour node, not literal byte RGBA");
    assert.ok(source.includes("<OutputValue>"+color+"</OutputValue>"));
    assert.match(source,/<w>\{00000000-0000-0000-0000-000000000000\}, 0\.18<\/w>/);
    const material=/<Material>(\{[^<]+\})<\/Material>/.exec(source)[1];
    const library=fs.readFileSync(path.join(root,"MaterialLibs","lovis-preheater","Library.xml"),"utf8");
    assert.ok(library.includes('Guid="'+material+'"'));
    assert.match(library,/LOVISHEATERSMOKE\.PNG\.ktx2/i);
    assert.ok(fs.statSync(path.join(root,"MaterialLibs","lovis-preheater","Textures",
        "LOVISHEATERSMOKE.PNG.KTX2")).size>0);
    assert.ok(fs.statSync(path.join(root,"VisualEffectLibs","lovis-preheater","effects",
        "LoVisHeaterSmoke.spb")).size>0);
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
test("classic covers are independent and the two heater hoses clear the drip pans",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const result=fixture(), model=result.model;
    const component=result.components.find(item=>item.includes('ID="Lovis_Preheater_Covers"'));
    const code=parse(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/.exec(component)[1].replace(/&lt;/g,"<"));
    const safe={"L:Lovis_Preheat_Classic":1,"L:Lovis_Engine_Covers_Installed":1};
    assert.deepEqual(new Machine(safe).execute(code).stack,[1]);
    assert.deepEqual(new Machine({...safe,"L:Lovis_Engine_Covers_Installed":0}).execute(code).stack,[0]);
    for(const [index] of result.engines.entries()) {
        const cover=model.nodes.find(node=>node.name==="Cover_"+index);
        assert.ok(model.nodes[14].children.includes(model.nodes.indexOf(cover)));
        for(const zone of ["Forward","Aft"]) {
            const mesh=model.meshes.find(item=>item.name==="Classic_hose_"+zone+"_"+index);
            assert.ok(mesh);
            const accessor=model.accessors[mesh.primitives[0].attributes.POSITION];
            const view=model.bufferViews[accessor.bufferView];
            for(let vertex=0;vertex<accessor.count;vertex++) {
                const offset=view.byteOffset+accessor.byteOffset+vertex*view.byteStride;
                const x=result.binary.readFloatLE(offset), y=result.binary.readFloatLE(offset+4), z=result.binary.readFloatLE(offset+8);
                for(const node of [model.nodes[8],model.nodes[9]]) {
                    const [px,py,pz]=node.translation;
                    assert.ok(Math.abs(x-px)>42*0.0254/2 || Math.abs(z-pz)>54*0.0254/2 ||
                        y>py+0.20,"Hose intersects a drip pan");
                }
            }
        }
    }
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
        assert.doesNotMatch(sound,/Requires SimVar="CAMERA STATE"/,
            "Walkaround can use camera state 2 while outside the aircraft");
        assert.ok(sound.includes('WwiseEvent="custom_ground_sound_0'+(index+(viewpoint==="Outside"?1:3))+'"'),
            "Exterior event slots were changed");
        const distance=Number(/FullScaleDistance="([^"]+)"/.exec(sound)[1]);
        assert.equal(distance,viewpoint==="Outside"?6:2.5,"Viewpoint-specific distance changed");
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
test("safety devices have independent visibility groups and streamers",()=>{
    const {model,metadata,restraints}=fixture();
    const group=model.nodes.find(node=>node.name==="Lovis_Restraint_Equipment");
    const names=group.children.map(index=>model.nodes[index].name);
    for(const name of ["Gust_lock_aileron_left","Gust_lock_aileron_right","Gust_lock_elevator_left",
        "Gust_lock_elevator_right","Gust_lock_rudder"])
        assert.ok(names.includes(name),name);
    assert.equal(names.filter(name=>/^Gust_lock_[a-z]+(_left|_right)?$/.test(name)).length,5);
    const nodeNames=model.nodes.map(node=>node.name);
    for (const [groupName,expected] of [
        ["Lovis_Pitot_Covers",["Pitot_cover_upper","Pitot_cover_lower"]],
        ["Lovis_Yoke_Bungee",["Yoke_bungee","Yoke_bungee_hooks"]],
        ["Lovis_Gear_Pins",["Gear_pin_left","Gear_pin_right"]]
    ]) {
        const children=model.nodes.find(node=>node.name===groupName).children.map(index=>model.nodes[index].name);
        for (const name of expected) assert.ok(children.includes(name),name);
    }
    assert.equal(nodeNames.filter(name=>/streamer/.test(name)).length,11,"Every external device carries a streamer");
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
    const flight=fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8");
    const datum=Number(/reference_datum_position\s*=\s*([-\d.]+)/i.exec(flight)[1]);
    const gearLon=Number(/^point\.1\s*=\s*1,\s*([-\d.]+)/mi.exec(flight)[1]);
    for (const side of ["left","right"]) {
        const pin=metadata.find(entry=>entry.name==="Gear_pin_"+side);
        const anchor=restraints.find(item=>item.name==="Gear_pin_"+side).point;
        const flag=metadata.find(entry=>entry.name==="Gear_pin_"+side+"_streamer");
        assert.ok(Math.abs(anchor[2]-((datum+gearLon-1+0.25)*0.3048-2*0.18))<1e-6,
            "Pin should be three inches forward of the previous position");
        assert.ok(Math.abs(Math.abs(anchor[0])-(9.761698*0.3048-0.18))<1e-6,
            "Each pin should be one length inboard of the original center");
        assert.ok(pin.max[2]-pin.min[2]>5*(pin.max[0]-pin.min[0]),"Pin should run fore-and-aft");
        assert.ok(Math.abs(flag.max[2]-pin.max[2])<0.005,"Streamer attaches to the forward pin end");
    }
    const cord=metadata.find(entry=>entry.name==="Yoke_bungee"), anchor=restraints.find(item=>item.name==="Yoke_bungee").point;
    assert.ok(cord.min[1]<anchor[1]-0.05,"Bungee cord should sag between the wheels");
    assert.ok(nodeNames.includes("Yoke_bungee_hooks"),"Bungee cord hooks onto the wheel rims");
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
        assert.ok(embedded.buffers.some(buffer=>/model\.Preheater[\\/]LovisPreheater-20261215\.bin$/.test(buffer.uri)),directory+" preheater buffer");
        const nodes=new Set(embedded.nodes.map(node=>node.name));
        for(const required of ["Lovis_Restraint_Equipment","Gust_lock_aileron_left","Pitot_cover_upper","Yoke_bungee_hooks"])
            assert.ok(nodes.has(required),directory+" is missing "+required);
    }
});
test("restraints stay visible and hold the appropriate controls when airborne",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const show=parse(restraintVisibility.replace(/&lt;/g,"<")), hold=parse(controlLockCode.replace(/&gt;/g,">"));
    const values={"L:Lovis_Gust_Locks_Installed":1,"A:SIM ON GROUND":1,"A:GROUND VELOCITY":0};
    assert.deepEqual(new Machine(values).execute(show).stack,[1]);
    const held=new Machine(values).execute(hold);
    assert.deepEqual(held.writes.map(write=>write[0]||write.name||write).map(String).sort().length,3);
    assert.deepEqual(new Machine({...values,"A:SIM ON GROUND":0}).execute(show).stack,[1]);
    assert.equal(new Machine({...values,"A:SIM ON GROUND":0}).execute(hold).writes.length,3);
    assert.deepEqual(new Machine({...values,"L:Lovis_Gust_Locks_Installed":0}).execute(show).stack,[0]);
    assert.deepEqual(new Machine({...values,"L:Lovis_Gust_Locks_Installed":0}).execute(hold).writes,[]);
    assert.equal(new Machine({...values,"L:Lovis_Gust_Locks_Installed":0,"L:Lovis_Yoke_Bungee_Installed":1}).execute(hold).writes.length,2);
    assert.ok(!/SWITCH_security/.test(restraintVisibility+controlLockCode),"Duckworks chocks must stay independent");
});
test("walkaround restraint clicks request grouped removal without bypassing the device guard",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const {model,components}=fixture();
    for(const [node,device] of [
        ["Gust_lock_aileron_left","Gust_Locks"],["Gust_lock_aileron_right","Gust_Locks"],
        ["Gust_lock_elevator_left","Gust_Locks"],["Gust_lock_elevator_right","Gust_Locks"],
        ["Gust_lock_rudder","Gust_Locks"],["Pitot_cover_upper","Pitot_Covers"],
        ["Pitot_cover_lower","Pitot_Covers"],["Gear_pin_left","Gear_Pins"],["Gear_pin_right","Gear_Pins"]
    ]) {
        assert.ok(model.nodes.some(entry=>entry.name===node));
        const component=components.find(entry=>entry.includes('ID="Lovis_Walkaround_'+node+'"'));
        assert.ok(component,node);
        const code=component.match(/<LEFT_SINGLE_CODE>([\s\S]*?)<\/LEFT_SINGLE_CODE>/)[1]
            .replace(/&gt;/g,">");
        const program=parse(code),installed="L:Lovis_"+device+"_Installed",request="L:Lovis_"+device+"_Request";
        const status="L:Lovis_"+device+"_Status";
        assert.match(component,/<TOOLTIPID>Remove (all|both|left|right) /);
        assert.deepEqual(new Machine({[installed]:1,[request]:0,[status]:1,"A:SIM ON GROUND":1}).execute(program).writes,
            [[request,2]]);
        assert.deepEqual(new Machine({[installed]:1,[request]:0,[status]:-1,"A:SIM ON GROUND":1}).execute(program).writes,[[request,2]]);
        assert.deepEqual(new Machine({[installed]:1,[request]:0,[status]:1,"A:SIM ON GROUND":0}).execute(program).writes,[]);
        assert.deepEqual(new Machine({[installed]:0,[request]:0,[status]:1}).execute(program).writes,[]);
        assert.deepEqual(new Machine({[installed]:1,[request]:1,[status]:1}).execute(program).writes,[]);
        assert.deepEqual(new Machine({[installed]:1,[request]:0,[status]:5}).execute(program).writes,[]);
    }
});
test("cooler plugs are solid independently visible pads with retained airborne visibility",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const {model,components,metadata,engines}=fixture();
    assert.ok(!components.some(component=>component.includes('ID="Lovis_Walkaround_Oil_cooler_plug_')),
        "walkaround interactions remain deferred; plugs are EFB-only");
    for(const id of [1,2]) {
        const group=model.nodes.find(node=>node.name==="Lovis_Oil_Cooler_Plug_"+id);
        const children=group.children.map(index=>model.nodes[index].name);
        for(const suffix of ["","_handle","_streamer"])
            assert.ok(children.includes("Oil_cooler_plug_"+id+suffix));
        const pad=metadata.find(entry=>entry.name==="Oil_cooler_plug_"+id);
        assert.ok(pad.max[2]-pad.min[2]>0.07,"plug must be solid, not a floating decal");
        assert.ok(pad.max[1]<engines[2-id][1],"plug belongs below the engine");
        assert.equal(Math.sign(pad.min[0]),id===1?1:-1,"plug must affect the engine on its actual side");
        const component=components.find(entry=>entry.includes('ID="Lovis_Restraint_Oil_Cooler_Plug_'+id+'"'));
        const program=parse(component.match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1]);
        const variable="L:Lovis_Oil_Cooler_Plug_"+id+"_Installed";
        assert.equal(new Machine({[variable]:1,"A:SIM ON GROUND":0}).execute(program).stack[0],1);
        assert.equal(new Machine({[variable]:0,"A:SIM ON GROUND":1}).execute(program).stack[0],0);
    }
});
test("cooler plugs tilt about their centres with round inserts, attached handles and hanging streamers",()=>{
    const {model,binary,restraints,metadata}=fixture(), coreDiameter=11*0.0254, faceDiameter=coreDiameter+0.036;
    const pointsFor=name=>{
        const node=model.nodes.find(entry=>entry.name===name);
        const accessor=model.accessors[model.meshes[node.mesh].primitives[0].attributes.POSITION];
        const view=model.bufferViews[accessor.bufferView];
        return Array.from({length:accessor.count},(_unused,vertex)=>
            [0,1,2].map(axis=>binary.readFloatLE(view.byteOffset+(accessor.byteOffset||0)+vertex*view.byteStride+axis*4)));
    };
    for(const id of [1,2]) {
        const name="Oil_cooler_plug_"+id, points=pointsFor(name);
        const center=restraints.find(entry=>entry.name===name).point;
        const relative=point=>point.map((value,axis)=>value-center[axis]);
        const poles=points.filter(point=>Math.hypot(...relative(point))<coreDiameter/4)
            .sort((a,b)=>a[2]-b[2]);
        const normal=poles.at(-1).map((value,axis)=>value-poles[0][axis]);
        const length=Math.hypot(...normal), direction=normal.map(value=>value/length);
        assert.ok(direction[1]<-0.01 && direction[2]>0.9,"top must tilt forward while bottom tilts aft");
        const local=point=>{
            const [x,y,z]=relative(point);
            return [x,y*direction[2]-z*direction[1],y*direction[1]+z*direction[2]];
        };
        const localPoints=points.map(local);
        for(const axis of [0,1]) {
            const values=localPoints.map(point=>point[axis]);
            assert.ok(Math.abs(Math.max(...values)-Math.min(...values)-faceDiameter)<1e-5,
                "rotation about the centre must preserve the sealing face diameter");
        }
        const angles={front:new Set(),back:new Set()};
        for(const [x,y,z] of localPoints) {
            const radius=Math.hypot(x,y);
            if(radius<1e-5)continue;
            const back=z<0;
            const diameter=back?coreDiameter:faceDiameter;
            assert.ok(Math.abs(z-(back?-0.04:0.04))<1e-5,"rim planes must stay centred on the pivot");
            assert.ok(Math.abs(radius-diameter/2)<1e-5,"insert and face must retain their circular profiles");
            angles[back?"back":"front"].add(Math.atan2(y,x).toFixed(4));
        }
        for(const circle of Object.values(angles))
            assert.ok(circle.size>=32,"a smooth circular perimeter, not four sides or a beveled rectangle");
        assert.ok(pointsFor(name+"_handle").map(local).every(point=>Math.abs(point[1])<0.0081),
            "handle must rotate with the plug face");
        const flag=metadata.find(entry=>entry.name===name+"_streamer");
        assert.ok(Math.abs(flag.max[1]-flag.min[1]-0.75)<0.005,"streamer must hang rather than rotate rigidly");
    }
});
test("fuel walkaround drain markers and targets are absent while servicing remains available",()=>{
    const {model,components,graph}=fixture();
    const services=require("../src/maintenance/programs-template.json").metadata.serviceItems;
    assert.ok(!model.nodes.some(node=>node.name.startsWith("Lovis_Fuel_Drain")));
    assert.ok(!components.some(component=>component.includes('ID="Lovis_Walkaround_Fuel_')));
    assert.doesNotMatch(graph,/LOVIS_WALKAROUND_FUEL_/);
    assert.equal(services.filter(item=>/TANK SUMP|CARBURETOR STRAINER/.test(item.label)).length,6);
});
test("preflight graph covers each generated interaction without replacing existing manager configuration",()=>{
    const {graph,components}=fixture();
    const names=[...graph.matchAll(/^name = (.+)$/gm)].map(match=>match[1]);
    const links=[...graph.matchAll(/^mouserectLinked = (.+)$/gm)].map(match=>match[1]);
    const listed=/^nodes = (.+)$/m.exec(graph)[1].split(", ");
    assert.equal(names.length,11);
    assert.equal(new Set(names).size,names.length);
    assert.deepEqual(listed,names);
    assert.equal(links.length,names.length);
    for(const link of links) {
        assert.equal(link,link.toUpperCase(),"Graph links must match the runtime MouseRects component paths");
        const component=components.find(component=>/<Component ID="([^"]+)"/.exec(component)[1].toUpperCase()===link);
        assert.ok(component,link);
        const id=/<Component ID="([^"]+)"/.exec(component)[1];
        assert.ok(component.includes("<PART_ID>"+id+"</PART_ID>"),id+" must publish its highlight PartID");
    }
    assert.equal((graph.match(/^interactiveVolume = /gm)||[]).length,names.length);
    assert.equal((graph.match(/^interactionFile\.0 = /gm)||[]).length,names.length);
    const config=registerGraph("[VERSION]\nmajor = 1\n");
    assert.equal(registerGraph(config),config);
    assert.throws(()=>registerGraph("[interactionmgr.0]\ngraph = another.cfg\n"),/manual integration/);
});
test("the ENG 1 fire light toggles the bungee through the guarded owner in both variants",()=>{
    const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
    const xml=fs.readFileSync(path.join(__dirname,"..","ModelBehaviorDefs","LovisDC3","FireWarning.xml"),"utf8");
    const component=xml.match(/<Template Name="Lovis_Yoke_Bungee_Click">([\s\S]*?)<\/Template>/)[1];
    const code=component.match(/<LEFT_SINGLE_CODE>([\s\S]*?)<\/LEFT_SINGLE_CODE>/)[1].replace(/&gt;/g,">");
    for(const [installed,request] of [[1,2],[0,1]]){
        const values={"L:Lovis_Yoke_Bungee_Installed":installed,"L:Lovis_Yoke_Bungee_Status":1,"A:SIM ON GROUND":1};
        assert.deepEqual(new Machine(values).execute(parse(code)).writes,[["L:Lovis_Yoke_Bungee_Request",request]]);
        assert.deepEqual(new Machine({...values,"A:SIM ON GROUND":0}).execute(parse(code)).writes,[]);
        assert.deepEqual(new Machine({...values,"L:Lovis_Yoke_Bungee_Status":0}).execute(parse(code)).writes,[]);
        assert.deepEqual(new Machine({...values,"L:Lovis_Yoke_Bungee_Request":1}).execute(parse(code)).writes,[]);
    }
    for(const node of ["Lovis_Fire_Eng1","Lovis_Fire_Eng1_Bezel"])
        assert.ok(xml.includes("<NODE_ID>"+node+"</NODE_ID>"),node+" missing bungee interaction");
    for(const file of ["dc3_interior.xml","dc3_interior_retrofit.xml"])
        assert.match(fs.readFileSync(path.join(aircraft,"model.common",file),"utf8"),/Lovis_Fire_Warning_Panel/);
    for(const [directory,name] of [["PaxLeftDoor","dc3PAXL"],["Cargo","dc3_Cargo"],["PaxCargo","dc3_PaxCargo"],
        ["PaxRightDoor","dc3PAXR"],["PaxLeftDoorMOD","dc3PAXL"],["cargoMOD","dc3_Cargo"],["PaxCargoMOD","dc3_PaxCargo"]]){
        const model=JSON.parse(fs.readFileSync(path.join(aircraft,"model."+directory,name+"_interior_LOD00.gltf"),"utf8"));
        for(const node of ["Lovis_Fire_Eng1","Lovis_Fire_Eng1_Bezel"])
            assert.equal(model.nodes.filter(entry=>entry.name===node && entry.mesh!==undefined).length,1,directory+" "+node);
    }
});
