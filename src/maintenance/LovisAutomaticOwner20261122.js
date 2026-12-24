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
