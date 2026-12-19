"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { build, buildIsolated, originalFor, replacementFor } = require("../tools/Build-PropEarlyCrankingPrototype.cjs");
const { parse, Machine } = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const exterior = fs.readFileSync(path.join(__dirname, "..", "SimObjects", "Airplanes", "douglas-dc3",
  "model.PaxCargo", "dc3_PaxCargo.xml"), "utf8");
const replacement = replacementFor(1);
const anim = parse(replacement.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
const update = parse(replacement.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);

function step(machine, time, parentFrame) {
  machine.set("E:SIMULATION TIME", time);
  machine.set("L:Custom_prop_0", parentFrame);
  machine.execute(update);
  machine.execute(anim);
  const result = machine.pop();
  assert.equal(machine.stack.length, 0);
  return result;
}

function circularDelta(a, b) {
  return ((a - b + 150) % 100) - 50;
}

function machine() {
  return new Machine({ "A:IS USER SIM": 1, "L:SWITCH_Starter": 0, "L:mesh_Starter": 0,
    "A:GENERAL ENG COMBUSTION:1": 0, "A:GENERAL ENG STARTER ACTIVE:1": 0, "A:PROP RPM:1": 0 });
}

test("replaces only the two parent animation expressions and refuses conflicting prototypes", () => {
  const output = build(exterior);
  const lineEnding = exterior.includes("\r\n") ? "\r\n" : "\n";
  let restored = output;
  for (const engine of [1, 2]) {
    restored = restored.replace(replacementFor(engine).replace(/\n/g, lineEnding),
      originalFor(engine).replace(/\n/g, lineEnding));
  }
  assert.equal(restored, exterior);
  assert.equal((output.match(/<UseTemplate Name="ASOBO_ENGINE_Propeller_Template">/g) || []).length, 2);
  assert.match(output, /<ANIM_NAME>Custom_prop_1<\/ANIM_NAME>/);
  assert.throws(() => build(output), /without another prop prototype/);
  assert.throws(() => build(exterior.replace("Custom_prop_0,number", "other")), /Expected exactly one/);
  assert.throws(() => build(exterior + '<Component ID="Lovis_PropVis_1"/>'), /another prop prototype/);
});

test("isolated exterior retains all native LODs without changing other behavior", () => {
  const directory = "..\\..\\douglas-dc3\\model.PaxCargo";
  const output = buildIsolated(exterior, directory);
  const references = [...exterior.matchAll(/<LOD\b[^>]*\bModelFile="([^"]+)"/g)].map(match => match[1]);
  assert.equal(references.length, 7);
  for (const reference of references) assert.ok(output.includes(`ModelFile="${directory}\\${reference}"`));
  assert.equal(output.replaceAll(`${directory}\\`, ""), build(exterior));
  assert.throws(() => buildIsolated(exterior, "..\\bad"), /aircraft model directory/);
  assert.throws(() => buildIsolated(exterior + "<ModelAttachments/>", directory), /model attachments/);
  assert.throws(() => buildIsolated(exterior.replace(/<LOD\b[^>]*\/>/, ""), directory), /seven native LOD/);
});

test("LoVis model configurations select isolated twin-prop exteriors", () => {
  const aircraft = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3");
  for (const [family, aliases, nativeDirectory] of [
    ["Pax", ["Pax", "PaxRetrofit"], "douglas-dc3-livery-PLmetal\\model.PAXL"],
    ["Cargo", ["Cargo", "CargoRetrofit"], "douglas-dc3-livery-oledusty\\model.cargostd"],
    ["PaxCargo", ["PaxCargo", "PaxCargoRetrofit"], "douglas-dc3\\model.PaxCargo"],
    ["PaxRight", ["PaxRight"], "douglas-dc3-livery-bluestripe\\model.bluestripe"],
  ]) {
    const model = `model.LovisProp${family}`;
    const xml = fs.readFileSync(path.join(aircraft, model, "LovisPropExterior.xml"), "utf8");
    for (const alias of aliases) {
      const cfg = fs.readFileSync(path.join(aircraft, `model.Lovis${alias}`, "model.cfg"), "utf8");
      assert.ok(cfg.includes(`normal=..\\${model}\\LovisPropExterior.xml`));
    }
    assert.equal((xml.match(/ID="Lovis_PropEarly_[12]"/g) || []).length, 2);
    const lods = [...xml.matchAll(/<LOD\b[^>]*\bModelFile="([^"]+)"/g)];
    assert.equal(lods.length, 7);
    for (const lod of lods) assert.ok(lod[1].startsWith(`..\\..\\${nativeDirectory}\\`));
  }
  const paxCargo = fs.readFileSync(path.join(aircraft, "model.LovisPropPaxCargo",
    "LovisPropExterior.xml"), "utf8");
  assert.match(paxCargo, /Lovis_Prop_Frost_Visuals/);
  assert.doesNotMatch(paxCargo, /Lovis_C47_B4_Stock_Baggage/);
});

test("right engine has independent state and only responds to its own selected starter", () => {
  const right = replacementFor(2);
  const rightAnim = parse(right.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
  const rightUpdate = parse(right.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
  const m = machine();
  m.set("L:Custom_prop_1", 25 / 3);
  for (let i = 0; i <= 30; i++) {
    m.set("E:SIMULATION TIME", 100 + i / 60);
    m.execute(update);
    m.execute(rightUpdate);
  }
  assert.ok(m.get("L:Lovis_PropEarly_1_Weight") > 0.99);
  assert.equal(m.get("L:Lovis_PropEarly_2_Weight"), 0);
  m.set("L:SWITCH_Starter", 2);
  m.set("L:mesh_Starter", 2);
  for (let i = 31; i <= 60; i++) {
    m.set("E:SIMULATION TIME", 100 + i / 60);
    m.execute(update);
    m.execute(rightUpdate);
  }
  assert.ok(m.get("L:Lovis_PropEarly_1_Weight") < 1e-9);
  assert.ok(m.get("L:Lovis_PropEarly_2_Weight") > 0.99);
  m.execute(rightAnim);
  assert.ok(Math.abs(circularDelta(m.pop(), 25 / 3) - 4) < 1e-9);
  assert.equal(m.stack.length, 0);
});

test("effect engages during early Duckworks motion before the native starter or prop RPM", () => {
  const m = machine();
  assert.ok(Math.abs(circularDelta(step(m, 100, 25 / 3), 25 / 3)) < 1e-9);
  for (let i = 1; i <= 30; i++) step(m, 100 + i / 60, 25 / 3);
  assert.ok(Math.abs(m.get("L:Lovis_PropEarly_1_Weight") - 1) < 1e-9);
  assert.ok(Math.abs(circularDelta(step(m, 100.6, 25 / 3), 25 / 3) - 4) < 1e-9);
  assert.ok(m.writes.every(([name]) => name.startsWith("L:Lovis_PropEarly_1_")));
  assert.equal(m.get("L:Custom_prop_0"), 25 / 3);
});

test("effect fades for release and combustion; AI uses the unmodified parent frame", () => {
  for (const [guard, value] of [
    ["L:SWITCH_Starter", 1], ["L:mesh_Starter", 1], ["A:GENERAL ENG COMBUSTION:1", 1],
  ]) {
    const m = machine();
    step(m, 100, 25 / 3);
    for (let i = 1; i <= 30; i++) step(m, 100 + i / 60, 25 / 3);
    m.set(guard, value);
    for (let i = 31; i <= 48; i++) step(m, 100 + i / 60, 25 / 3);
    assert.ok(m.get("L:Lovis_PropEarly_1_Weight") < 1e-9);
    assert.ok(Math.abs(circularDelta(step(m, 101, 25 / 3), 25 / 3)) < 1e-9);
    m.set("A:IS USER SIM", 0);
    assert.ok(Math.abs(step(m, 101.1, 25 / 3) - 25 / 3) < 1e-9);
  }
});

test("bounded parent-frame mapping remains forward across wrap at full effect", () => {
  const m = machine();
  step(m, 100, 0);
  for (let i = 1; i <= 30; i++) step(m, 100 + i / 60, 0);
  let previous = step(m, 100.6, 0);
  for (let frame = 0.1; frame <= 100.0001; frame += 0.1) {
    const current = step(m, 100.6, frame % 100);
    assert.ok(Math.abs(circularDelta(current, frame % 100)) <= 4.000001);
    assert.ok(circularDelta(current, previous) > 0);
    previous = current;
  }
});
