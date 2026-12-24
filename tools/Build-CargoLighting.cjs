"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const cargoVariants = ["lovis-dc3-cargo", "lovis-c47-cargo", "lovis-c47-troop"];
const isolatedBus = "Cargo_Unfitted_Passenger_Lights_BUS";

function cargoLighting(source) {
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  if (source.includes(`bus.7=Name:${isolatedBus}`)) {
    assert.doesNotMatch(source, /^lightdef\.\d+=Type:10#Index:[56]#/m);
    for (const index of [54, 55])
      assert.match(source, new RegExp(`^line\\.\\d+=Name:Cabin_Lights_${index}_Line#Connection:Cabin_Lights_${index},${isolatedBus}$`, "m"));
    return source;
  }
  const passenger = [...source.matchAll(/^lightdef\.(\d+)=Type:10#Index:([56])#[^\r\n]*/gm)];
  assert.equal(passenger.length, 29, "Expected the original passenger ceiling and seat effects");
  assert.deepEqual(passenger.map(match => Number(match[1])), Array.from({length: 29}, (_, i) => i + 60));
  const cargo = [...source.matchAll(/^lightdef\.(\d+)=Type:10#Index:7#[^\r\n]*/gm)];
  assert.deepEqual(cargo.map(match => Number(match[1])), Array.from({length: 9}, (_, i) => i + 89));
  assert.doesNotMatch(source, /^bus\.7=/m, "Electrical bus 7 is already in use");
  const bus = "bus.6=Name:RH_Eng_BUS";
  assert.equal(source.split(bus).length, 2, "Expected one final aircraft bus");
  source = source.replace(bus, bus + newline + `bus.7=Name:${isolatedBus}`);
  for (const [line, index] of [[64, 54], [65, 55]]) {
    const original = `line.${line}=Name:Cabin_Lights_${index}_Line#Connection:Cabin_Lights_${index},MAIN_DC_BUS`;
    assert.equal(source.split(original).length, 2, `Expected one passenger-light line ${line}`);
    source = source.replace(original, original.replace("MAIN_DC_BUS", isolatedBus));
  }
  source = source.replace(/^;Cabin Lights Pax (?:Top|Side) \(Type:Cabin\)\r?\n/gm, "");
  source = source.replace(/^lightdef\.(?:6\d|7\d|8[0-8])=Type:10#Index:[56]#[^\r\n]*\r?\n/gm, "");
  source = source.replace(/^lightdef\.(8[9]|9[0-7])=(Type:10#Index:7#)/gm,
    (_, index, rest) => `lightdef.${Number(index) - 29}=${rest}`);
  assert.doesNotMatch(source, /^lightdef\.\d+=Type:10#Index:[56]#/m);
  return source;
}

if (require.main === module) {
  assert.equal(process.argv.length, 3, "Usage: Build-CargoLighting.cjs <aircraft-root>");
  for (const variant of cargoVariants) {
    const filename = path.join(process.argv[2], variant, "systems.cfg");
    const original = fs.readFileSync(filename, "utf8");
    const result = cargoLighting(original);
    if (result !== original) fs.writeFileSync(filename, result);
  }
}

module.exports = { cargoLighting, cargoVariants, isolatedBus };
