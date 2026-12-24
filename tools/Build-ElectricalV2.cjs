"use strict";

const fs = require("node:fs");
const path = require("node:path");

function fields(value) {
    const result = new Map();
    for (const part of value.split("#")) {
        const separator = part.indexOf(":");
        if (separator < 0) throw new Error(`Malformed electrical field: ${part}`);
        const key = part.slice(0, separator).trim().toLowerCase();
        if (result.has(key)) throw new Error(`Duplicate electrical field: ${key}`);
        result.set(key, part.slice(separator + 1).trim());
    }
    return result;
}

function parseLegacy(text) {
    let section = "";
    const buses = new Map(), batteries = new Map(), alternators = new Map(), circuits = [];
    let externalPower = null;

    for (const raw of text.split(/\r?\n/)) {
        const line = raw.split(";")[0].trim();
        const header = /^\[([^\]]+)\]$/.exec(line);
        if (header) {
            section = header[1].toUpperCase();
            continue;
        }
        if (section !== "ELECTRICAL") continue;

        let match = /^bus\.(\d+)\s*=\s*(.+)$/i.exec(line);
        if (match) {
            const values = fields(match[2]);
            buses.set(Number(match[1]), {
                name: values.get("name"),
                connection: values.get("connections")
            });
            continue;
        }

        match = /^battery\.(\d+)\s*=\s*(.+)$/i.exec(line);
        if (match) {
            const values = fields(match[2]);
            batteries.set(Number(match[1]), {
                name: values.get("name"),
                capacity: Number(values.get("capacity"))
            });
            continue;
        }

        match = /^externalpower\.(\d+)\s*=\s*(.+)$/i.exec(line);
        if (match) {
            const values = fields(match[2]);
            externalPower = {
                voltage: Number(values.get("ratedvoltage")),
                load: Number(values.get("load"))
            };
            continue;
        }

        match = /^alternator\.(\d+)\s*=\s*(.+)$/i.exec(line);
        if (match) {
            const values = fields(match[2]);
            alternators.set(Number(match[1]), {
                name: values.get("name"),
                bus: Number((/^bus\.(\d+)$/i.exec(values.get("connections")) || [])[1]),
                engine: Number(values.get("ieng")) + 1,
                voltage: Number(values.get("ratedvoltage"))
            });
            continue;
        }

        match = /^circuit\.(\d+)\s*=\s*(.+)$/i.exec(line);
        if (!match) continue;
        const values = fields(match[2]);
        const type = /^(CIRCUIT_[A-Z0-9_]+)(?::\d+)?$/i.exec(values.get("type"));
        const bus = /^bus\.(\d+)$/i.exec(values.get("connections"));
        const power = values.get("power").split(",").map(value => Number(value.trim()));
        if (!type || !bus || !values.get("name") || power.length !== 3 ||
            power.some(value => !Number.isFinite(value) || value <= 0) || power[0] > power[1]) {
            throw new Error(`Unsupported legacy circuit ${match[1]}`);
        }
        circuits.push({
            id: Number(match[1]),
            type: type[1].toUpperCase(),
            bus: Number(bus[1]),
            name: values.get("name"),
            minimumPower: power[0],
            maximumPower: power[1],
            minimumVoltage: power[2]
        });
    }

    if (buses.size !== 6 || batteries.size !== 2 || alternators.size !== 2 ||
        !externalPower || !Number.isFinite(externalPower.voltage) ||
        !Number.isFinite(externalPower.load) || externalPower.load <= 0 ||
        circuits.length !== 56 ||
        circuits.some((circuit, index) => circuit.id !== index + 1)) {
        throw new Error("Expected the complete six-bus, two-battery, two-generator, 56-circuit v1 network");
    }
    for (const [index, battery] of batteries) {
        if (!battery.name || !Number.isFinite(battery.capacity) || battery.capacity <= 0) {
            throw new Error(`Invalid legacy battery ${index}`);
        }
    }
    for (const [index, alternator] of alternators) {
        if (!alternator.name || !Number.isFinite(alternator.bus) ||
            !Number.isFinite(alternator.engine) || !Number.isFinite(alternator.voltage)) {
            throw new Error(`Invalid legacy alternator ${index}`);
        }
    }
    return { buses, batteries, alternators, externalPower, circuits };
}

function uniqueCircuitNames(circuits) {
    const counts = new Map();
    for (const circuit of circuits) {
        const key = circuit.name.toLowerCase();
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    const used = new Set();
    return circuits.map(circuit => {
        const name = counts.get(circuit.name.toLowerCase()) > 1
            ? `${circuit.name}_${circuit.id}` : circuit.name;
        if (!/^[A-Za-z0-9_]+$/.test(name) || used.has(name.toLowerCase())) {
            throw new Error(`Invalid or duplicate v2 circuit name: ${name}`);
        }
        used.add(name.toLowerCase());
        return { ...circuit, v2Name: name };
    });
}

function minimumVoltage(circuit) {
    if (circuit.type === "CIRCUIT_STARTER") return 15.5;
    if (["CIRCUIT_FUEL_PUMP", "CIRCUIT_FUEL_TRANSFER_PUMP", "CIRCUIT_PITOT_HEAT"].includes(circuit.type)) return 14.5;
    if (circuit.type.startsWith("CIRCUIT_LIGHT_")) return 6;
    if ([28, 31, 32, 33, 34, 35, 36, 37, 38, 41, 42].includes(circuit.id)) return 18.5;
    return Math.min(circuit.minimumVoltage, 15.5);
}

function buildElectricalSection(text) {
    const legacy = parseLegacy(text);
    const circuits = uniqueCircuitNames(legacy.circuits);
    const buses = Array.from(legacy.buses, ([index, bus]) => ({
        index,
        name: bus.name
    }));
    if (buses.some(bus => !bus.name || !/^[A-Za-z0-9_]+$/.test(bus.name))) {
        throw new Error("Legacy bus names must be present and valid for v2");
    }
    const busNames = new Map(buses.map(bus => [bus.index, bus.name]));
    const leftGenerator = legacy.alternators.get(1);
    const rightGenerator = legacy.alternators.get(2);
    const leftEngineBus = busNames.get(leftGenerator.bus);
    const rightEngineBus = busNames.get(rightGenerator.bus);
    const mainBus = busNames.get(1);
    if (!leftEngineBus || !rightEngineBus || !mainBus ||
        leftGenerator.engine !== 1 || rightGenerator.engine !== 2) {
        throw new Error("Legacy generator-to-bus mapping is incomplete");
    }

    const lines = [
        "[ELECTRICAL]",
        "Major=2",
        "Minor=0",
        "; Native v2 loads replace the legacy network; no separate JavaScript load sum is used.",
        "; Battery sag is calculated by the v2 lead-acid cell model using the 24 V, 88.8 Ah ship battery.",
        "; Ship battery charge limits use the browser-derived taper table as provisional C-rate inputs.",
        "; Starter cutoff is 15.5 V, fuel-pump cutoff 14.5 V, radio cutoff 18.5 V, and light cutoff 6 V.",
        "; Generator voltage reaches 28 V at 1200 RPM; each generator is provisionally rated at 100 A.",
        "; External ground power is provisionally rated at 400 A from the browser's 300-500 A range.",
        "; Starter load follows engine RPM: provisional 300 A inrush, falling to 175 A sustained cranking.",
        "; Generator feeder breakers use the provisional IEC_Einv curve at 100 A; this is not a verified installed breaker or exact 6752-100 curve.",
        "; Native generator-amp readings are uncalibrated simulator source telemetry, not aircraft output measurements.",
        "; Provisional starter auxiliary loads: 200 A inrush, 90 A spin-up and 20 A mesh at 28 V.",
        "; Auxiliary loads end when the corresponding native starter engages, to avoid double-counting.",
        ...buses.map(bus => `bus.${bus.index}=Name:${bus.name}`),
        "",
        "supplier.1=Name:Ship_Battery_Supplier#SType:Battery#BatteryType:LeadAcid",
        `consumer.1=Name:Ship_Battery_Consumer#CType:Battery#Capacity:${legacy.batteries.get(1).capacity}#Voltage:24#Wattage:10000#ChargeCRate:[curve.Ship_Charge_CRate([data.simvar(ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:'Main_Battery'_n, percent)])]`,
        "battery.1=Name:Main_Battery#SupplierCfg:Ship_Battery_Supplier#ConsumerCfg:Ship_Battery_Consumer",
        "supplier.2=Name:Cart_Battery_Supplier#SType:Battery#BatteryType:LeadAcid",
        `consumer.2=Name:Cart_Battery_Consumer#CType:Battery#Capacity:${legacy.batteries.get(2).capacity}#Voltage:28#Wattage:10000#ChargeCRate:0.1`,
        "battery.2=Name:Battery_Cart#SupplierCfg:Cart_Battery_Supplier#ConsumerCfg:Cart_Battery_Consumer",
        `supplier.3=Name:External_Power_Supplier#SType:DC#Voltage:${legacy.externalPower.voltage}#Amperage:400`,
        "externalpower.1=Name:External_Power#SupplierCfg:External_Power_Supplier",
        "curve.1=Name:LH_Generator_Voltage#Points:0:0,1000:0,1150:24,1200:28,3000:28",
        "curve.2=Name:RH_Generator_Voltage#Points:0:0,1000:0,1150:24,1200:28,3000:28",
        "curve.3=Name:Ship_Charge_CRate#Points:0:0.56,30:0.56,50:0.39,80:0.17,95:0.045,99:0.022,100:0.022",
        "curve.4=Name:LH_Starter_Load#Points:0:8400,100:8400,200:5600,300:4900,500:4900,800:0,3000:0",
        "curve.5=Name:RH_Starter_Load#Points:0:8400,100:8400,200:5600,300:4900,500:4900,800:0,3000:0",
        "curve.6=Name:Starter_Energizer_Resistance#Points:0:1000000000,1:0.14,2:0.311111111",
        "curve.7=Name:Starter_Mesh_Resistance#Points:0:1000000000,1:1.4",
        "supplier.4=Name:LH_Generator_Supplier#SType:DC#Voltage:[curve.LH_Generator_Voltage([data.simvar(GENERAL ENG RPM:1, rpm)])]#Amperage:100",
        `generator.1=Name:${leftGenerator.name}#SupplierCfg:LH_Generator_Supplier`,
        "supplier.5=Name:RH_Generator_Supplier#SType:DC#Voltage:[curve.RH_Generator_Voltage([data.simvar(GENERAL ENG RPM:2, rpm)])]#Amperage:100",
        `generator.2=Name:${rightGenerator.name}#SupplierCfg:RH_Generator_Supplier`,
        "breaker.1=Name:External_Power_Breaker#RatedCurrent:400",
        "breaker.2=Name:LH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv",
        "breaker.3=Name:RH_Generator_Feeder_Breaker#RatedCurrent:100#TripCurveType:IEC_Einv",
        "diode.1=Name:LH_Generator_Diode",
        "diode.2=Name:RH_Generator_Diode",
        "line.1=Name:Main_Battery_Line#Connection:Main_Battery,MAIN_DC_BUS",
        "line.2=Name:Battery_Cart_Line#Connection:Battery_Cart,MAIN_DC_BUS",
        "line.3=Name:External_Power_Line#Components:External_Power_Breaker#Connection:External_Power,MAIN_DC_BUS",
        `line.4=Name:LH_Alternator_Line#Components:LH_Generator_Diode,LH_Generator_Feeder_Breaker#Connection:${leftGenerator.name},${leftEngineBus}`,
        `line.5=Name:LH_Engine_Bus_Line#Connection:${leftEngineBus},${mainBus}`,
        `line.6=Name:RH_Alternator_Line#Components:RH_Generator_Diode,RH_Generator_Feeder_Breaker#Connection:${rightGenerator.name},${rightEngineBus}`,
        `line.7=Name:RH_Engine_Bus_Line#Connection:${rightEngineBus},${mainBus}`,
        `line.8=Name:MAIN_AC_BUS_Line#Connection:${busNames.get(2)},${mainBus}`,
        `line.9=Name:Battery_BUS_Line#Connection:${busNames.get(3)},${mainBus}`,
        `line.10=Name:Avionics_BUS_Line#Connection:${mainBus},${busNames.get(4)}`
    ];

    for (const circuit of circuits) {
        const bus = legacy.buses.get(circuit.bus);
        if (!bus || !bus.name) throw new Error(`Circuit ${circuit.id} references an unknown bus`);
        const consumerId = circuit.id + 2;
        const resistanceMin = circuit.minimumVoltage ** 2 / circuit.maximumPower;
        const resistanceMax = circuit.minimumVoltage ** 2 / circuit.minimumPower;
        const minimumVoltageValue = minimumVoltage(circuit);
        const starterEngine = circuit.type === "CIRCUIT_STARTER" ? circuit.id - 2 : 0;
        const starterLoad = starterEngine === 1 ? "LH_Starter_Load" : "RH_Starter_Load";
        const consumerLoad = starterEngine
            ? `#Wattage:[curve.${starterLoad}([data.simvar(GENERAL ENG RPM:${starterEngine}, rpm)])]`
            : `#ResistanceMin:${resistanceMin.toFixed(7)}#ResistanceMax:${resistanceMax.toFixed(7)}`;
        lines.push(
            `consumer.${consumerId}=Name:${circuit.v2Name}_Consumer#CType:Custom#Voltage:28${consumerLoad}` +
            `#MinVoltage:${minimumVoltageValue}`,
            `circuit.${circuit.id}=Name:${circuit.v2Name}#Type:${circuit.type}` +
            `#ConsumerCfg:${circuit.v2Name}_Consumer`,
            `line.${10 + circuit.id}=Name:${circuit.v2Name}_Line#Connection:${circuit.v2Name},${bus.name}`
        );
    }

    lines.push(
        "consumer.59=Name:Starter_Energizer_Consumer#CType:Custom#Voltage:28#Resistance:[curve.Starter_Energizer_Resistance([data.globalvar(Lovis_Starter_Energizer_Mode, number)])]#MinVoltage:15.5",
        "circuit.57=Name:Starter_Energizer#Type:CIRCUIT_XML#ConsumerCfg:Starter_Energizer_Consumer",
        "line.67=Name:Starter_Energizer_Line#Connection:Starter_Energizer,MAIN_DC_BUS",
        "consumer.60=Name:Starter_Mesh_Consumer#CType:Custom#Voltage:28#Resistance:[curve.Starter_Mesh_Resistance([data.globalvar(Lovis_Starter_Mesh_Load, bool)])]#MinVoltage:15.5",
        "circuit.58=Name:Starter_Mesh#Type:CIRCUIT_XML#ConsumerCfg:Starter_Mesh_Consumer",
        "line.68=Name:Starter_Mesh_Line#Connection:Starter_Mesh,MAIN_DC_BUS"
    );

    return lines.join("\r\n") + "\r\n";
}

function replaceElectricalSection(text, section) {
    const start = /^\[ELECTRICAL\]\s*$/im.exec(text);
    if (!start) throw new Error("Missing [ELECTRICAL] section");
    const next = /^\[[^\]]+\]\s*$/gm;
    next.lastIndex = start.index + start[0].length;
    const end = next.exec(text);
    if (!end) throw new Error("Missing section after [ELECTRICAL]");
    return text.slice(0, start.index) + section + "\r\n" + text.slice(end.index);
}

if (require.main === module) {
    if (process.argv.length !== 4) {
        throw new Error("Supply a v1 systems.cfg path and a v2 output path");
    }
    const input = path.resolve(process.argv[2]);
    const output = path.resolve(process.argv[3]);
    const source = fs.readFileSync(input, "utf8");
    const result = replaceElectricalSection(source, buildElectricalSection(source));
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, result);
    console.log(`Built v2 electrical candidate from ${input} to ${output}`);
}

module.exports = { buildElectricalSection, minimumVoltage, parseLegacy, replaceElectricalSection };
