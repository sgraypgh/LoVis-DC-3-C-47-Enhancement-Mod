"use strict";
const fs = require("node:fs"), path = require("node:path");
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm");
const { WASI } = require("node:wasi");
const moduleBytes = fs.readFileSync(process.env.LOVIS_TEST_WASM ||
    path.join(path.resolve(__dirname,"..",".."),"modules","LovisAutomaticOwner20261122-9dae01ad.wasm"));
const wasm = new WebAssembly.Module(moduleBytes);
const source = fs.readFileSync(path.join(path.resolve(__dirname,"..",".."),"src","maintenance","LovisControlArchiveOwner-store.cpp"), "utf8");
const fields = [...source.match(/StateFieldNames\[StateFieldCount\] = \{([\s\S]*?)\};/)[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
const classic = "Douglas DC-3 Eastern N18124 - Pax Classic";
const retrofit = "Douglas DC-3 Eastern N18124 - Pax Retrofit";
const encoder = new TextEncoder(), decoder = new TextDecoder();
const review = { acceptExperimentalStorage: true, acceptLifecycleLimitations: true, confirmWritersQuiescent: true, confirmSessionClaim: true };
let requestSerial = 0, sessionSerial = 100000;
const hex = n => n.toString(16).padStart(32, "0");
const state = n => ({ values: fields.map((_, i) => i === 0 ? 0 : n + i), log: [`synthetic ${n}`, "zero preserved"] });

function fixture(t, options = {}) {
    const root = fs.mkdtempSync(path.join(__dirname, "LovisAutomaticOwner20261122-test-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const files = () => fs.readdirSync(root).sort().map(name => [name, fs.readFileSync(path.join(root, name))]);
    const maintenanceFiles = () => files().filter(([name]) => name.startsWith("LovisAutomaticOwner20261122_"));
    function open() {
        let instance, receivePtr = 0, efbPtr = 0, statusPtr = 0, framePtr = 0, currentTitle = classic, running = false;
        if(options.monotonicMs===undefined)options.monotonicMs=0;
        const layout = { sdkParameterStride: 28, sdkIntegerOffset: 4 }; // MSFS SDK FsVarParamVariant, pack(4).
        let sid = hex(++sessionSerial), epoch = 0;
        const replies = [], writes = [], paths = [], reads = [], traffic = [], keyEvents = [], bvarCalls = [], parkingWrites = [];
        const efbSid = hex(++sessionSerial);
        const vars = new Map(fields.map((name, i) => [name.substring(2), { id: 100 + i, value: 1000 + i }]));
        vars.set("Lovis_Log_Count", { id: 1900, value: 8 });
        const generated = fs.readFileSync(path.join(path.resolve(__dirname,"..",".."),".build","maintenance","LovisAutomaticOwner20261122-programs.json"), "utf8");
        const extra = new Set([...generated.matchAll(/"L:([^"]+)"/g)].map(m => m[1]));
        for (const name of ["Fire_door", "fuel_oil_cutoffs", "ExtinguisherPULL", "ExtinguisherSelector",
            "FuelCut_emerg", "OilCut_emerg", "Left_engine_oilcut", "right_engine_oilcut", "eng1failcount", "eng2failcount",
            "Lovis_Service_Aircraft", "Lovis_Cmd_Service_Oil1", "Lovis_Cmd_Service_Oil2",
            "Lovis_Cmd_Service_Hyd", "Lovis_Cmd_Service_Battery",
            "Lovis_Cmd_Overhaul_Eng", "Lovis_Cmd_Overhaul_Sys", "Lovis_Cmd_Reset_Insp",
            "Lovis_Log_Code", "Lovis_Log_Val", "DUCKWORKS_MIXTURE1_SET", "DUCKWORKS_MIXTURE2_SET",
            "DC3_lever_cowl_flaps0", "DC3_lever_cowl_flaps1", "C47_supercharger_eng1", "C47_supercharger_eng2",
            "Lovis_Fire_Eng1", "Lovis_Fire_Eng2",
            ...["1", "2"].flatMap(n => ["Lovis_Fail_Eng" + n, "Lovis_Fail_EngFPump" + n,
                "Lovis_Eng" + n + "_Failure_Owned", "Lovis_Gen" + n + "_Relay_Tripped"])]) extra.add(name);
        let variableSerial = 2000;
        for (const name of extra) if (!vars.has(name)) vars.set(name, { id: variableSerial++, value: 0 });
        const avars = new Map([["SIM ON GROUND", 1], ["BRAKE PARKING INDICATOR", 1]]);
        const avarIds = new Map(), bvarIds = new Map(), avarReads = [], avarWrites = [], unitIds = new Map(["number", "bool", "rpm", "psi", "inHg", "mph",
            "feet per minute", "percent", "Celsius", "feet", "mask", "enum", "seconds", "volts", "amps", "gallons", "knots",
            "radians","radians per second","percent over 100","GForce"].map((name, i) => [name, i + 1]));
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
        const native = wasi.wasiImport, opened = new Map(), directoryFds = new Set();
        const wrapped = { ...native, commit_pages: () => 0,
            clock_time_get(clock, precision, out) {
                if (clock === 0 && options.clockFail) return 29;
                if (clock === 1) {
                    if(options.monotonicFail)return 29;
                    new DataView(memory().buffer).setBigUint64(out,BigInt(options.monotonicMs)*1000000n,true);
                    return 0;
                }
                const now = options.clockNow === undefined ? options.now : options.clockNow;
                if (clock === 0 && now !== undefined) {
                    new DataView(memory().buffer).setBigUint64(out, BigInt(now) * 1000000n, true);
                    return 0;
                }
                return native.clock_time_get(clock, precision, out);
            },
            path_open(...args) {
                const raw = decoder.decode(memory().subarray(args[2], args[2] + args[3]));
                if (raw === "work" || raw === "\\work" || raw === "/work") {
                    if (options.directoryOpenEio) return 29;
                    const saved = memory().slice(args[2], args[2] + args[3]);
                    memory().set(encoder.encode("."), args[2]); args[3] = 1;
                    try {
                        const result=native.path_open(...args);
                        if(!result) directoryFds.add(new DataView(memory().buffer).getUint32(args[8], true));
                        return result;
                    }
                    finally { memory().set(saved, args[2]); }
                }
                const filename = raw.replaceAll("\\", "/").split("/").at(-1);
                assert.ok(filename.startsWith("LovisAutomaticOwner20261122") ||
                    filename.startsWith("LovisFuelRestoreJournalV1_") ||
                    filename.startsWith("LovisFuelLegacyReviewV1_") ||
                    filename.startsWith("LovisParkedLeakJournalV1_"), raw);
                const flags = args[4], exists = fs.existsSync(path.join(root, filename));
                const writing = (args[5] & 64n) !== 0n;
                paths.push({ raw, filename, flags, writing });
                if (!writing && !exists && filename.startsWith("LovisFuelRestoreJournalV1_") &&
                    options.fuelMissingError && (!options.fuelMissingFile ||
                    filename.includes(options.fuelMissingFile))) return options.fuelMissingError;
                if (!writing && options.fuelReadError && filename.startsWith("LovisFuelRestoreJournalV1_"))
                    return options.fuelReadError;
                if (!(flags & 1) && options.missingEio && !exists) return 29;
                if (!writing && exists && options.guardReadEio &&
                    filename.includes("exclusive_guard_v2_")) return 29;
                if (!writing && exists && options.slotReadEio &&
                    filename.includes("lovis_aircraft_v2_")) return 29;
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
            fd_readdir(fd, buffer, length, cookie, used) {
                if (options.directoryReadEio) return 29;
                if (!directoryFds.has(fd)) return native.fd_readdir(fd, buffer, length, cookie, used);
                const names=fs.readdirSync(root).sort();
                let offset=0;
                for(let i=Number(cookie);i<names.length && offset<length;++i) {
                    const name=encoder.encode(names[i]), entry=new Uint8Array(24+name.length);
                    const view=new DataView(entry.buffer);
                    view.setBigUint64(0,BigInt(i+1),true);
                    view.setBigUint64(8,BigInt(i+1),true);
                    view.setUint32(16,name.length,true);
                    entry[20]=4; entry.set(name,24);
                    const count=Math.min(entry.length,length-offset);
                    memory().set(entry.subarray(0,count),buffer+offset);offset+=count;
                    if(count<entry.length)break;
                }
                new DataView(memory().buffer).setUint32(used,offset,true);
                return 0;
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
                directoryFds.delete(fd);
                const entry = opened.get(fd); opened.delete(fd);
                const result = native.fd_close(fd);
                if (entry) hook("onDiskClose", entry.filename, entry.created);
                return result;
            }
        };
        const env = { execute_calculator_code:ptr=>options.onCalculatorCode?options.onCalculatorCode(str(ptr)):1,
            fsEventsTriggerKeyEvent(id,params) {
            const view=new DataView(memory().buffer),count=view.getUint32(params,true),ptr=view.getUint32(params+4,true);
            assert.ok(count===1||count===2);
            assert.equal(view.getUint8(ptr),0);
            const value=view.getUint32(ptr+layout.sdkIntegerOffset,true);
            let index;
            if(count===2) {
                assert.equal(view.getUint8(ptr+layout.sdkParameterStride),0);
                index=view.getUint32(ptr+layout.sdkParameterStride+layout.sdkIntegerOffset,true);
                keyEvents.push({id,value,index});
            } else keyEvents.push({id,value});
            if(options.onKeyEvent)options.onKeyEvent(id,value,index);
        },fsVarsRegisterLVar(ptr) { const name=str(ptr);if(!vars.has(name))vars.set(name,{id:variableSerial++,value:0});return vars.get(name).id; },
            fsVarsGetBVarId(ptr,callable,object) {
                const name=str(ptr);assert.equal(callable,1);assert.equal(object,0);
                if(options.bvarMissing===name)return -1;
                if(!bvarIds.has(name))bvarIds.set(name,variableSerial++);
                return bvarIds.get(name);
            },
            fsVarsBVarCall(id,params,object) {
                assert.equal(object,0);
                const name=[...bvarIds.entries()].find(([,value])=>value===id)?.[0];assert.ok(name);
                const view=new DataView(memory().buffer),count=view.getUint32(params,true),ptr=view.getUint32(params+4,true);
                assert.equal(count,1);assert.equal(view.getUint8(ptr),0);
                const value=view.getUint32(ptr+layout.sdkIntegerOffset,true);
                bvarCalls.push({name,value});
                if(options.bvarFail===name)return 1;
                if(options.onBVarCall)options.onBVarCall(name,value);
                return 0;
            },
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
                if(name==="ROTATION VELOCITY BODY Y") {
                    assert.equal([...unitIds].find(([, entry])=>entry===unit)[0],"radians per second");
                    assert.equal(count,0);
                    if(options.failWrite===name)return 1;
                    avarWrites.push({name,value});
                    if(!options.ignoreShimmyWrite)avars.set(name,value*(options.yawWriteScale ?? (1/0.3048)));
                    hook("onAvarWrite",name);return 0;
                }
                if(/^FUEL TANK (?:CENTER2?|LEFT MAIN|RIGHT MAIN) QUANTITY$/.test(name)) {
                    assert.equal([...unitIds].find(([, entry])=>entry===unit)[0],"gallons");
                    assert.equal(count,0);
                    if(options.failWrite===name)return 1;
                    avarWrites.push({name,value});
                    if(!options.ignoreFuelWrite)avars.set(name,value);
                    hook("onAvarWrite",name);return 0;
                }
                assert.ok(name==="ELECTRICAL BATTERY LEVEL"||name==="TRANSPONDER STATE");
                const battery=name==="ELECTRICAL BATTERY LEVEL";
                assert.equal([...unitIds].find(([, entry])=>entry===unit)[0],battery?"percent":"enum");
                assert.equal(count,1);assert.equal(view.getUint8(ptr),0);
                const index=view.getUint32(ptr+layout.sdkIntegerOffset,true);assert.equal(index,1);
                name+=":"+index;
                if(options.failWrite===name)return 1;
                avarWrites.push({name,value});
                if(!battery||!options.ignoreBatteryWrite) {
                    avars.set(name,value);
                    if(battery)avars.set("ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:"+index,value);
                }
                hook("onAvarWrite",name);return 0;
            },
            SimConnect_Open(out, name, window, event, handle, index) {
                const connection=str(name);
                assert.ok(connection==="LoVis ground return"||connection==="LoVis physical shimmy");
                assert.equal(window,0);assert.equal(event,0);assert.equal(handle,0n);assert.equal(index,0);
                if(connection==="LoVis physical shimmy"&&options.failShimmyOpen)return -1;
                if(connection==="LoVis ground return"&&options.failParkingOpen)return -1;
                new DataView(memory().buffer).setBigUint64(out,connection==="LoVis physical shimmy"?2n:1n,true);return 0;
            },
            SimConnect_SubscribeToSystemEvent(handle,id,name) {
                assert.equal(handle,2n);assert.equal(id,0);assert.equal(str(name),"Frame");
                return options.failShimmySubscribe?-1:0;
            },
            SimConnect_CallDispatch(handle,ptr,context) {
                assert.equal(handle,2n);assert.equal(context,0);
                if(options.failShimmyDispatch)return -1;
                framePtr=ptr;return 0;
            },
            SimConnect_AddToDataDefinition(handle,id,name,unit,type,epsilon,datum) {
                assert.equal(handle,1n);assert.equal(id,1);assert.equal(str(name),"Initial Position");
                assert.equal(unit,0);assert.equal(type,12);assert.equal(epsilon,0);assert.equal(datum,-1);
                return options.failParkingDefinition ? -1 : 0;
            },
            SimConnect_SetDataOnSimObject(handle,id,object,flags,count,size,ptr) {
                assert.equal(handle,1n);assert.equal(id,1);assert.equal(object,0);
                assert.equal(flags,0);assert.equal(count,1);assert.equal(size,56);
                const view=new DataView(memory().buffer),position={};
                ["latitude","longitude","altitude","pitch","bank","heading"].forEach((name,i)=>
                    position[name]=view.getFloat64(ptr+i*8,true));
                position.onGround=view.getUint32(ptr+48,true);
                position.airspeed=view.getUint32(ptr+52,true);
                parkingWrites.push(position);
                return options.failParkingDispatch ? -1 : 0;
            },
            SimConnect_Close(handle) { assert.ok(handle===1n||handle===2n);if(handle===2n)framePtr=0;return 0; },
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
        // Node WASI does not enforce the linker guard page that MSFS protects.
        const pageSize = 65536;
        const guardStart = Math.ceil(instance.exports.__data_end.value / pageSize) * pageSize;
        const stackGuard = Buffer.alloc(pageSize, 0xa5);
        memory().set(stackGuard, guardStart);
        function checkStackGuard() {
            assert.ok(Buffer.from(instance.exports.memory.buffer, guardStart, pageSize).equals(stackGuard),
                "native owner wrote into its protected stack guard page");
        }
        wasi.initialize(instance);
        instance.exports.__wasm_call_ctors();
        checkStackGuard();
        function sendRaw(request, ptr = receivePtr) {
            assert.ok(ptr, "request handler registered");
            const encoded = encoder.encode(typeof request === "string" ? request : JSON.stringify(request));
            const address = instance.exports.malloc(encoded.length + 1);
            memory().set(encoded, address);
            try { invoke(ptr, address, encoded.length, 0); }
            finally { instance.exports.free(address); checkStackGuard(); }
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
            request, efbRequest, efbRaw: r => sendRaw(r, efbPtr), sendRaw, replies, writes, paths, reads, vars, avars, avarReads, avarWrites, instance, traffic, keyEvents, bvarCalls,
            title: value => { currentTitle = value; },
            reset: (op = 2, object = 0) => { assert.ok(statusPtr); invoke(statusPtr, 0xffffffff, op, object, 0); },
            frame: (milliseconds=50,simulationSeconds=milliseconds/1000) => {
                assert.ok(framePtr,"frame callback registered");
                options.monotonicMs+=milliseconds;options.time=(options.time??0)+simulationSeconds;
                const address=instance.exports.malloc(32);
                try {
                    const view=new DataView(memory().buffer,address,32);
                    view.setUint32(0,32,true);view.setUint32(4,0,true);view.setUint32(8,7,true);
                    view.setUint32(12,0,true);view.setUint32(16,0,true);view.setUint32(20,0,true);
                    view.setFloat32(24,20,true);view.setFloat32(28,1,true);
                    invoke(framePtr,address,32,0);checkStackGuard();
                } finally { instance.exports.free(address); }
            },
            frameError: () => {
                assert.ok(framePtr,"frame callback registered");
                const address=instance.exports.malloc(12);
                try {
                    const view=new DataView(memory().buffer,address,12);
                    view.setUint32(0,12,true);view.setUint32(4,0,true);view.setUint32(8,1,true);
                    invoke(framePtr,address,12,0);checkStackGuard();
                } finally { instance.exports.free(address); }
            },
            parkingWrites,
            init: () => {
                instance.exports.module_init();running = true;
                if(framePtr&&!options.deferShimmyFrame)api.frame(0,0);
            },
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
