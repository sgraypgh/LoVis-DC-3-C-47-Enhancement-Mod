#include "LovisControlArchiveOwner-store.h"

#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>
#include <algorithm>
#include <cerrno>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <dirent.h>
#include <limits>
#include <utility>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace lovis {
const char* const StateFieldNames[StateFieldCount] = {
    "L:Lovis_Eng1_Oil_Gal", "L:Lovis_Eng2_Oil_Gal", "L:Lovis_Hyd_Fluid_Pct",
    "L:Lovis_Battery_Charge_Pct", "L:Lovis_Wear_Eng1_Health", "L:Lovis_Wear_Eng2_Health",
    "L:Lovis_Wear_Prop1_Health", "L:Lovis_Wear_Prop2_Health", "L:Lovis_Wear_Gen1_Health",
    "L:Lovis_Wear_Gen2_Health", "L:Lovis_Wear_Flap_Health", "L:Lovis_Wear_Gear_Health",
    "L:Lovis_Wear_Hyd_Health", "L:Lovis_Wear_Vac_Health", "L:Lovis_Wear_Brakes_Health",
    "L:Lovis_Plug_Foul_1", "L:Lovis_Plug_Foul_2", "L:Lovis_Carb_Ice_1",
    "L:Lovis_Carb_Ice_2", "L:Lovis_Hours_Since_Insp", "L:Lovis_Hobbs_Eng1",
    "L:Lovis_Hobbs_Eng2", "L:Lovis_Flight_Last", "L:Lovis_Landing_Cycles",
    "L:Lovis_Fault_Eng1", "L:Lovis_Fault_Eng2", "L:Lovis_Fault_Sys",
    "L:Lovis_CO2_Bottle_Used", "L:Lovis_Fail_Gen1", "L:Lovis_Fail_Gen2",
    "L:Lovis_Fail_Vac", "L:Lovis_Fail_Eng1", "L:Lovis_Fail_Eng2",
    "L:Lovis_Fail_BrakeL", "L:Lovis_Fail_BrakeR", "L:Lovis_Fail_EngFPump1",
    "L:Lovis_Fail_EngFPump2", "L:Lovis_Fail_GenReg1", "L:Lovis_Fail_GenReg2",
    "L:Lovis_Gen1_Relay_Tripped", "L:Lovis_Gen2_Relay_Tripped",
    "L:Lovis_Oxy1_Usable_L", "L:Lovis_Oxy2_Usable_L",
    "L:Lovis_Wear_Boots_Health", "L:Lovis_Boots_Operating_Hours",
    "L:Lovis_Hours_Since_50Hr_Insp", "L:Lovis_Hours_Since_100Hr_Insp",
    "L:Lovis_Tire_Left_Psi", "L:Lovis_Tire_Right_Psi", "L:Lovis_Tire_Tail_Psi",
    "L:Lovis_Tire_Left_Health", "L:Lovis_Tire_Right_Health", "L:Lovis_Tire_Tail_Health",
    "L:Lovis_Hyd_Accumulator_Precharge_Psi",
    "L:Lovis_Fuel_Center_Water_Ml", "L:Lovis_Fuel_Center_Sediment_Ml",
    "L:Lovis_Fuel_LeftMain_Water_Ml", "L:Lovis_Fuel_LeftMain_Sediment_Ml",
    "L:Lovis_Fuel_RightMain_Water_Ml", "L:Lovis_Fuel_RightMain_Sediment_Ml",
    "L:Lovis_Fuel_Center2_Water_Ml", "L:Lovis_Fuel_Center2_Sediment_Ml",
    "L:Lovis_Fuel_Strainer1_Water_Ml", "L:Lovis_Fuel_Strainer1_Sediment_Ml",
    "L:Lovis_Fuel_Strainer2_Water_Ml", "L:Lovis_Fuel_Strainer2_Sediment_Ml",
    "L:Lovis_Prop_Alcohol_Pct", "L:Lovis_Windshield_Alcohol_Pct", "L:Lovis_Battery_Electrolyte_Pct",
    "L:Lovis_Item_1_Hours", "L:Lovis_Item_1_Cycles", "L:Lovis_Item_1_History_Known",
    "L:Lovis_Item_2_Hours", "L:Lovis_Item_2_Cycles", "L:Lovis_Item_2_History_Known",
    "L:Lovis_Item_3_Hours", "L:Lovis_Item_3_Cycles", "L:Lovis_Item_3_History_Known",
    "L:Lovis_Item_4_Hours", "L:Lovis_Item_4_Cycles", "L:Lovis_Item_4_History_Known",
    "L:Lovis_Item_5_Hours", "L:Lovis_Item_5_Cycles", "L:Lovis_Item_5_History_Known",
    "L:Lovis_Item_6_Hours", "L:Lovis_Item_6_Cycles", "L:Lovis_Item_6_History_Known",
    "L:Lovis_Item_7_Hours", "L:Lovis_Item_7_Cycles", "L:Lovis_Item_7_History_Known",
    "L:Lovis_Item_8_Hours", "L:Lovis_Item_8_Cycles", "L:Lovis_Item_8_History_Known",
    "L:Lovis_Item_9_Hours", "L:Lovis_Item_9_Cycles", "L:Lovis_Item_9_History_Known",
    "L:Lovis_Item_10_Hours", "L:Lovis_Item_10_Cycles", "L:Lovis_Item_10_History_Known",
    "L:Lovis_Item_11_Hours", "L:Lovis_Item_11_Cycles", "L:Lovis_Item_11_History_Known",
    "L:Lovis_Item_12_Hours", "L:Lovis_Item_12_Cycles", "L:Lovis_Item_12_History_Known",
    "L:Lovis_Item_13_Hours", "L:Lovis_Item_13_Cycles", "L:Lovis_Item_13_History_Known",
    "L:Lovis_Item_14_Hours", "L:Lovis_Item_14_Cycles", "L:Lovis_Item_14_History_Known",
    "L:Lovis_Item_15_Hours", "L:Lovis_Item_15_Cycles", "L:Lovis_Item_15_History_Known",
    "L:Lovis_Parked_Initialized", "L:Lovis_Parked_Accounted_Ms",
    "L:Lovis_Parked_Shutdown1_Ms", "L:Lovis_Parked_Shutdown2_Ms",
    "L:Lovis_Parked_Pans_Installed",
    "L:Lovis_Parked_Pan1_Oil_Gal", "L:Lovis_Parked_Pan1_Fuel_Gal",
    "L:Lovis_Parked_Pan2_Oil_Gal", "L:Lovis_Parked_Pan2_Fuel_Gal",
    "L:Lovis_Parked_Ground1_Oil_Gal", "L:Lovis_Parked_Ground2_Oil_Gal",
    "L:Lovis_Parked_Ground1_Nacelle_Fuel_Gal", "L:Lovis_Parked_Ground2_Nacelle_Fuel_Gal",
    "L:Lovis_Parked_Ground1_Selector_Fuel_Gal", "L:Lovis_Parked_Ground2_Selector_Fuel_Gal",
    "L:Lovis_Parked_Tank1_Gal", "L:Lovis_Parked_Tank2_Gal",
    "L:Lovis_Parked_Tank3_Gal", "L:Lovis_Parked_Tank4_Gal",
    "L:Lovis_Parked_Temperature_K", "L:Lovis_Parked_Humidity_Pct",
    "L:Lovis_Parked_Selector1", "L:Lovis_Parked_Selector2",
    "L:Lovis_Parked_Nacelle1_Gph", "L:Lovis_Parked_Nacelle2_Gph",
    "L:Lovis_WearRate_Global", "L:Lovis_WearRate_Engines",
    "L:Lovis_WearRate_Propellers", "L:Lovis_WearRate_Electrical",
    "L:Lovis_WearRate_Hydraulics", "L:Lovis_WearRate_Brakes",
    "L:Lovis_WearRate_Vacuum", "L:Lovis_WearRate_Deice", "L:Lovis_WearRate_Tires",
    "L:Lovis_Airframe_Operating_Hours",
    "L:Lovis_Wear_FuelPump1_Health", "L:Lovis_Wear_FuelPump2_Health",
    "L:Lovis_Wear_Magneto1_Health", "L:Lovis_Wear_Magneto2_Health",
    "L:Lovis_Wear_HydPump1_Health", "L:Lovis_Wear_HydPump2_Health",
    "L:Lovis_Airframe_History_Known",
    "L:Lovis_Inspected_Eng1", "L:Lovis_Inspected_Eng2",
    "L:Lovis_Inspected_Prop1", "L:Lovis_Inspected_Prop2",
    "L:Lovis_Inspected_Gen1", "L:Lovis_Inspected_Gen2",
    "L:Lovis_Inspected_FuelPump1", "L:Lovis_Inspected_FuelPump2",
    "L:Lovis_Inspected_Magneto1", "L:Lovis_Inspected_Magneto2",
    "L:Lovis_Inspected_Flap", "L:Lovis_Inspected_Gear",
    "L:Lovis_Inspected_Hyd", "L:Lovis_Inspected_Vac",
    "L:Lovis_Inspected_HydPump1", "L:Lovis_Inspected_HydPump2",
    "L:Lovis_Inspected_Boots", "L:Lovis_Inspected_Brakes",
    "L:Lovis_Inspected_Plug_Foul_1", "L:Lovis_Inspected_Plug_Foul_2",
    "L:Lovis_Wear_Gyro_Health", "L:Lovis_Inspected_Gyro",
    "L:Lovis_Gyro_Cycle_State", "L:Lovis_Gyro_Shutdown_Cages",
    "L:Lovis_Wear_Starter1_Health", "L:Lovis_Wear_Starter2_Health",
    "L:Lovis_Inspected_Starter1", "L:Lovis_Inspected_Starter2",
    "L:Lovis_Starter1_Heat", "L:Lovis_Starter2_Heat",
    "L:Lovis_Fail_Starter1", "L:Lovis_Fail_Starter2",
    "L:Lovis_Wear_Enabled",
    "L:Lovis_OilDilution_1", "L:Lovis_OilDilution_2",
    "L:Lovis_OilDilutionFuel_1", "L:Lovis_OilDilutionFuel_2",
    "L:Lovis_PropDomeTempK_1", "L:Lovis_PropDomeTempK_2",
    "L:Lovis_PropDomeDilution_1", "L:Lovis_PropDomeDilution_2",
    "L:Lovis_PropDomeTime_1", "L:Lovis_PropDomeTime_2"
};

const char* const ControlFieldNames[ControlFieldCount] = {"L:LeftFuelSelector", "L:RightFuelSelector", "L:DC3_fuelquantgauge", "L:CarbHeatLock", "L:SWITCH_Doormain", "L:SWITCH_DoorLuggage", "L:Duckworks_Cabin_Door", "L:Duckworks_Pilot_sliding_window", "L:Duckworks_CoPilot_sliding_window", "L:SWITCH_security", "L:SEAT_arm"};

namespace {
constexpr size_t MaxFileSize = 512 * 1024;
constexpr size_t MaxTitleSize = 1024;
constexpr size_t MaxLogSize = 250;
constexpr size_t MaxLogEntrySize = 1024;

struct Record {
    uint64_t revision;
    std::string parent;
    std::string checksum;
    AircraftState state;
    int version = 15;
};

size_t fieldCountForVersion(int version) {
    return version == 2 ? 41 : version == 3 ? 43 : version == 4 ? 45 :
        version == 5 ? 47 : version == 6 ? 114 : version == 7 ? 139 :
        version == 8 ? 156 : version == 9 ? 176 : version == 10 ? 180 :
        version == 11 ? 188 : version == 12 ? 189 : version == 13 ? 191 :
        version == 14 ? 193 : StateFieldCount;
}

std::string checksum(const std::string& data) {
    uint64_t hash = UINT64_C(14695981039346656037);
    for (unsigned char c : data) {
        hash ^= c;
        hash *= UINT64_C(1099511628211);
    }
    char buffer[17];
    std::snprintf(buffer, sizeof(buffer), "%016llx",
                  static_cast<unsigned long long>(hash));
    return buffer;
}

bool validTitle(const std::string& title) {
    return !title.empty() && title.size() <= MaxTitleSize &&
           title.find('\0') == std::string::npos &&
           title.find_first_not_of(" \t\r\n") != std::string::npos;
}

std::string serialize(const std::string& title, const Record& record, bool includeChecksum) {
    rapidjson::StringBuffer buffer;
    rapidjson::Writer<rapidjson::StringBuffer> out(buffer);
    out.StartObject();
    out.Key("version"); out.Int(record.version);
    out.Key("title"); out.String(title.data(), static_cast<rapidjson::SizeType>(title.size()));
    out.Key("revision"); out.Uint64(record.revision);
    out.Key("parent"); out.String(record.parent.data(), static_cast<rapidjson::SizeType>(record.parent.size()));
    out.Key("values"); out.StartObject();
    for (size_t i = 0; i < fieldCountForVersion(record.version); ++i) {
        out.Key(StateFieldNames[i]);
        out.Double(record.state.values[i]);
    }
    out.EndObject();
    out.Key("controls"); out.StartObject();
    for (size_t i = 0; i < ControlFieldCount; ++i) { out.Key(ControlFieldNames[i]); out.Double(record.state.controls[i]); }
    out.EndObject();
    out.Key("log"); out.StartArray();
    for (const std::string& entry : record.state.log) {
        out.String(entry.data(), static_cast<rapidjson::SizeType>(entry.size()));
    }
    out.EndArray();
    if (includeChecksum) {
        out.Key("checksum");
        out.String(record.checksum.data(), static_cast<rapidjson::SizeType>(record.checksum.size()));
    }
    out.EndObject();
    return std::string(buffer.GetString(), buffer.GetSize());
}

bool exactMembers(const rapidjson::Value& object) {
    const char* names[] = {"version", "title", "revision", "parent", "values", "controls", "log", "checksum"};
    if (!object.IsObject() || object.MemberCount() != 8) return false;
    for (const char* name : names) {
        unsigned count = 0;
        for (auto member = object.MemberBegin(); member != object.MemberEnd(); ++member) {
            if (member->name.IsString() && member->name.GetStringLength() == std::strlen(name) &&
                std::memcmp(member->name.GetString(), name, std::strlen(name)) == 0) ++count;
        }
        if (count != 1) return false;
    }
    return true;
}

bool parse(const std::string& raw, const std::string& title, unsigned slot, Record& record,
           bool migrateAircraftDefaults) {
    if (raw.find('\0') != std::string::npos) return false;
    rapidjson::Document json;
    json.Parse<rapidjson::kParseFullPrecisionFlag>(raw.data(), raw.size());
    if (json.HasParseError() || !exactMembers(json) || !json["version"].IsInt() ||
        (json["version"].GetInt() < 2 || json["version"].GetInt() > 15) || !json["title"].IsString() ||
        std::string(json["title"].GetString(), json["title"].GetStringLength()) != title ||
        !json["revision"].IsUint64() || json["revision"].GetUint64() == 0 ||
        (json["revision"].GetUint64() - 1) % 2 != slot ||
        !json["parent"].IsString() || !json["checksum"].IsString() ||
        !json["values"].IsObject() ||
        json["values"].MemberCount() != fieldCountForVersion(json["version"].GetInt()) ||
        !json["log"].IsArray() || json["log"].Size() > MaxLogSize) return false;
    record.version = json["version"].GetInt();
    record.revision = json["revision"].GetUint64();
    record.parent.assign(json["parent"].GetString(), json["parent"].GetStringLength());
    record.checksum.assign(json["checksum"].GetString(), json["checksum"].GetStringLength());
    if ((record.revision == 1 && !record.parent.empty()) ||
        (record.revision > 1 && record.parent.size() != 16) || record.checksum.size() != 16) return false;
    record.state.values.fill(0);
    record.state.values[41] = 821.18855232;
    record.state.values[42] = 821.18855232 * 4;
    record.state.values[43] = 100;
    record.state.values[44] = 0;
    record.state.values[45] = 50;
    record.state.values[46] = 100;
    initializeExtendedMaintenance(record.state, false);
    for (size_t i = 0; i < fieldCountForVersion(record.version); ++i) {
        const auto& values = json["values"];
        unsigned matches = 0;
        for (auto member = values.MemberBegin(); member != values.MemberEnd(); ++member) {
            if (member->name.GetStringLength() == std::strlen(StateFieldNames[i]) &&
                std::memcmp(member->name.GetString(), StateFieldNames[i], member->name.GetStringLength()) == 0) {
                if (!member->value.IsNumber()) return false;
                record.state.values[i] = member->value.GetDouble();
                ++matches;
            }
        }
        if (matches != 1) return false;
    }
    if (!json["controls"].IsObject() || json["controls"].MemberCount() != ControlFieldCount) return false;
    for (size_t i = 0; i < ControlFieldCount; ++i) {
        unsigned count = 0;
        for (auto member = json["controls"].MemberBegin(); member != json["controls"].MemberEnd(); ++member) {
            if (member->name.GetStringLength() == std::strlen(ControlFieldNames[i]) &&
                std::memcmp(member->name.GetString(), ControlFieldNames[i], member->name.GetStringLength()) == 0) {
                if (!member->value.IsNumber()) return false;
                record.state.controls[i] = member->value.GetDouble(); ++count;
            }
        }
        if (count != 1) return false;
    }
    record.state.log.clear();
    for (const auto& entry : json["log"].GetArray()) {
        if (!entry.IsString()) return false;
        record.state.log.emplace_back(entry.GetString(), entry.GetStringLength());
    }
    if (!validAircraftState(record.state) || checksum(serialize(title, record, false)) != record.checksum)
        return false;
    // Auxiliary journals use zero for absent fields, not aircraft condition defaults.
    if (!migrateAircraftDefaults)
        std::fill(record.state.values.begin() + fieldCountForVersion(record.version),
                  record.state.values.end(), 0);
    return true;
}

std::string pathFor(const std::string& root, const std::string& title, unsigned slot) {
    return root + "lovis_aircraft_v2_" + checksum(title) + "_" + static_cast<char>('0' + slot) + ".json";
}
std::string guardPath(const std::string& root, const std::string& title) {
    return root + "exclusive_guard_v2_" + checksum(title) + ".marker";
}
std::string pendingGuard(const std::string& title) {
    return "LovisControlArchiveOwner v2\n" + title + "\npending\n";
}
bool isCurrent(CurrentCheck check, void* context) { return !check || check(context); }

bool sameFileName(const std::string& left, const std::string& right) {
    if (left.size() != right.size()) return false;
    for (size_t i = 0; i < left.size(); ++i) {
        const auto lower = [](unsigned char ch) {
            return ch >= 'A' && ch <= 'Z' ? ch + ('a' - 'A') : ch;
        };
        if (lower(left[i]) != lower(right[i])) return false;
    }
    return true;
}

bool confirmedAbsent(const std::string& path, const std::string& proofPath) {
    const auto separator = path.find_last_of("\\/");
    const auto proofSeparator = proofPath.find_last_of("\\/");
    if (separator == std::string::npos || proofSeparator == std::string::npos ||
        path.substr(0, separator) != proofPath.substr(0, proofSeparator)) return false;
    // MSFS can report EIO for a missing file; an anchored, complete listing
    // distinguishes that case without treating an unreadable file as absent.
    DIR* directory = ::opendir(path.substr(0, separator).c_str());
    if (!directory) return false;
    const std::string target = path.substr(separator + 1), proof = proofPath.substr(proofSeparator + 1);
    bool foundTarget = false, foundProof = false, complete = false;
    while (true) {
        errno = 0;
        const dirent* entry = ::readdir(directory);
        if (!entry) {
            complete = errno == 0;
            break;
        }
        foundTarget = foundTarget || sameFileName(entry->d_name, target);
        foundProof = foundProof || sameFileName(entry->d_name, proof);
        if (foundTarget) break;
    }
    const bool closed = ::closedir(directory) == 0;
    return complete && closed && foundProof && !foundTarget;
}

StoreResult readFile(const std::string& path, std::string& contents,
                     StoreReadDiagnostic* diagnostic = nullptr, const char* fileName = "",
                     const std::string& absenceProof = "") {
    errno = 0;
    FILE* file = std::fopen(path.c_str(), "rb");
    if (!file) {
        const int error = errno;
        if (error == EIO && !absenceProof.empty() && confirmedAbsent(path, absenceProof))
            return StoreResult::NotFound;
        if (error != ENOENT && diagnostic) *diagnostic = {fileName, "open", error};
        return error == ENOENT ? StoreResult::NotFound : StoreResult::IoError;
    }
    contents.clear();
    char buffer[4096];
    while (true) {
        const size_t count = std::fread(buffer, 1, sizeof(buffer), file);
        if (contents.size() + count > MaxFileSize) {
            std::fclose(file);
            return StoreResult::Corrupt;
        }
        contents.append(buffer, count);
        if (count < sizeof(buffer)) break;
    }
    const bool failed = std::ferror(file) != 0;
    const int readError = errno;
    const int closeResult = std::fclose(file);
    if (diagnostic && failed) *diagnostic = {fileName, "read", readError};
    else if (diagnostic && closeResult != 0) *diagnostic = {fileName, "close", errno};
    return failed || closeResult != 0 ? StoreResult::IoError : StoreResult::Ok;
}

StoreResult writeFile(const std::string& path, const std::string& contents) {
    FILE* file = std::fopen(path.c_str(), "r+b");
    if (!file) return StoreResult::UnknownWrite;
    if (std::fseek(file, 0, SEEK_END) != 0) { std::fclose(file); return StoreResult::UnknownWrite; }
    const long length = std::ftell(file);
    if (length < 0 || static_cast<size_t>(length) > MaxFileSize || std::fseek(file, 0, SEEK_SET) != 0) {
        std::fclose(file); return StoreResult::UnknownWrite;
    }
    std::string padded = contents;
    if (padded.size() < static_cast<size_t>(length)) padded.resize(static_cast<size_t>(length), ' ');
    const size_t count = std::fwrite(padded.data(), 1, padded.size(), file);
    const int flushResult = std::fflush(file);
    const int closeResult = std::fclose(file);
    if (count != padded.size() || flushResult != 0 || closeResult != 0) return StoreResult::UnknownWrite;
    std::string actual;
    const StoreResult result = readFile(path, actual);
    return result == StoreResult::Ok && actual == padded ? StoreResult::Ok : StoreResult::UnknownWrite;
}

StoreResult readSlotsUnchecked(const std::string& root, const std::string& title, Record& head,
                               bool migrateAircraftDefaults,
                               StoreReadDiagnostic* diagnostic = nullptr,
                               const std::string& absenceProof = "") {
    Record records[2];
    StoreResult results[2];
    for (unsigned slot = 0; slot < 2; ++slot) {
        std::string raw;
        results[slot] = readFile(pathFor(root, title, slot), raw, diagnostic,
                                 slot == 0 ? "slot0" : "slot1", absenceProof);
        if (results[slot] == StoreResult::Ok && !parse(raw, title, slot, records[slot], migrateAircraftDefaults)) {
            return StoreResult::Corrupt;
        }
        if (results[slot] != StoreResult::Ok && results[slot] != StoreResult::NotFound) return results[slot];
    }
    if (results[0] == StoreResult::NotFound && results[1] == StoreResult::NotFound) return StoreResult::NotFound;
    if (results[0] != StoreResult::Ok || results[1] != StoreResult::Ok) return StoreResult::RecoveryRequired;
    const unsigned newest = records[0].revision > records[1].revision ? 0 : 1;
    const Record& older = records[1 - newest];
    if (older.revision == std::numeric_limits<uint64_t>::max() ||
        records[newest].revision != older.revision + 1 ||
        records[newest].parent != older.checksum) return StoreResult::Conflict;
    head = std::move(records[newest]);
    return StoreResult::Ok;
}
StoreResult readSlots(const std::string& root, const std::string& title, Record& head,
                      bool migrateAircraftDefaults,
                      StoreReadDiagnostic* diagnostic = nullptr, const std::string& absenceProof = "") {
    std::string guard;
    const StoreResult result = readFile(guardPath(root, title), guard, diagnostic, "guard", absenceProof);
    if (result == StoreResult::NotFound) {
        const StoreResult slots = readSlotsUnchecked(root, title, head, migrateAircraftDefaults, diagnostic, absenceProof);
        if (slots == StoreResult::NotFound || slots == StoreResult::IoError) return slots;
        return StoreResult::RecoveryRequired;
    }
    if (result != StoreResult::Ok) return result;
    if (guard != pendingGuard(title) + "complete\n") return StoreResult::RecoveryRequired;
    const StoreResult slots = readSlotsUnchecked(root, title, head, migrateAircraftDefaults, diagnostic, absenceProof);
    return slots == StoreResult::NotFound ? StoreResult::RecoveryRequired : slots;
}
StoreResult checkedAppend(int fd, const std::string& bytes, size_t offset,
                          CurrentCheck check, void* context) {
    size_t written = 0;
    while (written < bytes.size()) {
        if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
        struct stat info{};
        errno = 0;
        if (::fstat(fd, &info) != 0) return StoreResult::UnknownWrite;
        if (!S_ISREG(info.st_mode) || info.st_size != static_cast<off_t>(offset + written))
            return StoreResult::Conflict;
        if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
        const auto count = ::write(fd, bytes.data() + written, bytes.size() - written);
        if (count <= 0) return StoreResult::UnknownWrite;
        written += static_cast<size_t>(count);
    }
    return isCurrent(check, context) ? StoreResult::Ok : StoreResult::TransitionInvalidated;
}
StoreResult exclusiveFile(const std::string& path, const std::string& raw,
                          CurrentCheck check, void* context) {
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    errno = 0;
    const int fd = ::open(path.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_APPEND, 0600);
    if (fd < 0) return errno == EEXIST ? StoreResult::Conflict : StoreResult::UnknownWrite;
    const StoreResult result = checkedAppend(fd, raw, 0, check, context);
    const int writeError = errno;
    const int closed = ::close(fd);
    if (result != StoreResult::Ok) { errno = writeError; return result; }
    if (closed != 0) return StoreResult::UnknownWrite;
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    std::string actual;
    if (readFile(path, actual) != StoreResult::Ok || actual != raw) return StoreResult::UnknownWrite;
    return isCurrent(check, context) ? StoreResult::Ok : StoreResult::TransitionInvalidated;
}
}

void initializeExtendedMaintenance(AircraftState& state, bool historyKnown) {
    for (size_t i = 47; i < StateFieldCount; ++i) state.values[i] = 0;
    state.values[47] = state.values[48] = 57.5;
    state.values[49] = 47.5;
    for (size_t i : {50, 51, 52, 66, 67, 68}) state.values[i] = 100;
    for (size_t i = 149; i < 155; ++i) state.values[i] = 100;
    state.values[53] = 250;
    for (size_t i = 71; i < 114; i += 3) state.values[i] = historyKnown ? 1 : 0;
    std::fill(state.values.begin() + 156, state.values.begin() + 176, -1);
    state.values[176] = 100;
    state.values[177] = -1;
    state.values[180] = state.values[181] = 100;
    state.values[182] = state.values[183] = -1;
    state.values[188] = 1;
}

bool validAircraftState(const AircraftState& state) {
    if (state.log.size() > MaxLogSize) return false;
    for (double value : state.values) if (!std::isfinite(value)) return false;
    if (state.values[41] < 0 || state.values[41] > 821.18855232 ||
        state.values[42] < 0 || state.values[42] > 821.18855232 * 4) return false;
    if (state.values[43] < 0 || state.values[43] > 100 || state.values[44] < 0) return false;
    if (state.values[19] < 0 || state.values[45] < 0 || state.values[46] < 0) return false;
    for (size_t i = 47; i < 114; ++i) {
        const double value = state.values[i];
        if (value < 0) return false;
        if (i < 50 && value > 120) return false;
        if (((i >= 50 && i <= 52) || (i >= 66 && i <= 68)) && value > 100) return false;
        if (i == 53 && value > 1000) return false;
        if (i >= 54 && i <= 65 && value > 10000) return false;
        if (i >= 69 && ((i - 69) % 3 == 2 ? value != 0 && value != 1 :
            value > 999999999 || ((i - 69) % 3 == 1 && std::floor(value) != value))) return false;
    }
    const auto& v = state.values;
    if ((v[114] != 0 && v[114] != 1 && v[114] != 2) ||
        std::any_of(v.begin() + 115, v.begin() + 139, [](double value) { return value < 0; })) return false;
    if (v[114] == 0) {
        if (std::any_of(v.begin() + 115, v.begin() + 139, [](double value) { return value != 0; })) return false;
    } else {
        for (size_t i : {115, 116, 117})
            if (v[i] > 9007199254740991.0 || std::floor(v[i]) != v[i]) return false;
        if (v[116] > v[115] || v[117] > v[115] || (v[118] != 0 && v[118] != 1) ||
            v[119] + v[120] > 42.0 * 54 * 2 / 231 + 1e-9 ||
            v[121] + v[122] > 42.0 * 54 * 2 / 231 + 1e-9 ||
            (v[118] == 0 && (v[119] != 0 || v[120] != 0 || v[121] != 0 || v[122] != 0)) ||
            v[133] > 400 || v[134] > 100) return false;
        for (size_t i : {135, 136})
            if (v[i] > 4 || std::floor(v[i]) != v[i]) return false;
    }
    for (size_t i = 139; i < 148; ++i)
        if (v[i] < 0 || v[i] > (i == 139 ? 3 : 4) || std::floor(v[i]) != v[i]) return false;
    if (v[148] < 0 || v[148] > 999999999) return false;
    for (size_t i = 149; i < 155; ++i)
        if (v[i] < 0 || v[i] > 100) return false;
    if (v[155] != 0 && v[155] != 1) return false;
    for (size_t i = 156; i < 176; ++i)
        if (v[i] < -1 || v[i] > 100 || (v[i] < 0 && v[i] != -1)) return false;
    if (v[176] < 0 || v[176] > 100 || v[177] < -1 || v[177] > 100 ||
        (v[177] < 0 && v[177] != -1)) return false;
    for (size_t i : {178, 179})
        if (v[i] < 0 || v[i] > 3 || std::floor(v[i]) != v[i]) return false;
    for (size_t i : {180, 181})
        if (v[i] < 0 || v[i] > 100) return false;
    for (size_t i : {182, 183})
        if (v[i] < -1 || v[i] > 100 || (v[i] < 0 && v[i] != -1)) return false;
    for (size_t i : {184, 185})
        if (v[i] < 0 || v[i] > 180) return false;
    for (size_t i : {186, 187})
        if (v[i] != 0 && v[i] != 1) return false;
    if (v[188] != 0 && v[188] != 1) return false;
    for (size_t i : {189, 190})
        if (v[i] < 0 || v[i] > 6) return false;
    for (size_t i : {191, 192})
        if (v[i] < 0 || v[i] > 29) return false;
    for (size_t i : {193, 194})
        if (v[i] != 0 && (v[i] < 150 || v[i] > 600)) return false;
    for (size_t i : {195, 196})
        if (v[i] < 0 || v[i] > 1) return false;
    for (size_t i : {197, 198})
        if (v[i] < 0 || v[i] > 315537897599.0) return false;
    for (double value : state.controls) if (!std::isfinite(value)) return false;
    for (const std::string& entry : state.log) {
        if (entry.size() > MaxLogEntrySize || entry.find('\0') != std::string::npos) return false;
    }
    return true;
}

StateStore::StateStore(std::string root, std::string absenceProofRoot, bool migrateAircraftDefaults)
    : root_(std::move(root)), absenceProofRoot_(std::move(absenceProofRoot)),
      migrateAircraftDefaults_(migrateAircraftDefaults) {}

StoreResult StateStore::load(const std::string& title, StoredState& state,
                             StoreReadDiagnostic* diagnostic) const {
    if (diagnostic) *diagnostic = {};
    if (!validTitle(title)) return StoreResult::InvalidInput;
    Record record;
    const std::string absenceProof = absenceProofRoot_.empty() ? "" : guardPath(absenceProofRoot_, title);
    const StoreResult result = readSlots(root_, title, record, migrateAircraftDefaults_, diagnostic, absenceProof);
    if (result == StoreResult::Ok) {
        state = {record.revision, record.checksum, std::move(record.state)};
    }
    return result;
}

StoreResult StateStore::probe(const std::string& title, StoredState& state,
                              StoreReadDiagnostic* diagnostic, CurrentCheck current, void* context) const {
    StoreReadDiagnostic failure{};
    StoreResult result = load(title, state, &failure);
    if (diagnostic) *diagnostic = failure;
    if (result != StoreResult::IoError || failure.error != EIO ||
        !absenceProofRoot_.empty() || !isCurrent(current, context)) return result;

    // A verified, separate marker anchors directory listings without touching aircraft records.
    const std::string anchor = root_ + "directory_anchor_v1.marker";
    const std::string marker = "LoVis storage directory anchor v1\n";
    std::string actual;
    if (readFile(anchor, actual) != StoreResult::Ok || actual != marker) {
        const StoreResult created = exclusiveFile(anchor, marker, current, context);
        if (created != StoreResult::Ok && created != StoreResult::Conflict) return result;
        if (!isCurrent(current, context) ||
            readFile(anchor, actual) != StoreResult::Ok || actual != marker) return result;
    }
    if (!isCurrent(current, context)) return StoreResult::TransitionInvalidated;
    Record record;
    failure = {};
    result = readSlots(root_, title, record, migrateAircraftDefaults_, &failure, anchor);
    if (diagnostic) *diagnostic = failure;
    if (!isCurrent(current, context)) return StoreResult::TransitionInvalidated;
    if (result == StoreResult::Ok)
        state = {record.revision, record.checksum, std::move(record.state)};
    return result;
}

StoreResult StateStore::save(const std::string& title, const AircraftState& state,
                             bool confirmNew, StoredState& saved) const {
    (void)confirmNew;
    if (!validTitle(title) || !validAircraftState(state)) return StoreResult::InvalidInput;
    Record prior;
    StoreResult result = readSlots(root_, title, prior, migrateAircraftDefaults_);
    if (result == StoreResult::NotFound) return StoreResult::ConfirmationRequired;
    if (result != StoreResult::Ok) return result;
    if (prior.revision == std::numeric_limits<uint64_t>::max()) return StoreResult::RevisionExhausted;
    Record next{prior.revision + 1, prior.checksum, "", state};
    next.checksum = checksum(serialize(title, next, false));
    const std::string firstRaw = serialize(title, next, true);
    if (firstRaw.size() > MaxFileSize) {
        return StoreResult::InvalidInput;
    }
    result = writeFile(pathFor(root_, title, static_cast<unsigned>((next.revision - 1) % 2)),
                       firstRaw);
    if (result != StoreResult::Ok) return result;
    Record verified;
    result = readSlots(root_, title, verified, migrateAircraftDefaults_);
    if (result != StoreResult::Ok) return StoreResult::UnknownWrite;
    if (verified.revision != next.revision || verified.checksum != next.checksum) return StoreResult::UnknownWrite;
    saved = {verified.revision, verified.checksum, std::move(verified.state)};
    return StoreResult::Ok;
}
StoreResult StateStore::create(const std::string& title, const AircraftState& state, bool confirmed,
                               StoredState& saved, CurrentCheck check, void* context) const {
    if (!validTitle(title) || !validAircraftState(state)) return StoreResult::InvalidInput;
    if (!confirmed) return StoreResult::ConfirmationRequired;
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    Record first{1, "", "", state};
    first.checksum = checksum(serialize(title, first, false));
    Record second{2, first.checksum, "", state};
    second.checksum = checksum(serialize(title, second, false));
    const std::string raws[] = {serialize(title, first, true), serialize(title, second, true)};
    if (raws[0].size() > MaxFileSize || raws[1].size() > MaxFileSize) return StoreResult::InvalidInput;
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    // Freshness assumes SDK EXCL conformance; EIO proves neither absence nor existence.
    errno = 0;
    const int guard = ::open(guardPath(root_, title).c_str(), O_WRONLY | O_CREAT | O_EXCL | O_APPEND, 0600);
    if (guard < 0) return errno == EEXIST ? StoreResult::Conflict : StoreResult::UnknownWrite;
    StoreResult result = checkedAppend(guard, pendingGuard(title), 0, check, context);
    if (result == StoreResult::Ok) {
        for (unsigned slot = 0; slot < 2; ++slot) {
            result = exclusiveFile(pathFor(root_, title, slot), raws[slot], check, context);
            if (result != StoreResult::Ok) {
                if (result == StoreResult::Conflict) result = StoreResult::PartialSetup;
                break;
            }
        }
    }
    Record verified;
    if (result == StoreResult::Ok &&
        (readSlotsUnchecked(root_, title, verified, migrateAircraftDefaults_) != StoreResult::Ok ||
         verified.revision != 2 || verified.checksum != second.checksum)) result = StoreResult::UnknownWrite;
    if (result == StoreResult::Ok)
        result = checkedAppend(guard, "complete\n", pendingGuard(title).size(), check, context);
    const int error = errno;
    const int closed = ::close(guard);
    if (result == StoreResult::Conflict) result = StoreResult::PartialSetup;
    if (result != StoreResult::Ok) { errno = error; return result; }
    if (closed != 0) return StoreResult::UnknownWrite;
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    if (readSlots(root_, title, verified, migrateAircraftDefaults_) != StoreResult::Ok ||
        verified.revision != 2 || verified.checksum != second.checksum) return StoreResult::UnknownWrite;
    if (!isCurrent(check, context)) return StoreResult::TransitionInvalidated;
    saved = {verified.revision, verified.checksum, std::move(verified.state)};
    return StoreResult::Ok;
}
}
