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
    const initial={values:meta.fields.map(n=>/Wear_/.test(n)?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values[0]=10;initial.values[1]=10;initial.values[2]=40;initial.values[3]=40;
    for(const [i,n]of meta.fields.entries())native.set(n,initial.values[i]);
    const failures=[],published=[];
    let owner,Instrument;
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
        if(!["hello","opened","committed","closed","projected","published","frame_ready","clear_requested","log_read",
            "checkpoint_read","checkpoint_read_unavailable","checkpoint_read_busy","journal_review","journal_review_unavailable"].includes(reply.status))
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
            return native.get(name)||0;
        },
        xml:owner=>{
            if(native.get("ELECTRICAL MASTER BATTERY:Main_Battery"))
                owner.set("L:Lovis_Model_Battery_Current","number",
                    owner.get("L:Lovis_Model_Battery_Current","number"));
        },
        async beginFrame(dt) {
            if(!options.freezeClock)options.time=(options.time??0)+dt;
            request("begin");
        },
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
        close:async()=>request("close")
    };
    owner=new Owner(env,{...meta,classicShipBatteryCapacityAh:
        require(path.join(generatedDirectory,"LovisAutomaticOwner20261122-programs.json")).metadata.classicShipBatteryCapacityAh});
    gauge._automaticOwner=owner;a.title(title);
    return {f,a,owner,gauge,native,initial,options,failures,published,env,request,
        start:mode=>{
            const mapping=meta.mappings.find(entry=>entry.title===title);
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
for (const version of [2,3,4,5]) test("legacy v"+version+" archives gain maintenance tracking without losing prior state", async t => {
    const e=setup(t);
    e.initial.log=["existing maintenance history"];
    e.initial.values[41]=123.5;
    e.initial.values[42]=456.25;
    e.initial.values[43]=72.5;e.initial.values[44]=11.25;
    if(version===5){e.initial.values[45]=12.5;e.initial.values[46]=34.5;}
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
        let raw=bytes.toString().replace('"version":6','"version":'+version)
            .replace(/"parent":"[^"]*"/,'"parent":"'+parent+'"')
            .replace(/,"checksum":"[^"]*"}$/,"}");
        for(const field of meta.fields.slice(47))raw=raw.replace(new RegExp(',"'+field+'":[^,}]+'),"");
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
    assert.equal(next.owner.state.values[41],version===2?821.18855232:123.5);
    assert.equal(next.owner.state.values[42],version===2?821.18855232*4:456.25);
    assert.equal(next.owner.state.values[43],version<4?100:72.5);
    assert.equal(next.owner.state.values[44],version<4?0:11.25);
    assert.equal(next.owner.state.values[45],version<5?50:12.5,"Unknown inspection history is due, not silently signed");
    assert.equal(next.owner.state.values[46],version<5?100:34.5);
    for(const supply of maintenanceMetadata.maintenanceSupplies)
        assert.equal(next.owner.state.values[meta.fields.indexOf("L:Lovis_"+supply.name)],supply.initial,supply.name);
    for(let i=69;i<114;i++)assert.equal(next.owner.state.values[i],0,"No invented component overhaul history");
    assert.deepEqual(e.f.files(),before,"Opening old records must not rewrite them");
    next.owner.state.values[41]=0;
    next.owner.state.values[43]=61.25;
    next.owner.state.values[44]=77.5;
    next.owner.state.values[45]=12.5;
    next.owner.state.values[46]=34.5;
    await next.owner.checkpoint();
    await next.env.close();
    const restored=setup(t,{},e.f);
    await restored.start("open");
    assert.equal(restored.owner.state.values[41],0,"An empty bank must remain empty");
    assert.equal(restored.owner.state.values[43],61.25);
    assert.equal(restored.owner.state.values[44],77.5);
    assert.equal(restored.owner.state.values[45],12.5);
    assert.equal(restored.owner.state.values[46],34.5);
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
        ["Fuel_Center_Water_Ml",10001],["Item_1_Cycles",0.5],["Item_1_History_Known",2]]) {
        const invalid=structuredClone(next.owner.state);
        invalid.values[index(field)]=value;
        assert.throws(()=>next.request("commit",{sequence:next.owner.sequence+1,
            state:invalid,checkpoint:true,clearApplied:false}),/invalid_or_stale_commit/,field);
    }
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
test("boot replacement is checkpointed by the native owner and preserves other supplies", async t => {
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
    e.native.set("L:Lovis_Cmd_Replace_Boots",1);
    await e.owner.frame(0.2);
    assert.deepEqual(e.failures,[]);
    assert.equal(e.owner.state.values[43],100);
    assert.equal(e.owner.state.values[44],0);
    assert.deepEqual(e.owner.state.values.slice(0,43),e.initial.values.slice(0,43));
    const saved=e.request("checkpoint_read").state;
    assert.equal(saved.values[43],100);
    assert.equal(saved.values[44],0);
    assert.ok(saved.log.some(line=>line.includes("DEICE BOOTS REPLACED")));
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
    assert.ok(e.owner.state.log[0].includes("NEW EVENT"));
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
                options.clockNow=options.dispatchTime+(condition==="expired"?2001:condition==="future"?-11:0);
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
    for(const delta of [2000,-10]) {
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
        if(!(options.dropCheckpointReply&&receipt.operation==="commit"&&receipt.checkpoint)&&
            !(options.dropCommitReply&&receipt.operation==="commit")&&
            !(options.dropProbeAnswer&&receipt.operation==="driver_probe_answer")&&
            !(options.dropPreparationAnswer&&receipt.operation==="generator_prepare_answer")&&
            !(options.dropExecutionAnswer&&receipt.operation==="generator_execute_answer"))
            queueMicrotask(()=>listeners.forEach(callback=>callback(JSON.stringify(receipt))));
    };
    options.onReply=relay;
    let currentTitle=meta.titles[0],Instrument;
    const native=new Map([["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1]]);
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
        if(name==="ELECTRICAL BATTERY LEVEL:1")return a.avars.get(name)??0;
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
test("browser electrical callback publishes indexed native bus voltage and battery current",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("EFB client reviews a saved generator journal even when the owner is fenced",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const marker="LOVIS_GENERATOR_TEST:"+"a".repeat(32)+":1:ACTIVE";
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("generated gauge drives real WASM, original cold control restore, service and automatic checkpoints",async t=>{
    const options={},e=browserSetup(t,options);e.stores.set("LOVIS_DC3_FUEL_L","3");
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===20)e.native.set("FUEL TANK SELECTOR:1",20);
    };
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
        const options={},e=browserSetup(t,options);e.stores.set("LOVIS_DC3_FUEL_R","3");
        options.onKeyEvent=(id,value)=>{
            if(observed&&id===65536+987&&value===20)
                e.native.set("FUEL TANK SELECTOR:2",20);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<30;++i)await e.tick(0.2);
        const events=e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
            .filter(output=>output.name==="K:FUEL_SELECTOR_2_SET");
        assert.deepEqual(events.map(output=>output.value),[20]);
        assert.deepEqual(e.a.keyEvents.filter(event=>event.id===65536+987).map(event=>event.value),[20]);
        const journal=e.requests.findIndex(p=>p.operation==="commit"&&p.body.checkpoint&&
            p.body.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:")));
        const dispatch=e.requests.findIndex(p=>p.operation==="publish"&&
            p.body.outputs.some(output=>output.name==="K:FUEL_SELECTOR_2_SET"));
        assert.ok(journal>=0&&journal<dispatch);
        if(observed) {
            assert.equal(driver.owner.phase,"ready",driver.owner.reason);
            assert.equal(e.gauge.cockpitRestored,true);
            assert.equal(driver.owner.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:")),false);
            assert.ok(e.requests.slice(dispatch+1).some(p=>p.operation==="commit"&&p.body.checkpoint&&
                !p.body.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:"))));
        } else {
            assert.equal(driver.owner.phase,"fenced");
            assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
            assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,10);
            assert.equal(e.gauge.cockpitRestored,false);
        }
    }
});
test("an uncertain fuel restoration is not automatically repeated after reopening",async t=>{
    const options={},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","2");
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30;++i)await e.tick(0.2);
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"fuel_selector_restore_unconfirmed");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,1);
    e.a.reset();
    const reopened=browserSetup(t,options,e.f);
    reopened.stores.set("LOVIS_DC3_FUEL_L","2");
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<30;++i)await reopened.tick(0.2);
    assert.equal(next.owner.phase,"fenced");
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.vars.get("Lovis_Persistence_Stop_Reason").value,16);
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("malformed fuel restoration markers remain fenced for review",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["LOVIS_FUEL_RESTORE:unrecognized"]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    assert.equal(driver.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    const client=e.view().window.LovisAutomaticOwnerBrowser20261122.createLogClient();
    const review=await client.reviewSavedJournal();
    assert.equal(review.state.log[0],"LOVIS_FUEL_RESTORE:unrecognized");
});
test("a lost fuel journal receipt cannot dispatch or be retried on reopen",async t=>{
    const options={dropCheckpointReply:true,rpcTimeoutMs:30},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","2");
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.pending,true);
    e.pulseDeadlines(32);await e.flush();
    assert.equal(driver.owner.reason,"commbus_reply_unknown_no_retry");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
    e.a.reset();options.dropCheckpointReply=false;
    const reopened=browserSetup(t,options,e.f);
    reopened.stores.set("LOVIS_DC3_FUEL_L","2");
    await reopened.tick();const next=reopened.driver();
    for(let i=0;i<15;++i)await reopened.tick(0.2);
    assert.equal(next.owner.reason,"fuel_selector_restore_previous_unknown");
    assert.equal(reopened.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("log clearing cannot erase an active fuel restoration marker",async t=>{
    const options={},e=browserSetup(t,options);e.stores.set("LOVIS_DC3_FUEL_L","2");
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<30&&!driver.owner.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:"));++i)
        await e.tick(0.2);
    const marker=driver.owner.state.log.find(line=>line.startsWith("LOVIS_FUEL_RESTORE:"));
    assert.ok(marker);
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
            packet.body.outputs.push({name:"K:FUEL_SELECTOR_SET",unit:"number",value:19});
        }
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<5;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_journal_unavailable");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426).length,0);
});
test("both cockpit selectors remain unchanged while the fuel journal is prepared",async t=>{
    const options={},e=browserSetup(t,options);
    e.stores.set("LOVIS_DC3_FUEL_L","2");e.stores.set("LOVIS_DC3_FUEL_R","3");
    options.beforeRequest=packet=>{
        if(packet.operation==="commit"&&packet.body.checkpoint&&
            packet.body.state.log.some(line=>line.startsWith("LOVIS_FUEL_RESTORE:")))
            e.a.vars.get("RightFuelSelector").value=1;
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick(0.2);
    assert.equal(driver.owner.reason,"fuel_selector_restore_interrupted");
    assert.equal(e.a.keyEvents.filter(event=>event.id===65536+426||event.id===65536+987).length,0);
});
test("cold fuel restoration does not change routing while aircraft is moving or cranking",async t=>{
    for(const condition of ["moving","starter"]){
        const e=browserSetup(t);e.stores.set("LOVIS_DC3_FUEL_L","2");
        if(condition==="moving")e.native.set("GROUND VELOCITY",3);
        else e.native.set("GENERAL ENG STARTER ACTIVE:1",1);
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
            controls:meta.controls.map(()=>0),log:[]};
        initial.values.splice(0,4,28,28,99,99);
        await driver.start("create",initial);
        for(let i=0;i<15;++i)await e.tick();
        assert.equal(driver.owner.phase,"ready",driver.owner.reason);
        assert.equal(e.gauge.cockpitRestored,true);
        assert.equal(e.a.vars.get("LeftFuelSelector").value,0);
        assert.ok(e.diagnostics.some(args=>String(args[0]).includes("skipped unsafe saved fuel selector")));
        const events=e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
            .filter(output=>output.name==="K:FUEL_SELECTOR_SET");
        assert.equal(events.length,0);
    }
});
test("cold fuel restoration maps both selectors and confirms both variants",async t=>{
    for(const entry of [
        {variant:"Classic",left:2,right:3,leftEvent:19,rightEvent:20,leftRead:19,rightRead:20},
        {variant:"Classic",left:1,right:4,leftEvent:6,rightEvent:7,leftRead:6,rightRead:7},
        {variant:"Retrofit",left:1,right:4,leftEvent:6,rightEvent:7,leftRead:4,rightRead:5}
    ]) {
        const options={},e=browserSetup(t,options);
        e.title(meta.mappings.find(mapping=>mapping.variant===entry.variant).title);
        e.stores.set("LOVIS_DC3_FUEL_L",String(entry.left));e.stores.set("LOVIS_DC3_FUEL_R",String(entry.right));
        options.onKeyEvent=(id,value)=>{
            if(id===65536+426&&value===entry.leftEvent)e.native.set("FUEL TANK SELECTOR:1",entry.leftRead);
            if(id===65536+987&&value===entry.rightEvent)e.native.set("FUEL TANK SELECTOR:2",entry.rightRead);
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("cold fuel restoration rejects invalid saved positions without publishing selector events",async t=>{
    const e=browserSetup(t);e.stores.set("LOVIS_DC3_FUEL_L","2junk");
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:[]};
    initial.values.splice(0,4,28,28,99,99);
    await driver.start("create",initial);
    for(let i=0;i<15;++i)await e.tick();
    assert.equal(driver.owner.phase,"fenced");
    assert.equal(driver.owner.reason,"invalid_legacy_fuel_selector:LOVIS_DC3_FUEL_L");
    assert.equal(e.a.vars.get("Lovis_Persistence_Stop_Reason").value,11);
    assert.equal(e.requests.filter(p=>p.operation==="publish").flatMap(p=>p.body.outputs)
        .some(o=>o.name==="K:FUEL_SELECTOR_SET"),false);
});
test("native fuel restore rejects a starter activated after browser preflight",async t=>{
    const options={},e=browserSetup(t,options);e.stores.set("LOVIS_DC3_FUEL_L","2");
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"))
            e.a.avars.set("GENERAL ENG STARTER ACTIVE:1",1);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("native fuel restore rejects a later conflicting cockpit selector output before any event",async t=>{
    for(const [key,local,event] of [
        ["LOVIS_DC3_FUEL_L","L:LeftFuelSelector","K:FUEL_SELECTOR_SET"],
        ["LOVIS_DC3_FUEL_R","L:RightFuelSelector","K:FUEL_SELECTOR_2_SET"]
    ]) {
        const options={},e=browserSetup(t,options);e.stores.set(key,"2");
        options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name===event))
                packet.body.outputs.push({name:local,unit:"number",value:0});
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const options={},e=browserSetup(t,options);e.stores.set("LOVIS_DC3_FUEL_L","2");
    options.beforeRequest=packet=>{
        if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name==="K:FUEL_SELECTOR_SET"))
            packet.body.outputs.unshift({name:"L:LeftFuelSelector",unit:"number",value:0});
    };
    options.onKeyEvent=(id,value)=>{
        if(id===65536+426&&value===19)e.native.set("FUEL TANK SELECTOR:1",19);
    };
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
        const options={},e=browserSetup(t,options);e.stores.set(key,"2");
        options.beforeRequest=packet=>{
            if(packet.operation==="publish"&&packet.body.outputs.some(o=>o.name===event)) {
                const index=packet.body.outputs.findIndex(o=>o.name===local&&o.value===2);
                packet.body.outputs.push(packet.body.outputs.splice(index,1)[0]);
            }
        };
        await e.tick();const driver=e.driver();driver.makeOwner();
        const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("CART redraws RANDOM after SDK reset on the same gauge",async t=>{
    const e=browserSetup(t);
    e.stores.set("LOVIS_CART_AVAILABILITY_MODE","2");
    ["Unavailable","Mode","Status","Request","Receipt"].forEach((name,index)=>
        e.a.vars.set("Lovis_Cart_"+name,{id:2010000+index,value:0}));
    let draws=0;
    e.context.Math=Object.assign(Object.create(Math),{random:()=>++draws===1?0.8:0.2});
    await e.tick();const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    await e.tick();
    const driver=e.driver();driver.makeOwner();
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    assert.equal(JSON.parse(e.stores.get("LOVIS_FAULT_EFFECTS_V1")).disabled,1);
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
test("fuel restoration stop diagnostics preserve the first reported reason",async t=>{
    const e=browserSetup(t);await e.tick();
    const driver=e.driver();
    for(const [reason,code] of [
        ["fuel_selector_restore_interrupted",9],
        ["invalid_fuel_selector_restore",12],
        ["projection_unknown",14],
        ["unsupported_output_no_projection",15]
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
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
    const root={querySelector:name=>{
        if(!elements.has(name))elements.set(name,{textContent:"",innerHTML:"",disabled:false});
        return elements.get(name);
    },querySelectorAll:()=>[]};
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
    await page.initializeOwnerRecord();assert.equal(e.f.files().length,0);
    await page.initializeOwnerRecord();await e.tick();
    for(let i=0;i<12;++i)await e.tick();
    await page.refreshOwnerLog();assert.equal(page.maintenanceStatus(),"ready");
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
        const root={querySelector:name=>{
            if(!elements.has(name))elements.set(name,{textContent:"",innerHTML:"",disabled:false});
            return elements.get(name);
        },querySelectorAll:()=>[]};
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
    const initial={values:meta.fields.map(name=>name.includes("Wear_")?100:0),
        controls:meta.controls.map(()=>0),log:["retained log"]};
    initial.values.splice(0,4,20,20,100,100);await driver.start("create",initial);
    const client=e.view().LovisAutomaticOwnerBrowser20261122.createLogClient();
    const receipt=await client.read();assert.equal(receipt.status,"log_read");
    driver.owner.fence(new Error("intentional_test_stop"));
    assert.equal((await client.read()).status,"log_unavailable");
    await assert.rejects(client.clear(),/log_unavailable/);
});
