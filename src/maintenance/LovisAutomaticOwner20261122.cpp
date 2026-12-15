#include "LovisControlArchiveOwner-store.h"
#include <MSFS\MSFS.h>
#include <MSFS\MSFS_CommBus.h>
#include <MSFS\MSFS_Vars.h>
#include <MSFS\MSFS_Events.h>
#include <MSFS\Legacy\gauges.h>
#include <SimConnect.h>
#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>
#include <wasi/api.h>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <limits>
#include <string>
#include <utility>
#include <vector>

namespace {
const char* requestEvent="LOVIS_AUTOMATIC_OWNER_20261122_REQUEST_V1";
const char* responseEvent="LOVIS_AUTOMATIC_OWNER_20261122_RESPONSE_V1";
constexpr uint64_t generatorDispatchMaxAgeMs=2000,generatorClockSkewMs=10;
lovis::StateStore store("\\work\\LovisAutomaticOwner20261122_");
lovis::StateStore fuelJournal("\\work\\LovisFuelRestoreJournalV1_","\\work\\LovisAutomaticOwner20261122_");
lovis::StateStore fuelLegacyReview("\\work\\LovisFuelLegacyReviewV1_","\\work\\LovisAutomaticOwner20261122_");
lovis::StateStore parkedJournal("\\work\\LovisParkedLeakJournalV1_","\\work\\LovisAutomaticOwner20261122_");
lovis::AircraftState working{};
lovis::StoredState saved{};
std::string title,incarnation;
unsigned epoch=1;
uint64_t sequence=0;
bool bus=false,statusRegistered=false,busy=false,active=false,fenced=false;
HANDLE parkingConnection=0;
bool parkingDefinition=false;
bool projected=false,awaitingCommit=false;
bool fuelRestoreDispatched=false;
std::string pendingClear,appliedClear,rejectedClear;
std::string pendingGeneratorId,pendingGeneratorClient;
std::vector<std::pair<std::string,std::string>> generatorRequests;
std::vector<std::string> pendingClearLog;
double simulationTime=0;
double lastTime=-1;
struct NativeControl {
    const char* event;int id;const char* variable;const char* unit;int index=-1;
    double maximum=1,previousMaximum=1;bool fractional=false;
    const char* position=nullptr;double positionMaximum=0;const char* contact=nullptr;
};
const NativeControl* nativeControl(const std::string& name) {
    static const NativeControl controls[]={
        {"K:COWLFLAP1_SET",KEY_COWLFLAP1_SET,"RECIP ENG COWL FLAP POSITION","percent",1,16383,100,true,"DC3_lever_cowl_flaps0",3},
        {"K:COWLFLAP2_SET",KEY_COWLFLAP2_SET,"RECIP ENG COWL FLAP POSITION","percent",2,16383,100,true,"DC3_lever_cowl_flaps1",3},
        {"K:ANTI_ICE_GRADUAL_SET_ENG1",KEY_ANTI_ICE_GRADUAL_SET_ENG1,"GENERAL ENG ANTI ICE POSITION","percent",1,16384,100,true,"CarbHeatLock",1},
        {"K:ANTI_ICE_GRADUAL_SET_ENG2",KEY_ANTI_ICE_GRADUAL_SET_ENG2,"GENERAL ENG ANTI ICE POSITION","percent",2,16384,100,true,"CarbHeatLock",1},
        {"K:MAGNETO1_SET",KEY_MAGNETO1_SET,"RECIP ENG LEFT MAGNETO","bool",1,3,3,false,"Duckworks_Switch_Magneto_1",3,"RECIP ENG RIGHT MAGNETO"},
        {"K:MAGNETO2_SET",KEY_MAGNETO2_SET,"RECIP ENG LEFT MAGNETO","bool",2,3,3,false,"Duckworks_Switch_Magneto_2",3,"RECIP ENG RIGHT MAGNETO"},
        {"K:ELECT_FUEL_PUMP1_SET",KEY_ELECT_FUEL_PUMP1_SET,"GENERAL ENG FUEL PUMP SWITCH","bool",1},
        {"K:ELECT_FUEL_PUMP2_SET",KEY_ELECT_FUEL_PUMP2_SET,"GENERAL ENG FUEL PUMP SWITCH","bool",2},
        {"K:WINDSHIELD_DEICE_SET",KEY_WINDSHIELD_DEICE_SET,"WINDSHIELD DEICE SWITCH","bool"},
        {"K:TOGGLE_STRUCTURAL_DEICE",KEY_TOGGLE_STRUCTURAL_DEICE,"STRUCTURAL DEICE SWITCH","bool"},
        {"K:TOGGLE_TAILWHEEL_LOCK",KEY_TOGGLE_TAILWHEEL_LOCK,"TAILWHEEL LOCK ON","bool",1},
        {"K:ATTITUDE_CAGE_BUTTON",FS_EVENT_INVALID_ID,"ATTITUDE CAGE","bool"},
        {"A:TRANSPONDER STATE:1",FS_EVENT_INVALID_ID,"TRANSPONDER STATE","enum",1,5,5},
        {"K:MARKER_BEACON_SENSITIVITY_HIGH",KEY_MARKER_BEACON_SENSITIVITY_HIGH,"MARKER BEACON SENSITIVITY HIGH","bool"},
        {"K:MARKER_SOUND_SET",KEY_MARKER_SOUND_SET,"MARKER SOUND","bool",-1,1,1,false,"Duckworks_Switch_Audio_MARKER_Sound",2},
        {"K:RADIO_ADF_IDENT_ENABLE",KEY_RADIO_ADF_IDENT_ENABLE,"ADF SOUND","bool",1,1,1,false,"Duckworks_Switch_Audio_ADF_Sound",2},
        {"K:RADIO_ADF_IDENT_DISABLE",KEY_RADIO_ADF_IDENT_DISABLE,"ADF SOUND","bool",1,1,1,false,"Duckworks_Switch_Audio_ADF_Sound",2},
        {"K:RADIO_DME1_IDENT_ENABLE",KEY_RADIO_DME1_IDENT_ENABLE,"DME SOUND","bool",1,1,1,false,"Duckworks_Switch_Audio_DME_Sound",2},
        {"K:RADIO_DME1_IDENT_DISABLE",KEY_RADIO_DME1_IDENT_DISABLE,"DME SOUND","bool",1,1,1,false,"Duckworks_Switch_Audio_DME_Sound",2},
        {"K:RADIO_VOR1_IDENT_ENABLE",KEY_RADIO_VOR1_IDENT_ENABLE,"NAV SOUND","bool",1,1,1,false,"Duckworks_Switch_NAV_1Sound",2},
        {"K:RADIO_VOR1_IDENT_DISABLE",KEY_RADIO_VOR1_IDENT_DISABLE,"NAV SOUND","bool",1,1,1,false,"Duckworks_Switch_NAV_1Sound",2},
        {"K:RADIO_VOR2_IDENT_ENABLE",KEY_RADIO_VOR2_IDENT_ENABLE,"NAV SOUND","bool",2,1,1,false,"Duckworks_Switch_NAV_2Sound",2},
        {"K:RADIO_VOR2_IDENT_DISABLE",KEY_RADIO_VOR2_IDENT_DISABLE,"NAV SOUND","bool",2,1,1,false,"Duckworks_Switch_NAV_2Sound",2},
        {"K:LIGHT_POTENTIOMETER_3_SET",KEY_LIGHT_POTENTIOMETER_3_SET,"LIGHT POTENTIOMETER","percent",3,100,100,true},
        {"K:LIGHT_POTENTIOMETER_5_SET",KEY_LIGHT_POTENTIOMETER_5_SET,"LIGHT POTENTIOMETER","percent",5,100,100,true},
        {"K:LIGHT_POTENTIOMETER_6_SET",KEY_LIGHT_POTENTIOMETER_6_SET,"LIGHT POTENTIOMETER","percent",6,100,100,true},
        {"K:LIGHT_POTENTIOMETER_21_SET",KEY_LIGHT_POTENTIOMETER_21_SET,"LIGHT POTENTIOMETER","percent",21,100,100,true},
        {"K:LIGHT_POTENTIOMETER_22_SET",KEY_LIGHT_POTENTIOMETER_22_SET,"LIGHT POTENTIOMETER","percent",22,100,100,true},
        {"K:COM1_VOLUME_SET",KEY_COM1_VOLUME_SET,"COM VOLUME","percent",1,100,100,true},
        {"K:COM2_VOLUME_SET",KEY_COM2_VOLUME_SET,"COM VOLUME","percent",2,100,100,true},
        {"K:NAV1_VOLUME_SET_EX1",KEY_NAV1_VOLUME_SET_EX1,"NAV VOLUME","percent",1,100,100,true},
        {"K:NAV2_VOLUME_SET_EX1",KEY_NAV2_VOLUME_SET_EX1,"NAV VOLUME","percent",2,100,100,true},
        {"K:ADF_VOLUME_SET",KEY_ADF_VOLUME_SET,"ADF VOLUME","percent",1,100,100,true}
    };
    for(auto& control:controls)if(name==control.event)return &control;
    return nullptr;
}
struct Output {
    std::string name;FsUnitId unit;int id;double value;bool event;bool battery=false;
    bool guardedControl=false;double previous=0;int guardId=-1;
    bool shipSwitch=false;bool avionicsSwitch=false;bool generatorSwitch=false;
    double switchPrevious=0;bool inputEvent=false;bool nativeGuard=false;double nativePrevious=0;
    bool fuelGuard=false;bool fuelLocalGuard=false;int fuelEngine=0;
    const NativeControl* nativeControl=nullptr;
    bool nativeWrite=false;
};
int keyId(const std::string& name) {
    struct Key { const char* name;int id; };
    const Key keys[]={
        {"K:FUEL_SELECTOR_SET",KEY_FUEL_SELECTOR_SET},{"K:FUEL_SELECTOR_2_SET",KEY_FUEL_SELECTOR_2_SET},
        {"K:COWLFLAP1_SET",KEY_COWLFLAP1_SET},{"K:COWLFLAP2_SET",KEY_COWLFLAP2_SET},
        {"K:FLAPS_SET",KEY_FLAPS_SET},{"K:PITOT_HEAT_OFF",KEY_PITOT_HEAT_OFF},
        {"K:BATTERY1_SET",KEY_BATTERY1_SET},
        {"K:AVIONICS_MASTER_SET",KEY_AVIONICS_MASTER_SET},
        {"K:ALTERNATOR_ON",KEY_ALTERNATOR_ON},{"K:ALTERNATOR_OFF",KEY_ALTERNATOR_OFF},
        {"K:TOGGLE_LEFT_BRAKE_FAILURE",KEY_TOGGLE_LEFT_BRAKE_FAILURE},
        {"K:TOGGLE_RIGHT_BRAKE_FAILURE",KEY_TOGGLE_RIGHT_BRAKE_FAILURE},
        {"K:TOGGLE_VACUUM_FAILURE",KEY_TOGGLE_VACUUM_FAILURE},
        {"K:LIGHT_POTENTIOMETER_2_SET",KEY_LIGHT_POTENTIOMETER_2_SET},
        {"K:LIGHT_POTENTIOMETER_6_SET",KEY_LIGHT_POTENTIOMETER_6_SET},
        {"K:LIGHT_POTENTIOMETER_7_SET",KEY_LIGHT_POTENTIOMETER_7_SET},
        {"K:LIGHT_POTENTIOMETER_8_SET",KEY_LIGHT_POTENTIOMETER_8_SET},
        {"K:LIGHT_POTENTIOMETER_9_SET",KEY_LIGHT_POTENTIOMETER_9_SET},
        {"K:LIGHT_POTENTIOMETER_10_SET",KEY_LIGHT_POTENTIOMETER_10_SET}};
    for(auto& key:keys)if(name==key.name)return key.id;
    if(auto control=nativeControl(name))return control->id;
    return FS_EVENT_INVALID_ID;
}
bool supported(const std::string& value) {
    const char* names[]={
        "Douglas DC-3 Eastern N18124 - Pax Classic","Douglas DC-3 Eastern N18124 - Pax Retrofit",
        "Douglas DC-3 Northwest Airlines 1945","Douglas DC-3 Northwest Airlines 1945 Retrofit",
        "Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic",
        "Douglas DC-3 Pennsylvania Central NC25693 - Pax Retrofit",
        "Douglas DC-3 JK_C-47_NATS","LoVis DC-3 Classic","LoVis DC-3 Retrofit",
        "LoVis C-47 Classic","LoVis C-47 Retrofit"};
    for(auto name:names)if(value==name)return true;
    for(auto prefix:{"LoVis DC-3 - ","LoVis C-47 - "}) {
        const size_t length=std::strlen(prefix);
        if(value.compare(0,length,prefix)!=0)continue;
        for(auto suffix:{" - Classic"," - Retrofit"}) {
            const size_t endLength=std::strlen(suffix);
            if(value.size()>length+endLength&&
                value.compare(value.size()-endLength,endLength,suffix)==0)return true;
        }
    }
    const char* imported[]={
        "LOVIS_IMPORT_V1_DC3_CLASSIC_","LOVIS_IMPORT_V1_DC3_RETROFIT_",
        "LOVIS_IMPORT_V1_C47_CLASSIC_","LOVIS_IMPORT_V1_C47_RETROFIT_"};
    for(auto prefix:imported) {
        const size_t length=std::strlen(prefix);
        if(value.size()!=length+64||value.compare(0,length,prefix)!=0)continue;
        if(std::all_of(value.begin()+length,value.end(),[](char c) {
            return (c>='0'&&c<='9')||(c>='a'&&c<='f');
        }))return true;
    }
    return false;
}
std::string text(const rapidjson::Value& value) {
    return {value.GetString(),value.GetStringLength()};
}
bool exact(const rapidjson::Value& value,std::initializer_list<const char*> names) {
    if(!value.IsObject()||value.MemberCount()!=names.size())return false;
    for(auto name:names) {
        unsigned matches=0;
        for(auto it=value.MemberBegin();it!=value.MemberEnd();++it)
            if(it->name.IsString()&&text(it->name)==name)++matches;
        if(matches!=1)return false;
    }
    return true;
}
bool actualTitle(std::string& actual) {
    char buffer[1026];std::memset(buffer,0xff,sizeof(buffer));
    auto id=fsVarsGetAVarId("TITLE");
    if(id==FS_VAR_INVALID_ID||id==FS_VAR_AVAR_NONE||
        fsVarsAVarBufferGet(id,FS_INVALID_UNIT,{},buffer,sizeof(buffer),FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE)
        return false;
    auto end=static_cast<const char*>(std::memchr(buffer,0,sizeof(buffer)));
    if(!end)return false;
    actual.assign(buffer,end-buffer);return supported(actual);
}
struct Context { unsigned epoch;std::string title; };
bool current(void* raw) {
    auto& context=*static_cast<Context*>(raw);
    std::string actual;
    return !fenced&&context.epoch==epoch&&actualTitle(actual)&&actual==context.title&&context.epoch==epoch;
}
bool ownerReady(Context& context) {
    if(!active||!projected||context.title!=title||!current(&context))return false;
    auto variable=fsVarsGetLVarId("Lovis_Persistence_Ready"),unit=fsVarsGetUnitId("number");
    double value;
    return variable!=FS_VAR_INVALID_ID&&unit!=FS_INVALID_UNIT&&
        fsVarsLVarGet(variable,unit,&value)==FS_VAR_ERROR_NONE&&value==2&&current(&context);
}
bool readAVar(const char* name,const char* unitName,int first,int second,double& value) {
    const auto variable=fsVarsGetAVarId(name),unit=fsVarsGetUnitId(unitName);
    if(variable==FS_VAR_INVALID_ID||variable==FS_VAR_AVAR_NONE||unit==FS_INVALID_UNIT)return false;
    FsVarParamVariant entries[2]{};
    FsVarParamArray params{};
    if(first>=0) {
        entries[0].type=FsVarParamTypeInteger;entries[0].intValue=first;
        params.array=entries;params.size=1;
        if(second>=0) {
            entries[1].type=FsVarParamTypeInteger;entries[1].intValue=second;params.size=2;
        }
    }
    return fsVarsAVarGet(variable,unit,params,&value,FS_OBJECT_ID_USER_AIRCRAFT)==FS_VAR_ERROR_NONE&&
        std::isfinite(value);
}
bool readNativeControl(const NativeControl& control,double& value) {
    if(!readAVar(control.variable,control.unit,control.index,-1,value))return false;
    if(control.contact) {
        double other;
        if(!readAVar(control.contact,"bool",control.index,-1,other)||
            (value!=0&&value!=1)||(other!=0&&other!=1))return false;
        value=value*2+other;
    }
    return true;
}
int fuelPosition(double selector) {
    if(selector==0)return 0;
    if(selector==4||selector==6)return 1;
    if(selector==2||selector==19)return 2;
    if(selector==3||selector==20)return 3;
    if(selector==5||selector==7)return 4;
    return -1;
}
bool readFuelLocal(int engine,double& value) {
    const auto variable=fsVarsGetLVarId(engine==1?"LeftFuelSelector":"RightFuelSelector");
    const auto unit=fsVarsGetUnitId("number");
    return variable!=FS_VAR_INVALID_ID&&unit!=FS_INVALID_UNIT&&
        fsVarsLVarGet(variable,unit,&value)==FS_VAR_ERROR_NONE&&std::isfinite(value);
}
bool writeShipCharge(Context& context,double value) {
    if(!supported(context.title)||!current(&context)||!std::isfinite(value)||value<0||value>100)
        return false;
    const auto variable=fsVarsGetAVarId("ELECTRICAL BATTERY LEVEL"),unit=fsVarsGetUnitId("percent");
    if(variable==FS_VAR_INVALID_ID||variable==FS_VAR_AVAR_NONE||unit==FS_INVALID_UNIT)return false;
    FsVarParamVariant index{};index.type=FsVarParamTypeInteger;index.intValue=1;
    FsVarParamArray parameters{};parameters.size=1;parameters.array=&index;
    if(!current(&context)||fsVarsAVarSet(variable,unit,parameters,value,FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE||
        !current(&context))return false;
    double level,estimated;
    return readAVar("ELECTRICAL BATTERY LEVEL","percent",1,-1,level)&&
        readAVar("ELECTRICAL BATTERY ESTIMATED CAPACITY PCT","percent",1,-1,estimated)&&
        std::abs(level-value)<=0.001&&std::abs(estimated-value)<=0.001&&current(&context);
}
bool batteryServiceConditions(Context& context) {
    if(!supported(context.title)||!ownerReady(context))return false;
    const auto variable=fsVarsGetLVarId("Lovis_Service_Aircraft"),unit=fsVarsGetUnitId("bool");
    double value;
    if(variable==FS_VAR_INVALID_ID||unit==FS_INVALID_UNIT||
        fsVarsLVarGet(variable,unit,&value)!=FS_VAR_ERROR_NONE||value!=1)return false;
    if(!readAVar("MOTION SIMULATION","bool",-1,-1,value)||value!=1||
        !readAVar("SIM ON GROUND","bool",-1,-1,value)||value!=1||
        !readAVar("BRAKE PARKING INDICATOR","bool",-1,-1,value)||value!=1)return false;
    for(int engine=1;engine<=2;++engine) {
        if(!readAVar("GENERAL ENG RPM","rpm",engine,-1,value)||value<0||value>=50||
            !readAVar("GENERAL ENG COMBUSTION","bool",engine,-1,value)||value!=0||
            !readAVar("GENERAL ENG STARTER","bool",engine,-1,value)||value!=0||
            !readAVar("GENERAL ENG STARTER ACTIVE","bool",engine,-1,value)||value!=0)return false;
    }
    return current(&context);
}
bool fuelParkedConditions() {
    double value;
    if(!readAVar("MOTION SIMULATION","bool",-1,-1,value)||value!=1||
       !readAVar("SIM ON GROUND","bool",-1,-1,value)||value!=1||
       !readAVar("BRAKE PARKING INDICATOR","bool",-1,-1,value)||value!=1||
       !readAVar("GROUND VELOCITY","mph",-1,-1,value)||std::abs(value)>1)return false;
    for(int engine=1;engine<=2;++engine) {
        if(!readAVar("GENERAL ENG RPM","rpm",engine,-1,value)||value!=0||
           !readAVar("GENERAL ENG COMBUSTION","bool",engine,-1,value)||value!=0||
           !readAVar("GENERAL ENG STARTER","bool",engine,-1,value)||value!=0||
           !readAVar("GENERAL ENG STARTER ACTIVE","bool",engine,-1,value)||value!=0)return false;
    }
    return true;
}
bool fuelRestoreConditions(Context& context) {
    return fuelParkedConditions()&&ownerReady(context);
}
const char* parkedTankNames[]={"FUEL TANK CENTER QUANTITY","FUEL TANK LEFT MAIN QUANTITY",
    "FUEL TANK RIGHT MAIN QUANTITY","FUEL TANK CENTER2 QUANTITY"};
bool parkedFuelMatches(const std::array<double,4>& expected) {
    for(size_t i=0;i<4;++i) {
        double actual;
        if(!readAVar(parkedTankNames[i],"gallons",-1,-1,actual)||actual<0||
            std::abs(actual-expected[i])>0.001)return false;
    }
    return true;
}
bool parkedField(size_t i) {
    return i<2||(i>=54&&i<=64&&i%2==0)||i>=114;
}
bool fuelRecoveryContext(Context& context) {
    std::string actual;
    return context.epoch==epoch&&actualTitle(actual)&&actual==context.title&&context.epoch==epoch;
}
bool freshGeneratorDispatch(uint64_t sent) {
    __wasi_timestamp_t now=0;
    if(sent>9007199254740991ULL||
        __wasi_clock_time_get(__WASI_CLOCKID_REALTIME,1000000,&now)!=__WASI_ERRNO_SUCCESS)return false;
    const uint64_t milliseconds=now/1000000;
    return milliseconds<sent?sent-milliseconds<=generatorClockSkewMs:
        milliseconds-sent<=generatorDispatchMaxAgeMs;
}
bool poweredGeneratorConditions(Context& context) {
    struct Condition {const char* name;const char* unit;int first,second;double expected;bool positive;};
    const Condition common[]={
        {"SIM ON GROUND","bool",-1,-1,1,false},
        {"BRAKE PARKING INDICATOR","bool",-1,-1,1,false},
        {"ELECTRICAL MASTER BATTERY","bool",1,-1,1,false},
        {"ELECTRICAL MASTER BATTERY","bool",2,-1,0,false},
        {"EXTERNAL POWER ON","bool",1,-1,0,false},
        {"ELECTRICAL BUS VOLTAGE","volts",1,-1,0,true}};
    auto passes=[](const Condition& condition) {
        double value;
        return readAVar(condition.name,condition.unit,condition.first,condition.second,value)&&
            (condition.positive?value>0:value==condition.expected);
    };
    for(const auto& item:common)if(!passes(item))return false;
    for(int engine=1;engine<=2;++engine) {
        const int lineIndex=engine==1?4:6;
        const Condition inputs[]={
            {"GENERAL ENG RPM","rpm",engine,-1,0,true},
            {"GENERAL ENG COMBUSTION","bool",engine,-1,1,false},
            {"ENG FAILED","bool",engine,-1,0,false},
            {"GENERAL ENG MASTER ALTERNATOR","bool",engine,-1,1,false},
            {"ELECTRICAL GENERATOR SWITCH","bool",engine,-1,1,false},
            {"ELECTRICAL GENERATOR ACTIVE","bool",engine,-1,1,false},
            {"ELECTRICAL GENERATOR VOLTAGE","volts",engine,-1,0,true},
            {"ELECTRICAL GENERATOR AMPS","amps",engine,-1,0,true},
            {"LINE CONNECTION ON","bool",lineIndex,-1,1,false}};
        for(const auto& item:inputs)if(!passes(item))return false;
        const std::string number=std::to_string(engine);
        const std::string fields[]={"Lovis_Fail_Gen"+number,"Lovis_Fail_GenReg"+number,
            "Lovis_Gen"+number+"_Relay_Tripped","Lovis_Fail_Eng"+number,"Lovis_Fire_Eng"+number};
        const auto unit=fsVarsGetUnitId("bool");
        if(unit==FS_INVALID_UNIT)return false;
        for(const auto& name:fields) {
            const auto variable=fsVarsGetLVarId(name.c_str());
            double value;
            if(variable==FS_VAR_INVALID_ID||fsVarsLVarGet(variable,unit,&value)!=FS_VAR_ERROR_NONE||value!=0)
                return false;
        }
    }
    return ownerReady(context);
}
bool matchesLog(const rapidjson::Value& value,const std::vector<std::string>& log) {
    if(!value.IsArray()||value.Size()!=log.size())return false;
    for(size_t i=0;i<log.size();++i)
        if(!value[i].IsString()||text(value[i])!=log[i])return false;
    return true;
}
bool hasActiveGeneratorTest(const std::vector<std::string>& log) {
    const std::string prefix="LOVIS_GENERATOR_TEST:",suffix=":ACTIVE";
    for(const auto& entry:log)
        if(entry.size()>=prefix.size()+suffix.size()&&entry.compare(0,prefix.size(),prefix)==0&&
            entry.compare(entry.size()-suffix.size(),suffix.size(),suffix)==0)return true;
    return false;
}
bool hasActiveFuelRestore(const std::vector<std::string>& log) {
    const std::string prefix="LOVIS_FUEL_RESTORE:";
    for(const auto& entry:log)
        if(entry.compare(0,prefix.size(),prefix)==0)return true;
    return false;
}
std::vector<std::string> legacyFuelMarkers(const std::vector<std::string>& log) {
    std::vector<std::string> markers;
    const std::string prefix="LOVIS_FUEL_RESTORE:";
    for(const auto& entry:log)
        if(entry.compare(0,prefix.size(),prefix)==0)markers.push_back(entry);
    return markers;
}
bool emptyFuelJournal(const lovis::AircraftState& state,double status) {
    return state.values[0]==status&&
        std::all_of(state.values.begin()+1,state.values.end(),[](double value){return value==0;})&&
        std::all_of(state.controls.begin(),state.controls.end(),[](double value){return value==0;})&&
        state.log.empty();
}
bool reviewedFuelConditions(const rapidjson::Value& body,Context& context) {
    if(!fuelRecoveryContext(context)||!fuelParkedConditions())return false;
    for(int engine=1;engine<=2;++engine) {
        double native,local;
        const double expected=body[engine==1?"left":"right"].GetDouble();
        if(!std::isfinite(expected)||!readAVar("FUEL TANK SELECTOR","number",engine,-1,native)||
            native!=expected||fuelPosition(native)<0||!readFuelLocal(engine,local)||
            local!=fuelPosition(native)||!fuelRecoveryContext(context)||!fuelParkedConditions())return false;
    }
    return true;
}
bool finiteMembers(const rapidjson::Value& value) {
    if(!value.IsObject())return false;
    for(auto it=value.MemberBegin();it!=value.MemberEnd();++it)
        if(!it->value.IsNumber()||!std::isfinite(it->value.GetDouble()))return false;
    return true;
}
bool validGeneratorBaseline(const std::string& entry,const std::string& prefix,
                            uint64_t revision,const std::string& checksum) {
    if(entry.size()>1024||entry.compare(0,prefix.size(),prefix)!=0)return false;
    rapidjson::Document baseline;
    baseline.Parse<rapidjson::kParseValidateEncodingFlag|rapidjson::kParseFullPrecisionFlag>(
        entry.data()+prefix.size(),entry.size()-prefix.size());
    if(baseline.HasParseError()||
        !exact(baseline,{"version","owner","simulationTime","savedRevision","savedChecksum","source","generators"})||
        !baseline["version"].IsInt()||baseline["version"].GetInt()!=1||
        !baseline["owner"].IsString()||text(baseline["owner"])!=incarnation||
        !baseline["simulationTime"].IsNumber()||!std::isfinite(baseline["simulationTime"].GetDouble())||
        baseline["simulationTime"].GetDouble()<0||
        !baseline["savedRevision"].IsUint64()||baseline["savedRevision"].GetUint64()!=revision||
        !baseline["savedChecksum"].IsString()||text(baseline["savedChecksum"])!=checksum||
        !exact(baseline["source"],{"ground","brake","ship","cart","external","bus","batteryCurrent"})||
        !finiteMembers(baseline["source"])||!baseline["generators"].IsArray()||
        baseline["generators"].Size()!=2)return false;
    const auto& source=baseline["source"];
    if(source["ground"].GetDouble()!=1||source["brake"].GetDouble()!=1||
        source["ship"].GetDouble()!=1||source["cart"].GetDouble()!=0||
        source["external"].GetDouble()!=0||source["bus"].GetDouble()<=0)return false;
    size_t index=0;
    for(const auto& item:baseline["generators"].GetArray()) {
        if(!exact(item,{"name","rpm","combustion","engineFailure","customFailure","fire","master","switchPosition",
                        "generatorSwitch","active","amps","voltage","online","lineConnected",
                        "failure","regulator","relay","isolationEnabled","isolationState"})||
            !item["name"].IsString()||
            text(item["name"])!=(index==0?"LH_Alternator":"RH_Alternator"))return false;
        for(auto member=item.MemberBegin();member!=item.MemberEnd();++member) {
            if(text(member->name)=="name")continue;
            if(!member->value.IsNumber()||!std::isfinite(member->value.GetDouble()))return false;
        }
        if(item["rpm"].GetDouble()<=0||item["combustion"].GetDouble()!=1||
            item["engineFailure"].GetDouble()!=0||item["customFailure"].GetDouble()!=0||
            item["fire"].GetDouble()!=0||item["master"].GetDouble()!=1||
            item["generatorSwitch"].GetDouble()!=1||item["active"].GetDouble()!=1||
            item["amps"].GetDouble()<=0||item["voltage"].GetDouble()<=0||
            item["lineConnected"].GetDouble()!=1||
            item["failure"].GetDouble()!=0||item["regulator"].GetDouble()!=0||item["relay"].GetDouble()!=0||
            item["isolationEnabled"].GetDouble()!=1||item["isolationState"].GetDouble()!=0)return false;
        ++index;
    }
    return true;
}
bool parseState(const rapidjson::Value& value,lovis::AircraftState& state) {
    if(!exact(value,{"values","controls","log"})||
        !value["values"].IsArray()||value["values"].Size()!=lovis::StateFieldCount||
        !value["controls"].IsArray()||value["controls"].Size()!=lovis::ControlFieldCount||
        !value["log"].IsArray()||value["log"].Size()>250)return false;
    for(size_t i=0;i<lovis::StateFieldCount;++i) {
        if(!value["values"][i].IsNumber())return false;
        state.values[i]=value["values"][i].GetDouble();
    }
    for(size_t i=0;i<lovis::ControlFieldCount;++i) {
        if(!value["controls"][i].IsNumber())return false;
        state.controls[i]=value["controls"][i].GetDouble();
    }
    for(auto& entry:value["log"].GetArray()) {
        if(!entry.IsString())return false;
        state.log.push_back(text(entry));
    }
    return lovis::validAircraftState(state);
}
bool output(Context& context,const std::string& name,const std::string& unit,double value,Output& result) {
    if(!current(&context)||!std::isfinite(value))return false;
    result={name,FS_INVALID_UNIT,-1,value,false};
    if(name=="A:ELECTRICAL BATTERY LEVEL:Main_Battery") {
        if(!supported(context.title)||unit!="percent"||value<0||value>100)return false;
        result.battery=true;return true;
    }
    if(name=="A:TRANSPONDER STATE:1") {
        result.nativeWrite=true;result.id=fsVarsGetAVarId("TRANSPONDER STATE");
        result.unit=fsVarsGetUnitId("enum");
        return result.id!=FS_VAR_INVALID_ID&&result.id!=FS_VAR_AVAR_NONE&&result.unit!=FS_INVALID_UNIT;
    }
    if(name=="B:LIGHTING_BEACON_1_SET"||name=="B:LIGHTING_LANDING_1_SET"||
        name=="B:LIGHTING_LANDING_2_SET"||name=="B:LIGHTING_NAV_1_SET"||
        name=="B:LIGHTING_NAV_2_SET"||name=="B:LIGHTING_LOGO_1_SET"||
        name=="B:LIGHTING_CABIN_2_SET"||name=="B:LIGHTING_CABIN_3_SET"||
        name=="B:LIGHTING_CABIN_4_SET"||name=="B:LIGHTING_CABIN_5_SET"||
        name=="B:LIGHTING_CABIN_6_SET"||name=="B:LIGHTING_CABIN_7_SET"||
        name=="B:DEICE_Pitot_1_Set"||name=="B:DEICE_Propeller_1_Set") {
        result.event=true;result.inputEvent=true;
        result.id=fsVarsGetBVarId(name.c_str()+2,true,FS_OBJECT_ID_USER_AIRCRAFT);
        return result.id!=FS_VAR_INVALID_ID&&current(&context);
    }
    if(name.substr(0,2)=="K:") {
        result.event=true;result.id=keyId(name);
        const bool legacy=name=="K:TOGGLE_ALTERNATOR1_FAILURE"||name=="K:TOGGLE_ALTERNATOR2_FAILURE"||
            name=="K:ATTITUDE_CAGE_BUTTON";
        return (result.id!=FS_EVENT_INVALID_ID||legacy)&&value>=0&&value<=std::numeric_limits<unsigned>::max();
    }
    if(name.substr(0,2)!="L:")return false;
    result.unit=fsVarsGetUnitId(unit.c_str());
    if(result.unit==FS_INVALID_UNIT)return false;
    result.id=fsVarsGetLVarId(name.c_str()+2);
    if(result.id==FS_VAR_INVALID_ID)result.id=fsVarsRegisterLVar(name.c_str()+2);
    return result.id!=FS_VAR_INVALID_ID&&current(&context);
}
bool publish(Context& context,const std::vector<Output>& outputs) {
    for(auto& item:outputs) {
        if(!current(&context))return false;
        if(item.fuelLocalGuard) {
            double actual,local;
            if(!fuelRestoreConditions(context)||
                !readAVar("FUEL TANK SELECTOR","number",item.fuelEngine,-1,actual)||
                actual!=item.previous||!readFuelLocal(item.fuelEngine,local)||
                local!=fuelPosition(item.previous)||!current(&context))return false;
        }
        if(item.fuelGuard) {
            double actual,local;
            const int engine=item.name=="K:FUEL_SELECTOR_SET"?1:2;
            if(!fuelRestoreConditions(context)||
                !readAVar("FUEL TANK SELECTOR","number",engine,-1,actual)||
                actual!=item.previous||!readFuelLocal(engine,local)||
                local!=fuelPosition(item.value)||!current(&context))return false;
        }
        if(item.guardedControl) {
            double actual;
            if(!fuelRestoreConditions(context))return false;
            if(item.shipSwitch) {
                const auto cart=fsVarsGetLVarId("DUCKWORKS_SWITCH_BATCART_Position");
                const auto ship=fsVarsGetLVarId("DUCKWORKS_SWITCH_BAT_Position");
                double selected,connected,shipPosition;
                if(cart==FS_VAR_INVALID_ID||fsVarsLVarGet(cart,item.unit,&selected)!=FS_VAR_ERROR_NONE||
                    ship==FS_VAR_INVALID_ID||fsVarsLVarGet(ship,item.unit,&shipPosition)!=FS_VAR_ERROR_NONE||
                    shipPosition!=item.switchPrevious||
                    selected!=1||!readAVar("ELECTRICAL MASTER BATTERY","bool",2,-1,connected)||
                    connected!=0||!readAVar("ELECTRICAL MASTER BATTERY","bool",1,-1,actual))return false;
            } else if(item.generatorSwitch) {
                const int engine=static_cast<int>(item.value);
                const std::string name="DUCKWORKS_SWITCH_DC_GEN"+std::to_string(engine)+"_Position";
                const auto variable=fsVarsGetLVarId(name.c_str());
                double position;
                if(variable==FS_VAR_INVALID_ID||
                    fsVarsLVarGet(variable,item.unit,&position)!=FS_VAR_ERROR_NONE||
                    position!=item.switchPrevious||
                    !readAVar("GENERAL ENG MASTER ALTERNATOR","bool",engine,-1,actual))return false;
            } else if(item.avionicsSwitch) {
                if(!readAVar("AVIONICS MASTER SWITCH","bool",-1,-1,actual))return false;
            } else if(item.nativeControl) {
                if(!readNativeControl(*item.nativeControl,actual))return false;
                if(item.nativeControl->position) {
                    const auto variable=fsVarsGetLVarId(item.nativeControl->position);
                    double position;
                    if(variable==FS_VAR_INVALID_ID||fsVarsLVarGet(variable,item.unit,&position)!=FS_VAR_ERROR_NONE||
                        position!=item.switchPrevious)return false;
                }
            } else if(fsVarsLVarGet(item.guardId,item.unit,&actual)!=FS_VAR_ERROR_NONE)return false;
            if(!std::isfinite(actual)||actual!=item.previous||!current(&context))return false;
            if(item.name=="L:ExtinguisherPULL"&&item.value==1) {
                const auto bottle=fsVarsGetLVarId("Lovis_CO2_Bottle_Used");double used;
                if(bottle==FS_VAR_INVALID_ID||fsVarsLVarGet(bottle,item.unit,&used)!=FS_VAR_ERROR_NONE||used!=1)
                    return false;
            }
            if(item.name=="L:FlapSelector"&&item.value==1) {
                const auto handle=fsVarsGetLVarId("FlapHandle");double position;
                if(handle==FS_VAR_INVALID_ID||fsVarsLVarGet(handle,item.unit,&position)!=FS_VAR_ERROR_NONE||
                    position!=1)return false;
            }
            if(item.nativeGuard) {
                double native;
                const bool ignition=item.name=="L:Duckworks_Master_Ignition";
                const char* name=ignition?"MASTER IGNITION SWITCH":
                    item.name=="B:DEICE_Pitot_1_Set"?"PITOT HEAT SWITCH":"PROP DEICE SWITCH";
                if(!readAVar(name,"bool",ignition?-1:1,-1,native)||native!=item.nativePrevious||!current(&context))
                    return false;
            }
        }
        if(item.battery) {
            if(!batteryServiceConditions(context)||!writeShipCharge(context,item.value))return false;
        } else if(item.nativeWrite) {
            FsVarParamVariant index{};index.type=FsVarParamTypeInteger;index.intValue=1;
            FsVarParamArray parameters{};parameters.size=1;parameters.array=&index;
            if(fsVarsAVarSet(item.id,item.unit,parameters,item.value,FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE)
                return false;
        } else if(item.event) {
            if(item.inputEvent) {
                FsVarParamVariant value{};value.type=FsVarParamTypeInteger;
                value.intValue=static_cast<unsigned>(item.value);
                FsVarParamArray parameters{};parameters.size=1;parameters.array=&value;
                if(fsVarsBVarCall(item.id,parameters,FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE)return false;
            } else if(item.id==FS_EVENT_INVALID_ID) {
                std::string code=std::to_string(static_cast<unsigned>(item.value))+" (>"+item.name+")";
                if(!execute_calculator_code(code.c_str(),nullptr,nullptr,nullptr))return false;
            } else {
                FsVarParamVariant value{};value.type=FsVarParamTypeInteger;
                value.intValue=static_cast<unsigned>(item.value);
                FsVarParamArray parameters{};parameters.size=1;parameters.array=&value;
                fsEventsTriggerKeyEvent(item.id,parameters);
                if(item.guardedControl&&item.name=="K:LIGHT_POTENTIOMETER_6_SET") {
                    value.intValue=1;
                    fsEventsTriggerKeyEvent(item.value>0?KEY_PEDESTRAL_LIGHTS_ON:KEY_PEDESTRAL_LIGHTS_OFF,parameters);
                }
            }
        } else if(fsVarsLVarSet(item.id,item.unit,item.value)!=FS_VAR_ERROR_NONE)return false;
        if(!current(&context))return false;
    }
    for(size_t i=0;i<outputs.size();++i) {
        auto& item=outputs[i];
        if(item.event||item.battery)continue;
        if(item.nativeWrite) {
            double actual;
            if(!current(&context)||!readNativeControl(*item.nativeControl,actual)||actual!=item.value)return false;
            continue;
        }
        bool superseded=false;
        for(size_t j=i+1;j<outputs.size();++j)if(outputs[j].name==item.name){superseded=true;break;}
        if(superseded)continue;
        double actual;
        if(!current(&context)||fsVarsLVarGet(item.id,item.unit,&actual)!=FS_VAR_ERROR_NONE||
            !std::isfinite(actual)||actual!=item.value||!current(&context))return false;
    }
    return true;
}
void reply(const std::string& id,const std::string& t,const std::string& token,
           const std::string& operation,const char* result,bool checkpoint=false,
           int code=0,bool includeState=false,const std::string& probeId="",
           const std::string& probeClient="",const std::string& probeVariant="",
           int prepareGenerator=0,const std::string& prepareTestId="",
           const std::string& expectedOwner="",const lovis::StoredState* checkpointState=nullptr,
           const std::string& testAction="",uint64_t confirmedAt=0,
           const lovis::StoreReadDiagnostic* diagnostic=nullptr) {
    rapidjson::StringBuffer buffer;rapidjson::Writer<rapidjson::StringBuffer> w(buffer);
    w.StartObject();
    w.Key("version");w.Uint(1);w.Key("id");w.String(id.c_str());
    w.Key("title");w.String(t.c_str());w.Key("incarnation");w.String(token.c_str());
    w.Key("operation");w.String(operation.c_str());w.Key("status");w.String(result);
    w.Key("epoch");w.Uint(epoch);w.Key("sequence");w.Uint64(sequence);
    w.Key("checkpoint");w.Bool(checkpoint);w.Key("code");w.Int(code);
    if(diagnostic) {
        w.Key("ioFile");w.String(diagnostic->file);
        w.Key("ioOperation");w.String(diagnostic->operation);
        w.Key("ioErrno");w.Int(diagnostic->error);
    }
    w.Key("clearRequested");w.Bool(!pendingClear.empty());
    w.Key("clearAppliedId");w.String(appliedClear.c_str());
    w.Key("clearRejectedId");w.String(rejectedClear.c_str());
    w.Key("simulationTime");w.Double(simulationTime);
    if(!probeId.empty()) {
        w.Key("probeId");w.String(probeId.c_str());
        w.Key("probeClient");w.String(probeClient.c_str());
        w.Key("probeVariant");w.String(probeVariant.c_str());
    }
    if(prepareGenerator) {
        w.Key("prepareGenerator");w.Int(prepareGenerator);
        w.Key("prepareTestId");w.String(prepareTestId.c_str());
        w.Key("expectedOwner");w.String(expectedOwner.c_str());
    }
    if(!testAction.empty()) {
        w.Key("testAction");w.String(testAction.c_str());
        w.Key("confirmedAt");w.Uint64(confirmedAt);
    }
    if(checkpointState) {
        w.Key("savedRevision");w.Uint64(checkpointState->revision);
        w.Key("savedChecksum");w.String(checkpointState->checksum.c_str());
        w.Key("savedOwner");w.String(incarnation.c_str());
    }
    if(includeState||checkpointState) {
        const auto& state=checkpointState?checkpointState->state:working;
        w.Key("state");w.StartObject();
        w.Key("values");w.StartArray();for(auto value:state.values)w.Double(value);w.EndArray();
        w.Key("controls");w.StartArray();for(auto value:state.controls)w.Double(value);w.EndArray();
        w.Key("log");w.StartArray();for(auto& entry:state.log)w.String(entry.c_str());w.EndArray();
        w.EndObject();
    }
    w.EndObject();
    if(!fsCommBusCall(responseEvent,buffer.GetString(),buffer.GetSize(),FsCommBusBroadcast_JS)&&
        operation!="lifecycle_reset"&&operation!="driver_probe"&&operation!="driver_probe_answer"&&
        operation!="generator_prepare"&&operation!="generator_prepare_answer"&&operation!="checkpoint_read"&&
        operation!="journal_review"&&operation!="fuel_journal_review"&&operation!="parked_review"&&
        operation!="generator_clock_probe"&&operation!="parking_return")
        fenced=true;
}
void status(FsVarTypeFlags types,FsVarUpdateOp operation,FsObjectId object,void*) {
    if(object!=FS_OBJECT_ID_USER_AIRCRAFT&&object!=FS_OBJECT_ID_USER_CURRENT&&object!=FS_OBJECT_ID_NONE)return;
    if(object==FS_OBJECT_ID_NONE&&!(types&(FS_VAR_TYPE_AVAR|FS_VAR_TYPE_EVAR|FS_VAR_TYPE_LVAR)))return;
    if(operation==FS_VAR_UPDATE_OP_RESET||operation==FS_VAR_UPDATE_OP_REMOVE) {
        active=false;fenced=false;projected=false;awaitingCommit=false;fuelRestoreDispatched=false;
        pendingClear.clear();appliedClear.clear();rejectedClear.clear();pendingClearLog.clear();
        pendingGeneratorId.clear();pendingGeneratorClient.clear();
        generatorRequests.clear();
        lastTime=-1;
        if(epoch!=std::numeric_limits<unsigned>::max())++epoch;
        reply("",title,incarnation,"lifecycle_reset","invalidated");
    }
}
void receive(const char* raw,unsigned size,void*) {
    if(size>300000||busy)return;
    rapidjson::Document d;d.Parse<rapidjson::kParseValidateEncodingFlag|rapidjson::kParseFullPrecisionFlag>(raw,size);
    if(d.HasParseError()||!exact(d,{"version","id","title","incarnation","epoch","operation","body"})||
        !d["version"].IsUint()||d["version"].GetUint()!=1||!d["id"].IsString()||
        !d["title"].IsString()||!d["incarnation"].IsString()||!d["epoch"].IsUint()||
        !d["operation"].IsString()||!d["body"].IsObject())return;
    const auto id=text(d["id"]),t=text(d["title"]),token=text(d["incarnation"]),op=text(d["operation"]);
    auto& body=d["body"];
    if(id.empty()||id.size()>128||token.empty()||token.size()>128)return;
    busy=true;struct Done { ~Done(){busy=false;} } done;
    Context context{epoch,t};
    if(op=="fuel_journal_review"&&exact(body,{})) {
        lovis::StoredState journal{};
        lovis::StoreReadDiagnostic diagnostic{};
        if(d["epoch"].GetUint()!=epoch||!fuelRecoveryContext(context)) {
            reply(id,t,token,op,"fuel_journal_review_unavailable");return;
        }
        const auto result=fuelJournal.load(t,journal,&diagnostic);
        if(result==lovis::StoreResult::NotFound&&fuelRecoveryContext(context)) {
            reply(id,t,token,op,"fuel_journal_absent");return;
        }
        if(result!=lovis::StoreResult::Ok||!fuelRecoveryContext(context)) {
            reply(id,t,token,op,"fuel_journal_review_unavailable",false,static_cast<int>(result),
                false,"","","",0,"","",nullptr,"",0,
                result==lovis::StoreResult::IoError?&diagnostic:nullptr);return;
        }
        reply(id,t,token,op,"fuel_journal_review",false,0,false,"","","",0,"","",&journal);return;
    }
    if(op=="fuel_journal_recover"&&exact(body,{"confirm","revision","checksum","left","right"})&&
        body["confirm"].IsBool()&&body["revision"].IsUint64()&&body["checksum"].IsString()&&
        body["left"].IsNumber()&&body["right"].IsNumber()) {
        double ready=0;
        const auto readyId=fsVarsGetLVarId("Lovis_Persistence_Ready"),unit=fsVarsGetUnitId("number");
        const bool stopped=!active||fenced||(readyId!=FS_VAR_INVALID_ID&&unit!=FS_INVALID_UNIT&&
            fsVarsLVarGet(readyId,unit,&ready)==FS_VAR_ERROR_NONE&&ready==-2);
        if(!body["confirm"].GetBool()||d["epoch"].GetUint()!=epoch||
            !stopped||awaitingCommit||!fuelRecoveryContext(context)||!fuelParkedConditions()) {
            reply(id,t,token,op,"fuel_journal_recovery_refused");return;
        }
        lovis::StoredState journal{};
        auto result=fuelJournal.load(t,journal);
        if(result!=lovis::StoreResult::Ok||journal.state.values[0]!=1||
            journal.revision!=body["revision"].GetUint64()||journal.checksum!=text(body["checksum"])||
            !fuelRecoveryContext(context)||!fuelParkedConditions()) {
            reply(id,t,token,op,"fuel_journal_recovery_refused");return;
        }
        if(!reviewedFuelConditions(body,context)) {
            reply(id,t,token,op,"fuel_journal_recovery_refused");return;
        }
        lovis::AircraftState recovered{};recovered.values[0]=2;
        lovis::StoredState written{};
        result=fuelJournal.save(t,recovered,false,written);
        if(result!=lovis::StoreResult::Ok||!fuelRecoveryContext(context)) {
            reply(id,t,token,op,"fuel_journal_recovery_unknown",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"fuel_journal_recovered");return;
    }
    if(op=="fuel_legacy_recover"&&exact(body,{"confirm","revision","checksum","left","right"})&&
        body["confirm"].IsBool()&&body["revision"].IsUint64()&&body["checksum"].IsString()&&
        body["left"].IsNumber()&&body["right"].IsNumber()) {
        double ready=0;
        const auto readyId=fsVarsGetLVarId("Lovis_Persistence_Ready"),unit=fsVarsGetUnitId("number");
        const bool stopped=!active||fenced||(readyId!=FS_VAR_INVALID_ID&&unit!=FS_INVALID_UNIT&&
            fsVarsLVarGet(readyId,unit,&ready)==FS_VAR_ERROR_NONE&&ready==-2);
        if(!body["confirm"].GetBool()||d["epoch"].GetUint()!=epoch||!stopped||awaitingCommit||
            !reviewedFuelConditions(body,context)) {
            reply(id,t,token,op,"fuel_legacy_recovery_refused");return;
        }
        lovis::StoredState record{},journal{},acknowledgement{};
        auto result=store.load(t,record);
        const auto markers=legacyFuelMarkers(record.state.log);
        const std::string suffix=":ACTIVE";
        if(result!=lovis::StoreResult::Ok||record.revision!=body["revision"].GetUint64()||
            record.checksum!=text(body["checksum"])||markers.empty()||
            std::any_of(markers.begin(),markers.end(),[&](const std::string& marker){
                return marker.size()<=std::string("LOVIS_FUEL_RESTORE:").size()+suffix.size()||
                    marker.compare(marker.size()-suffix.size(),suffix.size(),suffix)!=0;
            })||!reviewedFuelConditions(body,context)) {
            reply(id,t,token,op,"fuel_legacy_recovery_refused");return;
        }
        result=fuelJournal.load(t,journal);
        if((result!=lovis::StoreResult::Ok&&result!=lovis::StoreResult::NotFound)||
            (result==lovis::StoreResult::Ok&&!emptyFuelJournal(journal.state,0)&&
             !emptyFuelJournal(journal.state,2))) {
            reply(id,t,token,op,"fuel_legacy_recovery_refused");return;
        }
        if(result==lovis::StoreResult::NotFound||emptyFuelJournal(journal.state,0)) {
            lovis::AircraftState pending{};pending.values[0]=2;
            lovis::StoredState written{};
            result=result==lovis::StoreResult::NotFound?
                fuelJournal.create(t,pending,true,written,[](void* p){
                    return fuelRecoveryContext(*static_cast<Context*>(p));
                },&context):
                fuelJournal.save(t,pending,false,written);
            if(result!=lovis::StoreResult::Ok||!reviewedFuelConditions(body,context)) {
                reply(id,t,token,op,"fuel_legacy_recovery_unknown",false,static_cast<int>(result));return;
            }
        }
        result=fuelLegacyReview.load(t,acknowledgement);
        if(result!=lovis::StoreResult::Ok&&result!=lovis::StoreResult::NotFound) {
            reply(id,t,token,op,"fuel_legacy_recovery_unknown",false,static_cast<int>(result));return;
        }
        lovis::AircraftState accepted{};accepted.log=markers;
        lovis::StoredState written{};
        result=result==lovis::StoreResult::NotFound?
            fuelLegacyReview.create(t,accepted,true,written,[](void* p){
                return fuelRecoveryContext(*static_cast<Context*>(p));
            },&context):
            fuelLegacyReview.save(t,accepted,false,written);
        if(result!=lovis::StoreResult::Ok||!fuelRecoveryContext(context)) {
            reply(id,t,token,op,"fuel_legacy_recovery_unknown",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"fuel_legacy_recovered");return;
    }
    if(op=="journal_review"&&exact(body,{})) {
        std::string actual;
        if(d["epoch"].GetUint()!=epoch||!actualTitle(actual)||actual!=t) {
            reply(id,t,token,op,"journal_review_unavailable");return;
        }
        lovis::StoredState disk{};
        const auto result=store.load(t,disk);
        if(result!=lovis::StoreResult::Ok||context.epoch!=epoch||
            !actualTitle(actual)||actual!=t||context.epoch!=epoch) {
            reply(id,t,token,op,"journal_review_unavailable",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"journal_review",false,0,false,"","","",0,"","",&disk);return;
    }
    if(op=="log_read"&&exact(body,{})) {
        const bool available=ownerReady(context);
        reply(id,t,token,op,available?"log_read":"log_unavailable",false,0,available);return;
    }
    if(op=="checkpoint_read"&&exact(body,{})) {
        if(d["epoch"].GetUint()!=epoch||!ownerReady(context)||!pendingClear.empty()) {
            reply(id,t,token,op,"checkpoint_read_unavailable");return;
        }
        if(awaitingCommit) {
            reply(id,t,token,op,"checkpoint_read_busy");return;
        }
        lovis::StoredState disk{};
        const auto result=store.load(t,disk);
        if(result!=lovis::StoreResult::Ok||disk.revision!=saved.revision||disk.checksum!=saved.checksum||
            !ownerReady(context)||awaitingCommit||!pendingClear.empty()) {
            reply(id,t,token,op,"checkpoint_read_unavailable",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"checkpoint_read",false,0,false,"","","",0,"","",&disk);return;
    }
    if(op=="driver_probe"&&exact(body,{})) {
        const bool available=d["epoch"].GetUint()==epoch&&ownerReady(context);
        reply(id,t,token,op,available?"driver_probe":"driver_unavailable");return;
    }
    if(op=="generator_clock_probe"&&exact(body,{"confirmedAt","ownerIncarnation"})&&
        body["confirmedAt"].IsUint64()&&body["ownerIncarnation"].IsString()) {
        const bool available=d["epoch"].GetUint()==epoch&&text(body["ownerIncarnation"])==incarnation&&ownerReady(context)&&
            freshGeneratorDispatch(body["confirmedAt"].GetUint64())&&ownerReady(context);
        reply(id,t,token,op,available?"generator_clock_ready":"generator_clock_unavailable");return;
    }
    if(op=="generator_prepare"&&exact(body,{"generator","ownerIncarnation"})&&
        body["generator"].IsInt()&&body["ownerIncarnation"].IsString()) {
        const int generator=body["generator"].GetInt();
        const auto expectedOwner=text(body["ownerIncarnation"]);
        if((generator!=1&&generator!=2)||expectedOwner!=incarnation||
            d["epoch"].GetUint()!=epoch||!ownerReady(context)) {
            reply(id,t,token,op,"generator_prepare_refused");return;
        }
        reply(id,t,token,op,"generator_prepare",false,0,false,"","","",generator,"",expectedOwner);return;
    }
    if(op=="generator_recovery_prepare"&&exact(body,{"generator","ownerIncarnation","testId"})&&
        body["generator"].IsInt()&&body["ownerIncarnation"].IsString()&&body["testId"].IsString()) {
        const int generator=body["generator"].GetInt();
        const auto expectedOwner=text(body["ownerIncarnation"]),testId=text(body["testId"]);
        bool validId=testId.size()==32&&testId.find_first_not_of('0')!=std::string::npos;
        for(char c:testId)if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))validId=false;
        if((generator!=1&&generator!=2)||!validId||expectedOwner!=incarnation||
            d["epoch"].GetUint()!=epoch||!ownerReady(context)) {
            reply(id,t,token,op,"generator_recovery_prepare_refused");return;
        }
        reply(id,t,token,op,"generator_recovery_prepare",false,0,false,"","","",generator,testId,expectedOwner);return;
    }
    if(op=="generator_execute"&&exact(body,{"generator","ownerIncarnation","testId","action","confirm","confirmedAt"})&&
        body["generator"].IsInt()&&body["ownerIncarnation"].IsString()&&body["testId"].IsString()&&
        body["action"].IsString()&&body["confirm"].IsBool()&&body["confirmedAt"].IsUint64()) {
        const int generator=body["generator"].GetInt();
        const auto expectedOwner=text(body["ownerIncarnation"]),testId=text(body["testId"]),action=text(body["action"]);
        bool validId=testId.size()==32&&testId.find_first_not_of('0')!=std::string::npos;
        for(char c:testId)if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))validId=false;
        double motion,ground,brake;
        if((generator!=1&&generator!=2)||!validId||(action!="apply"&&action!="recover")||
            !body["confirm"].GetBool()||expectedOwner!=incarnation||!pendingGeneratorId.empty()||
            generatorRequests.size()>=512||
            std::find(generatorRequests.begin(),generatorRequests.end(),std::make_pair(token,id))!=generatorRequests.end()||
            d["epoch"].GetUint()!=epoch||!ownerReady(context)||!freshGeneratorDispatch(body["confirmedAt"].GetUint64())||
            !readAVar("MOTION SIMULATION","bool",-1,-1,motion)||motion!=1||
            !readAVar("SIM ON GROUND","bool",-1,-1,ground)||ground!=1||
            !readAVar("BRAKE PARKING INDICATOR","bool",-1,-1,brake)||brake!=1||!current(&context)) {
            reply(id,t,token,op,"generator_execute_refused");return;
        }
        generatorRequests.emplace_back(token,id);
        pendingGeneratorId=id;pendingGeneratorClient=token;
        reply(id,t,token,op,"generator_execute",false,0,false,"","","",generator,testId,expectedOwner,nullptr,
            action,body["confirmedAt"].GetUint64());return;
    }
    if(op=="clear_request"&&exact(body,{"expectedLog"})) {
        if(!ownerReady(context)||d["epoch"].GetUint()!=epoch||
            !matchesLog(body["expectedLog"],working.log)||!pendingClear.empty()) {
            reply(id,t,token,op,"clear_conflict_no_operation");return;
        }
        if(hasActiveFuelRestore(working.log)||hasActiveFuelRestore(saved.state.log)) {
            reply(id,t,token,op,"clear_fuel_restore_active");return;
        }
        if(hasActiveGeneratorTest(working.log)||hasActiveGeneratorTest(saved.state.log)) {
            reply(id,t,token,op,"clear_test_active");return;
        }
        pendingClear=id;pendingClearLog=working.log;rejectedClear.clear();
        reply(id,t,token,op,"clear_requested");return;
    }
    if(op=="hello"&&exact(body,{})) {
        std::string actual;
        reply(id,t,token,op,!active&&actualTitle(actual)&&actual==t?"hello":"hello_refused");return;
    }
    if(op=="parked_review"&&exact(body,{})) {
        lovis::StoredState disk{},journal{};
        const auto stored=store.load(t,disk),pending=parkedJournal.load(t,journal);
        if(stored!=lovis::StoreResult::Ok||
            (pending!=lovis::StoreResult::Ok&&pending!=lovis::StoreResult::NotFound)||
            !fuelRecoveryContext(context)) {
            reply(id,t,token,op,"parked_review_unavailable");return;
        }
        reply(id,t,token,op,"parked_review",false,
            pending==lovis::StoreResult::Ok&&!emptyFuelJournal(journal.state,0)?1:0,
            false,"","","",0,"","",&disk);return;
    }
    if(op=="parked_recover"&&exact(body,{"confirm","revision","checksum","fuel"})&&
        body["confirm"].IsBool()&&body["revision"].IsUint64()&&body["checksum"].IsString()&&
        body["fuel"].IsArray()&&body["fuel"].Size()==4) {
        lovis::StoredState disk{},journal{};
        double ready=0;
        const auto readyId=fsVarsGetLVarId("Lovis_Persistence_Ready"),readyUnit=fsVarsGetUnitId("number");
        const bool stopped=!active||fenced||(readyId!=FS_VAR_INVALID_ID&&readyUnit!=FS_INVALID_UNIT&&
            fsVarsLVarGet(readyId,readyUnit,&ready)==FS_VAR_ERROR_NONE&&ready==-2);
        if(!body["confirm"].GetBool()||!stopped||!fuelRecoveryContext(context)||!fuelParkedConditions()||
            store.load(t,disk)!=lovis::StoreResult::Ok||disk.revision!=body["revision"].GetUint64()||
            disk.checksum!=text(body["checksum"])) {
            reply(id,t,token,op,"parked_recovery_refused");return;
        }
        std::array<double,4> fuel{};
        for(size_t i=0;i<4;++i) {
            if(!body["fuel"][i].IsNumber()||!std::isfinite(body["fuel"][i].GetDouble())||
                body["fuel"][i].GetDouble()<0) {
                reply(id,t,token,op,"parked_recovery_refused");return;
            }
            fuel[i]=body["fuel"][i].GetDouble();
        }
        auto result=parkedJournal.load(t,journal);
        if((result!=lovis::StoreResult::Ok&&result!=lovis::StoreResult::NotFound)||
            !parkedFuelMatches(fuel)||!fuelRecoveryContext(context)||!fuelParkedConditions()) {
            reply(id,t,token,op,"parked_recovery_refused");return;
        }
        // Explicit review keeps the committed archive and current native fuel; no uncertain interval is replayed.
        auto next=disk.state;
        next.values[114]=2;
        for(size_t i=0;i<4;++i)next.values[129+i]=fuel[i];
        lovis::StoredState written{};
        if(store.save(t,next,false,written)!=lovis::StoreResult::Ok||!fuelRecoveryContext(context)) {
            reply(id,t,token,op,"parked_recovery_unknown");return;
        }
        if(result==lovis::StoreResult::Ok&&
            parkedJournal.save(t,lovis::AircraftState{},false,written)!=lovis::StoreResult::Ok) {
            reply(id,t,token,op,"parked_recovery_unknown");return;
        }
        reply(id,t,token,op,"parked_recovered");return;
    }
    if(op=="initialize_record"&&exact(body,{"confirmNewAircraft"})&&
        body["confirmNewAircraft"].IsBool()&&body["confirmNewAircraft"].GetBool()) {
        if(active||fenced||d["epoch"].GetUint()!=epoch||!current(&context)) {
            reply(id,t,token,op,"initialization_refused");return;
        }
        lovis::AircraftState initial{};
        for(size_t i=0;i<lovis::StateFieldCount;++i)
            if(std::string(lovis::StateFieldNames[i]).find("L:Lovis_Wear_")==0)initial.values[i]=100;
        initial.values[0]=29;initial.values[1]=29;initial.values[2]=100;initial.values[3]=100;
        initial.values[41]=821.18855232;initial.values[42]=821.18855232*4;
        lovis::initializeExtendedMaintenance(initial,true);
        lovis::StoredState record{};
        auto result=store.create(t,initial,true,record,current,&context);
        if(result!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"initialization_failed_no_retry",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"record_initialized");return;
    }
    if(op=="open"||op=="create") {
        if(active||fenced||token==incarnation||d["epoch"].GetUint()!=epoch||
            !bus||!statusRegistered||!current(&context)) {
            reply(id,t,token,op,"open_refused");return;
        }
        lovis::StoredState record{};
        lovis::StoreResult result;
        if(op=="create") {
            lovis::AircraftState initial{};
            if(!exact(body,{"confirmCreate","state"})||!body["confirmCreate"].IsBool()||
                !body["confirmCreate"].GetBool()||!parseState(body["state"],initial)) {
                reply(id,t,token,op,"invalid_create");return;
            }
            result=store.create(t,initial,true,record,current,&context);
        } else {
            if(!exact(body,{})){reply(id,t,token,op,"invalid_open");return;}
            result=store.load(t,record);
        }
        if(result!=lovis::StoreResult::Ok||!current(&context)) {
            if(op=="create")fenced=true;
            reply(id,t,token,op,"storage_or_context_failed",false,static_cast<int>(result));return;
        }
        saved=record;working=record.state;title=t;incarnation=token;sequence=0;active=true;
        projected=false;awaitingCommit=false;fuelRestoreDispatched=false;
        pendingClear.clear();appliedClear.clear();rejectedClear.clear();pendingClearLog.clear();
        pendingGeneratorId.clear();pendingGeneratorClient.clear();
        generatorRequests.clear();
        lastTime=-1;
        reply(id,t,token,op,"opened",false,0,true);return;
    }
    if(!active||fenced||t!=title||token!=incarnation||d["epoch"].GetUint()!=epoch||!current(&context)) {
        reply(id,t,token,op,"stale_owner");return;
    }
    if(op=="parking_return") {
        double value;
        const auto safe=[&]() {
            return !awaitingCommit&&ownerReady(context)&&fuelParkedConditions()&&
                readAVar("GROUND VELOCITY","knots",-1,-1,value)&&value>=0&&value<0.5&&
                readAVar("IS SLEW ACTIVE","bool",-1,-1,value)&&value==0&&
                readAVar("GEAR LEFT POSITION","percent",-1,-1,value)&&value==100&&
                readAVar("GEAR RIGHT POSITION","percent",-1,-1,value)&&value==100&&current(&context);
        };
        if(!exact(body,{"confirm","position"})||!body["confirm"].IsBool()||!body["confirm"].GetBool()||
            !exact(body["position"],{"latitude","longitude","altitude","pitch","bank","heading"})||!safe()) {
            reply(id,t,token,op,"parking_return_refused");return;
        }
        const auto& p=body["position"];
        for(const auto name:{"latitude","longitude","altitude","pitch","bank","heading"})
            if(!p[name].IsNumber()||!std::isfinite(p[name].GetDouble())) {
                reply(id,t,token,op,"invalid_parking_position");return;
            }
        if(std::abs(p["latitude"].GetDouble())>90||std::abs(p["longitude"].GetDouble())>180||
            p["altitude"].GetDouble()<-1500||p["altitude"].GetDouble()>30000||
            std::abs(p["pitch"].GetDouble())>20||std::abs(p["bank"].GetDouble())>15||
            p["heading"].GetDouble()<0||p["heading"].GetDouble()>360) {
            reply(id,t,token,op,"invalid_parking_position");return;
        }
        if(!parkingConnection&&SimConnect_Open(&parkingConnection,"LoVis ground return",nullptr,0,0,0)<0) {
            parkingConnection=0;reply(id,t,token,op,"parking_connection_failed");return;
        }
        if(!parkingDefinition) {
            if(SimConnect_AddToDataDefinition(parkingConnection,1,"Initial Position",nullptr,
                SIMCONNECT_DATATYPE_INITPOSITION,0,SIMCONNECT_UNUSED)<0) {
                reply(id,t,token,op,"parking_definition_failed");return;
            }
            parkingDefinition=true;
        }
        SIMCONNECT_DATA_INITPOSITION position{p["latitude"].GetDouble(),p["longitude"].GetDouble(),
            p["altitude"].GetDouble(),p["pitch"].GetDouble(),p["bank"].GetDouble(),p["heading"].GetDouble(),1,0};
        if(!safe()) {reply(id,t,token,op,"parking_return_refused");return;}
        if(SimConnect_SetDataOnSimObject(parkingConnection,1,SIMCONNECT_OBJECT_ID_USER_AIRCRAFT,0,
            1,sizeof(position),&position)<0) {
            reply(id,t,token,op,"parking_dispatch_unknown");return;
        }
        reply(id,t,token,op,"parking_dispatched");return;
    }
    if(op=="parked_check"&&exact(body,{})) {
        lovis::StoredState journal{};
        const auto result=parkedJournal.load(t,journal);
        if(result!=lovis::StoreResult::NotFound&&
            (result!=lovis::StoreResult::Ok||!emptyFuelJournal(journal.state,0))) {
            fenced=true;reply(id,t,token,op,"parked_transaction_review_required",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"parked_clear");return;
    }
    if(op=="parked_commit"&&exact(body,{"sequence","state","fuelBefore","fuelAfter","parked","selectors"})&&
        body["sequence"].IsUint64()&&body["parked"].IsBool()) {
        lovis::AircraftState next{};
        const bool parked=body["parked"].GetBool();
        if(awaitingCommit||!ownerReady(context)||!pendingClear.empty()||
            body["sequence"].GetUint64()!=sequence+1||!parseState(body["state"],next)||
            next.controls!=working.controls||next.log!=working.log||
            !body["fuelBefore"].IsArray()||body["fuelBefore"].Size()!=4||
            !body["fuelAfter"].IsArray()||body["fuelAfter"].Size()!=4||
            !body["selectors"].IsArray()||body["selectors"].Size()!=2) {
            reply(id,t,token,op,"invalid_parked_commit");return;
        }
        for(size_t i=0;i<lovis::StateFieldCount;++i)
            if((!parkedField(i)||!parked)&&i<114&&next.values[i]!=working.values[i]) {
                reply(id,t,token,op,"invalid_parked_commit");return;
            }
        std::array<double,4> before{},after{};
        bool fuelChanged=false;
        for(size_t i=0;i<4;++i) {
            if(!body["fuelBefore"][i].IsNumber()||!body["fuelAfter"][i].IsNumber()) {
                reply(id,t,token,op,"invalid_parked_fuel");return;
            }
            before[i]=body["fuelBefore"][i].GetDouble();after[i]=body["fuelAfter"][i].GetDouble();
            if(!std::isfinite(before[i])||!std::isfinite(after[i])||after[i]<0||after[i]>before[i]||
                (parked&&next.values[129+i]!=after[i])||(!parked&&after[i]!=before[i])) {
                reply(id,t,token,op,"invalid_parked_fuel");return;
            }
            fuelChanged|=after[i]!=before[i];
        }
        if((parked&&(!fuelRestoreConditions(context)||!parkedFuelMatches(before)))||
            (!parked&&next.values[114]!=2)) {
            reply(id,t,token,op,"parked_conditions_changed");return;
        }
        const auto selectorsMatch=[&]() {
            for(int engine=1;engine<=2;++engine) {
                double native,local;
                const auto& selected=body["selectors"][engine-1];
                if(!selected.IsInt()||selected.GetInt()<0||selected.GetInt()>4||
                    !readAVar("FUEL TANK SELECTOR","number",engine,-1,native)||
                    fuelPosition(native)!=selected.GetInt()||!readFuelLocal(engine,local)||local!=selected.GetInt())
                    return false;
            }
            return true;
        };
        if(parked&&!selectorsMatch()) {
            reply(id,t,token,op,"parked_selector_changed");return;
        }
        lovis::StoredState disk{},journal{};
        auto result=store.load(t,disk);
        if(result!=lovis::StoreResult::Ok||disk.revision!=saved.revision||disk.checksum!=saved.checksum) {
            fenced=true;reply(id,t,token,op,"parked_checkpoint_conflict");return;
        }
        result=parkedJournal.load(t,journal);
        if(result!=lovis::StoreResult::NotFound&&
            (result!=lovis::StoreResult::Ok||!emptyFuelJournal(journal.state,0))) {
            fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
        }
        if(fuelChanged) {
            lovis::AircraftState pending{};
            pending.values[0]=1;
            rapidjson::StringBuffer buffer;rapidjson::Writer<rapidjson::StringBuffer> w(buffer);
            w.StartObject();w.Key("revision");w.Uint64(saved.revision);
            w.Key("checksum");w.String(saved.checksum.c_str());
            w.Key("before");w.StartArray();for(double value:before)w.Double(value);w.EndArray();
            w.Key("after");w.StartArray();for(double value:after)w.Double(value);w.EndArray();w.EndObject();
            pending.log.emplace_back(buffer.GetString(),buffer.GetSize());
            result=result==lovis::StoreResult::NotFound?
                parkedJournal.create(t,pending,true,journal,current,&context):
                parkedJournal.save(t,pending,false,journal);
            if(result!=lovis::StoreResult::Ok||!current(&context)) {
                fenced=true;reply(id,t,token,op,"parked_journal_unknown");return;
            }
            // A durable intent precedes all native writes. Unknown results never replay.
            for(size_t i=0;i<4;++i)if(after[i]!=before[i]) {
                if(!fuelRestoreConditions(context)||!selectorsMatch()||!parkedFuelMatches(before)) {
                    fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
                }
                const auto variable=fsVarsGetAVarId(parkedTankNames[i]),unit=fsVarsGetUnitId("gallons");
                if(variable==FS_VAR_INVALID_ID||variable==FS_VAR_AVAR_NONE||unit==FS_INVALID_UNIT||
                    fsVarsAVarSet(variable,unit,{},after[i],FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE||
                    !current(&context)) {
                    fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
                }
                before[i]=after[i];
            }
            if(!fuelRestoreConditions(context)||!selectorsMatch()||!parkedFuelMatches(after)) {
                fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
            }
        }
        if(!current(&context)||(parked&&(!fuelRestoreConditions(context)||!selectorsMatch()))) {
            fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
        }
        result=store.save(t,next,false,disk);
        if(result!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"parked_checkpoint_unknown");return;
        }
        saved=disk;working=next;++sequence;
        std::vector<Output> outputs;
        for(size_t i=0;i<lovis::StateFieldCount;++i)if(parkedField(i)) {
            Output item{};
            if(!output(context,lovis::StateFieldNames[i],"number",working.values[i],item)) {
                fenced=true;reply(id,t,token,op,"parked_projection_unknown");return;
            }
            outputs.push_back(item);
        }
        if(!publish(context,outputs)) {
            fenced=true;reply(id,t,token,op,"parked_projection_unknown");return;
        }
        if(fuelChanged) {
            result=parkedJournal.save(t,lovis::AircraftState{},false,journal);
            if(result!=lovis::StoreResult::Ok||!current(&context)) {
                fenced=true;reply(id,t,token,op,"parked_transaction_review_required");return;
            }
        }
        reply(id,t,token,op,"parked_committed",true,0,true);return;
    }
    if(op=="fuel_restore_check"&&exact(body,{})) {
        const auto markers=legacyFuelMarkers(working.log);
        if(!markers.empty()) {
            lovis::StoredState acknowledgement{};
            const auto reviewed=fuelLegacyReview.load(t,acknowledgement);
            const auto& state=acknowledgement.state;
            if(reviewed!=lovis::StoreResult::Ok||state.log!=markers||
                std::any_of(state.values.begin(),state.values.end(),[](double value){return value!=0;})||
                std::any_of(state.controls.begin(),state.controls.end(),[](double value){return value!=0;})) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_previous_unknown");return;
            }
        }
        lovis::StoredState journal{};
        const auto result=fuelJournal.load(t,journal);
        if(result!=lovis::StoreResult::NotFound&&result!=lovis::StoreResult::Ok) {
            fenced=true;reply(id,t,token,op,"fuel_selector_journal_storage_failed",false,static_cast<int>(result));return;
        }
        if(result==lovis::StoreResult::Ok&&journal.state.values[0]==2&&
            std::all_of(journal.state.values.begin()+1,journal.state.values.end(),[](double value){return value==0;})&&
            std::all_of(journal.state.controls.begin(),journal.state.controls.end(),[](double value){return value==0;})&&
            journal.state.log.empty()&&current(&context)) {
            reply(id,t,token,op,"fuel_restore_recovery_pending");return;
        }
        if(result==lovis::StoreResult::Ok&&
            (std::any_of(journal.state.values.begin(),journal.state.values.end(),[](double value){return value!=0;})||
             std::any_of(journal.state.controls.begin(),journal.state.controls.end(),[](double value){return value!=0;})||
             !journal.state.log.empty())) {
            fenced=true;reply(id,t,token,op,"fuel_selector_restore_previous_unknown");return;
        }
        if(!current(&context)) {fenced=true;reply(id,t,token,op,"fuel_selector_restore_interrupted");return;}
        reply(id,t,token,op,"fuel_restore_clear");return;
    }
    if(op=="fuel_restore_rearm"&&exact(body,{"left","right"})&&
        body["left"].IsInt()&&body["right"].IsInt()) {
        if(awaitingCommit||!fuelRestoreConditions(context)) {
            reply(id,t,token,op,"fuel_restore_rearm_refused");return;
        }
        lovis::StoredState journal{};
        const auto result=fuelJournal.load(t,journal);
        if(result!=lovis::StoreResult::Ok||journal.state.values[0]!=2||
            !std::all_of(journal.state.values.begin()+1,journal.state.values.end(),[](double value){return value==0;})||
            !std::all_of(journal.state.controls.begin(),journal.state.controls.end(),[](double value){return value==0;})||
            !journal.state.log.empty()) {
            reply(id,t,token,op,"fuel_restore_rearm_refused");return;
        }
        for(int engine=1;engine<=2;++engine) {
            double native,local;
            const int position=body[engine==1?"left":"right"].GetInt();
            if(position<0||position>4||!readAVar("FUEL TANK SELECTOR","number",engine,-1,native)||
                fuelPosition(native)!=position||!readFuelLocal(engine,local)||local!=position||
                !fuelRestoreConditions(context)) {
                reply(id,t,token,op,"fuel_restore_rearm_refused");return;
            }
        }
        lovis::StoredState cleared{};
        const auto saved=fuelJournal.save(t,lovis::AircraftState{},false,cleared);
        if(saved!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"fuel_selector_journal_storage_failed",false,static_cast<int>(saved));return;
        }
        reply(id,t,token,op,"fuel_restore_rearmed");return;
    }
    if(op=="fuel_restore_prepare"&&exact(body,{"items"})&&body["items"].IsArray()) {
        if(awaitingCommit||fuelRestoreDispatched||!fuelRestoreConditions(context)||
            body["items"].Empty()||body["items"].Size()>2) {
            fenced=true;reply(id,t,token,op,"fuel_selector_restore_preflight_failed");return;
        }
        lovis::StoredState prior{};
        auto result=fuelJournal.load(t,prior);
        if(result!=lovis::StoreResult::Ok&&result!=lovis::StoreResult::NotFound) {
            fenced=true;reply(id,t,token,op,"fuel_selector_journal_storage_failed",false,static_cast<int>(result));return;
        }
        if(result==lovis::StoreResult::Ok&&
            (std::any_of(prior.state.values.begin(),prior.state.values.end(),[](double value){return value!=0;})||
             std::any_of(prior.state.controls.begin(),prior.state.controls.end(),[](double value){return value!=0;})||
             !prior.state.log.empty())) {
            fenced=true;reply(id,t,token,op,"fuel_selector_restore_previous_unknown");return;
        }
        lovis::AircraftState next{};
        next.values[0]=1;next.log.push_back(incarnation);
        for(const auto& entry:body["items"].GetArray()) {
            if(!exact(entry,{"engine","position","previous"})||!entry["engine"].IsInt()||
                !entry["position"].IsInt()||!entry["previous"].IsNumber()) {
                fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
            }
            const int engine=entry["engine"].GetInt(),position=entry["position"].GetInt();
            const double previous=entry["previous"].GetDouble();
            if(engine<1||engine>2||position<0||position>4||fuelPosition(previous)<0||
                next.controls[(engine-1)*2]!=0) {
                fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
            }
            double actual,local;
            if(!readAVar("FUEL TANK SELECTOR","number",engine,-1,actual)||actual!=previous||
                !readFuelLocal(engine,local)||local!=fuelPosition(previous)||!fuelRestoreConditions(context)) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_interrupted");return;
            }
            next.controls[(engine-1)*2]=position+1;
            next.controls[(engine-1)*2+1]=previous;
        }
        lovis::StoredState written{};
        result=result==lovis::StoreResult::NotFound?
            fuelJournal.create(t,next,true,written,current,&context):fuelJournal.save(t,next,false,written);
        if(result!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"fuel_selector_journal_storage_failed",false,static_cast<int>(result));return;
        }
        reply(id,t,token,op,"fuel_restore_prepared");return;
    }
    if(op=="fuel_restore_complete"&&exact(body,{})) {
        lovis::StoredState journal{};
        const auto result=fuelJournal.load(t,journal);
        if(result!=lovis::StoreResult::Ok||journal.state.values[0]!=1||
            journal.state.log.size()!=1||journal.state.log[0]!=incarnation||
            !fuelRestoreDispatched||awaitingCommit||!fuelRestoreConditions(context)) {
            fenced=true;reply(id,t,token,op,"fuel_selector_restore_previous_unknown");return;
        }
        for(int engine=1;engine<=2;++engine) {
            const int position=static_cast<int>(journal.state.controls[(engine-1)*2])-1;
            if(position<0)continue;
            double actual,local;
            if(!readAVar("FUEL TANK SELECTOR","number",engine,-1,actual)||
                fuelPosition(actual)!=position||!readFuelLocal(engine,local)||local!=position||
                !fuelRestoreConditions(context)) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_unconfirmed");return;
            }
        }
        lovis::StoredState written{};
        const auto cleared=fuelJournal.save(t,lovis::AircraftState{},false,written);
        if(cleared!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"fuel_selector_journal_storage_failed",false,static_cast<int>(cleared));return;
        }
        reply(id,t,token,op,"fuel_restore_completed");return;
    }
    if(op=="driver_probe_answer"&&exact(body,{"probeId","probeClient","variant"})&&
        body["probeId"].IsString()&&body["probeClient"].IsString()&&body["variant"].IsString()) {
        const auto probeId=text(body["probeId"]),probeClient=text(body["probeClient"]),variant=text(body["variant"]);
        if(probeId.empty()||probeId.size()>128||probeClient.empty()||probeClient.size()>128||
            (variant!="classic"&&variant!="retrofit")||!ownerReady(context)) {
            reply(id,t,token,op,"driver_probe_refused");return;
        }
        reply(id,t,token,op,"driver_probe_answered",false,0,false,probeId,probeClient,variant);return;
    }
    if(op=="generator_prepare_answer"&&exact(body,{"probeId","probeClient","generator","testId"})&&
        body["probeId"].IsString()&&body["probeClient"].IsString()&&body["generator"].IsInt()&&body["testId"].IsString()) {
        const auto probeId=text(body["probeId"]),probeClient=text(body["probeClient"]),testId=text(body["testId"]);
        const int generator=body["generator"].GetInt();
        bool validId=testId.size()==32&&testId.find_first_not_of('0')!=std::string::npos;
        for(char c:testId)if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))validId=false;
        if(probeId.empty()||probeId.size()>128||probeClient.empty()||probeClient.size()>128||
            (generator!=1&&generator!=2)||!validId||!ownerReady(context)) {
            reply(id,t,token,op,"generator_prepare_answer_refused");return;
        }
        reply(id,t,token,op,"generator_prepare_answered",false,0,false,probeId,probeClient,"",
            generator,testId);return;
    }
    if(op=="generator_execute_answer"&&exact(body,{"probeId","probeClient","result"})&&
        body["probeId"].IsString()&&body["probeClient"].IsString()&&body["result"].IsString()) {
        const auto probeId=text(body["probeId"]),probeClient=text(body["probeClient"]),result=text(body["result"]);
        if(probeId!=pendingGeneratorId||probeClient!=pendingGeneratorClient||
            (result!="test_demand_saved"&&result!="test_demand_cleared"&&result!="test_demand_already_clear")||
            !ownerReady(context)) {
            reply(id,t,token,op,"generator_execute_answer_refused");return;
        }
        pendingGeneratorId.clear();pendingGeneratorClient.clear();
        reply(id,t,token,op,"generator_execute_answered",false,0,false,probeId,probeClient,result);return;
    }
    if(op=="close"&&exact(body,{})) {
        if(!pendingClear.empty()){reply(id,t,token,op,"pending_clear_stop_refused");return;}
        active=false;projected=false;awaitingCommit=false;pendingGeneratorId.clear();pendingGeneratorClient.clear();
        generatorRequests.clear();
        reply(id,t,token,op,"closed");return;
    }
    if(op=="begin"&&exact(body,{})&&projected&&!awaitingCommit) {
        auto variable=fsVarsGetEVarId("SIMULATION TIME"),unit=fsVarsGetUnitId("seconds");
        if(variable==FS_VAR_INVALID_ID||variable==FS_VAR_EVAR_NONE||unit==FS_INVALID_UNIT||
            fsVarsEVarGet(variable,unit,&simulationTime)!=FS_VAR_ERROR_NONE||
            !std::isfinite(simulationTime)||simulationTime<0||!current(&context)) {
            simulationTime=0;fenced=true;reply(id,t,token,op,"clock_or_context_failed");return;
        }
        if(lastTime>=0&&simulationTime<lastTime) {
            active=false;projected=false;awaitingCommit=false;pendingClear.clear();appliedClear.clear();
            rejectedClear.clear();pendingClearLog.clear();
            if(epoch!=std::numeric_limits<unsigned>::max())++epoch;
            reply(id,t,token,op,"clock_reset");return;
        }
        if(!pendingClear.empty()&&pendingClearLog!=working.log) {
            rejectedClear=pendingClear;pendingClear.clear();pendingClearLog.clear();
        }
        lastTime=simulationTime;
        reply(id,t,token,op,"frame_ready");return;
    }
    if(op=="project"&&exact(body,{})&&!projected) {
        std::vector<Output> outputs;
        for(size_t i=0;i<lovis::StateFieldCount;++i) {
            Output item;
            if(!output(context,lovis::StateFieldNames[i],"number",working.values[i],item)) {
                fenced=true;reply(id,t,token,op,"projection_preflight_failed");return;
            }
            outputs.push_back(item);
        }
        if(hasActiveGeneratorTest(working.log)) {
            for(const auto& item:outputs) {
                if((item.name=="L:Lovis_Fail_Gen1"||item.name=="L:Lovis_Fail_Gen2")&&item.value==0) {
                    double currentValue;
                    if(fsVarsLVarGet(item.id,item.unit,&currentValue)!=FS_VAR_ERROR_NONE||currentValue!=0) {
                        fenced=true;reply(id,t,token,op,"unresolved_generator_test_projection");return;
                    }
                }
            }
        }
        Output count,ready;
        if(!output(context,"L:Lovis_Log_Count","number",working.log.size(),count)||
            !output(context,"L:Lovis_Persistence_Ready","number",2,ready)) {
            fenced=true;reply(id,t,token,op,"projection_preflight_failed");return;
        }
        outputs.push_back(count);outputs.push_back(ready);
        if(supported(context.title)) {
            const auto battery=std::find_if(outputs.begin(),outputs.end(),[](const Output& item) {
                return item.name=="L:Lovis_Battery_Charge_Pct";
            });
            if(battery==outputs.end()||!writeShipCharge(context,battery->value)) {
                fenced=true;reply(id,t,token,op,"battery_restore_failed");return;
            }
        }
        if(!publish(context,outputs)) {
            fenced=true;reply(id,t,token,op,"projection_unknown");return;
        }
        projected=true;reply(id,t,token,op,"projected");return;
    }
    const bool recoveryPublish=op=="generator_recovery_publish"&&
        exact(body,{"sequence","outputs","savedRevision","savedChecksum","confirmedAt"})&&
        body["savedRevision"].IsUint64()&&body["savedChecksum"].IsString()&&body["confirmedAt"].IsUint64();
    const bool testPublish=op=="generator_test_publish"&&
        exact(body,{"sequence","outputs","savedRevision","savedChecksum","confirmedAt"})&&
        body["savedRevision"].IsUint64()&&body["savedChecksum"].IsString()&&body["confirmedAt"].IsUint64();
    if(((op=="publish"&&exact(body,{"sequence","outputs"}))||testPublish||recoveryPublish)&&
        projected&&!awaitingCommit&&
        body["sequence"].IsUint64()&&body["sequence"].GetUint64()==sequence+1&&
        body["outputs"].IsArray()&&body["outputs"].Size()<=4096) {
        if(testPublish||recoveryPublish) {
            if(!freshGeneratorDispatch(body["confirmedAt"].GetUint64())) {
                fenced=true;reply(id,t,token,op,"generator_dispatch_expired_no_projection");return;
            }
            const auto variable=fsVarsGetAVarId("MOTION SIMULATION"),unit=fsVarsGetUnitId("bool");
            double motion=0;
            if(variable==FS_VAR_INVALID_ID||variable==FS_VAR_AVAR_NONE||unit==FS_INVALID_UNIT||
                fsVarsAVarGet(variable,unit,{},&motion,FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE||
                motion!=1||!current(&context)) {
                fenced=true;reply(id,t,token,op,"simulation_not_running_no_projection");return;
            }
        }
        if(testPublish||recoveryPublish) {
            lovis::StoredState disk{};
            const auto result=store.load(t,disk);
            if(!pendingClear.empty()||result!=lovis::StoreResult::Ok||
                disk.revision!=saved.revision||disk.checksum!=saved.checksum||
                disk.revision!=body["savedRevision"].GetUint64()||
                disk.checksum!=text(body["savedChecksum"])||!current(&context)) {
                fenced=true;reply(id,t,token,op,"checkpoint_conflict_no_projection",false,static_cast<int>(result));return;
            }
        }
        if(recoveryPublish) {
            double ground,brake;
            if(!readAVar("SIM ON GROUND","bool",-1,-1,ground)||ground!=1||
                !readAVar("BRAKE PARKING INDICATOR","bool",-1,-1,brake)||brake!=1||!ownerReady(context)) {
                fenced=true;reply(id,t,token,op,"generator_park_preflight_failed");return;
            }
        }
        if(testPublish&&!poweredGeneratorConditions(context)) {
            fenced=true;reply(id,t,token,op,"generator_power_preflight_failed");return;
        }
        std::vector<Output> outputs;
        for(auto& value:body["outputs"].GetArray()) {
            Output item;
            const bool paired=exact(value,{"name","unit","value","previous","switchPrevious"});
            const bool nativeGuard=exact(value,{"name","unit","value","previous","nativePrevious"});
            const bool guarded=paired||nativeGuard||exact(value,{"name","unit","value","previous"});
            if((!guarded&&!exact(value,{"name","unit","value"}))||!value["name"].IsString()||
                !value["unit"].IsString()||!value["value"].IsNumber()||
                !output(context,text(value["name"]),text(value["unit"]),value["value"].GetDouble(),item)) {
                fenced=true;reply(id,t,token,op,"unsupported_output_no_projection");return;
            }
            const bool fuelEvent=item.name=="K:FUEL_SELECTOR_SET"||item.name=="K:FUEL_SELECTOR_2_SET";
            if(!guarded&&fuelEvent) {
                fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
            }
            if(!guarded&&(item.inputEvent||item.nativeWrite||item.name=="K:BATTERY1_SET"||item.name=="K:AVIONICS_MASTER_SET"||
                item.name=="K:ALTERNATOR_ON"||item.name=="K:ALTERNATOR_OFF"||
                (nativeControl(item.name)&&item.name!="K:COWLFLAP1_SET"&&item.name!="K:COWLFLAP2_SET"&&
                    item.name!="K:LIGHT_POTENTIOMETER_6_SET"))) {
                fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
            }
            if(guarded&&fuelEvent) {
                if(paired||nativeGuard||text(value["unit"])!="number"||!value["previous"].IsNumber()) {
                    fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
                }
                const double previous=value["previous"].GetDouble();
                if(previous!=0&&previous!=2&&previous!=3&&previous!=4&&previous!=5&&
                    previous!=6&&previous!=7&&previous!=19&&previous!=20) {
                    fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
                }
                item.fuelGuard=true;item.previous=previous;
            } else if(guarded&&nativeControl(item.name)) {
                const auto control=nativeControl(item.name);
                if(nativeGuard||paired!=(control->position!=nullptr)||text(value["unit"])!="number"||
                    !value["previous"].IsNumber()||!std::isfinite(value["previous"].GetDouble())||
                    value["previous"].GetDouble()<0||value["previous"].GetDouble()>control->previousMaximum||
                    (!control->fractional&&std::floor(value["previous"].GetDouble())!=value["previous"].GetDouble())||
                    item.value<0||item.value>control->maximum||std::floor(item.value)!=item.value||
                    (item.nativeWrite&&(item.value==2||item.value==5||
                        value["previous"].GetDouble()==2||value["previous"].GetDouble()==5))||
                    (paired&&(!value["switchPrevious"].IsNumber()||
                        !std::isfinite(value["switchPrevious"].GetDouble())||value["switchPrevious"].GetDouble()<0||
                        value["switchPrevious"].GetDouble()>control->positionMaximum||
                        std::floor(value["switchPrevious"].GetDouble())!=value["switchPrevious"].GetDouble()))) {
                    fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
                }
                item.nativeControl=control;item.guardedControl=true;item.previous=value["previous"].GetDouble();
                if(paired)item.switchPrevious=value["switchPrevious"].GetDouble();
                item.unit=fsVarsGetUnitId(item.nativeWrite?"enum":"number");
                if(item.unit==FS_INVALID_UNIT) {
                    fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
                }
            } else if(guarded) {
                const bool ship=item.name=="K:BATTERY1_SET";
                const bool avionics=item.name=="K:AVIONICS_MASTER_SET";
                const bool generator=item.name=="K:ALTERNATOR_ON"||item.name=="K:ALTERNATOR_OFF";
                const bool deice=item.name=="B:DEICE_Pitot_1_Set"||item.name=="B:DEICE_Propeller_1_Set"||
                    item.name=="L:Duckworks_Master_Ignition";
                const bool cowlCache=item.name=="L:Duckworks_Cowl_Position_1"||item.name=="L:Duckworks_Cowl_Position_2";
                const bool fractional=item.name=="L:Duckworks_Pilot_sliding_window"||
                    item.name=="L:Duckworks_CoPilot_sliding_window"||
                    item.name=="L:DUCKWORKS_WHIPER1_SWITCH_POS"||
                    item.name=="L:DUCKWORKS_WHIPER2_SWITCH_POS"||
                    item.name=="L:Lovis_CabinHeat_Mix_Pct"||
                    item.name=="L:DUCKWORKS_CARB_HEAT_HOLD1"||item.name=="L:DUCKWORKS_CARB_HEAT_HOLD2"||cowlCache;
                const bool localBoolean=item.name=="L:APhydroValve"||
                    item.name=="L:Duckworks_Switch_AP_Emergency_Position"||
                    item.name=="L:CarbHeatLock"||item.name=="L:SWITCH_security"||
                    item.name=="L:DUCKWORKS_PARKING_BRAKE_SET"||item.name=="L:SWITCH_Doormain"||
                    item.name=="L:SWITCH_DoorLuggage"||item.name=="L:Duckworks_Cabin_Door"||
                    item.name=="L:SEAT_arm"||item.name=="L:SWITCH_vorswap"||
                    item.name=="L:Duckworks_Switch_Landing_Gear_Horn"||
                    item.name=="L:Lovis_Pitot_Heat_Aft"||item.name=="L:Lovis_CabinHeat_Spill"||
                    item.name=="L:Lovis_Oxy1_Valve"||item.name=="L:Lovis_Oxy2_Valve"||
                    item.name=="L:Lovis_Oxy1_AutoMix"||item.name=="L:Lovis_Oxy2_AutoMix"||
                    item.name=="L:Lovis_Oxy1_Emergency"||item.name=="L:Lovis_Oxy2_Emergency"||
                    item.name=="L:HydPumpSelectorHandle"||item.name=="L:HydShutOffValve"||
                    item.name=="L:FlapSelector"||item.name=="L:SPERRY_dgcage"||item.name=="L:sperrycomplock"||
                    item.name=="L:Duckworks_Master_Ignition"||item.name=="L:Lovis_CabinHeat_Enabled"||
                    item.name=="L:DC3_Pilot_window"||item.name=="L:DC3_CoPilot_window"||
                    item.name=="L:XMLVAR_YokeHidden1"||item.name=="L:XMLVAR_YokeHidden2"||
                    item.name=="L:DUCKWORKS_COMP_WOBBLE_OFF"||
                    item.name=="L:Switch_SPERRYshow"||item.name=="L:SWITCH_Battery"||
                    item.name=="L:Fire_door"||item.name=="L:ExtinguisherSelector"||
                    item.name=="L:fuel_oil_cutoffs"||item.name=="L:ExtinguisherPULL"||
                    item.name=="L:FuelCut_emerg"||item.name=="L:OilCut_emerg"||
                    item.name=="L:Left_engine_oilcut"||item.name=="L:right_engine_oilcut"||
                    item.name=="L:C47_supercharger_eng1"||item.name=="L:C47_supercharger_eng2";
                const double maximum=item.name=="L:DC3_manifold_gauge_select"||
                    item.name=="L:DC3_fuelquantgauge"||
                    item.name=="L:DC3_lever_cowl_flaps0"||item.name=="L:DC3_lever_cowl_flaps1"||
                    item.name=="L:XMLVAR_ADF_Mode"?3:
                    item.name=="L:Duckworks_Switch_COM_AUTOCONTROL"||
                    item.name=="L:Duckworks_Switch_COM_1_2_EXT_ROTARY"||
                    item.name=="L:Duckworks_Switch_COM_1_Control"||
                    item.name=="L:Duckworks_Switch_COM_2_Control"||item.name=="L:FlapHandle"||
                    item.name=="L:Duckworks_Switch_NAV_1Sound"||item.name=="L:Duckworks_Switch_NAV_2Sound"||
                    item.name=="L:Duckworks_Switch_Audio_ADF_Sound"||item.name=="L:Duckworks_Switch_Audio_DME_Sound"||
                    item.name=="L:Duckworks_Switch_Audio_MARKER_Sound"||item.name=="B:LIGHTING_CABIN_4_SET"?2:
                    item.name=="L:Duckworks_Pilot_sliding_window"||
                    item.name=="L:Duckworks_CoPilot_sliding_window"||item.name=="L:Lovis_CabinHeat_Mix_Pct"||
                    item.name=="L:DUCKWORKS_CARB_HEAT_HOLD1"||item.name=="L:DUCKWORKS_CARB_HEAT_HOLD2"?100:
                    cowlCache?16383:
                    generator?2:localBoolean||fractional||ship||item.inputEvent||avionics?1:-1;
                // Legacy TRAIL caches could exceed command bounds; publication still requires an exact previous-value match.
                if(maximum<0||text(value["unit"])!="number"||!value["previous"].IsNumber()||
                    !std::isfinite(value["previous"].GetDouble())||
                    (!cowlCache&&(value["previous"].GetDouble()<0||value["previous"].GetDouble()>(generator?1:maximum)))||
                    (!fractional&&std::floor(value["previous"].GetDouble())!=value["previous"].GetDouble())||
                    item.value<0||item.value>maximum||(!fractional&&std::floor(item.value)!=item.value)||
                    (generator&&item.value<1)||(item.name=="L:FlapHandle"&&item.value!=1)||
                    (item.name=="L:XMLVAR_ADF_Mode"&&(item.value==3||value["previous"].GetDouble()==3))||
                    (ship||generator)!=paired||deice!=nativeGuard||
                    (paired&&(!value["switchPrevious"].IsNumber()||
                        (value["switchPrevious"].GetDouble()!=0&&value["switchPrevious"].GetDouble()!=1)))||
                    (nativeGuard&&(!value["nativePrevious"].IsNumber()||
                        (value["nativePrevious"].GetDouble()!=0&&value["nativePrevious"].GetDouble()!=1)))) {
                    fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
                }
                item.guardedControl=true;item.previous=value["previous"].GetDouble();
                item.shipSwitch=ship;item.generatorSwitch=generator;item.avionicsSwitch=avionics;
                if(nativeGuard){item.nativeGuard=true;item.nativePrevious=value["nativePrevious"].GetDouble();}
                if(item.inputEvent) {
                    const std::string local=item.name.substr(2,item.name.size()-6);
                    item.guardId=fsVarsGetLVarId(local.c_str());
                    item.unit=fsVarsGetUnitId("number");
                    if(item.guardId==FS_VAR_INVALID_ID||item.unit==FS_INVALID_UNIT) {
                        fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
                    }
                } else if(ship||generator||avionics) {
                    if(paired)item.switchPrevious=value["switchPrevious"].GetDouble();
                    item.unit=fsVarsGetUnitId("number");
                    if(item.unit==FS_INVALID_UNIT) {
                        fenced=true;reply(id,t,token,op,"invalid_cockpit_control_restore");return;
                    }
                } else item.guardId=item.id;
            }
            outputs.push_back(item);
        }
        unsigned batteryWrites=0;
        for(const auto& item:outputs)if(item.battery) {
            bool paired=false;
            for(auto other=outputs.rbegin();other!=outputs.rend();++other)
                if(other->name=="L:Lovis_Battery_Charge_Pct") {
                    paired=other->value==item.value&& &*other < &item;break;
                }
            if(++batteryWrites>1||!paired||!batteryServiceConditions(context)) {
                fenced=true;reply(id,t,token,op,"battery_service_preflight_failed");return;
            }
        }
        bool fuelRestore=false;
        for(int engine=1;engine<=2;++engine) {
            const std::string event=engine==1?"K:FUEL_SELECTOR_SET":"K:FUEL_SELECTOR_2_SET";
            const std::string local=engine==1?"L:LeftFuelSelector":"L:RightFuelSelector";
            const int positions[]={0,6,19,20,7};
            int events=0;
            for(const auto& item:outputs)if(item.name==event) {
                fuelRestore=true;++events;
                bool paired=false;
                for(auto other=outputs.rbegin();other!=outputs.rend();++other)
                    if(other->name==local) {
                        for(int position=0;position<5;++position)
                            if(item.value==positions[position]&&other->value==position&&
                                &*other < &item)paired=true;
                        break;
                    }
                if(!paired||events>1) {
                    fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
                }
            }
        }
        if(fuelRestore&&!fuelRestoreConditions(context)) {
            fenced=true;reply(id,t,token,op,"fuel_selector_restore_preflight_failed");return;
        }
        for(const auto& item:outputs)if(item.fuelGuard) {
            double actual,local;
            const int engine=item.name=="K:FUEL_SELECTOR_SET"?1:2;
            if(!readAVar("FUEL TANK SELECTOR","number",engine,-1,actual)||
                actual!=item.previous||!readFuelLocal(engine,local)||
                local!=fuelPosition(item.previous)||!current(&context)) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_interrupted");return;
            }
        }
        if(fuelRestore) {
            lovis::StoredState journal{};
            const auto result=fuelJournal.load(t,journal);
            if(fuelRestoreDispatched||result!=lovis::StoreResult::Ok||journal.state.values[0]!=1||
                journal.state.log.size()!=1||journal.state.log[0]!=incarnation) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_journal_unavailable");return;
            }
            const int positions[]={0,6,19,20,7};
            for(int engine=1;engine<=2;++engine) {
                const int position=static_cast<int>(journal.state.controls[(engine-1)*2])-1;
                const std::string event=engine==1?"K:FUEL_SELECTOR_SET":"K:FUEL_SELECTOR_2_SET";
                const auto found=std::find_if(outputs.begin(),outputs.end(),[&](const Output& item) {
                    return item.name==event;
                });
                if(position < -1||position>4||
                    (position==-1&&found!=outputs.end())||
                    (position>=0&&(found==outputs.end()||found->value!=positions[position]||
                        found->previous!=journal.state.controls[(engine-1)*2+1]))) {
                    fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
                }
                if(position>=0) {
                    const std::string local=engine==1?"L:LeftFuelSelector":"L:RightFuelSelector";
                    const double previous=journal.state.controls[(engine-1)*2+1];
                    for(auto& output:outputs)if(output.name==local) {
                        if(&output<&*found&&output.value!=fuelPosition(previous)&&
                            output.value!=position) {
                            fenced=true;reply(id,t,token,op,"invalid_fuel_selector_restore");return;
                        }
                        output.fuelLocalGuard=true;output.fuelEngine=engine;output.previous=previous;
                    }
                }
            }
            fuelRestoreDispatched=true;
        }
        if((testPublish||recoveryPublish)&&!freshGeneratorDispatch(body["confirmedAt"].GetUint64())) {
            fenced=true;reply(id,t,token,op,"generator_dispatch_expired_no_projection");return;
        }
        awaitingCommit=true;
        if(!publish(context,outputs)) {
            fenced=true;reply(id,t,token,op,"projection_unknown");return;
        }
        reply(id,t,token,op,"published");return;
    }
    const bool journalPrepare=op=="generator_test_journal_prepare"&&
        exact(body,{"sequence","checkpoint","state","clearApplied","savedRevision","savedChecksum","generator","testId"})&&
        body["savedRevision"].IsUint64()&&body["savedChecksum"].IsString()&&
        body["generator"].IsInt()&&body["testId"].IsString();
    lovis::AircraftState next{};
    if((!journalPrepare&&(op!="commit"||!exact(body,{"sequence","checkpoint","state","clearApplied"})))||
        !body["sequence"].IsUint64()||!body["checkpoint"].IsBool()||!body["clearApplied"].IsBool()||
        sequence==std::numeric_limits<uint64_t>::max()||body["sequence"].GetUint64()!=sequence+1||
        !projected||(!awaitingCommit&&!body["checkpoint"].GetBool())||!parseState(body["state"],next)) {
        reply(id,t,token,op,"invalid_or_stale_commit");return;
    }
    const bool checkpoint=body["checkpoint"].GetBool();
    if(journalPrepare) {
        const auto testId=text(body["testId"]);
        const int generator=body["generator"].GetInt();
        bool validId=testId.size()==32&&testId.find_first_not_of('0')!=std::string::npos;
        for(char c:testId)if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))validId=false;
        const auto marker="LOVIS_GENERATOR_TEST:"+testId+":"+std::to_string(generator)+":ACTIVE";
        const auto baselinePrefix="LOVIS_GENERATOR_TEST:"+testId+":"+std::to_string(generator)+":BASELINE:";
        const auto variable=fsVarsGetAVarId("MOTION SIMULATION"),unit=fsVarsGetUnitId("bool");
        double motion=0;
        bool faultsClear=true;
        for(size_t i=0;i<lovis::StateFieldCount;++i) {
            const std::string name=lovis::StateFieldNames[i];
            if(name=="L:Lovis_Fail_Gen1"||name=="L:Lovis_Fail_Gen2"||
                name=="L:Lovis_Fail_GenReg1"||name=="L:Lovis_Fail_GenReg2"||
                name=="L:Lovis_Gen1_Relay_Tripped"||name=="L:Lovis_Gen2_Relay_Tripped")
                if(working.values[i]!=0||saved.state.values[i]!=0)faultsClear=false;
        }
        if(!checkpoint||body["clearApplied"].GetBool()||awaitingCommit||!pendingClear.empty()||
            !validId||(generator!=1&&generator!=2)||!faultsClear||saved.state.log!=working.log||
            hasActiveGeneratorTest(working.log)||
            hasActiveGeneratorTest(saved.state.log)||next.values!=working.values||next.controls!=working.controls||
            next.log.size()!=working.log.size()+2||next.log[next.log.size()-2]!=marker||
            !validGeneratorBaseline(next.log.back(),baselinePrefix,saved.revision,saved.checksum)||
            !std::equal(working.log.begin(),working.log.end(),next.log.begin())||
            body["savedRevision"].GetUint64()!=saved.revision||text(body["savedChecksum"])!=saved.checksum||
            variable==FS_VAR_INVALID_ID||variable==FS_VAR_AVAR_NONE||unit==FS_INVALID_UNIT||
            fsVarsAVarGet(variable,unit,{},&motion,FS_OBJECT_ID_USER_AIRCRAFT)!=FS_VAR_ERROR_NONE||
            motion!=1||!current(&context)) {
            reply(id,t,token,op,"generator_journal_prepare_refused");return;
        }
    }
    if(body["clearApplied"].GetBool()&&(pendingClear.empty()||!checkpoint)) {
        reply(id,t,token,op,"invalid_clear_commit");return;
    }
    if(checkpoint) {
        lovis::StoredState disk{};
        auto result=store.load(t,disk);
        if(result!=lovis::StoreResult::Ok||disk.revision!=saved.revision||disk.checksum!=saved.checksum||
            !current(&context)) {
            fenced=true;reply(id,t,token,op,"checkpoint_conflict",false,static_cast<int>(result));return;
        }
        result=store.save(t,next,false,disk);
        if(result!=lovis::StoreResult::Ok||!current(&context)) {
            fenced=true;reply(id,t,token,op,"checkpoint_unknown",false,static_cast<int>(result));return;
        }
        saved=disk;
    }
    working=next;++sequence;awaitingCommit=false;
    if(body["clearApplied"].GetBool()){
        appliedClear=pendingClear;pendingClear.clear();pendingClearLog.clear();
    }
    reply(id,t,token,op,"committed",checkpoint);
}
}
extern "C" MSFS_CALLBACK void module_init() {
    statusRegistered=fsVarsRegisterVarsStatusUpdateHandler(status,nullptr,true)==FS_VAR_ERROR_NONE;
    if(statusRegistered)bus=fsCommBusRegister(requestEvent,receive,nullptr);
}
extern "C" MSFS_CALLBACK void module_deinit() {
    if(parkingConnection&&SimConnect_Close(parkingConnection)<0)
        fprintf(stderr,"LoVis parking connection could not be closed\n");
    parkingConnection=0;parkingDefinition=false;
    if(bus)fsCommBusUnregisterOneEvent(requestEvent,receive,nullptr);
    if(statusRegistered)fsVarsUnregisterVarsStatusUpdateHandler(status,nullptr,true);
    active=false;fenced=true;bus=false;statusRegistered=false;
}
