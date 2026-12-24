"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,".."),source=path.join(root,"src","maintenance");
const generated=path.join(root,".build","maintenance"),prefix="LovisAutomaticOwner20261122";
const maintenanceOnly=process.argv.includes("--maintenance-only");
const {parse}=require(path.join(source,"LovisXmlMaintenanceBarrier20261121-rpn.cjs"));
const template=JSON.parse(fs.readFileSync(path.join(source,"programs-template.json"),"utf8"));
const packageVersion=JSON.parse(fs.readFileSync(path.join(root,"manifest.json"),"utf8")).package_version;
assert.ok(typeof packageVersion==="string"&&packageVersion.length>0,"Missing package version");
assert.deepEqual(template.metadata.mappings.map(mapping=>mapping.title),template.metadata.titles,
    "Aircraft mappings must match supported titles");
for(const mapping of template.metadata.mappings)
    assert.ok(["C-47","DC-3"].includes(mapping.airframe),"Invalid airframe: "+mapping.title);
const storeSource=fs.readFileSync(path.join(source,"LovisControlArchiveOwner-store.cpp"),"utf8");
for(const [nativeName,metadataName] of [["StateFieldNames","fields"],["ControlFieldNames","controls"]]) {
    const declaration=storeSource.match(new RegExp(nativeName+"\\[[^\\]]+\\] = \\{([\\s\\S]*?)\\};"));
    assert.ok(declaration,"Missing native field declaration: "+nativeName);
    const names=[...declaration[1].matchAll(/"([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(template.metadata[metadataName],names,"Owner metadata does not match "+nativeName);
}
const variants={};
for(const variant of ["classic","retrofit"]) {
    const xml=fs.readFileSync(path.join(source,variant+"-rpn.xml"),"utf8");
    const updates=[...xml.matchAll(/<Update Id="([^"]+)" Frequency="(\d+)">([\s\S]*?)<\/Update>/g)];
    assert.equal(updates.length,4,"Expected four relocated maintenance callbacks");
    assert.equal(new Set(updates.map(update=>update[1])).size,4);
    const programs=updates.map(update=>({kind:update[1],frequency:Number(update[2]),
        code:parse(update[3].replace(/<!--[\s\S]*?-->/g,comment=>comment.replace(/[^\r\n]/g," ")))}));
    const original=template.variants[variant];
    variants[variant]={source:original.source,sourceHash:original.sourceHash,
        outputHash:original.outputHash,programs,relocated:original.relocated};
}
const systems=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","systems.cfg"),"utf8");
const electricalSection=systems.match(/^\[ELECTRICAL\]\s*([\s\S]*?)(?=^\[|(?![\s\S]))/mi);
assert.ok(electricalSection,"Missing ELECTRICAL section");
const electrical=electricalSection[1];
const electricalComponentIndexes={};
for(const category of ["bus","battery","externalpower","generator","line","circuit"]) {
    const components={};
    const pattern=new RegExp("^"+category+"\\.(\\d+)\\s*=\\s*Name:([^#\\r\\n]+)","gim");
    for(const match of electrical.matchAll(pattern)) {
        const name=match[2].trim().toUpperCase();
        assert.ok(!Object.prototype.hasOwnProperty.call(components,name),
            "Duplicate "+category+" component name: "+name);
        components[name]=Number(match[1]);
    }
    electricalComponentIndexes[category]=components;
}
const battery=electrical.match(/^consumer\.1\s*=\s*([^;\r\n]+)/m)||
    electrical.match(/^battery\.1\s*=\s*([^;\r\n]+)/m);
assert.ok(battery,"Missing configured SHIP battery");
const capacity=battery[1].match(/(?:^|#)\s*Capacity\s*:\s*([^\s#]+)\s*(?:#|$)/i);
assert.ok(capacity,"Missing configured SHIP battery capacity");
const classicShipBatteryCapacityAh=Number(capacity[1]);
assert.ok(Number.isFinite(classicShipBatteryCapacityAh)&&classicShipBatteryCapacityAh>0,
    "Invalid configured SHIP battery capacity");
const programs={metadata:{...template.metadata,classicShipBatteryCapacityAh,electricalComponentIndexes,
    fuelSelectorRestoreEnabled:true,parkedLeakEnabled:true},variants};
const flightModel=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","flight_model.cfg"),"utf8");
const cargoCompartments=[
    {name:"A",start:0,end:86,capacity:600},
    {name:"B",start:86,end:136.5,capacity:800},
    {name:"C",start:136.5,end:177.5,capacity:1000},
    {name:"D",start:177.5,end:273.5,capacity:3000},
    {name:"E",start:273.5,end:372.5,capacity:3000},
    {name:"F",start:372.5,end:450.5,capacity:2400},
    {name:"G",start:450.5,end:538,capacity:1300},
    {name:"H",start:538,capacity:350}
];
function payloadStations(model) {
    const matches=[...model.matchAll(/^station_load\.(\d+)\s*=\s*([^,\r\n]+),\s*([^,\r\n]+),\s*[^,\r\n]+,\s*[^,\r\n]+,\s*([^,\r\n]+),/gim)];
    const result=matches.map((match,index)=>{
        assert.equal(Number(match[1]),index,"Payload stations must be consecutive");
        const arm=Number(match[3]);
        assert.ok(Number.isFinite(arm),"Invalid payload station arm");
        const compartment=cargoCompartments.find(zone=>-arm*12>=zone.start&&(zone.end===undefined||-arm*12<zone.end));
        assert.ok(compartment,"Payload station outside reference cargo compartments: "+match[4].trim());
        return {name:match[4].trim(),arm,compartment:compartment.name};
    });
    const count=model.match(/^max_number_of_stations\s*=\s*(\d+)/mi);
    assert.ok(count && result.length===Number(count[1]),"Payload station count mismatch");
    return result;
}
const stations=payloadStations(flightModel);
const emptyArmMatch=flightModel.match(/^empty_weight_CG_position\s*=\s*([^,\r\n]+)/mi);
assert.ok(emptyArmMatch && Number.isFinite(Number(emptyArmMatch[1])),"Missing empty CG arm");
const fuelTanks=[["LeftMain","LEFT MAIN"],["RightMain","RIGHT MAIN"],["Center1","CENTER"],["Center2","CENTER2"]]
    .map(([key,name])=>{
        const match=flightModel.match(new RegExp("^"+key+"\\s*=\\s*([^,\\r\\n]+),\\s*[^,\\r\\n]+,\\s*[^,\\r\\n]+,\\s*([^,\\r\\n]+)","mi"));
        assert.ok(match && Number.isFinite(Number(match[1])) && Number(match[2])>0,"Invalid fuel tank: "+key);
        return {name,arm:Number(match[1]),capacity:Number(match[2])};
    });
let c47FlightModel=flightModel;
for(const [name,value] of [
    ["max_gross_weight","31100 ; provisional C-47 takeoff limit, pounds"],
    ["CG_aft_limit","0.28 ; AN 01-40NC-60 C-47 aft balance limit, 28% MAC"],
    ["max_indicated_speed","173.7953 ; provisional 200 mph UI reference at or below 29,000 lb"],
    ["approach_speed","76.0355 ; provisional C-47 87.5 mph powered approach at 27,000 lb"]
]) {
    const pattern=new RegExp("^"+name+"\\s*=.*$","gm");
    assert.equal([...c47FlightModel.matchAll(pattern)].length,1,"Expected one flight-model setting: "+name);
    c47FlightModel=c47FlightModel.replace(pattern,name+" = "+value);
}
if(!maintenanceOnly)fs.writeFileSync(path.join(root,"SimObjects","Airplanes","lovis-c47","flight_model.cfg"),c47FlightModel);
const cargoStationLines=[
    "station_load.0 = 170, -5.83, -1.41831, -0.186864, Pilot, 1",
    "station_load.1 = 170, -5.83, 1.41831, -0.186864, Copilot, 2",
    "station_load.2 = 0, -9.583333, 0, 0, Cargo B, 6",
    "station_load.3 = 0, -12.833333, 0, 0, Cargo C, 6",
    "station_load.4 = 0, -18.875, 0, 0, Cargo D 1, 6",
    "station_load.5 = 0, -26.916667, 0, 0, Cargo E 1, 6",
    "station_load.6 = 0, -34.291667, 0, 0, Cargo F, 6",
    "station_load.7 = 0, -41.091667, 0, 0, Cargo G 1, 6",
    "station_load.8 = 0, -18.875, 0, 0, Cargo D 2, 6",
    "station_load.9 = 0, -26.916667, 0, 0, Cargo E 2, 6",
    "station_load.10 = 0, -41.091667, 0, 0, Cargo G 2, 6"
];
const cargoPattern=/^station_load\.\d+\s*=.*(?:\r?\n|$)/gim;
assert.equal([...c47FlightModel.matchAll(cargoPattern)].length,11,"Expected eleven original cargo stations");
let cargoIndex=0;
const cargoModel=c47FlightModel.replace(cargoPattern,()=>cargoStationLines[cargoIndex++]+"\n")
    .replace("; seat pitch 39\", 18 seat configuration, avg pax weight 154 lbs",
        "; Cargo arms use AN 01-40NC-60 centroids; simulator datum mapping is provisional.");
const cargoStations=payloadStations(cargoModel);
if(!maintenanceOnly)fs.writeFileSync(path.join(root,"SimObjects","Airplanes","lovis-c47-cargo","flight_model.cfg"),cargoModel);
const troopModel=cargoModel
    .replace("Cargo D 1, 6","Troops D 10 positions, 3")
    .replace("Cargo E 1, 6","Troops E 10 positions, 3")
    .replace("Cargo F, 6","Troops F 7 positions, 3")
    .replace("Cargo D 2, 6","Cargo D, 6")
    .replace("Cargo E 2, 6","Cargo E, 6");
assert.notEqual(troopModel,cargoModel,"Troop payload stations were not generated");
const troopStations=payloadStations(troopModel);
if(!maintenanceOnly)fs.writeFileSync(path.join(root,"SimObjects","Airplanes","lovis-c47-troop","flight_model.cfg"),troopModel);
let dc3CargoIndex=0;
const dc3Cargo=flightModel.replace(cargoPattern,()=>cargoStationLines[dc3CargoIndex++]+"\n")
    .replace('; seat pitch 39", 18 seat configuration, avg pax weight 154 lbs',
        "; C-47 cargo centroids are a provisional proxy; simulator datum mapping is unverified.");
assert.equal(dc3CargoIndex,cargoStationLines.length,"Expected eleven DC-3 cargo stations");
const dc3Configurations={cargo:payloadStations(dc3Cargo)};
if(!maintenanceOnly)fs.writeFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3-cargo","flight_model.cfg"),dc3Cargo);
const firstRowArm=stations[2].arm;
for(const [key,label,positions,pitch,forwardShift] of [
    ["21-seat","21-seat",3,38,0],["28-seat","28-seat",4,37,18],["sleeper","sleeper",2,39,0]
]) {
    let rows=0;
    const model=flightModel.replace(
        /^(station_load\.[2-8]\s*=\s*[^,\r\n]+,\s*)([^,\r\n]+)(,\s*[^,\r\n]+,\s*[^,\r\n]+,\s*)[^,\r\n]+(,\s*3.*)$/gim,
        (_line,prefix,_oldArm,middle,suffix)=>{
            const arm=Number((firstRowArm+(forwardShift-rows*pitch)/12).toFixed(6));
            return prefix+arm+middle+positions+(key==="sleeper" ? " berths Row " : " seats Row ")+(++rows)+suffix.replace(/\s*;.*$/, "");
        })
        .replace('; seat pitch 39", 18 seat configuration, avg pax weight 154 lbs',
            "; "+label+" row positions use an unverified simulator-datum anchor and "+pitch+"-inch pitch.");
    assert.equal(rows,7,"Expected seven DC-3 passenger rows for "+label);
    dc3Configurations[key]=payloadStations(model);
    if(!maintenanceOnly)fs.writeFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3-"+key,"flight_model.cfg"),model);
}
const planning={stations,fuelTanks,emptyArm:Number(emptyArmMatch[1]),cargoCompartments,
    cargoTitles:["LoVis C-47 - Cargo Configuration - Classic","LoVis C-47 - Cargo Configuration - Retrofit"],cargoStations,
    troopTitles:["LoVis C-47 - Troop Configuration - Classic","LoVis C-47 - Troop Configuration - Retrofit"],troopStations,
    dc3Configurations};
const civilianTitles=template.metadata.mappings.filter(mapping=>mapping.airframe==="DC-3")
    .map(mapping=>mapping.title);
assert.ok(civilianTitles.length>0,"No civilian airframes mapped");
for(const title of civilianTitles)
    assert.ok(typeof title==="string"&&!/[<>&'\x00-\x1f]/.test(title),"Unsafe aircraft title for RPN");
const identityCode="0\n"+civilianTitles.map(title=>
    "                    (A:TITLE, string) '"+title+"' scmp 0 == or").join("\n")+
    "\n                    (A:TITLE, string) 'LOVIS_IMPORT_V1_DC3_CLASSIC_' sstr 0 == or"+
    "\n                    (A:TITLE, string) 'LOVIS_IMPORT_V1_DC3_RETROFIT_' sstr 0 == or"+
    "\n                    (A:TITLE, string) 'LoVis DC-3 - ' sstr 0 == or"+
    "\n                    (A:TITLE, string) 'LoVis DST - ' sstr 0 == or"+
    "\n                    (&gt;L:Lovis_Airframe_Civil, bool)";
const identityXml="<ModelBehaviors>\n    <Template Name=\"Lovis_Airframe_Identity\">\n"+
    "        <Component ID=\"Lovis_Airframe_Identity\">\n"+
    "            <UseTemplate Name=\"ASOBO_GT_Update\">\n                <FREQUENCY>10</FREQUENCY>\n"+
    "                <UPDATE_CODE>\n                    "+identityCode+"\n                </UPDATE_CODE>\n"+
    "            </UseTemplate>\n        </Component>\n    </Template>\n</ModelBehaviors>\n";
if(!maintenanceOnly)fs.writeFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","Airframe.xml"),identityXml);
const aircraftIdentity=fs.readFileSync(path.join(source,"LovisAircraftIdentity20261204.js"),"utf8");
const flightLog=fs.readFileSync(path.join(source,"LovisFlightLog20261220.js"),"utf8");
const efbPageSource=fs.readFileSync(path.join(source,"efb-page.js"),"utf8");
const efbPage=require("./Select-EfbVariant.cjs")(efbPageSource,"public");
const efbSourceId=require("node:crypto").createHash("sha256").update(efbPageSource).digest("hex").slice(0,16);
const runtime=aircraftIdentity+"\n"+flightLog+"\n"+fs.readFileSync(path.join(source,"LovisParkedLeak.js"),"utf8")+"\n"+
    [".js","-rpn.js"].map(suffix=>fs.readFileSync(path.join(source,prefix+suffix),"utf8")).join("\n")+
    "\nwindow.LovisAutomaticOwnerPrograms20261122="+JSON.stringify(programs)+";\n"+
    fs.readFileSync(path.join(source,prefix+"-browser.js"),"utf8");
const gauge=fs.readFileSync(path.join(source,prefix+"-gauge.js"));
const efb="window.LovisAutomaticOwnerMetadata20261122="+JSON.stringify({
    packageVersion,efbSourceId,fields:template.metadata.fields,controls:template.metadata.controls,mappings:template.metadata.mappings,
    electricalComponentIndexes,planning,maintenanceItems:template.metadata.maintenanceItems,
    maintenanceSupplies:template.metadata.maintenanceSupplies,serviceItems:template.metadata.serviceItems
})+";\n"+aircraftIdentity+"\n"+flightLog+"\n"+fs.readFileSync(path.join(source,prefix+"-browser.js"),"utf8")+"\n"+
    efbPage;
fs.mkdirSync(generated,{recursive:true});
fs.writeFileSync(path.join(generated,prefix+"-programs.json"),JSON.stringify(programs,null,2));
fs.writeFileSync(path.join(generated,prefix+"-runtime.js"),runtime);
fs.writeFileSync(path.join(generated,prefix+"-gauge.js"),gauge);
fs.writeFileSync(path.join(generated,prefix+"-efb.js"),efb);
function assertNoOwnerWrites(xml,sourceName) {
    const masked=xml.toString("latin1").replace(/<!--[\s\S]*?-->/g,"");
    for(const field of template.metadata.fields) {
        const escaped=field.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
        assert.equal(new RegExp("\\((?:&gt;|>)\\s*"+escaped+"\\s*(?:,|\\))").test(masked),false,
            sourceName+" still writes an owner field: "+field);
    }
}
assertNoOwnerWrites(fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","Hydraulics.xml")),
    "Shared hydraulic model behavior");
assertNoOwnerWrites(fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","CabinHeat.xml")),
    "Cabin heating model behavior");
assertNoOwnerWrites(fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","Oxygen.xml")),
    "Crew oxygen model behavior");
assertNoOwnerWrites(fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","Deice.xml")),
    "Pitot heater and de-icer boot valve model behavior");
assertNoOwnerWrites(fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","GroundEquipment.xml")),
    "Ground equipment and hot-brake smoke model behavior");
for(const [variant,filename]of [["classic","dc3_interior.xml"],["retrofit","dc3_interior_retrofit.xml"]]) {
    const modelPath=path.join(root,"SimObjects","Airplanes","lovis-dc3","model.common",filename);
    let xml=fs.readFileSync(modelPath,"utf8");
    const oil=xml.match(/<NODE_ID>OilCut_emerg<\/NODE_ID>[\s\S]*?<\/UseTemplate>/);
    assert.ok(oil,"Missing fire-panel oil cutoff: "+filename);
    let control=oil[0];
    for(const [tag,value] of [["ONVAR",1],["OFFVAR",0]]) {
        const pattern=new RegExp("<"+tag+">([\\s\\S]*?)<\\/"+tag+">");
        const existing=control.match(pattern);
        assert.ok(existing,"Missing oil cutoff "+tag+": "+filename);
        const legacy=value+" (&gt;L:OilCut_emerg, bool)";
        const code=legacy+" (L:ExtinguisherSelector, number) 0 == if{ "+value+
            " (&gt;L:Left_engine_oilcut, bool) } els{ "+value+" (&gt;L:right_engine_oilcut, bool) }";
        const normalize=text=>text.replace(/\s/g,"");
        assert.ok([legacy,code].some(known=>normalize(known)===normalize(existing[1])),
            "Unrecognized oil cutoff "+tag+": "+filename);
        control=control.replace(pattern,"<"+tag+">"+code+"</"+tag+">");
    }
    xml=require("./Build-GroundEquipmentVisibility.cjs").patchHotBrakeSmoke(xml.replace(oil[0],control));
    if(!maintenanceOnly&&xml!==fs.readFileSync(modelPath,"utf8"))fs.writeFileSync(modelPath,xml);
    assertNoOwnerWrites(xml,"Native "+variant+" XML");
    fs.writeFileSync(path.join(generated,prefix+"-"+variant+".xml"),xml);
}
const gaugeTarget=path.join(root,"html_ui","Pages","VCockpit","Instruments","LovisDC3","LovisPersistence.js");
const efbTarget=path.join(root,"html_ui","efb_ui","efb_apps","LovisDC3Logbook","LovisDC3Logbook.js");
fs.writeFileSync(gaugeTarget,Buffer.concat([Buffer.from(runtime+"\n"),gauge]));
fs.writeFileSync(efbTarget,efb);
if(maintenanceOnly) {
    console.log("Generated maintenance runtime and EFB only; native WASM must be built separately.");
    return;
}
const {cargoLighting,cargoVariants}=require("./Build-CargoLighting.cjs");
for(const variant of cargoVariants) {
    const filename=path.join(root,"SimObjects","Airplanes",variant,"systems.cfg");
    const original=fs.readFileSync(filename,"utf8"),updated=cargoLighting(original);
    if(updated!==original)fs.writeFileSync(filename,updated);
}
const soundTarget=path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml");
for(const filename of ["LovisTireBlow.wav","LovisTireBlowInside.wav","LovisTireFlat.wav","LovisTireFlatInside.wav"])
    assert.ok(fs.statSync(path.join(path.dirname(soundTarget),filename)).size>44,"Missing packaged tire audio: "+filename);
fs.writeFileSync(soundTarget,require("./Build-TireSounds.cjs").integrateTireSounds(
    require("./Build-PreheaterSound.cjs").integrateShimmySound(fs.readFileSync(soundTarget,"utf8"))));
for(const [directory,filename] of [
    ["model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"],
    ["model.Cargo","dc3_Cargo_interior_LOD00.gltf"]
]) {
    const modelDirectory=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
    const modelPath=path.join(modelDirectory,filename);
    const model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
    fs.writeFileSync(path.join(modelDirectory,"LovisSperryControls.bin"),
        require("./Build-SperryModel.cjs").build(model));
    fs.writeFileSync(modelPath,JSON.stringify(model));
}
fs.copyFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.PaxLeftDoor","DC3_Hyd_SightBall.bin"),
    path.join(root,"SimObjects","Airplanes","lovis-dc3","model.Cargo","DC3_Hyd_SightBall.bin"));
for(const [directory,modelName] of [
    ["model.PaxLeftDoorMOD","dc3PAXL"],["model.cargoMOD","dc3_Cargo"],["model.PaxCargoMOD","dc3_PaxCargo"]
]) {
    const modelDirectory=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
    const modelPath=path.join(modelDirectory,modelName+"_interior_LOD00.gltf");
    const model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
    if(!model.animations.some(entry=>entry.name==="Lovis_Gear_HydPress")) {
        require("./Build-PreheaterModel.cjs").detach(model);
        require("./Build-CargoModel.cjs").alignHydraulics(model,modelDirectory);
        fs.writeFileSync(modelPath,JSON.stringify(model));
    }
    fs.copyFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.PaxLeftDoor","DC3_Hyd_SightBall.bin"),
        path.join(modelDirectory,"DC3_Hyd_SightBall.bin"));
}
if(process.env.LOVIS_DUCKWORKS_AIRCRAFT) {
    const cargoXml=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.Cargo","dc3_Cargo_interior.xml"),"utf8");
    for(const [directory,modelName] of [["model.PaxCargo","dc3_PaxCargo"],["model.PaxRightDoor","dc3PAXR"]]) {
        const target=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
        require("./Build-CargoModel.cjs").build(path.join(process.env.LOVIS_DUCKWORKS_AIRCRAFT,directory),
            target,modelName);
        fs.writeFileSync(path.join(target,modelName+"_interior.xml"),cargoXml
            .replace(/dc3_Cargo_interior_/g,modelName+"_interior_")
            .replace(/model\.Cargo\\/g,directory+"\\"));
    }
}
for(const [directory,modelName] of [
    ["model.PaxLeftDoor","dc3PAXL"],["model.Cargo","dc3_Cargo"],
    ["model.PaxCargo","dc3_PaxCargo"],["model.PaxRightDoor","dc3PAXR"],
    ["model.PaxLeftDoorMOD","dc3PAXL"],["model.cargoMOD","dc3_Cargo"],
    ["model.PaxCargoMOD","dc3_PaxCargo"]
]) {
    const modelPath=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory,
        modelName+"_interior_LOD00.gltf");
    const model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
    const animations=model.animations.filter(entry=>entry.name==="INSTRUMENT_NEEDLE_ALTIMETER_1000_2");
    assert.equal(animations.length,1,"Expected copilot altimeter animation: "+directory);
    const animation=animations[0];
    const names=animation.channels.map(channel=>model.nodes[channel.target.node].name);
    assert.equal(names.filter(name=>name==="altneedle1000B").length,1,"Missing copilot needle: "+directory);
    assert.ok(names.every(name=>name==="altneedle1000B"||name==="RadAltNeedle"),
        "Unexpected copilot altimeter target: "+directory);
    assert.ok(names.filter(name=>name==="RadAltNeedle").length<=1,"Duplicate radio needle: "+directory);
    if(names.includes("RadAltNeedle")) {
        animation.channels=animation.channels.filter(channel=>model.nodes[channel.target.node].name!=="RadAltNeedle");
        fs.writeFileSync(modelPath,JSON.stringify(model));
    }
    const radio=model.animations.filter(entry=>entry.name==="GAUGE_ndl_radioAlt");
    assert.equal(radio.length,1,"Expected radio altimeter animation: "+directory);
    assert.equal(radio[0].channels.length,1,"Unexpected radio altimeter channels: "+directory);
    const radioNode=radio[0].channels[0].target.node;
    assert.equal(model.nodes[radioNode].name,"RadAltNeedle","Missing radio needle: "+directory);
    assert.deepEqual(model.animations.filter(entry=>entry.channels.some(channel=>channel.target.node===radioNode))
        .map(entry=>entry.name),["GAUGE_ndl_radioAlt"],"Radio needle has competing animation: "+directory);
    // The copilot ASI reads the AFT pitot head, so its needle gets its own animation (same keyframes).
    const asi=model.animations.filter(entry=>entry.name==="GAUGE_ndl_asi_mph");
    assert.equal(asi.length,1,"Expected airspeed animation: "+directory);
    const copilotChannels=asi[0].channels.filter(channel=>model.nodes[channel.target.node].name==="copilotASIneedle");
    if(copilotChannels.length) {
        assert.equal(copilotChannels.length,1,"Duplicate copilot airspeed channel: "+directory);
        assert.ok(!model.animations.some(entry=>entry.name==="Lovis_ASI_Copilot_mph"),"Copilot airspeed already split: "+directory);
        const sampler=asi[0].samplers[copilotChannels[0].sampler];
        model.animations.push({name:"Lovis_ASI_Copilot_mph",
            channels:[{sampler:0,target:{...copilotChannels[0].target}}],samplers:[{...sampler}]});
        asi[0].channels=asi[0].channels.filter(channel=>channel!==copilotChannels[0]);
        fs.writeFileSync(modelPath,JSON.stringify(model));
    }
    assert.deepEqual(asi[0].channels.map(channel=>model.nodes[channel.target.node].name),["airspeedNeedle"],
        "Unexpected pilot airspeed targets: "+directory);
    const copilotAsi=model.animations.filter(entry=>entry.name==="Lovis_ASI_Copilot_mph");
    assert.equal(copilotAsi.length,1,"Expected copilot airspeed animation: "+directory);
    assert.deepEqual(copilotAsi[0].channels.map(channel=>model.nodes[channel.target.node].name),["copilotASIneedle"],
        "Unexpected copilot airspeed targets: "+directory);
}
const blower=require("./Build-BlowerPlacard.cjs");
const textureDirectory=path.join(root,"SimObjects","Airplanes","lovis-dc3","texture");
for(const [name,source] of [["BLOWER","LovisBlowerPlacard.rgba"],["OXYGEN","LovisOxygenPlacard.rgba"],
    ["AUTOPILOT_INOP","LovisAutopilotInop.rgba"],["PUMP_SELECTOR_INOP","LovisPumpSelectorInop.rgba"]]) {
    const placardPath=path.join(textureDirectory,"LOVIS_"+name+"_PLACARD_ALB.PNG.KTX2");
    fs.writeFileSync(placardPath,blower.artwork(
        fs.readFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2")),
        fs.readFileSync(path.join(generated,source))));
    fs.copyFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json"),placardPath+".json");
}
const fireTexture=path.join(textureDirectory,"LOVIS_FIRE_WARNING_ALB.PNG.KTX2");
fs.writeFileSync(fireTexture,blower.artwork(
    fs.readFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2")),
    fs.readFileSync(path.join(generated,"LovisFireWarning.rgba"))));
fs.copyFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json"),fireTexture+".json");
const streamerTexture=path.join(textureDirectory,"LOVIS_REMOVE_BEFORE_FLIGHT_ALB.PNG.KTX2");
fs.writeFileSync(streamerTexture,require("./Build-SperryArtwork.cjs").encode(
    fs.readFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2")),
    fs.readFileSync(path.join(generated,"LovisRemoveBeforeFlight.rgba")),1024,256));
fs.copyFileSync(path.join(textureDirectory,"LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json"),streamerTexture+".json");
const fireWarning=require("./Build-FireWarning.cjs");
for(const [directory,modelName] of [
    ["model.PaxLeftDoor","dc3PAXL"],["model.Cargo","dc3_Cargo"],
    ["model.PaxCargo","dc3_PaxCargo"],["model.PaxRightDoor","dc3PAXR"],
    ["model.PaxLeftDoorMOD","dc3PAXL"],["model.cargoMOD","dc3_Cargo"],
    ["model.PaxCargoMOD","dc3_PaxCargo"]
]) {
    const modelDirectory=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
    const modelPath=path.join(modelDirectory,modelName+"_interior_LOD00.gltf");
    const model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
    require("./Build-PreheaterModel.cjs").detach(model);
    fs.writeFileSync(path.join(modelDirectory,"LovisBlowerPlacard.bin"),
        blower.build(model,{retrofit:directory.endsWith("MOD"),directory:modelDirectory}));
    fs.writeFileSync(path.join(modelDirectory,"LovisFireWarning.bin"),fireWarning.build(model));
    require("./Build-CartIndicator.cjs").build(model);
    fs.writeFileSync(modelPath,JSON.stringify(model));
}
require("./Build-PreheaterModel.cjs").write();
require("./Build-WindowTravel.cjs").write(root);
require("./Build-TrimPlate.cjs").write(root);
console.log("Built maintenance runtime, EFB and callback programs from repository sources.");
