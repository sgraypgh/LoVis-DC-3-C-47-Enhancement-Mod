(function(root) {
    "use strict";
    const conditionFields = [
        ["ENG 1 HEALTH", "L:Lovis_Wear_Eng1_Health", "%"],
        ["ENG 2 HEALTH", "L:Lovis_Wear_Eng2_Health", "%"],
        ["PROP 1 HEALTH", "L:Lovis_Wear_Prop1_Health", "%"],
        ["PROP 2 HEALTH", "L:Lovis_Wear_Prop2_Health", "%"],
        ["HYDRAULICS HEALTH", "L:Lovis_Wear_Hyd_Health", "%"],
        ["BRAKES HEALTH", "L:Lovis_Wear_Brakes_Health", "%"],
        ["BOOTS HEALTH", "L:Lovis_Wear_Boots_Health", "%"],
        ["ENG 1 OIL", "L:Lovis_Eng1_Oil_Gal", "GAL"],
        ["ENG 2 OIL", "L:Lovis_Eng2_Oil_Gal", "GAL"],
        ["HYDRAULIC FLUID", "L:Lovis_Hyd_Fluid_Pct", "%"],
        ["BATTERY CHARGE", "L:Lovis_Battery_Charge_Pct", "%"],
        ["LEFT TIRE", "L:Lovis_Tire_Left_Psi", "PSI"],
        ["RIGHT TIRE", "L:Lovis_Tire_Right_Psi", "PSI"],
        ["TAIL TIRE", "L:Lovis_Tire_Tail_Psi", "PSI"]
    ];
    function snapshot(owner) {
        if (!owner || !owner.meta || !Array.isArray(owner.meta.fields) ||
            !owner.state || !Array.isArray(owner.state.values)) return null;
        const values = conditionFields.map(([, name]) => {
            const index = owner.meta.fields.indexOf(name);
            return index < 0 || !Number.isFinite(owner.state.values[index]) ? null : owner.state.values[index];
        });
        return values;
    }
    function summary(value) {
        const sample = data => data === null || (Array.isArray(data) &&
            data.length === conditionFields.length && data.every(item => item === null || Number.isFinite(item)));
        return value && sample(value.start) && sample(value.end) &&
            Array.isArray(value.events) && value.events.length <= 100 &&
            value.events.every(item => typeof item === "string" && item.length <= 1024) &&
            typeof value.incomplete === "boolean" && typeof value.truncated === "boolean";
    }
    function point(value) {
        return value === null || (value && Number.isFinite(value.latitude) &&
            Math.abs(value.latitude) <= 90 && Number.isFinite(value.longitude) &&
            Math.abs(value.longitude) <= 180);
    }
    function entry(value, active) {
        return value && typeof value.date === "string" &&
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.date) &&
            Number.isFinite(Date.parse(value.date)) && point(value.departure) &&
            Number.isFinite(value.seconds) && value.seconds >= 0 &&
            (value.airborne === undefined || value.airborne === null || typeof value.airborne === "boolean") &&
            (value.summary === undefined || summary(value.summary)) &&
            (active || (point(value.destination) && typeof value.interrupted === "boolean"));
    }
    function parse(raw, title) {
        if (raw === null || raw === undefined || raw === "")
            return { version: 1, title: title, active: null, flights: [] };
        const result = JSON.parse(raw);
        if (!result || result.version !== 1 || result.title !== title ||
            (result.active !== null && !entry(result.active, true)) ||
            !Array.isArray(result.flights) || !result.flights.every(value => entry(value, false)))
            throw new Error("invalid_saved_flight_log");
        return result;
    }
    function key(title) {
        if (typeof title !== "string" || !title.trim()) throw new Error("flight_log_aircraft_unavailable");
        return "LOVIS_FLIGHT_LOG_V1_" + encodeURIComponent(title);
    }
    function read(name) {
        let available = false;
        if (typeof GetStoredData === "function") {
            available = true;
            const value = GetStoredData(name);
            if (value !== null && value !== undefined && value !== "") return value;
        }
        if (root.localStorage) return root.localStorage.getItem(name);
        if (available) return null;
        throw new Error("flight_log_storage_unavailable");
    }
    function write(name, value) {
        let available = false;
        if (typeof SetStoredData === "function") { SetStoredData(name, value); available = true; }
        if (root.localStorage) { root.localStorage.setItem(name, value); available = true; }
        if (!available || read(name) !== value) throw new Error("flight_log_save_not_confirmed");
    }
    root.LovisFlightLog20261220 = { key: key, parse: parse, read: read, write: write,
        conditionFields: conditionFields, snapshot: snapshot };
})(window);
