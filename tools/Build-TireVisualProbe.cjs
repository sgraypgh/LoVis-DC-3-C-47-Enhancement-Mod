"use strict";

const fs = require("node:fs");
const path = require("node:path");

const previewGuard = "(A:SIM ON GROUND, bool) (A:GROUND VELOCITY, knots) 0.5 &lt; and " +
  "(A:GENERAL ENG RPM:1, rpm) 1 &lt; and (A:GENERAL ENG RPM:2, rpm) 1 &lt; and " +
  "(L:Lovis_Tire_Left_Flat_Active, number) 1 == and";
const presence = "(L:Lovis_Tire_Probe_Seen, seconds) 0 &gt; " +
  "(E:ABSOLUTE TIME, seconds) (L:Lovis_Tire_Probe_Seen, seconds) - 0 &gt;= and " +
  "(E:ABSOLUTE TIME, seconds) (L:Lovis_Tire_Probe_Seen, seconds) - 0.5 &lt; and";

function build(modelConfig, exteriorXml) {
  const normalPattern = /normal=(?:\.\.\\\.\.\\douglas-dc3\\model\.PaxCargo\\dc3_PaxCargo\.xml|\.\.\\model\.LovisPropPaxCargo\\LovisPropExterior\.xml)/i;
  const usesPropExterior = /normal=\.\.\\model\.LovisPropPaxCargo\\LovisPropExterior\.xml/i.test(modelConfig);
  if (!normalPattern.test(modelConfig) ||
      !/interior=\.\.\\\.\.\\lovis-dc3\\model\.PaxCargo\\dc3_PaxCargo_interior\.xml/i.test(modelConfig)) {
    throw new Error("The probe requires a supported Classic PaxCargo model configuration.");
  }
  if (/LovisTireProbe|model\.2\]/i.test(modelConfig)) {
    throw new Error("Unexpected existing attachment; refusing to overwrite it.");
  }
  if (typeof exteriorXml !== "string" || /ModelAttachments|AttachModel|MergeModel/i.test(exteriorXml)) {
    throw new Error("The probe requires the unmodified exterior XML without existing model attachments.");
  }
  if ((exteriorXml.match(/<\/Behaviors>/g) || []).length !== 1) {
    throw new Error("The probe requires exactly one native Behaviors block.");
  }
  if (usesPropExterior) exteriorXml = require("./Build-PropEarlyCrankingPrototype.cjs").build(exteriorXml);
  let lodCount = 0;
  let attachmentCount = 0;
  const exterior = exteriorXml.replace(
    /<LOD\s+minSize="([\d.]+)"\s+ModelFile="(dc3_PaxCargo_LOD0[0-6]\.gltf)"\s*\/>/g,
    (_, minSize, modelFile) => {
      lodCount++;
      const prefix = `minSize="${minSize}" ModelFile="..\\..\\douglas-dc3\\model.PaxCargo\\${modelFile}"`;
      if (Number(minSize) < 5) return `<LOD ${prefix}/>`;
      attachmentCount++;
      return `<LOD ${prefix}><AttachModel id="LovisTireProbe"/></LOD>`;
    },
  );
  if (lodCount !== 7 || attachmentCount !== 5 || !/<\/ModelInfo>\s*$/.test(exterior)) {
    throw new Error("Unexpected exterior LOD definition; refusing to alter native model references.");
  }
  const exteriorProbeXml = exterior.replace("</Behaviors>", `  <Component ID="Lovis_Tire_Probe_Native_Visibility" Node="lefttyre005">
      <UseTemplate Name="ASOBO_GT_Visibility_Code">
        <VISIBILITY_CODE>${previewGuard} ${presence} and !</VISIBILITY_CODE>
      </UseTemplate>
    </Component>
  </Behaviors>`).replace(/<\/ModelInfo>\s*$/, `  <ModelAttachments>
    <ModelAttachment id="LovisTireProbe">
      <AttachToNode>LeftStillWheel</AttachToNode>
      <Model>LovisTireProbe.xml</Model>
    </ModelAttachment>
  </ModelAttachments>
</ModelInfo>
`);

  const segments = 192;
  // The inspected native hub radius is ~0.267 m; overlap its lip rather than leave daylight.
  const beadRadius = 0.255;
  const outerRadius = 45.05 * 0.0254 / 2;
  const halfWidth = 17.40 * 0.0254 / 2;
  const contactRadius = outerRadius;
  const contactHalfLength = 0.34;
  const contactAngle = Math.acos(contactHalfLength / outerRadius);
  // Rounded outer carcass and a rim-seating bore spanning both sidewalls, not a torus throat.
  const profileCurves = [
    [[0, outerRadius], [0.15, outerRadius], [halfWidth, 0.54], [halfWidth, 0.43]],
    [[halfWidth, 0.43], [halfWidth, 0.34], [halfWidth, beadRadius], [0.212, beadRadius]],
    [[0.212, beadRadius], [0.18, beadRadius], [0.08, beadRadius], [0, beadRadius]],
    [[0, beadRadius], [-0.08, beadRadius], [-0.18, beadRadius], [-0.212, beadRadius]],
    [[-0.212, beadRadius], [-halfWidth, beadRadius], [-halfWidth, 0.34], [-halfWidth, 0.43]],
    [[-halfWidth, 0.43], [-halfWidth, 0.54], [-0.15, outerRadius], [0, outerRadius]],
  ];
  const profile = profileCurves.flatMap((curve, index) => {
    const samples = index === 0 || index === 5 ? 48 : 12;
    return Array.from({ length: samples }, (_, step) => {
      const t = step / samples;
      const s = 1 - t;
      const point = [0, 1].map(axis => s ** 3 * curve[0][axis] + 3 * s * s * t * curve[1][axis] +
        3 * s * t * t * curve[2][axis] + t ** 3 * curve[3][axis]);
      if (index === 0 || index === 5) {
        for (const center of [-0.10, -0.045, 0.045, 0.10]) {
          const distance = Math.abs(point[0] - center) / 0.012;
          if (distance < 1) point[1] -= 0.0085 * (1 - distance * distance) ** 2;
        }
      }
      return point;
    });
  });
  const sections = profile.length;
  const vertices = [];
  const triangles = [];
  // Original rounded carcass; retain the bead at the hub while flattening the outer tire.
  for (let segment = 0; segment < segments; segment++) {
    const angle = segment * 2 * Math.PI / segments;
    for (let section = 0; section < sections; section++) {
      const [axial, radius] = profile[section];
      const radialFraction = (radius - beadRadius) / (outerRadius - beadRadius);
      const weight = radialFraction * radialFraction * (3 - 2 * radialFraction);
      const height = radius * Math.cos(angle);
      let outerHeight = outerRadius * Math.cos(angle);
      let outerLongitudinal = outerRadius * Math.sin(angle);
      if (outerHeight < 0) {
        const lowerAngle = Math.asin(Math.min(1, -Math.cos(angle)));
        if (lowerAngle >= contactAngle) {
          outerHeight = -contactRadius;
        } else {
          const t = lowerAngle / contactAngle;
          const s = 1 - t;
          // Cubic shoulder: vertical tangent at the side, horizontal at the contact patch.
          outerHeight = -3 * s * s * t * 0.30 - 3 * s * t * t * contactRadius - t ** 3 * contactRadius;
          outerLongitudinal = Math.sign(Math.sin(angle)) *
            (s ** 3 * outerRadius + 3 * s * s * t * outerRadius +
              3 * s * t * t * (contactHalfLength + 0.24) + t ** 3 * contactHalfLength);
        }
      }
      vertices.push([axial,
        height + weight * (outerHeight - outerRadius * Math.cos(angle)),
        radius * Math.sin(angle) + weight * (outerLongitudinal - outerRadius * Math.sin(angle))]);
    }
  }
  for (let segment = 0; segment < segments; segment++) {
    for (let section = 0; section < sections; section++) {
      const nextSection = (section + 1) % sections;
      const a = segment * sections + section;
      const b = ((segment + 1) % segments) * sections + section;
      const c = ((segment + 1) % segments) * sections + nextSection;
      const d = segment * sections + nextSection;
      triangles.push(a, b, c, a, c, d);
    }
  }
  const normals = vertices.map(() => [0, 0, 0]);
  for (let index = 0; index < triangles.length; index += 3) {
    const [a, b, c] = triangles.slice(index, index + 3);
    const ab = vertices[b].map((value, axis) => value - vertices[a][axis]);
    const ac = vertices[c].map((value, axis) => value - vertices[a][axis]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0]];
    for (const vertex of [a, b, c]) {
      normal.forEach((value, axis) => { normals[vertex][axis] += value; });
    }
  }

  // Use the VTX v2 layout already used by the repository's standalone equipment.
  const vertexBytes = Buffer.alloc(vertices.length * 36);
  vertices.forEach((position, index) => {
    const offset = index * 36;
    position.forEach((value, axis) => vertexBytes.writeFloatLE(value, offset + axis * 4));
    const length = Math.hypot(...normals[index]);
    if (length < 1e-10) throw new Error(`Degenerate probe vertex: ${index}`);
    const normal = normals[index].map(value => value / length);
    const reference = Math.abs(normal[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const tangent = [reference[1] * normal[2] - reference[2] * normal[1],
      reference[2] * normal[0] - reference[0] * normal[2],
      reference[0] * normal[1] - reference[1] * normal[0]];
    const tangentLength = Math.hypot(...tangent);
    tangent.forEach((value, axis) => vertexBytes.writeInt8(Math.round(value / tangentLength * 127), offset + 12 + axis));
    vertexBytes.writeInt8(-127, offset + 15);
    normal.forEach((value, axis) => vertexBytes.writeInt8(Math.round(value * 127), offset + 16 + axis));
    vertexBytes.writeInt8(127, offset + 19);
    for (let axis = 0; axis < 4; axis++) vertexBytes.writeUInt16LE(0x3c00, offset + 28 + axis * 2);
  });
  const indexBytes = Buffer.alloc(triangles.length * 2);
  triangles.forEach((value, index) => indexBytes.writeUInt16LE(value, index * 2));
  const binary = Buffer.concat([vertexBytes, indexBytes]);
  const min = [0, 1, 2].map(axis => Math.min(...vertices.map(vertex => vertex[axis])));
  const max = [0, 1, 2].map(axis => Math.max(...vertices.map(vertex => vertex[axis])));
  const attributes = {};
  const accessors = [];
  for (const [name, byteOffset, type, componentType] of [
    ["POSITION", 0, "VEC3", 5126], ["TANGENT", 12, "VEC4", 5120],
    ["NORMAL", 16, "VEC4", 5120], ["TEXCOORD_0", 20, "VEC2", 5122],
    ["TEXCOORD_1", 24, "VEC2", 5122], ["COLOR_0", 28, "VEC4", 5123],
  ]) {
    attributes[name] = accessors.length;
    accessors.push({ bufferView: 0, byteOffset, type, componentType, count: vertices.length,
      ...(name === "POSITION" ? { min, max } : {}) });
  }
  const indices = accessors.length;
  accessors.push({ bufferView: 1, componentType: 5123, type: "SCALAR", count: triangles.length });
  const translation = [0.189384937, 0.00110578537, -0.00122821331];
  const rotation = [-0.2588190451, 0, 0, 0.9659258263];
  const cos = Math.sqrt(3) / 2;
  const sin = -0.5;
  const transformed = vertices.map(([x, y, z]) =>
    [x + translation[0], cos * y - sin * z + translation[1], sin * y + cos * z + translation[2]]);
  const boundsMin = [0, 1, 2].map(axis => Math.min(...transformed.map(vertex => vertex[axis])));
  const boundsMax = [0, 1, 2].map(axis => Math.max(...transformed.map(vertex => vertex[axis])));
  const gltf = {
    asset: { version: "2.0", generator: "LoVis isolated original tire probe",
      extensions: { ASOBO_asset_optimized: { MajorVersion: 4, MinorVersion: 4,
        BoundingBoxMin: boundsMin.join(" "), BoundingBoxMax: boundsMax.join(" ") } } },
    extensionsUsed: ["ASOBO_asset_optimized"],
    scene: 0, scenes: [{ nodes: [0] }],
    // Native tire-node translation relative to LeftStillWheel; no aircraft geometry is copied.
    // Counter-rotation aligns the contact patch in the visually checked parked pose;
    // LeftStillWheel is animated, so other poses require separate validation.
    nodes: [{ name: "Lovis_Tire_Probe", mesh: 0, translation, rotation }],
    meshes: [{ name: "Lovis_Tire_Probe", primitives: [
      { attributes, indices, material: 0, mode: 4,
        extras: { ASOBO_primitive: { PrimitiveCount: triangles.length / 3, VertexType: "VTX", VertexVersion: 2 } } },
    ] }],
    materials: [{ name: "Probe_Rubber", doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.055, 0.055, 0.055, 1], metallicFactor: 0, roughnessFactor: 0.65 } }],
    buffers: [{ uri: "LovisTireProbe.bin", byteLength: binary.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: vertexBytes.length, byteStride: 36, target: 34962 },
      { buffer: 0, byteOffset: vertexBytes.length, byteLength: indexBytes.length, target: 34963 },
    ],
    accessors,
  };
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<ModelInfo guid="{ed44f023-031a-4892-bc1e-0c28ca70d78c}" version="1.1">
  <LODS><LOD minSize="0" ModelFile="LovisTireProbe.gltf"/></LODS>
  <Behaviors>
    <Include ModelBehaviorFile="Asobo\\Generic.xml"/>
    <Component ID="Lovis_Tire_Probe_Visibility" Node="Lovis_Tire_Probe">
      <UseTemplate Name="ASOBO_GT_Visibility_Code">
        <VISIBILITY_CODE>${previewGuard}</VISIBILITY_CODE>
      </UseTemplate>
    </Component>
    <Component ID="Lovis_Tire_Probe_Presence">
      <Update Frequency="10">${previewGuard} if{ (E:ABSOLUTE TIME, seconds) } els{ 0 } (&gt;L:Lovis_Tire_Probe_Seen, seconds)</Update>
    </Component>
  </Behaviors>
</ModelInfo>
`;
  const config = modelConfig.replace(
    normalPattern,
    "normal=LovisTireProbeExterior.xml",
  );
  return { gltf, binary, xml, config, exteriorXml: exteriorProbeXml };
}

if (require.main === module) {
  try {
    const [source, exteriorSource, destination] = process.argv.slice(2);
    if (!source || !exteriorSource || !destination) {
      throw new Error("Usage: Build-TireVisualProbe.cjs <model.cfg> <exterior.xml> <new-stage-directory>");
    }
    if (fs.existsSync(destination)) throw new Error("Probe stage already exists; refusing to overwrite it.");
    const result = build(fs.readFileSync(source, "utf8"), fs.readFileSync(exteriorSource, "utf8"));
    fs.mkdirSync(destination, { recursive: true });
    fs.writeFileSync(path.join(destination, "LovisTireProbe.gltf"), JSON.stringify(result.gltf, null, 2) + "\n");
    fs.writeFileSync(path.join(destination, "LovisTireProbe.bin"), result.binary);
    fs.writeFileSync(path.join(destination, "LovisTireProbe.xml"), result.xml);
    fs.writeFileSync(path.join(destination, "LovisTireProbeExterior.xml"), result.exteriorXml);
    fs.writeFileSync(path.join(destination, "model.cfg"), result.config);
    console.log(`Staged isolated parked left-wheel probe: ${destination}`);
  } catch (error) {
    console.error(`Build-TireVisualProbe: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { build };
