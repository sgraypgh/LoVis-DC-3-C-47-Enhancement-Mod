"use strict";
const fs = require("node:fs"), path = require("node:path");
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm");
const { WASI } = require("node:wasi");
const moduleBytes = fs.readFileSync(path.join(path.resolve(__dirname,"..",".."),"modules","LovisAutomaticOwner20261122-9dae01ad.wasm"));
const wasm = new WebAssembly.Module(moduleBytes);
const source = fs.readFileSync(path.join(path.resolve(__dirname,"..",".."),"src","maintenance","LovisControlArchiveOwner-store.cpp"), "utf8");
const fields = [...source.match(/StateFieldNames\[StateFieldCount\] = \{([\s\S]*?)\};/)[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
const classic = "Douglas DC-3 Eastern N18124 - Pax Classic";
const retrofit = "Douglas DC-3 Eastern N18124 - Pax Retrofit";
const encoder = new TextEncoder(), decoder = new TextDecoder();
const review = { acceptExperimentalStorage: true, acceptLifecycleLimitations: true, confirmWritersQuiescent: true, confirmSessionClaim: true };
let serial = 0, requestSerial = 0, sessionSerial = 100000;
const hex = n => n.toString(16).padStart(32, "0");
const state = n => ({ values: fields.map((_, i) => i === 0 ? 0 : n + i), log: [`synthetic ${n}`, "zero preserved"] });

function fixture(t, options = {}) {
    const root = path.join(__dirname, `LovisAutomaticOwner20261122-test-${process.pid}-${++serial}`);
    fs.mkdirSync(root);
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const files = () => fs.readdirSync(root).sort().map(name => [name, fs.readFileSync(path.join(root, name))]);
    const maintenanceFiles = () => files().filter(([name]) => name.startsWith("LovisAutomaticOwner20261122_"));
    function open() {
        let instance, receivePtr = 0, efbPtr = 0, statusPtr = 0, currentTitle = classic, running = false;
        const layout = { sdkParameterStride: 28, sdkIntegerOffset: 4 }; // MSFS SDK FsVarParamVariant, pack(4).
        let sid = hex(++sessionSerial), epoch = 0;
        const replies = [], writes = [], paths = [], reads = [], traffic = [], keyEvents = [];
        const efbSid = hex(++sessionSerial);
        const vars = new Map(fields.map((name, i) => [name.substring(2), { id: 100 + i, value: 1000 + i }]));
        vars.set("Lovis_Log_Count", { id: 141, value: 8 });
        const generated = fs.readFileSync(path.join(path.resolve(__dirname,"..",".."),".build","maintenance","LovisAutomaticOwner20261122-programs.json"), "utf8");
        const extra = new Set([...generated.matchAll(/"L:([^"]+)"/g)].map(m => m[1]));
        for (const name of ["Fire_door", "ExtinguisherPULL", "ExtinguisherSelector", "eng1failcount", "eng2failcount",
            "Lovis_Service_Aircraft", "Lovis_Cmd_Overhaul_Eng", "Lovis_Cmd_Overhaul_Sys", "Lovis_Cmd_Reset_Insp",
            "Lovis_Log_Code", "Lovis_Log_Val", "DUCKWORKS_MIXTURE1_SET", "DUCKWORKS_MIXTURE2_SET",
            "DC3_lever_cowl_flaps0", "DC3_lever_cowl_flaps1", "C47_supercharger_eng1", "C47_supercharger_eng2",
            "Lovis_Fire_Eng1", "Lovis_Fire_Eng2",
            ...["1", "2"].flatMap(n => ["Lovis_Fail_Eng" + n, "Lovis_Fail_EngFPump" + n,
                "Lovis_Eng" + n + "_Failure_Owned", "Lovis_Gen" + n + "_Relay_Tripped"])]) extra.add(name);
        let variableSerial = 2000;
        for (const name of extra) if (!vars.has(name)) vars.set(name, { id: variableSerial++, value: 0 });
        const avars = new Map([["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1]]);
        const avarIds = new Map(), avarReads = [], avarWrites = [], unitIds = new Map(["number", "bool", "rpm", "psi", "inHg", "knots",
            "feet per minute", "percent", "Celsius", "feet", "mask", "enum", "seconds", "volts", "amps"].map((name, i) => [name, i + 1]));
        const byId = id => [...vars.entries()].find(([, v]) => v.id === id);
        const memory = () => new Uint8Array(instance.exports.memory.buffer);
        const str = ptr => {
            const data = memory(); let end = ptr;
            while (data[end]) ++end;
            return decoder.decode(data.subarray(ptr, end));
        };
        const invoke = (ptr, ...args) => instance.exports.__indirect_function_table.get(ptr)(...args);
        function hook(name, ...args) {
            if (options[name]) { const callback = options[name]; delete options[name]; callback(api, ...args); }
        }
        const wasi = new WASI({ version: "preview1", args: [], env: {}, preopens: { "/": root } });
        const native = wasi.wasiImport, opened = new Map();
        const wrapped = { ...native, commit_pages: () => 0,
            clock_time_get(clock, precision, out) {
                if (clock === 0 && options.clockFail) return 29;
                const now = options.clockNow === undefined ? options.now : options.clockNow;
                if (clock === 0 && now !== undefined) {
                    new DataView(memory().buffer).setBigUint64(out, BigInt(now) * 1000000n, true);
                    return 0;
                }
                return native.clock_time_get(clock, precision, out);
            },
            path_open(...args) {
                const raw = decoder.decode(memory().subarray(args[2], args[2] + args[3]));
                const filename = raw.replaceAll("\\", "/").split("/").at(-1);
                assert.ok(filename.startsWith("LovisAutomaticOwner20261122"), raw);
                const flags = args[4], exists = fs.existsSync(path.join(root, filename));
                const writing = (args[5] & 64n) !== 0n;
                paths.push({ raw, filename, flags, writing });
                if (!(flags & 1) && options.missingEio && !exists) return 29;
                if (!writing && options.diskReadEio) return 29;
                if ((flags & 1) && options.createEio) return 29;
                const saved = memory().slice(args[2], args[2] + args[3]);
                const translated = encoder.encode(filename);
                memory().set(translated, args[2]); args[3] = translated.length;
                let result;
                try { result = native.path_open(...args); }
                finally { memory().set(saved, args[2]); }
                if (!result) {
                    opened.set(new DataView(memory().buffer).getUint32(args[8], true), { filename, writing, created: !!(flags & 1) });
                    hook("onDiskOpen", filename, flags);
                }
                return result;
            },
            fd_write(fd, iov, count, out) {
                const entry = opened.get(fd);
                if (entry && options.diskWriteEio) return 29;
                const result = native.fd_write(fd, iov, count, out);
                if (!result && entry) {
                    hook("onDiskWrite", entry.filename, entry.created);
                    if (entry.writing && !entry.created && options.lostReadback) options.diskReadEio = true;
                }
                return result;
            },
            fd_close(fd) {
                const entry = opened.get(fd); opened.delete(fd);
                const result = native.fd_close(fd);
                if (entry) hook("onDiskClose", entry.filename, entry.created);
                return result;
            }
        };
        const env = { execute_calculator_code:()=>1,fsEventsTriggerKeyEvent(id,params) {
            const view=new DataView(memory().buffer),count=view.getUint32(params,true),ptr=view.getUint32(params+4,true);
            assert.equal(count,1);
            assert.equal(view.getUint8(ptr),0);
            const value=view.getUint32(ptr+layout.sdkIntegerOffset,true);
            keyEvents.push({id,value});
            if(options.onKeyEvent)options.onKeyEvent(id,value);
        },fsVarsRegisterLVar(ptr) { const name=str(ptr);if(!vars.has(name))vars.set(name,{id:variableSerial++,value:0});return vars.get(name).id; },
            fsVarsGetAVarId(ptr) {
                const name = str(ptr);
                if (name === "TITLE") return options.titleIdMissing ? -1 : 10;
                if (options.avarMissing === name) return -1;
                if (!avarIds.has(name)) avarIds.set(name, variableSerial++);
                return avarIds.get(name);
            },
            fsVarsAVarGet(id, unit, params, out, object) {
                assert.equal(object, 0); assert.ok([...unitIds.values()].includes(unit));
                const view = new DataView(memory().buffer), count = view.getUint32(params, true), ptr = view.getUint32(params + 4, true);
                let name = [...avarIds.entries()].find(([, value]) => value === id)?.[0]; assert.ok(name);
                assert.ok(layout);
                for (let i = 0; i < count; ++i) {
                    assert.equal(view.getUint8(ptr + i * layout.sdkParameterStride), 0);
                    name += ":" + view.getUint32(ptr + i * layout.sdkParameterStride + layout.sdkIntegerOffset, true);
                }
                avarReads.push({ name, unit: [...unitIds].find(([, value]) => value === unit)[0] });
                if (options.failRead === name) return 1;
                view.setFloat64(out, options.nonfinite === name ? NaN : avars.get(name) ?? 0, true);
                hook("onAvarRead", name); return 0;
            },
            fsVarsAVarSet(id, unit, params, value, object) {
                assert.equal(object, 0);
                const view=new DataView(memory().buffer),count=view.getUint32(params,true),ptr=view.getUint32(params+4,true);
                let name=[...avarIds.entries()].find(([, entry])=>entry===id)?.[0];
                assert.equal(name,"ELECTRICAL BATTERY LEVEL");
                assert.equal([...unitIds].find(([, entry])=>entry===unit)[0],"percent");
                assert.equal(count,1);assert.equal(view.getUint8(ptr),0);
                const index=view.getUint32(ptr+layout.sdkIntegerOffset,true);assert.equal(index,1);
                name+=":"+index;
                if(options.failWrite===name)return 1;
                avarWrites.push({name,value});
                if(!options.ignoreBatteryWrite) {
                    avars.set(name,value);
                    avars.set("ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:"+index,value);
                }
                hook("onAvarWrite",name);return 0;
            },
            fsVarsGetEVarId: () => 19,
            fsVarsEVarGet: (_id, _unit, out) => { new DataView(memory().buffer).setFloat64(out, options.time ?? 0, true); return 0; },
            fsVarsAVarBufferGet(id, unit, params, out, size, object) {
                assert.equal(id, 10); assert.equal(unit, -1);
                const view = new DataView(memory().buffer);
                assert.equal(view.getUint32(params, true), 0);
                assert.equal(view.getUint32(params + 4, true), 0);
                assert.equal(size, 1026);
                hook("onTitleRead");
                if (options.titleError) return 1;
                if (options.badTitleEncoding) { memory().set(Uint8Array.of(0xff, 0), out); return 0; }
                if (!options.noTitleTerminator) memory().set(encoder.encode(currentTitle + "\0"), out);
                return 0;
            },
            fsVarsGetUnitId(name) { return options.unitMissing || options.unsupportedUnit === str(name) ? -1 : unitIds.get(str(name)) ?? -1; },
            fsVarsGetLVarId(name) { return vars.get(str(name))?.id ?? -1; },
            fsVarsLVarGet(id, unit, out) {
                assert.ok([...unitIds.values()].includes(unit));
                const entry = byId(id); assert.ok(entry);
                reads.push(entry[0]);
                if (options.failRead === entry[0]) return 1;
                const value = options.nonfinite === entry[0] ? NaN : entry[1].value;
                new DataView(memory().buffer).setFloat64(out, value, true);
                hook("onNumericRead", entry[0]);
                return 0;
            },
            fsVarsLVarSet(id, unit, value) {
                assert.ok([...unitIds.values()].includes(unit));
                const entry = byId(id); assert.ok(entry);
                if (options.failWrite === entry[0]) return 1;
                entry[1].value = value; writes.push({ name: entry[0], value });
                hook("onNumericWrite", entry[0]);
                return 0;
            },
            fsVarsRegisterVarsStatusUpdateHandler(ptr, ctx, special) {
                assert.equal(ctx, 0); assert.equal(special, 1);
                if (options.statusRegistrationFailed) return 1;
                statusPtr = ptr; return 0;
            },
            fsVarsUnregisterVarsStatusUpdateHandler(ptr) { assert.equal(ptr, statusPtr); statusPtr = 0; return 0; },
            fsCommBusRegister(name, ptr, ctx) {
                const event = str(name); assert.equal(ctx, 0);
                if (event === "LOVIS_SIX_TITLE_OWNER_EFB_9DAE01AD_REQUEST_V1") {
                    if (options.efbRegistrationFailed) return false;
                    efbPtr = ptr; return true;
                }
                assert.equal(event, "LOVIS_AUTOMATIC_OWNER_20261122_REQUEST_V1");
                if (options.busRegistrationFailed) return false;
                receivePtr = ptr; return true;
            },
            fsCommBusUnregisterOneEvent(name, ptr) {
                if (str(name) === "LOVIS_SIX_TITLE_OWNER_EFB_9DAE01AD_REQUEST_V1") {
                    assert.equal(ptr, efbPtr); efbPtr = 0; return true;
                }
                assert.equal(ptr, receivePtr); receivePtr = 0; return true;
            },
            fsCommBusCall(name, ptr, size, broadcast) {
                const event = str(name);
                assert.ok(event === "LOVIS_AUTOMATIC_OWNER_20261122_RESPONSE_V1" || event === "LOVIS_SIX_TITLE_OWNER_EFB_9DAE01AD_RESPONSE_V1");
                assert.equal(broadcast, 1);
                const reply = JSON.parse(decoder.decode(memory().subarray(ptr, ptr + size)));
                traffic.push({ event, reply });
                replies.push(reply); hook("onReply", reply);
                if (options.replyLost) { options.replyLost = false; return false; }
                return true;
            }
        };
        for (const item of WebAssembly.Module.imports(wasm))
            assert.ok(item.module === "wasi_snapshot_preview1" ? item.name in wrapped : item.module === "env" && item.name in env,
                `unexpected import ${item.module}.${item.name}`);
        instance = new WebAssembly.Instance(wasm, { wasi_snapshot_preview1: wrapped, env });
        wasi.initialize(instance);
        instance.exports.__wasm_call_ctors();
        function sendRaw(request, ptr = receivePtr) {
            assert.ok(ptr, "request handler registered");
            const encoded = encoder.encode(typeof request === "string" ? request : JSON.stringify(request));
            const address = instance.exports.malloc(encoded.length + 1);
            memory().set(encoded, address);
            try { invoke(ptr, address, encoded.length, 0); }
            finally { instance.exports.free(address); }
            return replies.at(-1);
        }
        function request(operation, body = {}, extra = {}) {
            const r = { version: 1, id: hex(++requestSerial), session: sid, epoch, title: currentTitle, operation, body, ...extra };
            const before = replies.length;
            sendRaw(r);
            const response = replies.slice(before).find(reply => reply.id === r.id);
            assert.ok(response, `response for ${operation}`);
            return response;
        }
        function efbRequest(operation, body = {}, extra = {}) {
            const r = { version: 1, id: hex(++requestSerial), session: efbSid, epoch, title: currentTitle, operation, body, ...extra };
            const before = replies.length;
            sendRaw(r, efbPtr);
            const response = replies.slice(before).find(reply => reply.id === r.id);
            assert.ok(response, `EFB response for ${operation}`);
            return response;
        }
        const api = {
            request, efbRequest, efbRaw: r => sendRaw(r, efbPtr), sendRaw, replies, writes, paths, reads, vars, avars, avarReads, avarWrites, instance, traffic, keyEvents,
            title: value => { currentTitle = value; },
            reset: (op = 2, object = 0) => { assert.ok(statusPtr); invoke(statusPtr, 0xffffffff, op, object, 0); },
            init: () => { instance.exports.module_init(); running = true; },
            close: () => { if (running) { instance.exports.module_deinit(); running = false; } },
            handler: () => receivePtr,
            efbHandler: () => efbPtr,
            efbSid: () => efbSid,
            sid: () => sid, epoch: () => epoch,
            hello: () => { const r = request("hello", {}, { epoch: 0 }); epoch = r.epoch; return r; },
            begin: () => request("begin", review),
            newSession: () => { sid = hex(++sessionSerial); },
            initialize: payload => request("initialize", { confirmCreate: true, state: payload }),
            restore: () => request("restore", { confirmProjection: true })
        };
        t.after(api.close);
        return api;
    }
    return { open, root, files, maintenanceFiles, options };
}

function session(f) {
    const a = f.open(); a.init();
    assert.equal(a.hello().status, "hello");
    assert.equal(a.begin().status, "begun");
    return a;
}
function restored(f, n = 10) {
    const a = session(f);
    assert.equal(a.initialize(state(n)).status, "initialized_unprojected");
    assert.equal(a.restore().status, "restored");
    return a;
}


module.exports={fixture};
