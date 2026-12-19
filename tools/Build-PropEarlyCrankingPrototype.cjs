"use strict";

const fs = require("node:fs");

function originalFor(engine) {
  const index = engine - 1;
  return `    <UseTemplate Name="ASOBO_GT_Anim_Code">
        <ANIM_NAME>Custom_prop_${index}</ANIM_NAME>
        <ANIM_CODE>(L:Custom_prop_${index},number) 100 %</ANIM_CODE>
        <ANIM_LENGTH>100</ANIM_LENGTH>
    </UseTemplate>`;
}

function replacementFor(engine) {
  const index = engine - 1;
  const selection = index * 2;
  return `    <UseTemplate Name="ASOBO_GT_Anim_Code">
        <ANIM_NAME>Custom_prop_${index}</ANIM_NAME>
        <ANIM_CODE>
            (A:IS USER SIM, bool) if{
                (L:Custom_prop_${index}, number) 100 %
                (L:Custom_prop_${index}, number) 100 % 0.18849555921538758 * sin
                4 * (L:Lovis_PropEarly_${engine}_Weight, number) * + 100 + 100 %
            } els{ (L:Custom_prop_${index}, number) 100 % }
        </ANIM_CODE>
        <ANIM_LENGTH>100</ANIM_LENGTH>
    </UseTemplate>
    <Component ID="Lovis_PropEarly_${engine}">
        <UseTemplate Name="ASOBO_GT_Update">
            <FREQUENCY>60</FREQUENCY>
            <UPDATE_CODE>
                (L:Lovis_PropEarly_${engine}_LastTime, seconds) 0 &gt; if{
                    (E:SIMULATION TIME, seconds) (L:Lovis_PropEarly_${engine}_LastTime, seconds) -
                    0 max 0.1 min
                } els{ 0 } sp0
                (E:SIMULATION TIME, seconds) (&gt;L:Lovis_PropEarly_${engine}_LastTime, seconds)
                (A:IS USER SIM, bool)
                (L:SWITCH_Starter, number) ${selection} == and
                (L:mesh_Starter, number) ${selection} == and
                (A:GENERAL ENG COMBUSTION:${engine}, bool) ! and if{
                    (L:Lovis_PropEarly_${engine}_Weight, number) l0 4 * + 1 min
                } els{
                    (L:Lovis_PropEarly_${engine}_Weight, number) l0 4 * - 0 max
                }
                (&gt;L:Lovis_PropEarly_${engine}_Weight, number)
            </UPDATE_CODE>
        </UseTemplate>
    </Component>`;
}

function build(exterior) {
  if (/ID="Lovis_Prop(?:Early|Vis)_[12]"/.test(exterior)) {
    throw new Error("Expected original parent animations without another prop prototype.");
  }
  let result = exterior;
  for (const engine of [1, 2]) {
    const original = originalFor(engine);
    const pattern = original.split("\n").map(line => line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\r?\\n");
    const matches = [...result.matchAll(new RegExp(pattern, "g"))];
    if (matches.length !== 1) {
      throw new Error(`Expected exactly one original parent animation for engine ${engine}.`);
    }
    const match = matches[0];
    const replacement = replacementFor(engine);
    const updated = match[0].includes("\r\n") ? replacement.replace(/\n/g, "\r\n") : replacement;
    result = result.slice(0, match.index) + updated + result.slice(match.index + match[0].length);
  }
  return result;
}

function buildIsolated(exterior, assetDirectory) {
  if (!/^\.\.\\\.\.\\[A-Za-z0-9._-]+\\[A-Za-z0-9._-]+$/.test(assetDirectory)) {
    throw new Error("Expected an aircraft model directory relative to the isolated exterior.");
  }
  if (/ModelAttachments|AttachModel|MergeModel/i.test(exterior)) {
    throw new Error("Cannot relocate an exterior with model attachments.");
  }
  let count = 0;
  const result = build(exterior).replace(/(<LOD\b[^>]*\bModelFile=")([^"]+)(")/g, (_, prefix, file, suffix) => {
    if (!/^[A-Za-z0-9._-]+\.gltf$/i.test(file)) {
      throw new Error(`Unexpected LOD model path: ${file}`);
    }
    count++;
    return `${prefix}${assetDirectory}\\${file}${suffix}`;
  });
  if (count !== 7) throw new Error("Expected exactly seven native LOD model references.");
  return result;
}

if (require.main === module) {
  try {
    const [input, output, assetDirectory] = process.argv.slice(2);
    if (!input || !output || process.argv.length < 4 || process.argv.length > 5) {
      throw new Error("Usage: Build-PropEarlyCrankingPrototype.cjs <exterior.xml> <new-output.xml> [asset-directory]");
    }
    const exterior = fs.readFileSync(input, "utf8");
    const result = assetDirectory ? buildIsolated(exterior, assetDirectory) : build(exterior);
    fs.writeFileSync(output, result, { flag: "wx" });
    console.log(`Staged early twin propeller prototype: ${output}`);
  } catch (error) {
    console.error(`Build-PropEarlyCrankingPrototype: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { build, buildIsolated, originalFor, replacementFor };
