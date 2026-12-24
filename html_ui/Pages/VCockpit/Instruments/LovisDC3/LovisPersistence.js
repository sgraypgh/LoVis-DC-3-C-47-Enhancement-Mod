(function(root) {
    "use strict";
    function resolve(metadata,title) {
        if(!metadata||!Array.isArray(metadata.mappings)||typeof title!=="string")return null;
        var existing=metadata.mappings.find(function(entry){return entry.title===title;});
        if(existing)return existing;
        var friendly=/^LoVis (DST|DC-3|C-47|C-53|R4D|Dakota) - .+ - (Classic|Retrofit)$/.exec(title);
        if(friendly)return {title:title,airframe:friendly[1]==="DST"||friendly[1]==="DC-3"?"DC-3":"C-47",
            designation:friendly[1],variant:friendly[2]};
        var match=/^LOVIS_IMPORT_V1_(DC3|C47)_(CLASSIC|RETROFIT)_([0-9a-f]{64})$/.exec(title);
        if(!match)return null;
        return {title:title,airframe:match[1]==="DC3"?"DC-3":"C-47",
            variant:match[2]==="CLASSIC"?"Classic":"Retrofit"};
    }
    root.LovisAircraftIdentity20261204={resolve:resolve};
})(window);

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

(function(root) {
    "use strict";

    // Ounces for a normal engine; each segment is measured from shutdown.
    const segments = [
        [2, 5], [6, 4.5], [12, 2.5], [24, 3.5],
        [48, 7], [72, 5], [96, 3], [120, 2]
    ];
    const lastRate = 2 / 24;
    const tailDecay = Math.LN2 / 24;
    const panCapacity = 42 * 54 * 2 / 231;

    function selectorRate(temperatureC) {
        return 0.75 + 14.25 * Math.max(0, Math.min(1, -temperatureC / 20));
    }

    function seepageOunces(fromHours, toHours) {
        let total = 0, start = 0;
        for (const [end, ounces] of segments) {
            const overlap = Math.max(0, Math.min(toHours, end) - Math.max(fromHours, start));
            total += ounces * overlap / (end - start);
            start = end;
        }
        if (toHours > start) {
            const tailStart = Math.max(fromHours, start);
            total += lastRate * Math.exp(-tailDecay * (tailStart - start)) *
                -Math.expm1(-tailDecay * (toHours - tailStart)) / tailDecay;
        }
        return total;
    }

    function seepageGallons(health, fromHours, toHours) {
        if (!Number.isFinite(health) || health < 0 || health > 100 ||
            !Number.isFinite(fromHours) || fromHours < 0 ||
            !Number.isFinite(toHours) || toHours < fromHours)
            throw new Error("invalid_parked_oil_input");
        // Health is only an approximate condition proxy, not a fault diagnosis.
        const scale = health >= 75 ? 1 + (health - 75) * (1 / 3 - 1) / 25 :
            health >= 10 ? 4 + (health - 10) * (1 - 4) / 65 : 4;
        return seepageOunces(fromHours, toHours) * scale / 128;
    }

    function seepageBetween(health, shutdownMs, fromMs, toMs) {
        if (![shutdownMs, fromMs, toMs].every(Number.isSafeInteger) ||
            shutdownMs < 0 || fromMs < shutdownMs || toMs < fromMs)
            throw new Error("invalid_parked_oil_clock");
        const hour = 3600000;
        return seepageGallons(health, (fromMs - shutdownMs) / hour, (toMs - shutdownMs) / hour);
    }

    function selectorLeaks(selectors, quantities, temperatureC, hours, nacelleRates) {
        if (!Array.isArray(selectors) || selectors.length !== 2 ||
            !selectors.every(value => Number.isInteger(value) && value >= 0 && value <= 4) ||
            !Array.isArray(quantities) || quantities.length !== 4 ||
            !quantities.every(value => Number.isFinite(value) && value >= 0) ||
            !Array.isArray(nacelleRates) || nacelleRates.length !== 2 ||
            !nacelleRates.every(value => Number.isFinite(value) && value >= 0) ||
            !Number.isFinite(temperatureC) || !Number.isFinite(hours) || hours < 0)
            throw new Error("invalid_parked_fuel_input");
        const perEngine = hours * selectorRate(temperatureC);
        const nacelleDemand = nacelleRates.map(rate => rate * hours);
        if (!Number.isFinite(perEngine) || !nacelleDemand.every(Number.isFinite))
            throw new Error("invalid_parked_fuel_amount");
        const remaining = quantities.slice(), leaked = [0, 0], nacelleLeaked = [0, 0];
        for (let tank = 1; tank <= 4; tank++) {
            const engines = [0, 1].filter(index => selectors[index] === tank);
            if (!engines.length) continue;
            const demand = engines.reduce((sum, index) => sum + perEngine + nacelleDemand[index], 0);
            if (!Number.isFinite(demand)) throw new Error("invalid_parked_fuel_amount");
            const amount = Math.min(remaining[tank - 1], demand);
            const fraction = demand ? amount / demand : 0;
            for (const index of engines) {
                leaked[index] = perEngine * fraction;
                nacelleLeaked[index] = nacelleDemand[index] * fraction;
            }
            remaining[tank - 1] -= amount;
        }
        return { remaining, leaked, nacelleLeaked };
    }

    function collect(installed, existingOil, existingFuel, oil, nacelleFuel) {
        const amounts = [existingOil, existingFuel, oil, nacelleFuel];
        if (typeof installed !== "boolean" ||
            !amounts.every(value => Number.isFinite(value) && value >= 0))
            throw new Error("invalid_parked_pan_input");
        if (existingOil + existingFuel > panCapacity + 1e-9)
            throw new Error("invalid_parked_pan_contents");
        if (!installed) return { oil: 0, fuel: 0, groundOil: oil, groundFuel: nacelleFuel };
        const incoming = oil + nacelleFuel;
        if (!Number.isFinite(incoming)) throw new Error("invalid_parked_pan_amount");
        const fraction = incoming ? Math.min(1, Math.max(0, panCapacity - existingOil - existingFuel) / incoming) : 0;
        return {
            oil: existingOil + oil * fraction,
            fuel: existingFuel + nacelleFuel * fraction,
            groundOil: oil * (1 - fraction),
            groundFuel: nacelleFuel * (1 - fraction)
        };
    }

    function waterAccumulation(selectors, quantities, capacities, temperatureC, humidity, hours, tanks, strainers,
        nacelleRates) {
        const validArray = (values, size, max) => Array.isArray(values) && values.length === size &&
            values.every(value => Number.isFinite(value) && value >= 0 && value <= max);
        if (!validArray(capacities, 4, Number.MAX_VALUE) ||
            !validArray(tanks, 4, 10000) || !validArray(strainers, 2, 10000) ||
            !Number.isFinite(humidity) || humidity < 0 || humidity > 100)
            throw new Error("invalid_parked_water_input");
        const fuel = selectorLeaks(selectors, quantities, temperatureC, hours, nacelleRates);
        if (quantities.some((value, index) => capacities[index] <= 0 || value > capacities[index]))
            throw new Error("invalid_parked_water_capacity");
        const rate = selectorRate(temperatureC);
        const water = tanks.map((value, index) => {
            const drain = selectors.reduce((sum, selector, engine) =>
                sum + (selector === index + 1 ? rate + nacelleRates[engine] : 0), 0);
            if (!Number.isFinite(drain)) throw new Error("invalid_parked_water_amount");
            const wetHours = drain > 0 ? Math.min(hours, quantities[index] / drain) : hours;
            const fuelHours = (quantities[index] + Math.max(0, quantities[index] - drain * wetHours)) * wetHours / 2;
            if (!Number.isFinite(fuelHours)) throw new Error("invalid_parked_water_amount");
            const headspaceHours = Math.max(0, hours - fuelHours / capacities[index]);
            return Math.min(10000, value + 0.005 * humidity / 100 * headspaceHours);
        });
        const strainerWater = strainers.map((value, index) =>
            Math.min(10000, value + (selectors[index] ? 0.25 * hours : 0)));
        return { remainingFuel: fuel.remaining, leakedFuel: fuel.leaked, nacelleFuel: fuel.nacelleLeaked,
            tanks: water, strainers: strainerWater };
    }

    function advanceParked(state, nowMs, pansInstalled) {
        const pair = values => Array.isArray(values) && values.length === 2;
        const amounts = values => pair(values) && values.every(value => Number.isFinite(value) && value >= 0);
        if (!state || !Number.isSafeInteger(state.timestamp) || state.timestamp < 0 ||
            !Number.isSafeInteger(nowMs) || nowMs < state.timestamp ||
            !pair(state.shutdown) || !state.shutdown.every(value =>
                Number.isSafeInteger(value) && value >= 0 && value <= state.timestamp) ||
            !amounts(state.oil) || !amounts(state.groundOil) || !amounts(state.groundFuel) ||
            !amounts(state.groundNacelleFuel) || !amounts(state.nacelleRates) ||
            !pair(state.health) || !pair(state.pans) || typeof state.pansInstalled !== "boolean" ||
            typeof pansInstalled !== "boolean")
            throw new Error("invalid_parked_state");
        const hours = (nowMs - state.timestamp) / 3600000;
        const water = waterAccumulation(state.selectors, state.tanks, state.capacities,
            state.temperature, state.humidity, hours, state.water, state.strainers, state.nacelleRates);
        const oil = [], pans = [], groundOil = [], groundFuel = [], groundNacelleFuel = [];
        for (let engine = 0; engine < 2; engine++) {
            const leaked = Math.min(state.oil[engine],
                seepageBetween(state.health[engine], state.shutdown[engine], state.timestamp, nowMs));
            const pan = state.pans[engine];
            if (!pan || typeof pan !== "object") throw new Error("invalid_parked_pan_input");
            if (!state.pansInstalled && (pan.oil !== 0 || pan.fuel !== 0))
                throw new Error("invalid_removed_pan_contents");
            let result = collect(state.pansInstalled, pan.oil, pan.fuel, leaked, water.nacelleFuel[engine]);
            if (state.pansInstalled && result.groundOil + result.groundFuel > 0) {
                const selector = state.selectors[engine];
                const rate = selectorRate(state.temperature);
                const drain = state.selectors.reduce((sum, selected, index) =>
                    sum + (selected === selector && selector !== 0 ? rate + state.nacelleRates[index] : 0), 0);
                const wetHours = drain > 0 ? Math.min(hours, state.tanks[selector - 1] / drain) : 0;
                const elapsedAtStart = (state.timestamp - state.shutdown[engine]) / 3600000;
                const incoming = h => {
                    const oil = Math.min(state.oil[engine],
                        seepageGallons(state.health[engine], elapsedAtStart, elapsedAtStart + h));
                    const fuel = state.nacelleRates[engine] * Math.min(h, wetHours);
                    return {oil, fuel};
                };
                const room = Math.max(0, panCapacity - pan.oil - pan.fuel);
                let low = 0, high = hours;
                for (let iteration = 0; iteration < 64; iteration++) {
                    const mid = (low + high) / 2, amount = incoming(mid);
                    if (amount.oil + amount.fuel <= room) low = mid;
                    else high = mid;
                }
                const captured = incoming(low);
                result = {oil: pan.oil + captured.oil, fuel: pan.fuel + captured.fuel,
                    groundOil: Math.max(0, leaked - captured.oil),
                    groundFuel: Math.max(0, water.nacelleFuel[engine] - captured.fuel)};
            }
            oil.push(state.oil[engine] - leaked);
            pans.push(pansInstalled ? {oil: result.oil, fuel: result.fuel} : {oil: 0, fuel: 0});
            groundOil.push(state.groundOil[engine] + result.groundOil);
            groundFuel.push(state.groundFuel[engine] + water.leakedFuel[engine]);
            groundNacelleFuel.push(state.groundNacelleFuel[engine] + result.groundFuel);
        }
        if (![...groundOil, ...groundFuel, ...groundNacelleFuel].every(Number.isFinite))
            throw new Error("invalid_parked_ground_amount");
        return Object.assign({}, state, {timestamp: nowMs, shutdown: state.shutdown.slice(), health: state.health.slice(),
            selectors: state.selectors.slice(), capacities: state.capacities.slice(), nacelleRates: state.nacelleRates.slice(),
            oil, pansInstalled, pans, groundOil, groundFuel, groundNacelleFuel,
            tanks: water.remainingFuel, water: water.tanks, strainers: water.strainers});
    }

    function planOwner(fields, values, nowMs, observed) {
        if (!Array.isArray(fields) || !Array.isArray(values) || fields.length !== values.length ||
            !values.every(Number.isFinite) || !observed || typeof observed.pansInstalled !== "boolean" ||
            !Number.isSafeInteger(nowMs) || nowMs < 0)
            throw new Error("invalid_parked_owner_input");
        const index = name => {
            const full = "L:Lovis_" + name, found = fields.indexOf(full);
            if (found < 0 || fields.lastIndexOf(full) !== found) throw new Error("invalid_parked_owner_field:" + full);
            return found;
        };
        const get = name => values[index(name)];
        const next = values.slice();
        const set = (name, value) => { next[index(name)] = value; };
        const pair = (prefix, suffix) => [get(prefix + "1" + suffix), get(prefix + "2" + suffix)];
        const tankNames = ["Center", "LeftMain", "RightMain", "Center2"];
        const water = tankNames.map(name => get("Fuel_" + name + "_Water_Ml"));
        const strainers = [get("Fuel_Strainer1_Water_Ml"), get("Fuel_Strainer2_Water_Ml")];
        const oil = pair("Eng", "_Oil_Gal"), health = pair("Wear_Eng", "_Health");
        let state;
        const initialized = get("Parked_Initialized");
        if (initialized !== 0 && initialized !== 1 && initialized !== 2)
            throw new Error("invalid_parked_owner_initialized");
        if (!initialized) {
            state = {
                timestamp: nowMs, shutdown: [nowMs, nowMs], health, oil,
                pansInstalled: observed.pansInstalled, pans: [{oil: 0, fuel: 0}, {oil: 0, fuel: 0}],
                groundOil: [0, 0], groundFuel: [0, 0], groundNacelleFuel: [0, 0],
                selectors: observed.selectors, tanks: observed.tanks, capacities: observed.capacities,
                water, strainers, temperature: observed.temperature, humidity: observed.humidity,
                nacelleRates: observed.nacelleRates
            };
        } else {
            const tanks = [1, 2, 3, 4].map(i => get("Parked_Tank" + i + "_Gal"));
            if (!Array.isArray(observed.tanks) || observed.tanks.length !== 4 ||
                !observed.tanks.every(amount => Number.isFinite(amount) && amount >= 0))
                throw new Error("invalid_parked_fuel_input");
            state = {
                timestamp: get("Parked_Accounted_Ms"), shutdown: pair("Parked_Shutdown", "_Ms"), health, oil,
                pansInstalled: get("Parked_Pans_Installed") === 1,
                pans: [1, 2].map(i => ({oil: get("Parked_Pan" + i + "_Oil_Gal"),
                    fuel: get("Parked_Pan" + i + "_Fuel_Gal")})),
                groundOil: pair("Parked_Ground", "_Oil_Gal"),
                groundFuel: pair("Parked_Ground", "_Selector_Fuel_Gal"),
                groundNacelleFuel: pair("Parked_Ground", "_Nacelle_Fuel_Gal"),
                selectors: pair("Parked_Selector", ""), tanks, capacities: observed.capacities,
                water, strainers, temperature: get("Parked_Temperature_K") - 273.15,
                humidity: get("Parked_Humidity_Pct"), nacelleRates: pair("Parked_Nacelle", "_Gph")
            };
            if (get("Parked_Pans_Installed") !== 0 && get("Parked_Pans_Installed") !== 1)
                throw new Error("invalid_parked_owner_pans");
            if (initialized === 2) {
                state.timestamp = nowMs; state.shutdown = [nowMs, nowMs];
                state.tanks = observed.tanks.slice(); state.selectors = observed.selectors.slice();
                state.temperature = observed.temperature; state.humidity = observed.humidity;
                state.nacelleRates = observed.nacelleRates.slice();
            } else {
                // At startup the saved balance takes priority; live changes use native quantities.
                state.tanks = observed.allowFuelReconcile === true ? tanks : observed.tanks.slice();
            }
        }
        const advanced = advanceParked(state, nowMs, observed.pansInstalled);
        // Validate the new interval's inputs before publishing its snapshot.
        waterAccumulation(observed.selectors, advanced.tanks, observed.capacities, observed.temperature,
            observed.humidity, 0, advanced.water, advanced.strainers, observed.nacelleRates);
        set("Parked_Initialized", 1); set("Parked_Accounted_Ms", nowMs);
        set("Parked_Pans_Installed", observed.pansInstalled ? 1 : 0);
        for (let i = 0; i < 2; i++) {
            const n = i + 1;
            set("Parked_Shutdown" + n + "_Ms", advanced.shutdown[i]);
            set("Eng" + n + "_Oil_Gal", advanced.oil[i]);
            if (oil[i] > 0 && advanced.oil[i] < oil[i]) {
                const fraction = advanced.oil[i] / oil[i];
                for (const name of ["OilDilutionFuel_" + n, "OilDilution_" + n])
                    set(name, get(name) * fraction);
            }
            set("Parked_Pan" + n + "_Oil_Gal", advanced.pans[i].oil);
            set("Parked_Pan" + n + "_Fuel_Gal", advanced.pans[i].fuel);
            set("Parked_Ground" + n + "_Oil_Gal", advanced.groundOil[i]);
            set("Parked_Ground" + n + "_Selector_Fuel_Gal", advanced.groundFuel[i]);
            set("Parked_Ground" + n + "_Nacelle_Fuel_Gal", advanced.groundNacelleFuel[i]);
            set("Fuel_Strainer" + n + "_Water_Ml", advanced.strainers[i]);
            set("Parked_Selector" + n, observed.selectors[i]);
            set("Parked_Nacelle" + n + "_Gph", observed.nacelleRates[i]);
        }
        for (let i = 0; i < 4; i++) {
            set("Parked_Tank" + (i + 1) + "_Gal", advanced.tanks[i]);
            set("Fuel_" + tankNames[i] + "_Water_Ml", advanced.water[i]);
        }
        set("Parked_Temperature_K", observed.temperature + 273.15);
        set("Parked_Humidity_Pct", observed.humidity);
        if (observed.temperature + 273.15 < 0 || observed.temperature + 273.15 > 400)
            throw new Error("invalid_parked_owner_temperature");
        return {values: next, fuelBefore: observed.tanks.slice(), fuelAfter: advanced.tanks.slice()};
    }

    const api = { seepageGallons, seepageBetween, selectorLeaks, collect, waterAccumulation, advanceParked, planOwner };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.LovisParkedLeak = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

(function(root) {
    "use strict";
    function fail(message) { throw new Error(message); }
    function finite(value) { return typeof value === "number" && Number.isFinite(value); }
    function clone(state) {
        return {values:state.values.slice(),controls:state.controls.slice(),log:state.log.slice()};
    }
    function Owner(env, metadata) {
        this.env=env;this.meta=metadata;this.phase="disabled";this.reason="";
        this.state=null;this.sequence=0;this.elapsed=0;this.pending=false;
        this.title="";this.incarnation="";this.lastTime=null;
        this.gauge=null;this.batch=null;this.outputs=[];
    }
    Owner.prototype.check=function() {
        if(this.phase==="fenced"||this.phase==="stopped")fail("owner_fenced_or_stopped");
        if(this.env.title()!==this.title || this.env.incarnation()!==this.incarnation)
            fail("aircraft_or_lifecycle_changed");
        var time=this.env.simulationTime();
        if(!finite(time)||time<0||(this.lastTime!==null&&time<this.lastTime))
            fail("simulation_time_invalidated");
        return time;
    };
    Owner.prototype.fence=async function(error) {
        this.phase="fenced";this.reason=String(error&&error.message||error);
        this.env.report(this.reason);
        if(this.gauge&&this.gauge.tireDamage&&this.gauge.tireDamage.pullRequested&&this.env.releaseTires) {
            try {await this.env.releaseTires();this.gauge.tireDamage.pullRequested=false;}
            catch(releaseError) {this.env.report("tire_release_failed: "+String(releaseError&&releaseError.message||releaseError));}
        }
        if(this.gauge&&this.gauge.tailwheelShimmy&&this.gauge.tailwheelShimmy.physicalRequested&&this.env.releaseShimmy) {
            try {await this.env.releaseShimmy();this.gauge.tailwheelShimmy.physicalRequested=false;}
            catch(releaseError) {this.env.report("shimmy_release_failed: "+String(releaseError&&releaseError.message||releaseError));}
        }
    };
    Owner.prototype.validate=function(state) {
        if(!state||!Array.isArray(state.values)||state.values.length!==this.meta.fields.length||
            !state.values.every(finite)||!Array.isArray(state.controls)||
            state.controls.length!==this.meta.controls.length||!state.controls.every(finite)||
            !Array.isArray(state.log)||state.log.length>250||
            !state.log.every(function(entry){return typeof entry==="string"&&!/[\u0000-\u001f\u007f]/.test(entry);}))
            fail("invalid_owner_record");
    };
    Owner.prototype.start=async function(options,gauge) {
        if(this.phase!=="disabled"||!options||options.enable!==true||
            options.confirmSingleWriter!==true||options.confirmProjection!==true)
            fail("explicit_owner_start_required");
        this.title=options.title;this.incarnation=options.incarnation;
        if(typeof this.title!=="string"||typeof this.incarnation!=="string"||!this.incarnation)
            fail("missing_owner_identity");
        this.phase="opening";this.pending=true;
        try {
            this.check();
            // A failed read never selects creation. Creation is a separate reviewed mode.
            var receipt=await this.env.open({title:this.title,incarnation:this.incarnation,
                mode:options.mode,initial:options.initial});
            this.check();this.validate(receipt.state);
            if(receipt.sequence!==0)fail("unexpected_initial_sequence");
            var state=clone(receipt.state);
            if(this.meta.fuelSelectorRestoreEnabled!==false&&
                state.log.some(function(entry){return entry.indexOf("LOVIS_FUEL_RESTORE:")===0;})&&
                receipt.legacyFuelAcknowledged!==true)
                fail("fuel_selector_restore_previous_unknown");
            await this.env.project(state,this.title,this.incarnation);
            this.check();
            this.state=state;this.gauge=gauge;gauge.eventLog=state.log.slice();
            this.lastTime=this.env.simulationTime();this.phase="ready";
        } catch(error) {await this.fence(error);throw error;}
        finally {this.pending=false;}
    };
    Owner.prototype.get=function(name,unit) {
        if(!this.batch)fail("read_outside_owner_batch");
        this.check();
        var index=this.meta.fields.indexOf(name);
        if(index>=0)return this.batch.values[index];
        for(var i=this.outputs.length-1;i>=0;--i)
            if(this.outputs[i].name===name)return this.outputs[i].value;
        var value=this.env.get(name,unit);
        if(typeof value==="boolean")value=value?1:0;
        if(!finite(value))fail("invalid_native_input:"+name);
        return value;
    };
    Owner.prototype.set=function(name,unit,value) {
        if(!this.batch||!finite(value))fail("invalid_owner_output:"+name);
        this.check();
        var index=this.meta.fields.indexOf(name);
        if(index>=0)this.batch.values[index]=value;
        this.outputs.push({name:name,unit:unit,value:value});
    };
    Owner.prototype.log=function(key,value) {
        if(!this.batch||key!=="LOVIS_DC3_MX_LOG"||value!==this.gauge.eventLog.join("~"))
            fail("unexpected_legacy_storage_write");
        this.batch.log=this.gauge.eventLog.slice();
    };
    Owner.prototype.frame=async function(dt) {
        if(this.phase!=="ready")fail("owner_not_ready");
        if(this.pending)fail("concurrent_owner_frame");
        if(!finite(dt)||dt<0||dt>2||(dt===0&&this.sequence!==0))fail("invalid_gauge_delta");
        this.pending=true;
        var priorLog=this.gauge.eventLog.slice();
        try {
            this.check();
            if(this.env.beginFrame)await this.env.beginFrame(dt);
            var time=this.check();
            if(this.env.parked) {
                var parked=await this.env.parked(this.state,this.sequence);
                this.check();
                if(parked) {
                    this.validate(parked.state);
                    if(parked.sequence!==this.sequence+1||parked.checkpoint!==true)
                        fail("invalid_parked_commit_receipt");
                    this.state=clone(parked.state);this.sequence=parked.sequence;
                }
            }
            this.batch=clone(this.state);this.outputs=[];
            var pilotSquawk=this.env.pilotSquawkRequested?this.env.pilotSquawkRequested():null;
            if(pilotSquawk)this.gauge.applyPilotSquawk(pilotSquawk);
            var clear=this.env.clearRequested?this.env.clearRequested():false;
            if(typeof clear!=="boolean")fail("invalid_clear_request_status");
            if(clear) {
                this.gauge.eventLog=[];this.batch.log=[];
                this.set("L:Lovis_Log_Count","number",0);
            }
            // A frozen SDK clock must not accumulate maintenance time while paused.
            var advancing=dt>0&&time!==this.lastTime,controlsReady=false;
            if(advancing) {
                this.env.xml(this,dt);
                this.gauge.updateCrewOxygen(dt);
                this.gauge.updateDeiceBootMaintenance(dt);
                if(this.gauge.aircraftVariant==="classic"||this.gauge.aircraftVariant==="retrofit")
                    this.gauge.updateNativeBattery();
                else fail("maintenance_aircraft_variant_unavailable");
                controlsReady=this.env.controls?this.env.controls(this,dt):true;
                if(this.env.fuelJournal) {
                    await this.env.fuelJournal();
                    this.check();
                }
                if(controlsReady)this.gauge.updateExtendedMaintenance(dt);
            }
            if(typeof controlsReady!=="boolean")fail("invalid_control_readiness");
            this.gauge.updateTireFailures(advancing?dt:0,
                advancing?controlsReady:this.gauge.cockpitRestored===true);
            this.gauge.updateTailwheelShimmy(advancing?dt:0,
                advancing?controlsReady:this.gauge.cockpitRestored===true);
            if(controlsReady)this.gauge.checkCockpitActions(dt);
            var motion=controlsReady?this.get("MOTION SIMULATION","bool"):0;
            if(motion!==0&&motion!==1)fail("invalid_wear_motion");
            if(controlsReady&&motion&&advancing) {
                this.gauge.updateOilDilution(dt);
                this.gauge.updatePropDome(dt);
            }
            var elapsed=this.elapsed+(controlsReady&&motion?dt:0),wearDue=elapsed>=3;
            if(wearDue)this.gauge.evaluateWearAndBathtub(elapsed);
            var logChanged=this.gauge.eventLog.length!==priorLog.length||
                this.gauge.eventLog.some(function(entry,index){return entry!==priorLog[index];});
            var actionCompleted=this.outputs.some(function(output){
                return output.value===0&&(output.name==="L:Lovis_Service_Aircraft"||
                    output.name.indexOf("L:Lovis_Cmd_")===0);
            });
            var failureChanged=this.meta.fields.some(function(name,index){
                return (/^L:Lovis_(Fail_|Fault_)/.test(name)||name==="L:Lovis_CO2_Bottle_Used")&&
                    this.batch.values[index]!==this.state.values[index];
            },this);
            var checkpoint=wearDue||clear||logChanged||actionCompleted||failureChanged;
            if(checkpoint)this.batch.controls=this.meta.controls.map(function(name){
                var value=this.get(name,"number");
                if(!finite(value))fail("invalid_control_archive:"+name);
                return value;
            },this);
            this.batch.log=this.gauge.eventLog.slice();
            this.validate(this.batch);this.check();
            await this.env.publish(this.outputs.slice(),this.title,this.incarnation);
            if(this.gauge.tireDamage) {
                var tireRequest=this.outputs.find(function(output){return output.name==="L:Lovis_Tire_Pull_Request";});
                if(tireRequest)this.gauge.tireDamage.pullRequested=tireRequest.value!==0;
            }
            this.check();
            var next=clone(this.batch);
            // Send owner memory, never reread the native persistent LVars for a save.
            var receipt=await this.env.commit({title:this.title,incarnation:this.incarnation,
                sequence:this.sequence+1,state:next,checkpoint:checkpoint,clearApplied:clear});
            this.check();
            if(receipt.sequence!==this.sequence+1||receipt.checkpoint!==checkpoint)
                fail("invalid_commit_receipt");
            this.state=next;this.sequence=receipt.sequence;
            this.elapsed=wearDue?0:elapsed;this.lastTime=time;
            return {sequence:this.sequence,checkpoint:checkpoint,wearDue:wearDue};
        } catch(error) {
            this.gauge.eventLog=priorLog;await this.fence(error);throw error;
        } finally {this.batch=null;this.outputs=[];this.pending=false;}
    };
    Owner.prototype.checkpoint=async function() {
        if(this.phase!=="ready"||this.pending)fail("owner_not_idle");
        this.pending=true;
        try {
            this.check();
            var receipt=await this.env.commit({title:this.title,incarnation:this.incarnation,
                sequence:this.sequence+1,state:clone(this.state),checkpoint:true});
            this.check();
            if(receipt.sequence!==this.sequence+1||receipt.checkpoint!==true)fail("invalid_commit_receipt");
            this.sequence=receipt.sequence;return receipt;
        }catch(error){await this.fence(error);throw error;}
        finally{this.pending=false;}
    };
    Owner.prototype.parkedCheckpoint=async function() {
        if(!this.env.parked)return;
        if(this.phase!=="ready"||this.pending)fail("parked_owner_busy");
        this.pending=true;
        try {
            this.check();
            var receipt=await this.env.parked(this.state,this.sequence,true);
            this.check();
            if(receipt) {
                this.validate(receipt.state);
                if(receipt.sequence!==this.sequence+1||receipt.checkpoint!==true)
                    fail("invalid_parked_commit_receipt");
                this.state=clone(receipt.state);this.sequence=receipt.sequence;
            }
        }catch(error){await this.fence(error);throw error;}
        finally{this.pending=false;}
    };
    Owner.prototype.generatorIsolationTest=async function(options,checkAuthorization,confirmedAt) {
        if(!options||options.confirm!==true||typeof options.testId!=="string"||!/^[a-f0-9]{32}$/.test(options.testId)||/^0{32}$/.test(options.testId)||
            (options.generator!==1&&options.generator!==2)||(options.action!=="apply"&&options.action!=="recover")||
            options.title!==this.title||options.incarnation!==this.incarnation)
            fail("explicit_current_generator_test_authorization_required");
        if(this.phase!=="ready"||this.pending)fail("generator_test_owner_not_idle");
        this.pending=true;
        var priorLog=this.gauge.eventLog.slice(),refused=false,self=this;
        function refuse(reason){refused=true;fail("generator_test_refused:"+reason);}
        function requireHealthyPower() {
            if(self.get("ELECTRICAL MASTER BATTERY:Main_Battery","bool")!==1||
                self.get("ELECTRICAL MASTER BATTERY:Battery_Cart","bool")!==0||
                self.get("EXTERNAL POWER ON:External_Power","bool")!==0||
                self.get("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS","volts")<=0)refuse("ship_power_required");
            for(var engine=1;engine<=2;++engine) {
                var generatorName=engine===1?"LH_Alternator":"RH_Alternator";
                var lineName=engine===1?"LH_Alternator_Line":"RH_Alternator_Line";
                if(self.get("L:Lovis_Fail_Gen"+engine,"bool")!==0||
                    self.get("L:Lovis_Fail_GenReg"+engine,"bool")!==0||
                    self.get("L:Lovis_Gen"+engine+"_Relay_Tripped","bool")!==0)
                    refuse("existing_fault");
                if(self.get("GENERAL ENG RPM:"+engine,"rpm")<=0||
                    self.get("GENERAL ENG COMBUSTION:"+engine,"bool")!==1||
                    self.get("ENG FAILED:"+engine,"bool")!==0||
                    self.get("L:Lovis_Fail_Eng"+engine,"bool")!==0||
                    self.get("L:Lovis_Fire_Eng"+engine,"bool")!==0||
                    self.get("GENERAL ENG MASTER ALTERNATOR:"+engine,"bool")!==1||
                    self.get("ELECTRICAL GENERATOR SWITCH:"+generatorName,"bool")!==1||
                    self.get("ELECTRICAL GENERATOR ACTIVE:"+generatorName,"bool")!==1||
                    self.get("ELECTRICAL GENERATOR VOLTAGE:"+generatorName,"volts")<=0||
                    self.get("ELECTRICAL GENERATOR AMPS:"+generatorName,"amperes")<=0||
                    self.get("LINE CONNECTION ON:"+lineName,"bool")!==1||
                    self.get("L:1:Lovis_Gen"+engine+"_Isolation_Enabled","number")!==1||
                    self.get("L:1:Lovis_Gen"+engine+"_Isolation_State","number")!==0)
                    refuse("healthy_powered_generators_required");
            }
        }
        try {
            this.check();
            if(this.env.beginFrame)await this.env.beginFrame(0);
            this.check();this.batch=clone(this.state);this.outputs=[];
            if(checkAuthorization)checkAuthorization();
            if(this.gauge.aircraftVariant!=="classic")refuse("classic_only");
            if(this.get("MOTION SIMULATION","bool")!==1)refuse("simulation_not_running");
            if(this.get("SIM ON GROUND","bool")!==1||this.get("BRAKE PARKING INDICATOR","bool")!==1)
                refuse("parked_brake_required");
            if(this.env.clearRequested&&this.env.clearRequested())refuse("pending_log_clear");
            if(this.gauge.eventLog.length!==this.batch.log.length||
                this.gauge.eventLog.some(function(entry,index){return entry!==self.batch.log[index];}))
                refuse("uncommitted_log_changes");
            var field="L:Lovis_Fail_Gen"+options.generator;
            var marker="LOVIS_GENERATOR_TEST:"+options.testId+":"+options.generator+":ACTIVE";
            var index=this.batch.log.indexOf(marker);
            if(typeof this.env.readCheckpoint!=="function")refuse("saved_checkpoint_unavailable");
            var saved=await this.env.readCheckpoint();
            this.check();
            if(!saved||saved.status!=="checkpoint_read"||saved.title!==this.title||
                saved.savedOwner!==this.incarnation||!Number.isSafeInteger(saved.savedRevision)||
                saved.savedRevision<1||typeof saved.savedChecksum!=="string"||
                !/^[a-f0-9]{16}$/.test(saved.savedChecksum))
                refuse("saved_checkpoint_unavailable");
            this.validate(saved.state);
            if(options.action==="apply") {
                if(this.gauge.eventLog.length>248||
                    this.gauge.eventLog.some(function(entry){return /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(entry);})||
                    this.gauge.eventLog.some(function(entry){return entry.indexOf("LOVIS_GENERATOR_TEST:"+options.testId+":")===0;}))
                    refuse("test_provenance_or_log_capacity");
                if(saved.state.log.length!==this.batch.log.length||
                    saved.state.log.some(function(entry,i){return entry!==self.batch.log[i];}))
                    refuse("saved_test_provenance_mismatch");
                for(var savedEngine=1;savedEngine<=2;++savedEngine) {
                    var fields=["L:Lovis_Fail_Gen"+savedEngine,"L:Lovis_Fail_GenReg"+savedEngine,
                        "L:Lovis_Gen"+savedEngine+"_Relay_Tripped"];
                    if(fields.some(function(name){return saved.state.values[self.meta.fields.indexOf(name)]!==0;}))
                        refuse("saved_test_provenance_mismatch");
                }
                requireHealthyPower();
                var baseline={
                    version:1,owner:this.incarnation,simulationTime:this.check(),
                    savedRevision:saved.savedRevision,savedChecksum:saved.savedChecksum,
                    source:{
                        ground:this.get("SIM ON GROUND","bool"),brake:this.get("BRAKE PARKING INDICATOR","bool"),
                        ship:this.get("ELECTRICAL MASTER BATTERY:Main_Battery","bool"),
                        cart:this.get("ELECTRICAL MASTER BATTERY:Battery_Cart","bool"),
                        external:this.get("EXTERNAL POWER ON:External_Power","bool"),
                        bus:this.get("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS","volts"),
                        batteryCurrent:this.get("ELECTRICAL BATTERY LOAD:Main_Battery","amperes")
                    },generators:[1,2].map(function(engine){return {
                        name:engine===1?"LH_Alternator":"RH_Alternator",
                        rpm:self.get("GENERAL ENG RPM:"+engine,"rpm"),
                        combustion:self.get("GENERAL ENG COMBUSTION:"+engine,"bool"),
                        engineFailure:self.get("ENG FAILED:"+engine,"bool"),
                        customFailure:self.get("L:Lovis_Fail_Eng"+engine,"bool"),
                        fire:self.get("L:Lovis_Fire_Eng"+engine,"bool"),
                        master:self.get("GENERAL ENG MASTER ALTERNATOR:"+engine,"bool"),
                        switchPosition:self.get("L:DUCKWORKS_SWITCH_DC_GEN"+engine+"_Position","number"),
                        generatorSwitch:self.get("ELECTRICAL GENERATOR SWITCH:"+(engine===1?"LH_Alternator":"RH_Alternator"),"bool"),
                        active:self.get("ELECTRICAL GENERATOR ACTIVE:"+(engine===1?"LH_Alternator":"RH_Alternator"),"bool"),
                        amps:self.get("ELECTRICAL GENERATOR AMPS:"+(engine===1?"LH_Alternator":"RH_Alternator"),"amperes"),
                        voltage:self.get("ELECTRICAL GENERATOR VOLTAGE:"+(engine===1?"LH_Alternator":"RH_Alternator"),"volts"),
                        online:self.get("L:Lovis_Gen"+engine+"_Online","bool"),
                        lineConnected:self.get("LINE CONNECTION ON:"+(engine===1?"LH_Alternator_Line":"RH_Alternator_Line"),"bool"),
                        failure:self.get("L:Lovis_Fail_Gen"+engine,"bool"),
                        regulator:self.get("L:Lovis_Fail_GenReg"+engine,"bool"),
                        relay:self.get("L:Lovis_Gen"+engine+"_Relay_Tripped","bool"),
                        isolationEnabled:self.get("L:1:Lovis_Gen"+engine+"_Isolation_Enabled","number"),
                        isolationState:self.get("L:1:Lovis_Gen"+engine+"_Isolation_State","number")
                    };})
                };
                if(this.get("SIM ON GROUND","bool")!==1||this.get("BRAKE PARKING INDICATOR","bool")!==1)
                    refuse("parked_brake_required");
                requireHealthyPower();
                var baselineEntry="LOVIS_GENERATOR_TEST:"+options.testId+":"+options.generator+
                    ":BASELINE:"+JSON.stringify(baseline);
                if(baselineEntry.length>1024)refuse("test_journal_baseline_too_large");
                this.gauge.eventLog.push(marker,baselineEntry);
                this.batch.log=this.gauge.eventLog.slice();
                if(typeof this.env.prepareGeneratorJournal!=="function")refuse("test_journal_unavailable");
                if(saved.savedRevision>=Number.MAX_SAFE_INTEGER)refuse("test_journal_revision_exhausted");
                if(checkAuthorization)checkAuthorization();
                var journalState=clone(this.batch);
                var journalReceipt=await this.env.prepareGeneratorJournal({
                    title:this.title,incarnation:this.incarnation,sequence:this.sequence+1,
                    state:journalState,savedRevision:saved.savedRevision,savedChecksum:saved.savedChecksum,
                    generator:options.generator,testId:options.testId
                });
                this.check();
                if(journalReceipt.sequence!==this.sequence+1||journalReceipt.checkpoint!==true)
                    fail("invalid_generator_journal_receipt");
                this.state=journalState;this.sequence=journalReceipt.sequence;
                priorLog=this.gauge.eventLog.slice();
                var previousRevision=saved.savedRevision;
                saved=await this.env.readCheckpoint();
                this.check();
                if(!saved||saved.status!=="checkpoint_read"||saved.title!==this.title||
                    saved.savedOwner!==this.incarnation||saved.savedRevision!==previousRevision+1||
                    typeof saved.savedChecksum!=="string"||!/^[a-f0-9]{16}$/.test(saved.savedChecksum))
                    fail("generator_journal_checkpoint_unavailable");
                this.validate(saved.state);
                if(saved.state.values.some(function(value,i){return value!==journalState.values[i];})||
                    saved.state.controls.some(function(value,i){return value!==journalState.controls[i];})||
                    saved.state.log.length!==journalState.log.length||
                    saved.state.log.some(function(value,i){return value!==journalState.log[i];}))
                    fail("generator_journal_checkpoint_mismatch");
                if(this.get("SIM ON GROUND","bool")!==1||this.get("BRAKE PARKING INDICATOR","bool")!==1)
                    refuse("parked_brake_required");
                requireHealthyPower();
                this.set(field,"bool",1);
            } else {
                var demand=this.get(field,"bool");
                if(index<0||(demand!==0&&demand!==1))refuse("matching_active_test_required");
                var savedMarkers=saved.state.log.filter(function(entry){return entry===marker;});
                if(savedMarkers.length!==1||saved.state.values[this.meta.fields.indexOf(field)]!==demand)
                    refuse("saved_test_provenance_mismatch");
                this.gauge.eventLog[index]=marker.replace(/:ACTIVE$/,":RECOVERED");
                if(demand===1)this.set(field,"bool",0);
            }
            this.set("L:Lovis_Log_Count","number",this.gauge.eventLog.length);
            this.batch.log=this.gauge.eventLog.slice();
            this.batch.controls=this.meta.controls.map(function(name){return self.get(name,"number");});
            if(this.get("MOTION SIMULATION","bool")!==1)refuse("simulation_not_running");
            this.validate(this.batch);this.check();
            if(checkAuthorization)checkAuthorization();
            await this.env.publish(this.outputs.slice(),this.title,this.incarnation,
                {action:options.action,revision:saved.savedRevision,checksum:saved.savedChecksum,
                    confirmedAt:confirmedAt===undefined?Date.now():confirmedAt});
            this.check();
            var next=clone(this.batch);
            var receipt=await this.env.commit({title:this.title,incarnation:this.incarnation,
                sequence:this.sequence+1,state:next,checkpoint:true,clearApplied:false});
            this.check();
            if(receipt.sequence!==this.sequence+1||receipt.checkpoint!==true)fail("invalid_generator_test_receipt");
            this.state=next;this.sequence=receipt.sequence;
            return {testId:options.testId,generator:options.generator,sequence:this.sequence,
                status:options.action==="apply"?"test_demand_saved":
                    demand===1?"test_demand_cleared":"test_demand_already_clear"};
        } catch(error) {
            this.gauge.eventLog=priorLog;
            if(!refused)await this.fence(error);
            throw error;
        } finally {this.batch=null;this.outputs=[];this.pending=false;}
    };
    Owner.prototype.stop=async function() {
        await this.checkpoint();
        try {
            await this.env.close(this.title,this.incarnation);this.phase="stopped";
        }catch(error){await this.fence(error);throw error;}
    };
    if(typeof module!=="undefined"&&module.exports)module.exports={Owner:Owner};
    else root.LovisAutomaticOwner20261122={Owner:Owner};
})(typeof window!=="undefined"?window:globalThis);

(function(root) {
    "use strict";
    var binary={
        "+":function(a,b){return a+b;},"-":function(a,b){return a-b;},
        "*":function(a,b){return a*b;},"/":function(a,b){return a/b;},
        "%":function(a,b){return a%b;},min:Math.min,max:Math.max,
        ">":function(a,b){return +(a>b);},"<":function(a,b){return +(a<b);},
        ">=":function(a,b){return +(a>=b);},"<=":function(a,b){return +(a<=b);},
        "==":function(a,b){return +(a===b);},"!=":function(a,b){return +(a!==b);},
        "|":function(a,b){return a|b;},
        and:function(a,b){return +!!(a&&b);},or:function(a,b){return +!!(a||b);},
        "&&":function(a,b){return +!!(a&&b);},"||":function(a,b){return +!!(a||b);}
    };
    var unary={"!":function(a){return +!a;},"++":function(a){return a+1;},
        "--":function(a){return a-1;},abs:Math.abs,int:Math.trunc,
        "/-/":function(a){return -a;},sin:Math.sin,cos:Math.cos};
    function execute(program,owner) {
        var stack=[],registers=[];
        for(var i=0;i<16;++i)registers.push(0);
        function pop() {
            if(!stack.length)throw new Error("owner_rpn_stack_underflow");
            return stack.pop();
        }
        function run(sequence) {
            sequence.forEach(function(token) {
                if(typeof token==="object"){run(pop()!==0?token.yes:token.no);return;}
                if(token.charAt(0)==="(") {
                    var parts=token.slice(1,-1).split(","),name=parts[0].trim();
                    var unit=parts.length>1?parts[1].trim():"number";
                    if(name.charAt(0)===">")owner.set(name.slice(1),unit,pop());
                    else stack.push(owner.get(name,unit));
                } else if(token==="p")pop();
                else if(/^sp?\d+$/.test(token)) {
                    var index=Number(token.replace(/^sp?/,""));
                    if(index>=16||!stack.length)throw new Error("owner_rpn_register_error");
                    registers[index]=token.slice(0,2)==="sp"?pop():stack[stack.length-1];
                } else if(/^l\d+$/.test(token)) {
                    var register=Number(token.slice(1));
                    if(register>=16)throw new Error("owner_rpn_register_error");
                    stack.push(registers[register]);
                } else if(Object.prototype.hasOwnProperty.call(binary,token)) {
                    var b=pop(),a=pop();stack.push(binary[token](a,b));
                } else if(Object.prototype.hasOwnProperty.call(unary,token))stack.push(unary[token](pop()));
                else {
                    var number=Number(token);
                    if(!Number.isFinite(number))throw new Error("owner_rpn_invalid_token");
                    stack.push(number);
                }
            });
        }
        run(program);
    }
    function Scheduler(programs) {
        this.programs=programs;this.counts=programs.map(function(){return 0;});this.lastTime=null;
        this.clock=0;this.compensation=0;
    }
    Scheduler.prototype.tick=function(owner,dt) {
        if(!Number.isFinite(dt)||dt<=0||dt>2)throw new Error("invalid_scheduler_delta");
        var end=owner.check(),start=this.lastTime===null?end:this.lastTime,events=[];
        // Compensated accumulation and integer ticks prevent floating-point boundary skips.
        var added=dt-this.compensation,total=this.clock+added;
        this.compensation=(total-this.clock)-added;
        this.programs.forEach(function(program,i) {
            var scaled=total*program.frequency;
            var count=Math.floor(scaled+8*Number.EPSILON*Math.max(1,scaled));
            if(!Number.isSafeInteger(count)||count<this.counts[i])throw new Error("invalid_scheduler_count");
            for(var tick=this.counts[i]+1;tick<=count;++tick)
                events.push({at:Math.max(0,Math.min(dt,tick/program.frequency-this.clock)),
                    index:i,code:program.code});
            this.counts[i]=count;
        },this);
        events.sort(function(a,b){return a.at-b.at||a.index-b.index;});
        events.forEach(function(event) {
            var time=start+(end-start)*event.at/dt;
            execute(event.code,{
                get:function(name,unit){return name==="E:SIMULATION TIME"?time:owner.get(name,unit);},
                set:function(name,unit,value){return owner.set(name,unit,value);}
            });
        });
        this.lastTime=end;this.clock=total;
    };
    var api={execute:execute,Scheduler:Scheduler};
    if(typeof module!=="undefined"&&module.exports)module.exports=api;
    else root.LovisAutomaticOwnerRpn20261122=api;
})(typeof window!=="undefined"?window:globalThis);

window.LovisAutomaticOwnerPrograms20261122={"metadata":{"fields":["L:Lovis_Eng1_Oil_Gal","L:Lovis_Eng2_Oil_Gal","L:Lovis_Hyd_Fluid_Pct","L:Lovis_Battery_Charge_Pct","L:Lovis_Wear_Eng1_Health","L:Lovis_Wear_Eng2_Health","L:Lovis_Wear_Prop1_Health","L:Lovis_Wear_Prop2_Health","L:Lovis_Wear_Gen1_Health","L:Lovis_Wear_Gen2_Health","L:Lovis_Wear_Flap_Health","L:Lovis_Wear_Gear_Health","L:Lovis_Wear_Hyd_Health","L:Lovis_Wear_Vac_Health","L:Lovis_Wear_Brakes_Health","L:Lovis_Plug_Foul_1","L:Lovis_Plug_Foul_2","L:Lovis_Carb_Ice_1","L:Lovis_Carb_Ice_2","L:Lovis_Hours_Since_Insp","L:Lovis_Hobbs_Eng1","L:Lovis_Hobbs_Eng2","L:Lovis_Flight_Last","L:Lovis_Landing_Cycles","L:Lovis_Fault_Eng1","L:Lovis_Fault_Eng2","L:Lovis_Fault_Sys","L:Lovis_CO2_Bottle_Used","L:Lovis_Fail_Gen1","L:Lovis_Fail_Gen2","L:Lovis_Fail_Vac","L:Lovis_Fail_Eng1","L:Lovis_Fail_Eng2","L:Lovis_Fail_BrakeL","L:Lovis_Fail_BrakeR","L:Lovis_Fail_EngFPump1","L:Lovis_Fail_EngFPump2","L:Lovis_Fail_GenReg1","L:Lovis_Fail_GenReg2","L:Lovis_Gen1_Relay_Tripped","L:Lovis_Gen2_Relay_Tripped","L:Lovis_Oxy1_Usable_L","L:Lovis_Oxy2_Usable_L","L:Lovis_Wear_Boots_Health","L:Lovis_Boots_Operating_Hours","L:Lovis_Hours_Since_50Hr_Insp","L:Lovis_Hours_Since_100Hr_Insp","L:Lovis_Tire_Left_Psi","L:Lovis_Tire_Right_Psi","L:Lovis_Tire_Tail_Psi","L:Lovis_Tire_Left_Health","L:Lovis_Tire_Right_Health","L:Lovis_Tire_Tail_Health","L:Lovis_Hyd_Accumulator_Precharge_Psi","L:Lovis_Fuel_Center_Water_Ml","L:Lovis_Fuel_Center_Sediment_Ml","L:Lovis_Fuel_LeftMain_Water_Ml","L:Lovis_Fuel_LeftMain_Sediment_Ml","L:Lovis_Fuel_RightMain_Water_Ml","L:Lovis_Fuel_RightMain_Sediment_Ml","L:Lovis_Fuel_Center2_Water_Ml","L:Lovis_Fuel_Center2_Sediment_Ml","L:Lovis_Fuel_Strainer1_Water_Ml","L:Lovis_Fuel_Strainer1_Sediment_Ml","L:Lovis_Fuel_Strainer2_Water_Ml","L:Lovis_Fuel_Strainer2_Sediment_Ml","L:Lovis_Prop_Alcohol_Pct","L:Lovis_Windshield_Alcohol_Pct","L:Lovis_Battery_Electrolyte_Pct","L:Lovis_Item_1_Hours","L:Lovis_Item_1_Cycles","L:Lovis_Item_1_History_Known","L:Lovis_Item_2_Hours","L:Lovis_Item_2_Cycles","L:Lovis_Item_2_History_Known","L:Lovis_Item_3_Hours","L:Lovis_Item_3_Cycles","L:Lovis_Item_3_History_Known","L:Lovis_Item_4_Hours","L:Lovis_Item_4_Cycles","L:Lovis_Item_4_History_Known","L:Lovis_Item_5_Hours","L:Lovis_Item_5_Cycles","L:Lovis_Item_5_History_Known","L:Lovis_Item_6_Hours","L:Lovis_Item_6_Cycles","L:Lovis_Item_6_History_Known","L:Lovis_Item_7_Hours","L:Lovis_Item_7_Cycles","L:Lovis_Item_7_History_Known","L:Lovis_Item_8_Hours","L:Lovis_Item_8_Cycles","L:Lovis_Item_8_History_Known","L:Lovis_Item_9_Hours","L:Lovis_Item_9_Cycles","L:Lovis_Item_9_History_Known","L:Lovis_Item_10_Hours","L:Lovis_Item_10_Cycles","L:Lovis_Item_10_History_Known","L:Lovis_Item_11_Hours","L:Lovis_Item_11_Cycles","L:Lovis_Item_11_History_Known","L:Lovis_Item_12_Hours","L:Lovis_Item_12_Cycles","L:Lovis_Item_12_History_Known","L:Lovis_Item_13_Hours","L:Lovis_Item_13_Cycles","L:Lovis_Item_13_History_Known","L:Lovis_Item_14_Hours","L:Lovis_Item_14_Cycles","L:Lovis_Item_14_History_Known","L:Lovis_Item_15_Hours","L:Lovis_Item_15_Cycles","L:Lovis_Item_15_History_Known","L:Lovis_Parked_Initialized","L:Lovis_Parked_Accounted_Ms","L:Lovis_Parked_Shutdown1_Ms","L:Lovis_Parked_Shutdown2_Ms","L:Lovis_Parked_Pans_Installed","L:Lovis_Parked_Pan1_Oil_Gal","L:Lovis_Parked_Pan1_Fuel_Gal","L:Lovis_Parked_Pan2_Oil_Gal","L:Lovis_Parked_Pan2_Fuel_Gal","L:Lovis_Parked_Ground1_Oil_Gal","L:Lovis_Parked_Ground2_Oil_Gal","L:Lovis_Parked_Ground1_Nacelle_Fuel_Gal","L:Lovis_Parked_Ground2_Nacelle_Fuel_Gal","L:Lovis_Parked_Ground1_Selector_Fuel_Gal","L:Lovis_Parked_Ground2_Selector_Fuel_Gal","L:Lovis_Parked_Tank1_Gal","L:Lovis_Parked_Tank2_Gal","L:Lovis_Parked_Tank3_Gal","L:Lovis_Parked_Tank4_Gal","L:Lovis_Parked_Temperature_K","L:Lovis_Parked_Humidity_Pct","L:Lovis_Parked_Selector1","L:Lovis_Parked_Selector2","L:Lovis_Parked_Nacelle1_Gph","L:Lovis_Parked_Nacelle2_Gph","L:Lovis_WearRate_Global","L:Lovis_WearRate_Engines","L:Lovis_WearRate_Propellers","L:Lovis_WearRate_Electrical","L:Lovis_WearRate_Hydraulics","L:Lovis_WearRate_Brakes","L:Lovis_WearRate_Vacuum","L:Lovis_WearRate_Deice","L:Lovis_WearRate_Tires","L:Lovis_Airframe_Operating_Hours","L:Lovis_Wear_FuelPump1_Health","L:Lovis_Wear_FuelPump2_Health","L:Lovis_Wear_Magneto1_Health","L:Lovis_Wear_Magneto2_Health","L:Lovis_Wear_HydPump1_Health","L:Lovis_Wear_HydPump2_Health","L:Lovis_Airframe_History_Known","L:Lovis_Inspected_Eng1","L:Lovis_Inspected_Eng2","L:Lovis_Inspected_Prop1","L:Lovis_Inspected_Prop2","L:Lovis_Inspected_Gen1","L:Lovis_Inspected_Gen2","L:Lovis_Inspected_FuelPump1","L:Lovis_Inspected_FuelPump2","L:Lovis_Inspected_Magneto1","L:Lovis_Inspected_Magneto2","L:Lovis_Inspected_Flap","L:Lovis_Inspected_Gear","L:Lovis_Inspected_Hyd","L:Lovis_Inspected_Vac","L:Lovis_Inspected_HydPump1","L:Lovis_Inspected_HydPump2","L:Lovis_Inspected_Boots","L:Lovis_Inspected_Brakes","L:Lovis_Inspected_Plug_Foul_1","L:Lovis_Inspected_Plug_Foul_2","L:Lovis_Wear_Gyro_Health","L:Lovis_Inspected_Gyro","L:Lovis_Gyro_Cycle_State","L:Lovis_Gyro_Shutdown_Cages","L:Lovis_Wear_Starter1_Health","L:Lovis_Wear_Starter2_Health","L:Lovis_Inspected_Starter1","L:Lovis_Inspected_Starter2","L:Lovis_Starter1_Heat","L:Lovis_Starter2_Heat","L:Lovis_Fail_Starter1","L:Lovis_Fail_Starter2","L:Lovis_Wear_Enabled","L:Lovis_OilDilution_1","L:Lovis_OilDilution_2","L:Lovis_OilDilutionFuel_1","L:Lovis_OilDilutionFuel_2","L:Lovis_PropDomeTempK_1","L:Lovis_PropDomeTempK_2","L:Lovis_PropDomeDilution_1","L:Lovis_PropDomeDilution_2","L:Lovis_PropDomeTime_1","L:Lovis_PropDomeTime_2"],"maintenanceSupplies":[{"name":"Tire_Left_Psi","label":"LEFT MAIN TIRE","unit":"PSI","initial":57.5,"max":120,"low":55,"high":60},{"name":"Tire_Right_Psi","label":"RIGHT MAIN TIRE","unit":"PSI","initial":57.5,"max":120,"low":55,"high":60},{"name":"Tire_Tail_Psi","label":"TAIL TIRE","unit":"PSI","initial":47.5,"max":120,"low":45,"high":50},{"name":"Tire_Left_Health","label":"LEFT MAIN TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Tire_Right_Health","label":"RIGHT MAIN TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Tire_Tail_Health","label":"TAIL TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Hyd_Accumulator_Precharge_Psi","label":"ACCUMULATOR AIR PRECHARGE","unit":"PSI","initial":250,"max":1000,"low":225,"high":275},{"name":"Fuel_Center_Water_Ml","label":"LEFT MAIN WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center_Sediment_Ml","label":"LEFT MAIN SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_LeftMain_Water_Ml","label":"LEFT AUX WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_LeftMain_Sediment_Ml","label":"LEFT AUX SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_RightMain_Water_Ml","label":"RIGHT AUX WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_RightMain_Sediment_Ml","label":"RIGHT AUX SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center2_Water_Ml","label":"RIGHT MAIN WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center2_Sediment_Ml","label":"RIGHT MAIN SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer1_Water_Ml","label":"ENGINE 1 STRAINER WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer1_Sediment_Ml","label":"ENGINE 1 STRAINER SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer2_Water_Ml","label":"ENGINE 2 STRAINER WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer2_Sediment_Ml","label":"ENGINE 2 STRAINER SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Prop_Alcohol_Pct","label":"PROP ANTI-ICING ALCOHOL","unit":"%","initial":100,"max":100,"low":20},{"name":"Windshield_Alcohol_Pct","label":"WINDSHIELD ANTI-ICING ALCOHOL","unit":"%","initial":100,"max":100,"low":20},{"name":"Battery_Electrolyte_Pct","label":"BATTERY ELECTROLYTE","unit":"%","initial":100,"max":100,"low":75}],"serviceItems":[{"label":"LEFT MAIN TIRE PRESSURE","action":"INFLATE","values":{"Tire_Left_Psi":57.5}},{"label":"RIGHT MAIN TIRE PRESSURE","action":"INFLATE","values":{"Tire_Right_Psi":57.5}},{"label":"TAIL TIRE PRESSURE","action":"INFLATE","values":{"Tire_Tail_Psi":47.5}},{"label":"LEFT MAIN TIRE","action":"REPLACE & INFLATE","values":{"Tire_Left_Health":100,"Tire_Left_Psi":57.5}},{"label":"RIGHT MAIN TIRE","action":"REPLACE & INFLATE","values":{"Tire_Right_Health":100,"Tire_Right_Psi":57.5}},{"label":"TAIL TIRE","action":"REPLACE & INFLATE","values":{"Tire_Tail_Health":100,"Tire_Tail_Psi":47.5}},{"label":"HYDRAULIC ACCUMULATOR AIR","action":"RECHARGE TO 250 PSI","values":{"Hyd_Accumulator_Precharge_Psi":250}},{"label":"LEFT MAIN TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_Center_Water_Ml":0,"Fuel_Center_Sediment_Ml":0}},{"label":"LEFT AUX TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_LeftMain_Water_Ml":0,"Fuel_LeftMain_Sediment_Ml":0}},{"label":"RIGHT AUX TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_RightMain_Water_Ml":0,"Fuel_RightMain_Sediment_Ml":0}},{"label":"RIGHT MAIN TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_Center2_Water_Ml":0,"Fuel_Center2_Sediment_Ml":0}},{"label":"ENGINE 1 CARBURETOR STRAINER","action":"DRAIN / CLEAN","values":{"Fuel_Strainer1_Water_Ml":0,"Fuel_Strainer1_Sediment_Ml":0}},{"label":"ENGINE 2 CARBURETOR STRAINER","action":"DRAIN / CLEAN","values":{"Fuel_Strainer2_Water_Ml":0,"Fuel_Strainer2_Sediment_Ml":0}},{"label":"PROP ANTI-ICING ALCOHOL","action":"REFILL","values":{"Prop_Alcohol_Pct":100}},{"label":"WINDSHIELD ANTI-ICING ALCOHOL","action":"REFILL","values":{"Windshield_Alcohol_Pct":100}},{"label":"BATTERY ELECTROLYTE","action":"TOP UP","values":{"Battery_Electrolyte_Pct":100}},{"label":"SHIP BATTERY","action":"REPLACE","values":{"Battery_Electrolyte_Pct":100},"clearFaults":{"Sys":32}},{"label":"AIRFRAME FROST / SNOW","action":"DE-ICE / BRUSH OFF","values":{},"transient":"frost"},{"label":"ELECTRICAL WIRING","action":"INSPECT / REPAIR FIRE DAMAGE","values":{},"clearFaults":{"Sys":256},"deadBus":true}],"maintenanceItems":[{"label":"ENGINE 1","health":"Eng1","fault":"Eng1","mask":22,"reset":["Fail_Eng1","Fire_Eng1"],"reading":"Eng1_Oil_Gal","readingLabel":"OIL GAL"},{"label":"ENGINE 2","health":"Eng2","fault":"Eng2","mask":22,"reset":["Fail_Eng2","Fire_Eng2"],"reading":"Eng2_Oil_Gal","readingLabel":"OIL GAL"},{"label":"PROPELLER 1","health":"Prop1","fault":"Eng1","mask":129,"reset":[]},{"label":"PROPELLER 2","health":"Prop2","fault":"Eng2","mask":129,"reset":[]},{"label":"GENERATOR 1 & REGULATOR","health":"Gen1","fault":"Eng1","mask":8,"reset":["Fail_Gen1","Fail_GenReg1","Gen1_Relay_Tripped"]},{"label":"GENERATOR 2 & REGULATOR","health":"Gen2","fault":"Eng2","mask":8,"reset":["Fail_Gen2","Fail_GenReg2","Gen2_Relay_Tripped"]},{"label":"ENGINE 1 FUEL PUMP","health":"FuelPump1","fault":"Eng1","mask":2080,"reset":["Fail_EngFPump1"]},{"label":"ENGINE 2 FUEL PUMP","health":"FuelPump2","fault":"Eng2","mask":2080,"reset":["Fail_EngFPump2"]},{"label":"ENGINE 1 IGNITION & PLUGS","health":"Magneto1","fault":"Eng1","mask":832,"reset":["Plug_Foul_1"],"reading":"Plug_Foul_1","readingLabel":"FOULING %"},{"label":"ENGINE 2 IGNITION & PLUGS","health":"Magneto2","fault":"Eng2","mask":832,"reset":["Plug_Foul_2"],"reading":"Plug_Foul_2","readingLabel":"FOULING %"},{"label":"WING FLAPS","health":"Flap","fault":"Sys","mask":1,"reset":[]},{"label":"LANDING GEAR","health":"Gear","fault":"Sys","mask":2,"reset":[]},{"label":"HYDRAULICS","health":"Hyd","fault":"Sys","mask":196,"reset":[],"reading":"Hyd_Fluid_Pct","readingLabel":"MAINT RESERVE %"},{"label":"VACUUM PUMP","health":"Vac","fault":"Sys","mask":8,"reset":["Fail_Vac"]},{"label":"WHEEL BRAKES (PAIR)","health":"Brakes","fault":"Sys","mask":16,"reset":["Fail_BrakeL","Fail_BrakeR"]},{"label":"HYDRAULIC PUMP 1","health":"HydPump1","fault":"Sys","mask":0,"reset":[],"untracked":true},{"label":"HYDRAULIC PUMP 2","health":"HydPump2","fault":"Sys","mask":0,"reset":[],"untracked":true},{"label":"DE-ICE BOOTS","health":"Boots","fault":"Sys","mask":0,"reset":["Boots_Operating_Hours"],"reading":"Boots_Operating_Hours","readingLabel":"USE H","untracked":true},{"label":"SPERRY GYROS (PAIR)","health":"Gyro","fault":"Sys","mask":4096,"reset":[],"untracked":true,"classic":true},{"label":"STARTER 1","health":"Starter1","fault":"Eng1","mask":4096,"reset":["Fail_Starter1","Starter1_Heat"],"untracked":true},{"label":"STARTER 2","health":"Starter2","fault":"Eng2","mask":4096,"reset":["Fail_Starter2","Starter2_Heat"],"untracked":true}],"controls":["L:LeftFuelSelector","L:RightFuelSelector","L:DC3_fuelquantgauge","L:CarbHeatLock","L:SWITCH_Doormain","L:SWITCH_DoorLuggage","L:Duckworks_Cabin_Door","L:Duckworks_Pilot_sliding_window","L:Duckworks_CoPilot_sliding_window","L:SWITCH_security","L:SEAT_arm"],"titles":["Douglas DC-3 Eastern N18124 - Pax Classic","Douglas DC-3 Eastern N18124 - Pax Retrofit","Douglas DC-3 Northwest Airlines 1945","Douglas DC-3 Northwest Airlines 1945 Retrofit","Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic","Douglas DC-3 Pennsylvania Central NC25693 - Pax Retrofit","Douglas DC-3 JK_C-47_NATS","LoVis DC-3 Classic","LoVis DC-3 Retrofit","LoVis C-47 Classic","LoVis C-47 Retrofit"],"mappings":[{"title":"Douglas DC-3 Eastern N18124 - Pax Classic","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Eastern N18124 - Pax Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 Northwest Airlines 1945","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Northwest Airlines 1945 Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Pennsylvania Central NC25693 - Pax Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 JK_C-47_NATS","variant":"Classic","airframe":"C-47"},{"title":"LoVis DC-3 Classic","variant":"Classic","airframe":"DC-3"},{"title":"LoVis DC-3 Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"LoVis C-47 Classic","variant":"Classic","airframe":"C-47"},{"title":"LoVis C-47 Retrofit","variant":"Retrofit","airframe":"C-47"}],"classicShipBatteryCapacityAh":88.8,"electricalComponentIndexes":{"bus":{"MAIN_DC_BUS":1,"MAIN_AC_BUS":2,"BATTERY_BUS":3,"AVIONICS_BUS":4,"LH_ENG_BUS":5,"RH_ENG_BUS":6},"battery":{"MAIN_BATTERY":1,"BATTERY_CART":2},"externalpower":{"EXTERNAL_POWER":1},"generator":{"LH_ALTERNATOR":1,"RH_ALTERNATOR":2},"line":{"MAIN_BATTERY_LINE":1,"BATTERY_CART_LINE":2,"EXTERNAL_POWER_LINE":3,"LH_ALTERNATOR_LINE":4,"LH_ENGINE_BUS_LINE":5,"RH_ALTERNATOR_LINE":6,"RH_ENGINE_BUS_LINE":7,"MAIN_AC_BUS_LINE":8,"BATTERY_BUS_LINE":9,"AVIONICS_BUS_LINE":10,"GENERAL_PANEL_1_LINE":11,"GENERAL_PANEL_2_LINE":12,"STARTER_1_LINE":13,"STARTER_2_LINE":14,"FUEL_PUMP_5_LINE":15,"FUEL_PUMP_6_LINE":16,"STBY_VACUUM_LINE":17,"FLAPS_MOTOR_LINE":18,"AUX_FUEL_PUMP_A_LINE":19,"AUX_FUEL_PUMP_B_LINE":20,"PITOT_HEAT_LINE":21,"PITOT_HEAT_AFT_LINE":69,"PROP_DEICE_LINE":22,"GEAR_MOTOR_LINE":23,"NAV_LIGHT_1_LINE":24,"BEACON_LIGHT_LINE":25,"LANDING_LIGHT_L_LINE":26,"TAXI_LIGHT_LINE":27,"STROBE_LIGHT_1_LINE":28,"INDICATOR_AIRSPEED_LINE":29,"GLARESHIELD_1_LINE":30,"GLARESHIELD_2_LINE":31,"WING_LIGHT_LINE":32,"LOGO_LIGHT_LINE":33,"CABIN_LIGHT_PILOT_LINE":34,"CABIN_LIGHT_COPILOT_LINE":35,"CABIN_LIGHT_PASSENGER_LINE":36,"PEDESTAL_LIGHT_LINE":37,"AVIONICS_1_LINE":38,"PFD_LINE":39,"MFD_LINE":40,"XPNDR_LINE":41,"MARKER_POSITION_LINE":42,"NAV1_LINE":43,"COM1_LINE":44,"NAV2_LINE":45,"COM2_LINE":46,"NAV3_LINE":47,"COM3_LINE":48,"ADC_AHRS_LINE":49,"FIS_LINE":50,"ADF_DME_LINE":51,"AUDIO_LINE":52,"AUTOPILOT_LINE":53,"DIRECTIONAL_GYRO_LINE":54,"ENG_INSTRUMENTS_LINE":55,"GEAR_WRN_LINE":56,"STATIC_HEAT_LINE":57,"ATTITUDE_BACKUP_LINE":58,"SPEED_BACKUP_LINE":59,"LIGHT_RECOGNITION_LINE":60,"LANDING_LIGHT_R_LINE":61,"CABIN_LIGHT_PEDESTAL_LINE":62,"NAV_LIGHT_2_LINE":63,"CABIN_LIGHTS_54_LINE":64,"CABIN_LIGHTS_55_LINE":65,"CABIN_LIGHTS_56_LINE":66,"STARTER_ENERGIZER_LINE":67,"STARTER_MESH_LINE":68},"circuit":{"GENERAL_PANEL_1":1,"GENERAL_PANEL_2":2,"STARTER_1":3,"STARTER_2":4,"FUEL_PUMP_5":5,"FUEL_PUMP_6":6,"STBY_VACUUM":7,"FLAPS_MOTOR":8,"AUX_FUEL_PUMP_A":9,"AUX_FUEL_PUMP_B":10,"PITOT_HEAT":11,"PITOT_HEAT_AFT":59,"PROP_DEICE":12,"GEAR_MOTOR":13,"NAV_LIGHT_1":14,"BEACON_LIGHT":15,"LANDING_LIGHT_L":16,"TAXI_LIGHT":17,"STROBE_LIGHT_1":18,"INDICATOR_AIRSPEED":19,"GLARESHIELD_1":20,"GLARESHIELD_2":21,"WING_LIGHT":22,"LOGO_LIGHT":23,"CABIN_LIGHT_PILOT":24,"CABIN_LIGHT_COPILOT":25,"CABIN_LIGHT_PASSENGER":26,"PEDESTAL_LIGHT":27,"AVIONICS_1":28,"PFD":29,"MFD":30,"XPNDR":31,"MARKER_POSITION":32,"NAV1":33,"COM1":34,"NAV2":35,"COM2":36,"NAV3":37,"COM3":38,"ADC_AHRS":39,"FIS":40,"ADF_DME":41,"AUDIO":42,"AUTOPILOT":43,"DIRECTIONAL_GYRO":44,"ENG_INSTRUMENTS":45,"GEAR_WRN":46,"STATIC_HEAT":47,"ATTITUDE_BACKUP":48,"SPEED_BACKUP":49,"LIGHT_RECOGNITION":50,"LANDING_LIGHT_R":51,"CABIN_LIGHT_PEDESTAL":52,"NAV_LIGHT_2":53,"CABIN_LIGHTS_54":54,"CABIN_LIGHTS_55":55,"CABIN_LIGHTS_56":56,"STARTER_ENERGIZER":57,"STARTER_MESH":58}},"fuelSelectorRestoreEnabled":true,"parkedLeakEnabled":true},"variants":{"classic":{"source":"LovisMaintenanceContract20261121-original-classic.xml","sourceHash":"FDCC5BEA9490BCEDFCAA7388C3B25D0C286A1DED5D7530B4557D346ABD74EA6B","outputHash":"64752E5ADB9967C6A3EBD1E86C12A106190D73C42C6BFB41661D95309977F388","programs":[{"kind":"electrical","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Electrical_Update_Time, number)","-","sp13","l13","0","<","l13","2",">","or",{"yes":["0","sp13"],"no":[]},"(L:DUCKWORKS_SWITCH_DC_GEN1_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":["(A:LINE BREAKER PULLED:'LH_Alternator_Line'_n, bool)",{"yes":["(L:Lovis_Gen1_Relay_Tripped, bool)","!",{"yes":["(E:SIMULATION TIME, seconds)","(>L:Lovis_Gen1_Trip_Time, number)","(A:GENERAL ENG RPM:1, rpm)","(>L:Lovis_Gen1_Trip_RPM, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","(>L:Lovis_Gen1_Trip_Generator_Amps, number)","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","(>L:Lovis_Gen1_Trip_Generator_Volts, number)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","(>L:Lovis_Gen1_Trip_Bus_Volts, number)","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","(>L:Lovis_Gen1_Trip_Battery_Amps, number)","(A:GROUND VELOCITY, mph)","(>L:Lovis_Gen1_Trip_Ground_Velocity, number)","(A:SIM ON GROUND, bool)","(>L:Lovis_Gen1_Trip_On_Ground, bool)","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","(>L:Lovis_Gen1_Trip_Line_Connected, bool)","(A:AVIONICS MASTER SWITCH, bool)","(>L:Lovis_Gen1_Trip_Avionics, bool)","(A:LIGHT NAV ON, bool)","(>L:Lovis_Gen1_Trip_Nav_Lights, bool)","(A:LIGHT BEACON ON, bool)","(>L:Lovis_Gen1_Trip_Beacon_Lights, bool)","(A:LIGHT LANDING ON, bool)","(>L:Lovis_Gen1_Trip_Landing_Lights, bool)","(A:PITOT HEAT, bool)","(>L:Lovis_Gen1_Trip_Pitot_Heat, bool)","(A:GENERAL ENG FUEL PUMP SWITCH:1, bool)","(>L:Lovis_Gen1_Trip_Boost_Pump, bool)","(A:ELECTRICAL MASTER BATTERY:1, bool)","(>L:Lovis_Gen1_Trip_Ship_Master, bool)","(A:ELECTRICAL MASTER BATTERY:2, bool)","(>L:Lovis_Gen1_Trip_Cart_Master, bool)"],"no":[]},"1","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]}]},"(L:DUCKWORKS_SWITCH_DC_GEN2_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":["(A:LINE BREAKER PULLED:'RH_Alternator_Line'_n, bool)",{"yes":["(L:Lovis_Gen2_Relay_Tripped, bool)","!",{"yes":["(E:SIMULATION TIME, seconds)","(>L:Lovis_Gen2_Trip_Time, number)","(A:GENERAL ENG RPM:2, rpm)","(>L:Lovis_Gen2_Trip_RPM, number)","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","(>L:Lovis_Gen2_Trip_Generator_Amps, number)","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","(>L:Lovis_Gen2_Trip_Generator_Volts, number)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","(>L:Lovis_Gen2_Trip_Bus_Volts, number)","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","(>L:Lovis_Gen2_Trip_Battery_Amps, number)","(A:GROUND VELOCITY, mph)","(>L:Lovis_Gen2_Trip_Ground_Velocity, number)","(A:SIM ON GROUND, bool)","(>L:Lovis_Gen2_Trip_On_Ground, bool)","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","(>L:Lovis_Gen2_Trip_Line_Connected, bool)","(A:AVIONICS MASTER SWITCH, bool)","(>L:Lovis_Gen2_Trip_Avionics, bool)","(A:LIGHT NAV ON, bool)","(>L:Lovis_Gen2_Trip_Nav_Lights, bool)","(A:LIGHT BEACON ON, bool)","(>L:Lovis_Gen2_Trip_Beacon_Lights, bool)","(A:LIGHT LANDING ON, bool)","(>L:Lovis_Gen2_Trip_Landing_Lights, bool)","(A:PITOT HEAT, bool)","(>L:Lovis_Gen2_Trip_Pitot_Heat, bool)","(A:GENERAL ENG FUEL PUMP SWITCH:2, bool)","(>L:Lovis_Gen2_Trip_Boost_Pump, bool)","(A:ELECTRICAL MASTER BATTERY:1, bool)","(>L:Lovis_Gen2_Trip_Ship_Master, bool)","(A:ELECTRICAL MASTER BATTERY:2, bool)","(>L:Lovis_Gen2_Trip_Cart_Master, bool)"],"no":[]},"1","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]}]},"(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","sp4","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","sp5","l4","(>L:Lovis_Gen1_Online, bool)","l5","(>L:Lovis_Gen2_Online, bool)","(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(L:1:Lovis_Gen1_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp2","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(L:1:Lovis_Gen2_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp3","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0","max","sp0","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","sp6","(L:Lovis_Battery_Charge_Pct, number)","0","max","100","min","100","/","sp7","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or","sp8","l2","l3","or","l8","or","l0","26",">","and","sp9","0","sp10","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)",{"yes":["l6","0",">",{"yes":["l6","sp10"],"no":["l9","l7","1","<","and",{"yes":["l7","0.3","<",{"yes":["49.73","sp11"],"no":["l7","0.5","<",{"yes":["49.73","l7","0.3","-","75.5","*","-","sp11"],"no":["l7","0.8","<",{"yes":["34.63","l7","0.5","-","65.12","*","-","sp11"],"no":["l7","0.95","<",{"yes":["15.10","l7","0.8","-","74","*","-","sp11"],"no":["l7","0.99","<",{"yes":["4.00","l7","0.95","-","51.1","*","-","sp11"],"no":["1.95","sp11"]}]}]}]}]},"l6","0","<",{"yes":["0","l6","-","l11","min","sp11"],"no":[]},"0","l11","-","sp10"],"no":[]}]}],"no":[]},"l10","(>L:Lovis_Model_Battery_Current, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","sp12","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","sp13","l12","(>L:Lovis_Model_Gen1_Amps, number)","l13","(>L:Lovis_Model_Gen2_Amps, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","l6","0",">","and","l2","l3","or","l8","or","!","and",{"yes":["0","sp14","0","sp15","(L:Lovis_Starter_Energizer_On, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Energizer'_n, amperes)","0","max","0.0254","*","2.5","min","sp14"],"no":[]},"(L:Lovis_Starter_Mesh_Load, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Mesh'_n, amperes)","0","max","0.074","*","1.6","min","sp15"],"no":[]},"(L:SWITCH_Starter, number)","0","==","(L:mesh_Starter, number)","0","==","and","(A:GENERAL ENG STARTER ACTIVE:1, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_1'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"(L:SWITCH_Starter, number)","2","==","(L:mesh_Starter, number)","2","==","and","(A:GENERAL ENG STARTER ACTIVE:2, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_2'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"l0","l14","-","l15","-","0","max","sp0"],"no":[]},"l0","(>L:Lovis_Calc_Bus_Volts, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(>L:Lovis_Electrical_Sampled_Ship, bool)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0",">","(>L:Lovis_Electrical_Sampled_Bus_Powered, bool)","(E:SIMULATION TIME, seconds)","(>L:Lovis_Electrical_Update_Time, number)","l9",{"yes":["l0","28.5","/"],"no":["l0","24","/"]},"0","max","1","min","sp1","l1","l1","*","(>L:Lovis_Bus_Brightness_Factor, number)","(L:Lovis_Bus_Brightness_Factor, number)","100","*","(>K:LIGHT_POTENTIOMETER_2_SET)","(A:LIGHT POTENTIOMETER:23, percent)","(L:Lovis_Bus_Brightness_Factor, number)","*","(>K:LIGHT_POTENTIOMETER_24_SET)"]},{"kind":"internal","frequency":18,"code":["(L:funcinit,bool)","0","==",{"yes":["100","(>L:oxyamount, number)","1","(>L:ExtinguisherSelector, number)","0","(>K:LIGHT_POTENTIOMETER_6_SET)","0","(>K:LIGHT_POTENTIOMETER_7_SET)","0","(>K:LIGHT_POTENTIOMETER_9_SET)","0","(>K:LIGHT_POTENTIOMETER_8_SET)","0","(>K:LIGHT_POTENTIOMETER_10_SET)","(A:FUEL TANK SELECTOR:1,number)","0","==",{"yes":["0","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","4","==","(A:FUEL TANK SELECTOR:1,number)","6","==","or",{"yes":["1","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","19","==","(A:FUEL TANK SELECTOR:1,number)","2","==","or",{"yes":["2","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","20","==","(A:FUEL TANK SELECTOR:1,number)","3","==","or",{"yes":["3","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","5","==","(A:FUEL TANK SELECTOR:1,number)","7","==","or",{"yes":["4","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","0","==",{"yes":["0","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","4","==","(A:FUEL TANK SELECTOR:2,number)","6","==","or",{"yes":["1","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","19","==","(A:FUEL TANK SELECTOR:2,number)","2","==","or",{"yes":["2","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","20","==","(A:FUEL TANK SELECTOR:2,number)","3","==","or",{"yes":["3","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","5","==","(A:FUEL TANK SELECTOR:2,number)","7","==","or",{"yes":["4","(>L:RightFuelSelector, number)"],"no":[]},"1","(>L:SWITCH_starter, number)","1","(>L:funcinit,bool)"],"no":[]},"(A:PLANE ALT ABOVE GROUND, feet)","0.01","*","(>L:radioheightcheck,number)","(A:GEAR LEFT POSITION,percent)","100","!=","(A:GEAR RIGHT POSITION,percent)","100","!=","or","(A:GENERAL ENG THROTTLE LEVER POSITION:1,percent)","20","<","(A:GENERAL ENG THROTTLE LEVER POSITION:2,percent)","20","<","or","and","(A:GEAR LEFT POSITION,percent)","100","==","(A:GEAR RIGHT POSITION,percent)","100","==","and","(L:Lovis_GearSelector, number)","1","!=","and","or","(L:Duckworks_Switch_Landing_Gear_Horn, bool)","0","==","and",{"yes":["1","(>L:throttlewarn,bool)"],"no":["0","(>L:throttlewarn,bool)"]},"(L:DC3_lever_cowl_flaps0, number)","2","==","(L:DC3_lever_cowl_flaps1, number)","2","==","||","(L:Lovis_Cockpit_Restore_Complete, bool)","and","(L:Lovis_Persistence_Ready, number)","2","==","and",{"yes":["(L:cowlflapcount,number)","++","55","%","(>L:cowlflapcount,number)","(L:cowlflapcount,number)","50",">",{"yes":["16383","(A:RELATIVE WIND VELOCITY BODY Z, mph)","58.22","*","/-/","+","0","max","16383","min","(>L:cowltest,number)","(L:DC3_lever_cowl_flaps0, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP1_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_1)"],"no":[]},"(L:DC3_lever_cowl_flaps1, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP2_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_2)"],"no":[]}],"no":[]}],"no":[]},"(L:APhydroValve, bool)","0","==","(L:HydPumpSelectorHandle, bool)","&&",{"yes":["1","(>L:suctionenabled,bool)"],"no":["0","(>L:suctionenabled,bool)"]},"(L:SWITCH_PrimerLock, bool)","100","*","(>L:primerlock, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","or","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or",{"yes":["1","(>L:powercheck, bool)"],"no":["0","(>L:powercheck, bool)"]},"(A:OLD ENG STARTER:1, enum)","(>L:magpos,number)","(A:OLD ENG STARTER:2, enum)","(>L:magpos2,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1000","/","10","%","int","10","*","(>L:radio_adf1000_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","100","/","10","%","int","10","*","(>L:radio_adf100_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","10","/","10","%","int","10","*","(>L:radio_adf10_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1","/","10","%","int","10","*","(>L:radio_adf1_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","int","-","100","*","100","%","(>L:radio_adfdec_knob,number)","(L:totalhydraulicpress,number)","(L:hydpumpcount,number)","0",">=","or",{"yes":["1","(>L:Hydsystem,bool)"],"no":["0","(>L:Hydsystem,bool)"]},"(A:ENG OIL TEMPERATURE:1, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:1, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:1, bool)","and","(L:eng1failcount,number)","182","<","and",{"yes":["(L:eng1failcount,number)","++","(>L:eng1failcount,number)","(L:eng1failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng1, bool)"],"no":[]}],"no":[]},"(A:ENG OIL TEMPERATURE:2, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:2, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:2, bool)","and","(L:eng2failcount,number)","182","<","and",{"yes":["(L:eng2failcount,number)","++","(>L:eng2failcount,number)","(L:eng2failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng2, bool)"],"no":[]}],"no":[]}]},{"kind":"hydraulic","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Hyd_LastTime, number)","-","0","max","0.5","min","sp10","(E:SIMULATION TIME, seconds)","(>L:Lovis_Hyd_LastTime, number)","(A:MOTION SIMULATION, bool)","!",{"yes":["0","sp10"],"no":[]},"(A:GENERAL ENG RPM:1, rpm)","600",">","(A:GENERAL ENG RPM:2, rpm)","600",">","or","(L:Lovis_Hyd_Fluid_Pct, number)","30",">","and","(L:FlapSelector, bool)","(L:FlapHandle, number)","1","!=","and","and","(L:FlapHandle, number)","0","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","0.1","<=","and","(L:FlapHandle, number)","2","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","99.9",">=","and","or","(L:FlapHandle, number)","2","==","(A:AIRSPEED INDICATED, mph)","112",">","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(L:Lovis_FlapRelief_MaxPct, number)","0.1","-",">=","and","or","!","and","(A:GEAR LEFT POSITION, percent)","1","<","(A:GEAR LEFT POSITION, percent)","99",">","or","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(A:FLAPS HANDLE PERCENT, percent)","-","abs","1","<=","and",{"yes":["(L:Lovis_Hyd_BypassTimer, number)","l10","+","(>L:Lovis_Hyd_BypassTimer, number)","(L:Lovis_Hyd_BypassTimer, number)","15.0",">","l10","0",">","and",{"yes":["(L:Lovis_WearRate_Hydraulics, number)","0",">",{"yes":["(L:Lovis_WearRate_Hydraulics, number)","1","-"],"no":["(L:Lovis_WearRate_Global, number)"]},"sp9","(L:Lovis_Wear_Enabled, bool)",{"yes":["(L:Lovis_Wear_Hyd_Health, number)","0.03","l10","*","l9","0","==","l9","1","==","2","*","+","l9","2","==","5","*","+","l9","3","==","10","*","+","*","-","(L:Lovis_Wear_Hyd_Health, number)","10.0","min","0","max","max","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0.02","l10","*","-","(L:Lovis_Hyd_Fluid_Pct, number)","10.0","min","0","max","max","(>L:Lovis_Hyd_Fluid_Pct, number)","(L:Lovis_Fault_Sys, number)","4","|","(>L:Lovis_Fault_Sys, number)"],"no":[]}],"no":["0","(>L:Lovis_Hyd_BypassTimer, number)"]}]},{"kind":"maintenance","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Last_SimTime, number)","-","0","max","0.5","min","sp0","(E:SIMULATION TIME, seconds)","(>L:Lovis_Last_SimTime, number)","(L:Lovis_FailureEffects_Freeze, bool)","(>L:Lovis_FailureEffects_Maintenance_Ack, bool)","(L:Lovis_Persistence_Ready, bool)","(E:SIMULATION TIME, seconds)","5",">","or",{"yes":["(L:Lovis_Eng1_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng1_Oil_Gal, number)"],"no":[]},"(L:Lovis_Eng2_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng2_Oil_Gal, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0","<",{"yes":["100.0","(>L:Lovis_Hyd_Fluid_Pct, number)"],"no":[]},"(L:Lovis_Wear_Eng1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng1_Health, number)"],"no":[]},"(L:Lovis_Wear_Eng2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng2_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop1_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop2_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen1_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen2_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Flap_Health, number)"],"no":[]},"(L:Lovis_Wear_Gear_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gear_Health, number)"],"no":[]},"(L:Lovis_Wear_Hyd_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Wear_Brakes_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Brakes_Health, number)"],"no":[]},"(L:Lovis_Wear_Vac_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Vac_Health, number)"],"no":[]},"0","(>L:Lovis_Fail_Gen1_Applied, bool)","0","(>L:Lovis_Fail_Gen2_Applied, bool)","(L:Lovis_Fail_Vac, bool)","(L:Lovis_Fail_Vac_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","1","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_Vac, bool)","!","(L:Lovis_Fail_Vac_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","0","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","(L:Lovis_Fail_BrakeL_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","!","(L:Lovis_Fail_BrakeL_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","(L:Lovis_Fail_BrakeR_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","!","(L:Lovis_Fail_BrakeR_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]}],"no":[]}]}],"relocated":[{"kind":"electrical","start":76598,"end":78018},{"kind":"internal","start":94028,"end":101173},{"kind":"hydraulic","start":144501,"end":146013},{"kind":"maintenance","start":164881,"end":169504}]},"retrofit":{"source":"LovisMaintenanceContract20261121-original-retrofit.xml","sourceHash":"AC1F85EA3B85AA565C3B717CA3E8C16002CA53D6AEA895C926ED3C195419DD09","outputHash":"EB75E0CD8AB3D591890A0F81854CA0A2F1E4538D3921FC7567AD5BD480808541","programs":[{"kind":"electrical","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Electrical_Update_Time, number)","-","sp13","l13","0","<","l13","2",">","or",{"yes":["0","sp13"],"no":[]},"(L:DUCKWORKS_SWITCH_DC_GEN1_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":["(A:LINE BREAKER PULLED:'LH_Alternator_Line'_n, bool)",{"yes":["(L:Lovis_Gen1_Relay_Tripped, bool)","!",{"yes":["(E:SIMULATION TIME, seconds)","(>L:Lovis_Gen1_Trip_Time, number)","(A:GENERAL ENG RPM:1, rpm)","(>L:Lovis_Gen1_Trip_RPM, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","(>L:Lovis_Gen1_Trip_Generator_Amps, number)","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","(>L:Lovis_Gen1_Trip_Generator_Volts, number)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","(>L:Lovis_Gen1_Trip_Bus_Volts, number)","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","(>L:Lovis_Gen1_Trip_Battery_Amps, number)","(A:GROUND VELOCITY, mph)","(>L:Lovis_Gen1_Trip_Ground_Velocity, number)","(A:SIM ON GROUND, bool)","(>L:Lovis_Gen1_Trip_On_Ground, bool)","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","(>L:Lovis_Gen1_Trip_Line_Connected, bool)","(A:AVIONICS MASTER SWITCH, bool)","(>L:Lovis_Gen1_Trip_Avionics, bool)","(A:LIGHT NAV ON, bool)","(>L:Lovis_Gen1_Trip_Nav_Lights, bool)","(A:LIGHT BEACON ON, bool)","(>L:Lovis_Gen1_Trip_Beacon_Lights, bool)","(A:LIGHT LANDING ON, bool)","(>L:Lovis_Gen1_Trip_Landing_Lights, bool)","(A:PITOT HEAT, bool)","(>L:Lovis_Gen1_Trip_Pitot_Heat, bool)","(A:GENERAL ENG FUEL PUMP SWITCH:1, bool)","(>L:Lovis_Gen1_Trip_Boost_Pump, bool)","(A:ELECTRICAL MASTER BATTERY:1, bool)","(>L:Lovis_Gen1_Trip_Ship_Master, bool)","(A:ELECTRICAL MASTER BATTERY:2, bool)","(>L:Lovis_Gen1_Trip_Cart_Master, bool)"],"no":[]},"1","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]}]},"(L:DUCKWORKS_SWITCH_DC_GEN2_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":["(A:LINE BREAKER PULLED:'RH_Alternator_Line'_n, bool)",{"yes":["(L:Lovis_Gen2_Relay_Tripped, bool)","!",{"yes":["(E:SIMULATION TIME, seconds)","(>L:Lovis_Gen2_Trip_Time, number)","(A:GENERAL ENG RPM:2, rpm)","(>L:Lovis_Gen2_Trip_RPM, number)","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","(>L:Lovis_Gen2_Trip_Generator_Amps, number)","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","(>L:Lovis_Gen2_Trip_Generator_Volts, number)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","(>L:Lovis_Gen2_Trip_Bus_Volts, number)","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","(>L:Lovis_Gen2_Trip_Battery_Amps, number)","(A:GROUND VELOCITY, mph)","(>L:Lovis_Gen2_Trip_Ground_Velocity, number)","(A:SIM ON GROUND, bool)","(>L:Lovis_Gen2_Trip_On_Ground, bool)","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","(>L:Lovis_Gen2_Trip_Line_Connected, bool)","(A:AVIONICS MASTER SWITCH, bool)","(>L:Lovis_Gen2_Trip_Avionics, bool)","(A:LIGHT NAV ON, bool)","(>L:Lovis_Gen2_Trip_Nav_Lights, bool)","(A:LIGHT BEACON ON, bool)","(>L:Lovis_Gen2_Trip_Beacon_Lights, bool)","(A:LIGHT LANDING ON, bool)","(>L:Lovis_Gen2_Trip_Landing_Lights, bool)","(A:PITOT HEAT, bool)","(>L:Lovis_Gen2_Trip_Pitot_Heat, bool)","(A:GENERAL ENG FUEL PUMP SWITCH:2, bool)","(>L:Lovis_Gen2_Trip_Boost_Pump, bool)","(A:ELECTRICAL MASTER BATTERY:1, bool)","(>L:Lovis_Gen2_Trip_Ship_Master, bool)","(A:ELECTRICAL MASTER BATTERY:2, bool)","(>L:Lovis_Gen2_Trip_Cart_Master, bool)"],"no":[]},"1","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]}]},"(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","sp4","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","sp5","l4","(>L:Lovis_Gen1_Online, bool)","l5","(>L:Lovis_Gen2_Online, bool)","(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(L:1:Lovis_Gen1_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp2","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(L:1:Lovis_Gen2_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp3","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0","max","sp0","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","sp6","(L:Lovis_Battery_Charge_Pct, number)","0","max","100","min","100","/","sp7","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or","sp8","l2","l3","or","l8","or","l0","26",">","and","sp9","0","sp10","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)",{"yes":["l6","0",">",{"yes":["l6","sp10"],"no":["l9","l7","1","<","and",{"yes":["l7","0.3","<",{"yes":["49.73","sp11"],"no":["l7","0.5","<",{"yes":["49.73","l7","0.3","-","75.5","*","-","sp11"],"no":["l7","0.8","<",{"yes":["34.63","l7","0.5","-","65.12","*","-","sp11"],"no":["l7","0.95","<",{"yes":["15.10","l7","0.8","-","74","*","-","sp11"],"no":["l7","0.99","<",{"yes":["4.00","l7","0.95","-","51.1","*","-","sp11"],"no":["1.95","sp11"]}]}]}]}]},"l6","0","<",{"yes":["0","l6","-","l11","min","sp11"],"no":[]},"0","l11","-","sp10"],"no":[]}]}],"no":[]},"l10","(>L:Lovis_Model_Battery_Current, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","sp12","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","sp13","l12","(>L:Lovis_Model_Gen1_Amps, number)","l13","(>L:Lovis_Model_Gen2_Amps, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","l6","0",">","and","l2","l3","or","l8","or","!","and",{"yes":["0","sp14","0","sp15","(L:Lovis_Starter_Energizer_On, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Energizer'_n, amperes)","0","max","0.0254","*","2.5","min","sp14"],"no":[]},"(L:Lovis_Starter_Mesh_Load, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Mesh'_n, amperes)","0","max","0.074","*","1.6","min","sp15"],"no":[]},"(L:SWITCH_Starter, number)","0","==","(L:mesh_Starter, number)","0","==","and","(A:GENERAL ENG STARTER ACTIVE:1, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_1'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"(L:SWITCH_Starter, number)","2","==","(L:mesh_Starter, number)","2","==","and","(A:GENERAL ENG STARTER ACTIVE:2, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_2'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"l0","l14","-","l15","-","0","max","sp0"],"no":[]},"l0","(>L:Lovis_Calc_Bus_Volts, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(>L:Lovis_Electrical_Sampled_Ship, bool)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0",">","(>L:Lovis_Electrical_Sampled_Bus_Powered, bool)","(E:SIMULATION TIME, seconds)","(>L:Lovis_Electrical_Update_Time, number)","l9",{"yes":["l0","28.5","/"],"no":["l0","24","/"]},"0","max","1","min","sp1","l1","l1","*","(>L:Lovis_Bus_Brightness_Factor, number)","(L:Lovis_Bus_Brightness_Factor, number)","100","*","(>K:LIGHT_POTENTIOMETER_2_SET)","(A:LIGHT POTENTIOMETER:23, percent)","(L:Lovis_Bus_Brightness_Factor, number)","*","(>K:LIGHT_POTENTIOMETER_24_SET)"]},{"kind":"internal","frequency":18,"code":["(L:funcinit,bool)","0","==",{"yes":["0","(>L:Duckworks_Switch_AP_Emergency_Position, bool)","100","(>L:oxyamount, number)","1","(>L:ExtinguisherSelector, number)","0","(>K:LIGHT_POTENTIOMETER_6_SET)","0","(>K:LIGHT_POTENTIOMETER_7_SET)","0","(>K:LIGHT_POTENTIOMETER_9_SET)","0","(>K:LIGHT_POTENTIOMETER_8_SET)","0","(>K:LIGHT_POTENTIOMETER_10_SET)","(A:FUEL TANK SELECTOR:1,number)","0","==",{"yes":["0","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","4","==","(A:FUEL TANK SELECTOR:1,number)","6","==","or",{"yes":["1","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","19","==","(A:FUEL TANK SELECTOR:1,number)","2","==","or",{"yes":["2","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","20","==","(A:FUEL TANK SELECTOR:1,number)","3","==","or",{"yes":["3","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","5","==","(A:FUEL TANK SELECTOR:1,number)","7","==","or",{"yes":["4","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","0","==",{"yes":["0","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","4","==","(A:FUEL TANK SELECTOR:2,number)","6","==","or",{"yes":["1","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","19","==","(A:FUEL TANK SELECTOR:2,number)","2","==","or",{"yes":["2","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","20","==","(A:FUEL TANK SELECTOR:2,number)","3","==","or",{"yes":["3","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","5","==","(A:FUEL TANK SELECTOR:2,number)","7","==","or",{"yes":["4","(>L:RightFuelSelector, number)"],"no":[]},"1","(>L:SWITCH_starter, number)","1","(>L:funcinit,bool)"],"no":[]},"(A:PLANE ALT ABOVE GROUND, feet)","0.01","*","(>L:radioheightcheck,number)","(A:GEAR LEFT POSITION,percent)","100","!=","(A:GEAR RIGHT POSITION,percent)","100","!=","or","(A:GENERAL ENG THROTTLE LEVER POSITION:1,percent)","20","<","(A:GENERAL ENG THROTTLE LEVER POSITION:2,percent)","20","<","or","and","(A:GEAR LEFT POSITION,percent)","100","==","(A:GEAR RIGHT POSITION,percent)","100","==","and","(L:Lovis_GearSelector, number)","1","!=","and","or","(L:Duckworks_Switch_Landing_Gear_Horn, bool)","0","==","and",{"yes":["1","(>L:throttlewarn,bool)"],"no":["0","(>L:throttlewarn,bool)"]},"(L:DC3_lever_cowl_flaps0, number)","2","==","(L:DC3_lever_cowl_flaps1, number)","2","==","||","(L:Lovis_Cockpit_Restore_Complete, bool)","and","(L:Lovis_Persistence_Ready, number)","2","==","and",{"yes":["(L:cowlflapcount,number)","++","55","%","(>L:cowlflapcount,number)","(L:cowlflapcount,number)","50",">",{"yes":["16383","(A:RELATIVE WIND VELOCITY BODY Z, mph)","58.22","*","/-/","+","0","max","16383","min","(>L:cowltest,number)","(L:DC3_lever_cowl_flaps0, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP1_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_1)"],"no":[]},"(L:DC3_lever_cowl_flaps1, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP2_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_2)"],"no":[]}],"no":[]}],"no":[]},"(L:APhydroValve, bool)","0","==","(L:HydPumpSelectorHandle, bool)","&&",{"yes":["1","(>L:suctionenabled,bool)"],"no":["0","(>L:suctionenabled,bool)"]},"(L:SWITCH_PrimerLock, bool)","100","*","(>L:primerlock, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","or","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or",{"yes":["1","(>L:powercheck, bool)"],"no":["0","(>L:powercheck, bool)"]},"(A:OLD ENG STARTER:1, enum)","(>L:magpos,number)","(A:OLD ENG STARTER:2, enum)","(>L:magpos2,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1000","/","10","%","int","10","*","(>L:radio_adf1000_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","100","/","10","%","int","10","*","(>L:radio_adf100_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","10","/","10","%","int","10","*","(>L:radio_adf10_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1","/","10","%","int","10","*","(>L:radio_adf1_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","int","-","100","*","100","%","(>L:radio_adfdec_knob,number)","(L:totalhydraulicpress,number)","(L:hydpumpcount,number)","0",">=","or",{"yes":["1","(>L:Hydsystem,bool)"],"no":["0","(>L:Hydsystem,bool)"]},"(A:ENG OIL TEMPERATURE:1, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:1, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:1, bool)","and","(L:eng1failcount,number)","182","<","and",{"yes":["(L:eng1failcount,number)","++","(>L:eng1failcount,number)","(L:eng1failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng1, bool)"],"no":[]}],"no":[]},"(A:ENG OIL TEMPERATURE:2, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:2, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:2, bool)","and","(L:eng2failcount,number)","182","<","and",{"yes":["(L:eng2failcount,number)","++","(>L:eng2failcount,number)","(L:eng2failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng2, bool)"],"no":[]}],"no":[]}]},{"kind":"hydraulic","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Hyd_LastTime, number)","-","0","max","0.5","min","sp10","(E:SIMULATION TIME, seconds)","(>L:Lovis_Hyd_LastTime, number)","(A:MOTION SIMULATION, bool)","!",{"yes":["0","sp10"],"no":[]},"(A:GENERAL ENG RPM:1, rpm)","600",">","(A:GENERAL ENG RPM:2, rpm)","600",">","or","(L:Lovis_Hyd_Fluid_Pct, number)","30",">","and","(L:FlapSelector, bool)","(L:FlapHandle, number)","1","!=","and","and","(L:FlapHandle, number)","0","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","0.1","<=","and","(L:FlapHandle, number)","2","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","99.9",">=","and","or","(L:FlapHandle, number)","2","==","(A:AIRSPEED INDICATED, mph)","112",">","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(L:Lovis_FlapRelief_MaxPct, number)","0.1","-",">=","and","or","!","and","(A:GEAR LEFT POSITION, percent)","1","<","(A:GEAR LEFT POSITION, percent)","99",">","or","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(A:FLAPS HANDLE PERCENT, percent)","-","abs","1","<=","and",{"yes":["(L:Lovis_Hyd_BypassTimer, number)","l10","+","(>L:Lovis_Hyd_BypassTimer, number)","(L:Lovis_Hyd_BypassTimer, number)","15.0",">","l10","0",">","and",{"yes":["(L:Lovis_WearRate_Hydraulics, number)","0",">",{"yes":["(L:Lovis_WearRate_Hydraulics, number)","1","-"],"no":["(L:Lovis_WearRate_Global, number)"]},"sp9","(L:Lovis_Wear_Enabled, bool)",{"yes":["(L:Lovis_Wear_Hyd_Health, number)","0.03","l10","*","l9","0","==","l9","1","==","2","*","+","l9","2","==","5","*","+","l9","3","==","10","*","+","*","-","(L:Lovis_Wear_Hyd_Health, number)","10.0","min","0","max","max","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0.02","l10","*","-","(L:Lovis_Hyd_Fluid_Pct, number)","10.0","min","0","max","max","(>L:Lovis_Hyd_Fluid_Pct, number)","(L:Lovis_Fault_Sys, number)","4","|","(>L:Lovis_Fault_Sys, number)"],"no":[]}],"no":["0","(>L:Lovis_Hyd_BypassTimer, number)"]}]},{"kind":"maintenance","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Last_SimTime, number)","-","0","max","0.5","min","sp0","(E:SIMULATION TIME, seconds)","(>L:Lovis_Last_SimTime, number)","(L:Lovis_FailureEffects_Freeze, bool)","(>L:Lovis_FailureEffects_Maintenance_Ack, bool)","(L:Lovis_Persistence_Ready, bool)","(E:SIMULATION TIME, seconds)","5",">","or",{"yes":["(L:Lovis_Eng1_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng1_Oil_Gal, number)"],"no":[]},"(L:Lovis_Eng2_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng2_Oil_Gal, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0","<",{"yes":["100.0","(>L:Lovis_Hyd_Fluid_Pct, number)"],"no":[]},"(L:Lovis_Wear_Eng1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng1_Health, number)"],"no":[]},"(L:Lovis_Wear_Eng2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng2_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop1_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop2_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen1_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen2_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Flap_Health, number)"],"no":[]},"(L:Lovis_Wear_Gear_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gear_Health, number)"],"no":[]},"(L:Lovis_Wear_Hyd_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Wear_Brakes_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Brakes_Health, number)"],"no":[]},"(L:Lovis_Wear_Vac_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Vac_Health, number)"],"no":[]},"0","(>L:Lovis_Fail_Gen1_Applied, bool)","0","(>L:Lovis_Fail_Gen2_Applied, bool)","(L:Lovis_Fail_Vac, bool)","(L:Lovis_Fail_Vac_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","1","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_Vac, bool)","!","(L:Lovis_Fail_Vac_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","0","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","(L:Lovis_Fail_BrakeL_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","!","(L:Lovis_Fail_BrakeL_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","(L:Lovis_Fail_BrakeR_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","!","(L:Lovis_Fail_BrakeR_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]}],"no":[]}]}],"relocated":[{"kind":"electrical","start":77554,"end":83962},{"kind":"internal","start":100014,"end":107153},{"kind":"hydraulic","start":155556,"end":157068},{"kind":"maintenance","start":175936,"end":181563}]}}};
(function(root) {
    "use strict";
    var requestEvent="LOVIS_AUTOMATIC_OWNER_20261122_REQUEST_V1";
    var responseEvent="LOVIS_AUTOMATIC_OWNER_20261122_RESPONSE_V1";
    var api={current:null};
    var generatorAuthorizationLifetime=60000;
    var fuelSelectorRouting=[
        {event:0,native:[0]},{event:6,native:[4,6]},{event:19,native:[2,19]},
        {event:20,native:[3,20]},{event:7,native:[5,7]}
    ];
    var cockpitControls=[
        {key:"manifold",name:"L:DC3_manifold_gauge_select",max:3},
        {key:"autopilot",name:"L:APhydroValve",max:1,classic:true},
        {key:"autopilotEmergency",name:"L:Duckworks_Switch_AP_Emergency_Position",max:1,classic:true},
        {key:"pumpSelector",name:"L:HydPumpSelectorHandle",max:1,classic:true},
        {key:"hydraulicShutoff",name:"L:HydShutOffValve",max:1},
        {key:"flapValve",name:"L:FlapSelector",max:1,neutral:"L:FlapHandle"},
        {key:"dgCage",name:"L:SPERRY_dgcage",max:1,classic:true},
        {key:"compassLock",name:"L:sperrycomplock",max:1,classic:true},
        {key:"sperryPanel",name:"L:Switch_SPERRYshow",max:1,classic:true},
        {key:"auxiliaryBatterySwitch",name:"L:SWITCH_Battery",max:1},
        {key:"adfMode",name:"L:XMLVAR_ADF_Mode",max:3,skip:[3]},
        {key:"masterIgnition",name:"L:Duckworks_Master_Ignition",max:1,native:"MASTER IGNITION SWITCH"},
        {key:"fuelGauge",name:"L:DC3_fuelquantgauge",max:3},
        {key:"forwardPitotHeat",name:"L:DEICE_Pitot_1",max:1,event:"B:DEICE_Pitot_1_Set",
            native:"PITOT HEAT SWITCH:1"},
        {key:"propDeice",name:"L:DEICE_Propeller_1",max:1,event:"B:DEICE_Propeller_1_Set",
            native:"PROP DEICE SWITCH:1"},
        {key:"aftPitotHeat",name:"L:Lovis_Pitot_Heat_Aft",max:1},
        {key:"heatSpill",name:"L:Lovis_CabinHeat_Spill",max:1},
        {key:"heatEnabled",name:"L:Lovis_CabinHeat_Enabled",max:1},
        {key:"heatMix",name:"L:Lovis_CabinHeat_Mix_Pct",max:100,fractional:true},
        {key:"oxygenValve1",name:"L:Lovis_Oxy1_Valve",max:1,airframe:"C-47"},
        {key:"oxygenValve2",name:"L:Lovis_Oxy2_Valve",max:1,airframe:"C-47"},
        {key:"oxygenMix1",name:"L:Lovis_Oxy1_AutoMix",max:1,airframe:"C-47"},
        {key:"oxygenMix2",name:"L:Lovis_Oxy2_AutoMix",max:1,airframe:"C-47"},
        {key:"oxygenEmergency1",name:"L:Lovis_Oxy1_Emergency",max:1,airframe:"C-47"},
        {key:"oxygenEmergency2",name:"L:Lovis_Oxy2_Emergency",max:1,airframe:"C-47"},
        {key:"carbLock",name:"L:CarbHeatLock",max:1},
        {key:"aircraftRestraints",name:"L:SWITCH_security",max:1},
        {key:"parkingBrake",name:"L:DUCKWORKS_PARKING_BRAKE_SET",max:1,deferred:true},
        {key:"fireCover",name:"L:Fire_door",max:1},
        {key:"fireCutoffCover",name:"L:fuel_oil_cutoffs",max:1},
        {key:"extinguisherSelector",name:"L:ExtinguisherSelector",max:1},
        {key:"extinguisherPull",name:"L:ExtinguisherPULL",max:1},
        {key:"emergencyFuelCutoff",name:"L:FuelCut_emerg",max:1},
        {key:"emergencyOilCutoff",name:"L:OilCut_emerg",max:1},
        {key:"oilCutoff1",name:"L:Left_engine_oilcut",max:1},
        {key:"oilCutoff2",name:"L:right_engine_oilcut",max:1},
        {key:"mainDoor",name:"L:SWITCH_Doormain",max:1},
        {key:"luggageDoor",name:"L:SWITCH_DoorLuggage",max:1},
        {key:"cockpitDoor",name:"L:Duckworks_Cabin_Door",max:1},
        {key:"pilotWindow",name:"L:Duckworks_Pilot_sliding_window",max:100,fractional:true},
        {key:"copilotWindow",name:"L:Duckworks_CoPilot_sliding_window",max:100,fractional:true},
        {key:"pilotYokeHidden",name:"L:XMLVAR_YokeHidden1",max:1},
        {key:"copilotYokeHidden",name:"L:XMLVAR_YokeHidden2",max:1},
        {key:"pilotQuarterWindow",name:"L:DC3_Pilot_window",max:1},
        {key:"copilotQuarterWindow",name:"L:DC3_CoPilot_window",max:1},
        {key:"compassWobble",name:"L:DUCKWORKS_COMP_WOBBLE_OFF",max:1},
        {key:"seatArm",name:"L:SEAT_arm",max:1},
        {key:"vorSwap",name:"L:SWITCH_vorswap",max:1},
        {key:"gearHorn",name:"L:Duckworks_Switch_Landing_Gear_Horn",max:1},
        {key:"comAuto",name:"L:Duckworks_Switch_COM_AUTOCONTROL",max:2},
        {key:"comTransmit",name:"L:Duckworks_Switch_COM_1_2_EXT_ROTARY",max:2},
        {key:"comReceive1",name:"L:Duckworks_Switch_COM_1_Control",max:2},
        {key:"comReceive2",name:"L:Duckworks_Switch_COM_2_Control",max:2},
        {key:"pilotWiper",name:"L:DUCKWORKS_WHIPER1_SWITCH_POS",max:1,fractional:true},
        {key:"copilotWiper",name:"L:DUCKWORKS_WHIPER2_SWITCH_POS",max:1,fractional:true},
        {key:"beacon",name:"L:LIGHTING_BEACON_1",max:1,event:"B:LIGHTING_BEACON_1_SET"},
        {key:"landing1",name:"L:LIGHTING_LANDING_1",max:1,event:"B:LIGHTING_LANDING_1_SET"},
        {key:"landing2",name:"L:LIGHTING_LANDING_2",max:1,event:"B:LIGHTING_LANDING_2_SET"},
        {key:"nav1",name:"L:LIGHTING_NAV_1",max:1,event:"B:LIGHTING_NAV_1_SET"},
        {key:"tailLightPositionV2",name:"L:LIGHTING_NAV_2",max:2,event:"B:LIGHTING_NAV_2_SET"},
        {key:"passing",name:"L:LIGHTING_LOGO_1",max:1,event:"B:LIGHTING_LOGO_1_SET"},
        {key:"ship",name:"ELECTRICAL MASTER BATTERY:Main_Battery",unit:"bool",max:1,event:"K:BATTERY1_SET"},
        {key:"avionics",name:"AVIONICS MASTER SWITCH",unit:"bool",max:1,event:"K:AVIONICS_MASTER_SET"},
        {key:"generator1",name:"GENERAL ENG MASTER ALTERNATOR:1",unit:"bool",max:1,generator:1},
        {key:"generator2",name:"GENERAL ENG MASTER ALTERNATOR:2",unit:"bool",max:1,generator:2}
    ];
    [1,2].forEach(function(engine) {
        var valve="L:DC3_lever_cowl_flaps"+(engine-1);
        cockpitControls.push(
            {key:"cowlValve"+engine,name:valve,max:3},
            // Native percentages use 16384 units, but cowl events accept at most 16383.
            {key:"cowlOpening"+engine,name:"RECIP ENG COWL FLAP POSITION:"+engine,unit:"percent",
                max:100,fractional:true,event:"K:COWLFLAP"+engine+"_SET",scale:16384/100,commandMax:16383,
                position:valve,mirror:"L:Duckworks_Cowl_Position_"+engine,tolerance:0.00001},
            {key:"blower"+engine,name:"L:C47_supercharger_eng"+engine,max:1,airframe:"C-47"},
            {key:"carbHeat"+engine,name:"GENERAL ENG ANTI ICE POSITION:"+engine,unit:"percent",
                max:100,fractional:true,event:"K:ANTI_ICE_GRADUAL_SET_ENG"+engine,scale:16384/100,
                position:"L:CarbHeatLock",mirror:"L:DUCKWORKS_CARB_HEAT_HOLD"+engine,
                mirrorScale:100/16384,tolerance:0.00001},
            {key:"boostPump"+engine,name:"GENERAL ENG FUEL PUMP SWITCH:"+engine,unit:"bool",max:1,
                event:"K:ELECT_FUEL_PUMP"+engine+"_SET"},
            {key:"magneto"+engine,name:"RECIP ENG LEFT MAGNETO:"+engine,contact:"RECIP ENG RIGHT MAGNETO:"+engine,
                unit:"bool",max:3,event:"K:MAGNETO"+engine+"_SET",
                position:"L:Duckworks_Switch_Magneto_"+engine,positionValues:[0,2,1,3]},
            {key:"navAudioPosition"+engine,name:"L:Duckworks_Switch_NAV_"+engine+"Sound",max:2},
            {key:"navAudio"+engine,name:"NAV SOUND:"+engine,unit:"bool",max:1,
                eventOn:"K:RADIO_VOR"+engine+"_IDENT_ENABLE",eventOff:"K:RADIO_VOR"+engine+"_IDENT_DISABLE",
                position:"L:Duckworks_Switch_NAV_"+engine+"Sound",positionValues:[1,0,1]},
            {key:"comPowerVolume"+engine,name:"COM VOLUME:"+engine,unit:"percent",max:100,fractional:true,
                event:"K:COM"+engine+"_VOLUME_SET"},
            {key:"navVolume"+engine,name:"NAV VOLUME:"+engine,unit:"percent",max:100,fractional:true,
                event:"K:NAV"+engine+"_VOLUME_SET_EX1"}
        );
    });
    [2,3,4,5,6,7].forEach(function(index) {
        cockpitControls.push({key:"cabinLight"+index,name:"L:LIGHTING_CABIN_"+index,max:index===4?2:1,
            event:"B:LIGHTING_CABIN_"+index+"_SET"});
    });
    [3,5,21,22].forEach(function(index) {
        cockpitControls.push({key:"lightDimmer"+index,name:"LIGHT POTENTIOMETER:"+index,unit:"percent",
            max:100,fractional:true,event:"K:LIGHT_POTENTIOMETER_"+index+"_SET",classic:index===3});
    });
    [
        {key:"windshieldDeice",name:"WINDSHIELD DEICE SWITCH",event:"K:WINDSHIELD_DEICE_SET"},
        {key:"bootValve",name:"STRUCTURAL DEICE SWITCH",event:"K:TOGGLE_STRUCTURAL_DEICE",toggle:true},
        {key:"tailwheelLock",name:"TAILWHEEL LOCK ON:1",event:"K:TOGGLE_TAILWHEEL_LOCK",toggle:true},
        {key:"markerSensitivity",name:"MARKER BEACON SENSITIVITY HIGH",event:"K:MARKER_BEACON_SENSITIVITY_HIGH",
            busy:"MARKER BEACON TEST MUTE"},
        {key:"attitudeCage",name:"ATTITUDE CAGE",event:"K:ATTITUDE_CAGE_BUTTON",toggle:true},
        {key:"adfAudio",name:"ADF SOUND:1",eventOn:"K:RADIO_ADF_IDENT_ENABLE",eventOff:"K:RADIO_ADF_IDENT_DISABLE",
            position:"L:Duckworks_Switch_Audio_ADF_Sound",positionValues:[1,0,1]},
        {key:"dmeAudio",name:"DME SOUND:1",eventOn:"K:RADIO_DME1_IDENT_ENABLE",eventOff:"K:RADIO_DME1_IDENT_DISABLE",
            position:"L:Duckworks_Switch_Audio_DME_Sound",positionValues:[1,0,1]},
        {key:"markerAudio",name:"MARKER SOUND",event:"K:MARKER_SOUND_SET",
            position:"L:Duckworks_Switch_Audio_MARKER_Sound",positionValues:[1,0,1]}
    ].forEach(function(control) {
        control.unit="bool";control.max=1;cockpitControls.push(control);
    });
    ["ADF","DME","MARKER"].forEach(function(type) {
        cockpitControls.push({key:type.toLowerCase()+"AudioPosition",name:"L:Duckworks_Switch_Audio_"+type+"_Sound",max:2});
    });
    cockpitControls.push({key:"compassLight",name:"LIGHT POTENTIOMETER:6",unit:"percent",max:100,
        fractional:true,event:"K:LIGHT_POTENTIOMETER_6_SET"},
        {key:"adfPowerVolume",name:"ADF VOLUME:1",unit:"percent",max:100,fractional:true,event:"K:ADF_VOLUME_SET"},
        {key:"transponderMode",name:"TRANSPONDER STATE:1",unit:"enum",max:5,
            event:"A:TRANSPONDER STATE:1",skip:[2,5]});
    function cockpitValue(read,control) {
        var value=read(control.name,control.unit||"number");
        if(control.contact) {
            var other=read(control.contact,"bool");
            if((value!==0&&value!==1)||(other!==0&&other!==1))error("invalid_cockpit_magneto_state");
            value=value*2+other;
        }
        return value;
    }
    var electricalComponentCategories={
        "ELECTRICAL BUS VOLTAGE":"bus",
        "ELECTRICAL MASTER BATTERY":"battery",
        "ELECTRICAL BATTERY LOAD":"battery",
        "ELECTRICAL BATTERY ESTIMATED CAPACITY PCT":"battery",
        "ELECTRICAL BATTERY LEVEL":"battery",
        "ELECTRICAL GENERATOR SWITCH":"generator",
        "ELECTRICAL GENERATOR ACTIVE":"generator",
        "ELECTRICAL GENERATOR AMPS":"generator",
        "ELECTRICAL GENERATOR VOLTAGE":"generator",
        "EXTERNAL POWER AVAILABLE":"externalpower",
        "EXTERNAL POWER ON":"externalpower",
        "LINE CONNECTION ON":"line",
        "ELECTRICAL CIRCUIT AMPS":"circuit",
        "CIRCUIT ON":"circuit"
    };
    function error(message){throw new Error(message);}
    function nativeRead(name,unit,metadata) {
        if(name.slice(0,2)==="A:")name=name.slice(2);
        name=name.replace(/'([^']+)'_n/g,"$1");
        var separator=name.lastIndexOf(":"),category=electricalComponentCategories[name.slice(0,separator).toUpperCase()];
        if(category) {
            var component=name.slice(separator+1);
            if(!/^\d+$/.test(component)) {
                var indexes=metadata&&metadata.electricalComponentIndexes&&metadata.electricalComponentIndexes[category];
                var index=indexes&&indexes[component.toUpperCase()];
                if(!Number.isInteger(index)||index<1)error("unmapped_electrical_component:"+name);
                name=name.slice(0,separator+1)+index;
            }
        }
        return root.SimVar.GetSimVarValue(name,unit);
    }
    function secureId() {
        if(!root.crypto||typeof root.crypto.getRandomValues!=="function")error("secure_browser_ids_unavailable");
        var bytes=new Uint8Array(16);root.crypto.getRandomValues(bytes);
        var id=Array.from(bytes,function(value){return ("0"+value.toString(16)).slice(-2);}).join("");
        if(/^0{32}$/.test(id))error("invalid_secure_browser_id");
        return id;
    }
    function deadline(client,reason,reject) {
        var timer,stopped=false,ticks=0,last=Date.now();
        function expire(error) {
            if(stopped)return;
            stopped=true;reject(error);
        }
        function tick() {
            if(stopped)return;
            try {
                var motion=client.read("MOTION SIMULATION","bool");
                if(motion!==0&&motion!==1)error("invalid_motion_simulation");
                var now=Date.now(),gap=now-last;last=now;
                // A long callback gap may span a pause and cannot be charged as active time.
                if(gap<0||gap>500||motion===0)ticks=0;
                else if(++ticks>=32) {
                    expire(new Error(reason));return;
                }
            } catch(error) {expire(error);return;}
            timer=setTimeout(tick,250);
        }
        if(client instanceof Driver)timer=setTimeout(tick,250);
        else timer=setTimeout(function(){expire(new Error(reason));},8000);
        return function(){stopped=true;clearTimeout(timer);};
    }
    function Driver(gauge,programs) {
        this.gauge=gauge;this.programs=programs;this.meta=programs.metadata;this.token="";this.epoch=0;
        this.requestCount=0;this.listener=null;this.registration=null;
        this.pending={};this.time=0;this.clear=false;this.queue=0;
        this.starting=false;this.restart=false;this.owner=null;this.scheduler=null;
        this.recordInitializedDuringStart=false;
        this.mode="open";this.initial=null;this.lastReceipt=null;this.controlTimer=0;
        this.controlReady=false;this.fuelRestorePending=null;this.fuelRestoreWait=0;this.failure="";
        this.fuelJournalAction=null;this.fuelRecoveryPending=false;this.fuelRecoveryPositions=null;
        this.coldLoad=null;this.cockpitInitial=null;this.cockpitPrepared=false;
        this.cockpitPending=null;this.cockpitWait=0;
        this.deferredParkingBrake=null;
        this.deferredChocks=null;
        this.makeOwner();
        this.publishRestoreDiagnostics();
    }
    Driver.prototype.read=function(name,unit) {
        if(name==="E:SIMULATION TIME")return this.time;
        if(name.slice(0,2)==="A:")name=name.slice(2);
        name=name.replace(/'([^']+)'_n/g,"$1");
        var value=nativeRead(name,unit,this.meta);
        if(typeof value==="boolean")value=value?1:0;
        if(typeof value!=="number"||!Number.isFinite(value))error("invalid_native_read:"+name);
        return value;
    };
    Driver.prototype.get=function(name,unit){return this.owner.get(name,unit);};
    Driver.prototype.set=function(name,unit,value){return this.owner.set(name,unit,value);};
    Driver.prototype.log=function(key,value){return this.owner.log(key,value);};
    Driver.prototype.mechanicPowerCommand=function(name,value,previous,switchPrevious) {
        this.owner.set(name,"number",value);
        var output=this.owner.outputs[this.owner.outputs.length-1];
        output.previous=previous;
        if(switchPrevious!==undefined)output.switchPrevious=switchPrevious;
    };
    Driver.prototype.mechanicDeadBusGuard=function() {
        this.owner.set("K:LOVIS_MAINTENANCE_DEAD_BUS_CHECK","number",0);
    };
    Driver.prototype.parkedForControlRestore=function(read) {
        return read("MOTION SIMULATION","bool")===1&&read("SIM ON GROUND","bool")===1&&
            read("BRAKE PARKING INDICATOR","bool")===1&&Math.abs(read("GPS GROUND SPEED","mph"))<=1&&
            [1,2].every(function(engine) {
                return read("GENERAL ENG RPM:"+engine,"rpm")===0&&
                    read("GENERAL ENG COMBUSTION:"+engine,"bool")===0&&
                    read("GENERAL ENG STARTER:"+engine,"bool")===0&&
                    read("GENERAL ENG STARTER ACTIVE:"+engine,"bool")===0;
            });
    };
    Driver.prototype.captureColdLoad=function() {
        if(this.coldLoad!==null||this.read("MOTION SIMULATION","bool")!==1)return;
        this.coldLoad=this.parkedForControlRestore(this.read.bind(this));
        if(this.coldLoad) {
            this.cockpitInitial={};
            cockpitControls.forEach(function(control) {
                this.cockpitInitial[control.key]=cockpitValue(this.read.bind(this),control);
                if(control.native)this.cockpitInitial[control.key+"Native"]=this.read(control.native,"bool");
                if(control.position)this.cockpitInitial[control.key+"Position"]=this.read(control.position,"number");
                if(control.mirror)this.cockpitInitial[control.key+"Mirror"]=this.read(control.mirror,"number");
                if(control.neutral)this.cockpitInitial[control.key+"Neutral"]=this.read(control.neutral,"number");
            },this);
            this.cockpitInitial.shipPosition=this.read("L:DUCKWORKS_SWITCH_BAT_Position","number");
            for(var engine=1;engine<=2;++engine) {
                this.cockpitInitial["generatorPosition"+engine]=
                    this.read("L:DUCKWORKS_SWITCH_DC_GEN"+engine+"_Position","number");
                this.cockpitInitial["fuelSelectorNative"+engine]=this.read("FUEL TANK SELECTOR:"+engine,"number");
            }
        }
        this.publishRestoreDiagnostics();
    };
    Driver.prototype.publishRestoreDiagnostics=function() {
        var saved=this.archiveFuelSelectors;
        [
            ["L:Lovis_Cockpit_Restore_Admission",this.coldLoad===null?0:this.coldLoad?1:2],
            ["L:Lovis_Cockpit_Restore_Complete",this.controlReady?1:0],
            ["L:Lovis_Fuel_Restore_Saved_Left",saved?saved.left:-1],
            ["L:Lovis_Fuel_Restore_Saved_Right",saved?saved.right:-1]
        ].forEach(function(item) {
            try {
                var receipt=root.SimVar.SetSimVarValue(item[0],"number",item[1]);
                if(receipt&&typeof receipt.then==="function")
                    receipt.then(function(){},function(error){console.error("LoVis could not publish restore diagnostics",error);});
            } catch(error) {console.error("LoVis could not publish restore diagnostics",error);}
        });
    };
    Driver.prototype.cockpitKey=function() {
        return "LOVIS_COCKPIT_VALVES_V1_"+encodeURIComponent(this.owner.title);
    };
    Driver.prototype.fuelSelectorKey=function() {
        return "LOVIS_FUEL_SELECTORS_V1_"+encodeURIComponent(this.owner.title);
    };
    Driver.prototype.readFuelSelectors=function() {
        var values=this.archiveFuelSelectors;
        if(!values) {
            var saved=this.gauge.readStore(this.fuelSelectorKey());
            if(saved===null||saved===undefined||saved==="")return null;
            try {values=JSON.parse(saved);}
            catch(parseError) {
                if(parseError instanceof SyntaxError)error("invalid_saved_fuel_selectors");
                throw parseError;
            }
        }
        if(!values||values.version!==1||!["left","right"].every(function(side) {
            return Number.isInteger(values[side])&&values[side]>=0&&values[side]<fuelSelectorRouting.length;
        }))error("invalid_saved_fuel_selectors");
        return values;
    };
    Driver.prototype.saveFuelSelectors=function() {
        var positions=[];
        for(var engine=1;engine<=2;++engine) {
            var nativeSelector=this.read("FUEL TANK SELECTOR:"+engine,"number");
            var position=fuelSelectorRouting.findIndex(function(route) {
                return route.native.indexOf(nativeSelector)!==-1;
            });
            if(position<0)error("unsupported_native_fuel_selector:FUEL TANK SELECTOR:"+engine);
            var local=this.read("L:"+(engine===1?"LeftFuelSelector":"RightFuelSelector"),"number");
            if(local!==position) {
                console.warn("LoVis skipped saving fuel selectors because cockpit and native routing differ");
                return;
            }
            positions.push(position);
        }
        var value=JSON.stringify({version:1,left:positions[0],right:positions[1]});
        var key=this.fuelSelectorKey();
        this.gauge.writeStore(key,value);
        if(this.gauge.readStore(key)!==value)error("fuel_selector_save_not_confirmed");
        return positions;
    };
    Driver.prototype.restoreCockpitValves=function(owner) {
        var saved=this.gauge.readStore(this.cockpitKey());
        if(saved===null||saved===undefined||saved==="")return;
        var values=JSON.parse(saved);
        if(!values||values.version!==1)error("invalid_cockpit_valve_preferences");
        if(!Object.prototype.hasOwnProperty.call(values,"tailLightPositionV2")) {
            if(Object.prototype.hasOwnProperty.call(values,"tailLightPosition")) {
                if(!Number.isInteger(values.tailLightPosition)||values.tailLightPosition<0||
                    values.tailLightPosition>2)error("invalid_cockpit_valve_preferences");
                values.tailLightPositionV2=2-values.tailLightPosition;
            } else if(Object.prototype.hasOwnProperty.call(values,"nav2")) {
                if(values.nav2!==0&&values.nav2!==1)error("invalid_cockpit_valve_preferences");
                values.tailLightPositionV2=values.nav2===0?1:2;
            }
        }
        var pending=[];
        cockpitControls.forEach(function(control) {
            if(control.classic&&this.gauge.aircraftVariant!=="classic")return;
            if(control.airframe&&control.airframe!==this.gauge.airframe)return;
            if(!Object.prototype.hasOwnProperty.call(values,control.key))return;
            if(typeof values[control.key]!=="number"||!Number.isFinite(values[control.key])||
                (!control.fractional&&!Number.isInteger(values[control.key]))||
                values[control.key]<0||values[control.key]>control.max||
                control.skip&&control.skip.indexOf(values[control.key])!==-1)
                error("invalid_cockpit_valve_preferences");
            if(control.deferred) {
                this.deferredParkingBrake=values[control.key];
                return;
            }
            if(control.key==="extinguisherPull"&&values[control.key]===1&&
                (owner.get("L:Lovis_CO2_Bottle_Used","bool")!==1||owner.get("L:Fire_door","bool")!==1)) {
                console.warn("LoVis returned the saved extinguisher handle to rest without replaying discharge");
                values[control.key]=0;
            }
            var actual=cockpitValue(owner.get.bind(owner),control);
            if(control.skip&&control.skip.indexOf(actual)!==-1||control.busy&&owner.get(control.busy,"bool")) {
                console.warn("LoVis skipped cockpit restore while a test control is active: "+control.name);return;
            }
            if(actual!==this.cockpitInitial[control.key]) {
                console.warn("LoVis skipped cockpit restore after pilot or scenario change: "+control.name);
                return;
            }
            if(control.key==="aircraftRestraints"&&actual===1&&values[control.key]===0) {
                this.deferredChocks=0;
                return;
            }
            if(actual!==values[control.key]||control.mirror) {
                if(control.key==="ship"&&values[control.key]===1&&this.gauge.mechanicPowerPending()) {
                    console.warn("LoVis skipped SHIP switch restore while mechanic power-off is pending");
                    return;
                }
                if(control.position&&owner.get(control.position,"number")!==this.cockpitInitial[control.key+"Position"]&&
                    !owner.outputs.some(function(output) {
                        return output.name===control.position&&Object.prototype.hasOwnProperty.call(output,"previous");
                    })) {
                    console.warn("LoVis skipped cockpit restore after selector change: "+control.position);return;
                }
                if(control.key==="ship"&&owner.get("L:DUCKWORKS_SWITCH_BATCART_Position","number")!==1) {
                    console.warn("LoVis skipped SHIP switch restore because CART is selected");
                    return;
                }
                if(control.key==="ship"&&
                    owner.get("L:DUCKWORKS_SWITCH_BAT_Position","number")!==this.cockpitInitial.shipPosition) {
                    console.warn("LoVis skipped SHIP switch restore after pilot or scenario change");
                    return;
                }
                var positionName=control.generator&&"L:DUCKWORKS_SWITCH_DC_GEN"+control.generator+"_Position";
                var position=control.generator&&this.cockpitInitial["generatorPosition"+control.generator];
                if(control.generator&&(position!==0&&position!==1||
                    owner.get(positionName,"number")!==position)) {
                    console.warn("LoVis skipped generator switch restore after pilot or scenario change");
                    return;
                }
                if(control.native&&owner.get(control.native,"bool")!==this.cockpitInitial[control.key+"Native"]) {
                    console.warn("LoVis skipped cockpit restore after native switch change: "+control.native);
                    return;
                }
                if(control.neutral) {
                    var neutral=owner.get(control.neutral,"number");
                    if(neutral!==this.cockpitInitial[control.key+"Neutral"]) {
                        console.warn("LoVis skipped valve restore after movement-handle change: "+control.neutral);return;
                    }
                    owner.set(control.neutral,"number",1);
                    owner.outputs[owner.outputs.length-1].previous=neutral;
                }
                var command=Math.round(values[control.key]*(control.scale||1));
                if(control.commandMax!==undefined)command=Math.min(control.commandMax,command);
                if(control.unit==="percent"&&!control.scale&&values[control.key]>0)command=Math.max(1,command);
                if(control.mirror) {
                    var mirror=owner.get(control.mirror,"number");
                    if(mirror!==this.cockpitInitial[control.key+"Mirror"]) {
                        console.warn("LoVis skipped cowl restore after target change: "+control.mirror);return;
                    }
                    owner.set(control.mirror,"number",command*(control.mirrorScale||1));
                    owner.outputs[owner.outputs.length-1].previous=mirror;
                    if(actual===values[control.key])return;
                }
                var event=control.generator?(values[control.key]?"K:ALTERNATOR_ON":"K:ALTERNATOR_OFF"):
                    control.eventOn?(values[control.key]?control.eventOn:control.eventOff):control.event;
                owner.set(event||control.name,"number",control.generator||(
                    event?(control.toggle||control.eventOn?1:command):values[control.key]));
                owner.outputs[owner.outputs.length-1].previous=actual;
                if(control.position)
                    owner.outputs[owner.outputs.length-1].switchPrevious=owner.get(control.position,"number");
                if(control.key==="ship")
                    owner.outputs[owner.outputs.length-1].switchPrevious=this.cockpitInitial.shipPosition;
                if(control.generator)owner.outputs[owner.outputs.length-1].switchPrevious=position;
                if(control.native)owner.outputs[owner.outputs.length-1].nativePrevious=
                    this.cockpitInitial[control.key+"Native"];
                if(event||control.native)pending.push({name:control.name,unit:control.unit||"number",
                    contact:control.contact,value:event&&!control.toggle&&!control.eventOn?
                        command/(control.scale||1):values[control.key],tolerance:control.tolerance});
                if(control.contact)pending.push({name:control.position,unit:"number",
                    value:control.positionValues.indexOf(values[control.key])});
                if(control.key==="ship")pending.push({name:"L:DUCKWORKS_SWITCH_BAT_Position",
                    unit:"number",value:values[control.key]?0:1});
                if(control.generator)pending.push({name:positionName,unit:"number",value:values[control.key]?0:1});
                if(control.native)pending.push({name:control.native,unit:"bool",value:values[control.key]});
            }
        },this);
        if(pending.length)this.cockpitPending=pending;
    };
    Driver.prototype.saveCockpitValves=function() {
        var values={version:1};
        cockpitControls.forEach(function(control) {
            if(control.classic&&this.gauge.aircraftVariant!=="classic")return;
            if(control.airframe&&control.airframe!==this.gauge.airframe)return;
            var value=cockpitValue(this.read.bind(this),control);
            if(control.skip&&control.skip.indexOf(value)!==-1||control.busy&&this.read(control.busy,"bool"))return;
            if(!Number.isFinite(value)||(!control.fractional&&!Number.isInteger(value))||
                value<0||value>control.max)
                error("invalid_cockpit_valve_state:"+control.key);
            values[control.key]=value;
        },this);
        var value=JSON.stringify(values),key=this.cockpitKey();
        this.gauge.writeStore(key,value);
        if(this.gauge.readStore(key)!==value)error("cockpit_valve_save_not_confirmed");
        return true;
    };
    function generatorPreparation(driver,generator,testId) {
        if(api.current!==driver||driver.owner.phase!=="ready"||
            driver.gauge.aircraftVariant!=="classic"||(generator!==1&&generator!==2))
            error("generator_test_owner_not_idle");
        if(testId===undefined&&(driver.read("L:Lovis_FaultEffects_Electrical_Enabled","bool")!==1||
            driver.read("L:Lovis_FailureEffects_Disabled","bool")!==0||
            driver.read("L:Lovis_FailureEffects_Freeze","bool")!==0))
            error("generator_test_requires_failure_effects_on");
        return {title:driver.owner.title,incarnation:driver.token,generator:generator,
            testId:testId===undefined?secureId():testId,action:testId===undefined?"apply":"recover",confirm:false};
    }
    Driver.prototype.prepareGeneratorIsolationTest=function(generator,testId) {
        if(this.owner.pending)error("generator_test_owner_not_idle");
        return this.rememberGeneratorPreparation(generatorPreparation(this,generator,testId));
    };
    Driver.prototype.rememberGeneratorPreparation=function(prepared) {
        if(this.runningGeneratorAuthorization)error("generator_test_owner_not_idle");
        this.cancelGeneratorIsolationTest();
        var created=Date.now();
        if(!Number.isFinite(created))error("generator_test_clock_unavailable");
        this.generatorAuthorization={request:prepared,created:created,cancelled:false,
            title:prepared.title,incarnation:prepared.incarnation,generator:prepared.generator,
            testId:prepared.testId,action:prepared.action};
        return prepared;
    };
    Driver.prototype.cancelGeneratorIsolationTest=function() {
        if(this.generatorAuthorization)this.generatorAuthorization.cancelled=true;
        if(this.runningGeneratorAuthorization)this.runningGeneratorAuthorization.cancelled=true;
        this.generatorAuthorization=null;
    };
    Driver.prototype.runGeneratorIsolationTest=async function(options,confirmedAt) {
        var self=this,authorization=this.generatorAuthorization;
        var confirmationTime=confirmedAt===undefined?Date.now():confirmedAt;
        this.generatorAuthorization=null;
        function checkAuthorization() {
            if(!authorization||authorization.cancelled||options!==authorization.request||
                options.title!==authorization.title||options.incarnation!==authorization.incarnation||
                options.generator!==authorization.generator||options.testId!==authorization.testId||
                options.action!==authorization.action||options.confirm!==true||api.current!==self)
                error("generator_test_authorization_mismatch");
            var now=Date.now();
            if(!Number.isFinite(now)||now<authorization.created||now-authorization.created>generatorAuthorizationLifetime)
                error("generator_test_authorization_expired");
            if(!Number.isSafeInteger(confirmationTime)||now-confirmationTime < -10||now-confirmationTime>2000)
                error("generator_test_confirmation_expired");
            if(self.read("MOTION SIMULATION","bool")!==1)error("simulation_not_running");
            if(options.action==="apply"&&(self.read("L:Lovis_FaultEffects_Electrical_Enabled","bool")!==1||
                self.read("L:Lovis_FailureEffects_Disabled","bool")!==0||
                self.read("L:Lovis_FailureEffects_Freeze","bool")!==0))
                error("generator_test_requires_failure_effects_on");
        }
        try {
            if(api.current!==this)error("generator_test_owner_replaced");
            if(!options||options.confirm!==true)error("explicit_current_generator_test_authorization_required");
            checkAuthorization();
            this.runningGeneratorAuthorization=authorization;
            return await this.owner.generatorIsolationTest(options,checkAuthorization,confirmationTime);
        } catch(error) {
            console.error("LoVis generator test rejected or stopped",error);
            throw error;
        } finally {
            if(this.runningGeneratorAuthorization===authorization)this.runningGeneratorAuthorization=null;
        }
    };
    Driver.prototype.makeOwner=function() {
        this.cancelGeneratorIsolationTest();
        this.archiveFuelSelectors=null;
        this.parkedLast=null;this.parkedMode=null;
        var self=this;
        this.firstFailure="";
        this.owner=new root.LovisAutomaticOwner20261122.Owner({
            title:function(){return root.SimVar.GetSimVarValue("TITLE","string");},
            incarnation:function(){return api.current===self?self.token:"";},
            simulationTime:function(){return self.time;},
            get:function(name,unit){return self.read(name,unit);},
            report:function(reason){self.report(reason);},
            open:async function(options) {
                await self.rpc("hello",{});
                var receipt=await self.rpc(options.mode==="create"?"create":"open",
                    options.mode==="create"?{confirmCreate:true,state:options.initial}:{});
                if(self.meta.parkedLeakEnabled)await self.rpc("parked_check",{});
                if(self.meta.fuelSelectorRestoreEnabled!==false) {
                    if(options.mode!=="create") {
                        self.owner.validate(receipt.state);
                        self.archiveFuelSelectors={version:1,
                            left:receipt.state.controls[self.meta.controls.indexOf("L:LeftFuelSelector")],
                            right:receipt.state.controls[self.meta.controls.indexOf("L:RightFuelSelector")]};
                        self.readFuelSelectors();
                        self.publishRestoreDiagnostics();
                    }
                    var fuel=await self.rpc("fuel_restore_check",{});
                    self.fuelRecoveryPending=fuel.status==="fuel_restore_recovery_pending";
                    receipt.legacyFuelAcknowledged=true;
                }
                return receipt;
            },
            project:async function(){await self.rpc("project",{});},
            beginFrame:async function() {
                var receipt=await self.rpc("begin",{});
                if(typeof receipt.simulationTime!=="number"||!Number.isFinite(receipt.simulationTime)||
                    typeof receipt.clearRequested!=="boolean")error("invalid_frame_inputs");
                self.time=receipt.simulationTime;self.clear=receipt.clearRequested;
                self.pilotSquawk=receipt.pilotSquawk||null;
            },
            readCheckpoint:async function(){return self.rpc("checkpoint_read",{});},
            clearRequested:function(){return self.clear;},
            pilotSquawkRequested:function(){return self.pilotSquawk;},
            parked:async function(state,sequence,force){return self.parkedLeak(state,sequence,force);},
            xml:function(owner,dt){self.scheduler.tick(owner,dt);},
            controls:function(owner,dt){return self.controls(owner,dt);},
            fuelJournal:async function(){
                if(self.fuelJournalAction==="prepare") {
                    await self.rpc("fuel_restore_prepare",{items:self.fuelRestorePending.map(function(item) {
                        return {engine:item.engine,position:item.position,previous:item.nativePrevious};
                    })});
                    self.fuelJournalAction=null;self.fuelRestorePhase="prepared";
                } else if(self.fuelJournalAction==="complete") {
                    await self.rpc("fuel_restore_complete",{});
                    self.fuelJournalAction=null;self.fuelRestorePending=null;
                    self.controlReady=true;self.gauge.cockpitRestored=true;
                } else if(self.fuelJournalAction==="rearm") {
                    await self.rpc("fuel_restore_rearm",{left:self.fuelRecoveryPositions[0],
                        right:self.fuelRecoveryPositions[1]});
                    self.fuelJournalAction=null;self.fuelRecoveryPending=false;self.fuelRecoveryPositions=null;
                }
            },
            publish:async function(outputs,title,incarnation,proof){
                if(proof&&proof.action==="recover")await self.rpc("generator_recovery_publish",{sequence:self.owner.sequence+1,
                    outputs:outputs,savedRevision:proof.revision,savedChecksum:proof.checksum,confirmedAt:proof.confirmedAt});
                else if(proof&&proof.action==="apply")
                    await self.rpc("generator_test_publish",{sequence:self.owner.sequence+1,outputs:outputs,
                        savedRevision:proof.revision,savedChecksum:proof.checksum,confirmedAt:proof.confirmedAt});
                else if(proof)error("invalid_generator_test_publication");
                else await self.rpc("publish",{sequence:self.owner.sequence+1,outputs:outputs});
            },
            commit:async function(packet){
                return self.rpc("commit",{sequence:packet.sequence,state:packet.state,
                    checkpoint:packet.checkpoint,clearApplied:packet.clearApplied===true});
            },
            prepareGeneratorJournal:async function(packet){
                return self.rpc("generator_test_journal_prepare",{sequence:packet.sequence,state:packet.state,
                    checkpoint:true,clearApplied:false,savedRevision:packet.savedRevision,
                    savedChecksum:packet.savedChecksum,generator:packet.generator,testId:packet.testId});
            },
            releaseShimmy:async function(){await self.rpc("shimmy_release",{});},
            releaseTires:async function(){await self.rpc("tire_release",{});},
            close:async function(){await self.rpc("close",{});}
        },this.programs.metadata);
        this.publishRestoreDiagnostics();
    };
    Driver.prototype.parkedLeak=async function(state,sequence,force) {
        if(!this.meta.parkedLeakEnabled||!this.controlReady||this.clear)return null;
        if(this.gauge.gustLocksFailed)error("parked_safety_state_unavailable");
        if(!this.gauge.gustLocks||this.read("MOTION SIMULATION","bool")!==1)return null;
        var read=this.read.bind(this),now=Date.now();
        if(!Number.isSafeInteger(now)||now<0||(this.parkedLast!==null&&now<this.parkedLast))
            error("invalid_parked_owner_clock");
        var parked=this.parkedForControlRestore(read);
        var savedPans=state.values[this.meta.fields.indexOf("L:Lovis_Parked_Pans_Installed")];
        var currentPans=this.gauge.gustLocks.Oil_Pans.installed;
        if(!force&&this.parkedLast!==null&&now-this.parkedLast<3000&&parked===this.parkedMode&&
            savedPans===currentPans)return null;
        var tanks=["CENTER","LEFT MAIN","RIGHT MAIN","CENTER2"];
        var before=tanks.map(function(name){return read("FUEL TANK "+name+" QUANTITY","gallons");});
        var values=state.values.slice(),fields=this.meta.fields;
        function set(name,value) {
            var index=fields.indexOf("L:Lovis_Parked_"+name);
            if(index<0)error("missing_parked_owner_field");
            values[index]=value;
        }
        var selectors=[read("L:LeftFuelSelector","number"),read("L:RightFuelSelector","number")],after=before.slice();
        if(parked) {
            var cloud=read("AMBIENT IN CLOUD","bool"),precip=read("AMBIENT PRECIP STATE","mask");
            var visibility=read("AMBIENT VISIBILITY","meters");
            var humidity=cloud||(precip&(4|8))?100:
                visibility<=0?60:visibility<1000?100:visibility<5000?90:visibility<10000?75:60;
            var effects=read("L:Lovis_FailureEffects_Disabled","bool")===0&&
                read("L:Lovis_FailureEffects_Freeze","bool")===0&&
                read("L:Lovis_FaultEffects_Engines_Enabled","bool")===1;
            var plan=root.LovisParkedLeak.planOwner(fields,values,now,{
                pansInstalled:this.gauge.gustLocks.Oil_Pans.installed===1,
                allowFuelReconcile:this.parkedLast===null,
                selectors:selectors,tanks:before,
                capacities:tanks.map(function(name){return read("FUEL TANK "+name+" CAPACITY","gallons");}),
                temperature:read("AMBIENT TEMPERATURE","Celsius"),humidity:humidity,
                // Parked nacelle fault flow is an explicit simulator approximation of the existing 12-GPH fault.
                nacelleRates:[1,2].map(function(engine) {
                    return effects&&(values[fields.indexOf("L:Lovis_Fault_Eng"+engine)]&2048)?12:0;
                })
            });
            values=plan.values;after=plan.fuelAfter;
        } else {
            if(this.parkedMode===false) {this.parkedLast=now;return null;}
            set("Initialized",2);set("Accounted_Ms",now);
            set("Shutdown1_Ms",now);set("Shutdown2_Ms",now);
            if(read("SIM ON GROUND","bool")!==1||Math.abs(read("GROUND VELOCITY","knots"))>0.1)
                for(var engine=1;engine<=2;engine++) {
                    set("Ground"+engine+"_Oil_Gal",0);set("Ground"+engine+"_Nacelle_Fuel_Gal",0);
                    set("Ground"+engine+"_Selector_Fuel_Gal",0);
                }
        }
        var receipt=await this.rpc("parked_commit",{sequence:sequence+1,
            state:{values:values,controls:state.controls.slice(),log:state.log.slice()},
            fuelBefore:before,fuelAfter:after,parked:parked,selectors:selectors});
        if(receipt.status==="parked_conditions_changed") {
            // Native admission rejected this plan before any journal or fuel write.
            if(parked&&!force) {
                console.warn("LoVis deferred parked accounting after conditions or fuel changed");
                return null;
            }
            error("parked_conditions_changed");
        }
        this.parkedLast=now;this.parkedMode=parked;
        return receipt;
    };
    Driver.prototype.report=function(reason) {
        this.failure=reason;
        if(!this.firstFailure)this.firstFailure=reason;
        console.error("LoVis automatic maintenance stopped: "+reason);
        var receipt=root.SimVar.SetSimVarValue("L:Lovis_Persistence_Ready","number",-2);
        if(receipt&&typeof receipt.then==="function")
            receipt.then(function(){},function(error){console.error("LoVis could not publish stopped status",error);});
        var codes={commbus_reply_unknown_no_retry:1,commbus_dispatch_unknown:2,
            commbus_registration_unknown:3,gauge_frame_backlog_invalid:4,
            simulation_time_invalidated:5,aircraft_or_lifecycle_changed:6,
            sdk_lifecycle_changed:7,gauge_instance_replaced:8,
            fuel_selector_restore_interrupted:9,fuel_selector_restore_unconfirmed:10,
            invalid_fuel_selector_restore:12,fuel_selector_restore_preflight_failed:13,
            projection_unknown:14,unsupported_output_no_projection:15,
            fuel_selector_restore_previous_unknown:16,battery_restore_failed:17,
            battery_service_preflight_failed:18,invalid_native_battery_charge:19,
            invalid_saved_fuel_selectors:20,fuel_selector_save_not_confirmed:21,
            fuel_selector_restore_journal_unavailable:22,fuel_selector_journal_storage_failed:23,
            invalid_cockpit_control_restore:24,parked_transaction_review_required:25,
            parked_fuel_baseline_changed:26,parked_checkpoint_unknown:27,parked_journal_unknown:28,
            invalid_parked_owner_clock:29,parked_conditions_changed:30,
            parked_fuel_reconciliation_would_increase:31};
        var code=Object.prototype.hasOwnProperty.call(codes,this.firstFailure)?codes[this.firstFailure]:
            this.firstFailure.indexOf("invalid_legacy_fuel_selector:")===0?11:99;
        try {
            var diagnostic=root.SimVar.SetSimVarValue("L:Lovis_Persistence_Stop_Reason","number",code);
            if(diagnostic&&typeof diagnostic.then==="function")
                diagnostic.then(function(){},function(error){console.error("LoVis could not publish stop diagnostic",error);});
        } catch(error) {console.error("LoVis could not publish stop diagnostic",error);}
        for(var part=0;part<16;part++) {
            var packed=0;
            for(var character=0;character<4;character++) {
                var index=part*4+character;
                var value=index<this.firstFailure.length?this.firstFailure.charCodeAt(index):0;
                packed=packed*256+(value<=255?value:63);
            }
            try {
                var detail=root.SimVar.SetSimVarValue("L:Lovis_Persistence_Stop_Detail_"+(part+1),"number",packed);
                if(detail&&typeof detail.then==="function")
                    detail.then(function(){},function(error){console.error("LoVis could not publish stop detail",error);});
            } catch(error) {console.error("LoVis could not publish stop detail",error);}
        }
    };
    Driver.prototype.controls=function(owner,dt) {
        owner.set("L:Lovis_Cockpit_Restore_Complete","number",this.controlReady?1:0);
        // The legacy default selector write is not a pilot change.
        if(!this.controlReady&&this.coldLoad&&this.cockpitInitial&&owner.outputs.some(function(output) {
            return output.name==="L:funcinit"&&output.value===1;
        })) {
            var selector=owner.outputs.findIndex(function(output) {
                return output.name==="L:ExtinguisherSelector";
            });
            if(selector>=0) {
                if(this.read("L:ExtinguisherSelector","number")===this.cockpitInitial.extinguisherSelector)
                    this.cockpitInitial.extinguisherSelector=owner.outputs[selector].value;
                else {
                    owner.outputs.splice(selector,1);
                    console.warn("LoVis preserved a fire selector change during cockpit initialization");
                }
            }
        }
        if(this.controlReady) {
            if(this.deferredParkingBrake!==null) {
                var target=this.deferredParkingBrake;
                var actual=owner.get("L:DUCKWORKS_PARKING_BRAKE_SET","number");
                if(!this.parkedForControlRestore(owner.get.bind(owner))||
                    actual!==this.cockpitInitial.parkingBrake) {
                    this.deferredParkingBrake=null;
                    console.warn("LoVis skipped parking brake restore after conditions or knob changed");
                } else if(actual===target||target!==0||!this.meta.parkedLeakEnabled||this.parkedLast!==null) {
                    this.deferredParkingBrake=null;
                    if(actual!==target) {
                        owner.set("L:DUCKWORKS_PARKING_BRAKE_SET","number",target);
                        owner.outputs[owner.outputs.length-1].previous=actual;
                    }
                }
            }
            if(this.deferredChocks!==null) {
                var restraints=owner.get("L:SWITCH_security","number");
                if(!this.parkedForControlRestore(owner.get.bind(owner))||
                    restraints!==this.cockpitInitial.aircraftRestraints) {
                    this.deferredChocks=null;
                    console.warn("LoVis skipped chock restore after conditions or switch changed");
                } else if(this.deferredParkingBrake===null&&
                    (!this.meta.parkedLeakEnabled||this.parkedLast!==null)) {
                    this.deferredChocks=null;
                    owner.set("L:SWITCH_security","number",0);
                    owner.outputs[owner.outputs.length-1].previous=restraints;
                }
            }
            return true;
        }
        this.captureColdLoad();
        if(this.coldLoad===null)return false;
        if(this.coldLoad!==true) {
            console.warn("LoVis skipped cockpit restore: aircraft was not safely parked at load");
            this.controlReady=true;this.gauge.cockpitRestored=true;return false;
        }
        if(this.cockpitPending) {
            if(!this.parkedForControlRestore(owner.get.bind(owner))) {
                var read=owner.get.bind(owner);
                var guard=["MOTION SIMULATION","SIM ON GROUND","BRAKE PARKING INDICATOR",
                    "GENERAL ENG RPM:1","GENERAL ENG RPM:2",
                    "GENERAL ENG COMBUSTION:1","GENERAL ENG COMBUSTION:2",
                    "GENERAL ENG STARTER:1","GENERAL ENG STARTER:2",
                    "GENERAL ENG STARTER ACTIVE:1","GENERAL ENG STARTER ACTIVE:2"].map(function(name) {
                    return read(name,name.indexOf("RPM:")!==-1?"rpm":"bool");
                });
                guard.splice(3,0,Math.round(read("GPS GROUND SPEED","mph")*100)/100);
                error("cockpit_restore_interrupted:"+guard.join(","));
            }
            if(this.cockpitPending.every(function(control) {
                return Math.abs(cockpitValue(owner.get.bind(owner),control)-control.value)<=(control.tolerance||0);
            }))this.cockpitPending=null;
            else {
                this.cockpitWait+=dt;
                if(this.cockpitWait>3)error("cockpit_restore_unconfirmed");
                return false;
            }
        }
        if(this.fuelRestorePending) {
            if(!owner.get("SIM ON GROUND","bool")||!owner.get("BRAKE PARKING INDICATOR","bool")||
                Math.abs(owner.get("GPS GROUND SPEED","mph"))>1||
                owner.get("GENERAL ENG RPM:1","rpm")!==0||owner.get("GENERAL ENG RPM:2","rpm")!==0||
                owner.get("GENERAL ENG STARTER:1","bool")||owner.get("GENERAL ENG STARTER:2","bool")||
                owner.get("GENERAL ENG STARTER ACTIVE:1","bool")||owner.get("GENERAL ENG STARTER ACTIVE:2","bool")||
                owner.get("GENERAL ENG COMBUSTION:1","bool")||owner.get("GENERAL ENG COMBUSTION:2","bool"))
                error("fuel_selector_restore_interrupted");
            this.fuelRestorePending.forEach(function(item) {
                var expected=this.fuelRestorePhase==="prepared"?item.previous:item.position;
                if(owner.get(item.local,"number")!==expected)error("fuel_selector_restore_interrupted");
                if(this.fuelRestorePhase==="prepared"&&
                    owner.get(item.selector,"number")!==item.nativePrevious)
                    error("fuel_selector_restore_interrupted");
            },this);
            var confirmed=this.fuelRestorePending.every(function(item) {
                return item.native.indexOf(owner.get(item.selector,"number"))!==-1;
            });
            if(this.fuelRestorePhase==="prepared") {
                this.fuelRestorePending.forEach(function(item) {
                    owner.set(item.local,"number",item.position);
                });
                this.fuelRestorePending.forEach(function(item) {
                    owner.set(item.event,"number",item.eventValue);
                    owner.outputs[owner.outputs.length-1].previous=item.nativePrevious;
                });
                this.fuelRestorePhase="dispatched";
                return false;
            }
            if(confirmed) {
                this.fuelJournalAction="complete";
            } else {
                this.fuelRestoreWait+=dt;
                if(this.fuelRestoreWait>3)error("fuel_selector_restore_unconfirmed");
            }
            return false;
        }
        if(owner.get("GENERAL ENG COMBUSTION:1","bool")||owner.get("GENERAL ENG COMBUSTION:2","bool")) {
            this.controlReady=true;this.gauge.cockpitRestored=true;return false;
        }
        if(owner.get("SIM ON GROUND","bool")&&owner.get("L:funcinit","bool")) {
            this.controlTimer+=dt;
            if(this.controlTimer>=1.5) {
                if(!this.parkedForControlRestore(owner.get.bind(owner))) {
                    console.warn("LoVis skipped cockpit restore because parked conditions changed");
                    this.controlReady=true;this.gauge.cockpitRestored=true;return false;
                }
                if(!this.cockpitPrepared) {
                    this.cockpitPrepared=true;this.restoreCockpitValves(owner);
                    if(this.cockpitPending)return false;
                }
                var safeFuelRestore=owner.get("BRAKE PARKING INDICATOR","bool")&&
                    Math.abs(owner.get("GPS GROUND SPEED","mph"))<=1&&
                    owner.get("GENERAL ENG RPM:1","rpm")===0&&owner.get("GENERAL ENG RPM:2","rpm")===0&&
                    !owner.get("GENERAL ENG STARTER:1","bool")&&!owner.get("GENERAL ENG STARTER:2","bool")&&
                    !owner.get("GENERAL ENG STARTER ACTIVE:1","bool")&&!owner.get("GENERAL ENG STARTER ACTIVE:2","bool");
                var pending=[],routing=fuelSelectorRouting;
                var fuelSaved=this.meta.fuelSelectorRestoreEnabled===false||this.fuelRecoveryPending?
                    null:this.readFuelSelectors();
                this.gauge.lvarControls.forEach(function(control) {
                    if(control.name!=="L:LeftFuelSelector"&&control.name!=="L:RightFuelSelector")return;
                    var engine=control.name==="L:LeftFuelSelector"?1:2;
                    var saved=this.meta.fuelSelectorRestoreEnabled===false?this.gauge.readStore(control.key):
                        fuelSaved&&fuelSaved[engine===1?"left":"right"];
                    if(saved!==null&&saved!==undefined&&saved!=="") {
                        var value=parseFloat(saved);
                        if(!Number.isFinite(value))error("invalid_legacy_control:"+control.key);
                        if(engine) {
                            if(!safeFuelRestore) {
                                console.error("LoVis skipped unsafe saved fuel selector restoration: "+control.key);
                                return;
                            }
                            value=Number(saved);
                            if((typeof saved==="string"&&saved.trim()==="")||
                                !Number.isInteger(value)||value<0||value>=routing.length)
                                error("invalid_legacy_fuel_selector:"+control.key);
                            if(this.meta.fuelSelectorRestoreEnabled===false) {
                                var selector="FUEL TANK SELECTOR:"+engine;
                                var nativeSelector=owner.get(selector,"number");
                                var nativePosition=routing.findIndex(function(route) {
                                    return route.native.indexOf(nativeSelector)!==-1;
                                });
                                if(nativePosition<0)error("unsupported_native_fuel_selector:"+selector);
                                owner.set(control.name,"number",nativePosition);
                                console.warn("LoVis ignored saved cockpit fuel selector; indication follows native routing: "+control.key);
                                return;
                            }
                            var selector="FUEL TANK SELECTOR:"+engine,route=routing[value];
                            var nativeBefore=owner.get(selector,"number");
                            if(nativeBefore!==this.cockpitInitial["fuelSelectorNative"+engine]) {
                                console.warn("LoVis skipped fuel selector restore after pilot or scenario change: "+selector);
                                return;
                            }
                            var actualPosition=routing.findIndex(function(entry) {
                                return entry.native.indexOf(nativeBefore)!==-1;
                            });
                            if(actualPosition<0)error("unsupported_native_fuel_selector:"+selector);
                            if(owner.get(control.name,"number")!==actualPosition) {
                                console.warn("LoVis skipped fuel selector restore because cockpit and native routing differ: "+selector);
                                return;
                            }
                            if(route.native.indexOf(nativeBefore)===-1) {
                                pending.push({engine:engine,local:control.name,position:value,selector:selector,native:route.native,
                                    previous:owner.get(control.name,"number"),nativePrevious:nativeBefore,
                                    event:engine===1?"K:FUEL_SELECTOR_SET":"K:FUEL_SELECTOR_2_SET",eventValue:route.event});
                            } else owner.set(control.name,"number",value);
                            return;
                        }
                        owner.set(control.name,"number",value);
                    }
                },this);
                if(pending.length) {
                    this.fuelRestorePending=pending;this.fuelRestorePhase="preparing";
                    this.fuelJournalAction="prepare";
                    this.fuelRestoreWait=0;return false;
                }
                this.controlReady=true;this.gauge.cockpitRestored=true;return false;
            }
        }
        return false;
    };
    async function forwardGeneratorExecution(driver,receipt) {
        var authorization=driver.generatorAuthorization;
        function check() {
            var now=Date.now();
            if(api.current!==driver||driver.owner.phase!=="ready")
                error("generator_execution_owner_unavailable");
            if(!authorization||driver.generatorAuthorization!==authorization||
                authorization.generator!==receipt.prepareGenerator||authorization.testId!==receipt.prepareTestId||
                authorization.action!==receipt.testAction)
                error("generator_execution_authorization_unmatched");
            if(!Number.isSafeInteger(receipt.confirmedAt)||!Number.isFinite(now))
                error("generator_execution_clock_invalid");
            if(now-receipt.confirmedAt < -10||now-receipt.confirmedAt>2000)
                error("generator_execution_confirmation_stale");
        }
        check();
        while(driver.owner.pending) {
            await new Promise(function(resolve){setTimeout(resolve,25);});
            check();
        }
        authorization.request.confirm=true;
        var result=await driver.runGeneratorIsolationTest(authorization.request,receipt.confirmedAt);
        await driver.rpc("generator_execute_answer",{probeId:receipt.id,
            probeClient:receipt.incarnation,result:result.status});
    }
    Driver.prototype.register=function() {
        if(this.registration)return this.registration;
        var self=this;
        this.registration=new Promise(function(resolve,reject) {
            var cancel=deadline(self,"commbus_registration_unknown",reject);
            self.listener=root.RegisterViewListener("JS_LISTENER_COMM_BUS",function() {
                Promise.resolve().then(function(){
                    self.listener.on(responseEvent,function(raw) {
                        if(api.current!==self)return;
                        var receipt;
                        try{receipt=typeof raw==="string"?JSON.parse(raw):raw;}
                        catch(error){console.error("LoVis received invalid CommBus JSON",error);return;}
                        if(self instanceof Driver&&receipt&&receipt.version===1&&
                            receipt.operation==="driver_probe"&&receipt.status==="driver_probe"&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&
                            typeof receipt.id==="string"&&typeof receipt.incarnation==="string"&&
                            self.owner.phase==="ready"&&typeof self.prepareGeneratorIsolationTest==="function"&&
                            typeof self.runGeneratorIsolationTest==="function") {
                            self.rpc("driver_probe_answer",{probeId:receipt.id,probeClient:receipt.incarnation,
                                variant:self.gauge.aircraftVariant}).catch(function(error) {
                                console.error("LoVis Driver inspection reply failed",error);
                            });
                        }
                        if(self instanceof LogClient&&self.inspection&&receipt&&receipt.version===1&&
                            receipt.operation==="driver_probe_answer"&&receipt.status==="driver_probe_answered"&&
                            receipt.probeId===self.inspection.id&&receipt.probeClient===self.token&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&
                            typeof receipt.incarnation==="string"&&receipt.incarnation.length>0&&
                            (receipt.probeVariant==="classic"||receipt.probeVariant==="retrofit")) {
                            self.inspection.resolve({title:receipt.title,incarnation:receipt.incarnation,
                                variant:receipt.probeVariant,epoch:receipt.epoch});
                        }
                        if(self instanceof Driver&&receipt&&receipt.version===1&&
                            (receipt.operation==="generator_prepare"||receipt.operation==="generator_recovery_prepare")&&
                            receipt.status===receipt.operation&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&
                            receipt.expectedOwner===self.token&&typeof receipt.id==="string"&&
                            typeof receipt.incarnation==="string") {
                            try {
                                var prepared=self.rememberGeneratorPreparation(generatorPreparation(self,receipt.prepareGenerator,
                                    receipt.operation==="generator_recovery_prepare"?receipt.prepareTestId:undefined));
                                self.rpc("generator_prepare_answer",{probeId:receipt.id,probeClient:receipt.incarnation,
                                    generator:prepared.generator,testId:prepared.testId}).catch(function(error) {
                                    console.error("LoVis generator preparation reply failed",error);
                                });
                            } catch(error) {
                                console.error("LoVis generator preparation refused",error);
                            }
                        }
                        if(self instanceof Driver&&receipt&&receipt.version===1&&
                            receipt.operation==="generator_execute"&&receipt.status==="generator_execute"&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&
                            receipt.expectedOwner===self.token&&typeof receipt.id==="string"&&
                            typeof receipt.incarnation==="string") {
                            forwardGeneratorExecution(self,receipt).catch(function(error) {
                                console.error("LoVis generator execution unknown or refused",error);
                            });
                        }
                        if(self instanceof LogClient&&self.execution&&receipt&&receipt.version===1&&
                            receipt.operation==="generator_execute_answer"&&receipt.status==="generator_execute_answered"&&
                            receipt.probeId===self.execution.id&&receipt.probeClient===self.token&&
                            receipt.title===self.execution.identity.title&&receipt.epoch===self.execution.identity.epoch&&
                            receipt.incarnation===self.execution.identity.incarnation&&
                            (receipt.probeVariant==="test_demand_saved"||receipt.probeVariant==="test_demand_cleared"||
                                receipt.probeVariant==="test_demand_already_clear")) {
                            self.execution.resolve(receipt.probeVariant);
                        }
                        if(self instanceof LogClient&&self.preparation&&receipt&&receipt.version===1&&
                            receipt.operation==="generator_prepare_answer"&&receipt.status==="generator_prepare_answered"&&
                            receipt.probeId===self.preparation.id&&receipt.probeClient===self.token&&
                            receipt.title===self.preparation.identity.title&&receipt.epoch===self.preparation.identity.epoch&&
                            receipt.incarnation===self.preparation.identity.incarnation&&
                            receipt.prepareGenerator===self.preparation.generator&&
                            typeof receipt.prepareTestId==="string"&&/^[a-f0-9]{32}$/.test(receipt.prepareTestId)&&
                            !/^0{32}$/.test(receipt.prepareTestId)) {
                            self.preparation.resolve({title:receipt.title,incarnation:receipt.incarnation,
                                generator:receipt.prepareGenerator,testId:receipt.prepareTestId,
                                action:self.preparation.testId===undefined?"apply":"recover",confirm:false});
                        }
                        if(receipt&&receipt.version===1&&receipt.operation==="lifecycle_reset"&&
                            receipt.status==="invalidated"&&receipt.incarnation===self.token&&
                            Number.isInteger(receipt.epoch)&&receipt.epoch>self.epoch&&
                            self.owner.phase&&self.owner.phase!=="stopped") {
                            self.restart=true;return;
                        }
                        if(self instanceof Driver&&receipt&&receipt.version===1&&
                            receipt.operation==="parked_recover"&&receipt.status==="parked_recovered_resume"&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&
                            receipt.savedOwner===self.token&&self.owner.phase==="fenced"&&
                            self.firstFailure==="parked_fuel_baseline_changed") {
                            self.restart=true;self.mode="open";self.initial=null;
                        }
                        if(self instanceof Driver&&receipt&&receipt.version===1&&
                            receipt.operation==="initialize_record"&&receipt.status==="record_initialized"&&
                            receipt.title===self.owner.title&&receipt.epoch===self.epoch&&self.starting)
                            self.recordInitializedDuringStart=true;
                        var pending=receipt&&self.pending[receipt.id];
                        if(!pending) {
                            if(receipt&&receipt.version===1&&receipt.operation==="initialize_record"&&
                                receipt.status==="record_initialized"&&receipt.title===self.owner.title&&
                                receipt.epoch===self.epoch&&self.owner.phase==="fenced"&&
                                self.lastReceipt&&self.lastReceipt.status==="storage_or_context_failed") {
                                self.restart=true;self.mode="open";self.initial=null;
                            }
                            return;
                        }
                        delete self.pending[receipt.id];pending.cancel();pending.resolve(receipt);
                    });
                    cancel();resolve();
                }).catch(function(error){cancel();reject(error);});
            });
        });
        return this.registration;
    };
    Driver.prototype.rpc=async function(operation,body,requestId) {
        await this.register();
        if(api.current!==this)error("gauge_instance_replaced");
        var self=this,id=requestId||this.token+"-"+(++this.requestCount);
        var packet={version:1,id:id,title:this.owner.title,incarnation:this.token,
            epoch:this.epoch,operation:operation,body:body};
        var receipt=await new Promise(function(resolve,reject) {
            var pending={resolve:resolve,cancel:null};
            self.pending[id]=pending;
            pending.cancel=deadline(self,"commbus_reply_unknown_no_retry",function(error){
                if(self.pending[id]===pending){delete self.pending[id];reject(error);}
            });
            function rejected(reason) {
                var pending=self.pending[id];
                if(pending){delete self.pending[id];pending.cancel();reject(reason);}
            }
            try {
                var dispatched=root.Coherent.call("COMM_BUS_WASM_CALLBACK",requestEvent,JSON.stringify(packet));
                if(dispatched&&typeof dispatched.then==="function")
                    dispatched.then(function(){},function(){rejected(new Error("commbus_dispatch_unknown"));});
            }catch(error){rejected(error);}
        });
        this.lastReceipt=receipt;
        if(!receipt||receipt.version!==1||receipt.id!==id||receipt.title!==packet.title||
            receipt.incarnation!==this.token||receipt.operation!==operation||
            !Number.isInteger(receipt.epoch)||receipt.epoch<1)error("invalid_owner_response");
        if(operation!=="hello"&&operation!=="log_read"&&receipt.epoch!==this.epoch) {
            this.restart=true;error("sdk_lifecycle_changed");
        }
        if(operation==="hello"||operation==="log_read")this.epoch=receipt.epoch;
        var expected={hello:"hello",open:"opened",create:"opened",project:"projected",begin:"frame_ready",
            publish:"published",generator_test_publish:"published",generator_recovery_publish:"published",
            commit:"committed",generator_test_journal_prepare:"committed",close:"closed",log_read:"log_read",
            shimmy_release:"shimmy_released",
            tire_release:"tires_released",
            driver_probe:"driver_probe",driver_probe_answer:"driver_probe_answered",
            generator_prepare:"generator_prepare",generator_prepare_answer:"generator_prepare_answered",
            generator_recovery_prepare:"generator_recovery_prepare",generator_execute:"generator_execute",
            generator_execute_answer:"generator_execute_answered",
            generator_clock_probe:"generator_clock_ready",
            checkpoint_read:"checkpoint_read",journal_review:"journal_review",
            fuel_journal_review:"fuel_journal_review",fuel_journal_recover:"fuel_journal_recovered",
            fuel_legacy_recover:"fuel_legacy_recovered",
            parked_check:"parked_clear",parked_commit:"parked_committed",
            parked_review:"parked_review",parked_recover:"parked_recovered",
            fuel_restore_check:"fuel_restore_clear",fuel_restore_prepare:"fuel_restore_prepared",
            fuel_restore_rearm:"fuel_restore_rearmed",
            fuel_restore_complete:"fuel_restore_completed",
            parking_return:"parking_dispatched",
            clear_request:"clear_requested",pilot_squawk_request:"pilot_squawk_queued",
            initialize_record:"record_initialized"}[operation];
        if(operation==="log_read"&&receipt.status==="log_unavailable")return receipt;
        if(operation==="record_probe"&&["record_missing","record_exists"].indexOf(receipt.status)!==-1)return receipt;
        if(operation==="record_probe"&&receipt.status==="record_probe_unavailable") {
            var detail=Number.isInteger(receipt.code)?" code="+receipt.code:"";
            if(typeof receipt.ioFile==="string"&&typeof receipt.ioOperation==="string"&&
                Number.isInteger(receipt.ioErrno))
                detail+=" "+receipt.ioFile+" "+receipt.ioOperation+" errno="+receipt.ioErrno;
            error("record_probe_unavailable"+detail);
        }
        if(operation==="fuel_journal_review"&&receipt.status==="fuel_journal_absent")return receipt;
        if(operation==="fuel_restore_check"&&receipt.status==="fuel_restore_recovery_pending")return receipt;
        if(operation==="parked_commit"&&receipt.status==="parked_conditions_changed")return receipt;
        if(operation==="parked_recover"&&receipt.status==="parked_recovered_resume")return receipt;
        if(operation==="checkpoint_read"&&receipt.status==="checkpoint_read_busy"&&this instanceof LogClient)
            return receipt;
        if(receipt.status!==expected) {
            if(receipt.status==="invalid_cockpit_control_restore"&&body&&Array.isArray(body.outputs))
                console.error("LoVis rejected cockpit restore outputs: "+JSON.stringify(body.outputs.filter(function(output) {
                    return output.name.indexOf("L:")!==0||
                        Object.prototype.hasOwnProperty.call(output,"previous");
                })));
            error(receipt.status||"missing_operation_status");
        }
        return receipt;
    };
    Driver.prototype.start=async function(mode,initial) {
        this.starting=true;
        try {
            this.captureColdLoad();
            await root.SimVar.SetSimVarValue("L:Lovis_Persistence_Stop_Reason","number",0);
            this.token=secureId();
            var title=root.SimVar.GetSimVarValue("TITLE","string");
            var mapping=root.LovisAircraftIdentity20261204.resolve(this.programs.metadata,title);
            if(!mapping)error("unsupported_aircraft_title");
            if(mapping.airframe!=="C-47"&&mapping.airframe!=="DC-3")error("unsupported_airframe_configuration");
            this.gauge.aircraftVariant=mapping.variant.toLowerCase();
            this.gauge.airframe=mapping.airframe;
            this.gauge.preflightSigned=false;
            this.gauge.extendedAirborne=false;
            this.gauge.previousFuelQuantities=null;
            this.scheduler=new root.LovisAutomaticOwnerRpn20261122.Scheduler(
                this.programs.variants[mapping.variant.toLowerCase()].programs);
            await this.owner.start({enable:true,confirmSingleWriter:true,confirmProjection:true,
                title:title,incarnation:this.token,mode:mode,initial:initial},this.gauge);
            this.gauge.isLoaded=true;this.failure="";this.queue=0;
        }catch(error){
            if(this.owner.phase!=="fenced")this.owner.fence(error);
        }finally{
            this.starting=false;
            if(this.recordInitializedDuringStart&&this.owner.phase==="fenced"&&
                this.lastReceipt&&this.lastReceipt.status==="storage_or_context_failed") {
                this.restart=true;this.mode="open";this.initial=null;
            }
            this.recordInitializedDuringStart=false;
        }
    };
    Driver.prototype.pump=function(dt) {
        if(api.current!==this||this.starting)return;
        if(this.restart&&!this.owner.pending) {
            this.restart=false;this.time=0;this.makeOwner();this.controlReady=false;this.controlTimer=0;this.queue=0;
            this.fuelRestorePending=null;this.fuelJournalAction=null;this.fuelRestoreWait=0;
            this.deferredParkingBrake=null;
            this.deferredChocks=null;
            this.fuelRecoveryPending=false;this.fuelRecoveryPositions=null;
            // An in-place SDK reset is not proof of a new cold aircraft load.
            this.coldLoad=false;this.cockpitInitial=null;this.cockpitPrepared=false;
            this.publishRestoreDiagnostics();
            this.cockpitPending=null;this.cockpitWait=0;
            this.gauge.wasAirborne=false;this.gauge.enginesWereRunning=false;this.gauge.currentLegHrs=0;
            this.gauge.lastCht1=null;this.gauge.lastCht2=null;
        }
        if(this.owner.phase==="disabled") {
            try {
                this.captureColdLoad();
                if(this.read("SIM ON GROUND","bool")!==1||this.read("BRAKE PARKING INDICATOR","bool")!==1||
                    this.read("GENERAL ENG RPM:1","rpm")!==0||this.read("GENERAL ENG RPM:2","rpm")!==0)return;
            }catch(error){this.owner.fence(error);return;}
            this.start(this.mode,this.initial);return;
        }
        if(this.owner.phase!=="ready")return;
        if(!Number.isFinite(dt)||dt<=0) {
            this.owner.fence(new Error("gauge_frame_backlog_invalid"));return;
        }
        // Loading-time gauge deltas precede ownership; first establish the native clock without wear.
        var anchoring=this.owner.sequence===0;
        if(!anchoring)this.queue+=dt;
        if(!anchoring&&!Number.isFinite(this.queue)) {
            this.owner.fence(new Error("gauge_frame_backlog_invalid"));return;
        }
        if(this.owner.pending)return;
        var elapsed=anchoring?0:Math.min(2,this.queue);
        this.queue=anchoring?0:this.queue-elapsed;var self=this;
        this.owner.frame(elapsed).then(function(frame){
            if(frame.wearDue&&!self.restart) {
                try {
                    if(self.deferredParkingBrake===null&&self.deferredChocks===null)self.saveCockpitValves();
                    if(self.meta.fuelSelectorRestoreEnabled!==false) {
                        var positions=self.saveFuelSelectors();
                        if(self.fuelRecoveryPending&&positions&&self.parkedForControlRestore(self.read.bind(self))) {
                            self.fuelRecoveryPositions=positions;self.fuelJournalAction="rearm";
                        }
                    }
                }catch(error){self.owner.fence(error);}
            }
        },function(){});
    };
    api.attach=function(gauge) {
        if(api.current&&api.current.owner.phase!=="stopped")
            api.current.owner.fence(new Error("gauge_instance_replaced"));
        var driver=new Driver(gauge,root.LovisAutomaticOwnerPrograms20261122);
        api.current=driver;return driver;
    };
    api.readSimVar=function(name,unit) {
        var metadata=api.current&&api.current.meta;
        if(!metadata) {
            var programs=root.LovisAutomaticOwnerPrograms20261122;
            metadata=programs&&programs.metadata||root.LovisAutomaticOwnerMetadata20261122;
        }
        return nativeRead(name,unit,metadata);
    };
    api.Driver=Driver;
    function LogClient() {
        this.token=secureId();
        this.owner={title:""};this.epoch=0;this.requestCount=0;this.pending={};
        this.registration=null;this.listener=null;this.lastReceipt=null;
    }
    LogClient.prototype.register=Driver.prototype.register;
    LogClient.prototype.rpc=Driver.prototype.rpc;
    LogClient.prototype.read=async function() {
        this.owner.title=root.SimVar.GetSimVarValue("TITLE","string");
        var receipt=await this.rpc("log_read",{});
        if(root.SimVar.GetSimVarValue("TITLE","string")!==receipt.title)error("aircraft_changed_during_log_read");
        if(receipt.status==="log_read"&&(!receipt.state||!Array.isArray(receipt.state.log)||
            receipt.state.log.length>250||!receipt.state.log.every(function(entry){return typeof entry==="string";})||
            !Number.isSafeInteger(receipt.sequence)||typeof receipt.clearAppliedId!=="string"||
            typeof receipt.clearRejectedId!=="string"))
            error("invalid_log_record");
        return receipt;
    };
    LogClient.prototype.probeRecord=async function() {
        var title=this.owner.title,epoch=this.epoch;
        var receipt=await this.rpc("record_probe",{});
        if(root.SimVar.GetSimVarValue("TITLE","string")!==title||receipt.title!==title||receipt.epoch!==epoch)
            error("record_probe_identity_changed");
        return receipt;
    };
    LogClient.prototype.readCheckpoint=async function(identity) {
        if(!identity||typeof identity.title!=="string"||typeof identity.incarnation!=="string"||
            !Number.isInteger(identity.epoch)||this.owner.title!==identity.title||this.epoch!==identity.epoch)
            error("invalid_checkpoint_read_identity");
        var receipt;
        for(var attempt=0;attempt<3;++attempt) {
            receipt=await this.rpc("checkpoint_read",{});
            if(receipt.status!=="checkpoint_read_busy")break;
            if(attempt===2)error("checkpoint_read_busy");
            await new Promise(function(resolve){setTimeout(resolve,50);});
            if(root.SimVar.GetSimVarValue("TITLE","string")!==identity.title||
                this.owner.title!==identity.title||this.epoch!==identity.epoch)
                error("invalid_checkpoint_read_identity");
        }
        if(root.SimVar.GetSimVarValue("TITLE","string")!==identity.title||
            receipt.title!==identity.title||receipt.epoch!==identity.epoch||
            receipt.savedOwner!==identity.incarnation||
            !Number.isSafeInteger(receipt.savedRevision)||receipt.savedRevision<1||
            !Number.isSafeInteger(receipt.sequence)||receipt.sequence<0||
            typeof receipt.savedChecksum!=="string"||!/^[a-f0-9]{16}$/.test(receipt.savedChecksum))
            error("invalid_checkpoint_read_receipt");
        return receipt;
    };
    LogClient.prototype.reviewSavedJournal=async function() {
        var record=await this.read(),title=record.title,epoch=record.epoch;
        var receipt=await this.rpc("journal_review",{});
        if(root.SimVar.GetSimVarValue("TITLE","string")!==title||receipt.title!==title||
            receipt.epoch!==epoch||!Number.isSafeInteger(receipt.savedRevision)||receipt.savedRevision<1||
            typeof receipt.savedChecksum!=="string"||!/^[a-f0-9]{16}$/.test(receipt.savedChecksum))
            error("invalid_journal_review_receipt");
        return receipt;
    };
    LogClient.prototype.reviewFuelJournal=async function() {
        var current=await this.read(),title=current.title,epoch=current.epoch;
        var receipt=await this.rpc("fuel_journal_review",{});
        if(root.SimVar.GetSimVarValue("TITLE","string")!==title||receipt.title!==title||receipt.epoch!==epoch)
            error("fuel_journal_identity_changed");
        if(receipt.status==="fuel_journal_absent")return receipt;
        if(!Number.isSafeInteger(receipt.savedRevision)||receipt.savedRevision<1||
            typeof receipt.savedChecksum!=="string"||!/^[a-f0-9]{16}$/.test(receipt.savedChecksum)||
            !receipt.state||!Array.isArray(receipt.state.values)||!Array.isArray(receipt.state.controls)||
            !Array.isArray(receipt.state.log))error("invalid_fuel_journal_review");
        return receipt;
    };
    LogClient.prototype.reviewParkedLeak=async function() {
        var current=await this.read(),receipt=await this.rpc("parked_review",{});
        var programs=root.LovisAutomaticOwnerPrograms20261122;
        var metadata=programs&&programs.metadata||root.LovisAutomaticOwnerMetadata20261122;
        if(receipt.title!==current.title||receipt.epoch!==current.epoch||
            root.SimVar.GetSimVarValue("TITLE","string")!==current.title||
            !Number.isSafeInteger(receipt.savedRevision)||receipt.savedRevision<1||
            !receipt.state||!Array.isArray(receipt.state.values)||
            !metadata||!Array.isArray(metadata.fields)||receipt.state.values.length!==metadata.fields.length||
            !receipt.state.values.every(Number.isFinite)||
            typeof receipt.savedChecksum!=="string"||!/^[a-f0-9]{16}$/.test(receipt.savedChecksum))
            error("invalid_parked_review");
        return receipt;
    };
    LogClient.prototype.recoverParkedLeak=async function(review,fuel) {
        if(!review||review.status!=="parked_review"||review.title!==this.owner.title||
            review.epoch!==this.epoch||root.SimVar.GetSimVarValue("TITLE","string")!==review.title||
            !Array.isArray(fuel)||fuel.length!==4||!fuel.every(function(value){return Number.isFinite(value)&&value>=0;}))
            error("invalid_parked_recovery");
        return this.rpc("parked_recover",{confirm:true,revision:review.savedRevision,
            checksum:review.savedChecksum,fuel:fuel});
    };
    LogClient.prototype.recoverFuelJournal=async function(review,left,right) {
        if(!review||review.status!=="fuel_journal_review"||!review.state||review.state.values[0]!==1||
            review.title!==this.owner.title||review.epoch!==this.epoch||
            root.SimVar.GetSimVarValue("TITLE","string")!==review.title||
            !Number.isFinite(left)||!Number.isFinite(right))error("invalid_fuel_journal_recovery");
        return this.rpc("fuel_journal_recover",{confirm:true,revision:review.savedRevision,
            checksum:review.savedChecksum,left:left,right:right});
    };
    LogClient.prototype.recoverLegacyFuel=async function(review,left,right) {
        if(!review||review.status!=="journal_review"||!review.state||
            !Array.isArray(review.state.log)||
            !review.state.log.some(function(entry){return entry.indexOf("LOVIS_FUEL_RESTORE:")===0;})||
            review.title!==this.owner.title||review.epoch!==this.epoch||
            root.SimVar.GetSimVarValue("TITLE","string")!==review.title||
            !Number.isFinite(left)||!Number.isFinite(right))error("invalid_legacy_fuel_recovery");
        return this.rpc("fuel_legacy_recover",{confirm:true,revision:review.savedRevision,
            checksum:review.savedChecksum,left:left,right:right});
    };
    LogClient.prototype.checkGeneratorClock=async function(identity) {
        if(!identity||identity.variant!=="classic"||this.owner.title!==identity.title||
            this.epoch!==identity.epoch)error("invalid_generator_clock_identity");
        var confirmedAt=Date.now();
        if(!Number.isSafeInteger(confirmedAt)||confirmedAt<0)error("generator_test_clock_unavailable");
        var result=await this.rpc("generator_clock_probe",{confirmedAt:confirmedAt,ownerIncarnation:identity.incarnation});
        if(result.title!==identity.title||result.epoch!==identity.epoch||
            root.SimVar.GetSimVarValue("TITLE","string")!==identity.title)
            error("generator_clock_identity_changed");
        return result;
    };
    LogClient.prototype.inspectDriver=async function() {
        if(this.inspectionBusy)error("driver_inspection_pending");
        this.inspectionBusy=true;
        var timer;
        try {
            var record=await this.read();
            if(record.status!=="log_read")error("owner_unavailable");
            var self=this,id=this.token+"-probe-"+secureId();
            var answer=new Promise(function(resolve,reject) {
                self.inspection={id:id,resolve:resolve};
                timer=setTimeout(function(){reject(new Error("driver_inspection_unknown_no_retry"));},8000);
            });
            var results=await Promise.all([this.rpc("driver_probe",{},id),answer]);
            if(root.SimVar.GetSimVarValue("TITLE","string")!==results[1].title)
                error("aircraft_changed_during_driver_inspection");
            return results[1];
        } finally {
            clearTimeout(timer);this.inspection=null;this.inspectionBusy=false;
        }
    };
    LogClient.prototype.prepareGeneratorTest=async function(generator,identity,testId) {
        if(this.preparationBusy)error("generator_preparation_pending");
        if((generator!==1&&generator!==2)||!identity||identity.variant!=="classic"||
            typeof identity.title!=="string"||typeof identity.incarnation!=="string"||
            !identity.incarnation||!Number.isInteger(identity.epoch)||
            (testId!==undefined&&(typeof testId!=="string"||!/^[a-f0-9]{32}$/.test(testId)||/^0{32}$/.test(testId))))
            error("invalid_generator_preparation_identity");
        this.preparationBusy=true;
        var timer;
        try {
            var record=await this.read();
            if(record.status!=="log_read"||record.title!==identity.title||record.epoch!==identity.epoch)
                error("generator_preparation_identity_changed");
            var self=this,id=this.token+"-prepare-"+secureId();
            var answer=new Promise(function(resolve,reject) {
                self.preparation={id:id,identity:identity,generator:generator,testId:testId,resolve:resolve};
                timer=setTimeout(function(){reject(new Error("generator_preparation_unknown_no_retry"));},8000);
            });
            var body={generator:generator,ownerIncarnation:identity.incarnation};
            if(testId!==undefined)body.testId=testId;
            var results=await Promise.all([this.rpc(testId===undefined?"generator_prepare":"generator_recovery_prepare",
                body,id),answer]);
            if(testId!==undefined&&results[1].testId!==testId)error("generator_recovery_preparation_mismatch");
            if(root.SimVar.GetSimVarValue("TITLE","string")!==results[1].title)
                error("aircraft_changed_during_generator_preparation");
            return results[1];
        } finally {
            clearTimeout(timer);this.preparation=null;this.preparationBusy=false;
        }
    };
    LogClient.prototype.executeGeneratorTest=async function(request,identity) {
        if(this.executionBusy)error("generator_execution_pending");
        if(!request||request.confirm!==true||!identity||identity.variant!=="classic"||
            request.title!==identity.title||request.incarnation!==identity.incarnation||
            (request.generator!==1&&request.generator!==2)||(request.action!=="apply"&&request.action!=="recover")||
            typeof request.testId!=="string"||!/^[a-f0-9]{32}$/.test(request.testId)||/^0{32}$/.test(request.testId)||
            this.owner.title!==identity.title||this.epoch!==identity.epoch)
            error("invalid_generator_execution_authorization");
        this.executionBusy=true;
        var timer;
        try {
            var self=this,id=this.token+"-execute-"+secureId(),confirmedAt=Date.now();
            if(!Number.isSafeInteger(confirmedAt)||confirmedAt<0)error("generator_test_clock_unavailable");
            var answer=new Promise(function(resolve,reject) {
                self.execution={id:id,identity:identity,resolve:resolve};
                timer=setTimeout(function(){reject(new Error("generator_execution_unknown_no_retry"));},8000);
            });
            var results=await Promise.all([this.rpc("generator_execute",{
                generator:request.generator,ownerIncarnation:identity.incarnation,testId:request.testId,
                action:request.action,confirm:true,confirmedAt:confirmedAt},id),answer]);
            if(root.SimVar.GetSimVarValue("TITLE","string")!==identity.title||
                (request.action==="apply"?results[1]!=="test_demand_saved":
                    results[1]!=="test_demand_cleared"&&results[1]!=="test_demand_already_clear"))
                error("generator_execution_receipt_mismatch");
            return results[1];
        } finally {
            clearTimeout(timer);this.execution=null;this.executionBusy=false;
        }
    };
    LogClient.prototype.clear=async function() {
        var receipt=await this.read();
        if(receipt.status!=="log_read")error("log_unavailable");
        return this.rpc("clear_request",{expectedLog:receipt.state.log});
    };
    LogClient.prototype.requestPilotSquawk=async function(action,report,system,symptom,remarks) {
        var receipt=await this.read();
        if(receipt.status!=="log_read")error("log_unavailable");
        return this.rpc("pilot_squawk_request",{action:action,report:report,system:system,symptom:symptom,remarks:remarks});
    };
    LogClient.prototype.newPilotReportId=secureId;
    LogClient.prototype.initialize=async function(preset) {
        var receipt=await this.read();
        if(receipt.status!=="log_unavailable")error("existing_owner_initialization_refused");
        if((await this.probeRecord()).status!=="record_missing")error("existing_record_initialization_refused");
        if(preset!==undefined&&(!Number.isInteger(preset)||preset<1||preset>3))
            error("invalid_initial_preset");
        var body={confirmNewAircraft:true};
        if(preset!==undefined)body.preset=preset;
        return this.rpc("initialize_record",body);
    };
    api.createLogClient=function() {
        if(api.current instanceof LogClient)return api.current;
        var client=new LogClient();api.current=client;return client;
    };
    if(typeof module!=="undefined"&&module.exports)module.exports=api;
    else root.LovisAutomaticOwnerBrowser20261122=api;
})(typeof window!=="undefined"?window:globalThis);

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
