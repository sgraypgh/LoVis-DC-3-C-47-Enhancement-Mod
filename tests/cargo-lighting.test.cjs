"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { cargoLighting, cargoVariants, isolatedBus } = require("../tools/Build-CargoLighting.cjs");
const { parse, Machine } = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const aircraft = path.join(__dirname, "..", "SimObjects", "Airplanes");
const base = fs.readFileSync(path.join(aircraft, "lovis-dc3", "systems.cfg"), "utf8");
const generated = cargoLighting(base);

test("cargo aircraft exclude inaccessible passenger effects and isolate their loads", () => {
  assert.equal(cargoLighting(generated), generated);
  assert.equal([...generated.matchAll(/^lightdef\.\d+=Type:10#Index:7#/gm)].length, 9);
  assert.doesNotMatch(generated, /^lightdef\.\d+=Type:10#Index:[56]#/m);
  assert.match(generated, new RegExp(`^bus\\.7=Name:${isolatedBus}$`, "m"));
  for (const [line, circuit] of [[64, 54], [65, 55]]) {
    assert.match(generated, new RegExp(`^line\\.${line}=Name:Cabin_Lights_${circuit}_Line#Connection:Cabin_Lights_${circuit},${isolatedBus}$`, "m"));
  }
  assert.match(generated, /^line\.66=Name:Cabin_Lights_56_Line#Connection:Cabin_Lights_56,MAIN_DC_BUS$/m);
  assert.deepEqual([...generated.matchAll(/^lightdef\.(\d+)=/gm)].map(m => Number(m[1])),
    Array.from({length: 69}, (_, i) => i));
  for (const variant of cargoVariants) {
    assert.equal(fs.readFileSync(path.join(aircraft, variant, "systems.cfg"), "utf8"), generated, variant);
  }
});

test("cargo conversion rejects unexpected electrical or lighting layouts", () => {
  assert.throws(() => cargoLighting(base.replace("line.64=Name:Cabin_Lights_54_Line", "line.64=Name:other")),
    /passenger-light line 64/);
  assert.throws(() => cargoLighting(base.replace("lightdef.60=Type:10#Index:5#", "lightdef.60=Type:10#Index:7#")),
    /passenger ceiling and seat effects/);
  assert.throws(() => cargoLighting(base.replace("bus.6=Name:RH_Eng_BUS", "bus.7=Name:OTHER")),
    /bus 7 is already in use/);
});

test("both cockpit light settings share the reduced effect in every variant", () => {
  const effect = fs.readFileSync(path.join(__dirname, "..", "Effects", "LOVIS_CockpitLight.fx"), "utf8");
  assert.match(effect, /^\[LightAttributes\.0\][\s\S]*?^Intensity=0\.1875$/m);
  for (const variant of ["lovis-dc3", "lovis-c47", "lovis-dc3-21-seat", "lovis-dc3-28-seat",
    "lovis-dc3-sleeper", ...cargoVariants]) {
    const config = fs.readFileSync(path.join(aircraft, variant, "systems.cfg"), "utf8");
    assert.match(config, /^lightdef\.6=Type:10#Index:4#.*#EffectFile:LOVIS_CockpitLight#PotentiometerIndex:22$/m);
  }
  for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
    const xml = fs.readFileSync(path.join(aircraft, "lovis-dc3", "model.common", name), "utf8");
    const control = xml.match(/<UseTemplate Name="ASOBO_LIGHTING_Switch_Light_Cabin_Template">\s*<NODE_ID>DEICE_Switch_Engine<\/NODE_ID>[\s\S]*?<\/UseTemplate>/);
    assert.ok(control);
    assert.match(control[0], /<TOOLTIP_TITLE>'Cockpit Lights'<\/TOOLTIP_TITLE>/);
    assert.match(control[0], /<DIMMER_POS_1_VALUE>20<\/DIMMER_POS_1_VALUE>/);
    assert.match(control[0], /<POTENTIOMETER>22<\/POTENTIOMETER>/);
  }
});

test("tail-light brightness is independent of wing lights and follows bus voltage", () => {
  for (const variant of ["lovis-dc3", "lovis-c47", "lovis-dc3-21-seat", "lovis-dc3-28-seat",
    "lovis-dc3-sleeper", ...cargoVariants]) {
    const config = fs.readFileSync(path.join(aircraft, variant, "systems.cfg"), "utf8");
    for (const index of [2, 54])
      assert.match(config, new RegExp(`^lightdef\\.${index}=Type:3#Index:2#.*#PotentiometerIndex:24#EmMesh:light_ah_white$`, "m"));
    for (const index of [0, 1])
      assert.match(config, new RegExp(`^lightdef\\.${index}=Type:3#Index:1#.*#PotentiometerIndex:2#`, "m"));
  }
  for (const [name, rpn] of [["dc3_interior.xml", "classic-rpn.xml"],
    ["dc3_interior_retrofit.xml", "retrofit-rpn.xml"]]) {
    const xml = fs.readFileSync(path.join(aircraft, "lovis-dc3", "model.common", name), "utf8");
    assert.match(xml, /<Include ModelBehaviorFile="LovisDC3\\Lighting\.xml"\/>/);
    assert.match(xml, /<UseTemplate Name="Lovis_Tail_Light_Switch"\s*\/>/);
    const source = fs.readFileSync(path.join(__dirname, "..", "src", "maintenance", rpn), "utf8");
    const code = source.match(/^.*LIGHT POTENTIOMETER:23.*LIGHT_POTENTIOMETER_24_SET.*$/m);
    assert.ok(code);
    for (const [position, voltage, expected] of [[0, 1, 0], [50, 1, 50], [100, 1, 100], [100, 0.5, 50], [50, 0, 0]]) {
      const m = new Machine({"A:LIGHT POTENTIOMETER:23": position, "L:Lovis_Bus_Brightness_Factor": voltage});
      m.execute(parse(code[0]));
      assert.deepEqual(m.writes, [["K:LIGHT_POTENTIOMETER_24_SET", expected]]);
    }
  }
});

test("tail control uses the physical DIM/OFF/BRIGHT order and matching tooltip", () => {
  const xml = fs.readFileSync(path.join(__dirname, "..", "ModelBehaviorDefs", "LovisDC3", "Lighting.xml"), "utf8");
  assert.match(xml, /<Preset ID="LIGHTING_NAV_2">/);
  assert.match(xml, /<TOOLTIP_ENTRY_0>LIGHTING_NAV_2<\/TOOLTIP_ENTRY_0>/);
  const tooltip = xml.match(/<TTValue RPN="True">([\s\S]*?)<\/TTValue>/);
  const command = xml.match(/<Set>\s*<Code>([\s\S]*?)<\/Code>/);
  const init = xml.match(/<Init>([\s\S]*?)<\/Init>/);
  assert.ok(tooltip && command && init);
  assert.match(command[1], /2 l0 1 != \(&gt;K:2:NAV_LIGHTS_SET\)/);
  for (const [position, label, on, brightness] of [[0, "DIM", 1, 50], [1, "OFF", 0, 0], [2, "BRIGHT", 1, 100]]) {
    const tip = new Machine({"L:LIGHTING_NAV_2": position});
    tip.execute(parse(tooltip[1].replace(/'(DIM|OFF|BRIGHT)'/g, "'$1'_n")));
    assert.equal(tip.pop(), label);
    const m = new Machine();
    const code = command[1].replace(/\bp0\b/g, String(position))
      .replace("2 l0 1 != (&gt;K:2:NAV_LIGHTS_SET)", "l0 1 != (&gt;K:NAV_LIGHTS_2_SET)");
    m.execute(parse(code));
    assert.deepEqual(m.writes, [["L:LIGHTING_NAV_2", position],
      ["K:NAV_LIGHTS_2_SET", on], ["K:LIGHT_POTENTIOMETER_23_SET", brightness]]);
    assert.equal(m.stack.length, 0);
    assert.match(xml, new RegExp(`<CODE_POS_${position}>${position} \\(&gt;B:LIGHTING_NAV_2_Set\\)<\\/CODE_POS_${position}>`));
  }
  for (const [on, pot, expected] of [[0, 0, ["L:LIGHTING_NAV_2", 1]],
    [0, 100, ["L:LIGHTING_NAV_2", 1]], [1, 50, ["L:LIGHTING_NAV_2", 0]],
    [1, 100, ["L:LIGHTING_NAV_2", 2]], [1, 0, ["B:LIGHTING_NAV_2_Set", 2]]]) {
    const m = new Machine({"A:LIGHT NAV:2": on, "A:LIGHT POTENTIOMETER:23": pot});
    m.execute(parse(init[1]));
    assert.deepEqual(m.writes, [expected]);
    assert.equal(m.stack.length, 0);
  }
  assert.match(xml, /<Binding EventID="NAV_LIGHTS_ON"><Param RPN="True">2<\/Param><\/Binding>/);
  assert.match(xml, /<Binding EventID="NAV_LIGHTS_OFF"><Param RPN="True">1<\/Param><\/Binding>/);
});
