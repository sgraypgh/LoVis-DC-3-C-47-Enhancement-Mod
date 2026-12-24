"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {prepareWave} = require("./Build-TireSounds.cjs");

const directory = path.join(__dirname, "..", "SimObjects", "Airplanes", "douglas-dc3", "sound");

function prepareEngineWave(data, inside, loop) {
    const wav = prepareWave(data, {inside, loop});
    if (inside) for (let offset = 44; offset < wav.length; offset += 2) {
        const sample = wav.readInt16LE(offset) * 3;
        assert.ok(sample >= -32768 && sample <= 32767, "Cockpit engine sound would clip");
        wav.writeInt16LE(sample, offset);
    }
    return wav;
}

function prepareSputterWaves(data) {
    const outside = prepareEngineWave(data, false, true);
    for (let offset = 44; offset < outside.length; offset += 2)
        outside.writeInt16LE(Math.round(outside.readInt16LE(offset) * 0.4), offset);
    return {outside, inside: prepareEngineWave(outside, true, true)};
}

function integrateEngineAudio(xml) {
    xml = xml.replace(/\s*<Sound\b(?=[^>]*\bFileName="LovisEngine(?:Backfire|Sputter|Knock)(?:Inside)?")[^>]*>[\s\S]*?<\/Sound>/g, "");
    assert.equal((xml.match(/<\/SimVarSounds>/g) || []).length, 1, "Expected one SimVarSounds section");
    assert.doesNotMatch(xml, /WwiseEvent="custom_sound_(?:0[1-9]|1[0-2])"/, "Engine audio slots already occupied");
    const sounds = [];
    for (const engine of [1, 2]) for (const [view, inside] of [["Outside", false], ["Inside", true]]) {
        for (const kind of ["Backfire", "Sputter"]) {
            const slot = String(sounds.length + 1).padStart(2, "0");
            const loop = kind === "Sputter";
            sounds.push(`        <Sound WwiseData="false" WwiseEvent="custom_sound_${slot}" FileName="LovisEngine${kind}${inside ? "Inside" : ""}" LocalVar="Lovis_Eng${engine}_${kind}_Sound" Continuous="${loop}" ${loop ? 'ContinuousStopDelay="0" FadeOutType="2" FadeOutTime="1.0" ' : ""}ViewPoint="${view}" PositionX="${engine === 1 ? -4.7 : 4.7}" PositionY="-0.8" PositionZ="2" FullScaleDistance="${inside ? 8 : 25}" MuteOnVPChange="false">
            <Range LowerBound="1" UpperBound="1"/>
            <Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="2" UpperBound="2"/></Requires>
            <Requires SimVar="MOTION SIMULATION" Units="BOOLEAN"><Range LowerBound="1"/></Requires>
            <Requires SimVar="IS SLEW ACTIVE" Units="BOOLEAN"><Range UpperBound="0"/></Requires>
            <VolumeCurve SimVar="MOTION SIMULATION" Units="BOOLEAN"><Point SimValue="0" Output="0"/><Point SimValue="1" Output="${kind === "Backfire" ? 93.75 : 75}"/></VolumeCurve>
        </Sound>`);
        }
    }
    for (const engine of [1, 2]) for (const [view, inside] of [["Outside", false], ["Inside", true]]) {
        const slot = String(sounds.length + 1).padStart(2, "0");
        sounds.push(`        <Sound WwiseData="false" WwiseEvent="custom_sound_${slot}" FileName="LovisEngineKnock${inside ? "Inside" : ""}" LocalVar="Lovis_Eng${engine}_Knock_Sound" Continuous="true" ContinuousStopDelay="0" FadeOutType="2" FadeOutTime="0.2" ViewPoint="${view}" PositionX="${engine === 1 ? -4.7 : 4.7}" PositionY="-0.8" PositionZ="2" FullScaleDistance="${inside ? 8 : 25}" MuteOnVPChange="false">
            <Range LowerBound="1" UpperBound="1"/>
            <Requires LocalVar="Lovis_Persistence_Ready"><Range LowerBound="2" UpperBound="2"/></Requires>
            <Requires SimVar="MOTION SIMULATION" Units="BOOLEAN"><Range LowerBound="1"/></Requires>
            <Requires SimVar="IS SLEW ACTIVE" Units="BOOLEAN"><Range UpperBound="0"/></Requires>
            <VolumeCurve SimVar="MOTION SIMULATION" Units="BOOLEAN"><Point SimValue="0" Output="0"/><Point SimValue="1" Output="75"/></VolumeCurve>
        </Sound>`);
    }
    return xml.replace(/\s*<\/SimVarSounds>/, "\n" + sounds.join("\n") + "\n    </SimVarSounds>");
}

function write(backfireSource, sputterSource, knockSource) {
    assert.ok(backfireSource && sputterSource && knockSource, "Supply backfire, sputter and knock WAV sources");
    const backfire = fs.readFileSync(backfireSource), sputter = fs.readFileSync(sputterSource),
        knock = fs.readFileSync(knockSource);
    const target = path.join(directory, "sound.xml");
    const xml = integrateEngineAudio(fs.readFileSync(target, "utf8"));
    const waves = {
        LovisEngineBackfire: prepareEngineWave(backfire, false, false),
        LovisEngineBackfireInside: prepareEngineWave(backfire, true, false),
        ...Object.fromEntries(Object.entries(prepareSputterWaves(sputter))
            .map(([view, wave]) => [`LovisEngineSputter${view === "inside" ? "Inside" : ""}`, wave])),
        ...Object.fromEntries(Object.entries(prepareSputterWaves(knock))
            .map(([view, wave]) => [`LovisEngineKnock${view === "inside" ? "Inside" : ""}`, wave]))
    };
    for (const [name, wave] of Object.entries(waves))
        fs.writeFileSync(path.join(directory, name + ".wav"), wave);
    fs.writeFileSync(target, xml);
}
if (require.main === module) {
    assert.equal(process.argv.length, 5, "Usage: Build-EngineAudio.cjs <backfire.wav> <sputtering.wav> <knock.wav>");
    write(process.argv[2], process.argv[3], process.argv[4]);
}
module.exports = {prepareEngineWave, prepareSputterWaves, integrateEngineAudio, write};
