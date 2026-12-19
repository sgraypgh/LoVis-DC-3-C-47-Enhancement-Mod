LOVIS SIMULATIONS
DC-3 AND C-47 ENHANCEMENTS
Microsoft Flight Simulator 2024

WELCOME

LoVis grew from a love of the Douglas DC-3 and C-47 and a desire to make
their operation in the simulator more immersive and believable. The project
builds on the default aircraft and the Duckworks Enhanced DC-3, adding depth
to the way pilots prepare, operate and care for the aircraft.

The goal is not simply to add switches or numbers. LoVis aims to make
systems respond in ways a pilot can observe: electrical sources and loads,
hydraulic pressure and movement, fuel selection, engine and propeller
indications, ice protection, ground preparation and maintenance all have a
role in the experience. Where the simulator cannot reproduce a real system
directly, LoVis uses practical approximations informed by available aircraft
references and simulator testing.

THE AIRCRAFT

LoVis provides DC-3 and C-47 configurations with Classic and Retrofit
cockpits. Depending on the selection, features include:

- Electrical, hydraulic, fuel, engine, propeller, de-icing and instrument
  enhancements integrated with the underlying simulator aircraft.
- A custom Classic Sperry gyropilot; Retrofit uses the electronic KAP140.
- Ground equipment, external engine preheat and cold-weather approximations.
- A LoVis Logbook EFB for flight data, diagnostics, servicing, maintenance
  records, aircraft condition and planning references. Its launcher name is
  independent of aircraft loading; the open app identifies the current aircraft.
- C-47 cabin-heating and crew/troop oxygen approximations, and aircraft
  selections for different passenger, cargo and troop configurations.

Features, cockpit controls and validation status differ by configuration.
Some behavior remains a simulator approximation or awaits further testing.
Aircraft selections can have separate persistent records; inspect the
selected aircraft's record before requesting servicing or changes.
The EFB is organized into DISPATCH, PRE-FLIGHT, FLIGHT LOG, MAINTENANCE and
SETTINGS, with focused subpages for saved parking, ground services,
active-flight information, crew oxygen servicing, inspections, the continuous
log, simulation options and failures.

The DISPATCH weight-and-balance planner shows individual live and planned
fuel tanks and payload stations for the loaded aircraft, alongside a DC-3
planform and live/approximate planned CG readouts. Passenger rows, troop
stations or cargo sections follow the selected configuration. The drawing
plots live and planned CG and the shipped forward/aft CG limits approximately
using C-47 station and MAC data;
the side-by-side separation is for clarity, not lateral balance. The drawing
and simulator datum mapping are unverified, and this is not an approved
loading envelope. Blank fields follow live values; pressing APPLY attempts
the changes immediately when ground safeguards pass and checks readback.
The C-47 configurations use the AN 01-40NC-60 forward and aft CG limits of
11% and 28% MAC in their flight-model configuration; simulator mapping and
the behavior of those settings still require validation. The shipped civil
DC-3 limits displayed are 11% and 27% MAC. Custom flight-model edits are not
read by the graphic.

On Classic, LINE SERVICING controls the engine covers independently of the
heater. Install the covers before requesting heat; disconnecting the heater
leaves the covers installed. Remove the covers and both independently
controlled oil-cooler plugs before starting. There is no starter interlock.
Install or remove covers only parked, brake set, engines stopped; disconnect
the heater before removal. Cover state is saved per aircraft title.
The two hose destinations and wheeled cart geometry are approximations.
Pilot-run simulator checks confirmed rounded rubber tyres and solid hubs,
ground placement and hose alignment, light custom exhaust, and audible heater
sound in walkaround. Cockpit and spot-view sound were confirmed previously.
Disconnecting the heater removes the carts, hoses and exhaust.
Cart orientation and hose routing are revised: the cart turns 180 degrees,
both Classic outlets share its end face side by side, and the aft engine-end
hose connection moves forward 10 inches. The cart connections are swapped so
the forward hose is right and the aft hose left in the pilot's reference view.
Both hose mouths seat flush on the end panel with a 30 cm straight section
perpendicular to the panel before bending toward the engines.
These adjustments await visual checks.
Use CART for the normal startup procedure.
Cockpit settings are saved per aircraft title and restored only on eligible
cold, parked loads. Fuel selector routing is checked against the cockpit
indications; interrupted restores stop for review instead of retrying.
FLIGHT / Diagnostics contains FUEL SELECTOR RESTORE REVIEW for an explicit
pilot review and recovery while parked with engines and starters stopped.
Recovery does not alter maintenance records or send selector events. After
recovery, reload the aircraft; the old fuel setting is skipped, and replay
is re-armed only after a new matching selector snapshot is saved. Simulator
validation of the expanded persistence behavior remains outstanding.
Maintained switches and valves include cowl selectors AND actual openings,
carburetor-heat positions/locks, hydraulic isolation, ignition/magnetos, boost
pumps, fitted blower/heating/oxygen controls, lights, audio and radio
power/volume/mode settings. Pilot and copilot yoke visibility is also saved
independently. These are title-scoped cockpit preferences, not
maintenance-record edits.
Both fire-panel covers, the engine selector and latched fuel/oil cutoff
handle positions are saved. Fuel routing uses the existing checked selector
restore; restoring a handle does not repeat its emergency command. Separate
modeled left/right oil-cutoff states are retained, without applying a cutoff
to another engine merely because the selector changed. Deliberate oil-handle
movement sets/clears the selected side's modeled cutoff.
The extinguisher handle is restored pulled only with an already-used bottle
and an open fire cover; otherwise it returns to rest with a diagnostic.
Discharge requires a fresh pull after owner activation. Reloading or refilling
with the handle held cannot discharge again. Bottle state remains in the
existing maintenance record; this change neither refills nor resets it.
These expanded fire-panel restore behaviors require a safe live reload check.
Cowl and carb-lock writers wait for confirmed
restoration; normal OPEN/CLOSED/TRAIL operation then resumes. Native cowl
and carb positions are rounded to their event resolution; light and radio
volume settings use whole percentages.
Manifold selector input-state synchronization waits for an admitted, completed
cold restore; the cowl selector input states use the same guard. Hot and
airborne starts keep their scenario state.
Cowl readback uses native 16384-unit percent resolution with commands capped
at 16383 (99.993896% open); confirmation checks that quantized percentage.
A rejected cockpit-control packet stops restoration without retrying (stop
reason 24). The persistence view's JavaScript console records the outbound
events and guarded values for diagnosis; do not clear records to recover.
TRAIL cowl targets and caches are bounded to 0-16383. Restoration can replace
an inherited finite out-of-range TRAIL cache only if its current value still
matches the captured value exactly. New commands and saved native openings
remain range-checked; parked/stopped admission and no-retry behavior remain.
Throttle, propeller and mixture levers are not restored. Parked apron starts
initialize all six levers at 0%; other scenarios and hardware inputs can
change them. Gear/flap movement
handles retain safe startup behavior; restoring the flap
isolation valve neutralizes only an untouched startup flap handle. Momentary
starter, primer, feather, test, quick-start and emergency/discharge actions are
never replayed. CART is not reconnected automatically. GPS navigation plans
and other internal avionics pages are outside cockpit switch persistence.
Read-only cockpit validation snapshots are available with:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1 -CockpitDetail

EFB FLIGHT LOG > ACTIVE FLIGHT > CHECKLIST presents the LoVis C-47 Chapter 19
abbreviated normal, cold-weather and emergency procedures. PREVIOUS / NEXT
SECTIONS reaches all 18 section buttons in small groups without a hidden
scrolling selector. Select a section using its button;
the selected procedure scrolls independently and remains selected across
page refreshes and Flight-tab changes. This is a read-only simulator aid,
not an approved real-aircraft checklist. Use the expanded manual and the
applicable aircraft charts; Classic and Retrofit equipment differ.

The EFB Line Servicing page describes estimated water in each tank sump or
strainer as NONE (<0.1 mL), TRACE (0.1 to <2 mL), GLOBULES (2 to <15 mL), LAYER
(15 to <120 mL), or ALL (120 mL or more). ALL means enough modeled water to
fill an assumed 4 oz (approximately 120 mL) draw into a 12 oz tester, not that
the tank contains only water. NONE is below the visual-display resolution,
not a claim of mathematically zero water: draining clears the selected
quantity, but tiny modeled condensation resumes. Stored water, warning
boundaries and servicing are unchanged. These are display assumptions, not measured
samples. Over 0.1 mL still shows CHECK; sediment remains numeric. Fuel-drain
walkaround markers are not included.

The Line Servicing safety controls place or remove both oil drip pans. Safety
devices retain their last installed or removed states per aircraft title.
On the first load without a saved state, the pans start removed and the other
devices retain their previous parked-start defaults. Pan placement or removal
requires the aircraft parked, parking brake set, and both engines stopped.
The Duckworks aircraft-restraints switch is saved with the cockpit settings
and restored on a parked cold load. The parking-brake knob and tailwheel lock
are saved per aircraft title too. On a safe parked cold load the saved knob
position is restored after other controls, including RELEASED; the aircraft
may roll if restraints are off. Restraints can hold the native brake even with
the knob released. Older settings without a saved knob retain the load default
until the first save. A saved release waits for initial parked accounting;
pilot changes and unsafe restore conditions take priority.
These brake and tailwheel restore behaviors still require live reload checks.
Remove the pans before flight.
Separate LEFT and RIGHT OIL COOLER PLUG controls are available on Line
Servicing. Each is a red padded inlet plug with a pull handle and REMOVE
BEFORE FLIGHT streamer. The tapered round insert uses the supplied 11-inch
cooler-core reference. Its outer sealing face is 315.4 mm (about 12.42 inches),
an estimated 18-mm radial overlap for the installed inlet lip, not a larger
radiator core. Inlet fit remains subject to visual confirmation.
New plugs start REMOVED, including when upgrading an existing safety-device
record. Later placement is saved independently per aircraft title.
Install/remove requires parked, brake set, both engines and starters stopped.
All safety-device removal is refused airborne by aircraft-side logic;
EFB controls and the Classic/Retrofit chock switch also enforce the ground gate.
Walkaround clicks remain tabled; operate the new plugs through the EFB only.

A plug blocks cooling AIR, not oil flow and not engine starting. Independently
of fault-effects switches, a running plugged engine receives a bounded estimate
of lost cooler heat rejection. Thermostat opening ramps from zero at 70 C to
full at 75 C; these thresholds are provisional, not verified component data.
Effective airflow combines native TRUE airspeed (an air-relative wind/ram
proxy, not ground speed) with an estimated 25-knot propwash at 1700 RPM and
20 inHg, scaled by RPM/manifold pressure. Directional inlet flow is not modeled.
Cooling effectiveness is airflow / (airflow + 40 knots). Lost cooling uses
the positive oil-to-ambient temperature difference, a 0.0024/sec reference
coefficient for 29 gallons, and inverse oil quantity bounded to 5-29 gallons.
The added rate is capped at 0.08 C/sec; no warming is added below thermostat
opening or when ambient is hotter than the oil. Idle can produce a small
effect once warm; a brief run-up need not reveal blockage.
Native cowl/airspeed cooling still runs: this is a heat-rejection compensation,
not direct control of MSFS cooler airflow. Removal stops the compensation
without instantly cooling oil. Hot oil above 85 C adds a modeled pressure deficit of
2.5 PSI/C, capped at 35 PSI, using the native 0.8/sec pressure response rate.
Thus its added pressure deficit targets 12.5 PSI at 90 C, 25 PSI at 95 C,
and the 35-PSI cap at 99 C and above; actual pressure also depends on the
native engine baseline. The stronger heat-loss/pressure calibration uses the
pilot's supplied estimates and the observed weak response as provisional
targets, not verified real-aircraft measurements. Unplugged native engine
temperature and pressure configuration is unchanged.
This deficit continues after removal until the oil cools. Existing measured-
temperature wear/fault logic handles sustained overheating; no instant
seizure, forced shutdown, automatic feather or automatic plug removal is added.
These coefficients are simulator assumptions, not measured blocked-cooler
DC-3 data. Suggested extended-run timelines are qualitative guidance, not
guaranteed MSFS timing or aircraft operating limits.
Normal plug temperature/pressure effects do not inject faults or enable other
failure effects. Existing maintenance wear tracking is unchanged.
Offline surrogate checks are not a validation of the complete native solver.
For simulated abnormal operation, reduce heat generation and monitor native
oil temperature/pressure and CHT; power/RPM reduction lowers the added heat.
Use the aircraft's validated procedures/limits, not these modeled coefficients
as an emergency checklist. Plug operational behavior still needs pilot-run
validation; no live overheating/fault test has been performed.

ENGINE WEAR CONSEQUENCES
With the restored maintenance record ready and ENGINES fault effects enabled,
engine health below 75% progressively reduces the native throttle command,
reaching a 20% command reduction at 10% health. This is a simulator proxy,
not a 20% horsepower prediction; actual manifold pressure and power depend on
the native engine model and pilot controls. Existing doubled running-oil
consumption below 75% health is tracked even in MASTER TRACK ONLY.
An experimental low-oil-pressure rule also reduces engine health while
running above 1,200 RPM with oil pressure below 20 PSI, after 30 consecutive
seconds. Damage accumulates at 0.05 condition points per excess second and
resets its exposure timer when the condition clears. These values are
provisional simulation assumptions, not operating limits; this rule has not
been validated in MSFS.
While running, an engine at or below 10% health records a
deterministic wear failure. The threshold is a simulator assumption, not a
real reliability statistic or operating limit. A wear failure records ENG, latches the existing engine
failure flag, and uses the existing native failure integration; targeted
engine item work resets the associated health and flag. TRACK ONLY or
disabled ENGINES effects suppress the throttle and native failure effects;
they do not stop wear/oil tracking, erase faults, or suppress unrelated
existing failure models. The new behavior needs pilot-run MSFS validation;
no fault injection or live engine-failure testing has been performed.

The former random maintenance-fault draw is removed in this in-progress
repository build. The tracked vacuum-pump condition records a vacuum failure
at 10% while engine 1 runs; the VACUUM effects switch controls its native
effect. Each generator records a failure at 10% condition while its engine
runs; ELECTRICAL effects control its native effect. A propeller at 10%
condition records governor runaway when overspeed continues beyond 30 seconds;
ENGINES effects control its action. These thresholds and their causal
associations are provisional assumptions, not validated reliability data.
At 10% brake condition, an applied brake that has entered thermal fade can
record a failure on that side. The BRAKES effects switch controls its native
effect; brake-pair overhaul clears the failure. This is also an assumed model.
Engine-driven fuel pumps and paired magnetos have separate condition: assumed
normal running wear is 0.075 and 0.06 points/hour respectively. At 25% the
affected pump records an assumed seal leak; at 10% it records failure.
ENGINES effects gate the modeled fuel loss and failure, and a working boost
pump can supply the engine. Pump overhaul clears both pump faults.
The first magneto faults below 25%, the second at 10%; ignition item overhaul
restores their shared condition and clears ignition/plug faults. Hydraulic
pumps each lose 0.04 points/hour while their engine runs, plus an assumed
18 points/hour when the maintenance reserve is below 25%; at 10% the affected
pump records failure. Hydraulic item overhaul restores both pumps but does
not refill fluid. These are assumptions, not measured life limits.
Prolonged ground idle below 1,200 RPM with mixture above 85% adds plug fouling
after two minutes; the existing higher-power/lean cleanup remains available.
Strainer water above 10 ml or sediment above 5 ml progressively reduces a
modeled engine throttle factor to a minimum of 50% when ENGINES effects are
enabled. Cleaning the strainer removes that modeled restriction. The amounts
and response are assumed, not calibration or an operating procedure.

EFB SETTINGS > SIM OPTIONS > WEAR & STARTING CONDITION controls persist per
aircraft: global REAL-TIME 1x,
LOW 2x, MEDIUM 5x or HIGH 10x, with independent system overrides. Acceleration
applies to modeled condition loss and damage, including hydraulic bypass and
rich-idle fouling, not time counters, weather, fluid consumption or physical
brake temperatures. Assumed LIGHT, MODERATE and HEAVY condition presets require
parked, stopped, unpaused conditions and an explicit second confirmation.
They replace component conditions and assumed airframe operating age, retain
fluids and recorded faults, and restart component counters with prior history
unknown. Overhauling a
component does not reset airframe age. Preset ages and rates are simulation
assumptions, not verified historical values. Optional EFB test diagnostics
are off by default and do not replace cockpit instruments or warnings.
This remains an unvalidated development build, not ready for deployment.
An assumed frozen-SHIP-battery damage model records wiring damage after
30 equivalent seconds above 100 A with SHIP connected; electrical wear
acceleration applies to this damage exposure. If ELECTRICAL effects are on
when the threshold is crossed, it also records a transient fire/smoke cue;
this is not a simulated fire or source of fumes. Isolating the main DC bus
clears the cue after ten seconds. These thresholds are assumptions. Wiring
repair and battery replacement are separate guarded services.
The pump seal leak is not a general fuel-line or tank damage model. Fabric, hinges,
trim, structural corrosion and damage,
oleo damage, heater/CO hazards, oxygen regulator faults, boot tears
and diminished boot ice removal are not newly simulated. Tire condition and
pressure track wear. Native tire traction is unchanged; the new tire-failure
effects below approximate sound, appearance and asymmetric ground handling.
Existing gear/flap, hydraulic, vacuum, carburetor ice and cold-weather models
remain separate approximations, not a complete implementation of the guide.
Tailwheel shimmy is experimental and described below, not a validated model.
Flap wear uses the assumed relief load curve, a five-percentage-point position
tolerance and five seconds of sampled excess load before damage. Sustained
excess still causes wear even when the relief valve is open; the tolerance,
delay and damage rate are unvalidated assumptions, not operating limits.
Optional EFB diagnostics can flag low oil pressure, strainer restriction,
oxygen unavailability, brake fade and worn boots; a boot warning does not
mean native ice removal has been modified. These cues are not flight warnings.
Existing recorded faults are not cleared. External simulator failures remain
independent. The vacuum threshold is an unvalidated simulator assumption.
Hydraulic maintenance health now decreases by 0.02 points per operating hour.
Below 50% health, the maintenance reserve progressively leaks, reaching
0.5 percentage point per hour at 10% health; the HYD squawk is recorded.
Item repair restores health but does not refill the reserve. These rates are
provisional assumptions and need live validation; reserve tracking continues
in TRACK ONLY and hydraulic fault effects remain separately gated.

The experimental ground-fuel-spill visual is calibrated to approximately
5 feet across at 1 gallon, 16 feet at 10 gallons, and 70 feet at 200 gallons.

PERSISTENT PARKED LEAKAGE
Parked oil seepage, fuel loss, water accumulation, pan contents and ground
amounts now use real elapsed time, including time with MSFS closed. Accounting
starts after a safely parked observation: both engines fully stopped, parking
brake set, controls restored and safety-device state loaded. The first load
after upgrading establishes a baseline; it does not invent earlier leakage.
Some MSFS apron/fuel presets reset native tank quantities on reload. On the
first safely parked owner update only, LoVis compares the loaded quantities
with its saved parked baseline and journals a one-way correction to the saved
amount after elapsed modeled leakage. It can only reduce native fuel; if any
tank would need fuel added to reach the saved result, accounting refuses and
requires review. An intentionally different higher loadout can therefore be
reduced to the previously saved quantity. Never clear/reset the saved record
or use service to bypass a refusal.
Time acceleration does not accelerate this model. While MSFS is open,
accounting waits during pause; the next unpaused observation includes elapsed
wall-clock time. An engine start or departure ends the parked interval.

Oil seepage is a simulator assumption, scaled by engine health: the normal
reference loses about 32.5 oz per engine over five days; worn engines can lose
about 80 oz. Seepage tapers through day five, then its rate halves each day.
Quantities are limited by remaining oil; seepage alone is not a fault diagnosis.
An open selector loses an assumed 0.75 GPH at/above freezing, rising linearly
to 15 GPH at -20 C. Existing enabled engine fuel-leak faults additionally use
an explicit assumed parked nacelle rate of 12 GPH, not a historical measurement.
All leaks share available tank fuel. Closed-session fuel/water calculations
use the last observed temperature/humidity, not reconstructed historical weather.
Strainer water adds an assumed 0.25 mL/hour with its selector open; tank water
uses the existing humidity/headspace model without a second live accumulation.

The Classic/Retrofit C-47 PaxCargo exterior uses aircraft GROUND VELOCITY,
not avatar-sensitive GPS speed, for chock/extinguisher and CART/door visibility.
The three cockpit switches on the door-warning panel are labeled CHOCKS,
DOOR and CARGO. The original chocks and ground extinguishers are a combined
set operated by the CHOCKS switch or the EFB Line Servicing control.
Chocks hold the aircraft using the simulator parking brake, but pedal animation
and toe-brake sounds follow pilot input when the parking-brake knob is released.
The original restraint/connection states and 0.1-knot aircraft limit remain.
Engine starts no longer automatically stow the stock restraints, and warm
shutdown no longer deploys them. Use the cockpit AIRCRAFT RESTRAINTS switch
to place or remove them; parking-brake control remains. The EFB chock control
uses the same aircraft switch and brake interlock. Both Classic/Retrofit
cockpits use the LoVis brake template.
Other exterior layouts require separate validation. The override is generated
with tools\Build-GroundEquipmentVisibility.cjs from the installed Duckworks
PaxCargo exterior; upstream files are not changed.

TAILWHEEL SHIMMY AUDIO CANDIDATE

Classic has a sound-only shimmy cue and read-only HYDRAULICS diagnostics.
It does not oscillate the wheel or change steering, brakes, forces, tire wear
or maintenance records. Tire tread/pressure are risk proxies, not measurements
of caster bearings or a shimmy damper. Retrofit is unchanged.
Assumptions: cue risk begins below 75% tail tread or 45 PSI; speed scales it
from zero at 5 knots to full modeled risk at 15 knots. Intensity eases in/out;
the existing inside structural-rattle event is gated at 6 Hz while active.
Normal structural rattle is suppressed during the cue to avoid doubling it.
The cue clears when locked, airborne, tail compression is at most 5%, slewing,
paused, or the owner is not ready. Healthy tires do not request the cue.
This audio-only cue also works in TRACK ONLY; it introduces no failure effect.
Stock Wwise response and audibility require pilot-run simulator acceptance.
No new exterior sound or custom soundbank is claimed.

EXPERIMENTAL PHYSICAL SHIMMY (OFF BY DEFAULT)

SETTINGS > EXPERIMENTAL TAILWHEEL SHIMMY offers a separate, nonpersistent
Classic-only opt-in. Click ENABLE, then CONFIRM within 15 seconds while
parked below 0.5 knots, brake set, both engines stopped and owner ready.
Changing aircraft, losing parking safety or expiry cancels confirmation.
DISABLE remains available while moving. This is not enabled by deployment.
The sound cue remains independent; TRACK ONLY does not prevent this explicitly
authorized handling experiment.

The native owner uses a SimConnect visual-frame callback to request an
unindexed ROTATION VELOCITY BODY Y write in radians per second: a 3 Hz sine
using sound-cue severity, at most 4 degrees per second. One observed MSFS yaw
write read back 3.28084 times the requested value, so writes use a 0.3048
compensation; the existing readback guard still stops on mismatch. The same
native yaw writer serves tire pull. This compensation requires live validation.
It replaces its
previous nominal additive contribution rather than repeatedly adding the sine
to itself. Existing/native pilot yaw is
retained in this arithmetic, but actual physics between samples cannot be
separated perfectly. No steering, rudder, brake or wheel-animation commands,
condition changes or aircraft-record additions are made.

Conservative, assumed native gates: ground contact, advancing motion, no slew,
unlocked tailwheel, tail compression above 20%, speed strictly 5-25 knots,
parking brake released, each brake below 10%, rudder below 15%, caster angle
below 0.35 radians and baseline yaw below 0.175 radians/second. Visual frames
over 80 ms, paused simulation time, or a maintenance-owner heartbeat older
than one second do not request vibration. If the callback is unavailable,
the EFB cannot enable the experiment. Disable, pause, loss of a gate or owner close
removes the last contribution on the next native publication. Owner failures
attempt an identity-checked release even after fencing. Lifecycle invalidation
discards old-aircraft contribution state and resets the opt-in on the next
publication; it never writes a cleanup rate into a different aircraft.
SDK failures/readback mismatches fence the owner and report release failures
explicitly when cleanup or a yaw write cannot be verified. Other confirmed
physical-shimmy faults disable the experiment without stopping maintenance and
display a native error code. An unknown yaw contribution is not subtracted from
aircraft motion. If cleanup cannot be verified, stop and reload.
For error 17, valid readback diagnostics retain the measured yaw before the
write, previous synthetic contribution, requested total and actual readback.

FLIGHT > DIAGNOSTICS > HYDRAULICS shows native blocked/armed/active status,
applied synthetic yaw rate and whether the visual-frame cadence and owner
heartbeat permit vibration.
This approximates airframe vibration, not genuine
tailwheel resonance or guaranteed caster oscillation. Sample timing, Wwise
response, stability and taxi feel require pilot-run MSFS acceptance. Leave off
for normal operation and disable before takeoff; do not treat this as validated
flight dynamics.

TIRE BLOWOUT / FLAT-TIRE EFFECTS

SETTINGS adds TIRES, initially TRACK ONLY, alongside the five original fault
groups. Enable TIRES and MASTER and confirm while safely parked with engines
stopped. The new six-group preference uses LOVIS_FAULT_EFFECTS_V2 when needed;
legacy five-group preferences and aircraft maintenance records are preserved.
Tire pressure/condition and damage continue to be tracked with effects off,
but sound, flattened-wheel visuals and pulling require TIRES and MASTER ON.
Deployment does not enable them or inject a failure.

Hard-touchdown damage uses the last airborne sink-rate sample, only after at
least 0.5 seconds airborne and actual main-wheel compression. Loading parked,
pause, slew and lost readiness do not become hard landings. Each loaded
tire's pressure, tread and compression influence damage. Assumed severity is
max(0,(sink FPM-450)/600), with risk scaled by loading, worn tread and low
pressure. Risk at least 1 ruptures that tire; lesser impacts reduce tread.
The healthy fully-loaded main-tire rupture threshold is approximately 1,373
FPM, lower for worn/soft tires. Tail impact severity is reduced. These are
simulator assumptions, not certified DC-3 tire limits. Exhausted tread may
also rupture a loaded tire while rolling at 3 knots or more.

A flat is pressure at or below 10% of nominal. A rupture sets that tire's
tracked pressure and tread to zero; these existing fields persist across
reloads without adding or resetting record fields. A deflated serviceable
tire can be inflated. A blown/zero-tread flat requires REPLACE & INFLATE;
ordinary inflation is rejected by both the EFB and maintenance owner.
Replacement restores normal appearance and ends flat-tire effects.

On LINE SERVICING, double-click a displayed supply value to service it
immediately, subject to the existing parked, stopped-engine and item-specific
interlocks. Tire pressure inflates; tread replaces and inflates the tire.
Water or sediment drains both from the selected sump or strainer; fuel
quantity is unchanged. Battery replacement and wiring repair are under
MAINTENANCE > SERVICING.

On MAINTENANCE > INSPECTIONS, components show NOT INSPECTED until inspected,
then INSPECTED and the simulator UTC record time when available. Older or
trimmed records show TIME UNKNOWN. The continuous log records simulated
return-to-service or unresolved findings for the inspected components only;
it is not an aircraft-wide release. The assumed 25-hour check
reveals fuel pumps, ignition and plugs; the 50-hour adds gear and hydraulics;
the 100-hour adds engines, propellers, generators, flaps, vacuum, brakes and
boots. These are simulator approximations, not a verified historical checklist.
Double-click an inspected component to repair it, or an
inspection-due value to sign the inspection. Repairs update their findings.
Plug fouling is shown separately; repairing it overhauls that engine's ignition and plugs.
For testing only, open SETTINGS > SIM OPTIONS > TESTING: LIVE WEAR AND FAULTS
to reveal read-only live values, inspection snapshots and fault masks.
Hydraulic-pump and boot repairs are individual; their component hours are not
tracked. No inspection repairs or renews components; boots are repaired
separately. Due inspections run after a running-engine cycle ends and the
aircraft is parked, stopped and braked. Loading an already parked aircraft
does not itself trigger an inspection.

On FLIGHT > SQUAWKS & REMARKS, pilots select the affected system and an
observed symptom in flight or on the ground. Remarks are optional except
when selecting OTHER. When parked, stopped and braked, mechanics inspect
the reported modeled system and automatically repair identified modeled
component faults; severe engine or boot wear at 25% or below is treated as
a fault. Only affected components are renewed, not ordinary wear elsewhere.
No Findings Found closes a supported report with no modeled findings.
Unsupported symptoms, abnormal supplies, unowned native failures and work
blocked by safety interlocks remain open. Mechanics do not change cockpit
controls or replenish unrelated fluids. Electrical wiring and battery work
requires the existing dead-bus interlock.

Unread mechanic reports appear first when the app opens, or as a banner if
the pilot is already using it. Acknowledge each report; it remains in the
continuous log. For an unresolved modeled finding, address the issue and
request RECHECK. OTHER requires manual inspection and closure. Up to 50 open
or unread reports can be retained; log clearing is blocked while any remain
or an automatic inspection cycle is active. Internal fault flags are not
pilot reports and are not displayed on
the squawk page. The logbook view shows pilot and maintenance records rather
than undiscovered simulator events. COPY RAW DEBUG LOG and the optional
technical diagnostics can expose simulator-internal information; they are
intended for troubleshooting. All work remains subject to the maintenance
readiness and parking interlocks.

Experimental engine audio: each engine can play the supplied backfire sample
when cranking with excess primer and at least one magneto on, or after a rapid large throttle reduction
from higher power. These are sound-only approximations, limited to one
backfire per engine per 25 seconds. The supplied sputtering sample plays
as an approximate primed firing cue while cranking with a magneto on, for up
to two seconds after starter release while the engine is catching, during a
rough catching start, or with significant modeled carb ice or plug
fouling. Fault-related sputter follows the engine-failure switches and the
carb-ice test override. Sputter requests a one-second fade when it stops.
Cabin and exterior emitters are separate; locations,
levels, sample character and thresholds still require pilot listening tests.
Cockpit samples are boosted after low-pass filtering, without changing exterior
samples; the revised mix still requires simulator listening confirmation.
Cockpit insulation for closed exits is set to -6 dB instead of -12 dB to let
more exterior engine sound into the cockpit. Other exterior sounds may also be
louder inside; exterior volume is unchanged. A pilot reported improved volume
and a smooth sputter transition after the change.
The supplied knocking sample warns of severe engine wear: with the engine
running and engine failure effects enabled, it plays intermittently at 25% or
less condition and continuously at 20% or less. These thresholds and cadence
are simulator approximations; they do not disclose the condition to the pilot
and require listening tests. Knocking stops with the engine or when the
condition improves above the threshold. Sputter and knock sources are downmixed
to mono, attenuated for headroom and faded at both ends for looping.
Build-EngineAudio.cjs takes the backfire, sputtering and knock WAV source paths,
in that order.
No mixture, throttle, primer, wear or failure state is changed by this audio.

The supplied tire-blow.wav is a one-shot at the affected wheel on a new
rupture, not replayed just because an old flat is loaded. flat-tire.wav
loops only while the flat wheel is loaded and rolling above 0.5 knots.
Each wheel has separate spatial Outside/Inside events. Interior copies
are downmixed, low-pass filtered and attenuated to 25%, with lower sound
volume; exterior audio is primary. Loop edges are briefly faded to avoid
clicks. Existing heater, engine and structural-rattle events remain separate.
A flat tail tire suppresses the separate tailwheel-shimmy cue while tire
effects are enabled, avoiding two competing modeled rattle cues.

Unequal main flats request small body-yaw impulses toward the flat side;
two equally flat mains and a flat tail tire do not create unilateral pull.
Native guards require owner ready, TIRES/MASTER ON, no freeze/pause/slew,
ground contact, loaded affected main wheel, speed strictly 1-80 knots and
rudder deflection below 35%. Impulses model up to 0.6 degrees/second-squared,
scale with speed below 10 knots and require updates no longer than 200 ms.
The straight-line yaw baseline is bounded to 1.2 degrees/second. Faster
native/pilot turns are left alone. Existing shimmy contributions are retained.
No rudder, trim or brake commands are issued. Disabling or losing a guard
stops further impulses; residual motion belongs to native physics, not a
stored synthetic offset to subtract. SDK write/readback failures stop the
owner and are reported; stop the test and reload if the owner fails.

This is an audio/handling approximation, not modified native tire
traction, tire inflation physics or actual rolling-resistance forces.
FLIGHT > DIAGNOSTICS > HYDRAULICS shows individual INFLATED / FLAT / BLOWN
states, touchdown sink rate, native pulling status and applied yaw impulse.
Flat-tire visual overlays are withdrawn from ALL aircraft. Cargo/PaxCargo
rendering failures were reported; PAXL/PAXR had not passed simulator acceptance
and were also removed. The visual builder rejects all staging/CLI modes.
Tire wear, damage, servicing, sound and handling remain implemented, but tires
retain their normal native appearance except for the isolated NATS parked
preview described below. The experimental transform helpers
remain for offline investigation only; their output is not approved to deploy.
A replacement needs a supported SDK-authored visual workflow and pilot-run
rendering acceptance before installation. Do not reinstall the withdrawn
compiled-model overlays or experimental baggage.

NATS LEFT-WHEEL VISUAL PROBE (EXPERIMENTAL)
Build-TireVisualProbe.cjs generates an independent original rubber tire mesh
for LoVis C-47 - NATS - Classic (VIP) left main only. The native hub, gear and
other variants are unchanged. The earlier lowered-hub proxy failed visual
review and has been replaced with the prior centered-patch geometry.

The replacement appears only when the existing left-flat effect is active,
the aircraft is on the ground below 0.5 knots, and both engines are stopped.
That effect requires the maintenance owner ready and TIRES and MASTER effects
enabled. Healthy or repaired tires, disabled effects, movement, or a running
engine restore the native tire. The native tire is hidden only while the
attachment also renews a visual-presence timestamp less than 0.5 seconds old.
The guards and owner failure/repair transitions pass focused offline tests;
their actual in-simulator switching and zoom/LOD restoration remain unverified.

The mesh uses a full-width 0.255 m bore, 45.05 in nominal outer diameter,
17.40 in width and four modeled tread grooves. The pilot confirmed its flat
patch was at the bottom in the parked pose. Its hub remains at native height,
so this is an approximation, not the fully collapsed reference stance. The
wheel-node animation may change alignment in other poses; no rolling flat
visual or SDK-exporter certification is claimed. Native streamed glTFs are
referenced at their original paths; attachment is used only above 5% LOD.
Do not fly with this experimental preview.

Manufacturer reference (Goodyear June 2018 specifications, PDF page 5):
https://www.goodyearaviation.com/resources/pdf/tire-specifications-6-2018.pdf
Dimensions below are inches, not settings applied to the aircraft:
                         Main 176C26B1          Tail 906T06-1
Tire size / construction  17.00-16, 12-ply TT    9.00-6, 10-ply TL
Inflated OD range         43.70-45.05            21.40-22.40
Inflated width range      16.35-17.40            8.55-9.25
Static loaded radius      17.70                  8.50
Flat tire radius          11.00                  5.10
Specified rim diameter    16.00                  6.00
Width between flanges     13.25                  6.75
Flange height             1.38                   0.88
Goodyear's databook defines flat tire radius under BOTTOMING load, not simply
zero pressure at the aircraft's normal parked load. The 17.70 - 11.00 =
6.70 in difference is not a validated DC-3 blowout axle-drop requirement.
https://www.csobeech.com/files/GoodyearTireData.pdf (PDF page 3, definitions)
These rim dimensions match the pilot-supplied reference. The cited tail row
has static loaded radius 8.50, not 8.70. Grown limits supplied separately have
not been verified from this table; shoulder dimensions are not grown limits.
The application chart (PDF pages 5/6) confirms the DC-3/C-47 nominal sizes,
but lists 10-ply main TT/TL and 10-ply tail TT; it does not establish that the
specific product rows above match every historical configuration:
https://www.goodyearaviation.com/resources/pdf/application-charts-6-2018.pdf
The data helps bound the visual model, but rim seat diameter is not the full
native hub's mesh envelope. Matching a realistically collapsed axle height
would require a separate gear/aircraft-height solution; this isolated test
does not lower the native hub or change suspension, contact points or pressure.
No fault, pressure, controls or maintenance records are changed. Do not fly
with the probe. Its dedicated configuration, native tire and aircraft exterior
must be checked by the pilot before any healthy/flat visibility development.

REVERSIBLE FAULT TESTS
EFB SETTINGS > FAILURES also provides GROUND TEST: BLOW LEFT TIRE, independently
of the ordered sequence. Confirming it causes an actual saved left-tire failure
through the maintenance owner, including the blowout sound pulse and flat state.
The aircraft must be parked with both engines stopped, parking brake set, slew
off, simulation running, and MASTER and TIRES effects enabled. After testing,
use LEFT MAIN TIRE > REPLACE & INFLATE; inflation alone cannot repair a blowout.
The parked flat visual is currently limited to the NATS Classic left wheel.
This ground trigger and its visual and sound still require simulator validation.
EFB SETTINGS > FAILURES provides an ordered, one-at-a-time sequence for
generator/regulator isolation, hydraulic pump delivery-valve closure, separate
engine carb-ice throttle effects, and a sound-only tire-blowout preview. Arm
the sequence only when the aircraft owner is ready, stationary on the ground
with the parking brake set and slew off. Each activation needs confirmation.
Engine-running or airborne activation also needs a separate confirmation.
Switch each override off,
observe the modeled recovery, and acknowledge before advancing. The tire sound
preview is parked-only and does not change tire pressure or condition. Test
inputs are session-only and do not alter saved faults, wear, or natural carb
ice. The separately confirmed reset clears only these temporary inputs.
The ordered sequence does not inject native engine/fuel-pump, brake, vacuum,
or fire failures. The separate ground tire test creates persistent damage.

Sound emitters currently use configured contact-point/nominal wheel-center
positions, not measured animated model hubs. Spot/walkaround/cockpit sound
levels, final model deformation and directional taxi/landing-roll behavior
still require pilot-run simulator acceptance. Implementation and offline
validation are complete; live visual, audio and handling acceptance is pending.
Use CART for normal startup. The assistant does not operate the aircraft.

PROPELLER START VISUAL

LoVis DC-3 and C-47 exterior models use an independent visual-only cranking
effect for each propeller. It follows the existing Duckworks startup motion
and does not change starter operation, engine physics or propeller controls.
The early motion was pilot-checked on NATS Classic; other models and the
transition at ignition still need simulator validation.

RUNNING PROPELLER TRANSPARENCY

The shared LoVis texture fallback retains the supplied PROP_BLUR and PROBODY
artwork and reduces each alpha value by 80 percent across every mip level.
RGB, native texture metadata and model animations are unchanged. The native
slow and blurred meshes share PROP_BLUR, so the slow-prop transition is also
more transparent; stopped blades and the cranking motion remain unchanged.
Liveries that supply their own prop textures before the shared fallback may
retain their own appearance. Other liveries still require visual checks.
The pilot confirmed the corrected running appearance on NATS Classic.
Regenerate each texture from its original, not an already reduced output:
node tools\Build-PropTransparency.cjs <original.ktx2> <output.ktx2>
Outputs are PROP_BLUR.PNG.KTX2 and PROBODY.PNG.KTX2 in the shared lovis-dc3
texture directory. The generator accepts the original uncompressed
R16G16B16A16_UNORM KTX2 format and rejects unsupported formats.

HOT-BRAKE SMOKE

LoVis Classic/Retrofit DC-3 and C-47 models show a light stock smoke effect at
each main wheel when that side's existing modeled brake temperature reaches
450 C. This is an initial visual-modeling assumption, not a documented DC-3
brake limit. Smoke continues after releasing the brakes or stopping until the
drum cools below 450 C. It is not triggered by touchdown, skidding, brake-pedal
position or the parking brake.
The effect requires that main gear to be at least 90 percent extended, an
active simulation and a healthy owner with cockpit restoration complete.
It works independently on each side, including LoVis-imported liveries.
No thermal, fade, wear, fire, tire-failure or maintenance-record behavior was
changed. The smoke shape, density and wheel placement await simulator visual
validation; no assistant-operated overheating or fault test is authorized.
Marathon's road-brake guidance distinguishes resin odor at 550-650 F from
visible smoke at about 850 F (454 C), supporting the rounded visual threshold,
not establishing a DC-3 specification. Lower-temperature contamination smoke,
odors and radiant-heat inspection are not modeled; fluid flash point is not an
automatic smoke or ignition trigger.
Reference: https://marathonbrake.com/tech-support/brake-maintenance/know-your-brake-temperature/

C-47 AFT MILITARY BAGGAGE (PAXCARGO)

LoVis C-47 passenger-cargo Classic and Retrofit interiors use three original
olive B-4-style flying bags in the aft baggage compartment instead of the
stock civilian suitcase geometry. DC-3 luggage and non-LoVis C-47 visuals are
unchanged; cargo/troop exterior models are not covered. This is a visual-only
replacement: payload, station weights and center of gravity are unchanged.
Installed appearance still requires a simulator reload and visual check.
Package generation uses Python 3 (standard library only) to detach the bag
layer before rebuilding other model additions and reapply it afterward.

PROPELLER FROST VISUALS (CLASSIC PAXCARGO EXTERIOR)

LoVis Classic aircraft using the inherited PaxCargo exterior have a prop-only
visual de-icing approximation. Existing blade and spinner frost meshes are
controlled through behavior XML; the stock glTF, geometry buffers, material
properties and native structural ice are not changed. Other exterior models,
Retrofit aircraft and aircraft outside LoVis retain their existing visuals.
The verified frost targets are present in stock exterior LODs 0-3; higher
LODs do not contain these frost meshes.

Both prop templates are attached to the explicit exterior root component
Lovis_Prop_Frost_Visuals. Confirm this root and its two prop components in
the Behaviors Inspector before attempting a rendered clearing test.

Each prop requires its native PROP DEICE switch ON and circuit 12 powered.
Full modeled frost clears in about 60 simulation seconds: three blade-frost
steps at about 20/40/60 seconds, with spinner frost clearing at the last step.
This is staged visibility, not a continuous material fade or flying ice VFX.
It also works with stopped props when electrical power remains available.
Fault-effects switches do not gate this normal visual behavior.

In freezing cloud or precipitation, frost returns gradually over about
180 seconds after de-icing loses power or is switched OFF. Dry cold retains
the remaining frost; above +2 C it thaws over about 180 seconds. These times
are provisional modeling assumptions. Native structural ice initializes and
caps the visual level, but is not a prop-specific ice measurement. Powered
de-icing takes precedence over visual accumulation; paused time and long
clock gaps do not produce instant clearing. Reloading resets the visual model
from native ice, without writing maintenance records.

Read-MsfsTelemetry.ps1 reports each prop's native switch, visual active/
initialized flags and modeled visual percentage. This correction neither
adds a propulsion penalty nor establishes native aerodynamic ice removal.
Offline behavior passes. A pilot-operated natural-weather stopped-prop check
demonstrated clean blades and both hubs after PROP DEICE ON with CART power.
The pilot reported airframe frost still present with no obvious change.
Both modeled prop levels were zero throughout 21 follow-up samples while
native structural ice increased from 56.88% to 58.04% at about -19.9 C in
cloud/snow. Capture began after clearing, so natural clearing time was not
measured. This is a qualitative stopped-prop visual result only.
A separate DevMode icing-slider check cleared props but also reportedly
cleared part of the fuselage; that run is not accepted as prop-only isolation.
Supported metadata inspection confirms the twelve targeted nodes contain
only prop geometry, separate from frost_fuse, in LODs 0-3. The cause of the
additional fuselage appearance change is not established.
Native aerodynamic de-icing and rotating-prop/flight validation of this
visual correction remain unproven.

SAVED PARKING LOCATION (EFB DISPATCH)
This is an explicit return command, not automatic relocation on aircraft load.
The first eligible parked load saves the current location after five stable
unpaused seconds: on ground, brake set, both engines/starters fully stopped,
both main gears down, no slew, not on a runway. Tonight's shutdown location
cannot be recovered retroactively: the parking feature was not active then.
A fresh spawn elsewhere does NOT overwrite an existing destination. A later
flight, or taxi at least 50 metres from the observed origin at 5 knots or more,
arms replacement at the next eligible stable shutdown. Stores are per exact
aircraft title in simulator local storage, separate from maintenance archives;
clearing that storage or changing the title loses access to that saved spot.

To return, review the saved location, select RETURN TO SAVED PARKING, then
CONFIRM within 15 seconds. The command can move the
aircraft from another airport. Remain safely parked; do not start engines,
change aircraft, slew, perform servicing or repeat the request while waiting.
The EFB shows the nearest airport ident and, when available, its translated
name; the ident is approximate, while saved coordinates remain authoritative.
If the airport cannot be found, saved coordinates are displayed instead.
One native INITPOSITION request loads the destination scenery with on-ground
placement and zero airspeed. Dispatch is NOT arrival: the gauge checks within
3 metres, 3 degrees heading, 10 feet saved altitude and 2 metres ground/CG
height, with a settling delay and five stable seconds; timeout is 120 seconds.
Check scenery, obstacles, ground contact and all systems yourself afterwards.
Failure is explicit, never automatically retried; reload before another
failed-placement attempt. This command does not service fluids or change
maintenance records. Pilot-operated Classic local and KSAN-to-KNZY returns
passed position and heading verification. Check scenery and aircraft condition
yourself; Retrofit and the updated airport label still require live validation.
For the overnight drip check, record restored fluids, pan/ground amounts,
water and all seven fitted device groups BEFORE any return, pan removal or
service. Keep the final secured shutdown baseline for that comparison.

Installed pans collect oil and nacelle fuel, sharing about 19.6 US gal per pan.
Overflow goes beneath the nacelle; without pans all nacelle fluid goes there.
Selector/tank fuel spills separately farther aft. Removing pans empties them;
their floors have no permanent dark stains or square marks. Collected fluid
appears as an irregular growing pool, hidden when empty, so fresh drips are clear.
Replacing pans does not recover ground spills. EFB FLIGHT LOG > ACTIVE FLIGHT >
DIAGNOSTICS lists oil, fuel and ground amounts. Redundant ground-cleanup
buttons are removed.
Line Servicing provides a separate manual WASH AIRCRAFT action, not part of
replenishment. Park with brake set, engines/starters stopped and sim unpaused.
It requests clearing native regular/runway/mud/leaks/dust and verifies readback:
regular dirt up to 0.000011 is treated as clean, while the other four must be zero.
unconfirmed or rejected writes report failure without automatic retries.
The button is disabled with an explicit reason when the owner or ramp is not ready.
This only cleans native-driven cosmetic grime; it does not repair leaks, clear
faults/history, replenish oil, empty pans, clean ground spills or remove wear.
Classic wash cleared native grime and verified clean while retaining ground
spills and fuel quantity; reload persistence and visible artwork cleaning
remain unverified. Future grime layers need native linkage.
Ground amounts clear after movement. Meshes are aircraft-attached visual
approximations, not terrain decals; simulator appearance remains unverified.

Archive v8 reads v2-v7 records but old runtimes cannot read v8 checkpoints.
Do not roll back the runtime after use without a matching older archive backup.
LoVis fuel deductions are journaled before dispatch. During a live parked
session, external fuel loading and unloading are accepted automatically;
leakage for the sampled interval uses the newly observed quantities. On a
fresh parked load, the saved quantities are restored before leakage, even if
MSFS loaded less fuel. This overrides pre-load fuel changes; change fuel after
the aircraft has loaded if a different amount is desired.
The saved fuel baseline is captured while parked; fuel persistence after an
abrupt exit while engines are running or in flight is not guaranteed.
Backwards clocks or interrupted/unknown writes stop accounting instead of
replaying a deduction.
Legacy journal upgrades preserve absent fields as zero rather than treating
new aircraft-condition defaults as an interrupted transaction.
For interrupted or unknown transactions, use EFB Flight / Diagnostics,
REVIEW PARKED LEAKAGE BASELINE, inspect the saved
snapshot and current fuel, then explicitly confirm recovery only if appropriate.
Recovery retains committed oil/pans and current native fuel and skips the uncertain
interval; it never replays old fuel changes. Legacy stopped fuel-baseline
mismatches can request an in-place owner restart. Verify that the owner becomes
ready before relying on maintenance tracking. Other recovery cases still require
aircraft reload. Refusal or an
unknown result must be investigated before retrying. This does not save cargo.
Classic visual/reload acceptance and all Retrofit live checks remain pending.

FOUNDATION AND CREDITS

LoVis requires Microsoft/Aeroplane Heaven's DC-3 and the separately installed
Duckworks Enhanced DC-3. We are grateful to Aeroplane Heaven and Duckworks
for the aircraft, enhancements and cockpit integration on which this project
is built.

The separately authored Duckworks Engine Starting Mod is credited to
Canadian Captain Moustache. The Duckworks Icing Mod is credited to Duckworks.
Compatible configuration changes from these companions are consolidated
into the tested LoVis setup; the standalone companion packages were removed
from that setup to avoid competing overrides.

LoVis Simulations developed these enhancements using Visual Studio Code,
GitHub Copilot and GitHub, supported by reference research, offline testing
and pilot-operated simulator observations.

USING THIS DOCUMENTATION

The DC-3 and C-47 manuals explain the aircraft, systems, cockpit controls and
simulator-specific limitations. The C-47 flight-operations chapter includes
normal, emergency, cold-weather and abbreviated checklists. CART is the
standard LoVis startup power source when available.

The separate "LoVis DC-3 - Internal Testing and Verification.txt" retains
the project's detailed implementation notes, historical test observations
and open verification items. Older entries describe the configuration and
knowledge at the time and may be superseded by later notes. The master flight
and electrical test protocols record further test procedures and results.

FOR SIMULATION ONLY

This mod and its documentation are for Microsoft Flight Simulator. They are
not approved real-aircraft operating instructions, maintenance procedures,
performance data or a substitute for actual training and aircraft manuals.
