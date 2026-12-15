"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");

function patchGroundEquipmentVisibility(source) {
    const matches=new Map(["security","powercord","batterydoorOPEN","batterydoorCLOSED"].map(name=>[name,0]));
    const result=source.replace(/<UseTemplate Name="Duckworks_(?:Visibility_Code|EXTERNAL_BATCART)_Template">[\s\S]*?<\/UseTemplate>/g,block=>{
        const node=/<NODE_ID>\s*([^<]+?)\s*<\/NODE_ID>/.exec(block);
        if(!node||!matches.has(node[1])) return block;
        matches.set(node[1],matches.get(node[1])+1);
        const previous="(A:GPS GROUND SPEED,knots) 0.1 &lt;";
        const replacement="(A:GROUND VELOCITY,knots) 0.1 &lt;";
        assert.ok(block.includes(previous)||block.includes(replacement),"Unexpected ground-equipment motion guard: "+node[1]);
        return block.replace(previous,replacement);
    });
    for(const [name,count] of matches) assert.equal(count,1,"Expected exactly one ground-equipment block: "+name);
    return result;
}

function patchHotBrakeSmoke(source) {
    assert.equal((source.match(/<\/Behaviors>/g)||[]).length,1,"Expected one closing Behaviors element");
    const include='<Include ModelBehaviorFile="LovisDC3\\GroundEquipment.xml"/>';
    const includeCount=source.split(include).length-1;
    assert.ok(includeCount<=1,"Duplicate ground-equipment behavior include");
    if(!includeCount) {
        assert.equal((source.match(/<Behaviors(?:\s[^>]*)?>/g)||[]).length,1,"Expected one opening Behaviors element");
        source=source.replace(/<Behaviors(?:\s[^>]*)?>/,opening=>opening+"\n        "+include);
    }
    const component='\n    <Component ID="Lovis_Hot_Brake_Smoke">\n'+
        [["L","LEFT",1],["R","RIGHT",2]].map(([side,gear,id])=>
            '        <UseTemplate Name="Lovis_Hot_Brake_Smoke">\n'+
            `            <SIDE>${side}</SIDE>\n            <GEAR_SIDE>${gear}</GEAR_SIDE>\n`+
            `            <FX_CONTACT_POINT_ID>${id}</FX_CONTACT_POINT_ID>\n`+
            "        </UseTemplate>\n").join("")+"    </Component>\n";
    const count=(source.match(/<Component ID="Lovis_Hot_Brake_Smoke">/g)||[]).length;
    assert.ok(count<=1,"Duplicate hot-brake smoke component");
    assert.equal((source.match(/<UseTemplate Name="Lovis_Hot_Brake_Smoke">/g)||[]).length,
        count?2:0,"Unexpected hot-brake smoke bindings");
    if(count) {
        assert.ok(source.replace(/\r\n/g,"\n").includes(component),"Unexpected hot-brake smoke bindings");
        return source.replace(/^[ \t]+(?=\r?\n    <Component ID="Lovis_Hot_Brake_Smoke">)/m,"");
    }
    return source.replace(/([ \t]*)<\/Behaviors>/,(_,indent)=>
        component.replace(/\n/g,source.includes("\r\n")?"\r\n":"\n")+indent+"</Behaviors>");
}

function patchPropFrostVisuals(source) {
    if(!/<LOD\b[^>]*ModelFile="dc3_PaxCargo_LOD00\.gltf"/i.test(source)) return source;
    assert.equal((source.match(/<\/Behaviors>/g)||[]).length,1,"Expected one closing Behaviors element");
    const include='<Include ModelBehaviorFile="LovisDC3\\Deice.xml"/>';
    const includeCount=source.split(include).length-1;
    assert.ok(includeCount<=1,"Duplicate prop frost behavior include");
    if(!includeCount) {
        const anchor='<Include ModelBehaviorFile="duckworks_dc3\\duckworks_dc3.xml"/>';
        assert.equal(source.split(anchor).length-1,1,"Expected one Duckworks behavior include");
        source=source.replace(anchor,anchor+"\n        "+include);
    }
    const nodes=[
        ["propblade_frost_00","propblade_frost_01","propblade_frost_02","spinner_frost_05","spinner_frost_01","spinner_frost_04"],
        ["propblade_frost_03","propblade_frost_04","propblade_frost_05","spinner_frost_00","spinner_frost_02","spinner_frost_03"]
    ];
    const tags=["BLADE_1","BLADE_2","BLADE_3","SPINNER_1","SPINNER_2","SPINNER_3"];
    const bindings=nodes.map((items,index)=>'\n        <UseTemplate Name="Lovis_Prop_Frost_Visuals">\n'+
        `            <ID>${index+1}</ID>\n`+
        items.map((name,i)=>`            <${tags[i]}>${name}</${tags[i]}>\n`).join("")+
        "        </UseTemplate>\n").join("");
    const component='\n    <Component ID="Lovis_Prop_Frost_Visuals">'+bindings+"    </Component>\n";
    const componentCount=(source.match(/<Component ID="Lovis_Prop_Frost_Visuals">/g)||[]).length;
    assert.ok(componentCount<=1,"Duplicate prop frost root component");
    const newline=source.includes("\r\n")?"\r\n":"\n";
    const replacement=component.replace(/\n/g,newline);
    const count=(source.match(/<UseTemplate Name="Lovis_Prop_Frost_Visuals">/g)||[]).length;
    if(count) {
        assert.equal(count,2,"Expected two prop frost bindings");
        if(componentCount) {
            assert.ok(source.replace(/\r\n/g,"\n").includes(component),"Unexpected existing prop frost component");
            return source;
        }
        const legacy=bindings.replace(/^    /gm,"");
        assert.ok(source.replace(/\r\n/g,"\n").includes(legacy),"Unexpected existing prop frost bindings");
        return source.replace(legacy.replace(/\n/g,newline),replacement);
    }
    assert.equal(componentCount,0,"Prop frost root component has no bindings");
    return source.replace("</Behaviors>",replacement+"</Behaviors>");
}

if(require.main===module) {
    const [input,output]=process.argv.slice(2);
    assert.ok(input&&output&&process.argv.length===4,
        "Usage: node Build-GroundEquipmentVisibility.cjs <upstream-exterior.xml> <override-exterior.xml>");
    assert.notEqual(path.resolve(input).toLowerCase(),path.resolve(output).toLowerCase(),
        "Keep the upstream source untouched");
    const source=fs.readFileSync(input,"utf8"),result=patchPropFrostVisuals(patchGroundEquipmentVisibility(source));
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,result);
    console.log("Generated LoVis exterior override with security/cart motion guards and Classic PaxCargo prop frost visuals.");
}

module.exports={patchGroundEquipmentVisibility,patchPropFrostVisuals,patchHotBrakeSmoke};
