const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const templates = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Engines.xml"), "utf8");
const persistence = fs.readFileSync(path.join(root, "html_ui", "Pages", "VCockpit", "Instruments", "LovisDC3", "LovisPersistence.js"), "utf8");
const cockpits = ["dc3_interior.xml"].map(name =>
    fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8"));
const decode = text => text.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");

function templateCode(name, engine) {
    const body = templates.match(new RegExp(`<Template Name="${name}">([\\s\\S]*?)</Template>`));
    assert.ok(body, `Missing template ${name}`);
    return decode(body[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]).replace(/#ID#/g, engine);
}

// Evaluate the actual template RPN; this does not emulate native engine physics.
function runRpn(code, values) {
    const tokens = code.replace(/<!--[\s\S]*?-->/g, "").match(/\([^)]*\)|[^\s]+/g) || [];
    let cursor = 0;
    function parse(nested = false) {
        const nodes = [];
        while (cursor < tokens.length) {
            const token = tokens[cursor++];
            if (token === "}") {
                assert.ok(nested, "Unexpected closing brace");
                return nodes;
            }
            if (token === "if{") {
                const yes = parse(true);
                const no = tokens[cursor] === "els{" ? (cursor++, parse(true)) : [];
                nodes.push({ yes, no });
            } else {
                assert.notEqual(token, "els{");
                nodes.push(token);
            }
        }
        assert.ok(!nested, "Unclosed RPN block");
        return nodes;
    }
    const nodes = parse();
    const stack = [];
    const events = [];
    const pop = () => {
        assert.ok(stack.length, "RPN stack underflow");
        return stack.pop();
    };
    const binary = {
        "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b,
        "/": (a, b) => a / b, "min": Math.min, "max": Math.max,
        ">": (a, b) => Number(a > b), "<": (a, b) => Number(a < b),
        ">=": (a, b) => Number(a >= b),
        "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b),
        "and": (a, b) => Number(Boolean(a) && Boolean(b)),
        "or": (a, b) => Number(Boolean(a) || Boolean(b))
    };
    function execute(block) {
        for (const token of block) {
            if (typeof token !== "string") {
                execute(pop() ? token.yes : token.no);
            } else if (token.startsWith("(")) {
                const variable = token.slice(1, -1).split(",")[0].trim();
                if (variable.startsWith(">")) {
                    const value = pop();
                    const name = variable.slice(1);
                    if (name.startsWith("K:")) {
                        events.push({ name, value });
                        const failure = name.match(/^K:TOGGLE_ENGINE([12])_FAILURE$/);
                        if (failure) {
                            const key = `A:ENG FAILED:${failure[1]}`;
                            values.set(key, values.get(key) ? 0 : 1);
                        }
                    } else {
                        assert.ok(name.startsWith("L:"));
                        values.set(name, value);
                    }
                } else {
                    assert.match(variable, /^[AL]:/);
                    stack.push(values.get(variable) || 0);
                }
            } else if (token === "!") {
                stack.push(Number(!pop()));
            } else if (token === "++") {
                stack.push(pop() + 1);
            } else if (Object.hasOwn(binary, token)) {
                const b = pop(), a = pop();
                stack.push(binary[token](a, b));
            } else {
                assert.ok(Number.isFinite(Number(token)), `Unsupported RPN token ${token}`);
                stack.push(Number(token));
            }
        }
    }
    execute(nodes);
    assert.equal(stack.length, 0, "RPN must not leak stack values");
    return events;
}

function fixture() {
    const values = new Map();
    let Instrument;
    const math = Object.create(Math);
    math.random = () => 1;
    const key = name => name.startsWith("L:") ? name : "A:" + name;
    vm.runInNewContext(persistence, {
        BaseInstrument: class {},
        Math: math,
        registerInstrument: (_name, constructor) => { Instrument = constructor; },
        SimVar: {
            GetSimVarValue: name => values.get(key(name)) || 0,
            SetSimVarValue: (name, _unit, value) => values.set(key(name), value)
        }
    });
    const instrument = new Instrument();
    for (const variable of [...instrument.fluidVars, ...instrument.healthVars]) {
        values.set(variable.name, variable.defaultVal);
    }
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG RPM:${engine}`, 2000);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 65);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 180);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 29);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 2);
    }
    values.set("A:AMBIENT TEMPERATURE", 20);
    return { values, instrument };
}

test("Classic uses one shared throttle/failure path and leaves oil burn to JavaScript", () => {
    for (const xml of cockpits) {
        assert.ok(xml.includes('<Include ModelBehaviorFile="LovisDC3\\Engines.xml"/>'));
        for (const name of ["Lovis_Engine_Throttle", "Lovis_Engine_Failure_Integration"]) {
            const calls = [...xml.matchAll(new RegExp(`<UseTemplate Name="${name}">([\\s\\S]*?)</UseTemplate>`, "g"))];
            assert.deepEqual(calls.map(call => call[1].match(/<ID>([12])<\/ID>/)[1]), ["1", "2"]);
        }
        assert.doesNotMatch(xml, /Name="Duckworks_Custom_Throttle"|ID="Lovis_Carb_Icing_Power_Sag"|ID="Lovis_Plug_Fouling_MagCheck"|TOGGLE_ENGINE[12]_FAILURE/);
        for (const engine of [1, 2]) {
            const writes = [...xml.matchAll(new RegExp(`\\(&gt;L:Lovis_Eng${engine}_Oil_Gal, number\\)`, "g"))];
            assert.equal(writes.length, 1, "Only the initial default fill may write oil in XML");
        }
    }
});

test("Classic hydraulic animation closes its selector block and retains existing branch values", () => {
    const body = cockpits[0].match(/<ANIM_NAME>GAUGE_ndl_total_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
    assert.ok(body);
    const code = decode(body[1]) + " (>L:Test_Hydraulic_Animation, number)";
    for (const [selector, rpm1, rpm2, expected] of [
        [0, 0, 0, 50],
        [0, 1000, 0, 130],
        [1, 1000, 0, 50],
        [1, 1000, 1000, 100]
    ]) {
        const values = new Map([
            ["L:HydPumpSelectorHandle", selector],
            ["A:GENERAL ENG RPM:1", rpm1],
            ["A:GENERAL ENG RPM:2", rpm2],
            ["L:hydpumpcount", 4],
            ["L:totalhydraulicpress", 130]
        ]);
        assert.equal(runRpn(code, values).length, 0);
        assert.equal(values.get("L:Test_Hydraulic_Animation"), expected);
    }
});

test("throttle penalties compose without increasing LOW or HIGH blower command", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Engine_Throttle", engine);
        for (const throttle of [0, 0.8, 1]) for (const high of [0, 1]) for (const ice of [0, 15, 16, 100]) {
            for (const foul of [25, 26]) for (const [left, right] of [[1, 1], [1, 0], [0, 1], [0, 0]]) {
                const values = new Map([
                    [`L:DUCKWORKS_THROTTLE${engine}_SET`, throttle],
                    [`L:C47_supercharger_eng${engine}`, high],
                    [`L:Lovis_Carb_Ice_${engine}`, ice],
                    [`L:Lovis_Plug_Foul_${engine}`, foul],
                    [`A:RECIP ENG LEFT MAGNETO:${engine}`, left],
                    [`A:RECIP ENG RIGHT MAGNETO:${engine}`, right]
                ]);
                const base = throttle * (high ? 1 : 0.6798) * 16384;
                const expected = base * (ice > 15 ? Math.max(0.65, 1 - (ice - 15) * 0.004) : 1)
                    * (foul > 25 && left !== right ? 0.82 : 1);
                const events = runRpn(code, values);
                assert.equal(events.length, 1);
                assert.equal(events[0].name, `K:THROTTLE${engine}_SET`);
                assert.ok(Math.abs(events[0].value - expected) < 1e-8);
                assert.ok(events[0].value <= base);
            }
        }
    }
});

test("Classic throttle drag, blower changes, and fault penalties stay isolated to their engine", () => {
    const body = templates.match(/<Template Name="Lovis_Engine_Throttle">([\s\S]*?)<\/Template>/)[1];
    for (const target of [1, 2]) {
        const other = target === 1 ? 2 : 1;
        const up = decode(body.match(/<UP_CODE>([\s\S]*?)<\/UP_CODE>/)[1]).replace(/#ID#/g, target);
        const down = decode(body.match(/<DOWN_CODE>([\s\S]*?)<\/DOWN_CODE>/)[1]).replace(/#ID#/g, target);
        const codes = [1, 2].map(engine => templateCode("Lovis_Engine_Throttle", engine));
        const values = new Map([
            [`L:DUCKWORKS_THROTTLE${target}_SET`, 0.4],
            [`L:DUCKWORKS_THROTTLE${other}_SET`, 0.7],
            [`A:RECIP ENG LEFT MAGNETO:${target}`, 1],
            [`A:RECIP ENG RIGHT MAGNETO:${target}`, 1]
        ]);
        const output = engine => {
            const events = runRpn(codes[engine - 1], values);
            assert.equal(events.length, 1);
            assert.equal(events[0].name, `K:THROTTLE${engine}_SET`);
            return events[0].value;
        };
        const baseline = output(target);
        const unchanged = output(other);
        runRpn(up, values);
        assert.ok(output(target) > baseline);
        assert.equal(output(other), unchanged);
        runRpn(down, values);
        assert.ok(Math.abs(output(target) - baseline) < 1e-8);

        values.set(`L:C47_supercharger_eng${target}`, 1);
        const high = output(target);
        assert.ok(high > baseline);
        values.set(`L:Lovis_Carb_Ice_${target}`, 50);
        values.set(`L:Lovis_Plug_Foul_${target}`, 50);
        values.set(`A:RECIP ENG RIGHT MAGNETO:${target}`, 0);
        const penalized = output(target);
        assert.ok(penalized < high);
        for (let tick = 0; tick < 10; tick++) {
            assert.equal(output(target), penalized);
            assert.equal(output(other), unchanged);
        }
        values.set(`L:Lovis_Carb_Ice_${target}`, 0);
        values.set(`L:Lovis_Plug_Foul_${target}`, 0);
        values.set(`A:RECIP ENG RIGHT MAGNETO:${target}`, 1);
        assert.equal(output(target), high);
        values.set(`L:C47_supercharger_eng${target}`, 0);
        assert.equal(output(target), baseline);
        assert.equal(output(other), unchanged);
    }
});

test("failure-controller update code is not split by XML comments", () => {
    assert.doesNotMatch(templateCode("Lovis_Engine_Failure_Integration", 1), /<!--/);
});

test("pump bypass clears only an owned pump failure, never an engine/fire or pre-existing failure", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Engine_Failure_Integration", engine);
        const values = new Map([[`L:Lovis_Fail_EngFPump${engine}`, 1]]);
        assert.equal(runRpn(code, values).length, 1);
        assert.equal(runRpn(code, values).length, 0);
        values.set(`A:GENERAL ENG FUEL PUMP ON:${engine}`, 1);
        values.set("A:ELECTRICAL MAIN BUS VOLTAGE", 18);
        assert.equal(runRpn(code, values).length, 0);
        values.set("A:ELECTRICAL MAIN BUS VOLTAGE", 24);
        values.set(`L:Lovis_Fire_Eng${engine}`, 1);
        assert.equal(runRpn(code, values).length, 0);
        values.set(`L:Lovis_Fire_Eng${engine}`, 0);
        assert.equal(runRpn(code, values).length, 1);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 0);
        values.set(`A:GENERAL ENG FUEL PUMP ON:${engine}`, 0);
        values.set(`L:Duckworks_Switch_Fuel_Pump_${engine}`, 1);
        assert.equal(runRpn(code, values).length, 0);
        values.set(`L:Lovis_Fail_Eng${engine}`, 1);
        assert.equal(runRpn(code, values).length, 1);
        values.set(`L:Lovis_Fail_Eng${engine}`, 0);
        assert.equal(runRpn(code, values).length, 1);
        values.set(`A:ENG FAILED:${engine}`, 1);
        values.set(`L:Lovis_Fail_Eng${engine}`, 1);
        assert.equal(runRpn(code, values).length, 0);
        values.set(`L:Lovis_Fail_Eng${engine}`, 0);
        assert.equal(runRpn(code, values).length, 0);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 1);
    }
});

test("overheat latches instead of toggling itself off; overhaul clears owned failure and counters", () => {
    for (const xml of cockpits) {
        const { values, instrument } = fixture();
        const overheat = decode(xml.match(/\(A:ENG OIL TEMPERATURE:1, Celsius\) 100 &gt;[\s\S]*?(?=<\/Update>)/)[0]);
        const failure = templateCode("Lovis_Engine_Failure_Integration", 1);
        values.set("A:ENG OIL TEMPERATURE:1", 110);
        values.set("A:ENG CYLINDER HEAD TEMPERATURE:1", 270);
        values.set("A:GENERAL ENG COMBUSTION:1", 1);
        values.set("L:eng1failcount", 180);
        runRpn(overheat, values);
        assert.equal(runRpn(failure, values).length, 1);
        runRpn(overheat, values);
        assert.equal(runRpn(failure, values).length, 0);
        assert.equal(values.get("A:ENG FAILED:1"), 1);
        values.set("A:ENG FAILED:2", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:BRAKE PARKING INDICATOR", 1);
        values.set("A:GENERAL ENG RPM:1", 0);
        values.set("A:GENERAL ENG RPM:2", 0);
        values.set("A:GENERAL ENG COMBUSTION:1", 0);
        values.set("L:Lovis_Cmd_Overhaul_Eng", 1);
        instrument.checkCockpitActions(0.1);
        assert.equal(values.get("L:eng1failcount"), 0);
        assert.equal(values.get("L:Lovis_Fail_Eng1"), 0);
        assert.equal(runRpn(failure, values).length, 1);
        assert.equal(values.get("A:ENG FAILED:1"), 0);
        assert.equal(runRpn(failure, values).length, 0);
        for (let tick = 0; tick < 200; tick++) runRpn(overheat, values);
        assert.equal(values.get("L:eng1failcount"), 0, "A stopped hot engine must not re-latch after overhaul");
        assert.equal(runRpn(failure, values).length, 0);
        runRpn(templateCode("Lovis_Engine_Failure_Integration", 2), values);
        assert.equal(values.get("A:ENG FAILED:2"), 1);
        assert.ok(instrument.eventLog.some(entry => entry.includes("ENG2 UNOWNED NATIVE FAILURE RETAINED")));
    }
});

test("overhaul retains and logs an unowned native failure on either engine", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const code = templateCode("Lovis_Engine_Failure_Integration", engine);
        values.set(`A:ENG FAILED:${engine}`, 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:BRAKE PARKING INDICATOR", 1);
        values.set("A:GENERAL ENG RPM:1", 0);
        values.set("A:GENERAL ENG RPM:2", 0);
        assert.equal(runRpn(code, values).length, 0);
        values.set("L:Lovis_Cmd_Overhaul_Eng", 1);
        instrument.checkCockpitActions(0.1);
        assert.equal(values.get("L:Lovis_Cmd_Overhaul_Eng"), 0);
        for (let tick = 0; tick < 10; tick++) assert.equal(runRpn(code, values).length, 0);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 1);
        assert.ok(!values.get(`L:Lovis_Eng${engine}_Failure_Owned`));
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine} UNOWNED NATIVE FAILURE RETAINED`)));
    }
});

test("single oil owner consumes 0.30 gal/hr healthy, doubles when worn, and stops with combustion", () => {
    const { values, instrument } = fixture();
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    values.set("L:Lovis_Wear_Eng2_Health", 70);
    for (let seconds = 0; seconds < 3600; seconds += 3) instrument.evaluateWearAndBathtub(3);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Gal") - 28.7) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Eng2_Oil_Gal") - 28.4) < 1e-8);
    const stoppedOil = values.get("L:Lovis_Eng1_Oil_Gal");
    values.set("A:GENERAL ENG COMBUSTION:1", 0);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Eng1_Oil_Gal"), stoppedOil);
});

test("sustained takeoff RPM does not wear props or clear existing squawks", () => {
    const { values, instrument } = fixture();
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG RPM:${engine}`, 2700);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
    }
    values.set("L:Lovis_Fault_Eng1", 1);
    for (let seconds = 0; seconds < 600; seconds += 3) instrument.evaluateWearAndBathtub(3);
    for (const engine of [1, 2]) {
        assert.equal(values.get(`L:Lovis_Wear_Prop${engine}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, engine === 1 ? 1 : 0);
    }
    assert.ok(!instrument.eventLog.some(entry => /PROP[12]_RPM/.test(entry)));
});

test("the existing immediate RPM threshold still affects only the overspeeding prop", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const other = engine === 1 ? 2 : 1;
        values.set(`A:GENERAL ENG RPM:${engine}`, 2755);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Wear_Prop${engine}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, 0);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2756);
        instrument.evaluateWearAndBathtub(3);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Prop${engine}_Health`) - 99.76) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Wear_Prop${other}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${other}`) || 0, 0);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`PROP${engine}_RPM:2756`)));
    }
});

test("startup and open-cowl low-power flight do not add fouling or PLG faults", () => {
    for (const [onGround, rpm, mixture, cowl, mp] of [
        [1, 750, 0.9, 2, 20],
        [0, 2000, 0.8, 3, 17]
    ]) {
        const { values, instrument } = fixture();
        values.set("A:SIM ON GROUND", onGround);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:GENERAL ENG RPM:${engine}`, rpm);
            values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, mixture);
            values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, cowl);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, mp);
            values.set(`L:Lovis_Plug_Foul_${engine}`, 39);
        }
        values.set("L:Lovis_Fault_Eng1", 65);
        for (let seconds = 0; seconds < 60; seconds += 3) instrument.evaluateWearAndBathtub(3);
        for (const engine of [1, 2]) {
            assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 39);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, engine === 1 ? 65 : 0);
        }
        assert.ok(!instrument.eventLog.some(entry => /PLG[12]_FOUL/.test(entry)));
    }
});

test("existing fouling cleanup keeps its conditions and preserves unrelated fault bits", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set(`L:Lovis_Plug_Foul_${engine}`, 50);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        values.set(`A:GENERAL ENG RPM:${engine}`, 1700);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);

        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set("A:SIM ON GROUND", 0);
        values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 3);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 17);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);

        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 18);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.75);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        values.set(`A:GENERAL ENG RPM:${engine}`, 1699);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50);
        values.set(`A:GENERAL ENG RPM:${engine}`, 1700);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 39.5);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        instrument.evaluateWearAndBathtub(6);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 18.5);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
    }
});

test("open cowls at cruise speed do not cause wear or clear existing engine squawks", () => {
    const { values, instrument } = fixture();
    values.set("A:AIRSPEED INDICATED", 150);
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 3);
    }
    values.set("L:Lovis_Fault_Eng1", 2);
    instrument.evaluateWearAndBathtub(20);
    for (const engine of [1, 2]) {
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - (100 - 0.08 * 20 / 3600)) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, engine === 1 ? 2 : 0);
    }
    assert.ok(!instrument.eventLog.some(entry => /COWL[12]_IAS/.test(entry)));

    values.set("A:RECIP ENG MANIFOLD PRESSURE:2", 36);
    values.set("A:ENG OIL TEMPERATURE:2", 20);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Fault_Eng2"), 2);
    assert.ok(instrument.eventLog.some(entry => entry.includes("ENG2_ABUSE")));
});

test("carb icing distinguishes dry precipitation state from rain, snow, and cloud", () => {
    for (const [precip, cloud, humidity, expected] of [
        [0, 0, 0, 0],
        [2, 0, 0, 0],
        [2, 0, 80, 2],
        [4, 0, 0, 4.5],
        [8, 0, 0, 4.5],
        [6, 0, 0, 4.5],
        [12, 0, 0, 4.5],
        [16, 0, 0, 0],
        [2, 1, 0, 4.5]
    ]) {
        const { values, instrument } = fixture();
        values.set("A:AMBIENT TEMPERATURE", 15);
        values.set("A:AMBIENT PRECIP STATE", precip);
        values.set("A:AMBIENT IN CLOUD", cloud);
        values.set("A:AMBIENT RELATIVE HUMIDITY", humidity);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        }
        instrument.evaluateWearAndBathtub(10);
        for (const engine of [1, 2]) {
            assert.equal(values.get(`L:Lovis_Carb_Ice_${engine}`), expected,
                `engine ${engine}, precipitation ${precip}, cloud ${cloud}, humidity ${humidity}`);
        }
    }
});

test("dry conditions preserve existing ice while carb heat clears a running engine", () => {
    const { values, instrument } = fixture();
    values.set("A:AMBIENT TEMPERATURE", 15);
    values.set("A:AMBIENT PRECIP STATE", 2);
    for (const engine of [1, 2]) {
        values.set(`L:Lovis_Carb_Ice_${engine}`, 50);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        values.set(`A:GENERAL ENG ANTI ICE POSITION:${engine}`, 100);
    }
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 25);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 50);

    values.set("A:GENERAL ENG ANTI ICE POSITION:1", 0);
    values.set("A:GENERAL ENG ANTI ICE POSITION:2", 0);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 25);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 50);
});
