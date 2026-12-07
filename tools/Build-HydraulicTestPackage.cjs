"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { configureFlightModel, configureFlightState } = require("./Build-HydraulicFlightState.cjs");

const flightStates = [
    ["apron.flt", false], ["runway.FLT", true], ["Approach.flt", true],
    ["Cruise.flt", true], ["Final.flt", true]
];
const aircraftPath = "SimObjects/Airplanes/lovis-dc3/";

function packagePath(value) {
    assert.equal(typeof value, "string", "Layout path must be a string");
    const parts = value.split("/");
    assert.ok(parts.length && parts.every(part => part && part !== "." && part !== ".." && !/[\\:]/.test(part)),
        `Invalid package path: ${value}`);
    return parts.join("/");
}

function build(root, flightModelPath, flightStateDirectory, destination, installedRoot) {
    const source = path.resolve(root);
    const output = path.resolve(destination);
    assert.ok(!fs.existsSync(output), `Destination already exists: ${output}`);
    const manifest = fs.readFileSync(path.join(source, "manifest.json"));
    const layout = JSON.parse(fs.readFileSync(path.join(source, "layout.json"), "utf8"));
    assert.ok(Array.isArray(layout.content), "Invalid package layout");
    const files = new Map();
    function add(name, data) {
        const relative = packagePath(name);
        const key = relative.toLowerCase();
        assert.ok(!files.has(key), `Duplicate package path: ${relative}`);
        files.set(key, { name: relative, data });
    }
    for (const entry of layout.content) {
        const name = packagePath(entry.path);
        const data = fs.readFileSync(path.join(source, ...name.split("/")));
        assert.equal(data.length, entry.size, `Stale layout size: ${name}`);
        add(name, data);
    }
    const modelName = `${aircraftPath}flight_model.cfg`;
    const sourceModel = files.get(modelName.toLowerCase());
    const model = sourceModel ? sourceModel.data.toString("utf8") : fs.readFileSync(flightModelPath, "utf8");
    const configuredModel = Buffer.from(configureFlightModel(model));
    if (sourceModel) sourceModel.data = configuredModel;
    else add(modelName, configuredModel);
    for (const [name, running] of flightStates) {
        const text = fs.readFileSync(path.join(flightStateDirectory, name), "utf8");
        const target = `${aircraftPath}${name}`;
        const data = Buffer.from(configureFlightState(text, running));
        const existing = files.get(target.toLowerCase());
        if (existing) existing.data = data;
        else add(target, data);
    }
    if (installedRoot) {
        const installed = path.resolve(installedRoot);
        const installedLayout = JSON.parse(fs.readFileSync(path.join(installed, "layout.json"), "utf8"));
        assert.ok(Array.isArray(installedLayout.content), "Invalid installed package layout");
        for (const entry of installedLayout.content) {
            const name = packagePath(entry.path);
            if (files.has(name.toLowerCase())) continue;
            const data = fs.readFileSync(path.join(installed, ...name.split("/")));
            assert.equal(data.length, entry.size, `Stale installed layout size: ${name}`);
            add(name, data);
        }
    }

    fs.mkdirSync(output, { recursive: false });
    fs.writeFileSync(path.join(output, "manifest.json"), manifest, { flag: "wx" });
    const entries = [];
    for (const { name, data } of files.values()) {
        const target = path.join(output, ...name.split("/"));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data, { flag: "wx" });
        const date = BigInt(Math.trunc(fs.statSync(target).mtimeMs)) * 10000n + 116444736000000000n;
        entries.push(`    {"path":${JSON.stringify(name)},"size":${data.length},"date":${date}}`);
    }
    fs.writeFileSync(path.join(output, "layout.json"), `{\n  "content": [\n${entries.join(",\n")}\n  ]\n}\n`,
        { flag: "wx" });
    console.log(`Created isolated candidate package at ${output}.`);
    console.log(`Source flight model SHA-256: ${crypto.createHash("sha256").update(model).digest("hex")}`);
}

if (require.main === module) {
    assert.ok(process.argv.length === 6 || process.argv.length === 7,
        "Usage: Build-HydraulicTestPackage.cjs <package-root> <flight_model.cfg> <flight-state-directory> <new-output-directory> [installed-package]");
    build(...process.argv.slice(2));
}
module.exports = { build };
