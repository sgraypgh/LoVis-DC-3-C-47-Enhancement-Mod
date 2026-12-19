const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { parse: parseStrictRpn, Machine: StrictRpnMachine } =
    require("../src/maintenance/LovisXmlMaintenanceBarrier20261121-rpn.cjs");
const metadata = require("../src/maintenance/programs-template.json").metadata;

const source = fs.readFileSync(process.env.LOVIS_EFB_TEST_BUNDLE || path.join(__dirname, "..", "html_ui", "efb_ui", "efb_apps",
    "LovisDC3Logbook", "LovisDC3Logbook.js"), "utf8");

test("generated EFB script avoids the object-spread syntax rejected by Coherent", () => {
    assert.equal(/\{\s*\.\.\./.test(source), false, "Generated EFB script contains object spread");
});

test("EFB icon points to the flattened logo image", () => {
    const icon = fixture().app.icon;
    assert.match(icon, /\/Assets\/app-icon-logo-large\.png$/);
    const image = fs.readFileSync(path.join(__dirname, "..", "html_ui", "efb_ui", "efb_apps",
        "LovisDC3Logbook", "Assets", "app-icon-logo-large.png"));
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(image.readUInt32BE(16), 256);
    assert.equal(image.readUInt32BE(20), 256);
});

test("hydraulic diagnostics identify shimmy as an audio cue without claiming physical oscillation", () => {
    const f=fixture();
    f.values.set("L:Lovis_Tailwheel_Shimmy_Status",6);
    f.values.set("L:Lovis_Tailwheel_Shimmy_Intensity",42);
    f.values.set("L:Lovis_Tire_Tail_Psi",35);
    f.page.selectDiagnosticsSystem("hydraulic");
    f.page.refreshDiagnostics();
    const body=f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body,/Tailwheel shimmy cue \(sound only\)/);
    assert.match(body,/RATTLE CUE ACTIVE/);
    assert.match(body,/42\.0%/);
    assert.match(body,/35\.0 PSI/);
    assert.equal(f.writes.length,0);
});

test("physical shimmy requires parked confirmation, expires and can be disabled while moving",async()=>{
    const f=fixture(true,{setSimVar([name,_unit,value],values){values.set(name,value);}});
    for(const [name,value] of [["TITLE","LoVis DC-3 Classic"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1],["L:Lovis_Preheat_Classic",1],
        ["L:Lovis_Tailwheel_Shimmy_Physical_Available",1]])
        f.values.set(name,value);
    f.page.ownerReceipt.title="LoVis DC-3 Classic";
    f.page.onAfterRender();
    await f.page.requestPhysicalShimmy();
    assert.ok(f.page.shimmyConfirmation);
    assert.equal(f.writes.filter(w=>w[0]==="L:Lovis_Tailwheel_Shimmy_Physical_Enabled").length,0);
    f.page.shimmyConfirmation.expires=Date.now()-1;
    f.page.refresh();
    assert.equal(f.page.shimmyConfirmation,null);
    await f.page.requestPhysicalShimmy();
    f.values.set("GROUND VELOCITY",1);f.page.refresh();
    assert.equal(f.page.shimmyConfirmation,null);
    await f.page.requestPhysicalShimmy();
    assert.equal(f.writes.filter(w=>w[0]==="L:Lovis_Tailwheel_Shimmy_Physical_Enabled").length,0);
    f.values.set("GROUND VELOCITY",0);
    await f.page.requestPhysicalShimmy();
    f.values.set("TITLE","LoVis DC-3 Retrofit");f.page.refresh();
    assert.equal(f.page.shimmyConfirmation,null);
    f.values.set("TITLE","LoVis DC-3 Classic");
    await f.page.requestPhysicalShimmy();
    await f.page.requestPhysicalShimmy();
    assert.equal(f.values.get("L:Lovis_Tailwheel_Shimmy_Physical_Enabled"),1);
    f.values.set("GROUND VELOCITY",10);f.values.set("SIM ON GROUND",0);
    await f.page.requestPhysicalShimmy();
    assert.equal(f.values.get("L:Lovis_Tailwheel_Shimmy_Physical_Enabled"),0);
    assert.deepEqual(f.writes.filter(w=>w[0]==="L:Lovis_Tailwheel_Shimmy_Physical_Enabled"),
        [["L:Lovis_Tailwheel_Shimmy_Physical_Enabled","number",1],["L:Lovis_Tailwheel_Shimmy_Physical_Enabled","number",0]]);
});

test("physical shimmy does not claim success for an unacknowledged setting",async()=>{
    const f=fixture();
    for(const [name,value] of [["TITLE","LoVis DC-3 Classic"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1],["L:Lovis_Preheat_Classic",1],
        ["L:Lovis_Tailwheel_Shimmy_Physical_Available",1]])
        f.values.set(name,value);
    f.page.ownerReceipt.title="LoVis DC-3 Classic";
    await f.page.requestPhysicalShimmy();await f.page.requestPhysicalShimmy();
    assert.ok(f.page.shimmyAwaiting);
    f.page.shimmyAwaiting.expires=Date.now()-1;f.page.refresh();
    assert.match(f.page.shimmyStatus,/NOT ACKNOWLEDGED/);
    assert.equal(f.writes.filter(w=>w[0]==="L:Lovis_Tailwheel_Shimmy_Physical_Enabled").length,1);
});

test("physical shimmy cannot be enabled without a native frame callback",async()=>{
    const f=fixture();
    for(const [name,value] of [["TITLE","LoVis DC-3 Classic"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1],["L:Lovis_Preheat_Classic",1],
        ["L:Lovis_Tailwheel_Shimmy_Physical_Available",0]])f.values.set(name,value);
    f.page.ownerReceipt.title="LoVis DC-3 Classic";
    await f.page.requestPhysicalShimmy();
    assert.match(f.page.shimmyStatus,/FRAME CALLBACK UNAVAILABLE/);
    assert.equal(f.writes.filter(w=>w[0]==="L:Lovis_Tailwheel_Shimmy_Physical_Enabled").length,0);
    f.values.set("L:Lovis_Tailwheel_Shimmy_Physical_Failure",17);
    f.page.onAfterRender();f.page.refresh();
    assert.match(f.root.querySelector("#shimmy-physical-status").textContent,/NATIVE ERROR 17/);
});

test("optional test diagnostics work while airborne and remain off by default", () => {
    const f = fixture();
    f.values.set("SIM ON GROUND", 0);
    f.values.set("GENERAL ENG COMBUSTION:1", 1);
    f.values.set("GENERAL ENG RPM:1", 1500);
    f.values.set("ENG OIL PRESSURE:1", 15);
    f.values.set("TITLE", "LoVis DC-3 Classic");
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    f.page.onAfterRender();
    assert.equal(f.root.querySelector("#test-alerts-banner").hidden, true);
    f.page.testAlertsEnabled = true;
    f.page.refresh();
    assert.match(f.root.querySelector("#test-alerts-banner").textContent, /ENG 1 LOW OIL PRESSURE/);
    f.values.set("L:Lovis_Persistence_Ready", 0);
    f.page.refresh();
    assert.equal(f.root.querySelector("#test-alerts-banner").hidden, true);
});

test("wear choices open and select without writing until explicitly applied", async () => {
    const f = fixture();
    for (const [name, value] of [["TITLE", "LoVis DC-3 Classic"], ["SIM ON GROUND", 1],
        ["BRAKE PARKING INDICATOR", 1], ["MOTION SIMULATION", 1]])
        f.values.set(name, value);
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    for (const id of ["wear-group", "wear-rate", "wear-preset"])
        f.root.querySelector("#" + id + "-menu").hidden = true;
    f.page.onAfterRender();
    const group = f.root.querySelector("#wear-group-trigger");
    group.onclick();
    assert.equal(f.root.querySelector("#wear-group-menu").hidden, false);
    assert.equal(group.attributes["aria-expanded"], "true");
    f.root.querySelector("#wear-group-option-1").onclick();
    assert.equal(f.root.querySelector("#wear-group").value, "1");
    assert.equal(group.textContent, "ENGINES");
    assert.equal(f.root.querySelector("#wear-group-menu").hidden, true);
    f.root.querySelector("#wear-rate-trigger").onclick();
    f.root.querySelector("#wear-rate-option-2").onclick();
    assert.equal(f.root.querySelector("#wear-rate").value, "2");
    assert.equal(f.writes.filter(write => write[0].startsWith("L:Lovis_Cmd_Wear_")).length, 0);
    await f.page.requestWearChange("Wear_Settings");
    assert.deepEqual(f.writes.filter(write => write[0] === "L:Lovis_Cmd_Wear_Settings"),
        [["L:Lovis_Cmd_Wear_Settings", "number", 8]]);
});

test("choosing a different wear preset cancels an outstanding confirmation", async () => {
    const f = fixture();
    for (const [name, value] of [["TITLE", "LoVis DC-3 Classic"], ["SIM ON GROUND", 1],
        ["BRAKE PARKING INDICATOR", 1], ["MOTION SIMULATION", 1]])
        f.values.set(name, value);
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    f.root.querySelector("#wear-preset").value = "101";
    f.page.onAfterRender();
    await f.page.requestWearChange("Wear_Preset");
    assert.ok(f.page.wearConfirmation);
    f.root.querySelector("#wear-preset-option-102").onclick();
    assert.equal(f.page.wearConfirmation, null);
    assert.equal(f.root.querySelector("#wear-preset").value, "102");
    assert.equal(f.writes.filter(write => write[0] === "L:Lovis_Cmd_Wear_Preset").length, 0);
});

test("condition preset needs confirmation and cancels if parking safety is lost", async () => {
    const f = fixture();
    for (const [name, value] of [["TITLE", "LoVis DC-3 Classic"], ["SIM ON GROUND", 1],
        ["BRAKE PARKING INDICATOR", 1], ["MOTION SIMULATION", 1]])
        f.values.set(name, value);
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    f.page.onAfterRender();
    f.root.querySelector("#wear-preset").value = "102";
    assert.equal(f.values.get("L:Lovis_Persistence_Ready"), 2);
    assert.equal(f.page.readServiceNumber("L:Lovis_Persistence_Ready"), 2);
    assert.equal(f.page.maintenanceStatus(), "ready");
    assert.equal(f.page.preheatReady(), true);
    assert.equal(f.page.inspectionReady(), true);
    await f.page.requestWearChange("Wear_Preset");
    assert.ok(f.page.wearConfirmation, f.page.wearStatus);
    assert.equal(f.writes.filter(write => write[0] === "L:Lovis_Cmd_Wear_Preset").length, 0);
    f.values.set("BRAKE PARKING INDICATOR", 0);
    f.page.refresh();
    f.values.set("BRAKE PARKING INDICATOR", 1);
    await f.page.requestWearChange("Wear_Preset");
    assert.ok(f.page.wearConfirmation, f.page.wearStatus);
    assert.equal(f.writes.filter(write => write[0] === "L:Lovis_Cmd_Wear_Preset").length, 0);
    await f.page.requestWearChange("Wear_Preset");
    assert.deepEqual(f.writes.filter(write => write[0] === "L:Lovis_Cmd_Wear_Preset"),
        [["L:Lovis_Cmd_Wear_Preset", "number", 102]]);
});

function fixture(withSimVar = true, options = {}) {
    const values = new Map([["L:Lovis_Persistence_Ready", 2]]);
    const errors = [];
    const reads = [];
    const writes = [];
    const copies = [];
    const nodes = new Map();
    const facilityHandlers = new Map();
    const makeNode = () => ({
        textContent: "", innerHTML: "", value: "", className: "", style: {},
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        focus() { this.focused = true; },
        classList: { add() {}, remove() {}, toggle() {} }
    });
    const tabs = ["tab-service", "tab-flight", "tab-shop", "tab-settings", "tab-dispatch"].map(tab => ({
        ...makeNode(), dataset: { tab }
    }));
    const systems = ["engine", "electrical", "hydraulic", "fuel", "avionics", "icing", "weight", "oxygen"].map(system => ({
        ...makeNode(), dataset: { system }
    }));
    const avionicsSystems = ["avionics", "sperry"].map(system => ({
        ...makeNode(), dataset: { system }
    }));
    const root = {
        ...makeNode(),
        addEventListener(_name, listener) { this.clickListener = listener; },
        querySelector(selector) {
            if (!nodes.has(selector)) nodes.set(selector, makeNode());
            return nodes.get(selector);
        },
        querySelectorAll(selector) {
            if (selector === ".lovis-tab-btn") return tabs;
            if (selector === ".lovis-system-btn") return systems;
            if (selector === ".lovis-avionics-btn") return avionicsSystems;
            return [...tabs, ...tabs.map(tab => this.querySelector("#" + tab.dataset.tab))];
        }
    };
    let appClass;
    let interval;
    let cleared;
    let copyInput;
    const storage = options.storage || new Map();
    const context = {
        window: {
            msfssdk: {
                DisplayComponent: class { onAfterRender() {} },
                FSComponent: {
                    createRef: () => ({ instance: root, getOrDefault: () => root }),
                    buildComponent: (type, props, ...children) => ({ type, props, children })
                },
                Subject: { create: value => value }
            },
            EFB_API: { use: app => { appClass = app; } },
            fetch: options.fetch || (() => Promise.reject(new Error("not_found"))),
            localStorage: {
                getItem: key => storage.has(key) ? storage.get(key) : null,
                setItem: (key, value) => storage.set(key, value)
            }
        },
        setInterval: callback => { interval = callback; return 42; },
        clearInterval: id => { cleared = id; },
        setTimeout: options.immediateTimeout ? callback => { callback(); return 1; } : setTimeout,
        clearTimeout,
        console: { error: (...args) => errors.push(args) },
        navigator: options.legacyClipboard ? {} : { clipboard: options.clipboard || { writeText: async text => { copies.push(text); } } },
        document: {
            createElement: () => ({ value: "", style: {}, setAttribute() {}, focus() {}, select() {} }),
            body: { appendChild: input => { copyInput = input; }, removeChild: () => { copyInput = null; } },
            execCommand: command => {
                assert.equal(command, "copy");
                if (options.refuseLegacyClipboard) return false;
                copies.push(copyInput.value);
                return true;
            }
        }
    };
    if (options.facilityApi) {
        context.window.RegisterViewListener = (name, callback) => {
            assert.equal(name, "JS_LISTENER_FACILITY");
            const listener = { on: (event, handler) => facilityHandlers.set(event, handler) };
            Promise.resolve().then(callback);
            return listener;
        };
        context.window.Coherent = { call: (...args) => options.facilityApi(...args, facilityHandlers) };
    }
    if (options.translate) context.window.Utils = { Translate: options.translate };
    if (withSimVar) {
        context.SimVar = {
            GetSimVarValue(name) {
                reads.push(name);
                const value = values.has(name) ? values.get(name) : 0;
                if (value instanceof Error) throw value;
                return value;
            },
            SetSimVarValue: (...args) => {
                if (options.failWrite) throw new Error("write_refused");
                writes.push(args);
                return options.setSimVar ? options.setSimVar(args, values, writes) : undefined;
            }
        };
        context.window.SimVar = context.SimVar;
    }
    vm.runInNewContext((options.missingFlatMap ? "Array.prototype.flatMap = undefined;\n" : "") +
        (options.missingFromEntries ? "Object.fromEntries = undefined;\n" : "") + source, context);
    if (options.missingOwnerReader) {
        context.window.LovisAutomaticOwnerBrowser20261122 = null;
    } else if (withSimVar) {
        context.window.LovisAutomaticOwnerBrowser20261122 = {
            readSimVar: (name, unit) => {
                if (options.readSimVar) return options.readSimVar(name, unit, values, reads);
                reads.push(name);
                const value = values.has(name) ? values.get(name) : 0;
                if (value instanceof Error) throw value;
                return value;
            }
        };
    }
    const app = new appClass();
    const element = app.render();
    const page = new element.type(element.props);
    page.refreshOwnerLog = () => {};
    page.ownerReceipt = withSimVar ? { status: "log_read", title: 0, state: { log: [] } } : null;
    return { app, page, root, tabs, systems, avionicsSystems, values, reads, writes, copies, errors, storage, facilityHandlers, tick: () => interval(), cleared: () => cleared };
}

function parkingPage(options={}) {
    const f=fixture(true,options);
    const savedAt=Date.now()-1000;
    for(const [name,value] of [["TITLE","LoVis parking test"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1],["GEAR LEFT POSITION",100],
        ["GEAR RIGHT POSITION",100],["L:Lovis_Parking_HasSaved",1],
        ["L:Lovis_Parking_StampHi",Math.floor(savedAt/1000000)],
        ["L:Lovis_Parking_StampLo",savedAt%1000000],["L:Lovis_Parking_Latitude",40],
        ["L:Lovis_Parking_Longitude",-80],["L:Lovis_Parking_Heading",359],
        ["L:Lovis_Parking_Receipt",0],["L:Lovis_Parking_Status",1]])f.values.set(name,value);
    f.page.ownerReceipt.title=f.values.get("TITLE");
    f.page.onAfterRender();
    assert.equal(f.page.parkingReady(),true,"parking fixture must be safely parked");
    const snapshot=f.page.parkingSnapshot();
    assert.ok(snapshot,"parking fixture must publish a saved destination");
    assert.equal(snapshot.Stamp,savedAt,"split timestamp must reconstruct exactly");
    return f;
}

function failureTestPage(options = {}) {
    const f = fixture(true, {
        ...options,
        setSimVar: options.setSimVar || (([name, _unit, value], values) => values.set(name, value))
    });
    for (const [name, value] of [["TITLE", "LoVis DC-3 Classic"], ["SIM ON GROUND", 1],
        ["BRAKE PARKING INDICATOR", 1], ["IS SLEW ACTIVE", 0], ["GROUND VELOCITY", 0],
        ["MOTION SIMULATION", 1]])
        f.values.set(name, value);
    f.page.ownerReceipt.title = f.values.get("TITLE");
    f.page.onAfterRender();
    return f;
}

test("ground tire blowout requires confirmation and reports the owner receipt", async () => {
    const f=failureTestPage();
    f.values.set("L:Lovis_FaultEffects_Tires_Enabled",1);
    await f.page.requestGroundTireBlow();
    assert.equal(f.writes.filter(write=>write[0]==="L:Lovis_Cmd_Test_Left_Tire_Blow").length,0);
    f.values.set("GROUND VELOCITY",1);
    await f.page.requestGroundTireBlow();
    assert.equal(f.writes.filter(write=>write[0]==="L:Lovis_Cmd_Test_Left_Tire_Blow").length,0);
    f.values.set("GROUND VELOCITY",0);
    await f.page.requestGroundTireBlow();
    await f.page.requestGroundTireBlow();
    assert.equal(f.values.get("L:Lovis_Cmd_Test_Left_Tire_Blow"),1);
    f.values.set("L:Lovis_Test_Left_Tire_Blow_Status",1);
    f.values.set("L:Lovis_Test_Left_Tire_Blow_Receipt",1);
    f.page.refresh();
    assert.match(f.page.groundTireTestStatus,/LEFT TIRE BLOWN/);
});

test("reversible failure tests require parked arming, confirmation, and ordered acknowledgement", async () => {
    const f = failureTestPage();
    assert.equal(f.root.querySelector("#btn-fault-test-arm").disabled, false);
    f.page.toggleFailureTestsArmed();
    assert.equal(f.page.failureTestsArmed, true);
    assert.deepEqual(f.writes, []);

    await f.page.requestFailureTest("generator-1");
    assert.equal(f.writes.length, 0, "First activation only stages confirmation");
    await f.page.requestFailureTest("generator-1");
    assert.equal(f.values.get("L:Lovis_Test_Fail_Gen1"), 1);
    assert.equal(f.values.get("L:Lovis_Fail_Gen1"), undefined);

    await f.page.requestFailureTest("generator-2");
    assert.equal(f.writes.length, 1, "The next case cannot start before the current one is acknowledged");
    assert.match(f.page.failureTestStatus, /COMPLETE EACH TEST IN ORDER/);

    await f.page.requestFailureTest("generator-1");
    assert.equal(f.values.get("L:Lovis_Test_Fail_Gen1"), 0);
    assert.equal(f.page.failureTestAwaitAcknowledgement, true);
    f.page.acknowledgeFailureTest();
    assert.equal(f.page.failureTestSequenceIndex, 1);
});

test("engine-running reversible test requires a separate hazard confirmation", async () => {
    const f = failureTestPage();
    f.page.toggleFailureTestsArmed();
    f.values.set("GENERAL ENG COMBUSTION:1", 1);
    await f.page.requestFailureTest("generator-1");
    await f.page.requestFailureTest("generator-1");
    assert.equal(f.writes.length, 0);
    assert.match(f.page.failureTestStatus, /SEPARATE CONFIRMATION REQUIRED: ENGINE RUNNING/);
    await f.page.requestFailureTest("generator-1");
    assert.equal(f.values.get("L:Lovis_Test_Fail_Gen1"), 1);
    assert.equal(f.writes.length, 1);

    await f.page.requestFailureTest("generator-1");
    f.page.acknowledgeFailureTest();
    f.values.set("GENERAL ENG COMBUSTION:1", 0);
    f.values.set("SIM ON GROUND", 0);
    await f.page.requestFailureTest("generator-2");
    await f.page.requestFailureTest("generator-2");
    assert.equal(f.writes.length, 2);
    assert.match(f.page.failureTestStatus, /SEPARATE CONFIRMATION REQUIRED: AIRBORNE/);
    await f.page.requestFailureTest("generator-2");
    assert.equal(f.values.get("L:Lovis_Test_Fail_Gen2"), 1);
    assert.equal(f.writes.length, 3);
});

test("confirmed reset clears only test overrides and disarms the sequence", async () => {
    const f = failureTestPage();
    f.page.toggleFailureTestsArmed();
    await f.page.requestFailureTest("generator-1");
    await f.page.requestFailureTest("generator-1");
    f.values.set("L:Lovis_Carb_Ice_1", 42);
    await f.page.requestFailureTestReset();
    const writeCount = f.writes.length;
    await f.page.requestFailureTestReset();
    assert.ok(f.writes.length > writeCount);
    assert.ok(f.writes.slice(writeCount).every(([name, _unit, value]) =>
        name.startsWith("L:Lovis_Test_") && value === 0));
    assert.equal(f.values.get("L:Lovis_Carb_Ice_1"), 42);
    assert.equal(f.page.failureTestsArmed, false);
    assert.equal(f.page.failureTestSequenceIndex, 0);
    assert.match(f.page.failureTestStatus, /ALL TEST OVERRIDES ARE OFF/);
});

test("aircraft changes clear temporary overrides and disarm the tests", async () => {
    const f = failureTestPage();
    f.page.toggleFailureTestsArmed();
    await f.page.requestFailureTest("generator-1");
    await f.page.requestFailureTest("generator-1");
    f.values.set("TITLE", "LoVis DC-3 Retrofit");
    f.page.ownerReceipt.title = f.values.get("TITLE");
    f.page.refresh();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.values.get("L:Lovis_Test_Fail_Gen1"), 0);
    assert.equal(f.page.failureTestsArmed, false);
    assert.match(f.page.failureTestStatus, /SESSION-ONLY TEST INPUTS CLEARED/);
});

test("carb-ice test sliders remain independent of saved natural icing", async () => {
    const f = failureTestPage();
    f.page.failureTestSequenceIndex = 6;
    f.page.failureTestSequenceSynchronized = true;
    f.page.failureTestsArmed = true;
    f.page.failureTestsArmedTitle = f.values.get("TITLE");
    f.values.set("L:Lovis_Carb_Ice_1", 23);
    await f.page.requestFailureIceEnable(1);
    await f.page.requestFailureIceEnable(1);
    await f.page.requestFailureIceLevel(1, "75");
    assert.equal(f.values.get("L:Lovis_Test_Carb_Ice_1"), 75);
    assert.equal(f.values.get("L:Lovis_Carb_Ice_1"), 23);
    await f.page.requestFailureIceEnable(1);
    assert.equal(f.values.get("L:Lovis_Test_Carb_Ice_1"), 0);
    assert.equal(f.values.get("L:Lovis_Carb_Ice_1"), 23);
    f.page.acknowledgeFailureTest();
    assert.equal(f.page.failureTestSequenceIndex, 7);
});

test("tire sound preview is parked-only, double-confirmed, and writes no damage state", async () => {
    const f = failureTestPage({ immediateTimeout: true });
    f.page.failureTestSequenceIndex = 8;
    f.page.failureTestSequenceSynchronized = true;
    f.page.failureTestsArmed = true;
    f.page.failureTestsArmedTitle = f.values.get("TITLE");
    f.values.set("L:Lovis_Tire_Left_Psi", 35);
    f.values.set("L:Lovis_Tire_Left_Health", 100);
    f.values.set("SIM ON GROUND", 0);
    await f.page.requestTireSoundTest();
    assert.deepEqual(f.writes, []);
    assert.match(f.page.failureTestStatus, /PARKED AIRCRAFT/);

    f.values.set("SIM ON GROUND", 1);
    await f.page.requestTireSoundTest();
    assert.deepEqual(f.writes, []);
    await f.page.requestTireSoundTest();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.writes.map(([name, _unit, value]) => [name, value]), [
        ["L:Lovis_Test_Tire_Blowout_Pulse", 1],
        ["L:Lovis_Test_Tire_Blowout_Pulse", 0]
    ]);
    assert.equal(f.values.get("L:Lovis_Tire_Left_Psi"), 35);
    assert.equal(f.values.get("L:Lovis_Tire_Left_Health"), 100);
    assert.equal(f.page.failureTestAwaitAcknowledgement, true);
});

test("temporary failure-test overrides stay out of saved owner fields and native failure injection", () => {
    assert.equal(metadata.fields.concat(metadata.controls).some(name => name.startsWith("L:Lovis_Test_")), false);
    const engineTemplate = fs.readFileSync(path.join(__dirname, "..", "ModelBehaviorDefs", "LovisDC3", "Engines.xml"), "utf8");
    assert.doesNotMatch(engineTemplate, /L:Lovis_Test_Fail_Eng(?:FPump)?/);
    for (const variant of ["classic", "retrofit"]) {
        const rpn = fs.readFileSync(path.join(__dirname, "..", "src", "maintenance", variant + "-rpn.xml"), "utf8");
        assert.doesNotMatch(rpn, /L:Lovis_Test_Fail_(?:Vac|Brake)/);
    }
});

test("parking EFB browsing and first click are read-only; confirmed return waits for placement", async () => {
    const f=parkingPage();
    await f.page.requestParkingReturn();
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#btn-parking-return").textContent,/CONFIRM/,
        f.errors.map(args=>args.map(value=>String(value)).join(" ")).join("\n"));
    await f.page.requestParkingReturn();
    assert.deepEqual(f.writes.map(w=>w[0]),["L:Lovis_Parking_RequestedStampHi",
        "L:Lovis_Parking_RequestedStampLo","L:Lovis_Parking_Request"]);
    await f.page.requestParkingReturn();
    assert.equal(f.writes.length,3);
    f.values.set("L:Lovis_Parking_Status",2);
    f.page.refreshParking();
    assert.match(f.root.querySelector("#parking-status").textContent,/WAITING FOR GROUND PLACEMENT/);
    f.values.set("L:Lovis_Parking_Status",3);
    f.values.set("L:Lovis_Parking_Receipt",1);
    f.page.refreshParking();
    assert.match(f.root.querySelector("#parking-status").textContent,/POSITION AND HEADING VERIFIED/);
    assert.equal(f.page.parkingAwaiting,null);
});

test("parking EFB shows the nearest airport name without blocking a safe return", async () => {
    const icao = { __Type: "JS_ICAO", type: "A", region: "US", airport: "", ident: "KNZY" };
    const calls = [];
    const f = parkingPage({ facilityApi: (method, ...args) => {
        calls.push([method, ...args]);
        if (method === "START_NEAREST_SEARCH_SESSION_WITH_STRUCT") return Promise.resolve(17);
        if (method === "SEARCH_NEAREST") {
            setTimeout(() => f.facilityHandlers.get("NearestSearchCompletedWithStruct")({
                sessionId: args[0], searchId: 23, added: [icao], removed: []
            }), 0);
            return Promise.resolve(23);
        }
        if (method === "LOAD_AIRPORT_FROM_STRUCT") {
            setTimeout(() => f.facilityHandlers.get("SendAirport")({
                icaoStruct: args[0], name: "NAS North Island"
            }), 0);
            return Promise.resolve(true);
        }
        throw new Error("unexpected_facility_call:" + method);
    }});
    await f.page.parkingAirportPromise;
    assert.equal(f.root.querySelector("#parking-destination").textContent, "KNZY - NAS North Island");
    assert.equal(f.root.querySelector("#btn-parking-return").disabled, false);
    assert.deepEqual(calls.map(call => call[0]), [
        "START_NEAREST_SEARCH_SESSION_WITH_STRUCT", "SEARCH_NEAREST", "LOAD_AIRPORT_FROM_STRUCT"
    ]);
});

test("parking EFB translates airport name keys and falls back to the ident if unresolved", async () => {
    for (const [translation, expected] of [["NAS North Island", "KNZY - NAS North Island"],
        ["TT:AIRPORTEK.KNZY.name", "KNZY"], [null, "KNZY"]]) {
        const icao = { type: "A", region: "US", airport: "", ident: "KNZY" };
        const f = parkingPage({
            translate: translation === null ? null : key => {
                assert.equal(key, "TT:AIRPORTEK.KNZY.name");
                return translation;
            },
            facilityApi: (method, ...args) => {
                if (method === "START_NEAREST_SEARCH_SESSION_WITH_STRUCT") return Promise.resolve(17);
                if (method === "SEARCH_NEAREST") {
                    setTimeout(() => f.facilityHandlers.get("NearestSearchCompletedWithStruct")({
                        sessionId: args[0], searchId: 23, added: [icao], removed: []
                    }), 0);
                    return Promise.resolve(23);
                }
                if (method === "LOAD_AIRPORT_FROM_STRUCT") {
                    setTimeout(() => f.facilityHandlers.get("SendAirport")({
                        icaoStruct: args[0], name: "TT:AIRPORTEK.KNZY.name"
                    }), 0);
                    return Promise.resolve(true);
                }
                throw new Error("unexpected_facility_call:" + method);
            }
        });
        await f.page.parkingAirportPromise;
        assert.equal(f.root.querySelector("#parking-destination").textContent, expected);
        assert.equal(f.root.querySelector("#btn-parking-return").disabled, false);
        if (expected === "KNZY") assert.ok(f.errors.length);
    }
});

test("parking EFB keeps coordinates when the nearest-airport search returns no airport", async () => {
    const f = parkingPage({ facilityApi: (method, ...args) => {
        if (method === "START_NEAREST_SEARCH_SESSION_WITH_STRUCT") return Promise.resolve(31);
        if (method === "SEARCH_NEAREST") {
            setTimeout(() => f.facilityHandlers.get("NearestSearchCompletedWithStruct")({
                sessionId: args[0], searchId: 37, added: [], removed: []
            }), 0);
            return Promise.resolve(37);
        }
        throw new Error("unexpected_facility_call:" + method);
    }});
    await f.page.parkingAirportPromise;
    assert.match(f.root.querySelector("#parking-destination").textContent, /NEAREST AIRPORT NOT FOUND/);
    assert.match(f.root.querySelector("#parking-destination").textContent, /40\.00000, -80\.00000/);
    assert.equal(f.root.querySelector("#btn-parking-return").disabled, false);
});

test("parking EFB refuses unsafe returns and cancels changed, expired or closed confirmations", async () => {
    for(const [name,value] of [["SIM ON GROUND",0],["BRAKE PARKING INDICATOR",0],
        ["MOTION SIMULATION",0],["GEAR LEFT POSITION",0],["IS SLEW ACTIVE",1],
        ["GENERAL ENG RPM:1",1],["GENERAL ENG STARTER ACTIVE:2",1],["GROUND VELOCITY",0.5]]) {
        const f=parkingPage();
        await f.page.requestParkingReturn();
        f.values.set(name,value);
        await f.page.requestParkingReturn();
        assert.deepEqual(f.writes,[],name);
        assert.match(f.root.querySelector("#parking-status").textContent,/NOT CONFIRMED/);
    }
    const f=parkingPage();
    await f.page.requestParkingReturn();
    f.page.parkingConfirmation.expires=0;
    await f.page.requestParkingReturn();
    assert.deepEqual(f.writes,[]);
    f.values.set("L:Lovis_Parking_StampLo",
        (f.values.get("L:Lovis_Parking_StampLo")+1)%1000000);
    await f.page.requestParkingReturn();
    assert.deepEqual(f.writes,[],"changed destination requires a new confirmation");
    f.page.onClose();
    assert.equal(f.page.parkingConfirmation,null);
});

test("parking EFB rechecks aircraft after asynchronous writes and surfaces write failures", async () => {
    const f=parkingPage({setSimVar:(_args,values)=>values.set("TITLE","Different aircraft")});
    await f.page.requestParkingReturn();
    await f.page.requestParkingReturn();
    assert.equal(f.writes.length,1,"must not issue move request after aircraft changes");
    assert.equal(f.writes[0][0],"L:Lovis_Parking_RequestedStampHi");
    assert.ok(f.errors.length);
    const failed=parkingPage({failWrite:true});
    await failed.page.requestParkingReturn();
    await failed.page.requestParkingReturn();
    assert.match(failed.root.querySelector("#parking-status").textContent,/NO AUTOMATIC RETRY/);
    assert.equal(failed.page.parkingSending,false);
});

test("checklist selects a section, preserves it across refresh and scrolls independently without aircraft writes", () => {
    const f=fixture();
    f.page.onAfterRender();
    f.tabs[1].onclick();
    f.root.querySelector("#flight-checklist").onclick();
    assert.equal(f.root.querySelector("#flight-checklist-page").hidden,false);
    f.root.querySelector("#checklist-scroll").scrollTop=150;
    f.root.querySelector("#checklist-section-6").onclick();
    assert.equal(f.page.checklistSection,6);
    assert.equal(f.root.querySelector("#checklist-content-0").hidden,true);
    assert.equal(f.root.querySelector("#checklist-content-6").hidden,false);
    assert.equal(f.root.querySelector("#checklist-section-6").attributes["aria-pressed"],"true");
    assert.equal(f.root.querySelector("#checklist-scroll").scrollTop,0);
    f.root.querySelector("#checklist-scroll").scrollTop=70;
    f.tick();
    assert.equal(f.root.querySelector("#checklist-content-6").hidden,false);
    assert.equal(f.root.querySelector("#checklist-scroll").scrollTop,70);
    f.root.querySelector("#flight-live").onclick();
    f.root.querySelector("#flight-checklist").onclick();
    assert.equal(f.root.querySelector("#checklist-content-6").hidden,false);
    f.root.querySelector("#checklist-section-17").onclick();
    assert.equal(f.root.querySelector("#checklist-content-17").hidden,false);
    assert.deepEqual(f.writes,[]);
});

test("checklist pagination exposes every section without a hidden scroll-only selector", () => {
    const f=fixture(),seen=new Set();
    f.page.onAfterRender();
    assert.equal(f.root.querySelector("#checklist-previous").disabled,true);
    for(let page=0;page<5;page++) {
        const visible=[];
        for(let index=0;index<18;index++)
            if(!f.root.querySelector("#checklist-section-"+index).hidden){seen.add(index);visible.push(index);}
        assert.ok(visible.length>0&&visible.length<=4,"show complete buttons in small groups");
        if(page<4)f.root.querySelector("#checklist-next").onclick();
    }
    assert.equal(seen.size,18);
    assert.equal(f.root.querySelector("#checklist-next").disabled,true);
    assert.equal(f.root.querySelector("#checklist-range").textContent,"17-18 / 18");
    f.root.querySelector("#checklist-previous").onclick();
    assert.equal(f.root.querySelector("#checklist-section-12").hidden,false);
    assert.deepEqual(f.writes,[]);
});

test("fuel water is presented as qualitative observations without changing stored quantities", () => {
    const f=fixture();
    const cases=[[0,"NONE",false,"fuel-water-none"],[0.001,"NONE",false,"fuel-water-none"],
        [0.099999,"NONE",false,"fuel-water-none"],[0.1,"TRACE",false,"fuel-water-trace"],
        [0.100001,"TRACE",true,"fuel-water-trace"],[1.999,"TRACE",true,"fuel-water-trace"],
        [2,"GLOBULES",true,"fuel-water-globules"],[14.999,"GLOBULES",true,"fuel-water-globules"],
        [15,"LAYER",true,"fuel-water-layer"],[119.999,"LAYER",true,"fuel-water-layer"],
        [120,"ALL",true,"fuel-water-all"],[10000,"ALL",true,"fuel-water-all"]];
    f.values.set("L:Lovis_Fuel_Center_Sediment_Ml",2);
    f.page.onAfterRender();
    for (const [value,label,warning,colorClass] of cases) {
        f.values.set("L:Lovis_Fuel_Center_Water_Ml",value);
        f.page.refresh();
        const html=f.root.querySelector("#supplies-grid").innerHTML;
        assert.match(html,new RegExp('LEFT MAIN WATER</span><span class="' + colorClass +
            '"[^>]*>' + label + (warning ? " CHECK" : "") + "</span>"));
        assert.match(html,/LEFT MAIN SEDIMENT<\/span><span[^>]*>2\.00 ML/);
        assert.equal(f.values.get("L:Lovis_Fuel_Center_Water_Ml"),value);
    }
    f.values.set("L:Lovis_Fuel_Center_Water_Ml",NaN);
    f.page.refresh();
    assert.match(f.root.querySelector("#supplies-grid").innerHTML,/LEFT MAIN WATER<\/span><span[^>]*>N\/A/);
    for (const name of ["Center","LeftMain","RightMain","Center2","Strainer1","Strainer2"])
        f.values.set("L:Lovis_Fuel_" + name + "_Water_Ml",120);
    f.page.refresh();
    assert.equal((f.root.querySelector("#supplies-grid").innerHTML.match(/<span class="fuel-water-all"[^>]*>ALL CHECK<\/span>/g) || []).length,6);
    assert.deepEqual(f.writes,[]);
    f.page.onClose();
});

test("safety-device controls initialize without Object.fromEntries and operate independently", async () => {
    const f=fixture(true,{missingFromEntries:true});
    f.values.set("SIM ON GROUND",1);
    f.values.set("L:SWITCH_security",1);
    const devices=["Chocks","Gust_Locks","Pitot_Covers","Gear_Pins","Oil_Pans","Oil_Cooler_Plug_1","Oil_Cooler_Plug_2","Engine_Covers"];
    for (const device of devices) {
        f.values.set("L:Lovis_"+device+"_Installed",1);
        f.values.set("L:Lovis_"+device+"_Status",1);
        f.values.set("L:Lovis_"+device+"_Receipt",0);
    }
    const tree=f.page.render();
    const ids=new Set();
    let safetyDevices;
    const visit=node=>{
        if (!node || typeof node!=="object") return;
        if (node.props && node.props.id) ids.add(node.props.id);
        if (node.props && node.props.class==="lovis-safety-devices") safetyDevices=node;
        for (const child of node.children || []) visit(child);
    };
    visit(tree);
    assert.ok(safetyDevices,"Safety device row missing");
    assert.equal(safetyDevices.children.length,devices.length);
    const css=fs.readFileSync(path.join(__dirname,"..","html_ui","efb_ui","efb_apps",
        "LovisDC3Logbook","LovisDC3Logbook.css"),"utf8");
    assert.match(css,/\.lovis-safety-devices\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
    for (const [index,device] of devices.entries()) {
        const cell=safetyDevices.children[index];
        assert.equal(cell.props.class,"lovis-safety-device");
        assert.equal(cell.children[0].props.id,"status-safety-"+device);
        assert.equal(cell.children[1].props.id,"btn-safety-"+device);
    }
    for (const device of devices) {
        assert.ok(ids.has("btn-safety-"+device),device+" button missing from render");
        assert.ok(ids.has("status-safety-"+device),device+" status missing from render");
    }
    assert.ok(!ids.has("btn-safety-Yoke_Bungee"),"Bungee is operated from the cockpit");
    f.page.onAfterRender();
    await f.root.querySelector("#btn-safety-Pitot_Covers").onclick();
    assert.deepEqual(f.writes,[["L:Lovis_Pitot_Covers_Request","number",2]]);
    assert.equal(f.root.querySelector("#btn-safety-Gear_Pins").textContent,"REMOVE GEAR PINS");
    f.values.set("L:Lovis_Oil_Pans_Installed",0);
    f.page.refresh();
    assert.equal(f.root.querySelector("#btn-safety-Oil_Pans").textContent,"INSTALL OIL DRIP PANS");
    await f.root.querySelector("#btn-safety-Oil_Pans").onclick();
    assert.deepEqual(f.writes[1],["L:Lovis_Oil_Pans_Request","number",1]);
    await f.root.querySelector("#btn-safety-Chocks").onclick();
    assert.deepEqual(f.writes[2],["L:Lovis_Chocks_Request","number",2]);
    assert.equal(f.root.querySelector("#btn-safety-Chocks").textContent,"REMOVE CHOCKS AND EXTINGUISHERS");
    f.values.set("SIM ON GROUND",0);
    f.page.refresh();
    for(const device of devices) {
        assert.equal(f.root.querySelector("#btn-safety-"+device).disabled,true);
        await f.root.querySelector("#btn-safety-"+device).onclick();
    }
    assert.equal(f.writes.length,3,"airborne requests must be refused even through direct handler calls");
    f.page.onClose();
});

test("shop UI shows exact inspection due thresholds and requires a separate item repair confirmation", async () => {
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for (const [name,value] of [["SIM ON GROUND",1],["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1],
        ["L:Lovis_Hours_Since_Insp",24.9],["L:Lovis_Hours_Since_50Hr_Insp",49.9],
        ["L:Lovis_Hours_Since_100Hr_Insp",99.9]]) f.values.set(name,value);
    f.page.onAfterRender();
    assert.equal(f.root.querySelector("#val-due").textContent,"0.1");
    f.values.set("L:Lovis_Hours_Since_50Hr_Insp",50);
    f.page.refresh();
    assert.equal(f.root.querySelector("#val-due").textContent,"DUE");
    assert.match(f.root.querySelector("#inspection-grid").innerHTML,/50-HR INSPECTION.*DUE \/ 0.0 H OVER/);
    f.values.set("L:Lovis_Hours_Since_50Hr_Insp",NaN);
    f.page.refresh();
    assert.equal(f.root.querySelector("#val-due").textContent,"N/A");
    f.root.querySelector("#btn-item-repair").onclick();
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#item-work-status").textContent,/CONFIRM ENGINE 1/);
    f.root.querySelector("#btn-item-repair").onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_Item_Work","number",101]]);
    assert.match(f.root.querySelector("#item-work-status").textContent,/WAITING/);
    f.values.set("L:Lovis_Item_Work_Receipt",1);f.values.set("L:Lovis_Item_Work_Status",2);
    f.page.refresh();
    assert.match(f.root.querySelector("#item-work-status").textContent,/SELECTED ITEM REPAIRED/);
    f.values.set("GENERAL ENG RPM:1",0.1);
    await f.page.requestShopAction("Inspection",100);
    assert.equal(f.writes.length,1);
    assert.match(f.root.querySelector("#inspection-action-status").textContent,/REQUEST LOCKED/);
    f.page.onClose();
});

test("condition and due values issue their individual guarded work requests", async () => {
    for (const [health, reading] of [["HydPump1", "Inspected_HydPump1"],
        ["HydPump2", "Inspected_HydPump2"], ["Boots", "Inspected_Boots"],
        ["Magneto1", "Inspected_Plug_Foul_1"], ["Magneto2", "Inspected_Plug_Foul_2"], ["Eng1", "Inspected_Eng1"]]) {
        const f=fixture();
        f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
        for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
        f.values.set("L:Lovis_"+reading,42);
        f.page.onAfterRender();
        const grid=f.root.querySelector("#health-grid");
        const index=metadata.maintenanceItems.findIndex(item=>item.health===health);
        assert.match(grid.innerHTML,new RegExp('data-item-index="' + index + '" data-reading="' + reading + '"'));
        grid.ondblclick({target:{dataset:{}}});
        assert.deepEqual(f.writes,[]);
        grid.ondblclick({target:{dataset:{itemIndex:String(index),reading}}});
        grid.ondblclick({target:{dataset:{itemIndex:String(index),reading}}});
        await new Promise(resolve=>setImmediate(resolve));
        assert.deepEqual(f.writes,[["L:Lovis_Cmd_Item_Work","number",101+index]]);
        f.page.onClose();
    }
    for (const interval of [25,50,100]) {
        const f=fixture();
        f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
        for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
        f.page.onAfterRender();
        const grid=f.root.querySelector("#inspection-grid");
        grid.ondblclick({target:{dataset:{}}});
        assert.deepEqual(f.writes,[]);
        grid.ondblclick({target:{dataset:{inspectionInterval:String(interval)}}});
        await new Promise(resolve=>setImmediate(resolve));
        assert.deepEqual(f.writes,[["L:Lovis_Cmd_Inspection","number",interval]]);
        f.page.onClose();
    }
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
    f.page.onAfterRender();
    f.root.querySelector("#health-grid").ondblclick({target:{dataset:{itemIndex:"0",reading:"Inspected_Eng1"}}});
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#health-action-status").textContent,/REQUEST LOCKED/);
    f.root.querySelector("#inspection-grid").ondblclick({target:{dataset:{inspectionInterval:"25"}}});
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#inspection-action-status").textContent,/REQUEST LOCKED/);
    f.page.onClose();
});

test("Item_Work item buttons reach every choice, wrap, cancel confirmation and lock pending work",async()=>{
    const kind = "Item_Work", field = "maintenanceItem", catalog = "maintenanceItems";
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.page.onAfterRender();
    const items=metadata[catalog],selector="#maintenance-item";
    const listed=items.map((_item,index)=>index+1);
    const next=f.root.querySelector("#btn-item-next");
    const previous=f.root.querySelector("#btn-item-prev");
    for(let i=0;i<listed.length;i++){
        assert.equal(f.page[field],listed[i]);
        assert.ok(f.root.querySelector(selector).textContent.startsWith((i+1)+" / "+listed.length+" - "+items[listed[i]-1].label));
        next.onclick();
    }
    assert.equal(f.page[field],1,"Wrap after last item");
    previous.onclick();
    assert.equal(f.page[field],listed.at(-1),"Wrap before first item");
    assert.deepEqual(f.writes,[],"Browsing choices never writes maintenance state");
    f.root.querySelector("#btn-item-repair").onclick();
    assert.ok(f.page.itemRepairConfirmation);
    previous.onclick();
    assert.equal(f.page.itemRepairConfirmation,null,"Changing selection cancels the previous repair confirmation");
    assert.deepEqual(f.writes,[]);
    await f.root.querySelector("#btn-item-inspect").onclick();
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_"+kind,"number",listed.at(-2)]]);
    assert.equal(next.disabled,true);
    assert.equal(previous.disabled,true);
    next.onclick();
    assert.equal(f.page[field],listed.at(-2),"Pending work retains the selected item");
    f.values.set("L:Lovis_"+kind+"_Receipt",1);f.values.set("L:Lovis_"+kind+"_Status",1);
    f.page.refresh();
    assert.equal(next.disabled,false);
    next.onclick();
    assert.equal(f.page[field],listed.at(-1));
    f.page.onClose();
});

test("battery and wiring repairs retain confirmation in Maintenance", async () => {
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.page.onAfterRender();
    const items=metadata.serviceItems;
    const listed=f.page.listedServiceItems();
    assert.deepEqual(Array.from(listed, item => items[item - 1].label), ["SHIP BATTERY", "ELECTRICAL WIRING"]);
    for(const item of listed){
        f.root.querySelector("#supply-item-"+item).onclick();
        assert.equal(f.page.serviceItem,item);
        assert.ok(f.page.supplyConfirmation);
        assert.equal(f.root.querySelector("#supply-confirmation").hidden,false);
        assert.ok(f.root.querySelector("#supply-confirmation-message").textContent.includes(items[item-1].label));
        assert.deepEqual(f.writes,[]);
        f.root.querySelector("#btn-supply-cancel").onclick();
        assert.equal(f.page.supplyConfirmation,null);
    }
    const battery=items.findIndex(item=>item.label==="SHIP BATTERY")+1;
    f.root.querySelector("#supply-item-"+battery).onclick();
    assert.match(f.root.querySelector("#supply-confirmation-message").textContent,/CONFIRM SERVICE: SHIP BATTERY/);
    f.root.querySelector("#btn-supply-service").onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_Supply_Work","number",100+battery]]);
    f.page.onClose();
});

test("supply value double-clicks request the mapped service once and respect locks", async () => {
    for (const [field, label] of [["Tire_Left_Psi", "LEFT MAIN TIRE PRESSURE"],
        ["Tire_Left_Health", "LEFT MAIN TIRE"], ["Fuel_Center_Water_Ml", "LEFT MAIN TANK SUMP"],
        ["Fuel_Center_Sediment_Ml", "LEFT MAIN TANK SUMP"], ["Battery_Electrolyte_Pct", "BATTERY ELECTROLYTE"]]) {
        const f=fixture();
        f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
        for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
        f.values.set("L:Lovis_Tire_Left_Health",100);
        f.page.onAfterRender();
        const grid=f.root.querySelector("#supplies-grid");
        grid.ondblclick({target:{dataset:{}}});
        assert.deepEqual(f.writes,[]);
        const index=metadata.maintenanceSupplies.findIndex(item=>item.name===field);
        grid.ondblclick({target:{dataset:{supplyIndex:String(index)}}});
        grid.ondblclick({target:{dataset:{supplyIndex:String(index)}}});
        await new Promise(resolve=>setImmediate(resolve));
        const item=metadata.serviceItems.findIndex(service=>service.label===label);
        assert.deepEqual(f.writes,[["L:Lovis_Cmd_Supply_Work","number",101+item]],field);
        f.page.onClose();
    }
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
    f.page.onAfterRender();
    const grid=f.root.querySelector("#supplies-grid");
    grid.ondblclick({target:{dataset:{supplyIndex:"0"}}});
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#supply-work-status").textContent,/REQUEST LOCKED/);
    f.values.set("L:Lovis_Tire_Left_Psi",NaN);
    grid.ondblclick({target:{dataset:{supplyIndex:"0"}}});
    assert.match(f.root.querySelector("#supply-work-status").textContent,/READING UNAVAILABLE/);
    f.page.onClose();
});

test("refresh preserves a value target during a double-click and checks its current reading", () => {
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic"); f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
    f.values.set("L:Lovis_Tire_Left_Psi",50);
    f.page.onAfterRender();
    const grid=f.root.querySelector("#supplies-grid");
    const target={dataset:{supplyIndex:"0"}};
    grid.onmousedown({target});
    const original=grid.innerHTML;
    f.values.set("L:Lovis_Tire_Left_Psi",NaN);
    f.page.refresh();
    assert.equal(grid.innerHTML,original);
    grid.ondblclick({target});
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#supply-work-status").textContent,/READING UNAVAILABLE/);
    f.page.gridClickHold.supplies=0;
    f.page.refresh();
    assert.match(grid.innerHTML,/LEFT MAIN TIRE.*N\/A/);
    f.page.onClose();
});

test("Cold Weather Ops frost button confirms, sends the frost service and reports separately", async () => {
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    f.values.set("L:Lovis_Airframe_Frost",60);
    f.page.onAfterRender();
    const button=f.root.querySelector("#btn-frost");
    assert.equal(button.disabled,true,"Frost service locked until parked");
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.page.refresh();
    assert.equal(button.disabled,false);
    assert.match(f.root.querySelector("#frost-status").textContent,/MODELED COVERAGE 60% - REMOVE BEFORE TAKEOFF/);
    button.onclick();
    assert.deepEqual(f.writes,[]);
    assert.equal(button.textContent,"CONFIRM DE-ICE / BRUSH OFF");
    button.onclick();
    await new Promise(resolve=>setImmediate(resolve));
    const frost=metadata.serviceItems.findIndex(item=>item.transient==="frost")+1;
    assert.equal(metadata.serviceItems[frost-1].label,"AIRFRAME FROST / SNOW");
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_Supply_Work","number",100+frost]]);
    assert.match(f.root.querySelector("#frost-status").textContent,/WAITING/);
    assert.doesNotMatch(f.root.querySelector("#supply-work-status").textContent,/WAITING|SERVICED/);
    f.values.set("L:Lovis_Supply_Work_Receipt",1);f.values.set("L:Lovis_Supply_Work_Status",2);f.values.set("L:Lovis_Airframe_Frost",0);f.values.set("L:Lovis_Frost_Holdover_Sec",1790);
    f.page.refresh();
    assert.match(f.root.querySelector("#frost-status").textContent,/AIRFRAME DE-ICED \/ BRUSHED OFF.*COVERAGE 0%\. HOLDOVER 30 MIN\./);
    f.values.set("STRUCTURAL ICE PCT",100);f.page.refresh();
    assert.match(f.root.querySelector("#native-ice-status").textContent,/MSFS STRUCTURAL ICE 100% - AIRFRAME ICED: NO TAKEOFF.*DE-ICER VALVE ON UNTIL 0%/,"Brushing modeled frost does not clear native ice");
    f.values.set("STRUCTURAL ICE PCT",5);f.page.refresh();
    assert.equal(f.root.querySelector("#native-ice-status").textContent,"MSFS STRUCTURAL ICE 5%.");
    assert.doesNotMatch(f.root.querySelector("#supply-work-status").textContent,/SERVICED/);
    f.page.onClose();
});

test("continuous log shows saved simulator UTC without inventing timestamps for legacy entries", async () => {
    const f=fixture();
    const log=[
        "H1.8 C1 1944-02-29T23:59:59.500Z BOOT SVC: DEICE BOOTS REPLACED",
        "H1.7 C1 ITEM INSP ENGINE 1: CONDITION 80%",
        "H1.6 C1 1944-02-29T23:58:00.000Z ENG1 WEAR FAILURE"
    ];
    f.page.ownerReceipt.state.log=log.slice();
    f.page.renderLog();
    const html=f.root.querySelector("#log-tbody").innerHTML;
    assert.match(html,/29 FEB 1944<br>2359Z/);
    assert.match(html,/H1.8 C1<\/td><td class="ink-ok">BOOT SVC: DEICE BOOTS REPLACED/);
    assert.match(html,/TIME UNKNOWN.*H1.7 C1/);
    assert.match(html,/ITEM INSP ENGINE 1/);
    assert.doesNotMatch(html,/CONDITION 80%/);
    assert.doesNotMatch(html,/ENG1 WEAR FAILURE/);
    assert.deepEqual(f.page.ownerReceipt.state.log,log);
    f.page.logClient={read:async()=>({status:"log_read",state:{log}})};
    await f.page.copyOwnerLog();
    assert.equal(f.copies[0],log.join("\n"),"Export retains saved timestamps and does not rewrite legacy history");
});

test("supply UI confirms isolated service and keeps unknown component history and due times explicit", async () => {
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.values.set("L:Lovis_Item_1_Hours",72.5);
    f.values.set("L:Lovis_Item_1_Cycles",4);
    f.values.set("L:Lovis_Tire_Left_Psi",49);
    f.page.onAfterRender();
    assert.match(f.root.querySelector("#item-time-status").textContent,/PRIOR HISTORY UNKNOWN.*72.50 H \/ 4 LANDINGS.*INTERVAL UNKNOWN; DUE UNKNOWN/);
    assert.match(f.root.querySelector("#supplies-grid").innerHTML,/LEFT MAIN TIRE.*49.0 PSI CHECK/);
    const sump=metadata.serviceItems.findIndex(item=>item.label==="LEFT MAIN TANK SUMP")+1;
    const supplyIndex=metadata.maintenanceSupplies.findIndex(item=>item.name==="Fuel_Center_Water_Ml");
    f.root.querySelector("#supplies-grid").ondblclick({target:{dataset:{supplyIndex:String(supplyIndex)}}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_Supply_Work","number",100+sump]]);
    f.values.set("L:Lovis_Supply_Work_Receipt",1);f.values.set("L:Lovis_Supply_Work_Status",2);
    f.page.refresh();
    assert.match(f.root.querySelector("#supply-work-status").textContent,/SELECTED ITEM SERVICED/);
    f.values.set("L:Lovis_Item_1_History_Known",1);f.page.refresh();
    assert.match(f.root.querySelector("#item-time-status").textContent,/SINCE NEW \/ LAST RECORDED REPAIR/);
    f.values.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS",28);
    await f.page.requestShopAction("Supply_Work",116);
    assert.equal(f.writes.length,1);
    assert.match(f.root.querySelector("#supply-work-status").textContent,/ELECTROLYTE: SHIP\/CART POWER OFF/);
    f.values.set("L:Lovis_Tire_Left_Psi",NaN);f.page.refresh();
    assert.match(f.root.querySelector("#supplies-grid").innerHTML,/LEFT MAIN TIRE.*N\/A/);
    f.page.onClose();
});

test("new supply requests surface write errors and timeout without automatic retry", async () => {
    const f=fixture(true,{failWrite:true});
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    await f.page.requestShopAction("Supply_Work",1);
    assert.match(f.root.querySelector("#supply-work-status").textContent,/REQUEST FAILED/);
    const timeout=fixture();
    timeout.values.set("TITLE","LoVis DC-3 Classic");timeout.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])timeout.values.set(name,1);
    await timeout.page.requestShopAction("Supply_Work",1);
    timeout.page.shopRequests.Supply_Work.awaiting.expires=0;
    timeout.page.refresh();
    assert.match(timeout.root.querySelector("#supply-work-status").textContent,/NOT CONFIRMED/);
    assert.equal(timeout.writes.length,1);
});

test("shop sign-off UI reports failed requests and missing acknowledgements", async () => {
    const f=fixture(true,{failWrite:true});
    for (const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
    await f.page.requestShopAction("Inspection",25);
    assert.match(f.root.querySelector("#inspection-action-status").textContent,/REQUEST FAILED/);
    const timeout=fixture();
    timeout.values.set("TITLE","LoVis DC-3 Classic");timeout.page.ownerReceipt.title="LoVis DC-3 Classic";
    for (const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) timeout.values.set(name,1);
    await timeout.page.requestShopAction("Inspection",100);
    timeout.page.shopRequests.Inspection.awaiting.expires=0;
    timeout.page.refresh();
    assert.match(timeout.root.querySelector("#inspection-action-status").textContent,/NOT CONFIRMED/);
    assert.equal(timeout.writes.length,1);
});

for (const variant of ["Classic", "Retrofit"])
test(`Maintenance servicing shows live crew oxygen quantities and bank pressures without writes (${variant})`, () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis C-47 " + variant);
    f.page.ownerReceipt.title = "LoVis C-47 " + variant;
    for (const [name, value] of [["Oxy1_Quantity_Pct", 72.5], ["Oxy2_Quantity_Pct", 86.2],
        ["Oxy1_Pressure_Psi", 303.75], ["Oxy2_Pressure_Psi", 351.7]])
        f.values.set("L:Lovis_" + name, value);
    f.page.onAfterRender();
    const grid = f.root.querySelector("#oxygen-grid");
    assert.match(grid.innerHTML, /PILOT OXYGEN REMAINING<\/span><span>72\.5 %/);
    assert.match(grid.innerHTML, /COPILOT OXYGEN REMAINING<\/span><span>86\.2 %/);
    assert.match(grid.innerHTML, /PILOT BANK PRESSURE<\/span><span>303\.8 PSI/);
    assert.match(grid.innerHTML, /COPILOT BANK PRESSURE<\/span><span>351\.7 PSI/);
    f.values.set("L:Lovis_Oxy1_Quantity_Pct", 0);
    f.values.set("L:Lovis_Oxy1_Pressure_Psi", 50);
    f.page.refresh();
    assert.match(grid.innerHTML, /PILOT OXYGEN REMAINING<\/span><span>0\.0 %/);
    assert.match(grid.innerHTML, /PILOT BANK PRESSURE<\/span><span>50\.0 PSI/);
    assert.deepEqual(f.writes, []);
});

test("Maintenance servicing oxygen readings distinguish not fitted and unavailable from empty banks", () => {
    const f = fixture();
    for (const [title, expected] of [["LoVis DC-3 Classic", "NOT FITTED"],
        ["LoVis DC-3 Retrofit", "NOT FITTED"], ["Unknown aircraft", "N/A"]]) {
        f.values.set("TITLE", title);
        f.page.ownerReceipt.title = title;
        f.page.refresh();
        assert.equal((f.root.querySelector("#oxygen-grid").innerHTML.match(new RegExp(expected, "g")) || []).length, 4);
        assert.match(f.root.querySelector("#troop-oxygen-status").textContent, new RegExp(expected));
        assert.equal(f.root.querySelector("#btn-troops").disabled, true);
    }
    f.values.set("TITLE", "LoVis C-47 Classic");
    f.page.ownerReceipt.title = "LoVis C-47 Classic";
    for (const [name, value] of [["Oxy1_Quantity_Pct", NaN], ["Oxy2_Quantity_Pct", 101],
        ["Oxy1_Pressure_Psi", -1], ["Oxy2_Pressure_Psi", new Error("read_refused")], ["Oxy_Troops", NaN]])
        f.values.set("L:Lovis_" + name, value);
    f.page.refresh();
    assert.equal((f.root.querySelector("#oxygen-grid").innerHTML.match(/N\/A/g) || []).length, 4);
    assert.match(f.root.querySelector("#troop-oxygen-status").textContent, /N\/A/);
    assert.equal(f.errors.length, 1);
    assert.deepEqual(f.writes, []);
});

test("Flight tab troop oxygen is one C-47 all-on/all-off toggle", async () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis C-47 Classic");
    f.page.ownerReceipt.title = "LoVis C-47 Classic";
    f.values.set("L:Lovis_Oxy_Troops", 0);
    f.page.refresh();
    const button = f.root.querySelector("#btn-troops");
    const at = text => source.indexOf(text);
    assert.ok(at('id: "btn-troops"') > at('id: "flight-live-page"') && at('id: "btn-troops"') < at('id: "planning-cruise-page"'));
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, "ALL TROOPS ON OXYGEN");
    assert.match(f.root.querySelector("#troop-oxygen-status").textContent, /OFF$/);
    await f.page.toggleTroops();
    assert.deepEqual(f.writes, [["L:Lovis_Oxy_Troops", "number", 28]]);
    f.values.set("L:Lovis_Oxy_Troops", 28);
    f.values.set("L:Lovis_Oxy_Troop_Flow_Lpm", 42.5);
    f.page.refresh();
    assert.equal(button.textContent, "ALL TROOPS OFF OXYGEN");
    assert.match(f.root.querySelector("#troop-oxygen-status").textContent, /ALL 28 TROOPS.*42\.5 L\/MIN/);
    await f.page.toggleTroops();
    assert.deepEqual(f.writes.at(-1), ["L:Lovis_Oxy_Troops", "number", 0]);
});

test("oxygen refill UI requires parked Classic C-47 and closed valves and reports write failure", async () => {
    const f=fixture();
    for(const [name,value] of [["TITLE","LoVis C-47 Classic"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1]])f.values.set(name,value);
    f.page.ownerReceipt.title="LoVis C-47 Classic";
    assert.equal(f.page.oxygenRefillReady(),true);
    f.values.set("L:Lovis_Oxy2_Valve",1);
    await f.page.requestOxygenRefill();
    assert.deepEqual(f.writes,[]);
    assert.match(f.root.querySelector("#oxygen-service-status").textContent,/REFILL LOCKED/);
    f.values.set("L:Lovis_Oxy2_Valve",0);
    await f.page.requestOxygenRefill();
    assert.deepEqual(f.writes,[["L:Lovis_Cmd_Refill_Oxygen","bool",1]]);
    assert.match(f.root.querySelector("#oxygen-service-status").textContent,/WAITING/);
    f.values.set("L:Lovis_Oxygen_Service_Status",1);
    f.values.set("L:Lovis_Oxygen_Service_Receipt",1);
    f.page.refresh();
    assert.equal(f.page.oxygenAwaiting,null);
    assert.match(f.root.querySelector("#oxygen-service-status").textContent,/LAST OXYGEN REFILL COMPLETED/);
    f.values.set("TITLE","LoVis C-47 Retrofit");
    f.page.ownerReceipt.title="LoVis C-47 Retrofit";
    assert.equal(f.page.oxygenRefillReady(),true);
    for(const title of ["LoVis DC-3 Classic","LoVis DC-3 Retrofit"]){
        f.values.set("TITLE",title);
        f.page.ownerReceipt.title=title;
        assert.equal(f.page.oxygenRefillReady(),false);
    }
    const failed=fixture(true,{failWrite:true});
    for(const [name,value] of [["TITLE","LoVis C-47 Classic"],["SIM ON GROUND",1],
        ["BRAKE PARKING INDICATOR",1],["MOTION SIMULATION",1]])failed.values.set(name,value);
    failed.page.ownerReceipt.title="LoVis C-47 Classic";
    await failed.page.requestOxygenRefill();
    failed.page.refresh();
    assert.match(failed.root.querySelector("#oxygen-service-status").textContent,/REQUEST FAILED/);
    assert.equal(failed.errors.length,1);
});

test("boot condition shows without a use line or replace button; no log-only preflight or inspect buttons", () => {
    const f=fixture();
    f.values.set("L:Lovis_Inspected_Boots",87.5);
    f.values.set("L:Lovis_Boots_Operating_Hours",25);
    f.page.onAfterRender(null);
    assert.match(f.root.querySelector("#health-grid").innerHTML,/DE-ICE BOOTS.*INSPECTED<br>TIME UNKNOWN/);
    assert.doesNotMatch(f.root.querySelector("#health-grid").innerHTML,/BOOT USE|25\.00 HRS/);
    assert.doesNotMatch(source,/btn-boots|REPLACE DE-ICING BOOTS|Cmd_Replace_Boots/);
    assert.doesNotMatch(source,/btn-insp-|SIGN PREFLIGHT|btn-supply-inspect|INSPECT \/ SAMPLE/);
    assert.doesNotMatch(f.root.querySelector("#inspection-grid").innerHTML,/PREFLIGHT/);
    for (const interval of [25, 50, 100])
        assert.match(f.root.querySelector("#inspection-grid").innerHTML, new RegExp('data-inspection-interval="' + interval + '"'));
    assert.deepEqual(f.writes,[]);
});

test("cold-weather diagnostics expose heat, native cold-fluid opening and MP moisture read-only", () => {
    const f = fixture();
    f.page.diagnosticsSystem = "icing";
    f.values.set("L:Lovis_Heat1_Room_C", 12.5);
    f.values.set("L:Lovis_Heat2_Room_C", 18.5);
    f.values.set("L:Lovis_CabinHeat_Spill", 1);
    f.values.set("L:Lovis_CabinHeat_Mix_Pct", 70);
    f.values.set("L:1:Lovis_MP1_Moisture", 0.5);
    f.values.set("L:1:Lovis_MP1_Frozen", 1);
    f.values.set("HYDRAULIC VALVE POS:ColdFluidRestriction", 0.92);
    f.page.refreshDiagnostics();
    const text = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(text, /12\.5 C/);
    assert.match(text, /18\.5 C/);
    assert.match(text, /OPEN/);
    assert.match(text, /50\.0%/);
    assert.match(text, /MP line blockage \(modeled\)/);
    assert.match(text, /FROZEN/);
    assert.match(text, /92\.0%/);
    assert.match(text, /Both heat mixing controls/);
    assert.match(text, /70%/);
    assert.ok(f.reads.includes("HYDRAULIC VALVE POS:ColdFluidRestriction"));
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Airframe_Civil", 1);
    f.page.refreshDiagnostics();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /NOT FITTED/);
});

test("crew oxygen diagnostics label pilot/copilot, pure-demand mode and civilian exclusion without writes", () => {
    const f = fixture();
    f.page.selectDiagnosticsSystem("oxygen");
    f.values.set("L:Lovis_Oxy1_Pressure_Psi", 330);
    f.values.set("L:Lovis_Oxy2_Pressure_Psi", 400);
    f.values.set("L:Lovis_Oxy1_AutoMix", 0);
    f.values.set("L:Lovis_Oxy2_AutoMix", 1);
    f.values.set("L:Lovis_Oxy1_Emergency", 1);
    f.page.refreshDiagnostics();
    assert.equal(f.root.querySelector("#diagnostics-column-one").textContent, "PILOT / SHARED");
    assert.equal(f.root.querySelector("#diagnostics-column-two").textContent, "COPILOT");
    const text = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(text, /330\.0 PSI/);
    assert.match(text, /400\.0 PSI/);
    assert.match(text, /PURE \/ DEMAND/);
    assert.match(text, /AUTO/);
    assert.match(text, /Emergency continuous flow/);
    assert.match(text, /OPEN/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /NOT shutoff/);
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Airframe_Civil", 1);
    f.page.refreshDiagnostics();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /NOT FITTED/);
    f.page.selectDiagnosticsSystem("engine");
    f.page.refreshDiagnostics();
    assert.equal(f.root.querySelector("#diagnostics-column-one").textContent, "LEFT");
});

test("default logbook page is saved separately from aircraft state and restored on initialization", () => {
    const first = fixture();
    first.page.onAfterRender(null);
    const select = first.root.querySelector("#default-tab");
    select.value = "tab-flight";
    select.onchange();
    assert.match(first.root.querySelector("#settings-status").textContent, /SAVED/);
    assert.deepEqual(first.writes, []);

    const second = fixture(true, { storage: first.storage });
    second.page.onAfterRender(null);
    assert.equal(second.page.activeTab, "tab-flight");
    assert.equal(second.root.querySelector("#default-tab").value, "tab-flight");
    assert.deepEqual(second.writes, []);
});

test("legacy default pages open their relocated subpage", () => {
    for (const [legacy, tab, state, page, pane] of [
        ["tab-diagnostics", "tab-flight", "flightPage", "diagnostics", "#flight-diagnostics-page"],
        ["tab-planning", "tab-flight", "flightPage", "cruise", "#planning-cruise-page"],
        ["tab-log", "tab-shop", "shopPage", "log", "#tab-log"]
    ]) {
        const f = fixture(true, { storage: new Map([["LOVIS_DC3_EFB_DEFAULT_TAB", legacy]]) });
        f.page.onAfterRender(null);
        assert.equal(f.page.activeTab, tab);
        assert.equal(f.page[state], page);
        assert.equal(f.root.querySelector(pane).hidden, false);
        assert.equal(f.page.diagnosticsOpen(), page === "diagnostics");
    }
});

test("squawk history link opens the Maintenance continuous log", () => {
    const f = fixture();
    f.page.onAfterRender(null);
    f.tabs[1].onclick();
    f.root.querySelector("#flight-section-squawks").onclick();
    f.root.querySelector("#btn-open-squawk-history").onclick();
    assert.equal(f.page.activeTab, "tab-shop");
    assert.equal(f.page.shopPage, "log");
    assert.equal(f.root.querySelector("#tab-log").hidden, false);
    assert.equal(f.tabs[2].attributes["aria-pressed"], "true");
});

test("squawk report page remains visible when active flight is hidden", () => {
    const f=fixture();
    const tree=f.page.render();
    const paths=[];
    function visit(node,ancestors) {
        if (!node || typeof node !== "object") return;
        const next=node.props && node.props.id ? ancestors.concat(node.props.id) : ancestors;
        if (node.props && node.props.id==="flight-squawks-page") paths.push(next);
        for (const child of node.children || []) {
            if (Array.isArray(child)) child.forEach(item=>visit(item,next));
            else visit(child,next);
        }
    }
    visit(tree,[]);
    assert.equal(paths.length,1);
    assert.ok(paths[0].includes("tab-flight"));
    assert.ok(!paths[0].includes("flight-active-page"),"Squawks must not be hidden with Active Flight");
});

test("pilot report submission encodes remarks and renders saved reports safely", async () => {
    const f=fixture();
    const report="a".repeat(32), id="b".repeat(32)+"-1";
    let submitted;
    f.page.logClient={
        newPilotReportId:()=>report,
        requestPilotSquawk:async (...args)=>{submitted=args;return {id,title:"Test Classic",epoch:1};}
    };
    f.page.onAfterRender();
    f.root.querySelector("#pilot-system-ENGINE_1").onclick();
    f.root.querySelector("#pilot-symptom-ENGINE_1-0").onclick();
    f.root.querySelector("#pilot-squawk-remarks").value="<script>~</script>";
    await f.page.submitPilotSquawk("open");
    assert.deepEqual(submitted,["open",report,"ENGINE_1","ROUGH%20RUNNING","%3Cscript%3E%7E%3C%2Fscript%3E"]);
    assert.equal(f.root.querySelector("#pilot-squawk-remarks").value,"<script>~</script>");
    f.page.refreshPilotSquawks({status:"log_read",title:"Test Classic",epoch:1,state:{log:[
        "H1.0 C0 2026-01-01T00:00:00.000Z PILOT_SQK_REQUEST:"+id+":OPEN:"+report+
        ":ENGINE_1:Rough%20running:%3Cscript%3E%7E%3C%2Fscript%3E"
    ]}});
    assert.match(f.root.querySelector("#pilot-squawk-status").textContent,/REPORTED AND SAVED/);
    assert.match(f.root.querySelector("#pilot-squawk-reports").innerHTML,/&lt;script&gt;/);
    assert.doesNotMatch(f.root.querySelector("#pilot-squawk-reports").innerHTML,/<script>/);
    assert.equal(f.root.querySelector("#pilot-squawk-remarks").value,"");
    assert.equal(f.page.pilotSquawkSystem,"");
});

test("pilot report buttons require a system and observed symptom, with details for other", async () => {
    const f=fixture();
    let submitted=0;
    f.page.logClient={newPilotReportId:()=>"a".repeat(32),
        requestPilotSquawk:async()=>{submitted++;return {id:"b".repeat(32)+"-1",title:"Test Classic",epoch:1};}};
    f.page.onAfterRender();
    await f.page.submitPilotSquawk("open");
    assert.match(f.root.querySelector("#pilot-squawk-status").textContent,/SELECT A SYSTEM AND SYMPTOM/);
    f.root.querySelector("#pilot-system-ENGINE_1").onclick();
    assert.equal(f.root.querySelector("#pilot-symptoms-ENGINE_1").hidden,false);
    assert.equal(f.root.querySelector("#pilot-symptoms-ENGINE_2").hidden,true);
    f.root.querySelector("#pilot-symptom-ENGINE_1-0").onclick();
    f.root.querySelector("#pilot-system-OTHER").onclick();
    assert.equal(f.page.pilotSquawkSymptom,"");
    f.root.querySelector("#pilot-symptom-OTHER-0").onclick();
    await f.page.submitPilotSquawk("open");
    assert.equal(submitted,0);
    f.root.querySelector("#pilot-squawk-remarks").value="Tailwheel vibration";
    await f.page.submitPilotSquawk("open");
    assert.equal(submitted,1);
});

test("refused pilot reports retain the selected symptoms and remarks", async () => {
    const f=fixture(), report="a".repeat(32), id="b".repeat(32)+"-1";
    f.page.logClient={newPilotReportId:()=>report,
        requestPilotSquawk:async()=>({id,title:"Test Classic",epoch:1})};
    f.page.onAfterRender();
    f.root.querySelector("#pilot-system-ENGINE_1").onclick();
    f.root.querySelector("#pilot-symptom-ENGINE_1-0").onclick();
    f.root.querySelector("#pilot-squawk-remarks").value="At cruise";
    await f.page.submitPilotSquawk("open");
    f.page.refreshPilotSquawks({status:"log_read",title:"Test Classic",epoch:1,state:{log:[
        "H1.0 C0 2026-01-01T00:00:00.000Z PILOT_SQK_REQUEST:"+id+":REFUSED:"+report
    ]}});
    assert.match(f.root.querySelector("#pilot-squawk-status").textContent,/REPORT REFUSED/);
    assert.equal(f.page.pilotSquawkSystem,"ENGINE_1");
    assert.equal(f.page.pilotSquawkSymptom,"ROUGH RUNNING");
    assert.equal(f.root.querySelector("#pilot-squawk-remarks").value,"At cruise");
});

test("unread mechanic reports open first, acknowledge persistently, and remain in the log", async () => {
    const f=fixture(), report="a".repeat(32), id="b".repeat(32)+"-1";
    let submitted;
    f.page.logClient={requestPilotSquawk:async (...args)=>{
        submitted=args;return {id,title:"Test Classic",epoch:1};
    }};
    f.page.onAfterRender();
    const result="H1.0 C0 2026-01-01T00:00:00.000Z MECHANIC_REPORT:"+report+
        ":NO_FINDINGS:ENGINE%201%20100%25%3A%20NO%20FAULT%20%7C%20REPORTED%20SYSTEM%20RETURNED%20TO%20SERVICE";
    const receipt={status:"log_read",title:"Test Classic",epoch:1,state:{log:[result]}};
    f.page.refreshPilotSquawks(receipt);
    assert.equal(f.page.activeTab,"tab-flight");
    assert.equal(f.page.flightSection,"squawks");
    assert.match(f.root.querySelector("#mechanic-reports").innerHTML,/NO FINDINGS FOUND/);
    assert.match(f.root.querySelector("#mechanic-reports").innerHTML,/REPORTED SYSTEM RETURNED TO SERVICE/);
    assert.doesNotMatch(f.root.querySelector("#mechanic-reports").innerHTML,/100%/);
    await f.page.submitPilotSquawk("ack",report);
    assert.deepEqual(submitted,["ack",report,"","",""]);
    receipt.state.log.unshift("H1.0 C0 2026-01-01T00:00:00.000Z PILOT_SQK_REQUEST:"+id+":ACK:"+report);
    f.page.refreshPilotSquawks(receipt);
    assert.match(f.root.querySelector("#pilot-squawk-status").textContent,/ACKNOWLEDGED AND SAVED/);
    assert.match(f.root.querySelector("#mechanic-reports").innerHTML,/NO NEW/);
    f.page.ownerReceipt=receipt;
    f.values.set("TITLE","Test Classic");
    f.page.renderLog();
    assert.match(f.root.querySelector("#log-tbody").innerHTML,/NO FINDINGS FOUND/);
    assert.doesNotMatch(f.root.querySelector("#log-tbody").innerHTML,/100%/);
});

test("pilot and mechanic reports show their simulator dates instead of internal identifiers", () => {
    const f=fixture(), report="7607f0cc"+"a".repeat(24);
    f.page.onAfterRender();
    const open="H1.0 C0 2026-12-17T22:15:00.000Z PILOT_SQK_REQUEST:"+report+
        ":OPEN:"+report+":ENGINE_1:LOSS%20OF%20POWER:";
    const result="H1.0 C0 2026-12-18T17:53:00.000Z MECHANIC_REPORT:"+report+":REPAIRED:REPAIRED";
    const receipt={status:"log_read",title:"Test Classic",epoch:1,state:{log:[result,open]}};
    f.page.refreshPilotSquawks(receipt);
    const html=f.root.querySelector("#mechanic-reports").innerHTML;
    assert.match(html,/FILED: 17 DEC 2026 2215Z/);
    assert.match(html,/MECHANIC: 18 DEC 2026 1753Z/);
    assert.doesNotMatch(html,/>[^<]*7607f0cc/);
    assert.match(f.root.querySelector("#pilot-squawk-reports").innerHTML,/FILED: 17 DEC 2026 2215Z/);
    f.page.ownerReceipt=receipt;
    f.values.set("TITLE","Test Classic");
    f.page.renderLog();
    assert.doesNotMatch(f.root.querySelector("#log-tbody").innerHTML,/7607f0cc/);
    receipt.state.log=["H1.0 C0 MECHANIC_REPORT:"+report+":NO_FINDINGS:CLEAR"];
    f.page.refreshPilotSquawks(receipt);
    assert.match(f.root.querySelector("#mechanic-reports").innerHTML,/MECHANIC: TIME UNKNOWN/);
});

test("new mechanic reports do not interrupt a user already using the app", () => {
    const f=fixture(), report="c".repeat(32);
    f.page.onAfterRender();
    f.root.clickListener();
    f.page.refreshPilotSquawks({status:"log_read",title:"Test Classic",epoch:1,state:{log:[
        "H1.0 C0 2026-01-01T00:00:00.000Z MECHANIC_REPORT:"+report+":OPEN:REVIEW"
    ]}});
    assert.equal(f.page.activeTab,"tab-service");
    assert.equal(f.root.querySelector("#btn-view-mechanic-reports").hidden,false);
    f.root.querySelector("#btn-view-mechanic-reports").onclick();
    assert.equal(f.page.flightSection,"squawks");
});

test("unresolved modeled reports require acknowledgment before recheck", async () => {
    const f=fixture(), report="c".repeat(32), id="b".repeat(32)+"-1";
    let submitted;
    f.page.logClient={requestPilotSquawk:async (...args)=>{
        submitted=args;return {id,title:"Test Classic",epoch:1};
    }};
    f.page.onAfterRender();
    const open="H1.0 C0 2026-01-01T00:00:00.000Z PILOT_SQK_REQUEST:"+report+
        ":OPEN:"+report+":ELECTRICAL:SMOKE:";
    const result="H1.0 C0 2026-01-01T00:00:00.000Z MECHANIC_REPORT:"+report+":OPEN:REVIEW";
    const receipt={status:"log_read",title:"Test Classic",epoch:1,state:{log:[result,open]}};
    f.page.refreshPilotSquawks(receipt);
    assert.match(f.root.querySelector("#pilot-squawk-reports").innerHTML,/data-recheck-report="c{32}" disabled/);
    receipt.state.log.unshift("H1.0 C0 2026-01-01T00:00:00.000Z PILOT_SQK_REQUEST:"+id+":ACK:"+report);
    f.page.refreshPilotSquawks(receipt);
    assert.doesNotMatch(f.root.querySelector("#pilot-squawk-reports").innerHTML,/ disabled/);
    assert.doesNotMatch(f.root.querySelector("#pilot-squawk-reports").innerHTML,/data-close-report/);
    await f.page.submitPilotSquawk("recheck",report);
    assert.deepEqual(submitted,["recheck",report,"","",""]);
});

test("FLIGHT data page shows engine, blower, airspeed and endurance read-only", () => {
    const f = fixture();
    f.page.onAfterRender(null);
    f.tabs[1].onclick();
    for (const [name, value] of [["GENERAL ENG RPM:1", 2050], ["GENERAL ENG RPM:2", 2045],
        ["RECIP ENG MANIFOLD PRESSURE:1", 30.4], ["L:C47_supercharger_eng1", 1], ["L:C47_supercharger_eng2", 0],
        ["ENG CYLINDER HEAD TEMPERATURE:1", 240], ["ENG CYLINDER HEAD TEMPERATURE:2", 200],
        ["AIRSPEED INDICATED", 130], ["ENG FUEL FLOW GPH:1", 45], ["ENG FUEL FLOW GPH:2", 45],
        ["FUEL TOTAL QUANTITY", 270], ["RECIP CARBURETOR TEMPERATURE:1", -2.5]]) f.values.set(name, value);
    f.page.refreshActivePage();
    const text = f.root.querySelector("#flight-live-body").innerHTML;
    assert.match(text, /2050/);
    assert.match(text, /30\.4 INHG/);
    assert.match(text, /class="ink-warn">HIGH<\/td><td>LOW/);
    assert.match(text, /class="ink-warn">240 C/);
    assert.match(text, /150 MPH \/ 130 KT/);
    assert.match(text, /90\.0 GAL\/HR/);
    assert.match(text, /3 H 00 MIN/);
    assert.match(text, /-2\.5 C/);
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Airframe_Civil", 1);
    f.page.refreshActivePage();
    assert.match(f.root.querySelector("#flight-live-body").innerHTML, /LOW \(HIGH LOCKED OUT\)/);
});

test("unreadable or invalid default page is reported rather than silently accepted", () => {
    const f = fixture(true, { storage: new Map([["LOVIS_DC3_EFB_DEFAULT_TAB", "not-a-page"]]) });
    f.page.onAfterRender(null);
    assert.equal(f.page.activeTab, "tab-service");
    assert.match(f.root.querySelector("#settings-status").textContent, /UNAVAILABLE/);
    assert.ok(f.errors.length);
    const select = f.root.querySelector("#default-tab");
    select.value = "not-a-page";
    select.onchange();
    assert.match(f.root.querySelector("#settings-status").textContent, /NOT SAVED/);
});

test("storage refusal is reported without changing aircraft state", () => {
    const storage = new Map();
    storage.set = () => { throw new Error("storage_refused"); };
    const f = fixture(true, { storage });
    f.page.onAfterRender(null);
    const select = f.root.querySelector("#default-tab");
    select.value = "tab-shop";
    select.onchange();
    assert.match(f.root.querySelector("#settings-status").textContent, /NOT SAVED.*storage_refused/);
    assert.deepEqual(f.writes, []);
});

test("fault settings stage independent systems and require confirmation before activating recorded faults", async () => {
    const f = fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for (const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"]) f.values.set(name,1);
    f.values.set("L:Lovis_FailureEffects_Status", 1);
    f.values.set("L:Lovis_FaultEffects_SystemMask",31);
    f.page.onAfterRender(null);
    const master = f.root.querySelector("#failure-effects");
    master.onclick();
    assert.match(master.textContent, /MASTER: TRACK ONLY/);
    assert.equal(master.attributes["aria-pressed"], "false");
    assert.deepEqual(f.writes,[]);
    await f.root.querySelector("#btn-fault-apply").onclick();
    assert.deepEqual(f.writes, [["L:Lovis_FailureEffects_Request", "number", 131]]);
    f.values.set("L:Lovis_FaultEffects_Receipt",1);
    f.values.set("L:Lovis_FailureEffects_Disabled",1);
    f.values.set("L:Lovis_FailureEffects_Status", 4);
    f.page.refresh();
    assert.match(master.textContent, /MASTER: TRACK ONLY/);
    assert.match(f.root.querySelector("#failure-effects-status").textContent, /ALREADY-APPLIED NATIVE FAILURES REMAIN/);
    master.onclick();
    assert.equal(master.attributes["aria-pressed"], "true");
    const brakes=f.root.querySelector("#fault-brakes");
    brakes.onclick();
    assert.match(brakes.textContent, /WHEEL BRAKES: TRACK ONLY/);
    await f.root.querySelector("#btn-fault-apply").onclick();
    assert.equal(f.writes.length,1);
    assert.match(f.root.querySelector("#failure-effects-status").textContent,/RECORDED UNREPAIRED FAULTS WILL TAKE EFFECT/);
    await f.root.querySelector("#btn-fault-apply").onclick();
    assert.equal(f.writes[1][2],100+23+32+64);
    assert.equal(f.storage.has("LOVIS_FAULT_EFFECTS_V1"),false);
    f.page.onClose();
});

test("TIRES are initially off and use a non-colliding confirmed six-system fault profile",async()=>{
    const f=fixture();
    f.values.set("TITLE","LoVis DC-3 Classic");f.page.ownerReceipt.title="LoVis DC-3 Classic";
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.values.set("L:Lovis_FailureEffects_Status",1);
    f.values.set("L:Lovis_FailureEffects_Disabled",0);
    f.values.set("L:Lovis_FaultEffects_SystemMask",31);
    f.values.set("L:Lovis_FaultEffects_EnabledMask",31);
    f.page.onAfterRender();
    const tires=f.root.querySelector("#fault-tires");
    assert.match(tires.textContent,/TRACK ONLY/);
    tires.onclick();assert.equal(f.page.failureEffectsDraft.mask,63);
    await f.page.requestFailureEffects();
    assert.equal(f.writes.length,0);
    await f.page.requestFailureEffects();
    assert.deepEqual(f.writes,[["L:Lovis_FailureEffects_Request","number",555]]);
});

test("blown tire servicing requires replacement and tire diagnostics are read-only",()=>{
    const f=fixture();
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    const inflate=metadata.serviceItems.find(item=>item.values.Tire_Left_Psi&&!item.values.Tire_Left_Health);
    const replace=metadata.serviceItems.find(item=>item.values.Tire_Left_Health);
    f.values.set("L:Lovis_Tire_Left_Health",0);f.values.set("L:Lovis_Tire_Left_Psi",0);
    assert.equal(f.page.supplyServiceReady(inflate),false);
    assert.equal(f.page.supplyServiceReady(replace),true);
    f.values.set("L:Lovis_Tire_Left_Health",100);
    assert.equal(f.page.supplyServiceReady(inflate),true);
    f.values.set("L:Lovis_Tire_Left_Status",2);
    f.page.selectDiagnosticsSystem("hydraulic");f.page.refreshDiagnostics();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML,/BLOWN: REPLACE TIRE/);
    assert.equal(f.writes.length,0);
});

test("fault buttons toggle each group independently, cancel confirmation and lock unsafe or pending edits", async () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis DC-3 Classic");
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    for (const name of ["SIM ON GROUND", "BRAKE PARKING INDICATOR", "MOTION SIMULATION"]) f.values.set(name, 1);
    f.values.set("L:Lovis_FailureEffects_Status", 2);
    f.values.set("L:Lovis_FailureEffects_Disabled", 1);
    f.values.set("L:Lovis_FaultEffects_SystemMask", 31);
    f.page.onAfterRender();
    const groups = ["engines", "electrical", "hydraulics", "brakes", "vacuum"];
    groups.forEach((group, index) => {
        const button = f.root.querySelector("#fault-" + group);
        button.onclick();
        assert.equal(f.page.failureEffectsDraft.mask, 31 ^ (1 << index));
        assert.equal(f.page.failureEffectsDraft.disabled, 1);
        assert.equal(button.attributes["aria-pressed"], "false");
        button.onclick();
        assert.equal(f.page.failureEffectsDraft.mask, 31);
        assert.equal(button.attributes["aria-pressed"], "true");
    });
    const master = f.root.querySelector("#failure-effects");
    master.onclick();
    await f.root.querySelector("#btn-fault-apply").onclick();
    assert.ok(f.page.failureEffectsConfirmation);
    f.root.querySelector("#fault-engines").onclick();
    assert.equal(f.page.failureEffectsConfirmation, null);
    const staged = JSON.stringify(f.page.failureEffectsDraft);
    for (const pending of [false, true]) {
        f.values.set("SIM ON GROUND", pending ? 1 : 0);
        f.page.failureEffectsRequestPending = pending;
        f.page.refresh();
        for (const id of ["failure-effects", ...groups.map(group => "fault-" + group)]) {
            const button = f.root.querySelector("#" + id);
            assert.equal(button.disabled, true);
            button.onclick();
        }
        assert.equal(JSON.stringify(f.page.failureEffectsDraft), staged);
    }
    f.page.failureEffectsRequestPending = false;
    f.page.failureEffectsDraft = null;
    f.values.set("L:Lovis_FaultEffects_SystemMask", NaN);
    f.page.refresh();
    assert.match(master.textContent, /UNAVAILABLE/);
    assert.equal(master.disabled, true);
    assert.equal(f.root.querySelector("#btn-fault-apply").disabled, true);
    assert.deepEqual(f.writes, []);
});

test("logbook launcher label stays stable while headings follow the available aircraft", () => {
    assert.equal(fixture(false).app.name, "LoVis Logbook");
    const f = fixture();
    assert.equal(f.app.name, "LoVis Logbook");
    f.page.refresh();
    assert.equal(f.root.querySelector("#airframe-identity").textContent, "AIRCRAFT TYPE UNAVAILABLE");
    for (const [title, name] of [
        ["Douglas DC-3 JK_C-47_NATS", "C-47"],
        ["LoVis C-47 Classic", "C-47"],
        ["LoVis DC-3 Retrofit", "DC-3"],
        ["LOVIS_IMPORT_V1_C47_CLASSIC_" + "a".repeat(64), "C-47"],
        ["LOVIS_IMPORT_V1_DC3_RETROFIT_" + "b".repeat(64), "DC-3"],
        ["LoVis C-47 - NATS - Classic", "C-47"],
        ["LoVis DC-3 - Pennsylvania Central - Retrofit", "DC-3"],
        ["Douglas DC-3 Eastern N18124 - Pax Classic", "DC-3"],
        ["Douglas DC-3 Eastern N18124 - Pax Retrofit", "DC-3"]
    ]) {
        f.values.set("TITLE", title);
        assert.equal(f.app.name, "LoVis Logbook");
        f.page.refresh();
        assert.equal(f.root.querySelector("#airframe-identity").textContent, "DOUGLAS " + name);
        assert.match(f.root.querySelector("#airframe-reference").textContent,
            name === "C-47" ? /31,100 LB.*180 MPH AT 31,000 LB; VA 132 MPH/ : /26,200 LB.*VNE 219 MPH; VA 132 MPH/);
    }
    f.values.set("TITLE", "unsupported aircraft");
    assert.equal(f.app.name, "LoVis Logbook");
    f.page.refresh();
    assert.equal(f.root.querySelector("#airframe-identity").textContent, "AIRCRAFT TYPE UNAVAILABLE");
    assert.match(f.root.querySelector("#airframe-reference").textContent, /UNAVAILABLE/);
});

test("imported livery shows its original name while keeping its internal identity", async () => {
    const title = "LOVIS_IMPORT_V1_DC3_CLASSIC_" + "a".repeat(64);
    const requests = [];
    const f = fixture(true, { fetch: async url => {
        requests.push(url);
        return { ok: true, json: async () => ({ title, displayName: "Douglas DC-3 Pennsylvania Central - Pax Classic" }) };
    } });
    f.values.set("TITLE", title);
    f.page.refresh();
    assert.equal(f.root.querySelector("#livery-identity").textContent, "AIRCRAFT NAME LOADING");
    await new Promise(resolve => setImmediate(resolve));
    f.page.refresh();
    assert.equal(f.root.querySelector("#livery-identity").textContent, "Douglas DC-3 Pennsylvania Central - Pax Classic");
    assert.equal(requests.length, 1);
    assert.match(requests[0], /Liveries\/a{64}\.json$/);
    assert.equal(f.values.get("TITLE"), title);
});

test("missing or mismatched imported livery name is reported", async () => {
    const title = "LOVIS_IMPORT_V1_DC3_CLASSIC_" + "c".repeat(64);
    const f = fixture(true, { fetch: async () => ({
        ok: true, json: async () => ({ title: "different aircraft", displayName: "Wrong name" })
    }) });
    f.values.set("TITLE", title);
    f.page.refresh();
    await new Promise(resolve => setImmediate(resolve));
    f.page.refresh();
    assert.equal(f.root.querySelector("#livery-identity").textContent, "AIRCRAFT NAME UNAVAILABLE");
    assert.ok(f.errors.some(entry => String(entry[0]).includes("livery name unavailable")));
});

test("owner log copy falls back to the legacy clipboard without changing the log", async () => {
    const f = fixture(true, { legacyClipboard: true });
    const log = ["H8.6 C5 ENGINE & PROP OVERHAUL", "H8.6 C5 GENERATOR ONLINE"];
    let reads = 0;
    f.page.logClient = {
        read: async () => {
            ++reads;
            return { status: "log_read", state: { log } };
        }
    };

    await f.page.copyOwnerLog();

    assert.equal(reads, 1);
    assert.equal(f.copies[0], log.join("\n"));
    assert.equal(f.root.querySelector("#owner-log-status").textContent, "OWNER LOG COPIED.");
    assert.deepEqual(f.writes, []);
});

test("owner log copy reports a refused legacy clipboard operation", async () => {
    const f = fixture(true, { legacyClipboard: true, refuseLegacyClipboard: true });
    f.page.logClient = {
        read: async () => ({ status: "log_read", state: { log: ["existing log"] } })
    };

    await f.page.copyOwnerLog();

    assert.equal(f.root.querySelector("#owner-log-status").textContent, "clipboard_copy_refused");
    assert.equal(f.copies.length, 0);
    assert.deepEqual(f.writes, []);
});

test("owner connection check reports read-only Driver status and failures", async () => {
    const f = fixture();
    f.page.logClient = { inspectDriver: async () => ({ title: "Test Classic", variant: "classic" }) };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-inspect-owner").onclick();
    assert.match(f.root.querySelector("#owner-inspection-status").textContent, /Test Classic.*CLASSIC/);
    assert.deepEqual(f.writes, []);
    f.page.logClient.inspectDriver = async () => { throw new Error("driver_inspection_unknown_no_retry"); };
    await f.root.querySelector("#btn-inspect-owner").onclick();
    assert.match(f.root.querySelector("#owner-inspection-status").textContent, /UNKNOWN.*NO RETRY/);
    assert.ok(f.errors.length);
    assert.deepEqual(f.writes, []);
});
test("generator clock check reports availability without changing aircraft state", async () => {
    const f = fixture();
    f.page.logClient = { inspectDriver: async () => ({ title: "Test Classic", variant: "classic" }),
        checkGeneratorClock: async () => ({ status: "generator_clock_ready" }) };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-check-generator-clock").onclick();
    assert.match(f.root.querySelector("#owner-inspection-status").textContent, /CLOCK AVAILABLE.*PAUSE SAFETY NOT PROVEN/);
    f.page.logClient.checkGeneratorClock = async () => { throw new Error("generator_clock_unavailable"); };
    await f.root.querySelector("#btn-check-generator-clock").onclick();
    assert.match(f.root.querySelector("#owner-inspection-status").textContent, /DO NOT RUN TEST/);
    assert.deepEqual(f.writes, []);
});
test("generator preparation captures and copies a read-only non-atomic snapshot", async () => {
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    f.values.set("TITLE", identity.title);
    f.values.set("L:Lovis_Fail_Gen2", 1);
    f.values.set("LINE CONNECTION ON:LH_Alternator_Line", true);
    f.values.set("ELECTRICAL BATTERY LOAD:Main_Battery", -24.5);
    f.values.set("L:Lovis_Gen1_Online", true);
    f.values.set("L:Lovis_Gen2_Online", false);
    f.page.logClient = {
        inspectDriver: async () => identity,
        prepareGeneratorTest: async (generator, current) => {
            assert.equal(current, identity);
            return { ...identity, generator, testId: "a".repeat(32), action: "apply", confirm: false };
        },
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1,
            sequence: 7, state: { values: metadata.fields.map((_, i) => i),
                controls: metadata.controls.map((_, i) => i), log: ["existing log"] } }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 6,
            state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0),
                log: ["saved log"] } })
    };
    f.page.onAfterRender(null);
    f.page.selectDiagnosticsSystem("electrical");
    assert.equal(f.root.querySelector("#generator-test-preparation").hidden, false);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    const result = f.root.querySelector("#generator-preparation-status").textContent;
    assert.match(result, /GENERATOR 1/);
    assert.match(result, /a{32}/);
    assert.match(result, /NOT EXECUTED/);
    const snapshot = JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent);
    assert.match(snapshot.warning, /NON-ATOMIC/);
    assert.equal(snapshot.ownerSequence, 7);
    assert.equal(snapshot.ownerWorkingState.log[0], "existing log");
    assert.equal(snapshot.savedCheckpoint.revision, 4);
    assert.equal(snapshot.savedCheckpoint.checksum, "0123456789abcdef");
    assert.equal(snapshot.savedCheckpoint.state.log[0], "saved log");
    const failureIndex = snapshot.ownerStateFields.indexOf("L:Lovis_Fail_Gen1");
    assert.ok(failureIndex >= 0);
    assert.equal(snapshot.ownerWorkingState.values[failureIndex], failureIndex);
    assert.equal(snapshot.readings.find(row => row.name === "L:Lovis_Fail_Gen2").value, 1);
    assert.equal(snapshot.readings.find(row => row.name === "LINE CONNECTION ON:LH_Alternator_Line").value, 1);
    assert.equal(snapshot.readings.find(row => row.name === "ELECTRICAL BATTERY LOAD:Main_Battery").value, -24.5);
    assert.equal(snapshot.readings.find(row => row.name === "L:Lovis_Gen1_Online").value, 1);
    assert.equal(snapshot.readings.find(row => row.name === "L:Lovis_Gen2_Online").value, 0);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, false);
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    assert.equal(f.copies[0], JSON.stringify(snapshot, null, 2));
    await f.root.querySelector("#btn-prepare-generator2").onclick();
    assert.equal(JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent).generator, 2);
    assert.deepEqual(f.writes, []);
    f.page.logClient.prepareGeneratorTest = async () => { throw new Error("generator_prepare_refused"); };
    await f.root.querySelector("#btn-prepare-generator2").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /REFUSED.*generator_prepare_refused/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    assert.equal(f.root.querySelector("#generator-preparation-snapshot").textContent, "");
    assert.ok(f.errors.length);
    f.page.selectDiagnosticsSystem("engine");
    assert.equal(f.root.querySelector("#generator-test-preparation").hidden, true);
});

test("generator execution requires a copied snapshot, arming and explicit confirmation", async () => {
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    const state = { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] };
    let executions = 0;
    f.values.set("TITLE", identity.title);
    f.page.logClient = {
        inspectDriver: async () => identity,
        prepareGeneratorTest: async generator => ({ ...identity, generator, testId: "a".repeat(32), action: "apply", confirm: false }),
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1, sequence: 1, state }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 1, state }),
        executeGeneratorTest: async request => {
            ++executions;
            assert.deepEqual(JSON.parse(JSON.stringify(request)), {
                ...identity, generator: 1, testId: "a".repeat(32), action: "apply", confirm: true
            });
            return "test_demand_saved";
        }
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    f.root.querySelector("#btn-arm-generator-test").onclick();
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 0);
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    f.root.querySelector("#btn-arm-generator-test").onclick();
    f.root.querySelector("#btn-cancel-generator-test").onclick();
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 0);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    const preparedRequest = f.page.generatorPrepared.request;
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 0);
    f.root.querySelector("#btn-arm-generator-test").onclick();
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 1);
    assert.equal(preparedRequest.confirm, false);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /NOT A PHYSICAL PASS/);
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 1);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    f.root.querySelector("#btn-arm-generator-test").onclick();
    f.page.logClient.executeGeneratorTest = async () => { ++executions; throw new Error("receipt_lost"); };
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /UNKNOWN OR REFUSED; DO NOT RETRY/);
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 2);
    assert.deepEqual(f.writes, []);
});

test("a delayed clipboard write cannot arm a newer generator snapshot", async () => {
    let finishCopy;
    const f = fixture(true, { clipboard: { writeText: () => new Promise(resolve => { finishCopy = resolve; }) } });
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    const state = { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] };
    f.values.set("TITLE", identity.title);
    f.page.logClient = {
        inspectDriver: async () => identity,
        prepareGeneratorTest: async generator => ({ ...identity, generator, testId: String(generator).repeat(32), action: "apply", confirm: false }),
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1, sequence: 1, state }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 1, state })
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    const pending = f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    await f.root.querySelector("#btn-prepare-generator2").onclick();
    finishCopy();await pending;
    assert.equal(f.root.querySelector("#btn-arm-generator-test").disabled, true);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /snapshot_changed_during_copy/);
    assert.deepEqual(f.writes, []);
});
test("closing the EFB invalidates an in-flight generator preparation", async () => {
    let finishInspection;
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    const state = { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] };
    let first = true;
    f.values.set("TITLE", identity.title);
    f.page.logClient = {
        inspectDriver: async () => {
            if (first) { first = false; return new Promise(resolve => { finishInspection = resolve; }); }
            return identity;
        },
        prepareGeneratorTest: async generator => ({ ...identity, generator, testId: "a".repeat(32), action: "apply", confirm: false }),
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1, sequence: 1, state }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 1, state })
    };
    f.page.onAfterRender(null);
    const pending = f.root.querySelector("#btn-prepare-generator1").onclick();
    f.page.onClose();finishInspection(identity);await pending;
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /preparation_cancelled/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    assert.equal(f.root.querySelector("#btn-confirm-generator-test").disabled, true);
    assert.deepEqual(f.writes, []);
});

test("generator recovery is prepared only from matching saved and working active provenance", async () => {
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    const marker = "LOVIS_GENERATOR_TEST:" + "a".repeat(32) + ":2:ACTIVE";
    const state = { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [marker] };
    let preparations = 0, executions = 0;
    f.values.set("TITLE", identity.title);
    f.page.logClient = {
        inspectDriver: async () => identity,
        prepareGeneratorTest: async (generator, current, testId) => {
            ++preparations;
            return { ...identity, generator, testId, action: "recover", confirm: false };
        },
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1, sequence: 1, state }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 1, state }),
        executeGeneratorTest: async request => { ++executions; assert.equal(request.testId, "a".repeat(32)); return "test_demand_cleared"; }
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-prepare-generator-recovery").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /review_saved_test_markers_first/);
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    await f.root.querySelector("#btn-prepare-generator-recovery").onclick();
    assert.equal(preparations, 1);
    assert.equal(JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent).recoveryRequest.generator, 2);
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    f.root.querySelector("#btn-arm-generator-test").onclick();
    await f.root.querySelector("#btn-confirm-generator-test").onclick();
    assert.equal(executions, 1);
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    f.page.logClient.readCheckpoint = async () => ({
        savedRevision: 5, savedChecksum: "fedcba9876543210", sequence: 2, state
    });
    await f.root.querySelector("#btn-prepare-generator-recovery").onclick();
    assert.equal(preparations, 2);
    assert.equal(JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent).savedCheckpoint.revision, 5);
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    const changed = { ...state, log: [marker.replace(":ACTIVE", ":RECOVERED")] };
    f.page.logClient.readCheckpoint = async () => ({
        savedRevision: 6, savedChecksum: "abcdef0123456789", sequence: 3, state: changed
    });
    await f.root.querySelector("#btn-prepare-generator-recovery").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /provenance_changed/);
    assert.equal(preparations, 2);
    f.page.logClient.readCheckpoint = async () => ({
        savedRevision: 6, savedChecksum: "abcdef0123456789", sequence: 3, state
    });
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    let reads = 0;
    f.page.logClient.readCheckpoint = async () => ({
        savedRevision: ++reads === 1 ? 6 : 7, savedChecksum: "abcdef0123456789", sequence: 3, state
    });
    await f.root.querySelector("#btn-prepare-generator-recovery").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /checkpoint_changed/);
    assert.equal(preparations, 2);
    assert.deepEqual(f.writes, []);
});

test("generator marker review copies saved and working provenance separately without preparing or recovering", async () => {
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    const marker = "LOVIS_GENERATOR_TEST:" + "a".repeat(32) + ":1:ACTIVE";
    const baseline = "LOVIS_GENERATOR_TEST:" + "a".repeat(32) +
        ':1:BASELINE:{"version":1,"source":{"bus":28},"generators":[{},{}]}';
    const recovered = marker.replace(":ACTIVE", ":RECOVERED");
    const malformed = "LOVIS_GENERATOR_TEST:unrecognized";
    const state = log => ({ values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log });
    f.values.set("TITLE", identity.title);
    let replaced = false;
    f.page.logClient = {
        inspectDriver: async () => replaced ? { ...identity, incarnation: "replaced" } : identity,
        prepareGeneratorTest: async () => { throw new Error("unexpected preparation"); },
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1,
            sequence: 8, state: state(["normal log", recovered, malformed]) }),
        readCheckpoint: async () => ({ savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 9,
            state: state([marker, baseline]) })
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    const snapshot = JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent);
    assert.equal(snapshot.action, "review");
    assert.equal(snapshot.confirm, false);
    assert.equal(snapshot.testId, null);
    assert.deepEqual(snapshot.savedTestMarkers, [marker, baseline]);
    assert.equal(snapshot.savedTestBaselines[0].baseline.source.bus, 28);
    assert.deepEqual(snapshot.workingTestMarkers, [recovered, malformed]);
    assert.equal(snapshot.savedCheckpoint.revision, 4);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /REVIEW ONLY; NO RECOVERY EXECUTED/);
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    assert.equal(f.copies[0], JSON.stringify(snapshot, null, 2));
    f.page.logClient.readCheckpoint = async () => { replaced = true; return {
        savedRevision: 4, savedChecksum: "0123456789abcdef", sequence: 9, state: state([marker])
    }; };
    await f.root.querySelector("#btn-review-generator-markers").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /identity_changed/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    assert.equal(f.root.querySelector("#generator-preparation-snapshot").textContent, "");
    assert.deepEqual(f.writes, []);
});

test("saved generator journal remains reviewable with no running owner", async () => {
    const f = fixture(), title = metadata.mappings[0].title;
    const marker = "LOVIS_GENERATOR_TEST:" + "a".repeat(32) + ":1:ACTIVE";
    const baselineData = { version: 1, source: { bus: 28 }, generators: [{ rpm: 1100 }, { rpm: 1110 }] };
    const baseline = "LOVIS_GENERATOR_TEST:" + "a".repeat(32) + ":1:BASELINE:" + JSON.stringify(baselineData);
    const malformed = "LOVIS_GENERATOR_TEST:" + "b".repeat(32) + ":2:BASELINE:{bad";
    const fuelMarker = "LOVIS_FUEL_RESTORE:" + "c".repeat(32) + ":ACTIVE";
    f.values.set("TITLE", title);
    f.values.set("L:LeftFuelSelector", 2);
    f.values.set("FUEL TANK SELECTOR:1", 0);
    f.page.logClient = { reviewSavedJournal: async () => ({
        title, savedRevision: 4, savedChecksum: "0123456789abcdef",
        state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0),
            log: [marker, baseline, malformed, fuelMarker] }
    }) };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-review-stopped-journal").onclick();
    assert.ok(f.root.querySelector("#generator-preparation-snapshot").textContent,
        f.root.querySelector("#generator-preparation-status").textContent);
    const snapshot = JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent);
    assert.equal(snapshot.action, "review_saved");
    assert.deepEqual(snapshot.savedTestMarkers, [marker, baseline, malformed]);
    assert.deepEqual(snapshot.savedFuelMarkers, [fuelMarker]);
    assert.equal(snapshot.fuelReadings.find(item => item.name === "L:LeftFuelSelector").value, 2);
    assert.equal(snapshot.fuelReadings.find(item => item.name === "FUEL TANK SELECTOR:1").value, 0);
    assert.equal(snapshot.fuelReadingsError, null);
    assert.deepEqual(snapshot.savedTestBaselines[0], { testId: "a".repeat(32), generator: 1, baseline: baselineData });
    assert.equal(snapshot.savedTestBaselines[1].entry, malformed);
    assert.ok(snapshot.savedTestBaselines[1].error);
    assert.match(snapshot.warning, /NOT AGAINST ACTIVE OWNER/);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /NO RECOVERY EXECUTED/);
    await f.root.querySelector("#btn-copy-generator-snapshot").onclick();
    assert.equal(f.copies[0], JSON.stringify(snapshot, null, 2));
    f.values.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", new Error("unreadable_bus"));
    await f.root.querySelector("#btn-review-stopped-journal").onclick();
    const partial = JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent);
    assert.deepEqual(partial.savedTestMarkers, [marker, baseline, malformed]);
    assert.equal(partial.readings, null);
    assert.match(partial.readingsError, /unreadable_bus/);
    assert.ok(partial.fuelReadings);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /LIVE READINGS UNAVAILABLE/);
    f.values.set("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", 0);
    f.values.set("RECIP ENG FUEL AVAILABLE:1", new Error("unreadable_fuel"));
    await f.root.querySelector("#btn-review-stopped-journal").onclick();
    const partialFuel = JSON.parse(f.root.querySelector("#generator-preparation-snapshot").textContent);
    assert.ok(partialFuel.readings);
    assert.equal(partialFuel.fuelReadings, null);
    assert.match(partialFuel.fuelReadingsError, /unreadable_fuel/);
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /unreadable_fuel/);
    f.page.logClient.reviewSavedJournal = async () => { throw new Error("journal_review_unavailable"); };
    await f.root.querySelector("#btn-review-stopped-journal").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /journal_review_unavailable/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    assert.deepEqual(f.writes, []);
});

test("failed fuel review displays its native diagnostic without enabling recovery", async () => {
    const f = fixture();
    f.page.logClient = {
        lastReceipt: {operation:"fuel_journal_review",status:"fuel_journal_review_unavailable",code:3,
            ioFile:"guard",ioOperation:"open",ioErrno:29},
        reviewFuelJournal: async () => { throw new Error("fuel_journal_review_unavailable"); }
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-review-fuel-journal").onclick();
    assert.match(f.root.querySelector("#fuel-recovery-status").textContent, /native code 3/);
    assert.match(f.root.querySelector("#fuel-recovery-status").textContent, /\[guard open, errno 29\]/);
    assert.equal(f.root.querySelector("#btn-confirm-fuel-recovery").disabled, true);
    assert.deepEqual(f.writes, []);
    f.page.logClient.lastReceipt.code = 0;
    await f.root.querySelector("#btn-review-fuel-journal").onclick();
    assert.match(f.root.querySelector("#fuel-recovery-status").textContent, /native code 0/);
    f.page.logClient.lastReceipt.operation = "log_read";
    await f.root.querySelector("#btn-review-fuel-journal").onclick();
    assert.doesNotMatch(f.root.querySelector("#fuel-recovery-status").textContent, /native code/);
});

test("fuel restore recovery requires review and explicit confirmation", async () => {
    const f = fixture(), title = metadata.mappings[0].title, calls = [];
    f.values.set("TITLE", title);
    const review = {status:"fuel_journal_review",title,savedRevision:3,savedChecksum:"0123456789abcdef",
        state:{values:[1],controls:[3,0,0,0],log:["owner"]}};
    f.page.logClient = {
        reviewFuelJournal: async () => review,
        recoverFuelJournal: async (...args) => { calls.push(args); }
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-confirm-fuel-recovery").onclick();
    assert.equal(calls.length, 0);
    await f.root.querySelector("#btn-review-fuel-journal").onclick();
    assert.equal(f.root.querySelector("#btn-confirm-fuel-recovery").disabled, false);
    assert.equal(JSON.parse(f.root.querySelector("#fuel-recovery-snapshot").textContent).journalState, 1);
    assert.equal(calls.length, 0);
    await f.root.querySelector("#btn-confirm-fuel-recovery").onclick();
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], review);
    assert.match(f.root.querySelector("#fuel-recovery-status").textContent, /OLD FUEL SELECTION WILL NOT BE REPLAYED/);
    await f.root.querySelector("#btn-confirm-fuel-recovery").onclick();
    assert.equal(calls.length, 1);
    assert.deepEqual(f.writes, []);
});

test("parked leakage recovery requires review and one explicit confirmation", async () => {
    const f = fixture(), calls = [];
    const review = {status:"parked_review",title:metadata.mappings[0].title,savedRevision:3,code:1,
        savedChecksum:"0123456789abcdef",state:{values:metadata.fields.map(() => 0)}};
    f.values.set("TITLE",review.title);
    for (const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"])
        f.values.set("FUEL TANK " + name + " QUANTITY", 42);
    f.page.logClient = {reviewParkedLeak:async () => review,
        recoverParkedLeak:async (...args) => {calls.push(args);return {status:"parked_recovered"};}};
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.equal(calls.length,0);
    await f.root.querySelector("#btn-review-parked-leak").onclick();
    assert.equal(calls.length,0);
    assert.equal(JSON.parse(f.root.querySelector("#parked-leak-snapshot").textContent).interruptedTransaction,true);
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],review);
    assert.deepEqual(Array.from(calls[0][1]),[42,42,42,42]);
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.equal(calls.length,1);
    assert.match(f.root.querySelector("#parked-leak-status").textContent,/RELOAD AIRCRAFT/);
    assert.deepEqual(f.writes,[]);
    await f.root.querySelector("#btn-review-parked-leak").onclick();
    f.page.parkedRecovery.expires = 0;
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.equal(calls.length,1);
    assert.match(f.root.querySelector("#parked-leak-status").textContent,/EXPIRED/);
    f.page.logClient.recoverParkedLeak = async () => {calls.push("unknown");throw new Error("lost_reply");};
    await f.root.querySelector("#btn-review-parked-leak").onclick();
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.equal(calls.length,2);
    assert.match(f.root.querySelector("#parked-leak-status").textContent,/DO NOT RETRY/);
});

test("confirmed fuel change reports restart requested rather than claiming owner ready", async () => {
    const f = fixture();
    const review = {status:"parked_review",title:metadata.mappings[0].title,savedRevision:3,code:0,
        savedChecksum:"0123456789abcdef",state:{values:metadata.fields.map(() => 0)}};
    f.values.set("TITLE",review.title);
    for (const name of ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"])
        f.values.set("FUEL TANK " + name + " QUANTITY", 42);
    f.page.logClient = {reviewParkedLeak:async () => review,
        recoverParkedLeak:async () => ({status:"parked_recovered_resume"})};
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-review-parked-leak").onclick();
    await f.root.querySelector("#btn-confirm-parked-leak").onclick();
    assert.match(f.root.querySelector("#parked-leak-status").textContent,/OWNER RESTART REQUESTED; VERIFY OWNER READY/);
    assert.deepEqual(f.writes,[]);
});

test("legacy fuel recovery displays the saved marker and requires confirmation", async () => {
    const f = fixture(), title = metadata.mappings[0].title, calls = [];
    f.values.set("TITLE", title);
    const review = {status:"journal_review",title,savedRevision:3,savedChecksum:"0123456789abcdef",
        state:{values:[],controls:[],log:["LOVIS_FUEL_RESTORE:old:ACTIVE"]}};
    f.page.logClient = {
        reviewFuelJournal: async () => ({status:"fuel_journal_absent",title}),
        reviewSavedJournal: async () => review,
        recoverLegacyFuel: async (...args) => { calls.push(args); }
    };
    f.page.onAfterRender(null);
    await f.root.querySelector("#btn-review-fuel-journal").onclick();
    assert.deepEqual(JSON.parse(f.root.querySelector("#fuel-recovery-snapshot").textContent).legacyMarkers,
        review.state.log);
    assert.equal(calls.length, 0);
    await f.root.querySelector("#btn-confirm-fuel-recovery").onclick();
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], review);
    assert.deepEqual(f.writes, []);
});

test("generator snapshot refuses invalid readings and changed owner identity without a copyable result", async () => {
    const f = fixture();
    const identity = { title: "Test Classic", variant: "classic", incarnation: "current", epoch: 1 };
    f.values.set("TITLE", identity.title);
    let replaced = false;
    f.page.logClient = {
        inspectDriver: async () => replaced ? { ...identity, incarnation: "replaced" } : identity,
        prepareGeneratorTest: async generator => ({ ...identity, generator, testId: "b".repeat(32), action: "apply", confirm: false }),
        read: async () => ({ status: "log_read", title: identity.title, epoch: 1,
            sequence: 1, state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] } }),
        readCheckpoint: async () => ({ savedRevision: 1, savedChecksum: "0123456789abcdef", sequence: 1,
            state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] } })
    };
    f.page.onAfterRender(null);
    f.values.set("L:Lovis_Fail_Gen1", 2);
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /invalid_read:L:Lovis_Fail_Gen1/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    f.values.set("L:Lovis_Fail_Gen1", 0);
    f.page.logClient.read = async () => {
        replaced = true;
        return { status: "log_read", title: identity.title, epoch: 1,
            sequence: 1, state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] } };
    };
    await f.root.querySelector("#btn-prepare-generator2").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /identity_changed/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    replaced = false;
    f.page.logClient.read = async () => ({ status: "log_read", title: identity.title, epoch: 1,
        sequence: 2, state: { values: [], controls: [], log: [] } });
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /owner_unavailable/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    f.page.logClient.read = async () => ({ status: "log_read", title: identity.title, epoch: 1,
        sequence: 2, state: { values: metadata.fields.map(() => 0), controls: metadata.controls.map(() => 0), log: [] } });
    f.page.logClient.readCheckpoint = async () => { throw new Error("checkpoint_read_unavailable"); };
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /checkpoint_read_unavailable/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    f.page.logClient.readCheckpoint = async () => ({ savedRevision: 1, savedChecksum: "0123456789abcdef",
        sequence: 2, state: { values: [], controls: [], log: [] } });
    await f.root.querySelector("#btn-prepare-generator1").onclick();
    assert.match(f.root.querySelector("#generator-preparation-status").textContent, /owner_unavailable/);
    assert.equal(f.root.querySelector("#btn-copy-generator-snapshot").disabled, true);
    assert.deepEqual(f.writes, []);
});

test("snapshot copy uses the legacy clipboard only when available and reports refusal", async () => {
    for (const refused of [false, true]) {
        const f = fixture(true, { legacyClipboard: true, refuseLegacyClipboard: refused });
        f.page.generatorSnapshot = '{"test":"read-only"}';
        await f.page.copyGeneratorSnapshot();
        const status = f.root.querySelector("#generator-preparation-status").textContent;
        if (refused) {
            assert.match(status, /COPY FAILED.*clipboard_copy_refused/);
            assert.deepEqual(f.copies, []);
        } else {
            assert.match(status, /SNAPSHOT COPIED/);
            assert.deepEqual(f.copies, ['{"test":"read-only"}']);
        }
        assert.deepEqual(f.writes, []);
    }
});

test("maintenance actions require an initialized persistence gauge and valid ramp state", () => {
    const f = fixture();
    f.values.set("SIM ON GROUND", 1);
    f.values.set("BRAKE PARKING INDICATOR", 1);
    f.values.set("L:Lovis_Persistence_Ready", 0);
    f.page.onAfterRender(null);
    const service = f.root.querySelector("#btn-service");
    assert.equal(service.disabled, true);
    assert.match(f.root.querySelector("#ramp-status").textContent, /PERSISTENCE.*NOT READY/);
    service.onclick();
    assert.deepEqual(f.writes, []);

    f.values.set("L:Lovis_Persistence_Ready", 2);
    f.tick();
    assert.equal(service.disabled, false);
    service.onclick();
    assert.deepEqual(f.writes, [["L:Lovis_Service_Aircraft", "bool", 1]]);

    f.values.set("L:Lovis_Persistence_Ready", -2);
    service.onclick();
    assert.equal(f.writes.length, 1, "A stale enabled button must not submit a command");
    f.tick();
    assert.equal(service.disabled, true);

    f.values.set("L:Lovis_Persistence_Ready", 1);
    f.values.set("GENERAL ENG RPM:1", NaN);
    f.tick();
    assert.equal(service.disabled, true);
    service.onclick();
    assert.equal(f.writes.length, 1);
});

test("CART controls are rendered in Settings, not Line Servicing", () => {
    const tree = fixture().page.render();
    const find = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node.props && node.props.id === id) return node;
        for (const child of node.children || []) {
            const result = find(child, id);
            if (result) return result;
        }
        return null;
    };
    const settings = find(tree, "tab-settings");
    const service = find(tree, "tab-service");
    assert.ok(settings && service);
    for (const id of ["cart-mode-0", "cart-mode-1", "cart-mode-2", "cart-status"]) {
        assert.ok(find(settings, id), id + " is in Settings");
        assert.equal(find(service, id), null, id + " is not in Line Servicing");
    }
});

test("EFB pages follow the five-tab layout without dropping or misplacing controls", () => {
    const tree = fixture().page.render();
    const find = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node.props && node.props.id === id) return node;
        for (const child of node.children || []) {
            const result = find(child, id);
            if (result) return result;
        }
        return null;
    };
    const contains = (node, id) => !!find(node, id);
    const primaryTabs = [];
    const visit = node => {
        if (!node || typeof node !== "object") return;
        if (node.props && String(node.props.class || "").split(/\s+/).includes("lovis-tab-btn"))
            primaryTabs.push(node.props["data-tab"]);
        for (const child of node.children || []) visit(child);
    };
    visit(tree);
    assert.deepEqual(primaryTabs, ["tab-dispatch", "tab-service", "tab-flight", "tab-shop", "tab-settings"]);
    assert.ok(contains(find(tree, "tab-dispatch"), "btn-parking-return"));
    assert.ok(contains(find(tree, "tab-dispatch"), "planning-balance"));
    assert.ok(contains(find(tree, "tab-dispatch"), "planning-balance-page"));
    assert.equal(contains(find(tree, "tab-service"), "planning-balance"), false);
    assert.equal(contains(find(tree, "tab-service"), "planning-balance-page"), false);
    assert.equal(find(tree, "tab-service") && contains(find(tree, "tab-service"), "btn-parking-return"), false);
    const servicingPage = find(find(tree, "tab-service"), "service-servicing-page");
    assert.ok(contains(servicingPage, "supplies-grid"));
    assert.ok(contains(find(tree, "tab-service"), "service-safety"));
    assert.ok(contains(find(tree, "tab-service"), "service-cold"));
    assert.equal(contains(find(tree, "tab-service"), "maintenance-supply-actions"), false);
    assert.equal(contains(find(tree, "tab-service"), "btn-supply-prev"), false);
    assert.equal(contains(find(tree, "tab-service"), "btn-supply-next"), false);
    assert.ok(contains(find(tree, "shop-servicing-page"), "maintenance-supply-actions"));
    assert.ok(contains(find(tree, "shop-servicing-page"), "supply-confirmation"));
    assert.ok(contains(find(tree, "tab-flight"), "flight-section-squawks"));
    assert.ok(contains(find(tree, "flight-squawks-page"), "pilot-squawk-reports"));
    assert.ok(contains(find(tree, "tab-shop"), "shop-log"));
    assert.ok(contains(find(tree, "tab-shop"), "tab-log"));
    assert.ok(contains(find(tree, "shop-servicing-page"), "btn-oxygen"));
    assert.equal(contains(find(tree, "tab-service"), "btn-oxygen"), false);
    assert.equal(contains(find(tree, "shop-inspections-page"), "wear-group"), false);
    assert.ok(contains(find(tree, "settings-preferences"), "wear-group"));
    assert.ok(contains(find(tree, "settings-fault-tests"), "failure-effects"));
});

test("Dispatch can be selected as the saved default page", () => {
    const f=fixture(true,{storage:new Map([["LOVIS_DC3_EFB_DEFAULT_TAB","tab-dispatch"]])});
    f.page.onAfterRender();
    assert.equal(f.page.activeTab,"tab-dispatch");
    assert.equal(f.tabs.find(tab=>tab.dataset.tab==="tab-dispatch").attributes["aria-pressed"],"true");
    assert.deepEqual(f.writes,[]);
});

test("reorganized subpages switch in place without issuing aircraft writes", () => {
    const f = fixture();
    f.page.onAfterRender(null);
    f.root.querySelector("#service-safety").onclick();
    assert.equal(f.root.querySelector("#service-safety-page").hidden, false);
    assert.equal(f.root.querySelector("#service-servicing-page").hidden, true);
    f.root.querySelector("#service-cold").onclick();
    assert.equal(f.root.querySelector("#service-cold-page").hidden, false);
    f.tabs[1].onclick();
    f.values.set("L:Lovis_Fault_Eng1", 1);
    f.root.querySelector("#flight-section-squawks").onclick();
    assert.equal(f.root.querySelector("#flight-squawks-page").hidden, false);
    assert.equal(f.root.querySelector("#flight-active-page").hidden, true);
    assert.equal(typeof f.root.querySelector("#btn-open-squawk-history").onclick,"function");
    f.tabs[2].onclick();
    f.root.querySelector("#shop-log").onclick();
    assert.equal(f.root.querySelector("#tab-log").hidden, false);
    assert.deepEqual(f.writes, []);
});

test("CART settings show connection separately and wait for confirmation", async () => {
    const f = fixture();
    f.values.set("L:Lovis_Cart_Status", 1);
    f.values.set("ELECTRICAL MASTER BATTERY:2", 1);
    f.page.onAfterRender(null);
    const unavailable = f.root.querySelector("#cart-mode-1");
    assert.equal(unavailable.disabled, false);
    assert.match(f.root.querySelector("#cart-status").textContent, /CART CONNECTED/);
    await unavailable.onclick();
    assert.deepEqual(f.writes, [["L:Lovis_Cart_Request", "number", 2]]);
    assert.equal(unavailable.disabled, true);
    f.values.set("L:Lovis_Cart_Mode", 1);
    f.values.set("L:Lovis_Cart_Unavailable", 1);
    f.values.set("L:Lovis_Cart_Receipt", 1);
    f.tick();
    assert.equal(unavailable.attributes["aria-pressed"], "true");
    assert.match(f.root.querySelector("#cart-status").textContent, /CART CONNECTED.*NEW CART CONNECTION UNAVAILABLE/);
    f.values.set("L:Lovis_Cart_Status", 5);
    f.tick();
    assert.equal(unavailable.disabled, true);
    assert.match(f.root.querySelector("#cart-status").textContent, /SETTING ERROR/);
});

test("CART setting reports a rejected request", async () => {
    const f = fixture(true, { failWrite: true });
    f.values.set("L:Lovis_Cart_Status", 1);
    f.page.onAfterRender(null);
    await f.root.querySelector("#cart-mode-2").onclick();
    assert.match(f.root.querySelector("#cart-status").textContent, /REQUEST FAILED.*write_refused/);
    assert.ok(f.errors.length);
    assert.equal(f.writes.length, 0);
});

function washFixture(options={}) {
    const f=fixture(true,{immediateTimeout:true,...options});
    for(const name of ["SIM ON GROUND","BRAKE PARKING INDICATOR","MOTION SIMULATION"])f.values.set(name,1);
    f.values.set("TITLE",metadata.mappings[0].title);
    f.page.ownerReceipt.title=metadata.mappings[0].title;
    for(const name of ["REGULAR","RUNWAY","MUD","LEAKS","DUST"])f.values.set(name+" DIRT PCT",0.6);
    f.page.onAfterRender(null);
    return f;
}
test("manual aircraft wash replaces ground cleanup and never runs as part of replenishment",async()=>{
    const f=washFixture({setSimVar:(args,values)=>values.set(args[0],args[2])});
    const rendered=JSON.stringify(f.page.render());
    assert.match(rendered,/WASH AIRCRAFT/);
    assert.doesNotMatch(rendered,/btn-clean-spill|CLEAN LEFT GROUND SPILL|CLEAN RIGHT GROUND SPILL|spill-clean-status/);
    f.root.querySelector("#btn-service").onclick();
    assert.deepEqual(f.writes,[["L:Lovis_Service_Aircraft","bool",1]]);
    f.writes.length=0;
    for(const [name,value] of [["SCRATCHES DIRT PCT",0.7],["L:Lovis_Eng1_Oil_Gal",14],
        ["L:Lovis_Oil_Pan_Content_1",2],["L:Lovis_Fuel_Puddle_1",0.5],["L:Lovis_Eng1_Health",60]])f.values.set(name,value);
    await f.root.querySelector("#btn-wash-aircraft").onclick();
    assert.deepEqual(f.writes,["REGULAR","RUNWAY","MUD","LEAKS","DUST"].map(name=>[name+" DIRT PCT","Percent over 100",0]));
    assert.match(f.root.querySelector("#wash-aircraft-status").textContent,/VERIFIED CLEAN/);
    for(const [name,value] of [["SCRATCHES DIRT PCT",0.7],["L:Lovis_Eng1_Oil_Gal",14],
        ["L:Lovis_Oil_Pan_Content_1",2],["L:Lovis_Fuel_Puddle_1",0.5],["L:Lovis_Eng1_Health",60]])assert.equal(f.values.get(name),value);
});
test("wash accepts the observed regular dirt floor but not larger or other residuals",async()=>{
    for(const [name,residual,clean] of [
        ["REGULAR DIRT PCT",0.00001,true],
        ["REGULAR DIRT PCT",0.00002,false],
        ["LEAKS DIRT PCT",0.00001,false]
    ]) {
        const f=washFixture({setSimVar:(args,values)=>values.set(args[0],args[0]===name?residual:args[2])});
        await f.root.querySelector("#btn-wash-aircraft").onclick();
        assert.match(f.root.querySelector("#wash-aircraft-status").textContent,
            clean?/VERIFIED CLEAN/:/native_wash_not_confirmed/,name+" "+residual);
        assert.equal(f.writes.length,5,"Residual checking must not retry writes");
    }
});
test("wash refuses stale ramp conditions and does not report ignored native writes as success",async()=>{
    for(const [name,value] of [["L:Lovis_Persistence_Ready",0],["SIM ON GROUND",0],
        ["BRAKE PARKING INDICATOR",0],["GENERAL ENG RPM:1",1],["GENERAL ENG STARTER:2",1],
        ["GROUND VELOCITY",0.5],["MOTION SIMULATION",0],["LEAKS DIRT PCT",NaN]]) {
        const f=washFixture();
        f.values.set(name,value);
        await f.root.querySelector("#btn-wash-aircraft").onclick();
        assert.equal(f.writes.length,0,name);
        assert.match(f.root.querySelector("#wash-aircraft-status").textContent,/WASH NOT VERIFIED/,name);
    }
    const ignored=washFixture();
    await ignored.root.querySelector("#btn-wash-aircraft").onclick();
    assert.equal(ignored.writes.length,5,"Readback polling must not retry writes");
    assert.match(ignored.root.querySelector("#wash-aircraft-status").textContent,/native_wash_not_confirmed/);
    assert.ok(ignored.errors.length);
    const refused=washFixture({failWrite:true});
    await refused.root.querySelector("#btn-wash-aircraft").onclick();
    assert.match(refused.root.querySelector("#wash-aircraft-status").textContent,/write_refused/);
    assert.equal(refused.writes.length,0);
});
test("wash control explains and visually exposes the owner and ramp locks",()=>{
    const f=washFixture();
    const button=f.root.querySelector("#btn-wash-aircraft");
    const status=f.root.querySelector("#wash-aircraft-status");
    assert.equal(button.disabled,false);
    f.values.set("L:Lovis_Persistence_Ready",0);
    f.page.refresh();
    assert.equal(button.disabled,true);
    assert.match(status.textContent,/WASH LOCKED: PERSISTENCE GAUGE NOT READY/);
    f.values.set("L:Lovis_Persistence_Ready",2);
    f.values.set("MOTION SIMULATION",0);
    f.page.refresh();
    assert.equal(button.disabled,true);
    assert.match(status.textContent,/WASH LOCKED:.*UNPAUSE/);
    const css=fs.readFileSync(path.join(__dirname,"..","html_ui","efb_ui","efb_apps",
        "LovisDC3Logbook","LovisDC3Logbook.css"),"utf8");
    assert.match(css,/\.lovis-stamp-btn:disabled\s*\{[^}]*opacity:\s*0\.4/);
});
test("wash stops further writes after an identity change or closing the page",async()=>{
    for(const close of [false,true]) {
        let f;
        f=washFixture({setSimVar:()=>{
            if(close)f.page.onClose();
            else f.values.set("TITLE","another aircraft");
        }});
        await f.root.querySelector("#btn-wash-aircraft").onclick();
        if(close)f.page.onOpen();
        assert.equal(f.writes.length,1);
        assert.match(f.root.querySelector("#wash-aircraft-status").textContent,
            close?/WASH STOPPED/:/aircraft_changed/);
    }
});

test("line service preheat requests the selected mode and permits cancellation", async () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis DC-3 Retrofit");
    f.page.ownerReceipt.title = "LoVis DC-3 Retrofit";
    f.values.set("SIM ON GROUND", 1);
    f.values.set("BRAKE PARKING INDICATOR", 1);
    f.page.onAfterRender(null);
    const button = f.root.querySelector("#btn-preheat");
    const accelerated = f.root.querySelector("#preheat-mode-2");
    const normal = f.root.querySelector("#preheat-mode-3");
    assert.equal(accelerated.attributes["aria-pressed"], "true");
    assert.equal(button.disabled, false);
    normal.onclick();
    assert.equal(normal.attributes["aria-pressed"], "true");
    assert.equal(accelerated.attributes["aria-pressed"], "false");
    await button.onclick();
    assert.deepEqual(f.writes, [["L:Lovis_Preheat_Request", "number", 3]]);
    assert.equal(button.disabled, true);
    f.values.set("L:Lovis_Preheat_Status", 1);
    f.values.set("L:Lovis_Preheat_Connected", 1);
    f.values.set("L:Lovis_Preheat_Progress", 25);
    f.values.set("L:Lovis_Preheat_Remaining", 225);
    f.values.set("ENG OIL TEMPERATURE:1", 12);
    f.values.set("ENG CYLINDER HEAD TEMPERATURE:1", 15);
    f.tick();
    assert.match(f.root.querySelector("#preheat-status").textContent, /25%/);
    assert.match(f.root.querySelector("#preheat-status").textContent, /3:45 REMAINING/);
    assert.match(f.root.querySelector("#preheat-temperatures").textContent, /ENG 1 OIL \/ CHT: 12 C \/ 15 C/);
    assert.equal(button.textContent, "DISCONNECT ENGINE PREHEAT");
    f.values.set("L:Lovis_Preheat_Status", 2);
    f.tick();
    assert.equal(button.textContent, "DISCONNECT ENGINE PREHEAT");
    assert.equal(normal.disabled, true);
    assert.match(f.root.querySelector("#preheat-status").textContent, /HEAT MAINTAINED/);
    await button.onclick();
    assert.deepEqual(f.writes[1], ["L:Lovis_Preheat_Request", "number", 4]);
    f.values.set("L:Lovis_Preheat_Status", 3);
    f.values.set("L:Lovis_Preheat_Connected", 0);
    f.tick();
    assert.match(f.root.querySelector("#preheat-status").textContent, /DISCONNECTED/);
    f.values.set("GENERAL ENG STARTER ACTIVE:1", 1);
    f.tick();
    assert.equal(button.disabled, true);
    await button.onclick();
    assert.equal(f.writes.length, 2);
});

test("classic preheat requires covers and warns independently of the heater", async () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis DC-3 Classic");
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    f.values.set("SIM ON GROUND", 1);
    f.values.set("BRAKE PARKING INDICATOR", 1);
    f.values.set("L:Lovis_Engine_Covers_Status", 1);
    f.page.onAfterRender();
    const heater = f.root.querySelector("#btn-preheat");
    assert.equal(heater.disabled, true);
    assert.match(f.root.querySelector("#preheat-status").textContent, /INSTALL ENGINE COVERS/);
    f.values.set("L:Lovis_Engine_Covers_Installed", 1);
    f.tick();
    assert.equal(heater.disabled, false);
    assert.match(f.root.querySelector("#preheat-cover-warning").textContent, /REMOVE BEFORE START/);
    await heater.onclick();
    assert.deepEqual(f.writes.filter(([name]) => name === "L:Lovis_Preheat_Request"),
        [["L:Lovis_Preheat_Request", "number", 2]]);
});

test("stopped heating remains connected and can be disconnected while a starter is active", async () => {
    const f = fixture();
    f.values.set("SIM ON GROUND", 1);
    f.values.set("BRAKE PARKING INDICATOR", 1);
    f.values.set("GENERAL ENG STARTER ACTIVE:1", 1);
    f.values.set("L:Lovis_Preheat_Status", 4);
    f.values.set("L:Lovis_Preheat_Connected", 1);
    f.page.onAfterRender(null);
    const button = f.root.querySelector("#btn-preheat");
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, "DISCONNECT ENGINE PREHEAT");
    assert.match(f.root.querySelector("#preheat-status").textContent, /EQUIPMENT STILL CONNECTED/);
    await button.onclick();
    assert.deepEqual(f.writes, [["L:Lovis_Preheat_Request", "number", 4]]);
});

test("invalid ramp readings never unlock maintenance", () => {
    const f = fixture();
    f.values.set("SIM ON GROUND", 1);
    f.values.set("BRAKE PARKING INDICATOR", 1);
    f.page.onAfterRender(null);
    const service = f.root.querySelector("#btn-service");
    for (const [name, invalid] of [
        ["GENERAL ENG RPM:1", -1],
        ["GENERAL ENG RPM:2", -1],
        ["SIM ON GROUND", 2],
        ["BRAKE PARKING INDICATOR", 2]
    ]) {
        const previous = f.values.has(name) ? f.values.get(name) : 0;
        f.values.set(name, invalid);
        f.tick();
        assert.equal(service.disabled, true, name);
        assert.match(f.root.querySelector("#ramp-status").textContent, /UNAVAILABLE/);
        service.onclick();
        assert.deepEqual(f.writes, []);
        f.values.set(name, previous);
    }
});

test("stopped generator isolation is surfaced without writes or an airworthy fallback", () => {
    const f = fixture();
    f.values.set("L:1:Lovis_Gen1_Isolation_Enabled", 1);
    f.values.set("L:1:Lovis_Gen1_Isolation_State", 4);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems[1].onclick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML,
        /Generator isolation<\/td><td class="ink-red">STOPPED - REVIEW LINE<\/td><td>NOT INSTALLED/);
    f.values.set("L:1:Lovis_Gen1_Isolation_State", NaN);
    f.tick();
    assert.deepEqual(f.writes, []);
});

test("electrical diagnostics distinguish the cut-in request from an unavailable controller", () => {
    const f = fixture();
    f.values.set("L:1:Lovis_Gen1_Isolation_Enabled", 1);
    f.values.set("L:1:Lovis_Gen1_CutIn_Latched", 1);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems[1].onclick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML,
        /Cut-in latch<\/td><td>ON<\/td><td>NOT INSTALLED/);
    f.values.set("L:1:Lovis_Gen1_CutIn_Latched", NaN);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML,
        /Cut-in latch<\/td><td>N\/A<\/td><td>NOT INSTALLED/);
    assert.deepEqual(f.writes, []);
});

test("unreported internal fault flags do not create pilot reports", () => {
    const f = fixture();
    f.values.set("L:Lovis_Fault_Eng1", 8);
    f.values.set("L:Lovis_Fault_Eng2", NaN);
    f.page.onAfterRender(null);
    f.page.refreshPilotSquawks({status:"log_read",state:{log:[]}});
    const squawks = f.root.querySelector("#pilot-squawk-reports");
    assert.match(squawks.innerHTML, /NO OPEN PILOT REPORTS/);
    f.values.set("L:Lovis_Fault_Eng2", 0);
    f.values.set("L:Lovis_Fault_Eng1", 0);
    f.tick();
    assert.doesNotMatch(squawks.innerHTML, /ENG 1: GEN/);
});

test("diagnostics are opt-in, update while open, and never write simulator values", () => {
    const f = fixture();
    f.values.set("L:Lovis_Eng1_Oil_Gal", 0);
    f.values.set("L:Lovis_Eng2_Oil_Gal", 28.9183);
    f.values.set("L:Lovis_Fail_EngFPump1", 1);
    f.values.set("L:Lovis_Fault_Eng1", 0);
    f.values.set("L:DUCKWORKS_THROTTLE1_SET", 0.25);
    f.values.set("GENERAL ENG FUEL PUMP SWITCH:1", true);
    f.page.onAfterRender(null);
    assert.equal(f.page.activeTab, "tab-service");
    assert.equal(f.root.querySelector("#diagnostics-body").innerHTML, "");
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    let body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Oil quantity<\/td><td class="ink-red"[^>]*>0\.000 gal<\/td><td class="ink-ok"[^>]*>28\.918 gal<\/td>/);
    assert.match(body, /<td>Pump failure<\/td><td class="ink-red"[^>]*>ON<\/td><td>OFF<\/td>/);
    assert.match(body, /<td>Logged fault bits<\/td><td>0<\/td><td>0<\/td>/);
    assert.match(body, /<td>Pilot throttle<\/td><td>25\.0%<\/td>/);
    assert.match(body, /<td>Boost switch<\/td><td class="ink-ok"[^>]*>ON<\/td><td>OFF<\/td>/);
    f.values.set("L:Lovis_Fail_EngFPump1", 0);
    f.tick();
    body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Pump failure<\/td><td>OFF<\/td><td>OFF<\/td>/);
    f.tabs[0].onclick();
    const before = f.reads.filter(name => name === "L:Lovis_Fail_EngFPump1").length;
    f.tick();
    assert.equal(f.reads.filter(name => name === "L:Lovis_Fail_EngFPump1").length, before);
    f.page.onPause();
    assert.equal(f.cleared(), 42);
    assert.deepEqual(f.writes, []);
});

test("unavailable and failed diagnostic reads are explicit rather than healthy-looking zeros", () => {
    const missing = fixture(false);
    missing.page.onAfterRender(null);
    missing.page.flightPage = "diagnostics";
    missing.tabs[1].onclick();
    assert.match(missing.root.querySelector("#diagnostics-status").textContent, /API UNAVAILABLE/);
    assert.match(missing.root.querySelector("#diagnostics-body").innerHTML, /<td>Pump failure<\/td><td>N\/A<\/td><td>N\/A<\/td>/);

    const f = fixture();
    f.values.set("ENG FAILED:1", new Error("unavailable"));
    f.values.set("L:Lovis_Eng2_Oil_Gal", NaN);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /<td>Native failure<\/td><td>N\/A<\/td><td>OFF<\/td>/);
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /<td>Oil quantity<\/td><td class="ink-red"[^>]*>0\.000 gal<\/td><td>N\/A<\/td>/);
    assert.equal(f.errors.length, 1);
    assert.deepEqual(f.writes, []);
});

test("engine diagnostics show separate CHT handling references and takeoff exposure", () => {
    const f = fixture();
    f.values.set("L:Lovis_Eng1_HighCht_Seconds", 0);
    f.values.set("L:Lovis_Eng2_HighCht_Seconds", 15);
    f.values.set("L:Lovis_ContinuousChtLimit", 230);
    f.values.set("ENG CYLINDER HEAD TEMPERATURE:1", 175);
    f.values.set("ENG CYLINDER HEAD TEMPERATURE:2", 206);
    f.values.set("L:Lovis_Eng1_TakeoffPower_Seconds", 300);
    f.values.set("L:Lovis_Eng2_TakeoffPower_Seconds", 301);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    const body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.doesNotMatch(body, /Loaded maximum gross|Current gross weight/);
    assert.match(body, /CHT continuous reference<\/td><td colspan="2">230 C<\/td>/);
    assert.match(body, /CHT above continuous reference<\/td><td[^>]*>0 s<\/td><td class="ink-warn"[^>]*>15 s/);
    assert.match(body, /CHT takeoff reference<\/td><td class="ink-ok"[^>]*>120-205 C<\/td><td class="ink-warn"[^>]*>ABOVE 205 C/);
    assert.match(body, /CHT shutdown reference<\/td><td class="ink-warn"[^>]*>COOL BELOW 175 C/);
    assert.match(body, /Takeoff power exposure<\/td><td class="ink-warn"[^>]*>300 \/ 300 s<\/td><td class="ink-red"[^>]*>301 \/ 300 s/);
    assert.deepEqual(f.writes, []);
});

test("weight and balance diagnostics show native weight readings without writing controls", () => {
    const f = fixture();
    f.values.set("MAX GROSS WEIGHT", 31100);
    f.values.set("TOTAL WEIGHT", 27000);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems.find(button => button.dataset.system === "weight").onclick();
    const body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /Loaded maximum gross<\/td><td colspan="2">31100 lb<\/td>/);
    assert.match(body, /Current gross weight<\/td><td colspan="2">27000 lb<\/td>/);
    assert.doesNotMatch(body, /<td>RPM<\/td>/);
    assert.match(f.root.querySelector("#diagnostics-title").textContent, /WEIGHT \/ BALANCE/);
    assert.deepEqual(f.writes, []);
});

test("cruise planning selects chart bands and reports live engine data without writes", () => {
    const f = fixture();
    f.values.set("PRESSURE ALTITUDE", 3000);
    f.values.set("TOTAL WEIGHT", 20603);
    f.values.set("GENERAL ENG RPM:1", 1710);
    f.values.set("GENERAL ENG RPM:2", 1700);
    f.values.set("RECIP ENG MANIFOLD PRESSURE:1", 27.1);
    f.values.set("RECIP ENG MANIFOLD PRESSURE:2", 26.9);
    f.values.set("ENG FUEL FLOW GPH:1", 31);
    f.values.set("ENG FUEL FLOW GPH:2", 32);
    f.page.onAfterRender(null);
    f.page.flightPage = "cruise";
    f.tabs[1].onclick();
    assert.match(f.root.querySelector("#cruise-reference").textContent, /1700 RPM \/ 27\.0 INHG.*61 GAL\/HR/);
    assert.match(f.root.querySelector("#cruise-live").textContent, /63\.0 GAL\/HR/);
    f.values.set("PRESSURE ALTITUDE", 17000);
    f.tick();
    assert.match(f.root.querySelector("#cruise-reference").textContent, /UNAVAILABLE/);
    f.root.querySelector("#cruise-altitude").value = "0";
    f.root.querySelector("#cruise-weight").value = "0";
    f.root.querySelector("#cruise-altitude").onchange();
    assert.match(f.root.querySelector("#cruise-reference").textContent, /1900 RPM \/ 30\.5 INHG.*79 GAL\/HR/);
    assert.deepEqual(f.writes, []);
});

test("weight planning projects payload and fuel changes without modifying the aircraft", () => {
    const f = fixture();
    f.values.set("PAYLOAD STATION COUNT", 11);
    f.values.set("EMPTY WEIGHT", 18135);
    f.values.set("TOTAL WEIGHT", 19675);
    f.values.set("MAX GROSS WEIGHT", 31100);
    f.values.set("CG PERCENT", 18);
    f.values.set("FUEL WEIGHT PER GALLON", 6);
    f.values.set("FUEL TOTAL QUANTITY", 200);
    f.values.set("FUEL TANK LEFT MAIN QUANTITY", 100);
    f.values.set("FUEL TANK RIGHT MAIN QUANTITY", 100);
    f.values.set("PAYLOAD STATION WEIGHT:1", 170);
    f.values.set("PAYLOAD STATION WEIGHT:2", 170);
    f.page.onAfterRender(null);
    f.tabs[4].onclick();
    f.root.querySelector("#planning-balance").onclick();
    assert.match(f.root.querySelector("#balance-result").textContent, /19675 LB.*18\.0%/);
    const cargo = f.root.querySelector("#plan-payload-10");
    cargo.value = "1000";
    cargo.oninput();
    assert.match(f.root.querySelector("#balance-result").textContent, /20675 LB.*26\.5%/);
    f.root.querySelector("#plan-fuel-0").value = "0";
    f.root.querySelector("#plan-fuel-0").oninput();
    assert.match(f.root.querySelector("#balance-result").textContent, /20075 LB/);
    f.root.querySelector("#plan-fuel-0").value = "203";
    f.root.querySelector("#plan-fuel-0").oninput();
    assert.match(f.root.querySelector("#balance-result").textContent, /INVALID PLAN/);
    f.root.querySelector("#plan-reset").onclick();
    assert.equal(cargo.value, "");
    assert.match(f.root.querySelector("#balance-result").textContent, /19675 LB.*18\.0%/);
    f.values.set("TOTAL WEIGHT", 21000);
    f.tick();
    assert.match(f.root.querySelector("#balance-result").textContent, /DO NOT MATCH/);
    assert.deepEqual(f.writes, []);
});

test("weight display follows live and planned values and clears unavailable projections", () => {
    const f = loadingFixture();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "18.0% REFERENCE CHORD");
    assert.equal(f.root.querySelector("#balance-graphic-planned").textContent, "18.0% APPROX.");
    const liveMarker = f.root.querySelector("#balance-marker-live");
    const plannedMarker = f.root.querySelector("#balance-marker-planned");
    assert.equal(liveMarker.hidden, false);
    assert.equal(plannedMarker.hidden, false);
    assert.equal(liveMarker.style.top, "33.980%");
    assert.equal(plannedMarker.style.top, "33.980%");
    assert.equal(f.root.querySelector("#plan-live-payload-0").textContent, "LIVE: 170.0 LB");
    assert.equal(f.root.querySelector("#plan-live-fuel-0").textContent, "LIVE: 100.0 GAL");
    const input = f.root.querySelector("#plan-payload-10");
    input.value = "1000";
    input.oninput();
    assert.equal(f.root.querySelector("#balance-graphic-planned").textContent, "26.5% APPROX.");
    assert.ok(parseFloat(plannedMarker.style.top) > parseFloat(liveMarker.style.top));
    f.values.set("TOTAL WEIGHT", 21000);
    f.tick();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "18.0% REFERENCE CHORD");
    assert.equal(f.root.querySelector("#balance-graphic-planned").textContent, "UNAVAILABLE");
    assert.equal(liveMarker.hidden, false);
    assert.equal(plannedMarker.hidden, true);
    f.values.set("CG PERCENT", new Error("unavailable"));
    f.tick();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "UNAVAILABLE");
    assert.equal(f.root.querySelector("#balance-graphic-planned").textContent, "UNAVAILABLE");
    assert.equal(liveMarker.hidden, true);
    assert.equal(plannedMarker.hidden, true);
    assert.deepEqual(f.writes, []);
});

test("CG plot places documented forward and aft MAC positions and clears invalid plans", () => {
    const f = loadingFixture();
    const liveMarker = f.root.querySelector("#balance-marker-live");
    const plannedMarker = f.root.querySelector("#balance-marker-planned");
    f.values.set("CG PERCENT", 11);
    f.tick();
    assert.equal(liveMarker.style.top, "32.748%");
    f.values.set("CG PERCENT", 28);
    f.tick();
    assert.equal(liveMarker.style.top, "35.739%");
    const input = f.root.querySelector("#plan-fuel-0");
    input.value = "-1";
    input.oninput();
    assert.equal(liveMarker.hidden, false);
    assert.equal(plannedMarker.hidden, true);
    assert.deepEqual(f.writes, []);
});

test("CG plot displays the shipped forward and aft limits for the selected airframe", () => {
    const f = loadingFixture();
    const forward = f.root.querySelector("#balance-limit-forward");
    const aft = f.root.querySelector("#balance-limit-aft");
    for (const [title, folder, aftPosition] of [
        ["LoVis C-47 - NATS - Classic", "lovis-c47", "35.739%"],
        ["LoVis C-47 - Cargo Configuration - Classic", "lovis-c47-cargo", "35.739%"],
        ["LoVis C-47 - Troop Configuration - Retrofit", "lovis-c47-troop", "35.739%"],
        ["LoVis DC-3 Classic", "lovis-dc3", "35.563%"],
        ["LoVis DC-3 - Cargo Configuration - Classic", "lovis-dc3-cargo", "35.563%"],
        ["LoVis DC-3 - 21-Seat Configuration - Classic", "lovis-dc3-21-seat", "35.563%"],
        ["LoVis DC-3 - 28-Seat Configuration - Retrofit", "lovis-dc3-28-seat", "35.563%"],
        ["LoVis DC-3 - Sleeper Configuration - Classic", "lovis-dc3-sleeper", "35.563%"]
    ]) {
        f.values.set("TITLE", title);
        f.tick();
        const config = fs.readFileSync(path.join(__dirname, "..", "SimObjects", "Airplanes",
            folder, "flight_model.cfg"), "utf8");
        const percent = name => Number(config.match(new RegExp("^CG_" + name +
            "_limit\\s*=\\s*([0-9.]+)", "m"))[1]) * 100;
        assert.equal(f.root.querySelector("#balance-limit-forward-value").textContent,
            percent("forward").toFixed(1) + "% MAC", title);
        assert.equal(f.root.querySelector("#balance-limit-aft-value").textContent,
            percent("aft").toFixed(1) + "% MAC", title);
        assert.equal(forward.hidden, false);
        assert.equal(aft.hidden, false);
        assert.equal(forward.style.top, "32.748%");
        assert.equal(aft.style.top, aftPosition);
    }
    f.values.set("TITLE", "Unrecognized aircraft");
    f.tick();
    assert.equal(forward.hidden, true);
    assert.equal(aft.hidden, true);
    assert.equal(f.root.querySelector("#balance-limit-forward-value").textContent, "UNAVAILABLE");
    assert.equal(f.root.querySelector("#balance-limit-aft-value").textContent, "UNAVAILABLE");
    f.values.set("TITLE", new Error("identity unavailable"));
    f.page.refreshPlanning();
    assert.equal(forward.hidden, true);
    assert.equal(aft.hidden, true);
    assert.deepEqual(f.writes, []);
});

test("weight page renders physical fuel labels, individual station fields and the aircraft artwork", () => {
    const f = fixture();
    const tree = f.page.render();
    const nodes = [];
    const visit = node => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) { node.forEach(visit); return; }
        nodes.push(node);
        (node.children || []).forEach(visit);
    };
    visit(tree);
    const byId = id => nodes.find(node => node.props && node.props.id === id);
    for (let i = 0; i < 11; i++) {
        assert.ok(byId("plan-payload-" + i));
        assert.ok(byId("plan-live-payload-" + i));
    }
    for (const [i, label] of [[0, "LEFT AUX"], [1, "RIGHT AUX"], [2, "LEFT MAIN"], [3, "RIGHT MAIN"]]) {
        const field = nodes.find(node => node.type === "label" && node.props && node.props.for === "plan-fuel-" + i);
        assert.ok(field);
        assert.match(field.children[0].children[0], new RegExp("^" + label));
        assert.ok(byId("plan-live-fuel-" + i));
    }
    assert.ok(nodes.some(node => node.type === "img" &&
        node.props.src.endsWith("/Assets/dc3-planform.svg")));
    assert.ok(byId("balance-limit-forward"));
    assert.ok(byId("balance-limit-aft"));
});

function loadingFixture(options = {}) {
    const f = fixture(true, { immediateTimeout: true, ...options });
    for (const [name, value] of [
        ["TITLE", "LoVis C-47 - NATS - Classic"], ["SIM ON GROUND", 1], ["L:Lovis_Cabin_Layout", 1],
        ["BRAKE PARKING INDICATOR", 1], ["PAYLOAD STATION COUNT", 11],
        ["EMPTY WEIGHT", 18135], ["TOTAL WEIGHT", 19675], ["MAX GROSS WEIGHT", 31100],
        ["CG PERCENT", 18], ["FUEL WEIGHT PER GALLON", 6], ["FUEL TOTAL QUANTITY", 200],
        ["FUEL TANK LEFT MAIN QUANTITY", 100], ["FUEL TANK RIGHT MAIN QUANTITY", 100],
        ["PAYLOAD STATION WEIGHT:1", 170], ["PAYLOAD STATION WEIGHT:2", 170]
    ]) f.values.set(name, value);
    f.page.onAfterRender(null);
    f.tabs[4].onclick();
    f.root.querySelector("#planning-balance").onclick();
    return f;
}

test("Dispatch switches between parking and weight planning without aircraft writes", () => {
    const f = loadingFixture();
    assert.equal(f.root.querySelector("#planning-balance-page").hidden, false);
    assert.equal(f.root.querySelector("#dispatch-parking-page").hidden, true);
    assert.equal(f.root.querySelector("#planning-balance").attributes["aria-pressed"], "true");
    f.root.querySelector("#dispatch-parking").onclick();
    assert.equal(f.root.querySelector("#dispatch-parking-page").hidden, false);
    assert.equal(f.root.querySelector("#planning-balance-page").hidden, true);
    f.values.set("CG PERCENT", 19);
    f.root.querySelector("#planning-balance").onclick();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "19.0% REFERENCE CHORD");
    f.tabs[0].onclick();
    f.values.set("CG PERCENT", 20);
    f.tick();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "19.0% REFERENCE CHORD");
    f.tabs[4].onclick();
    assert.equal(f.root.querySelector("#balance-graphic-live").textContent, "20.0% REFERENCE CHORD");
    assert.deepEqual(f.writes, []);
});

test("cabin model changes passenger station labels to cargo zones without changing loads", () => {
    const f = loadingFixture();
    f.values.set("L:Lovis_Cabin_Layout", 1);
    f.tick();
    assert.equal(f.root.querySelector("#plan-name-payload-2").textContent, "CARGO D / ZONE 1 (LB; D MAX 3000 SHARED)");
    assert.equal(f.root.querySelector("#plan-name-payload-9").textContent, "FORWARD CARGO B (LB; B MAX 800)");
    f.values.set("L:Lovis_Cabin_Layout", 2);
    f.tick();
    assert.match(f.root.querySelector("#plan-name-payload-2").textContent, /SEATS ROW 1/);
    f.values.set("L:Lovis_Cabin_Layout", 0);
    f.tick();
    assert.equal(f.root.querySelector("#plan-name-payload-2").textContent, "STATION 3 (LB)");
    assert.deepEqual(f.writes, []);
});

test("each LoVis cabin model publishes its actual cargo or passenger layout", () => {
    for (const [model, interior, layout] of [
        ["LovisCargo", "model.Cargo/dc3_Cargo_interior.xml", 1],
        ["LovisCargoRetrofit", "model.cargoMOD/dc3_Cargo_interior.xml", 1],
        ["LovisPax", "model.PaxLeftDoor/dc3PAXL_interior.xml", 2],
        ["LovisPaxRetrofit", "model.PaxLeftDoorMOD/dc3PAXL_interior.xml", 2],
        ["LovisPaxRight", "model.PaxRightDoor/dc3PAXR_interior.xml", 2],
        ["LovisPaxCargo", "model.PaxCargo/dc3_PaxCargo_interior.xml", 2],
        ["LovisPaxCargoRetrofit", "model.PaxCargoMOD/dc3_PaxCargo_interior.xml", 2]
    ]) {
        const base = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-dc3");
        const cfg = fs.readFileSync(path.join(base, "model." + model, "model.cfg"), "utf8");
        assert.ok(cfg.replace(/\\/g, "/").includes(interior), model);
        const xml = fs.readFileSync(path.join(base, ...interior.split("/")), "utf8");
        assert.match(xml, new RegExp("<UPDATE_CODE>" + layout + " \\(&gt;L:Lovis_Cabin_Layout, number\\)</UPDATE_CODE>"));
    }
});

test("apply sends only entered changes and confirms simulator readbacks", async () => {
    const f = loadingFixture({ setSimVar: ([name, , value], values) => values.set(name, value) });
    f.root.querySelector("#plan-payload-10").value = "1000";
    f.root.querySelector("#plan-fuel-0").value = "120";
    assert.deepEqual(f.writes, []);
    await f.root.querySelector("#plan-apply").onclick();
    assert.deepEqual(f.writes.map(args => [...args]), [
        ["PAYLOAD STATION WEIGHT:11", "pounds", 1000],
        ["FUEL TANK LEFT MAIN QUANTITY", "gallons", 120]
    ]);
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /READBACKS CONFIRMED/);
    assert.equal(f.root.querySelector("#plan-payload-10").value, "");
});

test("apply refuses unsafe conditions, invalid and over-maximum plans", async () => {
    const f = loadingFixture();
    const cargo = f.root.querySelector("#plan-payload-10");
    cargo.value = "1000";
    f.values.set("SIM ON GROUND", 0);
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /PARK/);
    f.values.set("SIM ON GROUND", 1);
    cargo.value = "20000";
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /OVER-MAXIMUM/);
    cargo.value = "-1";
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /INVALID/);
    assert.deepEqual(f.writes, []);
});

test("failed and unconfirmed writes report possible partial loading and retain entries", async () => {
    for (const reject of [false, true]) {
        const f = loadingFixture({ setSimVar: (args, values, writes) => {
            if (writes.length === 1) values.set(args[0], args[2]);
            else if (reject) throw new Error("write_refused");
        } });
        f.root.querySelector("#plan-payload-10").value = "1000";
        f.root.querySelector("#plan-fuel-0").value = "120";
        await f.root.querySelector("#plan-apply").onclick();
        assert.equal(f.writes.length, 2);
        assert.match(f.root.querySelector("#plan-apply-status").textContent, /NOT FULLY CONFIRMED; 2 WRITE/);
        assert.equal(f.root.querySelector("#plan-payload-10").value, "1000");
        assert.ok(f.errors.length);
    }
});

test("apply rejects unconfirmed legacy fuel and stops if ground conditions change", async () => {
    const f = loadingFixture({ setSimVar: ([name, , value], values) => {
        values.set(name, value);
        values.set("BRAKE PARKING INDICATOR", 0);
    } });
    f.root.querySelector("#plan-payload-10").value = "1000";
    f.root.querySelector("#plan-fuel-0").value = "120";
    f.values.set("NEW FUEL SYSTEM", 1);
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /LEGACY FUEL/);
    assert.deepEqual(f.writes, []);
    f.values.set("NEW FUEL SYSTEM", 0);
    await f.root.querySelector("#plan-apply").onclick();
    assert.equal(f.writes.length, 1);
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /CONDITIONS CHANGED/);
});

test("cargo compartment limits combine all stations in each reference compartment", async () => {
    const f = loadingFixture();
    const row1 = f.root.querySelector("#plan-payload-2");
    const row2 = f.root.querySelector("#plan-payload-3");
    row1.value = "1500";
    row2.value = "1501";
    row1.oninput();
    assert.match(f.root.querySelector("#plan-compartments").textContent, /D 3001\/3000 LB OVER/);
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /OVER COMPARTMENT LIMIT: D/);
    assert.deepEqual(f.writes, []);
    row2.value = "1500";
    row2.oninput();
    assert.match(f.root.querySelector("#plan-compartments").textContent, /D 3000\/3000 LB(?! OVER)/);
});

test("cargo limits include crew, baggage and both rear cargo positions", async () => {
    const f = loadingFixture();
    f.root.querySelector("#plan-payload-0").value = "431";
    f.root.querySelector("#plan-payload-9").value = "801";
    f.root.querySelector("#plan-payload-8").value = "700";
    f.root.querySelector("#plan-payload-10").value = "601";
    f.root.querySelector("#plan-payload-0").oninput();
    assert.match(f.root.querySelector("#plan-compartments").textContent, /A 601\/600 LB OVER/);
    assert.match(f.root.querySelector("#plan-compartments").textContent, /B 801\/800 LB OVER/);
    assert.match(f.root.querySelector("#plan-compartments").textContent, /G 1301\/1300 LB OVER/);
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /OVER COMPARTMENT LIMIT: A, B, G/);
    assert.deepEqual(f.writes, []);
});

test("C-47 cargo configuration uses its own stations and combined compartment limits", async () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis C-47 - Cargo Configuration - Classic");
    f.tick();
    assert.match(f.root.querySelector("#plan-cabin").textContent, /REFERENCE COMPARTMENT CENTROIDS/);
    assert.equal(f.root.querySelector("#plan-name-payload-0").textContent, "PILOT (LB; A MAX 600 SHARED)");
    assert.equal(f.root.querySelector("#plan-name-payload-2").textContent, "CARGO B (LB; B MAX 800)");
    assert.equal(f.root.querySelector("#plan-name-payload-3").textContent, "CARGO C (LB; C MAX 1000)");
    assert.equal(f.root.querySelector("#plan-name-payload-4").textContent, "CARGO D 1 (LB; D MAX 3000 SHARED)");
    assert.equal(f.root.querySelector("#plan-name-payload-8").textContent, "CARGO D 2 (LB; D MAX 3000 SHARED)");
    f.root.querySelector("#plan-payload-4").value = "1500";
    f.root.querySelector("#plan-payload-8").value = "1501";
    f.root.querySelector("#plan-payload-3").value = "1001";
    f.root.querySelector("#plan-payload-3").oninput();
    assert.match(f.root.querySelector("#plan-compartments").textContent, /C 1001\/1000 LB OVER/);
    assert.match(f.root.querySelector("#plan-compartments").textContent, /D 3001\/3000 LB OVER/);
    assert.equal(f.root.querySelector("#plan-zone-D").textContent, "D\n3001 LB");
    assert.match(f.root.querySelector("#plan-zone-D").attributes["aria-label"], /3001 of 3000 pounds, over limit/);
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /OVER COMPARTMENT LIMIT: C, D/);
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Cabin_Layout", 2);
    f.tick();
    assert.match(f.root.querySelector("#balance-result").textContent, /UNAVAILABLE/);
    await f.root.querySelector("#plan-apply").onclick();
    assert.deepEqual(f.writes, []);
});

test("DC-3 loading variants use their own stations and reject a mismatched cabin", async () => {
    for (const [configuration, label] of [["21-Seat", "3 SEATS"], ["28-Seat", "4 SEATS"], ["Sleeper", "2 BERTHS"]]) {
        const f = loadingFixture();
        f.values.set("TITLE", "LoVis DC-3 - Example - " + configuration + " Configuration - Classic");
        f.values.set("L:Lovis_Cabin_Layout", 2);
        f.tick();
        assert.match(f.root.querySelector("#plan-name-payload-2").textContent, new RegExp(label + " ROW 1"));
        assert.match(f.root.querySelector("#plan-cabin").textContent, /ROW ARMS ARE APPROXIMATIONS/);
        f.values.set("L:Lovis_Cabin_Layout", 1);
        f.root.querySelector("#plan-payload-2").value = "300";
        await f.root.querySelector("#plan-apply").onclick();
        assert.match(f.root.querySelector("#balance-result").textContent, /UNAVAILABLE/);
        assert.deepEqual(f.writes, []);
    }
    const cargo = loadingFixture();
    cargo.values.set("TITLE", "LoVis DC-3 - Cargo Configuration - Retrofit");
    cargo.tick();
    assert.match(cargo.root.querySelector("#plan-cabin").textContent, /PROVISIONAL PROXIES/);
    assert.match(cargo.root.querySelector("#plan-name-payload-3").textContent, /CARGO C/);
});

test("passenger cabin diagram focuses combined row and baggage weights", () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis DC-3 - 21-Seat Configuration - Classic");
    f.values.set("L:Lovis_Cabin_Layout", 2);
    f.root.querySelector("#plan-payload-4").value = "425";
    f.tick();
    assert.equal(f.root.querySelector("#plan-passenger-diagram").hidden, false);
    assert.equal(f.root.querySelector("#plan-passenger-weight-4").textContent, "425 LB");
    assert.equal(f.root.querySelector("#plan-passenger-extra-4").hidden, true);
    f.root.querySelector("#plan-passenger-4").onclick();
    assert.equal(f.root.querySelector("#plan-payload-4").focused, true);
    assert.equal(f.root.querySelector("#plan-passenger-4").attributes["aria-pressed"], "true");
    f.root.querySelector("#plan-passenger-9").onclick();
    assert.equal(f.root.querySelector("#plan-payload-9").focused, true);
    assert.equal(f.root.querySelector("#plan-payload-4").value, "425");
    assert.deepEqual(f.writes, []);
    f.values.set("TITLE", "LoVis DC-3 - Example - 28-Seat Configuration - Retrofit");
    f.tick();
    assert.equal(f.root.querySelector("#plan-passenger-extra-4").hidden, false);
    f.values.set("TITLE", "LoVis DC-3 - Sleeper Configuration - Classic");
    f.tick();
    assert.equal(f.root.querySelector("#plan-passenger-diagram").hidden, false);
    assert.match(f.root.querySelector("#plan-passenger-heading").textContent, /TWO-BERTH.*PROVISIONAL/);
    assert.equal(f.root.querySelector("#plan-passenger-label-4").textContent, "GROUP 3");
    assert.equal(f.root.querySelector("#plan-passenger-extra-4").hidden, true);
    assert.equal(f.root.querySelector("#plan-passenger-pair-4").hidden, true);
    f.root.querySelector("#plan-passenger-4").onclick();
    assert.equal(f.root.querySelector("#plan-payload-4").focused, true);
    assert.equal(f.root.querySelector("#plan-passenger-weight-4").textContent, "425 LB");
    assert.deepEqual(f.writes, []);
    f.values.set("TITLE", "LoVis DC-3 - 21-Seat Configuration - Classic");
    f.tick();
    assert.equal(f.root.querySelector("#plan-passenger-pair-4").hidden, false);
    assert.equal(f.root.querySelector("#plan-passenger-label-4").textContent, "ROW 3");
});

test("cargo diagram selects compartment fields without changing or hiding planned loads", () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis C-47 - Cargo Configuration - Classic");
    f.root.querySelector("#plan-payload-4").value = "1200";
    f.root.querySelector("#plan-payload-8").value = "300";
    f.tick();
    assert.equal(f.root.querySelector("#plan-diagram").hidden, false);
    assert.equal(f.root.querySelector("#plan-zone-D").textContent, "D\n1500 LB");
    assert.equal(f.root.querySelector("#plan-zone-H").disabled, true);
    f.root.querySelector("#plan-zone-D").onclick();
    assert.equal(f.root.querySelector("#plan-payload-4").focused, true);
    assert.equal(f.root.querySelector("#plan-payload-8").value, "300");
    assert.match(f.root.querySelector("#plan-zone-selection").textContent, /2 FIELDS BELOW.*ALL FIELDS REMAIN ACTIVE/);
    assert.equal(f.root.querySelector("#plan-zone-D").attributes["aria-pressed"], "true");
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Cabin_Layout", 2);
    f.tick();
    assert.equal(f.root.querySelector("#plan-diagram").hidden, true);
});

test("C-47 Retrofit cargo configuration uses the same dedicated station geometry", () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis C-47 - Cargo Configuration - Retrofit");
    f.tick();
    assert.match(f.root.querySelector("#plan-cabin").textContent, /REFERENCE COMPARTMENT CENTROIDS/);
    assert.equal(f.root.querySelector("#plan-name-payload-3").textContent, "CARGO C (LB; C MAX 1000)");
    f.root.querySelector("#plan-payload-3").value = "1001";
    f.root.querySelector("#plan-payload-3").oninput();
    assert.match(f.root.querySelector("#plan-compartments").textContent, /C 1001\/1000 LB OVER/);
});

test("C-47 troop configurations group personnel and cargo within shared limits", async () => {
    for (const title of [
        "LoVis C-47 - Troop Configuration - Classic",
        "LoVis C-47 - Troop Configuration - Retrofit",
        "LoVis C-47 - NATS - Troop Configuration - Classic"
    ]) {
        const f = loadingFixture();
        f.values.set("TITLE", title);
        f.tick();
        assert.match(f.root.querySelector("#plan-cabin").textContent, /10 \/ 10 \/ 7 POSITIONS.*PERSON COUNT IS NOT CHECKED/);
        assert.equal(f.root.querySelector("#plan-name-payload-4").textContent,
            "TROOPS D 10 POSITIONS (LB; D MAX 3000 SHARED)");
        f.root.querySelector("#plan-payload-4").value = "2000";
        f.root.querySelector("#plan-payload-8").value = "1001";
        f.root.querySelector("#plan-payload-8").oninput();
        assert.equal(f.root.querySelector("#plan-zone-D").textContent, "D\n3001 LB");
        await f.root.querySelector("#plan-apply").onclick();
        assert.match(f.root.querySelector("#plan-apply-status").textContent, /OVER COMPARTMENT LIMIT: D/);
        assert.deepEqual(f.writes, []);
    }
});

test("C-47 imported cargo livery uses its dedicated loading geometry", () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis C-47 - NATS - Cargo Configuration - Classic");
    f.tick();
    assert.match(f.root.querySelector("#plan-cabin").textContent, /REFERENCE COMPARTMENT CENTROIDS/);
    assert.equal(f.root.querySelector("#plan-name-payload-3").textContent, "CARGO C (LB; C MAX 1000)");
});

test("C-47 cargo configuration applies the selected cargo station", async () => {
    const f = loadingFixture({ setSimVar: ([name, , value], values) => values.set(name, value) });
    f.values.set("TITLE", "LoVis C-47 - Cargo Configuration - Classic");
    f.root.querySelector("#plan-payload-4").value = "1000";
    f.root.querySelector("#plan-payload-4").oninput();
    assert.match(f.root.querySelector("#balance-result").textContent, /20675 LB.*17\.5%/);
    await f.root.querySelector("#plan-apply").onclick();
    assert.deepEqual(f.writes.map(args => [...args]), [["PAYLOAD STATION WEIGHT:5", "pounds", 1000]]);
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /READBACKS CONFIRMED/);
});

test("C-47 cargo flight model uses documented longitudinal compartment centroids", () => {
    const file = path.join(__dirname, "..", "SimObjects", "Airplanes", "lovis-c47-cargo", "flight_model.cfg");
    const cfg = fs.readFileSync(file, "utf8");
    const stations = [...cfg.matchAll(/^station_load\.(\d+)\s*=\s*[^,]+,\s*([^,]+),\s*[^,]+,\s*[^,]+,\s*([^,]+),/gm)];
    assert.equal(stations.length, 11);
    for (const [index, inches, name] of [
        [2,115,"Cargo B"], [3,154,"Cargo C"], [4,226.5,"Cargo D 1"],
        [5,323,"Cargo E 1"], [6,411.5,"Cargo F"], [7,493.1,"Cargo G 1"],
        [8,226.5,"Cargo D 2"], [9,323,"Cargo E 2"], [10,493.1,"Cargo G 2"]
    ]) {
        assert.equal(Number(stations[index][1]), index);
        assert.ok(Math.abs(Number(stations[index][2]) * -12 - inches) < 0.00001);
        assert.equal(stations[index][3].trim(), name);
    }
});

test("unknown cabin layout prevents applying a loading plan", async () => {
    const f = loadingFixture();
    f.values.set("L:Lovis_Cabin_Layout", 0);
    f.root.querySelector("#plan-payload-10").value = "1000";
    await f.root.querySelector("#plan-apply").onclick();
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /CABIN MODEL NOT CONFIRMED/);
    assert.deepEqual(f.writes, []);
});

test("loading fields follow the selected passenger or cargo model without writing loads", () => {
    const f = loadingFixture();
    f.values.set("TITLE", "LoVis DC-3 - 28-Seat Configuration - Classic");
    f.values.set("L:Lovis_Cabin_Layout", 2);
    f.values.set("PAYLOAD STATION WEIGHT:3", 420);
    f.tick();
    assert.match(f.root.querySelector("#plan-name-payload-2").textContent, /4 SEATS ROW 1/);
    assert.equal(f.root.querySelector("#plan-live-payload-2").textContent, "LIVE: 420.0 LB");
    f.values.set("TITLE", "LoVis C-47 - Cargo Configuration - Classic");
    f.values.set("L:Lovis_Cabin_Layout", 1);
    f.tick();
    assert.match(f.root.querySelector("#plan-name-payload-2").textContent, /CARGO B/);
    assert.equal(f.root.querySelector("#plan-live-payload-2").textContent, "LIVE: 420.0 LB");
    assert.deepEqual(f.writes, []);
});

test("apply stops if another actor changes a pending station or tank", async () => {
    const f = loadingFixture({ setSimVar: ([name, , value], values) => {
        values.set(name, value);
        values.set("FUEL TANK LEFT MAIN QUANTITY", 80);
    } });
    f.root.querySelector("#plan-payload-10").value = "1000";
    f.root.querySelector("#plan-fuel-0").value = "120";
    await f.root.querySelector("#plan-apply").onclick();
    assert.equal(f.writes.length, 1);
    assert.match(f.root.querySelector("#plan-apply-status").textContent, /CHANGED SINCE PLAN/);
});

test("system subtabs retain selection, read only the displayed system and never write controls", () => {
    const f = fixture();
    f.values.set("ENG HYDRAULIC PRESSURE:1", 2180.3);
    f.values.set("L:hydpumpcount", 4.25);
    f.values.set("L:Lovis_Hyd_System_Pressure_Psi", 725);
    f.values.set("L:Lovis_Hyd_Reservoir_Pct", 80);
    f.values.set("L:Lovis_Hyd_Effective_Quarts", 7.25);
    f.values.set("L:DUCKWORKS_MIXTURE1_SET", 0.5);
    f.values.set("RADIO HEIGHT", 120);
    f.values.set("L:Lovis_Carb_Ice_2", 2.5);
    f.page.onAfterRender(null);
    f.tabs[1].onclick();
    f.root.querySelector("#flight-diagnostics").onclick();
    assert.equal(f.page.diagnosticsSystem, "engine");
    assert.doesNotMatch(f.root.querySelector("#diagnostics-body").innerHTML, /Generator health|Generator breaker pulled|Generator isolation/);
    for (const [system, expected] of [
        ["hydraulic", /2180\.3 PSI/],
        ["fuel", /50\.0%/],
        ["avionics", /120\.0 ft/],
        ["icing", /2\.50%/],
        ["electrical", /Generator output current/]
    ]) {
        f.root.querySelector("#diagnostics-scroll").scrollTop = 90;
        f.systems.find(button => button.dataset.system === system).onclick();
        assert.equal(f.page.activeTab, "tab-flight");
        assert.equal(f.page.diagnosticsSystem, system);
        assert.equal(f.root.querySelector("#diagnostics-scroll").scrollTop, 0);
        assert.match(f.root.querySelector("#diagnostics-body").innerHTML, expected);
        if (system === "hydraulic") {
            assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Modular system pressure<\/td><td[^>]*>725\.0 PSI/);
            assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Modular reservoir<\/td><td[^>]*>80\.00%/);
            assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Estimated sight level<\/td><td[^>]*>7\.25 QT/);
            assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Scaled pressure \/ 125/);
        }
        if (system === "electrical") {
            for (const label of ["Generator health (last inspected)", "Generator switch", "Generator isolation"])
                assert.equal(f.root.querySelector("#diagnostics-body").innerHTML.split(`<td>${label}</td>`).length - 1, 1);
        }
        assert.equal(f.systems.filter(button => button.attributes["aria-pressed"] === "true").length, 1);
        f.tick();
    }
    const pressureReads = f.reads.filter(name => name === "ENG HYDRAULIC PRESSURE:1").length;
    f.tick();
    assert.equal(f.reads.filter(name => name === "ENG HYDRAULIC PRESSURE:1").length, pressureReads);
    f.tabs[0].onclick();
    const generatorReads = f.reads.filter(name => name === "ELECTRICAL GENERATOR AMPS:LH_Alternator").length;
    f.tick();
    assert.equal(f.reads.filter(name => name === "ELECTRICAL GENERATOR AMPS:LH_Alternator").length, generatorReads);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    assert.equal(f.page.diagnosticsSystem, "electrical");
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Generator output current/);
    assert.deepEqual(f.writes, []);
});

test("Sperry diagnostics use the Classic controller vacuum and retain the inherited Retrofit estimate", () => {
    const programs = ["dc3_interior.xml", "dc3_interior_retrofit.xml"].map(name => {
        const cockpit = fs.readFileSync(path.join(__dirname, "..", "SimObjects", "Airplanes",
            "lovis-dc3", "model.common", name), "utf8");
        const gauge = cockpit.match(/<ANIM_NAME>SPERRY_gauge_vacuum_needle<\/ANIM_NAME>\s*<ANIM_CODE>([\s\S]*?)<\/ANIM_CODE>/);
        assert.ok(gauge, name);
        return parseStrictRpn(gauge[1]);
    });
    const f = fixture();
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems.find(button => button.dataset.system === "avionics").onclick();
    f.avionicsSystems.find(button => button.dataset.system === "sperry").onclick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Sperry control status<\/td><td colspan="2">NOT INSTALLED<\/td>/);
    f.values.set("L:Lovis_Sperry_Installed", 1);
    f.values.set("L:Lovis_Sperry_Status", 3);
    f.values.set("L:Lovis_Sperry_Oil_Psi", 75);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Sperry control status<\/td><td colspan="2">ALIGN FOLLOW-UP INDICES<\/td>/);
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Sperry regulated oil \(estimate\)<\/td><td colspan="2">75.0 PSI<\/td>/);
    f.values.set("L:Lovis_Sperry_Status", 9);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Sperry control status<\/td><td colspan="2">CONTROLLER ERROR<\/td>/);
    for (const [suction, rpm1, rpm2] of [
        [0, 0, 0], [4.9, 500, 0], [4.9, 0, 800], [4.9, 1000, 0],
        [4.9, 0, 1200], [4.9, 1400, 0], [4.9, 0, 2700], [2.9, 800, 0], [6.9, 1700, 0]
    ]) {
        f.values.set("SUCTION PRESSURE", suction);
        f.values.set("GENERAL ENG RPM:1", rpm1);
        f.values.set("GENERAL ENG RPM:2", rpm2);
        f.tick();
        const body = f.root.querySelector("#diagnostics-body").innerHTML;
        assert.ok(body.includes(`Native suction</td><td colspan="2">${suction.toFixed(2)} inHg</td>`));
        for (const [index,code] of programs.entries()) {
            f.values.set("L:Lovis_Sperry_Installed",index===0?1:0);
            f.values.set("L:Lovis_Sperry_Vacuum",3.75);
            f.tick();
            const body=f.root.querySelector("#diagnostics-body").innerHTML;
            const machine = new StrictRpnMachine({
                "L:Lovis_Sperry_Vacuum":3.75,
                "A:SUCTION PRESSURE": suction,
                "A:GENERAL ENG RPM:1": rpm1,
                "A:GENERAL ENG RPM:2": rpm2
            }).execute(code);
            assert.equal(machine.stack.length, 1);
            if (index === 1) {
                assert.equal(machine.stack[0], 0, "Retrofit Sperry needle fixed at zero");
                assert.ok(body.includes('Sperry vacuum (gauge estimate)</td><td colspan="2">NOT INSTALLED</td>'));
                continue;
            }
            assert.ok(body.includes(`Sperry vacuum (gauge estimate)</td><td colspan="2">${machine.stack[0].toFixed(2)} inHg</td>`));
        }
        f.values.set("L:Lovis_Sperry_Installed",0);
    }
    f.values.set("GENERAL ENG RPM:1", NaN);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML,
        /Sperry vacuum \(gauge estimate\)<\/td><td colspan="2">NOT INSTALLED<\/td>/);
    f.values.set("SUCTION PRESSURE", new Error("unavailable"));
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Native suction<\/td><td colspan="2">N\/A<\/td>/);
    assert.ok(f.errors.some(entry => String(entry[0]).includes("SUCTION PRESSURE")));
    assert.deepEqual(f.writes, []);
});

test("Sperry subtab belongs to Avionics/AP, retains selection and avoids Engine/Prop reads", () => {
    const f = fixture();
    f.values.set("L:Lovis_Sperry_Installed", 1);
    f.values.set("L:Lovis_Sperry_Status", 13);
    f.values.set("L:Lovis_Sperry_Blue_Lever_Position", 0.5);
    f.values.set("L:Lovis_Sperry_Elevator_Speed", 6);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    assert.doesNotMatch(f.root.querySelector("#diagnostics-body").innerHTML, /Sperry control|Sperry vacuum/);
    f.systems.find(button => button.dataset.system === "avionics").onclick();
    assert.equal(f.root.querySelector("#avionics-subtabs").hidden, false);
    f.avionicsSystems.find(button => button.dataset.system === "sperry").onclick();
    assert.equal(f.page.diagnosticsSystem, "avionics");
    assert.equal(f.root.querySelector("#diagnostics-title").textContent, "LIVE SPERRY DIAGNOSTICS - READ ONLY");
    const body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /LEVER MOVING FORWARD/);
    assert.match(body, /Blue lever travel<\/td><td colspan="2">50.0%/);
    assert.match(body, /SPEED 6.00 \/ 6/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /oil pressure follows left-engine RPM/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /independent of blue lever position/);
    assert.doesNotMatch(body, /Manifold pressure|Propeller health/);
    f.systems.find(button => button.dataset.system === "engine").onclick();
    assert.equal(f.root.querySelector("#avionics-subtabs").hidden, true);
    const reads = f.reads.filter(name => name.startsWith("L:Lovis_Sperry_")).length;
    f.tick();
    assert.equal(f.reads.filter(name => name.startsWith("L:Lovis_Sperry_")).length, reads);
    f.systems.find(button => button.dataset.system === "avionics").onclick();
    assert.equal(f.page.avionicsSystem, "sperry");
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /LEVER MOVING FORWARD/);
    assert.equal(f.avionicsSystems.filter(button => button.attributes["aria-pressed"] === "true").length, 1);
    assert.throws(() => f.page.selectAvionicsSystem("engine"), /Unknown Avionics\/AP system/);
    assert.deepEqual(f.writes, []);
});

test("icing diagnostics report wing, windshield, and prop de-ice states without writes", () => {
    const f = fixture();
    f.values.set("STRUCTURAL DEICE SWITCH", 1);
    f.values.set("WINDSHIELD DEICE SWITCH", 1);
    f.values.set("PROP DEICE SWITCH:1", 1);
    f.values.set("CIRCUIT ON:Prop_Deice", 1);
    f.values.set("GENERAL ENG RPM:1", 2100);
    f.values.set("GENERAL ENG RPM:2", 2200);
    f.values.set("L:Lovis_Pitot_Heat_Aft", 1);
    f.values.set("CIRCUIT ON:Pitot_Heat_Aft", 1);
    f.values.set("L:Lovis_Pitot_Aft_Ice", 0.25);
    f.values.set("AIRSPEED INDICATED", 150);
    f.values.set("L:Lovis_ASI_Copilot_mph", 148);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems.find(button => button.dataset.system === "icing").onclick();
    let body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /De-icer boot valve<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /Pitot heater AFT switch<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /Pitot heater AFT circuit power<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /AFT pitot ice \(modeled, copilot ASI\)<\/td><td colspan="2">25\.0%<\/td>/);
    assert.match(body, /Pilot \/ copilot ASI<\/td><td>150 MPH<\/td><td>148 MPH<\/td>/);
    assert.match(body, /De-icer pressure \(steady gauge estimate\)<\/td><td colspan="2">8\.3 PSI<\/td>/);
    assert.match(body, /Windshield de-ice switch<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /Propeller de-ice switch<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /Prop de-ice circuit power<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /GENERAL ENG RPM:1/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent,
        /Prop circuit power confirms electrical supply only, not prop ice removal/);

    f.values.set("STRUCTURAL DEICE SWITCH", 0);
    f.values.set("WINDSHIELD DEICE SWITCH", 0);
    f.values.set("PROP DEICE SWITCH:1", 0);
    f.values.set("CIRCUIT ON:Prop_Deice", 0);
    f.values.set("GENERAL ENG RPM:1", NaN);
    f.values.set("GENERAL ENG RPM:2", NaN);
    f.tick();
    body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /De-icer pressure \(steady gauge estimate\)<\/td><td colspan="2">0\.0 PSI<\/td>/);
    assert.match(body, /Windshield de-ice switch<\/td><td colspan="2">OFF/);
    assert.match(body, /Propeller de-ice switch<\/td><td colspan="2">OFF/);
    assert.match(body, /Prop de-ice circuit power<\/td><td colspan="2">OFF/);
    assert.deepEqual(f.writes, []);
});

test("electrical diagnostics route v2 component reads through the indexed owner reader", () => {
    const routed = [];
    const f = fixture(true, {
        readSimVar: (name, unit, values) => {
            routed.push(name);
            return values.has(name) ? values.get(name) : 0;
        }
    });
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems[1].onclick();
    assert.ok(routed.includes("ELECTRICAL MASTER BATTERY:Main_Battery"));
    assert.ok(routed.includes("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS"));
    assert.ok(routed.includes("ELECTRICAL BATTERY LOAD:Main_Battery"));
    assert.equal(f.reads.includes("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS"), false);
});

test("EFB snapshot refuses to fall back when the indexed owner reader is unavailable", () => {
    const f = fixture(true, { missingOwnerReader: true });
    assert.throws(() => f.page.generatorSnapshotReadings(0), /owner_simvar_reader_unavailable/);
});

test("electrical diagnostics distinguish battery current, generator output, line connections and backfed voltage", () => {
    const f = fixture();
    f.values.set("ELECTRICAL BATTERY LOAD:Main_Battery", -26.5249);
    f.values.set("LIGHT NAV ON", 1);
    f.values.set("LIGHT BEACON ON", 1);
    f.values.set("ELECTRICAL GENERATOR AMPS:LH_Alternator", 0);
    f.values.set("ELECTRICAL GENERATOR AMPS:RH_Alternator", 60.7966);
    f.values.set("ELECTRICAL GENERATOR VOLTAGE:LH_Alternator", 28);
    f.values.set("ELECTRICAL GENERATOR VOLTAGE:RH_Alternator", 28);
    f.values.set("LINE CONNECTION ON:LH_Alternator_Line", 1);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems[1].onclick();
    const body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /Native SHIP battery load<\/td><td colspan="2">-26\.52 A/);
    assert.match(body, /Generator output current<\/td><td>0\.00 A<\/td><td>60\.80 A/);
    assert.match(body, /Generator output voltage<\/td><td>28\.00 V<\/td><td>28\.00 V/);
    assert.match(body, /NATIVE: LINE CONNECTION ON:LH_Alternator_Line/);
    assert.match(body, /NATIVE: ELECTRICAL GENERATOR AMPS:RH_Alternator.*Read unit: amperes/);
    assert.match(body, /Nav lights<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /Beacon lights<\/td><td colspan="2" class="ink-ok"[^>]*>ON/);
    assert.match(body, /NATIVE: LIGHT BEACON ON.*Read unit: bool/);
    f.values.set("LIGHT BEACON ON", 0);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Beacon lights<\/td><td colspan="2">OFF/);
    f.values.set("LIGHT BEACON ON", NaN);
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Beacon lights<\/td><td colspan="2">N\/A/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /Native v2 generator amps and volts are source readings/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /Both needles mirror full SHIP battery discharge as a negative value/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /duplicate negative readings must not be added together/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /provisional energizer and mesh loads/);
    assert.match(f.root.querySelector("#diagnostics-notes").textContent, /native voltage and the starter interlock are unchanged/);
    assert.deepEqual(f.writes, []);
});

test("new system views show failed reads and stopped ownership without zero fallbacks", () => {
    const f = fixture();
    f.values.set("ELECTRICAL GENERATOR AMPS:LH_Alternator", new Error("generator input unavailable"));
    f.values.set("ELECTRICAL BATTERY LOAD:Main_Battery", NaN);
    f.values.set("L:Lovis_Persistence_Ready", -2);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    f.systems[1].onclick();
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-status").textContent, /OWNER: STOPPED \(-2\)/);
    assert.match(f.root.querySelector("#diagnostics-status").textContent, /MAY BE STALE/);
    const body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /Generator output current<\/td><td>N\/A<\/td><td>0\.00 A/);
    assert.match(body, /Native SHIP battery load<\/td><td colspan="2">N\/A/);
    assert.equal(f.errors.filter(args => args[0].includes("ELECTRICAL GENERATOR AMPS:LH_Alternator")).length, 1);
    const missing = fixture(false);
    missing.page.onAfterRender(null);
    missing.page.flightPage = "diagnostics";
    missing.tabs[1].onclick();
    for (const button of missing.systems) {
        button.onclick();
        assert.match(missing.root.querySelector("#diagnostics-status").textContent, /API UNAVAILABLE/);
        assert.match(missing.root.querySelector("#diagnostics-body").innerHTML, />N\/A</);
    }
    assert.deepEqual(f.writes, []);
    assert.deepEqual(missing.writes, []);
});

test("Engine and Electrical render alongside the other views without Array.flatMap support", () => {
    const f = fixture(true, { missingFlatMap: true });
    f.page.onAfterRender(null);
    f.systems[2].onclick();
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    for (const system of ["hydraulic", "fuel", "avionics", "icing", "engine", "electrical"]) {
        const button = f.systems.find(item => item.dataset.system === system);
        assert.doesNotThrow(() => button.onclick(), system);
        assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /lovis-diag-source/);
        if (system === "electrical")
            assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /Generator isolation/);
        if (system === "engine")
            assert.doesNotMatch(f.root.querySelector("#diagnostics-body").innerHTML, /Generator isolation/);
    }
    assert.deepEqual(f.writes, []);
});

test("logbook identifies the active livery without guessing an airline", () => {
    const f = fixture();
    f.values.set("TITLE", "Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic");
    f.values.set("ATC AIRLINE", "");
    f.page.onAfterRender(null);
    assert.equal(f.root.querySelector("#livery-identity").textContent,
        "Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic");
    f.values.set("TITLE", "Other DC-3 livery");
    f.values.set("ATC AIRLINE", "CALLSIGN");
    f.tick();
    assert.equal(f.root.querySelector("#livery-identity").textContent,
        "Other DC-3 livery | AIRLINE CALLSIGN: CALLSIGN");
    f.values.set("TITLE", "");
    f.values.set("ATC AIRLINE", "");
    f.tick();
    assert.equal(f.root.querySelector("#livery-identity").textContent, "AIRCRAFT: UNAVAILABLE");
    assert.deepEqual(f.writes, []);
});

test("service page does not display an empty battery as fully charged", () => {
    const f = fixture();
    f.values.set("L:Lovis_Battery_Charge_Pct", 0);
    f.page.onAfterRender(null);
    assert.match(f.root.querySelector("#fluids-grid").innerHTML,
        /24V SHIP BATTERY<\/span><span class="ink-red">0%<\/span>/);
    f.values.set("L:Lovis_Battery_Charge_Pct", 36);
    f.tick();
    assert.match(f.root.querySelector("#fluids-grid").innerHTML,
        /24V SHIP BATTERY<\/span><span class="ink-warn">36%<\/span>/);
    assert.deepEqual(f.writes, []);
    const missing = fixture(false);
    missing.page.onAfterRender(null);
    assert.match(missing.root.querySelector("#fluids-grid").innerHTML,
        /24V SHIP BATTERY<\/span><span class="">N\/A<\/span>/);
});

test("service and shop pages distinguish empty or failed values from unavailable readings", () => {
    const f = fixture();
    f.values.set("L:Lovis_Eng1_Oil_Gal", 0);
    f.values.set("L:Lovis_Hyd_Fluid_Pct", 0);
    f.values.set("L:Lovis_Hyd_Reservoir_Pct", 75);
    f.values.set("L:Lovis_Hyd_Effective_Quarts", 0);
    f.values.set("L:Lovis_Inspected_Gen1", 0);
    f.values.set("L:Lovis_Eng2_Oil_Gal", NaN);
    f.values.set("L:Lovis_Inspected_Gen2", NaN);
    f.page.onAfterRender(null);
    const fluids = f.root.querySelector("#fluids-grid").innerHTML;
    const health = f.root.querySelector("#health-grid").innerHTML;
    assert.match(fluids, /ENG 1 OIL TANK<\/span><span class="ink-red">0\.0 GAL/);
    assert.match(fluids, /HYD RESERVOIR \(NATIVE\)<\/span><span class="ink-ok">75%/);
    assert.match(fluids, /HYD SIGHT LEVEL \(EST\.\)<\/span><span class="ink-red">0\.0 QT/);
    assert.match(fluids, /HYD MAINTENANCE RESERVE<\/span><span class="ink-red">0%/);
    assert.match(fluids, /ENG 2 OIL TANK<\/span><span class="">N\/A/);
    assert.match(health, /GEN 1 BRUSHES<\/span><span class=""[^>]*>INSPECTED<br>TIME UNKNOWN/);
    assert.match(health, /GEN 2 BRUSHES<\/span><span class="">N\/A/);
    assert.match(health, /DE-ICE BOOTS<\/span><span class=""[^>]*>INSPECTED<br>TIME UNKNOWN/);
    const missing = fixture(false);
    missing.page.onAfterRender(null);
    assert.match(missing.root.querySelector("#fluids-grid").innerHTML, /ENG 1 OIL TANK<\/span><span class="">N\/A/);
    assert.match(missing.root.querySelector("#health-grid").innerHTML, /GEN 1 BRUSHES<\/span><span class="">N\/A/);
    f.values.set("L:Lovis_Inspected_Gen1", new Error("read failed"));
    f.tick();
    f.tick();
    assert.match(f.root.querySelector("#health-grid").innerHTML, /GEN 1 BRUSHES<\/span><span class="">N\/A/);
    assert.equal(f.errors.length, 1);
    assert.deepEqual(f.writes, []);
    f.values.set("L:Lovis_Inspected_Gen1", 99);
    f.tick();
    assert.match(f.root.querySelector("#health-grid").innerHTML, /GEN 1 BRUSHES<\/span><span class=""[^>]*>INSPECTED<br>TIME UNKNOWN/);
});

test("component inspection dates require matching snapshots and testing values are opt-in and read-only", () => {
    const f = fixture();
    f.values.set("TITLE", "LoVis DC-3 Classic");
    f.page.ownerReceipt.title = "LoVis DC-3 Classic";
    f.values.set("L:Lovis_Inspected_Gen1", 80);
    f.values.set("L:Lovis_Wear_Gen1_Health", 72);
    f.values.set("L:Lovis_Fault_Sys", 64);
    f.page.ownerReceipt.state.log = [
        "H12.0 C3 2026-12-18T10:20:00.000Z INSPECTION_SNAPSHOT:Gen1:80"
    ];
    f.page.onAfterRender(null);
    assert.match(f.root.querySelector("#health-grid").innerHTML,
        /GEN 1 BRUSHES<\/span><span[^>]*>INSPECTED<br>18 DEC 2026 1020Z/);
    assert.doesNotMatch(f.root.querySelector("#health-grid").innerHTML, /80%/);
    assert.equal(f.root.querySelector("#testing-condition-grid").innerHTML, "");
    f.root.querySelector("#testing-condition-details").open = true;
    f.tick();
    assert.match(f.root.querySelector("#testing-condition-grid").innerHTML,
        /GEN 1 BRUSHES<\/span><span>LIVE 72\.0% \/ INSPECTED 80\.0%/);
    assert.match(f.root.querySelector("#testing-fault-masks").textContent, /SYS: 64/);
    f.values.set("L:Lovis_Inspected_Gen1", 85);
    f.tick();
    assert.match(f.root.querySelector("#health-grid").innerHTML,
        /GEN 1 BRUSHES<\/span><span[^>]*>INSPECTED<br>TIME UNKNOWN/);
    assert.deepEqual(f.writes, []);
});

test("diagnostic colors follow active states and model or existing EFB boundaries", () => {
    const f = fixture();
    f.values.set("L:Lovis_Carb_Ice_1", 15);
    f.values.set("L:Lovis_Carb_Ice_2", 15.1);
    f.values.set("L:Lovis_Inspected_Plug_Foul_1", 25);
    f.values.set("L:Lovis_Inspected_Plug_Foul_2", 40);
    f.values.set("L:Lovis_Inspected_Eng1", 75);
    f.values.set("L:Lovis_Inspected_Eng2", 45);
    f.values.set("L:eng1failcount", 180);
    f.values.set("L:eng2failcount", 181);
    f.values.set("L:Lovis_Eng1_Failure_Owned", 1);
    f.values.set("L:Lovis_Fault_Eng1", 64);
    f.values.set("ELECTRICAL MASTER BATTERY:Main_Battery", 1);
    f.values.set("L:Lovis_Battery_Charge_Pct", 60);
    f.page.onAfterRender(null);
    f.page.flightPage = "diagnostics";
    f.tabs[1].onclick();
    let body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Carb ice<\/td><td class="ink-warn"[^>]*>15\.0%<\/td><td class="ink-red"[^>]*>15\.1%<\/td>/);
    assert.match(body, /<td>Plug fouling \(last inspected\)<\/td><td>25\.0%<\/td><td class="ink-warn"[^>]*>40\.0%<\/td>/);
    assert.match(body, /<td>Engine health \(last inspected\)<\/td><td class="ink-warn"[^>]*>75\.00%<\/td><td class="ink-red"[^>]*>45\.00%<\/td>/);
    assert.match(body, /<td>Overheat counter<\/td><td class="ink-warn"[^>]*>180<\/td><td class="ink-red"[^>]*>181<\/td>/);
    assert.match(body, /<td>LoVis owns failure<\/td><td class="ink-warn"[^>]*>ON<\/td><td>OFF<\/td>/);
    assert.match(body, /<td>Logged fault bits<\/td><td class="ink-warn"[^>]*>64<\/td><td>0<\/td>/);
    const power = f.root.querySelector("#diagnostics-power").innerHTML;
    assert.match(power, /BATTERY: <span class="ink-ok"[^>]*>ON<\/span>/);
    assert.match(power, /CHARGE: <span class="ink-warn"[^>]*>60\.0%<\/span>/);
    f.values.set("L:Lovis_Inspected_Plug_Foul_1", 40.1);
    f.values.set("L:Lovis_Carb_Ice_2", 101);
    f.tick();
    body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Plug fouling \(last inspected\)<\/td><td class="ink-red"[^>]*>40\.1%<\/td>/);
    assert.match(body, /<td>Carb ice<\/td><td class="ink-warn"[^>]*>15\.0%<\/td><td>101\.0%<\/td>/);
    assert.deepEqual(f.writes, []);
});
