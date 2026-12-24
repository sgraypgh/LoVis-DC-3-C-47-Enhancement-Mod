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
