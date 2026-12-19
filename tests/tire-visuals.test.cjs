"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const builder = require("../tools/Build-TireVisuals.cjs");

test("all tire-visual builds fail before accessing or staging package files", () => {
  assert.throws(() => builder.build({}), /disabled for all aircraft/);
  for (const args of [[], ["--transform-only-stdin"], ["--transform-only-families-stdin"]]) {
    const result = spawnSync(process.execPath, [require.resolve("../tools/Build-TireVisuals.cjs"), ...args], {
      input: "{}",
      encoding: "utf8",
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /disabled for all aircraft/);
  }
});

function makeFixture() {
  const positions = [
    [-0.1, -1, 0], [0.1, -1, 0.1], [0, -0.9, 0],
    [-0.1, 0.9, 0], [0.1, 1, 0.1], [0, 0.8, 0],
  ];
  const normals = positions.map(() => [0, 1, 0]);
  const bytes = Buffer.alloc((positions.length + normals.length) * 3 * 4);
  let offset = 0;
  for (const row of [...positions, ...normals]) for (const value of row) {
    bytes.writeFloatLE(value, offset);
    offset += 4;
  }
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ uri: "fixture.bin", byteLength: bytes.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.length * 12 },
      { buffer: 0, byteOffset: positions.length * 12, byteLength: normals.length * 12 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: "VEC3", min: [-0.1, -1, 0], max: [0.1, 1, 0.1] },
      { bufferView: 1, componentType: 5126, count: normals.length, type: "VEC3" },
    ],
    meshes: [
      { name: "rim", primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 2 }] },
      { name: "tire", primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 1 }] },
      { name: "tail-tire", primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 3 }] },
    ],
    images: [{ uri: "textures/tire.png" }],
    textures: [{ source: 0, sampler: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987 }],
    materials: [{ name: "rim" }, { name: "tire" }, { name: "tail-tire" }, { name: "tire-sidewall" }],
    nodes: [
      { name: "LeftGearC_anim", children: [1] },
      { name: "LeftStillWheel", translation: [1, 0, 0], rotation: [0.258819, 0, 0, 0.965926], children: [2] },
      { name: "NEWMAINWHEEL003", mesh: 0, children: [3] },
      { name: "lefttyre005", mesh: 1, translation: [0.2, 0, 0] },
      { name: "RightGearC_anim", children: [5] },
      { name: "RightStillWheel", translation: [-1, 0, 0], rotation: [0.258819, 0, 0, 0.965926], children: [6] },
      { name: "NEWMAINWHEEL004", mesh: 0, children: [7] },
      { name: "righttyre", mesh: 1, translation: [0.2, 0, 0] },
      { name: "CWheel_anim", children: [9] },
      { name: "TailWheel_anim", translation: [0, -0.8, -10], children: [10] },
      { name: "tailwheel", mesh: 2, children: [11] },
      { name: "tailwheelhub", mesh: 0, translation: [0.12, 0, 0] },
    ],
    animations: [
      { name: "GEAR_Left", channels: [{ target: { node: 0, path: "translation" } }] },
      { name: "GEAR_Right", channels: [{ target: { node: 4, path: "translation" } }] },
      { name: "GEAR_Left_Tire", channels: [{ target: { node: 1, path: "rotation" } }] },
      { name: "GEAR_Right_Tire", channels: [{ target: { node: 5, path: "rotation" } }] },
      { name: "GEAR_Center_Tire", channels: [{ target: { node: 9, path: "rotation" } }] },
    ],
  };
  return { gltf, bytes, positions };
}

function readVec3Accessor(gltf, bytes, accessorIndex) {
  const accessor = gltf.accessors[accessorIndex];
  const view = gltf.bufferViews[accessor.bufferView];
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || 12;
  return Array.from({ length: accessor.count }, (_, i) => [
    bytes.readFloatLE(start + i * stride),
    bytes.readFloatLE(start + i * stride + 4),
    bytes.readFloatLE(start + i * stride + 8),
  ]);
}

test("flat copy deforms only tire geometry and keeps the healthy source mesh", () => {
  const { gltf, bytes, positions } = makeFixture();
  const result = builder.cloneFlatMesh(gltf, bytes, 1, "Left");
  const flatPrimitive = gltf.meshes[result.meshIndex].primitives[0];
  const flatPositions = readVec3Accessor(gltf, result.bytes, flatPrimitive.attributes.POSITION);
  const healthyPositions = readVec3Accessor(gltf, result.bytes, 0);

  assert.equal(result.metrics.flattenedVertexCount, 1);
  assert.equal(result.metrics.addedTriangleCount, 2);
  for (let i = 0; i < positions.length; i++) {
    for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(healthyPositions[i][axis] - positions[i][axis]) < 1e-6);
  }
  assert.ok(Math.abs(flatPositions[2][1] + 1) < 1e-6);
  assert.ok(Math.abs(flatPositions[1][1] + 1) < 1e-6);
  assert.ok(Math.abs(flatPositions[5][1] - 0.8) < 1e-6);
  assert.deepEqual(result.metrics.healthyBoundsY, result.metrics.flatBoundsY);
});

test("tire mesh cloning leaves baseline material and texture references byte-stable", () => {
  const { gltf, bytes } = makeFixture();
  const originalMeshCount = gltf.meshes.length;
  const before = builder.materialReferenceHash(gltf, originalMeshCount);

  const result = builder.cloneFlatMesh(gltf, bytes, 1, "Left");

  assert.equal(builder.materialReferenceHash(gltf, originalMeshCount), before);
  assert.equal(gltf.meshes[result.meshIndex].primitives[0].material, 1);
});

test("flat tire nodes bypass wheel spin but remain under gear and caster parents", () => {
  const { gltf, bytes } = makeFixture();
  const metrics = {};
  for (const tire of builder.TIRES) {
    const sourceIndex = gltf.nodes.findIndex(node => node.name === tire.tireNode);
    const clone = builder.cloneFlatMesh(gltf, bytes, gltf.nodes[sourceIndex].mesh, tire.side);
    metrics[tire.side] = { meshIndex: clone.meshIndex };
  }
  const nodes = builder.addFlatTireNodes(gltf, metrics);
  const leftFlat = gltf.nodes[nodes.find(node => node.side === "Left").index];
  const rightFlat = gltf.nodes[nodes.find(node => node.side === "Right").index];
  const tailFlat = gltf.nodes[nodes.find(node => node.side === "Tail").index];

  assert.equal(nodes.find(node => node.side === "Left").parent, "LeftGearC_anim");
  assert.equal(nodes.find(node => node.side === "Right").parent, "RightGearC_anim");
  assert.equal(nodes.find(node => node.side === "Tail").parent, "CWheel_anim");
  assert.equal(nodes.find(node => node.side === "Tail").hubNodeDetached, "tailwheelhub");
  assert.ok(Math.abs(leftFlat.matrix[1]) < 1e-8);
  assert.ok(Math.abs(rightFlat.matrix[1]) < 1e-8);
  assert.deepEqual(gltf.nodes[1].rotation, [0.258819, 0, 0, 0.965926]);
  assert.deepEqual(gltf.nodes[10].children, []);
  assert.ok(gltf.nodes[9].children.includes(11));
  assert.ok(Math.abs(gltf.nodes[11].matrix[12] - 0.12) < 1e-8);
  assert.ok(Math.abs(tailFlat.matrix[13] + 0.8) < 1e-8);
});

test("transform-only flat tire clones preserve native mesh and buffer references", () => {
  const { gltf } = makeFixture();
  const baseline = {
    buffers: JSON.stringify(gltf.buffers),
    bufferViews: JSON.stringify(gltf.bufferViews),
    accessors: JSON.stringify(gltf.accessors),
    meshes: JSON.stringify(gltf.meshes),
    materials: builder.materialReferenceHash(gltf),
  };

  const added = builder.addTransformOnlyFlatTireNodes(gltf);
  const flat = Object.fromEntries(added.map(item => [item.side, gltf.nodes[item.index]]));
  const originalMeshes = { Left: 1, Right: 1, Tail: 2 };

  assert.equal(added.length, 3);
  for (const tire of builder.TIRES) {
    assert.equal(flat[tire.side].mesh, originalMeshes[tire.side]);
    assert.equal(added.find(item => item.side === tire.side).verticalScale, 0.72);
    assert.deepEqual(added.find(item => item.side === tire.side).sourceBoundsY, [-1, 1]);
  }
  assert.equal(added.find(item => item.side === "Left").parent, "LeftGearC_anim");
  assert.equal(added.find(item => item.side === "Right").parent, "RightGearC_anim");
  assert.equal(added.find(item => item.side === "Tail").parent, "CWheel_anim");
  assert.ok(Math.abs(flat.Left.matrix[5] - 0.72) < 1e-8);
  assert.ok(Math.abs(flat.Left.matrix[13] + 0.28) < 1e-8);
  assert.ok(Math.abs(flat.Right.matrix[13] + 0.28) < 1e-8);
  assert.ok(Math.abs(flat.Tail.matrix[13] + 1.08) < 1e-8);
  assert.equal(JSON.stringify(gltf.buffers), baseline.buffers);
  assert.equal(JSON.stringify(gltf.bufferViews), baseline.bufferViews);
  assert.equal(JSON.stringify(gltf.accessors), baseline.accessors);
  assert.equal(JSON.stringify(gltf.meshes), baseline.meshes);
  assert.equal(builder.materialReferenceHash(gltf), baseline.materials);
  assert.deepEqual(gltf.nodes[9].children, [10, 11]);
  assert.deepEqual(gltf.nodes[10].children, []);
  assert.equal(gltf.animations.find(item => item.name === "GEAR_Center_Tire").channels[0].target.node, 9);
});

test("transform-only asset generation adds the gated visibility behavior", () => {
  const { gltf } = makeFixture();
  const xml = "<ModelInfo><Behaviors><Component ID=\"GEARS\"/></Behaviors></ModelInfo>";
  const result = builder.buildTransformOnlyPaxlAssets(xml, gltf);

  assert.equal(result.addedNodes.length, 3);
  assert.equal(result.validation.bufferReferencesUnchanged, true);
  assert.equal(result.validation.meshesUnchanged, true);
  for (const tire of builder.TIRES) {
    const expressions = builder.tireVisibilityExpressions(tire);
    assert.ok(result.xml.includes(`<VISIBILITY_CODE>${expressions.flat}</VISIBILITY_CODE>`));
    assert.ok(result.xml.includes(`<VISIBILITY_CODE>${expressions.healthy}</VISIBILITY_CODE>`));
  }
});

test("transform-only generation accepts the stdin base64-XML request shape", () => {
  const { gltf } = makeFixture();
  const xml = "<ModelInfo><Behaviors><Component ID=\"GEARS\"/></Behaviors></ModelInfo>";
  const result = builder.buildTransformOnlyPaxlRequest({
    xmlBase64: Buffer.from(xml, "utf8").toString("base64"),
    gltf,
  });

  assert.equal(result.addedNodes.length, 3);
  assert.ok(result.xml.includes("Lovis_Flat_Tire_Visuals_Left"));
  assert.equal(result.validation.bufferReferencesUnchanged, true);
  assert.throws(
    () => builder.buildTransformOnlyPaxlRequest({ xml: { ModelInfo: {} }, gltf }),
    /requires xml string or xmlBase64/,
  );
});

test("family generation covers referenced tire LODs and leaves no-tire LODs unchanged", () => {
  const { gltf } = makeFixture();
  const distant = JSON.parse(JSON.stringify(gltf));
  for (const tire of builder.TIRES) {
    const node = distant.nodes.find(item => item.name === tire.tireNode);
    node.name = `distant_${node.name}`;
  }
  const distantBefore = JSON.stringify(distant);
  const xml = "<ModelInfo><LODS><LOD ModelFile=\"close.gltf\"/><LOD ModelFile=\"distant.gltf\"/></LODS><Behaviors></Behaviors></ModelInfo>";
  const result = builder.buildTransformOnlyFamiliesPayload({
    families: [{
      key: "paxl",
      aliases: ["model.LovisPax", "model.LovisPaxRetrofit"],
      modelInfoRelativePath: "SimObjects/Airplanes/model.PAXL/model.xml",
      xmlBase64: Buffer.from(xml, "utf8").toString("base64"),
      lods: [
        { modelFile: "close.gltf", gltfBase64: Buffer.from(JSON.stringify(gltf), "utf8").toString("base64") },
        { modelFile: "distant.gltf", gltfBase64: Buffer.from(JSON.stringify(distant), "utf8").toString("base64") },
      ],
    }],
  });
  const family = result.families[0];

  assert.equal(family.xml.includes("Lovis_Flat_Tire_Visuals_Left"), true);
  assert.equal(family.lods[0].modified, true);
  assert.equal(family.lods[0].addedNodes.length, 3);
  assert.equal(family.lods[0].validation.bufferReferencesUnchanged, true);
  assert.deepEqual(family.lods[0].bufferReferences, [{ uri: "fixture.bin", byteLength: 144 }]);
  assert.equal(family.lods[1].modified, false);
  assert.equal(family.lods[1].tireNodeCount, 0);
  assert.deepEqual(family.lods[1].bufferReferences, [{ uri: "fixture.bin", byteLength: 144 }]);
  assert.equal(JSON.stringify(distant), distantBefore);
  assert.throws(
    () => builder.buildTransformOnlyFamiliesPayload({
      families: [{ key: "bad", lods: [{ modelFile: "corrupt.gltf", gltfBase64: Buffer.from("not-json").toString("base64") }] }],
    }),
    /Invalid exact glTF JSON bad\/corrupt.gltf/,
  );
  assert.throws(
    () => builder.buildTransformOnlyFamiliesRequest({
      families: [{ key: "bad", xmlBase64: Buffer.from(xml, "utf8").toString("base64"), lods: [{ modelFile: "other.gltf", gltf }] }],
    }),
    /do not exactly match its ModelInfo LOD references/,
  );
});

test("simplified main-wheel LOD keeps flat meshes under animated gear struts", () => {
  const { gltf, bytes } = makeFixture();
  gltf.nodes[0].name = "LeftGearB_anim";
  gltf.nodes[0].children = [1];
  gltf.nodes[1].name = "newmidstrut003";
  gltf.nodes[1].children = [3];
  gltf.nodes[2].children = [];
  gltf.nodes[4].name = "RightGearB_anim";
  gltf.nodes[4].children = [5];
  gltf.nodes[5].name = "newmidstrut004";
  gltf.nodes[5].children = [7];
  gltf.nodes[6].children = [];
  gltf.animations.find(animation => animation.name === "GEAR_Left_Tire").channels[0].target.node = 2;
  gltf.animations.find(animation => animation.name === "GEAR_Right_Tire").channels[0].target.node = 6;
  const metrics = {};
  for (const tire of builder.TIRES) {
    const sourceIndex = gltf.nodes.findIndex(node => node.name === tire.tireNode);
    const clone = builder.cloneFlatMesh(gltf, bytes, gltf.nodes[sourceIndex].mesh, tire.side);
    metrics[tire.side] = { meshIndex: clone.meshIndex };
  }
  const nodes = builder.addFlatTireNodes(gltf, metrics);

  assert.equal(nodes.find(node => node.side === "Left").parent, "LeftGearB_anim");
  assert.equal(nodes.find(node => node.side === "Right").parent, "RightGearB_anim");
});

test("tire visuals gate on owner and fault settings with exactly inverse healthy visibility", () => {
  const xml = "<ModelInfo><Behaviors><Component ID=\"GEARS\"/></Behaviors></ModelInfo>";
  const result = builder.appendVisibilityBehaviors(xml);

  for (const tire of builder.TIRES) {
    const expressions = builder.tireVisibilityExpressions(tire);
    assert.match(result, new RegExp(`Node="${tire.tireNode}"`));
    assert.match(result, new RegExp(`Node="${tire.flatNode}"`));
    assert.ok(result.includes(`<VISIBILITY_CODE>${expressions.healthy}</VISIBILITY_CODE>`));
    assert.ok(result.includes(`<VISIBILITY_CODE>${expressions.flat}</VISIBILITY_CODE>`));
    assert.equal(expressions.healthy, `${expressions.flat} !`);
    for (const requirement of [
      "(L:Lovis_Persistence_Ready, number) 2 ==",
      "(L:Lovis_FaultEffects_Tires_Enabled, number) 1 ==",
      "(L:Lovis_FailureEffects_Disabled, bool) 0 ==",
      "(L:Lovis_FailureEffects_Freeze, bool) 0 ==",
      `(L:Lovis_Tire_${tire.side}_Flat_Active, number) 1 ==`,
    ]) assert.ok(expressions.flat.includes(requirement), requirement);
    assert.doesNotMatch(expressions.flat, /MOTION SIMULATION|GROUND VELOCITY|SPEED/i);
  }
  assert.throws(() => builder.appendVisibilityBehaviors(result), /already present/);
});

test("builder requires explicit roots and rejects experimental PaxCargo interior input", () => {
  const repoRoot = require("node:path").resolve(__dirname, "..");
  assert.throws(() => builder.parseArgs([]), /Required explicit option missing: --installed-root/);
  const options = builder.parseArgs([
    "--installed-root", "installed",
    "--stage-root", "stage",
    "--deployment-list", "report.json",
    "--streamed-root", "streamed",
  ]);
  assert.equal(options["streamed-root"], "streamed");
  assert.throws(
    () => builder.rejectUnsafeSource(
      repoRoot,
      require("node:path").join(repoRoot, "SimObjects", "Airplanes", "lovis-dc3", "model.PaxCargo"),
    ),
    /PaxCargo interior is forbidden/,
  );
  assert.throws(
    () => builder.assertSafeOutputPaths(repoRoot, "C:\\installed-aircraft", repoRoot, "C:\\deployment.json"),
    /outside both the repository and installed aircraft/,
  );
});

test("normal-model paths are resolved from model.cfg and cannot escape the installed package", () => {
  const root = "C:\\installed-package";
  const config = "C:\\installed-package\\SimObjects\\Airplanes\\lovis-dc3\\model.LovisPax\\model.cfg";
  assert.equal(
    builder.resolveNormalModelPath(root, config, "..\\..\\douglas-dc3-livery-PLmetal\\model.PAXL\\dc3PAXL.xml"),
    "C:\\installed-package\\SimObjects\\Airplanes\\douglas-dc3-livery-PLmetal\\model.PAXL\\dc3PAXL.xml",
  );
  assert.throws(
    () => builder.resolveNormalModelPath(root, config, "..\\..\\..\\..\\..\\outside\\model.xml"),
    /escapes installed package root/,
  );
});

