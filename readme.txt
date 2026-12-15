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

EFB FLIGHT > CHECKLIST presents the LoVis C-47 Chapter 19 abbreviated normal,
cold-weather and emergency procedures. PREVIOUS / NEXT SECTIONS reaches all
18 section buttons in small groups without a hidden scrolling selector.
Select a section using its button;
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
With effects enabled, a running engine at or below 10% health records a
deterministic wear failure. The threshold is a simulator assumption, not a
real reliability statistic or operating limit. A wear failure records ENG, latches the existing engine
failure flag, and uses the existing native failure integration; targeted
engine item work resets the associated health and flag. TRACK ONLY or
disabled ENGINES effects suppress the new throttle and wear-failure effects;
they do not stop wear/oil tracking, erase faults, or suppress unrelated
existing failure models. The new behavior needs pilot-run MSFS validation;
no fault injection or live engine-failure testing has been performed.

The former random maintenance-fault draw is removed in this in-progress
repository build. The tracked vacuum-pump condition records a vacuum failure
at 10% while engine 1 runs; the VACUUM effects switch controls its native
effect. Other former random faults do not yet have causal replacements.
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

SAVED PARKING LOCATION (EFB PRE-FLIGHT / LINE SERVICING)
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
Replacing pans does not recover ground spills. EFB Flight / Diagnostics lists
oil, fuel and ground amounts. Redundant ground-cleanup buttons are removed.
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

Archive v7 reads v2-v6 records but old runtimes cannot read v7 checkpoints.
Do not roll back the runtime after use without a matching older archive backup.
Native fuel changes are journaled before dispatch. Changed fuel baselines
(including refueling), backwards clocks or interrupted/unknown writes stop
accounting instead of silently refilling fuel or replaying a deduction.
Use EFB Flight / Diagnostics, REVIEW PARKED LEAKAGE BASELINE, inspect the saved
snapshot and current fuel, then explicitly confirm recovery only if appropriate.
Recovery retains committed oil/pans and current native fuel, skips the uncertain
interval and requires aircraft reload; it never replays old fuel changes.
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
