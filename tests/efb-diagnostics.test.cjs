const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "html_ui", "efb_ui", "efb_apps",
    "LovisDC3Logbook", "LovisDC3Logbook.js"), "utf8");

function fixture(withSimVar = true) {
    const values = new Map();
    const errors = [];
    const reads = [];
    const writes = [];
    const nodes = new Map();
    const makeNode = () => ({
        textContent: "", innerHTML: "", className: "",
        classList: { add() {}, remove() {} }
    });
    const tabs = ["tab-service", "tab-shop", "tab-log", "tab-diagnostics"].map(tab => ({
        ...makeNode(), dataset: { tab }
    }));
    const root = {
        querySelector(selector) {
            if (!nodes.has(selector)) nodes.set(selector, makeNode());
            return nodes.get(selector);
        },
        querySelectorAll(selector) {
            return selector === ".lovis-tab-btn" ? tabs : [...tabs, ...tabs.map(tab => this.querySelector("#" + tab.dataset.tab))];
        }
    };
    let appClass;
    let interval;
    let cleared;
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
            localStorage: { getItem: () => "" }
        },
        setInterval: callback => { interval = callback; return 42; },
        clearInterval: id => { cleared = id; },
        console: { error: (...args) => errors.push(args) },
        navigator: {}
    };
    if (withSimVar) {
        context.SimVar = {
            GetSimVarValue(name) {
                reads.push(name);
                const value = values.has(name) ? values.get(name) : 0;
                if (value instanceof Error) throw value;
                return value;
            },
            SetSimVarValue: (...args) => writes.push(args)
        };
    }
    vm.runInNewContext(source, context);
    const app = new appClass();
    const element = app.render();
    const page = new element.type(element.props);
    return { page, root, tabs, values, reads, writes, errors, tick: () => interval(), cleared: () => cleared };
}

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
    f.tabs[3].onclick();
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
    missing.tabs[3].onclick();
    assert.match(missing.root.querySelector("#diagnostics-status").textContent, /API UNAVAILABLE/);
    assert.match(missing.root.querySelector("#diagnostics-body").innerHTML, /<td>Pump failure<\/td><td>N\/A<\/td><td>N\/A<\/td>/);

    const f = fixture();
    f.values.set("ENG FAILED:1", new Error("unavailable"));
    f.values.set("L:Lovis_Eng2_Oil_Gal", NaN);
    f.page.onAfterRender(null);
    f.tabs[3].onclick();
    f.tick();
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /<td>Native failure<\/td><td>N\/A<\/td><td>OFF<\/td>/);
    assert.match(f.root.querySelector("#diagnostics-body").innerHTML, /<td>Oil quantity<\/td><td class="ink-red"[^>]*>0\.000 gal<\/td><td>N\/A<\/td>/);
    assert.equal(f.errors.length, 1);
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

test("diagnostic colors follow active states and model or existing EFB boundaries", () => {
    const f = fixture();
    f.values.set("L:Lovis_Carb_Ice_1", 15);
    f.values.set("L:Lovis_Carb_Ice_2", 15.1);
    f.values.set("L:Lovis_Plug_Foul_1", 25);
    f.values.set("L:Lovis_Plug_Foul_2", 40);
    f.values.set("L:Lovis_Wear_Eng1_Health", 75);
    f.values.set("L:Lovis_Wear_Eng2_Health", 45);
    f.values.set("L:eng1failcount", 180);
    f.values.set("L:eng2failcount", 181);
    f.values.set("L:Lovis_Eng1_Failure_Owned", 1);
    f.values.set("L:Lovis_Fault_Eng1", 64);
    f.values.set("ELECTRICAL MASTER BATTERY", 1);
    f.values.set("L:Lovis_Battery_Charge_Pct", 60);
    f.page.onAfterRender(null);
    f.tabs[3].onclick();
    let body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Carb ice<\/td><td class="ink-warn"[^>]*>15\.0%<\/td><td class="ink-red"[^>]*>15\.1%<\/td>/);
    assert.match(body, /<td>Plug fouling<\/td><td>25\.0%<\/td><td class="ink-warn"[^>]*>40\.0%<\/td>/);
    assert.match(body, /<td>Engine health<\/td><td class="ink-warn"[^>]*>75\.00%<\/td><td class="ink-red"[^>]*>45\.00%<\/td>/);
    assert.match(body, /<td>Overheat counter<\/td><td class="ink-warn"[^>]*>180<\/td><td class="ink-red"[^>]*>181<\/td>/);
    assert.match(body, /<td>LoVis owns failure<\/td><td class="ink-warn"[^>]*>ON<\/td><td>OFF<\/td>/);
    assert.match(body, /<td>Logged fault bits<\/td><td class="ink-warn"[^>]*>64<\/td><td>0<\/td>/);
    const power = f.root.querySelector("#diagnostics-power").innerHTML;
    assert.match(power, /BATTERY: <span class="ink-ok"[^>]*>ON<\/span>/);
    assert.match(power, /CHARGE: <span class="ink-warn"[^>]*>60\.0%<\/span>/);
    f.values.set("L:Lovis_Plug_Foul_1", 40.1);
    f.values.set("L:Lovis_Carb_Ice_2", 101);
    f.tick();
    body = f.root.querySelector("#diagnostics-body").innerHTML;
    assert.match(body, /<td>Plug fouling<\/td><td class="ink-red"[^>]*>40\.1%<\/td>/);
    assert.match(body, /<td>Carb ice<\/td><td class="ink-warn"[^>]*>15\.0%<\/td><td>101\.0%<\/td>/);
    assert.deepEqual(f.writes, []);
});
