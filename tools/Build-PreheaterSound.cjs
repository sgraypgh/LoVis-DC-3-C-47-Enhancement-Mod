"use strict";
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const directory=path.join(__dirname,"..","SimObjects","Airplanes","douglas-dc3","sound");
function buildWave(index){
    assert.ok(index===0 || index===1,"Invalid heater index");
    const rate=22050, duration=8, count=rate*duration, samples=new Float64Array(count);
    let seed=12345+index;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const noise=Array.from({length:48},()=>({
        frequency:Math.round((40+random()*1800)*duration)/duration,
        phase:random()*Math.PI*2
    }));
    let peak=0;
    for(let i=0;i<count;i++){
        const t=i/rate, cycle=2*Math.PI*t, firing=17.5+index/duration;
        const rumble=0.25*Math.sin(cycle*firing*2)+0.28*Math.sin(cycle*firing*4)+
            0.12*Math.sin(cycle*firing*6)+0.06*Math.sin(cycle*firing*10);
        const fan=0.055*Math.sin(cycle*(210+index/duration))+0.025*Math.sin(cycle*(420+index/duration));
        const airflow=noise.reduce((sum,partial)=>sum+Math.sin(cycle*partial.frequency+partial.phase),0)/Math.sqrt(noise.length);
        samples[i]=rumble*(1+0.08*Math.sin(cycle*2))+fan+airflow*0.10;
        peak=Math.max(peak,Math.abs(samples[i]));
    }
    const wav=Buffer.alloc(44+count*2);
    wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
    wav.write("data",36);wav.writeUInt32LE(count*2,40);
    for(let i=0;i<count;i++) wav.writeInt16LE(Math.round(samples[i]/peak*0.72*32767),44+i*2);
    return wav;
}
function buildCockpitWave(index){
    const wav=buildWave(index);
    for(let offset=44;offset<wav.length;offset+=2)
        wav.writeInt16LE(Math.round(wav.readInt16LE(offset)*0.2),offset);
    return wav;
}
function integrateSound(xml, positions){
    assert.ok(Array.isArray(positions) && positions.length===2 &&
        positions.every(point=>point.length===3 && point.every(Number.isFinite)),"Missing heater sound positions");
    xml=xml.replace(/\s*<Sound\b(?=[^>]*\bFileName="LovisPreheaterEngine(?:Inside)?_[01]")[^>]*>[\s\S]*?<\/Sound>/g,"");
    assert.equal((xml.match(/<\/SimVarSounds>/g)||[]).length,1,"Expected one SimVarSounds section");
    assert.doesNotMatch(xml,/WwiseEvent="custom_ground_sound_0[1-4]"/,"Heater sound slots already in use");
    const requires=[
        '<Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="1" UpperBound="2"/></Requires>',
        '<Requires SimVar="SIM ON GROUND" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
        '<Requires SimVar="BRAKE PARKING INDICATOR" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
        '<Requires SimVar="GROUND VELOCITY" Units="KNOTS"><Range UpperBound="0.499"/></Requires>',
        ...[1,2].flatMap(index=>[
            '<Requires SimVar="GENERAL ENG RPM" Units="RPM" Index="'+index+'"><Range UpperBound="0.999"/></Requires>',
            ...["GENERAL ENG COMBUSTION","GENERAL ENG STARTER","GENERAL ENG STARTER ACTIVE"].map(name=>
                '<Requires SimVar="'+name+'" Units="BOOLEAN" Index="'+index+'"><Range UpperBound="0"/></Requires>')
        ])
    ];
    const sounds=[];
    for(const [viewpoint,volume,distance] of [["Outside",75,6],["Inside",12,2.5]]){
        for(const index of [0,1]){
            const slot=sounds.length+1;
            const [x,y,z]=positions[index];
            sounds.push('        <Sound WwiseData="false" WwiseEvent="custom_ground_sound_0'+slot+'" '+
                'FileName="LovisPreheaterEngine'+(viewpoint==="Inside"?"Inside":"")+'_'+index+'" PositionX="'+x+'" PositionY="'+y+'" PositionZ="'+z+'" '+
                'LocalVar="Lovis_Preheat_Connected" Continuous="true" ContinuousStopDelay="0" '+
                'FadeOutType="2" FadeOutTime="0.25" ViewPoint="'+viewpoint+'" FullScaleDistance="'+distance+'" MuteOnVPChange="false">\n'+
                '            <Range LowerBound="1" UpperBound="1"/>\n'+
                requires.map(line=>'            '+line).join("\n")+'\n'+
                '            <VolumeCurve SimVar="SIM ON GROUND" Units="BOOLEAN">\n'+
                '                <Point SimValue="0" Output="0"/><Point SimValue="1" Output="'+volume+'"/>\n'+
                '            </VolumeCurve>\n        </Sound>');
        }
    }
    return xml.replace(/\s*<\/SimVarSounds>/,"\n"+sounds.join("\n")+"\n    </SimVarSounds>");
}
function write(positions){
    const xml=path.join(directory,"sound.xml");
    fs.writeFileSync(xml,integrateSound(fs.readFileSync(xml,"utf8"),positions));
    for(const index of [0,1]){
        fs.writeFileSync(path.join(directory,"LovisPreheaterEngine_"+index+".wav"),buildWave(index));
        fs.writeFileSync(path.join(directory,"LovisPreheaterEngineInside_"+index+".wav"),buildCockpitWave(index));
    }
}
function integrateShimmySound(xml){
    xml=xml.replace(/\s*<Sound\b(?=[^>]*\bLocalVar="Lovis_Tailwheel_Shimmy_Pulse")[^>]*>[\s\S]*?<\/Sound>/g,"");
    const pattern=/<Sound\b(?=[^>]*\bWwiseEvent="landing_gear_structural_rattle")[^>]*>[\s\S]*?<\/Sound>/g;
    const original=xml.match(pattern);
    assert.ok(original && original.length===1,"Expected one stock structural-rattle sound");
    const guard='<Requires LocalVar="Lovis_Tailwheel_Shimmy_Active"><Range UpperBound="0"/></Requires>';
    const stock=original[0].includes(guard)?original[0]:original[0].replace("</Sound>","    "+guard+"\n        </Sound>");
    const shimmy='        <Sound WwiseData="true" WwiseEvent="landing_gear_structural_rattle" '+
        'LocalVar="Lovis_Tailwheel_Shimmy_Pulse" Continuous="true" ContinuousStopDelay="0" '+
        'FadeOutType="2" FadeOutTime="0.02" ViewPoint="Inside">\n'+
        '            <Range LowerBound="1" UpperBound="1"/>\n'+
        '            <Requires LocalVar="Lovis_Tailwheel_Shimmy_Active"><Range LowerBound="1" UpperBound="1"/></Requires>\n'+
        '            <Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="1" UpperBound="2"/></Requires>\n'+
        '            <Requires SimVar="MOTION SIMULATION" Units="BOOLEAN"><Range LowerBound="1"/></Requires>\n'+
        '            <Requires SimVar="SIM ON GROUND" Units="BOOLEAN"><Range LowerBound="1"/></Requires>\n'+
        '            <Requires SimVar="IS SLEW ACTIVE" Units="BOOLEAN"><Range UpperBound="0"/></Requires>\n'+
        '            <Requires SimVar="TAILWHEEL LOCK ON" Units="BOOLEAN"><Range UpperBound="0"/></Requires>\n'+
        '            <Requires SimVar="CONTACT POINT COMPRESSION" Units="PERCENT OVER 100" Index="0"><Range LowerBound="0.051"/></Requires>\n'+
        '            <Requires SimVar="GROUND VELOCITY" Units="KNOTS"><Range LowerBound="5.001"/></Requires>\n'+
        '            <WwiseRTPC SimVar="GROUND VELOCITY" Units="KNOTS" Index="0" RTPCName="SIMVAR_GROUND_VELOCITY"/>\n'+
        '            <WwiseRTPC SimVar="SURFACE TYPE" Units="ENUM" Index="0" RTPCName="SIMVAR_SURFACE_TYPE"/>\n'+
        '        </Sound>';
    return xml.replace(original[0],stock+"\n"+shimmy);
}
module.exports={buildWave,buildCockpitWave,integrateSound,integrateShimmySound,write};
