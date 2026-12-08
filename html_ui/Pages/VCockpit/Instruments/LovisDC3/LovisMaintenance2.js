class LovisMaintenance2 extends BaseInstrument {
    constructor() {
        super();
        this.engBits = [
            { bit: 1, name: "PROP" },
            { bit: 2, name: "ENG" },
            { bit: 4, name: "CHT" },
            { bit: 8, name: "GEN" },
            { bit: 16, name: "FIRE" },
            { bit: 32, name: "PMP" },
            { bit: 64, name: "PLG" }
        ];
        this.sysBits = [
            { bit: 1, name: "FLAP" },
            { bit: 2, name: "GEAR" },
            { bit: 4, name: "HYD" },
            { bit: 8, name: "VAC" },
            { bit: 16, name: "BRK" }
        ];
    }

    get templateID() { return "LovisMaintenance2"; }

    colorForPct(pct) {
        if (pct === null) return "#ffffff";
        if (pct <= 45) return "#ff5252";
        if (pct <= 75) return "#ffd740";
        return "#69f0ae";
    }

    readHealth(name) {
        const value = SimVar.GetSimVarValue(name, "number");
        return Number.isFinite(value) ? value : null;
    }

    formatHealth(value) {
        return value === null ? "N/A" : value.toFixed(0) + "%";
    }

    worstHealthColor(...values) {
        const known = values.filter(value => value !== null);
        if (known.length !== values.length && (!known.length || Math.min(...known) > 75)) {
            return this.colorForPct(null);
        }
        return this.colorForPct(known.length ? Math.min(...known) : null);
    }

    cycleLabel(mask, bitList) {
        if (!mask || mask <= 0) return "OK";
        let active = [];
        for (let f of bitList) {
            if ((mask & f.bit) !== 0) active.push(f.name);
        }
        if (active.length === 0) return "OK";
        if (active.length === 1) return active[0];
        let simSec = SimVar.GetSimVarValue("E:SIMULATION TIME", "seconds") || 0;
        let idx = Math.floor(simSec / 2.5) % active.length;
        return active[idx] + " " + (idx + 1) + "/" + active.length;
    }

    Update() {
        super.Update();
        let mf = this.querySelector("#Mainframe2");
        if (!mf) return;

        let onGround = SimVar.GetSimVarValue("SIM ON GROUND", "bool");
        let rpm1 = SimVar.GetSimVarValue("GENERAL ENG RPM:1", "rpm");
        let rpm2 = SimVar.GetSimVarValue("GENERAL ENG RPM:2", "rpm");
        let pBrake = SimVar.GetSimVarValue("BRAKE PARKING INDICATOR", "bool");
        let sel = Math.round(SimVar.GetSimVarValue("L:DC3_manifold_gauge_select", "enum"));

        if (onGround && rpm1 < 50 && rpm2 < 50 && pBrake && sel !== 3) {
            mf.style.display = "flex";
            let c1 = this.querySelector("#m2-c1");
            let c2 = this.querySelector("#m2-c2");
            let n1 = this.querySelector("#m2-n1");
            let n2 = this.querySelector("#m2-n2");

            c1.style.fontSize = "11px";
            c2.style.fontSize = "11px";
            n1.style.fontSize = "11px";
            n2.style.fontSize = "11px";

            if (sel === 2) {
                let eg1 = this.readHealth("L:Lovis_Wear_Eng1_Health");
                let pr1 = this.readHealth("L:Lovis_Wear_Prop1_Health");
                let gn1 = this.readHealth("L:Lovis_Wear_Gen1_Health");
                let bt1 = Math.round(SimVar.GetSimVarValue("L:Lovis_Fault_Eng1", "number") || 0);

                let eg2 = this.readHealth("L:Lovis_Wear_Eng2_Health");
                let pr2 = this.readHealth("L:Lovis_Wear_Prop2_Health");
                let gn2 = this.readHealth("L:Lovis_Wear_Gen2_Health");
                let bt2 = Math.round(SimVar.GetSimVarValue("L:Lovis_Fault_Eng2", "number") || 0);

                c1.innerHTML = "EG1:" + this.formatHealth(eg1) + "<br>GN1:" + this.formatHealth(gn1);
                c1.style.color = this.worstHealthColor(eg1, gn1);

                let lbl1 = this.cycleLabel(bt1, this.engBits);
                let col1 = (bt1 > 0) ? "#ff5252" : "#69f0ae";
                c2.style.color = this.colorForPct(pr1);
                c2.innerHTML = "PR1:" + this.formatHealth(pr1) + "<br><span style='color:" + col1 + ";'>" + lbl1 + "</span>";

                n1.innerHTML = "EG2:" + this.formatHealth(eg2) + "<br>GN2:" + this.formatHealth(gn2);
                n1.style.color = this.worstHealthColor(eg2, gn2);

                let lbl2 = this.cycleLabel(bt2, this.engBits);
                let col2 = (bt2 > 0) ? "#ff5252" : "#69f0ae";
                n2.style.color = this.colorForPct(pr2);
                n2.innerHTML = "PR2:" + this.formatHealth(pr2) + "<br><span style='color:" + col2 + ";'>" + lbl2 + "</span>";
            } else if (sel === 1) {
                let flp = this.readHealth("L:Lovis_Wear_Flap_Health");
                let ger = this.readHealth("L:Lovis_Wear_Gear_Health");
                let hyd = this.readHealth("L:Lovis_Wear_Hyd_Health");
                let vac = this.readHealth("L:Lovis_Wear_Vac_Health");
                let brk = this.readHealth("L:Lovis_Wear_Brakes_Health");
                let co2 = SimVar.GetSimVarValue("L:Lovis_CO2_Bottle_Used", "bool");
                let btS = Math.round(SimVar.GetSimVarValue("L:Lovis_Fault_Sys", "number") || 0);
                let cyc = Math.round(SimVar.GetSimVarValue("L:Lovis_Landing_Cycles", "number") || 0);

                c1.innerHTML = "FLP:" + this.formatHealth(flp) + "<br>HYD:" + this.formatHealth(hyd);
                c1.style.color = this.worstHealthColor(flp, hyd);

                c2.innerHTML = "GER:" + this.formatHealth(ger) + "<br>VAC:" + this.formatHealth(vac);
                c2.style.color = this.worstHealthColor(ger, vac);

                let lblS = this.cycleLabel(btS, this.sysBits);
                let colS = (btS > 0) ? "#ff5252" : "#69f0ae";
                n1.style.color = this.colorForPct(brk);
                n1.innerHTML = "BRK:" + this.formatHealth(brk) + "<br><span style='color:" + colS + ";'>" + lblS + "</span>";

                n2.style.color = co2 ? "#ff5252" : "#69f0ae";
                n2.innerHTML = (co2 ? "CO2:MT" : "CO2:OK") + "<br><span style='color:#69f0ae;'>CYC:" + cyc.toString().padStart(3, "0") + "</span>";
            } else {
                // Pos 0 (BLEED ENG LINES): Top Radio = Oil-Pressure Hobbs (HB1 / HB2 & LAST), Bottom Radio = Inspection (INSP / DUE)
                let hb1 = SimVar.GetSimVarValue("L:Lovis_Hobbs_Eng1", "number") || 0.0;
                let hb2 = SimVar.GetSimVarValue("L:Lovis_Hobbs_Eng2", "number") || 0.0;
                let lst = SimVar.GetSimVarValue("L:Lovis_Flight_Last", "number") || 0.0;
                const ages = ["Hours_Since_Insp", "Hours_Since_50Hr_Insp", "Hours_Since_100Hr_Insp"]
                    .map(field => this.readHealth("L:Lovis_" + field));
                const rem = ages.every(age => age !== null && age >= 0)
                    ? Math.min(...ages.map((age, index) => [25, 50, 100][index] - age)) : null;
                const inspCol = rem === null ? "#ffffff" : rem <= 0 ? "#ff5252" : rem <= 2.5 ? "#ffd740" : "#69f0ae";

                c1.style.color = "#69f0ae";
                c1.innerHTML = "HB1:" + hb1.toFixed(1).padStart(6, "0") + "<br>HB2:" + hb2.toFixed(1).padStart(6, "0");
                c2.style.color = "#69f0ae";
                c2.innerHTML = "LAST:" + lst.toFixed(1) + "H<br>&nbsp;";

                n1.style.color = inspCol;
                n1.innerHTML = "INSP:25/50/100<br>" + (rem === null ? "N/A" : rem <= 0 ? "DUE" : rem.toFixed(1) + "H REM");
                n2.textContent = "";
            }
        } else {
            mf.style.display = "none";
        }
    }
}
registerInstrument("lovis-maintenance2", LovisMaintenance2);
