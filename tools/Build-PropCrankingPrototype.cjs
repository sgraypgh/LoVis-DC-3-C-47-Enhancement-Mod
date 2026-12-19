"use strict";

const fs = require("node:fs");

const original = `    <UseTemplate Name="ASOBO_ENGINE_Propeller_Template">
        <ID>1</ID>
        <ANIM_NODE_ID>Prop1</ANIM_NODE_ID>
        <ANIM_NAME>prop_anim</ANIM_NAME>
        <STILL_NODE_ID>prop1_still</STILL_NODE_ID>
        <SLOW_NODE_ID>prop1_slow</SLOW_NODE_ID>
        <PROP_BLURRED_NODE_ID>prop1_blurred</PROP_BLURRED_NODE_ID>
        <PROP_SIDE_BLURRED_NODE_ID>PROP_SIDE_BLUR</PROP_SIDE_BLURRED_NODE_ID>
    </UseTemplate>`;

const replacement = `    <Component ID="Lovis_PropVis_1">
        <UseTemplate Name="ASOBO_GT_Anim_Code">
            <ANIM_NAME>prop_anim</ANIM_NAME>
            <ANIM_LENGTH>360</ANIM_LENGTH>
            <ANIM_CODE>
                (A:IS USER SIM, bool) if{
                    (A:PROP ROTATION ANGLE:1, degrees)
                    (A:PROP ROTATION ANGLE:1, degrees) 0.05235987755982989 * sin
                    8 * (L:Lovis_PropVis_1_Weight, number) * + 360 + 360 %
                } els{ (A:PROP ROTATION ANGLE:1, degrees) }
            </ANIM_CODE>
        </UseTemplate>
        <UseTemplate Name="ASOBO_GT_Update">
            <FREQUENCY>60</FREQUENCY>
            <UPDATE_CODE>
                (L:Lovis_PropVis_1_LastTime, seconds) 0 &gt; if{
                    (E:SIMULATION TIME, seconds) (L:Lovis_PropVis_1_LastTime, seconds) -
                    0 max 0.1 min
                } els{ 0 } sp0
                (E:SIMULATION TIME, seconds) (&gt;L:Lovis_PropVis_1_LastTime, seconds)
                (A:IS USER SIM, bool)
                (A:GENERAL ENG STARTER ACTIVE:1, bool) and
                (A:GENERAL ENG COMBUSTION:1, bool) ! and
                (A:PROP RPM:1, rpm) 0 &gt; and if{
                    (L:Lovis_PropVis_1_Weight, number) l0 4 * + 1 min
                } els{
                    (L:Lovis_PropVis_1_Weight, number) l0 4 * - 0 max
                }
                (&gt;L:Lovis_PropVis_1_Weight, number)
            </UPDATE_CODE>
        </UseTemplate>
    </Component>
    <UseTemplate Name="ASOBO_ENGINE_Propeller_Visibility_Base_Template">
        <ID>1</ID><MIN_RPM_FOR_SLOW>143</MIN_RPM_FOR_SLOW><MIN_RPM_FOR_BLUR>287.5</MIN_RPM_FOR_BLUR>
        <STATE>Still</STATE><NODE_ID>prop1_still</NODE_ID><NODE_ID2>ENGINE_Propeller_Still_1_Frost</NODE_ID2>
    </UseTemplate>
    <UseTemplate Name="ASOBO_ENGINE_Propeller_Visibility_Base_Template">
        <ID>1</ID><MIN_RPM_FOR_SLOW>143</MIN_RPM_FOR_SLOW><MIN_RPM_FOR_BLUR>287.5</MIN_RPM_FOR_BLUR>
        <STATE>Slow</STATE><NODE_ID>prop1_slow</NODE_ID><NODE_ID2>ENGINE_Propeller_Slow_1_Frost</NODE_ID2>
    </UseTemplate>
    <UseTemplate Name="ASOBO_ENGINE_Propeller_Visibility_Base_Template">
        <ID>1</ID><MIN_RPM_FOR_SLOW>143</MIN_RPM_FOR_SLOW><MIN_RPM_FOR_BLUR>287.5</MIN_RPM_FOR_BLUR>
        <STATE>Blurred</STATE><NODE_ID>ENGINE_Propeller_Blurred_1_Cone</NODE_ID>
        <NODE_ID2>prop1_blurred</NODE_ID2><NODE_ID3>ENGINE_Propeller_Blurred_1_Cone_Frost</NODE_ID3>
    </UseTemplate>
    <UseTemplate Name="ASOBO_ENGINE_Propeller_Visibility_Base_Template">
        <ID>1</ID><MIN_RPM_FOR_SLOW>143</MIN_RPM_FOR_SLOW><MIN_RPM_FOR_BLUR>287.5</MIN_RPM_FOR_BLUR>
        <STATE>Blurred</STATE><NODE_ID>PROP_SIDE_BLUR</NODE_ID>
    </UseTemplate>`;

function build(exterior) {
  const pattern = original.split("\n").map(line => line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\r?\\n");
  const matches = [...exterior.matchAll(new RegExp(pattern, "g"))];
  if (matches.length !== 1 || exterior.includes('ID="Lovis_PropVis_1"')) {
    throw new Error("Expected exactly one unchanged PaxCargo left propeller binding.");
  }
  const match = matches[0];
  const updated = match[0].includes("\r\n") ? replacement.replace(/\n/g, "\r\n") : replacement;
  return exterior.slice(0, match.index) + updated + exterior.slice(match.index + match[0].length);
}

if (require.main === module) {
  try {
    const [input, output] = process.argv.slice(2);
    if (!input || !output || process.argv.length !== 4) {
      throw new Error("Usage: Build-PropCrankingPrototype.cjs <exterior.xml> <new-output.xml>");
    }
    const result = build(fs.readFileSync(input, "utf8"));
    fs.writeFileSync(output, result, { flag: "wx" });
    console.log(`Staged left propeller prototype: ${output}`);
  } catch (error) {
    console.error(`Build-PropCrankingPrototype: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { build, original, replacement };
