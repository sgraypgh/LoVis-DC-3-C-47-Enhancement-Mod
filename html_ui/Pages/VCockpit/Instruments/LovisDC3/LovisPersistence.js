(function(root) {
    "use strict";
    function resolve(metadata,title) {
        if(!metadata||!Array.isArray(metadata.mappings)||typeof title!=="string")return null;
        var existing=metadata.mappings.find(function(entry){return entry.title===title;});
        if(existing)return existing;
        var friendly=/^LoVis (DC-3|C-47) - .+ - (Classic|Retrofit)$/.exec(title);
        if(friendly)return {title:title,airframe:friendly[1],variant:friendly[2]};
        var match=/^LOVIS_IMPORT_V1_(DC3|C47)_(CLASSIC|RETROFIT)_([0-9a-f]{64})$/.exec(title);
        if(!match)return null;
        return {title:title,airframe:match[1]==="DC3"?"DC-3":"C-47",
            variant:match[2]==="CLASSIC"?"Classic":"Retrofit"};
    }
    root.LovisAircraftIdentity20261204={resolve:resolve};
})(window);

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
    Owner.prototype.fence=function(error) {
        this.phase="fenced";this.reason=String(error&&error.message||error);
        this.env.report(this.reason);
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
                state.log.some(function(entry){return entry.indexOf("LOVIS_FUEL_RESTORE:")===0;}))
                fail("fuel_selector_restore_previous_unknown");
            await this.env.project(state,this.title,this.incarnation);
            this.check();
            this.state=state;this.gauge=gauge;gauge.eventLog=state.log.slice();
            this.lastTime=this.env.simulationTime();this.phase="ready";
        } catch(error) {this.fence(error);throw error;}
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
            this.batch=clone(this.state);this.outputs=[];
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
                if(controlsReady)this.gauge.updateExtendedMaintenance(dt);
            }
            if(typeof controlsReady!=="boolean")fail("invalid_control_readiness");
            if(controlsReady)this.gauge.checkCockpitActions(dt);
            var elapsed=this.elapsed+(controlsReady?dt:0),wearDue=elapsed>=3;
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
            this.gauge.eventLog=priorLog;this.fence(error);throw error;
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
        }catch(error){this.fence(error);throw error;}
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
            if(!refused)this.fence(error);
            throw error;
        } finally {this.batch=null;this.outputs=[];this.pending=false;}
    };
    Owner.prototype.stop=async function() {
        await this.checkpoint();
        try {
            await this.env.close(this.title,this.incarnation);this.phase="stopped";
        }catch(error){this.fence(error);throw error;}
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

window.LovisAutomaticOwnerPrograms20261122={"metadata":{"fields":["L:Lovis_Eng1_Oil_Gal","L:Lovis_Eng2_Oil_Gal","L:Lovis_Hyd_Fluid_Pct","L:Lovis_Battery_Charge_Pct","L:Lovis_Wear_Eng1_Health","L:Lovis_Wear_Eng2_Health","L:Lovis_Wear_Prop1_Health","L:Lovis_Wear_Prop2_Health","L:Lovis_Wear_Gen1_Health","L:Lovis_Wear_Gen2_Health","L:Lovis_Wear_Flap_Health","L:Lovis_Wear_Gear_Health","L:Lovis_Wear_Hyd_Health","L:Lovis_Wear_Vac_Health","L:Lovis_Wear_Brakes_Health","L:Lovis_Plug_Foul_1","L:Lovis_Plug_Foul_2","L:Lovis_Carb_Ice_1","L:Lovis_Carb_Ice_2","L:Lovis_Hours_Since_Insp","L:Lovis_Hobbs_Eng1","L:Lovis_Hobbs_Eng2","L:Lovis_Flight_Last","L:Lovis_Landing_Cycles","L:Lovis_Fault_Eng1","L:Lovis_Fault_Eng2","L:Lovis_Fault_Sys","L:Lovis_CO2_Bottle_Used","L:Lovis_Fail_Gen1","L:Lovis_Fail_Gen2","L:Lovis_Fail_Vac","L:Lovis_Fail_Eng1","L:Lovis_Fail_Eng2","L:Lovis_Fail_BrakeL","L:Lovis_Fail_BrakeR","L:Lovis_Fail_EngFPump1","L:Lovis_Fail_EngFPump2","L:Lovis_Fail_GenReg1","L:Lovis_Fail_GenReg2","L:Lovis_Gen1_Relay_Tripped","L:Lovis_Gen2_Relay_Tripped","L:Lovis_Oxy1_Usable_L","L:Lovis_Oxy2_Usable_L","L:Lovis_Wear_Boots_Health","L:Lovis_Boots_Operating_Hours","L:Lovis_Hours_Since_50Hr_Insp","L:Lovis_Hours_Since_100Hr_Insp","L:Lovis_Tire_Left_Psi","L:Lovis_Tire_Right_Psi","L:Lovis_Tire_Tail_Psi","L:Lovis_Tire_Left_Health","L:Lovis_Tire_Right_Health","L:Lovis_Tire_Tail_Health","L:Lovis_Hyd_Accumulator_Precharge_Psi","L:Lovis_Fuel_Center_Water_Ml","L:Lovis_Fuel_Center_Sediment_Ml","L:Lovis_Fuel_LeftMain_Water_Ml","L:Lovis_Fuel_LeftMain_Sediment_Ml","L:Lovis_Fuel_RightMain_Water_Ml","L:Lovis_Fuel_RightMain_Sediment_Ml","L:Lovis_Fuel_Center2_Water_Ml","L:Lovis_Fuel_Center2_Sediment_Ml","L:Lovis_Fuel_Strainer1_Water_Ml","L:Lovis_Fuel_Strainer1_Sediment_Ml","L:Lovis_Fuel_Strainer2_Water_Ml","L:Lovis_Fuel_Strainer2_Sediment_Ml","L:Lovis_Prop_Alcohol_Pct","L:Lovis_Windshield_Alcohol_Pct","L:Lovis_Battery_Electrolyte_Pct","L:Lovis_Item_1_Hours","L:Lovis_Item_1_Cycles","L:Lovis_Item_1_History_Known","L:Lovis_Item_2_Hours","L:Lovis_Item_2_Cycles","L:Lovis_Item_2_History_Known","L:Lovis_Item_3_Hours","L:Lovis_Item_3_Cycles","L:Lovis_Item_3_History_Known","L:Lovis_Item_4_Hours","L:Lovis_Item_4_Cycles","L:Lovis_Item_4_History_Known","L:Lovis_Item_5_Hours","L:Lovis_Item_5_Cycles","L:Lovis_Item_5_History_Known","L:Lovis_Item_6_Hours","L:Lovis_Item_6_Cycles","L:Lovis_Item_6_History_Known","L:Lovis_Item_7_Hours","L:Lovis_Item_7_Cycles","L:Lovis_Item_7_History_Known","L:Lovis_Item_8_Hours","L:Lovis_Item_8_Cycles","L:Lovis_Item_8_History_Known","L:Lovis_Item_9_Hours","L:Lovis_Item_9_Cycles","L:Lovis_Item_9_History_Known","L:Lovis_Item_10_Hours","L:Lovis_Item_10_Cycles","L:Lovis_Item_10_History_Known","L:Lovis_Item_11_Hours","L:Lovis_Item_11_Cycles","L:Lovis_Item_11_History_Known","L:Lovis_Item_12_Hours","L:Lovis_Item_12_Cycles","L:Lovis_Item_12_History_Known","L:Lovis_Item_13_Hours","L:Lovis_Item_13_Cycles","L:Lovis_Item_13_History_Known","L:Lovis_Item_14_Hours","L:Lovis_Item_14_Cycles","L:Lovis_Item_14_History_Known","L:Lovis_Item_15_Hours","L:Lovis_Item_15_Cycles","L:Lovis_Item_15_History_Known"],"maintenanceSupplies":[{"name":"Tire_Left_Psi","label":"LEFT MAIN TIRE","unit":"PSI","initial":57.5,"max":120,"low":55,"high":60},{"name":"Tire_Right_Psi","label":"RIGHT MAIN TIRE","unit":"PSI","initial":57.5,"max":120,"low":55,"high":60},{"name":"Tire_Tail_Psi","label":"TAIL TIRE","unit":"PSI","initial":47.5,"max":120,"low":45,"high":50},{"name":"Tire_Left_Health","label":"LEFT MAIN TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Tire_Right_Health","label":"RIGHT MAIN TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Tire_Tail_Health","label":"TAIL TREAD","unit":"%","initial":100,"max":100,"low":25},{"name":"Hyd_Accumulator_Precharge_Psi","label":"ACCUMULATOR AIR PRECHARGE","unit":"PSI","initial":250,"max":1000,"low":225,"high":275},{"name":"Fuel_Center_Water_Ml","label":"LEFT MAIN WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center_Sediment_Ml","label":"LEFT MAIN SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_LeftMain_Water_Ml","label":"LEFT AUX WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_LeftMain_Sediment_Ml","label":"LEFT AUX SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_RightMain_Water_Ml","label":"RIGHT AUX WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_RightMain_Sediment_Ml","label":"RIGHT AUX SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center2_Water_Ml","label":"RIGHT MAIN WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Center2_Sediment_Ml","label":"RIGHT MAIN SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer1_Water_Ml","label":"ENGINE 1 STRAINER WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer1_Sediment_Ml","label":"ENGINE 1 STRAINER SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer2_Water_Ml","label":"ENGINE 2 STRAINER WATER","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Fuel_Strainer2_Sediment_Ml","label":"ENGINE 2 STRAINER SEDIMENT","unit":"ML","initial":0,"max":10000,"high":0.1},{"name":"Prop_Alcohol_Pct","label":"PROP ANTI-ICING ALCOHOL","unit":"%","initial":100,"max":100,"low":20},{"name":"Windshield_Alcohol_Pct","label":"WINDSHIELD ANTI-ICING ALCOHOL","unit":"%","initial":100,"max":100,"low":20},{"name":"Battery_Electrolyte_Pct","label":"BATTERY ELECTROLYTE","unit":"%","initial":100,"max":100,"low":75}],"serviceItems":[{"label":"LEFT MAIN TIRE PRESSURE","action":"INFLATE","values":{"Tire_Left_Psi":57.5}},{"label":"RIGHT MAIN TIRE PRESSURE","action":"INFLATE","values":{"Tire_Right_Psi":57.5}},{"label":"TAIL TIRE PRESSURE","action":"INFLATE","values":{"Tire_Tail_Psi":47.5}},{"label":"LEFT MAIN TIRE","action":"REPLACE & INFLATE","values":{"Tire_Left_Health":100,"Tire_Left_Psi":57.5}},{"label":"RIGHT MAIN TIRE","action":"REPLACE & INFLATE","values":{"Tire_Right_Health":100,"Tire_Right_Psi":57.5}},{"label":"TAIL TIRE","action":"REPLACE & INFLATE","values":{"Tire_Tail_Health":100,"Tire_Tail_Psi":47.5}},{"label":"HYDRAULIC ACCUMULATOR AIR","action":"RECHARGE TO 250 PSI","values":{"Hyd_Accumulator_Precharge_Psi":250}},{"label":"LEFT MAIN TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_Center_Water_Ml":0,"Fuel_Center_Sediment_Ml":0}},{"label":"LEFT AUX TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_LeftMain_Water_Ml":0,"Fuel_LeftMain_Sediment_Ml":0}},{"label":"RIGHT AUX TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_RightMain_Water_Ml":0,"Fuel_RightMain_Sediment_Ml":0}},{"label":"RIGHT MAIN TANK SUMP","action":"DRAIN UNTIL CLEAR","values":{"Fuel_Center2_Water_Ml":0,"Fuel_Center2_Sediment_Ml":0}},{"label":"ENGINE 1 CARBURETOR STRAINER","action":"DRAIN / CLEAN","values":{"Fuel_Strainer1_Water_Ml":0,"Fuel_Strainer1_Sediment_Ml":0}},{"label":"ENGINE 2 CARBURETOR STRAINER","action":"DRAIN / CLEAN","values":{"Fuel_Strainer2_Water_Ml":0,"Fuel_Strainer2_Sediment_Ml":0}},{"label":"PROP ANTI-ICING ALCOHOL","action":"REFILL","values":{"Prop_Alcohol_Pct":100}},{"label":"WINDSHIELD ANTI-ICING ALCOHOL","action":"REFILL","values":{"Windshield_Alcohol_Pct":100}},{"label":"BATTERY ELECTROLYTE","action":"TOP UP","values":{"Battery_Electrolyte_Pct":100}},{"label":"SHIP BATTERY","action":"REPLACE","values":{"Battery_Electrolyte_Pct":100},"clearFaults":{"Sys":32}},{"label":"AIRFRAME FROST / SNOW","action":"DE-ICE / BRUSH OFF","values":{},"transient":"frost"},{"label":"ELECTRICAL WIRING","action":"INSPECT / REPAIR FIRE DAMAGE","values":{},"clearFaults":{"Sys":256},"deadBus":true}],"maintenanceItems":[{"label":"ENGINE 1","health":"Eng1","fault":"Eng1","mask":22,"reset":["Fail_Eng1","Fire_Eng1"],"reading":"Eng1_Oil_Gal","readingLabel":"OIL GAL"},{"label":"ENGINE 2","health":"Eng2","fault":"Eng2","mask":22,"reset":["Fail_Eng2","Fire_Eng2"],"reading":"Eng2_Oil_Gal","readingLabel":"OIL GAL"},{"label":"PROPELLER 1","health":"Prop1","fault":"Eng1","mask":129,"reset":[]},{"label":"PROPELLER 2","health":"Prop2","fault":"Eng2","mask":129,"reset":[]},{"label":"GENERATOR 1 & REGULATOR","health":"Gen1","fault":"Eng1","mask":8,"reset":["Fail_Gen1","Fail_GenReg1","Gen1_Relay_Tripped"]},{"label":"GENERATOR 2 & REGULATOR","health":"Gen2","fault":"Eng2","mask":8,"reset":["Fail_Gen2","Fail_GenReg2","Gen2_Relay_Tripped"]},{"label":"ENGINE 1 FUEL PUMP","fault":"Eng1","mask":2080,"reset":["Fail_EngFPump1"]},{"label":"ENGINE 2 FUEL PUMP","fault":"Eng2","mask":2080,"reset":["Fail_EngFPump2"]},{"label":"ENGINE 1 PLUG SET","fault":"Eng1","mask":832,"reset":["Plug_Foul_1"],"reading":"Plug_Foul_1","readingLabel":"FOULING %"},{"label":"ENGINE 2 PLUG SET","fault":"Eng2","mask":832,"reset":["Plug_Foul_2"],"reading":"Plug_Foul_2","readingLabel":"FOULING %"},{"label":"WING FLAPS","health":"Flap","fault":"Sys","mask":1,"reset":[]},{"label":"LANDING GEAR","health":"Gear","fault":"Sys","mask":2,"reset":[]},{"label":"HYDRAULICS","health":"Hyd","fault":"Sys","mask":196,"reset":[],"reading":"Hyd_Fluid_Pct","readingLabel":"MAINT RESERVE %"},{"label":"VACUUM PUMP","health":"Vac","fault":"Sys","mask":8,"reset":["Fail_Vac"]},{"label":"WHEEL BRAKES (PAIR)","health":"Brakes","fault":"Sys","mask":16,"reset":["Fail_BrakeL","Fail_BrakeR"]}],"controls":["L:LeftFuelSelector","L:RightFuelSelector","L:DC3_fuelquantgauge","L:CarbHeatLock","L:SWITCH_Doormain","L:SWITCH_DoorLuggage","L:Duckworks_Cabin_Door","L:Duckworks_Pilot_sliding_window","L:Duckworks_CoPilot_sliding_window","L:SWITCH_security","L:SEAT_arm"],"titles":["Douglas DC-3 Eastern N18124 - Pax Classic","Douglas DC-3 Eastern N18124 - Pax Retrofit","Douglas DC-3 Northwest Airlines 1945","Douglas DC-3 Northwest Airlines 1945 Retrofit","Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic","Douglas DC-3 Pennsylvania Central NC25693 - Pax Retrofit","Douglas DC-3 JK_C-47_NATS","LoVis DC-3 Classic","LoVis DC-3 Retrofit","LoVis C-47 Classic","LoVis C-47 Retrofit"],"mappings":[{"title":"Douglas DC-3 Eastern N18124 - Pax Classic","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Eastern N18124 - Pax Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 Northwest Airlines 1945","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Northwest Airlines 1945 Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic","variant":"Classic","airframe":"DC-3"},{"title":"Douglas DC-3 Pennsylvania Central NC25693 - Pax Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"Douglas DC-3 JK_C-47_NATS","variant":"Classic","airframe":"C-47"},{"title":"LoVis DC-3 Classic","variant":"Classic","airframe":"DC-3"},{"title":"LoVis DC-3 Retrofit","variant":"Retrofit","airframe":"DC-3"},{"title":"LoVis C-47 Classic","variant":"Classic","airframe":"C-47"},{"title":"LoVis C-47 Retrofit","variant":"Retrofit","airframe":"C-47"}],"classicShipBatteryCapacityAh":88.8,"electricalComponentIndexes":{"bus":{"MAIN_DC_BUS":1,"MAIN_AC_BUS":2,"BATTERY_BUS":3,"AVIONICS_BUS":4,"LH_ENG_BUS":5,"RH_ENG_BUS":6},"battery":{"MAIN_BATTERY":1,"BATTERY_CART":2},"externalpower":{"EXTERNAL_POWER":1},"generator":{"LH_ALTERNATOR":1,"RH_ALTERNATOR":2},"line":{"MAIN_BATTERY_LINE":1,"BATTERY_CART_LINE":2,"EXTERNAL_POWER_LINE":3,"LH_ALTERNATOR_LINE":4,"LH_ENGINE_BUS_LINE":5,"RH_ALTERNATOR_LINE":6,"RH_ENGINE_BUS_LINE":7,"MAIN_AC_BUS_LINE":8,"BATTERY_BUS_LINE":9,"AVIONICS_BUS_LINE":10,"GENERAL_PANEL_1_LINE":11,"GENERAL_PANEL_2_LINE":12,"STARTER_1_LINE":13,"STARTER_2_LINE":14,"FUEL_PUMP_5_LINE":15,"FUEL_PUMP_6_LINE":16,"STBY_VACUUM_LINE":17,"FLAPS_MOTOR_LINE":18,"AUX_FUEL_PUMP_A_LINE":19,"AUX_FUEL_PUMP_B_LINE":20,"PITOT_HEAT_LINE":21,"PITOT_HEAT_AFT_LINE":69,"PROP_DEICE_LINE":22,"GEAR_MOTOR_LINE":23,"NAV_LIGHT_1_LINE":24,"BEACON_LIGHT_LINE":25,"LANDING_LIGHT_L_LINE":26,"TAXI_LIGHT_LINE":27,"STROBE_LIGHT_1_LINE":28,"INDICATOR_AIRSPEED_LINE":29,"GLARESHIELD_1_LINE":30,"GLARESHIELD_2_LINE":31,"WING_LIGHT_LINE":32,"LOGO_LIGHT_LINE":33,"CABIN_LIGHT_PILOT_LINE":34,"CABIN_LIGHT_COPILOT_LINE":35,"CABIN_LIGHT_PASSENGER_LINE":36,"PEDESTAL_LIGHT_LINE":37,"AVIONICS_1_LINE":38,"PFD_LINE":39,"MFD_LINE":40,"XPNDR_LINE":41,"MARKER_POSITION_LINE":42,"NAV1_LINE":43,"COM1_LINE":44,"NAV2_LINE":45,"COM2_LINE":46,"NAV3_LINE":47,"COM3_LINE":48,"ADC_AHRS_LINE":49,"FIS_LINE":50,"ADF_DME_LINE":51,"AUDIO_LINE":52,"AUTOPILOT_LINE":53,"DIRECTIONAL_GYRO_LINE":54,"ENG_INSTRUMENTS_LINE":55,"GEAR_WRN_LINE":56,"STATIC_HEAT_LINE":57,"ATTITUDE_BACKUP_LINE":58,"SPEED_BACKUP_LINE":59,"LIGHT_RECOGNITION_LINE":60,"LANDING_LIGHT_R_LINE":61,"CABIN_LIGHT_PEDESTAL_LINE":62,"NAV_LIGHT_2_LINE":63,"CABIN_LIGHTS_54_LINE":64,"CABIN_LIGHTS_55_LINE":65,"CABIN_LIGHTS_56_LINE":66,"STARTER_ENERGIZER_LINE":67,"STARTER_MESH_LINE":68},"circuit":{"GENERAL_PANEL_1":1,"GENERAL_PANEL_2":2,"STARTER_1":3,"STARTER_2":4,"FUEL_PUMP_5":5,"FUEL_PUMP_6":6,"STBY_VACUUM":7,"FLAPS_MOTOR":8,"AUX_FUEL_PUMP_A":9,"AUX_FUEL_PUMP_B":10,"PITOT_HEAT":11,"PITOT_HEAT_AFT":59,"PROP_DEICE":12,"GEAR_MOTOR":13,"NAV_LIGHT_1":14,"BEACON_LIGHT":15,"LANDING_LIGHT_L":16,"TAXI_LIGHT":17,"STROBE_LIGHT_1":18,"INDICATOR_AIRSPEED":19,"GLARESHIELD_1":20,"GLARESHIELD_2":21,"WING_LIGHT":22,"LOGO_LIGHT":23,"CABIN_LIGHT_PILOT":24,"CABIN_LIGHT_COPILOT":25,"CABIN_LIGHT_PASSENGER":26,"PEDESTAL_LIGHT":27,"AVIONICS_1":28,"PFD":29,"MFD":30,"XPNDR":31,"MARKER_POSITION":32,"NAV1":33,"COM1":34,"NAV2":35,"COM2":36,"NAV3":37,"COM3":38,"ADC_AHRS":39,"FIS":40,"ADF_DME":41,"AUDIO":42,"AUTOPILOT":43,"DIRECTIONAL_GYRO":44,"ENG_INSTRUMENTS":45,"GEAR_WRN":46,"STATIC_HEAT":47,"ATTITUDE_BACKUP":48,"SPEED_BACKUP":49,"LIGHT_RECOGNITION":50,"LANDING_LIGHT_R":51,"CABIN_LIGHT_PEDESTAL":52,"NAV_LIGHT_2":53,"CABIN_LIGHTS_54":54,"CABIN_LIGHTS_55":55,"CABIN_LIGHTS_56":56,"STARTER_ENERGIZER":57,"STARTER_MESH":58}},"fuelSelectorRestoreEnabled":false},"variants":{"classic":{"source":"LovisMaintenanceContract20261121-original-classic.xml","sourceHash":"FDCC5BEA9490BCEDFCAA7388C3B25D0C286A1DED5D7530B4557D346ABD74EA6B","outputHash":"64752E5ADB9967C6A3EBD1E86C12A106190D73C42C6BFB41661D95309977F388","programs":[{"kind":"electrical","frequency":10,"code":["(L:DUCKWORKS_SWITCH_DC_GEN1_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]},"(L:DUCKWORKS_SWITCH_DC_GEN2_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG PCT MAX RPM:1, percent)","100","/","sp14","l14","0.1","<",{"yes":["0"],"no":["l14","0.15","<",{"yes":["l14","0.1","-","860","*"],"no":["l14","0.3","<",{"yes":["43","l14","0.15","-","100","*","+"],"no":["l14","0.8","<",{"yes":["58","l14","0.3","-","84","*","+"],"no":["100"]}]}]}]},"sp15","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","l15",">","l15","0",">","and",{"yes":["1","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG PCT MAX RPM:2, percent)","100","/","sp14","l14","0.1","<",{"yes":["0"],"no":["l14","0.15","<",{"yes":["l14","0.1","-","860","*"],"no":["l14","0.3","<",{"yes":["43","l14","0.15","-","100","*","+"],"no":["l14","0.8","<",{"yes":["58","l14","0.3","-","84","*","+"],"no":["100"]}]}]}]},"sp15","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","l15",">","l15","0",">","and",{"yes":["1","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","sp4","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","sp5","l4","(>L:Lovis_Gen1_Online, bool)","l5","(>L:Lovis_Gen2_Online, bool)","(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(L:1:Lovis_Gen1_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp2","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(L:1:Lovis_Gen2_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp3","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0","max","sp0","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","sp6","(L:Lovis_Battery_Charge_Pct, number)","0","max","100","min","100","/","sp7","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or","sp8","l2","l3","or","l8","or","l0","26",">","and","sp9","0","sp10","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)",{"yes":["l6","0",">",{"yes":["l6","sp10"],"no":["l9","l7","1","<","and",{"yes":["l7","0.3","<",{"yes":["49.73","sp11"],"no":["l7","0.5","<",{"yes":["49.73","l7","0.3","-","75.5","*","-","sp11"],"no":["l7","0.8","<",{"yes":["34.63","l7","0.5","-","65.12","*","-","sp11"],"no":["l7","0.95","<",{"yes":["15.10","l7","0.8","-","74","*","-","sp11"],"no":["l7","0.99","<",{"yes":["4.00","l7","0.95","-","51.1","*","-","sp11"],"no":["1.95","sp11"]}]}]}]}]},"l6","0","<",{"yes":["0","l6","-","l11","min","sp11"],"no":[]},"0","l11","-","sp10"],"no":[]}]}],"no":[]},"l10","(>L:Lovis_Model_Battery_Current, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","sp12","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","sp13","l12","(>L:Lovis_Model_Gen1_Amps, number)","l13","(>L:Lovis_Model_Gen2_Amps, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","l6","0",">","and","l2","l3","or","l8","or","!","and",{"yes":["0","sp14","0","sp15","(L:Lovis_Starter_Energizer_On, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Energizer'_n, amperes)","0","max","0.0254","*","2.5","min","sp14"],"no":[]},"(L:Lovis_Starter_Mesh_Load, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Mesh'_n, amperes)","0","max","0.074","*","1.6","min","sp15"],"no":[]},"(L:SWITCH_Starter, number)","0","==","(L:mesh_Starter, number)","0","==","and","(A:GENERAL ENG STARTER ACTIVE:1, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_1'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"(L:SWITCH_Starter, number)","2","==","(L:mesh_Starter, number)","2","==","and","(A:GENERAL ENG STARTER ACTIVE:2, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_2'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"l0","l14","-","l15","-","0","max","sp0"],"no":[]},"l0","(>L:Lovis_Calc_Bus_Volts, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(>L:Lovis_Electrical_Sampled_Ship, bool)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0",">","(>L:Lovis_Electrical_Sampled_Bus_Powered, bool)","(E:SIMULATION TIME, seconds)","(>L:Lovis_Electrical_Update_Time, number)","l9",{"yes":["l0","28.5","/"],"no":["l0","24","/"]},"0","max","1","min","sp1","l1","l1","*","(>L:Lovis_Bus_Brightness_Factor, number)","(L:Lovis_Bus_Brightness_Factor, number)","100","*","(>K:LIGHT_POTENTIOMETER_2_SET)"]},{"kind":"internal","frequency":18,"code":["(L:funcinit,bool)","0","==",{"yes":["0","(>L:DC3_manifold_gauge_select, enum)","0","(>L:Duckworks_Switch_AP_Emergency_Position, bool)","100","(>L:oxyamount, number)","1","(>L:ExtinguisherSelector, number)","0","(>K:LIGHT_POTENTIOMETER_6_SET)","0","(>K:LIGHT_POTENTIOMETER_7_SET)","0","(>K:LIGHT_POTENTIOMETER_9_SET)","0","(>K:LIGHT_POTENTIOMETER_8_SET)","0","(>K:LIGHT_POTENTIOMETER_10_SET)","(A:FUEL TANK SELECTOR:1,number)","0","==",{"yes":["0","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","4","==","(A:FUEL TANK SELECTOR:1,number)","6","==","or",{"yes":["1","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","19","==","(A:FUEL TANK SELECTOR:1,number)","2","==","or",{"yes":["2","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","20","==","(A:FUEL TANK SELECTOR:1,number)","3","==","or",{"yes":["3","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","5","==","(A:FUEL TANK SELECTOR:1,number)","7","==","or",{"yes":["4","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","0","==",{"yes":["0","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","4","==","(A:FUEL TANK SELECTOR:2,number)","6","==","or",{"yes":["1","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","19","==","(A:FUEL TANK SELECTOR:2,number)","2","==","or",{"yes":["2","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","20","==","(A:FUEL TANK SELECTOR:2,number)","3","==","or",{"yes":["3","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","5","==","(A:FUEL TANK SELECTOR:2,number)","7","==","or",{"yes":["4","(>L:RightFuelSelector, number)"],"no":[]},"1","(>L:SWITCH_starter, number)","1","(>L:funcinit,bool)"],"no":[]},"(A:PLANE ALT ABOVE GROUND, feet)","0.01","*","(>L:radioheightcheck,number)","(A:GEAR LEFT POSITION,percent)","100","!=","(A:GEAR RIGHT POSITION,percent)","100","!=","or","(A:GENERAL ENG THROTTLE LEVER POSITION:1,percent)","20","<","(A:GENERAL ENG THROTTLE LEVER POSITION:2,percent)","20","<","or","and","(A:GEAR LEFT POSITION,percent)","100","==","(A:GEAR RIGHT POSITION,percent)","100","==","and","(L:Lovis_GearSelector, number)","1","!=","and","or","(L:Duckworks_Switch_Landing_Gear_Horn, bool)","0","==","and",{"yes":["1","(>L:throttlewarn,bool)"],"no":["0","(>L:throttlewarn,bool)"]},"(L:DC3_lever_cowl_flaps0, number)","2","==","(L:DC3_lever_cowl_flaps1, number)","2","==","||",{"yes":["(L:cowlflapcount,number)","++","55","%","(>L:cowlflapcount,number)","(L:cowlflapcount,number)","50",">",{"yes":["16383","(A:RELATIVE WIND VELOCITY BODY Z, mph)","58.22","*","/-/","+","(>L:cowltest,number)","(L:DC3_lever_cowl_flaps0, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP1_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_1)"],"no":[]},"(L:DC3_lever_cowl_flaps1, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP2_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_2)"],"no":[]}],"no":[]}],"no":[]},"(L:ExtinguisherSelector, number)","0","==","(L:ExtinguisherPULL, bool)","&&",{"yes":["1","(>L:Left_engine_extinguish)"],"no":[]},"(L:ExtinguisherSelector, number)","2","==","(L:ExtinguisherPULL, bool)","&&",{"yes":["1","(>L:Right_engine_extinguish)"],"no":[]},"(L:ExtinguisherSelector, number)","0","==","(L:OilCut_emerg, bool)","&&",{"yes":["1","(>L:Left_engine_oilcut)"],"no":[]},"(L:ExtinguisherSelector, number)","2","==","(L:OilCut_emerg, bool)","&&",{"yes":["1","(>L:Right_engine_oilcut)"],"no":[]},"(L:APhydroValve, bool)","0","==","(L:HydPumpSelectorHandle, bool)","&&",{"yes":["1","(>L:suctionenabled,bool)"],"no":["0","(>L:suctionenabled,bool)"]},"(L:SWITCH_PrimerLock, bool)","100","*","(>L:primerlock, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","or","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or",{"yes":["1","(>L:powercheck, bool)"],"no":["0","(>L:powercheck, bool)"]},"(A:OLD ENG STARTER:1, enum)","(>L:magpos,number)","(A:OLD ENG STARTER:2, enum)","(>L:magpos2,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1000","/","10","%","int","10","*","(>L:radio_adf1000_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","100","/","10","%","int","10","*","(>L:radio_adf100_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","10","/","10","%","int","10","*","(>L:radio_adf10_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1","/","10","%","int","10","*","(>L:radio_adf1_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","int","-","100","*","100","%","(>L:radio_adfdec_knob,number)","(L:totalhydraulicpress,number)","(L:hydpumpcount,number)","0",">=","or",{"yes":["1","(>L:Hydsystem,bool)"],"no":["0","(>L:Hydsystem,bool)"]},"(A:ENG OIL TEMPERATURE:1, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:1, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:1, bool)","and","(L:eng1failcount,number)","182","<","and",{"yes":["(L:eng1failcount,number)","++","(>L:eng1failcount,number)","(L:eng1failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng1, bool)"],"no":[]}],"no":[]},"(A:ENG OIL TEMPERATURE:2, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:2, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:2, bool)","and","(L:eng2failcount,number)","182","<","and",{"yes":["(L:eng2failcount,number)","++","(>L:eng2failcount,number)","(L:eng2failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng2, bool)"],"no":[]}],"no":[]}]},{"kind":"hydraulic","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Hyd_LastTime, number)","-","0","max","0.5","min","sp10","(E:SIMULATION TIME, seconds)","(>L:Lovis_Hyd_LastTime, number)","(A:GENERAL ENG RPM:1, rpm)","600",">","(A:GENERAL ENG RPM:2, rpm)","600",">","or","(L:Lovis_Hyd_Fluid_Pct, number)","30",">","and","(L:FlapSelector, bool)","(L:FlapHandle, number)","1","!=","and","and","(L:FlapHandle, number)","0","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","0.1","<=","and","(L:FlapHandle, number)","2","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","99.9",">=","and","or","(L:FlapHandle, number)","2","==","(A:AIRSPEED INDICATED, mph)","112",">","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(L:Lovis_FlapRelief_MaxPct, number)","0.1","-",">=","and","or","!","and","(A:GEAR LEFT POSITION, percent)","1","<","(A:GEAR LEFT POSITION, percent)","99",">","or","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(A:FLAPS HANDLE PERCENT, percent)","-","abs","1","<=","and",{"yes":["(L:Lovis_Hyd_BypassTimer, number)","l10","+","(>L:Lovis_Hyd_BypassTimer, number)","(L:Lovis_Hyd_BypassTimer, number)","15.0",">",{"yes":["(L:Lovis_Wear_Hyd_Health, number)","0.03","l10","*","-","(L:Lovis_Wear_Hyd_Health, number)","10.0","min","0","max","max","(>L:Lovis_Wear_Hyd_Health, number)","(L:Lovis_Hyd_Fluid_Pct, number)","0.02","l10","*","-","10.0","max","(>L:Lovis_Hyd_Fluid_Pct, number)","(L:Lovis_Fault_Sys, number)","4","|","(>L:Lovis_Fault_Sys, number)"],"no":[]}],"no":["0","(>L:Lovis_Hyd_BypassTimer, number)"]}]},{"kind":"maintenance","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Last_SimTime, number)","-","0","max","0.5","min","sp0","(E:SIMULATION TIME, seconds)","(>L:Lovis_Last_SimTime, number)","(L:Lovis_FailureEffects_Freeze, bool)","(>L:Lovis_FailureEffects_Maintenance_Ack, bool)","(L:Lovis_Persistence_Ready, bool)","(E:SIMULATION TIME, seconds)","5",">","or",{"yes":["(L:Lovis_Eng1_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng1_Oil_Gal, number)"],"no":[]},"(L:Lovis_Eng2_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng2_Oil_Gal, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0","<",{"yes":["100.0","(>L:Lovis_Hyd_Fluid_Pct, number)"],"no":[]},"(L:Lovis_Wear_Eng1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng1_Health, number)"],"no":[]},"(L:Lovis_Wear_Eng2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng2_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop1_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop2_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen1_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen2_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Flap_Health, number)"],"no":[]},"(L:Lovis_Wear_Gear_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gear_Health, number)"],"no":[]},"(L:Lovis_Wear_Hyd_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Wear_Brakes_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Brakes_Health, number)"],"no":[]},"(L:Lovis_Wear_Vac_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Vac_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","40","<","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","5",">","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Hydraulics_Enabled, bool)","!","or","!","and",{"yes":["0","(>K:FLAPS_SET)"],"no":[]},"0","(>L:Lovis_Fail_Gen1_Applied, bool)","0","(>L:Lovis_Fail_Gen2_Applied, bool)","(L:Lovis_Fail_Vac, bool)","(L:Lovis_Fail_Vac_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","1","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_Vac, bool)","!","(L:Lovis_Fail_Vac_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","0","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","(L:Lovis_Fail_BrakeL_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","!","(L:Lovis_Fail_BrakeL_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","(L:Lovis_Fail_BrakeR_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","!","(L:Lovis_Fail_BrakeR_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]}],"no":[]}]}],"relocated":[{"kind":"electrical","start":76598,"end":78018},{"kind":"internal","start":94028,"end":101173},{"kind":"hydraulic","start":144501,"end":146013},{"kind":"maintenance","start":164881,"end":169504}]},"retrofit":{"source":"LovisMaintenanceContract20261121-original-retrofit.xml","sourceHash":"AC1F85EA3B85AA565C3B717CA3E8C16002CA53D6AEA895C926ED3C195419DD09","outputHash":"EB75E0CD8AB3D591890A0F81854CA0A2F1E4538D3921FC7567AD5BD480808541","programs":[{"kind":"electrical","frequency":10,"code":["(L:DUCKWORKS_SWITCH_DC_GEN1_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]},"(L:DUCKWORKS_SWITCH_DC_GEN2_Position, number)","2","==",{"yes":["0","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG PCT MAX RPM:1, percent)","100","/","sp14","l14","0.1","<",{"yes":["0"],"no":["l14","0.15","<",{"yes":["l14","0.1","-","860","*"],"no":["l14","0.3","<",{"yes":["43","l14","0.15","-","100","*","+"],"no":["l14","0.8","<",{"yes":["58","l14","0.3","-","84","*","+"],"no":["100"]}]}]}]},"sp15","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","l15",">","l15","0",">","and",{"yes":["1","(>L:Lovis_Gen1_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG PCT MAX RPM:2, percent)","100","/","sp14","l14","0.1","<",{"yes":["0"],"no":["l14","0.15","<",{"yes":["l14","0.1","-","860","*"],"no":["l14","0.3","<",{"yes":["43","l14","0.15","-","100","*","+"],"no":["l14","0.8","<",{"yes":["58","l14","0.3","-","84","*","+"],"no":["100"]}]}]}]},"sp15","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","l15",">","l15","0",">","and",{"yes":["1","(>L:Lovis_Gen2_Relay_Tripped, bool)"],"no":[]},"(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'LH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","sp4","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:ELECTRICAL GENERATOR VOLTAGE:'RH_Alternator'_n, volts)","0",">","and","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0",">","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","sp5","l4","(>L:Lovis_Gen1_Online, bool)","l5","(>L:Lovis_Gen2_Online, bool)","(A:GENERAL ENG MASTER ALTERNATOR:1, bool)","(L:1:Lovis_Gen1_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:1, rpm)","0",">","and","(A:LINE CONNECTION ON:'LH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen1, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen1_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp2","(A:GENERAL ENG MASTER ALTERNATOR:2, bool)","(L:1:Lovis_Gen2_CutIn_Latched, bool)","and","(A:GENERAL ENG RPM:2, rpm)","0",">","and","(A:LINE CONNECTION ON:'RH_Alternator_Line'_n, bool)","and","(L:Lovis_Fail_Gen2, bool)","!","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","!","or","or","and","(L:Lovis_Gen2_Relay_Tripped, bool)","(L:Lovis_FailureEffects_Disabled, bool)","!","(L:Lovis_FaultEffects_Electrical_Enabled, bool)","and","and","!","and","sp3","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0","max","sp0","(A:ELECTRICAL BATTERY LOAD:'Main_Battery'_n, amperes)","sp6","(L:Lovis_Battery_Charge_Pct, number)","0","max","100","min","100","/","sp7","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or","sp8","l2","l3","or","l8","or","l0","26",">","and","sp9","0","sp10","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)",{"yes":["l6","0",">",{"yes":["l6","sp10"],"no":["l9","l7","1","<","and",{"yes":["l7","0.3","<",{"yes":["49.73","sp11"],"no":["l7","0.5","<",{"yes":["49.73","l7","0.3","-","75.5","*","-","sp11"],"no":["l7","0.8","<",{"yes":["34.63","l7","0.5","-","65.12","*","-","sp11"],"no":["l7","0.95","<",{"yes":["15.10","l7","0.8","-","74","*","-","sp11"],"no":["l7","0.99","<",{"yes":["4.00","l7","0.95","-","51.1","*","-","sp11"],"no":["1.95","sp11"]}]}]}]}]},"l6","0","<",{"yes":["0","l6","-","l11","min","sp11"],"no":[]},"0","l11","-","sp10"],"no":[]}]}],"no":[]},"l10","(>L:Lovis_Model_Battery_Current, number)","(A:ELECTRICAL GENERATOR AMPS:'LH_Alternator'_n, amperes)","0","max","sp12","(A:ELECTRICAL GENERATOR AMPS:'RH_Alternator'_n, amperes)","0","max","sp13","l12","(>L:Lovis_Model_Gen1_Amps, number)","l13","(>L:Lovis_Model_Gen2_Amps, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","l6","0",">","and","l2","l3","or","l8","or","!","and",{"yes":["0","sp14","0","sp15","(L:Lovis_Starter_Energizer_On, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Energizer'_n, amperes)","0","max","0.0254","*","2.5","min","sp14"],"no":[]},"(L:Lovis_Starter_Mesh_Load, bool)",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_Mesh'_n, amperes)","0","max","0.074","*","1.6","min","sp15"],"no":[]},"(L:SWITCH_Starter, number)","0","==","(L:mesh_Starter, number)","0","==","and","(A:GENERAL ENG STARTER ACTIVE:1, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_1'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"(L:SWITCH_Starter, number)","2","==","(L:mesh_Starter, number)","2","==","and","(A:GENERAL ENG STARTER ACTIVE:2, bool)","and",{"yes":["(A:ELECTRICAL CIRCUIT AMPS:'Starter_2'_n, amperes)","0","max","150","/","1","min","sp14","l14","1.3","*","sp15","l14","2","*","sp14"],"no":[]},"l0","l14","-","l15","-","0","max","sp0"],"no":[]},"l0","(>L:Lovis_Calc_Bus_Volts, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(>L:Lovis_Electrical_Sampled_Ship, bool)","(A:ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n, volts)","0",">","(>L:Lovis_Electrical_Sampled_Bus_Powered, bool)","(E:SIMULATION TIME, seconds)","(>L:Lovis_Electrical_Update_Time, number)","l9",{"yes":["l0","28.5","/"],"no":["l0","24","/"]},"0","max","1","min","sp1","l1","l1","*","(>L:Lovis_Bus_Brightness_Factor, number)","(L:Lovis_Bus_Brightness_Factor, number)","100","*","(>K:LIGHT_POTENTIOMETER_2_SET)"]},{"kind":"internal","frequency":18,"code":["(L:funcinit,bool)","0","==",{"yes":["0","(>L:DC3_manifold_gauge_select, enum)","0","(>L:Duckworks_Switch_AP_Emergency_Position, bool)","100","(>L:oxyamount, number)","1","(>L:ExtinguisherSelector, number)","0","(>K:LIGHT_POTENTIOMETER_6_SET)","0","(>K:LIGHT_POTENTIOMETER_7_SET)","0","(>K:LIGHT_POTENTIOMETER_9_SET)","0","(>K:LIGHT_POTENTIOMETER_8_SET)","0","(>K:LIGHT_POTENTIOMETER_10_SET)","(A:FUEL TANK SELECTOR:1,number)","0","==",{"yes":["0","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","4","==","(A:FUEL TANK SELECTOR:1,number)","6","==","or",{"yes":["1","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","19","==","(A:FUEL TANK SELECTOR:1,number)","2","==","or",{"yes":["2","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","20","==","(A:FUEL TANK SELECTOR:1,number)","3","==","or",{"yes":["3","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:1,number)","5","==","(A:FUEL TANK SELECTOR:1,number)","7","==","or",{"yes":["4","(>L:LeftFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","0","==",{"yes":["0","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","4","==","(A:FUEL TANK SELECTOR:2,number)","6","==","or",{"yes":["1","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","19","==","(A:FUEL TANK SELECTOR:2,number)","2","==","or",{"yes":["2","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","20","==","(A:FUEL TANK SELECTOR:2,number)","3","==","or",{"yes":["3","(>L:RightFuelSelector, number)"],"no":[]},"(A:FUEL TANK SELECTOR:2,number)","5","==","(A:FUEL TANK SELECTOR:2,number)","7","==","or",{"yes":["4","(>L:RightFuelSelector, number)"],"no":[]},"1","(>L:SWITCH_starter, number)","1","(>L:funcinit,bool)"],"no":[]},"(A:PLANE ALT ABOVE GROUND, feet)","0.01","*","(>L:radioheightcheck,number)","(A:GEAR LEFT POSITION,percent)","100","!=","(A:GEAR RIGHT POSITION,percent)","100","!=","or","(A:GENERAL ENG THROTTLE LEVER POSITION:1,percent)","20","<","(A:GENERAL ENG THROTTLE LEVER POSITION:2,percent)","20","<","or","and","(A:GEAR LEFT POSITION,percent)","100","==","(A:GEAR RIGHT POSITION,percent)","100","==","and","(L:Lovis_GearSelector, number)","1","!=","and","or","(L:Duckworks_Switch_Landing_Gear_Horn, bool)","0","==","and",{"yes":["1","(>L:throttlewarn,bool)"],"no":["0","(>L:throttlewarn,bool)"]},"(L:DC3_lever_cowl_flaps0, number)","2","==","(L:DC3_lever_cowl_flaps1, number)","2","==","||",{"yes":["(L:cowlflapcount,number)","++","55","%","(>L:cowlflapcount,number)","(L:cowlflapcount,number)","50",">",{"yes":["16383","(A:RELATIVE WIND VELOCITY BODY Z, mph)","58.22","*","/-/","+","(>L:cowltest,number)","(L:DC3_lever_cowl_flaps0, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP1_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_1)"],"no":[]},"(L:DC3_lever_cowl_flaps1, number)","2","==",{"yes":["(L:cowltest,number)","(>K:COWLFLAP2_SET)","(L:cowltest,number)","(>L:Duckworks_Cowl_Position_2)"],"no":[]}],"no":[]}],"no":[]},"(L:ExtinguisherSelector, number)","0","==","(L:ExtinguisherPULL, bool)","&&",{"yes":["1","(>L:Left_engine_extinguish)"],"no":[]},"(L:ExtinguisherSelector, number)","2","==","(L:ExtinguisherPULL, bool)","&&",{"yes":["1","(>L:Right_engine_extinguish)"],"no":[]},"(L:ExtinguisherSelector, number)","0","==","(L:OilCut_emerg, bool)","&&",{"yes":["1","(>L:Left_engine_oilcut)"],"no":[]},"(L:ExtinguisherSelector, number)","2","==","(L:OilCut_emerg, bool)","&&",{"yes":["1","(>L:Right_engine_oilcut)"],"no":[]},"(L:APhydroValve, bool)","0","==","(L:HydPumpSelectorHandle, bool)","&&",{"yes":["1","(>L:suctionenabled,bool)"],"no":["0","(>L:suctionenabled,bool)"]},"(L:SWITCH_PrimerLock, bool)","100","*","(>L:primerlock, number)","(A:ELECTRICAL MASTER BATTERY:'Main_Battery'_n, bool)","(A:ELECTRICAL MASTER BATTERY:'Battery_Cart'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'LH_Alternator'_n, bool)","or","(A:ELECTRICAL GENERATOR SWITCH:'RH_Alternator'_n, bool)","or","(A:EXTERNAL POWER ON:'External_Power'_n, bool)","or",{"yes":["1","(>L:powercheck, bool)"],"no":["0","(>L:powercheck, bool)"]},"(A:OLD ENG STARTER:1, enum)","(>L:magpos,number)","(A:OLD ENG STARTER:2, enum)","(>L:magpos2,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1000","/","10","%","int","10","*","(>L:radio_adf1000_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","100","/","10","%","int","10","*","(>L:radio_adf100_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","10","/","10","%","int","10","*","(>L:radio_adf10_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","1","/","10","%","int","10","*","(>L:radio_adf1_knob,number)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","(A:ADF1 ACTIVE FREQUENCY:1, KHz)","int","-","100","*","100","%","(>L:radio_adfdec_knob,number)","(L:totalhydraulicpress,number)","(L:hydpumpcount,number)","0",">=","or",{"yes":["1","(>L:Hydsystem,bool)"],"no":["0","(>L:Hydsystem,bool)"]},"(A:ENG OIL TEMPERATURE:1, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:1, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:1, bool)","and","(L:eng1failcount,number)","182","<","and",{"yes":["(L:eng1failcount,number)","++","(>L:eng1failcount,number)","(L:eng1failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng1, bool)"],"no":[]}],"no":[]},"(A:ENG OIL TEMPERATURE:2, Celsius)","100",">","(A:ENG CYLINDER HEAD TEMPERATURE:2, Celsius)","260",">","and","(A:GENERAL ENG COMBUSTION:2, bool)","and","(L:eng2failcount,number)","182","<","and",{"yes":["(L:eng2failcount,number)","++","(>L:eng2failcount,number)","(L:eng2failcount,number)","180",">",{"yes":["1","(>L:Lovis_Fail_Eng2, bool)"],"no":[]}],"no":[]}]},{"kind":"hydraulic","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Hyd_LastTime, number)","-","0","max","0.5","min","sp10","(E:SIMULATION TIME, seconds)","(>L:Lovis_Hyd_LastTime, number)","(A:GENERAL ENG RPM:1, rpm)","600",">","(A:GENERAL ENG RPM:2, rpm)","600",">","or","(L:Lovis_Hyd_Fluid_Pct, number)","30",">","and","(L:FlapSelector, bool)","(L:FlapHandle, number)","1","!=","and","and","(L:FlapHandle, number)","0","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","0.1","<=","and","(L:FlapHandle, number)","2","==","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","99.9",">=","and","or","(L:FlapHandle, number)","2","==","(A:AIRSPEED INDICATED, mph)","112",">","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(L:Lovis_FlapRelief_MaxPct, number)","0.1","-",">=","and","or","!","and","(A:GEAR LEFT POSITION, percent)","1","<","(A:GEAR LEFT POSITION, percent)","99",">","or","and","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","(A:FLAPS HANDLE PERCENT, percent)","-","abs","1","<=","and",{"yes":["(L:Lovis_Hyd_BypassTimer, number)","l10","+","(>L:Lovis_Hyd_BypassTimer, number)","(L:Lovis_Hyd_BypassTimer, number)","15.0",">",{"yes":["(L:Lovis_Wear_Hyd_Health, number)","0.03","l10","*","-","(L:Lovis_Wear_Hyd_Health, number)","10.0","min","0","max","max","(>L:Lovis_Wear_Hyd_Health, number)","(L:Lovis_Hyd_Fluid_Pct, number)","0.02","l10","*","-","10.0","max","(>L:Lovis_Hyd_Fluid_Pct, number)","(L:Lovis_Fault_Sys, number)","4","|","(>L:Lovis_Fault_Sys, number)"],"no":[]}],"no":["0","(>L:Lovis_Hyd_BypassTimer, number)"]}]},{"kind":"maintenance","frequency":10,"code":["(E:SIMULATION TIME, seconds)","(L:Lovis_Last_SimTime, number)","-","0","max","0.5","min","sp0","(E:SIMULATION TIME, seconds)","(>L:Lovis_Last_SimTime, number)","(L:Lovis_FailureEffects_Freeze, bool)","(>L:Lovis_FailureEffects_Maintenance_Ack, bool)","(L:Lovis_Persistence_Ready, bool)","(E:SIMULATION TIME, seconds)","5",">","or",{"yes":["(L:Lovis_Eng1_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng1_Oil_Gal, number)"],"no":[]},"(L:Lovis_Eng2_Oil_Gal, number)","0","<",{"yes":["29.0","(>L:Lovis_Eng2_Oil_Gal, number)"],"no":[]},"(L:Lovis_Hyd_Fluid_Pct, number)","0","<",{"yes":["100.0","(>L:Lovis_Hyd_Fluid_Pct, number)"],"no":[]},"(L:Lovis_Wear_Eng1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng1_Health, number)"],"no":[]},"(L:Lovis_Wear_Eng2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Eng2_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop1_Health, number)"],"no":[]},"(L:Lovis_Wear_Prop2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Prop2_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen1_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen1_Health, number)"],"no":[]},"(L:Lovis_Wear_Gen2_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gen2_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Flap_Health, number)"],"no":[]},"(L:Lovis_Wear_Gear_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Gear_Health, number)"],"no":[]},"(L:Lovis_Wear_Hyd_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Hyd_Health, number)"],"no":[]},"(L:Lovis_Wear_Brakes_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Brakes_Health, number)"],"no":[]},"(L:Lovis_Wear_Vac_Health, number)","0","<",{"yes":["100.0","(>L:Lovis_Wear_Vac_Health, number)"],"no":[]},"(L:Lovis_Wear_Flap_Health, number)","40","<","(A:TRAILING EDGE FLAPS LEFT PERCENT, percent)","5",">","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Hydraulics_Enabled, bool)","!","or","!","and",{"yes":["0","(>K:FLAPS_SET)"],"no":[]},"0","(>L:Lovis_Fail_Gen1_Applied, bool)","0","(>L:Lovis_Fail_Gen2_Applied, bool)","(L:Lovis_Fail_Vac, bool)","(L:Lovis_Fail_Vac_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","1","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_Vac, bool)","!","(L:Lovis_Fail_Vac_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Vacuum_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_VACUUM_FAILURE)","0","(>L:Lovis_Fail_Vac_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","(L:Lovis_Fail_BrakeL_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeL, bool)","!","(L:Lovis_Fail_BrakeL_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_LEFT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeL_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","(L:Lovis_Fail_BrakeR_Applied, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","!","or","!","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","1","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]},"(L:Lovis_Fail_BrakeR, bool)","!","(L:Lovis_Fail_BrakeR_Applied, bool)","and","(L:Lovis_FailureEffects_Freeze, bool)","!","and","(L:Lovis_FailureEffects_Disabled, bool)","!","and","(L:Lovis_FaultEffects_Brakes_Enabled, bool)","and",{"yes":["1","(>K:TOGGLE_RIGHT_BRAKE_FAILURE)","0","(>L:Lovis_Fail_BrakeR_Applied, bool)"],"no":[]}],"no":[]}]}],"relocated":[{"kind":"electrical","start":77554,"end":83962},{"kind":"internal","start":100014,"end":107153},{"kind":"hydraulic","start":155556,"end":157068},{"kind":"maintenance","start":175936,"end":181563}]}}};
(function(root) {
    "use strict";
    var requestEvent="LOVIS_AUTOMATIC_OWNER_20261122_REQUEST_V1";
    var responseEvent="LOVIS_AUTOMATIC_OWNER_20261122_RESPONSE_V1";
    var api={current:null};
    var generatorAuthorizationLifetime=60000;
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
        this.mode="open";this.initial=null;this.lastReceipt=null;this.controlTimer=0;
        this.controlReady=false;this.fuelRestorePending=null;this.fuelRestoreWait=0;this.failure="";
        this.makeOwner();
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
                return self.rpc(options.mode==="create"?"create":"open",
                    options.mode==="create"?{confirmCreate:true,state:options.initial}:{});
            },
            project:async function(){await self.rpc("project",{});},
            beginFrame:async function() {
                var receipt=await self.rpc("begin",{});
                if(typeof receipt.simulationTime!=="number"||!Number.isFinite(receipt.simulationTime)||
                    typeof receipt.clearRequested!=="boolean")error("invalid_frame_inputs");
                self.time=receipt.simulationTime;self.clear=receipt.clearRequested;
            },
            readCheckpoint:async function(){return self.rpc("checkpoint_read",{});},
            clearRequested:function(){return self.clear;},
            xml:function(owner,dt){self.scheduler.tick(owner,dt);},
            controls:function(owner,dt){return self.controls(owner,dt);},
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
            close:async function(){await self.rpc("close",{});}
        },this.programs.metadata);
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
            battery_service_preflight_failed:18,invalid_native_battery_charge:19};
        var code=Object.prototype.hasOwnProperty.call(codes,this.firstFailure)?codes[this.firstFailure]:
            this.firstFailure.indexOf("invalid_legacy_fuel_selector:")===0?11:99;
        try {
            var diagnostic=root.SimVar.SetSimVarValue("L:Lovis_Persistence_Stop_Reason","number",code);
            if(diagnostic&&typeof diagnostic.then==="function")
                diagnostic.then(function(){},function(error){console.error("LoVis could not publish stop diagnostic",error);});
        } catch(error) {console.error("LoVis could not publish stop diagnostic",error);}
    };
    Driver.prototype.controls=function(owner,dt) {
        if(this.controlReady)return true;
        if(this.fuelRestorePending) {
            if(!owner.get("SIM ON GROUND","bool")||!owner.get("BRAKE PARKING INDICATOR","bool")||
                Math.abs(owner.get("GROUND VELOCITY","mph"))>1||
                owner.get("GENERAL ENG RPM:1","rpm")!==0||owner.get("GENERAL ENG RPM:2","rpm")!==0||
                owner.get("GENERAL ENG STARTER:1","bool")||owner.get("GENERAL ENG STARTER:2","bool")||
                owner.get("GENERAL ENG STARTER ACTIVE:1","bool")||owner.get("GENERAL ENG STARTER ACTIVE:2","bool")||
                owner.get("GENERAL ENG COMBUSTION:1","bool")||owner.get("GENERAL ENG COMBUSTION:2","bool"))
                error("fuel_selector_restore_interrupted");
            this.fuelRestorePending.forEach(function(item) {
                var expected=this.fuelRestorePhase==="prepared"?item.previous:item.position;
                if(owner.get(item.local,"number")!==expected)error("fuel_selector_restore_interrupted");
            },this);
            var confirmed=this.fuelRestorePending.every(function(item) {
                return item.native.indexOf(owner.get(item.selector,"number"))!==-1;
            });
            if(this.fuelRestorePhase==="prepared") {
                if(owner.state.log.indexOf(this.fuelRestoreMarker)===-1)
                    error("fuel_selector_restore_journal_unavailable");
                var remaining=this.fuelRestorePending.filter(function(item) {
                    return item.native.indexOf(owner.get(item.selector,"number"))===-1;
                });
                if(!remaining.length) {
                    this.fuelRestorePending.forEach(function(item) {
                        owner.set(item.local,"number",item.position);
                    });
                    var completed=this.gauge.eventLog.indexOf(this.fuelRestoreMarker);
                    if(completed<0)error("fuel_selector_restore_journal_unavailable");
                    this.gauge.eventLog.splice(completed,1);
                    owner.set("L:Lovis_Log_Count","number",this.gauge.eventLog.length);
                    this.fuelRestorePending=null;this.controlReady=true;this.gauge.cockpitRestored=true;
                    return false;
                }
                this.fuelRestorePending.forEach(function(item) {
                    owner.set(item.local,"number",item.position);
                });
                this.fuelRestorePending=remaining;
                remaining.forEach(function(item) {
                    owner.set(item.event,"number",item.eventValue);
                });
                this.fuelRestorePhase="dispatched";
                return false;
            }
            if(confirmed) {
                var marker=this.gauge.eventLog.indexOf(this.fuelRestoreMarker);
                if(marker<0)error("fuel_selector_restore_journal_unavailable");
                this.gauge.eventLog.splice(marker,1);
                owner.set("L:Lovis_Log_Count","number",this.gauge.eventLog.length);
                this.fuelRestorePending=null;this.controlReady=true;this.gauge.cockpitRestored=true;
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
                var safeFuelRestore=owner.get("BRAKE PARKING INDICATOR","bool")&&
                    Math.abs(owner.get("GROUND VELOCITY","mph"))<=1&&
                    owner.get("GENERAL ENG RPM:1","rpm")===0&&owner.get("GENERAL ENG RPM:2","rpm")===0&&
                    !owner.get("GENERAL ENG STARTER:1","bool")&&!owner.get("GENERAL ENG STARTER:2","bool")&&
                    !owner.get("GENERAL ENG STARTER ACTIVE:1","bool")&&!owner.get("GENERAL ENG STARTER ACTIVE:2","bool");
                var pending=[],routing=[
                    {event:0,native:[0]},{event:6,native:[4,6]},{event:19,native:[2,19]},
                    {event:20,native:[3,20]},{event:7,native:[5,7]}
                ];
                this.gauge.lvarControls.forEach(function(control) {
                    var saved=this.gauge.readStore(control.key);
                    if(saved!==null&&saved!==undefined&&saved!=="") {
                        var value=parseFloat(saved);
                        if(!Number.isFinite(value))error("invalid_legacy_control:"+control.key);
                        var engine=control.name==="L:LeftFuelSelector"?1:control.name==="L:RightFuelSelector"?2:0;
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
                            if(route.native.indexOf(owner.get(selector,"number"))===-1) {
                                pending.push({local:control.name,position:value,selector:selector,native:route.native,
                                    previous:owner.get(control.name,"number"),
                                    event:engine===1?"K:FUEL_SELECTOR_SET":"K:FUEL_SELECTOR_2_SET",eventValue:route.event});
                            } else owner.set(control.name,"number",value);
                            return;
                        }
                        owner.set(control.name,"number",value);
                    }
                },this);
                if(pending.length) {
                    if(this.gauge.eventLog.length>=250)error("fuel_selector_restore_journal_full");
                    this.fuelRestoreMarker="LOVIS_FUEL_RESTORE:"+this.token+":ACTIVE";
                    this.gauge.eventLog.push(this.fuelRestoreMarker);
                    owner.set("L:Lovis_Log_Count","number",this.gauge.eventLog.length);
                    this.fuelRestorePending=pending;this.fuelRestorePhase="prepared";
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
            driver_probe:"driver_probe",driver_probe_answer:"driver_probe_answered",
            generator_prepare:"generator_prepare",generator_prepare_answer:"generator_prepare_answered",
            generator_recovery_prepare:"generator_recovery_prepare",generator_execute:"generator_execute",
            generator_execute_answer:"generator_execute_answered",
            generator_clock_probe:"generator_clock_ready",
            checkpoint_read:"checkpoint_read",journal_review:"journal_review",
            clear_request:"clear_requested",initialize_record:"record_initialized"}[operation];
        if(operation==="log_read"&&receipt.status==="log_unavailable")return receipt;
        if(operation==="checkpoint_read"&&receipt.status==="checkpoint_read_busy"&&this instanceof LogClient)
            return receipt;
        if(receipt.status!==expected)error(receipt.status||"missing_operation_status");
        return receipt;
    };
    Driver.prototype.start=async function(mode,initial) {
        this.starting=true;
        try {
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
        }finally{this.starting=false;}
    };
    Driver.prototype.pump=function(dt) {
        if(api.current!==this||this.starting)return;
        if(this.restart&&!this.owner.pending) {
            this.restart=false;this.time=0;this.makeOwner();this.controlReady=false;this.controlTimer=0;this.queue=0;
            this.gauge.wasAirborne=false;this.gauge.enginesWereRunning=false;this.gauge.currentLegHrs=0;
            this.gauge.lastCht1=null;this.gauge.lastCht2=null;
        }
        if(this.owner.phase==="disabled") {
            try {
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
                    self.gauge.lvarControls.forEach(function(control){
                        self.gauge.writeStore(control.key,self.read(control.name,"number").toFixed(2));
                    });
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
    LogClient.prototype.initialize=async function() {
        var receipt=await this.read();
        if(receipt.status!=="log_unavailable")error("existing_owner_initialization_refused");
        return this.rpc("initialize_record",{confirmNewAircraft:true});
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
        this.takeoffPowerSeconds = [0, 0];
        this.takeoffRecoverySeconds = [0, 0];
        this.propOverspeedSeconds = [0, 0];
        this.eventLog = [];
        this.preflightSigned = false;
        this.extendedAirborne = false;
        this.previousFuelQuantities = null;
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

    // Gust locks, pitot covers and yoke bungee: installed when a visit loads parked with engines stopped,
    // removed or reinstalled from the EFB, and cleared once airborne. Separate from the Duckworks chocks.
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
        try {
            const ground = this.preheatRead("SIM ON GROUND", "bool");
            if (ground !== 0 && ground !== 1) throw new Error("invalid_gust_lock_ground_state");
            if (!this.gustLocks) {
                const ready = this.preheatRead("L:Lovis_Persistence_Ready", "number");
                if (ready !== 1 && ready !== 2) {
                    if (!this.gustLocksCleared) {
                        await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Installed", "number", 0);
                        await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Status", "number", 0);
                        this.gustLocksCleared = true;
                    }
                    return;
                }
                this.gustLocks = { installed: this.gustLockParked(true) ? 1 : 0 };
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Request", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Receipt", "number", 0);
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Installed", "number", this.gustLocks.installed);
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Status", "number", 1);
                return;
            }
            const request = this.preheatRead("L:Lovis_Gust_Locks_Request", "number");
            if (!Number.isInteger(request) || request < 0 || request > 2) throw new Error("invalid_gust_lock_request");
            let installed = this.gustLocks.installed, status = 1;
            if (request) {
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Request", "number", 0);
                if (request === 1 ? this.gustLockParked(true) : this.gustLockParked(false)) installed = request === 1 ? 1 : 0;
                else status = -1;
            }
            if (!ground) installed = 0;
            if (installed !== this.gustLocks.installed || request) {
                this.gustLocks.installed = installed;
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Installed", "number", installed);
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Status", "number", status);
                if (request) {
                    this.gustLocksReceipt++;
                    await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Receipt", "number", this.gustLocksReceipt);
                }
            }
        } catch (error) {
            this.gustLocksFailed = true;
            console.error("LoVis gust lock update failed", error);
            try {
                await SimVar.SetSimVarValue("L:Lovis_Gust_Locks_Status", "number", 5);
            } catch (writeError) {
                console.error("LoVis gust lock status could not be written", writeError);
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
            // Inspection sign-offs do not repair components or change their failure probability.
            let hourlyProb = 0.015;
            let tickProb = 1.0 - Math.pow(1.0 - Math.min(0.85, hourlyProb), dtHrs);
            if (Math.random() < tickProb) {
                let roll = Math.random() * 100;
                if (roll < 30) {
                    this.clampVar("L:Lovis_Hyd_Fluid_Pct", -25.0, 20, 100);
                    this.clampVar("L:Lovis_Wear_Hyd_Health", -10.0, 10, 100);
                    this.addFaultBit("L:Lovis_Fault_Sys", 4);
                } else if (roll < 40) {
                    this.triggerExtendedFault(Math.floor(Math.random() * 5), Math.random() < 0.5 ? 1 : 2,
                        Math.random() < 0.5 ? 256 : 512);
                } else if (roll < 50) {
                    // Generator faults are suspended until native power can be reconciled safely.
                } else if (roll < 65) {
                    let p = Math.random() < 0.5 ? 1 : 2;
                    this._automaticOwner.set("L:Lovis_Fail_EngFPump" + p, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + p, 32);
                } else if (roll < 80) {
                    this._automaticOwner.set("L:Lovis_Fail_Vac", "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 8);
                } else if (onGround) {
                    let side = Math.random() < 0.5 ? "L" : "R";
                    this._automaticOwner.set("L:Lovis_Fail_Brake" + side, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Sys", 16);
                } else {
                    let e = Math.random() < 0.5 ? 1 : 2;
                    this._automaticOwner.set("L:Lovis_Fail_Eng" + e, "bool", 1);
                    this.addFaultBit("L:Lovis_Fault_Eng" + e, 2);
                }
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
            add("Fuel_" + key + "_Water_Ml", 0.5 * hours * humidity * headspace + added * 0.1);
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
     if (fireDoor && extPull && !co2Used) {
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
