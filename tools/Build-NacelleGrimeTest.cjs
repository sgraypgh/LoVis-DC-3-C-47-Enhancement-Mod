"use strict";
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const aircraftName="lovis-dc3-nacelle-grime-test";
const packageName="lovis-dc3-nacelle-grime-visual-test";
const levels=[0,0.25,0.5,0.75,1];
const stem="LovisNacelleGrimeTestR5";

function half(value) {
    assert.ok(Number.isFinite(value) && value>=0 && value<=1,"Invalid vertex color or UV");
    if(value===0) return 0;
    if(value<2**-14) return Math.round(value*2**24);
    const exponent=Math.floor(Math.log2(value));
    return ((exponent+15)<<10)+Math.round((value/2**exponent-1)*1024);
}
function build(engineConfig,flightConfig,options={}) {
    const engine=/^Engine\.0\s*=\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)/mi.exec(engineConfig);
    const datum=/^reference_datum_position\s*=\s*([-\d.]+)/mi.exec(flightConfig);
    assert.ok(engine && datum,"Missing test engine position or aircraft datum");
    const ft=0.3048, center=[Number(engine[2])*ft,Number(engine[3])*ft+0.40,
        (Number(datum[1])+Number(engine[1]))*ft-0.25];
    assert.ok(center.every(Number.isFinite) && center[0]<0,"Expected a finite negative-X nacelle position");
    const model={
        asset:{version:"2.0",generator:"LoVis isolated native nacelle grime visual test"},
        scene:0,scenes:[{nodes:[0]}],nodes:[{name:"Lovis_Grime_Test",children:[]}],
        meshes:[],buffers:[],bufferViews:[],accessors:[],
        extensionsUsed:["ASOBO_asset_optimized","ASOBO_material_blend_gbuffer"],
        materials:[
            {name:"Test oil stain",alphaMode:"BLEND",doubleSided:true,
                pbrMetallicRoughness:{baseColorFactor:[0.055,0.028,0.012,0.9],metallicFactor:0,roughnessFactor:0.35},
                extensions:{ASOBO_material_blend_gbuffer:{baseColorBlendFactor:1,metallicBlendFactor:0,
                    roughnessBlendFactor:0,normalBlendFactor:0,occlusionBlendFactor:0,emissiveBlendFactor:0}}},
            {name:"Opacity reference board",doubleSided:true,
                pbrMetallicRoughness:{baseColorFactor:[0.85,0.85,0.85,1],metallicFactor:0,roughnessFactor:1}},
            {name:"Opacity reference ink",alphaMode:"BLEND",doubleSided:true,
                pbrMetallicRoughness:{baseColorFactor:[0,0,0,1],metallicFactor:0,roughnessFactor:1}},
            {name:"Test exhaust soot",alphaMode:"BLEND",doubleSided:true,
                pbrMetallicRoughness:{baseColorFactor:[0.025,0.023,0.022,0.8],metallicFactor:0,roughnessFactor:1},
                extensions:{ASOBO_material_blend_gbuffer:{baseColorBlendFactor:1,metallicBlendFactor:0,
                    roughnessBlendFactor:0,normalBlendFactor:0,occlusionBlendFactor:0,emissiveBlendFactor:0}}}
        ]
    };
    const chunks=[],bounds=[],components=[];
    let length=0;
    function mesh(name,quads,material) {
        const vertices=Buffer.alloc(quads.length*4*36), indices=Buffer.alloc(quads.length*6*2);
        const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
        for(const [q,quad] of quads.entries()) {
            for(const [v,vertex] of quad.entries()) {
                const offset=(q*4+v)*36;
                vertex.position.forEach((value,axis)=>{
                    assert.ok(Number.isFinite(value),"Non-finite test vertex");
                    vertices.writeFloatLE(value,offset+axis*4);
                    min[axis]=Math.min(min[axis],value);max[axis]=Math.max(max[axis],value);
                });
                [0,0,127,-127].forEach((value,axis)=>vertices.writeInt8(value,offset+12+axis));
                [...vertex.normal,1].forEach((value,axis)=>vertices.writeInt8(Math.round(value*127),offset+16+axis));
                for(const uvOffset of [20,24]) {
                    vertices.writeUInt16LE(half(v===1 || v===2?1:0),offset+uvOffset);
                    vertices.writeUInt16LE(half(v>=2?1:0),offset+uvOffset+2);
                }
                for(let axis=0;axis<4;axis++)
                    vertices.writeUInt16LE(half(axis===3?vertex.alpha:1),offset+28+axis*2);
            }
            [0,2,1,0,3,2].forEach((value,index)=>indices.writeUInt16LE(q*4+value,(q*6+index)*2));
        }
        assert.ok(quads.length*4<65536,"Test mesh exceeds 16-bit index range");
        const view=model.bufferViews.length;
        model.bufferViews.push({buffer:0,byteOffset:length,byteLength:vertices.length,byteStride:36,target:34962});
        chunks.push(vertices);length+=vertices.length;
        const attributes={};
        for(const [attribute,offset,type,componentType,extra] of [
            ["POSITION",0,"VEC3",5126,{min,max}],["TANGENT",12,"VEC4",5120,{}],
            ["NORMAL",16,"VEC4",5120,{}],["TEXCOORD_0",20,"VEC2",5122,{}],
            ["TEXCOORD_1",24,"VEC2",5122,{}],["COLOR_0",28,"VEC4",5123,{}]
        ]) {
            attributes[attribute]=model.accessors.length;
            model.accessors.push({bufferView:view,byteOffset:offset,componentType,count:quads.length*4,type,...extra});
        }
        const indexView=model.bufferViews.length;
        model.bufferViews.push({buffer:0,byteOffset:length,byteLength:indices.length,target:34963});
        chunks.push(indices);length+=indices.length;
        const indexAccessor=model.accessors.length;
        model.accessors.push({bufferView:indexView,componentType:5123,count:quads.length*6,type:"SCALAR"});
        const node=model.nodes.length;
        model.nodes[0].children.push(node);
        model.nodes.push({name,mesh:model.meshes.length});
        model.meshes.push({name,primitives:[{attributes,indices:indexAccessor,material,mode:4,
            extras:{ASOBO_primitive:{PrimitiveCount:quads.length*2,VertexType:"VTX",VertexVersion:2}}}]});
        bounds.push({min,max});
    }
    function dirt(name,code,type="LEAKS") {
        components.push(`    <Component ID="${name}_Behavior" Node="${name}">
      <UseTemplate Name="ASOBO_ET_COMMON_Dirt_Template">
        <NODE_ID>${name}</NODE_ID>
        <TYPE>${type}</TYPE>${code===undefined?"":`\n        <GET_DIRT_LEVEL>${code}</GET_DIRT_LEVEL>`}
      </UseTemplate>
    </Component>`);
    }
    // Estimated metal-surface fit, not a measurement of the encrypted exterior.
    // Keep a separate floating reference board so a bad fit cannot masquerade as an opacity failure.
    const stain=[];
    const sideAngle=(angle,side)=>side===0?angle:-Math.PI-angle;
    for(let side=0;side<2;side++) for(let streak=0;streak<18;streak++) {
        const theta=-0.82+streak*0.049+0.009*Math.sin(streak*4.7+side);
        const width=0.035+(streak%4)*0.012;
        const start=center[2]-1.10-((streak*7)%11)*0.035, span=1.35+((streak*5)%8)*0.075;
        const point=(row,column)=>{
            const t=row/12, across=column/4;
            const a=sideAngle(theta+(across-0.5)*width*(1-0.45*t)+0.008*Math.sin(t*6+streak),side);
            const strength=0.5+0.08*((streak*3)%6);
            return surface(start-t*span,a,
                Math.sin(Math.PI*across)*Math.min(1,t*5)*Math.min(1,(1-t)*4)*strength,0.002);
        };
        for(let row=0;row<12;row++) for(let column=0;column<4;column++)
            stain.push([point(row,column),point(row+1,column),point(row+1,column+1),point(row,column+1)]);
    }
    mesh("Lovis_Grime_Native_Leaks",stain,0);
    dirt("Lovis_Grime_Native_Leaks");
    function surface(z,a,alpha,offset=0) {
        const radius=0.79+0.02*(center[2]-1.10-z)+offset;
        return {position:[center[0]-radius*Math.cos(a),center[1]+radius*Math.sin(a),z],
            normal:[-Math.cos(a),Math.sin(a),0],alpha};
    }
    const wash=[],washPoint=(row,column,side)=>{
        const t=row/8,across=column/8;
        const a=sideAngle(-0.88+across*1.0+0.015*Math.sin(t*11),side);
        const alpha=Math.sin(Math.PI*across)**0.8*Math.min(1,t*4)*Math.min(1,(1-t)*4)*
            (0.35+0.12*Math.sin(across*12+t*5)**2);
        return surface(center[2]-1.10-t*1.85,a,alpha);
    };
    for(let side=0;side<2;side++) for(let row=0;row<8;row++) for(let column=0;column<8;column++)
        wash.push([washPoint(row,column,side),washPoint(row+1,column,side),
            washPoint(row+1,column+1,side),washPoint(row,column+1,side)]);
    mesh("Lovis_Grime_Heavy_Leaks",wash,0);
    dirt("Lovis_Grime_Heavy_Leaks","(A:LEAKS DIRT PCT, Percent over 100) 0.25 - 0 max 0.75 / 1 min");
    function trail(name,start,length,angle,width,material,opacity,bothSides=false) {
        const quads=[];
        const point=(row,column,side)=>{
            const t=row/8,across=column/4;
            const a=sideAngle(angle+(across-0.5)*width*(1-0.45*t),side);
            const alpha=opacity*Math.sin(Math.PI*across)*Math.min(1,t*8)*Math.min(1,(1-t)*4);
            return surface(center[2]+start-t*length,a,alpha,0.004);
        };
        for(let side=0;side<(bothSides?2:1);side++) for(let row=0;row<8;row++) for(let column=0;column<4;column++)
            quads.push([point(row,column,side),point(row+1,column,side),
                point(row+1,column+1,side),point(row,column+1,side)]);
        mesh(name,quads,material);
        dirt(name);
    }
    // Estimated nacelle surfaces: stock geometry and exhaust attachment are unavailable.
    trail("Lovis_Grime_Front_Mist",0.30,1.15,0.10,1.40,0,0.6,true);
    trail("Lovis_Grime_Exhaust_Soot",-0.95,2.0,-0.65,0.65,3,0.9);
    if(options.additionalGrime) {
        const contact=/^point\.1\s*=\s*1\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)/mi.exec(flightConfig);
        assert.ok(contact,"Missing main-wheel contact point for spray placement");
        const wheelZ=(Number(datum[1])+Number(contact[1]))*ft;
        assert.ok(Number.isFinite(wheelZ) && Math.abs(Number(contact[2])*ft-center[0])<0.5,
            "Main-wheel contact point does not match the test nacelle");
        const sprayStart=wheelZ-0.10,sprayLength=1.35;
        // Approximate skin intersections from the pilot's December 11 fit-grid image.
        // Columns: distance aft of wheel, outer-wing Y, nacelle-side wing Y (0.6 m inboard).
        const wingSkin=[
            [0,-1.03,-1.11],[0.25,-1.08,-1.16],[0.5,-1.11,-1.19],
            [0.75,-1.13,-1.20],[1,-1.135,-1.21],[1.25,-1.13,-1.20],[1.5,-1.125,-1.19]
        ];
        const layers=[
            {type:"REGULAR",color:[0.20,0.15,0.10,0.90],strength:0.90,offset:0.002},
            {type:"RUNWAY",color:[0.10,0.08,0.06,0.95],strength:0.95,offset:0.003},
            {type:"MUD",color:[0.22,0.13,0.065,1],strength:1,offset:0.004},
            {type:"DUST",color:[0.68,0.55,0.38,0.90],strength:0.80,offset:0.005}
        ];
        for(const layer of layers) {
            const material=model.materials.length;
            model.materials.push({name:"Test "+layer.type.toLowerCase()+" grime",alphaMode:"BLEND",doubleSided:true,
                pbrMetallicRoughness:{baseColorFactor:layer.color,metallicFactor:0,roughnessFactor:1},
                extensions:{ASOBO_material_blend_gbuffer:{baseColorBlendFactor:1,metallicBlendFactor:0,
                    roughnessBlendFactor:0,normalBlendFactor:0,occlusionBlendFactor:0,emissiveBlendFactor:0}}});
            const quads=[],rows=48,columns=24;
            const patches=Array.from({length:layer.type==="RUNWAY"?16:40},(_,index)=>({
                t:0.1+0.8*((index*0.61803398875)%1),
                across:0.1+0.8*((index*0.41421356237+0.23)%1),
                along:layer.type==="RUNWAY"?0.16:0.045+0.025*(index%3),
                width:layer.type==="RUNWAY"?0.018+0.008*(index%3):0.045+0.02*(index%4)
            }));
            const point=(row,column)=>{
                const t=row/rows,across=column/columns;
                const spread=layer.type==="MUD" || layer.type==="RUNWAY" ? 0.45+0.55*t : 1;
                let patch=0;
                for(const spot of patches) {
                    const distance=((t-spot.t)/spot.along)**2+((across-spot.across)/spot.width)**2;
                    patch=Math.max(patch,Math.max(0,1-distance));
                }
                const mottling=layer.type==="MUD"?Math.min(1,patch*2):
                    layer.type==="RUNWAY"?Math.min(1,patch*1.5):
                    layer.type==="REGULAR"?0.15+0.85*patch:0.55+0.45*patch;
                const alpha=layer.strength*Math.sin(Math.PI*across)*Math.min(1,t*8)*Math.min(1,(1-t)*8)*mottling;
                const z=sprayStart-t*sprayLength;
                const x=center[0]-0.95-across*0.45*spread;
                const aft=wheelZ-z,index=Math.floor(aft/0.25),blend=(aft-wingSkin[index][0])/0.25;
                const from=wingSkin[index],to=wingSkin[index+1],inboard=(x-(center[0]-1.4))/0.6;
                const outer=from[1]+(to[1]-from[1])*blend,inner=from[2]+(to[2]-from[2])*blend;
                const slope=((to[1]-from[1])*(1-inboard)+(to[2]-from[2])*inboard)/0.25;
                const normal=[(inner-outer)/0.6,-1,-slope];
                const magnitude=Math.hypot(...normal);
                return {position:[x,outer+(inner-outer)*inboard-layer.offset,z],
                    normal:normal.map(value=>value/magnitude),alpha};
            };
            for(let row=0;row<rows;row++) for(let column=0;column<columns;column++)
                quads.push([point(row,column),point(row+1,column),
                    point(row+1,column+1),point(row,column+1)]);
            const name="Lovis_Grime_Test_"+layer.type;
            mesh(name,quads,material);
            dirt(name,undefined,layer.type);
        }
        if(options.surfaceFitGuide) {
            const planes=[center[0]-1.4,center[0]-0.8,center[0]+0.8];
            const front=wheelZ+0.25,rear=wheelZ-1.5,halfWidth=0.006;
            const colors=[[1,1,1,1],[1,0,0,1],[1,0.35,0,1],[1,1,0,1],
                [0,1,0,1],[0,1,1,1],[0,0.2,1,1],[1,0,1,1]];
            function guideMaterial(color) {
                const index=model.materials.length;
                model.materials.push({name:"Surface-fit ruler "+index,doubleSided:true,emissiveFactor:color.slice(0,3),
                    pbrMetallicRoughness:{baseColorFactor:color,metallicFactor:0,roughnessFactor:1}});
                return index;
            }
            function vertex(x,y,z) {
                return {position:[x,y,z],normal:[-1,0,0],alpha:1};
            }
            // Vertical slices intersect the skin instead of assuming its height.
            colors.forEach((color,row)=>{
                const y=-0.4-row*0.2;
                mesh("Lovis_Grime_Fit_Height_"+row,planes.map(x=>[
                    vertex(x,y-halfWidth,front),vertex(x,y-halfWidth,rear),
                    vertex(x,y+halfWidth,rear),vertex(x,y+halfWidth,front)
                ]),guideMaterial(color));
            });
            const ticks=[];
            for(const x of planes) for(let station=0;station<=7;station++) {
                const z=front-station*0.25;
                ticks.push([vertex(x,-0.4,z-halfWidth),vertex(x,-1.8,z-halfWidth),
                    vertex(x,-1.8,z+halfWidth),vertex(x,-0.4,z+halfWidth)]);
            }
            mesh("Lovis_Grime_Fit_Stations",ticks,guideMaterial([0.75,0.75,0.75,1]));
        }
    }
    const boardX=center[0]-1.25;
    function rectangle(x,y,z,height,width) {
        return [[x,y,z],[x,y,z-width],[x,y+height,z-width],[x,y+height,z]]
            .map(position=>({position,normal:[-1,0,0],alpha:1}));
    }
    mesh("Lovis_Grime_Reference_Board",[rectangle(boardX,center[1]-0.18,center[2]-0.10,0.40,1.52)],1);
    levels.forEach((level,index)=>{
        const name="Lovis_Grime_Reference_"+Math.round(level*100);
        mesh(name,[rectangle(boardX-0.005,center[1]-0.12,center[2]-0.16-index*0.29,0.28,0.24)],2);
        dirt(name,level);
    });
    if(options.additionalGrime) {
        mesh("Lovis_Grime_Slider_Board",[rectangle(boardX,center[1]+0.30,center[2]-0.10,0.40,1.23)],1);
        ["REGULAR","RUNWAY","MUD","DUST"].forEach((type,index)=>{
            const name="Lovis_Grime_Slider_Reference_"+type;
            mesh(name,[rectangle(boardX-0.005,center[1]+0.36,center[2]-0.16-index*0.29,0.28,0.24)],2);
            dirt(name,undefined,type);
        });
    }
    const min=[0,1,2].map(axis=>Math.min(...bounds.map(bound=>bound.min[axis])));
    const max=[0,1,2].map(axis=>Math.max(...bounds.map(bound=>bound.max[axis])));
    model.asset.extensions={ASOBO_asset_optimized:{MajorVersion:4,MinorVersion:4,
        BoundingBoxMin:min.join(" "),BoundingBoxMax:max.join(" ")}};
    model.buffers.push({uri:stem+".bin",byteLength:length});
    const xml=`<?xml version="1.0" encoding="utf-8"?>
<ModelInfo>
  <LODS><LOD minSize="0" ModelFile="${stem}.gltf"/></LODS>
  <Behaviors Version="2">
    <Include ModelBehaviorFile="ASOBO_EX1\\Index.xml"/>
    <Include ModelBehaviorFile="ASOBO_EX1\\DefaultConfig.xml"/>
${components.join("\n")}
  </Behaviors>
</ModelInfo>
`;
    return {model,binary:Buffer.concat(chunks),xml,center};
}

function write(destination,installedRoot) {
    const output=path.resolve(destination), installed=path.resolve(installedRoot);
    assert.ok(!fs.existsSync(output),"Destination already exists; choose a new test directory");
    const base=path.join(installed,"SimObjects","Airplanes","lovis-dc3");
    const cargo=path.join(installed,"SimObjects","Airplanes","lovis-dc3-cargo");
    assert.ok(fs.statSync(path.join(cargo,"aircraft.cfg")).isFile(),"Installed LoVis Cargo is required");
    const result=build(fs.readFileSync(path.join(base,"engines.cfg"),"utf8"),
        fs.readFileSync(path.join(base,"flight_model.cfg"),"utf8"));
    const aircraft=path.join("SimObjects","Airplanes",aircraftName);
    const files=new Map([
        [path.join(aircraft,"aircraft.cfg"),`[VERSION]
major=1
minor=0

[VARIATION]
base_container=..\\lovis-dc3-cargo

[FLTSIM.0]
title="LoVis DC-3 - Nacelle Grime VISUAL TEST ONLY"
model="GrimeTest"
panel="NoMaintenance"
sound="\\..\\..\\douglas-dc3\\sound"
texture="Test"
ui_manufacturer="Douglas"
ui_type="LoVis DC-3 Visual Test"
ui_variation="Nacelle grime - NOT FOR FLIGHT"
ui_typerole="Twin Engine Prop"
ui_createdby="LoVis"
description="Ground-only native grime rendering probe. No functional cockpit or LoVis maintenance owner. Normal aircraft are unchanged."
isUserSelectable=1
isFlyable=1
`],
        [path.join(aircraft,"model.GrimeTest","model.cfg"),`[model.options]
withExterior_showInterior=true
withExterior_showInterior_hideFirstLod=false
withInterior_forceFirstLod=true
withInterior_showExterior=true

[models]
normal=..\\..\\douglas-dc3-livery-oledusty\\model.cargostd\\dc3_Cargo.xml
interior=${stem}.xml
`],
        [path.join(aircraft,"model.GrimeTest",stem+".gltf"),JSON.stringify(result.model)],
        [path.join(aircraft,"model.GrimeTest",stem+".bin"),result.binary],
        [path.join(aircraft,"model.GrimeTest",stem+".xml"),result.xml],
        [path.join(aircraft,"panel.NoMaintenance","panel.cfg"),"[Window Titles]\n"],
        [path.join(aircraft,"texture.Test","texture.cfg"),
            fs.readFileSync(path.join(cargo,"texture.Lovis","texture.cfg"),"utf8")],
        ["TEST-INSTRUCTIONS.txt",`LoVis DC-3 native nacelle grime VISUAL TEST ONLY

This is a separate, ground-only selectable test aircraft, not a normal flight variant.
Requires the installed LoVis and Duckworks DC-3 packages and the stock DC-3.
The normal aircraft, liveries and maintenance files are not replaced.
There is deliberately NO cockpit model, instrument panel or LoVis maintenance owner.
Do not start, taxi or fly this test aircraft. No startup or faults are needed.
Do not open maintenance or EFB servicing pages during this rendering-only test.

1. Enable this package, then select "LoVis DC-3 Visual Test" in MSFS 2024.
   Load at a parking spot, not a runway or airborne start. You operate MSFS.
2. Use an exterior camera on the RIGHT OUTBOARD side of the right nacelle.
   A light-gray reference board floats just outside it. This is intentional.
   From the front toward the tail, its five squares are 0, 25, 50, 75, 100% opacity.
   The first square should disappear into the board; the last should be black.
   The intermediate squares must be distinct grays, not merely on/off.
3. In DevMode > Debug > Aircraft > Dirt And Scratches, YOU may move only the
   LEAKS slider through 0, 0.25, 0.5, 0.75 and 1 (or equivalent percentage units).
   The estimated-fit nacelle streaks should progressively darken. The five
   reference squares should not change when moving that slider.
   This is manual visual debug input, not a fault or a maintenance action.
4. Capture right-side and underside screenshots at zero, halfway and full leaks.
   Report missing geometry, abrupt appearance, clipping, hovering or missing textures.
   A visible reference board with no stain can mean the estimated stain is inside
   the encrypted nacelle; it does not by itself prove a native-opacity failure.
5. After testing, disable/remove ONLY this separate package and select your normal
   LoVis aircraft. The test never writes native dirt, controls, faults or records.

PASS: reference squares show five opacity levels; the nacelle streaks fade smoothly
with the native LEAKS slider; the normal exterior and livery remain intact.
NOT PROVEN: automatic accumulation, cross-session persistence, final surface fit,
production-cockpit integration, windshield grime, or LoVis oil-loss coupling.

Revision 2: staining moved aft to the lower rear cowling/nacelle, with twelve wider
streaks and a broad feathered heavy-oil layer. The heavy layer starts above 0.25
LEAKS and reaches its full opacity at 1; low settings retain localized seepage.
Revision 4 adds heavier buildup on both sides of the right nacelle. The fixed
underside and cooler trail have been removed because they spanned open space
around the lowered gear. No stain is attached to the gear cover. Front mist
and outboard soot remain. All use the same LEAKS slider for this visual test;
they are not independent simulations of these sources. Exact surface fit and
exhaust position are not established. These layers may still clip or float.
Stains on moving gear parts and windshield grime are not included.
Revision 5 replaces evenly spaced, uniformly dark bands with narrower,
irregularly spaced and staggered streaks over a lighter feathered background.
It is a procedural interpretation, not a copied reference photograph.
This is cosmetic: actual oil quantities and LoVis leakage rates are unchanged.
Surface placement remains an estimate and needs another pilot screenshot.
The initial right-nacelle test faded at 0, 0.5 and 1 according to pilot observation.
The floating reference board stays in its original position for comparison.
Restart MSFS after installing this revision so the new R2 model files are indexed.

The stain uses procedural vertex-alpha geometry and the native decal material,
not final textured oil artwork. This isolates rendering from texture compilation.
Native behaviors are Version 2 and load only ASOBO_EX1 dirt templates.
The existing exterior is referenced unchanged: no MergeModel or exterior rewrite.

Rebuild with:
  node tools\\Build-NacelleGrimeTest.cjs <new-output-directory> <installed-LoVis-package>

References:
https://docs.flightsimulator.com/msfs2024/retail/models-and-textures/modeling/aircraft/airframe/dirt-and-grime/
https://devsupport.flightsimulator.com/t/dirt-and-grime-not-appearing-gradually-but-instantly/14759/14
`]
    ]);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.mkdirSync(output);
    const entries=[];
    for(const [relative,data] of files) {
        const target=path.join(output,relative);
        fs.mkdirSync(path.dirname(target),{recursive:true});
        fs.writeFileSync(target,data,{flag:"wx"});
        const stat=fs.statSync(target);
        const date=BigInt(Math.trunc(stat.mtimeMs))*10000n+116444736000000000n;
        entries.push(`    {"path":${JSON.stringify(relative.split(path.sep).join("/"))},"size":${stat.size},"date":${date}}`);
    }
    fs.writeFileSync(path.join(output,"layout.json"),`{\n  "content": [\n${entries.join(",\n")}\n  ]\n}\n`,{flag:"wx"});
    fs.writeFileSync(path.join(output,"manifest.json"),JSON.stringify({
        dependencies:[{name:path.basename(installed),package_version:"0.3.0"}],
        content_type:"AIRCRAFT",title:"LoVis DC-3 Nacelle Grime Visual Test",manufacturer:"Douglas",
        creator:"LoVis",package_version:"0.1.4",minimum_game_version:"1.0.0"
    },null,2)+"\n",{flag:"wx"});
    return {output,files:files.size+2,triangles:result.model.meshes.reduce((sum,mesh)=>
        sum+mesh.primitives[0].extras.ASOBO_primitive.PrimitiveCount,0)};
}
if(require.main===module) {
    assert.equal(process.argv.length,4,
        "Usage: Build-NacelleGrimeTest.cjs <new-output-directory> <installed-LoVis-package>");
    console.log(JSON.stringify(write(...process.argv.slice(2)),null,2));
}
module.exports={build,write,levels,aircraftName,packageName};
