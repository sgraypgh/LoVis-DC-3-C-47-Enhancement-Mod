"use strict";
(() => {
    const sdk = window.msfssdk;
    const wearChoices = [
        ["first-run-preset", "STARTING CONDITION", [
            ["0", "NEW / FULL HEALTH"], ["1", "LIGHT WEAR"], ["2", "MODERATE WEAR"], ["3", "HEAVY WEAR"]
        ]]
    ];
    const pilotSquawkSystems = [
        ["ENGINE_1", "ENGINE 1", ["ROUGH RUNNING", "UNUSUAL ENGINE NOISE", "LOW OIL PRESSURE", "HIGH TEMPERATURE", "LOSS OF POWER", "OTHER"]],
        ["ENGINE_2", "ENGINE 2", ["ROUGH RUNNING", "UNUSUAL ENGINE NOISE", "LOW OIL PRESSURE", "HIGH TEMPERATURE", "LOSS OF POWER", "OTHER"]],
        ["HYDRAULICS", "HYDRAULICS", ["LOW PRESSURE", "SLOW RESPONSE", "NO RESPONSE", "VISIBLE LEAK", "OTHER"]],
        ["ELECTRICAL", "ELECTRICAL", ["LOW GENERATOR OUTPUT", "LOSS OF POWER", "SMOKE OR ODOR", "OTHER"]],
        ["GEAR", "LANDING GEAR", ["WILL NOT EXTEND", "WILL NOT RETRACT", "UNUSUAL INDICATION", "OTHER"]],
        ["VACUUM", "VACUUM", ["LOW SUCTION", "UNUSUAL INDICATION", "OTHER"]],
        ["BOOTS", "DE-ICE BOOTS", ["WILL NOT INFLATE", "INEFFECTIVE DE-ICING", "VISIBLE DAMAGE", "OTHER"]],
        ["BRAKES", "BRAKES", ["WEAK BRAKING", "UNEVEN BRAKING", "NO BRAKING", "OTHER"]],
        ["OTHER", "OTHER SYSTEM", ["OTHER"]]
    ];
    const escapeText = text => String(text).replace(/[&<>"']/g, char =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
    // @public-begin
    function displayNumber(value) {
        const rounded = value.toFixed(0);
        return rounded === "-0" ? "0" : rounded;
    }
    function displayFluid(value, unit) {
        const quarters = Math.round((unit === " QT" ? value / 4 : value) * 4);
        const whole = Math.floor(Math.abs(quarters) / 4);
        const fraction = ["", "1/4", "1/2", "3/4"][Math.abs(quarters) % 4];
        return (quarters < 0 ? "-" : "") + (whole || !fraction ? whole : "") +
            (whole && fraction ? " " : "") + fraction + " GAL";
    }
    // @public-end
    // @tester-begin
    const displayNumber = (value, digits) => value.toFixed(digits);
    const displayFluid = (value, unit) => value.toFixed(1) + unit;
    // @tester-end
    function reportTimestamp(entry) {
        const match = /^H[0-9.]+ C[0-9]+ (\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}\.\d{3}Z /.exec(entry);
        if (!match) return "TIME UNKNOWN";
        const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
        const month = Number(match[2]);
        if (month < 1 || month > 12) return "TIME UNKNOWN";
        return Number(match[3]) + " " + months[month - 1] + " " + match[1] + " " + match[4] + match[5] + "Z";
    }
    function pilotSquawkDescription(description) {
        const mechanic = /^MECHANIC_REPORT:([a-f0-9]{32}):(NO_FINDINGS|INSPECTED|REPAIRED|OPEN):([^~]*)$/.exec(description);
        if (mechanic) {
            try {
                const outcome = { NO_FINDINGS: "NO FINDINGS FOUND", INSPECTED: "INSPECTED AND CLOSED", REPAIRED: "REPAIRED AND CLOSED",
                    OPEN: "REMAINS OPEN - MANUAL FOLLOW-UP REQUIRED" }[mechanic[2]];
                return "MECHANIC REPORT - " + outcome + ": " +
                    decodeURIComponent(mechanic[3]).replace(/ \d+(?:\.\d+)?%: /g, ": ") +
                    (mechanic[2] === "OPEN" ? "; NOT RELEASED" : "");
            } catch (error) {
                console.error("Invalid mechanic report encoding", error);
                return "MECHANIC REPORT - INVALID ENCODING; REVIEW RAW LOG";
            }
        }
        const match = /^PILOT_SQK_REQUEST:[a-f0-9-]+:(OPEN|CLOSE|ACK|RECHECK|REFUSED):([a-f0-9]{32})(?::([^:]*):([^:]*):([^:]*))?$/.exec(description);
        if (!match) return description;
        if (match[1] !== "OPEN") return "PILOT SQUAWK " + match[1];
        try {
            return "PILOT SQUAWK OPEN - " +
                match[3].replace(/_/g, " ") + ": " + decodeURIComponent(match[4]) +
                (match[5] ? " - " + decodeURIComponent(match[5]) : "");
        } catch (error) {
            console.error("Invalid pilot squawk log encoding", error);
            return "PILOT SQUAWK - INVALID ENCODING; REVIEW RAW LOG";
        }
    }
    // @tester-begin
    const diagnosticSystems = [
        ["engine", "ENGINE / PROP", "Feather commands are separate from native feathered state and blade angle. Colors use existing model/EFB boundaries, not operating-limit certification."],
        ["electrical", "ELECTRICAL", "Native v2 generator amps and volts are source readings; line connection, generator switch, and LoVis fault/cut-in states are shown separately. Classic and Retrofit cockpit ammeters use an intentional hybrid simulator display, not historical shunt wiring. Both needles mirror full SHIP battery discharge as a negative value whenever SHIP is connected and supplies current, even with a producing generator; duplicate negative readings must not be added together. Otherwise each needle independently shows its own generator's positive output, including aircraft loads and charging. An unavailable generator then reads zero; its master/switch, RPM, voltage, line, fault/trip and ready-owner cut-in states still gate positive output. The continuous range is -80 to +80 A, saturating at either end. Full batteries do not imply zero generator load. Independent animation lag is disabled to avoid opposite signs during a shared-discharge transition. Bus voltage alone can be backfed and does not prove generator output. Positive native battery load reports discharge and is inverted for the cockpit needles; it is not calibrated charging current. Each variant restores its saved SHIP charge into the native battery, then displays and saves native charge; battery service also updates native charge. V2 circuits model native cranking and provisional energizer and mesh loads. Modeled bus voltage adds an assumed SHIP starter sag; native voltage and the starter interlock are unchanged. The hybrid display awaits live validation; Retrofit has not been live-tested. Generator feeder protection uses a provisional 100 A native V2 IEC_Einv curve, not an exact 6752-100 curve or proof of the installed part; simulator current calibration remains unverified. RESET requests one native breaker reset per new entry; if readback remains pulled after release, the saved latch returns."],
        ["hydraulic", "HYDRAULICS", "System pressure and reservoir are modular readbacks. Scaled pressure proxies are not PSI. Flap caches and cowl targets are not proof of native actuation."],
        ["fuel", "FUEL", "Compare pilot selectors/mixture and boost commands with native selector and pump readback. Selector codes are raw values; this view does not change fuel routing."],
        ["avionics", "AVIONICS / AP", "Circuit power does not certify individual radio operation or warning-lamp rendering. Radio and decision heights are native inputs, not a corrected instrument calibration."],
        ["icing", "COLD WEATHER / ICING", "Cabin heat is the shared DC-3/C-47 exhaust-shroud approximation, not the exterior preheater. Left exhaust heats the cabin; right exhaust heats the cockpit. Red warnings indicate a duct above 232 C with electrical supply, not heat ON. Spill valves divert both hot-air supplies. Fluid temperature and flow factor are bounded cold-hydraulic assumptions; compare native valve position and movement before accepting their effect. Manifold moisture is an indication-only model: ambient above 0 C or engine oil at least 40 C for 30 seconds thaws a frozen line; BLEED ENG LINES clears modeled engine-line moisture on the ground at 600-800 RPM. Bleeding in flight is unvalidated. BLEED INST LINES does not clear engine-line moisture. Carb ice is the LoVis model percentage. Wing, windshield, and prop de-ice switches are native states. De-icer pressure is a steady RPM-derived gauge estimate; the cockpit needle's cyclic pulse is not synchronized here. Neither the estimate nor switch state proves boot inflation or ice removal. Prop circuit power confirms electrical supply only, not prop ice removal."],
        ["weight", "WEIGHT / BALANCE", "These are native weight readbacks, not a loading planner or a center-of-gravity calculation."],
        ["oxygen", "CREW OXYGEN", "C-47 Classic/Retrofit oxygen. Columns are pilot / copilot. Pilot has one isolated G-1; copilot uses the four-cylinder other-crew bank with its other outlets unused. AUTO-MIX OFF means pure oxygen on demand, NOT shutoff. Click regulator body for mask, AUTO-MIX lever for mixture, pipe valve for isolation, and lower knob for emergency continuous flow. Emergency flow uses oxygen even without a mask and is normally closed; 6 L/min is an assumption. Control animations need cockpit validation; no visible masks or animated pressure/flow gauges are modeled. Remaining supplies are saved with the airframe maintenance record. LINE SERVICING provides a separate logged refill: parked, engines stopped, brake set, both supply valves and emergency bypasses closed. Supply valves, AUTO-MIX and emergency controls restore with cockpit settings. Existing records without oxygen data start with full banks once; subsequent sessions restore quantities. Altitude enrichment and breathing cadence are assumptions, anchored to 4.75 man-hours per G-1 at 20,000 ft. No hypoxia effect/protection is implemented. Troop oxygen (EFB FLIGHT tab, one ALL TROOPS ON/OFF toggle for 28 masks) draws from the copilot four-cylinder bank with diluter-demand flow above 8,000 ft; it resets to off each session."]
    ];
    const avionicsSystems = [["avionics", "GENERAL"], ["sperry", "SPERRY"]];
    const diagnosticShortLabels = {
        engine: "ENGINE", electrical: "ELECTRICAL", hydraulic: "HYDRAULICS", fuel: "FUEL",
        avionics: "AVIONICS", icing: "ICING", weight: "WEIGHT", oxygen: "OXYGEN"
    };
    // @tester-end
    const fuelTankLabels = {
        "CENTER": "LEFT MAIN",
        "LEFT MAIN": "LEFT AUX",
        "RIGHT MAIN": "RIGHT AUX",
        "CENTER2": "RIGHT MAIN"
    };
    // @tester-begin
    const failureTestControls = [
        ["generator-1", "GENERATOR 1 FAILURE", "L:Lovis_Test_Fail_Gen1"],
        ["generator-2", "GENERATOR 2 FAILURE", "L:Lovis_Test_Fail_Gen2"],
        ["regulator-1", "GENERATOR 1 REGULATOR FAILURE", "L:Lovis_Test_Fail_GenReg1"],
        ["regulator-2", "GENERATOR 2 REGULATOR FAILURE", "L:Lovis_Test_Fail_GenReg2"],
        ["hyd-pump-1", "HYDRAULIC PUMP 1 FAILURE", "L:Lovis_Test_Hyd_Pump1_Failed"],
        ["hyd-pump-2", "HYDRAULIC PUMP 2 FAILURE", "L:Lovis_Test_Hyd_Pump2_Failed"]
    ];
    const failureTestIceControls = [1, 2].map(engine => ({
        engine,
        enabled: "L:Lovis_Test_Carb_Ice_Enabled_" + engine,
        value: "L:Lovis_Test_Carb_Ice_" + engine
    }));
    const failureTestSequence = failureTestControls.map(([id, label, name]) => ({ id, label, name }))
        .concat(failureTestIceControls.map(control => ({
            id: "ice-" + control.engine, label: "ENGINE " + control.engine + " CARB ICE",
            name: control.enabled
        })))
        .concat([{ id: "tire-sound", label: "TIRE BLOWOUT SOUND PREVIEW", name: "" }]);
    const failureTestStepIndex = id => failureTestSequence.findIndex(step => step.id === id);
    const failureTestLabel = id => {
        const step = failureTestSequence.find(item => item.id === id);
        return step ? step.label : id;
    };
    const failureTestStepNumber = id => {
        const index = failureTestStepIndex(id) + 1;
        return index > 0 ? (index < 10 ? "0" : "") + index : "";
    };
    // @tester-end
    const washableGrime = ["REGULAR DIRT PCT", "RUNWAY DIRT PCT", "MUD DIRT PCT", "LEAKS DIRT PCT", "DUST DIRT PCT"];
    const regularGrimeCleanThreshold = 0.000011; // MSFS reported 0.00001 on a clean aircraft.
    function updateBalanceMarker(root, id, percent) {
        const marker = root.querySelector("#" + id);
        // Map the C-47 datum and MAC onto the illustration's approximate station 0-750 span.
        const station = 224.4 + percent * 138.1 / 100;
        const visible = Number.isFinite(percent) && station >= 0 && station <= 750;
        marker.hidden = !visible;
        if (visible) marker.style.top = ((10 + station * 430 / 750) / 450 * 100).toFixed(3) + "%";
    }
    const primaryTabs = ["tab-dispatch", "tab-service", "tab-flight", "tab-shop", "tab-settings"];
    const pageGroups = {
        dispatch: {
            state: "dispatchPage",
            pages: [
                ["reports", "dispatch-reports", "dispatch-reports-page"],
                ["parking", "dispatch-parking", "dispatch-parking-page"],
                ["balance", "planning-balance", "planning-balance-page"]
            ]
        },
        service: {
            state: "servicePage",
            pages: [
                ["preflight", "service-preflight", "service-preflight-page"],
                ["cold", "service-cold", "service-cold-page"]
            ]
        },
        flightSection: {
            state: "flightSection",
            pages: [
                ["active", "flight-section-active", "flight-active-page"],
                ["squawks", "flight-section-squawks", "flight-squawks-page"]
            ]
        },
        flight: {
            state: "flightPage",
            pages: [
                ["checklist", "flight-checklist", "flight-checklist-page"],
                ["troops", "flight-troops", "flight-troops-page"],
                ["live", "flight-live", "flight-live-page"]
            ]
        },
        shop: {
            state: "shopPage",
            pages: [
                ["inspections", "shop-inspections", "shop-inspections-page"],
                ["log", "shop-log", "tab-log"]
            ]
        }
    };
    const flightChecklist = [
        ["PLANNING AND EXTERIOR", [
            "Variant, mission and airframe EFB record - VERIFY; review without servicing.",
            "Route, weather, icing, fuel and alternate - PLAN; calculate independent reserves.",
            "Load, restraints, doors and cargo - CHECK secure.",
            "Airframe, controls, boots, engines, propellers, gear and tires - INSPECT. Before handling pans, compare pan/ground fluids and engine/tank quantities; investigate unexplained fuel loss.",
            "Pitot covers, gust locks, gear pins, bungee, both oil cooler inlet plugs, oil pans, heater and hoses - REMOVE before start; verify each state. Retain chocks and CART for start. Use EFB PRE-FLIGHT / PREFLIGHT for available device controls.",
            "Snow, frost, ice and obstructions - CHECK; use the cold-weather supplement if needed.",
            "Oil/fuel quantities and sump/strainer water - REVIEW after loaded parked accounting; service, draining or repair only by a separate pilot decision.",
            "Aircraft-record warning, selector disagreement or unexplained fluid loss - HOLD DEPARTURE; see the expanded manual."
        ]],
        ["COCKPIT AND BEFORE START", [
            "Brakes and chocks - SECURE; gear - DOWN and latched; flaps - UP.",
            "Flight controls and trim - FREE and set; autopilot - OFF. Classic Sperry: blue lever AFT and both gyros CAGED before CART startup.",
            "Loaded fuel quantities, restored selectors and intended MAIN selections - VERIFY before reconfiguring; no LoVis crossfeed.",
            "Mixtures - IDLE CUT-OFF; propellers - HIGH RPM; throttles - START setting.",
            "Carburetor air COLD, blowers LOW; cowl flaps OPEN as required, actual openings CHECK. Supply hydraulics if movement is needed; do not trust selector position alone.",
            "Instruments, radios, warning test and oxygen if needed - CHECK.",
            "Engine covers and both oil cooler inlet plugs REMOVED; heater and hoses DISCONNECTED and clear; propeller areas CLEAR.",
            "CART - DEPLOY and select; both generators - OFF before either starter."
        ]],
        ["START - RIGHT, THEN LEFT", [
            "Selected engine booster pump - ON; fuel pressure - CHECK.",
            "Ignition - OFF. Starter - ENERGIZE and MESH; prime immediately through 12 blade passages.",
            "Ignition - BOTH while continuing to prime. The modeled additional 1-3 revolutions do not guarantee a catch.",
            "After firing, advance mixture to AUTO RICH while maintaining primer; release primer and starter when running is established.",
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
            "Park with cool brakes; brake SET and chocks PLACED. For hot brakes or wheel smoke, follow the expanded manual and defer equipment work requiring brake SET until safe.",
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
            "In moisture use FWD/AFT pitot heaters as needed; boots and carburetor heat are separate. MANIFOLD - NORMAL; both needles responsive. Frozen lines thaw after 30 seconds with ambient above 0 C or engine oil at least 40 C. Ground only: 600-800 RPM, BLEED ENG LINES up to 15 seconds, then NORMAL and confirm response.",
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
            "Frozen lines thaw after 30 seconds with ambient above 0 C or engine oil at least 40 C. Ground only: affected engine 600-800 RPM, BLEED ENG LINES up to 15 seconds, then NORMAL and confirm response.",
            "Do not depart with unreliable indications. In flight use remaining references and plan a suitable landing; no improvised airborne bleeding procedure."
        ]],
        ["PARKED LEAK / WATER / RECORD", [
            "Engines/starters STOPPED, brake SET, fuel selectors/boost pumps OFF. Before pan removal, compare oil/fuel, pan/ground amounts and sump/strainer water.",
            "Unexplained fuel loss or inadequate oil - NO START pending investigation. Drain/service/repair only if authorized; then recheck. Removing pans empties them; it does not refill oil or clean the ground.",
            "Ground spills and pan contents do not identify or correct the cause of leakage. Inspect and correct the leak.",
            "Aircraft-record or parked fuel warning - HOLD. Review the matching saved baseline; do not clear logs, delete records or force fluid quantities.",
            "Recovery requires the separate LoVis Testing add-on or support. If the pilot accepts current fuel, confirm recovery there; check owner readiness and establish an uncertain result before repeating an action."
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
    // @tester-begin
    const sperryNotes = "Classic independent servos: blue lever forward engages only after full animated travel; aft releases immediately. Normally leave the red isolation control ON and panel AP valve open. Modeled AP oil pressure follows left-engine RPM with both isolation controls open and adequate reservoir; it is independent of blue lever position and servo engagement. This pressure behavior is a simulator approximation, not confirmed plumbing for this cockpit. Align course and bank/pitch follow-up indices before engagement. Vacuum and oil are modeled gauge estimates, not measured needle positions; gyro timing and override threshold remain provisional. LoVis gyro care: cage both before CART startup and shutdown, uncage after suction/spin settle, then align before use. Wear persists: drift, lag, bounded hunting and seizure progress with condition. Failure effects gate these consequences; OFF retains wear. Inspect/overhaul SPERRY GYROS (PAIR) while safely parked with engines stopped. These care rules are selected simulation assumptions, not the supplied manual's uncaged-start procedure.";
    // @tester-end

    function readNativeSimVar(name, unit) {
        const reader = window.LovisAutomaticOwnerBrowser20261122;
        if (!reader || typeof reader.readSimVar !== "function")
            throw new Error("owner_simvar_reader_unavailable");
        return reader.readSimVar(name, unit);
    }

    async function copyText(text) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(text);
            return;
        }
        if (typeof document.execCommand !== "function") throw new Error("clipboard_unavailable");
        const input = document.createElement("textarea");
        input.value = text;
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

    function airframeName(title) {
        const metadata = window.LovisAutomaticOwnerMetadata20261122;
        const mapping = window.LovisAircraftIdentity20261204.resolve(metadata, title);
        return mapping ? mapping.airframe : null;
    }

    // @tester-begin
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

    // @tester-end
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

        async function nearestAirport(latitude, longitude, radius = 500000, identOnly = false) {
            if (typeof window.RegisterViewListener !== "function" ||
                !window.Coherent || typeof window.Coherent.call !== "function")
                throw new Error("facility_api_unavailable");
            await ensureListener();
            const sessionId = await window.Coherent.call("START_NEAREST_SEARCH_SESSION_WITH_STRUCT", 1);
            if (!Number.isSafeInteger(sessionId) || sessionId < 0)
                throw new Error("nearest_airport_session_invalid");
            const searchId = await window.Coherent.call("SEARCH_NEAREST", sessionId, latitude, longitude, radius, 1);
            if (!Number.isSafeInteger(searchId) || searchId < 0)
                throw new Error("nearest_airport_search_invalid");
            const searchKey = sessionId + ":" + searchId;
            let results = earlySearchResults.get(searchKey);
            if (results) earlySearchResults.delete(searchKey);
            else results = await waitForResult(searches, searchKey, "nearest_airport_search_timeout");
            const icao = Array.isArray(results.added) ? results.added[0] : null;
            if (!icao || typeof icao.ident !== "string" || !icao.ident.trim()) return null;
            if (identOnly) return { ident: icao.ident.trim(), name: null };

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
            this.lastLogStr = null;
            this.logPage = 0;
            this.timer = null;
            this.activeTab = "tab-dispatch";
            this.settingsPage = "realism";
            // @tester-begin
            this.testingPanel = "faults";
            // @tester-end
            this.supportOpen = false;
            this.supportCaptureVersion = 0;
            this.supportReport = null;
            this.flightSection = "active";
            this.mechanicReportPage = 0;
            this.openReportPage = 0;
            this.shopPage = "inspections";
            // @tester-begin
            this.diagnosticsSystem = "engine";
            this.avionicsSystem = "avionics";
            this.diagnosticErrors = new Set();
            // @tester-end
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
            this.safetyDevices = {};
            for (const device of ["Chocks", "Gust_Locks", "Pitot_Covers", "Gear_Pins", "Oil_Pans", "Oil_Cooler_Plug_1", "Oil_Cooler_Plug_2", "Engine_Covers"])
                this.safetyDevices[device] = { error: "", pending: false, awaiting: null };
            this.preheatRequestError = "";
            this.preheatRequestPending = false;
            this.preheatAwaiting = null;
            this.preheatMode = 2;
            this.cartRequestPending = false;
            this.cartAwaiting = null;
            this.cartRequestError = "";
            this.dispatchPage = "parking";
            this.servicePage = "preflight";
            this.flightPage = "live";
            this.checklistSection = null;
            this.planApplyPending = false;
            this.planDirty = new Set();
            this.planEditing = "";
            this.planTitle = "";
            this.planZone = "";
            this.planPassengerStation = -1;
            this.balancePanel = "loading";
            this.maintenanceItem = 1;
            this.serviceItem = window.LovisAutomaticOwnerMetadata20261122.serviceItems
                .findIndex(item => item.label === "SHIP BATTERY") + 1;
            this.supplyInspected = null;
            this.frostConfirmation = null;
            this.wearRequestPending = false;
            this.wearAwaiting = null;
            this.wearConfirmation = null;
            this.wearStatus = "";
            // @tester-begin
            this.shimmyConfirmation = null;
            this.shimmyPending = false;
            this.shimmyAwaiting = null;
            this.shimmyStatus = "";
            this.failureTestConfirmation = null;
            this.failureTestHazardConfirmation = null;
            this.failureTestPending = false;
            this.failureTestAwaiting = null;
            this.failureTestResetAwaiting = null;
            this.failureTestStatus = "";
            this.failureTestResetConfirmation = null;
            this.failureTestResetPending = false;
            this.failureTestTitle = "";
            this.failureTestSoundPending = false;
            this.failureTestSoundUntil = 0;
            this.failureTestSequenceIndex = 0;
            this.failureTestSequenceSynchronized = false;
            this.failureTestAwaitAcknowledgement = false;
            this.failureTestsArmed = false;
            this.failureTestsArmedTitle = "";
            this.failureTestSoundConfirmation = null;
            this.groundTireTestConfirmation = null;
            this.groundTireTestPending = false;
            this.groundTireTestAwaiting = null;
            this.groundTireTestStatus = "";
            this.testAlertsEnabled = false;
            // @tester-end
            this.importNames = new Map();
            this.firstRunTitle = "";
            this.firstRunPhase = "";
            this.recordProbeNext = 0;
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
        onUpdate() {}
        onClose() {
            this.onPause();
            this.parkingConfirmation = null;
            // @tester-begin
            this.clearGeneratorPreparation();
            // @tester-end
            if (this.washRequest) {
                this.washRequest = null;
                this.washStatus = "WASH STOPPED; CHECK NATIVE GRIME LEVELS. NO AUTOMATIC RETRY.";
            }
        }

        onAfterRender(node) {
            super.onAfterRender(node);
            const root = this.rootRef.instance;
            this.suppliesMarkup = this.maintenanceSuppliesMarkup = this.healthMarkup =
                this.inspectionMarkup = this.fluidsMarkup = this.maintenanceFluidsMarkup = null;
            this.gridClickHold = {};
            for (const [grid, attribute] of [["supplies", "supplyIndex"], ["fluids", "serviceItem"]]) {
                root.querySelector("#" + grid + "-grid").onmousedown = event => {
                    if (event.target && event.target.dataset && event.target.dataset[attribute] !== undefined)
                        this.gridClickHold[grid] = Date.now() + 1000;
                };
            }
            root.querySelectorAll(".lovis-tab-btn").forEach(btn => {
                btn.onclick = () => this.showTab(btn.dataset.tab);
            });
            this.showTab("tab-dispatch");
            this.mechanicOpening = true;
            root.addEventListener("click", () => { this.mechanicOpening = false; }, { capture: true });
            root.querySelector("#failure-effects").onclick = () => this.requestFailureEffects();
            // @tester-begin
            root.querySelector("#btn-shimmy-physical").onclick = () => this.requestPhysicalShimmy();
            // @tester-end
            root.querySelector("#settings-page-realism").onclick = () => this.showSettingsPage("realism");
            // @tester-begin
            root.querySelector("#settings-page-fault-tests").onclick = () => this.showSettingsPage("fault-tests");
            // @tester-end
            root.querySelector("#btn-support-open").onclick = () => this.openSupportReport();
            root.querySelector("#btn-first-run-support").onclick = () => this.openSupportReport();
            root.querySelector("#btn-support-close").onclick = () => this.closeSupportReport();
            root.querySelector("#btn-support-create").onclick = () => this.createSupportReport();
            root.querySelector("#btn-support-copy").onclick = () => this.copySupportReport();
            root.querySelector("#support-notes").oninput = () => this.invalidateSupportReport();
            // @tester-begin
            for (const panel of ["faults", "diagnostics", "condition", "maintenance", "shimmy", "generator", "recovery"])
                root.querySelector("#testing-panel-" + panel).onclick = () => this.showTestingPanel(panel);
            this.showTestingPanel(this.testingPanel);
            failureTestControls.forEach(([id]) => {
                root.querySelector("#test-fault-" + id).onclick = () => this.requestFailureTest(id);
            });
            failureTestIceControls.forEach(({ engine }) => {
                root.querySelector("#test-ice-enable-" + engine).onclick =
                    () => this.requestFailureIceEnable(engine);
                root.querySelector("#test-ice-level-" + engine).oninput =
                    event => this.requestFailureIceLevel(engine, event.target.value);
            });
            root.querySelector("#btn-fault-test-reset").onclick = () => this.requestFailureTestReset();
            root.querySelector("#btn-fault-test-ack").onclick = () => this.acknowledgeFailureTest();
            root.querySelector("#btn-fault-test-arm").onclick = () => this.toggleFailureTestsArmed();
            root.querySelector("#btn-tire-sound-test").onclick = () => this.requestTireSoundTest();
            root.querySelector("#btn-ground-tire-blow").onclick = () => this.requestGroundTireBlow();
            const testAlerts = root.querySelector("#test-alerts");
            try {
                const saved = window.localStorage.getItem("LOVIS_DC3_TEST_ALERTS");
                if (saved !== null && saved !== "0" && saved !== "1") throw new Error("invalid_test_alert_preference");
                this.testAlertsEnabled = saved === "1";
                testAlerts.checked = this.testAlertsEnabled;
            } catch (error) {
                console.error("LoVis test-alert preference unavailable", error);
                root.querySelector("#test-alerts-status").textContent = "TEST ALERT PREFERENCE UNAVAILABLE.";
            }
            testAlerts.onchange = () => {
                try {
                    const value = testAlerts.checked ? "1" : "0";
                    window.localStorage.setItem("LOVIS_DC3_TEST_ALERTS", value);
                    if (window.localStorage.getItem("LOVIS_DC3_TEST_ALERTS") !== value)
                        throw new Error("test_alert_preference_not_confirmed");
                    this.testAlertsEnabled = testAlerts.checked;
                    root.querySelector("#test-alerts-status").textContent = "TEST ALERT PREFERENCE SAVED ON THIS DEVICE.";
                } catch (error) {
                    console.error("LoVis test-alert preference could not be saved", error);
                    testAlerts.checked = this.testAlertsEnabled;
                    root.querySelector("#test-alerts-status").textContent = "PREFERENCE NOT SAVED.";
                }
                this.refresh();
            };
            // @tester-end
            this.showSettingsPage(this.settingsPage);
            root.querySelector("#wear-enabled").onclick = () => this.requestWearChange("Wear_Enabled");
            root.querySelector("#btn-wear-reset").onclick = () => this.requestWearChange("Wear_Reset");
            root.querySelector("#btn-wear-reset-cancel").onclick = () => {
                this.wearConfirmation = null;
                this.wearStatus = "RESET CANCELLED; AIRCRAFT UNCHANGED.";
                this.refresh();
            };
            for (const [id, , choices] of wearChoices) {
                const trigger = root.querySelector("#" + id + "-trigger");
                const menu = root.querySelector("#" + id + "-menu");
                trigger.onclick = () => {
                    const open = menu.hidden;
                    for (const [other] of wearChoices) {
                        root.querySelector("#" + other + "-menu").hidden = true;
                        root.querySelector("#" + other + "-trigger").setAttribute("aria-expanded", "false");
                    }
                    menu.hidden = !open;
                    trigger.setAttribute("aria-expanded", String(open));
                };
                root.querySelector("#" + id + "-cancel").onclick = () => {
                    menu.hidden = true;
                    trigger.setAttribute("aria-expanded", "false");
                };
                for (const [value, label] of choices) {
                    root.querySelector("#" + id + "-option-" + value).onclick = () => {
                        const input = root.querySelector("#" + id);
                        input.value = value;
                        trigger.textContent = label;
                        menu.hidden = true;
                        trigger.setAttribute("aria-expanded", "false");
                        this.refresh();
                    };
                }
            }
            // @tester-begin
            root.querySelectorAll(".lovis-system-btn").forEach(btn => {
                btn.onclick = () => this.selectDiagnosticsSystem(btn.dataset.system);
            });
            root.querySelectorAll(".lovis-avionics-btn").forEach(btn => {
                btn.onclick = () => this.selectAvionicsSystem(btn.dataset.system);
            });
            // @tester-end
            root.querySelector("#fluids-grid").ondblclick = event => {
                const item = event.target && event.target.dataset && event.target.dataset.serviceItem;
                if (item !== undefined) this.requestFluidService(item);
            };
            root.querySelector("#btn-parking-return").onclick = () => this.requestParkingReturn();
            root.querySelector("#flight-log-newer").onclick = () => {
                this.flightLogPage = Math.max(0, (this.flightLogPage || 0) - 1);
                this.refreshFlightLog();
            };
            root.querySelector("#flight-log-older").onclick = () => {
                this.flightLogPage = (this.flightLogPage || 0) + 1;
                this.refreshFlightLog();
            };
            root.querySelector("#flight-log-body").onclick = event => {
                const button = event.target && event.target.closest("[data-flight-index]");
                if (!button || !this.flightLogRows) return;
                const index = Number(button.dataset.flightIndex);
                if (!Number.isInteger(index) || index < 0 || index >= this.flightLogRows.length) return;
                const api = window.LovisFlightLog20261220;
                try {
                    if (SimVar.GetSimVarValue("TITLE", "string") !== this.flightLogTitle ||
                        api.read(api.key(this.flightLogTitle)) !== this.flightLogRaw) {
                        this.refreshFlightLog();
                        return;
                    }
                } catch (error) {
                    console.error("LoVis flight summary selection unavailable", error);
                    this.refreshFlightLog();
                    return;
                }
                this.showFlightSummary(this.flightLogRows[index]);
            };
            root.querySelector("#flight-summary-close").onclick = () => {
                root.querySelector("#flight-summary").hidden = true;
            };
            root.querySelector("#btn-parking-cancel").onclick = () => {
                this.parkingConfirmation = null;
                this.refreshParking();
            };
            flightChecklist.forEach((_section, index) => {
                root.querySelector("#checklist-section-" + index).onclick = () => this.showChecklistSection(index);
            });
            root.querySelector("#checklist-return").onclick = () => this.showChecklistMenu();
            this.showChecklistMenu();
            root.querySelector("#btn-troops").onclick = () => this.toggleTroops();
            for (const device of ["Chocks", "Gust_Locks", "Pitot_Covers", "Gear_Pins", "Oil_Pans", "Oil_Cooler_Plug_1", "Oil_Cooler_Plug_2", "Engine_Covers"])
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
            for (const [group, definition] of Object.entries(pageGroups)) {
                for (const [page, buttonId] of definition.pages) {
                    root.querySelector("#" + buttonId).onclick = () => {
                        this[definition.state] = page;
                        this.showSubPages();
                        if (group === "flightSection" && page === "squawks") this.refresh();
                    };
                }
            }
            root.querySelector("#btn-open-squawk-history").onclick = () => {
                this.shopPage = "log";
                this.showTab("tab-shop");
            };
            root.querySelector("#btn-view-mechanic-reports").onclick = () => {
                this.dispatchPage = "reports";
                this.showTab("tab-dispatch");
            };
            for (const kind of ["mechanic", "open"]) {
                root.querySelector("#" + kind + "-report-previous").onclick = () => this.changeReportPage(kind, -1);
                root.querySelector("#" + kind + "-report-next").onclick = () => this.changeReportPage(kind, 1);
            }
            for (const kind of ["system", "symptom"]) {
                root.querySelector("#pilot-" + kind + "-trigger").onclick = () => {
                    const menu = root.querySelector("#pilot-" + kind + "-menu");
                    const open = menu.hidden;
                    for (const other of ["system", "symptom"]) {
                        root.querySelector("#pilot-" + other + "-menu").hidden = true;
                        root.querySelector("#pilot-" + other + "-trigger").setAttribute("aria-expanded", "false");
                    }
                    menu.hidden = !open;
                    root.querySelector("#pilot-" + kind + "-trigger").setAttribute("aria-expanded", String(open));
                };
                root.querySelector("#pilot-" + kind + "-cancel").onclick = () => {
                    root.querySelector("#pilot-" + kind + "-menu").hidden = true;
                    root.querySelector("#pilot-" + kind + "-trigger").setAttribute("aria-expanded", "false");
                };
            }
            root.querySelector("#mechanic-reports").onclick = event => {
                const button = event.target.closest("[data-ack-report]");
                if (button) this.submitPilotSquawk("ack", button.dataset.ackReport);
            };
            for (const [system, , symptoms] of pilotSquawkSystems) {
                root.querySelector("#pilot-system-" + system).onclick = () => {
                    this.pilotSquawkSystem = system;
                    this.pilotSquawkSymptom = "";
                    root.querySelector("#pilot-system-menu").hidden = true;
                    root.querySelector("#pilot-system-trigger").setAttribute("aria-expanded", "false");
                    this.refreshPilotSquawkChoices();
                };
                symptoms.forEach((symptom, index) => {
                    root.querySelector("#pilot-symptom-" + system + "-" + index).onclick = () => {
                        this.pilotSquawkSymptom = symptom;
                        root.querySelector("#pilot-symptom-menu").hidden = true;
                        root.querySelector("#pilot-symptom-trigger").setAttribute("aria-expanded", "false");
                        this.refreshPilotSquawkChoices();
                    };
                });
            }
            this.refreshPilotSquawkChoices();
            root.querySelector("#btn-submit-pilot-squawk").onclick = () => this.submitPilotSquawk("open");
            root.querySelector("#pilot-squawk-reports").onclick = event => {
                const button = event.target.closest("[data-close-report]");
                if (button) this.submitPilotSquawk("close", button.dataset.closeReport);
                const recheck = event.target.closest("[data-recheck-report]");
                if (recheck) this.submitPilotSquawk("recheck", recheck.dataset.recheckReport);
            };
            for (const id of ["cruise-altitude", "cruise-weight"]) {
                root.querySelector("#" + id).value = "auto";
                root.querySelector("#" + id).onchange = () => this.refreshPlanning();
            }
            for (const panel of ["loading", "review"]) {
                root.querySelector("#balance-panel-" + panel).onclick = () => this.showBalancePanel(panel);
            }
            this.showBalancePanel(this.balancePanel);
            for (const zone of planning.cargoCompartments) {
                root.querySelector("#plan-zone-" + zone.name).onclick = () => {
                    if (root.querySelector("#plan-zone-" + zone.name).disabled) return;
                    this.planZone = zone.name;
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
                    const id = "plan-" + prefix + "-" + index;
                    const input = root.querySelector("#" + id);
                    input.value = "";
                    input.onfocus = () => { this.planEditing = id; };
                    input.oninput = () => { this.planDirty.add(id); this.refreshPlanning(); };
                    input.onblur = () => {
                        this.planEditing = "";
                        if (!String(input.value || "").trim() && !(input.validity && input.validity.badInput))
                            this.planDirty.delete(id);
                        this.refreshPlanning();
                    };
                });
            }
            root.querySelector("#plan-reset").onclick = () => {
                if (this.planApplyPending) return;
                this.planDirty.clear();
                this.planEditing = "";
                this.refreshPlanning();
            };
            root.querySelector("#plan-apply").onclick = () => this.applyLoadingPlan();
            // @tester-begin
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
            for (const interval of [25, 50, 100]) {
                root.querySelector("#test-inspection-" + interval).onclick = () => {
                    const name = interval === 25 ? "Hours_Since_Insp" : "Hours_Since_" + interval + "Hr_Insp";
                    const age = this.readServiceNumber("L:Lovis_" + name);
                    if (age === null || age < 0) {
                        root.querySelector("#inspection-action-status").textContent = "READING UNAVAILABLE; INSPECTION NOT REQUESTED.";
                        return;
                    }
                    this.requestShopAction("Inspection", interval);
                };
            }
            // @tester-end
            const requestSupplyFromGrid = event => {
                const index = event.target && event.target.dataset && event.target.dataset.supplyIndex;
                if (index === undefined) return;
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const supply = metadata.maintenanceSupplies[Number(index)];
                if (!supply) return;
                const item = metadata.serviceItems.findIndex(service => !service.transient && service.values &&
                    Object.prototype.hasOwnProperty.call(service.values, supply.name));
                if (item < 0) return;
                const checked = supply.name.startsWith("Fuel_")
                    ? metadata.maintenanceSupplies.filter(entry =>
                        Object.prototype.hasOwnProperty.call(metadata.serviceItems[item].values, entry.name))
                    : [supply];
                if (checked.some(entry => {
                    const value = this.readServiceNumber("L:Lovis_" + entry.name);
                    return value === null || value < 0 || value > entry.max;
                })) {
                    root.querySelector("#supply-work-status").textContent = "READING UNAVAILABLE; SERVICE NOT REQUESTED.";
                    return;
                }
                this.requestShopAction("Supply_Work", 101 + item);
            };
            root.querySelector("#supplies-grid").ondblclick = requestSupplyFromGrid;
            // @tester-begin
            for (const item of this.listedServiceItems())
                root.querySelector("#supply-item-" + item).onclick = () => this.selectSupplyItem(item);
            root.querySelector("#btn-supply-service").onclick = () => {
                const confirmation = this.supplyConfirmation;
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (!confirmation || confirmation.item !== this.serviceItem ||
                    !this.supplyInspected || this.supplyInspected.item !== this.serviceItem ||
                    this.supplyInspected.title !== title ||
                    confirmation.title !== title || Date.now() >= confirmation.expires ||
                    !this.supplyServiceReady(window.LovisAutomaticOwnerMetadata20261122.serviceItems[this.serviceItem - 1]))
                    return;
                this.supplyConfirmation = null;
                this.supplyInspected = null;
                this.requestShopAction("Supply_Work", 100 + this.serviceItem);
            };
            root.querySelector("#btn-supply-cancel").onclick = () => {
                this.supplyConfirmation = null;
                this.refresh();
            };
            // @tester-end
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
            // @tester-begin
            root.querySelector("#btn-ovh-sys").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Overhaul_Sys");
            // @tester-end
            for (const filter of ["ALL", "FLT", "MX", "SQK"]) {
                root.querySelector("#log-filter-" + filter).onclick = () => {
                    this.filter = filter;
                    this.logPage = 0;
                    this.lastLogStr = null;
                    root.querySelector("#log-entries").scrollTop = 0;
                    this.renderLog();
                };
            }
            root.querySelector("#log-page-previous").onclick = () => this.showLogPage(this.logPage - 1);
            root.querySelector("#log-page-next").onclick = () => this.showLogPage(this.logPage + 1);
            root.querySelector("#btn-copy-log").onclick = () => this.copyOwnerLog();
            root.querySelector("#btn-clear-log").onclick = () => this.clearOwnerLog();
            root.querySelector("#btn-first-run-create").onclick = () => this.initializeOwnerRecord();
            root.querySelector("#btn-first-run-help").onclick = () => {
                root.querySelector("#first-run-page").hidden=true;
                root.querySelector("#logbook-page").hidden=false;
            };
            // @tester-begin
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
            // @tester-end
            this.onOpen();
        }

        // @tester-begin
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
                const receipt = await this.logClient.recoverParkedLeak(prepared.review, prepared.fuel);
                status.textContent = receipt.status === "parked_recovered_resume" ?
                    "CURRENT FUEL ACCEPTED; UNCERTAIN INTERVAL SKIPPED. OWNER RESTART REQUESTED; VERIFY OWNER READY." :
                    "CURRENT FUEL ACCEPTED; UNCERTAIN INTERVAL SKIPPED. RELOAD AIRCRAFT.";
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

        // @tester-end
        openSupportReport() {
            const root = this.rootRef.getOrDefault();
            this.supportReturnFirstRun = !root.querySelector("#first-run-page").hidden;
            this.supportOpen = true;
            root.querySelector("#first-run-page").hidden = true;
            root.querySelector("#logbook-page").hidden = true;
            root.querySelector("#support-page").hidden = false;
        }

        closeSupportReport() {
            const root = this.rootRef.getOrDefault();
            this.supportOpen = false;
            this.invalidateSupportReport();
            root.querySelector("#support-page").hidden = true;
            root.querySelector("#first-run-page").hidden = !this.supportReturnFirstRun;
            root.querySelector("#logbook-page").hidden = this.supportReturnFirstRun;
        }

        invalidateSupportReport() {
            this.supportCaptureVersion++;
            this.supportReport = null;
            const root = this.rootRef.getOrDefault();
            root.querySelector("#support-preview").value = "";
            root.querySelector("#btn-support-copy").disabled = true;
            root.querySelector("#btn-support-create").disabled = false;
            root.querySelector("#support-status").textContent = "CREATE A NEW REPORT TO CAPTURE CURRENT READINGS.";
        }

        async createSupportReport() {
            const root = this.rootRef.getOrDefault();
            const notes = root.querySelector("#support-notes").value;
            const status = root.querySelector("#support-status");
            const version = ++this.supportCaptureVersion;
            this.supportReport = null;
            root.querySelector("#support-preview").value = "";
            root.querySelector("#btn-support-copy").disabled = true;
            root.querySelector("#btn-support-create").disabled = true;
            status.textContent = "CAPTURING READ-ONLY REPORT...";
            try {
                if (typeof notes !== "string" || notes.length > 2000) throw new Error("notes_exceed_2000_characters");
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (typeof title !== "string" || !title.trim()) throw new Error("aircraft_title_unavailable");
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const definitions = [
                    ["L:Lovis_Persistence_Ready","number"], ["L:Lovis_Persistence_Stop_Reason","number"],
                    ["L:Lovis_FailureEffects_Disabled","number"], ["L:Lovis_FailureEffects_Status","number"],
                    ["SIM ON GROUND","bool"], ["IS SLEW ACTIVE","bool"], ["MOTION SIMULATION","bool"],
                    ["BRAKE PARKING INDICATOR","bool"], ["GROUND VELOCITY","knots"],
                    ["INDICATED ALTITUDE","feet"], ["AIRSPEED INDICATED","knots"],
                    ["AMBIENT TEMPERATURE","celsius"], ["SUCTION PRESSURE","inHg"],
                    ["ELECTRICAL MASTER BATTERY:Main_Battery","bool"],
                    ["ELECTRICAL MASTER BATTERY:Battery_Cart","bool"],
                    ["EXTERNAL POWER ON:External_Power","bool"],
                    ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS","volts"],
                    ["ELECTRICAL BATTERY LOAD:Main_Battery","amperes"],
                    ["L:Lovis_Calc_Bus_Volts","number"], ["L:Lovis_Hyd_System_Pressure_Psi","number"],
                    ["L:Lovis_Sperry_Status","number"], ["L:Lovis_Tailwheel_Shimmy_Status","number"],
                    ["L:LeftFuelSelector","number"], ["L:RightFuelSelector","number"],
                    ["FUEL TANK LEFT MAIN QUANTITY","gallons"], ["FUEL TANK RIGHT MAIN QUANTITY","gallons"],
                    ["FUEL TANK CENTER QUANTITY","gallons"], ["FUEL TANK CENTER2 QUANTITY","gallons"],
                    ["GEAR LEFT POSITION","percent"], ["GEAR RIGHT POSITION","percent"]
                ];
                for (const i of [1, 2]) {
                    for (const [name, unit] of [
                        ["GENERAL ENG RPM:","rpm"], ["GENERAL ENG COMBUSTION:","bool"],
                        ["RECIP ENG MANIFOLD PRESSURE:","inHg"], ["ENG OIL PRESSURE:","psi"],
                        ["ENG OIL TEMPERATURE:","celsius"], ["ENG CYLINDER HEAD TEMPERATURE:","celsius"],
                        ["GENERAL ENG THROTTLE LEVER POSITION:","percent"], ["GENERAL ENG PROPELLER LEVER POSITION:","percent"],
                        ["ENG FAILED:","bool"], ["GENERAL ENG MASTER ALTERNATOR:","bool"],
                        ["GENERAL ENG FUEL PUMP SWITCH:","bool"], ["GENERAL ENG FUEL PUMP ON:","bool"]
                    ]) definitions.push([name + i, unit]);
                    const generator = i === 1 ? "LH_Alternator" : "RH_Alternator";
                    definitions.push(["ELECTRICAL GENERATOR VOLTAGE:" + generator,"volts"],
                        ["ELECTRICAL GENERATOR AMPS:" + generator,"amperes"],
                        ["L:DUCKWORKS_SWITCH_DC_GEN" + i + "_Position","number"]);
                    for (const [name, unit] of [
                        ["L:Lovis_Gen" + i + "_Online","bool"], ["L:Lovis_Fail_Eng" + i,"bool"],
                        ["L:Lovis_Fail_Gen" + i,"bool"], ["L:Lovis_Eng" + i + "_Governor_Runaway","bool"]
                    ]) definitions.push([name, unit]);
                }
                const readings = definitions.map(([name, unit]) => {
                    try {
                        let value = readNativeSimVar(name, unit);
                        if (unit === "bool" && typeof value === "boolean") value = value ? 1 : 0;
                        if (!Number.isFinite(value) || (unit === "bool" && value !== 0 && value !== 1))
                            throw new Error("invalid_value");
                        return { name, unit, value };
                    } catch (error) {
                        return { name, unit, value: null, error: String(error.message || error) };
                    }
                });
                let owner;
                try {
                    if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                    const receipt = await this.logClient.read();
                    if (receipt.title !== title) throw new Error("owner_title_mismatch");
                    if (receipt.status !== "log_read") {
                        owner = { status: receipt.status || "unavailable", error: "owner_record_unavailable" };
                    } else {
                        if (!metadata || !Array.isArray(metadata.fields) || !Array.isArray(metadata.controls) ||
                            !receipt.state || !Array.isArray(receipt.state.values) || !Array.isArray(receipt.state.controls) ||
                            !Array.isArray(receipt.state.log) || receipt.state.values.length !== metadata.fields.length ||
                            receipt.state.controls.length !== metadata.controls.length ||
                            !Number.isSafeInteger(receipt.sequence) || receipt.sequence < 0 ||
                            !receipt.state.values.every(Number.isFinite) || !receipt.state.controls.every(Number.isFinite) ||
                            !receipt.state.log.every(entry => typeof entry === "string"))
                            throw new Error("invalid_owner_record");
                        owner = {
                            status: "available", sequence: receipt.sequence,
                            fields: metadata.fields.map((name, index) => ({ name, value: receipt.state.values[index] })),
                            controls: metadata.controls.map((name, index) => ({ name, value: receipt.state.controls[index] })),
                            log: receipt.state.log.slice()
                        };
                    }
                } catch (error) {
                    owner = { status: "unavailable", error: String(error.message || error) };
                }
                if (SimVar.GetSimVarValue("TITLE", "string") !== title) throw new Error("aircraft_changed_during_capture");
                if (version !== this.supportCaptureVersion || !this.supportOpen) return;
                const partial = owner.status !== "available" || readings.some(reading => reading.error) ||
                    !metadata || typeof metadata.packageVersion !== "string" ||
                    typeof metadata.efbSourceId !== "string";
                this.supportReport = JSON.stringify({
                    format: "lovis-support-report-v1", capturedUtc: new Date().toISOString(),
                    packageVersion: metadata && metadata.packageVersion || null,
                    efbSourceId: metadata && metadata.efbSourceId || null,
                    aircraftTitle: title, notes,
                    warning: "READ ONLY; NON-ATOMIC SNAPSHOT. MAY CONTAIN HIDDEN FAULTS AND PILOT LOG TEXT.",
                    completeness: partial ? "partial" : "complete", readings, owner
                }, null, 2);
                root.querySelector("#support-preview").value = this.supportReport;
                root.querySelector("#btn-support-copy").disabled = false;
                status.textContent = partial ?
                    "PARTIAL REPORT READY. REVIEW UNAVAILABLE ITEMS AND PRIVATE OR HIDDEN INFORMATION BEFORE SHARING." :
                    "REPORT READY. REVIEW PRIVATE OR HIDDEN INFORMATION BEFORE SHARING.";
            } catch (error) {
                if (version === this.supportCaptureVersion) {
                    console.error("LoVis support report capture failed", error);
                    status.textContent = "REPORT NOT CREATED: " + String(error.message || error);
                }
            } finally {
                if (version === this.supportCaptureVersion) root.querySelector("#btn-support-create").disabled = false;
            }
        }

        async copySupportReport() {
            const root = this.rootRef.getOrDefault();
            const report = this.supportReport;
            try {
                if (!report) throw new Error("support_report_unavailable");
                await copyText(report);
                if (this.supportReport !== report) throw new Error("support_report_changed_during_copy");
                root.querySelector("#support-status").textContent =
                    "REPORT COPIED. PASTE INTO A TEXT FILE; REVIEW BEFORE SHARING.";
            } catch (error) {
                console.error("LoVis support report copy failed", error);
                root.querySelector("#support-status").textContent =
                    "COPY FAILED: " + String(error.message || error) + ". SELECT AND COPY THE REPORT BELOW.";
            }
        }

        // @tester-begin
        async copyGeneratorSnapshot() {
            const status = this.rootRef.getOrDefault().querySelector("#generator-preparation-status");
            try {
                if (!this.generatorSnapshot) throw new Error("generator_snapshot_unavailable");
                const copiedSnapshot = this.generatorSnapshot, prepared = this.generatorPrepared;
                await copyText(copiedSnapshot);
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

        // @tester-end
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
        // @tester-begin
        requestMaintenance(command) {
            if (this.maintenanceStatus() !== "ready") {
                this.refresh();
                return;
            }
            SimVar.SetSimVarValue(command, "bool", 1);
        }
        // @tester-end
        async requestFluidService(id) {
            const items = {
                Oil1: ["L:Lovis_Eng1_Oil_Gal", 29],
                Oil2: ["L:Lovis_Eng2_Oil_Gal", 29],
                Hyd: ["L:Lovis_Hyd_Fluid_Pct", 100],
                Battery: ["L:Lovis_Battery_Charge_Pct", 100]
            };
            const item = items[id], root = this.rootRef.getOrDefault();
            if (!root || !item) return;
            const report = message => {
                this.fluidServiceFeedback = message;
                this.fluidServiceFeedbackUntil = Date.now() + 10000;
                root.querySelector("#ramp-status").textContent = message;
            };
            const value = this.readServiceNumber(item[0]);
            if (!this.inspectionReady() || value === null || value < 0 || value > item[1]) {
                report("SERVICE LOCKED: CHECK READING, PARK, SET BRAKE, STOP ENGINES AND UNPAUSE.");
                return;
            }
            if (this.fluidServicePending) {
                report("SERVICE REQUEST IN PROGRESS; WAIT.");
                return;
            }
            const command = "L:Lovis_Cmd_Service_" + id;
            const active = this.readServiceNumber(command, "bool");
            if (active !== 0) {
                report(active === 1 ? "SELECTED ITEM SERVICE ALREADY IN PROGRESS." :
                    "SERVICE STATUS UNAVAILABLE; REQUEST NOT SENT.");
                return;
            }
            this.fluidServicePending = true;
            try {
                await SimVar.SetSimVarValue(command, "bool", 1);
                report("SERVICE REQUEST SENT; CHECK THE SELECTED READING.");
            } catch (error) {
                console.error("LoVis fluid service request failed", error);
                report("SERVICE REQUEST FAILED; CHECK AIRCRAFT. NO AUTOMATIC RETRY. " +
                    String(error.message || error));
            } finally {
                this.fluidServicePending = false;
            }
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
        showFlightSummary(entry) {
            const root = this.rootRef.getOrDefault(), panel = root.querySelector("#flight-summary");
            const data = entry.summary, api = window.LovisFlightLog20261220;
            let html = `<div class="lovis-sec-hdr">SESSION SUMMARY — ${escapeText(entry.date.slice(0, 10))} ${escapeText(entry.date.slice(11, 19))} UTC</div>`;
            if (!data) {
                html += '<div class="lovis-note">DETAILS NOT RECORDED FOR THIS SESSION.</div>';
            } else {
                html += '<div class="lovis-note">READ ONLY; MAY REVEAL HIDDEN FAILURES. ' +
                    'CONDITION CHANGES DO NOT ESTABLISH CAUSE. EVENTS ARE NOT CONTINUOUS TELEMETRY.</div>';
                if (data.incomplete || data.truncated || !data.start || !data.end ||
                    data.start.some(value => value === null) || (data.end && data.end.some(value => value === null)))
                    html += '<div class="lovis-note ink-warn">INCOMPLETE SESSION OR CONDITION DATA; EVENTS MAY BE MISSING.</div>';
                html += '<div class="lovis-sec-hdr">CONDITION: START → END</div><div class="lovis-grid">';
                html += api.conditionFields.map(([label, , unit], index) => {
                    const value = sample => sample && sample[index] !== null ?
                        unit === "GAL" ? displayFluid(sample[index], " GAL") :
                            displayNumber(sample[index], 1) + " " + unit : "UNKNOWN";
                    return `<div class="lovis-row"><span>${escapeText(label)}</span><span>${value(data.start)} → ${value(data.end)}</span></div>`;
                }).join("") + "</div>";
                html += '<div class="lovis-sec-hdr">RECORDED EVENTS</div>';
                html += data.events.length ? data.events.map(event => `<div class="lovis-note">${escapeText(event)}</div>`).join("") :
                    '<div class="lovis-note">NO SELECTED EVENTS RECORDED; THIS DOES NOT PROVE NONE OCCURRED.</div>';
                const guidance = [];
                if (data.events.some(event => /_OIL_TEMP:/.test(event)))
                    guidance.push("MONITOR OIL TEMPERATURE AND REVIEW COOLING AND POWER SETTINGS.");
                if (data.events.some(event => /_LOW_OIL_PRESSURE:/.test(event)))
                    guidance.push("REVIEW LOW OIL PRESSURE AND INSPECT BEFORE FURTHER FLIGHT.");
                if (data.events.some(event => /_COLD_TAKEOFF:/.test(event)))
                    guidance.push("REVIEW ENGINE WARM-UP BEFORE APPLYING TAKEOFF POWER.");
                if (data.events.some(event => /TIRE BLOWN/.test(event)))
                    guidance.push("INSPECT THE AFFECTED TIRE AND REPLACE IF REQUIRED.");
                if (data.events.some(event => /HARD_LDG_FPM:/.test(event)))
                    guidance.push("REVIEW LANDING TECHNIQUE AND INSPECT FOR LANDING DAMAGE.");
                if (data.events.some(event => /(?:FLAP_IAS:|GEAR_IAS:)/.test(event)))
                    guidance.push("REVIEW FLAP AND GEAR OPERATING SPEEDS.");
                if (data.events.some(event => /BRAKE .* FADE/.test(event)))
                    guidance.push("ALLOW BRAKES TO COOL AND REVIEW BRAKING TECHNIQUE.");
                if (data.events.some(event => /TAKEOFF WITH AIRFRAME FROST/.test(event)))
                    guidance.push("REMOVE AIRFRAME FROST BEFORE TAKEOFF.");
                if (data.events.some(event => /_LEAN_POWER:/.test(event)))
                    guidance.push("REVIEW MIXTURE AND POWER SETTINGS AGAINST THE MANUAL.");
                html += '<div class="lovis-sec-hdr">PILOT GUIDANCE</div>' +
                    (guidance.length ? guidance.map(text => `<div class="lovis-note">${text}</div>`).join("") :
                        '<div class="lovis-note">NO AUTOMATED GUIDANCE FOR RECORDED EVENTS. CONSULT THE MANUAL.</div>');
            }
            root.querySelector("#flight-summary-content").innerHTML = html;
            this.flightSummarySelection = JSON.stringify(entry);
            panel.hidden = false;
        }

        refreshFlightLog() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const body = root.querySelector("#flight-log-body");
            const status = root.querySelector("#flight-log-status");
            const newer = root.querySelector("#flight-log-newer");
            const older = root.querySelector("#flight-log-older");
            newer.disabled = older.disabled = true;
            try {
                const ownerStatus = this.readServiceNumber("L:Lovis_FlightLog_Status");
                if (ownerStatus === 5) throw new Error("recording_stopped");
                if (ownerStatus !== 1) {
                    status.textContent = "FLIGHT LOG WAITING FOR AIRCRAFT OWNER.";
                    body.innerHTML = "";
                    this.flightLogRows = null;
                    root.querySelector("#flight-summary").hidden = true;
                    return;
                }
                const title = SimVar.GetSimVarValue("TITLE", "string");
                const api = window.LovisFlightLog20261220;
                const raw = api.read(api.key(title));
                const data = api.parse(raw, title);
                const count = this.readServiceNumber("L:Lovis_FlightLog_Count");
                if (count === null || count !== data.flights.length + (data.active ? 1 : 0))
                    throw new Error("flight_log_storage_not_synchronized");
                if (!this.flightLogNames) this.flightLogNames = new Map();
                if (this.flightLogTitle !== title) {
                    this.flightLogTitle = title;
                    this.flightLogNames.clear();
                    this.flightLogPage = 0;
                    root.querySelector("#flight-summary").hidden = true;
                }
                if (this.flightSummarySelection &&
                    !data.flights.some(entry => JSON.stringify(entry) === this.flightSummarySelection))
                    root.querySelector("#flight-summary").hidden = true;
                this.flightLogRaw = raw;
                const pageCount = Math.max(1, Math.ceil(data.flights.length / 10));
                this.flightLogPage = Math.max(0, Math.min(this.flightLogPage || 0, pageCount - 1));
                const rows = data.flights.slice(this.flightLogPage * 10, this.flightLogPage * 10 + 10);
                this.flightLogRows = rows;
                const label = point => {
                    if (!point) return "UNKNOWN";
                    const key = point.latitude.toFixed(5) + "," + point.longitude.toFixed(5);
                    return this.flightLogNames.has(key) ? this.flightLogNames.get(key) : "LOOKING UP";
                };
                body.innerHTML = rows.length ? rows.map((entry, index) => {
                    const minutes = Math.round(entry.seconds / 60);
                    return `<tr><td><button type="button" class="lovis-mini-btn" data-flight-index="${index}">${escapeText(entry.date.slice(0, 10))}<br>${escapeText(entry.date.slice(11, 19))} UTC</button></td>` +
                        `<td>${escapeText(label(entry.departure))}</td><td>${escapeText(label(entry.destination))}</td>` +
                        `<td>${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}` +
                        (entry.interrupted ? " *" : "") + "</td>" +
                        `<td>${entry.airborne === true ? "FLIGHT" : entry.airborne === false && !entry.interrupted ? "MAINT" : "UNKNOWN"}</td></tr>`;
                }).join("") : `<tr><td colspan="5">NO COMPLETED ENGINE-RUNNING LEGS</td></tr>`;
                status.textContent = (data.active ? "ENGINE-RUNNING LEG IN PROGRESS. " : "") +
                    `PAGE ${this.flightLogPage + 1} / ${pageCount}. ` +
                    "MAINT: NO TAKEOFF OBSERVED. HOBBS: ENGINE-RUNNING TIME INCLUDING GROUND; * MEANS INTERRUPTED. AIRPORTS ARE APPROXIMATE.";
                newer.disabled = this.flightLogPage === 0;
                older.disabled = this.flightLogPage >= pageCount - 1;
                this.flightLogError = null;
                if (!this.flightLogLookupPending) {
                    const point = [].concat(...rows.map(entry => [entry.departure, entry.destination])).find(value => {
                        if (!value) return false;
                        const key = value.latitude.toFixed(5) + "," + value.longitude.toFixed(5);
                        return !this.flightLogNames.has(key);
                    });
                    if (point) {
                        const key = point.latitude.toFixed(5) + "," + point.longitude.toFixed(5);
                        const lookupTitle = title;
                        this.flightLogLookupPending = true;
                        parkingAirportLookup.nearestAirport(point.latitude, point.longitude, 10000, true).then(result => {
                            if (this.flightLogTitle === lookupTitle)
                                this.flightLogNames.set(key, result ? result.ident : "UNKNOWN");
                        }, error => {
                            console.error("LoVis flight log airport lookup failed", error);
                            if (this.flightLogTitle === lookupTitle) this.flightLogNames.set(key, "UNKNOWN");
                        }).then(() => { this.flightLogLookupPending = false; this.refreshFlightLog(); });
                    }
                }
            } catch (error) {
                const message = String(error.message || error);
                if (this.flightLogError !== message) console.error("LoVis flight log unavailable", error);
                this.flightLogError = message;
                status.textContent = "FLIGHT LOG UNAVAILABLE: " + message;
                body.innerHTML = "";
                this.flightLogRows = null;
                root.querySelector("#flight-summary").hidden = true;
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
        preheatVariant() {
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const identity = window.LovisAircraftIdentity20261204;
            const title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
            const mapping = metadata && identity && identity.resolve(metadata, title);
            return mapping ? mapping.variant.toLowerCase() : null;
        }
        preheatCoversReady() {
            const variant = this.preheatVariant();
            return variant === "retrofit" || (variant === "classic" &&
                this.readServiceNumber("L:Lovis_Engine_Covers_Installed") === 1 &&
                [1, -1].includes(this.readServiceNumber("L:Lovis_Engine_Covers_Status")) &&
                this.readServiceNumber("L:Lovis_Engine_Covers_Request") === 0);
        }
        inspectionReady() {
            return this.preheatReady() && this.readServiceNumber("MOTION SIMULATION", "bool") === 1 &&
                [1, 2].every(id => this.readServiceNumber("GENERAL ENG RPM:" + id, "rpm") === 0);
        }
        supplyServiceReady(item) {
            if (!item || !this.inspectionReady()) return false;
            for (const side of ["Left", "Right", "Tail"]) {
                if (!(("Tire_" + side + "_Psi") in item.values) || ("Tire_" + side + "_Health") in item.values) continue;
                const health = this.readServiceNumber("L:Lovis_Tire_" + side + "_Health");
                const pressure = this.readServiceNumber("L:Lovis_Tire_" + side + "_Psi");
                if (health === null || pressure === null || health < 0 || health > 100 || pressure < 0 || pressure > 120 ||
                    (health === 0 && pressure <= (side === "Tail" ? 4.75 : 5.75))) return false;
            }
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
        // @tester-begin
        async requestPhysicalShimmy() {
            if(this.shimmyPending||this.shimmyAwaiting)return;
            const name="L:Lovis_Tailwheel_Shimmy_Physical_Enabled";
            const enabled=this.readServiceNumber(name);
            let title="";
            try {title=typeof SimVar!=="undefined"?SimVar.GetSimVarValue("TITLE","string"):"";}
            catch(error) {
                console.error("LoVis physical shimmy title read failed",error);
                this.shimmyConfirmation=null;this.shimmyStatus="AIRCRAFT IDENTITY UNAVAILABLE; NO CHANGE SENT.";
                this.refresh();return;
            }
            const speed=this.readServiceNumber("GROUND VELOCITY","knots");
            const safe=this.inspectionReady()&&speed!==null&&speed>=0&&speed<0.5&&
                this.readServiceNumber("L:Lovis_Preheat_Classic")===1;
            if(enabled!==0&&enabled!==1) {
                this.shimmyStatus="SETTING UNAVAILABLE; NO CHANGE SENT.";
                this.refresh();return;
            }
            if(enabled===0) {
                if(this.readServiceNumber("L:Lovis_Tailwheel_Shimmy_Physical_Available")!==1) {
                    this.shimmyConfirmation=null;
                    this.shimmyStatus="PHYSICAL SHIMMY FRAME CALLBACK UNAVAILABLE; NO CHANGE SENT.";
                    this.refresh();return;
                }
                if(!safe||!title||this.ownerReceipt.title!==title) {
                    this.shimmyConfirmation=null;
                    this.shimmyStatus="ENABLE ONLY PARKED, BRAKE SET, ENGINES STOPPED, CLASSIC OWNER READY.";
                    this.refresh();return;
                }
                if(!this.shimmyConfirmation||this.shimmyConfirmation.title!==title||Date.now()>=this.shimmyConfirmation.expires) {
                    this.shimmyConfirmation={title,expires:Date.now()+15000};
                    this.shimmyStatus="CONFIRM WITHIN 15 SECONDS: EXPERIMENTAL PHYSICAL YAW VIBRATION; MAY AFFECT TAXI.";
                    this.refresh();return;
                }
            }
            this.shimmyConfirmation=null;
            this.shimmyPending=true;
            try {
                await SimVar.SetSimVarValue(name,"number",1-enabled);
                this.shimmyAwaiting={value:1-enabled,title,expires:Date.now()+5000};
                this.shimmyStatus="REQUEST SENT; WAITING FOR SETTING ACKNOWLEDGEMENT.";
            } catch(error) {
                console.error("LoVis physical shimmy setting failed",error);
                this.shimmyStatus="SETTING FAILED; NO AUTOMATIC RETRY. "+String(error.message||error);
            } finally {
                this.shimmyPending=false;this.refresh();
            }
        }

        // @tester-end
        async requestWearChange(command) {
            if (this.wearRequestPending || this.wearAwaiting) return;
            const root = this.rootRef.getOrDefault();
            const title = SimVar.GetSimVarValue("TITLE", "string");
            const receipt = this.readServiceNumber("L:Lovis_" + command + "_Receipt");
            let request;
            const enabled = this.readServiceNumber("L:Lovis_Wear_Enabled");
            if (command === "Wear_Enabled") {
                if (![0, 1].includes(enabled)) {
                    this.wearStatus = "WEAR SETTING UNAVAILABLE.";
                    this.refresh();
                    return;
                }
                request = enabled === 1 ? 1 : 2;
            } else if (command === "Wear_Reset") {
                if (enabled !== 0) {
                    this.wearConfirmation = null;
                    this.wearStatus = "TURN WEAR & TEAR OFF BEFORE RESETTING SYSTEMS.";
                    this.refresh();
                    return;
                }
                request = 1;
            } else throw new Error("invalid_wear_command");
            if (!this.inspectionReady() || typeof title !== "string" || !title.trim() ||
                !Number.isSafeInteger(receipt) || receipt < 0) {
                this.wearStatus = "SETTING LOCKED: PARK, SET BRAKE, STOP BOTH ENGINES AND UNPAUSE.";
                this.refresh();
                return;
            }
            if (command === "Wear_Reset") {
                const key = title + ":" + request;
                if (!this.wearConfirmation || this.wearConfirmation.key !== key || Date.now() >= this.wearConfirmation.expires) {
                    this.wearConfirmation = { key, title, expires: Date.now() + 15000 };
                    this.wearStatus = "CONFIRM WITHIN 15 SECONDS: RESTORE CONDITION AND CLEAR LOVIS FAULTS. SUPPLIES, HOURS, LOGS AND CONTROLS STAY.";
                    this.refresh();
                    return;
                }
            }
            this.wearConfirmation = null;
            this.wearRequestPending = true;
            this.wearStatus = "REQUEST SENT; WAITING FOR AIRCRAFT.";
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_Cmd_" + command, "number", request);
                this.wearAwaiting = { command, receipt, title, expires: Date.now() + 15000 };
            } catch (error) {
                console.error("LoVis wear request failed", error);
                this.wearStatus = "REQUEST FAILED; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                this.wearRequestPending = false;
                this.refresh();
            }
        }

        async requestFailureEffects() {
            if (this.failureEffectsRequestPending || this.failureEffectsAwaiting) return;
            this.failureEffectsRequestError = "";
            const title = SimVar.GetSimVarValue("TITLE", "string");
            const disabled = this.readServiceNumber("L:Lovis_FailureEffects_Disabled");
            const status = this.readServiceNumber("L:Lovis_FailureEffects_Status");
            const receipt = this.readServiceNumber("L:Lovis_FaultEffects_Receipt");
            if (![0, 1].includes(disabled) || ![1, 2, 4, 6, 7, 8, 9].includes(status) ||
                !this.inspectionReady() || typeof title !== "string" || !title.trim() ||
                !Number.isSafeInteger(receipt) || receipt < 0) {
                this.failureEffectsRequestError = "SETTING LOCKED: PARK, STOP BOTH ENGINES FULLY AND SET BRAKE.";
                this.refresh();
                return;
            }
            const activating = disabled === 1 && status !== 9;
            if (activating && (!this.failureEffectsConfirmation || this.failureEffectsConfirmation.title !== title ||
                Date.now() >= this.failureEffectsConfirmation.expires)) {
                this.failureEffectsConfirmation = { title, expires: Date.now() + 15000 };
                this.refresh();
                return;
            }
            this.failureEffectsConfirmation = null;
            this.failureEffectsRequestPending = true;
            this.refresh();
            try {
                await SimVar.SetSimVarValue("L:Lovis_FailureEffects_Request", "number", activating ? 555 : 2);
                this.failureEffectsAwaiting = { receipt, title, expires: Date.now() + 15000 };
            } catch (error) {
                console.error("LoVis failure-effects request could not be sent", error);
                this.failureEffectsRequestError = "REQUEST FAILED: " + String(error.message || error);
            } finally {
                this.failureEffectsRequestPending = false;
                this.refresh();
            }
        }

        // @tester-begin
        showTestingPanel(panel) {
            const root = this.rootRef.getOrDefault();
            if (!root || !["faults", "diagnostics", "condition", "maintenance", "shimmy", "generator", "recovery"].includes(panel)) return;
            this.testingPanel = panel;
            for (const id of ["faults", "diagnostics", "condition", "maintenance", "shimmy", "generator", "recovery"]) {
                const selected = id === panel;
                root.querySelector("#testing-content-" + id).hidden = !selected;
                const button = root.querySelector("#testing-panel-" + id);
                button.classList[selected ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", String(selected));
            }
            root.classList[this.diagnosticsOpen() ? "add" : "remove"]("lovis-diagnostics-open");
            this.refreshActivePage();
        }

        showSettingsPage(page) {
            if (!["realism", "fault-tests"].includes(page))
                throw new Error("invalid_settings_page:" + page);
            this.settingsPage = page;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            for (const [id, value] of [
                ["settings-realism", "realism"],
                ["settings-fault-tests", "fault-tests"]
            ]) root.querySelector("#" + id).hidden = value !== page;
            for (const [id, value] of [
                ["settings-page-realism", "realism"],
                ["settings-page-fault-tests", "fault-tests"]
            ]) {
                const button = root.querySelector("#" + id);
                if (value === page) button.classList.add("active");
                else button.classList.remove("active");
                button.setAttribute("aria-pressed", value === page ? "true" : "false");
            }
            root.classList[this.diagnosticsOpen() ? "add" : "remove"]("lovis-diagnostics-open");
            this.refreshActivePage();
        }

        failureTestReady() {
            const title = SimVar.GetSimVarValue("TITLE", "string");
            return typeof title === "string" && title.trim().length > 0 &&
                this.ownerReceipt && title === this.ownerReceipt.title &&
                this.readServiceNumber("L:Lovis_Persistence_Ready") === 2 &&
                this.readServiceNumber("MOTION SIMULATION", "bool") === 1;
        }

        failureTestCanArm() {
            const overridesOff = failureTestControls.every(([, , name]) => this.readServiceNumber(name) === 0) &&
                failureTestIceControls.every(control =>
                    this.readServiceNumber(control.enabled) === 0 &&
                    this.readServiceNumber(control.value) === 0) &&
                this.readServiceNumber("L:Lovis_Test_Tire_Blowout_Pulse") === 0;
            return this.failureTestReady() &&
                this.readServiceNumber("SIM ON GROUND", "bool") === 1 &&
                this.readServiceNumber("BRAKE PARKING INDICATOR", "bool") === 1 &&
                this.readServiceNumber("IS SLEW ACTIVE", "bool") === 0 &&
                this.readServiceNumber("GROUND VELOCITY", "knots") !== null &&
                this.readServiceNumber("GROUND VELOCITY", "knots") >= 0 &&
                this.readServiceNumber("GROUND VELOCITY", "knots") <= 0.5 &&
                overridesOff;
        }

        toggleFailureTestsArmed() {
            if (this.failureTestsArmed) {
                this.failureTestsArmed = false;
                this.failureTestsArmedTitle = "";
                this.failureTestConfirmation = null;
                this.failureTestHazardConfirmation = null;
                this.failureTestStatus = "TESTS DISARMED; ACTIVE TESTS MUST STILL BE TURNED OFF.";
                this.refresh();
                return;
            }
            const title = SimVar.GetSimVarValue("TITLE", "string");
            if (!title || this.failureTestResetPending || this.failureTestResetAwaiting ||
                !this.failureTestCanArm()) {
                this.failureTestStatus = "ARMING REQUIRES THE OWNER READY, AIRCRAFT PARKED, PARKING BRAKE SET, AND SLEW OFF.";
                this.refresh();
                return;
            }
            this.failureTestsArmed = true;
            this.failureTestsArmedTitle = title;
            this.failureTestStatus = "TESTS ARMED WHILE PARKED. EACH FAILURE STILL NEEDS CONFIRMATION.";
            this.refresh();
        }

        failureTestHazards() {
            const airborne = this.readServiceNumber("SIM ON GROUND", "bool") !== 1;
            const engineRunning = [1, 2].some(engine =>
                this.readServiceNumber("GENERAL ENG COMBUSTION:" + engine, "bool") === 1 ||
                this.readServiceNumber("GENERAL ENG RPM:" + engine, "rpm") > 0.5);
            return [airborne ? "AIRBORNE" : "", engineRunning ? "ENGINE RUNNING" : ""]
                .filter(Boolean).join(" + ");
        }

        failureTestValue(name) {
            const value = this.readServiceNumber(name);
            if (![0, 1].includes(value)) throw new Error("invalid_failure_test_value:" + name);
            return value;
        }

        failureTestIsActive(exceptName = "") {
            for (const [, , name] of failureTestControls) {
                if (name !== exceptName && this.failureTestValue(name) === 1) return true;
            }
            for (const control of failureTestIceControls) {
                if (control.enabled !== exceptName && this.failureTestValue(control.enabled) === 1) return true;
            }
            return false;
        }

        async requestFailureTest(id) {
            const control = failureTestControls.find(([controlId]) => controlId === id);
            if (!control) throw new Error("invalid_failure_test_control:" + id);
            await this.requestFailureTestControl(id, control[2]);
        }

        async requestFailureTestControl(id, name) {
            if (this.failureTestPending || this.failureTestResetPending || this.failureTestResetAwaiting) return;
            const root = this.rootRef.getOrDefault();
            const buttonId = id.startsWith("ice-") ? "#test-ice-enable-" + id.slice(4) : "#test-fault-" + id;
            const button = root.querySelector(buttonId);
            try {
                const current = this.failureTestValue(name);
                if (![0, 1].includes(current)) throw new Error("invalid_failure_test_state");
                const target = 1 - current;
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (!title || (target === 1 && !this.failureTestReady())) {
                    this.failureTestConfirmation = null;
                    this.failureTestStatus = "TEST LOCKED: AIRCRAFT OWNER MUST BE READY AND THE SIMULATION RUNNING.";
                    this.refresh();
                    return;
                }
                if (target === 1 && (!this.failureTestsArmed || this.failureTestsArmedTitle !== title)) {
                    this.failureTestConfirmation = null;
                    this.failureTestHazardConfirmation = null;
                    this.failureTestStatus = "TESTS MUST BE ARMED WHILE PARKED BEFORE ACTIVATION.";
                    this.refresh();
                    return;
                }
                if (target === 1 && (this.failureTestSequenceIndex !== failureTestStepIndex(id) ||
                    this.failureTestAwaitAcknowledgement)) {
                    this.failureTestConfirmation = null;
                    this.failureTestStatus = "COMPLETE EACH TEST IN ORDER; TURN IT OFF AND ACKNOWLEDGE BEFORE CONTINUING.";
                    this.refresh();
                    return;
                }
                if (target === 1 && this.failureTestIsActive(name)) {
                    this.failureTestConfirmation = null;
                    this.failureTestStatus = "ONE FAILURE TEST AT A TIME; SWITCH THE ACTIVE TEST OFF FIRST.";
                    this.refresh();
                    return;
                }
                const key = id + ":" + title;
                const hazard = target ? this.failureTestHazards() : "";
                const hazardKey = key + ":" + hazard;
                if (target === 1 && this.failureTestHazardConfirmation &&
                    (this.failureTestHazardConfirmation.key !== hazardKey ||
                        Date.now() >= this.failureTestHazardConfirmation.expires))
                    this.failureTestHazardConfirmation = null;
                const ordinaryConfirmed = this.failureTestConfirmation &&
                    this.failureTestConfirmation.key === key &&
                    Date.now() < this.failureTestConfirmation.expires;
                const hazardConfirmed = this.failureTestHazardConfirmation &&
                    this.failureTestHazardConfirmation.key === hazardKey &&
                    Date.now() < this.failureTestHazardConfirmation.expires;
                if (target === 1 && !ordinaryConfirmed && !hazardConfirmed) {
                    this.failureTestConfirmation = { key, title, expires: Date.now() + 15000 };
                    this.failureTestStatus = "CONFIRM WITHIN 15 SECONDS: ACTIVATE " +
                        failureTestLabel(id).toUpperCase() +
                        ". THIS MAY CHANGE ENGINE OR SYSTEM BEHAVIOR; TURN IT OFF TO RESTORE.";
                    this.refresh();
                    return;
                }
                if (target === 1 && hazard && !hazardConfirmed) {
                    this.failureTestConfirmation = null;
                    this.failureTestHazardConfirmation = {
                        key: hazardKey, title, expires: Date.now() + 15000
                    };
                    this.failureTestStatus = "SEPARATE CONFIRMATION REQUIRED: " + hazard +
                        ". THIS TEST CAN CHANGE AIRCRAFT BEHAVIOR IN THESE CONDITIONS.";
                    this.refresh();
                    return;
                }
                if (title !== SimVar.GetSimVarValue("TITLE", "string")) {
                    this.failureTestConfirmation = null;
                    this.failureTestHazardConfirmation = null;
                    this.failureTestStatus = "AIRCRAFT CHANGED; NO TEST SETTING SENT.";
                    this.refresh();
                    return;
                }
                this.failureTestConfirmation = null;
                this.failureTestHazardConfirmation = null;
                this.failureTestPending = true;
                button.disabled = true;
                this.failureTestStatus = "REQUEST SENT; WAITING FOR THE TEST OVERRIDE.";
                if (!target && id.indexOf("ice-") === 0) {
                    const iceControl = failureTestIceControls[Number(id.slice(4)) - 1];
                    await SimVar.SetSimVarValue(iceControl.value, "number", 0);
                }
                await SimVar.SetSimVarValue(name, "number", target);
                this.failureTestAwaiting = { id, name, target, title, expires: Date.now() + 5000 };
            } catch (error) {
                console.error("LoVis failure test request failed", error);
                this.failureTestStatus = "TEST REQUEST FAILED; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                this.failureTestPending = false;
                this.refresh();
            }
        }

        async requestFailureIceLevel(engine, rawValue) {
            if (![1, 2].includes(engine)) throw new Error("invalid_failure_test_engine");
            const control = failureTestIceControls[engine - 1];
            const root = this.rootRef.getOrDefault();
            const slider = root.querySelector("#test-ice-level-" + engine);
            const previous = slider.value;
            try {
                const value = Number(rawValue);
                if (!Number.isInteger(value) || value < 0 || value > 100)
                    throw new Error("invalid_test_carb_ice_level");
                if (this.failureTestResetPending || this.failureTestResetAwaiting)
                    throw new Error("test_reset_in_progress");
                if (!this.failureTestReady() || this.failureTestValue(control.enabled) !== 1)
                    throw new Error("test_carb_ice_override_not_enabled");
                if (this.failureTestSequenceIndex !== failureTestStepIndex("ice-" + engine))
                    throw new Error("carb_ice_test_is_not_the_current_sequence_step");
                await SimVar.SetSimVarValue(control.value, "number", value);
                this.failureTestStatus = "ENGINE " + engine + " TEST CARB ICE: " + value +
                    "%. SAVED NATURAL ICE IS UNCHANGED.";
            } catch (error) {
                console.error("LoVis carb-ice test value could not be set", error);
                slider.value = previous;
                this.failureTestStatus = "CARB-ICE TEST VALUE NOT SET. " + String(error.message || error);
            }
            this.refresh();
        }

        async requestFailureIceEnable(engine) {
            if (![1, 2].includes(engine)) throw new Error("invalid_failure_test_engine");
            const control = failureTestIceControls[engine - 1];
            await this.requestFailureTestControl("ice-" + engine, control.enabled);
        }

        refreshFailureTests(title) {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            if (!this.failureTestTitle) this.failureTestTitle = title;
            else if (title && this.failureTestTitle !== title) {
                this.failureTestTitle = title;
                this.failureTestConfirmation = null;
                this.failureTestHazardConfirmation = null;
                this.failureTestSoundConfirmation = null;
                this.failureTestResetConfirmation = null;
                this.failureTestSequenceIndex = 0;
                this.failureTestSequenceSynchronized = true;
                this.failureTestAwaitAcknowledgement = false;
                this.failureTestsArmed = false;
                this.failureTestsArmedTitle = "";
                this.failureTestSoundUntil = 0;
                const names = failureTestControls.map(([, , name]) => name);
                failureTestIceControls.forEach(control => names.push(control.enabled, control.value));
                names.push("L:Lovis_Test_Tire_Blowout_Pulse");
                const pending = names.filter(name => this.readServiceNumber(name) !== 0)
                    .map(name => Promise.resolve().then(() =>
                        SimVar.SetSimVarValue(name, "number", 0)));
                if (!pending.length) {
                    this.failureTestStatus = "AIRCRAFT CHANGED; NO TEST OVERRIDES WERE ACTIVE.";
                } else {
                    this.failureTestStatus = "AIRCRAFT CHANGED; CLEARING SESSION-ONLY TEST OVERRIDES.";
                    Promise.all(pending).then(() => {
                        if (SimVar.GetSimVarValue("TITLE", "string") !== title) return;
                        this.failureTestStatus = "AIRCRAFT CHANGED; SESSION-ONLY TEST INPUTS CLEARED.";
                        this.refresh();
                    }).catch(error => {
                        console.error("LoVis test override could not be cleared after aircraft change", error);
                        this.failureTestStatus = "AIRCRAFT CHANGED; TEST OVERRIDE CLEAR FAILED. RELOAD BEFORE FLIGHT.";
                        this.refresh();
                    });
                }
            }
            if (this.failureTestConfirmation &&
                (this.failureTestConfirmation.title !== title ||
                    Date.now() >= this.failureTestConfirmation.expires))
                this.failureTestConfirmation = null;
            if (this.failureTestHazardConfirmation &&
                (this.failureTestHazardConfirmation.title !== title ||
                    Date.now() >= this.failureTestHazardConfirmation.expires))
                this.failureTestHazardConfirmation = null;
            if (this.failureTestSoundConfirmation &&
                (this.failureTestSoundConfirmation.title !== title ||
                    Date.now() >= this.failureTestSoundConfirmation.expires))
                this.failureTestSoundConfirmation = null;
            if (this.failureTestsArmed && this.failureTestsArmedTitle !== title) {
                this.failureTestsArmed = false;
                this.failureTestsArmedTitle = "";
            }
            if (this.failureTestResetConfirmation &&
                (this.failureTestResetConfirmation.key !== "reset:" + title ||
                    Date.now() >= this.failureTestResetConfirmation.expires))
                this.failureTestResetConfirmation = null;
            if (this.failureTestAwaiting) {
                const wait = this.failureTestAwaiting;
                const value = this.readServiceNumber(wait.name);
                if (wait.title !== title) {
                    this.failureTestAwaiting = null;
                    this.failureTestStatus = "AIRCRAFT CHANGED; TEST REQUEST NO LONGER APPLIES.";
                } else if (value === wait.target) {
                    this.failureTestAwaiting = null;
                    this.failureTestStatus = wait.target ? failureTestLabel(wait.id) + " ACTIVE; TURN IT OFF BEFORE THE NEXT TEST." :
                        failureTestLabel(wait.id) + " INPUT OFF; OBSERVE RECOVERY, THEN ACKNOWLEDGE.";
                    if (!wait.target) this.failureTestAwaitAcknowledgement = true;
                } else if (Date.now() >= wait.expires) {
                    this.failureTestAwaiting = null;
                    this.failureTestStatus = "TEST SETTING NOT ACKNOWLEDGED; NO AUTOMATIC RETRY.";
                }
            }
            const available = typeof SimVar !== "undefined" &&
                typeof SimVar.GetSimVarValue === "function" && this.failureTestReady();
            const tireReady = available && this.groundTireTestReady();
            if (this.groundTireTestConfirmation && (!tireReady ||
                this.groundTireTestConfirmation.title !== title ||
                Date.now() >= this.groundTireTestConfirmation.expires))
                this.groundTireTestConfirmation = null;
            if (this.groundTireTestAwaiting) {
                const wait = this.groundTireTestAwaiting;
                const receipt = this.readServiceNumber("L:Lovis_Test_Left_Tire_Blow_Receipt");
                const result = this.readServiceNumber("L:Lovis_Test_Left_Tire_Blow_Status");
                if (wait.title !== title) {
                    this.groundTireTestAwaiting = null;
                    this.groundTireTestStatus = "AIRCRAFT CHANGED; TEST RESULT UNKNOWN.";
                } else if (receipt === wait.receipt + 1) {
                    this.groundTireTestAwaiting = null;
                    this.groundTireTestStatus = result === 1 ? "LEFT TIRE BLOWN; REPLACE & INFLATE AFTER TEST." :
                        result === 2 ? "LEFT TIRE ALREADY BLOWN; REPLACE & INFLATE TO RESET." :
                            "TEST REFUSED; CHECK PARKED CONDITIONS AND FAILURE EFFECTS.";
                } else if (Date.now() >= wait.expires) {
                    this.groundTireTestAwaiting = null;
                    this.groundTireTestStatus = "TEST NOT ACKNOWLEDGED; CHECK TIRE BEFORE RETRYING.";
                }
            }
            const tireButton = root.querySelector("#btn-ground-tire-blow");
            tireButton.disabled = !tireReady || this.groundTireTestPending || !!this.groundTireTestAwaiting;
            tireButton.textContent = this.groundTireTestConfirmation
                ? "CONFIRM BLOW LEFT TIRE" : "GROUND TEST: BLOW LEFT TIRE";
            root.querySelector("#ground-tire-test-status").textContent = this.groundTireTestStatus ||
                "PARKED, ENGINES OFF; FAILURE EFFECTS MUST BE ON.";
            const armed = this.failureTestsArmed && this.failureTestsArmedTitle === title;
            const armButton = root.querySelector("#btn-fault-test-arm");
            armButton.textContent = armed ? "DISARM FAILURE TESTS" : "ARM TESTS WHILE PARKED";
            armButton.disabled = armed
                ? false : !available || this.failureTestResetPending || !!this.failureTestResetAwaiting ||
                    !this.failureTestCanArm();
            const testAvailable = available && armed;
            let activeName = "";
            let invalid = false;
            for (const [, , name] of failureTestControls) {
                const value = this.readServiceNumber(name);
                if (![0, 1].includes(value)) invalid = true;
                else if (value === 1) activeName = name;
            }
            for (const control of failureTestIceControls) {
                const enabled = this.readServiceNumber(control.enabled);
                const value = this.readServiceNumber(control.value);
                if (![0, 1].includes(enabled) || value === null || value < 0 || value > 100) invalid = true;
                else if (enabled === 1) activeName = control.enabled;
            }
            if (!this.failureTestSequenceSynchronized) {
                if (activeName) {
                    const activeStep = failureTestSequence.findIndex(step => step.name === activeName);
                    if (activeStep >= 0) this.failureTestSequenceIndex = activeStep;
                    this.failureTestStatus = "EXISTING SESSION TEST DETECTED; TURN IT OFF BEFORE CONTINUING.";
                }
                this.failureTestSequenceSynchronized = true;
            }
            if (this.failureTestResetAwaiting) {
                if (this.failureTestResetAwaiting.title !== title) {
                    this.failureTestResetAwaiting = null;
                    this.failureTestStatus = "AIRCRAFT CHANGED; RESET ACKNOWLEDGEMENT CANCELED.";
                } else if (failureTestControls.every(([, , name]) => this.readServiceNumber(name) === 0) &&
                    failureTestIceControls.every(control =>
                        this.readServiceNumber(control.enabled) === 0 &&
                        this.readServiceNumber(control.value) === 0) &&
                    this.readServiceNumber("L:Lovis_Test_Tire_Blowout_Pulse") === 0) {
                    this.failureTestResetAwaiting = null;
                    this.failureTestSequenceIndex = 0;
                    this.failureTestSequenceSynchronized = true;
                    this.failureTestAwaitAcknowledgement = false;
                    this.failureTestStatus = "ALL TEST OVERRIDES ARE OFF; SAVED AIRCRAFT CONDITION IS UNCHANGED.";
                } else if (Date.now() >= this.failureTestResetAwaiting.expires) {
                    this.failureTestResetAwaiting = null;
                    this.failureTestStatus = "RESET NOT CONFIRMED; CHECK ACTIVE TEST OVERRIDES.";
                }
            }
            for (const [id, label, name] of failureTestControls) {
                const button = root.querySelector("#test-fault-" + id);
                const value = this.readServiceNumber(name);
                const active = value === 1;
                button.textContent = (active ? "STOP " : "TEST " + failureTestStepNumber(id) + ": ") + label;
                button.setAttribute("aria-pressed", active ? "true" : "false");
                button.disabled = this.failureTestPending || this.failureTestResetPending ||
                    !!this.failureTestResetAwaiting || ![0, 1].includes(value) ||
                    (active ? false : invalid || !testAvailable ||
                        this.failureTestSequenceIndex !== failureTestStepIndex(id) ||
                        this.failureTestAwaitAcknowledgement || (!!activeName && activeName !== name));
            }
            for (const control of failureTestIceControls) {
                const enabled = this.readServiceNumber(control.enabled);
                const value = this.readServiceNumber(control.value);
                const button = root.querySelector("#test-ice-enable-" + control.engine);
                const slider = root.querySelector("#test-ice-level-" + control.engine);
                const label = root.querySelector("#test-ice-label-" + control.engine);
                const active = enabled === 1;
                const id = "ice-" + control.engine;
                button.textContent = active ? "STOP " + failureTestLabel(id) :
                    "TEST " + failureTestStepNumber(id) + ": " + failureTestLabel(id);
                button.setAttribute("aria-pressed", active ? "true" : "false");
                button.disabled = this.failureTestPending || this.failureTestResetPending ||
                    !!this.failureTestResetAwaiting || ![0, 1].includes(enabled) ||
                    (active ? false : invalid || !testAvailable ||
                        this.failureTestSequenceIndex !== failureTestStepIndex(id) ||
                        this.failureTestAwaitAcknowledgement || (!!activeName && activeName !== control.enabled));
                slider.value = Number.isFinite(value) && value >= 0 && value <= 100 ? String(Math.round(value)) : "0";
                slider.disabled = invalid || !testAvailable || !active || this.failureTestPending ||
                    this.failureTestResetPending || !!this.failureTestResetAwaiting ||
                    (!!activeName && activeName !== control.enabled);
                label.textContent = "TEST ICE LEVEL: " + slider.value + "%";
            }
            const reset = root.querySelector("#btn-fault-test-reset");
            reset.disabled = this.failureTestResetPending || !!this.failureTestResetAwaiting ||
                (!this.failureTestResetConfirmation && !invalid && !activeName &&
                    this.failureTestSequenceIndex === 0 && !this.failureTestAwaitAcknowledgement);
            reset.textContent = this.failureTestResetConfirmation
                ? "CONFIRM RESET OF ALL TEST OVERRIDES" : "RESET ALL TEST OVERRIDES";
            const soundButton = root.querySelector("#btn-tire-sound-test");
            soundButton.textContent = "TEST " + failureTestStepNumber("tire-sound") + ": PLAY TIRE BLOWOUT SOUND";
            soundButton.disabled = !testAvailable || this.failureTestSoundPending || this.failureTestResetPending ||
                !!this.failureTestResetAwaiting || this.failureTestAwaitAcknowledgement ||
                this.failureTestSequenceIndex !== failureTestStepIndex("tire-sound") ||
                Date.now() < this.failureTestSoundUntil;
            const acknowledge = root.querySelector("#btn-fault-test-ack");
            acknowledge.disabled = invalid || !!activeName || !this.failureTestAwaitAcknowledgement || this.failureTestPending ||
                this.failureTestResetPending || this.failureTestSoundPending;
            const currentStep = failureTestSequence[this.failureTestSequenceIndex];
            root.querySelector("#failure-test-progress").textContent = currentStep
                ? "TEST " + failureTestStepNumber(currentStep.id) + " OF " + failureTestSequence.length + ": " + currentStep.label
                : "ALL " + failureTestSequence.length + " TESTS COMPLETE.";
            const status = root.querySelector("#failure-test-status");
            if (invalid) {
                console.error("LoVis failure test controls contain an invalid value");
                status.textContent = "TEST OVERRIDES UNAVAILABLE; ONE OR MORE TEST VALUES ARE INVALID.";
            } else if (this.failureTestStatus) status.textContent = this.failureTestStatus;
            else status.textContent = activeName
                ? "ONE TEST OVERRIDE ACTIVE; TURN IT OFF, THEN ACKNOWLEDGE BEFORE THE NEXT TEST."
                : this.failureTestAwaitAcknowledgement
                    ? "TEST OVERRIDE IS OFF; ACKNOWLEDGE TO ADVANCE."
                    : !armed
                        ? "TESTS NOT ARMED; PARK, SET THE PARKING BRAKE, THEN ARM BEFORE TESTING."
                : available ? "READY; TEST OVERRIDES ARE OFF. SAVED AIRCRAFT CONDITION IS UNCHANGED."
                    : "TEST CONTROLS UNAVAILABLE UNTIL THE AIRCRAFT OWNER IS READY.";
        }

        async requestFailureTestReset() {
            if (this.failureTestResetPending || this.failureTestResetAwaiting) return;
            const root = this.rootRef.getOrDefault();
            const button = root.querySelector("#btn-fault-test-reset");
            const title = SimVar.GetSimVarValue("TITLE", "string");
            if (!title) {
                this.failureTestResetConfirmation = null;
                this.failureTestStatus = "RESET LOCKED: AIRCRAFT IDENTITY UNAVAILABLE.";
                this.refresh();
                return;
            }
            const key = "reset:" + title;
            if (!this.failureTestResetConfirmation || this.failureTestResetConfirmation.key !== key ||
                Date.now() >= this.failureTestResetConfirmation.expires) {
                this.failureTestResetConfirmation = { key, expires: Date.now() + 15000 };
                this.failureTestStatus = "CONFIRM WITHIN 15 SECONDS: TURN OFF ALL ACTIVE TEST OVERRIDES.";
                this.refresh();
                return;
            }
            this.failureTestResetConfirmation = null;
            this.failureTestResetPending = true;
            button.disabled = true;
            try {
                const targets = failureTestControls.map(([, , name]) => [name, 0]);
                failureTestIceControls.forEach(control => {
                    targets.push([control.enabled, 0], [control.value, 0]);
                });
                targets.push(["L:Lovis_Test_Tire_Blowout_Pulse", 0]);
                for (const [name, value] of targets) await SimVar.SetSimVarValue(name, "number", value);
                this.failureTestAwaiting = null;
                this.failureTestConfirmation = null;
                this.failureTestHazardConfirmation = null;
                this.failureTestSoundConfirmation = null;
                this.failureTestAwaitAcknowledgement = false;
                this.failureTestsArmed = false;
                this.failureTestsArmedTitle = "";
                this.failureTestResetAwaiting = { title, expires: Date.now() + 5000 };
                this.failureTestStatus = "RESET REQUEST SENT; WAITING FOR ALL TEST OVERRIDES TO CLEAR.";
            } catch (error) {
                console.error("LoVis failure test reset failed", error);
                this.failureTestStatus = "RESET INCOMPLETE; CHECK ACTIVE TEST OVERRIDES. " + String(error.message || error);
            } finally {
                this.failureTestResetPending = false;
                this.refresh();
            }
        }

        groundTireTestReady() {
            return this.failureTestReady() && this.inspectionReady() &&
                this.readServiceNumber("IS SLEW ACTIVE", "bool") === 0 &&
                this.readServiceNumber("L:Lovis_FaultEffects_Tires_Enabled") === 1 &&
                this.readServiceNumber("L:Lovis_FailureEffects_Disabled") === 0 &&
                this.readServiceNumber("L:Lovis_FailureEffects_Freeze") === 0;
        }

        async requestGroundTireBlow() {
            if (this.groundTireTestPending || this.groundTireTestAwaiting) return;
            const title = SimVar.GetSimVarValue("TITLE", "string");
            const receipt = this.readServiceNumber("L:Lovis_Test_Left_Tire_Blow_Receipt");
            if (!this.groundTireTestReady() || !Number.isSafeInteger(receipt) || receipt < 0 ||
                this.readServiceNumber("L:Lovis_Cmd_Test_Left_Tire_Blow") !== 0) {
                this.groundTireTestConfirmation = null;
                this.groundTireTestStatus = "TEST LOCKED: PARK, STOP ENGINES, SET BRAKE, EXIT SLEW AND ENABLE FAILURE EFFECTS.";
                this.refresh();
                return;
            }
            if (!this.groundTireTestConfirmation || this.groundTireTestConfirmation.title !== title ||
                Date.now() >= this.groundTireTestConfirmation.expires) {
                this.groundTireTestConfirmation = { title, expires: Date.now() + 15000 };
                this.groundTireTestStatus = "CONFIRM WITHIN 15 SECONDS: BLOW LEFT TIRE. DAMAGE IS SAVED; REPLACE TIRE AFTER TEST.";
                this.refresh();
                return;
            }
            this.groundTireTestConfirmation = null;
            this.groundTireTestPending = true;
            this.groundTireTestStatus = "REQUEST SENT; WAITING FOR MAINTENANCE OWNER.";
            try {
                await SimVar.SetSimVarValue("L:Lovis_Cmd_Test_Left_Tire_Blow", "number", 1);
                this.groundTireTestAwaiting = { title, receipt, expires: Date.now() + 15000 };
            } catch (error) {
                console.error("LoVis ground tire test request failed", error);
                this.groundTireTestStatus = "REQUEST FAILED; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                this.groundTireTestPending = false;
                this.refresh();
            }
        }

        async requestTireSoundTest() {
            if (this.failureTestSoundPending || this.failureTestResetPending || this.failureTestResetAwaiting) return;
            const root = this.rootRef.getOrDefault();
            const button = root.querySelector("#btn-tire-sound-test");
            try {
                if (this.failureTestSequenceIndex !== failureTestStepIndex("tire-sound") ||
                    this.failureTestAwaitAcknowledgement)
                    throw new Error("COMPLETE THE ORDERED TESTS FIRST.");
                const title = SimVar.GetSimVarValue("TITLE", "string");
                if (!this.failureTestsArmed || this.failureTestsArmedTitle !== title)
                    throw new Error("ARM TESTS WHILE PARKED FIRST.");
                if (!this.failureTestReady()) throw new Error("AIRCRAFT OWNER IS NOT READY.");
                const groundVelocity = this.readServiceNumber("GROUND VELOCITY", "knots");
                if (this.readServiceNumber("SIM ON GROUND", "bool") !== 1 ||
                    this.readServiceNumber("BRAKE PARKING INDICATOR", "bool") !== 1 ||
                    this.readServiceNumber("IS SLEW ACTIVE", "bool") !== 0 ||
                    groundVelocity === null || groundVelocity < 0 || groundVelocity > 0.5)
                    throw new Error("PARKED AIRCRAFT REQUIRED FOR SOUND PREVIEW.");
                const key = "tire-sound:" + title;
                const hazard = this.failureTestHazards();
                const hazardKey = key + ":" + hazard;
                if (this.failureTestSoundConfirmation &&
                    (this.failureTestSoundConfirmation.key !== key ||
                        Date.now() >= this.failureTestSoundConfirmation.expires))
                    this.failureTestSoundConfirmation = null;
                if (this.failureTestHazardConfirmation &&
                    (this.failureTestHazardConfirmation.key !== hazardKey ||
                        Date.now() >= this.failureTestHazardConfirmation.expires))
                    this.failureTestHazardConfirmation = null;
                const ordinaryConfirmed = this.failureTestSoundConfirmation &&
                    Date.now() < this.failureTestSoundConfirmation.expires;
                const hazardConfirmed = this.failureTestHazardConfirmation &&
                    Date.now() < this.failureTestHazardConfirmation.expires;
                if (!ordinaryConfirmed && !hazardConfirmed) {
                    this.failureTestSoundConfirmation = { key, title, expires: Date.now() + 15000 };
                    this.failureTestStatus = "CONFIRM WITHIN 15 SECONDS: PLAY TIRE BLOWOUT SOUND ONLY.";
                    this.refresh();
                    return;
                }
                if (hazard && !hazardConfirmed) {
                    this.failureTestSoundConfirmation = null;
                    this.failureTestHazardConfirmation = {
                        key: hazardKey, title, expires: Date.now() + 15000
                    };
                    this.failureTestStatus = "SEPARATE CONFIRMATION REQUIRED: " + hazard +
                        ". THE TIRE PREVIEW IS SOUND ONLY.";
                    this.refresh();
                    return;
                }
                if (title !== SimVar.GetSimVarValue("TITLE", "string"))
                    throw new Error("AIRCRAFT CHANGED BEFORE SOUND PREVIEW.");
                this.failureTestSoundConfirmation = null;
                this.failureTestHazardConfirmation = null;
                this.failureTestSoundPending = true;
                button.disabled = true;
                await SimVar.SetSimVarValue("L:Lovis_Test_Tire_Blowout_Pulse", "number", 1);
                this.failureTestSoundUntil = Date.now() + 450;
                setTimeout(async () => {
                    try {
                        await SimVar.SetSimVarValue("L:Lovis_Test_Tire_Blowout_Pulse", "number", 0);
                        this.failureTestAwaitAcknowledgement = true;
                        this.failureTestStatus = "TIRE SOUND PREVIEW COMPLETE; NO TIRE DAMAGE. ACKNOWLEDGE TO FINISH.";
                    } catch (error) {
                        console.error("LoVis tire sound test pulse could not be cleared", error);
                        this.failureTestStatus = "SOUND TEST PULSE CLEAR FAILED; RESET TEST OVERRIDES BEFORE FLIGHT.";
                    }
                    this.refresh();
                }, 450);
                this.failureTestStatus = "TIRE BLOWOUT SOUND PREVIEW SENT; NO TIRE DAMAGE.";
            } catch (error) {
                console.error("LoVis tire sound test failed", error);
                this.failureTestStatus = "TIRE SOUND PREVIEW FAILED. " + String(error.message || error);
            } finally {
                this.failureTestSoundPending = false;
                this.refresh();
            }
        }

        acknowledgeFailureTest() {
            if (!this.failureTestAwaitAcknowledgement || this.failureTestPending ||
                this.failureTestResetPending || this.failureTestSoundPending) return;
            if (this.failureTestIsActive()) {
                this.failureTestStatus = "ANOTHER TEST OVERRIDE IS ACTIVE; TURN IT OFF BEFORE ACKNOWLEDGING.";
                this.refresh();
                return;
            }
            this.failureTestSequenceIndex = Math.min(this.failureTestSequenceIndex + 1, failureTestSequence.length);
            this.failureTestAwaitAcknowledgement = false;
            if (this.failureTestSequenceIndex === failureTestSequence.length) {
                this.failureTestsArmed = false;
                this.failureTestsArmedTitle = "";
            }
            this.failureTestStatus = this.failureTestSequenceIndex < failureTestSequence.length
                ? "TEST ACKNOWLEDGED; PROCEED TO THE NEXT TEST IN ORDER."
                : "ALL ORDERED TESTS COMPLETE; SAVED AIRCRAFT CONDITION IS UNCHANGED.";
            this.refresh();
        }

        // @tester-end
        // @public-begin
        showSettingsPage(page) {
            if (page !== "realism") throw new Error("invalid_settings_page:" + page);
            this.settingsPage = page;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelector("#settings-realism").hidden = false;
            const button = root.querySelector("#settings-page-realism");
            button.classList.add("active");
            button.setAttribute("aria-pressed", "true");
        }
        // @public-end
        // @tester-begin
        changeWorkItem(kind, direction) {
            if (!["Item_Work", "Supply_Work"].includes(kind) || ![-1, 1].includes(direction))
                throw new Error("invalid_work_item_navigation");
            const action = this.shopRequests && this.shopRequests[kind];
            if (action && (action.pending || action.awaiting)) return;
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const supply = kind === "Supply_Work";
            const choices = supply ? this.listedServiceItems() : this.listedMaintenanceItems();
            const field = supply ? "serviceItem" : "maintenanceItem";
            const position = Math.max(0, choices.indexOf(this[field]));
            this[field] = choices[(position + direction + choices.length) % choices.length];
            if (supply) this.supplyConfirmation = null;
            else this.itemRepairConfirmation = null;
            this.refresh();
        }
        async selectSupplyItem(item) {
            const choices = this.listedServiceItems();
            if (!choices.includes(item)) throw new Error("invalid_supply_item_selection");
            const action = this.shopRequests && this.shopRequests.Supply_Work;
            if (action && (action.pending || action.awaiting)) return;
            this.serviceItem = item;
            const title = SimVar.GetSimVarValue("TITLE", "string");
            if (this.supplyInspected && this.supplyInspected.item === item &&
                this.supplyInspected.title === title && this.inspectionReady()) {
                this.supplyConfirmation = { item, title, expires: Date.now() + 15000 };
                this.refresh();
            } else {
                this.supplyInspected = null;
                this.supplyConfirmation = null;
                await this.requestShopAction("Supply_Work", item, "electrical-inspection");
            }
        }
        // @tester-end
        listedServiceItems() {
            return window.LovisAutomaticOwnerMetadata20261122.serviceItems
                .map((item, index) => ["SHIP BATTERY", "ELECTRICAL WIRING"].includes(item.label) ? index + 1 : 0)
                .filter(Boolean);
        }
        listedMaintenanceItems() {
            const classic = this.readServiceNumber("L:Lovis_Sperry_Installed", "bool") === 1;
            return window.LovisAutomaticOwnerMetadata20261122.maintenanceItems
                .map((item, index) => !item.classic || classic ? index + 1 : 0)
                .filter(Boolean);
        }
        frostServiceItem() {
            return window.LovisAutomaticOwnerMetadata20261122.serviceItems.findIndex(item => item.transient === "frost") + 1;
        }
        async requestShopAction(kind, request, origin) {
            const state = this.shopRequests || (this.shopRequests = {});
            const prior = state[kind];
            if (prior && (prior.pending || prior.awaiting)) return;
            if (kind === "Supply_Work" && origin !== "electrical-inspection") {
                this.supplyInspected = null;
                this.supplyConfirmation = null;
            }
            const action = state[kind] = { error: "", origin: origin || "" };
            const items = kind === "Supply_Work" ? window.LovisAutomaticOwnerMetadata20261122.serviceItems :
                window.LovisAutomaticOwnerMetadata20261122.maintenanceItems;
            const valid = kind === "Inspection" ? [25, 50, 100].includes(request) :
                ["Item_Work", "Supply_Work"].includes(kind) && Number.isInteger(request) &&
                ((request >= 1 && request <= items.length) || (request > 100 && request <= 100 + items.length));
            const receipt = this.readServiceNumber("L:Lovis_" + kind + "_Receipt");
            const selected = kind === "Item_Work" && valid ? (request > 100 ? request - 100 : request) : null;
            if (!valid || (selected !== null && !this.listedMaintenanceItems().includes(selected)) ||
                !this.inspectionReady() || !Number.isSafeInteger(receipt) || receipt < 0 ||
                (kind === "Supply_Work" && request > 100 && !this.supplyServiceReady(items[request - 101]))) {
                action.error = "REQUEST LOCKED: PARK, STOP BOTH ENGINES FULLY AND SET BRAKE; OWNER MUST BE READY.";
                if (kind === "Supply_Work" && !origin) action.error += " ALCOHOL: DE-ICE OFF. ELECTROLYTE: SHIP/CART POWER OFF. BLOWN TIRES: REPLACE, NOT INFLATE.";
                this.refresh();
                return;
            }
            action.pending = true;
            this.refresh();
            try {
                const title = SimVar.GetSimVarValue("TITLE", "string");
                await SimVar.SetSimVarValue("L:Lovis_Cmd_" + kind, "number", request);
                action.awaiting = { receipt, title, request, expires: Date.now() + 10000 };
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
            if ((connected !== 1 && (!this.preheatReady() || !this.preheatCoversReady() || ![1, 2, 3].includes(request))) ||
                (connected !== 0 && connected !== 1) || !Number.isInteger(status) ||
                status < 0 || status > 5 || !Number.isInteger(receipt) || receipt < 0) {
                this.preheatRequestError = "PREHEAT REQUEST UNAVAILABLE; INSTALL ENGINE COVERS AND CHECK RAMP AND ENGINE STATUS.";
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
                this.planDirty.clear();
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
        showTab(tab) {
            const root = this.rootRef.getOrDefault();
            if (!root || !primaryTabs.includes(tab)) return;
            root.querySelectorAll(".lovis-tab-btn, .lovis-pane").forEach(el => el.classList.remove("active"));
            const button = Array.from(root.querySelectorAll(".lovis-tab-btn"))
                .find(item => item.dataset.tab === tab);
            if (!button) throw new Error("primary_tab_button_missing:" + tab);
            root.querySelectorAll(".lovis-tab-btn").forEach(item =>
                item.setAttribute("aria-pressed", item === button ? "true" : "false"));
            button.classList.add("active");
            const pane = root.querySelector("#" + tab);
            if (!pane) throw new Error("primary_tab_pane_missing:" + tab);
            pane.classList.add("active");
            this.activeTab = tab;
            this.showSubPages();
        }

        showSubPages() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            for (const definition of Object.values(pageGroups)) {
                for (const [page, buttonId, paneId] of definition.pages) {
                    const selected = this[definition.state] === page;
                    const button = root.querySelector("#" + buttonId);
                    button.classList[selected ? "add" : "remove"]("active");
                    button.setAttribute("aria-pressed", selected ? "true" : "false");
                    root.querySelector("#" + paneId).hidden = !selected;
                }
            }
            this.showSettingsPage(this.settingsPage);
            root.classList[this.diagnosticsOpen() ? "add" : "remove"]("lovis-diagnostics-open");
            root.classList[this.activeTab === "tab-flight" && this.flightSection === "active" &&
                this.flightPage === "checklist" ? "add" : "remove"]("lovis-checklist-open");
            this.refreshActivePage();
        }

        changeReportPage(kind, delta) {
            const key = kind + "ReportPage";
            const next = this[key] + delta;
            if (next < 0 || next >= this[kind + "ReportCount"]) return;
            this[key] = next;
            this.refreshPilotSquawks(this.ownerReceipt);
        }

        updateReportPage(kind, count) {
            const root = this.rootRef.getOrDefault();
            const key = kind + "ReportPage";
            this[kind + "ReportCount"] = count;
            this[key] = Math.min(this[key], Math.max(0, count - 1));
            root.querySelector("#" + kind + "-report-range").textContent =
                count ? (this[key] + 1) + " / " + count : "0 / 0";
            root.querySelector("#" + kind + "-report-previous").disabled = this[key] === 0;
            root.querySelector("#" + kind + "-report-next").disabled = this[key] >= count - 1;
        }

        showBalancePanel(panel) {
            const root = this.rootRef.getOrDefault();
            if (!root || !["loading", "review"].includes(panel)) return;
            this.balancePanel = panel;
            for (const id of ["loading", "review"]) {
                const selected = id === panel;
                root.querySelector("#balance-panel-content-" + id).hidden = !selected;
                const button = root.querySelector("#balance-panel-" + id);
                button.classList[selected ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", String(selected));
            }
        }

        showChecklistSection(index) {
            const root = this.rootRef.getOrDefault();
            if (!root || !Number.isInteger(index) || index < 0 || index >= flightChecklist.length) return;
            this.checklistSection = index;
            root.querySelector("#checklist-menu").hidden = true;
            root.querySelector("#checklist-detail").hidden = false;
            flightChecklist.forEach((_section, section) => {
                root.querySelector("#checklist-content-" + section).hidden = section !== index;
            });
            root.querySelector("#flight-active-page").scrollTop = 0;
        }

        showChecklistMenu() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            this.checklistSection = null;
            root.querySelector("#checklist-menu").hidden = false;
            root.querySelector("#checklist-detail").hidden = true;
            root.querySelector("#flight-active-page").scrollTop = 0;
        }

        // @tester-begin
        diagnosticsOpen() {
            return this.activeTab === "tab-settings" && this.settingsPage === "fault-tests" &&
                this.testingPanel === "diagnostics";
        }
        // @tester-end
        // @public-begin
        diagnosticsOpen() { return false; }
        // @public-end

        refreshActivePage() {
            // @tester-begin
            if (this.diagnosticsOpen()) this.refreshDiagnostics();
            // @tester-end
            if (this.activeTab === "tab-flight" && this.flightSection === "active" &&
                this.flightPage === "live") this.refreshFlightData();
            if ((this.activeTab === "tab-flight" && this.flightSection === "active" &&
                this.flightPage === "live") ||
                (this.activeTab === "tab-dispatch" && this.dispatchPage === "balance")) this.refreshPlanning();
        }

        refreshFlightData() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const read = (name, unit) => this.readServiceNumber(name, unit);
            const fixed = (value, digits, unit = "") => value === null ? "N/A" :
                (unit === " INHG" ? value.toFixed(digits) : displayNumber(value, digits)) + unit;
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
            if (this.flightPage === "live") {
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
                    return value === null || value < 0 ? "N/A" :
                        unit === "inHg" ? value.toFixed(digits) : displayNumber(value, digits);
                };
                const flow1 = this.readServiceNumber("ENG FUEL FLOW GPH:1", "gallons per hour");
                const flow2 = this.readServiceNumber("ENG FUEL FLOW GPH:2", "gallons per hour");
                root.querySelector("#cruise-live").textContent =
                    "LIVE ENG 1: " + formatted("GENERAL ENG RPM:1", "rpm", 0) + " RPM / " +
                    formatted("RECIP ENG MANIFOLD PRESSURE:1", "inHg", 1) + " INHG | ENG 2: " +
                    formatted("GENERAL ENG RPM:2", "rpm", 0) + " RPM / " +
                    formatted("RECIP ENG MANIFOLD PRESSURE:2", "inHg", 1) + " INHG | TOTAL FLOW: " +
                    (flow1 === null || flow2 === null || flow1 < 0 || flow2 < 0 ? "N/A" : displayNumber(flow1 + flow2, 1) + " GAL/HR");
            }
            if (this.dispatchPage !== "balance") return;
            const count = this.readServiceNumber("PAYLOAD STATION COUNT");
            const empty = this.readServiceNumber("EMPTY WEIGHT", "pounds");
            const gross = this.readServiceNumber("TOTAL WEIGHT", "pounds");
            const maximum = this.readServiceNumber("MAX GROSS WEIGHT", "pounds");
            const cg = this.readServiceNumber("CG PERCENT", "percent");
            const validCg = cg !== null && cg >= -100 && cg <= 100;
            root.querySelector("#balance-graphic-live").textContent = validCg
                ? displayNumber(cg, 1) + "% REFERENCE CHORD" : "UNAVAILABLE";
            updateBalanceMarker(root, "balance-marker-live", validCg ? cg : null);
            root.querySelector("#balance-graphic-planned").textContent = "UNAVAILABLE";
            updateBalanceMarker(root, "balance-marker-planned", null);
            for (const limit of ["forward", "aft"]) {
                root.querySelector("#balance-limit-" + limit + "-value").textContent = "UNAVAILABLE";
                updateBalanceMarker(root, "balance-limit-" + limit, null);
            }
            const density = this.readServiceNumber("FUEL WEIGHT PER GALLON", "pounds");
            const totalFuel = this.readServiceNumber("FUEL TOTAL QUANTITY", "gallons");
            let title;
            try {
                title = typeof SimVar === "undefined" ? "" : SimVar.GetSimVarValue("TITLE", "string");
            } catch (error) {
                console.error("LoVis loading configuration identity unavailable", error);
                root.querySelector("#plan-diagram").hidden = true;
                root.querySelector("#plan-passenger-diagram").hidden = true;
                root.querySelector("#balance-result").textContent = "PLAN UNAVAILABLE: AIRCRAFT IDENTITY CANNOT BE READ.";
                return;
            }
            if (this.planTitle && this.planTitle !== title) {
                this.planDirty.clear();
                this.planEditing = "";
                this.planZone = "";
                this.planPassengerStation = -1;
                root.querySelector("#plan-apply-status").textContent = "AIRCRAFT CHANGED; PREVIOUS PLAN CLEARED.";
            }
            this.planTitle = title;
            const airframe = airframeName(title);
            const limits = airframe === "C-47" ? {forward: 11, aft: 28}
                : airframe === "DC-3" ? {forward: 11, aft: 27} : null;
            if (limits) for (const limit of ["forward", "aft"]) {
                root.querySelector("#balance-limit-" + limit + "-value").textContent =
                    displayNumber(limits[limit], 1) + "% MAC";
                updateBalanceMarker(root, "balance-limit-" + limit, limits[limit]);
            }
            const referenceCargo = planning.cargoTitles.includes(title) ||
                /^LoVis (?:C-47|C-53|R4D|Dakota) - .+ - Cargo Configuration - (Classic|Retrofit)$/.test(title);
            const referenceTroop = planning.troopTitles.includes(title) ||
                /^LoVis (?:C-47|C-53|R4D|Dakota) - .+ - Troop Configuration - (Classic|Retrofit)$/.test(title);
            const dc3Match = /^LoVis (?:DC-3|DST) - (?:.+ - )?(Cargo|21-Seat|28-Seat|Sleeper) Configuration - (Classic|Retrofit)$/.exec(title);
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
            const showDiagram = cabin === 1 && !dedicatedPassenger;
            const showPassenger = cabin === 2 && !!dedicatedPassenger;
            const sleeper = dc3Configuration === "sleeper";
            root.querySelector("#plan-diagram").hidden = !showDiagram;
            root.querySelector("#plan-passenger-diagram").hidden = !showPassenger;
            root.querySelector("#plan-passenger-heading").textContent = sleeper
                ? "SLEEPER CABIN - PROVISIONAL" : "PASSENGER CABIN - SCHEMATIC";
            for (let index = 2; index <= 10; index++) {
                const button = root.querySelector("#plan-passenger-" + index);
                button.disabled = !showPassenger || this.planApplyPending;
                const selected = showPassenger && this.planPassengerStation === index;
                button.classList[selected ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", String(selected));
                root.querySelector("#plan-passenger-weight-" + index).textContent = "-- LB";
                if (index <= 8) {
                    root.querySelector("#plan-passenger-extra-" + index).hidden = dc3Configuration !== "28-seat";
                    root.querySelector("#plan-passenger-pair-" + index).hidden = sleeper;
                    root.querySelector("#plan-passenger-label-" + index).textContent =
                        (sleeper ? "GROUP " : "ROW ") + (index - 1);
                }
            }
            this.planZoneFirstIndex = -1;
            for (const zone of planning.cargoCompartments) {
                const button = root.querySelector("#plan-zone-" + zone.name);
                const available = showDiagram && stations.some(station => station.compartment === zone.name);
                if (available && this.planZone === zone.name)
                    this.planZoneFirstIndex = stations.findIndex(station => station.compartment === zone.name);
                button.disabled = !available || this.planApplyPending;
                const selected = available && this.planZone === zone.name;
                button.classList[selected ? "add" : "remove"]("active");
                button.classList.remove("over");
                button.setAttribute("aria-pressed", String(selected));
                button.textContent = zone.name + "\n" + (available ? "-- LB" : "N/A");
                button.setAttribute("aria-label", "Compartment " + zone.name +
                    (available ? ", load unavailable" : ", not modeled"));
            }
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
                const label = name + (compartment
                    ? " (LB; " + compartment.name + " MAX " + compartment.capacity + (shared ? " SHARED" : "") + ")"
                    : " (LB)");
                root.querySelector("#plan-name-payload-" + index).textContent = name;
                root.querySelector("#plan-payload-" + index).setAttribute("aria-label", label);
                root.querySelector("#plan-payload-" + index).setAttribute("title", label);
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
                ? "LIVE GROSS: " + gross.toFixed(0) + " LB | LIVE CG: " + displayNumber(cg, 1) + "% REFERENCE CHORD."
                : "LIVE WEIGHT OR CG UNAVAILABLE.";
            let inputError = false;
            const overrides = (prefix, items, live) => items.map((item, index) => {
                const input = root.querySelector("#plan-" + prefix + "-" + index);
                input.placeholder = live[index] === null ? "N/A" : live[index].toFixed(0);
                root.querySelector("#plan-live-" + prefix + "-" + index).textContent =
                    "LIVE: " + (live[index] === null ? "N/A" : live[index].toFixed(0)) +
                    (prefix === "fuel" ? " GAL" : " LB");
                const id = "plan-" + prefix + "-" + index;
                if (!this.planDirty.has(id)) {
                    if (this.planEditing !== id) input.value = live[index] === null ? "" : live[index].toFixed(0);
                    return live[index];
                }
                const raw = String(input.value || "").trim();
                if (input.validity && input.validity.badInput) {
                    inputError = true;
                    return null;
                }
                if (!raw) return live[index];
                const value = Number(raw);
                if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value > 1000000 ||
                    (prefix === "fuel" && value > item.capacity)) {
                    inputError = true;
                    return null;
                }
                if (live[index] !== null && value === Number(live[index].toFixed(0))) {
                    this.planDirty.delete(id);
                    return live[index];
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
                root.querySelector("#balance-result").textContent = "INVALID PLAN: USE WHOLE NUMBERS WITHIN TANK CAPACITY.";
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
            root.querySelector("#balance-graphic-planned").textContent = displayNumber(projectedCg, 1) + "% APPROX.";
            updateBalanceMarker(root, "balance-marker-planned", projectedCg);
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
                " LB | APPROX CG: " + displayNumber(projectedCg, 1) + "% | MODEL MAX GROSS: " + maximum.toFixed(0) +
                " LB" + (plannedGross > maximum ? " (OVER MODEL MAXIMUM)" : "") +
                (overCompartments.length ? " | OVER COMPARTMENT LIMIT: " + overCompartments.join(", ") : "") + ".";
            const changes = [];
            for (const [prefix, items, live, values] of [
                ["payload", stations, payload, plannedPayload],
                ["fuel", planning.fuelTanks, fuel, plannedFuel]
            ]) {
                items.forEach((item, index) => {
                    const input = "#plan-" + prefix + "-" + index;
                    if (this.planDirty.has(input.slice(1)) &&
                        String(root.querySelector(input).value || "").trim() && values[index] !== live[index])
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
        // @tester-begin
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
        // @tester-end
        refresh() {
            this.refreshParking();
            this.refreshFlightLog();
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
            // @tester-begin
            this.refreshFailureTests(title);
            const shimmyEnabled=this.readServiceNumber("L:Lovis_Tailwheel_Shimmy_Physical_Enabled");
            const shimmySpeed=this.readServiceNumber("GROUND VELOCITY","knots");
            const shimmySafe=this.inspectionReady()&&shimmySpeed!==null&&shimmySpeed>=0&&shimmySpeed<0.5&&
                this.readServiceNumber("L:Lovis_Preheat_Classic")===1;
            if(this.shimmyConfirmation&&(!shimmySafe||Date.now()>=this.shimmyConfirmation.expires||
                this.shimmyConfirmation.title!==title))this.shimmyConfirmation=null;
            if(this.shimmyAwaiting) {
                if(this.shimmyAwaiting.title!==title) {
                    this.shimmyStatus="AIRCRAFT CHANGED; REQUEST ACKNOWLEDGEMENT CANCELED.";
                    this.shimmyAwaiting=null;
                } else if(shimmyEnabled===this.shimmyAwaiting.value) {
                    this.shimmyStatus=shimmyEnabled?"ARMED FOR THIS LOAD; NOT A VALIDATED HANDLING MODEL.":
                        "DISABLED; VERIFY APPLIED YAW RATE RETURNS TO ZERO.";
                    this.shimmyAwaiting=null;
                } else if(Date.now()>=this.shimmyAwaiting.expires) {
                    this.shimmyStatus="SETTING NOT ACKNOWLEDGED; NO AUTOMATIC RETRY.";
                    this.shimmyAwaiting=null;
                }
            }
            const shimmyButton=root.querySelector("#btn-shimmy-physical");
            shimmyButton.textContent=shimmyEnabled===1?"DISABLE PHYSICAL SHIMMY":
                this.shimmyConfirmation?"CONFIRM PHYSICAL SHIMMY":"ENABLE PHYSICAL SHIMMY (EXPERIMENTAL)";
            const shimmyAvailable=this.readServiceNumber("L:Lovis_Tailwheel_Shimmy_Physical_Available")===1;
            const shimmyFailure=this.readServiceNumber("L:Lovis_Tailwheel_Shimmy_Physical_Failure");
            shimmyButton.disabled=this.shimmyPending||this.shimmyAwaiting!==null||
                (shimmyEnabled!==1&&(!shimmySafe||!shimmyAvailable));
            shimmyButton.setAttribute("aria-pressed",shimmyEnabled===1?"true":"false");
            root.querySelector("#shimmy-physical-status").textContent=shimmyFailure>0?
                "PHYSICAL SHIMMY STOPPED; NATIVE ERROR "+shimmyFailure+". SOUND CUE IS INDEPENDENT." : this.shimmyStatus||
                (shimmyAvailable?"OFF BY DEFAULT EACH LOAD; SOUND CUE IS INDEPENDENT.":
                    "PHYSICAL SHIMMY FRAME CALLBACK UNAVAILABLE; SOUND CUE IS INDEPENDENT.");
            // @tester-end
            const identity = window.LovisAircraftIdentity20261204.resolve(
                window.LovisAutomaticOwnerMetadata20261122, title);
            const airframe = identity ? identity.airframe : null;
            // @tester-begin
            const alertBanner = root.querySelector("#test-alerts-banner");
            const alerts = [];
            if (this.testAlertsEnabled && this.ownerReceipt && this.ownerReceipt.status === "log_read" &&
                this.ownerReceipt.title === title && this.readServiceNumber("L:Lovis_Persistence_Ready") === 2) {
                for (const id of [1, 2]) {
                    const running = this.readServiceNumber("GENERAL ENG COMBUSTION:" + id, "bool");
                    const rpm = this.readServiceNumber("GENERAL ENG RPM:" + id, "rpm");
                    const pressure = this.readServiceNumber("ENG OIL PRESSURE:" + id, "psi");
                    const factor = this.readServiceNumber("L:Lovis_Eng" + id + "_Contamination_Factor");
                    if (running === 1 && rpm !== null && rpm > 1200 && pressure !== null && pressure < 20)
                        alerts.push("ENG " + id + " LOW OIL PRESSURE");
                    if (running === 1 && factor !== null && factor > 0 && factor < 1)
                        alerts.push("ENG " + id + " STRAINER RESTRICTION " + Math.round(factor * 100) + "%");
                }
                const altitude = this.readServiceNumber("PRESSURE ALTITUDE", "feet");
                if (airframe === "C-47" && altitude !== null && altitude > 12000 &&
                    this.readServiceNumber("L:Lovis_Oxy1_Available", "bool") === 0)
                    alerts.push("PILOT OXYGEN UNAVAILABLE ABOVE 12,000 FT");
                for (const side of ["L", "R"]) {
                    if (this.readServiceNumber("L:Lovis_Brake" + side + "_Fade", "bool") === 1)
                        alerts.push("BRAKE " + side + " HOT / FADING");
                }
                if (this.readServiceNumber("L:Lovis_Elec_Fire", "bool") === 1)
                    alerts.push("ELECTRICAL SMOKE / FUMES CUE");
                const bootHealth = this.readServiceNumber("L:Lovis_Wear_Boots_Health");
                if (this.readServiceNumber("STRUCTURAL DEICE SWITCH", "bool") === 1 &&
                    bootHealth !== null && bootHealth >= 0 && bootHealth <= 25)
                    alerts.push("DEICE BOOTS WORN; EFFECTIVENESS NOT MODELED");
            }
            alertBanner.hidden = alerts.length === 0;
            alertBanner.textContent = alerts.length ? "TEST DIAGNOSTICS: " + alerts.join(" | ") : "";
            // @tester-end
            if (this.wearAwaiting) {
                const wait = this.wearAwaiting;
                const receipt = this.readServiceNumber("L:Lovis_" + wait.command + "_Receipt");
                if (wait.title !== title || Date.now() >= wait.expires) {
                    this.wearAwaiting = null;
                    this.wearStatus = "REQUEST NOT CONFIRMED; CHECK AIRCRAFT RECORD. NO AUTOMATIC RETRY.";
                } else if (Number.isSafeInteger(receipt) && receipt > wait.receipt) {
                    const status = this.readServiceNumber("L:Lovis_" + wait.command + "_Status");
                    this.wearAwaiting = null;
                    this.wearStatus = status === 1 ? "REQUEST ACCEPTED FOR THIS AIRCRAFT RECORD." :
                        "REQUEST REFUSED; CHECK PARKED CONDITIONS. RESET ALSO REQUIRES POWER OFF.";
                }
            }
            const wearEnabled = this.readServiceNumber("L:Lovis_Wear_Enabled");
            if (this.wearConfirmation && (this.wearConfirmation.title !== title || wearEnabled !== 0 ||
                !this.inspectionReady() || Date.now() >= this.wearConfirmation.expires))
                this.wearConfirmation = null;
            const wearLocked = !this.inspectionReady() || ![0, 1].includes(wearEnabled) ||
                this.wearRequestPending || !!this.wearAwaiting;
            const wearToggle = root.querySelector("#wear-enabled");
            wearToggle.textContent = ![0, 1].includes(wearEnabled) ? "WEAR & TEAR: UNAVAILABLE" :
                "WEAR & TEAR: " + (wearEnabled ? "ON" : "OFF");
            wearToggle.setAttribute("aria-pressed", String(wearEnabled === 1));
            wearToggle.disabled = wearLocked;
            root.querySelector("#wear-reset-actions").hidden = wearEnabled !== 0;
            root.querySelector("#btn-wear-reset").disabled = wearLocked;
            root.querySelector("#btn-wear-reset").textContent = this.wearConfirmation ? "CONFIRM RESET SYSTEMS" : "RESET SYSTEMS (OPTIONAL)";
            root.querySelector("#btn-wear-reset-cancel").hidden = !this.wearConfirmation;
            root.querySelector("#wear-status").textContent = this.wearStatus ||
                (wearEnabled === 0 ? "NEW WEAR STOPPED; EXISTING CONDITION RETAINED." : "SAVED PER AIRCRAFT.");
            root.querySelector("#airframe-identity").textContent = airframe
                ? "DOUGLAS " + (identity.designation || airframe) : "AIRCRAFT TYPE UNAVAILABLE";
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
                }
            }
            if (this.failureEffectsConfirmation && (this.failureEffectsConfirmation.title !== title ||
                !this.inspectionReady() || Date.now() >= this.failureEffectsConfirmation.expires))
                this.failureEffectsConfirmation = null;
            const faultKnown = [0, 1].includes(disabled);
            const faultLocked = !this.inspectionReady() || ![1, 2, 4, 6, 7, 8, 9].includes(failureStatus) || !faultKnown ||
                !!this.failureEffectsRequestPending || !!this.failureEffectsAwaiting;
            const requestedOn = disabled === 0 || failureStatus === 9;
            failureEffects.textContent = !faultKnown ? "FAILURES: UNAVAILABLE" :
                this.failureEffectsConfirmation ? "CONFIRM FAILURES ON" :
                failureStatus === 9 ? "FAILURES: ON (WAITING)" :
                requestedOn ? "FAILURES: ON" : "FAILURES: OFF";
            failureEffects.setAttribute("aria-pressed", faultKnown && requestedOn ? "true" : "false");
            failureEffects.disabled = faultLocked;
            root.querySelector("#failure-effects-status").textContent = this.failureEffectsRequestError ||
                (this.failureEffectsConfirmation ? "WARNING: RECORDED UNREPAIRED FAULTS MAY TAKE EFFECT. THIS DOES NOT REPAIR OR OVERRIDE EXTERNAL MSFS FAILURES. CONFIRM WITHIN 15 SECONDS." :
                this.failureEffectsAwaiting || this.failureEffectsRequestPending ? "REQUEST SENT; WAITING FOR THE AIRCRAFT." : ({
                0: "WAITING FOR AIRCRAFT SETTINGS.",
                1: "LOVIS FAILURES ON. WEAR USES ITS OWN SWITCH.",
                2: "LOVIS FAILURES OFF. EXISTING DAMAGE RETAINED.",
                3: "WAITING FOR THE AIRCRAFT TO CHECK ACTIVE FAILURES.",
                4: "EFFECTS OFF; ALREADY-APPLIED NATIVE FAILURES REMAIN; RELOAD BEFORE THE NEXT FLIGHT. NO REPAIR WAS PERFORMED.",
                5: "SETTINGS ERROR. CHECK THE AIRCRAFT LOG AND RELOAD; THE CURRENT STATE IS NOT CONFIRMED.",
                6: "SETTING UNCHANGED: ENABLING EFFECTS REQUIRES EXPLICIT CONFIRMATION.",
                7: "SETTING UNCHANGED: A GENERATOR TEST IS RUNNING.",
                8: "SETTING NOT APPLIED: PARK WITH ENGINES FULLY STOPPED AND BRAKE SET. NO IN-FLIGHT CHANGES.",
                9: "FAILURES ON IS WAITING FOR SAFE PARKED CONDITIONS."
            })[failureStatus] || "FAILURE-EFFECTS SETTING UNAVAILABLE.");
            root.querySelector("#livery-identity").textContent = title
                ? this.liveryName(title) + (airline ? " | CALLSIGN: " + airline : "")
                : airline ? "CALLSIGN: " + airline : "AIRCRAFT: UNAVAILABLE";
            const hb1 = g("L:Lovis_Hobbs_Eng1"), hb2 = g("L:Lovis_Hobbs_Eng2"), cyc = Math.round(g("L:Lovis_Landing_Cycles"));
            const inspectionAges = [25, 50, 100].map(interval =>
                this.readServiceNumber("L:Lovis_" + (interval === 25 ? "Hours_Since_Insp" : "Hours_Since_" + interval + "Hr_Insp")));
            const inspectionKnown = inspectionAges.every(age => age !== null && age >= 0);
            const inspectionDue = inspectionKnown ? Math.min(...inspectionAges.map((age, index) => [25, 50, 100][index] - age)) : null;

            root.querySelector("#val-hb1").textContent = hb1.toFixed(1);
            root.querySelector("#val-hb2").textContent = hb2.toFixed(1);
            root.querySelector("#val-cyc").textContent = cyc;
            const dueEl = root.querySelector("#val-due");
            dueEl.textContent = inspectionDue === null ? "N/A" : inspectionDue <= 0 ? "DUE" : displayNumber(inspectionDue, 1);
            dueEl.className = inspectionDue === null ? "" : inspectionDue <= 0 ? "ink-red" : inspectionDue <= 2.5 ? "ink-warn" : "ink-ok";
            const inspectionMarkup =
                inspectionAges.map((age, index) => {
                    const interval = [25, 50, 100][index];
                    return '<div class="lovis-row"><span>' + interval + '-HR INSPECTION</span><span class="' +
                        (age === null || age < 0 ? "" : age >= interval ? "ink-red" : interval - age <= 2.5 ? "ink-warn" : "ink-ok") +
                        '">' + (age === null || age < 0 ? "N/A" : age >= interval
                        ? "DUE / " + displayNumber(age - interval, 1) + " H OVER" : displayNumber(interval - age, 1) + " H REMAIN") + "</span></div>";
                }).join("");
            if (this.inspectionMarkup !== inspectionMarkup && Date.now() >= (this.gridClickHold && this.gridClickHold.inspection || 0)) {
                root.querySelector("#inspection-grid").innerHTML = inspectionMarkup;
                this.inspectionMarkup = inspectionMarkup;
            }

            const read = name => this.readServiceNumber(name);
            const metadata = window.LovisAutomaticOwnerMetadata20261122;
            const oxygenAircraft = window.LovisAircraftIdentity20261204.resolve(metadata, title);
            const oxygenFitted = oxygenAircraft && oxygenAircraft.airframe === "C-47";
            const troops = oxygenFitted ? read("L:Lovis_Oxy_Troops") : null;
            const troopFlow = oxygenFitted ? read("L:Lovis_Oxy_Troop_Flow_Lpm") : null;
            const heatFitted = !!airframe;
            const heatValue = (name, format) => {
                const value = heatFitted ? read(name) : null;
                return value === null ? "N/A" : format(value);
            };
            root.querySelector("#environment-grid").innerHTML = [
                ["COCKPIT TEMPERATURE (EST.)", heatValue("L:Lovis_Heat2_Room_C", value => displayNumber(value, 1) + " C")],
                ["CABIN TEMPERATURE (EST.)", heatValue("L:Lovis_Heat1_Room_C", value => displayNumber(value, 1) + " C")],
                ["HEAT CONTROL", heatValue("L:Lovis_CabinHeat_Enabled", value => value === 1 ? "ON" : value === 0 ? "OFF" : "N/A")],
                ["HEAT SPILL VALVES", heatValue("L:Lovis_CabinHeat_Spill", value => value === 1 ? "OPEN" : value === 0 ? "CLOSED" : "N/A")]
            ].map(([label, value]) => '<div class="lovis-row"><span>' + label + "</span><span>" + value + "</span></div>").join("");
            const troopsOn = troops !== null && troops > 0;
            root.querySelector("#troop-oxygen-status").textContent = this.troopRequestError || "TROOP OXYGEN: " + (airframe === "DC-3" ? "NOT FITTED" :
                !oxygenFitted || troops === null ? "N/A" : troopsOn ? "ALL " + Math.round(troops) + " TROOPS ON COPILOT BANK" +
                    (troopFlow !== null && troopFlow > 0 ? " (" + displayNumber(troopFlow, 1) + " L/MIN)" : "") : "OFF");
            const troopButton = root.querySelector("#btn-troops");
            troopButton.disabled = !oxygenFitted || troops === null;
            troopButton.textContent = troopsOn ? "ALL TROOPS OFF OXYGEN" : "ALL TROOPS ON OXYGEN";
            troopButton.setAttribute("aria-pressed", troopsOn ? "true" : "false");
            const maintenanceSupplyNames = new Set(["Hyd_Accumulator_Precharge_Psi", "Prop_Alcohol_Pct",
                "Windshield_Alcohol_Pct", "Battery_Electrolyte_Pct"]);
            const supplyValue = (item, index) => {
                const value = read("L:Lovis_" + item.name);
                const valid = value !== null && value >= 0 && value <= item.max;
                const warning = valid && ((item.low !== undefined && value < item.low) ||
                    (item.high !== undefined && value > item.high));
                const water = /^Fuel_.*_Water_Ml$/.test(item.name);
                const waterBand = !valid || !water ? "" :
                    (value < 0.1 ? "NONE" : value < 2 ? "TRACE" :
                        value < 15 ? "GLOBULES" : value < 120 ? "LAYER" : "ALL");
                const tread = /^Tire_(Left|Right|Tail)_Health$/.test(item.name);
                const treadBand = !valid || !tread ? "" : value > 70 ? "GOOD" : value >= 30 ? "FAIR" : "WORN";
                const display = !valid ? "N/A" : tread ? treadBand : water ? waterBand :
                    displayNumber(value, item.unit === "ML" ? 2 : 1) + " " + item.unit;
                const statusClass = !valid ? "" : tread ? (treadBand === "GOOD" ? "ink-ok" :
                    treadBand === "FAIR" ? "ink-warn" : "ink-red") : water ? "fuel-water-" + waterBand.toLowerCase() :
                    warning ? "ink-warn" : "ink-ok";
                const service = metadata.serviceItems.find(candidate => !candidate.transient && candidate.values &&
                    Object.prototype.hasOwnProperty.call(candidate.values, item.name));
                const target = service && valid ? ' data-supply-index="' + index +
                    '" title="Double-click: ' + service.label + " - " + service.action.replace(/&/g, "&amp;") + '"' : "";
                return '<span class="' + statusClass + '"' + target + '>' +
                    display + (warning && !tread ? " CHECK" : "") + "</span>";
            };
            const tireOrder = ["Tire_Left_Psi", "Tire_Left_Health", "Tire_Right_Psi",
                "Tire_Right_Health", "Tire_Tail_Psi", "Tire_Tail_Health"];
            const supplyEntries = metadata.maintenanceSupplies.map((item, index) => ({ item, index }));
            const tireEntries = tireOrder.map(name => {
                const entry = supplyEntries.find(candidate => candidate.item.name === name);
                if (!entry) throw new Error("Missing tire reading: " + name);
                return entry;
            });
            const suppliesMarkup = [...tireEntries, ...supplyEntries.filter(entry => !tireOrder.includes(entry.item.name))]
                .map(({ item, index }) => {
                if (maintenanceSupplyNames.has(item.name) || /^Fuel_.*_Sediment_Ml$/.test(item.name)) return "";
                if (/^Fuel_.*_Water_Ml$/.test(item.name)) {
                    const sedimentIndex = metadata.maintenanceSupplies.findIndex(entry =>
                        entry.name === item.name.replace("_Water_Ml", "_Sediment_Ml"));
                    if (sedimentIndex < 0) throw new Error("Missing sediment reading for " + item.name);
                    const label = item.name === "Fuel_Strainer1_Water_Ml" ? "LEFT ENGINE SUMP / STRAINER" :
                        item.name === "Fuel_Strainer2_Water_Ml" ? "RIGHT ENGINE SUMP / STRAINER" :
                        item.label.replace(" WATER", " SUMP");
                    return '<div class="lovis-row lovis-sump-row"><span>' + label + '</span><span>WATER ' +
                        supplyValue(item, index) + " / SED " +
                        supplyValue(metadata.maintenanceSupplies[sedimentIndex], sedimentIndex) + "</span></div>";
                }
                return '<div class="lovis-row"><span>' + item.label + "</span>" + supplyValue(item, index) + "</div>";
            }).join("");
            if (this.suppliesMarkup !== suppliesMarkup && Date.now() >= (this.gridClickHold && this.gridClickHold.supplies || 0)) {
                root.querySelector("#supplies-grid").innerHTML = suppliesMarkup;
                this.suppliesMarkup = suppliesMarkup;
            }
            const listedItems = this.listedMaintenanceItems();
            // @tester-begin
            if (!listedItems.includes(this.maintenanceItem)) this.maintenanceItem = listedItems[0];
            const selectedItem = this.maintenanceItem;
            const component = metadata.maintenanceItems[selectedItem - 1];
            root.querySelector("#maintenance-item").textContent = (listedItems.indexOf(selectedItem) + 1) + " / " +
                listedItems.length + " - " + component.label;
            const supplyItem = metadata.serviceItems[this.serviceItem - 1];
            const listedServices = this.listedServiceItems();
            root.querySelector("#service-item").textContent = supplyItem ?
                (listedServices.indexOf(this.serviceItem) + 1) + " / " +
                    listedServices.length + " - " + supplyItem.label + " - " + supplyItem.action :
                "SELECT A SERVICE ITEM.";
            for (const item of listedServices) {
                const button = root.querySelector("#supply-item-" + item);
                button.disabled = !!(this.shopRequests && this.shopRequests.Supply_Work &&
                    (this.shopRequests.Supply_Work.pending || this.shopRequests.Supply_Work.awaiting));
                button.classList[this.serviceItem === item ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", this.serviceItem === item ? "true" : "false");
            }
            const itemPrefix = "L:Lovis_Item_" + selectedItem + "_";
            const itemHours = component.untracked ? null : read(itemPrefix + "Hours");
            const itemCycles = component.untracked ? null : read(itemPrefix + "Cycles");
            const historyKnown = component.untracked ? null : read(itemPrefix + "History_Known");
            const validItemTime = component && itemHours !== null && itemHours >= 0 &&
                Number.isSafeInteger(itemCycles) && itemCycles >= 0 && [0, 1].includes(historyKnown);
            const interval = component && component.overhaulHours;
            const itemRemaining = validItemTime && historyKnown === 1 && Number.isFinite(interval) && interval > 0
                ? interval - itemHours : null;
            root.querySelector("#item-time-status").textContent = component.untracked
                ? "COMPONENT TIME NOT TRACKED; INTERVAL / DUE UNKNOWN."
                : validItemTime
                ? (historyKnown ? "SINCE NEW / LAST RECORDED REPAIR: " : "TRACKED SINCE UPGRADE (PRIOR HISTORY UNKNOWN): ") +
                    itemHours.toFixed(2) + " H / " + itemCycles + " LANDINGS. " +
                    (Number.isFinite(interval) && interval > 0 ? "INTERVAL " + interval + " H; " : "INTERVAL UNKNOWN; ") +
                    (itemRemaining === null ? "DUE UNKNOWN." : itemRemaining <= 0 ? "OVERHAUL DUE." : itemRemaining.toFixed(1) + " H REMAIN.")
                : "COMPONENT TIME UNAVAILABLE; INTERVAL / DUE UNKNOWN.";
            // @tester-end
            const o1 = read("L:Lovis_Eng1_Oil_Gal"), o2 = read("L:Lovis_Eng2_Oil_Gal");
            const sightLevel = read("L:Lovis_Hyd_Effective_Quarts");
            const fluid = (value, warn, crit, unit, service) =>
                `<span${service && value !== null ? ` data-service-item="${service}" title="Double-click to service"` : ""} class="${value === null ? "" : this.cls(value, warn, crit)}">${value === null ? "N/A" : displayFluid(value, unit)}</span>`;
            const fluidsMarkup =
                `<div class="lovis-row"><span>ENG 1 OIL TANK</span>${fluid(o1,20,15," GAL","Oil1")}</div>` +
                `<div class="lovis-row"><span>ENG 2 OIL TANK</span>${fluid(o2,20,15," GAL","Oil2")}</div>` +
                `<div class="lovis-row"><span>HYD SIGHT LEVEL (EST.)</span>${fluid(sightLevel,7,3," QT")}</div>`;
            if (this.fluidsMarkup !== fluidsMarkup && Date.now() >= (this.gridClickHold && this.gridClickHold.fluids || 0)) {
                root.querySelector("#fluids-grid").innerHTML = fluidsMarkup;
                this.fluidsMarkup = fluidsMarkup;
            }
            const co2 = read("L:Lovis_CO2_Bottle_Used");
            root.querySelector("#inspection-co2-status").textContent =
                co2 === 0 ? "CHARGED" : co2 === 1 ? "EMPTY" : "UNAVAILABLE";

            const items = [
                ["ENG 1 CYL/BRG", "Eng1"], ["ENG 2 CYL/BRG", "Eng2"],
                ["PROP 1 GOV/HUB", "Prop1"], ["PROP 2 GOV/HUB", "Prop2"],
                ["GEN 1 BRUSHES", "Gen1"], ["GEN 2 BRUSHES", "Gen2"],
                ["STARTER 1", "Starter1"], ["STARTER 2", "Starter2"],
                ["ENG 1 FUEL PUMP", "FuelPump1"], ["ENG 2 FUEL PUMP", "FuelPump2"],
                ["ENG 1 IGNITION", "Magneto1"], ["ENG 2 IGNITION", "Magneto2"],
                ["WING FLAPS", "Flap"], ["LANDING GEAR", "Gear"],
                ["HYD SEALS/LINES", "Hyd"], ["VACUUM PUMP", "Vac"],
                ["HYD PUMP 1", "HydPump1"], ["HYD PUMP 2", "HydPump2"],
                ["DE-ICE BOOTS", "Boots"], ["WHEEL BRAKES", "Brakes"],
                ["PLUG FOUL LEFT", "Magneto1", "Plug_Foul_1"], ["PLUG FOUL RIGHT", "Magneto2", "Plug_Foul_2"]
            ];
            if (listedItems.some(index => metadata.maintenanceItems[index - 1].health === "Gyro"))
                items.push(["SPERRY GYRO PAIR", "Gyro"]);
            const healthMarkup = items.map(([lbl, health, reading]) => {
                const name = "Inspected_" + (reading || health);
                const v = read("L:Lovis_" + name);
                const item = metadata.maintenanceItems.findIndex(entry => entry.health === health);
                if (v === -1)
                    return `<div class="lovis-row"><span>${lbl}</span><span class="">NOT INSPECTED</span></div>`;
                if (v === null || v < 0 || v > 100 || item < 0)
                    return `<div class="lovis-row"><span>${lbl}</span><span class="">N/A</span></div>`;
                const log = this.ownerReceipt && this.ownerReceipt.status === "log_read" &&
                    this.ownerReceipt.title === title ? this.ownerReceipt.state.log : [];
                const snapshot = (reading || health);
                const record = log.find(entry => entry.includes(" INSPECTION_SNAPSHOT:" + snapshot + ":"));
                const date = record && Number(record.slice(record.lastIndexOf(":") + 1)) === v
                    ? reportTimestamp(record) : "TIME UNKNOWN";
                return `<div class="lovis-row"><span>${lbl}</span><span class="">INSPECTED<br>${escapeText(date)}</span></div>`;
            }).join("");
            if (this.healthMarkup !== healthMarkup && Date.now() >= (this.gridClickHold && this.gridClickHold.health || 0)) {
                root.querySelector("#health-grid").innerHTML = healthMarkup;
                this.healthMarkup = healthMarkup;
            }
            const inspectionLog = this.ownerReceipt && this.ownerReceipt.status === "log_read" &&
                this.ownerReceipt.title === title ? this.ownerReceipt.state.log : null;
            const supplyRecord = inspectionLog && inspectionLog.find(entry =>
                entry.endsWith(" INSPECTION_SUPPLIES:" + airframe));
            const supplyStatus = !inspectionLog || !airframe ? "N/A" : supplyRecord
                ? "INSPECTED<br>" + escapeText(reportTimestamp(supplyRecord)) : "NO INSPECTION RECORD";
            const supplyLabels = ["HYD MAINTENANCE RESERVE", "24V SHIP BATTERY", "ACCUMULATOR AIR PRECHARGE",
                "PROP ANTI-ICING ALCOHOL", "WINDSHIELD ANTI-ICING ALCOHOL", "BATTERY ELECTROLYTE",
                "PILOT OXYGEN REMAINING", "COPILOT OXYGEN REMAINING", "PILOT BANK PRESSURE", "COPILOT BANK PRESSURE"];
            root.querySelector("#inspection-supplies-grid").innerHTML = supplyLabels.map((label, index) =>
                '<div class="lovis-row"><span>' + label + '</span><span>' +
                (index >= 6 && airframe === "DC-3" ? "NOT FITTED" : supplyStatus) + "</span></div>").join("");
            const cycle = inspectionLog && inspectionLog.find(entry => entry.includes(" AUTO_INSP_CYCLE:"));
            const waiting = cycle && cycle.endsWith(" AUTO_INSP_CYCLE:ARMED") &&
                inspectionLog.find(entry => entry.includes(" AUTO_INSP_SUPPLY_WAIT:") &&
                    inspectionLog.indexOf(entry) < inspectionLog.indexOf(cycle));
            root.querySelector("#inspection-supplies-status").textContent = !inspectionLog
                ? "INSPECTION RECORD UNAVAILABLE."
                : waiting ? "SCHEDULED SERVICE WAITING: " + waiting.split(" AUTO_INSP_SUPPLY_WAIT:")[1]
                : "SERVICED AUTOMATICALLY DURING SCHEDULED INSPECTIONS WHEN CONDITIONS ARE SAFE.";
            // @tester-begin
            if (root.querySelector("#testing-condition-details").open) {
                root.querySelector("#testing-condition-grid").innerHTML = items.map(([label, health, reading]) => {
                    const live = read("L:Lovis_" + (reading || "Wear_" + health + "_Health"));
                    const inspected = read("L:Lovis_Inspected_" + (reading || health));
                    const format = value => value === null || value < 0 || value > 100 ? "N/A" : value.toFixed(1) + "%";
                    return `<div class="lovis-row"><span>${label}</span><span>LIVE ${format(live)} / INSPECTED ${format(inspected)}</span></div>`;
                }).join("");
                root.querySelector("#testing-fault-masks").textContent = ["Eng1", "Eng2", "Sys"].map(name => {
                    const value = read("L:Lovis_Fault_" + name);
                    return name.toUpperCase() + ": " +
                        (Number.isSafeInteger(value) && value >= 0 ? value : "N/A");
                }).join(" | ");
            }

            // @tester-end
            const maintenance = this.maintenanceStatus();

            // @tester-begin
            ["#btn-ovh-eng", "#btn-ovh-sys"].forEach(id => root.querySelector(id).disabled = maintenance !== "ready");
            for (const [kind, selector] of [["Inspection", "#inspection-action-status"], ["Item_Work", "#item-work-status"],
                ["Supply_Work", "#supply-work-status"]]) {
            // @tester-end
            // @public-begin
            for (const [kind, selector] of [["Supply_Work", "#supply-work-status"]]) {
            // @public-end
                const action = this.shopRequests && this.shopRequests[kind];
                const receipt = read("L:Lovis_" + kind + "_Receipt");
                if (action && action.awaiting) {
                    if (action.awaiting.title !== title) {
                        action.awaiting = null;
                        action.error = "AIRCRAFT CHANGED; REQUEST RESULT NOT CONFIRMED.";
                    } else if (Number.isSafeInteger(receipt) && receipt > action.awaiting.receipt) {
                        if (kind === "Supply_Work" && action.origin === "electrical-inspection" &&
                            read("L:Lovis_Supply_Work_Status") === 1 &&
                            action.awaiting.request === this.serviceItem) {
                            this.supplyInspected = { item: this.serviceItem, title };
                        }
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
                        status === 1 ? "INSPECTION RECORDED; FINDINGS LOGGED. NO REPAIRS PERFORMED." :
                        status === 2 ? "SELECTED ITEM " + (kind === "Supply_Work" ? "SERVICED" : "REPAIRED") + "; BEFORE-WORK FINDINGS AND WORK LOGGED." :
                        status === -1 ? "REQUEST REFUSED: PARK, STOP ENGINES FULLY AND SET BRAKE." +
                            (frostOrigin ? "" : " ALCOHOL: DE-ICE OFF. ELECTROLYTE: SHIP/CART POWER OFF.") :
                        status === -2 ? "INVALID SHOP REQUEST REFUSED." :
                        status === -3 ? "LEGACY 10-HOUR COMMAND RETIRED; USE THE INSPECTIONS BELOW." :
                        "PARK, STOP ENGINES FULLY AND SET BRAKE.");
                root.querySelector(frostOrigin ? "#frost-status" : selector).textContent = message;
                if (kind === "Supply_Work") {
                    // @tester-begin
                    if (!frostOrigin) root.querySelector("#maintenance-supply-status").textContent = message;
                    // @tester-end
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
                // @tester-begin
                if (kind === "Item_Work") {
                    for (const id of ["#btn-item-prev", "#btn-item-next"]) root.querySelector(id).disabled = !!pending;
                    root.querySelector("#btn-item-inspect").disabled = !!pending || !this.inspectionReady();
                    root.querySelector("#btn-item-repair").disabled = !!pending || !this.inspectionReady();
                } else if (kind === "Supply_Work") {
                    root.querySelector("#btn-supply-service").disabled = !!pending || !this.supplyConfirmation ||
                        !this.supplyServiceReady(metadata.serviceItems[this.serviceItem - 1]);
                    root.querySelector("#btn-supply-cancel").hidden = !this.supplyConfirmation;
                    root.querySelector("#supply-confirmation").hidden = !this.supplyConfirmation;
                    root.querySelector("#btn-frost").disabled = !!pending || !this.frostServiceItem() ||
                        !this.supplyServiceReady(metadata.serviceItems[this.frostServiceItem() - 1]);
                }
                // @tester-end
                // @public-begin
                if (kind === "Supply_Work") {
                    root.querySelector("#btn-frost").disabled = !!pending || !this.frostServiceItem() ||
                        !this.supplyServiceReady(metadata.serviceItems[this.frostServiceItem() - 1]);
                }
                // @public-end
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
            const ambientText = ambientNow === null ? "AMBIENT UNAVAILABLE" : "AMBIENT " + displayNumber(ambientNow, 1) + " C";
            root.querySelector("#coldsoak-status").textContent = ambientText + " - " + (
                coldSoak === 1 ? "SIM WEATHER STILL SETTLING; ENGINE TEMPERATURES AND COLD-SOAK FOLLOWING IT. WAIT BEFORE STARTING." :
                coldSoak === 2 ? "AMBIENT STEADY; OVERNIGHT COLD-SOAK APPLIED." :
                coldSoak === 0 ? "COLD-SOAK SETTLING WINDOW CLOSED." : "COLD-SOAK STATUS UNAVAILABLE.");
            // @tester-begin
            if (this.supplyInspected && (!this.inspectionReady() || this.supplyInspected.title !== title))
                this.supplyInspected = null;
            if (this.supplyConfirmation && (!this.supplyInspected || !this.inspectionReady() || this.supplyConfirmation.title !== title ||
                Date.now() >= this.supplyConfirmation.expires)) this.supplyConfirmation = null;
            root.querySelector("#service-item").hidden = !!this.supplyConfirmation;
            root.querySelector("#supply-confirmation").hidden = !this.supplyConfirmation;
            const supplyAction = this.shopRequests && this.shopRequests.Supply_Work;
            root.querySelector("#btn-supply-service").disabled = !!(supplyAction &&
                (supplyAction.pending || supplyAction.awaiting)) || !this.supplyConfirmation ||
                !this.supplyServiceReady(metadata.serviceItems[this.serviceItem - 1]);
            root.querySelector("#btn-supply-cancel").hidden = !this.supplyConfirmation;
            if (this.supplyConfirmation) {
                const item = metadata.serviceItems[this.supplyConfirmation.item - 1];
                root.querySelector("#supply-confirmation-message").textContent = item
                    ? "CONFIRM SERVICE: " + item.label + " - " + item.action +
                        ". ONLY THIS ITEM CHANGES; OTHER SUPPLIES, FAULTS AND INSPECTIONS ARE RETAINED."
                    : "INVALID SERVICE SELECTION.";
            }
            for (const item of listedServices) {
                const button = root.querySelector("#supply-item-" + item);
                button.textContent = (this.supplyInspected && this.supplyInspected.item === item ? "REPAIR " : "INSPECT ") +
                    metadata.serviceItems[item - 1].label;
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
            // @tester-end
            for (const [device, label] of [["Chocks", "CHOCKS AND EXTINGUISHERS"],
                ["Gust_Locks", "GUST LOCKS"], ["Pitot_Covers", "PITOT COVERS"],
                ["Gear_Pins", "GEAR PINS"], ["Oil_Pans", "OIL DRIP PANS"],
                ["Oil_Cooler_Plug_1", "LEFT OIL COOLER PLUG"], ["Oil_Cooler_Plug_2", "RIGHT OIL COOLER PLUG"],
                ["Engine_Covers", "ENGINE COVERS"]]) {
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
                if (device === "Engine_Covers")
                    root.querySelector("#safety-Engine_Covers").hidden = this.preheatVariant() !== "classic";
                button.setAttribute("data-safety-state", [1, -1].includes(status) && [0, 1].includes(installed)
                    ? (installed === 1 ? "installed" : "removed") : "unknown");
                button.textContent = (installed === 1 ? "REMOVE " : "INSTALL ") + label;
                button.disabled = action.pending || !!action.awaiting ||
                    this.readServiceNumber("SIM ON GROUND") !== 1 ||
                    (device === "Engine_Covers" && (this.preheatVariant() !== "classic" ||
                        (installed === 1 && this.readServiceNumber("L:Lovis_Preheat_Connected") !== 0))) ||
                    ![0, 1].includes(installed) || ![1, -1].includes(status);
                root.querySelector("#status-safety-" + device).textContent = action.error ||
                    (action.pending || action.awaiting ? "REQUEST SENT; WAITING FOR THE AIRCRAFT." :
                        status === 5 ? "STATUS FAILED; RELOAD THE AIRCRAFT." :
                        ![1, -1].includes(status) || ![0, 1].includes(installed) ? "STATUS NOT READY." :
                        status === -1 ? (device === "Engine_Covers"
                            ? "REFUSED: DISCONNECT HEATERS; PARK, SET BRAKE AND STOP BOTH ENGINES."
                            : device === "Oil_Pans" || device.startsWith("Oil_Cooler_Plug_")
                            ? "REFUSED: PARK, SET BRAKE AND STOP BOTH ENGINES."
                            : "REFUSED: REMOVE STOPPED ON GROUND; INSTALL PARKED, BRAKE SET, ENGINES STOPPED, GEAR DOWN.") :
                        label + (installed ? " INSTALLED." : " REMOVED."));
            }
            const rampStatus = maintenance === "gauge"
                ? "PERSISTENCE GAUGE NOT READY — SERVICING UNAVAILABLE"
                : maintenance === "unavailable" ? "RAMP STATUS UNAVAILABLE — SERVICING LOCKED"
                : Date.now() < this.fluidServiceFeedbackUntil ? this.fluidServiceFeedback
                : maintenance === "ready" ? "DOUBLE-CLICK A SERVICEABLE VALUE TO SERVICE IT."
                : "LOCKED IN FLIGHT (PARK ON GROUND, <50 RPM, BRAKE SET)";
            root.querySelector("#ramp-status").textContent = rampStatus;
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
                (!preheatActive && (!this.preheatReady() || !this.preheatCoversReady()));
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
                (this.preheatAwaiting ? "PREHEAT REQUEST SENT; WAITING FOR THE AIRCRAFT." : "") ||
                (!preheatActive && this.preheatVariant() === "classic" && !this.preheatCoversReady()
                    ? "INSTALL ENGINE COVERS BEFORE REQUESTING PREHEAT; OIL COOLER PLUGS ARE SEPARATE." : "") || ({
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
            const coversInstalled = this.preheatVariant() === "classic" &&
                this.readServiceNumber("L:Lovis_Engine_Covers_Installed") === 1;
            const plugsInstalled = [1, 2].some(index =>
                this.readServiceNumber("L:Lovis_Oil_Cooler_Plug_" + index + "_Installed") === 1);
            root.querySelector("#preheat-cover-warning").textContent = coversInstalled || plugsInstalled
                ? "ENGINE COVERS OR OIL COOLER PLUGS INSTALLED: DISCONNECT HEATERS AND REMOVE BEFORE START." : "";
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

        // @tester-begin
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
            const inspectedPercent = (v, digits) => v === -1 ? "NOT INSPECTED" :
                v === null || !percent(v) ? "N/A" : number(v, digits, "%");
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
                ["Engine-driven pump condition (last inspected)", engine(i => "L:Lovis_Inspected_FuelPump" + i, "number", v => inspectedPercent(v, 1), health)],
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
                        12:"DISABLE AUTO-RUDDER ASSIST",13:"LEVER MOVING FORWARD",
                        14:"GYRO SEIZURE / OVERHAUL REQUIRED"})[v] || "N/A")],
                ["Sperry regulated oil (estimate)", shared("L:Lovis_Sperry_Oil_Psi", "psi", v =>
                    read("L:Lovis_Sperry_Installed", "bool") === 1 ? number(v, 1, " PSI") : "NOT INSTALLED")],
                ["Sperry gyro spin (modeled)", shared("L:Lovis_Sperry_Gyro_Spin", "number", v => number(v, 1, "%"))],
                ["Sperry gyro wear (modeled)", shared("L:Lovis_Gyro_Wear", "number", v => number(v, 1, "%"))],
                ["Sperry gyro wear stage", shared("L:Lovis_Gyro_Wear", "number", v =>
                    v <= 20 ? "NORMAL" : v < 50 ? "PRECESSION" : v < 75 ? "LAG / SLOW ERECTION" :
                    v < 90 ? "HUNTING / SLOP" : "SEIZURE / OVERHAUL")],
                ["Sperry gyro rotor (modeled)", shared("L:Lovis_Gyro_SpinRPM", "rpm", v => number(v, 0, " RPM"))],
                ["Sperry gyro wear effects", shared("L:Lovis_Gyro_Effects_Enabled", "bool", flag)],
                ["Sperry gyro seizure", shared("L:Lovis_Gyro_Seized", "bool", flag)],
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
                ["Engine health (last inspected)", engine(i => "L:Lovis_Inspected_Eng" + i, "number", v => inspectedPercent(v, 2), health)],
                ["Propeller health (last inspected)", engine(i => "L:Lovis_Inspected_Prop" + i, "number", v => inspectedPercent(v, 2), health)],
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
                ["Ignition condition (last inspected)", engine(i => "L:Lovis_Inspected_Magneto" + i, "number", v => inspectedPercent(v, 1), health)],
                ["Plug fouling (last inspected)", engine(i => "L:Lovis_Inspected_Plug_Foul_" + i, "number", v => inspectedPercent(v, 1), fouling)],
                ...boostRows(),
                ["Propeller lever", engine(i => "GENERAL ENG PROPELLER LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["Dome oil temperature", engine(i => "L:Lovis_PropDomeTempK_" + i, "number",
                    v => v === null || v === 0 ? "N/A" : number(v - 273.15, 1, " C"))],
                ["Dome dilution (modeled)", engine(i => "L:Lovis_PropDomeDilution_" + i, "number",
                    v => number(v === null ? null : v * 100, 1, "%"))],
                ["Dome cold restriction", engine(i => "L:Lovis_PropDomeViscosity_" + i, "number",
                    v => number(v === null ? null : v * 100, 1, "%"))],
                ["Cold feather failure", engine(i => "L:Lovis_PropFeatherColdFailed_" + i, "bool", flag, failure)],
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
                ["Strainer contamination factor", engine(i => "L:Lovis_Eng" + i + "_Contamination_Factor", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                ["Ice / contamination power factor (gated)", engine(i => "L:Lovis_Eng" + i + "_Power_Factor", "number", v => number(v === null ? null : v * 100, 1, "%"))],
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
                    ["Generator feeder breaker", engine(i => "LINE BREAKER PULLED:" + (i === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line"), "bool", flag, v => v === 1 ? "ink-warn" : "")],
                    ["LoVis Online diagnostic", engine(i => "L:Lovis_Gen" + i + "_Online", "bool", flag)],
                    ["Generator isolation", isolation()],
                    ["Cut-in latch", cutIn()],
                    ["Generator health (last inspected)", engine(i => "L:Lovis_Inspected_Gen" + i, "number", v => inspectedPercent(v, 2), health)],
                    ["Generator failure", engine(i => "L:Lovis_Fail_Gen" + i, "bool", flag, failure)],
                    ["Regulator fault flag", engine(i => "L:Lovis_Fail_GenReg" + i, "bool", flag, failure)],
                    ["Saved trip latch", engine(i => "L:Lovis_Gen" + i + "_Relay_Tripped", "bool", flag, v => v === 1 ? "ink-warn" : "")],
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
                    ["Engine pump condition (last inspected)", engine(i => "L:Lovis_Inspected_HydPump" + i, "number", v => inspectedPercent(v, 1), health)],
                    ["Engine pump failed", engine(i => "L:Lovis_Hyd_Pump" + i + "_Failed", "number", flag, failure)],
                    ["Pump delivery valve", engine(i => "HYDRAULIC VALVE POS:EnginePump" + i + "DeliveryValve", "percent over 100", v => number(v === null ? null : v * 100, 0, "%"))],
                    ["Brake temperature (modeled)", {
                        values: ["L:Lovis_BrakeL_Temp_C", "L:Lovis_BrakeR_Temp_C"].map(name => colored(read(name, "number"), v => number(v, 0, " C"), v => v > 450 ? "ink-red" : v > 250 ? "ink-warn" : "", "td")),
                        source: source(["L:Lovis_BrakeL_Temp_C", "L:Lovis_BrakeR_Temp_C"], "number")
                    }],
                    ["Brake fade", {
                        values: ["L:Lovis_BrakeL_Fade", "L:Lovis_BrakeR_Fade"].map(name => colored(read(name, "number"), flag, failure, "td")),
                        source: source(["L:Lovis_BrakeL_Fade", "L:Lovis_BrakeR_Fade"], "number")
                    }],
                    ["Tailwheel shimmy cue (sound only)", shared("L:Lovis_Tailwheel_Shimmy_Status", "number", v =>
                        ["WAITING / NOT FITTED", "PAUSED", "UNLOADED / SLEW", "LOCKED", "BELOW CUE SPEED",
                            "NO CONDITION CUE", "RATTLE CUE ACTIVE", "FLAT TAIL TIRE: SHIMMY SUPPRESSED"][v] || "N/A", v => v === 6 ? "ink-warn" : "")],
                    ["Shimmy cue intensity (modeled)", shared("L:Lovis_Tailwheel_Shimmy_Intensity", "number", v => number(v, 1, "%"))],
                    ["Physical shimmy experiment", shared("L:Lovis_Tailwheel_Shimmy_Physical_Status","number",v=>
                        read("L:Lovis_Persistence_Ready")!==2?"OWNER NOT READY / VERIFY ZERO YAW":
                        ["DISABLED","ARMED / NO PERTURBATION","YAW VIBRATION ACTIVE","BLOCKED BY NATIVE GUARD"][v]||"N/A")],
                    ["Physical shimmy failure", shared("L:Lovis_Tailwheel_Shimmy_Physical_Failure","number",
                        v=>v===0?"NONE":v>0?"NATIVE ERROR "+v:"N/A",v=>v>0?"ink-warn":"")],
                    ["Applied synthetic yaw rate", shared("L:Lovis_Tailwheel_Shimmy_Applied_Rate","number",v=>number(v===null?null:v*180/Math.PI,3," deg/s"))],
                    ["Physical update cadence", shared("L:Lovis_Tailwheel_Shimmy_Physical_Timing_Ready","number",v=>
                        v===1?"READY (FRAMES AT MOST 80 MS)":v===0?"BLOCKED: FRAME TIMING OR OWNER HEARTBEAT":"N/A")],
                    ["Tailwheel lock", shared("TAILWHEEL LOCK ON", "bool", flag, active)],
                    ["Tailwheel compression", shared("CONTACT POINT COMPRESSION:0", "percent over 100", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Aircraft ground speed", shared("GROUND VELOCITY", "knots", v => number(v, 1, " kt"))],
                    ["Tail tire pressure (tracked)", shared("L:Lovis_Tire_Tail_Psi", "number", v => number(v, 1, " PSI"))],
                    ["Tail tire tread (tracked)", shared("L:Lovis_Tire_Tail_Health", "number", v => number(v, 1, "%"), health)],
                    ...["Left", "Right", "Tail"].map(side => [
                        side + " tire condition", shared("L:Lovis_Tire_" + side + "_Status", "number",
                            v => ["INFLATED", "FLAT / DEFLATED", "BLOWN: REPLACE TIRE"][v] || "N/A",
                            v => v > 0 ? "ink-red" : "")
                    ]),
                    ["Tire fault-effects switch", shared("L:Lovis_FaultEffects_Tires_Enabled", "number", flag)],
                    ["Last touchdown sink rate", shared("L:Lovis_Tire_Landing_Impact_Fpm", "number", v => number(v, 0, " FPM"))],
                    ["Native tire pull", shared("L:Lovis_Tire_Pull_Status", "number", v =>
                        read("L:Lovis_Persistence_Ready") !== 2 ? "OWNER NOT READY / NO FURTHER IMPULSES" :
                        ["OFF / NO ASYMMETRIC DEMAND", "BLOCKED BY NATIVE GUARD", "ASYMMETRIC PULL ACTIVE",
                            "LIMITED: NATIVE / PILOT YAW"][v] || "N/A")],
                    ["Applied tire yaw impulse", shared("L:Lovis_Tire_Pull_Applied", "number", v =>
                        number(v === null ? null : v * 180 / Math.PI, 4, " deg/s this update"))]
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
                    ["Heater", shared("L:Lovis_CabinHeat_Enabled", "bool", flag)],
                    ["Both heat spill valves", shared("L:Lovis_CabinHeat_Spill", "bool", v => v === 1 ? "OPEN" : v === 0 ? "CLOSED" : "N/A")],
                    ["Cabin / cockpit temperature (modeled)", engine(i => "L:Lovis_Heat" + i + "_Room_C", "number", v => number(v, 1, " C"))],
                    ["Left / right hot-air duct (modeled)", engine(i => "L:Lovis_Heat" + i + "_Duct_C", "number", v => number(v, 1, " C"))],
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
            root.querySelector("#diagnostics-notes").textContent = (selectedSystem === "sperry" ? sperryNotes : system[2])
                .replace("LINE SERVICING provides", "MAINT / INSPECTIONS provides");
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
            const scroll = root.querySelector("#diagnostics-scroll");
            const scrollTop = scroll.scrollTop;
            root.querySelector("#diagnostics-body").innerHTML = rows.map(([label, reading]) =>
                `<tr><td>${label}</td>${reading.values.join("")}<td class="lovis-diag-source">${reading.source}</td></tr>`
            ).join("");
            scroll.scrollTop = scrollTop;
        }

        // @tester-end
        showLogPage(page) {
            if (page < 0 || page >= this.logPageCount) return;
            this.logPage = page;
            this.lastLogStr = null;
            const root = this.rootRef.getOrDefault();
            if (root) root.querySelector("#log-entries").scrollTop = 0;
            this.renderLog();
        }

        renderLog() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const raw = this.readLogRaw();
            if (raw === this.lastLogStr) return;
            this.lastLogStr = raw;
            for (const filter of ["ALL", "FLT", "MX", "SQK"]) {
                const button = root.querySelector("#log-filter-" + filter);
                button.classList[filter === this.filter ? "add" : "remove"]("active");
                button.setAttribute("aria-pressed", String(filter === this.filter));
            }
            const rows = raw ? raw.split("~").filter(r => {
                const description = r.replace(/^H[0-9.]+ C[0-9]+ (?:\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z )?/, "");
                return /^(?:PILOT_SQK_REQUEST:|MECHANIC_REPORT:|FLT \+|(?:AUTOMATIC )?(?:PREFLIGHT|\d+-HR) INSP|(?:ITEM |SUPPLY )?(?:INSP |OVERHAUL |SVC )|ITEM RETURNED TO SERVICE:|(?:ENGINE & PROP|AIRFRAME & SYS) OVERHAUL|(?:BOOT|OXYGEN|LINE) SVC:|GROUND SPILL CLEANED|CO2 DISCHARGED|WEAR RATE |CONDITION PRESET )/.test(description);
            }) : [];
            const filtered = rows.filter(r => {
                if (this.filter === "FLT") return r.includes("FLT +");
                if (this.filter === "MX") return r.includes("INSP") || r.includes("OVERHAUL") || r.includes("SVC") || r.includes("MECHANIC_REPORT:") || r.includes("ITEM RETURNED TO SERVICE:");
                if (this.filter === "SQK") return r.includes("PILOT_SQK_REQUEST:") || r.includes("MECHANIC_REPORT:");
                return true;
            });
            const pages = [];
            for (const r of filtered) {
                const stamped = /^(H[0-9.]+ C[0-9]+) (\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}\.\d{3}Z (.*)$/.exec(r);
                const parts = r.split(" ");
                const meta = stamped ? stamped[1] : parts.slice(0, 2).join(" ");
                const desc = pilotSquawkDescription(stamped ? stamped[7] : parts.slice(2).join(" "))
                    .replace(/^((?:ITEM )?INSP |ITEM OVERHAUL )([^:]+): (?:SQUAWK MASK|CONDITION ).*$/, "$1$2");
                const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
                const timestamp = stamped
                    ? `${Number(stamped[4])} ${months[Number(stamped[3]) - 1]} ${stamped[2]}<br>${stamped[5]}${stamped[6]}Z`
                    : "TIME UNKNOWN";
                const isMx = desc.includes("INSP") || desc.includes("OVERHAUL") || desc.includes("SVC") ||
                    desc.startsWith("PILOT SQUAWK CLOSE") || desc.startsWith("MECHANIC REPORT") ||
                    desc.startsWith("ITEM RETURNED TO SERVICE:");
                const isFlt = desc.includes("FLT");
                const isAck = desc.startsWith("PILOT SQUAWK ACK");
                const cls = isMx || isAck ? "ink-ok" : (isFlt ? "" : "ink-red");
                const sign = isAck ? "ACKNOWLEDGED" : isMx ? "A&P MECH #41" :
                    (isFlt || desc.startsWith("PILOT SQUAWK OPEN") ? "PIC LOGGED" : "OPEN SQUAWK");
                pages.push({ meta, timestamp, cls, sign, text: desc });
            }
            const pageSize = 10;
            this.logPageCount = Math.max(1, Math.ceil(pages.length / pageSize));
            this.logPage = Math.min(this.logPage, this.logPageCount - 1);
            const first = this.logPage * pageSize;
            root.querySelector("#log-page-range").textContent = pages.length
                ? (first + 1) + "-" + Math.min(first + pageSize, pages.length) + " / " + pages.length : "0 / 0";
            root.querySelector("#log-page-previous").disabled = this.logPage === 0;
            root.querySelector("#log-page-next").disabled = this.logPage >= this.logPageCount - 1;
            root.querySelector("#log-tbody").innerHTML = pages.length
                ? pages.slice(first, first + pageSize).map(page => {
                    return `<tr><td><div class="lovis-log-time">${page.timestamp}</div>${escapeText(page.meta)}</td><td class="${page.cls}">${escapeText(page.text)}</td><td>${page.sign}</td></tr>`;
                }).join("")
                : `<tr><td colspan="3">NO LOGBOOK ENTRIES IN THIS CATEGORY</td></tr>`;
        }
        render() {
            const h = sdk.FSComponent.buildComponent;
            const wearChoice = ([id, label, choices]) => h("div", { class: "lovis-wear-choice" },
                h("label", { for: id + "-trigger", class: "lovis-note" }, label),
                h("input", { id, type: "hidden", value: choices[0][0] }),
                h("button", { id: id + "-trigger", type: "button", class: "lovis-wear-trigger",
                    "aria-controls": id + "-menu", "aria-expanded": "false" }, choices[0][1]),
                h("div", { id: id + "-menu", class: "lovis-wear-menu", hidden: true },
                    ...choices.map(([value, name]) =>
                        h("button", { id: id + "-option-" + value, type: "button", class: "lovis-wear-option" }, name)),
                    h("button", { id: id + "-cancel", type: "button", class: "lovis-wear-option" }, "CANCEL"))
            );
            return h("div", { ref: this.rootRef, class: "lovis-efb-cover" },
                h("div", { id: "first-run-page", class: "lovis-parchment lovis-first-run", hidden: true },
                    h("div", { class: "lovis-title" }, "WELCOME TO LOVIS"),
                    h("div", { class: "lovis-note" }, "This aircraft needs its own maintenance record."),
                    h("div", { id: "first-run-aircraft", class: "lovis-sub" }),
                    h("div", { class: "lovis-note" },
                        "Choose starting condition for this new record only. Fluids start full."),
                    wearChoice(wearChoices[0]),
                    h("button", { id: "btn-first-run-create", class: "lovis-stamp-btn", type: "button" },
                        "CREATE AIRCRAFT RECORD"),
                    h("div", { id: "first-run-status", class: "lovis-note", role: "status", "aria-live": "polite" }),
                    h("button", { id: "btn-first-run-help", class: "lovis-stamp-btn", type: "button", hidden: true },
                        "OPEN LOGBOOK"),
                    h("button", { id: "btn-first-run-support", class: "lovis-stamp-btn", type: "button" },
                        "SUPPORT REPORT")
                ),
                h("div", { id: "support-page", class: "lovis-parchment", hidden: true },
                    h("div", { class: "lovis-title" }, "SUPPORT REPORT"),
                    h("div", { id: "support-scroll", class: "lovis-section-page" },
                        h("div", { class: "lovis-note" },
                            "READ ONLY. Includes hidden wear and failures, aircraft title and raw maintenance log, which may contain your notes. Review before sharing. Nothing is sent automatically."),
                        h("label", { for: "support-notes", class: "lovis-note" },
                            "WHAT HAPPENED? INCLUDE EXPECTED BEHAVIOR AND STEPS TO REPRODUCE."),
                        h("textarea", { id: "support-notes", maxlength: "2000", rows: "4" }),
                        h("button", { id: "btn-support-create", type: "button", class: "lovis-stamp-btn" }, "CREATE SUPPORT REPORT"),
                        h("div", { id: "support-status", class: "lovis-note", role: "status", "aria-live": "polite" },
                            "CREATE A REPORT TO CAPTURE CURRENT READINGS."),
                        h("label", { for: "support-preview", class: "lovis-note" }, "REVIEW REPORT BEFORE SHARING."),
                        h("textarea", { id: "support-preview", readonly: true, rows: "10" }),
                        h("button", { id: "btn-support-copy", type: "button", class: "lovis-stamp-btn", disabled: true }, "COPY SUPPORT REPORT"),
                        h("div", { class: "lovis-note" }, "PASTE INTO A TEXT FILE AND SEND IT WITH ANY SCREENSHOTS. IF COPY FAILS, SELECT THE REPORT AND COPY MANUALLY."),
                        h("button", { id: "btn-support-close", type: "button", class: "lovis-stamp-btn" }, "BACK")
                    )
                ),
                h("div", { id: "logbook-page", class: "lovis-parchment" },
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
                    // @tester-begin
                    h("div", { id: "test-alerts-banner", class: "lovis-note ink-warn", hidden: true,
                        role: "status", "aria-live": "polite" }),
                    // @tester-end
                    h("button", { id: "btn-view-mechanic-reports", class: "lovis-stamp-btn", hidden: true },
                        "NEW MAINTENANCE REPORT - VIEW"),
                    h("div", { class: "lovis-tabs", role: "group", "aria-label": "Logbook sections" },
                            h("button", { class: "lovis-tab-btn active", "data-tab": "tab-dispatch", "aria-pressed": "true" }, "DISPATCH"),
                            h("button", { class: "lovis-tab-btn", "data-tab": "tab-service", "aria-pressed": "false" }, "PRE-FLIGHT"),
                            h("button", { class: "lovis-tab-btn", "data-tab": "tab-flight", "aria-pressed": "false" }, "FLIGHT"),
                            h("button", { class: "lovis-tab-btn", "data-tab": "tab-shop", "aria-pressed": "false" }, "MAINT"),
                            h("button", { class: "lovis-tab-btn", "data-tab": "tab-settings", "aria-pressed": "false" }, "SETTINGS")
                    ),
                    h("div", { id: "tab-dispatch", class: "lovis-pane active" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Dispatch pages" },
                            h("button", { id: "dispatch-reports", class: "lovis-preheat-mode", "aria-pressed": "false" }, "MAINTENANCE REPORTS"),
                            h("button", { id: "dispatch-parking", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "SAVED PARKING"),
                            h("button", { id: "planning-balance", class: "lovis-preheat-mode", "aria-pressed": "false" }, "WEIGHT & BALANCE")
                        ),
                        h("div", { id: "dispatch-reports-page", class: "lovis-section-page", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "MAINTENANCE REPORTS"),
                            h("div", { id: "mechanic-report-navigation", class: "lovis-checklist-navigation", role: "group", "aria-label": "Maintenance reports", hidden: true },
                                h("button", { id: "mechanic-report-previous", class: "lovis-preheat-mode", disabled: true }, "PREVIOUS"),
                                h("span", { id: "mechanic-report-range", class: "lovis-note", "aria-live": "polite" }, "0 / 0"),
                                h("button", { id: "mechanic-report-next", class: "lovis-preheat-mode", disabled: true }, "NEXT")),
                            h("div", { id: "mechanic-reports", class: "lovis-squawks", role: "status", "aria-live": "polite" }, "READING MAINTENANCE REPORTS..."),
                            h("button", { id: "btn-open-squawk-history", class: "lovis-stamp-btn" }, "SAVED HISTORY")),
                        h("div", { id: "dispatch-parking-page", class: "lovis-section-page" },
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "SAVED PARKING LOCATION"),
                                h("div", { id: "parking-destination", class: "lovis-note" }),
                                h("div", { class: "lovis-service-actions" },
                                    h("button", { id: "btn-parking-return", class: "lovis-stamp-btn" }, "RETURN TO SAVED PARKING"),
                                    h("button", { id: "btn-parking-cancel", class: "lovis-stamp-btn", hidden: true }, "CANCEL")),
                                h("div", { id: "parking-status", class: "lovis-note", role: "status", "aria-live": "polite" })
                            ),
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "FLIGHT LOG"),
                                h("div", { id: "flight-log-status", class: "lovis-note", role: "status" }, "FLIGHT LOG WAITING FOR AIRCRAFT OWNER."),
                                h("div", { class: "lovis-checklist-navigation" },
                                    h("button", { id: "flight-log-newer", class: "lovis-preheat-mode", disabled: true }, "NEWER"),
                                    h("button", { id: "flight-log-older", class: "lovis-preheat-mode", disabled: true }, "OLDER")),
                                h("div", { class: "lovis-tbl-wrap" },
                                    h("table", { class: "lovis-tbl" },
                                        h("thead", null, h("tr", null,
                                            h("th", null, "START (UTC)"), h("th", null, "DEPT"),
                                            h("th", null, "DEST"), h("th", null, "HOBBS"), h("th", null, "TYPE"))),
                                        h("tbody", { id: "flight-log-body" }))),
                                h("div", { id: "flight-summary", class: "lovis-stamp-box", hidden: true },
                                    h("div", { id: "flight-summary-content" }),
                                    h("button", { id: "flight-summary-close", type: "button", class: "lovis-stamp-btn" }, "CLOSE SUMMARY")))
                            ),
                        h("div", { id: "planning-balance-page", class: "lovis-section-page", hidden: true },
                            h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Weight and balance pages" },
                                h("button", { id: "balance-panel-loading", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "LOADING"),
                                h("button", { id: "balance-panel-review", class: "lovis-preheat-mode", "aria-pressed": "false" }, "REVIEW")),
                            h("div", { id: "balance-panel-content-loading" },
                            h("div", { class: "lovis-note" }, "LIVE LOAD SHOWN. EDIT VALUES, THEN REVIEW AND ACCEPT."),
                            h("div", { id: "balance-live", class: "lovis-note" }, "LIVE WEIGHT OR CG UNAVAILABLE."),
                            h("div", { class: "lovis-load-map" },
                                h("img", { src: "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/dc3-planform.svg",
                                    alt: "Illustrative top view of a DC-3, nose up", class: "lovis-load-aircraft" }),
                                ...planning.fuelTanks.map((tank, index) =>
                                    h("label", { class: "lovis-load-fuel lovis-load-fuel-" + index, for: "plan-fuel-" + index },
                                        h("span", null, fuelTankLabels[tank.name] + " GAL"),
                                        h("span", { id: "plan-live-fuel-" + index, class: "lovis-visually-hidden" }, "LIVE: N/A"),
                                        h("input", { id: "plan-fuel-" + index, type: "text", inputmode: "numeric",
                                            "aria-label": fuelTankLabels[tank.name] + " gallons, maximum " + tank.capacity })
                                    ))
                            ),
                            h("div", { class: "lovis-sec-hdr" }, "PAYLOAD (LB)"),
                            h("div", { id: "plan-diagram", hidden: true },
                                h("div", { class: "lovis-cargo-direction" }, "NOSE > TAIL"),
                                h("div", { class: "lovis-cargo-diagram", role: "group", "aria-label": "Cargo compartments from nose to tail" },
                                    ...planning.cargoCompartments.map(zone =>
                                        h("button", { id: "plan-zone-" + zone.name, class: "lovis-cargo-zone",
                                            type: "button", "aria-pressed": "false", disabled: true }, zone.name)))
                            ),
                            h("div", { id: "plan-passenger-diagram", hidden: true },
                                h("div", { id: "plan-passenger-heading", class: "lovis-cargo-direction" }, "PASSENGER CABIN - SCHEMATIC"),
                                h("div", { class: "lovis-cargo-direction" }, "NOSE > TAIL | STARBOARD ABOVE"),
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
                                        "AFT BAG", h("span", { id: "plan-passenger-weight-10" }, "-- LB")))
                            ),
                            h("div", { class: "lovis-load-payload", role: "group", "aria-label": "Payload stations in pounds" },
                                ...planning.stations.map((station, index) =>
                                    h("label", { id: "balance-payload-field-" + index, class: "lovis-plan-field",
                                        for: "plan-payload-" + index },
                                        h("span", { id: "plan-name-payload-" + index }, station.name.toUpperCase()),
                                        h("span", { id: "plan-live-payload-" + index, class: "lovis-visually-hidden" }, "LIVE: N/A"),
                                        h("input", { id: "plan-payload-" + index, type: "text", inputmode: "numeric" })
                                    ))),
                            h("button", { id: "plan-reset", class: "lovis-mini-btn" }, "RESET TO LIVE LOAD")
                            ),
                            h("div", { id: "balance-panel-content-review", hidden: true },
                            h("div", { class: "lovis-balance-graphic" },
                                h("div", { class: "lovis-balance-heading" }, "CENTER OF GRAVITY"),
                                h("div", { class: "lovis-balance-picture" },
                                    h("div", { class: "lovis-balance-caption" }, "DC-3 / C-47  |  TOP VIEW  |  NOSE UP"),
                                    h("div", { class: "lovis-balance-map" },
                                        h("img", { src: "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/dc3-planform.svg",
                                            alt: "Illustrative top view of a DC-3", class: "lovis-balance-aircraft" }),
                                        h("span", { id: "balance-limit-forward", class: "lovis-cg-limit lovis-cg-limit-forward",
                                            hidden: true, "aria-hidden": "true" },
                                            h("span", { class: "lovis-cg-limit-label" }, "FWD LIMIT")),
                                        h("span", { id: "balance-limit-aft", class: "lovis-cg-limit lovis-cg-limit-aft",
                                            hidden: true, "aria-hidden": "true" },
                                            h("span", { class: "lovis-cg-limit-label" }, "AFT LIMIT")),
                                        h("span", { id: "balance-marker-live", class: "lovis-cg-marker lovis-cg-marker-live",
                                            hidden: true, "aria-hidden": "true" }),
                                        h("span", { id: "balance-marker-planned", class: "lovis-cg-marker lovis-cg-marker-planned",
                                            hidden: true, "aria-hidden": "true" })
                                    )
                                ),
                                h("div", { class: "lovis-balance-detail" },
                                h("div", { class: "lovis-balance-cg-readout" },
                                    h("div", null, h("span", null, "FWD LIMIT"),
                                        h("strong", { id: "balance-limit-forward-value" }, "UNAVAILABLE")),
                                    h("div", null, h("span", null, "AFT LIMIT"),
                                        h("strong", { id: "balance-limit-aft-value" }, "UNAVAILABLE")),
                                    h("div", null, h("span", { class: "lovis-cg-live-key" }, "LIVE CG"),
                                        h("strong", { id: "balance-graphic-live" }, "UNAVAILABLE")),
                                    h("div", null, h("span", { class: "lovis-cg-plan-key" }, "PLANNED CG"),
                                        h("strong", { id: "balance-graphic-planned" }, "UNAVAILABLE"))
                                ),
                                h("div", { class: "lovis-note" }, "CG PROJECTION IS APPROXIMATE; DATUM MAPPING IS UNVERIFIED. NOT AN APPROVED LOADING ENVELOPE.")
                                )
                            ),
                            h("div", { id: "balance-result", class: "lovis-note" }, "PLAN UNAVAILABLE."),
                            h("details", { class: "lovis-diagnostic-limits" },
                                h("summary", null, "COMPARTMENT LIMITS AND ASSUMPTIONS"),
                                h("div", { id: "plan-compartments", class: "lovis-note" }),
                                h("div", { id: "plan-cabin", class: "lovis-note" }, "CABIN MODEL UNAVAILABLE.")),
                            h("div", { id: "plan-apply-status", class: "lovis-note" }, "ACCEPT APPLIES EDITED FIELDS; PARTIAL APPLICATION IS POSSIBLE. PARK, SET BRAKE, STOP ENGINES."),
                            h("button", { id: "plan-apply", class: "lovis-mini-btn" }, "ACCEPT AND APPLY")
                            )
                        )
                    ),
                    h("div", { id: "tab-service", class: "lovis-pane" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Pre-flight pages" },
                            h("button", { id: "service-preflight", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "PREFLIGHT"),
                            h("button", { id: "service-cold", class: "lovis-preheat-mode", "aria-pressed": "false" }, "COLD OPS")
                        ),
                        h("div", { id: "service-preflight-page", class: "lovis-section-page" },
                        h("div", { class: "lovis-sec-hdr" }, "FLUID QUANTITIES"),
                        h("div", { class: "lovis-note" }, "READINGS MAY NOT BE INITIALIZED IMMEDIATELY AFTER LOADING."),
                        h("div", { class: "lovis-grid", id: "fluids-grid" }),
                        h("div", { id: "ramp-status", class: "lovis-note", role: "status", "aria-live": "polite" }, "PARK ON GROUND, STOP ENGINES AND SET BRAKE FOR RAMP WORK"),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "TIRES & FUEL SAMPLES"),
                            h("div", { class: "lovis-note" }, "DOUBLE-CLICK TO SERVICE. PRESSURE INFLATES; TREAD REPLACES. DRAINING CLEARS THAT SUMP OR STRAINER."),
                            h("div", { class: "lovis-grid", id: "supplies-grid" }),
                            h("div", { id: "supply-work-status", class: "lovis-note", role: "status", "aria-live": "polite" })
                        ),
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "SAFETY GEAR"),
                                h("div", { class: "lovis-note" }, "REMOVE BEFORE FLIGHT. CHOCKS INCLUDE EXTINGUISHERS. DEVICES CANNOT BE REMOVED AIRBORNE."),
                                h("div", { class: "lovis-note" }, "COOLER PLUGS: PARK, BRAKE SET, ENGINES STOPPED. LEFT / RIGHT INDEPENDENT; A RETAINED PLUG CAN OVERHEAT OIL."),
                                h("div", { class: "lovis-safety-devices" },
                                    ...[["Chocks", "CHOCKS AND EXTINGUISHERS"],
                                        ["Gust_Locks", "GUST LOCKS"], ["Pitot_Covers", "PITOT COVERS"],
                                        ["Gear_Pins", "GEAR PINS"], ["Oil_Pans", "OIL DRIP PANS"],
                                        ["Oil_Cooler_Plug_1", "LEFT OIL COOLER PLUG"], ["Oil_Cooler_Plug_2", "RIGHT OIL COOLER PLUG"],
                                        ["Engine_Covers", "ENGINE COVERS"]].map(([device, label]) =>
                                        h("div", { id: "safety-" + device, class: "lovis-safety-device" },
                                            h("div", { id: "status-safety-" + device, class: "lovis-note" }),
                                            h("button", { id: "btn-safety-" + device, class: "lovis-stamp-btn" },
                                                "REMOVE " + label))))
                            )
                        ),
                        h("div", { id: "service-cold-page", class: "lovis-section-page", hidden: true },
                            h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "COLD WEATHER OPS"),
                            h("div", { id: "coldsoak-status", class: "lovis-note" }, "COLD-SOAK STATUS UNAVAILABLE."),
                            h("div", { class: "lovis-sub-hdr" }, "ENGINE PREHEAT"),
                            h("div", { class: "lovis-note" }, "EXTERNAL HEAT TO 30 C; ALREADY WARM ENGINES ARE NOT COOLED."),
                            h("div", { class: "lovis-note" }, "30 C IS A SERVICE TARGET, NOT A VERIFIED STARTING MINIMUM."),
                            h("div", { class: "lovis-note" }, "DISCONNECT BEFORE STARTING; NO STARTER INTERLOCK IS PROVIDED."),
                            h("div", { id: "preheat-cover-warning", class: "lovis-note ink-warn", role: "status" }),
                            h("div", { class: "lovis-preheat-controls" },
                                h("div", { class: "lovis-preheat-modes", role: "group", "aria-label": "Preheat service speed" },
                                    h("button", { id: "preheat-mode-1", class: "lovis-preheat-mode", "aria-pressed": "false" }, "IMMEDIATE"),
                                    h("button", { id: "preheat-mode-2", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "ACCELERATED (5 MIN)"),
                                    h("button", { id: "preheat-mode-3", class: "lovis-preheat-mode", "aria-pressed": "false" }, "NORMAL (15 MIN)")
                                ),
                                h("button", { id: "btn-preheat", class: "lovis-stamp-btn" }, "REQUEST ENGINE PREHEAT")
                            ),
                            h("div", { id: "preheat-status", class: "lovis-note" }, "PREHEAT STATUS UNAVAILABLE."),
                            h("div", { id: "preheat-temperatures", class: "lovis-note" }, "ENGINE TEMPERATURES UNAVAILABLE.")
                        ),
                            h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sub-hdr" }, "AIRFRAME FROST / SNOW"),
                            h("div", { class: "lovis-note" }, "CLEARS THE MODELED FROST / SNOW ONLY, WITH 30 MIN HOLDOVER BEFORE IT CAN BUILD AGAIN; NATIVE MSFS WING AND WINDSHIELD ICE IS NOT REMOVED. ALSO ENDS THE COLD-SOAK SETTLING WINDOW."),
                            h("div", { id: "native-ice-status", class: "lovis-note" }, "MSFS STRUCTURAL ICE UNAVAILABLE."),
                            h("div", { id: "frost-status", class: "lovis-note" }, "FROST STATUS UNAVAILABLE."),
                            h("button", { id: "btn-frost", class: "lovis-stamp-btn" }, "DE-ICE / BRUSH OFF AIRFRAME")
                        )
                        ),
                    ),
                    h("div", { id: "tab-shop", class: "lovis-pane" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Maintenance pages" },
                            h("button", { id: "shop-inspections", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "INSPECTIONS"),
                            h("button", { id: "shop-log", class: "lovis-preheat-mode", "aria-pressed": "false" }, "CONTINUOUS LOG")
                        ),
                        h("div", { id: "shop-inspections-page", class: "lovis-section-page" },
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "INSPECTION DUE"),
                                h("div", { class: "lovis-grid", id: "inspection-grid" })
                            ),
                            h("div", { class: "lovis-row" },
                                h("span", null, "CO2 FIRE BOTTLE"),
                                h("span", { id: "inspection-co2-status" }, "UNAVAILABLE")),
                            h("div", { class: "lovis-sec-hdr" }, "LAST COMPONENT INSPECTION"),
                            h("div", { class: "lovis-grid", id: "health-grid" }),
                            h("div", { class: "lovis-grid", id: "inspection-supplies-grid" }),
                            h("div", { id: "inspection-supplies-status", class: "lovis-note", role: "status" })
                    ),
                    h("div", { id: "tab-log", class: "lovis-section-page", hidden: true },
                        h("div", { class: "lovis-system-tabs", role: "group", "aria-label": "History filter" },
                            ...[["ALL", "ALL"], ["FLT", "FLIGHTS"], ["MX", "MAINT"], ["SQK", "SQUAWKS"]].map(([value, label]) =>
                                h("button", { id: "log-filter-" + value, class: "lovis-preheat-mode" + (this.filter === value ? " active" : ""),
                                    "aria-pressed": String(this.filter === value) }, label))
                        ),
                        h("div", { id: "owner-log-status", class: "lovis-note" }, "WAITING FOR PER-AIRCRAFT OWNER"),
                        h("div", { class: "lovis-checklist-navigation", role: "group", "aria-label": "History entries" },
                            h("button", { id: "log-page-previous", class: "lovis-preheat-mode", disabled: true }, "NEWER"),
                            h("span", { id: "log-page-range", class: "lovis-note", "aria-live": "polite" }, "0 / 0"),
                            h("button", { id: "log-page-next", class: "lovis-preheat-mode", disabled: true }, "OLDER")),
                        h("div", { id: "log-entries", class: "lovis-tbl-wrap", tabindex: "0", "aria-label": "Saved history" },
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
                        ),
                        h("details", { class: "lovis-log-advanced" },
                            h("summary", null, "ADVANCED"),
                            h("div", { class: "lovis-note" }, "RAW DEBUG COPY MAY REVEAL UNDISCOVERED FAULTS."),
                            h("div", { class: "lovis-log-bar" },
                                h("button", { id: "btn-copy-log", class: "lovis-mini-btn" }, "COPY RAW DEBUG LOG"),
                                h("button", { id: "btn-clear-log", class: "lovis-mini-btn danger" }, "CLEAR")))
                    ),
                    ),
                    h("div", { id: "tab-settings", class: "lovis-pane" },
                        h("button", { id: "btn-support-open", type: "button", class: "lovis-stamp-btn" }, "SUPPORT REPORT"),
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Settings pages" },
                            h("button", { id: "settings-page-realism", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "REALISM"),
                            // @tester-begin
                            h("button", { id: "settings-page-fault-tests", class: "lovis-preheat-mode", "aria-pressed": "false" }, "TESTING")
                            // @tester-end
                        ),
                        h("div", { id: "settings-realism", class: "lovis-section-page" },
                        h("div", { id: "settings-cart" },
                        h("div", { class: "lovis-sec-hdr" }, "CART AVAILABILITY"),
                        h("div", { class: "lovis-note" }, "SIMULATED SERVICE AVAILABILITY."),
                        h("div", { class: "lovis-preheat-modes", role: "group", "aria-label": "Cart availability" },
                            h("button", { id: "cart-mode-0", class: "lovis-preheat-mode", "aria-pressed": "false" }, "ALWAYS AVAILABLE"),
                            h("button", { id: "cart-mode-1", class: "lovis-preheat-mode", "aria-pressed": "false" }, "UNAVAILABLE"),
                            h("button", { id: "cart-mode-2", class: "lovis-preheat-mode", "aria-pressed": "false" }, "RANDOM")
                        ),
                        h("div", { id: "cart-status", class: "lovis-note" }, "CART STATUS UNAVAILABLE."),
                        ),
                        h("div", { id: "settings-wear" },
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { class: "lovis-sec-hdr" }, "REALISM"),
                            h("button", { id: "failure-effects", class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "FAILURES: UNAVAILABLE"),
                            h("div", { id: "failure-effects-status", class: "lovis-note" }, "WAITING FOR AIRCRAFT SETTINGS"),
                            h("button", { id: "wear-enabled", class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "WEAR & TEAR: UNAVAILABLE"),
                            h("div", { id: "wear-status", class: "lovis-note", role: "status", "aria-live": "polite" }, "WAITING FOR AIRCRAFT SETTINGS."),
                            h("div", { id: "wear-reset-actions", hidden: true },
                                h("button", { id: "btn-wear-reset", class: "lovis-stamp-btn", disabled: true }, "RESET SYSTEMS (OPTIONAL)"),
                                h("button", { id: "btn-wear-reset-cancel", class: "lovis-stamp-btn", hidden: true }, "CANCEL RESET")),
                            h("div", { class: "lovis-note" }, "CHANGE WHILE PARKED, BRAKE SET, ENGINES STOPPED. OFF DOES NOT REPAIR DAMAGE. RESET ALSO REQUIRES POWER OFF.")
                        )
                        )),
                        // @tester-begin
                        h("div", { id: "settings-fault-tests", class: "lovis-section-page", hidden: true },
                            h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Testing pages" },
                                h("button", { id: "testing-panel-faults", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "FAILURES"),
                                h("button", { id: "testing-panel-diagnostics", class: "lovis-preheat-mode", "aria-pressed": "false" }, "DIAGNOSTICS"),
                                h("button", { id: "testing-panel-condition", class: "lovis-preheat-mode", "aria-pressed": "false" }, "CONDITION"),
                                h("button", { id: "testing-panel-maintenance", class: "lovis-preheat-mode", "aria-pressed": "false" }, "MANUAL MX"),
                                h("button", { id: "testing-panel-shimmy", class: "lovis-preheat-mode", "aria-pressed": "false" }, "SHIMMY"),
                                h("button", { id: "testing-panel-generator", class: "lovis-preheat-mode", "aria-pressed": "false" }, "GENERATOR"),
                                h("button", { id: "testing-panel-recovery", class: "lovis-preheat-mode", "aria-pressed": "false" }, "RECOVERY")),
                            h("div", { id: "testing-content-diagnostics", hidden: true },
                                h("div", { class: "lovis-system-tabs", role: "group", "aria-label": "Diagnostics systems" },
                                    ...diagnosticSystems.map(([id, label]) => h("button", {
                                        class: "lovis-system-btn" + (id === this.diagnosticsSystem ? " active" : ""),
                                        "data-system": id, title: label, "aria-label": label,
                                        "aria-pressed": id === this.diagnosticsSystem ? "true" : "false"
                                    }, diagnosticShortLabels[id]))
                                ),
                                h("div", { id: "avionics-subtabs", class: "lovis-avionics-tabs", role: "group", "aria-label": "Avionics/AP systems", hidden: this.diagnosticsSystem !== "avionics" },
                                    ...avionicsSystems.map(([id, label]) => h("button", {
                                        class: "lovis-avionics-btn" + (id === this.avionicsSystem ? " active" : ""),
                                        "data-system": id, "aria-pressed": id === this.avionicsSystem ? "true" : "false"
                                    }, label))
                                ),
                                h("div", { id: "diagnostics-title", class: "lovis-sec-hdr" }, "LIVE ENGINE / PROP DIAGNOSTICS - READ ONLY"),
                                h("div", { id: "diagnostics-status", class: "lovis-note" }, "WAITING FOR READINGS"),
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
                                    ),
                                    h("div", { id: "diagnostics-notes", class: "lovis-note lovis-diagnostics-notes" }, diagnosticSystems[0][2]),
                                    h("div", { class: "lovis-note lovis-diagnostics-notes" }, "OWNER SOURCE: L:Lovis_Persistence_Ready (number). ZERO DOES NOT PROVE INITIALIZATION. GREEN: ACTIVE / NORMAL | AMBER: CAUTION | RED: WARNING. GREEN DOES NOT MEAN SAFE IN ALL CONDITIONS.")
                                )
                            ),
                            h("div", { id: "testing-content-maintenance", hidden: true },
                                h("div", { class: "lovis-stamp-box" },
                                    h("div", { class: "lovis-sec-hdr" }, "MANUAL INSPECTION"),
                                    h("div", { class: "lovis-preheat-modes", role: "group", "aria-label": "Manual inspection interval" },
                                        ...[25, 50, 100].map(interval =>
                                            h("button", { id: "test-inspection-" + interval, class: "lovis-preheat-mode", type: "button" },
                                                interval + "-HR INSPECTION"))),
                                    h("div", { id: "inspection-action-status", class: "lovis-note", role: "status", "aria-live": "polite" })
                                ),
                                h("div", { class: "lovis-stamp-box" },
                                    h("div", { class: "lovis-sec-hdr" }, "ELECTRICAL INSPECTION & REPAIR"),
                                    h("div", { id: "maintenance-supply-actions", class: "lovis-supply-list", role: "group", "aria-label": "Select electrical repair" },
                                        ...this.listedServiceItems().map(itemIndex => {
                                            const item = window.LovisAutomaticOwnerMetadata20261122.serviceItems[itemIndex - 1];
                                            return h("button", {
                                                id: "supply-item-" + itemIndex,
                                                class: "lovis-preheat-mode lovis-supply-item" + (itemIndex === this.serviceItem ? " active" : ""),
                                                type: "button",
                                                "aria-pressed": itemIndex === this.serviceItem ? "true" : "false"
                                            }, "INSPECT " + item.label);
                                        })
                                    ),
                                    h("div", { id: "service-item", class: "lovis-selected-item", role: "status", "aria-live": "polite" }),
                                    h("div", { id: "supply-confirmation", class: "lovis-confirmation", hidden: true },
                                        h("div", { id: "supply-confirmation-message", class: "lovis-note", role: "status", "aria-live": "polite" }),
                                        h("div", { class: "lovis-service-actions" },
                                            h("button", { id: "btn-supply-service", class: "lovis-stamp-btn", disabled: true }, "CONFIRM SERVICE"),
                                            h("button", { id: "btn-supply-cancel", class: "lovis-stamp-btn" }, "CANCEL"))
                                    ),
                                    h("div", { id: "maintenance-supply-status", class: "lovis-note", role: "status", "aria-live": "polite" })
                                ),
                                h("div", { class: "lovis-stamp-box" },
                                    h("div", { class: "lovis-sec-hdr" }, "INDIVIDUAL ITEM WORK"),
                                    h("div", { class: "lovis-item-picker", role: "group", "aria-label": "Component selection" },
                                        h("button", { id: "btn-item-prev", class: "lovis-stamp-btn" }, "PREVIOUS ITEM"),
                                        h("button", { id: "btn-item-next", class: "lovis-stamp-btn" }, "NEXT ITEM")
                                    ),
                                    h("div", { id: "maintenance-item", class: "lovis-selected-item", role: "status", "aria-live": "polite" }),
                                    h("div", { id: "item-work-status", class: "lovis-note" }),
                                    h("div", { id: "item-time-status", class: "lovis-note" }),
                                    h("button", { id: "btn-item-inspect", class: "lovis-stamp-btn" }, "INSPECT SELECTED ITEM"),
                                    h("button", { id: "btn-item-repair", class: "lovis-stamp-btn" }, "OVERHAUL / REPAIR SELECTED ITEM")
                                ),
                                h("div", { class: "lovis-actions" },
                                    h("button", { id: "btn-ovh-eng", class: "lovis-stamp-btn" }, "OVERHAUL ENGINES"),
                                    h("button", { id: "btn-ovh-sys", class: "lovis-stamp-btn" }, "OVERHAUL AIRFRAME"))
                            ),
                            h("div", { id: "testing-content-recovery", hidden: true },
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
                                    h("div", { class: "lovis-note" }, "REVIEW THE STOPPED AIRCRAFT AND SELECTORS BEFORE RECOVERY. NO SELECTOR EVENT IS SENT. RECOVERY SKIPS THE OLD SAVED SELECTION ON RELOAD."),
                                    h("div", { class: "lovis-note" }, "COCKPIT / NATIVE CODES: OFF 0 / 0; LEFT AUX 1 / 4 OR 6; LEFT MAIN 2 / 2 OR 19; RIGHT MAIN 3 / 3 OR 20; RIGHT AUX 4 / 5 OR 7."),
                                    h("button", { id: "btn-review-fuel-journal", class: "lovis-mini-btn" }, "REVIEW FUEL RESTORE"),
                                    h("button", { id: "btn-confirm-fuel-recovery", class: "lovis-mini-btn", disabled: true }, "CONFIRM FUEL RECOVERY"),
                                    h("div", { id: "fuel-recovery-status", class: "lovis-note" }, "NO RECOVERY PREPARED."),
                                    h("pre", { id: "fuel-recovery-snapshot" })
                                )
                            ),
                            h("div", { id: "testing-content-generator", hidden: true },
                            h("details", { id: "generator-test-preparation", class: "lovis-diagnostic-limits" },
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
                                h("div", { id: "generator-preparation-status", class: "lovis-note" }, "NO TEST PREPARED."),
                                h("pre", { id: "generator-preparation-snapshot" })
                            ),
                            ),
                            h("div", { id: "testing-content-shimmy", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "EXPERIMENTAL TAILWHEEL SHIMMY"),
                            h("button", { id: "btn-shimmy-physical", class: "lovis-stamp-btn", disabled: true, "aria-pressed": "false" }, "ENABLE PHYSICAL SHIMMY (EXPERIMENTAL)"),
                            h("div", { id: "shimmy-physical-status", class: "lovis-note" }, "OFF BY DEFAULT EACH LOAD; SOUND CUE IS INDEPENDENT."),
                            h("div", { class: "lovis-note" }, "PARKED WITH ENGINES STOPPED; DISABLE BEFORE TAKEOFF. NO RUDDER OR BRAKE COMMANDS.")
                            ),
                            h("div", { id: "testing-content-condition", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "DIAGNOSTICS"),
                            h("label", { for: "test-alerts", class: "lovis-note" },
                                h("input", { id: "test-alerts", type: "checkbox" }), " SHOW OPTIONAL TEST DIAGNOSTICS IN THIS EFB"),
                            h("div", { id: "test-alerts-status", class: "lovis-note" }, "OFF BY DEFAULT; NOT A COCKPIT WARNING SYSTEM."),
                            h("details", { id: "testing-condition-details", class: "lovis-diagnostic-limits" },
                                h("summary", null, "TESTING: LIVE WEAR AND FAULTS"),
                                h("div", { class: "lovis-note" }, "READ ONLY. REVEALS HIDDEN WEAR AND FAULTS; NOT A PILOT MAINTENANCE REPORT. INSPECTED VALUES ARE LAST RECORDED SNAPSHOTS."),
                                h("div", { id: "testing-fault-masks", class: "lovis-note" }, "FAULT MASKS UNAVAILABLE."),
                                h("div", { id: "testing-condition-grid", class: "lovis-grid" })
                            ),
                            ),
                            h("div", { id: "testing-content-faults" },
                            h("div", { class: "lovis-sec-hdr" }, "GROUND TIRE FAILURE TEST"),
                            h("div", { class: "lovis-note" }, "BLOWS THE LEFT TIRE AND SAVES THE DAMAGE. REPLACE & INFLATE AFTER TEST."),
                            h("button", { id: "btn-ground-tire-blow", class: "lovis-stamp-btn", disabled: true }, "GROUND TEST: BLOW LEFT TIRE"),
                            h("div", { id: "ground-tire-test-status", class: "lovis-note", "aria-live": "polite" }, "PARKED, ENGINES OFF; FAILURE EFFECTS MUST BE ON."),
                            h("div", { class: "lovis-sec-hdr" }, "REVERSIBLE TESTS"),
                            h("div", { class: "lovis-note" }, "RUN IN ORDER. CONFIRM EACH TEST, SWITCH IT OFF, THEN ACKNOWLEDGE BEFORE ADVANCING. TEST INPUTS ARE SESSION-ONLY."),
                            h("div", { class: "lovis-note" }, "ARM PARKED, STATIONARY, BRAKE SET, SLEW OFF. ENGINE-RUNNING OR AIRBORNE ACTIVATION NEEDS A SECOND HAZARD CONFIRMATION. DISARM BEFORE TAKEOFF."),
                            h("button", { id: "btn-fault-test-arm", class: "lovis-stamp-btn", disabled: true }, "ARM TESTS WHILE PARKED"),
                            h("div", { id: "failure-test-progress", class: "lovis-note" }, "TEST 01 OF 9: GENERATOR 1 FAILURE"),
                            h("div", { class: "lovis-sec-hdr" }, "ELECTRICAL"),
                            ...failureTestControls.slice(0, 4).map(([id, label]) =>
                                h("button", { id: "test-fault-" + id, class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "TEST " + label)),
                            h("div", { class: "lovis-sec-hdr" }, "HYDRAULICS"),
                            ...failureTestControls.slice(4).map(([id, label]) =>
                                h("button", { id: "test-fault-" + id, class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "TEST " + label)),
                            h("div", { class: "lovis-sec-hdr" }, "CARBURETOR ICE"),
                            ...failureTestIceControls.map(({ engine }) =>
                                h("div", { class: "lovis-test-ice" },
                                    h("button", { id: "test-ice-enable-" + engine, class: "lovis-stamp-btn lovis-fault-toggle", "aria-pressed": "false", disabled: true }, "ENGINE " + engine + " TEST ICE: OFF"),
                                    h("label", { id: "test-ice-label-" + engine, for: "test-ice-level-" + engine, class: "lovis-note" }, "TEST ICE LEVEL: 0%"),
                                    h("input", { id: "test-ice-level-" + engine, type: "range", min: "0", max: "100", step: "1", value: "0", disabled: true })
                                )),
                            h("div", { class: "lovis-sec-hdr" }, "TIRE SOUND PREVIEW"),
                            h("div", { class: "lovis-note" }, "PARKED-ONLY, CONFIRMED SOUND PREVIEW. IT DOES NOT DEFLATE OR DAMAGE A TIRE."),
                            h("button", { id: "btn-tire-sound-test", class: "lovis-stamp-btn", disabled: true }, "TEST 09: PLAY TIRE BLOWOUT SOUND"),
                            h("button", { id: "btn-fault-test-ack", class: "lovis-stamp-btn", disabled: true }, "ACKNOWLEDGE & NEXT TEST"),
                            h("button", { id: "btn-fault-test-reset", class: "lovis-stamp-btn", disabled: true }, "CONFIRM RESET OF ALL TEST OVERRIDES"),
                            h("div", { id: "failure-test-status", class: "lovis-note", "aria-live": "polite" }, "TEST CONTROLS UNAVAILABLE UNTIL THE AIRCRAFT OWNER IS READY."),
                            h("div", { class: "lovis-note" }, "NO NATIVE ENGINE, FUEL-PUMP, BRAKE, VACUUM, FIRE OR PERSISTENT TIRE-DAMAGE INJECTION.")
                            )
                        )
                    // @tester-end
                    ),
                    h("div", { id: "tab-flight", class: "lovis-pane" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Flight log pages" },
                            h("button", { id: "flight-section-active", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "ACTIVE FLIGHT"),
                            h("button", { id: "flight-section-squawks", class: "lovis-preheat-mode", "aria-pressed": "false" }, "SQUAWKS & REMARKS")
                        ),
                        h("div", { id: "flight-active-page", class: "lovis-section-page" },
                        h("div", { class: "lovis-planning-tabs", role: "group", "aria-label": "Active flight views" },
                            h("button", { id: "flight-checklist", class: "lovis-preheat-mode", "aria-pressed": "false" }, "CHECKLIST"),
                            h("button", { id: "flight-troops", class: "lovis-preheat-mode", "aria-pressed": "false" }, "HEATER"),
                            h("button", { id: "flight-live", class: "lovis-preheat-mode active", "aria-pressed": "true" }, "FLIGHT DATA")
                        ),
                        h("div", { id: "flight-live-page", class: "lovis-planning-page" },
                            h("div", { class: "lovis-sec-hdr" }, "LIVE FLIGHT DATA - READ ONLY"),
                            h("div", { class: "lovis-note" }, "SCROLL DOWN FOR CRUISE SETTINGS."),
                            h("div", { class: "lovis-tbl-wrap" },
                                h("table", { class: "lovis-tbl lovis-flight-data" },
                                    h("thead", null, h("tr", null, h("th", null, "READING"), h("th", null, "ENG 1"), h("th", null, "ENG 2"))),
                                    h("tbody", { id: "flight-live-body" })
                                )
                            ),
                            h("div", { class: "lovis-note" }, "CHT AMBER ABOVE 232 C CONTINUOUS, RED AT 260 C. ENDURANCE IS TOTAL FUEL AT CURRENT TOTAL FLOW, NO RESERVE."),
                            h("div", { id: "planning-cruise-page", class: "lovis-planning-page" },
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
                            )
                        ),
                        h("div", { id: "flight-troops-page", class: "lovis-planning-page", hidden: true },
                            h("div", { class: "lovis-stamp-box" },
                                h("div", { class: "lovis-sec-hdr" }, "HEATER - READ ONLY"),
                                h("div", { class: "lovis-grid", id: "environment-grid" }),
                                h("div", { class: "lovis-note" }, "TEMPERATURES ARE MODELED ESTIMATES. HEAT CONTROL ON DOES NOT GUARANTEE HEAT: THE CORRESPONDING ENGINE MUST RUN AND SPILL VALVES MUST BE CLOSED.")
                            ),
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
                            h("div", { id: "checklist-menu", class: "lovis-checklist-sections", role: "group", "aria-label": "Checklist sections" },
                                ...flightChecklist.map(([title], index) =>
                                    h("button", { id: "checklist-section-" + index, class: "lovis-preheat-mode" }, title))),
                            h("div", { id: "checklist-detail", hidden: true },
                                h("div", { id: "checklist-scroll", "aria-label": "Selected checklist" },
                                    ...flightChecklist.map(([title, items], index) =>
                                        h("section", { id: "checklist-content-" + index, hidden: true },
                                            h("h3", { class: "lovis-sec-hdr" }, title),
                                            h("ol", null, ...items.map((item, itemIndex) =>
                                                h("li", { id: "checklist-item-" + index + "-" + itemIndex,
                                                    value: itemIndex + 1 }, item)))))),
                                h("button", { id: "checklist-return", class: "lovis-stamp-btn" }, "RETURN TO CHECKLISTS"))
                        ),
                        ),
                        h("div", { id: "flight-squawks-page", class: "lovis-section-page", hidden: true },
                            h("div", { class: "lovis-sec-hdr" }, "REPORT A SQUAWK"),
                            h("div", { class: "lovis-squawk-fields" },
                                h("div", { class: "lovis-squawk-picker" },
                                    h("button", { id: "pilot-system-trigger", class: "lovis-preheat-mode",
                                        "aria-expanded": "false", "aria-controls": "pilot-system-menu" }, "SYSTEM: SELECT"),
                                    h("div", { id: "pilot-system-menu", class: "lovis-squawk-menu", hidden: true },
                                        h("div", { class: "lovis-squawk-buttons" }, ...pilotSquawkSystems.map(([value, label]) =>
                                            h("button", { id: "pilot-system-" + value, class: "lovis-preheat-mode", "aria-pressed": "false" }, label))),
                                        h("button", { id: "pilot-system-cancel", class: "lovis-stamp-btn" }, "CANCEL"))),
                                h("div", { class: "lovis-squawk-picker" },
                                    h("button", { id: "pilot-symptom-trigger", class: "lovis-preheat-mode", disabled: true,
                                        "aria-expanded": "false", "aria-controls": "pilot-symptom-menu" }, "SYMPTOM: SELECT"),
                                    h("div", { id: "pilot-symptom-menu", class: "lovis-squawk-menu", hidden: true },
                                        ...pilotSquawkSystems.map(([system, , symptoms]) =>
                                            h("div", { id: "pilot-symptoms-" + system, class: "lovis-squawk-buttons", hidden: true },
                                                ...symptoms.map((symptom, index) =>
                                                    h("button", { id: "pilot-symptom-" + system + "-" + index, class: "lovis-preheat-mode", "aria-pressed": "false" }, symptom)))),
                                        h("button", { id: "pilot-symptom-cancel", class: "lovis-stamp-btn" }, "CANCEL")))),
                            h("label", { for: "pilot-squawk-remarks" }, "REMARKS (REQUIRED FOR OTHER)"),
                            h("input", { id: "pilot-squawk-remarks", type: "text", maxlength: 100 }),
                            h("button", { id: "btn-submit-pilot-squawk", class: "lovis-stamp-btn" }, "REPORT SQUAWK"),
                            h("div", { id: "pilot-squawk-status", class: "lovis-note", role: "status" }),
                            h("div", { class: "lovis-sec-hdr" }, "OPEN SQUAWKS"),
                            h("div", { class: "lovis-checklist-navigation", role: "group", "aria-label": "Open squawks" },
                                h("button", { id: "open-report-previous", class: "lovis-preheat-mode", disabled: true }, "PREVIOUS"),
                                h("span", { id: "open-report-range", class: "lovis-note", "aria-live": "polite" }, "0 / 0"),
                                h("button", { id: "open-report-next", class: "lovis-preheat-mode", disabled: true }, "NEXT")),
                            h("div", { id: "pilot-squawk-reports", class: "lovis-squawks", role: "status", "aria-live": "polite" }, "READING OPEN SQUAWKS...")
                        )
                )
            ));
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
    LovisDC3LogbookPage.prototype.refreshPilotSquawkChoices=function() {
        const root = this.rootRef.getOrDefault();
        if (!root) return;
        const selected = this.pilotSquawkSystem || "";
        const selectedSystem = pilotSquawkSystems.find(([system]) => system === selected);
        root.querySelector("#pilot-system-trigger").textContent = "SYSTEM: " + (selectedSystem ? selectedSystem[1] : "SELECT");
        root.querySelector("#pilot-symptom-trigger").textContent = "SYMPTOM: " + (this.pilotSquawkSymptom || "SELECT");
        root.querySelector("#pilot-symptom-trigger").disabled = !selectedSystem;
        for (const [system, , symptoms] of pilotSquawkSystems) {
            const active = selected === system;
            const button = root.querySelector("#pilot-system-" + system);
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
            root.querySelector("#pilot-symptoms-" + system).hidden = !active;
            symptoms.forEach((symptom, index) => {
                const choice = root.querySelector("#pilot-symptom-" + system + "-" + index);
                const chosen = active && symptom === this.pilotSquawkSymptom;
                choice.classList.toggle("active", chosen);
                choice.setAttribute("aria-pressed", String(chosen));
            });
        }
    };
    LovisDC3LogbookPage.prototype.submitPilotSquawk=async function(action, reportId) {
        const root = this.rootRef.getOrDefault();
        if (!root || this.pilotSquawkPending) return;
        const status = root.querySelector("#pilot-squawk-status");
        try {
            const system = action === "open" ? this.pilotSquawkSystem || "" : "";
            const symptom = action === "open" ? this.pilotSquawkSymptom || "" : "";
            const remarks = action === "open" ? root.querySelector("#pilot-squawk-remarks").value.trim() : "";
            const encode = value => encodeURIComponent(value).replace(/~/g, "%7E");
            const encodedSymptom = encode(symptom), encodedRemarks = encode(remarks);
            const selectedSystem = pilotSquawkSystems.find(([value]) => value === system);
            if (action === "open" && (!selectedSystem || !selectedSystem[2].includes(symptom) ||
                (symptom === "OTHER" && !remarks))) {
                status.textContent = "SELECT A SYSTEM AND SYMPTOM; DESCRIBE OTHER IN REMARKS.";
                return;
            }
            if (action === "open" && (encodedSymptom.length > 40 || encodedRemarks.length > 360))
                throw new Error("Use shorter remarks if they contain special characters.");
            if (action === "close" && !this.inspectionReady())
                throw new Error("Park, stop both engines and set the parking brake before closing.");
            if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
            const report = reportId || this.logClient.newPilotReportId();
            this.pilotSquawkPending = { report, action, id: null, system, symptom, remarks };
            status.textContent = "REQUESTING; WAIT FOR THE SAVED CONFIRMATION.";
            const receipt = await this.logClient.requestPilotSquawk(action, report, system, encodedSymptom, encodedRemarks);
            this.pilotSquawkPending.id = receipt.id;
            this.pilotSquawkPending.title = receipt.title;
            this.pilotSquawkPending.epoch = receipt.epoch;
        } catch (error) {
            this.pilotSquawkPending = null;
            console.error("Pilot squawk request failed", error);
            status.textContent = "NOT CONFIRMED: " + String(error.message || error) + " CHECK LOG BEFORE RETRYING.";
        }
    };
    LovisDC3LogbookPage.prototype.refreshPilotSquawks=function(receipt) {
        const root = this.rootRef.getOrDefault();
        if (!root) return;
        const container = root.querySelector("#pilot-squawk-reports");
        const mechanicContainer = root.querySelector("#mechanic-reports");
        const mechanicBanner = root.querySelector("#btn-view-mechanic-reports");
        const log = receipt && receipt.status === "log_read" ? receipt.state.log : null;
        if (!log) {
            this.updateReportPage("mechanic", 0);
            this.updateReportPage("open", 0);
            if (this.pilotSquawkPending && this.pilotSquawkPending.id) {
                this.pilotSquawkPending = null;
                root.querySelector("#pilot-squawk-status").textContent =
                    "OUTCOME UNKNOWN; OWNER UNAVAILABLE. CHECK THE LOG BEFORE RETRYING.";
            }
            container.textContent = "PILOT REPORTS UNAVAILABLE.";
            mechanicContainer.textContent = "MECHANIC REPORTS UNAVAILABLE.";
            this.mechanicReportMarkup = null;
            root.querySelector("#mechanic-report-navigation").hidden = true;
            mechanicBanner.hidden = true;
            return;
        }
        if (this.pilotSquawkPending && this.pilotSquawkPending.id &&
            (receipt.title !== this.pilotSquawkPending.title || receipt.epoch !== this.pilotSquawkPending.epoch)) {
            this.pilotSquawkPending = null;
            root.querySelector("#pilot-squawk-status").textContent =
                "OUTCOME UNKNOWN AFTER AIRCRAFT RELOAD. CHECK THE LOG BEFORE RETRYING.";
        }
        const closed = new Set(), open = [], acknowledged = new Set(), unread = [], results = new Map();
        for (const entry of log) {
            const result = / MECHANIC_REPORT:([a-f0-9]{32}):(NO_FINDINGS|INSPECTED|REPAIRED|OPEN):([^~]*)$/.exec(entry);
            if (result) {
                if (!results.has(result[1])) results.set(result[1], result);
                if (!acknowledged.has(result[1])) unread.push(result);
            }
            const match = / PILOT_SQK_REQUEST:([a-f0-9-]+):(OPEN|CLOSE|ACK|RECHECK|REFUSED):([a-f0-9]{32})(?::([^:]*):([^:]*):([^:]*))?$/.exec(entry);
            if (!match) continue;
            if (this.pilotSquawkPending && match[1] === this.pilotSquawkPending.id) {
                root.querySelector("#pilot-squawk-status").textContent = match[2] === "REFUSED"
                    ? this.pilotSquawkPending.action === "recheck"
                        ? "RECHECK REFUSED; ACKNOWLEDGE THE REPORT FIRST AND CHECK THE AIRCRAFT RECORD."
                        : this.pilotSquawkPending.action === "close"
                        ? "REQUEST REFUSED: INSPECT OR REPAIR THE REPORTED SYSTEM FIRST, THEN CLOSE WHILE PARKED."
                        : "REPORT REFUSED; CHECK THE OPEN-REPORT LIMIT AND AIRCRAFT RECORD."
                    : match[2] === "ACK" ? "MECHANIC REPORT ACKNOWLEDGED AND SAVED."
                    : match[2] === "RECHECK" ? "RECHECK REQUESTED AND SAVED; WORK WAITS FOR SAFE PARKING."
                    : "PILOT SQUAWK " + (match[2] === "OPEN" ? "REPORTED" : "CLOSED") + " AND SAVED.";
                const pending = this.pilotSquawkPending;
                if (match[2] === "OPEN" && pending.action === "open" &&
                    this.pilotSquawkSystem === pending.system && this.pilotSquawkSymptom === pending.symptom &&
                    root.querySelector("#pilot-squawk-remarks").value.trim() === pending.remarks) {
                    this.pilotSquawkSystem = "";
                    this.pilotSquawkSymptom = "";
                    root.querySelector("#pilot-squawk-remarks").value = "";
                    this.refreshPilotSquawkChoices();
                }
                this.pilotSquawkPending = null;
            }
            if (match[2] === "CLOSE") closed.add(match[3]);
            else if (match[2] === "ACK") acknowledged.add(match[3]);
            else if (match[2] === "OPEN" && !closed.has(match[3])) open.push(match);
        }
        const mechanicPages = [];
        for (const match of unread) {
            const origin = log.find(entry => entry.includes(":OPEN:" + match[1] + ":"));
            const pilot = origin ? origin.slice(origin.indexOf(" PILOT_SQK_REQUEST:") + 1) : "";
            const text = pilotSquawkDescription("MECHANIC_REPORT:" + match[1] + ":" + match[2] + ":" + match[3]).replace(/ \| /g, "\n") +
                "\nMECHANIC: " + reportTimestamp(match.input) +
                (pilot ? "\n\n" + pilotSquawkDescription(pilot) + "\nFILED: " + reportTimestamp(origin) : "");
            mechanicPages.push({ id: match[1], text });
        }
        this.updateReportPage("mechanic", mechanicPages.length);
        this.updateReportPage("open", open.length);
        root.querySelector("#mechanic-report-navigation").hidden = mechanicPages.length <= 1;
        const mechanicMarkup = mechanicPages.length ? mechanicPages.slice(this.mechanicReportPage, this.mechanicReportPage + 1).map(page => {
            return `<div class="lovis-mechanic-report"><div class="lovis-report-body" tabindex="0">${escapeText(page.text).replace(/\n/g, "<br>")}</div><button class="lovis-stamp-btn" data-ack-report="${page.id}">ACKNOWLEDGE</button></div>`;
        }).join("") : "NO NEW MECHANIC REPORTS.";
        if (this.mechanicReportMarkup !== mechanicMarkup) {
            mechanicContainer.innerHTML = mechanicMarkup;
            this.mechanicReportMarkup = mechanicMarkup;
        }
        mechanicBanner.hidden = !unread.length;
        if (unread.length && this.mechanicOpening) {
            this.mechanicOpening = false;
            this.dispatchPage = "reports";
            this.showTab("tab-dispatch");
        }
        container.innerHTML = open.length ? open.slice(this.openReportPage, this.openReportPage + 1).map(match => {
            const needsRecheck = results.has(match[3]) && match[4] !== "OTHER";
            const button = needsRecheck
                ? `<button class="lovis-mini-btn" data-recheck-report="${match[3]}"${unread.some(item => item[1] === match[3]) ? " disabled" : ""}>RECHECK</button>`
                : `<button class="lovis-mini-btn" data-close-report="${match[3]}">CLOSE</button>`;
            return `<div class="lovis-row"><span>${escapeText(pilotSquawkDescription(
                "PILOT_SQK_REQUEST:" + match[1] + ":OPEN:" + match[3] + ":" + match[4] + ":" + match[5] + ":" + match[6]
            ))}<br>FILED: ${escapeText(reportTimestamp(match.input))}</span>${button}</div>`;
        }).join("") : "NO OPEN PILOT REPORTS.";
    };
    LovisDC3LogbookPage.prototype.refreshOwnerLog=async function() {
        if(this.ownerReadPending)return;
        this.ownerReadPending=true;
        try {
            if(!this.logClient)this.logClient=window.LovisAutomaticOwnerBrowser20261122.createLogClient();
            const receipt=await this.logClient.read();
            this.ownerReceipt=receipt;
            await this.refreshFirstRun(receipt);
            this.refreshPilotSquawks(receipt);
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
                    : this.readServiceNumber("L:Lovis_Persistence_Stop_Reason","number")===26
                        ? "FUEL CHANGED: OPEN SETTINGS / TESTING / RECOVERY / PARKED LEAKAGE REVIEW AND CONFIRM CURRENT FUEL."
                        : "OWNER UNAVAILABLE. NEW RECORD INITIALIZATION IS EXPLICIT; EXISTING RECORDS ARE NOT OVERWRITTEN.");
                this.ownerMessage=null;
            }
            const root=this.rootRef.getOrDefault();
            if(root) {
                root.querySelector("#btn-clear-log").disabled=receipt.status!=="log_read"||!!this.clearPending;
                root.querySelector("#btn-copy-log").disabled=receipt.status!=="log_read";
            }
            this.renderLog();
        }catch(error) {
            this.ownerReceipt=null;this.ownerLogFailure(error);
            this.refreshPilotSquawks(null);
            const root=this.rootRef.getOrDefault();
            if(root) {
                if(this.firstRunPhase==="offer") {
                    this.firstRunPhase="failed";
                    root.querySelector("#btn-first-run-create").disabled=true;
                    root.querySelector("#btn-first-run-help").hidden=false;
                    root.querySelector("#first-run-status").textContent=
                        "RECORD STATUS UNAVAILABLE. DO NOT RETRY; CHECK THE AIRCRAFT LOG. "+String(error.message||error);
                }
                root.querySelector("#btn-clear-log").disabled=true;
                root.querySelector("#btn-copy-log").disabled=true;
                this.renderLog();
            }
        }finally{this.ownerReadPending=false;}
    };
    LovisDC3LogbookPage.prototype.refreshFirstRun=async function(receipt) {
        const root=this.rootRef.getOrDefault();
        if(!root)return;
        if(this.supportOpen)return;
        if(this.firstRunTitle&&this.firstRunTitle!==receipt.title) {
            this.firstRunTitle="";this.firstRunPhase="";this.recordProbeNext=0;
            root.querySelector("#first-run-page").hidden=true;
            root.querySelector("#logbook-page").hidden=false;
        }
        if(receipt.status==="log_read") {
            if(this.firstRunPhase==="creating")return;
            if(this.firstRunPhase) {
                root.querySelector("#first-run-page").hidden=true;
                root.querySelector("#logbook-page").hidden=false;
                this.showTab("tab-dispatch");
            }
            this.firstRunTitle="";this.firstRunPhase="";this.recordProbeNext=0;
            return;
        }
        if(this.firstRunPhase==="creating"||this.firstRunPhase==="waiting"||
            this.firstRunPhase==="failed"||Date.now()<this.recordProbeNext)return;
        this.recordProbeNext=Date.now()+3000;
        const probe=await this.logClient.probeRecord();
        if(this.firstRunPhase==="creating"||this.firstRunPhase==="waiting"||this.firstRunPhase==="failed")return;
        if(probe.status!=="record_missing") {
            this.firstRunTitle="";this.firstRunPhase="";
            root.querySelector("#first-run-page").hidden=true;
            root.querySelector("#logbook-page").hidden=false;
            return;
        }
        this.firstRunTitle=probe.title;this.firstRunPhase="offer";
        root.querySelector("#first-run-aircraft").textContent=probe.title;
        root.querySelector("#first-run-status").textContent="";
        root.querySelector("#btn-first-run-create").disabled=false;
        root.querySelector("#btn-first-run-help").hidden=true;
        root.querySelector("#logbook-page").hidden=true;
        root.querySelector("#first-run-page").hidden=false;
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
            await copyText(logText);
            this.ownerLogStatus("OWNER LOG COPIED.");
        }catch(error){this.ownerLogFailure(error);}
    };
    LovisDC3LogbookPage.prototype.initializeOwnerRecord=async function() {
        if(this.initializePending||this.firstRunPhase!=="offer")return;
        const root=this.rootRef.getOrDefault();
        try {
            if(!this.logClient)throw new Error("owner_transport_unavailable");
            const title=SimVar.GetSimVarValue("TITLE","string");
            if(title!==this.firstRunTitle)throw new Error("aircraft_changed");
            this.firstRunPhase="creating";
            this.initializePending=true;
            root.querySelector("#btn-first-run-create").disabled=true;
            root.querySelector("#first-run-status").textContent="CREATING RECORD; PLEASE WAIT.";
            const preset = Number(root.querySelector("#first-run-preset").value);
            if (!Number.isInteger(preset) || preset < 0 || preset > 3) throw new Error("invalid_initial_preset");
            await this.logClient.initialize(preset === 0 ? undefined : preset);
            if(SimVar.GetSimVarValue("TITLE","string")!==title)throw new Error("aircraft_changed");
            this.firstRunPhase="waiting";
            root.querySelector("#first-run-status").textContent=
                "RECORD CREATED. WAITING FOR THE OWNER TO LOAD; PARK WITH BRAKE SET AND ENGINES OFF.";
            if(this.ownerReceipt&&this.ownerReceipt.status==="log_read"&&this.ownerReceipt.title===title)
                await this.refreshFirstRun(this.ownerReceipt);
        }catch(error){
            this.firstRunPhase="failed";
            this.ownerLogFailure(error);
            root.querySelector("#btn-first-run-create").disabled=true;
            root.querySelector("#btn-first-run-help").hidden=false;
            root.querySelector("#first-run-status").textContent=
                "RECORD STATUS COULD NOT BE CONFIRMED. DO NOT RETRY; CHECK THE AIRCRAFT LOG. "+String(error.message||error);
        }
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
        // The logo compensates for the EFB app-grid's observed non-square icon scaling.
        get icon() { return "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/app-icon-logo-large.png"; }
        get compatibleAircraftModels() { return undefined; }
        get favoriteIndex() { return this._favoriteIndex; }
        set favoriteIndex(i) { this._favoriteIndex = i; }
        render() { return sdk.FSComponent.buildComponent(LovisDC3LogbookPage, { bus: this.bus }); }
    }

    if (window.EFB_API) window.EFB_API.use(LovisDC3LogbookApp);
})();
