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
        this.lowOilPressureSeconds = [0, 0];
        this.eventLog = [];
        this.preflightSigned = false;
        this.extendedAirborne = false;
        this.previousFuelQuantities = null;
        this.fireControlOwner = null;
        this.lastExtinguisherPull = null;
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
        this.coldWeather = null;
        this.brakeThermal = null;
        this.elecFire = null;

        this.fluidVars = [
            { name: "L:Lovis_Eng1_Oil_Gal", key: "LOVIS_DC3_OIL1", defaultVal: 29.0 },
            { name: "L:Lovis_Eng2_Oil_Gal", key: "LOVIS_DC3_OIL2", defaultVal: 29.0 },
            { name: "L:Lovis_Hyd_Fluid_Pct", key: "LOVIS_DC3_HYD", defaultVal: 100.0 },
            { name: "L:Lovis_Battery_Charge_Pct", key: "LOVIS_DC3_BAT", defaultVal: 100.0 },
            { name: "L:Lovis_Oxy1_Usable_L", key: "LOVIS_DC3_OXY1", defaultVal: 821.18855232 },
            { name: "L:Lovis_Oxy2_Usable_L", key: "LOVIS_DC3_OXY2", defaultVal: 821.18855232 * 4 }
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
            { name: "L:Lovis_Wear_Boots_Health", key: "LOVIS_DC3_H_BOOTS", defaultVal: 100.0 },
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
        const devices = ["Gust_Locks", "Pitot_Covers", "Gear_Pins", "Yoke_Bungee", "Oil_Pans"].concat(plugs);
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
                        states[device] = device !== "Oil_Pans" && !plugs.includes(device) &&
                            parked && (device !== "Gear_Pins" || gearDown()) ? 1 : 0;
                    save(states);
                } else {
                    const record = JSON.parse(saved);
                    const legacy = record && record.devices &&
                        plugs.every(device => !Object.prototype.hasOwnProperty.call(record.devices, device));
                    if (!record || record.version !== 1 || !record.devices ||
                        !devices.every(device => (legacy && plugs.includes(device)) ||
                            record.devices[device] === 0 || record.devices[device] === 1))
                        throw new Error("invalid_saved_safety_devices");
                    states = Object.assign({}, record.devices);
                    if (legacy) {
                        for (const device of plugs) states[device] = 0;
                        save(states);
                    }
                }
                this.gustLocksTitle = title;
                this.gustLocks = {};
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Receipt", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Chocks_Status", "number", 1);
                for (const device of devices) {
                    const installed = states[device];
                    this.gustLocks[device] = { installed, receipt: 0 };
                    await SimVar.SetSimVarValue(variable(device, "Request"), "number", 0);
                    await SimVar.SetSimVarValue(variable(device, "Receipt"), "number", 0);
                    await SimVar.SetSimVarValue(variable(device, "Installed"), "number", installed);
                    await SimVar.SetSimVarValue(variable(device, "Status"), "number", 1);
                }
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
                let allowed = device === "Oil_Pans" || plugs.includes(device) ? this.gustLockParked(true) : request === 1
                    ? this.gustLockParked(true) && (device !== "Gear_Pins" || gearDown())
                    : this.gustLockParked(false);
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

    failureEffectsNativeActive(mask = 31) {
        return [["Fail_Vac_Applied", 16], ["Fail_BrakeL_Applied", 8], ["Fail_BrakeR_Applied", 8],
            ["BrakeFadeL_Applied", 8], ["BrakeFadeR_Applied", 8],
            ["Eng1_Failure_Owned", 1], ["Eng2_Failure_Owned", 1]]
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
        for (const [index, group] of ["Engines", "Electrical", "Hydraulics", "Brakes", "Vacuum"].entries())
            await this.setFailureEffectsVar("FaultEffects_" + group + "_Enabled", (enabled & (1 << index)) ? 1 : 0);
        await this.setFailureEffectsVar("FaultEffects_SystemMask", mask);
        await this.setFailureEffectsVar("FaultEffects_EnabledMask", enabled);
        await this.setFailureEffectsVar("FailureEffects_Disabled", target);
    }

    async beginFailureEffectsChange(target, initial, mask = this.failureEffectsMask, confirmed = false) {
        this.failureEffectsPending = true;
        try {
            if (![0, 1].includes(target) || !Number.isInteger(mask) || mask < 0 || mask > 31)
                throw new Error("invalid_failure_effects_profile");
            if (!this.failureEffectsSafe(initial)) {
                await this.setFailureEffectsVar("FailureEffects_Status", 8);
                return;
            }
            if (this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) {
                await this.setFailureEffectsVar("FailureEffects_Status", 7);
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
                await this.setFailureEffectsVar("FailureEffects_Status", 8);
            } else {
                if (!change.initial) {
                    const key = "LOVIS_FAULT_EFFECTS_V1";
                    const previous = this.readStore(key);
                    const saved = JSON.stringify({ version: 1, disabled: change.target, mask: change.mask });
                    try {
                        this.writeStore(key, saved);
                        if (this.readStore(key) !== saved)
                            throw new Error("failure_effects_preference_not_confirmed");
                        await this.publishFailureEffects(change.target, change.mask);
                    } catch (error) {
                        try {
                            this.writeStore(key, previous || JSON.stringify({ version: 1, disabled: 1, mask: 31 }));
                        } catch (rollbackError) {
                            console.error("LoVis failure-effects preference rollback failed", rollbackError);
                        }
                        throw error;
                    }
                } else {
                    await this.publishFailureEffects(change.target, change.mask);
                }
                this.failureEffectsMask = change.mask;
                await this.setFailureEffectsVar("FailureEffects_Status",
                    this.failureEffectsNativeActive(change.target ? 31 : 31 & ~change.mask) ? 4 : change.target ? 2 : 1);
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
            const raw = this.readStore("LOVIS_FAULT_EFFECTS_V1");
            const saved = raw ? JSON.parse(raw) : { version: 1, disabled: 1, mask: 31 };
            if (!saved || saved.version !== 1 || ![0, 1].includes(saved.disabled) ||
                !Number.isInteger(saved.mask) || saved.mask < 0 || saved.mask > 31)
                throw new Error("invalid_failure_effects_preference");
            this.failureEffectsMask = saved.mask;
            await this.publishFailureEffects(1, saved.mask);
            await this.setFailureEffectsVar("FailureEffects_Request", 0);
            this.failureEffectsReceipt = 0;
            await this.setFailureEffectsVar("FaultEffects_Receipt", 0);
            if (saved.disabled === 0 && this.failureEffectsSafe(true)) {
                this.failureEffectsPending = false;
                await this.beginFailureEffectsChange(0, true, saved.mask, true);
                if (this.failureEffectsChange) this.failureEffectsPhase = "initial-change";
            } else {
                await this.setFailureEffectsVar("FailureEffects_Freeze", 0);
                await this.setFailureEffectsVar("FailureEffects_Status", saved.disabled === 0 ? 8 :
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
                    (request < 100 || request > 227)))
                    throw new Error("invalid_failure_effects_request");
                if (request !== 0) {
                    this.failureEffectsPending = true;
                    this.setFailureEffectsVar("FailureEffects_Request", 0)
                        .then(() => {
                            if (this._automaticOwner && this._automaticOwner.runningGeneratorAuthorization) {
                                this.failureEffectsPending = false;
                                return this.setFailureEffectsVar("FailureEffects_Status", 7);
                            }
                            const encoded = request - 100;
                            return this.beginFailureEffectsChange(request < 100 ? request === 2 ? 1 : 0 :
                                (encoded & 32) ? 0 : 1, false,
                                request < 100 ? this.failureEffectsMask : encoded & 31,
                                request >= 100 && (encoded & 64) !== 0);
                        })
                        .then(() => this.setFailureEffectsVar("FaultEffects_Receipt", ++this.failureEffectsReceipt))
                        .catch(error => {
                            this.failureEffectsPending = false;
                            console.error("LoVis failure-effects request failed", error);
                            return this.setFailureEffectsVar("FailureEffects_Status", 5);
                        });
                } else if (SimVar.GetSimVarValue("L:Lovis_FailureEffects_Status", "number") === 4) {
                    const disabled = this.readFailureEffectsBit("FailureEffects_Disabled");
                    if (!this.failureEffectsNativeActive(disabled ? 31 : 31 & ~this.failureEffectsMask))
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
                this.recordLog("HYDRAULIC WEAR: MAINTENANCE RESERVE LOSS; CONDITION " + health.toFixed(1) + "%");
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
            this.clampVar("L:Lovis_Wear_Prop" + engine + "_Health", -0.08 * excess, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng" + engine, 1);
            if (previous <= 30) this.logEvent(3, rpm, "PROP" + engine + "_RPM");
        }
    }

    updateEngineWearFailure(engine, running, manifoldPressure, dt) {
        if (!Number.isFinite(dt) || dt < 0) throw new Error("invalid_engine_wear_failure_delta");
        if (!running || dt <= 0 ||
            this.readFailureEffectsBit("FailureEffects_Disabled") ||
            !this.readFailureEffectsBit("FaultEffects_Engines_Enabled") ||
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
            this.recordLog("ENG" + engine + " WEAR FAILURE; CONDITION " + health.toFixed(1) + "%");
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
        this.updateLowOilPressureWear(1, comb1, rpm1, oilP1, dt);
        this.updateLowOilPressureWear(2, comb2, rpm2, oilP2, dt);
        this.updateEngineWearFailure(1, comb1, mp1, dt);
        this.updateEngineWearFailure(2, comb2, mp2, dt);
        if (comb1) {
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
            for (const name of ["Hours_Since_Insp", "Hours_Since_50Hr_Insp", "Hours_Since_100Hr_Insp"])
                this.clampVar("L:Lovis_" + name, dtHrs, 0, 999999);
            this.updateHydraulicWear(true, dt);
            if (comb1 && readHealth("L:Lovis_Wear_Vac_Health") <= 10 &&
                !this._automaticOwner.get("L:Lovis_Fail_Vac", "bool")) {
                this._automaticOwner.set("L:Lovis_Fail_Vac", "bool", 1);
                this.addFaultBit("L:Lovis_Fault_Sys", 8);
                this.recordLog("VACUUM PUMP WEAR FAILURE; CONDITION 10%");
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
                intake: [0, 0], fuel: [0, 0], lowCht: [0, 0], lowChtLogged: [false, false],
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
            const limit = Math.min(100, water / 25 * 100);
            let fuel = Math.min(cw.fuel[i], limit);
            if (ambient < 0 && running[i]) fuel = Math.min(limit, fuel + 1 * minutes);
            else if (ambient > 2) fuel -= 2 * minutes;
            cw.fuel[i] = clamp(fuel);

            const intakeFactor = cw.intake[i] > 20 ? Math.max(0.76, 1 - 0.003 * (cw.intake[i] - 20)) : 1;
            const fuelFactor = cw.fuel[i] > 20 ? Math.max(0.52, 1 - 0.006 * (cw.fuel[i] - 20)) : 1;

            if (!ground && running[i] && s.cht[i] < 120 && s.mp[i] < 20) cw.lowCht[i] += dt;
            else if (!running[i] || s.cht[i] >= 130) { cw.lowCht[i] = 0; cw.lowChtLogged[i] = false; }
            if (cw.lowCht[i] > 300) {
                const foul = this.clampVar("L:Lovis_Plug_Foul_" + id, 0.05 * dt, 0, 100);
                if (foul > 25) this.addFaultBit("L:Lovis_Fault_Eng" + id, 64);
                if (!cw.lowChtLogged[i]) {
                    cw.lowChtLogged[i] = true;
                    this.recordLog("ENG" + id + " LOW CHT DESCENT " + Math.round(s.cht[i]) + "C: PLUG FOULING");
                }
            }
            for (const [name, value] of [["Oil_Congeal", cw.congeal[i]], ["Intake_Ice", cw.intake[i]],
                ["Fuel_Ice", cw.fuel[i]], ["Power_Factor", intakeFactor * fuelFactor], ["LowCht_Seconds", cw.lowCht[i]]])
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
        });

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
        owner.set("L:Lovis_Wear_Boots_Health", "number", Math.max(0, health - elapsed * 0.5));
    }

    updateExtendedMaintenance(dt) {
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
        owner.meta.maintenanceItems.forEach((_item, index) => {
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
            const wear = miles * (index < 2 ? 0.2 : 0.12) * (1 + brake / 50) +
                (landed ? (index < 2 ? 0.25 : 0.1) : 0);
            add("Tire_" + side + "_Health", -wear);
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
            add("Fuel_" + key + "_Water_Ml", (parkedAccounting ? 0 : 0.5 * hours * humidity * headspace) + added * 0.1);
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
        if (index >= 0) {
            const prefix = "Item_" + (index + 1) + "_";
            findings.push("TRACKED " + read(prefix + "Hours").toFixed(2) + " H / " +
                read(prefix + "Cycles") + " LANDINGS; " +
                (read(prefix + "History_Known") === 1 ? "SINCE NEW/REPAIR" : "PRIOR HISTORY UNKNOWN") +
                "; UNSOURCED OVERHAUL LIMIT UNKNOWN");
        }
        return item.label + ": " + findings.join("; ");
    }

    checkInspectionActions() {
        const owner = this._automaticOwner;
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
                    if (request === 1) {
                        this.preflightSigned = true;
                        owner.set("L:Lovis_Inspection_Preflight_Signed", "bool", 1);
                    } else {
                        for (const [interval, field] of [[25, "Hours_Since_Insp"], [50, "Hours_Since_50Hr_Insp"],
                            [100, "Hours_Since_100Hr_Insp"]]) {
                            if (interval <= request) owner.set("L:Lovis_" + field, "number", 0);
                        }
                    }
                    this.recordLog((request === 1 ? "PREFLIGHT" : request + "-HR") +
                        " INSP SIGNED; FINDINGS FOLLOW; " + (request === 100 ? "NO REPAIRS EXCEPT DEICE BOOT RENEWAL" : "NO REPAIRS"), true);
                    for (const entry of items) this.recordLog("INSP " + this.maintenanceFinding(entry));
                    for (const entry of owner.meta.serviceItems) this.recordLog("INSP " + this.supplyFinding(entry));
                    this.recordLog("INSP " + this.maintenanceFinding({ label: "DE-ICE BOOTS", health: "Boots",
                        fault: "Sys", mask: 0, reset: [], reading: "Boots_Operating_Hours", readingLabel: "USE H" }));
                    if (request === 100) {
                        owner.set("L:Lovis_Wear_Boots_Health", "number", 100);
                        owner.set("L:Lovis_Boots_Operating_Hours", "number", 0);
                        this.recordLog("100-HR: DEICE BOOTS INSPECTED & RENEWED; CONDITION RESET");
                    }
                    const supplies = [["BATTERY RESERVE %", "Battery_Charge_Pct"], ["CO2 BOTTLE USED", "CO2_Bottle_Used"]];
                    if (this.airframe === "C-47")
                        supplies.push(["PILOT OXYGEN L", "Oxy1_Usable_L"], ["COPILOT OXYGEN L", "Oxy2_Usable_L"]);
                    for (const [label, field] of supplies) {
                        const value = owner.get("L:Lovis_" + field, "number");
                        if (!Number.isFinite(value) || value < 0) throw new Error("invalid_inspection_supply:" + field);
                        this.recordLog("INSP " + label + ": " + value.toFixed(1));
                    }
                    status = 1;
                } else if (kind === "item" && item) {
                    this.recordLog("ITEM INSP " + this.maintenanceFinding(item), true);
                    if (repair) {
                        if (item.health) owner.set("L:Lovis_Wear_" + item.health + "_Health", "number", 100);
                        for (const field of item.reset) owner.set("L:Lovis_" + field, "number", 0);
                        this.clearFaultBit("L:Lovis_Fault_" + item.fault, item.mask);
                        this.resetItemTime(request - 101);
                        this.recordLog("ITEM OVERHAUL " + item.label + "; SELECTED ITEM ONLY; FLUIDS NOT REPLENISHED");
                        if (/^Eng[12]$/.test(item.health || "")) {
                            const id = item.health.slice(-1);
                            if (owner.get("ENG FAILED:" + id, "bool") &&
                                !owner.get("L:Lovis_Eng" + id + "_Failure_Owned", "bool"))
                                this.recordLog("ENG" + id + " UNOWNED NATIVE FAILURE RETAINED");
                        }
                    }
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

 checkCockpitActions(dt) {
     this.checkInspectionActions();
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
         ["Flap", "Gear", "Hyd", "Vac", "Brakes", "Boots"].forEach(k => this._automaticOwner.set("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         this._automaticOwner.set("L:Lovis_Boots_Operating_Hours", "number", 0);
         ["CO2_Bottle_Used", "Fault_Sys", "Fail_Vac", "Fail_BrakeL", "Fail_BrakeR"].forEach(k => this._automaticOwner.set("L:Lovis_" + k, "number", 0));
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
