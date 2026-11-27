"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

function sectionBounds(lines, name) {
    const header = `[${name}]`.toLowerCase();
    const starts = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim().toLowerCase() === header) starts.push(i);
    }
    assert.equal(starts.length, 1, `Expected exactly one [${name}] section`);
    const start = starts[0];
    let end = start + 1;
    while (end < lines.length && !/^\s*\[/.test(lines[end])) end++;
    return { start, end };
}

function setting(lines, bounds, key) {
    const matches = [];
    const expression = new RegExp(`^\\s*${key}\\s*=`, "i");
    for (let i = bounds.start + 1; i < bounds.end; i++) {
        if (expression.test(lines[i])) matches.push(i);
    }
    assert.ok(matches.length <= 1, `Duplicate ${key}`);
    return matches[0];
}

function configureFlightModel(text) {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/);
    const gear = sectionBounds(lines, "CONTACT_POINTS");
    const gearType = setting(lines, gear, "gear_system_type");
    assert.notEqual(gearType, undefined, "Missing gear_system_type");
    assert.match(lines[gearType], /^\s*gear_system_type\s*=\s*1\s*(?:;.*)?$/i,
        "Expected hydraulic landing gear");
    const gearPower = setting(lines, gear, "hyd_need_power_to_function");
    assert.notEqual(gearPower, undefined, "Missing hyd_need_power_to_function");
    lines[gearPower] = "hyd_need_power_to_function = 1";

    const flaps = sectionBounds(lines, "FLAPS.0");
    const flapType = setting(lines, flaps, "system_type");
    assert.notEqual(flapType, undefined, "Missing flap system_type");
    assert.match(lines[flapType], /^\s*system_type\s*=\s*1\s*(?:;.*)?$/i,
        "Expected hydraulic flaps");
    const source = setting(lines, flaps, "power_source_name");
    if (source === undefined) lines.splice(flapType + 1, 0, "power_source_name = MainFlaps");
    else lines[source] = "power_source_name = MainFlaps";
    const updatedFlaps = sectionBounds(lines, "FLAPS.0");
    const extensionTime = setting(lines, updatedFlaps, "extending-time");
    assert.notEqual(extensionTime, undefined, "Missing flap extending-time");
    lines[extensionTime] = "extending-time = 18";
    return lines.join(newline);
}

function configureFlightState(text, running) {
    assert.doesNotMatch(text, /^\s*\[HYDRAULICS_SYSTEM_EX1\.0\]\s*$/im,
        "Source flight state already contains hydraulic initialization");
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const pressure = running ? 800 : 0;
    const reservoir = running ? "0.60" : "0.80";
    const accumulator = running ? "0.90" : "0";
    const active = running ? "True" : "False";
    const entries = [
        "[HYDRAULICS_SYSTEM_EX1.0]",
        `Reservoir[MainReservoir]=FillRatio:${reservoir}`,
        `Accumulator[MainAccumulator]=FillRatio:${accumulator} #Pressure:${running ? pressure : 250}`,
        `Pump[EnginePump1]=FillRatio:0.80 #Pressure:${pressure} #Active:${active}`,
        `Pump[EnginePump2]=FillRatio:0.80 #Pressure:${pressure} #Active:${active}`,
        "Pump[EmergencyHandPump]=FillRatio:0.80 #Pressure:0 #Active:False",
        `Junction[MainHydraulicJunction]=FillRatio:0.80 #Pressure:${pressure}`,
        `Junction[GearFeedJunction]=FillRatio:0.80 #Pressure:${pressure}`,
        "Valve[HandPumpDirectValve]=Status:1",
        "Valve[HandPumpSystemValve]=Status:0",
        "Valve[EnginePumpSuctionValve]=Status:1",
        "Valve[GearSelectorValve]=Status:1",
        "Valve[GearReturnValve]=Status:1"
    ];
    for (const name of ["LandingGear", "MainFlaps", "MainBrakes", "CowlFlap1", "CowlFlap2",
        "WindshieldWiper1", "WindshieldWiper2"]) {
        entries.push(`Actuator[${name}]=FillRatio:0.80 #Pressure:${pressure}`);
    }
    for (const name of ["EnginePump1Delivery", "EnginePump2Delivery", "MainHydraulicLine", "GearSelectorFeed"]) {
        entries.push(`Line[${name}]=InputFillRatio:0.80 #InputPressure:${pressure} #OutputFillRatio:0.80 #OutputPressure:${pressure}`);
    }
    return text.replace(/(?:\r?\n)*$/, "") + newline + newline + entries.join(newline) + newline;
}

function build(flightModelPath, flightStateDirectory, destination) {
    const output = path.resolve(destination);
    assert.ok(!fs.existsSync(output), `Destination already exists: ${output}`);
    const model = configureFlightModel(fs.readFileSync(flightModelPath, "utf8"));
    const files = [["apron.flt", false], ["runway.FLT", true], ["Approach.flt", true],
        ["Cruise.flt", true], ["Final.flt", true]];
    const states = files.map(([name, running]) => [
        name, configureFlightState(fs.readFileSync(path.join(flightStateDirectory, name), "utf8"), running)
    ]);
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, "flight_model.cfg"), model, { flag: "wx" });
    for (const [name, text] of states) fs.writeFileSync(path.join(output, name), text, { flag: "wx" });
    console.log(`Generated hydraulic configuration overlay in ${output}; source files were not changed.`);
}

if (require.main === module) {
    assert.equal(process.argv.length, 5,
        "Usage: Build-HydraulicFlightState.cjs <flight_model.cfg> <flight-state-directory> <new-output-directory>");
    build(process.argv[2], process.argv[3], process.argv[4]);
}
module.exports = { configureFlightModel, configureFlightState };
