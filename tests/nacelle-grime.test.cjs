"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {build,write,levels,aircraftName}=require("../tools/Build-NacelleGrimeTest.cjs");
const attachment=require("../tools/Build-GrimeAttachmentTest.cjs");
const {parse,Machine}=require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
const aircraft=path.join(__dirname,"..","SimObjects","Airplanes","lovis-dc3");
const engine=fs.readFileSync(path.join(aircraft,"engines.cfg"),"utf8");
const flight=fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8");

test("native grime probe uses independent Version 2 dirt behaviors with no simulator writes",()=>{
    const {xml,model}=build(engine,flight);
    assert.match(xml,/<Behaviors Version="2">/);
    assert.match(xml,/ASOBO_EX1\\Index\.xml/);
    assert.match(xml,/ASOBO_EX1\\DefaultConfig\.xml/);
    assert.doesNotMatch(xml,/&gt;|>L:|>K:|>A:|UPDATE_CODE|IncludeBase|MergeModel|Asobo\\/);
    const components=[...xml.matchAll(/<Component ID="([^"]+)" Node="([^"]+)">([\s\S]*?)<\/Component>/g)];
    assert.equal(components.length,9);
    for(const [,id,node,body] of components) {
        const name=/<NODE_ID>([^<]+)<\/NODE_ID>/.exec(body)[1];
        assert.equal(node,name,"Native visibility must bind to the mesh node, not an unbound parent");
        assert.equal(model.nodes.filter(node=>node.name===name).length,1,id);
        assert.match(body,/<TYPE>LEAKS<\/TYPE>/);
        assert.match(body,/<UseTemplate Name="ASOBO_ET_COMMON_Dirt_Template">/);
        if(["Lovis_Grime_Native_Leaks","Lovis_Grime_Front_Mist",
            "Lovis_Grime_Exhaust_Soot"].includes(name)) assert.doesNotMatch(body,/GET_DIRT_LEVEL/);
        else if(name==="Lovis_Grime_Heavy_Leaks") assert.match(body,/A:LEAKS DIRT PCT/);
        else assert.equal(Number(/<GET_DIRT_LEVEL>([^<]+)<\/GET_DIRT_LEVEL>/.exec(body)[1]),
            Number(name.split("_").at(-1))/100);
    }
    assert.deepEqual(levels,[0,0.25,0.5,0.75,1]);
});
test("probe geometry is bounded, deterministic and actually contains feathered stain alpha",()=>{
    const {model,binary,center}=build(engine,flight);
    assert.deepEqual(build(engine,flight).binary,binary);
    assert.equal(model.buffers[0].byteLength,binary.length);
    let triangles=0;
    for(const mesh of model.meshes) {
        const primitive=mesh.primitives[0],position=model.accessors[primitive.attributes.POSITION];
        const indices=model.accessors[primitive.indices],view=model.bufferViews[indices.bufferView];
        triangles+=indices.count/3;
        for(let i=0;i<indices.count;i++)
            assert.ok(binary.readUInt16LE(view.byteOffset+i*2)<position.count,mesh.name);
        assert.ok(position.min.every((value,axis)=>Number.isFinite(value) && value<=position.max[axis]));
    }
    assert.ok(triangles<5000);
    for(const view of model.bufferViews) {
        assert.equal(view.byteOffset%4,0);
        assert.ok(view.byteOffset+view.byteLength<=binary.length);
    }
    const stain=model.meshes.find(mesh=>mesh.name==="Lovis_Grime_Native_Leaks").primitives[0];
    const colors=model.accessors[stain.attributes.COLOR_0],view=model.bufferViews[colors.bufferView];
    const alphas=Array.from({length:colors.count},(_,i)=>
        binary.readUInt16LE(view.byteOffset+colors.byteOffset+i*view.byteStride+6));
    assert.ok(alphas.includes(0),"Stain has no transparent feathered boundary");
    assert.ok(alphas.some(value=>value>0 && value<0x3c00),"Stain has no intermediate alpha");
    assert.equal(model.materials[stain.material].extensions.ASOBO_material_blend_gbuffer.baseColorBlendFactor,1);
    const board=model.meshes.find(mesh=>mesh.name==="Lovis_Grime_Reference_Board").primitives[0];
    assert.ok(model.accessors[board.attributes.POSITION].max[0]<center[0]-1,
        "Independent opacity reference is not clear of the estimated nacelle");
    assert.throws(()=>build("",flight),/Missing test engine/);
    assert.throws(()=>build(engine,""),/Missing test engine/);
});
test("oil streaks use varied starting points rather than evenly aligned bands",()=>{
    const {model,binary}=build(engine,flight);
    const primitive=model.meshes.find(mesh=>mesh.name==="Lovis_Grime_Native_Leaks").primitives[0];
    const position=model.accessors[primitive.attributes.POSITION],view=model.bufferViews[position.bufferView];
    const starts=new Set();
    for(let streak=0;streak<18;streak++) {
        const index=streak*12*4*4;
        starts.add(binary.readFloatLE(view.byteOffset+position.byteOffset+index*view.byteStride+8).toFixed(3));
    }
    assert.ok(starts.size>=10,"Oil streaks must not all begin at the same seam");
});
test("oil covers both flanks without a fixed underside cooler trail",()=>{
    const {model,center}=build(engine,flight);
    const get=name=>{
        const mesh=model.meshes.find(item=>item.name===name);
        assert.ok(mesh,name);
        const primitive=mesh.primitives[0];
        return {position:model.accessors[primitive.attributes.POSITION],material:model.materials[primitive.material]};
    };
    const front=get("Lovis_Grime_Front_Mist"),heavy=get("Lovis_Grime_Heavy_Leaks");
    const soot=get("Lovis_Grime_Exhaust_Soot");
    assert.ok(front.position.max[2]>center[2],"Front mist must reach forward of the engine center");
    assert.ok(front.position.min[0]<center[0]-0.4 && front.position.max[0]>center[0]+0.4,
        "Front mist must cover both nacelle sides");
    assert.ok(heavy.position.min[0]<center[0]-0.4 && heavy.position.max[0]>center[0]+0.4,
        "Heavy buildup must cover both nacelle sides");
    assert.ok(heavy.position.min[1]>center[1]-0.68,"Buildup extends into the open gear area");
    assert.ok(!model.meshes.some(item=>item.name==="Lovis_Grime_Cooler_Trail"));
    assert.ok(soot.position.max[0]<center[0]-0.4,"Soot must be on the outboard side");
    assert.ok(soot.position.min[2]<center[2]-2.9,"Soot must trail aft");
    assert.notEqual(soot.material.name,front.material.name);
    assert.equal(soot.material.extensions.ASOBO_material_blend_gbuffer.baseColorBlendFactor,1);
});
test("radial oil staining covers the lower aft nacelle and reserves broad buildup for higher levels",()=>{
    const {model,binary,xml,center}=build(engine,flight);
    function coverage(name) {
        const primitive=model.meshes.find(mesh=>mesh.name===name).primitives[0];
        const position=model.accessors[primitive.attributes.POSITION],view=model.bufferViews[position.bufferView];
        const point=index=>[0,1,2].map(axis=>
            binary.readFloatLE(view.byteOffset+position.byteOffset+index*view.byteStride+axis*4));
        let area=0;
        for(let index=0;index<position.count;index+=4) {
            const points=[0,1,2,3].map(offset=>point(index+offset));
            for(const [a,b,c] of [[0,1,2],[0,2,3]]) {
                const u=points[b].map((value,axis)=>value-points[a][axis]);
                const v=points[c].map((value,axis)=>value-points[a][axis]);
                area+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
            }
        }
        assert.ok(position.max[2]<=center[2]-1.09,"Stain remains too close to the front cowling");
        assert.ok(position.max[2]-position.min[2]>=1.8,"Stain has insufficient aft trail");
        assert.ok(position.max[1]-position.min[1]>0.55,"Stain does not cover the lower nacelle sides");
        return area;
    }
    assert.ok(coverage("Lovis_Grime_Native_Leaks")>0.6,"Core streak area remains too sparse");
    assert.ok(coverage("Lovis_Grime_Heavy_Leaks")>2,"Full-level buildup lacks broad coverage");
    const body=/<Component ID="Lovis_Grime_Heavy_Leaks_Behavior"[\s\S]*?<\/Component>/.exec(xml)[0];
    const program=parse(/<GET_DIRT_LEVEL>([^<]+)<\/GET_DIRT_LEVEL>/.exec(body)[1]);
    for(const [level,expected] of [[0,0],[0.1,0],[0.25,0],[0.5,1/3],[0.75,2/3],[1,1],[1.5,1]]) {
        const machine=new Machine({"A:LEAKS DIRT PCT":level});
        machine.execute(program);
        assert.equal(machine.stack.length,1);
        assert.ok(Math.abs(machine.stack[0]-expected)<1e-10,"Incorrect heavy-oil visibility at "+level);
        assert.deepEqual(machine.writes,[]);
    }
});
test("isolated package never overwrites source, shares production paths, or loads maintenance gauges",t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),"lovis-grime-test-"));
    t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
    const installed=path.join(temp,"installed-lovis"),output=path.join(temp,"probe");
    const base=path.join(installed,"SimObjects","Airplanes","lovis-dc3");
    const cargo=path.join(installed,"SimObjects","Airplanes","lovis-dc3-cargo");
    fs.mkdirSync(base,{recursive:true});fs.mkdirSync(cargo,{recursive:true});
    fs.writeFileSync(path.join(base,"engines.cfg"),engine);
    fs.writeFileSync(path.join(base,"flight_model.cfg"),flight);
    fs.writeFileSync(path.join(cargo,"aircraft.cfg"),"unchanged cargo configuration");
    fs.mkdirSync(path.join(cargo,"texture.Lovis"));
    const texture="[fltsim]\nfallback.1=..\\..\\douglas-dc3\\texture\n";
    fs.writeFileSync(path.join(cargo,"texture.Lovis","texture.cfg"),texture);
    const hash=()=>crypto.createHash("sha256").update(fs.readFileSync(path.join(cargo,"aircraft.cfg"))).digest("hex");
    const before=hash(),result=write(output,installed);
    assert.equal(hash(),before);
    const layout=JSON.parse(fs.readFileSync(path.join(output,"layout.json"),"utf8"));
    assert.equal(result.files,layout.content.length+2);
    for(const entry of layout.content) {
        assert.ok(!entry.path.startsWith("SimObjects/") ||
            entry.path.startsWith("SimObjects/Airplanes/"+aircraftName+"/"),entry.path);
        assert.equal(fs.statSync(path.join(output,...entry.path.split("/"))).size,entry.size);
    }
    const directory=path.join(output,"SimObjects","Airplanes",aircraftName);
    const config=fs.readFileSync(path.join(directory,"model.GrimeTest","model.cfg"),"utf8");
    assert.match(config,/normal=\.\.\\\.\.\\douglas-dc3-livery-oledusty\\model\.cargostd\\dc3_Cargo\.xml/);
    assert.match(config,/withExterior_showInterior_hideFirstLod=false/);
    assert.doesNotMatch(config,/MergeModel|AttachModel/);
    assert.equal(fs.readFileSync(path.join(directory,"panel.NoMaintenance","panel.cfg"),"utf8"),"[Window Titles]\n");
    const variation=fs.readFileSync(path.join(directory,"aircraft.cfg"),"utf8");
    assert.match(variation,/panel="NoMaintenance"/);
    assert.match(variation,/VISUAL TEST ONLY/);
    assert.match(variation,/base_container=\.\.\\lovis-dc3-cargo/);
    assert.equal(fs.readFileSync(path.join(directory,"texture.Test","texture.cfg"),"utf8"),texture);
    assert.throws(()=>write(output,installed),/Destination already exists/);
    assert.throws(()=>write(installed,installed),/Destination already exists/);
    const instructions=fs.readFileSync(path.join(output,"TEST-INSTRUCTIONS.txt"),"utf8");
    assert.match(instructions,/Do not start, taxi or fly/);
    assert.match(instructions,/NOT PROVEN: automatic accumulation/);
    assert.match(instructions,/RIGHT OUTBOARD/);
    assert.match(instructions,/All use the same LEAKS slider/);
    assert.match(instructions,/fixed\s+underside and cooler trail have been removed/);
    assert.match(instructions,/Restart MSFS/);
});
test("attachment probe provides independent additional grime layers without changing R5",()=>{
    const original=build(engine,flight),probe=build(engine,flight,{additionalGrime:true,surfaceFitGuide:true});
    for(const name of ["Lovis_Grime_Native_Leaks","Lovis_Grime_Heavy_Leaks",
        "Lovis_Grime_Front_Mist","Lovis_Grime_Exhaust_Soot"]) {
        const mesh=original.model.meshes.find(item=>item.name===name);
        const added=probe.model.meshes.find(item=>item.name===name);
        assert.deepEqual(added,mesh,name);
        for(const accessorIndex of [...Object.values(mesh.primitives[0].attributes),mesh.primitives[0].indices]) {
            const view=original.model.bufferViews[original.model.accessors[accessorIndex].bufferView];
            assert.deepEqual(probe.binary.subarray(view.byteOffset,view.byteOffset+view.byteLength),
                original.binary.subarray(view.byteOffset,view.byteOffset+view.byteLength),name);
        }
    }
    for(const type of ["REGULAR","RUNWAY","MUD","DUST"]) {
        const name="Lovis_Grime_Test_"+type;
        assert.equal(original.model.nodes.filter(node=>node.name===name).length,0);
        assert.equal(probe.model.nodes.filter(node=>node.name===name).length,1);
        const mesh=probe.model.meshes.find(item=>item.name===name);
        const position=probe.model.accessors[mesh.primitives[0].attributes.POSITION];
        const colors=probe.model.accessors[mesh.primitives[0].attributes.COLOR_0];
        const view=probe.model.bufferViews[colors.bufferView];
        let maxAlpha=0;
        for(let i=0;i<colors.count;i++)
            maxAlpha=Math.max(maxAlpha,probe.binary.readUInt16LE(view.byteOffset+colors.byteOffset+i*view.byteStride+6));
        assert.ok(maxAlpha>=0x3800,type+" has insufficient maximum vertex opacity for a visible probe");
        assert.ok(position.min[0]>=probe.center[0]-1.401 && position.min[0]<probe.center[0]-1.39 &&
            position.max[0]<=probe.center[0]-0.949,
            type+" must stay on the measured outboard-wing panel, clear of the gear opening");
        assert.ok(position.min[1]>-1.21 && position.max[1]<-1.04,
            type+" no longer follows the measured underside height range");
        const normals=probe.model.accessors[mesh.primitives[0].attributes.NORMAL];
        const normalView=probe.model.bufferViews[normals.bufferView];
        for(let i=0;i<normals.count;i++)
            assert.ok(probe.binary.readInt8(normalView.byteOffset+normals.byteOffset+i*normalView.byteStride+1)<-120,
                type+" needs downward-facing wing normals, not radial nacelle normals");
        const wheelStation=Number(/^point\.1\s*=\s*1\s*,\s*([-\d.]+)/mi.exec(flight)[1]);
        const datum=Number(/^reference_datum_position\s*=\s*([-\d.]+)/mi.exec(flight)[1]);
        const wheelZ=(wheelStation+datum)*0.3048;
        assert.ok(Math.abs(position.max[2]-(wheelZ-0.1))<1e-6,type+" is not anchored behind the main wheel");
        if(type==="MUD" || type==="RUNWAY") {
            let clearInterior=0,paintedInterior=0;
            for(let i=0;i<colors.count;i++) {
                const alpha=probe.binary.readUInt16LE(view.byteOffset+colors.byteOffset+i*view.byteStride+6);
                const pview=probe.model.bufferViews[position.bufferView];
                const z=probe.binary.readFloatLE(pview.byteOffset+position.byteOffset+i*pview.byteStride+8);
                if(z<position.max[2]-0.2 && z>position.min[2]+0.2) {
                    if(alpha===0)clearInterior++;
                    if(alpha>=0x3800)paintedInterior++;
                }
            }
            assert.ok(clearInterior>colors.count*0.1,type+" needs gaps between splashes");
            assert.ok(paintedInterior>colors.count*0.01,type+" needs visible splash interiors");
        }
        const component=new RegExp(`<Component ID="${name}_Behavior" Node="${name}">([\\s\\S]*?)<\\/Component>`).exec(probe.xml);
        assert.ok(component,type);
        assert.match(component[1],new RegExp(`<TYPE>${type}</TYPE>`));
        assert.doesNotMatch(component[1],/<GET_DIRT_LEVEL>/);
        const reference="Lovis_Grime_Slider_Reference_"+type;
        const refBody=new RegExp(`<Component ID="${reference}_Behavior" Node="${reference}">([\\s\\S]*?)<\\/Component>`).exec(probe.xml);
        assert.ok(refBody,type+" diagnostic square");
        assert.match(refBody[1],new RegExp(`<TYPE>${type}</TYPE>`));
        assert.doesNotMatch(refBody[1],/<GET_DIRT_LEVEL>/);
    }
    assert.match(probe.xml,/<Behaviors Version="2">/);
    assert.doesNotMatch(probe.xml,/>L:|>K:|UPDATE_CODE/);
});
test("wheel-spray placement follows wheel station changes without moving accepted oil",()=>{
    const changed=flight.replace(/^(point\.1\s*=\s*1\s*,\s*)([-\d.]+)/mi,
        (_,prefix,station)=>prefix+(Number(station)-1));
    const before=build(engine,flight,{additionalGrime:true}),after=build(engine,changed,{additionalGrime:true});
    const bounds=(result,name)=>{
        const mesh=result.model.meshes.find(item=>item.name===name);
        return result.model.accessors[mesh.primitives[0].attributes.POSITION];
    };
    for(const type of ["REGULAR","RUNWAY","MUD","DUST"]) {
        const name="Lovis_Grime_Test_"+type;
        for(const edge of ["min","max"])
            assert.ok(Math.abs(bounds(after,name)[edge][2]-bounds(before,name)[edge][2]+0.3048)<1e-8,type);
    }
    assert.deepEqual(bounds(after,"Lovis_Grime_Native_Leaks"),bounds(before,"Lovis_Grime_Native_Leaks"));
    assert.throws(()=>build(engine,flight.replace(/^point\.1\s*=.*$/mi,""),{additionalGrime:true}),
        /Missing main-wheel contact point/);
});
test("optional surface-fit rulers cross the estimated skin without dirt bindings",()=>{
    const plain=build(engine,flight,{additionalGrime:true});
    const guided=build(engine,flight,{additionalGrime:true,surfaceFitGuide:true});
    assert.ok(!plain.model.nodes.some(node=>node.name.startsWith("Lovis_Grime_Fit_")));
    const rulers=guided.model.meshes.filter(mesh=>mesh.name.startsWith("Lovis_Grime_Fit_"));
    assert.equal(rulers.length,9);
    for(const mesh of rulers) {
        const bounds=guided.model.accessors[mesh.primitives[0].attributes.POSITION];
        assert.ok(bounds.min[0]<guided.center[0]-1 && bounds.max[0]>guided.center[0]);
        assert.ok(bounds.min[2]<0 && bounds.max[2]>1);
        assert.doesNotMatch(guided.xml,new RegExp(mesh.name));
    }
    const ticks=rulers.find(mesh=>mesh.name==="Lovis_Grime_Fit_Stations");
    const height=guided.model.accessors[ticks.primitives[0].attributes.POSITION];
    assert.ok(height.min[1]<guided.center[1]-0.6 && height.max[1]>guided.center[1]+0.4);
    for(const mesh of plain.model.meshes) {
        const added=guided.model.meshes.find(item=>item.name===mesh.name);
        for(const [attribute,index] of Object.entries(mesh.primitives[0].attributes)) {
            const original=plain.model.accessors[index];
            const updated=guided.model.accessors[added.primitives[0].attributes[attribute]];
            const originalView=plain.model.bufferViews[original.bufferView];
            const updatedView=guided.model.bufferViews[updated.bufferView];
            assert.deepEqual(guided.binary.subarray(updatedView.byteOffset,updatedView.byteOffset+updatedView.byteLength),
                plain.binary.subarray(originalView.byteOffset,originalView.byteOffset+originalView.byteLength),mesh.name);
        }
    }
});
test("attachment probe retains a legacy cockpit and isolates the Version 2 model",t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),"lovis-grime-attachment-"));
    t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
    const repo=path.join(__dirname,".."),output=path.join(temp,"probe");
    const result=attachment.write(output,repo);
    const model=path.join(output,"SimObjects","Airplanes","lovis-dc3-grime-attachment-test","model.GrimeAttachmentTest");
    const cockpit=fs.readFileSync(path.join(model,"GrimeAttachmentCockpit.xml"),"utf8");
    assert.match(cockpit,/<Behaviors>/);
    assert.doesNotMatch(cockpit,/ASOBO_EX1|<Behaviors Version="2">/);
    assert.match(cockpit,/<AttachModel id="LovisGrimeAttachmentProbe"\/>/);
    assert.match(cockpit,/<AttachToNode>Lovis_Ground_Equipment<\/AttachToNode>/);
    assert.match(cockpit,/<Model>LovisNacelleGrimeTestR5\.xml<\/Model>/);
    assert.match(cockpit,/IncludeBase RelativeFile="\.\.\\\.\.\\lovis-dc3\\model\.common\\dc3_interior\.xml"/);
    assert.match(fs.readFileSync(path.join(model,"LovisNacelleGrimeTestR5.xml"),"utf8"),/<Behaviors Version="2">/);
    const cfg=fs.readFileSync(path.join(output,"SimObjects","Airplanes","lovis-dc3-grime-attachment-test","aircraft.cfg"),"utf8");
    assert.match(cfg,/panel="NoMaintenance"/);
    const layout=JSON.parse(fs.readFileSync(path.join(output,"layout.json"),"utf8"));
    assert.equal(layout.content.length,result.files-2);
    for(const entry of layout.content)
        assert.equal(fs.statSync(path.join(output,...entry.path.split("/"))).size,entry.size);
    assert.throws(()=>attachment.write(output,repo),/Destination already exists/);
    assert.throws(()=>attachment.cockpitXml("<ModelInfo/>",{scenes:[{nodes:[]}],nodes:[]}),/ground equipment root/);
});
