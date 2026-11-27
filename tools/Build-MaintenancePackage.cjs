"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,".."),source=path.join(root,"src","maintenance");
const generated=path.join(root,".build","maintenance"),prefix="LovisAutomaticOwner20261122";
const {parse}=require(path.join(source,"LovisXmlMaintenanceBarrier20261121-rpn.cjs"));
const template=JSON.parse(fs.readFileSync(path.join(source,"programs-template.json"),"utf8"));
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
const systems=fs.readFileSync(path.join(root,"SimObjects","Airplanes","douglas-dc3","systems.cfg"),"utf8");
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
    fuelSelectorRestoreEnabled:false},variants};
const runtime=[".js","-rpn.js"].map(suffix=>fs.readFileSync(path.join(source,prefix+suffix),"utf8")).join("\n")+
    "\nwindow.LovisAutomaticOwnerPrograms20261122="+JSON.stringify(programs)+";\n"+
    fs.readFileSync(path.join(source,prefix+"-browser.js"),"utf8");
const gauge=fs.readFileSync(path.join(source,prefix+"-gauge.js"));
const efb="window.LovisAutomaticOwnerMetadata20261122="+JSON.stringify({
    fields:template.metadata.fields,controls:template.metadata.controls,mappings:template.metadata.mappings,
    electricalComponentIndexes
})+";\n"+fs.readFileSync(path.join(source,prefix+"-browser.js"),"utf8")+"\n"+
    fs.readFileSync(path.join(source,"efb-page.js"),"utf8");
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
for(const [variant,filename]of [["classic","dc3_interior.xml"],["retrofit","dc3_interior_retrofit.xml"]]) {
    const xml=fs.readFileSync(path.join(root,"SimObjects","Airplanes","douglas-dc3","model.common",filename));
    assertNoOwnerWrites(xml,"Native "+variant+" XML");
    fs.writeFileSync(path.join(generated,prefix+"-"+variant+".xml"),xml);
}
const gaugeTarget=path.join(root,"html_ui","Pages","VCockpit","Instruments","LovisDC3","LovisPersistence.js");
const efbTarget=path.join(root,"html_ui","efb_ui","efb_apps","LovisDC3Logbook","LovisDC3Logbook.js");
fs.writeFileSync(gaugeTarget,Buffer.concat([Buffer.from(runtime+"\n"),gauge]));
fs.writeFileSync(efbTarget,efb);
console.log("Built maintenance runtime, EFB and callback programs from repository sources.");
