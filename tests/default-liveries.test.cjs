"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const planes = path.join(root, "SimObjects", "Airplanes");
const cases = [
    ["white", "White", "Classic", "PaxCargo", "douglas-dc3", "White", false],
    ["pure-metal", "Pure Metal", "Classic", "PaxCargo", "douglas-dc3", "metal", false],
    ["blue-stripe", "Blue Stripe", "Classic", "PaxRight", "douglas-dc3-livery-bluestripe", "BlueStripe", false],
    ["dc-direct", "DC Direct", "Classic", "Cargo", "douglas-dc3-livery-dcdirect", "DCDIRECT", true],
    ["emerald-harbor", "Emerald Harbor", "Retrofit", "PaxCargo", "douglas-dc3-livery-emerald", "emerald", false],
    ["ole-dusty", "Ole Dusty", "Classic", "Cargo", "douglas-dc3-livery-oledusty", "OleDusty", true],
    ["metal", "Metal", "Classic", "Pax", "douglas-dc3-livery-PLmetal", "PLmetal", false],
    ["red-yellow", "Red Yellow", "Retrofit", "Cargo", "douglas-dc3-livery-redyellow", "RedYellow", true],
    ["world-travel", "World Travel", "Retrofit", "Pax", "douglas-dc3-livery-worldtravel", "WorldTravel", false],
];

function value(text, key) {
    const matches = [...text.matchAll(new RegExp("^" + key + "\\s*=\\s*\"?([^\"\\r\\n]*)\"?\\s*$", "gmi"))];
    assert.equal(matches.length, 1, `expected exactly one ${key}`);
    return matches[0][1].trim();
}

test("default paints retain the source cockpit, exterior, loading and texture references", () => {
    const layout = JSON.parse(fs.readFileSync(path.join(root, "layout.json"), "utf8")).content;
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(root, "src", "maintenance", "LovisAircraftIdentity20261204.js"), "utf8"), {window});
    const names = new Set();
    for (const [slug, name, cockpit, body, source, texture, cargo] of cases) {
        const relative = `SimObjects/Airplanes/lovis-paint-default-${slug}`;
        const dir = path.join(planes, `lovis-paint-default-${slug}`);
        const config = fs.readFileSync(path.join(dir, "aircraft.cfg"), "utf8");
        const title = `LoVis DC-3 - ${name} - ${cargo ? "Cargo Configuration - " : ""}${cockpit}`;
        const model = `model.Lovis${body}${cockpit === "Retrofit" ? "Retrofit" : ""}`;
        const panel = cockpit === "Retrofit" ? "panel.retrofit" : "panel";
        assert.equal(value(config, "title"), title);
        assert.ok(!names.has(title));
        names.add(title);
        assert.equal(value(config, "base_container"), `..\\lovis-dc3${cargo ? "-cargo" : ""}`);
        assert.equal(value(config, "model"), `\\..\\..\\lovis-dc3\\${model}`);
        assert.equal(value(config, "panel"), `\\..\\..\\lovis-dc3\\${panel}`);
        assert.ok(fs.existsSync(path.join(planes, "lovis-dc3", model, "model.cfg")));
        assert.equal(value(config, "isUserSelectable"), "1");
        const identity = window.LovisAircraftIdentity20261204.resolve({mappings: []}, title);
        assert.equal(identity.airframe, "DC-3");
        assert.equal(identity.variant, cockpit);
        const fallbacks = fs.readFileSync(path.join(dir, "texture.Lovis", "texture.cfg"), "utf8");
        assert.equal(value(fallbacks, "fallback\\.1"), "..\\..\\lovis-dc3\\texture");
        assert.equal(value(fallbacks, "fallback\\.2"), `..\\..\\${source}\\texture.${texture}`);
        assert.equal(value(fallbacks, "fallback\\.3"), "..\\..\\douglas-dc3\\texture");
        for (const file of ["aircraft.cfg", "texture.Lovis/texture.cfg"]) {
            const entry = layout.filter(item => item.path === `${relative}/${file}`);
            assert.equal(entry.length, 1, `${relative}/${file} layout count`);
            assert.equal(entry[0].size, fs.statSync(path.join(dir, ...file.split("/"))).size);
        }
    }
    assert.deepEqual(fs.readdirSync(planes).filter(n => n.startsWith("lovis-paint-default-")).sort(),
        cases.map(c => `lovis-paint-default-${c[0]}`).sort());
});
