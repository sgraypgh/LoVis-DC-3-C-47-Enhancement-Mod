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
            return Math.min(10000, value + 0.5 * humidity / 100 * headspaceHours);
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
            const allowFuelReconcile = initialized === 1 && observed.allowFuelReconcile === true;
            if (!Array.isArray(observed.tanks) || observed.tanks.length !== 4 ||
                !observed.tanks.every(amount => Number.isFinite(amount) && amount >= 0) ||
                (initialized === 1 && !allowFuelReconcile &&
                    tanks.some((amount, i) => Math.abs(observed.tanks[i] - amount) > 0.001)))
                throw new Error("parked_fuel_baseline_changed");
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
                // Native quantities can differ by sub-milliliter rounding after a write.
                state.tanks = allowFuelReconcile ? tanks : observed.tanks.slice();
            }
        }
        const advanced = advanceParked(state, nowMs, observed.pansInstalled);
        if (initialized === 1 && observed.allowFuelReconcile === true &&
            advanced.tanks.some((amount, i) => amount > observed.tanks[i]))
            throw new Error("parked_fuel_reconciliation_would_increase");
        // Validate the new interval's inputs before publishing its snapshot.
        waterAccumulation(observed.selectors, advanced.tanks, observed.capacities, observed.temperature,
            observed.humidity, 0, advanced.water, advanced.strainers, observed.nacelleRates);
        set("Parked_Initialized", 1); set("Parked_Accounted_Ms", nowMs);
        set("Parked_Pans_Installed", observed.pansInstalled ? 1 : 0);
        for (let i = 0; i < 2; i++) {
            const n = i + 1;
            set("Parked_Shutdown" + n + "_Ms", advanced.shutdown[i]);
            set("Eng" + n + "_Oil_Gal", advanced.oil[i]);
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
