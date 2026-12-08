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
const exhaustGuid="{07E2893C-247A-4A87-B857-5B56BCCDEF54}";
// Gust locks, pitot covers and yoke bungee are independent of the Duckworks chocks; the owner gauge sets
// L:Lovis_Gust_Locks_Installed on a parked load and from the EFB, and clears it once airborne.
const restraintsInstalled="(L:Lovis_Gust_Locks_Installed, number) 1 == (A:SIM ON GROUND, bool) and";
const restraintVisibility=restraintsInstalled+" (A:GROUND VELOCITY, knots) 0.5 &lt; and";
const controlLockCode=restraintsInstalled+" if{ 0 (&gt;K:AILERON_SET) 0 (&gt;K:ELEVATOR_SET) 0 (&gt;K:RUDDER_SET) }";
// Aircraft-frame feet (longitudinal, lateral, vertical from the reference datum). The exterior mesh is
// encrypted; these were adjusted from two rounds of December 7 MSFS screenshots and remain estimates.
// Ailerons sit at the aileron/flap junction (lowered for 5 deg outer-panel dihedral), elevators across the
// gap between their inboard ends and the fuselage,
// and both pitot heads are stacked on the centerline mast (the lower head reaches further forward, so each
// cover has its own point; the point is the open tip and the sleeve runs aft over the tube). Yoke anchors
// are the inboard wheel rims at neutral elevator/aileron animation frames (the rest pose sits ~0.1 m
// forward), measured from the cockpit model's HANDLING_YOKE_Lever_StickLR meshes, so they are per side.
const restraintPoints={
    aileron:{lon:-31.2, lat:20.7, vert:-2.403, pitch:10, roll:5, gap:0.12},
    elevator:{lon:-63.75, lat:1.6, vert:2.083, pitch:5, gap:0.08},
    rudder:{lon:-64.75, lat:0, vert:4.6},
    pitot:{upper:{lon:-5.433, lat:0, vert:-4.8}, lower:{lon:-5.633, lat:0, vert:-5.5}},
    yoke:{pilot:{lon:-6.222, lat:0.804, vert:1.063}, copilot:{lon:-6.229, lat:-0.869, vert:1.093}}
};
const streamerTexture="LOVIS_REMOVE_BEFORE_FLIGHT_ALB.PNG";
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
    const wingZ = (Number(datum[1]) + Number(wing[1])) * ft;
    const ground = z => contactY - Math.tan(angle) * (z - contactZ);
    const engines = [0, 1].map(index => {
        const match = new RegExp("^Engine\\." + index + "\\s*=\\s*([-\\d.]+),\\s*([-\\d.]+),\\s*([-\\d.]+)", "mi").exec(engineConfig);
        assert.ok(match, "Missing engine position: " + index);
        return [Number(match[2]) * ft, Number(match[3]) * ft, (Number(datum[1]) + Number(match[1])) * ft];
    });
    const model = {
        asset: {version:"2.0", generator:"LoVis exterior preheater"},
        scene:0, scenes:[{nodes:[0]}], nodes:[{name:"Lovis_Ground_Equipment", children:[1,2]},
            {name:"Lovis_Preheater_Equipment", children:[]},{name:"Lovis_Restraint_Equipment", children:[]}],
        meshes:[], materials:[], buffers:[], bufferViews:[], accessors:[]
    };
    for (const [name, color, metallic, roughness] of [
        ["Heater painted steel", [0.19,0.23,0.18,1], 0.35, 0.8],
        ["Insulating canvas", [0.10,0.105,0.11,1], 0, 0.95],
        ["Duct and straps", [0.075,0.07,0.06,1], 0, 0.95],
        ["Hardware", [0.35,0.34,0.30,1], 0.7, 0.65],
        ["Insulating front panel", [0.30,0.045,0.035,1], 0, 0.95],
        ["Gust lock padding", [0.36,0.06,0.045,1], 0, 0.9],
        ["Remove before flight streamer", [1,1,1,1], 0, 0.85]
    ]) model.materials.push({name, pbrMetallicRoughness:{baseColorFactor:color, metallicFactor:metallic, roughnessFactor:roughness}, doubleSided:true});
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
    function tube(target, points, radius, segments = 12, ribbed = false) {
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
        for (let i=0;i<rings.length-1;i++) for (let j=0;j<segments;j++)
            quad(target,[rings[i][j],rings[i][(j+1)%segments],rings[i+1][(j+1)%segments],rings[i+1][j]]);
    }
    function curve(points) {
        const output = [];
        for (let i=0;i<points.length-1;i++) {
            const a=points[Math.max(0,i-1)], b=points[i], c=points[i+1], d=points[Math.min(points.length-1,i+2)];
            const steps = Math.max(8, Math.ceil(Math.hypot(...subtract(c,b))/0.035));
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
        const painted=mesh("Heater_"+index,0), canvas=mesh("Cover_"+index,1),
            dark=mesh("Duct_and_skids_"+index,2), metal=mesh("Hardware_"+index,3);
        const onGround = point => [point[0],ground(point[2])+point[1]*Math.cos(angle),point[2]+point[1]*Math.sin(angle)];
        box(painted,[cartX,0.48,cartZ],[0.86,0.65,1.05],onGround);
        for (const rail of [-0.34,0.34]) {
            box(dark,[cartX+rail,0.07,cartZ],[0.085,0.10,1.35],onGround);
            for (const end of [-0.42,0.42]) box(metal,[cartX+rail,0.18,cartZ+end],[0.065,0.25,0.065],onGround);
        }
        for (const end of [-0.53,0.53]) box(metal,[cartX,0.22,cartZ+end],[1.0,0.055,0.055],onGround);
        for (const height of [0.34,0.59]) for (const lateral of [-0.34,0.34])
            box(metal,[cartX+lateral,height,cartZ+0.535],[0.035,0.035,0.018],onGround);
        tube(metal,[onGround([cartX+0.25,0.80,cartZ-0.27]),onGround([cartX+0.25,1.30,cartZ-0.27])],0.065);
        box(dark,[cartX+0.25,1.33,cartZ-0.27],[0.20,0.03,0.20],onGround);
        model.nodes[1].children.push(model.nodes.length);
        model.nodes.push({name:"Lovis_Preheater_Exhaust_"+index,
            translation:onGround([cartX+0.25,1.38,cartZ-0.27]),
            rotation:[Math.sin(angle/2),0,0,Math.cos(angle/2)]});
        // Keep the legacy WaveData origin in model space, at ground beneath the heater.
        soundPositions.push(onGround([cartX,0,cartZ]));
        tube(painted,[onGround([cartX-0.16,0.92,cartZ-0.34]),onGround([cartX-0.16,0.92,cartZ+0.30])],0.13,20);
        for (const lateral of [-0.36,0.36]) tube(metal,[
            onGround([cartX+lateral,0.81,cartZ-0.14]),
            onGround([cartX+lateral,0.98,cartZ-0.14]),
            onGround([cartX+lateral,0.98,cartZ+0.18]),
            onGround([cartX+lateral,0.81,cartZ+0.18])
        ],0.02,8);
        for (let vent=0;vent<6;vent++)
            box(dark,[cartX+side*0.437,0.40,cartZ-0.32+vent*0.12],[0.01,0.23,0.025],onGround);

        // The aft overlap and blanket profile are provisional fits to the wing/nacelle junction.
        const front=z-0.32, rear=wingZ-1.35, radius=0.86, sectors=64, slices=24;
        assert.ok(rear<front-1,"Insufficient nacelle cover length");
        function coverPoint(t,a,offset=0) {
            const swell=(0.77-radius)*(1-t);
            const quilt=0.012*Math.sin(a*16+t*12*Math.PI)*Math.sin(a*16-t*12*Math.PI);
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
            const frontPanel=mesh("Cover_front_"+half+"_"+index,4);
            const ring=(a,r)=>[x+sign*Math.max(0.004,Math.abs(r*Math.cos(a))),y+r*Math.sin(a),front];
            for(let segment=0;segment<sectors/2;segment++){
                const angles=[start+segment/sectors*Math.PI*2,start+(segment+1)/sectors*Math.PI*2];
                quad(frontPanel,[ring(angles[0],0.22),ring(angles[1],0.22),ring(angles[1],radius),ring(angles[0],radius)]);
            }
        }
        for (const position of [rear+0.10,front-0.09]) {
            const ring=Array.from({length:sectors+1},(_unused,j) => {
                const a=j/sectors*Math.PI*2;
                return coverPoint((position-rear)/(front-rear),a,0.024);
            });
            tube(dark,ring,0.016,6);
            box(metal,[x+side*(radius+0.03),y,position],[0.035,0.065,0.07]);
        }
        const stitching=mesh("Quilting_"+index,2), diamonds=32, rows=12;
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
            onGround([cartX-side*0.43,0.38,cartZ]),
            [cartX-side*0.78,ground(cartZ)+0.22,cartZ],
            [x+side*0.85,ground(z-0.70)+0.22,z-0.70],
            [x+side*0.30,ground(z-0.70)+0.30,z-0.70],
            [x,y-1.28,z-0.70],
            [x,y-0.80,z-0.70]
        ]);
        tube(mesh("Hose_"+index,2),hose,0.16,12,true);
        tube(metal,[[x,y-0.91,z-0.70],[x,y-0.79,z-0.70]],0.18,20);
    }
    const aircraftPoint=({lon,lat,vert})=>[lat*ft,vert*ft,(Number(datum[1])+lon)*ft];
    const restraints=[];
    function streamer(name,top,lateral){
        const ribbon=mesh(name,6,2), length=0.75, width=0.06, steps=10;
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
        const sleeve=mesh("Pitot_cover_"+label,6,2);
        tube(sleeve,[[tip[0],tip[1],tip[2]+0.03],[tip[0],tip[1],tip[2]-0.30]],0.035,12);
        box(sleeve,[tip[0],tip[1],tip[2]+0.03],[0.07,0.07,0.012]);
        // Tie each streamer to the side of its sleeve; opposite sides keep the upper one clear of the lower cover.
        streamer("Pitot_cover_"+label+"_streamer",[tip[0]+sign*0.034,tip[1],tip[2]-0.15],sign);
        restraints.push({name:"Pitot_cover_"+label,point:tip});
    }
    gustLock("Gust_lock_rudder",aircraftPoint(restraintPoints.rudder),true);
    const yoke=[restraintPoints.yoke.pilot,restraintPoints.yoke.copilot].map(aircraftPoint);
    // Elastic bungee cord sagging between the wheels, with a wire hook around each inboard rim.
    const bungee=mesh("Yoke_bungee",2,2), hooks=mesh("Yoke_bungee_hooks",3,2);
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
        const index=model.accessors.length, components=type==="VEC3"?3:1;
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
            for(let axis=0;axis<4;axis++) vertices.writeUInt16LE(0x3c00,offset+28+axis*2);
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
    const boundsMin=[0,1,2].map(axis=>Math.min(...metadata.map(entry=>entry.min[axis])));
    const boundsMax=[0,1,2].map(axis=>Math.max(...metadata.map(entry=>entry.max[axis])));
    model.asset.extensions={ASOBO_asset_optimized:{MajorVersion:4,MinorVersion:4,
        BoundingBoxMin:boundsMin.join(" "),BoundingBoxMax:boundsMax.join(" ")}};
    model.extensionsUsed=["ASOBO_asset_optimized","MSFT_texture_dds"];
    model.buffers.push({uri:"LovisPreheater.bin",byteLength:length});
    const components=[
        '    <Component ID="Lovis_Preheater_Visibility" Node="Lovis_Preheater_Equipment">\n' +
        '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
        '        <VISIBILITY_CODE>'+visibility+'</VISIBILITY_CODE>\n' +
        '      </UseTemplate>\n    </Component>',
        ...engines.map((_engine,index)=>
            '    <Component ID="Lovis_Preheater_Exhaust_'+index+'" Node="Lovis_Preheater_Exhaust_'+index+'">\n' +
            '      <UseTemplate Name="ASOBO_GT_FX">\n' +
            '        <FX_GUID>'+exhaustGuid+'</FX_GUID>\n' +
            '        <FX_CODE>'+exhaustCode+'</FX_CODE>\n' +
            '      </UseTemplate>\n    </Component>'),
        '    <Component ID="Lovis_Restraint_Visibility" Node="Lovis_Restraint_Equipment">\n' +
        '      <UseTemplate Name="ASOBO_GT_Visibility_Code">\n' +
        '        <VISIBILITY_CODE>'+restraintVisibility+'</VISIBILITY_CODE>\n' +
        '      </UseTemplate>\n    </Component>',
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
    return {model,binary:Buffer.concat(chunks),xml,components,metadata,engines,soundPositions,restraints};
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
    const fields=["nodes","meshes","materials","buffers","bufferViews","accessors","images","textures"];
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
        delete model.extras.LovisPreheater;
    }
    return model;
}
function integrate(model, equipment) {
    const fields=["nodes","meshes","materials","buffers","bufferViews","accessors","images","textures"];
    detach(model);
    model.images=model.images||[]; model.textures=model.textures||[];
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
    model.scenes[0].nodes.push(start.nodes);
    const optimized=model.asset && model.asset.extensions && model.asset.extensions.ASOBO_asset_optimized;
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
    model.extras={...model.extras,LovisPreheater:{start,
        end:Object.fromEntries(fields.map(field=>[field,model[field].length])),root:start.nodes}};
    return model;
}
function integrateBehaviors(xml, components){
    xml=xml.replace(/\s*<Component ID="Lovis_(?:Preheater_(?:Visibility|Exhaust_[01])|Restraint_(?:Visibility|Control_Locks))"[\s\S]*?<\/Component>/g,"");
    assert.equal((xml.match(/<\/Behaviors>/g)||[]).length,1,"Expected one model behavior section");
    if(!/<Include ModelBehaviorFile="Asobo\\Generic\\FX\.xml"\s*\/>/i.test(xml)){
        xml=xml.replace("<Behaviors>",'<Behaviors>\n<Include ModelBehaviorFile="Asobo\\Generic\\FX.xml"/>');
    }
    return xml.replace(/\s*<\/Behaviors>/,"\n"+components.join("\n")+"\n</Behaviors>");
}
function write() {
    const result=build(fs.readFileSync(path.join(aircraft,"engines.cfg"),"utf8"),fs.readFileSync(path.join(aircraft,"flight_model.cfg"),"utf8"));
    const directory=path.join(aircraft,"model.Preheater");
    fs.mkdirSync(directory,{recursive:true});
    fs.writeFileSync(path.join(directory,"LovisPreheater.gltf"),JSON.stringify(result.model));
    fs.writeFileSync(path.join(directory,"LovisPreheater.bin"),result.binary);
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
        fs.writeFileSync(xmlPath,integrateBehaviors(fs.readFileSync(xmlPath,"utf8"),result.components));
    }
    for (const name of configurations) {
        const config=path.join(aircraft,"model.Lovis"+name,"model.cfg");
        fs.writeFileSync(config,attach(fs.readFileSync(config,"utf8")));
    }
    require("./Build-PreheaterSound.cjs").write(result.soundPositions);
    console.log("Built shared preheater and embedded it in all seven LoVis cockpit models for exterior rendering.");
}
if (require.main === module) write();
module.exports={build,attach,detach,integrate,integrateBehaviors,configurations,visibility,exhaustCode,
    restraintVisibility,controlLockCode,restraintPoints,write};
