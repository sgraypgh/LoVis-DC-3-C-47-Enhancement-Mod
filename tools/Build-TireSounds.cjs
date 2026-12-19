"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const directory=path.join(__dirname,"..","SimObjects","Airplanes","douglas-dc3","sound");
const wheelPositions=[[-2.9753655504,-2.8575,1.588], [2.9753655504,-2.8575,1.588], [0,-0.697668,-9.75004]];

function prepareWave(buffer,{inside=false,loop=false}={}) {
    assert.ok(Buffer.isBuffer(buffer)&&buffer.length>=12&&buffer.toString("ascii",0,4)==="RIFF"&&
        buffer.toString("ascii",8,12)==="WAVE","Expected RIFF WAV audio");
    let format,data;
    for(let offset=12;offset+8<=buffer.length;) {
        const name=buffer.toString("ascii",offset,offset+4),size=buffer.readUInt32LE(offset+4),start=offset+8;
        assert.ok(start+size<=buffer.length,"Truncated WAV chunk");
        if(name==="fmt ") {
            assert.ok(size>=16,"Missing WAV format");
            format={type:buffer.readUInt16LE(start),channels:buffer.readUInt16LE(start+2),
                rate:buffer.readUInt32LE(start+4),align:buffer.readUInt16LE(start+12),bits:buffer.readUInt16LE(start+14)};
        }
        if(name==="data")data=buffer.subarray(start,start+size);
        offset=start+size+(size%2);
    }
    assert.ok(format&&data&&data.length&&format.type===1&&format.bits===16&&
        [1,2].includes(format.channels)&&format.align===format.channels*2&&
        format.rate>=8000&&format.rate<=96000&&data.length%format.align===0,"Unsupported PCM WAV encoding");
    const count=data.length/format.align,wav=Buffer.alloc(44+count*2),fade=Math.min(Math.floor(format.rate*0.005),Math.floor(count/2));
    wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(format.rate,24);wav.writeUInt32LE(format.rate*2,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(count*2,40);
    const alpha=1-Math.exp(-2*Math.PI*1500/format.rate);
    let filtered=0;
    for(let index=0;index<count;index++) {
        let sample=0;
        for(let channel=0;channel<format.channels;channel++)sample+=data.readInt16LE(index*format.align+channel*2);
        sample/=format.channels;
        if(inside) {filtered+=alpha*(sample-filtered);sample=filtered*0.25;}
        if(loop&&fade)sample*=Math.min(1,index/fade,(count-1-index)/fade);
        wav.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(sample))),44+index*2);
    }
    return wav;
}

function integrateTireSounds(xml,positions=wheelPositions) {
    assert.ok(positions.length===3&&positions.every(p=>p.length===3&&p.every(Number.isFinite)),"Invalid wheel sound positions");
    for(const [event,file] of [["custom_misc_sound_07","LovisTireBlow"],
        ["custom_misc_sound_08","LovisTireBlowInside"]]) {
        const headers=[...xml.matchAll(new RegExp("<Sound\\\\b[^>]*\\\\bWwiseEvent=\\\""+event+"\\\"[^>]*>","g"))];
        assert.ok(headers.length<=1,"Duplicate tire preview event: "+event);
        assert.ok(headers.every(match=>match[0].includes('FileName="'+file+'"')&&
            match[0].includes('LocalVar="Lovis_Test_Tire_Blowout_Pulse"')),
        "Tire preview event slot already occupied: "+event);
    }
    xml=xml.replace(/\s*<Sound\b(?=[^>]*\bFileName="LovisTire(?:Blow|Flat)(?:Inside)?")[^>]*>[\s\S]*?<\/Sound>/g,"");
    assert.equal((xml.match(/<\/SimVarSounds>/g)||[]).length,1,"Expected one SimVarSounds section");
    assert.doesNotMatch(xml,/WwiseEvent="custom_(?:misc|rattle)_sound_0[1-6]"/,"Tire audio event slots already occupied");
    const sounds=[];
    for(const [index,side] of ["Left","Right","Tail"].entries())for(const [view,inside] of [["Outside",false],["Inside",true]]) {
        const slot=String(index*2+(inside?2:1)).padStart(2,"0");
        const [x,y,z]=positions[index];
        for(const kind of ["Blow","Flat"]) {
            const rolling=kind==="Flat",variable="Lovis_Tire_"+side+"_"+(rolling?"Flat_Roll_Active":"Blow_Pulse");
            const event="custom_"+(rolling?"rattle":"misc")+"_sound_"+slot;
            const requires=[
                '<Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="2" UpperBound="2"/></Requires>',
                '<Requires LocalVar="Lovis_FaultEffects_Tires_Enabled"><Range LowerBound="1" UpperBound="1"/></Requires>',
                '<Requires LocalVar="Lovis_FailureEffects_Disabled"><Range UpperBound="0"/></Requires>',
                '<Requires LocalVar="Lovis_FailureEffects_Freeze"><Range UpperBound="0"/></Requires>',
                '<Requires SimVar="MOTION SIMULATION" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
                '<Requires SimVar="IS SLEW ACTIVE" Units="BOOLEAN"><Range UpperBound="0"/></Requires>'
            ];
            if(rolling)requires.push(
                '<Requires SimVar="SIM ON GROUND" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
                '<Requires SimVar="GROUND VELOCITY" Units="KNOTS"><Range LowerBound="0.501"/></Requires>',
                '<Requires SimVar="CONTACT POINT COMPRESSION" Units="PERCENT OVER 100" Index="'+[1,2,0][index]+'"><Range LowerBound="0.051"/></Requires>');
            const volume=inside?60:90;
            const curve=rolling?
                '<VolumeCurve SimVar="GROUND VELOCITY" Units="KNOTS"><Point SimValue="0" Output="0"/>'+
                '<Point SimValue="0.5" Output="0"/><Point SimValue="2" Output="'+volume*0.4+'"/>'+
                '<Point SimValue="10" Output="'+volume+'"/></VolumeCurve>':
                '<VolumeCurve SimVar="MOTION SIMULATION" Units="BOOLEAN"><Point SimValue="0" Output="0"/>'+
                '<Point SimValue="1" Output="'+volume+'"/></VolumeCurve>';
            sounds.push('        <Sound WwiseData="false" WwiseEvent="'+event+'" FileName="LovisTire'+kind+(inside?"Inside":"")+
                '" LocalVar="'+variable+'" Continuous="'+rolling+'" '+(rolling?'ContinuousStopDelay="0" FadeOutType="2" FadeOutTime="0.05" ':'')+
                'ViewPoint="'+view+'" PositionX="'+x+'" PositionY="'+y+'" PositionZ="'+z+
                '" FullScaleDistance="'+(inside?3:25)+'" MuteOnVPChange="false">\n'+
                '            <Range LowerBound="1" UpperBound="1"/>\n'+requires.map(r=>'            '+r).join("\n")+
                '\n            '+curve+'\n        </Sound>');
        }
    }
    for(const [event,file,view,volume,distance] of [
        ["custom_misc_sound_07","LovisTireBlow","Outside",90,25],
        ["custom_misc_sound_08","LovisTireBlowInside","Inside",60,3]
    ]) {
        const requires=[
            '<Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="2" UpperBound="2"/></Requires>',
            '<Requires SimVar="MOTION SIMULATION" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
            '<Requires SimVar="IS SLEW ACTIVE" Units="BOOLEAN"><Range UpperBound="0"/></Requires>',
            '<Requires SimVar="SIM ON GROUND" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
            '<Requires SimVar="BRAKE PARKING INDICATOR" Units="BOOLEAN"><Range LowerBound="1"/></Requires>',
            '<Requires SimVar="GROUND VELOCITY" Units="KNOTS"><Range LowerBound="0" UpperBound="0.5"/></Requires>'
        ];
        sounds.push('        <Sound WwiseData="false" WwiseEvent="'+event+'" FileName="'+file+
            '" LocalVar="Lovis_Test_Tire_Blowout_Pulse" Continuous="false" ViewPoint="'+view+
            '" PositionX="'+wheelPositions[0][0]+'" PositionY="'+wheelPositions[0][1]+
            '" PositionZ="'+wheelPositions[0][2]+'" FullScaleDistance="'+distance+
            '" MuteOnVPChange="false">\n            <Range LowerBound="1" UpperBound="1"/>\n'+
            requires.map(r=>'            '+r).join("\n")+'\n            '+
            '<VolumeCurve SimVar="MOTION SIMULATION" Units="BOOLEAN"><Point SimValue="0" Output="0"/>'+
            '<Point SimValue="1" Output="'+volume+'"/></VolumeCurve>\n        </Sound>');
    }
    return xml.replace(/\s*<\/SimVarSounds>/,"\n"+sounds.join("\n")+"\n    </SimVarSounds>");
}

function write(sourceDirectory) {
    assert.ok(sourceDirectory,"Supply --source-directory containing tire-blow.wav and flat-tire.wav");
    for(const [kind,name] of [["Blow","tire-blow.wav"],["Flat","flat-tire.wav"]]) {
        const source=fs.readFileSync(path.join(sourceDirectory,name));
        for(const inside of [false,true])fs.writeFileSync(path.join(directory,"LovisTire"+kind+(inside?"Inside":"")+".wav"),
            prepareWave(source,{inside,loop:kind==="Flat"}));
    }
    const target=path.join(directory,"sound.xml");
    fs.writeFileSync(target,integrateTireSounds(fs.readFileSync(target,"utf8")));
}
if(require.main===module) {
    const args=process.argv.slice(2);
    assert.ok(args.length===2&&args[0]==="--source-directory","Usage: Build-TireSounds.cjs --source-directory <folder>");
    write(path.resolve(args[1]));
}
module.exports={prepareWave,integrateTireSounds,wheelPositions,write};
