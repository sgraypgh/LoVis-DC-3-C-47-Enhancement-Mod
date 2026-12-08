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
