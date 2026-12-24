"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { build } = require("../tools/Build-TireVisualProbe.cjs");
const { parse, Machine } = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const currentConfig = fs.readFileSync(path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3",
  "model.LovisPaxCargo", "model.cfg"), "utf8");
const baseline = currentConfig.replace("normal=..\\model.LovisPropPaxCargo\\LovisPropExterior.xml",
  "normal=..\\..\\douglas-dc3\\model.PaxCargo\\dc3_PaxCargo.xml");
const exterior = `<?xml version="1.0"?>
<ModelInfo><LODS>
${[120, 80, 50, 20, 10, 3, 0.5].map((size, index) =>
    `<LOD minSize="${size}" ModelFile="dc3_PaxCargo_LOD0${index}.gltf"/>`).join("\n")}
</LODS><Behaviors><Component ID="ExistingAircraftBehavior"/></Behaviors></ModelInfo>`;

test("probe attaches one independent mesh without replacing native aircraft models", () => {
  const result = build(baseline, exterior);
  assert.equal(result.config.replace("normal=LovisTireProbeExterior.xml",
    "normal=..\\..\\douglas-dc3\\model.PaxCargo\\dc3_PaxCargo.xml"), baseline);
  assert.match(result.exteriorXml, /<AttachToNode>LeftStillWheel<\/AttachToNode>/);
  assert.equal((result.exteriorXml.match(/<AttachModel id=/g) || []).length, 5);
  const references = [...result.exteriorXml.matchAll(/ModelFile="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(references, Array.from({ length: 7 }, (_, index) =>
    `..\\..\\douglas-dc3\\model.PaxCargo\\dc3_PaxCargo_LOD0${index}.gltf`));
  assert.match(result.exteriorXml, /<Behaviors><Component ID="ExistingAircraftBehavior"\/>/);
  assert.doesNotMatch(result.exteriorXml, /Node="NEWMAINWHEEL003"/);
  assert.doesNotMatch(result.config, /\[model\.2\]/);
  assert.equal(result.gltf.nodes.length, 1);
  assert.deepEqual(result.gltf.nodes[0].rotation, [-0.2588190451, 0, 0, 0.9659258263]);
  assert.equal(result.gltf.buffers.length, 1);
  assert.equal(result.gltf.buffers[0].byteLength, result.binary.length);
  assert.doesNotMatch(result.xml, /&gt;K:|Lovis_Tire_(Pressure|Tread)|RUPTURE|FAILURE/i);
  assert.equal((result.xml.match(/\(&gt;L:/g) || []).length, 1);
  assert.match(result.xml, /SIM ON GROUND/);
  assert.match(result.xml, /GENERAL ENG RPM:2/);
});

test("probe retains the twin prop effect when built from the current model configuration", () => {
  const { originalFor, nativePropellerFor } = require("../tools/Build-PropEarlyCrankingPrototype.cjs");
  const input = exterior.replace("</Behaviors>", `${originalFor(1)}${originalFor(2)}${nativePropellerFor(1)}${nativePropellerFor(2)}</Behaviors>`);
  const result = build(currentConfig, input);
  assert.match(result.exteriorXml, /ID="Lovis_PropEarly_1"/);
  assert.match(result.exteriorXml, /ID="Lovis_PropEarly_2"/);
  assert.match(result.config, /normal=LovisTireProbeExterior\.xml/);
});

test("native tire is restored when preview guards fail or attachment presence expires", () => {
  const result = build(baseline, exterior);
  const nativeCodes = [...result.exteriorXml.matchAll(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/g)]
    .map(match => match[1]);
  assert.equal(nativeCodes.length, 1);
  const previewCode = result.xml.match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1];
  const update = result.xml.match(/<Update Frequency="10">([\s\S]*?)<\/Update>/)[1];
  const machine = new Machine({
    "A:SIM ON GROUND": 1, "A:GROUND VELOCITY": 0,
    "A:GENERAL ENG RPM:1": 0, "A:GENERAL ENG RPM:2": 0,
    "L:Lovis_Tire_Left_Flat_Active": 0, "E:ABSOLUTE TIME": 100,
  });
  const evaluate = code => {
    machine.execute(parse(code));
    const value = machine.pop();
    assert.equal(machine.stack.length, 0);
    return value;
  };
  for (const code of nativeCodes) assert.equal(evaluate(code), 1);
  assert.equal(evaluate(previewCode), 0);
  machine.execute(parse(update));
  assert.deepEqual(machine.writes, [["L:Lovis_Tire_Probe_Seen", 0]]);
  machine.writes.length = 0;
  machine.set("L:Lovis_Tire_Left_Flat_Active", 1);
  machine.execute(parse(update));
  assert.deepEqual(machine.writes, [["L:Lovis_Tire_Probe_Seen", 100]]);
  for (const code of nativeCodes) assert.equal(evaluate(code), 0);
  assert.equal(evaluate(previewCode), 1);
  for (const [name, value] of [
    ["A:SIM ON GROUND", 0], ["A:GROUND VELOCITY", 0.5],
    ["A:GENERAL ENG RPM:1", 1], ["A:GENERAL ENG RPM:2", 1],
    ["L:Lovis_Tire_Left_Flat_Active", 0],
    ["L:Lovis_Tire_Left_Flat_Active", 2],
  ]) {
    const old = machine.get(name);
    machine.set(name, value);
    for (const code of nativeCodes) assert.equal(evaluate(code), 1);
    assert.equal(evaluate(previewCode), 0);
    machine.set(name, old);
  }
  machine.set("E:ABSOLUTE TIME", 100.5);
  for (const code of nativeCodes) assert.equal(evaluate(code), 1);
  machine.set("E:ABSOLUTE TIME", 99);
  for (const code of nativeCodes) assert.equal(evaluate(code), 1);
  assert.doesNotMatch(result.exteriorXml, /Node="(LeftStillWheel|righttyre|tailwheel)"/);
});

test("probe buffer has a flat lower contour and all triangle indices remain in bounds", () => {
  const { gltf, binary } = build(baseline, exterior);
  const segments = 192;
  const sections = 144;
  const positions = gltf.accessors[0];
  const points = Array.from({ length: positions.count }, (_, index) =>
    [0, 1, 2].map(axis => binary.readFloatLE(index * 36 + axis * 4)));
  const tirePoints = points.slice(0, segments * sections);
  const bottom = Math.min(...points.map(point => point[1]));
  assert.ok(points.filter(point => Math.abs(point[1] - bottom) < 1e-6).length > 8);
  assert.ok(Math.abs(Math.max(...tirePoints.map(point => point[0])) -
    Math.min(...tirePoints.map(point => point[0])) - 17.40 * 0.0254) < 1e-6);
  const bead = tirePoints.filter(point => Math.abs(point[0]) < 1e-6 &&
    Math.abs(Math.hypot(point[1], point[2]) - 0.255) < 1e-6);
  assert.equal(bead.length, segments);
  assert.ok(Math.max(...bead.map(point => Math.hypot(point[1], point[2]))) < 0.263,
    "Bead must overlap the inspected ~0.267 m hub lip rather than leave a radial gap");
  for (let segment = 0; segment < segments; segment++) {
    const angle = segment * 2 * Math.PI / segments;
    if (Math.cos(angle) >= 0) {
      const height = 45.05 * 0.0254 / 2 * Math.cos(angle);
      assert.ok(Math.abs(points[segment * sections][1] - height) < 1e-6,
        "The crown must retain its original upper height");
    }
  }
  const tread = Array.from({ length: segments }, (_, segment) => points[segment * sections]);
  assert.ok(Math.abs(tread[0][1] - 45.05 * 0.0254 / 2) < 1e-6);
  assert.ok(Math.abs(bottom + 45.05 * 0.0254 / 2) < 1e-6,
    "Keep the previously accepted tire bottom at the native hub height");
  const bottomPatch = tread.filter(point => Math.abs(point[1] - bottom) < 1e-6);
  assert.ok(bottomPatch.length >= 24, "The flattened contact patch must be centered at six o'clock");
  assert.ok(Math.max(...bottomPatch.map(point => point[2])) -
    Math.min(...bottomPatch.map(point => point[2])) >= 0.60,
  "The flat bottom must be visibly wider than the prior subtle patch");
  assert.ok(tread.filter(point => Math.abs(point[1] - bottom) < 1e-6).every(point => point[1] < -0.56),
    "Only the bottom contact patch may be planar");
  for (let index = 0; index < tread.length; index++) {
    const previous = tread[(index + tread.length - 1) % tread.length];
    const current = tread[index];
    const next = tread[(index + 1) % tread.length];
    const a = [current[1] - previous[1], current[2] - previous[2]];
    const b = [next[1] - current[1], next[2] - current[2]];
    const cosine = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
    const turn = Math.acos(Math.max(-1, Math.min(1, cosine)));
    assert.ok(turn < 0.15, `Abrupt shoulder at tread segment ${index}: ${turn} radians`);
  }
  assert.ok(gltf.nodes[0].translation[0] > 0.18 && gltf.nodes[0].translation[0] < 0.20);
  for (let index = 0; index < points.length; index++) {
    const normal = [0, 1, 2].map(axis => binary.readInt8(index * 36 + 16 + axis) / 127);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 0.01);
  }
  const indexView = gltf.bufferViews[1];
  for (let offset = indexView.byteOffset; offset < binary.length; offset += 2) {
    assert.ok(binary.readUInt16LE(offset) < positions.count);
  }
  assert.ok(indexView.byteOffset % 4 === 0);
});

test("rubber preview has four recessed circumferential grooves without opening the bead seats", () => {
  const { gltf, binary } = build(baseline, exterior);
  const sections = 144;
  const crown = Array.from({ length: sections }, (_, section) => ({
    x: binary.readFloatLE(section * 36),
    radius: binary.readFloatLE(section * 36 + 4),
  })).filter(point => point.radius > 0.54);
  for (const center of [-0.10, -0.045, 0.045, 0.10]) {
    const groove = crown.filter(point => Math.abs(point.x - center) < 0.006);
    const before = crown.filter(point => point.x > center - 0.025 && point.x < center - 0.012);
    const after = crown.filter(point => point.x > center + 0.012 && point.x < center + 0.025);
    assert.ok(groove.length && before.length && after.length, `Sample both shoulders of groove ${center}`);
    const floor = Math.min(...groove.map(point => point.radius));
    assert.ok(floor + 0.001 < Math.min(...before.map(point => point.radius)));
    assert.ok(floor + 0.001 < Math.min(...after.map(point => point.radius)));
  }
  const material = gltf.materials[0];
  assert.ok(material.pbrMetallicRoughness.baseColorFactor.slice(0, 3).every(value => value < 0.1));
  assert.equal(material.emissiveFactor, undefined);
});

test("rim-seating bore reaches both sidewalls rather than narrowing only at the axial center", () => {
  const { gltf, binary } = build(baseline, exterior);
  const segments = 192;
  const sections = 144;
  for (let segment = 0; segment < segments; segment++) {
    const seat = [];
    for (let section = 0; section < sections; section++) {
      const offset = (segment * sections + section) * 36;
      const x = binary.readFloatLE(offset);
      const radius = Math.hypot(binary.readFloatLE(offset + 4), binary.readFloatLE(offset + 8));
      if (Math.abs(radius - 0.255) < 1e-6) seat.push(x);
    }
    assert.ok(Math.min(...seat) <= -0.21 && Math.max(...seat) >= 0.21,
      `Rim overlap must span both bead seats at circumference segment ${segment}`);
  }
});

test("optimized bounds include the rotated tire", () => {
  const { gltf, binary } = build(baseline, exterior);
  const bounds = gltf.asset.extensions.ASOBO_asset_optimized;
  const min = bounds.BoundingBoxMin.split(" ").map(Number);
  const max = bounds.BoundingBoxMax.split(" ").map(Number);
  const translation = gltf.nodes[0].translation;
  const cosine = Math.sqrt(3) / 2;
  for (let index = 0; index < gltf.accessors[0].count; index++) {
    const offset = index * 36;
    const [x, y, z] = [0, 1, 2].map(axis => binary.readFloatLE(offset + axis * 4));
    const point = [x + translation[0], cosine * y + 0.5 * z + translation[1],
      -0.5 * y + cosine * z + translation[2]];
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(point[axis] >= min[axis] - 1e-6 && point[axis] <= max[axis] + 1e-6);
    }
  }
});

test("probe rejects other model families and conflicting attachments", () => {
  assert.throws(() => build(baseline.replace("model.PaxCargo\\dc3_PaxCargo.xml", "model.PAXL\\dc3PAXL.xml"), exterior),
    /supported Classic PaxCargo/);
  assert.throws(() => build(baseline + "\n[model.2]\n", exterior), /existing attachment/);
  assert.throws(() => build(baseline, exterior.replace('minSize="120"', 'minSize="bad"')), /Unexpected exterior LOD/);
  assert.throws(() => build(baseline, exterior + "<ModelAttachments/>"), /existing model attachments/);
});
