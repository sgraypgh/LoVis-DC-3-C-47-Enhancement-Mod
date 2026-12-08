#include "LovisControlArchiveOwner-store.h"
#include <MSFS\MSFS.h>
#include <MSFS\MSFS_CommBus.h>
#include <MSFS\MSFS_Vars.h>
#include <MSFS\MSFS_Events.h>
#include <MSFS\Legacy\gauges.h>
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
lovis::AircraftState working{};
lovis::StoredState saved{};
std::string title,incarnation;
unsigned epoch=1;
uint64_t sequence=0;
bool bus=false,statusRegistered=false,busy=false,active=false,fenced=false;
bool projected=false,awaitingCommit=false;
bool fuelRestoreDispatched=false;
std::string pendingClear,appliedClear,rejectedClear;
std::string pendingGeneratorId,pendingGeneratorClient;
std::vector<std::pair<std::string,std::string>> generatorRequests;
std::vector<std::string> pendingClearLog;
double simulationTime=0;
double lastTime=-1;
struct Output { std::string name;FsUnitId unit;int id;double value;bool event;bool battery=false; };
int keyId(const std::string& name) {
    struct Key { const char* name;int id; };
    const Key keys[]={
        {"K:FUEL_SELECTOR_SET",KEY_FUEL_SELECTOR_SET},{"K:FUEL_SELECTOR_2_SET",KEY_FUEL_SELECTOR_2_SET},
        {"K:COWLFLAP1_SET",KEY_COWLFLAP1_SET},{"K:COWLFLAP2_SET",KEY_COWLFLAP2_SET},
        {"K:FLAPS_SET",KEY_FLAPS_SET},{"K:PITOT_HEAT_OFF",KEY_PITOT_HEAT_OFF},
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
bool fuelRestoreConditions(Context& context) {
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
    return ownerReady(context);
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
    if(name.substr(0,2)=="K:") {
        result.event=true;result.id=keyId(name);
        const bool legacy=name=="K:TOGGLE_ALTERNATOR1_FAILURE"||name=="K:TOGGLE_ALTERNATOR2_FAILURE";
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
        if(item.battery) {
            if(!batteryServiceConditions(context)||!writeShipCharge(context,item.value))return false;
        } else if(item.event) {
            if(item.id==FS_EVENT_INVALID_ID) {
                std::string code=std::to_string(static_cast<unsigned>(item.value))+" (>"+item.name+")";
                if(!execute_calculator_code(code.c_str(),nullptr,nullptr,nullptr))return false;
            } else {
                FsVarParamVariant value{};value.type=FsVarParamTypeInteger;
                value.intValue=static_cast<unsigned>(item.value);
                FsVarParamArray parameters{};parameters.size=1;parameters.array=&value;
                fsEventsTriggerKeyEvent(item.id,parameters);
            }
        } else if(fsVarsLVarSet(item.id,item.unit,item.value)!=FS_VAR_ERROR_NONE)return false;
        if(!current(&context))return false;
    }
    for(size_t i=0;i<outputs.size();++i) {
        auto& item=outputs[i];
        if(item.event||item.battery)continue;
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
           const std::string& testAction="",uint64_t confirmedAt=0) {
    rapidjson::StringBuffer buffer;rapidjson::Writer<rapidjson::StringBuffer> w(buffer);
    w.StartObject();
    w.Key("version");w.Uint(1);w.Key("id");w.String(id.c_str());
    w.Key("title");w.String(t.c_str());w.Key("incarnation");w.String(token.c_str());
    w.Key("operation");w.String(operation.c_str());w.Key("status");w.String(result);
    w.Key("epoch");w.Uint(epoch);w.Key("sequence");w.Uint64(sequence);
    w.Key("checkpoint");w.Bool(checkpoint);w.Key("code");w.Int(code);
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
        operation!="journal_review"&&operation!="generator_clock_probe")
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
            if(!exact(value,{"name","unit","value"})||!value["name"].IsString()||
                !value["unit"].IsString()||!value["value"].IsNumber()||
                !output(context,text(value["name"]),text(value["unit"]),value["value"].GetDouble(),item)) {
                fenced=true;reply(id,t,token,op,"unsupported_output_no_projection");return;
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
        if(fuelRestore) {
            const auto marker="LOVIS_FUEL_RESTORE:"+incarnation+":ACTIVE";
            if(fuelRestoreDispatched||
                std::find(saved.state.log.begin(),saved.state.log.end(),marker)==saved.state.log.end()||
                std::find(working.log.begin(),working.log.end(),marker)==working.log.end()) {
                fenced=true;reply(id,t,token,op,"fuel_selector_restore_journal_unavailable");return;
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
    if(bus)fsCommBusUnregisterOneEvent(requestEvent,receive,nullptr);
    if(statusRegistered)fsVarsUnregisterVarsStatusUpdateHandler(status,nullptr,true);
    active=false;fenced=true;bus=false;statusRegistered=false;
}
