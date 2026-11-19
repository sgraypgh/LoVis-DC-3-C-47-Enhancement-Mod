class LovisPersistence extends BaseInstrument {
    constructor() {
        super();
        this.isLoaded = false;
        this.cockpitRestored = false;
        this.bootTimer = 0;
        this.saveTimer = 0;
        this.wasAirborne = false;
        this.enginesWereRunning = false;
        this.currentLegHrs = 0.0;
        this.toRpmTimer1 = 0.0;
        this.toRpmTimer2 = 0.0;
        this.lastCht1 = null;
        this.lastCht2 = null;
        this.eventLog = [];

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
        if (typeof SetStoredData === "function") SetStoredData(key, val);
        if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(key, val);
    }

 recordLog(tag) {
     let hb = (SimVar.GetSimVarValue("L:Lovis_Hobbs_Eng1", "number") || 0).toFixed(1);
     let cyc = Math.round(SimVar.GetSimVarValue("L:Lovis_Landing_Cycles", "number") || 0);
     let entry = "H" + hb + " C" + cyc + " " + tag;
     if (this.eventLog.length === 0 || this.eventLog !== entry) {
         this.eventLog.unshift(entry);
         if (this.eventLog.length > 250) this.eventLog.pop();
         this.writeStore("LOVIS_DC3_MX_LOG", this.eventLog.join("~"));
         SimVar.SetSimVarValue("L:Lovis_Log_Count", "number", this.eventLog.length);
     }
 }

 logEvent(code, val, tag) {
     SimVar.SetSimVarValue("L:Lovis_Log_Code", "number", code);
     SimVar.SetSimVarValue("L:Lovis_Log_Val", "number", val);
     this.recordLog(tag + ":" + Math.round(val));
 }

    clampVar(name, delta, minV, maxV) {
        let cur = SimVar.GetSimVarValue(name, "number");
        let next = Math.max(minV, Math.min(maxV, cur + delta));
        SimVar.SetSimVarValue(name, "number", next);
        return next;
    }

    addFaultBit(lvarName, bit) {
        let cur = Math.round(SimVar.GetSimVarValue(lvarName, "number") || 0);
        SimVar.SetSimVarValue(lvarName, "number", (cur | bit));
    }

    clearFaultBit(lvarName, bit) {
        let cur = Math.round(SimVar.GetSimVarValue(lvarName, "number") || 0);
        SimVar.SetSimVarValue(lvarName, "number", (cur & ~bit));
    }
    evaluateWearAndBathtub(dt) {
        let dtHrs = dt / 3600.0;
        let onGround = SimVar.GetSimVarValue("SIM ON GROUND", "bool");
        let iasKts = SimVar.GetSimVarValue("AIRSPEED INDICATED", "knots");
        let vsFpm = SimVar.GetSimVarValue("VERTICAL SPEED", "feet per minute");
        let comb1 = SimVar.GetSimVarValue("GENERAL ENG COMBUSTION:1", "bool");
        let comb2 = SimVar.GetSimVarValue("GENERAL ENG COMBUSTION:2", "bool");
        let oilP1 = SimVar.GetSimVarValue("ENG OIL PRESSURE:1", "psi");
        let oilP2 = SimVar.GetSimVarValue("ENG OIL PRESSURE:2", "psi");
        let rpm1 = SimVar.GetSimVarValue("GENERAL ENG RPM:1", "rpm");
        let rpm2 = SimVar.GetSimVarValue("GENERAL ENG RPM:2", "rpm");
        let mp1 = SimVar.GetSimVarValue("RECIP ENG MANIFOLD PRESSURE:1", "inHg");
        let mp2 = SimVar.GetSimVarValue("RECIP ENG MANIFOLD PRESSURE:2", "inHg");
        let mix1 = SimVar.GetSimVarValue("L:DUCKWORKS_MIXTURE1_SET", "number");
        let mix2 = SimVar.GetSimVarValue("L:DUCKWORKS_MIXTURE2_SET", "number");
        let cowl1 = Math.round(SimVar.GetSimVarValue("L:DC3_lever_cowl_flaps0", "enum"));
        let cowl2 = Math.round(SimVar.GetSimVarValue("L:DC3_lever_cowl_flaps1", "enum"));
        let cheat1 = SimVar.GetSimVarValue("GENERAL ENG ANTI ICE POSITION:1", "percent");
        let cheat2 = SimVar.GetSimVarValue("GENERAL ENG ANTI ICE POSITION:2", "percent");
        let oatC = SimVar.GetSimVarValue("AMBIENT TEMPERATURE", "Celsius");
        let altFt = SimVar.GetSimVarValue("INDICATED ALTITUDE", "feet");
        let sc1 = SimVar.GetSimVarValue("L:C47_supercharger_eng1", "bool");
        let sc2 = SimVar.GetSimVarValue("L:C47_supercharger_eng2", "bool");
        let inCloud = SimVar.GetSimVarValue("AMBIENT IN CLOUD", "bool");
        let precip = SimVar.GetSimVarValue("AMBIENT PRECIP STATE", "mask");
        let humidity = SimVar.GetSimVarValue("AMBIENT RELATIVE HUMIDITY", "percent");
        let oilT1 = SimVar.GetSimVarValue("ENG OIL TEMPERATURE:1", "Celsius");
        let oilT2 = SimVar.GetSimVarValue("ENG OIL TEMPERATURE:2", "Celsius");
        let cht1 = SimVar.GetSimVarValue("ENG CYLINDER HEAD TEMPERATURE:1", "Celsius") + (cowl1 === 0 ? Math.min(25, Math.max(0, (mp1 - 30) * 2.5)) : 0);
        let cht2 = SimVar.GetSimVarValue("ENG CYLINDER HEAD TEMPERATURE:2", "Celsius") + (cowl2 === 0 ? Math.min(25, Math.max(0, (mp2 - 30) * 2.5)) : 0);
        let flapPct = SimVar.GetSimVarValue("TRAILING EDGE FLAPS LEFT PERCENT", "percent");
        let gearPct = SimVar.GetSimVarValue("GEAR LEFT POSITION", "percent");
        let brkL = SimVar.GetSimVarValue("BRAKE LEFT POSITION", "percent");
        let brkR = SimVar.GetSimVarValue("BRAKE RIGHT POSITION", "percent");
        let twLock = SimVar.GetSimVarValue("TAILWHEEL LOCK ON:1", "bool");

        let press1 = oilP1 > 20;
        let press2 = oilP2 > 20;
        if (press1) this.clampVar("L:Lovis_Hobbs_Eng1", dtHrs, 0, 999999);
        if (press2) this.clampVar("L:Lovis_Hobbs_Eng2", dtHrs, 0, 999999);
        if (press1 || press2) {
            if (!this.enginesWereRunning) { this.enginesWereRunning = true; this.currentLegHrs = 0.0; }
            this.currentLegHrs += dtHrs;
            SimVar.SetSimVarValue("L:Lovis_Flight_Last", "number", this.currentLegHrs);
     } else if (this.enginesWereRunning) {
         this.enginesWereRunning = false;
         SimVar.SetSimVarValue("L:Lovis_Flight_Last", "number", this.currentLegHrs);
         if (this.currentLegHrs >= 0.05) this.recordLog("FLT +" + this.currentLegHrs.toFixed(1) + "H");
     }

        // Oil Burn (~0.30 gal/hr per engine scaled by RPM; doubles if Engine Health < 75%)
        if (comb1) {
            let h1 = SimVar.GetSimVarValue("L:Lovis_Wear_Eng1_Health", "number") || 100;
            this.clampVar("L:Lovis_Eng1_Oil_Gal", -(0.30 * (h1 < 75 ? 2.0 : 1.0) * (rpm1 / 2000.0) * dtHrs), 5.0, 29.0);
        }
        if (comb2) {
            let h2 = SimVar.GetSimVarValue("L:Lovis_Wear_Eng2_Health", "number") || 100;
            this.clampVar("L:Lovis_Eng2_Oil_Gal", -(0.30 * (h2 < 75 ? 2.0 : 1.0) * (rpm2 / 2000.0) * dtHrs), 5.0, 29.0);
        }

        // Hydraulic Fluid Usage (Per Gear/Flap Cycle + Transit Seepage; 2.5x if Hyd Health < 75%)
        let hydMult = ((SimVar.GetSimVarValue("L:Lovis_Wear_Hyd_Health", "number") || 100) < 75) ? 2.5 : 1.0;
        if (this.lastGearPct !== undefined && Math.abs(gearPct - this.lastGearPct) > 1.0) {
            this.clampVar("L:Lovis_Hyd_Fluid_Pct", -(Math.abs(gearPct - this.lastGearPct) * 0.008 * hydMult), 10.0, 100.0);
        }
        if (this.lastFlapPct !== undefined && Math.abs(flapPct - this.lastFlapPct) > 1.0) {
            this.clampVar("L:Lovis_Hyd_Fluid_Pct", -(Math.abs(flapPct - this.lastFlapPct) * 0.005 * hydMult), 10.0, 100.0);
        }
        this.lastGearPct = gearPct;
        this.lastFlapPct = flapPct;

        // Battery Charge / Discharge
        let gen1 = SimVar.GetSimVarValue("GENERAL ENG MASTER ALTERNATOR:1", "bool") && rpm1 > 1150;
        let gen2 = SimVar.GetSimVarValue("GENERAL ENG MASTER ALTERNATOR:2", "bool") && rpm2 > 1150;
        let batOn = SimVar.GetSimVarValue("ELECTRICAL MASTER BATTERY:1", "bool") || SimVar.GetSimVarValue("ELECTRICAL MASTER BATTERY:2", "bool");
        let extPwr = SimVar.GetSimVarValue("EXTERNAL POWER ON", "bool");
        if (gen1 || gen2) this.clampVar("L:Lovis_Battery_Charge_Pct", 0.02 * dt, 15.0, 100.0);
        else if (batOn && !extPwr) this.clampVar("L:Lovis_Battery_Charge_Pct", -0.015 * dt, 15.0, 100.0);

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

        if (onGround && ((iasKts > 45 && (brkL > 35 || brkR > 35)) || (!twLock && iasKts > 25 && (brkL > 20 || brkR > 20)))) {
            let mult = (!twLock) ? 0.40 : 0.25;
            this.clampVar("L:Lovis_Wear_Brakes_Health", -mult * dt, 10, 100);
            if (SimVar.GetSimVarValue("L:Lovis_Wear_Brakes_Health", "number") < 65) { this.addFaultBit("L:Lovis_Fault_Sys", 16); this.logEvent(8, iasKts, "BRK_IAS"); }
        }

        // Two-Stage DC-3 Flap Overspeed: 135 KIAS Approach (<= 50%), 112 KIAS Full (> 50%)
        let flapMax = (flapPct > 55) ? 112 : 135;
        if (flapPct > 5 && iasKts > flapMax) {
            this.clampVar("L:Lovis_Wear_Flap_Health", -(iasKts - flapMax) * 0.10 * dt, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Sys", 1);
            this.logEvent(1, iasKts, "FLAP_IAS");
        }
        if (gearPct > 5 && iasKts > 135) {
            this.clampVar("L:Lovis_Wear_Gear_Health", -(iasKts - 135) * 0.10 * dt, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Sys", 2);
            this.logEvent(2, iasKts, "GEAR_IAS");
        }

        if (rpm1 > 2650) this.toRpmTimer1 += dt;
        else this.toRpmTimer1 = Math.max(0.0, this.toRpmTimer1 - dt);
        if (rpm1 > 2755 || this.toRpmTimer1 > 90.0) {
            this.clampVar("L:Lovis_Wear_Prop1_Health", -((rpm1 > 2755) ? 0.08 : 0.02) * dt, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng1", 1);
            this.logEvent(3, rpm1, "PROP1_RPM");
        }

        if (rpm2 > 2650) this.toRpmTimer2 += dt;
        else this.toRpmTimer2 = Math.max(0.0, this.toRpmTimer2 - dt);
        if (rpm2 > 2755 || this.toRpmTimer2 > 90.0) {
            this.clampVar("L:Lovis_Wear_Prop2_Health", -((rpm2 > 2755) ? 0.08 : 0.02) * dt, 10, 100);
            this.addFaultBit("L:Lovis_Fault_Eng2", 1);
            this.logEvent(3, rpm2, "PROP2_RPM");
        }

        let visibleMoist = inCloud || precip > 0;
        if (comb1) {
            this.clampVar("L:Lovis_Hours_Since_Insp", dtHrs, 0, 999);
            this.clampVar("L:Lovis_Wear_Eng1_Health", -0.08 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Gen1_Health", -0.10 * dtHrs, 10, 100);
            this.clampVar("L:Lovis_Wear_Vac_Health", -0.12 * dtHrs, 10, 100);
            if (cheat1 > 20) this.clampVar("L:Lovis_Carb_Ice_1", -2.5 * (cheat1 / 100.0) * dt, 0, 100);
            else if (visibleMoist && oatC >= -8 && oatC <= 16 && mp1 < 25) this.clampVar("L:Lovis_Carb_Ice_1", 0.45 * dt, 0, 100);
            else if (humidity > 65 && oatC >= -5 && oatC <= 18 && mp1 < 23) this.clampVar("L:Lovis_Carb_Ice_1", 0.20 * dt, 0, 100);
            else if (oatC > 18) this.clampVar("L:Lovis_Carb_Ice_1", -0.5 * dt, 0, 100);

            if ((rpm1 < 800 && mix1 > 0.85) || (!onGround && cowl1 === 3 && mp1 < 18)) {
                let f1 = this.clampVar("L:Lovis_Plug_Foul_1", 0.25 * dt, 0, 100);
                if (f1 > 40) { this.addFaultBit("L:Lovis_Fault_Eng1", 64); this.logEvent(6, f1, "PLG1_FOUL"); }
            } else if (rpm1 >= 1700 && mix1 < 0.75) {
                let f1 = this.clampVar("L:Lovis_Plug_Foul_1", -3.5 * dt, 0, 100);
                if (f1 <= 25) this.clearFaultBit("L:Lovis_Fault_Eng1", 64);
            }
            if ((mp1 > 35 && oilT1 < 30) || (rpm1 > 2450 && mp1 < 15 && !onGround) || cht1 > 245) {
                let h1 = this.clampVar("L:Lovis_Wear_Eng1_Health", -((cht1 > 260) ? 0.25 : 0.04) * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng1", (cht1 > 245) ? 4 : 2);
                this.logEvent((cht1 > 245) ? 5 : 4, (cht1 > 245) ? cht1 : mp1, (cht1 > 245) ? "CHT1" : "ENG1_ABUSE");
                if (h1 <= 15 && cht1 > 260) { SimVar.SetSimVarValue("L:Lovis_Fire_Eng1", "bool", 1); this.addFaultBit("L:Lovis_Fault_Eng1", 16); }
            }
            if (sc1 && altFt < 6500 && mp1 > 34.0) {
                this.clampVar("L:Lovis_Wear_Eng1_Health", -0.06 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng1", 2);
                this.logEvent(7, mp1, "ENG1_BLOWER_DET");
            }
            if (!onGround && cowl1 === 3 && iasKts > 140) {
                this.clampVar("L:Lovis_Wear_Eng1_Health", -0.05 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng1", 2);
                this.logEvent(4, iasKts, "COWL1_IAS");
            }
            if (cheat1 > 50 && mp1 > 32.0) {
                this.clampVar("L:Lovis_Wear_Eng1_Health", -0.04 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng1", 2);
                this.logEvent(4, mp1, "ENG1_CARB_DET");
            }
            if (this.lastCht1 !== null && !onGround && cowl1 === 3 && iasKts > 135 && mp1 < 18.0) {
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
            if (cheat2 > 20) this.clampVar("L:Lovis_Carb_Ice_2", -2.5 * (cheat2 / 100.0) * dt, 0, 100);
            else if (visibleMoist && oatC >= -8 && oatC <= 16 && mp2 < 25) this.clampVar("L:Lovis_Carb_Ice_2", 0.45 * dt, 0, 100);
            else if (humidity > 65 && oatC >= -5 && oatC <= 18 && mp2 < 23) this.clampVar("L:Lovis_Carb_Ice_2", 0.20 * dt, 0, 100);
            else if (oatC > 18) this.clampVar("L:Lovis_Carb_Ice_2", -0.5 * dt, 0, 100);

            if ((rpm2 < 800 && mix2 > 0.85) || (!onGround && cowl2 === 3 && mp2 < 18)) {
                let f2 = this.clampVar("L:Lovis_Plug_Foul_2", 0.25 * dt, 0, 100);
                if (f2 > 40) { this.addFaultBit("L:Lovis_Fault_Eng2", 64); this.logEvent(6, f2, "PLG2_FOUL"); }
            } else if (rpm2 >= 1700 && mix2 < 0.75) {
                let f2 = this.clampVar("L:Lovis_Plug_Foul_2", -3.5 * dt, 0, 100);
                if (f2 <= 25) this.clearFaultBit("L:Lovis_Fault_Eng2", 64);
            }
            if ((mp2 > 35 && oilT2 < 30) || (rpm2 > 2450 && mp2 < 15 && !onGround) || cht2 > 245) {
                let h2 = this.clampVar("L:Lovis_Wear_Eng2_Health", -((cht2 > 260) ? 0.25 : 0.04) * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng2", (cht2 > 245) ? 4 : 2);
                this.logEvent((cht2 > 245) ? 5 : 4, (cht2 > 245) ? cht2 : mp2, (cht2 > 245) ? "CHT2" : "ENG2_ABUSE");
                if (h2 <= 15 && cht2 > 260) { SimVar.SetSimVarValue("L:Lovis_Fire_Eng2", "bool", 1); this.addFaultBit("L:Lovis_Fault_Eng2", 16); }
            }
            if (sc2 && altFt < 6500 && mp2 > 34.0) {
                this.clampVar("L:Lovis_Wear_Eng2_Health", -0.06 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng2", 2);
                this.logEvent(7, mp2, "ENG2_BLOWER_DET");
            }
            if (!onGround && cowl2 === 3 && iasKts > 140) {
                this.clampVar("L:Lovis_Wear_Eng2_Health", -0.05 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng2", 2);
                this.logEvent(4, iasKts, "COWL2_IAS");
            }
            if (cheat2 > 50 && mp2 > 32.0) {
                this.clampVar("L:Lovis_Wear_Eng2_Health", -0.04 * dt, 10, 100);
                this.addFaultBit("L:Lovis_Fault_Eng2", 2);
                this.logEvent(4, mp2, "ENG2_CARB_DET");
            }
            if (this.lastCht2 !== null && !onGround && cowl2 === 3 && iasKts > 135 && mp2 < 18.0) {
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
            let hrs = SimVar.GetSimVarValue("L:Lovis_Hours_Since_Insp", "number");
            let hourlyProb = (hrs <= 1.0) ? 0.09 : (hrs > 10.0 ? 0.015 + ((hrs - 10.0) * 0.04) : 0.015);
            let tickProb = 1.0 - Math.pow(1.0 - Math.min(0.85, hourlyProb), dtHrs);
            if (Math.random() < tickProb) {
                let roll = Math.random() * 100;
                if (roll < 30) {
                    this.clampVar("L:Lovis_Hyd_Fluid_Pct", -25.0, 20, 100);
                    this.clampVar("L:Lovis_Wear_Hyd_Health", -10.0, 10, 100);
                    this.addFaultBit("L:Lovis_Fault_Sys", 4);
                } else if (roll < 50) {
                    let g = Math.random() < 0.5 ? 1 : 2;
                    if (Math.random() < 0.30) {
                        SimVar.SetSimVarValue("L:Lovis_Fail_GenReg" + g, "bool", 1);
                        this.addFaultBit("L:Lovis_Fault_Eng" + g, 8);
                        this.recordLog("GEN" + g + " REG RUNAWAY");
                    } else {
                        SimVar.SetSimVarValue("L:Lovis_Fail_Gen" + g, "bool", 1);
                        this.addFaultBit("L:Lovis_Fault_Eng" + g, 8);
                        this.recordLog("GEN" + g + " OFFLINE FAULT");
                    }
                } else if (roll < 65) {
                    let p = Math.random() < 0.5 ? 1 : 2;
                    SimVar.SetSimVarValue("L:Lovis_Fail_EngFPump" + p, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + p, 32);
                } else if (roll < 80) {
                    SimVar.SetSimVarValue("L:Lovis_Fail_Vac", "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 8);
                } else if (onGround) {
                    let side = Math.random() < 0.5 ? "L" : "R";
                    SimVar.SetSimVarValue("L:Lovis_Fail_Brake" + side, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 16);
                } else {
                    let e = Math.random() < 0.5 ? 1 : 2;
                    SimVar.SetSimVarValue("L:Lovis_Fail_Eng" + e, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + e, 2);
                }
            }
        }
    }

 checkCockpitActions(dt) {
     let fireDoor = SimVar.GetSimVarValue("L:Fire_door", "bool");
     let extPull = SimVar.GetSimVarValue("L:ExtinguisherPULL", "bool");
     let co2Used = SimVar.GetSimVarValue("L:Lovis_CO2_Bottle_Used", "bool");
     if (fireDoor && extPull && !co2Used) {
         let sel = Math.round(SimVar.GetSimVarValue("L:ExtinguisherSelector", "number"));
         if (sel === 0) SimVar.SetSimVarValue("L:Lovis_Fire_Eng1", "bool", 0);
         else SimVar.SetSimVarValue("L:Lovis_Fire_Eng2", "bool", 0);
         SimVar.SetSimVarValue("L:Lovis_CO2_Bottle_Used", "bool", 1);
         this.recordLog("CO2 DISCHARGED");
     }

     let onGround = SimVar.GetSimVarValue("SIM ON GROUND", "bool");
     let rpm1 = SimVar.GetSimVarValue("GENERAL ENG RPM:1", "rpm");
     let rpm2 = SimVar.GetSimVarValue("GENERAL ENG RPM:2", "rpm");
     let pBrake = SimVar.GetSimVarValue("BRAKE PARKING INDICATOR", "bool");
     if (!onGround || rpm1 >= 50 || rpm2 >= 50 || !pBrake) return;

     if (SimVar.GetSimVarValue("L:Lovis_Service_Aircraft", "bool")) {
         let o1 = this.clampVar("L:Lovis_Eng1_Oil_Gal", 5.0 * dt, 5.0, 29.0);
         let o2 = this.clampVar("L:Lovis_Eng2_Oil_Gal", 5.0 * dt, 5.0, 29.0);
         let hy = this.clampVar("L:Lovis_Hyd_Fluid_Pct", 15.0 * dt, 10.0, 100.0);
         let bt = this.clampVar("L:Lovis_Battery_Charge_Pct", 15.0 * dt, 15.0, 100.0);
         if (o1 >= 28.95 && o2 >= 28.95 && hy >= 99.8 && bt >= 99.8) {
             SimVar.SetSimVarValue("L:Lovis_Service_Aircraft", "bool", 0);
             this.recordLog("LINE SVC: FLUIDS & BAT");
         }
     }

     if (SimVar.GetSimVarValue("L:Lovis_Cmd_Overhaul_Eng", "bool")) {
         SimVar.SetSimVarValue("L:Lovis_Cmd_Overhaul_Eng", "bool", 0);
         ["Eng1", "Eng2", "Prop1", "Prop2", "Gen1", "Gen2"].forEach(k => SimVar.SetSimVarValue("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         ["Plug_Foul_1", "Plug_Foul_2", "Carb_Ice_1", "Carb_Ice_2", "Fault_Eng1", "Fault_Eng2", "Fire_Eng1", "Fire_Eng2",
          "Fail_Gen1", "Fail_Gen2", "Fail_GenReg1", "Fail_GenReg2", "Gen1_Relay_Tripped", "Gen2_Relay_Tripped",
          "Fail_Eng1", "Fail_Eng2", "Fail_EngFPump1", "Fail_EngFPump2"].forEach(k => SimVar.SetSimVarValue("L:Lovis_" + k, "number", 0));
         this.recordLog("ENGINE & PROP OVERHAUL");
     }

     if (SimVar.GetSimVarValue("L:Lovis_Cmd_Overhaul_Sys", "bool")) {
         SimVar.SetSimVarValue("L:Lovis_Cmd_Overhaul_Sys", "bool", 0);
         ["Flap", "Gear", "Hyd", "Vac", "Brakes"].forEach(k => SimVar.SetSimVarValue("L:Lovis_Wear_" + k + "_Health", "number", 100.0));
         ["CO2_Bottle_Used", "Fault_Sys", "Fail_Vac", "Fail_BrakeL", "Fail_BrakeR"].forEach(k => SimVar.SetSimVarValue("L:Lovis_" + k, "number", 0));
         this.recordLog("AIRFRAME & SYS OVERHAUL");
     }

     if (SimVar.GetSimVarValue("L:Lovis_Cmd_Reset_Insp", "bool")) {
         SimVar.SetSimVarValue("L:Lovis_Cmd_Reset_Insp", "bool", 0);
         SimVar.SetSimVarValue("L:Lovis_Hours_Since_Insp", "number", 0.0);
         this.recordLog("10-HR INSPECTION SIGNED");
     }
 }

    Update() {
        super.Update();
        try {
            let dt = (this.deltaTime && !isNaN(this.deltaTime)) ? (this.deltaTime / 1000) : 0.05;
            if (!this.isLoaded) {
                this.bootTimer += dt;
                if (typeof GetStoredData !== "function" && this.bootTimer < 2.0) return;
                for (let v of this.fluidVars) {
                    let saved = this.readStore(v.key);
                    let val = (saved !== null && saved !== "" && !isNaN(parseFloat(saved))) ? parseFloat(saved) : v.defaultVal;
                    SimVar.SetSimVarValue(v.name, "number", val);
                }
                for (let h of this.healthVars) {
                    let saved = this.readStore(h.key);
                    let val = (saved !== null && saved !== "" && !isNaN(parseFloat(saved))) ? parseFloat(saved) : h.defaultVal;
                    SimVar.SetSimVarValue(h.name, "number", val);
                    h.lastSaved = val;
                }
                SimVar.SetSimVarValue("L:Lovis_Log_Code", "number", 0);
                SimVar.SetSimVarValue("L:Lovis_Log_Val", "number", 0);
                let savedLog = this.readStore("LOVIS_DC3_MX_LOG");
                if (savedLog) this.eventLog = savedLog.split("~").filter(Boolean);
                SimVar.SetSimVarValue("L:Lovis_Log_Count", "number", this.eventLog.length);
                let mode = (typeof GetStoredData === "function") ? 2 : 1;
                SimVar.SetSimVarValue("L:Lovis_Persistence_Ready", "number", mode);
                this.isLoaded = true;
                this.bootTimer = 0;
                return;
            }

            if (!this.cockpitRestored) {
                let onGround = SimVar.GetSimVarValue("SIM ON GROUND", "bool");
                let comb1 = SimVar.GetSimVarValue("GENERAL ENG COMBUSTION:1", "bool");
                let comb2 = SimVar.GetSimVarValue("GENERAL ENG COMBUSTION:2", "bool");
                let funcInit = SimVar.GetSimVarValue("L:funcinit", "bool");

                if (comb1 || comb2) { this.cockpitRestored = true; return; }

                if (onGround && funcInit) {
                    this.bootTimer += dt;
                    if (this.bootTimer >= 1.5) {
                        for (let c of this.lvarControls) {
                            let saved = this.readStore(c.key);
                            if (saved !== null && saved !== "" && !isNaN(parseFloat(saved))) {
                                SimVar.SetSimVarValue(c.name, "number", parseFloat(saved));
                            }
                        }
                        this.cockpitRestored = true;
                    }
                }
                return;
            }

            this.checkCockpitActions(dt);

            for (let h of this.healthVars) {
                let current = SimVar.GetSimVarValue(h.name, "number");
                if (!isNaN(current) && Math.abs(current - (h.lastSaved || 0)) > 0.001) {
                    this.writeStore(h.key, current.toFixed(4));
                    h.lastSaved = current;
                }
            }

            this.saveTimer += dt;
            if (this.saveTimer >= 3.0) {
                let elapsed = this.saveTimer;
                this.saveTimer = 0;
                this.evaluateWearAndBathtub(elapsed);

                for (let v of this.fluidVars) {
                    let current = SimVar.GetSimVarValue(v.name, "number");
                    if (!isNaN(current) && current > 0.1) this.writeStore(v.key, current.toFixed(4));
                }
                for (let c of this.lvarControls) {
                    let current = SimVar.GetSimVarValue(c.name, "number");
                    if (!isNaN(current)) this.writeStore(c.key, current.toFixed(2));
                }
            }

            let mainframe = this.querySelector("#Mainframe");
            if (mainframe) mainframe.style.display = "none";

        } catch (e) {
            SimVar.SetSimVarValue("L:Lovis_Persistence_Ready", "number", -2);
        }
    }
}
registerInstrument("lovis-persistence", LovisPersistence);
