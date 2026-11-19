class DC3Hydraulics extends BaseInstrument {
    constructor() {
        super();
    }

    get templateID() {
        return "DC3Hydraulics";
    }

    connectedCallback() {
        super.connectedCallback();
        this.needle = document.getElementById("needle");
        const mainframe = document.getElementById("Mainframe");
        this.gaugeType = mainframe ? mainframe.getAttribute("data-gauge") : "gear";
    }

    Update() {
        super.Update();
        if (!this.needle) return;

        let angle = 0;
        if (this.gaugeType === "ap") {
            // Autopilot Oil/Hydraulic Pressure (0 - 300 PSI)
            const apPsi = SimVar.GetSimVarValue("HYDRAULIC PRESSURE:1", "psi");
            angle = this.mapRange(apPsi, 0, 300, -140, 135);
        } else {
            // Landing Gear Hydraulic Pressure (0 - 2000 PSI, 1000 PSI at 0 deg top)
            const gearPsi = SimVar.GetSimVarValue("HYDRAULIC PRESSURE:2", "psi");
            angle = this.mapRange(gearPsi, 0, 2000, -145, 145);
        }

        this.needle.style.transform = `rotate(${angle}deg)`;
    }

    mapRange(value, inMin, inMax, outMin, outMax) {
        const clamped = Math.max(inMin, Math.min(inMax, value));
        return outMin + ((clamped - inMin) * (outMax - outMin)) / (inMax - inMin);
    }
}

registerInstrument("dc3-hydraulics", DC3Hydraulics);
