const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { parse: parseStrictRpn, Machine: StrictRpnMachine } =
    require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
const parkedOil = require("../src/maintenance/LovisParkedLeak.js");

const root = path.join(__dirname, "..");
const templates = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Engines.xml"), "utf8");
const persistence = fs.readFileSync(path.join(root, "src", "maintenance", "LovisAutomaticOwner20261122-gauge.js"), "utf8");
const shipBatteryCapacityAh = Number(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8")
    .match(/^consumer\.1\s*=.*?#Capacity:([\d.]+)/m)[1]);
const cockpits = ["dc3_interior.xml"].map(name =>
    fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8"));
const decode = text => text.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const generatorName = engine => engine === 1 ? "LH_Alternator" : "RH_Alternator";
const generatorLine = engine => engine === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line";

test("installed cockpit gauge avoids object-spread syntax rejected by Coherent", () => {
    const gauge = fs.readFileSync(path.join(root, "html_ui", "Pages", "VCockpit", "Instruments",
        "LovisDC3", "LovisPersistence.js"), "utf8");
    assert.equal(/\{\s*\.\.\./.test(gauge), false, "Cockpit gauge contains unsupported object spread");
    const planner = fs.readFileSync(path.join(root, "src", "maintenance", "LovisParkedLeak.js"), "utf8");
    assert.ok(gauge.replace(/\r\n/g, "\n").includes(planner.replace(/\r\n/g, "\n")),
        "Cockpit gauge does not contain the current parked-leak planner");
});

test("parked oil seepage follows elapsed real-time stages and tapers after five days", () => {
    const ounces = (start, end) => parkedOil.seepageGallons(75, start, end) * 128;
    for (const [start, end, expected] of [[0, 2, 5], [2, 6, 4.5], [6, 12, 2.5],
        [12, 24, 3.5], [24, 48, 7], [48, 72, 5], [72, 96, 3], [96, 120, 2]])
        assert.ok(Math.abs(ounces(start, end) - expected) < 1e-10);
    assert.ok(ounces(120, 144) > ounces(144, 168));
    assert.ok(ounces(144, 168) > 0);
    for (const boundary of [2, 6, 12, 24, 48, 72, 96, 120])
        assert.ok(ounces(boundary - 0.01, boundary) + 1e-10 >= ounces(boundary, boundary + 0.01),
            "seepage rate increased at " + boundary + " hours");
    assert.ok(Math.abs(ounces(0, 120) - 32.5) < 1e-10);
    assert.ok(Math.abs(parkedOil.seepageGallons(130 / 3, 0, 120) * 128 - 80) < 1e-10);
    assert.ok(Math.abs(ounces(0, 168) - ounces(0, 60) - ounces(60, 168)) < 1e-10);
    assert.ok(Math.abs(parkedOil.seepageGallons(100, 0, 12) * 128 - 4) < 1e-10);
    assert.ok(Math.abs(parkedOil.seepageGallons(10, 0, 12) * 128 - 48) < 1e-10);
    const late = parkedOil.seepageGallons(75, 1200, 1224);
    assert.ok(late > 0);
    assert.ok(Math.abs(parkedOil.seepageGallons(75, 1224, 1248) / late - 0.5) < 1e-12);
    const shutdown = Date.parse("2026-12-01T10:00:00Z");
    const day = 24 * 3600000;
    assert.ok(Math.abs(parkedOil.seepageBetween(75, shutdown, shutdown, shutdown + 5 * day) * 128 - 32.5) < 1e-10);
    assert.ok(Math.abs(parkedOil.seepageBetween(75, shutdown, shutdown, shutdown + 2 * day) +
        parkedOil.seepageBetween(75, shutdown, shutdown + 2 * day, shutdown + 5 * day) -
        parkedOil.seepageBetween(75, shutdown, shutdown, shutdown + 5 * day)) < 1e-10);
    assert.throws(() => parkedOil.seepageBetween(75, shutdown, shutdown + day, shutdown));
    assert.throws(() => parkedOil.seepageGallons(75, 12, 11));
    assert.throws(() => parkedOil.seepageGallons(NaN, 0, 12));
});

test("parked selector leaks are temperature-scaled and share available tank fuel", () => {
    assert.deepEqual(parkedOil.selectorLeaks([1, 2], [100, 100, 0, 0], 10, 8, [0, 0]),
        { remaining: [94, 94, 0, 0], leaked: [6, 6], nacelleLeaked: [0, 0] });
    assert.deepEqual(parkedOil.selectorLeaks([2, 2], [0, 10, 0, 0], -20, 1, [0, 0]),
        { remaining: [0, 0, 0, 0], leaked: [5, 5], nacelleLeaked: [0, 0] });
    assert.deepEqual(parkedOil.selectorLeaks([0, 1], [100, 0, 0, 0], -10, 1, [0, 0]),
        { remaining: [92.125, 0, 0, 0], leaked: [0, 7.875], nacelleLeaked: [0, 0] });
    assert.throws(() => parkedOil.selectorLeaks([5, 0], [1, 1, 1, 1], 0, 1, [0, 0]));
    assert.throws(() => parkedOil.selectorLeaks([1, 0], [1, 1, 1, 1], 0, 1, [-1, 0]));
});

test("pan collection shares capacity and removal empties previous contents", () => {
    const capacity = 42 * 54 * 2 / 231;
    const result = parkedOil.collect(true, capacity - 1, 0, 1, 1);
    assert.equal(result.oil, capacity - 0.5);
    assert.equal(result.fuel, 0.5);
    assert.equal(result.groundOil, 0.5);
    assert.equal(result.groundFuel, 0.5);
    assert.deepEqual(parkedOil.collect(false, 2, 1, 0.1, 0.2),
        { oil: 0, fuel: 0, groundOil: 0.1, groundFuel: 0.2 });
    assert.throws(() => parkedOil.collect(true, capacity, 1, 0, 0));
});

test("parked water accumulation accounts for fuel headspace and open strainers", () => {
    const result = parkedOil.waterAccumulation([1, 0], [1, 100, 50, 0], [100, 100, 100, 100],
        0, 100, 4, [0, 0, 0, 9999.999], [0, 5], [0, 0]);
    assert.deepEqual(result.remainingFuel, [0, 100, 50, 0]);
    assert.ok(Math.abs(result.tanks[0] - (0.02 - 1 / 30000)) < 1e-10);
    assert.equal(result.tanks[1], 0);
    assert.equal(result.tanks[2], 0.01);
    assert.equal(result.tanks[3], 10000);
    assert.deepEqual(result.strainers, [1, 5]);
    assert.throws(() => parkedOil.waterAccumulation([0, 0], [1, 0, 0, 0], [0, 100, 100, 100],
        0, 100, 4, [0, 0, 0, 0], [0, 0], [0, 0]));
});

test("ordinary overnight tank condensation stays below the visible water threshold", () => {
    const fullNight = parkedOil.waterAccumulation([0, 0], [0, 50, 90, 100], [100, 100, 100, 100],
        10, 100, 16, [0, 0, 0, 0], [0, 0], [0, 0]);
    for (const [actual, expected] of fullNight.tanks.map((value, i) => [value, [0.08, 0.04, 0.008, 0][i]]))
        assert.ok(Math.abs(actual - expected) < 1e-12);
    const first = parkedOil.waterAccumulation([0, 0], [0, 50, 90, 100], [100, 100, 100, 100],
        10, 100, 8, [0, 0, 0, 0], [0, 0], [0, 0]);
    const second = parkedOil.waterAccumulation([0, 0], [0, 50, 90, 100], [100, 100, 100, 100],
        10, 100, 8, first.tanks, [0, 0], [0, 0]);
    assert.deepEqual(second.tanks, fullNight.tanks);
});

test("parked timeline collects only after pan placement and uses real elapsed time", () => {
    const start = Date.parse("2026-12-01T10:00:00Z"), hour = 3600000;
    const initial = {
        timestamp: start, shutdown: [start, start], health: [75, 75], oil: [29, 29],
        pansInstalled: false, pans: [{oil: 0, fuel: 0}, {oil: 0, fuel: 0}],
        groundOil: [0, 0], groundFuel: [0, 0], groundNacelleFuel: [0, 0],
        selectors: [1, 0], nacelleRates: [0, 0],
        tanks: [100, 100, 100, 100], capacities: [100, 100, 100, 100],
        water: [0, 0, 0, 0], strainers: [0, 0], temperature: 10, humidity: 50,
        retainedMarker: "unchanged"
    };
    const placed = parkedOil.advanceParked(initial, start + hour, true);
    assert.equal(placed.retainedMarker, "unchanged");
    assert.equal(initial.timestamp, start);
    assert.ok(Math.abs(placed.groundOil[0] * 128 - 2.5) < 1e-10);
    assert.equal(placed.pans[0].oil, 0);
    const overnight = parkedOil.advanceParked(placed, start + 12 * hour, true);
    assert.ok(Math.abs(overnight.pans[0].oil * 128 - 9.5) < 1e-10);
    assert.ok(Math.abs(overnight.groundOil[0] * 128 - 2.5) < 1e-10);
    assert.ok(Math.abs(overnight.oil[0] - (29 - 12 / 128)) < 1e-10);
    assert.equal(overnight.tanks[0], 91);
    assert.equal(overnight.groundFuel[0], 9);
    assert.equal(overnight.strainers[0], 3);
    const removed = parkedOil.advanceParked(overnight, start + 12 * hour, false);
    assert.equal(removed.pans[0].oil, 0);
    assert.equal(removed.groundOil[0], overnight.groundOil[0]);
    assert.throws(() => parkedOil.advanceParked(overnight, start, true));
    assert.throws(() => parkedOil.advanceParked({...initial,
        pans: [{oil: 1, fuel: 0}, {oil: 0, fuel: 0}]}, start, false), /invalid_removed_pan_contents/);

    const fiveDays = parkedOil.advanceParked(initial, start + 120 * hour, false);
    let hourly = initial;
    for (let h = 1; h <= 120; h++)
        hourly = parkedOil.advanceParked(hourly, start + h * hour, false);
    for (const field of ["oil", "groundOil", "groundFuel", "groundNacelleFuel", "tanks", "water", "strainers"])
        for (let i = 0; i < fiveDays[field].length; i++)
            assert.ok(Math.abs(fiveDays[field][i] - hourly[field][i]) < 1e-8, field);

    const capacity = 42 * 54 * 2 / 231;
    const nearlyFull = {...initial, pansInstalled: true, selectors: [0, 0],
        pans: [{oil: capacity - 0.01, fuel: 0}, {oil: 0, fuel: 0}]};
    const overflow = parkedOil.advanceParked(nearlyFull, start + 2 * hour, true);
    assert.ok(Math.abs(overflow.pans[0].oil - capacity) < 1e-10);
    assert.ok(Math.abs(overflow.groundOil[0] - (5 / 128 - 0.01)) < 1e-10);
    assert.equal(overflow.groundFuel[0], 0);
    const dryOil = parkedOil.advanceParked({...initial, oil: [0.01, 0]}, start + 24 * hour, false);
    assert.equal(dryOil.oil[0], 0);
    assert.equal(dryOil.groundOil[0], 0.01);
    assert.equal(dryOil.groundOil[1], 0);
    dryOil.selectors[0] = 4;
    dryOil.shutdown[0] = 0;
    assert.equal(initial.selectors[0], 1);
    assert.equal(initial.shutdown[0], start);
    const shared = parkedOil.advanceParked({...initial, selectors: [1, 1], tanks: [1, 100, 100, 100],
        pansInstalled: true}, start + 2 * hour, true);
    assert.equal(shared.tanks[0], 0);
    assert.deepEqual(shared.groundFuel, [0.5, 0.5]);
    assert.deepEqual(shared.pans.map(pan => pan.fuel), [0, 0]);

    const mixed = parkedOil.advanceParked({...initial, selectors: [1, 1], tanks: [3, 100, 100, 100],
        nacelleRates: [0.75, 0], pansInstalled: true}, start + 2 * hour, true);
    assert.equal(mixed.tanks[0], 0);
    assert.deepEqual(mixed.groundFuel, [1, 1]);
    assert.equal(mixed.pans[0].fuel, 1);
    assert.equal(mixed.pans[1].fuel, 0);
    assert.deepEqual(mixed.groundNacelleFuel, [0, 0]);
    const mixedNoPan = parkedOil.advanceParked({...initial, selectors: [1, 1], tanks: [3, 100, 100, 100],
        nacelleRates: [0.75, 0]}, start + 2 * hour, false);
    assert.deepEqual(mixedNoPan.groundFuel, [1, 1]);
    assert.deepEqual(mixedNoPan.groundNacelleFuel, [1, 0]);

    const changing = {...initial, selectors: [1, 1], tanks: [1, 100, 100, 100],
        nacelleRates: [0.25, 0], pansInstalled: true,
        pans: [{oil: capacity - 0.1, fuel: 0}, {oil: 0, fuel: 0}]};
    const whole = parkedOil.advanceParked(changing, start + 12 * hour, true);
    let stepped = changing;
    for (let h = 1; h <= 120; h++)
        stepped = parkedOil.advanceParked(stepped, start + h * hour / 10, true);
    for (const field of ["oil", "fuel"])
        assert.ok(Math.abs(whole.pans[0][field] - stepped.pans[0][field]) < 1e-10, field);
    for (const field of ["groundOil", "groundFuel", "groundNacelleFuel", "water"])
        assert.ok(Math.abs(whole[field][0] - stepped[field][0]) < 1e-10, field);
});

test("parked owner plan starts without backdating and accepts changed fuel", () => {
    const fields = require("../src/maintenance/programs-template.json").metadata.fields;
    const values = fields.map(() => 0);
    const set = (name, value) => { values[fields.indexOf("L:Lovis_" + name)] = value; };
    const read = (plan, name) => plan.values[fields.indexOf("L:Lovis_" + name)];
    for (const id of [1, 2]) {
        set("Eng" + id + "_Oil_Gal", 29);
        set("Wear_Eng" + id + "_Health", 75);
    }
    set("OilDilutionFuel_1", 1.75);
    set("OilDilution_1", 1);
    const start = Date.parse("2026-12-01T10:00:00Z");
    const observed = {pansInstalled: false, selectors: [1, 0], tanks: [100, 100, 100, 100],
        capacities: [100, 100, 100, 100], temperature: 10, humidity: 50, nacelleRates: [0, 0]};
    const initial = parkedOil.planOwner(fields, values, start, observed);
    assert.equal(read(initial, "Parked_Accounted_Ms"), start);
    assert.equal(read(initial, "Eng1_Oil_Gal"), 29);
    assert.equal(values[fields.indexOf("L:Lovis_Parked_Initialized")], 0);
    const after = parkedOil.planOwner(fields, initial.values, start + 3600000,
        {...observed, pansInstalled: true});
    assert.equal(after.fuelBefore[0], 100);
    assert.equal(after.fuelAfter[0], 99.25);
    assert.ok(Math.abs(read(after, "Parked_Ground1_Oil_Gal") * 128 - 2.5) < 1e-10);
    const fraction = read(after, "Eng1_Oil_Gal") / 29;
    assert.ok(Math.abs(read(after, "OilDilutionFuel_1") - 1.75 * fraction) < 1e-10);
    assert.ok(Math.abs(read(after, "OilDilution_1") - fraction) < 1e-10);
    assert.equal(read(after, "Parked_Pan1_Oil_Gal"), 0);
    const refueled = parkedOil.planOwner(fields, after.values, start + 7200000, observed);
    assert.equal(refueled.fuelAfter[0], 99.25);
    const next = parkedOil.planOwner(fields, after.values, start + 7200000,
        {...observed, tanks: after.fuelAfter, pansInstalled: true});
    assert.ok(Math.abs(read(next, "Parked_Pan1_Oil_Gal") * 128 - 2.5) < 1e-10);
    assert.throws(() => parkedOil.planOwner(fields, initial.values, start - 1, observed));
});

test("parked apron states start both engines' throttle, propeller and mixture levers at zero", () => {
    for (const aircraft of ["lovis-c47", "lovis-c47-cargo", "lovis-c47-troop", "lovis-dc3",
        "lovis-dc3-cargo", "lovis-dc3-sleeper", "lovis-dc3-21-seat", "lovis-dc3-28-seat"]) {
        const state = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", aircraft, "apron.flt"), "utf8");
        for (const engine of [1, 2]) {
            const section = state.match(new RegExp("^\\[Engine Parameters\\." + engine +
                "\\.0\\]\\s*([\\s\\S]*?)(?=^\\[|$(?![\\s\\S]))", "m"));
            assert.ok(section, aircraft + " engine " + engine);
            for (const lever of ["ThrottleLeverPct", "PropellerLeverPct", "MixtureLeverPct"]) {
                const values = [...section[1].matchAll(new RegExp("^" + lever + "\\s*=\\s*(\\S+)\\s*$", "gm"))];
                assert.equal(values.length, 1, aircraft + " engine " + engine + " " + lever);
                assert.equal(Number(values[0][1]), 0, aircraft + " engine " + engine + " " + lever);
            }
        }
    }
});

test("Retrofit panel binds its GNS and KAP140 screen materials without removing the owner", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const panel = fs.readFileSync(path.join(aircraft, "panel.retrofit", "panel.cfg"), "utf8");
    const sections = [...panel.matchAll(/^\[VCockpit\d+\]\s*([\s\S]*?)(?=^\[|$(?![\s\S]))/gm)]
        .map(match => match[1]);
    for (const [texture, gauge] of [
        ["$AS140_Screen", "Generic/Autopilots/KAP140/KAP140.html"],
        ["$AS430_Screen", "NavSystems/WTGNSv2/WT430/WT430.html"],
        ["$AS530_Screen", "NavSystems/WTGNSv2/WT530/WT530.html"]
    ]) {
        const bindings = sections.filter(section => section.split(/\r?\n/).some(line =>
            line.trim() === "texture = " + texture));
        assert.equal(bindings.length, 1, texture);
        assert.ok(bindings[0].includes("htmlgauge00=" + gauge + ","), gauge);
        for (const [directory, name] of [["PaxLeftDoorMOD", "dc3PAXL"],
            ["cargoMOD", "dc3_Cargo"], ["PaxCargoMOD", "dc3_PaxCargo"]]) {
            const model = JSON.parse(fs.readFileSync(path.join(aircraft, "model." + directory,
                name + "_interior_LOD00.gltf"), "utf8"));
            assert.ok(model.materials.some(material => material.name === texture), directory + ": " + texture);
        }
    }
    assert.match(panel, /htmlgauge01=LovisDC3\/LovisPersistence.html/);
});

test("both cockpits retain native radios and one background owner without maintenance readouts", () => {
    for (const directory of ["panel", "panel.retrofit"]) {
        const panel = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
            directory, "panel.cfg"), "utf8");
        const overlays = [...panel.matchAll(/^htmlgauge\d+=LovisDC3\/([^,\r\n]+)/gm)]
            .map(match => match[1]);
        assert.deepEqual(overlays, ["LovisPersistence.html"], directory);
        for (const index of [1, 2])
            assert.ok(panel.includes("Generic/Radios/KX155A/KX155A.html?Index=" + index + ","), directory);
    }
});

test("Retrofit HTML instruments have explicit power circuits and independent radio indices", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const config = fs.readFileSync(path.join(aircraft, "panel.retrofit", "panel.xml"), "utf8");
    const systems = fs.readFileSync(path.join(aircraft, "systems.cfg"), "utf8");
    const instruments = [...config.matchAll(/<Instrument>([\s\S]*?)<\/Instrument>/g)]
        .map(match => match[1]);
    for (const [name, type, radioIndex] of [
        ["KAP140", "CIRCUIT_AUTOPILOT", null],
        ["AS430", "CIRCUIT_PFD", 2],
        ["AS530", "CIRCUIT_MFD", 1]
    ]) {
        const matches = instruments.filter(block => block.includes("<Name>" + name + "</Name>"));
        assert.equal(matches.length, 1, name);
        const supply = matches[0].match(/<Electric>\s*<Simvar name="CIRCUIT ON:(\d+)" unit="Boolean"\s*\/>\s*<\/Electric>/);
        assert.ok(supply, name + " requires its own circuit, not default legacy bus power");
        assert.match(systems, new RegExp("^circuit\\." + supply[1] + "=.*?#Type:" + type + "#", "m"));
        if (radioIndex !== null) {
            assert.ok(matches[0].includes("<NavIndex>" + radioIndex + "</NavIndex>"), name);
            assert.ok(matches[0].includes("<ComIndex>" + radioIndex + "</ComIndex>"), name);
        } else {
            const cockpit = fs.readFileSync(path.join(aircraft, "model.common", "dc3_interior_retrofit.xml"), "utf8");
            const template = cockpit.match(/<UseTemplate Name="ASOBO_KAP140_Template">([\s\S]*?)<\/UseTemplate>/)[1];
            assert.ok(template.includes("<CIRCUIT>" + supply[1] + "</CIRCUIT>"));
            assert.ok(template.includes("<FAILURE>(A:CIRCUIT ON:" + supply[1] + ", Bool)</FAILURE>"));
            const screen = cockpit.match(/<NODE_ID>AS140_Screen_1<\/NODE_ID>\s*<EMISSIVE_CODE>([^<]*)<\/EMISSIVE_CODE>/);
            assert.ok(screen, "KAP140 screen emissive");
            assert.equal(screen[1], "(A:CIRCUIT ON:" + supply[1] + ", Bool)", "KAP140 screen follows only its instrument circuit");
        }
    }
});

test("Retrofit retains shared Classic system templates without adopting Classic-only controllers", () => {
    const directory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common");
    const classic = fs.readFileSync(path.join(directory, "dc3_interior.xml"), "utf8");
    const retrofit = fs.readFileSync(path.join(directory, "dc3_interior_retrofit.xml"), "utf8");
    const templatesIn = source => new Set([...source.matchAll(/<UseTemplate Name="(Lovis_[^"]+)"/g)].map(match => match[1]));
    const classicOnly = new Set(["Lovis_Sperry_Pump_Selector", "Lovis_Sperry_Servo_Speed"]);
    const supported = templatesIn(retrofit);
    for (const name of templatesIn(classic))
        assert.equal(supported.has(name), !classicOnly.has(name), name);
    for (const name of ["CabinHeat", "Oxygen"])
        assert.ok(retrofit.includes('ModelBehaviorFile="LovisDC3\\' + name + '.xml"'));
    assert.match(retrofit, /<UseTemplate Name="ASOBO_KAP140_Template">/);
    assert.equal((retrofit.match(/<UseTemplate Name="Lovis_Cold_Hydraulic_Fluid"\/>/g) || []).length, 1);
});

test("C-47 flight model retains its variant references and independent icing trial", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes");
    const civilian = fs.readFileSync(path.join(aircraft, "lovis-dc3", "flight_model.cfg"), "utf8");
    const c47 = fs.readFileSync(path.join(aircraft, "lovis-c47", "flight_model.cfg"), "utf8");
    function setting(text, name) {
        const matches = [...text.matchAll(new RegExp(`^${name}\\s*=\\s*([\\d.]+)`, "gm"))];
        assert.equal(matches.length, 1, name);
        return Number(matches[0][1]);
    }
    assert.equal(setting(civilian, "max_gross_weight"), 26200);
    assert.equal(setting(c47, "max_gross_weight"), 31100);
    assert.equal(setting(civilian, "max_indicated_speed"), 190);
    assert.ok(Math.abs(setting(c47, "max_indicated_speed") * 1.150779 - 200) < 0.001);
    assert.ok(Math.abs(setting(civilian, "approach_speed") * 1.150779 - 97.5) < 0.001);
    assert.ok(Math.abs(setting(c47, "approach_speed") * 1.150779 - 87.5) < 0.001);
    assert.equal(setting(civilian, "icing_scalar"), 3);
    assert.equal(setting(c47, "icing_scalar"), 4);
    const withoutVariantSettings = text => text.replace(/^(max_gross_weight|CG_aft_limit|max_indicated_speed|approach_speed|icing_scalar)\s*=.*$/gm, "");
    assert.equal(withoutVariantSettings(c47), withoutVariantSettings(civilian));
    const mapping = require("../src/maintenance/programs-template.json").metadata.mappings
        .find(item => item.title === "Douglas DC-3 JK_C-47_NATS");
    assert.equal(mapping.airframe, "C-47");
});

test("C-47 configurations use the historical CG limits", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes");
    for (const model of ["lovis-c47", "lovis-c47-cargo", "lovis-c47-troop"]) {
        const config = fs.readFileSync(path.join(aircraft, model, "flight_model.cfg"), "utf8");
        assert.match(config, /^CG_forward_limit\s*=\s*0\.11\b/m, model);
        assert.match(config, /^CG_aft_limit\s*=\s*0\.28\b/m, model);
    }
});

test("LoVis DC-3 and C-47 have separate selectable aircraft and native flight models", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes");
    const dc3 = path.join(aircraft, "lovis-dc3");
    const c47 = path.join(aircraft, "lovis-c47");
    assert.deepEqual(fs.readdirSync(aircraft, { withFileTypes: true })
        .filter(entry => entry.isDirectory()).map(entry => entry.name).sort(),
    ["douglas-dc3", "lovis-c47", "lovis-c47-cargo", "lovis-c47-troop", "lovis-dc3",
        "lovis-dc3-21-seat", "lovis-dc3-28-seat", "lovis-dc3-cargo", "lovis-dc3-sleeper"]);
    const layout = JSON.parse(fs.readFileSync(path.join(root, "layout.json"), "utf8"));
    assert.equal(layout.content.some(entry =>
        /^SimObjects\/Airplanes\/(?:douglas-dc3-livery-PLmetal|JK_C-47_NATS)\//i.test(entry.path)), false);
    const sharedSound=layout.content.filter(entry=>/^SimObjects\/Airplanes\/douglas-dc3\//i.test(entry.path));
    assert.ok(sharedSound.some(entry=>entry.path==="SimObjects/Airplanes/douglas-dc3/sound/sound.xml"));
    assert.ok(sharedSound.every(entry=>/^SimObjects\/Airplanes\/douglas-dc3\/sound\/(?:sound\.xml|LovisPreheaterEngine(?:Inside)?_[01]\.wav|LovisTire(?:Blow|Flat)(?:Inside)?\.wav|LovisEngine(?:Backfire|Sputter|Knock)(?:Inside)?\.wav)$/.test(entry.path) ||
        /^SimObjects\/Airplanes\/douglas-dc3\/texture\/PANELSB_ALB\.PNG\.DDS(?:\.json)?$/.test(entry.path) ||
        entry.path==="SimObjects/Airplanes/douglas-dc3/model.PaxCargo/dc3_PaxCargo.xml"));
    const dc3Cfg = fs.readFileSync(path.join(dc3, "aircraft.cfg"), "utf8");
    const c47Cfg = fs.readFileSync(path.join(c47, "aircraft.cfg"), "utf8");
    const cargoCfg = fs.readFileSync(path.join(aircraft, "lovis-c47-cargo", "aircraft.cfg"), "utf8");
    const troopCfg = fs.readFileSync(path.join(aircraft, "lovis-c47-troop", "aircraft.cfg"), "utf8");
    assert.match(dc3Cfg, /title="LoVis DC-3 Classic"/);
    assert.match(dc3Cfg, /title="LoVis DC-3 Retrofit"/);
    assert.match(c47Cfg, /title="LoVis C-47 Classic"/);
    assert.match(c47Cfg, /title="LoVis C-47 Retrofit"/);
    assert.match(dc3Cfg, /model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisPaxRetrofit"/);
    assert.match(c47Cfg, /model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisPaxCargoRetrofit"/);
    assert.match(dc3Cfg, /ui_variation="VIP - Classic"/);
    assert.match(dc3Cfg, /ui_variation="VIP - Retrofit"/);
    assert.match(c47Cfg, /ui_variation="VIP - Classic"/);
    assert.match(c47Cfg, /ui_variation="VIP - Retrofit"/);
    for (const [directory, label] of [
        ["lovis-dc3-cargo", "Cargo"],
        ["lovis-dc3-21-seat", "21-Seat"],
        ["lovis-dc3-28-seat", "28-Seat"],
        ["lovis-dc3-sleeper", "Sleeper"]
    ]) {
        const variantCfg = fs.readFileSync(path.join(aircraft, directory, "aircraft.cfg"), "utf8");
        assert.match(variantCfg, new RegExp(`ui_variation="${label} Configuration - Classic"`));
        assert.match(variantCfg, new RegExp(`ui_variation="${label} Configuration - Retrofit"`));
    }
    assert.match(cargoCfg, /title="LoVis C-47 - Cargo Configuration - Classic"/);
    assert.match(cargoCfg, /title="LoVis C-47 - Cargo Configuration - Retrofit"/);
    assert.match(cargoCfg, /model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisCargoRetrofit"/);
    assert.match(cargoCfg, /panel="\\\.\.\\\.\.\\lovis-dc3\\panel\.retrofit"/);
    assert.match(troopCfg, /title="LoVis C-47 - Troop Configuration - Classic"/);
    assert.match(troopCfg, /title="LoVis C-47 - Troop Configuration - Retrofit"/);
    assert.doesNotMatch(troopCfg, /^\[VARIATION\]/m);
    assert.doesNotMatch(cargoCfg, /^\[VARIATION\]/m);
    assert.match(dc3Cfg, /^icao_model\s*=\s*"Douglas DC-3"\s*$/m);
    assert.match(c47Cfg, /^icao_model\s*=\s*"Douglas C-47"\s*$/m);
    assert.doesNotMatch(c47Cfg, /^\[VARIATION\]/m);
    assert.doesNotMatch(dc3Cfg, /^\[VARIATION\]/m);
    assert.doesNotMatch(dc3Cfg, /title="Douglas DC-3 (?:WHITE|Metal)/i);
    for (const cfg of [dc3Cfg, c47Cfg, cargoCfg, troopCfg]) {
        assert.match(cfg, /model="\\\.\.\\\.\.\\lovis-dc3\\model\.Lovis/);
        assert.match(cfg, /panel="\\\.\.\\\.\.\\lovis-dc3\\panel/);
        assert.match(cfg, /sound="\\\.\.\\\.\.\\douglas-dc3\\sound"/);
    }
    assert.match(fs.readFileSync(path.join(dc3, "flight_model.cfg"), "utf8"), /^max_gross_weight\s*=\s*26200\b/m);
    assert.match(fs.readFileSync(path.join(c47, "flight_model.cfg"), "utf8"), /^max_gross_weight\s*=\s*31100\b/m);
    for (const name of ["engines.cfg", "systems.cfg"]) {
        assert.deepEqual(fs.readFileSync(path.join(c47, name)), fs.readFileSync(path.join(dc3, name)), name);
    }
    const cockpit = fs.readFileSync(path.join(dc3, "cockpit.cfg"), "utf8");
    assert.equal(fs.readFileSync(path.join(c47, "cockpit.cfg"), "utf8"), cockpit);
    const altimeters = cockpit.match(/^\[ALTIMETERS\]\s*([\s\S]*?)(?=^\[|(?![\s\S]))/mi);
    assert.ok(altimeters);
    assert.match(altimeters[1], /^altimeter\.0\s*=\s*1\s*$/m);
    assert.match(altimeters[1], /^altimeter\.1\s*=\s*1\s*$/m);
    for (const aircraftName of ["lovis-dc3", "lovis-c47", "lovis-c47-cargo", "lovis-c47-troop",
        "lovis-dc3-21-seat", "lovis-dc3-28-seat", "lovis-dc3-cargo", "lovis-dc3-sleeper"]) {
        assert.equal(layout.content.filter(entry =>
            entry.path === `SimObjects/Airplanes/${aircraftName}/cockpit.cfg`).length, 1);
    }
    for (const [directory, name] of [["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"]]) {
        const model = JSON.parse(fs.readFileSync(path.join(dc3, directory, name + "_interior_LOD00.gltf"), "utf8"));
        for (const animation of ["Lovis_Gear_Handle_Gate", "Lovis_Hyd_SightBall", "Lovis_Sperry_Rudder_Knob"])
            assert.ok(model.animations.some(entry => entry.name === animation), `${directory}: ${animation}`);
    }
});

test("DC-3 loading variants retain the civilian baseline and provide their own native stations", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes");
    const original = fs.readFileSync(path.join(aircraft, "lovis-dc3", "flight_model.cfg"), "utf8");
    for (const [slug, label, positions] of [["21-seat", "21-Seat", 3], ["28-seat", "28-Seat", 4], ["sleeper", "Sleeper", 2], ["cargo", "Cargo", 0]]) {
        const directory = path.join(aircraft, "lovis-dc3-" + slug);
        const model = fs.readFileSync(path.join(directory, "flight_model.cfg"), "utf8");
        const cfg = fs.readFileSync(path.join(directory, "aircraft.cfg"), "utf8");
        const texture = fs.readFileSync(path.join(directory, "texture.Lovis", "texture.cfg"), "utf8");
        assert.match(texture, /fallback\.2=\.\.\\\.\.\\lovis-dc3\\texture/);
        for (const setting of ["max_gross_weight", "empty_weight", "empty_weight_CG_position"]) {
            const pattern = new RegExp("^" + setting + "\\s*=.*$", "m");
            assert.equal(model.match(pattern)[0], original.match(pattern)[0], setting);
        }
        assert.match(cfg, new RegExp('title="LoVis DC-3 - ' + label + ' Configuration - Classic"'));
        assert.match(cfg, new RegExp('title="LoVis DC-3 - ' + label + ' Configuration - Retrofit"'));
        if (positions) {
            assert.equal([...model.matchAll(new RegExp("^station_load\\.[2-8].*, " + positions +
                (slug === "sleeper" ? " berths" : " seats") + " Row \\d, 3", "gm"))].length, 7);
        } else {
            assert.match(model, /^station_load\.3\s*=.*Cargo C, 6/m);
        }
    }
});

test("DC-3 seating uses the reconstructed relative row spacing without assuming a new datum", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes");
    const rows = slug => {
        const model = fs.readFileSync(path.join(aircraft, "lovis-dc3-" + slug, "flight_model.cfg"), "utf8");
        return [...model.matchAll(/^station_load\.[2-8]\s*=\s*[^,]+,\s*([^,]+)/gm)].map(match => Number(match[1]));
    };
    const dayplane = rows("21-seat");
    const coach = rows("28-seat");
    assert.equal(dayplane.length, 7);
    assert.equal(coach.length, 7);
    assert.ok(Math.abs((coach[0] - dayplane[0]) * 12 - 18) < 0.0001);
    for (let i = 1; i < 7; i++) {
        assert.ok(Math.abs((dayplane[i - 1] - dayplane[i]) * 12 - 38) < 0.0001);
        assert.ok(Math.abs((coach[i - 1] - coach[i]) * 12 - 37) < 0.0001);
    }
});

test("standalone cockpit models retain LoVis behaviors and resolve their local high-detail buffers", () => {
    const dc3 = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const models = [
        ["model.PaxLeftDoor", "dc3PAXL", "classic"],
        ["model.Cargo", "dc3_Cargo", "classic"],
        ["model.PaxCargo", "dc3_PaxCargo", "classic"],
        ["model.PaxRightDoor", "dc3PAXR", "classic"],
        ["model.PaxLeftDoorMOD", "dc3PAXL", "retrofit"],
        ["model.cargoMOD", "dc3_Cargo", "retrofit"],
        ["model.PaxCargoMOD", "dc3_PaxCargo", "retrofit"]
    ];
    for (const [directory, name, variant] of models) {
        const modelDirectory = path.join(dc3, directory);
        const xml = fs.readFileSync(path.join(modelDirectory, name + "_interior.xml"), "utf8");
        const common = variant === "classic" ? "dc3_interior.xml" : "dc3_interior_retrofit.xml";
        assert.ok(xml.includes(`RelativeFile="..\\model.common\\${common}"`), directory);
        for (const lod of [1, 2, 3]) {
            assert.ok(xml.includes(`ModelFile="..\\..\\douglas-dc3\\${directory}\\${name}_interior_LOD0${lod}.gltf"`), directory);
        }
        const model = JSON.parse(fs.readFileSync(path.join(modelDirectory, name + "_interior_LOD00.gltf"), "utf8"));
        for (const buffer of model.buffers) {
            assert.equal(fs.statSync(path.join(modelDirectory, buffer.uri)).size, buffer.byteLength, `${directory}: ${buffer.uri}`);
        }
    }
});

test("energizer and mesh sound gates use powered V2 bus voltage instead of the zero legacy reading", () => {
    const sound = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml"), "utf8");
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
    const busIndex = Number(cfg.match(/^bus\.(\d+)=Name:MAIN_DC_BUS\r?$/m)[1]);
    assert.match(templates, /1 \(&gt;L:1:Lovis_Starter_Sound_V2, bool\)/);
    for (const event of ["eng1_starter_energizer_motor", "eng2_starter_energizer_motor", "eng1_starter_mesh", "eng2_starter_mesh"]) {
        const blocks = [...sound.matchAll(new RegExp(`<Sound\\b[^>]*WwiseEvent="${event}"[^>]*>([\\s\\S]*?)<\\/Sound>`, "g"))];
        assert.equal(blocks.length, 2, event);
        assert.match(blocks[0][1], /<Requires LocalVarEX1="Lovis_Starter_Sound_V2"><Range UpperBound="0"\/><\/Requires>/);
        assert.match(blocks[0][1], /SimVar="ELECTRICAL MAIN BUS VOLTAGE" Units="BOOLEAN" Index="0"/);
        assert.match(blocks[1][1], /<Requires LocalVarEX1="Lovis_Starter_Sound_V2"><Range LowerBound="1"\/><\/Requires>/);
        const gate = blocks[1][1].match(/<Requires SimVar="([^"]+)" Units="([^"]+)" Index="(\d+)">\s*<Range LowerBound="([^"]+)"\/>\s*<\/Requires>/);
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
    const native = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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

function templateCode(name, engine, substitutions = {}, source = templates) {
    if (name === "Lovis_Generator_Isolation") {
        substitutions.GENERATOR = `'${generatorName(engine)}'_n`;
        substitutions.GENERATOR_INDEX = String(engine);
        substitutions.SOURCE_BUS_INDEX = String(engine + 4);
        substitutions.LINE = `'${generatorLine(engine)}'_n`;
    }
    const body = source.match(new RegExp(`<Template Name="${name}">([\\s\\S]*?)</Template>`));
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

function cabinHeatFixture() {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "CabinHeat.xml"), "utf8");
    const programs = [1, 2].map(id => parseStrictRpn(templateCode("Lovis_Cabin_Heat_Duct", id,
        {ROOM_TIME: id === 1 ? "600" : "180"}, source)));
    const machine = new StrictRpnMachine({
        "E:SIMULATION TIME": 100, "A:AMBIENT TEMPERATURE": -10, "A:MOTION SIMULATION": 1,
        "A:AIRSPEED INDICATED": 100, "L:Lovis_CabinHeat_Mix_Pct": 100,
        "L:Lovis_Persistence_Ready": 2, "L:Lovis_Calc_Bus_Volts": 28
    });
    const tick = (seconds = 0) => {
        for (let i = 0; i < Math.max(1, seconds); i++) {
            if (seconds) machine.set("E:SIMULATION TIME", machine.get("E:SIMULATION TIME") + 1);
            for (const program of programs) machine.execute(program);
            assert.deepEqual(machine.stack, []);
        }
    };
    tick();
    return {machine, tick, source};
}

test("cabin heat needs running engines, separates cabin/cockpit, and spills both supplies", () => {
    const {machine: m, tick} = cabinHeatFixture();
    m.set("L:Lovis_CabinHeat_Enabled", 1);
    m.set("L:Lovis_Preheat_Connected", 1);
    m.set("A:GENERAL ENG EXHAUST GAS TEMPERATURE:1", 500);
    m.set("A:GENERAL ENG EXHAUST GAS TEMPERATURE:2", 500);
    tick(60);
    assert.equal(m.get("L:Lovis_Heat1_Room_C"), -10, "Ground preheat must not heat the cabin");
    m.set("A:GENERAL ENG COMBUSTION:1", 1);
    tick(600);
    assert.ok(m.get("L:Lovis_Heat1_Room_C") > 7, "Left engine warms the cabin");
    assert.equal(m.get("L:Lovis_Heat2_Room_C"), -10, "Stopped right engine cannot heat cockpit");
    m.set("A:GENERAL ENG COMBUSTION:2", 1);
    tick(180);
    assert.ok(m.get("L:Lovis_Heat2_Room_C") > 7, "Right engine warms the cockpit");
    const before = [1, 2].map(id => m.get(`L:Lovis_Heat${id}_Room_C`));
    tick();
    assert.deepEqual([1, 2].map(id => m.get(`L:Lovis_Heat${id}_Room_C`)), before, "Paused heat must not advance");
    m.set("A:MOTION SIMULATION", 0);
    tick(5);
    assert.deepEqual([1, 2].map(id => m.get(`L:Lovis_Heat${id}_Room_C`)), before, "Active pause must not advance heat");
    m.set("A:MOTION SIMULATION", 1);
    m.set("L:Lovis_CabinHeat_Spill", 1);
    tick(180);
    for (const id of [1, 2]) {
        assert.ok(m.get(`L:Lovis_Heat${id}_Room_C`) < before[id - 1], "Spill diverts heat");
        assert.ok(m.get(`L:Lovis_Heat${id}_Duct_C`) < 30, "Spill flushes hot ducts");
    }
    m.set("L:Lovis_CabinHeat_Spill", 0);
    m.set("L:Lovis_CabinHeat_Enabled", 0);
    const cooling = m.get("L:Lovis_Heat1_Room_C");
    tick(60);
    assert.ok(m.get("L:Lovis_Heat1_Room_C") < cooling, "Heat OFF stops cabin heat delivery");
    m.set("L:Lovis_Airframe_Civil", 1);
    m.set("L:Lovis_CabinHeat_Enabled", 1);
    const civilian = m.get("L:Lovis_Heat1_Room_C");
    tick(60);
    assert.ok(m.get("L:Lovis_Heat1_Room_C") > civilian, "The DC-3 uses the same running-engine cabin heater");
    assert.ok(m.writes.every(([name]) => !/L:Lovis_(Wear_|Fault_|Fail_|Cmd_|Service_)/.test(name)));
    assert.deepEqual(m.events, []);
});

test("heat warnings are independent powered 232 C thermoswitches, not ON or fire-test lamps", () => {
    const {machine: m, tick, source} = cabinHeatFixture();
    m.set("L:Lovis_CabinHeat_Enabled", 1);
    m.set("L:Lovis_Fire_Test", 1);
    m.set("L:Lovis_Heat1_Duct_C", 232);
    m.set("L:Lovis_Heat2_Duct_C", 232.01);
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Warning"), 0);
    assert.equal(m.get("L:Lovis_Heat2_Warning"), 1);
    m.set("L:Lovis_Heat1_Duct_C", 233);
    m.set("L:Lovis_Heat2_Duct_C", 220);
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Warning"), 1);
    assert.equal(m.get("L:Lovis_Heat2_Warning"), 0);
    m.set("L:Lovis_Calc_Bus_Volts", 6);
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Warning"), 0);
    m.set("L:Lovis_Calc_Bus_Volts", 28);
    m.set("L:Lovis_Airframe_Civil", 1);
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Warning"), 1, "DC-3 retains powered heater warnings");
    assert.doesNotMatch(source, /Lovis_Fire_Test/);
    assert.doesNotMatch(source, /Lovis_Airframe_Civil|Not Fitted|Not fitted/);
    const lens = source.match(/<Template Name="Lovis_Cabin_Heat_Lens">([\s\S]*?)<\/Template>/)[1];
    const click = parseStrictRpn(decode(lens.match(/<SHORT_CLICK_CODE>([\s\S]*?)<\/SHORT_CLICK_CODE>/)[1])
        .replaceAll("#CONTROL#", "Lovis_CabinHeat_Spill").replaceAll("#SHORT_EXTRA#", ""));
    const control = new StrictRpnMachine();
    control.execute(click);
    assert.equal(control.get("L:Lovis_CabinHeat_Spill"), 1);
    control.execute(click);
    assert.equal(control.get("L:Lovis_CabinHeat_Spill"), 0);
    control.set("L:Lovis_Airframe_Civil", 1);
    control.execute(click);
    assert.equal(control.get("L:Lovis_CabinHeat_Spill"), 1);
});

test("heat click toggles on or off and legacy mix settings do not limit either zone", () => {
    const {machine: m, source} = cabinHeatFixture();
    const left = source.match(/<NODE_ID>leftheatwarnOFF<\/NODE_ID>([\s\S]*?)<\/UseTemplate>/)[1];
    assert.doesNotMatch(left, /WHEEL_(?:UP|DOWN)_CODE/);
    const lens = source.match(/<Template Name="Lovis_Cabin_Heat_Lens">([\s\S]*?)<\/Template>/)[1];
    const short = parseStrictRpn(decode(lens.match(/<SHORT_CLICK_CODE>([\s\S]*?)<\/SHORT_CLICK_CODE>/)[1])
        .replaceAll("#CONTROL#", "Lovis_CabinHeat_Enabled")
        .replaceAll("#SHORT_EXTRA#", decode(left.match(/<SHORT_EXTRA>([\s\S]*?)<\/SHORT_EXTRA>/)[1])));
    m.execute(short);
    assert.equal(m.get("L:Lovis_CabinHeat_Enabled"), 1);
    assert.equal(m.get("L:Lovis_CabinHeat_Mix_Pct"), 100);
    m.execute(short);
    assert.equal(m.get("L:Lovis_CabinHeat_Enabled"), 0);
    assert.equal(m.get("L:Lovis_CabinHeat_Mix_Pct"), 0);
    const temperatures = [];
    for (const mix of [0, 30, 70, 100]) {
        const fixture = cabinHeatFixture();
        fixture.machine.set("L:Lovis_CabinHeat_Enabled", 1);
        fixture.machine.set("L:Lovis_CabinHeat_Mix_Pct", mix);
        for (const id of [1, 2]) {
            fixture.machine.set(`A:GENERAL ENG COMBUSTION:${id}`, 1);
            fixture.machine.set(`A:GENERAL ENG EXHAUST GAS TEMPERATURE:${id}`, 500);
        }
        fixture.tick(180);
        temperatures.push([1, 2].map(id => fixture.machine.get(`L:Lovis_Heat${id}_Room_C`)));
    }
    assert.ok(temperatures[0].every(value => value > -10));
    for (const result of temperatures.slice(1)) assert.deepEqual(result, temperatures[0]);
});

test("heat lamp holds are independent, powered, release cleanly and never toggle the controls", () => {
    const {machine: m, tick, source} = cabinHeatFixture();
    const lens = source.match(/<Template Name="Lovis_Cabin_Heat_Lens">([\s\S]*?)<\/Template>/)[1];
    assert.match(lens, /Name="ASOBO_GT_Interaction_Left_Timed_Code"/);
    assert.match(lens, /<LONG_CLICK_TIME>0.5<\/LONG_CLICK_TIME>/);
    assert.doesNotMatch(lens, /VISIBILITY_CODE/);
    const gesture = (tag, id) => parseStrictRpn(decode(lens.match(
        new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1]).replaceAll("#ID#", id));
    for (const id of [1, 2]) {
        m.execute(gesture("LONG_CLICK_CODE", id));
        tick();
        assert.equal(m.get(`L:Lovis_Heat${id}_Lamp`), 1);
        assert.equal(m.get(`L:Lovis_Heat${3-id}_Lamp`), 0);
        assert.equal(m.get(`L:Lovis_Heat${id}_Warning`), 0);
        assert.equal(m.get("L:Lovis_CabinHeat_Enabled"), 0);
        assert.equal(m.get("L:Lovis_CabinHeat_Spill"), 0);
        m.set("L:Lovis_Calc_Bus_Volts", 0);
        tick();
        assert.equal(m.get(`L:Lovis_Heat${id}_Lamp`), 0);
        m.set("L:Lovis_Calc_Bus_Volts", 28);
        m.execute(gesture("LEFT_LEAVE_CODE", id));
        tick();
        assert.equal(m.get(`L:Lovis_Heat${id}_Test`), 0);
        assert.equal(m.get(`L:Lovis_Heat${id}_Lamp`), 0);
    }
    m.set("L:Lovis_Airframe_Civil", 1);
    m.execute(gesture("LONG_CLICK_CODE", 1));
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Test"), 1);
    assert.equal(m.get("L:Lovis_Heat1_Lamp"), 1);
    m.execute(gesture("LEFT_LEAVE_CODE", 1));
    tick();
    assert.equal(m.get("L:Lovis_Heat1_Test"), 0);
    assert.equal(m.get("L:Lovis_Heat1_Lamp"), 0);
});

test("cabin heat needs ram airflow and cannot maintain arbitrary comfort in severe cold", () => {
    const {machine: m, tick} = cabinHeatFixture();
    m.set("A:AIRSPEED INDICATED", 0);
    m.set("L:Lovis_CabinHeat_Enabled", 1);
    m.set("A:GENERAL ENG COMBUSTION:1", 1);
    m.set("A:GENERAL ENG EXHAUST GAS TEMPERATURE:1", 500);
    tick(600);
    assert.equal(m.get("L:Lovis_Heat1_Room_C"), -10);
    m.set("A:AMBIENT TEMPERATURE", -40);
    m.set("L:Lovis_Heat1_Room_C", -40);
    m.set("A:AIRSPEED INDICATED", 100);
    tick(3600);
    assert.ok(m.get("L:Lovis_Heat1_Room_C") > -10);
    assert.ok(m.get("L:Lovis_Heat1_Room_C") <= -5);
});

function oxygenFixture(variant = "classic") {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Oxygen.xml"), "utf8");
    const programs = [1, 2].map(id => parseStrictRpn(templateCode("Lovis_Crew_Oxygen_Bank", id,
        {CYLINDERS: id === 1 ? "1" : "4"}, source)));
    const machine = new StrictRpnMachine({"E:SIMULATION TIME": 100, "A:MOTION SIMULATION": 1,
        "A:PRESSURE ALTITUDE": 20000, "L:Lovis_Oxy1_Usable_L": 821.18855232,
        "L:Lovis_Oxy2_Usable_L": 821.18855232 * 4});
    const {instrument} = fixture();
    instrument.aircraftVariant = variant;
    instrument._automaticOwner = {
        get: name => machine.get(name.startsWith("L:") || name.startsWith("E:") ? name : "A:" + name),
        set: (name, _unit, value) => { machine.set(name, value); machine.writes.push([name, value]); }
    };
    const tick = (seconds = 0) => {
        for (let i = 0; i < Math.max(1, seconds); i++) {
            if (seconds) machine.set("E:SIMULATION TIME", machine.get("E:SIMULATION TIME") + 1);
            for (const program of programs) machine.execute(program);
            instrument.airframe = machine.get("L:Lovis_Airframe_Civil") ? "DC-3" : "C-47";
            instrument.updateCrewOxygen(seconds ? 1 : 0);
            assert.deepEqual(machine.stack, []);
        }
    };
    tick();
    return {machine, tick, source};
}

test("AFT pitot heater, AFT head icing, copilot airspeed and de-icer boot valve stay independent of FORWARD", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Deice.xml"), "utf8");
    const [sync, ice] = [...source.matchAll(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/g)].map(match => decode(match[1]));
    const click = node => decode(source.match(new RegExp(
        `<NODE_ID>${node}</NODE_ID>[\\s\\S]*?<CLICK_CODE>([\\s\\S]*?)</CLICK_CODE>`))[1]);
    const toggle = [{ name: "K:ELECTRICAL_CIRCUIT_TOGGLE", value: 59 }];

    const values = new Map([["L:Lovis_Pitot_Heat_Aft", 0], ["A:CIRCUIT SWITCH ON:59", 0]]);
    assert.deepEqual(runRpn(click("DEICE_Switch_Airframe"), values), toggle);
    assert.equal(values.get("L:Lovis_Pitot_Heat_Aft"), 1);
    assert.deepEqual(runRpn(sync, values), toggle);
    values.set("A:CIRCUIT SWITCH ON:59", 1);
    assert.deepEqual(runRpn(sync, values), []);
    assert.deepEqual(runRpn(click("PumpCrossfeed"), new Map()), [{ name: "K:TOGGLE_STRUCTURAL_DEICE", value: 1 }]);
    assert.doesNotMatch(source, /PITOT_HEAT|TOGGLE_STRUCTURAL_DEICE[\s\S]*TOGGLE_STRUCTURAL_DEICE/);

    const air = new Map([["E:SIMULATION TIME", 100], ["L:Lovis_Pitot_Aft_Time", 99],
        ["A:AMBIENT TEMPERATURE", -5], ["A:AMBIENT IN CLOUD", 1], ["A:AMBIENT PRESSURE", 25],
        ["A:AIRSPEED INDICATED", 150], ["A:AIRSPEED TRUE", 160], ["A:CIRCUIT ON:59", 0]]);
    const run = seconds => {
        for (let i = 0; i < seconds; i++) {
            air.set("E:SIMULATION TIME", air.get("E:SIMULATION TIME") + 1);
            assert.deepEqual(runRpn(ice, air), []);
        }
    };
    run(1);
    assert.equal(air.get("L:Lovis_ASI_Copilot_mph"), 150);
    run(44);
    assert.ok(Math.abs(air.get("L:Lovis_Pitot_Aft_Ice") - 0.5) < 1e-9);
    assert.ok(Math.abs(air.get("L:Lovis_ASI_Copilot_mph") - 150) < 1e-6);
    run(23);
    assert.ok(air.get("L:Lovis_ASI_Copilot_mph") < 80, "blocked AFT head sags the copilot needle");
    assert.equal(air.get("A:AIRSPEED INDICATED"), 150);

    air.set("A:CIRCUIT ON:59", 1);
    run(30);
    assert.equal(air.get("L:Lovis_Pitot_Aft_Ice"), 0);
    assert.equal(air.get("L:Lovis_ASI_Copilot_mph"), 150);

    // FORWARD head iced: pilot ASI fails natively, copilot keeps the calibrated clean reading.
    air.set("A:PITOT ICE PCT", 1);
    air.set("A:AIRSPEED INDICATED", 0);
    run(5);
    assert.ok(Math.abs(air.get("L:Lovis_ASI_Copilot_mph") - 150) < 1e-6);

    // Above +2 C with no heat the AFT head sheds ice slowly.
    air.set("A:CIRCUIT ON:59", 0);
    air.set("L:Lovis_Pitot_Aft_Ice", 1);
    air.set("A:AMBIENT TEMPERATURE", 5);
    run(90);
    assert.ok(Math.abs(air.get("L:Lovis_Pitot_Aft_Ice") - 0.5) < 1e-9);
});

function propFrostFixture(title = "LoVis C-47 - NATS - Classic") {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Deice.xml"), "utf8");
    const update = source.match(/<Template Name="Lovis_Prop_Frost_Visuals">[\s\S]*?<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/);
    const visibility = source.match(/<Template Name="Lovis_Prop_Frost_Visibility">[\s\S]*?<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/);
    assert.ok(update, "Missing prop frost visual controller");
    assert.ok(visibility, "Missing prop-only frost visibility");
    const controller = source.match(/<Template Name="Lovis_Prop_Frost_Visuals">([\s\S]*?)<\/Template>/)[1];
    const thresholds = [...controller.matchAll(/<THRESHOLD>([^<]+)<\/THRESHOLD>/g)].map(match => Number(match[1]));
    assert.equal(thresholds.length, 6);
    const values = new Map([["A:TITLE", title], ["E:SIMULATION TIME", 100],
        ["A:MOTION SIMULATION", 1], ["A:STRUCTURAL ICE PCT", 1],
        ["A:AMBIENT TEMPERATURE", -7], ["A:AMBIENT IN CLOUD", 1],
        ["A:AMBIENT PRECIP STATE", 8], ["A:CIRCUIT ON:12", 1],
        ["A:PROP DEICE SWITCH:1", 1], ["A:PROP DEICE SWITCH:2", 1],
        ["A:GENERAL ENG RPM:1", 0], ["A:GENERAL ENG RPM:2", 0],
        ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Persistence_Stop_Reason", 0],
        ["L:Lovis_FailureEffects_Disabled", 1]]);
    for (const group of ["Engines", "Electrical", "Hydraulics", "Brakes", "Vacuum"])
        values.set("L:Lovis_FaultEffects_" + group + "_Enabled", 0);
    const frame = (seconds = 0) => {
        values.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME") + seconds);
        for (const id of [1, 2])
            assert.deepEqual(runRpn(decode(update[1]).replace(/#ID#/g, id), values), []);
    };
    const tick = seconds => { for (let i = 0; i < seconds * 10; i++) frame(0.1); };
    const visible = (id, index) => {
        const code = decode(visibility[1]).replace(/#ID#/g, id).replace(/#THRESHOLD#/g, thresholds[index]);
        assert.deepEqual(runRpn(code + " (>L:Lovis_Test_Prop_Frost_Visible, bool)", values), []);
        return values.get("L:Lovis_Test_Prop_Frost_Visible");
    };
    frame();
    return { values, frame, tick, visible };
}

test("prop frost visuals clear in three stages within 60 powered seconds without native or maintenance writes", () => {
    const f = propFrostFixture();
    const protectedValues = [...f.values].filter(([name]) => !name.startsWith("L:Lovis_Prop"));
    const meshes = [0, 1, 2, 3, 4, 5];
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 100, "no free de-icing on load");
    assert.deepEqual(meshes.map(index => f.visible(1, index)), [1, 1, 1, 1, 1, 1]);
    f.tick(20);
    assert.deepEqual(meshes.map(index => f.visible(1, index)), [0, 1, 1, 1, 1, 1]);
    f.tick(20);
    assert.deepEqual(meshes.map(index => f.visible(1, index)), [0, 0, 1, 1, 1, 1]);
    f.tick(20);
    assert.deepEqual(meshes.map(index => f.visible(1, index)), [0, 0, 0, 0, 0, 0]);
    for (const id of [1, 2]) assert.equal(f.values.get(`L:Lovis_Prop${id}_Frost_Visual_Pct`), 0);
    for (const [name, value] of protectedValues)
        if (name !== "E:SIMULATION TIME") assert.equal(f.values.get(name), value, name);
});

test("prop frost visuals require native switch and circuit power independently on each propeller", () => {
    const f = propFrostFixture();
    f.values.set("A:CIRCUIT ON:12", 0);
    f.tick(60);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 100);
    f.values.set("A:CIRCUIT ON:12", 1);
    f.values.set("A:PROP DEICE SWITCH:2", 0);
    f.tick(60);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 0);
    assert.equal(f.values.get("L:Lovis_Prop2_Frost_Visual_Pct"), 100);
    f.values.set("A:PROP DEICE SWITCH:1", 0);
    f.values.set("A:PROP DEICE SWITCH:2", 1);
    f.tick(60);
    assert.equal(f.values.get("L:Lovis_Prop2_Frost_Visual_Pct"), 0);
    assert.ok(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct") > 30);
});

test("prop frost visuals return gradually only in freezing moisture and follow native clearing or warm thaw", () => {
    const f = propFrostFixture();
    f.tick(60);
    for (const id of [1, 2]) f.values.set(`A:PROP DEICE SWITCH:${id}`, 0);
    f.values.set("A:AMBIENT IN CLOUD", 0);
    f.values.set("A:AMBIENT PRECIP STATE", 2);
    f.tick(180);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 0, "dry cold does not instantly restore frost");
    f.values.set("A:AMBIENT PRECIP STATE", 8);
    f.tick(90);
    assert.ok(Math.abs(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct") - 50) < 1e-8);
    f.tick(90);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 100);
    f.values.set("A:AMBIENT TEMPERATURE", 5);
    f.tick(180);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 0);
    f.values.set("A:AMBIENT TEMPERATURE", -7);
    f.tick(180);
    f.values.set("A:STRUCTURAL ICE PCT", 0.25);
    f.frame();
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 25);
    f.values.set("A:STRUCTURAL ICE PCT", 0);
    f.frame();
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 0);
});

test("prop frost visuals preserve Retrofit and stock aircraft and bound paused or discontinuous clocks", () => {
    for (const title of ["LoVis C-47 - NATS - Retrofit", "LOVIS_IMPORT_V1_C47_RETROFIT_NATS",
        "Douglas DC-3 Classic", "Unrelated Aircraft"]) {
        const f = propFrostFixture(title);
        f.tick(60);
        assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Active"), 0, title);
        assert.equal(f.visible(1, 3), 1, "leave native frost visibility untouched");
    }
    const f = propFrostFixture("LOVIS_IMPORT_V1_C47_CLASSIC_NATS");
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Active"), 1);
    f.values.set("A:MOTION SIMULATION", 0);
    f.tick(60);
    f.frame(-120);
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 100);
    f.values.set("A:MOTION SIMULATION", 1);
    f.frame(600);
    assert.ok(Math.abs(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct") - (100 - 100 / 60)) < 1e-8);
    f.values.set("A:TITLE", "LoVis C-47 - NATS - Retrofit");
    f.frame();
    assert.equal(f.visible(1, 3), 1);
    f.values.set("A:TITLE", "LoVis C-47 - NATS - Classic");
    f.frame();
    assert.equal(f.values.get("L:Lovis_Prop1_Frost_Visual_Pct"), 100, "re-enter Classic from native frost");
});

test("prop frost visuals bind only the twelve stock PaxCargo prop meshes and survive exterior regeneration", () => {
    const exterior = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3",
        "model.PaxCargo", "dc3_PaxCargo.xml"), "utf8").replace(/\r\n/g, "\n");
    assert.match(exterior, /<Include ModelBehaviorFile="LovisDC3\\Deice.xml"\/>/);
    const component = exterior.match(/\n    <Component ID="Lovis_Prop_Frost_Visuals">([\s\S]*?)    <\/Component>\n/);
    assert.ok(component, "Frost template calls must be attached to an explicit exterior root component");
    const bindings = [...component[1].matchAll(/<UseTemplate Name="Lovis_Prop_Frost_Visuals">([\s\S]*?)<\/UseTemplate>/g)];
    assert.equal(bindings.length, 2);
    assert.doesNotMatch(exterior.replace(component[0], ""), /<UseTemplate Name="Lovis_Prop_Frost_Visuals">/);
    const tag = (body, name) => body.match(new RegExp(`<${name}>([^<]+)</${name}>`))[1];
    const expected = [
        ["propblade_frost_00", "propblade_frost_01", "propblade_frost_02",
            "spinner_frost_05", "spinner_frost_01", "spinner_frost_04"],
        ["propblade_frost_03", "propblade_frost_04", "propblade_frost_05",
            "spinner_frost_00", "spinner_frost_02", "spinner_frost_03"]
    ];
    for (const [i, binding] of bindings.entries()) {
        assert.equal(tag(binding[1], "ID"), String(i + 1));
        assert.deepEqual(["BLADE_1", "BLADE_2", "BLADE_3", "SPINNER_1", "SPINNER_2", "SPINNER_3"]
            .map(name => tag(binding[1], name)), expected[i]);
    }
    const { patchPropFrostVisuals } = require("../tools/Build-GroundEquipmentVisibility.cjs");
    assert.equal(patchPropFrostVisuals(exterior), exterior, "idempotent regeneration");
    const upstream = exterior.replace(/\s*<Include ModelBehaviorFile="LovisDC3\\Deice.xml"\/>/, "")
        .replace(component[0], "");
    assert.equal(patchPropFrostVisuals(upstream), exterior);
    const legacy = exterior.replace(component[0], component[1].replace(/^    /gm, ""));
    assert.equal(patchPropFrostVisuals(legacy), exterior, "upgrade unwrapped template calls");
    assert.equal(patchPropFrostVisuals(legacy.replace(/\n/g, "\r\n")), exterior.replace(/\n/g, "\r\n"),
        "preserve CRLF during integration upgrade");
    assert.throws(() => patchPropFrostVisuals(upstream.replace("</Behaviors>", "")), /Behaviors/);
});

test("all seven cockpits split the copilot airspeed needle and label the de-icer boot valve lever", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    for (const [directory, modelName] of [["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
        ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"], ["model.PaxLeftDoorMOD", "dc3PAXL"],
        ["model.cargoMOD", "dc3_Cargo"], ["model.PaxCargoMOD", "dc3_PaxCargo"]]) {
        const model = JSON.parse(fs.readFileSync(path.join(aircraft, directory, modelName + "_interior_LOD00.gltf"), "utf8"));
        for (const [name, targets] of [["GAUGE_ndl_asi_mph", ["airspeedNeedle"]],
            ["Lovis_ASI_Copilot_mph", ["copilotASIneedle"]], ["Lovis_Boot_Valve_Anim", ["PumpCrossfeed"]]]) {
            const found = model.animations.filter(animation => animation.name === name);
            assert.equal(found.length, 1, `${directory} ${name}`);
            assert.deepEqual(found[0].channels.map(channel => model.nodes[channel.target.node].name), targets,
                `${directory} ${name}`);
        }
        assert.equal(model.nodes.filter(node => node.name === "Lovis_Deicing_Boot_Label").length, 1, directory);
        assert.ok(!model.nodes.some(node => node.name === "Lovis_Deicer_Boot_Placard"), directory);
        assert.ok(!model.images.some(image => /DEICER_BOOT_PLACARD/.test(image.uri)), directory);
        const label = model.meshes.find(mesh => mesh.name === "Lovis_Deicing_Boot_Label");
        assert.equal(model.materials[label.primitives[0].material].name, "Lovis_Deicing_Boot_Label_Paint", directory);
    }
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
    assert.match(cfg, /^circuit\.59=Name:Pitot_Heat_Aft#Type:CIRCUIT_XML#ConsumerCfg:Pitot_Heat_Aft_Consumer$/m);
    assert.match(cfg, /^line\.\d+=Name:Pitot_Heat_Aft_Line#Connection:Pitot_Heat_Aft,MAIN_DC_BUS$/m);
});

test("fire extinguisher requires a fresh pull and never repeats a held or restored discharge", () => {
    const {instrument,values}=fixture();
    values.set("L:Fire_door",1);
    values.set("L:ExtinguisherSelector",1);
    values.set("L:ExtinguisherPULL",1);
    values.set("L:Lovis_CO2_Bottle_Used",0);
    values.set("L:Lovis_Fire_Eng1",1);
    values.set("L:Lovis_Fire_Eng2",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_CO2_Bottle_Used"),0,"already-pulled startup handle is not an action");
    values.set("L:ExtinguisherPULL",0);
    instrument.checkCockpitActions(0);
    values.set("L:ExtinguisherPULL",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_CO2_Bottle_Used"),1);
    assert.equal(values.get("L:Lovis_Fire_Eng1"),1);
    assert.equal(values.get("L:Lovis_Fire_Eng2"),0);
    const discharges=()=>instrument.eventLog.filter(entry=>entry.includes("CO2 DISCHARGED")).length;
    assert.equal(discharges(),1);
    values.set("L:Lovis_CO2_Bottle_Used",0);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_CO2_Bottle_Used"),0,"refilling does not replay a held handle");
    instrument._automaticOwner={...instrument._automaticOwner};
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_CO2_Bottle_Used"),0,"replacement owner establishes a fresh baseline");
    assert.equal(discharges(),1);
    values.set("L:ExtinguisherPULL",0);
    instrument.checkCockpitActions(0);
    values.set("L:ExtinguisherSelector",0);
    values.set("L:ExtinguisherPULL",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_CO2_Bottle_Used"),1);
    assert.equal(values.get("L:Lovis_Fire_Eng1"),0);
});

test("fire oil cutoff operates the selected side only on deliberate handle movement", () => {
    for(const file of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const source=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.common",file),"utf8");
        const control=source.match(/<NODE_ID>OilCut_emerg<\/NODE_ID>([\s\S]*?)<\/UseTemplate>/)[1];
        for(const selected of [0,1])for(const [tag,value] of [["ONVAR",1],["OFFVAR",0]]) {
            const code=parseStrictRpn(decode(control.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`))[1]));
            const machine=new StrictRpnMachine({"L:ExtinguisherSelector":selected,
                "L:Left_engine_oilcut":1-value,"L:right_engine_oilcut":1-value}).execute(code);
            assert.equal(machine.get("L:OilCut_emerg"),value);
            assert.equal(machine.get(selected===0?"L:Left_engine_oilcut":"L:right_engine_oilcut"),value);
            assert.equal(machine.get(selected===0?"L:right_engine_oilcut":"L:Left_engine_oilcut"),1-value);
        }
    }
});

test("fuel puddle cleanup is guarded, independent and clears when the aircraft moves", () => {
    const {instrument,values}=fixture();
    for (const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])
        values.set("A:"+name,1);
    values.set("A:GENERAL ENG RPM:2",0);
    values.set("L:Lovis_Fuel_Puddle_1",40);
    values.set("L:Lovis_Fuel_Puddle_2",70);
    values.set("L:Lovis_Fuel_Center_Water_Ml",3);
    values.set("L:Lovis_Fuel_Puddle_1_Clean_Request",1);
    values.set("A:GENERAL ENG RPM:1",100);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_1"),40);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_1_Clean_Status"),-1);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_1_Clean_Request"),0);
    values.set("A:GENERAL ENG RPM:1",0);
    values.set("L:Lovis_Fuel_Puddle_1_Clean_Request",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_1"),0);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_1_Clean_Status"),1);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_2"),70);
    assert.equal(values.get("L:Lovis_Fuel_Center_Water_Ml"),3);
    values.set("A:GROUND VELOCITY",0.1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_2"),70);
    values.set("A:GROUND VELOCITY",0.11);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Fuel_Puddle_2"),0);
});

test("inspection clocks count either running engine once and retain independent intervals", () => {
    const {instrument,values}=fixture();
    for (const id of [1,2]) values.set("A:GENERAL ENG COMBUSTION:"+id,1);
    instrument.evaluateWearAndBathtub(3600);
    for (const field of ["Hours_Since_Insp","Hours_Since_50Hr_Insp","Hours_Since_100Hr_Insp"])
        assert.equal(values.get("L:Lovis_"+field),1);
    values.set("A:GENERAL ENG COMBUSTION:1",0);
    instrument.evaluateWearAndBathtub(3600);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),2);
    values.set("A:GENERAL ENG COMBUSTION:2",0);
    instrument.evaluateWearAndBathtub(3600);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),2);
});

test("inspection sign-offs are safe, hierarchical and never repair recorded conditions", () => {
    const {instrument,values}=fixture();
    const items=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    instrument._automaticOwner.meta.maintenanceItems=items;
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    values.set("L:Lovis_Hours_Since_Insp",27);
    values.set("L:Lovis_Hours_Since_50Hr_Insp",52);
    values.set("L:Lovis_Hours_Since_100Hr_Insp",103);
    values.set("L:Lovis_Fault_Eng1",127);
    values.set("L:Lovis_Fail_Eng1",1);
    values.set("L:Lovis_Wear_Eng1_Health",42);
    for (const [name,value] of [["SIM ON GROUND",0],["GROUND VELOCITY",0.5],
        ["MOTION SIMULATION",0],["BRAKE PARKING INDICATOR",0],["GENERAL ENG RPM:1",0.1],
        ["GENERAL ENG COMBUSTION:2",1],["GENERAL ENG STARTER:1",1],["GENERAL ENG STARTER ACTIVE:2",1]]) {
        const key="A:"+name,previous=values.get(key)||0;
        values.set(key,value);values.set("L:Lovis_Cmd_Inspection",100);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Inspection_Status"),-1,name);
        assert.equal(values.get("L:Lovis_Hours_Since_Insp"),27);
        assert.equal(values.get("L:Lovis_Cmd_Inspection"),0);
        values.set(key,previous);
        instrument.eventLog=[];
    }
    values.set("L:Lovis_Cmd_Inspection",50);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),0);
    assert.equal(values.get("L:Lovis_Hours_Since_50Hr_Insp"),0);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),103);
    values.set("L:Lovis_Cmd_Inspection",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Inspection_Preflight_Signed"),1);
    values.set("L:Lovis_Cmd_Inspection",100);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),0);
    assert.equal(values.get("L:Lovis_Fault_Eng1"),127);
    assert.equal(values.get("L:Lovis_Fail_Eng1"),1);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"),42);
    assert.ok(instrument.eventLog.some(line=>line.includes("PREFLIGHT INSP SIGNED")));
    assert.ok(instrument.eventLog.some(line=>line.includes("CONDITION 42.0%")));
    values.set("L:Lovis_Hours_Since_Insp",7);
    values.set("L:Lovis_Cmd_Reset_Insp",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),7);
    assert.equal(values.get("L:Lovis_Inspection_Status"),-3);
});

test("every individual repair affects only its catalogued component and never toggles native failures", () => {
    const items=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    for (const [index,item] of items.entries()) {
        const {instrument,values}=fixture();
        instrument._automaticOwner.meta.maintenanceItems=items;
        for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
            ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
            values.set("A:"+name,value);
        for (const entry of items) {
            if (entry.health) values.set("L:Lovis_Wear_"+entry.health+"_Health",45);
            for (const name of entry.reset) values.set("L:Lovis_"+name,1);
            values.set("L:Lovis_Fault_"+entry.fault,127);
        }
        const before=new Map(values);
        values.set("L:Lovis_Cmd_Item_Work",index+1);
        instrument.checkCockpitActions(0);
        for (const [name,value] of before) assert.equal(values.get(name),value,item.label+" inspection "+name);
        values.set("A:GROUND VELOCITY",1);
        values.set("L:Lovis_Cmd_Item_Work",101+index);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Item_Work_Status"),-1);
        values.set("A:GROUND VELOCITY",0);
        values.set("L:Lovis_Cmd_Item_Work",101+index);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Item_Work_Status"),2,item.label);
        const expected=new Map(before);
        if (item.health) expected.set("L:Lovis_Wear_"+item.health+"_Health",100);
        if (item.health==="Hyd") for (const id of [1,2])
            expected.set("L:Lovis_Wear_HydPump"+id+"_Health",100);
        for (const name of item.reset) expected.set("L:Lovis_"+name,0);
        expected.set("L:Lovis_Fault_"+item.fault,127&~item.mask);
        if (!item.untracked) {
            expected.set("L:Lovis_Item_"+(index+1)+"_Hours",0);
            expected.set("L:Lovis_Item_"+(index+1)+"_Cycles",0);
            expected.set("L:Lovis_Item_"+(index+1)+"_History_Known",1);
        }
        for (const [name,value] of expected) assert.equal(values.get(name),value,item.label+" repair "+name);
        assert.ok(instrument.eventLog.some(line=>line.includes("ITEM OVERHAUL "+item.label)));
        assert.equal([...values.keys()].some(name=>name.startsWith("K:")),false);
    }
});

test("individual hydraulic pump and boot repairs preserve other components without inventing time fields", () => {
    const items=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    for (const health of ["HydPump1", "HydPump2", "Boots"]) {
        const {instrument,values}=fixture();
        instrument._automaticOwner.meta.maintenanceItems=items;
        for (const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])
            values.set("A:"+name,1);
        for (const id of [1,2]) values.set("A:GENERAL ENG RPM:"+id,0);
        for (const part of ["HydPump1","HydPump2","Boots"]) values.set("L:Lovis_Wear_"+part+"_Health",45);
        values.set("L:Lovis_Boots_Operating_Hours",120);
        const index=items.findIndex(item=>item.health===health);
        values.set("L:Lovis_Cmd_Item_Work",101+index);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Item_Work_Status"),2);
        for (const part of ["HydPump1","HydPump2","Boots"])
            assert.equal(values.get("L:Lovis_Wear_"+part+"_Health"),part===health?100:45);
        assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),health==="Boots"?0:120);
        assert.equal(values.has("L:Lovis_Item_"+(index+1)+"_Hours"),false);
    }
});

test("engine and propeller overhaul retains independent starter faults", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]]) values.set("A:"+name,value);
    for (const id of [1,2]) {
        values.set(`L:Lovis_Fault_Eng${id}`,4096|22);
        values.set(`L:Lovis_Fail_Starter${id}`,1);
        values.set(`L:Lovis_Wear_Starter${id}_Health`,9);
    }
    values.set("L:Lovis_Cmd_Overhaul_Eng",1);
    instrument.checkCockpitActions(0);
    for (const id of [1,2]) {
        assert.equal(values.get(`L:Lovis_Fault_Eng${id}`),4096);
        assert.equal(values.get(`L:Lovis_Fail_Starter${id}`),1);
        assert.equal(values.get(`L:Lovis_Wear_Starter${id}_Health`),9);
    }
});

test("extended maintenance tracks associated hours and landing cycles without inventing overhaul history", () => {
    const {instrument,values}=fixture();
    values.set("A:MOTION SIMULATION",1);
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    instrument.updateExtendedMaintenance(3600);
    for(const id of [1,3,5,7,9,11,12,13,14,15])
        assert.equal(values.get("L:Lovis_Item_"+id+"_Hours"),1);
    for(const id of [2,4,6,8,10])assert.equal(values.get("L:Lovis_Item_"+id+"_Hours"),0);
    values.set("A:GENERAL ENG COMBUSTION:2",1);
    instrument.updateExtendedMaintenance(3600);
    assert.equal(values.get("L:Lovis_Item_11_Hours"),2,"Shared hours are never doubled");
    values.set("A:SIM ON GROUND",1);
    instrument.updateExtendedMaintenance(1);
    instrument.updateExtendedMaintenance(1);
    for(let id=1;id<=15;id++) {
        assert.equal(values.get("L:Lovis_Item_"+id+"_Cycles"),1);
        assert.equal(values.get("L:Lovis_Item_"+id+"_History_Known"),0);
    }
    const before=new Map(values);
    values.set("A:MOTION SIMULATION",0);
    instrument.updateExtendedMaintenance(3600);
    for(const [name,value] of before)if(name.startsWith("L:"))assert.equal(values.get(name),value,name);
});

test("every new supply service is isolated, ground guarded and distinct from inspection", () => {
    const items=require("../src/maintenance/programs-template.json").metadata.serviceItems;
    for(const [index,item] of items.entries()) {
        const {instrument,values}=fixture();
        for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])values.set("A:"+name,1);
        for(const id of [1,2])values.set("A:GENERAL ENG RPM:"+id,0);
        for(const supply of instrument._automaticOwner.meta.maintenanceSupplies)values.set("L:Lovis_"+supply.name,12);
        for(let id=1;id<=15;id++) {
            values.set("L:Lovis_Item_"+id+"_Hours",42);
            values.set("L:Lovis_Item_"+id+"_Cycles",7);
        }
        const before=new Map(values);
        values.set("L:Lovis_Cmd_Supply_Work",index+1);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Supply_Work_Status"),1);
        for(const [name,value]of before)if(!name.startsWith("L:Lovis_Log_"))assert.equal(values.get(name),value);
        for(const [name,value]of [["GROUND VELOCITY",0.5],["GENERAL ENG RPM:1",0.1],
            ["GENERAL ENG STARTER ACTIVE:2",1],["SIM ON GROUND",0]]) {
            const key="A:"+name,prior=values.get(key)||0;
            values.set(key,value);values.set("L:Lovis_Cmd_Supply_Work",101+index);
            instrument.checkCockpitActions(0);
            assert.equal(values.get("L:Lovis_Supply_Work_Status"),-1,name);
            values.set(key,prior);
        }
        values.set("L:Lovis_Cmd_Supply_Work",101+index);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Supply_Work_Status"),2,item.label);
        for(const [name,value]of before) {
            if(name.startsWith("L:Lovis_Log_"))continue;
            const field=name.slice("L:Lovis_".length);
            assert.equal(values.get(name),Object.hasOwn(item.values,field)?item.values[field]:value,item.label+" "+name);
        }
        assert.ok(instrument.eventLog.some(line=>line.includes("SUPPLY SVC "+item.label)));
        assert.equal([...values.keys()].some(name=>name.startsWith("K:")),false);
    }
});

test("alcohol and electrolyte service refuses active equipment or charging power", () => {
    const {instrument,values}=fixture();
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])values.set("A:"+name,1);
    for(const id of [1,2])values.set("A:GENERAL ENG RPM:"+id,0);
    for(const [command,name] of [[114,"PROP DEICE SWITCH:2"],[115,"WINDSHIELD DEICE SWITCH"],
        [116,"ELECTRICAL MASTER BATTERY:Main_Battery"],[116,"ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS"]]) {
        values.set("A:"+name,1);
        values.set("L:Lovis_Cmd_Supply_Work",command);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Supply_Work_Status"),-1,name);
        values.set("A:"+name,0);
    }
});

test("tire wear, air charge and consumables are bookkeeping only with bounded powered consumption", () => {
    const {instrument,values}=fixture();
    for(const name of ["MOTION SIMULATION","SIM ON GROUND","GENERAL ENG COMBUSTION:1",
        "ELECTRICAL MASTER BATTERY:Main_Battery","PROP DEICE SWITCH:1","WINDSHIELD DEICE SWITCH"])
        values.set("A:"+name,1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    values.set("A:GROUND VELOCITY",10);
    values.set("A:BRAKE LEFT POSITION",100);
    instrument.updateExtendedMaintenance(3600);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"),94);
    assert.equal(values.get("L:Lovis_Tire_Right_Health"),98);
    assert.equal(values.get("L:Lovis_Tire_Left_Psi"),57.48);
    assert.equal(values.get("L:Lovis_Hyd_Accumulator_Precharge_Psi"),249.99);
    assert.equal(values.get("L:Lovis_Battery_Electrolyte_Pct"),99.98);
    assert.equal(values.get("L:Lovis_Prop_Alcohol_Pct"),80);
    assert.equal(values.get("L:Lovis_Windshield_Alcohol_Pct"),90);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    instrument.updateExtendedMaintenance(3600);
    assert.equal(values.get("L:Lovis_Prop_Alcohol_Pct"),80);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    instrument.updateExtendedMaintenance(36000);
    assert.equal(values.get("L:Lovis_Prop_Alcohol_Pct"),0);
    assert.equal(values.get("L:Lovis_Windshield_Alcohol_Pct"),0);
    for(const name of ["L:Lovis_Fault_Eng1","L:Lovis_Fault_Sys","L:Lovis_Fail_Eng1"])
        assert.equal(values.get(name),0);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"),100);
    assert.equal([...values.keys()].some(name=>name.startsWith("K:")),false);
});

test("fuel estimates conserve selected-tank contamination and never count initial fuel as refuelling", () => {
    const {instrument,values}=fixture();
    values.set("A:MOTION SIMULATION",1);
    values.set("A:FUEL TANK CENTER QUANTITY",100);
    values.set("A:FUEL TANK CENTER CAPACITY",200);
    instrument.updateExtendedMaintenance(1);
    assert.ok(values.get("L:Lovis_Fuel_Center_Water_Ml")<1e-4);
    values.set("A:AMBIENT IN CLOUD",1);
    values.set("L:Lovis_Fuel_Center_Water_Ml",10);
    values.set("L:Lovis_Fuel_Center_Sediment_Ml",5);
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    values.set("A:ENG FUEL FLOW GPH:1",20);
    values.set("L:LeftFuelSelector",1);
    instrument.updateExtendedMaintenance(3600);
    assert.ok(Math.abs(values.get("L:Lovis_Fuel_Strainer1_Water_Ml")-2.0005)<1e-10);
    assert.equal(values.get("L:Lovis_Fuel_Strainer1_Sediment_Ml"),1);
    assert.equal(values.get("L:Lovis_Fuel_Center_Water_Ml")+values.get("L:Lovis_Fuel_Strainer1_Water_Ml"),10.0025);
    assert.equal(values.get("L:Lovis_Fuel_Strainer2_Water_Ml"),0);
    const prior=values.get("L:Lovis_Fuel_Center_Water_Ml");
    values.set("A:AMBIENT IN CLOUD",0);
    values.set("A:ENG FUEL FLOW GPH:1",0);
    values.set("A:FUEL TANK CENTER QUANTITY",150);
    instrument.updateExtendedMaintenance(1);
    assert.ok(Math.abs(values.get("L:Lovis_Fuel_Center_Water_Ml")-(prior+0.05))<1e-4);
    assert.equal(values.get("A:FUEL TANK CENTER QUANTITY"),150);
});

test("boot condition tracks only powered selected use and never changes de-icing outputs", () => {
    const {instrument,values}=fixture();
    values.set("A:MOTION SIMULATION",1);
    values.set("A:STRUCTURAL DEICE SWITCH",1);
    const writes=[];
    const original=instrument._automaticOwner.set;
    instrument._automaticOwner.set=(name,unit,value)=>{writes.push(name);original(name,unit,value);};
    instrument.updateDeiceBootMaintenance(3600);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),1);
    assert.equal(values.get("L:Lovis_Wear_Boots_Health"),99.5);
    for(const [name,value] of [["A:MOTION SIMULATION",0],["A:STRUCTURAL DEICE SWITCH",0]]){
        values.set(name,value);
        instrument.updateDeiceBootMaintenance(3600);
        assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),1);
        values.set(name,1);
    }
    values.set("A:GENERAL ENG RPM:1",600);values.set("A:GENERAL ENG RPM:2",0);
    instrument.updateDeiceBootMaintenance(3600);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),1);
    values.set("A:GENERAL ENG RPM:2",601);
    values.set("L:Lovis_Wear_Boots_Health",0.1);
    instrument.updateDeiceBootMaintenance(3600);
    assert.equal(values.get("L:Lovis_Wear_Boots_Health"),0);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),2);
    assert.deepEqual([...new Set(writes)].sort(),
        ["L:Lovis_Boots_Operating_Hours","L:Lovis_Wear_Boots_Health"]);
    assert.throws(()=>instrument.updateDeiceBootMaintenance(-1),/invalid_deice_boot/);
    values.set("A:GENERAL ENG RPM:1",-0.02);values.set("A:GENERAL ENG RPM:2",0);
    instrument.updateDeiceBootMaintenance(3600);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),2);
});

test("de-icing boots remain worn after inspections and renew on repair or airframe overhaul", () => {
    const {instrument,values}=fixture();
    instrument._automaticOwner.meta.maintenanceItems=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    for(const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    const wear=()=>{values.set("L:Lovis_Wear_Boots_Health",40);values.set("L:Lovis_Boots_Operating_Hours",120);};
    wear();
    values.set("L:Lovis_Cmd_Replace_Boots",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Wear_Boots_Health"),40);
    for(const interval of [1,25,50]){
        values.set("L:Lovis_Cmd_Inspection",interval);
        instrument.checkCockpitActions(0);
        assert.equal(values.get("L:Lovis_Inspection_Status"),1);
        assert.equal(values.get("L:Lovis_Wear_Boots_Health"),40,String(interval));
    }
    values.set("L:Lovis_Cmd_Inspection",100);
    const oxygen=values.get("L:Lovis_Oxy1_Usable_L");
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Wear_Boots_Health"),40);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),120);
    assert.equal(values.get("L:Lovis_Oxy1_Usable_L"),oxygen);
    assert.ok(instrument.eventLog.some(line=>line.includes("INSP DE-ICE BOOTS:")));
    wear();
    values.set("L:Lovis_Cmd_Overhaul_Sys",1);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Wear_Boots_Health"),100);
    assert.equal(values.get("L:Lovis_Boots_Operating_Hours"),0);
    assert.ok(instrument.eventLog.some(line=>line.includes("DEICE BOOTS RENEWED")));
});

test("automatic inspections wait for a running cycle and safe shutdown and survive reload", () => {
    const {instrument,values}=fixture();
    instrument._automaticOwner.meta.maintenanceItems=require("../src/maintenance/programs-template.json").metadata.maintenanceItems;
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    values.set("L:Lovis_Hours_Since_Insp",27);
    values.set("L:Lovis_Hours_Since_50Hr_Insp",52);
    values.set("L:Lovis_Hours_Since_100Hr_Insp",99);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),27);
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    instrument.checkAutomaticInspection();
    assert.ok(instrument.eventLog.some(line=>line.endsWith("AUTO_INSP_CYCLE:ARMED")));
    instrument.eventLog=instrument.eventLog.slice();
    values.set("A:GENERAL ENG COMBUSTION:1",0);
    values.set("A:BRAKE PARKING INDICATOR",0);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Hours_Since_50Hr_Insp"),52);
    values.set("A:BRAKE PARKING INDICATOR",1);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),0);
    assert.equal(values.get("L:Lovis_Hours_Since_50Hr_Insp"),0);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),99);
    assert.ok(instrument.eventLog.some(line=>line.includes("AUTOMATIC 50-HR INSP SIGNED")));
    const count=instrument.eventLog.length;
    instrument.checkAutomaticInspection();
    assert.equal(instrument.eventLog.length,count);
});

test("scheduled inspection repairs only modeled faults and retains minor engine stress", () => {
    const {instrument,values}=fixture();
    values.set("L:Lovis_Fault_Eng1",6|64);
    values.set("L:Lovis_Wear_Eng1_Health",95);
    values.set("L:Lovis_Plug_Foul_1",40);
    values.set("L:Lovis_Wear_Brakes_Health",77);
    instrument.performScheduledInspection(100,true);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"),95);
    assert.equal(values.get("L:Lovis_Fault_Eng1")&6,6);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"),0);
    assert.equal(values.get("L:Lovis_Wear_Brakes_Health"),77);
    assert.ok(instrument.eventLog.some(line=>line.includes("FINDINGS REQUIRE REVIEW; NOT RELEASED")));
});

test("scheduled supply work waits for safe conditions then services and records all fitted items", () => {
    const {instrument,values}=fixture(), writes=[];
    const set=instrument._automaticOwner.set;
    instrument._automaticOwner.set=(name,unit,value)=>{ writes.push([name,value]); set(name,unit,value); };
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0],
        ["ELECTRICAL MASTER BATTERY:Main_Battery",1],["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",24],
        ["PROP DEICE SWITCH:1",1],["WINDSHIELD DEICE SWITCH",1]])
        values.set("A:"+name,value);
    for (const [name,value] of [["Hyd_Fluid_Pct",30],["Battery_Charge_Pct",40],
        ["Hyd_Accumulator_Precharge_Psi",100],["Prop_Alcohol_Pct",10],
        ["Windshield_Alcohol_Pct",20],["Battery_Electrolyte_Pct",30],
        ["Oxy1_Usable_L",100],["Oxy2_Usable_L",200],["Oxy1_Valve",1],
        ["Hours_Since_Insp",25]]) values.set("L:Lovis_"+name,value);
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    instrument.checkAutomaticInspection();
    values.set("A:GENERAL ENG COMBUSTION:1",0);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),25);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"),30);
    assert.ok(instrument.eventLog.some(line => /AUTO_INSP_SUPPLY_WAIT:.*DEAD BUS.*PROP DE-ICE OFF.*WINDSHIELD DE-ICE OFF.*OXYGEN VALVES CLOSED/.test(line)));
    assert.ok(!instrument.eventLog.some(line => line.includes(" INSPECTION_SUPPLIES:")));
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery",0);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    values.set("A:PROP DEICE SWITCH:1",0);
    values.set("A:WINDSHIELD DEICE SWITCH",0);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Hours_Since_Insp"),25);
    values.set("L:Lovis_Oxy1_Valve",0);
    instrument.checkAutomaticInspection();
    assert.equal(values.get("L:Lovis_Cmd_Service_Battery"),1);
    instrument.checkCockpitActions(2);
    assert.equal(values.get("L:Lovis_Battery_Charge_Pct"),40);
    for (let i=0;i<4;i++) {
        instrument.checkCockpitActions(2);
        instrument.checkAutomaticInspection();
    }
    for (const [name,value] of [["Hyd_Fluid_Pct",100],["Battery_Charge_Pct",100],
        ["Hyd_Accumulator_Precharge_Psi",250],["Prop_Alcohol_Pct",100],
        ["Windshield_Alcohol_Pct",100],["Battery_Electrolyte_Pct",100],
        ["Oxy1_Usable_L",821.18855232],["Oxy2_Usable_L",821.18855232*4],
        ["Hours_Since_Insp",0]]) assert.equal(values.get("L:Lovis_"+name),value,name);
    assert.equal(values.get("A:ELECTRICAL BATTERY LEVEL:Main_Battery"),100);
    assert.ok(instrument.eventLog.some(line => line.endsWith(" INSPECTION_SUPPLIES:C-47")));
    assert.ok(!writes.some(([name]) => /SWITCH|_Valve|_Emergency|^K:/.test(name)));
    for (let i=0;i<270;i++) instrument.recordLog("TEST RECORD "+i,true);
    assert.ok(instrument.eventLog.some(line => line.endsWith(" INSPECTION_SUPPLIES:C-47")));
});

test("manual inspection records supply inspection without servicing; DC-3 does not refill oxygen", () => {
    const {instrument,values}=fixture();
    instrument.airframe="DC-3";
    values.set("L:Lovis_Hyd_Fluid_Pct",20);
    values.set("L:Lovis_Oxy1_Usable_L",10);
    instrument.performScheduledInspection(25,false);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"),20);
    assert.equal(values.get("L:Lovis_Oxy1_Usable_L"),10);
    assert.ok(instrument.eventLog.some(line => line.endsWith(" INSPECTION_SUPPLIES:DC-3")));
});

test("scheduled electrical work waits for confirmed power-off and saves switch state", () => {
    const {instrument,values}=fixture(), commands=[];
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0],
        ["ELECTRICAL MASTER BATTERY:Main_Battery",1],["ELECTRICAL MASTER BATTERY:Battery_Cart",1],
        ["EXTERNAL POWER ON:External_Power",1],["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",24]])
        values.set("A:"+name,value);
    values.set("L:DUCKWORKS_SWITCH_BAT_Position",0);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position",0);
    values.set("L:Lovis_Hours_Since_100Hr_Insp",101);
    values.set("L:Lovis_Fault_Sys",256);
    let saves=0;
    instrument._automaticOwner.mechanicPowerCommand=(...command)=>commands.push(command);
    instrument._automaticOwner.saveCockpitValves=()=>{saves++;return true;};
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    instrument.checkAutomaticInspection();
    values.set("A:GENERAL ENG COMBUSTION:1",0);
    instrument.checkAutomaticInspection();
    assert.deepEqual(commands,[]);
    instrument.checkAutomaticInspection();
    assert.deepEqual(commands[0],["L:DUCKWORKS_SWITCH_BATCART_Position",1,0]);
    instrument.checkAutomaticInspection();
    assert.equal(commands.length,1);
    assert.equal(values.get("L:Lovis_Fault_Sys")&256,256);
    values.set("A:BRAKE PARKING INDICATOR",0);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position",1);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart",0);
    instrument.checkAutomaticInspection();
    assert.equal(commands.length,1);
    values.set("A:BRAKE PARKING INDICATOR",1);
    instrument.eventLog=instrument.eventLog.slice();
    instrument.checkAutomaticInspection();
    assert.deepEqual(commands[1],["K:LOVIS_MAINTENANCE_BATTERY_OFF",0,1,0]);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery",0);
    values.set("L:DUCKWORKS_SWITCH_BAT_Position",1);
    instrument.checkAutomaticInspection();
    assert.deepEqual(commands[2],["K:TOGGLE_EXTERNAL_POWER",1,1]);
    values.set("A:EXTERNAL POWER ON:External_Power",0);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    instrument.checkAutomaticInspection();
    assert.equal(saves,1);
    assert.equal(values.get("L:Lovis_Fault_Sys")&256,0);
    assert.equal(values.get("L:Lovis_Hours_Since_100Hr_Insp"),0);
    assert.ok(instrument.eventLog.some(line=>line.includes("BUS OFF CONFIRMED; SWITCH STATE SAVED")));
});

test("electrical squawk power-off survives reload without replaying an unconfirmed command", () => {
    const first=fixture(), report="a".repeat(32), commands=[];
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0],
        ["ELECTRICAL MASTER BATTERY:Main_Battery",1],["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",24]])
        first.values.set("A:"+name,value);
    first.values.set("L:DUCKWORKS_SWITCH_BAT_Position",0);
    first.values.set("L:Lovis_Fault_Sys",256);
    first.instrument._automaticOwner.mechanicPowerCommand=(...command)=>commands.push(command);
    first.instrument.applyPilotSquawk({id:report,action:"open",report,system:"ELECTRICAL",symptom:"SMOKE",remarks:""});
    first.instrument.checkPilotSquawkWork();
    first.instrument.checkPilotSquawkWork();
    assert.deepEqual(commands,[["K:LOVIS_MAINTENANCE_BATTERY_OFF",0,1,0]]);
    const resumed=fixture();
    for (const [name,value] of first.values) resumed.values.set(name,value);
    resumed.instrument.eventLog=first.instrument.eventLog.slice();
    resumed.instrument._automaticOwner.mechanicPowerCommand=(...command)=>commands.push(command);
    resumed.instrument.checkPilotSquawkWork();
    assert.equal(commands.length,1);
    assert.equal(resumed.values.get("L:Lovis_Fault_Sys")&256,256);
    assert.ok(resumed.instrument.openPilotSquawks().some(entry=>entry.id===report));
    resumed.values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery",0);
    resumed.values.set("L:DUCKWORKS_SWITCH_BAT_Position",1);
    resumed.values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    let saved=0;
    resumed.instrument._automaticOwner.saveCockpitValves=()=>{saved++;return true;};
    resumed.instrument.checkPilotSquawkWork();
    assert.equal(saved,1);
    assert.equal(resumed.values.get("L:Lovis_Fault_Sys")&256,0);
    assert.ok(resumed.instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+report+":REPAIRED:")));
    assert.ok(decodeURIComponent(resumed.instrument.unreadMechanicReports()[0].entry)
        .includes("BUS POWER OFF CONFIRMED; SWITCH STATE SAVED"));
});

test("inspection release notes reflect modeled findings and stay scoped", () => {
    const clean = fixture();
    clean.instrument.performScheduledInspection(25, false);
    assert.ok(clean.instrument.eventLog.some(line =>
        line.includes("25-HR INSP INSPECTED COMPONENTS RETURNED TO SERVICE; MODELED SCOPE ONLY")));
    assert.ok(clean.instrument.eventLog.some(line => line.includes(" INSPECTION_SNAPSHOT:FuelPump1:")));

    const failed = fixture();
    failed.values.set("L:Lovis_Fault_Eng1", 64);
    failed.instrument.performScheduledInspection(25, false);
    assert.ok(failed.instrument.eventLog.some(line =>
        line.includes("25-HR INSP FINDINGS REQUIRE REVIEW; NOT RELEASED")));
    assert.ok(!failed.instrument.eventLog.some(line => line.includes("RETURNED TO SERVICE")));
    const pending = fixture();
    const report = "a".repeat(32);
    pending.instrument.applyPilotSquawk({id:report, action:"open", report,
        system:"GEAR", symptom:"NOISE", remarks:""});
    pending.instrument.performScheduledInspection(25, false);
    assert.ok(pending.instrument.eventLog.some(line => line.includes("FINDINGS REQUIRE REVIEW; NOT RELEASED")));
});

test("one resolved squawk does not release a system with another open report", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    for (const letter of ["a","b"]) {
        const report=letter.repeat(32);
        instrument.applyPilotSquawk({id:report,action:"open",report,system:"GEAR",symptom:"NOISE",remarks:""});
    }
    instrument.checkPilotSquawkWork();
    const report=instrument.unreadMechanicReports()[0].entry;
    assert.match(decodeURIComponent(report), /OTHER REPORTS FOR THIS SYSTEM REMAIN OPEN; NOT RELEASED/);
    assert.ok(!instrument.eventLog.some(line=>line.includes("ITEM RETURNED TO SERVICE: GEAR")));
});

test("pilot reports persist through log trimming and require a matching parked inspection before closure", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    const report="a".repeat(32);
    const request={id:"b".repeat(32)+"-1",action:"open",report,system:"ENGINE_1",symptom:"Rough",remarks:""};
    instrument.applyPilotSquawk(request);
    for (let i=0;i<260;i++) instrument.recordLog("OTHER EVENT "+i,true);
    assert.equal(instrument.openPilotSquawks().length,1);
    instrument.applyPilotSquawk({...request,id:"b".repeat(32)+"-2",action:"close"});
    assert.equal(instrument.openPilotSquawks().length,1);
    instrument.recordLog("INSP ENGINE 2: CONDITION 70%",true);
    instrument.applyPilotSquawk({...request,id:"b".repeat(32)+"-3",action:"close"});
    assert.equal(instrument.openPilotSquawks().length,1);
    instrument.recordLog("ITEM INSP ENGINE 1: CONDITION 70%",true);
    values.set("A:BRAKE PARKING INDICATOR",0);
    instrument.applyPilotSquawk({...request,id:"b".repeat(32)+"-4",action:"close"});
    assert.equal(instrument.openPilotSquawks().length,1);
    values.set("A:BRAKE PARKING INDICATOR",1);
    instrument.applyPilotSquawk({...request,id:"b".repeat(32)+"-5",action:"close"});
    assert.equal(instrument.openPilotSquawks().length,0);
});

test("engine mechanic report identifies and overhauls only its worn starter", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    values.set("L:Lovis_Wear_Starter1_Health",60);
    values.set("L:Lovis_Wear_Starter2_Health",45);
    const report="a".repeat(32);
    instrument.applyPilotSquawk({id:"b".repeat(32),action:"open",report,system:"ENGINE_1",
        symptom:"OTHER",remarks:"Slow starter"});
    instrument.checkPilotSquawkWork();
    assert.equal(values.get("L:Lovis_Wear_Starter1_Health"),100);
    assert.equal(values.get("L:Lovis_Wear_Starter2_Health"),45);
    assert.match(decodeURIComponent(instrument.unreadMechanicReports()[0].entry),/STARTER 1: FOUND STARTER WEAR; WORK ITEM OVERHAUL/);
});

test("mechanics wait for safe parking, repair only reported faults and retain unread results", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",0],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    const report="a".repeat(32), id="b".repeat(32);
    instrument.applyPilotSquawk({id,action:"open",report,system:"ENGINE_1",symptom:"NOISE",remarks:""});
    values.set("L:Lovis_Wear_Eng1_Health",25);
    values.set("L:Lovis_Wear_Eng2_Health",30);
    values.set("L:Lovis_Fault_Eng1",2);
    values.set("L:Lovis_Fault_Eng2",2);
    instrument.checkPilotSquawkWork();
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"),25);
    assert.equal(instrument.unreadMechanicReports().length,0);
    values.set("A:BRAKE PARKING INDICATOR",1);
    instrument.checkPilotSquawkWork();
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"),100);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"),30);
    assert.equal(values.get("L:Lovis_Fault_Eng2"),2);
    assert.equal(instrument.openPilotSquawks().length,0);
    assert.match(instrument.unreadMechanicReports()[0].entry,/:REPAIRED:/);
    for (let i=0;i<270;i++) instrument.recordLog("UNRELATED EVENT "+i,true);
    assert.equal(instrument.unreadMechanicReports().length,1);
    assert.ok(instrument.eventLog.some(line=>line.includes(":OPEN:"+report+":")));
    assert.ok(instrument.eventLog.some(line=>line.includes(":CLOSE:"+report)));
    instrument.eventLog=instrument.eventLog.slice();
    instrument.applyPilotSquawk({id:id+"-1",action:"ack",report});
    assert.equal(instrument.unreadMechanicReports().length,0);
    assert.ok(instrument.eventLog.some(line=>line.includes(":REPAIRED:")));
});

test("mechanics resolve free-text engine squawks and retain results across reload", () => {
    for (const engine of [1, 2]) for (const failed of [false, true]) {
        const { instrument, values } = fixture();
        for (const [name, value] of [["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
            ["MOTION SIMULATION", 1], ["GENERAL ENG RPM:1", 0], ["GENERAL ENG RPM:2", 0]])
            values.set("A:" + name, value);
        const report = "a".repeat(32);
        values.set(`L:Lovis_Fault_Eng${engine}`, failed ? 2 : 0);
        values.set(`L:Lovis_Wear_Eng${3 - engine}_Health`, 37);
        instrument.applyPilotSquawk({ id: report, action: "open", report,
            system: `ENGINE_${engine}`, symptom: "OTHER", remarks: "backfiring" });
        instrument.checkPilotSquawkWork();
        assert.equal(instrument.openPilotSquawks().length, 0);
        assert.equal(values.get(`L:Lovis_Wear_Eng${3 - engine}_Health`), 37);
        const outcome = failed ? "INSPECTED" : "NO_FINDINGS";
        assert.ok(instrument.eventLog.some(line => line.includes(`MECHANIC_REPORT:${report}:${outcome}:`)));
        const result = decodeURIComponent(instrument.unreadMechanicReports()[0].entry);
        if (failed) {
            assert.match(result, /FOUND OIL\/MECHANICAL STRESS; INSPECTED; CONDITION AND STRESS RETAINED; NO OVERHAUL/);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 2, 2);
            assert.ok(!instrument.eventLog.some(line => line.includes("ITEM OVERHAUL")));
            assert.doesNotMatch(result, /RETURNED TO SERVICE/);
        }
        else {
            assert.doesNotMatch(result, /OVERHAUL/);
            assert.ok(!instrument.eventLog.some(line => line.includes("ITEM OVERHAUL")));
        }
        const reloaded = fixture().instrument;
        reloaded.eventLog = instrument.eventLog.slice();
        assert.equal(reloaded.openPilotSquawks().length, 0);
        assert.equal(reloaded.unreadMechanicReports().length, 1);
        reloaded.applyPilotSquawk({ id: report + "-1", action: "ack", report });
        assert.equal(reloaded.unreadMechanicReports().length, 0);
        assert.ok(reloaded.eventLog.some(line => line.includes(`MECHANIC_REPORT:${report}:${outcome}:`)));
    }
});

test("minor engine stress is inspected without renewing wear; severe wear and failures still get work", () => {
    for (const engine of [1, 2]) for (const [health, failed, expected] of [
        [100, 0, "INSPECTED"], [75, 0, "INSPECTED"], [74.9, 0, "REPAIRED"], [99, 1, "REPAIRED"]
    ]) {
        const { instrument, values } = fixture();
        for (const [name, value] of [["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
            ["MOTION SIMULATION", 1], ["GENERAL ENG RPM:1", 0], ["GENERAL ENG RPM:2", 0]])
            values.set("A:" + name, value);
        const report = "a".repeat(32);
        values.set(`L:Lovis_Fault_Eng${engine}`, 6);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, health);
        values.set(`L:Lovis_Fail_Eng${engine}`, failed);
        values.set(`L:eng${engine}failcount`, 180);
        values.set(`L:eng${3 - engine}failcount`, 37);
        instrument.applyPilotSquawk({ id: report, action: "open", report,
            system: `ENGINE_${engine}`, symptom: "OTHER", remarks: "rough" });
        instrument.checkPilotSquawkWork();
        assert.equal(instrument.openPilotSquawks().length, 0);
        assert.match(instrument.unreadMechanicReports()[0].entry, new RegExp(`:${expected}:`));
        assert.equal(values.get(`L:eng${engine}failcount`), expected === "INSPECTED" ? 180 : 0);
        assert.equal(values.get(`L:eng${3 - engine}failcount`), 37);
        if (expected === "INSPECTED") {
            assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), health);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 6, 6);
            assert.equal(values.get(`L:Lovis_Inspected_Eng${engine}`), health);
            assert.ok(!instrument.eventLog.some(line => line.includes("ITEM OVERHAUL ENGINE")));
        } else {
            assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 100);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 6, 0);
        }
    }
});

test("minor engine stress remains recorded alongside other work or an open supply finding", () => {
    for (const engine of [1, 2]) for (const lowOil of [false, true]) {
        const { instrument, values } = fixture();
        for (const [name, value] of [["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
            ["MOTION SIMULATION", 1], ["GENERAL ENG RPM:1", 0], ["GENERAL ENG RPM:2", 0]])
            values.set("A:" + name, value);
        const report = "a".repeat(32);
        values.set(`L:Lovis_Fault_Eng${engine}`, 3);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 95);
        values.set(`L:Lovis_Wear_Prop${engine}_Health`, 50);
        values.set(`L:Lovis_Eng${engine}_Oil_Gal`, lowOil ? 10 : 25);
        instrument.applyPilotSquawk({ id: report, action: "open", report,
            system: `ENGINE_${engine}`, symptom: "OTHER", remarks: "rough" });
        instrument.checkPilotSquawkWork();
        const result = decodeURIComponent(instrument.unreadMechanicReports()[0].entry);
        assert.match(result, new RegExp(lowOil ? ":OPEN:" : ":REPAIRED:"));
        assert.match(result, /INSPECTED; CONDITION AND STRESS RETAINED; NO OVERHAUL/);
        assert.doesNotMatch(result, /RETURNED TO SERVICE/);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 95);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 3, 2);
        assert.equal(values.get(`L:Lovis_Wear_Prop${engine}_Health`), 100);
        assert.equal(instrument.openPilotSquawks().length, lowOil ? 1 : 0);
    }
});

test("mechanic repair details fit the saved report limit with multiple engine findings", () => {
    for (const engine of [1, 2]) {
        const { instrument, values } = fixture();
        for (const [name, value] of [["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
            ["MOTION SIMULATION", 1], ["GENERAL ENG RPM:1", 0], ["GENERAL ENG RPM:2", 0]])
            values.set("A:" + name, value);
        const report = "a".repeat(32);
        values.set(`L:Lovis_Fault_Eng${engine}`, 3071);
        values.set(`L:Lovis_Fail_Eng${engine}`, 1);
        values.set(`L:Lovis_Fire_Eng${engine}`, 1);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 10);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 100);
        values.set(`L:Lovis_Eng${engine}_Oil_Gal`, 5);
        values.set(`L:Lovis_Fuel_Strainer${engine}_Water_Ml`, 10000);
        values.set(`L:Lovis_Fuel_Strainer${engine}_Sediment_Ml`, 10000);
        values.set(`A:ENG FAILED:${engine}`, 1);
        instrument.applyPilotSquawk({ id: report, action: "open", report,
            system: `ENGINE_${engine}`, symptom: "OTHER", remarks: "backfiring" });
        instrument.checkPilotSquawkWork();
        const result = instrument.unreadMechanicReports()[0].entry;
        const details = result.slice(result.lastIndexOf(":") + 1);
        assert.ok(details.length <= 800);
        assert.ok(Buffer.byteLength(result) <= 1024);
        assert.match(decodeURIComponent(details), /FOUND .*THERMAL STRESS.*SEVERE WEAR; WORK ENGINE OVERHAUL/);
        assert.match(decodeURIComponent(details), /FOULED PLUGS; WORK IGNITION\/PLUG OVERHAUL/);
        assert.match(decodeURIComponent(details), /NATIVE FAILURE REQUIRES REVIEW/);
        assert.match(result, /:OPEN:/);
    }
});

test("minor stress with multiple repairs and unresolved supplies fits the saved report", () => {
    for (const engine of [1, 2]) {
        const { instrument, values } = fixture();
        for (const [name, value] of [["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1],
            ["MOTION SIMULATION", 1], ["GENERAL ENG RPM:1", 0], ["GENERAL ENG RPM:2", 0]])
            values.set("A:" + name, value);
        const report = "a".repeat(32);
        values.set(`L:Lovis_Fault_Eng${engine}`, 3071 & ~16);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 95);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 100);
        values.set(`L:Lovis_Eng${engine}_Oil_Gal`, 5);
        values.set(`L:Lovis_Fuel_Strainer${engine}_Water_Ml`, 10000);
        values.set(`L:Lovis_Fuel_Strainer${engine}_Sediment_Ml`, 10000);
        instrument.applyPilotSquawk({ id: report, action: "open", report,
            system: `ENGINE_${engine}`, symptom: "OTHER", remarks: "rough" });
        instrument.checkPilotSquawkWork();
        const result = instrument.unreadMechanicReports()[0].entry;
        const details = result.slice(result.lastIndexOf(":") + 1);
        assert.match(result, /:OPEN:/);
        assert.match(decodeURIComponent(details), /INSPECTED; CONDITION AND STRESS RETAINED; NO OVERHAUL/);
        assert.ok(details.length <= 800);
        assert.ok(Buffer.byteLength(result) <= 1024);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 95);
    }
});

test("mechanics close supported clean reports but leave unsupported, unsafe and unowned findings open", () => {
    const {instrument,values}=fixture();
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["GENERAL ENG RPM:1",0],["GENERAL ENG RPM:2",0]])
        values.set("A:"+name,value);
    const open=(character,system,symptom="OTHER")=>{
        const report=character.repeat(32);
        instrument.applyPilotSquawk({id:report,action:"open",report,system,symptom,remarks:""});
        instrument.checkPilotSquawkWork();
        return report;
    };
    const clean=open("a","GEAR","UNUSUAL%20INDICATION");
    assert.ok(instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+clean+":NO_FINDINGS:")));
    const unsupported=open("b","OTHER");
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===unsupported));
    values.set("L:Lovis_Fault_Sys",256);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",24);
    const electrical=open("c","ELECTRICAL","SMOKE");
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===electrical));
    assert.equal(values.get("L:Lovis_Fault_Sys")&256,256);
    instrument.applyPilotSquawk({id:"e".repeat(32),action:"close",report:electrical});
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===electrical));
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",0);
    instrument.checkPilotSquawkWork();
    assert.equal(values.get("L:Lovis_Fault_Sys")&256,0);
    assert.ok(!instrument.openPilotSquawks().some(report=>report.id===electrical));
    assert.ok(instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+electrical+":REPAIRED:")));
    values.set("A:ENG FAILED:1",1);
    const engine=open("d","ENGINE_1","OTHER");
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===engine));
    assert.ok(instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+engine+":OPEN:")));
    instrument.recordLog("ITEM INSP ENGINE 1: CONDITION 100%",true);
    instrument.applyPilotSquawk({id:"e".repeat(32)+"-3",action:"close",report:engine});
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===engine));
    instrument.applyPilotSquawk({id:"e".repeat(32)+"-4",action:"ack",report:engine});
    values.set("A:ENG FAILED:1",0);
    instrument.applyPilotSquawk({id:"e".repeat(32)+"-5",action:"recheck",report:engine});
    instrument.checkPilotSquawkWork();
    assert.ok(!instrument.openPilotSquawks().some(report=>report.id===engine));
    instrument.elecFire={seconds:1,deadSeconds:0,damaged:false};
    const activeFire=open("f","ELECTRICAL","SMOKE");
    assert.ok(instrument.openPilotSquawks().some(report=>report.id===activeFire));
    assert.ok(!instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+activeFire+":")));
    instrument.elecFire=null;
    instrument.checkPilotSquawkWork();
    assert.ok(instrument.eventLog.some(line=>line.includes("MECHANIC_REPORT:"+activeFire+":")));
});

test("oxygen tooltip values follow each control and distinguish civilian installations", () => {
    const {source} = oxygenFixture();
    const control = source.match(/<Template Name="Lovis_Crew_Oxygen_Control">([\s\S]*?)<\/Template>/)[1];
    assert.match(control, /<UseInputEvent ID="Lovis_Oxygen_Tooltip"\s*\/>/);
    assert.match(control, /<TOOLTIP_ENTRY_0>Lovis_Oxygen_Tooltip_#NODE_ID#<\/TOOLTIP_ENTRY_0>/);
    assert.match(source, /<Preset ID="Lovis_Oxygen_Tooltip_#NODE_ID#">/);
    const title = control.match(/<TOOLTIP_TITLE>([\s\S]*?)<\/TOOLTIP_TITLE>/)[1];
    assert.match(title, /'#TITLE#'/);
    assert.doesNotMatch(title, /Lovis_Oxy|TITLE_ON|TITLE_OFF/);
    const value = source.match(/<TTValue RPN="True">([\s\S]*?)<\/TTValue>/)[1];
    assert.match(value, /\(L:Lovis_Oxy#ID#_#CONTROL#, bool\) if\{ '#VALUE_ON#' \} els\{ '#VALUE_OFF#' \}/);
    const uses = [...source.matchAll(/<UseTemplate Name="Lovis_Crew_Oxygen_Control">([\s\S]*?)<\/UseTemplate>/g)];
    assert.equal(uses.length, 8);
    for (const [, body] of uses) {
        const id = body.match(/<ID>(\d)<\/ID>/)[1];
        const name = body.match(/<CONTROL>([^<]+)<\/CONTROL>/)[1];
        assert.match(body, /<TITLE>(?:Pilot|Copilot) Oxygen [^<]+<\/TITLE>/);
        assert.doesNotMatch(body.match(/<TITLE>([^<]+)<\/TITLE>/)[1], /\b(?:ON|OFF|OPEN|CLOSED)\b/);
        assert.match(body, /<VALUE_ON>(?:ON|OPEN)[^<]*<\/VALUE_ON>/);
        assert.match(body, /<VALUE_OFF>(?:OFF|CLOSED)[^<]*<\/VALUE_OFF>/);
        if (name === "AutoMix") assert.match(body, /<VALUE_OFF>OFF - pure oxygen on demand<\/VALUE_OFF>/);
        if (name === "Emergency") assert.match(body, /<VALUE_ON>OPEN - continuous flow<\/VALUE_ON>/);
        const program = parseStrictRpn(value.replaceAll("#ID#", id).replaceAll("#CONTROL#", name)
            .replace("'Not fitted'", "-1").replace("'#VALUE_ON#'", "1").replace("'#VALUE_OFF#'", "0"));
        const m = new StrictRpnMachine();
        for (const setting of [0, 1]) {
            m.set(`L:Lovis_Oxy${id}_${name}`, setting);
            m.execute(program);
            assert.equal(m.pop(), setting);
        }
        m.set("L:Lovis_Airframe_Civil", 1);
        m.execute(program);
        assert.equal(m.pop(), -1);
    }
});

test("heater tooltip values report on/off and spill settings with the lamp overlay emissive", () => {
    const {source} = cabinHeatFixture();
    const lens = source.match(/<Template Name="Lovis_Cabin_Heat_Lens">([\s\S]*?)<\/Template>/)[1];
    assert.match(lens, /<UseInputEvent ID="Lovis_Heat_Tooltip"\s*\/>/);
    assert.match(lens, /<TOOLTIP_ENTRY_0>Lovis_Heat_Tooltip_#NODE_ID#<\/TOOLTIP_ENTRY_0>/);
    assert.doesNotMatch(lens.match(/<TOOLTIP_TITLE>([\s\S]*?)<\/TOOLTIP_TITLE>/)[1], /Lovis_CabinHeat/);
    assert.match(source, /<Preset ID="Lovis_Heat_Tooltip_#NODE_ID#">/);
    assert.match(source, /<TTValue RPN="True">#VALUE#<\/TTValue>/);
    const left = source.match(/<NODE_ID>leftheatwarnOFF<\/NODE_ID>([\s\S]*?)<\/UseTemplate>/)[1];
    const right = source.match(/<NODE_ID>rightheatwarnOFF<\/NODE_ID>([\s\S]*?)<\/UseTemplate>/)[1];
    const heat = left.match(/<VALUE>([\s\S]*?)<\/VALUE>/)[1];
    const heatProgram = parseStrictRpn(heat.replace("'ON'", "1").replace("'OFF'", "0"));
    const spill = right.match(/<VALUE>([\s\S]*?)<\/VALUE>/)[1];
    const program = parseStrictRpn(spill.replace("'OPEN'", "1").replace("'CLOSED'", "0"));
    const m = new StrictRpnMachine();
    for (const setting of [0, 1]) {
        m.set("L:Lovis_CabinHeat_Enabled", setting);
        m.execute(heatProgram);
        assert.equal(m.pop(), setting);
        m.set("L:Lovis_CabinHeat_Spill", setting);
        m.execute(program);
        assert.equal(m.pop(), setting);
    }
    const lamp = source.match(/<Template Name="Lovis_Cabin_Heat_Lamp">([\s\S]*?)<\/Template>/)[1];
    assert.match(lamp, /ASOBO_GT_Material_Emissive_Code/);
    assert.match(lamp, /<EMISSIVE_CODE>4<\/EMISSIVE_CODE>/);
});

test("oxygen emergency bypass consumes continuous supply even without mask and stops with valve closed", () => {
    const {machine: m, tick} = oxygenFixture();
    m.set("L:Lovis_Oxy1_Emergency", 1);
    const initial = m.get("L:Lovis_Oxy1_Usable_L");
    tick(60);
    assert.equal(m.get("L:Lovis_Oxy1_Flow_Lpm"), 6);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy1_Usable_L") - (initial - 6)) < 1e-8);
    assert.equal(m.get("L:Lovis_Oxy1_Available"), 0);
    assert.equal(m.get("L:Lovis_Oxy2_Quantity_Pct"), 100);
    m.set("L:Lovis_Oxy1_Mask", 1);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Available"), 1);
    assert.equal(m.get("L:Lovis_Oxy1_Breathing"), 1);
    m.set("L:Lovis_Oxy1_Valve", 0);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Flow_Lpm"), 0);
    assert.equal(m.get("L:Lovis_Oxy1_Breathing"), 0);
    m.set("L:Lovis_Oxy1_Valve", 1);
    m.set("L:Lovis_Oxy1_Emergency", 0);
    m.set("L:Lovis_Oxy1_Mask", 0);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Flow_Lpm"), 0);
});

for (const variant of ["classic", "retrofit"])
test(`oxygen refill is explicit, guarded, logged and independent of ordinary servicing (${variant})`, () => {
    const {instrument, values} = fixture();
    instrument.aircraftVariant = variant;
    const set = (name, value) => values.set(name.startsWith("L:") ? name : "A:" + name, value);
    set("SIM ON GROUND", 1); set("BRAKE PARKING INDICATOR", 1); set("MOTION SIMULATION", 1);
    for (const id of [1, 2]) {
        set("GENERAL ENG RPM:" + id, 0);
        set("L:Lovis_Oxy" + id + "_Usable_L", 100 * id);
    }
    instrument.checkCockpitActions(1);
    assert.equal(values.get("L:Lovis_Oxy1_Usable_L"), 100);
    for (const [name, unsafe] of [["SIM ON GROUND", 0], ["BRAKE PARKING INDICATOR", 0],
        ["GROUND VELOCITY", 1], ["GENERAL ENG RPM:1", 1], ["GENERAL ENG STARTER:2", 1],
        ["L:Lovis_Oxy1_Valve", 1], ["L:Lovis_Oxy2_Emergency", 1]]) {
        const key = name.startsWith("L:") ? name : "A:" + name;
        const prior = values.get(key) || 0;
        set(name, unsafe); set("L:Lovis_Cmd_Refill_Oxygen", 1);
        instrument.checkCockpitActions(1);
        assert.equal(values.get("L:Lovis_Cmd_Refill_Oxygen"), 0);
        assert.equal(values.get("L:Lovis_Oxygen_Service_Status"), -1);
        assert.equal(values.get("L:Lovis_Oxy1_Usable_L"), 100);
        set(name, prior);
    }
    set("L:Lovis_Cmd_Refill_Oxygen", 1);
    instrument.checkCockpitActions(1);
    assert.equal(values.get("L:Lovis_Oxy1_Usable_L"), 821.18855232);
    assert.equal(values.get("L:Lovis_Oxy2_Usable_L"), 821.18855232 * 4);
    assert.equal(values.get("L:Lovis_Oxygen_Service_Status"), 1);
    assert.ok(instrument.eventLog.some(entry => entry.includes("OXYGEN SVC:")));
    assert.equal(instrument.eventLog.filter(entry => entry.includes("OXYGEN SVC:")).length, 1);
});

for (const variant of ["classic", "retrofit"])
test(`normal oxygen uses separate G-1 banks and the documented 20,000 ft endurance (${variant})`, () => {
    const {machine: m, tick} = oxygenFixture(variant);
    assert.equal(m.get("L:Lovis_Oxy1_Pressure_Psi"), 400);
    assert.equal(m.get("L:Lovis_Oxy2_Pressure_Psi"), 400);
    tick(60);
    assert.equal(m.get("L:Lovis_Oxy1_Quantity_Pct"), 100, "No mask, no demand");
    for (const id of [1, 2]) m.set(`L:Lovis_Oxy${id}_Mask`, 1);
    tick(60);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy1_Flow_Lpm") - 821.18855232 / 285) < 1e-10);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy1_Quantity_Pct") - (100 - 100 / 285)) < 1e-9);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy2_Quantity_Pct") - (100 - 25 / 285)) < 1e-9);
    m.set("L:Lovis_Oxy1_Valve", 0);
    const before = m.get("L:Lovis_Oxy1_Usable_L");
    tick(60);
    assert.equal(m.get("L:Lovis_Oxy1_Usable_L"), before);
    assert.equal(m.get("L:Lovis_Oxy1_Line_Psi"), 0);
    assert.equal(m.get("L:Lovis_Oxy1_Available"), 0);
    assert.ok(m.get("L:Lovis_Oxy2_Flow_Lpm") > 0);
});

test("AUTO-MIX OFF supplies pure demand oxygen; pause, low supply and depletion are bounded", () => {
    const {machine: m, tick} = oxygenFixture();
    m.set("L:Lovis_Oxy1_Mask", 1);
    m.set("A:PRESSURE ALTITUDE", 0);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Flow_Lpm"), 0);
    m.set("L:Lovis_Oxy1_AutoMix", 0);
    tick(1);
    const flow = m.get("L:Lovis_Oxy1_Flow_Lpm");
    assert.ok(flow > 5);
    const before = m.get("L:Lovis_Oxy1_Usable_L");
    m.set("A:MOTION SIMULATION", 0);
    tick(5);
    assert.equal(m.get("L:Lovis_Oxy1_Usable_L"), before);
    m.set("A:MOTION SIMULATION", 1);
    m.set("L:Lovis_Oxy1_Usable_L", 821.18855232 / 7);
    tick();
    assert.equal(m.get("L:Lovis_Oxy1_Pressure_Psi"), 100);
    assert.equal(m.get("L:Lovis_Oxy1_LowSupply"), 0);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_LowSupply"), 1);
    m.set("L:Lovis_Oxy1_Usable_L", 0.001);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Usable_L"), 0);
    assert.equal(m.get("L:Lovis_Oxy1_Pressure_Psi"), 50);
    assert.equal(m.get("L:Lovis_Oxy1_Available"), 0);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy1_Flow_Lpm"), 0);
    m.set("L:Lovis_Airframe_Civil", 1);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy2_Pressure_Psi"), 0);
    assert.equal(m.get("L:Lovis_Oxy2_Flow_Lpm"), 0);
    assert.ok(m.writes.every(([name]) => !/L:Lovis_(Wear_|Fault_|Fail_|Cmd_|Service_)/.test(name)));
    assert.deepEqual(m.events, []);
});

test("healthy exhaust heat never manufactures an overheat for a lamp demonstration", () => {
    const {machine: m, tick} = cabinHeatFixture();
    m.set("A:GENERAL ENG COMBUSTION:1", 1);
    m.set("A:GENERAL ENG EXHAUST GAS TEMPERATURE:1", 1000);
    tick(600);
    assert.ok(m.get("L:Lovis_Heat1_Duct_C") <= 210);
    assert.equal(m.get("L:Lovis_Heat1_Warning"), 0);
    const classic = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
        "model.common", "dc3_interior.xml"), "utf8");
    assert.equal((classic.match(/Include ModelBehaviorFile="LovisDC3\\CabinHeat.xml"/g) || []).length, 1);
    assert.equal((classic.match(/<UseTemplate Name="Lovis_Cabin_Heating"\/>/g) || []).length, 1);
    assert.match(classic, /<Component ID="Lovis_Cabin_Heating_System">\s*<UseTemplate Name="Lovis_Cabin_Heating"\/>\s*<\/Component>/);
    assert.match(classic, /<Component ID="Lovis_Cold_Hydraulic_System">\s*<UseTemplate Name="Lovis_Cold_Hydraulic_Fluid"\/>\s*<\/Component>/);
    assert.equal((classic.match(/<UseTemplate Name="Lovis_Cold_Hydraulic_Fluid"\/>/g) || []).length, 1);
});

test("cold hydraulic fluid throttles native suction without changing warm pressure or integrity", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const program = parseStrictRpn(templateCode("Lovis_Cold_Hydraulic_Fluid", 1, {}, source));
    for (const [ambient, expected] of [[20, 1], [30, 1], [-20, 0.92], [-60, 0.9]]) {
        const m = new StrictRpnMachine({"A:AMBIENT TEMPERATURE": ambient, "E:SIMULATION TIME": 100,
            "A:MOTION SIMULATION": 1});
        m.execute(program);
        assert.equal(m.get("L:Lovis_Hyd_Fluid_Temp_C"), ambient);
        assert.ok(Math.abs(m.get("L:Lovis_Hyd_Cold_Flow_Factor") - expected) < 1e-10);
        assert.equal(m.writes.at(-1)[0], "A:HYDRAULIC VALVE TARGET POS:'ColdFluidRestriction'_n");
        assert.ok(Math.abs(m.writes.at(-1)[1] - expected) < 1e-10);
        m.set("A:GENERAL ENG COMBUSTION:1", 1);
        m.set("A:GENERAL ENG OIL TEMPERATURE:1", 70);
        const paused = m.get("L:Lovis_Hyd_Fluid_Temp_C");
        m.execute(program);
        assert.equal(m.get("L:Lovis_Hyd_Fluid_Temp_C"), paused);
        m.set("A:MOTION SIMULATION", 0);
        m.set("E:SIMULATION TIME", 105);
        m.execute(program);
        assert.equal(m.get("L:Lovis_Hyd_Fluid_Temp_C"), paused);
        m.set("A:MOTION SIMULATION", 1);
        for (let second = 0; second < 1800; second++) {
            m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 1);
            m.execute(program);
            assert.deepEqual(m.stack, []);
        }
        assert.ok(m.get("L:Lovis_Hyd_Fluid_Temp_C") >= ambient);
        assert.ok(m.get("L:Lovis_Hyd_Cold_Flow_Factor") >= expected);
        assert.ok(m.writes.every(([name]) =>
            name.startsWith("L:1:Lovis_Hyd_Thermal_") || name === "L:Lovis_Hyd_Fluid_Temp_C" ||
            name === "L:Lovis_Hyd_Cold_Flow_Factor" ||
            name === "A:HYDRAULIC VALVE TARGET POS:'ColdFluidRestriction'_n"));
    }
    for (const name of ["lovis-dc3", "lovis-c47", "lovis-c47-cargo", "lovis-c47-troop",
        "lovis-dc3-cargo", "lovis-dc3-21-seat", "lovis-dc3-28-seat", "lovis-dc3-sleeper"]) {
        const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", name, "systems.cfg"), "utf8");
        assert.match(cfg, /Valve\.6=Name:ColdFluidRestriction #Type:ShutOff/);
        assert.match(cfg, /Name:PumpSuction.*#Valves:EnginePumpSuctionValve,ColdFluidRestriction/);
        assert.match(cfg, /Name:HandPumpSuction.*#Valves:ColdFluidRestriction/);
    }
});

test("cold humid manifold lines respond slowly and engine-line bleed clears moisture", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Manifold_Line_Moisture", engine);
        const values = new Map([
            ["E:SIMULATION TIME", 100], ["L:DC3_manifold_gauge_select", 3],
            ["A:AMBIENT TEMPERATURE", 2], ["L:Lovis_Humidity_Est", 60],
            ["A:SIM ON GROUND", 1], [`A:GENERAL ENG RPM:${engine}`, 700],
            [`A:GENERAL ENG COMBUSTION:${engine}`, 1],
            [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20]
        ]);
        const tick = seconds => {
            for (let i = 0; i < seconds; i++) {
                values.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME") + 1);
                assert.deepEqual(runRpn(code, values), []);
            }
        };
        tick(1);
        tick(900);
        assert.equal(values.get(`L:1:Lovis_MP${engine}_Moisture`), 0);
        values.set("L:Lovis_Humidity_Est", 80);
        tick(900);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Moisture`) > 0.99);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30);
        const pausedReading = values.get(`L:1:Lovis_MP${engine}_Sensed`);
        runRpn(code, values);
        assert.equal(values.get(`L:1:Lovis_MP${engine}_Sensed`), pausedReading);
        tick(1);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Sensed`) < 22);
        values.set("L:DC3_manifold_gauge_select", 2);
        tick(5);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Moisture`) > 0.99);
        values.set("L:DC3_manifold_gauge_select", 0);
        tick(14);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Moisture`) > 0);
        tick(1);
        assert.equal(values.get(`L:1:Lovis_MP${engine}_Moisture`), 0);
        assert.equal(values.get(`L:1:Lovis_MP${engine}_Sensed`), 30);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        values.set("L:DC3_manifold_gauge_select", 3);
        tick(900);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Moisture`) > 0.99);
        values.set("A:AMBIENT TEMPERATURE", 15);
        tick(600);
        assert.ok(values.get(`L:1:Lovis_MP${engine}_Moisture`) < 0.001);
        const machine = new StrictRpnMachine(Object.fromEntries(values))
            .execute(parseStrictRpn(code));
        assert.deepEqual(machine.stack, []);
    }
});

test("wet manifold lines freeze their sensed pressure and thaw before a ground idle purge", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Manifold_Line_Moisture", engine);
        const moisture = `L:1:Lovis_MP${engine}_Moisture`;
        const sensed = `L:1:Lovis_MP${engine}_Sensed`;
        const frozen = `L:1:Lovis_MP${engine}_Frozen`;
        const values = new Map([
            ["E:SIMULATION TIME", 100], ["L:DC3_manifold_gauge_select", 3],
            ["A:AMBIENT TEMPERATURE", 1], ["L:Lovis_Humidity_Est", 0],
            ["A:SIM ON GROUND", 1], [`A:GENERAL ENG RPM:${engine}`, 700],
            [`A:GENERAL ENG COMBUSTION:${engine}`, 1],
            [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20]
        ]);
        const tick = seconds => {
            for (let i = 0; i < seconds; i++) {
                values.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME") + 1);
                assert.deepEqual(runRpn(code, values), []);
            }
        };
        tick(1);
        values.set(moisture, 0.799);
        values.set("A:AMBIENT TEMPERATURE", 0);
        tick(1);
        assert.equal(values.get(frozen), 0);
        values.set(moisture, 0.8);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30);
        tick(1);
        assert.equal(values.get(frozen), 1);
        assert.equal(values.get(sensed), 20);
        values.set("L:DC3_manifold_gauge_select", 0);
        tick(15);
        assert.equal(values.get(moisture), 0.8);
        assert.equal(values.get(sensed), 20);
        values.set("A:AMBIENT TEMPERATURE", 1);
        tick(29);
        assert.equal(values.get(frozen), 1);
        values.set("A:AMBIENT TEMPERATURE", 0);
        tick(1);
        values.set("A:AMBIENT TEMPERATURE", 1);
        tick(29);
        assert.equal(values.get(frozen), 1);
        values.set("L:DC3_manifold_gauge_select", 3);
        tick(1);
        assert.equal(values.get(frozen), 0);
        assert.ok(values.get(sensed) > 20);
        values.set("L:DC3_manifold_gauge_select", 0);
        values.set("A:SIM ON GROUND", 0);
        tick(3);
        assert.equal(values.get(moisture), 0.8);
        values.set("A:SIM ON GROUND", 1);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 0);
        tick(3);
        assert.equal(values.get(moisture), 0.8);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 599);
        tick(3);
        assert.equal(values.get(moisture), 0.8);
        values.set(`A:GENERAL ENG RPM:${engine}`, 801);
        tick(3);
        assert.equal(values.get(moisture), 0.8);
        values.set(`A:GENERAL ENG RPM:${engine}`, 600);
        tick(15);
        assert.equal(values.get(moisture), 0);
        assert.equal(values.get(sensed), 30);
        assert.deepEqual(new StrictRpnMachine(Object.fromEntries(values))
            .execute(parseStrictRpn(code)).stack, []);
    }
});

test("warm engine oil thaws wet manifold lines in subfreezing conditions without refreezing", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Manifold_Line_Moisture", engine);
        const moisture = `L:1:Lovis_MP${engine}_Moisture`;
        const sensed = `L:1:Lovis_MP${engine}_Sensed`;
        const frozen = `L:1:Lovis_MP${engine}_Frozen`;
        const values = new Map([
            ["E:SIMULATION TIME", 100], ["L:DC3_manifold_gauge_select", 3],
            ["A:AMBIENT TEMPERATURE", -5], ["L:Lovis_Humidity_Est", 80],
            ["A:SIM ON GROUND", 0], [`A:GENERAL ENG RPM:${engine}`, 2200],
            [`A:GENERAL ENG COMBUSTION:${engine}`, 1],
            [`A:ENG OIL TEMPERATURE:${engine}`, 20],
            [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30]
        ]);
        const tick = seconds => {
            for (let i = 0; i < seconds; i++) {
                values.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME") + 1);
                assert.deepEqual(runRpn(code, values), []);
            }
        };
        tick(1);
        values.set(moisture, 0.8);
        values.set(frozen, 1);
        values.set(sensed, 20);
        tick(29);
        assert.equal(values.get(frozen), 1);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 39);
        tick(30);
        assert.equal(values.get(frozen), 1);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 40);
        tick(29);
        assert.equal(values.get(frozen), 1);
        tick(1);
        assert.equal(values.get(frozen), 0);
        assert.ok(values.get(sensed) > 20);
        tick(120);
        assert.equal(values.get(frozen), 0);
        assert.equal(values.get(moisture), 0.8);
        const indicationBeforeRefreeze = values.get(sensed);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 39);
        tick(1);
        assert.equal(values.get(frozen), 1);
        assert.equal(values.get(sensed), indicationBeforeRefreeze);
    }
});

test("windshield de-icer pump and engine primers have tooltips in both cockpit variants", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        const block = node => cockpit.match(new RegExp(`<NODE_ID>${node}</NODE_ID>[\\s\\S]*?</UseTemplate>`))[0];
        const windshield = block("DEICE_Switch_Windshield");
        assert.match(windshield, /<TOOLTIP_TITLE>'Windshield De-Icer Pump'<\/TOOLTIP_TITLE>/, name);
        assert.match(windshield, /<TT_DESCRIPTION_ID\/>/, name);
        const description = windshield.match(/<TT_DESCRIPTION>([\s\S]*?)<\/TT_DESCRIPTION>/)[1];
        assert.match(description, /^\(A:WINDSHIELD DEICE SWITCH, bool\) if\{ 'ON - [^']+' \} els\{ 'OFF - [^']+' \}$/, name);
        for (const engine of [1, 2]) {
            const primer = block(`SWITCH_Engine_primer${engine}`);
            assert.match(cockpit, new RegExp(
                `<UseTemplate Name="Lovis_Primer_Oil_Dilution_Switch">\\s*<NODE_ID>SWITCH_Engine_primer${engine}</NODE_ID>[\\s\\S]*?<ID>${engine}</ID>\\s*</UseTemplate>`), name);
            assert.match(primer, new RegExp(`<TOOLTIP_TITLE>'Engine ${engine} Primer / Oil Dilution'</TOOLTIP_TITLE>`), name);
            assert.match(primer, /<TT_DESCRIPTION>'Hold left to prime; wheel up for dilution, down to stop'<\/TT_DESCRIPTION>/, name);
            assert.match(primer, /<TOOLTIP_TITLE_IS_DYNAMIC>True<\/TOOLTIP_TITLE_IS_DYNAMIC>/, name);
            assert.match(primer, /<TT_DESCRIPTION_ID\/>/, name);
        }
    }
});

test("left-held primer and timed wheel-latched dilution operate independently", () => {
    const body = templates.match(/<Template Name="Lovis_Primer_Oil_Dilution_Switch">([\s\S]*?)<\/Template>/)[1];
    assert.match(body, /<UseTemplate Name="ASOBO_GT_MouseRect">/);
    assert.match(body, /<MOUSEFLAGS>[^<]*LeftSingle[^<]*LeftRelease[^<]*WheelUp[^<]*WheelDown[^<]*Leave[^<]*Lock[^<]*Unlock/);
    assert.doesNotMatch(body, /<INVERT_ANIM>/);
    for (const engine of [1, 2]) {
        const other = engine === 1 ? 2 : 1;
        const values = new Map([
            [`L:Duckworks_Switch_Primer_${engine}`, 1],
            [`L:Lovis_OilDilutionSwitch_${engine}`, 0],
            [`L:Lovis_PrimerHeld_${other}`, 1],
            [`L:Lovis_OilDilutionSwitch_${other}`, 1]
        ]);
        const code = name => decode(body.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))[1])
            .replace(/#ID#/g, engine);
        const mouse = code("CALLBACKCODE");
        const event = name => { values.set("M:Event", name); return runRpn(mouse, values); };
        const animation = () => {
            runRpn(`${code("ANIM_CODE")} (>L:TestAnimation)`, values);
            return values.get("L:TestAnimation");
        };
        assert.equal(animation(), 50);
        event("RightSingle");
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`) || 0, 0);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
        values.set(`L:Duckworks_Switch_Primer_${engine}`, 0);
        assert.deepEqual(runRpn(code("UPDATE_CODE"), values), [], "uninitialized active-low variable does not prime");
        event("LeftSingle");
        assert.equal(values.get(`L:Duckworks_Switch_Primer_${engine}`), 0);
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`), 1);
        assert.equal(animation(), 0, "primer moves to the down animation endpoint");
        event("WheelUp");
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`), 1);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
        assert.deepEqual(runRpn(code("UPDATE_CODE"), values),
            [{name: `K:TOGGLE_PRIMER${engine}`, value: 1}]);
        event("LeftRelease");
        assert.equal(values.get(`L:Duckworks_Switch_Primer_${engine}`), 1);
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`), 0);
        assert.deepEqual(runRpn(code("UPDATE_CODE"), values), []);
        event("Lock");
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`), 1);
        assert.equal(animation(), 0);
        event("Unlock");
        assert.equal(values.get(`L:Duckworks_Switch_Primer_${engine}`), 1);
        assert.equal(animation(), 50);

        values.set("E:SIMULATION TIME", 100);
        event("WheelUp");
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 1);
        assert.equal(animation(), 100, "dilution moves to the up animation endpoint");
        event("Leave");
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 1);
        values.set("E:SIMULATION TIME", 200);
        event("WheelUp");
        assert.equal(values.get(`L:Lovis_OilDilutionSwitchStart_${engine}`), 100);
        values.set("E:SIMULATION TIME", 219);
        runRpn(code("UPDATE_CODE"), values);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 1);
        values.set("E:SIMULATION TIME", 220);
        runRpn(code("UPDATE_CODE"), values);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);

        event("WheelUp");
        event("WheelDown");
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
        event("WheelUp");
        event("LeftSingle");
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
        event("Leave");
        assert.equal(values.get(`L:Duckworks_Switch_Primer_${engine}`), 1);
        assert.equal(values.get(`L:Lovis_PrimerHeld_${engine}`), 0);
        event("WheelUp");
        values.set("E:SIMULATION TIME", 219);
        runRpn(code("UPDATE_CODE"), values);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
        assert.equal(values.get(`L:Lovis_PrimerHeld_${other}`), 1);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${other}`), 1);
    }
});

test("dilution draws only available fuel from the selected tank", () => {
    const body = templates.match(/<Template Name="Lovis_Primer_Oil_Dilution_Switch">([\s\S]*?)<\/Template>/)[1];
    assert.doesNotMatch(body.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1], /<!--/);
    const code = engine => decode(body.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]).replace(/#ID#/g, engine);
    const tanks = ["CENTER", "LEFT MAIN", "RIGHT MAIN", "CENTER2"];
    function setup(engine, selector, quantity = 100) {
        const values = new Map([
            ["E:SIMULATION TIME", 100], ["L:Lovis_Persistence_Ready", 2],
            [`L:Lovis_OilDilutionDeliveryReady_${engine}`, 1],
            [`L:Lovis_OilDilutionSwitch_${engine}`, 1],
            [`L:Lovis_OilDilutionSwitchStart_${engine}`, 100],
            [`L:Lovis_OilDilutionDeliveryClock_${engine}`, 100],
            [`L:Duckworks_Switch_Primer_${engine}`, 1],
            ["A:MOTION SIMULATION", 1], ["A:SIM ON GROUND", 1],
            ["A:ENG FUEL FLOW GPH:1", 6], ["A:ENG FUEL FLOW GPH:2", 6],
            [`A:GENERAL ENG COMBUSTION:${engine}`, 1], [`A:GENERAL ENG RPM:${engine}`, 800],
            [`A:GENERAL ENG FUEL PRESSURE:${engine}`, 14],
            ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28],
            [`A:ENG OIL TEMPERATURE:${engine}`, 30],
            [`A:FUEL TANK SELECTOR:${engine}`, selector],
            ...tanks.map(name => [`A:FUEL TANK ${name} QUANTITY`, quantity])
        ]);
        return values;
    }
    const strictCode = parseStrictRpn(code(1).replace(/<!--[\s\S]*?-->/g, ""));
    for (const rejectWrite of [false, true]) {
        const strict = new StrictRpnMachine(Object.fromEntries(setup(1, 19)),
            (machine, name) => {
                if (rejectWrite && name === "A:FUEL TANK LEFT MAIN QUANTITY") machine.set(name, 100);
            });
        for (const time of [101, 101.5]) {
            strict.set("E:SIMULATION TIME", time);
            strict.execute(strictCode);
            assert.deepEqual(strict.stack, []);
        }
        assert.equal(strict.get("L:Lovis_OilDilutionSwitch_1"), rejectWrite ? 0 : 1);
    }
    for (const engine of [1, 2]) for (const [selector, tank] of [
        [4, 0], [6, 0], [2, 1], [19, 1], [3, 2], [20, 2], [5, 3], [7, 3]
    ]) {
        const values = setup(engine, selector);
        for (let i = 1; i <= 244; i++) {
            values.set("E:SIMULATION TIME", 100 + i / 2);
            runRpn(code(engine), values);
        }
        for (const [index, name] of tanks.entries())
            assert.ok(Math.abs(values.get(`A:FUEL TANK ${name} QUANTITY`) - (index === tank ? 98.25 : 100)) < 1e-8);
        assert.ok(Math.abs(values.get(`L:Lovis_OilDilutionDelivered_${engine}`) - 1.75) < 1e-8);
        assert.equal(values.get(`L:Lovis_OilDilutionSwitch_${engine}`), 0);
    }
    for (const selector of [0, 1]) {
        const values = setup(1, selector);
        values.set("E:SIMULATION TIME", 101);
        runRpn(code(1), values);
        assert.equal(values.get("L:Lovis_OilDilutionDelivered_1") || 0, 0);
    }
    const empty = setup(1, 19, 0.01);
    empty.set("E:SIMULATION TIME", 102);
    runRpn(code(1), empty);
    empty.set("E:SIMULATION TIME", 102.5);
    runRpn(code(1), empty);
    assert.equal(empty.get("A:FUEL TANK LEFT MAIN QUANTITY"), 0);
    assert.ok(Math.abs(empty.get("L:Lovis_OilDilutionDelivered_1") - 0.01) < 1e-10);
    const shared = setup(1, 19);
    for (const [name, value] of setup(2, 19)) shared.set(name, value);
    shared.set("E:SIMULATION TIME", 102);
    runRpn(code(1), shared);
    runRpn(code(2), shared);
    for (const engine of [1, 2]) {
        shared.set(`L:Lovis_OilDilutionSwitch_${engine}`, 0);
        shared.set(`L:Lovis_OilDilutionFinishing_${engine}`, 1);
    }
    for (let i = 1; i <= 5; i++) {
        shared.set("E:SIMULATION TIME", 102 + i / 2);
        runRpn(code(1), shared);
        runRpn(code(2), shared);
    }
    assert.ok(Math.abs(shared.get("A:FUEL TANK LEFT MAIN QUANTITY") - (100 - 3.5 / 4 / 60 * 4)) < 1e-10);
    assert.equal(shared.get("L:Lovis_OilDilutionDelivered_1"), shared.get("L:Lovis_OilDilutionDelivered_2"));
    const sharedCycle = setup(1, 19);
    for (const [name, value] of setup(2, 19)) sharedCycle.set(name, value);
    for (let i = 1; i <= 248; i++) {
        sharedCycle.set("E:SIMULATION TIME", 100 + i / 2);
        runRpn(code(1), sharedCycle);
        runRpn(code(2), sharedCycle);
    }
    for (const engine of [1, 2])
        assert.ok(Math.abs(sharedCycle.get(`L:Lovis_OilDilutionDelivered_${engine}`) - 1.75) < 1e-8);
    assert.ok(Math.abs(sharedCycle.get("A:FUEL TANK LEFT MAIN QUANTITY") - 96.5) < 1e-8);
    for (const [name, value] of [
        ["A:GENERAL ENG FUEL PRESSURE:1", 3], ["A:ENG OIL TEMPERATURE:1", 50],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 22], ["A:SIM ON GROUND", 0],
        ["L:Lovis_OilDilutionDeliveryReady_1", 0]
    ]) {
        const blocked = setup(1, 19);
        blocked.set(name, value);
        blocked.set("E:SIMULATION TIME", 101);
        runRpn(code(1), blocked);
        assert.equal(blocked.get("A:FUEL TANK LEFT MAIN QUANTITY"), 100, name);
    }
    const paused = setup(1, 19);
    paused.set("A:MOTION SIMULATION", 0);
    paused.set("E:SIMULATION TIME", 101);
    runRpn(code(1), paused);
    assert.equal(paused.get("A:FUEL TANK LEFT MAIN QUANTITY"), 100);
    const delayed = setup(1, 19);
    let pendingWrite;
    delayed.set = function(name, value) {
        if (name === "A:FUEL TANK LEFT MAIN QUANTITY") pendingWrite = value;
        else Map.prototype.set.call(this, name, value);
        return this;
    };
    delayed.set("E:SIMULATION TIME", 101);
    runRpn(code(1), delayed);
    assert.equal(delayed.get("L:Lovis_OilDilutionSwitch_1"), 1);
    assert.equal(delayed.get("L:Lovis_OilDilutionDelivered_1") || 0, 0);
    Map.prototype.set.call(delayed, "A:FUEL TANK LEFT MAIN QUANTITY", pendingWrite - 0.0008);
    delayed.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), delayed);
    assert.ok(Math.abs(delayed.get("L:Lovis_OilDilutionDelivered_1") - 3.5 / 4 / 60) < 1e-10);

    const quantized = setup(1, 19, Math.fround(300.17));
    quantized.set = function(name, value) {
        Map.prototype.set.call(this, name,
            name === "A:FUEL TANK LEFT MAIN QUANTITY" ? Math.fround(value) : value);
        return this;
    };
    quantized.set("E:SIMULATION TIME", 100.5);
    runRpn(code(1), quantized);
    quantized.set("E:SIMULATION TIME", 101);
    runRpn(code(1), quantized);
    assert.equal(quantized.get("L:Lovis_OilDilutionSwitch_1"), 1);
    assert.ok(quantized.get("L:Lovis_OilDilutionDelivered_1") > 0);

    const pendingPause = setup(1, 19);
    pendingPause.set("E:SIMULATION TIME", 101);
    runRpn(code(1), pendingPause);
    pendingPause.set("A:MOTION SIMULATION", 0);
    runRpn(code(1), pendingPause);
    assert.equal(pendingPause.get("L:Lovis_OilDilutionPending_1"), 1);
    assert.equal(pendingPause.get("L:Lovis_OilDilutionDelivered_1") || 0, 0);
    pendingPause.set("A:MOTION SIMULATION", 1);
    pendingPause.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), pendingPause);
    assert.ok(pendingPause.get("L:Lovis_OilDilutionDelivered_1") > 0);

    const canceled = setup(1, 19);
    canceled.set("E:SIMULATION TIME", 101);
    runRpn(code(1), canceled);
    canceled.set("M:Event", "WheelDown");
    const mouse = decode(body.match(/<CALLBACKCODE>([\s\S]*?)<\/CALLBACKCODE>/)[1]).replace(/#ID#/g, 1);
    runRpn(mouse, canceled);
    canceled.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), canceled);
    assert.ok(canceled.get("L:Lovis_OilDilutionDelivered_1") > 0);
    assert.equal(canceled.get("L:Lovis_OilDilutionSwitch_1"), 0);
    assert.equal(canceled.get("L:Lovis_OilDilutionPending_1"), 0);
    assert.equal(canceled.get("L:Lovis_OilDilutionQueued_1"), 0);

    const warmed = setup(1, 19);
    warmed.set("E:SIMULATION TIME", 101);
    runRpn(code(1), warmed);
    warmed.set("A:ENG OIL TEMPERATURE:1", 50);
    warmed.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), warmed);
    assert.ok(warmed.get("L:Lovis_OilDilutionDelivered_1") > 0);
    assert.equal(warmed.get("L:Lovis_OilDilutionQueued_1"), 0);
    const afterWarmup = warmed.get("A:FUEL TANK LEFT MAIN QUANTITY");
    warmed.set("E:SIMULATION TIME", 102);
    runRpn(code(1), warmed);
    assert.equal(warmed.get("A:FUEL TANK LEFT MAIN QUANTITY"), afterWarmup);

    const rejected = setup(1, 19);
    rejected.set = function(name, value) {
        if (name !== "A:FUEL TANK LEFT MAIN QUANTITY") Map.prototype.set.call(this, name, value);
        return this;
    };
    rejected.set("E:SIMULATION TIME", 101);
    runRpn(code(1), rejected);
    rejected.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), rejected);
    assert.equal(rejected.get("L:Lovis_OilDilutionSwitch_1"), 0);
    assert.ok(rejected.get("L:Lovis_OilDilutionUnconfirmed_1") > 0);
    assert.equal(rejected.get("L:Lovis_OilDilutionDelivered_1") || 0, 0);

    const consumed = setup(1, 19);
    consumed.set("A:ENG FUEL FLOW GPH:1", 100);
    consumed.set = function(name, value) {
        if (name !== "A:FUEL TANK LEFT MAIN QUANTITY") Map.prototype.set.call(this, name, value);
        return this;
    };
    consumed.set("E:SIMULATION TIME", 101);
    runRpn(code(1), consumed);
    Map.prototype.set.call(consumed, "A:FUEL TANK LEFT MAIN QUANTITY", 99.98);
    consumed.set("E:SIMULATION TIME", 101.5);
    runRpn(code(1), consumed);
    assert.equal(consumed.get("L:Lovis_OilDilutionSwitch_1"), 0);
    assert.equal(consumed.get("L:Lovis_OilDilutionDelivered_1") || 0, 0);
});

test("manifold selectors route each sensed engine line in both cockpit variants", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const engine of [1, 2]) {
            assert.equal((cockpit.match(new RegExp(`<ANIM_NAME>GAUGE_ndl_eng${engine}_MP</ANIM_NAME>`, "g")) || []).length, 1);
            assert.match(cockpit, new RegExp(`<UseTemplate Name="Lovis_Manifold_Line_Moisture"><ID>${engine}</ID></UseTemplate>`));
            const animation = cockpit.match(new RegExp(`<ANIM_NAME>GAUGE_ndl_eng${engine}_MP</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`));
            const code = parseStrictRpn(decode(animation[1]));
            for (const [selector, expected] of [[3, engine === 1 ? 18 : 28], [1, engine === 1 ? 28 : 18], [0, 29], [2, 29]]) {
                const machine = new StrictRpnMachine({
                    "L:DC3_manifold_gauge_select": selector,
                    "L:1:Lovis_MP1_Sensed": 18, "L:1:Lovis_MP2_Sensed": 28,
                    "A:AMBIENT PRESSURE": 29
                }).execute(code);
                assert.deepEqual(machine.stack, [expected], `${name}, engine ${engine}, selector ${selector}`);
            }
        }
    }
});

test("cold SHIP voltage-drop candidate follows the temperature table without affecting CART", () => {
    const code = templateCode("Lovis_Cold_Ship_Battery", 1);
    const parsed = parseStrictRpn(code);
    const values = new Map([
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL MASTER BATTERY:Battery_Cart", 0],
        ["A:EXTERNAL POWER ON:External_Power", 0],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 250]
    ]);
    for (const [temperature, expected] of [[25, 0], [0, 1.85], [-18, 4.422], [-29, 7.716], [-50, 7.716]]) {
        values.set("A:AMBIENT TEMPERATURE", temperature);
        assert.deepEqual(runRpn(code, values), []);
        assert.ok(Math.abs(values.get("L:Lovis_Cold_Ship_Battery_Drop") - expected) < 1e-8, `${temperature} C`);
    }
    for (const otherSource of ["A:ELECTRICAL MASTER BATTERY:Battery_Cart", "A:EXTERNAL POWER ON:External_Power"]) {
        values.set(otherSource, 1);
        runRpn(code, values);
        assert.equal(values.get("L:Lovis_Cold_Ship_Battery_Drop"), 0, otherSource);
        values.set(otherSource, 0);
    }
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Cold_Ship_Battery_Drop"), 0);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_Cold_Ship_Battery_Drop"), 0);
    assert.deepEqual(new StrictRpnMachine(Object.fromEntries(values)).execute(parsed).stack, []);
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
    assert.match(cfg, /^diode\.3=Name:Ship_Cold_Sag#ForwardVoltage:\[data\.globalvar\(Lovis_Cold_Ship_Battery_Drop, volts\)\]#ReverseVoltage:0$/m);
    assert.match(cfg, /^line\.1=Name:Main_Battery_Line#Components:Ship_Cold_Sag#Connection:Main_Battery,MAIN_DC_BUS$/m);
    assert.match(cfg, /^line\.2=Name:Battery_Cart_Line#Connection:Battery_Cart,MAIN_DC_BUS$/m);
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Cold_Ship_Battery"\/>/g) || []).length, 1);
    }
});

test("CART availability blocks new selection without disconnecting an active CART", () => {
    const code = templateCode("Lovis_Switch_BatCart", 1);
    const values = new Map([
        ["A:SIM ON GROUND", 1], ["A:GPS GROUND SPEED", 0],
        ["L:DUCKWORKS_SWITCH_BAT_Position", 1], ["L:DUCKWORKS_SWITCH_BATCART_Position", 0],
        ["L:Lovis_Cart_Unavailable", 1]
    ]);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:DUCKWORKS_SWITCH_BATCART_Position"), 1);
    values.set("L:Lovis_Cart_Unavailable", 0);
    assert.deepEqual(runRpn(code, values), [], "availability alone cannot connect a rejected selection");
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:BATTERY2_SET", value: 1 }]);
    values.set("A:ELECTRICAL MASTER BATTERY:Battery_Cart", 1);
    values.set("L:Lovis_Cart_Unavailable", 1);
    assert.deepEqual(runRpn(code, values), [], "a connected CART remains connected");
    assert.equal(values.get("L:DUCKWORKS_SWITCH_BATCART_Position"), 0);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 1);
    assert.deepEqual(runRpn(code, values), [{ name: "K:BATTERY2_SET", value: 0 }]);
});

test("battery cart is ground-only, disconnects in flight and requires reselection after landing", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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

test("latched LoVis starter switches have no unconditional timer release", () => {
    const switchTemplate = templates.match(/<Template Name="Lovis_Starter_Switch">([\s\S]*?)<\/Template>/)[1];
    assert.match(switchTemplate, /ASOBO_GT_Switch_3States/);
    assert.doesNotMatch(switchTemplate, /TIMER|CODE_RELEASE|MOMENTARY/i);
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_Switch">/g) || []).length, 2);
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_Sequence">/g) || []).length, 2);
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_Auto_Release">/g) || []).length, 2);
        assert.doesNotMatch(cockpit, /UseTemplate Name="Duckworks_Starter_(?:Start|Switch)/);
    }
});

test("starter initialization neutralizes stale selections before any cranking", () => {
    const sequence = parseStrictRpn(templateCode("Lovis_Starter_Sequence", 1, { SELECTION: "0", INDEX: "0" }));
    const bridge = parseStrictRpn(templateCode("Lovis_Starter_V2_Bridge", 1));
    const load = parseStrictRpn(templateCode("Lovis_Starter_Load_V2", 1));
    const m = new StrictRpnMachine({
        "L:SWITCH_Starter": 0, "L:mesh_Starter": 0, "L:prop0anim": 99,
        "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
    });
    m.execute(bridge);
    m.execute(sequence);
    assert.deepEqual(m.events, []);
    assert.equal(m.get("L:prop0anim"), 0);
    m.execute(load);
    assert.equal(m.get("L:SWITCH_Starter"), 1);
    assert.equal(m.get("L:mesh_Starter"), 1);
    assert.equal(m.get("L:1:Lovis_Starter_Load_Armed"), 1);
    m.execute(sequence);
    m.execute(bridge);
    assert.deepEqual(m.events, []);
});

test("starter auto-release requires two continuous seconds of combustion and Auto Rich", () => {
    for (const [engine, selection] of [[1, 0], [2, 2]]) {
        const codes = [1, 2].map(id => parseStrictRpn(templateCode("Lovis_Starter_Auto_Release", id,
            { SELECTION: String((id - 1) * 2) })));
        const sequence = parseStrictRpn(templateCode("Lovis_Starter_Sequence", engine,
            { SELECTION: String(selection), INDEX: String(engine - 1) }));
        const m = new StrictRpnMachine({
            "L:SWITCH_Starter": selection, "L:mesh_Starter": selection,
            "L:1:Lovis_Starter_Load_Armed": 1,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
            [`A:GENERAL ENG FUEL VALVE:${engine}`]: 1,
            [`L:DUCKWORKS_MIXTURE${engine}_SET`]: 1,
        });
        const tick = time => {
            m.set("E:SIMULATION TIME", time);
            m.execute(sequence);
            for (const code of codes) m.execute(code);
            assert.deepEqual(m.stack, []);
        };
        for (let i = 0; i <= 600; i++) tick(100 + i / 10);
        assert.equal(m.get("L:SWITCH_Starter"), selection);
        assert.equal(m.get("L:mesh_Starter"), selection);
        assert.equal(m.get(`L:prop${engine - 1}anim`), 100);
        m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0);
        for (let i = 1; i <= 50; i++) tick(160 + i / 10);
        assert.equal(m.get("L:SWITCH_Starter"), selection);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.75);
        for (let i = 1; i <= 10; i++) tick(165 + i / 10);
        assert.equal(m.get("L:SWITCH_Starter"), selection);
        m.set("L:mesh_Starter", 1);
        tick(166.1);
        assert.equal(m.get(`L:Lovis_Starter_Release_${engine}_Seconds`), 0);
        m.set("L:mesh_Starter", selection);
        tick(166.2);
        tick(166.2);
        const beforeJump = m.get(`L:Lovis_Starter_Release_${engine}_Seconds`);
        tick(200);
        assert.ok(m.get(`L:Lovis_Starter_Release_${engine}_Seconds`) - beforeJump <= 0.2000001);
        tick(190);
        for (let i = 1; i <= 25 && m.get("L:SWITCH_Starter") === selection; i++) tick(190 + i / 10);
        assert.equal(m.get("L:SWITCH_Starter"), 1);
        assert.equal(m.get("L:mesh_Starter"), 1);
        assert.equal(m.get(`L:Lovis_Starter_Release_${3 - engine}_Seconds`), 0);
    }
});

test("energize-only builds starter readiness before the pilot selects mesh", () => {
    for (const [engine, selection] of [[1, 0], [2, 2]]) {
        const sequence = parseStrictRpn(templateCode("Lovis_Starter_Sequence", engine,
            { SELECTION: String(selection), INDEX: String(engine - 1) }));
        const bridge = parseStrictRpn(templateCode("Lovis_Starter_V2_Bridge", 1));
        const visual = `L:prop${engine - 1}anim`;
        const m = new StrictRpnMachine({
            "L:SWITCH_Starter": selection, "L:mesh_Starter": 1,
            "L:1:Lovis_Starter_Load_Armed": 1,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
            [`A:GENERAL ENG FUEL VALVE:${engine}`]: 1,
        });
        for (let i = 0; i < 150; i++) { m.execute(sequence); m.execute(bridge); }
        assert.ok(m.get(visual) > 59 && m.get(visual) < 61);
        assert.deepEqual(m.events, []);
        for (let i = 0; i < 30; i++) { m.execute(sequence); m.execute(bridge); }
        assert.ok(m.get(visual) > 70);
        assert.deepEqual(m.events, []);
        m.set("L:mesh_Starter", selection);
        m.execute(sequence);
        m.execute(bridge);
        assert.deepEqual(m.events, [[`K:TOGGLE_STARTER${engine}`, 1]]);
        m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
        m.execute(sequence);
        assert.equal(m.get(visual), 0);
    }
});

test("starter wear slows readiness and blocks only new owned starts when effects are enabled", () => {
    const bridge = parseStrictRpn(templateCode("Lovis_Starter_V2_Bridge", 1));
    for (const [engine, selection] of [[1, 0], [2, 2]]) {
        const sequence = parseStrictRpn(templateCode("Lovis_Starter_Sequence", engine,
            { SELECTION: String(selection), INDEX: String(engine - 1) }));
        const initial = {
            "L:SWITCH_Starter": selection, "L:mesh_Starter": 1,
            "L:1:Lovis_Starter_Load_Armed": 1, "L:Lovis_Persistence_Ready": 2,
            "L:Lovis_FaultEffects_Engines_Enabled": 1,
            "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
            [`A:GENERAL ENG FUEL VALVE:${engine}`]: 1,
            [`L:Lovis_Wear_Starter${engine}_Health`]: 42.5
        };
        const m = new StrictRpnMachine(initial);
        for (let i = 0; i < 100; i++) m.execute(sequence);
        assert.ok(Math.abs(m.get(`L:prop${engine - 1}anim`) - 28) < 1e-8);
        m.set("L:Lovis_FailureEffects_Disabled", 1);
        m.set(`L:prop${engine - 1}anim`, 0);
        for (let i = 0; i < 100; i++) m.execute(sequence);
        assert.ok(Math.abs(m.get(`L:prop${engine - 1}anim`) - 40) < 1e-8);
        for (const gate of ["enabled", "track-only", "engine-effects-off", "frozen", "owner-not-ready"]) {
            const attempt = new StrictRpnMachine({...initial, "L:mesh_Starter": selection,
                [`L:prop${engine - 1}anim`]: 71, [`L:Lovis_Fail_Starter${engine}`]: 1,
                "L:Lovis_FailureEffects_Disabled": gate === "track-only" ? 1 : 0,
                "L:Lovis_FaultEffects_Engines_Enabled": gate === "engine-effects-off" ? 0 : 1,
                "L:Lovis_FailureEffects_Freeze": gate === "frozen" ? 1 : 0,
                "L:Lovis_Persistence_Ready": gate === "owner-not-ready" ? 0 : 2});
            attempt.execute(bridge);
            assert.deepEqual(attempt.events, gate === "enabled" ? [] : [[`K:TOGGLE_STARTER${engine}`, 1]], gate);
        }
        const active = new StrictRpnMachine({...initial, "L:mesh_Starter": selection,
            [`L:prop${engine - 1}anim`]: 71, [`L:Lovis_Fail_Starter${engine}`]: 1,
            [`L:Lovis_Starter_Owns_Native_${engine}`]: 1,
            [`A:GENERAL ENG STARTER:${engine}`]: 1});
        active.execute(bridge);
        assert.deepEqual(active.events, [], "A newly failed starter does not toggle an active starter");
        active.set(`L:Lovis_Starter_Owns_Native_${engine}`, 0);
        active.set("L:mesh_Starter", 1);
        active.execute(bridge);
        assert.deepEqual(active.events, [], "An unowned native starter is never stopped");
    }
});

test("manual release, loss of power, and catch stop only an owned native starter", () => {
    const code = parseStrictRpn(templateCode("Lovis_Starter_V2_Bridge", 1));
    for (const [engine, position] of [[1, 0], [2, 2]]) {
        for (const reason of ["switch", "power", "catch"]) {
            const m = new StrictRpnMachine({
                "L:SWITCH_Starter": position, "L:mesh_Starter": position,
                "L:1:Lovis_Starter_Load_Armed": 1,
                [`L:prop${engine - 1}anim`]: 71, "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 28,
            });
            m.execute(code);
            assert.deepEqual(m.events, [[`K:TOGGLE_STARTER${engine}`, 1]]);
            assert.equal(m.get(`L:Lovis_Starter_Owns_Native_${engine}`), 1);
            m.set(`A:GENERAL ENG STARTER:${engine}`, 1);
            m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 21);
            m.execute(code);
            assert.equal(m.events.length, 1, "starter remains engaged during normal loaded-bus sag");
            if (reason === "switch") m.set("L:mesh_Starter", 1);
            if (reason === "power") m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
            if (reason === "catch") m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            m.execute(code);
            assert.deepEqual(m.events, [[`K:TOGGLE_STARTER${engine}`, 1], [`K:TOGGLE_STARTER${engine}`, 1]]);
            assert.equal(m.get(`L:Lovis_Starter_Owns_Native_${engine}`), 0);
            m.execute(code);
            assert.equal(m.events.length, 2);
        }
        const external = new StrictRpnMachine({
            "L:SWITCH_Starter": 1, "L:mesh_Starter": 1, [`A:GENERAL ENG STARTER:${engine}`]: 1,
        });
        external.execute(code);
        assert.deepEqual(external.events, []);
    }
});

test("v2 starter bridge uses the indexed bus and correct selector for each engine", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        assert.equal((cockpit.match(/<UseTemplate Name="Lovis_Starter_V2_Bridge"\/>/g) || []).length, 1);
    }

    const code = templateCode("Lovis_Starter_V2_Bridge", 1);
    const strictCode = parseStrictRpn(code);
    for (const [engine, position] of [[1, 0], [2, 2]]) {
        assert.match(code, /A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n/);
        assert.doesNotMatch(code, /ELECTRICAL MAIN BUS VOLTAGE/);

        const values = new Map([
            ["L:SWITCH_Starter", position], ["L:mesh_Starter", position],
            ["L:1:Lovis_Starter_Load_Armed", 1],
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
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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
        assert.equal(startup.get("L:SWITCH_Starter"), 1, "initialize energize neutral");
        assert.equal(startup.get("L:mesh_Starter"), 1, "initialize mesh neutral");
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
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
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

function primerFixture(engine, draw = 0) {
    const code = parseStrictRpn(templateCode("Lovis_Ruff_Start_V2", engine)
        .replace("@RandomNumber500", "0").replace(/\brand\b/g, String(draw)));
    const m = new StrictRpnMachine({
        "A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS": 29.62,
        "A:TOTAL AIR TEMPERATURE": 18, "A:SIGMA SQRT": 1,
        "L:1:Lovis_Starter_Load_Armed": 1,
        "L:SWITCH_Starter": (engine - 1) * 2, "L:mesh_Starter": (engine - 1) * 2,
        [`A:RECIP ENG LEFT MAGNETO:${engine}`]: 1,
        [`A:GENERAL ENG OIL TEMPERATURE:${engine}`]: 20,
        [`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`]: 1.5,
        [`L:DUCKWORKS_RUFF_ENGINE${engine}_START`]: 1,
        [`L:Lovis_StartVisual_${engine}_Proxy`]: 1,
        [`L:Lovis_StartVisual_${engine}_RPM`]: 32.5,
        [`L:Lovis_Primer${engine}_Clock`]: 100,
        "E:SIMULATION TIME": 100
    });
    const tick = (dt = 0.1) => {
        m.events = [];
        m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + dt);
        m.execute(code);
        assert.deepEqual(m.stack, []);
        assert.equal(m.events.length, 1, "one native mixture writer per engine update");
        assert.equal(m.events[0][0], `K:MIXTURE${engine}_SET`);
        return m.events[0][1];
    };
    return {m, tick};
}

test("V2 primer starts hold native fuel for a random one, two or three visible revolutions", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        assert.doesNotMatch(cockpit, /<UseTemplate Name="Duckworks_Ruff_Start">/);
        assert.doesNotMatch(cockpit, /<UseTemplate Name="Duckworks_FUEL_Mixture_Template">/);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Fuel_Mixture">\s*<ID>([12])<\/ID>/g)]
            .map(match => Number(match[1])), [1, 2]);
        assert.deepEqual([...cockpit.matchAll(/<UseTemplate Name="Lovis_Ruff_Start_V2">\s*<ID>([12])<\/ID>/g)]
            .map(match => Number(match[1])), [1, 2]);
    }
    for (const engine of [1, 2]) for (const [draw, target] of [[0, 1], [0.4, 2], [1, 3]]) {
        for (const dt of [0.1, 1 / 30, 1 / 60]) {
            const {m, tick} = primerFixture(engine, draw);
            assert.equal(tick(dt), 0);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Target`), target);
            let elapsed = 0, fuel = 0;
            while (fuel === 0 && elapsed < 8) {
                fuel = tick(dt);
                elapsed += dt;
                if (fuel === 0) assert.ok(m.get(`L:Lovis_Primer${engine}_Turns`) < target);
            }
            assert.ok(fuel > 0, "primer supplies native fuel at cutoff");
            assert.ok(elapsed >= target * 60 / 32.5 - 1e-9);
            assert.ok(elapsed <= target * 60 / 32.5 + dt + 1e-9);
            assert.equal(m.get(`L:DUCKWORKS_MIXTURE${engine}_SET`), 0);
            assert.equal(m.get(`A:GENERAL ENG COMBUSTION:${engine}`), 0, "never fabricate combustion");
            assert.equal(m.get(`L:Lovis_Primer${3 - engine}_Active`), 0);
        }
    }
});

test("V2 priming retains the strict 22 V gate, primer-off behavior and cold temperature rates", () => {
    for (const engine of [1, 2]) {
        for (const [volts, primer, temp, expected] of [
            [0, 1, 18, 0], [22, 1, 18, 0], [22.01, 1, 18, 0.025],
            [29.62, 0, 18, 0], [29.62, 1, 10, 0.0125],
            [29.62, 0.75, 18, 0.025], [29.62, 0.01, 18, 0.025],
            [29.62, 1, 0, 0.0075], [29.62, 1, -20, 0.005]
        ]) {
            const {m, tick} = primerFixture(engine);
            m.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", volts);
            m.set(`A:RECIP ENG PRIMER:${engine}`, primer);
            m.set("A:TOTAL AIR TEMPERATURE", temp);
            m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0);
            assert.equal(tick(), 0);
            assert.ok(Math.abs(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`) - Math.max(0, expected - 0.001)) < 1e-9);
        }
    }
});

test("primer firing is finite, survives starter release, and hands immediately to selected mixture", () => {
    for (const engine of [1, 2]) for (const handoff of [false, true]) {
        const {m, tick} = primerFixture(engine);
        let fuel = 0;
        for (let i = 0; i < 25 && fuel === 0; i++) fuel = tick();
        assert.ok(fuel > 0);
        m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        tick();
        m.set("L:SWITCH_Starter", 1);
        m.set("L:mesh_Starter", 1);
        assert.ok(tick() > 0, "primer continues after native starter releases");
        if (handoff) {
            m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.85);
            assert.ok(Math.abs(tick() - (84.11033 - 63.17016 + 45.16123 - 0.03497) * 163.83) < 1e-8);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Active`), 0);
            m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0);
            assert.ok(tick() > 0, "normal mixture needs no primer");
            m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0);
            assert.equal(tick(), 0, "cutoff never reopens residual primer fuel");
        } else {
            let elapsed = 0;
            while (fuel > 0 && elapsed < 15) { fuel = tick(); elapsed += 0.1; }
            assert.equal(fuel, 0);
            assert.equal(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`), 0);
            assert.equal(tick(), 0, "no hot-engine half-count refill");
        }
    }
});

test("primer fuel bridges the mixture lever's below-schedule travel without a zero-fuel handoff", () => {
    for (const engine of [1, 2]) for (const oil of [20, 80]) {
        const {m, tick} = primerFixture(engine);
        m.set(`A:GENERAL ENG OIL TEMPERATURE:${engine}`, oil);
        m.set(`L:DUCKWORKS_RUFF_ENGINE${engine}_START`, +(oil < 45));
        let fuel = 0;
        for (let i = 0; i < 25 && fuel === 0; i++) fuel = tick();
        assert.ok(fuel > 0);
        m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        tick();
        m.set("L:SWITCH_Starter", 1);
        m.set("L:mesh_Starter", 1);
        for (const selector of [0.005, 0.03, 0.08, 0.095]) {
            m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, selector);
            assert.ok(tick() > 0, `fuel must not disappear at selector ${selector}`);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Active`), 1);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Handed`), 0);
        }
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.10);
        assert.ok(tick() > 0);
        assert.equal(m.get(`L:Lovis_Primer${engine}_Handed`), 1);
        assert.equal(m.get(`L:Lovis_Primer${engine}_Active`), 0);
        m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.85);
        assert.ok(tick() > 0);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0);
        assert.equal(tick(), 0);
    }
});

test("primer delay resets on lost prerequisites and cannot be bypassed by advancing mixture", () => {
    for (const engine of [1, 2]) {
        for (const [field, value] of [
            [`A:RECIP ENG LEFT MAGNETO:${engine}`, 0],
            ["L:mesh_Starter", 1], ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 22],
            [`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0]
        ]) {
            const {m, tick} = primerFixture(engine, 0.4);
            tick(); tick();
            m.set(field, value);
            assert.equal(tick(), 0);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Active`), 0);
            assert.equal(m.get(`L:Lovis_Primer${engine}_Turns`), 0);
        }
        const {m, tick} = primerFixture(engine, 1);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.85);
        assert.equal(tick(), 0);
        for (let i = 0; i < 40; i++) assert.equal(tick(), 0);
        assert.equal(tick(10), 0, "clock discontinuity cannot finish the delay");
        m.set(`A:RECIP ENG PRIMER:${engine}`, 1);
        for (let i = 0; i < 150; i++) tick();
        assert.ok(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`) <= 3);
    }
});

test("normal mixture retains Duckworks schedules and hot primer fuel cannot refill itself", () => {
    for (const engine of [1, 2]) {
        const {m, tick} = primerFixture(engine);
        m.set("L:SWITCH_Starter", 1);
        m.set("L:mesh_Starter", 1);
        m.set(`L:DUCKWORKS_RUFF_ENGINE${engine}_START`, 0);
        m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`, 0);
        for (const [selector, expected] of [
            [0, 0], [0.5, (46.13442 - 50.55361 + 39.55905 - 0.5) * 163.83],
            [0.85, (84.11033 - 63.17016 + 45.16123 - 0.03497) * 163.83],
            [1, 99 * 163.83]
        ]) {
            m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, selector);
            assert.ok(Math.abs(tick() - expected) < 1e-8);
        }
        m.set(`A:GENERAL ENG OIL TEMPERATURE:${engine}`, 80);
        m.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0);
        for (let i = 0; i < 10; i++) {
            assert.equal(tick(), 0);
            assert.equal(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`), 0);
        }
    }
});

test("fractional live primer readings sustain bounded fuel through native boolean coercion", () => {
    for (const engine of [1, 2]) {
        const code = parseStrictRpn(templateCode("Lovis_Ruff_Start_V2", engine)
            .replace("@RandomNumber500", "0").replace(/\brand\b/g, "0")
            .replace(/\band\b/g, "int sp8 int l8 and"));
        const {m} = primerFixture(engine);
        for (let i = 0; i < 200; i++) {
            m.set(`A:RECIP ENG PRIMER:${engine}`, [0.56, 0.74, 0.97, 1][i % 4]);
            m.set("E:SIMULATION TIME", 100 + i / 10);
            m.execute(code);
            assert.deepEqual(m.stack, []);
            if (i > 25) {
                assert.ok(m.get(`L:Lovis_Primer${engine}_NativeMixture`) > 0);
                assert.ok(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`) > 0);
                m.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            }
            assert.ok(m.get(`L:DUCKWORKS_PRIMER_COUNT_ENG${engine}`) <= 3);
        }
    }
});

test("fuel pressure has a single needle driver while both cockpit variants retain Duckworks updates", () => {
    const update = templates.match(/<Template Name="Lovis_Fuel_Press_Update">([\s\S]*?)<\/Template>/);
    assert.ok(update);
    assert.doesNotMatch(update[1], /<ANIM_(?:NAME|CODE)>|Name="AH_GT_Part_Anim"/);
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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

test("running boost indication adds 1.5 PSI without changing the engine-off or unboosted indication", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = readCockpitRpn(name);
        for (const engine of [1, 2]) {
            const animation = cockpit.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(animation);
            const code = decode(animation[1].replace(/<!--[\s\S]*?-->/g, "")) + " (>L:Test_FuelPressure, number)";
            for (const [combustion, boost, raw, expected] of [
                [1, 1, 15.5, 17], [1, 0, 15.5, 15.5], [0, 1, 7, 14.5]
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
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const engine of [1, 2]) {
            const animation = cockpit.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_fuelpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(animation);
            const needle = parseStrictRpn(animation[1].replace(/<!--[\s\S]*?-->/g, ""));
            for (const failedPump of [0, 1]) for (const customBoost of [0, 1]) {
                for (const [quantity, combustion, raw, normalExpected] of [
                    [0, 0, 0, 0], [0, 0, 7, 7], [0, 1, 15.5, 15.5],
                    [0.001, 0, 0, 14.5], [0.001, 1, 15.5, 17]
                ]) {
                    const machine = new StrictRpnMachine({
                        [`L:Lovis_Fail_EngFPump${engine}`]: failedPump,
                        "L:Lovis_FaultEffects_Engines_Enabled":1,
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
    const retrofit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", "dc3_interior_retrofit.xml"), "utf8");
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
    for (const group of ["Engines", "Electrical", "Hydraulics", "Brakes", "Vacuum"])
        if (!values.has("L:Lovis_FaultEffects_" + group + "_Enabled"))
            values.set("L:Lovis_FaultEffects_" + group + "_Enabled", 1);
    const tokens = code.replace(/<!--[\s\S]*?-->/g, "").match(/\([^)]*\)|'[^']*'(?:_n)?|[^\s]+/g) || [];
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
        "scmp": (a, b) => a === b ? 0 : a < b ? -1 : 1,
        "scmi": (a, b) => String(a).toLowerCase() === String(b).toLowerCase() ? 0 : 1,
        "sstr": (haystack, needle) => haystack.indexOf(needle),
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
                    } else if (name.startsWith("A:")) {
                        events.push({ name, value });
                        values.set(name, value);
                    } else {
                        assert.ok(name.startsWith("L:") || name.startsWith("O:"));
                        values.set(name, value);
                    }
                } else {
                    assert.match(variable, /^[ALEMO]:/);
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
            } else if (token === "sqrt") {
                stack.push(Math.sqrt(pop()));
            } else if (token === "dnor") {
                stack.push((pop() % 360 + 360) % 360);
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
            } else if (/^'[^']*'$/.test(token)) {
                stack.push(token.slice(1, -1));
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

test("mapped civilian airframes lock both blowers LOW while C-47 and unknown titles retain existing behavior", () => {
    const metadata = require("../src/maintenance/programs-template.json").metadata;
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Airframe.xml"), "utf8");
    const identity = decode(xml.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    for (const [title, civil] of [
        ...metadata.mappings.map(mapping => [mapping.title, mapping.airframe === "DC-3" ? 1 : 0]),
        ["unsupported livery", 0],
        ["LOVIS_IMPORT_V1_DC3_CLASSIC_" + "a".repeat(64), 1],
        ["LOVIS_IMPORT_V1_DC3_RETROFIT_" + "a".repeat(64), 1],
        ["LoVis DC-3 - Pennsylvania Central NC25693 - Pax - Classic", 1],
        ["LoVis DC-3 - Blue Stripe - Classic", 1],
        ["LoVis DC-3 - Red Yellow - Cargo Configuration - Retrofit", 1],
        ["LoVis DST - Example - Sleeper Configuration - Classic", 1],
        ["LoVis R4D - NATS - Classic", 0],
        ["LoVis C-53 - Example - Classic", 0],
        ["LoVis Dakota - Example - Retrofit", 0],
        ["LoVis C-47 - NATS - Classic", 0],
        ["not LoVis DC-3 - misleading - Classic", 0],
        ["prefix_LOVIS_IMPORT_V1_DC3_CLASSIC_" + "a".repeat(64), 0],
        ["LOVIS_IMPORT_V1_DC3_CLASSIC", 0],
        ["LOVIS_IMPORT_V1_C47_CLASSIC_" + "a".repeat(64), 0]
    ]) {
        const values = new Map([["A:TITLE", title]]);
        runRpn(identity, values);
        assert.equal(values.get("L:Lovis_Airframe_Civil"), civil, title);
    }
    const body = templates.match(/<Template Name="Lovis_Supercharger_Levers">([\s\S]*?)<\/Template>/)[1];
    const on = decode(body.match(/<ONVAR>([\s\S]*?)<\/ONVAR>/)[1]);
    for (const engine of [1, 2]) {
        const lockout = templateCode("Lovis_Supercharger_Levers", engine);
        const throttle = templateCode("Lovis_Engine_Throttle", engine);
        for (const civil of [0, 1]) {
            const values = new Map([["L:Lovis_Airframe_Civil", civil],
                [`L:C47_supercharger_eng${engine}`, 0], [`L:DUCKWORKS_THROTTLE${engine}_SET`, 0.5]]);
            runRpn(on.replace(/#ID#/g, engine), values);
            assert.equal(values.get(`L:C47_supercharger_eng${engine}`), civil ? 0 : 1);
            values.set(`L:C47_supercharger_eng${engine}`, 1);
            const events = runRpn(throttle, values);
            assert.ok(Math.abs(events[0].value - 0.5 * (civil ? 0.6798 : 1) * 16384) < 1e-8);
            runRpn(lockout, values);
            assert.equal(values.get(`L:C47_supercharger_eng${engine}`), civil ? 0 : 1);
        }
    }
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", file), "utf8");
        assert.match(cockpit, /<UseTemplate Name="Lovis_Airframe_Identity"\/>/);
        assert.equal([...cockpit.matchAll(/<UseTemplate Name="Lovis_Supercharger_Levers">/g)].length, 2);
    }
});

function fixture(random = () => 1) {
    const values = new Map();
    let Instrument;
    const math = Object.create(Math);
    math.random = random;
    const key = name => /^(?:L|A|E):/.test(name) ? name : "A:" + name;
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
    instrument.airframe = "C-47";
    instrument._automaticOwner = {
        meta: { ...require("../src/maintenance/programs-template.json").metadata,
            classicShipBatteryCapacityAh: shipBatteryCapacityAh },
        get: name => values.get(key(name)) || 0,
        set: (name, _unit, value) => values.set(key(name), value),
        mechanicPowerCommand: (name, value) => values.set(key(name), value),
        mechanicDeadBusGuard: () => {},
        saveCockpitValves: () => true,
        log: () => {}
    };
    instrument.querySelector = () => null;
    for (const variable of [...instrument.fluidVars, ...instrument.healthVars]) {
        values.set(variable.name, variable.defaultVal);
    }
    for (const supply of instrument._automaticOwner.meta.maintenanceSupplies)
        values.set("L:Lovis_"+supply.name,supply.initial);
    for(let id=1;id<=15;id++)for(const field of ["Hours","Cycles","History_Known"])
        values.set("L:Lovis_Item_"+id+"_"+field,0);
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG RPM:${engine}`, 2000);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 65);
        values.set(`A:ENG OIL PRESSURE:${engine}`, 80);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 180);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 29);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 2);
    }
    values.set("A:AMBIENT TEMPERATURE", 20);
    values.set("L:DUCKWORKS_SWITCH_BAT_Position", 1);
    values.set("L:DUCKWORKS_SWITCH_BATCART_Position", 1);
    values.set("E:ABSOLUTE TIME",(Date.parse("2026-12-07T16:25:08.000Z")-Date.parse("0001-01-01T00:00:00.000Z"))/1000);
    return { values, instrument };
}

test("oil dilution accounts only fuel delivered to the selected engine", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Eng1_Oil_Gal", 20);
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:SIM ON GROUND", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n", 28);
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 800);
        values.set(`A:GENERAL ENG FUEL PRESSURE:${engine}`, 14);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 40);
    }
    values.set("L:Lovis_OilDilutionSwitch_1", 1);
    instrument.updateOilDilution(0.1);
    values.set("L:Lovis_OilDilutionDelivered_1", 1.75);
    instrument.updateOilDilution(120);
    assert.equal(values.get("L:Lovis_OilDilution_1"), 1);
    assert.equal(values.get("L:Lovis_OilDilution_2") || 0, 0);
    values.set("L:Lovis_OilDilutionDelivered_1", 6.125);
    instrument.updateOilDilution(300);
    assert.equal(values.get("L:Lovis_OilDilution_1"), 3.5);
    values.set("L:Lovis_OilDilutionDelivered_1", 7);
    instrument.updateOilDilution(60);
    assert.equal(values.get("L:Lovis_OilDilution_1"), 4);
    values.set("A:ENG OIL TEMPERATURE:1", 50);
    instrument.updateOilDilution(120);
    assert.ok(values.get("L:Lovis_OilDilution_1") < 4);
    const before = values.get("L:Lovis_OilDilution_1");
    values.set("A:ENG OIL TEMPERATURE:1", 40);
    values.set("A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n", 22);
    instrument.updateOilDilution(120);
    assert.equal(values.get("L:Lovis_OilDilution_1"), before);
    values.set("A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n", 28);
    values.set("A:IS SLEW ACTIVE", 1);
    instrument.updateOilDilution(120);
    assert.equal(values.get("L:Lovis_OilDilution_1"), before);
});

test("dilution adds fuel volume, vents a mixed overflow and boils off only retained fuel", () => {
    function setup(oil) {
        const result = fixture();
        const { values } = result;
        for (const [name, value] of [
            ["L:Lovis_Eng1_Oil_Gal", oil], ["A:MOTION SIMULATION", 1],
            ["A:SIM ON GROUND", 1], ["A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n", 28],
            ["A:GENERAL ENG COMBUSTION:1", 1], ["A:GENERAL ENG RPM:1", 800],
            ["A:GENERAL ENG FUEL PRESSURE:1", 14], ["A:ENG OIL TEMPERATURE:1", 30],
            ["L:Lovis_OilDilutionSwitch_1", 1]
        ]) values.set(name, value);
        return result;
    }
    const roomy = setup(27);
    roomy.instrument.updateOilDilution(0.1);
    roomy.values.set("L:Lovis_OilDilutionDelivered_1", 1.75);
    roomy.instrument.updateOilDilution(120);
    assert.equal(roomy.values.get("L:Lovis_Eng1_Oil_Gal"), 28.75);
    assert.equal(roomy.values.get("L:Lovis_OilDilutionFuel_1"), 1.75);
    assert.equal(roomy.values.get("L:Lovis_Eng2_Oil_Gal"), 29);
    roomy.values.set("A:ENG OIL TEMPERATURE:1", 60);
    roomy.instrument.updateOilDilution(1200);
    assert.equal(roomy.values.get("L:Lovis_Eng1_Oil_Gal"), 27);
    assert.equal(roomy.values.get("L:Lovis_OilDilutionFuel_1"), 0);

    const full = setup(29), stepped = setup(29);
    full.instrument.updateOilDilution(0.1);
    stepped.instrument.updateOilDilution(0.1);
    full.values.set("L:Lovis_OilDilutionDelivered_1", 1.75);
    full.instrument.updateOilDilution(120);
    for (let i = 0; i < 60; i++) {
        stepped.values.set("L:Lovis_OilDilutionDelivered_1", 1.75 * (i + 1) / 60);
        stepped.instrument.updateOilDilution(2);
    }
    const retained = 29 * (1 - Math.exp(-1.75 / 29));
    assert.equal(full.values.get("L:Lovis_Eng1_Oil_Gal"), 29);
    assert.ok(Math.abs(full.values.get("L:Lovis_OilDilutionFuel_1") - retained) < 1e-10);
    assert.ok(Math.abs(stepped.values.get("L:Lovis_OilDilutionFuel_1") - retained) < 1e-10);
    assert.equal(full.instrument.eventLog.filter(entry => entry.includes("ENG1_OIL_FUEL_OVERFLOW")).length, 1);
    assert.equal(stepped.instrument.eventLog.filter(entry => entry.includes("ENG1_OIL_FUEL_OVERFLOW")).length, 1);
    assert.equal(full.values.get("L:Lovis_Fire_Eng1") || 0, 0);
    full.values.set("A:ENG OIL TEMPERATURE:1", 60);
    full.instrument.updateOilDilution(1200);
    assert.ok(Math.abs(full.values.get("L:Lovis_Eng1_Oil_Gal") - (29 - retained)) < 1e-10);
    assert.equal(full.values.get("L:Lovis_OilDilutionFuel_1"), 0);

    const legacy = setup(24);
    legacy.values.set("L:Lovis_OilDilution_1", 1.5);
    legacy.values.set("A:ENG OIL TEMPERATURE:1", 60);
    legacy.instrument.updateOilDilution(120);
    assert.equal(legacy.values.get("L:Lovis_Eng1_Oil_Gal"), 24);
    assert.ok(Math.abs(legacy.values.get("L:Lovis_OilDilution_1") - 1.4) < 1e-10);
});

test("oil dilution wear distinguishes documented duration from excess and respects wear settings", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("L:Lovis_Wear_Enabled", 1);
    values.set("L:Lovis_WearRate_Global", 1);
    values.set("L:Lovis_OilDilution_1", 4);
    instrument.updateOilDilutionWear(1, true, 50, 60);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    values.set("L:Lovis_OilDilution_1", 5);
    instrument.updateOilDilutionWear(1, true, 50, 40);
    assert.ok(values.get("L:Lovis_Wear_Eng1_Health") < 100);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"), 100);
    const worn = values.get("L:Lovis_Wear_Eng1_Health");
    values.set("L:Lovis_Wear_Enabled", 0);
    instrument.updateOilDilutionWear(1, true, 50, 60);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), worn);
    values.set("L:Lovis_Wear_Enabled", 1);
    values.set("A:IS SLEW ACTIVE", 1);
    instrument.updateOilDilutionWear(1, true, 50, 60);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), worn);
});

test("propeller dome follows cycling, dilution, parked cooling and independent wear", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:AMBIENT TEMPERATURE", -30);
    values.set("A:ENG OIL TEMPERATURE:1", -30);
    values.set("A:ENG OIL TEMPERATURE:2", -30);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG RPM:1", 2000);
    values.set("A:RECIP ENG MANIFOLD PRESSURE:1", 35);
    values.set("A:GENERAL ENG PROPELLER LEVER POSITION:1", 100);
    values.set("L:Lovis_OilDilution_1", 4);
    instrument.updatePropDome(1);
    assert.equal(values.get("L:Lovis_PropDomeBlock_1"), 1);
    assert.equal(values.get("L:Lovis_PropDomeDilution_1"), 0);
    instrument.updatePropDome(60);
    assert.ok(values.get("L:Lovis_Wear_Prop1_Health") < 100);
    assert.equal(values.get("L:Lovis_Wear_Prop2_Health"), 100);
    assert.ok(instrument.eventLog.some(entry => entry.includes("PROP1_COLD_OIL")));
    const worn = values.get("L:Lovis_Wear_Prop1_Health");
    values.set("L:Lovis_Wear_Enabled", 0);
    instrument.updatePropDome(60);
    assert.equal(values.get("L:Lovis_Wear_Prop1_Health"), worn);
    values.set("A:ENG OIL TEMPERATURE:1", 45);
    values.set("A:GENERAL ENG PROPELLER LEVER POSITION:1", 50);
    instrument.updatePropDome(1);
    assert.ok(values.get("L:Lovis_PropDomeDilution_1") > 0.8);
    assert.ok(values.get("L:Lovis_PropDomeTempK_1") > 280);
    assert.equal(values.get("L:Lovis_PropDomeBlock_1"), 0);
    assert.equal(values.get("L:Lovis_PropDomeDilution_2"), 0);
    const before = values.get("L:Lovis_PropDomeTempK_1");
    values.set("L:Lovis_PropDomeTime_1", Date.now() / 1000 - 12 * 3600);
    values.set("A:GENERAL ENG COMBUSTION:1", 0);
    instrument.propDomeLever[0] = null;
    instrument.updatePropDome(1);
    assert.ok(values.get("L:Lovis_PropDomeTempK_1") < before - 20);
    assert.ok(values.get("L:Lovis_PropDomeDilution_1") > 0.8);
});

test("propeller dome accepts reverse RPM during shutdown without accepting invalid RPM", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:GENERAL ENG COMBUSTION:1", 0);
    values.set("A:GENERAL ENG RPM:1", -63.47);
    instrument.updatePropDome(1);
    assert.ok(values.get("L:Lovis_PropDomeTempK_1") > 0);
    assert.equal(values.get("L:Lovis_Wear_Prop1_Health"), 100);
    values.set("A:GENERAL ENG RPM:1", Infinity);
    assert.throws(() => instrument.updatePropDome(1), /invalid_prop_dome_input:1/);
});

test("cold dome blocks only the affected cockpit feather command when effects are enabled", () => {
    for (const filename of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", filename), "utf8");
        for (const engine of [1, 2]) {
            const block = cockpit.match(new RegExp(`<NODE_ID>DC3_propfeather${engine}</NODE_ID>[\\s\\S]*?</UseTemplate>`))[0];
            const on = decode(block.match(/<ONVAR>([\s\S]*?)<\/ONVAR>/)[1]);
            const off = decode(block.match(/<OFFVAR>([\s\S]*?)<\/OFFVAR>/)[1]);
            const values = new Map([
                [`L:Lovis_Eng${engine}_Oil_Gal`, 20],
                [`L:Lovis_PropDomeBlock_${engine}`, 1],
                ["L:Lovis_Persistence_Ready", 2]
            ]);
            assert.deepEqual(runRpn(on, values), []);
            assert.equal(values.get(`L:Lovis_PropFeatherColdFailed_${engine}`), 1);
            assert.deepEqual(runRpn(off, values), [{name: `K:PROP_PITCH${engine}_SET`, value: 16383}]);
            assert.equal(values.get(`L:Lovis_PropFeatherColdFailed_${engine}`), 0);
            values.set("L:Lovis_FailureEffects_Disabled", 0);
            values.set("L:Lovis_FailureEffects_Freeze", 1);
            assert.deepEqual(runRpn(on, values), [{name: `K:PROP_PITCH${engine}_SET`, value: 0}]);
            values.set("L:Lovis_FailureEffects_Disabled", 1);
            assert.deepEqual(runRpn(on, values), [{name: `K:PROP_PITCH${engine}_SET`, value: 0}]);
            assert.equal(values.get(`L:Lovis_PropFeatherColdFailed_${engine}`), 0);
        }
    }
});

test("flight log records engine cycles persistently and preserves interrupted legs", () => {
    const stored = new Map(), values = new Map([
        ["TITLE", "LoVis DC-3 Classic"], ["MOTION SIMULATION", 1], ["SIM ON GROUND", 1],
        ["GENERAL ENG COMBUSTION:1", 0], ["GENERAL ENG COMBUSTION:2", 0],
        ["PLANE LATITUDE", 40], ["PLANE LONGITUDE", -80],
        ["E:ABSOLUTE TIME", (Date.parse("2026-12-20T12:00:00Z") - Date.parse("0001-01-01T00:00:00Z")) / 1000]
    ]);
    let Instrument;
    const errors = [];
    const context = {
        window: { localStorage: {
            getItem: key => stored.has(key) ? stored.get(key) : null,
            setItem: (key, value) => stored.set(key, value)
        } },
        BaseInstrument: class {},
        registerInstrument: (_name, constructor) => { Instrument = constructor; },
        SimVar: {
            GetSimVarValue: name => values.has(name) ? values.get(name) : 0,
            SetSimVarValue: (name, _unit, value) => values.set(name, value)
        },
        console: { error: (...args) => errors.push(args) }
    };
    vm.runInNewContext(fs.readFileSync(path.join(root,"src","maintenance","LovisFlightLog20261220.js"),"utf8") + "\n" + persistence, context);
    const make = () => {
        const instrument = new Instrument();
        instrument._automaticOwner = { owner: { phase: "ready", title: "LoVis DC-3 Classic",
            meta: { fields: ["L:Lovis_Wear_Eng1_Health", "L:Lovis_Eng1_Oil_Gal"] },
            state: { values: [98, 20], log: [] } }, time: 0 };
        return instrument;
    };
    const tick = (instrument, time) => {
        instrument._automaticOwner.time = time;
        instrument.updateFlightLog(0.5);
        instrument.updateFlightLog(0.5);
    };
    const instrument = make();
    tick(instrument, 1);
    values.set("GENERAL ENG COMBUSTION:1", 1);
    tick(instrument, 2);
    instrument._automaticOwner.owner.state.values[0] = 97;
    instrument._automaticOwner.owner.state.log.unshift("H1 C0 2026-12-20T12:00:10.000Z ENG1_LOW_OIL_PRESSURE: observed");
    tick(instrument, 62);
    values.set("PLANE LATITUDE", 41);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(instrument, 63);
    const key = "LOVIS_FLIGHT_LOG_V1_" + encodeURIComponent("LoVis DC-3 Classic");
    let data = JSON.parse(stored.get(key));
    assert.equal(data.flights.length, 1);
    assert.equal(data.flights[0].seconds, 60);
    assert.equal(data.flights[0].departure.latitude, 40);
    assert.equal(data.flights[0].destination.latitude, 41);
    assert.equal(data.flights[0].airborne, false);
    assert.equal(data.flights[0].summary.start[0], 98);
    assert.equal(data.flights[0].summary.end[0], 97);
    assert.equal(data.flights[0].summary.start[1], null);
    assert.match(data.flights[0].summary.events[0], /LOW_OIL_PRESSURE/);
    assert.equal(data.flights[0].summary.incomplete, false);
    values.set("GENERAL ENG COMBUSTION:1", 1);
    tick(instrument, 64);
    tick(instrument, 124);
    const reloaded = make();
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(reloaded, 1);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights.length, 2);
    assert.equal(data.flights[0].interrupted, true);
    assert.equal(data.flights[0].summary.incomplete, true);
    assert.equal(data.flights[0].summary.end, null);
    assert.equal(data.flights[0].destination, null);
    assert.equal(data.flights[0].airborne, null);
    assert.equal(data.flights[1].seconds, 60);
    values.set("GENERAL ENG COMBUSTION:1", 1);
    tick(reloaded, 2);
    values.set("SIM ON GROUND", 0);
    tick(reloaded, 3);
    data = JSON.parse(stored.get(key));
    assert.equal(data.active.airborne, true, "airborne state is checkpointed immediately");
    values.set("SIM ON GROUND", 1);
    const resumedFlight = make();
    tick(resumedFlight, 1);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(resumedFlight, 2);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].airborne, true);
    assert.equal(data.flights[0].interrupted, true);

    stored.delete(key);
    values.set("GENERAL ENG COMBUSTION:1", 1);
    const startedRunning = make();
    tick(startedRunning, 1);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(startedRunning, 2);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].airborne, null, "unobserved engine start is not classified as maintenance");

    data.active = { date: "2026-12-20T12:00:00.000Z", departure: null, seconds: 42 };
    data.flights.push({ date: "2026-12-19T12:00:00.000Z", departure: null, destination: null,
        seconds: 50, interrupted: false });
    stored.set(key, JSON.stringify(data));
    const legacy = make();
    tick(legacy, 1);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].airborne, null);
    assert.equal(data.flights[2].airborne, undefined);
    assert.equal(legacy.flightLogFailed, false);

    stored.delete(key);
    values.set("SIM ON GROUND", 0);
    values.set("GENERAL ENG COMBUSTION:1", 1);
    const airborneStart = make();
    tick(airborneStart, 1);
    values.set("SIM ON GROUND", 1);
    tick(airborneStart, 2);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(airborneStart, 3);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].airborne, true, "an airborne start is a flight");
    assert.equal(data.flights[0].interrupted, false);

    values.set("GENERAL ENG COMBUSTION:1", 1);
    tick(airborneStart, 4);
    tick(airborneStart, 125);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(airborneStart, 126);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].airborne, null, "an unobserved time gap cannot prove a ground run");
    assert.equal(data.flights[0].summary.incomplete, true, "time gaps mark summary incomplete");

    values.set("GENERAL ENG COMBUSTION:1", 1);
    tick(airborneStart, 127);
    airborneStart._automaticOwner.owner.state.log = Array.from({ length: 101 }, (_, index) =>
        "H1 C0 2026-12-20T12:00:10.000Z ENG1_LOW_OIL_PRESSURE: " + index);
    tick(airborneStart, 128);
    values.set("GENERAL ENG COMBUSTION:1", 0);
    tick(airborneStart, 129);
    data = JSON.parse(stored.get(key));
    assert.equal(data.flights[0].summary.events.length, 100);
    assert.equal(data.flights[0].summary.truncated, true);

    stored.set(key, "{bad json");
    const corrupt = make();
    tick(corrupt, 1);
    assert.equal(corrupt.flightLogFailed, true);
    assert.equal(values.get("L:Lovis_FlightLog_Status"), 5);
    assert.equal(stored.get(key), "{bad json");
    assert.ok(errors.length);
});

test("individual line service changes only the requested item and stops on unsafe conditions", () => {
    for (const [id, field, target] of [
        ["Oil1", "Eng1_Oil_Gal", 25], ["Oil2", "Eng2_Oil_Gal", 25],
        ["Hyd", "Hyd_Fluid_Pct", 85], ["Battery", "Battery_Charge_Pct", 85]
    ]) {
        const { values, instrument } = fixture();
        for (const name of ["SIM ON GROUND", "BRAKE PARKING INDICATOR", "MOTION SIMULATION"])
            values.set("A:" + name, 1);
        for (const engine of [1, 2]) values.set("A:GENERAL ENG RPM:" + engine, 0);
        for (const name of ["Eng1_Oil_Gal", "Eng2_Oil_Gal", "Hyd_Fluid_Pct", "Battery_Charge_Pct"])
            values.set("L:Lovis_" + name, name.includes("Oil") ? 20 : 70);
        values.set("L:Lovis_Cmd_Service_" + id, 1);
        instrument.checkCockpitActions(1);
        assert.equal(values.get("L:Lovis_" + field), target, id);
        for (const name of ["Eng1_Oil_Gal", "Eng2_Oil_Gal", "Hyd_Fluid_Pct", "Battery_Charge_Pct"])
            if (name !== field) assert.equal(values.get("L:Lovis_" + name), name.includes("Oil") ? 20 : 70, id);
        values.set("A:BRAKE PARKING INDICATOR", 0);
        instrument.checkCockpitActions(1);
        assert.equal(values.get("L:Lovis_Cmd_Service_" + id), 0);
        assert.equal(values.get("L:Lovis_" + field), target);
    }
});

function tireFixture() {
    const f=fixture();
    for(const [name,value] of [["A:MOTION SIMULATION",1],["A:SIM ON GROUND",1],["A:IS SLEW ACTIVE",0],
        ["A:CONTACT POINT COMPRESSION:1",0.6],["A:CONTACT POINT COMPRESSION:2",0.1],
        ["A:CONTACT POINT COMPRESSION:0",0],["A:GROUND VELOCITY",30],
        ["L:Lovis_FaultEffects_Tires_Enabled",1],["L:Lovis_FailureEffects_Disabled",0],["L:Lovis_FailureEffects_Freeze",0]])
        f.values.set(name,value);
    return f;
}

test("ground tire test produces the real left blowout and rejects unsafe requests",()=>{
    for (const unsafe of ["moving", "effects", "slew", "engine"]) {
        const {values,instrument}=tireFixture();
        values.set("A:GROUND VELOCITY",unsafe==="moving"?1:0);
        values.set("A:BRAKE PARKING INDICATOR",1);
        values.set("A:GENERAL ENG RPM:1",unsafe==="engine"?100:0);
        values.set("A:GENERAL ENG RPM:2",0);
        if(unsafe==="effects")values.set("L:Lovis_FaultEffects_Tires_Enabled",0);
        if(unsafe==="slew")values.set("A:IS SLEW ACTIVE",1);
        values.set("L:Lovis_Cmd_Test_Left_Tire_Blow",1);
        instrument.updateTireFailures(0.1,true);
        assert.equal(values.get("L:Lovis_Test_Left_Tire_Blow_Status"),-1,unsafe);
        assert.equal(values.get("L:Lovis_Tire_Left_Psi"),57.5,unsafe);
        assert.equal(values.get("L:Lovis_Cmd_Test_Left_Tire_Blow"),0,unsafe);
    }
    const {values,instrument}=tireFixture();
    values.set("A:GROUND VELOCITY",0);values.set("A:BRAKE PARKING INDICATOR",1);
    values.set("A:GENERAL ENG RPM:1",0);values.set("A:GENERAL ENG RPM:2",0);
    values.set("L:Lovis_Cmd_Test_Left_Tire_Blow",1);
    instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Test_Left_Tire_Blow_Status"),1);
    assert.equal(values.get("L:Lovis_Test_Left_Tire_Blow_Receipt"),1);
    assert.equal(values.get("L:Lovis_Tire_Left_Psi"),0);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"),0);
    assert.equal(values.get("L:Lovis_Tire_Left_Flat_Active"),1);
    assert.equal(values.get("L:Lovis_Tire_Left_Blow_Pulse"),1);
    assert.equal(values.get("L:Lovis_Tire_Right_Psi"),57.5);
    values.set("L:Lovis_Cmd_Test_Left_Tire_Blow",1);
    instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Test_Left_Tire_Blow_Status"),2);
    for(let i=0;i<5;i++)instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Blow_Pulse"),0);
});

test("parked left tire visual follows the owner from healthy through blowout and replacement",()=>{
    const {values,instrument}=tireFixture();
    const {build}=require("../tools/Build-TireVisualProbe.cjs");
    const cfg=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.LovisPaxCargo","model.cfg"),"utf8");
    const lods=[120,80,50,20,10,3,0.5].map((size,index)=>
        `<LOD minSize="${size}" ModelFile="dc3_PaxCargo_LOD0${index}.gltf"/>`).join("");
    const {originalFor,nativePropellerFor}=require("../tools/Build-PropEarlyCrankingPrototype.cjs");
    const visual=build(cfg,`<ModelInfo><LODS>${lods}</LODS><Behaviors>${originalFor(1)}${originalFor(2)}${nativePropellerFor(1)}${nativePropellerFor(2)}</Behaviors></ModelInfo>`);
    const native=visual.exteriorXml.match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1];
    const flat=visual.xml.match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1];
    const update=visual.xml.match(/<Update Frequency="10">([\s\S]*?)<\/Update>/)[1];
    const machine=new StrictRpnMachine();
    const evaluate=code=>{
        machine.execute(parseStrictRpn(code));
        const result=machine.pop();
        assert.equal(machine.stack.length,0);
        return result;
    };
    const check=(expectedNative,expectedFlat)=>{
        for(const [name,value] of values) if(typeof value==="number") machine.set(name,value);
        machine.execute(parseStrictRpn(update));
        assert.equal(evaluate(native),expectedNative);
        assert.equal(evaluate(flat),expectedFlat);
    };
    values.set("A:GROUND VELOCITY",0);
    values.set("A:GENERAL ENG RPM:1",0);values.set("A:GENERAL ENG RPM:2",0);
    instrument.updateTireFailures(0.1,true);
    check(1,0);
    values.set("L:Lovis_Tire_Left_Health",25);values.set("L:Lovis_Tire_Left_Psi",20);
    values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-900);
    for(let i=0;i<6;i++)instrument.updateTireFailures(0.1,true);
    values.set("A:SIM ON GROUND",1);values.set("A:GROUND VELOCITY",30);
    instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Psi"),0);
    check(1,0);
    values.set("A:GROUND VELOCITY",0);
    instrument.updateTireFailures(0.1,true);
    check(0,1);
    values.set("L:Lovis_FaultEffects_Tires_Enabled",0);
    instrument.updateTireFailures(0.1,true);
    check(1,0);
    values.set("L:Lovis_FaultEffects_Tires_Enabled",1);
    instrument.updateTireFailures(0.1,true);
    check(0,1);
    values.set("L:Lovis_Tire_Left_Psi",57.5);values.set("L:Lovis_Tire_Left_Health",100);
    instrument.updateTireFailures(0.1,true);
    check(1,0);
});

test("tire hard landing damages the loaded vulnerable tire, sounds once and remains flat until replacement",()=>{
    const {values,instrument}=tireFixture();
    values.set("L:Lovis_Tire_Left_Health",25);values.set("L:Lovis_Tire_Left_Psi",20);
    values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-900);
    for(let i=0;i<6;i++)instrument.updateTireFailures(0.1,true);
    values.set("A:SIM ON GROUND",1);instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Psi"),0);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"),0);
    assert.equal(values.get("L:Lovis_Tire_Left_Blow_Pulse"),1);
    assert.equal(values.get("L:Lovis_Tire_Left_Flat_Active"),1);
    assert.equal(values.get("L:Lovis_Tire_Left_Flat_Roll_Active"),1);
    assert.ok(values.get("L:Lovis_Tire_Pull_Request")<0);
    assert.ok(values.get("L:Lovis_Tire_Right_Health")>90);
    assert.equal(values.get("L:Lovis_Tire_Right_Flat_Active"),0);
    const logs=instrument.eventLog.length;
    for(let i=0;i<10;i++)instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Blow_Pulse"),0);
    assert.equal(instrument.eventLog.length,logs);
    const meta=instrument._automaticOwner.meta;
    const inflate=meta.serviceItems.find(item=>item.values.Tire_Left_Psi&&!item.values.Tire_Left_Health);
    const replace=meta.serviceItems.find(item=>item.values.Tire_Left_Health);
    assert.equal(instrument.supplyServiceReady(inflate),false);
    assert.equal(instrument.supplyServiceReady(replace),true);
    values.set("L:Lovis_Tire_Left_Psi",57.5);values.set("L:Lovis_Tire_Left_Health",100);
    instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Flat_Active"),0);
    assert.equal(values.get("L:Lovis_Tire_Pull_Request"),0);
});

test("tire failures preserve track-only settings and do not rupture healthy tires on ordinary landings or ground initialization",()=>{
    for(const [disabled,group] of [[1,1],[0,0]]) {
        const {values,instrument}=tireFixture();
        values.set("L:Lovis_FailureEffects_Disabled",disabled);values.set("L:Lovis_FaultEffects_Tires_Enabled",group);
        values.set("L:Lovis_Tire_Left_Psi",20);values.set("L:Lovis_Tire_Left_Health",25);
        values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-900);
        for(let i=0;i<6;i++)instrument.updateTireFailures(0.1,true);
        values.set("A:SIM ON GROUND",1);instrument.updateTireFailures(0.1,true);
        assert.equal(values.get("L:Lovis_Tire_Left_Psi"),0);
        for(const suffix of ["Flat_Active","Flat_Roll_Active","Blow_Pulse"])
            assert.equal(values.get("L:Lovis_Tire_Left_"+suffix),0);
        assert.equal(values.get("L:Lovis_Tire_Pull_Request"),0);
    }
    const {values,instrument}=tireFixture();
    values.set("A:VERTICAL SPEED",-1500);
    instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"),100);
    values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-350);
    for(let i=0;i<6;i++)instrument.updateTireFailures(0.1,true);
    values.set("A:SIM ON GROUND",1);instrument.updateTireFailures(0.1,true);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"),100);
});

test("flat tire audio is rolling-only, no saved blowout replay occurs and left/right/tail handling stays distinct",()=>{
    for(const side of ["Left","Right","Tail"]) {
        const {values,instrument}=tireFixture();
        values.set("L:Lovis_Tire_"+side+"_Psi",0);
        values.set("A:CONTACT POINT COMPRESSION:"+({Left:1,Right:2,Tail:0}[side]),0.6);
        instrument.updateTireFailures(0.05,true);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Status"),1);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Blow_Pulse"),0);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Flat_Roll_Active"),1);
        const request=values.get("L:Lovis_Tire_Pull_Request");
        assert.equal(Math.sign(request),side==="Left"?-1:side==="Right"?1:0);
        values.set("A:GROUND VELOCITY",0);instrument.updateTireFailures(0.05,true);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Flat_Roll_Active"),0);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Flat_Active"),1);
        instrument.updateTireFailures(0,true);
        assert.equal(values.get("L:Lovis_Tire_Pull_Request"),0);
        assert.equal(values.get("L:Lovis_Tire_"+side+"_Blow_Pulse"),0);
    }
    const {values,instrument}=tireFixture();
    values.set("L:Lovis_Tire_Left_Psi",0);values.set("L:Lovis_Tire_Right_Psi",0);
    instrument.updateTireFailures(0.05,true);
    assert.equal(values.get("L:Lovis_Tire_Pull_Request"),0,"Equal main flats have no unilateral pull");
    values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-2000);
    instrument.updateTireFailures(0.2,true);instrument.updateTireFailures(0,false);
    values.set("A:SIM ON GROUND",1);instrument.updateTireFailures(0.05,true);
    assert.equal(values.get("L:Lovis_Tire_Right_Health"),100,"Readiness loss invalidates old airborne impact");
});

test("healthy tire rupture threshold stays below native main-wheel impact limits and long frames cannot amplify pull",()=>{
    for(const sink of [1370,1400]) {
        const {values,instrument}=tireFixture();
        values.set("A:SIM ON GROUND",0);values.set("A:VERTICAL SPEED",-sink);
        for(let i=0;i<5;i++)instrument.updateTireFailures(0.1,true);
        values.set("A:SIM ON GROUND",1);instrument.updateTireFailures(0.1,true);
        assert.equal(values.get("L:Lovis_Tire_Left_Psi")===0,sink===1400);
    }
    const {values,instrument}=tireFixture();
    values.set("L:Lovis_Tire_Left_Psi",0);
    instrument.updateTireFailures(0.2,true);
    assert.ok(Math.abs(values.get("L:Lovis_Tire_Pull_Request")*180/Math.PI-(-0.12))<1e-12);
    instrument.updateTireFailures(0.201,true);
    assert.equal(values.get("L:Lovis_Tire_Pull_Request"),0);
});

test("engine audio observes per-engine starting and fault conditions without changing aircraft state", () => {
    for (const id of [1, 2]) {
        const code = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", id));
        const m = new StrictRpnMachine({"E:SIMULATION TIME":100, "A:MOTION SIMULATION":1,
            "L:Lovis_Persistence_Ready":2, "L:Lovis_FaultEffects_Engines_Enabled":1,
            [`A:GENERAL ENG RPM:${id}`]:150, [`A:GENERAL ENG STARTER ACTIVE:${id}`]:1,
            [`A:RECIP ENG PRIMER:${id}`]:0.75,
            [`L:DUCKWORKS_PRIMER_COUNT_ENG${id}`]:1.3});
        const tick = () => {
            m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 0.1);
            m.execute(code);
            assert.deepEqual(m.stack, []);
        };
        tick(); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Backfire_Sound`), 0, "no backfire with both magnetos off");
        m.set(`A:RECIP ENG ${id === 1 ? "LEFT" : "RIGHT"} MAGNETO:${id}`, 1);
        tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Backfire_Sound`), 0, "no firing sound before native combustion");
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 1);
        tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Backfire_Sound`), 1);
        assert.equal(m.get(`L:Lovis_Eng${3-id}_Backfire_Sound`), 0);
        for (let i=0; i<10; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Backfire_Sound`), 0, "cooldown prevents repeated priming bangs");
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 1);
        m.set(`L:DUCKWORKS_RUFF_ENGINE${id}_START`, 1);
        tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        m.set(`A:GENERAL ENG STARTER ACTIVE:${id}`, 0);
        m.set(`A:GENERAL ENG RPM:${id}`, 1000);
        m.set(`L:Duckworks_Switch_Primer_${id}`, 1);
        m.set(`L:DUCKWORKS_MIXTURE${id}_SET`, 0.85);
        for (let i = 0; i < 21; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0);
        m.set(`L:Lovis_Carb_Ice_${id}`, 26); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        m.set(`L:Lovis_Test_Carb_Ice_Enabled_${id}`, 1); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0);
        m.set(`L:Lovis_Plug_Foul_${id}`, 36); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        m.set("L:Lovis_FailureEffects_Disabled", 1); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0);
        m.set("A:MOTION SIMULATION", 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Backfire_Sound`), 0);
        assert.ok(m.writes.every(([name]) => /^L:(?:1:)?Lovis_Eng[12]_(?:Audio_|Backfire_Sound|Sputter_Sound|Knock_Sound)/i.test(name)));
        assert.deepEqual(m.events, []);
    }
});

test("startup and fault sputter vary only the affected engine power", () => {
    for (const id of [1, 2]) {
        const other = 3 - id;
        const audio = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", id));
        const throttle = parseStrictRpn(templateCode("Lovis_Engine_Throttle", id));
        const otherThrottle = parseStrictRpn(templateCode("Lovis_Engine_Throttle", other));
        const m = new StrictRpnMachine({
            "E:SIMULATION TIME": 100, "A:MOTION SIMULATION": 1,
            "L:Lovis_Persistence_Ready": 2, "L:Lovis_FaultEffects_Engines_Enabled": 1,
            [`A:GENERAL ENG COMBUSTION:${id}`]: 1, [`A:GENERAL ENG RPM:${id}`]: 1000,
            [`A:GENERAL ENG STARTER ACTIVE:${id}`]: 1,
            [`L:DUCKWORKS_THROTTLE${id}_SET`]: 0.8, [`L:C47_supercharger_eng${id}`]: 1,
            [`L:Lovis_Wear_Eng${id}_Health`]: 100,
            [`L:DUCKWORKS_THROTTLE${other}_SET`]: 0.7, [`L:C47_supercharger_eng${other}`]: 1,
            [`L:Lovis_Wear_Eng${other}_Health`]: 100
        });
        const tick = () => {
            m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 0.1);
            m.execute(audio);
            assert.deepEqual(m.stack, []);
        };
        const output = code => {
            m.execute(code);
            assert.deepEqual(m.stack, []);
            return m.events.pop()[1];
        };
        tick(); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        const startupFactor = 1 - (Math.sin(m.get("E:SIMULATION TIME") * 5) + 1) * 0.03;
        assert.ok(Math.abs(output(throttle) - 0.8 * 16384 * startupFactor) < 1e-8);
        m.set("L:Lovis_FailureEffects_Disabled", 1);
        assert.ok(Math.abs(output(throttle) - 0.8 * 16384 * startupFactor) < 1e-8);
        m.set("L:Lovis_FailureEffects_Disabled", 0);
        m.set(`L:1:Lovis_Eng${id}_Audio_Full_Start`, 1);
        m.set(`A:GENERAL ENG STARTER ACTIVE:${id}`, 0);
        m.set(`L:DUCKWORKS_MIXTURE${id}_SET`, 0.85);
        m.set(`L:Lovis_Plug_Foul_${id}`, 46);
        tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        m.set("E:SIMULATION TIME", Math.PI / 10);
        assert.ok(Math.abs(output(throttle) - 0.8 * 16384 * 0.94) < 1e-8);
        m.set("E:SIMULATION TIME", 3 * Math.PI / 10);
        assert.ok(Math.abs(output(throttle) - 0.8 * 16384) < 1e-8);
        assert.equal(output(otherThrottle), 0.7 * 16384);
        for (const [name, value] of [["A:MOTION SIMULATION", 0], ["A:IS SLEW ACTIVE", 1],
            ["L:Lovis_Persistence_Ready", 1], ["L:Lovis_FailureEffects_Disabled", 1],
            ["L:Lovis_FailureEffects_Freeze", 1], ["L:Lovis_FaultEffects_Engines_Enabled", 0],
            [`A:GENERAL ENG COMBUSTION:${id}`, 0]]) {
            const previous = m.get(name);
            m.set(name, value);
            m.set("E:SIMULATION TIME", Math.PI / 10);
            assert.equal(output(throttle), 0.8 * 16384, name);
            m.set(name, previous);
        }
    }
});

test("startup sputter continues after primer release until combustion and Auto Rich are stable", () => {
    for (const id of [1, 2]) {
        const code = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", id));
        const m = new StrictRpnMachine({"E:SIMULATION TIME":100, "A:MOTION SIMULATION":1,
            "L:Lovis_Persistence_Ready":2, [`A:GENERAL ENG RPM:${id}`]:150,
            [`A:RECIP ENG PRIMER:${id}`]:0.75,
            [`A:GENERAL ENG STARTER ACTIVE:${id}`]:1});
        const tick = () => { m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 0.1); m.execute(code); };
        tick(); tick();
        m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${id}`, 0.5); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "magnetos off");
        m.set(`A:RECIP ENG LEFT MAGNETO:${id}`, 1); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "priming is not combustion");
        m.set(`A:GENERAL ENG RPM:${id}`, 900); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "fast cranking is not combustion");
        m.set(`A:GENERAL ENG RPM:${id}`, 150);
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 1); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1, "engine catching");
        m.set(`A:GENERAL ENG STARTER ACTIVE:${id}`, 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1, "handoff after starter release");
        m.set(`L:Duckworks_Switch_Primer_${id}`, 1);
        m.set(`A:RECIP ENG PRIMER:${id}`, 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1, "primer release alone does not mean full start");
        m.set(`L:DUCKWORKS_MIXTURE${id}_SET`, 0.85);
        m.set(`A:GENERAL ENG RPM:${id}`, 1000); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1, "mixture handoff alone is not a full start");
        for (let i=0; i<16; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1, "not yet two stable seconds");
        for (let i=0; i<5; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "full start ends the startup cue");
        m.set(`L:DUCKWORKS_MIXTURE${id}_SET`, 0.5); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "normal mixture changes do not restart the cue");
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 0);
        m.set(`A:GENERAL ENG RPM:${id}`, 150);
        m.set(`A:GENERAL ENG STARTER ACTIVE:${id}`, 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "starter released without catching");
        m.set(`A:GENERAL ENG STARTER ACTIVE:${id}`, 1);
        m.set(`L:Duckworks_Switch_Primer_${id}`, 0);
        m.set(`A:RECIP ENG LEFT MAGNETO:${id}`, 0);
        m.set(`A:RECIP ENG RIGHT MAGNETO:${id}`, 1); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "either magneto without combustion is silent");
        m.set(`L:DUCKWORKS_PRIMER_COUNT_ENG${id}`, 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0, "no priming or combustion");
        assert.ok(m.writes.every(([name]) => /^L:(?:1:)?Lovis_Eng[12]_(?:Audio_|Backfire_Sound|Sputter_Sound|Knock_Sound)/i.test(name)));
        assert.deepEqual(m.events, []);
    }
});

test("startup sputter stops on combustion loss and requires a fresh continuous full-start interval", () => {
    for (const id of [1, 2]) {
        const code = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", id));
        const m = new StrictRpnMachine({"E:SIMULATION TIME":100, "A:MOTION SIMULATION":1,
            "L:Lovis_Persistence_Ready":2, [`A:GENERAL ENG RPM:${id}`]:600,
            [`A:GENERAL ENG STARTER ACTIVE:${id}`]:1,
            [`A:GENERAL ENG COMBUSTION:${id}`]:1, [`L:DUCKWORKS_MIXTURE${id}_SET`]:0.85});
        const tick = () => { m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 0.1); m.execute(code); assert.deepEqual(m.stack, []); };
        for (let i=0; i<12; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 0); tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0);
        assert.equal(m.get(`L:1:Lovis_Eng${id}_Audio_Stable_Seconds`), 0);
        m.set(`A:GENERAL ENG COMBUSTION:${id}`, 1);
        for (let i=0; i<12; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 1);
        for (let i=0; i<10; i++) tick();
        assert.equal(m.get(`L:Lovis_Eng${id}_Sputter_Sound`), 0);
        assert.equal(m.get(`L:1:Lovis_Eng${id}_Audio_Full_Start`), 1);
        assert.deepEqual(m.events, []);
    }
});

test("engine knock follows per-engine severe wear, running state and failure-effect gates", () => {
    for (const id of [1, 2]) {
        const code = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", id));
        const m = new StrictRpnMachine({"E:SIMULATION TIME":100, "A:MOTION SIMULATION":1,
            "L:Lovis_Persistence_Ready":2, "L:Lovis_FaultEffects_Engines_Enabled":1,
            [`A:GENERAL ENG RPM:${id}`]:1000, [`A:GENERAL ENG COMBUSTION:${id}`]:1,
            [`L:Lovis_Wear_Eng${id}_Health`]:26});
        const tick = time => { m.set("E:SIMULATION TIME", time); m.execute(code); assert.deepEqual(m.stack, []); };
        const knock = () => m.get(`L:Lovis_Eng${id}_Knock_Sound`);
        tick(100.1); tick(100.2);
        assert.equal(knock(), 0);
        m.set(`L:Lovis_Wear_Eng${id}_Health`, 25);
        tick(100.3); assert.equal(knock(), 1);
        for (let i=0; i<41; i++) tick(m.get("E:SIMULATION TIME") + 0.1);
        assert.equal(knock(), 0);
        for (let i=0; i<40; i++) tick(m.get("E:SIMULATION TIME") + 0.1);
        assert.equal(knock(), 1);
        assert.equal(m.get(`L:Lovis_Eng${3-id}_Knock_Sound`), 0);
        m.set(`L:Lovis_Wear_Eng${id}_Health`, 20);
        for (let i=0; i<41; i++) tick(m.get("E:SIMULATION TIME") + 0.1);
        assert.equal(knock(), 1);
        for (const [name, disabled, enabled] of [
            ["L:Lovis_FailureEffects_Disabled", 1, 0],
            ["L:Lovis_FailureEffects_Freeze", 1, 0],
            ["L:Lovis_FaultEffects_Engines_Enabled", 0, 1],
            [`A:GENERAL ENG COMBUSTION:${id}`, 0, 1],
            [`A:GENERAL ENG RPM:${id}`, 0, 1000],
            [`L:Lovis_Wear_Eng${id}_Health`, 0, 20],
            ["A:IS SLEW ACTIVE", 1, 0],
            ["A:MOTION SIMULATION", 0, 1],
            ["L:Lovis_Persistence_Ready", 0, 2]
        ]) {
            m.set(name, disabled); tick(m.get("E:SIMULATION TIME") + 0.1);
            assert.equal(knock(), 0, name);
            m.set(name, enabled); tick(m.get("E:SIMULATION TIME") + 0.1);
            assert.equal(knock(), 1, name);
        }
        m.set(`L:Lovis_Wear_Eng${id}_Health`, 26);
        tick(m.get("E:SIMULATION TIME") + 0.1); assert.equal(knock(), 0);
        assert.deepEqual(m.events, []);
    }
});

test("engine afterfire requires a rapid throttle reduction and obeys cooldown", () => {
    const code = parseStrictRpn(templateCode("Lovis_Engine_Audio_V1", 1));
    const m = new StrictRpnMachine({"E:SIMULATION TIME":10, "A:MOTION SIMULATION":1,
        "L:Lovis_Persistence_Ready":2, "A:GENERAL ENG RPM:1":1000,
        "A:GENERAL ENG COMBUSTION:1":1, "L:DUCKWORKS_THROTTLE1_SET":0.8});
    const tick = () => { m.set("E:SIMULATION TIME", m.get("E:SIMULATION TIME") + 0.1); m.execute(code); };
    tick(); tick();
    m.set("L:DUCKWORKS_THROTTLE1_SET", 0.45); tick();
    assert.equal(m.get("L:Lovis_Eng1_Backfire_Sound"), 1);
    for (let i=0; i<10; i++) tick();
    m.set("L:DUCKWORKS_THROTTLE1_SET", 0.8); tick();
    m.set("L:DUCKWORKS_THROTTLE1_SET", 0.4); tick();
    assert.equal(m.get("L:Lovis_Eng1_Backfire_Sound"), 0);
    m.set("A:IS SLEW ACTIVE", 1); tick();
    assert.equal(m.get("L:Lovis_Eng1_Sputter_Sound"), 0);
});

test("sputter WAV preparation downmixes, limits level and fades loop boundaries", () => {
    const {prepareSputterWaves} = require("../tools/Build-EngineAudio.cjs");
    const frames = 2000, rate = 48000, input = Buffer.alloc(44 + frames * 4);
    input.write("RIFF", 0); input.writeUInt32LE(input.length - 8, 4); input.write("WAVEfmt ", 8);
    input.writeUInt32LE(16, 16); input.writeUInt16LE(1, 20); input.writeUInt16LE(2, 22);
    input.writeUInt32LE(rate, 24); input.writeUInt32LE(rate * 4, 28);
    input.writeUInt16LE(4, 32); input.writeUInt16LE(16, 34);
    input.write("data", 36); input.writeUInt32LE(frames * 4, 40);
    for (let frame = 0; frame < frames; frame++) {
        input.writeInt16LE(30000, 44 + frame * 4);
        input.writeInt16LE(10000, 46 + frame * 4);
    }
    const {outside, inside} = prepareSputterWaves(input);
    assert.equal(outside.readUInt16LE(22), 1);
    assert.equal(outside.length, 44 + frames * 2);
    assert.equal(outside.readInt16LE(44), 0);
    assert.equal(outside.readInt16LE(outside.length - 2), 0);
    assert.equal(inside.readInt16LE(44), 0);
    assert.equal(inside.readInt16LE(inside.length - 2), 0);
    assert.equal(outside.readInt16LE(44 + 500 * 2), 8000);
    assert.ok(inside.readInt16LE(44 + 500 * 2) > 0);
});

test("maintenance-only generation preserves package sound configuration", () => {
    const soundPath=path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml");
    const filename=path.join(root,"tools","Build-MaintenancePackage.cjs");
    const writes=[];
    const filesystem={...fs,mkdirSync:()=>{},
        writeFileSync:(name)=>writes.push(name)};
    const localRequire=require("node:module").createRequire(filename);
    const execute=require("node:vm").runInNewContext(
        require("node:module").wrap(fs.readFileSync(filename,"utf8")),
        {Buffer,process:{...process,argv:[process.execPath,filename,"--maintenance-only"]},
            console:{log:()=>{}}});
    execute({},name=>name==="node:fs"?filesystem:localRequire(name),
        {exports:{}},filename,path.dirname(filename));
    assert.equal(writes.includes(soundPath),false,"Maintenance builds must not rewrite audio");
    assert.ok(writes.includes(path.join(root,"html_ui","Pages","VCockpit","Instruments",
        "LovisDC3","LovisPersistence.js")),"Maintenance runtime is generated");
});

test("engine WAV integration preserves existing sound events and separates engine viewpoints", () => {
    const soundPath = path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml");
    const xml = fs.readFileSync(soundPath, "utf8"), builder = require("../tools/Build-EngineAudio.cjs");
    assert.equal(builder.integrateEngineAudio(xml), xml);
    assert.throws(() => builder.integrateEngineAudio(xml.replace("</SimVarSounds>",
        '<Sound WwiseEvent="custom_sound_12"></Sound></SimVarSounds>')), /slots already occupied/);
    const sounds = (xml.match(/<Sound\b[^>]*>[\s\S]*?<\/Sound>/g) || []).filter(s => s.includes('FileName="LovisEngine'));
    assert.equal(sounds.length, 12);
    assert.equal(new Set(sounds.map(s => s.match(/WwiseEvent="([^"]+)"/)[1])).size, 12);
    for (const engine of [1, 2]) for (const kind of ["Backfire", "Sputter", "Knock"]) {
        const pair = sounds.filter(s => s.includes(`LocalVar="Lovis_Eng${engine}_${kind}_Sound"`));
        assert.equal(pair.length, 2);
        assert.ok(pair.some(s => s.includes('ViewPoint="Inside"')));
        assert.ok(pair.some(s => s.includes('ViewPoint="Outside"')));
        assert.ok(pair.every(s => s.includes(`Continuous="${kind !== "Backfire"}"`)));
        if (kind === "Sputter") assert.ok(pair.every(s => s.includes('FadeOutTime="1.0"')));
    }
    for (const kind of ["Backfire", "Sputter", "Knock"]) {
        const outside = fs.readFileSync(path.join(path.dirname(soundPath), `LovisEngine${kind}.wav`));
        const inside = fs.readFileSync(path.join(path.dirname(soundPath), `LovisEngine${kind}Inside.wav`));
        assert.equal(outside.readUInt16LE(22), 1);
        assert.equal(outside.readUInt16LE(34), 16);
        assert.equal(inside.length, outside.length);
        const previous = require("../tools/Build-TireSounds.cjs").prepareWave(outside,
            {inside: true, loop: kind !== "Backfire"});
        for (let offset = 44; offset < inside.length; offset += 2)
            assert.equal(inside.readInt16LE(offset), previous.readInt16LE(offset) * 3);
    }
});

test("backfire emitters gain 20-30 percent without changing other sound settings", () => {
    const soundPath = path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml");
    const xml = fs.readFileSync(soundPath, "utf8").replace(/\r\n/g, "\n");
    const pattern = /<Sound\b[^>]*FileName="LovisEngineBackfire(?:Inside)?"[^>]*>[\s\S]*?<\/Sound>/g;
    const backfires = xml.match(pattern) || [];
    assert.equal(backfires.length, 4);
    for (const sound of backfires) {
        const output = Number(sound.match(/<Point SimValue="1" Output="([^"]+)"/)[1]);
        assert.ok(output / 75 >= 1.2 && output / 75 <= 1.3);
        assert.ok(output <= 100);
        assert.ok(sound.includes('<Point SimValue="0" Output="0"/>'));
    }
    const legacy = xml.replace(pattern, sound => sound.replace(
        /(<Point SimValue="1" Output=")[^"]+/, (_, prefix) => prefix + "75"));
    assert.equal(require("../tools/Build-EngineAudio.cjs").integrateEngineAudio(legacy), xml);
});

test("tire WAV integration preserves other sounds and uses spatial one-shots plus quiet rolling loops",()=>{
    const soundPath=path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml");
    const xml=fs.readFileSync(soundPath,"utf8"),builder=require("../tools/Build-TireSounds.cjs");
    const candidate=builder.integrateTireSounds(xml);
    const blocks=text=>text.match(/<Sound\b[^>]*>[\s\S]*?<\/Sound>/g)||[];
    assert.deepEqual(blocks(candidate).filter(b=>!b.includes('FileName="LovisTire')),
        blocks(xml).filter(b=>!b.includes('FileName="LovisTire')));
    assert.equal(builder.integrateTireSounds(candidate),candidate);
    const tires=blocks(candidate).filter(b=>b.includes('FileName="LovisTire'));
    assert.equal(tires.length,14);
    assert.equal(new Set(tires.map(b=>b.match(/WwiseEvent="([^"]+)"/)[1])).size,14);
    assert.equal(tires.filter(b=>b.includes('Continuous="false"')).length,8);
    assert.equal(tires.filter(b=>b.includes('Continuous="true"')).length,6);
    assert.ok(tires.every(b=>b.includes('WwiseData="false"')&&!b.includes("<WwiseRTPC")));
    const previews=tires.filter(b=>/WwiseEvent="custom_misc_sound_0[78]"/.test(b));
    assert.equal(previews.length,2);
    assert.ok(previews.every(b=>b.includes('LocalVar="Lovis_Test_Tire_Blowout_Pulse"')&&
        b.includes('<Requires SimVar="SIM ON GROUND" Units="BOOLEAN"><Range LowerBound="1"/></Requires>')&&
        b.includes('<Requires SimVar="BRAKE PARKING INDICATOR" Units="BOOLEAN"><Range LowerBound="1"/></Requires>')&&
        b.includes('<Requires SimVar="GROUND VELOCITY" Units="KNOTS"><Range LowerBound="0" UpperBound="0.5"/></Requires>')));
    assert.ok(previews.some(b=>b.includes('FileName="LovisTireBlow"')&&b.includes('ViewPoint="Outside"')));
    assert.ok(previews.some(b=>b.includes('FileName="LovisTireBlowInside"')&&b.includes('ViewPoint="Inside"')));
    for(const kind of ["Blow","Flat"]) {
        const outside=fs.readFileSync(path.join(path.dirname(soundPath),"LovisTire"+kind+".wav"));
        const inside=fs.readFileSync(path.join(path.dirname(soundPath),"LovisTire"+kind+"Inside.wav"));
        assert.equal(outside.readUInt16LE(22),1);assert.equal(outside.readUInt16LE(34),16);
        assert.equal(inside.length,outside.length);
        const energy=wav=>{
            let sum=0;for(let offset=44;offset<wav.length;offset+=2)sum+=wav.readInt16LE(offset)**2;return sum;
        };
        assert.ok(energy(inside)<=energy(outside)*0.063,"Cabin audio must be at least 12 dB below its exterior source");
        if(kind==="Flat") {
            assert.equal(outside.readInt16LE(44),0);assert.equal(outside.readInt16LE(outside.length-2),0);
        }
    }
});

test("tailwheel shimmy audio follows condition and simulated time without changing handling or records", () => {
    const {values,instrument}=fixture();
    for(const [name,value] of [["A:MOTION SIMULATION",1],["A:SIM ON GROUND",1],
        ["A:CONTACT POINT COMPRESSION:0",0.3],["A:GROUND VELOCITY",15],
        ["L:Lovis_Tire_Tail_Health",25]]) values.set(name,value);
    const before=new Map(values);
    instrument.updateTailwheelShimmy(0.1,true);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Status"),6);
    assert.ok(values.get("L:Lovis_Tailwheel_Shimmy_Intensity")>0);
    const pulses=new Set();
    for(let i=0;i<20;i++) {
        instrument.updateTailwheelShimmy(0.05,true);
        pulses.add(values.get("L:Lovis_Tailwheel_Shimmy_Pulse"));
    }
    assert.equal(pulses.size,2,"Rattle must pulse rather than remain continuously active");
    for(const [name,value] of before) assert.equal(values.get(name),value,name);
    assert.ok([...values.keys()].filter(name=>!before.has(name))
        .every(name=>name.startsWith("L:Lovis_Tailwheel_Shimmy_")));
    instrument.updateTailwheelShimmy(0,true);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Status"),1);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Active"),0);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Pulse"),0);
});

test("tailwheel shimmy audio is suppressed when healthy, locked, unloaded, slow or not admitted", () => {
    for(const [changes,ready,variant,status] of [
        [[],true,"classic",5],
        [[["L:Lovis_Tire_Tail_Psi",30]],true,"classic",6],
        [[["A:TAILWHEEL LOCK ON",1]],true,"classic",3],
        [[["A:SIM ON GROUND",0]],true,"classic",2],
        [[["A:CONTACT POINT COMPRESSION:0",0.05]],true,"classic",2],
        [[["A:IS SLEW ACTIVE",1]],true,"classic",2],
        [[["A:GROUND VELOCITY",5]],true,"classic",4],
        [[["A:MOTION SIMULATION",0]],true,"classic",1],
        [[],false,"classic",0], [[],true,"retrofit",0]
    ]) {
        const {values,instrument}=fixture();
        for(const [name,value] of [["A:MOTION SIMULATION",1],["A:SIM ON GROUND",1],
            ["A:CONTACT POINT COMPRESSION:0",0.3],["A:GROUND VELOCITY",15],...changes])
            values.set(name,value);
        instrument.aircraftVariant=variant;
        instrument.updateTailwheelShimmy(1,ready);
        assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Status"),status);
        assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Active"),+(status===6));
    }
    const {values,instrument}=fixture();
    for(const [name,value] of [["A:MOTION SIMULATION",1],["A:SIM ON GROUND",1],
        ["A:CONTACT POINT COMPRESSION:0",0.3],["A:GROUND VELOCITY",15],
        ["L:Lovis_Tire_Tail_Health",NaN]]) values.set(name,value);
    instrument._automaticOwner.get=name=>values.get(/^(?:L|A|E):/.test(name)?name:"A:"+name);
    values.set("A:IS SLEW ACTIVE",0);values.set("A:TAILWHEEL LOCK ON",0);
    assert.throws(()=>instrument.updateTailwheelShimmy(1,true),/invalid_tailwheel_shimmy_input/);
    assert.throws(()=>instrument.updateTailwheelShimmy(3,true),/invalid_tailwheel_shimmy_frame/);
});

test("physical shimmy sends a heartbeat without generating yaw in the maintenance frame", () => {
    const {values,instrument}=fixture();
    for(const [name,value] of [["A:MOTION SIMULATION",1],["A:SIM ON GROUND",1],
        ["A:CONTACT POINT COMPRESSION:0",0.3],["A:GROUND VELOCITY",15],["L:Lovis_Tire_Tail_Health",25]])
        values.set(name,value);
    instrument.updateTailwheelShimmy(0.05,true);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Yaw_Request"),0);
    values.set("L:Lovis_Tailwheel_Shimmy_Physical_Enabled",1);
    instrument.updateTailwheelShimmy(0.2,true);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Active"),1);
    assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Yaw_Request"),0);
    assert.equal(instrument.tailwheelShimmy.physicalRequested,true);
    for(const [dt,changes,ready] of [[0,[],true],[0.1,[],true],[0.05,[["A:TAILWHEEL LOCK ON",1]],true],[0.05,[],false]]) {
        for(const [name,value] of changes)values.set(name,value);
        instrument.updateTailwheelShimmy(dt,ready);
        assert.equal(values.get("L:Lovis_Tailwheel_Shimmy_Yaw_Request"),0);
    }
});

test("cockpit insulation boost preserves the original engine sound presets", () => {
    const sound=fs.readFileSync(path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml"),"utf8");
    assert.match(sound,/<Parameter Name="Insulation_ExitClosed" Value="-6"\/>/);
    assert.match(sound,/<Parameter Name="Insulation_ExitOpen" Value="0"\/>/);
    const presets=sound.match(/<EngineSoundPresets>([\s\S]*?)<\/EngineSoundPresets>/)[1];
    const blocks=presets.match(/<Sound\b[^>]*>[\s\S]*?<\/Sound>/g);
    for(const engine of [1,2]) {
        for(const suffix of ["int","ext","ext_exhaust"])
            assert.equal(blocks.filter(block=>block.includes(`EngineIndex="${engine}"`) &&
                block.includes('WwiseEvent="Combustion"') && block.includes(`CustomSuffix="${suffix}"`)).length,1);
    }
});

test("shimmy sound reuses the stock rattle without doubling normal rolling noise or modifying heater sounds", () => {
    const {integrateShimmySound}=require("../tools/Build-PreheaterSound.cjs");
    const source=fs.readFileSync(path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml"),"utf8");
    const result=integrateShimmySound(source);
    assert.equal(integrateShimmySound(result),result);
    const blocks=text=>text.match(/<Sound\b[^>]*>[\s\S]*?<\/Sound>/g);
    const heater=text=>blocks(text).filter(block=>block.includes('FileName="LovisPreheaterEngine'));
    assert.deepEqual(heater(result),heater(source));
    const rattle=blocks(result).filter(block=>block.includes('WwiseEvent="landing_gear_structural_rattle"'));
    assert.equal(rattle.length,2);
    const cue=rattle.find(block=>block.includes('LocalVar="Lovis_Tailwheel_Shimmy_Pulse"'));
    const stock=rattle.find(block=>block!==cue);
    assert.match(stock,/<Requires LocalVar="Lovis_Tailwheel_Shimmy_Active"><Range UpperBound="0"\/>/);
    for(const name of ["Lovis_Persistence_Ready","SIM ON GROUND","MOTION SIMULATION",
        "GROUND VELOCITY","CONTACT POINT COMPRESSION","TAILWHEEL LOCK ON","IS SLEW ACTIVE"])
        assert.ok(cue.includes('"'+name+'"'),name);
    assert.match(cue,/ViewPoint="Inside"/);
    assert.throws(()=>integrateShimmySound("<SimVarSounds/>"),/Expected one stock/);
});

function preheatFixture(withoutPromiseFinally = false, options = {}) {
    const values = new Map([
        ["TITLE", "LoVis test aircraft"], ["L:Lovis_Persistence_Ready", 2], ["SIM ON GROUND", 1],
        ["BRAKE PARKING INDICATOR", 1], ["MOTION SIMULATION", 1],
        ["GEAR LEFT POSITION", 100], ["GEAR RIGHT POSITION", 100],
        ["GENERAL ENG OIL TEMPERATURE:1", -10], ["RECIP ENG CYLINDER HEAD TEMPERATURE:1", -5],
        ["GENERAL ENG OIL TEMPERATURE:2", 40], ["RECIP ENG CYLINDER HEAD TEMPERATURE:2", 10]
    ]);
    const writes = [], errors = [];
    const storage = options.storage || new Map();
    let Instrument, failName, afterWrite;
    vm.runInNewContext((withoutPromiseFinally ? "Promise.prototype.finally = undefined;\n" : "") + persistence, {
        BaseInstrument: class {},
        window: { localStorage: {
            getItem: key => storage.has(key) ? storage.get(key) : null,
            setItem: (key, value) => {
                if (options.refuseStorage) throw new Error("storage_refused");
                storage.set(key, value);
            }
        } },
        Math: Object.assign(Object.create(Math), { random: options.random || Math.random }),
        console: { error: (...args) => errors.push(args) },
        registerInstrument: (_name, constructor) => { Instrument = constructor; },
        SimVar: {
            GetSimVarValue: name => values.has(name) ? values.get(name) : 0,
            SetSimVarValue: async (name, unit, value) => {
                if (name === failName) throw new Error("write_refused");
                writes.push([name, unit, value]);
                values.set(name, value);
                if (afterWrite) afterWrite(name);
            }
        }
    });
    const instrument = new Instrument();
    instrument.failureEffectsPhase = "ready";
    instrument.aircraftVariant = options.variant || "retrofit";
    return { values, writes, errors, instrument, storage,
        fail: name => { failName = name; }, after: callback => { afterWrite = callback; } };
}

test("safety devices are published only after initialization completes", async () => {
    const f = preheatFixture();
    const observed = [];
    f.after(() => observed.push(f.instrument.gustLocks));
    await f.instrument.runGustLocks();
    assert.ok(observed.length > 0);
    assert.ok(observed.every(state => state === null));
    assert.equal(f.instrument.gustLocks.Oil_Pans.installed, 0);
    assert.equal(f.instrument.gustLocks.Engine_Covers.installed, 0);
});

test("classic engine covers migrate removed, gate preheat, persist and cannot be removed while connected", async () => {
    const f = preheatFixture(false, { variant: "classic" });
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Engine_Covers_Installed"), 0);
    const key="LOVIS_SAFETY_DEVICES_V1_LoVis%20test%20aircraft";
    const legacy=JSON.parse(f.storage.get(key));
    delete legacy.devices.Engine_Covers;
    f.storage.set(key,JSON.stringify(legacy));
    const migrated=preheatFixture(false,{variant:"classic",storage:f.storage});
    await migrated.instrument.runGustLocks();
    assert.equal(migrated.values.get("L:Lovis_Engine_Covers_Installed"),0);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    assert.equal(f.values.get("L:Lovis_Preheat_Connected"), 0);
    assert.equal(f.values.get("L:Lovis_Preheat_Status"), 4);
    f.values.set("L:Lovis_Engine_Covers_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Engine_Covers_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Preheat_Connected"), 0);
    f.values.set("L:Lovis_Preheat_Request", 2);
    await f.instrument.runPreheat(1);
    assert.equal(f.values.get("L:Lovis_Preheat_Connected"), 1);
    f.values.set("L:Lovis_Engine_Covers_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Engine_Covers_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Engine_Covers_Status"), -1);
    f.values.set("L:Lovis_Preheat_Request", 4);
    await f.instrument.runPreheat(0);
    assert.equal(f.values.get("L:Lovis_Engine_Covers_Installed"), 1);
    const reload = preheatFixture(false, { variant: "classic", storage: f.storage });
    await reload.instrument.runGustLocks();
    assert.equal(reload.values.get("L:Lovis_Engine_Covers_Installed"), 1);
    reload.values.set("L:Lovis_Engine_Covers_Request", 2);
    await reload.instrument.runGustLocks();
    assert.equal(reload.values.get("L:Lovis_Engine_Covers_Installed"), 0);
});

function parkingFixture(storage) {
    const f=preheatFixture(false,{storage});
    for(const [name,value] of [["PLANE LATITUDE",40],["PLANE LONGITUDE",-80],
        ["PLANE ALTITUDE",1200],["PLANE PITCH DEGREES",-11],["PLANE BANK DEGREES",0],
        ["PLANE HEADING DEGREES TRUE",359]])f.values.set(name,value);
    const owner={pending:false,phase:"ready"},requests=[];
    f.instrument._automaticOwner={owner,rpc:async (operation,body)=>{
        assert.equal(owner.pending,true,"claim the owner before awaiting acknowledgement");
        requests.push([operation,body]);
    }};
    return Object.assign(f,{owner,requests});
}

function setParkingRequestStamp(values,savedAt) {
    values.set("L:Lovis_Parking_RequestedStampHi",Math.floor(savedAt/1000000));
    values.set("L:Lovis_Parking_RequestedStampLo",savedAt%1000000);
}

test("parking automatically saves shutdown positions without replacing them merely on reload elsewhere", async () => {
    const f=parkingFixture();
    for(let i=0;i<6;i++)await f.instrument.runParking(1);
    const key="LOVIS_PARKING_V1_"+encodeURIComponent("LoVis test aircraft"),saved=f.storage.get(key);
    assert.ok(saved);
    const savedState=JSON.parse(saved);
    assert.equal(savedState.latitude,40);
    assert.equal(f.values.get("L:Lovis_Parking_StampHi"),Math.floor(savedState.savedAt/1000000));
    assert.equal(f.values.get("L:Lovis_Parking_StampLo"),savedState.savedAt%1000000);
    assert.ok(f.values.get("L:Lovis_Parking_StampHi")<=16777216);
    assert.ok(f.values.get("L:Lovis_Parking_StampLo")<1000000);
    const reload=parkingFixture(f.storage);
    reload.values.set("PLANE LATITUDE",51);
    for(let i=0;i<10;i++)await reload.instrument.runParking(1);
    assert.equal(f.storage.get(key),saved,"a new spawn must not overwrite the return destination");
    reload.values.set("SIM ON GROUND",0);
    await reload.instrument.runParking(1);
    reload.values.set("SIM ON GROUND",1);
    reload.values.set("PLANE LATITUDE",52);
    for(let i=0;i<6;i++)await reload.instrument.runParking(1);
    assert.equal(JSON.parse(f.storage.get(key)).latitude,52,"the next flight's shutdown replaces the spot");
    assert.equal(f.requests.length+reload.requests.length,0,"saving must never reposition");
});

test("parking return uses one native dispatch, survives scenery wait and verifies placement before success", async () => {
    const f=parkingFixture();
    for(let i=0;i<6;i++)await f.instrument.runParking(1);
    const saved=[...f.storage.values()][0];
    f.values.set("PLANE LATITUDE",51);
    setParkingRequestStamp(f.values,JSON.parse(saved).savedAt);
    f.values.set("L:Lovis_Parking_Request",1);
    f.owner.pending=true;
    await f.instrument.runParking(1);
    assert.equal(f.requests.length,0);
    assert.equal(f.values.get("L:Lovis_Parking_Request"),1,"busy maintenance must defer, not lose the request");
    f.owner.pending=false;
    await f.instrument.runParking(1);
    assert.equal(f.requests.length,1);
    assert.equal(f.requests[0][0],"parking_return");
    assert.equal(f.requests[0][1].position.latitude,40);
    assert.equal(f.values.get("L:Lovis_Parking_Status"),2,"dispatch is not placement success");
    for(let i=0;i<8;i++)await f.instrument.runParking(1);
    assert.equal(f.values.get("L:Lovis_Parking_Status"),2);
    assert.equal([...f.storage.values()][0],saved);
    f.values.set("PLANE LATITUDE",40);
    f.values.set("PLANE HEADING DEGREES TRUE",1);
    for(let i=0;i<6;i++)await f.instrument.runParking(1);
    assert.equal(f.values.get("L:Lovis_Parking_Status"),3);
    assert.equal(f.requests.length,1);
    assert.equal(f.owner.pending,false);
});

test("parking refuses unsafe or stale returns and surfaces invalid storage without overwriting it", async () => {
    for(const [name,value] of [["SIM ON GROUND",0],["BRAKE PARKING INDICATOR",0],
        ["MOTION SIMULATION",0],["IS SLEW ACTIVE",1],["GROUND VELOCITY",0.5],
        ["GENERAL ENG RPM:1",1],["GENERAL ENG STARTER ACTIVE:2",1],["GEAR LEFT POSITION",0],
        ["L:Lovis_Parking_RequestedStampLo",-1]]) {
        const f=parkingFixture();
        for(let i=0;i<6;i++)await f.instrument.runParking(1);
        const saved=[...f.storage.values()][0];
        setParkingRequestStamp(f.values,JSON.parse(saved).savedAt);
        f.values.set("L:Lovis_Parking_Request",1);
        f.values.set(name,value);
        await f.instrument.runParking(1);
        assert.equal(f.requests.length,0,name);
        assert.equal([...f.storage.values()][0],saved,name);
    }
    const storage=new Map([["LOVIS_PARKING_V1_"+encodeURIComponent("LoVis test aircraft"),"{broken"]]);
    const bad=parkingFixture(storage);
    await bad.instrument.runParking(1);
    assert.equal(bad.values.get("L:Lovis_Parking_Status"),5);
    assert.equal([...storage.values()][0],"{broken");
    assert.ok(bad.errors.length);
});

test("parking tracks an airborne load and genuine ground travel without overwriting a fresh spawn", async () => {
    const seed=parkingFixture();
    for(let i=0;i<6;i++)await seed.instrument.runParking(1);
    const airborne=parkingFixture(seed.storage);
    airborne.values.set("SIM ON GROUND",0);
    airborne.values.set("PLANE BANK DEGREES",45);
    await airborne.instrument.runParking(1);
    assert.equal(airborne.instrument.parking.departed,true);
    airborne.values.set("SIM ON GROUND",1);
    airborne.values.set("PLANE BANK DEGREES",0);
    airborne.values.set("PLANE LATITUDE",41);
    for(let i=0;i<6;i++)await airborne.instrument.runParking(1);
    assert.equal(JSON.parse([...seed.storage.values()][0]).latitude,41);
    const taxi=parkingFixture(seed.storage);
    for(let i=0;i<8;i++)await taxi.instrument.runParking(1);
    assert.equal(JSON.parse([...seed.storage.values()][0]).latitude,41);
    taxi.values.set("GROUND VELOCITY",5);
    taxi.values.set("PLANE LATITUDE",40.001);
    await taxi.instrument.runParking(1);
    taxi.values.set("GROUND VELOCITY",0);
    for(let i=0;i<6;i++)await taxi.instrument.runParking(1);
    assert.equal(JSON.parse([...seed.storage.values()][0]).latitude,40.001);
});

test("parking holds maintenance during placement, rejects wrong elevation, and never retries a timeout", async () => {
    const f=parkingFixture();
    for(let i=0;i<6;i++)await f.instrument.runParking(1);
    setParkingRequestStamp(f.values,JSON.parse([...f.storage.values()][0]).savedAt);
    f.values.set("L:Lovis_Parking_Request",1);
    await f.instrument.runParking(1);
    assert.equal(f.owner.pending,true);
    f.values.set("PLANE ALTITUDE",1250);
    for(let i=0;i<12;i++)await f.instrument.runParking(1);
    assert.equal(f.values.get("L:Lovis_Parking_Status"),2,"near coordinates at wrong elevation is not arrival");
    f.instrument.parking.returning.expires=Date.now()-1;
    await f.instrument.runParking(1);
    assert.equal(f.values.get("L:Lovis_Parking_Status"),5);
    assert.equal(f.owner.pending,false);
    assert.equal(f.instrument.parkingFailed,true);
    f.instrument.updateParking(1);
    assert.equal(f.requests.length,1,"unknown relocation must never be repeated automatically");
    assert.ok(f.errors.length);
});

test("CART preference persists and random result changes only on load and landing", async () => {
    const draws = [0.2, 0.8, 0.1];
    let count = 0;
    const f = preheatFixture(false, { random: () => draws[count++] });
    await f.instrument.runCartAvailability();
    assert.equal(f.values.get("L:Lovis_Cart_Mode"), 0);
    assert.equal(f.values.get("L:Lovis_Cart_Unavailable"), 0);
    f.values.set("L:Lovis_Cart_Request", 3);
    await f.instrument.runCartAvailability();
    assert.equal(f.storage.get("LOVIS_CART_AVAILABILITY_MODE"), "2");
    assert.equal(f.values.get("L:Lovis_Cart_Receipt"), 1);
    assert.equal(f.values.get("L:Lovis_Cart_Unavailable"), 0);
    f.values.set("L:Lovis_Cart_Request", 1);
    await f.instrument.runCartAvailability();
    f.values.set("L:Lovis_Cart_Request", 3);
    await f.instrument.runCartAvailability();
    assert.equal(count, 1, "changing modes does not redraw the visit");
    f.values.set("SIM ON GROUND", 0);
    await f.instrument.runCartAvailability();
    f.values.set("SIM ON GROUND", 1);
    await f.instrument.runCartAvailability();
    assert.equal(f.values.get("L:Lovis_Cart_Unavailable"), 1);
    await f.instrument.runCartAvailability();
    assert.equal(count, 2, "parking does not redraw");
    const reload = preheatFixture(false, { storage: f.storage, random: () => draws[count++] });
    await reload.instrument.runCartAvailability();
    assert.equal(reload.values.get("L:Lovis_Cart_Mode"), 2);
    assert.equal(reload.values.get("L:Lovis_Cart_Unavailable"), 0);
    assert.equal(count, 3);
    reload.values.set("L:Lovis_Cart_Request", 2);
    await reload.instrument.runCartAvailability();
    const unavailableReload = preheatFixture(false, { storage: f.storage });
    await unavailableReload.instrument.runCartAvailability();
    assert.equal(unavailableReload.values.get("L:Lovis_Cart_Mode"), 1);
    assert.equal(unavailableReload.values.get("L:Lovis_Cart_Unavailable"), 1);
});

test("pan requests defer to the Driver owner and checkpoint the old placement before changes", async () => {
    const f = preheatFixture(), placements = [];
    await f.instrument.runGustLocks();
    const owner = {pending:true,parkedCheckpoint:async () => {
        placements.push(f.values.get("L:Lovis_Oil_Pans_Installed"));
    }};
    f.instrument._automaticOwner = {owner};
    f.values.set("L:Lovis_Oil_Pans_Request",1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Request"),1);
    assert.deepEqual(placements,[]);
    owner.pending = false;
    await f.instrument.runGustLocks();
    assert.deepEqual(placements,[0]);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"),1);
    f.values.set("L:Lovis_Oil_Pans_Request",2);
    await f.instrument.runGustLocks();
    assert.deepEqual(placements,[0,1]);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"),0);
});

test("pan requests reserve the accounting checkpoint before yielding to a new owner frame", async () => {
    const f=preheatFixture(), checkpoints=[], framePlacements=[];
    await f.instrument.runGustLocks();
    const owner={pending:false,parkedCheckpoint:async function() {
        if(this.pending) throw new Error("parked_owner_busy");
        this.pending=true;
        checkpoints.push(f.instrument.gustLocks.Oil_Pans.installed);
        await Promise.resolve();
        this.pending=false;
    }};
    f.instrument._automaticOwner={owner};
    f.after(name=>{
        if(name==="L:Lovis_Oil_Pans_Request") {
            framePlacements.push(f.instrument.gustLocks.Oil_Pans.installed);
            owner.pending=true;
        }
    });
    for(const request of [1,2]) {
        owner.pending=false;
        f.values.set("L:Lovis_Oil_Pans_Request",request);
        await f.instrument.runGustLocks();
        assert.equal(f.instrument.gustLocksFailed,false);
        assert.equal(f.values.get("L:Lovis_Oil_Pans_Status"),1);
        assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"),request===1?1:0);
    }
    assert.deepEqual(checkpoints,[0,1],"account the old placement before either change");
    assert.deepEqual(framePlacements,[1,0],"the next frame must see the new placement");
    assert.equal(f.errors.length,0);
});

test("pan requests recheck ground conditions after accounting and before changing placement", async () => {
    const f=preheatFixture();
    await f.instrument.runGustLocks();
    const saved=[...f.storage.entries()];
    f.instrument._automaticOwner={owner:{pending:false,parkedCheckpoint:async ()=>{
        f.values.set("SIM ON GROUND",0);
    }}};
    f.values.set("L:Lovis_Oil_Pans_Request",1);
    await f.instrument.runGustLocks();
    assert.equal(f.instrument.gustLocksFailed,false);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Status"),-1);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"),0);
    assert.deepEqual([...f.storage.entries()],saved);
});

test("safety devices are independent, guarded and remain installed airborne", async () => {
    const f = preheatFixture();
    f.values.set("L:Lovis_Persistence_Ready", 0);
    f.values.set("TITLE", "");
    f.values.set("L:Lovis_Gust_Locks_Installed", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 0, "stale previous-flight state is cleared before load");
    f.values.set("TITLE", "LoVis test aircraft");
    f.values.set("L:Lovis_Persistence_Ready", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Status"), 1);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"), 0, "pans require manual placement");
    f.values.set("L:Lovis_Oil_Pans_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Receipt"), 1);
    f.values.set("GENERAL ENG RPM:1", 600);
    f.values.set("L:Lovis_Oil_Pans_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Status"), -1, "pan removal requires stopped engines");
    f.values.set("L:Lovis_Gust_Locks_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 0, "removal is allowed at a stop with engines running");
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Receipt"), 1);
    f.values.set("L:Lovis_Gust_Locks_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 0);
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Status"), -1, "install requires engines stopped");
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Request"), 0);
    f.values.set("GENERAL ENG RPM:1", 0);
    f.values.set("L:Lovis_Oil_Pans_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"), 0);
    f.values.set("L:Lovis_Gust_Locks_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Receipt"), 3);
    for (const device of ["Pitot_Covers", "Gear_Pins", "Yoke_Bungee"])
        assert.equal(f.values.get("L:Lovis_" + device + "_Installed"), 1);
    f.values.set("L:Lovis_Pitot_Covers_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Pitot_Covers_Installed"), 0);
    assert.equal(f.values.get("L:Lovis_Gear_Pins_Installed"), 1);
    f.values.set("L:Lovis_Oil_Pans_Request", 1);
    await f.instrument.runGustLocks();
    f.values.set("SIM ON GROUND", 0);
    f.values.set("L:Lovis_Oil_Pans_Request", 2);
    for (const device of ["Gust_Locks", "Gear_Pins", "Yoke_Bungee"])
        f.values.set("L:Lovis_" + device + "_Request", 2);
    await f.instrument.runGustLocks();
    for (const device of ["Gust_Locks", "Gear_Pins", "Yoke_Bungee"]) {
        assert.equal(f.values.get("L:Lovis_" + device + "_Installed"), 1, device);
        assert.equal(f.values.get("L:Lovis_" + device + "_Status"), -1, device);
    }
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Oil_Pans_Status"), -1);
    f.values.set("L:Lovis_Pitot_Covers_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Pitot_Covers_Installed"), 0);
    f.values.set("SIM ON GROUND", 1);
    f.values.set("L:Lovis_Gear_Pins_Request", 2);
    await f.instrument.runGustLocks();
    f.values.set("GEAR LEFT POSITION", 50);
    f.values.set("L:Lovis_Gear_Pins_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Gear_Pins_Installed"), 0, "pins cannot be installed unless both gears are down");
    assert.equal(f.values.get("L:Lovis_Gear_Pins_Status"), -1);
    f.values.set("L:Lovis_Yoke_Bungee_Request", 2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Yoke_Bungee_Installed"), 0);
    f.values.set("L:Lovis_Yoke_Bungee_Request", 1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:Lovis_Yoke_Bungee_Installed"), 1);
    assert.equal(f.values.get("L:Lovis_Gust_Locks_Installed"), 1, "bungee action leaves external locks alone");
    const running = preheatFixture();
    running.values.set("GENERAL ENG COMBUSTION:2", 1);
    await running.instrument.runGustLocks();
    assert.equal(running.values.get("L:Lovis_Gust_Locks_Installed"), 0, "a running-engine load starts without locks");
    running.values.set("L:Lovis_Gust_Locks_Request", 7);
    await running.instrument.runGustLocks();
    assert.equal(running.values.get("L:Lovis_Gust_Locks_Status"), 5);
    assert.ok(running.errors.length);
});

test("safety-device placement survives reload and rejected actions do not alter it", async () => {
    const f = preheatFixture();
    await f.instrument.runGustLocks();
    f.values.set("L:Lovis_Gust_Locks_Request", 2);
    f.values.set("L:Lovis_Oil_Pans_Request", 1);
    await f.instrument.runGustLocks();
    const saved = f.storage.get("LOVIS_SAFETY_DEVICES_V1_LoVis%20test%20aircraft");
    const reload = preheatFixture(false, { storage: f.storage });
    reload.values.set("SIM ON GROUND", 0);
    await reload.instrument.runGustLocks();
    assert.equal(reload.values.get("L:Lovis_Gust_Locks_Installed"), 0);
    assert.equal(reload.values.get("L:Lovis_Pitot_Covers_Installed"), 1);
    assert.equal(reload.values.get("L:Lovis_Oil_Pans_Installed"), 1);
    reload.values.set("L:Lovis_Oil_Pans_Request", 2);
    await reload.instrument.runGustLocks();
    assert.equal(f.storage.get("LOVIS_SAFETY_DEVICES_V1_LoVis%20test%20aircraft"), saved);
    assert.equal(reload.values.get("L:Lovis_Oil_Pans_Status"), -1);
    const other = preheatFixture(false, { storage: f.storage });
    other.values.set("TITLE", "Another aircraft");
    await other.instrument.runGustLocks();
    assert.equal(other.values.get("L:Lovis_Gust_Locks_Installed"), 1);
    assert.equal(other.values.get("L:Lovis_Oil_Pans_Installed"), 0);
});

test("safety-device storage failures and invalid saved states are reported", async () => {
    const bad = preheatFixture(false, { storage: new Map([
        ["LOVIS_SAFETY_DEVICES_V1_LoVis%20test%20aircraft", '{"version":1,"devices":{}}']
    ]) });
    await bad.instrument.runGustLocks();
    assert.equal(bad.values.get("L:Lovis_Oil_Pans_Status"), 5);
    assert.ok(bad.errors.length);
    const refused = preheatFixture(false, { refuseStorage: true });
    await refused.instrument.runGustLocks();
    assert.equal(refused.values.get("L:Lovis_Gust_Locks_Status"), 5);
    assert.ok(refused.errors.length);
    const changed = preheatFixture();
    await changed.instrument.runGustLocks();
    changed.values.set("TITLE", "Another aircraft");
    changed.values.set("L:Lovis_Oil_Pans_Request", 1);
    await changed.instrument.runGustLocks();
    assert.equal(changed.values.get("L:Lovis_Oil_Pans_Status"), 5);
    assert.equal(changed.values.get("L:Lovis_Oil_Pans_Installed"), 0);
});

test("cooler plugs migrate removed, persist independently and every safety device refuses airborne removal", async () => {
    const f=preheatFixture();
    await f.instrument.runGustLocks();
    const key="LOVIS_SAFETY_DEVICES_V1_LoVis%20test%20aircraft";
    const legacy=JSON.parse(f.storage.get(key));
    delete legacy.devices.Oil_Cooler_Plug_1;
    delete legacy.devices.Oil_Cooler_Plug_2;
    f.storage.set(key,JSON.stringify(legacy));
    const reload=preheatFixture(false,{storage:f.storage});
    await reload.instrument.runGustLocks();
    for(const id of [1,2])
        assert.equal(reload.values.get("L:Lovis_Oil_Cooler_Plug_"+id+"_Installed"),0);
    const devices=["Gust_Locks","Pitot_Covers","Gear_Pins","Yoke_Bungee","Oil_Pans","Oil_Cooler_Plug_1","Oil_Cooler_Plug_2"];
    for(const device of devices) reload.values.set("L:Lovis_"+device+"_Request",1);
    await reload.instrument.runGustLocks();
    const saved=reload.storage.get(key);
    reload.values.set("SIM ON GROUND",0);
    for(const device of devices) reload.values.set("L:Lovis_"+device+"_Request",2);
    await reload.instrument.runGustLocks();
    for(const device of devices) {
        assert.equal(reload.values.get("L:Lovis_"+device+"_Installed"),1,device);
        assert.equal(reload.values.get("L:Lovis_"+device+"_Status"),-1,device);
    }
    assert.equal(reload.storage.get(key),saved,"rejected removals must not alter stored placement");
    reload.values.set("SIM ON GROUND",1);
    reload.values.set("GENERAL ENG RPM:1",600);
    reload.values.set("L:Lovis_Oil_Cooler_Plug_1_Request",2);
    await reload.instrument.runGustLocks();
    assert.equal(reload.values.get("L:Lovis_Oil_Cooler_Plug_1_Installed"),1);
    reload.values.set("GENERAL ENG RPM:1",0);
    reload.values.set("L:Lovis_Oil_Cooler_Plug_1_Request",2);
    await reload.instrument.runGustLocks();
    assert.equal(reload.values.get("L:Lovis_Oil_Cooler_Plug_1_Installed"),0);
    assert.equal(reload.values.get("L:Lovis_Oil_Cooler_Plug_2_Installed"),1);
});

test("chock-holding brake does not animate the pedals when the parking knob is released",()=>{
    for(const filename of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const xml=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.common",filename),"utf8");
        for(const side of ["LEFT","RIGHT"]) {
            const body=xml.match(new RegExp("<ANIM_NAME>"+side+"_BRAKE</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>"))[1];
            const code=decode(body);
            for(const [knob,input,expected] of [[0,0,0],[0,37,37],[1,0,100],[1,37,100]]) {
                const values=new Map([["L:DUCKWORKS_PARKING_BRAKE_SET",knob],
                    ["A:BRAKE "+side+" POSITION",100],["A:BRAKE "+side+" POSITION EX1",input]]);
                runRpn(code+" (>L:Test_Pedal_Animation, number)",values);
                assert.equal(values.get("L:Test_Pedal_Animation"),expected,filename+" "+side);
            }
        }
    }
});

test("chock-holding brake does not trigger toe-brake sounds",()=>{
    const sound=fs.readFileSync(path.join(root,"SimObjects","Airplanes","douglas-dc3","sound","sound.xml"),"utf8");
    const events=[...sound.matchAll(/<Sound [^>]*WwiseEvent="toe_brake_(?:press_left|press_right|release)"[^>]*>[\s\S]*?<\/Sound>/g)];
    assert.equal(events.length,4);
    for(const event of events) {
        assert.match(event[0],/SimVar="BRAKE (?:LEFT|RIGHT) POSITION EX1"/);
        assert.match(event[0],/<Requires LocalVar="DUCKWORKS_PARKING_BRAKE_SET"/);
    }
});

test("Classic and Retrofit ground-equipment switch controls the combined set on ground",()=>{
    for(const filename of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const xml=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.common",filename),"utf8");
        const input=xml.match(/<UseTemplate Name="AH_modern_switch_template">\s*<NODE_ID>SWITCH_security<\/NODE_ID>[\s\S]*?<\/UseTemplate>/)[0];
        assert.doesNotMatch(input,/<DISABLE_MOUSERECT>/);
        for(const [field,state] of [["ONVAR",1],["OFFVAR",0]]) {
            const inputCode=decode(input.match(new RegExp("<"+field+">([\\s\\S]*?)</"+field+">"))[1]);
            const values=new Map([["A:SIM ON GROUND",0],["L:SWITCH_security",1-state]]);
            runRpn(inputCode,values);
            assert.equal(values.get("L:SWITCH_security"),1-state);
            values.set("A:SIM ON GROUND",1);
            runRpn(inputCode,values);
            assert.equal(values.get("L:SWITCH_security"),state);
        }
    }
});

test("EFB combined equipment requests preserve ground guards",async()=>{
    const f=preheatFixture();
    await f.instrument.runGustLocks();
    f.values.set("L:Lovis_Chocks_Request",1);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:SWITCH_security"),1);
    assert.equal(f.values.get("K:PARKING_BRAKE_SET"),1);
    f.values.set("SIM ON GROUND",0);
    f.values.set("L:Lovis_Chocks_Request",2);
    await f.instrument.runGustLocks();
    assert.equal(f.values.get("L:SWITCH_security"),1);
});

test("CART controller reports storage and SimVar errors", async () => {
    const badPreference = preheatFixture(false, { storage: new Map([["LOVIS_CART_AVAILABILITY_MODE", "bad"]]) });
    await badPreference.instrument.runCartAvailability();
    assert.equal(badPreference.values.get("L:Lovis_Cart_Status"), 5);
    assert.ok(badPreference.errors.length);
    const refused = preheatFixture(false, { refuseStorage: true });
    await refused.instrument.runCartAvailability();
    refused.values.set("L:Lovis_Cart_Request", 2);
    await refused.instrument.runCartAvailability();
    assert.equal(refused.values.get("L:Lovis_Cart_Status"), 5);
    assert.equal(refused.values.get("L:Lovis_Cart_Receipt"), 0);
    assert.ok(refused.errors.length);
    const failed = preheatFixture();
    await failed.instrument.runCartAvailability();
    failed.fail("L:Lovis_Cart_Unavailable");
    failed.values.set("L:Lovis_Cart_Request", 2);
    await failed.instrument.runCartAvailability();
    assert.equal(failed.values.get("L:Lovis_Cart_Status"), 5);
    assert.equal(failed.values.get("L:Lovis_Cart_Receipt"), 0);
    assert.ok(failed.errors.length);
});

test("CART session reset waits for pending work and recovers a previous session error", async () => {
    let draws = 0;
    const f = preheatFixture(false, {
        storage: new Map([["LOVIS_CART_AVAILABILITY_MODE", "2"]]),
        random: () => ++draws === 1 ? 0.8 : 0.2
    });
    f.instrument._automaticOwner = { epoch: 1 };
    f.fail("L:Lovis_Cart_Mode");
    f.after(name => {
        if (name === "L:Lovis_Cart_Unavailable") {
            f.instrument._automaticOwner.epoch = 2;
            f.instrument.updateCartAvailability(0.5);
        }
    });
    f.instrument.updateCartAvailability(0.5);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(draws, 1, "an SDK reset must not start overlapping availability writes");
    assert.equal(f.values.get("L:Lovis_Cart_Status"), 5);
    assert.equal(f.errors.length, 1);
    f.after(null);
    f.fail(null);
    f.instrument.updateCartAvailability(0.5);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(draws, 2);
    assert.equal(f.instrument.cartAvailabilityFailed, false);
    assert.equal(f.values.get("L:Lovis_Cart_Status"), 1);
    assert.equal(f.values.get("L:Lovis_Cart_Unavailable"), 0);
    assert.equal(f.storage.get("LOVIS_CART_AVAILABILITY_MODE"), "2");
});

test("preheat controller runs in Coherent without Promise.finally", async () => {
    const f = preheatFixture(true);
    f.instrument.updatePreheat(0.5);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.instrument.preheatInitialized, true);
    assert.equal(f.instrument.preheatPending, false);
    f.values.set("L:Lovis_Preheat_Request", 1);
    f.instrument.updatePreheat(0.5);
    f.instrument.updatePreheat(0.5);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.instrument.preheatPending, false);
    assert.equal(f.values.get("L:Lovis_Preheat_Status"), 2);
    assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 30);
});

test("engine preheat supports immediate and timed modes without cooling warm engines", async () => {
    for (const [mode, duration] of [[1, 0], [2, 300], [3, 900]]) {
        const f = preheatFixture();
        await f.instrument.runPreheat(0);
        f.values.set("L:Lovis_Preheat_Request", mode);
        await f.instrument.runPreheat(duration ? duration / 2 : 0);
        if (duration) {
            assert.equal(f.values.get("L:Lovis_Preheat_Status"), 1);
            assert.equal(f.values.get("L:Lovis_Preheat_Progress"), 50);
            assert.equal(f.values.get("L:Lovis_Preheat_Remaining"), duration / 2);
            assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 10);
            await f.instrument.runPreheat(duration / 2);
        }
        assert.equal(f.values.get("L:Lovis_Preheat_Status"), 2);
        assert.equal(f.values.get("L:Lovis_Preheat_Progress"), 100);
        assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 30);
        assert.equal(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:2"), 30);
        assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:2"), 40);
        assert.ok(!f.writes.some(([name]) => name === "GENERAL ENG OIL TEMPERATURE:2"));
        assert.ok(!f.writes.some(([name]) => /Wear|Fault|Service_Aircraft/.test(name)));
    }
});

test("preheat pauses, cancels and stops on unsafe conditions without further temperature writes", async () => {
    for (const interruption of ["cancel", "starter", "rpm", "brake", "ground", "moving", "not-ready"]) {
        const f = preheatFixture();
        await f.instrument.runPreheat(0);
        f.values.set("L:Lovis_Preheat_Request", 2);
        await f.instrument.runPreheat(5);
        f.values.set("MOTION SIMULATION", 0);
        const writes = f.writes.length;
        await f.instrument.runPreheat(100);
        assert.equal(f.writes.length, writes);
        assert.equal(f.instrument.preheat.elapsed, 5);
        f.values.set("MOTION SIMULATION", 1);
        const [name, value] = {
            cancel: ["L:Lovis_Preheat_Request", 4], starter: ["GENERAL ENG STARTER ACTIVE:2", 1],
            rpm: ["GENERAL ENG RPM:1", 1], brake: ["BRAKE PARKING INDICATOR", 0],
            ground: ["SIM ON GROUND", 0], moving: ["GROUND VELOCITY", 0.5],
            "not-ready": ["L:Lovis_Persistence_Ready", 0]
        }[interruption];
        f.values.set(name, value);
        const temperatures = f.writes.filter(([key]) => key.startsWith("GENERAL ENG OIL") || key.startsWith("RECIP ENG CYLINDER")).length;
        await f.instrument.runPreheat(10);
        assert.equal(f.values.get("L:Lovis_Preheat_Status"), interruption === "cancel" ? 3 : 4);
        assert.equal(f.values.get("L:Lovis_Preheat_Connected"), interruption === "cancel" ? 0 : 1);
        assert.equal(f.writes.filter(([key]) => key.startsWith("GENERAL ENG OIL") || key.startsWith("RECIP ENG CYLINDER")).length, temperatures);
    }
});

test("completed preheat holds the target until disconnected or an engine starts", async () => {
    for (const stop of ["cancel", "starter"]) {
        const f = preheatFixture();
        await f.instrument.runPreheat(0);
        f.values.set("L:Lovis_Preheat_Request", 1);
        await f.instrument.runPreheat(0);
        assert.equal(f.values.get("L:Lovis_Preheat_Status"), 2);
        f.values.set("GENERAL ENG OIL TEMPERATURE:1", 25);
        f.values.set("RECIP ENG CYLINDER HEAD TEMPERATURE:2", 28);
        await f.instrument.runPreheat(1);
        assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 30);
        assert.equal(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:2"), 30);
        assert.equal(f.values.get("L:Lovis_Preheat_Status"), 2);
        f.values.set(stop === "cancel" ? "L:Lovis_Preheat_Request" : "GENERAL ENG STARTER:2",
            stop === "cancel" ? 4 : 1);
        await f.instrument.runPreheat(1);
        assert.equal(f.values.get("L:Lovis_Preheat_Status"), stop === "cancel" ? 3 : 4);
        assert.equal(f.values.get("L:Lovis_Preheat_Connected"), stop === "cancel" ? 0 : 1);
        assert.equal(f.instrument.preheat, null);
        if (stop === "starter") {
            f.values.set("L:Lovis_Preheat_Request", 4);
            await f.instrument.runPreheat(1);
            assert.equal(f.values.get("L:Lovis_Preheat_Connected"), 0);
            assert.equal(f.values.get("L:Lovis_Preheat_Status"), 3);
        }
    }
});

test("preheat rechecks safety between asynchronous writes and reports rejected writes", async () => {
    const f = preheatFixture();
    await f.instrument.runPreheat(0);
    f.after(name => {
        if (name === "GENERAL ENG OIL TEMPERATURE:1") f.values.set("GENERAL ENG STARTER:1", 1);
    });
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    assert.equal(f.values.get("L:Lovis_Preheat_Status"), 4);
    assert.equal(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:1"), -5);

    const failed = preheatFixture();
    await failed.instrument.runPreheat(0);
    failed.fail("GENERAL ENG OIL TEMPERATURE:1");
    failed.values.set("L:Lovis_Preheat_Request", 1);
    await failed.instrument.runPreheat(0);
    assert.equal(failed.values.get("L:Lovis_Preheat_Status"), 5);
    assert.ok(failed.errors.length);
});

test("disconnected preheat retains oil longer than CHT without cooling warmer readings", async () => {
    const f = preheatFixture();
    f.values.set("AMBIENT TEMPERATURE", -10);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 4);
    await f.instrument.runPreheat(0);
    assert.equal(f.values.get("L:Lovis_Preheat_Connected"), 0);
    f.values.set("GENERAL ENG OIL TEMPERATURE:1", -10);
    f.values.set("RECIP ENG CYLINDER HEAD TEMPERATURE:1", -10);
    f.values.set("GENERAL ENG OIL TEMPERATURE:2", 0);
    await f.instrument.runPreheat(300);
    assert.ok(Math.abs(f.values.get("GENERAL ENG OIL TEMPERATURE:1") -
        (-10 + 40 * Math.exp(-300 / 5400))) < 1e-8);
    assert.ok(Math.abs(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:1") -
        (-10 + 40 * Math.exp(-300 / 1200))) < 1e-8);
    assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:2"), 0);
    assert.ok(!f.writes.some(([name]) => /Wear|Fault|Service_Aircraft/.test(name)));
});

test("retained heat hands off each running engine independently and expires", async () => {
    const f = preheatFixture();
    f.values.set("AMBIENT TEMPERATURE", -10);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 4);
    await f.instrument.runPreheat(0);
    f.values.set("GENERAL ENG COMBUSTION:1", 1);
    f.values.set("GENERAL ENG OIL TEMPERATURE:1", 32);
    f.values.set("RECIP ENG CYLINDER HEAD TEMPERATURE:1", 32);
    f.values.set("RECIP ENG CYLINDER HEAD TEMPERATURE:2", -10);
    await f.instrument.runPreheat(1);
    assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 32);
    assert.equal(f.instrument.preheatRetained[0], null);
    assert.ok(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:2") > 29);
    f.values.set("GENERAL ENG COMBUSTION:2", 1);
    const writes = f.writes.length;
    await f.instrument.runPreheat(120);
    assert.equal(f.instrument.preheatRetained, null);
    assert.equal(f.writes.length, writes);
});

test("retained heat does not resume after an engine stops", async () => {
    const f = preheatFixture();
    f.values.set("AMBIENT TEMPERATURE", -10);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 4);
    await f.instrument.runPreheat(0);
    f.values.set("GENERAL ENG COMBUSTION:1", 1);
    f.values.set("GENERAL ENG OIL TEMPERATURE:1", 0);
    await f.instrument.runPreheat(1);
    f.values.set("GENERAL ENG COMBUSTION:1", 0);
    f.values.set("GENERAL ENG OIL TEMPERATURE:1", 0);
    await f.instrument.runPreheat(1);
    assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 0);
    assert.equal(f.instrument.preheatRetained[0], null);
});

test("retained heat stops further writes when the instrument disconnects", async () => {
    const f = preheatFixture();
    f.values.set("AMBIENT TEMPERATURE", -10);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 1);
    await f.instrument.runPreheat(0);
    f.values.set("L:Lovis_Preheat_Request", 4);
    await f.instrument.runPreheat(0);
    f.values.set("GENERAL ENG OIL TEMPERATURE:1", 0);
    f.values.set("RECIP ENG CYLINDER HEAD TEMPERATURE:1", 0);
    f.after(name => {
        if (name === "GENERAL ENG OIL TEMPERATURE:1") f.instrument.disconnectedCallback();
    });
    await f.instrument.runPreheat(1);
    assert.equal(f.values.get("RECIP ENG CYLINDER HEAD TEMPERATURE:1"), 0);
    assert.equal(f.instrument.preheatRetained, null);
    assert.equal(f.errors.length, 0);
});

test("retained heat pauses and stops on unsafe conditions or rejected writes", async () => {
    for (const interruption of ["moving", "brake", "failed", "write"]) {
        const f = preheatFixture();
        f.values.set("AMBIENT TEMPERATURE", -10);
        await f.instrument.runPreheat(0);
        f.values.set("L:Lovis_Preheat_Request", 1);
        await f.instrument.runPreheat(0);
        f.values.set("L:Lovis_Preheat_Request", 4);
        await f.instrument.runPreheat(0);
        f.values.set("GENERAL ENG OIL TEMPERATURE:1", 0);
        f.values.set("MOTION SIMULATION", 0);
        const writes = f.writes.length;
        await f.instrument.runPreheat(10);
        assert.equal(f.writes.length, writes);
        f.values.set("MOTION SIMULATION", 1);
        if (interruption === "moving") f.values.set("GROUND VELOCITY", 1);
        if (interruption === "brake") f.values.set("BRAKE PARKING INDICATOR", 0);
        if (interruption === "failed") f.values.set("ENG FAILED:1", 1);
        if (interruption === "write") f.fail("GENERAL ENG OIL TEMPERATURE:1");
        await f.instrument.runPreheat(1);
        assert.equal(f.values.get("GENERAL ENG OIL TEMPERATURE:1"), 0);
        assert.equal(f.instrument.preheatRetained && f.instrument.preheatRetained[0], null);
        if (interruption === "write") {
            assert.equal(f.values.get("L:Lovis_Preheat_Status"), 5);
            assert.ok(f.errors.length);
        }
    }
});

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
    const directory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.PaxLeftDoor");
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
    const cockpit = readCockpitRpn("dc3_interior_retrofit.xml");
    assert.doesNotMatch(cockpit, /\(L:Lovis_Hyd_Display_Pressure_Psi, number\) 650 &lt;/);
});

test("gear lights follow the three-position selector in both cockpit variants", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = readCockpitRpn(name);
        const codes = new Map();
        for (const node of ["gear_green_on", "gear_green_off", "gear_red_on", "gear_red_off"]) {
            const block = cockpit.match(new RegExp(`<NODE_ID>${node}<\\/NODE_ID>\\s*<VISIBILITY_CODE>([\\s\\S]*?)<\\/VISIBILITY_CODE>`));
            assert.ok(block, `${name}: ${node}`);
            codes.set(node, decode(block[1]));
        }
        for (const [left, right] of [
            [100, 100], [100, 99.99], [99.99, 100],
            [100, 0], [0, 100], [50, 50], [0, 0]
        ]) {
            for (const selector of [0, 1, 2]) {
            for (const power of [0, 1]) {
                const values = new Map([
                    ["A:GEAR LEFT POSITION", left], ["A:GEAR RIGHT POSITION", right],
                    ["L:powercheck", power], ["L:Lovis_GearSelector", selector]
                ]);
                const down = left === 100 && right === 100;
                const up = left === 0 && right === 0;
                const green = down && selector === 1;
                const red = (!down && !up) || selector !== 1;
                for (const [node, expected] of [
                    ["gear_green_on", power === 1 && green],
                    ["gear_green_off", power === 0 || !green],
                    ["gear_red_on", power === 1 && red],
                    ["gear_red_off", power === 0 || !red]
                ]) {
                    runRpn(codes.get(node) + " (>L:Test_GearLight, bool)", values);
                    assert.equal(Boolean(values.get("L:Test_GearLight")), expected,
                        `${name}: ${node}, left=${left}, right=${right}, selector=${selector}, power=${power}`);
                }
            }
            }
        }
    }
});

test("gear horn uses the three-position selector in both cockpit variants", () => {
    for (const variant of ["classic", "retrofit"]) {
        const xml = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        const line = xml.split(/\r?\n/).find(item => item.includes("(&gt;L:throttlewarn,bool)"));
        assert.ok(line, variant);
        const code = decode(line);
        for (const [left, right, selector, handle, throttle, muted, expected] of [
            [100, 100, 1, 1, 10, 0, false],
            [100, 100, 2, 1, 50, 0, true],
            [0, 0, 1, 0, 10, 0, true],
            [50, 100, 1, 1, 10, 0, true],
            [0, 0, 1, 0, 50, 0, false],
            [100, 100, 2, 1, 10, 1, false],
            [0, 0, 1, 0, 10, 1, false]
        ]) {
            const values = new Map([
                ["A:GEAR LEFT POSITION", left], ["A:GEAR RIGHT POSITION", right],
                ["L:Lovis_GearSelector", selector], ["A:GEAR HANDLE POSITION", handle],
                ["A:GENERAL ENG THROTTLE LEVER POSITION:1", throttle],
                ["A:GENERAL ENG THROTTLE LEVER POSITION:2", 50],
                ["L:Duckworks_Switch_Landing_Gear_Horn", muted]
            ]);
            runRpn(code, values);
            assert.equal(Boolean(values.get("L:throttlewarn")), expected,
                `${variant}: ${left}/${right}, selector=${selector}, handle=${handle}, mute=${muted}`);
        }
    }
    const sound = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "douglas-dc3", "sound", "sound.xml"), "utf8");
    const horns = [...sound.matchAll(/<Sound [^>]*WwiseEvent="aural_landing_gear_warning_horn"[\s\S]*?<\/Sound>/g)];
    assert.equal(horns.length, 2);
    assert.match(horns[0][0], /LocalVarEX1="Lovis_Starter_Sound_V2"><Range UpperBound="0"/);
    const horn = horns[1][0];
    assert.match(horn, /LocalVarEX1="Lovis_Starter_Sound_V2"><Range LowerBound="1"/);
    assert.match(horn, /LocalVar="throttlewarn"/);
    assert.match(horn, /ELECTRICAL MASTER BATTERY/);
    assert.doesNotMatch(horn, /GEAR HANDLE POSITION/);
});

test("takeoff-power exposure counts per engine and only penalizes excess time", () => {
    const { values, instrument } = fixture();
    instrument.updateTakeoffPowerWear(1, true, false, 41, 30);
    instrument.updateTakeoffPowerWear(2, true, true, 40, 30);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 0);
    assert.equal(values.get("L:Lovis_Eng2_TakeoffPower_Seconds"), 0);
    instrument.updateTakeoffPowerWear(1, true, false, 48, 299);
    instrument.updateTakeoffPowerWear(2, true, true, 41, 300);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"), 100);
    instrument.updateTakeoffPowerWear(1, true, false, 48, 3);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Eng1_Health") - 99.92) < 1e-8);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 2, 2);
    assert.equal(values.get("L:Lovis_Fault_Eng2") & 2, 0);
    assert.ok(instrument.eventLog.some(entry => entry.includes("ENG1_TAKEOFF_TIME")));
    instrument.updateTakeoffPowerWear(2, true, true, 41, 1);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Eng2_Health") - 99.96) < 1e-8);
    instrument.updateTakeoffPowerWear(1, true, false, 20, 299);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 302);
    instrument.updateTakeoffPowerWear(1, true, false, 48, 0);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 302);
    instrument.updateTakeoffPowerWear(1, true, false, 48, 1);
    instrument.updateTakeoffPowerWear(1, true, false, 20, 299);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 303);
    instrument.updateTakeoffPowerWear(1, true, false, 20, 1);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 0);
    instrument.updateTakeoffPowerWear(2, false, true, 41, 1);
    assert.equal(values.get("L:Lovis_Eng2_TakeoffPower_Seconds"), 0);
});

test("high CHT reference tracks each running engine without adding wear", () => {
    for (const [airframe, limit] of [["C-47", 232], ["DC-3", 232]]) {
        const { values, instrument } = fixture();
        instrument.airframe = airframe;
        instrument.updateHighChtExposure(1, true, limit, 10);
        instrument.updateHighChtExposure(2, true, limit + 1, 10);
        assert.equal(values.get("L:Lovis_ContinuousChtLimit"), limit);
        assert.equal(values.get("L:Lovis_Eng1_HighCht_Seconds"), 0);
        assert.equal(values.get("L:Lovis_Eng2_HighCht_Seconds"), 10);
        instrument.updateHighChtExposure(1, true, limit + 1, 3);
        instrument.updateHighChtExposure(2, true, limit, 3);
        assert.equal(values.get("L:Lovis_Eng1_HighCht_Seconds"), 3);
        assert.equal(values.get("L:Lovis_Eng2_HighCht_Seconds"), 0);
        instrument.updateHighChtExposure(1, false, limit + 1, 3);
        assert.equal(values.get("L:Lovis_Eng1_HighCht_Seconds"), 0);
        assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
        assert.equal(values.get("L:Lovis_Fault_Eng1"), 0);
    }
});

test("high propeller RPM at low manifold pressure does not accumulate takeoff exposure", () => {
    const { values, instrument } = fixture();
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:GENERAL ENG RPM:1", 2700);
    values.set("A:RECIP ENG MANIFOLD PRESSURE:1", 20);
    instrument.evaluateWearAndBathtub(30);
    assert.equal(values.get("L:Lovis_Eng1_TakeoffPower_Seconds"), 0);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 2, 0);
});

test("all cockpit models keep radio and copilot altimeter needle animations independent", () => {
    for (const [directory, modelName] of [
        ["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
        ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"],
        ["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
        ["model.PaxCargoMOD", "dc3_PaxCargo"]
    ]) {
        const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
            directory, modelName + "_interior_LOD00.gltf"), "utf8"));
        const radio = model.animations.filter(animation => animation.name === "GAUGE_ndl_radioAlt");
        assert.equal(radio.length, 1, directory);
        assert.equal(radio[0].channels.length, 1, directory);
        const node = radio[0].channels[0].target.node;
        assert.equal(model.nodes[node].name, "RadAltNeedle", directory);
        const writers = model.animations.filter(animation =>
            animation.channels.some(channel => channel.target.node === node));
        assert.deepEqual(writers.map(animation => animation.name), ["GAUGE_ndl_radioAlt"], directory);
        const copilot = model.animations.find(animation =>
            animation.name === "INSTRUMENT_NEEDLE_ALTIMETER_1000_2");
        assert.ok(copilot.channels.some(channel => model.nodes[channel.target.node].name === "altneedle1000B"),
            directory);
    }
});

test("civilian blower and oxygen placards and wire meshes are gated in every cockpit", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    for (const [directory, name] of [
        ["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
        ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"],
        ["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
        ["model.PaxCargoMOD", "dc3_PaxCargo"]
    ]) {
        const model = JSON.parse(fs.readFileSync(path.join(aircraft, directory, name + "_interior_LOD00.gltf"), "utf8"));
        for (const [wire, lever] of [["Left", "leftSuperchargerLever"], ["Right", "rightSuperchagerLever"]]) {
            const index = model.nodes.findIndex(node => node.name === "Lovis_Blower_" + wire + "_Wire");
            assert.ok(index >= 0, directory);
            assert.ok(model.nodes.find(node => node.name === lever).children.includes(index), directory);
            const mesh = model.meshes[model.nodes[index].mesh];
            const bounds = model.accessors[mesh.primitives[0].attributes.POSITION];
            assert.ok(bounds.max[1] - bounds.min[1] < 0.04, directory);
        }
        assert.ok(model.nodes.some(node => node.name === "Lovis_Blower_Placard"), directory);
        for (const node of ["Lovis_Oxygen_Placard", "Lovis_Oxygen_Copilot_Placard",
            "Lovis_Oxygen_Cord", "Lovis_Oxygen_Copilot_Cord"])
            assert.ok(model.nodes.some(entry => entry.name === node), directory);
        const buffer = model.buffers.find(entry => entry.uri === "LovisBlowerPlacard.bin");
        assert.ok(buffer, directory);
        assert.equal(fs.statSync(path.join(aircraft, directory, buffer.uri)).size, buffer.byteLength, directory);
    }
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = fs.readFileSync(path.join(aircraft, "model.common", file), "utf8");
        for (const node of ["Lovis_Blower_Placard", "Lovis_Oxygen_Placard", "Lovis_Oxygen_Copilot_Placard",
            "Lovis_Oxygen_Cord", "Lovis_Oxygen_Copilot_Cord",
            "Lovis_Blower_Left_Wire", "Lovis_Blower_Right_Wire"])
            assert.match(xml, new RegExp(`<NODE_ID>${node}</NODE_ID>\\s*<VISIBILITY_CODE>\\(L:Lovis_Airframe_Civil, bool\\)</VISIBILITY_CODE>`));
    }
});

test("door switch labels preserve the original plate and rebuild in every cockpit", () => {
    const labels = require("../tools/Build-DoorSwitchLabels.cjs");
    const {inspect} = require("../tools/Build-SperryArtwork.cjs");
    const texture = inspect(fs.readFileSync(path.join(labels.root, "texture", labels.textureName)));
    assert.equal(texture.width, labels.width);
    assert.equal(texture.height, labels.height);
    for (const [directory, name] of labels.models) {
        const folder = path.join(labels.root, directory);
        const model = JSON.parse(fs.readFileSync(path.join(folder, name + "_interior_LOD00.gltf"), "utf8"));
        const original = model.nodes.find(node => node.name === "doorswitchplate");
        const overlay = model.nodes.find(node => node.name === "Lovis_Door_Switch_Labels");
        assert.deepEqual(overlay.translation, original.translation, directory);
        assert.deepEqual(overlay.rotation, original.rotation, directory);
        assert.equal(model.materials[model.meshes[original.mesh].primitives[0].material].name, "PanelsA", directory);
        const material = model.materials[model.meshes[overlay.mesh].primitives[0].material];
        assert.equal(material.normalTexture.texCoord, 1, directory);
        assert.equal(material.occlusionTexture.texCoord, 1, directory);
        const before = JSON.stringify(model);
        assert.deepEqual(labels.build(model), fs.readFileSync(path.join(folder, labels.bufferName)), directory);
        assert.equal(JSON.stringify(model), before, directory);
    }
});

test("fire warning test and individual lamps respect power and fire sources", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "FireWarning.xml"), "utf8");
    const fireTest = xml.match(/<Component ID="Lovis_Fire_Test"[\s\S]*?<\/Component>/)[0];
    const press = decode(fireTest.match(/<LEFT_SINGLE_CODE>([\s\S]*?)<\/LEFT_SINGLE_CODE>/)[1]);
    const release = decode(fireTest.match(/<LEFT_LEAVE_CODE>([\s\S]*?)<\/LEFT_LEAVE_CODE>/)[1]);
    assert.match(xml, /<UseTemplate Name="ASOBO_GT_Interaction_LeftSingle_Leave_Code">/);
    assert.match(xml, /<PART_ID>Lovis_Fire_Test<\/PART_ID>/);
    assert.match(xml, /<TOOLTIPID>Engine fire warning test<\/TOOLTIPID>/);
    assert.match(press, /1 \(>L:Lovis_Fire_Test, bool\)/);
    assert.match(release, /0 \(>L:Lovis_Fire_Test, bool\)/);
    assert.doesNotMatch(press + release, />L:Lovis_Fire_Eng|>K:|Fault|Health/);
    assert.match(xml, /<VISIBILITY_CODE>#LAMP_CODE#<\/VISIBILITY_CODE>/);
    assert.match(xml, /<VISIBILITY_CODE>#LAMP_CODE# !<\/VISIBILITY_CODE>/);
    for (const engine of [1, 2]) {
        const component = xml.match(new RegExp(`<UseTemplate Name="Lovis_Fire_Warning_Lamp">\\s*<LAMP_ID>Lovis_Fire_Eng${engine}</LAMP_ID>[\\s\\S]*?</UseTemplate>`))[0];
        const code = parseStrictRpn(decode(component.match(/<LAMP_CODE>([\s\S]*?)<\/LAMP_CODE>/)[1]));
        for (const [power, test, custom, disabled, native, expected] of [
            [28, 0, 0, 0, 0, 0], [28, 1, 0, 0, 0, 1],
            [28, 0, 1, 0, 0, 1], [28, 0, 1, 1, 0, 0],
            [28, 0, 0, 1, 1, 1], [0, 1, 1, 0, 1, 0]
        ]) {
            const machine = new StrictRpnMachine({
                "L:Lovis_Persistence_Ready": 2, "L:Lovis_Calc_Bus_Volts": power,
                "L:Lovis_Fire_Test": test, [`L:Lovis_Fire_Eng${engine}`]: custom,
                "L:Lovis_FailureEffects_Disabled": disabled,
                "L:Lovis_FaultEffects_Engines_Enabled":1,
                [`A:GENERAL ENG FIRE DETECTED:${engine}`]: native
            });
            machine.execute(code);
            assert.deepEqual(machine.stack, [expected]);
        }
    }
    for (const file of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", file), "utf8");
        assert.match(cockpit, /<Component ID="Lovis_Fire_Warning_Panel">\s*<UseTemplate Name="Lovis_Fire_Warning_Panel"\/>\s*<\/Component>/);
    }
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    for (const [directory, name] of [
        ["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
        ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"],
        ["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
        ["model.PaxCargoMOD", "dc3_PaxCargo"]
    ]) {
        const model = JSON.parse(fs.readFileSync(path.join(aircraft, directory, name + "_interior_LOD00.gltf"), "utf8"));
        for (const node of ["Lovis_Fire_Panel", "Lovis_Fire_Test", "Lovis_Fire_Eng1", "Lovis_Fire_Eng2"]) {
            const index = model.nodes.findIndex(entry => entry.name === node);
            assert.ok(model.scenes[model.scene || 0].nodes.includes(index), directory + " " + node);
        }
        const getMesh = name => model.meshes[model.nodes.find(node => node.name === name).mesh];
        const panel = getMesh("Lovis_Fire_Panel").primitives[0];
        assert.equal(model.materials[panel.material].alphaMode, "BLEND", directory);
        for (const engine of [1, 2]) {
            assert.equal(getMesh(`Lovis_Fire_Eng${engine}`), getMesh("PAXDoor_WARNon"), directory);
            const off = getMesh(`Lovis_Fire_Eng${engine}_Bezel`).primitives[0];
            const doorOff = getMesh("PAXDoor_WARNoff").primitives[0];
            assert.deepEqual(off.attributes, doorOff.attributes, directory);
            assert.equal(off.indices, doorOff.indices, directory);
            assert.notEqual(off.material, doorOff.material, directory + " door lamp keeps its own lens");
            assert.ok(model.materials[off.material].pbrMetallicRoughness.baseColorFactor[0] < 0.5, directory + " unlit fire lens is dimmed");
            assert.equal(model.materials[off.material].emissiveTexture, undefined, directory);
            assert.equal(getMesh(`Lovis_Fire_Eng${engine}_Housing`), getMesh("warninglight006"), directory);
        }
        const button = getMesh("Lovis_Fire_Test").primitives[0];
        assert.equal(getMesh("Lovis_Fire_Test_Bezel"), getMesh("warninglight006"), directory);
        const bounds = model.accessors[button.attributes.POSITION];
        assert.ok(bounds.max[2] - bounds.min[2] >= 0.005, directory);
        assert.ok(model.materials[button.material].pbrMetallicRoughness.baseColorFactor[0] <= 0.005, directory);
        const buffer = model.buffers.find(entry => entry.uri === "LovisFireWarning.bin");
        assert.ok(buffer, directory);
        assert.equal(fs.statSync(path.join(aircraft, directory, buffer.uri)).size, buffer.byteLength, directory);
        const bufferIndex = model.buffers.indexOf(buffer);
        for (const view of model.bufferViews.filter(entry => entry.buffer === bufferIndex))
            assert.ok((view.byteOffset || 0) + view.byteLength <= buffer.byteLength, directory);
    }
    const artwork = fs.readFileSync(path.join(aircraft, "texture", "LOVIS_FIRE_WARNING_ALB.PNG.KTX2"));
    const offset = Number(artwork.readBigUInt64LE(80));
    assert.equal(artwork.readUInt16LE(offset + 6), 0, "lettering background must be transparent");
    let opaque = 0;
    for (let i = offset + 6; i < offset + 512 * 256 * 8; i += 8)
        if (artwork.readUInt16LE(i) > 0) ++opaque;
    assert.ok(opaque > 0 && opaque < 512 * 256 / 4, "only lettering should be visible");
});

test("fire-panel lettering is tall enough to read and retains its color in mipmaps", () => {
    const artwork = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
        "texture", "LOVIS_FIRE_WARNING_ALB.PNG.KTX2"));
    const {levels} = require("../tools/Build-SperryArtwork.cjs").inspect(artwork);
    const base = levels[0];
    for (const [label, left, top, right, bottom] of [
        ["FIRE", 76, 60, 150, 125], ["TEST", 76, 130, 150, 195],
        ["ENG 1", 247, 95, 320, 160], ["ENG 2", 417, 95, 500, 160]
    ]) {
        let minY = bottom, maxY = -1;
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
            if (artwork.readUInt16LE(base.offset + (y * base.width + x) * 8 + 6) >= 32768) {
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
        }
        assert.ok(maxY - minY + 1 >= 40, `${label} should have at least 40 opaque texel rows`);
    }
    for (const level of [levels[0], levels[3]]) {
        assert.equal(artwork.readUInt16LE(level.offset + 6), 0);
        assert.ok(artwork.readUInt16LE(level.offset) > 50000, "transparent texels must preserve ink color");
    }
});

test("Classic cargo cockpit uses independent LoVis gear, hydraulic and Sperry animations", () => {
    const directory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.Cargo");
    const model = JSON.parse(fs.readFileSync(path.join(directory, "dc3_Cargo_interior_LOD00.gltf"), "utf8"));
    for (const [name, target] of [
        ["LANDING_GEAR_Lever_Gear", "gearselectorhub"],
        ["Lovis_Gear_Handle_Gate", "C47_gearlever_handle"],
        ["GAUGE_ndl_total_HydPress", "PRESSURENEEDLEB"],
        ["Lovis_Gear_HydPress", "GAUGE_ndl_total_HydPress"],
        ["Lovis_Hyd_SightBall", "HydSightBall"],
        ["Lovis_Sperry_Rudder_Knob", "SPERRY_Switch_hdghold"],
        ["Lovis_Sperry_Aileron_Knob", "SPERRY_Switch_althold"],
        ["Lovis_Sperry_Aileron_Followup", "Sperry_aileron_alignment_anim"],
        ["Lovis_Sperry_Rudder_Speed", "SperrySpeedDialInop"],
        ["Lovis_Sperry_Aileron_Speed", "SpeedDialB"],
        ["Lovis_Sperry_Elevator_Speed", "SpeedDialC"]
    ]) {
        const found = model.animations.filter(animation => animation.name === name);
        assert.equal(found.length, 1, name);
        assert.equal(found[0].channels.length, 1, name);
        const channel = found[0].channels[0];
        assert.equal(model.nodes[channel.target.node].name, target);
        assert.equal(model.animations.filter(animation => animation.channels.some(other =>
            other.target.node === channel.target.node && other.target.path === channel.target.path)).length, 1, name);
    }
    assert.ok(!model.animations.some(animation => animation.name === "hydsightball_anim"));
    const sight = model.animations.find(animation => animation.name === "Lovis_Hyd_SightBall");
    assert.equal(model.accessors[sight.samplers[0].input].count, 201);
    assert.ok(model.nodes.some(entry => entry.name === "Lovis_Sperry_Master_Blank"));
    const xml = fs.readFileSync(path.join(directory, "dc3_Cargo_interior.xml"), "utf8");
    assert.match(xml, /model\.common\\dc3_interior\.xml/);
    assert.match(xml, /<ANIM_NAME>Lovis_Gear_Handle_Gate<\/ANIM_NAME>/);
    assert.match(xml, /<ANIM_NAME>Lovis_Hyd_SightBall<\/ANIM_NAME>/);
    for (const uri of ["DC3_Hyd_SightBall.bin", "LovisSperryControls.bin"]) {
        const buffer = model.buffers.find(entry => entry.uri === uri);
        assert.ok(buffer, uri);
        assert.equal(fs.statSync(path.join(directory, uri)).size, buffer.byteLength, uri);
    }
});

test("Classic passenger cockpit assigns each hydraulic needle its own animation", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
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
    const directory = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.PaxLeftDoor");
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

test("severely worn gear isolates its actuator only when hydraulic effects are enabled", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const selector = xml.match(/<Template Name="Lovis_Landing_Gear_Selector">([\s\S]*?)<\/Template>/);
    const code = decode(selector[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([
        ["A:GEAR HANDLE POSITION", 1], ["L:Lovis_GearSelector_Initialized", 1],
        ["L:Lovis_GearSelector_PreviousHandle", 1], ["L:Lovis_GearSelector", 2],
        ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Wear_Gear_Health", 39],
        ["L:Lovis_FaultEffects_Hydraulics_Enabled", 1],
        ["A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 1],
        ["A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1]
    ]);
    assert.deepEqual(runRpn(code, values), [
        { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearSelectorValve" },
        { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearReturnValve" }
    ]);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 0);
    values.set("A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 0);
    for (const [name, value] of [
        ["L:Lovis_FailureEffects_Disabled", 1],
        ["L:Lovis_Wear_Gear_Health", 40],
        ["L:Lovis_Persistence_Ready", 0],
        ["L:Lovis_FaultEffects_Hydraulics_Enabled", 0]
    ]) {
        const normal = new Map(values);
        normal.set(name, value);
        assert.deepEqual(runRpn(code, normal), [
            { name: "K:HYDRAULIC_VALVE_OPEN", value: "GearSelectorValve" },
            { name: "K:HYDRAULIC_VALVE_OPEN", value: "GearReturnValve" }
        ], name);
    }
    const { values: health, instrument } = fixture();
    const item = instrument._automaticOwner.meta.maintenanceItems.find(entry => entry.health === "Gear");
    health.set("L:Lovis_Wear_Gear_Health", 40);
    assert.equal(instrument.inspectionFault(item).fault, false);
    health.set("L:Lovis_Wear_Gear_Health", 39);
    const finding = instrument.inspectionFault(item);
    assert.equal(finding.fault, true);
    assert.ok(finding.findings.includes("SEVERE WEAR"));
});

test("installed gear pins isolate the native gear actuator on up commands", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const selector = xml.match(/<Template Name="Lovis_Landing_Gear_Selector">([\s\S]*?)<\/Template>/);
    const code = decode(selector[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    for (const [nativeHandle, selectorValue] of [[0, 0], [1, 0], [0, 2]]) {
        const values = new Map([
            ["A:GEAR HANDLE POSITION", nativeHandle], ["L:Lovis_GearSelector_Initialized", 1],
            ["L:Lovis_GearSelector_PreviousHandle", nativeHandle], ["L:Lovis_GearSelector", selectorValue],
            ["L:Lovis_Gear_Pins_Installed", 1],
            ["A:HYDRAULIC VALVE TARGET POS:GearSelectorValve", 1],
            ["A:HYDRAULIC VALVE TARGET POS:GearReturnValve", 1]
        ]);
        assert.deepEqual(runRpn(code, values).filter(event => /HYDRAULIC_VALVE/.test(event.name)), [
            { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearSelectorValve" },
            { name: "K:HYDRAULIC_VALVE_CLOSE", value: "GearReturnValve" }
        ]);
    }
});

test("pitot covers hold both cockpit airspeed indications at zero", () => {
    for (const cockpit of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = readCockpitRpn(cockpit);
        const pilot = decode(xml.match(/<ANIM_NAME>GAUGE_ndl_asi_mph<\/ANIM_NAME>[\s\S]*?<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
        for (const [covered, expected] of [[1, 0], [0, 150]]) {
            const values = new Map([["L:Lovis_Pitot_Covers_Installed", covered], ["A:AIRSPEED INDICATED", 150]]);
            runRpn(pilot + " (>L:Test_Pilot_ASI, number)", values);
            assert.equal(values.get("L:Test_Pilot_ASI"), expected);
        }
    }
    const deice = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Deice.xml"), "utf8");
    const update = decode(deice.match(/<FREQUENCY>10<\/FREQUENCY>\s*<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([["L:Lovis_Pitot_Covers_Installed", 1], ["A:AIRSPEED INDICATED", 150],
        ["A:AIRSPEED TRUE", 160], ["A:AMBIENT PRESSURE", 29.92], ["A:AMBIENT TEMPERATURE", 15]]);
    runRpn(update, values);
    assert.equal(values.get("L:Lovis_ASI_Copilot_mph"), 0);
    values.set("L:Lovis_Pitot_Covers_Installed", 0);
    runRpn(update, values);
    assert.equal(values.get("L:Lovis_ASI_Copilot_mph"), 150);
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

test("hydraulic failure tests close and restore only the selected pump delivery valve", () => {
    const source = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const code = decode(templateCode("Lovis_Shared_Hydraulic_Pressure", 1, {}, source));
    for (const [engine, other] of [[1, 2], [2, 1]]) {
        const testFailure = `L:Lovis_Test_Hyd_Pump${engine}_Failed`;
        const otherTestFailure = `L:Lovis_Test_Hyd_Pump${other}_Failed`;
        const valve = `EnginePump${engine}DeliveryValve`;
        const otherValve = `EnginePump${other}DeliveryValve`;
        const values = new Map([
            [testFailure, 1], [otherTestFailure, 0],
            [`L:Lovis_Hyd_Pump${engine}_Failed`, 0], [`L:Lovis_Hyd_Pump${other}_Failed`, 0],
            ["L:Lovis_FailureEffects_Disabled", 1], ["L:Lovis_FaultEffects_Hydraulics_Enabled", 0],
            [`A:HYDRAULIC VALVE TARGET POS:${valve}`, 1],
            [`A:HYDRAULIC VALVE TARGET POS:${otherValve}`, 1]
        ]);
        let events = runRpn(code, values).filter(event => event.value === valve || event.value === otherValve);
        assert.deepEqual(events, [{ name: "K:HYDRAULIC_VALVE_CLOSE", value: valve }]);
        assert.equal(values.get(testFailure), 1);
        assert.equal(values.get(`L:Lovis_Hyd_Pump${engine}_Failed`), 0);

        values.set(testFailure, 0);
        values.set(`A:HYDRAULIC VALVE TARGET POS:${valve}`, 0);
        events = runRpn(code, values).filter(event => event.value === valve || event.value === otherValve);
        assert.deepEqual(events, [{ name: "K:HYDRAULIC_VALVE_OPEN", value: valve }]);
        assert.equal(values.get(`L:Lovis_Hyd_Pump${engine}_Failed`), 0);
    }
});

function generatorProtectionFixture(variant, engine) {
    const source = fs.readFileSync(path.join(root, "src", "maintenance", variant + "-rpn.xml"), "utf8");
    const program = parseStrictRpn(source.match(/<Update Id="electrical"[^>]*>([\s\S]*?)<\/Update>/)[1]);
    const {execute} = require("../src/maintenance/LovisAutomaticOwner20261122-rpn.js");
    const line = generatorLine(engine);
    const values = new Map([
        ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_FaultEffects_Electrical_Enabled", 1],
        [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
        [`A:GENERAL ENG RPM:${engine}`, 1207], [`A:GENERAL ENG PCT MAX RPM:${engine}`, 1207 / 2700 * 100],
        [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1],
        [`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 28],
        [`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, 110],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 27.8],
        ["A:ELECTRICAL BATTERY LOAD:Main_Battery", 12.5],
        ["A:GROUND VELOCITY", 4.8],
        ["A:SIM ON GROUND", 1],
        ["A:AVIONICS MASTER SWITCH", 1],
        ["A:LIGHT NAV ON", 1],
        ["A:LIGHT BEACON ON", 1],
        ["A:LIGHT LANDING ON", 0],
        ["A:PITOT HEAT", 0],
        [`A:GENERAL ENG FUEL PUMP SWITCH:${engine}`, 1],
        ["A:ELECTRICAL MASTER BATTERY:1", 1],
        ["A:ELECTRICAL MASTER BATTERY:2", 0],
        [`A:LINE CONNECTION ON:${line}`, 1],
        [`A:LINE BREAKER PULLED:${line}`, 0],
        [`L:1:Lovis_Gen${engine}_CutIn_Latched`, 1],
        ["L:Lovis_Gen1_Relay_Tripped", 0], ["L:Lovis_Gen2_Relay_Tripped", 0]
    ]);
    const owner = {
        get: name => values.get(name.replace(/'([^']+)'_n/g, "$1")) || 0,
        set: (name, _unit, value) => values.set(name, value)
    };
    return {values, program, owner,
        tick(time) {
            values.set("E:SIMULATION TIME", time);
            return execute(program, owner);
        },
        relay: `L:Lovis_Gen${engine}_Relay_Tripped`,
        lineBreaker: `A:LINE BREAKER PULLED:${line}`,
        amps: `A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`
    };
}

test("generator protection captures first native feeder-breaker trip conditions, not amp thresholds", () => {
    for (const variant of ["classic", "retrofit"]) for (const engine of [1, 2]) {
        const f = generatorProtectionFixture(variant, engine);
        f.tick(100);
        f.values.set(f.amps, 129);
        for (let i = 1; i <= 40; i++) f.tick(100 + i / 10);
        assert.equal(f.values.get(f.relay), 0,
            `${variant}/${engine}: a source-current reading alone cannot trigger the old three-second trip`);
        f.values.set(f.lineBreaker, 1);
        f.tick(104.1);
        assert.equal(f.values.get(f.relay), 1, `${variant}/${engine}: native pulled state is saved`);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Time`), 104.1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_RPM`), 1207);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Generator_Amps`), 129);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Generator_Volts`), 28);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Bus_Volts`), 27.8);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Battery_Amps`), 12.5);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Ground_Velocity`), 4.8);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_On_Ground`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Line_Connected`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Avionics`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Nav_Lights`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Boost_Pump`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Ship_Master`), 1);
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Cart_Master`), 0);
        f.values.set(f.lineBreaker, 0);
        f.values.set(f.amps, 40);
        f.tick(104.2);
        assert.equal(f.values.get(f.relay), 1, "A cleared native breaker does not clear the saved trip");
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Time`), 104.1,
            "A later clear readback does not overwrite the first-trip snapshot");
        assert.equal(f.values.get(`L:Lovis_Gen${engine}_Trip_Generator_Amps`), 129);
    }
});

test("V2 electrical builder installs 100 A inverse-time breakers in generator feeder lines", () => {
    const buses = ["MAIN_DC_BUS", "MAIN_AC_BUS", "Battery_BUS", "Avionics_BUS", "LH_Eng_BUS", "RH_Eng_BUS"];
    const lines = [
        "[ELECTRICAL]",
        ...buses.map((name, index) => `bus.${index + 1}=Name:${name}`),
        "battery.1=Name:Main_Battery#Capacity:88.8",
        "battery.2=Name:Battery_Cart#Capacity:50",
        "externalpower.1=Name:External_Power#RatedVoltage:28#Load:400",
        "alternator.1=Name:LH_Alternator#Connections:bus.5#IEng:0#RatedVoltage:28",
        "alternator.2=Name:RH_Alternator#Connections:bus.6#IEng:1#RatedVoltage:28",
        ...Array.from({length: 56}, (_, index) =>
            `circuit.${index + 1}=Name:Test_Circuit_${index + 1}#Type:CIRCUIT_XML#Connections:bus.1#Power:1,2,10`)
    ];
    const section = require("../tools/Build-ElectricalV2.cjs").buildElectricalSection(lines.join("\n"));
    assert.match(section, /^breaker\.2=Name:LH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv$/m);
    assert.match(section, /^breaker\.3=Name:RH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv$/m);
    assert.match(section, /^line\.4=Name:LH_Alternator_Line#Components:LH_Generator_Diode,LH_Generator_Feeder_Breaker#/m);
    assert.match(section, /^line\.6=Name:RH_Alternator_Line#Components:RH_Generator_Diode,RH_Generator_Feeder_Breaker#/m);
});

test("IEC_Einv generator feeder curve is a provisional 6752-100 proxy with known timing gaps", () => {
    const seconds = current => 80 / ((current / 100) ** 2 - 1);
    for (const [current, minimum, maximum] of [[200, 15, 65], [500, 2, 10]]) {
        assert.ok(seconds(current) >= minimum && seconds(current) <= maximum,
            `${current}% current must remain inside the published trip-time window`);
    }
    assert.equal(Number(seconds(110).toFixed(1)), 381.0,
        "The simulator curve does not reproduce the supplied 15-60 minute 110% estimate");
    assert.equal(Number(seconds(115).toFixed(1)), 248.1,
        "The simulator curve does not reproduce the supplied 15-60 minute 115% estimate");
    assert.equal(Number(seconds(105).toFixed(1)), 780.5,
        "The IEC proxy predicts a finite trip instead of the supplied 105-115% hold behavior");
    assert.ok(seconds(138) < 3600 && seconds(145) < 3600,
        "The IEC estimates at 138-145% are below the cited one-hour trip maximum");
    assert.equal(Number(seconds(138).toFixed(1)), 88.5);
    assert.equal(Number(seconds(145).toFixed(1)), 72.6);
    assert.equal(Number(seconds(300).toFixed(1)), 10.0,
        "The IEC proxy does not model a sub-0.5-second trip at 300 A");
    assert.equal(Number(seconds(1000).toFixed(2)), 0.81,
        "The IEC estimate at 1000% is below the published 1-4 second 6752-100 window");
    assert.equal(Number(seconds(129).toFixed(1)), 120.5,
        "The simulator curve estimates about 120.5 s at 129 A; this is not a manufacturer calibration point");

    const aircraft = [
        "lovis-dc3", "lovis-dc3-21-seat", "lovis-dc3-28-seat", "lovis-dc3-cargo",
        "lovis-dc3-sleeper", "lovis-c47", "lovis-c47-cargo", "lovis-c47-troop"
    ];
    for (const folder of aircraft) {
        const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", folder, "systems.cfg"), "utf8");
        assert.match(config, /^breaker\.2=Name:LH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv$/m, folder);
        assert.match(config, /^breaker\.3=Name:RH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv$/m, folder);
        assert.match(config, /^bus\.5=Name:LH_Eng_BUS$/m, folder);
        assert.match(config, /^bus\.6=Name:RH_Eng_BUS$/m, folder);
        assert.match(config, /^generator\.1=Name:LH_Alternator#SupplierCfg:LH_Generator_Supplier$/m, folder);
        assert.match(config, /^generator\.2=Name:RH_Alternator#SupplierCfg:RH_Generator_Supplier$/m, folder);
        assert.match(config, /^line\.4=Name:LH_Alternator_Line#Components:LH_Generator_Diode,LH_Generator_Feeder_Breaker#Connection:LH_Alternator,LH_Eng_BUS$/m, folder);
        assert.match(config, /^line\.6=Name:RH_Alternator_Line#Components:RH_Generator_Diode,RH_Generator_Feeder_Breaker#Connection:RH_Alternator,RH_Eng_BUS$/m, folder);
    }
});

test("generator click toggles ON/OFF and either wheel direction briefly resets to OFF", () => {
    const body = templates.match(/<Template Name="Lovis_Generator_Switch">([\s\S]*?)<\/Template>/)[1];
    assert.match(body, /<MOUSEFLAGS>LeftSingle\+WheelUp\+WheelDown<\/MOUSEFLAGS>/);
    for (const cockpit of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const interior = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
            "model.common", cockpit), "utf8");
        for (const engine of [1, 2])
            assert.match(interior, new RegExp(`<UseTemplate Name="Lovis_Generator_Switch">\\s*<NODE_ID>[^<]+</NODE_ID>\\s*<ID>${engine}</ID>`));
    }
    for (const engine of [1, 2]) {
        const code = name => decode(body.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))[1])
            .replace(/#ID#/g, engine);
        const position = `L:DUCKWORKS_SWITCH_DC_GEN${engine}_Position`;
        const master = `A:GENERAL ENG MASTER ALTERNATOR:${engine}`;
        const values = new Map([[position, 1], [master, 0], ["E:SIMULATION TIME", 100]]);
        const event = name => {
            values.set("M:Event", name);
            return runRpn(code("CALLBACKCODE"), values);
        };
        assert.deepEqual(event("LeftSingle"), [{name: "K:ALTERNATOR_ON", value: engine}]);
        assert.equal(values.get(position), 0);
        values.set(master, 1);
        assert.deepEqual(event("LeftSingle"), [{name: "K:ALTERNATOR_OFF", value: engine}]);
        assert.equal(values.get(position), 1);
        values.set(master, 0);
        for (const wheel of ["WheelUp", "WheelDown"]) {
            assert.deepEqual(event(wheel), [{name: "K:ALTERNATOR_OFF", value: engine}]);
            assert.equal(values.get(position), 2);
            assert.deepEqual(event("LeftSingle"), [], "click cannot latch or interrupt RESET");
            values.set("E:SIMULATION TIME", 100.5);
            assert.deepEqual(event(wheel), [], "repeated wheel input does not extend RESET");
            runRpn(code("UPDATE_CODE"), values);
            assert.equal(values.get(position), 2);
            values.set("E:SIMULATION TIME", 101);
            runRpn(code("UPDATE_CODE"), values);
            assert.equal(values.get(position), 1);
            values.set("E:SIMULATION TIME", 100);
        }
        event("WheelUp");
        values.set("E:SIMULATION TIME", 99);
        runRpn(code("UPDATE_CODE"), values);
        assert.equal(values.get(position), 1, "time reversal cannot leave RESET latched");
        values.set(master, 1);
        runRpn(code("UPDATE_CODE"), values);
        assert.equal(values.get(position), 0, "external master changes stay synchronized");
    }
});

test("generator RESET clears the saved trip; an uncleared native breaker relatches it on release", () => {
    for (const variant of ["classic", "retrofit"]) for (const engine of [1, 2]) {
        const f = generatorProtectionFixture(variant, engine);
        const position = `L:DUCKWORKS_SWITCH_DC_GEN${engine}_Position`;
        f.values.set(f.relay, 1);
        f.values.set(f.lineBreaker, 1);
        f.values.set(position, 2);
        f.tick(100);
        assert.equal(f.values.get(f.relay), 0, "RESET clears the saved relay trip");
        f.tick(100.1);
        assert.equal(f.values.get(f.relay), 0, "A held RESET keeps the saved trip cleared");
        f.values.set(position, 1);
        f.tick(100.2);
        assert.equal(f.values.get(f.relay), 1, "A breaker still pulled after RESET relatches the saved trip");

        const legacyTrip = generatorProtectionFixture(variant, engine);
        legacyTrip.values.set(legacyTrip.relay, 1);
        legacyTrip.values.set(position, 2);
        legacyTrip.tick(100);
        assert.equal(legacyTrip.values.get(legacyTrip.relay), 0);
    }
});

test("wheel RESET reaches the relay and feeder breaker before returning to OFF", () => {
    const body = templates.match(/<Template Name="Lovis_Generator_Switch">([\s\S]*?)<\/Template>/)[1];
    for (const variant of ["classic", "retrofit"]) for (const engine of [1, 2]) {
        const f = generatorProtectionFixture(variant, engine);
        const code = name => decode(body.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))[1])
            .replace(/#ID#/g, engine);
        const position = `L:DUCKWORKS_SWITCH_DC_GEN${engine}_Position`;
        f.values.set(position, 1);
        f.values.set(`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 0);
        f.values.set("E:SIMULATION TIME", 100);
        runRpn(templateCode("Lovis_Generator_Isolation", engine), f.values);
        f.values.set(f.relay, 1);
        f.values.set(f.lineBreaker, 1);
        f.values.set("M:Event", "WheelUp");
        runRpn(code("CALLBACKCODE"), f.values);
        const events = runRpn(templateCode("Lovis_Generator_Isolation", engine), f.values);
        assert.deepEqual(events.filter(event => event.name === "K:ELECTRICAL_ALTERNATOR_BREAKER_TOGGLE"),
            [{name: "K:ELECTRICAL_ALTERNATOR_BREAKER_TOGGLE", parameters: [engine + 4, engine]}]);
        f.tick(100.1);
        assert.equal(f.values.get(f.relay), 0);
        f.values.set(f.lineBreaker, 0);
        f.values.set("E:SIMULATION TIME", 101);
        runRpn(code("UPDATE_CODE"), f.values);
        f.tick(101.1);
        assert.equal(f.values.get(position), 1);
        assert.equal(f.values.get(f.relay), 0);
    }
});

test("generator RESET toggles a pulled native feeder breaker once per switch entry", () => {
    for (const cockpit of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const interior = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
            "model.common", cockpit), "utf8");
        for (const engine of [1, 2]) {
            const use = interior.match(new RegExp(`<UseTemplate Name="Lovis_Generator_Isolation">\\s*<ID>${engine}</ID>([\\s\\S]*?)</UseTemplate>`));
            assert.ok(use, `${cockpit}: generator ${engine} isolation template is missing`);
            assert.match(use[1], new RegExp(`<SOURCE_BUS_INDEX>${engine + 4}</SOURCE_BUS_INDEX>`),
                `${cockpit}: generator ${engine} breaker must use its electrical source bus`);
        }
    }

    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Generator_Isolation", engine);
        const position = `L:DUCKWORKS_SWITCH_DC_GEN${engine}_Position`;
        const line = generatorLine(engine);
        const breaker = `A:LINE BREAKER PULLED:${line}`;
        const active = `L:1:Lovis_Gen${engine}_Breaker_Reset_Active`;
        const initialized = `L:1:Lovis_Gen${engine}_Breaker_Reset_Initialized`;
        const event = {
            name: "K:ELECTRICAL_ALTERNATOR_BREAKER_TOGGLE",
            parameters: [engine + 4, engine]
        };
        const values = new Map([
            ["L:Lovis_Persistence_Ready", 2], [position, 1], [breaker, 1],
            [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
            [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1],
            [`A:GENERAL ENG RPM:${engine}`, 1300],
            [`A:LINE CONNECTION ON:${line}`, 1]
        ]);

        assert.deepEqual(runRpn(code, values), [],
            "Initialization must not trigger a breaker reset before a new pilot action");
        assert.equal(values.get(initialized), 1);
        assert.equal(values.get(active), 0);
        values.set(position, 2);
        assert.deepEqual(runRpn(code, values), [event]);
        assert.deepEqual(runRpn(code, values), [], "Holding RESET must not toggle repeatedly");
        values.set(breaker, 0);
        assert.deepEqual(runRpn(code, values), []);
        values.set(breaker, 1);
        assert.deepEqual(runRpn(code, values), [], "A trip while RESET is held is not reset again");
        values.set(position, 1);
        assert.deepEqual(runRpn(code, values), []);
        values.set(position, 2);
        assert.deepEqual(runRpn(code, values), [event], "A fresh RESET entry may retry once");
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
        for (const trigger of [failure, relay, `L:Lovis_Test_Fail_Gen${engine}`,
            `L:Lovis_Test_Fail_GenReg${engine}`]) {
            const values = new Map([["L:Lovis_Persistence_Ready", 2], ["E:SIMULATION TIME", 10],
                [trigger, 1], [line, 1], [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
                [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1],
                [`A:GENERAL ENG RPM:${engine}`, 1300]]);
            assert.deepEqual(runRpn(code, values), [event]);
            assert.equal(values.get(trigger), 1, "Controller never changes the owner/test input");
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
        if (name === "dc3_interior.xml") {
            for (const pressure of [0, 60, 100, 120]) {
                const values = new Map([["L:Lovis_Sperry_Oil_Psi", pressure],
                    ["L:Lovis_Hyd_System_Pressure_Psi", 875], ["L:hydpumpcount", 7]]);
                runRpn(code, values);
                assert.ok(Math.abs(values.get("L:Test_AP_Pressure") - Math.min(200, pressure * 1.6783)) < 1e-8);
            }
            continue;
        }
        // Retrofit: selector is secured aft, so the original Duckworks code shows system pressure / 10.
        for (const [combustion, pumpCount, expected] of [[0, 0, 0], [0, 7, 87.5], [1, 7, 87.5]]) {
            const values = new Map([["A:General eng combustion:1", combustion],
                ["L:HydPumpSelectorHandle", 0], ["L:totalhydraulicpress", 30], ["L:hydpumpcount", pumpCount]]);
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
        if (name === "dc3_interior.xml") {
            const h = sperryHarness();
            for (const [rpm, suction, expected] of [
                [0, 0, 0], [800, 4.9, 2.5], [1000, 4.9, 3.75], [1400, 4.9, 4], [1700, 6.9, 5]
            ]) {
                h.frame({"GENERAL ENG RPM:1":rpm, "SUCTION PRESSURE":suction});
                const vacuum = h.values.get("L:Lovis_Sperry_Vacuum");
                assert.equal(vacuum, expected);
                const machine = new StrictRpnMachine({"L:Lovis_Sperry_Vacuum":vacuum}).execute(code);
                assert.deepEqual(machine.stack, [expected]);
                h.frame({"L:APhydroValve":0,"L:Duckworks_Switch_AP_Emergency_Position":0});
                assert.equal(h.values.get("L:Lovis_Sperry_Vacuum"), expected, "Hydraulic valves do not drive vacuum");
            }
            continue;
        }
        // Retrofit: Sperry unit removed; the differential needle is fixed at zero.
        assert.deepEqual(new StrictRpnMachine({"A:SUCTION PRESSURE": 4.9, "A:GENERAL ENG RPM:1": 1700}).execute(code).stack, [0], name);
    }
});

test("de-icer pressure gauge uses an eight-second stage proxy in both variants", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        const component = source.match(/<Component ID="Lovis_Deice_Boot_Cycle_Overrides">([\s\S]*?)<\/Component>/);
        assert.ok(component, `${name}: missing de-icer gauge component`);
        assert.equal((source.match(/<ANIM_NAME>GAUGE_ndl_eng2_HydPress<\/ANIM_NAME>/g) || []).length, 1);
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
        assert.equal(readAt(7.99), 80, `${name}: no pulse before the 8-second boundary`);
        assert.equal(readAt(8), 65, `${name}: 1.5 PSI dip at the 8-second boundary`);
        assert.equal(readAt(9.21), 80, `${name}: pulse ends after 1.2 seconds`);
        assert.equal(readAt(16), 65, `${name}: next stage pulse occurs at 16 seconds`);
        assert.equal(readAt(8, 550), 0, `${name}: low-RPM gate`);
        assert.equal(readAt(8, 2500, 0), 0, `${name}: switch gate`);
    }
});

test("Retrofit electronic autopilot has no Sperry controls or hydraulic disconnects", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    assert.doesNotMatch(classic, /<Update Frequency="5">[\s\S]*?K:AP_MASTER/);
    const source = readCockpitRpn("dc3_interior_retrofit.xml");
    assert.doesNotMatch(source, /K:AP_MASTER\)\s*<\/(Update|UPDATE_CODE)>|1 \(&gt;K:AP_MASTER\)\s*\}/, "no forced AP disconnect");
    assert.doesNotMatch(source, /Duckworks_Switch_AP_Emergency_Template|Duckworks_Hydraulic_Pump_Template/);
    assert.doesNotMatch(source, /\(&gt;L:(APhydroValve|HydPumpSelectorHandle|Duckworks_Switch_AP_Emergency_Position), bool\)\s*<\/(ONVAR|OFFVAR)>/);
    for (const node of ["APhydroValve", "AutoPilotMaster", "HydPumpSelectorHandle",
        "SPERRY_Switch_dgcage", "SPERRY_Switch_althold", "SPERRY_Switch_hdghold", "SPERRY_Switch_AP_master",
        "SPERRY_Switch_heading_cage", "SPERRY_knob_desired_heading", "SPERRY_knob_pitchadjust",
        "SPERRY_knob_attitude_wing", "SPERRY_switch_lights"]) {
        const component = source.match(new RegExp(`<Component ID="${node}" Node="${node}">([\\s\\S]*?)</Component>`));
        assert.ok(component, `${node}: fixed component`);
        assert.match(component[1], /INOP/, `${node}: INOP placard`);
        assert.doesNotMatch(component[1], /CALLBACKCODE|LeftSingle|<CURSOR>/, `${node}: not clickable`);
        for (const match of component[1].matchAll(/<ANIM_CODE>([^<]*)<\/ANIM_CODE>/g))
            assert.match(match[1].trim(), /^\d+$/, `${node}: fixed position`);
    }
    const sperry = source.match(/<Component ID="SPERRY">([\s\S]*?)<Component ID="cowl_flaps">/)[1];
    assert.doesNotMatch(sperry, /\(&gt;K:|\(&gt;L:|\(A:|\(L:/, "Sperry panel neither reads nor commands sim state");
    assert.match(sperry, /<EMISSIVE_CODE>0<\/EMISSIVE_CODE>/, "Sperry AP lamp dark");
    assert.doesNotMatch(source, /Name="ASOBO_LIGHTING_Knob_Potentiometer_Template">\s*<NODE_ID>SPERRY_/);
    assert.doesNotMatch(source, /'Sperry Heading Reference'<\/TOOLTIP_TITLE>/, "shared heading bug is not labelled Sperry");
    assert.ok(source.includes("<NODE_ID>DC3_nonAP_heading</NODE_ID>"), "shared heading bug remains operable");
    assert.ok(source.includes("<ANIM_CODE>(L:APhydroValve, bool) 0 == (L:HydPumpSelectorHandle,bool) &amp;&amp; if{ (A:Suction Pressure,inHg) 10 * } els{ 0 }</ANIM_CODE>"),
        "secondary suction needle uses the original Duckworks expression");
    const original = "(A:General eng combustion:1,bool) 0 != (L:HydPumpSelectorHandle,bool) 1 ==  and if{";
    assert.ok(source.includes(original), "front hydraulic gauge uses the original Duckworks expression");
    const gauge = source.match(/<ANIM_NAME>GAUGE_ndl_eng1_HydPress<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
    const values = new Map([["A:General eng combustion:1", 1], ["L:HydPumpSelectorHandle", 0],
        ["L:totalhydraulicpress", 850 / 30], ["L:hydpumpcount", 850 / 125]]);
    runRpn(decode(gauge[1]) + " (>L:Test_Gauge_Frames, number)", values);
    assert.ok(Math.abs(values.get("L:Test_Gauge_Frames") - 85) < 1e-9, "850 PSI system pressure reads on the side-gauge scale");
});

test("Retrofit KAP140 power follows the avionics master, not the battery alone", () => {
    const source = readCockpitRpn("dc3_interior_retrofit.xml");
    const update = source.match(/<Update Frequency="1">((?:(?!<\/Update>)[\s\S])*?43 \(&gt;K:ELECTRICAL_CIRCUIT_TOGGLE\)[\s\S]*?)<\/Update>/);
    assert.ok(update, "KAP140 circuit is synchronised with the avionics master");
    for (const [avionics, autopilot, toggles] of [[0, 1, true], [1, 0, true], [1, 1, false], [0, 0, false]]) {
        const values = new Map([["A:CIRCUIT ON:Avionics_1", avionics], ["A:CIRCUIT ON:43", autopilot],
            ["A:CIRCUIT ON:29", avionics], ["A:CIRCUIT ON:30", avionics]]);
        const events = runRpn(decode(update[1]), values);
        assert.deepEqual(events.filter(event => event.value === 43).map(event => event.name),
            toggles ? ["K:ELECTRICAL_CIRCUIT_TOGGLE"] : [], `avionics ${avionics}, KAP140 ${autopilot}`);
    }
    const panel = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "panel.retrofit", "panel.xml"), "utf8");
    assert.match(panel, /CIRCUIT ON:43/, "KAP140 gauge remains gated on its circuit");
});

test("Retrofit cockpits carry INOP placards for the AP lever and engine pump selector; Classic does not", () => {
    const placards = ["Lovis_Autopilot_Inop_Placard", "Lovis_Pump_Selector_Inop_Placard"];
    for (const [directory, modelName] of [["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
        ["model.PaxCargoMOD", "dc3_PaxCargo"], ["model.PaxLeftDoor", "dc3PAXL"], ["model.Cargo", "dc3_Cargo"],
        ["model.PaxCargo", "dc3_PaxCargo"], ["model.PaxRightDoor", "dc3PAXR"]]) {
        const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", directory,
            modelName + "_interior_LOD00.gltf"), "utf8"));
        const names = model.nodes.map(node => node.name);
        const retrofit = directory.endsWith("MOD");
        for (const name of placards) {
            assert.equal(names.includes(name), retrofit, `${directory}: ${name}`);
            if (retrofit) assert.ok(model.scenes[model.scene || 0].nodes.includes(names.indexOf(name)), `${directory}: ${name} rendered`);
        }
    }
});

const sperrySelectorTemplate = cockpits[0].match(/<Template Name="Lovis_Sperry_Pump_Selector">([\s\S]*?)<\/Template>/)[1];
const sperrySelectorUpdate = parseStrictRpn(decode(sperrySelectorTemplate.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]));
const sperrySelectorAnimation = parseStrictRpn(decode(sperrySelectorTemplate.match(/<ANIM_NAME>HydPumpSelectorHandle_anim<\/ANIM_NAME>[\s\S]*?<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]));

function sperryHarness(initial = {}) {
    const Controller = require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    const values = new Map(Object.entries({
        "E:SIMULATION TIME": 1, "MOTION SIMULATION": 1, "AUTOPILOT MASTER": 0,
        "AUTOPILOT ALTITUDE LOCK":0, "AUTOPILOT VERTICAL HOLD":0,
        "AUTOPILOT NAV1 LOCK":0, "AUTOPILOT APPROACH HOLD":0, "AUTO COORDINATION":0,
        "L:Duckworks_Switch_AP_Emergency_Position": 1,
        "PLANE HEADING DEGREES TRUE":359, "PLANE HEADING DEGREES MAGNETIC":359,
        "PLANE BANK DEGREES": 0, "PLANE PITCH DEGREES":-2.5,
        "RUDDER POSITION":0, "AILERON POSITION":0, "ELEVATOR POSITION":0,
        "L:Lovis_Sperry_Controls_Initialized":1,
        "L:Lovis_Sperry_Rudder_Speed":3,"L:Lovis_Sperry_Aileron_Speed":3,
        "L:Lovis_Sperry_Elevator_Speed":3,
        "L:Lovis_Sperry_Dg_Offset": 0, "L:Lovis_Sperry_Course": 359,
        "L:Lovis_Sperry_Bank": 0, "L:Lovis_Sperry_Pitch": 2.5,
        "GENERAL ENG RPM:1": 1200, "GENERAL ENG RPM:2": 0,
        "L:HydPumpSelectorHandle": 0, "L:APhydroValve": 1,
        "L:Lovis_Sperry_Blue_Lever_Position": 0,
        "L:Lovis_Hyd_Effective_Reservoir_Pct": 80, "SUCTION PRESSURE": 4.9,
        "L:SPERRY_dgcage": 0, "L:sperrycomplock": 0, "CIRCUIT ON:43": 1,
        "L:Lovis_Gyro_Wear":0, "L:Lovis_Gyro_Effects_Enabled":0, "L:Lovis_Gyro_Seized":0,
        ...initial
    }));
    const outputs = [], errors = [];
    const controller = new Controller({
        get: name => values.get(name),
        set: (name, unit, value) => {
            outputs.push({name, unit, value});
            if (!name.startsWith("K:")) values.set(name, value);
            else {
                const input = {"K:RUDDER_SET":"RUDDER POSITION","K:AILERON_SET":"AILERON POSITION",
                    "K:ELEVATOR_SET":"ELEVATOR POSITION"}[name];
                assert.ok(input, "The custom Sperry must not command native AP modes: " + name);
                assert.ok(Number.isInteger(value) && Math.abs(value) <= 16384);
                values.set(input, -value);
            }
        },
        report: message => errors.push(message)
    });
    controller.inputsReady = true;
    const selector = new StrictRpnMachine({}, (_machine, name, value) => {
        if (name === "L:Lovis_Sperry_Blue_Lever_Position") values.set(name, value);
    });
    let nextSelectorUpdate = 0;
    const frame = changes => {
        values.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME") + 0.1);
        for (const [name, value] of Object.entries(changes || {})) values.set(name, value);
        selector.set("E:SIMULATION TIME", values.get("E:SIMULATION TIME"));
        selector.set("L:HydPumpSelectorHandle", values.get("L:HydPumpSelectorHandle"));
        selector.set("L:Lovis_Sperry_Blue_Lever_Position", values.get("L:Lovis_Sperry_Blue_Lever_Position"));
        if (values.get("E:SIMULATION TIME") + 1e-8 >= nextSelectorUpdate) {
            selector.execute(sperrySelectorUpdate);
            nextSelectorUpdate = values.get("E:SIMULATION TIME") + 0.5;
        }
        selector.execute(sperrySelectorAnimation);
        assert.equal(selector.stack.length, 1);
        assert.equal(selector.pop(), values.get("L:Lovis_Sperry_Blue_Lever_Position"),
            "Published position is exactly the model animation frame");
        outputs.length = 0;
        controller.update();
        return outputs.filter(output => output.name.startsWith("K:"));
    };
    const forward = () => {
        let commands = frame({"L:HydPumpSelectorHandle":1});
        for (let i=0;i<40 && values.get("L:Lovis_Sperry_Blue_Lever_Position") < 1;++i)
            commands = frame();
        assert.equal(values.get("L:Lovis_Sperry_Blue_Lever_Position"), 1);
        return commands;
    };
    const engage = () => {
        frame();
        for (let i=0;i<250;++i) frame();
        forward();
        assert.equal(controller.owned, true);
    };
    return {controller, values, outputs, errors, frame, forward, engage};
}

test("Sperry cold gyros drift, erect with suction and do not silently realign heading", () => {
    const h = sperryHarness({"GENERAL ENG RPM:1":0,"SUCTION PRESSURE":0,
        "PLANE HEADING DEGREES TRUE":0,"PLANE HEADING DEGREES MAGNETIC":0,
        "PLANE PITCH DEGREES":0});
    h.frame();
    assert.ok(h.values.get("L:Lovis_Sperry_Dg") > 10);
    assert.ok(h.values.get("L:Lovis_Sperry_Gyro_Pitch") > 10);
    assert.ok(h.values.get("L:Lovis_Sperry_Gyro_Bank") < -10);
    const initialDg=h.values.get("L:Lovis_Sperry_Dg");
    for(let i=0;i<600;i++)h.frame();
    assert.ok(h.values.get("L:Lovis_Sperry_Dg") > initialDg);
    const fallenDg=h.values.get("L:Lovis_Sperry_Dg");
    for(let i=0;i<700;i++)h.frame({"GENERAL ENG RPM:1":1200,"SUCTION PRESSURE":4.9});
    assert.ok(Math.abs(h.values.get("L:Lovis_Sperry_Gyro_Pitch")) < 0.2);
    assert.ok(Math.abs(h.values.get("L:Lovis_Sperry_Gyro_Bank")) < 0.2);
    assert.equal(h.values.get("L:Lovis_Sperry_Dg"),fallenDg);
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"),0);
    const afterPower=h.values.get("L:Lovis_Sperry_Gyro_Bank");
    for(let i=0;i<900;i++)h.frame({"GENERAL ENG RPM:1":0,"SUCTION PRESSURE":0});
    assert.ok(h.values.get("L:Lovis_Sperry_Gyro_Bank") < afterPower-5);
    assert.ok(h.values.get("L:Lovis_Sperry_Dg") > fallenDg+5);
});

test("Sperry gyro wear produces bounded progressive drift and lag only with effects enabled", () => {
    const drift = (wear, enabled = 1) => {
        const h=sperryHarness({"L:Lovis_Gyro_Wear":wear,"L:Lovis_Gyro_Effects_Enabled":enabled,
            "PLANE HEADING DEGREES TRUE":0,"PLANE HEADING DEGREES MAGNETIC":0});
        h.frame();
        h.controller.spin=1;
        for(let i=0;i<9000;i++)h.frame();
        return h.values.get("L:Lovis_Sperry_Dg");
    };
    assert.ok(Math.abs(drift(0)-1.5)<0.001,"Healthy baseline: 1.5 degrees in 15 minutes");
    assert.ok(Math.abs(drift(40)-5.5)<0.001,"Worn gyro: measurable accelerated precession");
    assert.equal(drift(89,0),0,"TRACK ONLY adds neither wear drift nor lag");
    const h=sperryHarness({"L:Lovis_Gyro_Wear":70,"L:Lovis_Gyro_Effects_Enabled":1});
    h.frame();h.controller.spin=1;
    h.frame({"PLANE HEADING DEGREES TRUE":9,"PLANE HEADING DEGREES MAGNETIC":9,
        "PLANE BANK DEGREES":-20});
    assert.ok(h.values.get("L:Lovis_Sperry_Dg")>359 || h.values.get("L:Lovis_Sperry_Dg")<2,
        "Worn card lags a heading step");
    assert.ok(h.values.get("L:Lovis_Sperry_Gyro_Bank")>0 &&
        h.values.get("L:Lovis_Sperry_Gyro_Bank")<5,"Worn attitude indication lags bank");
    for(let i=0;i<2000;i++)h.frame();
    assert.ok(Math.abs(h.values.get("L:Lovis_Sperry_Gyro_Bank")-22.4)<0.01,
        "Prolonged-turn error remains within the modeled 3-degree bound");
});

test("Sperry gyro wear hunting is bounded and seizure releases without centering", () => {
    const h=sperryHarness();
    h.engage();
    h.frame({"L:Lovis_Gyro_Wear":89,"L:Lovis_Gyro_Effects_Enabled":1});
    let maximum=0;
    for(let i=0;i<600;i++) {
        h.frame();
        maximum=Math.max(maximum,Math.abs(h.values.get("L:Lovis_Gyro_Hunting_Reference")));
    }
    assert.ok(maximum>2.7 && maximum<=3,"Reference hunting remains within +/-3 degrees");
    const before=["L:Lovis_Sperry_Dg","L:Lovis_Sperry_Gyro_Pitch","L:Lovis_Sperry_Gyro_Bank"]
        .map(name=>h.values.get(name));
    const controls=["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"].map(name=>h.values.get(name));
    assert.deepEqual(h.frame({"L:Lovis_Gyro_Wear":90}),[]);
    assert.equal(h.controller.owned,false);
    assert.equal(h.values.get("L:Lovis_Sperry_Status"),14);
    assert.deepEqual(["L:Lovis_Sperry_Dg","L:Lovis_Sperry_Gyro_Pitch","L:Lovis_Sperry_Gyro_Bank"]
        .map(name=>h.values.get(name)),before);
    assert.deepEqual(["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"].map(name=>h.values.get(name)),controls);
    h.frame({"L:HydPumpSelectorHandle":0});h.forward();
    assert.equal(h.controller.owned,false,"Seized gyros refuse re-engagement");
    h.frame({"L:HydPumpSelectorHandle":0,"L:Lovis_Gyro_Effects_Enabled":0});
    h.forward();
    assert.notEqual(h.values.get("L:Lovis_Sperry_Status"),14,"Disabling effects removes seizure consequence");
});

test("Sperry gyro coast-down takes three to four minutes to five percent rotor speed", () => {
    const h=sperryHarness({"L:SPERRY_dgcage":1,"L:sperrycomplock":1});
    h.frame();h.controller.spin=1;
    let elapsed=0;
    do {h.frame({"GENERAL ENG RPM:1":0,"SUCTION PRESSURE":0});elapsed+=0.1;}
    while(h.values.get("L:Lovis_Gyro_SpinRPM")>600);
    assert.ok(elapsed>=180 && elapsed<=240,"Measured coast-down: "+elapsed);
    assert.equal(h.values.get("L:Lovis_Gyro_Caged_HDG"),1);
    assert.equal(h.values.get("L:Lovis_Gyro_Caged_ATT"),1);
});

test("main attitude inertia honors the cage without changing uncaged suction behavior", () => {
    const component = cockpits[0].match(/<Component ID="Lovis_Gyro_Inertia_Overrides">([\s\S]*?)<\/Component>/);
    assert.ok(component);
    for (const [name, native, expected] of [
        ["Pitch", "PITCH", [30, 45, 62]],
        ["Bank", "BANK", [198, 189, 188]]
    ]) {
        const animation = component[1].match(new RegExp(
            "<ANIM_NAME>GAUGE_Attitude_" + name + "<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>"));
        assert.ok(animation, name);
        const code = parseStrictRpn(decode(animation[1]));
        for (const [suction, cage, result] of [
            [0, 0, expected[0]], [1.5, 0, expected[1]], [4, 0, expected[2]],
            [0, 1, expected[2]], [1.5, 1, expected[2]]
        ]) {
            const machine = new StrictRpnMachine();
            machine.set("A:SUCTION PRESSURE", suction);
            machine.set("A:ATTITUDE CAGE", cage);
            machine.set("A:ATTITUDE INDICATOR " + native + " DEGREES", native === "PITCH" ? 4 : 8);
            machine.execute(code);
            assert.equal(machine.stack.length, 1);
            assert.equal(machine.pop(), result, `${name}: suction=${suction}, cage=${cage}`);
        }
    }
});

test("main attitude cage tooltip follows native cage state rather than cached input state", () => {
    for (const cockpit of cockpits) {
        const control=cockpit.match(/<NODE_ID>SWITCH_Att_cage<\/NODE_ID>([\s\S]*?)<\/UseTemplate>/);
        assert.ok(control);
        assert.match(control[1],/<SIMVAR_TO_WATCH_0>ATTITUDE CAGE<\/SIMVAR_TO_WATCH_0>/);
        const value=control[1].match(/<TT_VALUE>([\s\S]*?)<\/TT_VALUE>/);
        assert.ok(value);
        // The numeric evaluator substitutes only the two display strings.
        const code=parseStrictRpn(decode(value[1]).replace("'Caged'","1").replace("'Uncaged'","0"));
        for (const cage of [0,1]) {
            const machine=new StrictRpnMachine();
            machine.set("A:ATTITUDE CAGE",cage);
            machine.execute(code);
            assert.equal(machine.pop(),cage);
            assert.equal(machine.stack.length,0);
            assert.deepEqual(machine.events,[],"Reading the tooltip must not change the cage");
        }
    }
});

test("Sperry cage tooltips follow each actual cage state independently", () => {
    for (const [node, variable, other] of [
        ["SPERRY_Switch_dgcage", "L:SPERRY_dgcage", "L:sperrycomplock"],
        ["SPERRY_Switch_heading_cage", "L:sperrycomplock", "L:SPERRY_dgcage"]
    ]) {
        const control=cockpits[0].match(new RegExp(
            "<NODE_ID>"+node+"<\\/NODE_ID>([\\s\\S]*?)<\\/UseTemplate>"));
        assert.ok(control, node);
        assert.match(control[1],/<TT_VALUE_IS_DYNAMIC>True<\/TT_VALUE_IS_DYNAMIC>/);
        const value=control[1].match(/<TT_VALUE>([\s\S]*?)<\/TT_VALUE>/);
        assert.ok(value, node);
        const code=parseStrictRpn(decode(value[1]).replace("'Caged'","1").replace("'Uncaged'","0"));
        const machine=new StrictRpnMachine();
        for (const cage of [1,0,1,0]) {
            machine.set(variable,cage);
            machine.set(other,1-cage);
            machine.execute(code);
            assert.equal(machine.pop(),cage,node+": cage="+cage);
            assert.equal(machine.stack.length,0);
            assert.deepEqual(machine.events,[],"Reading the tooltip must not change the cage");
            assert.equal(machine.get(variable),cage);
            assert.equal(machine.get(other),1-cage);
        }
    }
});

test("Sperry cold heading offset is applied only when its cage is off", () => {
    for (const [caged, expected] of [[0, 14], [1, 359]]) {
        const h = sperryHarness({"GENERAL ENG RPM:1":0, "SUCTION PRESSURE":0,
            "L:sperrycomplock":caged});
        h.frame();
        assert.equal(h.values.get("L:Lovis_Sperry_Dg"), expected);
    }
});

test("Sperry caging holds both gyros despite loss of vacuum", () => {
    const h=sperryHarness({"GENERAL ENG RPM:1":0,"SUCTION PRESSURE":0,
        "L:SPERRY_dgcage":1,"L:sperrycomplock":1});
    h.frame();
    const heading=h.values.get("L:Lovis_Sperry_Dg");
    for(let i=0;i<1000;i++)h.frame();
    assert.equal(h.values.get("L:Lovis_Sperry_Dg"),heading);
    assert.equal(h.values.get("L:Lovis_Sperry_Gyro_Pitch"),0);
    assert.equal(h.values.get("L:Lovis_Sperry_Gyro_Bank"),0);
});

test("Sperry lever owns three surfaces without native modes and respects bypass, override and load state", () => {
    const h = sperryHarness();
    h.engage();
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 1);
    assert.equal(h.values.get("L:Lovis_Sperry_Course"), 359);
    assert.equal(h.values.get("L:Lovis_Sperry_Pitch"), 2.5);
    assert.deepEqual(h.frame().map(o => o.name), ["K:RUDDER_SET","K:AILERON_SET","K:ELEVATOR_SET"]);
    assert.equal(h.values.get("AUTOPILOT MASTER"), 0);
    assert.equal(h.controller.handleKey("AXIS_ELEVATOR_SET", 100), true, "Ignore stationary-axis noise");
    assert.equal(h.controller.handleKey("AXIS_ELEVATOR_SET", 4916), false, "Deliberate input returns to pilot");
    assert.equal(h.values.get("L:Lovis_Sperry_Status"), 4);
    assert.deepEqual(h.frame(), [], "An external OFF is never undone");
    h.frame({"L:HydPumpSelectorHandle": 0});
    h.forward();
    assert.equal(h.controller.owned, true);
    assert.deepEqual(h.frame({"L:HydPumpSelectorHandle": 0}), [], "No forced centering at bypass");
    assert.equal(h.values.get("L:Duckworks_Switch_AP_Emergency_Position"), 1, "Normal release leaves isolation ON");
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);

    const loaded = sperryHarness({"L:HydPumpSelectorHandle": 1});
    assert.deepEqual(loaded.frame(), [], "Loading with lever forward does not operate controls");
    for (let i=0;i<250;++i) assert.deepEqual(loaded.frame(), []);
    assert.equal(loaded.values.get("L:Lovis_Sperry_Ready"), 1);
    assert.equal(loaded.controller.owned, false, "Warm supplies cannot engage a forward-loaded lever");
    const unavailable = sperryHarness();
    unavailable.frame();
    unavailable.frame({"L:APhydroValve":0});
    unavailable.forward();
    unavailable.frame({"L:APhydroValve":1});
    assert.equal(unavailable.controller.owned, false, "Restored supply requires lever reselection");
    const unconnected = sperryHarness();
    unconnected.controller.inputsReady = false;
    unconnected.frame();
    unconnected.forward();
    assert.equal(unconnected.values.get("L:Lovis_Sperry_Status"), 6);
    const incompatible = sperryHarness();
    incompatible.engage();
    assert.deepEqual(incompatible.frame({"AUTOPILOT MASTER":1}), []);
    assert.equal(incompatible.values.get("L:Lovis_Sperry_Status"), 8);
    assert.deepEqual(incompatible.frame(), [], "Do not silently adopt a modern altitude mode");
});

test("Sperry aileron settles in both directions with the observed event polarity", () => {
    for (const command of [-2, 2]) {
        const h = sperryHarness();
        h.engage();
        for (let i=0;i<80;++i) h.frame({"L:Lovis_Sperry_Bank":command});
        assert.ok(Math.abs(h.values.get("AILERON POSITION") / 16384 - command / 20) < 0.01,
            `Aileron input should settle toward bank reference ${command}`);
        assert.ok(Math.abs(h.values.get("L:Lovis_Sperry_Aileron_Followup")) < 0.2);
    }
});

test("Sperry rudder and elevator settle with the observed event polarity", () => {
    for (const [axis, input, reference, base, gain] of [
        ["Rudder","RUDDER POSITION","L:Lovis_Sperry_Course",359,12],
        ["Elevator","ELEVATOR POSITION","L:Lovis_Sperry_Pitch",2.5,10]
    ]) {
        for (const offset of [-1, 1]) {
            const h = sperryHarness();
            h.engage();
            for (let i=0;i<80;++i) h.frame({[reference]:base + offset});
            assert.ok(Math.abs(h.values.get(input) / 16384 - offset / gain) < 0.01,
                `${axis} input should settle toward reference offset ${offset}`);
        }
    }
});

test("Sperry large turns retain rudder authority and use independent pilot course and bank commands", () => {
    for (const speed of [1,3,6]) {
        for (const offset of [-60,60]) {
            const h = sperryHarness({"L:Lovis_Sperry_Rudder_Speed":speed});
            h.engage();
            for (let i=0;i<300;++i) {
                h.frame({"L:Lovis_Sperry_Course":359 + offset});
                assert.equal(h.values.get("AILERON POSITION"), 0,
                    "Bank remains the pilot's independent command");
                assert.equal(h.values.get("L:Lovis_Sperry_Course"),359 + offset,
                    "Do not silently replace the selected course");
            }
            assert.ok(Math.abs(h.values.get("RUDDER POSITION") / 16384) > 0.9,
                "Do not impose the unverified heading-error or reduced-rudder cap");
            assert.ok(Math.sign(h.values.get("RUDDER POSITION")) === Math.sign(offset));
            const bank = Math.sign(offset) * 15;
            for (let i=0;i<80;++i) h.frame({"L:Lovis_Sperry_Bank":bank});
            assert.ok(Math.abs(h.values.get("AILERON POSITION") / 16384 - bank / 20) < 0.02,
                "The pilot's bank knob drives aileron alongside the course command");
            for (let i=0;i<300;++i)
                h.frame({"PLANE HEADING DEGREES TRUE":359 + offset});
            assert.ok(Math.abs(h.values.get("RUDDER POSITION") / 16384) < 0.02,
                "Heading feedback centers rudder without replacing the selected course");
            assert.ok(Math.abs(h.values.get("AILERON POSITION") / 16384 - bank / 20) < 0.02,
                "Heading recovery must not capture or cancel the independent bank command");
            assert.equal(h.values.get("L:Lovis_Sperry_Course"),359 + offset);
            assert.equal(h.values.get("L:Lovis_Sperry_Bank"),bank);
            assert.equal(h.controller.owned,true);
            assert.equal(h.controller.handleKey("AXIS_RUDDER_SET",4916),false);
            assert.equal(h.controller.owned,false,"Pilot override remains available");
            assert.deepEqual(h.frame({"L:HydPumpSelectorHandle":0}),[]);
        }
    }
});

test("Sperry engagement waits for the full-forward animation while oil pressure remains available", () => {
    const h = sperryHarness();
    h.frame();
    for (let i=0;i<250;++i) h.frame();
    assert.deepEqual(h.frame({"L:HydPumpSelectorHandle":1}), []);
    assert.equal(h.values.get("L:Lovis_Sperry_Status"), 13);
    let sawIntermediateTravel = false;
    for (let i=0;i<40;++i) {
        const commands = h.frame();
        const position = h.values.get("L:Lovis_Sperry_Blue_Lever_Position");
        if (position === 1) {
            assert.equal(commands.length, 3);
            break;
        }
        sawIntermediateTravel ||= position > 0;
        assert.deepEqual(commands, [], "No servo motion before full forward");
        assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120);
    }
    assert.equal(sawIntermediateTravel, true, "Exercise real interpolated animation frames");
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 1);
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120);
    assert.deepEqual(h.frame({"L:HydPumpSelectorHandle":0}), []);
    assert.equal(h.values.get("L:Lovis_Sperry_Blue_Lever_Position"), 1,
        "Aft command releases before the return animation starts");
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120);
    assert.match(sperrySelectorTemplate, /<ANIM_NAME>HydPumpSelectorHandle_anim<\/ANIM_NAME>\s*<ANIM_LAG>0<\/ANIM_LAG>/,
        "No second native lag after the authoritative animation frame");
    const retrofit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
        "model.common", "dc3_interior_retrofit.xml"), "utf8");
    assert.match(retrofit, /<Component ID="HydPumpSelectorHandle" Node="HydPumpSelectorHandle">/);
    assert.doesNotMatch(retrofit, /Lovis_Sperry_Pump_Selector/);
});

test("Sperry pending engagement is cancelled by bypass, isolation or deliberate pilot input", () => {
    for (const action of [
        {"L:HydPumpSelectorHandle":0},
        {"L:APhydroValve":0},
        {"L:Duckworks_Switch_AP_Emergency_Position":0},
        "AXIS_RUDDER_SET", "AXIS_AILERONS_SET", "AXIS_ELEVATOR_SET", "AUTOPILOT_OFF"
    ]) {
        const h = sperryHarness();
        h.frame();
        for (let i=0;i<250;++i) h.frame();
        h.frame({"L:HydPumpSelectorHandle":1});
        assert.equal(h.controller.pendingEngagement, true);
        if (typeof action === "string") assert.equal(h.controller.handleKey(action, 4916), false);
        else {
            assert.deepEqual(h.frame(action), []);
            for (const name of Object.keys(action).filter(name => name !== "L:HydPumpSelectorHandle"))
                h.frame({[name]:1});
        }
        assert.equal(h.controller.pendingEngagement, false, JSON.stringify(action));
        for (let i=0;i<40;++i) assert.deepEqual(h.frame(), [], "Cancelled request cannot take ownership later");
        assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
        assert.equal(h.controller.pendingEngagement, false);
    }
});

test("Sperry axis override requires 30 percent movement while pending or engaged", () => {
    for (const key of ["AXIS_RUDDER_SET", "AXIS_AILERONS_SET", "AXIS_ELEVATOR_SET"]) {
        for (const sign of [-1, 1]) {
            for (const pending of [false, true]) {
                const h = sperryHarness();
                if (pending) {
                    h.frame();
                    for (let i=0;i<250;++i) h.frame();
                    h.frame({"L:HydPumpSelectorHandle":1});
                    assert.equal(h.controller.pendingEngagement, true);
                } else h.engage();
                assert.equal(h.controller.handleKey(key, sign * 4915), !pending, `${key}: below 30%`);
                assert.equal(h.controller.owned, !pending);
                assert.equal(h.controller.pendingEngagement, pending);
                assert.equal(h.controller.handleKey(key, sign * 4916), false, `${key}: at least 30%`);
                assert.equal(h.controller.owned, false);
                assert.equal(h.controller.pendingEngagement, false);
                assert.equal(h.values.get("L:Lovis_Sperry_Status"), 4);
            }
        }
    }
});

test("Sperry override uses the event polarity for an unobserved noncentered hardware baseline", () => {
    for (const [key, input, reference, value] of [
        ["AXIS_RUDDER_SET","RUDDER POSITION","L:Lovis_Sperry_Course",(359 + 1638 * 12 / 16384) % 360],
        ["AXIS_AILERONS_SET","AILERON POSITION","L:Lovis_Sperry_Bank",1638 * 20 / 16384],
        ["AXIS_ELEVATOR_SET","ELEVATOR POSITION","L:Lovis_Sperry_Pitch",2.5 + 1638 * 10 / 16384]
    ]) {
        const h = sperryHarness({[input]:1638, [reference]:value});
        h.engage();
        assert.equal(h.controller.handleKey(key, -1638), true, `${key}: stationary hardware`);
        assert.equal(h.controller.handleKey(key, -1638 + 4915), true, `${key}: below 30%`);
        assert.equal(h.controller.handleKey(key, -1638 + 4916), false, `${key}: at least 30%`);
        assert.equal(h.values.get("L:Lovis_Sperry_Status"), 4);
    }
});

test("Sperry isolation restoration never substitutes for blue-lever engagement", () => {
    for (const isolation of ["L:Duckworks_Switch_AP_Emergency_Position", "L:APhydroValve"]) {
        const h = sperryHarness({[isolation]:0});
        h.frame();
        for (let i=0;i<250;++i) h.frame();
        assert.deepEqual(h.forward(), []);
        assert.equal(h.values.get("L:Lovis_Sperry_Status"), 2, isolation);
        assert.deepEqual(h.frame({[isolation]:1}), [], "Opening isolation does not engage");
        assert.equal(h.values.get("L:Lovis_Sperry_Ready"), 1);
        assert.equal(h.controller.owned, false);
        h.frame({"L:HydPumpSelectorHandle":0});
        h.forward();
        assert.equal(h.controller.owned, true, "Only blue-lever reselection engages");
        const positions = ["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"]
            .map(name => h.values.get(name));
        assert.deepEqual(h.frame({[isolation]:0}), [], "Isolation releases without centering");
        assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 0);
        assert.deepEqual(["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"]
            .map(name => h.values.get(name)), positions);
        assert.deepEqual(h.frame({[isolation]:1}), [], "Restoration cannot reclaim controls");
        assert.equal(h.controller.owned, false);
    }
});

test("Sperry pressure uses left engine and isolation independently of blue lever", () => {
    const h = sperryHarness({"GENERAL ENG RPM:1":0,"GENERAL ENG RPM:2":1200});
    h.frame();
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 0, "Right engine cannot supply AP oil");
    for (const [rpm, psi] of [[600, 0], [800, 60], [1000, 120], [1400, 120]]) {
        h.frame({"GENERAL ENG RPM:1":rpm});
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), psi, `Left RPM ${rpm}, lever aft`);
        assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
    }
    h.forward();
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120, "Pressure persists lever forward");
    for (const isolation of ["L:APhydroValve", "L:Duckworks_Switch_AP_Emergency_Position"]) {
        h.frame({[isolation]:0});
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 0, isolation);
        h.frame({[isolation]:1});
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120, `${isolation} restored`);
    }
    h.frame({"L:Lovis_Hyd_Effective_Reservoir_Pct":30});
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 0, "Existing reservoir guard");
});

test("Sperry servo bypass respects isolation but not electricity and gyro coast is not an immediate vacuum trip", () => {
    for (const [name, value, expectedOil] of [
        ["L:APhydroValve",0,0], ["L:HydPumpSelectorHandle",0,120],
        ["L:Duckworks_Switch_AP_Emergency_Position",0,0],
        ["GENERAL ENG RPM:1",600,0], ["L:Lovis_Hyd_Effective_Reservoir_Pct",30,0],
        ["CIRCUIT ON:43",0,120]
    ]) {
        const h = sperryHarness({"L:Lovis_Hyd_System_Pressure_Psi": 0});
        h.engage();
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 120);
        const commands = h.frame({[name]:value});
        assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), expectedOil, name);
        if (name === "CIRCUIT ON:43") assert.equal(commands.length, 3, "No electrical backend prerequisite");
        else {
            assert.deepEqual(commands, []);
            assert.equal(h.values.get("L:Lovis_Sperry_Ready"), 0);
            assert.equal(h.values.get("L:Lovis_Sperry_Status"), name === "L:HydPumpSelectorHandle" ? 0 : 2);
        }
    }
    const h = sperryHarness({"GENERAL ENG RPM:1":0,"GENERAL ENG RPM:2":1200,"L:HydPumpSelectorHandle":1});
    h.forward();
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"), 0);
    assert.equal(h.values.get("L:Lovis_Sperry_Ready"), 0, "Right engine alone cannot supply AP oil");
    const boundary = sperryHarness({"GENERAL ENG RPM:1":1000,"GENERAL ENG RPM:2":0});
    boundary.engage();
    assert.equal(boundary.values.get("L:Lovis_Sperry_Ready"), 1);
    assert.equal(boundary.values.get("L:Lovis_Sperry_Vacuum"), 3.75);
    boundary.frame({"SUCTION PRESSURE":0});
    assert.equal(boundary.controller.owned, true, "Gyro coasts rather than instantaneously stopping");
    for (let i=0;i<600;++i) boundary.frame();
    assert.equal(boundary.controller.owned, false);
});

test("Sperry caged turns retain independent servos, freeze the DG and preserve rudder offset after uncaging", () => {
    const h = sperryHarness();
    h.engage();
    const turning = h.frame({"L:sperrycomplock":1,"L:Lovis_Sperry_Course":1,
        "L:Lovis_Sperry_Bank":10,"L:Lovis_Sperry_Pitch":5});
    assert.ok(turning.every(o => o.value < 0),
        "Right rudder, right aileron and up elevator use their observed event polarities");
    h.frame({"PLANE HEADING DEGREES TRUE":30});
    assert.equal(h.values.get("L:Lovis_Sperry_Dg"), 359);
    assert.equal(h.values.get("L:Lovis_Sperry_Status"), 10);
    h.frame({"L:Lovis_Sperry_Bank":0,"L:sperrycomplock":0});
    assert.equal(h.values.get("L:Lovis_Sperry_Dg"), 359, "Uncaging does not magnetically resynchronize");
    h.frame();
    assert.ok(h.values.get("RUDDER POSITION") > 0, "Residual rudder offset is still active");
    assert.equal(h.values.get("L:Lovis_Sperry_Course"), 1);
    h.frame({"L:Lovis_Sperry_Course":359});
    assert.equal(h.controller.owned, true, "No native mode switching or hidden course capture");
    h.frame({"L:HydPumpSelectorHandle":0});
    assert.equal(h.values.get("L:Lovis_Sperry_Course"), 359, "Never secretly align the course");
    h.values.set("MOTION SIMULATION", 0);
    h.outputs.length = 0;
    h.controller.update();
    assert.deepEqual(h.outputs, [], "No commands while paused");
});

test("Sperry synchronization is caged/disengaged and invalid alignment or inputs fence the controller", () => {
    const h = sperryHarness({"L:Lovis_Sperry_Course":1,"L:Lovis_Sperry_Dg_Offset":2});
    h.engage();
    assert.equal(h.values.get("L:Lovis_Sperry_Dg"), 1);
    h.values.set("L:Lovis_Sperry_Bank", NaN);
    assert.throws(() => h.frame(), /invalid_sperry_input/);
    h.controller.fail(new Error("test invalid input"));
    assert.equal(h.values.get("L:Lovis_Sperry_Status"), 9);
    assert.equal(h.values.get("L:Lovis_Sperry_Engaged"), 0);
    assert.deepEqual(h.errors, ["test invalid input"]);
    assert.deepEqual(h.frame(), []);
    const alignment = sperryHarness();
    alignment.frame({"L:sperrycomplock":1});
    alignment.frame({"L:Lovis_Sperry_Dg_Offset":3,"PLANE HEADING DEGREES TRUE":30});
    assert.equal(alignment.values.get("L:Lovis_Sperry_Dg"), 2);
    alignment.frame({"L:sperrycomplock":0});
    assert.equal(alignment.values.get("L:Lovis_Sperry_Dg"), 2);
    assert.throws(() => alignment.frame({"L:Lovis_Sperry_Dg_Offset":4}), /alignment_requires_caged_disengaged/);
    const active = sperryHarness();
    active.engage();
    assert.throws(() => active.frame({"L:sperrycomplock":1,"L:Lovis_Sperry_Dg_Offset":1}), /alignment_requires/);
});

test("Sperry speed valves independently limit piston speed, closed valves hold and feedback follows measured input", () => {
    const slow = sperryHarness({"L:Lovis_Sperry_Rudder_Speed":1});
    const fast = sperryHarness({"L:Lovis_Sperry_Rudder_Speed":5});
    const closed = sperryHarness({"L:Lovis_Sperry_Elevator_Speed":0});
    for (const h of [slow,fast,closed]) {
        h.engage();
        h.frame({"L:Lovis_Sperry_Course":4,"L:Lovis_Sperry_Bank":5,"L:Lovis_Sperry_Pitch":5});
    }
    assert.ok(fast.values.get("RUDDER POSITION") > slow.values.get("RUDDER POSITION") * 4.9);
    assert.equal(fast.values.get("AILERON POSITION"), slow.values.get("AILERON POSITION"));
    assert.equal(fast.values.get("ELEVATOR POSITION"), slow.values.get("ELEVATOR POSITION"));
    assert.equal(closed.values.get("ELEVATOR POSITION"), 0);
    fast.frame();
    assert.notEqual(fast.values.get("L:Lovis_Sperry_Rudder_Followup"), 4,
        "Follow-up includes actual piston input, not just the knob setting");
    const count = fast.outputs.length;
    fast.controller.update();
    assert.equal(fast.outputs.length, count, "A frozen clock cannot advance a servo");
    assert.deepEqual(fast.frame({"E:SIMULATION TIME":fast.values.get("E:SIMULATION TIME")+2}), [],
        "No catch-up control movement across a discontinuity");
    assert.equal(fast.controller.owned, false);
    const assisted = sperryHarness();
    assisted.engage();
    assert.deepEqual(assisted.frame({"AUTO COORDINATION":1}), []);
    assert.equal(assisted.values.get("L:Lovis_Sperry_Status"), 12);
});

test("Sperry dial six extends each axis rate within authority bounds without accepting out-of-range values", () => {
    for(const [axis,input] of [["Rudder","RUDDER POSITION"],["Aileron","AILERON POSITION"],["Elevator","ELEVATOR POSITION"]]) {
        const baseline = sperryHarness();
        baseline.engage();
        baseline.frame({"L:Lovis_Sperry_Course":30,"L:Lovis_Sperry_Bank":30,"L:Lovis_Sperry_Pitch":20});
        for(const setting of [0,3,5,6]) {
            const h = sperryHarness({["L:Lovis_Sperry_"+axis+"_Speed"]:setting});
            h.engage();
            h.frame({"L:Lovis_Sperry_Course":30,"L:Lovis_Sperry_Bank":30,"L:Lovis_Sperry_Pitch":20});
            assert.ok(Math.abs(h.values.get(input)-baseline.values.get(input)*setting/3)<=1,
                "The selected speed scales travel, including a closed valve and dial six");
            for(const other of ["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"])
                if(other !== input) assert.equal(h.values.get(other),baseline.values.get(other));
        }
        const invalid = sperryHarness({["L:Lovis_Sperry_"+axis+"_Speed"]:6.25});
        assert.throws(() => invalid.frame(),/invalid_sperry_speed/);
    }
});

test("Sperry three feedback loops settle heading, bank and pitch in an offline dynamic plant", () => {
    const h = sperryHarness();
    h.engage();
    const state = {heading:359, bank:0, pitch:2.5, yawRate:0, rollRate:0, pitchRate:0};
    let prior = [0,0,0];
    for (let i=0;i<1200;++i) {
        h.frame({
            "E:SIMULATION TIME":h.values.get("E:SIMULATION TIME")+0.05,
            "PLANE HEADING DEGREES TRUE":state.heading,
            "PLANE BANK DEGREES":-state.bank,"PLANE PITCH DEGREES":-state.pitch,
            "L:Lovis_Sperry_Course":1,"L:Lovis_Sperry_Bank":5,"L:Lovis_Sperry_Pitch":5
        });
        const input = ["RUDDER POSITION","AILERON POSITION","ELEVATOR POSITION"]
            .map(name => h.values.get(name)/16384);
        assert.ok(input.every((value,j) => Math.abs(value-prior[j]) <= 0.0151),
            "Nominal dial 3 limits each piston to 0.3 full-scale units per second");
        prior = input;
        state.yawRate += (20*input[0]-0.7*state.yawRate)*0.05;
        state.rollRate += (30*input[1]-0.7*state.rollRate)*0.05;
        state.pitchRate += (20*input[2]-0.8*state.pitchRate)*0.05;
        state.heading += state.yawRate*0.05;
        state.bank += state.rollRate*0.05;
        state.pitch += state.pitchRate*0.05;
    }
    assert.ok(Math.abs(state.heading-361)<0.5, "Heading settles across north");
    assert.ok(Math.abs(state.bank-5)<0.5, "Bank settles independently");
    assert.ok(Math.abs(state.pitch-5)<0.5, "Pitch settles independently");
    assert.equal(h.controller.owned, true);
});

test("Sperry reduced hydraulic supply bounds authority without creating a native AP dependency", () => {
    const h=sperryHarness();
    h.engage();
    for(let i=0;i<200;++i) h.frame({"L:Lovis_Sperry_Bank":30,
        "GENERAL ENG RPM:1":900,"CIRCUIT ON:43":0});
    assert.equal(h.values.get("L:Lovis_Sperry_Oil_Psi"),90);
    assert.ok(h.values.get("AILERON POSITION")<=16384*0.75+1);
    assert.equal(h.controller.owned,true);
    assert.deepEqual(h.frame({"AUTOPILOT MASTER":-1}),[]);
    assert.equal(h.controller.owned,false,"Any nonzero native bool relinquishes custom ownership");
});

test("Sperry key interception passes pilot input when inactive, isolates other keys and restores defaults", async () => {
    const Controller = require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    const h = sperryHarness(), calls = [];
    h.controller.inputsReady = false;
    let handler;
    const disconnect = Controller.connectInputs(h.controller, {
        listen: (_name,ready) => ready(),
        on: (_name,callback) => {handler=callback;},
        off: (_name,callback) => {assert.equal(callback,handler);},
        call: (...args) => {calls.push(args);return Promise.resolve();}
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.controller.inputsReady,true);
    handler("AXIS_AILERONS_SET", 0, 4294967196);
    assert.deepEqual(calls.at(-1),["TRIGGER_KEY_EVENT","AXIS_AILERONS_SET",true,-100,0,0]);
    const count=calls.length;
    handler("OTHER_ADDON_KEY",0,1);
    assert.equal(calls.length,count, "Do not bypass another add-on's intercepted key");
    h.engage();
    handler("AXIS_AILERONS_SET",0,0);
    assert.equal(calls.length,count,"Stationary hardware is suppressed while the servo owns the surface");
    handler("AP_MASTER",0,0);
    assert.equal(h.controller.owned,false);
    assert.equal(calls.length,count,"A hardware toggle disconnects, rather than enabling native AP underneath");
    await disconnect();
    assert.equal(h.controller.inputsReady,false);
    assert.equal(calls.filter(call=>call[0]==="INTERCEPT_KEY_EVENT"&&call[2]===0).length,
        Controller.inputKeys.length);
});

test("Sperry input setup failure restores partial registrations and missing axis data never centers controls", async () => {
    const Controller=require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    for (const setupFailure of [true,false]) {
        const h=sperryHarness(),calls=[];
        h.controller.inputsReady=false;
        let handler,removed=false;
        const disconnect=Controller.connectInputs(h.controller,{
            listen:(_name,ready)=>ready(),
            on:(_name,callback)=>{handler=callback;},
            off:()=>{removed=true;},
            call:(...args)=>{
                calls.push(args);
                return setupFailure&&args[0]==="INTERCEPT_KEY_EVENT"&&args[1]==="AILERON_SET"&&args[2]===1
                    ?Promise.reject(new Error("setup rejected")):Promise.resolve();
            }
        });
        await new Promise(resolve=>setImmediate(resolve));
        if(setupFailure) {
            assert.equal(removed,true);
            assert.equal(h.controller.inputsReady,false);
            assert.equal(calls.filter(call=>call[0]==="INTERCEPT_KEY_EVENT"&&call[2]===0).length,
                Controller.inputKeys.length);
        } else {
            h.engage();
            handler("AXIS_AILERONS_SET",0,undefined);
            assert.equal(h.controller.owned,false);
            assert.equal(calls.some(call=>call[0]==="TRIGGER_KEY_EVENT"),false);
        }
        assert.equal(h.controller.failed,true);
        assert.ok(h.errors.length>0);
        await disconnect();
    }
});

test("Sperry rejects out-of-range key packets and fences synchronous forwarding failures", async () => {
    const Controller=require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    for (const [value,forwardFailure] of [[4294967396,false],[-2147483649,false],[0.5,false],[1,true]]) {
        const h=sperryHarness(),forwarded=[];
        let handler;
        const disconnect=Controller.connectInputs(h.controller,{
            listen:(_name,ready)=>ready(),
            on:(_name,callback)=>{handler=callback;},
            off:()=>{},
            call:(...args)=>{
                if(args[0]==="TRIGGER_KEY_EVENT") {
                    if(forwardFailure)throw new Error("forward rejected");
                    forwarded.push(args);
                }
                return Promise.resolve();
            }
        });
        await new Promise(resolve=>setImmediate(resolve));
        h.frame();
        assert.doesNotThrow(()=>handler("AXIS_AILERONS_SET",0,value));
        assert.equal(h.controller.failed,true);
        assert.equal(h.controller.inputsReady,false);
        assert.equal(h.values.get("L:Lovis_Sperry_Input_Ready"),0);
        assert.equal(h.values.get("L:Lovis_Sperry_Status"),9);
        assert.equal(forwarded.length,0,"Malformed input cannot become a small valid axis command");
        assert.ok(h.errors.length>0);
        await disconnect();
    }
    const h=sperryHarness();
    h.engage();
    assert.equal(h.controller.handleKey("AUTOPILOT_DISENGAGE_SET",-1),false);
    assert.equal(h.controller.owned,false,"Nonzero boolean disconnect releases custom ownership");
});

test("Sperry legacy instrument runtime waits for input setup and restores keys without allSettled", async () => {
    class LegacyPromise extends Promise {}
    LegacyPromise.allSettled = undefined;
    const context = {module:{exports:{}},Promise:LegacyPromise};
    vm.runInNewContext(fs.readFileSync(path.join(root,"html_ui","Pages","VCockpit","Instruments",
        "LovisDC3","LovisSperry.js"),"utf8"),context);
    const Controller = context.module.exports;
    for(const rejected of [false,true]) {
        const h = sperryHarness(), controller = new Controller(h.controller.env), modes = new Map();
        let finish, removed = false;
        const disconnect = Controller.connectInputs(controller,{
            listen:(_name,ready)=>ready(),
            on:()=>{},
            off:()=>{removed=true;},
            call:(_method,key,mode)=>{
                modes.set(key,mode);
                if(mode === 1 && key === Controller.inputKeys[0])
                    return new Promise(resolve=>{finish=resolve;});
                if(mode === 1 && rejected && key === Controller.inputKeys[1])
                    return Promise.reject(new Error("setup rejected"));
                return Promise.resolve();
            }
        });
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(controller.inputsReady,false,"Pending request prevents premature readiness");
        assert.equal(controller.failed,false,"Early rejection must wait for all setup requests");
        finish();
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(controller.inputsReady,!rejected);
        assert.equal(controller.failed,rejected);
        if(rejected) {
            assert.match(h.errors[0],/setup rejected/);
            assert.equal(h.values.get("L:Lovis_Sperry_Status"),9);
            assert.equal(removed,true);
        }
        await disconnect();
        assert.equal(controller.inputsReady,false);
        assert.equal(removed,true);
        assert.equal(modes.size,Controller.inputKeys.length);
        assert.ok([...modes.values()].every(mode=>mode === 0),"Every native key restored");
    }
});

test("Sperry restored key handling cannot double-forward if callback removal fails", async () => {
    const Controller=require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    const h=sperryHarness(),modes=new Map(),forwarded=[];
    let handler;
    const disconnect=Controller.connectInputs(h.controller,{
        listen:(_name,ready)=>ready(),
        on:(_name,callback)=>{handler=callback;},
        off:()=>{throw new Error("unsubscribe rejected");},
        call:(...args)=>{
            if(args[0]==="INTERCEPT_KEY_EVENT")modes.set(args[1],args[2]);
            else forwarded.push(args);
            return Promise.resolve();
        }
    });
    await new Promise(resolve=>setImmediate(resolve));
    await assert.rejects(disconnect(),/unsubscribe rejected/);
    assert.ok([...modes.values()].every(mode=>mode===0),"Native key handling is restored first");
    handler("AP_MASTER",0,0);
    assert.deepEqual(forwarded,[],"Lingering callback cannot re-trigger a native toggle");
});

test("Sperry gauge retires Classic inputs before creating a new controller after a variant switch", async () => {
    let Instrument,created=0,restore;
    class Controller {
        constructor(env){this.env=env;this.failed=false;++created;}
        update(){}
        fail(){this.failed=true;}
        static connectInputs(){return ()=>new Promise(resolve=>{restore=resolve;});}
    }
    vm.runInNewContext(persistence,{
        BaseInstrument:class{Update(){}},
        window:{LovisSperryController:Controller},
        registerInstrument:(_name,type)=>{Instrument=type;},
        SimVar:{GetSimVarValue:()=>0,SetSimVarValue:name=>name==="L:test"?Promise.reject(new Error("late write")):Promise.resolve()},
        console
    });
    const gauge=new Instrument();
    gauge.failureEffectsPhase="ready";
    gauge._automaticOwner={controlReady:false,owner:{phase:"ready",pending:false},pump(){}};
    gauge.aircraftVariant="classic";
    gauge.Update();
    assert.equal(created,0,"Sperry waits for cockpit cage restoration");
    gauge._automaticOwner.controlReady=true;
    gauge._automaticOwner.owner.pending=true;
    gauge.Update();
    assert.equal(created,0,"Sperry waits for the restoring frame to commit");
    gauge._automaticOwner.owner.pending=false;
    gauge.Update();
    const old=gauge._sperry;
    gauge.aircraftVariant="retrofit";
    gauge.Update();
    gauge.aircraftVariant="classic";
    gauge.Update();
    assert.equal(created,1,"New registration waits for old keys to be restored");
    old.env.set("L:test","number",1);
    restore();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(old.failed,true,"Pending writes retain their original controller");
    gauge.Update();
    assert.equal(created,2);
    assert.equal(gauge._sperry.failed,false);
    gauge.disconnectedCallback();
    restore();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(gauge._sperry,null);
});

test("saved tracking-only profiles gate changes on parking and confirmation", async () => {
    let Instrument;
    const values = new Map([["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],
        ["MOTION SIMULATION",1],["L:Lovis_Persistence_Ready",2]]), storage = new Map(), writes = [];
    let rejectDisable = false;
    vm.runInNewContext(persistence, {
        BaseInstrument: class { Update() {} },
        window: { localStorage: {
            getItem: key => storage.has(key) ? storage.get(key) : null,
            setItem: (key, value) => storage.set(key, value)
        } },
        registerInstrument: (_name, type) => { Instrument = type; },
        SimVar: {
            GetSimVarValue: name => values.get(name) || 0,
            SetSimVarValue: async (name, unit, value) => {
                if (rejectDisable && name === "L:Lovis_FailureEffects_Disabled") throw new Error("write rejected");
                values.set(name, value); writes.push(name);
            }
        },
        console
    });
    const gauge = new Instrument();
    storage.set("LOVIS_FAULT_EFFECTS_V3",JSON.stringify({version:3,disabled:1,mask:31}));
    await gauge.initializeFailureEffects();
    assert.equal(values.get("L:Lovis_FailureEffects_Status"), 2);
    assert.equal(values.get("L:Lovis_FailureEffects_Disabled"),1);
    assert.equal(values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    await gauge.beginFailureEffectsChange(0, false);
    assert.equal(values.get("L:Lovis_FailureEffects_Status"),6);
    values.set("GENERAL ENG RPM:1",0.1);
    await gauge.beginFailureEffectsChange(0,false,31,true);
    assert.equal(values.get("L:Lovis_FailureEffects_Status"),8);
    values.set("GENERAL ENG RPM:1",0);
    await gauge.beginFailureEffectsChange(0, false,31,true);
    await gauge.finishFailureEffectsChange();
    assert.equal(values.get("L:Lovis_FailureEffects_Status"), 3);
    assert.equal(values.get("L:Lovis_FailureEffects_Disabled"), 1);
    for (const name of ["Eng1", "Eng2", "Maintenance"])
        values.set("L:Lovis_FailureEffects_" + name + "_Ack", 1);
    await gauge.finishFailureEffectsChange();
    assert.equal(values.get("L:Lovis_FailureEffects_Status"), 1);
    assert.equal(values.get("L:Lovis_FailureEffects_Disabled"), 0);
    assert.equal(values.get("L:Lovis_FaultEffects_EnabledMask"),31);
    assert.equal(JSON.parse(storage.get("LOVIS_FAULT_EFFECTS_V3")).mask,31);
    values.set("L:Lovis_Fail_BrakeL_Applied",1);
    await gauge.beginFailureEffectsChange(1,false);
    for (const name of ["Eng1", "Eng2", "Maintenance"])
        values.set("L:Lovis_FailureEffects_" + name + "_Ack", 1);
    await gauge.finishFailureEffectsChange();
    assert.equal(values.get("L:Lovis_FailureEffects_Status"),4);
    assert.equal(values.get("L:Lovis_FailureEffects_Disabled"), 1);
    assert.equal(values.get("L:Lovis_Fail_BrakeL_Applied"),1,"Disabling is not a native repair");
    values.set("L:Lovis_Fail_BrakeL_Applied",0);
    await gauge.beginFailureEffectsChange(0,false,2,true);
    for (const name of ["Eng1", "Eng2", "Maintenance"])
        values.set("L:Lovis_FailureEffects_" + name + "_Ack", 1);
    await gauge.finishFailureEffectsChange();
    assert.equal(values.get("L:Lovis_FailureEffects_Status"),1);
    assert.equal(values.get("L:Lovis_FaultEffects_Engines_Enabled"),0);
    assert.equal(values.get("L:Lovis_FaultEffects_Electrical_Enabled"),1);
    assert.ok(writes.every(name => /^L:Lovis_(FailureEffects_|FaultEffects_)/.test(name)));
    const restored = new Instrument();
    await restored.initializeFailureEffects();
    assert.equal(restored.failureEffectsPhase, "initial-change");
    values.set("L:Lovis_FailureEffects_Eng1_Ack", 1);
    values.set("L:Lovis_FailureEffects_Eng2_Ack", 1);
    await restored.finishFailureEffectsChange();
    assert.equal(values.get("L:Lovis_FailureEffects_Disabled"), 0);
    assert.equal(values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    assert.equal(restored.failureEffectsPhase, "ready");
    await restored.beginFailureEffectsChange(1, false);
    for (const name of ["Eng1", "Eng2", "Maintenance"])
        values.set("L:Lovis_FailureEffects_" + name + "_Ack", 1);
    rejectDisable = true;
    await restored.finishFailureEffectsChange();
    assert.equal(JSON.parse(storage.get("LOVIS_FAULT_EFFECTS_V3")).disabled,0);
    assert.equal(values.get("L:Lovis_FailureEffects_Status"), 5);
    rejectDisable = false;
    storage.set("LOVIS_FAULT_EFFECTS_V3", "invalid");
    const invalid = new Instrument();
    await invalid.initializeFailureEffects();
    assert.equal(invalid.failureEffectsPhase, "failed");
    assert.equal(values.get("L:Lovis_FailureEffects_Freeze"), 1);
    assert.equal(values.get("L:Lovis_FailureEffects_Status"), 5);
});

test("all effects default on for legacy setups and later choices persist",async()=>{
    const legacy=JSON.stringify({version:1,disabled:0,mask:31});
    const f=preheatFixture(false,{storage:new Map([["LOVIS_FAULT_EFFECTS_V1",legacy]])});
    const finish=async candidate=>{
        for(const name of ["Eng1","Eng2","Maintenance"])
            candidate.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
        await candidate.instrument.finishFailureEffectsChange();
    };
    await f.instrument.initializeFailureEffects();await finish(f);
    assert.equal(f.values.get("L:Lovis_FaultEffects_Tires_Enabled"),1);
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    assert.equal(f.storage.has("LOVIS_FAULT_EFFECTS_V3"),false);
    assert.equal(f.storage.get("LOVIS_FAULT_EFFECTS_V1"),legacy);
    const oldExtended=JSON.stringify({version:2,disabled:1,mask:0});
    const extended=preheatFixture(false,{storage:new Map([["LOVIS_FAULT_EFFECTS_V2",oldExtended]])});
    await extended.instrument.initializeFailureEffects();await finish(extended);
    assert.equal(extended.values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    assert.equal(extended.storage.get("LOVIS_FAULT_EFFECTS_V2"),oldExtended);
    await f.instrument.beginFailureEffectsChange(0,false,31,false);await finish(f);
    assert.equal(f.values.get("L:Lovis_FaultEffects_Tires_Enabled"),0);
    assert.deepEqual(JSON.parse(f.storage.get("LOVIS_FAULT_EFFECTS_V3")),{version:3,disabled:0,mask:31});
    assert.equal(f.storage.get("LOVIS_FAULT_EFFECTS_V1"),legacy);
    const restored=preheatFixture(false,{storage:f.storage});
    await restored.instrument.initializeFailureEffects();await finish(restored);
    assert.equal(restored.values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    const invalid=preheatFixture(false,{storage:new Map([["LOVIS_FAULT_EFFECTS_V3",
        JSON.stringify({version:3,disabled:0,mask:64})]])});
    await invalid.instrument.initializeFailureEffects();
    assert.equal(invalid.instrument.failureEffectsPhase,"failed","An invalid active profile must not silently enable effects");
    const unsafe=preheatFixture();
    unsafe.values.set("SIM ON GROUND",0);
    await unsafe.instrument.initializeFailureEffects();
    assert.equal(unsafe.values.get("L:Lovis_FailureEffects_Disabled"),1);
    assert.equal(unsafe.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    assert.equal(unsafe.values.get("L:Lovis_FailureEffects_Status"),9);
});

test("saved enabled effects retry safely and restore all groups without overriding OFF", async () => {
    const saved = new Map([["LOVIS_FAULT_EFFECTS_V3", JSON.stringify({version:3, disabled:0, mask:2})]]);
    const f = preheatFixture(false, {storage:saved});
    f.values.set("BRAKE PARKING INDICATOR", 0);
    await f.instrument.initializeFailureEffects();
    assert.equal(f.instrument.failureEffectsPhase, "ready");
    assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),9);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    f.values.set("BRAKE PARKING INDICATOR",1);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.instrument.failureEffectsPhase,"initial-change");
    for (const name of ["Eng1","Eng2"]) f.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    f.values.set("GENERAL ENG RPM:1",100);
    await f.instrument.finishFailureEffectsChange();
    assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),9);
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    f.values.set("GENERAL ENG RPM:1",0);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    for (const name of ["Eng1","Eng2"]) f.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    await f.instrument.finishFailureEffectsChange();
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),1);
    assert.equal(f.instrument.failureEffectsAutoRestore,false);

    const off = preheatFixture(false, {storage:new Map([["LOVIS_FAULT_EFFECTS_V3",
        JSON.stringify({version:3, disabled:1, mask:2})]])});
    await off.instrument.initializeFailureEffects();
    off.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(off.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    assert.equal(off.values.get("L:Lovis_FailureEffects_Status"),2);
    assert.equal(off.instrument.failureEffectsAutoRestore,false);
});

test("manual OFF cancels a pending automatic restore and survives reload", async () => {
    const f = preheatFixture(false, {storage:new Map([["LOVIS_FAULT_EFFECTS_V3",
        JSON.stringify({version:3, disabled:0, mask:31})]])});
    f.values.set("BRAKE PARKING INDICATOR",0);
    await f.instrument.initializeFailureEffects();
    f.values.set("BRAKE PARKING INDICATOR",1);
    f.values.set("L:Lovis_FailureEffects_Request",2);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    for (const name of ["Eng1","Eng2","Maintenance"])
        f.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    await f.instrument.finishFailureEffectsChange();
    assert.deepEqual(JSON.parse(f.storage.get("LOVIS_FAULT_EFFECTS_V3")),{version:3, disabled:1, mask:63});
    assert.equal(f.instrument.failureEffectsAutoRestore,false);
    const restored = preheatFixture(false,{storage:f.storage});
    await restored.instrument.initializeFailureEffects();
    restored.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(restored.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    assert.equal(restored.values.get("L:Lovis_FailureEffects_Status"),2);
});

test("a safety change during initial start leaves restore pending without freezing the owner", async () => {
    const f=preheatFixture();
    const safe=f.instrument.failureEffectsSafe.bind(f.instrument);
    let checks=0;
    f.instrument.failureEffectsSafe = initial => ++checks === 2 ? false : safe(initial);
    await f.instrument.initializeFailureEffects();
    assert.equal(f.instrument.failureEffectsPhase,"ready");
    assert.equal(f.values.get("L:Lovis_FailureEffects_Freeze"),0);
    assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),9);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.instrument.failureEffectsPhase,"initial-change");
});

test("automatic restore waits for every parked safety condition", async () => {
    for (const [name, unsafe, safe] of [
        ["SIM ON GROUND",0,1], ["BRAKE PARKING INDICATOR",0,1], ["MOTION SIMULATION",0,1],
        ["GROUND VELOCITY",0.5,0], ["GENERAL ENG RPM:1",1,0],
        ["GENERAL ENG COMBUSTION:2",1,0], ["GENERAL ENG STARTER:1",1,0],
        ["GENERAL ENG STARTER ACTIVE:2",1,0]
    ]) {
        const f=preheatFixture();
        f.values.set(name,unsafe);
        await f.instrument.initializeFailureEffects();
        f.instrument.updateFailureEffects();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),0,name);
        assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),9,name);
        f.values.set(name,safe);
        f.instrument.updateFailureEffects();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.instrument.failureEffectsPhase,"initial-change",name);
    }
});

test("legacy group requests cannot enable a partial effects profile", async () => {
    const f=preheatFixture(false,{storage:new Map([["LOVIS_FAULT_EFFECTS_V3",
        JSON.stringify({version:3, disabled:1, mask:2})]])});
    await f.instrument.initializeFailureEffects();
    f.values.set("L:Lovis_FailureEffects_Request",300+2+64+128);
    f.instrument.updateFailureEffects();
    await new Promise(resolve => setImmediate(resolve));
    for (const name of ["Eng1","Eng2","Maintenance"])
        f.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    await f.instrument.finishFailureEffectsChange();
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),63);
    assert.deepEqual(JSON.parse(f.storage.get("LOVIS_FAULT_EFFECTS_V3")),{version:3,disabled:0,mask:63});
});

test("fault changes recheck parking after acknowledgements and report preference-save failures", async () => {
    const profile=JSON.stringify({version:3,disabled:1,mask:31});
    const f=preheatFixture(false,{storage:new Map([["LOVIS_FAULT_EFFECTS_V3",profile]])});
    await f.instrument.initializeFailureEffects();
    await f.instrument.beginFailureEffectsChange(0,false,31,true);
    for (const name of ["Eng1","Eng2","Maintenance"]) f.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    f.values.set("SIM ON GROUND",0);
    await f.instrument.finishFailureEffectsChange();
    assert.equal(f.values.get("L:Lovis_FailureEffects_Status"),8);
    assert.equal(f.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    assert.equal(f.storage.get("LOVIS_FAULT_EFFECTS_V3"),profile);
    const failed=preheatFixture(false,{refuseStorage:true,storage:new Map([["LOVIS_FAULT_EFFECTS_V3",profile]])});
    await failed.instrument.initializeFailureEffects();
    await failed.instrument.beginFailureEffectsChange(0,false,31,true);
    for (const name of ["Eng1","Eng2","Maintenance"]) failed.values.set("L:Lovis_FailureEffects_"+name+"_Ack",1);
    await failed.instrument.finishFailureEffectsChange();
    assert.equal(failed.values.get("L:Lovis_FailureEffects_Status"),5);
    assert.equal(failed.values.get("L:Lovis_FaultEffects_EnabledMask"),0);
    assert.ok(failed.errors.length>0);
});

test("disabled effects inhibit new native failures and flap jams without clearing tracked faults", () => {
    for (const variant of ["classic", "retrofit"]) {
        const source = fs.readFileSync(path.join(root, "src", "maintenance", variant + "-rpn.xml"), "utf8");
        const code = decode(source.match(/<Update Id="maintenance" Frequency="\d+">([\s\S]*?)<\/Update>/)[1]);
        const values = new Map([
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_FailureEffects_Disabled", 1],
            ["L:Lovis_Wear_Flap_Health", 10], ["A:TRAILING EDGE FLAPS LEFT PERCENT", 20],
            ["L:Lovis_Fail_Vac", 1], ["L:Lovis_Fail_BrakeL", 1], ["L:Lovis_Fail_BrakeR", 1]
        ]);
        assert.deepEqual(runRpn(code, values).filter(event => /FAILURE|FLAPS_SET/.test(event.name)), []);
        assert.equal(values.get("L:Lovis_Fail_Vac"), 1);
        assert.equal(values.get("L:Lovis_Wear_Flap_Health"), 10);
        values.set("L:Lovis_FailureEffects_Freeze", 1);
        values.set("L:Lovis_Fail_Vac", 0);
        values.set("L:Lovis_Fail_Vac_Applied", 1);
        assert.deepEqual(runRpn(code, values).filter(event => /FAILURE/.test(event.name)), []);
        assert.equal(values.get("L:Lovis_Fail_Vac_Applied"), 1);
        values.set("L:Lovis_FailureEffects_Freeze",0);
        assert.deepEqual(runRpn(code,values).filter(event=>/FAILURE/.test(event.name)),[]);
        assert.equal(values.get("L:Lovis_Fail_Vac_Applied"),1);
    }
    const values = new Map([["L:Lovis_Fail_Eng1", 1], ["L:Lovis_FailureEffects_Disabled", 1]]);
    assert.deepEqual(runRpn(templateCode("Lovis_Engine_Failure_Integration", 1), values), []);
    assert.equal(values.get("L:Lovis_Fail_Eng1"), 1);
    values.set("L:Lovis_FailureEffects_Disabled", 0);
    values.set("L:Lovis_FailureEffects_Freeze", 1);
    assert.deepEqual(runRpn(templateCode("Lovis_Engine_Failure_Integration", 1), values), []);
    assert.equal(values.get("L:Lovis_FailureEffects_Eng1_Ack"), 1);
    values.set("L:Lovis_Fail_Eng1", 0);
    values.set("L:Lovis_Eng1_Failure_Owned", 1);
    values.set("A:ENG FAILED:1", 1);
    assert.deepEqual(runRpn(templateCode("Lovis_Engine_Failure_Integration", 1), values), []);
    assert.equal(values.get("L:Lovis_Eng1_Failure_Owned"), 1);
});

test("master and each system gate isolate existing effects while fault and relay tracking continues", () => {
    const groups=["Engines","Electrical","Hydraulics","Brakes","Vacuum"];
    for (const variant of ["classic","retrofit"]) {
        const source=fs.readFileSync(path.join(root,"src","maintenance",variant+"-rpn.xml"),"utf8");
        const code=decode(source.match(/<Update Id="maintenance" Frequency="\d+">([\s\S]*?)<\/Update>/)[1]);
        const electrical=decode(source.match(/<Update Id="electrical" Frequency="\d+">([\s\S]*?)<\/Update>/)[1]);
        const startup=new StrictRpnMachine({"L:Lovis_Persistence_Ready":2,
            "L:Lovis_Fail_Vac":1,"L:Lovis_Fail_BrakeL":1,"L:Lovis_Fail_BrakeR":1,
            "L:Lovis_Wear_Flap_Health":10,"A:TRAILING EDGE FLAPS LEFT PERCENT":20});
        startup.execute(parseStrictRpn(code.replace(/<!--[\s\S]*?-->/g,"")));
        assert.equal(startup.writes.some(([name])=>name.startsWith("K:")),false,"No opt-in flags means no startup effects");
        for (const selected of [...groups,"None","MasterOff"]) {
            const values=new Map([["L:Lovis_Persistence_Ready",2],
                ["L:Lovis_FailureEffects_Disabled",selected==="MasterOff"?1:0],
                ["L:Lovis_Fail_Vac",1],["L:Lovis_Fail_BrakeL",1],["L:Lovis_Fail_BrakeR",1],
                ["L:Lovis_Wear_Flap_Health",10],["A:TRAILING EDGE FLAPS LEFT PERCENT",20],
                ["L:Lovis_Fail_Eng1",1],["L:Lovis_Fail_Gen1",1],["L:Lovis_Gen1_Relay_Tripped",1],
                ["A:GENERAL ENG MASTER ALTERNATOR:1",1],["A:GENERAL ENG RPM:1",1500],
                ["A:ELECTRICAL GENERATOR SWITCH:LH_Alternator",1],
                ["A:LINE CONNECTION ON:LH_Alternator_Line",1]]);
            for(const group of groups)values.set("L:Lovis_FaultEffects_"+group+"_Enabled",
                selected===group||selected==="MasterOff"?1:0);
            const events=runRpn(code,values).map(event=>event.name);
            assert.equal(events.filter(name=>name.includes("VACUUM_FAILURE")).length,selected==="Vacuum"?1:0);
            assert.equal(events.filter(name=>name.includes("BRAKE_FAILURE")).length,selected==="Brakes"?2:0);
            assert.equal(events.filter(name=>name.includes("FLAPS_SET")).length,0);
            assert.equal(runRpn(templateCode("Lovis_Engine_Failure_Integration",1),values)
                .filter(event=>event.name.includes("TOGGLE_ENGINE1_FAILURE")).length,selected==="Engines"?1:0);
            assert.equal(runRpn(templateCode("Lovis_Generator_Isolation",1),values)
                .filter(event=>event.name.includes("ELECTRICAL_LINE_CONNECTION_TOGGLE")).length,selected==="Electrical"?1:0);
        }
        const relay=new Map([["A:GENERAL ENG PCT MAX RPM:1",50],
            ["A:ELECTRICAL GENERATOR AMPS:LH_Alternator",100],
            ["A:GENERAL ENG MASTER ALTERNATOR:1",1],["A:GENERAL ENG RPM:1",1350],
            ["A:LINE CONNECTION ON:LH_Alternator_Line",1],
            ["L:Lovis_FailureEffects_Disabled",1],["L:Lovis_FaultEffects_Electrical_Enabled",0]]);
        for(let i=0;i<=30;i++) {
            relay.set("E:SIMULATION TIME",100+i/10);
            runRpn(electrical,relay);
        }
        assert.equal(relay.get("L:Lovis_Gen1_Relay_Tripped"),1);
    }
    const {instrument,values}=fixture(()=>{throw new Error("unexpected_random_draw");});
    values.set("L:Lovis_FailureEffects_Disabled",1);
    values.set("A:GENERAL ENG COMBUSTION:1",1);
    values.set("L:Lovis_Wear_Vac_Health",10);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Fault_Sys")&8,8);
    assert.equal(values.get("L:Lovis_Fail_Vac"),1);
});

test("Sperry teardown before key-listener readiness cannot hang or register stale blocked inputs", async () => {
    const Controller=require("../html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisSperry.js");
    const h=sperryHarness();
    let ready;
    const disconnect=Controller.connectInputs(h.controller,{
        listen:(_name,callback)=>{ready=callback;},
        on:()=>assert.fail("Stopped bridge must not subscribe"),
        off:()=>assert.fail("Unregistered bridge must not unsubscribe"),
        call:()=>assert.fail("Stopped bridge must not intercept")
    });
    await disconnect();
    ready();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(h.controller.inputsReady,false);
});

test("Sperry Classic knobs address separate bounded references without modern switch commands", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    const clock = decode(classic.match(/<Component ID="Lovis_Sperry_Clock">\s*<Update Frequency="30">([\s\S]*?)<\/Update>/)[1]);
    const clockValues = new Map([["E:SIMULATION TIME",123.5]]);
    assert.deepEqual(runRpn(clock, clockValues), []);
    assert.equal(clockValues.get("L:Lovis_Sperry_Clock"), 123.5);
    for (const [node, field, initial, expected] of [
        ["SPERRY_Switch_hdghold","L:Lovis_Sperry_Course",359,0],
        ["SPERRY_Switch_althold","L:Lovis_Sperry_Bank",29.8,30],
        ["SPERRY_knob_pitchadjust","L:Lovis_Sperry_Pitch",-19.8,-20],
        ["SPERRY_knob_desired_heading","L:Lovis_Sperry_Dg_Offset",3,4]
    ]) {
        const body = classic.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
        const clockwise = decode(body.match(/<CLOCKWISE_CODE>([\s\S]*?)<\/CLOCKWISE_CODE>/)[1]);
        const values = new Map([[field,initial],["L:sperrycomplock",1],
            ["L:Duckworks_Switch_AP_Emergency_Position",1],["L:HydPumpSelectorHandle",0],
            ["L:Lovis_Sperry_Engaged",0],
            ["A:AUTOPILOT MASTER",0]]);
        assert.deepEqual(runRpn(clockwise, values), []);
        assert.equal(values.get(field), expected);
        assert.doesNotMatch(body, /K:AP_|K:HEADING_BUG/);
        if (node === "SPERRY_knob_desired_heading") {
            for (const [blocked, value] of [["L:sperrycomplock",0],
                ["L:HydPumpSelectorHandle",1],["L:Lovis_Sperry_Engaged",1],
                ["A:AUTOPILOT MASTER",1]]) {
                const denied = new Map(values);
                denied.set(blocked, value);
                runRpn(clockwise, denied);
                assert.equal(denied.get(field), expected, blocked + " blocks synchronization");
            }
        }
    }
    assert.doesNotMatch(classic, /<NODE_ID>SPERRY_Switch_AP_master<\/NODE_ID>/);
    const retrofit = readCockpitRpn("dc3_interior_retrofit.xml");
    assert.match(retrofit, /<Component ID="SPERRY_Switch_AP_master" Node="SPERRY_Switch_AP_master">/);
    const speed = classic.match(/<Template Name="Lovis_Sperry_Servo_Speed">([\s\S]*?)<\/Template>/)[1];
    for (const axis of ["Rudder","Aileron","Elevator"]) {
        const expanded = speed.replaceAll("#AXIS#",axis);
        const field = "L:Lovis_Sperry_"+axis+"_Speed";
        for (const [direction,initial,expected] of [["CLOCKWISE",0.1,0],["ANTICLOCKWISE",5.9,6],
            ["CLOCKWISE",3,2.75],["ANTICLOCKWISE",3,3.25]]) {
            const code = decode(expanded.match(new RegExp(`<${direction}_CODE>([\\s\\S]*?)</${direction}_CODE>`))[1]);
            const values = new Map([[field,initial]]);
            runRpn(code,values);
            assert.equal(values.get(field),expected);
        }
        assert.match(speed, /'WheelUp'[\s\S]*?'LeftSingle'[\s\S]*?if\{ #CLOCKWISE_CODE# \}/);
        assert.match(speed, /'WheelDown'[\s\S]*?'RightSingle'[\s\S]*?if\{ #ANTICLOCKWISE_CODE# \}/);
    }
});

test("Sperry command knobs expose consistent rotation and drag cues", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    for(const node of ["SPERRY_Switch_hdghold","SPERRY_Switch_althold","SPERRY_knob_pitchadjust"]) {
        const body = classic.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
        assert.match(body,new RegExp(`<HIGHLIGHT_NODE_ID>${node}</HIGHLIGHT_NODE_ID>`));
        for(const [field,value] of [["TT_ICON","ROTATE"],["TT_INTERACTION","PRIMARY_DOWN+X_AXIS"],
            ["TT_INTERACTION_LOCKABLE","X_AXIS"],["TT_VALUE_IS_DYNAMIC","true"]])
            assert.equal(body.match(new RegExp(`<${field}>([^<]+)</${field}>`))?.[1],value,
                node+": "+field+" must match the elevator control");
        const name = body.match(/<ANIM_NAME>([^<]+)<\/ANIM_NAME>/)[1];
        const animation = model.animations.find(entry => entry.name === name);
        assert.ok(animation,node+": interaction animation must exist");
        assert.ok(animation.channels.every(channel => channel.target.path === "rotation"),
            node+": animated hover cursor must reference rotation, not the old push/pull translation");
        assert.equal([...classic.matchAll(new RegExp(`<ANIM_NAME>${name}</ANIM_NAME>`,"g"))].length,1,
            node+": rotary animation must have one XML writer");
        if(node === "SPERRY_Switch_hdghold") {
            assert.match(body,/<WRAP>True<\/WRAP>/,"Full-circle course knob must wrap rather than stop at coincident endpoints");
            assert.match(body,/<ANIMCURSOR_MIN>-1<\/ANIMCURSOR_MIN>/);
            assert.match(body,/<ANIMCURSOR_MAX>-1<\/ANIMCURSOR_MAX>/,
                "Looping rotary cursor must have no finite endpoint limits");
        }
    }
    for(const [node,field,cases] of [
        ["SPERRY_Switch_hdghold","L:Lovis_Sperry_Course",[[-1,359],[0,0],[359,359],[360,0]]],
        ["SPERRY_Switch_althold","L:Lovis_Sperry_Bank",[[-30,0],[0,30],[30,60]]]
    ]) {
        const body = classic.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
        const code = decode(body.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
        for(const [input,expected] of cases) {
            const values = new Map([[field,input]]);
            assert.deepEqual(runRpn(code+" (>L:test_command_knob_frame)",values),[]);
            assert.equal(values.get("L:test_command_knob_frame"),expected,node+": original angle mapping preserved");
        }
    }
});

test("Sperry model rebuild preserves geometry and adds no duplicate rotary channels", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const nodes=JSON.stringify(model.nodes),meshes=JSON.stringify(model.meshes);
    const {build}=require("../tools/Build-SperryModel.cjs");
    const first=build(model);
    assert.equal(JSON.stringify(model.nodes),nodes);
    assert.equal(JSON.stringify(model.meshes),meshes);
    const json=JSON.stringify(model);
    assert.deepEqual(build(model),first);
    assert.equal(JSON.stringify(model),json,"Rebuild does not duplicate channels or accessors");
    for (const name of ["Lovis_Sperry_Rudder_Knob","Lovis_Sperry_Aileron_Knob","Lovis_Sperry_Aileron_Followup",
        "Lovis_Sperry_Rudder_Speed","Lovis_Sperry_Aileron_Speed","Lovis_Sperry_Elevator_Speed"]) {
        const matches=model.animations.filter(animation=>animation.name===name);
        assert.equal(matches.length,1);
        const sampler=matches[0].samplers[0];
        for (const index of [sampler.input,sampler.output]) {
            const accessor=model.accessors[index],view=model.bufferViews[accessor.bufferView];
            assert.ok(view.byteOffset+view.byteLength<=first.length);
        }
    }
});

test("Sperry bank follow-up moves the native top marker around the dial for small bank commands", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const bytes = require("../tools/Build-SperryModel.cjs").build(model);
    const marker = model.nodes.find(node => node.name === "aileron_alignment");
    const position = model.accessors[model.meshes[marker.mesh].primitives[0].attributes.POSITION];
    const center = position.min.map((value,i) => (value+position.max[i])/2);
    const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const rotate = (vector,q) => {
        const t = cross(q,vector).map(value => value*2), u = cross(q,t);
        return vector.map((value,i) => value+q[3]*t[i]+u[i]);
    };
    const local = rotate(center,marker.rotation);
    const animation = model.animations.find(entry => entry.name === "Lovis_Sperry_Aileron_Followup");
    const output = model.accessors[animation.samplers[0].output], view = model.bufferViews[output.bufferView];
    const key = index => [0,1,2,3].map(c => bytes.readFloatLE(view.byteOffset+index*16+c*4));
    const neutral = key(1), origin = rotate(local,neutral), offsets = [];
    for(const end of [key(0),key(2)]) {
        const q = neutral.map((value,i) => value*5/6+end[i]/6);
        const length = Math.hypot(...q), moved = rotate(local,q.map(value => value/length));
        offsets.push(moved[0]-origin[0]);
        assert.ok(Math.abs(moved[0]-origin[0]) >= 0.007,
            "A 10-degree bank command must move the top marker visibly, not rotate it in place");
        assert.ok(Math.abs(moved[1]-origin[1]) < 1e-5,"Marker must stay in the dial face plane");
    }
    assert.ok(offsets[0]*offsets[1] < 0,"Opposite bank commands must move the marker to opposite sides");
});

test("Sperry integrated valve scales register each setting on the forward rim without added pointers", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const {build} = require("../tools/Build-SperryModel.cjs");
    const bytes = build(model);
    const parent = model.nodes.find(node => node.name === "SPERRYshow");
    const classic = readCockpitRpn("dc3_interior.xml");
    for(const [axis,nodeName] of [["Rudder","SperrySpeedDialInop"],["Aileron","SpeedDialB"],["Elevator","SpeedDialC"]]) {
        const node = model.nodes.find(entry => entry.name === nodeName);
        const index = model.nodes.find(entry => entry.name === "Lovis_Sperry_"+axis+"_Speed_Index");
        assert.ok(parent.children.includes(model.nodes.indexOf(index)));
        assert.equal(index.translation[0],node.translation[0]);
        assert.ok(index.translation[1] > node.translation[1],"Index lies on the exposed forward rim");
        assert.ok(!model.animations.some(animation => animation.channels.some(channel =>
            channel.target.node === model.nodes.indexOf(index))),"Index must not rotate with the dial");
        const visibility = classic.match(new RegExp(`<Component ID="[^"]+" Node="Lovis_Sperry_${axis}_Speed_Index">([\\s\\S]*?)</Component>`));
        assert.ok(visibility,axis+": added pointer must have a visibility binding");
        const hidden = new Map();
        runRpn(decode(visibility[1].match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1])+
            " (>L:test_pointer_visible)",hidden);
        assert.equal(hidden.get("L:test_pointer_visible"),0);
        const animation = model.animations.find(entry => entry.name === "Lovis_Sperry_"+axis+"_Speed");
        assert.equal(animation.channels[0].target.node,model.nodes.indexOf(node));
        const output = model.accessors[animation.samplers[0].output];
        const view = model.bufferViews[output.bufferView];
        for(let setting = 0; setting <= 6; ++setting) {
            const z = bytes.readFloatLE(view.byteOffset+(6-setting)*16+8);
            const w = bytes.readFloatLE(view.byteOffset+(6-setting)*16+12);
            const angle = (setting-3)*50*Math.PI/180;
            const x = Math.sin(angle), y = Math.cos(angle);
            assert.ok(Math.abs((1-2*z*z)*x-2*z*w*y) < 1e-6,"Selected numeral centers on exposed forward rim");
            assert.ok(Math.abs(2*z*w*x+(1-2*z*z)*y-1) < 1e-6);
        }
    }
    const speed = classic.match(/<Template Name="Lovis_Sperry_Servo_Speed">([\s\S]*?)<\/Template>/)[1];
    const code = decode(speed.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]).replaceAll("#AXIS#","Rudder");
    for(const [input,expected] of [[-1,6],[1.25,4.75],[3,3],[6,0],[7,0]]) {
        const values = new Map([["L:Lovis_Sperry_Rudder_Speed",input]]);
        assert.deepEqual(runRpn(code+" (>L:test_speed_animation)",values),[]);
        assert.equal(values.get("L:test_speed_animation"),expected);
    }
});

test("Classic servo animation keyframes retain their intended rotation", () => {
    for (const [directory, name] of [["model.PaxLeftDoor","dc3PAXL"],["model.Cargo","dc3_Cargo"],
        ["model.PaxCargo","dc3_PaxCargo"],["model.PaxRightDoor","dc3PAXR"]]) {
        const dir=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
        const model=JSON.parse(fs.readFileSync(path.join(dir,name+"_interior_LOD00.gltf"),"utf8"));
        const bytes=fs.readFileSync(path.join(dir,"LovisSperryControls.bin"));
        for (const axis of ["Rudder","Aileron","Elevator"]) {
            const animation=model.animations.find(item=>item.name==="Lovis_Sperry_"+axis+"_Speed");
            const accessor=model.accessors[animation.samplers[0].output];
            const view=model.bufferViews[accessor.bufferView];
            assert.equal(model.buffers[view.buffer].uri,"LovisSperryControls.bin");
            for(let setting=0;setting<=6;setting++) {
                const offset=(view.byteOffset||0)+(accessor.byteOffset||0)+setting*16;
                const angle=(3-setting)*50*Math.PI/180;
                assert.ok(Math.abs(bytes.readFloatLE(offset+8)-Math.sin(angle/2))<1e-6,
                    directory+" "+axis+" "+setting);
            }
        }
    }
});

test("Sperry outer-rim numerals remain inside the face and clear the panel lip at every setting", () => {
    const {inspect,valveFace} = require("../tools/Build-SperryArtwork.cjs");
    const bytes = valveFace(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "texture","LOVIS_SPERRY_VALVE_ALB.PNG.KTX2")));
    const level = inspect(bytes).levels[0];
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const depth = Math.min(...["SperrySpeedDialInop","SpeedDialB","SpeedDialC"].map(name =>
        model.nodes.find(node => node.name === name).translation[1]));
    for(let setting = 0; setting <= 6; ++setting) {
        const angle = (setting-3)*50*Math.PI/180;
        let glyphPixels = 0;
        for(let y = 0; y < level.height; ++y) for(let x = 0; x < level.width; ++x) {
            const dx = x-256, dy = 256-y, radius = Math.hypot(dx,dy);
            if(radius <= 211) continue;
            const direction = Math.atan2(dx,dy);
            if(Math.abs(direction-angle) > 0.08 ||
                bytes.readUInt16LE(level.offset+(y*level.width+x)*8) <= 40000) continue;
            assert.ok(radius < 249,"Glyph must stay inside the smallest knurled face radius");
            const forward = (Math.sin(angle)*dx+Math.cos(angle)*dy)*0.039/256;
            assert.ok(depth+forward >= 0.003,"Glyph must clear native panel front by at least 3 mm");
            ++glyphPixels;
        }
        assert.ok(glyphPixels >= 32,setting+": numeral must occupy the visible outer annulus");
    }
});

test("Sperry selected scale digits read upright from the exposed forward edge at every setting", () => {
    const {inspect,valveFace} = require("../tools/Build-SperryArtwork.cjs");
    const saved = fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "texture","LOVIS_SPERRY_VALVE_ALB.PNG.KTX2"));
    const texture = valveFace(saved);
    assert.ok(texture.equals(saved),"Package must contain the upright artwork, not just a corrected generator");
    const level = inspect(texture).levels[0];
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const data = require("../tools/Build-SperryModel.cjs").build(model);
    const expected = [
        ["01110","10001","10011","10101","11001","10001","01110"],
        ["00100","01100","00100","00100","00100","00100","01110"],
        ["01110","10001","00001","00010","00100","01000","11111"],
        ["11110","00001","00001","01110","00001","00001","11110"],
        ["00010","00110","01010","10010","11111","00010","00010"],
        ["11111","10000","10000","11110","00001","00001","11110"],
        ["01110","10000","10000","11110","10001","10001","01110"]
    ];
    for(const axis of ["Rudder","Aileron","Elevator"]) {
        const animation = model.animations.find(entry => entry.name === "Lovis_Sperry_"+axis+"_Speed");
        const output = model.accessors[animation.samplers[0].output], view = model.bufferViews[output.bufferView];
        for(let setting = 0; setting <= 6; ++setting) {
            const z = data.readFloatLE(view.byteOffset+(6-setting)*16+8);
            const w = data.readFloatLE(view.byteOffset+(6-setting)*16+12);
            const cos = 1-2*z*z, sin = 2*z*w;
            for(let row = 0; row < 7; ++row) for(let col = 0; col < 5; ++col) {
                // Forward is screen-down from the pilot's view of this horizontal face.
                const right = (col-2)*4, forward = 228+(row-3)*4;
                const x = Math.round(256+cos*right+sin*forward);
                const y = Math.round(256+sin*right-cos*forward);
                const bright = texture.readUInt16LE(level.offset+(y*level.width+x)*8) > 40000;
                assert.equal(bright,expected[setting][row][col] === "1",
                    `${axis} ${setting}: glyph row ${row}, column ${col} must be upright, not inverted or mirrored`);
            }
        }
    }
});

test("Sperry new geometry uses bounded native vertices and matches original clockwise winding", () => {
    const model = JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const {build} = require("../tools/Build-SperryModel.cjs"), bytes = build(model);
    const buffers = model.buffers.map(buffer => buffer.uri === "LovisSperryControls.bin" ? bytes :
        fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.PaxLeftDoor",buffer.uri)));
    for(const name of ["SperrySpeedDialInop","Lovis_Sperry_Integrated_Valve","Lovis_Sperry_Fixed_Index","Lovis_Sperry_Master_Blank"]) {
        const primitive = model.meshes.find(mesh => mesh.name === name).primitives[0];
        const positions = model.accessors[primitive.attributes.POSITION], view = model.bufferViews[positions.bufferView];
        const elements = model.accessors[primitive.indices], elementView = model.bufferViews[elements.bufferView];
        const normals = model.accessors[primitive.attributes.NORMAL], normalView = model.bufferViews[normals.bufferView];
        const vertices = buffers[view.buffer], indicesBytes = buffers[elementView.buffer], normalBytes = buffers[normalView.buffer];
        assert.ok(view.byteOffset+view.byteLength <= vertices.length);
        assert.ok(elementView.byteOffset+elementView.byteLength <= indicesBytes.length);
        const vertex = index => [0,1,2].map(c => vertices.readFloatLE(
            view.byteOffset+(positions.byteOffset || 0)+index*view.byteStride+c*4));
        assert.ok([5123,5125].includes(elements.componentType));
        const indexSize = elements.componentType === 5123 ? 2 : 4;
        for(let i = 0; i < elements.count; i += 3) {
            const indices = [0,1,2].map(j => indicesBytes.readUIntLE(
                elementView.byteOffset+(elements.byteOffset || 0)+(i+j)*indexSize,indexSize));
            assert.ok(indices.every(index => index < positions.count));
            const [a,b,c] = indices.map(vertex), u = b.map((v,j) => v-a[j]), v = c.map((value,j) => value-a[j]);
            const cross = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const normal = [0,1,2].map(j => normalBytes.readInt8(
                normalView.byteOffset+normals.byteOffset+indices[0]*normalView.byteStride+j)/127);
            assert.ok(cross.reduce((sum,value,j) => sum+value*normal[j],0) < 0,
                name+": optimized MSFS faces must match the original native clockwise convention");
        }
    }
    const paint = model.materials.find(entry => entry.name === "Lovis_Sperry_Paint");
    const original = model.materials.find(entry => entry.name === "Sperry");
    assert.deepEqual(paint.normalTexture,original.normalTexture);
    assert.deepEqual(paint.occlusionTexture,original.occlusionTexture);
    assert.equal(paint.emissiveTexture,undefined,"Original Sperry material has no emissive lettering map");
    assert.notEqual(paint.pbrMetallicRoughness.baseColorTexture.index,original.pbrMetallicRoughness.baseColorTexture.index);
});

test("Classic Sperry hides obsolete master hardware while displaying the replacement plug", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    for(const node of ["SPERRY_Switch_AP_master","another001","Lovis_Sperry_Master_Blank"]) {
        const body = classic.match(new RegExp(`<Component ID="[^"]+" Node="${node}">([\\s\\S]*?)</Component>`));
        assert.ok(body,node+": missing overlay visibility binding");
        const code = decode(body[1].match(/<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/)[1]);
        const values = new Map();
        runRpn(code+" (>L:test_master_visible)",values);
        assert.equal(values.get("L:test_master_visible"),node === "Lovis_Sperry_Master_Blank" ? 1 : 0,
            node+": only the replacement plug must show");
    }
    assert.doesNotMatch(readCockpitRpn("dc3_interior_retrofit.xml"),/Lovis_Sperry_(?:No_Master_Bezel|Master_Plug)/);
    const directory = path.join(root,"SimObjects","Airplanes","lovis-dc3","model.PaxLeftDoor");
    const model = JSON.parse(fs.readFileSync(path.join(directory,"dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const panel = model.nodes.find(node => node.name === "SPERRYmain_surround");
    const bezel = model.nodes.find(node => node.name === "another001");
    const primitive = model.meshes[panel.mesh].primitives[0];
    const positions = model.accessors[primitive.attributes.POSITION], positionView = model.bufferViews[positions.bufferView];
    const elements = model.accessors[primitive.indices], elementView = model.bufferViews[elements.bufferView];
    const data = fs.readFileSync(path.join(directory,model.buffers[positionView.buffer].uri));
    assert.equal(elementView.buffer,positionView.buffer);
    const indexSize = elements.componentType === 5123 ? 2 : 4;
    const triangles = [];
    for(let i = 0; i < elements.count; i += 3) {
        const points = [0,1,2].map(j => {
            const index = data.readUIntLE(elementView.byteOffset+elements.byteOffset+(i+j)*indexSize,indexSize);
            return [0,1,2].map(c => data.readFloatLE(
                positionView.byteOffset+positions.byteOffset+index*positionView.byteStride+c*4));
        });
        if(points.every(point => Math.abs(point[1]) < 1e-6)) triangles.push(points);
    }
    for(const radius of [0,0.009,0.019]) for(let i = 0; i < 16; ++i) {
        const angle = i*Math.PI/8;
        const x = bezel.translation[0]-panel.translation[0]+Math.cos(angle)*radius;
        const z = bezel.translation[2]-panel.translation[2]+Math.sin(angle)*radius;
        const covered = triangles.some(([a,b,c]) => {
            const denominator = (b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
            if(Math.abs(denominator) < 1e-12) return false;
            const u = ((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/denominator;
            const v = ((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/denominator;
            return Math.min(u,v,1-u-v) >= -1e-6;
        });
        assert.ok(covered,"Native panel geometry spans the master area; rendered coverage still requires a cockpit check");
    }
});

test("Classic Sperry replacement plug covers the opening without the oversized raised patch", () => {
    const directory = path.join(root,"SimObjects","Airplanes","lovis-dc3","model.PaxLeftDoor");
    const model = JSON.parse(fs.readFileSync(path.join(directory,"dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const data = require("../tools/Build-SperryModel.cjs").build(model);
    const plug = model.nodes.find(node => node.name === "Lovis_Sperry_Master_Blank");
    const primitive = model.meshes[plug.mesh].primitives[0];
    const positions = model.accessors[primitive.attributes.POSITION], view = model.bufferViews[positions.bufferView];
    const points = Array.from({length:positions.count},(_,i) => [0,1,2].map(c =>
        data.readFloatLE(view.byteOffset+positions.byteOffset+i*view.byteStride+c*4)));
    for(const [x,y,z] of points) {
        assert.ok(Math.hypot(x,z) <= 0.009,"Plug radius must be less than half the old 19 mm radius");
        assert.ok(y+plug.translation[1] > 0 && y+plug.translation[1] <= 0.0005,
            "Plug must be above the panel but no more than 0.5 mm proud");
    }
    for(let i = 1; i < points.length; ++i)
        assert.ok(Math.hypot(points[i][0],points[i][2]) >= 0.0075,
            "Plug rim must cover the approximately 12 mm opening with a margin");
});

test("Sperry native paint repair preserves precision, alpha, metadata and pixels outside bounded repairs", () => {
    const {inspect,repair,encode} = require("../tools/Build-SperryArtwork.cjs");
    const template = fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "texture","LOVIS_SPERRY_VALVE_ALB.PNG.KTX2"));
    const pixels = Buffer.alloc(16*16*8);
    for(let i = 0; i < 16*16; ++i) for(let c = 0; c < 4; ++c) pixels.writeUInt16LE(i*151+c*37,i*8+c*2);
    pixels.writeUInt16LE(60000,(5*16+7)*8);
    const original = encode(template,pixels,16,16);
    const repaired = repair(original,[[6,4,10,8]],-4), info = inspect(original);
    assert.equal(repaired.length,original.length);
    let rectangle = [6,4,10,8];
    const dataOffsets = new Set();
    for(const level of info.levels) {
        const [left,top,right,bottom] = rectangle;
        for(let y = 0; y < level.height; ++y) for(let x = 0; x < level.width; ++x) {
            const offset = level.offset+(y*level.width+x)*8;
            assert.equal(repaired.readUInt16LE(offset+6),original.readUInt16LE(offset+6),"Native alpha unchanged");
            if(x >= left && x < right && y >= top && y < bottom) {
                for(let b = 0; b < 6; ++b) dataOffsets.add(offset+b);
            } else assert.ok(repaired.subarray(offset,offset+8).equals(original.subarray(offset,offset+8)));
        }
        rectangle = rectangle.map((value,index) => index < 2 ? Math.floor(value/2) : Math.ceil(value/2));
    }
    for(let i = 0; i < original.length; ++i) if(!dataOffsets.has(i)) assert.equal(repaired[i],original[i]);
    const offset = info.levels[0].offset+(5*16+7)*8;
    assert.equal(repaired.readUInt16LE(offset),Math.round((60000+(5*16+7)*151)/2),
        "Donor paint is matched to the surrounding gradient, not pasted as a darker rectangle");
    assert.throws(() => repair(original,[[0,0,2,2]],-4),/Paint donor outside/);
    assert.throws(() => inspect(original.subarray(0,100)),/Truncated/);
});

test("Sperry model rebuild rejects duplicate or competing owned rotation channels", () => {
    const original=JSON.parse(fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3",
        "model.PaxLeftDoor","dc3PAXL_interior_LOD00.gltf"),"utf8"));
    const {build}=require("../tools/Build-SperryModel.cjs");
    build(original);
    for(const mutation of ["duplicate","competing","path"]) {
        const model=JSON.parse(JSON.stringify(original));
        const animation=model.animations.find(entry=>entry.name==="Lovis_Sperry_Rudder_Knob");
        if(mutation==="path")animation.channels[0].target.path="translation";
        else {
            const copy=JSON.parse(JSON.stringify(animation));
            if(mutation==="competing")copy.name="Other_Rudder_Rotation";
            model.animations.push(copy);
        }
        assert.throws(()=>build(model),/Duplicate Sperry animation|Competing rotation|Sperry animation path changed/);
    }
});

test("cowl selectors synchronize their input-event positions after cockpit restoration", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const fragment = source.match(/<Component ID="Lovis_Cowl_Selector_Sync">([\s\S]*?)<\/Component>/);
        assert.ok(fragment, `${name}: missing cowl selector synchronization`);
        const update = fragment[1].match(/<Update Frequency="[^"]+">([\s\S]*?)<\/Update>/);
        assert.ok(update);
        const program = parseStrictRpn(decode(update[1]));
        for (const [ready, complete, admission, left, right, inputLeft, inputRight, expected] of [
            [2,1,1,3,3,0,0,[[0,3],[1,3]]],
            [2,1,1,0,2,3,2,[[0,0]]],
            [2,1,1,2,1,2,1,[]],
            [0,1,1,3,3,0,0,[]], [2,0,1,3,3,0,0,[]], [2,1,2,3,3,0,0,[]],
            [2,1,1,4,2.5,0,0,[]], [2,1,1,-1,3,0,0,[[1,3]]]
        ]) {
            const machine = new StrictRpnMachine({
                "L:Lovis_Persistence_Ready": ready, "L:Lovis_Cockpit_Restore_Complete": complete,
                "L:Lovis_Cockpit_Restore_Admission": admission,
                "L:DC3_lever_cowl_flaps0": left, "L:DC3_lever_cowl_flaps1": right,
                "B:INSTRUMENT_DC3_lever_cowl_flaps0_knob": inputLeft,
                "B:INSTRUMENT_DC3_lever_cowl_flaps1_knob": inputRight
            }).execute(program);
            assert.deepEqual(machine.stack, []);
            const writes = machine.writes.filter(([key]) =>
                /^B:INSTRUMENT_DC3_lever_cowl_flaps[01]_knob_Set$/.test(key));
            assert.deepEqual(writes, expected.map(([side,value]) =>
                [`B:INSTRUMENT_DC3_lever_cowl_flaps${side}_knob_Set`, value]));
        }
    }
});

test("manifold selector synchronizes the input-event position after cockpit restoration", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const fragment = source.match(/<Component ID="Lovis_Manifold_Selector_Sync">([\s\S]*?)<\/Component>/);
        assert.ok(fragment, `${name}: missing selector synchronization`);
        const update = fragment[1].match(/<Update Frequency="[^"]+">([\s\S]*?)<\/Update>/);
        assert.ok(update);
        const program = parseStrictRpn(decode(update[1]));
        for (const [ready, complete, admission, local, input, expected] of [
            [2,1,1,3,0,3], [2,1,1,0,3,0], [2,1,1,2,2,null],
            [0,1,1,3,0,null], [2,0,1,3,0,null], [2,1,2,3,0,null],
            [2,1,1,4,0,null], [2,1,1,-1,0,null], [2,1,1,2.5,0,null]
        ]) {
            const machine = new StrictRpnMachine({
                "L:Lovis_Persistence_Ready": ready, "L:Lovis_Cockpit_Restore_Complete": complete,
                "L:Lovis_Cockpit_Restore_Admission": admission,
                "L:DC3_manifold_gauge_select": local,
                "B:INSTRUMENT_DC3_manifold_gauge_select_knob": input
            }).execute(program);
            assert.deepEqual(machine.stack, []);
            const calls = machine.writes.filter(([key]) =>
                key === "B:INSTRUMENT_DC3_manifold_gauge_select_knob_Set");
            assert.deepEqual(calls, expected === null ? [] :
                [["B:INSTRUMENT_DC3_manifold_gauge_select_knob_Set", expected]]);
        }
    }
});

test("Duckworks tooltip probe uses dynamic literals for cowl, manifold and pump selector", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        for (const [node, title, action, values] of [
            ["DC3_lever_cowl_flaps0_knob", "Cowl Flaps", "Select the cowl flap position", ["Closed", "Off", "Trail", "Open"]],
            ["DC3_lever_cowl_flaps1_knob", "Cowl Flaps", "Select the cowl flap position", ["Closed", "Off", "Trail", "Open"]],
            ["DC3_manifold_gauge_select_knob", "Manifold Pressure Selector", "Select manifold pressure indication", ["Engine lines bleed", "Opposite engine and instruments", "Instrument lines bleed", "Normal"]]
        ]) {
            const body = source.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
            assert.ok(body.includes("<TOOLTIP_TITLE_IS_DYNAMIC>True</TOOLTIP_TITLE_IS_DYNAMIC>"), node);
            assert.ok(body.includes(`<TOOLTIP_TITLE>'${title}'</TOOLTIP_TITLE>`), node);
            assert.ok(body.includes("<TT_DESCRIPTION_IS_DYNAMIC>True</TT_DESCRIPTION_IS_DYNAMIC>"), node);
            assert.ok(body.includes(`<TT_DESCRIPTION>'${action}'</TT_DESCRIPTION>`), node);
            assert.ok(body.includes("<TT_DESCRIPTION_ID/>"), node);
            values.forEach((value, index) => {
                assert.ok(body.includes(`<TT_VALUE_${index}_IS_DYNAMIC>True</TT_VALUE_${index}_IS_DYNAMIC>`), node);
                assert.ok(body.includes(`<TT_VALUE_${index + 1}>'${value}'</TT_VALUE_${index + 1}>`), node);
            });
        }
        if (name !== "dc3_interior.xml") continue; // Retrofit selector is a fixed INOP placard.
        const pump = source.match(/<Template Name="Lovis_Sperry_Pump_Selector">([\s\S]*?)<\/DefaultTemplateParameters>/)[1];
        assert.ok(pump.includes("<TOOLTIP_TITLE_IS_DYNAMIC>True</TOOLTIP_TITLE_IS_DYNAMIC>"));
        assert.ok(pump.includes("<TOOLTIP_TITLE>'Hydraulic Pump Selector'</TOOLTIP_TITLE>"));
        assert.ok(pump.includes("<TOOLTIPID>Hydraulic pump selector</TOOLTIPID>"));
    }
});

test("battery cart controls describe the selector and deployment, not external power", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const battery = source.match(/<UseTemplate Name="DUCKWORKS_SWITCH_BAT_Template">([\s\S]*?)<\/UseTemplate>/)[1];
        const cart = source.match(/<UseTemplate Name="Lovis_Switch_BatCart">([\s\S]*?)<\/UseTemplate>/)[1];
        assert.match(battery, /<TOOLTIPID>Battery source: ship or cart<\/TOOLTIPID>/);
        assert.match(cart, /<TOOLTIPID>Battery cart: deploy or stow<\/TOOLTIPID>/);
        assert.match(cart, /<ANIMTIP_0>Battery cart: deploy or stow<\/ANIMTIP_0>/);
        assert.match(cart, /<ANIMTIP_1>Battery cart: deploy or stow<\/ANIMTIP_1>/);
        assert.doesNotMatch(cart, /EXT_PWR/);
    }
});

test("inherited fuel, flap, hydraulic and fire controls have literal tooltip fields", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        for (const [node, title, action] of [
            ["LeftAux", "Fuel Selector: Left Auxiliary", "Select Left Auxiliary"],
            ["FlapHandle", "Flap Handle", "Raise or lower the flaps; return to neutral to stop"],
            ["HydShutOffValve", "Hydraulic Shutoff Valve", "Open or close the hydraulic shutoff valve"],
            ["Fire_door", "Fire Control Door", "Open or close the fire control door"]
        ]) {
            const body = source.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
            assert.ok(body.includes("<TOOLTIP_TITLE_IS_DYNAMIC>True</TOOLTIP_TITLE_IS_DYNAMIC>"), node);
            assert.ok(body.includes(`<TOOLTIP_TITLE>'${title}'</TOOLTIP_TITLE>`), node);
            assert.ok(body.includes("<TT_DESCRIPTION_IS_DYNAMIC>True</TT_DESCRIPTION_IS_DYNAMIC>"), node);
            assert.ok(body.includes(`<TT_DESCRIPTION>'${action}'</TT_DESCRIPTION>`), node);
            assert.ok(body.includes("<TT_DESCRIPTION_ID/>"), node);
        }
        assert.doesNotMatch(source, /<(?:TOOLTIP_TITLE|TT_DESCRIPTION_ID)>COCKPIT\.TOOLTIPS\./);
    }
});

test("Sperry Classic tooltips expand literal titles and descriptions through the knob template", () => {
    const classic = readCockpitRpn("dc3_interior.xml");
    const wrapper = classic.match(/<Template Name="AH_modern_knob_template">([\s\S]*?)<\/Template>/)[1];
    assert.match(wrapper, /<UseTemplate Name="ASOBO_INSTRUMENT_Base_Template">/);
    const parameters = source => Object.fromEntries([...source.matchAll(
        /<([A-Z_]+)>([^<]*)<\/\1>|<([A-Z_]+)\s*\/>/g
    )].map(match => [match[1] || match[3], decode(match[2] || "").trim()]));
    const defaults = parameters(wrapper.match(/<Parameters Type="Default">([\s\S]*?)<\/Parameters>/)[1]);
    for (const [node, expectedTitle, expectedDescription] of [
        ["SPERRY_Switch_althold", "Sperry Aileron / Bank", "Set bank independently; return to zero to remove bank"],
        ["SPERRY_Switch_hdghold", "Sperry Rudder / Course", "Align the cards before engagement; turn smoothly through rudder, adding bank as needed"],
        ["SPERRY_knob_desired_heading", "Sperry Directional Gyro Alignment", "With lever aft and gyro caged, synchronize its lower card to the compass"],
        ["SPERRY_knob_pitchadjust", "Sperry Elevator / Pitch", "Set pitch attitude; control power and monitor airspeed"],
        ["SPERRY_knob_attitude_wing", "Sperry Miniature Airplane Alignment", "Adjust the visual reference height; this is not the aileron servo control"],
        ["SPERRY_Switch_dgcage", "Sperry Bank / Climb Gyro Cage", "Cage or uncage the attitude reference; this does not disconnect the servos"],
        ["SPERRY_Switch_heading_cage", "Sperry Directional Gyro Cage", "Push in to cage for compass alignment; caging does not disconnect the servos"]
    ]) {
        const body = classic.match(new RegExp(`<NODE_ID>${node}</NODE_ID>([\\s\\S]*?)</UseTemplate>`))[1];
        const inputs = parameters(body);
        const expanded = {...Object.fromEntries(Object.entries(defaults).map(([key, value]) =>
            [key, value.replace(/#([A-Z_]+)#/g, (_, name) => inputs[name] ?? "")])), ...inputs};
        // The SDK emits these fields with RPN=<dynamic flag>; unquoted static text is a localization ID.
        for (const [field, flag, expected] of [
            ["TOOLTIP_TITLE", "TOOLTIP_TITLE_IS_DYNAMIC", expectedTitle],
            ["TT_DESCRIPTION", "TT_DESCRIPTION_IS_DYNAMIC", expectedDescription]
        ]) {
            assert.equal(expanded[flag], "True", `${node}: ${field} must use RPN, not localization lookup`);
            const literal = expanded[field].match(/^'([^']+)'$/);
            assert.ok(literal, `${node}: ${field} must return one quoted string`);
            assert.equal(literal[1], expected);
        }
        assert.equal(expanded.TT_DESCRIPTION_ID, "", `${node}: do not localize the literal description`);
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
    const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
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
            new RegExp(`Inputs:EnginePump${engine} #Outputs:MainHydraulicJunction #Valves:EnginePump${engine}DeliveryValve #NonReturn:True`));
        assert.match(byName.get(`EnginePump${engine}DeliveryValve`), /Type:ShutOff/);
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
    assert.doesNotMatch(update[1], /L:Lovis_Wear_Hyd|L:Lovis_Fault_|Squawk|Service|\(&gt;L:Lovis_Hyd_Fluid_Pct/);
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
    values.set("L:Lovis_FailureEffects_Disabled", 1);
    check(0, 0.8, 2, 10);
    check(0, 0.1, 2, 0.9);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 0);
    values.set("L:Lovis_FailureEffects_Disabled", 0);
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
    const aircraft = path.join(output, "SimObjects", "Airplanes", "lovis-dc3");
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
    const nativeDirectory = path.join(source, "SimObjects", "Airplanes", "lovis-dc3");
    fs.mkdirSync(nativeDirectory, { recursive: true });
    const nativeNames = ["engines.cfg", "flight_model.cfg"];
    const nativeFiles = nativeNames.map(name => ({
        name,
        data: fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", name))
    }));
    for (const { name, data } of nativeFiles) fs.writeFileSync(path.join(nativeDirectory, name), data);
    fs.writeFileSync(path.join(nativeDirectory, "apron.flt"), "original flight state");
    fs.writeFileSync(path.join(source, "layout.json"), JSON.stringify({ content: [
        { path: "systems.cfg", size: 16, date: 0 },
        { path: "SimObjects/Airplanes/lovis-dc3/apron.flt", size: 21, date: 0 },
        ...nativeFiles.map(({ name, data }) => ({
            path: `SimObjects/Airplanes/lovis-dc3/${name}`, size: data.length, date: 0
        }))
    ] }));
    const ownedOutput = path.join(temp, "owned-candidate");
    build(source, model, states, ownedOutput, installed);
    const ownedAircraft = path.join(ownedOutput, "SimObjects", "Airplanes", "lovis-dc3");
    assert.match(fs.readFileSync(path.join(ownedAircraft, "apron.flt"), "utf8"), /FillRatio:0\.80/);
    for (const { name, data } of nativeFiles) {
        assert.deepEqual(fs.readFileSync(path.join(ownedAircraft, name)), data,
            `Repository-owned ${name} must not be replaced by the external baseline`);
    }
    const ownedLayout = JSON.parse(fs.readFileSync(path.join(ownedOutput, "layout.json"), "utf8"));
    for (const { name, data } of nativeFiles) {
        const entries = ownedLayout.content.filter(entry =>
            entry.path === `SimObjects/Airplanes/lovis-dc3/${name}`);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].size, data.length);
    }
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
                "L:Lovis_Cockpit_Restore_Complete": 1,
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
        stopped.set("L:Lovis_Persistence_Ready",2);
        stopped.execute(code);
        assert.deepEqual(stopped.events, [], `${name}: cockpit restoration pending`);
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
                ["L:Lovis_Cockpit_Restore_Complete", 1],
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
                ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Cockpit_Restore_Complete", 1], ["E:SIMULATION TIME", 0],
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
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Cockpit_Restore_Complete", 1],
            ["L:Lovis_Hyd_CowlClock_Initialized", 1],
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
        values.set("L:Lovis_Cockpit_Restore_Complete",0);
        values.set("E:SIMULATION TIME",3.2);
        assert.equal(runRpn(code,values).length,0,"restoration holds the actuator stationary");
    }
});

test("TRAIL cowl targets and caches stay within command bounds in both variants", () => {
    for(const variant of ["classic","retrofit"]) {
        const source=fs.readFileSync(path.join(root,"src","maintenance",`${variant}-rpn.xml`),"utf8");
        const start=source.indexOf("(L:DC3_lever_cowl_flaps0, number) 2 ==");
        const end=source.indexOf("(L:APhydroValve, bool)",start);
        assert.ok(start>=0&&end>start);
        const code=decode(source.slice(start,end));
        for(const [wind,expected] of [[-6.449,16383],[0,16383],[100,10561],[400,0]]) {
            const values=new Map([
                ["L:DC3_lever_cowl_flaps0",2],["L:DC3_lever_cowl_flaps1",2],
                ["L:Lovis_Cockpit_Restore_Complete",1],["L:Lovis_Persistence_Ready",2],
                ["L:cowlflapcount",50],["A:RELATIVE WIND VELOCITY BODY Z",wind]
            ]);
            const machine=new StrictRpnMachine(Object.fromEntries(values)).execute(parseStrictRpn(code));
            assert.deepEqual(machine.events.map(event=>event[0]),["K:COWLFLAP1_SET","K:COWLFLAP2_SET"]);
            for(const [index,event] of machine.events.entries()) {
                assert.ok(event[1]>=0&&event[1]<=16383,`${variant}: ${wind} mph`);
                assert.ok(Math.abs(event[1]-expected)<1e-8);
                assert.equal(machine.get(`L:Duckworks_Cowl_Position_${index+1}`),event[1]);
            }
            assert.deepEqual(machine.stack,[]);
        }
    }
});

test("carb heat lock updates wait for cockpit restoration in both variants", () => {
    for(const name of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const source=readCockpitRpn(name);
        const update=source.match(/<Update Frequency="25">\s*(\(L:Lovis_Cockpit_Restore_Complete[\s\S]*?)<\/Update>/);
        assert.ok(update,name);
        for(const [ready,locked,count] of [[0,1,0],[1,1,1],[1,0,0]]) {
            const values=new Map([
                ["L:Lovis_Cockpit_Restore_Complete",ready],["L:CarbHeatLock",locked],
                ["L:DUCKWORKS_CARB_HEAT_HOLD1",75],["A:GENERAL ENG ANTI ICE POSITION:1",50]
            ]);
            const events=runRpn(decode(update[1]),values);
            assert.equal(events.filter(event=>event.name==="K:ANTI_ICE_GRADUAL_SET_ENG1").length,count);
            assert.equal(values.get("L:DUCKWORKS_CARB_HEAT_HOLD1"),ready&&!locked?50:75);
        }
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

test("severely worn flaps hold their current target for cockpit and external commands", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const template = xml.match(/<Template Name="Lovis_Hydraulic_Flap_Control">([\s\S]*?)<\/Template>/)[1];
    const update = decode(template.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const input = xml.match(/<InputEvent ID="LOVIS_HYDRAULIC_FLAPS">([\s\S]*?)<\/InputEvent>/)[1];
    const external = decode(input.match(/<Set>\s*<Code>([\s\S]*?)<\/Code>/)[1])
        .replace(/\bp([0-3])\b/g, (_, index) => String([3, 0, 100, 0][Number(index)]));
    for (const position of [0, 25, 100]) {
        const values = new Map([
            ["L:flapfuncinit", 1], ["L:FlapSelector", 1], ["L:FlapHandle", 2],
            ["L:Lovis_CockpitFlapPreviousHandle", 2], ["A:TRAILING EDGE FLAPS LEFT PERCENT", position],
            ["A:FLAPS HANDLE PERCENT", position === 100 ? 0 : 100],
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Wear_Flap_Health", 39],
            ["L:Lovis_FaultEffects_Hydraulics_Enabled", 1]
        ]);
        assert.deepEqual(runRpn(update, values), [
            { name: "K:FLAPS_CONTINUOUS_SET", value: position * 16383 / 100 }
        ]);
        assert.equal(values.get("L:FlapHandle"), 2);
        assert.deepEqual(runRpn(external, values), [
            { name: "K:FLAPS_CONTINUOUS_SET", value: position * 16383 / 100 }
        ]);
        for (const [name, value] of [
            ["L:Lovis_FailureEffects_Disabled", 1], ["L:Lovis_Wear_Flap_Health", 40],
            ["L:Lovis_Persistence_Ready", 0], ["L:Lovis_FaultEffects_Hydraulics_Enabled", 0]
        ]) {
            const normal = new Map(values);
            normal.set(name, value);
            assert.deepEqual(runRpn(external, normal), [
                { name: "K:FLAPS_CONTINUOUS_SET", value: 16383 }
            ], name);
        }
    }
});

function flapReliefLimit(speed) {
    const factors = [0, 1, 24025 / 17424, 24025 / 13924, 24025 / 12544];
    const factor = 24025 / Math.max(speed, 1) ** 2;
    for (let i = 1; i < factors.length; i++) {
        if (factor <= factors[i]) return 25 * (i - 1 + (factor - factors[i - 1]) / (factors[i] - factors[i - 1]));
    }
    return 100;
}

test("continuous cockpit flap commands respect speed relief and resume below it", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const template = xml.match(/<Template Name="Lovis_Hydraulic_Flap_Control">([\s\S]*?)<\/Template>/);
    assert.ok(template);
    const code = decode(template[1].match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    const values = new Map([
        ["L:flapfuncinit", 1], ["L:FlapSelector", 1], ["L:FlapHandle", 2],
        ["L:Lovis_CockpitFlapPreviousHandle", 2], ["A:TRAILING EDGE FLAPS LEFT PERCENT", 10],
        ["A:FLAPS HANDLE PERCENT", 100], ["A:AIRSPEED INDICATED", 113]
    ]);
    const relief113 = flapReliefLimit(113);
    const assertTarget = expected => {
        const events = runRpn(code, values);
        assert.equal(events.length, 1);
        assert.equal(events[0].name, "K:FLAPS_CONTINUOUS_SET");
        assert.ok(Math.abs(events[0].value - expected * 16383 / 100) < 1e-8);
    };
    assertTarget(relief113);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", relief113);
    values.set("A:FLAPS HANDLE PERCENT", relief113);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:FlapHandle"), 2);
    values.set("A:AIRSPEED INDICATED", 112);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 16383 }]);
    values.set("A:AIRSPEED INDICATED", 113);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 40);
    values.set("A:FLAPS HANDLE PERCENT", 100);
    assertTarget(relief113);
    values.set("L:FlapHandle", 0);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 0 }]);
    values.set("L:FlapHandle", 1);
    assert.deepEqual(runRpn(code, values), [{ name: "K:FLAPS_CONTINUOUS_SET", value: 40 * 16383 / 100 }]);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 0);
    assertTarget(relief113);
    values.set("A:AIRSPEED INDICATED", 160);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 90);
    values.set("A:FLAPS HANDLE PERCENT", 90);
    assertTarget(flapReliefLimit(160));
});

test("flap relief uses calibrated back pressure and models the full-down stop", () => {
    const xml = fs.readFileSync(path.join(root, "ModelBehaviorDefs", "LovisDC3", "Hydraulics.xml"), "utf8");
    const body = xml.match(/<Template Name="Lovis_Hydraulic_Flap_Control">([\s\S]*?)<\/Template>/)[1];
    const code = decode(body.match(/<UPDATE_CODE>([\s\S]*?)<\/UPDATE_CODE>/)[1]);
    for (const [position, speed] of [[25, 155], [50, 132], [75, 118], [100, 112]]) {
        const values = new Map([
            ["L:flapfuncinit", 1], ["L:FlapSelector", 1], ["L:FlapHandle", 1],
            ["L:Lovis_CockpitFlapPreviousHandle", 1], ["A:TRAILING EDGE FLAPS LEFT PERCENT", position],
            ["A:FLAPS HANDLE PERCENT", position], ["A:AIRSPEED INDICATED", speed]
        ]);
        runRpn(code, values);
        assert.ok(Math.abs(values.get("L:Lovis_FlapRelief_AeroPressure_Psi") - 485) < 1e-8);
        assert.ok(Math.abs(values.get("L:Lovis_FlapRelief_MaxPct") - position) < 1e-8);
        assert.equal(values.get("L:Lovis_FlapRelief_Open"), 0);
        values.set("A:AIRSPEED INDICATED", speed + 1);
        const events = runRpn(code, values);
        assert.equal(values.get("L:Lovis_FlapRelief_Open"), 1);
        assert.equal(values.get("L:Lovis_FlapRelief_DownLine_Psi"), 485);
        assert.ok(events.some(event => event.name === "K:FLAPS_CONTINUOUS_SET" && event.value < position * 16383 / 100));
    }
    const values = new Map([
        ["L:flapfuncinit", 1], ["L:FlapSelector", 1], ["L:FlapHandle", 1],
        ["L:Lovis_CockpitFlapPreviousHandle", 1], ["A:TRAILING EDGE FLAPS LEFT PERCENT", 25],
        ["A:FLAPS HANDLE PERCENT", 25], ["A:AIRSPEED INDICATED", 112],
        ["A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 850]
    ]);
    runRpn(code, values);
    assert.ok(Math.abs(values.get("L:Lovis_FlapRelief_DownLine_Psi") - 485 * (112 / 155) ** 2) < 1e-8);
    assert.equal(values.get("L:Lovis_FlapRelief_Open"), 0);
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 100);
    values.set("A:FLAPS HANDLE PERCENT", 100);
    values.set("A:AIRSPEED INDICATED", 0);
    values.set("L:FlapHandle", 2);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_FlapRelief_AeroPressure_Psi"), 0);
    assert.equal(values.get("L:Lovis_FlapRelief_DownLine_Psi"), 485);
    assert.equal(values.get("L:Lovis_FlapRelief_Open"), 1);
    values.set("A:HYDRAULIC ACTUATOR PRESSURE:MainFlaps", 400);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_FlapRelief_Open"), 0);
    assert.equal(values.get("L:Lovis_FlapRelief_DownLine_Psi"), 400);
    values.set("L:FlapHandle", 1);
    runRpn(code, values);
    assert.equal(values.get("L:Lovis_FlapRelief_Open"), 0);
    assert.equal(values.get("L:Lovis_FlapRelief_DownLine_Psi"), 0);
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
        ["FLAPS_DECR", 1, 37, 113, 25],
        ["FLAPS_DOWN", 0, 0, 112, 100],
        ["FLAPS_DOWN", 0, 0, 118, 75],
        ["FLAPS_DOWN", 0, 0, 132, 50],
        ["FLAPS_DOWN", 0, 0, 155, 25],
        ["FLAPS_DOWN", 0, 0, 113, flapReliefLimit(113)],
        ["FLAPS_DOWN", 0, 50, 113, flapReliefLimit(113)],
        ["FLAPS_DOWN", 0, 75, 113, flapReliefLimit(113)],
        ["FLAPS_DOWN", 0, 0, 160, flapReliefLimit(160)],
        ["FLAPS_DOWN", 0, 90, 160, flapReliefLimit(160)],
        ["FLAPS_UP", 0, 50, 113, 0],
        ["AXIS_FLAPS_SET", 0, 0, 0, 50],
        ["FLAPS_CONTINUOUS_SET", 0, 50, 0, 0],
        ["FLAPS_CONTINUOUS_SET", 8191, 0, 0, 8191 * 100 / 16383],
        ["FLAPS_CONTINUOUS_SET", 16383, 0, 113, flapReliefLimit(113)],
        ["FLAPS_CONTINUOUS_SET", 3277, 50, 113, 3277 * 100 / 16383]
    ]) {
        assert.ok(Math.abs(send(event, raw, position, speed) - expected) < 1e-8, event);
    }
});

for (const variant of ["classic", "retrofit"])
test(`both variants restore right fuel selector for native tank variants (${variant})`, () => {
    const source = fs.readFileSync(path.join(root, "src", "maintenance", variant + "-rpn.xml"), "utf8");
    const body = source.match(/(\(A:FUEL TANK SELECTOR:2,number\) 0 ==[\s\S]*?\(A:FUEL TANK SELECTOR:2,number\) 7 == or if\{ 4 \(&gt;L:RightFuelSelector, number\) \})/);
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

test("throttle animation tracks the commanded lever without a slow full-travel limit", () => {
    const body = templates.match(/<Template Name="Lovis_Engine_Throttle">([\s\S]*?)<\/Template>/)[1];
    const animation = body.match(/<UseTemplate Name="ASOBO_GT_Anim_Code">([\s\S]*?)<\/UseTemplate>/)[1];
    const lag = Number(animation.match(/<ANIM_LAG>(\d+)<\/ANIM_LAG>/)[1]);
    assert.ok(100 / lag <= 0.25, "100 animation frames should take at most 0.25 seconds");
    const code = decode(animation.match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
    for (const engine of [1, 2]) for (const position of [0, 0.5, 1]) {
        const values = new Map([[`L:DUCKWORKS_THROTTLE${engine}_SET`, position]]);
        assert.deepEqual(runRpn(code.replace(/#ID#/g, engine) + " (>L:Test_Throttle_Animation, number)", values), []);
        assert.equal(values.get("L:Test_Throttle_Animation"), position * 100);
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

test("disabled failure effects remove modeled ice and fouling throttle penalties without changing their state", () => {
    const values = new Map([
        ["L:DUCKWORKS_THROTTLE1_SET", 1], ["L:C47_supercharger_eng1", 1],
        ["L:Lovis_Carb_Ice_1", 90], ["L:Lovis_Plug_Foul_1", 50],
        ["A:RECIP ENG LEFT MAGNETO:1", 1], ["A:RECIP ENG RIGHT MAGNETO:1", 0],
        ["L:Lovis_FailureEffects_Disabled", 1]
    ]);
    assert.equal(runRpn(templateCode("Lovis_Engine_Throttle", 1), values)[0].value, 16384);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 90);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"), 50);
});

test("engine wear throttle penalty is bounded, independent and gated by restored state and engine effects", () => {
    for (const engine of [1, 2]) {
        const code = templateCode("Lovis_Engine_Throttle", engine);
        const state = () => new Map([
            [`L:DUCKWORKS_THROTTLE${engine}_SET`, 1], [`L:C47_supercharger_eng${engine}`, 1],
            [`A:RECIP ENG LEFT MAGNETO:${engine}`, 1], [`A:RECIP ENG RIGHT MAGNETO:${engine}`, 1],
            ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_FaultEffects_Engines_Enabled", 1]
        ]);
        for (const [health, factor] of [[100, 1], [75, 1], [50, 1 - 5 / 65], [10, 0.8], [0, 0.8]]) {
            const values = state();
            values.set(`L:Lovis_Wear_Eng${engine}_Health`, health);
            assert.ok(Math.abs(runRpn(code, values)[0].value - 16384 * factor) < 1e-8);
            for (const [name, value] of [["L:Lovis_FailureEffects_Disabled", 1],
                ["L:Lovis_FaultEffects_Engines_Enabled", 0], ["L:Lovis_Persistence_Ready", 1]]) {
                const gated = state();
                gated.set(`L:Lovis_Wear_Eng${engine}_Health`, health);
                gated.set(name, value);
                assert.equal(runRpn(code, gated)[0].value, 16384);
            }
        }
    }
});

test("sustained low oil pressure wears only the affected running engine after a grace period", () => {
    const { values, instrument } = fixture();
    instrument.updateLowOilPressureWear(1, true, 1800, 10, 30);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    instrument.updateLowOilPressureWear(1, true, 1800, 10, 10);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 99.5);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"), 100);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 2, 2);
    assert.ok(instrument.eventLog.some(text => text.includes("ENG1_LOW_OIL_PRESSURE")));
    instrument.updateLowOilPressureWear(1, true, 1800, 20, 5);
    instrument.updateLowOilPressureWear(1, true, 1800, 10, 30);
    instrument.updateLowOilPressureWear(1, true, 1200, 10, 10);
    instrument.updateLowOilPressureWear(1, false, 1800, 10, 60);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 99.5);
    assert.throws(() => instrument.updateLowOilPressureWear(1, true, 1800, NaN, 1),
        /invalid_low_oil_pressure_wear_input/);
});

test("engine wear failure is recorded in track only and native effects remain gated", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture(() => { throw new Error("unexpected_random_draw"); });
        values.set("A:MOTION SIMULATION", 1);
        values.set("L:Lovis_FailureEffects_Disabled", 1);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 10.01);
        instrument.updateEngineWearFailure(engine, true, 40, 3600);
        assert.equal(values.get(`L:Lovis_Fail_Eng${engine}`), 0);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 10);
        instrument.updateEngineWearFailure(engine, true, 35, 1);
        assert.equal(values.get(`L:Lovis_Fail_Eng${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 2, 2);
        assert.ok(instrument.eventLog.some(text => text.includes(`ENG${engine} WEAR FAILURE`)));
        assert.equal(values.get(`L:Lovis_Fail_Eng${3-engine}`), 0);
        runRpn(templateCode("Lovis_Engine_Failure_Integration", engine), values);
        assert.equal(values.get(`A:ENG FAILED:${engine}`) || 0, 0);
        values.set("L:Lovis_FailureEffects_Disabled", 0);
        values.set("L:Lovis_FaultEffects_Engines_Enabled", 1);
        runRpn(templateCode("Lovis_Engine_Failure_Integration", engine), values);
        assert.equal(values.get(`A:ENG FAILED:${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Eng${engine}_Failure_Owned`), 1);
        values.set(`L:Lovis_Fail_Eng${engine}`, 0);
        for (const [name, value] of [["L:Lovis_FailureEffects_Freeze", 1], ["A:MOTION SIMULATION", 0]]) {
            const original = values.get(name) || 0;
            values.set(name, value);
            instrument.updateEngineWearFailure(engine, true, 40, 3600);
            assert.equal(values.get(`L:Lovis_Fail_Eng${engine}`), 0, name);
            values.set(name, original);
        }
        instrument.updateEngineWearFailure(engine, false, 40, 3600);
        instrument.updateEngineWearFailure(engine, true, 40, 0);
        assert.equal(values.get(`L:Lovis_Fail_Eng${engine}`), 0);
        values.set(`L:Lovis_Wear_Eng${engine}_Health`, 50);
        instrument.updateEngineWearFailure(engine, true, 40, 3600);
        assert.equal(values.get(`L:Lovis_Fail_Eng${engine}`), 0);
        assert.throws(() => instrument.updateEngineWearFailure(engine, true, 40, NaN),
            /invalid_engine_wear_failure_delta/);
    }
});

test("generator wear records an independent failure only while its engine runs", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("L:Lovis_FailureEffects_Disabled", 1);
        values.set(`L:Lovis_Wear_Gen${engine}_Health`, 10.01);
        instrument.updateGeneratorWearFailure(engine, true);
        assert.equal(values.get(`L:Lovis_Fail_Gen${engine}`), 0);
        values.set(`L:Lovis_Wear_Gen${engine}_Health`, 10);
        instrument.updateGeneratorWearFailure(engine, false);
        assert.equal(values.get(`L:Lovis_Fail_Gen${engine}`), 0);
        instrument.updateGeneratorWearFailure(engine, true);
        assert.equal(values.get(`L:Lovis_Fail_Gen${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Fail_Gen${3 - engine}`), 0);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 8, 8);
        const count = instrument.eventLog.length;
        instrument.updateGeneratorWearFailure(engine, true);
        assert.equal(instrument.eventLog.length, count);
    }
});

test("wear acceleration applies per system without accelerating fluids or repairs", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_WearRate_Global", 2);
    values.set("L:Lovis_WearRate_Propellers", 2);
    instrument.clampVar("L:Lovis_Wear_Eng1_Health", -1, 10, 100);
    instrument.clampVar("L:Lovis_Wear_Prop1_Health", -1, 10, 100);
    instrument.clampVar("L:Lovis_Eng1_Oil_Gal", -1, 5, 29);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 95);
    assert.equal(values.get("L:Lovis_Wear_Prop1_Health"), 98);
    assert.equal(values.get("L:Lovis_Eng1_Oil_Gal"), 28);
    instrument.clampVar("L:Lovis_Wear_Eng1_Health", 1, 10, 100);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 96);
    values.set("L:Lovis_WearRate_Propellers", 5);
    assert.throws(() => instrument.wearMultiplier("Propellers"), /invalid_wear_rate/);
});

test("engine accessory and hydraulic pump wear latch independent, repairable faults", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("L:Lovis_Wear_FuelPump1_Health", 10);
    values.set("L:Lovis_Wear_Magneto1_Health", 25);
    values.set("L:Lovis_Wear_HydPump1_Health", 10);
    instrument.updateAccessoryWear(1, 1 / 3600);
    instrument.updateHydraulicPumpWear(1, 1 / 3600);
    assert.equal(values.get("L:Lovis_Fail_EngFPump1"), 1);
    assert.equal(values.get("L:Lovis_Fail_EngFPump2"), 0);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & (32 | 256 | 512 | 2048), 32 | 256 | 2048);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 192, 64);
    assert.equal(values.get("L:Lovis_Wear_HydPump2_Health"), 100);
    values.set("L:Lovis_Wear_Magneto1_Health", 10);
    instrument.updateAccessoryWear(1, 1 / 3600);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 512, 512);
    values.set("L:Lovis_Wear_HydPump2_Health", 100);
    values.set("L:Lovis_Hyd_Fluid_Pct", 20);
    instrument.updateHydraulicPumpWear(2, 1 / 3600);
    assert.ok(values.get("L:Lovis_Wear_HydPump2_Health") < 99.995);
});

test("accessory stress wear requires sustained exposure and resets independently", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        const water = `L:Lovis_Fuel_Strainer${engine}_Water_Ml`;
        const sediment = `L:Lovis_Fuel_Strainer${engine}_Sediment_Ml`;
        const magneto = `L:Lovis_Wear_Magneto${engine}_Health`;
        const pump = `L:Lovis_Wear_FuelPump${engine}_Health`;
        values.set(water, 29.9);
        values.set(sediment, 14.9);
        instrument.updateAccessoryStress(engine, true, 240, 600);
        assert.equal(values.get(magneto), 100);
        assert.equal(values.get(pump), 100);
        values.set(water, 30);
        instrument.updateAccessoryStress(engine, true, 241, 120);
        assert.equal(values.get(magneto), 100);
        instrument.updateAccessoryStress(engine, true, 241, 180);
        assert.ok(Math.abs(values.get(magneto) - 99.64) < 1e-8);
        assert.equal(values.get(pump), 100);
        instrument.updateAccessoryStress(engine, true, 241, 10);
        assert.ok(Math.abs(values.get(magneto) - 99.62) < 1e-8);
        assert.ok(Math.abs(values.get(pump) - 99.995) < 1e-8);
        assert.equal(values.get(`L:Lovis_Wear_FuelPump${3 - engine}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Wear_Magneto${3 - engine}_Health`), 100);
        values.set(water, 0);
        instrument.updateAccessoryStress(engine, false, 241, 1);
        values.set(sediment, 15);
        instrument.updateAccessoryStress(engine, true, 241, 120);
        assert.ok(Math.abs(values.get(magneto) - 99.62) < 1e-8);
        assert.ok(Math.abs(values.get(pump) - 99.995) < 1e-8);
    }
});

test("accessory stress honors wear rate, paused simulation, and existing fault thresholds", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("L:Lovis_WearRate_Global", 1);
    values.set("L:Lovis_Fuel_Strainer1_Sediment_Ml", 15);
    values.set("L:Lovis_Wear_FuelPump1_Health", 25.0009);
    instrument.updateAccessoryStress(1, true, 241, 300);
    values.set("A:MOTION SIMULATION", 0);
    instrument.updateAccessoryStress(1, true, 241, 60);
    assert.equal(values.get("L:Lovis_Wear_FuelPump1_Health"), 25.0009);
    values.set("A:MOTION SIMULATION", 1);
    instrument.updateAccessoryStress(1, true, 241, 1);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_FuelPump1_Health") - 24.9999) < 1e-8);
    instrument.updateAccessoryWear(1, 1 / 3600);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 2048, 2048);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Magneto1_Health") - (100 - 181 * 0.004 - 0.12 / 3600)) < 1e-8);
});

test("normal wear evaluation applies accessory stress to the running engine", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:ENG CYLINDER HEAD TEMPERATURE:1", 241);
    values.set("L:Lovis_Fuel_Strainer1_Water_Ml", 30);
    instrument.evaluateWearAndBathtub(301);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Magneto1_Health") -
        (100 - 181 * 0.002 - 0.06 * 301 / 3600)) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_FuelPump1_Health") -
        (100 - 0.0005 - 0.075 * 301 / 3600)) < 1e-8);
    assert.equal(values.get("L:Lovis_Wear_FuelPump2_Health"), 100);
});

test("worn fuel pump records a repairable leak before its failure", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("L:Lovis_FailureEffects_Disabled", 1);
    values.set("L:Lovis_Wear_FuelPump1_Health", 25);
    instrument.updateAccessoryWear(1, 1 / 3600);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 2048, 2048);
    assert.equal(values.get("L:Lovis_Fail_EngFPump1"), 0);
    instrument.publishFaultFlags();
    assert.equal(values.get("L:Lovis_Eng1_Fuel_Leak"), 1);
    const code = templateCode("Lovis_Engine_Cold_Fault_Effects", 1);
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    values.set("A:SIMULATION TIME", 100);
    values.set("E:SIMULATION TIME", 100);
    values.set("L:Lovis_Eng1_Effects_Clock", 99);
    values.set("L:LeftFuelSelector", 2);
    values.set("A:FUEL TANK LEFT MAIN QUANTITY", 100);
    runRpn(code, values);
    assert.equal(values.get("A:FUEL TANK LEFT MAIN QUANTITY"), 100);
    values.set("L:Lovis_FailureEffects_Disabled", 0);
    values.set("L:Lovis_FaultEffects_Engines_Enabled", 1);
    values.set("E:SIMULATION TIME", 101);
    runRpn(code, values);
    assert.ok(values.get("A:FUEL TANK LEFT MAIN QUANTITY") < 100);
});

test("rich ground idle fouls plugs only after exposure and uses engine wear acceleration", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("L:Lovis_WearRate_Global", 1);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.9, 100, 120);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"), 0);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.9, 100, 10);
    assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - 0.1) < 1e-10);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.7, 100, 5);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.9, 100, 120);
    assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - 0.1) < 1e-10);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.75, 100, 1);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.845, 100, 121);
    assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - 0.11) < 1e-10);
    instrument.updateRichIdleFouling(1, true, true, 1000, 0.75, 100, 130);
    assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - 0.11) < 1e-10);
    assert.equal(values.get("L:Lovis_Plug_Foul_2"), 0);
    const normal = fixture();
    normal.values.set("A:MOTION SIMULATION", 1);
    normal.instrument.updateRichIdleFouling(1, true, true, 800, 0.9, 100, 720);
    assert.ok(Math.abs(normal.values.get("L:Lovis_Plug_Foul_1") - 4) < 1e-10);
});

test("rich-idle fouling tapers with CHT and RPM and stops once warm", () => {
    for (const [rpm, cht, expected] of [[800, 100, 4], [800, 125, 2],
        [1200, 100, 2], [800, 150, 0], [1600, 100, 0]]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        instrument.updateRichIdleFouling(2, true, true, rpm, 0.9, cht, 720);
        assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_2") - expected) < 1e-10);
        assert.equal(values.get("L:Lovis_Plug_Foul_1"), 0);
    }
});

test("underinflated tires accumulate more taxi wear without accelerating pressure loss", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:SIM ON GROUND", 1);
    values.set("A:GROUND VELOCITY", 30);
    values.set("L:Lovis_Tire_Right_Psi", 28.75);
    instrument.updateExtendedMaintenance(3600);
    assert.ok(Math.abs(values.get("L:Lovis_Tire_Left_Health") - 94) < 1e-9);
    assert.ok(Math.abs(values.get("L:Lovis_Tire_Right_Health") - 88) < 1e-9);
    assert.ok(Math.abs(values.get("L:Lovis_Tire_Left_Psi") - 57.48) < 1e-9);
    assert.ok(Math.abs(values.get("L:Lovis_Tire_Right_Psi") - 28.73) < 1e-9);
});

test("contaminated strainers restrict modeled power until drained", () => {
    const { values, instrument } = fixture();
    const weather = { onGround: 1, comb: [1, 0], mp: [29, 0], oilT: [65, 20], cht: [180, 20],
        carbT: [10, 10], visibleMoist: false, precip: 0, humidity: 60 };
    values.set("L:Lovis_Fuel_Strainer1_Water_Ml", 50);
    instrument.updateColdWeather(1, weather);
    assert.equal(values.get("L:Lovis_Eng1_Contamination_Factor"), 0.5);
    assert.equal(values.get("L:Lovis_Eng2_Contamination_Factor"), 1);
    assert.equal(values.get("L:Lovis_Eng1_Power_Factor"), 0.5);
    assert.ok(instrument.eventLog.some(entry => entry.includes("STRAINER CONTAMINATION")));
    values.set("L:Lovis_Fuel_Strainer1_Water_Ml", 0);
    instrument.updateColdWeather(1, weather);
    assert.equal(values.get("L:Lovis_Eng1_Contamination_Factor"), 1);
    assert.equal(values.get("L:Lovis_Eng1_Power_Factor"), 1);
});

test("existing records refuse condition presets without changing condition or history", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Cmd_Wear_Preset", 102);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Preset_Status"), -1);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    for (const [name, value] of [["A:SIM ON GROUND", 1], ["A:BRAKE PARKING INDICATOR", 1],
        ["A:MOTION SIMULATION", 1], ["A:GENERAL ENG RPM:1", 0], ["A:GENERAL ENG RPM:2", 0],
        ["L:Lovis_Fail_Eng1", 1], ["L:Lovis_Fault_Eng1", 2], ["L:Lovis_Eng1_Oil_Gal", 12],
        ["L:Lovis_Item_1_History_Known", 1], ["L:Lovis_Item_1_Hours", 25],
        ["L:Lovis_Item_1_Cycles", 5], ["L:Lovis_Cmd_Wear_Preset", 102]])
        values.set(name, value);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Preset_Status"), -2);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    assert.equal(values.get("L:Lovis_Airframe_Operating_Hours") || 0, 0);
    assert.equal(values.get("L:Lovis_Item_1_History_Known"), 1);
    assert.equal(values.get("L:Lovis_Item_1_Hours"), 25);
    assert.equal(values.get("L:Lovis_Item_1_Cycles"), 5);
    assert.equal(values.get("L:Lovis_Fail_Eng1"), 1);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 2);
    assert.equal(values.get("L:Lovis_Eng1_Oil_Gal"), 12);
});

test("wear off freezes condition and fouling but retains supplies, hours and existing faults", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:SIM ON GROUND", 1);
    values.set("A:GROUND VELOCITY", 30);
    values.set("L:Lovis_Wear_Enabled", 0);
    values.set("L:Lovis_Wear_Eng1_Health", 45);
    values.set("L:Lovis_Fault_Eng1", 66);
    values.set("L:Lovis_Plug_Foul_1", 40);
    values.set("L:Lovis_Wear_Eng2_Health", 0);
    instrument.clampVar("L:Lovis_Wear_Eng2_Health", -10, 10, 100);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"), 0, "wear off must not repair condition below the wear floor");
    instrument.clampVar("L:Lovis_Wear_Eng1_Health", -10, 10, 100);
    instrument.updateExtendedMaintenance(3600);
    instrument.updateRichIdleFouling(1, true, true, 800, 0.9, 100, 720);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 45);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"), 100);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"), 40);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 66);
    assert.ok(values.get("L:Lovis_Tire_Left_Psi") < 57.5, "normal supply use is not frozen");
    assert.equal(instrument.wearMultiplier("Engines"), 0);
    values.set("L:Lovis_Wear_Enabled", 1);
    instrument.clampVar("L:Lovis_Wear_Eng1_Health", -1, 10, 100);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 44);
});

test("global wear commands and optional reset enforce parked safety and preserve supplies and history", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_Cmd_Wear_Enabled", 1);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Enabled_Status"), -1);
    assert.equal(values.get("L:Lovis_Wear_Enabled"), 1);
    for (const [name, value] of [["A:SIM ON GROUND", 1], ["A:BRAKE PARKING INDICATOR", 1],
        ["A:MOTION SIMULATION", 1], ["A:GENERAL ENG RPM:1", 0], ["A:GENERAL ENG RPM:2", 0],
        ["L:Lovis_Wear_Eng1_Health", 45], ["L:Lovis_Tire_Left_Health", 0],
        ["L:Lovis_Fault_Eng1", 2], ["L:Lovis_Fail_Eng1", 1], ["L:Lovis_Eng1_Oil_Gal", 12],
        ["L:Lovis_Item_1_Hours", 25], ["L:Lovis_Item_1_Cycles", 5],
        ["L:Lovis_Airframe_Operating_Hours", 6000], ["L:Lovis_Battery_Charge_Pct", 42],
        ["L:Lovis_Tire_Left_Psi", 0], ["L:Lovis_Cmd_Wear_Reset", 1]]) values.set(name, value);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Reset_Status"), -2);
    values.set("L:Lovis_Cmd_Wear_Enabled", 1);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Enabled"), 0);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 45);
    const history = instrument.eventLog.slice();
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("L:Lovis_Cmd_Wear_Reset", 1);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Reset_Status"), -2);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    values.set("L:Lovis_Cmd_Wear_Reset", 1);
    instrument.checkWearActions();
    assert.equal(values.get("L:Lovis_Wear_Reset_Status"), 1);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
    assert.equal(values.get("L:Lovis_Tire_Left_Health"), 100);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 0);
    assert.equal(values.get("L:Lovis_Fail_Eng1"), 0);
    for (const [name, value] of [["Eng1_Oil_Gal", 12], ["Item_1_Hours", 25], ["Item_1_Cycles", 5],
        ["Airframe_Operating_Hours", 6000], ["Battery_Charge_Pct", 42], ["Tire_Left_Psi", 0]])
        assert.equal(values.get("L:Lovis_" + name), value, name);
    assert.ok(history.every(entry => instrument.eventLog.includes(entry)));
    assert.equal(values.get("L:Lovis_Wear_Enabled"), 0);
});

test("overheated, severely worn brakes record failure only on an applied side", () => {
    const { values, instrument } = fixture();
    values.set("L:Lovis_FailureEffects_Disabled", 1);
    values.set("L:Lovis_Wear_Brakes_Health", 10);
    instrument.updateFaultModels(0, 1, 0, [0, 0]);
    instrument.brakeThermal.temp = [500, 500];
    instrument.updateFaultModels(1, 1, 0, [50, 0]);
    assert.equal(values.get("L:Lovis_Fail_BrakeL"), 1);
    assert.equal(values.get("L:Lovis_Fail_BrakeR"), 0);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 16, 16);
    assert.ok(instrument.eventLog.some(entry => entry.includes("BRAKE L WEAR FAILURE")));
    values.set("L:Lovis_Wear_Brakes_Health", 100);
    instrument.updateFaultModels(1, 1, 0, [0, 50]);
    assert.equal(values.get("L:Lovis_Fail_BrakeR"), 0);
});

test("frozen battery heavy-load damage is causal, accelerated and gates the fire cue", () => {
    for (const effects of [0, 1]) {
        const { values, instrument } = fixture();
        values.set("L:Lovis_Fault_Sys", 32);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 101);
        values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 24);
        values.set("L:Lovis_WearRate_Electrical", 2);
        values.set("L:Lovis_FailureEffects_Disabled", effects ? 0 : 1);
        values.set("L:Lovis_FaultEffects_Electrical_Enabled", 1);
        instrument.updateFaultModels(14, 1, 0, [0, 0]);
        assert.equal(values.get("L:Lovis_Fault_Sys") & 256, 0);
        instrument.updateFaultModels(1, 1, 0, [0, 0]);
        assert.equal(values.get("L:Lovis_Fault_Sys") & 256, 256);
        assert.equal(values.get("L:Lovis_Elec_Fire"), effects);
        if (effects) {
            values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
            instrument.updateFaultModels(10, 1, 0, [0, 0]);
            assert.equal(values.get("L:Lovis_Elec_Fire"), 0);
        }
    }
    const { values, instrument } = fixture();
    values.set("L:Lovis_Fault_Sys", 32);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 100);
    instrument.updateFaultModels(60, 1, 0, [0, 0]);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 256, 0);
});

test("ice power factor and magneto faults reduce throttle only behind the Engines gate", () => {
    const code = templateCode("Lovis_Engine_Throttle", 1);
    const run = extra => runRpn(code, new Map([["L:DUCKWORKS_THROTTLE1_SET", 1], ["L:C47_supercharger_eng1", 1],
        ["A:RECIP ENG LEFT MAGNETO:1", 1], ["A:RECIP ENG RIGHT MAGNETO:1", 1], ...extra]))[0].value;
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + " vs " + expected);
    assert.equal(run([]), 16384);
    near(run([["L:Lovis_Eng1_Power_Factor", 0.76]]), 16384 * 0.76);
    near(run([["L:Lovis_Eng1_Mag_Fault", 1]]), 16384 * 0.9);
    near(run([["L:Lovis_Eng1_Mag_Fault", 2]]), 16384 * 0.9);
    near(run([["L:Lovis_Eng1_Mag_Fault", 3]]), 16384 * 0.05);
    assert.equal(run([["L:Lovis_Eng1_Mag_Fault", 2], ["A:RECIP ENG RIGHT MAGNETO:1", 0]]), 16384);
    near(run([["L:Lovis_Eng1_Mag_Fault", 1], ["A:RECIP ENG RIGHT MAGNETO:1", 0]]), 16384 * 0.05);
    near(run([["L:Lovis_Eng1_Mag_Fault", 2], ["L:Lovis_Eng1_Power_Factor", 0.5]]), 16384 * 0.45);
    assert.equal(run([["L:Lovis_Eng1_Mag_Fault", 3], ["L:Lovis_Eng1_Power_Factor", 0.5],
        ["L:Lovis_FaultEffects_Engines_Enabled", 0]]), 16384);
});

test("congealing, governor runaway and fuel leak act only on a running engine behind the Engines gate", () => {
    const code = templateCode("Lovis_Engine_Cold_Fault_Effects", 1, {SELECTOR: "LeftFuelSelector"});
    const state = () => new Map([["E:SIMULATION TIME", 100], ["L:Lovis_Eng1_Effects_Clock", 99],
        ["A:MOTION SIMULATION", 1], ["A:GENERAL ENG COMBUSTION:1", 1], ["A:GENERAL ENG OIL TEMPERATURE:1", 60],
        ["L:Lovis_Eng1_Oil_Congeal", 100], ["L:Lovis_Eng1_Governor_Runaway", 1], ["L:Lovis_Eng1_Fuel_Leak", 1],
        ["L:LeftFuelSelector", 2], ["A:FUEL TANK LEFT MAIN QUANTITY", 100], ["A:FUEL TANK CENTER QUANTITY", 100]]);
    let values = state();
    const events = runRpn(code, values);
    assert.deepEqual(events.map(event => event.name), ["A:GENERAL ENG OIL TEMPERATURE:1", "K:PROP_PITCH1_SET",
        "A:FUEL TANK LEFT MAIN QUANTITY"]);
    assert.ok(Math.abs(values.get("A:GENERAL ENG OIL TEMPERATURE:1") - 60.2) < 1e-9);
    assert.equal(events[1].value, 16383);
    assert.ok(Math.abs(values.get("A:FUEL TANK LEFT MAIN QUANTITY") - (100 - 12 / 3600)) < 1e-9);
    assert.equal(values.get("A:FUEL TANK CENTER QUANTITY"), 100);
    values = state(); values.set("L:DC3_propfeather1", 1);
    assert.equal(runRpn(code, values).some(event => event.name === "K:PROP_PITCH1_SET"), false);
    for (const [name, value] of [["L:Lovis_FaultEffects_Engines_Enabled", 0], ["L:Lovis_FailureEffects_Disabled", 1],
        ["A:GENERAL ENG COMBUSTION:1", 0]]) {
        values = state(); values.set(name, value);
        assert.deepEqual(runRpn(code, values), [], name);
    }
    values = state(); values.set("A:MOTION SIMULATION", 0);
    runRpn(code, values);
    assert.equal(values.get("A:GENERAL ENG OIL TEMPERATURE:1"), 60);
    assert.equal(values.get("A:FUEL TANK LEFT MAIN QUANTITY"), 100);
});

test("cooler plugs lose cooling only after thermostat opening, with airflow and oil thermal mass",()=>{
    const code=templateCode("Lovis_Engine_Cold_Fault_Effects",1,{SELECTOR:"LeftFuelSelector"});
    const step=(temperature,airspeed,oil=29,ambient=20)=>{
        const values=new Map([["A:MOTION SIMULATION",1],["A:GENERAL ENG COMBUSTION:1",1],
            ["A:GENERAL ENG OIL TEMPERATURE:1",temperature],["A:GENERAL ENG OIL PRESSURE:1",80],
            ["A:RECIP ENG MANIFOLD PRESSURE:1",20],["A:GENERAL ENG RPM:1",1700],
            ["A:AIRSPEED TRUE",airspeed],["A:AMBIENT TEMPERATURE",ambient],
            ["L:Lovis_Eng1_Oil_Gal",oil],["L:Lovis_Oil_Cooler_Plug_1_Installed",1],
            ["E:SIMULATION TIME",1],["L:Lovis_Eng1_Effects_Clock",0]]);
        const writes=[],set=values.set.bind(values);
        values.set=(name,value)=>{
            if(name==="A:GENERAL ENG OIL TEMPERATURE:1")writes.push(value);
            return set(name,value);
        };
        runRpn(code,values);
        if(temperature<=70||ambient>=temperature)
            assert.equal(writes.length,0,
                "bypassed or ineffective core must not write native temperature");
        return values.get("A:GENERAL ENG OIL TEMPERATURE:1")-temperature;
    };
    for(const temperature of [40,65,70])
        assert.equal(step(temperature,60),0,"thermostatic bypass must suppress lost core cooling");
    const staticLoss=step(75,0),ramLoss=step(75,60);
    assert.ok(staticLoss>0 && staticLoss<0.06,"propwash must provide gradual static cooling loss");
    assert.ok(ramLoss>staticLoss,"air-relative flow must increase blocked cooling");
    assert.ok(step(72.5,60)>0 && step(72.5,60)<ramLoss,"thermostat must open progressively");
    assert.equal(step(75,60,29,80),0,"a cooler cannot reject heat into hotter ambient air");
    assert.ok(step(75,0,20)>staticLoss,"smaller oil mass must warm faster below the rate cap");
    assert.ok(step(75,500,0)<=0.08,"extreme airflow and low quantity must remain bounded");
});

test("cooler-plug thermal response is gradual, gated and retains hot-oil pressure behavior",()=>{
    const code=templateCode("Lovis_Engine_Cold_Fault_Effects",1,{SELECTOR:"LeftFuelSelector"});
    // Native temperature/pressure relaxation is a surrogate, not the MSFS solver.
    const simulate=(airspeed,seconds,extra=[])=>{
        const values=new Map([["A:MOTION SIMULATION",1],["A:GENERAL ENG COMBUSTION:1",1],
            ["A:GENERAL ENG OIL TEMPERATURE:1",75],["A:GENERAL ENG OIL PRESSURE:1",80],
            ["A:RECIP ENG MANIFOLD PRESSURE:1",20],["A:GENERAL ENG RPM:1",1700],
            ["A:AIRSPEED TRUE",airspeed],["A:AMBIENT TEMPERATURE",20],
            ["L:Lovis_Eng1_Oil_Gal",29],["L:Lovis_Oil_Cooler_Plug_1_Installed",1],...extra]);
        const nativeTemperature=values.get("A:GENERAL ENG OIL TEMPERATURE:1");
        for(let time=1;time<=seconds;time++) {
            values.set("E:SIMULATION TIME",time);
            values.set("L:Lovis_Eng1_Effects_Clock",time-1);
            values.set("A:GENERAL ENG OIL TEMPERATURE:1",values.get("A:GENERAL ENG OIL TEMPERATURE:1")+
                (nativeTemperature-values.get("A:GENERAL ENG OIL TEMPERATURE:1"))*0.005);
            values.set("A:GENERAL ENG OIL PRESSURE:1",values.get("A:GENERAL ENG OIL PRESSURE:1")+
                (80-values.get("A:GENERAL ENG OIL PRESSURE:1"))*0.8);
            runRpn(code,values);
        }
        return {temperature:values.get("A:GENERAL ENG OIL TEMPERATURE:1"),
            pressure:values.get("A:GENERAL ENG OIL PRESSURE:1"),values};
    };
    const brief=simulate(0,120);
    assert.ok(brief.temperature>78 && brief.temperature<81,"brief run-up should add only a few degrees");
    const extended=simulate(0,900),wind=simulate(60,900);
    assert.ok(extended.temperature>85 && extended.temperature<90,"static divergence must develop gradually");
    const warm=simulate(0,900,[["A:GENERAL ENG OIL TEMPERATURE:1",85]]);
    assert.ok(warm.temperature>95 && warm.temperature<103,"warm native baseline must permit significant prolonged heating");
    assert.ok(wind.temperature>extended.temperature,"headwind proxy must increase lost cooling over time");
    for(const extra of [
        [["L:Lovis_Oil_Cooler_Plug_1_Installed",0],["L:Lovis_Oil_Cooler_Plug_2_Installed",1]],
        [["A:GENERAL ENG COMBUSTION:1",0]],[["A:MOTION SIMULATION",0]]
    ]) {
        const off=simulate(60,60,extra);
        assert.equal(off.temperature,75);
        assert.equal(off.pressure,80);
    }
    for(const extra of [
        [["L:Lovis_FailureEffects_Disabled",1]],
        [["L:Lovis_FaultEffects_Engines_Enabled",0]],
        [["L:Lovis_FailureEffects_Disabled",1],["L:Lovis_FaultEffects_Engines_Enabled",0]]
    ]) {
        const normal=simulate(60,120,extra);
        assert.equal(normal.temperature,simulate(60,120).temperature,
            "normal blocked cooling must remain active with fault effects off");
    }
    const hot=simulate(120,300,[["A:GENERAL ENG OIL TEMPERATURE:1",95]]);
    assert.ok(hot.temperature>95 && hot.temperature<120);
    assert.ok(hot.pressure>=0 && hot.pressure<80);
    const values=hot.values;
    values.set("L:Lovis_Oil_Cooler_Plug_1_Installed",0);
    values.set("E:SIMULATION TIME",301);
    values.set("L:Lovis_Eng1_Effects_Clock",300);
    runRpn(code,values);
    assert.equal(values.get("A:GENERAL ENG OIL TEMPERATURE:1"),hot.temperature,"removal must not instantly cool hot oil");
    assert.ok(values.get("A:GENERAL ENG OIL PRESSURE:1")<hot.pressure,"hot-oil pressure effect persists until cooling");
});

test("plug-related hot oil produces significant pressure sag above 85 C with faults off",()=>{
    const code=templateCode("Lovis_Engine_Cold_Fault_Effects",1,{SELECTOR:"LeftFuelSelector"});
    for(const [temperature,expected] of [[85,87.6],[90,75.1],[95,62.6],[100,52.6],[120,52.6]]) {
        const values=new Map([["A:MOTION SIMULATION",1],["A:GENERAL ENG COMBUSTION:1",1],
            ["A:GENERAL ENG OIL TEMPERATURE:1",temperature],["A:GENERAL ENG OIL PRESSURE:1",87.6],
            ["L:Lovis_Eng1_Cooler_Plug_Hot",1],["L:Lovis_Oil_Cooler_Plug_1_Installed",0],
            ["L:Lovis_FailureEffects_Disabled",1],["L:Lovis_FaultEffects_Engines_Enabled",0]]);
        for(let tick=1;tick<=200;tick++) {
            values.set("E:SIMULATION TIME",tick/10);
            values.set("L:Lovis_Eng1_Effects_Clock",(tick-1)/10);
            const pressure=values.get("A:GENERAL ENG OIL PRESSURE:1");
            values.set("A:GENERAL ENG OIL PRESSURE:1",pressure+(87.6-pressure)*0.8/10);
            assert.equal(runRpn(code,values).some(event=>event.name.startsWith("K:")),false,
                "thermal pressure response must not inject native faults");
        }
        assert.ok(Math.abs(values.get("A:GENERAL ENG OIL PRESSURE:1")-expected)<0.1,
            "pressure at "+temperature+" C");
    }
});

test("cold-soaked oil slows the Duckworks starter energizer for the selected engine only", () => {
    const code = templateCode("Lovis_Cold_Soak_Energizer", 1);
    const values = new Map([["L:SWITCH_Starter", 0], ["L:mesh_Starter", 0], ["L:prop0anim", 50], ["L:prop1anim", 50],
        ["A:GENERAL ENG OIL TEMPERATURE:1", -35], ["A:GENERAL ENG OIL TEMPERATURE:2", -35]]);
    assert.deepEqual(runRpn(code, values), []);
    assert.equal(values.get("L:prop0anim"), 49.5);
    assert.equal(values.get("L:prop1anim"), 50);
    values.set("A:GENERAL ENG OIL TEMPERATURE:1", -5);
    runRpn(code, values);
    assert.equal(values.get("L:prop0anim"), 49.5);
    values.set("A:GENERAL ENG OIL TEMPERATURE:1", -60);
    values.set("L:prop0anim", 0.3);
    runRpn(code, values);
    assert.equal(values.get("L:prop0anim"), 0);
});

test("diluted oil progressively reduces cold starter drag on only the selected engine", () => {
    const code = templateCode("Lovis_Cold_Soak_Energizer", 1);
    for (const [amount, expected] of [[0, 49.5], [1, 49.78], [2, 50]]) {
        const values = new Map([
            ["L:SWITCH_Starter", 0], ["L:mesh_Starter", 0],
            ["L:prop0anim", 50], ["L:prop1anim", 50],
            ["A:GENERAL ENG OIL TEMPERATURE:1", -35],
            ["A:GENERAL ENG OIL TEMPERATURE:2", -35],
            ["L:Lovis_OilDilution_1", amount]
        ]);
        runRpn(code, values);
        assert.ok(Math.abs(values.get("L:prop0anim") - expected) < 1e-9);
        assert.equal(values.get("L:prop1anim"), 50);
    }
});

test("brake fade toggles one native failure, yields to a real brake failure and releases when gated off", () => {
    const code = templateCode("Lovis_Brake_Fade", 1);
    const left = [{name: "K:TOGGLE_LEFT_BRAKE_FAILURE", value: 1}];
    const values = new Map([["L:Lovis_BrakeL_Fade", 1]]);
    assert.deepEqual(runRpn(code, values), left);
    assert.equal(values.get("L:Lovis_BrakeFadeL_Applied"), 1);
    assert.deepEqual(runRpn(code, values), []);
    values.set("L:Lovis_Fail_BrakeL_Applied", 1);
    assert.deepEqual(runRpn(code, values), left, "real failure toggle cancelled the fade toggle natively");
    assert.equal(values.get("L:Lovis_BrakeFadeL_Applied"), 0);
    assert.deepEqual(runRpn(code, values), []);
    values.set("L:Lovis_Fail_BrakeL_Applied", 0);
    assert.deepEqual(runRpn(code, values), left);
    values.set("L:Lovis_FaultEffects_Brakes_Enabled", 0);
    assert.deepEqual(runRpn(code, values), left);
    assert.equal(values.get("L:Lovis_BrakeFadeL_Applied"), 0);
    assert.deepEqual(runRpn(code, values), []);
    values.set("L:Lovis_FaultEffects_Brakes_Enabled", 1);
    values.set("L:Lovis_FailureEffects_Freeze", 1);
    assert.deepEqual(runRpn(code, values), []);
});

test("cold weather builds congealing, induction and fuel ice, and recovers with heat", () => {
    const {instrument, values} = fixture();
    const s = {onGround: 1, comb: [0, 0], mp: [0, 0], oilT: [-30, -30], cht: [-30, -30], carbT: [-30, -30],
        visibleMoist: false, precip: 0, humidity: 50};
    values.set("A:AMBIENT TEMPERATURE", -30);
    instrument.updateColdWeather(0, s);
    assert.equal(values.get("L:Lovis_Eng1_Oil_Congeal"), 70);
    s.comb = [1, 0]; s.mp = [20, 0]; s.oilT = [30, -30];
    for (let i = 0; i < 5; i++) instrument.updateColdWeather(60, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Congeal") - 90) < 1e-9);
    assert.ok(Math.abs(values.get("L:Lovis_Eng2_Oil_Congeal") - 75) < 1e-9);
    s.mp = [30, 0];
    for (let i = 0; i < 5; i++) instrument.updateColdWeather(60, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Congeal") - 80) < 1e-9);
    s.mp = [20, 0]; s.oilT = [68, -30];
    instrument.updateColdWeather(60, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Congeal") - 79.5) < 1e-9, "warm idle oil slowly thaws the cooler");
    s.oilT = [50, -30];
    instrument.updateColdWeather(60, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Congeal") - 79.5) < 1e-9, "oil between 40 and 60 C holds it");
    s.oilT = [30, -30];
    values.set("A:AMBIENT TEMPERATURE", -5);
    Object.assign(s, {comb: [1, 1], carbT: [0, 20], visibleMoist: true});
    instrument.updateColdWeather(200, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Intake_Ice") - 40) < 1e-9);
    assert.equal(values.get("L:Lovis_Eng2_Intake_Ice"), 0);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Power_Factor") - 0.94) < 1e-9);
    assert.equal(values.get("L:Lovis_Eng2_Power_Factor"), 1);
    s.carbT = [20, 20];
    instrument.updateColdWeather(20, s);
    assert.equal(values.get("L:Lovis_Eng1_Intake_Ice"), 0);

    values.set("L:Lovis_Fuel_Strainer1_Water_Ml", 25);
    instrument.updateColdWeather(0, s);
    assert.equal(values.get("L:Lovis_Eng1_Fuel_Ice"), 0);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Power_Factor") - 0.8125) < 1e-9);
    instrument.updateColdWeather(1800, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Fuel_Ice") - 30) < 1e-9);
    assert.equal(values.get("L:Lovis_Eng2_Fuel_Ice"), 0, "dry strainer cannot ice");
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Power_Factor") - 0.94 * 0.8125) < 1e-9);
    values.set("L:Lovis_Fuel_Strainer1_Water_Ml", 0);
    instrument.updateColdWeather(1, s);
    assert.equal(values.get("L:Lovis_Eng1_Fuel_Ice"), 0, "draining the strainer removes the ice source");
    assert.equal(values.get("L:Lovis_Eng1_Power_Factor"), 1);
});

test("cold-soak seed follows ambient that is still settling after a parked load", () => {
    const {instrument, values} = fixture();
    const s = {onGround: 1, comb: [0, 0], mp: [0, 0], oilT: [-8, -8], cht: [-8, -8], carbT: [-8, -8],
        visibleMoist: false, precip: 0, humidity: 90};
    values.set("A:AMBIENT TEMPERATURE", -8);
    instrument.updateColdWeather(0, s);
    assert.equal(values.get("L:Lovis_Eng1_Oil_Congeal"), 0);
    values.set("A:AMBIENT TEMPERATURE", -30);
    instrument.updateColdWeather(60, s);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Congeal") - 71) < 1e-9);
    assert.ok(values.get("L:Lovis_Airframe_Frost") >= 30);
    instrument.updateColdWeather(200, {...s, comb: [1, 0], mp: [20, 0]});
    values.set("A:AMBIENT TEMPERATURE", -48);
    instrument.updateColdWeather(1, s);
    assert.ok(values.get("L:Lovis_Eng2_Oil_Congeal") < 80, "the seed closes once an engine has run");

    const slow = fixture();
    slow.values.set("A:AMBIENT TEMPERATURE", -8);
    slow.instrument.updateColdWeather(0, s);
    slow.instrument.updateColdWeather(250, s);
    slow.values.set("A:AMBIENT TEMPERATURE", -15);
    slow.instrument.updateColdWeather(1, s);
    assert.ok(slow.values.get("L:Lovis_Eng1_Oil_Congeal") > 11, "weather that settles over several minutes still seeds");
    slow.instrument.updateColdWeather(400, s);
    slow.values.set("A:AMBIENT TEMPERATURE", -30);
    slow.instrument.updateColdWeather(1, s);
    assert.ok(slow.values.get("L:Lovis_Eng1_Oil_Congeal") < 30, "the seed window closes after 10 minutes");

    const engines = fixture();
    const warm = {...s, oilT: [10, -20], cht: [12, 10]};
    engines.values.set("A:AMBIENT TEMPERATURE", 10);
    engines.instrument.updateColdWeather(0, warm);
    engines.values.set("A:AMBIENT TEMPERATURE", -17);
    engines.instrument.updateColdWeather(1, warm);
    assert.equal(engines.values.get("A:GENERAL ENG OIL TEMPERATURE:1"), -17, "settling pulls native oil to ambient");
    assert.equal(engines.values.get("A:RECIP ENG CYLINDER HEAD TEMPERATURE:2"), -17);
    assert.equal(engines.values.get("A:GENERAL ENG OIL TEMPERATURE:2"), undefined, "colder temperatures are never raised");
    assert.equal(engines.values.get("L:Lovis_ColdSoak_Status"), 1, "ambient still changing");
    engines.instrument.updateColdWeather(61, {...warm, oilT: [-17, -20], cht: [-17, -17]});
    assert.equal(engines.values.get("L:Lovis_ColdSoak_Status"), 2, "ambient steady for a minute");
    engines.values.delete("A:GENERAL ENG OIL TEMPERATURE:1");
    engines.instrument.preheat = {};
    engines.instrument.updateColdWeather(1, warm);
    assert.equal(engines.values.get("A:GENERAL ENG OIL TEMPERATURE:1"), undefined, "an active preheater is never overridden");
    engines.instrument.preheat = null;
    engines.instrument.updateColdWeather(1, {...warm, comb: [1, 0]});
    assert.equal(engines.values.get("L:Lovis_ColdSoak_Status"), 0, "starting an engine ends the window");
});

test("long low-CHT descents foul plugs once per episode and frozen batteries are recorded", () => {
    const {instrument, values} = fixture();
    const s = {onGround: 0, comb: [1, 1], mp: [15, 25], oilT: [60, 60], cht: [100, 100], carbT: [20, 20],
        visibleMoist: false, precip: 0, humidity: 50};
    values.set("A:AMBIENT TEMPERATURE", 10);
    values.set("L:Lovis_Plug_Foul_1", 0);
    instrument.updateColdWeather(299, s);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"), 0);
    instrument.updateColdWeather(2, s);
    assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - 0.005) < 1e-9);
    assert.equal(values.get("L:Lovis_Plug_Foul_2") || 0, 0, "power keeps engine 2 out of the low-CHT regime");
    values.set("L:Lovis_Plug_Foul_1", 24.9);
    instrument.updateColdWeather(21, s);
    assert.equal(values.get("L:Lovis_Fault_Eng1") & 64, 64);
    assert.equal(instrument.eventLog.filter(line => line.includes("ENG1 LOW CHT DESCENT")).length, 1);

    const cold = fixture();
    cold.values.set("A:AMBIENT TEMPERATURE", -30);
    cold.values.set("L:Lovis_Battery_Charge_Pct", 100);
    const parked = {...s, onGround: 1, comb: [0, 0], cht: [-30, -30]};
    for (let i = 0; i < 4; i++) cold.instrument.updateColdWeather(600, parked);
    assert.equal(cold.values.get("L:Lovis_Fault_Sys") & 32, 0, "a charged battery survives -30 C");
    cold.values.set("L:Lovis_Battery_Charge_Pct", 0);
    for (let i = 0; i < 3; i++) cold.instrument.updateColdWeather(600, parked);
    assert.equal(cold.values.get("L:Lovis_Fault_Sys") & 32, 32);
    assert.equal(cold.values.get("L:Lovis_Battery_Electrolyte_Pct"), 70);
    assert.ok(cold.instrument.eventLog.some(line => line.includes("SHIP BATTERY FROZEN")));
});

test("low-CHT fouling stops and its grace period resets when descent exposure ends", () => {
    for (const change of [
        {onGround: 1}, {comb: [0, 1]}, {mp: [20, 25]}, {cht: [120, 100]}
    ]) {
        const {instrument, values} = fixture();
        const s = {onGround: 0, comb: [1, 1], mp: [15, 25], oilT: [60, 60], cht: [100, 100],
            carbT: [20, 20], visibleMoist: false, precip: 0, humidity: 50};
        instrument.updateColdWeather(310, s);
        const before = values.get("L:Lovis_Plug_Foul_1");
        instrument.updateColdWeather(60, {...s, ...change});
        assert.equal(values.get("L:Lovis_Plug_Foul_1"), before);
        instrument.updateColdWeather(300, s);
        assert.equal(values.get("L:Lovis_Plug_Foul_1"), before);
        instrument.updateColdWeather(1, s);
        assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - before - 0.005) < 1e-9);
    }
});

test("low-CHT fouling uses the reduced rate and engine wear acceleration", () => {
    for (const [setting, expected] of [[0, 0.3], [1, 0.6]]) {
        const {instrument, values} = fixture();
        const s = {onGround: 0, comb: [1, 0], mp: [15, 25], oilT: [60, 60], cht: [100, 100],
            carbT: [20, 20], visibleMoist: false, precip: 0, humidity: 50};
        values.set("L:Lovis_WearRate_Global", setting);
        instrument.updateColdWeather(360, s);
        assert.ok(Math.abs(values.get("L:Lovis_Plug_Foul_1") - expected) < 1e-9);
    }
});

test("airframe frost accumulates while parked, is logged on takeoff and is removed by line service", () => {
    const {instrument, values} = fixture();
    const s = {onGround: 1, comb: [0, 0], mp: [0, 0], oilT: [-2, -2], cht: [-2, -2], carbT: [-2, -2],
        visibleMoist: false, precip: 0, humidity: 90};
    values.set("A:AMBIENT TEMPERATURE", -2);
    instrument.updateColdWeather(0, s);
    assert.equal(values.get("L:Lovis_Airframe_Frost"), 30);
    instrument.updateColdWeather(3600, s);
    assert.ok(Math.abs(values.get("L:Lovis_Airframe_Frost") - 50) < 1e-9);
    const items = instrument._automaticOwner.meta.serviceItems;
    const frost = items.findIndex(item => item.transient === "frost");
    for (const name of ["SIM ON GROUND", "BRAKE PARKING INDICATOR", "MOTION SIMULATION"]) values.set("A:" + name, 1);
    for (const id of [1, 2]) values.set("A:GENERAL ENG RPM:" + id, 0);
    values.set("L:Lovis_Cmd_Supply_Work", frost + 1);
    instrument.checkCockpitActions(0);
    assert.ok(instrument.eventLog[0].includes("COVERAGE 50%"));
    instrument.updateColdWeather(0, {...s, onGround: 0});
    assert.ok(instrument.eventLog[0].includes("TAKEOFF WITH AIRFRAME FROST 50%"));
    instrument.updateColdWeather(0, s);
    values.set("L:Lovis_Cmd_Supply_Work", 101 + frost);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Supply_Work_Status"), 2);
    assert.equal(values.get("L:Lovis_Airframe_Frost"), 0);
    instrument.updateColdWeather(0, s);
    assert.equal(values.get("L:Lovis_Airframe_Frost"), 0);
    assert.equal(values.get("L:Lovis_Frost_Holdover_Sec"), 1800);
    instrument.updateColdWeather(1799, {...s, precip: 8});
    assert.equal(values.get("L:Lovis_Airframe_Frost"), 0, "no regrowth during the holdover, even in snow");
    instrument.updateColdWeather(1, {...s, precip: 8});
    instrument.updateColdWeather(600, {...s, precip: 8});
    assert.ok(Math.abs(values.get("L:Lovis_Airframe_Frost") - 20) < 1e-9, "normal buildup resumes after holdover");
});

test("fault bits publish native-effect flags every frame, including while paused", () => {
    const {instrument, values} = fixture();
    values.set("L:Lovis_Fault_Eng1", 128 | 256 | 2048);
    values.set("L:Lovis_Fault_Eng2", 256 | 512);
    values.set("L:Lovis_Fault_Sys", 32 | 128);
    instrument.updateExtendedMaintenance(1);
    for (const [name, value] of [["Eng1_Mag_Fault", 1], ["Eng1_Governor_Runaway", 1], ["Eng1_Fuel_Leak", 1],
        ["Eng2_Mag_Fault", 3], ["Eng2_Governor_Runaway", 0], ["Hyd_Pump1_Failed", 0], ["Hyd_Pump2_Failed", 1],
        ["Ship_Battery_Frozen", 1], ["Elec_Fire", 0]]) assert.equal(values.get("L:Lovis_" + name), value, name);
    const masks = Object.fromEntries(instrument._automaticOwner.meta.maintenanceItems.map(item => [item.label, item.mask]));
    assert.equal(masks["PROPELLER 1"] & 128, 128);
    assert.equal(masks["ENGINE 1 IGNITION & PLUGS"] & 768, 768);
    assert.equal(masks["ENGINE 1 FUEL PUMP"] & 2048, 2048);
    assert.equal(masks["HYDRAULICS"] & 192, 192);
    values.set("L:Lovis_Fault_Eng1", 0);
    instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_Eng1_Governor_Runaway"), 0);
});

test("extended fault producers set their squawk bits and an electrical fire needs a dead bus to go out", () => {
    const {instrument, values} = fixture();
    instrument.triggerExtendedFault(0, 1, 256);
    instrument.triggerExtendedFault(1, 2, 512);
    instrument.triggerExtendedFault(2, 2, 256);
    instrument.triggerExtendedFault(3, 1, 256);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 128);
    assert.equal(values.get("L:Lovis_Fault_Eng2"), 512 | 2048);
    assert.equal(values.get("L:Lovis_Fault_Sys"), 64);
    instrument.triggerExtendedFault(4, 1, 256);
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
    for (let i = 0; i < 119; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_Elec_Fire"), 1);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 256, 0);
    instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 256, 256);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
    for (let i = 0; i < 9; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_Elec_Fire"), 1);
    instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_Elec_Fire"), 0);
    assert.ok(instrument.eventLog[0].includes("ELEC FIRE: OUT"));
    const items = instrument._automaticOwner.meta.serviceItems;
    const wiring = items.findIndex(item => item.label === "ELECTRICAL WIRING");
    for (const name of ["SIM ON GROUND", "BRAKE PARKING INDICATOR"]) values.set("A:" + name, 1);
    for (const id of [1, 2]) values.set("A:GENERAL ENG RPM:" + id, 0);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
    values.set("L:Lovis_Cmd_Supply_Work", 101 + wiring);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Supply_Work_Status"), -1, "wiring repair needs a dead bus");
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
    values.set("L:Lovis_Cmd_Supply_Work", 101 + wiring);
    instrument.checkCockpitActions(0);
    assert.equal(values.get("L:Lovis_Supply_Work_Status"), 2);
    assert.equal(values.get("L:Lovis_Fault_Sys"), 64, "only the fire damage bit is cleared");
});

function hotBrakeSmoke(values, side) {
    const source=fs.readFileSync(path.join(root,"ModelBehaviorDefs","LovisDC3","GroundEquipment.xml"),"utf8");
    const code=source.match(/<Template Name="Lovis_Hot_Brake_Smoke">[\s\S]*?<FX_CODE>([\s\S]*?)<\/FX_CODE>/);
    assert.ok(code,"Missing thermal brake smoke effect");
    const before=[...values];
    const result="L:Lovis_Test_Brake_Smoke";
    assert.deepEqual(runRpn(decode(code[1]).replace(/#SIDE#/g,side)
        .replace(/#GEAR_SIDE#/g,side==="L"?"LEFT":"RIGHT")+" (>"+result+", bool)",values),[]);
    for(const [name,value] of before)if(name!==result)assert.equal(values.get(name),value,name);
    return values.get(result);
}

test("hot brake smoke follows independent modeled drum heat and continues after stopping", () => {
    const {instrument,values}=fixture();
    for(const [name,value] of [["A:TITLE","LoVis C-47 - NATS - Classic"],["A:MOTION SIMULATION",1],
        ["A:SIM ON GROUND",1],["A:GROUND VELOCITY",60],["A:BRAKE LEFT POSITION",100],
        ["A:GEAR LEFT POSITION",100],["A:GEAR RIGHT POSITION",100],
        ["L:Lovis_Persistence_Ready",2],["L:Lovis_Cockpit_Restore_Complete",1]])
        values.set(name,value);
    assert.equal(hotBrakeSmoke(values,"L"),0);
    for(let i=0;i<13;i++)instrument.updateExtendedMaintenance(1);
    assert.ok(values.get("L:Lovis_BrakeL_Temp_C")>=450);
    assert.equal(hotBrakeSmoke(values,"L"),1);
    assert.equal(hotBrakeSmoke(values,"R"),0);
    values.set("A:GROUND VELOCITY",0);
    values.set("A:BRAKE LEFT POSITION",0);
    instrument.updateExtendedMaintenance(1);
    assert.equal(hotBrakeSmoke(values,"L"),1,"Residual heat, not pedal input, produces smoke");
    for(let i=0;i<180;i++)instrument.updateExtendedMaintenance(1);
    assert.ok(values.get("L:Lovis_BrakeL_Temp_C")<450);
    assert.equal(hotBrakeSmoke(values,"L"),0);
});

test("hot brake smoke respects exact threshold, gear, owner, pause and aircraft scope", () => {
    const base=new Map([["A:TITLE","LoVis DC-3 - Classic"],["A:MOTION SIMULATION",1],
        ["A:GEAR LEFT POSITION",100],["A:GEAR RIGHT POSITION",100],
        ["L:Lovis_Persistence_Ready",2],["L:Lovis_Persistence_Stop_Reason",0],
        ["L:Lovis_Cockpit_Restore_Complete",1],["L:Lovis_BrakeL_Temp_C",450],
        ["L:Lovis_BrakeR_Temp_C",449.9]]);
    assert.equal(hotBrakeSmoke(base,"L"),1);
    assert.equal(hotBrakeSmoke(base,"R"),0);
    for(const [name,value] of [["A:GEAR LEFT POSITION",89.9],["A:MOTION SIMULATION",0],
        ["L:Lovis_Persistence_Ready",1],["L:Lovis_Persistence_Stop_Reason",1],
        ["L:Lovis_Cockpit_Restore_Complete",0],["A:TITLE","Douglas DC-3"],
        ["A:TITLE","C-47 - NATS - Classic"]]) {
        const values=new Map(base);values.set(name,value);
        assert.equal(hotBrakeSmoke(values,"L"),0,name);
    }
    for(const title of ["LoVis C-47 - NATS - Retrofit","LOVIS_IMPORT_V1_NATS_CLASSIC_TEST"]) {
        const values=new Map(base);values.set("A:TITLE",title);
        values.set("L:Lovis_BrakeR_Temp_C",450);
        values.set("L:Lovis_BrakeL_Temp_C",449.9);
        values.set("A:GEAR RIGHT POSITION",90);
        assert.equal(hotBrakeSmoke(values,"L"),0);
        assert.equal(hotBrakeSmoke(values,"R"),1);
    }
});

test("hot brake smoke binds both main brake contact points and survives common model regeneration", () => {
    const {patchHotBrakeSmoke}=require("../tools/Build-GroundEquipmentVisibility.cjs");
    const model=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","flight_model.cfg"),"utf8");
    for(const filename of ["dc3_interior.xml","dc3_interior_retrofit.xml"]) {
        const source=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","model.common",filename),"utf8");
        assert.equal(patchHotBrakeSmoke(source),source,"Generated smoke bindings must be idempotent");
        const component=source.match(/<Component ID="Lovis_Hot_Brake_Smoke">([\s\S]*?)<\/Component>/);
        assert.ok(component);
        const bindings=[...component[1].matchAll(/<SIDE>([LR])<\/SIDE>[\s\S]*?<FX_CONTACT_POINT_ID>(\d)<\/FX_CONTACT_POINT_ID>/g)];
        assert.equal(bindings.length,2);
        for(const [,side,id] of bindings) {
            const point=model.match(new RegExp("^point\\."+id+"\\s*=([^;\\r\\n]+)","m"))[1].split(",").map(Number);
            assert.equal(point[5],Number(id),"Effect follows the corresponding brake contact point");
            assert.equal(point[2]<0,side==="L");
        }
        const without=source.replace(component[0],"");
        assert.equal(patchHotBrakeSmoke(without).match(/<UseTemplate Name="Lovis_Hot_Brake_Smoke">/g).length,2);
        assert.throws(()=>patchHotBrakeSmoke(source.replace("</Behaviors>",component[0]+"</Behaviors>")),
            /Duplicate hot-brake smoke component/);
    }
});

test("brakes heat with pressure and speed, fade above 450 C and recover below 250 C", () => {
    const {instrument, values} = fixture();
    for (const [name, value] of [["MOTION SIMULATION", 1], ["SIM ON GROUND", 1], ["GROUND VELOCITY", 60],
        ["BRAKE LEFT POSITION", 100]]) values.set("A:" + name, value);
    for (let i = 0; i < 12; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_BrakeL_Fade"), 0);
    for (let i = 0; i < 4; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_BrakeL_Fade"), 1);
    assert.equal(values.get("L:Lovis_BrakeR_Temp_C"), 20);
    assert.equal(values.get("L:Lovis_BrakeR_Fade"), 0);
    values.set("A:GROUND VELOCITY", 0);
    values.set("A:BRAKE LEFT POSITION", 0);
    for (let i = 0; i < 300; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_BrakeL_Fade"), 1, "hysteresis holds fade while still hot");
    for (let i = 0; i < 400; i++) instrument.updateExtendedMaintenance(1);
    assert.equal(values.get("L:Lovis_BrakeL_Fade"), 0);
    assert.ok(values.get("L:Lovis_BrakeL_Temp_C") < 250);
});

test("troop masks draw from the copilot bank with diluter-demand flow and stop at depletion", () => {
    const {machine: m, tick} = oxygenFixture();
    m.set("L:Lovis_Oxy_Troops", 10);
    const initial = m.get("L:Lovis_Oxy2_Usable_L");
    tick(60);
    const expected = 10 * 821.18855232 / 285;
    assert.ok(Math.abs(m.get("L:Lovis_Oxy_Troop_Flow_Lpm") - expected) < 1e-9);
    assert.equal(m.get("L:Lovis_Oxy_Troops_Supplied"), 10);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy2_Usable_L") - (initial - expected)) < 1e-6);
    assert.ok(Math.abs(m.get("L:Lovis_Oxy1_Usable_L") - 821.18855232) < 1e-9, "pilot bank is not shared");
    m.set("L:Lovis_Oxy_Troops", 99);
    m.set("A:PRESSURE ALTITUDE", 30000);
    tick(1);
    assert.equal(m.get("L:Lovis_Oxy_Troops_Supplied"), 28);
    m.set("L:Lovis_Oxy2_Usable_L", 10);
    tick(30);
    assert.equal(m.get("L:Lovis_Oxy2_Usable_L"), 0);
    assert.equal(m.get("L:Lovis_Oxy_Troop_Flow_Lpm"), 0);
    assert.equal(m.get("L:Lovis_Oxy_Troops_Supplied"), 0);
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
    const modelDir = path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.PaxLeftDoor");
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
        const source = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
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

for (const [variant, xml, modelDirectory] of [
    ["Classic", "dc3_interior.xml", "model.PaxLeftDoor"],
    ["Retrofit", "dc3_interior_retrofit.xml", "model.PaxLeftDoorMOD"]
]) test(`${variant} radio-altimeter warning follows powered avionics rather than source switches`, () => {
    const cockpit = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", xml), "utf8");
    const lit = cockpit.match(/<Component ID="lowaltvisON" Node="lowaltvisON">[\s\S]*?<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/);
    const unlit = cockpit.match(/<Component ID="lowaltvis" Node="lowaltvis">[\s\S]*?<VISIBILITY_CODE>([\s\S]*?)<\/VISIBILITY_CODE>/);
    assert.ok(lit && unlit, `Missing ${variant} radio-altimeter warning meshes`);
    const model = JSON.parse(fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3",
        modelDirectory, "dc3PAXL_interior_LOD00.gltf"), "utf8"));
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

test("Retrofit cockpits share the Classic gear selector, gear-line needle and sight glass", () => {
    const aircraft = path.join(root, "SimObjects", "Airplanes", "lovis-dc3");
    const classic = fs.readFileSync(path.join(aircraft, "model.common", "dc3_interior.xml"), "utf8");
    const retrofit = fs.readFileSync(path.join(aircraft, "model.common", "dc3_interior_retrofit.xml"), "utf8");
    const block = (xml, pattern) => {
        const found = xml.match(pattern);
        assert.ok(found, String(pattern));
        return found[0].replace(/\s+/g, " ");
    };
    for (const pattern of [
        /<Component ID="LANDING_GEAR_Lever_Gear">[\s\S]*?<\/Component>/,
        /<Component ID="gearleverhider"[\s\S]*?<\/Component>/,
        /<Component ID="gearleverhider_on"[\s\S]*?<\/Component>/,
        /<Component ID="Lovis_Landing_Gear_Pressure_Gauge"[\s\S]*?<\/Component>/,
        ...["gear_green_off", "gear_green_on", "gear_red_on", "gear_red_off"].map(node =>
            new RegExp(`<NODE_ID>${node}<\\/NODE_ID>\\s*<VISIBILITY_CODE>[\\s\\S]*?<\\/VISIBILITY_CODE>`))
    ]) assert.equal(block(retrofit, pattern), block(classic, pattern));

    const classicHooks = block(fs.readFileSync(path.join(aircraft, "model.PaxLeftDoor", "dc3PAXL_interior.xml"), "utf8"),
        /<Component ID="Lovis_Gear_Handle_Gate"[\s\S]*?<\/Component>\s*<Component ID="Lovis_Hyd_SightBall"[\s\S]*?<\/Component>/);
    for (const [directory, modelName] of [["model.PaxLeftDoorMOD", "dc3PAXL"], ["model.cargoMOD", "dc3_Cargo"],
        ["model.PaxCargoMOD", "dc3_PaxCargo"]]) {
        const xml = fs.readFileSync(path.join(aircraft, directory, modelName + "_interior.xml"), "utf8");
        assert.match(xml, /model\.common\\dc3_interior_retrofit\.xml/);
        assert.equal(block(xml, /<Component ID="Lovis_Gear_Handle_Gate"[\s\S]*?<\/Component>\s*<Component ID="Lovis_Hyd_SightBall"[\s\S]*?<\/Component>/),
            classicHooks, directory);
        const model = JSON.parse(fs.readFileSync(path.join(aircraft, directory, modelName + "_interior_LOD00.gltf"), "utf8"));
        for (const [name, target] of [
            ["LANDING_GEAR_Lever_Gear", "gearselectorhub"],
            ["Lovis_Gear_Handle_Gate", "C47_gearlever_handle"],
            ["GAUGE_ndl_total_HydPress", "PRESSURENEEDLEB"],
            ["Lovis_Gear_HydPress", "GAUGE_ndl_total_HydPress"],
            ["Lovis_Hyd_SightBall", "HydSightBall"]
        ]) {
            const found = model.animations.filter(animation => animation.name === name);
            assert.equal(found.length, 1, `${directory} ${name}`);
            assert.deepEqual(found[0].channels.map(channel => model.nodes[channel.target.node].name), [target],
                `${directory} ${name}`);
        }
        assert.ok(!model.animations.some(animation => animation.name === "hydsightball_anim"), directory);
        const buffer = model.buffers.find(entry => entry.uri === "DC3_Hyd_SightBall.bin");
        assert.ok(buffer, directory);
        assert.equal(fs.statSync(path.join(aircraft, directory, "DC3_Hyd_SightBall.bin")).size, buffer.byteLength, directory);
    }
});

test("native v2 electrical circuits use provisional component load targets and voltage floors", () => {
    const cfg = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "systems.cfg"), "utf8");
    assert.match(cfg, /^\[ELECTRICAL\]\r?\nMajor=2/m);
    for (const [id, name, amps, cutoff] of [
        [3, "Starter_1", null, 15.5],
        [5, "Fuel_Pump_5", 4.2, 14.5],
        [6, "Fuel_Pump_6", 4.2, 14.5],
        [11, "Pitot_Heat", 3.5, 14.5],
        [59, "Pitot_Heat_Aft", 3.5, 14.5],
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

test("hydraulic wear causes progressive reserve loss until repaired and never replenishes fluid", () => {
    const { values, instrument } = fixture();
    instrument.updateHydraulicWear(true, 3600);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Hyd_Health") - 99.98) < 1e-8);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 100);
    values.set("L:Lovis_Wear_Hyd_Health", 10);
    instrument.updateHydraulicWear(true, 3600);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 99.5);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 4, 4);
    assert.ok(instrument.eventLog.some(text => text.includes("HYDRAULIC WEAR")));
    instrument.updateHydraulicWear(false, 3600);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 99.5);
    values.set("L:Lovis_Wear_Hyd_Health", 100);
    instrument.updateHydraulicWear(true, 3600);
    assert.equal(values.get("L:Lovis_Hyd_Fluid_Pct"), 99.5);
    assert.throws(() => instrument.updateHydraulicWear(true, NaN), /invalid_hydraulic_wear_delta/);
});

test("wear evaluation does not create random faults and records a worn vacuum pump", () => {
    const { values, instrument } = fixture(() => { throw new Error("unexpected_random_draw"); });
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Fail_Vac"), 0);
    values.set("L:Lovis_Wear_Vac_Health", 10);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Fail_Vac"), 1);
    assert.equal(values.get("L:Lovis_Fault_Sys") & 8, 8);
    assert.ok(instrument.eventLog.some(text => text.includes("VACUUM PUMP WEAR FAILURE")));
    const count = instrument.eventLog.length;
    instrument.evaluateWearAndBathtub(3);
    assert.equal(instrument.eventLog.length, count);
});

test("log timestamps use simulator UTC across leap-day rollover and reject invalid time", () => {
    const {values,instrument}=fixture();
    const absolute=(Date.parse("2024-02-29T23:59:59.500Z")-Date.parse("0001-01-01T00:00:00.000Z"))/1000;
    values.set("E:ABSOLUTE TIME",absolute);
    instrument.recordLog("BEFORE MIDNIGHT");
    assert.match(instrument.eventLog[0],/^H0.0 C0 2024-02-29T23:59:59.500Z BEFORE MIDNIGHT$/);
    values.set("E:ABSOLUTE TIME",absolute+1);
    instrument.recordLog("AFTER MIDNIGHT");
    assert.match(instrument.eventLog[0],/2024-03-01T00:00:00.500Z AFTER MIDNIGHT$/);
    instrument.recordLog("ITEM INSP TEST",true);
    instrument.recordLog("ITEM INSP TEST",true);
    assert.equal(instrument.eventLog.length,4,"Explicit inspections remain separately logged even in one clock tick");
    values.set("E:ABSOLUTE TIME",-1);
    assert.throws(()=>instrument.recordLog("BAD CLOCK"),/invalid_simulator_log_time/);
    assert.equal(instrument.eventLog.length,4);
});

test("repeated identical maintenance events do not flood the log", () => {
    const { values, instrument } = fixture();
    instrument.recordLog("CHT1:261");
    values.set("E:ABSOLUTE TIME",values.get("E:ABSOLUTE TIME")+30);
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

test("CHT wear uses native temperature rather than an instant closed-cowl offset", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2000);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 40);
        values.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 0);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 250);
        instrument.evaluateWearAndBathtub(1);
        assert.equal((values.get(`L:Lovis_Fault_Eng${engine}`) || 0) & 4, 0);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 261);
        instrument.evaluateWearAndBathtub(1);
        assert.equal((values.get(`L:Lovis_Fault_Eng${engine}`) || 0) & 4, 4);
    }
});

test("hybrid ammeters retain independent generator output without SHIP discharge", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        assert.doesNotMatch(source, /<UseTemplate Name="Duckworks_GEN_AMP_Template">/, name);
        for (const [engine, needle] of [[1, "GAUGE_ndl_ampsB"], [2, "GAUGE_ndl_ampsA"]]) {
            const animations = [...source.matchAll(new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`, "g"))];
            assert.equal(animations.length, 1, `${name}: one ${needle} animation`);
            const lag = source.match(new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>[\\s\\S]*?<ANIM_LAG>(\\d+)</ANIM_LAG>`))[1];
            assert.equal(Number(lag), 0, `${name}: ${needle} must switch discharge sign without independent visual lag`);
            for (const [amps, expected] of [[100, 160], [18, 98], [0, 80], [-41, 80]]) {
                const values = new Map([
                    ["L:Lovis_Persistence_Ready", 2],
                    ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 0],
                    ["L:Lovis_Model_Battery_Current", -41],
                    [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1],
                    [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1],
                    [`A:GENERAL ENG RPM:${engine}`, 1250],
                    [`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 28],
                    [`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, amps],
                    [`A:ELECTRICAL GENERATOR AMPS:${generatorName(3 - engine)}`, 65],
                    [`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1],
                    [`L:1:Lovis_Gen${engine}_CutIn_Latched`, 1]
                ]);
                runRpn(decode(animations[0][1]) + " (>L:Test_Ammeter, number)", values);
                assert.equal(values.get("L:Test_Ammeter"), expected, `${name}: ${needle} at ${amps} A`);
                values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
                values.set("L:Lovis_Model_Battery_Current", 50);
                runRpn(decode(animations[0][1]) + " (>L:Test_Ammeter, number)", values);
                assert.equal(values.get("L:Test_Ammeter"), expected, `${name}: ${needle} independent of SHIP`);
            }
        }
    }
});

test("hybrid ammeters reject unavailable generator current without SHIP discharge", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const needles = ["GAUGE_ndl_ampsB", "GAUGE_ndl_ampsA"].map(needle =>
            decode(source.match(new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`))[1]));
        for (const engine of [1, 2]) {
            const values = new Map([["L:Lovis_Persistence_Ready", 2]]);
            for (const i of [1, 2]) {
                values.set(`A:GENERAL ENG MASTER ALTERNATOR:${i}`, 1);
                values.set(`A:ELECTRICAL GENERATOR SWITCH:${generatorName(i)}`, 1);
                values.set(`A:GENERAL ENG RPM:${i}`, 1250);
                values.set(`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(i)}`, 28);
                values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(i)}`, i === 1 ? 30 : 60);
                values.set(`A:LINE CONNECTION ON:${generatorLine(i)}`, 1);
                values.set(`L:1:Lovis_Gen${i}_CutIn_Latched`, 1);
            }
            for (const [field, unavailable] of [
                [`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 0],
                [`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 0],
                [`A:GENERAL ENG RPM:${engine}`, 0],
                [`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 0],
                [`A:LINE CONNECTION ON:${generatorLine(engine)}`, 0],
                [`L:1:Lovis_Gen${engine}_CutIn_Latched`, 0],
                [`L:Lovis_Gen${engine}_Relay_Tripped`, 1],
                [`L:Lovis_Fail_Gen${engine}`, 1]
            ]) {
                const previous = values.get(field);
                values.set(field, unavailable);
                for (const current of [engine === 1 ? 30 : 60, -6]) {
                    values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, current);
                    for (const i of [1, 2]) {
                        runRpn(needles[i - 1] + " (>L:Test_Ammeter, number)", values);
                        assert.equal(values.get("L:Test_Ammeter"), i === engine ? 80 : (i === 1 ? 110 : 140),
                            `${name}: generator ${i}, unavailable ${field} with ${current} A`);
                    }
                }
                values.set(field, previous);
                values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, engine === 1 ? 30 : 60);
            }
        }
    }
});

test("Classic indications fall back to native power when the electrical owner stops", () => {
    const source = cockpits[0];
    const voltage = source.match(/<ANIM_NAME>GAUGE_ndl_volt<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const current = source.match(/<ANIM_NAME>GAUGE_ndl_ampsB<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const temperature = source.match(/<ANIM_NAME>GAUGE_ndl_carbtemp<\/ANIM_NAME>\s*(?:<PART_ID>[^<]+<\/PART_ID>\s*)?<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1];
    const values = new Map([
        ["L:Lovis_Persistence_Ready", -2],
        ["L:Lovis_Calc_Bus_Volts", 10],
        ["L:Lovis_Model_Battery_Current", 50],
        ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1],
        ["A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28],
        ["A:GENERAL ENG MASTER ALTERNATOR:1", 1],
        ["A:ELECTRICAL GENERATOR SWITCH:LH_Alternator", 1],
        ["A:GENERAL ENG RPM:1", 1250],
        ["A:ELECTRICAL GENERATOR VOLTAGE:LH_Alternator", 28],
        ["A:ELECTRICAL GENERATOR AMPS:LH_Alternator", 34],
        ["A:LINE CONNECTION ON:LH_Alternator_Line", 1],
        ["A:RECIP CARBURETOR TEMPERATURE:1", 20]
    ]);
    runRpn(decode(voltage) + " (>L:Test_Voltage, number)", values);
    runRpn(decode(current) + " (>L:Test_Current, number)", values);
    runRpn(decode(temperature) + " (>L:Test_Temperature, number)", values);
    assert.equal(values.get("L:Test_Voltage"), 28);
    assert.equal(values.get("L:Test_Current"), 114);
    assert.equal(values.get("L:Test_Temperature"), 70);
    values.set("L:Lovis_Persistence_Ready", 2);
    runRpn(decode(temperature) + " (>L:Test_Temperature, number)", values);
    assert.equal(values.get("L:Test_Temperature"), 0);
});

test("carb temperature needles have one powered native-temperature driver per engine", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const [engine, animation] of [[1, "GAUGE_ndl_carbtemp"], [2, "GAUGE_ndl_carbtemp2"]]) {
            const drivers = [...xml.matchAll(new RegExp(`<UseTemplate Name="ASOBO_GT_Anim_Code">\\s*<ANIM_NAME>${animation}</ANIM_NAME>([\\s\\S]*?)</UseTemplate>`, "g"))];
            assert.equal(drivers.length, 1, `${name}: ${animation}`);
            assert.match(drivers[0][1], new RegExp(`<PART_ID>${animation}</PART_ID>`));
            const code = decode(drivers[0][1].match(/<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/)[1]);
            const values = new Map([
                ["L:Lovis_Persistence_Ready", 2], ["L:Lovis_Calc_Bus_Volts", 28],
                [`A:GENERAL ENG ANTI ICE POSITION:${engine}`, 100]
            ]);
            for (const temperature of [-50, 10, 31, 45, 150]) {
                values.set(`A:RECIP CARBURETOR TEMPERATURE:${engine}`, temperature);
                runRpn(code + " (>L:Test_Temperature, number)", values);
                assert.equal(values.get("L:Test_Temperature"), temperature + 50, `${name}: ${animation} ${temperature} C`);
            }
            values.set("L:Lovis_Calc_Bus_Volts", 0);
            runRpn(code + " (>L:Test_Temperature, number)", values);
            assert.equal(values.get("L:Test_Temperature"), 0);
        }
    }
});

test("CHT needles use one powered native-temperature driver with the existing fire cue", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const [engine, animation] of [[1, "GAUGE_ndl_cyltemp"], [2, "GAUGE_ndl_cyltemp2"]]) {
            const drivers = [...xml.matchAll(new RegExp(`<ANIM_NAME>${animation}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`, "g"))];
            assert.equal(drivers.length, 1, `${name}: ${animation}`);
            const code = parseStrictRpn(decode(drivers[0][1]));
            const machine = new StrictRpnMachine({
                "L:Lovis_Persistence_Ready": 2, "L:Lovis_Calc_Bus_Volts": 28,
                "L:Lovis_FaultEffects_Engines_Enabled":1,
                [`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`]: 165,
                [`L:DC3_lever_cowl_flaps${engine - 1}`]: 3,
                [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`]: 20,
                [`L:Lovis_Wear_Eng${engine}_Health`]: 50
            });
            machine.execute(code);
            assert.deepEqual(machine.stack, [165]);
            machine.stack.length = 0;
            machine.set(`L:DC3_lever_cowl_flaps${engine - 1}`, 0);
            machine.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 40);
            machine.execute(code);
            assert.deepEqual(machine.stack, [165]);
            machine.stack.length = 0;
            machine.set(`L:Lovis_Fire_Eng${engine}`, 1);
            machine.set("E:SIMULATION TIME", 0);
            machine.execute(code);
            assert.deepEqual(machine.stack, [400]);
            machine.stack.length = 0;
            machine.set("L:Lovis_Calc_Bus_Volts", 0);
            machine.execute(code);
            assert.deepEqual(machine.stack, [0]);
        }
    }
});

test("both aircraft retain the low-RPM oil curve and reduce high-RPM heating", () => {
    for (const aircraft of ["lovis-dc3", "lovis-c47"]) {
        const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", aircraft, "engines.cfg"), "utf8");
        const points = config.match(/^oil_temp_factor_from_rpm\s*=\s*([^\r\n;]+)/m)[1].split(",")
            .map(point => point.trim().split(":").map(Number));
        const interpolate = rpm => {
            const upper = points.findIndex(point => point[0] >= rpm);
            if (upper <= 0) return points[0][1];
            const [x0, y0] = points[upper - 1], [x1, y1] = points[upper];
            return y0 + (y1 - y0) * (rpm - x0) / (x1 - x0);
        };
        assert.ok(Math.abs(interpolate(2350) - 0.94) < 1e-10, aircraft);
        assert.ok(Math.abs(interpolate(2550) - 0.945) < 1e-10, aircraft);
        assert.ok(Math.abs(interpolate(2700) - 0.975) < 1e-10, aircraft);
    }
});

test("oil temperature needles use native temperature and the animation origin", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const xml = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const engine of [1, 2]) {
            const gauge = xml.match(new RegExp(`<ANIM_NAME>GAUGE_ndl_eng${engine}_oiltemp</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`));
            assert.ok(gauge);
            const code = parseStrictRpn(decode(gauge[1]));
            for (const temperature of [-50, 20, 80, 110]) {
                const machine = new StrictRpnMachine({ [`A:ENG OIL TEMPERATURE:${engine}`]: temperature }).execute(code);
                assert.deepEqual(machine.stack, [temperature + 50], `${name}: engine ${engine}, ${temperature} C`);
            }
        }
    }
});

test("hybrid ammeters transition from shared SHIP discharge to independent generator output", () => {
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
        for (const [index, needle] of needles.entries()) {
            runRpn(needle + " (>L:Test_Ammeter, number)", values);
            assert.equal(values.get("L:Test_Ammeter"), expected[index]);
        }
    }
    check([50, 50]);
    values.set("A:GENERAL ENG MASTER ALTERNATOR:1", 1);
    values.set("L:1:Lovis_Gen1_CutIn_Latched", 1);
    values.set("A:GENERAL ENG RPM:1", 1400);
    values.set("A:LINE CONNECTION ON:LH_Alternator_Line", 1);
    values.set("A:ELECTRICAL GENERATOR SWITCH:LH_Alternator", 1);
    values.set("A:ELECTRICAL GENERATOR VOLTAGE:LH_Alternator", 28);
    values.set("A:ELECTRICAL GENERATOR AMPS:LH_Alternator", 30);
    values.set("A:ELECTRICAL GENERATOR VOLTAGE:RH_Alternator", 28);
    values.set("A:ELECTRICAL GENERATOR AMPS:RH_Alternator", 30);
    values.set("A:ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 28);
    values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
    check([110, 80]);
    values.set("L:Lovis_Battery_Charge_Pct", 100);
    check([110, 80]);
    values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
    check([110, 80]);
});

test("hybrid ammeters mirror total SHIP discharge even with partial generator output", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = readCockpitRpn(name);
        const needles = ["GAUGE_ndl_ampsB", "GAUGE_ndl_ampsA"].map(needle =>
            decode(source.match(new RegExp(`<ANIM_NAME>${needle}</ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)</ANIM_CODE>`))[1]));
        const values = new Map([
            ["L:Lovis_Persistence_Ready", 2],
            ["A:ELECTRICAL MASTER BATTERY:Main_Battery", 1]
        ]);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG MASTER ALTERNATOR:${engine}`, 1);
            values.set(`A:ELECTRICAL GENERATOR SWITCH:${generatorName(engine)}`, 1);
            values.set(`A:GENERAL ENG RPM:${engine}`, 1250);
            values.set(`A:ELECTRICAL GENERATOR VOLTAGE:${generatorName(engine)}`, 28);
            values.set(`A:ELECTRICAL GENERATOR AMPS:${generatorName(engine)}`, engine === 1 ? 30 : 60);
            values.set(`A:LINE CONNECTION ON:${generatorLine(engine)}`, 1);
            values.set(`L:1:Lovis_Gen${engine}_CutIn_Latched`, 1);
        }
        function check(expected) {
            for (const [index, needle] of needles.entries()) {
                runRpn(needle + " (>L:Test_Ammeter, number)", values);
                assert.equal(values.get("L:Test_Ammeter"), expected[index], `${name}: needle ${index}`);
            }
        }
        for (const [discharge, frame] of [[0.5, 79.5], [30, 50], [80, 0], [120, 0]]) {
            values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", discharge);
            check([frame, frame]);
        }
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
        check([110, 140]);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", -12);
        check([110, 140]);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 30);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
        check([110, 140]);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 1);
        values.set("L:Lovis_Persistence_Ready", -2);
        check([50, 50]);
        values.set("L:Lovis_Persistence_Ready", 2);
        values.set("L:Lovis_Fail_Gen1", 1);
        values.set("A:GENERAL ENG RPM:2", 900);
        values.set("L:1:Lovis_Gen2_CutIn_Latched", 0);
        values.set("A:LINE CONNECTION ON:RH_Alternator_Line", 0);
        check([50, 50]);
        values.set("A:GENERAL ENG RPM:2", 1250);
        values.set("L:1:Lovis_Gen2_CutIn_Latched", 1);
        values.set("A:LINE CONNECTION ON:RH_Alternator_Line", 1);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 8);
        check([72, 72]);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 0);
        check([80, 140]);
        values.set("A:ELECTRICAL GENERATOR SWITCH:RH_Alternator", 0);
        check([80, 80]);
        values.set("A:ELECTRICAL BATTERY LOAD:Main_Battery", 30);
        check([50, 50]);
        values.set("A:ELECTRICAL MASTER BATTERY:Main_Battery", 0);
        check([80, 80]);
    }
});

test("engine oil pressure needles follow native pressure without artificial offsets", () => {
    for (const name of ["dc3_interior.xml", "dc3_interior_retrofit.xml"]) {
        const source = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "model.common", name), "utf8");
        for (const [engine, cutoff] of [[1, "Left_engine_oilcut"], [2, "right_engine_oilcut"]]) {
            const gauge = source.match(new RegExp(
                `<ANIM_NAME>GAUGE_ndl_eng${engine}_oilpress<\\/ANIM_NAME>\\s*<ANIM_CODE>([\\s\\S]*?)<\\/ANIM_CODE>`));
            assert.ok(gauge, `${name}: engine ${engine} needle`);
            const code = parseStrictRpn(decode(gauge[1]));
            for (const [pressure, temperature, rpm, oilcut, expected] of [
                [80, 80, 1200, 0, 80], [95, 80, 1200, 0, 95],
                [100, 80, 1200, 0, 100], [110, 80, 1200, 0, 110],
                [80, 20, 1200, 0, 80], [90, 20, 1200, 0, 90],
                [195, 20, 1200, 0, 195], [5, 80, 1200, 0, 5],
                [10, 80, 200, 0, 10], [100, 80, 1200, 1, 0]
            ]) {
                const machine = new StrictRpnMachine({
                    [`L:${cutoff}`]: oilcut,
                    [`A:GENERAL ENG RPM:${engine}`]: rpm,
                    [`A:ENG OIL PRESSURE:${engine}`]: pressure,
                    [`A:ENG OIL TEMPERATURE:${engine}`]: temperature
                }).execute(code);
                assert.deepEqual(machine.stack, [expected],
                    `${name}: engine ${engine}, pressure ${pressure}, temperature ${temperature}`);
            }
        }
    }
});

test("native oil-pressure curve raises warm idle without raising run-up pressure", () => {
    const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "engines.cfg"), "utf8");
    const ratedRpm = Number(config.match(/^max_rated_rpm\s*=\s*([\d.]+)/m)[1]);
    const points = config.match(/^rpm_to_oil_pressure_table\s*=\s*(.+)$/m)[1]
        .split(",").map(point => point.trim().split(":").map(Number));
    const at = rpm => {
        const x = rpm / ratedRpm;
        const upper = points.findIndex(point => point[0] >= x);
        assert.ok(upper > 0, `pressure curve does not bracket ${rpm} RPM`);
        const [x0, y0] = points[upper - 1];
        const [x1, y1] = points[upper];
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    };
    const idleRatio = at(1000) / at(1700);
    assert.ok(idleRatio >= 0.79 && idleRatio <= 0.82, `idle/run-up pressure ratio ${idleRatio}`);
    assert.equal(at(1700), at(1900), "run-up pressure remains on the existing plateau");
});

test("native cold-oil pressure candidate fades without changing the warm table", () => {
    const original = [[0, 0], [500, -1], [700, -600]];
    const at = (points, temperature) => {
        const upper = points.findIndex(point => point[0] >= temperature);
        assert.ok(upper > 0, `temperature ${temperature} must be bracketed`);
        const [x0, y0] = points[upper - 1], [x1, y1] = points[upper];
        return y0 + (y1 - y0) * (temperature - x0) / (x1 - x0);
    };
    for (const aircraft of ["lovis-dc3", "lovis-c47"]) {
        const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", aircraft, "engines.cfg"), "utf8");
        const points = config.match(/^oil_temp_to_oil_pressure_table\s*=\s*([^\r\n;]+)/m)[1]
            .split(",").map(point => point.trim().split(":").map(Number));
        const scalar = Number(config.match(/^oil_press_tuning_constant\s*=\s*([\d.]+)/m)[1]);
        const deltaPsi = temperature => (at(points, temperature) - at(original, temperature)) * scalar / 144;
        assert.ok(Math.abs(deltaPsi(500) - 30) < 0.001, aircraft);
        assert.ok(Math.abs(deltaPsi(528) - 30) < 0.001, aircraft);
        assert.ok(deltaPsi(564) > 14 && deltaPsi(564) < 16, aircraft);
        for (const temperature of [600, 645, 700]) {
            assert.ok(Math.abs(deltaPsi(temperature)) < 1e-10, `${aircraft}, ${temperature}`);
        }
    }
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
    values.set("A:GENERAL ENG RPM:1", 2050);
    values.set("A:GENERAL ENG RPM:2", 2050);
    instrument.evaluateWearAndBathtub(3);
    assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Gal") - (29 - 1 / 1200)) < 1e-8);
    assert.ok(Math.abs(values.get("L:Lovis_Eng2_Oil_Gal") - (29 - 1 / 1200)) < 1e-8);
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

test("normal flap relief equilibrium and positioning tolerance cause no damage", () => {
    for (const mph of [112, 113, 118, 125, 132, 145, 148, 155, 160, 180]) {
        const limit = flapReliefLimit(mph);
        for (const offset of [0, 5]) {
            const { values, instrument } = fixture();
            values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", Math.min(100, limit + offset));
            values.set("A:AIRSPEED INDICATED", mph);
            values.set("L:Lovis_FlapRelief_Open", 1);
            instrument.evaluateWearAndBathtub(30);
            assert.equal(values.get("L:Lovis_Wear_Flap_Health"), 100, `${mph} mph, offset ${offset}`);
            assert.equal((values.get("L:Lovis_Fault_Sys") || 0) & 1, 0);
        }
    }
});

test("sustained flap overload damages flaps regardless of relief indication", () => {
    for (const relief of [0, 1]) {
        const { values, instrument } = fixture();
        values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 100);
        values.set("A:AIRSPEED INDICATED", 148);
        values.set("L:Lovis_FlapRelief_Open", relief);
        instrument.evaluateWearAndBathtub(5);
        assert.equal(values.get("L:Lovis_Wear_Flap_Health"), 100);
        assert.equal((values.get("L:Lovis_Fault_Sys") || 0) & 1, 0);
        instrument.evaluateWearAndBathtub(1);
        assert.ok(values.get("L:Lovis_Wear_Flap_Health") < 100);
        assert.equal(values.get("L:Lovis_Fault_Sys") & 1, 1);
    }
    const { values, instrument } = fixture();
    values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 100);
    values.set("A:AIRSPEED INDICATED", 148);
    instrument.evaluateWearAndBathtub(4);
    values.set("A:AIRSPEED INDICATED", 112);
    instrument.evaluateWearAndBathtub(1);
    values.set("A:AIRSPEED INDICATED", 148);
    instrument.evaluateWearAndBathtub(4);
    assert.equal(values.get("L:Lovis_Wear_Flap_Health"), 100);
    instrument.evaluateWearAndBathtub(3);
    const loss = 100 - values.get("L:Lovis_Wear_Flap_Health");
    assert.ok(loss > 0 && loss < 1, `two seconds of damage: ${loss}`);
});

test("either extended main gear incurs wear only above 160 mph", () => {
    for (const side of ["LEFT", "RIGHT"]) {
        const { values, instrument } = fixture();
        values.set(`A:GEAR ${side} POSITION`, 100);
        values.set("A:AIRSPEED INDICATED", 160);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get("L:Lovis_Wear_Gear_Health"), 100);
        assert.equal((values.get("L:Lovis_Fault_Sys") || 0) & 2, 0);
        values.set("A:AIRSPEED INDICATED", 161);
        instrument.evaluateWearAndBathtub(1);
        assert.ok(Math.abs(values.get("L:Lovis_Wear_Gear_Health") - 99.9) < 1e-8);
        assert.equal(values.get("L:Lovis_Fault_Sys") & 2, 2);
    }
    const config = fs.readFileSync(path.join(root, "SimObjects", "Airplanes", "lovis-dc3", "flight_model.cfg"), "utf8");
    const nativeKnots = Number(config.match(/^max_gear_extended\s*=\s*([\d.]+)/m)[1]);
    assert.ok(Math.abs(nativeKnots * 1.150779 - 160) < 0.001);
});

test("hydraulic bypass wear follows the flap valve, not the mechanical gear latch", () => {
    for (const variant of ["classic", "retrofit"]) {
        const xml = fs.readFileSync(path.join(root, "src", "maintenance", `${variant}-rpn.xml`), "utf8");
        const block = xml.match(/<Update Id="hydraulic" Frequency="10">([\s\S]*?)<\/Update>/);
        assert.ok(block, variant);
        const code = decode(block[1].replace(/<!--[\s\S]*?-->/g, ""));
        const makeValues = () => new Map([
            ["E:SIMULATION TIME", 100.5], ["L:Lovis_Hyd_LastTime", 100],
            ["A:MOTION SIMULATION", 1],
            ["L:Lovis_Wear_Enabled", 1],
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
        const accelerated = makeValues();
        accelerated.set("L:FlapSelector", 1);
        accelerated.set("L:FlapHandle", 2);
        accelerated.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 50);
        accelerated.set("A:FLAPS HANDLE PERCENT", 50);
        accelerated.set("L:Lovis_WearRate_Global", 2);
        runRpn(code, accelerated);
        assert.ok(Math.abs(accelerated.get("L:Lovis_Wear_Hyd_Health") - 59.925) < 1e-8);
        assert.ok(Math.abs(accelerated.get("L:Lovis_Hyd_Fluid_Pct") - 79.99) < 1e-8);
        const wearOff = makeValues();
        wearOff.set("L:Lovis_Wear_Enabled", 0);
        wearOff.set("L:FlapSelector", 1);
        wearOff.set("L:FlapHandle", 2);
        wearOff.set("A:TRAILING EDGE FLAPS LEFT PERCENT", 50);
        wearOff.set("A:FLAPS HANDLE PERCENT", 50);
        runRpn(code, wearOff);
        assert.equal(wearOff.get("L:Lovis_Wear_Hyd_Health"), 60, `${variant}: wear disabled`);
        assert.ok(Math.abs(wearOff.get("L:Lovis_Hyd_Fluid_Pct") - 79.99) < 1e-8);
        accelerated.set("A:MOTION SIMULATION", 0);
        accelerated.set("E:SIMULATION TIME", 101);
        runRpn(code, accelerated);
        assert.ok(Math.abs(accelerated.get("L:Lovis_Wear_Hyd_Health") - 59.925) < 1e-8);
        assert.ok(Math.abs(accelerated.get("L:Lovis_Hyd_Fluid_Pct") - 79.99) < 1e-8);
        for (const [handle, position, speed] of [[0, 0, 0], [2, 100, 0],
            [2, flapReliefLimit(113), 113], [2, flapReliefLimit(160), 160]]) {
            const values = makeValues();
            values.set("L:FlapSelector", 1);
            values.set("L:FlapHandle", handle);
            values.set("A:TRAILING EDGE FLAPS LEFT PERCENT", position);
            values.set("A:FLAPS HANDLE PERCENT", position);
            values.set("A:AIRSPEED INDICATED", speed);
            values.set("L:Lovis_FlapRelief_MaxPct", flapReliefLimit(speed));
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
        const healthLine = xml.match(/\(L:Lovis_Wear_Hyd_Health, number\) 0\.03 l10 \*[^\r\n]*\(&gt;L:Lovis_Wear_Hyd_Health, number\)/);
        assert.ok(healthLine, `${file}: missing bypass wear`);
        for (const current of [0, 5, 10.01, 100]) {
            const health = new Map([["L:Lovis_Wear_Hyd_Health", current]]);
            runRpn("0.5 sp10 0 sp9 " + decode(healthLine[0]), health);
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
    values.set("L:DC3_manifold_gauge_select",0);
    values.set("L:Lovis_Hours_Since_Insp",24.9);
    values.set("L:Lovis_Hours_Since_50Hr_Insp",49.9);
    values.set("L:Lovis_Hours_Since_100Hr_Insp",99.9);
    instrument.Update();
    assert.match(nodes.get("#m2-n1").innerHTML,/INSP:25\/50\/100<br>0.1H REM/);
    values.set("L:Lovis_Hours_Since_50Hr_Insp",50);
    instrument.Update();
    assert.match(nodes.get("#m2-n1").innerHTML,/<br>DUE$/);
    values.set("L:Lovis_Hours_Since_50Hr_Insp",NaN);
    instrument.Update();
    assert.match(nodes.get("#m2-n1").innerHTML,/<br>N\/A$/);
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

test("oil burn follows RPM curve, running minimum, wear thresholds and combustion", () => {
    for (const [rpm, health, rate] of [
        [0, 100, 0.1], [800, 100, 0.1], [2050, 100, 0.5],
        [2550, 100, 0.5 * (2550 / 2050) ** 2.2],
        [2700, 100, 0.5 * (2700 / 2050) ** 2.2],
        [2050, 50.01, 0.5], [2050, 50, 0.75],
        [2050, 25.01, 0.75], [2050, 25, 1], [800, 25, 0.2]
    ]) {
        const { values, instrument } = fixture();
        values.set("A:GENERAL ENG COMBUSTION:1", 1);
        values.set("A:GENERAL ENG RPM:1", rpm);
        values.set("L:Lovis_Wear_Eng1_Health", health);
        const otherOil = values.get("L:Lovis_Eng2_Oil_Gal");
        instrument.evaluateWearAndBathtub(3);
        assert.ok(Math.abs(values.get("L:Lovis_Eng1_Oil_Gal") - (29 - rate / 1200)) < 1e-8,
            `rpm=${rpm}, health=${health}`);
        assert.equal(values.get("L:Lovis_Eng2_Oil_Gal"), otherOil);
        const stoppedOil = values.get("L:Lovis_Eng1_Oil_Gal");
        values.set("A:GENERAL ENG COMBUSTION:1", 0);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get("L:Lovis_Eng1_Oil_Gal"), stoppedOil);
    }
    for (const rpm of [-1, NaN]) {
        const { values, instrument } = fixture();
        values.set("A:GENERAL ENG COMBUSTION:1", 1);
        const get = instrument._automaticOwner.get;
        instrument._automaticOwner.get = name => name === "GENERAL ENG RPM:1" ? rpm : get(name);
        assert.throws(() => instrument.evaluateWearAndBathtub(3), /invalid_oil_burn_rpm/);
    }
});

test("takeoff RPM tolerance does not wear props or clear existing squawks", () => {
    for (const rpm of [2700, 2713, 2729, 2750]) {
        const { values, instrument } = fixture();
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG RPM:${engine}`, rpm);
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        }
        values.set("L:Lovis_Fault_Eng1", 1);
        for (let seconds = 0; seconds < 600; seconds += 3) instrument.evaluateWearAndBathtub(3);
        for (const engine of [1, 2]) {
            assert.equal(values.get(`L:Lovis_Wear_Prop${engine}_Health`), 100);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, engine === 1 ? 1 : 0);
        }
        assert.ok(!instrument.eventLog.some(entry => /PROP[12]_RPM/.test(entry)));
    }
});

test("prop overspeed allows a brief excursion above the tolerance and charges only excess time", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const other = engine === 1 ? 2 : 1;
        values.set(`A:GENERAL ENG RPM:${engine}`, 2751);
        instrument.evaluateWearAndBathtub(29);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2750);
        instrument.evaluateWearAndBathtub(1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2751);
        instrument.evaluateWearAndBathtub(30);
        assert.equal(values.get(`L:Lovis_Wear_Prop${engine}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, 0);
        instrument.evaluateWearAndBathtub(3);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Prop${engine}_Health`) - 99.76) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Wear_Prop${other}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${other}`) || 0, 0);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`PROP${engine}_RPM:2751`)));
    }
});

test("sustained overspeed can damage a severely worn propeller governor", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set(`L:Lovis_Wear_Prop${engine}_Health`, 10);
        instrument.updatePropOverspeedWear(engine, 2751, 30);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 0);
        instrument.updatePropOverspeedWear(engine, 2751, 1);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 129, 129);
        assert.equal(values.get(`L:Lovis_Fault_Eng${3 - engine}`), 0);
        assert.ok(instrument.eventLog.some(entry => entry.includes("GOVERNOR RUNAWAY")));
        const count = instrument.eventLog.length;
        instrument.updatePropOverspeedWear(engine, 2751, 1);
        assert.equal(instrument.eventLog.length, count);
    }
});

test("HIGH blower at its climb rating does not cause altitude-based detonation wear", () => {
    for (const engine of [1, 2]) {
        for (const altitude of [0, 6499, 6500]) {
            const { values, instrument } = fixture();
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:GENERAL ENG RPM:${engine}`, 2550);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 40);
            values.set(`L:C47_supercharger_eng${engine}`, 1);
            values.set("A:INDICATED ALTITUDE", altitude);
            values.set(`A:ENG OIL TEMPERATURE:${engine}`, 70);
            instrument.evaluateWearAndBathtub(30);
            assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - (100 - 0.08 / 120)) < 1e-8);
            assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, 0);
            assert.ok(!instrument.eventLog.some(entry => entry.includes("BLOWER_DET")));
        }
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

test("Auto Lean idle prevents fouling without clearing it, and severe fouling is not cleared", () => {
    for (const engine of [1, 2]) for (const rpm of [900, 1700, 2000]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 50);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        values.set(`A:GENERAL ENG RPM:${engine}`, rpm);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        instrument.updateRichIdleFouling(engine, true, true, rpm, 0.5, 100, 600);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
    }
});

test("minor Auto Lean ground run-up gradually clears only the selected engine after a sustained warm run", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 35);
        values.set(`L:Lovis_Plug_Foul_${3 - engine}`, 40);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        const run = dt => instrument.updateGroundPlugCleanout(engine, true, true, 1700, 0.5, 17, 120, 40, dt);
        run(30);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 35);
        run(10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 32);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        run(20);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 26);
        run(10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 23);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        run(100);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 0);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${3 - engine}`), 40);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine} MINOR PLUG CLEANOUT COMPLETED`)));
    }
});

test("the maintenance update applies Auto Lean minor cleanout during a qualifying run-up", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:SIM ON GROUND", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    values.set("A:GENERAL ENG RPM:2", 1700);
    values.set("A:RECIP ENG MANIFOLD PRESSURE:2", 17);
    values.set("L:DUCKWORKS_MIXTURE2_SET", 0.5);
    values.set("L:Lovis_Plug_Foul_2", 30);
    instrument.evaluateWearAndBathtub(30);
    assert.equal(values.get("L:Lovis_Plug_Foul_2"), 30);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Plug_Foul_2"), 27);
});

test("normal warm running gradually clears minor fouling without affecting the other engine", () => {
    for (const engine of [1, 2]) for (const ground of [true, false]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 30);
        values.set(`L:Lovis_Plug_Foul_${3 - engine}`, 40);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        const run = dt => instrument.updateGroundPlugCleanout(engine, true, ground, 1800, 0.9, 20, 180, 60, dt);
        run(40);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 26);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        run(10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 25);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        run(10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 24);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${3 - engine}`), 40);
    }
});

test("normal warm running does not clear heavy fouling or bypass operating guards", () => {
    for (const [name, overrides] of [
        ["stopped", {running: false}], ["low RPM", {rpm: 1699}], ["high RPM", {rpm: 2701}],
        ["cold CHT", {cht: 159}], ["hot CHT", {cht: 233}], ["cold oil", {oil: 39}],
        ["cutoff", {mixture: 0.24}], ["lean high pressure", {mixture: 0.5, mp: 28}],
        ["rich high-power ground run", {mixture: 0.9, mp: 28}],
        ["heavy fouling", {foul: 35.01}], ["slew", {slew: 1}], ["paused", {motion: 0}]
    ]) {
        const { values, instrument } = fixture();
        const s = {running: true, rpm: 1800, mixture: 0.9, mp: 20, cht: 180, oil: 60,
            foul: 30, slew: 0, motion: 1, ...overrides};
        values.set("A:MOTION SIMULATION", s.motion);
        values.set("A:IS SLEW ACTIVE", s.slew);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set("A:GENERAL ENG PROPELLER LEVER POSITION:1", 100);
        values.set("L:Lovis_Plug_Foul_1", s.foul);
        instrument.updateGroundPlugCleanout(1, s.running, true, s.rpm, s.mixture, s.mp, s.cht, s.oil, 60);
        assert.equal(values.get("L:Lovis_Plug_Foul_1"), s.foul, name);
    }
});

test("minor Auto Lean cleanout rejects unsafe, interrupted, or severe-fouling runs", () => {
    for (const engine of [1, 2]) {
        for (const [name, overrides] of [
            ["stopped", { running: false }], ["airborne", { ground: false }],
            ["low RPM", { rpm: 1699 }], ["high RPM", { rpm: 2201 }],
            ["below Auto Lean", { mixture: 0.449 }], ["above Auto Lean", { mixture: 0.55 }],
            ["invalid manifold", { mp: 0 }], ["high manifold", { mp: 25.01 }],
            ["cold CHT", { cht: 119 }], ["hot CHT", { cht: 233 }],
            ["cold oil", { oil: 39 }], ["severe fouling", { foul: 35.01 }],
            ["slew", { slew: 1 }]
        ]) {
            const { values, instrument } = fixture();
            const setting = { running: true, ground: true, rpm: 1700, mixture: 0.5, mp: 17,
                cht: 150, oil: 50, foul: 30, slew: 0, ...overrides };
            values.set("A:MOTION SIMULATION", 1);
            values.set(`L:Lovis_Plug_Foul_${engine}`, setting.foul);
            values.set("A:IS SLEW ACTIVE", 0);
            const run = s => instrument.updateGroundPlugCleanout(engine, s.running, s.ground, s.rpm,
                s.mixture, s.mp, s.cht, s.oil, 20);
            run({ ...setting, running: true, ground: true, rpm: 1700, mixture: 0.5, mp: 17, cht: 150, oil: 50 });
            values.set("A:IS SLEW ACTIVE", setting.slew);
            run(setting);
            values.set("A:IS SLEW ACTIVE", 0);
            run({ ...setting, running: true, ground: true, rpm: 1700, mixture: 0.5, mp: 17, cht: 150, oil: 50 });
            assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), setting.foul, name);
        }
    }
});

test("rich ground cleanout clears continuously after warm-up until plugs are clean", () => {
    for (const engine of [1, 2]) for (const pressure of [25, 30])
        for (const mixture of [0.76, 0.845, 0.9]) for (const cleanCht of [145, 150, 232]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:AMBIENT PRESSURE", pressure);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2550);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, mixture);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 50);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 145);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, pressure + 5);
        instrument.evaluateWearAndBathtub(60);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50, "warm-up cannot be skipped");
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, pressure);
        instrument.evaluateWearAndBathtub(1);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, pressure + 5);
        values.set(`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, cleanCht);
        instrument.evaluateWearAndBathtub(10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 35);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        instrument.evaluateWearAndBathtub(6);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 26);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 24.5);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        instrument.evaluateWearAndBathtub(3);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 20);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${3 - engine}`), 0);
        assert.ok(!instrument.eventLog.some(entry => entry.includes(`ENG${engine} PLUG CLEANOUT COMPLETED`)));
        instrument.evaluateWearAndBathtub(20);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 0);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine} PLUG CLEANOUT COMPLETED`)));
        instrument.evaluateWearAndBathtub(60);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 0);
    }
});

test("rich cleanout tolerates bounded sputter-driven manifold fluctuations", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2400);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.9);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 50);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30);
        instrument.evaluateWearAndBathtub(1);
        for (let second = 0; second < 20; second++) {
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, [32.5, 34.2, 37.1, 37.5][second % 4]);
            instrument.evaluateWearAndBathtub(1);
            assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 50 - 1.5 * (second + 1));
        }
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 20);
        instrument.evaluateWearAndBathtub(5);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 12.5);
    }
});

test("interrupted or unsafe rich cleanout does not clear plugs", () => {
    for (const engine of [1, 2]) for (const [name, value] of [
        ["A:IS SLEW ACTIVE", 1], ["A:SIM ON GROUND", 0],
        [`A:GENERAL ENG COMBUSTION:${engine}`, 0],
        [`A:GENERAL ENG RPM:${engine}`, 1699],
        [`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 50],
        [`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.75],
        [`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 144.99],
        [`A:ENG CYLINDER HEAD TEMPERATURE:${engine}`, 233],
        [`A:ENG OIL TEMPERATURE:${engine}`, 39],
        [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 32.49],
        [`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 37.51]
    ]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2550);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.9);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 100);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30);
        instrument.evaluateWearAndBathtub(1);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 35);
        instrument.evaluateWearAndBathtub(19);
        values.set(name, value);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 71.5, name);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 64, 64);
    }
});

test("rich cleanout retains partial progress but pauses outside the target band", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 100);
        const run = (mp, dt) => instrument.updateGroundPlugCleanout(engine, true, true, 2400, 0.9, mp, 180, 50, dt);
        run(30, 1);
        run(35, 10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 85);
        run(32.49, 10);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 85);
        run(35, 20);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 55);
        run(35, 40);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 0);
    }
});

test("rich cleanout stops at zero and clears the fouling fault immediately", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:AMBIENT PRESSURE", 30);
    values.set("A:GENERAL ENG PROPELLER LEVER POSITION:1", 100);
    values.set("L:Lovis_Plug_Foul_1", 5);
    values.set("L:Lovis_Fault_Eng1", 64);
    instrument.updateGroundPlugCleanout(1, true, true, 2400, 0.9, 30, 180, 50, 1);
    instrument.updateGroundPlugCleanout(1, true, true, 2400, 0.9, 35, 180, 50, 10);
    assert.equal(values.get("L:Lovis_Plug_Foul_1"), 0);
    assert.equal(values.get("L:Lovis_Fault_Eng1"), 0);
    assert.equal(instrument.eventLog.filter(entry => entry.includes("ENG1 PLUG CLEANOUT COMPLETED")).length, 1);
});

test("severe fouling can clear continuously without a rich cleanout pass cap", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:AMBIENT PRESSURE", 30);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2550);
        values.set(`A:GENERAL ENG PROPELLER LEVER POSITION:${engine}`, 100);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.9);
        values.set(`L:Lovis_Plug_Foul_${engine}`, 100);
        values.set(`L:Lovis_Fault_Eng${engine}`, 65);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 30);
        instrument.evaluateWearAndBathtub(1);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 35);
        instrument.evaluateWearAndBathtub(30);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 55);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 65);
        instrument.evaluateWearAndBathtub(20);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 25);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`), 1);
        instrument.evaluateWearAndBathtub(20);
        assert.equal(values.get(`L:Lovis_Plug_Foul_${engine}`), 0);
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

test("cold-oil wear applies below 40 C only at high power and with the engine running", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const fault = `L:Lovis_Fault_Eng${engine}`;
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 35);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 39.9);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 0);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 36);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 40);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 0);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 39.9);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 2);
        assert.equal(values.get(`L:Lovis_Fault_Eng${3 - engine}`), 0);
    }
});

test("hot shutdown wear is temperature-scaled, cumulative and charged once per stopped engine", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const health = `L:Lovis_Wear_Eng${engine}_Health`;
        values.set("A:MOTION SIMULATION", 1);
        const update = (running, rpm, cht) => instrument.updateHotShutdownWear(engine, running, true, rpm, cht);
        update(false, 0, 232);
        update(true, 1000, 175);
        update(false, 0, 175);
        assert.equal(values.get(health), 100);
        update(true, 1000, 200);
        update(false, 600, 200);
        assert.equal(values.get(health), 100);
        update(false, 99, 160);
        const oneShutdown = 0.05 * 25 / 57;
        assert.ok(Math.abs(values.get(health) - (100 - oneShutdown)) < 1e-10);
        update(false, 0, 200);
        assert.ok(Math.abs(values.get(health) - (100 - oneShutdown)) < 1e-10);
        assert.equal(values.get(`L:Lovis_Wear_Eng${3 - engine}_Health`), 100);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) || 0, 0);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine}_HOT_SHUTDOWN:200`)));
        values.set("L:Lovis_WearRate_Global", 1);
        update(true, 1000, 240);
        update(false, 0, 240);
        assert.ok(Math.abs(values.get(health) - (100 - oneShutdown - 0.1)) < 1e-10);
    }
});

test("hot shutdown wear ignores combustion interruptions, airborne stops, slew and paused simulation", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const health = `L:Lovis_Wear_Eng${engine}_Health`;
        const update = (running, ground, rpm) => instrument.updateHotShutdownWear(engine, running, ground, rpm, 220);
        values.set("A:MOTION SIMULATION", 1);
        update(true, true, 1000);
        update(false, true, 500);
        update(true, true, 500);
        update(false, false, 0);
        update(false, true, 0);
        update(true, true, 1000);
        values.set("A:IS SLEW ACTIVE", 1);
        update(false, true, 0);
        values.set("A:IS SLEW ACTIVE", 0);
        update(false, true, 0);
        update(true, true, 1000);
        values.set("A:MOTION SIMULATION", 0);
        update(false, true, 0);
        values.set("A:MOTION SIMULATION", 1);
        update(false, true, 0);
        assert.equal(values.get(health), 100);
    }
});

test("normal wear evaluation applies hot shutdown wear after the engine stops", () => {
    const { values, instrument } = fixture();
    values.set("A:MOTION SIMULATION", 1);
    values.set("A:SIM ON GROUND", 1);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    values.set("A:GENERAL ENG RPM:2", 1000);
    values.set("A:ENG CYLINDER HEAD TEMPERATURE:2", 200);
    instrument.evaluateWearAndBathtub(3);
    const before = values.get("L:Lovis_Wear_Eng2_Health");
    values.set("A:GENERAL ENG COMBUSTION:2", 0);
    values.set("A:GENERAL ENG RPM:2", 500);
    instrument.evaluateWearAndBathtub(3);
    assert.equal(values.get("L:Lovis_Wear_Eng2_Health"), before);
    values.set("A:GENERAL ENG RPM:2", 0);
    values.set("A:ENG CYLINDER HEAD TEMPERATURE:2", 180);
    instrument.evaluateWearAndBathtub(3);
    assert.ok(Math.abs(values.get("L:Lovis_Wear_Eng2_Health") - (before - 0.05 * 25 / 57)) < 1e-10);
    assert.equal(values.get("L:Lovis_Wear_Eng1_Health"), 100);
});

test("cold takeoff wear is gradual, delayed, and limited to the affected engine", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const update = (running, ground, ias, rpm, oil, mp, dt) =>
            instrument.updateColdTakeoffWear(engine, running, ground, ias, rpm, oil, mp, dt);
        for (const args of [
            [true, true, 30, 2400, 50, 36, 20],
            [true, false, 100, 2250, 50, 36, 20],
            [true, false, 100, 2400, 60, 36, 20],
            [true, false, 100, 2400, 39.9, 36, 20],
            [true, false, 100, 2400, 50, 35, 20],
            [false, false, 100, 2400, 50, 36, 20]
        ]) update(...args);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 100);
        update(true, true, 31, 2400, 50, 36, 10);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 100);
        update(true, true, 31, 2400, 50, 36, 1);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - 99.99) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 2, 2);
        assert.equal(values.get(`L:Lovis_Wear_Eng${3 - engine}_Health`), 100);
        update(true, false, 100, 2400, 60, 36, 1);
        update(true, false, 100, 2400, 50, 36, 10);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - 99.99) < 1e-8);
        for (const [oil, rate] of [[40, 0.02], [59.9, 0.0001]]) {
            const boundary = fixture();
            boundary.values.set("L:Lovis_WearRate_Global", 1);
            boundary.instrument.updateColdTakeoffWear(engine, true, false, 100, 2400, oil, 36, 11);
            assert.ok(Math.abs(boundary.values.get(`L:Lovis_Wear_Eng${engine}_Health`) -
                (100 - 2 * rate)) < 1e-8);
        }
    }
});

test("high-power AUTO LEAN wear has a cruise margin and resets its exposure", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const update = (running, rpm, mixture, mp, dt) =>
            instrument.updateLeanHighPowerWear(engine, running, rpm, mixture, mp, dt);
        for (const args of [
            [true, 2400, 0.5, 31.5, 60], [true, 1700, 0.5, 36, 60],
            [true, 2400, 0.85, 36, 60], [true, 2400, 0.09, 36, 60],
            [false, 2400, 0.5, 36, 60]
        ]) update(...args);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 100);
        update(true, 2400, 0.5, 36, 30);
        assert.equal(values.get(`L:Lovis_Wear_Eng${engine}_Health`), 100);
        update(true, 2400, 0.75, 36, 1);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - 99.99) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 4, 4);
        assert.equal(values.get(`L:Lovis_Wear_Eng${3 - engine}_Health`), 100);
        update(true, 2400, 0.85, 36, 1);
        update(true, 2400, 0.5, 36, 30);
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - 99.99) < 1e-8);
    }
});

test("normal wear evaluation applies both approved engine-use consequences", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        values.set("A:MOTION SIMULATION", 1);
        values.set("A:SIM ON GROUND", 1);
        values.set("A:AIRSPEED INDICATED", 31);
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG RPM:${engine}`, 2400);
        values.set(`A:ENG OIL TEMPERATURE:${engine}`, 50);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 36);
        values.set(`L:DUCKWORKS_MIXTURE${engine}_SET`, 0.5);
        instrument.evaluateWearAndBathtub(31);
        const expected = 100 - 0.01 * 21 - 0.01 - 0.08 * 31 / 3600;
        assert.ok(Math.abs(values.get(`L:Lovis_Wear_Eng${engine}_Health`) - expected) < 1e-8);
        assert.equal(values.get(`L:Lovis_Fault_Eng${engine}`) & 6, 6);
        assert.equal(values.get(`L:Lovis_Fault_Eng${3 - engine}`), 0);
    }
});

test("hot-oil wear allows a short excursion, resets on cooling or shutdown, and detects over 100 C", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const temp = `A:ENG OIL TEMPERATURE:${engine}`;
        const combustion = `A:GENERAL ENG COMBUSTION:${engine}`;
        const fault = `L:Lovis_Fault_Eng${engine}`;
        values.set(combustion, 1);
        values.set(temp, 100);
        instrument.evaluateWearAndBathtub(300);
        assert.equal(values.get(fault), 0);
        values.set(temp, 95);
        instrument.evaluateWearAndBathtub(1);
        values.set(temp, 96);
        instrument.evaluateWearAndBathtub(300);
        assert.equal(values.get(fault), 0);
        values.set(combustion, 0);
        instrument.evaluateWearAndBathtub(1);
        values.set(combustion, 1);
        instrument.evaluateWearAndBathtub(300);
        assert.equal(values.get(fault), 0);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 2);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine}_OIL_TEMP:96`)));
        assert.equal(values.get(`L:Lovis_Fault_Eng${3 - engine}`), 0);

        const hot = fixture();
        hot.values.set(combustion, 1);
        hot.values.set(temp, 100.1);
        hot.instrument.evaluateWearAndBathtub(1);
        assert.equal(hot.values.get(fault), 2);

        const crossing = fixture();
        crossing.values.set(combustion, 1);
        crossing.values.set(temp, 96);
        crossing.instrument.evaluateWearAndBathtub(301);
        const health = crossing.values.get(`L:Lovis_Wear_Eng${engine}_Health`);
        assert.ok(Math.abs(health - (100 - 0.04 - 0.08 * 301 / 3600)) < 1e-8,
            "Only the time after the five-minute allowance causes hot-oil wear");
    }
});

test("carb-temperature wear follows measured temperature at high power, not heat lever position", () => {
    for (const engine of [1, 2]) {
        const { values, instrument } = fixture();
        const fault = `L:Lovis_Fault_Eng${engine}`;
        const temp = `A:RECIP CARBURETOR TEMPERATURE:${engine}`;
        const mp = `A:RECIP ENG MANIFOLD PRESSURE:${engine}`;
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:GENERAL ENG ANTI ICE POSITION:${engine}`, 100);
        values.set(mp, 33);
        values.set(temp, 40);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 0);
        values.set(temp, 41);
        values.set(mp, 32);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 0);
        values.set(`A:GENERAL ENG ANTI ICE POSITION:${engine}`, 0);
        values.set(mp, 33);
        instrument.evaluateWearAndBathtub(1);
        assert.equal(values.get(fault), 2);
        assert.ok(instrument.eventLog.some(entry => entry.includes(`ENG${engine}_CARB_TEMP:41`)));
        assert.equal(values.get(`L:Lovis_Fault_Eng${3 - engine}`), 0);
    }
});

test("carb icing does not accrete in very cold carburetor air", () => {
    for (const [carb, expected] of [[-19.4, 0], [-10, 0], [-7.5, 2.25], [-5, 4.5], [0, 4.5]]) {
        const { values, instrument } = fixture();
        values.set("A:AMBIENT TEMPERATURE", -17);
        values.set("A:AMBIENT PRECIP STATE", 8);
        values.set("A:AMBIENT IN CLOUD", 1);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 12);
            values.set(`A:RECIP CARBURETOR TEMPERATURE:${engine}`, carb);
        }
        instrument.evaluateWearAndBathtub(10);
        for (const engine of [1, 2]) {
            assert.ok(Math.abs(values.get(`L:Lovis_Carb_Ice_${engine}`) - expected) < 1e-9,
                `engine ${engine}, carburetor ${carb} C`);
        }
    }
});

test("carb icing distinguishes dry precipitation state from rain, snow, and cloud", () => {
    for (const [precip, cloud, visibility, expected] of [
        [0, 0, 0, 0],
        [2, 0, 20000, 0],
        [2, 0, 3000, 2],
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
        values.set("A:AMBIENT VISIBILITY", visibility);
        for (const engine of [1, 2]) {
            values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
            values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        }
        instrument.evaluateWearAndBathtub(10);
        for (const engine of [1, 2]) {
            assert.equal(values.get(`L:Lovis_Carb_Ice_${engine}`), expected,
                `engine ${engine}, precipitation ${precip}, cloud ${cloud}, visibility ${visibility}`);
        }
    }
});

test("humidity is estimated from weather because MSFS has no relative-humidity SimVar", () => {
    const { values, instrument } = fixture();
    values.set("A:AMBIENT RELATIVE HUMIDITY", 0);
    for (const [cloud, precip, visibility, expected] of [
        [0, 2, 0, 60], [0, 2, 20000, 60], [0, 2, 8000, 75], [0, 2, 3000, 90], [0, 2, 500, 100],
        [1, 2, 20000, 100], [0, 8, 138600, 100], [0, 4, 138600, 100]
    ]) {
        values.set("A:AMBIENT IN CLOUD", cloud);
        values.set("A:AMBIENT PRECIP STATE", precip);
        values.set("A:AMBIENT VISIBILITY", visibility);
        assert.equal(instrument.estimatedHumidity(), expected, `cloud ${cloud}, precip ${precip}, vis ${visibility}`);
    }
    // Live 2026-12-08 ramp: -17 C, in cloud, snowing, parked cold: frost must seed and be published.
    const ramp = fixture();
    for (const [name, value] of [["AMBIENT TEMPERATURE", -17], ["AMBIENT IN CLOUD", 1], ["AMBIENT PRECIP STATE", 8],
        ["AMBIENT VISIBILITY", 138600], ["SIM ON GROUND", 1]]) ramp.values.set("A:" + name, value);
    ramp.instrument.evaluateWearAndBathtub(1);
    assert.equal(ramp.values.get("L:Lovis_Humidity_Est"), 100);
    assert.ok(ramp.values.get("L:Lovis_Airframe_Frost") >= 60);
});

test("dry conditions preserve existing ice while carb heat clears a running engine", () => {
    const { values, instrument } = fixture();
    values.set("A:AMBIENT TEMPERATURE", 15);
    values.set("A:AMBIENT PRECIP STATE", 2);
    for (const engine of [1, 2]) {
        values.set(`L:Lovis_Carb_Ice_${engine}`, 50);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        values.set(`A:RECIP CARBURETOR TEMPERATURE:${engine}`, 30);
        values.set(`A:GENERAL ENG ANTI ICE POSITION:${engine}`, 100);
    }
    values.set("A:GENERAL ENG COMBUSTION:1", 1);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 25);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 50);

    values.set("A:GENERAL ENG ANTI ICE POSITION:1", 0);
    values.set("A:GENERAL ENG ANTI ICE POSITION:2", 0);
    values.set("A:RECIP CARBURETOR TEMPERATURE:1", 10);
    values.set("A:RECIP CARBURETOR TEMPERATURE:2", 10);
    values.set("A:GENERAL ENG COMBUSTION:2", 1);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 25);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 50);
});

test("carb ice depends on measured temperature and moisture, not lever position alone", () => {
    const { values, instrument } = fixture();
    values.set("A:AMBIENT TEMPERATURE", 25);
    values.set("A:AMBIENT IN CLOUD", 1);
    for (const engine of [1, 2]) {
        values.set(`A:GENERAL ENG COMBUSTION:${engine}`, 1);
        values.set(`A:RECIP ENG MANIFOLD PRESSURE:${engine}`, 20);
        values.set(`L:Lovis_Carb_Ice_${engine}`, 50);
    }
    values.set("A:GENERAL ENG ANTI ICE POSITION:1", 100);
    values.set("A:RECIP CARBURETOR TEMPERATURE:1", 5);
    values.set("A:RECIP CARBURETOR TEMPERATURE:2", 22.5);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 54.5);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 37.5);
    values.set("A:RECIP CARBURETOR TEMPERATURE:1", 15);
    values.set("A:RECIP CARBURETOR TEMPERATURE:2", 30);
    values.set("A:GENERAL ENG COMBUSTION:2", 0);
    instrument.evaluateWearAndBathtub(10);
    assert.equal(values.get("L:Lovis_Carb_Ice_1"), 59);
    assert.equal(values.get("L:Lovis_Carb_Ice_2"), 37.5);
});
