"use strict";
(() => {
    const sdk = window.msfssdk;

    class LovisDC3LogbookPage extends sdk.DisplayComponent {
        constructor(props) {
            super(props);
            this.rootRef = sdk.FSComponent.createRef();
            this.filter = "ALL";
            this.lastLogStr = "";
            this.timer = null;
            this.activeTab = "tab-service";
            this.diagnosticErrors = new Set();
            this.identityErrors = new Set();
        }

        onOpen() {
            this.refresh();
            if (!this.timer) this.timer = setInterval(() => this.refresh(), 500);
        }

        onResume() { this.onOpen(); }
        onPause() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
        onClose() { this.onPause(); }

        onAfterRender(node) {
            super.onAfterRender(node);
            const root = this.rootRef.instance;
            root.querySelectorAll(".lovis-tab-btn").forEach(btn => {
                btn.onclick = () => {
                    root.querySelectorAll(".lovis-tab-btn, .lovis-pane").forEach(el => el.classList.remove("active"));
                    btn.classList.add("active");
                    const pane = root.querySelector("#" + btn.dataset.tab);
                    if (pane) pane.classList.add("active");
                    this.activeTab = btn.dataset.tab;
                    if (this.activeTab === "tab-diagnostics") this.refreshDiagnostics();
                };
            });
            root.querySelector("#btn-service").onclick = () => SimVar.SetSimVarValue("L:Lovis_Service_Aircraft", "bool", 1);
            root.querySelector("#btn-insp").onclick = () => SimVar.SetSimVarValue("L:Lovis_Cmd_Reset_Insp", "bool", 1);
            root.querySelector("#btn-ovh-eng").onclick = () => SimVar.SetSimVarValue("L:Lovis_Cmd_Overhaul_Eng", "bool", 1);
            root.querySelector("#btn-ovh-sys").onclick = () => SimVar.SetSimVarValue("L:Lovis_Cmd_Overhaul_Sys", "bool", 1);
            root.querySelector("#log-filter").onchange = (e) => {
                this.filter = e.target.value;
                this.lastLogStr = "";
                this.renderLog();
            };
            root.querySelector("#btn-copy-log").onclick = () => {
                const raw = this.readLogRaw().replace(/~/g, "\n");
                if (navigator.clipboard) navigator.clipboard.writeText(raw);
            };
            root.querySelector("#btn-clear-log").onclick = () => {
                if (typeof SetStoredData === "function") SetStoredData("LOVIS_DC3_MX_LOG", "");
                if (window.localStorage) window.localStorage.setItem("LOVIS_DC3_MX_LOG", "");
                this.lastLogStr = "";
                this.renderLog();
            };
            this.onOpen();
        }

        readLogRaw() {
            return (typeof GetStoredData === "function" ? GetStoredData("LOVIS_DC3_MX_LOG") : null) ||
                   (window.localStorage ? window.localStorage.getItem("LOVIS_DC3_MX_LOG") : "") || "";
        }

        cls(val, warn, crit) {
            return val <= crit ? "ink-red" : (val <= warn ? "ink-warn" : "ink-ok");
        }
        refresh() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const g = (n) => (typeof SimVar !== "undefined" ? SimVar.GetSimVarValue(n, "number") : 0) || 0;
            const text = (name) => {
                if (typeof SimVar === "undefined" || typeof SimVar.GetSimVarValue !== "function") return "";
                try {
                    const value = SimVar.GetSimVarValue(name, "string");
                    this.identityErrors.delete(name);
                    return typeof value === "string" ? value.replace(/\0/g, "").trim() : "";
                } catch (error) {
                    if (!this.identityErrors.has(name)) {
                        console.error("LoVis logbook could not read " + name, error);
                        this.identityErrors.add(name);
                    }
                    return "";
                }
            };
            const airline = text("ATC AIRLINE");
            const title = text("TITLE");
            root.querySelector("#livery-identity").textContent = title
                ? title + (airline ? " | AIRLINE CALLSIGN: " + airline : "")
                : airline ? "AIRLINE CALLSIGN: " + airline : "AIRCRAFT: UNAVAILABLE";
            const hb1 = g("L:Lovis_Hobbs_Eng1"), hb2 = g("L:Lovis_Hobbs_Eng2"), cyc = Math.round(g("L:Lovis_Landing_Cycles"));
            const insp = g("L:Lovis_Hours_Since_Insp"), due = Math.max(0, 10 - insp);

            root.querySelector("#val-hb1").textContent = hb1.toFixed(1);
            root.querySelector("#val-hb2").textContent = hb2.toFixed(1);
            root.querySelector("#val-cyc").textContent = cyc;
            const dueEl = root.querySelector("#val-due");
            dueEl.textContent = insp > 10 ? "OVERDUE!" : due.toFixed(1);
            dueEl.className = insp > 10 ? "ink-red" : (insp > 8.5 ? "ink-warn" : "ink-ok");

            const o1 = g("L:Lovis_Eng1_Oil_Gal") || 29, o2 = g("L:Lovis_Eng2_Oil_Gal") || 29;
            const hy = g("L:Lovis_Hyd_Fluid_Pct") || 100, bt = g("L:Lovis_Battery_Charge_Pct") || 100;
            const co2 = g("L:Lovis_CO2_Bottle_Used") ? "EMPTY" : "CHARGED";
            root.querySelector("#fluids-grid").innerHTML =
                `<div class="lovis-row"><span>ENG 1 OIL TANK</span><span class="${this.cls(o1,20,15)}">${o1.toFixed(1)} GAL</span></div>` +
                `<div class="lovis-row"><span>ENG 2 OIL TANK</span><span class="${this.cls(o2,20,15)}">${o2.toFixed(1)} GAL</span></div>` +
                `<div class="lovis-row"><span>HYDRAULIC RESERVOIR</span><span class="${this.cls(hy,65,30)}">${hy.toFixed(0)}%</span></div>` +
                `<div class="lovis-row"><span>24V SHIP BATTERY</span><span class="${this.cls(bt,60,35)}">${bt.toFixed(0)}%</span></div>` +
                `<div class="lovis-row"><span>CO2 FIRE BOTTLE</span><span class="${co2 === "EMPTY" ? "ink-red" : "ink-ok"}">${co2}</span></div>` +
                `<div class="lovis-row"><span>LAST FLIGHT LEG</span><span class="ink-ok">${g("L:Lovis_Flight_Last").toFixed(1)} HRS</span></div>`;

            const items = [
                ["ENG 1 CYL/BRG", g("L:Lovis_Wear_Eng1_Health") || 100], ["ENG 2 CYL/BRG", g("L:Lovis_Wear_Eng2_Health") || 100],
                ["PROP 1 GOV/HUB", g("L:Lovis_Wear_Prop1_Health") || 100], ["PROP 2 GOV/HUB", g("L:Lovis_Wear_Prop2_Health") || 100],
                ["GEN 1 BRUSHES", g("L:Lovis_Wear_Gen1_Health") || 100], ["GEN 2 BRUSHES", g("L:Lovis_Wear_Gen2_Health") || 100],
                ["WING FLAPS", g("L:Lovis_Wear_Flap_Health") || 100], ["LANDING GEAR", g("L:Lovis_Wear_Gear_Health") || 100],
                ["HYD SEALS/LINES", g("L:Lovis_Wear_Hyd_Health") || 100], ["VACUUM PUMP", g("L:Lovis_Wear_Vac_Health") || 100],
                ["WHEEL BRAKES", g("L:Lovis_Wear_Brakes_Health") || 100], ["PLUG FOUL L/R", Math.round(g("L:Lovis_Plug_Foul_1")) + "% / " + Math.round(g("L:Lovis_Plug_Foul_2")) + "%"]
            ];
            root.querySelector("#health-grid").innerHTML = items.map(([lbl, v]) => {
                if (typeof v === "string") return `<div class="lovis-row"><span>${lbl}</span><span class="ink-ok">${v}</span></div>`;
                return `<div class="lovis-row"><span>${lbl}</span><span class="${this.cls(v,75,45)}">${v.toFixed(0)}%</span></div>`;
            }).join("");

            const sqk = [];
            const f1 = Math.round(g("L:Lovis_Fault_Eng1")), f2 = Math.round(g("L:Lovis_Fault_Eng2")), fs = Math.round(g("L:Lovis_Fault_Sys"));
            [[1,"PROP"],[2,"ENG"],[4,"CHT"],[8,"GEN"],[16,"FIRE"],[32,"FUEL PMP"],[64,"PLUGS"]].forEach(([b,t]) => {
                if (f1 & b) sqk.push("ENG 1: " + t);
                if (f2 & b) sqk.push("ENG 2: " + t);
            });
            [[1,"FLAP"],[2,"GEAR"],[4,"HYD"],[8,"VAC"],[16,"BRAKES"]].forEach(([b,t]) => {
                if (fs & b) sqk.push("SYS: " + t);
            });
            const sqEl = root.querySelector("#squawk-list");
            sqEl.textContent = sqk.length ? sqk.join("  |  ") : "NO OPEN DISCREPANCIES — AIRWORTHY";
            sqEl.className = "lovis-squawks " + (sqk.length ? "ink-red" : "ink-ok");

            const ready = g("SIM ON GROUND") && g("GENERAL ENG RPM:1") < 50 && g("GENERAL ENG RPM:2") < 50 && g("BRAKE PARKING INDICATOR");
            ["#btn-service", "#btn-insp", "#btn-ovh-eng", "#btn-ovh-sys"].forEach(id => root.querySelector(id).disabled = !ready);
            root.querySelector("#ramp-status").textContent = ready
                ? "GROUND CREW READY — SELECT SERVICING ACTION"
                : "LOCKED IN FLIGHT (PARK ON GROUND, <50 RPM, BRAKE SET)";

            if (this.activeTab === "tab-diagnostics") this.refreshDiagnostics();
            this.renderLog();
        }

        refreshDiagnostics() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const available = typeof SimVar !== "undefined" && typeof SimVar.GetSimVarValue === "function";
            const read = (name, unit) => {
                if (!available) return null;
                try {
                    const value = SimVar.GetSimVarValue(name, unit);
                    if (unit === "bool" && typeof value === "boolean") {
                        this.diagnosticErrors.delete(name);
                        return value ? 1 : 0;
                    }
                    if (typeof value !== "number" || !Number.isFinite(value)) return null;
                    this.diagnosticErrors.delete(name);
                    return value;
                } catch (error) {
                    if (!this.diagnosticErrors.has(name)) {
                        console.error("LoVis diagnostics could not read " + name, error);
                        this.diagnosticErrors.add(name);
                    }
                    return null;
                }
            };
            const number = (value, digits, unit = "") =>
                value === null ? "N/A" : value.toFixed(digits) + unit;
            const flag = (value) => value === 0 ? "OFF" : value === 1 ? "ON" : "N/A";
            const active = v => v === 1 ? "ink-ok" : "";
            const failure = v => v === 1 ? "ink-red" : "";
            const percent = v => v >= 0 && v <= 100;
            const health = v => percent(v) ? this.cls(v, 75, 45) : "";
            const quantity = v => v >= 0 && v <= 29 ? this.cls(v, 20, 15) : "";
            const carbIce = v => percent(v) ? (v > 15 ? "ink-red" : v > 0 ? "ink-warn" : "") : "";
            const fouling = v => percent(v) ? (v > 40 ? "ink-red" : v > 25 ? "ink-warn" : "") : "";
            const counter = v => v > 180 ? "ink-red" : v > 0 ? "ink-warn" : "";
            const faultBits = v => Number.isInteger(v) && v > 0 ? "ink-warn" : "";
            const colored = (value, format, classify, tag) => {
                const text = format(value);
                const color = value === null ? "" : classify(value);
                const label = { "ink-ok": "Active or normal", "ink-warn": "Caution", "ink-red": "Warning" }[color];
                return color ? `<${tag} class="${color}" aria-label="${label}: ${text}">${text}</${tag}>` : `<${tag}>${text}</${tag}>`;
            };
            const engine = (name, unit, format, classify = () => "") =>
                [1, 2].map(index => colored(read(name(index), unit), format, classify, "td"));
            const rows = [
                ["RPM", engine(i => "GENERAL ENG RPM:" + i, "rpm", v => number(v, 0))],
                ["Manifold pressure", engine(i => "RECIP ENG MANIFOLD PRESSURE:" + i, "inHg", v => number(v, 1, " inHg"))],
                ["Native CHT", engine(i => "ENG CYLINDER HEAD TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["Oil temperature", engine(i => "ENG OIL TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["Engine health", engine(i => "L:Lovis_Wear_Eng" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Propeller health", engine(i => "L:Lovis_Wear_Prop" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Generator health", engine(i => "L:Lovis_Wear_Gen" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Oil quantity", engine(i => "L:Lovis_Eng" + i + "_Oil_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Pilot throttle", engine(i => "L:DUCKWORKS_THROTTLE" + i + "_SET", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                ["Native throttle", engine(i => "GENERAL ENG THROTTLE LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["High blower", engine(i => "L:C47_supercharger_eng" + i, "number", flag, active)],
                ["Carb ice", engine(i => "L:Lovis_Carb_Ice_" + i, "number", v => number(v, 1, "%"), carbIce)],
                ["Plug fouling", engine(i => "L:Lovis_Plug_Foul_" + i, "number", v => number(v, 1, "%"), fouling)],
                ["Boost switch", engine(i => "GENERAL ENG FUEL PUMP SWITCH:" + i, "bool", flag, active)],
                ["Native boost on", engine(i => "GENERAL ENG FUEL PUMP ON:" + i, "bool", flag, active)],
                ["Duckworks boost", engine(i => "L:Duckworks_Switch_Fuel_Pump_" + i, "number", flag, active)],
                ["Pump failure", engine(i => "L:Lovis_Fail_EngFPump" + i, "number", flag, failure)],
                ["Engine failure", engine(i => "L:Lovis_Fail_Eng" + i, "number", flag, failure)],
                ["Fire", engine(i => "L:Lovis_Fire_Eng" + i, "number", flag, failure)],
                ["Native failure", engine(i => "ENG FAILED:" + i, "bool", flag, failure)],
                ["LoVis owns failure", engine(i => "L:Lovis_Eng" + i + "_Failure_Owned", "number", flag, v => v === 1 ? "ink-warn" : "")],
                ["Logged fault bits", engine(i => "L:Lovis_Fault_Eng" + i, "number", v => number(v, 0), faultBits)],
                ["Overheat counter", engine(i => "L:eng" + i + "failcount", "number", v => number(v, 0), counter)]
            ];
            root.querySelector("#diagnostics-status").textContent = available
                ? "READ ONLY — UPDATES ABOUT TWICE PER SECOND WHILE OPEN. PAUSE MAY HOLD VALUES; ZERO DOES NOT PROVE LOVIS IS INITIALIZED."
                : "READ ONLY — SIMVAR API UNAVAILABLE; READINGS CANNOT BE VERIFIED.";
            root.querySelector("#diagnostics-power").innerHTML =
                "BATTERY: " + colored(read("ELECTRICAL MASTER BATTERY", "bool"), flag, active, "span") +
                "  |  CHARGE: " + colored(read("L:Lovis_Battery_Charge_Pct", "number"), v => number(v, 1, "%"),
                    v => percent(v) ? this.cls(v, 60, 35) : "", "span") +
                "  |  MAIN BUS: " + number(read("ELECTRICAL MAIN BUS VOLTAGE", "volts"), 1, " V");
            root.querySelector("#diagnostics-body").innerHTML = rows.map(([label, values]) =>
                `<tr><td>${label}</td>${values[0]}${values[1]}</tr>`
            ).join("");
        }

        renderLog() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const raw = this.readLogRaw();
            if (raw === this.lastLogStr) return;
            this.lastLogStr = raw;
            const rows = raw ? raw.split("~").filter(Boolean) : [];
            const filtered = rows.filter(r => {
                if (this.filter === "FLT") return r.includes("FLT +");
                if (this.filter === "MX") return r.includes("INSP") || r.includes("OVERHAUL") || r.includes("SVC");
                if (this.filter === "SQK") return !r.includes("FLT +") && !r.includes("INSP") && !r.includes("OVERHAUL") && !r.includes("SVC");
                return true;
            });
            root.querySelector("#log-tbody").innerHTML = filtered.length
                ? filtered.map(r => {
                    const parts = r.split(" ");
                    const meta = parts.slice(0, 2).join(" ");
                    const desc = parts.slice(2).join(" ");
                    const isMx = desc.includes("INSP") || desc.includes("OVERHAUL") || desc.includes("SVC");
                    const isFlt = desc.includes("FLT");
                    const cls = isMx ? "ink-ok" : (isFlt ? "" : "ink-red");
                    const sign = isMx ? "A&P MECH #41" : (isFlt ? "PIC LOGGED" : "OPEN SQUAWK");
                    return `<tr><td>${meta}</td><td class="${cls}">${desc}</td><td>${sign}</td></tr>`;
                }).join("")
                : `<tr><td colspan="3">NO LOGBOOK ENTRIES IN THIS CATEGORY</td></tr>`;
        }
        render() {
            const h = sdk.FSComponent.buildComponent;
            return h("div", { ref: this.rootRef, class: "lovis-efb-cover" },
                h("div", { class: "lovis-parchment" },
                    h("div", { class: "lovis-hdr" },
                        h("div", { class: "lovis-code" }, "CIVIL AVIATION RECORD \u2022 LOVIS SIMULATION"),
                        h("div", { class: "lovis-title" }, "AIRCRAFT FLIGHT & MAINTENANCE RECORD"),
                        h("div", { class: "lovis-sub" }, "DOUGLAS DC-3"),
                        h("div", { id: "livery-identity", class: "lovis-sub" }, "AIRCRAFT: UNAVAILABLE")
                    ),
                    h("div", { class: "lovis-meta" },
                        h("div", null, "ENG 1 HOBBS: ", h("span", { id: "val-hb1" }, "0.0"), " HRS"),
                        h("div", null, "ENG 2 HOBBS: ", h("span", { id: "val-hb2" }, "0.0"), " HRS"),
                        h("div", null, "LANDINGS: ", h("span", { id: "val-cyc" }, "0")),
                        h("div", null, "INSP DUE: ", h("span", { id: "val-due" }, "10.0"), " HRS")
                    ),
                    h("div", { class: "lovis-tabs" },
                        h("button", { class: "lovis-tab-btn active", "data-tab": "tab-service" }, "I. LINE SERVICING"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-shop" }, "II. SHOP OVERHAUL"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-log" }, "III. CONTINUOUS LOG"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-diagnostics" }, "IV. DIAGNOSTICS")
                    ),
                    h("div", { id: "tab-service", class: "lovis-pane active" },
                        h("div", { class: "lovis-sec-hdr" }, "FLUID QUANTITIES & ELECTRICAL RESERVE"),
                        h("div", { class: "lovis-grid", id: "fluids-grid" }),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { id: "ramp-status", class: "lovis-note" }, "PARK ON GROUND (<50 RPM, BRAKE SET) FOR RAMP WORK"),
                            h("button", { id: "btn-service", class: "lovis-stamp-btn" }, "REPLENISH OIL, HYD & BATTERY")
                        )
                    ),
                    h("div", { id: "tab-shop", class: "lovis-pane" },
                        h("div", { class: "lovis-sec-hdr" }, "POWERPLANT & AIRFRAME CONDITION"),
                        h("div", { class: "lovis-grid", id: "health-grid" }),
                        h("div", { class: "lovis-sec-hdr" }, "ACTIVE SQUAWKS & DISCREPANCIES"),
                        h("div", { id: "squawk-list", class: "lovis-squawks" }, "NO OPEN DISCREPANCIES"),
                        h("div", { class: "lovis-actions" },
                            h("button", { id: "btn-insp", class: "lovis-stamp-btn" }, "10-HR INSPECTION"),
                            h("button", { id: "btn-ovh-eng", class: "lovis-stamp-btn" }, "OVERHAUL ENGINES"),
                            h("button", { id: "btn-ovh-sys", class: "lovis-stamp-btn" }, "OVERHAUL AIRFRAME")
                        )
                    ),
                    h("div", { id: "tab-log", class: "lovis-pane" },
                        h("div", { class: "lovis-log-bar" },
                            h("select", { id: "log-filter" },
                                h("option", { value: "ALL" }, "ALL ENTRIES"),
                                h("option", { value: "FLT" }, "FLIGHT LEGS"),
                                h("option", { value: "MX" }, "INSPECTIONS & OVERHAULS"),
                                h("option", { value: "SQK" }, "SQUAWKS & FAULTS")
                            ),
                            h("button", { id: "btn-copy-log", class: "lovis-mini-btn" }, "COPY LOG"),
                            h("button", { id: "btn-clear-log", class: "lovis-mini-btn danger" }, "CLEAR")
                        ),
                        h("div", { class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "HOBBS / CYC"),
                                        h("th", null, "ENTRY / DISCREPANCY"),
                                        h("th", null, "SIGN-OFF")
                                    )
                                ),
                                h("tbody", { id: "log-tbody" })
                            )
                        )
                    ),
                    h("div", { id: "tab-diagnostics", class: "lovis-pane" },
                        h("div", { class: "lovis-sec-hdr" }, "LIVE ENGINE DIAGNOSTICS — READ ONLY"),
                        h("div", { id: "diagnostics-status", class: "lovis-note" }, "WAITING FOR READINGS"),
                        h("div", { class: "lovis-note" }, "GREEN: ACTIVE / NORMAL  |  AMBER: CAUTION  |  RED: WARNING. GREEN DOES NOT MEAN SAFE IN ALL CONDITIONS."),
                        h("div", { id: "diagnostics-power", class: "lovis-note" }, "BATTERY: N/A  |  CHARGE: N/A  |  MAIN BUS: N/A"),
                        h("div", { class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl lovis-diagnostics" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "READING"),
                                        h("th", null, "LEFT"),
                                        h("th", null, "RIGHT")
                                    )
                                ),
                                h("tbody", { id: "diagnostics-body" })
                            )
                        )
                    )
                )
            );
        }
    }

    class LovisDC3LogbookApp {
        constructor() {
            this._isInstalled = false;
            this._isReady = false;
            this._favoriteIndex = -1;
            this.available = sdk.Subject.create(true);
            this.BootMode = 0;
            this.SuspendMode = 0;
        }
        async _install(props) {
            if (this._isInstalled) return Promise.reject("Already installed");
            this._isInstalled = true;
            this.bus = props.bus;
            window.EFB_API.loadCss("coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/LovisDC3Logbook.css");
            this._isReady = true;
            return Promise.resolve();
        }
        get isReady() { return this._isReady; }
        get internalName() { return "LovisDC3LogbookApp"; }
        get name() { return "DC-3 Logbook"; }
        get icon() { return "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/app-icon.svg"; }
        get compatibleAircraftModels() { return undefined; }
        get favoriteIndex() { return this._favoriteIndex; }
        set favoriteIndex(i) { this._favoriteIndex = i; }
        render() { return sdk.FSComponent.buildComponent(LovisDC3LogbookPage, { bus: this.bus }); }
    }

    if (window.EFB_API) window.EFB_API.use(LovisDC3LogbookApp);
})();
