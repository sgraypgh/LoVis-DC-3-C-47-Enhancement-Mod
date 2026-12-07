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
        this.takeoffPowerSeconds = [0, 0];
        this.takeoffRecoverySeconds = [0, 0];
        this.propOverspeedSeconds = [0, 0];
        this.eventLog = [];
        this.failureEffectsPhase = "initialize";
        this.failureEffectsPending = false;
        this.preheatInitialized = false;
        this.preheatPending = false;
        this.preheatTimer = 0;
        this.preheatReceipt = 0;
        this.preheat = null;
        this.preheatDisconnected = false;
        this.preheatRetained = null;
        this.cartAvailability = null;
        this.cartAvailabilityPending = false;
        this.cartAvailabilityFailed = false;
        this.cartAvailabilityTimer = 0;
        this.cartAvailabilityReceipt = 0;

        this.fluidVars = [
            { name: "L:Lovis_Eng1_Oil_Gal", key: "LOVIS_DC3_OIL1", defaultVal: 29.0 },
            { name: "L:Lovis_Eng2_Oil_Gal", key: "LOVIS_DC3_OIL2", defaultVal: 29.0 },
            { name: "L:Lovis_Hyd_Fluid_Pct", key: "LOVIS_DC3_HYD", defaultVal: 100.0 },
            { name: "L:Lovis_Battery_Charge_Pct", key: "LOVIS_DC3_BAT", defaultVal: 100.0 }
        ];

        this.healthVars = [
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
            { name: "L:Lovis_Plug_Foul_1", key: "LOVIS_DC3_PLG1", defaultVal: 0.0 },
            { name: "L:Lovis_Plug_Foul_2", key: "LOVIS_DC3_PLG2", defaultVal: 0.0 },
            { name: "L:Lovis_Carb_Ice_1", key: "LOVIS_DC3_CICE1", defaultVal: 0.0 },
            { name: "L:Lovis_Carb_Ice_2", key: "LOVIS_DC3_CICE2", defaultVal: 0.0 },
            { name: "L:Lovis_Hours_Since_Insp", key: "LOVIS_DC3_INSP_HRS", defaultVal: 0.0 },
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
            if (rpm < 0) throw new Error("invalid_preheat_rpm:" + engine);
            const combustion = bit("GENERAL ENG COMBUSTION:" + engine);
            const starter = bit("GENERAL ENG STARTER:" + engine);
            const active = bit("GENERAL ENG STARTER ACTIVE:" + engine);
            if (rpm >= 1 || combustion || starter || active) stopped = false;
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
        if (this.cartAvailabilityPending || this.cartAvailabilityFailed) return;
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

    async preheatStop(status) {
        this.preheat = null;
        if (status === 3) await this.preheatSet("Connected", 0);
        await this.preheatSet("Status", status);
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
                await this.preheatSet("Status", 0);
                this.preheatInitialized = true;
                return;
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
                if (!this.preheatSafe()) {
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
            if (!this.preheatSafe()) {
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
                if (cancelled || !this.preheatSafe()) {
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
            if (cancelled || !this.preheatSafe()) {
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

    failureEffectsNativeActive() {
        return ["Fail_Vac_Applied", "Fail_BrakeL_Applied", "Fail_BrakeR_Applied",
            "Eng1_Failure_Owned", "Eng2_Failure_Owned"]
            .some(name => this.readFailureEffectsBit(name) === 1);
    }

    failureEffectsRecordedNativeFault() {
        return ["Fail_Vac", "Fail_BrakeL", "Fail_BrakeR"]
            .some(name => this.readFailureEffectsBit(name) === 1);
    }

    async beginFailureEffectsChange(target, initial) {
        this.failureEffectsPending = true;
        try {
            if (!initial) await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            for (const name of ["Eng1", "Eng2", "Maintenance"])
                await this.setFailureEffectsVar("FailureEffects_" + name + "_Ack", 0);
            await this.setFailureEffectsVar("FailureEffects_Freeze", 1);
            await this.setFailureEffectsVar("FailureEffects_Status", 3);
            this.failureEffectsChange = { target, initial, started: Date.now() };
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
            if (change.target === 1 && this.failureEffectsNativeActive()) {
                this.failureEffectsDeferred = 1;
                await this.setFailureEffectsVar("FailureEffects_Status", 4);
            } else if (change.target === 0 && this.readFailureEffectsBit("FailureEffects_Disabled") &&
                this.failureEffectsRecordedNativeFault()) {
                this.failureEffectsDeferred = 0;
                await this.setFailureEffectsVar("FailureEffects_Status", 6);
            } else {
                this.failureEffectsDeferred = null;
                if (!change.initial) {
                    const previous = this.readStore("LOVIS_FAILURE_EFFECTS_DISABLED");
                    try {
                        this.writeStore("LOVIS_FAILURE_EFFECTS_DISABLED", String(change.target));
                        if (String(this.readStore("LOVIS_FAILURE_EFFECTS_DISABLED")) !== String(change.target))
                            throw new Error("failure_effects_preference_not_confirmed");
                        await this.setFailureEffectsVar("FailureEffects_Disabled", change.target);
                    } catch (error) {
                        try {
                            this.writeStore("LOVIS_FAILURE_EFFECTS_DISABLED",
                                previous === null || previous === undefined || previous === "" ? "0" : String(previous));
                        } catch (rollbackError) {
                            console.error("LoVis failure-effects preference rollback failed", rollbackError);
                        }
                        throw error;
                    }
                } else {
                    await this.setFailureEffectsVar("FailureEffects_Disabled", change.target);
                }
                await this.setFailureEffectsVar("FailureEffects_Status", change.target === 1 ? 2 : 1);
            }
            this.failureEffectsChange = null;
            await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
            this.failureEffectsPhase = "ready";
        } catch (error) {
            console.error("LoVis failure-effects change failed", error);
            this.failureEffectsChange = null;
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
            const saved = this.readStore("LOVIS_FAILURE_EFFECTS_DISABLED");
            if (saved !== null && saved !== undefined && saved !== "" && String(saved) !== "0" && String(saved) !== "1")
                throw new Error("invalid_failure_effects_preference");
            await this.setFailureEffectsVar("FailureEffects_Request", 0);
            await this.setFailureEffectsVar("FailureEffects_Disabled", 0);
            if (String(saved) === "1") {
                this.failureEffectsPending = false;
                await this.beginFailureEffectsChange(1, true);
                if (this.failureEffectsChange) this.failureEffectsPhase = "initial-change";
            } else {
                await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
                await this.setFailureEffectsVar("FailureEffects_Status", 1);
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
                if (request !== 0 && request !== 1 && request !== 2)
                    throw new Error("invalid_failure_effects_request");
                if (request === 1 || request === 2) {
                    this.failureEffectsPending = true;
                    this.failureEffectsDeferred = null;
                    this.setFailureEffectsVar("FailureEffects_Request", 0)
                        .then(() => {
                            if (this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) {
                                this.failureEffectsPending = false;
                                return this.setFailureEffectsVar("FailureEffects_Status", 7);
                            }
                            return this.beginFailureEffectsChange(request === 2 ? 1 : 0, false);
                        })
                        .catch(error => {
                            this.failureEffectsPending = false;
                            console.error("LoVis failure-effects request failed", error);
                            return this.setFailureEffectsVar("FailureEffects_Status", 5);
                        });
                } else if (!(this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) &&
                    ((this.failureEffectsDeferred === 1 && !this.failureEffectsNativeActive()) ||
                    (this.failureEffectsDeferred === 0 && !this.failureEffectsRecordedNativeFault()))) {
                    const target = this.failureEffectsDeferred;
                    this.failureEffectsDeferred = null;
                    this.beginFailureEffectsChange(target, false);
                }
            } catch (error) {
                console.error("LoVis failure-effects request could not be read", error);
                this.failureEffectsPending = true;
                this.setFailureEffectsVar("FailureEffects_Status", 5)
                    .catch(writeError => console.error("LoVis failure-effects status could not be written", writeError));
            }
        }
    }

 recordLog(tag) {
     let hb = (this._automaticOwner.get("L:Lovis_Hobbs_Eng1", "number") || 0).toFixed(1);
     let cyc = Math.round(this._automaticOwner.get("L:Lovis_Landing_Cycles", "number") || 0);
     let entry = "H" + hb + " C" + cyc + " " + tag;
     if (this.eventLog.length === 0 || this.eventLog[0] !== entry) {
         this.eventLog.unshift(entry);
         if (this.eventLog.length > 250) {
             let oldest = this.eventLog.length - 1;
             const activeTest = this.eventLog.some(item => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(item));
             while (oldest > 0 && ((activeTest && this.eventLog[oldest].startsWith("LOVIS_GENERATOR_TEST:")) ||
                 this.eventLog[oldest].startsWith("LOVIS_FUEL_RESTORE:"))) oldest--;
             if (oldest === 0) throw new Error("active_generator_test_log_capacity");
             this.eventLog.splice(oldest, 1);
         }
         this.writeStore("LOVIS_DC3_MX_LOG", this.eventLog.join("~"));
         this._automaticOwner.set("L:Lovis_Log_Count", "number", this.eventLog.length);
     }
 }

 logEvent(code, val, tag) {
     this._automaticOwner.set("L:Lovis_Log_Code", "number", code);
     this._automaticOwner.set("L:Lovis_Log_Val", "number", val);
     this.recordLog(tag + ":" + Math.round(val));
 }

    clampVar(name, delta, minV, maxV) {
        let cur = this._automaticOwner.get(name, "number");
        if (!Number.isFinite(cur)) throw new Error("Invalid value for " + name);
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

    updateCarbIce(name, temperature, manifoldPressure, visibleMoist, humidity, dt) {
        if (!Number.isFinite(temperature)) throw new Error("Invalid carburetor temperature: " + name);
        if (temperature > 15) {
            this.clampVar(name, -2.5 * Math.min(1, (temperature - 15) / 15) * dt, 0, 100);
        } else if (visibleMoist && manifoldPressure < 25) {
            this.clampVar(name, 0.45 * dt, 0, 100);
        } else if (humidity > 65 && manifoldPressure < 23) {
            this.clampVar(name, 0.20 * dt, 0, 100);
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
        const limit = this.airframe === "C-47" ? 230 : 232;
        this.highChtSeconds[index] = running && temperature > limit ? this.highChtSeconds[index] + dt : 0;
        this._automaticOwner.set("L:Lovis_ContinuousChtLimit", "number", limit);
        this._automaticOwner.set("L:Lovis_Eng" + engine + "_HighCht_Seconds", "number", this.highChtSeconds[index]);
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
        const excess = Math.max(0, seconds - 5) - Math.max(0, previous - 5);
        if (excess > 0) {
            this.clampVar("L:Lovis_Wear_Prop" + engine + "_Health", -0.08 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 1);
            if (previous <= 5) this.logEvent(3, rpm, "PROP" + engine + "_RPM");
        }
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
        let humidity = this._automaticOwner.get("AMBIENT RELATIVE HUMIDITY", "percent");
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
        // Oil Burn (~0.30 gal/hr per engine scaled by RPM; doubles if Engine Health < 75%)
        if (comb1) {
            let h1 = readHealth("L:Lovis_Wear_Eng1_Health");
            this.clampVar("L:Lovis_Eng1_Oil_Gal", -(0.30 * (h1 < 75 ? 2.0 : 1.0) * (rpm1 / 2000.0) * dtHrs), 5.0, 29.0);
        }
        if (comb2) {
            let h2 = readHealth("L:Lovis_Wear_Eng2_Health");
            this.clampVar("L:Lovis_Eng2_Oil_Gal", -(0.30 * (h2 < 75 ? 2.0 : 1.0) * (rpm2 / 2000.0) * dtHrs), 5.0, 29.0);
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

        const flapMax = flapPct <= 30 ? 155 : flapPct <= 55 ? 114 : 112;
        if (flapPct > 5 && iasMph > flapMax + 0.000001) {
            this.clampVar("L:Lovis_Wear_Flap_Health", -(iasMph - flapMax) * 0.10 * dt, 10, 100);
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
        this.updateEngineTemperatureWear(1, comb1, oilT1, carbT1, mp1, dt);
        this.updateEngineTemperatureWear(2, comb2, oilT2, carbT2, mp2, dt);
        this.updateTakeoffPowerWear(1, comb1, sc1, mp1, dt);
        this.updateTakeoffPowerWear(2, comb2, sc2, mp2, dt);
        if (comb1) {
            this.clampVar("L:Lovis_Hours_Since_Insp", dtHrs, 0, 999);
            this.clampVar("L:Lovis_Wear_Eng1_Health", -0.08 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Gen1_Health", -0.10 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Vac_Health", -0.12 * dtHrs, 10, 100);
            this.updateCarbIce("L:Lovis_Carb_Ice_1", carbT1, mp1, visibleMoist, humidity, dt);

            // Preserve the former buildup branch's precedence over cleanup.
            if (rpm1 >= 1700 && mix1 < 0.75 && !(!onGround && cowl1 === 3 && mp1 < 18)) {
                let f1 = this.clampVar("L:Lovis_Plug_Foul_1", -3.5 * dt, 0, 100);
                if (f1 <= 25) this.clearFaultBit("L:Lovis_Fault_Eng1", 64);
            }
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
            if (!comb1) this.clampVar("L:Lovis_Hours_Since_Insp", dtHrs, 0, 999);
            this.clampVar("L:Lovis_Wear_Eng2_Health", -0.08 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Gen2_Health", -0.10 * dtHrs, 10, 100);
            this.updateCarbIce("L:Lovis_Carb_Ice_2", carbT2, mp2, visibleMoist, humidity, dt);

            if (rpm2 >= 1700 && mix2 < 0.75 && !(!onGround && cowl2 === 3 && mp2 < 18)) {
                let f2 = this.clampVar("L:Lovis_Plug_Foul_2", -3.5 * dt, 0, 100);
                if (f2 <= 25) this.clearFaultBit("L:Lovis_Fault_Eng2", 64);
            }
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
            let hrs = this._automaticOwner.get("L:Lovis_Hours_Since_Insp", "number");
            let hourlyProb = (hrs <= 1.0) ? 0.09 : (hrs > 10.0 ? 0.015 + ((hrs - 10.0) * 0.04) : 0.015);
            let tickProb = 1.0 - Math.pow(1.0 - Math.min(0.85, hourlyProb), dtHrs);
            if (Math.random() < tickProb) {
                let roll = Math.random() * 100;
                if (roll < 30) {
                    this.clampVar("L:Lovis_Hyd_Fluid_Pct", -25.0, 20, 100);
                    this.clampVar("L:Lovis_Wear_Hyd_Health", -10.0, 10, 100);
                    this.addFaultBit("L:Lovis_Fault_Sys", 4);
                } else if (roll < 50) {
                    // Generator faults are suspended until native power can be reconciled safely.
                } else if (roll < 65) {
                    let p = Math.random() < 0.5 ? 1 : 2;
                    this._automaticOwner.set("L:Lovis_Fail_EngFPump" + p, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + p, 32);
                } else if (roll < 80) {
                    this._automaticOwner.set("L:Lovis_Fail_Vac", "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 8);
                } else if (onGround) {
                    let side = Math.random() < 0.5 ? "L" : "R";
                    this._automaticOwner.set("L:Lovis_Fail_Brake" + side, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 16);
                } else {
                    let e = Math.random() < 0.5 ? 1 : 2;
                    this._automaticOwner.set("L:Lovis_Fail_Eng" + e, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + e, 2);
                }
            }
        }
    }

 checkCockpitActions(dt) {
     let fireDoor = this._automaticOwner.get("L:Fire_door", "bool");
     let extPull = this._automaticOwner.get("L:ExtinguisherPULL", "bool");
     let co2Used = this._automaticOwner.get("L:Lovis_CO2_Bottle_Used", "bool");
     if (fireDoor && extPull && !co2Used) {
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
     if (!onGround || rpm1 >= 50 || rpm2 >= 50 || !pBrake) return;

     if (this._automaticOwner.get("L:Lovis_Service_Aircraft", "bool")) {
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

     if (this._automaticOwner.get("L:Lovis_Cmd_Overhaul_Eng", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Overhaul_Eng", "bool", 0);
         ["Eng1", "Eng2", "Prop1", "Prop2", "Gen1", "Gen2"].forEach(k => this._automaticOwner.set("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         ["Plug_Foul_1", "Plug_Foul_2", "Carb_Ice_1", "Carb_Ice_2", "Fault_Eng1", "Fault_Eng2", "Fire_Eng1", "Fire_Eng2",
          "Fail_Gen1", "Fail_Gen2", "Fail_GenReg1", "Fail_GenReg2", "Gen1_Relay_Tripped", "Gen2_Relay_Tripped",
          "Fail_Eng1", "Fail_Eng2", "Fail_EngFPump1", "Fail_EngFPump2"].forEach(k => this._automaticOwner.set("L:Lovis_" + k, "number", 0));
         ["eng1failcount", "eng2failcount"].forEach(k => this._automaticOwner.set("L:" + k, "number", 0));
         this.recordLog("ENGINE & PROP OVERHAUL");
         for (let engine = 1; engine <= 2; engine++) {
             if (this._automaticOwner.get("ENG FAILED:" + engine, "bool") &&
                 !this._automaticOwner.get("L:Lovis_Eng" + engine + "_Failure_Owned", "bool")) {
                 this.recordLog("ENG" + engine + " UNOWNED NATIVE FAILURE RETAINED");
             }
         }
     }

     if (this._automaticOwner.get("L:Lovis_Cmd_Overhaul_Sys", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Overhaul_Sys", "bool", 0);
         ["Flap", "Gear", "Hyd", "Vac", "Brakes"].forEach(k => this._automaticOwner.set("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         ["CO2_Bottle_Used", "Fault_Sys", "Fail_Vac", "Fail_BrakeL", "Fail_BrakeR"].forEach(k => this._automaticOwner.set("L:Lovis_" + k, "number", 0));
         this.recordLog("AIRFRAME & SYS OVERHAUL");
     }

     if (this._automaticOwner.get("L:Lovis_Cmd_Reset_Insp", "bool")) {
         this._automaticOwner.set("L:Lovis_Cmd_Reset_Insp", "bool", 0);
         this._automaticOwner.set("L:Lovis_Hours_Since_Insp", "number", 0.0);
         this.recordLog("10-HR INSPECTION SIGNED");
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
        this.updatePreheat(preheatDt);
        if (this.failureEffectsPhase !== "ready") return;
        var dt = (this.deltaTime && !isNaN(this.deltaTime)) ? this.deltaTime / 1000 : 0.05;
        this._automaticOwner.pump(dt);
        if (this.aircraftVariant === "classic") {
            if (this._sperryCleanup || this._sperryCleanupFailed) return;
            if (!this._sperry) {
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
