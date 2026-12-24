#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace lovis {
constexpr size_t StateFieldCount = 199;
extern const char* const StateFieldNames[StateFieldCount];

constexpr size_t ControlFieldCount = 11;
extern const char* const ControlFieldNames[ControlFieldCount];

struct AircraftState {
    std::array<double, StateFieldCount> values;
    std::vector<std::string> log;
    std::array<double, ControlFieldCount> controls{};
};

bool validAircraftState(const AircraftState& state);
void initializeExtendedMaintenance(AircraftState& state, bool historyKnown);

struct StoredState {
    uint64_t revision;
    std::string checksum;
    AircraftState state;
};

enum class StoreResult {
    Ok,
    NotFound,
    InvalidInput,
    IoError,
    Corrupt,
    Conflict,
    ConfirmationRequired,
    RevisionExhausted,
    PartialSetup,
    UnknownWrite,
    RecoveryRequired,
    TransitionInvalidated
};
using CurrentCheck = bool (*)(void*);

struct StoreReadDiagnostic {
    const char* file = "";
    const char* operation = "";
    int error = 0;
};

class StateStore {
public:
    explicit StateStore(std::string root, std::string absenceProofRoot = "",
                        bool migrateAircraftDefaults = true);
    StoreResult load(const std::string& title, StoredState& state,
                     StoreReadDiagnostic* diagnostic = nullptr) const;
    StoreResult probe(const std::string& title, StoredState& state,
                      StoreReadDiagnostic* diagnostic, CurrentCheck current, void* context) const;
    StoreResult save(const std::string& title, const AircraftState& state,
                     bool confirmNew, StoredState& saved) const;
    StoreResult create(const std::string& title, const AircraftState& state, bool confirmed,
                       StoredState& saved, CurrentCheck current = nullptr, void* context = nullptr) const;

private:
    std::string root_;
    std::string absenceProofRoot_;
    bool migrateAircraftDefaults_;
};
}
