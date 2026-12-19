"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

// No aircraft family has passed simulator acceptance for these overlays.
const FAMILIES = {};
const VISUALS_DISABLED_REASON = "Flat-tire visual staging is disabled for all aircraft pending a validated rendering solution.";

const STREAMED_PACKAGE_CANDIDATES = {
  paxl: "fs24-microsoft-aircraft-dc3-livery-plmetal",
  paxr: "fs24-microsoft-aircraft-dc3-livery-bluestripe",
  cargo: "fs24-microsoft-aircraft-dc3-livery-oledusty",
  paxcargo: "fs24-microsoft-aircraft-dc3",
};

const TIRES = [
  { side: "Left", flatNode: "Lovis_Flat_Left_Tire", tireNode: "lefttyre005", wheelNode: "LeftStillWheel", gearParent: "LeftGearC_anim", animation: "GEAR_Left", contactIndex: 1 },
  { side: "Right", flatNode: "Lovis_Flat_Right_Tire", tireNode: "righttyre", wheelNode: "RightStillWheel", gearParent: "RightGearC_anim", animation: "GEAR_Right", contactIndex: 2 },
  { side: "Tail", flatNode: "Lovis_Flat_Tail_Tire", tireNode: "tailwheel", wheelNode: "TailWheel_anim", gearParent: "CWheel_anim", animation: "GEAR_Center", contactIndex: 0 },
];

const UNSAFE_BAGGAGE = /LovisMilitaryB4Baggage|B4[_ -]?Baggage|military[_ -]?b4/i;

function isWithin(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative));
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function sha256File(file) {
  return sha256(fs.readFileSync(file));
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function materialReferenceSnapshot(gltf, originalMeshCount = gltf.meshes.length) {
  return {
    images: gltf.images || [],
    textures: gltf.textures || [],
    samplers: gltf.samplers || [],
    materials: gltf.materials || [],
    extensionsUsed: gltf.extensionsUsed || [],
    extensionsRequired: gltf.extensionsRequired || [],
    originalPrimitiveMaterials: gltf.meshes.slice(0, originalMeshCount).map(mesh =>
      mesh.primitives.map(primitive => primitive.material === undefined ? null : primitive.material)),
  };
}

function materialReferenceHash(gltf, originalMeshCount = gltf.meshes.length) {
  return sha256(Buffer.from(JSON.stringify(stableValue(materialReferenceSnapshot(gltf, originalMeshCount)))));
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (["--installed-root", "--stage-root", "--deployment-list", "--streamed-root"].includes(arg)) {
      if (options[arg.slice(2)]) throw new Error(`Duplicate option: ${arg}`);
      options[arg.slice(2)] = argv[++i];
      if (!options[arg.slice(2)]) throw new Error(`Missing value for ${arg}`);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  for (const key of ["installed-root", "stage-root", "deployment-list"]) {
    if (!options[key]) throw new Error(`Required explicit option missing: --${key}`);
  }
  return options;
}

function parseModelConfigEntry(text, entryName) {
  let inModels = false;
  const entryPattern = new RegExp(`^${entryName}\\s*=\\s*(.+)$`, "i");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^\[models\]$/i.test(line)) {
      inModels = true;
      continue;
    }
    if (/^\[/.test(line)) inModels = false;
    const match = inModels && entryPattern.exec(line);
    if (match) return match[1].trim().replace(/^["']|["']$/g, "");
  }
  throw new Error(`model.cfg has no [models] ${entryName} entry`);
}

function parseModelConfig(text) {
  return parseModelConfigEntry(text, "normal");
}

function resolveNormalModelPath(installedRoot, configFile, normal) {
  const target = path.resolve(path.dirname(configFile), normal);
  if (!isWithin(installedRoot, target)) {
    throw new Error(`model.cfg normal path escapes installed package root: ${normal}`);
  }
  return target;
}

function inspectInstalledAliases(installedRoot) {
  const airplanes = path.join(installedRoot, "SimObjects", "Airplanes");
  const configRoot = path.join(airplanes, "lovis-dc3");
  if (!fs.existsSync(configRoot)) throw new Error(`No LoVis model configs under ${configRoot}`);
  const references = {};
  const aircraftReferences = {};
  const configFamilies = new Map();
  for (const [family, spec] of Object.entries(FAMILIES)) {
    for (const config of spec.configs) configFamilies.set(config.toLowerCase(), family);
  }
  for (const [family, spec] of Object.entries(FAMILIES)) {
    references[family] = [];
    aircraftReferences[family] = [];
    for (const config of spec.configs) {
      const configFile = path.join(configRoot, config, "model.cfg");
      if (!fs.existsSync(configFile)) throw new Error(`Required model config is missing: ${configFile}`);
      const normal = parseModelConfig(fs.readFileSync(configFile, "utf8"));
      if (path.basename(normal).toLowerCase() !== spec.xml.toLowerCase()) {
        throw new Error(`${config} maps to unexpected normal model ${normal}; expected ${spec.xml}`);
      }
      const target = resolveNormalModelPath(installedRoot, configFile, normal);
      references[family].push({
        config,
        normal,
        modelInfoPath: target,
        modelInfoRelativePath: path.relative(installedRoot, target).replace(/\\/g, "/"),
        modelInfoExists: fs.existsSync(target),
        modelConfigRelativePath: path.relative(installedRoot, configFile).replace(/\\/g, "/"),
        modelConfigSha256: sha256File(configFile),
      });
    }
    const targets = new Set(references[family].map(item => item.modelInfoPath.toLowerCase()));
    if (targets.size !== 1) throw new Error(`Selectable ${family} aliases resolve to different normal models`);
  }
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.isFile() && entry.name.toLowerCase() === "aircraft.cfg") {
        const text = fs.readFileSync(target, "utf8");
        for (const raw of text.split(/\r?\n/)) {
          const line = raw.trim();
          const match = /^model\s*=\s*["']?(.+?)["']?\s*$/i.exec(line);
          if (!match) continue;
          const alias = /(?:^|[\\/])(model\.Lovis[^\\/]+)$/i.exec(match[1]);
          if (!alias) continue;
          const config = alias[1];
          const family = configFamilies.get(config.toLowerCase());
          if (!family) throw new Error(`Selectable aircraft uses an unsupported LoVis model alias ${config} in ${target}`);
          aircraftReferences[family].push({
            config,
            aircraft: path.relative(installedRoot, target).replace(/\\/g, "/"),
          });
        }
      }
    }
  };
  walk(airplanes);
  for (const [family, listed] of Object.entries(aircraftReferences)) {
    if (!listed.length) throw new Error(`No selectable aircraft.cfg references found for ${family}`);
    const referencedConfigs = new Set(listed.map(item => item.config.toLowerCase()));
    for (const config of FAMILIES[family].configs) {
      if (!referencedConfigs.has(config.toLowerCase())) {
        throw new Error(`Selectable aircraft.cfg files do not reference expected model alias ${config}`);
      }
    }
  }
  return Object.fromEntries(Object.keys(FAMILIES).map(family => [family, {
    modelConfigs: references[family],
    aircraftConfigs: aircraftReferences[family],
    modelInfoPath: references[family][0].modelInfoPath,
    modelInfoRelativePath: references[family][0].modelInfoRelativePath,
    modelInfoExists: references[family][0].modelInfoExists,
  }]));
}

function rejectUnsafeSource(sourceRoot, sourceDir) {
  const resolvedRoot = path.resolve(sourceRoot);
  const resolvedDir = path.resolve(sourceDir);
  if (!isWithin(resolvedRoot, resolvedDir)) throw new Error(`Model source escapes --source-root: ${sourceDir}`);
  const normalized = resolvedDir.toLowerCase().replace(/\\/g, "/");
  const repoRoot = path.resolve(__dirname, "..");
  if (isWithin(repoRoot, resolvedDir) &&
      /\/simobjects\/airplanes\/(?:lovis-dc3|douglas-dc3)\/model\.paxcargo(?:mod)?(?:\/|$)/i.test(normalized)) {
    throw new Error(`Repository PaxCargo interior is forbidden as model input: ${sourceDir}`);
  }
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Model source directory does not exist: ${sourceDir}`);
  }
  for (const name of fs.readdirSync(resolvedDir)) {
    if (UNSAFE_BAGGAGE.test(name)) throw new Error(`Unsafe baggage input detected: ${path.join(resolvedDir, name)}`);
  }
}

function assertSafeOutputPaths(repoRoot, installedRoot, stageRoot, deploymentList) {
  const repo = path.resolve(repoRoot);
  const installed = path.resolve(installedRoot);
  const stage = path.resolve(stageRoot);
  const list = path.resolve(deploymentList);
  if (isWithin(repo, stage) || isWithin(installed, stage)) {
    throw new Error("The explicit stage root must be outside both the repository and installed aircraft");
  }
  if (isWithin(repo, list) || isWithin(installed, list)) {
    throw new Error("The deployment list must be outside both the repository and installed aircraft");
  }
  if (fs.existsSync(stage) && fs.readdirSync(stage).length) {
    throw new Error(`Stage root is not fresh (non-empty): ${stage}`);
  }
}

function readGltf(file) {
  const text = fs.readFileSync(file, "utf8");
  if (UNSAFE_BAGGAGE.test(text)) throw new Error(`Unsafe baggage data in model input: ${file}`);
  const gltf = JSON.parse(text);
  if (!gltf.asset || gltf.asset.version !== "2.0") throw new Error(`Expected glTF 2.0: ${file}`);
  if ((gltf.buffers || []).length !== 1 || !gltf.buffers[0].uri) {
    throw new Error(`Expected one external glTF buffer: ${file}`);
  }
  return gltf;
}

function readUri(baseDir, uri) {
  if (/^(data:|https?:)/i.test(uri)) throw new Error(`Non-local model dependency is not stageable: ${uri}`);
  const file = path.resolve(baseDir, decodeURIComponent(uri.replace(/\\/g, path.sep)));
  return file;
}

function getBuffer(gltf, gltfPath) {
  const uri = gltf.buffers[0].uri;
  const file = readUri(path.dirname(gltfPath), uri);
  if (!fs.existsSync(file)) throw new Error(`Missing glTF buffer ${uri} referenced by ${gltfPath}`);
  const bytes = fs.readFileSync(file);
  if (gltf.buffers[0].byteLength > bytes.length) throw new Error(`Buffer shorter than declared byteLength: ${file}`);
  return { bytes, file };
}

function accessorData(gltf, bytes, accessorIndex) {
  const accessor = gltf.accessors[accessorIndex];
  if (!accessor || accessor.sparse) throw new Error(`Unsupported glTF accessor ${accessorIndex}`);
  const view = gltf.bufferViews[accessor.bufferView];
  if (!view || view.buffer !== 0) throw new Error(`Unsupported buffer view for accessor ${accessorIndex}`);
  const component = {
    5120: [1, "readInt8", 127],
    5121: [1, "readUInt8", 255],
    5122: [2, "readInt16LE", 32767],
    5123: [2, "readUInt16LE", 65535],
    5125: [4, "readUInt32LE"],
    5126: [4, "readFloatLE"],
  }[accessor.componentType];
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
  if (!component || !components) throw new Error(`Unsupported accessor type at ${accessorIndex}`);
  const elementSize = component[0] * components;
  const stride = view.byteStride || elementSize;
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const values = [];
  for (let i = 0; i < accessor.count; i++) {
    const row = [];
    for (let j = 0; j < components; j++) {
      let value = bytes[component[1]](start + i * stride + j * component[0]);
      if (accessor.normalized && component[2]) {
        value = accessor.componentType === 5120 || accessor.componentType === 5122
          ? Math.max(value / component[2], -1)
          : value / component[2];
      }
      row.push(value);
    }
    values.push(row);
  }
  return { accessor, values, components };
}

function appendFloatAccessor(gltf, bytes, sourceAccessorIndex, values, min, max) {
  const source = gltf.accessors[sourceAccessorIndex];
  const data = Buffer.alloc(values.length * values[0].length * 4);
  let offset = 0;
  for (const row of values) for (const value of row) {
    data.writeFloatLE(value, offset);
    offset += 4;
  }
  const pad = (4 - (bytes.length % 4)) % 4;
  const byteOffset = bytes.length + pad;
  const padding = pad ? Buffer.alloc(pad) : Buffer.alloc(0);
  const nextBytes = Buffer.concat([bytes, padding, data]);
  const bufferView = gltf.bufferViews.length;
  gltf.bufferViews.push({ buffer: 0, byteOffset, byteLength: data.length });
  const accessor = {
    componentType: 5126,
    count: values.length,
    type: `VEC${values[0].length}`,
    bufferView,
    byteOffset: 0,
  };
  if (source.name) accessor.name = `${source.name}_flat`;
  if (min) accessor.min = min;
  if (max) accessor.max = max;
  const index = gltf.accessors.length;
  gltf.accessors.push(accessor);
  return { bytes: nextBytes, index };
}

function writeAccessor(gltf, bytes, sourceIndex, values, min, max) {
  return appendFloatAccessor(gltf, bytes, sourceIndex, values, min, max);
}

function indexValues(gltf, bytes, accessorIndex) {
  return accessorData(gltf, bytes, accessorIndex).values.map(row => row[0]);
}

function recalculateNormals(positions, indices) {
  const normals = positions.map(() => [0, 0, 0]);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    if (ia === undefined || ib === undefined || ic === undefined) break;
    const a = positions[ia], b = positions[ib], c = positions[ic];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const face = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    for (const vertex of [ia, ib, ic]) {
      normals[vertex][0] += face[0];
      normals[vertex][1] += face[1];
      normals[vertex][2] += face[2];
    }
  }
  return normals.map(normalize3);
}

function normalize3(value) {
  const length = Math.hypot(value[0], value[1], value[2]);
  return length > 1e-12 ? value.map(component => component / length) : [0, 1, 0];
}

function transformTangents(values, flattened, normals) {
  return values.map((tangent, i) => {
    const vector = [tangent[0], flattened[i] ? 0 : tangent[1], tangent[2]];
    const normal = normals[i];
    const dot = vector[0] * normal[0] + vector[1] * normal[1] + vector[2] * normal[2];
    return [...normalize3(vector.map((component, axis) => component - dot * normal[axis])), tangent[3]];
  });
}

function cloneFlatMesh(gltf, bytes, sourceMeshIndex, side) {
  const sourceMesh = gltf.meshes[sourceMeshIndex];
  if (!sourceMesh || !sourceMesh.primitives.length) throw new Error(`Missing tire mesh ${sourceMeshIndex}`);
  const decoded = sourceMesh.primitives.map(primitive => {
    if (primitive.targets && primitive.targets.length) throw new Error("Tire mesh morph targets are unsupported");
    if (primitive.mode !== undefined && primitive.mode !== 4) throw new Error("Tire mesh is not a triangle list");
    const pos = accessorData(gltf, bytes, primitive.attributes.POSITION);
    if (pos.accessor.componentType !== 5126 || pos.components !== 3) throw new Error("Tire positions must be float VEC3");
    return { primitive, positions: pos.values };
  });
  const allY = decoded.flatMap(entry => entry.positions.map(position => position[1]));
  const minY = Math.min(...allY), maxY = Math.max(...allY);
  const radialCenterY = (minY + maxY) / 2;
  const radius = (maxY - minY) / 2;
  if (!(radius > 0) || Math.abs(radialCenterY) > radius * 0.5) {
    throw new Error(`Tire radial span is not centered on local Y (bounds ${minY}, ${maxY})`);
  }
  const remainingRadius = [0.82, 0.7, 0.6, 0.5, 0.4].find(fraction =>
    allY.some(y => y < radialCenterY - radius * fraction && y > minY + 1e-7));
  if (remainingRadius === undefined) {
    throw new Error(`Tire mesh ${sourceMeshIndex} has no vertices that can form a stable flat band`);
  }
  const flatLimit = radialCenterY - radius * remainingRadius;
  let bytesAfter = bytes;
  let changedVertices = 0;
  const primitives = [];
  let addedTriangles = 0;
  for (const entry of decoded) {
    const { primitive, positions: sourcePositions } = entry;
    const positions = sourcePositions.map(position => {
      const flattened = position[1] < flatLimit && position[1] > minY + 1e-7;
      if (flattened) changedVertices++;
      return [position[0], flattened ? minY : position[1], position[2]];
    });
    const indices = primitive.indices === undefined
      ? positions.map((_, index) => index)
      : indexValues(gltf, bytesAfter, primitive.indices);
    if (indices.length % 3 !== 0) throw new Error(`Tire mesh ${sourceMeshIndex} has an incomplete triangle list`);
    addedTriangles += indices.length / 3;
    const normals = recalculateNormals(positions, indices);
    const positionMin = [0, 1, 2].map(axis => Math.min(...positions.map(row => row[axis])));
    const positionMax = [0, 1, 2].map(axis => Math.max(...positions.map(row => row[axis])));
    const cloned = { ...primitive, attributes: { ...primitive.attributes } };
    const newPos = writeAccessor(gltf, bytesAfter, primitive.attributes.POSITION, positions, positionMin, positionMax);
    bytesAfter = newPos.bytes;
    cloned.attributes.POSITION = newPos.index;
    if (primitive.attributes.NORMAL !== undefined) {
      const newNormals = writeAccessor(gltf, bytesAfter, primitive.attributes.NORMAL, normals);
      bytesAfter = newNormals.bytes;
      cloned.attributes.NORMAL = newNormals.index;
    }
    if (primitive.attributes.TANGENT !== undefined) {
      const tangentData = accessorData(gltf, bytes, primitive.attributes.TANGENT).values;
      const flattened = sourcePositions.map(position => position[1] < flatLimit && position[1] > minY + 1e-7);
      const tangents = transformTangents(tangentData, flattened, normals);
      const newTangents = writeAccessor(gltf, bytesAfter, primitive.attributes.TANGENT, tangents);
      bytesAfter = newTangents.bytes;
      cloned.attributes.TANGENT = newTangents.index;
    }
    primitives.push(cloned);
  }
  const mesh = { ...sourceMesh, name: `Lovis_Flat_${side}_${sourceMesh.name || sourceMeshIndex}`, primitives };
  const meshIndex = gltf.meshes.length;
  gltf.meshes.push(mesh);
  return {
    bytes: bytesAfter,
    meshIndex,
    metrics: {
      radiusMeters: radius,
      radialCenterY,
      flatThresholdY: flatLimit,
      flatContactPlaneY: minY,
      flattenedRadiusFraction: 1 - remainingRadius,
      flattenedVertexCount: changedVertices,
      addedTriangleCount: addedTriangles,
      healthyBoundsY: [minY, maxY],
      flatBoundsY: [minY, maxY],
    },
  };
}

function identityMatrix() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function multiplyMatrices(left, right) {
  const out = Array(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 4; k++) out[column * 4 + row] += left[k * 4 + row] * right[column * 4 + k];
    }
  }
  return out;
}

function nodeMatrix(node, removeRotation) {
  if (node.matrix) {
    if (removeRotation) throw new Error(`Cannot detach animated wheel spin from matrix node ${node.name}`);
    return node.matrix.slice();
  }
  const t = node.translation || [0, 0, 0];
  const q = removeRotation ? [0, 0, 0, 1] : (node.rotation || [0, 0, 0, 1]);
  const s = node.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const matrix = [
    (1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + z * w)) * s[0], (2 * (x * z - y * w)) * s[0], 0,
    (2 * (x * y - z * w)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + x * w)) * s[1], 0,
    (2 * (x * z + y * w)) * s[2], (2 * (y * z - x * w)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
  return matrix;
}

function nodeIndex(gltf, name) {
  const index = gltf.nodes.findIndex(node => node.name === name);
  if (index < 0) throw new Error(`Required glTF node not found: ${name}`);
  return index;
}

function parentMap(gltf) {
  const parents = new Map();
  gltf.nodes.forEach((node, index) => (node.children || []).forEach(child => {
    if (parents.has(child)) throw new Error(`glTF node ${child} has more than one parent`);
    parents.set(child, index);
  }));
  return parents;
}

function animationTargetNodes(gltf, animationName) {
  const animation = gltf.animations.find(item => item.name === animationName);
  if (!animation) throw new Error(`Missing expected animation ${animationName}`);
  return new Set(animation.channels.map(channel => channel.target.node));
}

function localMatrixBelowAncestor(gltf, parents, ancestor, descendant, spinNodes) {
  const chain = [];
  let current = descendant;
  while (current !== ancestor && current !== undefined) {
    chain.push(current);
    current = parents.get(current);
  }
  if (current !== ancestor) throw new Error("Wheel node is not below its selected gear/caster parent");
  let matrix = identityMatrix();
  for (const index of chain.reverse()) {
    matrix = multiplyMatrices(matrix, nodeMatrix(gltf.nodes[index], spinNodes.has(index)));
  }
  return matrix;
}

function detachTailHubFromTire(gltf, tireIndex, spinParentIndex) {
  const hubIndex = gltf.nodes.findIndex(node => node.name === "tailwheelhub");
  const tireChildren = gltf.nodes[tireIndex].children || [];
  if (hubIndex < 0) {
    if (tireChildren.length) throw new Error("Tail tire has unclassified child geometry; refusing to hide it with the tire");
    return null;
  }
  if (tireChildren.length !== 1 || tireChildren[0] !== hubIndex) {
    throw new Error("Tail tire has unexpected child geometry; refusing to hide it with the tire");
  }
  const parents = parentMap(gltf);
  if (parents.get(hubIndex) !== tireIndex || parents.get(tireIndex) !== spinParentIndex) {
    throw new Error("Tail hub hierarchy changed; refusing to hide a hub with the tire mesh");
  }
  const hub = gltf.nodes[hubIndex];
  const tire = gltf.nodes[tireIndex];
  const hubMatrix = multiplyMatrices(nodeMatrix(tire, false), nodeMatrix(hub, false));
  tire.children = (tire.children || []).filter(child => child !== hubIndex);
  hub.matrix = hubMatrix;
  delete hub.translation;
  delete hub.rotation;
  delete hub.scale;
  gltf.nodes[spinParentIndex].children = gltf.nodes[spinParentIndex].children || [];
  gltf.nodes[spinParentIndex].children.push(hubIndex);
  return hub.name;
}

function addFlatTireNodes(gltf, tireMetrics) {
  const parents = parentMap(gltf);
  const nodesAdded = [];
  for (const tire of TIRES) {
    let hubNodeDetached = null;
    const sourceIndex = nodeIndex(gltf, tire.tireNode);
    const sourceParent = parents.get(sourceIndex);
    let parentIndex;
    let matrix;
    if (tire.side === "Tail") {
      parentIndex = nodeIndex(gltf, "CWheel_anim");
      const spinNodes = animationTargetNodes(gltf, "GEAR_Center_Tire");
      matrix = localMatrixBelowAncestor(gltf, parents, parentIndex, sourceIndex, spinNodes);
      const spinParent = parents.get(sourceIndex);
      hubNodeDetached = detachTailHubFromTire(gltf, sourceIndex, spinParent);
    } else {
      const gearTargets = animationTargetNodes(gltf, tire.animation);
      const spinTargets = animationTargetNodes(gltf, `GEAR_${tire.side}_Tire`);
      let ancestor = sourceParent;
      while (ancestor !== undefined && !gearTargets.has(ancestor)) ancestor = parents.get(ancestor);
      if (ancestor === undefined) throw new Error(`No animated gear ancestor found for ${tire.side} tire`);
      parentIndex = ancestor;
      matrix = localMatrixBelowAncestor(gltf, parents, parentIndex, sourceIndex, spinTargets);
      const allowedParents = tire.side === "Left" ? ["LeftGearC_anim", "LeftGearB_anim"] : ["RightGearC_anim", "RightGearB_anim"];
      if (!allowedParents.includes(gltf.nodes[parentIndex].name)) {
        throw new Error(`Unexpected non-spinning gear parent for ${tire.side}: ${gltf.nodes[parentIndex].name}`);
      }
    }
    const node = { name: tire.flatNode, mesh: tireMetrics[tire.side].meshIndex, matrix };
    const index = gltf.nodes.length;
    gltf.nodes.push(node);
    gltf.nodes[parentIndex].children = gltf.nodes[parentIndex].children || [];
    gltf.nodes[parentIndex].children.push(index);
    nodesAdded.push({
      side: tire.side,
      index,
      parent: gltf.nodes[parentIndex].name,
      node: tire.flatNode,
      hubNodeDetached,
    });
  }
  return nodesAdded;
}

function tireMeshBoundsY(gltf, meshIndex) {
  const mesh = gltf.meshes[meshIndex];
  if (!mesh || !mesh.primitives.length) throw new Error(`Missing tire mesh ${meshIndex}`);
  const accessors = mesh.primitives.map(primitive => {
    const accessor = gltf.accessors[primitive.attributes.POSITION];
    if (!accessor || !accessor.min || !accessor.max || accessor.min.length < 2 || accessor.max.length < 2) {
      throw new Error(`Tire mesh ${meshIndex} has no POSITION Y bounds`);
    }
    return accessor;
  });
  return {
    minY: Math.min(...accessors.map(accessor => accessor.min[1])),
    maxY: Math.max(...accessors.map(accessor => accessor.max[1])),
  };
}

function addTransformOnlyFlatTireNodes(gltf, scaleY = 0.72) {
  if (!(scaleY > 0 && scaleY < 1)) throw new Error(`Invalid flat-tire vertical scale ${scaleY}`);
  const parents = parentMap(gltf);
  const nodesAdded = [];
  for (const tire of TIRES) {
    const sourceIndex = nodeIndex(gltf, tire.tireNode);
    const sourceNode = gltf.nodes[sourceIndex];
    if (sourceNode.mesh === undefined) throw new Error(`Tire node ${tire.tireNode} has no mesh`);

    let parentIndex;
    let matrix;
    let hubNodeDetached = null;
    if (tire.side === "Tail") {
      parentIndex = nodeIndex(gltf, "CWheel_anim");
      const spinNodes = animationTargetNodes(gltf, "GEAR_Center_Tire");
      matrix = localMatrixBelowAncestor(gltf, parents, parentIndex, sourceIndex, spinNodes);
      hubNodeDetached = detachTailHubFromTire(gltf, sourceIndex, parents.get(sourceIndex));
    } else {
      const gearTargets = animationTargetNodes(gltf, tire.animation);
      const spinTargets = animationTargetNodes(gltf, `GEAR_${tire.side}_Tire`);
      let ancestor = parents.get(sourceIndex);
      while (ancestor !== undefined && !gearTargets.has(ancestor)) ancestor = parents.get(ancestor);
      if (ancestor === undefined) throw new Error(`No animated gear ancestor found for ${tire.side} tire`);
      parentIndex = ancestor;
      const allowedParents = tire.side === "Left" ? ["LeftGearC_anim", "LeftGearB_anim"] : ["RightGearC_anim", "RightGearB_anim"];
      if (!allowedParents.includes(gltf.nodes[parentIndex].name)) {
        throw new Error(`Unexpected non-spinning gear parent for ${tire.side}: ${gltf.nodes[parentIndex].name}`);
      }
      matrix = localMatrixBelowAncestor(gltf, parents, parentIndex, sourceIndex, spinTargets);
    }

    const bounds = tireMeshBoundsY(gltf, sourceNode.mesh);
    if (!(bounds.maxY > bounds.minY)) throw new Error(`Tire mesh ${sourceNode.mesh} has invalid Y bounds`);
    const deflation = identityMatrix();
    deflation[5] = scaleY;
    deflation[13] = bounds.minY * (1 - scaleY);
    const flatNode = { ...sourceNode, name: tire.flatNode, matrix: multiplyMatrices(matrix, deflation) };
    delete flatNode.translation;
    delete flatNode.rotation;
    delete flatNode.scale;
    delete flatNode.children;

    const index = gltf.nodes.length;
    gltf.nodes.push(flatNode);
    gltf.nodes[parentIndex].children = gltf.nodes[parentIndex].children || [];
    gltf.nodes[parentIndex].children.push(index);
    nodesAdded.push({
      side: tire.side,
      index,
      parent: gltf.nodes[parentIndex].name,
      node: tire.flatNode,
      sourceMeshIndex: sourceNode.mesh,
      verticalScale: scaleY,
      sourceBoundsY: [bounds.minY, bounds.maxY],
      contactPlaneY: bounds.minY,
      hubNodeDetached,
    });
  }
  return nodesAdded;
}

function tireVisibilityExpressions(tire) {
  const active = [
    "(L:Lovis_Persistence_Ready, number) 2 ==",
    "(L:Lovis_FaultEffects_Tires_Enabled, number) 1 ==",
    "and",
    "(L:Lovis_FailureEffects_Disabled, bool) 0 ==",
    "and",
    "(L:Lovis_FailureEffects_Freeze, bool) 0 ==",
    "and",
    `(L:Lovis_Tire_${tire.side}_Flat_Active, number) 1 ==`,
    "and",
  ].join(" ");
  return { flat: active, healthy: `${active} !` };
}

function appendVisibilityBehaviors(xmlText) {
  if (xmlText.includes("Lovis_Flat_Tire_Visuals")) throw new Error("Tire visibility behaviors are already present");
  if (!/<Behaviors\b/i.test(xmlText) || !/<\/Behaviors\s*>/i.test(xmlText)) {
    throw new Error("ModelInfo XML has no Behaviors block");
  }
  const components = [];
  for (const tire of TIRES) {
    const expressions = tireVisibilityExpressions(tire);
    components.push(
      `        <Component ID="Lovis_Flat_Tire_Visuals_${tire.side}" Node="${tire.tireNode}">\n` +
      `            <UseTemplate Name="ASOBO_GT_Visibility_Code">\n` +
      `                <VISIBILITY_CODE>${expressions.healthy}</VISIBILITY_CODE>\n` +
      `            </UseTemplate>\n` +
      `        </Component>\n` +
      `        <Component ID="Lovis_Flat_Tire_Visuals_${tire.side}_Flat" Node="${tire.flatNode}">\n` +
      `            <UseTemplate Name="ASOBO_GT_Visibility_Code">\n` +
      `                <VISIBILITY_CODE>${expressions.flat}</VISIBILITY_CODE>\n` +
      `            </UseTemplate>\n` +
      `        </Component>`
    );
  }
  return xmlText.replace(/<\/Behaviors\s*>/i, `${components.join("\n")}\n    </Behaviors>`);
}

function buildTransformOnlyPaxlAssets(xmlText, gltf) {
  if (typeof xmlText !== "string") throw new TypeError("Transform-only XML input must be a string");
  if (!gltf || typeof gltf !== "object") throw new TypeError("Transform-only glTF input must be an object");
  const retained = {
    buffers: JSON.stringify(gltf.buffers),
    bufferViews: JSON.stringify(gltf.bufferViews),
    accessors: JSON.stringify(gltf.accessors),
    meshes: JSON.stringify(gltf.meshes),
    materialReferences: materialReferenceHash(gltf),
  };
  const addedNodes = addTransformOnlyFlatTireNodes(gltf);
  const modifiedXml = appendVisibilityBehaviors(xmlText);
  if (JSON.stringify(gltf.buffers) !== retained.buffers ||
      JSON.stringify(gltf.bufferViews) !== retained.bufferViews ||
      JSON.stringify(gltf.accessors) !== retained.accessors ||
      JSON.stringify(gltf.meshes) !== retained.meshes ||
      materialReferenceHash(gltf) !== retained.materialReferences) {
    throw new Error("Transform-only tire generation changed native buffers, accessors, meshes, or material references");
  }
  return {
    xml: modifiedXml,
    gltf,
    addedNodes,
    validation: {
      bufferReferencesUnchanged: true,
      bufferViewsUnchanged: true,
      accessorsUnchanged: true,
      meshesUnchanged: true,
      materialReferencesUnchanged: true,
    },
  };
}

function buildTransformOnlyPaxlRequest(request) {
  if (!request || typeof request !== "object") throw new TypeError("Transform-only request must be an object");
  const xmlText = typeof request.xmlBase64 === "string"
    ? Buffer.from(request.xmlBase64, "base64").toString("utf8")
    : request.xml;
  if (typeof xmlText !== "string") {
    throw new TypeError("Transform-only request requires xml string or xmlBase64");
  }
  return buildTransformOnlyPaxlAssets(xmlText, request.gltf);
}

function buildTransformOnlyFamiliesRequest(request) {
  if (!request || !Array.isArray(request.families)) {
    throw new TypeError("Transform-only family request requires a families array");
  }
  const families = request.families.map(family => {
    if (!family || typeof family.key !== "string" || typeof family.xmlBase64 !== "string" ||
        !Array.isArray(family.lods)) {
      throw new TypeError("Each transform-only family requires key, xmlBase64, and lods");
    }
    const xmlText = Buffer.from(family.xmlBase64, "base64").toString("utf8");
    const modelFiles = parseLodFiles(xmlText);
    if (modelFiles.length !== family.lods.length ||
        modelFiles.some((modelFile, index) => family.lods[index].modelFile !== modelFile)) {
      throw new Error(`Transform-only ${family.key} inputs do not exactly match its ModelInfo LOD references`);
    }
    let modifiedXml = null;
    const lods = family.lods.map(lod => {
      if (!lod.gltf || !lod.gltf.asset || lod.gltf.asset.version !== "2.0") {
        throw new Error(`Transform-only ${family.key}/${lod.modelFile} is not glTF 2.0 JSON`);
      }
      const presentTires = TIRES.filter(tire => lod.gltf.nodes.some(node => node.name === tire.tireNode));
      if (presentTires.length !== TIRES.length) {
        return {
          modelFile: lod.modelFile,
          modified: false,
          tireNodeCount: presentTires.length,
          missingTireNodes: TIRES.filter(tire => !lod.gltf.nodes.some(node => node.name === tire.tireNode)).map(tire => tire.tireNode),
          bufferReferences: (lod.gltf.buffers || []).map(buffer => ({ uri: buffer.uri, byteLength: buffer.byteLength })),
          limitation: "No complete set of independently addressable tire nodes; LOD left unchanged.",
        };
      }
      const transformed = buildTransformOnlyPaxlAssets(xmlText, lod.gltf);
      if (modifiedXml !== null && modifiedXml !== transformed.xml) {
        throw new Error(`Transform-only ${family.key} generated inconsistent ModelInfo XML`);
      }
      modifiedXml = transformed.xml;
      return {
        modelFile: lod.modelFile,
        modified: true,
        gltf: transformed.gltf,
        addedNodes: transformed.addedNodes,
        validation: transformed.validation,
        bufferReferences: (transformed.gltf.buffers || []).map(buffer => ({ uri: buffer.uri, byteLength: buffer.byteLength })),
      };
    });
    return {
      key: family.key,
      aliases: family.aliases || [],
      modelInfoRelativePath: family.modelInfoRelativePath,
      xml: modifiedXml,
      lods,
    };
  });
  return { families };
}

function buildTransformOnlyFamiliesPayload(request) {
  if (!request || !Array.isArray(request.families)) {
    throw new TypeError("Transform-only family payload requires a families array");
  }
  const families = request.families.map(family => ({
    ...family,
    lods: (family.lods || []).map(lod => {
      if (lod.gltf && typeof lod.gltf === "object") return lod;
      if (typeof lod.gltfBase64 !== "string") {
        throw new TypeError(`Transform-only ${family.key}/${lod.modelFile} requires gltfBase64`);
      }
      try {
        return { ...lod, gltf: JSON.parse(Buffer.from(lod.gltfBase64, "base64").toString("utf8")) };
      } catch (error) {
        throw new Error(`Invalid exact glTF JSON ${family.key}/${lod.modelFile}: ${error.message}`);
      }
    }),
  }));
  return buildTransformOnlyFamiliesRequest({ families });
}

function parseLodFiles(xmlText) {
  const files = [];
  const regex = /<LOD\b[^>]*\bModelFile\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = regex.exec(xmlText))) files.push(match[1]);
  if (!files.length) throw new Error("ModelInfo XML contains no LOD ModelFile entries");
  return files;
}

function relativePath(root, file) {
  return path.relative(root, file).replace(/\\/g, "/");
}

function inspectInstalledFamily(installedRoot, family, aliases) {
  const modelInfoPath = aliases[family].modelInfoPath;
  const result = {
    modelInfo: {
      relativePath: relativePath(installedRoot, modelInfoPath),
      exists: fs.existsSync(modelInfoPath),
      sha256: fs.existsSync(modelInfoPath) ? sha256File(modelInfoPath) : null,
    },
    lods: [],
    blockers: [],
  };
  if (!result.modelInfo.exists) {
    result.blockers.push(`Exact installed normal model XML is missing: ${result.modelInfo.relativePath}`);
    return result;
  }

  const xmlText = fs.readFileSync(modelInfoPath, "utf8");
  if (UNSAFE_BAGGAGE.test(xmlText)) {
    result.blockers.push(`Unsafe baggage marker in exact installed normal model XML: ${result.modelInfo.relativePath}`);
    return result;
  }
  for (const modelFile of parseLodFiles(xmlText)) {
    const gltfPath = readUri(path.dirname(modelInfoPath), modelFile);
    if (!isWithin(installedRoot, gltfPath)) {
      result.blockers.push(`LOD escapes installed package root: ${modelFile}`);
      result.lods.push({ modelFile, relativePath: null, gltfExists: false, bufferExists: false });
      continue;
    }
    const lod = {
      modelFile,
      relativePath: relativePath(installedRoot, gltfPath),
      gltfExists: fs.existsSync(gltfPath),
      gltfSha256: fs.existsSync(gltfPath) ? sha256File(gltfPath) : null,
      bufferRelativePath: null,
      bufferExists: false,
      bufferSha256: null,
      tireNodeCount: null,
      materialReferenceSha256: null,
    };
    result.lods.push(lod);
    if (!lod.gltfExists) {
      result.blockers.push(`Exact installed LOD glTF is missing: ${lod.relativePath}`);
      continue;
    }
    try {
      const gltf = readGltf(gltfPath);
      const buffer = getBuffer(gltf, gltfPath);
      if (!isWithin(installedRoot, buffer.file)) {
        result.blockers.push(`glTF buffer escapes installed package root: ${buffer.file}`);
      } else {
        lod.bufferRelativePath = relativePath(installedRoot, buffer.file);
        lod.bufferExists = true;
        lod.bufferSha256 = sha256(buffer.bytes);
      }
      lod.tireNodeCount = TIRES.filter(tire => gltf.nodes.some(node => node.name === tire.tireNode)).length;
      lod.materialReferenceSha256 = materialReferenceHash(gltf);
      const isFarthest = /LOD0?6(?:\.|$)/i.test(modelFile);
      if (isFarthest && lod.tireNodeCount === 0) {
        lod.limitation = "No separately addressable tires; distant LOD may remain healthy-looking.";
      } else if (lod.tireNodeCount !== TIRES.length) {
        result.blockers.push(`Expected all three independent tire meshes in close/medium LOD ${lod.relativePath}; found ${lod.tireNodeCount}`);
      }
    } catch (error) {
      result.blockers.push(`Cannot validate ${lod.relativePath}: ${error.message}`);
    }
  }
  return result;
}

function inspectInstalledInteriorModels(installedRoot, aliases) {
  const seen = new Set();
  const output = [];
  for (const [family, details] of Object.entries(aliases)) {
    for (const config of details.modelConfigs) {
      const configFile = path.join(installedRoot, config.modelConfigRelativePath);
      const modelConfig = fs.readFileSync(configFile, "utf8");
      const interiorTarget = resolveNormalModelPath(installedRoot, configFile, parseModelConfigEntry(modelConfig, "interior"));
      if (seen.has(interiorTarget.toLowerCase())) continue;
      seen.add(interiorTarget.toLowerCase());
      const evidence = {
        family,
        alias: config.config,
        role: "interior model from model.cfg; not the normal exterior target",
        modelInfoRelativePath: relativePath(installedRoot, interiorTarget),
        modelInfoExists: fs.existsSync(interiorTarget),
        modelInfoSha256: fs.existsSync(interiorTarget) ? sha256File(interiorTarget) : null,
        lods: [],
      };
      if (!evidence.modelInfoExists) {
        output.push(evidence);
        continue;
      }
      for (const modelFile of parseLodFiles(fs.readFileSync(interiorTarget, "utf8"))) {
        if (!/_LOD00(?:\.|$)/i.test(path.basename(modelFile))) continue;
        const gltfPath = readUri(path.dirname(interiorTarget), modelFile);
        const lod = {
          relativePath: relativePath(installedRoot, gltfPath),
          gltfExists: fs.existsSync(gltfPath),
          gltfSha256: null,
          bufferRelativePath: null,
          bufferExists: false,
          bufferSha256: null,
          tireNodeCount: null,
          baggageMarker: false,
        };
        evidence.lods.push(lod);
        if (!lod.gltfExists || !isWithin(installedRoot, gltfPath)) continue;
        const gltfText = fs.readFileSync(gltfPath, "utf8");
        lod.gltfSha256 = sha256(Buffer.from(gltfText));
        lod.baggageMarker = UNSAFE_BAGGAGE.test(gltfText);
        const gltf = JSON.parse(gltfText);
        lod.tireNodeCount = TIRES.filter(tire => gltf.nodes.some(node => node.name === tire.tireNode)).length;
        const buffer = getBuffer(gltf, gltfPath);
        lod.baggageMarker = lod.baggageMarker || UNSAFE_BAGGAGE.test(buffer.bytes.toString("latin1"));
        if (!isWithin(installedRoot, buffer.file)) continue;
        lod.bufferRelativePath = relativePath(installedRoot, buffer.file);
        lod.bufferExists = true;
        lod.bufferSha256 = sha256(buffer.bytes);
      }
      output.push(evidence);
    }
  }
  return output;
}

function inspectPreheaterBaseline(installedRoot) {
  const modelDir = path.join(installedRoot, "SimObjects", "Airplanes", "lovis-dc3", "model.Preheater");
  return ["LovisPreheater.xml", "LovisPreheater.gltf", "LovisPreheater.bin", "LovisPreheater-20261215.bin"]
    .map(name => {
      const file = path.join(modelDir, name);
      return {
        relativePath: relativePath(installedRoot, file),
        exists: fs.existsSync(file),
        sha256: fs.existsSync(file) ? sha256File(file) : null,
      };
    });
}

function inspectStreamedPackageEvidence(streamedRoot) {
  if (!streamedRoot) return {};
  return Object.fromEntries(Object.entries(STREAMED_PACKAGE_CANDIDATES).map(([family, packageName]) => {
    const packageRoot = path.join(streamedRoot, packageName);
    const archivesRoot = path.join(packageRoot, "content", "SimObjects");
    const archives = [];
    if (fs.existsSync(archivesRoot)) {
      const walk = directory => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          const target = path.join(directory, entry.name);
          if (entry.isDirectory()) walk(target);
          else if (entry.isFile() && /\.fsarchive$/i.test(entry.name)) {
            const descriptor = fs.openSync(target, "r");
            const headerBytes = Buffer.alloc(4);
            fs.readSync(descriptor, headerBytes, 0, headerBytes.length, 0);
            fs.closeSync(descriptor);
            archives.push({
              relativePath: relativePath(streamedRoot, target),
              bytes: fs.statSync(target).size,
              header: headerBytes.toString("ascii"),
            });
          }
        }
      };
      walk(archivesRoot);
    }
    return [family, {
      packageName,
      exists: fs.existsSync(packageRoot),
      archives,
      note: archives.length ? "Package has .fsarchive files; their contents were not unpacked or verified against the model.cfg target." : null,
    }];
  }));
}

function modelHubPosition(gltf, bytes, modelName, meshName, animationName, endpointIndex, gearAnimation) {
  const node = nodeIndex(gltf, modelName);
  const parents = parentMap(gltf);
  const meshNode = gltf.nodes[node];
  const primitive = gltf.meshes[meshNode.mesh].primitives[0];
  const accessor = gltf.accessors[primitive.attributes.POSITION];
  const point = [0, 1, 2].map(axis => (accessor.min[axis] + accessor.max[axis]) / 2);
  const animation = gltf.animations.find(item => item.name === gearAnimation);
  if (!animation) throw new Error(`Missing gear deployment animation ${gearAnimation}`);
  const overrides = new Map();
  for (const channel of animation.channels) {
    const sampler = animation.samplers[channel.sampler];
    const times = accessorData(gltf, bytes, sampler.input).values;
    const output = accessorData(gltf, bytes, sampler.output).values;
    let key = endpointIndex === 0 ? 0 : times.length - 1;
    if (sampler.interpolation === "CUBICSPLINE") key = key * 3 + 1;
    const value = output[key];
    if (!overrides.has(channel.target.node)) overrides.set(channel.target.node, {});
    overrides.get(channel.target.node)[channel.target.path] = value;
  }
  const chain = [];
  let current = node;
  while (current !== undefined) {
    chain.push(current);
    current = parents.get(current);
  }
  let world = identityMatrix();
  for (const index of chain.reverse()) {
    const override = overrides.get(index);
    const nodeData = gltf.nodes[index];
    const local = nodeMatrix({ ...nodeData, ...override }, nodeData.name === "LeftStillWheel" ||
      nodeData.name === "RightStillWheel" || nodeData.name === "TailWheel_anim");
    world = multiplyMatrices(world, local);
  }
  return [0, 1, 2].map(row => world[row] * point[0] + world[4 + row] * point[1] + world[8 + row] * point[2] + world[12 + row]);
}

function locateHubPositions(lod00Path) {
  const gltf = readGltf(lod00Path);
  const { bytes } = getBuffer(gltf, lod00Path);
  const gearDownEndpoint = 1;
  return Object.fromEntries(TIRES.map(tire => {
    const meshName = tire.side === "Left" ? "NEWMAINWHEEL003" : tire.side === "Right" ? "NEWMAINWHEEL004" : "tailwheel";
    const wheelNode = tire.side === "Tail" ? "tailwheel" : meshName;
    const atKey0 = modelHubPosition(gltf, bytes, wheelNode, meshName, tire.animation, 0, tire.animation);
    const atKey100 = modelHubPosition(gltf, bytes, wheelNode, meshName, tire.animation, gearDownEndpoint, tire.animation);
    return [tire.side.toLowerCase(), {
      contactIndex: tire.contactIndex,
      node: wheelNode,
      positionModelMeters: atKey100.map(value => Number(value.toFixed(6))),
      animationKeyPositions: {
        key0: atKey0.map(value => Number(value.toFixed(6))),
        key100: atKey100.map(value => Number(value.toFixed(6))),
      },
      gearAnimation: tire.animation,
      gearDownEndpoint: "100% (last glTF key; gear-template mapping)",
    }];
  }));
}

function copyInstalledFile(installedRoot, stageRoot, sourceFile) {
  if (!isWithin(installedRoot, sourceFile)) throw new Error(`Model input escapes installed package: ${sourceFile}`);
  const stagedFile = path.join(stageRoot, path.relative(installedRoot, sourceFile));
  fs.mkdirSync(path.dirname(stagedFile), { recursive: true });
  fs.copyFileSync(sourceFile, stagedFile);
  return stagedFile;
}

function processLod(installedRoot, stageRoot, sourceGltf, family) {
  const gltf = readGltf(sourceGltf);
  const buffer = getBuffer(gltf, sourceGltf);
  let bytes = buffer.bytes;
  const bufferSource = buffer.file;
  if (!isWithin(installedRoot, bufferSource)) {
    throw new Error(`glTF buffer escapes installed package: ${bufferSource}`);
  }
  const presentTires = TIRES.filter(tire => gltf.nodes.some(node => node.name === tire.tireNode));
  if (!presentTires.length) {
    if (/LOD0?6(?:\.|$)/i.test(path.basename(sourceGltf))) {
      return { sourceGltf, addedNodes: [], tireMetrics: {}, modified: false };
    }
    throw new Error(`${family} close/medium LOD has no independently addressable tire meshes: ${sourceGltf}`);
  }
  if (presentTires.length !== TIRES.length) {
    throw new Error(`${family} LOD has only some independent tire meshes; refusing a partial flat-tire appearance`);
  }
  const originalMeshCount = gltf.meshes.length;
  const materialHashBefore = materialReferenceHash(gltf, originalMeshCount);
  const tireMetrics = {};
  for (const tire of TIRES) {
    const index = nodeIndex(gltf, tire.tireNode);
    const meshIndex = gltf.nodes[index].mesh;
    if (meshIndex === undefined) throw new Error(`${family} LOD tire node ${tire.tireNode} has no independent mesh`);
    const clone = cloneFlatMesh(gltf, bytes, meshIndex, tire.side);
    bytes = clone.bytes;
    tireMetrics[tire.side] = { meshIndex: clone.meshIndex, metrics: clone.metrics };
  }
  const addedNodes = addFlatTireNodes(gltf, tireMetrics);
  const materialHashAfter = materialReferenceHash(gltf, originalMeshCount);
  if (materialHashAfter !== materialHashBefore) {
    throw new Error(`Material/texture references changed while processing ${sourceGltf}`);
  }
  gltf.buffers[0].byteLength = bytes.length;
  const stagedGltf = copyInstalledFile(installedRoot, stageRoot, sourceGltf);
  const stagedBuffer = copyInstalledFile(installedRoot, stageRoot, bufferSource);
  fs.writeFileSync(stagedBuffer, bytes);
  fs.writeFileSync(stagedGltf, JSON.stringify(gltf, null, 2) + "\n", "utf8");
  return {
    stagedGltf,
    stagedBuffer,
    sourceGltf,
    sourceBuffer: bufferSource,
    materialReferenceSha256: materialHashAfter,
    addedNodes,
    tireMetrics,
    modified: true,
  };
}

function reportAliasResolution(aliases) {
  return Object.fromEntries(Object.entries(aliases).map(([family, details]) => {
    const selectableAliases = {};
    for (const item of details.aircraftConfigs) {
      selectableAliases[item.config] = (selectableAliases[item.config] || 0) + 1;
    }
    return [family, {
      modelInfoRelativePath: details.modelInfoRelativePath,
      modelInfoExists: details.modelInfoExists,
      modelConfigs: details.modelConfigs.map(({ config, normal, modelInfoRelativePath, modelInfoExists, modelConfigRelativePath, modelConfigSha256 }) => ({
        config,
        normal,
        modelInfoRelativePath,
        modelInfoExists,
        modelConfigRelativePath,
        modelConfigSha256,
      })),
      selectableAircraftCfgCount: details.aircraftConfigs.length,
      selectableAliases,
    }];
  }));
}

function inspectSoundAxisEvidence(installedRoot) {
  const soundFile = path.join(installedRoot, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml");
  if (!fs.existsSync(soundFile)) return { status: "unverified", reason: "Installed sound.xml is unavailable." };
  const text = fs.readFileSync(soundFile, "utf8");
  const observedEmitters = [...text.matchAll(/<Sound\b(?=[^>]*\bPositionX=)[^>]*>/gi)].map(match => {
    const tag = match[0];
    const value = name => {
      const found = new RegExp(`\\b${name}="([^"]+)"`, "i").exec(tag);
      return found ? found[1] : null;
    };
    return {
      fileName: value("FileName"),
      positionX: value("PositionX"),
      positionY: value("PositionY"),
      positionZ: value("PositionZ"),
    };
  });
  return {
    status: "unverified",
    installedSoundXmlRelativePath: relativePath(installedRoot, soundFile),
    installedSoundXmlSha256: sha256File(soundFile),
    observedEmitters,
    reason: "PositionX is present in the installed Sound XML, but neither an exact-target tire glTF nor a locally verifiable sign convention links those values to model-space left/right. No sign conversion is asserted.",
  };
}

function build(options) {
  if (Object.keys(FAMILIES).length === 0) throw new Error(VISUALS_DISABLED_REASON);
  const repoRoot = path.resolve(__dirname, "..");
  const installedRoot = path.resolve(options["installed-root"]);
  const stageRoot = path.resolve(options["stage-root"]);
  const deploymentList = path.resolve(options["deployment-list"]);
  assertSafeOutputPaths(repoRoot, installedRoot, stageRoot, deploymentList);

  const aliases = inspectInstalledAliases(installedRoot);
  const streamedPackageEvidence = inspectStreamedPackageEvidence(options["streamed-root"]);
  const installedInputAudit = Object.fromEntries(Object.keys(FAMILIES).map(family => [
    family,
    inspectInstalledFamily(installedRoot, family, aliases),
  ]));
  const blockers = Object.values(installedInputAudit).flatMap(audit => audit.blockers);
  const installedInteriorModelEvidence = inspectInstalledInteriorModels(installedRoot, aliases);
  const preheaterBaseline = inspectPreheaterBaseline(installedRoot);
  const soundAxisVerification = inspectSoundAxisEvidence(installedRoot);

  if (blockers.length) {
    const report = {
      version: 2,
      status: "blocked-missing-exact-installed-model-assets",
      deploymentEligible: false,
      deploymentFiles: [],
      changedFiles: [],
      deploymentBlocker: "The active model.cfg targets do not have loose glTF/buffer assets in the installed LoVis package. The model inputs cannot be safely staged from structurally similar community liveries, and the simulator's packaged archives cannot be resolved as model files by this offline builder.",
      blockers,
      sourceResolution: reportAliasResolution(aliases),
      installedInputAudit,
      installedInteriorModelEvidence,
      streamedPackageEvidence,
      tireVisibilityExpressions: Object.fromEntries(TIRES.map(tire => [
        tire.side.toLowerCase(),
        tireVisibilityExpressions(tire),
      ])),
      preheaterBaseline,
      preheaterUntouched: true,
      materialTextureReferences: "No exact-target glTF was available to hash or verify; no community source was substituted.",
      closeLodValidation: "Not performed: exact installed close-LOD glTFs and buffers are unavailable.",
      soundAxisVerification,
      runtimeAcceptance: "Not attempted; MSFS was not operated.",
      limitations: [
        "LOD06 is an acceptable no-tire distant-LOD exception, but no exact close-LOD assets are available for this build.",
        "Do not deploy the previous community-source prototype; it is not mapped to the active model.cfg targets.",
      ],
    };
    fs.mkdirSync(path.dirname(deploymentList), { recursive: true });
    fs.writeFileSync(deploymentList, JSON.stringify(report, null, 2) + "\n", "utf8");
    return report;
  }

  fs.mkdirSync(stageRoot, { recursive: true });
  options._stageCreated = true;
  const changedFiles = new Set();
  const materialTextureReferences = [];
  const families = {};
  for (const [family, spec] of Object.entries(FAMILIES)) {
    const modelInfo = aliases[family].modelInfoPath;
    const modelDirectory = path.dirname(modelInfo);
    const modelXml = fs.readFileSync(modelInfo, "utf8");
    const familyFiles = [];
    const lods = [];
    let hubPositions = null;
    for (const modelFile of parseLodFiles(modelXml)) {
      const sourceGltf = readUri(modelDirectory, modelFile);
      if (!isWithin(installedRoot, sourceGltf)) throw new Error(`LOD escapes installed package root: ${sourceGltf}`);
      const processed = processLod(installedRoot, stageRoot, sourceGltf, family);
      if (processed.modified) {
        const gltfRelative = relativePath(installedRoot, processed.stagedGltf);
        const bufferRelative = relativePath(installedRoot, processed.stagedBuffer);
        changedFiles.add(gltfRelative);
        changedFiles.add(bufferRelative);
        familyFiles.push(gltfRelative, bufferRelative);
        materialTextureReferences.push({
          relativePath: gltfRelative,
          referenceSha256: processed.materialReferenceSha256,
          unchanged: true,
        });
      }
      lods.push({
        source: relativePath(installedRoot, sourceGltf),
        staged: processed.modified ? relativePath(installedRoot, processed.stagedGltf) : null,
        modified: processed.modified,
        limitation: processed.modified ? null : "No independently addressable tire meshes in this LOD.",
        nodes: processed.addedNodes,
        geometry: Object.fromEntries(Object.entries(processed.tireMetrics).map(([side, data]) => [side, data.metrics])),
        addedTriangleCount: Object.values(processed.tireMetrics).reduce((sum, data) => sum + data.metrics.addedTriangleCount, 0),
        materialReferenceSha256: processed.materialReferenceSha256 || null,
      });
      if (/LOD00/i.test(path.basename(modelFile))) hubPositions = locateHubPositions(sourceGltf);
    }
    if (!hubPositions) throw new Error(`No LOD00 found for ${family}; refusing unmeasured geometry`);
    const stagedXml = copyInstalledFile(installedRoot, stageRoot, modelInfo);
    fs.writeFileSync(stagedXml, appendVisibilityBehaviors(modelXml), "utf8");
    const modelInfoRelativePath = relativePath(installedRoot, stagedXml);
    changedFiles.add(modelInfoRelativePath);
    familyFiles.push(modelInfoRelativePath);
    families[family] = {
      aliases: reportAliasResolution({ [family]: aliases[family] })[family],
      modelInfo: modelInfoRelativePath,
      lvars: Object.fromEntries(TIRES.map(tire => [tire.side.toLowerCase(), `Lovis_Tire_${tire.side}_Flat_Active`])),
      hubPositions,
      lods,
      deploymentFiles: familyFiles.sort(),
    };
  }

  const deploymentFiles = [...changedFiles].sort().map(relative => {
    const staged = path.join(stageRoot, relative);
    const baseline = path.join(installedRoot, relative);
    return {
      relativePath: relative,
      baselineSha256: sha256File(baseline),
      stagedSha256: sha256File(staged),
      bytes: fs.statSync(staged).size,
    };
  });
  const report = {
    version: 2,
    status: "staged-not-deployed",
    deploymentEligible: true,
    deploymentFiles,
    deploymentBlocker: null,
    units: "glTF model coordinates in meters; axes are glTF X/Y/Z",
    contactIndices: { tail: 0, left: 1, right: 2 },
    sourceResolution: reportAliasResolution(aliases),
    installedInputAudit,
    installedInteriorModelEvidence,
    streamedPackageEvidence,
    tireVisibilityExpressions: Object.fromEntries(TIRES.map(tire => [
      tire.side.toLowerCase(),
      tireVisibilityExpressions(tire),
    ])),
    healthyVisibility: "Original tire meshes remain visible when the corresponding Number LVar is 0; flat copies are visible only at 1.",
    healthyGeometryPreserved: true,
    flatGeometry: "World-vertical, non-spinning copy clamps the lower 18% radial tire band to the original bottom plane; sparse LOD meshes expand the band only as needed to move at least one vertex.",
    animationPreservation: "Main wheel spin and c_wheel caster steering animations remain. Tail hub is reparented out of the hidden tire node to retain its spin and world transform.",
    materialTextureReferences,
    preheaterBaseline,
    preheaterUntouched: true,
    soundAxisVerification,
    runtimeAcceptance: "Not attempted; MSFS was not operated.",
    families,
    changedFiles: [...changedFiles].sort(),
    limitations: [
      "The flattened tire shell is static relative to gear motion, so the tire shell itself does not roll while flat; existing main-wheel and tail-caster/hub animations remain.",
      "LOD06 without separately addressable tires is left unchanged.",
      "Visual placement and LVar visibility require in-simulator acceptance; contact-point and gear behavior are not changed.",
    ],
  };
  fs.mkdirSync(path.dirname(deploymentList), { recursive: true });
  fs.writeFileSync(deploymentList, JSON.stringify(report, null, 2) + "\n", "utf8");
  return report;
}

if (require.main === module) {
  if (Object.keys(FAMILIES).length === 0) {
    console.error(`Build-TireVisuals: ${VISUALS_DISABLED_REASON}`);
    process.exitCode = 1;
  } else if (process.argv[2] === "--transform-only-families-stdin") {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", chunk => { input += chunk; });
    process.stdin.on("end", () => {
      try {
        const result = buildTransformOnlyFamiliesPayload(JSON.parse(input));
        process.stdout.write(JSON.stringify({
          families: result.families.map(family => ({
            key: family.key,
            aliases: family.aliases,
            modelInfoRelativePath: family.modelInfoRelativePath,
            xmlBase64: family.xml === null ? null : Buffer.from(family.xml, "utf8").toString("base64"),
            lods: family.lods.map(lod => ({
              ...lod,
              gltf: undefined,
              gltfBase64: lod.modified ? Buffer.from(JSON.stringify(lod.gltf, null, 2) + "\n", "utf8").toString("base64") : null,
            })),
          })),
        }));
      } catch (error) {
        console.error(`Build-TireVisuals transform-only families: ${error.stack || error.message}`);
        process.exitCode = 1;
      }
    });
  } else if (process.argv[2] === "--transform-only-stdin") {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", chunk => { input += chunk; });
    process.stdin.on("end", () => {
      try {
        const request = JSON.parse(input);
        const result = buildTransformOnlyPaxlRequest(request);
        process.stdout.write(JSON.stringify({
          xmlBase64: Buffer.from(result.xml, "utf8").toString("base64"),
          gltfBase64: Buffer.from(JSON.stringify(result.gltf, null, 2) + "\n", "utf8").toString("base64"),
          addedNodes: result.addedNodes,
          validation: result.validation,
        }));
      } catch (error) {
        console.error(`Build-TireVisuals transform-only: ${error.stack || error.message}`);
        process.exitCode = 1;
      }
    });
  } else {
    let deploymentList;
    let parsedOptions;
    try {
      parsedOptions = parseArgs(process.argv.slice(2));
      deploymentList = parsedOptions["deployment-list"];
      const result = build(parsedOptions);
      if (!result.deploymentEligible) {
        console.error(`Build-TireVisuals: blocked: ${result.blockers.length} installed model asset blockers.`);
        process.exitCode = 2;
      } else {
        console.log(`Staged ${result.changedFiles.length} changed model files across ${Object.keys(result.families).length} families.`);
      }
      console.log(`Deployment list: ${path.resolve(deploymentList)}`);
    } catch (error) {
      console.error(`Build-TireVisuals: ${error.message}`);
      if (parsedOptions && parsedOptions._stageCreated) {
        try {
          fs.rmSync(path.resolve(parsedOptions["stage-root"]), { recursive: true, force: true });
        } catch (_) {
          console.error("Could not remove incomplete staging root.");
        }
      }
      if (deploymentList) {
        const blocked = {
          version: 1,
          status: "blocked",
          changedFiles: [],
          reason: error.message,
          runtimeAcceptance: "Live MSFS visual acceptance is pending.",
        };
        try {
          fs.mkdirSync(path.dirname(path.resolve(deploymentList)), { recursive: true });
          fs.writeFileSync(path.resolve(deploymentList), JSON.stringify(blocked, null, 2) + "\n", "utf8");
        } catch (_) {
          console.error("Could not write blocked deployment report.");
        }
      }
      process.exitCode = 1;
    }
  }
}

module.exports = {
  FAMILIES,
  TIRES,
  appendVisibilityBehaviors,
  addFlatTireNodes,
  addTransformOnlyFlatTireNodes,
  buildTransformOnlyPaxlAssets,
  buildTransformOnlyPaxlRequest,
  buildTransformOnlyFamiliesRequest,
  buildTransformOnlyFamiliesPayload,
  build,
  cloneFlatMesh,
  materialReferenceHash,
  tireVisibilityExpressions,
  assertSafeOutputPaths,
  inspectInstalledAliases,
  inspectInstalledFamily,
  modelHubPosition,
  nodeMatrix,
  parseArgs,
  parseModelConfig,
  parseLodFiles,
  processLod,
  resolveNormalModelPath,
  rejectUnsafeSource,
};
