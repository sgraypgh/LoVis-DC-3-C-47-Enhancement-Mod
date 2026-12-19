"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { build, original, replacement } = require("../tools/Build-PropCrankingPrototype.cjs");
const { parse, Machine } = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const exterior = fs.readFileSync(path.join(__dirname, "..", "SimObjects", "Airplanes", "douglas-dc3",
  "model.PaxCargo", "dc3_PaxCargo.xml"), "utf8");
const anim = parse(replacement.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
const update = parse(replacement.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);

function step(machine, time, angle) {
  machine.set("E:SIMULATION TIME", time);
  machine.set("A:PROP ROTATION ANGLE:1", angle);
  machine.execute(update);
  machine.execute(anim);
  const result = machine.pop();
  assert.equal(machine.stack.length, 0);
  return result;
}

function machine() {
  return new Machine({ "A:IS USER SIM": 1, "A:GENERAL ENG STARTER ACTIVE:1": 1,
    "A:GENERAL ENG COMBUSTION:1": 0, "A:PROP RPM:1": 40 });
}

function delta(a, b) {
  return ((a - b + 540) % 360) - 180;
}

test("stages only the left binding and refuses unexpected input", () => {
  const output = build(exterior);
  const lineEnding = exterior.includes("\r\n") ? "\r\n" : "\n";
  assert.equal(output.replace(replacement.replace(/\n/g, lineEnding), original.replace(/\n/g, lineEnding)),
    exterior);
  assert.equal((output.match(/<ANIM_NAME>prop_anim<\/ANIM_NAME>/g) || []).length, 1);
  assert.equal((output.match(/<ANIM_NAME>prop2_anim<\/ANIM_NAME>/g) || []).length, 1);
  assert.match(output, /<ANIM_NAME>Custom_prop_0<\/ANIM_NAME>\s*<ANIM_CODE>\(L:Custom_prop_0,number\) 100 %/);
  assert.match(output, /<ANIM_NAME>Custom_prop_1<\/ANIM_NAME>/);
  assert.throws(() => build(output), /Expected exactly one/);
  assert.throws(() => build(exterior.replace("prop1_slow", "other")), /Expected exactly one/);
});

test("offset is bounded, follows native angle and fades after starter or combustion", () => {
  for (const stop of ["A:GENERAL ENG STARTER ACTIVE:1", "A:GENERAL ENG COMBUSTION:1"]) {
    const m = machine();
    assert.equal(step(m, 100, 30), 30);
    for (let i = 1; i <= 30; i++) {
      const angle = (30 + i * 4) % 360;
      const value = step(m, 100 + i / 60, angle);
      assert.ok(Math.abs(delta(value, angle)) <= 8.000001);
    }
    assert.ok(m.get("L:Lovis_PropVis_1_Weight") > 0.99);
    m.set(stop, stop.includes("COMBUSTION") ? 1 : 0);
    for (let i = 31; i <= 48; i++) step(m, 100 + i / 60, (30 + i * 4) % 360);
    assert.ok(m.get("L:Lovis_PropVis_1_Weight") < 1e-10);
    assert.ok(Math.abs(delta(step(m, 101, 110), 110)) < 1e-9);
    assert.ok(m.writes.every(([name]) => name.startsWith("L:Lovis_PropVis_1_")));
  }
});

test("full cranking offset reaches eight degrees without reversing the native rotation", () => {
  const m = machine();
  step(m, 100, 30);
  for (let i = 1; i <= 30; i++) step(m, 100 + i / 60, 30);
  assert.ok(Math.abs(delta(step(m, 100.6, 30), 30) - 8) < 1e-9);
  let previous = step(m, 100.6, 0);
  for (let angle = 1; angle <= 360; angle++) {
    const current = step(m, 100.6, angle % 360);
    assert.ok(delta(current, previous) > 0, `Unexpected reversal at ${angle} degrees`);
    previous = current;
  }
});

test("fade timing is rate-independent under normal updates and AI stays native", () => {
  for (const rate of [30, 60, 120]) {
    const m = machine();
    step(m, 100, 45);
    for (let i = 1; i <= rate / 5; i++) step(m, 100 + i / rate, 45);
    assert.ok(Math.abs(m.get("L:Lovis_PropVis_1_Weight") - 0.8) < 1e-9);
    for (let i = rate / 5 + 1; i <= rate / 2; i++) step(m, 100 + i / rate, 45);
    assert.ok(Math.abs(m.get("L:Lovis_PropVis_1_Weight") - 1) < 1e-9);
    m.set("A:IS USER SIM", 0);
    assert.equal(step(m, 100.51, 73), 73);
  }
});

test("angle wrap, stopped prop and backwards time do not create an accumulated phase", () => {
  const m = machine();
  step(m, 100, 359.99);
  for (let i = 1; i <= 20; i++) step(m, 100 + i / 60, 359.99);
  assert.ok(Math.abs(delta(step(m, 100.4, 0.01), step(m, 100.4, 359.99))) < 0.03);
  const weight = m.get("L:Lovis_PropVis_1_Weight");
  step(m, 99, 10);
  assert.equal(m.get("L:Lovis_PropVis_1_Weight"), weight);
  m.set("A:PROP RPM:1", 0);
  for (let i = 1; i <= 30; i++) step(m, 99 + i / 60, 10);
  assert.ok(m.get("L:Lovis_PropVis_1_Weight") < 1e-9);
});
