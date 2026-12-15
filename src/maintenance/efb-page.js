"use strict";
(() => {
    const sdk = window.msfssdk;
    const diagnosticSystems = [
        ["engine", "ENGINE / PROP", "Feather commands are separate from native feathered state and blade angle. Colors use existing model/EFB boundaries, not operating-limit certification."],
        ["electrical", "ELECTRICAL", "Native v2 generator amps and volts are source readings; line connection, generator switch, and LoVis fault/cut-in states are shown separately. Classic and Retrofit cockpit ammeters use an intentional hybrid simulator display, not historical shunt wiring. Both needles mirror full SHIP battery discharge as a negative value whenever SHIP is connected and supplies current, even with a producing generator; duplicate negative readings must not be added together. Otherwise each needle independently shows its own generator's positive output, including aircraft loads and charging. An unavailable generator then reads zero; its master/switch, RPM, voltage, line, fault/trip and ready-owner cut-in states still gate positive output. The continuous range is -80 to +80 A, saturating at either end. Full batteries do not imply zero generator load. Independent animation lag is disabled to avoid opposite signs during a shared-discharge transition. Bus voltage alone can be backfed and does not prove generator output. Positive native battery load reports discharge and is inverted for the cockpit needles; it is not calibrated charging current. Each variant restores its saved SHIP charge into the native battery, then displays and saves native charge; battery service also updates native charge. V2 circuits model native cranking and provisional energizer and mesh loads. Modeled bus voltage adds an assumed SHIP starter sag; native voltage and the starter interlock are unchanged. The hybrid display awaits live validation; Retrofit has not been live-tested. Generator overcurrent cutout follows the existing RPM/current curve and requires aircraft validation."],
        ["hydraulic", "HYDRAULICS", "System pressure and reservoir are modular readbacks. Scaled pressure proxies are not PSI. Flap caches and cowl targets are not proof of native actuation."],
        ["fuel", "FUEL", "Compare pilot selectors/mixture and boost commands with native selector and pump readback. Selector codes are raw values; this view does not change fuel routing."],
        ["avionics", "AVIONICS / AP", "Circuit power does not certify individual radio operation or warning-lamp rendering. Radio and decision heights are native inputs, not a corrected instrument calibration."],
        ["icing", "COLD WEATHER / ICING", "Cabin heat is the C-47 exhaust-shroud approximation, not the exterior preheater. Left exhaust heats the cabin; right exhaust heats the cockpit. Red warnings indicate a duct above 232 C with electrical supply, not heat ON. Spill valves divert both hot-air supplies. Fluid temperature and flow factor are bounded cold-hydraulic assumptions; compare native valve position and movement before accepting their effect. Manifold moisture is an indication-only model: oil temperature at or above 40 C for 30 seconds thaws a frozen line; BLEED ENG LINES clears modeled engine-line moisture on the ground at 600-800 RPM. Bleeding in flight is unvalidated. BLEED INST LINES does not clear engine-line moisture. Carb ice is the LoVis model percentage. Wing, windshield, and prop de-ice switches are native states. De-icer pressure is a steady RPM-derived gauge estimate; the cockpit needle's cyclic pulse is not synchronized here. Neither the estimate nor switch state proves boot inflation or ice removal. Prop circuit power confirms electrical supply only, not prop ice removal."],
        ["weight", "WEIGHT / BALANCE", "These are native weight readbacks, not a loading planner or a center-of-gravity calculation."],
        ["oxygen", "CREW OXYGEN", "C-47 Classic/Retrofit pilot/copilot oxygen only. Columns are pilot / copilot. Pilot has one isolated G-1; copilot uses the four-cylinder other-crew bank with its other outlets unused. AUTO-MIX OFF means pure oxygen on demand, NOT shutoff. Click regulator body for mask, AUTO-MIX lever for mixture, pipe valve for isolation, and lower knob for emergency continuous flow. Emergency flow uses oxygen even without a mask and is normally closed; 6 L/min is an assumption. Control animations need cockpit validation; no visible masks or animated pressure/flow gauges are modeled. Remaining supplies are saved with the airframe maintenance record. LINE SERVICING provides a separate logged refill: parked, engines stopped, brake set, both supply valves and emergency bypasses closed. Regulator controls still reset each session. Existing records without oxygen data start with full banks once; subsequent sessions restore quantities. Altitude enrichment and breathing cadence are assumptions, anchored to 4.75 man-hours per G-1 at 20,000 ft. No hypoxia effect/protection is implemented. Troop oxygen (EFB FLIGHT tab, one ALL TROOPS ON/OFF toggle for 28 masks) draws from the copilot four-cylinder bank with diluter-demand flow above 8,000 ft; it resets to off each session."]
    ];
    const avionicsSystems = [["avionics", "GENERAL"], ["sperry", "SPERRY"]];
    const faultGroups = [
        ["engines", "ENGINES & ENGINE-DRIVEN FUEL PUMPS"],
        ["electrical", "ELECTRICAL & GENERATORS"],
        ["hydraulics", "HYDRAULICS, GEAR & FLAPS"],
        ["brakes", "WHEEL BRAKES"],
        ["vacuum", "VACUUM"]
    ];
    const defaultTabKey = "LOVIS_DC3_EFB_DEFAULT_TAB";
    const washableGrime = ["REGULAR DIRT PCT", "RUNWAY DIRT PCT", "MUD DIRT PCT", "LEAKS DIRT PCT", "DUST DIRT PCT"];
    const regularGrimeCleanThreshold = 0.000011; // MSFS reported 0.00001 on a clean aircraft.
    const defaultTabs = ["tab-service", "tab-flight", "tab-shop", "tab-log"];
    // Saved preferences from before Planning and Diagnostics were folded into FLIGHT.
    const legacyDefaultTabs = { "tab-planning": ["tab-flight", "cruise"], "tab-diagnostics": ["tab-flight", "diagnostics"] };
    const subPages = { service: ["servicing", "balance"], flight: ["live", "cruise", "checklist", "diagnostics"] };
    const subPageIds = {
        "service-servicing": "service-servicing", "service-balance": "planning-balance",
        "flight-live": "flight-live", "flight-cruise": "planning-cruise",
        "flight-checklist": "flight-checklist", "flight-diagnostics": "flight-diagnostics"
    };
    const flightChecklist = [
        ["PLANNING AND EXTERIOR", [
            "Variant, mission and airframe EFB record - VERIFY; review without servicing.",
            "Route, weather, icing, fuel and alternate - PLAN; calculate independent reserves.",
            "Load, restraints, doors and cargo - CHECK secure.",
            "Airframe, controls, boots, engines, propellers, gear and tires - INSPECT. Before handling pans, compare pan/ground fluids and engine/tank quantities; investigate unexplained fuel loss.",
            "Pitot covers, gust locks, gear pins, bungee, both oil cooler inlet plugs, oil pans and ground equipment - REMOVE before start; verify each state. Use EFB LINE SERVICING for the available device controls.",
            "Snow, frost, ice and obstructions - CHECK; use the cold-weather supplement if needed.",
            "Oil/fuel quantities and sump/strainer water - REVIEW after loaded parked accounting; service, draining or repair only by a separate pilot decision.",
            "Aircraft-record warning, selector disagreement or unexplained fluid loss - HOLD DEPARTURE; see the expanded manual."
        ]],
        ["COCKPIT AND BEFORE START", [
            "Brakes and chocks - SECURE; gear - DOWN and latched; flaps - UP.",
            "Flight controls and trim - FREE and set; autopilot - OFF.",
            "Loaded fuel quantities, restored selectors and intended MAIN selections - VERIFY before reconfiguring; no LoVis crossfeed.",
            "Mixtures - IDLE CUT-OFF; propellers - HIGH RPM; throttles - START setting.",
            "Carburetor air COLD, blowers LOW; cowl flaps OPEN as required, actual openings CHECK. Supply hydraulics if movement is needed; do not trust selector position alone.",
            "Instruments, radios, warning test and oxygen if needed - CHECK.",
            "Both oil cooler inlet plugs REMOVED; heater and hoses DISCONNECTED and clear; propeller areas CLEAR.",
            "CART - DEPLOY and select; both generators - OFF before either starter."
        ]],
        ["START - RIGHT, THEN LEFT", [
            "Selected engine booster pump - ON; fuel pressure - CHECK.",
            "Starter - ENERGIZE and MESH; ignition - BOTH while turning.",
            "Primer - AS NEEDED; after firing, mixture - AUTO RICH; release starter and primer.",
            "Oil and fuel pressure, RPM and engine response - CHECK promptly; abort abnormal start.",
            "Booster pump - OFF after stable running if pressure remains satisfactory; repeat for other engine.",
            "Both engines stable - select SHIP, stow CART, turn generators ON and check indications."
        ]],
        ["WARM-UP, TAXI AND RUN-UP", [
            "Engines - WARM gradually; compare temperatures, oil/fuel pressures, RPM and response. MANIFOLD selector NORMAL; both needles responsive.",
            "Hydraulics - CHECK toward green arc, 675-925 PSI; vacuum and instruments - CHECK.",
            "Cooler plugs, covers, locks, bungee, pins, pans, chocks, heater/hoses and CART - VERIFY CLEAR before taxi.",
            "Brakes - CHECK; tailwheel - UNLOCK for turns, lock for straight taxi.",
            "Run-up area - STOP, brake SET and tailwheel LOCKED.",
            "Ignition, carburetor heat, propeller governor, generators and instruments - CHECK by applicable procedure. Compare bus voltage, separate generator loads and SHIP charge; investigate before RESET.",
            "Blowers - SET to the applicable LOW/HIGH chart. Check normal governor response; full feather is not part of the normal run-up."
        ]],
        ["TAKEOFF AND CLIMB", [
            "MAIN tanks and booster pumps - CHECK / ON; fuel pressures - CHECK.",
            "Mixtures - AUTO RICH; propellers - HIGH RPM; cowl flaps, flaps and trim - SET.",
            "Gear down and latched, controls free, doors and load secure - CONFIRM.",
            "Hydraulics, instruments, radios and lights - CHECK; autopilot - OFF.",
            "Pitot heaters and boots - AS CONDITIONS REQUIRE; boot valve is not fuel crossfeed.",
            "Runway and takeoff data - CONFIRM; tailwheel - LOCK for runway alignment.",
            "Power - APPLY smoothly within selected aircraft chart; maintain directional control.",
            "Positive climb - gear UP and indication CHECK; flaps, power and pumps - AS PROCEDURE DIRECTS."
        ]],
        ["CRUISE, DESCENT AND APPROACH", [
            "Power, mixture, propellers, cooling and LOW/HIGH blowers - SET by applicable chart.",
            "Engine, electrical, hydraulic, vacuum and fuel indications - MONITOR.",
            "Tank selection and fuel reserves - MONITOR; no LoVis fuel crossfeed.",
            "Icing - MONITOR; use pitot heaters and boot valve separately; leave icing if ineffective.",
            "Autopilot - use correct Classic Sperry or Retrofit KAP140 only; monitor and be ready to disconnect.",
            "Approach, runway, weather, landing data and go-around plan - REVIEW.",
            "MAIN tanks and booster pumps - SELECT / ON as directed; fuel pressure - CHECK.",
            "Mixtures, propellers, carburetor air, cooling and blowers - SET for approach.",
            "Autopilot - OFF; gear - DOWN and LATCHED; flaps, trim and tailwheel - SET for landing.",
            "Boots - OFF only when clear of icing and deflated; maintain a stable approach."
        ]],
        ["SHUTDOWN AND PARKING", [
            "Clear runway; flaps UP, cowl flaps AS REQUIRED, trim NEUTRAL and propellers HIGH RPM.",
            "Booster pumps - OFF as directed; tailwheel - UNLOCK for taxi; brakes - CHECK.",
            "Park; brake SET and chocks PLACED. Retain the brake for ground equipment and parked fluid collection.",
            "Mixtures IDLE CUT-OFF; both fuel selectors and boost pumps OFF; ignition, radios/nonessential loads, generators and SHIP OFF in installed sequence. Verify stop and selector positions. MANIFOLD selector - NORMAL after shutdown; do not leave it in a BLEED position.",
            "Engines and starters STOPPED, brake SET, gear DOWN; fit required covers, cooler plugs, gust locks, pins and bungee. Verify each state.",
            "Oil/fuel/water, pan/ground amounts and records - REVIEW before handling. Service, draining, cleanup or repair only by separate pilot approval.",
            "Oil pans - PLACE if wanted overnight and verify INSTALLED; they do not auto-load. Removing pans empties them, not ground spills or aircraft leaks.",
            "Selectors and boost pumps OFF; electrical loads and sources OFF; heat OFF; unused oxygen valves and bypasses CLOSED. Verify the intended safety equipment, cooler plugs, pans and heater arrangement.",
            "Retain brake SET. Allow several unpaused seconds for saving before exit. On the next flight, allow the same aircraft record and parked quantities to load, then inspect before changing fuel selections or equipment."
        ]],
        ["COLD WEATHER", [
            "Cold soak, engine condition and visible ice - CHECK; inspect surfaces, propellers and pitot heads.",
            "Preheat if needed with engines stopped; disconnect equipment before start; use CART.",
            "Brush off frost and snow as required. Reinspect within the indicated holdover period and whenever conditions change; check structural ice separately.",
            "AIRFRAME ICED: NO TAKEOFF or remaining structural ice - DO NOT DEPART.",
            "Complete the ground-ice removal procedure in the expanded manual and confirm the aircraft is clear.",
            "Warm gradually; check control, brake and engine response before taxi and run-up.",
            "In moisture use FWD/AFT pitot heaters as needed; boots and carburetor heat are separate. MANIFOLD - NORMAL; both needles responsive. Frozen lines: thaw above 0 C for 30 continuous seconds. Ground only: 600-800 RPM, BLEED ENG LINES up to 15 seconds, then NORMAL and confirm response.",
            "Check propeller icing separately; leave icing if accumulation continues or protection is ineffective.",
            "Taxi gently. After shutdown, park with brake SET and fit the required covers, cooler plugs, locks, pins and pans. Use installed preheat equipment when required."
        ]],
        ["EMERGENCY - FIRST ACTIONS", [
            "Maintain control and a safe flight path; identify the condition and affected side before moving controls.",
            "Identify the affected engine or system positively and use the applicable expanded instructions in the manual."
        ]],
        ["ENGINE FAILURE / TAKEOFF ABORT", [
            "Before liftoff - close throttles, maintain direction and stop; do not attempt a single-engine takeoff.",
            "In flight - control aircraft, reduce drag as appropriate and positively identify the failed engine.",
            "Affected throttle CLOSED; command feather; mixture IDLE CUT-OFF; fuel OFF.",
            "Verify propeller response; ignition OFF after propeller stops; affected generator OFF.",
            "Monitor the operating engine and systems; plan the nearest suitable landing.",
            "Feather - VERIFY propeller response and decreasing RPM; check the available oil supply."
        ]],
        ["ENGINE FIRE", [
            "Control aircraft and positively identify the affected engine.",
            "Affected throttle CLOSED; command feather; mixture IDLE CUT-OFF; fuel OFF.",
            "Use identified fire-panel cutoffs and select the affected engine; discharge the single-shot bottle.",
            "Ignition and generator OFF as propeller stops; land as soon as possible; do not restart.",
            "Extinguisher - ONE DISCHARGE. Confirm the affected engine before selecting and discharging."
        ]],
        ["FUEL / ENGINE / PROPELLER", [
            "Fuel pressure low - check selected tank, quantity and engine response; corresponding booster pump ON.",
            "No recovery - plan a landing and use engine-failure actions as appropriate; no crossfeed.",
            "Carburetor icing suspected - apply carburetor heat as directed, monitor response and leave icing.",
            "Rising oil temperature or falling pressure - reduce affected power/RPM, increase cooling airflow and plan a suitable landing. A retained cooler plug cannot be removed airborne.",
            "Propeller overspeed or failure to govern - reduce power, monitor RPM and land; see the expanded manual."
        ]],
        ["HYDRAULICS / GEAR", [
            "Check pressure and actual gear, flap and brake indications; avoid repeated cycling.",
            "For hand-pump gear lowering: star valve CLOSED, gear DOWN, pump; confirm down and latched.",
            "Return gear selector NEUTRAL as directed; no fixed pump stroke count.",
            "Red star valve is not the separate autopilot emergency shutoff; anticipate impaired braking."
        ]],
        ["ELECTRICAL / INSTRUMENT / AP", [
            "Generator abnormal - reduce nonessential loads; monitor remaining sources.",
            "Smoke or fire indication - isolate a positively identified load; land if safety is uncertain.",
            "Instrument disagreement - cross-check other references and aircraft response.",
            "Autopilot abnormal - DISCONNECT; fly manually. Use the correct Classic or Retrofit controls."
        ]],
        ["ICING / HEAT / OXYGEN", [
            "Unreliable airspeed in icing - use remaining attitude/power references; FWD/AFT pitot heat ON.",
            "Airframe ice - operate boots as required; leave icing if ineffective. Check propellers separately.",
            "Heat warning or smoke - reduce/stop heat, open applicable spill path and land if needed.",
            "Oxygen concern - check supply, mask and demand. Descend if the required supply cannot be maintained."
        ]],
        ["FORCED LANDING / DITCHING", [
            "Select a suitable reachable area; configure for the surface and aircraft condition. Secure occupants and cargo when time permits.",
            "After stopping, secure the aircraft as circumstances permit and use the safest available exit.",
            "Use the expanded instructions for the landing configuration and securing sequence."
        ]],
        ["MANIFOLD INDICATION", [
            "Cross-check RPM, fuel flow and response; selector NORMAL. BLEED reads ambient; OPPOSITE exchanges needles.",
            "Ground only: thaw frozen lines above 0 C for 30 continuous seconds; affected engine 600-800 RPM, BLEED ENG LINES up to 15 seconds, then NORMAL and confirm response.",
            "Do not depart with unreliable indications. In flight use remaining references and plan a suitable landing; no improvised airborne bleeding procedure."
        ]],
        ["PARKED LEAK / WATER / RECORD", [
            "Engines/starters STOPPED, brake SET, fuel selectors/boost pumps OFF. Before pan removal, compare oil/fuel, pan/ground amounts and sump/strainer water.",
            "Unexplained fuel loss or inadequate oil - NO START pending investigation. Drain/service/repair only if authorized; then recheck. Removing pans empties them; it does not refill oil or clean the ground.",
            "WASH AIRCRAFT removes aircraft grime, not ground spills, pan contents or the cause of leakage. Inspect and correct the leak.",
            "Aircraft-record or parked fuel warning - HOLD. Review the matching saved baseline; do not clear logs, delete records or force fluid quantities.",
            "If the pilot accepts the reviewed parked baseline, confirm recovery, retain current fuel and saved oil/pans, then reload and check. Establish an uncertain result before repeating an action; use the expanded manual."
        ]]
    ];
    const planning = window.LovisAutomaticOwnerMetadata20261122.planning;
    const cruiseBands = [
        [[1900,30.5,79],[1800,30.5,76],[1700,30,69],[1700,28,64],[1700,26,60]],
        [[1900,30.5,82],[1800,30,76],[1700,29.5,71],[1700,28.5,65],[1700,27,61]],
        [[1900,30,83],[1800,29.5,77],[1750,29,72],[1700,27.5,66],[1700,25.5,62]],
        [[1900,30,85],[1800,29.5,78],[1750,28.5,73],[1700,27.5,67],[1700,25.5,63]],
        [[1950,29.5,87],[1850,29,81],[1800,28,74],[1700,27.5,69],[1700,25,64]],
        [[2000,28.5,88],[2000,27,83],[1900,27,76],[1800,26,71],[1700,25.5,66]],
        [[2200,26.5,94],[2100,26,85],[2000,25.5,79],[1900,25,73],[1800,24,67]],
        [[2350,26.5,109],[2200,25,88],[2100,25,81],[2000,24,75],[1900,23,68]]
    ];
    const weightBands = [[29000,31000],[27000,29000],[25000,27000],[23000,25000],[19000,23000]];
    const sperryNotes = "Classic independent servos: blue lever forward engages only after full animated travel; aft releases immediately. Normally leave the red isolation control ON and panel AP valve open. Modeled AP oil pressure follows left-engine RPM with both isolation controls open and adequate reservoir; it is independent of blue lever position and servo engagement. This pressure behavior is a simulator approximation, not confirmed plumbing for this cockpit. Align course and bank/pitch follow-up indices before engagement. Vacuum and oil are modeled gauge estimates, not measured needle positions; gyro timing and override threshold remain provisional.";

    function readNativeSimVar(name, unit) {
        const reader = window.LovisAutomaticOwnerBrowser20261122;
        if (!reader || typeof reader.readSimVar !== "function")
            throw new Error("owner_simvar_reader_unavailable");
        return reader.readSimVar(name, unit);
    }

    function airframeName(title) {
        const metadata = window.LovisAutomaticOwnerMetadata20261122;
        const mapping = window.LovisAircraftIdentity20261204.resolve(metadata, title);
        return mapping ? mapping.airframe : null;
    }

    function generatorTestBaselines(log) {
        return log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:") && entry.includes(":BASELINE:"))
            .map(entry => {
                const match = /^LOVIS_GENERATOR_TEST:([a-f0-9]{32}):(1|2):BASELINE:(.*)$/.exec(entry);
                if (!match) return { entry, error: "unrecognized_baseline_entry" };
                try {
                    const baseline = JSON.parse(match[3]);
                    if (!baseline || baseline.version !== 1 || !baseline.source ||
                        !Array.isArray(baseline.generators) || baseline.generators.length !== 2)
                        throw new Error("invalid_baseline_shape");
                    return { testId: match[1], generator: Number(match[2]), baseline };
                } catch (error) {
                    console.error("LoVis saved generator baseline unreadable", error);
                    return { entry, error: String(error.message || error) };
                }
            });
    }

    const parkingAirportLookup = (() => {
        let listenerReady = null;
        const searches = new Map();
        const earlySearchResults = new Map();
        const facilities = new Map();
        const airportNames = new Map();

        function airportKey(icao) {
            return [icao.type, icao.region, icao.airport, icao.ident].join("|");
        }

        function completeWaiter(waiters, key, value, error) {
            const waiter = waiters.get(key);
            if (!waiter) return false;
            clearTimeout(waiter.timer);
            waiters.delete(key);
            if (error) waiter.reject(error);
            else waiter.resolve(value);
            return true;
        }

        function onSearchCompleted(results) {
            const key = results.sessionId + ":" + results.searchId;
            if (completeWaiter(searches, key, results)) return;
            earlySearchResults.set(key, results);
            if (earlySearchResults.size > 8)
                earlySearchResults.delete(earlySearchResults.keys().next().value);
        }

        function onAirportReceived(airport) {
            if (!airport || !airport.icaoStruct) return;
            completeWaiter(facilities, airportKey(airport.icaoStruct), airport);
        }

        function ensureListener() {
            if (listenerReady) return listenerReady;
            listenerReady = new Promise((resolve, reject) => {
                let listener;
                const timer = setTimeout(() => reject(new Error("facility_listener_timeout")), 10000);
                try {
                    listener = window.RegisterViewListener("JS_LISTENER_FACILITY", () => {
                        try {
                            listener.on("NearestSearchCompletedWithStruct", onSearchCompleted);
                            listener.on("SendAirport", onAirportReceived);
                            clearTimeout(timer);
                            resolve();
                        } catch (error) {
                            clearTimeout(timer);
                            reject(error);
                        }
                    }, true);
                } catch (error) {
                    clearTimeout(timer);
                    reject(error);
                }
            });
            return listenerReady;
        }

        function waitForResult(waiters, key, errorCode) {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    waiters.delete(key);
                    reject(new Error(errorCode));
                }, 10000);
                waiters.set(key, { resolve, reject, timer });
            });
        }

        async function nearestAirport(latitude, longitude) {
            if (typeof window.RegisterViewListener !== "function" ||
                !window.Coherent || typeof window.Coherent.call !== "function")
                throw new Error("facility_api_unavailable");
            await ensureListener();
            const sessionId = await window.Coherent.call("START_NEAREST_SEARCH_SESSION_WITH_STRUCT", 1);
            if (!Number.isSafeInteger(sessionId) || sessionId < 0)
                throw new Error("nearest_airport_session_invalid");
            const searchId = await window.Coherent.call("SEARCH_NEAREST", sessionId, latitude, longitude, 500000, 1);
            if (!Number.isSafeInteger(searchId) || searchId < 0)
                throw new Error("nearest_airport_search_invalid");
            const searchKey = sessionId + ":" + searchId;
            let results = earlySearchResults.get(searchKey);
            if (results) earlySearchResults.delete(searchKey);
            else results = await waitForResult(searches, searchKey, "nearest_airport_search_timeout");
            const icao = Array.isArray(results.added) ? results.added[0] : null;
            if (!icao || typeof icao.ident !== "string" || !icao.ident.trim()) return null;

            const key = airportKey(icao);
            if (airportNames.has(key)) return airportNames.get(key);
            let name = null;
            try {
                const airportPromise = waitForResult(facilities, key, "nearest_airport_facility_timeout");
                try {
                    const valid = await window.Coherent.call("LOAD_AIRPORT_FROM_STRUCT", icao, 0);
                    if (valid !== true) throw new Error("nearest_airport_facility_invalid");
                } catch (error) {
                    completeWaiter(facilities, key, null, error);
                }
                const airport = await airportPromise;
                if (typeof airport.name !== "string" || !airport.name.trim())
                    throw new Error("nearest_airport_name_unavailable");
                name = airport.name.trim();
                if (name.startsWith("TT:")) {
                    if (!window.Utils || typeof window.Utils.Translate !== "function")
                        throw new Error("nearest_airport_translation_unavailable");
                    name = window.Utils.Translate(name);
                    if (typeof name !== "string" || !name.trim() || name.trim().startsWith("TT:"))
                        throw new Error("nearest_airport_translation_unresolved");
                    name = name.trim();
                }
            } catch (error) {
                console.error("LoVis nearest airport name unavailable", error);
                name = null;
            }
            const result = { name, ident: icao.ident.trim() };
            airportNames.set(key, result);
            return result;
        }

        return { nearestAirport };
    })();

    class LovisDC3LogbookPage extends sdk.DisplayComponent {
        constructor(props) {
            super(props);
            this.rootRef = sdk.FSComponent.createRef();
            this.filter = "ALL";
            this.lastLogStr = "";
            this.timer = null;
            this.activeTab = "tab-service";
            this.diagnosticsSystem = "engine";
            this.avionicsSystem = "avionics";
            this.diagnosticErrors = new Set();
            this.identityErrors = new Set();
            this.serviceReadErrors = new Set();
            this.washRequest = null;
            this.washStatus = "";
            this.parkingConfirmation = null;
            this.parkingSending = false;
            this.parkingAwaiting = null;
            this.parkingError = "";
            this.parkingAirportKey = "";
            this.parkingAirportState = "idle";
            this.parkingAirportName = null;
            this.parkingAirportPromise = null;
            this.oxygenRequestError = "";
            this.oxygenRequestPending = false;
            this.oxygenAwaiting = null;
            this.safetyDevices = {};
            for (const device of ["Chocks", "Gust_Locks", "Pitot_Covers", "Gear_Pins", "Oil_Pans", "Oil_Cooler_Plug_1", "Oil_Cooler_Plug_2"])
                this.safetyDevices[device] = { error: "", pending: false, awaiting: null };
            this.preheatRequestError = "";
            this.preheatRequestPending = false;
            this.preheatAwaiting = null;
            this.preheatMode = 2;
            this.cartRequestPending = false;
            this.cartAwaiting = null;
            this.cartRequestError = "";
            this.servicePage = "servicing";
            this.flightPage = "live";
            this.checklistSection = 0;
            this.checklistGroup = 0;
            this.planApplyPending = false;
            this.planZone = "";
            this.planZoneFirstIndex = -1;
            this.planPassengerStation = -1;
            this.maintenanceItem = 1;
            this.serviceItem = 1;
            this.frostConfirmation = null;
            this.importNames = new Map();
        }

        liveryName(title) {
            const match = /^LOVIS_IMPORT_V1_(?:DC3|C47)_(?:CLASSIC|RETROFIT)_([0-9a-f]{64})$/.exec(title);
            if (!match) return title;
            if (!this.importNames.has(title)) {
                this.importNames.set(title, "AIRCRAFT NAME LOADING");
                const url = "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Liveries/" + match[1] + ".json";
                Promise.resolve().then(() => window.fetch(url)).then(response => {
                    if (!response.ok) throw new Error("livery_name_http_" + response.status);
                    return response.json();
                }).then(data => {
                    if (!data || data.title !== title || typeof data.displayName !== "string" ||
                        !data.displayName.trim()) throw new Error("invalid_livery_name");
                    this.importNames.set(title, data.displayName);
                }).catch(error => {
                    console.error("LoVis livery name unavailable", error);
                    this.importNames.set(title, "AIRCRAFT NAME UNAVAILABLE");
                });
            }
            return this.importNames.get(title);
        }

        onOpen() {
            this.refresh();
            if (!this.timer) this.timer = setInterval(() => this.refresh(), 500);
        }

        onResume() { this.onOpen(); }
        onPause() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
        onClose() {
            this.onPause();
            this.parkingConfirmation = null;
            this.clearGeneratorPreparation();
            if (this.washRequest) {
                this.washRequest = null;
                this.washStatus = "WASH STOPPED; CHECK NATIVE GRIME LEVELS. NO AUTOMATIC RETRY.";
            }
        }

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
                    this.showSubPages();
                };
            });
            const defaultTab = root.querySelector("#default-tab");
            const settingsStatus = root.querySelector("#settings-status");
            try {
                let saved = window.localStorage.getItem(defaultTabKey);
                if (legacyDefaultTabs[saved]) {
                    this.flightPage = legacyDefaultTabs[saved][1];
                    saved = legacyDefaultTabs[saved][0];
                }
                if (saved && !defaultTabs.includes(saved)) throw new Error("invalid_saved_default_page");
                defaultTab.value = saved || "tab-service";
                settingsStatus.textContent = "PREFERENCE IS LOCAL TO THIS DEVICE; DOES NOT CHANGE AIRCRAFT RECORDS.";
            } catch (error) {
                console.error("LoVis EFB preference could not be read", error);
                defaultTab.value = "tab-service";
                settingsStatus.textContent = "PREFERENCE UNAVAILABLE; OPENING PRE-FLIGHT. " + String(error.message || error);
            }
            const initial = Array.from(root.querySelectorAll(".lovis-tab-btn"))
                .find(btn => btn.dataset.tab === defaultTab.value);
            if (initial) initial.onclick();
            defaultTab.onchange = () => {
                try {
                    if (!defaultTabs.includes(defaultTab.value)) throw new Error("invalid_default_page");
                    window.localStorage.setItem(defaultTabKey, defaultTab.value);
                    if (window.localStorage.getItem(defaultTabKey) !== defaultTab.value)
                        throw new Error("default_page_save_not_confirmed");
                    settingsStatus.textContent = "DEFAULT PAGE SAVED; APPLIES WHEN THE LOGBOOK IS REINITIALIZED.";
                } catch (error) {
                    console.error("LoVis EFB preference could not be saved", error);
                    settingsStatus.textContent = "PREFERENCE NOT SAVED. " + String(error.message || error);
                }
            };
            const stageFaultSetting = index => {
                const button = root.querySelector(index === -1 ? "#failure-effects" : "#fault-" + faultGroups[index][0]);
                if (button.disabled) return;
                const mask = this.failureEffectsDraft ? this.failureEffectsDraft.mask :
                    this.readServiceNumber("L:Lovis_FaultEffects_SystemMask");
                const disabled = this.failureEffectsDraft ? this.failureEffectsDraft.disabled :
                    this.readServiceNumber("L:Lovis_FailureEffects_Disabled");
                if (![0, 1].includes(disabled) || !Number.isInteger(mask) || mask < 0 || mask > 31) {
                    console.error("LoVis fault settings unavailable for editing");
                    this.failureEffectsRequestError = "CURRENT FAULT SETTINGS UNAVAILABLE; NO CHANGE STAGED.";
                    this.refresh();
                    return;
                }
                this.failureEffectsDraft = {
                    disabled: index === -1 ? 1 - disabled : disabled,
                    mask: index === -1 ? mask : mask ^ (1 << index),
                    title: SimVar.GetSimVarValue("TITLE", "string")
                };
                this.failureEffectsConfirmation = null;
                this.failureEffectsRequestError = "";
                this.refresh();
            };
            root.querySelector("#failure-effects").onclick = () => stageFaultSetting(-1);
            faultGroups.forEach(([group], index) => {
                root.querySelector("#fault-" + group).onclick = () => stageFaultSetting(index);
            });
            root.querySelector("#btn-fault-apply").onclick = () => this.requestFailureEffects();
            root.querySelectorAll(".lovis-system-btn").forEach(btn => {
                btn.onclick = () => this.selectDiagnosticsSystem(btn.dataset.system);
            });
            root.querySelectorAll(".lovis-avionics-btn").forEach(btn => {
                btn.onclick = () => this.selectAvionicsSystem(btn.dataset.system);
            });
            root.querySelector("#btn-service").onclick = () => this.requestMaintenance("L:Lovis_Service_Aircraft");
            root.querySelector("#btn-oxygen").onclick = () => this.requestOxygenRefill();
            root.querySelector("#btn-wash-aircraft").onclick = () => this.washAircraft();
            root.querySelector("#btn-parking-return").onclick = () => this.requestParkingReturn();
            root.querySelector("#btn-parking-cancel").onclick = () => {
                this.parkingConfirmation = null;
                this.refreshParking();
            };
            flightChecklist.forEach((_section, index) => {
                root.querySelector("#checklist-section-" + index).onclick = () => this.showChecklistSection(index);
            });
            root.querySelector("#checklist-previous").onclick = () => this.showChecklistGroup(this.checklistGroup - 1);
            root.querySelector("#checklist-next").onclick = () => this.showChecklistGroup(this.checklistGroup + 1);
            this.showChecklistGroup(0);
            root.querySelector("#btn-troops").onclick = () => this.toggleTroops();
            for (const device of ["Chocks", "Gust_Locks", "Pitot_Covers", "Gear_Pins", "Oil_Pans", "Oil_Cooler_Plug_1", "Oil_Cooler_Plug_2"])
                root.querySelector("#btn-safety-" + device).onclick = () => this.requestSafetyDevice(device);
            for (const mode of [1, 2, 3]) {
                root.querySelector("#preheat-mode-" + mode).onclick = () => {
                    if (root.querySelector("#preheat-mode-" + mode).disabled) return;
                    this.preheatMode = mode;
                    this.refresh();
                };
            }
            root.querySelector("#btn-preheat").onclick = () => this.requestPreheat();
            for (const mode of [0, 1, 2])
                root.querySelector("#cart-mode-" + mode).onclick = () => this.requestCartMode(mode);
            for (const [group, pages] of Object.entries(subPages)) {
                for (const page of pages) {
                    root.querySelector("#" + subPageIds[group + "-" + page]).onclick = () => {
                        this[group + "Page"] = page;
                        this.showSubPages();
                    };
                }
            }
            for (const id of ["cruise-altitude", "cruise-weight"]) {
                root.querySelector("#" + id).value = "auto";
                root.querySelector("#" + id).onchange = () => this.refreshPlanning();
            }
            for (const zone of planning.cargoCompartments) {
                root.querySelector("#plan-zone-" + zone.name).onclick = () => {
                    if (root.querySelector("#plan-zone-" + zone.name).disabled) return;
                    this.planZone = zone.name;
                    this.planZoneFirstIndex = -1;
                    this.refreshPlanning();
                    if (this.planZoneFirstIndex >= 0)
                        root.querySelector("#plan-payload-" + this.planZoneFirstIndex).focus();
                };
            }
            for (let index = 2; index <= 10; index++) {
                root.querySelector("#plan-passenger-" + index).onclick = () => {
                    if (root.querySelector("#plan-passenger-" + index).disabled) return;
                    this.planPassengerStation = index;
                    this.refreshPlanning();
                    root.querySelector("#plan-payload-" + index).focus();
                };
            }
            for (const [prefix, items] of [["payload", planning.stations], ["fuel", planning.fuelTanks]]) {
                items.forEach((_item, index) => {
                    const input = root.querySelector("#plan-" + prefix + "-" + index);
                    input.value = "";
                    input.oninput = () => this.refreshPlanning();
                });
            }
            root.querySelector("#plan-reset").onclick = () => {
                if (this.planApplyPending) return;
                for (const [prefix, items] of [["payload", planning.stations], ["fuel", planning.fuelTanks]])
                    items.forEach((_item, index) => { root.querySelector("#plan-" + prefix + "-" + index).value = ""; });
                this.refreshPlanning();
            };
            root.querySelector("#plan-apply").onclick = () => this.applyLoadingPlan();
            for (const interval of [25, 50, 100])
                root.querySelector("#btn-insp-" + interval).onclick = () => this.requestShopAction("Inspection", interval);
            root.querySelector("#btn-item-prev").onclick = () => this.changeWorkItem("Item_Work", -1);
            root.querySelector("#btn-item-next").onclick = () => this.changeWorkItem("Item_Work", 1);
            root.querySelector("#btn-item-inspect").onclick = () =>
                this.requestShopAction("Item_Work", this.maintenanceItem);
            root.querySelector("#btn-item-repair").onclick = () => {
                const item = this.maintenanceItem;
                if (!this.itemRepairConfirmation || this.itemRepairConfirmation.item !== item ||
                    this.itemRepairConfirmation.title !== SimVar.GetSimVarValue("TITLE", "string") ||
                    Date.now() >= this.itemRepairConfirmation.expires) {
                    this.itemRepairConfirmation = { item, title: SimVar.GetSimVarValue("TITLE", "string"), expires: Date.now() + 15000 };
                    this.refresh();
                } else {
                    this.itemRepairConfirmation = null;
                    this.requestShopAction("Item_Work", 100 + item);
                }
            };
            root.querySelector("#btn-ovh-eng").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Overhaul_Eng");
            root.querySelector("#btn-supply-prev").onclick = () => this.changeWorkItem("Supply_Work", -1);
            root.querySelector("#btn-supply-next").onclick = () => this.changeWorkItem("Supply_Work", 1);
            root.querySelector("#btn-supply-service").onclick = () => {
                const item = this.serviceItem;
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (!this.supplyConfirmation || this.supplyConfirmation.item !== item ||
                    this.supplyConfirmation.title !== title || Date.now() >= this.supplyConfirmation.expires) {
                    this.supplyConfirmation = { item, title, expires: Date.now() + 15000 };
                    this.refresh();
                } else {
                    this.supplyConfirmation = null;
                    this.requestShopAction("Supply_Work", 100 + item);
                }
            };
            root.querySelector("#btn-frost").onclick = () => {
                const item = this.frostServiceItem();
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (!item) return;
                if (!this.frostConfirmation || this.frostConfirmation.title !== title ||
                    Date.now() >= this.frostConfirmation.expires) {
                    this.frostConfirmation = { title, expires: Date.now() + 15000 };
                    this.refresh();
                } else {
                    this.frostConfirmation = null;
                    this.requestShopAction("Supply_Work", 100 + item, "frost");
                }
            };
            root.querySelector("#btn-ovh-sys").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Overhaul_Sys");
            root.querySelector("#log-filter").onchange = (e) => {
                this.filter = e.target.value;
                this.lastLogStr = "";
                this.renderLog();
            };
            root.querySelector("#btn-copy-log").onclick = () => this.copyOwnerLog();
            root.querySelector("#btn-clear-log").onclick = () => this.clearOwnerLog();
            root.querySelector("#btn-initialize-owner").onclick = () => this.initializeOwnerRecord();
            root.querySelector("#btn-inspect-owner").onclick = () => this.inspectOwner();
            root.querySelector("#btn-check-generator-clock").onclick = () => this.checkGeneratorClock();
            root.querySelector("#btn-prepare-generator1").onclick = () => this.prepareGeneratorTest(1);
            root.querySelector("#btn-prepare-generator2").onclick = () => this.prepareGeneratorTest(2);
            root.querySelector("#btn-review-generator-markers").onclick = () => this.reviewGeneratorMarkers();
            root.querySelector("#btn-review-stopped-journal").onclick = () => this.reviewStoppedJournal();
            root.querySelector("#btn-review-fuel-journal").onclick = () => this.reviewFuelJournal();
            root.querySelector("#btn-confirm-fuel-recovery").onclick = () => this.confirmFuelRecovery();
            root.querySelector("#btn-review-parked-leak").onclick = () => this.reviewParkedLeak();
            root.querySelector("#btn-confirm-parked-leak").onclick = () => this.confirmParkedLeak();
            root.querySelector("#btn-copy-generator-snapshot").onclick = () => this.copyGeneratorSnapshot();
            root.querySelector("#btn-prepare-generator-recovery").onclick = () => this.prepareGeneratorRecovery();
            root.querySelector("#btn-arm-generator-test").onclick = () => this.armGeneratorExecution();
            root.querySelector("#btn-confirm-generator-test").onclick = () => this.executePreparedGeneratorTest();
            root.querySelector("#btn-cancel-generator-test").onclick = () => this.cancelGeneratorPreparation();
            this.onOpen();
        }

        async inspectOwner() {
            if (this.inspectionPending) return;
            this.inspectionPending = true;
            const root = this.rootRef.getOrDefault();
            const button = root.querySelector("#btn-inspect-owner");
            const status = root.querySelector("#owner-inspection-status");
            button.disabled = true;
            status.textContent = "CHECKING OWNER CONNECTION; READ ONLY.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const result = await this.logClient.inspectDriver();
                status.textContent = "DRIVER REPLIED: " + result.title + " | " +
                    result.variant.toUpperCase() + ". SNAPSHOT ONLY; NO TEST EXECUTED.";
            } catch (error) {
                console.error("LoVis Driver connection check failed", error);
                status.textContent = "OWNER CONNECTION UNKNOWN; NO RETRY. " + String(error.message || error);
            } finally {
                button.disabled = false;
                this.inspectionPending = false;
            }
        }

        async prepareGeneratorTest(generator) {
            return this.captureGeneratorSnapshot(generator);
        }

        async checkGeneratorClock() {
            if (this.inspectionPending) return;
            this.inspectionPending = true;
            const root = this.rootRef.getOrDefault(), button = root.querySelector("#btn-check-generator-clock");
            const status = root.querySelector("#owner-inspection-status");
            button.disabled = true;
            status.textContent = "CHECKING TEST CLOCK; READ ONLY.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const identity = await this.logClient.inspectDriver();
                await this.logClient.checkGeneratorClock(identity);
                status.textContent = "TEST CLOCK AVAILABLE AT THIS INSTANT. NO FAULT EXECUTED; PAUSE SAFETY NOT PROVEN.";
            } catch (error) {
                console.error("LoVis generator clock check failed", error);
                status.textContent = "TEST CLOCK UNAVAILABLE OR UNKNOWN; DO NOT RUN TEST. " + String(error.message || error);
            } finally {
                button.disabled = false;
                this.inspectionPending = false;
            }
        }

        async reviewGeneratorMarkers() {
            return this.captureGeneratorSnapshot(null);
        }

        async reviewParkedLeak() {
            if (this.parkedReviewPending) return;
            this.parkedReviewPending = true;this.parkedRecovery = null;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#parked-leak-status");
            root.querySelector("#btn-confirm-parked-leak").disabled = true;
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const review = await this.logClient.reviewParkedLeak();
                const fuel = ["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"].map(name =>
                    window.LovisAutomaticOwnerBrowser20261122.readSimVar("FUEL TANK " + name + " QUANTITY", "gallons"));
                if (!fuel.every(value => Number.isFinite(value) && value >= 0)) throw new Error("invalid_fuel_reading");
                const saved = {};
                window.LovisAutomaticOwnerMetadata20261122.fields.forEach((name,index) => {
                    if (name.indexOf("L:Lovis_Parked_") === 0 || /^L:Lovis_Eng[12]_Oil_Gal$/.test(name))
                        saved[name] = review.state.values[index];
                });
                root.querySelector("#parked-leak-snapshot").textContent =
                    JSON.stringify({title:review.title, revision:review.savedRevision,
                        interruptedTransaction:review.code === 1, currentFuelGallons:fuel, saved}, null, 2);
                this.parkedRecovery = {review, fuel, expires:Date.now()+60000};
                root.querySelector("#btn-confirm-parked-leak").disabled = false;
                status.textContent = "REVIEW ONLY. CONFIRM KEEPS CURRENT FUEL AND COMMITTED OIL/PANS; SKIPS THE UNCERTAIN INTERVAL. OWNER MUST BE STOPPED.";
            } catch (error) {
                console.error("LoVis parked leakage review failed", error);
                status.textContent = "REVIEW FAILED; NO CHANGES. " + String(error.message || error);
            } finally { this.parkedReviewPending = false; }
        }

        async confirmParkedLeak() {
            if (this.parkedReviewPending || !this.parkedRecovery) return;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#parked-leak-status");
            const prepared = this.parkedRecovery;this.parkedRecovery = null;
            root.querySelector("#btn-confirm-parked-leak").disabled = true;
            if (Date.now() >= prepared.expires) {status.textContent = "REVIEW EXPIRED; NO CHANGES.";return;}
            this.parkedReviewPending = true;
            try {
                await this.logClient.recoverParkedLeak(prepared.review, prepared.fuel);
                status.textContent = "CURRENT FUEL ACCEPTED; UNCERTAIN INTERVAL SKIPPED. RELOAD AIRCRAFT.";
            } catch (error) {
                console.error("LoVis parked leakage recovery failed", error);
                status.textContent = "REFUSED OR UNKNOWN; DO NOT RETRY WITHOUT REVIEW. " + String(error.message || error);
            } finally {this.parkedReviewPending = false;}
        }

        async reviewFuelJournal() {
            if (this.fuelReviewPending) return;
            this.fuelReviewPending = true;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#fuel-recovery-status");
            const confirm = root.querySelector("#btn-confirm-fuel-recovery");
            const snapshot = root.querySelector("#fuel-recovery-snapshot");
            confirm.disabled = true;this.fuelRecovery = null;snapshot.textContent = "";
            status.textContent = "READING FUEL RESTORE JOURNAL; NO CHANGES.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                let review = await this.logClient.reviewFuelJournal(), legacy = false;
                if (review.status === "fuel_journal_absent" || review.state.values[0] !== 1) {
                    const saved = await this.logClient.reviewSavedJournal();
                    if (saved.state.log.some(entry => entry.indexOf("LOVIS_FUEL_RESTORE:") === 0)) {
                        review = saved;legacy = true;
                    } else {
                        status.textContent = "NO ACTIVE FUEL RESTORE TO RECOVER.";
                        return;
                    }
                }
                const readings = this.fuelJournalReadings(review.title);
                const left = readings.find(item => item.name === "FUEL TANK SELECTOR:1").value;
                const right = readings.find(item => item.name === "FUEL TANK SELECTOR:2").value;
                snapshot.textContent = JSON.stringify(legacy ?
                    {title:review.title,revision:review.savedRevision,
                        legacyMarkers:review.state.log.filter(entry => entry.indexOf("LOVIS_FUEL_RESTORE:") === 0),
                        readings} :
                    {title:review.title,revision:review.savedRevision,
                        journalState:review.state.values[0],plannedControls:review.state.controls.slice(0,4),
                        readings}, null, 2);
                this.fuelRecovery = {review,left,right,legacy,expires:Date.now()+60000};
                confirm.disabled = false;
                status.textContent = "REVIEW SELECTORS AND PARKED CONDITIONS. CONFIRM ONLY AFTER INSPECTION; RESTART REQUIRED.";
            } catch (error) {
                console.error("LoVis fuel journal review failed", error);
                const message = String(error.message || error), receipt = this.logClient && this.logClient.lastReceipt;
                const code = message === "fuel_journal_review_unavailable" && receipt &&
                    receipt.operation === "fuel_journal_review" && receipt.status === message &&
                    Number.isInteger(receipt.code) ? " (native code " + receipt.code + ")" : "";
                const io = code && typeof receipt.ioFile === "string" &&
                    typeof receipt.ioOperation === "string" && Number.isInteger(receipt.ioErrno) ?
                    " [" + receipt.ioFile + " " + receipt.ioOperation + ", errno " + receipt.ioErrno + "]" : "";
                status.textContent = "FUEL JOURNAL REVIEW FAILED; NO CHANGES. " + message + code + io;
            } finally {
                this.fuelReviewPending = false;
            }
        }

        async confirmFuelRecovery() {
            if (this.fuelReviewPending || !this.fuelRecovery) return;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#fuel-recovery-status");
            const prepared = this.fuelRecovery;
            this.fuelRecovery = null;root.querySelector("#btn-confirm-fuel-recovery").disabled = true;
            if (Date.now() >= prepared.expires) {
                status.textContent = "REVIEW EXPIRED; NO CHANGES.";
                return;
            }
            this.fuelReviewPending = true;
            status.textContent = "RECOVERY REQUEST SENT ONCE; DO NOT RETRY IF THE RESULT IS UNKNOWN.";
            try {
                if (prepared.legacy)
                    await this.logClient.recoverLegacyFuel(prepared.review,prepared.left,prepared.right);
                else await this.logClient.recoverFuelJournal(prepared.review,prepared.left,prepared.right);
                status.textContent = "RECOVERY RECORDED. RELOAD AIRCRAFT; OLD FUEL SELECTION WILL NOT BE REPLAYED.";
            } catch (error) {
                console.error("LoVis fuel journal recovery failed", error);
                status.textContent = "RECOVERY REFUSED OR UNKNOWN; DO NOT RETRY. " + String(error.message || error);
            } finally {
                this.fuelReviewPending = false;
            }
        }

        async reviewStoppedJournal() {
            if (this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            const root = this.rootRef.getOrDefault();
            const buttons = [root.querySelector("#btn-prepare-generator1"), root.querySelector("#btn-prepare-generator2"),
                root.querySelector("#btn-review-generator-markers"), root.querySelector("#btn-review-stopped-journal")];
            const status = root.querySelector("#generator-preparation-status");
            const snapshot = root.querySelector("#generator-preparation-snapshot");
            const copy = root.querySelector("#btn-copy-generator-snapshot");
            this.generatorSnapshot = null;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            snapshot.textContent = "";
            copy.disabled = true;
            buttons.forEach(button => { button.disabled = true; });
            status.textContent = "READING SAVED RECORD; NO RECOVERY WILL BE EXECUTED.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const saved = await this.logClient.reviewSavedJournal();
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const mapping = window.LovisAircraftIdentity20261204.resolve(metadata, saved.title);
                const state = saved.state;
                if (!mapping || mapping.variant.toLowerCase() !== "classic" ||
                    !state || !Array.isArray(state.values) || state.values.length !== metadata.fields.length ||
                    !state.values.every(Number.isFinite) || !Array.isArray(state.controls) ||
                    state.controls.length !== metadata.controls.length || !state.controls.every(Number.isFinite) ||
                    !Array.isArray(state.log) || state.log.length > 250 ||
                    !state.log.every(entry => typeof entry === "string"))
                    throw new Error("invalid_saved_journal");
                let readings = null, readingsError = null;
                try {
                    readings = this.generatorSnapshotReadings(saved.title);
                } catch (error) {
                    readingsError = String(error.message || error);
                    console.error("LoVis saved journal live readings unavailable", error);
                }
                let fuelReadings = null, fuelReadingsError = null;
                try {
                    fuelReadings = this.fuelJournalReadings(saved.title);
                } catch (error) {
                    fuelReadingsError = String(error.message || error);
                    console.error("LoVis saved journal fuel readings unavailable", error);
                }
                if (SimVar.GetSimVarValue("TITLE", "string") !== saved.title)
                    throw new Error("aircraft_changed_during_journal_review");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_review_cancelled");
                this.generatorSnapshot = JSON.stringify({
                    warning: "READ ONLY; NON-ATOMIC; SAVED RECORD VERIFIED AT READ TIME, NOT AGAINST ACTIVE OWNER; NO RECOVERY EXECUTED",
                    snapshotCompletedUtc: new Date().toISOString(), title: saved.title, action: "review_saved",
                    savedCheckpoint: { revision: saved.savedRevision, checksum: saved.savedChecksum, state },
                    ownerStateFields: metadata.fields, ownerControlFields: metadata.controls,
                    savedTestMarkers: state.log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:")),
                    savedFuelMarkers: state.log.filter(entry => entry.startsWith("LOVIS_FUEL_RESTORE:")),
                    savedTestBaselines: generatorTestBaselines(state.log),
                    readings, readingsError, fuelReadings, fuelReadingsError
                }, null, 2);
                snapshot.textContent = this.generatorSnapshot;
                copy.disabled = false;
                const unavailable = [readingsError, fuelReadingsError].filter(Boolean);
                status.textContent = unavailable.length ?
                    "SAVED RECORD REVIEW ONLY; LIVE READINGS UNAVAILABLE: " + unavailable.join("; ") + ". NO RECOVERY EXECUTED." :
                    "SAVED RECORD REVIEW ONLY; OWNER MAY BE STOPPED. NO RECOVERY EXECUTED.";
            } catch (error) {
                console.error("LoVis saved journal review failed", error);
                status.textContent = "SAVED RECORD UNAVAILABLE; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                buttons.forEach(button => { button.disabled = false; });
                this.generatorPreparationPending = false;
            }
        }

        async captureGeneratorSnapshot(generator) {
            if (this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            const root = this.rootRef.getOrDefault();
            const buttons = [root.querySelector("#btn-prepare-generator1"), root.querySelector("#btn-prepare-generator2"),
                root.querySelector("#btn-review-generator-markers"), root.querySelector("#btn-review-stopped-journal")];
            const status = root.querySelector("#generator-preparation-status");
            const snapshot = root.querySelector("#generator-preparation-snapshot");
            const copy = root.querySelector("#btn-copy-generator-snapshot");
            this.generatorSnapshot = null;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            snapshot.textContent = "";
            copy.disabled = true;
            buttons.forEach(button => { button.disabled = true; });
            status.textContent = generator === null ?
                "REVIEWING TEST MARKERS; NO RECOVERY WILL BE EXECUTED." :
                "PREPARING READ-ONLY SNAPSHOT; NO FAULT WILL BE INJECTED.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const identity = await this.logClient.inspectDriver();
                if (identity.variant !== "classic") throw new Error("generator_snapshot_classic_only");
                let request = null;
                if (generator !== null) {
                    request = await this.logClient.prepareGeneratorTest(generator, identity);
                    if (request.title !== identity.title || request.incarnation !== identity.incarnation ||
                        request.generator !== generator || request.action !== "apply" || request.confirm !== false ||
                        typeof request.testId !== "string" || !/^[a-f0-9]{32}$/.test(request.testId) ||
                        /^0{32}$/.test(request.testId)) throw new Error("generator_preparation_mismatch");
                }
                const record = await this.logClient.read();
                const checkpoint = await this.logClient.readCheckpoint(identity);
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const validState = state => state && Array.isArray(state.log) && Array.isArray(state.values) &&
                    Array.isArray(state.controls) && state.values.length === metadata.fields.length &&
                    state.controls.length === metadata.controls.length &&
                    state.log.every(entry => typeof entry === "string") &&
                    state.values.every(Number.isFinite) && state.controls.every(Number.isFinite);
                if (record.status !== "log_read" || record.title !== identity.title || record.epoch !== identity.epoch ||
                    !metadata || !Array.isArray(metadata.fields) || !Array.isArray(metadata.controls) ||
                    !validState(record.state) || !validState(checkpoint.state) ||
                    !Number.isSafeInteger(record.sequence)) throw new Error("generator_snapshot_owner_unavailable");
                const readings = this.generatorSnapshotReadings(identity.title);
                const current = await this.logClient.inspectDriver();
                if (current.title !== identity.title || current.variant !== identity.variant ||
                    current.incarnation !== identity.incarnation || current.epoch !== identity.epoch ||
                    SimVar.GetSimVarValue("TITLE", "string") !== identity.title)
                    throw new Error("generator_snapshot_identity_changed");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_preparation_cancelled");
                const testMarkers = state => state.log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:"));
                this.generatorSnapshot = JSON.stringify({
                    warning: "READ ONLY; NON-ATOMIC; SAVED CHECKPOINT VERIFIED ONLY AT READ TIME; NOT AUTHORIZATION TO EXECUTE",
                    snapshotCompletedUtc: new Date().toISOString(),
                    title: identity.title, variant: identity.variant, owner: identity.incarnation, epoch: identity.epoch,
                    generator: request ? request.generator : null, testId: request ? request.testId : null,
                    action: request ? request.action : "review", confirm: false,
                    ownerSequence: record.sequence, ownerStateFields: metadata.fields,
                    ownerControlFields: metadata.controls, ownerWorkingState: record.state,
                    workingTestMarkers: testMarkers(record.state), savedTestMarkers: testMarkers(checkpoint.state),
                    savedTestBaselines: generatorTestBaselines(checkpoint.state.log),
                    savedCheckpoint: { revision: checkpoint.savedRevision, checksum: checkpoint.savedChecksum,
                        ownerSequenceAtRead: checkpoint.sequence, state: checkpoint.state }, readings
                }, null, 2);
                snapshot.textContent = this.generatorSnapshot;
                copy.disabled = false;
                if (request) this.generatorPrepared = { identity, request, copied: false, armed: false };
                status.textContent = request ?
                    "GENERATOR " + request.generator + " | " + request.title +
                    " | OWNER " + request.incarnation + " | TEST ID " + request.testId +
                    ". NOT EXECUTED. SNAPSHOT IS NOT A COMPLETE RECOVERY JOURNAL." :
                    "SAVED AND WORKING TEST MARKERS CAPTURED SEPARATELY. REVIEW ONLY; NO RECOVERY EXECUTED. " +
                    "SNAPSHOT IS NOT A COMPLETE RECOVERY JOURNAL.";
            } catch (error) {
                console.error("LoVis generator preparation failed", error);
                status.textContent = "PREPARATION UNKNOWN OR REFUSED; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                buttons.forEach(button => { button.disabled = false; });
                this.generatorPreparationPending = false;
            }
        }

        clearGeneratorPreparation() {
            this.generatorPrepared = null;
            this.generatorPreparationVersion = (this.generatorPreparationVersion || 0) + 1;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelector("#btn-arm-generator-test").disabled = true;
            root.querySelector("#btn-confirm-generator-test").disabled = true;
        }

        cancelGeneratorPreparation() {
            if (this.generatorPreparationPending) return;
            this.clearGeneratorPreparation();
            this.rootRef.getOrDefault().querySelector("#generator-preparation-status").textContent =
                "LOCAL PREPARATION CANCELLED; NO REQUEST SENT.";
        }

        async prepareGeneratorRecovery() {
            if (this.generatorPreparationPending) return;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#generator-preparation-status");
            this.clearGeneratorPreparation();
            let previousReview;
            try {
                previousReview = JSON.parse(this.generatorSnapshot);
                if (!previousReview || previousReview.action !== "review" ||
                    !Array.isArray(previousReview.savedTestMarkers) || !Array.isArray(previousReview.workingTestMarkers))
                    throw new Error("review_saved_test_markers_first");
            } catch (error) {
                status.textContent = "RECOVERY PREPARATION REFUSED. review_saved_test_markers_first";
                return;
            }
            await this.captureGeneratorSnapshot(null);
            if (!this.generatorSnapshot) return;
            this.generatorPreparationPending = true;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            try {
                const review = JSON.parse(this.generatorSnapshot);
                if (review.action !== "review" || !Array.isArray(review.savedTestMarkers) ||
                    !Array.isArray(review.workingTestMarkers) || !review.savedCheckpoint)
                    throw new Error("review_saved_test_markers_first");
                if (review.title !== previousReview.title || review.owner !== previousReview.owner ||
                    review.epoch !== previousReview.epoch ||
                    JSON.stringify(review.savedTestMarkers) !== JSON.stringify(previousReview.savedTestMarkers) ||
                    JSON.stringify(review.workingTestMarkers) !== JSON.stringify(previousReview.workingTestMarkers))
                    throw new Error("generator_recovery_provenance_changed");
                const active = review.savedTestMarkers.filter(entry => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(entry));
                const match = active.length === 1 && /^LOVIS_GENERATOR_TEST:([a-f0-9]{32}):(1|2):ACTIVE$/.exec(active[0]);
                const workingActive = review.workingTestMarkers.filter(entry => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(entry));
                if (!match || workingActive.length !== 1 || workingActive[0] !== active[0])
                    throw new Error("unique_matching_active_test_required");
                const identity = await this.logClient.inspectDriver();
                if (identity.title !== review.title || identity.incarnation !== review.owner ||
                    identity.epoch !== review.epoch || identity.variant !== "classic")
                    throw new Error("generator_recovery_identity_changed");
                const checkpoint = await this.logClient.readCheckpoint(identity);
                if (checkpoint.savedRevision !== review.savedCheckpoint.revision ||
                    checkpoint.savedChecksum !== review.savedCheckpoint.checksum)
                    throw new Error("generator_recovery_checkpoint_changed");
                const request = await this.logClient.prepareGeneratorTest(Number(match[2]), identity, match[1]);
                if (request.title !== identity.title || request.incarnation !== identity.incarnation ||
                    request.generator !== Number(match[2]) || request.testId !== match[1] ||
                    request.action !== "recover" || request.confirm !== false)
                    throw new Error("generator_recovery_preparation_mismatch");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_recovery_preparation_cancelled");
                review.recoveryRequest = request;
                this.generatorSnapshot = JSON.stringify(review, null, 2);
                root.querySelector("#generator-preparation-snapshot").textContent = this.generatorSnapshot;
                root.querySelector("#btn-copy-generator-snapshot").disabled = false;
                this.generatorPrepared = { identity, request, copied: false, armed: false };
                status.textContent = "RECOVERY PREPARED FOR GEN " + request.generator +
                    ". COPY THE SNAPSHOT BEFORE ARMING; NO RECOVERY EXECUTED.";
            } catch (error) {
                console.error("LoVis generator recovery preparation failed", error);
                status.textContent = "RECOVERY PREPARATION REFUSED. " + String(error.message || error);
            } finally {
                this.generatorPreparationPending = false;
            }
        }

        armGeneratorExecution() {
            const root = this.rootRef.getOrDefault(), prepared = this.generatorPrepared;
            if (!prepared || !prepared.copied || this.generatorPreparationPending) return;
            prepared.armed = true;
            root.querySelector("#btn-arm-generator-test").disabled = true;
            root.querySelector("#btn-confirm-generator-test").disabled = false;
            root.querySelector("#generator-preparation-status").textContent =
                "ARMED " + prepared.request.action.toUpperCase() + " FOR GEN " + prepared.request.generator +
                ". CONFIRM ONLY WITH SEPARATE APPROVAL; DO NOT PAUSE.";
        }

        async executePreparedGeneratorTest() {
            const root = this.rootRef.getOrDefault(), prepared = this.generatorPrepared;
            if (!prepared || !prepared.copied || !prepared.armed || this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            this.clearGeneratorPreparation();
            const status = root.querySelector("#generator-preparation-status");
            status.textContent = "REQUEST SENT ONCE; WAIT FOR RECEIPT. DO NOT RETRY.";
            try {
                const request = Object.assign({}, prepared.request, { confirm: true });
                const result = await this.logClient.executeGeneratorTest(request, prepared.identity);
                status.textContent = "OWNER ACKNOWLEDGED " + result.toUpperCase() +
                    ". VERIFY SWITCH, LINE CONNECTION, BUS AND SAVED MARKERS; THIS IS NOT A PHYSICAL PASS.";
            } catch (error) {
                console.error("LoVis generator test outcome unknown or refused", error);
                status.textContent = "OUTCOME UNKNOWN OR REFUSED; DO NOT RETRY. REVIEW SAVED RECORD AND LIVE STATE. " +
                    String(error.message || error);
            } finally {
                this.generatorPreparationPending = false;
            }
        }

        generatorSnapshotReadings(title) {
            const definitions = [
                ["SIM ON GROUND", "bool"], ["BRAKE PARKING INDICATOR", "bool"],
                ["MOTION SIMULATION", "bool"], ["ELECTRICAL MASTER BATTERY:Main_Battery", "bool"],
                ["ELECTRICAL MASTER BATTERY:Battery_Cart", "bool"], ["EXTERNAL POWER ON:External_Power", "bool"],
                ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts"], ["L:Lovis_Battery_Charge_Pct", "number"],
                ["ELECTRICAL BATTERY LOAD:Main_Battery", "amperes"],
                ["L:Lovis_Persistence_Ready", "number"]
            ];
            for (const i of [1, 2]) {
                const generator = i === 1 ? "LH_Alternator" : "RH_Alternator";
                const line = i === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line";
                definitions.push(
                    ["GENERAL ENG RPM:" + i, "rpm"], ["GENERAL ENG COMBUSTION:" + i, "bool"],
                    ["ENG FAILED:" + i, "bool"], ["L:Lovis_Fail_Eng" + i, "bool"],
                    ["L:Lovis_Fire_Eng" + i, "bool"], ["GENERAL ENG MASTER ALTERNATOR:" + i, "bool"],
                    ["L:DUCKWORKS_SWITCH_DC_GEN" + i + "_Position", "number"],
                    ["ELECTRICAL GENERATOR SWITCH:" + generator, "bool"],
                    ["ELECTRICAL GENERATOR ACTIVE:" + generator, "bool"],
                    ["ELECTRICAL GENERATOR VOLTAGE:" + generator, "volts"],
                    ["ELECTRICAL GENERATOR AMPS:" + generator, "amperes"],
                    ["L:Lovis_Gen" + i + "_Online", "bool"],
                    ["LINE CONNECTION ON:" + line, "bool"],
                    ["L:Lovis_Fail_Gen" + i, "bool"], ["L:Lovis_Fail_Gen" + i + "_Applied", "bool"],
                    ["L:Lovis_Fail_GenReg" + i, "bool"],
                    ["L:Lovis_Gen" + i + "_Relay_Tripped", "bool"],
                    ["L:1:Lovis_Gen" + i + "_CutIn_Latched", "bool"],
                    ["L:1:Lovis_Gen" + i + "_Isolation_Enabled", "number"],
                    ["L:1:Lovis_Gen" + i + "_Isolation_State", "number"]
                );
            }
            return this.readSnapshotValues(title, definitions, "generator_snapshot");
        }

        fuelJournalReadings(title) {
            const definitions = [
                ["MOTION SIMULATION", "bool"], ["SIM ON GROUND", "bool"],
                ["BRAKE PARKING INDICATOR", "bool"], ["GROUND VELOCITY", "mph"],
                ["L:LeftFuelSelector", "number"], ["L:RightFuelSelector", "number"],
                ["FUEL TANK LEFT MAIN QUANTITY", "gallons"], ["FUEL TANK RIGHT MAIN QUANTITY", "gallons"]
            ];
            for (const i of [1, 2]) {
                definitions.push(
                    ["GENERAL ENG RPM:" + i, "rpm"], ["GENERAL ENG COMBUSTION:" + i, "bool"],
                    ["GENERAL ENG STARTER:" + i, "bool"], ["GENERAL ENG STARTER ACTIVE:" + i, "bool"],
                    ["FUEL TANK SELECTOR:" + i, "number"], ["GENERAL ENG FUEL VALVE:" + i, "bool"],
                    ["RECIP ENG FUEL AVAILABLE:" + i, "bool"]
                );
            }
            return this.readSnapshotValues(title, definitions, "fuel_journal");
        }

        readSnapshotValues(title, definitions, prefix) {
            if (SimVar.GetSimVarValue("TITLE", "string") !== title) throw new Error(prefix + "_aircraft_changed");
            return definitions.map(([name, unit]) => {
                let value = readNativeSimVar(name, unit);
                if (unit === "bool" && typeof value === "boolean") value = value ? 1 : 0;
                if (!Number.isFinite(value) || (unit === "bool" && value !== 0 && value !== 1))
                    throw new Error(prefix + "_invalid_read:" + name);
                return { name, unit, value };
            });
        }

        async copyGeneratorSnapshot() {
            const status = this.rootRef.getOrDefault().querySelector("#generator-preparation-status");
            try {
                if (!this.generatorSnapshot) throw new Error("generator_snapshot_unavailable");
                const copiedSnapshot = this.generatorSnapshot, prepared = this.generatorPrepared;
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    await navigator.clipboard.writeText(copiedSnapshot);
                } else {
                    if (typeof document.execCommand !== "function") throw new Error("clipboard_unavailable");
                    const input = document.createElement("textarea");
                    input.value = copiedSnapshot;
                    input.setAttribute("readonly", "");
                    input.style.position = "fixed";
                    input.style.left = "-10000px";
                    document.body.appendChild(input);
                    try {
                        input.focus();
                        input.select();
                        if (!document.execCommand("copy")) throw new Error("clipboard_copy_refused");
                    } finally {
                        document.body.removeChild(input);
                    }
                }
                if (this.generatorSnapshot !== copiedSnapshot) throw new Error("generator_snapshot_changed_during_copy");
                if (prepared && this.generatorPrepared === prepared) {
                    prepared.copied = true;
                    this.rootRef.getOrDefault().querySelector("#btn-arm-generator-test").disabled = false;
                }
                status.textContent = "READ-ONLY SNAPSHOT COPIED. NOT A RECOVERY JOURNAL OR AUTHORIZATION.";
            } catch (error) {
                console.error("LoVis generator snapshot copy failed", error);
                status.textContent = "SNAPSHOT COPY FAILED. " + String(error.message || error);
            }
        }

        cls(val, warn, crit) {
            return val <= crit ? "ink-red" : (val <= warn ? "ink-warn" : "ink-ok");
        }
        readServiceNumber(name, unit = "number") {
            if (typeof SimVar === "undefined" || typeof SimVar.GetSimVarValue !== "function") return null;
            try {
                const value = SimVar.GetSimVarValue(name, unit);
                if (!Number.isFinite(value)) return null;
                this.serviceReadErrors.delete(name);
                return value;
            } catch (error) {
                if (!this.serviceReadErrors.has(name)) {
                    console.error("LoVis service page could not read " + name, error);
                    this.serviceReadErrors.add(name);
                }
                return null;
            }
        }
        maintenanceStatus() {
            const persistence = this.readServiceNumber("L:Lovis_Persistence_Ready");
            if (persistence !== 1 && persistence !== 2) return "gauge";
            const ground = this.readServiceNumber("SIM ON GROUND");
            const rpm1 = this.readServiceNumber("GENERAL ENG RPM:1");
            const rpm2 = this.readServiceNumber("GENERAL ENG RPM:2");
            const brake = this.readServiceNumber("BRAKE PARKING INDICATOR");
            if ((ground !== 0 && ground !== 1) || (brake !== 0 && brake !== 1) ||
                rpm1 === null || rpm1 < 0 || rpm2 === null || rpm2 < 0) return "unavailable";
            return ground > 0 && rpm1 < 50 && rpm2 < 50 && brake > 0 ? "ready" : "ramp";
        }
        requestMaintenance(command) {
            if (this.maintenanceStatus() !== "ready") {
                this.refresh();
                return;
            }
            SimVar.SetSimVarValue(command, "bool", 1);
        }
        parkingReady() {
            return this.inspectionReady() && this.readServiceNumber("IS SLEW ACTIVE", "bool") === 0 &&
                [ "LEFT", "RIGHT" ].every(side =>
                    this.readServiceNumber("GEAR " + side + " POSITION", "percent") === 100);
        }
        parkingSnapshot() {
            const title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
            const snapshot = { title };
            for (const field of ["HasSaved", "StampHi", "StampLo", "Latitude", "Longitude", "Heading", "Receipt", "Status"])
                snapshot[field] = this.readServiceNumber("L:Lovis_Parking_" + field);
            if (typeof title !== "string" || !title || snapshot.HasSaved !== 1 ||
                !Number.isSafeInteger(snapshot.StampHi) || snapshot.StampHi <= 0 || snapshot.StampHi > 16777216 ||
                !Number.isSafeInteger(snapshot.StampLo) || snapshot.StampLo < 0 || snapshot.StampLo >= 1000000)
                return null;
            snapshot.Stamp = snapshot.StampHi * 1000000 + snapshot.StampLo;
            if (!Number.isSafeInteger(snapshot.Stamp) || snapshot.Stamp <= 0 || snapshot.Stamp > Date.now() + 60000 ||
                snapshot.Latitude === null || Math.abs(snapshot.Latitude) > 90 ||
                snapshot.Longitude === null || Math.abs(snapshot.Longitude) > 180 ||
                snapshot.Heading === null || snapshot.Heading < 0 || snapshot.Heading > 360 ||
                !Number.isSafeInteger(snapshot.Receipt) || snapshot.Receipt < 0 ||
                ![1, 2, 3, -1].includes(snapshot.Status)) return null;
            return snapshot;
        }
        refreshParkingAirport(snapshot) {
            const key = snapshot ?
                [snapshot.title, snapshot.Latitude.toFixed(5), snapshot.Longitude.toFixed(5)].join("|") : "";
            if (key !== this.parkingAirportKey) {
                this.parkingAirportKey = key;
                this.parkingAirportState = "idle";
                this.parkingAirportName = null;
                this.parkingAirportPromise = null;
            }
            if (!snapshot || this.parkingAirportState !== "idle") return;
            if (typeof window.RegisterViewListener !== "function" ||
                !window.Coherent || typeof window.Coherent.call !== "function") {
                this.parkingAirportState = "unavailable";
                return;
            }
            this.parkingAirportState = "loading";
            const lookupKey = key;
            this.parkingAirportPromise = parkingAirportLookup.nearestAirport(snapshot.Latitude, snapshot.Longitude).then(
                result => {
                    if (this.parkingAirportKey === lookupKey) {
                        this.parkingAirportName = result;
                        this.parkingAirportState = result ? "found" : "not_found";
                    }
                    this.parkingAirportPromise = null;
                    this.refreshParking();
                },
                error => {
                    console.error("LoVis nearest airport name lookup failed", error);
                    if (this.parkingAirportKey === lookupKey) this.parkingAirportState = "failed";
                    this.parkingAirportPromise = null;
                    this.refreshParking();
                }
            );
        }
        async requestParkingReturn() {
            if (this.parkingSending || this.parkingAwaiting) return;
            try {
                const snapshot = this.parkingSnapshot();
                if (!snapshot || snapshot.Status === 2 || !this.parkingReady() ||
                    this.readServiceNumber("L:Lovis_Parking_Request") !== 0)
                    throw new Error("parking_unavailable_or_unsafe");
                const key = JSON.stringify(snapshot);
                if (!this.parkingConfirmation || this.parkingConfirmation.key !== key ||
                    Date.now() >= this.parkingConfirmation.expires) {
                    this.parkingConfirmation = { key, expires: Date.now() + 15000 };
                    this.parkingError = "";
                    this.refreshParking();
                    return;
                }
                this.parkingConfirmation = null;
                this.parkingSending = true;
                this.refreshParking();
                for (const [name, value] of [["RequestedStampHi", snapshot.StampHi],
                    ["RequestedStampLo", snapshot.StampLo], ["Request", 1]]) {
                    if (!this.parkingReady() || JSON.stringify(this.parkingSnapshot()) !== key ||
                        this.readServiceNumber("L:Lovis_Parking_Request") !== 0)
                        throw new Error("parking_confirmation_changed");
                    await SimVar.SetSimVarValue("L:Lovis_Parking_" + name, "number", value);
                }
                this.parkingAwaiting = { title: snapshot.title, receipt: snapshot.Receipt, expires: Date.now() + 130000 };
            } catch (error) {
                console.error("LoVis parking return request failed", error);
                this.parkingConfirmation = null;
                this.parkingError = "RETURN NOT CONFIRMED; CHECK AIRCRAFT. NO AUTOMATIC RETRY. " +
                    String(error.message || error);
            } finally {
                this.parkingSending = false;
                this.refreshParking();
            }
        }
        refreshParking() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const snapshot = this.parkingSnapshot(), ready = this.parkingReady();
            this.refreshParkingAirport(snapshot);
            const status = this.readServiceNumber("L:Lovis_Parking_Status");
            if (this.parkingConfirmation && (!snapshot || !ready ||
                JSON.stringify(snapshot) !== this.parkingConfirmation.key ||
                Date.now() >= this.parkingConfirmation.expires))
                this.parkingConfirmation = null;
            if (this.parkingAwaiting) {
                const awaiting = this.parkingAwaiting;
                const title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
                if (title !== awaiting.title || status === 5 || status === -1 ||
                    snapshot && snapshot.Receipt > awaiting.receipt) this.parkingAwaiting = null;
                else if (Date.now() >= awaiting.expires) {
                    this.parkingAwaiting = null;
                    this.parkingError = "PLACEMENT NOT CONFIRMED; CHECK AIRCRAFT. NO AUTOMATIC RETRY.";
                }
            }
            const airportLabel = this.parkingAirportState === "found" ?
                this.parkingAirportName.ident + (this.parkingAirportName.name ? " - " + this.parkingAirportName.name : "") :
                this.parkingAirportState === "loading" ? "NEAREST AIRPORT LOOKUP IN PROGRESS" :
                this.parkingAirportState === "not_found" ? "NEAREST AIRPORT NOT FOUND" :
                this.parkingAirportState === "failed" ? "AIRPORT NAME LOOKUP FAILED" :
                this.parkingAirportState === "unavailable" ? "AIRPORT NAME LOOKUP UNAVAILABLE" :
                "NEAREST AIRPORT NOT RESOLVED";
            root.querySelector("#parking-destination").textContent = snapshot ?
                airportLabel + (this.parkingAirportState === "found" ? "" :
                    " | " + snapshot.Latitude.toFixed(5) + ", " + snapshot.Longitude.toFixed(5)) :
                "NO CONFIRMED SAVED PARKING LOCATION.";
            root.querySelector("#btn-parking-return").disabled = !snapshot || !ready ||
                this.parkingSending || !!this.parkingAwaiting || status === 2 ||
                this.readServiceNumber("L:Lovis_Parking_Request") !== 0;
            root.querySelector("#btn-parking-return").textContent = this.parkingConfirmation ?
                "CONFIRM RETURN TO SAVED PARKING" : "RETURN TO SAVED PARKING";
            root.querySelector("#btn-parking-cancel").hidden = !this.parkingConfirmation;
            root.querySelector("#parking-status").textContent = this.parkingError ||
                (this.parkingConfirmation ? "THIS WILL MOVE THE AIRCRAFT TO THE LOCATION ABOVE, INCLUDING FROM ANOTHER AIRPORT. CONFIRM WITHIN 15 SECONDS; DO NOT USE FOR THE OVERNIGHT CHECK BEFORE RECORDING FLUIDS." :
                status === 2 || this.parkingAwaiting || this.parkingSending ?
                    "RETURN REQUESTED; WAITING FOR GROUND PLACEMENT. DO NOT REPEAT OR PERFORM OTHER WORK." :
                status === 3 ? "POSITION AND HEADING VERIFIED ON GROUND. CHECK SCENERY, CLEARANCE AND AIRCRAFT BEFORE USE." :
                status === 5 ? "PARKING FAILED; CHECK AIRCRAFT. NO AUTOMATIC RETRY; RELOAD BEFORE ANOTHER REQUEST." :
                status === -1 ? "RETURN REFUSED; CHECK PARKED CONDITIONS AND SAVED DESTINATION." :
                !ready ? "PARK, SET BRAKE, STOP BOTH ENGINES/STARTERS, GEAR DOWN AND UNPAUSE; NO SLEW." :
                "AUTO-SAVES AFTER STABLE PARKED SHUTDOWN. A FRESH SPAWN DOES NOT REPLACE AN EXISTING LOCATION.");
        }
        async washAircraft() {
            if (this.washRequest) return;
            const request = {};
            this.washRequest = request;
            this.washStatus = "WASH REQUEST IN PROGRESS; VERIFYING NATIVE GRIME LEVELS.";
            this.refresh();
            try {
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (typeof title !== "string" || !title.trim() || !airframeName(title))
                    throw new Error("supported_aircraft_required");
                const check = () => {
                    if (this.washRequest !== request) throw new Error("wash_cancelled");
                    if (SimVar.GetSimVarValue("TITLE", "string") !== title)
                        throw new Error("aircraft_changed");
                    if (!this.inspectionReady()) throw new Error("park_brake_set_engines_stopped_unpaused_required");
                };
                const readGrime = () => washableGrime.map(name => {
                    const value = this.readServiceNumber(name, "Percent over 100");
                    if (value === null || value < 0 || value > 1)
                        throw new Error("native_grime_unavailable: " + name);
                    return value;
                });
                check();
                const before = readGrime();
                for (let index = 0; index < washableGrime.length; index++) {
                    if (before[index] === 0) continue;
                    check();
                    await SimVar.SetSimVarValue(washableGrime[index], "Percent over 100", 0);
                }
                for (let attempt = 0; attempt < 10; attempt++) {
                    check();
                    if (readGrime().every((value, index) => washableGrime[index] === "REGULAR DIRT PCT"
                        ? value <= regularGrimeCleanThreshold : value === 0)) {
                        this.washStatus = "NATIVE GRIME LEVELS VERIFIED CLEAN. NO FLUID SERVICING OR REPAIRS PERFORMED.";
                        return;
                    }
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
                throw new Error("native_wash_not_confirmed");
            } catch (error) {
                console.error("LoVis aircraft wash not verified", error);
                if (this.washRequest === request)
                    this.washStatus = "WASH NOT VERIFIED; CHECK AIRCRAFT. SOME LAYERS MAY HAVE BEEN CLEANED. NO AUTOMATIC RETRY. " +
                        String(error.message || error);
            } finally {
                if (this.washRequest === request) {
                    this.washRequest = null;
                    this.refresh();
                }
            }
        }
        preheatReady() {
            if (this.maintenanceStatus() !== "ready") return false;
            const speed = this.readServiceNumber("GROUND VELOCITY", "knots");
            if (speed === null || speed < 0 || speed >= 0.5) return false;
            for (const engine of [1, 2]) {
                const rpm = this.readServiceNumber("GENERAL ENG RPM:" + engine);
                if (rpm === null || rpm < 0 || rpm >= 1) return false;
                for (const name of ["GENERAL ENG COMBUSTION:", "GENERAL ENG STARTER:", "GENERAL ENG STARTER ACTIVE:"]) {
                    if (this.readServiceNumber(name + engine) !== 0) return false;
                }
            }
            return true;
        }
        oxygenRefillReady() {
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const identity = window.LovisAircraftIdentity20261204;
            const title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
            const mapping = metadata && identity && identity.resolve(metadata, title);
            if (!this.preheatReady() || this.readServiceNumber("MOTION SIMULATION", "bool") !== 1 ||
                !mapping || mapping.airframe !== "C-47") return false;
            for (const id of [1, 2]) {
                if (this.readServiceNumber("GENERAL ENG RPM:" + id, "rpm") !== 0 ||
                    this.readServiceNumber("L:Lovis_Oxy" + id + "_Valve", "bool") !== 0 ||
                    this.readServiceNumber("L:Lovis_Oxy" + id + "_Emergency", "bool") !== 0) return false;
            }
            return true;
        }
        inspectionReady() {
            return this.preheatReady() && this.readServiceNumber("MOTION SIMULATION", "bool") === 1 &&
                [1, 2].every(id => this.readServiceNumber("GENERAL ENG RPM:" + id, "rpm") === 0);
        }
        supplyServiceReady(item) {
            if (!item || !this.inspectionReady()) return false;
            if ("Prop_Alcohol_Pct" in item.values &&
                [1, 2].some(id => this.readServiceNumber("PROP DEICE SWITCH:" + id) !== 0)) return false;
            if ("Windshield_Alcohol_Pct" in item.values && this.readServiceNumber("WINDSHIELD DEICE SWITCH") !== 0) return false;
            if ("Battery_Electrolyte_Pct" in item.values) {
                const volts = this.readServiceNumber("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS");
                if (this.readServiceNumber("ELECTRICAL MASTER BATTERY:Main_Battery") !== 0 ||
                    volts === null || volts < 0 || volts >= 1) return false;
            }
            return true;
        }
        async requestFailureEffects() {
            if (this.failureEffectsRequestPending || this.failureEffectsAwaiting) return;
            const draft = this.failureEffectsDraft;
            this.failureEffectsRequestError = "";
            const receipt = this.readServiceNumber("L:Lovis_FaultEffects_Receipt");
            const active = this.readServiceNumber("L:Lovis_FaultEffects_EnabledMask");
            if (!draft || ![0, 1].includes(draft.disabled) || !Number.isInteger(draft.mask) || draft.mask < 0 ||
                draft.mask > 31 || !this.inspectionReady() || !Number.isInteger(active) || active < 0 || active > 31 ||
                !Number.isSafeInteger(receipt) || receipt < 0 || SimVar.GetSimVarValue("TITLE", "string") !== draft.title) {
                this.failureEffectsRequestError = "SETTING LOCKED: PARK, STOP BOTH ENGINES FULLY AND SET BRAKE.";
                this.refresh();
                return;
            }
            const key = JSON.stringify(draft);
            const activating = !draft.disabled && (draft.mask & ~active) !== 0;
            if (activating && (!this.failureEffectsConfirmation || this.failureEffectsConfirmation.key !== key ||
                Date.now() >= this.failureEffectsConfirmation.expires)) {
                this.failureEffectsConfirmation = { key, expires: Date.now() + 15000 };
                this.refresh();
                return;
            }
            this.failureEffectsConfirmation = null;
            this.failureEffectsRequestPending = true;
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_FailureEffects_Request", "number",
                    100 + draft.mask + (draft.disabled ? 0 : 32) + (activating ? 64 : 0));
                this.failureEffectsAwaiting = { receipt, title: draft.title, expires: Date.now() + 15000 };
            } catch (error) {
                console.error("LoVis failure-effects request could not be sent", error);
                this.failureEffectsRequestError = "REQUEST FAILED: " + String(error.message || error);
            } finally {
                this.failureEffectsRequestPending = false;
                this.refresh();
            }
        }
        changeWorkItem(kind, direction) {
            if (!["Item_Work", "Supply_Work"].includes(kind) || ![-1, 1].includes(direction))
                throw new Error("invalid_work_item_navigation");
            const action = this.shopRequests && this.shopRequests[kind];
            if (action && (action.pending || action.awaiting)) return;
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const supply = kind === "Supply_Work";
            const choices = supply ? this.listedServiceItems() : metadata.maintenanceItems.map((_, index) => index + 1);
            const field = supply ? "serviceItem" : "maintenanceItem";
            const position = Math.max(0, choices.indexOf(this[field]));
            this[field] = choices[(position + direction + choices.length) % choices.length];
            if (supply) this.supplyConfirmation = null;
            else this.itemRepairConfirmation = null;
            this.refresh();
        }
        // Items with a "transient" action (airframe frost) have their own Cold Weather Ops button.
        listedServiceItems() {
            return window.LovisAutomaticOwnerMetadata20261122.serviceItems
                .map((item, index) => item.transient ? 0 : index + 1).filter(Boolean);
        }
        frostServiceItem() {
            return window.LovisAutomaticOwnerMetadata20261122.serviceItems.findIndex(item => item.transient === "frost") + 1;
        }
        async requestShopAction(kind, request, origin) {
            const state = this.shopRequests || (this.shopRequests = {});
            const prior = state[kind];
            if (prior && (prior.pending || prior.awaiting)) return;
            const action = state[kind] = { error: "", origin: origin || "" };
            const items = kind === "Supply_Work" ? window.LovisAutomaticOwnerMetadata20261122.serviceItems :
                window.LovisAutomaticOwnerMetadata20261122.maintenanceItems;
            const valid = kind === "Inspection" ? [25, 50, 100].includes(request) :
                ["Item_Work", "Supply_Work"].includes(kind) && Number.isInteger(request) &&
                ((request >= 1 && request <= items.length) || (request > 100 && request <= 100 + items.length));
            const receipt = this.readServiceNumber("L:Lovis_" + kind + "_Receipt");
            if (!valid || !this.inspectionReady() || !Number.isSafeInteger(receipt) || receipt < 0 ||
                (kind === "Supply_Work" && request > 100 && !this.supplyServiceReady(items[request - 101]))) {
                action.error = "REQUEST LOCKED: PARK, STOP BOTH ENGINES FULLY AND SET BRAKE; OWNER MUST BE READY.";
                if (kind === "Supply_Work" && !origin) action.error += " ALCOHOL: DE-ICE OFF. ELECTROLYTE: SHIP/CART POWER OFF.";
                this.refresh();
                return;
            }
            action.pending = true;
            this.refresh();
            try {
                const title = SimVar.GetSimVarValue("TITLE", "string");
                await SimVar.SetSimVarValue("L:Lovis_Cmd_" + kind, "number", request);
                action.awaiting = { receipt, title, expires: Date.now() + 10000 };
            } catch (error) {
                console.error("LoVis shop request failed: " + kind, error);
                action.error = "REQUEST FAILED: " + String(error.message || error);
            } finally {
                action.pending = false;
                this.refresh();
            }
        }
        async requestSafetyDevice(device) {
            const action = this.safetyDevices[device];
            if (action.pending || action.awaiting) return;
            if (this.readServiceNumber("SIM ON GROUND") !== 1) {
                action.error = "SAFETY DEVICE ACTIONS LOCKED: AIRCRAFT MUST BE ON THE GROUND.";
                this.refresh();
                return;
            }
            const variable = field => "L:Lovis_" + device + "_" + field;
            const installed = this.readServiceNumber(device === "Chocks" ? "L:SWITCH_security" : variable("Installed"));
            const status = this.readServiceNumber(variable("Status"));
            const receipt = this.readServiceNumber(variable("Receipt"));
            if (![0, 1].includes(installed) || ![1, -1].includes(status) || !Number.isSafeInteger(receipt) || receipt < 0) {
                action.error = "SAFETY DEVICE STATUS UNAVAILABLE.";
                this.refresh();
                return;
            }
            action.pending = true;
            action.error = "";
            this.refresh();
            try {
                await SimVar.SetSimVarValue(variable("Request"), "number", installed ? 2 : 1);
                action.awaiting = { receipt, expires: Date.now() + 10000 };
            } catch (error) {
                console.error("LoVis safety device request failed: " + device, error);
                action.error = "SAFETY DEVICE REQUEST FAILED.";
            } finally {
                action.pending = false;
                this.refresh();
            }
        }
        async requestOxygenRefill() {
            if (this.oxygenRequestPending || this.oxygenAwaiting) return;
            const receipt = this.readServiceNumber("L:Lovis_Oxygen_Service_Receipt");
            if (!this.oxygenRefillReady()) {
                this.oxygenRequestError =
                    "REFILL LOCKED: PARK, STOP ENGINES, SET BRAKE AND CLOSE BOTH SUPPLY / EMERGENCY VALVES.";
                this.refresh();
                return;
            }
            if (!Number.isSafeInteger(receipt) || receipt < 0) {
                this.oxygenRequestError = "OXYGEN SERVICE STATUS UNAVAILABLE.";
                this.refresh();
                return;
            }
            this.oxygenRequestPending = true;
            this.oxygenRequestError = "";
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_Cmd_Refill_Oxygen", "bool", 1);
                this.oxygenAwaiting = { receipt, expires: Date.now() + 10000 };
            } catch (error) {
                console.error("LoVis oxygen refill request failed", error);
                this.oxygenRequestError = "OXYGEN REFILL REQUEST FAILED.";
            } finally {
                this.oxygenRequestPending = false;
                this.refresh();
            }
        }
        async toggleTroops() {
            const current = this.readServiceNumber("L:Lovis_Oxy_Troops");
            if (current === null) return;
            const next = current > 0 ? 0 : 28;
            this.troopRequestError = "";
            try {
                await SimVar.SetSimVarValue("L:Lovis_Oxy_Troops", "number", next);
            } catch (error) {
                console.error("LoVis troop oxygen selection failed", error);
                this.troopRequestError = "TROOP OXYGEN SELECTION FAILED.";
            } finally {
                this.refresh();
            }
        }
        async requestPreheat() {
            if (this.preheatRequestPending || this.preheatAwaiting) return;
            const root = this.rootRef.getOrDefault();
            const status = this.readServiceNumber("L:Lovis_Preheat_Status");
            const receipt = this.readServiceNumber("L:Lovis_Preheat_Receipt");
            const connected = this.readServiceNumber("L:Lovis_Preheat_Connected");
            const request = connected === 1 ? 4 : this.preheatMode;
            if ((connected !== 1 && (!this.preheatReady() || ![1, 2, 3].includes(request))) ||
                (connected !== 0 && connected !== 1) || !Number.isInteger(status) ||
                status < 0 || status > 5 || !Number.isInteger(receipt) || receipt < 0) {
                this.preheatRequestError = "PREHEAT REQUEST UNAVAILABLE; CHECK RAMP AND ENGINE STATUS.";
                this.refresh();
                return;
            }
            this.preheatRequestPending = true;
            this.preheatRequestError = "";
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_Preheat_Request", "number", request);
                this.preheatAwaiting = { previous: status, receipt, expires: Date.now() + 10000 };
            } catch (error) {
                console.error("LoVis preheat request failed", error);
                this.preheatRequestError = "PREHEAT REQUEST FAILED: " + String(error.message || error);
            } finally {
                this.preheatRequestPending = false;
                this.refresh();
            }
        }
        async requestCartMode(mode) {
            if (this.cartRequestPending || this.cartAwaiting) return;
            const status = this.readServiceNumber("L:Lovis_Cart_Status");
            const receipt = this.readServiceNumber("L:Lovis_Cart_Receipt");
            if (![0, 1, 2].includes(mode) || status !== 1 || !Number.isInteger(receipt) || receipt < 0) {
                this.cartRequestError = "CART SETTING UNAVAILABLE; CHECK AIRCRAFT STATUS.";
                this.refresh();
                return;
            }
            this.cartRequestPending = true;
            this.cartRequestError = "";
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_Cart_Request", "number", mode + 1);
                this.cartAwaiting = { receipt, expires: Date.now() + 10000 };
            } catch (error) {
                console.error("LoVis CART setting request failed", error);
                this.cartRequestError = "CART SETTING REQUEST FAILED: " + String(error.message || error);
            } finally {
                this.cartRequestPending = false;
                this.refresh();
            }
        }
        loadingReady() {
            const speed = this.readServiceNumber("GROUND VELOCITY", "knots");
            if (this.readServiceNumber("SIM ON GROUND", "bool") !== 1 ||
                this.readServiceNumber("BRAKE PARKING INDICATOR", "bool") !== 1 ||
                speed === null || speed < 0 || speed >= 0.5) return false;
            for (const engine of [1, 2]) {
                const rpm = this.readServiceNumber("GENERAL ENG RPM:" + engine, "rpm");
                if (rpm === null || rpm < 0 || rpm >= 1) return false;
                for (const name of ["GENERAL ENG COMBUSTION:", "GENERAL ENG STARTER:", "GENERAL ENG STARTER ACTIVE:"])
                    if (this.readServiceNumber(name + engine, "bool") !== 0) return false;
            }
            return true;
        }
        async applyLoadingPlan() {
            if (this.planApplyPending) return;
            const root = this.rootRef.getOrDefault();
            const status = root.querySelector("#plan-apply-status");
            const plan = this.refreshPlanning();
            let title;
            try {
                title = SimVar.GetSimVarValue("TITLE", "string");
                if (!airframeName(title)) throw new Error("aircraft identity unavailable");
                if (!plan || plan.gross > plan.maximum) throw new Error("invalid or over-maximum plan");
                if (plan.cabin !== 1 && plan.cabin !== 2) throw new Error("cabin model not confirmed");
                if (plan.overCompartments.length) throw new Error("over compartment limit: " + plan.overCompartments.join(", "));
                if (!plan.changes.length) throw new Error("no changed entries");
                if (!this.loadingReady()) throw new Error("park, set parking brake and stop both engines");
                if (plan.changes.some(change => change.unit === "gallons") &&
                    this.readServiceNumber("NEW FUEL SYSTEM", "bool") !== 0)
                    throw new Error("legacy fuel system not confirmed");
            } catch (error) {
                status.textContent = "NOT APPLIED: " + String(error.message || error).toUpperCase() + ".";
                return;
            }
            this.planApplyPending = true;
            status.textContent = "APPLYING LOAD; WAITING FOR SIMULATOR READBACK.";
            this.refreshPlanning();
            let attempted = 0;
            try {
                for (const change of plan.changes) {
                    if (SimVar.GetSimVarValue("TITLE", "string") !== title ||
                        this.readServiceNumber("L:Lovis_Cabin_Layout") !== plan.cabin || !this.loadingReady())
                        throw new Error("aircraft or ground conditions changed");
                    if (change.unit === "gallons" && this.readServiceNumber("NEW FUEL SYSTEM", "bool") !== 0)
                        throw new Error("legacy fuel system not confirmed");
                    const before = this.readServiceNumber(change.name, change.unit);
                    if (before === null || Math.abs(before - change.original) > (change.unit === "gallons" ? 0.1 : 0.5))
                        throw new Error(change.name + " changed since plan was checked");
                    attempted++;
                    await SimVar.SetSimVarValue(change.name, change.unit, change.value);
                    let confirmed = false;
                    for (let attempt = 0; attempt < 10; attempt++) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                        if (SimVar.GetSimVarValue("TITLE", "string") !== title ||
                            this.readServiceNumber("L:Lovis_Cabin_Layout") !== plan.cabin || !this.loadingReady())
                            throw new Error("aircraft or ground conditions changed");
                        const actual = this.readServiceNumber(change.name, change.unit);
                        if (actual !== null && Math.abs(actual - change.value) <= (change.unit === "gallons" ? 0.1 : 0.5)) {
                            confirmed = true;
                            break;
                        }
                    }
                    if (!confirmed) throw new Error(change.name + " readback not confirmed");
                }
                for (const change of plan.changes) {
                    const actual = this.readServiceNumber(change.name, change.unit);
                    if (actual === null || Math.abs(actual - change.value) > (change.unit === "gallons" ? 0.1 : 0.5))
                        throw new Error(change.name + " final readback not confirmed");
                }
                for (const change of plan.changes) root.querySelector(change.input).value = "";
                status.textContent = "LOAD APPLIED AND STATION/TANK READBACKS CONFIRMED. CHECK LIVE WEIGHT AND CG.";
            } catch (error) {
                console.error("LoVis loading plan could not be confirmed", error);
                status.textContent = "LOAD NOT FULLY CONFIRMED; " + attempted +
                    " WRITE(S) ATTEMPTED. CHECK LIVE LOADING BEFORE RETRYING. " + String(error.message || error).toUpperCase() + ".";
            } finally {
                this.planApplyPending = false;
                this.refreshPlanning();
            }
        }
        showSubPages() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            for (const [group, pages] of Object.entries(subPages)) {
                for (const page of pages) {
                    const id = subPageIds[group + "-" + page];
                    const selected = this[group + "Page"] === page;
                    root.querySelector("#" + id).classList[selected ? "add" : "remove"]("active");
                    root.querySelector("#" + id).setAttribute("aria-pressed", selected ? "true" : "false");
                    root.querySelector("#" + id + "-page").hidden = !selected;
                }
            }
            root.classList[this.diagnosticsOpen() ? "add" : "remove"]("lovis-diagnostics-open");
            root.classList[this.activeTab === "tab-flight" && this.flightPage === "checklist" ? "add" : "remove"]("lovis-checklist-open");
            this.refreshActivePage();
        }

        showChecklistGroup(group) {
            const root = this.rootRef.getOrDefault();
            if (!root || group < 0 || group >= Math.ceil(flightChecklist.length / 4)) return;
            this.checklistGroup = group;
            const first = group * 4, end = Math.min(first + 4, flightChecklist.length);
            flightChecklist.forEach((_section, index) => {
                root.querySelector("#checklist-section-" + index).hidden = index < first || index >= end;
            });
            root.querySelector("#checklist-range").textContent = (first + 1) + "-" + end + " / " + flightChecklist.length;
            root.querySelector("#checklist-previous").disabled = first === 0;
            root.querySelector("#checklist-next").disabled = end === flightChecklist.length;
        }

        showChecklistSection(index) {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            this.checklistSection = index;
            this.showChecklistGroup(Math.floor(index / 4));
            flightChecklist.forEach((_section, section) => {
                const selected = section === index;
                const button = root.querySelector("#checklist-section-" + section);
                button.classList[selected ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", selected ? "true" : "false");
                root.querySelector("#checklist-content-" + section).hidden = !selected;
            });
            root.querySelector("#checklist-scroll").scrollTop = 0;
        }

        diagnosticsOpen() { return this.activeTab === "tab-flight" && this.flightPage === "diagnostics"; }

        refreshActivePage() {
            if (this.diagnosticsOpen()) this.refreshDiagnostics();
            if (this.activeTab === "tab-flight" && this.flightPage === "live") this.refreshFlightData();
            if ((this.activeTab === "tab-flight" && this.flightPage === "cruise") ||
                (this.activeTab === "tab-service" && this.servicePage === "balance")) this.refreshPlanning();
        }

        refreshFlightData() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const read = (name, unit) => this.readServiceNumber(name, unit);
            const fixed = (value, digits, unit = "") => value === null ? "N/A" : value.toFixed(digits) + unit;
            const cell = (text, color = "") => color ? `<td class="${color}">${text}</td>` : `<td>${text}</td>`;
            const civil = read("L:Lovis_Airframe_Civil") === 1;
            const engine = (name, unit, format, classify = () => "") => [1, 2].map(i => {
                const value = read(name + ":" + i, unit);
                return cell(format(value), value === null ? "" : classify(value));
            }).join("");
            const shared = text => `<td colspan="2">${text}</td>`;
            const ias = read("AIRSPEED INDICATED", "knots");
            const flows = [1, 2].map(i => read("ENG FUEL FLOW GPH:" + i, "gallons per hour"));
            const totalFlow = flows.some(v => v === null || v < 0) ? null : flows[0] + flows[1];
            const fuel = read("FUEL TOTAL QUANTITY", "gallons");
            const endurance = fuel === null || totalFlow === null || totalFlow < 1 ? null : fuel / totalFlow;
            const rows = [
                ["RPM", engine("GENERAL ENG RPM", "rpm", v => fixed(v, 0))],
                ["Manifold pressure", engine("RECIP ENG MANIFOLD PRESSURE", "inHg", v => fixed(v, 1, " INHG"))],
                ["Blower", [1, 2].map(i => {
                    const high = read("L:C47_supercharger_eng" + i);
                    return cell(civil ? "LOW (HIGH LOCKED OUT)" : high === 1 ? "HIGH" : high === 0 ? "LOW" : "N/A",
                        high === 1 && !civil ? "ink-warn" : "");
                }).join("")],
                ["Fuel flow", engine("ENG FUEL FLOW GPH", "gallons per hour", v => fixed(v, 1, " GAL/HR"))],
                ["CHT", engine("ENG CYLINDER HEAD TEMPERATURE", "celsius", v => fixed(v, 0, " C"),
                    v => v >= 260 ? "ink-red" : v > 232 ? "ink-warn" : "")],
                ["Oil temperature", engine("ENG OIL TEMPERATURE", "celsius", v => fixed(v, 0, " C"))],
                ["Oil pressure", engine("ENG OIL PRESSURE", "psi", v => fixed(v, 0, " PSI"))],
                ["Carb air temperature", engine("RECIP CARBURETOR TEMPERATURE", "celsius", v => fixed(v, 1, " C"))],
                ["Indicated airspeed", shared(ias === null ? "N/A" :
                    (ias * 1.150779).toFixed(0) + " MPH / " + ias.toFixed(0) + " KT")],
                ["Indicated altitude", shared(fixed(read("INDICATED ALTITUDE", "feet"), 0, " FT"))],
                ["Outside air temperature", shared(fixed(read("AMBIENT TEMPERATURE", "celsius"), 1, " C"))],
                ["Total fuel flow", shared(fixed(totalFlow, 1, " GAL/HR"))],
                ["Fuel remaining", shared(fixed(fuel, 0, " GAL"))],
                ["Endurance at current flow", shared(endurance === null ? "N/A" :
                    Math.floor(endurance) + " H " + String(Math.floor(endurance % 1 * 60)).padStart(2, "0") + " MIN")]
            ];
            root.querySelector("#flight-live-body").innerHTML =
                rows.map(([label, values]) => `<tr><td>${label}</td>${values}</tr>`).join("");
        }

        refreshPlanning() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            if (this.flightPage === "cruise") {
                const altitude = this.readServiceNumber("PRESSURE ALTITUDE", "feet");
                const weight = this.readServiceNumber("TOTAL WEIGHT", "pounds");
                const altitudeChoice = root.querySelector("#cruise-altitude").value;
                const weightChoice = root.querySelector("#cruise-weight").value;
                const altitudeIndex = altitudeChoice === "auto"
                    ? (altitude !== null && altitude >= 0 && altitude <= 16000 ? Math.min(7, Math.floor(altitude / 2000)) : -1)
                    : Number(altitudeChoice);
                const weightIndex = weightChoice === "auto"
                    ? weightBands.findIndex((band, index) => weight !== null && weight >= band[0] &&
                        (weight < band[1] || (index === 0 && weight <= band[1])))
                    : Number(weightChoice);
                const valid = Number.isInteger(altitudeIndex) && altitudeIndex >= 0 && altitudeIndex < cruiseBands.length &&
                    Number.isInteger(weightIndex) && weightIndex >= 0 && weightIndex < weightBands.length;
                const point = valid ? cruiseBands[altitudeIndex][weightIndex] : null;
                root.querySelector("#cruise-reference").textContent = point
                    ? "LONG-RANGE REFERENCE: " + point[0] + " RPM / " + point[1].toFixed(1) +
                        " INHG | BOTH ENGINES " + point[2] + " GAL/HR."
                    : "REFERENCE UNAVAILABLE: SELECT A CHARTED ALTITUDE AND WEIGHT.";
                root.querySelector("#cruise-band").textContent = point
                    ? "BAND: " + (altitudeIndex * 2000) + "-" + ((altitudeIndex + 1) * 2000) +
                        " FT; " + weightBands[weightIndex][0] + "-" + weightBands[weightIndex][1] + " LB."
                    : "";
                const formatted = (name, unit, digits) => {
                    const value = this.readServiceNumber(name, unit);
                    return value === null || value < 0 ? "N/A" : value.toFixed(digits);
                };
                const flow1 = this.readServiceNumber("ENG FUEL FLOW GPH:1", "gallons per hour");
                const flow2 = this.readServiceNumber("ENG FUEL FLOW GPH:2", "gallons per hour");
                root.querySelector("#cruise-live").textContent =
                    "LIVE ENG 1: " + formatted("GENERAL ENG RPM:1", "rpm", 0) + " RPM / " +
                    formatted("RECIP ENG MANIFOLD PRESSURE:1", "inHg", 1) + " INHG | ENG 2: " +
                    formatted("GENERAL ENG RPM:2", "rpm", 0) + " RPM / " +
                    formatted("RECIP ENG MANIFOLD PRESSURE:2", "inHg", 1) + " INHG | TOTAL FLOW: " +
                    (flow1 === null || flow2 === null || flow1 < 0 || flow2 < 0 ? "N/A" : (flow1 + flow2).toFixed(1) + " GAL/HR");
            }
            if (this.servicePage !== "balance") return;
            const count = this.readServiceNumber("PAYLOAD STATION COUNT");
            const empty = this.readServiceNumber("EMPTY WEIGHT", "pounds");
            const gross = this.readServiceNumber("TOTAL WEIGHT", "pounds");
            const maximum = this.readServiceNumber("MAX GROSS WEIGHT", "pounds");
            const cg = this.readServiceNumber("CG PERCENT", "percent");
            const density = this.readServiceNumber("FUEL WEIGHT PER GALLON", "pounds");
            const totalFuel = this.readServiceNumber("FUEL TOTAL QUANTITY", "gallons");
            let title;
            try {
                title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
            } catch (error) {
                console.error("LoVis loading configuration identity unavailable", error);
                root.querySelector("#balance-result").textContent = "PLAN UNAVAILABLE: AIRCRAFT IDENTITY CANNOT BE READ.";
                return;
            }
            const referenceCargo = planning.cargoTitles.includes(title) ||
                /^LoVis C-47 - .+ - Cargo Configuration - (Classic|Retrofit)$/.test(title);
            const referenceTroop = planning.troopTitles.includes(title) ||
                /^LoVis C-47 - .+ - Troop Configuration - (Classic|Retrofit)$/.test(title);
            const dc3Match = /^LoVis DC-3 - (?:.+ - )?(Cargo|21-Seat|28-Seat|Sleeper) Configuration - (Classic|Retrofit)$/.exec(title);
            const dc3Configuration = dc3Match ? dc3Match[1].toLowerCase() : null;
            const dedicatedCargo = referenceCargo || referenceTroop || dc3Configuration === "cargo";
            const dedicatedPassenger = dc3Configuration && dc3Configuration !== "cargo";
            const stations = dc3Configuration ? planning.dc3Configurations[dc3Configuration]
                : referenceCargo ? planning.cargoStations
                    : referenceTroop ? planning.troopStations : planning.stations;
            const payload = stations.map((_station, index) =>
                this.readServiceNumber("PAYLOAD STATION WEIGHT:" + (index + 1), "pounds"));
            const fuel = planning.fuelTanks.map(tank =>
                this.readServiceNumber("FUEL TANK " + tank.name + " QUANTITY", "gallons"));
            const cabin = this.readServiceNumber("L:Lovis_Cabin_Layout");
            const showDiagram = cabin === 1;
            root.querySelector("#plan-diagram").hidden = !showDiagram;
            const sleeper = dc3Configuration === "sleeper";
            const showPassenger = cabin === 2 && dedicatedPassenger;
            root.querySelector("#plan-passenger-diagram").hidden = !showPassenger;
            root.querySelector("#plan-passenger-heading").textContent = sleeper
                ? "SLEEPER CABIN - SEVEN TWO-BERTH LOADING GROUPS (PROVISIONAL)"
                : "PASSENGER CABIN - SCHEMATIC";
            for (let index = 2; index <= 10; index++) {
                const button = root.querySelector("#plan-passenger-" + index);
                button.disabled = !showPassenger || this.planApplyPending;
                const selected = showPassenger && this.planPassengerStation === index;
                button.classList[selected ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", selected ? "true" : "false");
                root.querySelector("#plan-passenger-weight-" + index).textContent = "-- LB";
                if (index <= 8) {
                    root.querySelector("#plan-passenger-extra-" + index).hidden = dc3Configuration !== "28-seat";
                    root.querySelector("#plan-passenger-pair-" + index).hidden = sleeper;
                    root.querySelector("#plan-passenger-label-" + index).textContent =
                        (sleeper ? "GROUP " : "ROW ") + (index - 1);
                }
            }
            for (const zone of planning.cargoCompartments) {
                const button = root.querySelector("#plan-zone-" + zone.name);
                const available = showDiagram && stations.some(station => station.compartment === zone.name);
                button.disabled = !available || this.planApplyPending;
                button.classList[this.planZone === zone.name && available ? "add" : "remove"]("active");
                button.classList.remove("over");
                button.setAttribute("aria-pressed", this.planZone === zone.name && available ? "true" : "false");
                button.textContent = zone.name + "\n" + (available ? "-- LB" : "N/A");
                button.setAttribute("aria-label", "Compartment " + zone.name +
                    (available ? ", load unavailable" : ", not modeled"));
            }
            const selectedStations = showDiagram && this.planZone
                ? stations.filter(station => station.compartment === this.planZone) : [];
            this.planZoneFirstIndex = selectedStations.length
                ? stations.findIndex(station => station.compartment === this.planZone) : -1;
            root.querySelector("#plan-zone-selection").textContent = selectedStations.length
                ? "COMPARTMENT " + this.planZone + ": EDIT " + selectedStations.length +
                    (selectedStations.length === 1 ? " FIELD" : " FIELDS") + " BELOW. ALL FIELDS REMAIN ACTIVE."
                : "SELECT A COMPARTMENT TO EDIT ITS FIELDS. ALL FIELDS REMAIN ACTIVE.";
            root.querySelector("#plan-cabin").textContent = referenceTroop
                ? "C-47 TROOP CONFIGURATION: 10 / 10 / 7 POSITIONS IN D / E / F. LOADS USE COMPARTMENT CENTROIDS AS APPROXIMATE ARMS; PERSON COUNT IS NOT CHECKED. H IS NOT MODELED."
                : referenceCargo
                ? "C-47 CARGO CONFIGURATION: B-G USE REFERENCE COMPARTMENT CENTROIDS; SIMULATOR DATUM MAPPING IS UNVERIFIED. H IS NOT MODELED."
                : dc3Configuration === "cargo"
                ? "DC-3 CARGO CONFIGURATION: C-47 CENTROIDS AND LIMITS ARE PROVISIONAL PROXIES; DATUM MAPPING IS UNVERIFIED. H IS NOT MODELED."
                : dedicatedPassenger
                ? "DC-3 " + dc3Configuration.toUpperCase() + " CONFIGURATION: ROW ARMS ARE APPROXIMATIONS; PERSON COUNT IS NOT CHECKED. THE INTERIOR IS NOT CONFIGURATION-SPECIFIC."
                : cabin === 1
                ? "CARGO MODEL: ZONES ARE MAPPED BY SIMULATOR STATION POSITION TO C-47 REFERENCE COMPARTMENTS. C AND H HAVE NO MODEL STATION."
                : cabin === 2 ? "PASSENGER / MIXED MODEL: STATION POSITIONS FOLLOW THE SIMULATOR."
                    : "CABIN MODEL UNAVAILABLE: GENERIC STATION NAMES SHOWN.";
            stations.forEach((station, index) => {
                let name = station.name.toUpperCase();
                if (dedicatedCargo && cabin !== 1 && index >= 2) name = "STATION " + (index + 1);
                else if (dedicatedCargo) name = station.name.toUpperCase();
                else if (cabin === 1 && index >= 2 && index <= 8) name = "CARGO " + station.compartment + " / ZONE " + (index - 1);
                else if (cabin === 1 && index === 9) name = "FORWARD CARGO B";
                else if (cabin === 1 && index === 10) name = "REAR CARGO " + station.compartment;
                else if (cabin !== 1 && cabin !== 2 && index >= 2) name = "STATION " + (index + 1);
                const compartment = cabin === 1
                    ? planning.cargoCompartments.find(zone => zone.name === station.compartment) : null;
                const shared = compartment &&
                    stations.filter(item => item.compartment === compartment.name).length > 1;
                root.querySelector("#plan-name-payload-" + index).textContent = name + (compartment
                    ? " (LB; " + compartment.name + " MAX " + compartment.capacity + (shared ? " SHARED" : "") + ")"
                    : " (LB)");
            });
            root.querySelector("#plan-compartments").textContent = cabin === 1
                ? "COMPARTMENT TOTALS UNAVAILABLE." : "";
            root.querySelector("#plan-apply").disabled = this.planApplyPending;
            root.querySelector("#plan-reset").disabled = this.planApplyPending;
            for (const [prefix, items] of [["payload", planning.stations], ["fuel", planning.fuelTanks]])
                items.forEach((_item, index) => { root.querySelector("#plan-" + prefix + "-" + index).disabled = this.planApplyPending; });
            const validLive = count === stations.length && (!dedicatedCargo || cabin === 1) &&
                (!dedicatedPassenger || cabin === 2) && empty !== null && empty > 0 &&
                gross !== null && gross > 0 && maximum !== null && maximum > 0 && cg !== null &&
                cg >= -100 && cg <= 100 && density !== null && density >= 5 && density <= 7 &&
                totalFuel !== null && totalFuel >= 0 && payload.every(value => value !== null && value >= 0) &&
                fuel.every((value, index) => value !== null && value >= 0 && value <= planning.fuelTanks[index].capacity + 0.1);
            root.querySelector("#balance-live").textContent = gross !== null && gross > 0 && cg !== null
                ? "LIVE GROSS: " + gross.toFixed(0) + " LB | LIVE CG: " + cg.toFixed(1) + "% REFERENCE CHORD."
                : "LIVE WEIGHT OR CG UNAVAILABLE.";
            let inputError = false;
            const overrides = (prefix, items, live) => items.map((item, index) => {
                const input = root.querySelector("#plan-" + prefix + "-" + index);
                input.placeholder = live[index] === null ? "N/A" : live[index].toFixed(1);
                const raw = String(input.value || "").trim();
                if (input.validity && input.validity.badInput) {
                    inputError = true;
                    return null;
                }
                if (!raw) return live[index];
                const value = Number(raw);
                if (!Number.isFinite(value) || value < 0 || value > 1000000 ||
                    (prefix === "fuel" && value > item.capacity)) {
                    inputError = true;
                    return null;
                }
                return value;
            });
            const plannedPayload = overrides("payload", stations, payload);
            const plannedFuel = overrides("fuel", planning.fuelTanks, fuel);
            if (showPassenger) {
                for (let index = 2; index <= 10; index++) {
                    const value = plannedPayload[index];
                    root.querySelector("#plan-passenger-weight-" + index).textContent =
                        value === null ? "-- LB" : value.toFixed(0) + " LB";
                    root.querySelector("#plan-passenger-" + index).setAttribute("aria-label",
                        stations[index].name + ", " + (value === null ? "load unavailable" : value.toFixed(0) + " pounds"));
                }
            }
            if (showDiagram) {
                for (const zone of planning.cargoCompartments) {
                    const indexes = stations.map((station, index) => station.compartment === zone.name ? index : -1)
                        .filter(index => index >= 0);
                    if (!indexes.length) continue;
                    const button = root.querySelector("#plan-zone-" + zone.name);
                    const weights = indexes.map(index => plannedPayload[index]);
                    if (weights.some(value => value === null)) continue;
                    const total = weights.reduce((sum, value) => sum + value, 0);
                    button.textContent = zone.name + "\n" + total.toFixed(0) + " LB";
                    button.classList[total > zone.capacity ? "add" : "remove"]("over");
                    button.setAttribute("aria-label", "Compartment " + zone.name + ", " + total.toFixed(0) +
                        " of " + zone.capacity + " pounds" + (total > zone.capacity ? ", over limit" : ""));
                }
            }
            if (inputError) {
                root.querySelector("#balance-result").textContent = "INVALID PLAN: USE NONNEGATIVE WEIGHTS AND FUEL WITHIN TANK CAPACITY.";
                return;
            }
            if (!validLive) {
                root.querySelector("#balance-result").textContent = "PLAN UNAVAILABLE: LIVE LOADING DATA OR STATION COUNT IS INVALID.";
                return;
            }
            const tankTotal = fuel.reduce((sum, value) => sum + value, 0);
            const currentMass = empty + payload.reduce((sum, value) => sum + value, 0) + tankTotal * density;
            if (Math.abs(tankTotal - totalFuel) > 0.5 || Math.abs(currentMass - gross) > Math.max(5, gross * 0.005)) {
                root.querySelector("#balance-result").textContent = "PLAN UNAVAILABLE: LIVE STATION OR FUEL TOTALS DO NOT MATCH GROSS WEIGHT.";
                return;
            }
            const moment = (loads, tanks) => empty * planning.emptyArm +
                loads.reduce((sum, value, index) => sum + value * stations[index].arm, 0) +
                tanks.reduce((sum, value, index) => sum + value * density * planning.fuelTanks[index].arm, 0);
            const plannedMass = empty + plannedPayload.reduce((sum, value) => sum + value, 0) +
                plannedFuel.reduce((sum, value) => sum + value, 0) * density;
            const plannedGross = gross + plannedMass - currentMass;
            const projectedCg = cg + (moment(payload, fuel) / currentMass - moment(plannedPayload, plannedFuel) / plannedMass) / 11.508 * 100;
            const overCompartments = [];
            if (cabin === 1) {
                const totals = planning.cargoCompartments.filter(compartment =>
                    stations.some(station => station.compartment === compartment.name)).map(compartment => {
                    const weight = plannedPayload.reduce((sum, value, index) =>
                        sum + (stations[index].compartment === compartment.name ? value : 0), 0);
                    if (weight > compartment.capacity) overCompartments.push(compartment.name);
                    return compartment.name + " " + weight.toFixed(0) + "/" + compartment.capacity +
                        " LB" + (weight > compartment.capacity ? " OVER" : "");
                });
                root.querySelector("#plan-compartments").textContent = "C-47 REFERENCE LIMITS (COMBINED LOADS): " +
                    totals.join(" | ") + ". FLOOR CONTACT AND TIE-DOWNS ARE NOT CHECKED.";
            }
            root.querySelector("#balance-result").textContent = "WHAT-IF GROSS: " + plannedGross.toFixed(0) +
                " LB | APPROX CG: " + projectedCg.toFixed(1) + "% | MODEL MAX GROSS: " + maximum.toFixed(0) +
                " LB" + (plannedGross > maximum ? " (OVER MODEL MAXIMUM)" : "") + ".";
            const changes = [];
            for (const [prefix, items, live, values] of [
                ["payload", stations, payload, plannedPayload],
                ["fuel", planning.fuelTanks, fuel, plannedFuel]
            ]) {
                items.forEach((item, index) => {
                    const input = "#plan-" + prefix + "-" + index;
                    if (String(root.querySelector(input).value || "").trim() && values[index] !== live[index])
                        changes.push({
                            input,
                            name: prefix === "payload" ? "PAYLOAD STATION WEIGHT:" + (index + 1) : "FUEL TANK " + item.name + " QUANTITY",
                            unit: prefix === "payload" ? "pounds" : "gallons",
                            value: values[index], original: live[index]
                        });
                });
            }
            return { gross: plannedGross, maximum, changes, cabin, overCompartments };
        }
        generatorIsolation(index) {
            const prefix = "L:1:Lovis_Gen" + index + "_Isolation_";
            const enabled = this.readServiceNumber(prefix + "Enabled");
            if (enabled === 0) return "NOT INSTALLED";
            if (enabled !== 1) return "N/A";
            const state = this.readServiceNumber(prefix + "State");
            return Number.isInteger(state) && state >= 0 && state <= 4
                ? ["OBSERVING", "OPEN REQUESTED", "ISOLATED BY LOVIS", "CLOSE REQUESTED", "STOPPED - REVIEW LINE"][state]
                : "N/A";
        }
        refresh() {
            this.refreshParking();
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
            const airframe = airframeName(title);
            root.querySelector("#airframe-identity").textContent = airframe ? "DOUGLAS " + airframe : "AIRCRAFT TYPE UNAVAILABLE";
            root.querySelector("#airframe-reference").textContent = airframe === "C-47"
                ? "C-47 WORKING REFERENCES: TAKEOFF 31,100 LB; LANDING 27,000 LB; VNE 200 MPH AT OR BELOW 29,000 LB, 180 MPH AT 31,000 LB; VA 132 MPH; POWERED APPROACH 85-90 MPH AT 27,000 LB."
                : airframe === "DC-3"
                    ? "DC-3 CONVERSION WORKING REFERENCES: PASSENGER TAKEOFF 26,200 LB; LANDING 26,000 LB; VNE 219 MPH; VA 132 MPH; APPROACH 95-100 MPH AT 26,000 LB."
                    : "AIRFRAME REFERENCES UNAVAILABLE FOR THIS TITLE.";
            const failureEffects = root.querySelector("#failure-effects");
            const failureStatus = this.readServiceNumber("L:Lovis_FailureEffects_Status");
            const disabled = this.readServiceNumber("L:Lovis_FailureEffects_Disabled");
            const faultReceipt = this.readServiceNumber("L:Lovis_FaultEffects_Receipt");
            if (this.failureEffectsAwaiting) {
                if (this.failureEffectsAwaiting.title !== title || Date.now() >= this.failureEffectsAwaiting.expires) {
                    this.failureEffectsAwaiting = null;
                    this.failureEffectsRequestError = "SETTING NOT CONFIRMED; CHECK AIRCRAFT STATUS. NO AUTOMATIC RETRY.";
                } else if (Number.isSafeInteger(faultReceipt) && faultReceipt > this.failureEffectsAwaiting.receipt && failureStatus !== 3) {
                    this.failureEffectsAwaiting = null;
                    this.failureEffectsDraft = null;
                }
            }
            if (this.failureEffectsDraft && this.failureEffectsDraft.title !== title) {
                this.failureEffectsDraft = null;
                this.failureEffectsConfirmation = null;
            }
            if (this.failureEffectsConfirmation && (!this.inspectionReady() || Date.now() >= this.failureEffectsConfirmation.expires))
                this.failureEffectsConfirmation = null;
            const faultDraft = this.failureEffectsDraft;
            const faultDisabled = faultDraft ? faultDraft.disabled : disabled;
            const faultMask = faultDraft ? faultDraft.mask : this.readServiceNumber("L:Lovis_FaultEffects_SystemMask");
            const faultKnown = [0, 1].includes(faultDisabled) && Number.isInteger(faultMask) && faultMask >= 0 && faultMask <= 31;
            const faultLocked = !this.inspectionReady() || failureStatus === 0 || failureStatus === 3 ||
                failureStatus === 5 || failureStatus === null || !faultKnown ||
                !!this.failureEffectsRequestPending || !!this.failureEffectsAwaiting;
            failureEffects.textContent = !faultKnown ? "MASTER: UNAVAILABLE" :
                faultDisabled === 1 ? "MASTER: TRACK ONLY" : "MASTER: EFFECTS ON";
            failureEffects.setAttribute("aria-pressed", faultKnown && faultDisabled === 0 ? "true" : "false");
            failureEffects.disabled = faultLocked;
            faultGroups.forEach(([group, label], index) => {
                const button = root.querySelector("#fault-" + group);
                const enabled = faultKnown && (faultMask & (1 << index)) !== 0;
                button.textContent = label + ": " + (!faultKnown ? "UNAVAILABLE" :
                    enabled ? "EFFECTS ON WHEN MASTER ON" : "TRACK ONLY");
                button.setAttribute("aria-pressed", enabled ? "true" : "false");
                button.disabled = faultLocked;
            });
            root.querySelector("#btn-fault-apply").disabled = faultLocked || !faultDraft;
            root.querySelector("#btn-fault-apply").textContent = this.failureEffectsConfirmation
                ? "CONFIRM FAULT EFFECTS FOR SELECTED SYSTEMS" : "APPLY FAULT SETTINGS";
            root.querySelector("#failure-effects-status").textContent = this.failureEffectsRequestError ||
                (this.failureEffectsConfirmation ? "WARNING: RECORDED UNREPAIRED FAULTS WILL TAKE EFFECT IN SELECTED SYSTEMS. THIS DOES NOT REPAIR OR OVERRIDE EXTERNAL MSFS FAILURES. CONFIRM WITHIN 15 SECONDS." :
                this.failureEffectsAwaiting || this.failureEffectsRequestPending ? "REQUEST SENT; WAITING FOR THE AIRCRAFT." : ({
                0: "WAITING FOR AIRCRAFT SETTINGS.",
                1: "MASTER ON; ONLY SELECTED SYSTEMS APPLY LOVIS FAULT EFFECTS. ALL FAULTS AND WEAR ARE TRACKED.",
                2: "MASTER TRACK ONLY. ALL FAULTS AND WEAR ARE STILL TRACKED.",
                3: "WAITING FOR THE AIRCRAFT TO CHECK ACTIVE FAILURES.",
                4: "SETTINGS SAVED; NEW EFFECTS SUPPRESSED FOR DISABLED SYSTEMS. ALREADY-APPLIED NATIVE FAILURES REMAIN; RELOAD BEFORE THE NEXT FLIGHT. NO REPAIR WAS PERFORMED.",
                5: "SETTINGS ERROR. CHECK THE AIRCRAFT LOG AND RELOAD; THE CURRENT STATE IS NOT CONFIRMED.",
                6: "SETTING UNCHANGED: ENABLING EFFECTS REQUIRES EXPLICIT CONFIRMATION.",
                7: "SETTING UNCHANGED: A GENERATOR TEST IS RUNNING.",
                8: "SETTING NOT APPLIED: PARK WITH ENGINES FULLY STOPPED AND BRAKE SET. NO IN-FLIGHT CHANGES."
            })[failureStatus] || "FAILURE-EFFECTS SETTING UNAVAILABLE.");
            root.querySelector("#livery-identity").textContent = title
                ? this.liveryName(title) + (airline ? " | AIRLINE CALLSIGN: " + airline : "")
                : airline ? "AIRLINE CALLSIGN: " + airline : "AIRCRAFT: UNAVAILABLE";
            const hb1 = g("L:Lovis_Hobbs_Eng1"), hb2 = g("L:Lovis_Hobbs_Eng2"), cyc = Math.round(g("L:Lovis_Landing_Cycles"));
            const inspectionAges = [25, 50, 100].map(interval =>
                this.readServiceNumber("L:Lovis_" + (interval === 25 ? "Hours_Since_Insp" : "Hours_Since_" + interval + "Hr_Insp")));
            const inspectionKnown = inspectionAges.every(age => age !== null && age >= 0);
            const inspectionDue = inspectionKnown ? Math.min(...inspectionAges.map((age, index) => [25, 50, 100][index] - age)) : null;

            root.querySelector("#val-hb1").textContent = hb1.toFixed(1);
            root.querySelector("#val-hb2").textContent = hb2.toFixed(1);
            root.querySelector("#val-cyc").textContent = cyc;
            const dueEl = root.querySelector("#val-due");
            dueEl.textContent = inspectionDue === null ? "N/A" : inspectionDue <= 0 ? "DUE" : inspectionDue.toFixed(1);
            dueEl.className = inspectionDue === null ? "" : inspectionDue <= 0 ? "ink-red" : inspectionDue <= 2.5 ? "ink-warn" : "ink-ok";
            root.querySelector("#inspection-grid").innerHTML =
                inspectionAges.map((age, index) => {
                    const interval = [25, 50, 100][index];
                    return '<div class="lovis-row"><span>' + interval + '-HR INSPECTION</span><span class="' +
                        (age === null || age < 0 ? "" : age >= interval ? "ink-red" : interval - age <= 2.5 ? "ink-warn" : "ink-ok") +
                        '">' + (age === null || age < 0 ? "N/A" : age >= interval
                        ? "DUE / " + (age - interval).toFixed(1) + " H OVER" : (interval - age).toFixed(1) + " H REMAIN") + "</span></div>";
                }).join("");

            const read = name => this.readServiceNumber(name);
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const oxygenAircraft = window.LovisAircraftIdentity20261204.resolve(metadata, title);
            const oxygenFitted = oxygenAircraft && oxygenAircraft.airframe === "C-47";
            root.querySelector("#oxygen-grid").innerHTML = [
                ["PILOT OXYGEN REMAINING", 1, "Quantity_Pct", "%", 100],
                ["COPILOT OXYGEN REMAINING", 2, "Quantity_Pct", "%", 100],
                ["PILOT BANK PRESSURE", 1, "Pressure_Psi", "PSI", 400],
                ["COPILOT BANK PRESSURE", 2, "Pressure_Psi", "PSI", 400]
            ].map(([label, bank, field, unit, maximum]) => {
                const value = oxygenFitted ? read("L:Lovis_Oxy" + bank + "_" + field) : null;
                const display = airframe === "DC-3" ? "NOT FITTED" :
                    value !== null && value >= 0 && value <= maximum ? value.toFixed(1) + " " + unit : "N/A";
                return '<div class="lovis-row"><span>' + label + "</span><span>" + display + "</span></div>";
            }).join("");
            const troops = oxygenFitted ? read("L:Lovis_Oxy_Troops") : null;
            const troopFlow = oxygenFitted ? read("L:Lovis_Oxy_Troop_Flow_Lpm") : null;
            const troopsOn = troops !== null && troops > 0;
            root.querySelector("#troop-oxygen-status").textContent = this.troopRequestError || "TROOP OXYGEN: " + (airframe === "DC-3" ? "NOT FITTED" :
                !oxygenFitted || troops === null ? "N/A" : troopsOn ? "ALL " + Math.round(troops) + " TROOPS ON COPILOT BANK" +
                    (troopFlow !== null && troopFlow > 0 ? " (" + troopFlow.toFixed(1) + " L/MIN)" : "") : "OFF");
            const troopButton = root.querySelector("#btn-troops");
            troopButton.disabled = !oxygenFitted || troops === null;
            troopButton.textContent = troopsOn ? "ALL TROOPS OFF OXYGEN" : "ALL TROOPS ON OXYGEN";
            troopButton.setAttribute("aria-pressed", troopsOn ? "true" : "false");
            root.querySelector("#supplies-grid").innerHTML = metadata.maintenanceSupplies.map(item => {
                const value = read("L:Lovis_" + item.name);
                const valid = value !== null && value >= 0 && value <= item.max;
                const warning = valid && ((item.low !== undefined && value < item.low) ||
                    (item.high !== undefined && value > item.high));
                const water = /^Fuel_.*_Water_Ml$/.test(item.name);
                const display = !valid ? "N/A" : water ?
                    (value < 0.1 ? "NONE" : value < 2 ? "TRACE" :
                        value < 15 ? "GLOBULES" : value < 120 ? "LAYER" : "ALL") :
                    value.toFixed(item.unit === "ML" ? 2 : 1) + " " + item.unit;
                return '<div class="lovis-row"><span>' + item.label + '</span><span class="' +
                    (!valid ? "" : warning ? "ink-warn" : "ink-ok") + '">' +
                    display + (warning ? " CHECK" : "") +
                    "</span></div>";
            }).join("");
            const selectedItem = this.maintenanceItem;
            const component = metadata.maintenanceItems[selectedItem - 1];
            root.querySelector("#maintenance-item").textContent = selectedItem + " / " +
                metadata.maintenanceItems.length + " - " + component.label;
            const supplyItem = metadata.serviceItems[this.serviceItem - 1];
            const listedServices = this.listedServiceItems();
            root.querySelector("#service-item").textContent = (listedServices.indexOf(this.serviceItem) + 1) + " / " +
                listedServices.length + " - " + supplyItem.label + " - " + supplyItem.action;
            const itemPrefix = "L:Lovis_Item_" + selectedItem + "_";
            const itemHours = read(itemPrefix + "Hours"), itemCycles = read(itemPrefix + "Cycles");
            const historyKnown = read(itemPrefix + "History_Known");
            const validItemTime = component && itemHours !== null && itemHours >= 0 &&
                Number.isSafeInteger(itemCycles) && itemCycles >= 0 && [0, 1].includes(historyKnown);
            const interval = component && component.overhaulHours;
            const itemRemaining = validItemTime && historyKnown === 1 && Number.isFinite(interval) && interval > 0
                ? interval - itemHours : null;
            root.querySelector("#item-time-status").textContent = validItemTime
                ? (historyKnown ? "SINCE NEW / LAST RECORDED REPAIR: " : "TRACKED SINCE UPGRADE (PRIOR HISTORY UNKNOWN): ") +
                    itemHours.toFixed(2) + " H / " + itemCycles + " LANDINGS. " +
                    (Number.isFinite(interval) && interval > 0 ? "INTERVAL " + interval + " H; " : "INTERVAL UNKNOWN; ") +
                    (itemRemaining === null ? "DUE UNKNOWN." : itemRemaining <= 0 ? "OVERHAUL DUE." : itemRemaining.toFixed(1) + " H REMAIN.")
                : "COMPONENT TIME UNAVAILABLE; INTERVAL / DUE UNKNOWN.";
            const o1 = read("L:Lovis_Eng1_Oil_Gal"), o2 = read("L:Lovis_Eng2_Oil_Gal");
            const hy = read("L:Lovis_Hyd_Fluid_Pct");
            const reservoir = read("L:Lovis_Hyd_Reservoir_Pct");
            const sightLevel = read("L:Lovis_Hyd_Effective_Quarts");
            const bt = read("L:Lovis_Battery_Charge_Pct");
            const fluid = (value, warn, crit, digits, unit) =>
                `<span class="${value === null ? "" : this.cls(value, warn, crit)}">${value === null ? "N/A" : value.toFixed(digits) + unit}</span>`;
            const co2 = g("L:Lovis_CO2_Bottle_Used") ? "EMPTY" : "CHARGED";
            root.querySelector("#fluids-grid").innerHTML =
                `<div class="lovis-row"><span>ENG 1 OIL TANK</span>${fluid(o1,20,15,1," GAL")}</div>` +
                `<div class="lovis-row"><span>ENG 2 OIL TANK</span>${fluid(o2,20,15,1," GAL")}</div>` +
                `<div class="lovis-row"><span>HYD RESERVOIR (NATIVE)</span>${fluid(reservoir,65,30,0,"%")}</div>` +
                `<div class="lovis-row"><span>HYD SIGHT LEVEL (EST.)</span>${fluid(sightLevel,7,3,1," QT")}</div>` +
                `<div class="lovis-row"><span>HYD MAINTENANCE RESERVE</span>${fluid(hy,65,30,0,"%")}</div>` +
                `<div class="lovis-row"><span>24V SHIP BATTERY</span>${fluid(bt,60,35,0,"%")}</div>` +
                `<div class="lovis-row"><span>CO2 FIRE BOTTLE</span><span class="${co2 === "EMPTY" ? "ink-red" : "ink-ok"}">${co2}</span></div>` +
                `<div class="lovis-row"><span>LAST FLIGHT LEG</span><span class="ink-ok">${g("L:Lovis_Flight_Last").toFixed(1)} HRS</span></div>`;

            const items = [
                ["ENG 1 CYL/BRG", read("L:Lovis_Wear_Eng1_Health")], ["ENG 2 CYL/BRG", read("L:Lovis_Wear_Eng2_Health")],
                ["PROP 1 GOV/HUB", read("L:Lovis_Wear_Prop1_Health")], ["PROP 2 GOV/HUB", read("L:Lovis_Wear_Prop2_Health")],
                ["GEN 1 BRUSHES", read("L:Lovis_Wear_Gen1_Health")], ["GEN 2 BRUSHES", read("L:Lovis_Wear_Gen2_Health")],
                ["WING FLAPS", read("L:Lovis_Wear_Flap_Health")], ["LANDING GEAR", read("L:Lovis_Wear_Gear_Health")],
                ["HYD SEALS/LINES", read("L:Lovis_Wear_Hyd_Health")], ["VACUUM PUMP", read("L:Lovis_Wear_Vac_Health")],
                ["DE-ICE BOOTS", read("L:Lovis_Wear_Boots_Health")],
                ["WHEEL BRAKES", read("L:Lovis_Wear_Brakes_Health")], ["PLUG FOUL L/R", Math.round(g("L:Lovis_Plug_Foul_1")) + "% / " + Math.round(g("L:Lovis_Plug_Foul_2")) + "%"]
            ];
            root.querySelector("#health-grid").innerHTML = items.map(([lbl, v, statusClass]) => {
                if (v === null) return `<div class="lovis-row"><span>${lbl}</span><span class="">N/A</span></div>`;
                if (typeof v === "string") return `<div class="lovis-row"><span>${lbl}</span><span class="${statusClass === undefined ? "ink-ok" : statusClass}">${v}</span></div>`;
                return `<div class="lovis-row"><span>${lbl}</span><span class="${this.cls(v,75,45)}">${v.toFixed(lbl === "DE-ICE BOOTS" ? 1 : 0)}%</span></div>`;
            }).join("");

            const sqk = [];
            const fault = name => {
                const value = read(name);
                return Number.isInteger(value) && value >= 0 && value <= 0x7fffffff ? value : null;
            };
            const f1 = fault("L:Lovis_Fault_Eng1"), f2 = fault("L:Lovis_Fault_Eng2"), fs = fault("L:Lovis_Fault_Sys");
            [[1,"PROP"],[2,"ENG"],[4,"CHT"],[8,"GEN"],[16,"FIRE"],[32,"FUEL PMP"],[64,"PLUGS"],[128,"GOV RUNAWAY"],
                [256,"L MAG"],[512,"R MAG"],[2048,"FUEL LEAK"]].forEach(([b,t]) => {
                if (f1 & b) sqk.push("ENG 1: " + t);
                if (f2 & b) sqk.push("ENG 2: " + t);
            });
            [[1,"FLAP"],[2,"GEAR"],[4,"HYD"],[8,"VAC"],[16,"BRAKES"],[32,"BATTERY FROZEN"],[64,"L HYD PUMP"],
                [128,"R HYD PUMP"],[256,"ELEC FIRE DMG"]].forEach(([b,t]) => {
                if (fs & b) sqk.push("SYS: " + t);
            });
            for (const index of [1, 2]) {
                const isolation = this.generatorIsolation(index);
                if (isolation === "STOPPED - REVIEW LINE" || isolation === "N/A")
                    sqk.push("GEN " + index + " CONTROL: " + isolation);
            }
            const maintenance = this.maintenanceStatus();
            const sqEl = root.querySelector("#squawk-list");
            const warning = maintenance === "gauge"
                ? "MAINTENANCE STATUS UNAVAILABLE — PERSISTENCE GAUGE NOT READY"
                : [f1, f2, fs].includes(null) ? "FAULT STATUS UNAVAILABLE" : "";
            sqEl.textContent = sqk.concat(warning ? [warning] : []).join("  |  ") ||
                "NO RECORDED SQUAWKS; REVIEW INSPECTIONS AND CONDITION";
            sqEl.className = "lovis-squawks " + (sqk.length ? "ink-red" : warning ? "ink-warn" : "ink-ok");

            ["#btn-service", "#btn-ovh-eng", "#btn-ovh-sys"].forEach(id => root.querySelector(id).disabled = maintenance !== "ready");
            for (const [kind, selector] of [["Inspection", "#inspection-action-status"], ["Item_Work", "#item-work-status"],
                ["Supply_Work", "#supply-work-status"]]) {
                const action = this.shopRequests && this.shopRequests[kind];
                const receipt = read("L:Lovis_" + kind + "_Receipt");
                if (action && action.awaiting) {
                    if (action.awaiting.title !== title) {
                        action.awaiting = null;
                        action.error = "AIRCRAFT CHANGED; REQUEST RESULT NOT CONFIRMED.";
                    } else if (Number.isSafeInteger(receipt) && receipt > action.awaiting.receipt) {
                        action.awaiting = null;
                    } else if (Date.now() >= action.awaiting.expires) {
                        action.awaiting = null;
                        action.error = "REQUEST NOT CONFIRMED; CHECK AIRCRAFT STATUS. NO AUTOMATIC RETRY.";
                    }
                }
                const pending = action && (action.pending || action.awaiting);
                const status = read("L:Lovis_" + kind + "_Status");
                const frostOrigin = !!action && action.origin === "frost";
                const message = (action && action.error) ||
                    (pending ? "REQUEST SENT; WAITING FOR THE AIRCRAFT." :
                        frostOrigin && status === 2 ? "AIRFRAME DE-ICED / BRUSHED OFF; WORK LOGGED." :
                        status === 1 ? "INSPECTION RECORDED; FINDINGS LOGGED. NO REPAIRS PERFORMED (100-HR RENEWS DE-ICING BOOTS)." :
                        status === 2 ? "SELECTED ITEM " + (kind === "Supply_Work" ? "SERVICED" : "REPAIRED") + "; BEFORE-WORK FINDINGS AND WORK LOGGED." :
                        status === -1 ? "REQUEST REFUSED: PARK, STOP ENGINES FULLY AND SET BRAKE." +
                            (frostOrigin ? "" : " ALCOHOL: DE-ICE OFF. ELECTROLYTE: SHIP/CART POWER OFF.") :
                        status === -2 ? "INVALID SHOP REQUEST REFUSED." :
                        status === -3 ? "LEGACY 10-HOUR COMMAND RETIRED; USE THE INSPECTIONS BELOW." :
                        "PARK, STOP ENGINES FULLY AND SET BRAKE.");
                root.querySelector(frostOrigin ? "#frost-status" : selector).textContent = message;
                if (kind === "Supply_Work") {
                    const frost = read("L:Lovis_Airframe_Frost");
                    const holdover = read("L:Lovis_Frost_Holdover_Sec");
                    const coverage = (frost === null || frost < 0 ? "MODELED COVERAGE UNAVAILABLE."
                        : "MODELED COVERAGE " + frost.toFixed(0) + "%" + (frost >= 20 ? " - REMOVE BEFORE TAKEOFF." : ".")) +
                        (holdover > 0 ? " HOLDOVER " + Math.ceil(holdover / 60) + " MIN." : "");
                    if (frostOrigin) root.querySelector(selector).textContent = "PARK, STOP ENGINES FULLY AND SET BRAKE.";
                    else root.querySelector("#frost-status").textContent = coverage + " PARK, STOP ENGINES FULLY AND SET BRAKE.";
                    if (frostOrigin && !pending && !action.error && status === 2)
                        root.querySelector("#frost-status").textContent = message + " " + coverage;
                }
                if (kind === "Inspection") {
                    for (const interval of [25, 50, 100])
                        root.querySelector("#btn-insp-" + interval).disabled = !!pending || !this.inspectionReady();
                } else if (kind === "Item_Work") {
                    for (const id of ["#btn-item-prev", "#btn-item-next"]) root.querySelector(id).disabled = !!pending;
                    root.querySelector("#btn-item-inspect").disabled = !!pending || !this.inspectionReady();
                    root.querySelector("#btn-item-repair").disabled = !!pending || !this.inspectionReady();
                } else {
                    for (const id of ["#btn-supply-prev", "#btn-supply-next"]) root.querySelector(id).disabled = !!pending;
                    root.querySelector("#btn-supply-service").disabled = !!pending ||
                        !this.supplyServiceReady(metadata.serviceItems[this.serviceItem - 1]);
                    root.querySelector("#btn-frost").disabled = !!pending || !this.frostServiceItem() ||
                        !this.supplyServiceReady(metadata.serviceItems[this.frostServiceItem() - 1]);
                }
            }
            if (this.frostConfirmation && (!this.inspectionReady() || this.frostConfirmation.title !== title ||
                Date.now() >= this.frostConfirmation.expires)) this.frostConfirmation = null;
            root.querySelector("#btn-frost").textContent = this.frostConfirmation
                ? "CONFIRM DE-ICE / BRUSH OFF" : "DE-ICE / BRUSH OFF AIRFRAME";
            if (this.frostConfirmation)
                root.querySelector("#frost-status").textContent =
                    "CONFIRM AIRFRAME DE-ICE / BRUSH OFF. ONLY MODELED FROST CHANGES; ENDS THE COLD-SOAK SETTLING WINDOW.";
            const nativeIce = this.readServiceNumber("STRUCTURAL ICE PCT", "percent");
            const nativeIceStatus = root.querySelector("#native-ice-status");
            nativeIceStatus.textContent = nativeIce === null ? "MSFS STRUCTURAL ICE UNAVAILABLE."
                : "MSFS STRUCTURAL ICE " + nativeIce.toFixed(0) + "%" + (nativeIce >= 20
                    ? " - AIRFRAME ICED: NO TAKEOFF. 1) DE-ICE / BRUSH OFF WITH ENGINES STOPPED (30 MIN HOLDOVER). " +
                        "2) START, DE-ICER VALVE ON UNTIL 0% (ABOUT 4%/MIN; BOOT RUN STANDS IN FOR GROUND DE-ICING)."
                    : ".");
            if (nativeIce !== null && nativeIce >= 20) nativeIceStatus.classList.add("ink-red");
            else nativeIceStatus.classList.remove("ink-red");
            const coldSoak = read("L:Lovis_ColdSoak_Status");
            const ambientNow = this.readServiceNumber("AMBIENT TEMPERATURE", "celsius");
            const ambientText = ambientNow === null ? "AMBIENT UNAVAILABLE" : "AMBIENT " + ambientNow.toFixed(1) + " C";
            root.querySelector("#coldsoak-status").textContent = ambientText + " - " + (
                coldSoak === 1 ? "SIM WEATHER STILL SETTLING; ENGINE TEMPERATURES AND COLD-SOAK FOLLOWING IT. WAIT BEFORE STARTING." :
                coldSoak === 2 ? "AMBIENT STEADY; OVERNIGHT COLD-SOAK APPLIED." :
                coldSoak === 0 ? "COLD-SOAK SETTLING WINDOW CLOSED." : "COLD-SOAK STATUS UNAVAILABLE.");
            if (this.supplyConfirmation && (!this.inspectionReady() || this.supplyConfirmation.title !== title ||
                Date.now() >= this.supplyConfirmation.expires)) this.supplyConfirmation = null;
            root.querySelector("#btn-supply-service").textContent = this.supplyConfirmation
                ? "CONFIRM SELECTED SERVICE" : "SERVICE SELECTED ITEM";
            if (this.supplyConfirmation) {
                const item = metadata.serviceItems[this.supplyConfirmation.item - 1];
                root.querySelector("#supply-work-status").textContent = item
                    ? "CONFIRM " + item.label + ": " + item.action + ". ONLY THIS ITEM CHANGES; OTHER SUPPLIES, FAULTS AND INSPECTIONS ARE RETAINED."
                    : "INVALID SERVICE SELECTION.";
            }
            if (this.itemRepairConfirmation && (!this.inspectionReady() || this.itemRepairConfirmation.title !== title ||
                Date.now() >= this.itemRepairConfirmation.expires))
                this.itemRepairConfirmation = null;
            root.querySelector("#btn-item-repair").textContent = this.itemRepairConfirmation
                ? "CONFIRM SELECTED ITEM REPAIR" : "OVERHAUL / REPAIR SELECTED ITEM";
            if (this.itemRepairConfirmation) {
                const item = window.LovisAutomaticOwnerMetadata20261122.maintenanceItems[this.itemRepairConfirmation.item - 1];
                root.querySelector("#item-work-status").textContent = item
                    ? "CONFIRM " + item.label + ": RESETS ITS CONDITION AND RECORDED FAULTS ONLY. FLUIDS AND INSPECTION INTERVALS ARE NOT RESET."
                    : "INVALID ITEM SELECTION.";
            }
            const oxygenReceipt = this.readServiceNumber("L:Lovis_Oxygen_Service_Receipt");
            if (this.oxygenAwaiting) {
                if (Number.isSafeInteger(oxygenReceipt) && oxygenReceipt > this.oxygenAwaiting.receipt) {
                    this.oxygenAwaiting = null;
                } else if (Date.now() >= this.oxygenAwaiting.expires) {
                    this.oxygenAwaiting = null;
                    this.oxygenRequestError = "OXYGEN REFILL NOT CONFIRMED; CHECK AIRCRAFT STATUS. NO AUTOMATIC RETRY.";
                }
            }
            root.querySelector("#btn-oxygen").disabled = this.oxygenRequestPending || !!this.oxygenAwaiting || !this.oxygenRefillReady();
            const oxygenStatus = this.readServiceNumber("L:Lovis_Oxygen_Service_Status");
            root.querySelector("#oxygen-service-status").textContent = this.oxygenRequestError ||
                (this.oxygenRequestPending || this.oxygenAwaiting ? "OXYGEN REFILL REQUEST SENT; WAITING FOR THE AIRCRAFT." : "") || (oxygenStatus === 1
                ? "LAST OXYGEN REFILL COMPLETED; MAINTENANCE ENTRY RECORDED."
                : oxygenStatus === -1 ? "OXYGEN REFILL REFUSED — CHECK GROUND AND VALVE CONDITIONS."
                : "PARK, STOP ENGINES, SET BRAKE AND CLOSE BOTH SUPPLY / EMERGENCY VALVES.");
            for (const [device, label] of [["Chocks", "CHOCKS AND EXTINGUISHERS"],
                ["Gust_Locks", "GUST LOCKS"], ["Pitot_Covers", "PITOT COVERS"],
                ["Gear_Pins", "GEAR PINS"], ["Oil_Pans", "OIL DRIP PANS"],
                ["Oil_Cooler_Plug_1", "LEFT OIL COOLER PLUG"], ["Oil_Cooler_Plug_2", "RIGHT OIL COOLER PLUG"]]) {
                const action = this.safetyDevices[device];
                const variable = field => "L:Lovis_" + device + "_" + field;
                const receipt = this.readServiceNumber(variable("Receipt"));
                if (action.awaiting) {
                    if (Number.isSafeInteger(receipt) && receipt > action.awaiting.receipt) action.awaiting = null;
                    else if (Date.now() >= action.awaiting.expires) {
                        action.awaiting = null;
                        action.error = label + " REQUEST NOT CONFIRMED; CHECK AIRCRAFT STATUS. NO AUTOMATIC RETRY.";
                    }
                }
                const installed = this.readServiceNumber(device === "Chocks" ? "L:SWITCH_security" : variable("Installed"));
                const status = this.readServiceNumber(variable("Status"));
                const button = root.querySelector("#btn-safety-" + device);
                button.textContent = (installed === 1 ? "REMOVE " : "INSTALL ") + label;
                button.disabled = action.pending || !!action.awaiting ||
                    this.readServiceNumber("SIM ON GROUND") !== 1 ||
                    ![0, 1].includes(installed) || ![1, -1].includes(status);
                root.querySelector("#status-safety-" + device).textContent = action.error ||
                    (action.pending || action.awaiting ? "REQUEST SENT; WAITING FOR THE AIRCRAFT." :
                        status === 5 ? "STATUS FAILED; RELOAD THE AIRCRAFT." :
                        ![1, -1].includes(status) || ![0, 1].includes(installed) ? "STATUS NOT READY." :
                        status === -1 ? (device === "Oil_Pans" || device.startsWith("Oil_Cooler_Plug_")
                            ? "REFUSED: PARK, SET BRAKE AND STOP BOTH ENGINES."
                            : "REFUSED: REMOVE STOPPED ON GROUND; INSTALL PARKED, BRAKE SET, ENGINES STOPPED, GEAR DOWN.") :
                        label + (installed ? " INSTALLED." : " REMOVED."));
            }
            root.querySelector("#ramp-status").textContent = maintenance === "gauge"
                ? "PERSISTENCE GAUGE NOT READY — SERVICING UNAVAILABLE"
                : maintenance === "unavailable" ? "RAMP STATUS UNAVAILABLE — SERVICING LOCKED"
                : maintenance === "ready" ? "GROUND CREW READY — SELECT SERVICING ACTION"
                : "LOCKED IN FLIGHT (PARK ON GROUND, <50 RPM, BRAKE SET)";
            const washReady = this.inspectionReady();
            root.querySelector("#btn-wash-aircraft").disabled = !!this.washRequest || !washReady;
            root.querySelector("#wash-aircraft-status").textContent = this.washStatus ||
                (maintenance === "gauge" ? "WASH LOCKED: PERSISTENCE GAUGE NOT READY." :
                    !washReady ? "WASH LOCKED: PARK, SET BRAKE, STOP ENGINES AND UNPAUSE THE SIMULATOR." :
                    "COSMETIC WASH ONLY. DOES NOT SERVICE FLUIDS OR REPAIR LEAKS.");
            const preheatStatus = this.readServiceNumber("L:Lovis_Preheat_Status");
            const preheatProgress = this.readServiceNumber("L:Lovis_Preheat_Progress");
            const preheatRemaining = this.readServiceNumber("L:Lovis_Preheat_Remaining");
            const preheatReceipt = this.readServiceNumber("L:Lovis_Preheat_Receipt");
            const preheatConnected = this.readServiceNumber("L:Lovis_Preheat_Connected");
            if (this.preheatAwaiting) {
                if ((preheatStatus !== null && preheatStatus !== this.preheatAwaiting.previous) ||
                    (Number.isInteger(preheatReceipt) && preheatReceipt !== this.preheatAwaiting.receipt)) {
                    this.preheatAwaiting = null;
                } else if (Date.now() >= this.preheatAwaiting.expires) {
                    this.preheatAwaiting = null;
                    this.preheatRequestError = "PREHEAT REQUEST NOT CONFIRMED; CHECK AIRCRAFT STATUS.";
                }
            }
            const preheatButton = root.querySelector("#btn-preheat");
            const preheatActive = preheatConnected === 1;
            preheatButton.textContent = preheatActive ? "DISCONNECT ENGINE PREHEAT" : "REQUEST ENGINE PREHEAT";
            preheatButton.disabled = this.preheatRequestPending || !!this.preheatAwaiting || !Number.isInteger(preheatStatus) ||
                preheatStatus < 0 || preheatStatus > 5 || !Number.isInteger(preheatReceipt) ||
                preheatReceipt < 0 || (preheatConnected !== 0 && preheatConnected !== 1) ||
                (!preheatActive && !this.preheatReady());
            for (const mode of [1, 2, 3]) {
                const button = root.querySelector("#preheat-mode-" + mode);
                button.disabled = this.preheatRequestPending || !!this.preheatAwaiting || preheatActive;
                button.classList[this.preheatMode === mode ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", this.preheatMode === mode ? "true" : "false");
            }
            const remaining = preheatRemaining !== null && preheatRemaining >= 0
                ? Math.ceil(preheatRemaining) : null;
            const countdown = remaining === null ? "TIME UNAVAILABLE" : remaining === 0 ? "CONFIRMING TEMPERATURES"
                : Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0") + " REMAINING";
            root.querySelector("#preheat-status").textContent = this.preheatRequestError ||
                (this.preheatAwaiting ? "PREHEAT REQUEST SENT; WAITING FOR THE AIRCRAFT." : "") || ({
                0: "READY WHEN PARKED, BRAKED AND BOTH ENGINES ARE STOPPED.",
                1: "PREHEATING: " + (preheatProgress !== null && preheatProgress >= 0 && preheatProgress <= 100
                    ? Math.round(preheatProgress) + "%" : "PROGRESS UNAVAILABLE") + " | " + countdown +
                    " | DISCONNECT BEFORE START.",
                2: "HEAT MAINTAINED; DISCONNECT BEFORE ENGINE START.",
                3: "PREHEAT DISCONNECTED.",
                4: preheatActive ? "HEATING STOPPED; EQUIPMENT STILL CONNECTED. DISCONNECT BEFORE START." :
                    "PREHEAT UNAVAILABLE: PARK, SET BRAKE AND STOP BOTH ENGINES.",
                5: preheatActive ? "PREHEAT ERROR; EQUIPMENT STILL CONNECTED. DISCONNECT AND CHECK THE AIRCRAFT LOG." :
                    "PREHEAT ERROR; CHECK THE AIRCRAFT LOG."
            })[preheatStatus] || "PREHEAT STATUS UNAVAILABLE.";
            const temperature = name => {
                const value = this.readServiceNumber(name, "celsius");
                return value === null ? "N/A" : value.toFixed(0) + " C";
            };
            root.querySelector("#preheat-temperatures").textContent =
                "ENG 1 OIL / CHT: " + temperature("ENG OIL TEMPERATURE:1") + " / " +
                temperature("ENG CYLINDER HEAD TEMPERATURE:1") + " | ENG 2 OIL / CHT: " +
                temperature("ENG OIL TEMPERATURE:2") + " / " + temperature("ENG CYLINDER HEAD TEMPERATURE:2");
            const cartStatus = this.readServiceNumber("L:Lovis_Cart_Status");
            const cartMode = this.readServiceNumber("L:Lovis_Cart_Mode");
            const cartUnavailable = this.readServiceNumber("L:Lovis_Cart_Unavailable");
            const cartConnected = this.readServiceNumber("ELECTRICAL MASTER BATTERY:2", "bool");
            const cartReceipt = this.readServiceNumber("L:Lovis_Cart_Receipt");
            if (this.cartAwaiting) {
                if (cartStatus === 5 || (Number.isInteger(cartReceipt) && cartReceipt !== this.cartAwaiting.receipt))
                    this.cartAwaiting = null;
                else if (Date.now() >= this.cartAwaiting.expires) {
                    this.cartAwaiting = null;
                    this.cartRequestError = "CART SETTING NOT CONFIRMED; CHECK AIRCRAFT STATUS.";
                }
            }
            const cartReady = cartStatus === 1 && [0, 1, 2].includes(cartMode) &&
                [0, 1].includes(cartUnavailable) && [0, 1].includes(cartConnected) &&
                Number.isInteger(cartReceipt) && cartReceipt >= 0;
            for (const mode of [0, 1, 2]) {
                const button = root.querySelector("#cart-mode-" + mode);
                button.disabled = !cartReady || this.cartRequestPending || !!this.cartAwaiting;
                button.classList[cartReady && cartMode === mode ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", cartReady && cartMode === mode ? "true" : "false");
            }
            root.querySelector("#cart-status").textContent = this.cartRequestError ||
                (this.cartAwaiting ? "CART SETTING REQUEST SENT; WAITING FOR THE AIRCRAFT." : "") ||
                (cartStatus === 5 ? "CART SETTING ERROR; CHECK THE AIRCRAFT LOG AND RELOAD." :
                    !cartReady ? "CART SETTING INITIALIZING OR STATUS UNAVAILABLE." :
                    (cartConnected ? "CART CONNECTED. " : "") +
                    (cartUnavailable ? "NEW CART CONNECTION UNAVAILABLE." : "CART AVAILABLE FOR A NEW CONNECTION."));

            this.refreshActivePage();
            this.renderLog();
        }

        selectAvionicsSystem(system) {
            if (!avionicsSystems.some(([id]) => id === system))
                throw new Error("Unknown Avionics/AP system: " + system);
            this.avionicsSystem = system;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelectorAll(".lovis-avionics-btn").forEach(btn => {
                const selected = btn.dataset.system === system;
                btn.classList[selected ? "add" : "remove"]("active");
                btn.setAttribute("aria-pressed", selected ? "true" : "false");
            });
            this.selectDiagnosticsSystem("avionics");
        }

        selectDiagnosticsSystem(system) {
            if (!diagnosticSystems.some(([id]) => id === system))
                throw new Error("Unknown Diagnostics system: " + system);
            this.diagnosticsSystem = system;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelectorAll(".lovis-system-btn").forEach(btn => {
                const selected = btn.dataset.system === system;
                btn.classList[selected ? "add" : "remove"]("active");
                btn.setAttribute("aria-pressed", selected ? "true" : "false");
            });
            root.querySelector("#generator-test-preparation").hidden = system !== "electrical";
            root.querySelector("#avionics-subtabs").hidden = system !== "avionics";
            root.querySelector("#diagnostics-scroll").scrollTop = 0;
            if (this.diagnosticsOpen()) this.refreshDiagnostics();
        }

        refreshDiagnostics() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const available = typeof SimVar !== "undefined" && typeof SimVar.GetSimVarValue === "function";
            const read = (name, unit) => {
                if (!available) return null;
                try {
                    const value = readNativeSimVar(name, unit);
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
            const colored = (value, format, classify, tag, attributes = "") => {
                const text = format(value);
                const color = value === null ? "" : classify(value);
                const label = { "ink-ok": "Active or normal", "ink-warn": "Caution", "ink-red": "Warning" }[color];
                return color ? `<${tag}${attributes} class="${color}" aria-label="${label}: ${text}">${text}</${tag}>` : `<${tag}${attributes}>${text}</${tag}>`;
            };
            const source = (names, unit) => names.map(name =>
                (name.startsWith("L:Lovis_") || name.startsWith("L:1:Lovis_") ? "LOVIS" :
                    name.startsWith("L:") ? "MODEL LVAR" : "NATIVE") + ": " + name
            ).join("<br>") + "<br>Read unit: " + unit;
            const engine = (name, unit, format, classify = () => "") => ({
                values: [1, 2].map(index => colored(read(name(index), unit), format, classify, "td")),
                source: source([name(1), name(2)], unit)
            });
            const shared = (name, unit, format, classify = () => "") => ({
                values: [colored(read(name, unit), format, classify, "td", ' colspan="2"')],
                source: source([name], unit)
            });
            const sperryVacuumIndication = () => {
                if (read("L:Lovis_Sperry_Installed", "bool") === 1)
                    return shared("L:Lovis_Sperry_Vacuum", "inHg", value => number(value, 2, " inHg"));
                return {
                    values: ['<td colspan="2">NOT INSTALLED</td>'],
                    source: source(["L:Lovis_Sperry_Installed"], "bool; Retrofit Sperry removed, needle fixed at zero")
                };
            };
            const deicePressureIndication = () => {
                const switchState = read("STRUCTURAL DEICE SWITCH", "bool");
                let pressure = null;
                if (switchState === 0) {
                    pressure = 0;
                } else if (switchState === 1) {
                    const rpm1 = read("GENERAL ENG RPM:1", "rpm");
                    const rpm2 = read("GENERAL ENG RPM:2", "rpm");
                    if (rpm1 !== null && rpm2 !== null) {
                        const maxRpm = Math.max(rpm1, rpm2);
                        pressure = maxRpm > 600 ? Math.min(maxRpm / 26.5, 90) / 10 : 0;
                    }
                }
                return {
                    values: [colored(pressure, value => number(value, 1, " PSI"), () => "", "td", ' colspan="2"')],
                    source: source(["STRUCTURAL DEICE SWITCH", "GENERAL ENG RPM:1", "GENERAL ENG RPM:2"],
                        "bool / rpm; modeled steady gauge indication")
                };
            };
            const boostRows = () => [
                ["Boost switch", engine(i => "GENERAL ENG FUEL PUMP SWITCH:" + i, "bool", flag, active)],
                ["Native boost on", engine(i => "GENERAL ENG FUEL PUMP ON:" + i, "bool", flag, active)],
                ["Duckworks boost", engine(i => "L:Duckworks_Switch_Fuel_Pump_" + i, "number", flag, active)],
                ["Pump failure", engine(i => "L:Lovis_Fail_EngFPump" + i, "number", flag, failure)]
            ];
            const isolation = () => ({
                values: [1, 2].map(i => {
                    const status = this.generatorIsolation(i);
                    const color = status.startsWith("STOPPED") ? "ink-red" : status === "N/A" || status === "NOT INSTALLED" ? "" : "ink-warn";
                    return color ? `<td class="${color}">${status}</td>` : `<td>${status}</td>`;
                }),
                source: source([
                    "L:1:Lovis_Gen1_Isolation_Enabled", "L:1:Lovis_Gen1_Isolation_State",
                    "L:1:Lovis_Gen2_Isolation_Enabled", "L:1:Lovis_Gen2_Isolation_State"
                ], "number")
            });
            const cutIn = () => ({
                values: [1, 2].map(i => {
                    const enabled = read("L:1:Lovis_Gen" + i + "_Isolation_Enabled", "number");
                    if (enabled === 0) return "<td>NOT INSTALLED</td>";
                    if (enabled !== 1) return "<td>N/A</td>";
                    const value = read("L:1:Lovis_Gen" + i + "_CutIn_Latched", "bool");
                    return `<td>${flag(value)}</td>`;
                }),
                source: source([
                    "L:1:Lovis_Gen1_Isolation_Enabled", "L:1:Lovis_Gen1_CutIn_Latched",
                    "L:1:Lovis_Gen2_Isolation_Enabled", "L:1:Lovis_Gen2_CutIn_Latched"
                ], "number/bool")
            });
            const sperryRows = () => [
                ["Native suction", shared("SUCTION PRESSURE", "inHg", v => number(v, 2, " inHg"))],
                ["Sperry vacuum (gauge estimate)", sperryVacuumIndication()],
                ["Blue lever command", shared("L:HydPumpSelectorHandle", "bool", v =>
                    v === 1 ? "FORWARD / GYRO PILOT" : v === 0 ? "AFT / HYDRAULIC" : "N/A")],
                ["Blue lever travel", shared("L:Lovis_Sperry_Blue_Lever_Position", "number", v =>
                    read("L:Lovis_Sperry_Installed", "bool") === 1 ? number(v === null ? null : v * 100, 1, "%") : "NOT INSTALLED")],
                ["Red AP isolation", shared("L:Duckworks_Switch_AP_Emergency_Position", "bool", flag)],
                ["Panel AP valve", shared("L:APhydroValve", "bool", flag)],
                ["Sperry ready", shared("L:Lovis_Sperry_Ready", "bool", flag)],
                ["Sperry engaged", shared("L:Lovis_Sperry_Engaged", "bool", flag, active)],
                ["Sperry control status", shared("L:Lovis_Sperry_Status", "number", v =>
                    read("L:Lovis_Sperry_Installed", "bool") !== 1 ? "NOT INSTALLED" :
                    ({0:"LEVER AFT",2:"SUPPLY / GYRO NOT READY",3:"ALIGN FOLLOW-UP INDICES",
                        4:"RECYCLE LEVER",5:"ENGAGED (THREE SERVOS)",6:"INPUT BRIDGE NOT READY",
                        7:"OTHER AP ALREADY ON",8:"OTHER AP / RECYCLE LEVER",9:"CONTROLLER ERROR",
                        10:"ENGAGED / DG CAGED",11:"ENGAGED / ATTITUDE GYRO CAGED",
                        12:"DISABLE AUTO-RUDDER ASSIST",13:"LEVER MOVING FORWARD"})[v] || "N/A")],
                ["Sperry regulated oil (estimate)", shared("L:Lovis_Sperry_Oil_Psi", "psi", v =>
                    read("L:Lovis_Sperry_Installed", "bool") === 1 ? number(v, 1, " PSI") : "NOT INSTALLED")],
                ["Sperry gyro spin (modeled)", shared("L:Lovis_Sperry_Gyro_Spin", "number", v => number(v, 1, "%"))],
                ["Sperry input bridge", shared("L:Lovis_Sperry_Input_Ready", "bool", flag)],
                ...["Rudder", "Aileron", "Elevator"].map(axis => {
                    const prefix = "L:Lovis_Sperry_" + axis;
                    return ["Sperry " + axis.toLowerCase() + " servo", {
                        values:[`<td colspan="2">SPEED ${number(read(prefix + "_Speed", "number"), 2)} / 6; ` +
                            `INPUT ${number(read(prefix + "_Position", "number"), 1, "%")}; ` +
                            `FOLLOW-UP ${number(read(prefix + "_Followup", "degrees"), 1, " deg")}</td>`],
                        source:source([prefix + "_Speed", prefix + "_Position", prefix + "_Followup"],
                            "dial / modeled input percent / equivalent follow-up degrees")
                    }];
                })
            ];
            const groups = {
                engine: () => [
                ["RPM", engine(i => "GENERAL ENG RPM:" + i, "rpm", v => number(v, 0))],
                ["Native suction", shared("SUCTION PRESSURE", "inHg", v => number(v, 2, " inHg"))],
                ["Manifold pressure", engine(i => "RECIP ENG MANIFOLD PRESSURE:" + i, "inHg", v => number(v, 1, " inHg"))],
                ["Native CHT", engine(i => "ENG CYLINDER HEAD TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["CHT continuous reference", shared("L:Lovis_ContinuousChtLimit", "number",
                    v => v === 230 || v === 232 ? number(v, 0, " C") : "N/A")],
                ["CHT above continuous reference", engine(i => "L:Lovis_Eng" + i + "_HighCht_Seconds", "number",
                    v => number(v, 0, " s"), v => v > 0 ? "ink-warn" : "")],
                ["CHT takeoff reference", engine(i => "ENG CYLINDER HEAD TEMPERATURE:" + i, "celsius",
                    v => v === null ? "N/A" : v < 120 ? "BELOW 120 C" : v > 205 ? "ABOVE 205 C" : "120-205 C",
                    v => v < 120 || v > 205 ? "ink-warn" : "ink-ok")],
                ["CHT shutdown reference", engine(i => "ENG CYLINDER HEAD TEMPERATURE:" + i, "celsius",
                    v => v === null ? "N/A" : v >= 175 ? "COOL BELOW 175 C" : "BELOW 175 C",
                    v => v >= 175 ? "ink-warn" : "ink-ok")],
                ["Takeoff power exposure", engine(i => "L:Lovis_Eng" + i + "_TakeoffPower_Seconds", "number",
                    v => number(v, 0, " / 300 s"), v => v > 300 ? "ink-red" : v > 0 ? "ink-warn" : "")],
                ["Oil temperature", engine(i => "ENG OIL TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["Engine health", engine(i => "L:Lovis_Wear_Eng" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Propeller health", engine(i => "L:Lovis_Wear_Prop" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Combustion", engine(i => "GENERAL ENG COMBUSTION:" + i, "bool", flag, active)],
                ["Oil pressure", engine(i => "ENG OIL PRESSURE:" + i, "psi", v => number(v, 1, " PSI"))],
                ["Oil quantity", engine(i => "L:Lovis_Eng" + i + "_Oil_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Pan oil", engine(i => "L:Lovis_Parked_Pan" + i + "_Oil_Gal", "number", v => number(v * 128, 2, " oz"), quantity)],
                ["Pan fuel", engine(i => "L:Lovis_Parked_Pan" + i + "_Fuel_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Ground oil", engine(i => "L:Lovis_Parked_Ground" + i + "_Oil_Gal", "number", v => number(v * 128, 2, " oz"), quantity)],
                ["Ground nacelle fuel", engine(i => "L:Lovis_Parked_Ground" + i + "_Nacelle_Fuel_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Ground selector fuel", engine(i => "L:Lovis_Parked_Ground" + i + "_Selector_Fuel_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Ground cleanup result", engine(i => "L:Lovis_Fuel_Puddle_" + i + "_Clean_Status", "number",
                    v => v === 1 ? "ACCEPTED" : v === -1 ? "REFUSED" : v === 0 ? "NO REQUEST" : "INVALID",
                    v => v === -1 ? "ink-red" : "")],
                ["Pilot throttle", engine(i => "L:DUCKWORKS_THROTTLE" + i + "_SET", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                ["Native throttle", engine(i => "GENERAL ENG THROTTLE LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["High blower", engine(i => "L:C47_supercharger_eng" + i, "number", flag, active)],
                ["Carb ice", engine(i => "L:Lovis_Carb_Ice_" + i, "number", v => number(v, 1, "%"), carbIce)],
                ["Plug fouling", engine(i => "L:Lovis_Plug_Foul_" + i, "number", v => number(v, 1, "%"), fouling)],
                ...boostRows(),
                ["Propeller lever", engine(i => "GENERAL ENG PROPELLER LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["Native blade angle", engine(i => "PROP BETA:" + i, "radians", v => number(v, 3, " rad"))],
                ["Feather button", engine(i => "L:DC3_propfeather" + i, "bool", flag, active)],
                ["Native feather switch", engine(i => "PROP FEATHER SWITCH:" + i, "bool", flag, active)],
                ["Native feathered", engine(i => "PROP FEATHERED:" + i, "bool", flag, active)],
                ["Engine failure", engine(i => "L:Lovis_Fail_Eng" + i, "number", flag, failure)],
                ["Fire", engine(i => "L:Lovis_Fire_Eng" + i, "number", flag, failure)],
                ["Native failure", engine(i => "ENG FAILED:" + i, "bool", flag, failure)],
                ["LoVis owns failure", engine(i => "L:Lovis_Eng" + i + "_Failure_Owned", "number", flag, v => v === 1 ? "ink-warn" : "")],
                ["Logged fault bits", engine(i => "L:Lovis_Fault_Eng" + i, "number", v => number(v, 0), faultBits)],
                ["Magneto fault (1 L, 2 R, 3 both)", engine(i => "L:Lovis_Eng" + i + "_Mag_Fault", "number", v => number(v, 0), v => v > 0 ? "ink-red" : "")],
                ["Governor runaway", engine(i => "L:Lovis_Eng" + i + "_Governor_Runaway", "number", flag, failure)],
                ["Fuel leak (12 GPH from selected tank)", engine(i => "L:Lovis_Eng" + i + "_Fuel_Leak", "number", flag, failure)],
                ["Oil-cooler congealing (modeled)", engine(i => "L:Lovis_Eng" + i + "_Oil_Congeal", "number", v => number(v, 1, "%"), carbIce)],
                ["Induction ice (modeled)", engine(i => "L:Lovis_Eng" + i + "_Intake_Ice", "number", v => number(v, 1, "%"), carbIce)],
                ["Strainer fuel ice (modeled)", engine(i => "L:Lovis_Eng" + i + "_Fuel_Ice", "number", v => number(v, 1, "%"), carbIce)],
                ["Ice power factor (gated)", engine(i => "L:Lovis_Eng" + i + "_Power_Factor", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                ["Low-CHT descent time", engine(i => "L:Lovis_Eng" + i + "_LowCht_Seconds", "number", v => number(v, 0, " s"))],
                ["Overheat counter", engine(i => "L:eng" + i + "failcount", "number", v => number(v, 0), counter)]
                ],
                sperry: sperryRows,
                weight: () => [
                    ["Loaded maximum gross", shared("MAX GROSS WEIGHT", "pounds", v => number(v, 0, " lb"))],
                    ["Current gross weight", shared("TOTAL WEIGHT", "pounds", v => number(v, 0, " lb"))]
                ],
                electrical: () => [
                    ["SHIP master", shared("ELECTRICAL MASTER BATTERY:Main_Battery", "bool", flag, active)],
                    ["CART master", shared("ELECTRICAL MASTER BATTERY:Battery_Cart", "bool", flag, active)],
                    ["External power available", shared("EXTERNAL POWER AVAILABLE:External_Power", "bool", flag, active)],
                    ["External power ON", shared("EXTERNAL POWER ON:External_Power", "bool", flag, active)],
                    ["Native main bus", shared("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts", v => number(v, 2, " V"))],
                    ["LoVis bus voltage", shared("L:Lovis_Calc_Bus_Volts", "number", v => number(v, 2, " V"))],
                    ["Brightness factor", shared("L:Lovis_Bus_Brightness_Factor", "number", v => number(v, 3))],
                    ["Native SHIP battery load", shared("ELECTRICAL BATTERY LOAD:Main_Battery", "amperes", v => number(v, 2, " A"))],
                    ["LoVis SHIP battery charge (native)", shared("L:Lovis_Battery_Charge_Pct", "number", v => number(v, 2, "%"))],
                    ["SHIP battery temperature (modeled)", shared("L:Lovis_Ship_Battery_Temp_C", "number", v => number(v, 1, " C"))],
                    ["SHIP electrolyte freeze point", shared("L:Lovis_Ship_Battery_Freeze_C", "number", v => number(v, 1, " C"))],
                    ["SHIP battery frozen damage", shared("L:Lovis_Ship_Battery_Frozen", "number", flag, failure)],
                    ["Electrical fire / smoke", shared("L:Lovis_Elec_Fire", "number", flag, failure)],
                    ["Generator master", engine(i => "GENERAL ENG MASTER ALTERNATOR:" + i, "bool", flag, active)],
                    ["Generator switch position", engine(i => "L:DUCKWORKS_SWITCH_DC_GEN" + i + "_Position", "number", v => number(v, 0))],
                    ["Generator RPM", engine(i => "GENERAL ENG RPM:" + i, "rpm", v => number(v, 0))],
                    ["Generator switch", engine(i => "ELECTRICAL GENERATOR SWITCH:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "bool", flag, active)],
                    ["Generator active", engine(i => "ELECTRICAL GENERATOR ACTIVE:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "bool", flag, active)],
                    ["Generator output current", engine(i => "ELECTRICAL GENERATOR AMPS:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "amperes", v => number(v, 2, " A"))],
                    ["Generator output voltage", engine(i => "ELECTRICAL GENERATOR VOLTAGE:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "volts", v => number(v, 2, " V"))],
                    ["Generator line connected", engine(i => "LINE CONNECTION ON:" + (i === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line"), "bool", flag)],
                    ["LoVis Online diagnostic", engine(i => "L:Lovis_Gen" + i + "_Online", "bool", flag)],
                    ["Generator isolation", isolation()],
                    ["Cut-in latch", cutIn()],
                    ["Generator health", engine(i => "L:Lovis_Wear_Gen" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                    ["Generator failure", engine(i => "L:Lovis_Fail_Gen" + i, "bool", flag, failure)],
                    ["Regulator fault flag", engine(i => "L:Lovis_Fail_GenReg" + i, "bool", flag, failure)],
                    ["Relay trip demand", engine(i => "L:Lovis_Gen" + i + "_Relay_Tripped", "bool", flag, v => v === 1 ? "ink-warn" : "")],
                    ["Nav lights", shared("LIGHT NAV ON", "bool", flag, active)],
                    ["Beacon lights", shared("LIGHT BEACON ON", "bool", flag, active)],
                    ["Landing lights", shared("LIGHT LANDING ON", "bool", flag, active)],
                    ["Avionics master", shared("AVIONICS MASTER SWITCH", "bool", flag, active)],
                    ["Avionics circuit power", shared("CIRCUIT ON:Avionics_1", "bool", flag, active)],
                    ["Pitot heater FWD switch", shared("PITOT HEAT", "bool", flag, active)],
                    ["Pitot heater FWD circuit power", shared("CIRCUIT ON:Pitot_Heat", "bool", flag, active)],
                    ["Pitot heater AFT switch", shared("L:Lovis_Pitot_Heat_Aft", "bool", flag, active)],
                    ["Pitot heater AFT circuit power", shared("CIRCUIT ON:Pitot_Heat_Aft", "bool", flag, active)]
                ],
                hydraulic: () => [
                    ["Legacy engine pressure", engine(i => "ENG HYDRAULIC PRESSURE:" + i, "psi", v => number(v, 1, " PSI"))],
                    ["Modular system pressure", shared("L:Lovis_Hyd_System_Pressure_Psi", "number", v => number(v, 1, " PSI"))],
                    ["Modular reservoir", shared("L:Lovis_Hyd_Reservoir_Pct", "number", v => number(v, 2, "%"))],
                    ["Estimated sight level", shared("L:Lovis_Hyd_Effective_Quarts", "number", v => number(v, 2, " QT"))],
                    ["Scaled pressure / 125", shared("L:hydpumpcount", "number", v => number(v, 3))],
                    ["Scaled pressure / 30", shared("L:totalhydraulicpress", "number", v => number(v, 3))],
                    ["Hydraulic readiness", shared("L:hydsystem_check", "number", flag)],
                    ["LoVis fluid reserve", shared("L:Lovis_Hyd_Fluid_Pct", "number", v => number(v, 2, "%"))],
                    ["Shutoff valve code", shared("L:HydShutOffValve", "bool", v => number(v, 0))],
                    ["Pump selector code", shared("L:HydPumpSelectorHandle", "bool", v => number(v, 0))],
                    ["Flap handle code", shared("L:FlapHandle", "number", v => number(v, 0))],
                    ["Combustion handoff", shared("L:combustionachieved", "bool", flag)],
                    ["Flap handoff initialized", shared("L:init_flap", "bool", flag)],
                    ["Manual flap cache", shared("L:flap_noncombustioncheck", "number", v => number(v, 2, "%"))],
                    ["Manual left flap", shared("L:Leftflapnoncombust", "number", v => number(v, 2, "%"))],
                    ["Manual right flap", shared("L:rightflapnoncombust", "number", v => number(v, 2, "%"))],
                    ["Native left flap", shared("TRAILING EDGE FLAPS LEFT PERCENT", "percent", v => number(v, 2, "%"))],
                    ["Native right flap", shared("TRAILING EDGE FLAPS RIGHT PERCENT", "percent", v => number(v, 2, "%"))],
                    ["Cowl lever code", engine(i => "L:DC3_lever_cowl_flaps" + (i - 1), "number", v => number(v, 0))],
                    ["Cowl target code", engine(i => "L:Duckworks_Cowl_Position_" + i, "number", v => number(v, 0))],
                    ["Engine pump failed", engine(i => "L:Lovis_Hyd_Pump" + i + "_Failed", "number", flag, failure)],
                    ["Pump delivery valve", engine(i => "HYDRAULIC VALVE POS:EnginePump" + i + "DeliveryValve", "percent over 100", v => number(v === null ? null : v * 100, 0, "%"))],
                    ["Brake temperature (modeled)", {
                        values: ["L:Lovis_BrakeL_Temp_C", "L:Lovis_BrakeR_Temp_C"].map(name => colored(read(name, "number"), v => number(v, 0, " C"), v => v > 450 ? "ink-red" : v > 250 ? "ink-warn" : "", "td")),
                        source: source(["L:Lovis_BrakeL_Temp_C", "L:Lovis_BrakeR_Temp_C"], "number")
                    }],
                    ["Brake fade", {
                        values: ["L:Lovis_BrakeL_Fade", "L:Lovis_BrakeR_Fade"].map(name => colored(read(name, "number"), flag, failure, "td")),
                        source: source(["L:Lovis_BrakeL_Fade", "L:Lovis_BrakeR_Fade"], "number")
                    }]
                ],
                fuel: () => [
                    ["Pilot mixture", engine(i => "L:DUCKWORKS_MIXTURE" + i + "_SET", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Native selector code", engine(i => "FUEL TANK SELECTOR:" + i, "number", v => number(v, 0))],
                    ["Cockpit selector code", {
                        values: ["L:LeftFuelSelector", "L:RightFuelSelector"].map(name => colored(read(name, "number"), v => number(v, 0), () => "", "td")),
                        source: source(["L:LeftFuelSelector", "L:RightFuelSelector"], "number")
                    }],
                    ...boostRows()
                ],
                avionics: () => [
                    ["Avionics master", shared("AVIONICS MASTER SWITCH", "bool", flag, active)],
                    ["Avionics circuit power", shared("CIRCUIT ON:Avionics_1", "bool", flag, active)],
                    ["Native main bus", shared("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts", v => number(v, 2, " V"))],
                    ["Radio height", shared("RADIO HEIGHT", "feet", v => number(v, 1, " ft"))],
                    ["Decision height", shared("DECISION HEIGHT", "feet", v => number(v, 1, " ft"))],
                    ["Altitude above ground", shared("PLANE ALT ABOVE GROUND", "feet", v => number(v, 1, " ft"))]
                ],
                icing: () => [
                    ["Ambient temperature", shared("AMBIENT TEMPERATURE", "Celsius", v => number(v, 1, " C"))],
                    ["Humidity (estimated from cloud/precip/visibility)", shared("L:Lovis_Humidity_Est", "number", v => number(v, 0, "%"))],
                    ["Exterior preheater connected", shared("L:Lovis_Preheat_Connected", "bool", flag)],
                    ["SHIP cold voltage drop", shared("L:Lovis_Cold_Ship_Battery_Drop", "volts", v => number(v, 2, " V"))],
                    ["Hydraulic fluid temperature (modeled)", shared("L:Lovis_Hyd_Fluid_Temp_C", "number", v => number(v, 1, " C"))],
                    ["Cold-fluid restriction command", shared("L:Lovis_Hyd_Cold_Flow_Factor", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Native cold-fluid valve opening", shared("HYDRAULIC VALVE POS:ColdFluidRestriction", "percent over 100", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["C-47 cabin heat", shared("L:Lovis_CabinHeat_Enabled", "bool", v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : flag(v))],
                    ["Both heat mixing controls", shared("L:Lovis_CabinHeat_Mix_Pct", "number", v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : number(v, 0, "%"))],
                    ["Both heat spill valves", shared("L:Lovis_CabinHeat_Spill", "bool", v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : v === 1 ? "OPEN" : v === 0 ? "CLOSED" : "N/A")],
                    ["Cabin / cockpit temperature (modeled)", engine(i => "L:Lovis_Heat" + i + "_Room_C", "number", v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : number(v, 1, " C"))],
                    ["Left / right hot-air duct (modeled)", engine(i => "L:Lovis_Heat" + i + "_Duct_C", "number", v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : number(v, 1, " C"))],
                    ["Left / right heat warning", engine(i => "L:Lovis_Heat" + i + "_Warning", "bool", flag, active)],
                    ["Left / right heat lamp test", engine(i => "L:Lovis_Heat" + i + "_Test", "bool", flag, active)],
                    ["Left / right heat lamp display", engine(i => "L:Lovis_Heat" + i + "_Lamp", "bool", flag, active)],
                    ["MP line moisture (modeled)", engine(i => "L:1:Lovis_MP" + i + "_Moisture", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["MP line blockage (modeled)", engine(i => "L:1:Lovis_MP" + i + "_Frozen", "bool", v => v === 1 ? "FROZEN" : v === 0 ? "CLEAR" : "N/A", active)],
                    ["Sensed manifold pressure", engine(i => "L:1:Lovis_MP" + i + "_Sensed", "number", v => number(v, 2, " inHg"))],
                    ["De-icer boot valve", shared("STRUCTURAL DEICE SWITCH", "bool", flag, active)],
                    ["De-icer pressure (steady gauge estimate)", deicePressureIndication()],
                    ["Windshield de-ice switch", shared("WINDSHIELD DEICE SWITCH", "bool", flag, active)],
                    ["Propeller de-ice switch", shared("PROP DEICE SWITCH:1", "bool", flag, active)],
                    ["Prop de-ice circuit power", shared("CIRCUIT ON:Prop_Deice", "bool", flag, active)],
                    ["LoVis carb ice", engine(i => "L:Lovis_Carb_Ice_" + i, "number", v => number(v, 2, "%"), carbIce)],
                    ["Induction ice (modeled)", engine(i => "L:Lovis_Eng" + i + "_Intake_Ice", "number", v => number(v, 1, "%"), carbIce)],
                    ["Strainer fuel ice (modeled)", engine(i => "L:Lovis_Eng" + i + "_Fuel_Ice", "number", v => number(v, 1, "%"), carbIce)],
                    ["Oil-cooler congealing (modeled)", engine(i => "L:Lovis_Eng" + i + "_Oil_Congeal", "number", v => number(v, 1, "%"), carbIce)],
                    ["Airframe frost / snow (modeled)", shared("L:Lovis_Airframe_Frost", "number", v => number(v, 1, "%"), carbIce)],
                    ["Native structural ice", shared("STRUCTURAL ICE PCT", "percent over 100", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Pitot heater FWD switch", shared("PITOT HEAT", "bool", flag, active)],
                    ["Pitot heater FWD circuit power", shared("CIRCUIT ON:Pitot_Heat", "bool", flag, active)],
                    ["FWD pitot ice (native, pilot ASI)", shared("PITOT ICE PCT", "percent", v => number(v, 1, "%"))],
                    ["Pitot heater AFT switch", shared("L:Lovis_Pitot_Heat_Aft", "bool", flag, active)],
                    ["Pitot heater AFT circuit power", shared("CIRCUIT ON:Pitot_Heat_Aft", "bool", flag, active)],
                    ["AFT pitot ice (modeled, copilot ASI)", shared("L:Lovis_Pitot_Aft_Ice", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Pilot / copilot ASI", {
                        values: [colored(read("L:Lovis_Pitot_Covers_Installed", "number") === 1 ? 0 : read("AIRSPEED INDICATED", "mph"), v => number(v, 0, " MPH"), () => "", "td"),
                            colored(read("L:Lovis_ASI_Copilot_mph", "number"), v => number(v, 0, " MPH"), () => "", "td")],
                        source: "Pilot: native IAS, masked by pitot covers; copilot: modeled AFT ASI."
                    }],
                    ["On ground", shared("SIM ON GROUND", "bool", flag)]
                ],
                oxygen: () => {
                    const fitted = v => read("L:Lovis_Airframe_Civil", "bool") === 1 ? "NOT FITTED" : v;
                    return [
                        ["Pilot / copilot supply cylinders", {values: ["1 G-1", "4 G-1"].map(v => "<td>" + fitted(v) + "</td>"), source: "C-47B low-pressure crew installation"}],
                        ["Pilot / copilot mask", engine(i => "L:Lovis_Oxy" + i + "_Mask", "bool", v => fitted(v === 1 ? "ON" : v === 0 ? "OFF" : "N/A"))],
                        ["Pilot / copilot supply valve", engine(i => "L:Lovis_Oxy" + i + "_Valve", "bool", v => fitted(v === 1 ? "OPEN" : v === 0 ? "CLOSED" : "N/A"))],
                        ["Pilot / copilot AUTO-MIX", engine(i => "L:Lovis_Oxy" + i + "_AutoMix", "bool", v => fitted(v === 1 ? "AUTO" : v === 0 ? "PURE / DEMAND" : "N/A"))],
                        ["Emergency continuous flow", engine(i => "L:Lovis_Oxy" + i + "_Emergency", "bool", v => fitted(v === 1 ? "OPEN" : v === 0 ? "CLOSED" : "N/A"), active)],
                        ["Bank pressure (modeled)", engine(i => "L:Lovis_Oxy" + i + "_Pressure_Psi", "number", v => fitted(number(v, 1, " PSI")))],
                        ["Supply-line pressure (modeled)", engine(i => "L:Lovis_Oxy" + i + "_Line_Psi", "number", v => fitted(number(v, 1, " PSI")))],
                        ["Usable oxygen remaining", engine(i => "L:Lovis_Oxy" + i + "_Quantity_Pct", "number", v => fitted(number(v, 2, "%")))],
                        ["Average oxygen demand (modeled)", engine(i => "L:Lovis_Oxy" + i + "_Flow_Lpm", "number", v => fitted(number(v, 3, " L/MIN")))],
                        ["Regulator ready / mask connected", engine(i => "L:Lovis_Oxy" + i + "_Available", "bool", v => fitted(flag(v)))],
                        ["Breathing-flow pulse (modeled)", engine(i => "L:Lovis_Oxy" + i + "_Breathing", "bool", v => fitted(flag(v)))],
                        ["Supply below 100 PSI", engine(i => "L:Lovis_Oxy" + i + "_LowSupply", "bool", v => fitted(flag(v)), active)],
                        ["Troop masks supplied (copilot bank)", shared("L:Lovis_Oxy_Troops_Supplied", "number", v => fitted(number(v, 0)))],
                        ["Troop oxygen demand (modeled)", shared("L:Lovis_Oxy_Troop_Flow_Lpm", "number", v => fitted(number(v, 2, " L/MIN")))],
                        ["Pressure altitude", shared("PRESSURE ALTITUDE", "feet", v => number(v, 0, " ft"))]
                    ];
                }
            };
            const selectedSystem = this.diagnosticsSystem === "avionics" ? this.avionicsSystem : this.diagnosticsSystem;
            root.querySelector("#diagnostics-column-one").textContent = selectedSystem === "oxygen" ? "PILOT / SHARED" : "LEFT";
            root.querySelector("#diagnostics-column-two").textContent = selectedSystem === "oxygen" ? "COPILOT" : "RIGHT";
            const rows = groups[selectedSystem]();
            const system = diagnosticSystems.find(([id]) => id === this.diagnosticsSystem);
            root.querySelector("#diagnostics-title").textContent = "LIVE " + (selectedSystem === "sperry" ? "SPERRY" : system[1]) + " DIAGNOSTICS - READ ONLY";
            root.querySelector("#diagnostics-notes").textContent = selectedSystem === "sperry" ? sperryNotes : system[2];
            const ready = read("L:Lovis_Persistence_Ready", "number");
            const owner = ready === 2 ? "ACTIVE (2)" : ready === -2 ? "STOPPED (-2)" :
                ready === 0 ? "WAITING (0)" : ready === null ? "N/A" : "CODE " + number(ready, 0);
            root.querySelector("#diagnostics-status").textContent = available
                ? "READ ONLY | OWNER: " + owner + " | 0.5 s UPDATES. PAUSE MAY HOLD VALUES; NON-ACTIVE OWNER: MODEL/LOVIS MAY BE STALE."
                : "READ ONLY — SIMVAR API UNAVAILABLE; READINGS CANNOT BE VERIFIED.";
            root.querySelector("#diagnostics-power").innerHTML =
                "BATTERY: " + colored(read("ELECTRICAL MASTER BATTERY:Main_Battery", "bool"), flag, active, "span") +
                "  |  CHARGE: " + colored(read("L:Lovis_Battery_Charge_Pct", "number"), v => number(v, 1, "%"),
                    v => percent(v) ? this.cls(v, 60, 35) : "", "span") +
                "  |  MAIN BUS: " + number(read("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts"), 1, " V");
            root.querySelector("#diagnostics-body").innerHTML = rows.map(([label, reading]) =>
                `<tr><td>${label}</td>${reading.values.join("")}<td class="lovis-diag-source">${reading.source}</td></tr>`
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
                    const stamped = /^(H[0-9.]+ C[0-9]+) (\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}\.\d{3}Z (.*)$/.exec(r);
                    const parts = r.split(" ");
                    const meta = stamped ? stamped[1] : parts.slice(0, 2).join(" ");
                    const desc = stamped ? stamped[7] : parts.slice(2).join(" ");
                    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
                    const timestamp = stamped
                        ? `${Number(stamped[4])} ${months[Number(stamped[3]) - 1]} ${stamped[2]}<br>${stamped[5]}${stamped[6]}Z`
                        : "TIME UNKNOWN";
                    const isMx = desc.includes("INSP") || desc.includes("OVERHAUL") || desc.includes("SVC");
                    const isFlt = desc.includes("FLT");
                    const cls = isMx ? "ink-ok" : (isFlt ? "" : "ink-red");
                    const sign = isMx ? "A&P MECH #41" : (isFlt ? "PIC LOGGED" : "OPEN SQUAWK");
                    return `<tr><td><div class="lovis-log-time">${timestamp}</div>${meta}</td><td class="${cls}">${desc}</td><td>${sign}</td></tr>`;
                }).join("")
                : `<tr><td colspan="3">NO LOGBOOK ENTRIES IN THIS CATEGORY</td></tr>`;
        }
        render() {
            const h = sdk.FSComponent.buildComponent;
            return h("div", { ref: this.rootRef, class: "lovis-efb-cover" },
                h("div", { class: "lovis-parchment" },
                    h("div", { class: "lovis-hdr" },
                        h("div", { class: "lovis-code" }, "AVIATION RECORD \u2022 LOVIS SIMULATION"),
                        h("div", { class: "lovis-title" }, "AIRCRAFT FLIGHT & MAINTENANCE RECORD"),
                        h("div", { id: "airframe-identity", class: "lovis-sub" }, "AIRCRAFT TYPE UNAVAILABLE"),
                        h("div", { id: "livery-identity", class: "lovis-sub" }, "AIRCRAFT: UNAVAILABLE")
                    ),
                    h("div", { class: "lovis-meta" },
                        h("div", null, "ENG 1 HOBBS: ", h("span", { id: "val-hb1" }, "0.0"), " HRS"),
                        h("div", null, "ENG 2 HOBBS: ", h("span", { id: "val-hb2" }, "0.0"), " HRS"),
                        h("div", null, "LANDINGS: ", h("span", { id: "val-cyc" }, "0")),
                        h("div", null, "NEXT INSP: ", h("span", { id: "val-due" }, "N/A"), " HRS")
                    ),
                    h("div", { class: "lovis-tabs" },
                        h("button", { class: "lovis-tab-btn active", "data-tab": "tab-service" }, "I. PRE-FLIGHT"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-flight" }, "II. FLIGHT"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-shop" }, "III. SHOP OVERHAUL"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-log" }, "IV. CONTINUOUS LOG"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-settings" }, "V. SETTINGS")
                    ),
                    h("div", { id: "tab-service", class: "lovis-pane active" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Pre-flight pages" },
                            h("button", { id: "service-servicing", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "LINE SERVICING"),
                            h("button", { id: "planning-balance", class: "lovis-preheat-mode", "aria-pressed": "false" }, "WEIGHT / BALANCE")
                        ),
                        h("div", { id: "service-servicing-page", class: "lovis-planning-page" },
                        h("div", { class: "lovis-sec-hdr" }, "FLUID QUANTITIES & ELECTRICAL RESERVE"),
                        h("div", { class: "lovis-note" }, "READINGS MAY NOT BE INITIALIZED IMMEDIATELY AFTER LOADING."),
                        h("div", { class: "lovis-note" }, "HYD SERVICE REPLENISHES THE MAINTENANCE RESERVE, NOT THE NATIVE RESERVOIR."),
                        h("div", { class: "lovis-grid", id: "fluids-grid" }),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "SAVED PARKING LOCATION"),
                            h("div", { id: "parking-destination", class: "lovis-note" }),
                            h("div", { class: "lovis-service-actions" },
                                h("button", { id: "btn-parking-return", class: "lovis-stamp-btn" }, "RETURN TO SAVED PARKING"),
                                h("button", { id: "btn-parking-cancel", class: "lovis-stamp-btn", hidden: true }, "CANCEL")),
                            h("div", { id: "parking-status", class: "lovis-note", role: "status", "aria-live": "polite" })),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { id: "ramp-status", class: "lovis-note" }, "PARK ON GROUND (<50 RPM, BRAKE SET) FOR RAMP WORK"),
                            h("div", { class: "lovis-service-actions" },
                                h("button", { id: "btn-service", class: "lovis-stamp-btn" }, "REPLENISH OIL, MAINT HYD & BATTERY"),
                                h("button", { id: "btn-wash-aircraft", class: "lovis-stamp-btn" }, "WASH AIRCRAFT")),
                            h("div", { id: "wash-aircraft-status", class: "lovis-note" }),
                            h("div", { class: "lovis-sec-hdr" }, "REMOVE SAFETY DEVICES"),
                            h("div", { class: "lovis-note" }, "REMOVE BEFORE FLIGHT. CHOCKS AND GROUND EXTINGUISHERS ARE A COMBINED SET. SAFETY DEVICES CANNOT BE REMOVED AIRBORNE."),
                            h("div", { class: "lovis-note" }, "OIL COOLER PLUGS: PARK, SET BRAKE AND STOP BOTH ENGINES TO INSTALL OR REMOVE. LEFT / RIGHT ARE INDEPENDENT. LEAVING ONE INSTALLED CAN OVERHEAT THAT ENGINE'S OIL."),
                            h("div", { class: "lovis-safety-devices" },
                                ...[["Chocks", "CHOCKS AND EXTINGUISHERS"],
                                    ["Gust_Locks", "GUST LOCKS"], ["Pitot_Covers", "PITOT COVERS"],
                                    ["Gear_Pins", "GEAR PINS"], ["Oil_Pans", "OIL DRIP PANS"],
                                    ["Oil_Cooler_Plug_1", "LEFT OIL COOLER PLUG"], ["Oil_Cooler_Plug_2", "RIGHT OIL COOLER PLUG"]].map(([device, label]) =>
                                    h("div", { class: "lovis-safety-device" },
                                        h("div", { id: "status-safety-" + device, class: "lovis-note" }),
                                        h("button", { id: "btn-safety-" + device, class: "lovis-stamp-btn" },
                                            "REMOVE " + label))))
                        ),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "TIRES, AIR CHARGE, FUEL SAMPLES & CONSUMABLES"),
                            h("div", { class: "lovis-note" }, "PERSISTENT BOOKKEEPING ESTIMATES ONLY. NO NEW FAILURE EFFECTS OR CHANGES TO NATIVE TIRE, FUEL, HYDRAULIC OR DE-ICING OPERATION."),
                            h("div", { class: "lovis-grid", id: "supplies-grid" }),
                            h("div", { class: "lovis-item-picker", role: "group", "aria-label": "Supply or tire selection" },
                                h("button", { id: "btn-supply-prev", class: "lovis-stamp-btn" }, "PREVIOUS ITEM"),
                                h("button", { id: "btn-supply-next", class: "lovis-stamp-btn" }, "NEXT ITEM")
                            ),
                            h("div", { id: "service-item", class: "lovis-selected-item", role: "status", "aria-live": "polite" }),
                            h("div", { class: "lovis-note" }, "SELECT AN ITEM, THEN SERVICE IT (SECOND CLICK CONFIRMS). FUEL DRAINING CLEARS ONLY THE SELECTED SUMP OR STRAINER; NATIVE FUEL QUANTITY IS UNCHANGED."),
                            h("div", { class: "lovis-note" }, "AIR PRECHARGE IS SEPARATE FROM FLUID AND NATIVE ACCUMULATOR PRESSURE. ALCOHOL REFILL: RELATED DE-ICE OFF. ELECTROLYTE TOP-UP: SHIP/CART POWER OFF; DOES NOT CHARGE BATTERY."),
                            h("div", { id: "supply-work-status", class: "lovis-note" }),
                            h("button", { id: "btn-supply-service", class: "lovis-stamp-btn" }, "SERVICE SELECTED ITEM")
                        ),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "C-47 CREW OXYGEN"),
                            h("div", { class: "lovis-grid", id: "oxygen-grid" }),
                            h("div", { class: "lovis-note" }, "BANK QUANTITIES ARE SAVED PER AIRFRAME. REFILL IS SEPARATE FROM OIL/BATTERY SERVICE."),
                            h("div", { id: "oxygen-service-status", class: "lovis-note" }),
                            h("button", { id: "btn-oxygen", class: "lovis-stamp-btn" }, "REFILL BOTH CREW OXYGEN BANKS")
                        ),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "COLD WEATHER OPS"),
                            h("div", { id: "coldsoak-status", class: "lovis-note" }, "COLD-SOAK STATUS UNAVAILABLE."),
                            h("div", { class: "lovis-sub-hdr" }, "ENGINE PREHEAT"),
                            h("div", { class: "lovis-note" }, "EXTERNAL HEAT TO 30 C; ALREADY WARM ENGINES ARE NOT COOLED."),
                            h("div", { class: "lovis-note" }, "30 C IS A SERVICE TARGET, NOT A VERIFIED STARTING MINIMUM."),
                            h("div", { class: "lovis-note" }, "DISCONNECT BEFORE STARTING; NO STARTER INTERLOCK IS PROVIDED."),
                            h("div", { class: "lovis-preheat-controls" },
                                h("div", { class: "lovis-preheat-modes", role: "group", "aria-label": "Preheat service speed" },
                                    h("button", { id: "preheat-mode-1", class: "lovis-preheat-mode", "aria-pressed": "false" }, "IMMEDIATE"),
                                    h("button", { id: "preheat-mode-2", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "ACCELERATED (5 MIN)"),
                                    h("button", { id: "preheat-mode-3", class: "lovis-preheat-mode", "aria-pressed": "false" }, "NORMAL (15 MIN)")
                                ),
                                h("button", { id: "btn-preheat", class: "lovis-stamp-btn" }, "REQUEST ENGINE PREHEAT")
                            ),
                            h("div", { id: "preheat-status", class: "lovis-note" }, "PREHEAT STATUS UNAVAILABLE."),
                            h("div", { id: "preheat-temperatures", class: "lovis-note" }, "ENGINE TEMPERATURES UNAVAILABLE."),
                            h("div", { class: "lovis-sub-hdr" }, "AIRFRAME FROST / SNOW"),
                            h("div", { class: "lovis-note" }, "CLEARS THE MODELED FROST / SNOW ONLY, WITH 30 MIN HOLDOVER BEFORE IT CAN BUILD AGAIN; NATIVE MSFS WING AND WINDSHIELD ICE IS NOT REMOVED. ALSO ENDS THE COLD-SOAK SETTLING WINDOW."),
                            h("div", { id: "native-ice-status", class: "lovis-note" }, "MSFS STRUCTURAL ICE UNAVAILABLE."),
                            h("div", { id: "frost-status", class: "lovis-note" }, "FROST STATUS UNAVAILABLE."),
                            h("button", { id: "btn-frost", class: "lovis-stamp-btn" }, "DE-ICE / BRUSH OFF AIRFRAME")
                        )
                        ),
                        h("div", { id: "planning-balance-page", class: "lovis-planning-page", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "WEIGHT / BALANCE WHAT-IF"),
                            h("div", { class: "lovis-note" }, "BLANK FIELDS FOLLOW THE LIVE LOAD. ENTRIES ARE PLANNED TOTALS UNTIL APPLY IS PRESSED. APPLY REQUIRES PARKING BRAKE, STOPPED ENGINES AND GROUND; IT CHANGES SIMULATOR LOADING."),
                            h("div", { class: "lovis-note" }, "PROJECTED CG USES LIVE CG, CONFIGURED STATION ARMS AND AN ASSUMED 11.508 FT REFERENCE CHORD. THE SIMULATOR CHORD/DATUM MAPPING IS UNVERIFIED; NOT AN APPROVED LOADING ENVELOPE."),
                            h("div", { id: "plan-cabin", class: "lovis-note" }, "CABIN MODEL UNAVAILABLE."),
                            h("div", { id: "balance-live", class: "lovis-note" }, "LIVE WEIGHT OR CG UNAVAILABLE."),
                            h("div", { id: "plan-diagram", hidden: true },
                                h("div", { class: "lovis-sec-hdr" }, "CARGO COMPARTMENTS - SCHEMATIC"),
                                h("div", { class: "lovis-cargo-direction" }, "NOSE  >  TAIL"),
                                h("div", { class: "lovis-cargo-diagram", role: "group", "aria-label": "Cargo compartments from nose to tail" },
                                    ...planning.cargoCompartments.map(zone =>
                                        h("button", { id: "plan-zone-" + zone.name, class: "lovis-cargo-zone",
                                            type: "button", "aria-pressed": "false", disabled: true }, zone.name))
                                ),
                                h("div", { id: "plan-zone-selection", class: "lovis-note" })
                            ),
                            h("div", { id: "plan-passenger-diagram", hidden: true },
                                h("div", { id: "plan-passenger-heading", class: "lovis-sec-hdr" }, "PASSENGER CABIN - SCHEMATIC"),
                                h("div", { class: "lovis-cargo-direction" }, "NOSE > TAIL | STARBOARD ABOVE, PORT BELOW"),
                                h("div", { class: "lovis-passenger-diagram", role: "group", "aria-label": "Passenger rows and baggage from nose to tail" },
                                    h("button", { id: "plan-passenger-9", class: "lovis-passenger-baggage",
                                        type: "button", "aria-pressed": "false", disabled: true },
                                        "FWD BAG", h("span", { id: "plan-passenger-weight-9" }, "-- LB")),
                                    ...Array.from({ length: 7 }, (_unused, row) =>
                                        h("button", { id: "plan-passenger-" + (row + 2), class: "lovis-passenger-row",
                                            type: "button", "aria-pressed": "false", disabled: true },
                                            h("span", { id: "plan-passenger-label-" + (row + 2) }, "ROW " + (row + 1)),
                                            h("span", { class: "lovis-passenger-seats", "aria-hidden": "true" },
                                                h("span", { class: "lovis-passenger-seat" }),
                                                h("span", { id: "plan-passenger-extra-" + (row + 2),
                                                    class: "lovis-passenger-seat", hidden: true }),
                                                h("span", { class: "lovis-passenger-aisle" }),
                                                h("span", { class: "lovis-passenger-seat" }),
                                                h("span", { id: "plan-passenger-pair-" + (row + 2),
                                                    class: "lovis-passenger-seat" })
                                            ),
                                            h("span", { id: "plan-passenger-weight-" + (row + 2) }, "-- LB"))),
                                    h("button", { id: "plan-passenger-10", class: "lovis-passenger-baggage",
                                        type: "button", "aria-pressed": "false", disabled: true },
                                        "AFT BAG", h("span", { id: "plan-passenger-weight-10" }, "-- LB"))
                                ),
                                h("div", { class: "lovis-note" }, "SELECT A ROW OR BAGGAGE AREA TO EDIT ITS COMBINED WEIGHT BELOW. ALL FIELDS REMAIN ACTIVE; SEAT COUNTS ARE NOT ENFORCED.")
                            ),
                            h("div", { class: "lovis-plan-grid" },
                                ...planning.stations.map((station, index) =>
                                    h("label", { class: "lovis-plan-field", for: "plan-payload-" + index },
                                        h("span", { id: "plan-name-payload-" + index }, station.name.toUpperCase() + " (LB)"),
                                        h("input", { id: "plan-payload-" + index, type: "number", min: "0", step: "any" })
                                    )),
                                ...planning.fuelTanks.map((tank, index) =>
                                    h("label", { class: "lovis-plan-field", for: "plan-fuel-" + index },
                                        tank.name + " (GAL; MAX " + tank.capacity + ")",
                                        h("input", { id: "plan-fuel-" + index, type: "number", min: "0", max: String(tank.capacity), step: "any" })
                                    ))
                            ),
                            h("button", { id: "plan-reset", class: "lovis-mini-btn" }, "CLEAR WHAT-IF ENTRIES"),
                            h("div", { id: "balance-result", class: "lovis-note" }, "PLAN UNAVAILABLE."),
                            h("div", { id: "plan-compartments", class: "lovis-note" }),
                            h("button", { id: "plan-apply", class: "lovis-mini-btn" }, "APPLY LOADING TO AIRCRAFT"),
                            h("div", { id: "plan-apply-status", class: "lovis-note" }, "APPLY CHANGES ONLY ENTERED FIELDS; PARTIAL APPLICATION IS POSSIBLE.")
                        )
                    ),
                    h("div", { id: "tab-shop", class: "lovis-pane" },
                        h("div", { class: "lovis-sec-hdr" }, "POWERPLANT & AIRFRAME CONDITION"),
                        h("div", { class: "lovis-note" }, "READINGS MAY NOT BE INITIALIZED IMMEDIATELY AFTER LOADING."),
                        h("div", { class: "lovis-grid", id: "health-grid" }),
                        h("div", { class: "lovis-sec-hdr" }, "ACTIVE SQUAWKS & DISCREPANCIES"),
                        h("div", { id: "squawk-list", class: "lovis-squawks" }, "NO OPEN DISCREPANCIES"),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "INSPECTIONS & DUE TIMES"),
                            h("div", { class: "lovis-grid", id: "inspection-grid" }),
                            h("div", { class: "lovis-note" }, "SIMULATOR SCHEDULE, NOT AN APPROVED MAINTENANCE PROGRAM. HOURS COUNT EITHER ENGINE RUNNING, ONCE FOR THE AIRCRAFT. 50-HR INCLUDES 25-HR; 100-HR INCLUDES BOTH. NO AUTOMATIC REPAIRS OR OVERDUE FAILURE PENALTY."),
                            h("div", { class: "lovis-note" }, "100-HR ALSO INSPECTS AND RENEWS THE DE-ICING BOOTS (CONDITION RESET); NO OTHER REPAIRS."),
                            h("div", { id: "inspection-action-status", class: "lovis-note" }),
                            h("div", { class: "lovis-actions lovis-inspection-actions" },
                                ...[25, 50, 100].map(interval => h("button", { id: "btn-insp-" + interval, class: "lovis-stamp-btn" },
                                    "SIGN " + interval + "-HR"))
                            )
                        ),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "INDIVIDUAL ITEM WORK"),
                            h("div", { class: "lovis-item-picker", role: "group", "aria-label": "Component selection" },
                                h("button", { id: "btn-item-prev", class: "lovis-stamp-btn" }, "PREVIOUS ITEM"),
                                h("button", { id: "btn-item-next", class: "lovis-stamp-btn" }, "NEXT ITEM")
                            ),
                            h("div", { id: "maintenance-item", class: "lovis-selected-item", role: "status", "aria-live": "polite" }),
                            h("div", { class: "lovis-note" }, "INSPECT LOGS FINDINGS ONLY. REPAIR IS A SEPARATE CONFIRMED ACTION FOR THE SELECTED ITEM. BRAKES SHARE ONE CONDITION MODEL AND ARE SERVICED AS A PAIR."),
                            h("div", { id: "item-work-status", class: "lovis-note" }),
                            h("div", { id: "item-time-status", class: "lovis-note" }),
                            h("div", { class: "lovis-note" }, "ENGINE-SIDE ITEMS COUNT THEIR ENGINE'S RUNNING HOURS; SHARED ITEMS COUNT EITHER ENGINE ONCE. CYCLES ARE LANDINGS, NOT STARTS. UNSOURCED OVERHAUL LIMITS REMAIN UNKNOWN. ONLY REPAIR RESETS THE SELECTED ITEM'S TIME."),
                            h("button", { id: "btn-item-inspect", class: "lovis-stamp-btn" }, "INSPECT SELECTED ITEM"),
                            h("button", { id: "btn-item-repair", class: "lovis-stamp-btn" }, "OVERHAUL / REPAIR SELECTED ITEM")
                        ),
                        h("div", { class: "lovis-actions" },
                            h("button", { id: "btn-ovh-eng", class: "lovis-stamp-btn" }, "OVERHAUL ENGINES"),
                            h("button", { id: "btn-ovh-sys", class: "lovis-stamp-btn" }, "OVERHAUL AIRFRAME")
                        ),
                        h("div", { class: "lovis-note" }, "AIRFRAME OVERHAUL INCLUDES FLAPS, GEAR, HYDRAULICS, VACUUM, BRAKES AND DE-ICING BOOTS. BOOT CONDITION IS A SAVED ESTIMATE ONLY: 0.5 PERCENTAGE POINT PER HOUR SELECTED ON WITH EITHER ENGINE ABOVE 600 RPM; NO EFFECTIVENESS LOSS.")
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
                            h("button", { id: "btn-clear-log", class: "lovis-mini-btn danger" }, "CLEAR"),
                            h("button", { id: "btn-initialize-owner", class: "lovis-mini-btn", disabled: true }, "INITIALIZE NEW RECORD")
                        ),
                        h("div", { id: "owner-log-status", class: "lovis-note" }, "WAITING FOR PER-AIRCRAFT OWNER"),
                        h("div", { class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl lovis-log-table" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "SIM UTC / HOBBS / CYC"),
                                        h("th", null, "ENTRY / DISCREPANCY"),
                                        h("th", null, "SIGN-OFF")
                                    )
                                ),
                                h("tbody", { id: "log-tbody" })
                            )
                        )
                    ),
                    h("div", { id: "tab-settings", class: "lovis-pane" },
                        h("div", { class: "lovis-sec-hdr" }, "LOGBOOK PREFERENCES"),
                        h("div", { id: "airframe-reference", class: "lovis-note" }, "AIRFRAME REFERENCES UNAVAILABLE"),
                        h("div", { class: "lovis-note" }, "WORKING REFERENCES ONLY; FLIGHT-MODEL MOUNTING AND PERFORMANCE REQUIRE MSFS VALIDATION."),
                        h("label", { for: "default-tab", class: "lovis-note" }, "PAGE TO OPEN WHEN THE LOGBOOK STARTS"),
                        h("select", { id: "default-tab" },
                            h("option", { value: "tab-service" }, "PRE-FLIGHT"),
                            h("option", { value: "tab-flight" }, "FLIGHT"),
                            h("option", { value: "tab-shop" }, "SHOP OVERHAUL"),
                            h("option", { value: "tab-log" }, "CONTINUOUS LOG")
                        ),
                        h("div", { id: "settings-status", class: "lovis-note" }, "READING PREFERENCE"),
                        h("div", { class: "lovis-note" }, "LOVIS FAULT EFFECTS - TRACK ONLY BY DEFAULT"),
                        h("button", { id: "failure-effects", class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "MASTER: UNAVAILABLE"),
                        ...faultGroups.map(([group, label]) =>
                            h("button", { id: "fault-" + group, class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, label + ": UNAVAILABLE")),
                        h("div", { class: "lovis-note" }, "CLICK A MASTER OR SYSTEM BUTTON TO STAGE A CHANGE, THEN APPLY TO SAVE."),
                        h("button", { id: "btn-fault-apply", class: "lovis-stamp-btn", disabled: true }, "APPLY FAULT SETTINGS"),
                        h("div", { id: "failure-effects-status", class: "lovis-note" }, "WAITING FOR AIRCRAFT SETTINGS"),
                        h("div", { class: "lovis-note" }, "MASTER TRACK ONLY OVERRIDES ALL FIVE SYSTEMS. WEAR, SQUAWKS, CONSUMABLES AND WOULD-HAVE-TRIPPED GENERATOR RELAYS CONTINUE TO BE RECORDED. SETTINGS CHANGE ONLY WHILE SAFELY PARKED WITH ENGINES FULLY STOPPED."),
                        h("div", { class: "lovis-note" }, "NOT AN IN-FLIGHT RECOVERY OR REPAIR SWITCH. ALREADY-APPLIED SHARED NATIVE FAILURES MAY REQUIRE RELOADING. NATIVE/THIRD-PARTY FAILURES AND NORMAL PILOT CONTROLS ARE NOT DISABLED. BOOTS REMAIN TRACKING-ONLY."),
                        h("div", { class: "lovis-sec-hdr" }, "CART AVAILABILITY"),
                        h("div", { class: "lovis-note" }, "SIMULATED LINE SERVICE; NOT AIRPORT SERVICE DETECTION. RANDOM IS REDRAWN ON AIRCRAFT LOAD AND LANDING."),
                        h("div", { class: "lovis-preheat-modes", role: "group", "aria-label": "Cart availability" },
                            h("button", { id: "cart-mode-0", class: "lovis-preheat-mode", "aria-pressed": "false" }, "ALWAYS AVAILABLE"),
                            h("button", { id: "cart-mode-1", class: "lovis-preheat-mode", "aria-pressed": "false" }, "UNAVAILABLE"),
                            h("button", { id: "cart-mode-2", class: "lovis-preheat-mode", "aria-pressed": "false" }, "RANDOM")
                        ),
                        h("div", { id: "cart-status", class: "lovis-note" }, "CART STATUS UNAVAILABLE.")
                    ),
                    h("div", { id: "tab-flight", class: "lovis-pane" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Flight pages" },
                            h("button", { id: "flight-live", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "FLIGHT DATA"),
                            h("button", { id: "planning-cruise", class: "lovis-preheat-mode", "aria-pressed": "false" }, "CRUISE SETTINGS"),
                            h("button", { id: "flight-checklist", class: "lovis-preheat-mode", "aria-pressed": "false" }, "CHECKLIST"),
                            h("button", { id: "flight-diagnostics", class: "lovis-preheat-mode", "aria-pressed": "false" }, "DIAGNOSTICS")
                        ),
                        h("div", { id: "flight-live-page", class: "lovis-planning-page" },
                            h("div", { class: "lovis-sec-hdr" }, "LIVE FLIGHT DATA - READ ONLY"),
                            h("div", { class: "lovis-tbl-wrap" },
                                h("table", { class: "lovis-tbl lovis-flight-data" },
                                    h("thead", null, h("tr", null, h("th", null, "READING"), h("th", null, "ENG 1"), h("th", null, "ENG 2"))),
                                    h("tbody", { id: "flight-live-body" })
                                )
                            ),
                            h("div", { class: "lovis-note" }, "CHT AMBER ABOVE 232 C CONTINUOUS, RED AT 260 C. ENDURANCE IS TOTAL FUEL AT CURRENT TOTAL FLOW, NO RESERVE."),
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "C-47 TROOP OXYGEN"),
                                h("div", { id: "troop-oxygen-status", class: "lovis-note" }, "TROOP OXYGEN: N/A"),
                                h("div", { class: "lovis-note" }, "ALL 28 TROOP MASKS DRAW FROM THE COPILOT BANK WHEN ITS VALVE IS OPEN, DILUTER-DEMAND ABOVE 8,000 FT. RESETS TO OFF EACH SESSION."),
                                h("button", { id: "btn-troops", class: "lovis-stamp-btn", "aria-pressed": "false" }, "ALL TROOPS ON OXYGEN")
                            )
                        ),
                        h("div", { id: "flight-checklist-page", class: "lovis-planning-page", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "LOVIS C-47 ABBREVIATED CHECKLIST"),
                            h("details", { class: "lovis-diagnostic-limits" },
                                h("summary", null, "SIMULATOR ONLY - MANUAL / APPLICABILITY"),
                                h("div", { class: "lovis-note" }, "C-47 MANUAL, CHAPTER 19, SECTION III. USE THE EXPANDED MANUAL AND APPLICABLE AIRCRAFT CHARTS; SELECT CLASSIC OR RETROFIT PROCEDURES AS FITTED. READ ONLY: NO CONTROLS OR MAINTENANCE ACTIONS ARE EXECUTED.")),
                            h("div", { class: "lovis-checklist-sections", role: "group", "aria-label": "Checklist sections" },
                                ...flightChecklist.map(([title], index) =>
                                    h("button", { id: "checklist-section-" + index,
                                        class: "lovis-preheat-mode" + (index === 0 ? " active" : ""),
                                        hidden: index >= 4, "aria-pressed": index === 0 ? "true" : "false" }, title))),
                            h("div", { class: "lovis-checklist-navigation", role: "group", "aria-label": "Checklist section groups" },
                                h("button", { id: "checklist-previous", class: "lovis-preheat-mode", disabled: true }, "PREVIOUS SECTIONS"),
                                h("span", { id: "checklist-range", class: "lovis-note", "aria-live": "polite" }, "1-4 / " + flightChecklist.length),
                                h("button", { id: "checklist-next", class: "lovis-preheat-mode" }, "NEXT SECTIONS")),
                            h("div", { id: "checklist-scroll", tabindex: "0", "aria-label": "Selected checklist" },
                                ...flightChecklist.map(([title, items], index) =>
                                    h("section", { id: "checklist-content-" + index, hidden: index !== 0 },
                                        h("h3", { class: "lovis-sec-hdr" }, title),
                                        h("ol", null, ...items.map(item => h("li", null, item))))))
                        ),
                        h("div", { id: "planning-cruise-page", class: "lovis-planning-page", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "LONG-RANGE CRUISE REFERENCE"),
                            h("div", { class: "lovis-note" }, "SIMULATOR PLANNING AID ONLY; NOT APPROVED OPERATING DATA. ORIGINAL ENGINE INSTALLATION, TEMPERATURE AND COWL CONDITIONS ARE UNCONFIRMED."),
                            h("div", { class: "lovis-note" }, "REFERENCE: FLYING THE C-47, APPENDIX F; A PROXY FOR BOTH AIRFRAMES. CHART ALTITUDE TYPE IS NOT SPECIFIED; LIVE SELECTION USES PRESSURE ALTITUDE. FUEL FLOW IS FOR BOTH ENGINES."),
                            h("label", { for: "cruise-altitude", class: "lovis-note" }, "ALTITUDE BAND (FT)"),
                            h("select", { id: "cruise-altitude" },
                                h("option", { value: "auto" }, "CURRENT PRESSURE ALTITUDE"),
                                ...cruiseBands.map((_band, index) => h("option", { value: String(index) },
                                    (index * 2000) + "-" + ((index + 1) * 2000)))
                            ),
                            h("label", { for: "cruise-weight", class: "lovis-note" }, "GROSS WEIGHT BAND (LB)"),
                            h("select", { id: "cruise-weight" },
                                h("option", { value: "auto" }, "CURRENT GROSS WEIGHT"),
                                ...weightBands.map((band, index) => h("option", { value: String(index) },
                                    band[0] + "-" + band[1]))
                            ),
                            h("div", { id: "cruise-band", class: "lovis-note" }),
                            h("div", { id: "cruise-reference", class: "lovis-sec-hdr" }, "REFERENCE UNAVAILABLE."),
                            h("div", { id: "cruise-live", class: "lovis-note" }, "LIVE ENGINE DATA UNAVAILABLE."),
                            h("div", { class: "lovis-note" }, "WORKING CLIMB REFERENCE: 2350 RPM / 35-36 INHG AUTO RICH, PILOT-SUPPLIED; APPLICABILITY AND LIMITS REQUIRE CONFIRMATION. HIGH BLOWER IS LOCKED OUT ON THE CIVILIAN DC-3.")
                        ),
                        h("div", { id: "flight-diagnostics-page", class: "lovis-planning-page", hidden: true },
                        h("div", { class: "lovis-system-tabs", role: "group", "aria-label": "Diagnostics systems" },
                            ...diagnosticSystems.map(([id, label]) => h("button", {
                                class: "lovis-system-btn" + (id === this.diagnosticsSystem ? " active" : ""),
                                "data-system": id, "aria-pressed": id === this.diagnosticsSystem ? "true" : "false"
                            }, label))
                        ),
                        h("div", { id: "avionics-subtabs", class: "lovis-avionics-tabs", role: "group", "aria-label": "Avionics/AP systems", hidden: this.diagnosticsSystem !== "avionics" },
                            ...avionicsSystems.map(([id, label]) => h("button", {
                                class: "lovis-avionics-btn" + (id === this.avionicsSystem ? " active" : ""),
                                "data-system": id, "aria-pressed": id === this.avionicsSystem ? "true" : "false"
                            }, label))
                        ),
                        h("div", { id: "diagnostics-title", class: "lovis-sec-hdr" }, "LIVE ENGINE / PROP DIAGNOSTICS - READ ONLY"),
                        h("div", { id: "diagnostics-status", class: "lovis-note" }, "WAITING FOR READINGS"),
                        h("button", { id: "btn-inspect-owner", class: "lovis-mini-btn" }, "CHECK OWNER CONNECTION"),
                        h("div", { id: "owner-inspection-status", class: "lovis-note" },
                            "READ-ONLY CHECK; DOES NOT EXECUTE A GENERATOR TEST."),
                        h("details", { class: "lovis-diagnostic-limits" },
                            h("summary", null, "PARKED LEAKAGE / FUEL BASELINE REVIEW"),
                            h("div", { class: "lovis-note" }, "ONLY FOR A STOPPED OWNER AFTER INTERRUPTED ACCOUNTING OR CHANGED/REFUELED TANKS. NEVER REPLAYS AN UNKNOWN FUEL WRITE."),
                            h("button", { id: "btn-review-parked-leak", class: "lovis-mini-btn" }, "REVIEW PARKED LEAKAGE"),
                            h("button", { id: "btn-confirm-parked-leak", class: "lovis-mini-btn", disabled: true }, "ACCEPT CURRENT FUEL / SKIP UNCERTAIN INTERVAL"),
                            h("div", { id: "parked-leak-status", class: "lovis-note" }, "NO RECOVERY PREPARED."),
                            h("pre", { id: "parked-leak-snapshot" })
                        ),
                        h("details", { class: "lovis-diagnostic-limits" },
                            h("summary", null, "FUEL SELECTOR RESTORE REVIEW"),
                            h("div", { class: "lovis-note" },
                                "REVIEW THE STOPPED AIRCRAFT AND SELECTORS BEFORE RECOVERY. NO SELECTOR EVENT IS SENT. RECOVERY SKIPS THE OLD SAVED SELECTION ON RELOAD."),
                            h("div", { class: "lovis-note" },
                                "COCKPIT / NATIVE CODES: OFF 0 / 0; LEFT AUX 1 / 4 OR 6; LEFT MAIN 2 / 2 OR 19; RIGHT MAIN 3 / 3 OR 20; RIGHT AUX 4 / 5 OR 7."),
                            h("button", { id: "btn-review-fuel-journal", class: "lovis-mini-btn" }, "REVIEW FUEL RESTORE"),
                            h("button", { id: "btn-confirm-fuel-recovery", class: "lovis-mini-btn", disabled: true }, "CONFIRM FUEL RECOVERY"),
                            h("div", { id: "fuel-recovery-status", class: "lovis-note" }, "NO RECOVERY PREPARED."),
                            h("pre", { id: "fuel-recovery-snapshot" })
                        ),
                        h("details", { id: "generator-test-preparation", class: "lovis-diagnostic-limits", hidden: true },
                            h("summary", null, "GENERATOR TEST CONTROL / REVIEW"),
                            h("div", { class: "lovis-note" },
                                "CAPTURES NON-ATOMIC READINGS, OWNER WORKING STATE AND A SAVED CHECKPOINT VERIFIED AT READ TIME. NOT PERMISSION TO EXECUTE."),
                            h("button", { id: "btn-prepare-generator1", class: "lovis-mini-btn" }, "PREPARE GEN 1"),
                            h("button", { id: "btn-prepare-generator2", class: "lovis-mini-btn" }, "PREPARE GEN 2"),
                            h("button", { id: "btn-check-generator-clock", class: "lovis-mini-btn" }, "CHECK TEST CLOCK (READ ONLY)"),
                            h("button", { id: "btn-review-generator-markers", class: "lovis-mini-btn" }, "REVIEW SAVED TEST MARKERS"),
                            h("button", { id: "btn-review-stopped-journal", class: "lovis-mini-btn" }, "REVIEW SAVED RECORD IF OWNER STOPPED"),
                            h("button", { id: "btn-copy-generator-snapshot", class: "lovis-mini-btn", disabled: true }, "COPY SNAPSHOT"),
                            h("button", { id: "btn-prepare-generator-recovery", class: "lovis-mini-btn" }, "PREPARE ACTIVE TEST RECOVERY"),
                            h("div", { class: "lovis-note" },
                                "STATE-CHANGING TEST: SEPARATE APPROVAL REQUIRED. PARKED/BRAKE SET; DO NOT PAUSE. COPY THE SNAPSHOT, THEN ARM AND CONFIRM. UNKNOWN OUTCOME: DO NOT RETRY."),
                            h("button", { id: "btn-arm-generator-test", class: "lovis-mini-btn", disabled: true }, "ARM PREPARED ACTION"),
                            h("button", { id: "btn-confirm-generator-test", class: "lovis-mini-btn", disabled: true }, "CONFIRM PREPARED ACTION"),
                            h("button", { id: "btn-cancel-generator-test", class: "lovis-mini-btn" }, "CANCEL PREPARATION"),
                            h("div", { id: "generator-preparation-status", class: "lovis-note" },
                                "NO TEST PREPARED."),
                            h("pre", { id: "generator-preparation-snapshot" })
                        ),
                        h("details", { class: "lovis-diagnostic-limits" },
                            h("summary", null, "READING LIMITS / COLOR KEY"),
                            h("div", { id: "diagnostics-notes", class: "lovis-note" }, diagnosticSystems[0][2]),
                            h("div", { class: "lovis-note" }, "OWNER SOURCE: L:Lovis_Persistence_Ready (number). ZERO DOES NOT PROVE INITIALIZATION. GREEN: ACTIVE / NORMAL | AMBER: CAUTION | RED: WARNING. GREEN DOES NOT MEAN SAFE IN ALL CONDITIONS.")
                        ),
                        h("div", { id: "diagnostics-power", class: "lovis-note" }, "BATTERY: N/A  |  CHARGE: N/A  |  MAIN BUS: N/A"),
                        h("div", { id: "diagnostics-scroll", class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl lovis-diagnostics" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "READING"),
                                        h("th", { id: "diagnostics-column-one" }, "LEFT"),
                                        h("th", { id: "diagnostics-column-two" }, "RIGHT"),
                                        h("th", null, "VARIABLE / READ UNIT")
                                    )
                                ),
                                h("tbody", { id: "diagnostics-body" })
                            )
                        )
                        )
                    )
                )
            );
        }
    }

    const originalOwnerRefresh=LovisDC3LogbookPage.prototype.refresh;
    const originalOwnerRenderLog=LovisDC3LogbookPage.prototype.renderLog;
    const originalMaintenanceStatus=LovisDC3LogbookPage.prototype.maintenanceStatus;
    LovisDC3LogbookPage.prototype.ownerLogStatus=function(message) {
        this.ownerMessage=message;
        const root=this.rootRef.getOrDefault();
        if(root)root.querySelector("#owner-log-status").textContent=message;
    };
    LovisDC3LogbookPage.prototype.ownerLogFailure=function(error) {
        console.error("LoVis owner log operation failed",error);
        this.ownerLogStatus(String(error.message||error));
    };
    LovisDC3LogbookPage.prototype.refreshOwnerLog=async function() {
        if(this.ownerReadPending)return;
        this.ownerReadPending=true;
        try {
            if(!this.logClient)this.logClient=window.LovisAutomaticOwnerBrowser20261122.createLogClient();
            const receipt=await this.logClient.read();
            this.ownerReceipt=receipt;
            if(this.clearPending) {
                if(receipt.title!==this.clearPending.title||receipt.epoch!==this.clearPending.epoch) {
                    this.clearPending=null;
                    this.ownerLogStatus("CLEAR OUTCOME UNKNOWN AFTER AIRCRAFT RELOAD; INSPECT THE LOG. NO RETRY.");
                } else if(receipt.clearAppliedId===this.clearPending.id) {
                    this.clearPending=null;this.ownerLogStatus("LOG CLEAR SAVED.");
                } else if(receipt.clearRejectedId===this.clearPending.id) {
                    this.clearPending=null;this.ownerLogStatus("LOG CHANGED BEFORE CLEAR; NOTHING CLEARED. REVIEW THE LOG.");
                } else if(receipt.status!=="log_read") {
                    this.clearPending=null;
                    this.ownerLogStatus("CLEAR OUTCOME UNKNOWN; OWNER UNAVAILABLE. NO RETRY.");
                }
            }
            if(receipt.status==="log_read"&&this.ownerMessage&&this.ownerMessage.startsWith("NEW RECORD CREATED"))
                this.ownerMessage=null;
            if(!this.ownerMessage) {
                this.ownerLogStatus(receipt.status==="log_read"
                    ? "PER-AIRCRAFT OWNER LOG AVAILABLE."
                    : "OWNER UNAVAILABLE. NEW RECORD INITIALIZATION IS EXPLICIT; EXISTING RECORDS ARE NOT OVERWRITTEN.");
                this.ownerMessage=null;
            }
            const root=this.rootRef.getOrDefault();
            if(root) {
                root.querySelector("#btn-clear-log").disabled=receipt.status!=="log_read"||!!this.clearPending;
                root.querySelector("#btn-copy-log").disabled=receipt.status!=="log_read";
                root.querySelector("#btn-initialize-owner").disabled=receipt.status!=="log_unavailable"||!!this.initializePending;
            }
            this.renderLog();
        }catch(error) {
            this.ownerReceipt=null;this.ownerLogFailure(error);
            const root=this.rootRef.getOrDefault();
            if(root) {
                root.querySelector("#btn-clear-log").disabled=true;
                root.querySelector("#btn-copy-log").disabled=true;
                root.querySelector("#btn-initialize-owner").disabled=true;
                this.renderLog();
            }
        }finally{this.ownerReadPending=false;}
    };
    LovisDC3LogbookPage.prototype.refresh=function() {
        this.refreshOwnerLog();originalOwnerRefresh.call(this);
    };
    LovisDC3LogbookPage.prototype.readLogRaw=function() {
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title)
            throw new Error("owner_log_unavailable");
        return this.ownerReceipt.state.log.join("~");
    };
    LovisDC3LogbookPage.prototype.renderLog=function() {
        const root=this.rootRef.getOrDefault();
        if(!root)return;
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title) {
            root.querySelector("#log-tbody").textContent="OWNER LOG UNAVAILABLE; NO SHARED-LOG FALLBACK.";
            this.lastLogStr=null;return;
        }
        originalOwnerRenderLog.call(this);
    };
    LovisDC3LogbookPage.prototype.maintenanceStatus=function() {
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title)return "gauge";
        return originalMaintenanceStatus.call(this);
    };
    LovisDC3LogbookPage.prototype.clearOwnerLog=async function() {
        if(this.clearPending)return;
        try {
            if(!this.logClient)throw new Error("owner_log_unavailable");
            const receipt=await this.logClient.clear();
            this.clearPending={id:receipt.id,title:receipt.title,epoch:receipt.epoch};
            this.ownerLogStatus("CLEAR QUEUED; WAITING FOR OWNER CHECKPOINT.");
            this.rootRef.getOrDefault().querySelector("#btn-clear-log").disabled=true;
        }catch(error){
            this.ownerLogFailure(error);
            if(error.message==="clear_test_active")
                this.ownerLogStatus("LOG NOT CLEARED: ACTIVE GENERATOR TEST REQUIRES REVIEW OR RECOVERY.");
            if(error.message==="clear_fuel_restore_active")
                this.ownerLogStatus("LOG NOT CLEARED: UNCERTAIN FUEL RESTORATION REQUIRES REVIEW.");
        }
    };
    LovisDC3LogbookPage.prototype.copyOwnerLog=async function() {
        try {
            if(!this.logClient)throw new Error("owner_log_unavailable");
            const receipt=await this.logClient.read();
            if(receipt.status!=="log_read")throw new Error("owner_log_unavailable");
            const logText=receipt.state.log.join("\n");
            if(navigator.clipboard&&typeof navigator.clipboard.writeText==="function") {
                await navigator.clipboard.writeText(logText);
            } else {
                if(typeof document.execCommand!=="function")throw new Error("clipboard_unavailable");
                const input=document.createElement("textarea");
                input.value=logText;
                input.setAttribute("readonly","");
                input.style.position="fixed";
                input.style.left="-10000px";
                document.body.appendChild(input);
                try {
                    input.focus();
                    input.select();
                    if(!document.execCommand("copy"))throw new Error("clipboard_copy_refused");
                } finally {
                    document.body.removeChild(input);
                }
            }
            this.ownerLogStatus("OWNER LOG COPIED.");
        }catch(error){this.ownerLogFailure(error);}
    };
    LovisDC3LogbookPage.prototype.initializeOwnerRecord=async function() {
        if(this.initializePending)return;
        try {
            if(!this.logClient)throw new Error("owner_transport_unavailable");
            const title=SimVar.GetSimVarValue("TITLE","string");
            if(this.initializeConfirmation!==title) {
                this.initializeConfirmation=title;
                this.ownerLogStatus("CONFIRM NEW RECORD FOR "+title+
                    ": 29 GAL OIL EACH, 100% FLUIDS/HEALTH, ZERO HOURS/FAULTS, EMPTY LOG. "+
                    "CLICK INITIALIZE AGAIN TO CONFIRM. CURRENT HEALTH WILL BE RESET. "+
                    "LEGACY SDK/LOCALSTORAGE DATA ARE NOT MIGRATED OR WRITTEN.");
                return;
            }
            this.initializeConfirmation=null;
            this.initializePending=true;
            this.rootRef.getOrDefault().querySelector("#btn-initialize-owner").disabled=true;
            await this.logClient.initialize();
            this.ownerLogStatus("NEW RECORD CREATED; WAITING FOR AUTOMATIC OWNER LOAD ON THE PARKED, ENGINE-OFF AIRCRAFT.");
        }catch(error){this.ownerLogFailure(error);}
        finally{this.initializePending=false;}
    };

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
        get name() { return "LoVis Logbook"; }
        get icon() { return "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/app-icon.svg"; }
        get compatibleAircraftModels() { return undefined; }
        get favoriteIndex() { return this._favoriteIndex; }
        set favoriteIndex(i) { this._favoriteIndex = i; }
        render() { return sdk.FSComponent.buildComponent(LovisDC3LogbookPage, { bus: this.bus }); }
    }

    if (window.EFB_API) window.EFB_API.use(LovisDC3LogbookApp);
})();
