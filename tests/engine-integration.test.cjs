const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { parse: parseStrictRpn, Machine: StrictRpnMachine } =
    require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");

const root = path.join(__dirname, "..");
const templates = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Engines.xml"), "utf8");
const persistence = fs.readFileSync(path.join(root, "src", "maintenance", "LovisAutomaticOwner20261122-gauge.js"), "utf8");
const shipBatteryCapacityAh = Number(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "systems.cfg"), "utf8")
    .match(/^consumer\.1\s*=.*?#Capacity:([\d.]+)/m)[1]);
const cockpits = ["dc3_interior.xml"].map(name =>
    fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8"));
const decode = text => text.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const generatorName = engine => engine === 1 ? "LH_Alternator" : "RH_Alternator";
const generatorLine = engine => engine === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line";

test("energizer and mesh sound gates use powered V2 bus voltage instead of the zero legacy reading", () => {
    const sound = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml"), "utf8");
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "systems.cfg"), "utf8");
    const busIndex = Number(cfg.match(/^bus\.(\d+)=Name:MAIN_DC_BUS\r?$/m)[1]);
    for (const event of ["eng1_starter_energizer_motor", "eng2_starter_energizer_motor", "eng1_starter_mesh", "eng2_starter_mesh"]) {
        const blocks = [...sound.matchAll(new RegExp(`<Sound\\b[^>]*WwiseEvent="${event}"[^>]*>([\\s\\S]*?)<\\/Sound>`, "g"))];
        assert.equal(blocks.length, 1, event);
        const gate = blocks[0][1].match(/<Requires SimVar="([^"]+)" Units="([^"]+)" Index="(\d+)">\s*<Range LowerBound="([^"]+)"\/>\s*<\/Requires>/);
        assert.ok(gate, `Missing voltage gate: ${event}`);
        assert.equal(gate[1], "ELECTRICAL BUS VOLTAGE", event);
        assert.equal(gate[2], "VOLTS", event);
        assert.equal(Number(gate[3]), busIndex, event);
        for (const [volts, expected] of [[0, false], [20.99, false], [21, true], [29.619949340820313, true]]) {
            const readings = new Map([
                ["ELECTRICAL MAIN BUS VOLTAGE:0", 0],
                [`ELECTRICAL BUS VOLTAGE:${busIndex}`, volts]
            ]);
            const value = readings.get(`${gate[1]}:${gate[3]}`);
            assert.ok(Number.isFinite(value), `Unknown sound voltage input: ${event}`);
            assert.equal(value >= Number(gate[4]), expected, `${event} at ${volts} V`);
        }
    }
});

function readCockpitRpn(name) {
    const variant = name.includes("retrofit") ? "retrofit" : "classic";
    const callbacks = fs.readFileSync(path.join(root, "src", "maintenance", variant + "-rpn.xml"), "utf8");
    const updates = [...callbacks.matchAll(/<Update Id="[^"]+" Frequency="(\d+)">([\s\S]*?)<\/Update>/g)];
    const native = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
    let index = 0;
    const code = native.replace(/<Update Frequency="(\d+)"> 0 <\/Update>/g, (_, frequency) => {
        const update = updates[index++];
        assert.ok(update);
        assert.equal(frequency, update[1]);
        return `<Update Frequency="${frequency}">${update[2]}</Update>`;
    });
    assert.equal(index, 4);
    return code;
}
const rpnCockpits = ["dc3_interior.xml"].map(readCockpitRpn);

function templateCode(name, engine, substitutions = {}) {
    if (name === "Lovis_Generator_Isolation") {
        substitutions.GENERATOR = `'${generatorName(engine)}'_n`;
        substitutions.GENERATOR_INDEX = String(engine);
        substitutions.LINE = `'${generatorLine(engine)}'_n`;
    }
    const body = templates.match(new RegExp(`<Template Name="${name}">([\\s\\S]*?)</Template>`));
    assert.ok(body, `Missing template ${name}`);
    const defaults = body[1].match(/<DefaultTemplateParameters>([\s\S]*?)<\/DefaultTemplateParameters>/);
    if (defaults) {
        for (const match of defaults[1].matchAll(/<([A-Z_]+)>([\s\S]*?)<\/\1>/g)) {
            if (!(match[1] in substitutions)) substitutions[match[1]] = match[2];
        }
    }
    let code = decode(body[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1])
        .replace(/#ID#/g, engine).replace(/#BUS#/g, engine + 4);
    for (const [parameter, value] of Object.entries(substitutions)) {
        code = code.replaceAll(`#${parameter}#`, decode(value));
    }
    return code;
}

test("battery cart is ground-only, disconnects in flight and requires reselection after landing", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        assert.match(cockpit, /<UseTemplate Name="Lovis_Switch_BatCart">/);
        assert.doesNotMatch(cockpit, /<UseTemplate Name="DUCKWORKS_SWITCH_BATCART_Template">/);
    }
    const code = templateCode("Lovis_Switch_BatCart", 1);
    function update(values) {
        const events = runRpn(code, values);
        for (const event of events) {
            if (event.name === "K:BATTERY2_SET") values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", event.value);
        }
        return events.filter(event => event.name === "K:BATTERY2_SET").map(event => event.value);
    }
    const values = new Map([
        ["A:SIM ON GROUND", 1], ["A:GPS GROUND SPEED", 0],
        ["L:DUCKWORKS_SWITCH_BAT_Position", 1],
        ["L:DUCKWORKS_SWITCH_BATCART_Position", 0]
    ]);
    assert.deepEqual(update(values), [1]);
    values.set("A:SIM ON GROUND", 0);
    assert.deepEqual(update(values), [0]);
    assert.equal(values.get("L:DUCKWORKS_SWITCH_BATCART_Position"), 1);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 0);
    assert.deepEqual(update(values), []);
    assert.equal(values.get("L:DUCKWORKS_SWITCH_BATCART_Position"), 1);
    values.set("A:SIM ON GROUND", 1);
    assert.deepEqual(update(values), []);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 0);
    values.set("A:GPS GROUND SPEED", 1);
    assert.deepEqual(update(values), []);
    values.set("A:GPS GROUND SPEED", 0);
    assert.deepEqual(update(values), [1]);
    values.set("L:DUCKWORKS_SWITCH_BAT_Position", 0);
    assert.deepEqual(update(values), [0]);
    values.set("L:DUCKWORKS_SWITCH_BAT_Position", 1);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 1);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1);
    assert.deepEqual(update(values), [0]);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 22);
    update(values);
    assert.equal(values.get("L:DUCKWORKS_IS_POWERED"), 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 21.99);
    update(values);
    assert.equal(values.get("L:DUCKWORKS_IS_POWERED"), 0);
    for (const ground of [0, 1]) {
        const machine = new StrictRpnMachine({"A:SIM ON GROUND": ground}).execute(parseStrictRpn(code));
        assert.deepEqual(machine.stack, []);
    }
});

test("v2 starter bridge uses the indexed bus and correct selector for each engine", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_V2_Bridge"\/>/g) || []).length, 1);
    }

    const code = templateCode("Lovis_Starter_V2_Bridge", 1);
    const strictCode = parseStrictRpn(code);
    for (const [engine, position] of [[1, 0], [2, 2]]) {
        assert.match(code, /A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n/);
        assert.doesNotMatch(code, /ELECTRICAL MAIN BUS VOLTAGE/);

        const values = new Map([
            ["L:SWITCH_Starter", position], ["L:mesh_Starter", position],
            ["L:prop0anim", engine === 1 ? 71 : 0],
            ["L:prop1anim", engine === 2 ? 71 : 0],
            ["A:GENERAL ENG COMBUSTION:1", 0], ["A:GENERAL ENG COMBUSTION:2", 0],
            ["A:GENERAL ENG STARTER:1", 0], ["A:GENERAL ENG STARTER:2", 0],
            ["A:GENERAL ENG STARTER ACTIVE:1", 0], ["A:GENERAL ENG STARTER ACTIVE:2", 0],
            ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24.8],
            ["A:ELECTRICAL MAIN BUS VOLTAGE", 0]
        ]);
        assert.deepEqual(runRpn(code, values), [{name:`K:TOGGLE_STARTER${engine}`, value:1}]);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 21.99);
        assert.deepEqual(runRpn(code, values), []);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 22);
        assert.deepEqual(runRpn(code, values), []);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24.8);
        values.set("L:mesh_Starter", 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set("L:mesh_Starter", position);
        values.set(`A:GENERAL ENG STARTER ACTIVE:${engine}`, 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(`A:GENERAL ENG STARTER ACTIVE:${engine}`, 0);
        values.set(`A:GENERAL ENG STARTER:${engine}`, 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(`A:GENERAL ENG STARTER:${engine}`, 0);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        assert.deepEqual(runRpn(code, values), []);
        const strictMachine = new StrictRpnMachine(Object.fromEntries(values)).execute(strictCode);
        assert.deepEqual(strictMachine.stack, []);
    }
});

test("starter auxiliary load follows selectors and stops at native cranking", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_Load_V2"\/>/g) || []).length, 1);
    }
    const code = parseStrictRpn(templateCode("Lovis_Starter_Load_V2", 1));
    for (const [engine, position] of [[1, 0], [2, 2]]) {
        const startup = new StrictRpnMachine({
            "L:SWITCH_Starter": position, "L:mesh_Starter": position,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
            "L:Lovis_Starter_Energizer_Mode": 2, "L:Lovis_Starter_Mesh_Load": 1
        });
        startup.execute(code);
        assert.equal(startup.get("L:Lovis_Starter_Energizer_Mode"), 0, "clear stale state on initialization");
        assert.equal(startup.get("L:Lovis_Starter_Mesh_Load"), 0);
        startup.execute(code);
        assert.equal(startup.get("L:Lovis_Starter_Energizer_Mode"), 0, "wait for neutral selectors");
        startup.set("L:SWITCH_Starter", 1);
        startup.set("L:mesh_Starter", 1);
        startup.execute(code);
        startup.set("L:SWITCH_Starter", position);
        startup.execute(code);
        assert.equal(startup.get("L:Lovis_Starter_Energizer_Mode"), 1, "arm after both selectors are neutral");
        const m = new StrictRpnMachine({
            "L:SWITCH_Starter": 1, "L:mesh_Starter": 1,
            "E:SIMULATION TIME": 100, "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 0
        });
        const tick = () => { m.execute(code); assert.deepEqual(m.stack, []); };
        const mode = () => m.get("L:Lovis_Starter_Energizer_Mode");
        const mesh = () => m.get("L:Lovis_Starter_Mesh_Load");
        tick();
        m.set("L:SWITCH_Starter", position);
        m.set("L:mesh_Starter", position);
        tick();
        assert.equal(mode(), 0, "no power, no load");
        assert.equal(mesh(), 0);
        m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
        tick();
        assert.equal(mode(), 1, "initial energizer inrush");
        assert.equal(mesh(), 1);
        m.set("E:SIMULATION TIME", 100.9);
        tick();
        assert.equal(mode(), 1);
        m.set("E:SIMULATION TIME", 101);
        tick();
        assert.equal(mode(), 2, "sustained energizing");
        m.set(`A:GENERAL ENG STARTER ACTIVE:${engine}`, 1);
        tick();
        assert.equal(mode(), 0, "native starter replaces auxiliary loads");
        assert.equal(mesh(), 0);
        m.set(`A:GENERAL ENG STARTER ACTIVE:${engine}`, 0);
        m.set("L:SWITCH_Starter", 1);
        tick();
        assert.equal(mode(), 0);
        assert.equal(mesh(), 1, "mesh-only load");
        m.set("L:mesh_Starter", 1);
        tick();
        assert.equal(mesh(), 0);
        m.set("L:SWITCH_Starter", position);
        tick();
        assert.equal(mode(), 1, "reselection restarts inrush");
        m.set("E:SIMULATION TIME", 50);
        tick();
        assert.equal(mode(), 1, "clock reset restarts inrush");
        m.set("L:mesh_Starter", 2 - position);
        m.set(`A:GENERAL ENG STARTER ACTIVE:${engine}`, 1);
        tick();
        assert.equal(mode(), 0);
        assert.equal(mesh(), 1, "the other engine's mesh selector remains independent");
        m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
        tick();
        assert.equal(mesh(), 0, "source loss clears mesh load");
    }
});

test("starter auxiliary consumers are connected to the main bus with provisional resistance curves", () => {
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "systems.cfg"), "utf8");
    for (const [curve, variable, expected] of [
        ["Starter_Energizer_Resistance", "Lovis_Starter_Energizer_Mode", [0, 200, 90]],
        ["Starter_Mesh_Resistance", "Lovis_Starter_Mesh_Load", [0, 20]]
    ]) {
        const points = cfg.match(new RegExp(`^curve\\.\\d+=Name:${curve}#Points:([^\\r\\n]+)`, "m"))[1]
            .split(",").map(point => point.split(":").map(Number));
        assert.equal(points.length, expected.length);
        for (const [index, [mode, resistance]] of points.entries()) {
            assert.equal(mode, index);
            assert.ok(Math.abs(28 / resistance - expected[index]) < 0.001);
        }
        assert.match(cfg, new RegExp(`#Resistance:\\[curve\\.${curve}\\(\\[data\\.globalvar\\(${variable}, (?:number|bool)\\)\\]\\)\\]`));
    }
    for (const name of ["Starter_Energizer", "Starter_Mesh"]) {
        assert.match(cfg, new RegExp(`^circuit\\.\\d+=Name:${name}#Type:CIRCUIT_XML#ConsumerCfg:${name}_Consumer$`, "m"));
        assert.match(cfg, new RegExp(`^line\\.\\d+=Name:${name}_Line#Connection:${name},MAIN_DC_BUS$`, "m"));
    }
});

test("V2 cold-start priming uses bus power despite zero legacy voltage and feeds the matching native mixture", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        assert.doesNotMatch(cockpit, /<UseTemplate Name="Duckworks_Ruff_Start">/);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Ruff_Start_V2">\s*<ID>([12])<\/ID>/g)]
            .map(match => Number(match[1])), [1, 2]);
    }
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Ruff_Start_V2", engine).replace("@RandomNumber500", "0");
        const values = new Map([
            ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 29.619949340820313],
            ["A:ELECTRICAL MAIN BUS VOLTAGE", 0],
            [`A:RECIP ENG PRIMER:${engine}`, 1], ["A:TOTAL AIR TEMPERATURE", 18],
            [`A:GENERAL ENG OIL TEMPERATURE:${engine}`, 29],
            [`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0],
            [`L:DUCKWORKS_RUFF_ENGINE${engine}_START`, 1],
            [`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.522971630096436],
            [`L:DUCKWORKS_OIL_TEMP_FACTOR${engine}`, 4800],
            [`L:DUCKWORKS_START_MIXTURE_FACTOR${engine}`, 0]
        ]);
        assert.deepEqual(runRpn(code, values), [{name: `K:MIXTURE${engine}_SET`, value: 120}]);
        assert.equal(values.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`), 0.025);
        assert.equal(values.has(`L:DUCKWORKS_PRIMER_COUNT_ENG${3 - engine}`), false);
        assert.doesNotMatch(code, /ELECTRICAL MAIN BUS VOLTAGE/);
    }
});

test("V2 priming retains the strict 22 V gate, primer-off behavior and cold temperature rates", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Ruff_Start_V2", engine).replace("@RandomNumber500", "0");
        for (const [volts, primer, temp, expected] of [
            [0, 1, 18, 0], [22, 1, 18, 0], [22.01, 1, 18, 0.025],
            [29.62, 0, 18, 0], [29.62, 1, 10, 0.0125],
            [29.62, 1, 0, 0.0075], [29.62, 1, -20, 0.005]
        ]) {
            const values = new Map([
                ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", volts],
                ["A:ELECTRICAL MAIN BUS VOLTAGE", 29.62],
                [`A:RECIP ENG PRIMER:${engine}`, primer],
                ["A:TOTAL AIR TEMPERATURE", temp],
                [`A:GENERAL ENG OIL TEMPERATURE:${engine}`, 29],
                [`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0],
                [`L:DUCKWORKS_MIXTURE${engine}_SET`, 0]
            ]);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`), expected);
        }
    }
});

test("fuel pressure has a single needle driver while both cockpit variants retain Duckworks updates", () => {
    const update = templates.match(/<Template Name="Lovis_Fuel_Press_Update">([\s\S]*?)<\/Template>/);
    assert.ok(update);
    assert.doesNotMatch(update[1], /<ANIM_(?:NAME|CODE)>|Name="AH_GT_Part_Anim"/);
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        assert.doesNotMatch(cockpit, /<UseTemplate Name="Duckworks_Fuel_Press_Template">/);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Fuel_Press_Update">\s*<ID>([12])<\/ID>/g)]
            .map(match => Number(match[1])), [1, 2]);
        for (const engine of [1, 2]) {
            assert.equal((cockpit.match(new RegExp(`<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>`, "g")) || []).length, 1);
        }
    }
});

test("single fuel needle preserves pre-start boost indication and Duckworks raw pressure", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        for (const engine of [1, 2]) {
            const animation = cockpit.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(animation);
            const update = parseStrictRpn(templateCode("Lovis_Fuel_Press_Update", engine));
            const needle = parseStrictRpn(animation[1].replace(/<!--[\s\S]*?-->/g, ""));
            for (const [mixture, raw, indicated] of [[0, 0, 14.5], [0.5, 7, 14.5], [0.85, 15, 15]]) {
                const machine = new StrictRpnMachine({
                    [`L:DUCKWORKS_MIXTURE${engine}_SET`]: mixture,
                    [`L:DUCKWORKS_RUFF_ENGINE${engine}_START`]: 1,
                    [`L:DUCKWORKS_FUEL${engine}_AVAILABLE`]: 0,
                    [`A:GENERAL ENG FUEL PUMP ON:${engine}`]: 1,
                    [`A:FUEL SELECTED QUANTITY:${engine}`]: 101,
                    [`A:FUEL TANK SELECTOR:${engine}`]: engine === 1 ? 19 : 20,
                    [`A:LINE CONNECTION ON:Fuel_Pump_${engine + 4}_Line`]: 1,
                    ["L:Lovis_Persistence_Ready"]: 2,
                    ["L:Lovis_Calc_Bus_Volts"]: 29.619949340820313,
                    ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS"]: 29.619949340820313
                }).execute(update).execute(update);
                assert.deepEqual(machine.stack, []);
                assert.equal(machine.get(`L:DUCKWORKS_FUEL${engine}_AVAILABLE`), 1);
                assert.equal(machine.get(`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`), raw);
                machine.execute(needle);
                assert.deepEqual(machine.stack, [indicated]);
                assert.equal(machine.get(`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`), raw);
                assert.deepEqual(machine.events, []);
            }
        }
    }
});

test("running boost indication adds 2.5 PSI without changing the engine-off or unboosted indication", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = readCockpitRpn(name);
        for (const engine of [1, 2]) {
            const animation = cockpit.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(animation);
            const code = decode(animation[1].replace(/<!--[\s\S]*?-->/g, "")) + " (>L:Test_FuelPressure, number)";
            for (const [combustion, boost, raw, expected] of [
                [1, 1, 15.5, 18], [1, 0, 15.5, 15.5], [0, 1, 7, 14.5]
            ]) {
                const values = new Map([
                    [`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`, raw],
                    [`A:GENERAL ENG COMBUSTION:${engine}`, combustion],
                    [`A:GENERAL ENG FUEL PUMP ON:${engine}`, boost],
                    [`A:FUEL TANK SELECTOR:${engine}`, 1],
                    [`A:FUEL SELECTED QUANTITY:${engine}`, 101],
                    [`A:LINE CONNECTION ON:Fuel_Pump_${engine + 4}_Line`, 1],
                    ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Calc_Bus_Volts", 28]
                ]);
                runRpn(code, values);
                assert.equal(values.get("L:Test_FuelPressure"), expected, `${name}, engine ${engine}`);
                assert.equal(values.get(`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`), raw);
            }
        }
    }
});

test("fuel boost indication requires fuel in the selected tank", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        for (const engine of [1, 2]) {
            const animation = cockpit.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(animation);
            const needle = parseStrictRpn(animation[1].replace(/<!--[\s\S]*?-->/g, ""));
            for (const failedPump of [0, 1]) for (const customBoost of [0, 1]) {
                for (const [quantity, combustion, raw, normalExpected] of [
                    [0, 0, 0, 0], [0, 0, 7, 7], [0, 1, 15.5, 15.5],
                    [0.001, 0, 0, 14.5], [0.001, 1, 15.5, 18]
                ]) {
                    const machine = new StrictRpnMachine({
                        [`L:Lovis_Fail_EngFPump${engine}`]: failedPump,
                        [`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`]: raw,
                        [`A:GENERAL ENG COMBUSTION:${engine}`]: combustion,
                        [`A:GENERAL ENG FUEL PUMP ON:${engine}`]: customBoost ? 0 : 1,
                        [`L:Duckworks_Switch_Fuel_Pump_${engine}`]: customBoost,
                        [`A:FUEL TANK SELECTOR:${engine}`]: 7,
                        [`A:FUEL SELECTED QUANTITY:${engine}`]: quantity,
                        [`A:LINE CONNECTION ON:Fuel_Pump_${engine + 4}_Line`]: 1,
                        ["L:Lovis_Persistence_Ready"]: 2,
                        ["L:Lovis_Calc_Bus_Volts"]: 29.62
                    }).execute(needle);
                    const expected = failedPump ? (quantity > 0 ? 12.5 : 0) : normalExpected;
                    assert.deepEqual(machine.stack, [expected],
                        `${name}, engine ${engine}, failed pump ${failedPump}, custom boost ${customBoost}, quantity ${quantity}`);
                    assert.equal(machine.get(`L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM`), raw);
                    assert.deepEqual(machine.events, []);
                }
            }
        }
    }
});

test("Classic low-voltage circuit isolation owns and safely restores only its own connections", () => {
    const body = templates.match(/<Template Name="Lovis_Low_Voltage_Circuit">([\s\S]*?)<\/Template>/);
    assert.ok(body);
    const update = decode(body[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const classic = cockpits[0];
    const retrofit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", "dc3_interior_retrofit.xml"), "utf8");
    const cases = [
        [3, "Starter_1_Line", 15.5, 1], [4, "Starter_2_Line", 15.5, 1],
        [5, "Fuel_Pump_5_Line", 14.5, 0], [6, "Fuel_Pump_6_Line", 14.5, 0],
        [28, "Avionics_1_Line", 18.5, 0], [31, "XPNDR_Line", 18.5, 0],
        [32, "Marker_Position_Line", 18.5, 0], [33, "NAV1_Line", 18.5, 0],
        [34, "COM1_Line", 18.5, 0], [35, "NAV2_Line", 18.5, 0],
        [36, "COM2_Line", 18.5, 0], [37, "NAV3_Line", 18.5, 0],
        [38, "COM3_Line", 18.5, 0], [41, "ADF_DME_Line", 18.5, 0],
        [42, "Audio_Line", 18.5, 0]
    ];
    assert.equal((classic.match(/<UseTemplate Name="Lovis_Low_Voltage_Circuit">/g) || []).length, cases.length);
    assert.equal((retrofit.match(/<UseTemplate Name="Lovis_Low_Voltage_Circuit">/g) || []).length, cases.length);
    for (const [id, line, threshold, groundOnly] of cases) {
        assert.match(classic, new RegExp(
            `<ID>${id}</ID><LINE>'${line}'_n</LINE><DROP_VOLTS>${threshold}</DROP_VOLTS>` +
            (groundOnly ? `<GROUND_ONLY>1</GROUND_ONLY>` : "")));
        assert.match(retrofit, new RegExp(
            `<ID>${id}</ID><LINE>'${line}'_n</LINE><DROP_VOLTS>${threshold}</DROP_VOLTS>` +
            (groundOnly ? `<GROUND_ONLY>1</GROUND_ONLY>` : "")));
        const code = update.replaceAll("#ID#", String(id)).replaceAll("#LINE#", `'${line}'_n`)
            .replaceAll("#DROP_VOLTS#", String(threshold)).replaceAll("#GROUND_ONLY#", String(groundOnly));
        const connection = `A:LINE CONNECTION ON:${line}`;
        const state = `L:1:Lovis_LowVolt_${id}_State`;
        const values = new Map([
            ["E:SIMULATION TIME", 100], ["L:Lovis_Electrical_Update_Time", 100],
            ["L:Lovis_Persistence_Ready", 2], ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24],
            ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1], ["A:SIM ON GROUND", 1],
            ["L:Lovis_Electrical_Sampled_Ship", 1], ["L:Lovis_Electrical_Sampled_Bus_Powered", 1],
            ["L:Lovis_Calc_Bus_Volts", threshold + .001], [connection, 1]
        ]);
        const tick = () => runRpn(code, values);
        assert.deepEqual(tick(), []);
        values.set("L:Lovis_Calc_Bus_Volts", 0);
        values.set("L:Lovis_Electrical_Sampled_Ship", 0);
        values.set("L:Lovis_Electrical_Sampled_Bus_Powered", 0);
        assert.deepEqual(tick(), [], "SHIP power-up must not trip on an off-state voltage sample");
        values.set("L:Lovis_Electrical_Sampled_Ship", 1);
        assert.deepEqual(tick(), [], "wait for a powered-bus voltage sample");
        values.set("L:Lovis_Electrical_Sampled_Bus_Powered", 1);
        assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}],
            "a genuine zero-voltage powered sample still trips");
        values.set(state, 0);
        values.set("L:Lovis_Calc_Bus_Volts", threshold + .001);
        values.set("L:Lovis_Calc_Bus_Volts", threshold);
        assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}]);
        assert.equal(values.get(state), 1);
        assert.deepEqual(tick(), [], "never repeat an unacknowledged toggle");
        values.set(connection, 0);
        assert.deepEqual(tick(), []);
        assert.equal(values.get(state), 2);
        values.set("L:Lovis_Calc_Bus_Volts", 25.4);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
        assert.deepEqual(tick(), [], "open-circuit recovery must not cause oscillation");
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28.5);
        values.set("L:Lovis_Calc_Bus_Volts", 28.5);
        assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}]);
        assert.deepEqual(tick(), []);
        values.set(connection, 1);
        tick();
        assert.equal(values.get(state), 0);
        values.set("L:Lovis_Calc_Bus_Volts", threshold - 1);
        tick();
        values.set("L:Lovis_Persistence_Ready", 0);
        values.set(connection, 0);
        tick();
        assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}]);
        values.set(connection, 1);
        tick();
        assert.equal(values.get(state), 0);
        values.set("L:Lovis_Persistence_Ready", 2);
        values.set("E:SIMULATION TIME", 103);
        assert.deepEqual(tick(), [], "stale modeled voltage must not isolate a circuit");
        values.set("L:Lovis_Electrical_Update_Time", 103);
        tick();
        values.set(connection, 0);
        tick();
        values.set("E:SIMULATION TIME", 106);
        assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}]);
        values.set(connection, 1);
        tick();
        values.set("E:SIMULATION TIME", 103);
        values.set(connection, 0);
        assert.deepEqual(tick(), [], "never own a pre-existing open connection");
        values.set(connection, 1);
        tick();
        values.set(connection, 0);
        tick();
        values.set(connection, 1);
        tick();
        assert.equal(values.get(state), 4, "external closure relinquishes ownership");
        assert.deepEqual(tick(), []);
        if (groundOnly) {
            values.set(state, 0);
            values.set("A:SIM ON GROUND", 0);
            assert.deepEqual(tick(), [], "airborne windmilling starts retain native behavior");
            values.set(state, 2);
            values.set(connection, 0);
            assert.deepEqual(tick(), [{name:"K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value:line}]);
        }
    }
});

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
    const registers = new Map();
    const pop = () => {
        assert.ok(stack.length, "RPN stack underflow");
        return stack.pop();
    };
    const binary = {
        "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b,
        "/": (a, b) => a / b, "%": (a, b) => a % b, "min": Math.min, "max": Math.max,
        ">": (a, b) => Number(a > b), "<": (a, b) => Number(a < b),
        ">=": (a, b) => Number(a >= b), "<=": (a, b) => Number(a <= b),
        "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b),
        "|": (a, b) => a | b,
        "and": (a, b) => Number(Boolean(a) && Boolean(b)),
        "or": (a, b) => Number(Boolean(a) || Boolean(b)),
        "||": (a, b) => Number(Boolean(a) || Boolean(b)),
        "&&": (a, b) => Number(Boolean(a) && Boolean(b))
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
                        if (name.startsWith("K:2:")) {
                            events.push({ name: name.replace("K:2:", "K:"), parameters: [value, pop()] });
                            continue;
                        }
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
                    assert.match(variable, /^[ALE]:/);
                    const namedComponent = variable.match(/^(.*):'([^']+)'_n$/);
                    const normalizedVariable = namedComponent
                        ? `${namedComponent[1]}:${namedComponent[2]}` : variable;
                    if (normalizedVariable.startsWith("A:1:")) {
                        stack.push(values.get(`A:${variable.slice(4)}:${pop()}`) || 0);
                    } else {
                        stack.push(values.get(normalizedVariable) || 0);
                    }
                }
            } else if (token === "!") {
                stack.push(Number(!pop()));
            } else if (token === "++") {
                stack.push(pop() + 1);
            } else if (token === "--") {
                stack.push(pop() - 1);
            } else if (token === "flr") {
                stack.push(Math.floor(pop()));
            } else if (token === "abs") {
                stack.push(Math.abs(pop()));
            } else if (/^s(?:p)?\d+$/.test(token)) {
                registers.set(token.replace(/^sp?/, ""), pop());
            } else if (/^l\d+$/.test(token)) {
                assert.ok(registers.has(token.slice(1)), `Unset RPN register ${token}`);
                stack.push(registers.get(token.slice(1)));
            } else if (Object.hasOwn(binary, token)) {
                const b = pop(), a = pop();
                stack.push(binary[token](a, b));
            } else if (/^'[^']+'_n$/.test(token)) {
                stack.push(token.slice(1, -3));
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

function fixture(random = () => 1) {
    const values = new Map();
    let Instrument;
    const math = Object.create(Math);
    math.random = random;
    const key = name => name.startsWith("L:") || name.startsWith("A:") ? name : "A:" + name;
    vm.runInNewContext(persistence, {
        BaseInstrument: class { Update() {} },
        window: {},
        Math: math,
        registerInstrument: (_name, constructor) => { Instrument = constructor; },
        SimVar: {
            GetSimVarValue: name => values.get(key(name)) || 0,
            SetSimVarValue: (name, _unit, value) => values.set(key(name), value)
        }
    });
    const instrument = new Instrument();
    instrument.aircraftVariant = "classic";
    instrument._automaticOwner = {
        meta: { classicShipBatteryCapacityAh: shipBatteryCapacityAh },
        get: name => values.get(key(name)) || 0,
        set: (name, _unit, value) => values.set(key(name), value),
        log: () => {}
    };
    instrument.querySelector = () => null;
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
            assert.equal(writes.length, 0, "Native XML must not compete with the maintenance owner");
        }
    }
});

test("hydraulic gauge and sight glass display system pressure and estimated reservoir in both cockpits", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const bodies = [...source.matchAll(/<ANIM_NAME>GAUGE_ndl_total_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/g)];
        assert.equal(bodies.length, 1, `${name}: exactly one pressure animation is required`);
        assert.doesNotMatch(bodies[0][1], /<!--/, `${name}: inline comments truncate the RPN`);
        const code = decode(bodies[0][1]) + " (>L:Test_Hydraulic_Animation, number)";
        for (const [pressure, expected] of [[0, 0], [250, 25], [700, 70], [925, 92.5]]) {
            const values = new Map([["L:Lovis_Hyd_Display_Pressure_Psi", pressure]]);
            assert.deepEqual(runRpn(code, values), []);
            assert.ok(Math.abs(values.get("L:Test_Hydraulic_Animation") - expected) < 1e-8, name);
        }
        const sight = source.match(/<ANIM_NAME>hydsightball_anim<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(sight, name);
        const sightCode = decode(sight[1]) + " (>L:Test_Hydraulic_Sight, number)";
        for (const [fluid, expected] of [[100, 0], [70, 30], [10, 90], [0, 100]]) {
            const values = new Map([["L:Lovis_Hyd_Effective_Reservoir_Pct", fluid]]);
            assert.deepEqual(runRpn(sightCode, values), []);
            assert.equal(values.get("L:Test_Hydraulic_Sight"), expected, name);
        }
    }
});

test("sight-glass test override previews quantities only while parked and expires automatically", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const sight = source.match(/<ANIM_NAME>hydsightball_anim<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        const code = decode(sight[1]) + " (>L:Test_Hydraulic_Sight, number)";
        const baseline = [
            ["L:Lovis_Hyd_Reservoir_Pct", 80], ["L:Lovis_Hyd_Effective_Reservoir_Pct", 60], ["L:Lovis_Hyd_SightTest_Enabled", 1],
            ["L:Lovis_Hyd_SightTest_Start", 100], ["E:ABSOLUTE TIME", 100],
            ["A:SIM ON GROUND", 1], ["A:BRAKE PARKING POSITION", 1],
            ["A:GENERAL ENG RPM:1", 0], ["A:GENERAL ENG RPM:2", 0]
        ];
        for (const quarts of [10, 7]) {
            const values = new Map([...baseline, ["L:Lovis_Hyd_SightTest_Reservoir_Pct", quarts / 13 * 100]]);
            assert.deepEqual(runRpn(code, values), []);
            assert.ok(Math.abs(values.get("L:Test_Hydraulic_Sight") - (100 - quarts / 13 * 100)) < 1e-8);
            assert.equal(values.get("L:Lovis_Hyd_Reservoir_Pct"), 80, "test does not overwrite native quantity");
            assert.equal(values.get("L:Lovis_Hyd_Effective_Reservoir_Pct"), 60, "test does not overwrite estimated quantity");
        }
        for (const [key, value] of [
            ["L:Lovis_Hyd_SightTest_Enabled", 0], ["A:SIM ON GROUND", 0],
            ["A:BRAKE PARKING POSITION", 0], ["A:GENERAL ENG RPM:1", 11],
            ["A:GENERAL ENG RPM:2", 11], ["E:ABSOLUTE TIME", 130],
            ["E:ABSOLUTE TIME", 99]
        ]) {
            const values = new Map([...baseline, ["L:Lovis_Hyd_SightTest_Reservoir_Pct", 100], [key, value]]);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get("L:Test_Hydraulic_Sight"), 40, `${name}: ${key}=${value}`);
        }
    }
});

test("Classic passenger sight ball preserves servicing poses and extends to the reserve mark", () => {
    const directory = path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.PaxLeftDoor");
    const model = JSON.parse(fs.readFileSync(path.join(directory, "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    const animation = model.animations.find(item => item.name === "Lovis_Hyd_SightBall");
    assert.ok(animation, "extended animation is present");
    assert.equal(animation.channels.length, 1);
    const channel = animation.channels[0];
    assert.equal(model.nodes[channel.target.node].name, "HydSightBall");
    assert.equal(channel.target.path, "translation");
    assert.ok(!model.animations.some(item => item.name === "hydsightball_anim"),
        "stock animation must not also drive the ball");
    const sampler = animation.samplers[channel.sampler];
    function bytes(accessorIndex, size) {
        const accessor = model.accessors[accessorIndex];
        const view = model.bufferViews[accessor.bufferView];
        const data = fs.readFileSync(path.join(directory, model.buffers[view.buffer].uri));
        const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
        return data.subarray(offset, offset + accessor.count * size);
    }
    const times = bytes(sampler.input, 4);
    const positions = bytes(sampler.output, 12);
    const originalTimes = bytes(394, 4);
    const originalPositions = bytes(395, 12);
    assert.deepEqual(times.subarray(0, originalTimes.length), originalTimes);
    assert.deepEqual(positions.subarray(0, originalPositions.length), originalPositions);
    const xml = fs.readFileSync(path.join(directory, "dc3PAXL_interior.xml"), "utf8");
    const block = xml.match(/<ANIM_NAME>Lovis_Hyd_SightBall<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>\s*<ANIM_LENGTH>(\d+)<\/ANIM_LENGTH>/);
    assert.ok(block);
    const length = Number(block[2]);
    assert.equal(length + 1, model.accessors[sampler.input].count);
    assert.ok(Math.abs(times.readFloatLE(length * 4) - length / 30) < 1e-6);
    const code = decode(block[1]) + " (>L:Test_SightFrame, number)";
    function frame(quarts, overrides = []) {
        const values = new Map([
            ["L:Lovis_Hyd_Effective_Reservoir_Pct", quarts / 13 * 100],
            ["L:Lovis_Hyd_SightTest_Enabled", 0], ...overrides
        ]);
        assert.deepEqual(runRpn(code, values), []);
        return values.get("L:Test_SightFrame");
    }
    assert.equal(frame(10), 0, "10 qt uses the verified top-arrow pose");
    assert.equal(frame(7), 60, "7 qt uses the verified middle-arrow pose");
    assert.equal(frame(3), length, "reserve quantity reaches the extended lower endpoint");
    assert.equal(frame(0), length, "empty stays within visible travel");
    assert.equal(frame(13), 0, "headroom does not lift the ball outside the glass");
    assert.ok(positions.readFloatLE(length * 12 + 4) < originalPositions.readFloatLE(60 * 12 + 4) - 0.1,
        "reserve pose extends substantially below the old middle-arrow endpoint");
    function minimumMeshY(nodeIndex, translationY) {
        const node = model.nodes[nodeIndex];
        const primitive = model.meshes[node.mesh].primitives[0];
        const accessor = model.accessors[primitive.attributes.POSITION];
        const view = model.bufferViews[accessor.bufferView];
        const data = fs.readFileSync(path.join(directory, model.buffers[view.buffer].uri));
        const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
        const [qx, qy, qz, qw] = node.rotation;
        let minimum = Infinity;
        for (let i = 0; i < accessor.count; i++) {
            const start = offset + i * (view.byteStride || 12);
            const [x, y, z] = [0, 1, 2].map(axis =>
                data.readFloatLE(start + axis * 4) * (node.scale?.[axis] ?? 1));
            const tx = 2 * (qy * z - qz * y);
            const ty = 2 * (qz * x - qx * z);
            const tz = 2 * (qx * y - qy * x);
            minimum = Math.min(minimum, y + qw * ty + qz * tx - qx * tz + translationY);
        }
        return minimum;
    }
    const glassNode = model.nodes.findIndex(node => node.name === "sightglass");
    const glassBottom = minimumMeshY(glassNode, model.nodes[glassNode].translation[1]);
    const ballBottom = minimumMeshY(channel.target.node, positions.readFloatLE(length * 12 + 4));
    assert.ok(ballBottom >= glassBottom - 1e-5, "extended ball remains inside the transparent glass");
    let previous = -1;
    for (const quarts of [10, 9, 8, 7, 6, 5, 4, 3, 0]) {
        const current = frame(quarts);
        assert.ok(current >= previous && current >= 0 && current <= length);
        previous = current;
    }
    const preview = [
        ["L:Lovis_Hyd_SightTest_Enabled", 1], ["L:Lovis_Hyd_SightTest_Reservoir_Pct", 10 / 13 * 100],
        ["L:Lovis_Hyd_SightTest_Start", 100], ["E:ABSOLUTE TIME", 100],
        ["A:SIM ON GROUND", 1], ["A:BRAKE PARKING POSITION", 1],
        ["A:GENERAL ENG RPM:1", 0], ["A:GENERAL ENG RPM:2", 0]
    ];
    assert.equal(frame(7, preview), 0, "preview changes only the indicated quantity");
    for (const pair of [
        ["A:SIM ON GROUND", 0], ["A:BRAKE PARKING POSITION", 0],
        ["A:GENERAL ENG RPM:1", 11], ["A:GENERAL ENG RPM:2", 11],
        ["E:ABSOLUTE TIME", 130], ["E:ABSOLUTE TIME", 99]
    ]) {
        assert.equal(frame(7, [...preview, pair]), 60, "unsafe or expired preview uses actual quantity");
    }
});

test("hydraulic display adds bounded movement dips without changing native or autopilot pressure", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const shared = xml.match(/<Template Name="Lovis_Shared_Hydraulic_Pressure">([\s\S]*?)<\/Template>/);
    const update = shared[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    const block = update.match(/\(A:HYDRAULIC ACTUATOR PRESSURE:[\s\S]*?\(&gt;L:Lovis_Hyd_Display_Pressure_Psi, number\)/);
    assert.ok(block);
    const code = decode(block[0]);
    const values = new Map([
        ["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 850],
        ["E:SIMULATION TIME", 100],
        ["A:GEAR LEFT POSITION", 100], ["A:GEAR RIGHT POSITION", 100],
        ["A:TRAILING EDGE FLAPS LEFT PERCENT", 0], ["A:TRAILING EDGE FLAPS RIGHT PERCENT", 0]
    ]);
    function tick(seconds, gear, flap) {
        values.set("E:SIMULATION TIME", seconds);
        values.set("A:GEAR LEFT POSITION", gear);
        values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", flap);
        assert.deepEqual(runRpn(code, values), []);
        assert.equal(values.get("L:Lovis_Hyd_System_Pressure_Psi"), 850);
    }
    tick(100, 100, 0);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 850);
    for (let i = 1; i <= 15; i++) tick(100 + i / 10, 100 - i, 0);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 760, "90 PSI gear indication dip");
    for (let i = 1; i <= 25; i++) tick(101.5 + i / 10, 85, 0);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 850, "display recovers when movement stops");
    for (let i = 1; i <= 10; i++) tick(104 + i / 10, 85, i);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 800, "50 PSI flap indication dip");
    for (let i = 1; i <= 15; i++) tick(105 + i / 10, 85 - i, 10 + i);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 710, "simultaneous movement is bounded");
    values.set("A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 200);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Hyd_System_Pressure_Psi"), 200);
    assert.equal(values.get("L:Lovis_Hyd_Display_Pressure_Psi"), 150, "dip is limited at low pressure");
    values.set("A:GEAR RIGHT POSITION", 50);
    values.set("E:SIMULATION TIME", 100);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Hyd_Display_Dip"), 140, "backwards time cannot advance the dip");
    const rightOnly = new Map([
        ["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 850],
        ["E:SIMULATION TIME", 200], ["A:GEAR RIGHT POSITION", 100]
    ]);
    runRpn(code, rightOnly);
    for (let i = 1; i <= 15; i++) {
        rightOnly.set("E:SIMULATION TIME", 200 + i / 10);
        rightOnly.set("A:GEAR RIGHT POSITION", 100 - i);
        runRpn(code, rightOnly);
    }
    assert.equal(rightOnly.get("L:Lovis_Hyd_Display_Pressure_Psi"), 760, "right gear movement is detected");
    for (let i = 1; i <= 25; i++) {
        rightOnly.set("E:SIMULATION TIME", 201.5 + i / 10);
        runRpn(code, rightOnly);
    }
    for (let i = 1; i <= 10; i++) {
        rightOnly.set("E:SIMULATION TIME", 204 + i / 10);
        rightOnly.set("A:TRAILING EDGE FLAPS RIGHT PERCENT", i);
        runRpn(code, rightOnly);
    }
    assert.equal(rightOnly.get("L:Lovis_Hyd_Display_Pressure_Psi"), 800, "right flap movement is detected");
    const cockpit = readCockpitRpn("dc3_interior.xml");
    assert.match(cockpit, /\(L:Lovis_Hyd_System_Pressure_Psi, number\) 650 &lt;/);
    assert.doesNotMatch(cockpit, /\(L:Lovis_Hyd_Display_Pressure_Psi, number\) 650 &lt;/);
});

test("gear lights require both main gear down and remain red throughout transit and retraction", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = readCockpitRpn(name);
        const codes = new Map();
        for (const node of ["gear_green_on", "gear_green_off", "gear_red_on", "gear_red_off"]) {
            const block = cockpit.match(new RegExp(`<NODE_ID>${node}<\\/NODE_ID>\\s*<VISIBILITY_CODE>([\\s\\S]*?)<\\/VISIBILITY_CODE>`));
            assert.ok(block, `${name}: ${node}`);
            codes.set(node, decode(block[1]));
        }
        for (const [left, right, safe] of [
            [100, 100, true], [100, 99.99, false], [99.99, 100, false],
            [100, 0, false], [0, 100, false], [50, 50, false], [0, 0, false]
        ]) {
            for (const power of [0, 1]) {
                const values = new Map([
                    ["A:GEAR LEFT POSITION", left], ["A:GEAR RIGHT POSITION", right],
                    ["L:powercheck", power]
                ]);
                for (const [node, expected] of [
                    ["gear_green_on", power === 1 && safe],
                    ["gear_green_off", power === 0 || !safe],
                    ["gear_red_on", power === 1 && !safe],
                    ["gear_red_off", power === 0 || safe]
                ]) {
                    runRpn(codes.get(node) + " (>L:Test_GearLight, bool)", values);
                    assert.equal(Boolean(values.get("L:Test_GearLight")), expected,
                        `${name}: ${node}, left=${left}, right=${right}, power=${power}`);
                }
            }
        }
    }
});

test("Classic passenger cockpit assigns each hydraulic needle its own animation", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3",
        "model.PaxLeftDoor", "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    function target(name) {
        const animation = model.animations.filter(item => item.name === name);
        assert.equal(animation.length, 1, name);
        assert.equal(animation[0].channels.length, 1, name);
        return model.nodes[animation[0].channels[0].target.node];
    }
    const system = target("GAUGE_ndl_total_HydPress");
    const gear = target("Lovis_Gear_HydPress");
    assert.equal(system.name, "PRESSURENEEDLEB");
    assert.equal(gear.name, "GAUGE_ndl_total_HydPress");
    assert.notEqual(system.mesh, gear.mesh);
    const cockpit = readCockpitRpn("dc3_interior.xml");
    const gearCode = decode(cockpit.match(/<ANIM_NAME>Lovis_Gear_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
    const values = new Map([["L:Lovis_Hyd_GearDownLine_Psi", 750]]);
    runRpn(gearCode + " (>L:Test_GearAnimation, number)", values);
    assert.equal(values.get("L:Test_GearAnimation"), 75);
});

test("Classic passenger gear handle has an independent neutral gate pose", () => {
    const directory = path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.PaxLeftDoor");
    const model = JSON.parse(fs.readFileSync(path.join(directory, "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    const animation = name => {
        const found = model.animations.filter(item => item.name === name);
        assert.equal(found.length, 1, name);
        assert.equal(found[0].channels.length, 1, name);
        return found[0];
    };
    const lever = animation("LANDING_GEAR_Lever_Gear");
    const gate = animation("Lovis_Gear_Handle_Gate");
    assert.equal(model.nodes[lever.channels[0].target.node].name, "gearselectorhub");
    assert.equal(model.nodes[gate.channels[0].target.node].name, "C47_gearlever_handle");

    const xml = fs.readFileSync(path.join(directory, "dc3PAXL_interior.xml"), "utf8");
    const code = decode(xml.match(/<ANIM_NAME>Lovis_Gear_Handle_Gate<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
    for (const [selector, expected] of [[0, 100], [1, 0], [2, 100]]) {
        const values = new Map([["L:Lovis_GearSelector", selector]]);
        runRpn(code + " (>L:Test_GateAnimation, number)", values);
        assert.equal(values.get("L:Test_GateAnimation"), expected, `selector=${selector}`);
    }
});

test("Classic gear selector traps down-line pressure in neutral and follows native gear commands", () => {
    const hydraulics = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const selector = hydraulics.match(/<Template Name="Lovis_Landing_Gear_Selector">([\s\S]*?)<\/Template>/);
    assert.ok(selector);
    const update = decode(selector[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const up = decode(selector[1].match(/<UP_CODE>([\s\S]*?)<\/UP_CODE>/)[1]);
    const down = decode(selector[1].match(/<DOWN_CODE>([\s\S]*?)<\/DOWN_CODE>/)[1]);
    const cockpit = readCockpitRpn("dc3_interior.xml");
    assert.match(cockpit, /<Component ID="LANDING_GEAR_Lever_Gear">\s*<UseTemplate Name="Lovis_Landing_Gear_Selector"\/>\s*<\/Component>/);
    assert.doesNotMatch(cockpit, /<UseTemplate Name="ASOBO_LANDING_GEAR_Lever_Gear_Template"\/>/);
    for (const [component, visible] of [["gearleverhider", 1], ["gearleverhider_on", 0]]) {
        const body = cockpit.match(new RegExp(`<Component ID="${component}"[\\s\\S]*?<\\/Component>`));
        assert.ok(body);
        assert.match(body[0], new RegExp(`<VISIBILITY_CODE>${visible}<\\/VISIBILITY_CODE>`));
    }

    const values = new Map([
        ["A:GEAR HANDLE POSITION", 1],
        ["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 850],
        ["E:SIMULATION TIME", 100],
        ["L:Lovis_Hyd_Display_Pressure_Psi", 850]
    ]);
    const tick = () => runRpn(update, values);
    const pressure = () => values.get("L:Lovis_Hyd_GearDownLine_Psi");
    tick();
    assert.equal(values.get("L:Lovis_GearSelector"), 1);
    assert.equal(pressure(), 850);
    assert.deepEqual(runRpn(down, values), [{ name: "K:GEAR_SET", value: 1 }]);
    assert.deepEqual(runRpn(up, values), []);
    assert.equal(values.get("L:Lovis_GearSelector"), 1);
    values.set("L:Lovis_Hyd_Display_Pressure_Psi", 500);
    tick();
    assert.equal(pressure(), 850, "neutral traps down-line pressure");
    assert.deepEqual(runRpn(down, values), [{ name: "K:GEAR_SET", value: 1 }]);
    tick();
    assert.equal(pressure(), 500, "down reconnects the line to system pressure");
    runRpn(up, values);
    assert.deepEqual(runRpn(up, values), [], "locked latch blocks cockpit UP");
    assert.equal(values.get("L:Lovis_GearSelector"), 1);
    values.set("L:DC3_Gear_latch", 1);
    assert.deepEqual(runRpn(up, values), [{ name: "K:GEAR_SET", value: 0 }]);
    tick();
    assert.equal(pressure(), 0, "up relieves the down line");
    runRpn(down, values);
    values.set("A:GEAR HANDLE POSITION", 0);
    tick();
    assert.equal(values.get("L:Lovis_GearSelector"), 1, "late native acknowledgement preserves neutral");
    assert.equal(pressure(), 0);
    values.set("A:GEAR HANDLE POSITION", 1);
    tick();
    assert.equal(values.get("L:Lovis_GearSelector"), 2, "external gear command selects down");
    assert.equal(pressure(), 500);

    runRpn(up, values);
    runRpn(up, values);
    values.set("E:SIMULATION TIME", 102);
    tick();
    assert.equal(values.get("L:Lovis_GearSelector"), 2, "a rejected command restores the native selector");
    assert.equal(pressure(), 500);
    const airborne = new Map([["A:GEAR HANDLE POSITION", 0], ["L:Lovis_Hyd_Display_Pressure_Psi", 850]]);
    runRpn(update, airborne);
    assert.equal(airborne.get("L:Lovis_GearSelector"), 1);
    assert.equal(airborne.get("L:Lovis_Hyd_GearDownLine_Psi"), 0);
});

test("Classic selector isolates gear feed and return in neutral and reconnects in either direction", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const selector = xml.match(/<Template Name="Lovis_Landing_Gear_Selector">([\s\S]*?)<\/Template>/);
    const code = decode(selector[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([
        ["A:GEAR HANDLE POSITION", 1], ["L:Lovis_GearSelector_Initialized", 1],
        ["L:Lovis_GearSelector_PreviousHandle", 1], ["L:Lovis_GearSelector", 1],
        ["A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 1],
        ["A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1]
    ]);
    assert.deepEqual(runRpn(code, values), [
        { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearSelectorValve" },
        { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearReturnValve" }
    ]);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 0);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 0);
    assert.deepEqual(runRpn(code, values), []);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1);
    assert.deepEqual(runRpn(code, values), [{ name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearReturnValve" }]);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 0);
    for (const [selectorValue, nativeHandle] of [[0, 0], [2, 1]]) {
        values.set("L:Lovis_GearSelector", selectorValue);
        values.set("A:GEAR HANDLE POSITION", nativeHandle);
        values.set("L:Lovis_GearSelector_PreviousHandle", nativeHandle);
        assert.deepEqual(runRpn(code, values), [
            { name: "K:HYDRAULIC_VALVE_OPEN", value: "GearSelectorValve" },
            { name: "K:HYDRAULIC_VALVE_OPEN", value: "GearReturnValve" }
        ]);
        values.set("A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 1);
        values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set("A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 0);
        values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 0);
    }
});

test("Classic selector starts neutral without commanding either native gear position", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const selector = xml.match(/<Template Name="Lovis_Landing_Gear_Selector">([\s\S]*?)<\/Template>/);
    const code = decode(selector[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    for (const [handle, expectedPressure] of [[0, 0], [1, 850]]) {
        const values = new Map([
            ["A:GEAR HANDLE POSITION", handle],
            ["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 850],
            ["A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 1],
            ["A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1]
        ]);
        assert.deepEqual(runRpn(code, values), [
            { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearSelectorValve" },
            { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearReturnValve" }
        ]);
        assert.equal(values.get("L:Lovis_GearSelector"), 1);
        assert.equal(values.get("L:Lovis_GearSelector_PreviousHandle"), handle);
        assert.equal(values.get("L:Lovis_Hyd_GearDownLine_Psi"), expectedPressure);
        assert.equal(values.get("A:GEAR HANDLE POSITION"), handle);
    }
});

test("Classic generator control isolates and restores only an acknowledged owned line", () => {
    const maintenance = fs.readFileSync(path.join(root, "src", "maintenance", "classic-rpn.xml"), "utf8")
        .match(/<Update Id="maintenance"[^>]*>([\s\S]*?)<\/Update>/);
    assert.ok(maintenance);
    for (const applied of [0, 1]) {
        const values = new Map([["L:Lovis_Persistence_Ready", 2],
            ["L:Lovis_Fail_Gen1", 1 - applied], ["L:Lovis_Fail_Gen1_Applied", applied]]);
        assert.deepEqual(runRpn(decode(maintenance[1]), values), [],
            "Legacy markers must never toggle an unknown native failure");
        assert.equal(values.get("L:Lovis_Fail_Gen1"), 1 - applied);
        assert.equal(values.get("L:Lovis_Fail_Gen1_Applied"), 0);
    }
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Generator_Isolation", engine);
        const line = `A:LINE CONNECTION ON:${generatorLine(engine)}`;
        const state = `L:1:Lovis_Gen${engine}_Isolation_State`;
        const failure = `L:Lovis_Fail_Gen${engine}`;
        const relay = `L:Lovis_Gen${engine}_Relay_Tripped`;
        const event = { name: "K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value: generatorLine(engine) };
        for (const trigger of [failure, relay]) {
            const values = new Map([["L:Lovis_Persistence_Ready", 2], ["E:SIMULATION TIME", 10],
                [trigger, 1], [line, 1], [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
                [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1],
                [`A:GENERAL ENG RPM:${engine}`, 1300]]);
            assert.deepEqual(runRpn(code, values), [event]);
            assert.equal(values.get(trigger), 1, "Controller never changes the saved fault/relay flag");
            assert.equal(values.get(state), 1);
            assert.deepEqual(runRpn(code, values), [], "No repeated toggle while awaiting open readback");
            values.set(line, 0);
            values.set("E:SIMULATION TIME", 11);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get(state), 2);
            values.set(trigger, 0);
            assert.deepEqual(runRpn(code, values), [event]);
            assert.equal(values.get(state), 3);
            assert.deepEqual(runRpn(code, values), [], "No repeated toggle while awaiting close readback");
            values.set(line, 1);
            values.set("E:SIMULATION TIME", 12);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get(state), 0);
        }
        const unowned = new Map([["L:Lovis_Persistence_Ready", 2], [failure, 1], [line, 0]]);
        assert.deepEqual(runRpn(code, unowned), []);
        unowned.set(failure, 0);
        assert.deepEqual(runRpn(code, unowned), []);
        assert.equal(unowned.get(line), 0, "Pre-existing disconnected line remains untouched");
        assert.equal(unowned.get(state) || 0, 0, "Pre-existing isolation is never claimed");
    }
});

test("Classic generator control stops on unknown outcomes, lost ownership or lost readiness", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Generator_Isolation", engine);
        const state = `L:1:Lovis_Gen${engine}_Isolation_State`;
        const time = `L:1:Lovis_Gen${engine}_Isolation_LastTime`;
        const line = `A:LINE CONNECTION ON:${generatorLine(engine)}`;
        for (const [phase, connected, now, ready] of [
            [1, 1, 19, 2], [3, 0, 19, 2],
            [2, 1, 11, 2], [2, 0, 9, 2],
            [1, 1, 11, -2], [2, 0, 11, 0], [3, 0, 11, 0]
        ]) {
            const values = new Map([[state, phase], [time, 10], [line, connected],
                ["E:SIMULATION TIME", now], ["L:Lovis_Persistence_Ready", ready],
                [`L:Lovis_Fail_Gen${engine}`, 1]]);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get(state), 4);
            values.set("L:Lovis_Persistence_Ready", 2);
            assert.deepEqual(runRpn(code, values), [], "Stopped controller never retries or reclaims");
        }
        const waiting = new Map([[state, 1], [time, 10], [line, 1],
            ["E:SIMULATION TIME", 18], ["L:Lovis_Persistence_Ready", 2]]);
        assert.deepEqual(runRpn(code, waiting), []);
        assert.equal(waiting.get(state), 1, "Eight-second deadline is inclusive");
        const notReady = new Map([["L:Lovis_Persistence_Ready", 0], [`L:Lovis_Fail_Gen${engine}`, 1]]);
        assert.deepEqual(runRpn(code, notReady), []);
    }
});

test("Classic generator cut-in and drop-out isolate native power without overriding faults or external line changes", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Generator_Isolation", engine);
        const rpm = `A:GENERAL ENG RPM:${engine}`;
        const master = `A:GENERAL ENG MASTER ALTERNATOR:${engine}`;
        const switchName = `A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`;
        const line = `A:LINE CONNECTION ON:${generatorLine(engine)}`;
        const state = `L:1:Lovis_Gen${engine}_Isolation_State`;
        const latch = `L:1:Lovis_Gen${engine}_CutIn_Latched`;
        const failure = `L:Lovis_Fail_Gen${engine}`;
        const event = { name: "K:ELECTRICAL_LINE_CONNECTION_TOGGLE", value: generatorLine(engine) };
        const syncEvent = { name: "K:ALTERNATOR_SET", parameters: [engine, 0] };
        const values = new Map([["L:Lovis_Persistence_Ready", 2], ["E:SIMULATION TIME", 10],
            [rpm, 1100], [master, 1], [switchName, 1], [line, 1]]);
        assert.deepEqual(runRpn(code, values), [event]);
        assert.equal(values.get(state), 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(line, 0);
        assert.deepEqual(runRpn(code, values), []);
        assert.equal(values.get(state), 2);
        values.set(rpm, 1199);
        assert.deepEqual(runRpn(code, values), []);
        values.set(rpm, 1200);
        assert.deepEqual(runRpn(code, values), [event]);
        assert.equal(values.get(latch), 1);
        values.set(line, 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(rpm, 1151);
        assert.deepEqual(runRpn(code, values), []);
        values.set(rpm, 1150);
        assert.deepEqual(runRpn(code, values), [event]);
        values.set(line, 0);
        assert.deepEqual(runRpn(code, values), []);
        values.set(failure, 1);
        values.set(rpm, 1200);
        assert.deepEqual(runRpn(code, values), [], "A fault retains isolation despite the cut-in RPM");
        values.set(failure, 0);
        assert.deepEqual(runRpn(code, values), [event]);
        values.set(line, 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(master, 0);
        values.set(switchName, 1);
        assert.deepEqual(runRpn(code, values), [syncEvent]);
        assert.equal(values.get(latch), 0);

        const switchedOff = new Map([["L:Lovis_Persistence_Ready", 2], ["E:SIMULATION TIME", 10],
            [rpm, 1000], [master, 1], [switchName, 1], [line, 1]]);
        assert.deepEqual(runRpn(code, switchedOff), [event]);
        switchedOff.set(line, 0);
        assert.deepEqual(runRpn(code, switchedOff), []);
        switchedOff.set(master, 0);
        switchedOff.set(switchName, 0);
        switchedOff.set(failure, 1);
        assert.deepEqual(runRpn(code, switchedOff), [], "Switching off does not clear a fault isolation");
        switchedOff.set(failure, 0);
        assert.deepEqual(runRpn(code, switchedOff), [event], "Owned low-speed isolation is released with the master off");
        switchedOff.set(line, 1);
        assert.deepEqual(runRpn(code, switchedOff), []);

        const unowned = new Map([["L:Lovis_Persistence_Ready", 2],
            [rpm, 1100], [master, 1], [switchName, 1], [line, 0]]);
        assert.deepEqual(runRpn(code, unowned), []);
        unowned.set(rpm, 1200);
        assert.deepEqual(runRpn(code, unowned), []);
        assert.equal(unowned.get(line), 0, "Pre-existing disconnected line is never claimed or reconnected");
        const stopped = new Map([["L:Lovis_Persistence_Ready", 0], [rpm, 1000], [master, 1],
            [switchName, 1], [line, 1]]);
        assert.deepEqual(runRpn(code, stopped), [], "Unavailable owner never sends a cut-in command");
    }
});

test("autopilot pressure indication has one owner and does not use hand-pump pressure", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const gauges = [...source.matchAll(/<ANIM_NAME>GAUGE_ndl_eng1_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/g)];
        assert.equal(gauges.length, 1, `${name}: autopilot pressure animation must have one owner`);
        const code = decode(gauges[0][1]) + " (>L:Test_AP_Pressure, number)";
        for (const [valve, rpm, fluid, emergency, expected] of [
            [1, 0, 80, 1, 0],
            [0, 1000, 80, 1, 0],
            [1, 1000, 20, 1, 0],
            [1, 1000, 80, 0, 60 * 1.6783],
            [1, 1000, 80, 1, 75 * 1.6783],
            [1, 2145, 80, 1, 75 * 1.6783]
        ]) {
            const values = new Map([
                ["L:APhydroValve", valve], ["A:GENERAL ENG RPM:1", rpm],
                ["A:GENERAL ENG RPM:2", 0], ["L:Lovis_Hyd_Effective_Reservoir_Pct", fluid],
                ["L:Duckworks_Switch_AP_Emergency_Position", emergency],
                ["L:hydpumpcount", 7]
            ]);
            runRpn(code, values);
            assert.ok(Math.abs(values.get("L:Test_AP_Pressure") - expected) < 1e-8, name);
        }
    }
});

test("Sperry differential indication follows suction and idle RPM independently of AP controls", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const gauge = source.match(/<ANIM_NAME>SPERRY_gauge_vacuum_needle<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(gauge, name);
        const code = parseStrictRpn(gauge[1]);
        for (const [suction, valve, emergency, rpm1, rpm2, expected] of [
            [0, 1, 1, 1700, 0, 0], [4.9, 1, 1, 0, 0, 0],
            [4.9, 1, 1, 500, 0, 1.5], [4.9, 1, 1, 800, 0, 2.5],
            [2.9, 1, 1, 800, 0, 2],
            [4.9, 1, 1, 0, 900, 2.875], [4.9, 1, 0, 1000, 0, 3.25],
            [4.9, 0, 1, 0, 1200, 3.625], [4.9, 0, 0, 1400, 0, 4],
            [4.9, 1, 1, 2700, 0, 4], [2.9, 1, 1, 1700, 0, 2],
            [6.9, 1, 1, 1700, 0, 6]
        ]) {
            const values = new Map([
                ["A:SUCTION PRESSURE", suction],
                ["L:APhydroValve", valve],
                ["L:Duckworks_Switch_AP_Emergency_Position", emergency],
                ["A:GENERAL ENG RPM:1", rpm1], ["A:GENERAL ENG RPM:2", rpm2]
            ]);
            const machine = new StrictRpnMachine(Object.fromEntries(values)).execute(code);
            assert.equal(machine.stack.length, 1, `${name}: indication must leave exactly one value`);
            assert.ok(Math.abs(machine.stack[0] - expected) < 1e-8, name);
        }
    }
});

test("de-icer pressure gauge uses an eight-second stage proxy in both variants", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        const component = source.match(/<Component ID="Lovis_Deice_Boot_Cycle_Overrides">([\s\S]*?)<\/Component>/);
        assert.ok(component, `${name}: missing de-icer gauge component`);
        const gauge = component[1].match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(gauge, `${name}: missing de-icer gauge animation`);
        const code = decode(gauge[1]) + " (>L:Test_Deice_Gauge, number)";
        const readAt = (time, rpm = 2500, switchState = 1) => {
            const values = new Map([
                ["A:STRUCTURAL DEICE SWITCH", switchState],
                ["A:GENERAL ENG RPM:1", rpm], ["A:GENERAL ENG RPM:2", 0],
                ["E:SIMULATION TIME", time]
            ]);
            runRpn(code, values);
            return values.get("L:Test_Deice_Gauge");
        };
        assert.equal(readAt(7.99), 90, `${name}: no pulse before the 8-second boundary`);
        assert.equal(readAt(8), 75, `${name}: 1.5 PSI dip at the 8-second boundary`);
        assert.equal(readAt(9.21), 90, `${name}: pulse ends after 1.2 seconds`);
        assert.equal(readAt(16), 75, `${name}: next stage pulse occurs at 16 seconds`);
        assert.equal(readAt(8, 550), 0, `${name}: low-RPM gate`);
        assert.equal(readAt(8, 2500, 0), 0, `${name}: switch gate`);
    }
});

test("autopilot disconnect uses the three controls and modular system pressure", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        assert.doesNotMatch(source, /<UseTemplate Name="Duckworks_Switch_AP_Emergency_Template">/);
        const switchComponent = source.match(/<Component ID="AutoPilotMaster" Node="AutoPilotMaster">([\s\S]*?)<\/Component>/);
        assert.ok(switchComponent, `${name}: emergency switch interaction`);
        assert.match(switchComponent[1], /<UseTemplate Name="ASOBO_GT_AnimTriggers_SoundEvent">\s*<ANIM_NAME>AutoPilotMaster_anim<\/ANIM_NAME>/);
        const blocks = [...source.matchAll(/<Update Frequency="5">([\s\S]*?)<\/Update>/g)]
            .filter(match => match[1].includes("L:HydPumpSelectorHandle") &&
                match[1].includes("K:AP_MASTER"));
        assert.equal(blocks.length, 1, `${name}: exactly one autopilot disconnect update`);
        const code = decode(blocks[0][1]);
        assert.doesNotMatch(code, /ENG HYDRAULIC PRESSURE/);
        const ready = new Map([
            ["A:AUTOPILOT MASTER", 1], ["L:HydPumpSelectorHandle", 1],
            ["L:Duckworks_Switch_AP_Emergency_Position", 1], ["L:APhydroValve", 1],
            ["L:Lovis_Hyd_System_Pressure_Psi", 854], ["L:Lovis_Hyd_Effective_Reservoir_Pct", 80],
            ["A:GENERAL ENG RPM:1", 1200], ["A:GENERAL ENG RPM:2", 0]
        ]);
        assert.deepEqual(runRpn(code, new Map(ready)), [], `${name}: ready`);
        for (const [key, value] of [
            ["L:HydPumpSelectorHandle", 0], ["L:Duckworks_Switch_AP_Emergency_Position", 0],
            ["L:APhydroValve", 0], ["L:Lovis_Hyd_System_Pressure_Psi", 649],
            ["L:Lovis_Hyd_Effective_Reservoir_Pct", 30], ["A:GENERAL ENG RPM:1", 600]
        ]) {
            const values = new Map(ready);
            values.set(key, value);
            assert.deepEqual(runRpn(code, values), [{ name: "K:AP_MASTER", value: 1 }], `${name}: ${key}`);
            values.set("A:AUTOPILOT MASTER", 0);
            assert.deepEqual(runRpn(code, values), [], `${name}: master already off, ${key}`);
        }
        const threshold = new Map(ready);
        threshold.set("L:Lovis_Hyd_System_Pressure_Psi", 650);
        assert.deepEqual(runRpn(code, threshold), [], `${name}: threshold`);
        threshold.set("A:GENERAL ENG RPM:1", 0);
        threshold.set("A:GENERAL ENG RPM:2", 601);
        assert.deepEqual(runRpn(code, threshold), [], `${name}: either engine`);
    }
});

test("cockpit hand-pump clicks invoke the named modular manual pump", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const pump = source.match(/<NODE_ID>HydraulicHandPump<\/NODE_ID>[\s\S]*?<ONVAR>([\s\S]*?)<\/ONVAR>/);
        assert.ok(pump, `${name}: missing hand-pump interaction`);
        assert.match(pump[1], /HYDRAULIC RESERVOIR PERCENT:'MainReservoir'_n/);
        assert.match(pump[1], /'EmergencyHandPump'_n \(&gt;K:HYDRAULIC_SWITCH_TOGGLE\)/);
        assert.doesNotMatch(pump[1], /hydpumpcount|Lovis_Hyd_Fluid_Pct|HydShutOffValve/);
        for (const [fluid, effective, active, expected] of [
            [0, 3, 0, 0], [0.8, 0, 0, 0], [0.8, 3, 1, 0], [0.8, 3, 0, 1],
            [0.8, 0.1, 0, 1]
        ]) {
            const values = new Map([
                ["A:HYDRAULIC RESERVOIR PERCENT:MainReservoir", fluid],
                ["L:Lovis_Hyd_Effective_Quarts", effective],
                ["A:HYDRAULIC PUMP ACTIVE:EmergencyHandPump", active],
                ["E:SIMULATION TIME", 100]
            ]);
            assert.equal(runRpn(decode(pump[1]), values).length, expected);
            if (expected) assert.equal(values.get("L:Lovis_Hyd_ManualPump_Start"), 100);
        }
    }
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const pulse = xml.match(/\(A:HYDRAULIC PUMP ACTIVE:'EmergencyHandPump'_n, bool\)[\s\S]*?if\{[\s\S]*?\}/);
    assert.ok(pulse);
    for (const [active, now, expected] of [[0, 101, 0], [1, 100.49, 0], [1, 100.5, 1], [1, 99, 1]]) {
        const values = new Map([
            ["A:HYDRAULIC PUMP ACTIVE:EmergencyHandPump", active],
            ["E:SIMULATION TIME", now],
            ["L:Lovis_Hyd_ManualPump_Start", 100]
        ]);
        assert.equal(runRpn(decode(pulse[0]), values).length, expected);
    }
});

test("modular hydraulics has one pressure source, physical pump inputs and connected actuators", () => {
    const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "systems.cfg"), "utf8");
    const section = config.match(/^\[HYDRAULICS_SYSTEM_EX1\]\s*([\s\S]*?)(?=^\[|$(?![\s\S]))/m);
    assert.ok(section, "MSFS 2024 modular hydraulics section is required");
    assert.doesNotMatch(config, /^\[HYDRAULIC_SYSTEM\]/m, "legacy pressure cannot compete with EX1");
    const rows = new Map([...section[1].matchAll(/^([A-Za-z]+\.\d+)\s*=\s*(.+)$/gm)]
        .map(row => [row[1], row[2]]));
    const byName = new Map();
    for (const [key, value] of rows) {
        const name = value.match(/(?:^|#)Name:([^#]+)/)?.[1];
        if (name) byName.set(name.trim(), value);
    }
    for (const required of ["MainReservoir", "EnginePump1", "EnginePump2", "EmergencyHandPump",
        "MainAccumulator", "LandingGear", "MainFlaps", "MainBrakes", "CowlFlap1", "CowlFlap2",
        "WindshieldWiper1", "WindshieldWiper2", "MainHydraulicLine",
        "GearFeedJunction", "GearSelectorFeed", "GearSelectorValve",
        "GearSelectorReturn", "GearReturnValve"]) {
        assert.ok(byName.has(required), `missing modular component ${required}`);
    }
    for (const [engine, index] of [[1, 1], [2, 2]]) {
        const pump = byName.get(`EnginePump${engine}`);
        assert.match(pump, /Type:EngineDriven/);
        assert.match(pump, /NormalPressure:875/);
        assert.match(pump, new RegExp(`Index:${index}(?:#|$)`));
        assert.match(pump, /NominalDisplacement:63/);
        assert.match(byName.get(`EnginePump${engine}Delivery`),
            new RegExp(`Inputs:EnginePump${engine} #Outputs:MainHydraulicJunction #NonReturn:True`));
    }
    assert.match(byName.get("MainReservoir"), /MaxCapacity:12\.303/);
    assert.match(byName.get("EmergencyHandPump"), /Type:Manual/);
    assert.match(byName.get("EmergencyHandPump"), /NormalPressure:875/);
    assert.match(byName.get("EmergencyHandPump"), /NominalDisplacement:1500/);
    assert.match(byName.get("EmergencyHandPump"), /LiquidCapacity:50/);
    assert.match(byName.get("PumpSuction"), /Outputs:EnginePump1,EnginePump2 #Valves:EnginePumpSuctionValve/);
    assert.match(byName.get("HandPumpSuction"), /Inputs:MainReservoir #Outputs:EmergencyHandPump/);
    assert.match(byName.get("MainAccumulator"), /NormalPressure:875/);
    assert.match(byName.get("MainAccumulator"), /InitialPressure:250/);
    assert.match(byName.get("MainAccumulator"), /Capacity:4732/);
    assert.match(byName.get("MainFlaps"), /Type:Flaps/);
    assert.match(byName.get("MainFlaps"), /LiquidConsumption:20/);
    assert.match(byName.get("MainFlaps"), /MinimalPressure:500 #DropPressure:67\.5/);
    assert.match(byName.get("LandingGear"), /Type:LandingGear/);
    assert.match(byName.get("MainBrakes"), /Type:Brakes #LiquidConsumption:25 #MinimalPressure:500 #DropPressure:50/);
    assert.doesNotMatch(byName.get("MainBrakes"), /MasterCylinder:True/);
    for (const name of ["CowlFlap1", "CowlFlap2"]) {
        const cowl = byName.get(name);
        const fullSpeed = Number(cowl.match(/#MinimalPressure:([\d.]+)/)?.[1]);
        const drop = Number(cowl.match(/#DropPressure:([\d.]+)/)?.[1]);
        assert.ok(fullSpeed <= 250 && drop > 0 && drop < fullSpeed,
            `${name} must support practical powered movement at startup pressure`);
    }
    const mainLine = byName.get("MainHydraulicLine");
    assert.match(mainLine, /Accumulator:MainAccumulator/);
    for (const actuator of ["GearFeedJunction", "MainFlaps", "MainBrakes", "CowlFlap1", "CowlFlap2"]) {
        assert.match(mainLine, new RegExp(`Outputs:[^\\n]*${actuator}`));
    }
    const directLine = byName.get("HandPumpDirectUsers");
    assert.match(directLine, /Inputs:EmergencyHandPump/);
    assert.match(directLine, /Valves:HandPumpDirectValve/);
    for (const actuator of ["GearFeedJunction", "MainFlaps", "MainBrakes", "CowlFlap1", "CowlFlap2",
        "WindshieldWiper1", "WindshieldWiper2"]) {
        const outputs = directLine.match(/#Outputs:([^#]+)/)[1].split(",").map(value => value.trim());
        assert.ok(outputs.includes(actuator), `hand pump must feed ${actuator} directly`);
    }
    assert.match(byName.get("HandPumpSystemFeed"), /Outputs:MainHydraulicJunction #Valves:HandPumpSystemValve/);
    assert.match(byName.get("GearSelectorFeed"), /Inputs:GearFeedJunction #Outputs:LandingGear #Valves:GearSelectorValve/);
    assert.match(byName.get("GearSelectorValve"), /Type:ShutOff/);
    assert.match(byName.get("GearSelectorReturn"), /Inputs:LandingGear #Outputs:MainReservoir #Valves:GearReturnValve/);
    assert.match(byName.get("GearReturnValve"), /Type:ShutOff/);
    assert.doesNotMatch(mainLine, /Outputs:[^#]*\bLandingGear\b/);
    assert.doesNotMatch(directLine, /Outputs:[^#]*\bLandingGear\b/);
    assert.doesNotMatch(directLine, /Accumulator:/);
    assert.match(byName.get("HandPumpSystemFeed"), /Inputs:EmergencyHandPump/);
    for (const [key, line] of rows) {
        if (!key.startsWith("Line.")) continue;
        const refs = [...line.matchAll(/#?(?:Inputs|Outputs|Valves|Accumulator):([^#]+)/g)]
            .flatMap(match => match[1].split(",").map(value => value.trim()));
        for (const reference of refs) {
            const component = reference.split(".")[0];
            const numbered = component.match(/^(.*)_(\d+)$/);
            const name = byName.has(component) ? component : numbered?.[1];
            assert.ok(byName.has(name), `${key} references undefined component ${component}`);
            const redundancy = Number(byName.get(name).match(/#Redundancy:(\d+)/)?.[1] ?? 1);
            if (redundancy > 1) {
                assert.ok(numbered && name !== component && Number(numbered[2]) >= 1
                    && Number(numbered[2]) <= redundancy,
                `${key} must reference a numbered instance of redundant actuator ${name}`);
            } else {
                assert.equal(name, component, `${key} references nonexistent instance ${component}`);
            }
        }
    }
    const hydraulics = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const shared = hydraulics.match(/<Template Name="Lovis_Shared_Hydraulic_Pressure">([\s\S]*?)<\/Template>/);
    assert.ok(shared);
    const update = shared[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    assert.ok(update);
    assert.doesNotMatch(update[1], /<!--/);
    assert.match(update[1], /HYDRAULIC ACTUATOR PRESSURE:'MainFlaps'_n/);
    assert.match(update[1], /HYDRAULIC RESERVOIR PERCENT:'MainReservoir'_n/);
    assert.match(update[1], /HYDRAULIC ACTUATOR PCT INTEGRITY:'MainFlaps'_n/);
    assert.match(update[1], /HYDRAULIC ACTUATOR PCT INTEGRITY:'CowlFlap1'_n/);
    assert.match(update[1], /HYDRAULIC ACTUATOR PCT INTEGRITY:'CowlFlap2'_n/);
    assert.match(update[1], /'HandPumpDirectValve'_n \(&gt;K:HYDRAULIC_VALVE_OPEN\)/);
    assert.match(update[1], /'HandPumpSystemValve'_n \(&gt;K:HYDRAULIC_VALVE_OPEN\)/);
    assert.match(update[1], /HYDRAULIC_ACTUATOR_ACTIVE_SET/);
    assert.doesNotMatch(update[1], /ENG HYDRAULIC PRESSURE|L:Lovis_Hyd_Model|125 \* 0 max 925/);
    assert.doesNotMatch(update[1], /L:Lovis_Wear_Hyd|L:Lovis_Fault|Squawk|Service|\(&gt;L:Lovis_Hyd_Fluid_Pct/);
    parseStrictRpn(update[1]);

    const pressureCode = update[1].match(/\(A:HYDRAULIC ACTUATOR PRESSURE:[\s\S]*?\(&gt;L:totalhydraulicpress, number\)/);
    assert.ok(pressureCode);
    for (const pressure of [0, 250, 875]) {
        const values = new Map([["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", pressure]]);
        assert.deepEqual(runRpn(decode(pressureCode[0]), values), []);
        assert.equal(values.get("L:totalhydraulicpress"), pressure / 30);
    }
    for (const [component, output] of [
        ["MainFlaps", "hydsystem_check"],
        ["CowlFlap1", "Lovis_Hyd_Cowl1Available"],
        ["CowlFlap2", "Lovis_Hyd_Cowl2Available"]
    ]) {
        const lines = update[1].split("\n");
        const index = lines.findIndex(value => value.includes(`HYDRAULIC ACTUATOR PCT INTEGRITY:'${component}'_n`));
        assert.ok(index >= 0);
        const code = component === "MainFlaps" ? lines[index] : `${lines[index]}\n${lines[index + 1]}`;
        for (const [integrity, expected] of [[0, 0], [1.15325e-37, 0], [0.001, 0], [0.002, 1], [1, 1]]) {
            const values = new Map([[`A:HYDRAULIC ACTUATOR PCT INTEGRITY:${component}`, integrity]]);
            runRpn(decode(code), values);
            assert.equal(values.get(`L:${output}`), expected, `${component}: ${integrity}`);
        }
    }
    for (const variant of ["classic", "retrofit"]) {
        const maintenance = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        assert.doesNotMatch(maintenance, /\(&gt;L:totalhydraulicpress\s*,/);
    }

    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        assert.match(source, /<Include ModelBehaviorFile="LovisDC3\\Hydraulics\.xml"\/>/);
        assert.equal((source.match(/<UseTemplate Name="Lovis_Shared_Hydraulic_Pressure"\/>/g) || []).length, 1);
        assert.doesNotMatch(source, /\(A:general eng combustion:1, bool\) \(L:hydpumpcount,number\) 0 &gt;/);
        for (const engine of [1, 2]) {
            assert.match(source, new RegExp(`\\(L:Duckworks_Cowl_Position_${engine}\\) 0 &gt;[^\\n]*\\(L:Lovis_Hyd_Cowl${engine}Available, bool\\) and`));
        }
        assert.equal((source.match(/<UseTemplate Name="Lovis_Hydraulic_Flap_Control"\/>/g) || []).length, 1);
        assert.doesNotMatch(source, /\(&gt;L:flap_noncombustioncheck,number\)/);
    }
});

test("engine suction preserves the hand-pump reservoir reserve", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const start = xml.indexOf("(A:HYDRAULIC RESERVOIR PERCENT:");
    const end = xml.indexOf("(L:HydShutOffValve, bool)", start);
    assert.ok(start >= 0 && end > start);
    const program = decode(xml.slice(start, end));
    for (const [level, valve, expected] of [
        [23, 1, "K:HYDRAULIC_VALVE_CLOSE"],
        [23.1, 1, null],
        [23.1, 0, null],
        [23.2, 0, "K:HYDRAULIC_VALVE_OPEN"],
        [24, 1, null]
    ]) {
        const values = new Map([
            ["A:HYDRAULIC RESERVOIR PERCENT:MainReservoir", level / 100],
            ["A:HYDRAULIC VALVE TARGET POS:EnginePumpSuctionValve", valve]
        ]);
        assert.deepEqual(runRpn(program, values).map(event => event.name), expected ? [expected] : []);
        assert.equal(values.get("L:Lovis_Hyd_Reservoir_Pct"), level);
    }
    for (const [reserve, valve, expected] of [
        [29.8, 1, "K:HYDRAULIC_VALVE_CLOSE"],
        [30.03, 1, null], [30.03, 0, null],
        [30.2, 0, "K:HYDRAULIC_VALVE_OPEN"]
    ]) {
        const values = new Map([
            ["A:HYDRAULIC RESERVOIR PERCENT:MainReservoir", 0.8],
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Hyd_Fluid_Pct", reserve],
            ["A:HYDRAULIC VALVE TARGET POS:EnginePumpSuctionValve", valve]
        ]);
        assert.deepEqual(runRpn(program, values).map(event => event.name), expected ? [expected] : []);
    }
});

test("estimated hydraulic quantity follows maintenance service and native displacement", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const start = xml.indexOf("(A:HYDRAULIC RESERVOIR PERCENT:");
    const end = xml.indexOf("(A:HYDRAULIC PUMP ACTIVE:'EmergencyHandPump'_n", start);
    assert.ok(start >= 0 && end > start);
    const code = decode(xml.slice(start, end));
    const values = new Map([
        ["A:HYDRAULIC RESERVOIR PERCENT:MainReservoir", 0.8],
        ["L:Lovis_Persistence_Ready", 2]
    ]);
    function check(reserve, native, ready, expected) {
        values.set("L:Lovis_Hyd_Fluid_Pct", reserve);
        values.set("A:HYDRAULIC RESERVOIR PERCENT:MainReservoir", native);
        values.set("L:Lovis_Persistence_Ready", ready);
        assert.deepEqual(runRpn(code, values), []);
        assert.ok(Math.abs(values.get("L:Lovis_Hyd_Effective_Quarts") - expected) < 1e-8);
        assert.ok(Math.abs(values.get("L:Lovis_Hyd_Effective_Reservoir_Pct") - expected / 13 * 100) < 1e-8);
        assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), reserve);
        assert.ok(Math.abs(values.get("L:Lovis_Hyd_Reservoir_Pct") - native * 100) < 1e-8);
    }
    for (const [reserve, expected] of [[100, 10], [70, 7], [30, 3]]) check(reserve, 0.8, 2, expected);
    check(70, 0.6, 2, 4.4);
    check(70, 0.8, 2, 7);
    check(100, 0.6, 2, 7.4);
    check(0, 0.6, 2, 0);
    check(100, 1, 2, 12.6);
    check(200, 1, 2, 12.6);
    check(-1, 0.8, 2, 0);
    check(0, 0.8, 0, 10.4);
    check(0, 0.6, 1, 7.8);
    const service = fixture();
    service.values.set("A:SIM ON GROUND", 1);
    service.values.set("A:BRAKE PARKING INDICATOR", 1);
    service.values.set("A:GENERAL ENG RPM:1", 0);
    service.values.set("A:GENERAL ENG RPM:2", 0);
    service.values.set("L:Lovis_Service_Aircraft", 1);
    service.values.set("L:Lovis_Hyd_Fluid_Pct", 30);
    check(service.values.get("L:Lovis_Hyd_Fluid_Pct"), 0.8, 2, 3);
    service.instrument.checkCockpitActions(5);
    assert.equal(service.values.get("L:Lovis_Hyd_Fluid_Pct"), 100);
    check(service.values.get("L:Lovis_Hyd_Fluid_Pct"), 0.8, 2, 10);
    assert.equal(service.values.has("A:HYDRAULIC RESERVOIR PERCENT:MainReservoir"), false);
});

test("hydraulic flight configuration preserves unrelated settings and seeds cold and running states", () => {
    const { configureFlightModel, configureFlightState } = require("../tools/Build-HydraulicFlightState.cjs");
    const model = "[CONTACT_POINTS]\r\ngear_system_type = 1 ; hydraulic\r\nhyd_need_power_to_function = 0\r\n" +
        "point.1 = unchanged\r\n[FLAPS.0]\r\nsystem_type = 1\r\nextending-time = 12\r\n[OTHER]\r\nvalue=7\r\n";
    const configured = configureFlightModel(model);
    assert.match(configured, /hyd_need_power_to_function = 1\r\npoint\.1 = unchanged/);
    assert.match(configured, /system_type = 1\r\npower_source_name = MainFlaps\r\nextending-time = 18/);
    assert.match(configured, /\[OTHER\]\r\nvalue=7/);
    assert.equal(configureFlightModel(configured), configured);
    assert.throws(() => configureFlightModel(model.replace("gear_system_type = 1", "gear_system_type = 0")),
        /Expected hydraulic landing gear/);
    const cold = configureFlightState("[Controls.0]\nParkingBrake=0\n", false);
    assert.match(cold, /ParkingBrake=0\n\n\[HYDRAULICS_SYSTEM_EX1\.0\]/);
    assert.match(cold, /Reservoir\[MainReservoir\]=FillRatio:0\.80/);
    assert.match(cold, /Accumulator\[MainAccumulator\]=FillRatio:0 #Pressure:250/);
    assert.match(cold, /Valve\[EnginePumpSuctionValve\]=Status:1/);
    assert.match(cold, /Valve\[GearSelectorValve\]=Status:1/);
    assert.match(cold, /Valve\[GearReturnValve\]=Status:1/);
    assert.match(cold, /Junction\[GearFeedJunction\]=FillRatio:0\.80 #Pressure:0/);
    assert.match(cold, /Line\[GearSelectorFeed\]=InputFillRatio:0\.80 #InputPressure:0 #OutputFillRatio:0\.80 #OutputPressure:0/);
    const running = configureFlightState("[Controls.0]\r\nParkingBrake=0\r\n", true);
    assert.match(running, /Reservoir\[MainReservoir\]=FillRatio:0\.60/);
    assert.match(running, /Accumulator\[MainAccumulator\]=FillRatio:0\.90 #Pressure:800/);
    assert.match(running, /Valve\[GearSelectorValve\]=Status:1/);
    assert.match(running, /Valve\[GearReturnValve\]=Status:1/);
    assert.match(running, /Junction\[GearFeedJunction\]=FillRatio:0\.80 #Pressure:800/);
    assert.match(running, /Line\[GearSelectorFeed\]=InputFillRatio:0\.80 #InputPressure:800 #OutputFillRatio:0\.80 #OutputPressure:800/);
    assert.match(running, /Pump\[EnginePump2\]=FillRatio:0\.80 #Pressure:800 #Active:True/);
    assert.throws(() => configureFlightState(cold, false), /already contains hydraulic initialization/);
});

test("isolated hydraulic package includes source files and generated flight settings", t => {
    const { build } = require("../tools/Build-HydraulicTestPackage.cjs");
    const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "lovis-hydraulic-"));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const source = path.join(temp, "source");
    const states = path.join(temp, "states");
    const installed = path.join(temp, "installed");
    const output = path.join(temp, "candidate");
    fs.mkdirSync(source);
    fs.mkdirSync(states);
    fs.mkdirSync(installed);
    fs.writeFileSync(path.join(source, "manifest.json"), '{"title":"test"}');
    fs.writeFileSync(path.join(source, "systems.cfg"), "original systems");
    fs.writeFileSync(path.join(source, "layout.json"),
        JSON.stringify({ content: [{ path: "systems.cfg", size: 16, date: 0 }] }));
    const model = path.join(temp, "flight_model.cfg");
    const original = "[CONTACT_POINTS]\ngear_system_type=1\nhyd_need_power_to_function=0\n" +
        "[FLAPS.0]\nsystem_type=1\nextending-time=12\n[OTHER]\nvalue=7\n";
    fs.writeFileSync(model, original);
    for (const name of ["apron.flt", "runway.FLT", "Approach.flt", "Cruise.flt", "Final.flt"]) {
        fs.writeFileSync(path.join(states, name), "[Controls.0]\nParkingBrake=0\n");
    }
    fs.writeFileSync(path.join(installed, "probe.wasm"), "probe");
    fs.writeFileSync(path.join(installed, "systems.cfg"), "older systems");
    fs.writeFileSync(path.join(installed, "layout.json"), JSON.stringify({ content: [
        { path: "probe.wasm", size: 5, date: 0 },
        { path: "systems.cfg", size: 13, date: 0 }
    ] }));
    build(source, model, states, output, installed);
    const aircraft = path.join(output, "SimObjects", "Airplanes", "douglas-dc3");
    assert.match(fs.readFileSync(path.join(aircraft, "flight_model.cfg"), "utf8"),
        /power_source_name = MainFlaps/);
    assert.match(fs.readFileSync(path.join(aircraft, "apron.flt"), "utf8"), /FillRatio:0\.80/);
    assert.match(fs.readFileSync(path.join(aircraft, "runway.FLT"), "utf8"), /FillRatio:0\.60/);
    assert.equal(fs.readFileSync(model, "utf8"), original);
    const layout = JSON.parse(fs.readFileSync(path.join(output, "layout.json"), "utf8"));
    assert.equal(fs.readFileSync(path.join(output, "probe.wasm"), "utf8"), "probe");
    assert.equal(fs.readFileSync(path.join(output, "systems.cfg"), "utf8"), "original systems");
    assert.equal(layout.content.length, 8);
    for (const entry of layout.content) {
        assert.equal(fs.statSync(path.join(output, ...entry.path.split("/"))).size, entry.size);
    }
    assert.throws(() => build(source, model, states, output), /Destination already exists/);
    fs.writeFileSync(path.join(source, "layout.json"),
        JSON.stringify({ content: [{ path: "../outside", size: 0, date: 0 }] }));
    assert.throws(() => build(source, model, states, path.join(temp, "invalid")), /Invalid package path/);
    assert.equal(fs.existsSync(path.join(temp, "invalid")), false);
});

test("cowl target replay uses each engine's state, actuator and selector", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Update Frequency="10">\s*(\(L:Duckworks_Cowl_Position_1\)[\s\S]*?)<\/Update>/);
        assert.ok(update, name);
        const code = parseStrictRpn(update[1]);
        for (const [left, right, leftAvailable, rightAvailable, leftSelector, rightSelector, expected] of [
            [0, 0, 1, 1, 3, 3, ["K:COWLFLAP1_SET", "K:COWLFLAP2_SET"]],
            [1, 0, 1, 1, 3, 3, ["K:COWLFLAP2_SET"]],
            [0, 1, 1, 1, 3, 3, ["K:COWLFLAP1_SET"]],
            [1, 1, 1, 1, 3, 3, []],
            [0, 0, 0, 1, 3, 3, ["K:COWLFLAP2_SET"]],
            [0, 0, 1, 0, 3, 3, ["K:COWLFLAP1_SET"]],
            [0, 0, 1, 1, 1, 2, []]
        ]) {
            const machine = new StrictRpnMachine({
                "L:Duckworks_Cowl_Position_1": 5000,
                "L:Duckworks_Cowl_Position_2": 6000,
                "L:Lovis_Hyd_Cowl1Available": leftAvailable,
                "L:Lovis_Hyd_Cowl2Available": rightAvailable,
                "L:DC3_lever_cowl_flaps0": leftSelector,
                "L:DC3_lever_cowl_flaps1": rightSelector,
                "L:Lovis_Persistence_Ready": 2,
                "A:GENERAL ENG COMBUSTION:1": left,
                "A:GENERAL ENG COMBUSTION:2": right
            }).execute(code);
            assert.deepEqual(machine.events.map(event => event[0]), expected, name);
            assert.deepEqual(machine.stack, []);
        }
        const stopped = new StrictRpnMachine({
            "L:Duckworks_Cowl_Position_1": 5000,
            "L:DC3_lever_cowl_flaps0": 3,
            "L:Lovis_Hyd_Cowl1Available": 1,
            "L:Lovis_Persistence_Ready": 0
        }).execute(code);
        assert.deepEqual(stopped.events, [], `${name}: stopped owner`);
    }
});

test("cowl actuators stop at their targets and remain inactive in off or trail", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const shared = xml.match(/<Template Name="Lovis_Shared_Hydraulic_Pressure">([\s\S]*?)<\/Template>/)[1];
    const update = shared.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    const program = decode(update.slice(update.indexOf("(A:RECIP ENG COWL FLAP POSITION:1, percent) sp2")));
    for (const [selector, target, position, active, expected] of [
        [3, 0, 50, 0, 1],
        [0, 0, 50, 0, 1],
        [3, 16383, 100, 1, 0],
        [0, 0, 0, 1, 0],
        [1, 16383, 50, 1, 0],
        [2, 16383, 50, 1, 0]
    ]) {
        const values = new Map([
            ["L:DC3_lever_cowl_flaps0", selector],
            ["L:DC3_lever_cowl_flaps1", 1],
            ["L:Duckworks_Cowl_Position_1", target],
            ["A:RECIP ENG COWL FLAP POSITION:1", position],
            ["L:Lovis_Persistence_Ready", 2],
            ["L:Lovis_Hyd_Cowl1Active", active],
            ["A:HYDRAULIC ACTUATOR ACTIVE:CowlFlap1", active]
        ]);
        runRpn(program, values);
        assert.equal(values.get("L:Lovis_Hyd_Cowl1Active"), expected);
    }
});

test("cowl movement uses simulation time, integrity and the actual position", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const start = source.indexOf("(L:Lovis_Hyd_CowlClock_Initialized, bool)");
    const end = source.indexOf("(A:RECIP ENG COWL FLAP POSITION:1, percent) sp2", start);
    assert.ok(start >= 0 && end > start);
    const code = decode(source.slice(start, end));
    parseStrictRpn(code);
    for (const variant of ["classic", "retrofit"]) {
        const maintenance = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        assert.doesNotMatch(maintenance, /L:Lovis_Hyd_Cowl[12]Integrity/);
    }
    for (const engine of [1, 2]) {
        for (const [selector, available, integrity, ready, direction] of [
            [3, 1, 1, 2, 1], [3, 1, 0.5, 2, 0.5], [0, 1, 1, 2, -1],
            [3, 0, 0, 2, 0], [1, 1, 1, 2, 0], [2, 1, 1, 2, 0], [3, 1, 1, 0, 0]
        ]) {
            const values = new Map([
                ["L:DC3_lever_cowl_flaps0", engine === 1 ? selector : 1],
                ["L:DC3_lever_cowl_flaps1", engine === 2 ? selector : 1],
                ["L:Lovis_Persistence_Ready", ready],
                ["L:Lovis_Hyd_CowlClock_Initialized", 1],
                ["L:Lovis_Hyd_CowlClock", 10],
                ["E:SIMULATION TIME", 10.1],
                [`L:Lovis_Hyd_Cowl${engine}Available`, available],
                [`L:Lovis_Hyd_Cowl${engine}Integrity`, integrity],
                [`A:RECIP ENG COWL FLAP POSITION:${engine}`, 50],
                ["A:AIRSPEED INDICATED", 0]
            ]);
            const events = runRpn(code, values);
            assert.equal(events.length, direction === 0 ? 0 : 1, `engine ${engine}`);
            if (direction !== 0) {
                assert.equal(events[0].name, `K:COWLFLAP${engine}_SET`);
                assert.ok(Math.abs(events[0].value - (8191.5 + 163.83 * direction)) < 0.001);
                assert.ok(Math.abs(values.get(`L:Duckworks_Cowl_Position_${engine}`) - events[0].value) < 0.001);
            }
        }
        for (const dt of [0.05, 0.1, 0.2]) {
            const values = new Map([
                ["L:DC3_lever_cowl_flaps0", engine === 1 ? 3 : 1],
                ["L:DC3_lever_cowl_flaps1", engine === 2 ? 3 : 1],
                ["L:Lovis_Persistence_Ready", 2], ["E:SIMULATION TIME", 0],
                [`L:Lovis_Hyd_Cowl${engine}Available`, 1],
                [`L:Lovis_Hyd_Cowl${engine}Integrity`, 1],
                [`A:RECIP ENG COWL FLAP POSITION:${engine}`, 0]
            ]);
            assert.equal(runRpn(code, values).length, 0, "first update anchors the clock");
            for (let tick = 1; tick <= Math.round(10 / dt); tick++) {
                values.set("E:SIMULATION TIME", tick * dt);
                const events = runRpn(code, values);
                assert.equal(events.length, 1);
                values.set(`A:RECIP ENG COWL FLAP POSITION:${engine}`, events[0].value * 100 / 16383);
            }
            assert.ok(values.get(`A:RECIP ENG COWL FLAP POSITION:${engine}`) >= 99.99);
            assert.equal(runRpn(code, values).length, 0, "paused clock holds position");
            values.set("E:SIMULATION TIME", 0);
            assert.equal(runRpn(code, values).length, 0, "rewound clock holds position");
        }
        const values = new Map([
            ["L:DC3_lever_cowl_flaps0", engine === 1 ? 3 : 1],
            ["L:DC3_lever_cowl_flaps1", engine === 2 ? 3 : 1],
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Hyd_CowlClock_Initialized", 1],
            ["L:Lovis_Hyd_CowlClock", 1], ["E:SIMULATION TIME", 3],
            [`L:Lovis_Hyd_Cowl${engine}Available`, 1], [`L:Lovis_Hyd_Cowl${engine}Integrity`, 1],
            [`A:RECIP ENG COWL FLAP POSITION:${engine}`, 0]
        ]);
        assert.ok(Math.abs(runRpn(code, values)[0].value - 1638.3 * 0.25) < 0.001,
            "long update gaps are capped");
        values.set("L:Lovis_Hyd_CowlClock", 3);
        values.set("E:SIMULATION TIME", 3.1);
        values.set(`A:RECIP ENG COWL FLAP POSITION:${engine}`, 99.9);
        assert.equal(runRpn(code, values)[0].value, 16383, "movement stops at its target");
    }
});

test("each hydraulic wiper consumes fluid while selected and follows actuator integrity", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const template = xml.match(/<Template Name="Lovis_Hydraulic_Wiper">([\s\S]*?)<\/Template>/);
    assert.ok(template);
    const update = template[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = readCockpitRpn(name);
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Hydraulic_Wiper">/g) || []).length, 2);
    }
    for (const id of [1, 2]) {
        const code = decode(update).replaceAll("#ID#", String(id));
        const selected = `L:DUCKWORKS_WHIPER${id}_SWITCH_POS`;
        const animation = `L:DUCKWORKS_WIPER${id}_ANIMATION`;
        const active = `A:HYDRAULIC ACTUATOR ACTIVE:WindshieldWiper${id}`;
        const integrity = `A:HYDRAULIC ACTUATOR PCT INTEGRITY:WindshieldWiper${id}`;
        for (const [switchPosition, wasActive, pressure, expectedPosition, event] of [
            [1, 0, 0, 10, "K:HYDRAULIC_ACTUATOR_ACTIVE_ON"],
            [1, 1, 1.15325e-37, 10, null],
            [1, 1, 0.5, 10.5, null],
            [1, 1, 1, 11, null],
            [0, 1, 1, 10, "K:HYDRAULIC_ACTUATOR_ACTIVE_OFF"]
        ]) {
            const values = new Map([[selected, switchPosition], [animation, 10],
                [active, wasActive], [integrity, pressure]]);
            const events = runRpn(code, values);
            assert.equal(values.get(animation), expectedPosition);
            assert.equal(values.get(`L:DUCKWORKS_WIPER${id}_INMONTION`), expectedPosition === 10 ? 0 : 1);
            assert.deepEqual(events.map(item => item.name), event ? [event] : []);
        }
    }
});

test("cockpit flap lever commands continuous travel until neutral", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const template = xml.match(/<Template Name="Lovis_Hydraulic_Flap_Control">([\s\S]*?)<\/Template>/);
    assert.ok(template);
    const code = decode(template[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([
        ["L:FlapSelector", 1],
        ["A:TRAILING EDGE FLAPS LEFT PERCENT", 0],
        ["A:TRAILING EDGE FLAPS RIGHT PERCENT", 0]
    ]);
    assert.deepEqual(runRpn(code, values), []);
    values.set("L:FlapHandle", 2);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 16383 }]);
    values.set("A:FLAPS HANDLE PERCENT", 100);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 25);
    values.set("A:TRAILING EDGE FLAPS RIGHT PERCENT", 25);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:FlapHandle"), 2);
    assert.equal(values.get("L:Leftflapnoncombust"), 25);
    assert.equal(values.get("L:rightflapnoncombust"), 25);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 31);
    values.set("L:FlapHandle", 1);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 31 * 16383 / 100 }]);
    values.set("A:FLAPS HANDLE PERCENT", 31);
    assert.deepEqual(runRpn(code, values), []);
    values.set("L:FlapHandle", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 0 }]);
    values.set("A:FLAPS HANDLE PERCENT", 0);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 19);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:FlapHandle"), 0);
    values.set("L:FlapSelector", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 19 * 16383 / 100 }]);
    assert.equal(values.get("L:FlapHandle"), 1);
    values.set("A:FLAPS HANDLE PERCENT", 100);
    assert.deepEqual(runRpn(code, values), [], "Neutral does not override external commands at low speed");
});

test("continuous cockpit flap commands respect speed relief and resume below it", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const template = xml.match(/<Template Name="Lovis_Hydraulic_Flap_Control">([\s\S]*?)<\/Template>/);
    assert.ok(template);
    const code = decode(template[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([
        ["L:flapfuncinit", 1], ["L:FlapSelector", 1], ["L:FlapHandle", 2],
        ["L:Lovis_CockpitFlapPreviousHandle", 2], ["A:TRAILING EDGE FLAPS LEFT PERCENT", 10],
        ["A:FLAPS HANDLE PERCENT", 100], ["A:AIRSPEED INDICATED", 98]
    ]);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 4095.75 }]);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 25);
    values.set("A:FLAPS HANDLE PERCENT", 25);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:FlapHandle"), 2);
    values.set("A:AIRSPEED INDICATED", 97.327);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 16383 }]);
    values.set("A:AIRSPEED INDICATED", 98);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 40);
    values.set("A:FLAPS HANDLE PERCENT", 100);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 40 * 16383 / 100 }]);
    values.set("L:FlapHandle", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 0 }]);
    values.set("L:FlapHandle", 1);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 40 * 16383 / 100 }]);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 4095.75 }],
        "Relief also corrects bypassed external commands while the lever is neutral");
});

test("external flap events command native travel and preserve retraction above relief speed", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const input = xml.match(/<InputEvent ID="LOVIS_HYDRAULIC_FLAPS">([\s\S]*?)<\/InputEvent>/)[1];
    const code = decode(input.match(/<Set>\s*<Code>([\s\S]*?)<\/Code>/)[1]);
    const bindings = new Map([...input.matchAll(/<Binding EventID="([^"]+)">([\s\S]*?)<\/Binding>/g)]
        .map(match => {
            const parameters = match[2].match(/^\s*<Parameters>([\s\S]*?)<\/Parameters>\s*$/);
            assert.ok(parameters, `${match[1]} binding must wrap its parameters`);
            return [match[1], [...parameters[1].matchAll(/<Param(?: RPN="True")?>([^<]+)<\/Param>/g)].map(p => p[1])];
        }));
    function send(event, raw, position, speed) {
        const parameters = bindings.get(event).map(expression => {
            const result = new Map();
            runRpn(expression.replace(/\bp1\b/g, String(raw)) + " (>L:binding_result, number)", result);
            return result.get("L:binding_result");
        });
        const values = new Map([["A:TRAILING EDGE FLAPS LEFT PERCENT", position], ["A:AIRSPEED INDICATED", speed]]);
        const events = runRpn(code.replace(/\bp([0-3])\b/g, (_, index) => String(parameters[Number(index)])), values);
        assert.equal(events.length, 1);
        assert.equal(events[0].name, "K:FLAPS_CONTINUOUS_SET");
        return events[0].value * 100 / 16383;
    }
    for (const [event, raw, position, speed, expected] of [
        ["FLAPS_INCR", 1, 0, 0, 25],
        ["FLAPS_INCR", 1, 37, 0, 50],
        ["FLAPS_DECR", 1, 37, 100, 25],
        ["FLAPS_DOWN", 0, 0, 100, 25],
        ["FLAPS_DOWN", 0, 50, 100, 50],
        ["FLAPS_UP", 0, 50, 100, 0],
        ["AXIS_FLAPS_SET", 0, 0, 0, 50],
        ["FLAPS_CONTINUOUS_SET", 0, 50, 0, 0],
        ["FLAPS_CONTINUOUS_SET", 8191, 0, 0, 8191 * 100 / 16383],
        ["FLAPS_CONTINUOUS_SET", 16383, 0, 100, 25],
        ["FLAPS_CONTINUOUS_SET", 3277, 50, 100, 3277 * 100 / 16383]
    ]) {
        assert.ok(Math.abs(send(event, raw, position, speed) - expected) < 1e-8, event);
    }
});

test("Classic restores right fuel selector for native tank variants", () => {
    const body = rpnCockpits[0].match(/(\(A:FUEL TANK SELECTOR:2,number\) 0 ==[\s\S]*?\(A:FUEL TANK SELECTOR:2,number\) 7 == or if\{ 4 \(&gt;L:RightFuelSelector, number\) \})/);
    assert.ok(body, "Missing right fuel selector initialization");
    for (const [native, expected] of [[0, 0], [4, 1], [6, 1], [2, 2], [19, 2], [3, 3], [20, 3], [5, 4], [7, 4]]) {
        const values = new Map([
            ["A:FUEL TANK SELECTOR:2", native],
            ["L:RightFuelSelector", -1]
        ]);
        runRpn(decode(body[1]), values);
        assert.equal(values.get("L:RightFuelSelector"), expected, `native selector ${native}`);
    }
});

test("both cockpit variants initialize auxiliary selector indications for observed native codes", () => {
    for (const variant of ["classic", "retrofit"]) {
        const source = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        for (const [engine, selector] of [[1, "LeftFuelSelector"], [2, "RightFuelSelector"]]) {
            const lines = source.split(/\r?\n/).filter(line =>
                line.includes(`(A:FUEL TANK SELECTOR:${engine},number)`) &&
                line.includes(`(&gt;L:${selector}, number)`) &&
                (line.includes(" 4 == ") || line.includes(" 5 == ")));
            assert.equal(lines.length, 2);
            for (const [native, expected] of [[4, 1], [6, 1], [5, 4], [7, 4]]) {
                const values = new Map([[`A:FUEL TANK SELECTOR:${engine}`, native], [`L:${selector}`, -1]]);
                runRpn(decode(lines.join("\n")), values);
                assert.equal(values.get(`L:${selector}`), expected, `${variant}, engine ${engine}, native ${native}`);
            }
        }
    }
});

test("the flap indicator follows manual travel and switches to native position when an engine is running", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const body = source.match(/<ANIM_NAME>l_flap_percent_key<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(body, `${name}: flap indicator does not select a position source`);
        const code = decode(body[1]) + " (>L:Test_Flap_Indicator, number)";
        for (const [running, manual, native, expected] of [
            [0, 0, 0, 0], [0, 49, 0, 49], [0, 3, 0, 3], [1, 49, 25, 25]
        ]) {
            const values = new Map([
                ["L:combustionachieved", running], ["L:Leftflapnoncombust", manual],
                ["A:TRAILING EDGE FLAPS LEFT PERCENT", native]
            ]);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get("L:Test_Flap_Indicator"), expected, name);
        }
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

test("electrical RPN is uninterrupted through the landing-light dimmer event in both cockpits", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
        assert.ok(update, `${name}: missing electrical update`);
        assert.doesNotMatch(update[1], /</, `${name}: markup splits the electrical update`);
        assert.match(update[1], /&gt;L:Lovis_Calc_Bus_Volts[\s\S]*&gt;L:Lovis_Bus_Brightness_Factor[\s\S]*&gt;K:LIGHT_POTENTIOMETER_2_SET/, name);
    }
});

test("decision-height pointer uses the corresponding model keyframe", () => {
    const modelDir = path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.PaxLeftDoor");
    const model = JSON.parse(fs.readFileSync(path.join(modelDir, "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    const animation = model.animations.find(item => item.name === "GAUGE_ndl_DECISION");
    assert.ok(animation);
    const sampler = animation.samplers[animation.channels[0].sampler];
    const rotations = model.accessors[sampler.output];
    const view = model.bufferViews[rotations.bufferView];
    const buffer = fs.readFileSync(path.join(modelDir, model.buffers[view.buffer].uri));
    const offset = (view.byteOffset || 0) + (rotations.byteOffset || 0);
    const rotation = frame => Array.from({ length: 4 }, (_, i) =>
        buffer.readFloatLE(offset + frame * 16 + i * 4));
    const zero = rotation(0);
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "model.common", name), "utf8");
        const gauge = source.match(/<ANIM_NAME>GAUGE_ndl_DECISION<\/ANIM_NAME>[\s\S]*?<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>\s*<ANIM_LENGTH>(\d+)<\/ANIM_LENGTH>/);
        assert.ok(gauge, name);
        const code = parseStrictRpn(gauge[1]);
        for (const [height, expectedDegrees] of [[0, 0], [100, 39.35], [200, 94.71], [300, 144.58]]) {
            const machine = new StrictRpnMachine({ "A:DECISION HEIGHT": height }).execute(code);
            assert.equal(machine.stack.length, 1, name);
            const frame = Math.round(machine.stack[0] / Number(gauge[2]) * (rotations.count - 1));
            const dot = rotation(frame).reduce((sum, value, i) => sum + value * zero[i], 0);
            const degrees = 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
            assert.ok(Math.abs(degrees - expectedDegrees) < 1, `${name}: ${height} ft at ${degrees} degrees`);
        }
    }
});

test("Classic radio-altimeter warning follows powered avionics rather than source switches", () => {
    const lit = cockpits[0].match(/<Component ID="lowaltvisON" Node="lowaltvisON">[\s\S]*?<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/);
    const unlit = cockpits[0].match(/<Component ID="lowaltvis" Node="lowaltvis">[\s\S]*?<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/);
    assert.ok(lit && unlit, "Missing Classic radio-altimeter warning meshes");
    const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3",
        "model.PaxLeftDoor", "dc3PAXL_interior_LOD00.gltf"), "utf8"));
    const indices = ["lowaltvis", "lowaltvisON"].map(name => {
        const found = model.nodes.map((node, index) => node.name === name ? index : -1).filter(index => index >= 0);
        assert.equal(found.length, 1, name);
        return found[0];
    });
    assert.ok(model.nodes.some(node => indices.every(index => (node.children || []).includes(index))),
        "The lit and unlit meshes must share a parent");
    const material = index => model.materials[model.meshes[model.nodes[index].mesh].primitives[0].material];
    assert.equal(material(indices[0]).emissiveTexture, undefined);
    assert.ok(material(indices[1]).emissiveTexture);
    for (const [ship, cart, external, powered, height, expected] of [
        [0, 0, 0, 1, 100, 1],
        [1, 0, 0, 1, 100, 1],
        [0, 1, 0, 1, 100, 1],
        [0, 0, 1, 1, 100, 1],
        [1, 1, 1, 0, 100, 0],
        [0, 0, 0, 0, 100, 0],
        [0, 0, 0, 1, 300, 0],
        [0, 0, 0, 1, 301, 0]
    ]) {
        const values = new Map([
            ["A:ELECTRICAL MASTER BATTERY:Main_Battery", ship],
            ["A:ELECTRICAL MASTER BATTERY:Battery_Cart", cart],
            ["A:EXTERNAL POWER ON:External_Power", external],
            ["A:CIRCUIT ON:Avionics_1", powered],
            ["A:Radio Height", height],
            ["A:DECISION HEIGHT", 300]
        ]);
        runRpn(decode(lit[1]) + " (>L:Test_Radio_Warning, bool)", values);
        runRpn(decode(unlit[1]) + " (>L:Test_Radio_Warning_Off, bool)", values);
        assert.equal(values.get("L:Test_Radio_Warning"), expected,
            `ship=${ship}, cart=${cart}, external=${external}, powered=${powered}, height=${height}`);
        assert.equal(values.get("L:Test_Radio_Warning_Off"), 1-expected);
    }
});

test("native v2 electrical circuits use provisional component load targets and voltage floors", () => {
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "systems.cfg"), "utf8");
    assert.match(cfg, /^\[ELECTRICAL\]\r?\nMajor=2/m);
    for (const [id, name, amps, cutoff] of [
        [3, "Starter_1", null, 15.5],
        [5, "Fuel_Pump_5", 4.2, 14.5],
        [6, "Fuel_Pump_6", 4.2, 14.5],
        [11, "Pitot_Heat", 7, 14.5],
        [14, "Nav_Light_1", 1.75, 6],
        [16, "Landing_Light_l", 18, 6],
        [28, "Avionics_1", null, 18.5],
        [51, "Landing_Light_r", 18, 6],
        [53, "Nav_Light_2", 1.75, 6]
    ]) {
        const line = cfg.match(new RegExp(`^circuit\\.${id}\\s*=([^\\r\\n]+)`, "m"));
        assert.ok(line, `Missing circuit ${id}`);
        assert.match(line[1], new RegExp(`Name:${name}(?:#|$)`), `Wrong circuit name: ${id}`);
        const consumerName = line[1].match(/ConsumerCfg:([^#\s]+)/);
        assert.ok(consumerName, `Missing consumer: ${id}`);
        const consumer = cfg.match(new RegExp(`^consumer\\.\\d+\\s*=Name:${consumerName[1]}#([^\\r\\n]+)`, "m"));
        assert.ok(consumer, `Missing consumer configuration for circuit ${id}`);
        const minimumVoltage = Number(consumer[1].match(/(?:^|#)MinVoltage:([\d.]+)/)[1]);
        assert.equal(minimumVoltage, cutoff, `Circuit ${id} minimum voltage`);
        if (amps !== null) {
            const resistanceMin = Number(consumer[1].match(/(?:^|#)ResistanceMin:([\d.]+)/)[1]);
            const modeledAmps = 28 / resistanceMin;
            assert.ok(Math.abs(modeledAmps - amps) < 0.001, `Circuit ${id}: ${modeledAmps} A`);
        }
    }
    for (const [engine, curve] of [[1, "LH_Starter_Load"], [2, "RH_Starter_Load"]]) {
        assert.match(cfg, new RegExp(
            `^consumer\\.${engine + 4}=Name:Starter_${engine}_Consumer#CType:Custom#Voltage:28` +
            `#Wattage:\\[curve\\.${curve}\\(\\[data\\.simvar\\(GENERAL ENG RPM:${engine}, rpm\\)\\]\\)\\]#MinVoltage:15\\.5`,
            "m"));
    }
    assert.match(cfg, /^supplier\.3=.*#Amperage:400$/m);
    assert.match(cfg, /^supplier\.4=.*#Amperage:100$/m);
    assert.match(cfg, /^supplier\.5=.*#Amperage:100$/m);
    assert.match(cfg, /^curve\.4=Name:LH_Starter_Load#Points:0:8400,100:8400,200:5600,300:4900,500:4900,800:0,3000:0$/m);
    assert.match(cfg, /^curve\.5=Name:RH_Starter_Load#Points:0:8400,100:8400,200:5600,300:4900,500:4900,800:0,3000:0$/m);
});

test("Classic electrical voltage and brightness follow the supplying source", () => {
    for (const name of ["dc3_interior.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
        const voltage = source.match(/<ANIM_NAME>GAUGE_ndl_volt<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(voltage, `${name}: voltage animation missing`);
        const rearLight = source.match(/<Component ID="emissive_rearlights"[\s\S]*?<EMISSIVE_CODE>([\s\S]*?)<\/EMISSIVE_CODE>/);
        assert.ok(rearLight, `${name}: rear light code missing`);
        for (const [bus, ship, cart, external, charge, current] of [
            [0, 0, 0, 0, 100, 0],
            [25.4, 1, 0, 0, 100, 250],
            [25.4, 1, 0, 0, 30, 250],
            [25.4, 1, 0, 0, 100, 0],
            [28.5, 1, 1, 0, 30, 250],
            [28.5, 1, 0, 1, 30, 250],
            [0, 1, 0, 0, 100, 0]
        ]) {
            const values = new Map([
                ["L:Lovis_Wear_Gen1_Health", 100],
                ["L:Lovis_Wear_Gen2_Health", 100],
                ["L:Lovis_Persistence_Ready", 2],
                ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", bus],
                ["A:ELECTRICAL MASTER BATTERY:Main_Battery", ship],
                ["A:ELECTRICAL MASTER BATTERY:Battery_Cart", cart],
                ["A:EXTERNAL POWER ON:External_Power", external],
                ["L:Lovis_Battery_Charge_Pct", charge],
                ["A:ELECTRICAL BATTERY LOAD:Main_Battery", current],
                ["A:LIGHT POTENTIOMETER:21", 0.6],
                ["A:GENERAL ENG STARTER:1", 1],
                ["L:Lovis_Fail_GenReg1", 1]
            ]);
            const events = runRpn(decode(update[1]), values);
            const factor = Math.min(1, bus / ((cart || external || bus > 26) ? 28.5 : 24)) ** 2;
            assert.ok(Math.abs(values.get("L:Lovis_Calc_Bus_Volts") - bus) < 1e-8, name);
            assert.ok(Math.abs(values.get("L:Lovis_Bus_Brightness_Factor") - factor) < 1e-8, name);
            assert.ok(Math.abs(events.find(e => e.name === "K:LIGHT_POTENTIOMETER_2_SET").value - factor * 100) < 1e-8, name);
            runRpn(decode(voltage[1]) + " (>L:Test_Voltage, number)", values);
            assert.ok(Math.abs(values.get("L:Test_Voltage") - Math.min(30, bus)) < 1e-8, name);
            runRpn(decode(rearLight[1]) + " (>L:Test_RearLight, number)", values);
            assert.equal(values.get("L:Test_RearLight"), bus > 0 ? 0.6 : 0, name);
            assert.equal(values.get("L:Lovis_Fail_GenReg1"), 1, "Existing regulator flags are retained");
        }
    }
});

test("Classic generator online status follows v2 generator output and line connection", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    assert.ok(update, "Classic electrical callback missing");
    for (const [masters, amps, expected] of [
        [[1, 1], [30, 30], [1, 1]],
        [[0, 1], [30, 30], [0, 1]],
        [[1, 0], [30, 0], [1, 0]],
        [[1, 1], [0, 0], [0, 0]]
    ]) {
        const values = new Map([["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28]]);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, masters[engine - 1]);
            values.set(`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, masters[engine - 1]);
            values.set(`A:GENERAL ENG RPM:${engine}`, 1400);
            values.set(`A:GENERAL ENG PCT MAX RPM:${engine}`, 50);
            values.set(`L:Lovis_Wear_Gen${engine}_Health`, 95);
            values.set(`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1);
            values.set(`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 28);
            values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, amps[engine - 1]);
        }
        runRpn(decode(update[1]), values);
        for (const engine of [1, 2]) {
            assert.equal(values.get(`L:Lovis_Gen${engine}_Online`), expected[engine - 1],
                `generator ${engine}: masters=${masters}, output=${amps}`);
        }
    }
    for (const [field, value] of [
        ["A:GENERAL ENG MASTER ALTERNATOR:1", 0],
        ["A:LINE CONNECTION ON:LH_Alternator_Line", 0],
        ["L:Lovis_Fail_Gen1", 1],
        ["L:Lovis_Gen1_Relay_Tripped", 1]
    ]) {
        const values = new Map([
            ["A:GENERAL ENG MASTER ALTERNATOR:1", 1],
            ["A:ELECTRICAL GENERATOR SWITCH:LH_Alternator", 1],
            ["A:LINE CONNECTION ON:LH_Alternator_Line", 1],
            ["A:ELECTRICAL GENERATOR AMPS:LH_Alternator", 30],
            ["A:ELECTRICAL GENERATOR VOLTAGE:LH_Alternator", 28],
            ["A:GENERAL ENG RPM:1", 1400],
            ["A:GENERAL ENG PCT MAX RPM:1", 50],
            ["L:Lovis_Wear_Gen1_Health", 100],
            [field, value]
        ]);
        runRpn(decode(update[1]), values);
        assert.equal(values.get("L:Lovis_Gen1_Online"), 0, field);
    }
});

test("Classic generator status rejects stopped and zero-voltage sources despite output-current readings", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    assert.ok(update, "Classic electrical callback missing");
    for (const [rpm, generatorVolts, mainVolts] of [
        [0, 0, 0],
        [0, 0, 25.394],
        [0, 28, 28],
        [150, 0, 25.394]
    ]) {
        const values = new Map([["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", mainVolts]]);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1);
            values.set(`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1);
            values.set(`A:GENERAL ENG RPM:${engine}`, rpm);
            values.set(`A:GENERAL ENG PCT MAX RPM:${engine}`, 50);
            values.set(`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1);
            values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, 20);
            values.set(`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, generatorVolts);
        }
        runRpn(decode(update[1]), values);
        for (const engine of [1, 2])
            assert.equal(values.get(`L:Lovis_Gen${engine}_Online`), 0,
                `generator ${engine}: RPM=${rpm}, generator=${generatorVolts} V, main=${mainVolts} V`);
    }
});

test("suspended random generator faults do not create misleading fault flags", () => {
    const draws = [0, 0.4];
    const { values, instrument } = fixture(() => draws.shift() ?? 1);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("L:Lovis_Fail_GenReg1", 1);
    values.set("L:Lovis_Fault_Eng1", 8);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Fail_GenReg1"), 1);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 8);
    assert.ok(!values.get("L:Lovis_Fail_Gen1"));
    assert.ok(!values.get("L:Lovis_Fail_Gen2"));
    assert.ok(!values.get("L:Lovis_Fail_GenReg2"));
    assert.equal(instrument.eventLog.length, 0);
});

test("repeated identical maintenance events do not flood the log", () => {
    const { values, instrument } = fixture();
    instrument.recordLog("CHT1:261");
    instrument.recordLog("CHT1:261");
    assert.equal(instrument.eventLog.length, 1);
    instrument.recordLog("CHT2:261");
    instrument.recordLog("CHT1:261");
    assert.equal(instrument.eventLog.length, 3);
    assert.equal(values.get("L:Lovis_Log_Count"), 3);
});

test("Classic cockpit dimmer uses stable voltage steps and restores the pilot setting", () => {
    for (const name of ["dc3_interior.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Component ID="Lovis_Cockpit_Light_Dimming"[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
        assert.ok(update, name);
        const values = new Map([["L:Lovis_Last_Dim_Factor", 1]]);
        for (const index of [3, 5, 21, 22]) values.set(`A:LIGHT POTENTIOMETER:${index}`, 50);
        for (const [factor, expected] of [[0.82, 40], [0.83, 40], [1, 50], [0, 50], [0.5, 17.5], [1, 50]]) {
            values.set("L:Lovis_Bus_Brightness_Factor", factor);
            for (const event of runRpn(decode(update[1]), values)) {
                const match = event.name.match(/^K:LIGHT_POTENTIOMETER_(\d+)_SET$/);
                assert.ok(match, event.name);
                values.set(`A:LIGHT POTENTIOMETER:${match[1]}`, event.value);
            }
            assert.equal(values.get("A:LIGHT POTENTIOMETER:21"), expected, `${name}, factor ${factor}`);
        }
    }
});

test("Classic cockpit dimmer preserves pilot settings across power loss while dimmed", () => {
    const source = readCockpitRpn("dc3_interior.xml");
    const update = source.match(/<Component ID="Lovis_Cockpit_Light_Dimming"[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    assert.ok(update);
    const values = new Map([["L:Lovis_Last_Dim_Factor", 1]]);
    for (const index of [3, 5, 21, 22]) values.set(`A:LIGHT POTENTIOMETER:${index}`, 50);
    const step = factor => {
        values.set("L:Lovis_Bus_Brightness_Factor", factor);
        for (const event of runRpn(decode(update[1]), values)) {
            const match = event.name.match(/^K:LIGHT_POTENTIOMETER_(\d+)_SET$/);
            assert.ok(match, event.name);
            values.set(`A:LIGHT POTENTIOMETER:${match[1]}`, event.value);
        }
    };

    step(0.82);
    step(0);
    step(0.82);
    for (const index of [3, 5, 21, 22])
        assert.equal(values.get(`A:LIGHT POTENTIOMETER:${index}`), 40, `pot ${index} after power restoration`);
    step(0);
    values.set("A:LIGHT POTENTIOMETER:5", 30);
    values.set("A:LIGHT POTENTIOMETER:3", 0);
    values.set("A:LIGHT POTENTIOMETER:22", 100);
    step(0.82);
    assert.equal(values.get("A:LIGHT POTENTIOMETER:5"), 24, "pilot adjustment while unpowered");
    assert.equal(values.get("A:LIGHT POTENTIOMETER:3"), 0);
    assert.equal(values.get("A:LIGHT POTENTIOMETER:22"), 80);
    assert.equal(values.get("A:LIGHT POTENTIOMETER:21"), 40);
    step(1);
    assert.equal(values.get("A:LIGHT POTENTIOMETER:5"), 30);
    assert.equal(values.get("A:LIGHT POTENTIOMETER:21"), 50);
});

test("Classic cockpit dimmer initializes from pilot settings on first power-up", () => {
    const source = readCockpitRpn("dc3_interior.xml");
    const update = source.match(/<Component ID="Lovis_Cockpit_Light_Dimming"[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    assert.ok(update);
    const values = new Map([
        ["L:Lovis_Bus_Brightness_Factor", 0.82],
        ["A:LIGHT POTENTIOMETER:3", 10],
        ["A:LIGHT POTENTIOMETER:5", 25],
        ["A:LIGHT POTENTIOMETER:21", 50],
        ["A:LIGHT POTENTIOMETER:22", 100]
    ]);
    const events = runRpn(decode(update[1]), values);
    assert.deepEqual(events.map(event => event.value), [8, 20, 40, 80]);
});

test("Classic cockpit dimmer balances the strict RPN stack during a power cycle", () => {
    const source = readCockpitRpn("dc3_interior.xml");
    const update = source.match(/<Component ID="Lovis_Cockpit_Light_Dimming"[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    assert.ok(update);
    const code = parseStrictRpn(update[1]);
    const machine = new StrictRpnMachine({
        "L:Lovis_Last_Dim_Factor": 1,
        "A:LIGHT POTENTIOMETER:3": 50,
        "A:LIGHT POTENTIOMETER:5": 50,
        "A:LIGHT POTENTIOMETER:21": 50,
        "A:LIGHT POTENTIOMETER:22": 50
    }, (state, name, value) => {
        const event = name.match(/^K:LIGHT_POTENTIOMETER_(\d+)_SET$/);
        if (event) state.set(`A:LIGHT POTENTIOMETER:${event[1]}`, value);
    });
    for (const factor of [0.82, 0, 0.82, 1]) {
        machine.set("L:Lovis_Bus_Brightness_Factor", factor);
        machine.execute(code);
        assert.deepEqual(machine.stack, [], `factor ${factor}`);
    }
    assert.equal(machine.get("A:LIGHT POTENTIOMETER:21"), 50);
});

test("takeoff-climb CHT does not trigger the former 245 C damage rule", () => {
    for (const engine of [1, 2]) {
        for (const [temperature, expectFault] of [[250, false], [260, false], [261, true]]) {
            const { values, instrument } = fixture();
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:GENERAL ENG RPM:${engine}`, 2550);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 41);
            values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, temperature);
            instrument.evaluateWearAndBathtub(3);
            assert.equal(Boolean((values.get(`L:Lovis_Fault_Eng${engine}`) || 0) & 4), expectFault);
            const wear = 100 - values.get(`L:Lovis_Wear_Eng${engine}_Health`);
            assert.ok(expectFault ? wear > 0.7 : wear < 0.001, `${engine}: ${temperature} C, wear ${wear}`);
        }
    }
});

test("Classic ammeters mirror signed SHIP battery current and clamp to the dial range", () => {
    for (const name of ["dc3_interior.xml"]) {
        const source = readCockpitRpn(name);
        assert.doesNotMatch(source, /<UseTemplate Name="Duckworks_GEN_AMP_Template">/, name);
        for (const needle of ["GAUGE_ndl_ampsB", "GAUGE_ndl_ampsA"]) {
            const animations = [...source.matchAll(new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`, "g"))];
            assert.equal(animations.length, 1, `${name}: one ${needle} animation`);
            for (const [amps, expected] of [[100, 0], [18, 62], [0, 80], [-41, 121], [-100, 160]]) {
                const values = new Map([
                    ["L:Lovis_Persistence_Ready", 2],
                    ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
                    ["L:Lovis_Model_Battery_Current", amps],
                    ["L:Lovis_Model_Gen1_Amps", 35]
                ]);
                runRpn(decode(animations[0][1]) + " (>L:Test_Ammeter, number)", values);
                assert.equal(values.get("L:Test_Ammeter"), expected, `${name}: ${needle} at ${amps} A`);
                values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
                runRpn(decode(animations[0][1]) + " (>L:Test_Ammeter, number)", values);
                assert.equal(values.get("L:Test_Ammeter"), 80, `${name}: ${needle} with SHIP off`);
            }
        }
    }
});

test("Classic indications fall back to native power when the electrical owner stops", () => {
    const source = cockpits[0];
    const voltage = source.match(/<ANIM_NAME>GAUGE_ndl_volt<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const current = source.match(/<ANIM_NAME>GAUGE_ndl_ampsB<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const temperature = source.match(/<ANIM_NAME>GAUGE_ndl_carbtemp<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const values = new Map([
        ["L:Lovis_Persistence_Ready", -2],
        ["L:Lovis_Calc_Bus_Volts", 10],
        ["L:Lovis_Model_Battery_Current", 50],
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 10],
        ["A:RECIP CARBURETOR TEMPERATURE:1", 20]
    ]);
    runRpn(decode(voltage) + " (>L:Test_Voltage, number)", values);
    runRpn(decode(current) + " (>L:Test_Current, number)", values);
    runRpn(decode(temperature) + " (>L:Test_Temperature, number)", values);
    assert.equal(values.get("L:Test_Voltage"), 28);
    assert.equal(values.get("L:Test_Current"), 70);
    assert.equal(values.get("L:Test_Temperature"), 70);
    values.set("L:Lovis_Persistence_Ready", 2);
    runRpn(decode(temperature) + " (>L:Test_Temperature, number)", values);
    assert.equal(values.get("L:Test_Temperature"), 0);
});

test("Classic battery ammeters follow the electrical callback for discharge and charging", () => {
    const source = rpnCockpits[0];
    const update = decode(source.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/)[1]);
    const needles = ["GAUGE_ndl_ampsB", "GAUGE_ndl_ampsA"].map(name =>
        decode(source.match(new RegExp(`<ANIM_NAME>${name}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`))[1]));
    const values = new Map([
        ["L:Lovis_Persistence_Ready", 2],
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["L:Lovis_Battery_Charge_Pct", 50],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 25],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 30]
    ]);
    function check(expected) {
        runRpn(update, values);
        for (const needle of needles) {
            runRpn(needle + " (>L:Test_Ammeter, number)", values);
            assert.ok(Math.abs(values.get("L:Test_Ammeter") - expected) < 1e-8);
        }
    }
    check(50);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("L:1:Lovis_Gen1_CutIn_Latched", 1);
    values.set("A:GENERAL ENG RPM:1", 1400);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
    check(114.63);
    values.set("L:Lovis_Battery_Charge_Pct", 100);
    check(80);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    check(80);
});

test("Classic oil annunciators use the 6 V lamp floor and native fallback", () => {
    const source = cockpits[0];
    for (const engine of [1, 2]) {
        const lamp = source.match(new RegExp(
            `<Component ID="oil_low_eng${engine}"[\\s\\S]*?<EMISSIVE_CODE>([\\s\\S]*?)</EMISSIVE_CODE>`));
        assert.ok(lamp, `Missing engine ${engine} oil annunciator`);
        const values = new Map([
            ["L:Lovis_Persistence_Ready", 2],
            ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28],
            [`A:ENG OIL PRESSURE:${engine}`, 0]
        ]);
        for (const [modeledVolts, expected] of [[5.999, 0], [6, 0], [6.001, 1], [5.999, 0]]) {
            values.set("L:Lovis_Calc_Bus_Volts", modeledVolts);
            runRpn(decode(lamp[1]) + " (>L:Test_OilLamp, bool)", values);
            assert.equal(values.get("L:Test_OilLamp"), expected, `engine ${engine}, ${modeledVolts} V`);
        }
        for (const ready of [0, 1, -2]) {
            values.set("L:Lovis_Persistence_Ready", ready);
            values.set("L:Lovis_Calc_Bus_Volts", 0);
            runRpn(decode(lamp[1]) + " (>L:Test_OilLamp, bool)", values);
            assert.equal(values.get("L:Test_OilLamp"), 1, `engine ${engine}, owner ${ready}`);
        }
    }
});

test("Classic bus voltage and brightness follow the native battery, CART, and generator sources", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    const code = decode(update[1]);
    const values = new Map([
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 25.4],
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 250],
        ["L:Lovis_Battery_Charge_Pct", 30]
    ]);
    const check = (expected, nominalVoltage) => {
        runRpn(code, values);
        assert.ok(Math.abs(values.get("L:Lovis_Calc_Bus_Volts") - expected) < 1e-8);
        assert.ok(Math.abs(values.get("L:Lovis_Bus_Brightness_Factor") - Math.min(1, expected / nominalVoltage) ** 2) < 1e-8);
    };
    check(25.4, 24);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28.5);
    check(28.5, 28.5);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 0);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 25.4);
    check(25.4, 24);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("L:1:Lovis_Gen1_CutIn_Latched", 1);
    values.set("A:GENERAL ENG RPM:1", 1400);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
    check(28, 28.5);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 0);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 25.4);
    check(25.4, 24);
});

test("Classic SHIP starter sag reaches the provisional targets without altering other sources", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    const code = decode(update[1]);
    const values = new Map([
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 101.31],
        ["L:Lovis_Battery_Charge_Pct", 94],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24.509],
        ["L:Lovis_Starter_Energizer_On", 1],
        ["A:ELECTRICAL CIRCUIT AMPS:Starter_Energizer", 78.78],
        ["L:SWITCH_Starter", 2],
        ["L:mesh_Starter", 1]
    ]);
    function modeled() {
        runRpn(code, values);
        return values.get("L:Lovis_Calc_Bus_Volts");
    }
    const baseline = 24.934;
    const energizer = modeled();
    assert.ok(baseline - energizer >= 2 && baseline - energizer <= 3);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24.528);
    values.set("L:Lovis_Starter_Mesh_Load", 1);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Mesh", 17.52);
    values.set("L:mesh_Starter", 2);
    const both = modeled();
    assert.ok(energizer - both >= 1 && energizer - both <= 2);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24.406);
    values.set("L:Lovis_Starter_Energizer_On", 0);
    values.set("L:Lovis_Starter_Mesh_Load", 0);
    values.set("A:GENERAL ENG STARTER ACTIVE:2", 1);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_2", 149.18);
    const cranking = modeled();
    assert.ok(baseline - cranking >= 3 && baseline - cranking <= 5);
    assert.ok(energizer - cranking >= 1 && energizer - cranking <= 2);
    values.set("L:SWITCH_Starter", 1);
    values.set("L:mesh_Starter", 1);
    assert.equal(modeled(), 24.406);
    values.set("L:SWITCH_Starter", 2);
    values.set("L:mesh_Starter", 2);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1);
    assert.equal(modeled(), 24.406);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 0);
    values.set("A:EXTERNAL POWER ON:External_Power", 1);
    assert.equal(modeled(), 24.406);
    values.set("A:EXTERNAL POWER ON:External_Power", 0);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    assert.equal(modeled(), 24.406);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
    assert.equal(modeled(), 24.406);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 101.31);
    values.set("A:GENERAL ENG STARTER ACTIVE:2", 0);
    values.set("L:Lovis_Starter_Energizer_On", 1);
    values.set("L:Lovis_Starter_Mesh_Load", 1);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Energizer", 40);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Mesh", 10);
    assert.ok(Math.abs(modeled() - (24.406 - 40 * 0.0254 - 10 * 0.074)) < 1e-8);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Energizer", 0);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Mesh", 0);
    assert.equal(modeled(), 24.406);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Energizer", 400);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_Mesh", 40);
    assert.ok(Math.abs(modeled() - (24.406 - 2.5 - 1.6)) < 1e-8);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("L:1:Lovis_Gen1_CutIn_Latched", 1);
    values.set("A:GENERAL ENG RPM:1", 1400);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    assert.equal(modeled(), 24.406);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 0);
    values.set("L:Lovis_Starter_Energizer_On", 0);
    values.set("L:Lovis_Starter_Mesh_Load", 0);
    values.set("L:SWITCH_Starter", 0);
    values.set("L:mesh_Starter", 0);
    values.set("A:GENERAL ENG STARTER ACTIVE:1", 1);
    values.set("A:ELECTRICAL CIRCUIT AMPS:Starter_1", 75);
    assert.ok(Math.abs(modeled() - (24.406 - 1 - 0.65)) < 1e-8);
});

test("Classic charging reserve stays separate from native generator output readings", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    const code = decode(update[1]);
    const values = new Map([
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28],
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", -100],
        ["L:Lovis_Battery_Charge_Pct", 50]
    ]);
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1);
        values.set(`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 1400);
        values.set(`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 28);
        values.set(`L:1:Lovis_Gen${engine}_CutIn_Latched`, 1);
        values.set(`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1);
        values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, 20);
    }
    for (const [soc, charging] of [[0, 49.73], [30, 49.73], [50, 34.63], [80, 15.10], [95, 4], [99, 1.95], [100, 0]]) {
        values.set("L:Lovis_Battery_Charge_Pct", soc);
        runRpn(code, values);
        assert.ok(Math.abs(values.get("L:Lovis_Model_Battery_Current") + charging) < 1e-8, `SOC ${soc}`);
        assert.equal(values.get("L:Lovis_Model_Gen1_Amps"), 20);
        assert.equal(values.get("L:Lovis_Model_Gen2_Amps"), 20);
    }
    values.set("L:Lovis_Battery_Charge_Pct", 50);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", -4);
    values.set("L:1:Lovis_Gen2_CutIn_Latched", 0);
    values.set("A:ELECTRICAL GENERATOR AMPS:RH_Alternator", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), -4);
    assert.equal(values.get("L:Lovis_Model_Gen1_Amps"), 20);
    assert.equal(values.get("L:Lovis_Model_Gen2_Amps"), 0);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), -34.63);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 0);
    values.set("A:ELECTRICAL GENERATOR AMPS:LH_Alternator", 0);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 25.4);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 30);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), 30);
    assert.equal(values.get("L:Lovis_Model_Gen1_Amps"), 0);
    assert.equal(values.get("L:Lovis_Calc_Bus_Volts"), 25.4);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28.5);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", -100);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), -34.63);
    assert.equal(values.get("L:Lovis_Calc_Bus_Volts"), 28.5);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), 0);
});

test("Classic charging starts above the source threshold and respects reserve bounds", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    const code = decode(update[1]);
    const values = new Map([
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 0],
        ["A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1],
        ["L:Lovis_Battery_Charge_Pct", 0]
    ]);
    for (const [volts, charge] of [[25.999, 0], [26, 0], [26.001, -49.73]]) {
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", volts);
        runRpn(code, values);
        assert.equal(values.get("L:Lovis_Model_Battery_Current"), charge, `${volts} V`);
    }
    for (const [reserve, charge] of [[-1, -49.73], [0, -49.73], [99, -1.95], [100, 0], [101, 0]]) {
        values.set("L:Lovis_Battery_Charge_Pct", reserve);
        runRpn(code, values);
        assert.ok(Math.abs(values.get("L:Lovis_Model_Battery_Current") - charge) < 1e-8, `${reserve}%`);
    }
    values.set("L:Lovis_Battery_Charge_Pct", 0);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Model_Battery_Current"), 0);
});

test("Classic electrical callback leaves the actual RPN stack balanced", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    for (const inputs of [
        {"A:ELECTRICAL MASTER BATTERY:Main_Battery": 1, "A:ELECTRICAL BATTERY LOAD:Main_Battery": 250,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 25.4, "L:Lovis_Battery_Charge_Pct": 30},
        {"A:ELECTRICAL MASTER BATTERY:Main_Battery": 1, "A:ELECTRICAL BATTERY LOAD:Main_Battery": -100,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28.5, "A:EXTERNAL POWER ON:External_Power": 1,
            "L:Lovis_Battery_Charge_Pct": 50},
        {}
    ]) {
        const machine = new StrictRpnMachine(inputs).execute(parseStrictRpn(update[1]));
        assert.deepEqual(machine.stack, []);
    }
});

test("Classic electrical samples identify SHIP and powered-bus transitions", () => {
    const update = rpnCockpits[0].match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
    const code = decode(update[1]);
    const values = new Map([["E:SIMULATION TIME", 100], ["L:Lovis_Battery_Charge_Pct", 94]]);
    for (const [ship, bus, expectedBus] of [[0, 0, 0], [1, 0, 0], [1, 25.4, 1], [0, 28.5, 1]]) {
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", ship);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", bus);
        runRpn(code, values);
        assert.equal(values.get("L:Lovis_Electrical_Sampled_Ship"), ship);
        assert.equal(values.get("L:Lovis_Electrical_Sampled_Bus_Powered"), expectedBus);
        assert.equal(values.get("L:Lovis_Electrical_Update_Time"), 100);
    }
});

test("single-generator operation does not apply the unvalidated overload wear rule", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
        assert.ok(update, `${name}: electrical update missing`);
        for (const engine of [1, 2]) {
            for (const fault of [0, 8]) {
                const values = new Map([
                    ["E:SIMULATION TIME", 100],
                    ["L:Lovis_Elec_LastTime", 99.5],
                    [`L:Lovis_Wear_Gen${engine}_Health`, 95],
                    [`L:Lovis_Fault_Eng${engine}`, fault],
                    [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
                    [`A:GENERAL ENG RPM:${engine}`, 1250],
                    [`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1],
                    [`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, 47.8],
                    ["A:LIGHT LANDING", 1],
                    ["L:Lovis_Battery_Charge_Pct", 50]
                ]);
                runRpn(decode(update[1]), values);
                assert.equal(values.get(`L:Lovis_Wear_Gen${engine}_Health`), 95, `${name}, generator ${engine}`);
                assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), fault, `${name}, generator ${engine}`);
            }
        }
    }
});

test("Classic ground pitot heat does not create an unsupported thermal trip or vacuum squawk", () => {
    for (const name of ["dc3_interior.xml"]) {
        const source = readCockpitRpn(name);
        const update = source.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/);
        assert.ok(update, `${name}: electrical update missing`);
        for (const faults of [0, 8]) {
            const values = new Map([
                ["E:SIMULATION TIME", 100],
                ["L:Lovis_Elec_LastTime", 99.5],
                ["L:Lovis_Pitot_GroundTimer", 300],
                ["L:Lovis_Fault_Sys", faults],
                ["A:SIM ON GROUND", 1],
                ["A:AMBIENT TEMPERATURE", 20],
                ["A:PITOT HEAT", 1]
            ]);
            const events = runRpn(decode(update[1]), values);
            assert.ok(!events.some(event => event.name === "K:PITOT_HEAT_OFF"), name);
            assert.equal(values.get("L:Lovis_Fault_Sys"), faults, name);
        }
    }
});

test("pump bypass clears only an owned pump failure, never an engine/fire or pre-existing failure", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Engine_Failure_Integration", engine, {
            BOOST_BUS_VOLTAGE: "(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, Volts)"
        });
        const values = new Map([[`L:Lovis_Fail_EngFPump${engine}`, 1]]);
        assert.equal(runRpn(code, values).length, 1);
        assert.equal(runRpn(code, values).length, 0);
        values.set(`A:GENERAL ENG FUEL PUMP ON:${engine}`, 1);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 14.5);
        assert.equal(runRpn(code, values).length, 0);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 14.501);
        assert.equal(runRpn(code, values).length, 1);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 0);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24);
        values.set(`L:Lovis_Fire_Eng${engine}`, 1);
        assert.equal(runRpn(code, values).length, 1);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 1);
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

test("Classic boost-pressure indications and failure bypass use modeled voltage with native fallback", () => {
    const source = cockpits[0];
    const instances = [...source.matchAll(/<UseTemplate Name="Lovis_Engine_Failure_Integration">([\s\S]*?)<\/UseTemplate>/g)];
    for (const engine of [1, 2]) {
        const instance = instances.find(match => match[1].includes(`<ID>${engine}</ID>`));
        const supply = instance && instance[1].match(/<BOOST_BUS_VOLTAGE>([\s\S]*?)<\/BOOST_BUS_VOLTAGE>/);
        assert.ok(supply, `Missing Classic engine ${engine} boost supply`);
        const failure = templateCode("Lovis_Engine_Failure_Integration", engine, {
            BOOST_BUS_VOLTAGE: supply[1],
            BOOST_THRESHOLD: "14.5",
            BOOST_EXTRA: `(A:LINE CONNECTION ON:'Fuel_Pump_${engine + 4}_Line'_n, bool)`
        });
        const pressure = source.match(new RegExp(
            `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
        assert.ok(pressure);
        for (const [ready, modeled, native, expected] of [
            [2, 14.5, 28, false], [2, 14.501, 28, true], [2, 28, 0, true],
            [0, 0, 28, true], [-2, 28, 14.5, false]
        ]) {
            const values = new Map([
                ["L:Lovis_Persistence_Ready", ready],
                ["L:Lovis_Calc_Bus_Volts", modeled],
                ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", native],
                [`L:Lovis_Fail_EngFPump${engine}`, 1],
                [`A:GENERAL ENG FUEL PUMP ON:${engine}`, 1],
                [`A:LINE CONNECTION ON:Fuel_Pump_${engine + 4}_Line`, 1],
                [`A:FUEL TANK SELECTOR:${engine}`, 1],
                [`A:FUEL SELECTED QUANTITY:${engine}`, 101]
            ]);
            runRpn(decode(pressure[1]) + " (>L:Test_FuelPressure, number)", values);
            assert.equal(values.get("L:Test_FuelPressure"), expected ? 12.5 : 0);
            runRpn(failure, values);
            assert.equal(Boolean(values.get(`A:ENG FAILED:${engine}`)), !expected);
        }
        const disconnected = new Map([
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Calc_Bus_Volts", 24],
            [`L:Lovis_Fail_EngFPump${engine}`, 1], [`L:Duckworks_Switch_Fuel_Pump_${engine}`, 1],
            [`A:FUEL SELECTED QUANTITY:${engine}`, 101],
            [`A:FUEL TANK SELECTOR:${engine}`, 1], [`A:LINE CONNECTION ON:Fuel_Pump_${engine + 4}_Line`, 0]
        ]);
        runRpn(decode(pressure[1]) + " (>L:Test_FuelPressure, number)", disconnected);
        assert.equal(disconnected.get("L:Test_FuelPressure"), 0);
        runRpn(failure, disconnected);
        assert.equal(disconnected.get(`A:ENG FAILED:${engine}`), 1);
    }
});

test("overheat latches instead of toggling itself off; overhaul clears owned failure and counters", () => {
    for (const xml of rpnCockpits) {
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

test("Classic tracks actual native charge with any source selected, without proxy drain", () => {
    for (const [battery, cart, external, load, expected] of [
        [0, 0, 0, 0, 60],
        [1, 0, 0, 37.6, 60 - 37.6 * 30 * 100 / (3600 * shipBatteryCapacityAh)],
        [0, 1, 0, 0, 60],
        [1, 1, 0, 0, 60],
        [1, 0, 1, 0, 60]
    ]) {
        const { values, instrument } = fixture();
        values.set("L:Lovis_Battery_Charge_Pct", 60);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", battery);
        values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", cart);
        values.set("A:EXTERNAL POWER ON", external);
        values.set("L:Lovis_Model_Battery_Current", load);
        values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", expected);
        instrument.updateNativeBattery(30);
        assert.ok(Math.abs(values.get("L:Lovis_Battery_Charge_Pct") - expected) < 1e-8,
            `battery=${battery}, cart=${cart}, external=${external}`);
    }
    const { values, instrument } = fixture();
    values.set("L:Lovis_Battery_Charge_Pct", 60);
    values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", 60);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    instrument.evaluateWearAndBathtub(30);
    assert.ok(Math.abs(values.get("L:Lovis_Battery_Charge_Pct") - 60) < 1e-8);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("L:Lovis_Model_Battery_Current", -20.5);
    values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", 60.25);
    instrument.updateNativeBattery(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 60.25);
});

test("zero engine health retains its degraded oil burn rate", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Wear_Eng1_Health", 0);
    values.set("L:Lovis_Wear_Eng2_Health", 0);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    instrument.evaluateWearAndBathtub(3);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Gal") - 28.9995) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Eng2_Oil_Gal") - 28.9995) < 1e-8);
});

test("normal gear and flap motion does not consume maintenance reserve", () => {
    for (const health of [0, 70, 100]) {
        const { values, instrument } = fixture();
        values.set("L:Lovis_Wear_Hyd_Health", health);
        values.set("L:Lovis_Hyd_Fluid_Pct", 80);
        values.set("A:GEAR LEFT POSITION", 100);
        instrument.evaluateWearAndBathtub(3);
        values.set("A:GEAR LEFT POSITION", 0);
        values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 25);
        instrument.evaluateWearAndBathtub(3);
        values.set("A:GEAR LEFT POSITION", 100);
        values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 0);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 80, `health=${health}`);
    }
});

test("wear cannot refill a depleted reservoir or repair a zero-health component", () => {
    const { values, instrument } = fixture();
    for (const name of ["L:Lovis_Eng1_Oil_Gal", "L:Lovis_Eng2_Oil_Gal",
        "L:Lovis_Hyd_Fluid_Pct", "L:Lovis_Wear_Eng1_Health",
        "L:Lovis_Wear_Eng2_Health", "L:Lovis_Wear_Gen1_Health",
        "L:Lovis_Wear_Gen2_Health", "L:Lovis_Wear_Vac_Health"]) {
        values.set(name, 0);
    }
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    values.set("A:GEAR LEFT POSITION", 10);
    instrument.evaluateWearAndBathtub(3);
    for (const name of ["L:Lovis_Eng1_Oil_Gal", "L:Lovis_Eng2_Oil_Gal",
        "L:Lovis_Hyd_Fluid_Pct", "L:Lovis_Wear_Eng1_Health",
        "L:Lovis_Wear_Eng2_Health", "L:Lovis_Wear_Gen1_Health",
        "L:Lovis_Wear_Gen2_Health", "L:Lovis_Wear_Vac_Health"]) {
        assert.equal(values.get(name), 0, name);
    }
    assert.equal(instrument.clampVar("L:Lovis_Eng1_Oil_Gal", 1, 5, 29), 1);
    assert.equal(instrument.clampVar("L:Lovis_Hyd_Fluid_Pct", 1, 10, 100), 1);
    values.set("L:Lovis_Eng1_Oil_Gal", 5.1);
    assert.equal(instrument.clampVar("L:Lovis_Eng1_Oil_Gal", -1, 5, 29), 5);
    values.set("L:Lovis_Eng1_Oil_Gal", 4);
    assert.equal(instrument.clampVar("L:Lovis_Eng1_Oil_Gal", -1, 5, 29), 4);
});

test("hydraulic bypass wear follows the flap valve, not the mechanical gear latch", () => {
    for (const variant of ["classic", "retrofit"]) {
        const xml = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        const block = xml.match(/<Update Id="hydraulic" Frequency="10">([\s\S]*?)<\/Update>/);
        assert.ok(block, variant);
        const code = decode(block[1].replace(/<!--[\s\S]*?-->/g, ""));
        const makeValues = () => new Map([
            ["E:SIMULATION TIME", 100.5], ["L:Lovis_Hyd_LastTime", 100],
            ["A:GENERAL ENG RPM:1", 1000], ["A:GENERAL ENG RPM:2", 0],
            ["L:Lovis_Hyd_Fluid_Pct", 80], ["L:Lovis_Wear_Hyd_Health", 60],
            ["L:Lovis_Fault_Sys", 0], ["L:Lovis_Hyd_BypassTimer", 16],
            ["L:FlapSelector", 0], ["L:FlapHandle", 1], ["L:DC3_Gear_latch", 1],
            ["A:GEAR LEFT POSITION", 100], ["A:TRAILING EDGE FLAPS LEFT PERCENT", 0],
            ["A:FLAPS HANDLE PERCENT", 0]
        ]);
        for (const selector of [0, 1]) {
            const values = makeValues();
            values.set("L:FlapSelector", selector);
            runRpn(code, values);
            assert.equal(values.get("L:Lovis_Hyd_BypassTimer"), 0, `${variant}: neutral`);
            assert.equal(values.get("L:Lovis_Wear_Hyd_Health"), 60, `${variant}: neutral health`);
            assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 80, `${variant}: neutral fluid`);
            assert.equal(values.get("L:Lovis_Fault_Sys"), 0, `${variant}: neutral fault`);
        }
        for (const handle of [0, 2]) {
            const values = makeValues();
            values.set("L:FlapSelector", 1);
            values.set("L:FlapHandle", handle);
            values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 50);
            values.set("A:FLAPS HANDLE PERCENT", 50);
            runRpn(code, values);
            assert.ok(Math.abs(values.get("L:Lovis_Wear_Hyd_Health") - 59.985) < 1e-8, `${variant}: commanded health`);
            assert.ok(Math.abs(values.get("L:Lovis_Hyd_Fluid_Pct") - 79.99) < 1e-8, `${variant}: commanded fluid`);
            assert.equal(values.get("L:Lovis_Fault_Sys"), 4, `${variant}: commanded fault`);
        }
        for (const [handle, position, speed] of [[0, 0, 0], [2, 100, 0], [2, 25, 98], [2, 50, 98]]) {
            const values = makeValues();
            values.set("L:FlapSelector", 1);
            values.set("L:FlapHandle", handle);
            values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", position);
            values.set("A:FLAPS HANDLE PERCENT", position);
            values.set("A:AIRSPEED INDICATED", speed);
            runRpn(code, values);
            assert.equal(values.get("L:Lovis_Hyd_BypassTimer"), 0, `${variant}: normal travel limit`);
            assert.equal(values.get("L:Lovis_Fault_Sys"), 0, `${variant}: no limit fault`);
            assert.equal(values.get("L:Lovis_Wear_Hyd_Health"), 60, `${variant}: no limit wear`);
            assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 80, `${variant}: no limit fluid loss`);
        }
    }
});

test("hydraulic XML bypass wear cannot repair zero health", () => {
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = readCockpitRpn(file);
        const healthLine = xml.match(/\(L:Lovis_Wear_Hyd_Health, number\) 0\.03 l10 \* -[^\r\n]*\(&gt;L:Lovis_Wear_Hyd_Health, number\)/);
        assert.ok(healthLine, `${file}: missing bypass wear`);
        for (const current of [0, 5, 10.01, 100]) {
            const health = new Map([["L:Lovis_Wear_Hyd_Health", current]]);
            runRpn("0.5 sp10 " + decode(healthLine[0]), health);
            assert.ok(Math.abs(health.get("L:Lovis_Wear_Hyd_Health") -
                Math.max(Math.min(current, 10), current - 0.015)) < 1e-8, `${file}: health=${current}`);
        }
    }
});

test("Retrofit uses the Classic electrical callback and cockpit indications", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    const retrofit = readCockpitRpn("dc3_interior_retrofit.xml");
    const update = xml => xml.match(/<Component ID="Duckworks_Internal">\s*(?:<!--[\s\S]*?-->\s*)*<Update Frequency="10">([\s\S]*?)<\/Update>/)[1];
    assert.equal(update(retrofit), update(classic));
    for (const needle of ["GAUGE_ndl_volt", "GAUGE_ndl_ampsA", "GAUGE_ndl_ampsB"]) {
        const pattern = new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`);
        assert.equal(retrofit.match(pattern)[1], classic.match(pattern)[1], needle);
    }
    const dimmer = xml => xml.match(/<Component ID="Lovis_Cockpit_Light_Dimming"[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1];
    assert.equal(dimmer(retrofit), dimmer(classic));
    const rearLight = xml => xml.match(/<Component ID="emissive_rearlights"[\s\S]*?<EMISSIVE_CODE>([\s\S]*?)<\/EMISSIVE_CODE>/)[1];
    assert.equal(rearLight(retrofit), rearLight(classic));
    for (const engine of [1, 2]) {
        const generator = retrofit.match(new RegExp(`<UseTemplate Name="Lovis_Generator_Isolation">\\s*<ID>${engine}</ID>([\\s\\S]*?)</UseTemplate>`));
        assert.ok(generator);
        assert.doesNotMatch(generator[1], /CUT_IN_RPM|DROP_RPM/);
        assert.match(retrofit, new RegExp(`<BOOST_EXTRA>\\(A:LINE CONNECTION ON:'Fuel_Pump_${engine + 4}_Line'_n, bool\\)</BOOST_EXTRA>`));
    }
});

test("Retrofit maintenance does not overwrite native battery charge or toggle generator failures", () => {
    const xml = readCockpitRpn("dc3_interior_retrofit.xml");
    const maintenance = xml.match(/<Component ID="Lovis_Wear_And_Servicing"[\s\S]*?<Update Frequency="10">([\s\S]*?)<\/Update>/);
    assert.ok(maintenance);
    assert.doesNotMatch(maintenance[1], /&gt;L:Lovis_Battery_Charge_Pct|TOGGLE_ALTERNATOR[12]_FAILURE/);
});

test("cockpit maintenance indicates zero health and unavailable readings distinctly", () => {
    const values = new Map([
        ["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
        ["L:DC3_manifold_gauge_select", 2],
        ["L:Lovis_Wear_Eng1_Health", 50], ["L:Lovis_Wear_Gen1_Health", 0],
        ["L:Lovis_Wear_Prop1_Health", NaN]
    ]);
    const nodes = new Map();
    let Maintenance;
    const source = fs.readFileSync(path.join(root, "html_ui", "Pages", "VCockpit", "Instruments",
        "LovisDC3", "LovisMaintenance2.js"), "utf8");
    vm.runInNewContext(source, {
        BaseInstrument: class { Update() {} },
        registerInstrument: (_name, constructor) => { Maintenance = constructor; },
        SimVar: { GetSimVarValue: name => values.has(name) ? values.get(name) : 100 }
    });
    const instrument = new Maintenance();
    instrument.querySelector = selector => {
        if (!nodes.has(selector)) nodes.set(selector, { style: {}, innerHTML: "" });
        return nodes.get(selector);
    };
    values.set("GENERAL ENG RPM:1", 0);
    values.set("GENERAL ENG RPM:2", 0);
    instrument.Update();
    assert.match(nodes.get("#m2-c1").innerHTML, /EG1:50%<br>GN1:0%/);
    assert.equal(nodes.get("#m2-c1").style.color, "#ff5252");
    assert.match(nodes.get("#m2-c2").innerHTML, /PR1:N\/A/);
    values.set("L:Lovis_Wear_Eng1_Health", NaN);
    values.set("L:Lovis_Wear_Gen1_Health", 100);
    instrument.Update();
    assert.match(nodes.get("#m2-c1").innerHTML, /EG1:N\/A<br>GN1:100%/);
    assert.equal(nodes.get("#m2-c1").style.color, "#ffffff");
    values.set("L:DC3_manifold_gauge_select", 1);
    values.set("L:Lovis_Wear_Hyd_Health", 0);
    values.set("L:Lovis_Wear_Flap_Health", 100);
    instrument.Update();
    assert.match(nodes.get("#m2-c1").innerHTML, /FLP:100%<br>HYD:0%/);
    assert.equal(nodes.get("#m2-c1").style.color, "#ff5252");
});

test("Classic wear preserves an empty battery rather than refilling it", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Battery_Charge_Pct", 0);
    assert.doesNotMatch(cockpits[0], /\(&gt;L:Lovis_Battery_Charge_Pct, number\)/);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("L:Lovis_Model_Battery_Current", 37.6);
    instrument.updateNativeBattery(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 0);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    values.set("L:Lovis_Model_Battery_Current", -23.75);
    instrument.updateNativeBattery(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 0);
    values.set("L:Lovis_Battery_Charge_Pct", 0.05);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", 0.05);
    instrument.updateNativeBattery(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 0.05);
});

test("Classic charge follows native state rather than modeled current or RPM", () => {
    for (const [battery, rpm, load, expected] of [
        [1, 1042.26, -20.5, 60 + 20.5 * 30 * 100 / (3600 * shipBatteryCapacityAh)],
        [1, 1248, 37.6294, 60 - 37.6294 * 30 * 100 / (3600 * shipBatteryCapacityAh)],
        [1, 2000, 0, 60],
        [0, 1042.26, -23.7488, 60]
    ]) {
        const { values, instrument } = fixture();
        values.set("L:Lovis_Battery_Charge_Pct", 60);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", battery);
        values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
        values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
        values.set("A:GENERAL ENG RPM:1", rpm);
        values.set("L:Lovis_Model_Battery_Current", load);
        values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", expected);
        instrument.updateNativeBattery(30);
        assert.ok(Math.abs(values.get("L:Lovis_Battery_Charge_Pct") - expected) < 1e-8,
            `battery=${battery}, rpm=${rpm}, native load=${load}`);
    }
});

test("Classic charge does not add a second integration step to native discharge or charging", () => {
    for (const [initial, load, seconds, capacity, expected] of [
        [60, 88.8, 360, 88.8, 50],
        [60, -20.5, 360, 88.8, 60 + 20.5 * 10 / 88.8],
        [60, -4.44, 360, 88.8, 60.5],
        [60, 177.6, 180, 88.8, 50],
        [60, 88.8, 360, 177.6, 55],
        [60, -20.5, 360, 177.6, 60 + 20.5 * 10 / 177.6],
        [1, 88.8, 360, 88.8, 0],
        [99, -105, 360, 88.8, 100],
        [99, -1, 60, 88.8, 99 + 100 / (60 * 88.8)]
    ]) {
        const { values, instrument } = fixture();
        instrument._automaticOwner.meta.classicShipBatteryCapacityAh = capacity;
        values.set("L:Lovis_Battery_Charge_Pct", initial);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
        values.set("L:Lovis_Model_Battery_Current", load);
        values.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", expected);
        instrument.updateNativeBattery(seconds);
        assert.ok(Math.abs(values.get("L:Lovis_Battery_Charge_Pct") - expected) < 1e-8,
            `initial=${initial}, load=${load}, seconds=${seconds}, capacity=${capacity}`);
    }
});

test("Classic battery rejects invalid native charge without overwriting its saved value", () => {
    for (const charge of [-1, 100.01, NaN, undefined]) {
        const { values, instrument } = fixture();
        values.set("L:Lovis_Battery_Charge_Pct", 60);
        const get = instrument._automaticOwner.get;
        instrument._automaticOwner.get = name => name === "ELECTRICAL BATTERY LEVEL:Main_Battery" ? charge : get(name);
        assert.throws(() => instrument.updateNativeBattery(), /invalid_native_battery_charge/);
        assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 60);
    }
});

test("Retrofit wear does not add a separate charge or discharge integration", () => {
    const { values, instrument } = fixture();
    instrument.aircraftVariant = "retrofit";
    values.set("L:Lovis_Battery_Charge_Pct", 60);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("A:GENERAL ENG RPM:1", 2000);
    instrument.evaluateWearAndBathtub(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 60);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 0);
    instrument.evaluateWearAndBathtub(30);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"), 60);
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
