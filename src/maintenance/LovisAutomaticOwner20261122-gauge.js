class LovisPersistence extends BaseInstrument {
    constructor() {
        super();
        this.isLoaded = false;
        this.aircraftVariant = null;
        this.airframe = null;
        this.cockpitRestored = false;
        this.bootTimer = 0;
        this.saveTimer = 0;
        this.wasAirborne = false;
        this.enginesWereRunning = false;
        this.currentLegHrs = 0.0;
        this.lastCht1 = null;
        this.lastCht2 = null;
        this.hotOilSeconds = [0, 0];
        this.highChtSeconds = [0, 0];
        this.hotShutdown = [{ running: false, pendingCht: null }, { running: false, pendingCht: null }];
        this.magnetoHeatSeconds = [0, 0];
        this.fuelPumpRestrictionSeconds = [0, 0];
        this.takeoffPowerSeconds = [0, 0];
        this.takeoffRecoverySeconds = [0, 0];
        this.propOverspeedSeconds = [0, 0];
        this.flapOverspeedSeconds = 0;
        this.lowOilPressureSeconds = [0, 0];
        this.oilDilutionStressSeconds = [0, 0];
        this.oilDilutionOverflowActive = [false, false];
        this.oilDilutionDelivered = [null, null];
        this.propDomeLever = [null, null];
        this.propDomeStressSeconds = [0, 0];
        this.propDomeFeatherFailed = [false, false];
        this.coldTakeoffSeconds = [0, 0];
        this.leanHighPowerSeconds = [0, 0];
        this.richIdleSeconds = [0, 0];
        this.plugCleanout = [{ warm: false, leanSeconds: 0 }, { warm: false, leanSeconds: 0 }];
        this.gyroCare = { vacuum: null, running: null, g: null, startupCharged: false, overLimit: null };
        this.eventLog = [];
        this.preflightSigned = false;
        this.extendedAirborne = false;
        this.previousFuelQuantities = null;
        this.fireControlOwner = null;
        this.lastExtinguisherPull = null;
        this.failureEffectsPhase = "initialize";
        this.failureEffectsPending = false;
        this.failureEffectsAutoRestore = false;
        this.preheatInitialized = false;
        this.preheatPending = false;
        this.preheatTimer = 0;
        this.preheatReceipt = 0;
        this.preheat = null;
        this.preheatDisconnected = false;
        this.preheatRetained = null;
        this.preheatVariantPublished = null;
        this.cartAvailability = null;
        this.cartAvailabilityPending = false;
        this.cartAvailabilityFailed = false;
        this.cartAvailabilityTimer = 0;
        this.cartAvailabilityReceipt = 0;
        this.cartAvailabilityEpoch = 0;
        this.gustLocks = null;
        this.gustLocksCleared = false;
        this.gustLocksPending = false;
        this.gustLocksFailed = false;
        this.gustLocksTimer = 0;
        this.gustLocksReceipt = 0;
        this.gustLocksEpoch = 0;
        this.gustLocksTitle = null;
        this.parking = null;
        this.parkingPending = false;
        this.parkingFailed = false;
        this.parkingTimer = 0;
        this.flightLog = null;
        this.flightLogFailed = false;
        this.flightLogTimer = 0;
        this.coldWeather = null;
        this.brakeThermal = null;
        this.elecFire = null;
        this.frozenBatteryLoadDamage = 0;
        this.tailwheelShimmy = { intensity: 0, phase: 0 };
        this.tireDamage = { airborneSeconds: 0, armed: false, sink: 0, impact: 0, blowTimers: [0, 0, 0], pullRequested: false };

        this.fluidVars = [
            { name: "L:Lovis_Eng1_Oil_Gal", key: "LOVIS_DC3_OIL1", defaultVal: 29.0 },
            { name: "L:Lovis_Eng2_Oil_Gal", key: "LOVIS_DC3_OIL2", defaultVal: 29.0 },
            { name: "L:Lovis_Hyd_Fluid_Pct", key: "LOVIS_DC3_HYD", defaultVal: 100.0 },
            { name: "L:Lovis_Battery_Charge_Pct", key: "LOVIS_DC3_BAT", defaultVal: 100.0 },
            { name: "L:Lovis_Oxy1_Usable_L", key: "LOVIS_DC3_OXY1", defaultVal: 821.18855232 },
            { name: "L:Lovis_Oxy2_Usable_L", key: "LOVIS_DC3_OXY2", defaultVal: 821.18855232 * 4 }
        ];

        this.healthVars = [
            { name: "L:Lovis_Wear_Enabled", key: "LOVIS_DC3_WEAR_ENABLED", defaultVal: 1 },
            { name: "L:Lovis_Wear_Eng1_Health", key: "LOVIS_DC3_H_ENG1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Eng2_Health", key: "LOVIS_DC3_H_ENG2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Prop1_Health", key: "LOVIS_DC3_H_PRP1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Prop2_Health", key: "LOVIS_DC3_H_PRP2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Gen1_Health", key: "LOVIS_DC3_H_GEN1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Gen2_Health", key: "LOVIS_DC3_H_GEN2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Flap_Health", key: "LOVIS_DC3_H_FLAP", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Gear_Health", key: "LOVIS_DC3_H_GEAR", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Hyd_Health", key: "LOVIS_DC3_H_HYD", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Vac_Health", key: "LOVIS_DC3_H_VAC", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Brakes_Health", key: "LOVIS_DC3_H_BRK", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Boots_Health", key: "LOVIS_DC3_H_BOOTS", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_FuelPump1_Health", key: "LOVIS_DC3_H_FPUMP1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_FuelPump2_Health", key: "LOVIS_DC3_H_FPUMP2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Magneto1_Health", key: "LOVIS_DC3_H_MAG1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Magneto2_Health", key: "LOVIS_DC3_H_MAG2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_HydPump1_Health", key: "LOVIS_DC3_H_HPUMP1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_HydPump2_Health", key: "LOVIS_DC3_H_HPUMP2", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Gyro_Health", key: "LOVIS_DC3_H_GYRO", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Starter1_Health", key: "LOVIS_DC3_H_STARTER1", defaultVal: 100.0 },
            { name: "L:Lovis_Wear_Starter2_Health", key: "LOVIS_DC3_H_STARTER2", defaultVal: 100.0 },
            { name: "L:Lovis_Boots_Operating_Hours", key: "LOVIS_DC3_BOOTS_HOURS", defaultVal: 0.0 },
            { name: "L:Lovis_Plug_Foul_1", key: "LOVIS_DC3_PLG1", defaultVal: 0.0 },
            { name: "L:Lovis_Plug_Foul_2", key: "LOVIS_DC3_PLG2", defaultVal: 0.0 },
            { name: "L:Lovis_Carb_Ice_1", key: "LOVIS_DC3_CICE1", defaultVal: 0.0 },
            { name: "L:Lovis_Carb_Ice_2", key: "LOVIS_DC3_CICE2", defaultVal: 0.0 },
            { name: "L:Lovis_Hours_Since_Insp", key: "LOVIS_DC3_INSP_HRS", defaultVal: 0.0 },
            { name: "L:Lovis_Hours_Since_50Hr_Insp", key: "LOVIS_DC3_INSP50_HRS", defaultVal: 0.0 },
            { name: "L:Lovis_Hours_Since_100Hr_Insp", key: "LOVIS_DC3_INSP100_HRS", defaultVal: 0.0 },
            { name: "L:Lovis_Hobbs_Eng1", key: "LOVIS_DC3_HOBBS_E1", defaultVal: 0.0 },
            { name: "L:Lovis_Hobbs_Eng2", key: "LOVIS_DC3_HOBBS_E2", defaultVal: 0.0 },
            { name: "L:Lovis_Flight_Last", key: "LOVIS_DC3_FLT_LAST", defaultVal: 0.0 },
            { name: "L:Lovis_Landing_Cycles", key: "LOVIS_DC3_CYCLES", defaultVal: 0.0 },
            { name: "L:Lovis_Fault_Eng1", key: "LOVIS_DC3_FLT_E1", defaultVal: 0.0 },
            { name: "L:Lovis_Fault_Eng2", key: "LOVIS_DC3_FLT_E2", defaultVal: 0.0 },
            { name: "L:Lovis_Fault_Sys", key: "LOVIS_DC3_FLT_SYS", defaultVal: 0.0 },
            { name: "L:Lovis_CO2_Bottle_Used", key: "LOVIS_DC3_CO2_USED", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_Gen1", key: "LOVIS_DC3_F_GEN1", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_Gen2", key: "LOVIS_DC3_F_GEN2", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_Vac", key: "LOVIS_DC3_F_VAC", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_Eng1", key: "LOVIS_DC3_F_ENG1", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_Eng2", key: "LOVIS_DC3_F_ENG2", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_BrakeL", key: "LOVIS_DC3_F_BRKL", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_BrakeR", key: "LOVIS_DC3_F_BRKR", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_EngFPump1", key: "LOVIS_DC3_F_FPMP1", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_EngFPump2", key: "LOVIS_DC3_F_FPMP2", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_GenReg1", key: "LOVIS_DC3_F_GREG1", defaultVal: 0.0 },
            { name: "L:Lovis_Fail_GenReg2", key: "LOVIS_DC3_F_GREG2", defaultVal: 0.0 },
            { name: "L:Lovis_Gen1_Relay_Tripped", key: "LOVIS_DC3_R_TRIP1", defaultVal: 0.0 },
            { name: "L:Lovis_Gen2_Relay_Tripped", key: "LOVIS_DC3_R_TRIP2", defaultVal: 0.0 }
        ];

        this.lvarControls = [
            { name: "L:LeftFuelSelector", key: "LOVIS_DC3_FUEL_L" },
            { name: "L:RightFuelSelector", key: "LOVIS_DC3_FUEL_R" },
            { name: "L:DC3_fuelquantgauge", key: "LOVIS_DC3_FUEL_QSEL" },
            { name: "L:CarbHeatLock", key: "LOVIS_DC3_CARB_LOCK" },
            { name: "L:SWITCH_Doormain", key: "LOVIS_DC3_DOOR_MAIN" },
            { name: "L:SWITCH_DoorLuggage", key: "LOVIS_DC3_DOOR_LUGG" },
            { name: "L:Duckworks_Cabin_Door", key: "LOVIS_DC3_DOOR_CABIN" },
            { name: "L:Duckworks_Pilot_sliding_window", key: "LOVIS_DC3_WIN_L" },
            { name: "L:Duckworks_CoPilot_sliding_window", key: "LOVIS_DC3_WIN_R" },
            { name: "L:SWITCH_security", key: "LOVIS_DC3_GUST_LOCK" },
            { name: "L:SEAT_arm", key: "LOVIS_DC3_SEAT_ARM" }
        ];
    }

    get templateID() { return "LovisPersistence"; }

    connectedCallback() {
        super.connectedCallback();
        this.preheatDisconnected = false;
        this.preheatInitialized = false;
        if (typeof Include !== "undefined" && typeof Include.addScript === "function") Include.addScript("/JS/dataStorage.js");
    }

    readStore(key) {
        if (typeof GetStoredData === "function") {
            let v = GetStoredData(key);
            if (v !== null && v !== undefined && v !== "") return v;
        }
        if (typeof window !== "undefined" && window.localStorage) return window.localStorage.getItem(key);
        return null;
    }

    updateFlightLog(dt) {
        const owner = this._automaticOwner && this._automaticOwner.owner;
        if (this.flightLogFailed || !owner || owner.phase !== "ready") return;
        this.flightLogTimer += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
        if (this.flightLogTimer < 1) return;
        this.flightLogTimer = 0;
        try {
            const title = SimVar.GetSimVarValue("TITLE", "string");
            const api = window.LovisFlightLog20261220;
            if (!api || title !== owner.title) throw new Error("flight_log_aircraft_changed");
            if (!this.flightLog) {
                const key = api.key(title), raw = api.read(key);
                this.flightLog = { title, key, raw, data: api.parse(raw, title),
                    clock: null, unsavedSeconds: 0, resumed: true, observedStopped: false,
                    lastEvent: owner.state && Array.isArray(owner.state.log) ? owner.state.log[0] || null : null };
                SimVar.SetSimVarValue("L:Lovis_FlightLog_Status", "number", 1);
                SimVar.SetSimVarValue("L:Lovis_FlightLog_Count", "number",
                    this.flightLog.data.flights.length + (this.flightLog.data.active ? 1 : 0));
            }
            const state = this.flightLog;
            if (state.title !== title) throw new Error("flight_log_aircraft_changed");
            const number = (name, unit) => {
                const value = SimVar.GetSimVarValue(name, unit);
                if (!Number.isFinite(value)) throw new Error("flight_log_read_invalid:" + name);
                return value;
            };
            const motion = number("MOTION SIMULATION", "bool");
            const running = [1, 2].map(engine => number("GENERAL ENG COMBUSTION:" + engine, "bool"));
            const ground = number("SIM ON GROUND", "bool");
            const clock = this._automaticOwner.time;
            if (![0, 1].includes(motion) || ![0, 1].includes(ground) ||
                !running.every(value => value === 0 || value === 1) || !Number.isFinite(clock) || clock < 0)
                throw new Error("flight_log_input_invalid");
            let elapsed = state.clock === null ? 0 : clock - state.clock;
            state.clock = clock;
            if (elapsed < 0 || elapsed > 120) {
                if (state.data.active && state.data.active.airborne === false)
                    state.data.active.airborne = null;
                if (state.data.active && state.data.active.summary)
                    state.data.active.summary.incomplete = true;
                elapsed = 0;
            }
            if (!motion) return;
            const position = () => {
                if (!ground) return null;
                const latitude = number("PLANE LATITUDE", "degrees");
                const longitude = number("PLANE LONGITUDE", "degrees");
                if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
                    throw new Error("flight_log_position_invalid");
                return { latitude, longitude };
            };
            let save = false;
            if (state.data.active && state.data.active.summary && owner.state && Array.isArray(owner.state.log)) {
                const summary = state.data.active.summary, log = owner.state.log;
                let count = state.lastEvent === null ? log.length : log.indexOf(state.lastEvent);
                if (count < 0) { count = log.length; summary.incomplete = true; }
                for (const entry of log.slice(0, count).reverse()) {
                    if (!/(?:FAILURE|FAILED|FAULT |BLOWN|FADE|FIRE:|FUEL SUPPLY RESTRICTION|PLUG FOULING|ROUGH IGNITION|FROZEN|SEIZURE|_OIL_TEMP:|_CARB_TEMP:|_LOW_OIL_PRESSURE:|_COLD_TAKEOFF:|_LEAN_POWER:|_TAKEOFF_TIME:|_RPM:|HARD_LDG_FPM:|BRK_IAS:|FLAP_IAS:|GEAR_IAS:|CHT[12]:|_ABUSE:|_SHOCK_COOL:|TAKEOFF WITH AIRFRAME FROST)/.test(entry))
                        continue;
                    if (summary.events.length < 100 && entry.length <= 1024) summary.events.push(entry);
                    else summary.truncated = true;
                }
                state.lastEvent = log[0] || null;
                if (state.resumed) summary.incomplete = true;
            }
            if (state.data.active && ground === 0 && state.data.active.airborne !== true) {
                state.data.active.airborne = true;
                save = true;
            }
            if (running.some(value => value === 1)) {
                if (!state.data.active) {
                    const absolute = number("E:ABSOLUTE TIME", "seconds");
                    const date = new Date(Math.floor(absolute * 1000) - 62135596800000);
                    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 ||
                        date.getUTCFullYear() > 9999) throw new Error("flight_log_date_invalid");
                    state.data.active = { date: date.toISOString(), departure: position(), seconds: 0,
                        airborne: ground === 0 ? true : state.observedStopped ? false : null,
                        summary: { start: api.snapshot(owner), end: null, events: [],
                            incomplete: !state.observedStopped, truncated: false } };
                    state.lastEvent = owner.state && Array.isArray(owner.state.log) ? owner.state.log[0] || null : null;
                    state.resumed = false;
                    elapsed = 0;
                    save = true;
                }
                state.data.active.seconds += elapsed;
                state.unsavedSeconds += elapsed;
                if (state.unsavedSeconds >= 30) save = true;
            } else if (state.data.active) {
                const active = state.data.active;
                const completed = { date: active.date, departure: active.departure,
                    destination: state.resumed ? null : position(), seconds: active.seconds,
                    interrupted: state.resumed,
                    airborne: active.airborne === true ? true : state.resumed ? null :
                        active.airborne === false ? false : null };
                if (active.summary) {
                    active.summary.end = state.resumed ? null : api.snapshot(owner);
                    completed.summary = active.summary;
                }
                state.data.flights.unshift(completed);
                state.data.active = null;
                state.resumed = false;
                save = true;
            }
            if (!running.some(value => value === 1)) state.observedStopped = true;
            if (save) {
                if (api.read(state.key) !== state.raw) throw new Error("flight_log_changed_externally");
                const raw = JSON.stringify(state.data);
                api.write(state.key, raw);
                state.raw = raw;
                state.unsavedSeconds = 0;
                Promise.resolve(SimVar.SetSimVarValue("L:Lovis_FlightLog_Count", "number",
                    state.data.flights.length + (state.data.active ? 1 : 0)))
                    .catch(error => console.error("LoVis flight log count unavailable", error));
            }
        } catch (error) {
            this.flightLogFailed = true;
            console.error("LoVis flight log stopped; no automatic retry", error);
            Promise.resolve(SimVar.SetSimVarValue("L:Lovis_FlightLog_Status", "number", 5))
                .catch(writeError => console.error("LoVis flight log status unavailable", writeError));
        }
    }

    writeStore(key, val) {
        if (key === "LOVIS_DC3_MX_LOG") { this._automaticOwner.log(key, val); return; }
        if (typeof SetStoredData === "function") SetStoredData(key, val);
        if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(key, val);
    }

    readFailureEffectsBit(name) {
        let value = SimVar.GetSimVarValue("L:Lovis_" + name, "bool");
        if (typeof value === "boolean") value = value ? 1 : 0;
        if (value !== 0 && value !== 1) throw new Error("invalid_failure_effects_input:" + name);
        return value;
    }

    async setFailureEffectsVar(name, value) {
        await SimVar.SetSimVarValue("L:Lovis_" + name, "number", value);
    }

    preheatRead(name, unit) {
        let value = SimVar.GetSimVarValue(name, unit);
        if (typeof value === "boolean") value = value ? 1 : 0;
        if (!Number.isFinite(value)) throw new Error("invalid_preheat_input:" + name);
        return value;
    }

    preheatSafe() {
        const bit = name => {
            const value = this.preheatRead(name, "bool");
            if (value !== 0 && value !== 1) throw new Error("invalid_preheat_bit:" + name);
            return value;
        };
        const ready = this.preheatRead("L:Lovis_Persistence_Ready", "number");
        const ground = bit("SIM ON GROUND"), brake = bit("BRAKE PARKING INDICATOR");
        const speed = this.preheatRead("GROUND VELOCITY", "knots");
        if (speed < 0) throw new Error("invalid_preheat_ground_speed");
        let stopped = true;
        for (const engine of [1, 2]) {
            const rpm = this.preheatRead("GENERAL ENG RPM:" + engine, "rpm");
            if (!Number.isFinite(rpm)) throw new Error("invalid_preheat_rpm:" + engine);
            const combustion = bit("GENERAL ENG COMBUSTION:" + engine);
            const starter = bit("GENERAL ENG STARTER:" + engine);
            const active = bit("GENERAL ENG STARTER ACTIVE:" + engine);
            if (Math.abs(rpm) >= 1 || combustion || starter || active) stopped = false;
        }
        return !this.preheatDisconnected && (ready === 1 || ready === 2) && this.failureEffectsPhase === "ready" &&
            ground === 1 && brake === 1 && speed < 0.5 && stopped;
    }

    async preheatSet(name, value) {
        await SimVar.SetSimVarValue("L:Lovis_Preheat_" + name, "number", value);
    }

    async runCartAvailability() {
        try {
            const ground = this.preheatRead("SIM ON GROUND", "bool");
            if (ground !== 0 && ground !== 1) throw new Error("invalid_cart_ground_state");
            let changed = false;
            let requested = false;
            if (!this.cartAvailability) {
                const saved = this.readStore("LOVIS_CART_AVAILABILITY_MODE");
                if (saved !== null && saved !== undefined && saved !== "" &&
                    !["0", "1", "2"].includes(String(saved)))
                    throw new Error("invalid_cart_availability_preference");
                this.cartAvailability = { mode: saved === null || saved === undefined || saved === "" ? 0 : Number(saved),
                    randomAvailable: Math.random() < 0.5, ground };
                await SimVar.SetSimVarValue("L:Lovis_Cart_Status", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Cart_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Cart_Receipt", "number", 0);
                changed = true;
            } else {
                const request = this.preheatRead("L:Lovis_Cart_Request", "number");
                if (!Number.isInteger(request) || request < 0 || request > 3)
                    throw new Error("invalid_cart_availability_request");
                if (request) {
                    await SimVar.SetSimVarValue("L:Lovis_Cart_Request", "number", 0);
                    const mode = request - 1;
                    this.writeStore("LOVIS_CART_AVAILABILITY_MODE", String(mode));
                    if (String(this.readStore("LOVIS_CART_AVAILABILITY_MODE")) !== String(mode))
                        throw new Error("cart_availability_preference_not_confirmed");
                    this.cartAvailability.mode = mode;
                    requested = true;
                    changed = true;
                }
                if (!this.cartAvailability.ground && ground) {
                    this.cartAvailability.randomAvailable = Math.random() < 0.5;
                    changed = true;
                }
                this.cartAvailability.ground = ground;
            }
            if (changed) {
                const state = this.cartAvailability;
                const unavailable = state.mode === 1 || (state.mode === 2 && !state.randomAvailable);
                await SimVar.SetSimVarValue("L:Lovis_Cart_Unavailable", "bool", unavailable ? 1 : 0);
                await SimVar.SetSimVarValue("L:Lovis_Cart_Mode", "number", state.mode);
                await SimVar.SetSimVarValue("L:Lovis_Cart_Status", "number", 1);
                if (requested) {
                    this.cartAvailabilityReceipt++;
                    await SimVar.SetSimVarValue("L:Lovis_Cart_Receipt", "number", this.cartAvailabilityReceipt);
                }
            }
        } catch (error) {
            this.cartAvailabilityFailed = true;
            console.error("LoVis CART availability failed", error);
            try {
                await SimVar.SetSimVarValue("L:Lovis_Cart_Status", "number", 5);
            } catch (writeError) {
                console.error("LoVis CART availability status could not be written", writeError);
            }
        }
    }

    updateCartAvailability(dt) {
        if (this.cartAvailabilityPending) return;
        const epoch = this._automaticOwner && this._automaticOwner.epoch;
        if (Number.isInteger(epoch) && epoch > 0 && epoch !== this.cartAvailabilityEpoch) {
            // The first owner handshake belongs to the already initialized visit.
            if (this.cartAvailabilityEpoch > 0) {
                this.cartAvailability = null;
                this.cartAvailabilityFailed = false;
                this.cartAvailabilityTimer = 0;
                this.cartAvailabilityReceipt = 0;
            }
            this.cartAvailabilityEpoch = epoch;
        }
        if (this.cartAvailabilityFailed) return;
        this.cartAvailabilityTimer += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
        if (this.cartAvailability && this.cartAvailabilityTimer < 1) return;
        this.cartAvailabilityTimer = 0;
        this.cartAvailabilityPending = true;
        this.runCartAvailability().then(
            () => { this.cartAvailabilityPending = false; },
            error => {
                this.cartAvailabilityPending = false;
                this.cartAvailabilityFailed = true;
                console.error("LoVis CART availability update failed", error);
            }
        );
    }

    // Safety devices are independent of the Duckworks chocks and remain installed until removed on the ground.
    gustLockParked(requireStopped) {
        const bit = name => {
            const value = this.preheatRead(name, "bool");
            if (value !== 0 && value !== 1) throw new Error("invalid_gust_lock_bit:" + name);
            return value;
        };
        const speed = Math.abs(this.preheatRead("GROUND VELOCITY", "knots"));
        if (!Number.isFinite(speed)) throw new Error("invalid_gust_lock_speed");
        if (!bit("SIM ON GROUND") || speed >= 0.5) return false;
        if (!requireStopped) return true;
        if (!bit("BRAKE PARKING INDICATOR")) return false;
        for (const engine of [1, 2]) {
            const rpm = this.preheatRead("GENERAL ENG RPM:" + engine, "rpm");
            if (!Number.isFinite(rpm)) throw new Error("invalid_gust_lock_rpm:" + engine);
            if (Math.abs(rpm) >= 1 || bit("GENERAL ENG COMBUSTION:" + engine) || bit("GENERAL ENG STARTER:" + engine) ||
                bit("GENERAL ENG STARTER ACTIVE:" + engine)) return false;
        }
        return true;
    }

    async runGustLocks() {
        const plugs = ["Oil_Cooler_Plug_1", "Oil_Cooler_Plug_2"];
        const devices = ["Gust_Locks", "Pitot_Covers", "Gear_Pins", "Yoke_Bungee", "Oil_Pans"].concat(plugs, ["Engine_Covers"]);
        try {
            const ground = this.preheatRead("SIM ON GROUND", "bool");
            if (ground !== 0 && ground !== 1) throw new Error("invalid_gust_lock_ground_state");
            const accountingOwner = this._automaticOwner && (this._automaticOwner.owner || this._automaticOwner);
            const variable = (device, field) => "L:Lovis_" + device + "_" + field;
            if (!this.gustLocks) {
                const ready = this.preheatRead("L:Lovis_Persistence_Ready", "number");
                if (ready !== 1 && ready !== 2) {
                    if (!this.gustLocksCleared) {
                        await SimVar.SetSimVarValue("L:Lovis_Chocks_Status", "number", 0);
                        for (const device of devices) {
                            await SimVar.SetSimVarValue(variable(device, "Installed"), "number", 0);
                            await SimVar.SetSimVarValue(variable(device, "Status"), "number", 0);
                        }
                        this.gustLocksCleared = true;
                    }
                    return;
                }
            }
            const title = SimVar.GetSimVarValue("TITLE", "string");
            if (typeof title !== "string" || !title) throw new Error("invalid_safety_device_aircraft_title");
            if (this.gustLocksTitle !== null && this.gustLocksTitle !== title)
                throw new Error("safety_device_aircraft_changed");
            const key = "LOVIS_SAFETY_DEVICES_V1_" + encodeURIComponent(title);
            const save = states => {
                if (SimVar.GetSimVarValue("TITLE", "string") !== title)
                    throw new Error("safety_device_aircraft_changed");
                const value = JSON.stringify({ version: 1, devices: states });
                this.writeStore(key, value);
                if (this.readStore(key) !== value) throw new Error("safety_device_save_not_confirmed");
            };
            const gearDown = () => {
                for (const side of ["LEFT", "RIGHT"]) {
                    const position = this.preheatRead("GEAR " + side + " POSITION", "percent");
                    if (!Number.isFinite(position) || position < 0 || position > 100)
                        throw new Error("invalid_gear_position:" + side);
                    if (position < 99) return false;
                }
                return true;
            };
            if (!this.gustLocks) {
                const parked = this.gustLockParked(true);
                const saved = this.readStore(key);
                let states;
                if (saved === null || saved === undefined || saved === "") {
                    states = {};
                    for (const device of devices)
                        states[device] = device !== "Oil_Pans" && device !== "Engine_Covers" && !plugs.includes(device) &&
                            parked && (device !== "Gear_Pins" || gearDown()) ? 1 : 0;
                    save(states);
                } else {
                    const record = JSON.parse(saved);
                    const legacy = record && record.devices &&
                        plugs.every(device => !Object.prototype.hasOwnProperty.call(record.devices, device));
                    const missingCovers = record && record.devices &&
                        !Object.prototype.hasOwnProperty.call(record.devices, "Engine_Covers");
                    if (!record || record.version !== 1 || !record.devices ||
                        !devices.every(device => (legacy && plugs.includes(device)) || (missingCovers && device === "Engine_Covers") ||
                            record.devices[device] === 0 || record.devices[device] === 1))
                        throw new Error("invalid_saved_safety_devices");
                    states = Object.assign({}, record.devices);
                    if (legacy || missingCovers) {
                        if (legacy) for (const device of plugs) states[device] = 0;
                        if (missingCovers) states.Engine_Covers = 0;
                        save(states);
                    }
                }
                this.gustLocksTitle = title;
                const initializedLocks = {};
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Receipt", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Status", "number", 1);
                for (const device of devices) {
                    const installed = states[device];
                    initializedLocks[device] = { installed, receipt: 0 };
                    await SimVar.SetSimVarValue(variable(device, "Request"), "number", 0);
                    await SimVar.SetSimVarValue(variable(device, "Receipt"), "number", 0);
                    await SimVar.SetSimVarValue(variable(device, "Installed"), "number", installed);
                    await SimVar.SetSimVarValue(variable(device, "Status"), "number", 1);
                }
                this.gustLocks = initializedLocks;
                return;
            }
            const chockRequest = this.preheatRead("L:Lovis_Chocks_Request", "number");
            if (!Number.isInteger(chockRequest) || chockRequest < 0 || chockRequest > 2)
                throw new Error("invalid_chock_request");
            if (chockRequest) {
                const allowed = this.gustLockParked(false);
                if (allowed) {
                    if (chockRequest === 1) await SimVar.SetSimVarValue("K:PARKING_BRAKE_SET", "number", 1);
                    await SimVar.SetSimVarValue("L:SWITCH_security", "bool", chockRequest === 1 ? 1 : 0);
                }
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Status", "number", allowed ? 1 : -1);
                this.gustLocksReceipt++;
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Receipt", "number", this.gustLocksReceipt);
            }
            for (const device of devices) {
                const request = this.preheatRead(variable(device, "Request"), "number");
                if (!Number.isInteger(request) || request < 0 || request > 2)
                    throw new Error("invalid_safety_device_request:" + device);
                if (!request) continue;
                if (device === "Oil_Pans" && accountingOwner && accountingOwner.pending) continue;
                let allowed = device === "Oil_Pans" || device === "Engine_Covers" || plugs.includes(device) ? this.gustLockParked(true) : request === 1
                    ? this.gustLockParked(true) && (device !== "Gear_Pins" || gearDown())
                    : this.gustLockParked(false);
                if (device === "Engine_Covers" && request === 2 &&
                    (this.preheat || this.preheatPending ||
                        this.preheatRead("L:Lovis_Preheat_Connected", "number") !== 0 ||
                        this.preheatRead("L:Lovis_Preheat_Request", "number") !== 0)) allowed = false;
                if (allowed && device === "Oil_Pans" && accountingOwner && accountingOwner.parkedCheckpoint) {
                    // Claim the checkpoint before a SimVar write can yield to another owner frame.
                    await accountingOwner.parkedCheckpoint();
                    allowed = this.gustLockParked(true);
                }
                if (allowed) {
                    const states = {};
                    for (const name of devices) states[name] = this.gustLocks[name].installed;
                    states[device] = request === 1 ? 1 : 0;
                    save(states);
                    this.gustLocks[device].installed = states[device];
                }
                await SimVar.SetSimVarValue(variable(device, "Request"), "number", 0);
                await SimVar.SetSimVarValue(variable(device, "Installed"), "number", this.gustLocks[device].installed);
                await SimVar.SetSimVarValue(variable(device, "Status"), "number", allowed ? 1 : -1);
                this.gustLocks[device].receipt++;
                await SimVar.SetSimVarValue(variable(device, "Receipt"), "number", this.gustLocks[device].receipt);
            }
        } catch (error) {
            this.gustLocksFailed = true;
            console.error("LoVis safety device update failed", error);
            try {
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Status", "number", 5);
                for (const device of devices)
                    await SimVar.SetSimVarValue("L:Lovis_" + device + "_Status", "number", 5);
            } catch (writeError) {
                console.error("LoVis safety device status could not be written", writeError);
            }
        }
    }

    updateGustLocks(dt) {
        if (this.gustLocksPending) return;
        const epoch = this._automaticOwner && this._automaticOwner.epoch;
        if (Number.isInteger(epoch) && epoch > 0 && epoch !== this.gustLocksEpoch) {
            if (this.gustLocksEpoch > 0) {
                this.gustLocks = null;
                this.gustLocksCleared = false;
                this.gustLocksFailed = false;
                this.gustLocksTimer = 0;
                this.gustLocksReceipt = 0;
                this.gustLocksTitle = null;
            }
            this.gustLocksEpoch = epoch;
        }
        if (this.gustLocksFailed) return;
        this.gustLocksTimer += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
        if (this.gustLocks && this.gustLocksTimer < 0.25) return;
        this.gustLocksTimer = 0;
        this.gustLocksPending = true;
        this.runGustLocks().then(
            () => { this.gustLocksPending = false; },
            error => {
                this.gustLocksPending = false;
                this.gustLocksFailed = true;
                console.error("LoVis gust lock update failed", error);
            }
        );
    }

    parkingPoint() {
        const point = {};
        for (const [field, variable, unit] of [
            ["latitude", "PLANE LATITUDE", "degrees"], ["longitude", "PLANE LONGITUDE", "degrees"],
            ["altitude", "PLANE ALTITUDE", "feet"], ["pitch", "PLANE PITCH DEGREES", "degrees"],
            ["bank", "PLANE BANK DEGREES", "degrees"], ["heading", "PLANE HEADING DEGREES TRUE", "degrees"]])
            point[field] = this.preheatRead(variable, unit);
        if (Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180 ||
            point.altitude < -1500 || point.altitude > 30000 ||
            Math.abs(point.pitch) > 20 || Math.abs(point.bank) > 15 ||
            point.heading < 0 || point.heading > 360) throw new Error("invalid_parking_position");
        return point;
    }

    parkingDistance(a, b) {
        const radians = Math.PI / 180;
        const h = Math.sin((b.latitude - a.latitude) * radians / 2) ** 2 +
            Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) *
            Math.sin((b.longitude - a.longitude) * radians / 2) ** 2;
        return 12742000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
    }

    parkingSafe() {
        return this.preheatSafe() && this.preheatRead("MOTION SIMULATION", "bool") === 1 &&
            this.preheatRead("IS SLEW ACTIVE", "bool") === 0 &&
            this.preheatRead("GEAR LEFT POSITION", "percent") === 100 &&
            this.preheatRead("GEAR RIGHT POSITION", "percent") === 100;
    }

    async parkingPublish(status) {
        const saved = this.parking.saved;
        const stampHi = saved ? Math.floor(saved.savedAt / 1000000) : 0;
        const stampLo = saved ? saved.savedAt % 1000000 : 0;
        if (!Number.isSafeInteger(stampHi) || stampHi < 0 || stampHi > 16777216 ||
            !Number.isSafeInteger(stampLo) || stampLo < 0 || stampLo >= 1000000)
            throw new Error("invalid_parking_stamp");
        await SimVar.SetSimVarValue("L:Lovis_Parking_StampHi", "number", 0);
        for (const [field, value] of [["Latitude", saved ? saved.latitude : 0],
            ["Longitude", saved ? saved.longitude : 0], ["Heading", saved ? saved.heading : 0],
            ["HasSaved", saved ? 1 : 0], ["Receipt", this.parking.receipt],
            ["Status", status]])
            await SimVar.SetSimVarValue("L:Lovis_Parking_" + field, "number", value);
        await SimVar.SetSimVarValue("L:Lovis_Parking_StampLo", "number", stampLo);
        await SimVar.SetSimVarValue("L:Lovis_Parking_StampHi", "number", stampHi);
    }

    async runParking(dt) {
        try {
            const driver = this._automaticOwner, owner = driver && driver.owner;
            if (!owner || owner.phase !== "ready" || this.failureEffectsPhase !== "ready") return;
            const title = SimVar.GetSimVarValue("TITLE", "string");
            if (typeof title !== "string" || !title) throw new Error("invalid_parking_aircraft_title");
            if (this.parking && this.parking.title !== title) throw new Error("parking_aircraft_changed");
            if (!this.parking) {
                const key = "LOVIS_PARKING_V1_" + encodeURIComponent(title), raw = this.readStore(key);
                const saved = raw === null ? null : JSON.parse(raw);
                if (saved !== null && (!saved || saved.version !== 1 || saved.title !== title ||
                    !Number.isSafeInteger(saved.savedAt) || saved.savedAt <= 0 || saved.savedAt > Date.now() + 60000 ||
                    !["latitude", "longitude", "altitude", "pitch", "bank", "heading"].every(field => Number.isFinite(saved[field])) ||
                    Math.abs(saved.latitude) > 90 || Math.abs(saved.longitude) > 180 ||
                    saved.altitude < -1500 || saved.altitude > 30000 || Math.abs(saved.pitch) > 20 ||
                    Math.abs(saved.bank) > 15 || saved.heading < 0 || saved.heading > 360))
                    throw new Error("invalid_saved_parking_position");
                this.parking = { title, key, saved, origin: this.parkingSafe() ? this.parkingPoint() : null, departed: false,
                    stable: 0, last: null, returning: null, receipt: 0 };
                await SimVar.SetSimVarValue("L:Lovis_Parking_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Parking_RequestedStampHi", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Parking_RequestedStampLo", "number", 0);
                await this.parkingPublish(1);
            }
            const state = this.parking, elapsed = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1) : 0;
            const request = this.preheatRead("L:Lovis_Parking_Request", "number");
            if (request !== 0 && request !== 1) throw new Error("invalid_parking_request");
            if (state.returning) {
                if (Date.now() >= state.returning.expires) throw new Error("parking_placement_not_confirmed");
                state.returning.elapsed += elapsed;
                let placed = false;
                if (this.parkingSafe()) {
                    const point = this.parkingPoint(), target = state.returning.target;
                    const heading = Math.abs((point.heading - target.heading + 540) % 360 - 180);
                    placed = this.parkingDistance(point, target) <= 3 && heading <= 3 &&
                        Math.abs(point.altitude - target.altitude) <= 10 &&
                        Math.abs(this.preheatRead("PLANE ALT ABOVE GROUND MINUS CG", "meters")) <= 2;
                }
                state.returning.stable = placed && state.returning.elapsed >= 5
                    ? state.returning.stable + elapsed : 0;
                if (state.returning.stable >= 5) {
                    state.returning = null;
                    state.origin = this.parkingPoint();
                    state.departed = false;
                    state.stable = 0;
                    state.receipt++;
                    owner.pending = false;
                    await this.parkingPublish(3);
                }
                return;
            }
            if (request) {
                if (owner.pending) return;
                // Claim synchronously: acknowledging an EFB request must not race a maintenance frame.
                owner.pending = true;
                try {
                    await SimVar.SetSimVarValue("L:Lovis_Parking_Request", "number", 0);
                    const requestedStampHi = this.preheatRead("L:Lovis_Parking_RequestedStampHi", "number");
                    const requestedStampLo = this.preheatRead("L:Lovis_Parking_RequestedStampLo", "number");
                    if (!state.saved || !this.parkingSafe() ||
                        requestedStampHi !== Math.floor(state.saved.savedAt / 1000000) ||
                        requestedStampLo !== state.saved.savedAt % 1000000) {
                        state.receipt++;
                        await this.parkingPublish(-1);
                        return;
                    }
                    if (SimVar.GetSimVarValue("TITLE", "string") !== title ||
                        this.readStore(state.key) !== JSON.stringify(state.saved))
                        throw new Error("parking_destination_changed");
                    state.returning = { target: state.saved, expires: Date.now() + 120000, elapsed: 0, stable: 0 };
                    await this.parkingPublish(2);
                    if (!this.parkingSafe() || SimVar.GetSimVarValue("TITLE", "string") !== title)
                        throw new Error("parking_conditions_changed");
                    const position = {};
                    for (const field of ["latitude", "longitude", "altitude", "pitch", "bank", "heading"])
                        position[field] = state.saved[field];
                    await driver.rpc("parking_return", { confirm: true, position });
                } finally {
                    if (!state.returning) owner.pending = false;
                }
                return;
            }
            const ground = this.preheatRead("SIM ON GROUND", "bool");
            if (ground !== 0 && ground !== 1) throw new Error("invalid_parking_ground_state");
            if (ground === 0) state.departed = true;
            else if (this.preheatRead("GROUND VELOCITY", "knots") >= 5) {
                const point = this.parkingPoint();
                if (!state.origin) state.origin = point;
                if (this.parkingDistance(state.origin, point) >= 50) state.departed = true;
            }
            if (!this.parkingSafe() || this.preheatRead("ON ANY RUNWAY", "bool") !== 0) {
                state.stable = 0;
                state.last = null;
                return;
            }
            const point = this.parkingPoint();
            state.stable = state.last && this.parkingDistance(state.last, point) <= 1
                ? state.stable + elapsed : elapsed;
            state.last = point;
            if (state.stable < 5 || (state.saved && !state.departed)) return;
            const saved = Object.assign({ version: 1, title }, point,
                { savedAt: Math.max(Date.now(), state.saved ? state.saved.savedAt + 1 : 1) });
            const raw = JSON.stringify(saved);
            if (SimVar.GetSimVarValue("TITLE", "string") !== title) throw new Error("parking_aircraft_changed");
            this.writeStore(state.key, raw);
            if (this.readStore(state.key) !== raw) throw new Error("parking_save_not_confirmed");
            state.saved = saved;
            state.origin = point;
            state.departed = false;
            state.stable = 0;
            await this.parkingPublish(1);
        } catch (error) {
            if (this.parking && this.parking.returning) {
                this.parking.returning = null;
                if (this._automaticOwner && this._automaticOwner.owner)
                    this._automaticOwner.owner.pending = false;
            }
            this.parkingFailed = true;
            console.error("LoVis parking return failed; no automatic retry", error);
            try {
                await SimVar.SetSimVarValue("L:Lovis_Parking_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Parking_Status", "number", 5);
            } catch (writeError) {
                console.error("LoVis parking status could not be written", writeError);
            }
        }
    }

    updateParking(dt) {
        if (this.parkingPending || this.parkingFailed || this.preheatDisconnected) return;
        this.parkingTimer += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
        if (this.parkingTimer < 1) return;
        const elapsed = this.parkingTimer;
        this.parkingTimer = 0;
        this.parkingPending = true;
        this.runParking(elapsed).then(() => { this.parkingPending = false; }, error => {
            this.parkingPending = false;
            this.parkingFailed = true;
            console.error("LoVis parking update failed", error);
        });
    }

    async preheatStop(status) {
        this.preheat = null;
        if (status === 3) await this.preheatSet("Connected", 0);
        await this.preheatSet("Status", status);
    }

    preheatCoversReady() {
        if (this.aircraftVariant === "retrofit") return true;
        return this.aircraftVariant === "classic" && this.gustLocks && !this.gustLocksFailed &&
            this.gustLocks.Engine_Covers && this.gustLocks.Engine_Covers.installed === 1 &&
            this.preheatRead("L:Lovis_Engine_Covers_Installed", "number") === 1 &&
            this.preheatRead("L:Lovis_Engine_Covers_Request", "number") === 0;
    }

    preheatRetentionSafe(engine) {
        const bit = name => {
            const value = this.preheatRead(name, "bool");
            if (value !== 0 && value !== 1) throw new Error("invalid_preheat_bit:" + name);
            return value;
        };
        const ready = this.preheatRead("L:Lovis_Persistence_Ready", "number");
        const speed = this.preheatRead("GROUND VELOCITY", "knots");
        if (speed < 0) throw new Error("invalid_preheat_ground_speed");
        return !this.preheatDisconnected && this.failureEffectsPhase === "ready" &&
            (ready === 1 || ready === 2) && bit("SIM ON GROUND") &&
            bit("BRAKE PARKING INDICATOR") && speed < 0.5 &&
            !bit("ENG FAILED:" + engine) && !bit("L:Lovis_Fire_Eng" + engine) &&
            !bit("L:Lovis_Fail_Eng" + engine);
    }

    capturePreheatRetention(job) {
        const ambient = this.preheatRead("AMBIENT TEMPERATURE", "celsius");
        if (ambient < -100 || ambient > 60) throw new Error("invalid_preheat_ambient");
        return [1, 2].map(engine => {
            const fields = [0, 1].map(offset => {
                const index = (engine - 1) * 2 + offset;
                const value = this.preheatRead(job.names[index], "celsius");
                if (value < -100 || value > 350) throw new Error("invalid_preheat_temperature:" + job.names[index]);
                return job.warmed[index] && value > ambient ?
                    { name: job.names[index], floor: Math.min(value, 30), tau: offset === 0 ? 5400 : 1200 } : null;
            });
            return { fields, elapsed: 0, running: 0 };
        });
    }

    async updatePreheatRetention(dt) {
        if (!this.preheatRetained) return;
        const retained = this.preheatRetained;
        const motion = this.preheatRead("MOTION SIMULATION", "bool");
        if (motion !== 0 && motion !== 1) throw new Error("invalid_preheat_motion");
        if (!motion) return;
        const ambient = this.preheatRead("AMBIENT TEMPERATURE", "celsius");
        if (ambient < -100 || ambient > 60) throw new Error("invalid_preheat_ambient");
        for (const engine of [1, 2]) {
            if (this.preheatRetained !== retained) return;
            const state = retained[engine - 1];
            if (!state) continue;
            if (!this.preheatRetentionSafe(engine)) {
                retained[engine - 1] = null;
                continue;
            }
            const combustion = this.preheatRead("GENERAL ENG COMBUSTION:" + engine, "bool");
            if (combustion !== 0 && combustion !== 1) throw new Error("invalid_preheat_combustion:" + engine);
            if (!combustion && state.running > 0) {
                retained[engine - 1] = null;
                continue;
            }
            state.elapsed += dt;
            if (combustion) state.running += dt;
            if (state.elapsed >= 10800 || state.running >= 120) {
                retained[engine - 1] = null;
                continue;
            }
            for (let i = 0; i < state.fields.length; i++) {
                const field = state.fields[i];
                if (!field) continue;
                const current = this.preheatRead(field.name, "celsius");
                if (current < -100 || current > 350) throw new Error("invalid_preheat_temperature:" + field.name);
                if ((combustion && current > field.floor + 0.25) || field.floor <= ambient + 0.25) {
                    state.fields[i] = null;
                    continue;
                }
                field.floor = Math.min(field.floor, ambient + (field.floor - ambient) * Math.exp(-dt / field.tau));
                if (current < field.floor) {
                    if (this.preheatRetained !== retained || !this.preheatRetentionSafe(engine) ||
                        this.preheatRead("L:Lovis_Preheat_Request", "number") !== 0) {
                        retained[engine - 1] = null;
                        break;
                    }
                    await SimVar.SetSimVarValue(field.name, "celsius", field.floor);
                }
            }
            if (state.fields.every(field => !field)) retained[engine - 1] = null;
        }
        if (this.preheatRetained === retained && retained.every(state => !state)) this.preheatRetained = null;
    }

    async runPreheat(dt) {
        let acknowledge = false;
        try {
            if (!this.preheatInitialized) {
                await this.preheatSet("Request", 0);
                await this.preheatSet("Progress", 0);
                await this.preheatSet("Remaining", 0);
                await this.preheatSet("Receipt", 0);
                await this.preheatSet("Connected", 0);
                await this.preheatSet("Classic", 0);
                this.preheatVariantPublished = null;
                await this.preheatSet("Status", 0);
                this.preheatInitialized = true;
                return;
            }
            if (["classic", "retrofit"].includes(this.aircraftVariant) &&
                this.preheatVariantPublished !== this.aircraftVariant) {
                await this.preheatSet("Classic", this.aircraftVariant === "classic" ? 1 : 0);
                this.preheatVariantPublished = this.aircraftVariant;
            }
            const request = this.preheatRead("L:Lovis_Preheat_Request", "number");
            if (!Number.isInteger(request) || request < 0 || request > 4)
                throw new Error("invalid_preheat_request");
            if (request) {
                acknowledge = true;
                await this.preheatSet("Request", 0);
                if (request === 4) {
                    this.preheatRetained = this.preheat && this.preheatSafe() ?
                        this.capturePreheatRetention(this.preheat) : null;
                    await this.preheatStop(3);
                    return;
                }
                const connected = this.preheatRead("L:Lovis_Preheat_Connected", "number");
                if (connected !== 0 && connected !== 1) throw new Error("invalid_preheat_connection");
                if (this.preheat || connected) throw new Error("preheat_already_connected");
                if (!this.preheatSafe() || !this.preheatCoversReady()) {
                    await this.preheatStop(4);
                    return;
                }
                this.preheatRetained = null;
                const names = [
                    "GENERAL ENG OIL TEMPERATURE:1", "RECIP ENG CYLINDER HEAD TEMPERATURE:1",
                    "GENERAL ENG OIL TEMPERATURE:2", "RECIP ENG CYLINDER HEAD TEMPERATURE:2"
                ];
                const initial = names.map(name => {
                    const value = this.preheatRead(name, "celsius");
                    if (value < -100 || value > 350) throw new Error("invalid_preheat_temperature:" + name);
                    return value;
                });
                this.preheat = {
                    names, initial, elapsed: 0, duration: [0, 0, 300, 900][request],
                    retries: 0, holding: false, warmed: [false, false, false, false]
                };
                await this.preheatSet("Connected", 1);
                await this.preheatSet("Progress", 0);
                await this.preheatSet("Remaining", this.preheat.duration);
                await this.preheatSet("Status", 1);
            }
            if (!this.preheat) {
                await this.updatePreheatRetention(dt);
                return;
            }
            if (!this.preheatSafe() || !this.preheatCoversReady()) {
                await this.preheatStop(4);
                return;
            }
            const motion = this.preheatRead("MOTION SIMULATION", "bool");
            if (motion !== 0 && motion !== 1) throw new Error("invalid_preheat_motion");
            if (!motion) return;
            const job = this.preheat;
            job.elapsed = Math.min(job.duration, job.elapsed + dt);
            const fraction = job.duration === 0 ? 1 : job.elapsed / job.duration;
            for (let i = 0; i < job.names.length; i++) {
                const cancelled = this.preheatRead("L:Lovis_Preheat_Request", "number") === 4;
                if (cancelled || !this.preheatSafe() || !this.preheatCoversReady()) {
                    await this.preheatSet("Request", 0);
                    await this.preheatStop(cancelled ? 3 : 4);
                    return;
                }
                const current = this.preheatRead(job.names[i], "celsius");
                if (current < -100 || current > 350) throw new Error("invalid_preheat_temperature:" + job.names[i]);
                const target = Math.min(30, job.initial[i] + Math.max(0, 30 - job.initial[i]) * fraction);
                if (current < target) {
                    await SimVar.SetSimVarValue(job.names[i], "celsius", target);
                    job.warmed[i] = true;
                }
            }
            const cancelled = this.preheatRead("L:Lovis_Preheat_Request", "number") === 4;
            if (cancelled || !this.preheatSafe() || !this.preheatCoversReady()) {
                await this.preheatSet("Request", 0);
                await this.preheatStop(cancelled ? 3 : 4);
                return;
            }
            await this.preheatSet("Progress", fraction * 100);
            await this.preheatSet("Remaining", Math.max(0, job.duration - job.elapsed));
            if (fraction === 1 && !job.holding) {
                const reached = job.names.every(name => this.preheatRead(name, "celsius") >= 29.5);
                if (reached) {
                    job.holding = true;
                    await this.preheatSet("Status", 2);
                }
                else if (++job.retries >= 10) throw new Error("preheat_temperature_not_confirmed");
            }
        } catch (error) {
            console.error("LoVis engine preheat failed", error);
            this.preheat = null;
            this.preheatRetained = null;
            try {
                await this.preheatSet("Request", 0);
                await this.preheatSet("Status", 5);
            } catch (writeError) {
                console.error("LoVis engine preheat status could not be written", writeError);
            }
        } finally {
            if (acknowledge) {
                try {
                    await this.preheatSet("Receipt", ++this.preheatReceipt);
                } catch (error) {
                    console.error("LoVis engine preheat receipt could not be written", error);
                }
            }
        }
    }

    updatePreheat(dt) {
        if (this.preheatPending) return;
        this.preheatTimer += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
        if (this.preheatInitialized && this.preheatTimer < 1) return;
        const elapsed = this.preheatTimer;
        this.preheatTimer = 0;
        this.preheatPending = true;
        this.runPreheat(elapsed).then(
            () => { this.preheatPending = false; },
            error => {
                this.preheatPending = false;
                console.error("LoVis engine preheat update failed", error);
            }
        );
    }

    failureEffectsNativeActive(mask = 63) {
        return [["Fail_Vac_Applied", 16], ["Fail_BrakeL_Applied", 8], ["Fail_BrakeR_Applied", 8],
            ["BrakeFadeL_Applied", 8], ["BrakeFadeR_Applied", 8],
            ["Eng1_Failure_Owned", 1], ["Eng2_Failure_Owned", 1], ["Tire_Pull_Active", 32]]
            .some(([name, bit]) => (mask & bit) && this.readFailureEffectsBit(name) === 1);
    }

    failureEffectsSafe(initial = false) {
        if (!initial && ![1, 2].includes(this.preheatRead("L:Lovis_Persistence_Ready", "number"))) return false;
        if (this.preheatRead("SIM ON GROUND", "bool") !== 1 ||
            this.preheatRead("BRAKE PARKING INDICATOR", "bool") !== 1 ||
            this.preheatRead("MOTION SIMULATION", "bool") !== 1) return false;
        const speed = this.preheatRead("GROUND VELOCITY", "knots");
        if (speed < 0 || speed >= 0.5) return false;
        return [1, 2].every(id => this.preheatRead("GENERAL ENG RPM:" + id, "rpm") === 0 &&
            ["GENERAL ENG COMBUSTION:", "GENERAL ENG STARTER:", "GENERAL ENG STARTER ACTIVE:"]
                .every(name => this.preheatRead(name + id, "bool") === 0));
    }

    async publishFailureEffects(target, mask) {
        const enabled = target ? 0 : mask;
        await this.setFailureEffectsVar("FailureEffects_Disabled", 1);
        for (const [index, group] of ["Engines", "Electrical", "Hydraulics", "Brakes", "Vacuum", "Tires"].entries())
            await this.setFailureEffectsVar("FaultEffects_" + group + "_Enabled", (enabled & (1 << index)) ? 1 : 0);
        await this.setFailureEffectsVar("FaultEffects_SystemMask", mask);
        await this.setFailureEffectsVar("FaultEffects_EnabledMask", enabled);
        await this.setFailureEffectsVar("FailureEffects_Disabled", target);
    }

    async beginFailureEffectsChange(target, initial, mask = this.failureEffectsMask, confirmed = false) {
        this.failureEffectsPending = true;
        try {
            if (![0, 1].includes(target) || !Number.isInteger(mask) || mask < 0 || mask > 63)
                throw new Error("invalid_failure_effects_profile");
            if (!this.failureEffectsSafe(initial)) {
                await this.setFailureEffectsVar("FailureEffects_Status", initial && this.failureEffectsAutoRestore ? 9 : 8);
                return;
            }
            if (this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) {
                await this.setFailureEffectsVar("FailureEffects_Status", initial && this.failureEffectsAutoRestore ? 9 : 7);
                return;
            }
            const active = this.readFailureEffectsBit("FailureEffects_Disabled") ? 0 : this.failureEffectsMask;
            if (!initial && !target && (mask & ~active) && !confirmed) {
                await this.setFailureEffectsVar("FailureEffects_Status", 6);
                return;
            }
            if (!initial) await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            for (const name of ["Eng1", "Eng2", "Maintenance"])
                await this.setFailureEffectsVar("FailureEffects_" + name + "_Ack", 0);
            await this.setFailureEffectsVar("FailureEffects_Freeze", 1);
            await this.setFailureEffectsVar("FailureEffects_Status", 3);
            this.failureEffectsChange = { target, initial, mask, title: SimVar.GetSimVarValue("TITLE", "string"), started: Date.now() };
        } catch (error) {
            console.error("LoVis failure-effects change could not start", error);
            await this.setFailureEffectsVar("FailureEffects_Status", 5);
            if (!initial) await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            this.failureEffectsPhase = initial ? "failed" : "ready";
        } finally {
            this.failureEffectsPending = false;
        }
    }

    async finishFailureEffectsChange() {
        this.failureEffectsPending = true;
        const change = this.failureEffectsChange;
        try {
            const acknowledgements = ["Eng1", "Eng2"];
            if (!change.initial) acknowledgements.push("Maintenance");
            if (!acknowledgements.every(name => this.readFailureEffectsBit("FailureEffects_" + name + "_Ack"))) {
                if (Date.now() - change.started > 10000) throw new Error("failure_effects_acknowledgement_timeout");
                return;
            }
            if (!this.failureEffectsSafe(change.initial) || SimVar.GetSimVarValue("TITLE", "string") !== change.title) {
                if (change.initial && SimVar.GetSimVarValue("TITLE", "string") === change.title) {
                    this.failureEffectsAutoRestore = true;
                    await this.setFailureEffectsVar("FailureEffects_Status", 9);
                } else {
                    this.failureEffectsAutoRestore = false;
                    await this.setFailureEffectsVar("FailureEffects_Status", 8);
                }
            } else {
                if (!change.initial) {
                    const key = "LOVIS_FAULT_EFFECTS_V3";
                    const previous = this.readStore(key);
                    const saved = JSON.stringify({ version: 3, disabled: change.target, mask: change.mask });
                    try {
                        this.writeStore(key, saved);
                        if (this.readStore(key) !== saved)
                            throw new Error("failure_effects_preference_not_confirmed");
                        await this.publishFailureEffects(change.target, change.mask);
                    } catch (error) {
                        try {
                            this.writeStore(key, previous || JSON.stringify({ version: 3, disabled: 0, mask: 63 }));
                        } catch (rollbackError) {
                            console.error("LoVis failure-effects preference rollback failed", rollbackError);
                        }
                        throw error;
                    }
                } else {
                    await this.publishFailureEffects(change.target, change.mask);
                }
                this.failureEffectsMask = change.mask;
                this.failureEffectsAutoRestore = false;
                await this.setFailureEffectsVar("FailureEffects_Status",
                    this.failureEffectsNativeActive(change.target ? 63 : 63 & ~change.mask) ? 4 : change.target ? 2 : 1);
            }
            this.failureEffectsChange = null;
            await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            this.failureEffectsPhase = "ready";
        } catch (error) {
            console.error("LoVis failure-effects change failed", error);
            this.failureEffectsChange = null;
            try { await this.publishFailureEffects(1, this.failureEffectsMask); }
            catch (disableError) { console.error("LoVis failure-effects safe suppression could not be confirmed", disableError); }
            await this.setFailureEffectsVar("FailureEffects_Status", 5);
            if (!change.initial) await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            this.failureEffectsPhase = change.initial ? "failed" : "ready";
        } finally {
            this.failureEffectsPending = false;
        }
    }

    async initializeFailureEffects() {
        this.failureEffectsPending = true;
        try {
            await this.setFailureEffectsVar("FailureEffects_Freeze", 1);
            this.failureEffectsMask = 31;
            await this.publishFailureEffects(1, 31);
            const raw = this.readStore("LOVIS_FAULT_EFFECTS_V3");
            const saved = raw ? JSON.parse(raw) : { version: 3, disabled: 0, mask: 63 };
            if (!saved || saved.version !== 3 || ![0, 1].includes(saved.disabled) ||
                !Number.isInteger(saved.mask) || saved.mask < 0 || saved.mask > 63)
                throw new Error("invalid_failure_effects_preference");
            this.failureEffectsMask = 63;
            this.failureEffectsAutoRestore = saved.disabled === 0;
            this.failureEffectsRestoreTitle = SimVar.GetSimVarValue("TITLE", "string");
            await this.publishFailureEffects(1, this.failureEffectsMask);
            await this.setFailureEffectsVar("FailureEffects_Request", 0);
            this.failureEffectsReceipt = 0;
            await this.setFailureEffectsVar("FaultEffects_Receipt", 0);
            if (saved.disabled === 0 && this.failureEffectsSafe(true)) {
                this.failureEffectsPending = false;
                await this.beginFailureEffectsChange(0, true, this.failureEffectsMask, true);
                if (this.failureEffectsChange) this.failureEffectsPhase = "initial-change";
                else if (this.failureEffectsPhase !== "failed") {
                    await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
                    this.failureEffectsPhase = "ready";
                }
            } else {
                await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
                await this.setFailureEffectsVar("FailureEffects_Status", saved.disabled === 0 ? 9 :
                    this.failureEffectsNativeActive() ? 4 : 2);
                this.failureEffectsPhase = "ready";
            }
        } catch (error) {
            console.error("LoVis failure-effects preference unavailable", error);
            await this.setFailureEffectsVar("FailureEffects_Status", 5);
            this.failureEffectsPhase = "failed";
        } finally {
            this.failureEffectsPending = false;
        }
    }

    updateFailureEffects() {
        if (this.failureEffectsPending) return;
        if (this.failureEffectsPhase === "initialize") {
            this.initializeFailureEffects();
        } else if (this.failureEffectsChange) {
            this.finishFailureEffectsChange();
        } else if (this.failureEffectsPhase === "ready") {
            try {
                const request = SimVar.GetSimVarValue("L:Lovis_FailureEffects_Request", "number");
                if (!Number.isInteger(request) || (request !== 0 && request !== 1 && request !== 2 &&
                    (request < 100 || request > 227) && (request < 300 || request > 555)))
                    throw new Error("invalid_failure_effects_request");
                if (request !== 0) {
                    this.failureEffectsPending = true;
                    this.setFailureEffectsVar("FailureEffects_Request", 0)
                        .then(() => {
                            if (this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) {
                                this.failureEffectsPending = false;
                                return this.setFailureEffectsVar("FailureEffects_Status", 7);
                            }
                            const extended = request >= 300;
                            const encoded = request - (extended ? 300 : 100);
                            return this.beginFailureEffectsChange(request < 100 ? request === 2 ? 1 : 0 :
                                (encoded & (extended ? 64 : 32)) ? 0 : 1, false,
                                63,
                                request >= 100 && (encoded & (extended ? 128 : 64)) !== 0);
                        })
                        .then(() => this.setFailureEffectsVar("FaultEffects_Receipt", ++this.failureEffectsReceipt))
                        .catch(error => {
                            this.failureEffectsPending = false;
                            console.error("LoVis failure-effects request failed", error);
                            return this.setFailureEffectsVar("FailureEffects_Status", 5);
                        });
                } else if (this.failureEffectsAutoRestore &&
                    SimVar.GetSimVarValue("TITLE", "string") !== this.failureEffectsRestoreTitle) {
                    throw new Error("failure_effects_aircraft_changed");
                } else if (this.failureEffectsAutoRestore && this.failureEffectsSafe(true) &&
                    !(this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization)) {
                    this.beginFailureEffectsChange(0, true, 63, true).then(() => {
                        if (this.failureEffectsChange) this.failureEffectsPhase = "initial-change";
                    }).catch(error => console.error("LoVis failure-effects automatic restore failed", error));
                } else if (SimVar.GetSimVarValue("L:Lovis_FailureEffects_Status", "number") === 4) {
                    const disabled = this.readFailureEffectsBit("FailureEffects_Disabled");
                    if (!this.failureEffectsNativeActive(disabled ? 63 : 63 & ~this.failureEffectsMask))
                        this.setFailureEffectsVar("FailureEffects_Status", disabled ? 2 : 1)
                            .catch(error => console.error("LoVis failure-effects remaining-native status update failed", error));
                }
            } catch (error) {
                console.error("LoVis failure-effects request could not be read", error);
                this.failureEffectsPending = true;
                this.setFailureEffectsVar("FailureEffects_Status", 5)
                    .catch(writeError => console.error("LoVis failure-effects status could not be written", writeError));
            }
        }
    }

 simulationLogTimestamp() {
     const seconds = this._automaticOwner.get("E:ABSOLUTE TIME", "seconds");
     // SDK absolute time is measured from 0001-01-01 UTC, not the Unix epoch.
     const date = new Date(Math.floor(seconds * 1000) - 62135596800000);
     if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(date.getTime()) ||
         date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999)
         throw new Error("invalid_simulator_log_time");
     return date.toISOString();
 }

 recordLog(tag, alwaysRecord = false) {
     let hb = (this._automaticOwner.get("L:Lovis_Hobbs_Eng1", "number") || 0).toFixed(1);
     let cyc = Math.round(this._automaticOwner.get("L:Lovis_Landing_Cycles", "number") || 0);
     const meta = "H" + hb + " C" + cyc;
     const previous = this.eventLog.length ? this.eventLog[0].replace(
         /^(H[0-9.]+ C[0-9]+) \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /, "$1 ") : null;
     if (alwaysRecord || previous !== meta + " " + tag) {
         const entry = meta + " " + this.simulationLogTimestamp() + " " + tag;
         this.eventLog.unshift(entry);
         if (this.eventLog.length > 250) {
             let oldest = this.eventLog.length - 1;
             const activeTest = this.eventLog.some(item => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(item));
             const openReports = this.openPilotSquawks();
             const unreadReports = this.unreadMechanicReports();
             const retainedFollowups = [];
             for (const report of openReports) {
                 const result = this.eventLog.find(item => item.includes(" MECHANIC_REPORT:" + report.id + ":"));
                 const ack = this.eventLog.find(item => item.includes(":ACK:" + report.id));
                 const recheck = this.eventLog.find(item => item.includes(":RECHECK:" + report.id));
                 retainedFollowups.push(result, ack, recheck);
                 retainedFollowups.push(...this.eventLog.filter(item =>
                     item.includes(" MX_POWER:" + report.id + ":")));
             }
             const cycle = this.eventLog.find(item => item.includes(" AUTO_INSP_CYCLE:"));
             const supplyInspection = this.eventLog.find(item => item.includes(" INSPECTION_SUPPLIES:"));
             while (oldest > 0 && ((activeTest && this.eventLog[oldest].startsWith("LOVIS_GENERATOR_TEST:")) ||
                 this.eventLog[oldest].startsWith("LOVIS_FUEL_RESTORE:") ||
                 this.eventLog[oldest] === supplyInspection ||
                 (cycle && cycle.endsWith(" AUTO_INSP_CYCLE:ARMED") && this.eventLog[oldest] === cycle) ||
                 (cycle && cycle.endsWith(" AUTO_INSP_CYCLE:ARMED") &&
                     this.eventLog.indexOf(this.eventLog[oldest]) < this.eventLog.indexOf(cycle) &&
                     this.eventLog[oldest].includes(" MX_POWER:AUTO:")) ||
                 openReports.some(report => report.entry === this.eventLog[oldest]) ||
                 retainedFollowups.includes(this.eventLog[oldest]) ||
                 unreadReports.some(report => report.entry === this.eventLog[oldest] ||
                     this.eventLog[oldest].includes(":OPEN:" + report.id + ":") ||
                     this.eventLog[oldest].includes(":CLOSE:" + report.id)))) oldest--;
             if (oldest === 0) throw new Error("active_generator_test_log_capacity");
             this.eventLog.splice(oldest, 1);
         }
         this.writeStore("LOVIS_DC3_MX_LOG", this.eventLog.join("~"));
         this._automaticOwner.set("L:Lovis_Log_Count", "number", this.eventLog.length);
     }
 }

 openPilotSquawks() {
     const reports = [];
     const closed = new Set();
     for (const entry of this.eventLog) {
         const match = / PILOT_SQK_REQUEST:[a-f0-9-]+:(OPEN|CLOSE):([a-f0-9]{32})(?::([^:]*):([^:]*):([^:]*))?$/.exec(entry);
         if (!match) continue;
         if (match[1] === "CLOSE") closed.add(match[2]);
         else if (!closed.has(match[2]))
             reports.push({ id: match[2], system: match[3], symptom: match[4], remarks: match[5], entry });
     }
     return reports;
 }

 unreadMechanicReports() {
     const acknowledged = new Set(), reports = [];
     for (const entry of this.eventLog) {
         const ack = / PILOT_SQK_REQUEST:[a-f0-9-]+:ACK:([a-f0-9]{32})$/.exec(entry);
         if (ack) acknowledged.add(ack[1]);
         const result = / MECHANIC_REPORT:([a-f0-9]{32}):(NO_FINDINGS|INSPECTED|REPAIRED|OPEN):([^~]*)$/.exec(entry);
         if (result && !acknowledged.has(result[1])) reports.push({ id: result[1], entry });
     }
     return reports;
 }

 applyPilotSquawk(request) {
     const systems = {
         ENGINE_1: ["ENGINE 1", "PROPELLER 1", "GENERATOR 1"],
         ENGINE_2: ["ENGINE 2", "PROPELLER 2", "GENERATOR 2"],
         HYDRAULICS: ["HYDRAULICS", "HYDRAULIC PUMP 1", "HYDRAULIC PUMP 2"],
         ELECTRICAL: ["GENERATOR 1", "GENERATOR 2", "ELECTRICAL WIRING", "SHIP BATTERY"],
         GEAR: ["LANDING GEAR"], VACUUM: ["VACUUM PUMP"], BOOTS: ["DE-ICE BOOTS"],
         BRAKES: ["WHEEL BRAKES"], OTHER: []
     };
     const prefix = "PILOT_SQK_REQUEST:" + request.id + ":";
     const reports = this.openPilotSquawks();
     if (request.action === "ack" && this.unreadMechanicReports().some(report => report.id === request.report)) {
         this.recordLog(prefix + "ACK:" + request.report, true);
         return;
     }
     if (request.action === "recheck" && reports.some(report => report.id === request.report &&
         report.system !== "OTHER") &&
         !this.unreadMechanicReports().some(report => report.id === request.report) &&
         this.eventLog.some(line => line.includes(" MECHANIC_REPORT:" + request.report + ":OPEN:"))) {
         this.recordLog(prefix + "RECHECK:" + request.report, true);
         return;
     }
     const activeReports = new Set(reports.map(report => report.id));
     for (const report of this.unreadMechanicReports()) activeReports.add(report.id);
     if (request.action === "open" && Object.prototype.hasOwnProperty.call(systems, request.system) &&
         request.symptom && activeReports.size < 50 && !activeReports.has(request.report)) {
         this.recordLog(prefix + "OPEN:" + request.report + ":" + request.system + ":" + request.symptom + ":" + request.remarks, true);
         return;
     }
     if (request.action === "close") {
         const report = reports.find(item => item.id === request.report);
         const position = report ? this.eventLog.indexOf(report.entry) : -1;
         const mechanicPosition = report ? this.eventLog.findIndex(entry =>
             entry.includes(" MECHANIC_REPORT:" + report.id + ":OPEN:")) : -1;
         const labels = report && systems[report.system];
         const followupBoundary = mechanicPosition >= 0 ? mechanicPosition : position;
         const followedUp = followupBoundary > 0 && this.eventLog.slice(0, followupBoundary).some(entry =>
             labels && (labels.length ? labels.some(label =>
                 entry.includes("INSP " + label) || entry.includes("OVERHAUL " + label) ||
                 entry.includes("SVC " + label))
                 : entry.includes("ITEM INSP ") || entry.includes("ITEM OVERHAUL ")));
         if (report && (mechanicPosition < 0 || report.system === "OTHER") &&
             this.parkedServiceReady() && followedUp) {
             this.recordLog(prefix + "CLOSE:" + request.report, true);
             return;
         }
     }
     this.recordLog(prefix + "REFUSED:" + request.report, true);
 }

 logEvent(code, val, tag) {
     this._automaticOwner.set("L:Lovis_Log_Code", "number", code);
     this._automaticOwner.set("L:Lovis_Log_Val", "number", val);
     this.recordLog(tag + ":" + Math.round(val));
 }

    wearEnabled() {
        const enabled = this._automaticOwner.get("L:Lovis_Wear_Enabled", "number");
        if (enabled !== 0 && enabled !== 1) throw new Error("invalid_wear_enabled");
        return enabled === 1;
    }

    wearMultiplier(group) {
        const owner = this._automaticOwner;
        const global = owner.get("L:Lovis_WearRate_Global", "number");
        const override = owner.get("L:Lovis_WearRate_" + group, "number");
        if (!Number.isInteger(global) || global < 0 || global > 3 ||
            !Number.isInteger(override) || override < 0 || override > 4)
            throw new Error("invalid_wear_rate:" + group);
        return this.wearEnabled() ? [1, 2, 5, 10][override === 0 ? global : override - 1] : 0;
    }

    clampVar(name, delta, minV, maxV) {
        let cur = this._automaticOwner.get(name, "number");
        if (!Number.isFinite(cur)) throw new Error("Invalid value for " + name);
        if (delta < 0 && name.startsWith("L:Lovis_Wear_")) {
            const component = name.slice("L:Lovis_Wear_".length);
            const group = /^(Eng|FuelPump|Magneto|Starter)[12]_/.test(component) ? "Engines" :
                /^Prop[12]_/.test(component) ? "Propellers" :
                /^Gen[12]_/.test(component) ? "Electrical" :
                /^(Flap|Gear|Hyd)_/.test(component) || /^HydPump[12]_/.test(component) ? "Hydraulics" :
                /^Brakes_/.test(component) ? "Brakes" :
                /^(Vac|Gyro)_/.test(component) ? "Vacuum" :
                /^Boots_/.test(component) ? "Deice" : null;
            if (!group) throw new Error("unknown_wear_component:" + name);
            const multiplier = this.wearMultiplier(group);
            if (multiplier === 0) return cur;
            delta *= multiplier;
        }
        let lowerBound = Math.max(0, Math.min(minV, cur));
        let next = Math.max(lowerBound, Math.min(maxV, cur + delta));
        this._automaticOwner.set(name, "number", next);
        return next;
    }

    addFaultBit(lvarName, bit) {
        let cur = Math.round(this._automaticOwner.get(lvarName, "number") || 0);
        this._automaticOwner.set(lvarName, "number", (cur | bit));
    }

    clearFaultBit(lvarName, bit) {
        let cur = Math.round(this._automaticOwner.get(lvarName, "number") || 0);
        this._automaticOwner.set(lvarName, "number", (cur & ~bit));
    }
    updateNativeBattery() {
        const charge = this._automaticOwner.get("ELECTRICAL BATTERY LEVEL:Main_Battery", "percent");
        if (!Number.isFinite(charge) || charge < 0 || charge > 100)
            throw new Error("invalid_native_battery_charge");
        this._automaticOwner.set("L:Lovis_Battery_Charge_Pct", "number", charge);
    }

    // MSFS exposes no relative-humidity SimVar (AMBIENT RELATIVE HUMIDITY is unrecognized and reads 0).
    // Assumption: saturated in cloud or rain/snow; otherwise fog/mist visibility implies high humidity.
    estimatedHumidity() {
        const owner = this._automaticOwner;
        if (owner.get("AMBIENT IN CLOUD", "bool") || (owner.get("AMBIENT PRECIP STATE", "mask") & (4 | 8)) !== 0)
            return 100;
        const visibility = owner.get("AMBIENT VISIBILITY", "meters");
        if (!Number.isFinite(visibility) || visibility <= 0) return 60;
        return visibility < 1000 ? 100 : visibility < 5000 ? 90 : visibility < 10000 ? 75 : 60;
    }

    updateCarbIce(name, temperature, manifoldPressure, visibleMoist, humidity, dt) {
        if (!Number.isFinite(temperature)) throw new Error("Invalid carburetor temperature: " + name);
        // Assumption: below about -10 C carburetor air the moisture is already frozen and does not
        // adhere, so accretion tapers from full at -5 C to none at -10 C.
        const coldFactor = Math.max(0, Math.min(1, (temperature + 10) / 5));
        if (temperature > 15) {
            this.clampVar(name, -2.5 * Math.min(1, (temperature - 15) / 15) * dt, 0, 100);
        } else if (visibleMoist && manifoldPressure < 25) {
            this.clampVar(name, 0.45 * coldFactor * dt, 0, 100);
        } else if (humidity > 65 && manifoldPressure < 23) {
            this.clampVar(name, 0.20 * coldFactor * dt, 0, 100);
        }
    }

    updateEngineTemperatureWear(engine, running, oilTemperature, carbTemperature, manifoldPressure, dt) {
        const index = engine - 1;
        if (running && (!Number.isFinite(oilTemperature) || !Number.isFinite(carbTemperature) ||
            !Number.isFinite(manifoldPressure))) throw new Error("Invalid engine temperature-wear input: " + engine);
        const previousHotOilSeconds = this.hotOilSeconds[index];
        this.hotOilSeconds[index] = running && oilTemperature > 95 ? this.hotOilSeconds[index] + dt : 0;
        if (!running) return;
        const health = "L:Lovis_Wear_Eng" + engine + "_Health";
        const fault = "L:Lovis_Fault_Eng" + engine;
        const hotOilWearSeconds = oilTemperature > 100 ? dt :
            Math.max(0, this.hotOilSeconds[index] - 300) - Math.max(0, previousHotOilSeconds - 300);
        if (hotOilWearSeconds > 0) {
            this.clampVar(health, -0.04 * hotOilWearSeconds, 10, 100);
            this.addFaultBit(fault, 2);
            this.logEvent(4, oilTemperature, "ENG" + engine + "_OIL_TEMP");
        }
        if (carbTemperature > 40 && manifoldPressure > 32) {
            this.clampVar(health, -0.04 * dt, 10, 100);
            this.addFaultBit(fault, 2);
            this.logEvent(4, carbTemperature, "ENG" + engine + "_CARB_TEMP");
        }
    }

    updateHighChtExposure(engine, running, temperature, dt) {
        if (this.airframe !== "C-47" && this.airframe !== "DC-3")
            throw new Error("maintenance_airframe_unavailable");
        if (running && !Number.isFinite(temperature))
            throw new Error("Invalid cylinder-head temperature: " + engine);
        const index = engine - 1;
        const limit = 232;
        this.highChtSeconds[index] = running && temperature > limit ? this.highChtSeconds[index] + dt : 0;
        this._automaticOwner.set("L:Lovis_ContinuousChtLimit", "number", limit);
        this._automaticOwner.set("L:Lovis_Eng" + engine + "_HighCht_Seconds", "number", this.highChtSeconds[index]);
    }

    updateHotShutdownWear(engine, running, ground, rpm, temperature) {
        if (![1, 2].includes(engine) || ![0, 1, false, true].includes(running) ||
            ![0, 1, false, true].includes(ground) || !Number.isFinite(rpm) || !Number.isFinite(temperature))
            throw new Error("invalid_hot_shutdown_input:" + engine);
        const owner = this._automaticOwner, state = this.hotShutdown[engine - 1];
        const motion = owner.get("MOTION SIMULATION", "bool"), slew = owner.get("IS SLEW ACTIVE", "bool");
        if (![0, 1].includes(motion) || ![0, 1].includes(slew))
            throw new Error("invalid_hot_shutdown_simulation_state:" + engine);
        if (motion !== 1 || slew !== 0) {
            state.running = false;
            state.pendingCht = null;
            return;
        }
        if (running) {
            state.running = true;
            state.pendingCht = null;
            return;
        }
        if (state.running) state.pendingCht = ground ? temperature : null;
        state.running = false;
        if (!ground) state.pendingCht = null;
        if (state.pendingCht !== null && rpm < 100) {
            const shutdownCht = state.pendingCht;
            state.pendingCht = null;
            const severity = Math.min(1, Math.max(0, (shutdownCht - 175) / 57));
            if (severity > 0) {
                this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health", -0.05 * severity, 10, 100);
                this.logEvent(4, shutdownCht, "ENG" + engine + "_HOT_SHUTDOWN");
            }
        }
    }

    updateLowOilPressureWear(engine, running, rpm, oilPressure, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            (running && (!Number.isFinite(rpm) || !Number.isFinite(oilPressure))))
            throw new Error("invalid_low_oil_pressure_wear_input:" + engine);
        const index = engine - 1;
        const previous = this.lowOilPressureSeconds[index];
        const seconds = running && rpm > 1200 && oilPressure < 20 ? previous + dt : 0;
        this.lowOilPressureSeconds[index] = seconds;
        const excess = Math.max(0, seconds - 30) - Math.max(0, previous - 30);
        if (excess > 0) {
            this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health", -0.05 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2);
            if (previous <= 30) this.logEvent(4, oilPressure, "ENG" + engine + "_LOW_OIL_PRESSURE");
        }
    }

    updateOilDilution(dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_oil_dilution_delta");
        const owner = this._automaticOwner;
        const motion = owner.get("MOTION SIMULATION", "bool");
        const slew = owner.get("IS SLEW ACTIVE", "bool");
        if (![0, 1].includes(motion) || ![0, 1].includes(slew))
            throw new Error("invalid_oil_dilution_simulation_state");
        if (!motion || slew || !dt) return;
        for (const engine of [1, 2]) {
            const name = "L:Lovis_OilDilution_" + engine;
            const fuelName = "L:Lovis_OilDilutionFuel_" + engine;
            const oilName = "L:Lovis_Eng" + engine + "_Oil_Gal";
            const amount = owner.get(name, "number");
            let fuel = owner.get(fuelName, "number");
            let oil = owner.get(oilName, "number");
            const delivered = owner.get("L:Lovis_OilDilutionDelivered_" + engine, "gallons");
            const unconfirmed = owner.get("L:Lovis_OilDilutionUnconfirmed_" + engine, "gallons");
            const running = owner.get("GENERAL ENG COMBUSTION:" + engine, "bool");
            const temp = owner.get("ENG OIL TEMPERATURE:" + engine, "celsius");
            if (!Number.isFinite(amount) || amount < 0 || amount > 6 ||
                !Number.isFinite(oil) || oil < 0 || !Number.isFinite(fuel) ||
                fuel < 0 || fuel > 29 || fuel > oil + 1e-8 ||
                !Number.isFinite(delivered) || delivered < 0 ||
                !Number.isFinite(unconfirmed) || unconfirmed < 0 ||
                ![0, 1].includes(running) || !Number.isFinite(temp))
                throw new Error("invalid_oil_dilution_input:" + engine);
            const index = engine - 1;
            const previous = this.oilDilutionDelivered[index];
            if (previous !== null && delivered < previous)
                throw new Error("oil_dilution_delivery_counter_reversed:" + engine);
            const injected = previous === null ? 0 : delivered - previous;
            this.oilDilutionDelivered[index] = delivered;
            if (owner.get("L:Lovis_OilDilutionDeliveryReady_" + engine, "bool") !== 1)
                owner.set("L:Lovis_OilDilutionDeliveryReady_" + engine, "bool", 1);
            if (unconfirmed > 0) {
                this.logEvent(4, unconfirmed * 128, "ENG" + engine + "_OIL_DILUTION_FUEL_WRITE_UNCONFIRMED_OZ");
                owner.set("L:Lovis_OilDilutionUnconfirmed_" + engine, "gallons", 0);
            }
            const originalFuel = fuel, originalOil = oil;
            let legacy = Math.max(0, amount - fuel / 1.75);
            let overflow = 0;
            if (injected > 0) {
                if (oil > 29) {
                    overflow = oil - 29;
                    fuel *= 29 / oil;
                    legacy *= 29 / oil;
                    oil = 29;
                }
                const retained = Math.min(injected, 29 - oil);
                oil += retained;
                fuel += retained;
                const displaced = injected - retained;
                if (displaced > 0) {
                    const fraction = Math.exp(-displaced / 29);
                    fuel = 29 - (29 - fuel) * fraction;
                    legacy *= fraction;
                    overflow += displaced;
                }
            } else if (running && temp >= 50) {
                const warmth = Math.min(1, (temp - 40) / 20);
                const cleared = dt * warmth / 1200;
                const evaporated = Math.min(fuel, cleared * 1.75);
                fuel -= evaporated;
                oil -= evaporated;
                legacy = Math.max(0, legacy - cleared);
            }
            if (overflow > 0 && !this.oilDilutionOverflowActive[index])
                this.logEvent(4, overflow * 128, "ENG" + engine + "_OIL_FUEL_OVERFLOW_OZ");
            this.oilDilutionOverflowActive[index] = overflow > 0;
            const next = Math.min(6, legacy + fuel / 1.75);
            if (oil !== originalOil) owner.set(oilName, "number", oil);
            if (fuel !== originalFuel) owner.set(fuelName, "number", fuel);
            if (next !== amount) owner.set(name, "number", next);
        }
    }

    accountOilMixtureLoss(engine, before, after) {
        if (after >= before || before <= 0) return;
        const owner = this._automaticOwner;
        const fraction = Math.max(0, after / before);
        for (const name of ["L:Lovis_OilDilutionFuel_" + engine, "L:Lovis_OilDilution_" + engine]) {
            const value = owner.get(name, "number");
            if (!Number.isFinite(value) || value < 0) throw new Error("invalid_oil_mixture_state:" + name);
            if (value) owner.set(name, "number", value * fraction);
        }
    }

    updatePropDome(dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_prop_dome_delta");
        const owner = this._automaticOwner;
        const motion = owner.get("MOTION SIMULATION", "bool");
        const slew = owner.get("IS SLEW ACTIVE", "bool");
        if (![0, 1].includes(motion) || ![0, 1].includes(slew))
            throw new Error("invalid_prop_dome_motion");
        if (!motion || slew || !dt) return;
        const ambient = owner.get("AMBIENT TEMPERATURE", "celsius");
        const now = Date.now() / 1000;
        if (!Number.isFinite(ambient) || ambient < -100 || ambient > 100 ||
            !Number.isFinite(now) || now < 0 || now > 315537897599)
            throw new Error("invalid_prop_dome_environment");
        for (const engine of [1, 2]) {
            const index = engine - 1;
            const tempName = "L:Lovis_PropDomeTempK_" + engine;
            const dilutionName = "L:Lovis_PropDomeDilution_" + engine;
            const timeName = "L:Lovis_PropDomeTime_" + engine;
            let temp = owner.get(tempName, "number");
            let dilution = owner.get(dilutionName, "number");
            const last = owner.get(timeName, "number");
            const oil = owner.get("ENG OIL TEMPERATURE:" + engine, "celsius");
            const engineDilution = owner.get("L:Lovis_OilDilution_" + engine, "number");
            const running = owner.get("GENERAL ENG COMBUSTION:" + engine, "bool");
            const lever = owner.get("GENERAL ENG PROPELLER LEVER POSITION:" + engine, "percent");
            const rpm = owner.get("GENERAL ENG RPM:" + engine, "rpm");
            const mp = owner.get("RECIP ENG MANIFOLD PRESSURE:" + engine, "inHg");
            const failed = owner.get("L:Lovis_PropFeatherColdFailed_" + engine, "bool");
            if (!Number.isFinite(temp) || (temp !== 0 && (temp < 150 || temp > 600)) ||
                !Number.isFinite(dilution) || dilution < 0 || dilution > 1 ||
                !Number.isFinite(last) || last < 0 || last > 315537897599 ||
                !Number.isFinite(oil) || oil < -100 || oil > 300 ||
                !Number.isFinite(engineDilution) || engineDilution < 0 || engineDilution > 6 ||
                ![0, 1].includes(running) || !Number.isFinite(lever) || lever < 0 || lever > 100 ||
                !Number.isFinite(rpm) || !Number.isFinite(mp) || mp < 0 ||
                ![0, 1].includes(failed))
                throw new Error("invalid_prop_dome_input:" + engine);
            if (temp === 0) temp = (running ? oil : ambient) + 273.15;
            else if (this.propDomeLever[index] === null && !running && last > 0 && now > last) {
                const parked = Math.min(now - last, 30 * 86400);
                temp += (ambient + 273.15 - temp) * (1 - Math.exp(-parked / 3600));
            }
            const ambientK = ambient + 273.15, oilK = oil + 273.15;
            const ambientRate = 1 / (running ? 7200 : 3600);
            const oilRate = 1 / (running ? 3600 : 7200);
            const equilibrium = (ambientK * ambientRate + oilK * oilRate) / (ambientRate + oilRate);
            temp += (equilibrium - temp) * (1 - Math.exp(-dt * (ambientRate + oilRate)));
            const previousLever = this.propDomeLever[index];
            if (running && previousLever !== null) {
                const movement = Math.abs(lever - previousLever);
                if (movement >= 1) {
                    const exchange = 1 - Math.exp(-movement / 25);
                    temp += (oilK - temp) * exchange;
                    dilution += (Math.min(1, engineDilution / 4) - dilution) * exchange;
                    this.propDomeLever[index] = lever;
                }
            }
            if (previousLever === null || !running) this.propDomeLever[index] = lever;
            if (running && temp > 323.15)
                dilution *= Math.exp(-dt / 1200);
            const viscosity = Math.max(0, Math.min(1, (10 - (temp - 273.15 + dilution * 30)) / 40));
            const block = viscosity >= 0.9 ? 1 : 0;
            owner.set(tempName, "number", temp);
            owner.set(dilutionName, "number", dilution);
            owner.set(timeName, "number", now);
            owner.set("L:Lovis_PropDomeViscosity_" + engine, "number", viscosity);
            owner.set("L:Lovis_PropDomeBlock_" + engine, "bool", block);
            if (failed && !this.propDomeFeatherFailed[index])
                this.logEvent(3, temp - 273.15, "PROP" + engine + "_COLD_FEATHER_FAILED");
            this.propDomeFeatherFailed[index] = failed === 1;
            const previous = this.propDomeStressSeconds[index];
            const stressed = running && viscosity > 0.5 && Math.abs(rpm) > 1800 && mp > 30 && this.wearEnabled();
            const seconds = stressed ? previous + dt : 0;
            this.propDomeStressSeconds[index] = seconds;
            const exposure = Math.max(0, seconds - 30) - Math.max(0, previous - 30);
            if (exposure > 0) {
                this.clampVar("L:Lovis_Wear_Prop" + engine + "_Health",
                    -0.002 * (viscosity - 0.5) * 2 * exposure, 10, 100);
                if (previous <= 30) this.logEvent(3, temp - 273.15, "PROP" + engine + "_COLD_OIL");
            }
        }
    }

    updateOilDilutionWear(engine, running, oilTemperature, dt) {
        if (![1, 2].includes(engine) || ![0, 1, false, true].includes(running) ||
            !Number.isFinite(oilTemperature) || !Number.isFinite(dt) || dt < 0)
            throw new Error("invalid_oil_dilution_wear_input:" + engine);
        const amount = this._automaticOwner.get("L:Lovis_OilDilution_" + engine, "number");
        if (!Number.isFinite(amount) || amount < 0 || amount > 6)
            throw new Error("invalid_oil_dilution_wear_state:" + engine);
        const motion = this._automaticOwner.get("MOTION SIMULATION", "bool");
        const slew = this._automaticOwner.get("IS SLEW ACTIVE", "bool");
        if (![0, 1].includes(motion) || ![0, 1].includes(slew))
            throw new Error("invalid_oil_dilution_wear_simulation_state:" + engine);
        const index = engine - 1;
        if (!motion || slew || !this.wearEnabled()) {
            this.oilDilutionStressSeconds[index] = 0;
            return;
        }
        const cold = Math.max(0, Math.min(1, -(oilTemperature + 14 * amount) / 20));
        const excess = oilTemperature > 40 ? Math.max(0, amount - 4) : 0;
        const previous = this.oilDilutionStressSeconds[index];
        this.oilDilutionStressSeconds[index] = running && (cold > 0 || excess > 0) ?
            previous + dt : 0;
        const exposed = Math.max(0, this.oilDilutionStressSeconds[index] - 30) -
            Math.max(0, previous - 30);
        if (exposed > 0) {
            this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health",
                -0.0005 * (cold + excess) * exposed, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2);
            if (previous <= 30) this.logEvent(4, oilTemperature, "ENG" + engine + "_OIL_DILUTION");
        }
    }

    updateColdTakeoffWear(engine, running, ground, ias, rpm, oilTemperature, manifoldPressure, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            (running && ![ias, rpm, oilTemperature, manifoldPressure].every(Number.isFinite)))
            throw new Error("invalid_cold_takeoff_wear_input:" + engine);
        const index = engine - 1, previous = this.coldTakeoffSeconds[index];
        const exposed = running && (!ground || ias > 30) && rpm > 2250 &&
            manifoldPressure > 35 && oilTemperature >= 40 && oilTemperature < 60;
        const seconds = exposed ? previous + dt : 0;
        this.coldTakeoffSeconds[index] = seconds;
        const excess = Math.max(0, seconds - 10) - Math.max(0, previous - 10);
        if (excess > 0) {
            const severity = (60 - oilTemperature) / 20;
            this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health", -0.02 * severity * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2);
            if (previous <= 10) this.logEvent(4, oilTemperature, "ENG" + engine + "_COLD_TAKEOFF");
        }
    }

    updateLeanHighPowerWear(engine, running, rpm, mixture, manifoldPressure, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            (running && ![rpm, mixture, manifoldPressure].every(Number.isFinite)))
            throw new Error("invalid_lean_high_power_wear_input:" + engine);
        const index = engine - 1, previous = this.leanHighPowerSeconds[index];
        const exposed = running && rpm > 1700 && mixture >= 0.10 && mixture <= 0.75 &&
            manifoldPressure > 31.5;
        const seconds = exposed ? previous + dt : 0;
        this.leanHighPowerSeconds[index] = seconds;
        const excess = Math.max(0, seconds - 30) - Math.max(0, previous - 30);
        if (excess > 0) {
            this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health", -0.01 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 4);
            if (previous <= 30) this.logEvent(5, manifoldPressure, "ENG" + engine + "_LEAN_POWER");
        }
    }

    updateRichIdleFouling(engine, running, ground, rpm, mixture, cht, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            (running && ![rpm, mixture, cht].every(Number.isFinite)))
            throw new Error("invalid_rich_idle_fouling_input");
        if (this._automaticOwner.get("MOTION SIMULATION", "bool") !== 1) return;
        const index = engine - 1, previous = this.richIdleSeconds[index];
        const exposed = running && ground && rpm < 1600 && mixture > 0.75 && cht < 150;
        const seconds = exposed ? previous + dt : 0;
        this.richIdleSeconds[index] = seconds;
        const excess = Math.max(0, seconds - 120) - Math.max(0, previous - 120);
        if (excess > 0) {
            const name = "L:Lovis_Plug_Foul_" + engine;
            const before = this._automaticOwner.get(name, "number");
            const thermal = Math.max(0, Math.min(1, (150 - cht) / 50));
            const speed = Math.max(0, Math.min(1, (1600 - rpm) / 800));
            const foul = this.clampVar(name, (0.4 / 60) * thermal * speed * excess * this.wearMultiplier("Engines"), 0, 100);
            if (foul > 25) this.addFaultBit("L:Lovis_Fault_Eng" + engine, 64);
            if (before <= 25 && foul > 25)
                this.recordLog("ENG" + engine + " ROUGH IGNITION AFTER EXTENDED RICH IDLE");
        }
    }

    updateGroundPlugCleanout(engine, running, ground, rpm, mixture, mp, cht, oilTemperature, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            ![rpm, mixture, mp, cht, oilTemperature].every(Number.isFinite))
            throw new Error("invalid_ground_plug_cleanout_input:" + engine);
        const owner = this._automaticOwner, state = this.plugCleanout[engine - 1];
        if (owner.get("MOTION SIMULATION", "bool") !== 1) return;
        const name = "L:Lovis_Plug_Foul_" + engine, foul = owner.get(name, "number");
        if (!Number.isFinite(foul) || foul < 0 || foul > 100)
            throw new Error("invalid_ground_plug_cleanout_state:" + engine);
        const leanRunup = running && ground && owner.get("IS SLEW ACTIVE", "bool") === 0 &&
            rpm >= 1700 && rpm <= 2200 && mixture >= 0.45 && mixture < 0.55 &&
            mp > 0 && mp <= 25 && cht >= 120 && cht <= 232 && oilTemperature >= 40 &&
            foul > 0 && foul <= 35;
        const previousLeanSeconds = state.leanSeconds;
        state.leanSeconds = leanRunup ? previousLeanSeconds + dt : 0;
        const leanCleanSeconds = Math.max(0, state.leanSeconds - 30) - Math.max(0, previousLeanSeconds - 30);
        if (leanRunup && leanCleanSeconds > 0) {
            const remaining = this.clampVar(name, -0.3 * leanCleanSeconds, 0, 100);
            if (remaining <= 25) this.clearFaultBit("L:Lovis_Fault_Eng" + engine, 64);
            if (remaining === 0) this.recordLog("ENG" + engine + " MINOR PLUG CLEANOUT COMPLETED; RECHECK IGNITION", true);
        }
        const naturalClean = running && owner.get("IS SLEW ACTIVE", "bool") === 0 &&
            !leanRunup && !state.warm && foul > 0 && foul <= 35 && rpm >= 1700 && rpm <= 2700 &&
            cht >= 160 && cht <= 232 && oilTemperature >= 40 && mp > 0 && mixture >= 0.25 &&
            (!ground || mp < 28) && (mixture > 0.75 || mp < 28);
        if (naturalClean && dt > 0) {
            const remaining = this.clampVar(name, -(6 / 60) * dt, 0, 100);
            if (remaining <= 25) this.clearFaultBit("L:Lovis_Fault_Eng" + engine, 64);
        }
        if (!running || !ground || owner.get("IS SLEW ACTIVE", "bool") !== 0 ||
            rpm < 1700 || rpm > 2700 || mixture <= 0.75 ||
            cht < 145 || cht > 232 || oilTemperature < 40 || foul === 0) {
            state.warm = false;
            return;
        }
        const propeller = owner.get("GENERAL ENG PROPELLER LEVER POSITION:" + engine, "percent");
        const fieldPressure = owner.get("AMBIENT PRESSURE", "inHg");
        if (!Number.isFinite(propeller) || propeller < 0 || propeller > 100 ||
            !Number.isFinite(fieldPressure) || fieldPressure <= 0)
            throw new Error("invalid_ground_plug_cleanout_setting:" + engine);
        if (propeller < 99 || mp < fieldPressure - 1 || mp > fieldPressure + 7.5) {
            state.warm = false;
            return;
        }
        if (!state.warm) {
            state.warm = Math.abs(mp - fieldPressure) <= 1 && cht <= 200;
            return;
        }
        if (Math.abs(mp - (fieldPressure + 5)) > 2.5 || dt === 0) return;
        const remaining = this.clampVar(name, -1.5 * dt, 0, 100);
        if (remaining <= 25) this.clearFaultBit("L:Lovis_Fault_Eng" + engine, 64);
        if (remaining === 0) {
            state.warm = false;
            this.recordLog("ENG" + engine + " PLUG CLEANOUT COMPLETED; RECHECK IGNITION", true);
        }
    }

    updateHydraulicWear(running, dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_hydraulic_wear_delta");
        if (!running || !dt) return;
        const owner = this._automaticOwner;
        const health = this.clampVar("L:Lovis_Wear_Hyd_Health", -0.02 * dt / 3600, 10, 100);
        if (health < 50) {
            const flags = owner.get("L:Lovis_Fault_Sys", "number");
            if (!Number.isInteger(flags) || flags < 0) throw new Error("invalid_hydraulic_fault_mask");
            const severity = Math.min(1, (50 - health) / 40);
            this.clampVar("L:Lovis_Hyd_Fluid_Pct", -0.5 * severity * dt / 3600, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Sys", 4);
            if ((flags & 4) === 0)
                this.recordLog("HYDRAULIC WEAR: MAINTENANCE RESERVE LOSS");
        }
    }

    updateTakeoffPowerWear(engine, running, highBlower, manifoldPressure, dt) {
        const index = engine - 1;
        if (running && !Number.isFinite(manifoldPressure))
            throw new Error("Invalid takeoff-power input: " + engine);
        const previous = this.takeoffPowerSeconds[index];
        if (!running) {
            this.takeoffPowerSeconds[index] = 0;
            this.takeoffRecoverySeconds[index] = 0;
        } else if (manifoldPressure > (highBlower ? 40 : 41)) {
            this.takeoffPowerSeconds[index] += dt;
            this.takeoffRecoverySeconds[index] = 0;
        } else {
            this.takeoffRecoverySeconds[index] += dt;
            if (this.takeoffRecoverySeconds[index] >= 300) this.takeoffPowerSeconds[index] = 0;
        }
        const seconds = this.takeoffPowerSeconds[index];
        this._automaticOwner.set("L:Lovis_Eng" + engine + "_TakeoffPower_Seconds", "number", seconds);
        const excess = Math.max(0, seconds - 300) - Math.max(0, previous - 300);
        if (excess > 0) {
            this.clampVar("L:Lovis_Wear_Eng" + engine + "_Health", -0.04 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2);
            if (previous <= 300) this.logEvent(4, seconds, "ENG" + engine + "_TAKEOFF_TIME");
        }
    }

    updatePropOverspeedWear(engine, rpm, dt) {
        if (!Number.isFinite(rpm)) throw new Error("Invalid propeller RPM: " + engine);
        const index = engine - 1;
        const previous = this.propOverspeedSeconds[index];
        const seconds = rpm > 2750 ? previous + dt : 0;
        this.propOverspeedSeconds[index] = seconds;
        const excess = Math.max(0, seconds - 30) - Math.max(0, previous - 30);
        if (excess > 0) {
            const health = this.clampVar("L:Lovis_Wear_Prop" + engine + "_Health", -0.08 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 1);
            if (previous <= 30) this.logEvent(3, rpm, "PROP" + engine + "_RPM");
            const flags = this._automaticOwner.get("L:Lovis_Fault_Eng" + engine, "number");
            if (!Number.isInteger(flags) || flags < 0) throw new Error("invalid_prop_fault_mask:" + engine);
            if (health <= 10 && !(flags & 128) &&
                this._automaticOwner.get("MOTION SIMULATION", "bool") === 1) this.triggerExtendedFault(0, engine);
        }
    }

    updateEngineWearFailure(engine, running, manifoldPressure, dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_engine_wear_failure_delta");
        if (!running || dt <= 0 ||
            this.readFailureEffectsBit("FailureEffects_Freeze") ||
            this._automaticOwner.get("MOTION SIMULATION", "bool") !== 1) return;
        const owner = this._automaticOwner;
        const health = owner.get("L:Lovis_Wear_Eng" + engine + "_Health", "number");
        const failed = owner.get("L:Lovis_Fail_Eng" + engine, "bool");
        if (!Number.isFinite(health) || health < 0 || health > 100 ||
            !Number.isFinite(manifoldPressure) || ![0, 1].includes(failed))
            throw new Error("invalid_engine_wear_failure_input:" + engine);
        if (!failed && health <= 10) {
            owner.set("L:Lovis_Fail_Eng" + engine, "bool", 1);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2);
            this.recordLog("ENG" + engine + " WEAR FAILURE");
        }
    }

    updateGeneratorWearFailure(engine, running) {
        if (![1, 2].includes(engine)) throw new Error("invalid_generator_wear_engine");
        if (!running || this._automaticOwner.get("MOTION SIMULATION", "bool") !== 1) return;
        const owner = this._automaticOwner;
        const health = owner.get("L:Lovis_Wear_Gen" + engine + "_Health", "number");
        const failed = owner.get("L:Lovis_Fail_Gen" + engine, "bool");
        if (!Number.isFinite(health) || health < 0 || health > 100 || ![0, 1].includes(failed))
            throw new Error("invalid_generator_wear_failure_input:" + engine);
        if (health <= 10 && !failed) {
            owner.set("L:Lovis_Fail_Gen" + engine, "bool", 1);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 8);
            this.recordLog("GEN" + engine + " WEAR FAILURE");
        }
    }

    updateAccessoryWear(engine, hours) {
        if (![1, 2].includes(engine) || !Number.isFinite(hours) || hours < 0)
            throw new Error("invalid_accessory_wear_input");
        if (!hours || this._automaticOwner.get("MOTION SIMULATION", "bool") !== 1) return;
        const owner = this._automaticOwner;
        const pump = this.clampVar("L:Lovis_Wear_FuelPump" + engine + "_Health", -0.075 * hours, 10, 100);
        const magneto = this.clampVar("L:Lovis_Wear_Magneto" + engine + "_Health", -0.06 * hours, 10, 100);
        const failed = owner.get("L:Lovis_Fail_EngFPump" + engine, "bool");
        let flags = owner.get("L:Lovis_Fault_Eng" + engine, "number");
        if (![0, 1].includes(failed) || !Number.isInteger(flags) || flags < 0)
            throw new Error("invalid_accessory_wear_flags:" + engine);
        if (pump <= 25 && !(flags & 2048)) {
            this.triggerExtendedFault(2, engine);
            flags |= 2048;
        }
        if (pump <= 10 && !failed) {
            owner.set("L:Lovis_Fail_EngFPump" + engine, "bool", 1);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 32);
            this.recordLog("ENG" + engine + " FUEL PUMP WEAR FAILURE");
        }
        for (const [limit, bit] of [[25, 256], [10, 512]]) {
            if (magneto <= limit && !(flags & bit)) {
                this.triggerExtendedFault(1, engine, bit);
                flags |= bit;
            }
        }
    }

    updateAccessoryStress(engine, running, cht, dt) {
        if (![1, 2].includes(engine) || !Number.isFinite(dt) || dt < 0 ||
            !Number.isFinite(cht)) throw new Error("invalid_accessory_stress_input:" + engine);
        const owner = this._automaticOwner;
        if (owner.get("MOTION SIMULATION", "bool") !== 1 || dt === 0) return;
        const index = engine - 1;
        const water = owner.get("L:Lovis_Fuel_Strainer" + engine + "_Water_Ml", "number");
        const sediment = owner.get("L:Lovis_Fuel_Strainer" + engine + "_Sediment_Ml", "number");
        if (!Number.isFinite(water) || water < 0 || !Number.isFinite(sediment) || sediment < 0)
            throw new Error("invalid_accessory_stress_contamination:" + engine);
        for (const [seconds, active, grace, rate, component] of [
            [this.magnetoHeatSeconds, running && cht > 240, 120, 0.002, "Magneto"],
            [this.fuelPumpRestrictionSeconds, running && (water >= 30 || sediment >= 15), 300, 0.0005, "FuelPump"]
        ]) {
            const previous = seconds[index];
            seconds[index] = active ? previous + dt : 0;
            const excess = Math.max(0, seconds[index] - grace) - Math.max(0, previous - grace);
            if (active && excess > 0)
                this.clampVar("L:Lovis_Wear_" + component + engine + "_Health", -rate * excess, 10, 100);
        }
    }

    updateHydraulicPumpWear(engine, hours) {
        if (![1, 2].includes(engine) || !Number.isFinite(hours) || hours < 0)
            throw new Error("invalid_hydraulic_pump_wear_input");
        if (!hours || this._automaticOwner.get("MOTION SIMULATION", "bool") !== 1) return;
        const owner = this._automaticOwner;
        const fluid = owner.get("L:Lovis_Hyd_Fluid_Pct", "number");
        const flags = owner.get("L:Lovis_Fault_Sys", "number");
        if (!Number.isFinite(fluid) || fluid < 0 || fluid > 100 || !Number.isInteger(flags) || flags < 0)
            throw new Error("invalid_hydraulic_pump_wear_state");
        const health = this.clampVar("L:Lovis_Wear_HydPump" + engine + "_Health",
            -(0.04 + (fluid < 25 ? 18 : 0)) * hours, 10, 100);
        const bit = engine === 1 ? 64 : 128;
        if (health <= 10 && !(flags & bit)) this.triggerExtendedFault(3, engine);
    }

    evaluateWearAndBathtub(dt) {
        let dtHrs = dt / 3600.0;
        let onGround = this._automaticOwner.get("SIM ON GROUND", "bool");
        let iasMph = this._automaticOwner.get("AIRSPEED INDICATED", "mph");
        let vsFpm = this._automaticOwner.get("VERTICAL SPEED", "feet per minute");
        let comb1 = this._automaticOwner.get("GENERAL ENG COMBUSTION:1", "bool");
        let comb2 = this._automaticOwner.get("GENERAL ENG COMBUSTION:2", "bool");
        let oilP1 = this._automaticOwner.get("ENG OIL PRESSURE:1", "psi");
        let oilP2 = this._automaticOwner.get("ENG OIL PRESSURE:2", "psi");
        let rpm1 = this._automaticOwner.get("GENERAL ENG RPM:1", "rpm");
        let rpm2 = this._automaticOwner.get("GENERAL ENG RPM:2", "rpm");
        let mp1 = this._automaticOwner.get("RECIP ENG MANIFOLD PRESSURE:1", "inHg");
        let mp2 = this._automaticOwner.get("RECIP ENG MANIFOLD PRESSURE:2", "inHg");
        let mix1 = this._automaticOwner.get("L:DUCKWORKS_MIXTURE1_SET", "number");
        let mix2 = this._automaticOwner.get("L:DUCKWORKS_MIXTURE2_SET", "number");
        let cowl1 = Math.round(this._automaticOwner.get("L:DC3_lever_cowl_flaps0", "enum"));
        let cowl2 = Math.round(this._automaticOwner.get("L:DC3_lever_cowl_flaps1", "enum"));
        let carbT1 = this._automaticOwner.get("RECIP CARBURETOR TEMPERATURE:1", "Celsius");
        let carbT2 = this._automaticOwner.get("RECIP CARBURETOR TEMPERATURE:2", "Celsius");
        let sc1 = this._automaticOwner.get("L:C47_supercharger_eng1", "bool");
        let sc2 = this._automaticOwner.get("L:C47_supercharger_eng2", "bool");
        let inCloud = this._automaticOwner.get("AMBIENT IN CLOUD", "bool");
        let precip = this._automaticOwner.get("AMBIENT PRECIP STATE", "mask");
        let humidity = this.estimatedHumidity();
        this._automaticOwner.set("L:Lovis_Humidity_Est", "number", humidity);
        let oilT1 = this._automaticOwner.get("ENG OIL TEMPERATURE:1", "Celsius");
        let oilT2 = this._automaticOwner.get("ENG OIL TEMPERATURE:2", "Celsius");
        let cht1 = this._automaticOwner.get("ENG CYLINDER HEAD TEMPERATURE:1", "Celsius");
        let cht2 = this._automaticOwner.get("ENG CYLINDER HEAD TEMPERATURE:2", "Celsius");
        let flapPct = this._automaticOwner.get("TRAILING EDGE FLAPS LEFT PERCENT", "percent");
        let gearPct = Math.max(this._automaticOwner.get("GEAR LEFT POSITION", "percent"),
            this._automaticOwner.get("GEAR RIGHT POSITION", "percent"));
        let brkL = this._automaticOwner.get("BRAKE LEFT POSITION", "percent");
        let brkR = this._automaticOwner.get("BRAKE RIGHT POSITION", "percent");
        let twLock = this._automaticOwner.get("TAILWHEEL LOCK ON:1", "bool");

        let press1 = oilP1 > 20;
        let press2 = oilP2 > 20;
        if (press1) this.clampVar("L:Lovis_Hobbs_Eng1", dtHrs, 0, 999999);
        if (press2) this.clampVar("L:Lovis_Hobbs_Eng2", dtHrs, 0, 999999);
        if (press1 || press2) {
            if (!this.enginesWereRunning) { this.enginesWereRunning = true; this.currentLegHrs = 0.0; }
            this.currentLegHrs += dtHrs;
            this._automaticOwner.set("L:Lovis_Flight_Last", "number", this.currentLegHrs);
     } else if (this.enginesWereRunning) {
         this.enginesWereRunning = false;
         this._automaticOwner.set("L:Lovis_Flight_Last", "number", this.currentLegHrs);
         if (this.currentLegHrs >= 0.05) this.recordLog("FLT +" + this.currentLegHrs.toFixed(1) + "H");
     }

        const readHealth = name => {
            const value = this._automaticOwner.get(name, "number");
            if (!Number.isFinite(value)) throw new Error("Invalid health reading: " + name);
            return value;
        };
        const oilBurnRate = (rpm, health) => {
            if (!Number.isFinite(rpm) || rpm < 0) throw new Error("invalid_oil_burn_rpm");
            const wearFactor = health <= 25 ? 2 : health <= 50 ? 1.5 : 1;
            return Math.max(0.1, 0.5 * Math.pow(rpm / 2050, 2.2)) * wearFactor;
        };
        if (comb1) {
            let h1 = readHealth("L:Lovis_Wear_Eng1_Health");
            const oil = this._automaticOwner.get("L:Lovis_Eng1_Oil_Gal", "number");
            const remaining = this.clampVar("L:Lovis_Eng1_Oil_Gal", -oilBurnRate(rpm1, h1) * dtHrs, 5.0, 29.0);
            this.accountOilMixtureLoss(1, oil, remaining);
        }
        if (comb2) {
            let h2 = readHealth("L:Lovis_Wear_Eng2_Health");
            const oil = this._automaticOwner.get("L:Lovis_Eng2_Oil_Gal", "number");
            const remaining = this.clampVar("L:Lovis_Eng2_Oil_Gal", -oilBurnRate(rpm2, h2) * dtHrs, 5.0, 29.0);
            this.accountOilMixtureLoss(2, oil, remaining);
        }

        if (this.aircraftVariant !== "classic" && this.aircraftVariant !== "retrofit") {
            throw new Error("maintenance_aircraft_variant_unavailable");
        }

        if (!onGround) {
            this.wasAirborne = true;
        } else if (this.wasAirborne) {
            this.wasAirborne = false;
            this.clampVar("L:Lovis_Landing_Cycles", 1, 0, 99999);
            if (vsFpm < -450) {
                this.clampVar("L:Lovis_Wear_Brakes_Health", -8.0, 10, 100);
                this.clampVar("L:Lovis_Wear_Gear_Health", -6.0, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Sys", 16);
                this.logEvent(8, vsFpm, "HARD_LDG_FPM");
            }
        }

        if (onGround && ((iasMph > 52 && (brkL > 35 || brkR > 35)) || (!twLock && iasMph > 29 && (brkL > 20 || brkR > 20)))) {
            let mult = (!twLock) ? 0.40 : 0.25;
            this.clampVar("L:Lovis_Wear_Brakes_Health", -mult * dt, 10, 100);
            if (this._automaticOwner.get("L:Lovis_Wear_Brakes_Health", "number") < 65) { this.addFaultBit("L:Lovis_Fault_Sys", 16); this.logEvent(8, iasMph, "BRK_IAS"); }
        }

        if (!Number.isFinite(flapPct) || !Number.isFinite(iasMph)) throw new Error("Invalid flap overspeed reading");
        const effectiveFlaps = Math.max(0, Math.min(100, flapPct) - 5);
        const flapLoad = Math.min(effectiveFlaps, 25) / 25
            + Math.min(Math.max(effectiveFlaps - 25, 0), 25) / 25 * (24025 / 17424 - 1)
            + Math.min(Math.max(effectiveFlaps - 50, 0), 25) / 25 * (24025 / 13924 - 24025 / 17424)
            + Math.min(Math.max(effectiveFlaps - 75, 0), 25) / 25 * (24025 / 12544 - 24025 / 13924);
        const flapMax = flapLoad > 0 ? 155 / Math.sqrt(flapLoad) : Infinity;
        const previousFlapOverspeed = this.flapOverspeedSeconds;
        this.flapOverspeedSeconds = iasMph > flapMax + 0.000001 ? previousFlapOverspeed + dt : 0;
        const flapDamageSeconds = Math.max(0, this.flapOverspeedSeconds - 5)
            - Math.max(0, previousFlapOverspeed - 5);
        if (flapDamageSeconds > 0) {
            this.clampVar("L:Lovis_Wear_Flap_Health", -(iasMph - flapMax) * 0.01 * flapDamageSeconds, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Sys", 1);
            this.logEvent(1, iasMph, "FLAP_IAS");
        }
        if (gearPct > 5 && iasMph > 160) {
            this.clampVar("L:Lovis_Wear_Gear_Health", -(iasMph - 160) * 0.10 * dt, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Sys", 2);
            this.logEvent(2, iasMph, "GEAR_IAS");
        }

        this.updatePropOverspeedWear(1, rpm1, dt);
        this.updatePropOverspeedWear(2, rpm2, dt);

        let visibleMoist = inCloud || (precip & (4 | 8)) !== 0;
        this.updateHighChtExposure(1, comb1, cht1, dt);
        this.updateHighChtExposure(2, comb2, cht2, dt);
        this.updateHotShutdownWear(1, comb1, onGround, rpm1, cht1);
        this.updateHotShutdownWear(2, comb2, onGround, rpm2, cht2);
        this.updateEngineTemperatureWear(1, comb1, oilT1, carbT1, mp1, dt);
        this.updateEngineTemperatureWear(2, comb2, oilT2, carbT2, mp2, dt);
        this.updateTakeoffPowerWear(1, comb1, sc1, mp1, dt);
        this.updateTakeoffPowerWear(2, comb2, sc2, mp2, dt);
        this.updateLowOilPressureWear(1, comb1, rpm1, oilP1, dt);
        this.updateLowOilPressureWear(2, comb2, rpm2, oilP2, dt);
        this.updateOilDilutionWear(1, comb1, oilT1, dt);
        this.updateOilDilutionWear(2, comb2, oilT2, dt);
        this.updateColdTakeoffWear(1, comb1, onGround, iasMph, rpm1, oilT1, mp1, dt);
        this.updateColdTakeoffWear(2, comb2, onGround, iasMph, rpm2, oilT2, mp2, dt);
        this.updateLeanHighPowerWear(1, comb1, rpm1, mix1, mp1, dt);
        this.updateLeanHighPowerWear(2, comb2, rpm2, mix2, mp2, dt);
        this.updateRichIdleFouling(1, comb1, onGround, rpm1, mix1, cht1, dt);
        this.updateRichIdleFouling(2, comb2, onGround, rpm2, mix2, cht2, dt);
        this.updateGroundPlugCleanout(1, comb1, onGround, rpm1, mix1, mp1, cht1, oilT1, dt);
        this.updateGroundPlugCleanout(2, comb2, onGround, rpm2, mix2, mp2, cht2, oilT2, dt);
        this.updateEngineWearFailure(1, comb1, mp1, dt);
        this.updateEngineWearFailure(2, comb2, mp2, dt);
        this.updateAccessoryStress(1, comb1, cht1, dt);
        this.updateAccessoryStress(2, comb2, cht2, dt);
        if (comb1) {
            this.clampVar("L:Lovis_Wear_Eng1_Health", -0.08 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Gen1_Health", -0.10 * dtHrs, 10, 100);
            this.updateGeneratorWearFailure(1, true);
            this.updateAccessoryWear(1, dtHrs);
            this.updateHydraulicPumpWear(1, dtHrs);
            this.clampVar("L:Lovis_Wear_Vac_Health", -0.12 * dtHrs, 10, 100);
            this.updateCarbIce("L:Lovis_Carb_Ice_1", carbT1, mp1, visibleMoist, humidity, dt);

            if ((mp1 > 35 && oilT1 < 40) || (rpm1 > 2450 && mp1 < 15 && !onGround) || cht1 > 260) {
                let h1 = this.clampVar("L:Lovis_Wear_Eng1_Health", -((cht1 > 260) ? 0.25 : 0.04) * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng1", (cht1 > 260) ? 4 : 2);
                this.logEvent((cht1 > 260) ? 5 : 4, (cht1 > 260) ? cht1 : mp1, (cht1 > 260) ? "CHT1" : "ENG1_ABUSE");
                if (h1 <= 15 && cht1 > 260) { this._automaticOwner.set("L:Lovis_Fire_Eng1", "bool", 1); this.addFaultBit("L:Lovis_Fault_Eng1", 16); }
            }
            if (this.lastCht1 !== null && !onGround && cowl1 === 3 && iasMph > 155 && mp1 < 18.0) {
                let dropPerMin1 = ((this.lastCht1 - cht1) / dt) * 60.0;
                if (dropPerMin1 > 15.0) {
                    this.clampVar("L:Lovis_Wear_Eng1_Health", -0.03 * dt, 10, 100);
                    this.addFaultBit("L:Lovis_Fault_Eng1", 4);
                    this.logEvent(5, dropPerMin1, "ENG1_SHOCK_COOL");
                }
            }
            this.lastCht1 = cht1;
        }
        if (comb2) {
            this.clampVar("L:Lovis_Wear_Eng2_Health", -0.08 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Gen2_Health", -0.10 * dtHrs, 10, 100);
            this.updateGeneratorWearFailure(2, true);
            this.updateAccessoryWear(2, dtHrs);
            this.updateHydraulicPumpWear(2, dtHrs);
            this.updateCarbIce("L:Lovis_Carb_Ice_2", carbT2, mp2, visibleMoist, humidity, dt);

            if ((mp2 > 35 && oilT2 < 40) || (rpm2 > 2450 && mp2 < 15 && !onGround) || cht2 > 260) {
                let h2 = this.clampVar("L:Lovis_Wear_Eng2_Health", -((cht2 > 260) ? 0.25 : 0.04) * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng2", (cht2 > 260) ? 4 : 2);
                this.logEvent((cht2 > 260) ? 5 : 4, (cht2 > 260) ? cht2 : mp2, (cht2 > 260) ? "CHT2" : "ENG2_ABUSE");
                if (h2 <= 15 && cht2 > 260) { this._automaticOwner.set("L:Lovis_Fire_Eng2", "bool", 1); this.addFaultBit("L:Lovis_Fault_Eng2", 16); }
            }
            if (this.lastCht2 !== null && !onGround && cowl2 === 3 && iasMph > 155 && mp2 < 18.0) {
                let dropPerMin2 = ((this.lastCht2 - cht2) / dt) * 60.0;
                if (dropPerMin2 > 15.0) {
                    this.clampVar("L:Lovis_Wear_Eng2_Health", -0.03 * dt, 10, 100);
                    this.addFaultBit("L:Lovis_Fault_Eng2", 4);
                    this.logEvent(5, dropPerMin2, "ENG2_SHOCK_COOL");
                }
            }
            this.lastCht2 = cht2;
        }
        if (comb1 || comb2) {
            if (this._automaticOwner.get("MOTION SIMULATION", "bool") === 1)
                this.clampVar("L:Lovis_Airframe_Operating_Hours", dtHrs, 0, 999999999);
            for (const name of ["Hours_Since_Insp", "Hours_Since_50Hr_Insp", "Hours_Since_100Hr_Insp"])
                this.clampVar("L:Lovis_" + name, dtHrs, 0, 999999);
            this.updateHydraulicWear(true, dt);
            if (comb1 && readHealth("L:Lovis_Wear_Vac_Health") <= 10 &&
                !this._automaticOwner.get("L:Lovis_Fail_Vac", "bool")) {
                this._automaticOwner.set("L:Lovis_Fail_Vac", "bool", 1);
                this.addFaultBit("L:Lovis_Fault_Sys", 8);
                this.recordLog("VACUUM PUMP WEAR FAILURE");
            }
        }
        this.updateColdWeather(dt, {
            onGround, comb: [comb1, comb2], mp: [mp1, mp2], oilT: [oilT1, oilT2], cht: [cht1, cht2],
            carbT: [carbT1, carbT2], visibleMoist, precip, humidity
        });
    }

    triggerExtendedFault(kind, engine, magneto) {
        const label = ["GOVERNOR RUNAWAY", "MAGNETO", "FUEL LEAK", "HYD PUMP", "ELEC FIRE"][kind];
        if (kind === 0) this.addFaultBit("L:Lovis_Fault_Eng" + engine, 128);
        else if (kind === 1) this.addFaultBit("L:Lovis_Fault_Eng" + engine, magneto);
        else if (kind === 2) this.addFaultBit("L:Lovis_Fault_Eng" + engine, 2048);
        else if (kind === 3) this.addFaultBit("L:Lovis_Fault_Sys", engine === 1 ? 64 : 128);
        else if (kind === 4) {
            if (!this.elecFire) this.elecFire = { seconds: 0, deadSeconds: 0, damaged: false };
            this.recordLog("ELEC FIRE: SMOKE / FUMES; DE-ENERGIZE MAIN DC BUS");
            return;
        } else throw new Error("invalid_extended_fault:" + kind);
        this.recordLog("FAULT " + (kind === 3 ? (engine === 1 ? "L " : "R ") : "ENG" + engine + " ") + label +
            (kind === 1 ? (magneto === 256 ? " LEFT" : " RIGHT") : ""));
    }

    updateColdWeather(dt, s) {
        const owner = this._automaticOwner;
        const read = (name, unit, min = -Infinity, max = Infinity) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_cold_weather_input:" + name);
            return value;
        };
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_cold_weather_delta");
        const ambient = read("AMBIENT TEMPERATURE", "Celsius", -100, 80);
        const running = s.comb.map(value => value ? 1 : 0);
        const anyRunning = running[0] || running[1];
        const ground = s.onGround ? 1 : 0;
        const wet = (s.precip & (4 | 8)) !== 0;
        const soak = Math.max(0, Math.min(1, (-12 - ambient) / 18));
        // Assumption: a cold, stationary first load represents an aircraft parked outside overnight.
        if (!this.coldWeather) {
            const parked = ground && !anyRunning;
            this.coldWeather = {
                congeal: running.map(on => on ? 0 : 70 * soak),
                intake: [0, 0], fuel: [0, 0], contamination: [false, false],
                lowCht: [0, 0], lowChtLogged: [false, false],
                frost: parked && ambient <= 0 && s.humidity >= 80 ? (wet ? 60 : 30) : 0,
                battery: ambient, frozenSeconds: 0, wasGround: ground,
                seeding: parked, seedSeconds: 0, steadyRef: ambient, steadySeconds: 0, holdover: 0
            };
        }
        const cw = this.coldWeather;
        // MSFS weather can keep settling for several minutes after load, so the overnight soak follows it
        // while the aircraft stays parked with both engines stopped.
        if (cw.seeding) {
            cw.seedSeconds += dt;
            if (!ground || anyRunning || cw.seedSeconds > 600) cw.seeding = false;
            else {
                cw.congeal = cw.congeal.map(value => Math.max(value, 70 * soak));
                if (ambient <= 0 && s.humidity >= 80) cw.frost = Math.max(cw.frost, wet ? 60 : 30);
                cw.battery = Math.min(cw.battery, ambient);
                // Native oil and CHT otherwise take 5-10 minutes to cool from the load-time ambient.
                if (!this.preheat && !this.preheatRetained) {
                    for (const i of [0, 1]) {
                        for (const [name, value] of [["GENERAL ENG OIL TEMPERATURE:", s.oilT[i]],
                            ["RECIP ENG CYLINDER HEAD TEMPERATURE:", s.cht[i]]]) {
                            if (Number.isFinite(value) && value > ambient + 0.5)
                                Promise.resolve(SimVar.SetSimVarValue(name + (i + 1), "celsius", ambient))
                                    .catch(error => console.error("LoVis cold-soak temperature write failed", error));
                        }
                    }
                }
                if (Math.abs(ambient - cw.steadyRef) > 0.2) { cw.steadyRef = ambient; cw.steadySeconds = 0; }
                else cw.steadySeconds += dt;
            }
        }
        owner.set("L:Lovis_ColdSoak_Status", "number", !cw.seeding ? 0 : cw.steadySeconds >= 60 ? 2 : 1);
        const clamp = value => Math.max(0, Math.min(100, value));
        const minutes = dt / 60;
        for (const i of [0, 1]) {
            const id = i + 1;
            let congeal = cw.congeal[i];
            // Assumption: warm oil through the cooler stops congealing and slowly thaws it; only cold oil
            // (below 40 C) at idle lets the core keep congealing.
            if (ambient > -5) congeal -= 4 * minutes;
            else if (running[i] && (s.mp[i] >= 26 || s.oilT[i] >= 75)) congeal -= 2 * minutes;
            else if (running[i] && s.oilT[i] >= 60) congeal -= 0.5 * minutes;
            else if (ambient <= -12 && (!running[i] || s.oilT[i] < 40))
                congeal += (running[i] ? 4 * (0.3 + 0.7 * soak) : 1) * minutes;
            cw.congeal[i] = clamp(congeal);

            let intake = cw.intake[i];
            if (ambient > 2) intake -= 1 * dt;
            if (s.carbT[i] > 5) intake -= 2 * Math.min(1, (s.carbT[i] - 5) / 15) * dt;
            else if (running[i] && s.visibleMoist && ambient >= -15 && ambient <= 0)
                intake += (wet ? 0.35 : 0.2) * dt;
            cw.intake[i] = clamp(intake);

            const water = read("L:Lovis_Fuel_Strainer" + id + "_Water_Ml", "number", 0, 10000);
            const sediment = read("L:Lovis_Fuel_Strainer" + id + "_Sediment_Ml", "number", 0, 10000);
            const limit = Math.min(100, water / 25 * 100);
            let fuel = Math.min(cw.fuel[i], limit);
            if (ambient < 0 && running[i]) fuel = Math.min(limit, fuel + 1 * minutes);
            else if (ambient > 2) fuel -= 2 * minutes;
            cw.fuel[i] = clamp(fuel);

            const intakeFactor = cw.intake[i] > 20 ? Math.max(0.76, 1 - 0.003 * (cw.intake[i] - 20)) : 1;
            const fuelFactor = cw.fuel[i] > 20 ? Math.max(0.52, 1 - 0.006 * (cw.fuel[i] - 20)) : 1;
            const contaminationFactor = Math.max(0.5, 1 -
                Math.max(0, water - 10) / 80 - Math.max(0, sediment - 5) / 50);
            const contaminated = running[i] && contaminationFactor < 1;
            if (contaminated && !cw.contamination[i])
                this.recordLog("ENG" + id + " FUEL SUPPLY RESTRICTION; STRAINER CONTAMINATION");
            cw.contamination[i] = contaminated;

            const lowChtExposure = !ground && running[i] && s.cht[i] < 120 && s.mp[i] < 20;
            const previousLowCht = cw.lowCht[i];
            cw.lowCht[i] = lowChtExposure ? previousLowCht + dt : 0;
            if (!lowChtExposure) cw.lowChtLogged[i] = false;
            const lowChtExcess = Math.max(0, cw.lowCht[i] - 300) - Math.max(0, previousLowCht - 300);
            if (lowChtExposure && lowChtExcess > 0) {
                const foul = this.clampVar("L:Lovis_Plug_Foul_" + id, 0.005 * lowChtExcess * this.wearMultiplier("Engines"), 0, 100);
                if (foul > 25) this.addFaultBit("L:Lovis_Fault_Eng" + id, 64);
                if (!cw.lowChtLogged[i]) {
                    cw.lowChtLogged[i] = true;
                    this.recordLog("ENG" + id + " LOW CHT DESCENT " + Math.round(s.cht[i]) + "C: PLUG FOULING");
                }
            }
            for (const [name, value] of [["Oil_Congeal", cw.congeal[i]], ["Intake_Ice", cw.intake[i]],
                ["Fuel_Ice", cw.fuel[i]], ["Contamination_Factor", contaminationFactor],
                ["Power_Factor", intakeFactor * fuelFactor * contaminationFactor], ["LowCht_Seconds", cw.lowCht[i]]])
                owner.set("L:Lovis_Eng" + id + "_" + name, "number", value);
        }

        // Assumption: de-icing at line service protects the airframe for 30 minutes before frost or
        // snow can build again.
        if (cw.holdover > 0) cw.holdover = Math.max(0, cw.holdover - dt);
        else if (ground && ambient <= 0 && s.humidity >= 80) cw.frost += 20 / 3600 * dt * (wet ? 6 : 1);
        if (ambient > 2) cw.frost -= 60 / 3600 * dt;
        cw.frost = clamp(cw.frost);
        if (cw.wasGround && !ground && cw.frost >= 20)
            this.recordLog("TAKEOFF WITH AIRFRAME FROST " + Math.round(cw.frost) + "%; NOT REMOVED");
        cw.wasGround = ground;
        owner.set("L:Lovis_Airframe_Frost", "number", cw.frost);
        owner.set("L:Lovis_Frost_Holdover_Sec", "number", cw.holdover || 0);

        // Assumption: the battery compartment lags ambient by about an hour and gains 10 C from engine heat.
        const charge = read("L:Lovis_Battery_Charge_Pct", "number", 0, 100);
        cw.battery += (ambient + (anyRunning ? 10 : 0) - cw.battery) * Math.min(1, dt / 3600);
        const points = [[0, -7], [25, -15], [50, -24], [75, -35], [100, -57]];
        let freezePoint = -57;
        for (let k = 1; k < points.length; k++) {
            if (charge <= points[k][0]) {
                const [c0, t0] = points[k - 1], [c1, t1] = points[k];
                freezePoint = t0 + (t1 - t0) * (charge - c0) / (c1 - c0);
                break;
            }
        }
        const sysFlags = Math.round(read("L:Lovis_Fault_Sys", "number", 0));
        if (!(sysFlags & 32) && cw.battery < freezePoint) {
            cw.frozenSeconds += dt;
            if (cw.frozenSeconds >= 1800) {
                this.addFaultBit("L:Lovis_Fault_Sys", 32);
                this.clampVar("L:Lovis_Battery_Electrolyte_Pct", -30, 0, 100);
                this.recordLog("SHIP BATTERY FROZEN " + cw.battery.toFixed(0) + "C AT " + charge.toFixed(0) +
                    "% CHARGE; CASE DAMAGE; REPLACE");
                cw.frozenSeconds = 0;
            }
        } else cw.frozenSeconds = 0;
        owner.set("L:Lovis_Ship_Battery_Temp_C", "number", cw.battery);
        owner.set("L:Lovis_Ship_Battery_Freeze_C", "number", freezePoint);
    }

    publishFaultFlags() {
        const owner = this._automaticOwner;
        const flags = name => {
            const value = owner.get("L:Lovis_Fault_" + name, "number");
            if (!Number.isInteger(value) || value < 0 || value > 0x7fffffff)
                throw new Error("invalid_fault_model_flags:" + name);
            return value;
        };
        const sys = flags("Sys");
        for (const id of [1, 2]) {
            const eng = flags("Eng" + id);
            owner.set("L:Lovis_Eng" + id + "_Mag_Fault", "number", ((eng & 256) ? 1 : 0) | ((eng & 512) ? 2 : 0));
            owner.set("L:Lovis_Eng" + id + "_Governor_Runaway", "number", (eng & 128) ? 1 : 0);
            owner.set("L:Lovis_Eng" + id + "_Fuel_Leak", "number", (eng & 2048) ? 1 : 0);
            owner.set("L:Lovis_Hyd_Pump" + id + "_Failed", "number", (sys & (id === 1 ? 64 : 128)) ? 1 : 0);
        }
        owner.set("L:Lovis_Ship_Battery_Frozen", "number", (sys & 32) ? 1 : 0);
        owner.set("L:Lovis_Elec_Fire", "number", this.elecFire ? 1 : 0);
    }

    updateFaultModels(dt, ground, speed, brakes) {
        const owner = this._automaticOwner;
        const ambient = owner.get("AMBIENT TEMPERATURE", "Celsius");
        if (!Number.isFinite(ambient)) throw new Error("invalid_brake_ambient");
        if (!this.brakeThermal) this.brakeThermal = { temp: [ambient, ambient], fade: [false, false] };
        const bt = this.brakeThermal;
        // Assumption: heat input scales with brake pressure and wheel speed; drums cool with a 10 minute time constant.
        const tau = ground ? 600 : 300;
        ["L", "R"].forEach((side, i) => {
            const heat = ground ? 0.006 * brakes[i] * speed : 0;
            bt.temp[i] += (heat - (bt.temp[i] - ambient) / tau) * dt;
            bt.temp[i] = Math.max(ambient, Math.min(900, bt.temp[i]));
            if (!bt.fade[i] && bt.temp[i] > 450) {
                bt.fade[i] = true;
                this.recordLog("BRAKE " + side + " FADE " + Math.round(bt.temp[i]) + "C");
            } else if (bt.fade[i] && bt.temp[i] < 250) bt.fade[i] = false;
            owner.set("L:Lovis_Brake" + side + "_Temp_C", "number", bt.temp[i]);
            owner.set("L:Lovis_Brake" + side + "_Fade", "number", bt.fade[i] ? 1 : 0);
            const health = owner.get("L:Lovis_Wear_Brakes_Health", "number");
            const failed = owner.get("L:Lovis_Fail_Brake" + side, "bool");
            if (!Number.isFinite(health) || health < 0 || health > 100 || ![0, 1].includes(failed))
                throw new Error("invalid_brake_wear_failure_input:" + side);
            if (ground && brakes[i] > 0 && bt.fade[i] && health <= 10 && !failed) {
                owner.set("L:Lovis_Fail_Brake" + side, "bool", 1);
                this.addFaultBit("L:Lovis_Fault_Sys", 16);
                this.recordLog("BRAKE " + side + " WEAR FAILURE; CONDITION " + health.toFixed(1) + "%");
            }
        });

        const sys = owner.get("L:Lovis_Fault_Sys", "number");
        const ship = owner.get("ELECTRICAL MASTER BATTERY:Main_Battery", "bool");
        const load = owner.get("ELECTRICAL BATTERY LOAD:Main_Battery", "amperes");
        if (!Number.isInteger(sys) || sys < 0 || ![0, 1].includes(ship) || !Number.isFinite(load))
            throw new Error("invalid_frozen_battery_load");
        if ((sys & 32) && ship && load > 100) {
            const previous = this.frozenBatteryLoadDamage;
            this.frozenBatteryLoadDamage += dt * this.wearMultiplier("Electrical");
            if (previous < 30 && this.frozenBatteryLoadDamage >= 30) {
                this.addFaultBit("L:Lovis_Fault_Sys", 256);
                this.recordLog("FROZEN SHIP BATTERY UNDER HEAVY LOAD; WIRING DAMAGE");
                if (!this.readFailureEffectsBit("FailureEffects_Disabled") &&
                    this.readFailureEffectsBit("FaultEffects_Electrical_Enabled")) {
                    this.triggerExtendedFault(4);
                    this.elecFire.damaged = true;
                }
            }
        } else {
            this.frozenBatteryLoadDamage = 0;
        }

        if (this.elecFire) {
            const fire = this.elecFire;
            const volts = owner.get("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts");
            if (!Number.isFinite(volts)) throw new Error("invalid_elec_fire_bus");
            fire.seconds += dt;
            fire.deadSeconds = volts < 1 ? fire.deadSeconds + dt : 0;
            if (!fire.damaged && fire.seconds >= 120) {
                fire.damaged = true;
                this.addFaultBit("L:Lovis_Fault_Sys", 256);
                this.recordLog("ELEC FIRE: WIRING DAMAGE AFTER " + Math.round(fire.seconds) + "S");
            }
            if (fire.deadSeconds >= 10) {
                this.recordLog("ELEC FIRE: OUT AFTER BUS DE-ENERGIZED " + Math.round(fire.seconds) + "S");
                this.elecFire = null;
            }
        }
        this.publishFaultFlags();
    }

    updateCrewOxygen(dt) {
        const owner = this._automaticOwner;
        const fitted = this.airframe === "C-47";
        const motion = owner.get("MOTION SIMULATION", "bool");
        if (motion !== 0 && motion !== 1) throw new Error("invalid_oxygen_motion");
        const time = owner.get("E:SIMULATION TIME", "seconds");
        const altitude = owner.get("PRESSURE ALTITUDE", "feet");
        if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(time) || !Number.isFinite(altitude))
            throw new Error("invalid_oxygen_inputs");
        const step = motion ? dt : 0;
        let troops = owner.get("L:Lovis_Oxy_Troops", "number");
        troops = fitted && Number.isFinite(troops) ? Math.max(0, Math.min(28, Math.round(troops))) : 0;
        const maskFlow = 821.18855232 / 285 * 22000 / 12000;
        const dilution = Math.min(22000, Math.max(0, altitude - 8000)) / 22000;
        for (const id of [1, 2]) {
            const prefix = "L:Lovis_Oxy" + id + "_";
            const capacity = 821.18855232 * (id === 1 ? 1 : 4);
            let remaining = owner.get(prefix + "Usable_L", "number");
            if (!Number.isFinite(remaining) || remaining < 0 || remaining > capacity)
                throw new Error("invalid_oxygen_quantity:" + id);
            const bit = name => {
                const value = owner.get(prefix + name, "bool");
                if (value !== 0 && value !== 1) throw new Error("invalid_oxygen_control:" + id + ":" + name);
                return value === 1;
            };
            const valve = bit("Valve"), mask = bit("Mask"), autoMix = bit("AutoMix"), emergency = bit("Emergency");
            let flow = 0;
            if (fitted && remaining > 0 && valve) {
                if (emergency) flow = 6;
                else if (mask) {
                    flow = maskFlow;
                    if (autoMix) flow *= dilution;
                }
            }
            // Assumption: troop masks draw from the large bank 2 through automatic diluter-demand regulators.
            let troopFlow = id === 2 && fitted && remaining > 0 && valve ? troops * maskFlow * dilution : 0;
            const demand = flow + troopFlow;
            if (step > 0 && demand > remaining * 60 / step) {
                const scale = remaining * 60 / step / demand;
                flow *= scale;
                troopFlow *= scale;
            }
            remaining = Math.max(0, remaining - (flow + troopFlow) * step / 60);
            owner.set(prefix + "Usable_L", "number", remaining);
            if (id === 2) {
                owner.set("L:Lovis_Oxy_Troop_Flow_Lpm", "number", troopFlow);
                owner.set("L:Lovis_Oxy_Troops_Supplied", "number", troopFlow > 0 ? troops : 0);
            }
            const available = fitted && remaining > 0 && valve && mask;
            const pressure = fitted ? 50 + remaining / capacity * 350 : 0;
            for (const [name, value] of [
                ["Flow_Lpm", flow], ["Available", +available],
                ["Breathing", +(flow > 0 && available && (emergency || time % 5 < 1.5))],
                ["Quantity_Pct", fitted ? remaining / capacity * 100 : 0],
                ["Pressure_Psi", pressure], ["LowSupply", +(fitted && pressure < 100)],
                ["Line_Psi", valve ? pressure : 0]
            ]) owner.set(prefix + name, "number", value);
        }
    }

    updateDeiceBootMaintenance(dt) {
        const owner = this._automaticOwner;
        const health = owner.get("L:Lovis_Wear_Boots_Health", "number");
        const hours = owner.get("L:Lovis_Boots_Operating_Hours", "number");
        const selected = owner.get("STRUCTURAL DEICE SWITCH", "bool");
        const motion = owner.get("MOTION SIMULATION", "bool");
        const rpm1 = owner.get("GENERAL ENG RPM:1", "rpm"), rpm2 = owner.get("GENERAL ENG RPM:2", "rpm");
        // Native RPM can dip slightly below zero while a failed start spins down; only magnitude matters here.
        if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(health) || health < 0 || health > 100 ||
            !Number.isFinite(hours) || hours < 0 || (selected !== 0 && selected !== 1) ||
            (motion !== 0 && motion !== 1) || !Number.isFinite(rpm1) ||
            !Number.isFinite(rpm2)) throw new Error("invalid_deice_boot_maintenance_input");
        const elapsed = selected && motion && Math.max(rpm1, rpm2) > 600 ? dt / 3600 : 0;
        if (elapsed === 0) return;
        owner.set("L:Lovis_Boots_Operating_Hours", "number", hours + elapsed);
        owner.set("L:Lovis_Wear_Boots_Health", "number",
            Math.max(0, health - elapsed * 0.5 * this.wearMultiplier("Deice")));
    }

    updateTireFailures(dt, controlsReady) {
        if (!Number.isFinite(dt) || dt < 0 || dt > 2 || typeof controlsReady !== "boolean")
            throw new Error("invalid_tire_failure_frame");
        const owner = this._automaticOwner, state = this.tireDamage;
        const read = (name, unit = "number", min = 0, max = Infinity) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_tire_failure_input:" + name);
            return value;
        };
        const bit = name => {
            const value = read(name, "bool", 0, 1);
            if (value !== 0 && value !== 1) throw new Error("invalid_tire_failure_bit:" + name);
            return value;
        };
        const sides = ["Left", "Right", "Tail"], nominal = [57.5, 57.5, 47.5];
        const pressure = sides.map(side => read("L:Lovis_Tire_" + side + "_Psi", "number", 0, 120));
        const health = sides.map(side => read("L:Lovis_Tire_" + side + "_Health", "number", 0, 100));
        const enabled = bit("L:Lovis_FaultEffects_Tires_Enabled") === 1 &&
            bit("L:Lovis_FailureEffects_Disabled") === 0 && bit("L:Lovis_FailureEffects_Freeze") === 0;
        const moving = controlsReady && dt > 0 && bit("MOTION SIMULATION") === 1 && bit("IS SLEW ACTIVE") === 0;
        const ground = moving ? bit("SIM ON GROUND") : 0;
        const speed = moving ? read("GROUND VELOCITY", "knots") : 0;
        const compression = moving ? [1, 2, 0].map(index =>
            read("CONTACT POINT COMPRESSION:" + index, "percent over 100", 0, 1)) : [0, 0, 0];
        const burst = (index, cause) => {
            if (pressure[index] === 0 && health[index] === 0) return;
            pressure[index] = 0; health[index] = 0;
            owner.set("L:Lovis_Tire_" + sides[index] + "_Psi", "number", 0);
            owner.set("L:Lovis_Tire_" + sides[index] + "_Health", "number", 0);
            state.blowTimers[index] = enabled ? 0.45 : 0;
            this.recordLog(sides[index].toUpperCase() + " TIRE BLOWN: " + cause +
                (enabled ? "; REPLACE TIRE" : "; TRACK ONLY; REPLACE TIRE"), true);
        };
        if (!moving) {
            state.airborneSeconds = 0; state.armed = false; state.sink = 0;
            state.blowTimers.fill(0);
        } else {
            state.blowTimers = state.blowTimers.map(value => Math.max(0, value - dt));
            if (!ground) {
                state.airborneSeconds += dt;
                state.armed = state.airborneSeconds >= 0.5;
                state.sink = Math.max(0, -read("VERTICAL SPEED", "feet per minute", -20000, 20000));
            } else {
                if (state.armed && Math.max(compression[0], compression[1]) > 0.05) {
                    state.impact = state.sink;
                    const severity = Math.max(0, (state.sink - 450) / 600);
                    for (const [index, side] of sides.entries()) {
                        if (!this.wearEnabled()) break;
                        if (compression[index] <= 0.05 || !severity || !pressure[index]) continue;
                        const load = Math.min(1, compression[index] / 0.5) * (index === 2 ? 0.6 : 1);
                        const worn = 1 - health[index] / 100;
                        const soft = Math.max(0, 1 - pressure[index] / nominal[index]);
                        const risk = severity * load * (0.65 + 1.1 * worn + 0.8 * soft);
                        const after = Math.max(0, health[index] -
                            Math.min(40, severity * load * (4 + 8 * worn) * this.wearMultiplier("Tires")));
                        if (risk >= 1 || after === 0) burst(index, "HARD TOUCHDOWN " + state.sink.toFixed(0) + " FPM");
                        else {
                            health[index] = after;
                            owner.set("L:Lovis_Tire_" + side + "_Health", "number", after);
                        }
                    }
                    state.armed = false; state.airborneSeconds = 0;
                } else if (!state.armed) state.airborneSeconds = 0;
                if (this.wearEnabled() && speed >= 3) for (const index of [0, 1, 2])
                    if (compression[index] > 0.05 && health[index] === 0 && pressure[index] > 0)
                        burst(index, "EXHAUSTED TREAD WHILE ROLLING");
            }
        }
        const testCommand = "L:Lovis_Cmd_Test_Left_Tire_Blow";
        const testRequest = owner.get(testCommand, "number");
        if (testRequest !== 0) {
            owner.set(testCommand, "number", 0);
            const receipt = owner.get("L:Lovis_Test_Left_Tire_Blow_Receipt", "number");
            if (!Number.isSafeInteger(receipt) || receipt < 0 || receipt >= Number.MAX_SAFE_INTEGER)
                throw new Error("invalid_tire_test_receipt");
            let status = -1;
            if (testRequest === 1 && moving && enabled && this.wearEnabled() && this.parkedServiceReady() &&
                bit("IS SLEW ACTIVE") === 0) {
                if (pressure[0] === 0 && health[0] === 0) status = 2;
                else {
                    burst(0, "GROUND TEST");
                    status = 1;
                }
            }
            owner.set("L:Lovis_Test_Left_Tire_Blow_Status", "number", status);
            owner.set("L:Lovis_Test_Left_Tire_Blow_Receipt", "number", receipt + 1);
        }
        const flat = pressure.map((value, index) => value <= nominal[index] * 0.1);
        const rolling = flat.map((value, index) => enabled && moving && ground === 1 &&
            speed > 0.5 && compression[index] > 0.05 && value);
        for (const [index, side] of sides.entries()) {
            owner.set("L:Lovis_Tire_" + side + "_Status", "number", flat[index] ? health[index] === 0 ? 2 : 1 : 0);
            owner.set("L:Lovis_Tire_" + side + "_Flat_Active", "number", +(controlsReady && enabled && flat[index]));
            owner.set("L:Lovis_Tire_" + side + "_Flat_Roll_Active", "number", +rolling[index]);
            owner.set("L:Lovis_Tire_" + side + "_Blow_Pulse", "number", +(enabled && state.blowTimers[index] > 0));
        }
        const direction = +rolling[1] - +rolling[0];
        const request = dt <= 0.2 && speed > 1 && speed < 80 ?
            direction * Math.min(1, speed / 10) * dt * (0.6 * Math.PI / 180) : 0;
        state.pullRequested = state.pullRequested || request !== 0;
        owner.set("L:Lovis_Tire_Landing_Impact_Fpm", "number", state.impact);
        owner.set("L:Lovis_Tire_Pull_Request", "number", request);
    }

    updateTailwheelShimmy(dt, controlsReady) {
        const owner = this._automaticOwner;
        if (!Number.isFinite(dt) || dt < 0 || dt > 2 || typeof controlsReady !== "boolean")
            throw new Error("invalid_tailwheel_shimmy_frame");
        const read = (name, unit, min, max) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_tailwheel_shimmy_input:" + name);
            return value;
        };
        const bit = name => {
            const value = read(name, "bool", 0, 1);
            if (value !== 0 && value !== 1) throw new Error("invalid_tailwheel_shimmy_bit:" + name);
            return value;
        };
        let status = 0, target = 0;
        if (controlsReady && this.aircraftVariant === "classic") {
            if (!dt || !bit("MOTION SIMULATION")) status = 1;
            else if (!bit("SIM ON GROUND") || bit("IS SLEW ACTIVE") ||
                read("CONTACT POINT COMPRESSION:0", "percent over 100", 0, 1) <= 0.05) status = 2;
            else if (bit("TAILWHEEL LOCK ON")) status = 3;
            else if (bit("L:Lovis_Tire_Tail_Flat_Active")) status = 7;
            else {
                const speed = read("GROUND VELOCITY", "knots", 0, Infinity);
                const health = read("L:Lovis_Tire_Tail_Health", "number", 0, 100);
                const pressure = read("L:Lovis_Tire_Tail_Psi", "number", 0, 120);
                // Tire condition is a proxy for shimmy risk, not a modeled caster/damper fault.
                const condition = Math.min(1, Math.max(0, (75 - health) / 75, (45 - pressure) / 30));
                target = Math.min(1, Math.max(0, (speed - 5) / 10)) * condition * 100;
                status = speed <= 5 ? 4 : 5;
                this.tailwheelShimmy.intensity += (target - this.tailwheelShimmy.intensity) *
                    (1 - Math.exp(-dt / (target > this.tailwheelShimmy.intensity ? 0.5 : 0.3)));
                this.tailwheelShimmy.phase = (this.tailwheelShimmy.phase + dt * 6) % 1;
                if (speed > 5 && this.tailwheelShimmy.intensity >= 1) status = 6;
            }
        }
        if (status !== 5 && status !== 6) {
            this.tailwheelShimmy.intensity = 0;
            this.tailwheelShimmy.phase = 0;
        }
        const active = status === 6;
        for (const [name, value] of [
            ["Intensity", active ? this.tailwheelShimmy.intensity : 0],
            ["Active", +active], ["Pulse", +(active && this.tailwheelShimmy.phase < 0.5)],
            ["Status", status]
        ]) owner.set("L:Lovis_Tailwheel_Shimmy_" + name, "number", value);
        const enabled=read("L:Lovis_Tailwheel_Shimmy_Physical_Enabled","number",0,1);
        if(enabled!==0&&enabled!==1)throw new Error("invalid_tailwheel_shimmy_physical_setting");
        this.tailwheelShimmy.physicalRequested=this.tailwheelShimmy.physicalRequested||enabled===1;
        owner.set("L:Lovis_Tailwheel_Shimmy_Yaw_Request","number",0);
    }

    updateGyroWear(dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_gyro_wear_delta");
        const owner = this._automaticOwner;
        const read = (name, unit = "number", min = 0, max = Infinity) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_gyro_wear_input:" + name);
            return value;
        };
        read("L:Lovis_Wear_Gyro_Health", "number", 0, 100);
        const classic = this.aircraftVariant === "classic";
        const frozen = this.readFailureEffectsBit("FailureEffects_Freeze");
        const enabled = classic && !frozen && !this.readFailureEffectsBit("FailureEffects_Disabled") &&
            this.readFailureEffectsBit("FaultEffects_Vacuum_Enabled");
        const publish = () => {
            owner.set("L:Lovis_Gyro_Wear", "number",
                100 - read("L:Lovis_Wear_Gyro_Health", "number", 0, 100));
            owner.set("L:Lovis_Gyro_Seized", "bool",
                (read("L:Lovis_Fault_Sys", "number", 0, 0x7fffffff) & 4096) !== 0 ? 1 : 0);
            owner.set("L:Lovis_Gyro_Effects_Enabled", "bool", enabled ? 1 : 0);
        };
        publish();
        if (!classic || frozen || !dt || read("MOTION SIMULATION", "bool", 0, 1) !== 1 ||
            read("IS SLEW ACTIVE", "bool", 0, 1) !== 0 ||
            read("L:Lovis_Sperry_Installed", "bool", 0, 1) !== 1) {
            Object.assign(this.gyroCare, { vacuum: null, running: null, g: null, overLimit: null });
            return;
        }
        const state = this.gyroCare;
        const spin = read("L:Lovis_Gyro_SpinRPM", "rpm", 0, 12000);
        const vacuum = read("SUCTION PRESSURE", "inHg");
        const running = [1, 2].some(id => read("GENERAL ENG COMBUSTION:" + id, "bool", 0, 1) === 1);
        const cages = read("L:sperrycomplock", "bool", 0, 1) +
            2 * read("L:SPERRY_dgcage", "bool", 0, 1);
        let cycle = read("L:Lovis_Gyro_Cycle_State", "number", 0, 3);
        const savedCages = read("L:Lovis_Gyro_Shutdown_Cages", "number", 0, 3);
        const pendingRestore = cycle === 2 && state.vacuum === null;
        if (![cycle, savedCages, cages].every(Number.isInteger))
            throw new Error("invalid_gyro_cycle_state");
        const damage = (amount, reason) => {
            if (!this.wearEnabled()) return;
            this.clampVar("L:Lovis_Wear_Gyro_Health", -amount, 0, 100);
            this.recordLog("SPERRY GYRO WEAR: " + reason + "; ASSUMED " + amount.toFixed(3) + " POINTS AT 1X");
        };
        if (running && spin >= 4000) cycle = 1;
        if (!running && cycle === 1) {
            cycle = 2;
            owner.set("L:Lovis_Gyro_Shutdown_Cages", "number", cages);
        }
        if (!running && cycle === 2) {
            if (spin >= 4000) owner.set("L:Lovis_Gyro_Shutdown_Cages", "number", cages);
            else {
                if ((pendingRestore ? savedCages : cages) !== 3)
                    damage(3, "UNCAGED SPIN-DOWN");
                cycle = 3;
            }
        }
        if (state.running === true && !running) state.startupCharged = false;
        const startup = state.running === false && running;
        const suctionRise = state.vacuum !== null && state.vacuum <= 2.5 && vacuum > 2.5;
        if (running && (startup || suctionRise) && vacuum > 2.5 &&
            spin < 1000 && cages !== 3 && !state.startupCharged) {
            damage(1.5, "UNCAGED STARTUP");
            state.startupCharged = true;
        }
        const ground = read("SIM ON GROUND", "bool", 0, 1);
        const bank = read("PLANE BANK DEGREES", "degrees", -360, 360);
        const pitch = read("PLANE PITCH DEGREES", "degrees", -180, 180);
        const overLimit = !ground && cages !== 3 && (Math.abs(bank) > 65 || Math.abs(pitch) > 55);
        if (overLimit && state.overLimit === false) damage(5, "UNCAGED GIMBAL-LIMIT EXCURSION");
        const g = read("G FORCE", "GForce", -20, 20);
        if (ground && spin < 3000 && cages !== 3) {
            const speed = read("GROUND VELOCITY", "knots");
            const jolt = state.g === null ? 0 : Math.abs(g - state.g);
            const wear = dt * (Math.min(speed, 20) * 0.0001 + jolt * 0.01);
            if (wear > 0) this.clampVar("L:Lovis_Wear_Gyro_Health", -wear, 0, 100);
        }
        state.vacuum = vacuum;
        state.running = running;
        state.g = g;
        state.overLimit = overLimit;
        owner.set("L:Lovis_Gyro_Cycle_State", "number", cycle);
        if (read("L:Lovis_Wear_Gyro_Health", "number", 0, 100) <= 10) {
            const flags = read("L:Lovis_Fault_Sys", "number", 0, 0x7fffffff);
            if (!(flags & 4096)) {
                this.addFaultBit("L:Lovis_Fault_Sys", 4096);
                this.recordLog("SPERRY GYRO BEARING SEIZURE; GYRO PAIR OVERHAUL REQUIRED");
            }
        }
        publish();
    }

    updateStarterWear(dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_starter_wear_delta");
        const owner = this._automaticOwner;
        const read = (name, unit, min, max) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_starter_wear_input:" + name);
            return value;
        };
        if (!dt || this.readFailureEffectsBit("FailureEffects_Freeze") ||
            read("MOTION SIMULATION", "bool", 0, 1) !== 1 ||
            read("IS SLEW ACTIVE", "bool", 0, 1) !== 0) return;
        const selector = read("L:SWITCH_Starter", "number", 0, 2);
        const armed = read("L:1:Lovis_Starter_Load_Armed", "bool", 0, 1);
        const voltage = read("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts", 0, 1000);
        if (!Number.isInteger(selector) || !Number.isInteger(armed))
            throw new Error("invalid_starter_selector");
        const effects = !this.readFailureEffectsBit("FailureEffects_Disabled") &&
            this.readFailureEffectsBit("FaultEffects_Engines_Enabled");
        for (const id of [1, 2]) {
            const heatName = "L:Lovis_Starter" + id + "_Heat";
            const healthName = "L:Lovis_Wear_Starter" + id + "_Health";
            const failName = "L:Lovis_Fail_Starter" + id;
            const heat = read(heatName, "number", 0, 180);
            const health = read(healthName, "number", 0, 100);
            const failed = read(failName, "bool", 0, 1);
            if (!Number.isInteger(failed)) throw new Error("invalid_starter_failure:" + id);
            const owned = read("L:Lovis_Starter_Owns_Native_" + id, "bool", 0, 1);
            if (!Number.isInteger(owned)) throw new Error("invalid_starter_ownership:" + id);
            const energized = selector === (id - 1) * 2 && armed === 1 && voltage > 15.5 &&
                (!effects || failed === 0 || owned === 1);
            owner.set(heatName, "number", energized ? Math.min(180, heat + dt) : Math.max(0, heat - dt * 0.5));
            if (energized) {
                const excess = Math.max(0, dt - Math.max(0, 40 - heat));
                const next = excess > 0 ? this.clampVar(healthName, -0.03 * excess, 0, 100) : health;
                if (next <= 10 && failed === 0) {
                    owner.set(failName, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + id, 4096);
                    this.recordLog("STARTER " + id + " FAILED FROM ACCUMULATED WEAR; OVERHAUL REQUIRED", true);
                }
            }
        }
    }

    updateExtendedMaintenance(dt) {
        this.updateGyroWear(dt);
        this.updateStarterWear(dt);
        const owner = this._automaticOwner;
        const read = (name, unit = "number", min = 0, max = Infinity) => {
            const value = owner.get(name, unit);
            if (!Number.isFinite(value) || value < min || value > max)
                throw new Error("invalid_extended_maintenance_input:" + name);
            return value;
        };
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_extended_maintenance_delta");
        const motion = read("MOTION SIMULATION", "bool", 0, 1);
        if (motion !== 0 && motion !== 1) throw new Error("invalid_extended_maintenance_motion");
        if (!motion || !dt) {
            this.publishFaultFlags();
            return;
        }
        const supplies = owner.meta.maintenanceSupplies;
        const add = (name, delta) => {
            const item = supplies.find(entry => entry.name === name);
            if (!item) throw new Error("unknown_maintenance_supply:" + name);
            const before = read("L:Lovis_" + name, "number", 0, item.max);
            const after = Math.max(0, Math.min(item.max, before + delta));
            const warning = value => (item.low !== undefined && value < item.low) ||
                (item.high !== undefined && value > item.high);
            owner.set("L:Lovis_" + name, "number", after);
            if (!warning(before) && warning(after))
                this.recordLog("TRACK SQK " + item.label + " " + after.toFixed(2) + " " + item.unit + "; NO FAILURE EFFECT");
            return after;
        };
        for (const item of supplies) read("L:Lovis_" + item.name, "number", 0, item.max);
        const ground = read("SIM ON GROUND", "bool", 0, 1);
        const running = [1, 2].map(id => read("GENERAL ENG COMBUSTION:" + id, "bool", 0, 1));
        if (![ground, ...running].every(value => value === 0 || value === 1))
            throw new Error("invalid_extended_maintenance_bit");
        const landed = ground === 1 && this.extendedAirborne;
        this.extendedAirborne = ground === 0;
        const hours = dt / 3600;
        const eitherRunning = running[0] || running[1];
        const associatedEngine = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 0, 0, 0, 1, 0];
        owner.meta.maintenanceItems.forEach((item, index) => {
            if (item.untracked) return;
            const prefix = "L:Lovis_Item_" + (index + 1) + "_";
            const engine = associatedEngine[index];
            if (engine ? running[engine - 1] : eitherRunning)
                this.clampVar(prefix + "Hours", hours, 0, 999999999);
            if (landed) this.clampVar(prefix + "Cycles", 1, 0, 999999999);
        });
        const speed = read("GROUND VELOCITY", "knots");
        const brakes = [read("BRAKE LEFT POSITION", "percent", 0, 100),
            read("BRAKE RIGHT POSITION", "percent", 0, 100)];
        for (const [index, side] of ["Left", "Right", "Tail"].entries()) {
            const brake = index < 2 ? brakes[index] : Math.max(...brakes);
            const miles = ground ? speed * hours : 0;
            const pressure = read("L:Lovis_Tire_" + side + "_Psi", "number", 0, 120);
            const nominal = index < 2 ? 57.5 : 47.5;
            const underinflation = 1 + 2 * Math.max(0, nominal - pressure) / nominal;
            const wear = miles * (index < 2 ? 0.2 : 0.12) * (1 + brake / 50) * underinflation +
                (landed ? (index < 2 ? 0.25 : 0.1) : 0);
            add("Tire_" + side + "_Health", -wear * this.wearMultiplier("Tires"));
            add("Tire_" + side + "_Psi", -0.02 * hours);
        }
        this.updateFaultModels(dt, ground, speed, brakes);
        add("Hyd_Accumulator_Precharge_Psi", eitherRunning ? -0.01 * hours : 0);
        const battery = read("ELECTRICAL MASTER BATTERY:Main_Battery", "bool", 0, 1);
        if (battery !== 0 && battery !== 1) throw new Error("invalid_electrolyte_battery_state");
        add("Battery_Electrolyte_Pct", battery ? -0.02 * hours : 0);
        const powered = read("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts") > 18;
        const prop1 = read("PROP DEICE SWITCH:1", "bool", 0, 1);
        const prop2 = read("PROP DEICE SWITCH:2", "bool", 0, 1);
        const windshield = read("WINDSHIELD DEICE SWITCH", "bool", 0, 1);
        if (![prop1, prop2, windshield].every(value => value === 0 || value === 1))
            throw new Error("invalid_alcohol_control_state");
        add("Prop_Alcohol_Pct", powered && (prop1 || prop2) ? -20 * hours : 0);
        add("Windshield_Alcohol_Pct", powered && windshield ? -10 * hours : 0);

        const tanks = [["Center", "CENTER"], ["LeftMain", "LEFT MAIN"],
            ["RightMain", "RIGHT MAIN"], ["Center2", "CENTER2"]];
        const humidity = this.estimatedHumidity() / 100;
        const quantities = tanks.map(([_key, name]) => read("FUEL TANK " + name + " QUANTITY", "gallons"));
        tanks.forEach(([key, name], index) => {
            const capacity = read("FUEL TANK " + name + " CAPACITY", "gallons");
            const added = this.previousFuelQuantities ? Math.max(0, quantities[index] - this.previousFuelQuantities[index]) : 0;
            const headspace = capacity > 0 ? Math.max(0, 1 - quantities[index] / capacity) : 0;
            const parkedAccounting = owner.meta.parkedLeakEnabled &&
                owner.get("L:Lovis_Parked_Initialized", "number") === 1;
            add("Fuel_" + key + "_Water_Ml", (parkedAccounting ? 0 : 0.005 * hours * humidity * headspace) + added * 0.001);
            add("Fuel_" + key + "_Sediment_Ml", added * 0.02);
        });
        this.previousFuelQuantities = quantities;
        for (const id of [1, 2]) {
            const selected = read("L:" + (id === 1 ? "Left" : "Right") + "FuelSelector", "number", 0, 4);
            if (!Number.isInteger(selected)) throw new Error("invalid_contamination_fuel_selector");
            const flow = read("ENG FUEL FLOW GPH:" + id, "gallons per hour");
            if (!selected || !running[id - 1] || !flow) continue;
            const index = selected - 1, key = tanks[index][0];
            const fraction = Math.min(0.5, flow * hours / Math.max(1, quantities[index]));
            for (const contaminant of ["Water", "Sediment"]) {
                const source = "Fuel_" + key + "_" + contaminant + "_Ml";
                const target = "Fuel_Strainer" + id + "_" + contaminant + "_Ml";
                const captured = Math.min(read("L:Lovis_" + source) * fraction, 10000 - read("L:Lovis_" + target));
                add(source, -captured);
                add(target, captured);
            }
        }
    }

    resetItemTime(index) {
        for (const [field, value] of [["Hours", 0], ["Cycles", 0], ["History_Known", 1]])
            this._automaticOwner.set("L:Lovis_Item_" + (index + 1) + "_" + field, "number", value);
    }

    supplyFinding(item) {
        return item.label + ": " + Object.keys(item.values).map(name => {
            const supply = this._automaticOwner.meta.maintenanceSupplies.find(entry => entry.name === name);
            const value = this._automaticOwner.get("L:Lovis_" + name, "number");
            if (!supply || !Number.isFinite(value) || value < 0 || value > supply.max)
                throw new Error("invalid_supply_inspection:" + name);
            return supply.label + " " + value.toFixed(2) + " " + supply.unit;
        }).concat(Object.entries(item.clearFaults || {}).map(([name, bit]) => {
            const flags = this._automaticOwner.get("L:Lovis_Fault_" + name, "number");
            if (!Number.isInteger(flags) || flags < 0) throw new Error("invalid_supply_fault_mask:" + name);
            return "SQUAWK MASK " + (flags & bit);
        })).concat(item.transient === "frost" ? ["COVERAGE " +
            (this.coldWeather ? this.coldWeather.frost : 0).toFixed(0) + "%"] : []).join("; ");
    }

    supplyServiceReady(item) {
        const owner = this._automaticOwner;
        for (const side of ["Left", "Right", "Tail"])
            if (("Tire_" + side + "_Psi") in item.values && !("Tire_" + side + "_Health" in item.values) &&
                owner.get("L:Lovis_Tire_" + side + "_Health", "number") === 0 &&
                owner.get("L:Lovis_Tire_" + side + "_Psi", "number") <= (side === "Tail" ? 4.75 : 5.75))
                return false;
        if ("Prop_Alcohol_Pct" in item.values &&
            [1, 2].some(id => owner.get("PROP DEICE SWITCH:" + id, "bool") !== 0)) return false;
        if ("Windshield_Alcohol_Pct" in item.values && owner.get("WINDSHIELD DEICE SWITCH", "bool") !== 0) return false;
        if ("Battery_Electrolyte_Pct" in item.values || item.deadBus) {
            const volts = owner.get("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts");
            if (owner.get("ELECTRICAL MASTER BATTERY:Main_Battery", "bool") !== 0 ||
                !Number.isFinite(volts) || volts < 0 || volts >= 1) return false;
        }
        return true;
    }

    parkedServiceReady() {
        const owner = this._automaticOwner;
        if (owner.get("SIM ON GROUND", "bool") !== 1 ||
            owner.get("BRAKE PARKING INDICATOR", "bool") !== 1 ||
            owner.get("MOTION SIMULATION", "bool") !== 1) return false;
        const speed = owner.get("GROUND VELOCITY", "knots");
        if (!Number.isFinite(speed) || speed < 0 || speed >= 0.5) return false;
        for (const id of [1, 2]) {
            if (owner.get("GENERAL ENG RPM:" + id, "rpm") !== 0) return false;
            for (const name of ["GENERAL ENG COMBUSTION:", "GENERAL ENG STARTER:", "GENERAL ENG STARTER ACTIVE:"])
                if (owner.get(name + id, "bool") !== 0) return false;
        }
        return true;
    }

    oxygenRefillReady() {
        if (this.airframe !== "C-47" || !this.parkedServiceReady()) return false;
        for (const id of [1, 2]) {
            if (this._automaticOwner.get("L:Lovis_Oxy" + id + "_Valve", "bool") !== 0 ||
                this._automaticOwner.get("L:Lovis_Oxy" + id + "_Emergency", "bool") !== 0) return false;
        }
        return true;
    }

    scheduledSupplyWork() {
        const owner = this._automaticOwner;
        const work = [
            ["Hyd_Fluid_Pct", 100, 100, null],
            ["Battery_Charge_Pct", 100, 100, "BATTERY"],
            ["Hyd_Accumulator_Precharge_Psi", 250, 1000, null],
            ["Prop_Alcohol_Pct", 100, 100, "PROP ANTI-ICE"],
            ["Windshield_Alcohol_Pct", 100, 100, "WINDSHIELD ANTI-ICE"],
            ["Battery_Electrolyte_Pct", 100, 100, "ELECTROLYTE"]
        ].map(([field, target, maximum, guard]) => {
            const value = owner.get("L:Lovis_" + field, "number");
            if (!Number.isFinite(value) || value < 0 || value > maximum)
                throw new Error("invalid_scheduled_supply:" + field);
            return { field, target, value, guard };
        });
        if (this.airframe === "C-47") {
            for (const id of [1, 2]) {
                const field = "Oxy" + id + "_Usable_L", target = 821.18855232 * (id === 1 ? 1 : 4);
                const value = owner.get("L:Lovis_" + field, "number");
                if (!Number.isFinite(value) || value < 0 || value > target)
                    throw new Error("invalid_scheduled_supply:" + field);
                work.push({ field, target, value, guard: "OXYGEN" });
            }
        }
        const pending = work.filter(item => item.field === "Battery_Charge_Pct"
            ? item.value < 99.8 : item.value !== item.target);
        const reasons = [];
        if (pending.some(item => item.guard === "BATTERY" || item.guard === "ELECTROLYTE") &&
            !this.supplyServiceReady({ values: { Battery_Electrolyte_Pct: 100 } }))
            reasons.push("SHIP POWER OFF AND DEAD BUS");
        if (pending.some(item => item.guard === "PROP ANTI-ICE") &&
            !this.supplyServiceReady({ values: { Prop_Alcohol_Pct: 100 } }))
            reasons.push("PROP DE-ICE OFF");
        if (pending.some(item => item.guard === "WINDSHIELD ANTI-ICE") &&
            !this.supplyServiceReady({ values: { Windshield_Alcohol_Pct: 100 } }))
            reasons.push("WINDSHIELD DE-ICE OFF");
        if (pending.some(item => item.guard === "OXYGEN") && !this.oxygenRefillReady())
            reasons.push("CREW OXYGEN VALVES CLOSED");
        return { pending, reasons };
    }

    maintenanceFinding(item) {
        const owner = this._automaticOwner;
        const read = name => {
            const value = owner.get("L:Lovis_" + name, "number");
            if (!Number.isFinite(value) || value < 0) throw new Error("invalid_inspection_reading:" + name);
            return value;
        };
        const flags = read("Fault_" + item.fault);
        if (!Number.isInteger(flags) || flags > 0x7fffffff) throw new Error("invalid_inspection_fault_mask");
        const findings = ["SQUAWK MASK " + (flags & item.mask)];
        if (item.health) findings.push("CONDITION " + read("Wear_" + item.health + "_Health").toFixed(1) + "%");
        for (const name of item.reset) {
            if (name !== item.reading && read(name) !== 0) findings.push(name.toUpperCase() + " RECORDED");
        }
        if (item.reading) findings.push(item.readingLabel + " " + read(item.reading).toFixed(1));
        const index = owner.meta.maintenanceItems.indexOf(item);
        if (index >= 0 && !item.untracked) {
            const prefix = "Item_" + (index + 1) + "_";
            findings.push("TRACKED " + read(prefix + "Hours").toFixed(2) + " H / " +
                read(prefix + "Cycles") + " LANDINGS; " +
                (read(prefix + "History_Known") === 1 ? "SINCE NEW/REPAIR" : "PRIOR HISTORY UNKNOWN") +
                "; UNSOURCED OVERHAUL LIMIT UNKNOWN");
        }
        return item.label + ": " + findings.join("; ");
    }

    inspectionInterval(item) {
        if (["FuelPump1", "FuelPump2", "Magneto1", "Magneto2"].includes(item.health)) return 25;
        if (["Gear", "Hyd", "HydPump1", "HydPump2"].includes(item.health)) return 50;
        return 100;
    }

    recordInspectedCondition(item) {
        const owner = this._automaticOwner;
        if (!item || !item.health) throw new Error("invalid_inspection_component");
        const record = (name, value) => {
            if (!Number.isFinite(value) || value < 0 || value > 100)
                throw new Error("invalid_inspection_condition:" + name);
            owner.set("L:Lovis_Inspected_" + name, "number", value);
            this.recordLog("INSPECTION_SNAPSHOT:" + name + ":" + value, true);
        };
        record(item.health, owner.get("L:Lovis_Wear_" + item.health + "_Health", "number"));
        if (/^Magneto[12]$/.test(item.health)) {
            const name = "Plug_Foul_" + item.health.slice(-1);
            record(name, owner.get("L:Lovis_" + name, "number"));
        }
    }

    inspectionFault(item) {
        const owner = this._automaticOwner;
        const health = item.health;
        const value = owner.get("L:Lovis_Wear_" + health + "_Health", "number");
        const flags = owner.get("L:Lovis_Fault_" + item.fault, "number");
        if (!Number.isFinite(value) || value < 0 || value > 100 ||
            !Number.isInteger(flags) || flags < 0 || flags > 0x7fffffff)
            throw new Error("invalid_mechanic_inspection:" + health);
        const masks = { Hyd: 4, HydPump1: 64, HydPump2: 128 };
        const mask = Object.prototype.hasOwnProperty.call(masks, health) ? masks[health] : item.mask;
        let fault = (flags & mask) !== 0;
        const findings = [];
        if (/^Eng[12]$/.test(health)) {
            if (flags & 2) findings.push("OIL/MECHANICAL STRESS");
            if (flags & 4) findings.push("THERMAL STRESS");
            if (flags & 16) findings.push("FIRE");
        }
        for (const field of item.reset) {
            if (!/^(Fail_|Fire_|Gen[12]_Relay_Tripped)/.test(field)) continue;
            const active = owner.get("L:Lovis_" + field, "number");
            if (![0, 1].includes(active)) throw new Error("invalid_mechanic_fault:" + field);
            fault = fault || active === 1;
            if (active === 1) {
                const finding = /^Fire_/.test(field) ? "FIRE" :
                    /Relay_Tripped$/.test(field) ? "RELAY TRIP" : "FAILURE";
                if (!findings.includes(finding)) findings.push(finding);
            }
        }
        if (/^(Eng[12]|Boots)$/.test(health) && value <= 25) {
            fault = true;
            findings.push("SEVERE WEAR");
        }
        if (health === "Gear" && value < 40) {
            fault = true;
            findings.push("SEVERE WEAR");
        }
        if (health === "Gyro" && value <= 50) {
            fault = true;
            findings.push(value <= 10 ? "BEARING SEIZURE" : "GYRO BEARING WEAR");
        }
        if (/^Starter[12]$/.test(health) && value < 75) {
            fault = true;
            findings.push("STARTER WEAR");
        }
        if (/^Magneto[12]$/.test(health)) {
            const fouling = owner.get("L:Lovis_Plug_Foul_" + health.slice(-1), "number");
            if (!Number.isFinite(fouling) || fouling < 0 || fouling > 100)
                throw new Error("invalid_mechanic_plug_fouling:" + health);
            fault = fault || fouling > 25;
            if (fouling > 25) findings.push("FOULED PLUGS");
        }
        let nativeUnowned = false, nativeFailed = false;
        if (/^Eng[12]$/.test(health)) {
            const id = health.slice(-1);
            const failed = owner.get("ENG FAILED:" + id, "bool");
            const owned = owner.get("L:Lovis_Eng" + id + "_Failure_Owned", "bool");
            if (![0, 1].includes(failed) || ![0, 1].includes(owned))
                throw new Error("invalid_mechanic_native_failure:" + id);
            nativeUnowned = failed === 1 && owned === 0;
            nativeFailed = failed === 1;
            if (nativeFailed && !nativeUnowned) {
                fault = true;
                if (!findings.includes("FAILURE")) findings.push("FAILURE");
            }
        }
        if (fault && !findings.length) findings.push("RECORDED FAULT");
        const minorEngineStress = /^Eng[12]$/.test(health) && value >= 75 &&
            (flags & 6) !== 0 && (flags & 16) === 0 &&
            owner.get("L:Lovis_Fail_Eng" + health.slice(-1), "bool") === 0 &&
            owner.get("L:Lovis_Fire_Eng" + health.slice(-1), "bool") === 0 && !nativeFailed;
        return { value, mask, fault, nativeUnowned, nativeFailed, findings, minorEngineStress };
    }

    overhaulMaintenanceItem(item) {
        const owner = this._automaticOwner;
        const index = owner.meta.maintenanceItems.indexOf(item);
        if (index < 0) throw new Error("invalid_overhaul_component");
        if (item.health) owner.set("L:Lovis_Wear_" + item.health + "_Health", "number", 100);
        if (item.health === "Gyro") {
            owner.set("L:Lovis_Gyro_Cycle_State", "number", 0);
            owner.set("L:Lovis_Gyro_Shutdown_Cages", "number", 3);
            owner.set("L:Lovis_Gyro_Wear", "number", 0);
            owner.set("L:Lovis_Gyro_Seized", "bool", 0);
            this.gyroCare = { vacuum: null, running: null, g: null, startupCharged: false, overLimit: null };
        }
        if (item.health === "Hyd") for (const id of [1, 2])
            owner.set("L:Lovis_Wear_HydPump" + id + "_Health", "number", 100);
        for (const field of item.reset) owner.set("L:Lovis_" + field, "number", 0);
        this.clearFaultBit("L:Lovis_Fault_" + item.fault, item.mask);
        if (!item.untracked) this.resetItemTime(index);
        const actions = [];
        if (item.health) actions.push("CONDITION 100%");
        if (item.health === "Hyd") actions.push("BOTH HYDRAULIC PUMPS 100%");
        if (item.reset.length) actions.push("RESET " + item.reset.join(", "));
        if (item.mask) actions.push("CLEARED SQUAWK MASK " + item.mask);
        this.recordLog("ITEM OVERHAUL " + item.label + ": " + actions.join("; ") +
            "; SELECTED ITEM ONLY; FLUIDS NOT REPLENISHED");
        if (/^Eng[12]$/.test(item.health || "")) {
            const id = item.health.slice(-1);
            owner.set("L:eng" + id + "failcount", "number", 0);
            if (owner.get("ENG FAILED:" + id, "bool") &&
                !owner.get("L:Lovis_Eng" + id + "_Failure_Owned", "bool"))
                this.recordLog("ENG" + id + " UNOWNED NATIVE FAILURE RETAINED");
        }
        this.recordInspectedCondition(item);
        if (item.health === "Hyd") for (const health of ["HydPump1", "HydPump2"])
            this.recordInspectedCondition(owner.meta.maintenanceItems.find(entry => entry.health === health));
    }

    repairMechanicItem(item, mask) {
        const owner = this._automaticOwner;
        if (/^Hyd(?:Pump[12])?$/.test(item.health)) {
            owner.set("L:Lovis_Wear_" + item.health + "_Health", "number", 100);
            this.clearFaultBit("L:Lovis_Fault_Sys", mask);
            if (!item.untracked) this.resetItemTime(owner.meta.maintenanceItems.indexOf(item));
            this.recordInspectedCondition(item);
            this.recordLog("ITEM OVERHAUL " + item.label + ": CONDITION 100%; SELECTED ITEM ONLY");
        } else {
            this.overhaulMaintenanceItem(item);
        }
    }

    mechanicElectricalSupplyFault(item) {
        const owner = this._automaticOwner;
        if (!item || !item.clearFaults) throw new Error("mechanic_electrical_item_missing");
        return Object.entries(item.clearFaults).some(([name, bit]) => {
            const flags = owner.get("L:Lovis_Fault_" + name, "number");
            if (!Number.isInteger(flags) || flags < 0 || flags > 0x7fffffff)
                throw new Error("invalid_mechanic_supply_fault:" + name);
            return (flags & bit) !== 0;
        });
    }

    mechanicElectricalItems() {
        return ["ELECTRICAL WIRING", "SHIP BATTERY"].map(label => {
            const item = this._automaticOwner.meta.serviceItems.find(entry => entry.label === label);
            if (!item || !item.clearFaults) throw new Error("mechanic_supply_missing:" + label);
            return item;
        });
    }

    repairMechanicSupply(item) {
        const owner = this._automaticOwner;
        for (const [name, value] of Object.entries(item.values))
            owner.set("L:Lovis_" + name, "number", value);
        for (const [name, bit] of Object.entries(item.clearFaults))
            this.clearFaultBit("L:Lovis_Fault_" + name, bit);
        this.recordLog("SUPPLY SVC " + item.label + ": " + item.action + "; SELECTED ITEM ONLY");
    }

    mechanicPowerPending() {
        const keys = this.openPilotSquawks().map(report => report.id);
        const cycle = this.eventLog.find(line => line.includes(" AUTO_INSP_CYCLE:"));
        if (cycle && cycle.endsWith(" AUTO_INSP_CYCLE:ARMED")) keys.push("AUTO");
        return keys.some(key => {
            const boundary = this.eventLog.findIndex(line => key === "AUTO"
                ? line.includes(" AUTO_INSP_CYCLE:ARMED")
                : line.includes(":RECHECK:" + key) || line.includes(":OPEN:" + key + ":"));
            const history = boundary >= 0 ? this.eventLog.slice(0, boundary) : this.eventLog;
            return history.some(line => line.includes(" MX_POWER:" + key + ":BEGIN")) &&
                !history.some(line => line.includes(" MX_POWER:" + key + ":DONE"));
        });
    }

    mechanicPowerReady(key) {
        const owner = this._automaticOwner;
        const prefix = " MX_POWER:" + key + ":";
        const boundary = this.eventLog.findIndex(line => key === "AUTO"
            ? line.includes(" AUTO_INSP_CYCLE:ARMED")
            : line.includes(":RECHECK:" + key) || line.includes(":OPEN:" + key + ":"));
        const history = boundary >= 0 ? this.eventLog.slice(0, boundary) : this.eventLog;
        const has = stage => history.some(line => line.includes(prefix + stage));
        const waiting = (stage, reason) => {
            if (!has(stage)) {
                this.recordLog("MX_POWER:" + key + ":" + stage, true);
                this.recordLog("ITEM INSP ELECTRICAL: WORK PENDING; " + reason, true);
            }
            return false;
        };
        const ship = owner.get("ELECTRICAL MASTER BATTERY:Main_Battery", "bool");
        const cart = owner.get("ELECTRICAL MASTER BATTERY:Battery_Cart", "bool");
        const external = owner.get("EXTERNAL POWER ON:External_Power", "bool");
        const shipSwitch = owner.get("L:DUCKWORKS_SWITCH_BAT_Position", "number");
        const cartSwitch = owner.get("L:DUCKWORKS_SWITCH_BATCART_Position", "number");
        const volts = owner.get("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts");
        if (![ship, cart, external, shipSwitch, cartSwitch].every(value => value === 0 || value === 1) ||
            !Number.isFinite(volts) || volts < 0) throw new Error("invalid_mechanic_power_state");
        const off = ship === 0 && cart === 0 && external === 0 && shipSwitch === 1 && cartSwitch === 1 && volts < 1;
        if (off && !has("BEGIN")) return !this.elecFire;
        if (!has("BEGIN")) {
            this.recordLog("MX_POWER:" + key + ":BEGIN; ELECTRICAL WORK REQUIRES POWER OFF", true);
            return false;
        }
        if (has("DONE")) return off && !this.elecFire ? true :
            waiting("WAIT_AFTER_OFF", "POWER OR FIRE STILL ACTIVE");
        if (cartSwitch === 0 && !has("CART_SENT")) {
            owner.mechanicPowerCommand("L:DUCKWORKS_SWITCH_BATCART_Position", 1, 0);
            this.recordLog("MX_POWER:" + key + ":CART_SENT; CART POWER-OFF REQUESTED; AWAITING READBACK", true);
            return false;
        }
        if (cartSwitch === 0 || cart !== 0) return waiting("WAIT_CART", "CART POWER-OFF NOT CONFIRMED");
        if ((ship !== 0 || shipSwitch !== 1) && !has("SHIP_SENT")) {
            owner.mechanicPowerCommand("K:LOVIS_MAINTENANCE_BATTERY_OFF", 0, ship, shipSwitch);
            this.recordLog("MX_POWER:" + key + ":SHIP_SENT; SHIP POWER-OFF REQUESTED; AWAITING READBACK", true);
            return false;
        }
        if (ship !== 0 || shipSwitch !== 1) return waiting("WAIT_SHIP", "SHIP POWER-OFF NOT CONFIRMED");
        if (external !== 0 && !has("EXTERNAL_SENT")) {
            owner.mechanicPowerCommand("K:TOGGLE_EXTERNAL_POWER", 1, 1);
            this.recordLog("MX_POWER:" + key + ":EXTERNAL_SENT; EXTERNAL POWER-OFF REQUESTED; AWAITING READBACK", true);
            return false;
        }
        if (!off) return waiting("WAIT_BUS", "DE-ENERGIZED BUS NOT CONFIRMED");
        if (!owner.saveCockpitValves()) return waiting("WAIT_SAVE", "COCKPIT SWITCH SAVE NOT READY");
        this.recordLog("MX_POWER:" + key + ":DONE; BUS POWER OFF CONFIRMED AND SWITCH STATE SAVED", true);
        const requested = has("CART_SENT") || has("SHIP_SENT") || has("EXTERNAL_SENT");
        this.recordLog("ITEM INSP ELECTRICAL: " +
            (requested ? "MECHANIC REQUESTED POWER OFF; " : "") + "BUS OFF CONFIRMED; SWITCH STATE SAVED", true);
        return !this.elecFire;
    }

    checkPilotSquawkWork() {
        if (!this.parkedServiceReady()) return;
        const owner = this._automaticOwner;
        const systems = {
            ENGINE_1: ["Eng1", "Prop1", "FuelPump1", "Magneto1", "Gen1", "Starter1"],
            ENGINE_2: ["Eng2", "Prop2", "FuelPump2", "Magneto2", "Gen2", "Starter2"],
            HYDRAULICS: ["Hyd", "HydPump1", "HydPump2"],
            ELECTRICAL: ["Gen1", "Gen2"],
            GEAR: ["Gear"], VACUUM: this.aircraftVariant === "classic" ? ["Vac", "Gyro"] : ["Vac"],
            BOOTS: ["Boots"], BRAKES: ["Brakes"]
        };
        const report = this.openPilotSquawks().find(entry => {
            const result = this.eventLog.findIndex(line => line.includes(" MECHANIC_REPORT:" + entry.id + ":"));
            const recheck = this.eventLog.findIndex(line => line.includes(":RECHECK:" + entry.id));
            return result < 0 || (recheck >= 0 && recheck < result);
        });
        if (!report) return;
        const healthNames = systems[report.system];
        const electricalFault = (healthNames || []).some(health => {
            if (!/^Gen[12]$/.test(health)) return false;
            const item = owner.meta.maintenanceItems.find(entry => entry.health === health);
            if (!item) throw new Error("mechanic_inspection_component_missing:" + health);
            return this.inspectionFault(item).fault;
        }) || (report.system === "ELECTRICAL" &&
            (this.elecFire || this.mechanicElectricalItems().some(item => this.mechanicElectricalSupplyFault(item))));
        if (electricalFault) {
            if (!this.mechanicPowerReady(report.id)) return;
            owner.mechanicDeadBusGuard();
        }
        const details = ["MODELED SYSTEMS ONLY"];
        const reportBoundary = this.eventLog.findIndex(line =>
            line.includes(":RECHECK:" + report.id) || line.includes(":OPEN:" + report.id + ":"));
        const powerHistory = this.eventLog.slice(0, reportBoundary < 0 ? undefined : reportBoundary);
        if (powerHistory.some(line => line.includes(" MX_POWER:" + report.id + ":DONE")))
            details.push("BUS POWER OFF CONFIRMED; SWITCH STATE SAVED");
        let repaired = false, inspectedStress = false, unresolved = !healthNames;
        if (!healthNames) details.push("SYSTEM REQUIRES MANUAL INSPECTION");
        for (const health of healthNames || []) {
            const item = owner.meta.maintenanceItems.find(entry => entry.health === health);
            if (!item) throw new Error("mechanic_inspection_component_missing:" + health);
            const { mask, fault, nativeUnowned, findings, minorEngineStress } = this.inspectionFault(item);
            this.recordLog("ITEM INSP " + this.maintenanceFinding(item), true);
            if (minorEngineStress) {
                this.recordInspectedCondition(item);
                inspectedStress = true;
            } else if (fault) {
                this.repairMechanicItem(item, mask);
                repaired = true;
            } else {
                this.recordInspectedCondition(item);
            }
            const stillFailed = this.inspectionFault(item).nativeFailed;
            if (nativeUnowned || stillFailed) unresolved = true;
            const work = /^Eng[12]$/.test(health) ? "ENGINE OVERHAUL" :
                /^Magneto[12]$/.test(health) ? "IGNITION/PLUG OVERHAUL" : "ITEM OVERHAUL";
            details.push(item.label + ": " +
                (minorEngineStress ? "FOUND " + findings.join("/") + "; INSPECTED; CONDITION AND STRESS RETAINED; NO OVERHAUL" :
                    fault ? "FOUND " + findings.join("/") + "; WORK " + work : "NO FAULT") +
                (nativeUnowned ? "; NATIVE FAILURE REQUIRES REVIEW" : stillFailed ? "; NATIVE FAILURE STILL ACTIVE" : ""));
        }
        const checks = [];
        if (/^ENGINE_[12]$/.test(report.system)) {
            const id = report.system.slice(-1);
            checks.push(["L:Lovis_Eng" + id + "_Oil_Gal", "ENGINE OIL", 20, null, 29]);
            for (const kind of ["Water", "Sediment"])
                checks.push(["L:Lovis_Fuel_Strainer" + id + "_" + kind + "_Ml",
                    "STRAINER " + kind.toUpperCase(), null, 0.1, 10000]);
        }
        if (report.system === "HYDRAULICS")
            checks.push(["L:Lovis_Hyd_Fluid_Pct", "HYDRAULIC RESERVE", 65, null, 100]);
        if (report.system === "ELECTRICAL")
            checks.push(["L:Lovis_Battery_Electrolyte_Pct", "BATTERY ELECTROLYTE", 75, null, 100]);
        if (report.system === "ELECTRICAL") {
            const fireActive = !!this.elecFire;
            if (fireActive) {
                unresolved = true;
                details.push("ELECTRICAL FIRE STILL ACTIVE");
            }
            for (const item of this.mechanicElectricalItems()) {
                const label = item.label;
                const failed = this.mechanicElectricalSupplyFault(item);
                this.recordLog("SUPPLY INSP " + this.supplyFinding(item), true);
                const ready = !fireActive && this.supplyServiceReady(item);
                if (failed && ready) {
                    this.repairMechanicSupply(item);
                    repaired = true;
                } else if (failed) unresolved = true;
                details.push(label + ": " + (failed ? (ready ? "REPAIRED" : "REQUIRES SAFE POWER-OFF") : "NO FAULT"));
            }
        }
        for (const [name, label, low, high, max] of checks) {
            const value = owner.get(name, "number");
            if (!Number.isFinite(value) || value < 0 || value > max)
                throw new Error("invalid_mechanic_supply:" + name);
            if ((low !== null && value < low) || (high !== null && value > high)) {
                details.push(label + " " + value.toFixed(1) + " REQUIRES SERVICE");
                unresolved = true;
            }
        }
        const outcome = unresolved ? "OPEN" : repaired ? "REPAIRED" : inspectedStress ? "INSPECTED" : "NO_FINDINGS";
        const otherSystemReport = this.openPilotSquawks().some(entry =>
            entry.id !== report.id && entry.system === report.system);
        if (!unresolved) details.push(otherSystemReport
            ? "OTHER REPORTS FOR THIS SYSTEM REMAIN OPEN; NOT RELEASED"
            : inspectedStress ? "STRESS RETAINED; NO AUTOMATIC CLEARANCE" : "REPORTED SYSTEM RETURNED TO SERVICE");
        const encoded = encodeURIComponent(details.join(" | ")).replace(/~/g, "%7E");
        if (encoded.length > 800) throw new Error("mechanic_report_too_long");
        this.recordLog("MECHANIC_REPORT:" + report.id + ":" + outcome + ":" + encoded, true);
        if (!unresolved) {
            this.recordLog((otherSystemReport || inspectedStress ? "ITEM INSP " : "ITEM RETURNED TO SERVICE: ") +
                report.system.replace(/_/g, " ") +
                (otherSystemReport ? ": OTHER SQUAWKS OPEN; NOT RELEASED" :
                    inspectedStress ? ": STRESS RETAINED; NO AUTOMATIC CLEARANCE" : "; REPORTED SYSTEM ONLY"), true);
            this.recordLog("PILOT_SQK_REQUEST:" + report.id + ":CLOSE:" + report.id, true);
        }
    }

    performScheduledInspection(request, automatic) {
        const owner = this._automaticOwner;
        const supplyWork = request === 1 ? null : this.scheduledSupplyWork();
        if (automatic && supplyWork && supplyWork.reasons.length)
            throw new Error("scheduled_supply_work_not_ready");
        if (request === 1) {
            this.preflightSigned = true;
            owner.set("L:Lovis_Inspection_Preflight_Signed", "bool", 1);
        } else {
            for (const [interval, field] of [[25, "Hours_Since_Insp"], [50, "Hours_Since_50Hr_Insp"],
                [100, "Hours_Since_100Hr_Insp"]])
                if (interval <= request) owner.set("L:Lovis_" + field, "number", 0);
        }
        this.recordLog((automatic ? "AUTOMATIC " : "") + (request === 1 ? "PREFLIGHT" : request + "-HR") +
            (automatic ? " INSP SIGNED; FINDINGS AND TARGETED WORK FOLLOW" :
                " INSP SIGNED; FINDINGS FOLLOW; NO REPAIRS"), true);
        const inspected = owner.meta.maintenanceItems.filter(entry =>
            request !== 1 && (!entry.classic || this.aircraftVariant === "classic") &&
            this.inspectionInterval(entry) <= request);
        for (const entry of inspected) this.recordLog("INSP " + this.maintenanceFinding(entry));
        for (const entry of owner.meta.serviceItems) this.recordLog("INSP " + this.supplyFinding(entry));
        let unresolved = false;
        for (const entry of inspected) {
            const finding = this.inspectionFault(entry);
            if (automatic && finding.fault && !finding.minorEngineStress)
                this.repairMechanicItem(entry, finding.mask);
            else
                this.recordInspectedCondition(entry);
            const after = this.inspectionFault(entry);
            if (after.fault || after.nativeUnowned || after.nativeFailed) unresolved = true;
        }
        if (automatic) {
            for (const item of this.mechanicElectricalItems()) {
                if (!this.mechanicElectricalSupplyFault(item)) continue;
                if (!this.elecFire && this.supplyServiceReady(item)) this.repairMechanicSupply(item);
                else unresolved = true;
            }
            for (const item of supplyWork ? supplyWork.pending : []) {
                if (item.field === "Battery_Charge_Pct")
                    throw new Error("scheduled_battery_service_incomplete");
                owner.set("L:Lovis_" + item.field, "number", item.target);
                this.recordLog("SCHEDULED SUPPLY SERVICE: " + item.field, true);
            }
        }
        const supplies = [["BATTERY RESERVE %", "Battery_Charge_Pct"], ["CO2 BOTTLE USED", "CO2_Bottle_Used"]];
        if (this.airframe === "C-47")
            supplies.push(["PILOT OXYGEN L", "Oxy1_Usable_L"], ["COPILOT OXYGEN L", "Oxy2_Usable_L"]);
        for (const [label, field] of supplies) {
            const value = owner.get("L:Lovis_" + field, "number");
            if (!Number.isFinite(value) || value < 0) throw new Error("invalid_inspection_supply:" + field);
            this.recordLog("INSP " + label + ": " + value.toFixed(1));
        }
        if (supplyWork) this.recordLog("INSPECTION_SUPPLIES:" + this.airframe, true);
        if (inspected.length) {
            this.recordLog(request + "-HR INSP " +
                (unresolved || this.openPilotSquawks().length ? "FINDINGS REQUIRE REVIEW; NOT RELEASED" :
                    "INSPECTED COMPONENTS RETURNED TO SERVICE") + "; MODELED SCOPE ONLY", true);
        }
    }

    checkAutomaticInspection() {
        const owner = this._automaticOwner;
        const cycle = this.eventLog.find(item => item.includes(" AUTO_INSP_CYCLE:"));
        const armed = !!cycle && cycle.endsWith(" AUTO_INSP_CYCLE:ARMED");
        const running = [1, 2].some(id => owner.get("GENERAL ENG COMBUSTION:" + id, "bool") === 1);
        if (!armed && running) {
            this.recordLog("AUTO_INSP_CYCLE:ARMED", true);
        } else if (armed && !running && this.parkedServiceReady()) {
            const due = [[100, "Hours_Since_100Hr_Insp"], [50, "Hours_Since_50Hr_Insp"],
                [25, "Hours_Since_Insp"]].find(([interval, field]) => {
                    const age = owner.get("L:Lovis_" + field, "number");
                    if (!Number.isFinite(age) || age < 0) throw new Error("invalid_inspection_age:" + field);
                    return age >= interval;
                });
            if (due) {
                const supplyWork = this.scheduledSupplyWork();
                if (supplyWork.reasons.length) {
                    if (owner.get("L:Lovis_Cmd_Service_Battery", "bool") === 1)
                        owner.set("L:Lovis_Cmd_Service_Battery", "bool", 0);
                    const message = "AUTO_INSP_SUPPLY_WAIT:" + supplyWork.reasons.join("; ");
                    const previous = this.eventLog.find(line => line.includes(" AUTO_INSP_SUPPLY_WAIT:"));
                    if (!previous || !previous.endsWith(" " + message)) this.recordLog(message, true);
                    return true;
                }
                if (supplyWork.pending.some(item => item.field === "Battery_Charge_Pct")) {
                    const command = owner.get("L:Lovis_Cmd_Service_Battery", "bool");
                    if (command !== 0 && command !== 1) throw new Error("invalid_scheduled_battery_command");
                    if (command === 0) {
                        owner.set("L:Lovis_Cmd_Service_Battery", "bool", 1);
                        this.scheduledBatteryRequestFrame = true;
                        this.recordLog("AUTO_INSP_SUPPLY_WAIT:SHIP BATTERY CHARGING", true);
                    }
                    return true;
                }
                const electricalFault = owner.meta.maintenanceItems.some(item =>
                    /^Gen[12]$/.test(item.health || "") && this.inspectionInterval(item) <= due[0] &&
                    this.inspectionFault(item).fault) ||
                    this.elecFire || this.mechanicElectricalItems().some(item => this.mechanicElectricalSupplyFault(item));
                if (electricalFault) {
                    if (!this.mechanicPowerReady("AUTO")) return true;
                    owner.mechanicDeadBusGuard();
                }
                this.performScheduledInspection(due[0], true);
            }
            this.recordLog("AUTO_INSP_CYCLE:DONE", true);
        }
        return false;
    }

    checkInspectionActions() {
        const owner = this._automaticOwner;
        if (!this.checkAutomaticInspection()) this.checkPilotSquawkWork();
        owner.set("L:Lovis_Inspection_Preflight_Signed", "bool", this.preflightSigned ? 1 : 0);
        for (const [command, kind] of [["Inspection", "inspection"], ["Item_Work", "item"], ["Supply_Work", "supply"]]) {
            const name = "L:Lovis_Cmd_" + command;
            const request = owner.get(name, "number");
            if (request === 0) continue;
            owner.set(name, "number", 0);
            const receipt = owner.get("L:Lovis_" + command + "_Receipt", "number");
            if (!Number.isSafeInteger(receipt) || receipt < 0 || receipt >= Number.MAX_SAFE_INTEGER)
                throw new Error("invalid_maintenance_receipt:" + command);
            owner.set("L:Lovis_" + command + "_Receipt", "number", receipt + 1);
            let status = -1;
            if (this.parkedServiceReady()) {
                const items = kind === "supply" ? owner.meta.serviceItems : owner.meta.maintenanceItems;
                const repair = kind !== "inspection" && request > 100;
                const item = Number.isInteger(request) ? items[request - (repair ? 101 : 1)] : null;
                if (kind === "inspection" && [1, 25, 50, 100].includes(request)) {
                    this.performScheduledInspection(request, false);
                    status = 1;
                } else if (kind === "item" && item && (!item.classic || this.aircraftVariant === "classic")) {
                    this.recordLog("ITEM INSP " + this.maintenanceFinding(item), true);
                    if (repair) this.overhaulMaintenanceItem(item);
                    else this.recordInspectedCondition(item);
                    const finding = this.inspectionFault(item);
                    this.recordLog("ITEM INSP " + item.label + ": " +
                        (finding.fault || finding.nativeUnowned ? "FINDING REQUIRES REVIEW; NOT RELEASED" :
                            "RETURNED TO SERVICE") + "; MODELED COMPONENT ONLY", true);
                    status = repair ? 2 : 1;
                } else if (kind === "supply" && item) {
                    if (repair && !this.supplyServiceReady(item)) {
                        owner.set("L:Lovis_" + command + "_Status", "number", -1);
                        continue;
                    }
                    this.recordLog("SUPPLY INSP " + this.supplyFinding(item), true);
                    if (repair) {
                        for (const name of Object.keys(item.values))
                            owner.set("L:Lovis_" + name, "number", item.values[name]);
                        for (const [name, bit] of Object.entries(item.clearFaults || {}))
                            this.clearFaultBit("L:Lovis_Fault_" + name, bit);
                        if (item.transient === "frost") {
                            if (this.coldWeather) {
                                this.coldWeather.frost = 0; this.coldWeather.seeding = false; this.coldWeather.holdover = 1800;
                            }
                            owner.set("L:Lovis_Airframe_Frost", "number", 0);
                            owner.set("L:Lovis_Frost_Holdover_Sec", "number", this.coldWeather ? 1800 : 0);
                        }
                        this.recordLog("SUPPLY SVC " + item.label + ": " + item.action + "; SELECTED ITEM ONLY");
                    }
                    status = repair ? 2 : 1;
                } else {
                    status = -2;
                }
            }
            owner.set("L:Lovis_" + command + "_Status", "number", status);
        }
        if (owner.get("L:Lovis_Cmd_Reset_Insp", "bool")) {
            owner.set("L:Lovis_Cmd_Reset_Insp", "bool", 0);
            owner.set("L:Lovis_Inspection_Status", "number", -3);
        }
    }

    checkWearActions() {
        const owner = this._automaticOwner;
        const groups = ["Global", "Engines", "Propellers", "Electrical", "Hydraulics",
            "Brakes", "Vacuum", "Deice", "Tires"];
        for (const command of ["Wear_Settings", "Wear_Preset", "Wear_Enabled", "Wear_Reset"]) {
            const request = owner.get("L:Lovis_Cmd_" + command, "number");
            if (request === 0) continue;
            owner.set("L:Lovis_Cmd_" + command, "number", 0);
            const receipt = owner.get("L:Lovis_" + command + "_Receipt", "number");
            if (!Number.isSafeInteger(receipt) || receipt < 0 || receipt >= Number.MAX_SAFE_INTEGER)
                throw new Error("invalid_wear_receipt:" + command);
            owner.set("L:Lovis_" + command + "_Receipt", "number", receipt + 1);
            let status = -1;
            if (command === "Wear_Enabled" && (request === 1 || request === 2) && this.parkedServiceReady()) {
                owner.set("L:Lovis_Wear_Enabled", "number", request === 2 ? 1 : 0);
                this.recordLog("WEAR ACCUMULATION " + (request === 2 ? "ENABLED" : "DISABLED") +
                    "; EXISTING CONDITION AND FAULTS RETAINED", true);
                status = 1;
            } else if (command === "Wear_Reset" && request === 1 && !this.wearEnabled() &&
                this.parkedServiceReady() && this.supplyServiceReady({ values: {}, deadBus: true })) {
                owner.mechanicDeadBusGuard();
                for (const item of owner.meta.maintenanceItems)
                    if (item.health) owner.set("L:Lovis_Wear_" + item.health + "_Health", "number", 100);
                for (const side of ["Left", "Right", "Tail"])
                    owner.set("L:Lovis_Tire_" + side + "_Health", "number", 100);
                for (const field of ["Fault_Eng1", "Fault_Eng2", "Fault_Sys", "Plug_Foul_1", "Plug_Foul_2",
                    "Fire_Eng1", "Fire_Eng2", "Fail_Eng1", "Fail_Eng2", "Fail_EngFPump1", "Fail_EngFPump2",
                    "Fail_Gen1", "Fail_Gen2", "Fail_GenReg1", "Fail_GenReg2", "Gen1_Relay_Tripped",
                    "Gen2_Relay_Tripped", "Fail_Vac", "Fail_BrakeL", "Fail_BrakeR", "Fail_Starter1", "Fail_Starter2"])
                    owner.set("L:Lovis_" + field, "number", 0);
                for (const id of [1, 2]) owner.set("L:eng" + id + "failcount", "number", 0);
                owner.set("L:Lovis_Gyro_Wear", "number", 0);
                owner.set("L:Lovis_Gyro_Seized", "bool", 0);
                this.elecFire = null;
                this.frozenBatteryLoadDamage = 0;
                this.recordLog("WEAR RESET: MODELED CONDITION RESTORED AND LOVIS FAULTS CLEARED; " +
                    "SUPPLIES, HISTORY AND UNOWNED NATIVE FAILURES RETAINED", true);
                status = 1;
            } else if (this.parkedServiceReady() && Number.isInteger(request)) {
                if (command === "Wear_Settings") {
                    const code = request - 1, index = Math.floor(code / 5), rate = code % 5;
                    if (index >= 0 && index < groups.length && rate >= 0 && rate <= (index ? 4 : 3)) {
                        owner.set("L:Lovis_WearRate_" + groups[index], "number", rate);
                        this.recordLog("WEAR RATE " + groups[index].toUpperCase() + " SETTING " + rate, true);
                        status = 1;
                    } else status = -2;
                } else status = -2;
            }
            owner.set("L:Lovis_" + command + "_Status", "number", status);
        }
    }

 checkCockpitActions(dt) {
     this.checkInspectionActions();
     this.checkWearActions();
     const owner = this._automaticOwner;
     const groundSpeed = owner.get("GROUND VELOCITY", "knots");
     if (!Number.isFinite(groundSpeed) || groundSpeed < 0) throw new Error("invalid_fuel_puddle_ground_speed");
     if (owner.meta.parkedLeakEnabled) for (const id of [1, 2]) {
         const stored = suffix => owner.get("L:Lovis_Parked_Ground" + id + suffix, "number");
         if (groundSpeed > 0.1) for (const suffix of ["_Oil_Gal", "_Nacelle_Fuel_Gal", "_Selector_Fuel_Gal"])
             owner.set("L:Lovis_Parked_Ground" + id + suffix, "number", 0);
         owner.set("L:Lovis_Fuel_Puddle_" + id, "number", Math.min(100, stored("_Selector_Fuel_Gal") / 2));
         owner.set("L:Lovis_Oil_Puddle_" + id, "number", stored("_Oil_Gal") + stored("_Nacelle_Fuel_Gal"));
         owner.set("L:Lovis_Oil_Pan_Content_" + id, "number",
             owner.get("L:Lovis_Parked_Pan" + id + "_Oil_Gal", "number") +
             owner.get("L:Lovis_Parked_Pan" + id + "_Fuel_Gal", "number"));
     }
     for (const id of [1, 2]) {
         const puddle = "L:Lovis_Fuel_Puddle_" + id;
         const request = puddle + "_Clean_Request";
         const value = owner.get(puddle, "number");
         const action = owner.get(request, "number");
         if (!Number.isFinite(value) || value < 0 || value > 100 || (action !== 0 && action !== 1))
             throw new Error("invalid_fuel_puddle_state:" + id);
         if (groundSpeed > 0.1 && value !== 0) owner.set(puddle, "number", 0);
         if (action === 1) {
             owner.set(request, "number", 0);
             const allowed = groundSpeed <= 0.1 && this.parkedServiceReady();
             if (allowed && value !== 0) owner.set(puddle, "number", 0);
             if (allowed && owner.meta.parkedLeakEnabled) {
                 for (const suffix of ["_Oil_Gal", "_Nacelle_Fuel_Gal", "_Selector_Fuel_Gal"])
                     owner.set("L:Lovis_Parked_Ground" + id + suffix, "number", 0);
                 owner.set("L:Lovis_Oil_Puddle_" + id, "number", 0);
                 this.recordLog("GROUND SPILL CLEANED ENGINE " + id);
             }
             owner.set(puddle + "_Clean_Status", "number", allowed ? 1 : -1);
         }
     }
     if (this._automaticOwner.get("L:Lovis_Cmd_Refill_Oxygen", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Refill_Oxygen", "bool", 0);
         const receipt = this._automaticOwner.get("L:Lovis_Oxygen_Service_Receipt", "number");
         if (!Number.isSafeInteger(receipt) || receipt < 0 || receipt >= Number.MAX_SAFE_INTEGER)
             throw new Error("invalid_oxygen_service_receipt");
         this._automaticOwner.set("L:Lovis_Oxygen_Service_Receipt", "number", receipt + 1);
         if (!this.oxygenRefillReady()) {
             this._automaticOwner.set("L:Lovis_Oxygen_Service_Status", "number", -1);
         } else {
             for (const id of [1, 2])
                 this._automaticOwner.set("L:Lovis_Oxy" + id + "_Usable_L", "number", 821.18855232 * (id === 1 ? 1 : 4));
             this._automaticOwner.set("L:Lovis_Oxygen_Service_Status", "number", 1);
             this.recordLog("OXYGEN SVC: PILOT & COPILOT BANKS REFILLED");
         }
     }
     let fireDoor = this._automaticOwner.get("L:Fire_door", "bool");
     let extPull = this._automaticOwner.get("L:ExtinguisherPULL", "bool");
     let co2Used = this._automaticOwner.get("L:Lovis_CO2_Bottle_Used", "bool");
     const freshPull = this.fireControlOwner === this._automaticOwner && this.lastExtinguisherPull === 0 && extPull === 1;
     if (this.fireControlOwner !== this._automaticOwner && extPull && !co2Used)
         console.warn("LoVis ignored an extinguisher handle already pulled at owner activation");
     this.fireControlOwner = this._automaticOwner;
     this.lastExtinguisherPull = extPull;
     if (fireDoor && freshPull && !co2Used) {
         let sel = Math.round(this._automaticOwner.get("L:ExtinguisherSelector", "number"));
         if (sel === 0) this._automaticOwner.set("L:Lovis_Fire_Eng1", "bool", 0);
         else this._automaticOwner.set("L:Lovis_Fire_Eng2", "bool", 0);
         this._automaticOwner.set("L:Lovis_CO2_Bottle_Used", "bool", 1);
         this.recordLog("CO2 DISCHARGED");
     }

     let onGround = this._automaticOwner.get("SIM ON GROUND", "bool");
     let rpm1 = this._automaticOwner.get("GENERAL ENG RPM:1", "rpm");
     let rpm2 = this._automaticOwner.get("GENERAL ENG RPM:2", "rpm");
     let pBrake = this._automaticOwner.get("BRAKE PARKING INDICATOR", "bool");
     if (onGround !== 1 || rpm1 >= 50 || rpm2 >= 50 || pBrake !== 1) {
         for (const id of ["Oil1", "Oil2", "Hyd", "Battery"]) {
             const command = "L:Lovis_Cmd_Service_" + id;
             if (this._automaticOwner.get(command, "bool") === 1) {
                 this._automaticOwner.set(command, "bool", 0);
                 this.recordLog("LINE SVC " + id + ": STOPPED - RAMP CONDITIONS");
             }
         }
         return;
     }

     const legacyService = this._automaticOwner.get("L:Lovis_Service_Aircraft", "bool");
     if (legacyService) {
         if ([1, 2].some(engine =>
             this._automaticOwner.get("GENERAL ENG COMBUSTION:" + engine, "bool") ||
             this._automaticOwner.get("GENERAL ENG STARTER:" + engine, "bool") ||
             this._automaticOwner.get("GENERAL ENG STARTER ACTIVE:" + engine, "bool"))) return;
         let o1 = this.clampVar("L:Lovis_Eng1_Oil_Gal", 5.0 * dt, 5.0, 29.0);
         let o2 = this.clampVar("L:Lovis_Eng2_Oil_Gal", 5.0 * dt, 5.0, 29.0);
         let hy = this.clampVar("L:Lovis_Hyd_Fluid_Pct", 15.0 * dt, 10.0, 100.0);
         let bt = this.clampVar("L:Lovis_Battery_Charge_Pct", 15.0 * dt, 0.0, 100.0);
         this._automaticOwner.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", "percent", bt);
         if (o1 >= 28.95 && o2 >= 28.95 && hy >= 99.8 && bt >= 99.8) {
             this._automaticOwner.set("L:Lovis_Service_Aircraft", "bool", 0);
             this.recordLog("LINE SVC: FLUIDS & BAT");
         }
     }

     const individualServices = [
         ["Oil1", "L:Lovis_Eng1_Oil_Gal", 5, 5, 29, 28.95, "ENGINE 1 OIL"],
         ["Oil2", "L:Lovis_Eng2_Oil_Gal", 5, 5, 29, 28.95, "ENGINE 2 OIL"],
         ["Hyd", "L:Lovis_Hyd_Fluid_Pct", 15, 10, 100, 99.8, "HYD RESERVE"],
         ["Battery", "L:Lovis_Battery_Charge_Pct", 15, 0, 100, 99.8, "SHIP BATTERY"]
     ];
     for (const [id, field, rate, min, max, complete, label] of individualServices) {
         const command = "L:Lovis_Cmd_Service_" + id;
         if (this._automaticOwner.get(command, "bool") !== 1) continue;
         if (id === "Battery" && this.scheduledBatteryRequestFrame) {
             this.scheduledBatteryRequestFrame = false;
             continue;
         }
         if (legacyService) continue;
         const moving = this._automaticOwner.get("GROUND VELOCITY", "knots");
         const safe = this._automaticOwner.get("MOTION SIMULATION", "bool") === 1 &&
             moving >= 0 && moving < 0.5 && [1, 2].every(engine =>
                 this._automaticOwner.get("GENERAL ENG RPM:" + engine, "rpm") === 0 &&
                 this._automaticOwner.get("GENERAL ENG COMBUSTION:" + engine, "bool") === 0 &&
                 this._automaticOwner.get("GENERAL ENG STARTER:" + engine, "bool") === 0 &&
                 this._automaticOwner.get("GENERAL ENG STARTER ACTIVE:" + engine, "bool") === 0);
         if (!safe) {
             this._automaticOwner.set(command, "bool", 0);
             this.recordLog("LINE SVC " + label + ": STOPPED - RAMP CONDITIONS");
             continue;
         }
         const value = this.clampVar(field, rate * dt, min, max);
         if (id === "Battery")
             this._automaticOwner.set("A:ELECTRICAL BATTERY LEVEL:Main_Battery", "percent", value);
         if (value >= complete) {
             this._automaticOwner.set(command, "bool", 0);
             this.recordLog("LINE SVC " + label + ": COMPLETE");
         }
     }

     if (this._automaticOwner.get("L:Lovis_Cmd_Overhaul_Eng", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Overhaul_Eng", "bool", 0);
         ["Eng1", "Eng2", "Prop1", "Prop2", "Gen1", "Gen2", "FuelPump1", "FuelPump2",
          "Magneto1", "Magneto2"].forEach(k => this._automaticOwner.set("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         ["Plug_Foul_1", "Plug_Foul_2", "Carb_Ice_1", "Carb_Ice_2", "Fire_Eng1", "Fire_Eng2",
          "Fail_Gen1", "Fail_Gen2", "Fail_GenReg1", "Fail_GenReg2", "Gen1_Relay_Tripped", "Gen2_Relay_Tripped",
          "Fail_Eng1", "Fail_Eng2", "Fail_EngFPump1", "Fail_EngFPump2"].forEach(k => this._automaticOwner.set("L:Lovis_" + k, "number", 0));
         for (const id of [1, 2]) {
             const name = "L:Lovis_Fault_Eng" + id;
             this._automaticOwner.set(name, "number", this._automaticOwner.get(name, "number") & 4096);
         }
         for (const item of this._automaticOwner.meta.maintenanceItems)
             if (["Eng1", "Eng2", "Prop1", "Prop2", "Gen1", "Gen2", "FuelPump1", "FuelPump2", "Magneto1", "Magneto2"].includes(item.health))
                 this.recordInspectedCondition(item);
         ["eng1failcount", "eng2failcount"].forEach(k => this._automaticOwner.set("L:" + k, "number", 0));
         this.recordLog("ENGINE & PROP OVERHAUL");
         for (let index = 0; index < 10; index++) this.resetItemTime(index);
         for (let engine = 1; engine <= 2; engine++) {
             if (this._automaticOwner.get("ENG FAILED:" + engine, "bool") &&
                 !this._automaticOwner.get("L:Lovis_Eng" + engine + "_Failure_Owned", "bool")) {
                 this.recordLog("ENG" + engine + " UNOWNED NATIVE FAILURE RETAINED");
             }
         }
     }

     if (this._automaticOwner.get("L:Lovis_Cmd_Overhaul_Sys", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Overhaul_Sys", "bool", 0);
         ["Flap", "Gear", "Hyd", "HydPump1", "HydPump2", "Vac", "Brakes", "Boots"].forEach(k => this._automaticOwner.set("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         this._automaticOwner.set("L:Lovis_Boots_Operating_Hours", "number", 0);
         ["CO2_Bottle_Used", "Fault_Sys", "Fail_Vac", "Fail_BrakeL", "Fail_BrakeR"].forEach(k => this._automaticOwner.set("L:Lovis_" + k, "number", 0));
         for (const item of this._automaticOwner.meta.maintenanceItems)
             if (["Flap", "Gear", "Hyd", "HydPump1", "HydPump2", "Vac", "Brakes", "Boots"].includes(item.health))
                 this.recordInspectedCondition(item);
         this.recordLog("AIRFRAME & SYS OVERHAUL; DEICE BOOTS RENEWED");
         for (let index = 10; index < 15; index++) this.resetItemTime(index);
     }

 }


    Update() {
        super.Update();
        if (!this._automaticOwner) {
            this._automaticOwner = window.LovisAutomaticOwnerBrowser20261122.attach(this);
        }
        this.updateFailureEffects();
        const preheatDt = (this.deltaTime && !isNaN(this.deltaTime)) ? this.deltaTime / 1000 : 0.05;
        this.updateCartAvailability(preheatDt);
        this.updateGustLocks(preheatDt);
        this.updatePreheat(preheatDt);
        this.updateParking(preheatDt);
        this.updateFlightLog(preheatDt);
        if (this.failureEffectsPhase !== "ready") return;
        var dt = (this.deltaTime && !isNaN(this.deltaTime)) ? this.deltaTime / 1000 : 0.05;
        const cockpitReadyForSperry = this._automaticOwner.controlReady &&
            this._automaticOwner.owner.phase === "ready" && !this._automaticOwner.owner.pending;
        this._automaticOwner.pump(dt);
        if (this.aircraftVariant === "classic") {
            if (this._sperryCleanup || this._sperryCleanupFailed) return;
            if (!this._sperry) {
                if (!cockpitReadyForSperry) return;
                this._sperryDisabled = false;
                const controller = new window.LovisSperryController({
                    get: (name, unit) => SimVar.GetSimVarValue(
                        name === "E:SIMULATION TIME" ? "L:Lovis_Sperry_Clock" : name, unit),
                    set: (name, unit, value) => {
                        const result = name.startsWith("K:") ?
                            Coherent.call("TRIGGER_KEY_EVENT", name.slice(2), true, value, 0, 0) :
                            SimVar.SetSimVarValue(name, unit, value);
                        result.catch(error => controller.fail(error));
                    },
                    report: message => console.error("LoVis Sperry: " + message)
                });
                this._sperry = controller;
                this._sperryDisconnect = window.LovisSperryController.connectInputs(this._sperry, {
                    listen: (name, ready) => RegisterViewListener(name, ready),
                    on: (name, handler) => Coherent.on(name, handler),
                    off: (name, handler) => Coherent.off(name, handler),
                    call: (...args) => Coherent.call(...args)
                });
            }
            try { this._sperry.update(); }
            catch (error) { this._sperry.fail(error); }
        } else if (this.aircraftVariant === "retrofit" && !this._sperryDisabled) {
            this.disconnectSperry();
            this._sperryDisabled = true;
            SimVar.SetSimVarValue("L:Lovis_Sperry_Installed", "bool", 0)
                .catch(error => console.error("LoVis Sperry inactive marker: " + error));
        }
    }
    disconnectSperry() {
        const disconnect = this._sperryDisconnect;
        this._sperryDisconnect = null;
        this._sperry = null;
        if (disconnect) this._sperryCleanup = disconnect()
            .catch(error => {
                this._sperryCleanupFailed = true;
                console.error("LoVis Sperry input disconnect: " + error);
            })
            .finally(() => { this._sperryCleanup = null; });
    }
    disconnectedCallback() {
        this.preheatDisconnected = true;
        this.preheat = null;
        this.preheatRetained = null;
        this.disconnectSperry();
        if (typeof super.disconnectedCallback === "function") super.disconnectedCallback();
    }
}
registerInstrument("lovis-persistence", LovisPersistence);
