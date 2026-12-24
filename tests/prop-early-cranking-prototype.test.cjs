"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { build, buildIsolated, originalFor, replacementFor, nativePropellerFor, propellerFor, addPreFireSmoke } =
  require("../tools/Build-PropEarlyCrankingPrototype.cjs");
const { parse, Machine } = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
const { patchGroundEquipmentVisibility } = require("../tools/Build-GroundEquipmentVisibility.cjs");

const root = path.join(__dirname, "..");
const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
const exterior = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3",
  "model.PaxCargo", "dc3_PaxCargo.xml"), "utf8");
const visual = engine => ({
  update: parse(propellerFor(engine).match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]),
  anim: parse(propellerFor(engine).match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]),
  firing: parse(replacementFor(engine).match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]),
});
const visuals = [null, visual(1), visual(2)];

function machine() {
  return new Machine({
    "A:IS USER SIM": 1, "A:SIM ON GROUND": 1,
    "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
    "L:1:Lovis_Starter_Load_Armed": 1,
    "A:GENERAL ENG OIL TEMPERATURE:1": 15, "A:GENERAL ENG OIL TEMPERATURE:2": 15,
    "L:SWITCH_STARTER": 1, "L:MESH_STARTER": 1,
  });
}
function step(m, engine, time) {
  m.set("E:SIMULATION TIME", time);
  m.execute(visuals[engine].firing);
  m.execute(visuals[engine].update);
  assert.equal(m.stack.length, 0);
}
function animatedAngle(m, engine) {
  m.execute(visuals[engine].anim);
  const result = m.pop();
  assert.equal(m.stack.length, 0);
  return result;
}

test("generator replaces only the two parent and propeller bindings", () => {
  const output = build(exterior);
  const eol = exterior.includes("\r\n") ? "\r\n" : "\n";
  let restored = output;
  for (const engine of [1, 2]) {
    restored = restored.replace(replacementFor(engine).replace(/\n/g, eol), originalFor(engine).replace(/\n/g, eol));
    restored = restored.replace(propellerFor(engine).replace(/\n/g, eol), nativePropellerFor(engine).replace(/\n/g, eol));
  }
  restored = restored.replace(
    "(A:CIRCUIT ON:'Nav_Light_2'_n, Bool) if{ (A:LIGHT POTENTIOMETER:24, percent over 100) 5000 * } els{ 0 }",
    "(L:LIGHTING_NAV_2) 1 == if{ 5000 } els{ 100 }");
  assert.equal(restored, patchGroundEquipmentVisibility(addPreFireSmoke(exterior)));
  assert.throws(() => build(output), /without another prop prototype/);
  assert.throws(() => build(exterior.replace("Custom_prop_0,number", "other")), /Expected exactly one/);
  assert.throws(() => build(exterior + '<Component ID="Lovis_PropVis_1"/>'), /another prop prototype/);
  assert.throws(() => build(exterior.replace("els{ 100 }", "els{ 99 }")), /tail-light emissive/);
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

test("all configured exterior families contain both generated proxies and native visibility nodes", () => {
  for (const [family, aliases, nativeDirectory] of [
    ["Pax", ["Pax", "PaxRetrofit"], "douglas-dc3-livery-PLmetal\\model.PAXL"],
    ["Cargo", ["Cargo", "CargoRetrofit"], "douglas-dc3-livery-oledusty\\model.cargostd"],
    ["PaxCargo", ["PaxCargo", "PaxCargoRetrofit"], "douglas-dc3\\model.PaxCargo"],
    ["PaxRight", ["PaxRight"], "douglas-dc3-livery-bluestripe\\model.bluestripe"],
  ]) {
    const model = `model.LovisProp${family}`;
    const xml = fs.readFileSync(path.join(aircraft, model, "LovisPropExterior.xml"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(patchGroundEquipmentVisibility(xml), xml, `${model} must retain the walking-visibility fix`);
    for (const node of ["security", "powercord", "batterydoorOPEN", "batterydoorCLOSED"]) {
      const code = xml.match(new RegExp(`<NODE_ID>${node}</NODE_ID>\\s*<VISIBILITY_CODE>([\\s\\S]*?)</VISIBILITY_CODE>`));
      assert.ok(code);
      for (const [speed, expected] of [[0, 1], [0.1, 0]]) {
        const m = new Machine({ "L:SWITCH_security": 1, "L:DUCKWORKS_SWITCH_BATCART_Position": 0,
          "A:GROUND VELOCITY": speed, "A:GPS GROUND SPEED": 5 });
        m.execute(parse(code[1]));
        assert.equal(m.pop(), node === "batterydoorCLOSED" ? 1 - expected : expected);
        assert.deepEqual(m.writes, []);
      }
    }
    const tailCode = xml.match(/<NODE_ID>light_ah_white<\/NODE_ID>\s*<EMISSIVE_CODE>([\s\S]*?)<\/EMISSIVE_CODE>/);
    assert.ok(tailCode);
    for (const powered of [0, 1]) {
      for (const [brightness, expected] of [[0, 0], [0.5, 2500], [1, 5000]]) {
        const m = new Machine({ "A:CIRCUIT ON:Nav_Light_2": powered, "A:LIGHT POTENTIOMETER:24": brightness });
        m.execute(parse(tailCode[1]));
        assert.equal(m.pop(), powered ? expected : 0);
        assert.equal(m.stack.length, 0);
      }
    }
    for (const alias of aliases) {
      const cfg = fs.readFileSync(path.join(aircraft, `model.Lovis${alias}`, "model.cfg"), "utf8");
      assert.ok(cfg.includes(`normal=..\\${model}\\LovisPropExterior.xml`));
    }
    for (const engine of [1, 2]) {
      assert.ok(xml.includes(replacementFor(engine)));
      assert.ok(xml.includes(propellerFor(engine)));
      assert.equal((xml.match(new RegExp(`L:Lovis_PropEarly_${engine}_SmokeTime, seconds\\) 0 &gt;`, "g")) || []).length, 4);
    }
    const lods = [...xml.matchAll(/<LOD\b[^>]*\bModelFile="([^"]+)"/g)];
    assert.equal(lods.length, 7);
    for (const lod of lods) assert.ok(lod[1].startsWith(`..\\..\\${nativeDirectory}\\`));
  }
  const paxCargo = fs.readFileSync(path.join(aircraft, "model.LovisPropPaxCargo", "LovisPropExterior.xml"), "utf8");
  assert.match(paxCargo, /Lovis_Prop_Frost_Visuals/);
  assert.doesNotMatch(paxCargo, /Lovis_C47_B4_Stock_Baggage/);
});

test("both engines sustain 32.5 prop RPM with magnetos off despite fast native RPM", () => {
  for (const engine of [1, 2]) {
    const m = machine(), selection = (engine - 1) * 2;
    m.set("L:SWITCH_STARTER", selection);
    m.set("L:MESH_STARTER", selection);
    m.set(`A:PROP RPM:${engine}`, 507);
    m.set(`A:GENERAL ENG RPM:${engine}`, 900);
    m.set(`A:PROP ROTATION ANGLE:${engine}`, 70);
    for (let i = 0; i <= 3600; i++) step(m, engine, 100 + i / 60);
    assert.equal(m.get(`L:Lovis_StartVisual_${engine}_Proxy`), 1);
    assert.equal(m.get(`L:Lovis_StartVisual_${engine}_RPM`), 32.5);
    assert.equal(m.get(`L:Lovis_PropEarly_${engine}_Weight`), 0);
    assert.equal(m.get(`L:Lovis_StartVisual_${3 - engine}_Proxy`), 0);
    let before = animatedAngle(m, engine), travel = 0;
    for (let frame = 1; frame <= 180; frame++) {
      step(m, engine, 160 + frame / 60);
      const after = animatedAngle(m, engine);
      travel += (after - before + 360) % 360;
      before = after;
    }
    assert.ok(Math.abs(travel - 585) < 1e-8, `${travel} degrees in three seconds`);
  }
});

test("stale selected switches do not start a prop visual before startup initialization", () => {
  const m = machine();
  m.set("L:1:Lovis_Starter_Load_Armed", 0);
  m.set("L:SWITCH_STARTER", 0);
  m.set("L:MESH_STARTER", 0);
  m.set("A:GENERAL ENG RPM:1", 200);
  m.set("A:RECIP ENG LEFT MAGNETO:1", 1);
  m.set("L:DUCKWORKS_PRIMER_COUNT_ENG1", 1);
  for (let i = 0; i <= 60; i++) step(m, 1, 100 + i / 60);
  assert.equal(m.get("L:Lovis_StartVisual_1_Proxy"), 0);
  assert.equal(m.get("L:Lovis_PropEarly_1_Weight"), 0);
});

test("cold cranking stays above 22.5 RPM and manual release or power loss coasts to rest", () => {
  for (const cause of ["switch", "power"]) {
    const m = machine();
    m.set("L:SWITCH_STARTER", 0);
    m.set("L:MESH_STARTER", 0);
    m.set("A:GENERAL ENG OIL TEMPERATURE:1", -80);
    for (let i = 0; i <= 60; i++) step(m, 1, 100 + i / 60);
    assert.equal(m.get("L:Lovis_StartVisual_1_RPM"), 22.5);
    if (cause === "switch") m.set("L:MESH_STARTER", 1);
    else m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
    for (let i = 1; i <= 90; i++) step(m, 1, 101 + i / 60);
    assert.equal(m.get("L:Lovis_StartVisual_1_RPM"), 0);
  }
});

test("firing chug requires ignition and primer and fades after catch", () => {
  const m = machine();
  m.set("L:SWITCH_STARTER", 0);
  m.set("L:MESH_STARTER", 0);
  m.set("A:GENERAL ENG RPM:1", 200);
  m.set("L:DUCKWORKS_PRIMER_COUNT_ENG1", 1);
  for (let i = 0; i <= 60; i++) step(m, 1, 100 + i / 60);
  assert.equal(m.get("L:Lovis_PropEarly_1_Weight"), 0);
  m.set("A:RECIP ENG LEFT MAGNETO:1", 1);
  for (let i = 1; i <= 60; i++) step(m, 1, 101 + i / 60);
  assert.equal(m.get("L:Lovis_PropEarly_1_Weight"), 0, "priming alone is not firing");
  m.set("A:GENERAL ENG COMBUSTION:1", 1);
  m.set("A:PROP RPM:1", 500);
  for (let i = 1; i <= 30; i++) step(m, 1, 102 + i / 60);
  assert.ok(m.get("L:Lovis_PropEarly_1_Weight") > 0.99);
  for (let i = 31; i <= 150; i++) step(m, 1, 102 + i / 60);
  assert.equal(m.get("L:Lovis_PropEarly_1_Weight"), 0);
  assert.equal(m.get("L:Lovis_StartVisual_1_Proxy"), 0);
});

test("brief pre-mixture exhaust puffs require primed firing and preserve normal startup smoke", () => {
  const generated = addPreFireSmoke(exterior);
  for (const [engine, side] of [[1, "l"], [2, "r"]]) {
    const body = generated.match(new RegExp(`<Component ID="start_smoke_${side}"[\\s\\S]*?<FX_CODE>([\\s\\S]*?)<\\/FX_CODE>`))[1];
    const smokeCode = parse(body);
    const m = machine(), selection = (engine - 1) * 2;
    m.set("L:SWITCH_STARTER", selection);
    m.set("L:MESH_STARTER", selection);
    m.set(`A:GENERAL ENG RPM:${engine}`, 200);
    const evaluate = () => {
      m.execute(smokeCode);
      const value = m.pop();
      assert.equal(m.stack.length, 0);
      return value;
    };
    for (let frame = 0; frame <= 60; frame++) step(m, engine, 100 + frame / 60);
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 0);
    assert.equal(evaluate(), 0, "no priming or ignition");
    m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 1);
    for (let frame = 1; frame <= 30; frame++) step(m, engine, 101 + frame / 60);
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 0);
    assert.equal(evaluate(), 0, "magnetos remain off");
    m.set(`A:RECIP ENG LEFT MAGNETO:${engine}`, 1);
    step(m, engine, 101.6);
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 0);
    assert.equal(evaluate(), 0, "magnetos and primer alone must not emit smoke");
    m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
    step(m, engine, 101.7);
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 0);
    assert.equal(evaluate(), 1, "primed firing pulse");
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 60);
    assert.equal(evaluate(), 0, "between pulses");
    for (let frame = 1; frame <= 360; frame++) step(m, engine, 101.7 + frame / 60);
    m.set(`L:Lovis_StartVisual_${engine}_Angle`, 0);
    assert.equal(evaluate(), 0, "puffs are bounded during prolonged cranking");
    m.set(`L:exhaust_${side}_count`, 3);
    m.set(`L:Lovis_StartVisual_${engine}_Proxy`, 0);
    assert.equal(evaluate(), 1, "native combustion smoke remains available");
    m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 0);
    assert.equal(evaluate(), 0, "stale native smoke count cannot imply firing");
  }
});

test("slow-running catch aligns phases before returning to native rotation", () => {
  const m = machine();
  m.set("L:SWITCH_STARTER", 0);
  m.set("L:MESH_STARTER", 0);
  m.set("A:PROP ROTATION ANGLE:1", 40);
  for (let i = 0; i <= 60; i++) step(m, 1, 100 + i / 60);
  m.set("A:GENERAL ENG COMBUSTION:1", 1);
  m.set("A:PROP RPM:1", 110);
  let nativeAngle = 40, previous = animatedAngle(m, 1), handedOff = false;
  for (let i = 1; i <= 240; i++) {
    nativeAngle = (nativeAngle + 11) % 360;
    m.set("A:PROP ROTATION ANGLE:1", nativeAngle);
    step(m, 1, 101 + i / 60);
    const angle = animatedAngle(m, 1);
    const delta = (angle - previous + 360) % 360;
    assert.ok(delta < 20, `visible phase jump of ${delta} degrees`);
    previous = angle;
    if (!m.get("L:Lovis_StartVisual_1_Proxy")) { handedOff = true; break; }
  }
  assert.ok(handedOff);
  assert.equal(animatedAngle(m, 1), nativeAngle);
});

test("normal and AI operation read the native prop angle, and moving aircraft exit the proxy", () => {
  const m = machine();
  m.set("A:PROP ROTATION ANGLE:1", 123);
  assert.equal(animatedAngle(m, 1), 123);
  m.set("L:SWITCH_STARTER", 0);
  m.set("L:MESH_STARTER", 0);
  step(m, 1, 100);
  m.set("A:IS USER SIM", 0);
  step(m, 1, 100.1);
  assert.equal(m.get("L:Lovis_StartVisual_1_Proxy"), 0);
  assert.equal(animatedAngle(m, 1), 123);
  m.set("A:IS USER SIM", 1);
  step(m, 1, 100.2);
  m.set("L:SWITCH_STARTER", 1);
  m.set("A:GROUND VELOCITY", 6);
  step(m, 1, 100.3);
  assert.equal(m.get("L:Lovis_StartVisual_1_Proxy"), 0);
});

test("shutdown follows native slowing rotation without re-entering the firing chug", () => {
  for (const engine of [1, 2]) {
    const m = machine();
    m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
    m.set(`A:RECIP ENG LEFT MAGNETO:${engine}`, 1);
    m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 2);
    step(m, engine, 100);
    m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 0);
    let nativeAngle = 0;
    for (let frame = 1; frame <= 180; frame++) {
      nativeAngle = (nativeAngle + 10 * (1 - frame / 180)) % 360;
      m.set(`A:PROP ROTATION ANGLE:${engine}`, nativeAngle);
      m.set(`A:GENERAL ENG RPM:${engine}`, 700 * (1 - frame / 180));
      step(m, engine, 100 + frame / 60);
      assert.equal(m.get(`L:Lovis_StartVisual_${engine}_Proxy`), 0);
      assert.equal(m.get(`L:Lovis_PropEarly_${engine}_Weight`), 0);
      assert.equal(animatedAngle(m, engine), nativeAngle);
    }
  }
});

test("both cockpit tachometers use the proxy only during user-aircraft cranking", () => {
  for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
    const xml = fs.readFileSync(path.join(aircraft, "model.common", name), "utf8");
    for (const engine of [1, 2]) {
      const proxy = `L:Lovis_StartVisual_${engine}_RPM, rpm) 1.7778 *`;
      assert.equal(xml.split(proxy).length - 1, engine === 1 ? 1 : 2);
      assert.ok(xml.includes(`(A:IS USER SIM, bool) (L:Lovis_StartVisual_${engine}_Proxy, bool) and`));
      assert.ok(xml.includes(`els{ (A:GENERAL ENG RPM:${engine}, RPM) } 100 /`));
    }
  }
});
