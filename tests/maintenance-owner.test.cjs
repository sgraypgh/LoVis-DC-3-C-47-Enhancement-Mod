"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const sourceDirectory=path.resolve(__dirname,"..","src","maintenance");
const generatedDirectory=process.env.LOVIS_TEST_GENERATED_DIR ||
    path.resolve(__dirname,"..",".build","maintenance");
const {Owner}=require(path.join(sourceDirectory,"LovisAutomaticOwner20261122.js"));
const {Scheduler,execute}=require(path.join(sourceDirectory,"LovisAutomaticOwner20261122-rpn.js"));
const {parse,Machine}=require(path.join(sourceDirectory,"LovisXmlMaintenanceBarrier20261121-rpn.cjs"));
const maintenanceMetadata=require(path.join(sourceDirectory,"programs-template.json")).metadata;
const meta={...require(path.join(sourceDirectory,"LovisGroundPilot20261121-meta.json")),
    fields:maintenanceMetadata.fields,maintenanceItems:maintenanceMetadata.maintenanceItems,
    maintenanceSupplies:maintenanceMetadata.maintenanceSupplies,serviceItems:maintenanceMetadata.serviceItems};
const shim={exports:require("./fixtures/msfs-wasm.cjs")};
test("electrical component metadata excludes hydraulic lines",()=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    const lines=programs.metadata.electricalComponentIndexes.line;
    assert.equal(lines.MAIN_BATTERY_LINE,1);
    assert.equal(Object.hasOwn(lines,"PUMPSUCTION"),false);
    assert.equal(Object.hasOwn(lines,"MAINHYDRAULICLINE"),false);
});
let serial=0;
const id=()=>String(++serial).padStart(32,"0");
const generatorName=engine=>engine===1?"LH_Alternator":"RH_Alternator";
const generatorLine=engine=>engine===1?"LH_Alternator_Line":"RH_Alternator_Line";
function setup(t,options={},shared) {
    const f=shared||shim.exports.fixture(t,options),a=f.open();a.init();
    a.avars.set("MOTION SIMULATION",1);
    let title=meta.titles[0],incarnation=id(),epoch=0;
    const native=new Map([["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1]]);
    const initial={values:meta.fields.map(n=>n==="L:Lovis_Wear_Enabled"?1:/Wear_/.test(n)?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values[0]=10;initial.values[1]=10;initial.values[2]=40;initial.values[3]=40;
    initial.values[177]=-1;
    initial.values[182]=initial.values[183]=-1;
    for(const [i,n]of meta.fields.entries())native.set(n,initial.values[i]);
    const failures=[],published=[];
    let owner,Instrument,pilotSquawk=null;
    const adapter={
        GetSimVarValue:(n,u)=>owner.get(n,u),
        SetSimVarValue:(n,u,v)=>owner.set(n,u,v)
    };
    vm.runInNewContext(fs.readFileSync(path.join(generatedDirectory,"LovisAutomaticOwner20261122-gauge.js"),"utf8"),{
        BaseInstrument:class {},SimVar:adapter,registerInstrument:(n,c)=>Instrument=c,
        window:{},Number,Math
    });
    const gauge=new Instrument();
    gauge.writeStore=(key,value)=>owner.log(key,value);
    function request(op,body={}) {
        const reply=a.sendRaw({version:1,id:id(),title,incarnation,epoch,operation:op,body});
        epoch=reply.epoch;
        if(!["hello","opened","committed","closed","projected","published","frame_ready","clear_requested","log_read","pilot_squawk_queued",
            "checkpoint_read","checkpoint_read_unavailable","checkpoint_read_busy","journal_review","journal_review_unavailable",
            "record_missing","record_exists","record_probe_unavailable","record_initialized",
            "parked_clear","parked_committed","parked_review","parked_recovered","parked_recovered_resume",
            "parking_dispatched","parking_return_refused","parking_dispatch_unknown",
            "parking_connection_failed","parking_definition_failed","invalid_parking_position","shimmy_released","tires_released"].includes(reply.status))
            throw Error(reply.status);
        return reply;
    }
    const env={
        title:()=>title,incarnation:()=>incarnation,simulationTime:()=>options.time===undefined?0:options.time,
        get:(n,u)=>{
            const normalized=n.replace(/'([^']+)'_n/g,"$1");
            if(options.invalid===normalized)return NaN;
            if(normalized==="E:SIMULATION TIME")return options.time===undefined?0:options.time;
            const name=normalized.startsWith("A:")?normalized.slice(2):normalized;
            if(name==="ELECTRICAL BATTERY LEVEL:Main_Battery")
                return a.avars.get("ELECTRICAL BATTERY LEVEL:1")??0;
            if(name==="L:Lovis_Service_Aircraft")
                a.vars.get("Lovis_Service_Aircraft").value=native.get(name)||0;
            if(name==="L:Lovis_Cmd_Service_Battery")
                a.vars.get("Lovis_Cmd_Service_Battery").value=native.get(name)||0;
            return native.get(name)||0;
        },
        xml:owner=>{
            if(native.get("ELECTRICAL MASTER BATTERY:Main_Battery"))
                owner.set("L:Lovis_Model_Battery_Current","number",
                    owner.get("L:Lovis_Model_Battery_Current","number"));
        },
        async beginFrame(dt) {
            if(!options.freezeClock)options.time=(options.time??0)+dt;
            pilotSquawk=request("begin").pilotSquawk||null;
        },
        pilotSquawkRequested:()=>pilotSquawk,
        async readCheckpoint() { return request("checkpoint_read"); },
        report:reason=>failures.push(reason),
        async open({mode,initial}) {
            request("hello");
            return request(mode==="create"?"create":"open",mode==="create"?{confirmCreate:true,state:initial}:{});
        },
        async project(state) {
            request("project");
            for(const [i,n]of meta.fields.entries())native.set(n,state.values[i]);
        },
        async publish(writes,title,incarnation,proof) {
            if(options.failProjection) {
                const interrupt=(instance,name)=>{
                    if("L:"+name===options.failProjection)instance.reset();
                    else f.options.onNumericWrite=interrupt;
                };
                f.options.onNumericWrite=interrupt;
            }
            published.push(...writes);
            const operation=proof?(proof.action==="recover"?"generator_recovery_publish":"generator_test_publish"):"publish";
            const body={sequence:owner.sequence+1,outputs:writes};
            if(proof){body.savedRevision=proof.revision;body.savedChecksum=proof.checksum;
                body.confirmedAt=options.dispatchTime===undefined?proof.confirmedAt:options.dispatchTime;}
            try {request(operation,body);}
            finally {
                for(const w of writes) {
                    const variable=a.vars.get(w.name.slice(2));
                    if(variable)native.set(w.name,variable.value);
                }
            }
        },
        async commit(packet) {
            const reply=request("commit",{sequence:packet.sequence,state:packet.state,
                checkpoint:packet.checkpoint,clearApplied:packet.clearApplied===true});
            if(options.dropCommitReply)throw Error("reply_unknown");
            return reply;
        },
        async prepareGeneratorJournal(packet) {
            return request("generator_test_journal_prepare",{sequence:packet.sequence,state:packet.state,
                checkpoint:true,clearApplied:false,savedRevision:packet.savedRevision,
                savedChecksum:packet.savedChecksum,generator:packet.generator,testId:packet.testId});
        },
        releaseShimmy:async()=>request("shimmy_release"),
        releaseTires:async()=>request("tire_release"),
        close:async()=>request("close")
    };
    owner=new Owner(env,{...meta,classicShipBatteryCapacityAh:
        require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json")).metadata.classicShipBatteryCapacityAh});
    gauge._automaticOwner=owner;a.title(title);
    return {f,a,owner,gauge,native,initial,options,failures,published,env,request,
        start:mode=>{
            const mapping=maintenanceMetadata.mappings.find(entry=>entry.title===title);
            gauge.aircraftVariant=mapping?mapping.variant.toLowerCase():null;
            gauge.airframe=mapping?mapping.airframe:null;
            return owner.start({enable:true,confirmSingleWriter:true,confirmProjection:true,
                title,incarnation,mode,initial},gauge);
        },
        title(t){title=t;a.title(t);},incarnation(t){incarnation=t;}};
}
function poweredGeneratorTest(t,options={},shared) {
    const e=setup(t,options,shared);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:1",1);
    e.a.avars.set("ELECTRICAL BUS VOLTAGE:1",28);
    for(const engine of [1,2]) {
        e.a.vars.get("Lovis_Fail_Gen"+engine).value=0;
        e.a.vars.set("Lovis_Fire_Eng"+engine,{id:5100+engine,value:0});
        for(const [name,value]of [
            ["GENERAL ENG RPM:"+engine,1100],["GENERAL ENG COMBUSTION:"+engine,1],
            ["GENERAL ENG MASTER ALTERNATOR:"+engine,1],
            ["ELECTRICAL GENERATOR SWITCH:"+generatorName(engine),1],
            ["ELECTRICAL GENERATOR ACTIVE:"+generatorName(engine),1],
            ["ELECTRICAL GENERATOR VOLTAGE:"+generatorName(engine),28],
            ["ELECTRICAL GENERATOR AMPS:"+generatorName(engine),30],
            ["LINE CONNECTION ON:"+generatorLine(engine),1],
            ["L:1:Lovis_Gen"+engine+"_Isolation_Enabled",1]
        ]){
            e.native.set(name,value);
            if(!name.startsWith("L:"))e.a.avars.set(name,value);
        }
        e.a.avars.set("ELECTRICAL GENERATOR SWITCH:"+engine,1);
        e.a.avars.set("ELECTRICAL GENERATOR ACTIVE:"+engine,1);
        e.a.avars.set("ELECTRICAL GENERATOR VOLTAGE:"+engine,28);
        e.a.avars.set("ELECTRICAL GENERATOR AMPS:"+engine,30);
        e.a.avars.set("LINE CONNECTION ON:"+(engine===1?4:6),1);
    }
    return e;
}
function generatorTestRequest(e,generator=1) {
    return {title:e.owner.title,incarnation:e.owner.incarnation,generator,
        testId:"a".repeat(32),action:"apply",confirm:true};
}
test("native pilot report queue is committed once and blocks clear while open",async t=>{
    const e=setup(t);
    await e.start("create");
    const report="a".repeat(32);
    const payload={action:"open",report,system:"ENGINE_1",symptom:"Rough",remarks:"In%20climb"};
    const queued=e.request("pilot_squawk_request",payload);
    assert.throws(()=>e.request("pilot_squawk_request",payload),/pilot_squawk_refused/);
    await e.owner.frame(0);
    const log=e.request("log_read").state.log;
    assert.ok(log.some(line=>line.includes("PILOT_SQK_REQUEST:"+queued.id+":OPEN:"+report)));
    assert.throws(()=>e.request("clear_request",{expectedLog:log}),/clear_pilot_squawk_open/);
    await e.owner.frame(0.1);
    assert.equal(e.owner.state.log.filter(line=>line.includes(":OPEN:"+report)).length,1);
    const saved=e.request("checkpoint_read");
    assert.ok(saved.state.log.some(line=>line.includes(":OPEN:"+report)));
});
test("native acknowledgment is checkpointed and unread mechanic reports block log clearing",async t=>{
    const e=setup(t);
    await e.start("create");
    const report="a".repeat(32);
    e.env.xml=()=>{
        e.gauge.recordLog("PILOT_SQK_REQUEST:"+report+":OPEN:"+report+":GEAR:INDICATION:",true);
        e.gauge.recordLog("MECHANIC_REPORT:"+report+":NO_FINDINGS:CLEAR",true);
        e.gauge.recordLog("PILOT_SQK_REQUEST:"+report+":CLOSE:"+report,true);
    };
    await e.owner.frame(0.2);
    e.env.xml=()=>{};
    const log=e.request("log_read").state.log;
    assert.throws(()=>e.request("clear_request",{expectedLog:log}),/clear_pilot_squawk_open/);
    const queued=e.request("pilot_squawk_request",{action:"ack",report,system:"",symptom:"",remarks:""});
    await e.owner.frame(0.1);
    const saved=e.request("checkpoint_read");
    assert.ok(saved.state.log.some(line=>line.includes("PILOT_SQK_REQUEST:"+queued.id+":ACK:"+report)));
    e.request("clear_request",{expectedLog:saved.state.log});
});
test("parked mechanic follow-up and acknowledgment survive native owner reload",async t=>{
    const e=setup(t);
    await e.start("create");
    e.gauge.cockpitRestored=true;
    const report="a".repeat(32);
    e.request("pilot_squawk_request",{action:"open",report,system:"GEAR",symptom:"INDICATION",remarks:""});
    await e.owner.frame(0.2);
    assert.ok(e.owner.state.log.some(line=>line.includes("MECHANIC_REPORT:"+report+":NO_FINDINGS:")));
    assert.ok(e.owner.state.log.some(line=>line.includes(":CLOSE:"+report)));
    e.a.reset();
    const reopened=setup(t,{},e.f);
    await reopened.start("open");
    assert.ok(reopened.owner.state.log.some(line=>line.includes("MECHANIC_REPORT:"+report+":NO_FINDINGS:")));
    reopened.request("pilot_squawk_request",{action:"ack",report,system:"",symptom:"",remarks:""});
    await reopened.owner.frame(0.2);
    assert.ok(reopened.request("checkpoint_read").state.log.some(line=>line.includes(":ACK:"+report)));
});
test("native recheck requests persist after acknowledgment of an unresolved report",async t=>{
    const e=setup(t);
    await e.start("create");
    const report="a".repeat(32);
    e.env.xml=()=>{
        e.gauge.recordLog("PILOT_SQK_REQUEST:"+report+":OPEN:"+report+":GEAR:INDICATION:",true);
        e.gauge.recordLog("MECHANIC_REPORT:"+report+":OPEN:REVIEW",true);
    };
    await e.owner.frame(0.2);
    e.env.xml=()=>{};
    e.request("pilot_squawk_request",{action:"ack",report,system:"",symptom:"",remarks:""});
    await e.owner.frame(0.1);
    const queued=e.request("pilot_squawk_request",{action:"recheck",report,system:"",symptom:"",remarks:""});
    await e.owner.frame(0.1);
    assert.ok(e.request("checkpoint_read").state.log.some(line=>line.includes(
        "PILOT_SQK_REQUEST:"+queued.id+":RECHECK:"+report)));
});
test("automatic inspection cycle persists across a native owner reload",async t=>{
    const e=setup(t);
    e.initial.values[meta.fields.indexOf("L:Lovis_Hours_Since_Insp")]=27;
    await e.start("create");
    e.gauge.cockpitRestored=true;
    e.native.set("GENERAL ENG COMBUSTION:1",1);
    await e.owner.frame(0.2);
    assert.ok(e.owner.state.log.some(line=>line.endsWith("AUTO_INSP_CYCLE:ARMED")));
    assert.throws(()=>e.request("clear_request",{expectedLog:e.owner.state.log}),/clear_inspection_cycle_active/);
    e.a.reset();
    const fresh=setup(t,{},e.f);
    await fresh.start("open");
    fresh.gauge.cockpitRestored=true;
    await fresh.owner.frame(0.2);
    for(let i=0;i<4;i++) await fresh.owner.frame(2);
    assert.equal(fresh.owner.state.values[meta.fields.indexOf("L:Lovis_Hours_Since_Insp")],0);
    assert.ok(fresh.owner.state.log.some(line=>line.includes("AUTOMATIC 25-HR INSP SIGNED")));
});
test("native owner publishes shimmy audio diagnostics and clears them on a frozen simulation clock",async t=>{
    const e=setup(t);
    e.initial.values[meta.fields.indexOf("L:Lovis_Tire_Tail_Health")]=25;
    e.initial.values[meta.fields.indexOf("L:Lovis_Tire_Tail_Psi")]=47.5;
    e.native.set("CONTACT POINT COMPRESSION:0",0.3);
    e.native.set("GROUND VELOCITY",15);
    await e.start("create");
    e.gauge.cockpitRestored=true;
    await e.owner.frame(0.2);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Active").value,1);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Status").value,6);
    e.options.freezeClock=true;
    await e.owner.frame(0.2);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Active").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Pulse").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Status").value,1);
    assert.deepEqual(e.failures,[]);
});

async function physicalShimmyFixture(t,options={}) {
    const e=setup(t,options);
    e.initial.values[meta.fields.indexOf("L:Lovis_Tire_Tail_Health")]=25;
    e.initial.values[meta.fields.indexOf("L:Lovis_Tire_Tail_Psi")]=47.5;
    for(const [name,value] of [["CONTACT POINT COMPRESSION:0",0.3],["GROUND VELOCITY",15],
        ["SIM ON GROUND",1],["MOTION SIMULATION",1],["BRAKE PARKING INDICATOR",0],
        ["ROTATION VELOCITY BODY Y",0.02]]) {
        e.native.set(name,value);e.a.avars.set(name,value);
    }
    await e.start("create");e.gauge.cockpitRestored=true;
    await e.owner.frame(0.05);
    assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,0);
    e.native.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",1);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=1;
    await e.owner.frame(0.2);
    e.a.frame();
    return e;
}

test("native physical shimmy replaces a bounded contribution without accumulating or erasing pilot yaw",async t=>{
    const e=await physicalShimmyFixture(t);
    const rates=[];
    for(let i=0;i<20;i++) {
        if(i%3===0)await e.owner.frame(0.001);
        e.a.vars.get("Lovis_Tailwheel_Shimmy_Intensity").value=100;
        e.a.frame();
        const applied=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
        rates.push(applied);
        assert.ok(Math.abs(applied)<=4*Math.PI/180);
        assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-(0.02+applied))<1e-9);
    }
    assert.ok(rates.some(rate=>rate>0)&&rates.some(rate=>rate<0),
        "Frame updates must oscillate even when maintenance updates are slower than 80 ms");
    assert.ok(rates.some(rate=>Math.abs(rate)>2*Math.PI/180),
        "Severe modeled shimmy should exceed the previous physical limit");
    e.a.avars.set("ROTATION VELOCITY BODY Y",e.a.avars.get("ROTATION VELOCITY BODY Y")+0.03);
    e.a.frame();
    const applied=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
    assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-(0.05+applied))<1e-9);
    e.native.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",0);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=0;
    e.a.frame();
    assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-0.05)<1e-9);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    assert.deepEqual(e.failures,[]);
});

test("physical shimmy reverses its yaw contribution after half a 3 Hz cycle",async t=>{
    const e=await physicalShimmyFixture(t);
    e.a.frame();
    const start=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
    assert.ok(Math.abs(start)>0.001);
    for(let i=0;i<4;i++)e.a.frame(40,1/24);
    const halfCycle=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
    assert.ok(Math.abs(halfCycle+start)<1e-9);
    assert.deepEqual(e.failures,[]);
});

test("physical shimmy accounts for the observed simulator yaw-write scale",async t=>{
    const e=await physicalShimmyFixture(t,{yawWriteScale:1/0.3048});
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Failure").value,0);
    const applied=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
    assert.notEqual(applied,0);
    assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-(0.02+applied))<1e-9);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=0;
    e.a.frame();
    assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-0.02)<1e-9);
});

test("unexpected simulator yaw-write scaling disables shimmy and fences the owner",async t=>{
    const e=await physicalShimmyFixture(t,{yawWriteScale:1});
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Failure").value,17);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value,0);
    await assert.rejects(e.owner.frame(0.05));
    assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,1);
});

test("native frame shimmy disables cleanly even before the first yaw request",async t=>{
    const e=await physicalShimmyFixture(t);
    e.native.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",0);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=0;
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Status").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
});

test("native physical shimmy releases on brakes, turns, lock, unloading, pause, slew and speed limits",async t=>{
    for(const [name,value] of [["BRAKE LEFT POSITION",0.1],["BRAKE RIGHT POSITION",0.1],
        ["BRAKE PARKING INDICATOR",1],["RUDDER POSITION",0.15],["GEAR CENTER STEER ANGLE",0.35],
        ["TAILWHEEL LOCK ON",1],["SIM ON GROUND",0],["CONTACT POINT COMPRESSION:0",0.2],
        ["MOTION SIMULATION",0],["IS SLEW ACTIVE",1],["GROUND VELOCITY",5],["GROUND VELOCITY",25]]) {
        const e=await physicalShimmyFixture(t);
        e.a.frame();
        assert.notEqual(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
        e.a.avars.set(name,value);
        e.a.frame();
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0,name);
        assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-0.02)<1e-9,name);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Status").value,3,name);
    }
    const e=await physicalShimmyFixture(t);
    e.a.frame();e.options.freezeClock=true;
    await e.owner.frame(0.05);e.a.frame(50,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
});

test("physical shimmy releases on owner failure and close and never writes to a changed aircraft",async t=>{
    const failed=await physicalShimmyFixture(t);
    failed.a.frame();
    failed.options.invalid="MOTION SIMULATION";
    await assert.rejects(failed.owner.frame(0.05),/invalid_native_input/);
    assert.equal(failed.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    assert.ok(Math.abs(failed.a.avars.get("ROTATION VELOCITY BODY Y")-0.02)<1e-9);
    const closed=await physicalShimmyFixture(t);
    closed.a.frame();
    await closed.env.close();
    assert.equal(closed.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    assert.equal(closed.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Status").value,0);
    const staged=await physicalShimmyFixture(t);
    staged.a.frame();
    staged.native.set("TAILWHEEL LOCK ON",1);
    staged.gauge.checkCockpitActions=()=>{throw new Error("shimmy_staged_clear_failed");};
    await assert.rejects(staged.owner.frame(0.05),/shimmy_staged_clear_failed/);
    assert.equal(staged.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    const unloaded=await physicalShimmyFixture(t);
    unloaded.a.frame();unloaded.a.close();
    assert.equal(unloaded.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    const changed=await physicalShimmyFixture(t);
    changed.a.frame();
    const count=changed.a.avarWrites.length;
    changed.title("LoVis DC-3 Retrofit");
    await assert.rejects(changed.owner.frame(0.05),/aircraft_or_lifecycle_changed/);
    assert.equal(changed.a.avarWrites.length,count);
    assert.ok(changed.failures.some(reason=>reason.includes("shimmy_release_failed")));
});

test("native physical shimmy isolates confirmed failures and fences an unknown write",async t=>{
    for(const [options,reason,shouldFence] of [[{avarMissing:"ROTATION VELOCITY BODY Y"},13,false],
        [{failWrite:"ROTATION VELOCITY BODY Y"},15,true],[{ignoreShimmyWrite:true},17,true]]) {
        const e=await physicalShimmyFixture(t,options);
        e.a.frame();
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Failure").value,reason);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,0);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value,0);
        if(shouldFence) {
            await assert.rejects(e.owner.frame(0.05));
            assert.equal(e.owner.phase,"fenced");
            assert.ok(e.failures.length>0);
        } else {
            await e.owner.frame(0.05);
            assert.equal(e.owner.phase,"ready");
        }
        assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-0.02)<1e-9);
    }
});

test("yaw readback mismatch never subtracts an unknown aircraft motion as shimmy",async t=>{
    const e=await physicalShimmyFixture(t);
    e.options.onAvarWrite=(api,name)=>{
        if(name==="ROTATION VELOCITY BODY Y")
            api.avars.set(name,api.avars.get(name)+0.01);
    };
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Failure").value,17);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Readback_Valid").value,1);
    assert.ok(Math.abs(e.a.vars.get("Lovis_Tailwheel_Shimmy_Readback_Before").value-0.02)<1e-9);
    assert.ok(Math.abs(e.a.vars.get("Lovis_Tailwheel_Shimmy_Readback_Previous").value)<1e-9);
    assert.ok(Math.abs(e.a.vars.get("Lovis_Tailwheel_Shimmy_Readback_Actual").value-
        e.a.vars.get("Lovis_Tailwheel_Shimmy_Readback_Target").value-0.01)<1e-9);
    assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,1,
        "unknown readback must not generate a compensating yaw write");
    await assert.rejects(e.owner.frame(0.05));
    assert.equal(e.owner.phase,"fenced");
    assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,1,
        "owner fencing must not retry an uncertain yaw correction");
});

test("physical shimmy fences the owner if an active contribution cannot be cleared",async t=>{
    const e=await physicalShimmyFixture(t);
    e.a.frame();
    assert.notEqual(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    e.options.failWrite="ROTATION VELOCITY BODY Y";
    e.a.avars.set("TAILWHEEL LOCK ON",1);
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Failure").value,15);
    await assert.rejects(e.owner.frame(0.05));
    assert.equal(e.owner.phase,"fenced");
});

test("native frame shimmy stops on stale owner, long frames and a frozen simulator clock",async t=>{
    for(const [milliseconds,simSeconds] of [[100,0.1],[50,0]]) {
        const e=await physicalShimmyFixture(t);
        e.a.frame();
        assert.notEqual(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
        e.a.frame(milliseconds,simSeconds);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Timing_Ready").value,0);
    }
    const stale=await physicalShimmyFixture(t);
    for(let i=0;i<19;i++)stale.a.frame();
    assert.equal(stale.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Timing_Ready").value,1);
    stale.a.frame();
    assert.equal(stale.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Timing_Ready").value,0);
    assert.equal(stale.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    await stale.owner.frame(0.2);
    stale.a.frame();stale.a.frame();
    assert.equal(stale.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Timing_Ready").value,1);
    assert.notEqual(stale.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
});

test("failed frame callback registration leaves physical shimmy unavailable",async t=>{
    for(const options of [{failShimmyOpen:true},{failShimmySubscribe:true},{failShimmyDispatch:true}]) {
        const e=setup(t,options);
        await e.start("create");e.gauge.cockpitRestored=true;
        await e.owner.frame(0.2);
        assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,0);
        assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,0);
    }
});

test("physical shimmy requires an actual frame and clears on a frame connection exception",async t=>{
    const waiting=setup(t,{deferShimmyFrame:true});
    await waiting.start("create");waiting.gauge.cockpitRestored=true;
    await waiting.owner.frame(0.2);
    assert.equal(waiting.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,0);
    waiting.a.frame();
    assert.equal(waiting.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,1);
    const e=await physicalShimmyFixture(t);
    e.a.frame();
    assert.notEqual(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    e.a.frameError();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
    e.a.frame();
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Available").value,0);
});

async function tireEffectsFixture(t,side="Left",options={}) {
    const e=setup(t,options);
    for(const name of ["Left","Right","Tail"]) {
        e.initial.values[meta.fields.indexOf("L:Lovis_Tire_"+name+"_Health")]=100;
        e.initial.values[meta.fields.indexOf("L:Lovis_Tire_"+name+"_Psi")]=name===side?0:name==="Tail"?47.5:57.5;
    }
    for(const [name,value] of [["CONTACT POINT COMPRESSION:1",0.6],["CONTACT POINT COMPRESSION:2",0.6],
        ["CONTACT POINT COMPRESSION:0",0.3],["GROUND VELOCITY",20],["SIM ON GROUND",1],
        ["MOTION SIMULATION",1],["ROTATION VELOCITY BODY Y",0.005]]) {
        e.native.set(name,value);e.a.avars.set(name,value);
    }
    await e.start("create");e.gauge.cockpitRestored=true;
    await e.owner.frame(0.05);
    assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,0);
    let id=6100;
    for(const [name,value] of [["Lovis_FaultEffects_Tires_Enabled",1],["Lovis_FailureEffects_Disabled",0],
        ["Lovis_FailureEffects_Freeze",0]]) {
        e.native.set("L:"+name,value);
        if(e.a.vars.has(name))e.a.vars.get(name).value=value;
        else e.a.vars.set(name,{id:id++,value});
    }
    return e;
}

test("native tire pull preserves pilot yaw and steers left/right correctly without unbounded accumulation",async t=>{
    for(const side of ["Left","Right","Tail"]) {
        const e=await tireEffectsFixture(t,side);
        await e.owner.frame(0.05);
        const delta=e.a.avars.get("ROTATION VELOCITY BODY Y")-0.005;
        assert.equal(Math.sign(delta),side==="Left"?-1:side==="Right"?1:0);
        if(side!=="Tail") {
            assert.equal(e.a.vars.get("Lovis_Tire_Pull_Status").value,2);
            for(let i=0;i<90;i++)await e.owner.frame(0.05);
            assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y"))<=1.2*Math.PI/180+1e-9);
            assert.equal(e.a.vars.get("Lovis_Tire_Pull_Status").value,3,
                `${side}: yaw=${e.a.avars.get("ROTATION VELOCITY BODY Y")}`);
        }
        assert.deepEqual(e.failures,[]);
    }
});

test("native tire pull independently blocks disabled effects, turns, airborne, pause, slew and unloaded wheels",async t=>{
    for(const [name,value] of [["MOTION SIMULATION",0],["SIM ON GROUND",0],["IS SLEW ACTIVE",1],
        ["GROUND VELOCITY",1],["GROUND VELOCITY",80],["CONTACT POINT COMPRESSION:1",0.05],
        ["RUDDER POSITION",0.35],["ROTATION VELOCITY BODY Y",0.04]]) {
        const e=await tireEffectsFixture(t);
        e.a.avars.set(name,value);
        const count=e.a.avarWrites.length;
        await e.owner.frame(0.05);
        assert.equal(e.a.avarWrites.length,count,name);
        assert.equal(e.a.vars.get("Lovis_Tire_Pull_Active").value,0,name);
    }
    for(const name of ["Lovis_FaultEffects_Tires_Enabled","Lovis_FailureEffects_Disabled","Lovis_FailureEffects_Freeze"]) {
        const e=await tireEffectsFixture(t);
        e.a.vars.get(name).value=name==="Lovis_FaultEffects_Tires_Enabled"?0:1;
        await e.owner.frame(0.05);
        assert.equal(e.a.vars.get("Lovis_Tire_Pull_Active").value,0,name);
        assert.equal(e.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,0,name);
    }
});

test("native equal main flats cancel pull and tire impulses coexist with removable shimmy contributions",async t=>{
    const equal=await tireEffectsFixture(t);
    equal.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Right_Psi")]=0;
    await equal.owner.frame(0.05);
    assert.equal(equal.a.avarWrites.filter(w=>w.name==="ROTATION VELOCITY BODY Y").length,0);
    const e=await tireEffectsFixture(t);
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Tail_Health")]=25;
    e.native.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",1);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=1;
    let impulses=0;
    for(let i=0;i<8;i++) {
        await e.owner.frame(0.05);
        impulses+=e.a.vars.get("Lovis_Tire_Pull_Applied").value;
        const shimmy=e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value;
        assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-(0.005+impulses+shimmy))<1e-9);
    }
    e.native.set("L:Lovis_FaultEffects_Tires_Enabled",0);
    e.a.vars.get("Lovis_FaultEffects_Tires_Enabled").value=0;
    e.native.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",0);
    e.a.vars.get("Lovis_Tailwheel_Shimmy_Physical_Enabled").value=0;
    await e.owner.frame(0.05);
    assert.ok(Math.abs(e.a.avars.get("ROTATION VELOCITY BODY Y")-(0.005+impulses))<1e-9);
    assert.equal(e.a.vars.get("Lovis_Tire_Pull_Active").value,0);
    assert.equal(e.a.vars.get("Lovis_Tailwheel_Shimmy_Applied_Rate").value,0);
});

test("native tire pull stops on freeze, owner failure and aircraft changes and reports unsupported writes",async t=>{
    const e=await tireEffectsFixture(t);
    await e.owner.frame(0.05);
    const count=e.a.avarWrites.length;
    e.options.freezeClock=true;await e.owner.frame(0.05);
    assert.equal(e.a.avarWrites.length,count);
    assert.equal(e.a.vars.get("Lovis_Tire_Pull_Active").value,0);
    e.options.freezeClock=false;await e.owner.frame(0.05);
    e.options.invalid="MOTION SIMULATION";
    await assert.rejects(e.owner.frame(0.05),/invalid_native_input/);
    assert.equal(e.a.vars.get("Lovis_Tire_Pull_Active").value,0);
    for(const options of [{avarMissing:"ROTATION VELOCITY BODY Y"},
        {failWrite:"ROTATION VELOCITY BODY Y"},{ignoreShimmyWrite:true}]) {
        const failed=await tireEffectsFixture(t,"Left",options);
        await assert.rejects(failed.owner.frame(0.05),/projection_unknown/);
        assert.equal(failed.owner.phase,"fenced");
        assert.equal(failed.a.vars.get("Lovis_Tire_Pull_Active").value,0);
    }
    const changed=await tireEffectsFixture(t);
    await changed.owner.frame(0.05);
    const writes=changed.a.avarWrites.length;
    changed.title("LoVis DC-3 Retrofit");
    await assert.rejects(changed.owner.frame(0.05),/aircraft_or_lifecycle_changed/);
    assert.equal(changed.a.avarWrites.length,writes);
});

test("ground tire command commits a real blowout through the native owner",async t=>{
    const e=await tireEffectsFixture(t,null);
    e.native.set("GROUND VELOCITY",0);e.a.avars.set("GROUND VELOCITY",0);
    e.native.set("L:Lovis_Cmd_Test_Left_Tire_Blow",1);
    const receipt=await e.owner.frame(0.1);
    assert.equal(receipt.checkpoint,true);
    assert.equal(e.a.vars.get("Lovis_Test_Left_Tire_Blow_Status").value,1);
    assert.equal(e.a.vars.get("Lovis_Tire_Left_Blow_Pulse").value,1);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Psi")],0);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Health")],0);
    await e.owner.stop();
    const reopened=setup(t,{},e.f);
    await reopened.start("open");
    assert.equal(reopened.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Psi")],0);
    assert.equal(reopened.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Health")],0);
});

test("new tire ruptures persist through native archive reopening without replaying the blowout",async t=>{
    const e=await tireEffectsFixture(t);
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Health")]=25;
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Psi")]=20;
    e.native.set("SIM ON GROUND",0);e.a.avars.set("SIM ON GROUND",0);
    e.native.set("VERTICAL SPEED",-900);
    for(let i=0;i<6;i++)await e.owner.frame(0.1);
    e.native.set("SIM ON GROUND",1);e.a.avars.set("SIM ON GROUND",1);
    const receipt=await e.owner.frame(0.1);
    assert.equal(receipt.checkpoint,true);
    assert.equal(e.a.vars.get("Lovis_Tire_Left_Blow_Pulse").value,1);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Psi")],0);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Health")],0);
    await e.owner.stop();
    const reopened=setup(t,{},e.f);
    await reopened.start("open");reopened.gauge.cockpitRestored=true;
    await reopened.owner.frame(0.05);
    assert.equal(reopened.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Psi")],0);
    assert.equal(reopened.owner.state.values[meta.fields.indexOf("L:Lovis_Tire_Left_Health")],0);
    assert.equal(reopened.a.vars.get("Lovis_Tire_Left_Blow_Pulse").value,0);
    assert.equal(reopened.a.vars.get("Lovis_Tire_Left_Status").value,2);
});

test("native parking dispatch uses one complete ground position without changing maintenance or supplies", async t => {
    const e=setup(t);await e.start("create");
    for(const side of ["LEFT","RIGHT"])e.a.avars.set("GEAR "+side+" POSITION",100);
    const files=e.f.files(),values=e.owner.state.values.slice(),writes=e.a.avarWrites.length;
    const position={latitude:40,longitude:-80,altitude:1200,pitch:-11,bank:0,heading:359};
    assert.equal(e.request("parking_return",{confirm:true,position}).status,"parking_dispatched");
    assert.deepEqual(e.a.parkingWrites,[{...position,onGround:1,airspeed:0}]);
    assert.deepEqual(e.f.files(),files);
    assert.deepEqual(e.owner.state.values,values);
    assert.equal(e.a.avarWrites.length,writes);
});

test("native parking refuses unsafe requests and reports dispatch failures without retrying", async t => {
    const position={latitude:40,longitude:-80,altitude:1200,pitch:-11,bank:0,heading:359};
    for(const [name,value] of [["MOTION SIMULATION",0],["SIM ON GROUND",0],
        ["BRAKE PARKING INDICATOR",0],["IS SLEW ACTIVE",1],["GEAR RIGHT POSITION",0],
        ["GENERAL ENG RPM:1",1],["GENERAL ENG STARTER ACTIVE:2",1],["GROUND VELOCITY",0.5]]) {
        const e=setup(t);await e.start("create");
        for(const side of ["LEFT","RIGHT"])e.a.avars.set("GEAR "+side+" POSITION",100);
        e.a.avars.set(name,value);
        assert.equal(e.request("parking_return",{confirm:true,position}).status,"parking_return_refused",name);
        assert.deepEqual(e.a.parkingWrites,[]);
    }
    for(const [option,status] of [["failParkingOpen","parking_connection_failed"],
        ["failParkingDefinition","parking_definition_failed"],["failParkingDispatch","parking_dispatch_unknown"]]) {
        const e=setup(t,{[option]:true});await e.start("create");
        for(const side of ["LEFT","RIGHT"])e.a.avars.set("GEAR "+side+" POSITION",100);
        const files=e.f.files();
        assert.equal(e.request("parking_return",{confirm:true,position}).status,status);
        assert.equal(e.a.parkingWrites.length,option==="failParkingDispatch"?1:0);
        assert.deepEqual(e.f.files(),files);
    }
});

test("fractional archive values reopen without crossing the native stack guard", async t => {
    const e=setup(t);
    const values=[57.44399951110203,99.99999240123595,0.42512286111112276];
    e.initial.values.splice(15,values.length,...values);
    await e.start("create");
    await e.env.close();
    const reopened=setup(t,{},e.f);
    await reopened.start("open");
    assert.equal(reopened.owner.phase,"ready",reopened.owner.reason);
    assert.deepEqual(Array.from(reopened.owner.state.values.slice(15,18)),values);
});
test("oxygen quantities persist in the native archive without saving regulator controls", async t => {
    const e=setup(t);
    e.initial.values[meta.fields.indexOf("L:Lovis_Oxy1_Usable_L")]=123.5;
    e.initial.values[meta.fields.indexOf("L:Lovis_Oxy2_Usable_L")]=456.25;
    await e.start("create");
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.equal(next.owner.state.values[meta.fields.indexOf("L:Lovis_Oxy1_Usable_L")],123.5);
    assert.equal(next.owner.state.values[meta.fields.indexOf("L:Lovis_Oxy2_Usable_L")],456.25);
    assert.equal(meta.controls.some(name=>name.includes("Lovis_Oxy")),false);
});
for (const version of [2,3,4,5,6,7,8,9,10,11,12,13,14]) test("legacy v"+version+" archives gain maintenance tracking without losing prior state", async t => {
    const e=setup(t);
    e.initial.log=["existing maintenance history"];
    e.initial.values[41]=123.5;
    e.initial.values[42]=456.25;
    e.initial.values[43]=72.5;e.initial.values[44]=11.25;
    if(version>=13){e.initial.values[189]=1.25;e.initial.values[190]=3.5;}
    if(version>=14){e.initial.values[191]=1.25;e.initial.values[192]=0.5;}
    if(version===10) {
        e.initial.values[176]=62;e.initial.values[177]=30;
        e.initial.values[178]=2;e.initial.values[179]=3;
    }
    if(version>=5){e.initial.values[45]=12.5;e.initial.values[46]=34.5;}
    await e.start("create");
    await e.env.close();
    const slots=e.f.files().filter(([name])=>name.includes("lovis_aircraft_v2_"))
        .sort((a,b)=>JSON.parse(a[1]).revision-JSON.parse(b[1]).revision);
    assert.equal(slots.length,2);
    const checksum=raw=>{
        let hash=14695981039346656037n;
        for(const byte of Buffer.from(raw))hash=BigInt.asUintN(64,(hash^BigInt(byte))*1099511628211n);
        return hash.toString(16).padStart(16,"0");
    };
    let parent="";
    for(const [name,bytes] of slots) {
        let raw=bytes.toString().replace('"version":15','"version":'+version)
            .replace(/"parent":"[^"]*"/,'"parent":"'+parent+'"')
            .replace(/,"checksum":"[^"]*"}$/,"}");
        for(const field of meta.fields.slice(version===14?193:version===13?191:version===12?189:version===11?188:version===10?180:version===9?176:version===8?156:version===7?139:version===6?114:47))raw=raw.replace(new RegExp(',"'+field+'":[^,}]+'),"");
        if(version<5)raw=raw.replace(/,"L:Lovis_Hours_Since_(?:50|100)Hr_Insp":[^,}]+/g,"");
        if(version===2)raw=raw.replace(/,"L:Lovis_Oxy[12]_Usable_L":[^,}]+/g,"");
        if(version<4)raw=raw.replace(/,"L:Lovis_(?:Wear_Boots_Health|Boots_Operating_Hours)":[^,}]+/g,"");
        parent=checksum(raw);
        raw=raw.slice(0,-1)+',"checksum":"'+parent+'"}';
        fs.writeFileSync(path.join(e.f.root,name),raw);
    }
    const before=e.f.files();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values.slice(0,41),e.initial.values.slice(0,41));
    assert.deepEqual(next.owner.state.log,e.initial.log);
    assert.deepEqual(next.owner.state.controls,e.initial.controls);
    assert.equal(next.owner.state.values[meta.fields.indexOf("L:Lovis_Wear_Enabled")],1);
    assert.equal(next.owner.state.values[41],version===2?821.18855232:123.5);
    assert.equal(next.owner.state.values[42],version===2?821.18855232*4:456.25);
    assert.equal(next.owner.state.values[43],version<4?100:72.5);
    assert.equal(next.owner.state.values[44],version<4?0:11.25);
    assert.equal(next.owner.state.values[45],version<5?50:12.5,"Unknown inspection history is due, not silently signed");
    assert.equal(next.owner.state.values[46],version<5?100:34.5);
    if(version<6) {
        for(const supply of maintenanceMetadata.maintenanceSupplies)
            assert.equal(next.owner.state.values[meta.fields.indexOf("L:Lovis_"+supply.name)],supply.initial,supply.name);
        for(let i=69;i<114;i++)assert.equal(next.owner.state.values[i],0,"No invented component overhaul history");
    }
    if(version<8) {
        for(let i=114;i<149;i++)assert.equal(next.owner.state.values[i],0,"No invented parked history or wear settings");
        for(let i=149;i<155;i++)assert.equal(next.owner.state.values[i],100,"New accessory condition starts serviceable");
        assert.equal(next.owner.state.values[155],0,"Airframe history is unknown");
    }
    if(version<9)for(let i=156;i<176;i++)assert.equal(next.owner.state.values[i],-1,"No invented inspection findings");
    else assert.deepEqual(next.owner.state.values.slice(156,176),e.initial.values.slice(156,176));
    if(version<10)assert.deepEqual(next.owner.state.values.slice(176,180),[100,-1,0,0],"New gyros are serviceable without invented inspections or neglect");
    else assert.deepEqual(next.owner.state.values.slice(176,180),e.initial.values.slice(176,180));
    assert.deepEqual(next.owner.state.values.slice(180,188),[100,100,-1,-1,0,0,0,0],
        "New starters are serviceable without invented inspections or accumulated heat");
    assert.deepEqual(next.owner.state.values.slice(189,191),version>=13?[1.25,3.5]:[0,0],
        "Preserve existing dilution without inventing older history");
    assert.deepEqual(next.owner.state.values.slice(191,193),version>=14?[1.25,0.5]:[0,0],"Preserve known fuel volume");
    assert.deepEqual(next.owner.state.values.slice(193,199),[0,0,0,0,0,0],"Do not invent dome history");
    assert.deepEqual(e.f.files(),before,"Opening old records must not rewrite them");
    next.owner.state.values[41]=0;
    next.owner.state.values[43]=61.25;
    next.owner.state.values[44]=77.5;
    next.owner.state.values[45]=12.5;
    next.owner.state.values[46]=34.5;
    next.owner.state.values[189]=1.25;
    next.owner.state.values[190]=3.5;
    next.owner.state.values[191]=1.25;
    next.owner.state.values[192]=0.5;
    await next.owner.checkpoint();
    await next.env.close();
    const restored=setup(t,{},e.f);
    await restored.start("open");
    assert.equal(restored.owner.state.values[41],0,"An empty bank must remain empty");
    assert.equal(restored.owner.state.values[43],61.25);
    assert.equal(restored.owner.state.values[44],77.5);
    assert.equal(restored.owner.state.values[45],12.5);
    assert.equal(restored.owner.state.values[46],34.5);
    assert.deepEqual(restored.owner.state.values.slice(189,191),[1.25,3.5]);
    assert.deepEqual(restored.owner.state.values.slice(191,193),[1.25,0.5]);
    const invalid=structuredClone(restored.owner.state);
    invalid.values[41]=-1;
    assert.throws(()=>restored.request("commit",{sequence:restored.owner.sequence+1,
        state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/);
    invalid.values[41]=0;
    invalid.values[43]=101;
    assert.throws(()=>restored.request("commit",{sequence:restored.owner.sequence+1,
        state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/);
    invalid.values[43]=50;
    invalid.values[45]=-1;
    assert.throws(()=>restored.request("commit",{sequence:restored.owner.sequence+1,
        state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/);
    invalid.values[45]=12.5;
    invalid.values[189]=6.01;
    assert.throws(()=>restored.request("commit",{sequence:restored.owner.sequence+1,
        state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/);
    invalid.values[189]=1;
    invalid.values[191]=29.01;
    assert.throws(()=>restored.request("commit",{sequence:restored.owner.sequence+1,
        state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/);
});
test("oil dilution advances through owner frames and survives a checkpoint and reopen",async t=>{
    const e=setup(t);
    await e.start("create");
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Eng1_Oil_Gal")]=20;
    for(const [name,value] of [
        ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28],
        ["GENERAL ENG COMBUSTION:1",1],
        ["GENERAL ENG RPM:1",800],
        ["GENERAL ENG FUEL PRESSURE:1",14],
        ["ENG OIL TEMPERATURE:1",30],
        ["L:Lovis_OilDilutionSwitch_1",1]
    ]) e.native.set(name,value);
    const index=meta.fields.indexOf("L:Lovis_OilDilution_1");
    const fuelIndex=meta.fields.indexOf("L:Lovis_OilDilutionFuel_1");
    await e.owner.frame(2);
    assert.equal(e.native.get("L:Lovis_OilDilutionDeliveryReady_1"),1);
    e.native.set("L:Lovis_OilDilutionDeliveryReady_1",0);
    await e.owner.frame(2);
    assert.equal(e.native.get("L:Lovis_OilDilutionDeliveryReady_1"),1);
    e.native.set("L:Lovis_OilDilutionUnconfirmed_1",0.01);
    await e.owner.frame(2);
    assert.equal(e.native.get("L:Lovis_OilDilutionUnconfirmed_1"),0);
    assert.ok(e.owner.state.log.some(line=>line.includes("ENG1_OIL_DILUTION_FUEL_WRITE_UNCONFIRMED_OZ")));
    for(let i=1;i<=60;i++) {
        e.native.set("L:Lovis_OilDilutionDelivered_1",1.75*i/60);
        await e.owner.frame(2);
    }
    assert.ok(Math.abs(e.owner.state.values[index]-1)<0.001);
    assert.ok(Math.abs(e.owner.state.values[fuelIndex]-1.75)<0.002);
    assert.equal(e.owner.state.values[index+1],0);
    const dilution=e.owner.state.values[index], fuel=e.owner.state.values[fuelIndex];
    e.options.freezeClock=true;
    await e.owner.frame(2);
    assert.equal(e.owner.state.values[index],dilution);
    assert.equal(e.owner.state.values[fuelIndex],fuel);
    e.options.freezeClock=false;
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.equal(next.owner.state.values[index],dilution);
    assert.equal(next.owner.state.values[fuelIndex],fuel);
    assert.equal(next.owner.state.values[index+1],0);
});

test("owner frames continue when shutdown reports reverse propeller RPM",async t=>{
    const e=setup(t);
    await e.start("create");
    e.native.set("GENERAL ENG COMBUSTION:1",0);
    e.native.set("GENERAL ENG RPM:1",-63.47);
    await e.owner.frame(2);
    assert.ok(e.owner.state.values[meta.fields.indexOf("L:Lovis_PropDomeTempK_1")]>0);
    e.native.set("GENERAL ENG RPM:1",0);
    await e.owner.frame(2);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Wear_Prop1_Health")],100);
});

test("propeller dome state survives owner checkpoint and reopen",async t=>{
    const e=setup(t);
    await e.start("create");
    const names=["L:Lovis_PropDomeTempK_1","L:Lovis_PropDomeDilution_1","L:Lovis_PropDomeTime_1"];
    const indexes=names.map(name=>meta.fields.indexOf(name));
    e.owner.state.values[meta.fields.indexOf("L:Lovis_OilDilution_1")]=4;
    for(const [name,value] of [
        ["AMBIENT TEMPERATURE",-30],["ENG OIL TEMPERATURE:1",30],
        ["GENERAL ENG COMBUSTION:1",1],["GENERAL ENG RPM:1",800],
        ["GENERAL ENG PROPELLER LEVER POSITION:1",100]
    ]) e.native.set(name,value);
    await e.owner.frame(2);
    e.native.set("GENERAL ENG PROPELLER LEVER POSITION:1",50);
    await e.owner.frame(2);
    const saved=indexes.map(index=>e.owner.state.values[index]);
    assert.ok(saved[0]>273.15 && saved[1]>0.8 && saved[2]>0);
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(indexes.map(index=>next.owner.state.values[index]),saved);
});

test("dilution overflow and retained fuel survive reopen and warm-up",async t=>{
    const e=setup(t);
    e.initial.values[0]=29;
    await e.start("create");
    for(const [name,value] of [
        ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28], ["GENERAL ENG COMBUSTION:1",1],
        ["GENERAL ENG RPM:1",800], ["GENERAL ENG FUEL PRESSURE:1",14],
        ["ENG OIL TEMPERATURE:1",30], ["L:Lovis_OilDilutionSwitch_1",1]
    ]) e.native.set(name,value);
    const oil=meta.fields.indexOf("L:Lovis_Eng1_Oil_Gal");
    const fuel=meta.fields.indexOf("L:Lovis_OilDilutionFuel_1");
    await e.owner.frame(2);
    for(let i=1;i<=60;i++) {
        e.native.set("L:Lovis_OilDilutionDelivered_1",1.75*i/60);
        await e.owner.frame(2);
    }
    assert.ok(e.owner.state.values[oil]>28.99 && e.owner.state.values[oil]<=29);
    assert.ok(e.owner.state.values[fuel]>1.69 && e.owner.state.values[fuel]<1.71);
    assert.equal(e.owner.state.log.filter(line=>line.includes("ENG1_OIL_FUEL_OVERFLOW")).length,1);
    const retained=e.owner.state.values[fuel];
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.equal(next.owner.state.values[fuel],retained);
    assert.ok(next.owner.state.log.some(line=>line.includes("ENG1_OIL_FUEL_OVERFLOW")));
    for(const [name,value] of [
        ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28], ["GENERAL ENG COMBUSTION:1",1],
        ["GENERAL ENG RPM:1",800], ["ENG OIL TEMPERATURE:1",60]
    ]) next.native.set(name,value);
    for(let i=0;i<600;i++)await next.owner.frame(2);
    assert.ok(next.owner.state.values[fuel]<1e-8);
    assert.ok(next.owner.state.values[oil]>27 && next.owner.state.values[oil]<27.4);
    assert.equal(next.native.get("L:Lovis_Fire_Eng1") || 0,0);
});

test("parked leakage state survives checkpoints and rejects inconsistent pans",async t=>{
    const e=setup(t);
    await e.start("create");
    const set=(name,value)=>{e.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_"+name)]=value;};
    set("Initialized",1);set("Accounted_Ms",1800000000000);
    set("Shutdown1_Ms",1799999000000);set("Shutdown2_Ms",1799999500000);
    set("Pans_Installed",1);set("Pan1_Oil_Gal",0.125);set("Pan1_Fuel_Gal",0.25);
    set("Ground2_Oil_Gal",0.375);set("Tank1_Gal",42);
    set("Temperature_K",263.15);set("Humidity_Pct",70);set("Selector1",1);
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values.slice(114),e.owner.state.values.slice(114));
    const before=e.f.maintenanceFiles();
    next.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_Pans_Installed")]=0;
    await assert.rejects(next.owner.checkpoint(),/invalid_or_stale_commit/);
    assert.deepEqual(e.f.maintenanceFiles(),before);
});
test("parked archive refuses invalid clocks and fuel-selector snapshots",async t=>{
    for(const [name,value] of [["Shutdown1_Ms",1800000000001],["Accounted_Ms",1.5],["Selector1",5]]) {
        await t.test(name,async t=>{
            const e=setup(t);
            await e.start("create");
            const set=(field,n)=>{e.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_"+field)]=n;};
            set("Initialized",1);set("Accounted_Ms",1800000000000);set("Shutdown1_Ms",1800000000000);
            set("Shutdown2_Ms",1800000000000);set("Temperature_K",273.15);
            set(name,value);
            const before=e.f.maintenanceFiles();
            await assert.rejects(e.owner.checkpoint(),/invalid_or_stale_commit/);
            assert.deepEqual(e.f.maintenanceFiles(),before);
        });
    }
});
test("parked owner plan survives native checkpoint and resumes elapsed seepage",async t=>{
    const leak=require(path.join(sourceDirectory,"LovisParkedLeak.js"));
    const e=setup(t);
    e.initial.values[0]=29;e.initial.values[1]=29;
    e.initial.values[4]=75;e.initial.values[5]=75;
    await e.start("create");
    const start=Date.parse("2026-12-01T10:00:00Z");
    const observed={pansInstalled:true,selectors:[0,0],tanks:[100,100,100,100],
        capacities:[100,100,100,100],temperature:10,humidity:50,nacelleRates:[0,0]};
    e.owner.state.values=leak.planOwner(meta.fields,e.owner.state.values,start,observed).values;
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    const plan=leak.planOwner(meta.fields,next.owner.state.values,start+12*3600000,observed);
    assert.ok(Math.abs((29-plan.values[0])*128-12)<1e-10);
    assert.ok(Math.abs(plan.values[meta.fields.indexOf("L:Lovis_Parked_Pan1_Oil_Gal")]*128-12)<1e-10);
    assert.deepEqual(plan.fuelBefore,plan.fuelAfter);
    next.owner.state.values=plan.values;
    await next.owner.checkpoint();
    await next.env.close();
    const reopened=setup(t,{},e.f);
    await reopened.start("open");
    assert.deepEqual(reopened.owner.state.values,plan.values);
});
async function parkedTransaction(t,options={},baseline=[100,100,100,100],selectors=[1,1]) {
    const e=setup(t,options),leak=require(path.join(sourceDirectory,"LovisParkedLeak.js"));
    e.initial.values[0]=29;e.initial.values[1]=29;e.initial.values[4]=75;e.initial.values[5]=75;
    await e.start("create");
    const names=["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"];
    names.forEach((name,index)=>e.a.avars.set("FUEL TANK "+name+" QUANTITY",baseline[index]));
    const nativeSelector=[0,6,2,3,7];
    e.a.vars.get("LeftFuelSelector").value=selectors[0];e.a.vars.get("RightFuelSelector").value=selectors[1];
    e.a.avars.set("FUEL TANK SELECTOR:1",nativeSelector[selectors[0]]);
    e.a.avars.set("FUEL TANK SELECTOR:2",nativeSelector[selectors[1]]);
    const start=Date.parse("2026-12-01T10:00:00Z");
    const observed={pansInstalled:true,selectors:selectors.slice(),tanks:baseline.slice(),
        capacities:[100,100,100,100],temperature:10,humidity:50,nacelleRates:[0,0]};
    function plan(now,allowFuelReconcile=false) {
        return leak.planOwner(meta.fields,e.owner.state.values,now,{...observed,
            allowFuelReconcile,
            tanks:names.map(name=>e.a.avars.get("FUEL TANK "+name+" QUANTITY"))});
    }
    function commit(p) {
        const receipt=e.request("parked_commit",{sequence:e.owner.sequence+1,
            state:{...e.owner.state,values:p.values},fuelBefore:p.fuelBefore,fuelAfter:p.fuelAfter,
            parked:true,selectors:observed.selectors});
        e.owner.state=receipt.state;e.owner.sequence=receipt.sequence;
        return receipt;
    }
    e.request("parked_check");commit(plan(start));
    return {...e,plan,commit,start,names};
}
test("parked transaction retains mixture proportions as diluted oil seeps",async t=>{
    const e=await parkedTransaction(t);
    const fuel=meta.fields.indexOf("L:Lovis_OilDilutionFuel_1");
    const dilution=meta.fields.indexOf("L:Lovis_OilDilution_1");
    e.owner.state.values[fuel]=1.75;
    e.owner.state.values[dilution]=1;
    await e.owner.checkpoint();
    const plan=e.plan(e.start+3600000);
    e.commit(plan);
    const fraction=plan.values[0]/29;
    assert.ok(Math.abs(e.owner.state.values[fuel]-1.75*fraction)<1e-10);
    assert.ok(Math.abs(e.owner.state.values[dilution]-fraction)<1e-10);
});
function downgradeJournalToV7(f,prefix) {
    const slots=f.files().filter(([name])=>name.startsWith(prefix)&&name.endsWith(".json"))
        .sort((a,b)=>JSON.parse(a[1]).revision-JSON.parse(b[1]).revision);
    assert.equal(slots.length,2);
    let parent=JSON.parse(slots[0][1]).parent;
    for(const [name,bytes] of slots) {
        let raw=bytes.toString().trimEnd().replace('"version":15','"version":7')
            .replace(/"parent":"[^"]*"/,'"parent":"'+parent+'"')
            .replace(/,"checksum":"[^"]*"}$/,"}");
        for(const field of meta.fields.slice(139))raw=raw.replace(new RegExp(',"'+field+'":[^,}]+'),"");
        let hash=14695981039346656037n;
        for(const byte of Buffer.from(raw))hash=BigInt.asUintN(64,(hash^BigInt(byte))*1099511628211n);
        parent=hash.toString(16).padStart(16,"0");
        fs.writeFileSync(path.join(f.root,name),raw.slice(0,-1)+',"checksum":"'+parent+'"}');
    }
}
for(const interrupted of [false,true]) test("v7 parked journal "+(interrupted?"pending remains fenced":"empty stays clear")+" after upgrade",async t=>{
    const e=await parkedTransaction(t);
    if(interrupted)e.options.ignoreFuelWrite=true;
    if(interrupted)assert.throws(()=>e.commit(e.plan(e.start+3600000)),/parked_transaction_review_required/);
    else e.commit(e.plan(e.start+3600000));
    if(interrupted)e.a.close();
    else await e.env.close();
    downgradeJournalToV7(e.f,"LovisParkedLeakJournalV1_");
    const before=e.f.files(),next=setup(t,{},e.f);
    await next.start("open");
    assert.equal(next.request("parked_review").code,interrupted?1:0);
    if(interrupted)assert.throws(()=>next.request("parked_check"),/parked_transaction_review_required/);
    else assert.equal(next.request("parked_check").status,"parked_clear");
    assert.deepEqual(e.f.files(),before);
    assert.equal(next.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
});
test("parked transactions cannot modify appended wear settings, age, or accessory condition",async t=>{
    const e=await parkedTransaction(t);
    for(const [name,value] of [
        ["L:Lovis_WearRate_Global",1],
        ["L:Lovis_Airframe_Operating_Hours",1],
        ["L:Lovis_Wear_FuelPump1_Health",99],
        ["L:Lovis_Airframe_History_Known",1]
    ]) {
        const plan=e.plan(e.start+1000);
        plan.values[meta.fields.indexOf(name)]=value;
        e.request("parked_check");
        assert.throws(()=>e.commit(plan),/invalid_parked_commit/,name);
    }
    e.request("parked_check");
    assert.equal(e.commit(e.plan(e.start+1000)).status,"parked_committed");
});
test("fresh parked load reconciles reset fuel downward from the saved baseline in one journaled transaction",async t=>{
    const baseline=[100,99.9037094116211,99.7010726928711,100];
    const e=await parkedTransaction(t,{},baseline,[0,0]);
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",101);
    e.a.avars.set("FUEL TANK RIGHT MAIN QUANTITY",101);
    const plan=e.plan(e.start+12*3600000,true);
    assert.deepEqual(plan.fuelBefore,[100,101,101,100]);
    assert.deepEqual(plan.fuelAfter.slice(1,3),baseline.slice(1,3));
    assert.ok(plan.fuelAfter.every((amount,index)=>amount<=plan.fuelBefore[index]));
    let journalBeforeWrite=false;
    e.options.onAvarWrite=()=>{journalBeforeWrite=e.f.files().some(([name,bytes])=>
        name.startsWith("LovisParkedLeakJournalV1_")&&name.endsWith(".json")&&
        JSON.parse(bytes).values["L:Lovis_Eng1_Oil_Gal"]===1);};
    e.commit(plan);
    assert.equal(journalBeforeWrite,true);
    assert.deepEqual(e.names.map(name=>e.a.avars.get("FUEL TANK "+name+" QUANTITY")),plan.fuelAfter);
    assert.ok(Math.abs((29-e.owner.state.values[0])*128-12)<1e-10);
    assert.ok(Math.abs(e.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_Pan1_Oil_Gal")]*128-12)<1e-10);
});
test("startup restores saved fuel while live fuel changes are accepted",async t=>{
    const e=await parkedTransaction(t,{},[100,99,100,100],[0,0]);
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",98);
    assert.equal(e.plan(e.start+12*3600000,true).fuelAfter[1],99);
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",100);
    assert.equal(e.plan(e.start+12*3600000).fuelAfter[1],100);
});
test("accepted refuel and defuel survive reopening and continue leaking",async t=>{
    for (const load of [25,75]) await t.test(String(load),async t=>{
        const e=await parkedTransaction(t,{},[50,50,50,50],[1,0]);
        e.a.avars.set("FUEL TANK CENTER QUANTITY",load);
        const changed=e.plan(e.start+3600000);
        assert.equal(changed.fuelAfter[0],load-0.75);
        e.commit(changed);
        await e.env.close();
        const reopened=setup(t,{},e.f);await reopened.start("open");
        const leak=require(path.join(sourceDirectory,"LovisParkedLeak.js"));
        const plan=leak.planOwner(meta.fields,reopened.owner.state.values,e.start+7200000,{
            pansInstalled:true,selectors:[1,0],tanks:[10,100,100,100],
            capacities:[100,100,100,100],temperature:10,humidity:50,nacelleRates:[0,0],
            allowFuelReconcile:true
        });
        test("native fuel restoration is limited to the first parked checkpoint and saved quantity",async t=>{
            const e=await parkedTransaction(t,{},[50,50,50,50],[0,0]);
            await e.env.close();
            const reopened=setup(t,{},e.f);await reopened.start("open");
            const names=["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"];
            names.forEach(name=>{
                reopened.a.avars.set("FUEL TANK "+name+" QUANTITY",10);
                reopened.a.avars.set("FUEL TANK "+name+" CAPACITY",100);
            });
            const leak=require(path.join(sourceDirectory,"LovisParkedLeak.js"));
            const plan=leak.planOwner(meta.fields,reopened.owner.state.values,e.start+1000,{
                pansInstalled:true,selectors:[0,0],tanks:[10,10,10,10],
                capacities:[100,100,100,100],temperature:10,humidity:50,nacelleRates:[0,0],
                allowFuelReconcile:true
            });
            const packet={sequence:reopened.owner.sequence+1,
                state:{...reopened.owner.state,values:plan.values},fuelBefore:plan.fuelBefore,
                fuelAfter:plan.fuelAfter,parked:true,selectors:[0,0]};
            const excessive={...packet,fuelAfter:[51,50,50,50],
                state:{...packet.state,values:packet.state.values.slice()}};
            excessive.state.values[129]=51;
            assert.throws(()=>reopened.request("parked_commit",excessive),/invalid_parked_fuel/);
            const receipt=reopened.request("parked_commit",packet);
            reopened.owner.state=receipt.state;reopened.owner.sequence=receipt.sequence;
            reopened.a.avars.set("FUEL TANK CENTER QUANTITY",10);
            const again=leak.planOwner(meta.fields,reopened.owner.state.values,e.start+2000,{
                pansInstalled:true,selectors:[0,0],tanks:[10,50,50,50],
                capacities:[100,100,100,100],temperature:10,humidity:50,nacelleRates:[0,0],
                allowFuelReconcile:true
            });
            assert.throws(()=>reopened.request("parked_commit",{sequence:reopened.owner.sequence+1,
                state:{...reopened.owner.state,values:again.values},fuelBefore:again.fuelBefore,
                fuelAfter:again.fuelAfter,parked:true,selectors:[0,0]}),/invalid_parked_fuel/);
        });
        assert.equal(plan.fuelAfter[0],load-1.5);
        assert.equal(plan.fuelAfter[1],50);
        const names=["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"];
        names.forEach((name,index)=>{
            reopened.a.avars.set("FUEL TANK "+name+" QUANTITY",plan.fuelBefore[index]);
            reopened.a.avars.set("FUEL TANK "+name+" CAPACITY",100);
        });
        reopened.a.vars.get("LeftFuelSelector").value=1;
        reopened.a.avars.set("FUEL TANK SELECTOR:1",6);
        const receipt=reopened.request("parked_commit",{sequence:reopened.owner.sequence+1,
            state:{...reopened.owner.state,values:plan.values},fuelBefore:plan.fuelBefore,
            fuelAfter:plan.fuelAfter,parked:true,selectors:[1,0]});
        assert.equal(receipt.status,"parked_committed");
        assert.equal(reopened.a.avars.get("FUEL TANK CENTER QUANTITY"),load-1.5);
    });
});
test("parked native transaction journals before fuel writes and survives reopen without double charge",async t=>{
    const e=await parkedTransaction(t);
    let journalBeforeWrite=false;
    e.options.onAvarWrite=()=>{
        journalBeforeWrite=e.f.files().some(([name,bytes])=>name.startsWith("LovisParkedLeakJournalV1_")&&
            name.endsWith(".json")&&JSON.parse(bytes).values["L:Lovis_Eng1_Oil_Gal"]===1);
    };
    const p=e.plan(e.start+12*3600000);
    e.commit(p);
    assert.equal(journalBeforeWrite,true);
    assert.equal(e.a.avars.get("FUEL TANK CENTER QUANTITY"),82);
    assert.ok(Math.abs((29-e.owner.state.values[0])*128-12)<1e-10);
    e.request("parked_check");
    e.commit(e.plan(e.start+12*3600000));
    assert.equal(e.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,1,
        "Same timestamp must not repeat native fuel deduction");
    await e.env.close();
    const next=setup(t,{},e.f);await next.start("open");
    assert.deepEqual(next.owner.state.values,e.owner.state.values);
    next.request("parked_check");
});
test("interrupted parked fuel write fences reload until explicit no-replay recovery",async t=>{
    const e=await parkedTransaction(t);
    const archive=e.f.maintenanceFiles();
    e.options.ignoreFuelWrite=true;
    assert.throws(()=>e.commit(e.plan(e.start+3600000)),/parked_transaction_review_required/);
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    assert.equal(e.a.avars.get("FUEL TANK CENTER QUANTITY"),100);
    const next=setup(t,{},e.f);await next.start("open");
    assert.throws(()=>next.request("parked_check"),/parked_transaction_review_required/);
    const review=next.request("parked_review");
    assert.equal(review.code,1);
    for(const name of e.names)next.a.avars.set("FUEL TANK "+name+" QUANTITY",100);
    assert.throws(()=>next.request("parked_recover",{confirm:true,revision:review.savedRevision,
        checksum:review.savedChecksum,fuel:[99,100,100,100]}),/parked_recovery_refused/);
    next.request("parked_recover",{confirm:true,revision:review.savedRevision,
        checksum:review.savedChecksum,fuel:[100,100,100,100]});
    assert.equal(next.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
    const reloaded=setup(t,{},e.f);await reloaded.start("open");reloaded.request("parked_check");
    assert.equal(reloaded.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_Initialized")],2);
});
test("confirmed parked refueling can reopen the same owner without fuel writes",async t=>{
    const e=await parkedTransaction(t,{},[100,25,0,100],[0,0]);
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",101);
    e.a.avars.set("FUEL TANK RIGHT MAIN QUANTITY",101);
    e.a.vars.get("Lovis_Persistence_Ready").value=-2;
    e.a.vars.set("Lovis_Persistence_Stop_Reason",{id:2001000,value:26});
    const review=e.request("parked_review");
    const body={confirm:true,revision:review.savedRevision,checksum:review.savedChecksum,
        fuel:[100,101,101,100]};
    assert.throws(()=>e.request("parked_recover",{...body,fuel:[100,100,101,100]}),/parked_recovery_refused/);
    const receipt=e.request("parked_recover",body);
    assert.equal(receipt.status,"parked_recovered_resume");
    assert.equal(receipt.savedOwner,e.owner.incarnation);
    assert.equal(e.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
    const reopened=setup(t,{},e.f);await reopened.start("open");
    assert.equal(reopened.owner.state.values[meta.fields.indexOf("L:Lovis_Parked_Initialized")],2);
    assert.deepEqual(reopened.owner.state.values.slice(129,133),body.fuel);
    assert.equal(reopened.owner.state.values[0],e.owner.state.values[0]);
});
test("other stopped-owner failures do not auto-resume after parked recovery",async t=>{
    const e=await parkedTransaction(t,{},[100,25,0,100],[0,0]);
    e.a.vars.get("Lovis_Persistence_Ready").value=-2;
    e.a.vars.set("Lovis_Persistence_Stop_Reason",{id:2001000,value:27});
    const review=e.request("parked_review");
    const receipt=e.request("parked_recover",{confirm:true,revision:review.savedRevision,
        checksum:review.savedChecksum,fuel:[100,25,0,100]});
    assert.equal(receipt.status,"parked_recovered");
    assert.throws(()=>e.request("hello"),/hello_refused/);
});
test("parked native transaction refuses refueling and unsafe conditions before any fuel write",async t=>{
    for(const kind of ["refuel","starter"])await t.test(kind,async t=>{
        const e=await parkedTransaction(t),p=e.plan(e.start+3600000),before=e.f.files();
        if(kind==="refuel")e.a.avars.set("FUEL TANK CENTER QUANTITY",101);
        else e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
        assert.throws(()=>e.commit(p),/parked_conditions_changed/);
        assert.equal(e.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
        assert.deepEqual(e.f.files(),before);
    });
});
test("parked interruption after native fuel dispatch never reapplies the deduction",async t=>{
    const e=await parkedTransaction(t),archive=e.f.maintenanceFiles();
    e.options.onAvarWrite=()=>{e.options.diskReadEio=true;};
    assert.throws(()=>e.commit(e.plan(e.start+3600000)),/parked_checkpoint_unknown/);
    assert.equal(e.a.avars.get("FUEL TANK CENTER QUANTITY"),98.5);
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    delete e.options.diskReadEio;
    const next=setup(t,{},e.f);await next.start("open");
    assert.throws(()=>next.request("parked_check"),/parked_transaction_review_required/);
    assert.equal(next.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
});
test("parked native dispatch refuses a selector changed during journal IO",async t=>{
    const e=await parkedTransaction(t),p=e.plan(e.start+3600000),archive=e.f.maintenanceFiles();
    e.options.onDiskOpen=()=>{e.a.vars.get("LeftFuelSelector").value=0;};
    assert.throws(()=>e.commit(p),/parked_transaction_review_required/);
    assert.equal(e.a.avarWrites.filter(item=>item.name.startsWith("FUEL TANK ")).length,0);
    assert.deepEqual(e.f.maintenanceFiles(),archive);
});
test("simulator UTC log timestamps survive native checkpoint and reopen unchanged", async t => {
    const e=setup(t);
    await e.start("create");
    const utc="1944-06-06T04:30:00.000Z";
    e.native.set("E:ABSOLUTE TIME",(Date.parse(utc)-Date.parse("0001-01-01T00:00:00.000Z"))/1000);
    e.env.xml=()=>e.gauge.recordLog("UTC CHECKPOINT TEST");
    await e.owner.frame(0.2);
    const saved=e.request("checkpoint_read").state;
    assert.ok(saved.log.some(line=>line.includes(utc+" UTC CHECKPOINT TEST")));
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.log,saved.log);
});

test("extended supplies and component histories survive native service checkpoint and reopen", async t => {
    const e=setup(t);
    const index=name=>meta.fields.indexOf("L:Lovis_"+name);
    e.initial.values[index("Tire_Left_Psi")]=49;
    e.initial.values[index("Hyd_Accumulator_Precharge_Psi")]=180;
    e.initial.values[index("Fuel_Center_Water_Ml")]=8;
    e.initial.values[index("Fuel_Strainer1_Water_Ml")]=3;
    e.initial.values[index("Prop_Alcohol_Pct")]=22;
    e.initial.values[index("Item_1_Hours")]=120;
    e.initial.values[index("Item_2_Hours")]=180;
    await e.start("create");
    e.gauge.airframe="DC-3";
    e.native.set("L:Lovis_Cmd_Supply_Work",108);
    await e.owner.frame(0.2);
    let saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[index("Fuel_Center_Water_Ml")],0);
    assert.equal(saved.values[index("Fuel_Strainer1_Water_Ml")],3);
    assert.equal(saved.values[index("Hyd_Accumulator_Precharge_Psi")],180);
    e.native.set("L:Lovis_Cmd_Supply_Work",107);
    await e.owner.frame(0.2);
    saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[index("Hyd_Accumulator_Precharge_Psi")],250);
    assert.equal(saved.values[2],40,"Accumulator service cannot replenish hydraulic fluid");
    e.native.set("L:Lovis_Cmd_Item_Work",101);
    await e.owner.frame(0.2);
    saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[index("Item_1_Hours")],0);
    assert.equal(saved.values[index("Item_1_History_Known")],1);
    assert.equal(saved.values[index("Item_2_Hours")],180);
    const beforePause=e.owner.state.values.slice(47);
    e.options.freezeClock=true;
    await e.owner.frame(0.2);
    assert.deepEqual(e.owner.state.values.slice(47),beforePause,"Frozen frames cannot consume or age supplies");
    assert.deepEqual(e.failures,[]);
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values,saved.values);
    for(const [field,value]of [["Tire_Left_Psi",-1],["Tire_Left_Health",101],
        ["Fuel_Center_Water_Ml",10001],["Item_1_Cycles",0.5],["Item_1_History_Known",2],
        ["Wear_Gyro_Health",101],["Inspected_Gyro",-0.5],["Gyro_Cycle_State",0.5],
        ["Gyro_Shutdown_Cages",4],["Wear_Starter1_Health",101],["Inspected_Starter2",-0.5],
        ["Starter1_Heat",181],["Fail_Starter2",0.5]]) {
        const invalid=structuredClone(next.owner.state);
        invalid.values[index(field)]=value;
        assert.throws(()=>next.request("commit",{sequence:next.owner.sequence+1,
            state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/,field);
    }
});

async function gyroSetup(t, options={}, shared) {
    const e=setup(t,options,shared);
    for(const [name,value]of Object.entries({"L:Lovis_Sperry_Installed":1,
        "L:sperrycomplock":1,"L:SPERRY_dgcage":1,"G FORCE":1}))
        e.native.set(name,value);
    await e.start(shared?"open":"create");
    return e;
}

test("starter wear accumulates independently through repeated powered attempts and persists",async t=>{
    const e=setup(t);
    e.native.set("L:1:Lovis_Starter_Load_Armed",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    e.native.set("L:Lovis_FaultEffects_Engines_Enabled",1);
    e.native.set("L:SWITCH_Starter",0);
    await e.start("create");
    for(let i=0;i<20;i++)await e.owner.frame(2);
    assert.equal(e.owner.state.values[180],100,"Forty seconds of a normal start cause no wear");
    assert.equal(e.owner.state.values[184],40);
    await e.owner.frame(2);
    assert.ok(Math.abs(e.owner.state.values[180]-99.94)<1e-8);
    assert.equal(e.owner.state.values[181],100);
    e.native.set("L:SWITCH_Starter",1);
    for(let i=0;i<10;i++)await e.owner.frame(2);
    assert.equal(e.owner.state.values[184],32,"Cooling takes twice the heating time");
    e.native.set("L:SWITCH_Starter",0);
    for(let i=0;i<5;i++)await e.owner.frame(2);
    assert.ok(Math.abs(e.owner.state.values[180]-99.88)<1e-8,"A short rest preserves heat");
    const saved=e.owner.state.values.slice(180);
    await e.owner.checkpoint();
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values.slice(180),saved);
    assert.deepEqual(e.failures,[]);
});

test("starter wear honors power, pause, slew, freeze and TRACK ONLY",async t=>{
    const e=setup(t);
    e.native.set("L:SWITCH_Starter",2);
    e.native.set("L:1:Lovis_Starter_Load_Armed",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    e.native.set("L:Lovis_FailureEffects_Disabled",1);
    await e.start("create");
    for(let i=0;i<21;i++)await e.owner.frame(2);
    assert.ok(Math.abs(e.owner.state.values[181]-99.94)<1e-8,"TRACK ONLY still records wear");
    assert.equal(e.owner.state.values[180],100);
    for(const [name,value]of [["MOTION SIMULATION",0],["IS SLEW ACTIVE",1],
        ["L:Lovis_FailureEffects_Freeze",1]]) {
        const before=e.owner.state.values.slice(180);
        e.native.set(name,value);await e.owner.frame(2);
        assert.deepEqual(e.owner.state.values.slice(180),before,name);
        e.native.set(name,name==="MOTION SIMULATION"?1:0);
    }
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    await e.owner.frame(2);
    assert.equal(e.owner.state.values[185],41,"Unpowered starter cools");
    assert.deepEqual(e.failures,[]);
});

test("worn starter failure and selected overhaul preserve the other engine and its faults",async t=>{
    for(const id of [1,2]) {
        const e=setup(t), offset=id-1, other=1-offset;
        e.initial.values[180+offset]=10.01;e.initial.values[184+offset]=40;
        e.initial.values[24+other]=8;
        e.native.set("L:SWITCH_Starter",offset*2);
        e.native.set("L:1:Lovis_Starter_Load_Armed",1);
        e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
        e.native.set("L:Lovis_FaultEffects_Engines_Enabled",1);
        await e.start("create");
        await e.owner.frame(2);
        assert.equal(e.owner.state.values[186+offset],1);
        assert.equal(e.owner.state.values[24+offset]&4096,4096);
        assert.equal(e.owner.state.values[24+other],8);
        assert.equal(e.request("checkpoint_read").state.values[186+offset],1);
        e.native.set("L:SWITCH_Starter",1);
        const item=meta.maintenanceItems.findIndex(entry=>entry.health==="Starter"+id);
        e.native.set("L:Lovis_Cmd_Item_Work",101+item);
        await e.owner.frame(0.2);
        const saved=e.request("checkpoint_read").state;
        assert.equal(saved.values[180+offset],100);
        assert.equal(saved.values[182+offset],100);
        assert.equal(saved.values[184+offset],0);
        assert.equal(saved.values[186+offset],0);
        assert.equal(saved.values[24+offset]&4096,0);
        assert.equal(saved.values[180+other],100);
        assert.equal(saved.values[24+other],8);
        assert.ok(saved.log.some(line=>line.includes("ITEM OVERHAUL STARTER "+id)));
        assert.deepEqual(e.failures,[]);
    }
});

test("Sperry gyro wear charges uncaged startup and rundown once, not on initial load",async t=>{
    const e=await gyroSetup(t);
    const health=()=>e.owner.state.values[176];
    e.native.set("L:sperrycomplock",0);
    await e.owner.frame(0.2);
    assert.equal(health(),100,"Uncaged parked initial load creates no history");
    e.native.set("GENERAL ENG COMBUSTION:1",1);
    e.native.set("SUCTION PRESSURE",3);
    await e.owner.frame(0.2);
    assert.equal(health(),98.5);
    await e.owner.frame(0.2);assert.equal(health(),98.5);
    e.native.set("L:Lovis_Gyro_SpinRPM",6000);
    await e.owner.frame(0.2);
    e.native.set("GENERAL ENG COMBUSTION:1",0);
    e.native.set("SUCTION PRESSURE",0);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[178],2);
    e.native.set("L:Lovis_Gyro_SpinRPM",3999);
    await e.owner.frame(0.2);assert.equal(health(),95.5);
    await e.owner.frame(0.2);assert.equal(health(),95.5);
    e.native.set("L:Lovis_Gyro_SpinRPM",0);
    e.native.set("SUCTION PRESSURE",3);
    await e.owner.frame(0.2);
    assert.equal(health(),95.5,"Cranking suction alone does not charge startup wear");
    e.native.set("GENERAL ENG COMBUSTION:1",1);
    await e.owner.frame(0.2);
    assert.equal(health(),94,"Engine catch can follow the suction rise");
    await e.owner.frame(0.2);assert.equal(health(),94);
    assert.deepEqual(e.failures,[]);
});

test("Sperry gyro wear retains pending shutdown across reload without repeated damage",async t=>{
    const e=await gyroSetup(t);
    e.native.set("L:sperrycomplock",0);
    e.native.set("GENERAL ENG COMBUSTION:1",1);
    e.native.set("L:Lovis_Gyro_SpinRPM",6000);
    await e.owner.frame(0.2);
    e.native.set("GENERAL ENG COMBUSTION:1",0);
    e.native.set("L:Lovis_Cmd_Inspection",1);
    await e.owner.frame(0.2);
    assert.equal(e.request("checkpoint_read").state.values[178],2);
    await e.env.close();
    const next=await gyroSetup(t,{},e.f);
    next.native.set("L:Lovis_Cmd_Inspection",1);
    await next.owner.frame(0.2);
    assert.equal(next.owner.state.values[176],97,"Saved uncaged rundown processed once");
    assert.equal(next.owner.state.values[178],3);
    await next.env.close();
    const again=await gyroSetup(t,{},e.f);
    await again.owner.frame(0.2);
    assert.equal(again.owner.state.values[176],97);
    assert.deepEqual(again.failures,[]);
});

test("Sperry gyro wear excludes caged starts, pause, slew, Retrofit and freeze",async t=>{
    const e=await gyroSetup(t);
    await e.owner.frame(0.2);
    e.native.set("GENERAL ENG COMBUSTION:1",1);e.native.set("SUCTION PRESSURE",3);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[176],100);
    for(const [name,value]of [["MOTION SIMULATION",0],["IS SLEW ACTIVE",1],
        ["L:Lovis_FailureEffects_Freeze",1]]) {
        e.native.set("L:sperrycomplock",0);e.native.set("GROUND VELOCITY",10);
        e.native.set(name,value);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[176],100,name);
        e.native.set(name,name==="MOTION SIMULATION"?1:0);
    }
    e.gauge.aircraftVariant="retrofit";
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[176],100);
    assert.equal(e.native.get("L:Lovis_Gyro_Effects_Enabled"),0);
    assert.deepEqual(e.failures,[]);
});

test("Sperry gyro wear uses aircraft motion and discrete uncaged airborne excursions",async t=>{
    const e=await gyroSetup(t);
    e.native.set("L:sperrycomplock",0);e.native.set("GPS GROUND SPEED",100);
    await e.owner.frame(0.2);assert.equal(e.owner.state.values[176],100);
    e.native.set("GROUND VELOCITY",10);
    await e.owner.frame(0.2);
    assert.ok(Math.abs(e.owner.state.values[176]-99.9998)<1e-8);
    e.native.set("SIM ON GROUND",0);e.native.set("PLANE BANK DEGREES",66);
    await e.owner.frame(0.2);
    const after=e.owner.state.values[176];
    assert.ok(Math.abs(after-94.9998)<1e-8);
    await e.owner.frame(0.2);assert.equal(e.owner.state.values[176],after);
    e.native.set("PLANE BANK DEGREES",0);await e.owner.frame(0.2);
    e.native.set("PLANE PITCH DEGREES",56);await e.owner.frame(0.2);
    assert.ok(Math.abs(e.owner.state.values[176]-(after-5))<1e-8);
    assert.deepEqual(e.failures,[]);
});

test("Sperry gyro overhaul is guarded, scoped and saved; TRACK ONLY records wear",async t=>{
    const e=await gyroSetup(t);
    const item=meta.maintenanceItems.findIndex(entry=>entry.health==="Gyro");
    e.env.xml=owner=>{
        owner.set("L:Lovis_Wear_Gyro_Health","number",9);
        owner.set("L:Lovis_Fault_Sys","number",4096|64);
    };
    e.native.set("L:Lovis_FailureEffects_Disabled",1);
    await e.owner.frame(0.2);
    assert.equal(e.native.get("L:Lovis_Gyro_Wear"),91);
    assert.equal(e.native.get("L:Lovis_Gyro_Effects_Enabled"),0);
    e.env.xml=()=>{};
    e.native.set("GENERAL ENG RPM:1",1000);e.native.set("L:Lovis_Cmd_Item_Work",101+item);
    await e.owner.frame(0.2);assert.equal(e.owner.state.values[176],9);
    e.native.set("GENERAL ENG RPM:1",0);e.native.set("L:Lovis_Cmd_Item_Work",101+item);
    await e.owner.frame(0.2);
    const saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[176],100);assert.equal(saved.values[177],100);
    assert.equal(saved.values[26],64,"Unrelated hydraulic fault retained");
    assert.equal(e.native.get("L:sperrycomplock"),1);
    assert.equal(e.native.get("L:SPERRY_dgcage"),1);
    assert.ok(saved.log.some(line=>line.includes("ITEM OVERHAUL SPERRY GYROS (PAIR)")));
    assert.deepEqual(e.failures,[]);
});

test("Sperry VACUUM mechanic report names bearing findings and scoped pair work",async t=>{
    const e=setup(t);
    e.initial.values[176]=40;
    e.initial.values[4]=82;
    await e.start("create");
    e.gauge.cockpitRestored=true;
    const report="c".repeat(32);
    e.request("pilot_squawk_request",{action:"open",report,system:"VACUUM",
        symptom:"OTHER",remarks:"Slow gyro erection and heading drift"});
    await e.owner.frame(0.2);
    const line=e.owner.state.log.find(line=>line.includes("MECHANIC_REPORT:"+report+":REPAIRED:"));
    assert.ok(line);
    assert.match(decodeURIComponent(line),/SPERRY GYROS \(PAIR\): FOUND GYRO BEARING WEAR; WORK ITEM OVERHAUL/);
    assert.equal(e.owner.state.values[176],100);
    assert.equal(e.owner.state.values[4],82,"Engine wear is not renewed by a gyro finding");
    assert.deepEqual(e.failures,[]);
});

test("native owner checkpoints inspection and individual repair without touching unrelated state", async t => {
    const e=setup(t);
    e.initial.values[19]=26;e.initial.values[45]=51;e.initial.values[46]=101;
    e.initial.values[4]=42;e.initial.values[24]=127;e.initial.values[31]=1;
    await e.start("create");
    e.gauge.airframe="DC-3";e.gauge.aircraftVariant="classic";
    e.owner.meta.maintenanceItems=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    e.native.set("L:Lovis_Cmd_Inspection",100);
    await e.owner.frame(0.2);
    assert.deepEqual(e.failures,[]);
    let saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[19],0);assert.equal(saved.values[45],0);assert.equal(saved.values[46],0);
    assert.equal(saved.values[4],42);assert.equal(saved.values[24],127);assert.equal(saved.values[31],1);
    e.native.set("L:Lovis_Cmd_Item_Work",101);
    await e.owner.frame(0.2);
    saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[4],100);
    assert.equal(saved.values[24],127&~22);
    assert.equal(saved.values[31],0);
    assert.equal(saved.values[6],e.initial.values[6]);
    assert.ok(saved.log.some(line=>line.includes("ITEM OVERHAUL ENGINE 1")));
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values,saved.values);
    assert.equal(next.gauge.preflightSigned,false);
});
test("individual hydraulic pump and boot repairs persist without adding component history fields", async t => {
    const e=setup(t);
    const index=name=>meta.fields.indexOf("L:Lovis_"+name);
    for (const health of ["HydPump1","HydPump2","Boots"])
        e.initial.values[index("Wear_"+health+"_Health")]=45;
    e.initial.values[index("Boots_Operating_Hours")]=80;
    await e.start("create");
    for (const health of ["HydPump1","HydPump2","Boots"]) {
        const item=meta.maintenanceItems.findIndex(entry=>entry.health===health);
        e.native.set("L:Lovis_Cmd_Item_Work",101+item);
        await e.owner.frame(0.2);
        assert.deepEqual(e.failures,[]);
        assert.equal(e.owner.state.values[index("Wear_"+health+"_Health")],100);
    }
    const saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[index("Boots_Operating_Hours")],0);
    assert.ok(saved.log.some(line=>line.includes("ITEM OVERHAUL HYDRAULIC PUMP 1")));
    assert.ok(saved.log.some(line=>line.includes("ITEM OVERHAUL DE-ICE BOOTS")));
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values,saved.values);
});
test("inspection snapshots follow the scheduled scopes, remain stale and survive reload", async t => {
    const e=setup(t);
    const index=name=>meta.fields.indexOf("L:Lovis_"+name);
    for (let i=156;i<176;i++) e.initial.values[i]=-1;
    for (const [name,value] of [["Wear_FuelPump1_Health",61],["Wear_Gear_Health",72],
        ["Wear_Eng1_Health",83],["Wear_Boots_Health",55],["Plug_Foul_1",22]])
        e.initial.values[index(name)]=value;
    await e.start("create");
    e.native.set("L:Lovis_Cmd_Inspection",25);
    await e.owner.frame(0.2);
    assert.deepEqual(e.failures,[]);
    assert.equal(e.owner.state.values[index("Inspected_FuelPump1")],61);
    assert.equal(e.owner.state.values[index("Inspected_Plug_Foul_1")],22);
    assert.equal(e.owner.state.values[index("Inspected_Gear")],-1);
    assert.equal(e.owner.state.values[index("Inspected_Eng1")],-1);
    e.env.xml=owner=>owner.set("L:Lovis_Wear_FuelPump1_Health","number",50);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Inspected_FuelPump1")],61);
    e.env.xml=()=>{};
    e.native.set("L:Lovis_Cmd_Inspection",50);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Inspected_FuelPump1")],50);
    assert.equal(e.owner.state.values[index("Inspected_Gear")],72);
    assert.equal(e.owner.state.values[index("Inspected_Eng1")],-1);
    e.native.set("L:Lovis_Cmd_Inspection",100);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Inspected_Eng1")],83);
    assert.equal(e.owner.state.values[index("Inspected_Boots")],55);
    e.native.set("L:Lovis_Cmd_Item_Work",101);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Inspected_Eng1")],100);
    const saved=e.request("checkpoint_read").state;
    assert.ok(saved.log.some(line=>line.includes(" INSPECTION_SNAPSHOT:Boots:55")));
    await e.env.close();
    const next=setup(t,{},e.f);
    await next.start("open");
    assert.deepEqual(next.owner.state.values,saved.values);
});
test("airframe overhaul boot renewal is checkpointed by the native owner", async t => {
    const e=setup(t);
    e.initial.values[43]=60;
    e.initial.values[44]=80;
    await e.start("create");
    e.gauge.airframe="DC-3";
    e.native.set("STRUCTURAL DEICE SWITCH",1);
    e.native.set("GENERAL ENG RPM:2",601);
    await e.owner.frame(0.2);
    assert.ok(Math.abs(e.owner.state.values[44]-(80+0.2/3600))<1e-10);
    const used=e.owner.state.values[44];
    e.options.freezeClock=true;
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[44],used);
    e.options.freezeClock=false;
    e.native.set("STRUCTURAL DEICE SWITCH",0);
    e.native.set("GENERAL ENG RPM:2",0);
    e.native.set("SIM ON GROUND",1);
    e.native.set("BRAKE PARKING INDICATOR",1);
    e.native.set("L:Lovis_Cmd_Overhaul_Sys",1);
    await e.owner.frame(0.2);
    assert.deepEqual(e.failures,[]);
    assert.equal(e.owner.state.values[43],100);
    assert.equal(e.owner.state.values[44],0);
    const saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[43],100);
    assert.equal(saved.values[44],0);
    assert.ok(saved.log.some(line=>line.includes("DEICE BOOTS RENEWED")));
});
test("C-47 owner consumes oxygen and checkpoints an explicitly requested refill", async t => {
    const e=setup(t);
    e.title("LoVis C-47 Classic");
    e.initial.values[41]=100;
    e.initial.values[42]=200;
    e.native.set("L:Lovis_Oxy1_Valve",1);
    e.native.set("L:Lovis_Oxy1_Mask",1);
    e.native.set("L:Lovis_Oxy1_AutoMix",1);
    e.native.set("PRESSURE ALTITUDE",20000);
    await e.start("create");
    e.gauge.aircraftVariant="classic";
    e.gauge.airframe="C-47";
    await e.owner.frame(0.2);
    assert.ok(e.owner.state.values[41]<100);
    assert.equal(e.owner.state.values[42],200);
    e.native.set("L:Lovis_Oxy1_Valve",0);
    e.native.set("L:Lovis_Cmd_Refill_Oxygen",1);
    await e.owner.frame(0.2);
    assert.deepEqual(e.failures,[]);
    assert.equal(e.owner.state.values[41],821.18855232);
    assert.equal(e.owner.state.values[42],821.18855232*4);
    assert.ok(e.owner.state.log.some(line=>line.includes("OXYGEN SVC")));
    const saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[41],e.owner.state.values[41]);
    assert.equal(saved.values[42],e.owner.state.values[42]);
});
test("read-only checkpoint inspection distinguishes saved and working state and refuses uncertain reads",async t=>{
    const e=setup(t);e.initial.log=["saved"];await e.start("create");
    const before=e.f.files(),initialWrites=e.a.writes.length;
    const first=e.request("checkpoint_read");
    assert.equal(first.status,"checkpoint_read");
    assert.ok(first.savedRevision>=1);
    assert.match(first.savedChecksum,/^[a-f0-9]{16}$/);
    assert.equal(first.savedOwner,e.owner.incarnation);
    assert.deepEqual(first.state.log,["saved"]);
    assert.deepEqual(e.f.files(),before);
    assert.equal(e.a.writes.length,initialWrites);

    e.request("publish",{sequence:1,outputs:[]});
    assert.equal(e.request("checkpoint_read").status,"checkpoint_read_busy");
    const changed={...e.initial,values:e.initial.values.slice(),log:["working only"]};
    changed.values[0]=11;
    e.request("commit",{sequence:1,checkpoint:false,state:changed,clearApplied:false});
    assert.deepEqual(e.request("log_read").state.log,["working only"]);
    const saved=e.request("checkpoint_read");
    assert.deepEqual(saved.state.log,["saved"]);
    assert.equal(saved.state.values[0],10);
    assert.equal(saved.sequence,1);
    assert.equal(saved.savedRevision,first.savedRevision);
    assert.deepEqual(e.f.files(),before);
    e.f.options.diskReadEio=true;
    assert.equal(e.request("checkpoint_read").status,"checkpoint_read_unavailable");
    e.f.options.diskReadEio=false;
    e.f.options.replyLost=true;
    assert.equal(e.request("checkpoint_read").status,"checkpoint_read");
    assert.equal(e.request("begin").status,"frame_ready");
});

test("checkpoint inspection refuses a lifecycle reset while reading disk",async t=>{
    const e=setup(t);await e.start("create");
    e.f.options.onDiskOpen=instance=>instance.reset();
    assert.equal(e.request("checkpoint_read").status,"checkpoint_read_unavailable");
});

test("checkpoint inspection refuses a saved record changed by another writer",async t=>{
    const e=setup(t);await e.start("create");
    const other=setup(t,{},e.f);await other.start("open");
    await other.owner.checkpoint();
    assert.equal(e.request("checkpoint_read").status,"checkpoint_read_unavailable");
});
test("saved journal review refuses a lifecycle reset and does not fence on a lost reply",async t=>{
    const e=setup(t);await e.start("create");
    const files=e.f.files(),writes=e.a.writes.length;
    e.f.options.replyLost=true;
    assert.equal(e.request("journal_review").status,"journal_review");
    assert.equal(e.request("begin").status,"frame_ready");
    e.f.options.replyLost=false;
    e.f.options.onDiskOpen=instance=>instance.reset();
    assert.equal(e.request("journal_review").status,"journal_review_unavailable");
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
});

test("owned generator test checkpoints only its demand and recovers from saved provenance after reopening",async t=>{
    for(const generator of [1,2]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const before=e.owner.state.values.slice(),request=generatorTestRequest(e,generator);
        const index=meta.fields.indexOf("L:Lovis_Fail_Gen"+generator);
        const receipt=await e.owner.generatorIsolationTest(request);
        assert.equal(receipt.status,"test_demand_saved");
        assert.equal(e.owner.state.values[index],1);
        assert.equal(e.native.get("L:Lovis_Fail_Gen"+generator),1);
        assert.deepEqual(e.owner.state.values.filter((_,i)=>i!==index),before.filter((_,i)=>i!==index));
        assert.match(e.owner.state.log[0],/:ACTIVE$/);
        await e.owner.stop();
        const reopened=poweredGeneratorTest(t,{},e.f);
        for(const n of [1,2])reopened.a.vars.get("Lovis_Fail_Gen"+n).value=n===generator?1:0;
        await reopened.start("open");
        assert.equal(reopened.owner.state.values[index],1);
        const recovery={...generatorTestRequest(reopened,generator),action:"recover"};
        assert.equal((await reopened.owner.generatorIsolationTest(recovery)).status,"test_demand_cleared");
        assert.deepEqual(reopened.owner.state.values,before);
        assert.match(reopened.owner.state.log[0],/:RECOVERED$/);
    }
});
test("log clearing cannot erase an active generator test's recovery marker",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    const before=e.request("checkpoint_read");
    assert.throws(()=>e.request("clear_request",{expectedLog:e.owner.state.log}),
        /clear_test_active/);
    assert.deepEqual(e.request("checkpoint_read").state.log,before.state.log);
    await e.owner.generatorIsolationTest({...request,action:"recover"});
    assert.equal(e.request("clear_request",{expectedLog:e.owner.state.log}).status,"clear_requested");
});
test("log clearing also protects an active marker present only in the saved checkpoint",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    await e.owner.generatorIsolationTest(generatorTestRequest(e));
    const next={...e.owner.state,log:[]},sequence=e.owner.sequence+1;
    e.request("publish",{sequence,outputs:[]});
    e.request("commit",{sequence,checkpoint:false,state:next,clearApplied:false});
    assert.throws(()=>e.request("clear_request",{expectedLog:[]}),/clear_test_active/);
    assert.match(e.owner.state.log[0],/:ACTIVE$/);
});
test("a full maintenance log retains the active generator recovery marker when adding an event",async t=>{
    const e=poweredGeneratorTest(t);
    e.initial.log=Array.from({length:248},(_,i)=>"prior event "+i);
    await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    const marker=e.owner.state.log[248],baseline=e.owner.state.log[249];
    e.env.xml=()=>e.gauge.recordLog("NEW EVENT");
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.log.length,250);
    assert.ok(e.owner.state.log.some(entry=>entry.includes("NEW EVENT")));
    assert.ok(!e.owner.state.log.includes("prior event 247"));
    assert.ok(e.owner.state.log.includes(marker));
    assert.ok(e.owner.state.log.includes(baseline));
    assert.ok(e.request("checkpoint_read").state.log.includes(marker));
    await e.owner.generatorIsolationTest({...request,action:"recover"});
    assert.ok(e.owner.state.log.some(entry=>entry.endsWith(":RECOVERED")));
});
test("generator test saves its intent before projecting a fault demand",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e),field=meta.fields.indexOf("L:Lovis_Fail_Gen1");
    e.env.publish=async ()=>{
        const checkpoint=e.request("checkpoint_read");
        assert.equal(checkpoint.state.values[field],0);
        assert.equal(checkpoint.state.log[0],"LOVIS_GENERATOR_TEST:"+request.testId+":1:ACTIVE");
        const prefix="LOVIS_GENERATOR_TEST:"+request.testId+":1:BASELINE:";
        assert.ok(checkpoint.state.log[1].startsWith(prefix));
        const baseline=JSON.parse(checkpoint.state.log[1].slice(prefix.length));
        assert.equal(baseline.source.ship,1);
        assert.equal(baseline.source.bus,28);
        assert.equal(baseline.generators[0].rpm,1100);
        assert.equal(baseline.generators[1].lineConnected,1);
        throw Error("publication_not_attempted");
    };
    await assert.rejects(e.owner.generatorIsolationTest(request),/publication_not_attempted/);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    assert.match(e.request("checkpoint_read").state.log[0],/:ACTIVE$/);
    assert.equal(e.owner.phase,"fenced");
});
test("lost journal receipt fences before publication and leaves recoverable saved intent",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e),prepare=e.env.prepareGeneratorJournal;
    e.env.prepareGeneratorJournal=async packet=>{await prepare(packet);throw Error("journal_reply_unknown");};
    await assert.rejects(e.owner.generatorIsolationTest(request),/journal_reply_unknown/);
    assert.equal(e.owner.phase,"fenced");
    assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    assert.match(e.request("checkpoint_read").state.log[0],/:ACTIVE$/);
    e.a.reset();
    const reopened=poweredGeneratorTest(t,{},e.f);
    for(const n of [1,2])reopened.a.vars.get("Lovis_Fail_Gen"+n).value=0;
    await reopened.start("open");
    const recovery={...generatorTestRequest(reopened),action:"recover"};
    assert.equal((await reopened.owner.generatorIsolationTest(recovery)).status,"test_demand_already_clear");
    assert.match(reopened.owner.state.log[0],/:RECOVERED$/);
});
test("reopening an unresolved intent does not clear a projected fault without review",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e),publish=e.env.publish;
    e.env.publish=async (...args)=>{await publish(...args);throw Error("publication_reply_unknown");};
    await assert.rejects(e.owner.generatorIsolationTest(request),/publication_reply_unknown/);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
    e.a.reset();
    const reopened=poweredGeneratorTest(t,{},e.f);
    reopened.a.vars.get("Lovis_Fail_Gen1").value=1;
    reopened.a.vars.get("Lovis_Fail_Gen2").value=0;
    await assert.rejects(reopened.start("open"),/unresolved_generator_test_projection/);
    assert.equal(reopened.a.vars.get("Lovis_Fail_Gen1").value,1);
    const files=e.f.files(),writes=reopened.a.writes.length;
    const review=reopened.request("journal_review");
    assert.match(review.state.log[0],/:ACTIVE$/);
    assert.match(review.state.log[1],/:BASELINE:/);
    assert.deepEqual(e.f.files(),files);
    assert.equal(reopened.a.writes.length,writes);
    e.f.options.diskReadEio=true;
    assert.equal(reopened.request("journal_review").status,"journal_review_unavailable");
});
test("native journal refuses paused motion, altered state and invalid baseline before writing",async t=>{
    for(const condition of ["pause","altered_state","malformed_baseline","unsafe_baseline"]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const prepare=e.env.prepareGeneratorJournal,files=e.f.files(),writes=e.a.writes.length;
        e.env.prepareGeneratorJournal=async packet=>{
            if(condition==="pause")e.a.avars.set("MOTION SIMULATION",0);
            else if(condition==="altered_state")packet.state.values[0]+=1;
            else if(condition==="malformed_baseline")
                packet.state.log[1]=packet.state.log[1].replace('"rpm":1100','"rpm":"invalid"');
            else packet.state.log[1]=packet.state.log[1].replace('"bus":28','"bus":0');
            return prepare(packet);
        };
        await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/generator_journal_prepare_refused/);
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.a.writes.length,writes);
    }
});
test("changed power or parking conditions after journal preparation prevent fault publication",async t=>{
    for(const [name,value] of [["ELECTRICAL MASTER BATTERY:Main_Battery",0],["BRAKE PARKING INDICATOR",0]]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const prepare=e.env.prepareGeneratorJournal,writes=e.a.writes.length;
        e.env.prepareGeneratorJournal=async packet=>{
            const receipt=await prepare(packet);e.native.set(name,value);return receipt;
        };
        await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/ship_power_required|parked_brake_required/);
        assert.equal(e.a.writes.length,writes);
        assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
        assert.match(e.request("checkpoint_read").state.log[0],/:ACTIVE$/);
    }
});
test("native publication refuses a power or engine change after the owner preflight",async t=>{
    for(const name of ["ELECTRICAL MASTER BATTERY:Main_Battery","GENERAL ENG COMBUSTION:2"]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const publish=e.env.publish,writes=e.a.writes.length;
        e.env.publish=async (...args)=>{
            const indexedName=name==="ELECTRICAL MASTER BATTERY:Main_Battery"?
                "ELECTRICAL MASTER BATTERY:1":name;
            e.a.avars.set(indexedName,0);return publish(...args);
        };
        await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/generator_power_preflight_failed/);
        assert.equal(e.a.writes.length,writes);
        assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
        assert.match(e.owner.state.log[0],/:ACTIVE$/);
    }
});
test("native journal independently rejects saved generator faults even if working state is clear",async t=>{
    const e=poweredGeneratorTest(t),field=meta.fields.indexOf("L:Lovis_Fail_Gen2");
    e.initial.values[field]=1;await e.start("create");
    const next={...e.owner.state,values:e.owner.state.values.slice(),log:[]};
    next.values[field]=0;
    e.request("publish",{sequence:1,outputs:[]});
    e.request("commit",{sequence:1,checkpoint:false,state:next,clearApplied:false});
    const saved=e.request("checkpoint_read"),files=e.f.files();
    next.log.push("LOVIS_GENERATOR_TEST:"+"a".repeat(32)+":1:ACTIVE");
    const source={ground:1,brake:1,ship:1,cart:0,external:0,bus:28,batteryCurrent:0};
    const generator={name:"LH_Alternator",rpm:1100,combustion:1,engineFailure:0,customFailure:0,fire:0,master:1,
        switchPosition:0,generatorSwitch:1,active:1,amps:30,voltage:28,online:1,lineConnected:1,
        failure:0,regulator:0,relay:0,isolationEnabled:1,isolationState:0};
    next.log.push("LOVIS_GENERATOR_TEST:"+"a".repeat(32)+":1:BASELINE:"+JSON.stringify({
        version:1,owner:e.owner.incarnation,simulationTime:0,
        savedRevision:saved.savedRevision,savedChecksum:saved.savedChecksum,source,
        generators:[generator,generator]
    }));
    assert.throws(()=>e.request("generator_test_journal_prepare",{
        sequence:2,checkpoint:true,clearApplied:false,state:next,savedRevision:saved.savedRevision,
        savedChecksum:saved.savedChecksum,generator:1,testId:"a".repeat(32)
    }),/generator_journal_prepare_refused/);
    assert.deepEqual(e.f.files(),files);
});
test("saved generator test demand drives the matching isolation controller and recovery offline",async t=>{
    const templates=fs.readFileSync(path.join(__dirname,"..","ModelBehaviorDefs","LovisDC3","Engines.xml"),"utf8");
    const body=templates.match(/<Template Name="Lovis_Generator_Isolation">([\s\S]*?)<\/Template>/);
    assert.ok(body);
    const source=body[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    assert.ok(source);
    for(const generator of [1,2]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const request=generatorTestRequest(e,generator);
        const field="L:Lovis_Fail_Gen"+generator,other="L:Lovis_Fail_Gen"+(3-generator);
        const line="A:LINE CONNECTION ON:"+generatorLine(generator);
        const phase="L:1:Lovis_Gen"+generator+"_Isolation_State";
        const code=parse(source[1].replace(/#ID#/g,generator)
            .replace(/#GENERATOR#/g,`'${generatorName(generator)}'_n`)
            .replace(/#GENERATOR_INDEX#/g,generator)
            .replace(/#SOURCE_BUS_INDEX#/g,generator === 1 ? 5 : 6)
            .replace(/#LINE#/g,`'${generatorLine(generator)}'_n`)
            .replace(/#CUT_IN_RPM#/g,"1200").replace(/#DROP_RPM#/g,"1150"));
        const machine=new Machine({"L:Lovis_Persistence_Ready":2,"E:SIMULATION TIME":10});
        machine.set("A:GENERAL ENG MASTER ALTERNATOR:"+generator,1);
        machine.set("A:ELECTRICAL GENERATOR SWITCH:"+generatorName(generator),1);
        machine.set("A:GENERAL ENG RPM:"+generator,1100);
        machine.set(line,1);
        function step(expectToggle) {
            machine.events=[];machine.stack=[];machine.execute(code);
            if(expectToggle) {
                assert.deepEqual(machine.events,[["K:ELECTRICAL_LINE_CONNECTION_TOGGLE",generatorLine(generator)]]);
                assert.deepEqual(machine.stack,[]);
            } else {
                assert.deepEqual(machine.events,[]);
                assert.deepEqual(machine.stack,[]);
            }
        }
        await e.owner.generatorIsolationTest(request);
        assert.equal(e.request("checkpoint_read").state.values[meta.fields.indexOf(field)],1);
        assert.equal(e.native.get(other),0);
        machine.set(field,e.native.get(field));
        step(true);assert.equal(machine.get(phase),1);
        machine.set(line,0);step(false);assert.equal(machine.get(phase),2);
        await e.owner.generatorIsolationTest({...request,action:"recover"});
        const saved=e.request("checkpoint_read");
        assert.equal(saved.state.values[meta.fields.indexOf(field)],0);
        assert.match(saved.state.log[0],/:RECOVERED$/);
        assert.equal(e.native.get(other),0);
        machine.set(field,e.native.get(field));
        machine.set("A:GENERAL ENG RPM:"+generator,1300);
        step(true);assert.equal(machine.get(phase),3);
        machine.set(line,1);step(false);assert.equal(machine.get(phase),0);
    }
});
test("generator test rejects missing consent, unsafe sources and existing faults without mutation",async t=>{
    for(const unsafe of ["consent","identity","id","brake","cart","line","fault","retrofit","full_log","pause"]) {
        const e=poweredGeneratorTest(t);
        if(unsafe==="fault")e.initial.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")]=1;
        if(unsafe==="full_log")e.initial.log=Array.from({length:250},(_,i)=>"saved log "+i);
        await e.start("create");
        const request=generatorTestRequest(e),before=JSON.stringify(e.owner.state);
        if(unsafe==="consent")request.confirm=false;
        if(unsafe==="identity")request.incarnation="stale-owner";
        if(unsafe==="id")request.testId="0".repeat(32);
        if(unsafe==="brake")e.native.set("BRAKE PARKING INDICATOR",0);
        if(unsafe==="pause")e.native.set("MOTION SIMULATION",0);
        if(unsafe==="cart")e.native.set("ELECTRICAL MASTER BATTERY:Battery_Cart",1);
        if(unsafe==="line")e.native.set("LINE CONNECTION ON:LH_Alternator_Line",0);
        if(unsafe==="retrofit")e.gauge.aircraftVariant="retrofit";
        await assert.rejects(e.owner.generatorIsolationTest(request),/authorization_required|generator_test_refused/);
        assert.equal(e.owner.phase,"ready");
        assert.equal(e.owner.sequence,0);
        assert.equal(JSON.stringify(e.owner.state),before);
    }
});
test("generator recovery refuses a pause during saved checkpoint inspection before publication",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    const read=e.env.readCheckpoint,writes=e.a.writes.length,files=e.f.files();
    e.env.readCheckpoint=async ()=>{const saved=await read();e.native.set("MOTION SIMULATION",0);return saved;};
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/simulation_not_running/);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
    assert.match(e.owner.state.log[0],/:ACTIVE$/);
});
test("generator recovery refuses changed or unreadable parked conditions at native publication",async t=>{
    for(const condition of ["ground","brake","unreadable"]) {
        const e=poweredGeneratorTest(t);await e.start("create");
        const request=generatorTestRequest(e);
        await e.owner.generatorIsolationTest(request);
        const publish=e.env.publish,writes=e.a.writes.length,files=e.f.files();
        e.env.publish=async (...args)=>{
            if(condition==="ground")e.a.avars.set("SIM ON GROUND",0);
            if(condition==="brake")e.a.avars.set("BRAKE PARKING INDICATOR",0);
            if(condition==="unreadable")e.f.options.failRead="BRAKE PARKING INDICATOR";
            return publish(...args);
        };
        await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),
            /generator_park_preflight_failed/);
        assert.equal(e.a.writes.length,writes);
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
        assert.match(e.owner.state.log[0],/:ACTIVE$/);
        assert.equal(e.owner.phase,"fenced");
    }
});
test("native generator publication refuses a pause or unreadable motion without projecting a demand",async t=>{
    for(const action of ["apply","recover"]) {
        for(const condition of ["pause","invalid"]) {
            const e=poweredGeneratorTest(t);await e.start("create");
            const request=generatorTestRequest(e);
            if(action==="recover")await e.owner.generatorIsolationTest(request);
            const publish=e.env.publish,writes=e.a.writes.length;
            let filesAtPublish;
            e.env.publish=async (...args)=>{
                filesAtPublish=e.f.files();
                if(condition==="pause")e.a.avars.set("MOTION SIMULATION",0);
                else e.f.options.failRead="MOTION SIMULATION";
                return publish(...args);
            };
            await assert.rejects(e.owner.generatorIsolationTest({...request,action}),/simulation_not_running_no_projection/);
            assert.equal(e.a.writes.length,writes);
            assert.deepEqual(e.f.files(),filesAtPublish);
            assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,action==="recover"?1:0);
            assert.equal(e.owner.phase,"fenced");
        }
    }
});
test("native generator publication rejects an expired, future or unreadable dispatch clock",async t=>{
    for(const action of ["apply","recover"]) {
        for(const condition of ["expired","future","unreadable"]) {
            const options={},e=poweredGeneratorTest(t,options);await e.start("create");
            const request=generatorTestRequest(e);
            if(action==="recover")await e.owner.generatorIsolationTest(request);
            const publish=e.env.publish,writes=e.a.writes.length;
            let filesAtPublish;
            e.env.publish=async (...args)=>{
                filesAtPublish=e.f.files();
                options.dispatchTime=Date.now();
                options.clockNow=options.dispatchTime+(condition==="expired"?2001:condition==="future"?-51:0);
                options.clockFail=condition==="unreadable";
                return publish(...args);
            };
            await assert.rejects(e.owner.generatorIsolationTest({...request,action}),/generator_dispatch_expired_no_projection/);
            assert.equal(e.a.writes.length,writes);
            assert.deepEqual(e.f.files(),filesAtPublish);
            assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,action==="recover"?1:0);
            assert.equal(e.owner.phase,"fenced");
        }
    }
});
test("native generator dispatch accepts its exact age and clock-skew boundaries",async t=>{
    for(const delta of [2000,-50]) {
        const options={},e=poweredGeneratorTest(t,options);await e.start("create");
        const publish=e.env.publish;
        e.env.publish=async (...args)=>{
            options.dispatchTime=Date.now();
            options.clockNow=options.dispatchTime+delta;
            return publish(...args);
        };
        assert.equal((await e.owner.generatorIsolationTest(generatorTestRequest(e))).status,"test_demand_saved");
        assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
    }
});
test("native generator dispatch expiring during checkpoint inspection cannot project",async t=>{
    const options={},e=poweredGeneratorTest(t,options);await e.start("create");
    const publish=e.env.publish,writes=e.a.writes.length;
    let filesAtPublish;
    e.env.publish=async (...args)=>{
        filesAtPublish=e.f.files();
        options.dispatchTime=Date.now();options.clockNow=options.dispatchTime;
        e.f.options.onDiskOpen=()=>{options.clockNow=options.dispatchTime+2001;};
        return publish(...args);
    };
    await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/generator_dispatch_expired_no_projection/);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),filesAtPublish);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    assert.equal(e.owner.phase,"fenced");
});
test("generator recovery requires authoritative provenance and leaves unrelated relay demand intact",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    e.gauge.eventLog.push("LOVIS_GENERATOR_TEST:"+request.testId+":1:ACTIVE");
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/uncommitted_log_changes/);
    e.gauge.eventLog=[];
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/matching_active_test_required/);
    await e.owner.generatorIsolationTest(request);
    e.env.xml=owner=>owner.set("L:Lovis_Gen1_Relay_Tripped","bool",1);
    await e.owner.frame(0.2);
    await e.owner.generatorIsolationTest({...request,action:"recover"});
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Gen1_Relay_Tripped")],1);
});
test("generator recovery refuses working-only provenance and unavailable saved checkpoints",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e),marker="LOVIS_GENERATOR_TEST:"+request.testId+":1:ACTIVE";
    e.owner.state.log.push(marker);e.gauge.eventLog.push(marker);
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")]=1;
    const writes=e.a.writes.length,files=e.f.files();
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/saved_test_provenance_mismatch/);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),files);
    e.f.options.diskReadEio=true;
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/saved_checkpoint_unavailable/);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),files);
});
test("generator recovery refuses a saved and working demand mismatch",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")]=0;
    const writes=e.a.writes.length,files=e.f.files();
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/saved_test_provenance_mismatch/);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),files);
    assert.match(e.owner.state.log[0],/:ACTIVE$/);
});
test("generator recovery refuses a checkpoint changed after inspection before projecting a clear",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    const other=poweredGeneratorTest(t,{},e.f);await other.start("open");
    const publish=e.env.publish,writes=e.a.writes.length;
    e.env.publish=async (...args)=>{await other.owner.checkpoint();return publish(...args);};
    await assert.rejects(e.owner.generatorIsolationTest({...request,action:"recover"}),/checkpoint_conflict_no_projection/);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
    assert.match(e.owner.state.log[0],/:ACTIVE$/);
    assert.equal(e.owner.phase,"fenced");
});
test("log clear is refused during recovery before demand is cleared",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    const publish=e.env.publish;
    e.env.publish=async (...args)=>{
        assert.throws(()=>e.request("clear_request",{expectedLog:e.owner.state.log}),/clear_test_active/);
        return publish(...args);
    };
    await e.owner.generatorIsolationTest({...request,action:"recover"});
    assert.equal(e.native.get("L:Lovis_Fail_Gen1"),0);
    assert.match(e.owner.state.log[0],/:RECOVERED$/);
});
test("generator test refuses a newly queued log clear before saving test intent",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e),prepare=e.env.prepareGeneratorJournal,writes=e.a.writes.length;
    e.env.prepareGeneratorJournal=async (...args)=>{
        e.request("clear_request",{expectedLog:e.owner.state.log});
        return prepare(...args);
    };
    await assert.rejects(e.owner.generatorIsolationTest(request),/generator_journal_prepare_refused/);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    assert.deepEqual(e.owner.state.log,[]);
});
test("generator test refuses saved fault or provenance inconsistent with the working state",async t=>{
    for(const mismatch of ["fault","log"]) {
        const e=poweredGeneratorTest(t);
        if(mismatch==="fault")e.initial.values[meta.fields.indexOf("L:Lovis_Fail_Gen2")]=1;
        else e.initial.log=["LOVIS_GENERATOR_TEST:"+"b".repeat(32)+":2:ACTIVE"];
        await e.start("create");
        if(mismatch==="fault")e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen2")]=0;
        else {e.owner.state.log=[];e.gauge.eventLog=[];}
        const writes=e.a.writes.length,files=e.f.files();
        await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/saved_test_provenance_mismatch/);
        assert.equal(e.a.writes.length,writes);
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    }
});
test("generator test refuses a changed checkpoint before projecting a new demand",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const publish=e.env.publish,writes=e.a.writes.length;
    e.env.publish=async (...args)=>{
        const other=poweredGeneratorTest(t,{},e.f);await other.start("open");
        await other.owner.checkpoint();return publish(...args);
    };
    await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/checkpoint_conflict_no_projection/);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1")||0,0);
    assert.match(e.owner.state.log[0],/:ACTIVE$/);
    assert.equal(e.owner.phase,"fenced");
});
test("unknown generator-test commit receipt fences without retry or guessed rollback",async t=>{
    const options={},e=poweredGeneratorTest(t,options);await e.start("create");
    options.dropCommitReply=true;
    await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/reply_unknown/);
    assert.equal(e.owner.phase,"fenced");
    assert.equal(e.owner.sequence,1);
    assert.equal(e.native.get("L:Lovis_Fail_Gen1"),1);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    await assert.rejects(e.owner.generatorIsolationTest(generatorTestRequest(e)),/owner_not_idle/);
});
test("generator recovery acknowledges a previously cleared test without recreating or clearing other faults",async t=>{
    const e=poweredGeneratorTest(t);await e.start("create");
    const request=generatorTestRequest(e);
    await e.owner.generatorIsolationTest(request);
    e.env.xml=owner=>{
        owner.set("L:Lovis_Fail_Gen1","bool",0);
        owner.set("L:Lovis_Fail_Gen2","bool",1);
    };
    await e.owner.frame(0.2);
    assert.equal((await e.owner.generatorIsolationTest({...request,action:"recover"})).status,"test_demand_already_clear");
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen2")],1);
});
test("native battery service accepts an individual battery request without servicing other items",async t=>{
    const e=setup(t);await e.start("create");
    e.native.set("L:Lovis_Cmd_Service_Battery",1);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[3],43);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),43);
    assert.deepEqual(e.owner.state.values.slice(0,3),[10,10,40]);
});

test("automatic inspection charges the battery through native service guards and survives reload",async t=>{
    const e=setup(t);
    e.title(maintenanceMetadata.mappings.find(item=>item.airframe==="DC-3"&&item.variant.toLowerCase()==="classic").title);
    const index=name=>meta.fields.indexOf("L:Lovis_"+name);
    e.initial.values[index("Hours_Since_Insp")]=25;
    e.initial.log.push("H0.0 C0 2026-12-20T10:00:00.000Z AUTO_INSP_CYCLE:ARMED");
    await e.start("create");
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Hours_Since_Insp")],25);
    assert.equal(e.native.get("L:Lovis_Cmd_Service_Battery"),1);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),40);
    for(let i=0;i<4;i++) await e.owner.frame(2);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),100);
    assert.equal(e.owner.state.values[index("Hours_Since_Insp")],0);
    assert.ok(e.owner.state.log.some(line=>line.endsWith(" INSPECTION_SUPPLIES:DC-3")));
    assert.deepEqual(e.failures,[]);
    const saved=e.request("checkpoint_read").state;
    await e.env.close();
    const next=setup(t,{},e.f);next.title(maintenanceMetadata.mappings.find(item=>item.airframe==="DC-3"&&item.variant.toLowerCase()==="classic").title);
    await next.start("open");
    assert.ok(next.owner.state.log.some(line=>line.endsWith(" INSPECTION_SUPPLIES:DC-3")));
    assert.deepEqual(next.owner.state.values,saved.values);
});

test("automatic C-47 oxygen refill waits for closed valves and persists its inspection",async t=>{
    const e=setup(t);
    e.title(maintenanceMetadata.mappings.find(item=>item.airframe==="C-47"&&item.variant.toLowerCase()==="classic").title);
    const index=name=>meta.fields.indexOf("L:Lovis_"+name);
    for (const [name,value] of [["Hours_Since_Insp",25],["Battery_Charge_Pct",100],
        ["Hyd_Fluid_Pct",100],["Hyd_Accumulator_Precharge_Psi",250],["Prop_Alcohol_Pct",100],
        ["Windshield_Alcohol_Pct",100],["Battery_Electrolyte_Pct",100],
        ["Oxy1_Usable_L",100],["Oxy2_Usable_L",200]]) e.initial.values[index(name)]=value;
    e.initial.log.push("H0.0 C0 2026-12-20T10:00:00.000Z AUTO_INSP_CYCLE:ARMED");
    e.native.set("L:Lovis_Oxy1_Valve",1);
    await e.start("create");
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Oxy1_Usable_L")],100);
    assert.equal(e.owner.state.values[index("Hours_Since_Insp")],25);
    assert.ok(e.owner.state.log.some(line=>line.includes("AUTO_INSP_SUPPLY_WAIT:CREW OXYGEN VALVES CLOSED")));
    e.native.set("L:Lovis_Oxy1_Valve",0);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[index("Oxy1_Usable_L")],821.18855232);
    assert.equal(e.owner.state.values[index("Oxy2_Usable_L")],821.18855232*4);
    assert.ok(e.request("checkpoint_read").state.log.some(line=>line.endsWith(" INSPECTION_SUPPLIES:C-47")));
    assert.deepEqual(e.failures,[]);
});

test("native individual battery service rejects motion or residual engine rotation",async t=>{
    for (const [name,value] of [["GROUND VELOCITY",0.5],["GENERAL ENG RPM:1",1]]) {
        const e=setup(t);await e.start("create");
        e.a.vars.get("Lovis_Cmd_Service_Battery").value=1;
        e.a.avars.set(name,value);
        assert.throws(()=>e.request("publish",{sequence:1,outputs:[
            {name:"L:Lovis_Battery_Charge_Pct",unit:"number",value:43},
            {name:"A:ELECTRICAL BATTERY LEVEL:Main_Battery",unit:"percent",value:43}
        ]}),/battery_service_preflight_failed/,name);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),40);
    }
});

test("actual maintenance algorithms automatically checkpoint service and reopen all values and logs",async t=>{
    const e=setup(t);await e.start("create");
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),40);
    e.native.set("L:Lovis_Service_Aircraft",1);
    for(let i=0;i<32;++i)await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[0],29);assert.equal(e.owner.state.values[2],100);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),100);
    assert.equal(e.owner.state.values[3],100);
    assert.match(e.owner.state.log[0],/LINE SVC/);
    const state=JSON.parse(JSON.stringify(e.owner.state));
    await e.owner.stop();
    const fresh=setup(t,{},e.f);await fresh.start("open");
    assert.deepEqual(JSON.parse(JSON.stringify(fresh.owner.state)),state);await fresh.owner.stop();
});
test("active pause does not accumulate scheduled wear or catch it up on resume",async t=>{
    const e=setup(t);await e.start("create");
    const elapsed=[];
    e.owner.gauge.evaluateWearAndBathtub=dt=>elapsed.push(dt);
    await e.owner.frame(1);
    e.native.set("MOTION SIMULATION",0);
    for(let i=0;i<5;i++)await e.owner.frame(1);
    assert.deepEqual(elapsed,[]);
    e.native.set("MOTION SIMULATION",1);
    await e.owner.frame(2);
    assert.deepEqual(elapsed,[3]);
    await e.owner.stop();
});
test("Classic projection restores each livery's native SHIP charge, including zero, without touching CART",async t=>{
    for(const [index,mapping]of meta.mappings.filter(item=>item.variant.toLowerCase()==="classic").entries()) {
        const e=setup(t),charge=[0,51.88,100][index];
        e.title(mapping.title);e.initial.values[3]=charge;
        e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",95);
        e.a.avars.set("ELECTRICAL BATTERY LEVEL:2",100);
        await e.start("create");
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),charge);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:1"),charge);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:2"),100);
        assert.deepEqual(e.a.avarWrites,[{name:"ELECTRICAL BATTERY LEVEL:1",value:charge}]);
        await e.owner.frame(0.2);await e.owner.stop();
    }
});
test("Retrofit restores its saved battery charge and subsequently tracks native charge",async t=>{
    const mappings=meta.mappings.filter(item=>item.variant.toLowerCase()==="retrofit");
    for(const [index,charge] of [0,40,100].entries()) {
        const e=setup(t);e.title(mappings[index % mappings.length].title);
        e.initial.values[3]=charge;
        e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",95);
        e.a.avars.set("ELECTRICAL BATTERY LEVEL:2",100);
        await e.start("create");
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),charge);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:1"),charge);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:2"),100);
        e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",38.5);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[3],38.5);
        assert.equal(e.a.avarWrites.length,1);
        await e.owner.stop();
    }
});
test("Retrofit battery restore and service retain Classic safety guards",async t=>{
    for(const options of [{failWrite:"ELECTRICAL BATTERY LEVEL:1"},{ignoreBatteryWrite:true}]) {
        const e=setup(t,options);e.title(meta.titles[1]);
        await assert.rejects(e.start("create"),/battery_restore_failed/);
        assert.notEqual(e.a.vars.get("Lovis_Persistence_Ready")?.value,2);
        assert.ok(e.a.avarWrites.length<=1);
    }
    const e=setup(t);e.title(meta.titles[1]);await e.start("create");
    e.native.set("L:Lovis_Service_Aircraft",1);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[3],43);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),43);
    e.native.set("GENERAL ENG STARTER ACTIVE:2",1);
    e.a.avars.set("GENERAL ENG STARTER ACTIVE:2",1);
    await e.owner.frame(0.2);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),43);
    await e.owner.stop();
});
test("Classic saves native discharge with SHIP off and does not repeatedly reset the battery",async t=>{
    const e=setup(t);await e.start("create");
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",0);
    e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",38.5);
    for(let i=0;i<16;++i)await e.owner.frame(0.2);
    await e.owner.stop();e.a.close();
    assert.equal(e.owner.state.values[3],38.5);
    assert.equal(e.a.avarWrites.length,1);
    const reopened=setup(t,{},e.f);await reopened.start("open");
    assert.equal(reopened.owner.state.values[3],38.5);
    assert.equal(reopened.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),38.5);
    await reopened.owner.stop();
});
test("failed, ignored or lifecycle-interrupted native battery restoration cannot publish ready",async t=>{
    for(const options of [
        {failWrite:"ELECTRICAL BATTERY LEVEL:1"},
        {ignoreBatteryWrite:true},
        {onAvarWrite:instance=>instance.reset()}
    ]) {
        const e=setup(t,options);
        await assert.rejects(e.start("create"),/battery_restore_failed/);
        assert.equal(e.owner.phase,"fenced");
        assert.notEqual(e.a.vars.get("Lovis_Persistence_Ready")?.value,2);
        assert.ok(e.a.avarWrites.length<=1,"No automatic retry of an uncertain write");
        await assert.rejects(e.owner.frame(0.2),/owner_not_ready/);
    }
});
test("native battery service refuses unpaired writes and unsafe or unrequested service",async t=>{
    for(const mode of ["unpaired","mismatch","duplicate","wrong-battery","not-requested","starter","paused"]) {
        const e=setup(t);await e.start("create");
        e.a.vars.get("Lovis_Service_Aircraft").value=1;
        const local={name:"L:Lovis_Battery_Charge_Pct",unit:"number",value:43};
        const battery={name:"A:ELECTRICAL BATTERY LEVEL:Main_Battery",unit:"percent",value:43};
        let outputs=[local,battery];
        if(mode==="unpaired")outputs=[battery];
        if(mode==="mismatch")battery.value=44;
        if(mode==="duplicate")outputs.push({...battery});
        if(mode==="wrong-battery")battery.name="A:ELECTRICAL BATTERY LEVEL:Battery_Cart";
        if(mode==="not-requested")e.a.vars.get("Lovis_Service_Aircraft").value=0;
        if(mode==="starter")e.a.avars.set("GENERAL ENG STARTER:2",1);
        if(mode==="paused")e.a.avars.set("MOTION SIMULATION",0);
        assert.throws(()=>e.request("publish",{sequence:1,outputs}),
            /battery_service_preflight_failed|unsupported_output_no_projection/,mode);
        assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),40,mode);
        assert.equal(e.a.avarWrites.length,1,mode);
    }
});
test("native mechanic power-off commands require matching state and safe parking",async t=>{
    for (const mode of ["cart","cart-moving","cart-changed","cart-unguarded","external","external-changed",
        "ship","ship-moving","ship-changed","ship-unguarded"]) {
        const e=setup(t);await e.start("create");
        const ship=mode.startsWith("ship");
        e.a.vars.set("DUCKWORKS_SWITCH_BATCART_Position",{id:3000100,value:mode==="cart-changed"||ship?1:0});
        e.a.vars.set("DUCKWORKS_SWITCH_BAT_Position",{id:3000101,value:mode==="ship-changed"?1:0});
        e.a.avars.set("ELECTRICAL MASTER BATTERY:1",1);
        e.a.avars.set("ELECTRICAL MASTER BATTERY:2",0);
        e.a.avars.set("EXTERNAL POWER ON:1",mode==="external-changed"?0:1);
        if(mode==="cart-moving"||mode==="ship-moving")e.a.avars.set("GROUND VELOCITY",1);
        const external=mode.startsWith("external");
        const output=external
            ? {name:"K:TOGGLE_EXTERNAL_POWER",unit:"number",value:1,previous:1}
            : ship ? {name:"K:LOVIS_MAINTENANCE_BATTERY_OFF",unit:"number",value:0,previous:1,switchPrevious:0}
                : {name:"L:DUCKWORKS_SWITCH_BATCART_Position",unit:"number",value:1,previous:0};
        if(mode==="cart-unguarded"||mode==="ship-unguarded") {
            delete output.previous;delete output.switchPrevious;
        }
        if(mode==="cart"||mode==="external"||mode==="ship") {
            e.request("publish",{sequence:1,outputs:[output]});
            if(external)assert.ok(e.a.keyEvents.some(event=>event.id===65536+1554&&event.value===1));
            else if(ship)assert.ok(e.a.keyEvents.some(event=>event.id===65536+1651&&event.value===0));
            else assert.equal(e.a.vars.get("DUCKWORKS_SWITCH_BATCART_Position").value,1);
        } else {
            assert.throws(()=>e.request("publish",{sequence:1,outputs:[output]}),
                /invalid_cockpit_control_restore|projection_unknown/);
            assert.equal(e.a.keyEvents.length,0);
        }
    }
});
test("native electrical repairs require a dead bus throughout publication",async t=>{
    for (const mode of ["clean","powered","moving","power-restored"]) {
        const options={},e=setup(t,options);await e.start("create");
        e.a.avars.set("ELECTRICAL MASTER BATTERY:1",mode==="powered"?1:0);
        e.a.avars.set("ELECTRICAL MASTER BATTERY:2",0);
        e.a.avars.set("EXTERNAL POWER ON:1",0);
        e.a.avars.set("ELECTRICAL BUS VOLTAGE:1",0);
        if(mode==="moving")e.a.avars.set("GROUND VELOCITY",1);
        if(mode==="power-restored")options.onNumericWrite=(api,name)=>{
            if(name==="Lovis_Fault_Sys")api.avars.set("ELECTRICAL MASTER BATTERY:1",1);
        };
        const outputs=[
            {name:"K:LOVIS_MAINTENANCE_DEAD_BUS_CHECK",unit:"number",value:0},
            {name:"L:Lovis_Fault_Sys",unit:"number",value:0}
        ];
        if(mode==="clean")e.request("publish",{sequence:1,outputs});
        else assert.throws(()=>e.request("publish",{sequence:1,outputs}),/projection_unknown/);
    }
});
test("native service rechecks stopped-engine conditions immediately before the battery write",async t=>{
    const e=setup(t);await e.start("create");
    e.native.set("L:Lovis_Service_Aircraft",1);
    e.f.options.onNumericWrite=instance=>instance.avars.set("GENERAL ENG STARTER:2",1);
    await assert.rejects(e.owner.frame(0.2),/projection_unknown/);
    assert.equal(e.a.avars.get("ELECTRICAL BATTERY LEVEL:1"),40);
    assert.equal(e.a.avarWrites.length,1);
    assert.equal(e.owner.state.values[3],40);
    assert.equal(e.owner.phase,"fenced");
});
test("native persistent-LVar reset cannot become an automatic zero snapshot",async t=>{
    const e=setup(t);await e.start("create");
    for(const n of meta.fields)e.native.set(n,0);
    for(let i=0;i<16;++i)await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[0],10);
    assert.equal(e.owner.state.values[4],100);
    await e.owner.stop();
    const fresh=setup(t,{},e.f);await fresh.start("open");
    assert.equal(fresh.owner.state.values[0],10);assert.equal(fresh.owner.state.values[4],100);
});
test("two variants automatically save to separate records and preserve real zeros",async t=>{
    const classic=setup(t);classic.initial.values[0]=0;classic.initial.values[3]=0;
    await classic.start("create");await classic.owner.frame(0.2);await classic.owner.stop();
    const retro=setup(t,{},classic.f);retro.title(meta.titles[1]);retro.initial.values[0]=23;
    await retro.start("create");await retro.owner.frame(0.2);await retro.owner.stop();
    const revisit=setup(t,{},classic.f);await revisit.start("open");
    assert.equal(revisit.owner.state.values[0],0);assert.equal(revisit.owner.state.values[3],0);
    await revisit.owner.stop();
});
test("missing record never falls through into new-record creation",async t=>{
    const e=setup(t,{missingEio:true});await assert.rejects(e.start("open"),/storage_or_context_failed/);
    assert.equal(e.f.files().length,0);assert.equal(e.owner.phase,"fenced");
});
test("projection uncertainty fences future frames without pretending rollback",async t=>{
    const options={};const e=setup(t,options);await e.start("create");
    e.native.set("L:Lovis_Service_Aircraft",1);options.failProjection="L:Lovis_Eng1_Oil_Gal";
    await assert.rejects(e.owner.frame(0.2),/projection_unknown/);
    assert.equal(e.native.get("L:Lovis_Eng1_Oil_Gal"),11);
    assert.equal(e.owner.state.values[0],10);
    await assert.rejects(e.owner.frame(0.2),/owner_not_ready/);
});
test("lost commit reply fences and does not retry a committed automatic checkpoint",async t=>{
    const options={};const e=setup(t,options);await e.start("create");
    for(let i=0;i<14;++i)await e.owner.frame(0.2);
    const before=e.f.files().map(([n,b])=>[n,Buffer.from(b)]);
    options.dropCommitReply=true;
    await assert.rejects(e.owner.frame(0.2),/reply_unknown/);
    assert.equal(e.owner.phase,"fenced");
    await assert.rejects(e.owner.frame(0.2));
    assert.notDeepEqual(e.f.files(),before);
});
test("lifecycle change refuses automatic writes; stale packets cannot reclaim ownership",async t=>{
    const e=setup(t);await e.start("create");
    const sequence=e.owner.sequence;
    e.a.reset();e.incarnation(id());
    await assert.rejects(e.owner.frame(0.2),/aircraft_or_lifecycle_changed/);
    assert.equal(e.owner.sequence,sequence);
});
test("invalid inputs and overlapping frames stop rather than silently using defaults",async t=>{
    const options={};const e=setup(t,options);await e.start("create");
    options.invalid="SIM ON GROUND";
    await assert.rejects(e.owner.frame(0.2),/invalid_native_input/);
    assert.ok(e.failures.length>0);
});
test("an unreadable Classic native charge fences without saving a guessed charge",async t=>{
    const options={},e=setup(t,options);
    await e.start("create");
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    await e.owner.frame(2);
    const sequence=e.owner.sequence,battery=e.owner.state.values[3];
    options.invalid="ELECTRICAL BATTERY LEVEL:Main_Battery";
    await assert.rejects(e.owner.frame(1),/invalid_native_input:ELECTRICAL BATTERY LEVEL:Main_Battery/);
    assert.equal(e.owner.phase,"fenced");
    assert.equal(e.owner.sequence,sequence);
    assert.equal(e.owner.state.values[3],battery);
    assert.ok(e.failures.some(reason=>reason.includes("ELECTRICAL BATTERY LEVEL:Main_Battery")));
});
test("out-of-range Classic native charge fences without checkpointing it",async t=>{
    const e=setup(t);await e.start("create");
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",35.4);
    await e.owner.frame(2);
    const sequence=e.owner.sequence,battery=e.owner.state.values[3];
    e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",101);
    await assert.rejects(e.owner.frame(1),/invalid_native_battery_charge/);
    assert.equal(e.owner.phase,"fenced");
    assert.equal(e.owner.sequence,sequence);
    assert.equal(e.owner.state.values[3],battery);
    assert.ok(e.failures.some(reason=>reason.includes("invalid_native_battery_charge")));
});
test("actual XML engine failure threshold is retained by the shared owner bank, not dropped",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    const e=setup(t);await e.start("create");
    const internal=programs.variants.classic.programs.find(p=>p.kind==="internal");
    e.native.set("GENERAL ENG COMBUSTION:1",1);
    e.native.set("ENG OIL PRESSURE:1",0);
    e.native.set("ENG OIL TEMPERATURE:1",110);
    e.native.set("ENG CYLINDER HEAD TEMPERATURE:1",270);
    e.native.set("L:eng1failcount",180);
    e.env.xml=owner=>execute(internal.code,owner);
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Eng1")],1);
    assert.equal(e.native.get("L:eng1failcount"),181);
});
test("unreadable Classic generator status inputs stop the electrical callback without committing guesses",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    for(const name of [1,2].flatMap(engine=>[
        "A:ELECTRICAL GENERATOR AMPS:"+generatorName(engine),
        "A:ELECTRICAL GENERATOR VOLTAGE:"+generatorName(engine),
        "A:GENERAL ENG RPM:"+engine
    ])) {
        const options={},e=setup(t,options);await e.start("create");
        const electrical=programs.variants.classic.programs.find(p=>p.kind==="electrical");
        e.env.xml=owner=>execute(electrical.code,owner);
        const sequence=e.owner.sequence;
        options.invalid=name;
        await assert.rejects(e.owner.frame(0.2),error=>
            error.message.replace(/'([^']+)'_n/g,"$1").includes("invalid_native_input:"+name));
        assert.equal(e.owner.phase,"fenced");
        assert.equal(e.owner.sequence,sequence);
        assert.ok(e.failures.some(reason=>reason.replace(/'([^']+)'_n/g,"$1").includes(options.invalid)));
    }
});
test("all original XML producers run through the owner without residual persistent XML setters",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    for(const variant of ["classic","retrofit"]) {
        const e=setup(t);
        if(variant==="retrofit")e.title(meta.titles[1]);
        await e.start("create");
        e.native.set("L:Lovis_Persistence_Ready",2);
        const scheduler=new Scheduler(programs.variants[variant].programs);
        e.env.xml=(owner,dt)=>scheduler.tick(owner,dt);
        for(let i=0;i<16;++i)await e.owner.frame(0.2);
        assert.equal(e.owner.phase,"ready");
        const xml=fs.readFileSync(path.join(generatedDirectory,"LovisAutomaticOwner20261122-"+variant+".xml"),"utf8");
        for(const field of meta.fields)
            assert.equal(xml.includes("(&gt;"+field+","),false,"remaining native writer "+field);
        await e.owner.stop();
    }
});
test("owner generator protection preserves saved trips and follows native breaker pulls",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    for(const variant of ["classic","retrofit"]) for(const engine of [1,2]) {
        const options={time:100,freezeClock:true},e=setup(t,options);
        if(variant==="retrofit")e.title(meta.titles[1]);
        const relay="L:Lovis_Gen"+engine+"_Relay_Tripped";
        const other="L:Lovis_Gen"+(3-engine)+"_Relay_Tripped";
        e.initial.values[meta.fields.indexOf(relay)]=1;
        e.initial.values[meta.fields.indexOf(other)]=1;
        await e.start("create");
        e.native.set(relay,0);
        e.native.set("GENERAL ENG MASTER ALTERNATOR:"+engine,1);
        e.native.set("GENERAL ENG RPM:"+engine,1207);
        e.native.set("GENERAL ENG PCT MAX RPM:"+engine,1207/2700*100);
        e.native.set("ELECTRICAL GENERATOR AMPS:"+generatorName(engine),84);
        e.native.set("LINE CONNECTION ON:"+generatorLine(engine),1);
        const scheduler=new Scheduler(programs.variants[variant].programs.filter(p=>p.kind==="electrical"));
        e.env.xml=(owner,dt)=>scheduler.tick(owner,dt);
        await e.owner.frame(0.1);
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],1,
            "An external mirror cannot clear the authoritative saved trip");
        options.time=100.1;
        e.native.set("L:DUCKWORKS_SWITCH_DC_GEN"+engine+"_Position",2);
        await e.owner.frame(0.1);
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],0);
        assert.equal(e.a.vars.get(relay.slice(2)).value,0,"RESET reaches the native mirror");
        e.native.set("L:DUCKWORKS_SWITCH_DC_GEN"+engine+"_Position",0);
        for(let i=1;i<=40;i++) {
            options.time=100.1+i/10;
            await e.owner.frame(0.1);
        }
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],0,
            "Observed cut-in load does not retrip the saved relay");
        e.native.set("ELECTRICAL GENERATOR AMPS:"+generatorName(engine),110);
        for(let i=1;i<=29;i++) {
            options.time=104.1+i/10;
            await e.owner.frame(0.1);
        }
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],0);
        options.time=107.1;
        await e.owner.frame(0.1);
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],0,
            "Current alone does not substitute for the native breaker");
        e.native.set("LINE BREAKER PULLED:"+generatorLine(engine),1);
        options.time=107.2;
        await e.owner.frame(0.1);
        assert.equal(e.owner.state.values[meta.fields.indexOf(relay)],1);
        assert.equal(e.a.vars.get(relay.slice(2)).value,1,"Breaker trip reaches the native mirror");
        assert.equal(e.owner.state.values[meta.fields.indexOf(other)],1,"Other saved trip is untouched");
        assert.equal(e.owner.phase,"ready");
        await e.owner.stop();
    }
});
test("owner preserves hydraulic reserve during normal gear and flap motion",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    for(const variant of ["classic","retrofit"]) {
        const e=setup(t);
        if(variant==="retrofit")e.title(meta.titles[1]);
        e.initial.values[meta.fields.indexOf("L:Lovis_Wear_Hyd_Health")]=70;
        await e.start("create");
        e.native.set("L:Lovis_Persistence_Ready",2);
        e.native.set("GEAR LEFT POSITION",50);
        e.native.set("FLAPS HANDLE PERCENT",25);
        const maintenance=programs.variants[variant].programs.find(p=>p.kind==="maintenance");
        const scheduler=new Scheduler([maintenance]);
        e.env.xml=(owner,dt)=>scheduler.tick(owner,dt);
        for(let i=0;i<5;++i)await e.owner.frame(0.2);
        const fluid=meta.fields.indexOf("L:Lovis_Hyd_Fluid_Pct");
        assert.equal(e.owner.state.values[fluid],40,variant+" stationary");
        e.native.set("L:flap_noncombustioncheck",1);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[fluid],40,variant+" manual flap");
        e.native.set("GENERAL ENG COMBUSTION:1",1);
        e.native.set("TRAILING EDGE FLAPS LEFT PERCENT",1);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[fluid],40,variant+" powered flap");
        e.native.set("GEAR LEFT POSITION",49);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[fluid],40,variant+" gear");
        for(let i=0;i<5;++i)await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[fluid],40,variant+" stopped");
        assert.equal(e.owner.phase,"ready");
        await e.owner.stop();
    }
});
test("EFB clear is consumed by the owner, checkpointed and not overwritten by the next frame",async t=>{
    const e=setup(t);e.initial.log=["previous flight"];await e.start("create");
    const viewed=e.request("log_read");
    await e.owner.frame(0.2);
    assert.ok(e.owner.sequence>viewed.sequence);
    const receipt=e.request("clear_request",{expectedLog:viewed.state.log});
    e.env.clearRequested=()=>e.request("begin").clearRequested;
    await e.owner.frame(0.2);
    const read=e.request("log_read");
    assert.equal(read.clearAppliedId,receipt.id);
    assert.deepEqual(Array.from(read.state.log),[]);
    await e.owner.frame(0.2);
    assert.deepEqual(Array.from(e.request("log_read").state.log),[]);
    await e.owner.stop();
    const fresh=setup(t,{},e.f);await fresh.start("open");
    assert.deepEqual(Array.from(fresh.owner.state.log),[]);
});
test("a saved zero battery restores as zero through the native store and owner frame",async t=>{
    const e=setup(t),battery=meta.fields.indexOf("L:Lovis_Battery_Charge_Pct");
    e.initial.values[battery]=0;
    await e.start("create");
    await e.owner.frame(0.2);
    assert.equal(e.owner.state.values[battery],0);
    await e.owner.stop();
    const fresh=setup(t,{},e.f);await fresh.start("open");
    await fresh.owner.frame(0.2);
    assert.equal(fresh.owner.state.values[battery],0);
    assert.equal(fresh.native.get("L:Lovis_Battery_Charge_Pct"),0);
    await fresh.owner.stop();
});
test("a log entry committed after a queued clear is retained and the clear is explicitly rejected",async t=>{
    const e=setup(t);e.initial.log=["previous flight"];await e.start("create");
    const viewed=e.request("log_read"),publish=e.env.publish;
    let receipt;
    e.env.xml=owner=>owner.gauge.eventLog.push("new entry");
    e.env.publish=async writes=>{
        receipt=e.request("clear_request",{expectedLog:viewed.state.log});
        await publish(writes);
    };
    await e.owner.frame(0.2);
    e.env.xml=()=>{};e.env.publish=publish;
    e.env.clearRequested=()=>e.request("begin").clearRequested;
    await e.owner.frame(0.2);
    const read=e.request("log_read");
    assert.equal(read.clearRejectedId,receipt.id);
    assert.notEqual(read.clearAppliedId,receipt.id);
    assert.deepEqual(Array.from(read.state.log),["previous flight","new entry"]);
    assert.equal(e.owner.phase,"ready");
    assert.throws(()=>e.request("clear_request",{expectedLog:viewed.state.log}),/clear_conflict_no_operation/);
    await e.owner.stop();
});
test("XML scheduler retains exact 10/18 Hz counts across frame and floating-point boundaries",()=>{
    for(const deltas of [[2],Array(1200).fill(0.05),Array(600).fill(0.1)]) {
        const writes=[],owner={check:()=>0,set:(name)=>writes.push(name)};
        const scheduler=new Scheduler([10,18].map(frequency=>({frequency,code:["1","(>L:count"+frequency+",number)"]})));
        for(const dt of deltas)scheduler.tick(owner,dt);
        const total=deltas.length*deltas[0];
        for(const frequency of [10,18])
            assert.equal(writes.filter(name=>name==="L:count"+frequency).length,total*frequency);
    }
});
function browserSetup(t,options={},existingFixture) {
    const f=existingFixture||shim.exports.fixture(t,options),a=f.open();a.init();
    a.avars.set("MOTION SIMULATION",1);
    a.vars.set("Lovis_Persistence_Stop_Reason",{id:-1,value:0});
    const listeners=[],requests=[],diagnostics=[],stores=new Map(),deadlineTimers=new Map();
    let deadlineId=0;
    const relay=(_api,receipt)=>{
        options.onReply=relay;
        if(options.beforeReply)options.beforeReply(receipt);
        if(options.failProbeBroadcast&&receipt.operation==="driver_probe")options.replyLost=true;
        if(options.holdPublishReply&&receipt.operation==="publish"){
            options.pendingPublishReceipt=receipt;return;
        }
        if(options.holdOpenReply&&receipt.operation==="open"){
            options.pendingOpenReceipt=receipt;return;
        }
        if(!(options.dropCheckpointReply&&receipt.operation==="commit"&&receipt.checkpoint)&&
            !(options.dropCommitReply&&receipt.operation==="commit")&&
            !(options.dropFuelReply===receipt.operation)&&
            !(options.dropProbeAnswer&&receipt.operation==="driver_probe_answer")&&
            !(options.dropPreparationAnswer&&receipt.operation==="generator_prepare_answer")&&
            !(options.dropExecutionAnswer&&receipt.operation==="generator_execute_answer"))
            queueMicrotask(()=>listeners.forEach(callback=>callback(JSON.stringify(receipt))));
    };
    options.onReply=relay;
    let currentTitle=meta.titles[0],Instrument;
    const native=new Map([["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1]]);
    const setNative=native.set.bind(native);
    native.set=(name,value)=>{
        if(/^FUEL TANK SELECTOR:[12]$/.test(name))a.avars.set(name,value);
        return setNative(name,value);
    };
    const nativeReads=[];
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    const componentCategories={
        "ELECTRICAL BUS VOLTAGE":"bus",
        "ELECTRICAL MASTER BATTERY":"battery",
        "ELECTRICAL BATTERY LOAD":"battery",
        "ELECTRICAL BATTERY ESTIMATED CAPACITY PCT":"battery",
        "ELECTRICAL BATTERY LEVEL":"battery",
        "ELECTRICAL GENERATOR SWITCH":"generator",
        "ELECTRICAL GENERATOR ACTIVE":"generator",
        "ELECTRICAL GENERATOR AMPS":"generator",
        "ELECTRICAL GENERATOR VOLTAGE":"generator",
        "EXTERNAL POWER AVAILABLE":"externalpower",
        "EXTERNAL POWER ON":"externalpower",
        "LINE CONNECTION ON":"line",
        "ELECTRICAL CIRCUIT AMPS":"circuit",
        "CIRCUIT ON":"circuit"
    };
    function nativeValue(name) {
        nativeReads.push(name);
        if(name==="TITLE")return currentTitle;
        if(name.startsWith("L:"))return a.vars.get(name.slice(2))?.value??0;
        if(name==="ELECTRICAL BATTERY LEVEL:1"||name==="TRANSPONDER STATE:1")return a.avars.get(name)??0;
        if(/^FUEL TANK (?:CENTER2?|LEFT MAIN|RIGHT MAIN) QUANTITY$/.test(name)&&a.avars.has(name))
            return a.avars.get(name);
        if(native.has(name))return native.get(name);
        const separator=name.lastIndexOf(":");
        const category=componentCategories[name.slice(0,separator).toUpperCase()];
        const index=Number(name.slice(separator+1));
        if(category&&Number.isInteger(index)) {
            const components=programs.metadata.electricalComponentIndexes[category]||{};
            const component=Object.keys(components).find(key=>components[key]===index);
            if(component) {
                const alias=(name.slice(0,separator+1)+component).toUpperCase();
                const match=[...native.entries()].find(([nativeName])=>nativeName.toUpperCase()===alias);
                if(match)return match[1];
            }
        }
        return 0;
    }
    function view() {
        const context=vm.createContext({
            console:{error:(...args)=>diagnostics.push(args),warn:(...args)=>diagnostics.push(args)},
            BaseInstrument:class {Update(){}},
            registerInstrument:(name,type)=>{Instrument=type;},
            crypto:{getRandomValues:array=>require("node:crypto").randomFillSync(array)},
            Uint8Array,Number,Math,Promise,
            Date:class extends Date {static now(){return options.now??Date.now();}},
            setTimeout:(callback,delay)=>{
                if(options.rpcTimeoutMs!==undefined&&delay===250) {
                    const id={deadline:++deadlineId};deadlineTimers.set(id,callback);return id;
                }
                return setTimeout(callback,Math.min(delay,options.rpcTimeoutMs??delay));
            },
            clearTimeout:timer=>{
                if(deadlineTimers.has(timer))deadlineTimers.delete(timer);
                else clearTimeout(timer);
            },
            GetStoredData:key=>stores.get(key),SetStoredData:(key,value)=>stores.set(key,value),
            SimVar:{
                GetSimVarValue:(name,unit)=>nativeValue(name),
                SetSimVarValue:(name,unit,value)=>{
                    if(options.failureEffectsVars && name.startsWith("L:") && !a.vars.has(name.slice(2)))
                        a.vars.set(name.slice(2),{id:1000000+a.vars.size,value:0});
                    if(a.vars.has(name.slice(2)))a.vars.get(name.slice(2)).value=value;
                    return Promise.resolve();
                }
            },
            RegisterViewListener:(name,ready)=>{
                ready();
                return {on:(event,callback)=>{listeners.push(callback);}};
            },
            Coherent:{on:()=>{},off:()=>{},call:(event,name,raw)=>{
                if(event==="INTERCEPT_KEY_EVENT")return Promise.resolve();
                const request=JSON.parse(raw);requests.push(request);
                if(options.beforeRequest)options.beforeRequest(request);
                const receipt=a.sendRaw(request);
                return Promise.resolve();
            }}
        });
        context.window=context;
        vm.runInContext(fs.readFileSync(path.resolve(__dirname,"..","html_ui","Pages","VCockpit",
            "Instruments","LovisDC3","LovisSperry.js"),"utf8"),context);
        for(const file of ["LovisAutomaticOwner20261122-runtime.js"])
            vm.runInContext(fs.readFileSync(path.join(generatedDirectory,file),"utf8"),context);
        programs.metadata.fuelSelectorRestoreEnabled=options.fuelSelectorRestoreEnabled!==false;
        programs.metadata.parkedLeakEnabled=options.parkedLeakEnabled===true;
        context.LovisAutomaticOwnerPrograms20261122=programs;
        return context;
    }
    const context=view();
    vm.runInContext(fs.readFileSync(path.join(generatedDirectory,"LovisAutomaticOwner20261122-gauge.js"),"utf8"),context);
    const gauge=new Instrument(),flush=()=>new Promise(resolve=>setImmediate(resolve));
    if(!options.failureEffectsVars) {
        gauge.failureEffectsPhase="ready";
        for(const [index,group] of ["Engines","Electrical","Hydraulics","Brakes","Vacuum"].entries()) {
            const name="Lovis_FaultEffects_"+group+"_Enabled";
            if(!a.vars.has(name))a.vars.set(name,{id:2002000+index,value:0});
            a.vars.get(name).value=1;
        }
    }
    return {f,a,context,gauge,native,nativeReads,requests,diagnostics,stores,view,flush,
        broadcast:receipt=>listeners.forEach(callback=>callback(JSON.stringify(receipt))),
        pulseDeadlines(count) {
            for(let i=0;i<count;++i) {
                const callbacks=[...deadlineTimers.values()];deadlineTimers.clear();
                callbacks.forEach(callback=>callback());
            }
        },
        async tick(dt=0.2) {
            if(!options.freezeClock)options.time=(options.time??0)+dt;
            gauge.deltaTime=dt*1000;gauge.Update();await flush();
        },
        driver:()=>context.LovisAutomaticOwnerBrowser20261122.current,
        title:value=>{currentTitle=value;a.title(value);}
    };
}
test("browser v2 SimVar reads resolve named components to configured numeric indexes",t=>{
    const e=browserSetup(t);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",25.078);
    e.native.set("ELECTRICAL BATTERY LOAD:1",23.054);
    e.native.set("LINE CONNECTION ON:4",1);
    e.native.set("ELECTRICAL MASTER BATTERY:2",0);
    e.native.set("ELECTRICAL GENERATOR SWITCH:2",1);
    e.native.set("EXTERNAL POWER ON:1",0);
    e.native.set("CIRCUIT ON:28",1);
    e.native.set("ELECTRICAL CIRCUIT AMPS:57",78.78);
    e.native.set("ELECTRICAL CIRCUIT AMPS:58",17.52);
    e.native.set("ELECTRICAL CIRCUIT AMPS:3",148.21);
    e.native.set("ELECTRICAL CIRCUIT AMPS:4",149.18);
    const reader=e.context.LovisAutomaticOwnerBrowser20261122;
    assert.equal(reader.readSimVar("A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n","volts"),25.078);
    assert.equal(reader.readSimVar("A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n","amperes"),23.054);
    assert.equal(reader.readSimVar("A:LINE CONNECTION ON:'LH_Alternator_Line'_n","bool"),1);
    assert.equal(reader.readSimVar("A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n","bool"),0);
    assert.equal(reader.readSimVar("A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n","bool"),1);
    assert.equal(reader.readSimVar("A:EXTERNAL POWER ON:'External_Power'_n","bool"),0);
    assert.equal(reader.readSimVar("A:CIRCUIT ON:'Avionics_1'_n","bool"),1);
    assert.equal(reader.readSimVar("A:ELECTRICAL CIRCUIT AMPS:'Starter_Energizer'_n","amperes"),78.78);
    assert.equal(reader.readSimVar("A:ELECTRICAL CIRCUIT AMPS:'Starter_Mesh'_n","amperes"),17.52);
    assert.equal(reader.readSimVar("A:ELECTRICAL CIRCUIT AMPS:'Starter_1'_n","amperes"),148.21);
    assert.equal(reader.readSimVar("A:ELECTRICAL CIRCUIT AMPS:'Starter_2'_n","amperes"),149.18);
    assert.ok(e.nativeReads.includes("ELECTRICAL BUS VOLTAGE:1"));
    assert.ok(e.nativeReads.includes("ELECTRICAL BATTERY LOAD:1"));
    assert.ok(e.nativeReads.includes("LINE CONNECTION ON:4"));
    assert.ok(e.nativeReads.includes("ELECTRICAL MASTER BATTERY:2"));
    assert.ok(e.nativeReads.includes("ELECTRICAL GENERATOR SWITCH:2"));
    assert.ok(e.nativeReads.includes("EXTERNAL POWER ON:1"));
    assert.ok(e.nativeReads.includes("CIRCUIT ON:28"));
    assert.ok(e.nativeReads.includes("ELECTRICAL CIRCUIT AMPS:57"));
    assert.ok(e.nativeReads.includes("ELECTRICAL CIRCUIT AMPS:58"));
    assert.ok(e.nativeReads.includes("ELECTRICAL CIRCUIT AMPS:3"));
    assert.ok(e.nativeReads.includes("ELECTRICAL CIRCUIT AMPS:4"));
});
test("record probe distinguishes missing, existing and unreadable records",async t=>{
    const e=setup(t);e.request("hello");
    const before=e.f.files();
    assert.equal(e.request("record_probe").status,"record_missing");
    assert.deepEqual(e.f.files(),before);
    e.options.diskReadEio=true;
    const unavailable=e.request("record_probe");
    assert.equal(unavailable.status,"record_probe_unavailable");
    assert.equal(unavailable.code,3);
    assert.equal(unavailable.ioFile,"guard");
    assert.equal(unavailable.ioOperation,"open");
    assert.notEqual(unavailable.ioErrno,0);
    assert.deepEqual(e.f.files().filter(([name])=>!name.includes("directory_anchor_v1")),before);
    e.options.diskReadEio=false;
    assert.equal(e.request("initialize_record",{confirmNewAircraft:true}).status,"record_initialized");
    const created=e.f.files();
    assert.equal(e.request("record_probe").status,"record_exists");
    assert.deepEqual(e.f.files(),created);
});
test("record probe handles missing-file EIO using a verified directory anchor",async t=>{
    const e=setup(t,{missingEio:true});e.request("hello");
    assert.equal(e.request("record_probe").status,"record_missing");
    const files=e.f.files();
    assert.equal(files.length,1);
    assert.match(files[0][0],/directory_anchor_v1\.marker$/);
    assert.equal(e.request("record_probe").status,"record_missing");
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.request("initialize_record",{confirmNewAircraft:true}).status,"record_initialized");
    assert.equal(e.request("record_probe").status,"record_exists");
});
test("record probe refuses uncertain directory or existing unreadable guard",async t=>{
    for(const failure of ["directoryOpenEio","directoryReadEio"]) {
        const options={missingEio:true,[failure]:true},e=setup(t,options);e.request("hello");
        assert.equal(e.request("record_probe").status,"record_probe_unavailable");
        assert.equal(e.f.files().filter(([name])=>!name.includes("directory_anchor_v1")).length,0);
    }
    for(const failure of ["guardReadEio","slotReadEio"]) {
        const options={},e=setup(t,options);e.request("hello");
        assert.equal(e.request("initialize_record",{confirmNewAircraft:true}).status,"record_initialized");
        const records=e.f.files();
        options[failure]=true;
        assert.equal(e.request("record_probe").status,"record_probe_unavailable");
        assert.deepEqual(e.f.files().filter(([name])=>!name.includes("directory_anchor_v1")),records);
    }
});
test("record probe refuses orphaned slots when missing guards return EIO",async t=>{
    const options={},e=setup(t,options);e.request("hello");
    assert.equal(e.request("initialize_record",{confirmNewAircraft:true}).status,"record_initialized");
    const guard=e.f.files().find(([name])=>name.includes("exclusive_guard_v2_"))[0];
    fs.unlinkSync(path.join(e.f.root,guard));
    const slots=e.f.files();
    options.missingEio=true;
    assert.equal(e.request("record_probe").status,"record_probe_unavailable");
    assert.deepEqual(e.f.files().filter(([name])=>!name.includes("directory_anchor_v1")),slots);
});
test("record probe does not replace an invalid directory anchor",async t=>{
    const e=setup(t,{missingEio:true});e.request("hello");
    const marker=path.join(e.f.root,"LovisAutomaticOwner20261122_directory_anchor_v1.marker");
    fs.writeFileSync(marker,"invalid marker");
    assert.equal(e.request("record_probe").status,"record_probe_unavailable");
    assert.equal(fs.readFileSync(marker,"utf8"),"invalid marker");
    assert.equal(e.f.files().length,1);
});
for (const preset of [1, 2, 3]) test("new-record condition preset "+preset+" persists without replacing an existing record", t => {
    const e = setup(t);
    e.request("hello");
    assert.equal(e.request("initialize_record", { confirmNewAircraft: true, preset }).status, "record_initialized");
    const created = e.f.files();
    const record = JSON.parse(created.find(([name]) => name.includes("lovis_aircraft_v2_"))[1]);
    assert.equal(record.version, 14);
    assert.equal(record.values["L:Lovis_Wear_Enabled"], 1);
    for (const component of ["Eng1", "Starter1", "Gyro"])
        assert.equal(record.values["L:Lovis_Wear_"+component+"_Health"], [95, 75, 45][preset-1]);
    assert.equal(record.values["L:Lovis_Airframe_Operating_Hours"], [100, 6000, 20000][preset-1]);
    assert.equal(record.values["L:Lovis_Battery_Charge_Pct"], 100);
    assert.equal(record.values["L:Lovis_Eng1_Oil_Gal"], 29);
    assert.ok(record.log.some(entry => entry.includes("NEW RECORD")));
    assert.throws(() => e.request("initialize_record", { confirmNewAircraft: true, preset }), /initialization_failed_no_retry/);
    assert.deepEqual(e.f.files(), created);
});
test("first-run client reports storage read diagnostics without creating a record",async t=>{
    const e=browserSetup(t,{missingEio:true,directoryOpenEio:true});await e.tick();
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    const before=e.f.files();
    await assert.rejects(client.probeRecord(),/record_probe_unavailable code=3 guard open errno=\d+/);
    assert.deepEqual(e.f.files().filter(([name])=>!name.includes("directory_anchor_v1")),
        before.filter(([name])=>!name.includes("directory_anchor_v1")));
});
for(const missingEio of [false,true]) test("first-run client creates a missing record and restarts the automatic owner; missing EIO="+missingEio,async t=>{
    const e=browserSetup(t,{missingEio});await e.tick();
    const driver=e.driver();driver.makeOwner();
    await driver.start("open",null);
    assert.equal(driver.owner.phase,"fenced");
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    assert.equal((await client.probeRecord()).status,"record_missing");
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.flush();
    assert.equal(driver.restart,true,JSON.stringify({last:driver.lastReceipt,epoch:driver.epoch,
        title:driver.owner.title,phase:driver.owner.phase,requests:e.requests.map(r=>r.operation)}));
    for(let i=0;i<20&&driver.owner.phase!=="ready";i++)await e.tick();
    assert.equal(driver.owner.phase,"ready");
    const files=e.f.files();
    await assert.rejects(client.initialize(),/existing_owner_initialization_refused|existing_record_initialization_refused/);
    assert.deepEqual(e.f.files(),files);
});
test("global wear off and scoped reset cross the native owner and persist", async t => {
    const e = browserSetup(t, { fuelSelectorRestoreEnabled: false });
    for (const [name, id, value] of [["DUCKWORKS_SWITCH_BAT_Position", 3000080, 1],
        ["DUCKWORKS_SWITCH_BATCART_Position", 3000081, 1], ["Lovis_Cmd_Wear_Enabled", 3000082, 0],
        ["Lovis_Cmd_Wear_Reset", 3000083, 0]]) e.a.vars.set(name, { id, value });
    await e.tick();
    const driver = e.driver();
    driver.makeOwner();
    const initial = { values: meta.fields.map(name => name === "L:Lovis_Wear_Enabled" ? 1 :
        name.includes("Wear_") ? 75 : 0), controls: meta.controls.map(() => 0),
        log: ["Existing maintenance history"] };
    initial.values.splice(0, 4, 20, 21, 70, 60);
    initial.values[meta.fields.indexOf("L:Lovis_Fault_Eng1")] = 2;
    initial.values[meta.fields.indexOf("L:Lovis_Item_1_Hours")] = 25;
    initial.values[meta.fields.indexOf("L:Lovis_Item_1_Cycles")] = 5;
    await driver.start("create", initial);
    for (let i = 0; i < 30; ++i) await e.tick(0.2);
    assert.equal(driver.owner.phase, "ready", JSON.stringify(e.diagnostics));
    e.a.vars.get("Lovis_Cmd_Wear_Enabled").value = 1;
    for (let i = 0; i < 5; ++i) await e.tick(0.2);
    assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Wear_Enabled")], 0);
    assert.equal(driver.owner.state.values[4], 75, "turning wear off does not reset condition");
    const before = driver.owner.state.values.slice();
    const controls = driver.owner.state.controls.slice();
    const powerControls = ["DUCKWORKS_SWITCH_BAT_Position", "DUCKWORKS_SWITCH_BATCART_Position"]
        .map(name => e.a.vars.get(name).value);
    e.a.vars.get("Lovis_Cmd_Wear_Reset").value = 1;
    for (let i = 0; i < 5; ++i) await e.tick(0.2);
    assert.equal(driver.owner.phase, "ready", JSON.stringify(e.diagnostics));
    assert.equal(driver.owner.state.values[4], 100);
    assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fault_Eng1")], 0);
    for (const name of ["Eng1_Oil_Gal", "Eng2_Oil_Gal", "Hyd_Fluid_Pct", "Battery_Charge_Pct",
        "Item_1_Hours", "Item_1_Cycles", "Tire_Left_Psi"]) {
        const index = meta.fields.indexOf("L:Lovis_" + name);
        assert.equal(driver.owner.state.values[index], before[index], name);
    }
    assert.ok(driver.owner.state.log.includes("Existing maintenance history"));
    await driver.owner.checkpoint();
    const records = e.f.files().filter(([name]) => name.includes("lovis_aircraft_v2_"))
        .map(([, bytes]) => JSON.parse(bytes)).sort((a, b) => b.revision - a.revision);
    assert.equal(records[0].values["L:Lovis_Wear_Enabled"], 0);
    assert.equal(records[0].values["L:Lovis_Wear_Eng1_Health"], 100);
    assert.ok(records[0].log.some(entry => entry.includes("WEAR RESET")));
    assert.deepEqual(driver.owner.state.controls, controls);
    assert.deepEqual(["DUCKWORKS_SWITCH_BAT_Position", "DUCKWORKS_SWITCH_BATCART_Position"]
        .map(name => e.a.vars.get(name).value), powerControls, "reset does not operate power controls");
});
test("first-run creation during an outstanding open restarts after the open fails",async t=>{
    const options={holdOpenReply:true},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();
    assert.equal(driver.starting,true);
    assert.equal(options.pendingOpenReceipt.status,"storage_or_context_failed");
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.initialize()).status,"record_initialized");
    assert.equal(driver.recordInitializedDuringStart,true);
    e.broadcast(options.pendingOpenReceipt);
    await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.restart,true);
    options.holdOpenReply=false;
    for(let i=0;i<20&&driver.owner.phase!=="ready";i++)await e.tick();
    assert.equal(driver.owner.phase,"ready");
});
test("browser reports failed safety initialization before parked accounting",async t=>{
    const e=browserSetup(t,{parkedLeakEnabled:true});await e.tick();
    const driver=e.driver();driver.controlReady=true;
    e.gauge.gustLocks=null;e.gauge.gustLocksFailed=true;
    await assert.rejects(driver.parkedLeak({values:[]},0,false),/parked_safety_state_unavailable/);
});
test("browser only enables parked fuel reconciliation on the first parked transaction",async t=>{
    const options={parkedLeakEnabled:true,now:Date.parse("2026-12-01T10:00:00Z")};
    const e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?75:0),
        controls:meta.controls.map(()=>0),log:[]};
    await driver.start("create",initial);
    driver.controlReady=true;
    e.gauge.gustLocks={Oil_Pans:{installed:1}};
    for(const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"]) {
        e.a.avars.set("FUEL TANK "+name+" QUANTITY",100);
        e.native.set("FUEL TANK "+name+" CAPACITY",100);
    }
    let allowed=[];
    const plan=e.context.LovisParkedLeak.planOwner;
    e.context.LovisParkedLeak.planOwner=(fields,values,now,observed)=>{
        allowed.push(observed.allowFuelReconcile);
        return plan(fields,values,now,observed);
    };
    await driver.owner.parkedCheckpoint();
    options.now+=3000;
    await driver.owner.parkedCheckpoint();
    assert.deepEqual(allowed,[true,false]);
    assert.equal(driver.owner.phase,"ready");
});
test("browser accepts parked fuel changes without stopping or restoring cockpit controls",async t=>{
    const options={parkedLeakEnabled:true,now:Date.parse("2026-12-01T10:00:00Z")};
    const e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?75:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values[0]=29;initial.values[1]=29;
    await driver.start("create",initial);
    e.a.vars.set("Lovis_Persistence_Stop_Reason",{id:2001000,value:0});
    driver.controlReady=true;e.gauge.gustLocks={Oil_Pans:{installed:0}};
    for(const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"]) {
        e.a.avars.set("FUEL TANK "+name+" QUANTITY",50);
        e.native.set("FUEL TANK "+name+" CAPACITY",100);
    }
    await driver.owner.parkedCheckpoint();
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",75);
    options.now+=3000;
    const writes=e.a.avarWrites.length;
    await driver.owner.parkedCheckpoint();
    assert.equal(driver.owner.phase,"ready");
    assert.equal(e.a.avarWrites.length,writes);
    assert.deepEqual(Array.from(driver.owner.state.values.slice(129,133)),[50,75,50,50]);
    e.a.avars.set("FUEL TANK LEFT MAIN QUANTITY",25);
    options.now+=3000;
    await driver.owner.parkedCheckpoint();
    assert.deepEqual(Array.from(driver.owner.state.values.slice(129,133)),[50,25,50,50]);
    assert.equal(driver.owner.phase,"ready");
    assert.equal(e.a.avarWrites.length,writes);
});
test("startup between parked planning and native admission skips accounting without stopping the owner",async t=>{
    for(const mode of ["normal","forced","refuel"])await t.test(mode,async t=>{
        const force=mode==="forced";
        const options={parkedLeakEnabled:true,now:Date.parse("2026-12-01T10:00:00Z")};
        const e=browserSetup(t,options);await e.tick();
        const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?75:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values[0]=29;initial.values[1]=29;
        await driver.start("create",initial);
        driver.controlReady=true;e.gauge.gustLocks={Oil_Pans:{installed:0}};
        for(const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"]) {
            e.a.avars.set("FUEL TANK "+name+" QUANTITY",100);
            e.native.set("FUEL TANK "+name+" CAPACITY",100);
        }
        await driver.owner.parkedCheckpoint();
        const before=e.f.files(),state=JSON.stringify(driver.owner.state),sequence=driver.owner.sequence;
        const writes=e.a.avarWrites.length;
        options.now+=3000;
        options.beforeRequest=request=>{
            if(request.operation==="parked_commit"&&request.body.parked) {
                if(mode==="refuel")e.a.avars.set("FUEL TANK CENTER QUANTITY",101);
                else {
                    e.native.set("GENERAL ENG STARTER ACTIVE:1",1);
                    e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
                }
            }
        };
        const attempt=()=>driver.parkedLeak(driver.owner.state,sequence,force);
        if(mode==="forced")await assert.rejects(attempt,/parked_conditions_changed/);
        else assert.equal(await attempt(),null);
        assert.deepEqual(e.f.files(),before,"Rejected admission must not change disk records");
        assert.equal(e.a.avarWrites.length,writes,"Rejected admission must not write native fuel");
        assert.equal(JSON.stringify(driver.owner.state),state);
        assert.equal(driver.owner.sequence,sequence);
        if(mode==="normal") {
            assert.ok(e.diagnostics.some(args=>String(args[0]).includes("deferred parked accounting")));
            const receipt=await driver.parkedLeak(driver.owner.state,sequence,false);
            assert.equal(receipt.status,"parked_committed");
            assert.equal(receipt.state.values[meta.fields.indexOf("L:Lovis_Parked_Initialized")],2);
            assert.equal(driver.owner.phase,"ready");
        }
    });
});
test("browser parked runtime accounts real-time fuel and oil, pan removal, pause and restart",async t=>{
    const options={parkedLeakEnabled:true,now:Date.parse("2026-12-01T10:00:00Z")};
    const e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?75:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values[0]=29;initial.values[1]=29;
    await driver.start("create",initial);
    driver.controlReady=true;
    e.gauge.gustLocks={Oil_Pans:{installed:1}};
    for(const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"]) {
        e.a.avars.set("FUEL TANK "+name+" QUANTITY",100);
        e.native.set("FUEL TANK "+name+" CAPACITY",100);
    }
    e.a.vars.get("LeftFuelSelector").value=1;e.a.vars.get("RightFuelSelector").value=0;
    e.native.set("FUEL TANK SELECTOR:1",6);e.native.set("FUEL TANK SELECTOR:2",0);
    e.native.set("AMBIENT TEMPERATURE",10);
    await driver.owner.parkedCheckpoint();
    options.now+=12*3600000;
    await driver.owner.parkedCheckpoint();
    assert.equal(e.a.avars.get("FUEL TANK CENTER QUANTITY"),91);
    const field=name=>driver.owner.state.values[meta.fields.indexOf("L:Lovis_"+name)];
    assert.ok(Math.abs(field("Parked_Pan1_Oil_Gal")*128-12)<1e-10);
    assert.equal(field("Parked_Ground1_Selector_Fuel_Gal"),9);
    e.gauge.gustLocks.Oil_Pans.installed=0;
    await driver.owner.parkedCheckpoint();
    assert.equal(field("Parked_Pan1_Oil_Gal"),0);
    const before=driver.owner.state.values.slice();
    e.native.set("MOTION SIMULATION",0);options.now+=3600000;
    await driver.owner.parkedCheckpoint();
    assert.deepEqual(driver.owner.state.values,before);
    e.native.set("MOTION SIMULATION",1);
    await driver.owner.parkedCheckpoint();
    assert.ok(field("Parked_Ground1_Oil_Gal")>0);
    e.native.set("GENERAL ENG RPM:1",700);e.a.avars.set("GENERAL ENG RPM:1",700);
    await driver.owner.parkedCheckpoint();
    assert.equal(field("Parked_Initialized"),2);
    e.native.set("GENERAL ENG RPM:1",0);e.a.avars.set("GENERAL ENG RPM:1",0);
    options.now+=3600000;
    await driver.owner.parkedCheckpoint();
    assert.equal(field("Parked_Shutdown1_Ms"),options.now);
    assert.equal(field("Parked_Initialized"),1);
});
test("browser electrical callback publishes indexed native bus voltage and battery current",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(0.2);
    e.native.set("ELECTRICAL MASTER BATTERY:1",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",25.078);
    e.native.set("ELECTRICAL BATTERY LOAD:1",23.054);
    await e.tick(0.2);
    const outputs=e.requests.filter(packet=>packet.operation==="publish").flatMap(packet=>packet.body.outputs);
    assert.equal(outputs.find(output=>output.name==="L:Lovis_Calc_Bus_Volts").value,25.078);
    assert.equal(outputs.find(output=>output.name==="L:Lovis_Model_Battery_Current").value,23.054);
    assert.equal(outputs.find(output=>output.name==="L:Lovis_Electrical_Sampled_Ship").value,1);
    assert.equal(outputs.find(output=>output.name==="L:Lovis_Electrical_Sampled_Bus_Powered").value,1);
    e.a.vars.set("Lovis_Starter_Energizer_On",{id:-1,value:1});
    e.native.set("ELECTRICAL CIRCUIT AMPS:57",78.78);
    e.native.set("ELECTRICAL BATTERY LOAD:1",101.31);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",24.509);
    const start=e.requests.length;
    await e.tick(0.2);
    const starterOutputs=e.requests.slice(start).filter(packet=>packet.operation==="publish").flatMap(packet=>packet.body.outputs);
    assert.ok(Math.abs(starterOutputs.find(output=>output.name==="L:Lovis_Calc_Bus_Volts").value -
        (24.509 - 78.78 * 0.0254))<1e-8);
});
test("Retrofit browser callback publishes starter sag from indexed circuit current",async t=>{
    const e=browserSetup(t);
    e.title(meta.mappings.find(entry=>entry.variant.toLowerCase()==="retrofit").title);
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(0.2);
    e.native.set("ELECTRICAL MASTER BATTERY:1",1);
    e.native.set("ELECTRICAL BATTERY LOAD:1",101.31);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",24.509);
    e.native.set("ELECTRICAL CIRCUIT AMPS:57",78.78);
    e.a.vars.set("Lovis_Starter_Energizer_On",{id:-1,value:1});
    await e.tick(0.2);
    const outputs=e.requests.filter(packet=>packet.operation==="publish").flatMap(packet=>packet.body.outputs);
    assert.ok(Math.abs(outputs.find(output=>output.name==="L:Lovis_Calc_Bus_Volts").value -
        (24.509 - 78.78 * 0.0254))<1e-8);
    assert.equal(outputs.find(output=>output.name==="L:Lovis_Model_Battery_Current").value,101.31);
    assert.ok(e.nativeReads.includes("ELECTRICAL CIRCUIT AMPS:57"));
});
test("browser admission follows native battery charge in both cockpit variants",async t=>{
    for(const variant of ["classic","retrofit"]){
        const e=browserSetup(t);
        e.title(meta.mappings.find(entry=>entry.variant.toLowerCase()===variant).title);
        await e.tick();
        const driver=e.driver();
        driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
        e.native.set("GENERAL ENG MASTER ALTERNATOR:1",1);
        e.native.set("ELECTRICAL GENERATOR SWITCH:LH_Alternator",1);
        e.native.set("ELECTRICAL GENERATOR AMPS:LH_Alternator",30);
        e.native.set("LINE CONNECTION ON:LH_Alternator_Line",1);
        e.native.set("GENERAL ENG RPM:1",2000);
        e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",37.6);
        for(let i=0;i<35;i++)await e.tick();
        const owner=e.driver().owner;
        assert.equal(owner.phase,"ready",variant+": "+owner.reason+" "+JSON.stringify(e.diagnostics));
        assert.equal(owner.state.values[3],60,"A current proxy cannot change unchanged native charge");
    }
});
test("browser owner follows native Classic charging without inventing charge from its proxy",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",-105);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28.5);
    e.native.set("EXTERNAL POWER ON:External_Power",1);
    e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",60.04);
    for(let i=0;i<35;i++)await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.state.values[3],60.04);
});
test("browser owner saves a native starter discharge without a second current integration",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(0.2);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",25.4);
    e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",300);
    const expected=60-300*0.2*100/(3600*88.8);
    e.a.avars.set("ELECTRICAL BATTERY LEVEL:1",expected);
    await e.tick(0.2);
    const after=driver.owner.state.values[3];
    assert.ok(Math.abs(after-(60-300*0.2*100/(3600*88.8)))<1e-8,
        `reserve=${after}, phase=${driver.owner.phase}, reason=${driver.owner.reason}`);
    e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",0);
    await e.tick(0.2);
    assert.equal(driver.owner.state.values[3],after);
});
test("browser native charge tracking does not depend on a stale electrical callback output",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(0.2);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.a.vars.set("Lovis_Model_Battery_Current",{id:-1,value:300});
    await e.tick(0.02);
    assert.equal(driver.owner.state.values[3],60);
    await e.tick(0.1);
    assert.equal(driver.owner.state.values[3],60);
});
test("browser electrical callback rejects a nonfinite native battery current",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(0.2);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BATTERY LOAD:Main_Battery",NaN);
    await e.tick(0.2);
    assert.equal(driver.owner.phase,"fenced");
    assert.match(driver.owner.reason,/invalid_native_read:ELECTRICAL BATTERY LOAD:Main_Battery/);
    assert.equal(driver.owner.state.values[3],60);
});
test("browser generator-test preparation is read-only and execution requires explicit confirmation",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const before=JSON.stringify(driver.owner.state);
    e.a.vars.set("Lovis_FailureEffects_Disabled",{id:1001000,value:1});
    assert.throws(()=>driver.prepareGeneratorIsolationTest(1),/requires_failure_effects_on/);
    e.a.vars.get("Lovis_FailureEffects_Disabled").value=0;
    e.a.vars.get("Lovis_FaultEffects_Electrical_Enabled").value=0;
    assert.throws(()=>driver.prepareGeneratorIsolationTest(1),/requires_failure_effects_on/);
    e.a.vars.get("Lovis_FaultEffects_Electrical_Enabled").value=1;
    const prepared=driver.prepareGeneratorIsolationTest(1);
    assert.equal(prepared.confirm,false);
    assert.equal(prepared.action,"apply");
    assert.match(prepared.testId,/^[a-f0-9]{32}$/);
    assert.equal(prepared.incarnation,driver.owner.incarnation);
    assert.equal(JSON.stringify(driver.owner.state),before);
    await assert.rejects(driver.runGeneratorIsolationTest(prepared),/explicit_current_generator_test_authorization_required/);
    const blocked=driver.prepareGeneratorIsolationTest(1);
    blocked.confirm=true;
    e.a.vars.set("Lovis_FailureEffects_Freeze",{id:1001001,value:1});
    await assert.rejects(driver.runGeneratorIsolationTest(blocked),/requires_failure_effects_on/);
    assert.equal(driver.owner.phase,"ready");
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.ok(e.diagnostics.some(entry=>String(entry).includes("generator test rejected")));
});
test("browser generator-test confirmation is fresh, bound, cancellable and single-use",async t=>{
    const options={now:100000},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const writes=e.a.writes.length,files=e.f.files();
    let calls=0;
    driver.owner.generatorIsolationTest=async ()=>{++calls;return "accepted";};
    let request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;options.now+=60001;
    await assert.rejects(driver.runGeneratorIsolationTest(request),/generator_test_authorization_expired/);
    request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;request.generator=2;
    await assert.rejects(driver.runGeneratorIsolationTest(request),/generator_test_authorization_mismatch/);
    request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;driver.cancelGeneratorIsolationTest();
    await assert.rejects(driver.runGeneratorIsolationTest(request),/generator_test_authorization_mismatch/);
    request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;options.now-=1;
    await assert.rejects(driver.runGeneratorIsolationTest(request),/generator_test_authorization_expired/);
    request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;
    assert.equal(await driver.runGeneratorIsolationTest(request),"accepted");
    await assert.rejects(driver.runGeneratorIsolationTest(request),/generator_test_authorization_mismatch/);
    assert.equal(calls,1);
    assert.equal(e.a.writes.length,writes);
    assert.deepEqual(e.f.files(),files);
});
test("EFB client reviews parked state read-only and refuses recovery after aircraft identity changes",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    await driver.start("create",initial);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const files=e.f.files(),writes=e.a.writes.length;
    const review=await client.reviewParkedLeak();
    assert.equal(review.status,"parked_review");
    assert.equal(review.state.values.length,meta.fields.length);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
    e.title("Different aircraft");
    await assert.rejects(client.recoverParkedLeak(review,[0,0,0,0]),/invalid_parked_recovery/);
    assert.deepEqual(e.f.files(),files);
});

test("stopped owner publishes its first failure for read-only diagnosis",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const writes=[];
    e.context.SimVar.SetSimVarValue=(name,unit,value)=>{writes.push([name,value]);return Promise.resolve();};
    driver.report("parked_checkpoint_conflict");
    driver.report("later_failure");
    const parts=writes.filter(item=>item[0].startsWith("L:Lovis_Persistence_Stop_Detail_")).slice(-16);
    const reason=parts.map(item=>String.fromCharCode(...[24,16,8,0].map(shift=>
        Math.floor(item[1]/2**shift)%256))).join("").replace(/\0+$/,"");
    assert.equal(reason,"parked_checkpoint_conflict");
});

test("interrupted cockpit restore reports the safety condition observed",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.coldLoad=true;
    driver.cockpitPending=[{name:"L:test",value:1}];
    const values={"MOTION SIMULATION":1,"SIM ON GROUND":1,"BRAKE PARKING INDICATOR":0,
        "GPS GROUND SPEED":0,"GENERAL ENG RPM:1":0,"GENERAL ENG RPM:2":0,
        "GENERAL ENG COMBUSTION:1":0,"GENERAL ENG COMBUSTION:2":0,
        "GENERAL ENG STARTER:1":0,"GENERAL ENG STARTER:2":0,
        "GENERAL ENG STARTER ACTIVE:1":0,"GENERAL ENG STARTER ACTIVE:2":0};
    assert.throws(()=>driver.controls({outputs:[],set(){},get(name){return values[name];}},0.2),
        /cockpit_restore_interrupted:1,1,0,0,0,0,0,0,0,0,0,0/);
});

test("EFB client reviews parked state when the owner is fenced",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    await driver.start("create",initial);
    driver.owner.fence(new Error("test_stop"));
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const files=e.f.files(),writes=e.a.writes.length;
    const review=await client.reviewParkedLeak();
    assert.equal(review.status,"parked_review");
    assert.equal(review.state.values.length,meta.fields.length);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
});

test("EFB client reviews a saved generator journal even when the owner is fenced",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_GENERATOR_TEST:"+"a".repeat(32)+":1:ACTIVE";
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[marker]};
    e.a.vars.get("Lovis_Fail_Gen1").value=1;
    e.a.vars.get("Lovis_Fail_Gen2").value=0;
    await driver.start("create",initial);
    assert.equal(driver.owner.phase,"fenced");
    const context=e.view(),client=context.window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const files=e.f.files(),writes=e.a.writes.length;
    const review=await client.reviewSavedJournal();
    assert.equal(review.status,"journal_review");
    assert.equal(review.state.log[0],marker);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
});
async function poweredBrowserGeneratorTest(t,options={}) {
    const e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:1",1);
    e.a.avars.set("ELECTRICAL BUS VOLTAGE:1",28);
    for(const engine of [1,2]) {
        e.a.vars.set("Lovis_Fire_Eng"+engine,{id:5100+engine,value:0});
        for(const [name,value] of [
            ["GENERAL ENG RPM:"+engine,1100],["GENERAL ENG COMBUSTION:"+engine,1],
            ["GENERAL ENG MASTER ALTERNATOR:"+engine,1],
            ["ELECTRICAL GENERATOR SWITCH:"+generatorName(engine),1],
            ["ELECTRICAL GENERATOR ACTIVE:"+generatorName(engine),1],
            ["ELECTRICAL GENERATOR VOLTAGE:"+generatorName(engine),28],
            ["ELECTRICAL GENERATOR AMPS:"+generatorName(engine),30],
            ["LINE CONNECTION ON:"+generatorLine(engine),1]
        ]){
            e.native.set(name,value);
            e.a.avars.set(name,value);
        }
        e.a.avars.set("ELECTRICAL GENERATOR SWITCH:"+engine,1);
        e.a.avars.set("ELECTRICAL GENERATOR ACTIVE:"+engine,1);
        e.a.avars.set("ELECTRICAL GENERATOR VOLTAGE:"+engine,28);
        e.a.avars.set("ELECTRICAL GENERATOR AMPS:"+engine,30);
        e.a.avars.set("LINE CONNECTION ON:"+(engine===1?4:6),1);
        e.a.vars.set("1:Lovis_Gen"+engine+"_Isolation_Enabled",{id:5000+engine,value:1});
    }
    return {e,driver};
}
test("browser recovery uses the guarded native publication after saved checkpoint inspection",async t=>{
    const {e,driver}=await poweredBrowserGeneratorTest(t);
    const request=driver.prepareGeneratorIsolationTest(1);
    request.confirm=true;
    await driver.runGeneratorIsolationTest(request);
    const applyOperations=e.requests.map(packet=>packet.operation);
    const journalIndex=applyOperations.lastIndexOf("generator_test_journal_prepare");
    assert.ok(journalIndex>=0);
    assert.equal(applyOperations[journalIndex+1],"checkpoint_read");
    assert.equal(applyOperations[journalIndex+2],"generator_test_publish");
    const recovery=driver.prepareGeneratorIsolationTest(1,request.testId);
    recovery.confirm=true;
    assert.equal((await driver.runGeneratorIsolationTest(recovery)).status,"test_demand_cleared");
    const operations=e.requests.map(packet=>packet.operation);
    const index=operations.lastIndexOf("checkpoint_read");
    assert.ok(index>=0);
    assert.equal(operations[index+1],"generator_recovery_publish");
    assert.equal(operations[index+2],"commit");
    assert.match(driver.owner.state.log[0],/:RECOVERED$/);
});
test("expired or cancelled browser authorization after journaling cannot project a fault",async t=>{
    for(const action of ["expire","cancel"]) {
        const options={now:100000},{e,driver}=await poweredBrowserGeneratorTest(t,options);
        const prepare=driver.owner.env.prepareGeneratorJournal;
        driver.owner.env.prepareGeneratorJournal=async packet=>{
            const result=await prepare(packet);
            if(action==="expire")options.now+=60001;
            else driver.cancelGeneratorIsolationTest();
            return result;
        };
        const request=driver.prepareGeneratorIsolationTest(1),writes=e.a.writes.length;
        request.confirm=true;
        await assert.rejects(driver.runGeneratorIsolationTest(request),
            action==="expire"?/generator_test_authorization_expired/:/generator_test_authorization_mismatch/);
        assert.ok(e.requests.some(packet=>packet.operation==="generator_test_journal_prepare"));
        assert.ok(!e.requests.some(packet=>packet.operation==="generator_test_publish"));
        assert.equal(e.a.writes.length,writes);
        assert.equal(e.a.vars.get("Lovis_Fail_Gen1").value,0);
        assert.match(driver.owner.state.log[0],/:ACTIVE$/);
        assert.equal(driver.owner.phase,"fenced");
    }
});
test("EFB transport routes one confirmed generator test and recovery through the current owner",async t=>{
    for(const generator of [1,2]) {
        const {e,driver}=await poweredBrowserGeneratorTest(t);
        const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
        const identity=await client.inspectDriver();
        const prepared=await client.prepareGeneratorTest(generator,identity);
        assert.equal(prepared.confirm,false);
        await assert.rejects(client.executeGeneratorTest(prepared,identity),/invalid_generator_execution_authorization/);
        prepared.confirm=true;
        assert.equal(await client.executeGeneratorTest(prepared,identity),"test_demand_saved");
        const packet=e.requests.find(item=>item.operation==="generator_execute"),writes=e.a.writes.length;
        assert.equal(e.a.sendRaw(packet).status,"generator_execute_refused");
        assert.equal(e.a.writes.length,writes);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen"+generator)],1);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen"+(3-generator))],0);
        const recovery=await client.prepareGeneratorTest(generator,identity,prepared.testId);
        assert.equal(recovery.action,"recover");recovery.confirm=true;
        assert.equal(await client.executeGeneratorTest(recovery,identity),"test_demand_cleared");
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen"+generator)],0);
        assert.match(driver.owner.state.log[0],/:RECOVERED$/);
    }
});
test("EFB checks the native test clock without writing or accepting a failed clock",async t=>{
    const options={now:100000},{e,driver}=await poweredBrowserGeneratorTest(t,options);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),files=e.f.files(),writes=e.a.writes.length;
    assert.equal((await client.checkGeneratorClock(identity)).status,"generator_clock_ready");
    options.clockFail=true;
    await assert.rejects(client.checkGeneratorClock(identity),/generator_clock_unavailable/);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
    assert.equal(driver.owner.phase,"ready");
});
test("EFB generator execution waits for a busy owner only within the confirmation deadline",async t=>{
    const {e,driver}=await poweredBrowserGeneratorTest(t);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),request=await client.prepareGeneratorTest(1,identity);
    request.confirm=true;driver.owner.pending=true;
    const release=setTimeout(()=>{driver.owner.pending=false;},50);
    try {
        assert.equal(await client.executeGeneratorTest(request,identity),"test_demand_saved");
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],1);
        assert.equal(e.requests.filter(packet=>packet.operation==="generator_execute").length,1);
    } finally {clearTimeout(release);driver.owner.pending=false;}
});
test("EFB generator execution expires while waiting for a busy owner",async t=>{
    const options={now:100000,rpcTimeoutMs:100},{e,driver}=await poweredBrowserGeneratorTest(t,options);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),request=await client.prepareGeneratorTest(1,identity);
    const files=e.f.files(),writes=e.a.writes.length;
    request.confirm=true;driver.owner.pending=true;
    const expiry=setTimeout(()=>{options.now+=2001;driver.owner.pending=false;},30);
    try {
        await assert.rejects(client.executeGeneratorTest(request,identity),/generator_execution_unknown_no_retry/);
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.a.writes.length,writes);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    } finally {clearTimeout(expiry);driver.owner.pending=false;}
});
test("EFB execution refuses paused or mismatched confirmation without changing records",async t=>{
    for(const condition of ["pause","testId","action"]) {
        const options={rpcTimeoutMs:30},{e,driver}=await poweredBrowserGeneratorTest(t,options);
        const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
        const identity=await client.inspectDriver(),request=await client.prepareGeneratorTest(1,identity);
        request.confirm=true;
        if(condition==="pause")e.a.avars.set("MOTION SIMULATION",0);
        if(condition==="testId")request.testId="b".repeat(32);
        if(condition==="action")request.action="recover";
        const files=e.f.files(),writes=e.a.writes.length;
        await assert.rejects(client.executeGeneratorTest(request,identity),
            condition==="pause"?/generator_execute_refused/:/generator_execution_unknown_no_retry/);
        if(condition!=="pause")
            assert.ok(e.diagnostics.some(entry=>entry.some(value=>
                String(value).includes("generator_execution_authorization_unmatched"))));
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.a.writes.length,writes);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    }
});
test("EFB execution rejects a confirmation delayed before native or Driver delivery",async t=>{
    for(const boundary of ["native","driver"]) {
        const options={now:100000,rpcTimeoutMs:30},{e,driver}=await poweredBrowserGeneratorTest(t,options);
        const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
        const identity=await client.inspectDriver(),request=await client.prepareGeneratorTest(1,identity);
        request.confirm=true;
        const files=e.f.files(),writes=e.a.writes.length;
        if(boundary==="native")options.beforeRequest=packet=>{
            if(packet.operation==="generator_execute")options.now+=2001;
        };
        else options.beforeReply=receipt=>{
            if(receipt.operation==="generator_execute")options.now+=2001;
        };
        await assert.rejects(client.executeGeneratorTest(request,identity),
            boundary==="native"?/generator_execute_refused/:/generator_execution_unknown_no_retry/);
        if(boundary==="driver")
            assert.ok(e.diagnostics.some(entry=>entry.some(value=>
                String(value).includes("generator_execution_confirmation_stale"))));
        assert.deepEqual(e.f.files(),files);
        assert.equal(e.a.writes.length,writes);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],0);
    }
});
test("a lost EFB execution answer remains unknown without undoing a saved demand or retrying",async t=>{
    const options={rpcTimeoutMs:30},{e,driver}=await poweredBrowserGeneratorTest(t,options);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),request=await client.prepareGeneratorTest(1,identity);
    request.confirm=true;options.dropExecutionAnswer=true;
    await assert.rejects(client.executeGeneratorTest(request,identity),/generator_execution_unknown_no_retry/);
    assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen1")],1);
    assert.match(driver.owner.state.log[0],/:ACTIVE$/);
    assert.equal(e.requests.filter(packet=>packet.operation==="generator_execute").length,1);
});

test("EFB inspects the active maintenance Driver without mutating its state",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:50});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const before=JSON.stringify(driver.owner.state),sequence=driver.owner.sequence;
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const result=await client.inspectDriver();
    assert.equal(result.title,meta.titles[0]);
    assert.equal(result.variant,"classic");
    assert.equal(result.incarnation,driver.owner.incarnation);
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(driver.owner.sequence,sequence);
    assert.equal(e.requests.filter(request=>request.operation==="driver_probe").length,1);
    assert.equal(e.requests.filter(request=>request.operation==="driver_probe_answer").length,1);
});
test("EFB checkpoint inspection requires the inspected current owner",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["saved"]};
    initial.values.splice(0,4,20,21,70,60);await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver();
    const record=await client.readCheckpoint(identity);
    assert.equal(record.savedOwner,identity.incarnation);
    assert.deepEqual(Array.from(record.state.log),["saved"]);
    await assert.rejects(client.readCheckpoint({...identity,incarnation:"replaced"}),/invalid_checkpoint_read_receipt/);
    await assert.rejects(client.readCheckpoint({...identity,epoch:identity.epoch+1}),/invalid_checkpoint_read_identity/);
    assert.equal(driver.owner.phase,"ready");
});
test("EFB checkpoint inspection retries only explicit read-only busy responses",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["saved"]};
    initial.values.splice(0,4,20,21,70,60);await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),rpc=client.rpc.bind(client);
    const files=e.f.files(),writes=e.a.writes.length;
    let attempts=0;
    client.rpc=async (op,body)=>++attempts===1?{status:"checkpoint_read_busy"}:rpc(op,body);
    assert.equal((await client.readCheckpoint(identity)).savedOwner,identity.incarnation);
    assert.equal(attempts,2);
    attempts=0;client.rpc=async ()=>{++attempts;return {status:"checkpoint_read_busy"};};
    await assert.rejects(client.readCheckpoint(identity),/checkpoint_read_busy/);
    assert.equal(attempts,3);
    attempts=0;client.rpc=async ()=>{++attempts;throw Error("checkpoint_read_unavailable");};
    await assert.rejects(client.readCheckpoint(identity),/checkpoint_read_unavailable/);
    assert.equal(attempts,1);
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
});
test("EFB checkpoint inspection waits for a real in-progress owner commit",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["saved"]};
    initial.values.splice(0,4,20,21,70,60);await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver();
    await driver.rpc("publish",{sequence:1,outputs:[]});
    const read=client.readCheckpoint(identity);
    await new Promise(resolve=>setTimeout(resolve,10));
    await driver.rpc("commit",{sequence:1,state:initial,checkpoint:false,clearApplied:false});
    const record=await read;
    assert.equal(record.savedOwner,identity.incarnation);
    assert.ok(e.requests.filter(request=>request.operation==="checkpoint_read").length>=2);
});
test("EFB Driver inspection refuses an unavailable owner without writing a record",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:50});await e.tick();
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    await assert.rejects(client.inspectDriver(),/owner_unavailable/);
    assert.equal(e.requests.some(request=>request.operation==="driver_probe"),false);
});
test("lost Driver inspection reply is reported as unknown without retry or state mutation",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:30});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const before=JSON.stringify(driver.owner.state),sequence=driver.owner.sequence;
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    e.f.options.dropProbeAnswer=true;
    const pending=client.inspectDriver();
    await assert.rejects(client.inspectDriver(),/driver_inspection_pending/);
    await assert.rejects(pending,/driver_inspection_unknown_no_retry/);
    assert.equal(e.requests.filter(request=>request.operation==="driver_probe").length,1);
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(driver.owner.sequence,sequence);
    assert.equal(driver.owner.phase,"ready");
});
test("a failed read-only probe broadcast does not fence the maintenance owner",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:50});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    e.f.options.failProbeBroadcast=true;
    await client.inspectDriver();
    await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
});
test("Driver inspection ignores uncorrelated or stale answers and refuses stale owner tokens",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:30});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    e.f.options.dropProbeAnswer=true;
    const pending=client.inspectDriver();await e.flush();
    const probe=e.requests.find(request=>request.operation==="driver_probe");
    assert.ok(probe);
    const base={version:1,operation:"driver_probe_answer",status:"driver_probe_answered",
        title:probe.title,epoch:probe.epoch,incarnation:driver.token,
        probeId:probe.id,probeClient:client.token,probeVariant:"classic"};
    e.broadcast({...base,probeId:"different"});
    e.broadcast({...base,epoch:probe.epoch+1});
    e.broadcast({...base,title:meta.titles[1]});
    await assert.rejects(pending,/driver_inspection_unknown_no_retry/);
    const stale=e.a.sendRaw({version:1,id:"stale-answer",title:probe.title,incarnation:"wrong-owner",
        epoch:probe.epoch,operation:"driver_probe_answer",
        body:{probeId:probe.id,probeClient:client.token,variant:"classic"}});
    assert.equal(stale.status,"stale_owner");
    assert.equal(driver.owner.phase,"ready");
});
test("EFB prepares a generator test through the current Driver without applying it",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:50});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),before=JSON.stringify(driver.owner.state);
    for(const generator of [1,2]) {
        const request=await client.prepareGeneratorTest(generator,identity);
        assert.equal(request.title,driver.owner.title);
        assert.equal(request.incarnation,driver.owner.incarnation);
        assert.equal(request.generator,generator);
        assert.equal(request.action,"apply");
        assert.equal(request.confirm,false);
        assert.match(request.testId,/^[a-f0-9]{32}$/);
        assert.notEqual(request.testId,"0".repeat(32));
    }
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(driver.owner.sequence,0);
    assert.equal(e.a.vars.get("Lovis_Fail_Gen1").value,0);
    assert.equal(e.a.vars.get("Lovis_Fail_Gen2").value,0);
});
test("read-only generator preparation succeeds while an owner frame is pending",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:30});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),before=JSON.stringify(driver.owner.state);
    driver.owner.pending=true;
    try {
        assert.throws(()=>driver.prepareGeneratorIsolationTest(1),/generator_test_owner_not_idle/);
        const request=await client.prepareGeneratorTest(1,identity);
        assert.equal(request.confirm,false);
        assert.equal(request.generator,1);
        assert.equal(driver.owner.pending,true);
        assert.equal(JSON.stringify(driver.owner.state),before);
        assert.equal(driver.owner.sequence,0);
    } finally {driver.owner.pending=false;}
});
test("EFB preparation rejects a replaced Driver identity without writing faults",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:30});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver();
    await assert.rejects(client.prepareGeneratorTest(1,{...identity,incarnation:"old-owner"}),/generator_prepare_refused/);
    assert.equal(driver.owner.sequence,0);
    assert.equal(e.a.vars.get("Lovis_Fail_Gen1").value,0);
});
test("lost generator preparation response remains read-only and is never retried",async t=>{
    const e=browserSetup(t,{rpcTimeoutMs:30});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const identity=await client.inspectDriver(),before=JSON.stringify(driver.owner.state);
    e.f.options.dropPreparationAnswer=true;
    const pending=client.prepareGeneratorTest(1,identity);
    await assert.rejects(client.prepareGeneratorTest(2,identity),/generator_preparation_pending/);
    await assert.rejects(pending,/generator_preparation_unknown_no_retry/);
    assert.equal(e.requests.filter(request=>request.operation==="generator_prepare").length,1);
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(driver.owner.sequence,0);
    assert.equal(driver.owner.phase,"ready");
});
test("native preparation relay rejects malformed and stale requests without side effects",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    const before=JSON.stringify(driver.owner.state),writes=e.a.writes.length;
    const request={version:1,id:"invalid-preparation",title:driver.owner.title,incarnation:"client",
        epoch:driver.epoch,operation:"generator_prepare",body:{generator:3,ownerIncarnation:driver.token}};
    assert.equal(e.a.sendRaw(request).status,"generator_prepare_refused");
    assert.equal(e.a.sendRaw({...request,epoch:driver.epoch+1,body:{generator:1,ownerIncarnation:driver.token}}).status,
        "generator_prepare_refused");
    assert.equal(e.a.sendRaw({...request,body:{generator:1,ownerIncarnation:"old-owner"}}).status,
        "generator_prepare_refused");
    const execution={...request,incarnation:driver.token,operation:"generator_execute",
        body:{generator:1,testId:"a".repeat(32),confirm:true}};
    e.native.set("MOTION SIMULATION",0);
    assert.equal(e.a.sendRaw(execution).status,"invalid_or_stale_commit");
    e.native.set("MOTION SIMULATION",1);
    assert.equal(e.a.sendRaw(execution).status,"invalid_or_stale_commit");
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(e.a.writes.length,writes);
    assert.equal(driver.owner.phase,"ready");
});

test("loading gaps and delayed replies retain bounded elapsed time; unknown replies still fence",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["saved before loading"]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    await e.tick(2.952);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.sequence,1);
    assert.equal(driver.owner.elapsed,0);
    assert.equal(driver.scheduler.clock,0);
    assert.deepEqual(Array.from(driver.owner.state.values),initial.values);
    e.a.reset();await e.flush();await e.tick(8);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    await e.tick(2.952);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.sequence,1);
    assert.equal(driver.owner.elapsed,0);
    assert.deepEqual(Array.from(driver.owner.state.values),initial.values);
    await assert.rejects(driver.owner.frame(0),/invalid_gauge_delta/);
    await e.tick(2.396);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.ok(Math.abs(driver.queue-0.396)<1e-12);
    await e.tick(0.2);
    assert.equal(driver.queue,0);
    assert.ok(Math.abs(driver.scheduler.clock-2.596)<1e-12);
    assert.ok(e.requests.filter(request=>request.operation==="begin").length>=4);
    options.holdPublishReply=true;
    await e.tick(0.2);
    assert.equal(driver.owner.pending,true);
    await e.tick(5.962);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.ok(Math.abs(driver.queue-5.962)<1e-12);
    options.holdPublishReply=false;
    options.onReply(e.a,options.pendingPublishReceipt);
    await e.flush();
    assert.equal(driver.owner.pending,false);
    for(let i=0;i<4;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.queue,0);
    assert.ok(Math.abs(driver.scheduler.clock-9.558)<1e-12);
    options.dropCommitReply=true;
    await e.tick(0.2);
    assert.equal(driver.owner.pending,true);
    await e.tick(2.1);
    assert.equal(driver.owner.pending,true);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,1);
    driver.owner.fence(new Error("owner_fenced_or_stopped"));
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,1);
    const count=e.requests.length;
    await e.tick();
    assert.equal(e.requests.length,count);
});
test("cockpit valves restore from the selected title only on a safe cold load",async t=>{
    for(const variant of ["Classic","Retrofit"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        const title=meta.mappings.find(entry=>entry.variant===variant).title;
        e.title(title);
        e.a.vars.set("DC3_manifold_gauge_select",{id:3000001,value:0});
        e.a.vars.set("APhydroValve",{id:3000002,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(title),
            JSON.stringify({version:1,manifold:3,autopilot:1}));
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(title+" other"),
            JSON.stringify({version:1,manifold:1,autopilot:0}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.a.vars.get("DC3_manifold_gauge_select").value,3);
        assert.equal(e.a.vars.get("APhydroValve").value,variant==="Classic"?1:0);
        const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
        assert.equal(saved.manifold,3);
        assert.equal(saved.autopilot,variant==="Classic"?1:undefined);
    }
});
test("maintained local controls are scoped without replaying legacy safety-device settings",async t=>{
    const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
    for(const [name,id] of [["CarbHeatLock",3000020],["Duckworks_Pilot_sliding_window",3000021],
        ["SWITCH_security",3000022],["DUCKWORKS_WHIPER1_SWITCH_POS",3000023],
        ["Duckworks_Switch_Landing_Gear_Horn",3000024],["Duckworks_Switch_COM_1_Control",3000025],
        ["Duckworks_Switch_COM_1_2_EXT_ROTARY",3000026],["XMLVAR_YokeHidden1",3000027],
        ["XMLVAR_YokeHidden2",3000028]])
        e.a.vars.set(name,{id,value:0});
    e.a.vars.get("XMLVAR_YokeHidden2").value=1;
    e.stores.set("LOVIS_DC3_CARB_LOCK","0");
    e.stores.set("LOVIS_DC3_GUST_LOCK","1");
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
        JSON.stringify({version:1,carbLock:1,pilotWindow:47.5,pilotWiper:0.3,
            gearHorn:1,comReceive1:2,comTransmit:1,pilotYokeHidden:1,copilotYokeHidden:0}));
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("CarbHeatLock").value,1);
    assert.equal(e.a.vars.get("Duckworks_Pilot_sliding_window").value,47.5);
    assert.equal(e.a.vars.get("DUCKWORKS_WHIPER1_SWITCH_POS").value,0.3);
    assert.equal(e.a.vars.get("Duckworks_Switch_Landing_Gear_Horn").value,1);
    assert.equal(e.a.vars.get("Duckworks_Switch_COM_1_Control").value,2);
    assert.equal(e.a.vars.get("Duckworks_Switch_COM_1_2_EXT_ROTARY").value,1);
    assert.equal(e.a.vars.get("XMLVAR_YokeHidden1").value,1);
    assert.equal(e.a.vars.get("XMLVAR_YokeHidden2").value,0);
    assert.equal(e.a.vars.get("SWITCH_security").value,0);
    assert.equal(e.stores.get("LOVIS_DC3_CARB_LOCK"),"0");
    const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
    assert.equal(saved.carbLock,1);
    assert.equal(saved.pilotWindow,47.5);
    assert.equal(saved.pilotYokeHidden,1);
    assert.equal(saved.copilotYokeHidden,0);
});
test("heater controls restore on both aircraft while oxygen remains C-47-only",async t=>{
    for(const airframe of ["C-47","DC-3"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        const title=maintenanceMetadata.mappings.find(entry=>entry.airframe===airframe).title;
        e.title(title);
        for(const [name,id] of [["Lovis_Pitot_Heat_Aft",3000040],["Lovis_CabinHeat_Spill",3000041],
            ["Lovis_Oxy1_Valve",3000042],["Lovis_Oxy2_AutoMix",3000043],["Lovis_Oxy1_Emergency",3000044]])
            e.a.vars.set(name,{id,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(title),JSON.stringify(
            {version:1,aftPitotHeat:1,heatSpill:1,oxygenValve1:1,oxygenMix2:1,oxygenEmergency1:1}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.a.vars.get("Lovis_Pitot_Heat_Aft").value,1);
        assert.equal(e.a.vars.get("Lovis_CabinHeat_Spill").value,1);
        for(const name of ["Lovis_Oxy1_Valve","Lovis_Oxy2_AutoMix","Lovis_Oxy1_Emergency"])
            assert.equal(e.a.vars.get(name).value,airframe==="C-47"?1:0);
    }
});
test("cowl valves and actual openings restore independently without replaying power levers",async t=>{
    for(const variant of ["Classic","Retrofit"])
    for(const [targets,openings,commands] of [
        [[0,0],[37.5,62.5],[6144,10240]],
        [[-200,16758.45332],[37.5,62.5],[6144,10240]],
        [[-200,16758.45332],[0,100],[0,16383]]
    ]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        const title=meta.mappings.find(entry=>entry.variant===variant).title;
        e.title(title);
        for(const [index,name] of ["DC3_lever_cowl_flaps0","DC3_lever_cowl_flaps1",
            "Duckworks_Cowl_Position_1","Duckworks_Cowl_Position_2"].entries())
            e.a.vars.set(name,{id:3000100+index,value:index<2?0:targets[index-2]});
        for(const engine of [1,2]) {
            e.native.set("RECIP ENG COWL FLAP POSITION:"+engine,0);
            e.a.avars.set("RECIP ENG COWL FLAP POSITION:"+engine,0);
        }
        e.a.vars.set("DUCKWORKS_THROTTLE1_SET",{id:3000110,value:0.15});
        e.a.vars.set("DUCKWORKS_MIXTURE1_SET",{id:3000111,value:0.45});
        e.native.set("GENERAL ENG PROPELLER LEVER POSITION:1",73);
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(title),JSON.stringify(
            {version:1,cowlValve1:1,cowlValve2:2,cowlOpening1:openings[0],cowlOpening2:openings[1]}));
        options.onKeyEvent=(id,value)=>{
            const engine=id===65536+626?1:id===65536+627?2:0;
            if(!engine)return;
            e.native.set("RECIP ENG COWL FLAP POSITION:"+engine,value*100/16384);
            e.a.avars.set("RECIP ENG COWL FLAP POSITION:"+engine,value*100/16384);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i) {
            await e.tick(0.2);
            if(e.a.vars.get("Lovis_Cockpit_Restore_Complete")?.value===1)break;
        }
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.a.vars.get("Lovis_Cockpit_Restore_Complete").value,1);
        assert.equal(e.a.vars.get("DC3_lever_cowl_flaps0").value,1);
        assert.equal(e.a.vars.get("DC3_lever_cowl_flaps1").value,2);
        for(const engine of [1,2]) {
            assert.equal(e.native.get("RECIP ENG COWL FLAP POSITION:"+engine),commands[engine-1]*100/16384);
            assert.equal(e.a.vars.get("Duckworks_Cowl_Position_"+engine).value,commands[engine-1]);
        }
        assert.equal(e.a.vars.get("DUCKWORKS_THROTTLE1_SET").value,0.15);
        assert.equal(e.a.vars.get("DUCKWORKS_MIXTURE1_SET").value,0.45);
        assert.equal(e.native.get("GENERAL ENG PROPELLER LEVER POSITION:1"),73);
        assert.equal(e.a.keyEvents.filter(event=>[65536+626,65536+627].includes(event.id)).length,
            openings.filter(value=>value!==0).length);
        driver.saveCockpitValves();
        const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
        assert.equal(saved.cowlValve1,1);
        assert.ok(Math.abs(saved.cowlOpening2-openings[1])<0.01);
    }
});
test("hydraulic valves, crew heat and fitted blower switches restore without movement commands",async t=>{
    for(const airframe of ["C-47","DC-3"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        const title=maintenanceMetadata.mappings.find(entry=>entry.airframe===airframe&&entry.variant==="Classic").title;
        e.title(title);
        const settings=[
            ["hydraulicShutoff","HydShutOffValve",1],
            ["flapValve","FlapSelector",1],
            ["pumpSelector","HydPumpSelectorHandle",1],
            ["heatEnabled","Lovis_CabinHeat_Enabled",1],
            ["heatMix","Lovis_CabinHeat_Mix_Pct",40],
            ["blower1","C47_supercharger_eng1",1],
            ["blower2","C47_supercharger_eng2",0],
            ["aircraftRestraints","SWITCH_security",1],
            ["pilotQuarterWindow","DC3_Pilot_window",1]
        ];
        for(const [index,[,name]] of settings.entries())e.a.vars.set(name,{id:3000120+index,value:0});
        e.a.vars.set("FlapHandle",{id:3000130,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(title),
            JSON.stringify({version:1,...Object.fromEntries(settings.map(([key,,value])=>[key,value]))}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        for(const [key,name,value] of settings)
            assert.equal(e.a.vars.get(name).value,
                ["blower1","blower2"].includes(key)&&airframe!=="C-47"?0:value,name);
        assert.equal(e.a.vars.get("FlapHandle").value,1,"Restoring the isolation valve must neutralize, not replay, the movement handle");
        assert.equal(e.a.keyEvents.some(event=>[65536+61,65536+62].includes(event.id)),false);
    }
});
test("parking brake knob restores saved position after parked control restoration",async t=>{
    for(const [initialBrake,savedBrake,restraints] of [[1,0,0],[1,0,1],[0,1,1],[1,null,0]]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:initialBrake});
        e.a.vars.set("SWITCH_security",{id:3000191,value:restraints});
        const saved={version:1,aircraftRestraints:restraints};
        if(savedBrake!==null)saved.parkingBrake=savedBrake;
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),JSON.stringify(saved));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(driver.controlReady,true);
        assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,savedBrake===null?initialBrake:savedBrake);
        assert.equal(e.a.vars.get("SWITCH_security").value,restraints);
        const writes=e.requests.filter(request=>request.operation==="publish").flatMap(request=>request.body.outputs)
            .filter(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET");
        assert.equal(writes.length,savedBrake===null?0:1);
        if(writes.length)assert.equal(writes[0].previous,initialBrake);
        driver.saveCockpitValves();
        assert.equal(JSON.parse(e.stores.get(driver.cockpitKey())).parkingBrake,
            savedBrake===null?initialBrake:savedBrake);
    }
});

test("restoring removed chocks retains their hold until cockpit restoration finishes",async t=>{
    const options={fuelSelectorRestoreEnabled:false};
    const e=browserSetup(t,options);
    e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:0});
    e.a.vars.set("SWITCH_security",{id:3000191,value:1});
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
        JSON.stringify({version:1,aircraftRestraints:0,parkingBrake:1,tailwheelLock:1}));
    options.beforeReply=receipt=>{
        if(receipt.operation==="publish") {
            e.native.set("BRAKE PARKING INDICATOR",
                e.a.vars.get("SWITCH_security").value||e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value?1:0);
            const request=e.requests[e.requests.length-1];
            if(request.body.outputs.some(output=>output.name==="K:TOGGLE_TAILWHEEL_LOCK"))
                e.native.set("TAILWHEEL LOCK ON:1",1);
        }
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<35;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.controlReady,true);
    assert.equal(e.a.vars.get("SWITCH_security").value,0);
    assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,1);
});

test("parking brake restore respects pilot changes and unsafe conditions",async t=>{
    for(const mode of ["pilot","unsafe"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:1});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,parkingBrake:0}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35&&!driver.controlReady;++i)await e.tick(0.2);
        assert.equal(driver.controlReady,true);
        assert.equal(driver.deferredParkingBrake,0);
        if(mode==="pilot")e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value=0;
        else e.native.set("GPS GROUND SPEED",3);
        for(let i=0;i<5;++i)await e.tick(0.2);
        const writes=e.requests.filter(request=>request.operation==="publish").flatMap(request=>request.body.outputs)
            .filter(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET");
        assert.equal(writes.length,0,mode);
        assert.ok(e.diagnostics.some(args=>String(args[0]).includes("skipped parking brake restore")));
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    }
});

test("deferred chock removal waits for accounting and yields to pilot or unsafe conditions",async t=>{
    for(const mode of ["waiting","ready","pilot","unsafe"]) {
        const e=browserSetup(t,{parkedLeakEnabled:true});await e.tick();
        const driver=e.driver();driver.controlReady=true;driver.deferredChocks=0;
        driver.cockpitInitial={aircraftRestraints:1};driver.parkedLast=mode==="waiting"?null:1;
        const writes=[];
        const owner={outputs:writes,get(name) {
            if(name==="L:SWITCH_security")return mode==="pilot"?0:1;
            if(name==="GPS GROUND SPEED")return mode==="unsafe"?3:0;
            return ["MOTION SIMULATION","SIM ON GROUND","BRAKE PARKING INDICATOR"].includes(name)?1:0;
        },set(name,unit,value){writes.push({name,unit,value});}};
        driver.controls(owner,0.2);
        const removals=writes.filter(output=>output.name==="L:SWITCH_security");
        assert.equal(removals.length,mode==="ready"?1:0,mode+" "+JSON.stringify(e.diagnostics));
        assert.equal(driver.deferredChocks,mode==="waiting"?0:null,mode);
        if(removals.length)assert.equal(removals[0].previous,1);
    }
});

test("parking brake release waits for first parked accounting and preserves saved setting",async t=>{
    const options={parkedLeakEnabled:true,now:Date.parse("2026-12-01T10:00:00Z"),
        fuelSelectorRestoreEnabled:false};
    const e=browserSetup(t,options);
    e.gauge.updateGustLocks=()=>{};
    e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:1});
    const key="LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]);
    e.stores.set(key,JSON.stringify({version:1,parkingBrake:0}));
    for(const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"]) {
        e.a.avars.set("FUEL TANK "+name+" QUANTITY",100);
        e.native.set("FUEL TANK "+name+" CAPACITY",100);
    }
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?75:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values[0]=29;initial.values[1]=29;
    await driver.start("create",initial);
    for(let i=0;i<35;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.deferredParkingBrake,0);
    assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,1);
    assert.equal(JSON.parse(e.stores.get(key)).parkingBrake,0);
    e.gauge.gustLocks={Oil_Pans:{installed:1}};
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,0);
    const accounting=e.requests.findIndex(request=>request.operation==="parked_commit");
    const release=e.requests.findIndex(request=>request.operation==="publish"&&
        request.body.outputs.some(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET"));
    assert.ok(accounting>=0&&release>accounting);
});

test("native parking brake restore checks GPS speed after browser preflight",async t=>{
    for(const mode of ["knob","speed","ground-only"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:1});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,parkingBrake:0}));
        options.beforeRequest=request=>{
            if(request.operation!=="publish"||
                !request.body.outputs.some(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET"))return;
            if(mode==="knob")e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value=0;
            else e.a.avars.set(mode==="speed"?"GPS GROUND SPEED":"GROUND VELOCITY",3);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,mode==="ground-only"?"ready":"fenced",mode);
        assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,mode==="speed"?1:0);
        const attempts=e.requests.filter(request=>request.operation==="publish"&&
            request.body.outputs.some(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET"));
        assert.equal(attempts.length,1,"unsafe restore must not be retried");
    }
});

test("maintained native controls restore their effects and physical switch positions",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    const saved={version:1,masterIgnition:1,magneto1:2,magneto2:1,boostPump1:1,boostPump2:1,
        carbLock:1,carbHeat1:25,carbHeat2:76,fireCover:1,extinguisherSelector:1,
        comPowerVolume1:0.4,comPowerVolume2:60,navVolume1:20,navVolume2:30,adfPowerVolume:50,
        adfMode:1,transponderMode:4,attitudeCage:1,
        windshieldDeice:1,bootValve:1,tailwheelLock:1,markerSensitivity:1,
        navAudioPosition1:2,navAudio1:1,navAudioPosition2:0,navAudio2:1,
        adfAudioPosition:2,adfAudio:1,dmeAudioPosition:0,dmeAudio:1,markerAudioPosition:2,markerAudio:1,
        cabinLight2:1,cabinLight3:1,cabinLight4:2,cabinLight5:1,cabinLight6:1,cabinLight7:1,
        lightDimmer3:33.4,lightDimmer5:62.6,lightDimmer21:44.4,lightDimmer22:55.5,compassLight:100};
    const locals=["Duckworks_Master_Ignition","Duckworks_Switch_Magneto_1","Duckworks_Switch_Magneto_2",
        "Duckworks_Switch_NAV_1Sound","Duckworks_Switch_NAV_2Sound","Duckworks_Switch_Audio_ADF_Sound",
        "Duckworks_Switch_Audio_DME_Sound","Duckworks_Switch_Audio_MARKER_Sound",
        ...[2,3,4,5,6,7].map(index=>"LIGHTING_CABIN_"+index),
        "CarbHeatLock","DUCKWORKS_CARB_HEAT_HOLD1","DUCKWORKS_CARB_HEAT_HOLD2",
        "Fire_door","ExtinguisherSelector","XMLVAR_ADF_Mode"];
    for(const [index,name] of locals.entries())e.a.vars.set(name,{id:3000140+index,value:0});
    const setNative=(name,value)=>{e.native.set(name,value);e.a.avars.set(name,value);};
    const events=new Map([
        [1516,"GENERAL ENG FUEL PUMP SWITCH:1"],[1517,"GENERAL ENG FUEL PUMP SWITCH:2"],
        [1687,"WINDSHIELD DEICE SWITCH"],[801,"STRUCTURAL DEICE SWITCH"],[1005,"TAILWHEEL LOCK ON:1"],
        [1415,"MARKER BEACON SENSITIVITY HIGH"],[301,"NAV SOUND:1"],[302,"NAV SOUND:2"],
        [305,"ADF SOUND:1"],[303,"DME SOUND:1"],[942,"MARKER SOUND"],
        [1371,"LIGHT POTENTIOMETER:3"],[1373,"LIGHT POTENTIOMETER:5"],
        [1374,"LIGHT POTENTIOMETER:6"],[1503,"LIGHT POTENTIOMETER:21"],[1504,"LIGHT POTENTIOMETER:22"],
        [1442,"COM VOLUME:1"],[1445,"COM VOLUME:2"],[1790,"NAV VOLUME:1"],[1791,"NAV VOLUME:2"],
        [1545,"ADF VOLUME:1"]
    ]);
    options.onKeyEvent=(id,value)=>{
        const key=id-65536;
        if(events.has(key))setNative(events.get(key),value);
        if(key===1476||key===1477)setNative("GENERAL ENG ANTI ICE POSITION:"+(key===1476?1:2),value*100/16384);
        if(key===864||key===865) {
            const engine=key===864?1:2;
            setNative("RECIP ENG LEFT MAGNETO:"+engine,value>>1);
            setNative("RECIP ENG RIGHT MAGNETO:"+engine,value&1);
            e.a.vars.get("Duckworks_Switch_Magneto_"+engine).value=[0,2,1,3].indexOf(value);
        }
    };
    options.onBVarCall=(name,value)=>{e.a.vars.get(name.replace(/_SET$/,"")).value=value;};
    options.onCalculatorCode=code=>{
        assert.equal(code,"1 (>K:ATTITUDE_CAGE_BUTTON)");setNative("ATTITUDE CAGE",1);return 1;
    };
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),JSON.stringify(saved));
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<30;++i) {
        await e.tick(0.2);
        setNative("MASTER IGNITION SWITCH",e.a.vars.get("Duckworks_Master_Ignition").value);
    }
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.controlReady,true);
    assert.equal(e.a.vars.get("Duckworks_Switch_Magneto_1").value,1);
    assert.equal(e.a.vars.get("Duckworks_Switch_Magneto_2").value,2);
    assert.equal(e.a.vars.get("Duckworks_Switch_Audio_ADF_Sound").value,2);
    assert.equal(e.a.vars.get("LIGHTING_CABIN_4").value,2);
    assert.equal(e.native.get("LIGHT POTENTIOMETER:5"),63);
    assert.ok(Math.abs(e.native.get("GENERAL ENG ANTI ICE POSITION:2")-76)<0.01);
    assert.equal(e.a.vars.get("DUCKWORKS_CARB_HEAT_HOLD2").value,e.native.get("GENERAL ENG ANTI ICE POSITION:2"));
    assert.equal(e.a.vars.get("ExtinguisherPULL").value,0);
    assert.equal(e.native.get("NAV SOUND:1"),1);
    assert.equal(e.native.get("COM VOLUME:2"),60);
    assert.equal(e.native.get("COM VOLUME:1"),1,"Quantization must not turn a powered radio off");
    assert.equal(e.a.avars.get("TRANSPONDER STATE:1"),4);
    assert.equal(e.native.get("ATTITUDE CAGE"),1);
    assert.equal(e.native.get("TAILWHEEL LOCK ON:1"),1);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+801).length,1);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+1005).length,1);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+1432),true);
    driver.saveCockpitValves();
    const result=JSON.parse(e.stores.get(driver.cockpitKey()));
    assert.equal(result.magneto1,2);
    assert.equal(result.magneto2,1);
    assert.equal(result.cabinLight4,2);
    assert.equal(result.lightDimmer5,63);
    assert.equal(result.transponderMode,4);
});
test("fire panel persistence restores both covers and latched states without replaying discharge",async t=>{
    for(const [used,cover] of [[0,1],[1,1],[1,0]]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        const saved={version:1,fireCover:cover,fireCutoffCover:1,extinguisherSelector:0,
            extinguisherPull:1,emergencyFuelCutoff:1,emergencyOilCutoff:1,oilCutoff1:0,oilCutoff2:1};
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),JSON.stringify(saved));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        const bottle=meta.fields.indexOf("L:Lovis_CO2_Bottle_Used");
        initial.values[bottle]=used;
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(driver.controlReady,true);
        for(const [name,value] of Object.entries({Fire_door:cover,fuel_oil_cutoffs:1,ExtinguisherSelector:0,
            ExtinguisherPULL:used&&cover,FuelCut_emerg:1,OilCut_emerg:1,Left_engine_oilcut:0,right_engine_oilcut:1}))
            assert.equal(e.a.vars.get(name).value,value,name);
        assert.equal(driver.owner.state.values[bottle],used);
        assert.ok(!driver.owner.state.log.some(entry=>entry.includes("CO2 DISCHARGED")));
        driver.saveCockpitValves();
        const result=JSON.parse(e.stores.get(driver.cockpitKey()));
        assert.equal(result.fireCutoffCover,1);
        assert.equal(result.extinguisherPull,used&&cover);
        assert.equal(result.emergencyFuelCutoff,1);
        assert.equal(result.emergencyOilCutoff,1);
        assert.equal(result.oilCutoff1,0);
        assert.equal(result.oilCutoff2,1);
    }
});

test("fire panel persistence preserves selector changes before and after cockpit initialization",async t=>{
    for(const mode of ["before-init","after-init"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,extinguisherSelector:mode==="before-init"?0:1}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        if(mode==="after-init") {
            for(let i=0;i<15&&e.a.vars.get("funcinit")?.value!==1;++i)await e.tick(0.2);
            assert.equal(e.a.vars.get("funcinit")?.value,1);
            assert.equal(e.a.vars.get("ExtinguisherSelector").value,1);
            assert.equal(driver.controlReady,false);
        }
        const selected=mode==="before-init"?1:0;
        e.a.vars.get("ExtinguisherSelector").value=selected;
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(driver.controlReady,true);
        assert.equal(e.a.vars.get("ExtinguisherSelector").value,selected);
    }
});

test("fire panel persistence restores fuel routing without reapplying cutoff to the selected engine",async t=>{
    const options={},e=browserSetup(t,options);
    setFuelPreference(e,"left",0);
    setFuelPreference(e,"right",2);
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
        JSON.stringify({version:1,fireCover:1,extinguisherSelector:1,emergencyFuelCutoff:1}));
    options.onKeyEvent=(id,value)=>{
        if(id===65536+987&&value===19)e.native.set("FUEL TANK SELECTOR:2",19);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.controlReady,true);
    assert.equal(e.a.vars.get("FuelCut_emerg").value,1);
    assert.equal(e.a.vars.get("ExtinguisherSelector").value,1);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
    assert.equal(e.a.vars.get("RightFuelSelector").value,2);
    assert.equal(e.native.get("FUEL TANK SELECTOR:2"),19);
    assert.ok(!e.requests.some(packet=>packet.operation==="publish"&&packet.body.outputs.some(output=>
        output.name==="K:FUEL_SELECTOR_2_OFF")));
});

test("fire panel persistence respects pilot changes and rejects an unsafe pulled-handle dispatch",async t=>{
    for(const mode of ["pilot-change","bottle-change"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,fireCover:1,fireCutoffCover:0,extinguisherPull:1}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        initial.values[meta.fields.indexOf("L:Lovis_CO2_Bottle_Used")]=1;
        await driver.start("create",initial);
        if(mode==="pilot-change")e.a.vars.get("fuel_oil_cutoffs").value=1;
        else options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(output=>
                output.name==="L:ExtinguisherPULL"&&output.value===1))
                e.a.vars.get("Lovis_CO2_Bottle_Used").value=0;
        };
        for(let i=0;i<30;++i)await e.tick(0.2);
        if(mode==="pilot-change") {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.a.vars.get("fuel_oil_cutoffs").value,1);
        } else {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(e.a.vars.get("ExtinguisherPULL").value,0);
        }
        assert.ok(!driver.owner.state.log.some(entry=>entry.includes("CO2 DISCHARGED")));
    }
});

test("cowl restoration rejects dispatch races and stops on unconfirmed native readback",async t=>{
    for(const mode of ["native-change","selector-change","cache-change","unconfirmed"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        for(const [index,name] of ["DC3_lever_cowl_flaps0","Duckworks_Cowl_Position_1"].entries())
            e.a.vars.set(name,{id:3000170+index,value:mode==="cache-change"&&index===1?16758.45332:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,cowlValve1:1,cowlOpening1:37.5}));
        options.beforeRequest=packet=>{
            if(packet.operation!=="publish"||!packet.body.outputs.some(o=>o.name==="K:COWLFLAP1_SET"))return;
            if(mode==="native-change")e.a.avars.set("RECIP ENG COWL FLAP POSITION:1",12);
            if(mode==="selector-change")e.a.vars.get("DC3_lever_cowl_flaps0").value=3;
            if(mode==="cache-change")e.a.vars.get("Duckworks_Cowl_Position_1").value=16759.45332;
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"fenced",mode);
        assert.equal(driver.owner.reason,mode==="unconfirmed"?"cockpit_restore_unconfirmed":"projection_unknown");
        assert.equal(e.a.keyEvents.filter(event=>event.id===65536+626).length,mode==="unconfirmed"?1:0);
        assert.equal(e.a.vars.get("Lovis_Cockpit_Restore_Complete").value,0);
        if(mode==="selector-change")assert.equal(e.a.vars.get("DC3_lever_cowl_flaps0").value,3);
        if(mode==="cache-change")assert.equal(e.a.vars.get("Duckworks_Cowl_Position_1").value,16759.45332);
    }
});
test("ADF, marker and transponder test positions are neither saved nor replayed",async t=>{
    for(const mode of ["active-test","saved-adf-test","saved-transponder-test"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        e.a.vars.set("XMLVAR_ADF_Mode",{id:3000180,value:mode==="active-test"?3:0});
        if(mode==="active-test") {
            e.a.avars.set("TRANSPONDER STATE:1",2);
            e.native.set("MARKER BEACON TEST MUTE",1);
        }
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),JSON.stringify({
            version:1,adfMode:mode==="saved-adf-test"?3:0,
            transponderMode:mode==="saved-transponder-test"?2:4,markerSensitivity:1}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        if(mode!=="active-test") {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"invalid_cockpit_valve_preferences");
        } else {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.a.vars.get("XMLVAR_ADF_Mode").value,3);
            assert.equal(e.a.avars.get("TRANSPONDER STATE:1"),2);
            assert.equal(e.a.keyEvents.some(event=>event.id===65536+1415),false);
            const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
            for(const key of ["adfMode","transponderMode","markerSensitivity"])
                assert.equal(Object.hasOwn(saved,key),false,key);
        }
    }
});
test("transponder restoration preserves native changes and stops on SDK write or readback failure",async t=>{
    for(const mode of ["native-change","failed-write","failed-readback"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,transponderMode:4}));
        if(mode==="failed-write")options.failWrite="TRANSPONDER STATE:1";
        if(mode==="failed-readback") {
            const ignoreWrite=(api,name)=>{
                if(name==="TRANSPONDER STATE:1")api.avars.set(name,0);
                else options.onAvarWrite=ignoreWrite;
            };
            options.onAvarWrite=ignoreWrite;
        }
        options.beforeRequest=packet=>{
            if(mode==="native-change"&&packet.operation==="publish"&&
                packet.body.outputs.some(output=>output.name==="A:TRANSPONDER STATE:1"))
                e.a.avars.set("TRANSPONDER STATE:1",3);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"fenced",mode);
        assert.equal(driver.owner.reason,"projection_unknown");
        assert.equal(e.a.avars.get("TRANSPONDER STATE:1")??0,mode==="native-change"?3:0);
    }
});
test("hot or airborne load never replays valves after subsequently parking",async t=>{
    for(const initialCondition of ["airborne","running"]) {
        const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
        e.a.vars.set("DC3_manifold_gauge_select",{id:3000001,value:2});
        e.a.vars.set("APhydroValve",{id:3000002,value:1});
        e.a.vars.set("XMLVAR_YokeHidden1",{id:3000003,value:0});
        e.a.vars.set("XMLVAR_YokeHidden2",{id:3000004,value:1});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,manifold:3,autopilot:0,pilotYokeHidden:1,copilotYokeHidden:0}));
        if(initialCondition==="airborne")e.native.set("SIM ON GROUND",0);
        else e.native.set("GENERAL ENG RPM:1",500);
        await e.tick();const driver=e.driver();
        e.native.set("SIM ON GROUND",1);e.native.set("GENERAL ENG RPM:1",0);
        driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<20;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.a.vars.get("DC3_manifold_gauge_select").value,2);
        assert.equal(e.a.vars.get("APhydroValve").value,1);
        assert.equal(e.a.vars.get("XMLVAR_YokeHidden1").value,0);
        assert.equal(e.a.vars.get("XMLVAR_YokeHidden2").value,1);
        assert.equal(e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
            .some(output=>Object.hasOwn(output,"previous")),false);
    }
});
test("cockpit valve restore respects changed controls and native dispatch guards",async t=>{
    for(const change of ["pilot","starter","native-value"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.a.vars.set("DC3_manifold_gauge_select",{id:3000001,value:0});
        e.a.vars.set("APhydroValve",{id:3000002,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,manifold:3,autopilot:0}));
        options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="L:DC3_manifold_gauge_select"&&
                Object.hasOwn(o,"previous"))) {
                if(change==="starter")e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
                if(change==="native-value")e.a.vars.get("DC3_manifold_gauge_select").value=2;
            }
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        if(change==="pilot")e.a.vars.get("DC3_manifold_gauge_select").value=2;
        for(let i=0;i<20;++i)await e.tick(0.2);
        assert.equal(e.a.vars.get("DC3_manifold_gauge_select").value,change==="starter"?0:2);
        if(change==="pilot")assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        else {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"projection_unknown");
        }
    }
});
test("invalid saved cockpit valves fence the owner rather than applying a default",async t=>{
    const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
        JSON.stringify({version:1,manifold:4,autopilot:0}));
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"invalid_cockpit_valve_preferences");
    assert.equal(e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
        .some(output=>Object.hasOwn(output,"previous")),false);
});
test("SHIP and individual light restores confirm switch readback",async t=>{
    for(const mode of ["confirmed","unconfirmed","cart-selected","cart-connected","switch-changed"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        for(const [name,id] of [["LIGHTING_BEACON_1",3000011],["LIGHTING_LANDING_1",3000012],
            ["LIGHTING_LANDING_2",3000013],["DUCKWORKS_SWITCH_BATCART_Position",3000014],
            ["DUCKWORKS_SWITCH_BAT_Position",3000015],["LIGHTING_NAV_1",3000016],
            ["LIGHTING_NAV_2",3000017],["LIGHTING_LOGO_1",3000018]])
            e.a.vars.set(name,{id,value:(name==="DUCKWORKS_SWITCH_BATCART_Position"&&mode!=="cart-selected")||
                name==="DUCKWORKS_SWITCH_BAT_Position"||name==="LIGHTING_LANDING_2"?1:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,beacon:1,landing1:1,landing2:0,nav1:1,nav2:0,passing:1,ship:1}));
        options.onBVarCall=(name,value)=>{
            if(mode==="unconfirmed")return;
            e.a.vars.get(name.replace(/_SET$/,"")).value=value;
        };
        options.onKeyEvent=(id,value,index)=>{
            if(mode==="unconfirmed")return;
            if(id===65536+1651) {
                e.native.set("ELECTRICAL MASTER BATTERY:1",value);
                e.a.avars.set("ELECTRICAL MASTER BATTERY:1",value);
                e.a.vars.get("DUCKWORKS_SWITCH_BAT_Position").value=value?0:1;
            }
        };
        options.beforeRequest=packet=>{
            if(mode==="cart-connected"&&packet.operation==="publish"&&
                packet.body.outputs.some(o=>o.name==="K:BATTERY1_SET"))
                e.a.avars.set("ELECTRICAL MASTER BATTERY:2",1);
            if(mode==="switch-changed"&&packet.operation==="publish"&&
                packet.body.outputs.some(o=>o.name==="K:BATTERY1_SET"))
                e.a.vars.get("DUCKWORKS_SWITCH_BAT_Position").value=0;
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        const ship=e.a.keyEvents.filter(event=>event.id===65536+1651);
        assert.deepEqual(e.a.bvarCalls,[
            {name:"LIGHTING_BEACON_1_SET",value:1},{name:"LIGHTING_LANDING_1_SET",value:1},
            {name:"LIGHTING_LANDING_2_SET",value:0},{name:"LIGHTING_NAV_1_SET",value:1},
            {name:"LIGHTING_NAV_2_SET",value:1},{name:"LIGHTING_LOGO_1_SET",value:1}]);
        if(mode==="cart-selected"||mode==="cart-connected"||mode==="switch-changed")assert.deepEqual(ship,[]);
        else assert.deepEqual(ship,[{id:65536+1651,value:1}]);
        if(mode==="unconfirmed") {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"cockpit_restore_unconfirmed");
        } else if(mode==="cart-connected"||mode==="switch-changed") {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"projection_unknown");
        } else assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    }
});
test("tail-light positions restore independently and migrate legacy binary preferences",async t=>{
    for(const [saved,initial,expected] of [
        [{nav2:0},0,1],[{nav2:1},1,2],
        [{tailLightPosition:0},1,2],[{tailLightPosition:1},0,1],
        [{tailLightPosition:2},1,0],
        [{tailLightPositionV2:0},1,0],[{tailLightPositionV2:1},0,1],
        [{tailLightPositionV2:2},1,2],[{nav2:0,tailLightPosition:0,tailLightPositionV2:2},1,2]
    ]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.a.vars.set("LIGHTING_NAV_1",{id:3000016,value:0});
        e.a.vars.set("LIGHTING_NAV_2",{id:3000017,value:initial});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,...saved}));
        options.onBVarCall=(name,value)=>{e.a.vars.get(name.replace(/_SET$/,"")).value=value;};
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initialState={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initialState.values.splice(0,4,20,21,70,60);
        await driver.start("create",initialState);
        for(let i=0;i<35;++i)await e.tick(0.2);
        assert.deepEqual(e.a.bvarCalls,[{name:"LIGHTING_NAV_2_SET",value:expected}]);
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.a.vars.get("LIGHTING_NAV_1").value,0);
        driver.saveCockpitValves();
        const persisted=JSON.parse(e.stores.get("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0])));
        assert.equal(persisted.tailLightPositionV2,expected);
        assert.equal(Object.hasOwn(persisted,"tailLightPosition"),false);
        assert.equal(Object.hasOwn(persisted,"nav2"),false);
    }
});
test("tail-light restore does not override a pilot change before native dispatch",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    e.a.vars.set("LIGHTING_NAV_2",{id:3000017,value:1});
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
        JSON.stringify({version:1,tailLightPositionV2:2}));
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="B:LIGHTING_NAV_2_SET"))
            e.a.vars.get("LIGHTING_NAV_2").value=0;
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    for(let i=0;i<35;++i)await e.tick(0.2);
    assert.deepEqual(e.a.bvarCalls,[]);
    assert.equal(e.a.vars.get("LIGHTING_NAV_2").value,0);
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"projection_unknown");
});
test("electrical squawk power-off is dispatched, saved and repaired through the native owner",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    e.a.vars.set("DUCKWORKS_SWITCH_BATCART_Position",{id:3000014,value:1});
    e.a.vars.set("DUCKWORKS_SWITCH_BAT_Position",{id:3000015,value:0});
    e.native.set("ELECTRICAL MASTER BATTERY:1",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",24);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:1",1);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:2",0);
    const report="a".repeat(32);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+1651&&value===0) {
            e.native.set("ELECTRICAL MASTER BATTERY:1",0);
            e.native.set("ELECTRICAL BUS VOLTAGE:1",0);
            e.a.avars.set("ELECTRICAL MASTER BATTERY:1",0);
            e.a.vars.get("DUCKWORKS_SWITCH_BAT_Position").value=1;
        }
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),
        log:["H0.0 C0 PILOT_SQK_REQUEST:"+report+":OPEN:"+report+":ELECTRICAL:SMOKE:"]};
    initial.values.splice(0,4,20,21,70,60);
    initial.values[meta.fields.indexOf("L:Lovis_Fault_Sys")]=256;
    initial.values[meta.fields.indexOf("L:Lovis_Battery_Electrolyte_Pct")]=100;
    await driver.start("create",initial);
    for(let i=0;i<60;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",JSON.stringify(e.diagnostics));
    assert.ok(e.a.keyEvents.some(event=>event.id===65536+1651&&event.value===0));
    assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fault_Sys")]&256,0);
    assert.ok(driver.owner.state.log.some(line=>line.includes("MECHANIC_REPORT:"+report+":REPAIRED:")));
    const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
    assert.equal(saved.ship,0);
});
test("pending mechanic power-off prevents a saved SHIP-on switch from being replayed",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options),report="b".repeat(32);
    e.a.vars.set("DUCKWORKS_SWITCH_BATCART_Position",{id:3000014,value:1});
    e.a.vars.set("DUCKWORKS_SWITCH_BAT_Position",{id:3000015,value:1});
    e.native.set("ELECTRICAL MASTER BATTERY:1",0);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",0);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:1",0);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:2",0);
    e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),JSON.stringify({version:1,ship:1}));
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),
        log:["H0.0 C0 MX_POWER:"+report+":BEGIN; ELECTRICAL WORK REQUIRES POWER OFF",
            "H0.0 C0 PILOT_SQK_REQUEST:"+report+":OPEN:"+report+":ELECTRICAL:SMOKE:"]};
    initial.values.splice(0,4,20,21,70,60);
    initial.values[meta.fields.indexOf("L:Lovis_Fault_Sys")]=256;
    initial.values[meta.fields.indexOf("L:Lovis_Battery_Electrolyte_Pct")]=100;
    await driver.start("create",initial);
    for(let i=0;i<60;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",JSON.stringify(e.diagnostics));
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+1651&&event.value===1),false);
    assert.equal(JSON.parse(e.stores.get(driver.cockpitKey())).ship,0);
    assert.ok(driver.owner.state.log.some(line=>line.includes("MECHANIC_REPORT:"+report+":REPAIRED:")));
});
test("electrical mechanics disconnect CART before repairing a reported fault",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options),report="c".repeat(32);
    e.a.vars.set("DUCKWORKS_SWITCH_BATCART_Position",{id:3000014,value:0});
    e.a.vars.set("DUCKWORKS_SWITCH_BAT_Position",{id:3000015,value:1});
    e.native.set("ELECTRICAL MASTER BATTERY:1",0);
    e.native.set("ELECTRICAL MASTER BATTERY:2",1);
    e.native.set("ELECTRICAL BUS VOLTAGE:1",24);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:1",0);
    e.a.avars.set("ELECTRICAL MASTER BATTERY:2",1);
    const observeWrite=(api,name)=>{
        if(name==="DUCKWORKS_SWITCH_BATCART_Position") {
            e.native.set("ELECTRICAL MASTER BATTERY:2",0);
            e.native.set("ELECTRICAL BUS VOLTAGE:1",0);
            api.avars.set("ELECTRICAL MASTER BATTERY:2",0);
        } else options.onNumericWrite=observeWrite;
    };
    options.onNumericWrite=observeWrite;
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),
        log:["H0.0 C0 PILOT_SQK_REQUEST:"+report+":OPEN:"+report+":ELECTRICAL:SMOKE:"]};
    initial.values.splice(0,4,20,21,70,60);
    initial.values[meta.fields.indexOf("L:Lovis_Fault_Sys")]=256;
    initial.values[meta.fields.indexOf("L:Lovis_Battery_Electrolyte_Pct")]=100;
    await driver.start("create",initial);
    for(let i=0;i<60;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",JSON.stringify(e.diagnostics));
    assert.equal(e.a.vars.get("DUCKWORKS_SWITCH_BATCART_Position").value,1);
    assert.ok(driver.owner.state.log.some(line=>line.includes("MECHANIC_REPORT:"+report+":REPAIRED:")));
    assert.equal(JSON.parse(e.stores.get(driver.cockpitKey())).ship,0);
});
test("light input event failures fence without a key-event fallback or retry",async t=>{
    for(const mode of ["missing","failed"]) {
        const event="LIGHTING_LANDING_1_SET";
        const options={fuelSelectorRestoreEnabled:false};
        options[mode==="missing"?"bvarMissing":"bvarFail"]=event;
        const e=browserSetup(t,options);
        e.a.vars.set("LIGHTING_LANDING_1",{id:3000050,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,landing1:1}));
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        assert.equal(driver.owner.phase,"fenced");
        assert.equal(e.a.vars.get("LIGHTING_LANDING_1").value,0);
        assert.equal(e.a.bvarCalls.length,mode==="missing"?0:1);
        assert.equal(e.a.keyEvents.some(event=>event.id===65536+525),false);
    }
});
test("forward pitot and prop deice restore checks native state and requires readback",async t=>{
    for(const mode of ["confirmed","unconfirmed","native-changed"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        e.a.vars.set("DEICE_Pitot_1",{id:3000051,value:0});
        e.a.vars.set("DEICE_Propeller_1",{id:3000052,value:0});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,forwardPitotHeat:1,propDeice:1}));
        options.onBVarCall=(name,value)=>{
            if(mode==="unconfirmed")return;
            const pitot=name==="DEICE_Pitot_1_Set";
            const native=pitot?"PITOT HEAT SWITCH:1":"PROP DEICE SWITCH:1";
            e.a.vars.get(pitot?"DEICE_Pitot_1":"DEICE_Propeller_1").value=value;
            e.native.set(native,value);e.a.avars.set(native,value);
        };
        options.beforeRequest=packet=>{
            if(mode==="native-changed"&&packet.operation==="publish"&&
                packet.body.outputs.some(o=>o.name==="B:DEICE_Pitot_1_Set"))
                e.a.avars.set("PITOT HEAT SWITCH:1",1);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        if(mode==="confirmed") {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.native.get("PITOT HEAT SWITCH:1"),1);
            assert.equal(e.native.get("PROP DEICE SWITCH:1"),1);
        } else {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,mode==="unconfirmed"?"cockpit_restore_unconfirmed":"projection_unknown");
        }
        assert.equal(e.a.bvarCalls.length,mode==="native-changed"?0:2);
    }
});
test("generator and avionics restore confirms native and maintained switch states",async t=>{
    for(const mode of ["confirmed","unconfirmed","switch-changed","momentary"]) {
        const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
        for(const engine of [1,2]) {
            e.a.vars.set("DUCKWORKS_SWITCH_DC_GEN"+engine+"_Position",
                {id:3000030+engine,value:engine===1?(mode==="momentary"?2:1):0});
            e.native.set("GENERAL ENG MASTER ALTERNATOR:"+engine,engine===2?1:0);
            e.a.avars.set("GENERAL ENG MASTER ALTERNATOR:"+engine,engine===2?1:0);
        }
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,generator1:1,generator2:0,avionics:1}));
        options.onKeyEvent=(id,value)=>{
            if(mode==="unconfirmed")return;
            if(id===65536+1639||id===65536+1638) {
                const on=id===65536+1639?1:0;
                e.native.set("GENERAL ENG MASTER ALTERNATOR:"+value,on);
                e.a.avars.set("GENERAL ENG MASTER ALTERNATOR:"+value,on);
                e.a.vars.get("DUCKWORKS_SWITCH_DC_GEN"+value+"_Position").value=on?0:1;
            }
            if(id===65536+1165) {
                e.native.set("AVIONICS MASTER SWITCH",value);
                e.a.avars.set("AVIONICS MASTER SWITCH",value);
            }
        };
        options.beforeRequest=packet=>{
            if(mode==="switch-changed"&&packet.operation==="publish"&&
                packet.body.outputs.some(o=>o.name==="K:ALTERNATOR_ON"))
                e.a.vars.get("DUCKWORKS_SWITCH_DC_GEN1_Position").value=0;
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,21,70,60);
        await driver.start("create",initial);
        for(let i=0;i<35;++i)await e.tick(0.2);
        const on=e.a.keyEvents.filter(event=>event.id===65536+1639);
        if(mode==="momentary"||mode==="switch-changed")assert.deepEqual(on,[]);
        else assert.deepEqual(on,[{id:65536+1639,value:1}]);
        if(mode==="unconfirmed")assert.equal(driver.owner.reason,"cockpit_restore_unconfirmed");
        else if(mode==="switch-changed")assert.equal(driver.owner.reason,"projection_unknown");
        else {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.native.get("GENERAL ENG MASTER ALTERNATOR:2"),0);
            assert.equal(e.native.get("AVIONICS MASTER SWITCH"),1);
        }
    }
});
test("momentary generator RESET does not block saving the cockpit switch snapshot",async t=>{
    const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,21,70,60);
    await driver.start("create",initial);
    e.a.vars.set("DUCKWORKS_SWITCH_DC_GEN1_Position",{id:3000031,value:2});
    e.a.vars.set("DUCKWORKS_SWITCH_DC_GEN2_Position",{id:3000032,value:1});
    e.native.set("GENERAL ENG MASTER ALTERNATOR:2",1);
    e.native.set("AVIONICS MASTER SWITCH",1);
    for(const state of [0,1]) {
        e.native.set("GENERAL ENG MASTER ALTERNATOR:1",state);
        assert.equal(driver.saveCockpitValves(),true);
        const saved=JSON.parse(e.stores.get(driver.cockpitKey()));
        assert.equal(saved.generator1,state);
        assert.equal(saved.generator2,1);
        assert.equal(saved.avionics,1);
    }
});
test("parked cockpit restore uses GPS speed rather than ground velocity",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();
    e.native.set("GROUND VELOCITY",5);
    e.native.set("GPS GROUND SPEED",0.5);
    assert.equal(driver.parkedForControlRestore(driver.read.bind(driver)),true);
    e.native.set("GPS GROUND SPEED",1.1);
    assert.equal(driver.parkedForControlRestore(driver.read.bind(driver)),false);
});
function setFuelPreference(e,side,value) {
    const key="LOVIS_FUEL_SELECTORS_V1_"+encodeURIComponent(e.context.SimVar.GetSimVarValue("TITLE","string"));
    const saved=JSON.parse(e.stores.get(key)||'{"version":1,"left":0,"right":0}');
    saved[side]=typeof value==="string"&&/^\d+$/.test(value)?Number(value):value;
    e.stores.set(key,JSON.stringify(saved));
}
test("fuel selector snapshots are title-scoped and reject mismatched indications",async t=>{
    const e=browserSetup(t);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    e.native.set("FUEL TANK SELECTOR:1",19);e.native.set("FUEL TANK SELECTOR:2",20);
    e.a.vars.get("LeftFuelSelector").value=2;e.a.vars.get("RightFuelSelector").value=3;
    driver.saveFuelSelectors();
    const key=driver.fuelSelectorKey(),saved=e.stores.get(key);
    assert.deepEqual(JSON.parse(saved),{version:1,left:2,right:3});
    e.a.vars.get("LeftFuelSelector").value=1;
    driver.saveFuelSelectors();
    assert.equal(e.stores.get(key),saved);
    e.native.set("FUEL TANK SELECTOR:1",999);
    assert.throws(()=>driver.saveFuelSelectors(),/unsupported_native_fuel_selector/);

    const other=browserSetup(t);
    other.title(meta.mappings.find(mapping=>mapping.title!==driver.owner.title).title);
    other.stores.set(key,saved);
    other.stores.set("LOVIS_DC3_FUEL_L","2");
    await other.tick();const next=other.driver();next.makeOwner();
    await next.start("create",initial);
    for(let i=0;i<15;++i)await other.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.equal(other.a.keyEvents.filter(event=>event.id===65536+426||event.id===65536+987).length,0);
});
test("fuel selectors save and restore the same aircraft's native routing",async t=>{
    const e=browserSetup(t);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    e.native.set("FUEL TANK SELECTOR:1",19);e.native.set("FUEL TANK SELECTOR:2",7);
    e.a.vars.get("LeftFuelSelector").value=2;e.a.vars.get("RightFuelSelector").value=4;
    for(let i=0;i<20;++i)await e.tick(0.2);
    const key=driver.fuelSelectorKey(),saved=e.stores.get(key);
    assert.deepEqual(JSON.parse(saved),{version:1,left:2,right:4});
    const options={},next=browserSetup(t,options);
    next.stores.set(key,saved);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)next.native.set("FUEL TANK SELECTOR:1",19);
        if(id===65536+987&&value===7)next.native.set("FUEL TANK SELECTOR:2",7);
    };
    await next.tick();const restored=next.driver();restored.makeOwner();
    await restored.start("create",initial);
    for(let i=0;i<25;++i)await next.tick(0.2);
    assert.equal(restored.owner.phase,"ready",restored.owner.reason);
    assert.equal(next.native.get("FUEL TANK SELECTOR:1"),19);
    assert.equal(next.native.get("FUEL TANK SELECTOR:2"),7);
    assert.equal(next.a.vars.get("LeftFuelSelector").value,2);
    assert.equal(next.a.vars.get("RightFuelSelector").value,4);
});
test("generated gauge drives real WASM, original cold control restore, service and automatic checkpoints",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",3);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===20)e.native.set("FUEL TANK SELECTOR:1",20);
    };
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(e.gauge.cockpitRestored,true);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,3);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),20);
    e.a.vars.get("Lovis_Service_Aircraft").value=1;
    for(let i=0;i<36;++i)await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.state.values[0],29);
    assert.ok(driver.owner.state.log.some(entry=>entry.includes("LINE SVC")));
    assert.ok(e.requests.some(request=>request.operation==="commit"&&request.body.checkpoint));
    assert.equal(e.stores.has("LOVIS_DC3_MX_LOG"),false);
});
test("cold fuel restore sends one native event and requires readback",async t=>{
    for(const observed of [true,false]){
        const options={},e=browserSetup(t,options);setFuelPreference(e,"right",3);
        e.a.vars.set("DUCKWORKS_PARKING_BRAKE_SET",{id:3000190,value:1});
        e.stores.set("LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(meta.titles[0]),
            JSON.stringify({version:1,parkingBrake:0}));
        options.onKeyEvent=(id,value)=>{
            if(observed&&id===65536+987&&value===20)
                e.native.set("FUEL TANK SELECTOR:2",20);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        const events=e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
            .filter(output=>output.name==="K:FUEL_SELECTOR_2_SET");
        assert.deepEqual(events.map(output=>output.value),[20]);
        assert.deepEqual(e.a.keyEvents.filter(event=>event.id===65536+987).map(event=>event.value),[20]);
        const journal=e.requests.findIndex(p=>p.operation==="fuel_restore_prepare");
        const dispatch=e.requests.findIndex(p=>p.operation==="publish"&&
            p.body.outputs.some(output=>output.name==="K:FUEL_SELECTOR_2_SET"));
        assert.ok(journal>=0&&journal<dispatch);
        if(observed) {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.gauge.cockpitRestored,true);
            assert.equal(driver.owner.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:")),false);
            assert.ok(e.requests.slice(dispatch+1).some(p=>p.operation==="fuel_restore_complete"));
            const completed=e.requests.findIndex(p=>p.operation==="fuel_restore_complete");
            const brake=e.requests.findIndex(p=>p.operation==="publish"&&
                p.body.outputs.some(output=>output.name==="L:DUCKWORKS_PARKING_BRAKE_SET"));
            assert.ok(brake>completed,"brake release must wait for fuel restoration");
            assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,0);
        } else {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
            assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,10);
            assert.equal(e.gauge.cockpitRestored,false);
            assert.equal(e.a.vars.get("DUCKWORKS_PARKING_BRAKE_SET").value,1);
        }
    }
});
test("an uncertain fuel restoration is not automatically repeated after reopening",async t=>{
    const options={},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);
    setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<30;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"fenced");
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.vars.get("Lovis_Persistence_Stop_Reason").value,16);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("an unresolved fuel journal does not block a different aircraft title",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
    const firstTitle=driver.owner.title;
    e.a.reset();
    const other=browserSetup(t,options,e.f);
    other.title(meta.mappings.find(mapping=>mapping.title!==firstTitle).title);
    await other.tick();const next=other.driver();next.makeOwner();
    await next.start("create",initial);
    for(let i=0;i<15;++i)await other.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.equal(other.a.keyEvents.filter(event=>event.id===65536+426||event.id===65536+987).length,0);
});
test("failed fuel journal review retains the native storage error without writing",async t=>{
    const options={},e=browserSetup(t,options);
    await e.tick();
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const files=e.f.files(), writes=e.a.writes.length, events=e.a.keyEvents.length;
    options.fuelMissingError=29;
    for(const [fragment,file] of [["exclusive_guard","guard"],["_0.json","slot0"],["_1.json","slot1"]]) {
        options.fuelMissingFile=fragment;
        await assert.rejects(client.reviewFuelJournal(),/fuel_journal_review_unavailable/);
        assert.equal(client.lastReceipt.operation,"fuel_journal_review");
        assert.equal(client.lastReceipt.code,3);
        assert.equal(client.lastReceipt.ioFile,file);
        assert.equal(client.lastReceipt.ioOperation,"open");
        assert.equal(client.lastReceipt.ioErrno,29);
    }
    assert.deepEqual(e.f.files(),files);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.a.keyEvents.length,events);
});
test("fuel journal EIO is absent only after a complete anchored directory inspection",async t=>{
    const options={},e=browserSetup(t,options);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const before=e.f.files(), writes=e.a.writes.length, events=e.a.keyEvents.length;
    options.fuelMissingError=29;
    assert.equal((await client.reviewFuelJournal()).status,"fuel_journal_absent");
    for(const failure of ["directoryOpenEio","directoryReadEio"]) {
        options[failure]=true;
        await assert.rejects(client.reviewFuelJournal(),/fuel_journal_review_unavailable/);
        assert.equal(client.lastReceipt.code,3);
        options[failure]=false;
    }
    assert.deepEqual(e.f.files(),before);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.a.keyEvents.length,events);
    const guard=before.find(([name])=>name.includes("_exclusive_guard_v2_"))[0];
    const fuelGuard=guard.replace("LovisAutomaticOwner20261122_","LovisFuelRestoreJournalV1_");
    fs.writeFileSync(path.join(e.f.root,fuelGuard),"unreadable synthetic journal");
    const withGuard=e.f.files();
    options.fuelReadError=29;
    await assert.rejects(client.reviewFuelJournal(),/fuel_journal_review_unavailable/);
    assert.equal(client.lastReceipt.code,3);
    assert.deepEqual(e.f.files(),withGuard);
    assert.equal(e.a.writes.length,writes);
    assert.equal(e.a.keyEvents.length,events);
});
test("reviewed fuel recovery skips stale replay and re-arms only after a confirmed snapshot",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["maintenance unchanged"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewFuelJournal();
    assert.equal(review.state.values[0],1);
    const archive=e.f.maintenanceFiles();
    await assert.rejects(client.recoverFuelJournal(review,0,0),/fuel_journal_recovery_refused/);
    e.a.vars.get("LeftFuelSelector").value=0;
    await assert.rejects(client.recoverFuelJournal({...review,savedChecksum:"0000000000000000"},0,0),
        /fuel_journal_recovery_refused/);
    e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
    await assert.rejects(client.recoverFuelJournal(review,0,0),/fuel_journal_recovery_refused/);
    e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",0);
    const result=await client.recoverFuelJournal(review,0,0);
    assert.equal(result.status,"fuel_journal_recovered");
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    assert.equal(JSON.parse(reopened.stores.get(next.fuelSelectorKey())).left,0);
    assert.equal(reopened.requests.filter(request=>request.operation==="fuel_restore_rearm").length,1);
    assert.equal(next.fuelRecoveryPending,false);
});
test("lost fuel recovery receipt leaves stale selectors suppressed on restart",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["maintenance unchanged"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewFuelJournal(),archive=e.f.maintenanceFiles();
    e.a.vars.get("LeftFuelSelector").value=0;
    options.dropFuelReply="fuel_journal_recover";
    const recovering=client.recoverFuelJournal(review,0,0);
    await e.flush();e.pulseDeadlines(32);await e.flush();
    await assert.rejects(recovering,/commbus_reply_unknown_no_retry/);
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    e.a.reset();options.dropFuelReply=null;
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("fuel rearm refuses changed parked conditions and never replays stale selectors",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewFuelJournal();
    e.a.vars.get("LeftFuelSelector").value=0;
    await client.recoverFuelJournal(review,0,0);
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    options.beforeRequest=packet=>{
        if(packet.operation==="fuel_restore_rearm")reopened.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
    };
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_restore_rearm_refused");
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    reopened.a.reset();options.beforeRequest=null;
    const again=browserSetup(t,options,e.f);setFuelPreference(again,"left",2);
    await again.tick();const last=again.driver();
    for(let i=0;i<40;++i)await again.tick(0.2);
    assert.equal(last.owner.phase,"ready",last.owner.reason);
    assert.equal(again.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("malformed fuel restoration markers remain fenced for review",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["LOVIS_FUEL_RESTORE:unrecognized"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    assert.equal(driver.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewSavedJournal();
    assert.equal(review.state.log[0],"LOVIS_FUEL_RESTORE:unrecognized");
    await assert.rejects(client.recoverLegacyFuel(review,0,0),/fuel_legacy_recovery_refused/);
});
test("reviewed legacy fuel marker is acknowledged separately without replay or archive writes",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_FUEL_RESTORE:old-attempt:ACTIVE";
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[marker,"maintenance unchanged"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    assert.equal(driver.owner.reason,"fuel_selector_restore_previous_unknown");
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewSavedJournal(),archive=e.f.maintenanceFiles();
    await assert.rejects(client.recoverLegacyFuel({...review,savedChecksum:"0000000000000000"},0,0),
        /fuel_legacy_recovery_refused/);
    e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
    await assert.rejects(client.recoverLegacyFuel(review,0,0),/fuel_legacy_recovery_refused/);
    e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",0);
    assert.equal((await client.recoverLegacyFuel(review,0,0)).status,"fuel_legacy_recovered");
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    assert.equal(e.a.keyEvents.length,0);
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.ok(next.owner.state.log.includes(marker));
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    assert.equal(JSON.parse(reopened.stores.get(next.fuelSelectorKey())).left,0);
});
test("v7 fuel recovery and legacy acknowledgement journals reopen without replay",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_FUEL_RESTORE:old-attempt:ACTIVE";
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[marker,"maintenance unchanged"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    await client.recoverLegacyFuel(await client.reviewSavedJournal(),0,0);
    downgradeJournalToV7(e.f,"LovisFuelRestoreJournalV1_");
    downgradeJournalToV7(e.f,"LovisFuelLegacyReviewV1_");
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.ok(next.owner.state.log.includes(marker));
    assert.ok(next.owner.state.log.includes("maintenance unchanged"));
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("lost legacy recovery receipt cannot cause stale fuel replay",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["LOVIS_FUEL_RESTORE:old-attempt:ACTIVE"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewSavedJournal(),archive=e.f.maintenanceFiles();
    options.dropFuelReply="fuel_legacy_recover";
    const recovering=assert.rejects(client.recoverLegacyFuel(review,0,0),/commbus_reply_unknown_no_retry/);
    await e.flush();e.pulseDeadlines(32);await e.flush();
    await recovering;
    assert.deepEqual(e.f.maintenanceFiles(),archive);
    e.a.reset();options.dropFuelReply=null;
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<40;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"ready",next.owner.reason);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("corrupt legacy acknowledgment fences before replay",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["LOVIS_FUEL_RESTORE:old-attempt:ACTIVE"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    await client.recoverLegacyFuel(await client.reviewSavedJournal(),0,0);
    const files=e.f.files().filter(([name])=>name.startsWith("LovisFuelLegacyReviewV1_")&&name.endsWith(".json"));
    assert.ok(files.length>0);
    for(const [name] of files)fs.writeFileSync(path.join(e.f.root,name),"corrupt");
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<15;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("a lost fuel journal receipt cannot dispatch or be retried on reopen",async t=>{
    const options={dropFuelReply:"fuel_restore_prepare",rpcTimeoutMs:30},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.pending,true);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    e.a.reset();options.dropFuelReply=null;
    const reopened=browserSetup(t,options,e.f);
    setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<15;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("fuel journal does not write the maintenance archive",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    let before,after;
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    options.beforeRequest=packet=>{
        if(packet.operation==="fuel_restore_prepare")before=e.f.maintenanceFiles();
    };
    options.beforeReply=receipt=>{
        if(receipt.operation==="fuel_restore_complete")after=e.f.maintenanceFiles();
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["existing maintenance record"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<20;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.ok(before&&after);
    assert.deepEqual(after,before);
    assert.deepEqual(Array.from(driver.owner.state.log),initial.log);
});
test("lost fuel dispatch receipt leaves journal protective even if native routing changed",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(output=>output.name==="K:FUEL_SELECTOR_SET"))
            options.dropFuelReply="publish";
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    e.a.reset();options.dropFuelReply=null;options.beforeRequest=null;
    const reopened=browserSetup(t,options,e.f);
    setFuelPreference(reopened,"left",2);
    reopened.native.set("FUEL TANK SELECTOR:1",19);
    reopened.a.vars.get("LeftFuelSelector").value=2;
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<15;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("lost fuel completion receipt does not retry the completed event",async t=>{
    const options={dropFuelReply:"fuel_restore_complete",rpcTimeoutMs:30},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<20;++i)await e.tick(0.2);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    for(let i=0;i<10;++i)await e.tick(0.2);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_complete").length,1);
});
test("a corrupt fuel journal fences on reopening before any selector event",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
    const journal=e.f.files().filter(([name])=>name.startsWith("LovisFuelRestoreJournalV1_")&&name.endsWith(".json"));
    assert.ok(journal.length>0);
    for(const [name] of journal)require("node:fs").writeFileSync(path.join(e.f.root,name),"corrupt");
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);setFuelPreference(reopened,"left",2);
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<15;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_selector_journal_storage_failed");
    assert.equal(reopened.a.vars.get("Lovis_Persistence_Stop_Reason").value,23);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("log clearing cannot erase a legacy fuel restoration marker",async t=>{
    const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
    await e.tick();const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_FUEL_RESTORE:prior-attempt:ACTIVE";
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[marker]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    const response=e.a.sendRaw({version:1,id:"fuel-clear-review",title:driver.owner.title,
        incarnation:"test-client",epoch:driver.epoch,operation:"clear_request",
        body:{expectedLog:driver.owner.state.log}});
    assert.equal(response.status,"clear_fuel_restore_active");
    assert.ok(driver.owner.state.log.includes(marker));
});
test("electrical package preserves owner readiness without replaying saved fuel selectors",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","2");e.stores.set("LOVIS_DC3_FUEL_R","3");
    e.native.set("FUEL TANK SELECTOR:1",0);e.native.set("FUEL TANK SELECTOR:2",0);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_FUEL_RESTORE:prior-attempt:ACTIVE";
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[marker]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.gauge.cockpitRestored,true);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
    assert.equal(e.a.vars.get("RightFuelSelector").value,0);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),0);
    assert.equal(e.native.get("FUEL TANK SELECTOR:2"),0);
    assert.equal(driver.owner.state.log.length,1);
    assert.equal(driver.owner.state.log[0],marker);
    assert.equal(e.requests.filter(request=>request.operation==="publish")
        .flatMap(request=>request.body.outputs)
        .some(output=>output.name==="K:FUEL_SELECTOR_SET"||output.name==="K:FUEL_SELECTOR_2_SET"),false);
});
test("disabled fuel selector restore derives cockpit indications from native routing",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","0");e.stores.set("LOVIS_DC3_FUEL_R","0");
    e.native.set("FUEL TANK SELECTOR:1",19);e.native.set("FUEL TANK SELECTOR:2",20);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,2);
    assert.equal(e.a.vars.get("RightFuelSelector").value,3);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),19);
    assert.equal(e.native.get("FUEL TANK SELECTOR:2"),20);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+426||event.id===65536+987),false);
});
test("disabled fuel selector restore recognizes observed Classic auxiliary routing",async t=>{
    const options={fuelSelectorRestoreEnabled:false},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","0");e.stores.set("LOVIS_DC3_FUEL_R","0");
    e.native.set("FUEL TANK SELECTOR:1",6);e.native.set("FUEL TANK SELECTOR:2",7);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,1);
    assert.equal(e.a.vars.get("RightFuelSelector").value,4);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+426||event.id===65536+987),false);
});
test("native fuel event requires a saved journal before dispatch",async t=>{
    const options={},e=browserSetup(t,options);
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&!options.injected) {
            options.injected=true;
            packet.body.outputs.push({name:"L:LeftFuelSelector",unit:"number",value:2});
            packet.body.outputs.push({name:"K:FUEL_SELECTOR_SET",unit:"number",value:19,previous:0});
        }
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<5;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_journal_unavailable");
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,22);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("both cockpit selectors remain unchanged while the fuel journal is prepared",async t=>{
    const options={},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);setFuelPreference(e,"right",3);
    options.beforeReply=receipt=>{
        if(receipt.operation==="fuel_restore_prepare")
            e.a.vars.get("RightFuelSelector").value=1;
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_interrupted");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426||event.id===65536+987).length,0);
});
test("native routing changes while preparing fuel restore prevent dispatch",async t=>{
    const options={},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);
    options.beforeReply=receipt=>{
        if(receipt.operation==="fuel_restore_prepare")
            e.native.set("FUEL TANK SELECTOR:1",20);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_interrupted");
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),20);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("cold fuel restoration does not change routing while aircraft is moving or cranking",async t=>{
    for(const condition of ["moving","starter"]){
        const e=browserSetup(t);setFuelPreference(e,"left",2);
        if(condition==="moving")e.native.set("GPS GROUND SPEED",3);
        else e.native.set("GENERAL ENG STARTER ACTIVE:1",1);
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<15;++i)await e.tick();
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.gauge.cockpitRestored,true);
        assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
        assert.ok(e.diagnostics.some(args=>String(args[0]).includes("skipped cockpit restore")));
        const events=e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
            .filter(output=>output.name==="K:FUEL_SELECTOR_SET");
        assert.equal(events.length,0);
    }
});
test("cold fuel restoration respects a selector change after initial capture",async t=>{
    const e=browserSetup(t);
    setFuelPreference(e,"left",2);
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    e.native.set("FUEL TANK SELECTOR:1",20);
    e.a.vars.get("LeftFuelSelector").value=3;
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),20);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,3);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("cold fuel restoration does not overwrite a mismatched cockpit selector",async t=>{
    const e=browserSetup(t);
    setFuelPreference(e,"left",2);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<5;++i)await e.tick(0.2);
    e.a.vars.get("LeftFuelSelector").value=3;
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,3);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1")||0,0);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
for(const scenario of [
    {name:"missing browser preferences"},
    {name:"stale browser preferences",stale:true},
    {name:"simulation initially stopped",loading:true},
    {name:"deferred simulation startup never restores a hot scenario",loading:true,hot:true}
])test(scenario.hot?scenario.name:"cold fuel restoration uses the archive with "+scenario.name,async t=>{
    const options={},saved=setup(t,options);
    saved.initial.controls[meta.controls.indexOf("L:LeftFuelSelector")]=2;
    saved.initial.controls[meta.controls.indexOf("L:RightFuelSelector")]=3;
    await saved.start("create");
    await saved.env.close();
    const e=browserSetup(t,options,saved.f);
    if(scenario.stale) {
        setFuelPreference(e,"left",0);setFuelPreference(e,"right",0);
    }
    if(scenario.loading) {
        e.native.set("MOTION SIMULATION",0);e.a.avars.set("MOTION SIMULATION",0);
        options.freezeClock=true;
        for(let i=0;i<5;++i)await e.tick(0.2);
        assert.equal(e.gauge.cockpitRestored,false);
        assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_prepare").length,0);
        e.native.set("MOTION SIMULATION",1);e.a.avars.set("MOTION SIMULATION",1);
        if(scenario.hot)e.native.set("GENERAL ENG RPM:1",1000);
        options.freezeClock=false;
    }
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426)e.native.set("FUEL TANK SELECTOR:1",value);
        if(id===65536+987)e.native.set("FUEL TANK SELECTOR:2",value);
    };
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    if(scenario.hot) {
        e.native.set("GENERAL ENG RPM:1",0);
        for(let i=0;i<30;++i)await e.tick(0.2);
        assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
        assert.equal(e.a.vars.get("RightFuelSelector").value,0);
        assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_prepare").length,0);
        assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426||event.id===65536+987).length,0);
        return;
    }
    assert.equal(e.a.vars.get("LeftFuelSelector").value,2);
    assert.equal(e.a.vars.get("RightFuelSelector").value,3);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),19);
    assert.equal(e.native.get("FUEL TANK SELECTOR:2"),20);
    assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_prepare").length,1);
    assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_complete").length,1);
});
test("cold fuel restoration maps both selectors and confirms both variants",async t=>{
    for(const entry of [
        {variant:"Classic",left:2,right:3,leftEvent:19,rightEvent:20,leftRead:19,rightRead:20},
        {variant:"Classic",left:1,right:4,leftEvent:6,rightEvent:7,leftRead:6,rightRead:7},
        {variant:"Retrofit",left:1,right:4,leftEvent:6,rightEvent:7,leftRead:4,rightRead:5}
    ]) {
        const options={},e=browserSetup(t,options);
        e.title(meta.mappings.find(mapping=>mapping.variant===entry.variant).title);
        setFuelPreference(e,"left",entry.left);setFuelPreference(e,"right",entry.right);
        options.onKeyEvent=(id,value)=>{
            if(id===65536+426&&value===entry.leftEvent)e.native.set("FUEL TANK SELECTOR:1",entry.leftRead);
            if(id===65536+987&&value===entry.rightEvent)e.native.set("FUEL TANK SELECTOR:2",entry.rightRead);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<15;++i)await e.tick();
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.gauge.cockpitRestored,true);
        const outputs=e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs);
        assert.deepEqual(outputs.filter(o=>o.name==="K:FUEL_SELECTOR_SET").map(o=>o.value),[entry.leftEvent]);
        assert.deepEqual(outputs.filter(o=>o.name==="K:FUEL_SELECTOR_2_SET").map(o=>o.value),[entry.rightEvent]);
        assert.deepEqual(e.a.keyEvents.filter(event=>event.id===65536+426).map(event=>event.value),[entry.leftEvent]);
        assert.deepEqual(e.a.keyEvents.filter(event=>event.id===65536+987).map(event=>event.value),[entry.rightEvent]);
        assert.equal(e.a.vars.get("LeftFuelSelector").value,entry.left);
        assert.equal(e.a.vars.get("RightFuelSelector").value,entry.right);
    }
});
test("cold fuel restore proceeds when missing journals return EIO but directory proves absence",async t=>{
    const options={fuelMissingError:29},e=browserSetup(t,options);
    setFuelPreference(e,"left",2);
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<20;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,2);
    assert.equal(e.native.get("FUEL TANK SELECTOR:1"),19);
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_prepare").length,1);
    assert.equal(e.requests.filter(request=>request.operation==="fuel_restore_complete").length,1);
});
test("cold fuel restoration rejects invalid saved positions without publishing selector events",async t=>{
    const e=browserSetup(t);setFuelPreference(e,"left","2junk");
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"invalid_saved_fuel_selectors");
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,20);
    assert.equal(e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
        .some(o=>o.name==="K:FUEL_SELECTOR_SET"),false);
});
test("native fuel restore rejects a starter activated after browser preflight",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"))
            e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"fuel_selector_restore_preflight_failed");
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,13);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+426),false);
    const attempts=e.requests.filter(p=>p.operation==="publish"&&p.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"));
    assert.equal(attempts.length,1);
});
test("native fuel restore rejects routing changed after browser preflight",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"))
            e.a.avars.set("FUEL TANK SELECTOR:1",20);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"fuel_selector_restore_interrupted");
    assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+426),false);
});
test("native fuel restore preserves a cockpit change after native preflight",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET")) {
            packet.body.outputs.unshift({name:"L:Lovis_Eng1_Oil_Gal",unit:"number",value:28});
            options.onNumericWrite=(_api,name)=>{
                assert.equal(name,"Lovis_Eng1_Oil_Gal");
                e.a.vars.get("LeftFuelSelector").value=3;
            };
        }
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"projection_unknown");
    assert.equal(e.a.vars.get("LeftFuelSelector").value,3);
    assert.equal(e.a.keyEvents.some(event=>event.id===65536+426),false);
});
test("native fuel restore rejects a later conflicting cockpit selector output before any event",async t=>{
    for(const [key,local,event] of [
        ["LOVIS_DC3_FUEL_L","L:LeftFuelSelector","K:FUEL_SELECTOR_SET"],
        ["LOVIS_DC3_FUEL_R","L:RightFuelSelector","K:FUEL_SELECTOR_2_SET"]
    ]) {
        const options={},e=browserSetup(t,options);setFuelPreference(e,key.endsWith("_L")?"left":"right",2);
        options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name===event))
                packet.body.outputs.push({name:local,unit:"number",value:0});
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<15;++i)await e.tick();
        assert.equal(driver.owner.phase,"fenced");
        assert.equal(driver.owner.reason,"invalid_fuel_selector_restore");
        assert.equal(e.a.vars.get(local.slice(2)).value,0);
        assert.equal(e.a.keyEvents.some(item=>item.id===65536+426||item.id===65536+987),false);
    }
});
test("native fuel restore accepts an earlier superseded cockpit selector output",async t=>{
    const options={},e=browserSetup(t,options);setFuelPreference(e,"left",2);
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"))
            packet.body.outputs.unshift({name:"L:LeftFuelSelector",unit:"number",value:0});
    };
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("LeftFuelSelector").value,2);
    assert.equal(e.a.keyEvents.filter(item=>item.id===65536+426).length,1);
});
test("native fuel restore rejects a selector event preceding its final cockpit output",async t=>{
    for(const [key,local,event] of [
        ["LOVIS_DC3_FUEL_L","L:LeftFuelSelector","K:FUEL_SELECTOR_SET"],
        ["LOVIS_DC3_FUEL_R","L:RightFuelSelector","K:FUEL_SELECTOR_2_SET"]
    ]) {
        const options={},e=browserSetup(t,options);setFuelPreference(e,key.endsWith("_L")?"left":"right",2);
        options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name===event)) {
                const index=packet.body.outputs.findIndex(o=>o.name===local&&o.value===2);
                packet.body.outputs.push(packet.body.outputs.splice(index,1)[0]);
            }
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<15;++i)await e.tick();
        assert.equal(driver.owner.phase,"fenced");
        assert.equal(driver.owner.reason,"invalid_fuel_selector_restore");
        assert.equal(e.a.vars.get(local.slice(2)).value,0);
        assert.equal(e.a.keyEvents.some(item=>item.id===65536+426||item.id===65536+987),false);
    }
});
test("browser reopens its saved record after SDK reset without saving reset native zeros",async t=>{
    const e=browserSetup(t);
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["saved before reset"]};
    initial.values[0]=12;initial.values[1]=13;initial.values[2]=70;initial.values[3]=60;
    await driver.start("create",initial);
    for(let i=0;i<26;++i)await e.tick();
    e.a.reset();
    for(const name of meta.fields)e.a.vars.get(name.slice(2)).value=0;
    await e.flush();assert.equal(driver.restart,true);
    await e.tick(8);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.state.values[0],12);
    assert.equal(e.a.vars.get("Lovis_Eng1_Oil_Gal").value,12);
    assert.ok(driver.owner.state.log.includes("saved before reset"));
});
test("SDK reset on an existing gauge does not replay saved cockpit settings",async t=>{
    const e=browserSetup(t,{fuelSelectorRestoreEnabled:false});
    e.a.vars.set("DC3_manifold_gauge_select",{id:3000001,value:0});
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,12,13,70,60);
    await driver.start("create",initial);
    for(let i=0;i<20;++i)await e.tick(0.2);
    e.stores.set(driver.cockpitKey(),JSON.stringify({version:1,manifold:3}));
    e.a.reset();await e.flush();
    assert.equal(driver.restart,true);
    await e.tick(8);
    for(let i=0;i<20;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("DC3_manifold_gauge_select").value,0);
    assert.equal(driver.coldLoad,false);
});
test("CART redraws RANDOM after SDK reset on the same gauge",async t=>{
    const e=browserSetup(t);
    e.stores.set("LOVIS_CART_AVAILABILITY_MODE","2");
    ["Unavailable","Mode","Status","Request","Receipt"].forEach((name,index)=>
        e.a.vars.set("Lovis_Cart_"+name,{id:2010000+index,value:0}));
    let draws=0;
    e.context.Math=Object.assign(Object.create(Math),{random:()=>++draws===1?0.8:0.2});
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,12,13,70,60);
    await driver.start("create",initial);
    for(let i=0;i<8;++i)await e.tick();
    assert.equal(e.a.vars.get("Lovis_Cart_Mode").value,2);
    assert.equal(e.a.vars.get("Lovis_Cart_Unavailable").value,1);
    assert.equal(draws,1);
    e.a.reset();await e.flush();
    await e.tick(8);await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(draws,2,"new SDK session must redraw without replacing the gauge");
    assert.equal(e.a.vars.get("Lovis_Cart_Mode").value,2);
    assert.equal(e.a.vars.get("Lovis_Cart_Unavailable").value,0);
    for(let i=0;i<8;++i)await e.tick();
    assert.equal(draws,2,"ordinary updates must retain the session draw");
    assert.equal(e.stores.get("LOVIS_CART_AVAILABILITY_MODE"),"2");
});
test("NATS cargo title starts the Classic owner only after explicit record initialization",async t=>{
    const e=browserSetup(t);
    e.title("Douglas DC-3 JK_C-47_NATS");
    await e.tick();
    await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.tick();
    assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    assert.equal(e.gauge.aircraftVariant,"classic");
    assert.equal(e.driver().owner.title,"Douglas DC-3 JK_C-47_NATS");
});
test("default paint titles initialize separate Classic and Retrofit DC-3 records",async t=>{
    for(const [title,variant] of [
        ["LoVis DC-3 - DC Direct - Cargo Configuration - Classic","classic"],
        ["LoVis DC-3 - World Travel - Retrofit","retrofit"]
    ]) await t.test(title,async t=>{
        const e=browserSetup(t);
        e.title(title);
        await e.tick();await e.tick();
        assert.equal(e.driver().owner.phase,"fenced");
        const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
        assert.equal((await client.initialize()).status,"record_initialized");
        await e.tick();
        assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
        assert.equal(e.gauge.aircraftVariant,variant);
        assert.equal(e.gauge.airframe,"DC-3");
    });
});
test("imported livery identity starts only after explicit initialization and remains title-fenced",async t=>{
    const e=browserSetup(t);
    const imported="LOVIS_IMPORT_V1_DC3_RETROFIT_"+"a".repeat(64);
    e.title(imported);
    await e.tick();await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.tick();
    assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    assert.equal(e.gauge.aircraftVariant,"retrofit");
    assert.equal(e.gauge.airframe,"DC-3");
    e.title("LOVIS_IMPORT_V1_DC3_RETROFIT_"+"b".repeat(64));
    await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
});
test("readable imported livery titles have separate explicitly initialized records",async t=>{
    const e=browserSetup(t);
    e.title("LoVis C-47 - NATS - Classic");
    await e.tick();await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.tick();
    assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    assert.equal(e.gauge.airframe,"C-47");
    e.title("LOVIS_IMPORT_V1_C47_CLASSIC_"+"a".repeat(64));
    await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
});
test("direct designation titles initialize native owners with the correct family",async t=>{
    for(const [designation,family] of [["DST","DC-3"],["C-53","C-47"],["R4D","C-47"],["Dakota","C-47"]]) {
        await t.test(designation,async t=>{
            const e=browserSetup(t);
            e.title(`LoVis ${designation} - Example - Classic`);
            await e.tick();await e.tick();
            assert.equal(e.driver().owner.phase,"fenced");
            const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
            assert.equal((await client.initialize()).status,"record_initialized");
            await e.tick();
            assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
            assert.equal(e.gauge.airframe,family);
        });
    }
});
test("standalone C-47 starts its own owner only after explicit record initialization",async t=>{
    const e=browserSetup(t);
    e.title("LoVis C-47 Classic");
    await e.tick();await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.tick();
    assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    assert.equal(e.gauge.aircraftVariant,"classic");
    assert.equal(e.gauge.airframe,"C-47");
});
test("failure-effects handshake works through the real owner without changing saved faults",async t=>{
    const e=browserSetup(t,{failureEffectsVars:true});
    e.stores.set("LOVIS_FAULT_EFFECTS_V3",JSON.stringify({version:3,disabled:1,mask:31}));
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    initial.values[meta.fields.indexOf("L:Lovis_Fault_Sys")]=16;
    await driver.start("create",initial);
    for(let i=0;i<8;++i)await e.tick();
    e.a.vars.set("Lovis_FailureEffects_Request",{id:1001000,value:2});
    for(let i=0;i<8;++i) {
        await e.tick();
        if(e.a.vars.get("Lovis_FailureEffects_Freeze")?.value===1) {
            for(const name of ["Eng1","Eng2"])
                e.a.vars.set("Lovis_FailureEffects_"+name+"_Ack",{id:1001001+(name==="Eng2"?1:0),value:1});
        }
    }
    assert.equal(e.a.vars.get("Lovis_FailureEffects_Disabled").value,1);
    assert.equal(e.a.vars.get("Lovis_FailureEffects_Status").value,2);
    assert.equal(JSON.parse(e.stores.get("LOVIS_FAULT_EFFECTS_V3")).disabled,1);
    assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fault_Sys")],16);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
});
test("EFB client explicitly initializes a new record and clears only through its active owner",async t=>{
    const e=browserSetup(t);await e.tick();
    assert.equal(e.driver().owner.phase,"fenced");
    const context=e.view(),client=context.LovisAutomaticOwnerBrowser20261122.createLogClient();
    assert.equal((await client.read()).status,"log_unavailable");
    assert.equal((await client.initialize()).status,"record_initialized");
    await e.tick();assert.equal(e.driver().owner.phase,"ready",e.driver().owner.reason);
    e.driver().owner.state.log=["retained maintenance entry"];
    e.gauge.eventLog=["retained maintenance entry"];
    for(let i=0;i<26;++i)await e.tick();
    const before=await client.read();assert.equal(before.state.log[0],"retained maintenance entry");
    const clear=await client.clear();
    await e.tick();
    const after=await client.read();
    assert.equal(after.clearAppliedId,clear.id);
    assert.deepEqual(Array.from(after.state.log),[]);
});
test("both relocated XML variants preserve a genuinely empty battery with the master switched on",async t=>{
    const programs=require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json"));
    for(const variant of ["classic","retrofit"]) {
        const e=setup(t);if(variant==="retrofit")e.title(meta.titles[1]);
        e.initial.values[3]=0;
        e.native.set("ELECTRICAL MASTER BATTERY:Main_Battery",1);
        e.native.set("L:DUCKWORKS_SWITCH_BATCART_Position",1);
        e.native.set("L:Lovis_Persistence_Ready",2);
        await e.start("create");
        const scheduler=new Scheduler(programs.variants[variant].programs);
        e.env.xml=(owner,dt)=>scheduler.tick(owner,dt);
        await e.owner.frame(0.2);
        assert.equal(e.owner.state.values[3],0,variant+" must not refill an empty battery");
    }
});
test("browser detects backwards SDK time and reloads the last checkpoint under a new incarnation",async t=>{
    const options={time:100},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["clock-reset retained"]};
    initial.values.splice(0,4,20,21,90,90);
    await driver.start("create",initial);
    for(let i=0;i<26;++i)await e.tick();
    const token=driver.token;options.time=0;
    await e.tick();assert.equal(driver.restart,true);
    await e.tick();assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.notEqual(driver.token,token);assert.equal(driver.owner.state.values[0],20);
    for(let i=0;i<4;++i)await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
});
test("unknown browser checkpoint receipt fences without retrying a mutation that reached storage",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,100,100);await driver.start("create",initial);
    for(let i=0;i<10;++i)await e.tick();
    options.dropCheckpointReply=true;
    for(let i=0;i<14;++i)await e.tick();
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.match(driver.owner.reason,/commbus_reply_unknown_no_retry/);
    const count=e.requests.length;await e.tick();assert.equal(e.requests.length,count);
});
test("stop diagnostics reset on owner start and distinguish an unclassified failure",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,100,100);
    e.a.vars.get("Lovis_Persistence_Stop_Reason").value=8;
    await driver.start("create",initial);
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,0);
    driver.owner.fence(new Error("unclassified_failure"));
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,99);
    assert.equal(driver.firstFailure,"unclassified_failure");
});
test("rejected cockpit restoration logs the outbound controls without publishing or retrying",async t=>{
    for(const invalid of [
        {name:"L:CarbHeatLock",unit:"number",value:2,previous:0},
        {name:"L:Duckworks_Cowl_Position_1",unit:"number",value:-1,previous:-200},
        {name:"L:Duckworks_Cowl_Position_2",unit:"number",value:16384,previous:16758.45332}
    ]) {
        const e=browserSetup(t);
        if(invalid.name.includes("Cowl_Position"))
            e.a.vars.set(invalid.name.slice(2),{id:3000190,value:invalid.previous});
        await e.tick();
        const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,20,20,100,100);
        await driver.start("create",initial);
        const outputs=[
            {name:"L:DC3_manifold_gauge_select",unit:"number",value:1,previous:0},
            invalid
        ];
        await assert.rejects(driver.rpc("publish",{sequence:1,outputs}),
            {message:"invalid_cockpit_control_restore"});
        assert.ok(e.diagnostics.some(args=>
            args[0]==="LoVis rejected cockpit restore outputs: "+JSON.stringify(outputs)));
        assert.equal(e.a.vars.get("DC3_manifold_gauge_select").value,0);
        assert.equal(e.a.vars.get(invalid.name.slice(2)).value,invalid.previous);
        assert.equal(e.requests.filter(request=>request.operation==="publish").length,1);
    }
});
test("restoration stop diagnostics preserve the first reported reason",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();
    for(const [reason,code] of [
        ["fuel_selector_restore_interrupted",9],
        ["invalid_fuel_selector_restore",12],
        ["projection_unknown",14],
        ["unsupported_output_no_projection",15],
        ["invalid_cockpit_control_restore",24]
    ]) {
        driver.makeOwner();
        driver.report(reason);
        driver.report("owner_fenced_or_stopped");
        assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,code);
        assert.equal(driver.firstFailure,reason);
    }
});
test("a frozen SDK clock does not consume maintenance time or execute wear/service while paused",async t=>{
    const options={},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,80,80);await driver.start("create",initial);
    for(let i=0;i<12;++i)await e.tick();
    const before=JSON.stringify(driver.owner.state),elapsed=driver.owner.elapsed;
    options.freezeClock=true;e.a.vars.get("Lovis_Service_Aircraft").value=1;
    for(let i=0;i<24;++i)await e.tick();
    assert.equal(JSON.stringify(driver.owner.state),before);
    assert.equal(driver.owner.elapsed,elapsed);
    options.freezeClock=false;await e.tick();
    assert.ok(driver.owner.state.values[0]>20);
});
test("a reply delayed during pause remains pending and is accepted after resume",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,80,80);await driver.start("create",initial);
    await e.tick();
    options.freezeClock=true;options.holdPublishReply=true;
    await e.tick();
    assert.equal(driver.owner.pending,true);
    assert.ok(options.pendingPublishReceipt);
    e.pulseDeadlines(31);
    e.native.set("MOTION SIMULATION",0);
    e.pulseDeadlines(64);await e.flush();
    assert.equal(driver.owner.phase,"ready");
    assert.equal(driver.owner.pending,true);
    e.native.set("MOTION SIMULATION",1);
    e.pulseDeadlines(31);await e.flush();
    assert.equal(driver.owner.phase,"ready");
    options.holdPublishReply=false;options.onReply(e.a,options.pendingPublishReceipt);
    await e.flush();options.freezeClock=false;await e.tick();
    assert.equal(driver.owner.phase,"ready",driver.owner.reason);
    assert.equal(driver.owner.pending,false);
});
test("a missed pause transition after a long timer gap restarts the active deadline",async t=>{
    const options={rpcTimeoutMs:30,now:1000},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,80,80);await driver.start("create",initial);
    await e.tick();options.holdPublishReply=true;await e.tick();
    e.pulseDeadlines(31);
    options.now+=12000;e.pulseDeadlines(1);await e.flush();
    assert.equal(driver.owner.phase,"ready");
    e.pulseDeadlines(31);await e.flush();
    assert.equal(driver.owner.phase,"ready");
    e.pulseDeadlines(1);await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
});
test("a lost reply still fences after active time following a pause without retry",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,80,80);await driver.start("create",initial);
    await e.tick();
    options.holdPublishReply=true;e.native.set("MOTION SIMULATION",0);
    await e.tick();
    e.pulseDeadlines(64);await e.flush();
    assert.equal(driver.owner.phase,"ready");
    e.native.set("MOTION SIMULATION",1);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    const count=e.requests.length;
    options.holdPublishReply=false;options.onReply(e.a,options.pendingPublishReceipt);
    await e.flush();await e.tick();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(e.requests.length,count);
});
test("an invalid motion status fences an unresolved owner request without retry",async t=>{
    const options={rpcTimeoutMs:30},e=browserSetup(t,options);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,80,80);await driver.start("create",initial);
    await e.tick();options.holdPublishReply=true;await e.tick();
    e.native.set("MOTION SIMULATION",2);e.pulseDeadlines(1);await e.flush();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"invalid_motion_simulation");
    const count=e.requests.length;await e.tick();assert.equal(e.requests.length,count);
});
test("generated EFB page renders owner logs, waits for saved clear acknowledgement and never uses shared storage",async t=>{
    const e=browserSetup(t);await e.tick();
    const context=e.view(),elements=new Map();
    const tabs=["tab-dispatch","tab-service","tab-flight","tab-shop","tab-settings"].map(tab=>({
        dataset:{tab},setAttribute(){},classList:{add(){},remove(){}}
    }));
    const root={querySelector:name=>{
        if(!elements.has(name))elements.set(name,{textContent:"",innerHTML:"",disabled:false,
            setAttribute(){},classList:{add(){},remove(){},toggle(){}}});
        return elements.get(name);
    },querySelectorAll:selector=>selector.startsWith(".lovis-tab-btn")?tabs:[],
    addEventListener(){},classList:{add(){},remove(){}}};
    let App;
    context.msfssdk={
        DisplayComponent:class {onAfterRender(){}},
        FSComponent:{createRef:()=>({instance:root,getOrDefault:()=>root}),
            buildComponent:(type,props,...children)=>({type,props,children})},
        Subject:{create:()=>({})}
    };
    context.EFB_API={use:type=>{App=type;}};context.setInterval=()=>1;context.clearInterval=()=>{};
    vm.runInContext(fs.readFileSync(path.join(generatedDirectory,"LovisAutomaticOwner20261122-efb.js"),"utf8"),context);
    const Page=new App().render().type,page=new Page();
    page.onAfterRender();await e.flush();
    assert.match(root.querySelector("#log-tbody").textContent,/UNAVAILABLE/);
    assert.equal(page.maintenanceStatus(),"gauge");
    root.querySelector("#first-run-preset").value="0";
    await page.initializeOwnerRecord();assert.ok(e.f.files().length>0);
    const initializedFiles=e.f.files();
    await page.initializeOwnerRecord();assert.deepEqual(e.f.files(),initializedFiles);await e.tick();
    for(let i=0;i<12;++i)await e.tick();
    await page.refreshOwnerLog();assert.equal(page.maintenanceStatus(),"ready",JSON.stringify({
        phase:e.driver().owner.phase,stop:e.a.vars.get("Lovis_Persistence_Stop_Reason"),
        status:root.querySelector("#first-run-status").textContent,log:root.querySelector("#owner-log-status").textContent
    }));
    const before=JSON.stringify(e.driver().owner.state),sequence=e.driver().owner.sequence;
    await page.prepareGeneratorTest(1);
    const snapshot=JSON.parse(root.querySelector("#generator-preparation-snapshot").textContent);
    assert.equal(snapshot.title,e.driver().owner.title);
    assert.equal(snapshot.owner,e.driver().token);
    assert.equal(snapshot.generator,1);
    assert.equal(snapshot.confirm,false);
    assert.equal(snapshot.ownerStateFields.length,snapshot.ownerWorkingState.values.length);
    assert.ok(snapshot.savedCheckpoint.revision>=1);
    assert.match(snapshot.savedCheckpoint.checksum,/^[a-f0-9]{16}$/);
    assert.equal(snapshot.ownerStateFields.length,snapshot.savedCheckpoint.state.values.length);
    assert.equal(JSON.stringify(e.driver().owner.state),before);
    assert.equal(e.driver().owner.sequence,sequence);
    e.a.vars.get("Lovis_Service_Aircraft").value=1;await e.tick();
    await page.refreshOwnerLog();
    assert.match(root.querySelector("#log-tbody").innerHTML,/LINE SVC/);
    await page.clearOwnerLog();assert.ok(page.clearPending);
    assert.match(root.querySelector("#owner-log-status").textContent,/WAITING/);
    await e.tick();await page.refreshOwnerLog();
    assert.equal(page.clearPending,null);
    assert.match(root.querySelector("#owner-log-status").textContent,/CLEAR SAVED/);
    page.logClient={clear:async()=>{throw new Error("clear_test_active");}};
    await page.clearOwnerLog();
    assert.match(root.querySelector("#owner-log-status").textContent,/LOG NOT CLEARED: ACTIVE GENERATOR TEST/);
    assert.equal(page.clearPending,null);
    page.logClient={clear:async()=>{throw new Error("clear_fuel_restore_active");}};
    await page.clearOwnerLog();
    assert.match(root.querySelector("#owner-log-status").textContent,/UNCERTAIN FUEL RESTORATION REQUIRES REVIEW/);
    assert.equal(e.stores.has("LOVIS_DC3_MX_LOG"),false);
    page.onClose();
});
test("generated EFB controls apply and recover each generator through the real WASM owner",async t=>{
    for(const generator of [1,2]) {
        const {e,driver}=await poweredBrowserGeneratorTest(t);
        const context=e.view(),elements=new Map(),copies=[];
        const tabs=["tab-dispatch","tab-service","tab-flight","tab-shop","tab-settings"].map(tab=>({
            dataset:{tab},setAttribute(){},classList:{add(){},remove(){}}
        }));
        const root={querySelector:name=>{
            if(!elements.has(name))elements.set(name,{textContent:"",innerHTML:"",disabled:false,
                setAttribute(){},classList:{add(){},remove(){},toggle(){}}});
            return elements.get(name);
        },querySelectorAll:selector=>selector.startsWith(".lovis-tab-btn")?tabs:[],
        addEventListener(){},classList:{add(){},remove(){}}};
        let App;
        context.msfssdk={
            DisplayComponent:class {onAfterRender(){}},
            FSComponent:{createRef:()=>({instance:root,getOrDefault:()=>root}),
                buildComponent:(type,props,...children)=>({type,props,children})},
            Subject:{create:()=>({})}
        };
        context.EFB_API={use:type=>{App=type;}};
        context.navigator={clipboard:{writeText:async text=>{copies.push(text);}}};
        context.setInterval=()=>1;context.clearInterval=()=>{};
        vm.runInContext(fs.readFileSync(path.join(generatedDirectory,"LovisAutomaticOwner20261122-efb.js"),"utf8"),context);
        const Page=new App().render().type,page=new Page();
        page.onAfterRender();await e.flush();
        await page.prepareGeneratorTest(generator);
        assert.ok(page.generatorPrepared,root.querySelector("#generator-preparation-status").textContent);
        await page.copyGeneratorSnapshot();page.armGeneratorExecution();
        await page.executePreparedGeneratorTest();
        assert.match(root.querySelector("#generator-preparation-status").textContent,/TEST_DEMAND_SAVED/);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen"+generator)],1);
        await page.reviewGeneratorMarkers();
        await page.prepareGeneratorRecovery();
        assert.ok(page.generatorPrepared,root.querySelector("#generator-preparation-status").textContent);
        await page.copyGeneratorSnapshot();page.armGeneratorExecution();
        await page.executePreparedGeneratorTest();
        assert.match(root.querySelector("#generator-preparation-status").textContent,/TEST_DEMAND_CLEARED/);
        assert.equal(driver.owner.state.values[meta.fields.indexOf("L:Lovis_Fail_Gen"+generator)],0);
        assert.equal(copies.length,2);
        assert.match(driver.owner.state.log[0],/:RECOVERED$/);
        page.onClose();
    }
});
test("unrelated aircraft variable removal does not invalidate the user aircraft maintenance owner",async t=>{
    const e=setup(t);await e.start("create");await e.owner.frame(0.2);
    const sequence=e.owner.sequence;e.a.reset(1,17);
    await e.owner.frame(0.2);
    assert.equal(e.owner.phase,"ready");assert.equal(e.owner.sequence,sequence+1);
});
test("service completion is durable immediately even when the original log deduplicates its entry",async t=>{
    const e=setup(t);e.initial.values.splice(0,4,29,29,100,99.79);await e.start("create");
    e.native.set("L:Lovis_Service_Aircraft",1);
    assert.equal((await e.owner.frame(0.2)).checkpoint,true);
    const originalLog=e.owner.state.log.slice();
    e.env.xml=owner=>owner.set("L:Lovis_Battery_Charge_Pct","number",99.7);
    e.native.set("L:Lovis_Service_Aircraft",1);
    const receipt=await e.owner.frame(0.2);
    assert.equal(receipt.checkpoint,true);assert.equal(receipt.wearDue,false);
    assert.deepEqual(e.owner.state.log,originalLog);
    const battery=e.owner.state.values[3];
    e.a.reset();
    const fresh=setup(t,{},e.f);await fresh.start("open");
    assert.equal(fresh.owner.state.values[3],battery);
    assert.deepEqual(fresh.owner.state.log,originalLog);
});
test("fencing during an asynchronous publication prevents a later commit",async t=>{
    const e=setup(t);await e.start("create");
    const publish=e.env.publish;let commits=0;
    e.env.publish=async writes=>{await publish(writes);e.owner.fence(new Error("external_stop"));};
    e.env.commit=async()=>{++commits;throw new Error("must_not_commit");};
    e.native.set("L:Lovis_Service_Aircraft",1);
    await assert.rejects(e.owner.frame(0.2),/owner_fenced_or_stopped/);
    assert.equal(commits,0);
    e.a.reset();const fresh=setup(t,{},e.f);await fresh.start("open");
    assert.equal(fresh.owner.state.values[0],10);
});
test("a stopped browser owner makes logs unavailable and refuses new clear requests",async t=>{
    const e=browserSetup(t);await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["retained log"]};
    initial.values.splice(0,4,20,20,100,100);await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const receipt=await client.read();assert.equal(receipt.status,"log_read");
    driver.owner.fence(new Error("intentional_test_stop"));
    assert.equal((await client.read()).status,"log_unavailable");
    await assert.rejects(client.clear(),/log_unavailable/);
});
test("browser pilot report crosses native queue and survives checkpoint reopening",async t=>{
    const e=browserSetup(t);await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name==="L:Lovis_Wear_Enabled"?1:name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,20,20,100,100);await driver.start("create",initial);
    assert.equal(driver.owner.phase,"ready",driver.failure);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const report=client.newPilotReportId();
    const queued=await client.requestPilotSquawk("open",report,"ENGINE_1","Rough","Climb");
    await driver.owner.frame(0);
    const log=(await client.read()).state.log;
    assert.ok(log.some(line=>line.includes("PILOT_SQK_REQUEST:"+queued.id+":OPEN:"+report)));
    await assert.rejects(client.clear(),/clear_pilot_squawk_open/);
    const saved=await client.readCheckpoint({title:driver.owner.title,incarnation:driver.token,epoch:driver.epoch});
    assert.ok(saved.state.log.some(line=>line.includes(":OPEN:"+report)));
});
