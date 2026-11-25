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

test("single fuel needle uses the existing boost formula without changing Duckworks raw pressure", () => {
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
        "/": (a, b) => a / b, "min": Math.min, "max": Math.max,
        ">": (a, b) => Number(a > b), "<": (a, b) => Number(a < b),
        ">=": (a, b) => Number(a >= b), "<=": (a, b) => Number(a <= b),
        "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b),
        "|": (a, b) => a | b,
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

test("hydraulic gauge has one uninterrupted animation with working pressure branches", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const bodies = [...source.matchAll(/<ANIM_NAME>GAUGE_ndl_total_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/g)];
        assert.equal(bodies.length, 1, `${name}: exactly one pressure animation is required`);
        assert.doesNotMatch(bodies[0][1], /<!--/, `${name}: inline comments truncate the RPN`);
        const code = decode(bodies[0][1]) + " (>L:Test_Hydraulic_Animation, number)";
        for (const [selector, rpm1, rpm2, fluid, oat, expected] of [
            [0, 0, 0, 100, 20, 50],
            [0, 1000, 0, 100, 20, 70],
            [1, 1000, 0, 100, 20, 70 / 1.3],
            [0, 1000, 1000, 30, 20, 50],
            [0, 1000, 0, 100, -10, 76]
        ]) {
            const values = new Map([
                ["L:HydPumpSelectorHandle", selector],
                ["A:GENERAL ENG RPM:1", rpm1],
                ["A:GENERAL ENG RPM:2", rpm2],
                ["A:ENG HYDRAULIC PRESSURE:1", 2100],
                ["A:ENG HYDRAULIC PRESSURE:2", 1800],
                ["A:ENG OIL TEMPERATURE:1", 20],
                ["A:AMBIENT TEMPERATURE", oat],
                ["L:Lovis_Hyd_Fluid_Pct", fluid],
                ["L:hydpumpcount", 4]
            ]);
            assert.deepEqual(runRpn(code, values), []);
            assert.ok(Math.abs(values.get("L:Test_Hydraulic_Animation") - expected) < 1e-8, name);
        }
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

test("manual pump strokes respect the 10-unit cap and the shutoff valve", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const pump = source.match(/<NODE_ID>HydraulicHandPump<\/NODE_ID>[\s\S]*?<ONVAR>([\s\S]*?)<\/ONVAR>/);
        assert.ok(pump, `${name}: missing hand-pump interaction`);
        for (const [valve, count, expected] of [
            [1, 0, 1], [1, 9.65, 10], [1, 10, 10], [1, 10.6, 10], [0, 9.65, 9.65]
        ]) {
            const values = new Map([["L:HydShutOffValve", valve], ["L:hydpumpcount", count]]);
            assert.deepEqual(runRpn(decode(pump[1]), values), []);
            assert.equal(values.get("L:hydpumpcount"), expected, name);
        }
    }
});

test("stored hydraulic services require the calibrated 500-PSI pressure threshold", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const ready = source.match(/\(L:hydpumpcount\) 4\.0 &gt;= \(L:totalhydraulicpress\) 16\.6667 &gt;= or if\{\s*1 \(&gt;L:hydsystem_check\)\s*\} els\{\s*0 \(&gt;L:hydsystem_check\)\s*\}/);
        assert.ok(ready, `${name}: hydraulic readiness must use the minimum-pressure threshold`);
        const code = decode(ready[0]) + " (L:hydsystem_check) (>L:Test_Hydraulic_Ready, number)";
        for (const [pumpCount, enginePressure, expected] of [
            [4.0916, 0, 1],
            [4.0, 0, 1],
            [3.9999, 0, 0],
            [0, 16.6667, 1],
            [0, 16.6666, 0],
            [3.9999, 16.6667, 1]
        ]) {
            const values = new Map([
                ["L:hydpumpcount", pumpCount],
                ["L:totalhydraulicpress", enginePressure]
            ]);
            assert.deepEqual(runRpn(code, values), []);
            assert.equal(values.get("L:Test_Hydraulic_Ready"), expected, name);
        }

        assert.match(source, /\(L:DC3_lever_cowl_flaps0, number\) 3 == \(L:hydsystem_check\) 1 == and if\{/);
        assert.match(source, /\(L:DC3_lever_cowl_flaps1, number\) 3 == \(L:hydsystem_check\) 1 == and if\{/);
        assert.match(source, /\(L:hydsystem_check\) 1 == \(A:General eng combustion:1,bool\) 0 == and \(A:General eng combustion:2,bool\) 0 == and if\{/);
        assert.match(source, /\} els\{\s*\(A:General eng combustion:1,bool\) \(A:General eng combustion:2,bool\) or/);
    }
});

test("Classic preserves hand-pumped flap position through engine start and shutdown", () => {
    const source = rpnCockpits[0];
    const init = source.match(/(\(L:flapfuncinit,bool\) 0 == if\{[\s\S]*?1 \(&gt;L:flapfuncinit,bool\)\s*\})/);
    assert.ok(init, "Missing flap initialization");
    const initial = new Map([
        ["A:TRAILING EDGE FLAPS LEFT PERCENT", 75],
        ["A:TRAILING EDGE FLAPS RIGHT PERCENT", 75]
    ]);
    runRpn(decode(init[1]), initial);
    assert.equal(initial.get("L:flap_noncombustioncheck"), 75);
    const body = source.match(/(\(L:hydsystem_check\) 1 == \(A:General eng combustion:1,bool\)[\s\S]*?1 \(&gt;L:init_flap,bool\)\s*\})/);
    assert.ok(body, "Missing manual-to-native flap handoff");
    const code = decode(body[1]);
    for (const [manual, detent] of [[0, 0], [20, 0], [40, 1], [60, 2], [80, 3], [100, 4], [75, 3]]) {
        const values = new Map([
            ["L:hydsystem_check", 1],
            ["L:FlapHandle", 1],
            ["L:flap_noncombustioncheck", manual],
            ["L:Leftflapnoncombust", manual],
            ["L:rightflapnoncombust", manual],
            ["A:General eng combustion:1", 1],
            ["L:combustionachieved", 1],
            ["L:init_flap", 0]
        ]);
        const events = runRpn(code, values);
        assert.equal(events.find(event => event.name === "K:FLAPS_DETENTS_SET").value, detent, `manual ${manual}`);
        assert.equal(values.get("L:flap_noncombustioncheck"), manual);
        values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 50);
        values.set("A:TRAILING EDGE FLAPS RIGHT PERCENT", 50);
        runRpn(code, values);
        assert.equal(values.get("L:flap_noncombustioncheck"), 50);
        values.set("A:General eng combustion:1", 0);
        values.set("L:combustionachieved", 0);
        values.set("L:init_flap", 0);
        runRpn(code, values);
        assert.equal(values.get("L:Leftflapnoncombust"), 50);
        assert.equal(values.get("L:rightflapnoncombust"), 50);
    }
});

test("Classic restores right fuel selector for both native main-tank variants", () => {
    const body = rpnCockpits[0].match(/(\(A:FUEL TANK SELECTOR:2,number\) 0 ==[\s\S]*?\(A:FUEL TANK SELECTOR:2,number\) 5 == if\{ 4 \(&gt;L:RightFuelSelector, number\) \})/);
    assert.ok(body, "Missing right fuel selector initialization");
    for (const [native, expected] of [[0, 0], [4, 1], [2, 2], [19, 2], [3, 3], [20, 3], [5, 4]]) {
        const values = new Map([
            ["A:FUEL TANK SELECTOR:2", native],
            ["L:RightFuelSelector", -1]
        ]);
        runRpn(decode(body[1]), values);
        assert.equal(values.get("L:RightFuelSelector"), expected, `native selector ${native}`);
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
                [`A:FUEL TANK SELECTOR:${engine}`, 1]
            ]);
            runRpn(decode(pressure[1]) + " (>L:Test_FuelPressure, number)", values);
            assert.equal(values.get("L:Test_FuelPressure"), expected ? 12.5 : 0);
            runRpn(failure, values);
            assert.equal(Boolean(values.get(`A:ENG FAILED:${engine}`)), !expected);
        }
        const disconnected = new Map([
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Calc_Bus_Volts", 24],
            [`L:Lovis_Fail_EngFPump${engine}`, 1], [`L:Duckworks_Switch_Fuel_Pump_${engine}`, 1],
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

test("zero engine and hydraulic health retain their degraded wear rates", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Wear_Eng1_Health", 0);
    values.set("L:Lovis_Wear_Eng2_Health", 0);
    values.set("L:Lovis_Wear_Hyd_Health", 0);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    instrument.lastGearPct = 0;
    values.set("A:GEAR LEFT POSITION", 10);
    instrument.evaluateWearAndBathtub(3);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Gal") - 28.9995) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Eng2_Oil_Gal") - 28.9995) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Hyd_Fluid_Pct") - 99.8) < 1e-8);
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
    instrument.lastGearPct = 0;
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

test("hydraulic XML wear cannot refill depleted fluid or repair zero health", () => {
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = readCockpitRpn(file);
        const healthLine = xml.match(/\(L:Lovis_Wear_Hyd_Health, number\) 0\.03 l10 \* -[^\r\n]*\(&gt;L:Lovis_Wear_Hyd_Health, number\)/);
        const seepage = xml.match(/\(L:Lovis_Hyd_Fluid_Pct, number\)\s+0\.015 \(L:Lovis_Wear_Hyd_Health, number\) 75 &lt; if\{ 2\.5 \* \} l0 \* -\s+[^\r\n]*\(&gt;L:Lovis_Hyd_Fluid_Pct, number\)/);
        assert.ok(healthLine, `${file}: missing bypass wear`);
        assert.ok(seepage, `${file}: missing seepage`);
        for (const current of [0, 5, 10.01, 100]) {
            const health = new Map([["L:Lovis_Wear_Hyd_Health", current]]);
            runRpn("0.5 sp10 " + decode(healthLine[0]), health);
            assert.ok(Math.abs(health.get("L:Lovis_Wear_Hyd_Health") -
                Math.max(Math.min(current, 10), current - 0.015)) < 1e-8, `${file}: health=${current}`);
            const fluid = new Map([["L:Lovis_Hyd_Fluid_Pct", current], ["L:Lovis_Wear_Hyd_Health", 50]]);
            runRpn("0.5 sp0 " + decode(seepage[0]), fluid);
            assert.ok(Math.abs(fluid.get("L:Lovis_Hyd_Fluid_Pct") -
                Math.max(Math.min(current, 10), current - 0.015 * 2.5 * 0.5)) < 1e-8, `${file}: fluid=${current}`);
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
