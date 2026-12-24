"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {build, models, windows, target} = require("../tools/Build-WindowTravel.cjs");
const {parse, Machine} = require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const aircraft = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3");
const root = path.join(__dirname, "..");
const load = ([directory, name]) => {
    const folder = path.join(aircraft, directory);
    const model = JSON.parse(fs.readFileSync(path.join(folder, `${name}_interior_LOD00.gltf`), "utf8"));
    const binary = fs.readFileSync(path.join(folder, model.buffers[0].uri));
    return {model, binary};
};

test("window travel matches the pilot opening in every cockpit family", () => {
    for (const entry of models) {
        const {model, binary} = load(entry);
        const baseline = Buffer.from(binary);
        const allowed = new Set();
        for (const [name, , glassName, , open] of windows) {
            const panes = model.nodes.filter(node => node.name === glassName);
            assert.equal(panes.length, 1, `${entry[0]} needs a unique full-glass click target`);
            const pane = model.meshes[panes[0].mesh];
            assert.ok(pane.primitives.every(primitive => model.accessors[primitive.attributes.POSITION].count > 0));
            const animation = model.animations.find(item => item.name === name);
            const accessor = model.accessors[animation.samplers[0].output];
            const view = model.bufferViews[accessor.bufferView];
            const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0) + (view.byteStride || 12);
            for (let axis = 0; axis < 3; axis++) {
                for (let byte = 0; byte < 4; byte++) allowed.add(offset + axis * 4 + byte);
                baseline.writeFloatLE(open[axis], offset + axis * 4);
            }
        }
        const updated = build(model, baseline);
        assert.equal(updated.length, baseline.length);
        for (const [name, , , closed, open] of windows) {
            const animation = model.animations.find(item => item.name === name);
            const accessor = model.accessors[animation.samplers[0].output];
            const view = model.bufferViews[accessor.bufferView];
            const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0) + (view.byteStride || 12);
            for (let axis = 0; axis < 3; axis++) {
                assert.ok(Math.abs(updated.readFloatLE(offset + axis * 4) -
                    target(closed, open)[axis]) < 0.000002);
            }
        }
        assert.ok(!updated.equals(baseline), `${entry[0]} endpoints must change`);
        for (let i = 0; i < baseline.length; i++) {
            if (baseline[i] !== updated[i]) assert.ok(allowed.has(i), `${entry[0]} changed byte ${i}`);
        }
        assert.deepEqual(build(model, updated), updated, `${entry[0]} must be idempotent`);
    }
});

test("previous copilot travel is reduced without altering pilot travel or other bytes", () => {
    const {model, binary} = load(models[0]);
    const old = Buffer.from(binary);
    const [name, , , closed, open] = windows[1];
    const animation = model.animations.find(item => item.name === name);
    const accessor = model.accessors[animation.samplers[0].output];
    const view = model.bufferViews[accessor.bufferView];
    const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0) + (view.byteStride || 12);
    for (let axis = 0; axis < 3; axis++)
        old.writeFloatLE(closed[axis] + (open[axis] - closed[axis]) * 1.5, offset + axis * 4);
    const updated = build(model, old);
    for (let i = 0; i < old.length; i++)
        if (old[i] !== updated[i]) assert.ok(i >= offset && i < offset + 12);
    const travel = ([, , , start, end]) => Math.hypot(...target(start, end).map((value, axis) => value - start[axis]));
    assert.ok(Math.abs(travel(windows[0]) - travel(windows[1])) < 0.000001);
    assert.deepEqual(build(model, updated), updated);
});

test("unexpected keyframes and shared animation outputs are rejected", () => {
    const {model, binary} = load(models[0]);
    const animation = model.animations.find(item => item.name === windows[0][0]);
    const accessor = model.accessors[animation.samplers[0].output];
    const view = model.bufferViews[accessor.bufferView];
    const modified = Buffer.from(binary);
    modified.writeFloatLE(123, (view.byteOffset || 0) + (accessor.byteOffset || 0));
    assert.throws(() => build(model, modified), /Unexpected closed position/);
    model.animations.push({name: "unexpected", samplers: [{output: animation.samplers[0].output}]});
    assert.throws(() => build(model, binary), /Shared animation output/);
});

test("window clicks toggle each side independently and retain whole-glass wiring", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Windows.xml"), "utf8");
    const callback = source.match(/<LEFT_SINGLE_CODE>([\s\S]*?)<\/LEFT_SINGLE_CODE>/)[1];
    assert.match(source, /<NO_HIGHLIGHT_NODE_ID>True<\/NO_HIGHLIGHT_NODE_ID>/);
    assert.match(source, /<Component ID="Lovis_Window_Glass_Click_#ID#" Node="#GLASS_NODE_ID#">\s*<UseTemplate Name="Lovis_Window_Toggle_Interaction"\/>/);
    assert.match(source, /<Component ID="MouseZone_DC3_#ID#Slider" Node="MouseZone_DC3_#ID#Slider">\s*<UseTemplate Name="Lovis_Window_Toggle_Interaction"\/>/);
    assert.doesNotMatch(source, /Wheel|LeftDrag|Dragging/);
    for (const [side, other] of [["Pilot", "CoPilot"], ["CoPilot", "Pilot"]]) {
        const code = parse(callback.replaceAll("#ID#", side));
        const m = new Machine({[`L:Duckworks_${other}_sliding_window`]: 44});
        for (const [input, expected] of [[0, 100], [100, 0], [44, 0]]) {
            m.set(`L:Duckworks_${side}_sliding_window`, input);
            m.execute(code);
            assert.equal(m.get(`L:Duckworks_${side}_sliding_window`), expected);
            assert.equal(m.get(`L:Duckworks_${other}_sliding_window`), 44);
            assert.deepEqual(m.stack, []);
        }
    }
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(aircraft, "model.common", name), "utf8");
        assert.match(cockpit, /<Include ModelBehaviorFile="LovisDC3\\Windows\.xml"\/>/);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Side_Window_Click">\s*<ID>(Pilot|CoPilot)<\/ID>/g)]
            .map(match => match[1]), ["Pilot", "CoPilot"]);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Side_Window_Click">\s*<ID>(Pilot|CoPilot)<\/ID>\s*<GLASS_NODE_ID>([^<]+)<\/GLASS_NODE_ID>/g)]
            .map(match => [match[1], match[2]]), [["Pilot", windows[0][2]], ["CoPilot", windows[1][2]]]);
        assert.doesNotMatch(cockpit, /<UseTemplate Name="Duckworks_Side_Windows_Template">/);
    }
});

test("window acoustics stay open throughout one-second closing and follow the rendered pane", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Windows.xml"), "utf8");
    const update = source.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    const animation = source.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const sound = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml"), "utf8");
    for (const [side, other] of [["Pilot", "CoPilot"], ["CoPilot", "Pilot"]]) {
        const position = `L:Lovis_Window_${side}_Position`;
        const indicator = `L:DC3_${side}_sliding_window`;
        const code = parse(update.replaceAll("#ID#", side));
        const pane = parse(animation.replaceAll("#ID#", side));
        const m = new Machine({
            [`L:Duckworks_${side}_sliding_window`]: 0,
            [position]: 100,
            [`L:Lovis_Window_${side}_Initialized`]: 1,
            [`L:Lovis_Window_${side}_Clock`]: 100,
            [`L:Lovis_Window_${other}_Position`]: 44,
            [`L:DC3_${other}_sliding_window`]: 1
        });
        for (let step = 1; step <= 21; step++) {
            m.set("E:ABSOLUTE TIME", 100 + step * 0.05);
            m.execute(code);
            assert.equal(m.get(indicator), step < 20 ? 1 : +(m.get(position) > 0),
                "Closing command must not mute a pane that is still open");
            assert.ok(Math.abs(m.get(position) - Math.max(0, 100 - step * 5)) < 1e-7);
            m.execute(pane);
            assert.equal(m.stack.pop(), m.get(position));
            assert.equal(m.get(`L:Lovis_Window_${other}_Position`), 44);
            assert.equal(m.get(`L:DC3_${other}_sliding_window`), 1);
            assert.deepEqual(m.stack, []);
        }
        assert.equal(m.get(position), 0);
        assert.equal(m.get(indicator), 0);
        const event = sound.match(new RegExp(`<Sound\\b[^>]*WwiseEvent="side_window_slide_open"[^>]*NodeName="MouseZone_DC3_${side}Slider"[^>]*>`));
        assert.ok(event, `Missing ${side} window opening event`);
        assert.match(event[0], new RegExp(`LocalVar="Duckworks_${side}_sliding_window"`),
            "Opening sound must still start from the click command");
    }
    assert.match(source, /<ANIM_LAG>0<\/ANIM_LAG>/);
});

test("window closing cue waits half a second of full travel without delaying the glass", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Windows.xml"), "utf8");
    const sound = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml"), "utf8");
    const update = source.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    const simvarSounds = sound.match(/<SimVarSounds>([\s\S]*?)<\/SimVarSounds>/)[1];
    assert.doesNotMatch(source, /<SoundEvent[^>]*side_window_slide_close/,
        "No additional endpoint-triggered closing cue");
    assert.equal((simvarSounds.match(/WwiseEvent="side_window_slide_close"/g) || []).length, 2);
    for (const [side, other] of [["Pilot", "CoPilot"], ["CoPilot", "Pilot"]]) {
        const code = parse(update.replaceAll("#ID#", side));
        const position = `L:Lovis_Window_${side}_Position`;
        const closing = `L:Lovis_Window_${side}_Closing`;
        const target = `L:Duckworks_${side}_sliding_window`;
        const m = new Machine({[target]: 100, [`L:Lovis_Window_${other}_Closing`]: 1});
        let cues = 0, previous = 0;
        const tick = time => {
            m.set("E:ABSOLUTE TIME", time);
            m.execute(code);
            const active = m.get(closing);
            if (active && !previous) cues++;
            previous = active;
            assert.deepEqual(m.stack, []);
            assert.equal(m.get(`L:Lovis_Window_${other}_Closing`), 1);
        };
        tick(100);
        assert.equal(cues, 0, "Restoring an open pane does not play closing audio");
        m.set(target, 0);
        tick(100);
        assert.equal(m.get(position), 100);
        assert.equal(cues, 0, "Click without elapsed movement cannot start the cue");
        for (let i = 1; i <= 16; i++) {
            tick(100 + i / 32);
            assert.equal(m.get(position),100-i*100/32,"Sound offset must not change pane motion");
            assert.equal(cues,i<16?0:1,"Full closing cue starts at 0.5 seconds, not the click or arrival");
            if(i===16) assert.equal(m.get(position),50);
        }
        tick(100.5);
        tick(90);
        tick(90.1);
        assert.equal(cues, 1, "Pause/backwards clock does not retrigger the cue");
        m.set(target, 100);
        tick(90.2);
        assert.equal(m.get(closing), 0);
        m.set(target, 0);
        tick(90.2);
        assert.equal(m.get(closing), 0);
        tick(90.3);
        assert.equal(cues, 2, "A partial-travel reversal starts one new closing cue");
        for (let i = 4; i <= 12; i++) tick(90 + i / 10);
        assert.equal(m.get(position), 0);
        assert.equal(m.get(closing), 0);
        assert.equal(cues, 2, "Arrival/stationary closed does not add another cue");
        const event = simvarSounds.match(new RegExp(`<Sound\\b[^>]*WwiseEvent="side_window_slide_close"[^>]*NodeName="MouseZone_DC3_${side}Slider"[^>]*>[\\s\\S]*?<\\/Sound>`));
        assert.ok(event);
        assert.match(event[0], new RegExp(`LocalVar="Lovis_Window_${side}_Closing"`));
        assert.match(event[0], /Continuous="false"><Range LowerBound="1"\/>/);
    }
});

test("window closing cue cancels on reopening before its offset and stays silent on restored panes", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Windows.xml"), "utf8");
    const update = source.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    for (const side of ["Pilot", "CoPilot"]) {
        const code = parse(update.replaceAll("#ID#", side));
        const target = `L:Duckworks_${side}_sliding_window`;
        const position = `L:Lovis_Window_${side}_Position`;
        const closing = `L:Lovis_Window_${side}_Closing`;
        const m = new Machine({[target]:100});
        const tick = time => {
            m.set("E:ABSOLUTE TIME",time);
            m.execute(code);
            assert.deepEqual(m.stack,[]);
            return m.get(closing);
        };
        assert.equal(tick(100),0);
        m.set(target,0);
        for (let i=1;i<=6;i++) assert.equal(tick(100+i/32),0);
        assert.equal(m.get(position),81.25);
        m.set(target,100);
        for (let i=7;i<=16;i++) assert.equal(tick(100+i/32),0);
        assert.equal(m.get(position),100);
        m.set(target,0);
        for (let i=17;i<=31;i++) assert.equal(tick(100+i/32),0);
        assert.equal(tick(101),1);
        assert.equal(m.get(position),50);
        const restored = new Machine({[target]:0,"E:ABSOLUTE TIME":100});
        restored.execute(code);
        assert.equal(restored.get(position),0);
        assert.equal(restored.get(closing),0);
        assert.deepEqual(restored.stack,[]);
    }
});

test("window motion opens smoothly, reverses without snapping and guards clock discontinuities", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Windows.xml"), "utf8");
    const update = parse(source.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1].replaceAll("#ID#", "Pilot"));
    const m = new Machine({"L:Duckworks_Pilot_sliding_window": 0, "E:ABSOLUTE TIME": 100});
    const tick = time => {
        m.set("E:ABSOLUTE TIME", time);
        m.execute(update);
        assert.deepEqual(m.stack, []);
        return m.get("L:Lovis_Window_Pilot_Position");
    };
    assert.equal(tick(100), 0);
    m.set("L:Duckworks_Pilot_sliding_window", 100);
    assert.ok(Math.abs(tick(100.05) - 5) < 1e-7);
    assert.equal(m.get("L:DC3_Pilot_sliding_window"), 1);
    const open = tick(100.10);
    assert.ok(Math.abs(open - 10) < 1e-7);
    m.set("L:Duckworks_Pilot_sliding_window", 0);
    assert.equal(tick(100.10), open);
    assert.equal(tick(90), open);
    assert.ok(Math.abs(tick(90.05) - 5) < 1e-7);
    m.set("L:Duckworks_Pilot_sliding_window", 100);
    assert.ok(Math.abs(tick(1090.05) - 15) < 1e-7);
    assert.equal(m.get("L:DC3_Pilot_sliding_window"), 1);
});
