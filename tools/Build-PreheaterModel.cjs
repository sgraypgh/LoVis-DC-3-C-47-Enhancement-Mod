"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
const configurations = ["Cargo", "CargoRetrofit", "Pax", "PaxRetrofit", "PaxCargo", "PaxCargoRetrofit", "PaxRight"];
const visibility = "(L:Lovis_Preheat_Connected, number) 1 == " +
    "(L:Lovis_Persistence_Ready, number) 1 == (L:Lovis_Persistence_Ready, number) 2 == or and " +
    "(A:SIM ON GROUND, bool) and (A:BRAKE PARKING INDICATOR, bool) and " +
    "(A:GROUND VELOCITY, knots) 0.5 &lt; and " +
    "(A:GENERAL ENG RPM:1, rpm) 1 &lt; and (A:GENERAL ENG RPM:2, rpm) 1 &lt; and " +
    "(A:GENERAL ENG COMBUSTION:1, bool) ! and (A:GENERAL ENG COMBUSTION:2, bool) ! and " +
    "(A:GENERAL ENG STARTER:1, bool) ! and (A:GENERAL ENG STARTER:2, bool) ! and " +
    "(A:GENERAL ENG STARTER ACTIVE:1, bool) ! and (A:GENERAL ENG STARTER ACTIVE:2, bool) ! and";
const exhaustCode=visibility;
const exhaustGuid="{CE420D0A-0446-4B53-A053-16600419C383}";
const classicExhaustGuid=exhaustGuid;
const restraintVisibility="(L:Lovis_Gust_Locks_Installed, number) 1 ==";
const ownerReady="(L:Lovis_Persistence_Ready, number) 1 == (L:Lovis_Persistence_Ready, number) 2 == or";
const controlLockCode="(L:Lovis_Gust_Locks_Installed, number) 1 == (L:Lovis_Yoke_Bungee_Installed, number) 1 == or " +
    "if{ 0 (&gt;K:AILERON_SET) 0 (&gt;K:ELEVATOR_SET) } " +
    "(L:Lovis_Gust_Locks_Installed, number) 1 == if{ 0 (&gt;K:RUDDER_SET) }";
// Aircraft-frame feet (longitudinal, lateral, vertical from the reference datum). The exterior mesh is
// encrypted; these were adjusted from two rounds of December 7 MSFS screenshots and remain estimates.
// Ailerons sit at the aileron/flap junction (lowered for 5 deg outer-panel dihedral), elevators across the
// gap between their inboard ends and the fuselage,
// and both pitot heads are stacked on the centerline mast (the lower head reaches further forward, so each
// cover has its own point; the point is the open tip and the sleeve runs aft over the tube). Yoke anchors
// are the inboard wheel rims at neutral elevator/aileron animation frames (the rest pose sits ~0.1 m
// forward), measured from the cockpit model's HANDLING_YOKE_Lever_StickLR meshes, so they are per side.
// Gear pin positions remain estimates and require simulator screenshot alignment.
const gearPinLength=0.18, feetToMeters=0.3048;
const restraintPoints={
    aileron:{lon:-31.2, lat:20.7, vert:-2.403, pitch:10, roll:5, gap:0.12},
    elevator:{lon:-63.75, lat:1.6, vert:2.083, pitch:5, gap:0.08},
    rudder:{lon:-64.75, lat:0, vert:4.6},
    pitot:{upper:{lon:-5.433, lat:0, vert:-4.8}, lower:{lon:-5.633, lat:0, vert:-5.5}},
    yoke:{pilot:{lon:-6.222, lat:0.804, vert:1.063}, copilot:{lon:-6.229, lat:-0.869, vert:1.093}},
    // The streamer is forward of the pin; this placement follows successive pilot screenshot adjustments.
    gear:{lon:-19.33-2*gearPinLength/feetToMeters+0.25, lat:9.761698-gearPinLength/feetToMeters, vert:-3.8}
};
const streamerTexture="LOVIS_REMOVE_BEFORE_FLIGHT_ALB.PNG";
const equipmentBinary="LovisPreheater-20261215.bin";
// Pilot reference: 11-inch round core. Inlet offsets remain screenshot-based estimates.
const coolerPlug={belowHub:0.9346,aftOfHub:1.4046,inboardOfHub:0.045,tiltDegrees:12,
    coreDiameter:11*0.0254,rimOverlap:0.018,depth:0.08};
function half(value) {
    if(value===0) return 0;
    const exponent=Math.floor(Math.log2(Math.abs(value)));
    const mantissa=Math.round((Math.abs(value)/2**exponent-1)*1024);
    return (value<0?0x8000:0)|((exponent+15+(mantissa>>10))<<10)|(mantissa&0x3ff);
}
function build(engineConfig, flightConfig) {
    const datum = /reference_datum_position\s*=\s*([-\d.]+)/i.exec(flightConfig);
    const pitch = /static_pitch\s*=\s*([-\d.]+)/i.exec(flightConfig);
    const wing = /wing_pos_apex_lon\s*=\s*([-\d.]+)/i.exec(flightConfig);
    const contact = /^point\.1\s*=\s*1,\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)/mi.exec(flightConfig);
    assert.ok(datum && pitch && contact && wing, "Missing aircraft datum/ground references");
    const angle = Number(pitch[1]) * Math.PI / 180, ft = 0.3048;
    const contactZ = (Number(datum[1]) + Number(contact[1])) * ft;
    const contactY = Number(contact[3]) * ft;
    const panStrokes=[1,2].map(index=>{
        const match=new RegExp("^point\\."+index+"\\s*=\\s*([^;\\r\\n]+)","mi").exec(flightConfig);
        assert.ok(match,"Missing main gear contact point: "+index);
        const values=match[1].split(",").map(value=>Number(value.trim()));
        assert.ok(Number.isFinite(values[8]) && values[8]>0 && Number.isFinite(values[9]) && values[9]>0,
            "Invalid main gear compression: "+index);
        return values[8]*values[9]*ft;
    });
    const wingZ = (Number(datum[1]) + Number(wing[1])) * ft;
    const ground = z => contactY - Math.tan(angle) * (z - contactZ);
    const engines = [0, 1].map(index => {
        const match = new RegExp("^Engine\\." + index + "\\s*=\\s*([-\\d.]+),\\s*([-\\d.]+),\\s*([-\\d.]+)", "mi").exec(engineConfig);
        assert.ok(match, "Missing engine position: " + index);
        return [Number(match[2]) * ft, Number(match[3]) * ft, (Number(datum[1]) + Number(match[1])) * ft];
    });
    const model = {
        asset: {version:"2.0", generator:"LoVis exterior preheater"},
        scene:0, scenes:[{nodes:[0]}], nodes:[{name:"Lovis_Ground_Equipment", children:[1,2,3,4,5,6,7,8,9,10,11,12,13,14]},
            {name:"Lovis_Preheater_Equipment", children:[15]},{name:"Lovis_Restraint_Equipment", children:[]},
            {name:"Lovis_Pitot_Covers", children:[]},{name:"Lovis_Yoke_Bungee", children:[]},
            {name:"Lovis_Gear_Pins", children:[]},
            ...engines.map((engine,index)=>({name:"Lovis_Fuel_Puddle_"+(index+1),children:[],
                translation:[engines[1-index][0],ground(engine[2]-1.5)+0.015,engine[2]-1.5]})),
            ...engines.map((engine,index)=>({name:"Lovis_Oil_Pan_"+(index+1),children:[],
                translation:[engines[1-index][0],ground(engine[2]-1.5)+0.035,engine[2]-1.5]})),
            ...engines.map((engine,index)=>({name:"Lovis_Oil_Puddle_"+(index+1),children:[],
                translation:[engines[1-index][0],ground(engine[2]-1.5)+0.017,engine[2]-1.5]})),
            {name:"Lovis_Oil_Cooler_Plug_1",children:[]},{name:"Lovis_Oil_Cooler_Plug_2",children:[]},
            {name:"Lovis_Engine_Covers",children:[16]},{name:"Lovis_Classic_Preheater_Extras",children:[19,20]},
            {name:"Lovis_Classic_Cover_Extras",children:[]},
            {name:"Lovis_Preheater_Unit_1",children:[]},{name:"Lovis_Preheater_Unit_2",children:[]},
            {name:"Lovis_Classic_Preheater_Unit_1",children:[]},{name:"Lovis_Classic_Preheater_Unit_2",children:[]}],
        meshes:[], materials:[], buffers:[], bufferViews:[], accessors:[], animations:[]
    };
    model.nodes[1].children.push(17,18);
    for (const [name, color, metallic, roughness] of [
        ["Heater painted steel", [0.19,0.23,0.18,1], 0.35, 0.8],
        ["Insulating canvas", [0.10,0.105,0.11,1], 0, 0.95],
        ["Duct and straps", [0.075,0.07,0.06,1], 0, 0.95],
        ["Hardware", [0.35,0.34,0.30,1], 0.7, 0.65],
        ["Insulating front panel", [0.30,0.045,0.035,1], 0, 0.95],
        ["Gust lock padding", [0.36,0.06,0.045,1], 0, 0.9],
        ["Remove before flight streamer", [1,1,1,1], 0, 0.85]
    ]) model.materials.push({name, pbrMetallicRoughness:{baseColorFactor:color, metallicFactor:metallic, roughnessFactor:roughness}, doubleSided:true});
    model.materials.push({name:"Fuel spill",alphaMode:"BLEND",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.12,0.11,0.09,0.78],metallicFactor:0,roughnessFactor:0.03}});
    for (const [name,color,metallic,roughness] of [
        ["Military pan", [0.18,0.20,0.13,1], 0.35, 0.8],
        ["Civil pan", [0.36,0.37,0.34,1], 0.55, 0.75],
        ["Pan interior", [0.29,0.30,0.27,1], 0.55, 0.75],
        ["Pan stains", [0.025,0.014,0.006,1], 0, 0.65],
        ["Pan stencil", [0.72,0.72,0.62,1], 0, 0.9],
        ["Pan wear", [0.18,0.17,0.13,1], 0.1, 0.95]
    ]) model.materials.push({name,pbrMetallicRoughness:{baseColorFactor:color,metallicFactor:metallic,roughnessFactor:roughness},doubleSided:true});
    model.materials.push({name:"Oil spill",alphaMode:"BLEND",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.035,0.022,0.012,0.9],metallicFactor:0,roughnessFactor:0.22}});
    model.materials.push({name:"Civil heater red",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.42,0.055,0.04,1],metallicFactor:0.35,roughnessFactor:0.8}});
    model.materials.push({name:"Cover lower oil weathering",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.055,0.049,0.043,1],metallicFactor:0,roughnessFactor:0.98}});
    model.materials.push({name:"Weathered front canvas",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.24,0.075,0.065,1],metallicFactor:0,roughnessFactor:0.98}});
    const tyreMaterial=model.materials.length;
    model.materials.push({name:"Heater tyre rubber",doubleSided:true,
        pbrMetallicRoughness:{baseColorFactor:[0.025,0.024,0.022,1],metallicFactor:0,roughnessFactor:0.94}});
    model.images=[{uri:"BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\"+streamerTexture+".DDS",
        extras:"ASOBO_image_converted_meta"}];
    model.textures=[{extensions:{MSFT_texture_dds:{source:0}}}];
    model.materials[6].pbrMetallicRoughness.baseColorTexture={index:0};
    const meshes = [], soundPositions=[];
    const subtract = (a,b) => a.map((value,index) => value-b[index]);
    const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    const unit = vector => {
        const length = Math.hypot(...vector);
        assert.ok(length > 1e-8, "Degenerate surface");
        return vector.map(value => value/length);
    };
    function mesh(name, material, group = 1) {
        const result = {name, material, group, positions:[], normals:[], uvs:[], indices:[]};
        meshes.push(result);
        return result;
    }
    function quad(target, points, uvs) {
        const normal = unit(cross(subtract(points[1],points[0]), subtract(points[2],points[0])));
        const first = target.positions.length/3;
        points.forEach((point,index) => {
            target.positions.push(...point); target.normals.push(...normal); target.uvs.push(...(uvs?uvs[index]:[0,0]));
        });
        target.indices.push(first,first+1,first+2, first,first+2,first+3);
    }
    function box(target, center, size, transform = point => point) {
        const points = Array.from({length:8}, (_unused,index) => transform(center.map((value,axis) =>
            value + ((index >> axis) & 1 ? 1 : -1) * size[axis]/2)));
        for (const face of [[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]])
            quad(target,face.map(index => points[index]));
    }
    const boxShape = box;
    function tube(target, points, radius, segments = 12, ribbed = false, smooth = false, capped = false) {
        let previousU;
        const rings = points.map((point,index) => {
            const direction = unit(subtract(points[Math.min(index+1,points.length-1)], points[Math.max(0,index-1)]));
            // Carry the frame through bends instead of switching axes near vertical.
            const projection=previousU && previousU.reduce((sum,value,k)=>sum+value*direction[k],0);
            const u = previousU
                ? unit(previousU.map((value,k)=>value-projection*direction[k]))
                : unit(cross(direction, Math.abs(direction[1]) < 0.95 ? [0,1,0] : [1,0,0]));
            previousU=u;
            const v = cross(direction,u);
            const r = radius + (ribbed && index%2 === 0 ? 0.006 : 0);
            return Array.from({length:segments}, (_unused,j) => {
                const a = j/segments*Math.PI*2;
                return point.map((value,k) => value+r*(Math.cos(a)*u[k]+Math.sin(a)*v[k]));
            });
        });
        for (let i=0;i<rings.length-1;i++) for (let j=0;j<segments;j++) {
            const first=target.normals.length, next=(j+1)%segments;
            quad(target,[rings[i][j],rings[i][(j+1)%segments],rings[i+1][(j+1)%segments],rings[i+1][j]]);
            if(smooth) {
                const normals=[[i,j],[i,next],[i+1,next],[i+1,j]].flatMap(([ring,sector])=>
                    unit(subtract(rings[ring][sector],points[ring])));
                target.normals.splice(first,12,...normals);
            }
        }
        if(capped) for(const end of [0,rings.length-1]) {
            const normal=unit(subtract(points[end],points[end===0?1:end-1]));
            for(let j=0;j<segments;j++) {
                const first=target.positions.length/3;
                const vertices=end===0?[points[end],rings[end][(j+1)%segments],rings[end][j]]:
                    [points[end],rings[end][j],rings[end][(j+1)%segments]];
                for(const point of vertices) {
                    target.positions.push(...point); target.normals.push(...normal); target.uvs.push(0,0);
                }
                target.indices.push(first,first+1,first+2);
            }
        }
    }
    function tyre(target,center,transform) {
        const profile=[[-0.065,0.09],[-0.065,0.18],[-0.045,0.22],[-0.025,0.23],
            [0.025,0.23],[0.045,0.22],[0.065,0.18],[0.065,0.09]];
        const segments=48;
        for(let row=0;row<profile.length-1;row++) for(let j=0;j<segments;j++) {
            const at=(r,s)=>{const a=s/segments*Math.PI*2;
                return transform([center[0]+profile[r][0],center[1]+profile[r][1]*Math.cos(a),
                    center[2]+profile[r][1]*Math.sin(a)]);};
            const first=target.normals.length;
            quad(target,[at(row,j),at(row,j+1),at(row+1,j+1),at(row+1,j)]);
            const normals=[[row,j],[row,j+1],[row+1,j+1],[row+1,j]].flatMap(([r,s])=>{
                const a=s/segments*Math.PI*2, before=profile[Math.max(0,r-1)], after=profile[Math.min(profile.length-1,r+1)];
                const n=unit([before[1]-after[1],(after[0]-before[0])*Math.cos(a),(after[0]-before[0])*Math.sin(a)]);
                return unit(subtract(transform(center.map((v,k)=>v+n[k])),transform(center)));
            });
            target.normals.splice(first,12,...normals);
        }
    }
    function curve(points, spacing = 0.035, minSteps = 8) {
        const output = [];
        for (let i=0;i<points.length-1;i++) {
            const a=points[Math.max(0,i-1)], b=points[i], c=points[i+1], d=points[Math.min(points.length-1,i+2)];
            const steps = Math.max(minSteps, Math.ceil(Math.hypot(...subtract(c,b))/spacing));
            for (let j=0;j<steps;j++) {
                const t=j/steps;
                output.push(b.map((_value,k) => 0.5*((2*b[k])+(-a[k]+c[k])*t+
                    (2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t)));
            }
        }
        output.push(points[points.length-1]);
        return output;
    }
    for (const [index, engine] of engines.entries()) {
        const [x,configuredY,configuredZ] = engine, side = Math.sign(x);
        // Configured thrust centers sit below the visual hubs; calibrated from pilot views.
        const y=configuredY+0.40, z=configuredZ-0.25, cartX=x+side*1.9, cartZ=configuredZ-0.25;
        const unit=17+index, classicUnit=19+index;
        const painted=mesh("Heater_"+index,0,unit), canvas=mesh("Cover_"+index,1,14),
            dark=mesh("Duct_and_skids_"+index,2,unit), metal=mesh("Hardware_"+index,3,unit),
            coverStraps=mesh("Cover_straps_"+index,2,14), coverBuckles=mesh("Cover_buckles_"+index,3,14),
            classicMetal=mesh("Classic_heater_tow_gear_"+index,3,classicUnit);
        const onGround = point => [point[0],ground(point[2])+point[1]*Math.cos(angle),point[2]+point[1]*Math.sin(angle)];
        const cartPoint = ([px,py,pz]) => onGround([2*cartX-px,py,2*cartZ-pz]);
        box(painted,[cartX,0.48,cartZ],[0.86,0.65,1.05],cartPoint);
        for (const rail of [-0.34,0.34]) {
            box(dark,[cartX+rail,0.07,cartZ],[0.085,0.10,1.35],cartPoint);
            for (const end of [-0.42,0.42]) box(metal,[cartX+rail,0.18,cartZ+end],[0.065,0.25,0.065],cartPoint);
        }
        for (const end of [-0.53,0.53]) box(metal,[cartX,0.22,cartZ+end],[1.0,0.055,0.055],cartPoint);
        for (const height of [0.34,0.59]) for (const lateral of [-0.34,0.34])
            box(metal,[cartX+lateral,height,cartZ+0.535],[0.035,0.035,0.018],cartPoint);
        tube(metal,[cartPoint([cartX+0.25,0.80,cartZ-0.27]),cartPoint([cartX+0.25,1.30,cartZ-0.27])],0.065,32,false,true);
        box(dark,[cartX+0.25,1.33,cartZ-0.27],[0.20,0.03,0.20],cartPoint);
        model.nodes[unit].children.push(model.nodes.length);
        model.nodes.push({name:"Lovis_Preheater_Exhaust_"+index,
            translation:cartPoint([cartX+0.25,1.38,cartZ-0.27]),
            rotation:[Math.sin(angle/2),0,0,Math.cos(angle/2)]});
        model.nodes[unit].children.push(model.nodes.length);
        const tilt=-side*0.35;
        model.nodes.push({name:"Lovis_Preheater_Classic_Exhaust_"+index,
            translation:cartPoint([cartX+side*0.34,1.38,cartZ-0.27]),
            rotation:[Math.sin(angle/2)*Math.cos(tilt/2),-Math.sin(angle/2)*Math.sin(tilt/2),
                Math.cos(angle/2)*Math.sin(tilt/2),Math.cos(angle/2)*Math.cos(tilt/2)]});
        // Keep the legacy WaveData origin in model space, at ground beneath the heater.
        soundPositions.push(onGround([cartX,0,cartZ]));
        tube(painted,[cartPoint([cartX-0.16,0.92,cartZ-0.34]),cartPoint([cartX-0.16,0.92,cartZ+0.30])],0.13,32,false,true,true);
        for (const lateral of [-0.36,0.36]) tube(metal,[
            cartPoint([cartX+lateral,0.81,cartZ-0.14]),
            cartPoint([cartX+lateral,0.98,cartZ-0.14]),
            cartPoint([cartX+lateral,0.98,cartZ+0.18]),
            cartPoint([cartX+lateral,0.81,cartZ+0.18])
        ],0.02,8);
        for (let vent=0;vent<6;vent++)
            box(dark,[cartX+side*0.437,0.40,cartZ-0.32+vent*0.12],[0.01,0.23,0.025],cartPoint);
        tube(classicMetal,[cartPoint([cartX-0.62,0.23,cartZ+0.30]),cartPoint([cartX+0.62,0.23,cartZ+0.30])],0.035);
        for (const wheel of [-1,1]) {
            tyre(mesh("Classic_tyre_"+index+"_"+wheel,tyreMaterial,classicUnit),
                [cartX+wheel*0.555,0.23,cartZ+0.30],cartPoint);
            tube(mesh("Classic_wheel_hub_"+index+"_"+wheel,3,classicUnit),
                [cartPoint([cartX+wheel*0.49,0.23,cartZ+0.30]),
                    cartPoint([cartX+wheel*0.64,0.23,cartZ+0.30])],0.095,32,false,true,true);
            tube(classicMetal,[cartPoint([cartX+wheel*0.28,0.22,cartZ-0.55]),
                cartPoint([cartX+wheel*0.28,0.40,cartZ-1.10])],0.025,8);
        }
        tube(classicMetal,[cartPoint([cartX-0.28,0.40,cartZ-1.10]),
            cartPoint([cartX+0.28,0.40,cartZ-1.10])],0.025,8);

        // The aft overlap and blanket profile are provisional fits to the wing/nacelle junction.
        const front=z-0.32, rear=wingZ-1.35, radius=0.86, sectors=48, slices=20;
        assert.ok(rear<front-1,"Insufficient nacelle cover length");
        function coverPoint(t,a,offset=0) {
            const swell=(0.77-radius)*(1-t);
            const quilt=0.0015*Math.sin(a*16+t*12*Math.PI)*Math.sin(a*16-t*12*Math.PI);
            const r=radius+swell+quilt+offset;
            return [x+r*Math.cos(a),y+0.04*(1-t)+r*Math.sin(a),rear+(front-rear)*t];
        }
        for (let row=0;row<slices;row++) for (let segment=0;segment<sectors;segment++) {
            function point(slice,sector) {
                const a=sector/sectors*Math.PI*2, t=slice/slices;
                return coverPoint(t,a);
            }
            quad(canvas,[point(row,segment),point(row,segment+1),point(row+1,segment+1),point(row+1,segment)]);
        }
        for(const [half,sign,start] of [["left",-1,Math.PI/2],["right",1,-Math.PI/2]]){
            const frontPanel=mesh("Cover_front_"+half+"_"+index,4,14);
            const ring=(a,r)=>[x+sign*Math.max(0.004,Math.abs(r*Math.cos(a))),y+r*Math.sin(a),front];
            for(let segment=0;segment<sectors/2;segment++){
                const angles=[start+segment/sectors*Math.PI*2,start+(segment+1)/sectors*Math.PI*2];
                quad(frontPanel,[ring(angles[0],0.22),ring(angles[1],0.22),ring(angles[1],radius),ring(angles[0],radius)]);
            }
            meshes.push({...frontPanel,name:"Cover_front_classic_"+half+"_"+index,material:17,group:16});
        }
        for (const position of [rear+0.10,front-0.09]) {
            const ring=Array.from({length:sectors+1},(_unused,j) => {
                const a=j/sectors*Math.PI*2;
                return coverPoint((position-rear)/(front-rear),a,0.024);
            });
            tube(coverStraps,ring,0.016,6);
            box(coverBuckles,[x+side*(radius+0.03),y,position],[0.035,0.065,0.07]);
        }
        const staining=mesh("Cover_lower_weathering_"+index,16,16);
        for(let row=0;row<slices;row+=4) for(let segment=28;segment<44;segment+=2){
            const a=segment/sectors*Math.PI*2,b=(segment+2)/sectors*Math.PI*2;
            quad(staining,[coverPoint(row/slices,a,0.003),coverPoint(row/slices,b,0.003),
                coverPoint((row+4)/slices,b,0.003),coverPoint((row+4)/slices,a,0.003)]);
        }
        const stitching=mesh("Quilting_"+index,2,14), diamonds=32, rows=12;
        for(let row=0;row<rows;row++) for(let segment=0;segment<diamonds;segment++){
            const a=segment/diamonds*Math.PI*2, step=2*Math.PI/diamonds;
            for(const sign of [-1,1]){
                const end=a+sign*step, width=0.003;
                quad(stitching,[coverPoint(row/rows,a-width,0.002),
                    coverPoint(row/rows,a+width,0.002),
                    coverPoint((row+1)/rows,end+width,0.002),
                    coverPoint((row+1)/rows,end-width,0.002)]);
            }
        }
        const hose = curve([
            cartPoint([cartX,0.38,cartZ+0.55]),
            [cartX-side*0.78,ground(cartZ)+0.22,cartZ],
            [x+side*0.85,ground(z-0.70)+0.22,z-0.70],
            [x+side*0.30,ground(z-0.70)+0.30,z-0.70],
            [x,y-1.28,z-0.70],
            [x,y-0.80,z-0.70]
        ]);
        tube(mesh("Hose_"+index,2,unit),hose,0.16,12,true);
        tube(metal,[[x,y-0.91,z-0.70],[x,y-0.79,z-0.70]],0.18,20);
        for(const [zone,offset] of [["Forward",-0.65],["Aft",-2.35+10*0.0254]]) {
            const end=z+offset;
            const outletX=cartX+side*(zone==="Forward"?0.20:-0.20);
            const outletPoint=distance=>cartPoint([outletX,0.48,cartZ+0.525+distance*Math.cos(angle)]);
            const route=[outletPoint(0),outletPoint(0.10),outletPoint(0.20),...curve([
                outletPoint(0.30),
                outletPoint(0.60),
                [x+side*0.95,ground(end)+0.30,end],
                [x+side*0.72,ground(end)+0.48,end],
                [x+side*0.40,y-1.05,end],
                [x+side*0.32,y-0.75,end]
            ],0.10,4)];
            tube(mesh("Classic_hose_"+zone+"_"+index,2,classicUnit),route,0.13,16,true,true);
        }
        meshes.push({...painted,name:"Heater_Civil_"+index,material:15});
    }
    const aircraftPoint=({lon,lat,vert})=>[lat*ft,vert*ft,(Number(datum[1])+lon)*ft];
    const restraints=[];
    function streamer(name,top,lateral,group=2){
        const ribbon=mesh(name,6,group), length=0.75, width=0.06, steps=10;
        // Separate faces 3 mm apart so the lettering reads correctly (not mirrored) from either side.
        for(let step=0;step<steps;step++){
            const at=t=>[top[0]+lateral*0.03*Math.sin(t*Math.PI*2),top[1]-t*length,top[2]-0.04*Math.sin(t*Math.PI)];
            const u0=step/steps, u1=(step+1)/steps, a=at(u0), b=at(u1);
            const front=[a,[a[0],a[1],a[2]-width],[b[0],b[1],b[2]-width],b];
            const normal=unit(cross(subtract(front[1],front[0]),subtract(front[2],front[0])));
            const shift=(point,sign)=>point.map((value,k)=>value+sign*0.0015*normal[k]);
            quad(ribbon,front.map(point=>shift(point,1)),[[u0,0],[u0,1],[u1,1],[u1,0]]);
            quad(ribbon,[front[0],front[3],front[2],front[1]].map(point=>shift(point,-1)),
                [[u0,1],[u1,1],[u1,0],[u0,0]]);
        }
    }
    // Padded channel clamped across the trailing edge and hinge gap; vertical=true for the rudder.
    // pitch (degrees) raises the forward end of the jaws about the trailing-edge point; roll (degrees) raises
    // the outboard side to follow the outer-panel dihedral.
    function gustLock(name,trailingEdge,vertical,pitch=0,roll=0,gap=0.16){
        const pad=mesh(name,5,2), hardware=mesh(name+"_hardware",3,2);
        const [x,y,z]=trailingEdge, thick=0.04, span=0.32, depth=0.62, mid=z+depth/2-0.08;
        const angle=pitch*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
        const bank=roll*Math.PI/180*Math.sign(x), cr=Math.cos(bank), sr=Math.sin(bank);
        const tilt=([px,py,pz])=>{
            const ty=y+(py-y)*c+(pz-z)*s, tz=z-(py-y)*s+(pz-z)*c;
            return [x+(px-x)*cr-(ty-y)*sr,y+(px-x)*sr+(ty-y)*cr,tz];
        };
        const box=(target,center,size)=>boxShape(target,center,size,tilt);
        for(const sign of [-1,1]){
            const offset=sign*(gap/2+thick/2);
            box(pad,vertical?[x+offset,y,mid]:[x,y+offset,mid],vertical?[thick,span,depth]:[span,thick,depth]);
            box(hardware,vertical?[x+sign*(gap/2+thick+0.01),y,mid]:[x,y+sign*(gap/2+thick+0.01),mid],[0.04,0.04,0.04]);
        }
        box(pad,[x,y,z-0.10],vertical?[gap+2*thick,span,0.04]:[span,gap+2*thick,0.04]);
        streamer(name+"_streamer",tilt(vertical?[x+gap/2+thick+0.01,y-span/2,z-0.08]:[x+span/2,y-gap/2-thick,z-0.08]),1);
        restraints.push({name,point:trailingEdge});
    }
    for(const side of [-1,1]){
        const label=side<0?"left":"right", p=restraintPoints;
        gustLock("Gust_lock_aileron_"+label,aircraftPoint({...p.aileron,lat:side*p.aileron.lat}),        false,p.aileron.pitch,p.aileron.roll,p.aileron.gap);
        gustLock("Gust_lock_elevator_"+label,aircraftPoint({...p.elevator,lat:side*p.elevator.lat}),false,p.elevator.pitch,0,p.elevator.gap);
    }
    for(const [label,sign] of [["upper",1],["lower",-1]]){
        const tip=aircraftPoint(restraintPoints.pitot[label]);
        const sleeve=mesh("Pitot_cover_"+label,6,3);
        tube(sleeve,[[tip[0],tip[1],tip[2]+0.03],[tip[0],tip[1],tip[2]-0.30]],0.035,12);
        box(sleeve,[tip[0],tip[1],tip[2]+0.03],[0.07,0.07,0.012]);
        // Tie each streamer to the side of its sleeve; opposite sides keep the upper one clear of the lower cover.
        streamer("Pitot_cover_"+label+"_streamer",[tip[0]+sign*0.034,tip[1],tip[2]-0.15],sign,3);
        restraints.push({name:"Pitot_cover_"+label,point:tip});
    }
    gustLock("Gust_lock_rudder",aircraftPoint(restraintPoints.rudder),true);
    const yoke=[restraintPoints.yoke.pilot,restraintPoints.yoke.copilot].map(aircraftPoint);
    // Elastic bungee cord sagging between the wheels, with a wire hook around each inboard rim.
    const bungee=mesh("Yoke_bungee",2,4), hooks=mesh("Yoke_bungee_hooks",3,4);
    const inward=yoke.map((end,i)=>Math.sign(yoke[1-i][0]-end[0]));
    // The anchors sit on the lower inboard rim, which slopes about 40 degrees from vertical, so each hook
    // loop is turned square to the rim instead of lying flat (a flat loop cut through the slanted tube).
    const hookRadius=0.036, rimSlope=40*Math.PI/180;
    const hookOut=yoke.map((_end,i)=>[inward[i]*Math.cos(rimSlope),-Math.sin(rimSlope),0]);
    const eyes=yoke.map((end,i)=>end.map((value,k)=>value+hookOut[i][k]*(hookRadius+0.012)));
    const mid=eyes[0].map((value,k)=>(value+eyes[1][k])/2);
    tube(bungee,curve([eyes[0],
        eyes[0].map((value,k)=>value+(mid[k]-value)*0.5+(k===1?-0.06:0)),
        [mid[0],mid[1]-0.08,mid[2]],
        eyes[1].map((value,k)=>value+(mid[k]-value)*0.5+(k===1?-0.06:0)),
        eyes[1]]),0.0045,8);
    yoke.forEach((end,i)=>{
        const hook=Array.from({length:13},(_unused,j)=>{
            const a=j/12*Math.PI*1.6, r=hookRadius;
            return end.map((value,k)=>value+hookOut[i][k]*r*Math.cos(a)+(k===2?r*Math.sin(a):0));
        });
        tube(hooks,[eyes[i],...hook],0.0025,6);
    });
    restraints.push({name:"Yoke_bungee",point:yoke[0]});
    for (const side of [-1,1]) {
        const label=side<0?"left":"right", point=aircraftPoint({...restraintPoints.gear,lat:side*restraintPoints.gear.lat});
        const pin=mesh("Gear_pin_"+label,3,5);
        tube(pin,[[point[0],point[1],point[2]+gearPinLength/2],[point[0],point[1],point[2]-gearPinLength/2]],0.012,10);
        streamer("Gear_pin_"+label+"_streamer",[point[0],point[1],point[2]+gearPinLength/2],side,5);
        restraints.push({name:"Gear_pin_"+label,point});
    }
    for (const id of [1,2]) {
        // Match the existing per-engine puddles: positive model X is aircraft left.
        const engine=engines[2-id], group=11+id;
        const point=[engine[0]-Math.sign(engine[0])*coolerPlug.inboardOfHub,
            engine[1]+0.40-coolerPlug.belowHub,engine[2]-0.25-coolerPlug.aftOfHub];
        const [x,y,z]=point, d=coolerPlug.depth, insertRadius=coolerPlug.coreDiameter/2,
            radius=insertRadius+coolerPlug.rimOverlap;
        const tiltAngle=coolerPlug.tiltDegrees*Math.PI/180, c=Math.cos(tiltAngle), s=Math.sin(tiltAngle);
        // Centre pivot: top forward, bottom aft. Only the streamer's attachment follows the tilt.
        const tilt=([px,py,pz])=>[px,y+(py-y)*c-(pz-z)*s,z+(py-y)*s+(pz-z)*c];
        const outline=Array.from({length:32},(_unused,index)=>{
            const angle=index/32*Math.PI*2;
            return [Math.cos(angle),Math.sin(angle)];
        });
        const pad=mesh("Oil_cooler_plug_"+id,5,group);
        const front=outline.map(([px,py])=>tilt([x+px*radius,y+py*radius,z+d/2]));
        const back=outline.map(([px,py])=>tilt([x+px*insertRadius,y+py*insertRadius,z-d/2]));
        for(let segment=0;segment<outline.length;segment+=2) {
            const next=(segment+1)%outline.length, end=(segment+2)%outline.length;
            quad(pad,[tilt([x,y,z+d/2+0.006]),front[segment],front[next],front[end]]);
            quad(pad,[tilt([x,y,z-d/2]),back[end],back[next],back[segment]]);
        }
        for(let segment=0;segment<outline.length;segment++)
            quad(pad,[front[segment],back[segment],back[(segment+1)%outline.length],front[(segment+1)%outline.length]]);
        const handle=mesh("Oil_cooler_plug_"+id+"_handle",2,group);
        tube(handle,[[x-0.06,y,z+d/2],[x-0.06,y,z+d/2+0.045],
            [x+0.06,y,z+d/2+0.045],[x+0.06,y,z+d/2]].map(tilt),0.008,8);
        streamer("Oil_cooler_plug_"+id+"_streamer",tilt([x,y-radius,z+d/2+0.01]),Math.sign(x),group);
        restraints.push({name:"Oil_cooler_plug_"+id,point});
    }
    for (const [index] of engines.entries()) {
        const puddle=mesh("Fuel_spill_"+(index+1),7,6+index);
        puddle.colors=[];
        const side=Math.sign(engines[1-index][0]), maxRadius=35*ft;
        const nearLimit=-(Math.abs(engines[1-index][0])+8*ft)/maxRadius;
        const forwardLimit=2/35, offsetX=1+nearLimit, offsetZ=-1+forwardLimit;
        const segments=32, rings=[[0,1],[0.65,0.8],[1,0]];
        for(const [radius,alpha] of rings)for(let i=0;i<segments;i++) {
            const a=i/segments*Math.PI*2;
            const irregular=1+0.12*Math.sin(3*a+index)+0.06*Math.cos(5*a);
            const x=side*Math.max(nearLimit,offsetX+radius*irregular*Math.cos(a));
            const z=0.75*Math.min(forwardLimit,offsetZ+radius*irregular*Math.sin(a));
            puddle.positions.push(x,-Math.tan(angle)*z,z);
            puddle.normals.push(0,Math.cos(angle),Math.sin(angle));
            puddle.uvs.push(0.5+x/2,0.5+z/2);
            puddle.colors.push(1,1,1,alpha);
        }
        const visibleFront=Math.max(...Array.from({length:segments},(_unused,j)=>puddle.positions[(segments+j)*3+2]));
        const referenceRadius=maxRadius*Math.sqrt(10/200);
        const outerFront=visibleFront+(8*ft*0.75-visibleFront*referenceRadius)/maxRadius;
        for(let i=2*segments;i<3*segments;i++) {
            const z=Math.min(puddle.positions[i*3+2],outerFront);
            puddle.positions[i*3+1]=-Math.tan(angle)*z;
            puddle.positions[i*3+2]=z;
        }
        for(let ring=0;ring<rings.length-1;ring++)for(let i=0;i<segments;i++) {
            const a=ring*segments+i,b=ring*segments+(i+1)%segments;
            puddle.indices.push(a,b,a+segments,b,b+segments,a+segments);
        }
    }
    for (const [index] of engines.entries()) {
        const puddle=mesh("Oil_spill_"+(index+1),14,10+index),segments=32;
        puddle.colors=[];
        for(const [radius,alpha] of [[0,1],[0.8,0.85],[1,0]])for(let i=0;i<segments;i++) {
            const a=i/segments*Math.PI*2;
            const r=radius*(1+0.08*Math.sin(3*a+index)+0.04*Math.cos(5*a));
            const x=r*Math.cos(a),z=r*Math.sin(a);
            puddle.positions.push(x,-Math.tan(angle)*z,z);
            puddle.normals.push(0,Math.cos(angle),Math.sin(angle));
            puddle.uvs.push(0.5+x/2,0.5+z/2);
            puddle.colors.push(1,1,1,alpha);
        }
        for(let ring=0;ring<2;ring++)for(let i=0;i<segments;i++) {
            const a=ring*segments+i,b=ring*segments+(i+1)%segments;
            puddle.indices.push(a,b,a+segments,b,b+segments,a+segments);
        }
    }
    for (const [index] of engines.entries()) {
        const group=8+index, military=mesh("Oil_Pan_Military_"+(index+1),8,group),
            civil=mesh("Oil_Pan_Civil_"+(index+1),9,group), inside=mesh("Oil_Pan_Inside_"+(index+1),10,group),
            label=mesh("Oil_Pan_Stencil_"+(index+1),12,group), fluid=mesh("Oil_Pan_Fluid_"+(index+1),14,group);
        const w=42*0.0254, l=54*0.0254, h=2*0.0254, thick=0.008;
        const level=point=>[point[0],point[1]-Math.tan(angle)*point[2],point[2]];
        box(inside,[0,0.009,0],[w,0.012,l],level);
        const phase=0.7+index*1.1;
        const pool=t=>{
            const r=0.82+0.09*Math.sin(t*3+phase)+0.055*Math.cos(t*5-phase)+0.025*Math.sin(t*7+0.3);
            return level([(w/2-thick)*r*Math.cos(t),0,-(l/2-thick)*r*Math.sin(t)]);
        };
        for(let j=0;j<48;j++) {
            const a=j*Math.PI/24,b=(j+1)*Math.PI/24;
            quad(fluid,[[0,0,0],pool(a),pool((a+b)/2),pool(b)]);
        }
        for(const target of [military,civil]) for(const s of [-1,1]) {
            box(target,[s*(w-thick)/2,h/2,0],[thick,h,l],level);
            box(target,[0,h/2,s*(l-thick)/2],[w,h,thick],level);
            const z=s*(l/2+0.006);
            tube(target,[[-0.13,h*0.7,z],[-0.13,h+0.065,z],[0.13,h+0.065,z],[0.13,h*0.7,z]].map(level),0.008,8);
        }
        const glyphs={
            O:["111","101","101","101","111"], I:["111","010","010","010","111"],
            L:["100","100","100","100","111"], N:["101","111","111","111","101"],
            Y:["101","101","010","010","010"], " ":["000","000","000","000","000"]
        };
        const text="OIL ONLY",pixel=0.006;
        for(const s of [-1,1]) for(let c=0;c<text.length;c++) for(let row=0;row<5;row++) for(let col=0;col<3;col++) {
            if(glyphs[text[c]][row][col]!=="1") continue;
            const x=s*(w/2+0.001), direction=s>0?-1:1;
            const z=direction*(c*4+col-text.length*2)*pixel, y=0.038-row*pixel;
            quad(label,[[x,y,z],[x,y,z+direction*pixel*0.8],
                [x,y-pixel*0.8,z+direction*pixel*0.8],[x,y-pixel*0.8,z]].map(level));
        }
    }
    const chunks=[], metadata=[];
    let length=0;
    function accessor(values, type, componentType, target, bounds={}) {
        const padding=(4-length%4)%4;
        if (padding) {chunks.push(Buffer.alloc(padding));length+=padding;}
        const size=componentType===5126?4:2, bytes=Buffer.alloc(values.length*size);
        values.forEach((value,index) => {
            assert.ok(Number.isFinite(value), "Non-finite generated geometry");
            if (size===4) bytes.writeFloatLE(value,index*4); else bytes.writeUInt16LE(value,index*2);
        });
        const view=model.bufferViews.length;
        model.bufferViews.push({buffer:0,byteOffset:length,byteLength:bytes.length,target});
        chunks.push(bytes);length+=bytes.length;
        const index=model.accessors.length, components=type==="VEC4"?4:type==="VEC3"?3:1;
        model.accessors.push({bufferView:view,componentType,count:values.length/components,type,...bounds});
        return index;
    }
    for (const entry of meshes) {
        const count=entry.positions.length/3;
        assert.ok(count<65536 && entry.indices.every(index => index<count), "Invalid mesh indices");
        const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
        entry.positions.forEach((value,index) => {const axis=index%3; min[axis]=Math.min(min[axis],value);max[axis]=Math.max(max[axis],value);});
        const padding=(4-length%4)%4;
        if(padding){chunks.push(Buffer.alloc(padding));length+=padding;}
        const vertices=Buffer.alloc(count*36);
        for(let vertex=0;vertex<count;vertex++){
            const offset=vertex*36, normal=entry.normals.slice(vertex*3,vertex*3+3);
            const tangent=unit(cross(Math.abs(normal[1])<0.95?[0,1,0]:[1,0,0],normal));
            for(let axis=0;axis<3;axis++){
                const value=entry.positions[vertex*3+axis];
                assert.ok(Number.isFinite(value),"Invalid vertex");
                vertices.writeFloatLE(value,offset+axis*4);
            }
            [...tangent,-1].forEach((value,axis)=>vertices.writeInt8(Math.round(value*127),offset+12+axis));
            [...normal,1].forEach((value,axis)=>vertices.writeInt8(Math.round(value*127),offset+16+axis));
            for(let axis=0;axis<2;axis++){
                const value=half(entry.uvs[vertex*2+axis]);
                vertices.writeUInt16LE(value,offset+20+axis*2); vertices.writeUInt16LE(value,offset+24+axis*2);
            }
            for(let axis=0;axis<4;axis++)
                vertices.writeUInt16LE(half(entry.colors?entry.colors[vertex*4+axis]:1),offset+28+axis*2);
        }
        const view=model.bufferViews.length;
        model.bufferViews.push({buffer:0,byteOffset:length,byteLength:vertices.length,byteStride:36,target:34962});
        chunks.push(vertices);length+=vertices.length;
        const attributes={};
        for(const [name,offset,type,componentType,bounds] of [
            ["POSITION",0,"VEC3",5126,{min,max}],["TANGENT",12,"VEC4",5120,{}],
            ["NORMAL",16,"VEC4",5120,{}],["TEXCOORD_0",20,"VEC2",5122,{}],
            ["TEXCOORD_1",24,"VEC2",5122,{}],["COLOR_0",28,"VEC4",5123,{}]
        ]){
            attributes[name]=model.accessors.length;
            model.accessors.push({bufferView:view,byteOffset:offset,componentType,count,type,...bounds});
        }
        // Match the clockwise winding used by the existing optimized MSFS meshes.
        const clockwise=[];
        for(let i=0;i<entry.indices.length;i+=3) clockwise.push(entry.indices[i],entry.indices[i+2],entry.indices[i+1]);
        const indices=accessor(clockwise,"SCALAR",5123,34963);
        const meshIndex=model.meshes.length;
        model.meshes.push({name:entry.name,primitives:[{attributes,indices,material:entry.material,mode:4,
            extras:{ASOBO_primitive:{PrimitiveCount:entry.indices.length/3,VertexType:"VTX",VertexVersion:2}}}]});
        model.nodes[entry.group].children.push(model.nodes.length);
        model.nodes.push({name:entry.name,mesh:meshIndex});
        metadata.push({name:entry.name,min,max,triangles:entry.indices.length/3});
    }
    for (const [index] of engines.entries()) for (const prefix of ["Lovis_Fuel_Puddle_","Lovis_Oil_Pan_","Lovis_Oil_Puddle_"]) {
        const group=model.nodes.find(node=>node.name===prefix+(index+1));
        const children=group.children;
        group.children=[model.nodes.length];
        const pitchNode={name:prefix+(index+1)+"_Pitch",children};
        model.nodes.push(pitchNode);
        if(prefix!=="Lovis_Oil_Pan_") {
            pitchNode.children=[model.nodes.length];
            model.nodes.push({name:prefix+(index+1)+"_Growth",children});
        }
    }
    for(const [index] of engines.entries()) {
        // The puddle LVar is percent of a 200-gallon ground spill; area follows volume.
        const gallons=[0,0.1,0.25,0.5,1,2,5,10,20,50,100,200];
        const input=accessor(gallons.map(value=>value/100),"SCALAR",5126,undefined,{min:[0],max:[2]});
        const positions=meshes.find(entry=>entry.name==="Fuel_spill_"+(index+1)).positions;
        const visibleFront=Math.max(...Array.from({length:32},(_unused,j)=>positions[(32+j)*3+2]));
        const referenceRadius=35*ft*Math.sqrt(10/200);
        const output=accessor(gallons.flatMap(value=>{
            const radius=35*0.3048*Math.sqrt(value/200);
            return [radius,radius/0.75,radius/0.75];
        }),"VEC3",5126,undefined);
        const shift=accessor(gallons.flatMap(value=>{
            const radius=35*ft*Math.sqrt(value/200);
            const z=value<=10?0:visibleFront*(referenceRadius-radius)/0.75;
            return [0,-Math.tan(angle)*z,z];
        }),"VEC3",5126,undefined);
        const growthNode=model.nodes.findIndex(item=>item.name==="Lovis_Fuel_Puddle_"+(index+1)+"_Growth");
        model.animations.push({name:"Lovis_Fuel_Puddle_"+(index+1)+"_Anim",
            channels:[{sampler:0,target:{node:growthNode,path:"scale"}}],
            samplers:[{input,output,interpolation:"LINEAR"}]});
        model.animations.push({name:"Lovis_Fuel_Puddle_"+(index+1)+"_Growth",
            channels:[{sampler:0,target:{node:growthNode,path:"translation"}}],
            samplers:[{input,output:shift,interpolation:"LINEAR"}]});
    }
    for(const [index] of engines.entries()) {
        const gallons=[0,1/128,2/128,4/128,8/128,16/128,32/128,64/128,1,2];
        const input=accessor(gallons,"SCALAR",5126,undefined,{min:[0],max:[2]});
        const output=accessor(gallons.flatMap(value=>{
            const radius=1.25*ft*Math.sqrt(value/(8/128));
            return [radius,radius,radius];
        }),"VEC3",5126,undefined);
        const growthNode=model.nodes.findIndex(item=>item.name==="Lovis_Oil_Puddle_"+(index+1)+"_Growth");
        model.animations.push({name:"Lovis_Oil_Puddle_"+(index+1)+"_Anim",
            channels:[{sampler:0,target:{node:growthNode,path:"scale"}}],
            samplers:[{input,output,interpolation:"LINEAR"}]});
    }
    for(const [index] of engines.entries()) {
        const capacity=42*54*2/231;
        const gallons=[0,1/128,2/128,4/128,8/128,16/128,32/128,1,capacity];
        const input=accessor(gallons.map(value=>2*value/capacity),"SCALAR",5126,undefined,{min:[0],max:[2]});
        const scales=accessor(gallons.flatMap(value=>{
            const size=Math.sqrt(Math.min(1,value/(32/128)));
            return [size,size,size];
        }),"VEC3",5126,undefined);
        const heights=accessor(gallons.flatMap(value=>[0,0.016+(2*0.0254-0.018)*value/capacity,0]),
            "VEC3",5126,undefined);
        const node=model.nodes.findIndex(item=>item.name==="Oil_Pan_Fluid_"+(index+1));
        model.animations.push({name:"Lovis_Oil_Pan_Fluid_"+(index+1)+"_Anim",
            channels:[{sampler:0,target:{node,path:"scale"}},{sampler:1,target:{node,path:"translation"}}],
            samplers:[{input,output:scales,interpolation:"LINEAR"},{input,output:heights,interpolation:"LINEAR"}]});
    }
    for(const [index] of engines.entries()) {
        const panStroke=panStrokes[index];
        for(const nodeIndex of [17+index,19+index]) {
            const node=model.nodes[nodeIndex], input=accessor([0,2],"SCALAR",5126,undefined,{min:[0],max:[2]});
            const output=accessor([0,0,0,0,panStroke,0],"VEC3",5126,undefined);
            model.animations.push({name:node.name+"_Height",
                channels:[{sampler:0,target:{node:nodeIndex,path:"translation"}}],
                samplers:[{input,output,interpolation:"LINEAR"}]});
        }
        for(const [prefix,nodeIndex] of [["Lovis_Oil_Pan_",8+index],["Lovis_Fuel_Puddle_",6+index],
            ["Lovis_Oil_Puddle_",10+index]]) {
            const node=model.nodes[nodeIndex], input=accessor([0,2],"SCALAR",5126,undefined,{min:[0],max:[2]});
            const [x,y,z]=node.translation, output=accessor([x,y,z,x,y+panStroke,z],"VEC3",5126,undefined);
            model.animations.push({name:prefix+(index+1)+"_Height",
                channels:[{sampler:0,target:{node:nodeIndex,path:"translation"}}],
                samplers:[{input,output,interpolation:"LINEAR"}]});
            const pitchNode=model.nodes.findIndex(item=>item.name===prefix+(index+1)+"_Pitch");
            const pitchInput=accessor([0,2],"SCALAR",5126,undefined,{min:[0],max:[2]});
            const sine=Math.sin(5*Math.PI/180),cosine=Math.cos(5*Math.PI/180);
            const pitchOutput=accessor([-sine,0,0,cosine,sine,0,0,cosine],"VEC4",5126,undefined);
            model.animations.push({name:prefix+(index+1)+"_Pitch",
                channels:[{sampler:0,target:{node:pitchNode,path:"rotation"}}],
                samplers:[{input:pitchInput,output:pitchOutput,interpolation:"LINEAR"}]});
        }
    }
    const worldMetadata=metadata.map(entry=>{
        const match=/^Fuel_spill_([12])$/.exec(entry.name);
        const pan=/^Oil_Pan_(?:Military|Civil|Inside|Stains|Stencil|Wear|Fluid)_([12])$/.exec(entry.name);
        const oil=/^Oil_spill_([12])$/.exec(entry.name);
        if(!match && !pan && !oil)return entry;
        const translation=model.nodes[match?5+Number(match[1]):pan?7+Number(pan[1]):9+Number(oil[1])].translation;
        const oilScale=1.25*ft*Math.sqrt(2/(8/128));
        const scale=match?[35*ft,35*ft/0.75,35*ft/0.75]:oil?[oilScale,oilScale,oilScale]:[1,1,1];
        const margin=match?35*ft:0;
        const radius=Math.hypot(Math.max(Math.abs(entry.min[1]),Math.abs(entry.max[1]))*scale[1],
            Math.max(Math.abs(entry.min[2]),Math.abs(entry.max[2]))*scale[2])+margin;
        return {min:[entry.min[0]*scale[0]+translation[0],translation[1]-radius,translation[2]-radius],
            max:[entry.max[0]*scale[0]+translation[0],translation[1]+radius+panStrokes[Number((match||pan||oil)[1])-1],
                translation[2]+radius]};
    });
    const boundsMin=[0,1,2].map(axis=>Math.min(...worldMetadata.map(entry=>entry.min[axis])));
    const boundsMax=[0,1,2].map(axis=>Math.max(...worldMetadata.map(entry=>entry.max[axis])));
    model.asset.extensions={ASOBO_asset_optimized:{MajorVersion:4,MinorVersion:4,
        BoundingBoxMin:boundsMin.join(" "),BoundingBoxMax:boundsMax.join(" ")}};
    model.extensionsUsed=["ASOBO_asset_optimized","MSFT_texture_dds"];
    model.buffers.push({uri:equipmentBinary,byteLength:length});
    const components=[
        '    <Component ID="Lovis_Preheater_Visibility" Node="Lovis_Preheater_Equipment">\n' +
        '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
        '        <VISIBILITY_CODE>'+visibility+'</VISIBILITY_CODE>\n' +
        '      </UseTemplate>\n    </Component>',
        '    <Component ID="Lovis_Preheater_Covers" Node="Lovis_Engine_Covers">\n' +
        '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
        '        <VISIBILITY_CODE>(L:Lovis_Preheat_Classic, number) 1 == if{ (L:Lovis_Engine_Covers_Installed, number) 1 == } els{ '+visibility+' }</VISIBILITY_CODE>\n' +
        '      </UseTemplate>\n    </Component>',
        ...[["Lovis_Classic_Preheater_Extras","Classic_Extras",visibility],
            ["Lovis_Classic_Cover_Extras","Classic_Cover_Extras","(L:Lovis_Engine_Covers_Installed, number) 1 =="]].map(([node,id,parent])=>
            '    <Component ID="Lovis_Preheater_'+id+'" Node="'+node+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>'+parent+' (L:Lovis_Preheat_Classic, number) 1 == and</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.flatMap((_engine,index)=>[
            ["Heater_"+index,"Paint_Military_"+index,visibility+" (L:Lovis_Preheat_Classic, number) 1 == (L:Lovis_Airframe_Civil, bool) 1 == and ! and"],
            ["Heater_Civil_"+index,"Paint_Civil_"+index,visibility+" (L:Lovis_Preheat_Classic, number) 1 == (L:Lovis_Airframe_Civil, bool) 1 == and and"],
            ["Hose_"+index,"Legacy_Hose_"+index,visibility+" (L:Lovis_Preheat_Classic, number) 1 != and"],
            ...["left","right"].map(half=>["Cover_front_"+half+"_"+index,"Legacy_Front_"+half+"_"+index,visibility+" (L:Lovis_Preheat_Classic, number) 1 != and"])
        ].map(([node,id,code])=>
            '    <Component ID="Lovis_Preheater_'+id+'" Node="'+node+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>'+code+'</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n    </Component>')),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Preheater_Exhaust_'+index+'" Node="Lovis_Preheater_Exhaust_'+index+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_FX">\n' +
            '        <FX_GUID>'+exhaustGuid+'</FX_GUID>\n' +
            '        <FX_CODE>'+exhaustCode+' (L:Lovis_Preheat_Classic, number) 1 != and</FX_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Preheater_Classic_Exhaust_'+index+'" Node="Lovis_Preheater_Classic_Exhaust_'+index+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_FX">\n' +
            '        <FX_GUID>'+classicExhaustGuid+'</FX_GUID>\n' +
            '        <FX_CODE>'+exhaustCode+' (L:Lovis_Preheat_Classic, number) 1 == and</FX_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.flatMap((engine,index)=>["Lovis_Preheater_Unit_","Lovis_Classic_Preheater_Unit_"].map(prefix=>{
            const panStroke=panStrokes[index],cartZ=engine[2]-0.25;
            const correction=(cartZ-contactZ)*(1/Math.cos(angle)**2)*Math.PI/180;
            const name=prefix+(index+1);
            return '    <Component ID="'+name+'_Height" Node="'+name+'">\n' +
                '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
                '        <ANIM_NAME>'+name+'_Height</ANIM_NAME>\n' +
                '        <ANIM_CODE>(A:CONTACT POINT COMPRESSION:'+(index+1)+', percent over 100) 0 max 1 min '+panStroke+
                ' * (A:PLANE PITCH DEGREES, degrees) abs '+Number(pitch[1])+' - '+correction+
                ' * - 0 max '+panStroke+' min '+panStroke+' / 100 *</ANIM_CODE>\n' +
                '      </UseTemplate>\n    </Component>';
        })),
        '    <Component ID="Lovis_Restraint_Visibility" Node="Lovis_Restraint_Equipment">\n' +
        '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
        '        <VISIBILITY_CODE>'+restraintVisibility+'</VISIBILITY_CODE>\n' +
        '      </UseTemplate>\n    </Component>',
        ...[["Pitot_Covers","Lovis_Pitot_Covers"],["Yoke_Bungee","Lovis_Yoke_Bungee"],["Gear_Pins","Lovis_Gear_Pins"],
            ["Oil_Cooler_Plug_1","Lovis_Oil_Cooler_Plug_1"],["Oil_Cooler_Plug_2","Lovis_Oil_Cooler_Plug_2"]].map(([variable,node])=>
            '    <Component ID="Lovis_Restraint_'+variable+'" Node="'+node+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>(L:Lovis_'+variable+'_Installed, number) 1 ==</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...[
            ["Gust_lock_aileron_left","Gust_Locks","Remove all gust locks"],
            ["Gust_lock_aileron_right","Gust_Locks","Remove all gust locks"],
            ["Gust_lock_elevator_left","Gust_Locks","Remove all gust locks"],
            ["Gust_lock_elevator_right","Gust_Locks","Remove all gust locks"],
            ["Gust_lock_rudder","Gust_Locks","Remove all gust locks"],
            ["Pitot_cover_upper","Pitot_Covers","Remove both pitot covers"],
            ["Pitot_cover_lower","Pitot_Covers","Remove both pitot covers"],
            ["Gear_pin_left","Gear_Pins","Remove both gear pins"],
            ["Gear_pin_right","Gear_Pins","Remove both gear pins"]
        ].map(([node,device,label])=>
            '    <Component ID="Lovis_Walkaround_'+node+'" Node="'+node+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Part_ID">\n' +
            '        <PART_ID>Lovis_Walkaround_'+node+'</PART_ID>\n' +
            '      </UseTemplate>\n' +
            '      <UseTemplate Name="ASOBO_GT_Interaction_LeftSingle_Code">\n' +
            '        <TOOLTIP_TITLE>'+label+'</TOOLTIP_TITLE>\n' +
            '        <TOOLTIPID>'+label+'</TOOLTIPID>\n' +
            '        <LEFT_SINGLE_CODE>(L:Lovis_'+device+'_Installed, number) 1 == ' +
            '(L:Lovis_'+device+'_Status, number) 1 == (L:Lovis_'+device+'_Status, number) -1 == or and ' +
            '(L:Lovis_'+device+'_Request, number) 0 == and (A:SIM ON GROUND, bool) and if{ 2 (&gt;L:Lovis_'+device+'_Request, number) }</LEFT_SINGLE_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Fuel_Puddle_'+(index+1)+'" Node="Lovis_Fuel_Puddle_'+(index+1)+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>(L:Lovis_Fuel_Puddle_'+(index+1)+', number) 0 &gt; (A:SIM ON GROUND, bool) and (A:GROUND VELOCITY, knots) 0.1 &lt;= and</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n' +
            '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
            '        <ANIM_NAME>Lovis_Fuel_Puddle_'+(index+1)+'_Height</ANIM_NAME>\n' +
            '        <ANIM_CODE>(A:CONTACT POINT COMPRESSION:'+(index+1)+', percent over 100) 0 max 1 min '+panStrokes[index]+
            ' * (A:PLANE PITCH DEGREES, degrees) abs '+Number(pitch[1])+' - '+
            ((engines[index][2]-1.5-contactZ)*(1/Math.cos(angle)**2)*Math.PI/180)+
            ' * - 0 max '+panStrokes[index]+' min '+panStrokes[index]+' / 100 *</ANIM_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.map((engine,index)=>{
            const panStroke=panStrokes[index];
            const correction=(engine[2]-1.5-contactZ)*(1/Math.cos(angle)**2)*Math.PI/180;
            return '    <Component ID="Lovis_Oil_Pan_'+(index+1)+'" Node="Lovis_Oil_Pan_'+(index+1)+'">\n' +
                '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
                '        <VISIBILITY_CODE>(L:Lovis_Oil_Pans_Installed, number) 1 == (A:SIM ON GROUND, bool) and</VISIBILITY_CODE>\n' +
                '      </UseTemplate>\n' +
                '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
                '        <ANIM_NAME>Lovis_Oil_Pan_'+(index+1)+'_Height</ANIM_NAME>\n' +
                '        <ANIM_CODE>(A:CONTACT POINT COMPRESSION:'+(index+1)+', percent over 100) 0 max 1 min '+panStroke+
                ' * (A:PLANE PITCH DEGREES, degrees) abs '+Number(pitch[1])+' - '+correction+
                ' * - 0 max '+panStroke+' min '+panStroke+' / 100 *</ANIM_CODE>\n' +
                '      </UseTemplate>\n    </Component>';
        }),
        ...engines.map((engine,index)=>{
            const panStroke=panStrokes[index];
            const correction=(engine[2]-1.5-contactZ)*(1/Math.cos(angle)**2)*Math.PI/180;
            return '    <Component ID="Lovis_Oil_Puddle_'+(index+1)+'" Node="Lovis_Oil_Puddle_'+(index+1)+'">\n' +
                '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
                '        <VISIBILITY_CODE>(L:Lovis_Oil_Puddle_'+(index+1)+', number) 0 &gt; (A:SIM ON GROUND, bool) and (A:GROUND VELOCITY, knots) 0.1 &lt;= and</VISIBILITY_CODE>\n' +
                '      </UseTemplate>\n' +
                '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
                '        <ANIM_NAME>Lovis_Oil_Puddle_'+(index+1)+'_Height</ANIM_NAME>\n' +
                '        <ANIM_CODE>(A:CONTACT POINT COMPRESSION:'+(index+1)+', percent over 100) 0 max 1 min '+panStroke+
                ' * (A:PLANE PITCH DEGREES, degrees) abs '+Number(pitch[1])+' - '+correction+
                ' * - 0 max '+panStroke+' min '+panStroke+' / 100 *</ANIM_CODE>\n' +
                '      </UseTemplate>\n    </Component>';
        }),
        ...engines.flatMap((_engine,index)=>["Lovis_Fuel_Puddle_","Lovis_Oil_Pan_","Lovis_Oil_Puddle_"].map(prefix=>
            '    <Component ID="'+prefix+(index+1)+'_Pitch" Node="'+prefix+(index+1)+'_Pitch">\n' +
            '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
            '        <ANIM_NAME>'+prefix+(index+1)+'_Pitch</ANIM_NAME>\n' +
            '        <ANIM_CODE>(A:PLANE PITCH DEGREES, degrees) abs '+Number(pitch[1])+' - 10 + 0 max 20 min 5 *</ANIM_CODE>\n' +
            '      </UseTemplate>\n    </Component>')),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Fuel_Puddle_'+(index+1)+'_Growth" Node="Lovis_Fuel_Puddle_'+(index+1)+'_Growth">\n' +
            ["Anim","Growth"].map(name=>
                '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
                '        <ANIM_NAME>Lovis_Fuel_Puddle_'+(index+1)+'_'+name+'</ANIM_NAME>\n' +
                '        <ANIM_CODE>(L:Lovis_Fuel_Puddle_'+(index+1)+', number) 0 max 100 min</ANIM_CODE>\n' +
                '      </UseTemplate>\n').join("")+
            '    </Component>'),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Oil_Puddle_'+(index+1)+'_Growth" Node="Lovis_Oil_Puddle_'+(index+1)+'_Growth">\n' +
            '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
            '        <ANIM_NAME>Lovis_Oil_Puddle_'+(index+1)+'_Anim</ANIM_NAME>\n' +
            '        <ANIM_CODE>(L:Lovis_Oil_Puddle_'+(index+1)+', number) 0 max 2 min 50 *</ANIM_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.flatMap((_engine,index)=>[["Military",0],["Civil",1]].map(([style,civil])=>
            '    <Component ID="Lovis_Oil_Pan_'+style+'_'+(index+1)+'" Node="Oil_Pan_'+style+'_'+(index+1)+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>(L:Lovis_Oil_Pans_Installed, number) 1 == (A:SIM ON GROUND, bool) and ' +
            '(L:Lovis_Airframe_Civil, bool) '+civil+' == and</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n    </Component>')),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Oil_Pan_Fluid_'+(index+1)+'" Node="Oil_Pan_Fluid_'+(index+1)+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
            '        <VISIBILITY_CODE>(L:Lovis_Oil_Pan_Content_'+(index+1)+', number) 0 &gt;</VISIBILITY_CODE>\n' +
            '      </UseTemplate>\n' +
            '      <UseTemplate Name="ASOBO_GT_Anim_Code">\n' +
            '        <ANIM_NAME>Lovis_Oil_Pan_Fluid_'+(index+1)+'_Anim</ANIM_NAME>\n' +
            '        <ANIM_CODE>(L:Lovis_Oil_Pan_Content_'+(index+1)+', number) 0 max '+(42*54*2/231)+
            ' min '+(100/(42*54*2/231))+' *</ANIM_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Fuel_Puddle_Click_'+(index+1)+'" Node="Fuel_spill_'+(index+1)+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_Part_ID">\n' +
            '        <PART_ID>Lovis_Fuel_Puddle_Click_'+(index+1)+'</PART_ID>\n' +
            '      </UseTemplate>\n' +
            '      <UseTemplate Name="ASOBO_GT_Interaction_LeftSingle_Code">\n' +
            '        <TOOLTIP_TITLE>Clean fuel spill</TOOLTIP_TITLE>\n' +
            '        <TOOLTIPID>Clean fuel spill</TOOLTIPID>\n' +
            '        <TT_DESCRIPTION_IS_DYNAMIC>True</TT_DESCRIPTION_IS_DYNAMIC>\n' +
            '        <TT_DESCRIPTION>(L:Lovis_Fuel_Puddle_'+(index+1)+'_Clean_Status, number) -1 == if{ \'Cleanup refused: park with brake set and engines stopped\' } els{ \'Park with brake set and engines stopped\' }</TT_DESCRIPTION>\n' +
            '        <LEFT_SINGLE_CODE>'+ownerReady+' (L:Lovis_Fuel_Puddle_'+(index+1)+'_Clean_Request, number) 0 == and if{ 1 (&gt;L:Lovis_Fuel_Puddle_'+(index+1)+'_Clean_Request, number) }</LEFT_SINGLE_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        '    <Component ID="Lovis_Restraint_Control_Locks">\n' +
        '      <UseTemplate Name="ASOBO_GT_Update">\n' +
        '        <FREQUENCY>30</FREQUENCY>\n' +
        '        <UPDATE_CODE>'+controlLockCode+'</UPDATE_CODE>\n' +
        '      </UseTemplate>\n    </Component>'
    ];
    const xml = '<?xml version="1.0" encoding="utf-8"?>\n' +
        '<ModelInfo guid="{4de9c8fb-fb52-45db-989a-9c9644a268fd}" version="1.1">\n' +
        '  <LODS><LOD minSize="0" ModelFile="LovisPreheater.gltf"/></LODS>\n' +
        '  <Behaviors>\n    <Include ModelBehaviorFile="Asobo\\Generic.xml"/>\n' +
        '    <Include ModelBehaviorFile="Asobo\\Generic\\FX.xml"/>\n' +
        components.join("\n")+'\n  </Behaviors>\n</ModelInfo>\n';
    const graphNodes=[
        ...restraints.filter(item=>item.name!=="Yoke_bungee" && !item.name.startsWith("Oil_cooler_plug_")).map(item=>({
            name:item.name, point:item.point, mouse:"Lovis_Walkaround_"+item.name
        })),
        ...engines.map((engine,index)=>({name:"Fuel_Puddle_"+(index+1),
            point:[engines[1-index][0],ground(engine[2]-1.5)+0.015,engine[2]-1.5],mouse:"Lovis_Fuel_Puddle_Click_"+(index+1)}))
    ];
    const graph='[Version]\nmajor = 1\nminor = 0\n\n[MainGraph.0]\ncoordinate_system = relative\nnodes = ' +
        graphNodes.map(item=>item.name).join(', ')+'\n\n'+graphNodes.map((item,index)=>
            '[Node.'+index+']\nname = '+item.name+'\ntag = '+item.name+'\npos = '+
            [item.point[0]/ft,item.point[1]/ft,item.point[2]/ft-Number(datum[1])].map(value=>value.toFixed(4)).join(', ')+
            '\ninteractiveVolume = 10, 10, 10\nmouserectLinked = '+item.mouse.toUpperCase()+
            '\ninteractionFile.0 = InteractionsPreset\\Asobo\\Preflight\\Simple_preflight_interaction\n').join('\n');
    return {model,binary:Buffer.concat(chunks),xml,components,metadata,engines,soundPositions,restraints,graph};
}
function attach(text) {
    const existing=/^\[model\.\d+\]\s*\r?\nmodel=\.\.\\model\.Preheater\\LovisPreheater\.xml\r?\nparent=exterior\r?\n/m;
    text=text.replace(existing,"");
    assert.ok(!text.includes("LovisPreheater"), "Unexpected preheater attachment");
    assert.match(text,/^withExterior_showInterior_hideFirstLod=(true|false)\s*$/m);
    return text.replace(/^withExterior_showInterior_hideFirstLod=(true|false)\s*$/m,
        "withExterior_showInterior_hideFirstLod=false").trimEnd()+"\n";
}
function detach(model) {
    const fields=["nodes","meshes","materials","buffers","bufferViews","accessors","images","textures","animations"];
    const previous=model.extras && model.extras.LovisPreheater;
    if(previous) {
        // Records embedded before streamer lettering did not track images/textures.
        const tracked=fields.filter(field=>previous.start[field]!==undefined);
        for(const field of tracked) {
            assert.equal((model[field]||[]).length,previous.end[field],"Geometry appended after preheater: "+field);
        }
        assert.equal(model.scenes[0].nodes.at(-1),previous.root,"Preheater scene reference changed");
        for(const field of tracked) if(model[field]) model[field].length=previous.start[field];
        assert.equal(model.scenes[0].nodes.pop(),previous.root,"Preheater scene reference changed");
        if(previous.bounds) {
            const optimized=model.asset.extensions.ASOBO_asset_optimized;
            optimized.BoundingBoxMin=previous.bounds.min;
            optimized.BoundingBoxMax=previous.bounds.max;
        }
        delete model.extras.LovisPreheater;
    }
    return model;
}
function integrate(model, equipment) {
    const fields=["nodes","meshes","materials","buffers","bufferViews","accessors","images","textures","animations"];
    detach(model);
    model.images=model.images||[]; model.textures=model.textures||[]; model.animations=model.animations||[];
    const start=Object.fromEntries(fields.map(field=>[field,model[field].length]));
    model.images.push(...equipment.images);
    for(const texture of equipment.textures) model.textures.push({extensions:{MSFT_texture_dds:{
        source:texture.extensions.MSFT_texture_dds.source+start.images}}});
    model.extensionsUsed=[...new Set([...(model.extensionsUsed||[]),"MSFT_texture_dds"])];
    for(const buffer of equipment.buffers)
        model.buffers.push({...buffer,uri:"..\\model.Preheater\\"+buffer.uri});
    for(const view of equipment.bufferViews) model.bufferViews.push({...view,buffer:view.buffer+start.buffers});
    for(const accessor of equipment.accessors)
        model.accessors.push({...accessor,bufferView:accessor.bufferView+start.bufferViews});
    model.materials.push(...equipment.materials.map(material=>{
        const texture=material.pbrMetallicRoughness.baseColorTexture;
        return texture?{...material,pbrMetallicRoughness:{...material.pbrMetallicRoughness,
            baseColorTexture:{...texture,index:texture.index+start.textures}}}:material;
    }));
    for(const mesh of equipment.meshes) model.meshes.push({...mesh,primitives:mesh.primitives.map(primitive=>({
        ...primitive,material:primitive.material+start.materials,indices:primitive.indices+start.accessors,
        attributes:Object.fromEntries(Object.entries(primitive.attributes).map(([key,value])=>[key,value+start.accessors]))
    }))});
    for(const node of equipment.nodes) {
        const entry={...node};
        if(entry.children) entry.children=entry.children.map(index=>index+start.nodes);
        if(entry.mesh!==undefined) entry.mesh+=start.meshes;
        model.nodes.push(entry);
    }
    for(const animation of equipment.animations) model.animations.push({...animation,
        samplers:animation.samplers.map(sampler=>({...sampler,input:sampler.input+start.accessors,output:sampler.output+start.accessors})),
        channels:animation.channels.map(channel=>({...channel,target:{...channel.target,node:channel.target.node+start.nodes}}))
    });
    model.scenes[0].nodes.push(start.nodes);
    const optimized=model.asset && model.asset.extensions && model.asset.extensions.ASOBO_asset_optimized;
    const originalBounds=optimized?{min:optimized.BoundingBoxMin,max:optimized.BoundingBoxMax}:null;
    if(optimized){
        for(const [key,combine] of [["BoundingBoxMin",Math.min],["BoundingBoxMax",Math.max]]){
            const wasArray=Array.isArray(optimized[key]);
            const original=wasArray?optimized[key]:optimized[key].split(" ").map(Number);
            const added=equipment.asset.extensions.ASOBO_asset_optimized[key].split(" ").map(Number);
            assert.ok(original.length===3 && original.every(Number.isFinite),"Invalid aircraft bounds");
            const bounds=original.map((value,axis)=>combine(value,added[axis]));
            optimized[key]=wasArray?bounds:bounds.join(" ");
        }
    }
    model.extras={...model.extras,LovisPreheater:{start,bounds:originalBounds,
        end:Object.fromEntries(fields.map(field=>[field,model[field].length])),root:start.nodes}};
    return model;
}
function integrateBehaviors(xml, components){
    xml=xml.replace(/\s*<Component ID="Lovis_(?:Chocks|Ground_Extinguishers)_Visibility"[\s\S]*?<\/Component>/g,"");
    xml=xml.replace(/\s*<Component ID="Lovis_(?:Preheater_(?:Visibility|Covers|Classic_Extras|Classic_Cover_Extras|(?:Classic_)?Exhaust_[01]|Paint_(?:Military|Civil)_[01]|Legacy_Hose_[01]|Legacy_Front_(?:left|right)_[01]|Unit_[12]_Height)|Classic_Preheater_Unit_[12]_Height|Fuel_Puddle_(?:(?:Click_)?[12](?:_(?:Pitch|Growth))?)|Oil_Puddle_[12](?:_(?:Pitch|Growth))?|Oil_Pan_(?:(?:Military|Civil|Fluid)_)?[12](?:_Pitch)?|Restraint_(?:Visibility|Control_Locks|Pitot_Covers|Yoke_Bungee|Gear_Pins|Bungee_Click|Oil_Cooler_Plug_[12]))"[\s\S]*?<\/Component>/g,"");
    xml=xml.replace(/\s*<Component ID="Lovis_Walkaround_[^"]+"[\s\S]*?<\/Component>/g,"");
    assert.equal((xml.match(/<\/Behaviors>/g)||[]).length,1,"Expected one model behavior section");
    if(!/<Include ModelBehaviorFile="Asobo\\Generic\\FX\.xml"\s*\/>/i.test(xml)){
        xml=xml.replace("<Behaviors>",'<Behaviors>\n<Include ModelBehaviorFile="Asobo\\Generic\\FX.xml"/>');
    }
    return xml.replace(/\s*<\/Behaviors>/,"\n"+components.join("\n")+"\n</Behaviors>");
}
function registerGraph(text) {
    if (/^\s*graph\s*=\s*navigation_graph_preflight\.cfg\s*$/mi.test(text)) return text;
    assert.ok(!/^\s*\[interactionmgr\.\d+\]/mi.test(text),"Existing interaction manager requires manual integration");
    return text.trimEnd()+"\n\n[interactionmgr.0]\ngraph = navigation_graph_preflight.cfg\n";
}
function write() {
    const graphConfigs=["lovis-dc3","lovis-dc3-21-seat","lovis-dc3-28-seat","lovis-dc3-cargo",
        "lovis-dc3-sleeper","lovis-c47","lovis-c47-cargo","lovis-c47-troop"].map(name=>{
        const directory=path.join(root,"SimObjects","Airplanes",name);
        const config=path.join(directory,"aircraft.cfg");
        return {directory,config,registered:registerGraph(fs.readFileSync(config,"utf8"))};
    });
    const result=build(fs.readFileSync(path.join(aircraft,"engines.cfg"),"utf8"),fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8"));
    const directory=path.join(aircraft,"model.Preheater");
    fs.mkdirSync(directory,{recursive:true});
    fs.writeFileSync(path.join(directory,"LovisPreheater.gltf"),JSON.stringify(result.model));
    fs.writeFileSync(path.join(directory,equipmentBinary),result.binary);
    fs.writeFileSync(path.join(directory,"LovisPreheater.xml"),result.xml);
    for(const [directoryName,modelName] of [
        ["PaxLeftDoor","dc3PAXL"],["Cargo","dc3_Cargo"],["PaxCargo","dc3_PaxCargo"],["PaxRightDoor","dc3PAXR"],
        ["PaxLeftDoorMOD","dc3PAXL"],["cargoMOD","dc3_Cargo"],["PaxCargoMOD","dc3_PaxCargo"]
    ]) {
        const directory=path.join(aircraft,"model."+directoryName);
        const gltf=path.join(directory,modelName+"_interior_LOD00.gltf");
        const model=JSON.parse(fs.readFileSync(gltf,"utf8"));
        detach(model);
        require("./Build-CabinHeat.cjs").build(model);
        fs.writeFileSync(path.join(directory,"LovisOxygenControls.bin"),
            require("./Build-OxygenAnimations.cjs").build(model));
        fs.writeFileSync(gltf,JSON.stringify(integrate(model,result.model)));
        const xmlPath=path.join(directory,modelName+"_interior.xml");
        let xml=integrateBehaviors(fs.readFileSync(xmlPath,"utf8"),result.components);
        fs.writeFileSync(xmlPath,xml);
    }
    for (const name of configurations) {
        const config=path.join(aircraft,"model.Lovis"+name,"model.cfg");
        fs.writeFileSync(config,attach(fs.readFileSync(config,"utf8")));
    }
    for (const {directory,config,registered} of graphConfigs) {
        const graphDirectory=path.join(directory,"navigation_graph");
        fs.mkdirSync(graphDirectory,{recursive:true});
        fs.writeFileSync(path.join(graphDirectory,"navigation_graph_preflight.cfg"),result.graph);
        fs.writeFileSync(config,registered);
    }
    require("./Build-PreheaterSound.cjs").write(result.soundPositions);
    console.log("Built shared preheater and embedded it in all seven LoVis cockpit models for exterior rendering.");
}
if (require.main === module) write();
module.exports={build,attach,detach,integrate,integrateBehaviors,configurations,visibility,exhaustCode,
    restraintVisibility,controlLockCode,restraintPoints,coolerPlug,registerGraph,write};
