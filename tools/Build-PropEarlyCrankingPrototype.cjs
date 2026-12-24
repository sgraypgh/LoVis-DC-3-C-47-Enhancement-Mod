"use strict";

const fs = require("node:fs");
const { patchGroundEquipmentVisibility } = require("./Build-GroundEquipmentVisibility.cjs");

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
  return `    <UseTemplate Name="ASOBO_GT_Anim_Code">
        <ANIM_NAME>Custom_prop_${index}</ANIM_NAME>
        <ANIM_CODE>
            (A:IS USER SIM, bool) if{
                0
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
                (L:Lovis_PropEarly_${engine}_FireTail, seconds) l0 - 0 max
                (&gt;L:Lovis_PropEarly_${engine}_FireTail, seconds)
                (A:IS USER SIM, bool)
                (A:GENERAL ENG COMBUSTION:${engine}, bool) and
                (L:Lovis_StartVisual_${engine}_Proxy, bool) and
                (L:Lovis_StartVisual_${engine}_Catch, seconds) 0.1 &lt; and sp1
                l1 if{ 2 (&gt;L:Lovis_PropEarly_${engine}_FireTail, seconds) }
                (A:GENERAL ENG COMBUSTION:${engine}, bool)
                (L:Lovis_PropEarly_${engine}_FireTail, seconds) 0 &gt; and if{
                    (L:Lovis_PropEarly_${engine}_SmokeTime, seconds) l0 + 5 min
                } els{ 0 }
                (&gt;L:Lovis_PropEarly_${engine}_SmokeTime, seconds)
                l1 (A:GENERAL ENG COMBUSTION:${engine}, bool)
                (L:Lovis_PropEarly_${engine}_FireTail, seconds) 0 &gt; and or
                (A:IS USER SIM, bool) and if{
                    (L:Lovis_PropEarly_${engine}_Weight, number) l0 4 * + 1 min
                } els{
                    (L:Lovis_PropEarly_${engine}_Weight, number) l0 4 * - 0 max
                }
                (&gt;L:Lovis_PropEarly_${engine}_Weight, number)
            </UPDATE_CODE>
        </UseTemplate>
    </Component>`;
}

function nativePropellerFor(engine) {
  const second = engine === 2;
  return `    <UseTemplate Name="ASOBO_ENGINE_Propeller_Template">
        <ID>${engine}</ID>
        <ANIM_NODE_ID>Prop${engine}</ANIM_NODE_ID>
        <ANIM_NAME>${second ? "prop2_anim" : "prop_anim"}</ANIM_NAME>
        <STILL_NODE_ID>prop${engine}_still</STILL_NODE_ID>
        <SLOW_NODE_ID>prop${engine}_slow</SLOW_NODE_ID>
        <PROP_BLURRED_NODE_ID>prop${engine}_blurred</PROP_BLURRED_NODE_ID>
        <PROP_SIDE_BLURRED_NODE_ID>${second ? "PROP2_SIDE_BLUR" : "PROP_SIDE_BLUR"}</PROP_SIDE_BLURRED_NODE_ID>
    </UseTemplate>`;
}

function propellerFor(engine) {
  const selection = (engine - 1) * 2;
  const proxy = `L:Lovis_StartVisual_${engine}_Proxy`;
  const angle = `L:Lovis_StartVisual_${engine}_Angle`;
  const rpm = `L:Lovis_StartVisual_${engine}_RPM`;
  const catchTime = `L:Lovis_StartVisual_${engine}_Catch`;
  const slow = `(A:IS USER SIM, bool) (${proxy}, bool) and if{ 100000 } els{ 143 }`;
  const blur = `(A:IS USER SIM, bool) (${proxy}, bool) and if{ 100000 } els{ 287.5 }`;
  const visibility = (state, nodes) =>
    `    <UseTemplate Name="ASOBO_ENGINE_Propeller_Visibility_Base_Template">
        <ID>${engine}</ID><STATE>${state}</STATE>
${nodes.map((node, i) => `        <NODE_ID${i ? i + 1 : ""}>${node}</NODE_ID${i ? i + 1 : ""}>`).join("\n")}
        <MIN_RPM_FOR_SLOW>${slow}</MIN_RPM_FOR_SLOW>
        <MIN_RPM_FOR_BLUR>${blur}</MIN_RPM_FOR_BLUR>
    </UseTemplate>`;
  return `    <Component ID="Prop${engine}">
        <UseTemplate Name="ASOBO_GT_Anim_Code">
            <ANIM_NAME>${engine === 1 ? "prop_anim" : "prop2_anim"}</ANIM_NAME>
            <ANIM_CODE>
                (A:IS USER SIM, bool) (${proxy}, bool) and if{
                    (${angle}, degrees) (${angle}, degrees) 0.05235987755982989 * sin
                    14.4 * (L:Lovis_PropEarly_${engine}_Weight, number) * + 360 + 360 %
                } els{ (A:PROP ROTATION ANGLE:${engine}, degrees) }
            </ANIM_CODE>
            <ANIM_LENGTH>360</ANIM_LENGTH>
        </UseTemplate>
    </Component>
${visibility("Still", [`prop${engine}_still`, `ENGINE_Propeller_Still_${engine}_Frost`])}
${visibility("Slow", [`prop${engine}_slow`, `ENGINE_Propeller_Slow_${engine}_Frost`])}
${visibility("Blurred", [`ENGINE_Propeller_Blurred_${engine}_Cone`, `prop${engine}_blurred`, `ENGINE_Propeller_Blurred_${engine}_Cone_Frost`])}
${visibility("Blurred", [engine === 1 ? "PROP_SIDE_BLUR" : "PROP2_SIDE_BLUR"])}
    <Component ID="Lovis_StartVisual_${engine}">
        <UseTemplate Name="ASOBO_GT_Update">
            <FREQUENCY>60</FREQUENCY>
            <UPDATE_CODE>
                (L:Lovis_StartVisual_${engine}_Last, seconds) 0 &gt; if{
                    (E:SIMULATION TIME, seconds) (L:Lovis_StartVisual_${engine}_Last, seconds) - 0 max 0.1 min
                } els{ 0 } sp0
                (E:SIMULATION TIME, seconds) (&gt;L:Lovis_StartVisual_${engine}_Last, seconds)
                (A:IS USER SIM, bool)
                (L:1:Lovis_Starter_Load_Armed, bool) and
                (L:SWITCH_Starter, number) ${selection} == and
                (L:mesh_Starter, number) ${selection} == and
                (A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts) 15.5 &gt; and
                (A:GENERAL ENG COMBUSTION:${engine}, bool) ! and sp1
                l1 (${proxy}, bool) ! and if{
                    (A:PROP ROTATION ANGLE:${engine}, degrees) 360 + 360 % (&gt;${angle}, degrees)
                    1 (&gt;${proxy}, bool)
                }
                (${proxy}, bool) if{
                    (A:GENERAL ENG COMBUSTION:${engine}, bool) if{
                        (${catchTime}, seconds) l0 + 2 min (&gt;${catchTime}, seconds)
                        32.5 (${catchTime}, seconds) 40 * + (&gt;${rpm}, rpm)
                    } els{
                        0 (&gt;${catchTime}, seconds)
                        l1 if{
                            32.5 -10 (A:GENERAL ENG OIL TEMPERATURE:${engine}, celsius) - 0 max 0.2 * - 22.5 max
                            (&gt;${rpm}, rpm)
                        } els{
                            (${rpm}, rpm) l0 32.5 * - 0 max (&gt;${rpm}, rpm)
                        }
                        l1 ! (A:SIM ON GROUND, bool) ! (A:GROUND VELOCITY, knots) 5 &gt; or and if{
                            0 (&gt;${proxy}, bool)
                        }
                    }
                    (A:GENERAL ENG COMBUSTION:${engine}, bool) (${catchTime}, seconds) 2 &gt;= and if{
                        (A:PROP RPM:${engine}, rpm) 143 &gt;= if{
                            0 (&gt;${proxy}, bool)
                        } els{
                            (A:PROP ROTATION ANGLE:${engine}, degrees)
                            (L:Lovis_StartVisual_${engine}_NativeLast, degrees) - 540 + 360 % 180 - sp2
                            (${angle}, degrees) l2 + 360 + 360 % sp3
                            (A:PROP ROTATION ANGLE:${engine}, degrees) l3 - 540 + 360 % 180 - sp4
                            l0 270 * sp5
                            l3 l4 l5 /-/ max l5 min + 360 + 360 % (&gt;${angle}, degrees)
                            (A:PROP RPM:${engine}, rpm) (&gt;${rpm}, rpm)
                            l4 abs l5 &lt;= l0 0 &gt; and if{ 0 (&gt;${proxy}, bool) }
                        }
                    } els{
                        (${angle}, degrees) (${rpm}, rpm) 6 * l0 * + 360 % (&gt;${angle}, degrees)
                    }
                }
                (A:PROP ROTATION ANGLE:${engine}, degrees) (&gt;L:Lovis_StartVisual_${engine}_NativeLast, degrees)
                (A:IS USER SIM, bool) ! if{ 0 (&gt;${proxy}, bool) }
            </UPDATE_CODE>
        </UseTemplate>
    </Component>`;
}

function addPreFireSmoke(exterior) {
  if (!/<Component ID="start_smoke_[lr]"/.test(exterior)) return exterior;
  for (const [engine, side] of [[1, "l"], [2, "r"]]) {
    const smoke = `(L:Lovis_PropEarly_${engine}_SmokeTime, seconds) 0 &gt; ` +
      `(L:Lovis_PropEarly_${engine}_SmokeTime, seconds) 5 &lt; and ` +
      `(L:Lovis_StartVisual_${engine}_Proxy, bool) and ` +
      `(L:Lovis_StartVisual_${engine}_Angle, degrees) 120 % 50 &lt; and or`;
    for (const [original, count] of [
      [`(L:exhaust_${side}_count,number) 0 &gt; (L:exhaust_${side}_count,number) 15 &lt; and`, 1],
      [`(L:exhaust_${side}_count,number) 0 &gt;`, 3],
    ]) {
      const element = `<FX_CODE>${original}</FX_CODE>`;
      if (exterior.split(element).length !== count + 1) {
        throw new Error(`Expected ${count} startup smoke bindings for engine ${engine}.`);
      }
      exterior = exterior.replaceAll(element, `<FX_CODE>${original} ${smoke} (A:GENERAL ENG COMBUSTION:${engine}, bool) and</FX_CODE>`);
    }
  }
  return exterior;
}

function build(exterior) {
  if (/ID="Lovis_Prop(?:Early|Vis)_[12]"/.test(exterior)) {
    throw new Error("Expected original parent animations without another prop prototype.");
  }
  let result = patchGroundEquipmentVisibility(addPreFireSmoke(exterior));
  const tailLight = "<EMISSIVE_CODE>(L:LIGHTING_NAV_2) 1 == if{ 5000 } els{ 100 }</EMISSIVE_CODE>";
  if (result.split(tailLight).length !== 2) throw new Error("Expected exactly one original tail-light emissive binding.");
  result = result.replace(tailLight,
    "<EMISSIVE_CODE>(A:CIRCUIT ON:'Nav_Light_2'_n, Bool) if{ (A:LIGHT POTENTIOMETER:24, percent over 100) 5000 * } els{ 0 }</EMISSIVE_CODE>");
  for (const engine of [1, 2]) {
    const native = nativePropellerFor(engine);
    const nativePattern = native.split("\n").map(line => line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\r?\\n");
    const nativeMatches = [...result.matchAll(new RegExp(nativePattern, "g"))];
    if (nativeMatches.length !== 1) throw new Error(`Expected exactly one native propeller for engine ${engine}.`);
    const nativeMatch = nativeMatches[0];
    const visual = propellerFor(engine);
    result = result.slice(0, nativeMatch.index) +
      (nativeMatch[0].includes("\r\n") ? visual.replace(/\n/g, "\r\n") : visual) +
      result.slice(nativeMatch.index + nativeMatch[0].length);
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

module.exports = { build, buildIsolated, originalFor, replacementFor, nativePropellerFor, propellerFor, addPreFireSmoke };
