================================================================================
LOVIS SIMULATION DUCKWORKS DC-3 ENHANCEMENTS
================================================================================
This mod was developed using VS Code Studio with GitHub and AI.
Version x.x.x - 11/24/2026
================================================================================

EFB TAB LAYOUT (AWAITING MSFS CHECK):
I. PRE-FLIGHT (LINE SERVICING and WEIGHT / BALANCE pages), II. FLIGHT
(FLIGHT DATA, CRUISE SETTINGS and DIAGNOSTICS pages), III. SHOP OVERHAUL,
IV. CONTINUOUS LOG, V. SETTINGS. FLIGHT DATA is read-only: per-engine RPM,
manifold pressure, blower (HIGH shown amber; civilian DC-3 shows LOW with HIGH
locked out), fuel flow, CHT (amber above 232 C, red at 260 C), oil temperature
and pressure and carburetor air temperature, plus IAS (mph / kt), indicated
altitude, OAT, total flow, fuel remaining and endurance at current flow with
no reserve. A saved Planning or Diagnostics default page opens FLIGHT on the
matching page. Older references below to "IV. DIAGNOSTICS" or the Planning
tab mean FLIGHT > DIAGNOSTICS and FLIGHT > CRUISE SETTINGS / PRE-FLIGHT >
WEIGHT / BALANCE.

EFB Planning (offline validation only):
Cruise Settings (FLIGHT tab) and the Weight / Balance
what-if planner (PRE-FLIGHT tab). Cruise uses the long-range chart in Flying the C-47 v3.14,
Appendix F, as a provisional simulator reference for both airframes: charted
RPM, manifold pressure and total two-engine fuel flow are selected by weight
and altitude band or manually. Live selection uses pressure altitude; the
source chart does not identify its altitude type, engine installation,
temperature or cowl conditions. It is not approved operating data. A separate
pilot-supplied climb point is labeled as a working reference. Live engine
readings are shown for comparison, not automatically controlled.

The weight planner reads current station loads, fuel, gross weight and native
CG. Blank inputs track the live load; entered station weights and tank
quantities remain hypothetical until APPLY LOADING TO AIRCRAFT is pressed.
Apply changes only entered fields, on the ground with parking brake set and
both engines stopped. An invalid or over-model-maximum plan is rejected.
Each write requires readback confirmation; a failure can leave a partially
applied load, so check live loading before retrying. Fuel writes require the
legacy fuel system. This functionality requires live MSFS validation.
Cargo models map the existing station positions to reference compartments
using station arms (inches aft of the datum). C-47 AN 01-40NC-60, p. 20,
provides assumed capacities: A 600, B 800, D 3,000, E 3,000, F 2,400 and
G 1,300 lb. Multiple fields in a compartment are added together and apply
is blocked if the total exceeds its reference limit. Cargo field labels show
the compartment limit and mark it SHARED when other fields use that same
allowance; crew fields share the compartment A limit. The nose-to-tail cargo
diagram is schematic, not to scale: selecting a compartment focuses its first
field, and its displayed weight combines all fields in that compartment.
Every field remains active, including fields for other compartments.
C and H have no station in the original standard model; dedicated C-47 cargo
and troop models include C but not H. The manual gives C 1,000 lb and H
350 lb plus one man. These
C-47 capacities are also a provisional proxy for civilian cargo models.
They do not validate actual cargo footprint, floor loading, tie-downs or
aircraft-specific structural approval. Passenger and mixed models retain the
configured station names without these cargo-model checks. The projection
uses configured longitudinal arms and live CG, with an assumed
11.508-ft reference chord for CG changes. The simulator's actual CG/chord
mapping is unverified; this is not an approved loading envelope. A mismatch
between live station/fuel totals and gross weight prevents a projection.
Simulator readings, projected CG, chart applicability and page layout require
live validation.

C-47 cargo configuration (offline prototype):
The separate "LoVis C-47 - Cargo Configuration" Classic and Retrofit aircraft use a
cargo interior and dedicated native payload stations. Compartments B-G use
the centroids from AN 01-40NC-60 p. 19; D, E and G each have two fields at
the same centroid, with combined compartment limits. Compartment C includes
any personnel or equipment loaded there. H is not modeled because its
reference limit includes a separate person. Empty weight, empty CG, inertia
and maximum weight remain the existing C-47 simulator baseline, not a
verified cargo-specific weighing. Station-to-simulator datum conversion and
native CG behavior are assumptions requiring a pilot-operated simulator
check. The existing aircraft and its maintenance record remain separate;
selecting this new title uses a distinct record. The livery importer can
create Cargo and Troop configurations. Retrofit has not been validated in MSFS.

C-47 troop configuration (offline prototype):
Separate Classic and Retrofit entries use the cargo visual and 27 nominal
personnel positions: 10 in D, 10 in E and 7 in F, following the distribution
in AN 01-40NC-60 p. 19. The simulator accepts combined weight, not a counted
number of occupants, so the EFB does not enforce the nominal headcount.
Each group is placed at its compartment's reference cargo centroid as a
working approximation; actual individual passenger arms and seat positions
are not modeled. Personnel and other loads share the compartment limits.
The empty-aircraft baseline and datum limitations are the same as the cargo
configuration. Both cockpits and their loading require MSFS validation.

DC-3 loading configurations (offline prototypes):
Separate Cargo, 21-Seat, 28-Seat and Sleeper entries each offer Classic and
Retrofit. Cargo uses C-47 compartment centroids and limits as provisional
proxies. Passenger configurations use seven rows with three seats, four seats
or two sleeper berths per row. A reconstructed manifest suggests 38-inch
21-seat pitch and 37-inch 28-seat pitch, with the 28-seat first row 18 inches
forward. Both use the old simulator first row as an unverified anchor. The
sleeper retains 39-inch spacing. These are working approximations, not
verified aircraft-specific seat or berth arms;
weights, rather than actual occupants, are entered and headcounts are not
enforced. Each uses the existing civilian empty weight, CG, inertia and
maximum gross weight, not a configuration-specific weighing. The passenger
visual is reused for all three passenger layouts and does not depict their
actual interiors. These new titles have separate maintenance records and
their native loading, datum mapping and CG require simulator validation.
The 21- and 28-seat EFB diagrams show a schematic two-plus-one or two-plus-two
layout, with each row's seats aligned across the cabin width (nose to tail
runs left to right, starboard above and port below). Selecting a row or
baggage area focuses its combined weight field;
individual seat weights are not modeled and all fields remain editable. The
21-seat arrangement follows the TWA DC-3-209 cabin diagram; the diagrams do
not establish aircraft-specific station arms or baggage compartment limits.
Sleeper also displays seven clickable two-berth loading groups, one symbol on
each side of the aisle. This provisional loading schematic is not a verified
DST cabin plan; it uses the existing combined berth-group weights and arms.

Exterior preheater equipment (visible; disconnect/hide confirmed):
The shared model.Preheater assembly adds two period-style skid heaters,
corrugated hot-air ducts and insulated cowling covers with straps/hardware.
All seven shared LoVis cockpit models embed the equipment nodes and reference
the same geometry buffer; no titles, paint folders or maintenance identities
are changed. The initial additional-model.cfg attachment test was not visible
with connected preheat. The replacement uses direct model integration and
keeps the highest-detail cockpit model visible externally, which may increase
exterior rendering cost. Its first live check was also missing. The revised geometry uses the
existing MSFS optimized 36-byte VTX format, packed normals/UVs/colors and
clockwise faces, and expands the aircraft model bounds to include the ground
equipment. Pilot screenshots on 6 December 2026 confirm both heater units,
cowling covers and connecting ducts are visible on Buffalo 21-seat Classic.
The pilot also confirmed disconnect removes the equipment. Other variants and
rendering cost remain unverified. A reported split in the right-hand hose was
reproduced as an abrupt tube-frame rotation; the revised generator carries
its frame continuously through bends. The dark quilted blanket now extends
aft to a provisional overlap at the wing junction, with a red insulated front
panel and a smaller propeller-hub opening following the supplied photographs.
The front panel consists of separate left/right halves with a narrow vertical
seam around the hub, representing removable sections rather than a solid plug.
Pilot views showed the extended blanket too low and forward. A provisional
visual correction raises it 0.40 m and moves it aft 0.25 m relative to the
configured thrust center; the hose connection follows while ground heaters
remain in place. Corrected fit and hose continuity require live confirmation. The later pilot
view showed a gap at the aft edge; the next revision adds 0.50 m of length
and tapers the aft collar inward instead of flaring away from the nacelle.
Two chimney helpers now trigger the native startup-smoke effect already used
by Duckworks, through ASOBO_GT_FX. Exhaust now stays enabled continuously
while the equipment's existing safety/connection guard is true; the
initial puff timer was removed after pilot feedback about repeated gaps.
Disconnect stops new emissions; existing particles can dissipate.
The first live trial had no smoke. The cockpit model now explicitly includes
Asobo\Generic\FX.xml, which is not included by the generic template index.
The pilot confirmed smoke is continuous after removal of the puff timer.
Plume size/direction and other variants remain unverified.
Heater sound resolved: pilot accepted the final balance on 6 December 2026
in Buffalo 21-seat Classic. Other variants remain unverified.
Known limitation: the pilot observed that opening either cockpit window
does not increase heater volume as it does engine volume. Heater interior
attenuation is fixed, not linked to window position. This is a possible
future refinement; the accepted heater sound remains resolved.
Original synthesized eight-second PCM loops add heater-engine rumble and
fan/airflow noise at each ground unit. The two loops differ slightly to avoid
perfect synchronization. The first live trial played inside but not outside.
The revision uses supported WaveData custom_ground_sound_01/02 slots outside
and 03/04 inside, with one active source per heater and explicit positions
instead of cockpit helper nodes, distance attenuation and a short shutdown
fade. Exterior volume is set to 75%; separate cockpit-only loops retain 12%,
without changing native insulation. Exterior distance attenuation begins
at 6 m, while interior sources retain their previous 2.5 m setting.
Cockpit loops now use distinct LovisPreheaterEngineInside_0/1 WAV files with
PCM amplitudes reduced to one-fifth of the original exterior loops,
in addition to the XML setting. Exterior WAVs remain unchanged.
Existing Wwise engine events and
soundbanks are unchanged. Audio reads preheat connection,
readiness and parked/stopped-engine conditions; it does not write aircraft
or maintenance state. The pilot accepted final audibility and cockpit/cabin
balance, and confirmed disconnect stops the heater noise.
Initial pilot feedback reported cockpit-only audio even with all-view,
datum-positioned sources. Later camera checks confirmed exterior playback,
with the strongest sound in the belly/flaps view aft of the visible heaters.
Read-only DevMode inspection confirmed the native listener reports Outside.
The console's sound filter showed no heater-specific loading errors; it did
not expose the heater playback route. The SimObject editor was unavailable
without a loaded SDK project. These tools did not expose emitter positions.
The pilot confirmed normal exterior aircraft sounds work, narrowing the
reported problem to heater playback rather than a total exterior-audio loss.
Read-only audio-settings inspection showed Master, Aircraft Engines,
Aircraft Miscellaneous, Cockpit, Other Aircraft and Environment volumes
at 100%, with background muting disabled. No settings were changed.
The placement candidate now uses modeled ground directly beneath each
heater, rather than its 0.48 m-high body center, without the previous 6.58 m
datum subtraction. This is a legacy DC-3 WaveData
placement assumption based on the live camera checks, not a general change
to the SDK's documented datum-relative convention. The pilot confirmed
exterior audio is louder near the engines and fades with distance, but the
lower-volume cockpit loops did not reduce perceived cockpit/cabin volume.
The native sound monitor correctly reports Cockpit in the pilot view.
The pilot requested the ground-level source test; its effect on interior
volume did not resolve the reported excessive interior sound. Read-only
SimConnect checks verified camera state 2 in both pilot and rear-cabin views,
and state 5 in the exterior heater view, with preheat connected throughout.
An intermediate revision added explicit CAMERA STATE requirements: cockpit sources
require state 2; exterior sources require state 3 or higher. This prevents
the loud exterior sources from qualifying in cockpit/cabin views without
relying only on the ViewPoint tag. These conditions alone did not resolve
the interior balance; the source height and exterior level were unchanged.
Pilot feedback found no interior reduction from camera-state gating and
confirmed the noise stops when preheat is disconnected. Exterior sound grows
louder near the ground-level heater origin and fades with distance. The
pilot confirmed the distinct attenuated interior WAVs make both cockpit
and cabin much quieter, with an acceptable interior level. The final
exterior-only tuning increased configured volume from 60% to 75% and the
full-scale distance from 2.5 m to 6 m to improve Spot-view audibility.
The pilot reported nearly inaudible exterior sound at about 25 ft (7.6 m)
before this tuning; no separate distance-specific measurement was recorded.
Interior audio files, level, distance setting and source positions remain
unchanged. The pilot accepted the final heater sound and marked it resolved.
C-47 cabin heating and normal cold-weather candidate - December 6, 2026
- This is separate from the accepted exterior preheater. C-47 Classic/Retrofit
  uses two exhaust-shroud hot-air supplies. Click the LEFT red lens to
  toggle both warm-air mixing controls between full heat and OFF; mouse
  wheel on LEFT adjusts both together in 10% steps. Click RIGHT to toggle both spill
  valves OPEN/CLOSED. These cockpit shortcuts represent the actual remote
  radio-compartment controls, not historical switches built into the lamps.
  The civilian DC-3 does not acquire a fictional exhaust-shroud installation;
  its tooltip/diagnostics identify these C-47 controls as not fitted.
- Red lamps remain independent LEFT/RIGHT critical-temperature warnings,
  never heater-ON indicators. The Douglas C47B Maintenance Manual, Section
  IV paragraph 18.c.(6), printed page 541, specifies switches in the two
  emergency spill valves operating above 232 C (450 F). Warning illumination
  also requires electrical supply. The existing landing-gear warning-light
  ON material is reused on cloned native heater lenses, with an increased
  emissive intensity to improve visibility; brightness needs pilot checking.
  Heater and oxygen modern/Lock-mode tooltips expose settings through
  dynamic input-event value fields; legacy-mode tooltip text is descriptive.
  Titles identify the control without ON/OFF or OPEN/CLOSED state, avoiding
  stale title text contradicting the live value.
  Short clicks retain
  their grouped controls; hold either lens for over 0.5 seconds to test only
  that lamp until release (10 Hz timing). A hold does not toggle the control.
  Tests require electrical supply and do not set an overheat. No fire-test
  link, exhaust leak, CO effect or fault is introduced. Original OFF lenses
  remain stable pick targets; lit overlays sit 0.5 mm aft to avoid z-fighting.
  Hold/release picking and illuminated rendering still need pilot validation.
- The Pilot Training Manual C-47, printed page 30, identifies right-exhaust
  heat for the cockpit and left-exhaust heat for cabin/cargo compartments.
  Those supplies and temperatures are modeled separately. Spill OPEN
  diverts both supplies overboard; heat OFF stops warm-air delivery, but
  cannot turn off exhaust heat while engines are running.
- Explicit thermal assumptions, not measured installation specifications:
  duct excess temperature uses 42% of exhaust excess temperature, reduced
  by ram airflow (1 + IAS/100 kt), with a healthy supply capped at 210 C.
  Normal-operation approximations therefore do not manufacture overheats
  simply to light the warnings; actual lamp rendering remains unverified.
  Duct response time is 20 seconds. Spill
  OPEN leaves 15% of the modeled duct heating. Zone heat transfer is 35% of
  available duct excess, multiplied by the selected 0-100% mixing setting
  and IAS/75 kt clamped to 0..1. There is
  no whole-cabin ground blower in this dual-shroud approximation: stationary
  cabin heating is zero even though exhaust ducts remain hot. The emergency
  defrost blower described for another installation is not added as a
  fictional cabin blower. Zone rise is capped at 35 C above ambient and a
  20 C comfort ceiling, not a guarantee of 20 C in severe cold; cockpit
  and cabin response times are 180 and 600 seconds respectively. Stopped
  engines and the ground preheater cannot supply cabin heat. Temperatures
  stop advancing during pause. These are trend models, not cabin thermal
  certification, and need pilot observation before acceptance.
- Cold hydraulic fluid starts at ambient and slowly warms toward halfway
  between ambient and the warmest running engine's oil, using a 900-second
  response time. An internal, non-historical suction restriction represents
  viscosity without changing pump pressure ratings, actuator integrity,
  reservoir quantity or maintenance state. It is fully open at 20 C and
  above; opening is bounded from 90% to 100% (92% at -20 C).
  Engine and hand-pump suction both use it. Native pressure and actual
  movement remain authoritative; no exact movement-delay ratio is claimed.
  The writable HYDRAULIC VALVE TARGET POS SimVar (percent over 100) is used,
  not the historically broken integer HYDRAULIC_VALVE_SET event.
  SDK confirmation: https://devsupport.flightsimulator.com/t/k-hydraulic-valve-set-not-working-as-expected-and-documented/17376
- EFB DIAGNOSTICS / COLD WEATHER / ICING now shows heat/spill states,
  cabin/cockpit and duct temperatures, warnings, hydraulic fluid temperature,
  restriction command/native valve position, SHIP cold drop and both MP
  line moisture/sensed readings, alongside the existing de-ice readbacks.
  These are read-only. The existing MP moisture model is retained: running
  engine, ambient at/below 5 C, estimated humidity at/above 75%, MP below 25 inHg,
  approximately 15 minutes to full moisture; BLEED LINES clears it in
  five seconds, whereas BLEED INSTRUMENTS does not clear the engine lines.
  Warm ambient at/above 10 C clears moisture gradually over ten minutes.
  Moisture affects indication lag only, not engine power or maintenance.
- Existing cold oil, rough cold-start/priming, preheat retention and SHIP
  cold-voltage work remains in place. Native icing/temperatures are not
  replaced. Oil dilution, fuel-water freezing, congealing faults, frozen
  brakes and new damage are not part of this candidate. Crew oxygen is
  described separately below.
  Follow the current master protocol's morning ground checks. Do not
  deliberately overheat a duct just to illuminate a lamp.
- Browser research review: the Google AI Mode heater discussion supplied
  useful ram-air/thermal-lag suggestions, not certified data. Its suggested
  300-350 F warning setting conflicts with the manual's 450 F threshold;
  its illuminated heater-ON/spill reminders are not adopted. Neither its
  claimed press-to-test installation nor cabin temperature figures are
  treated as verified aircraft specifications. Hold tests are approved
  simulator conveniences. The thermal constants above remain assumptions.

Retrofit alignment candidate - December 7, 2026
- Installed Retrofit matched the current package, not an old release.
  Its panel omitted the GNS 530/430 and KAP140 HTML gauges; native Duckworks
  screen bindings are now restored alongside the existing owner/readouts.
  Live boot/render confirmation remains pending.
- Follow-up: pilot confirmed both GNS displays render but KAP140 remained
  blank. Retrofit also lacked panel.xml instrument configuration. The
  candidate now explicitly powers KAP140 from autopilot circuit 43 and
  aligns its model interaction power gate to that circuit. GNS 430 uses
  NAV/COM 2 on circuit 29; GNS 530 uses NAV/COM 1 on circuit 30.
- Second follow-up: read-only telemetry showed circuit 43 on, the avionics
  bus at 24.5 V and the AP preflight complete, yet the screen stayed blank.
  Unlike the working GNS screens and Duckworks prior art, the KAP140 screen
  glow was scaled by LoVis' owner-written brightness factor. It now follows
  KAP140 circuit 43 directly. The pilot confirmed Retrofit AP is purely
  electronic: the entire Sperry installation is INOP. Its five panel
  switches, three reference knobs, lighting knob, panel AP valve, red
  isolation lever and blue selector are fixed placards (hover only); the
  Sperry gyro faces, indices and differential needle are frozen and the
  Sperry AP lamp is dark. There is no hydraulic, power lever or
  engine-RPM disconnect; the KAP140 controls the AP. The main-panel heading
  bug knob stays operable (retitled Heading Bug) because the KAP140 uses it.
  The Avionics_BUS has no switch of its own, so KAP140 circuit 43 was live
  on battery alone; it now follows the avionics master (circuit 28) the same
  way the GNS circuits 29/30 do. Red "AUTOMATIC / INOPERATIVE" and "PUMP
  SELECTOR / INOPERATIVE" placards (Retrofit models only) sit beside the
  pedestal AUTOMATIC lever and over the ENGINE PUMP SELECTOR placard.
  The front
  pressure gauge and secondary suction needle revert to the original
  Duckworks code: the front gauge shows system pressure on the side-gauge
  scale and the suction needle stays at zero. Live display/engagement
  acceptance remains pending.
- The pilot's Collins HB1/HB2, LAST and INSP:25/50/100 screenshot exposed a
  retained legacy maintenance-display binding in Retrofit. That binding
  is removed. Both cockpits now leave the native radios unobstructed and
  use the EFB for maintenance; the invisible persistence owner is retained.
  No maintenance records or service settings are changed by this removal.
- Shared electrical, engine/prop/blower, fuel, hydraulics, de-icing,
  maintenance/fault controls and preheater integrations are retained.
  Right fuel-selector restoration now handles native tank codes 19/20.
  C-47 Retrofit also uses the existing heat and oxygen models/animations.
- Intentional differences remain: Retrofit uses native KAP140, not Classic's
  custom Sperry controllers. Retrofit now also uses the Classic three-position
  gear selector/gate, selector-aware lights and horn, gear-line needle,
  reservoir sight glass and radar-altimeter lamp (pilot decision; reverses
  the earlier native two-position Retrofit gear). Live Retrofit checks pending.
  All 323 targeted integration/EFB/model checks pass. Accepted Classic
  geometry, audio and native configurations are unchanged. Retrofit
  cockpit and flight acceptance are not implied by offline checks.

C-47 Classic/Retrofit normal crew oxygen candidate - December 7, 2026
- Pilot and copilot only: one isolated G-1 pilot cylinder; the copilot draws
  from four G-1 other-crew cylinders, with the other three outlets unused.
  No troop supply/crossfeed or hypoxia effects/protection are added.
  Quantities persist and explicit servicing is
  provided as described below.
  The lower emergency knobs operate continuous-flow bypasses; they are
  normally CLOSED, not normal oxygen shutoffs. Civilian DC-3 oxygen remains
  NOT FITTED in both cockpits. Retrofit wiring is included; live validation
  remains pending.
- Click each regulator BODY to don/remove that simulated mask (approved
  convenience, no visible mask). Click AUTO-MIX lever to change mode.
  AUTO-MIX OFF means PURE OXYGEN ON DEMAND, not oxygen off. Click the
  corresponding upstream pipe valve to open/isolate its supply. Controls
  show current mask, AUTO-MIX, valve and emergency settings in their tooltip
  titles. AUTO-MIX levers, pipe valves and emergency knobs have new assumed
  rotational animations that need pilot visual validation; masks are not
  visible and no pressure-needle movement is invented.
  EFB DIAGNOSTICS / CREW OXYGEN gives pilot/copilot pressure, usable quantity,
  mask/valve/mix state, average oxygen consumption and modeled breathing pulse.
- C47B Maintenance Manual paragraph 20, printed pages 590, 594 and 597:
  low-pressure demand regulation, isolated pilot/four-cylinder crew bank,
  400-50 PSI usable range, 29 cubic feet usable per G-1, and approximately
  4.75 man-hours per cylinder at 20,000 ft with AUTO-MIX ON.
  Thus each cylinder starts with 821.18855232 standard litres usable.
  Gauge pressure is 50 + 350 * usable fraction; 50 PSI means no usable gas.
  A read-only low-supply diagnostic is true below 100 PSI, not a new lamp.
- Explicit consumption assumptions: AUTO-MIX oxygen flow increases linearly
  from zero at 8,000 ft pressure altitude to pure demand at 30,000 ft.
  It equals 821.18855232 / 285 L/min at 20,000 ft; pure demand is this flow
  multiplied by 22000/12000. OFF supplies pure demand at every altitude.
  This approximates the A-12 enrichment schedule, not certified regulator
  performance or a measured human respiration model. The display pulse uses
  a five-second breathing period with 1.5 seconds inhaling; consumption is
  the mean flow, not multiplied by pulse duty cycle.
- Remaining bank quantities are saved in each airframe maintenance record,
  using the same single writer and checkpoints as other consumables.
  Version-2 archives are checksum-verified before adding full oxygen banks
  once; existing oil, condition, controls and logs are retained. Version-3
  and newer archives retain depleted or empty banks without replenishment.
  Controls still reset each session: valves open, AUTO-MIX ON, masks OFF
  and emergency bypasses CLOSED. Normal demand
  consumption requires the corresponding mask and open valve. An OPEN
  emergency bypass draws a provisional 6 L/min continuously, whether or
  not the mask is connected, and overrides demand flow; closing the supply
  valve stops it. The rate and animation travel are assumptions, not manual
  calibrations. Pausing stops depletion; electricity is not required for
  pneumatic demand supply. Closing a valve preserves bank pressure but
  drops the modeled downstream line pressure to zero. No leak is invented.
  LINE SERVICING shows pilot/copilot usable oxygen remaining (%) and modeled
  bank pressure (PSI) above the separate REFILL BOTH CREW OXYGEN BANKS action.
  Empty banks remain visible as 0%; missing/invalid readings show N/A, and
  civilian DC-3 installations show NOT FITTED in both cockpit variants.
  The separate refill action has
  a maintenance-log entry. Park stationary, stop both engines/starters,
  set the brake and close both supply valves and emergency bypasses first.
  Oil/battery service and overhauls do not replenish oxygen. No failures
  or physiological effects are added. Offline tests use synthetic records;
  no installed maintenance records are edited by the assistant.
  This is implemented/offline tested, not yet accepted in the cockpit.
- Offline validation: 288 focused engine/integration, EFB and equipment
  tests pass with the morning additions. Earlier broader maintenance-owner
  validation passed 126/134; the same
  eight failures reproduce using the previously installed EFB (older test
  fixtures lack airframe/DOM state and expect an obsolete initial status).
  They are not fixed or hidden by this systems candidate. The native WASM
  module and maintenance algorithms were not changed for this update.

Visibility reads the existing preheat connection and readiness states and
requires ground, parking brake, speed below 0.5 kt and both engines stopped
without starter activity. Connected hold keeps the equipment visible;
disconnect, cranking, engine rotation or movement are designed to hide it. These are display
guards only, not a new starter interlock or a second heating model.
The engine/datum coordinates and static ground pitch come from the aircraft
configuration. Cowling diameter, cover length, duct routing and heater size
are provisional modeling assumptions based on the supplied reference photos.
Covers stay at least 0.30 m aft of the configured propeller planes. Ground
placement is fixed relative to the aircraft and may float or sink on slopes
or as suspension changes. This first version uses simple materials and has
no personnel, cloth animation, collision or service vehicle.
Build-PreheaterModel.cjs regenerates the glTF/binary/XML and idempotent
exterior attachments; the normal package build invokes it as well.
Pilot validation: with a ready parked aircraft, connect preheat through the
EFB and inspect both engines from outside. Check cart ground contact, duct/
cover placement, clearance and visibility during hold and after disconnect.
Do not start with equipment connected merely to test the display safeguards.

CART availability setting (limited ground validation):
Settings offers Always Available (default), Unavailable and Random.
The selection is saved separately from maintenance records. Random makes an
equal-chance draw on aircraft load and each airborne-to-ground transition.
SDK session resets also redraw when the simulator reuses the same gauge.
Consecutive sessions may legitimately draw the same result.
Changing modes or reopening the EFB does not redraw the current visit. This
simulates line-service uncertainty, not actual airport-service detection.
An unavailable selection rejects a new CART connection and returns the
switch to OFF. Changing availability never disconnects an already-connected
CART; normal SHIP and flight interlocks still apply. The EFB reports the
connected state separately from availability for the next connection.
CART remains the recommended startup source when available. On 2026-12-06,
the pilot reported the ground check passed: unavailable selection was rejected,
restoring availability did not connect without reselection, and an already
connected CART remained connected when made unavailable. The pilot also
reported that Random stayed stable across mode changes and
remained selected after aircraft reload. A new random draw after reload or
landing, and Retrofit behavior, remain unverified in the simulator.

Cold SHIP battery voltage candidate (limited ground validation):
An ambient-temperature approximation adds a load-dependent voltage drop in
the SHIP battery supply line, using additional resistance of 0, 0.007,
0.017 and 0.030 ohm at 25, 0, -18 and -29 C respectively, with linear
interpolation and a small cold open-circuit correction. This is added to
the native lead-acid behavior, rather than replacing it with the supplied
reference table. The table's absolute voltage values are not guaranteed. CART and
external power disable the additional drop and have separate supply lines.
No frozen-battery damage, cold capacity reduction or charge-acceptance change
is implemented. Ambient temperature is only a battery-temperature proxy.
On 2026-12-06, a C-47 Classic ground check at about -10 C showed 24.43 V
on SHIP at 22.4 A, with a 0.42 V added drop, stable over 14 seconds.
With navigation lights on, SHIP current rose to 24.4 A and the added drop
to 0.45 V; the bus was approximately 24.39 V.
CART alone held 29.62 V with zero added drop and zero SHIP current before
and after the check. Higher loads, charging, external power, other temperatures
and Retrofit remain unverified; this is not a cold-start performance test.

Manifold sense-line moisture candidate (limited ground validation):
Cold, humid, low-manifold-pressure operation can gradually increase a
per-engine indication lag. The model assumes buildup over 15 minutes at
5 C or colder, at least 75% estimated humidity (L:Lovis_Humidity_Est), with the engine running below
25 inHg; these are simulation assumptions, not measured DC-3 limits.
BLEED ENG LINES clears the accumulated moisture over about five seconds.
At 10 C or warmer with the engine running, it also gradually dries over
about ten minutes. The moisture state is transient and does not change
engine power, maintenance records, or native manifold pressure. NORMAL
shows each engine's sensed pressure, OPPOSITE swaps the sensed lines, and
both bleed positions show ambient pressure. BLEED INSTRUMENTS does not
clear the engine lines. In a C-47 Classic ground check, both bleed positions
indicated ambient pressure and OPPOSITE visibly swapped the needles when
engine pressures differed. Moisture remained zero during the check, so
buildup and clearing remain unverified in the simulator.

Engine preheat candidate (offline validation only):
Line Servicing's COLD WEATHER OPS box (formerly ENGINE PREHEAT) offers Immediate, Accelerated (approximately 5 minutes), and
Normal (approximately 15 minutes) external engine preheat. Timed choices assume
the heaters were already running before the session; they represent remaining
service time, not a complete cold-soak heating period. These durations and the
30 C oil and cylinder-head target are practical assumptions, not published
ground-crew procedures or a verified minimum starting temperature. The page
shows remaining time and native oil and cylinder-head temperatures; the
complete status requires temperature confirmation. Preheat begins only when
requested. Already warmer temperatures are never deliberately reduced. Once
the target is reached, heat is maintained until the pilot explicitly
disconnects it. Disconnect before starting: there is no starter interlock.
Timed preheat pauses with simulation motion; starting either engine, rolling
at 0.5 knots or faster, releasing the parking brake, leaving the ground, or
losing aircraft readiness stops heating as a safety fallback. Equipment remains
marked connected until explicitly disconnected, even after heating stops.
Preheat does not change maintenance records. A write or temperature
confirmation error is displayed.
An experimental retained-heat candidate follows pilot disconnection of an
active heater. Per-engine, per-temperature floors decay toward ambient using
assumed 20-minute CHT and 90-minute oil time constants, representing covers
removed. They only apply to temperatures the heater actually raised; warmer
native temperatures are never reduced. The model may write native temperatures
during cranking and early running. It releases each temperature when native
heating overtakes the floor, or after two minutes of combustion, and releases
an engine if it stops or fails. All retained heat expires after three hours or
if ground, parking-brake, motion-speed or readiness safeguards are lost.
Simulation pause pauses decay. The model is transient, not a maintenance record;
its running-engine handoff needs further validation. At -10 C in a C-47
Classic ground test, oil fell from about 29.5 to 27.3 C and CHT from 29.6
to 21.2 C over five minutes after disconnect, with engines stopped.
The right engine then started normally and its oil rose smoothly; the
exact left-engine start was not captured. The earlier implementation relied
on native cooling after disconnect. No
heat-retention claim is made for oil in individual lines or the cooler.
An earlier one-engine, engines-off probe confirmed that individual native oil
and cylinder-head temperature writes affected the gauges. On 2026-12-06 a
Classic C-47 test at -10 C ambient showed the five-minute mode raise both
engines' oil and cylinder-head temperatures to about 30 C. After that earlier
version stopped heating, native oil fell to about 23 C within roughly 20 seconds.
In a subsequent Classic test the pilot selected the new timing buttons and
used Immediate; both engines' oil and CHT stayed near 30 C for at least a
minute until manually disconnected, then cooled naturally. The explicit
connected-state warning and manual disconnect were verified while both engines
were stopped. The connected-state warning after an unsafe start and the effect
on cold starting still require simulator validation.

EFB settings candidate (offline validation only):
The Settings tab lets the user choose the initial logbook page. This preference
is stored separately on the device and applies when the logbook is reinitialized;
it does not alter aircraft controls or maintenance records. A storage error is
reported in the tab. The failure-effects candidate is described below;
automatic maintenance is not implemented.

Flap relief, oil-temperature and cold-pressure candidates (offline validation only):
Both aircraft use an assumed 485 PSI flap down-line relief setting. Estimated
aerodynamic back-pressure varies with IAS squared and a piecewise-linear
deflection/load curve calibrated to relief at 25%/155 mph, 50%/132 mph,
75%/118 mph and 100%/112 mph. These are assumed blowback points, not
operating limits or measured valve behavior. Cockpit and external commands
limit extension to the estimated equilibrium; excess extension is commanded
back, including in NEUTRAL. Retraction remains available. A held DOWN command
resumes as speed falls. At full down with DOWN selected, the estimate also
uses native flap actuator supply pressure to represent a stop against pressure.
The estimated down-line PSI is capped at 485 when relief opens; it does not
simulate actual line pressure, fluid flow, thermal expansion or reservoir return.
The main hydraulic gauge is unchanged. Normal relief and end stops do not
trigger hydraulic bypass wear. Separate structural flap wear uses 155 mph
through quarter flap, 114 through half, and 112 beyond half, with five
percentage points of modeled positioning tolerance at those boundaries.
This is a wear-classification approximation, not an increase to operating
limits. During a Classic approach, quarter flap settled at 28.1%; the previous
0.1-point tolerance appears to have recorded a flap fault during normal
extension. The revised runtime takes effect after a simulator restart;
it does not clear or repair existing maintenance records.

The shared oil-temperature RPM factor is unchanged through 2350 RPM and is
0.945 at 2550 / 0.975 at 2700, instead of 0.97 / 1.0. Both aircraft use
the same curve. Simulator oil pressure may also change; verify oil temperature
and pressure in normal operation. No exact transient temperature is promised.
The native oil temperature time constant is reduced from 0.01 to 0.005 as a
test candidate after unusually rapid cold-start warming. It also slows cooling
and response to changing flight conditions; cold-start, ground and flight
temperatures and oil pressure still require validation. No real-world warm-up
time has been established for this installation.
The native oil-temperature-to-pressure table now adds an estimated 30 PSI
at cold temperatures (raised from 11.25 PSI on 2026-12-08 after a -17 C
cold-soak start read only 36-74 PSI at 460-930 RPM with 2-15 C oil, about
the same as warm idle), fading to the original table by approximately 60 C.
This assumes the temperature table uses degrees Rankine and the SDK's
published additive-pressure formula applies; neither is established by these
offline checks. Warm-table values are unchanged. The gauge continues to show
native pressure, not an added indication offset. Stopped-engine behavior is
unknown: before starting, check both native and cockpit oil pressures after
they have settled. If either shows sustained pressure with a stationary
engine, do not start; report it so this candidate can be reverted. Then compare
cold and warm readings at matched RPM during normal CART-powered operation.
This is not an idle minimum, a 100-PSI cap, or a verified pressure prediction.

Two-aircraft and livery-import candidate (offline validation only):
LoVis DC-3 and LoVis C-47 each offer Classic and Retrofit cockpit entries.
The C-47 uses a distinct ICAO model name for MSFS aircraft-gallery grouping.
The pilot reported separate DC-3 and C-47 tiles with their respective paints.
The separate lovis-dc3 and lovis-c47 containers use 26,200 lb and 31,100 lb
flight-model candidates respectively. They share LoVis cockpit assets and
reference installed default/Duckworks exterior models and textures. Original
Duckworks liveries no longer receive the former aircraft-folder overrides;
import a paint to use it with LoVis.
The EFB displays the relevant working limits. The speed and landing-weight
references are guidance, not dynamically enforced limits. Mapped DC-3 titles
lock HIGH blower LOW; C-47 titles retain LOW/HIGH. Model loading, the selected
flight models, blower behavior and all flight characteristics still require
MSFS validation. Oxygen was not verified.

Civilian cockpit placard candidate: both HIGH blower selectors remain locked
in LOW; a red warning placard and securing wires are provided, along with red
OXYGEN SYSTEM INOPERATIVE tags at both regulators. These additions are hidden
for C-47 aircraft. The pilot confirmed the blower placard; revised wires and
oxygen tags require in-simulator verification. The new normal crew oxygen
candidate is C-47 Classic only and is explicitly disabled on civilian
aircraft; the red tags themselves remain presentation, not system logic.

Fire warning panel candidate: both aircraft have separate engine fire lamps
and a non-destructive lamp-test button above the Sperry. The pilot confirmed
that the button and lamps work in the Classic DC-3 and C-47 after the panel
template was placed inside an inherited component; the C-47 lamps went out
on release. The lamps depend on DC bus power and indicate the corresponding
native fire-detected state or active LoVis fire flag. Button appearance,
DC-3 release behavior, Retrofit checks, and
actual fire indications remain unverified.
The lettering has been enlarged and reshaped; its new appearance requires an
in-simulator check.
Unlit fire lenses use their own copy of the door-lamp lens material at 30%
base color (2026-12-08): the shared bright red lens looked lit in warm
cockpit light. The door warning lamp is unchanged.

Duckworks tooltips: the pilot reported the inherited cockpit labels working
again in the Classic DC-3 and C-47 after the English-literal update. Retrofit
checks remain pending.

Throttle animation: the pilot observed sluggish cockpit throttle levers with
Bravo hardware. Raising the inherited 100-frame-per-second limit to 400,
matching the Duckworks mixture lever, changed only the visual animation. The
pilot reported the installed Classic update works well.

Copilot altimeter candidate (2026-12-04): both standalone aircraft now use
the complete original DC-3 cockpit configuration, including both independent
altimeters. The local source was SHA-256-identical to the projected stock
DC-3 configuration. This candidate and other cockpit instruments require
live verification. The local stock-derived files are not tracked in Git;
when absent, build with -StockCockpitConfigPath pointing to a readable local
copy of the original DC-3 cockpit.cfg.
After installation, the pilot reported the DC-3 copilot altimeter working
and its pressure adjustment independent; both indexed ground altitudes
initially read 25.13 ft. The pilot also reported the C-47 check worked;
both indexed altitudes read 27.12 ft on the ground.

Importing a livery:
1. Close MSFS. Install LoVis and Duckworks, and keep the original livery.
2. Double-click Import-LovisLivery.cmd in the LoVis package. Select the
   original livery package folder containing SimObjects\Airplanes (or a root
   aircraft.cfg), then select C-47 or DC-3. Answer any model or cockpit
   questions shown by the importer. Select an inactive staging directory
   outside the active MSFS Community folder as the destination. Choose a
   loading configuration; cargo and troop use the cargo visual, while DC-3
   passenger configurations use the passenger visual.
3. The importer adds the paint to lovis-livery-dc3 or lovis-livery-c47 in the
   chosen staging directory. Keep the original livery active. Standard
   aircraft-folder imports reference the original paint and its texture
   fallbacks; only their small selection thumbnails are copied. A JPEG-only
   main thumbnail is also converted to PNG; missing button or side images use
   the main preview. Root-layout imports without a normal
   aircraft VFS path copy the required textures instead. The source livery is
   not edited; LoVis supplies the selected aircraft model.
4. With MSFS closed, run Install-LovisLiveries.ps1 using the paths described
   below to integrate the generated package into the main LoVis package.
   Then select the imported paint under LoVis DC-3 or LoVis C-47. Its title and
   maintenance record are separate from the original livery. An existing
   record is not migrated, serviced or overwritten. Follow the normal explicit
   record-initialization procedure only when you choose to initialize it.
   New imports use readable titles such as "LoVis C-47 - NATS - Classic";
   that title remains the record identity. Existing hash-based imports remain
   supported. Reimporting with the new title creates a separate record identity;
   previous records are not deleted or migrated.

MSFS 2024 legacy livery grouping (pilot-confirmed Buffalo test):
The separate imported package did not show Buffalo under the base 21-seat
configuration's Livery tab. Moving only its two-entry Classic/Retrofit
container into the main LoVis package's SimObjects\Airplanes directory,
updating both layouts and removing the old aircraft.cfg registration made
both Buffalo paints appear alongside the unpainted 21-seat entries.
Titles, model/panel references and texture content were preserved. This
confirms visibility for that installation, not successful airport loading or
other configurations. Classic and Retrofit still share one Livery list.
The importer creates separate livery packages as staging output. Use
Install-LovisLiveries.ps1 to merge them into the main LoVis aircraft package
with MSFS closed. Specify -BasePackagePath as the real installed LoVis folder
(not its Community junction), -LiveryPackagePath as the full paths of
lovis-livery-dc3 and/or lovis-livery-c47, and -BackupRoot as an existing
directory outside all affected packages and the active Community folder.
The installer verifies backups and file hashes, preserves titles and the base
manifest, merges paint/display-name assets, regenerates layout metadata and
removes only the separate imported packages after verification. Conflicting
files, duplicate titles and invalid layouts are rejected before deployment.
For future imports, choose an inactive staging directory instead of Community,
then run the installer on that generated package. Existing integrated titles
will be rejected; this is not a paint-update or record-migration command.
Do not copy registrations into both active packages or rename titles to
change grouping. Keep the original paint dependencies active.

Loading/view-switch validation remains blocked by two MSFS hangs. The
Pennsylvania Central Standard Classic and Buffalo 21-seat Classic reports
both show HangDetector code 0xC0000194 and the same CP/CPLifetimeHost stack
sequence. Their symbol identifiers match the installed ChasePlane DLLs
exactly. This identifies the captured camera-integration stack, not a proven
root cause. Isolate ChasePlane with pilot approval before further paint/model
changes or repeated loading tests; do not reset camera profiles or records.
Further loading/view-switch tests remain pending; livery integration does
not change ChasePlane settings or claim to fix that hang.

For Standard configurations, the importer supports the Duckworks DC-3 passenger-left-door, cargo and
passenger/cargo models with Classic or Retrofit cockpits, and the passenger
right-door model with the Classic cockpit. It rejects missing or unrecognized
texture dependencies and does not import separate third-party douglas-c47
models or a right-door Retrofit cockpit.
Non-standard configurations use the corresponding cargo or passenger visual
and do not require identifying the original cabin model. Explicit Classic or
Retrofit names take precedence over
generic UI model metadata; conflicting names require an explicit cockpit.
When it cannot identify a model or cockpit, select it deliberately rather than
assuming a different model is equivalent. For command-line use, run
Import-LovisLivery.ps1 with -LiveryPath, -DestinationRoot for an inactive
staging directory, -Airframe DC3 or C47 and, if needed,
-Body Pax, PaxRight, PaxCargo or Cargo and -Cockpit Classic or Retrofit. An existing
title is rejected without changing the consolidated package. Preserve the
same displayed variation, airframe and cockpit to retain a new-format title.
For C-47 cargo or troop loading, pass -Configuration Cargo or Troop. For DC-3,
use Cargo, 21-Seat, 28-Seat or Sleeper. These produce new titles and separate
records rather than changing existing imports.
Imports made before the standalone DC-3 conversion must be
removed and reimported to use the new parent and shared assets; their existing
records are not deleted or migrated. The former PLmetal and JK_C-47_NATS LoVis overlays have
been retired; import those paints for the new LoVis aircraft configurations.
Existing standalone imports that still point to lovis-dc3\sound must instead
point to douglas-dc3\sound to use the shared sound overlay.
Original titles and their existing records are not migrated or deleted, but
the original paints no longer receive those livery-specific LoVis overrides.
The imported Pennsylvania Central Classic selection loaded its correct cockpit
in MSFS; other selections and the readable-name metadata remain unverified.

Fault effects and inspections candidate (offline validation; MSFS acceptance pending):
Settings defaults to MASTER TRACK ONLY, overriding five independent groups:
engines/engine-driven fuel pumps; electrical/generators; hydraulics/gear/flaps;
wheel brakes; vacuum. Click the master or individual system buttons to toggle
their staged settings, then use APPLY FAULT SETTINGS to save. Buttons show the
current draft explicitly; native dropdowns are not used for fault settings.
Enabling previously suppressed groups requires a second,
explicit confirmation warning that recorded unrepaired faults will take effect.
Settings change only on the ground, below 0.5 knots, with parking brake set,
simulation running and both engines/starters fully stopped. Conditions are
checked again after the engine/maintenance acknowledgements. No in-flight
recovery switch is provided. Changes are blocked during a generator test.
Wear, consumables, faults, squawks and would-have-tripped relay flags continue
to be recorded in tracking-only mode. Electrical suppression also inhibits
LoVis relay-trip isolation, not normal manual switching or RPM cut-in/dropout.
Boot condition remains tracking-only in every mode. Native/third-party failures,
native icing and normal aircraft controls are outside this preference.
Disabling does not repair or toggle an already-applied native failure. The UI
warns when such effects remain and tells the pilot to reload before the next
flight. Shared native failure toggles cannot isolate another add-on's cause;
do not treat the controls or a LoVis repair as recovery from external failures.
Preferences use LOVIS_FAULT_EFFECTS_V1, separate from airframe records. Old
global-only preferences do not silently opt users into the expanded effects.
Only explicitly saved new profiles restore enabled groups, and only while
safely parked on load. Storage, acknowledgement and request errors are shown.
Generator fault-test application requires master ON and electrical effects ON;
guarded recovery remains available. No live fault tests are authorized here.

Shop includes a session preflight reminder and persistent 25/50/100 operating-
hour inspections. These are simulator reminders, not an approved maintenance
program or certification. Either engine combusting advances aircraft inspection
time once, not twice; paused/frozen owner frames do not accrue time. 50-hour
sign-off includes 25-hour; 100-hour includes both. Sign-offs log current modeled
component findings, supplies, oxygen when fitted, and boot condition/use, but
do not repair, replenish, clear faults, or change failure probability.
The arbitrary 10-hour schedule and its infant/overdue probability multipliers
are retired. The existing unsourced baseline random-event probability remains
1.5% per operating hour; tracked damage/wear mechanisms continue independently.
Legacy L:Lovis_Hours_Since_Insp is reused as the 25-hour elapsed counter.
New 50/100-hour counters migrate as DUE when prior inspection history is
unknown, rather than inventing sign-offs. Archive v6 has 114 numeric fields;
v2/v3/v4/v5 records are checksum-verified without rewriting on open, retain prior
state/logs, and upgrade at the next normal checkpoint. Keep the updated runtime
with upgraded records; older runtimes cannot read v6.

Individual item work offers INSPECT and separately confirmed OVERHAUL/REPAIR:
each engine, propeller, generator/regulator, fuel pump and plug set; plus flaps,
gear, hydraulics, vacuum and brakes. Brakes share one health value and are
serviced as a pair. Inspection logs findings only. Repair restores only the
selected item's modeled health/flags and logs its pre-repair findings and work.
It does not reset unrelated components, fluids, intervals, boots or oxygen.
Engine-only repair does not overhaul its propeller, generator, pump or plugs.
Existing full-engine/full-airframe overhaul buttons remain separate broad work.
All new shop actions require fully stopped parked engines and acknowledge
completion, rejection or timeout; no automatic retry or live servicing occurred
during development. Oxygen refill and boot replacement retain their own guards.

Extended maintenance tracking (2026-12-07; cockpit acceptance pending):
LINE SERVICING includes three independent tire pressure/tread estimates,
accumulator air precharge, four fuel tank sumps and two carburetor strainers
(water and sediment), prop/windshield anti-icing alcohol and battery electrolyte.
Each item has a separately confirmed service action (the log-only INSPECT /
SAMPLE button and SIGN PREFLIGHT were removed 2026-12-08; values are shown).
Use PREVIOUS ITEM / NEXT ITEM to browse the numbered service choices; SHOP
uses the same buttons for component selection. These replace native HTML
dropdowns which displayed text but did not open in the simulator EFB.
Browsing does not log, inspect, service or repair anything. Changing the item
cancels its previous confirmation; selection locks while work awaits a reply.
New aircraft/maintenance event lines include the simulator's UTC date and time
(Zulu), read from SDK E:ABSOLUTE TIME rather than the computer clock. CONTINUOUS
LOG displays UTC above Hobbs/cycles and COPY LOG retains the saved ISO timestamp.
Historical untimed entries display TIME UNKNOWN; no date is invented or written
back into them. Internal recovery/journal marker strings remain unchanged.
Consecutive identical warnings remain suppressed even as the clock advances;
explicit repeated inspection/sample actions still receive their own entries.
Inspection logs estimates only. Service changes only the selected item's listed
values: inflation does not replace tread; tire replacement also inflates that
tire; accumulator air service does not add hydraulic fluid; a tank drain does
not clean its strainer; electrolyte top-up does not charge the SHIP battery.
Existing oil/hydraulic/battery service and broad overhauls do not replenish these
new supplies. All new actions require ground, below 0.5 knots, brake set, motion
running and both engines/starters fully stopped. Alcohol refill additionally
requires the related de-ice commands OFF. Electrolyte top-up requires SHIP OFF
and main bus below 1 V (disconnect CART/other power). Requests acknowledge
completion, refusal or timeout; there is no automatic retry.

All additions are TRACKING ONLY, even with fault effects enabled: no tire or
braking physics, hydraulic capacity, engine/fuel operation or native de-icing
effectiveness changes. Drains represent sampling/cleaning until clear, without
changing native fuel quantity. Alcohol is a bookkeeping proxy tied to existing
powered de-ice switches; it does not convert the installed electric system to a
physical alcohol system. Displayed precharge is an estimated isolated-service
air charge, not the live hydraulic pressure or a native pressure measurement.

Working inflation targets are mains 57.5 PSI (55-60 band) and tail 47.5 PSI
(45-50 band), and accumulator air 250 PSI. The following are explicitly
provisional simulator assumptions, not maintenance limits or documented lives:
- Pressure leaks 0.02 PSI per simulated hour; accumulator air loses 0.01 PSI
  per either-engine-running hour. Accumulator CHECK band is 225-275 PSI.
- Main/tail tread loses 0.2/0.12 percentage point per ground nautical mile,
  multiplied by (1 + applicable brake percent / 50), plus 0.25/0.1 point per
  observed landing. Tread below 25% displays CHECK; no blowout is applied.
- Water estimate gains 0.5 mL/hour times estimated humidity fraction times
  tank headspace fraction. Observed positive fuel additions add 0.1 mL water
  and 0.02 mL sediment per gallon; initial/restored fuel is not a refuel.
  Running engines transfer proportional estimates from their selected tank
  into their own strainer using fuel flow, conserving the modeled contents.
  Any quantity above 0.1 mL displays CHECK. No fuel-quality measurement is
  claimed, no offline accumulation occurs and no engine fault is introduced.
- Powered prop/windshield selections consume 20/10 percentage points/hour.
  Electrolyte loses 0.02 point/hour with SHIP selected. Alcohol below 20% and
  electrolyte below 75% display CHECK. Values stop at empty; no native effect.
- Windshield ice on the glass is native MSFS and responds to the windshield
  switch alone (2026-12-08, -17 C in snow): it cleared within 10 minutes ON
  and returned within about 5 minutes OFF. WINDSHIELD DEICE ENABLED and
  WINDSHIELD ICE PCT stay 0 and do not reflect it; an empty alcohol tank does
  not stop the clearing.
- Native MSFS structural (airframe) ice cannot be removed by LoVis: the SDK
  lists STRUCTURAL ICE PCT as not settable and a live write of 0 (2026-12-08,
  parked, engines off) left it at 100%. Parked in snow at -17 C it climbs to
  100% and stays there. The DE-ICER BOOT VALVE (same as the "Structural
  Deice" keybind; not an instant clear) does nothing with engines stopped,
  but with engines running it removed native ice at about 4.4 %/min while
  parked in falling snow (2026-12-08). LoVis uses that boot run as the
  stand-in for a ground de-icing crew; real boots would not shed ground
  frost. The boot pressure gauge stays realistic and reads on the ground.
  EFB COLD WEATHER OPS shows MSFS STRUCTURAL ICE and, at 20% or more,
  AIRFRAME ICED: NO TAKEOFF with the procedure: DE-ICE / BRUSH OFF with
  engines stopped (30-minute holdover), then start and run the boots until
  native ice reads 0%.

SHOP shows running hours and landing cycles for all 15 individually repairable
items. Engine/prop/generator/pump/plugs follow their associated engine's
combustion time; the single vacuum-pump counter follows engine 1. Shared
airframe items count either engine running once. Cycles are observed landings
with the item installed, not engine starts. Frozen/paused frames do not accrue
time, wear or consumption. Inspection sign-offs do not reset component time.
Selected repair resets only that item's hours/cycles and establishes known
history; broad engine/airframe overhauls reset only their covered item groups.
Without a sourced installation-specific interval the interval and due status
remain UNKNOWN; condition is not used to invent a time-between-overhaul limit.
Legacy archives gain nominal new supply/tire estimates once, not a maintenance
sign-off or proof of physical condition. Their component counters start at zero
TRACKED SINCE UPGRADE with PRIOR HISTORY UNKNOWN until explicit item repair.
All previously recorded values, faults, logs and inspection ages are retained.
New explicitly initialized aircraft records start known since-new counters.
No live saved records were opened, serviced or changed during development.

GROUND RESTRAINTS AND ADOPTED LIMITS (AWAITING MSFS VALIDATION)
Five external gust locks (two aileron, two elevator, rudder) with red
streamers lettered REMOVE BEFORE FLIGHT, covers on the two stacked pitot
heads and an elastic bungee cord hooked around the yoke rims are separate from
the Duckworks Aircraft Restraints switch, which keeps the chocks (and the
extinguishers) for engine start. They are installed automatically when a
flight loads parked with brake set and engines stopped, and are removed or
reinstalled with the EFB Line Servicing button below REPLENISH OIL. Removal
needs the aircraft on the ground at a stop; installation also needs the brake
set and both engines stopped. While installed on the ground, ailerons,
elevator and rudder are held neutral. They clear if the aircraft is airborne.
State is per flight, not saved in the maintenance archive. Positions are
estimates against the encrypted exterior, adjusted from live screenshots.
Limits: C-47 VNE 200 mph (<=29,000 lb) / 180 mph (31,000 lb); DC-3 VNE
190 kt / 219 mph (flight_model max_indicated_speed 190); Va 132 mph assumed;
gear 160 mph; prop-overspeed wear after 30 s above 2,750 RPM; CHT 232 C
continuous / 260 C red; low-oil light below 50 psi only.

REQUIREMENTS AND TESTED SETUP
MSFS 2024 build: 1.9.20.0
Aircraft variant: Both Classic and Retrofit

Microsoft/Aeroplane Heaven DC-3
  Version: MSFS default

Duckworks DC-3:
  Version: 0.4.4
  Community folder: E:\Microsoft Flight Simulator\MSFS Addons\Aircraft\zzz-duckworks-enhancement-dc-3
  Download page: https://flightsim.to/addon/43893/duckworks-dc-3-improvement-mod

Mod name: Duckworks Engine Starting Mod
  Author: Canadian Captain Moustache
  Version: No version number listed
  Community package folder: E:\Microsoft Flight Simulator\MSFS Addons\Aircraft\zzz-duckworks-enh-dc-3_engine_mod
  Download: Obtain from the original mod source; temporary Discord link removed.
  Purpose: Simulates corrected engine start procedures not requiring Auto-Rich mixture setting before engine start.
  Status: Incorporated into LoVis engines.cfg; standalone package removed.

Mod name: Duckworks Icing Mod
  Author: Duckworks
  Version: 0.2.3
  Community package folder: E:\Microsoft Flight Simulator\MSFS Addons\Aircraft\zzzz-duckworks-icing-dc-3
  Download: Obtain from the original mod source; temporary Discord link removed.
  Purpose: Standalone icing changes; tailwheel caster settings are supplied by Duckworks DC-3.
  Status: Incorporated into LoVis flight_model.cfg; standalone package removed.

Reference-alignment candidate (2026-12-04; live validation pending):
The Dakota IV -90C climb and continuous ratings replace the old checklist
cruise table. Classic Sperry oil regulation targets about 120 PSI at 1,000
left-engine RPM with existing isolation and reservoir gates; readiness and
servo authority retain their previous RPM relationship. The gauge animation
clips at 200 frames (about 119 PSI). Fuel boost adds 1.5 PSI to the existing
running gauge input, not a fixed 17 PSI or a native fuel-delivery change.
De-ice indication peaks at 8 PSI and retains the 1.5 PSI stage dip; duplicate
needle drivers were removed. Both cockpit variants need live confirmation.
Dakota/other references give 3.75-4.25 inHg normal Sperry suction; gauge
markings and in-flight behavior remain to be checked.
Cold-oil wear applies above 35 inHg below 40 C; the -90C takeoff oil minimum
is 60 C. Hot-oil wear starts above 100 C or after more than 5 consecutive
minutes above 95 C. Carb-temperature wear starts above 40 C and 32 inHg,
independently of heat-lever position. Five minutes and the wear thresholds/
rates are simulation assumptions, not documented damage criteria. Timers
reset on cooling or engine stop; existing saved faults are not cleared.
These reference-alignment changes alone did not implement separate configurations.

NATS cargo cockpit candidate (2026-12-04; live validation pending):
The installed JK_C-47_NATS livery uses Duckworks' Old Dusty cargo exterior
and Classic cargo interior. LoVis admits its exact title, Douglas DC-3
JK_C-47_NATS, to the Classic owner and provides cargo-specific gear selector,
hydraulic indication, sight-glass and Sperry model animations. The livery,
its textures and the Duckworks package remain separate dependencies; neither
is copied into LoVis. Cargo interior LOD00 uses a generated override based on
the installed Duckworks model; lower LODs and the original cargo binary remain
dependencies. The cargo model override also affects other cargo liveries, but
does not authorize their titles in the maintenance owner. Offline checks pass;
the visible cockpit, interaction, EFB and startup need in-simulator validation.
Initial live check: the pilot loaded NATS and explicitly initialized its new
record. With engines stopped, SHIP off and CART on, the owner reported ready,
the bus measured 29.6 V, and both engines showed 29 gal oil and 100% health.
The pilot reported green gear light on, red off and complete-looking Sperry
and hydraulic instruments; both main gears read down and selector NEUTRAL.
This does not validate instrument motion, startup, flight or other cargo titles.
The separate NATS flight-model overlay has been retired; use the importer for
the standalone LoVis C-47. The original NATS has its own title-keyed maintenance
record. Do not initialize, migrate or alter a record without pilot approval;
if absent, the EFB LOG tab offers explicit INITIALIZE NEW RECORD confirmation
(29 gal oil each, 100% health and fluids, zero hours/faults and an empty log).

Livery:
  Name and author: DC-3 PCA NC25693 by jamespejam
  Version: 2.1
  Community folder: E:\Microsoft Flight Simulator\MSFS Addons\Liveries\Aircraft Liveries\DC-3\DC3-PennsylvaniaCentral_NC25693
  Download page: https://flightsim.to/addon/69681/douglas-dc-3-pennsylvania-central-airlines

Dependency status (2026-11-28 consolidation): Microsoft DC-3, Duckworks DC-3
and LoVis are required. The pilot removed the standalone Engine Starting and
Icing packages; do not reinstall them alongside this consolidated configuration.
Their original authors are credited above. LoVis owns engines.cfg based on
the reviewed Duckworks configuration and tested METO/physical-prop candidate.
Duckworks retains mixture scheduling; the three incompatible engine-start
add-on mixture/fuel-flow overrides are omitted. Tested power_scalar 1.0,
efficiency/friction tables, 11.5-ft prop diameter, 45-degree coarse stop and
1.7778 reduction are preserved, along with all other installed thermal,
starting and propeller settings. Source and current METO candidate now agree.
Post-flight investigation (2026-12-02 UTC): the installed METO/physical-prop
candidate reintroduced those three mixture/fuel-flow entries after an earlier
successful comparison had omitted them. The latest rich/lean/rich flight
averaged about 482/478 -> 191/189 -> 482/477 HP at essentially unchanged
throttle and about 30 inHg. This is a known Auto Lean regression, not an
accepted operating baseline. The correction restores the earlier successful
no-override mixture behavior without rolling back the tested engine/prop fit.
Changed mixture interpretation requires focused startup, cruise and rating-
power revalidation; preserving curve values does not guarantee identical HP.
Initial correction set installed with pilot approval and MSFS closed
(2026-12-02 UTC): compatible mixture/METO engine configuration and bounded
Classic Sperry controller, alongside the already installed caster friction 0.2.
That additional rudder cap is superseded by the removal described below.
Verified engine SHA-256:
48389175983DBD960C4B1BA623F55D74FA2CC68C1A783D41CCBF541F3C076D0F.
Verified current uncapped Sperry SHA-256:
0252874C7E7E10BE4D8BDAC19090A1B9D0CE2822A4A0149100746AD006BC1105.
Only these code/configuration files, related documentation and corresponding
layout metadata were deployed; no full rebuild, controls, faults or maintenance
record changes. Offline checks pass; live behavior remains to be revalidated.
LoVis also owns the previously installed flight_model.cfg, retaining the icing
scalar of 4, hydraulic gear/flap integration, 18-second flap travel, fuel and
aerodynamic settings, and the pilot's tailwheel override. This replaces the
standalone Icing package for Classic/Retrofit; no floatplane payload is included.
The earlier combined castering/icing package remains removed.
Taxi correction candidate (2026-12-02 UTC; installed with pilot approval):
the retained original castering/icing add-on's landplane flight model uses
ground_high_speed_steeringwheel_static_friction_scalar=0.2. Consolidated LoVis
instead inherited Duckworks' value 2; the installed comparison reduced it only
to 1. The source now restores 0.2 without changing engine thrust, flight yaw,
main-wheel friction, contact geometry, free castering or tailwheel lock.
This recovers a lost companion setting, not a proven low-speed handling fix:
the SDK describes this scalar as high-speed lateral/rotational resistance.
Require pilot-operated brake-free turning in both directions, normal braking,
and locked straight tracking before accepting it; takeoff/landing crosswind
stability also needs revalidation. The initial taxi-only installation avoided
a full rebuild because engine source had not yet been reconciled; the complete
correction set above subsequently reconciles and installs that engine source.
Only flight_model.cfg and its installed layout entry were deployed with MSFS
closed; the METO engine candidate and maintenance records were left untouched.
Taxi-only baseline SHA-256 (superseded by the cruise-drag trial below):
18BF8FF7BD107893453D4B96C9B3BAEE728EB4A708C42D702C412BFB4FCFC6A9.
Approved cruise-drag trial (2026-12-02 UTC; live validation pending):
parasite_drag_scalar increases from 1.00 to 1.15. At that deployment this was
the only active aircraft-setting change; caster friction remains 0.2,
and engine power, mixture scheduling, thermal/starting behavior, physical
propeller geometry, governor, induced drag and control settings are unchanged.
The previous flight's matched Auto Lean point averaged 143.05 mph IAS with
TRAIL cowls, then 146.54 MPH with CLOSED cowls at about 20,500 lb,
1,714 RPM / 26.9 inHg and 742 HP total shaft power. Fuel flow was 61.9 GPH.
This isolated trial tests effective cruise drag, not an established root cause
or a certified correction. Reference IAS calibration and chart applicability
remain qualifications; do not force literal 134-MPH agreement by changing
horsepower or adding a gauge offset. Compare settled CLOSED-cowl cruise near
1,700 RPM / 27 inHg, similar weight/temperature, and normal takeoff/climb
before accepting the trial. The pilot operates all controls; use CART startup.
Source/installed scoped backups precede deployment, with MSFS fully closed.
Additional reference: Samoylovitch/Strelets (Aircraft Design, 2000), Table 1
lists DC-3 Cd0 0.0249, e 0.75, AR 9.140 and maximum L/D 14.7. The trial's
nominal cruise polar is close to that reference, but its predicted maximum
L/D drops from 14.59 to 13.61 because existing induced drag is retained.
This is a reason to check climb/overall efficiency, not accept cruise alone
or silently change the Oswald/induced-drag settings during this comparison.
Approved native ground-contact correction (2026-12-02 UTC; deployed, then
rolled back in source and installed package after 2026-12-03 evidence):
The 0.2 caster-friction restoration did not resolve differential-power turns.
The failed taxi recording confirms substantial differential power, no brake
or rudder input, unlocked tailwheel and disengaged Sperry. Native compliant
ground contacts were deployed instead of repeating high-speed friction trials
or changing engine power, engine positions or flight yaw.
allow_stopped_steering=1 explicitly enabled stopped steering; point.0=180
separately enables free castering. The SDK says 180 allows a full 360-degree
free wheel at low speed. DevSupport clarifies that min/max_castering_angle
limits apply to the speed-dependent range, while the contact-point value
defines the low-speed range. This rollback preserves 180; changing to a
limited free-caster range is a separate experiment, not part of this test.
The SDK's nominal 20,000-lb starting values are used: high-accuracy integration,
gear flex 0.00005 ft/lb, damping 200 lb/(ft/s), rolling stickiness 0.5.
The initial lateral/non-steering, lateral/steering and longitudinal slip
thresholds were 5, 10 and 20 ft/s respectively. These are modeling choices,
not manufacturer values or a guarantee that all contact behavior above a
particular forward speed remains unchanged; different friction axes may
transition independently. Gear geometry, caster 20/40-ft/s limits, hydraulic
actuation, existing friction scalars, engine/propeller settings, flight yaw,
Sperry and the approved cruise-drag trial remain unchanged.
No automatic brake, rudder or yaw assistance is added. GROUND CHECKS FIRST:
pilot-operated brake-free turns both directions, normal braking and locked
straight tracking must be satisfactory before further flight validation.
This initial contact correction did not resolve the pilot's taxi concern.
The approved one-setting comparison lowered the lateral/steering threshold
from 10 to 1.5 ft/s; it did not resolve the pilot's differential-power
steering concern. After the trial, the threshold was restored to 10 ft/s with
MSFS closed. No other contact setting changed. The comparison was experimental,
not a proven fix or DC-3-specific value. Ground turns, braking and locked
straight tracking remain the flight gate; crosswind/takeoff/landing handling
may also be affected.
The pilot subsequently supplied a DevMode Ground screenshot: all three wheel
contacts were on ground, with displayed forces 21,221 lb tailwheel and
89,561/93,121 lb mains (203,903 lb total), and maximum compression
0.21/1.76/1.76 ft. This single frame lacks motion/loading context and is not a
calibrated diagnosis, but the pilot approved reverting the eight native
overrides together. The rollback flight_model.cfg
omit allow_stopped_steering, enable_high_accuracy_integration and the six
ground_new_contact_model_* values, preserving point.0=180, caster friction
0.2/1 and all other contact, engine, brake, hydraulic and flight-yaw settings.
The pilot reported unchanged handling after the rollback.
Approved follow-up candidate: restore the same contact bundle but reduce
rolling stickiness from 0.5 to 0.2 to target rolling sideways friction.
The value is a simulator assumption, not a verified fix. The earlier high
wheel-force screenshot remains unexplained. Ground turning, braking and
locked tracking remain unvalidated; crosswind and takeoff/landing behavior
may change. Flight remains on hold pending satisfactory ground handling.
The pilot approved a separate main-wheel lateral-friction candidate:
ground_high_speed_otherwheel_static_friction_scalar 1.0 -> 0.5. The SDK
describes this as a high-speed lateral-friction scalar, so its effect at
taxi speed is not established. Reduced main-wheel grip may adversely affect
crosswind, takeoff and landing stability. This is not a validated fix.
Rollback restores the scalar to 1.0; the other contact and aircraft settings
are unchanged. Flight remains on hold for ground-handling validation.
After the pilot reported only a minor turn and worse handling, the pilot approved
removing the unaccepted contact bundle and restoring main-wheel friction to 1.0.
This returns the flight model to the pre-contact-trial configuration, not a
proven steering fix. The earlier test of that configuration did not improve
the pilot's assessment. Braking and tail lift remain unresolved; flight is on
hold until ground handling is satisfactory.
https://devsupport.flightsimulator.com/t/new-ground-physics-handling-issues/8800
SDK basis:
https://docs.flightsimulator.com/msfs2024/retail/samples-tutorials/tutorials/tuning-the-flight-model/wheels-and-contact-points/
Read-MsfsTelemetry.ps1 -TaxiDetail adds read-only speed, heading, individual
brakes, tailwheel lock/angle, weight, wind, carb-heat position, body velocity
and yaw rate, wheel RPM, and contact-point ground/skid indications to the usual
engine/Sperry readings. These indications are not wheel contact-force
measurements, and their behavior during turns remains to be validated.
For example:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1 -TaxiDetail -Samples 120 -IntervalMilliseconds 500
PROP THRUST is deliberately not used as a modern-prop force measurement here;
its applicability depends on prop_mod_version, which is not explicitly set.
Build-MaintenancePackage.ps1 registers both owned native configurations in
layout.json. Build-HydraulicTestPackage.cjs prefers the source package's owned
flight model, preserving these settings; its external flight-model argument
is a fallback for older source packages that do not include that file.

Classic Sperry independent-servo candidate (2026-11-28):
Rudder/course and aileron/bank command knobs now explicitly share the elevator
knob's rotation icon and locked horizontal-drag hover cues.
The rotary hover cursors also reference their generated rotation animations,
not the original two-position push/pull tracks. Those obsolete tracks remain
pinned at zero separately; course/bank values, travel and limits are unchanged.
The full-circle rudder/course animation is explicitly wrapped, with the SDK's
unbounded cursor limits (-1/-1); it must not be treated as a finite knob with
coincident end stops. Recheck its hover arrow in the cockpit.
The bank follow-up's native paired top marker uses its local Z rotation axis.
The earlier local Y axis ran along the marker's radius and left its position
effectively unchanged; the corrected axis moves it around the dial face.
The live startup
status-9 failure was traced to Promise.allSettled being unavailable in MSFS's
Coherent instrument runtime. Input registration now uses compatible Promise.all
with per-request rejection collection, still waiting for every setup request
before restoring keys on failure. Recheck controller startup and follow-up
displays after reloading; the hover correction alone did not fix this failure.
LovisSperry.js drives separate rudder, aileron and elevator control inputs,
with mechanical-follow-up feedback and three independent speed valves.
It does not enable native AP master, heading, bank, pitch or altitude modes.
The blue pedestal engine pump selector is the normal engagement/bypass
control: moving forward to GYRO PILOT engages; moving aft releases all
three axes without commanding them to center. Normally leave the red OFF/ON
AUTOMATIC PILOT isolation control ON and the panel AP valve open. Either
isolation control can shut off supply and release the AP, but restoring it
does not engage while the blue lever remains forward. The extra Sperry
panel-master switch is hidden/inert. Loading with the blue lever forward
does not engage. Recycle aft/forward after an override or rejected engagement.
The ON light follows actual custom engagement, not isolation-switch position.
Forward selection queues engagement until the model's blue-lever animation
reaches its full-forward frame. During travel there is no servo ownership.
Aft selection releases immediately, without waiting for the return animation.
AP oil pressure is modeled separately and can remain indicated with the
lever aft; it is not proof of servo engagement. Isolation, disconnect or deliberate pilot input cancels
a pending engagement; startup with blue already forward still cannot engage.
The Classic selector retains the native hub sequence and lever travel rate,
but publishes the exact animation frame for the controller instead of using
an additional hidden animation lag. Retrofit retains its original selector.
Read-only diagnostics are under Avionics/AP > Sperry, with blue command and
travel, isolation states, readiness, engagement, supplies and separate servos.
Native AP activation or auto-rudder assistance releases custom ownership.
Retrofit/KAP140 retain their existing controller; input interception is
removed when leaving Classic.

Rudder/course drives heading error through the rudder servo; aileron/bank
independently commands up to +/-30 degrees; elevator/pitch commands up to
+/-20 degrees. These automatic attitude bounds come from printed page 54
of Sperry instruction 15-728C, September 1944. There is no altitude hold,
auto-trim, turn coordination or airspeed/stall protection. Trim manually
before engagement. Do not substitute this candidate for a validated AP.
Pilot-approved rudder cap removal (2026-12-02 UTC): the additional +/-5-degree
heading-error clip and approximately41.7% rudder target cap are removed.
They were unverified simulator assumptions, not documented real Sperry limits.
Rudder again uses the normal feedback/yaw-damping loop and available hydraulic
authority, with native control stops. Speed valves still limit piston rate;
closed valves hold. Selected references, follow-ups, override and release
behavior are retained. No automatic bank coupling, course capture or trim
is added: the pilot selects both course and bank for larger turns.
The manufacturer instructions, printed page 52 / PDF 8, call for slow,
smooth rudder-knob movement and bank input for large turns. Do not demand a
large turn through the course knob alone; without bank the aileron servo
continues trying to hold wings level. Removing the added cap does not certify
servo calibration or validate large turns for unattended use.
The separate5-degree rudder-card alignment check before engagement remains;
it is not the removed in-flight heading-error/authority limiter.
All24 focused Sperry regressions passed offline; flight behavior is not yet
validated. Complete the native-contact ground gate before any flight checks.
The reported trim-associated disconnect remains unisolated; no speculative
change to trim interception/disconnect behavior is included.

Airframe review (2026-12-02 UTC): see LoVis DC-3 Airframe Reference Review.txt.
Primary geometry and fixed-plus-moving tail areas match the selected DC-3/
C-47B references closely. CG/MAC mapping, weight/equipment applicability,
drag calibration, control elasticity and inertia are not fully validated.
No broad airframe/aerodynamic retune is included in these corrections.

Synchronize the DG with the compass only while caged and disengaged, then
uncage; uncaging retains the displayed reference, not an automatic magnetic
resynchronization. Align the rudder cards and the aileron/elevator follow-up
indices before moving the blue lever forward. Engagement does not capture
new references. The simulator guards allow 5 degrees between rudder cards,
2 degrees aileron-index displacement and 2 degrees elevator-index error;
these tolerances are assumptions, not original mechanical interlocks.

The three integrated under-panel speed valves accept wheel/click changes,
0-6, with default 3. Each changes only its servo rate; 0 closes that valve
and retains the current input, rather than disconnecting the other axes.
The pilot's historical panel photograph supports the integrated layout and
SENSITIVITY INCREASE markings; these are retained, not replaced by a separate
SERVO SPEED box. Reconstructed knurled rims and numbered faces rotate at the
original three mounting positions. Numerals are near the outer rim so they
clear the panel lip, with their tops pointing inward to read upright from
the pilot's view of the horizontal face at every setting. The added stationary
knob pointers are hidden; use
the existing printed panel arrows as references. The
photographed six marking supersedes the initial provisional 0-5 limit.
The 0-6 endpoints and 300-degree usable travel remain simulator assumptions,
not a verified valve-stop/turns calibration. The manual describes servo-speed
valves, not a calibrated 0-6 pressure/force selector; fully closing a valve
locks that servo rather than merely giving gentle corrections. EFB engine diagnostics show each
setting, measured input and follow-up index. Rudder and aileron controls,
the aileron follow-up and all three speed valves have generated rotary curves.
In-cockpit visibility, rotation directions and tooltip rendering still require
pilot validation after installation.

The first cockpit visual check exposed reversed faces on the generated
valve geometry, fixed indices and master-switch blank. The optimized native
MSFS model uses clockwise triangle indices, unlike standard glTF. The
builder now matches that native convention, and the regression compares
generated faces against an original Sperry mesh. Cockpit reinspection is
still required; offline geometry checks are not proof of visual completion.

Classic-only artwork removes ALT/HOLD while retaining genuine cage and
attitude-adjustment controls. Although native panel triangles span the former
master-switch position, hiding every overlay left a dark opening in the cockpit.
The obsolete switch and bezel remain hidden; a smaller 16 mm painted plug now
covers the opening, replacing the conspicuous 38 mm disk. Its face stands only
0.4 mm above the panel and samples nearby panel paint. Reinspect it in MSFS;
geometry checks alone do not establish the rendered appearance.
The original Sperry texture is not overridden globally:
the Classic PaxLeftDoor
model references LOVIS_SPERRY_ALB and LOVIS_SPERRY_VALVE_ALB. Retrofit model,
controller and textures are unchanged. The repaired native RGBA16 UNORM KTX2
retains its header/metadata, original alpha, 12 mip levels and every pixel
outside the two paint repairs and their affected mip footprints. Neighboring
paint is color-matched and feathered; the original source file is untouched.
The original Sperry material has no emissive texture, and its normal/COMP
maps have no ALT/HOLD lettering relief to remove. Those maps are retained.
To regenerate artwork with Node: node tools\Build-SperryArtwork.cjs
"<original-sperry-alb.png.ktx2>". The ordinary maintenance build regenerates
geometry/animations and registers the already generated textures in layout.

DG caging while engaged freezes its reference without releasing the servos.
Rudder offset therefore continues to command a turn. Removing the bank
command alone does not remove that offset. Follow the manual's deliberate
rudder/bank rollout and uncaging sequence only AFTER ordinary holding and
disconnection are validated. Bank/climb caging locks its displayed references
at zero but leaves follow-up servos operating; do not use it as a disconnect
or test it in flight in this initial validation.

Oil and vacuum indications use the controller's separate supply estimates.
With the red AP isolation ON, the panel AP valve open and reservoir above
30%, left engine RPM 600-1000 ramps the AP oil indication from zero to a
approximately 120 PSI; the right engine alone cannot supply modeled AP oil.
Pressure depends on those isolation controls and left RPM, not blue lever
position or servo engagement. Closing either isolation control removes oil.
Per pilot request, this pressure behavior is a simulator approximation: the
cockpit placard assigns the left engine to GYRO PILOT in the selector's
forward position and both pumps to the hydraulic system in TAKE-OFF. The
C-47 flight manual printed page 4 describes a different selector arrangement
(right pump to autopilot aft, left forward). The precise aft-position gauge
plumbing of this simulated aircraft remains unverified; do not mistake the
user-selected indication for verified military plumbing. Vacuum retains its
existing higher-of-both-engine RPM estimate.
The generic
manual specifies aircraft-manufacturer oil pressure, not a confirmed DC-3
75-PSI calibration. Engagement requires >=60 PSI; zero oil releases ownership.
Vacuum is native suction minus 0.9 inHg, limited by idle RPM (1.5 at 500,
2.5 at 800, 3.75 at 1000, 4 at 1400) and capped at 5. Printed pages 46/60
give 3.75-5 inHg normal vacuum; the earlier pilot green-arc estimate was
approximate. Neither hydraulic bypass nor electrical power governs vacuum.
No native electrical AP circuit is required by the custom servos.

Numerical assumptions requiring flight calibration: feedback gearing is
12/20/10 equivalent degrees at full rudder/aileron/elevator input; rate damping
uses 0.12/0.08/0.12 normalized input / (deg/sec); pick-off
gain is 2/sec, maximum stroke rate 0.6 full-scale units/sec at dial 6
(0.3 at dial 3, 0.5 at dial 5). Extending the rate curve to six preserves
the existing 0-5 response calibration; these are not measured hydraulic
rates. Oil/75 bounds available authority. Feedback uses native
control INPUTS in position 16k units, not calibrated piston stroke or actual
surface deflection. Gyro spin is a first-order approximation: 10s spin-up,
25s coast-down, >=90% for engagement, release below 50%. This is not the
manual's 1-2 minute oil-pump priming allowance, nor a complete drift/toppling
model. Ground warm-up at normal vacuum takes approximately 24 seconds.

The input bridge passes ordinary pilot keys unchanged when disengaged.
While engaged it suppresses stationary axis noise; >=30% of one-direction
full-scale travel from the engagement hardware position, incremental controls or the AP
disconnect release ownership. A hardware AP toggle disconnects the custom
pilot without turning native AP on underneath. This is a joystick-compatible
override approximation, not force feedback. The pilot selected 30% after
trials at 4% and 20%; the revised threshold is provisional and awaits live
ground validation. The same threshold cancels
pending forward engagement; lever aft or isolation closure still releases
immediately. Validate every installed device's
input path on the ground; gyro-input/MSFS assistance and other intercepting
add-ons can conflict. Missing/malformed axis data fences the controller,
and setup/teardown restore native key handling before removing the listener.
Pause prevents servo advancement; a clock gap over 0.5s releases ownership.
Pre-test safeguards also reject malformed/out-of-range 32-bit key packets,
fence synchronous input-forwarding failures and clear input readiness on
controller error. A lingering callback is disabled before listener removal
so an unsubscribe error cannot duplicate a native key toggle. Model rebuilds
reject duplicate or competing rotary channels, including already-owned ones.
The earlier visual deferral was superseded by the completed integrated
speed-valve geometry; its appearance and wheel/click operation await pilot checks.

Offline checks include independent speed/closed-valve behavior, bounded
surface events, caged turns, overrides, input cleanup, a simple dynamic
surrogate and idempotent model generation. They do NOT establish stability
in the actual DC-3 flight model, force override or visual calibration.
Live testing remains paused. Use the staged pilot-only sequence in the flight
protocol before flight engagement. No new wear, faults or saved maintenance
records are introduced.

Installed LoVis tailwheel override (2026-11-28): in flight_model.cfg,
[CONTACT_POINTS] point.0 uses 180 rather than 85 for its eighth value, as
requested by the pilot to address tailwheel steering. All other contact-point
values are unchanged. On 2026-11-28 the pilot confirmed unlocked turning and
locked straight tracking both worked during taxi. This file exists
in the installed LoVis package and is now tracked in this repository; preserve
the override when replacing that installed file. The Duckworks dependency was
not modified.
Classic passenger radio-altimeter correction (2026-11-28, deployed):
the LOD00 RadAltNeedle was targeted by both the radio-altimeter animation and
the copilot barometric 1,000-ft needle animation. The unintended barometric
channel is removed; the copilot needle, radio height calculation, SET pointer
and warning behavior are preserved. This addresses an observed altimeter-key
interaction. With MSFS closed, the corrected model and only its installed
layout entry were deployed and hash-verified; other layout-listed payloads
and the 180 tailwheel override were preserved. Visual altitude-scale and
barometric-input independence checks remain pending.
2026-12-04 follow-up: the correction was originally applied only to the
Classic passenger LOD00. The build now removes the same competing radio-needle
channel from all seven local Classic and Retrofit cockpit LOD00 models while
retaining their copilot barometric needles. Visual checks are still required;
this does not resolve a zero native second-altimeter reading.

CURRENT ELECTRICAL SOURCE STATUS - V2 MIGRATION CANDIDATE
The repository systems.cfg has been migrated to MSFS 2024 modular electrical
Version 2. The six-bus layout and circuit indices 1-56 are preserved. Native
v2 consumers and its lead-acid battery model own electrical loads and native
bus sag; the earlier v1 generator-load sharing calculation is not part of
this source candidate. Classic and
Retrofit share this native network. The synchronization candidate for both
restores each livery's saved SHIP charge using writable ELECTRICAL BATTERY
LEVEL:1 in percent, verifies LEVEL and estimated-capacity readback before
Ready=2, then displays and persists native charge without separately
integrating current. Guarded battery service updates native charge. On the first
Retrofit load with this candidate, its own previously saved approximate reserve
becomes the native SHIP charge; the separate livery/variant record is retained.
The Retrofit changes are installed but live testing is deferred. Solver
Major=2/Minor=0 and the voltmeter animation length and lag are unchanged.

Classic and Retrofit SHIP starter-sag candidate: the modeled voltage used by the voltmeter,
brightness and selected LoVis-dependent systems adds a bounded, proportional
correction to native bus voltage while SHIP is discharging and neither CART
nor a generator is supplying the bus. Energizer and mesh circuit currents use
separately assumed correction factors, calibrated to about 2-3 V total
energizer sag and an additional 1-2 V mesh sag near full charge. While native
cranking replaces the auxiliary loads, native starter current scales the
correction. This is a simulator approximation, not measured battery resistance
or an aircraft specification. The native bus, charge, current, and >22 V
starter interlock remain unchanged; consequently native and displayed voltage
can differ during starting. CART is unchanged. Live verification
is partial: on 2026-11-25 an authorized SHIP-only right-starter test at about
90% charge measured modeled voltage of 24.849 V at rest, 22.452 V on energize,
21.153 V with mesh before cranking, and a 21.016 V minimum during native
cranking. The user saw sag in each phase. Native voltage at the cranking
minimum was 24.312 V. Ignition and magnetos remained off; the native starter
engaged and current-scaled voltage recovered as its current fell. Both engines,
starters and power sources were off afterward, with native and LoVis charge
matching at 89.78%. This verifies one Classic SHIP case, not gauge calibration,
source transfer or Retrofit behavior.

Classic and Retrofit hybrid ammeters (2026-11-28, user-approved simulator
approximation; offline validated, live check pending). This replaces the
installed generator-only display, deliberately departing from historical
shunt wiring rather than claiming the original meters worked this way.
When SHIP is connected and supplies current, both needles show the same full
bank discharge as a negative value. Two readings of -30 A mean 30 A total,
not 60 A; they must not be added. Battery discharge takes precedence even if
a generator is producing part of the aircraft's demand.
Otherwise left GAUGE_ndl_ampsB reads positive LH generator output and right
GAUGE_ndl_ampsA reads positive RH generator output, including loads and charging.
Each generator still requires master/switch ON, positive RPM and source voltage,
a connected line, no LoVis trip/failure and, with the owner ready, its existing
cut-in latch. An unavailable generator then reads zero. If one generator is
off and the other is below cut-in, a connected discharging SHIP bank makes both
needles negative. If the remaining generator covers demand, its needle is
positive and the unavailable side is zero.
The continuous display range is -80 to +80 A, saturating at either end.
Positive native Main_Battery load is the existing SHIP discharge input;
the needles invert its sign. Zero or negative battery load selects the
generator-output display. This also works when the owner stops, without using
stale owner-current fields. Battery master OFF prevents a stale battery-load
reading from producing a negative indication. Native reverse-generator current
is not separately displayed in this intentional hybrid mapping.
Full batteries do not imply zero positive readings: generator output still
supplies aircraft loads. Independent animation lag is removed so mode changes
cannot temporarily leave one needle positive and the other negative due to
different starting positions. No electrical loads, charging, saved records,
protection, cut-in thresholds or source controls are changed. EFB diagnostics
retain separate native source readings and explain the hybrid convention.
Numeric accuracy and cockpit appearance require live validation; Retrofit
has not been live-tested. Each animation retains one LoVis writer.

Reference check (2026-11-28): Canadian Pacific DC-3 Flight Manual, electrical
system pages 3-3 and 3-5 (PDF pages 11-12), identifies generator-load meters
and places each ammeter shunt in its generator line above the reverse-current
relay. The battery/ground-power feeds and nacelle loads are separate branches.
With the generator cutouts open, battery discharge does not pass through these
shunts. Negative generator current can precede reverse-current cutout; it is
not a steady battery-discharge indication. This verifies that documented DC-3
installation, not the precise shunt installation of every simulated livery.
The original Douglas DC3-277B handbook for American Airlines, printed page
126 (PDF page 181), independently describes each generator's positive lead
running to its ammeter shunt and main line switch/fuse. A signed-generator-only
follow-up was prepared from these references but superseded before installation
by the user-selected hybrid display above. No reverse-current behavior or new
cutout thresholds are modeled.

Military reference check: Douglas C47B Maintenance Manual, 24-volt C-47A/
C-47B electrical section, printed pages 442, 445 and 446A (PDF pages 530,
533 and 535). Page 442 describes the two generator circuits and reverse-
current protection. Page 445 compares the two ammeter generator-current
readings under electrical load to check load sharing, not battery equilibrium.
Page 446A calls for a center-reading ammeter when slowing the generator:
positive output decreases to zero, becomes reverse current, then returns to
zero after relay cutout; that test specifies -8 to -20 A before release.
Figure 472 sheet 2, printed 466 (PDF 562), explicitly labels the C-47A's
ammeter shunts as item 7, between each reverse-current relay and its firewall
bus connection. Sheet 1, printed 465 (PDF 561), shows the battery/cart feeds
separately. These generator shunts cannot measure ordinary battery discharge
after their generator cutouts open. The C-47B-specific generator diagram,
sheet 8B, printed 472B (PDF 570), also shows separate meter connections to
the respective generator relay circuits.
These are military reference values, not new LoVis cutout settings. This
supports signed generator-current indication but does not certify the exact
factory instrument range or shunt configuration of the MSFS cockpit. The
general battery-shunt explanation (positive charging, zero equilibrium,
negative discharge) applies to a different shunt location and cannot be
inferred from a center-zero scale alone.

Historical mirrored-battery-current checks (superseded): both needles moved
negative on SHIP, near -50 A with both landing lights on, and returned to zero
with SHIP off. After a CART start, GEN 2 and SHIP produced a modeled battery
charge near 4.57 A and both needles moved slightly positive; GEN 2 OFF moved
both negative. Those observations do not validate independent generator load
indications. Native and LoVis charge matched near 93.98% at shutdown.

An additional user-approved SHIP starter characterization at about 94% charge
measured 24.934 V before loading, 24.509 V minimum during energizing and
24.406 V minimum with native cranking active. Peak cranking current was
381.58 A at a different instant. The user saw no voltmeter movement; these
measurements show that the unchanged model does not reach the proposed
2-3 V energizer or 3-4 V combined sag targets. Ignition and magnetos stayed
off; both engines and sources were off afterward, with charge near 92.92%.

Native charge synchronization evidence (2026-11-24):
One approved SimConnect write restored native SHIP charge from about 95.49%
to the existing saved 51.88177%, with sources and engines off. Both native
LEVEL and estimated capacity matched; the saved record was not changed.
SHIP-only voltage then measured about 23.66 V. During a subsequent cold-
cylinder right-start trace near 49.88% native charge, voltage fell from
23.516 V to 20.118 V with the starter active (about 3.40 V sag); the overall
minimum was 20.061 V just after release. Peak current was 275.42 A, not
simultaneous with minimum voltage. The user reported two tries; native
starter-active intervals are not a count of pilot attempts. The successful
running state was confirmed after recording ended. This was not a verified
battery/oil cold soak. Steady-state voltmeter indication matched the
debugger near 23 V. On 2026-11-25 the user confirmed that the needle rose
and returned to zero when SHIP was switched on and off with engines
stopped; that earlier test did not verify visible travel during starter sag.
Live Classic synchronization (2026-11-25): Eastern N18124 loaded with Ready=2
and native LEVEL, estimated capacity and LoVis charge all at 36.35284%.
With SHIP alone, charge fell from 36.26439% to 36.16208% over 15 seconds,
LoVis followed within 0.0012 percentage points, bus voltage was about 23.13 V
and battery current about 21.26 A. SHIP off stabilized all charge readings at
36.03499%; after End Flight and reloading the same Classic, all three read
36.03498% with Ready=2. User-approved line service then brought native and
LoVis charge to 100%, both oil tanks to 29 gallons and hydraulics to 100%.
A second reload retained those values with Ready=2 and stop reason 0.
The earlier approximately 48% reading was taken during the previous session;
the time and cause of the subsequent decrease to 36.35% were not established.
These checks do not certify every livery, zero-charge behavior live, or
Retrofit. Earlier separate-reserve observations below are historical, not a
description of this Classic synchronization candidate.

Retrofit electrical parity candidate (installed, not yet live-tested): the Classic source and
distribution logic, native SHIP charge synchronization, ammeter and voltmeter
indications, starter sag, cockpit dimming, generator cut-in/drop-out and
low-voltage circuit isolation are also applied to Retrofit. The existing
Retrofit record is not rewritten by the build. Its saved reserve will be used
to initialize native SHIP charge on admission, after which native charge is
tracked. This transition and all Retrofit behavior require later simulator
verification. Installation was performed with the simulator closed.

Classic V2 normal generator checks on 2026-11-25 verified each generator
alone and both together, transfer to/from SHIP, RPM-related disconnect and
reconnection, charging, and pitot, landing-light and avionics loads.
At about 1,240-1,267 RPM each generator supplied 28 V; combined load
readings were balanced, and the cockpit ammeters and EFB responded.
Avionics stayed powered on SHIP backup and with SHIP off on generators.
The electrical test protocol records the measurements and limitations.
These observations do not certify generator ratings, protection faults,
low-charge cutoffs, the voltmeter's transient needle motion or Retrofit.

On SHIP alone near 97-98% charge, both landing lights raised battery
discharge from about 23.0 A to 49.9 A. The bus fell from about 25.03 V to
24.91 V and recovered to about 25.01 V when the lights were switched off.
The user saw no needle movement on switch-on; the approximately 0.1 V change
was small relative to the 30 V gauge range. This does not establish the
needle's response to the larger previously measured starter sag.
An approved temporary 55% charge comparison showed about 0.61 V recovery
when the landing lights were switched off, versus about 0.10 V near full;
charge fell between readings, so these are approximate comparisons.
With ignition and magnetos off, a subsequent SHIP starter test captured
23.698 V before cranking and a 20.829 V active minimum, with LoVis input
20.873 V. The user reported no needle movement during cranking. The
recorder stopped after the attempt because a concurrent analysis read
locked its output; the captured trace is not a complete uninterrupted run.
The approved 96.9094% charge was restored. The user then saw the needle move
from about 30 to 25 V during a sustained CART-to-SHIP change (native
29.620 to approximately 25.001 V); the subsequent SHIP load reduced charge
to 96.5100% before power-off. A frozen gauge is not established, nor is the
reason for its unobserved short-transient movement.
A subsequent approved close-up repeat did not produce actual cranking:
the right energizer counter peaked at 62, below the bridge's >70 threshold,
and telemetry showed no starter activity or significant load change. The
user reported
the needle barely moved, but this repeat does not measure cranking response.
The charge was restored to the pre-repeat 96.5100% with native and LoVis
readbacks verified. A second approved repeat also did not crank: the counter
peaked at 60. Telemetry and the Duckworks code show that it advances only
while both energizer and mesh are held; the test instructions incorrectly
emphasized energizer-only time. The charge was restored and verified again.
A further approved repeat did crank: energize-only and both switches before
starter activation stayed near 23.76 V and 21.84 A. Starter-active appeared
about 7.1 seconds after mesh selection, and the sampled voltage fell from
23.758 V before activation to a 21.214 V minimum. Peak sampled current was
275.8 A at a different instant. The user saw no immediate drop on energize
or mesh, but did see a later drop. There was no combustion; SHIP charge was
restored and verified at 96.5100%. Energizer and mesh electrical loads are
not separately characterized or modeled by this test.

The candidate uses provisional 100 A generator ratings, 400 A external-power
capacity and starter demand tapering from 300 A initial inrush to 175 A while
cranking. These are modeling assumptions, not verified aircraft ratings; the
starter curve does not independently model the Duckworks energizer phase.
The workspace also contains an experimental, separate auxiliary-load candidate:
at 28 V, 200 A for one second of energizer inrush, 90 A thereafter, and 20 A
for mesh. These current values and timing are assumptions, not documented
DC-3 starter ratings. Resistance-based current varies with actual bus voltage.
The auxiliary loads stop for the selected engine when its native starter is
active to avoid double-counting the existing native starter curve. An isolated
low-current V2 bench confirmed dynamic global-variable binding and an off-state
near 0.00000003 A per consumer at about 25.4 V. The bench's exterior-model
update stopped in cockpit view; a read-only check on Eastern N18124 Classic
showed an existing cockpit update continuing in cockpit and external views.
On its first update the new controller clears stale load commands and waits
for both selectors to be neutral before arming.

Live Classic results (2026-11-25): on CART at 29.62 V, right energize alone
drew about 212 A initially and 95 A thereafter; right mesh alone drew 21 A.
Both returned essentially to zero after release. Both left and right combined
controls engaged the native starter; sampled auxiliary load was zero during
native starter activity. One normal right-engine CART start ran successfully.
In an approved SHIP-only test near 96% charge, right energize alone measured
about 178 A inrush, then 79 A spin-up. Bus voltage fell from 24.990 V to a
sampled 24.564 V minimum during energizing; the user saw no needle movement.
Right mesh alone drew about 17.8 A and voltage fell from 24.974 to 24.900 V;
again the user saw no needle movement. Neither SHIP test cranked. SHIP and
CART were turned off afterward; native and saved charge matched at 95.269%.
The values are sampled simulator results, not measured historical ratings.
Retrofit and partially discharged SHIP starts remain unverified. The existing
starter bridge still requires more than 22 V; added loads could prevent a
partially discharged SHIP start. CART remains the normal starting source.
Selected component voltage floors are 15.5 V for starter loads, 14.5 V for
boost pumps, 18.5 V for radio/avionics and 6 V for lights. They remain subject
to aircraft testing.

The previous v2 package was loaded in Eastern N18124 Classic, parked with SHIP
on and CART, external power, generators and engines off. Native buses read
25.078 V and SHIP battery load was about 23.054 A, but the cockpit LoVis
voltmeter and LoVis electrical sample/current outputs stayed at zero while the
owner remained Ready=2 and its callback time advanced. The issue was named v2
component identifiers being passed as strings. The source now resolves them
through numeric indexes derived from systems.cfg in the cockpit owner, EFB,
native generator preflight and telemetry reader.

The correction is rebuilt and offline-validated: 117 owner, 29 EFB diagnostics
and 62 engine-integration tests pass, along with the telemetry mapping test.
The indexed-read correction is deployed and live-verified in Eastern N18124
Classic. Parked with SHIP on and other sources off, owner readiness was 2/0;
native and LoVis bus voltage matched at 25.076 V, and native/LoVis battery
current matched at about 23.05 A. The user confirmed the cockpit voltmeter
showed about 25 V, and the EFB showed 25.06 V for both bus readings. Avionics
ON raised battery current to 29.254 A at 25.019 V; NAV lights ON raised it to
25.079 A at 25.012 V, with both NAV circuits powered. Both returned to the
battery-only range when switched off. CART-only held the SHIP reserve while
reporting 29.620 V bus and 27.230 A on native CART battery load; retain this as
a measured observation, not a validated target.

A normal engine-start attempt did not crank. The live v2 bus read 24.846 V
while the legacy `ELECTRICAL MAIN BUS VOLTAGE` used by the Duckworks starter
logic read 0 V. The first, parameterized v2 starter bridge was rolled back
after the aircraft remained on the loading screen; the exact cause is
unconfirmed. A simpler static bridge is now installed in Classic and Retrofit.
Both variants pass the 62 engine-integration tests, including strict RPN
parsing. All 39 installed layout entries validate and both installed-only
probe modules remain.

With the bridge installed, Eastern N18124 Classic loaded successfully. A
SHIP-only baseline read about 25.079 V on both buses and 23.055 A native SHIP
load; the LoVis reserve was not reset. A subsequent SHIP trace did not capture
starter-selector changes, starter activity or RPM, so it does not establish a
SHIP start result. Under CART, the right-engine trace did capture starter
activity and engine speed up to 1,085 RPM on a 29.620 V bus, but combustion
remained off. The LoVis reserve was 61.54% and native battery capacity was
94.11%; neither was reset. Missing aircraft audio is not used as evidence.

The Engine Start Mod was temporarily disabled for a controlled comparison,
then restored; its Community link is active again. The same CART-powered crank
was observed with and without the mod: starter active, engine speed peaking at
about 1,085-1,094 RPM, and no combustion. With the mod disabled, a SHIP-powered
trace also recorded starter activity, engine speed up to 1,090 RPM, bus voltage
down to 24.453 V and native battery load up to 293.97 A. Combustion remained
off. This verifies cranking on the V2 SHIP bus, but does not establish why the
engine failed to fire. The user observed low fuel pressure; the trace did not
measure fuel pressure. Starter and power sources were returned off, and no
reserve reset was done. The energizer phase still has no separate modeled
electrical consumer.

V2 ENERGIZER / MESH SOUND COMPATIBILITY
A CART-only check on 2026-11-24 read 29.620 V on the V2 main bus, but zero
from the legacy main-bus voltage in both volts and boolean units. The inherited
energizer and mesh sound conditions require that legacy value to be at least
21, so their power gates fail despite the powered V2 bus.
The earlier shared-aircraft override was tested in Eastern N18124 Classic:
the user confirmed right mesh sound, while energizer audio was tentative and
left-side audio was not tested. After the standalone split the original sound
path restored general sounds but not energizer or mesh.

The current candidate restores a sound-only douglas-dc3 overlay, allowing
LoVis DC-3 and C-47 to use the existing default Wwise bank without copying it.
The shared definition is based on Duckworks, with scoped LoVis-only starter
and gear-warning entries and guarded original entries. LoVis starter entries
use ELECTRICAL BUS VOLTAGE, VOLTS, index 1 (MAIN_DC_BUS), at 21 V. The
shared XML overrides Duckworks' sound definition while LoVis is installed;
the shared definition uses Duckworks' cockpit insulation rather than the
previous LoVis sound XML's setting. No sound bank or third-party package file
is modified. On 2026-12-04 the pilot confirmed both energizer and mesh sounds
on each side in the imported Pennsylvania Central Classic with CART, and
reported original Duckworks sounds behaved as before. Other LoVis selections
have not yet been validated.

V2 PRIMING COMPATIBILITY AND PARKED FUEL OBSERVATIONS
In Eastern N18124 Classic, CART/right boost with RIGHT MAIN selected read
29.620 V, 101 gallons selected, and native/Duckworks fuel availability ON.
With mixture cutoff, raw Duckworks pressure was 0 and the user saw about 7.5.
At Duckworks mixture 75.66%, raw pressure and observed needle were both 15.
At Auto-Lean (52.30%), raw pressure was 7 and the observed needle was about 11.
The LoVis animation formula evaluates to 14.5 for the cutoff/Auto-Lean inputs.
These observations strongly support blending of the two existing animation
drivers; they are not measurements of delivered fuel pressure. No gauge
formula, pressure target or animation ownership change is included here.

Duckworks_Ruff_Start still gated primer accumulation on legacy main-bus
voltage >22 V. The live legacy reading was 0 despite 29.620 V on the V2 bus.
Its primer counter feeds native mixture during cold starts. The parked
snapshot had primer count/native mixture 0; native primer was OFF when read,
so that snapshot did not capture or validate a live primer pulse.
LoVis now uses Lovis_Ruff_Start_V2 for both engines and cockpit variants.
It preserves the installed Duckworks rough-start update, changing only the
primer voltage read to ELECTRICAL BUS VOLTAGE:'MAIN_DC_BUS'_n. The >22 V gate,
10 Hz update, temperature rates, primer decay and mixture logic are retained.
Third-party files and the primer switch behavior are unchanged. All 65
engine-integration tests pass; comparison against the installed rough-start
template confirms that only the voltage read changes. The new template parses;
full cockpit parsing encounters an unchanged pre-existing error at line 1710.
Comparison with the installed cockpits verifies only the two bindings changed.

After reload, the parked right primer check on 2026-11-25 UTC increased the
counter from 0 to about 0.94 and native mixture from 0% to about 28%, despite
legacy voltage remaining 0. Native primer was OFF in the post-test readings.
The user then performed one normal CART-powered right-engine start and
reported Engine 2 running. Three snapshots confirmed combustion ON, about
1,135-1,138 RPM, native fuel pressure about 15.27 PSI, native starter OFF and
rough-start flag 0. Engine 1 remained stopped and owner Ready=2.
The subsequent left-engine CART test also succeeded. The user reported the
first attempt occurred before selecting LEFT MAIN, then the engine started
after selecting it. Three snapshots confirmed native selector 19, about
100.91 gallons selected, native fuel availability ON, combustion ON, about
1,082 RPM and native pressure 15.25 PSI. Both engines were running, both
starters OFF, left primer OFF and owner Ready=2.
After normal shutdown, a SHIP-only baseline read about 25.077 V, native
battery capacity 99.84% and separate LoVis reserve 58.88%; neither was reset.
The user then reported restarting both engines. Three post-start snapshots
confirmed both combustion states ON, left speed about 1,060-1,061 RPM, right
about 1,055 RPM, both native pressures about 15.25 PSI and both starters OFF.
SHIP was ON; CART, external power and both generator switches were OFF.
The bus read about 25.045 V and owner Ready=2. No cranking-voltage trace was
captured, so these readings do not establish the minimum starting voltage.
This verifies successful CART starts and SHIP-only warm restarts of both
engines in Classic. The subsequent cold-cylinder SHIP check is recorded below;
fully cold-soaked oil/battery conditions and Retrofit starts remain unverified.

FUEL-PRESSURE ANIMATION OWNERSHIP
The separate gauge correction replaces Duckworks_Fuel_Press_Template calls
with Lovis_Fuel_Press_Update in both cockpit variants. This retains the
installed Duckworks 20 Hz pressure/fuel-availability update verbatim, but
does not instantiate its second needle animation. The existing LoVis gauge
formula, animation length and lag are unchanged and now provide the only
needle driver. Fuel pressure targets, native engine configuration, priming
and startup logic are not changed by this correction.
With selected fuel and a powered boost pump, the existing formula gives
14.5 for cutoff or Auto-Lean raw pressure below 14.5, and 15 when raw pressure
is 15. These are indication targets, not proof of native fuel delivery.
All 67 engine-integration tests pass. Comparison against the installed
Duckworks template verifies that its complete update, frequency and node
binding are unchanged; only the second animation is excluded.
Live verification after reload in Eastern N18124 Classic on 2026-11-25 UTC:
with both main tanks selected, CART and both boost pumps ON, both needles
read 14.5 at cutoff while both raw Duckworks values were 0. At Auto-Lean
(left 47.41%, right 49.07%), both needles stayed at 14.5 while both raw values
became 7, instead of the earlier blended indication of about 11.
With mixtures returned to cutoff and pumps/CART/SHIP/generators OFF, the user
reported both needles at 0. Telemetry confirmed bus 0 V, raw values 0, both
engines/starter/primer states OFF and owner Ready=2. No combustion start was
performed for this gauge check. Retrofit is offline-validated, not live-tested.

CLASSIC SHIP START AT -15 C AMBIENT
On 2026-11-25 UTC, a new Eastern N18124 Classic cold-and-dark flight used the
-15 C weather preset. Actual air/cylinder temperatures settled near -14.8 C,
but native oil leveled near -4.9 C. The proposed within-2-C-of-ambient oil
criterion was not met; the user approved testing with these measured engine
temperatures instead. No engine settings were changed to force cooling.
Battery temperature was not measured, so this is not a verified -15 C
oil/battery soak. On the fresh load, native battery capacity was 100% and
the separate LoVis reserve was 56.70%; neither was manually reset.

SHIP-only baseline before recording was 25.076 V and 23.053 A, with native
capacity 99.81% and separate LoVis reserve 56.50%. A 675-snapshot read-only
trace captured both right-engine attempts with SHIP ON, CART/generators OFF
and Engine 1 stopped throughout. The user reported needing a second attempt
after insufficient primer hold. The first starter interval began with primer
count about 0.21/native mixture 0%; brief combustion followed but did not
persist. The second began with primer count about 0.93/native mixture 17.43%
and led to sustained combustion after starter release.

Pre-first-crank bus voltage was 25.039 V. The minimum with starter active was
24.555 V, with a sequence minimum of 24.541 V just after release: about
0.50 V sag. Peak native SHIP load was 293.78 A. LoVis voltage tracked native
voltage to within 0.034 V throughout; its minimum was 24.541 V. The user saw
no voltmeter movement. This establishes sag in the gauge input, not a direct
measurement of visual needle travel or validated real-aircraft sag magnitude.

The user reported fuel pressure about 19 during the start, consistent with
the existing running boost-ON indication (native pressure plus 3.5). A later
boost-OFF reading confirmed about 1,047 RPM, combustion ON, native/raw pressure
15.244 PSI, primer/starter OFF, rough-start flag 0 and owner Ready=2.
In a subsequent supervised flight, the user again reported about 19 PSI with
the boost pumps on and an 18-PSI green-arc limit. A workspace candidate reduces
the running boost indication increment from 3.5 to 2.5 PSI, leaving engine-off,
boost-off and failure indications unchanged. With boost pumps off in that
flight, raw readings were about 15.55 PSI, making the new indicated target
approximately 18.05 PSI if those inputs are unchanged when boosted. This is an
indication adjustment, not a change to native fuel delivery; it needs live
validation after installation.
After normal shutdown, the user reported the needle at 0; final telemetry
confirmed both engines stopped, SHIP/CART OFF, bus 0 V and owner Ready=2.
Only Classic's right engine was tested in this measured cold-cylinder case.

HISTORICAL V1 ELECTRICAL CANDIDATE NOTES - NOT CURRENT SOURCE
The following v1 documentation and live observations are retained as history,
not evidence that the v2 candidate has been validated. At that time, the SDK's
v1.00 battery definition exposed capacity and a capacity-to-voltage curve,
but the reviewed documentation did not provide charge acceptance or battery
source resistance. An isolated v1 voltage write changed the physical bus and
load but also reset native state of charge; it was not a safe independent
cranking-sag control. See the Electrical System Test Protocol for the
historical live results and their scope.

PRE-V2 CLASSIC PILOT-FACING ELECTRICAL CANDIDATE DETAILS
The voltmeter and existing brightness control use a modeled SHIP-only voltage:
23.6 + 1.8 * SOC - discharge_A * (0.012 + 0.048 * (1 - SOC)^2), clamped
at zero. SOC is the separately saved LoVis reserve in the range 0..1. If a
connected generator, CART or external power supplies the bus, the model uses
the native bus voltage instead. These coefficients are practical assumptions,
not measured DC-3 battery specifications.

The modeled battery current uses native positive discharge. When SHIP is on,
a charging source is selected and native bus voltage exceeds 26 V, modeled
charge acceptance is at most 0.5 + 50 * (1 - SOC) amperes and is capped by
the magnitude of a negative native reading. If native charge current is zero,
the model still permits charging from that source so that a full native battery
does not strand a depleted LoVis reserve. At 100% LoVis reserve charging stops.
The existing owner integrates this same current on advancing frames against
the configured 88.8 Ah SHIP capacity, and persists the existing per-aircraft
reserve; it does not change native SOC or charging.

Each generator ammeter shows its native generator-bus load plus its equal
share of modeled battery charging when generators alone supply the bus.
With CART or external power selected, the unverified charging contribution is
not attributed to either generator. The voltmeter, ammeters and selected oil
annunciators and temperature gauges fall back to native power if the owner
is not ready. These are cockpit approximations, not measured output currents.
These v1 indications are superseded by the v2 source status above.

HISTORICAL V1 FOLLOW-UP INSTALLED WITH MSFS CLOSED
The Classic boost-pressure display and mechanical-pump failure bypass use
the modeled bus voltage when the owner is ready and native voltage otherwise.
Their existing greater-than-18 V condition is unchanged; this does not change
native boost-pump power or establish a real-world cutoff.
The Classic and Retrofit CART selector controllers now require SIM ON GROUND
to connect the cart. In flight they return the selector to OFF and disconnect
battery 2; landing does not automatically reselect it. The original ground
speed and SHIP selector interlocks remain. Offline tests cover these states.
After installation, a parked Classic CART cycle showed 28.5 V on the native
and modeled buses with unchanged SHIP reserve; CART and the bus returned off.
An additional CART-to-SHIP-to-CART cycle showed modeled voltages of
28.5, 24.868 and 28.5 V and returned both sources and the bus off.
With CART off at takeoff, one in-flight attempt to select it at about
1,509 ft AGL was rejected; CART stayed off and the selector remained OFF
after landing. This does not verify automatic disconnect of a cart already
connected at liftoff. External cart appearance and Retrofit still need live
verification.

The candidate was installed with MSFS closed using the installed runtime as
the baseline, preserving unrelated installed behavior and all eight saved
maintenance slots. Focused offline tests passed. A live parked SHIP-only
check matched the modeled voltage and brightness formula and returned SHIP
off. A subsequent CART-only selector cycle showed 28.5 V native and modeled,
brightness 1 and unchanged SHIP reserve; CART and the bus were returned off.
Each boost pump added about 3.81 A in separate SHIP checks, with modeled
voltage matching the measured load; both pumps also ran on CART at 28.5 V.
Avionics power availability followed the master on CART and SHIP, and a
CART-to-SHIP-to-CART transfer showed 28.5, 24.874 and 28.5 modeled volts.
In watchdog-protected landing-light checks, SHIP current rose by 32.624 A
and modeled voltage fell from 24.871 to 24.474 V; CART stayed at 28.5 V
without discharging SHIP. These checks did not verify visual lamp brightness,
screens, radio audio, fuel pressure or low-voltage cutoffs. All tested controls
were returned off.
The first installed Classic low-voltage candidate disconnected boost-pump
and avionics circuits on SHIP power-up. A correction now requires the
maintenance owner to sample SHIP-on and powered-bus state before allowing
the low-voltage controller to trip. The corrected startup was live-checked
parked: SHIP reached about 25.4 V and the pump and avionics connections
remained closed. Both boost pumps then ran individually on SHIP, adding
about 3.81 A each. SHIP and both pump switches were returned off and all
controlled circuit connections were confirmed restored. A separate avionics
check confirmed the master switched avionics availability on and off while
all ten associated avionics/radio circuit connections remained closed.
In a later parked CART-only check, the bus held 28.5 V and avionics
availability followed the master; the user confirmed the radio displays were
powered and readable. Receive audio and navigation performance were not
tested because no usable frequency was available in the loaded scenery. Per
user direction, radio/nav function is assumed for the current baseline, not
independently verified. These load checks do not verify the assumed
low-voltage thresholds or airborne operation.

On November 24, a manually operated right-engine start was captured with
CART selected. The starter released and returned to neutral after about
10.9 seconds; the engine reached about 1,089 RPM. The CART bus stayed at
28.5 V, so this did not measure SHIP cranking sag or battery starter load.
CART is the standard source for normal starts; SHIP-powered starts are a
separate electrical-characterization test.
Both generators were observed online together near 1,201-1,203 RPM at 28 V.
GEN 1 was also observed online by itself above 1,200 RPM and disconnected
below 1,150 RPM; GEN 2 was observed online by itself at 1,184 RPM. Sampled
native battery current reached about -103 A with both generators and about
-31 A with one; these are not calibrated output or charge-acceptance values.
See the Electrical System Test Protocol for traces and limitations. A
separate SHIP-powered start sampled 25.34-25.36 V and 357.36 A native battery
load; these are not calibrated transients, and this CART start adds no SHIP
load evidence. Generator traces confirm the sampled cut-in/drop-out direction
but do not establish exact RPM thresholds or calibrated output. Low-voltage
cutoffs and broader airborne behavior remain unverified; the focused in-flight
CART selector check is documented above.
A subsequent generator-only SHIP check held 28 V near 1,244 RPM; native
estimated capacity rose from 99.797% to 100% in about 30 seconds with native
battery load near -29.2 A, while LoVis reserve rose 0.172 percentage points
over the sampled minute. After shutdown the native capacity read 99.697% and
remained stable in a 30-second stopped sample. This does not calibrate charge
acceptance, and the change across shutdown is unexplained; no service or
reserve reset was performed.
A right-engine CART start then independently confirmed GEN 2: with CART off,
GEN 2 held 28 V near 1,247 RPM, and pitot heat added about 7 A without
dropping the bus. With SHIP on, native battery current was about -32.8 A and
capacity rose from 99.774% to 100% in about 30 seconds; LoVis reserve rose
0.173 points over the minute. Switching GEN 2 off and lowering its RPM to
about 1,071 each transferred the bus to SHIP at about 25.39 V and 35.4 A
native discharge. Raising RPM to about 1,264 restored GEN 2, 28 V and
charging. The final stopped preflight passed; reserve was 82.166% and native
capacity 99.818%, stable for 30 seconds. These are simulator samples, not
calibrated ratings or exact RPM thresholds; no fault, service or reset was
used.

A subsequent normal flight check kept both generators Online and the bus at
28 V with CART off and SHIP on. During a roughly 60-second shallow-climb/
cruise sample near 1,975-2,060 ft and 137-140 mph, pitot heat, NAV and beacon
were on and landing lights were off. Native battery current read -149.91 A
while native capacity showed 100%; LoVis reserve rose from 83.636% to 83.799%.
This confirms bus stability in the sampled airborne condition, not calibrated
charge acceptance or a level-cruise result. The final stopped preflight passed
with all sources off and bus at 0 V; reserve was 83.064% and native capacity
98.345%. No fault, service or reset was issued. Postflight hydraulic fluid
read 70.34% versus 88.405% before the flight, and engine 1 fault bits read 2;
neither maintenance-state change was diagnosed or cleared.

The Classic candidate adds assumed modeled-voltage cutoffs: 16 V for starters
and boost pumps and 18 V for radio/avionics circuits. Starters are isolated
only on the ground so the Duckworks airborne windmilling path is retained.
The controller leaves pilot switches alone, owns only connections it opened,
and restores them when SHIP is switched off, a source raises modeled voltage
above 26 V, or the owner heartbeat is lost. After a low-voltage trip, cycle
SHIP or connect a suitable source to retry; this avoids repeated on/off cycles
as unloaded voltage recovers. A conflicting external reconnect stops control
of that connection for the current aircraft instance. A pending toggle is not
retried until its readback changes. Thresholds are assumptions; native power
limits and starter speed remain unchanged. The native circuits retain their
20 V minimum and Duckworks' starter logic retains its native >22 V check.
An isolated unpowered lab confirmed the RPN event and indexed readback on
buses 1 and 4. Reloading the lab reset its disconnected bus 4 circuit and
local test state, but this does not prove DC-3 lifecycle recovery. The
candidate's startup correction is installed and tested parked at normal
voltage; the low-voltage trip thresholds and lifecycle recovery still require
live verification. CART load sharing and charging are assumptions.
The installed shared electrical configuration now uses provisional 28 V
targets of 4.2 A per boost pump, 7 A for pitot heat (now 3.5 A FORWARD plus
3.5 A AFT, see DUAL PITOT HEATERS), 3.5 A for both nav
light circuits and 18 A per landing light, from the user's browser example.
These change native circuit loads for both Classic and Retrofit and are not
historical specifications. Engine-off Classic tests measured approximately
3.81 A per boost pump, 6.34 A for pitot heat, 1.58 A per navigation light
and 32.64 A for both landing lights at about 25.4 V. Retrofit, generator
load limits and individual landing-light loads remain untested.
A single Classic generator supplied a 7.00 A pitot increment at 28 V.
Both generators supplied the bus together at about 1,250 RPM, but native
battery current indicated about 101 A charging. A SHIP-only start sampled
about 356 A with bus voltage near 25.3 V; native battery sag and charge
acceptance remain unresolved, not corrected by the provisional loads.
The separate MSFS 2024 v2 modular system documents native lead-acid load
sag and a maximum charge-rate parameter. An isolated lab showed about
23.97 V at 300 A with a static load, and 8.88 A from a 28 V source while a
nearly full battery's capacity rose. The latter is consistent with the lab's
configured 0.1 C limit; neither result calibrates the DC-3 or establishes
actual starter transients or aircraft charge rates.
An isolated experimental taper initially clamped at 2 A because its curve
used a 0-1 input while the simulator supplied 0-100. After correcting that
scale, the lab current tapered from 2.3353 to 2.3329 A as capacity rose near
99.16%, matching its provisional curve. Further isolated tests at about 83%,
58%, 36%, 29% and 5% also followed the provisional limit while capacity
increased. A separate 0% lab test did not show the expected 50 A or any
capacity increase. Starting the source first produced a 50 A reading at
zero capacity, but capacity remained zero for 30 seconds; that is not
proof of charging. Empty-battery recovery and DC-3 integration remain
unverified; this candidate is not installed.
In a separate low-load v2 generator test, the legacy generator master
followed the switch, but legacy GENALT load and bus-voltage readings stayed
zero while the generator supplied 0.25 A. Existing Classic diagnostics must
therefore be adapted before migration; the lab source is not an engine model.
Migrating the existing network and its legacy-dependent controls to v2 has
not been validated.
A separate open-loop lab changed generator and bus voltage from 24 to 28
and back to 24 V, with the 112 ohm load drawing 0.2143, 0.2500 and 0.2143 A.
This confirms physical response to the test input, not generator current
regulation, overload protection, engine coupling or DC-3 integration.
An isolated feedback trial converged on 0.230 A with that load and responded
to disconnect/reconnect steps, but initially drew 0.250 A on reconnection.
It is not a hard current limit; failure behavior and integration are untested.
An approved stopped-engine SimConnect attempt to set SHIP battery current
returned a generic data error; subsequent samples did not show the requested
change. This does not establish whether other control methods work.
In a separate low-load v1 lab, one battery-voltage write from 25.4 to 23 V
changed the bus from 25.4 to 23 V and the load from 0.2268 to 0.2054 A, but
also changed native charge from nearly 100% to 23.33%, consistent with the
lab's voltage-versus-capacity curve. This was not a DC-3 test and does not
provide a charging fix or justify manipulating aircraft battery voltage.
At about 23.33% charge, an isolated v1 lab drew 99.75 A from a 100 A
source both with and without the FSX battery_charging_current=1 setting;
reducing source capacity to 10 A reduced charging to 9.75 A but also limited
the whole source. A separate split-bus lab charged at 10 A while a second
source maintained the main bus at 28 V. When the main source was removed,
the isolated battery did not supply the main bus and the independent charger
continued charging. Battery power returned after manual tie reconnection.
The tie readback remained on even while the bus was physically isolated.
This lab topology is not a fail-safe aircraft charging solution and is not
installed; source accounting, automatic backup and reliable tie state remain
unresolved.
An MSFS developer response reports that v2 battery charging current is not
available through ELECTRICAL BATTERY LOAD, and a separate v2 self-charging
report was reproduced and logged. On MSFS 2024 1.9.24.0, our isolated v2
lab also showed SOC increasing after its external source was switched off,
including after separate battery switch and battery-line cycles; SOC stayed
constant with the battery off. This is a lab observation, not a DC-3 test.
See the Electrical System Test Protocol for the measurements and sources.

ELECTRICAL TEST CANDIDATE STATUS
The experimental EFB generator apply and recovery candidate was installed
with MSFS closed on 2026-11-22 local time. It has not been validated in MSFS.
Powered fault application and recovery each require separate approval.
See the latest entry in the Electrical System Test Protocol.

The selected Classic generator cut-in target is 1,200 engine RPM. This is a
design choice, not a measured threshold. The installed controller requests
cut-in at 1,200 RPM and drop-out at 1,150 RPM through the existing guarded
breaker controller. Live samples showed each generator latching above 1,200 RPM
and dropping out near 1,150 RPM; sampling does not establish exact thresholds.
Native power may briefly exist below the target before the controller is ready.

The candidate assumes 28 V regulation and retains the native RPM-dependent
capacity curve, with 100 A as a nominal reference rather than a constant
available output. It retains unity-efficiency battery amp-hour accounting.
Because generator-bus load is not verified output current, automatic overload
damage and random generator/regulator faults remain suspended. These are
practical modeling choices, not physical or historical certification.

The candidate bounds confirmation age to two seconds, with a 10 ms allowance
for EFB/native clock skew; the read-only clock probe reported available in MSFS.
Check the test clock read-only before any separately approved trial. Do not
pause during a trial: a pause and resume between observations can be missed.
Cancellation cannot recall an already dispatched request. If an outcome is
unknown, do not retry or reset: review the saved record and live state.
The journal, publication and checkpoint are not one atomic operation.
The workspace EFB recovery preparation refreshes the reviewed snapshot before
preparing, refusing changed identity or test markers and retaining the later
checkpoint guard. This update was installed with MSFS closed and used for a
GEN 1 recovery with engines stopped. A checkpoint change between reads can
still cause refusal. GEN 1 subsequently showed its qualified online diagnostic
under power; GEN 2 powered fault and recovery remain untested.
The installed candidate distinguishes an explicitly busy checkpoint read and
retries that read-only response at most twice, 50 ms apart. Other errors and
unknown outcomes are not retried. Live review and GEN 2 preparation succeeded,
but did not establish whether a busy retry occurred. GEN 2 confirmation later
timed out with an unknown outcome; a gauge log reported a combined stale or
unmatched guard. Subsequent live and saved checks found no GEN 2 fault, but
do not establish the entire transient outcome. See the electrical test protocol.
The separately approved diagnostic update distinguishing owner, authorization,
clock and stale-confirmation refusals was installed with MSFS closed. It does
not identify that earlier refusal retrospectively and has not been validated
in the simulator. It does not authorize or retry a fault test.

For an automated, read-only two-snapshot Classic electrical preflight, run:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Test-MsfsElectricalPreflight.ps1 -ExpectedTitle "<exact aircraft title>" -SimConnectDllPath "<SDK SimConnect.dll>"
The default Stopped mode verifies stopped engines and sources; -Mode Powered
checks the separate 1,200-1,300 RPM SHIP-powered baseline. It returns sampled
telemetry and fails explicitly when conditions are not met, including neutral
starter selectors and inactive starters with cleared Duckworks spin counters.
It does not operate
controls, establish generator output, authorize fault tests, or guarantee that
the state remains unchanged after sampling.

Detailed read-only telemetry also samples native battery LEVEL and estimated
capacity for SHIP index 1. Classic uses native LEVEL after a verified saved-
charge restoration; Retrofit's saved reserve remains independent. These
readings do not establish the physical accuracy of the native battery model.
The ElectricalDetail option also samples the Classic cockpit dimming factor
and potentiometers 3, 5, 21 and 22 for lighting-control checks.
The telemetry tool itself only reads; it does not restore or service charge.
It also samples Duckworks starter spin counters and magneto selectors, fuel
valves, native and cockpit fuel selectors, tank quantities and master ignition
to support investigation of start
automation. These readings do not authorize or perform an engine start.

The experimental workspace landing-light automation checks both indexed
switches and stops without retrying an unknown event. Its unpowered OFF/ON/OFF
switch cycle passed live after an initial readback error; it does not verify
lamp brightness. Run tools\Test-MsfsLandingLightAutomation.ps1 with the exact
aircraft title and SimConnect DLL path for a read-only precheck; -Run sends
the cockpit events after confirmation. The test stops on uncertain readback.
See the electrical protocol.

The experimental SHIP-powered light test, tools\Test-MsfsShipLightAutomation.ps1,
defaults to a read-only precheck. A live -Run requires confirmation and a new
-TracePath; its JSONL trace records event attempts and sampled pairs before
validation, with named stages to identify where a run stopped. It waits 1.5
seconds after each event and stops without retries on
unexpected state. The approved Eastern Classic run completed OFF/ON/OFF and
SHIP shutdown: sampled battery current changed from 35.40 A to 47.46 A with
both lights on. This is native, uncalibrated current, not a brightness test.
The earlier failed run did not retain enough evidence to identify its stage.

For an existing detailed JSONL start trace, the read-only
tools\Measure-MsfsStartTrace.ps1 reports sampled SHIP baseline, energize and
cranking ranges for a selected engine. It rejects mixed identities and missing
or invalid data; its extrema do not establish unsampled peaks or calibrated
physical performance.

The experimental tools\Test-MsfsStarterEnergizeAutomation.ps1 defaults to a
read-only precheck. With -Run, confirmation and a new -TracePath, it selects
SHIP, energizes one starter without meshing, verifies neutral, then turns SHIP
off. It requires ignition and magnetos off, mesh neutral and stopped engines;
it stops without retrying on uncertainty, potentially leaving SHIP or the
energizer on. It does not start an engine. This energizer automation has not
been validated as physical energizer operation: one separately approved live
right-side switch cycle passed, but native current showed no meaningful
increase. Any further state-changing run requires separate approval.

The experimental tools\Test-MsfsBoostPumpAutomation.ps1 also defaults to a
read-only precheck. Its separately approved right boost-only cycle measured
35.404 A before, 38.449 A on and 35.400 A after. A separately approved
-WithEnergizer cycle measured 35.398 A before, 38.443 A with the pump on and
38.441 A with pump and energizer selected. Switch and pump readbacks passed;
mesh remained neutral and no starter or engine activity was observed. These
are sampled, uncalibrated native currents, not proof of energizer operation.
Unexpected results stop without retry and can leave controls on.

An engines-off snapshot showed cockpit fuel selectors 2/3 but both native
selectors OFF, with 402 gallons total and 101 gallons in each main tank.
The pre-candidate cold control restore, now installed again, writes saved cockpit
selector LVars without issuing native selector events; this is a possible source
of the mismatch, not a
verified complete cause. Do not start until native routing and cockpit
indications are reconciled. The earlier engine-labelled FUEL SELECTED
QUANTITY fields were removed: the SDK indexes them by tank selection, not
engine, so their zero readings were not per-engine selected fuel quantities.
The pre-test correction also removes this legacy field from the fuel runner.
Routing checks use cockpit/native selector agreement, native engine fuel
availability and finite positive quantity in the explicitly named source tank.
They do not independently prove delivery or tank depletion. Stage summaries
no longer report the invalid selectedGallons pair. The runner's modeledGaugePsi
uses native fuel availability to gate its boost-pressure estimate; it is not a
measurement of the cockpit needle and can differ from inherited gauge code.
No cockpit fuel-pressure formulas or aircraft fuel configuration are changed.
To check one engine's main-tank routing as part of the read-only stopped
preflight, add -CheckStartMainFuelEngine 1 or 2 to
tools\Test-MsfsElectricalPreflight.ps1. It checks both snapshots for matching
cockpit/native main-tank selections, positive reported tank quantity, fuel
available and the engine fuel valve open.
OFF and auxiliary selections are rejected by this limited check; it does not
establish fuel delivery, ignition readiness or authorization to start.
An approved right-selector trial stopped before recording its event attempt
because of a PowerShell trace-scope error. The event call follows that failed
trace write, so it was not reached; the independent stopped preflight still
showed the native selector OFF. The trace scope was corrected and regression
tested. No automatic retry was made.
With separate approval, a new single right-main selector event succeeded:
native selector 0 -> 20 and right-engine fuel availability 0 -> 1, with
SHIP and engines off. An independent preflight passed the right main-tank
check. A separately approved left-main event then changed native selector
0 -> 19 and left fuel availability 0 -> 1. Both cockpit/native selectors then
agreed with SHIP and engines off. The experimental
tools\Test-MsfsMainFuelSelector.ps1 defaults to a read-only precheck; a live
event requires -Run, confirmation and a new trace. These observations do not
establish fuel delivery during a start or a persistent fix after reload.
The restoration candidate, deployed with MSFS closed for testing, restores fuel
selectors as follows. When parked
and stopped, it restores saved selector positions through their corresponding
native events and waits for native readback before finishing cockpit restore.
It skips saved fuel selection when motion, brakes or starter state make it
unsafe, and reports the skip; a changed state, invalid saved position or
unconfirmed readback stops the owner without retry. A native dispatch check
independently rejects unsafe or unpaired selector events. These guards and
both selector mappings passed offline tests. All 38 installed layout entries,
the pause probe and eight unchanged maintenance slots passed deployment checks.
On the subsequent reload, the owner fenced with Ready=-2 and stop reason 99
(unspecified); cockpit and native selectors were 0/0 and fuel availability
0/0 in two samples. Reserve remained 99.137985559388071%, and all eight
maintenance slots still matched their pre-deployment checksums. The cause and
whether any restoration event was attempted are unknown. Do not retry an
uncertain event or start until the owner and routing are investigated.
With approval, the installed package was rolled back to its pre-candidate
module and JavaScript with MSFS closed. All 38 layout entries, the pause
probe and eight unchanged maintenance slots were verified. The candidate
remains in the workspace; rollback does not resolve the fuel-routing mismatch.
After restart, the stopped preflight passed with Ready=2, stop reason 0,
reserve unchanged, SHIP off and both engines stopped. Cockpit selectors were
2/3 but native selectors and fuel availability were 0/0.
The workspace candidate now distinguishes stop reasons 9 (fuel restore
interrupted), 10 (unconfirmed readback), 11 (invalid saved fuel position),
12 (invalid native pairing), 13 (native fuel preflight failed), 14 (projection
outcome unknown), and 15 (unsupported output rejected before projection).
Code 99 remains unclassified. These diagnostics cannot explain the earlier
code 99 retrospectively and have not been deployed.

The workspace fuel candidate now checkpoints an active restoration marker
before any selector event; native dispatch requires that saved marker and
permits only one event publication per owner incarnation. A lost receipt or
interrupted/unconfirmed restoration leaves the marker in the per-aircraft
record, and reopening fences rather than automatically retrying. Normal
confirmed readback removes the marker via a checkpoint. This is offline-tested
only; recovery from an unresolved marker requires a separately designed and
reviewed procedure. It cannot retroactively journal the earlier uncertain
attempt, and the candidate must not be deployed as an automatic retry of it.
The workspace EFB saved-record review separately lists fuel markers and samples
parked/engine/starter conditions, both cockpit and native selectors, main-tank
quantities, fuel valves and availability. Those readings are non-atomic and
independently report read errors; they neither establish the prior event's
outcome nor authorize a start, marker removal or recovery.

An independent read-only native fuel-guard probe was separately deployed with
approval. On 2026-11-23 at 18:24:41 UTC its single snapshot passed all 14
current title, motion, ground, brake, speed, engine and readiness-LVar checks.
It did not inspect the owner's private lifecycle state and cannot establish
what happened during the earlier fenced load. The installed owner remains the
rollback; cockpit selectors 2/3 still disagree with native selectors 0/0 and
both fuel-available flags remain 0. Do not start engines in this state.

Reanalysis of 23 retained generator samples found an empirical relationship:
sum of each active generator's bus amps divided by its load fraction matched
summed bus load plus battery charging current within 0.00015 A.
This explains the apparent imbalance when bus amps were mistaken for total
generator output. These simulator readings are correlated, not independent
calibration; the high charging rate itself remains unvalidated.

================================================================================
PER-AIRCRAFT MAINTENANCE PERSISTENCE
================================================================================
The maintenance owner automatically checkpoints its 41 values and continuous log
through the packaged native WASM module. Each aircraft TITLE has a separate record,
including separate Classic and Retrofit records. Native XML and native LocalVar
saving no longer compete with this owner. Legitimate zero values are not seeded
back to healthy defaults.

Load parked, with the parking brake set and engines stopped. An existing verified
record restores automatically. Ready=2 indicates the active owner; missing or
failed records are unavailable, not healthy zero-valued aircraft.
For a genuinely new record, III. CONTINUOUS LOG provides a two-click INITIALIZE
NEW RECORD confirmation. It does not overwrite an existing reserved record or
migrate the former shared SDK/localStorage maintenance data.

Periodic wear checkpoints occur after three gauge seconds. Completed servicing,
new log entries, failure/fault changes and explicit log clears checkpoint
immediately. There is no additional final shutdown save: abrupt termination can
lose changes after the last automatic checkpoint.
CLEAR checks the viewed log, not an unrelated background frame counter. If new
entries arrive before the owner applies it, they are retained and rejection is
shown explicitly. LOG CLEAR SAVED follows the durable checkpoint acknowledgement.
Unknown transport outcomes stop the owner without automatically retrying writes.

Live validation on MSFS 2024 1.9.24.0, November 22, 2026:
  - Eastern N18124 and Pennsylvania Central NC25693, Classic and Retrofit.
  - Parked, brake set, engines stopped, normal simulation rate.
  - Automatic battery consumption saving and line-service replenishment/logging.
  - Restart Flight and full simulator shutdown/reopen.
  - All 41 values restored exactly for each of the four independent records.
  - Nonempty service-log survival and saved log-clear survival across restart.
This does not certify engine-running wear, airborne/hot-start behavior, Northwest
wiring, other liveries, external writers or power-loss recovery guarantees.
The six-title admission list is retained; only the four titles above were tested.
The 11 archived controls are not a new per-livery cockpit-control restoration
feature; the original shared SDK/localStorage cockpit preferences remain.

CLASSIC GENERATOR ISOLATION (DEPLOYED; ENGINES-OFF LIVE CHECKS PASSED)
Installed on 2026-11-22 with MSFS fully closed: native template, Classic XML,
generated gauge/EFB and installed layout. All payload/layout checks passed;
installed WASM, Retrofit, configuration and eight maintenance slots were
unchanged. The 78 focused tests passed. After restart, a read-only Eastern
N18124 Pax Classic snapshot confirmed Ready=2, both controllers enabled and
observing (state 0), and neither native breaker pulled. A separately approved
engines-off native event check then passed for both generators: breaker readback
0 -> 1 -> 0 and bus connection 1 -> 0 -> 1. Both original states were restored;
LoVis remained observing/unowned and generator fault/relay flags were unchanged.
These are internal simulator connections, not operable cockpit breakers.
A second approved check used transient projected relay indications to exercise
the deployed native controller. Both generators reached owned isolation
(state 2, connection off), then automatically restored their connections and
returned to state 0 after the test indication cleared. The other generator
remained unchanged in each exercise; final Ready=2 and both trip flags clear.
The authoritative maintenance bank was not edited. Its active Eastern slots
continued automatic checkpoints with saved failure/trip flags clear; the six
other slots were byte-identical. Powered effects, charging/cut-in reconciliation
and authoritative maintenance-fault creation/persistence remain unvalidated.
Classic generator failures/relay trips now request the documented native
generator breaker, not an unverified alternator-failure toggle. Only a breaker
opened by this controller is eligible for restoration; pre-existing pulled
breakers and native failure bits are not cleared. Saved maintenance flags remain
authoritative and unchanged. Retrofit, regulator faults and cut-in settings are
not changed by this controller.
Requests are never retried on missing readback. EFB Shop/Diagnostics reports
STOPPED - REVIEW BREAKER if the eight-simulation-second readback deadline,
clock, readiness or observed ownership checks fail. Review is required rather
than forcing a reset. Aircraft-scoped ownership is not saved in work records.
Overlapping actions on the same already-owned breaker remain indistinguishable;
exclusive external-writer safety is not guaranteed. The native event/readback
check above is not full live certification of the LoVis fault controller.

CLASSIC BATTERY DIRECTION (DEPLOYED; OFFLINE VERIFIED)
Installed on 2026-11-22 with MSFS closed: generated gauge and installed layout
only. Both files and every layout entry were verified; other payloads and all
eight maintenance slots were unchanged by deployment. Live direction checks
passed on Eastern N18124 Pax Classic: native discharge reduced the reserve;
native charging below 1150 RPM increased it while the old online flags stayed
0. These checks do not validate the provisional physical charge rates.
with the ship battery selected, indexed native ELECTRICAL BATTERY LOAD:1 now
selects charge for negative current, discharge for positive current, and no
change for zero current. Ship battery OFF leaves its reserve unchanged.
That first correction retained +0.02/-0.015 percentage points/second, clamped
to 0..100; it did not use current magnitude. The subsequent current-based
Classic reserve change is described below.
Retrofit keeps its previous source/RPM rule. The admitted aircraft mapping
selects the variant; unavailable native input stops the owner rather than
guessing a direction. This battery-only change did not fix generator status;
the subsequent generator qualification and live checks are described below.
The documented native-charging/LoVis-discharging idle case was reproduced
offline before the fix; 81 focused tests now pass.

CLASSIC GENERATOR LOAD STATUS (BOUNDARY CORRECTION DEPLOYED; LIVE CHECKS PASSED)
Each generator alone passed a parked live source check at about 1112-1129 RPM:
main bus remained 28 V and native battery current remained charging. A switched-
off generator showed zero native load while its backfed bus still showed 28 V.
Both original ON states were restored and verified, without faults or RESET.
The Classic callback now replaces its unsupported RPM/health online estimate
with positive ELECTRICAL GENALT LOAD, gated by master, native RPM > 0,
generator-bus voltage > 0, connection and existing failure/relay demand.
Legacy Lovis_Gen1_Online/Lovis_Gen2_Online names remain; they are qualified
load diagnostics, not independent generator-output measurements or proof of
availability at zero load.
This is a diagnostic correction, not a new physical cut-in or regulator model.
Native settings, battery rates and Retrofit's prior rule are unchanged.
The first load-only correction was installed on 2026-11-22: runtime and installed
layout only. Both hashes and every layout entry were verified; WASM, other
aircraft payloads and all eight maintenance slots were unchanged by deployment.
Live stopped-engine tests subsequently disproved that version: native load was
100% with zero generator voltage, and battery-backed generator-bus amps could
remain positive. Online incorrectly became 1 when masters were selected ON.
The new zero-RPM/zero-voltage guards fix those captured regressions without a
guessed cut-in threshold. All 88 focused EFB/owner/engine tests pass, including
the previous running-source cases below 1150 RPM and unreadable-input fencing.
The boundary correction was installed on 2026-11-22 with MSFS fully closed:
runtime, updated EFB explanation and actual installed layout only. All three
hashes/layout entries passed; eight slots, CSS, WASM and other protected payloads
were unchanged. Both corrected stopped-source checks passed live: masters ON
with a dead bus, then SHIP supplying positive bus load, both at zero RPM and
generator voltage with native load 100%. Online correctly remained 0/0.
Running-source verification also passed at about 1108/1098 RPM: main and
generator buses held 28 V, native load was about 30.46/30.60%, battery load
about -93.59 A (charging), and Online was 1/1. Controllers remained observing
and generator/regulator/relay flags clear. This verifies the diagnostic, not
physical capacity, regulator behavior or battery-rate calibration.
Electrical remains the active system until its outstanding work is resolved.

SYSTEM DIAGNOSTICS SUBTABS (DEPLOYED; LIVE RENDER CHECK PASSED)
Under II. FLIGHT > DIAGNOSTICS, select ENGINE / PROP, ELECTRICAL, HYDRAULICS, FUEL,
AVIONICS, ICING or WEIGHT / BALANCE. Engine remains the default; the chosen system is retained
while this EFB page instance is open. Only the displayed system is polled,
using the existing half-second refresh. Diagnostics never write controls,
service commands, failures or maintenance records.
WEIGHT / BALANCE shows native maximum and current gross weight; it does not
calculate center of gravity. The failure-effects switch remains under V. SETTINGS.
ENGINE / PROP includes native suction and a separately labeled estimate of
the Sperry vacuum gauge. Classic shares the controller's vacuum LVar;
Retrofit retains the inherited cockpit animation formula.
it is not a measurement of needle position or native instrument supply. Both
rows rendered during a Classic ground test.
Icing includes native wing, windshield, and propeller de-ice switch readbacks,
the prop-deice circuit state, and a modeled steady wing pressure-gauge estimate
derived from maximum engine RPM, capped at 9 PSI. The cockpit needle's cyclic
pulse is not synchronized in the EFB. Switch states and circuit power are not
direct measurements of boot inflation, windshield heating, or prop-ice removal.
Each row shows the exact native SimVar or LoVis/model LVar name and read unit.
System-wide readings span the left/right columns. Electrical includes source
masters, native battery current, custom reserve, voltage/brightness, generator
load percent, bus amps/volts, connection/breaker/controller status, health and
fault/relay flags, nav/beacon/landing lights, avionics and pitot power.
Generator health, breaker and isolation rows appear only in Electrical, not
duplicated under Engine/Propeller.
Owner readiness is always visible; failed/unavailable reads show N/A. Model
values may remain stale when ownership is not active, and an SDK-returned zero
does not prove a variable is initialized. READING LIMITS / COLOR KEY expands
the active system's interpretation notes; pressure proxies are not labeled PSI,
generator-bus amps are not labeled actual generator output and commands are
kept separate from actuation readback. The inventory covers relevant variables
used by this aircraft, not every SDK variable or an unverified capability.
44 focused Diagnostics/owner tests pass. A local browser layout check with
simulated inputs verified all six views at three viewport sizes, source/unit
columns, no horizontal table overflow, at least 140 pixels of reading space
and zero writes. The user separately confirmed both repaired views work in MSFS.
Installed on 2026-11-22 with MSFS closed: EFB JavaScript, CSS and actual
installed layout only. All three installed hashes and every layout entry passed;
eight maintenance slots, maintenance runtime, WASM and aircraft behavior and
configuration were unchanged. Open II. FLIGHT > DIAGNOSTICS, then ELECTRICAL after
restart to continue the current system's live checks.
Adding these views does not change the electrical-first testing order.
The first in-simulator check showed the buttons but reported Engine/Electrical
not working. Both share an isolation-source helper that used Array.flatMap.
A regression with that API unavailable reproduced the two-view failure; the
helper now uses a simple array and all six views pass in that environment.
Installed with MSFS closed on 2026-11-22: EFB JavaScript and installed layout
only; both hashes/layout and eight unchanged maintenance slots passed. CSS,
runtime, WASM and aircraft behavior were preserved. Live confirmation passed
after restart: the user reports both Engine and Electrical now display
their readings. No engine or electrical behavior was changed by this correction.

PREVIOUS CLASSIC BATTERY RESERVE (SUPERSEDED BY THE CANDIDATE ABOVE)
The Classic reserve model uses native discharge current, but limits
reserve charging acceptance to C/10: min(-native_battery_load_A, capacity_Ah
/ 10). The SDK describes C/10 as the default for its legacy charging-current
parameter; applying that limit to LoVis reserve is an engineering assumption,
not a validated charging curve for this aircraft. The candidate does not limit
native battery current, change the generator or bus, or synchronize native
state of charge. The narrowly scoped runtime and EFB explanation were
installed with MSFS closed on 2026-11-23; all 39 package entries and eight
maintenance slots were verified. After restarting, the Eastern Classic loaded
with its maintenance owner ready, battery and sources off. The changed
charging calculation has not yet been live-validated.
With SHIP selected, reserve delta in percentage points is:
  -reserve_load_A * elapsed_seconds * 100 / (3600 * capacity_Ah),
where reserve_load_A is native load for discharge and the negative of the
limited acceptance for charging.
Capacity comes from battery.1 in systems.cfg (currently 88.8 Ah), extracted
and validated during the build, not duplicated as a runtime magic constant.
Missing/nonpositive/nonfinite capacity stops the build or fences the owner;
unavailable native current also fences without saving a guessed reserve.
Zero current and SHIP OFF leave reserve unchanged; bounds remain 0..100.
Existing saved percentages, native controls/capacity, service behavior and
Retrofit's fixed-rate logic are preserved. This is an approximate reserve
model, not validation of physical capacity, voltage or regulator limits.
The earlier uncapped integration passed conversion, load/time/capacity scaling,
bounds and fencing regressions. It was installed with MSFS closed on 2026-11-22:
runtime, EFB explanation and actual layout only, all three
hashes/layout verified and eight slots unchanged. CSS, WASM and other protected
payloads were preserved. Live discharge dropped 0.6771 points over 60.60 seconds
(expected 0.6708); landing-light load increased current and depletion rate.
Live charging added 1.7353 points over 60.66 seconds (expected 1.7131).
Differences were within one three-second maintenance-update allowance. SHIP OFF/
CART ON also preserved reserve unchanged. These verify the implemented accounting,
not physical battery calibration.

CONTROLLED GENERATOR TEST SUPPORT (INSTALLED; LIVE TEST NOT EXECUTED)
The active maintenance-gauge Driver has explicit prepare/run methods; there
are no test buttons or writes in Diagnostics and no automatic fault trigger.
prepareGeneratorIsolationTest(generator) returns a unique test ID and current
owner identity with confirm=false. Execution requires confirm=true, that same
aircraft/incarnation, an idle Classic owner, parked/brake-set conditions and
both healthy, connected, loaded generators running on SHIP power.
Applying the test changes only the selected authoritative GEN failure demand
and adds one test-provenance log entry through a serialized durable checkpoint.
It does not toggle native failure bits or send breaker events; the existing
controller must perform and acknowledge isolation.
Recovery uses the same test ID and a fresh current-owner authorization after
reload if necessary. It clears only the proven test demand and updates its own
log entry; unrelated faults/relay demands remain untouched. Already-clear
demand is reported explicitly, not recreated. Missing provenance is refused.
Unknown publication/commit receipts fence without retry or guessed rollback.
Demand-cleared acknowledgement is NOT proof of physical breaker restoration:
controller state, breaker/connection, other generator and bus must be read back.
97 combined EFB/owner/engine tests pass, including real-WASM checkpoint/reopen,
consent/safety rejection, recovery provenance and unknown-receipt fencing.
The separately approved support deployment installed runtime/EFB JavaScript
and updated only their entries in the actual installed layout, with MSFS closed.
All three deployed hashes/layout entries and eight unchanged maintenance slots
were verified; CSS, WASM and aircraft behavior/configuration were preserved.
Live invocation requires the maintenance gauge's JavaScript debugger context,
not the EFB LogClient. The local debugger listed and opened the LovisPersistence
view (VCockpit07 - KX155A_1); its console displayed gauge initialization logs.
The read-only owner-status expression did not return a result, and MSFS was
subsequently confirmed no longer running. Windows recorded a CoherentGTJS.dll
access-violation crash immediately after the inspector opened, before support
deployment. This timing does not establish the crash's cause. Do not reattach
that debugger route until the crash risk is investigated. Cached inspector
contents are not proof of a current live owner connection.
Any temporary saved fault/log changes still require separate scoped approval;
support installation did not authorize or execute a live fault test.
After a Windows reboot MSFS started normally; a parked, engines-off Classic
telemetry snapshot reported maintenance Ready=2 and clear generator faults.
This confirms readiness only, not live test API or isolation behavior.
An alternative read-only EFB-to-Driver connection check, including a WASM
message route, was installed with separate approval while MSFS was closed.
Live Diagnostics displayed a Driver reply for Eastern N18124 Classic with
Ready=2. This check cannot execute a generator test; the gated test control
and paused-message behavior remain unfinished.
The repository also contains an Electrical-only, read-only preparation panel.
It obtains a preliminary identifier from the current Classic Driver and can
display and copy a non-atomic snapshot. The installed version captures working
state and electrical readings, not a verified saved checkpoint, a complete
recovery journal or authorization to execute a test. It does not inject a fault.
This panel and its transport were installed with separate approval while MSFS was
closed. In a parked Classic live check, both generator snapshots were prepared
and copied; the user confirmed each pasted as JSON. This does not establish
saved provenance, powered isolation or paused-confirmation safety.
The updated panel also reads the validated on-disk checkpoint and
compares its revision and checksum with the active owner's last saved record.
It refuses an unavailable, conflicting or changing context rather than copying
a guessed checkpoint. The separately captured working state, checkpoint and
electrical readings are not atomic; the checkpoint is verified only at read
time. This remains neither a complete recovery journal nor permission to test.
The update was installed with separate approval while MSFS was closed. A parked
Eastern Classic GEN 1 and GEN 2 preparations returned and copied
saved-checkpoint snapshots; they did not test powered generators or authorize
fault injection.
The repository-only snapshot additionally captures native ship-battery current
and both qualified Online flags for later comparison. These readbacks are
non-atomic and do not make the snapshot a recovery journal. This addition has
not been installed. A separate read-only marker review captures the saved and
working generator-test log entries separately, including unrecognized entries;
it does not prepare or perform recovery and is also not installed. A separate
normal running switch check verified each generator alone and both restored at
a 28 V bus; it did not inject a fault.
The repository-only recovery transaction now also reads the validated disk
checkpoint before clearing a test demand. It refuses a missing or duplicate
saved ACTIVE marker or a saved/working demand mismatch. The native recovery
publication rechecks the same revision and checksum and rejects a pending log
clear before projecting a demand clear. Applying a test likewise checks saved
generator faults and log provenance and rechecks the checkpoint before projecting
a demand. Test apply and recovery also require
motion at preparation and again at native publication. These checks cannot
detect every pause spanning a delayed request; they are not an atomic recovery
journal or a pause-safe execution route. They have not been installed or tested
with a live fault.
The repository owner also refuses log clearing while the working or saved log
contains an ACTIVE generator-test marker; a recovered marker may be cleared
normally. Normal log rollover also retains active markers. This protects
existing provenance, but is not a complete recovery journal. These safeguards
are not installed.
The repository test path now saves and verifies an ACTIVE intent, unchanged
maintenance state and a non-atomic baseline of source, engine, generator,
breaker, connection and controller readings before publishing a test demand.
An uncertain publication
with saved demand zero and a nonzero or unreadable native failure indication
prevents automatic projection on reopening. It requires review rather than an
automatic clear. This baseline does not record subsequent live observations or
make the later publication and checkpoint atomic, and it does not solve delayed
confirmations. It has been installed for read-only checks, but not live-tested.
Parking and power are rechecked after intent is saved; changes refuse fault
publication but leave the intent for review. Native publication also rechecks
parked/brake, power, engine, generator, connection, breaker and projected fault
inputs before test output, and rechecks parked/brake conditions before recovery
output. The direct Driver preparation is single-use, bound to its original
request and expires after 60 seconds; cancellation and expiration are rechecked
before journal preparation and publication. Cancellation cannot retract a
message already dispatched to native code. These checks do not prove
paused-message ordering or make an already-dispatched confirmation pause-safe.
The repository Diagnostics page can also review a checksum-validated saved
record when the owner is stopped. It is read-only, is not compared with an
active owner, and does not execute recovery. If live readings are unavailable,
the saved record remains reviewable with an explicit readings error. Saved test
baselines are also decoded alongside the raw marker and
current readings for comparison; they are not an automatic pass/fail verdict.
An installed stop-reason diagnostic reproduced an owner reply timeout following
a parked pause. The repository now uses an experimental pause-aware owner
deadline: it waits for 32 consecutive active-motion polling intervals, restarts
the interval count after pause or a long callback gap, and never retries an
unknown operation. The owner remains pending while paused; a persistent lack of
active callbacks can therefore delay timeout reporting. With separate approval,
a narrowly scoped candidate was installed with MSFS closed and the eight
maintenance slots preserved. In a parked live pause lasting at least 19 seconds,
Ready remained 2, and linked checkpoints resumed after unpausing. This does not
prove that a request was outstanding when paused or establish safety for queued
generator test confirmations.

MAINTAINING AND REBUILDING
Edit src\maintenance sources, not the generated package JavaScript. Maintenance
RPN is in classic-rpn.xml and retrofit-rpn.xml there; the corresponding four
native model Update bodies intentionally remain 0. The gauge, owner, browser
transport, native store and EFB page sources are in the same directory.
Existing dated protocol/module/store identifiers intentionally remain stable so
the tested records do not move to a different namespace.
Rebuild from the Git workspace with an installed MSFS SDK:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Build-MaintenancePackage.ps1 -SdkRoot "F:\MSFS SDK"
Alternatively set MSFS_SDK to your SDK directory. -SkipWasm rebuilds JavaScript
using an already-built native module. The script uses installed Node.js, or the
existing VS Code runtime when Node.js is absent. It updates only repository files,
never the installed simulator package or work records.
The maintenance-package builder disables automatic selector-event replay.
When disabled, the packaged browser now derives each cockpit selector
indication from the current native selector instead of restoring a saved
cockpit-only value; it still emits no native selector event. Existing journal
markers remain available for review, and the native preflight still guards
any separately requested selector event. This prevents a stale indication
from implying routing, but does not repair native fuel routing.

Before the selector-indication fix was installed, two advancing read-only
Classic snapshots about one second apart showed cockpit selectors 0/3 and
native selectors 0/0, with 101 gallons in each main tank, fuel availability
0/0, valves open, boost pumps off, bus 0 V and gauge indications 0. The
aircraft was stationary with the parking brake set, engines and starters
stopped, and owner Ready=2 / stop reason=0.

Post-install live check, 2026-11-27: after restarting MSFS, two advancing
read-only snapshots showed cockpit and native selectors both 0/0. The right
cockpit indication now follows native OFF routing. Fuel availability remains
0/0, both main tanks remain at 101 gallons, valves are open, boost pumps are
off, bus voltage and pressure indications are 0, and owner Ready=2 / stop
reason=0. Both persisted generator relay-trip flags read 1. The guarded
GENALT-load and named-alternator-breaker telemetry now satisfy the selector
preflight's required readbacks. Two read-only samples show breaker flags 0/0,
but the preflight correctly refuses because both persisted relay-trip flags
are 1 (it reports Engine 1's active flag first). Source review confirms these
are persisted maintenance-owner values; the electrical callback sets them
when sampled generator current exceeds its RPM-derived limit and clears them
only at the generator selector's explicit RESET position. They were not reset.
The earlier 1.21-1.25 mph indicated-airspeed readings have settled; the latest
two samples were 0.71 mph, within the guard's 1 mph stationary limit. No
selector event, pump operation, relay reset, engine start or maintenance-record
change was made. Do not start until routing and fuel availability are verified;
do not bypass the guard or clear relay flags as part of this fuel test.
With Node.js available, run the focused checks after building:
  node --test tests\maintenance-owner.test.cjs tests\efb-diagnostics.test.cjs tests\engine-integration.test.cjs
The owner tests execute the real built WASM through a local SDK/WASI fixture.
Build intermediates in .build and fixture scratch directories are not payload.

Later approved fuel-only test, 2026-11-27: the dedicated
tools\Test-MsfsFuelSystem.ps1 runner used its own parked/fuel preflight rather
than the broad electrical guard that had stopped on unrelated persisted
generator relay flags. With CART on, the bus read 29.620 V. Both cockpit
selectors indicated LEFT MAIN (2/2), native selectors were 19/19, and both
engines reported fuel available with open valves and connected pump lines.
Each boost pump was tested alone: its switch/native state went 0 -> 1 -> 0,
and the cockpit gauge expression evaluated to 14.5 PSI on the active engine
and 0 on the other; the pump-off indications returned to 0. Both main tanks
remained at 101 gallons. CART, selectors, pumps and bus were verified OFF at
the end; owner Ready remained 2 / stop reason 0. No engine was started, no
fault or maintenance record was changed, and no generator reset was sent.
The 14.5 PSI result is the modeled cockpit indication, not proof of delivered
fuel pressure. The runner is a workspace-only test tool, not an installed
aircraft-package change. Precheck with:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Test-MsfsFuelSystem.ps1 -ExpectedTitle "Douglas DC-3 Eastern N18124 - Pax Classic" -WhatIf
A live sequence requires separate explicit approval and the -Run switch.

Additional parked routing matrix, 2026-11-27: with CART and both engines
stopped, each selector was tested individually through LEFT MAIN, RIGHT MAIN,
LEFT AUX and RIGHT AUX while the other remained OFF. Both engines reported
native codes 19, 20, 6 and 7 respectively, fuel available and selected
quantities of 101, 101, 100 and 100 gallons; the other engine remained
unavailable. The cockpit positions agreed, and pumps stayed off. Equal tank
quantities mean the quantity readback alone cannot distinguish left from
right within a tank pair; this is not an engine-running delivery test.
All controls and the bus were verified OFF afterward, all four tank quantities
were unchanged, and owner Ready=2 / stop reason=0. No maintenance records
were changed.

The observed Classic auxiliary native codes 6 and 7 exposed an incomplete
selector-initialization mapping: the existing owner and initialization
callbacks recognized only 4 and 5. The workspace candidate now accepts both
sets, preserving the previous mappings. This fix has not yet been installed or
validated by an aircraft reload. The first routing attempt stopped safely
because the test runner itself expected only 4/5; controls were restored OFF
before the corrected matrix was run. Precheck the matrix without control writes:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Test-MsfsFuelSystem.ps1 -ExpectedTitle "Douglas DC-3 Eastern N18124 - Pax Classic" -RoutingMatrix -WhatIf
A live sequence requires separate explicit approval and the -Run switch.

Post-install follow-up, 2026-11-27: after the auxiliary-code candidate was
deployed and MSFS reloaded, two read-only samples confirmed cockpit/native
selectors OFF with owner Ready=2 / stop reason=0. A separately approved
parked CART routing matrix then passed all four tank selections on each
engine, including native auxiliary codes 6/7, with the other engine OFF.
All controls returned OFF, all tank quantities stayed at 101/101/100/100
gallons, and owner readiness remained normal. This verifies post-install
selection, not startup initialization with native auxiliary routing already
selected or running-engine fuel delivery. Crossfeed remains unchanged.

Engine 2 running fuel check, 2026-11-27: the user performed a normal CART
start and held about 1,109 RPM on RIGHT MAIN (cockpit 3 / native 20).
Five read-only boost-OFF samples showed fuel available, raw gauge input
15.26 PSI and decreasing right-main quantity while the left main stayed
at 101 gallons. The user observed 15.5 PSI. With the user switching the
right boost pump ON, five samples confirmed switch/pump ON, connected line,
stable RPM and raw pressure; the user observed 18 PSI. After switching OFF,
three samples confirmed the return to the unboosted state and the user
observed 15.5 PSI. This supports the modeled 2.5-PSI indicated boost delta,
not an independently measured increase in delivered pressure. Owner remained
Ready=2 / stop reason=0; no faults or servicing were commanded. Engine 2 was
left running under user control at the end of this check.

Engine 1 running follow-up, 2026-11-27: after a user-performed CART start,
LEFT MAIN was confirmed (cockpit 2 / native 19), fuel available and raw
pressure about 15.28 PSI at 1,170-1,175 RPM. Five boost-OFF, five boost-ON and
three return-to-OFF snapshots confirmed the isolated left pump response,
with the user observing 15.5 / 18 / 15.5 PSI. Engine 2 remained running on
RIGHT MAIN with its pump OFF and raw pressure about 15.26 PSI. Both mains
decreased during two-engine operation. Owner remained Ready=2 / stop reason=0.
Both engines remained running under user control, both boost pumps OFF.

Running auxiliary follow-up, 2026-11-27: with Engine 1 on LEFT AUX
(cockpit 1 / native 6) and its boost ON, five read-only samples showed the
left auxiliary quantity decreasing while LEFT MAIN and RIGHT AUX stayed
unchanged; Engine 2 continued using RIGHT MAIN. The user observed 18 PSI.
During the attempted change to RIGHT AUX, the user could not locate the
clickspot and Engine 1 stopped. Subsequent snapshots showed RIGHT MAIN,
fuel available and no reported engine/pump fault; they did not capture the
shutdown transition, so its exact cause is not established. The user then
reported OFF at the intended click area before locating the small RIGHT AUX
clickspot. Two stopped-engine samples confirmed cockpit 4 / native 7 and
100 gallons selected, with mixture cutoff and boost OFF. No assistant click,
restart or fault command was sent. Running RIGHT AUX delivery remains untested.

Later RIGHT AUX running check, 2026-11-27: after the user restarted Engine 1
normally and selected RIGHT AUX with boost ON, five samples confirmed
cockpit 4 / native 7, fuel available and decreasing right-auxiliary quantity.
LEFT MAIN and LEFT AUX stayed unchanged; Engine 2 continued consuming
RIGHT MAIN. Engine 1 settled toward 1,139 RPM, raw pressure about 15.27 PSI,
and the user observed 18 PSI. The user then returned Engine 1 to LEFT MAIN
and boost OFF, reporting 15.5 PSI. Three final samples verified both engines
running, cockpit selectors 2/3, native 19/20, availability 1/1, pumps OFF
and owner Ready=2 / stop reason=0. The small RIGHT AUX hotspot was usable;
no clickspot changes were made. Engine 2 auxiliary consumption and flight
operation are not covered by these ground checks.

Engine 2 auxiliary consumption follow-up, 2026-11-27: with its boost ON,
five samples on LEFT AUX (cockpit 1 / native 6) showed left-auxiliary
consumption while RIGHT MAIN and RIGHT AUX stayed unchanged. Five subsequent
samples on RIGHT AUX (cockpit 4 / native 7) showed right-auxiliary consumption
while RIGHT MAIN and LEFT AUX stayed unchanged. Engine 1 continued using
LEFT MAIN. Engine 2 stayed near 1,108 RPM, raw pressure about 15.26 PSI, with
user-observed boosted pressure 18 PSI. After the user returned Engine 2 to
RIGHT MAIN and boost OFF, pressure returned to 15.5 PSI. Three final samples
confirmed both engines running on their respective mains, pumps OFF,
availability 1/1 and owner Ready=2 / stop reason=0. Both engines' auxiliary
consumption is now ground-tested; flight operation remains unverified.

Empty-selected-tank indication fix, 2026-11-27: both cockpit variants now
require positive native FUEL SELECTED QUANTITY before applying the 14.5-PSI
pre-start boost floor, the running 2.5-PSI boost delta or the 12.5-PSI pump
failure bypass indication. An empty selected tank with zero raw pressure
therefore indicates zero, even with its boost pump powered. Existing raw
pressure is retained in the normal branch rather than artificially forced
to zero; fueled operation, voltage gates, routing and maintenance behavior
are unchanged. The live runner's modeled-pressure calculation uses the same
quantity gate. Regression validation is offline; no simulator tank quantities
were changed to test this case.

Live follow-up after reload, 2026-11-27: on CART, the user cycled all four
fuel-quantity indications and reported approximately half full, matching
101/202 gallons in each main and 100/200 gallons in each auxiliary.
Equal levels mean this visual check alone cannot establish individual tank
mapping; the earlier consumption tests independently checked routing.

For the separately approved empty-tank check, the fuel-panel changes did not
alter native tank quantities. The test helper then set only RIGHT AUX from
100 to 0 gallons through SimConnect. With Engine 1 selecting RIGHT AUX,
both engines stopped, mixtures cutoff, CART on and left boost ON, the user
observed 0 PSI. Three snapshots confirmed selected quantity 0, native fuel
availability 0, raw pressure 0, pump ON and owner Ready=2 / stop reason=0.
Cleanup restored RIGHT AUX to 100 gallons and the left selector to OFF;
two samples verified tank quantities 101/101/100/100, both selectors/pumps
OFF and CART/SHIP/bus OFF. No faults or maintenance records were edited.
The targeted quantity setter is a development-tool operation, not aircraft
runtime behavior. This live check covers the Classic left gauge; offline
regressions cover both engines and cockpit variants.

Fuel-system status, 2026-11-27: COMPLETE for normal operation, pending
in-flight testing. Ground validation covers tank selection and routing,
main/auxiliary consumption, boost-pressure response, quantity indications
and the empty-selected-tank indication fix. Crossfeed remains unchanged.
In-flight confirmation remains follow-up; fault and maintenance features
are outside this normal-operation completion scope.

================================================================================
READ-ONLY LIVE TEST TELEMETRY (DEVELOPMENT TOOL)
================================================================================
Checklist review (2026-11-28): see LoVis DC-3 Checklist - Review Draft.txt.
It reconciles the pilot's LoVis v1.0 checklist with current Classic behavior,
separates operating steps from test recording, and flags unresolved airspeed,
power, governor and emergency-procedure questions. It is a simulator review
draft, not a cleared flight-test checklist or an approved aircraft manual.
The original PDF and Word checklist are unchanged.

With the Classic aircraft loaded, run from the Git workspace:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1
For a short sequence of snapshots:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1 -Samples 10
For an experimental detailed electrical trace:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1 -ElectricalDetail -Samples 120 -IntervalMilliseconds 250
This opt-in adds energize/mesh selector positions, indexed landing-light
switches, starter-active readings, Classic cut-in latches, fuel selectors,
tank quantities, fuel pressure gauge readings, pump-line connections, fuel
availability, valves, magnetos and ignition. For a pressure/no-fire check, take
a single parked snapshot before any further start attempt; do not change the
controls for the measurement. If a definition is rejected, the normal
snapshot remains available without the switch. Do not combine
IntervalMilliseconds with IntervalSeconds. The delay is between completed
snapshots, so it is not a guaranteed sampling rate.

RemoteSigned applies only to that PowerShell process, allowing these locally
created scripts without changing the saved Windows execution policy.

This local, read-only SimConnect client returns timestamped JSON snapshots
of both engines, ambient and carburetor air temperatures, native oil and
cylinder-head temperatures, engine and propeller RPM, manifold pressure,
blower selection, throttle inputs/outputs, hydraulic pressure and LoVis
hydraulic state, oil quantity, health, failures and bus voltage.
Propeller readings also distinguish the LoVis feather button, native propeller
lever, blade beta, feather switch and feathered state. These fields are prepared
for future observation; their behavior has not been validated in MSFS.
It sends no control events, writes no SimVars/LVars and changes no aircraft
files. No network listener, simulator restart or package redeployment is needed.
Snapshots are taken on demand; this is not an always-connected background service.
Each sample includes the aircraft TITLE; use Classic only for current testing.

For hydraulic investigation, add -HydraulicDetail to include the trial system
pressure and cowl gate, native gear and brake pressure (in psf), gear handle,
ground speed, gear, flap, cowl and brake positions, control
states, hydraulic health, the airframe and systems fault bitmask (HYD is bit
4), and bypass timer. These are read-only
observations, not proof of fluid flow or pressure at an actuator. The original
pressure and reservoir values remain in the default snapshot.
Add -ModularHydraulicDetail for named native pumps, accumulator, reservoir,
valves, actuator pressures, and line pressure and fill ratios. Fill ratio describes
component contents, not flow, and is not by itself proof of a functioning pump.

The tool discovers an existing SimConnect.dll loaded by MSFS. If none is
available, supply -SimConnectDllPath with the full path to an installed
64-bit SDK/client DLL. No third-party DLL is copied into or shipped with LoVis.
Only complete, finite readings are emitted; connection errors, simulator
exceptions and missing responses stop the command explicitly.
Zero-valued LVars alone do not prove that the LoVis gauges are initialized.
The CHT readings are native engine temperatures, not modified cockpit needles.
Snapshots cannot rule out rapid oscillation between samples; paused simulator
values may stay unchanged even while the local capture timestamps advance.

The tools and their regression checks are development files, not package
payload. The installed aircraft does not need updating to use this tool.
Run decoder checks without MSFS:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tests\msfs-telemetry.tests.ps1

UNOWNED NATIVE FAILURE TEST - READ-ONLY PREPARATION
For a Classic ramp preflight with no failure injection or recovery:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Test-MsfsUnownedFailurePreflight.ps1
The preflight rejects unresolved or invalid prior test journals, a simulator
process change, stale or non-advancing snapshots, and an unsafe or already
failed baseline. It sends no failure event and creates no test journal.
The offline journal prototype requires two fresh, advancing snapshots with
matching guarded state at each transition, after the preceding journal stage.
This is not a live failure-test driver: a fresh snapshot cannot guarantee
that conditions remain unchanged, and the shared native failure bit cannot
prove that a concurrent independent failure is absent. Separate approval is
required before any test injection and again before any recovery toggle.
The MSFS 2024 SDK lists ENG FAILED as a read-only failure flag and
TOGGLE_ENGINE1_FAILURE / TOGGLE_ENGINE2_FAILURE as toggle events, not
source-specific recovery controls:
  https://docs.flightsimulator.com/msfs2024/retail/programming-apis/simvars/aircraft-simvars/aircraft-engine-variables/#ENG-FAILED
  https://docs.flightsimulator.com/msfs2024/retail/programming-apis/key-events/aircraft-miscellaneous-events/#TOGGLE_ENGINE1_FAILURE

CONTROLLED PUMP FAILURE TEST - INJECTION DISABLED
A live Classic ramp test set and cleared the pump flag, but LoVis did not
automatically clear its owned native engine failure. The failure and ownership
were cleared separately and verified. A subsequent change moved an XML comment
out of the shared controller's update code, keeping it in a single text node.
After deployment and restart, separately authorized Classic-only tests observed
the ownership marker clear and stopped-engine pump failures on each side set
and then automatically clear the pump, owned and native failure flags. This
does not establish precisely why the original test failed or validate other
failure scenarios. The shared template is also referenced by the retained Retrofit
edits; no Retrofit-specific files were changed or tested for this change.
The separate tools\Test-MsfsPumpFailure.ps1 retains its preflight and recovery
paths; further injection is disabled until explicitly authorized.
The read-only telemetry command above has no write or control capability.
Preflight/WhatIf does not inject a fault:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Test-MsfsPumpFailure.ps1 -Engine 1 -Run -WhatIf
A prepared -ObserveBoost mode requires a powered bus above 18 V and the
target boost pump initially off. It waits up to 120 seconds for the user to
turn the pump on, verifies the test fault remains set while the native failure
and ownership clear, then clears the test flag. Separately authorized
stopped-engine Classic tests verified this bypass on both sides. Further
injection is disabled pending explicit approval.
A separate -ObserveUnpoweredBoost mode checks that the target switch is on
with bus voltage at or below 18 V and that the test pump and owned native
failure remain set. Classic stopped-engine tests passed on both sides at 0 V:
the switch was on but the pump-on indications were off. Voltages near the
18 V threshold and a boost-on input with insufficient voltage remain untested.
The prepared -ObserveOverhaul mode monitors both engines' reset values while
an owned pump failure is active. An initial Classic attempt timed out and
cleared the test fault before a later EFB overhaul reset engine health.
Subsequent separately authorized tests on each side verified that overhaul
cleared an active pump failure and the owned native failure. Both engines
then restarted in a ramp check. The active-fault tests do not establish that
an unowned native failure is retained.
Guard regression checks require no simulator:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tests\pump-failure-test-guards.tests.ps1
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tests\overhaul-test.tests.ps1

The test, when re-enabled, is limited to one engine-driven pump failure at a time,
with both engines stopped, boost off, parking brake set, Classic loaded and
simulator time advancing. Powered boost bypass on both sides was live-validated;
unpowered switches were also checked at 0 V. Active pump-fault overhaul
cleanup was verified on both sides; ice, plug fouling and native failures
from other sources remain untested. The tool requires explicit confirmation,
records an unresolved recovery journal before writing, attempts to restore the
test flag, and verifies both LoVis-owned and native failure bits clear.
Closing MSFS, changing aircraft, a crash or interruption may prevent cleanup.
If cleanup is not verified, do not fly; retain the recovery journal and resolve
the fault before continuing. Recovery is restricted to the same MSFS process,
aircraft title, stationary ramp and stopped engines. After an MSFS restart,
manual investigation is required. A concurrent independent failure using the
same flag cannot be distinguished reliably; never clear another source's fault.
Testing can produce simulator/logbook side effects that cannot be undone by
clearing the injected flag.

The separate tools\Test-MsfsCombinedFailure.ps1 tests simultaneous pump and
engine failures with powered boost and both engines stopped. It journals
and restores both test flags; version 2 combined-test journals must be
recovered with this tool, not the pump-only tool. Separately authorized
Classic tests passed on both sides: boost bypassed the pump failure without
masking the separate engine failure. Further injection is disabled pending
explicit approval.
Guard and simulated cleanup checks require no simulator:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tests\combined-failure-test.tests.ps1

================================================================================
ENGINE INTEGRATION UPDATE - AWAITING MSFS VALIDATION
================================================================================
The default aircraft, Duckworks, engine-start companion, castering/icing
companion and LoVis remain separate packages. No engines.cfg or third-party
package was edited for this update.

Current live validation scope: CLASSIC ONLY. The shared cowl-airspeed and
takeoff-RPM wear changes also apply to Retrofit; Retrofit live testing is
deferred. The Classic hydraulic animation's missing RPN closing brace was
corrected before the later shared-pressure trial described in Modification 6.

* SHARED THROTTLE CONTROL
  - ModelBehaviorDefs\LovisDC3\Engines.xml retains Duckworks throttle inputs,
    cockpit dragging and animations, replacing its periodic throttle writer
    with one LoVis controller per engine at 25 Hz.
  - LOW blower scaling (0.6798), carb-icing loss and fouled single-magneto
    loss now multiply together. Separate icing/fouling throttle writers were
    removed; an intended penalty must not increase the normal blower command.
  - Existing icing/fouling thresholds and penalty magnitudes are unchanged.
  - Classic stopped-engine ramp check: with both pilot levers near 40%, LOW
    produced about 27.2% native throttle on both sides. Selecting HIGH on
    either side produced about 40% on that side while the other stayed LOW.
    Four one-second samples per condition were stable; faster oscillation
    and fault penalties remain unverified in MSFS.
  - With LOW selected and engines stopped, moving each pilot throttle to
    about 50% individually left the opposite throttle at idle. This was
    checked separately using hardware throttle control and cockpit levers.
  - At full-forward pilot input, each engine individually produced 100%
    native throttle in HIGH and about 67.98% in LOW, with the opposite
    throttle idle. HIGH endpoints were checked using both cockpit levers
    and hardware throttles.
  - Each hardware throttle was also checked individually in HIGH at about
    50%, producing about 50% native output while the opposite stayed idle.
    Both throttles were returned to idle and both blowers to LOW. These
    samples do not verify continuous travel.
  - Running-engine ramp check, one engine at a time in LOW: near 1200 RPM,
    left pilot input 19.45% produced 13.23% native throttle and right input
    19.84% produced 13.49%; the other engine was stopped with throttle idle.
    Four one-second samples per side were stable; other running conditions
    and faster oscillations remain unverified. Both engines were shut down.
  - At low power with one engine running at a time, fixed pilot input
    produced left LOW/HIGH/LOW outputs of 10.77%/15.84%/10.77% and right
    outputs of 10.24%/15.05%/10.24%. The opposite engine remained stopped.
    HIGH output was stable over four one-second samples per side; this does
    not validate faster transients or other power settings.

* SINGLE OIL-CONSUMPTION OWNER
  - LovisPersistence.js owns oil consumption: 0.30 US gal/hr per running
    engine at 2000 RPM, proportional to RPM, doubled below 75% engine health.
    The duplicate XML oil-consumption loop was removed.
  - This restores the intended existing rate; it is not a newly validated
    real-engine consumption specification. Servicing and storage remain.
  - Classic ramp checks, one engine running at a time for about 303
    simulation seconds: left averaged 1252 RPM and consumed 0.01568 US gal
    versus 0.01578 expected; right averaged 1231 RPM and consumed 0.01539
    versus 0.01552 expected. The stopped engine's oil was unchanged in
    each check. The degraded-health rate remains unverified.
    After the right shutdown, plug fouling read 1.52%; it was not reset.
  - After restarting MSFS, both oil quantities and right plug fouling
    reloaded to their stored precision. EFB servicing restored both oils to
    29.0 US gal and the battery from 39.26% to 100%, without clearing the
    fouling. Hydraulic fluid was already full, so its refill was not tested.
  - Classic cruise check over 604.9 simulation seconds, sampled every five
    seconds: left averaged 2041 RPM and consumed 0.05150 US gal versus
    0.05143 expected; right averaged 2037 RPM and consumed 0.05142 versus
    0.05135 expected. Both engines had ENG fault bit 2 before this interval;
    no native or LoVis engine failures were active during the samples.
    The EFB log subsequently showed COWL1_IAS and COWL2_IAS entries,
    including displayed values of 165-173 mph IAS, confirming that the former
    cowl airspeed rule triggered on both sides. Flaps were moved to TRAIL
    before the oil measurement. After landing, a user-authorized engine
    overhaul cleared both squawks and restored engine, propeller and
    generator health to 100%; native failure flags remained clear.
  - In a subsequent Classic flight, each throttle responded independently
    to small cruise adjustments. Both cowl selectors were OPEN for six
    samples at 158.9-160.2 mph IAS, with no new squawks or accelerated wear
    observed in those samples. This attempt did not reach the former
    >161 mph IAS trigger; a later brief above-threshold check is noted below.
    The EFB logged PROP1_RPM:2698 after departure, and no new entries were
    reported at the later cruise check. After landing, native and LoVis
    engine-failure flags were clear, the left PROP squawk remained, and
    left/right plug fouling read 6.09%/0%. The left fouling's cause and
    onset are unknown. This flight preceded removal of the takeoff-RPM
    timer described below.

* TAKEOFF-RPM WEAR
  - Removed the shared rule that degraded propeller health and logged PROP
    after its >2650 RPM timer exceeded 90 seconds. Dakota IV R-1830-90C
    Pilot's Notes, PDF page 32, list 2700 RPM at the specified takeoff
    rating with a five-minute limit. That military installation and its
    100-octane fuel are not automatically identical to the simulator.
  - Candidate replacement: each running engine accumulates simulated time
    above 41 inHg in LOW or 40 inHg in HIGH. After 300 seconds it loses
    0.04 percentage points of engine health per excess second, sets the ENG
    fault and logs the first exceedance. Only excess time is charged. These
    pressure gates, wear rate and recovery are simulator assumptions, not
    certified power ratings. Exposure remains through brief power reductions;
    five continuous minutes at or below the applicable gate reset it. Engine
    stop or owner reload also resets it; exposure is not persisted. Pausing
    does not advance it. The EFB engine diagnostics display exposure and CHT
    takeoff/shutdown references using native CHT; they do not inhibit controls.
    The unsupported altitude-based HIGH-blower wear rule has been removed.
    Do not intentionally exceed limits for a live test.
    Both variants are offline-tested, not yet live-validated.
  - This is not permission to exceed applicable operating limits. Propeller
    wear begins after five continuous seconds above 2750 RPM, at 0.08 health
    points per excess second. The 50-RPM tolerance accommodates observed
    full-forward indication overshoot; it does not change the 2700-RPM rating.
    The tolerance, delay and wear rate are modeled assumptions;
    time resets at or below 2750 RPM or on owner reload. Existing squawks,
    wear and log entries are preserved.
    Both variants use the shared rule; Retrofit live checks are pending.
  - A subsequent Classic takeoff sampled about every two seconds showed both
    engines above 2650 RPM for approximately 36.7 seconds between adjacent
    above-threshold samples, with maxima of 2724/2729 RPM. Prop health stayed
    99.939%/100%; the existing left PROP bit remained and no new fault bits
    appeared. This did not exercise the removed 90-second condition live.
    After landing, modeled plug fouling read 13.68%/12.16% left/right;
    its cause and onset were not continuously sampled. Nothing was cleared.
  - In the same flight, five samples spanning about 4.2 simulation seconds
    showed both cowl selectors OPEN at 162.33-162.46 mph IAS. Engine health
    changed by approximately 0.000067 percentage points per side, consistent
    with normal runtime wear; ENG bits remained clear and no new EFB entries
    were reported. The retained physical animation was not independently
    verified; both selectors were returned to TRAIL.

* ENGINE FAILURE AND OVERHAUL RECONCILIATION
  - One controller per engine combines engine failure, fire, and engine-driven
    pump failure without powered boost assistance. Boost cannot bypass an
    engine failure or fire. The inherited overheat counter now latches a
    LoVis failure instead of repeatedly toggling the native failure. It only
    accumulates while the engine is running, so residual heat in a stopped
    engine does not immediately undo an overhaul.
  - Engine overhaul also resets inherited overheat counters.
    Native failures applied by LoVis clear on the next controller update
    once no LoVis failure cause remains.
  - Pre-existing/unowned native failures are NOT cleared by overhaul or boost.
    Overhaul records "UNOWNED NATIVE FAILURE RETAINED" in the maintenance log;
    clear the originating simulator/tool failure separately.
  - Ownership is local to the loaded aircraft session. MSFS exposes a shared
    failure bit: concurrent external injection while LoVis owns that same
    failure cannot be distinguished reliably.

Install the complete updated LoVis package, INCLUDING ModelBehaviorDefs.
Keep the companion packages installed and the confirmed load order unchanged.
Do not copy only the Classic interior XML file. Tests are development files and
are not listed in layout.json.

Power ratings, CHT limits, the retained immediate overspeed threshold and
damage rates, starting/mixture calibration and propeller tuning have NOT
been retuned in this batch. The wider review findings are not all resolved.
Run the focused checks added to the Master Flight Test Protocol before using
the full flight protocol as an acceptance gate.

Developer regression check (Node.js built-in test runner):
  node --test tests\engine-integration.test.cjs
On this workstation without standalone Node.js, use PowerShell:
  $env:ELECTRON_RUN_AS_NODE='1'
  & "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe" --test tests\engine-integration.test.cjs
The automated checks currently exercise Classic wiring, template RPN and
JavaScript with mock SimVars/events; they do not test Retrofit or establish
native MSFS engine response.

================================================================================
DOUGLAS DC-3 MODIFICATION 1: 24-HOUR ZULU CLOCK
================================================================================
Target System  : Cockpit Analog Clock (GAUGE_ndl_clock_*)
Description    : Panel clock updated to indicate Zulu (UTC) simulation time 
                 rather than Local simulation time at the aircraft's location.
                 Covers 12-hour, 24-hour, minute, and second hand animations.


================================================================================
DOUGLAS DC-3 MODIFICATION 2: DUAL ENGINE-DRIVEN PNEUMATIC DE-ICER LOGIC
================================================================================
Target System  : De-Icing Pressure Indicator (GAUGE_ndl_eng2_HydPress)
Component ID   : Lovis_Deice_Boot_Cycle_Overrides (Appended to interior XMLs)
Aircraft Variant: Aeroplane Heaven Douglas DC-3 / C-47 (Classic & Retrofit)
Framework      : Microsoft Flight Simulator (MSFS) XML Model Behavior 
Gauge Face      : 7.5 - 8.5 PSI green arc; 9.0 PSI redline

--------------------------------------------------------------------------------
1. SUMMARY OF OVERHAUL
--------------------------------------------------------------------------------
This component models the de-icer pressure indication from the structural
de-ice switch and engine RPM. It is a gauge animation, not a custom pneumatic
manifold or distributor simulation.

The American Airlines DC3-277B handbook (printed pages 157-160) describes
Goodrich de-icer shoes supplied through an Eclipse M3354 distributor, with
five stages per 40-second rotation. That Wright-powered installation is a
reference comparator, not confirmation of the P&W-powered simulator fit.

--------------------------------------------------------------------------------
2. COMPONENT LOGIC & SYSTEM MECHANICS
--------------------------------------------------------------------------------
* GAUGE SWITCH GATE
  The indication is gated by 'A:STRUCTURAL DEICE SWITCH', which LoVis now drives
  from the DE-ICER BOOT VALVE lever (the former fuel crossfeed lever on the
  pedestal); the overhead airframe de-ice switch became PITOT HEATER AFT. With
  the valve OFF, this gauge model reads 0 PSI; it does not establish actual
  manifold pressure.

* TWO-ENGINE RPM PROXY
  The code uses the higher engine RPM to estimate the gauge indication. This is
  not a model of pump flow, check-valve behavior, or pneumatic redundancy.

* DYNAMIC THROTTLE SCALING
  The fixed, snapping steps from earlier iterations have been replaced with a 
  true sliding mathematical formula. The raw engine RPM is parsed, registered, 
  and divided by a scaling factor to cleanly translate engine rotation into 
  physical air pressure:
  
  - Low Idle Range (< 600 RPM) : 0 PSI (Insufficient rotational speed)
  - Flight Idle (~1000 RPM)    : ~3.7 PSI (Needle idles below target green arc)
  - Cruise Power (~2100 RPM)   : ~7.9 PSI (Needle centers perfectly in green arc)

* GAUGE REDLINE CAP
  The indication is capped at 8.0 PSI, below the cockpit gauge's redline.
  This display cap does not simulate a pressure-relief valve.

* EIGHT-SECOND GAUGE STAGE PROXY
  The R8 handbook describes five stages in a 40-second distributor rotation.
  An even stage spacing implies an 8-second interval; the XML uses that interval
  for a gauge-only pulse on the global simulation clock, not a phase-locked
  distributor cycle. The pulse dips 1.5 PSI (15 animation steps) for 1.2 seconds.
  Its amplitude and duration are provisional, and the gauge animation does not
  sequence boots or prove inflation or ice removal.

--------------------------------------------------------------------------------
3. CURRENT DE-ICING GAUGE XML
--------------------------------------------------------------------------------
<Component ID="Lovis_Deice_Boot_Cycle_Overrides">
    <UseTemplate Name="AH_GT_Part_Anim">
        <ANIM_NAME>GAUGE_ndl_eng2_HydPress</ANIM_NAME>
        <ANIM_CODE>
            (A:STRUCTURAL DEICE SWITCH, bool) if{
                (A:GENERAL ENG RPM:1, rpm) (A:GENERAL ENG RPM:2, rpm) max s0
                l0 600 &gt; if{
                    l0 26.5 / 90 min
                    (E:SIMULATION TIME, seconds) 8 % 1.2 &lt; if{ 15 - }
                    0 max
                } els{
                    0
                }
            } els{
                0
            }
        </ANIM_CODE>
        <ANIM_LENGTH>200</ANIM_LENGTH>
        <ANIM_LAG>15</ANIM_LAG>
    </UseTemplate>
</Component>

--------------------------------------------------------------------------------
4. ANIMATION SCALING MATRIX
--------------------------------------------------------------------------------
The 3D needle asset uses a complete linear range over an ANIM_LENGTH of 200, 
where 10 animation index steps represent exactly 1.0 PSI on the physical face:
- 0 Steps   = 0 PSI   (Gauge Bottom Left)
- 75 Steps  = 7.5 PSI (Green Operational Arc Minimum)
- 80 Steps  = 8.0 PSI (Green Operational Arc Target)
- 85 Steps  = 8.5 PSI (Green Operational Arc Maximum)
- 90 Steps  = 9.0 PSI (Redline; normal proxy is capped at 80 steps)
- 100 Steps = 10.0 PSI(Vertical Index Line)


================================================================================
DOUGLAS DC-3 MODIFICATION 3: SPERRY DIFFERENTIAL SUCTION INDICATION
================================================================================
Target System  : SPERRY_gauge_vacuum_needle
  - Earlier ground-validated candidate: the Sperry "DIFF. GAGE" uses the Duckworks native
    SUCTION PRESSURE minus 0.90 inHg, bounded below at zero. Below 1,400 RPM
    of the faster engine, a provisional RPM-dependent cap approximates the
    requested idle response: 1.5 inHg at 500 RPM, 2.5 at 800, 3.25 at 1,000,
    and 4.0 at 1,400. Values between these points are interpolated. At higher
    RPM there is no fixed gauge cap; native suction still determines the
    indication. Both AP hydraulic controls are independent of this display.
  - This is a display approximation, not measured pump or regulator physics.
    A high native suction can show above green, but the configured native
    maximum and the 0.90 offset do not guarantee an over-range indication.
  - The independent Classic-servo candidate now reaches 3.75 at 1000 RPM
    and caps maximum at 5 inHg, using one shared gauge/EFB LVar. This follows
    the primary Sperry manual's 3.75-5 normal range but is not live-validated.
    Retrofit retains the earlier formula; preceding observations remain
    evidence about that earlier candidate only.
  - A C-47B reference checks 3.75-4.25 inHg at about 1,000 RPM with the
    pedestal engaging lever off; the exact simulated installation is not
    established. The pilot estimates the gauge's green arc at 3.25-5 inHg.
  - With either engine alone near 1,000 RPM, native suction measured 4.90
    inHg. The earlier installed candidate used an incorrect RPN register store:
    the pilot observed the needle at 8 near 1,410 RPM. On retest of the
    corrected candidate, the pilot read approximately 2.5 at 819 RPM, 3.1 at
    1,000 RPM and 4 at 1,390 and 1,475 RPM; native suction was 4.90 inHg.
    The EFB estimate was 2.58 and 3.25 at the first two points respectively.
    At idle, changing the panel AP hydraulic valve and pedestal lever with AP
    master off produced no observed gauge change; suction stayed at 4.90.
    After normal shutdown native suction was essentially zero and the pilot
    reported a zero reading. Flight and AP-engaged behavior remain unverified.
    The candidate does not change native suction, de-icing, AP engagement or
    instrument supply. The separate GAUGE_ndl_SUCTION behavior remains unchanged; no
    matching animation was found in the available Duckworks cockpit models.


================================================================================
DOUGLAS DC-3 MODIFICATION 4: DC GENERATOR INDICATIONS & VOLTMETER
================================================================================
Target Systems : GAUGE_ndl_ampsB (Left), GAUGE_ndl_ampsA (Right), GAUGE_ndl_volt
Component ID   : Lovis_Electrical_Overrides & Lovis_Wear_And_Servicing
Scope          : Classic cockpit changes; Retrofit remains on its prior behavior.

* INDICATORS
  - The Classic ammeters use native bus loads plus the modeled charging share,
    clamped to the -80 to +80 animation range. These are approximate indications,
    not independently verified generator output.
  - The Classic voltmeter displays modeled SHIP voltage or native voltage
    with an external source, clamped to the 0-30V dial. Validation is pending.
  - The remaining wear-adjusted 1,150 RPM LoVis online threshold is an
    approximation for custom state and charging, not native relay cut-in.


================================================================================
DOUGLAS DC-3 MODIFICATION 5: INSTRUMENT RPN SYNTAX CLEANUP
================================================================================
Target Systems : GAUGE_ndl_eng1_oiltemp, GAUGE_ndl_eng2_oiltemp, GAUGE_ndl_vsi
Description    : Removed stray '} els{' RPN stack artifacts left in the stock 
                 code for both Engine Oil Temperature gauges and the Vertical 
                 Speed Indicator, ensuring clean full-range needle travel.


================================================================================
DOUGLAS DC-3 MODIFICATION 6: DUAL-ENGINE HYDRAULIC REDUNDANCY, STANDPIPE RESERVE,
                             RELIEF BYPASS WEAR & RESERVOIR SIGHT GLASS
================================================================================
Target Systems : GAUGE_ndl_eng1_HydPress (AP Hydraulic), GAUGE_ndl_total_HydPress,
                 hydsightball_anim (Hydraulic Reservoir Sight Glass)
Component ID   : Lovis_Hydraulic_Overrides (Appended to interior XMLs)

STATUS — 2026-11-26: The hydraulic logic described below is historical and is
superseded by the [HYDRAULICS_SYSTEM_EX1] prototype. Candidate v21, including
the gauge, elapsed-time cowl changes, startup-pressure cowl calibration and
flight-state overlay and the exact-detent follow-up described below, has been
loaded for Classic testing.
The complete system is not validated. Current assumptions and limits:

* The prototype has named engine-driven pumps, a manual pump, a shared reservoir,
  accumulator, and connected landing-gear, flap, brake, cowl-flap, and wiper
  actuator components. The workspace uses the native main-flap actuator
  pressure as a shared user-pressure approximation; the sight glass uses an
  estimated reservoir quantity combining the maintenance reserve and native
  displacement. The old synthetic pressure,
  consumption, cold-viscosity, wear, and pressure-per-stroke calculations have
  been removed from the hydraulic pressure source.
* Classic PaxLeftDoor workspace candidate: the two existing needle meshes now
  have separate animations. The aft gauge displays shared system pressure; the
  forward gauge approximates gear down-line pressure. UP vents the indicated
  down-line pressure, DOWN connects it to system pressure, and NEUTRAL retains
  the last indicated pressure. The cockpit selector has UP, NEUTRAL and DOWN;
  DOWN/NEUTRAL are accessible with the latch locked, while cockpit UP requires
  the latch to be unlocked. External simulator commands can bypass that cockpit
  latch gate.
  External two-position gear commands still command the native gear and select
  UP or DOWN when the native handle changes. Repeating an unchanged external
  command cannot be detected by the native-handle watchdog. The down-line
  indication does not simulate leaks, expansion or sag. A workspace candidate
  routes the main and hand-pump feeds through a gear-only valve, closing it in
  NEUTRAL and opening it in UP or DOWN. Whether this stops native gear travel
  and leaves autopilot behavior unchanged has not been tested in MSFS.
  The Classic selector initializes to
  NEUTRAL for all starts without changing the native gear handle; initial
  down-line indication is approximated from system pressure for a gear-down
  start and zero for a gear-up start. The Retrofit cockpits now use the same
  three-position selector (superseding the earlier native two-position
  Retrofit selector).
  Candidate Classic lights: with indication power, green requires both main
  gear down and selector NEUTRAL; red indicates transit/asymmetry or a
  non-NEUTRAL selector; both are dark when fully up and NEUTRAL. Red for a
  fully up gear with the selector still UP is an assumed selector indication.
  The horn sounds, subject to its existing battery and mute switch, when
  either gear is not down and either throttle is below 20%, or when both are
  down but the selector is not NEUTRAL. Retrofit now uses the same light and
  horn logic. Retrofit has not yet been checked in MSFS.
  Do not rely on neutral
  travel isolation or assume the selector/indications are validated. The first
  v28 live check showed the selector update did not initialize; the workspace
  moves its template into a component; v29 initialized on the ground. V30
  exposes the selector with a latch gate for UP. In a Classic ground test,
  NEUTRAL held the gear indication at 14.5 PSI while hand pumping raised system
  pressure to 273.6 PSI; DOWN brought the gear indication to 273.6 PSI.
  NEUTRAL then held 273.6 PSI as system pressure rose to 685.3 PSI; the user
  confirmed the aft system gauge read higher than the forward gear gauge.
  Selecting DOWN brought both readings to 685.3 PSI and the user confirmed
  the gear needle rose to match. The latch remained locked, both wheels down,
  and maintenance reserve and health unchanged. The user later reported that
  the locked latch permits DOWN and NEUTRAL only, while unlocking it permits
  all three selector positions. A subsequent snapshot showed the latch locked,
  selector in NEUTRAL and both wheels down. A later airborne v30 UP/DOWN
  cycle was visually confirmed: the gear indication reached zero on UP and
  followed system pressure on DOWN. Gauge calibration, neutral travel
  isolation and other input bindings remain unverified.
  In a subsequent parked valve-candidate test, NEUTRAL closed the gear valve.
  With the star valve open, about nine hand-pump strokes raised shared pressure
  to 275 PSI while the gear feed output read zero and the native gear actuator
  14.5 PSI. DOWN reopened the valve and both the feed and native gear actuator
  matched system pressure. Returning to NEUTRAL closed the valve again: the
  indicated gear pressure remained about 275 PSI, but native actuator pressure
  fell to 14.5 PSI. Thus the indication is trapped synthetically, not native
  trapped actuator pressure; gear motion and up-hold behavior remain unverified.
  A fresh cold start with the updated selector initialized NEUTRAL and both
  wheels down. With DOWN selected and the star valve closed, a separate parked
  capture showed direct hand-pump pressure reaching the gear feed and actuator
  while accumulator pressure remained unchanged. Runway and airborne startup
  initialization remain untested.
  In a supervised flight, NEUTRAL stopped retraction only after roughly
  12-14 percentage points of additional travel over several seconds. During
  one extension test, the gear continued all the way down after NEUTRAL was
  selected near the end of travel. DOWN restored the gear; the pilot secured
  the latch. This candidate does not provide immediate neutral hold.
  A new workspace-only candidate also isolates the gear actuator's return
  line in NEUTRAL, reopening it in UP or DOWN. This is intended to improve
  the stop; its effects on gear travel, trapped pressure and normal operation
  are untested in MSFS.
  Other
  Classic cockpit model variants and Retrofit retain their shared animation.
* Approximation, partially checked in MSFS: the estimated sight
  quantity is clamp(10 * maintenance reserve / 100 + native quantity in US qt
  - 10.4, 0, 13). The 10.4-qt reference is the assumed 80%-filled cold FLT
  reservoir, not a measured physical calibration. At that reference, 100%,
  70% and 30% reserve indicate 10, 7 and 3 qt. Native fluid moving into or
  back from the accumulator and other components adjusts the estimate; it is
  not a conservation model. Running presets start at 60% native fill and
  therefore indicate approximately 7.4 qt at 100% reserve.
  Until persistence is ready, the estimate falls back to native quantity.
  The Classic passenger sight glass, engine-pump suction cutoff, hand-pump
  empty check and autopilot low-fluid checks use this estimate. Other cockpit
  sight-glass mappings remain uncalibrated. The EFB separately labels the
  estimate, native reservoir and persisted maintenance reserve. Line service
  restores the reserve and hence the estimate, but does not refill the native
  reservoir. In particular, if native fluid is exhausted, service cannot
  restore native pump supply. Live behavior, restart persistence and the
  effects of low fluid must be tested before relying on this approximation.
  In a Classic parked check, 100% maintenance reserve and 80.0026% native
  fill produced an estimated 10.00 qt; the pilot confirmed top-arrow alignment.
  Eight hand-pump strokes with the star valve open raised accumulator pressure
  to 283 PSI, lowered the estimate to 9.15 qt and left reserve at 100%; the
  pilot observed the ball between the arrows. The valve was returned closed.
  Two guarded attempts to set a reduced maintenance level were refused by a
  temporary test's clock guard; reserve remained 100%. The test package was
  removed and the approximation restored. Live service after a loss and
  low-fluid effects have not been verified.
  The SDK lists reservoir
  quantity as read-only but reservoir percent as writable by name; initial fill
  is also configurable in the FLT file. A guarded SimConnect request to increase
  the named percent by 0.001 reported no error but changed neither percent nor
  quantity; the original readings and maintenance fields remained unchanged.
  A second request using index 1, whose initial percent and quantity matched the
  named reservoir, likewise had no observable effect and left both readings
  unchanged. Neither SimConnect write path is validated for servicing or restoration:
  https://docs.flightsimulator.com/msfs2024/flighting/programming-apis/simvars/aircraft-simvars/aircraft-system-variables/
  A temporary v37 diagnostic was prepared to test an in-cockpit RPN setter
  with a 12.303-mL increase and automatic restoration. The simulator became
  unresponsive after reload; the live harness timed out on its initial
  snapshot, before sending a probe request. This did not test the setter
  and does not establish the diagnostic as the cause of the lockup.
  The diagnostic was removed and all 50 working v36 package files restored
  and hash-verified through Community. Native refill/persistence remains
  unresolved; the temporary diagnostic must not be treated as a working
  service implementation.
  A subsequent v39 temporary WASM diagnostic used the SDK Vars API to set
  the named native reservoir percentage by 0.001 while safely parked. The
  module heartbeat and clock advanced, and the setter returned no error;
  after one second the reservoir still read 0.8000299 / 9.842769 L rather
  than the requested 0.8010299 / approximately 9.855072 L. The original
  readings and maintenance reserve/health/faults (100/100/0) were unchanged
  afterward. Thus this named Vars API path, like the earlier SimConnect
  paths, has not provided a working refill. This is an observed limitation,
  not proof that every possible MSFS write path fails. The temporary WASM
  module was removed after testing; all 50 v36 files were restored and
  hash-verified through Community, without changing maintenance records.
  A separate, gated service reservoir and pump was investigated as a
  possible native-fluid transfer path. The SDK describes fluid moving between
  connected components and pump relief lines returning to reservoirs, but
  does not establish that this particular two-reservoir topology will work.
  Automatically generated return lines, isolation when inactive, conservation,
  refill cutoff, and restart persistence must be verified before integration.
  An isolation-only v40 candidate added an inactive manual service pump,
  separate supply and closed suction/delivery valves. On the parked Classic
  aircraft with engines off, a 15-second read-only check showed both valve
  targets closed and the pump off; main and supply reservoirs stayed near
  9.8443 L and 4.0003 L, respectively. Maintenance fluid, health and faults
  stayed at 100/100/0. This does not establish powered-flight isolation,
  transfer, conservation, service cutoff or persistence.
  A subsequent guarded single-pulse v41 diagnostic increased the main reservoir
  from 9.844339 L to 9.855405 L, while the separate supply decreased only
  from 4.000299 L to 3.999981 L. The service pump quantity also changed, and
  the main reading continued to rise briefly after the valve targets closed.
  The diagnostic therefore reported unverified transfer: the readings do not
  demonstrate supply-to-main conservation. The valves and pump were observed
  closed/off afterward, and maintenance fluid, health and faults remained
  100/100/0. Further investigation must account for connected and automatically
  generated lines; do not treat the reservoir increase as a working refill.
  The diagnostic was removed with MSFS closed and the 50-file v36 package
  restored and hash-verified through Community.
  A supply-only transfer cannot restore a saved quantity below the FLT
  initialization level; persistence also needs a validated way to remove or
  redistribute native fluid and must account for accumulator displacement.
  The current cold-start quantity is about 9.84 L, already above the
  approximately 9.46 L (10-US-qt) placard level; a small transfer probe would
  test the mechanism, not demonstrate a correctly serviced aircraft.
  https://docs.flightsimulator.com/msfs2024/retail/content-configuration/cfg-files/system/hydraulics-system-setup-information/
  https://docs.flightsimulator.com/msfs2024/retail/content-configuration/cfg-files/system/modular-hydraulics-system-information/
* User-selected 875 PSI pump target is an implementation choice to keep the
  indication in the cockpit's 675-925 PSI green arc, not a universal DC-3 setting.
  The cited Ground Training Manual gives a 950 +/- 50 PSI regulator for its
  aircraft. Other versions/references differ. The Ground Training Manual's
  2-US-gallon/minute-at-1500-PSI positive-displacement-pump statement does not
  clearly say whether that flow is per pump or total and gives no RPM. The
  prototype uses 63 mL/s per engine pump as an even split of 126 mL/s combined;
  this is only an explicit assumption. 1500 PSI is not used as normal pressure.
  Separate non-return delivery lines prevent the SDK's merged line inputs from
  directly connecting the two pump outputs; runtime behavior remains unverified.
  Flap actuator liquid consumption is provisionally 20 mL; this is a tuning
  value, not a measured flow rate or aircraft specification.
* The Ground Training Manual p.64 says system pressure normally fluctuates
  during gear, flap or brake operation, without quantifying the fluctuation.
  In an earlier powered ground flap trial, the shared pressure signal varied
  by less than 1 PSI during each 25% extension and retraction. The later
  airborne gear trial recorded only accumulator pressure, not the shared
  indication. A later V30 ground trial with both engines at roughly 1,137/1,153
  RPM moved the flaps to 15.4% and back: system pressure dropped from 718.3
  to 692.0 PSI on extension and from 701.7 to 675.7 PSI on retraction. The
  user observed a small needle movement. A v30 airborne gear cycle produced
  approximately 14-18 PSI dips in the system indication.
  The new workspace candidate adds indication-only dips during actual gear or
  flap movement: up to 90 PSI for gear and 50 PSI for flaps, in addition to
  native pressure changes. They rise at 80 PSI/sec, recover at 40 PSI/sec,
  add together when both move and are limited to 25% of native pressure.
  These are visual tuning assumptions, not measured DC-3 values. The Classic
  gear down-line follows this displayed pressure in DOWN and retains it in
  NEUTRAL. Native actuator pressure and the AP interlock are unchanged. This
  candidate was installed as v31. During a pilot-operated partial flap
  cycle (maximum 21.77%), the indication reached about 571 PSI from a
  631-PSI baseline, then recovered; the pilot initially did not notice the
  change. In a subsequent assistant-commanded 10% repeat, the displayed
  system indication fell from approximately 676 to 591 PSI, while the
  gear down-line signal was about 592 PSI at the minimum. The pilot confirmed
  both needles dropped. Both flaps returned up, the gear stayed down, and
  hydraulic health and fault flags were unchanged during the recorded
  repeat. During a subsequent airborne v31 gear test, speed exceeded the
  guard before full retraction and the guard returned both main gear down.
  System indication fell from about 857 to 752 PSI; the gear indication
  went to zero on UP and followed the system on recovery DOWN. The pilot
  confirmed both responses. Health and fault flags stayed unchanged and
  maintenance reserve fell from 84.965% to approximately 81.4% after
  recovery. A subsequent uninterrupted v31 cycle at about 127-130 mph
  retracted in 11.4 seconds and extended in 5.2 seconds. System indication
  reached about 752 PSI, and the pilot confirmed the gear needle went to
  zero and the system needle dropped and recovered. Both gear ended down and
  the latch was locked. Health and fault flags were unchanged; reserve fell
  from 81.403% to about 76.865% after the cycle. Absolute needle calibration
  remains unverified.
  The Classic PaxLeftDoor LOD00 handle's sideways animation is separate from
  its UP/NEUTRAL/DOWN swing. A workspace candidate places it toward the copilot
  in NEUTRAL and toward the aisle in UP and DOWN, following the pilot-provided
  gate sequence. This is a visual approximation; selector commands and neutral
  hydraulic limitations remain unchanged. Other models and LODs are unchanged.
  Installed v34 was visually checked: NEUTRAL moves right and clears the
  fire-control door. A temporary visual-only UP check showed the handle left;
  both main gear stayed down, and the selector was restored to DOWN.
  Latch interaction and the complete airborne sequence remain unverified.
  The next workspace correction requires both main gear at 100% down for the
  green indicator. With indicator power available, red remains on whenever
  either gear is not fully down, including transit, fully retracted and
  asymmetric positions. Without power, neither light illuminates. Full-down
  position approximates the two down-lock microswitches; these are not
  independently simulated locks and are separate from the floor safety latch.
  Existing indicator power/dimming controls are unchanged.
  Current-model Classic sight-glass check: eight hand-pump strokes transferred
  about 1.205 L into the accumulator, raising it from 250 to 306 PSI while
  reservoir quantity fell from 79.7% to 69.9%. The pilot saw the ball move down
  between the top and middle arrows. Sixteen further strokes raised pressure
  to 603 PSI and lowered the reservoir to 48.2%; the ball was still between
  those arrows. Cowls stayed stationary, both gear stayed down, the star valve
  was restored closed, and maintenance reserve/health/faults stayed 100/100/0.
  This verifies movement, not arrow calibration. The placard's upper fill and
  middle refill marks apply with gear extended, flaps up, hydraulic pressure
  zero and accumulator at 250 PSI; the bottom mark is an anytime refill limit.
  Those marks must not be interpreted as a simple full-to-empty percentage
  scale. Named SimConnect reservoir-percent writes again had no observable
  effect, so the proposed temporary 100/70/40% display test did not run.
  Installed v35 includes a temporary sight-glass preview, disabled by default. It substitutes
  only the displayed reservoir percentage while parked with the parking brake
  set and both engines stopped, and expires after 30 simulation seconds.
  The controlled check will preview 10 US qt, then 7 US qt (100% and 70% of
  the servicing fill, not of the 13-qt native tank capacity). It does not alter
  native reservoir quantity, pressure, actuators or maintenance records.
  The existing animation calibration is retained so this test can expose
  misalignment; installing the preview is not itself a calibration fix.
  All 49 installed v35 package files were hash-verified; flight-model/state
  overlays and maintenance runtime were preserved.
  The subsequent v35 display-only test showed 10 qt slightly below the top
  arrow and 7 qt between the top and middle arrows. A longer endpoint test
  confirmed the maximum ball bottom at the top arrow and the settled minimum
  at the middle arrow. The original 61-keyframe animation travels only
  48.569 mm; it cannot reach the bottom arrow.
  The installed v36 Classic PaxLeftDoor LOD00 animation preserves those first 61
  keyframes and all existing model geometry/binary data, adding a separate
  3,216-byte animation buffer. A model-specific animation extends travel to
  160 mm, keeping the ball inside the glass. After reload, the user confirmed
  the bottom of the ball aligned with the top arrow at 10 US qt, middle arrow
  at 7 qt, and bottom arrow at 3 qt during three 25-second display-only holds.
  All 50 installed package files were hash-verified through Community after
  a full backup. Flight settings, original model binary and maintenance
  runtime were preserved. The preview disabled afterward; telemetry verified
  actual reservoir and maintenance state remained unchanged.
  Indication clamps at the visible top and lower limit (10 and 3 qt);
  quantities outside that range do not move the ball beyond its visible
  travel. The 7-qt middle and 3-qt bottom calibration are modeling assumptions,
  not independently verified manual marker quantities. Native reservoir,
  accumulator, pump, servicing and maintenance behavior are unchanged.
  Other Classic models, LODs and Retrofit retain their existing mapping.
  Allow 25 seconds for an extreme-to-extreme preview to settle before judging
  marker alignment. The override still expires after 30 simulation seconds.
* Ground Training Manual p.63 describes 13 US qt tank capacity, 10 qt above the
  standpipe for normal pumps and 3 qt emergency reserve; C47B Maintenance Manual
  p.402 describes 10 qt normal quantity (7 qt engine-pump supply plus 3 qt
  emergency reserve). The prototype uses one 12.303-L reservoir and separate
  suction lines: a reservoir-level-controlled engine suction valve approximates
  the 3-qt reserve, while the hand-pump suction remains connected. Its 23.0%
  close and 23.2% reopen thresholds use estimated quantity as a percentage of
  13 qt, approximating 3/13 with hysteresis; transient
  behavior and remaining usable fluid require simulator verification.
* Three cited references support 250 PSI dry-nitrogen accumulator precharge.
  C47B Maintenance Manual p.389 describes about 5 US qt liquid at 875 PSI.
  The SDK defines accumulator Capacity in mL at NormalPressure; this prototype
  therefore uses 4732 mL at 875 PSI, but that mapping and the accumulator's
  dynamics still require live simulator validation. The SDK's previous 0.5-L
  bench value was not a DC-3 specification.
  In a parked flap-cycling check, the pilot observed a sharp system-gauge drop
  near precharge. Snapshots showed about 271 PSI with 0.51 L in the accumulator,
  followed by 46.6 PSI system pressure with the accumulator empty at 250 PSI
  precharge, and then the 14.5 PSI system baseline. The transition was not
  continuously recorded. The pilot restored the flaps up using the hand pump;
  the star valve was closed and maintenance reserve and health stayed at 100%.
* The two star-valve paths are represented with named shutoff valves: closed
  selects a hand-pump-to-users line, and open selects a hand-pump-to-main-system
  line with accumulator. Manual-pump displacement and actuator liquid
  consumption are provisional tuning values, not manual data. The core
  hydraulic implementation is considered complete pending further flight
  testing; hand-pump effort, service and overhaul, fluid persistence, other
  cockpit variants and the right-cowl visual discrepancy remain follow-ups.
  The delayed gear NEUTRAL stopping behavior is accepted as-is. Gear and wipers
  retain a 675-PSI full-speed threshold (the green-arc lower edge). A flap
  candidate lowers its full-speed threshold to 500 PSI after slow ground
  operation; its 67.5-PSI DropPressure is unchanged. In a Classic parked
  test at 515-524 PSI actuator pressure, a half-extension and retraction each
  took about nine seconds, and the pilot reported normal speed and sound in
  both directions. This does not isolate the earlier sound issue or validate
  flight-speed relief. None is a measured DC-3 minimum. The cowl replay gate uses native actuator integrity,
  including pressure and integrity effects, rather than a fixed pressure threshold.
  An offline scheduler probe confirmed that v11 can batch multiple cowl callbacks
  before publishing, causing them to repeat a command from the same native
  position. The workspace revision instead advances cowl commands in the shared
  model behavior using elapsed simulation time, with a provisional 10-second
  full-integrity transit and slower motion at reduced integrity. This revision
  caps long update gaps at 0.25 s.
  Its stopped-engine cowl replay also requires the maintenance owner to be ready.
  The Ground Training Manual says emergency pump action is double-acting and
  describes the star-valve routing; full isolation has not been verified in MSFS.
  A direct-route stroke pressurized the main line after the pump stopped despite
  the system valve's closed target. In a later v14 charged-system trial, 18
  direct-route strokes peaked at 687 PSI while the accumulator remained at
  629 PSI / 3.993 L and the main-line output at 315 PSI. This supports
  accumulator isolation under those conditions. In a separate low-pressure
  test, 12 direct strokes peaked at 638 PSI on the branch and 645 PSI at the
  gear and brake actuators, while the accumulator remained at 270 PSI / 0.490 L
  and main-line output at 135 PSI. This also supports isolation with some stored
  fluid but does not explain the earlier main-line reading. After a reload,
  12 direct strokes with the
  accumulator empty produced up to 621 PSI on the direct branch and 619 PSI
  at the gear and brake actuators; the accumulator stayed at 250 PSI / 0 L.
  Main-line output briefly reached 100 PSI despite its closed feed valve and
  returned to 14.5 PSI. The source of that transient remains unexplained. The 18
  strokes were an isolation test, not a startup recommendation. The hand
  pump's per-stroke delivery is not specified in the cited source.
  Because the earlier bench's manual pump stayed active after a toggle, cockpit
  input now triggers only when the pump is inactive and the shared update turns
  an   active manual pump off after a provisional half-second pulse. This is not a
  calibrated stroke, and frame-rate dependence remains unverified.
  A first Classic live check with 126 mL/s displacement produced a maximum
  sampled main-line pulse of about 39 PSI and failed to charge the 250-PSI
  accumulator after repeated strokes. The candidate increases manual nominal
  displacement to 1500 mL/s as a testable approximation, not a measured pump
  specification. A second live check also failed to charge the accumulator.
  Because the SDK defaults pump liquid capacity to the displacement, increasing
  displacement also inadvertently increased modeled pump volume to 1500 mL.
  A subsequent candidate explicitly set 50 mL pump capacity, but also failed
  to charge the accumulator; the largest sampled main-line pulse was about
  31 PSI. With the installed v10 half-second pulse, repeated system-route strokes
  charged the accumulator from 250 PSI / 0 L to 690.5 PSI / 4.23 L, though many
  strokes were required and further tuning is needed. A v10 cowl cycle moved
  instantly without measured accumulator consumption. In v11 a guarded Classic
  right-cowl cycle moved progressively, activated its native actuator and returned
  closed. Accumulator pressure fell from 710 to 605 PSI and quantity from 4.294
  to 3.887 L. Reaching 95% open took about 21 seconds; closing took another
  24 seconds as pressure and integrity fell. In v13, 95% opening took 9.83
  simulation seconds and closing took 10.57 seconds; pressure fell from 689 to
  639 PSI. A separate OFF check held position without actuator flow, and TRAIL
  moved toward open without powered actuator flow. These are Classic tests, not
  proof of realistic transit calibration. At rest v11's shared pressure
  LVar matched the actuator and accumulator at 710 PSI; physical gauge display
  remains to be checked. Main-line output reported half the accumulator pressure.
  On v13, five system-route strokes charged the accumulator from 250 PSI / 0 L
  to about 273 PSI / 0.56 L, and eight to about 301 PSI / 1.12 L. Five strokes
  after the v17 reload similarly reached 273 PSI / 0.56 L. The 40-stroke
  test was intended to reach engine-range pressure, not to prescribe a normal
  startup procedure. A user-observed startup pumps roughly 5-10 strokes to
  approximately 250 PSI before engine pumps raise pressure. In a guarded CART
  right-engine start, the parked aircraft remained nearly stationary at about
  311 lb propeller thrust with the brake actuator at 266 PSI and both parking
  brake indications applied. Other restraints were not excluded; this is a
  limited observation, not proof of brake holding authority at 250 PSI.
  At approximately 300 PSI, a v13 right-cowl cycle reached 95% open in 69
  simulation seconds and closed in another 69; pressure declined to 290 PSI.
  This is much slower than the intended practical startup behavior. The
  v14 provisionally sets cowl full-speed pressure to 250 PSI while retaining the
  existing 67.5 PSI drop pressure. A 250-PSI reading alone does not prove stored fluid
  is available or brakes will hold. In v14, five system-route strokes raised
  the accumulator to 274 PSI / 0.58 L. The right cowl reached 95% open in
  approximately 9.5 simulation seconds and closed in another 10; pressure
  decreased to 265 PSI. The left cowl then opened to 95% and closed in about
  9.5 and 10 seconds, leaving 257 PSI. The maintenance reserve, health and
  fault bits were unchanged. This validates these sequential Classic cowl
  cycles, not simultaneous operation, brake holding or a historically measured
  cowl transit time.
  Earlier guarded CART starts stopped after brief combustion or about 55
  seconds; RPM and native mixture fell before the last engine stop. In a
  subsequent AUTO RICH test, sustained operation at about 929 RPM charged the
  accumulator from 289 PSI to a 541-PSI plateau, below the gauge green arc.
  A separate fast-idle test reached approximately 1,224 RPM, with pump
  pressure about 686 PSI and accumulator pressure 676 PSI, up from 481 PSI in
  about 68 seconds. A separate left-engine test with its existing logged engine
  squawk and no active engine or fuel-pump failure reached 676 PSI from 589 PSI
  in about 72 seconds; its pump read 680 PSI at 1,220 RPM. After the right
  test the accumulator retained 632 PSI / 4.00 L for about 61 seconds with
  consumers off. These tests demonstrate individual pump charging into the
  lower green arc at fast idle, not 875-PSI regulation or charging from empty.
  In a separate dual-engine test the accumulator rose from about 588 to
  676 PSI in 23 seconds after increasing throttle. At the endpoint the left
  engine was at 957 RPM with its pump at 558 PSI, while the right was at
  1,216 RPM with its pump at 678 PSI. Both pumps were active, but the result
  does not demonstrate equal contribution or 875-PSI regulation. A further
  120-second dual-engine fast-idle observation starting at 265 PSI reached a
  stable 686.58 PSI with engines at about 1,217 and 1,224 RPM. The last
  30 seconds varied by less than 0.001 PSI; pump readings were about 683 and
  687 PSI. The 875-PSI regulation target remains unverified at higher RPM.
  Controls and
  cowls were restored; maintenance reserve,
  hydraulic health and fault bits were unchanged. Normal fuel and oil use
  occurred and no maintenance records were reset.
* MSFS 2024's built-in Flaps, LandingGear, and Brakes actuators are configured.
  Brakes use system pressure, not the SDK's independent MasterCylinder mode.
  The provisional 500-PSI full-effect and 50-PSI zero-effect settings reflect
  references specifying 500 PSI for satisfactory braking without imposing a
  hard cutoff at that value. Cowl and windshield wipers use custom actuators; each
  wiper now switches its actuator on with its control and varies animation
  speed with that actuator's integrity. Its 10 mL/s consumption is a provisional
  assumption. Cowl powered movement uses the corresponding actuator's integrity;
  TRAIL uses the existing airspeed-dependent motion without consuming powered
  actuator flow. In a guarded Classic test, each wiper's switch LVar was set
  briefly to 0.5 and restored to zero. Its animation advanced and its actuator
  switched on and off; accumulator pressure fell from 518 to 511 PSI across
  both runs. This does not verify the physical cockpit knob, low-pressure limits
  or calibrated flow. Some native control paths remain unverified.
* The separate autopilot pressure needle has one animation owner. Its existing
  engine-speed approximation no longer treats hand-pump system pressure as
  autopilot pressure. In the installed v21 Classic, the autopilot can disconnect
  because both a local update and the Duckworks emergency-switch template
  check legacy engine hydraulic pressure, which read about 6 PSI while the
  modular system showed 854 PSI. The local update also omitted the AP hydraulic
  valve. The workspace follow-up retains the Duckworks switch interaction,
  animation and sound without its duplicate disconnect update, and disconnects
  on an off pump selector, closed AP valve, off pedestal switch, or modular
  system pressure below 650 PSI. The 650-PSI main-system gate is a provisional
  compatibility approximation, not measured separate autopilot oil pressure.
  Candidate v23 adds an engine above 600 RPM and native reservoir above 30%
  to the gate, matching the existing separate-pressure indication and
  preventing hand-pump pressure alone from satisfying it. In a parked Classic
  v23 test, the AP master stayed on for 20 seconds with both engines running
  and all three controls on. Turning each control off separately disconnected
  it; the user observed both the AP oil-pressure gauge and the Sperry indication
  move. At roughly 1,214 RPM, 686 PSI system pressure and 45% native reservoir,
  the AP gauge code calculates about 85 PSI; the actual dial reading was not
  measured. The user expects approximately 75 PSI with the two switches on,
  so dial calibration and the Sperry blue-handle behavior remain to be checked.
  A further ground run disconnected the master during normal engine shutdown
  after both engines fell below 600 RPM, while system pressure and reservoir
  remained above the other thresholds. The pressure and reservoir disconnect
  thresholds, individual pump selection, and sustained in-flight control and
  navigation tracking remain unvalidated.
  In a subsequent supervised flight, the user engaged the AP and telemetry
  confirmed the master and all three controls on at about 857 PSI. The user
  reported a turn toward a selected heading with heading hold engaged;
  telemetry subsequently showed heading hold on, a 331-degree selection and
  approximately 330 degrees gyro heading. The user reported low AP oil and
  Sperry differential indications. The original AP
  needle's 200 animation frames span only about 71.5 degrees, not the full
  180-degree dial, explaining the low reading from the previous 0.6667
  frames/PSI scaling. A workspace correction scales the needle to the dial
  and targets approximately 75 PSI with the pedestal switch on; full needle
  travel represents only about 119 PSI. The Sperry differential workspace
  correction removes a 0.9-frame offset that placed its 4.15 target below the
  green arc. In v30, the user confirmed AP engagement and heading hold and
  observed approximately 80 PSI on the AP oil gauge and 4 inHg on the Sperry
  gauge. This is a limited visual and heading check, not full AP validation.
* tools\Build-HydraulicFlightState.cjs builds a separate local overlay from the
  installed active flight model and the Duckworks flight-state presets, without
  changing either source. It links FLAPS.0 to MainFlaps, enables hydraulic gear
  power, and adds named modular component initialization to the five presets.
  Cold starts use an 80%-filled reservoir and empty accumulator; running presets
  assume 60% reservoir fill and 800 PSI. These are startup assumptions, not
  measured states. The generator rejects a preset that already has an EX1
  hydraulic section instead of overwriting existing state. The staged overlay
  also sets a provisional 18-second full flap travel based on the FTM landing
  note, without assuming independent extension/retraction timings. The staged
  overlay was introduced in v11 and retained in installed candidate v14.
* tools\Build-HydraulicTestPackage.cjs combines the current package layout with
  freshly generated flight settings in a new, isolated output directory. It
  refuses existing destinations, stale layout sizes, duplicate paths, and presets
  with existing modular hydraulic state. When an installed package path is
  supplied, its layout-listed files absent from the workspace are preserved.
  The candidate must replace, not coexist
  with, the installed LoVis package when a deployment is eventually approved.
  It does not establish package precedence or change the installed aircraft.
* Read-MsfsTelemetry.ps1 -ModularHydraulicDetail adds read-only named reservoir,
  accumulator, pump, line, valve and actuator measurements for the modular
  prototype. It is separate from -HydraulicDetail so the ordinary reader can
  still be used with aircraft that lack these named components. HydraulicDetail
  reports left and right cowl availability separately; the obsolete aggregate
  cowl-availability reading has been removed.
* Both cockpit variants command native flap travel with or without combustion,
  rather than moving a separate visual-only flap position. The exterior legacy
  animation variables mirror native position. The continuous-lever workspace
  candidate commands UP or DOWN until the pilot selects NEUTRAL, which commands
  the current native position to hold it. At speeds above 112 mph, the existing
  approximate relief limits extension; a held DOWN command resumes when speed
  drops to the threshold. This candidate requires live validation. External
  flap inputs still command native position when the cockpit lever is neutral;
  controller profiles that also operate the lever may need adjustment. The
  approximate bypass-wear timer excludes normal end-of-travel and speed-relief
  stops so the new held lever does not create wear at those limits.
  An earlier detent-based implementation returned the lever to neutral after
  each 25% step. A guarded Classic SimConnect-event trial with stored pressure
  moved both flaps from up to 24% and back up while the native actuator consumed
  fluid. Extension took about 15.6 seconds and retraction about 20.1 seconds;
  accumulator pressure declined from 605 to 518 PSI. The 18-second full-travel
  setting is therefore not demonstrated by this trial, and effective configuration
  and pressure dependence require investigation. The existing maintenance model
  also reduced its separate fluid reserve from 49.52% to 47.81% during and
  shortly after this cycle; no service or reset was issued. Full-detent
  cockpit travel, controller and Retrofit behavior remain unverified.
  Candidate v17 bound
  FLAPS_CONTINUOUS_SET into the forwarding preset, but a guarded SimConnect
  transmission bypassed that preset while changing the native flap target.
  At 273 PSI, a 2% command moved both flaps about 0.51% before being returned
  to zero; the separate maintenance reserve fell by 0.041 percentage points.
  An MSFS developer explains that TransmitClientEvent bypasses input-event
  interception: https://devsupport.flightsimulator.com/t/xml-key-event-bindings-do-not-intercept-key-events-via-simconnect/8320
  The v18 periodic relief check corrects excessive native targets
  even before quarter travel, regardless of how the target was sent. This
  follow-up passed offline tests. On v18 at zero airspeed and 273 PSI, a
  guarded 2% SimConnect command moved both flaps about 0.53% and returned
  them to zero; the separate maintenance reserve fell by 0.045 percentage
  points, while health and fault bits stayed unchanged. A subsequent guarded
  30% target was accepted at zero airspeed, but a test-harness limit error
  prevented its automatic cancellation. Both flaps reached at least 16.6%
  before a separate guarded recovery returned them to zero. The maintenance
  reserve fell from 47.717% to 46.041%; health and fault bits stayed unchanged.
  The harness limit and recovery path were corrected offline; no record was
  reset. Offline review found v18 could stop a cockpit-commanded extension
  prematurely or suppress retraction when the speed limit intervened. Candidate
  v19 corrects those cases and preserves an explicit neutral command; this
  follow-up passed offline tests. On v19 at zero airspeed with the accumulator
  empty, a 30% native target was held without flap movement and then reset to
  zero. A separate unpowered cockpit-input test selected flaps, commanded the
  first detent, then confirmed neutral cancelled it and restored the selector.
  Both tests left maintenance fields unchanged. With five hand-pump strokes
  (273 PSI), the cockpit lever moved both flaps to about 0.59%, neutral
  stopped them at about 0.65%, and UP returned them to about 0.067%. The
  separate reserve fell by 0.053 percentage points; health and fault bits
  stayed unchanged. A direct zero-target command then fully retracted them,
  with reserve ending at 45.981%.
  Candidate v21 lets a completed detent continue to its exact target instead
  of holding the small residual position; this follow-up passed offline tests
  but has not been live-tested. In a supervised flight at approximately
  128 mph indicated, a 50% native target was limited to 25%; both flaps
  reached at most 0.69% and returned to zero. The separate maintenance
  reserve fell from 37.643% to 37.629%; hydraulic health and fault bits stayed
  at 61.486% and 4. This short test does not establish sustained physical
  relief or full-detent travel. Native control bindings and input-event
  re-entry still require validation.
  During the preceding flight, hydraulic health fell from 70.486% to 61.486%
  and reserve from 45.981% to 37.643% while the gear latch was left unlocked.
  Both values remained stable after the pilot locked the latch. The existing
  approximate bypass-wear model penalizes a latch left engaged; the relative
  contributions of bypass wear and other maintenance logic have not been
  isolated. A later serviced v30 flight showed hydraulic health at 60.961%
  after service and 58.807% at the first successful gear-cycle sample, before
  retraction. The unlocked-latch bypass rule is a likely contributor, not
  proven over the unrecorded interval. The source correction below removes
  that rule. In a v31 ground check with both engines running and the gear
  down, the latch was unlocked for 26 seconds; the bypass timer remained
  zero and hydraulic health, reserve and fault bits stayed unchanged.
  No records were reset.
  SPAD.neXt profile was not changed; its existing 2700-ms neutral return may
  stop motion early and requires a supervised test. Keyboard/controller and
  windmilling paths remain subject to live verification.
* The installed flight-model overlay retains the source main-wheel contact-point
  times: 4.7 and 5.2 seconds to extend, and 11.5 seconds to retract each side.
  In a supervised powered flight at 126-135 mph indicated, a direct native
  gear command retracted both main gear in about 11.4 seconds and extended
  both in about 5.2 seconds. The native gear actuator was active during both
  movements and accumulator pressure remained above 853 PSI. The gear ended
  down with the latch locked. The separate maintenance reserve fell from
  24.384% to 20.015% after the cycle; health and fault bits stayed at 60.961%
  and 4. Earlier attempts were aborted on the original speed guard and
  recovered the gear down. These observations do not establish low-pressure
  gear authority or cockpit input-event behavior. No gear retraction was
  tested on the ground, and the inherited times are not validated DC-3
  specifications.
* The earlier flap gates have been replaced by the estimated 485-PSI relief
  model described at the start of this readme. The user-provided FAA A-618
  limits (1/4 at 155 mph, 1/2 at 114 mph, 3/4/full at 112 mph) remain
  separate structural operating references.
  The short live target-limit check above does not
  validate sustained physical relief. The cited
  ~18-second up-to-full figure lacks test conditions, and the SDK has no separate
  flap retracting-time setting; independent up/down timing has not been implemented
  or demonstrated.
* The installed Classic candidate has loaded the modular components and charged
  the accumulator by hand, but the complete system is not validated. Per-engine
  flow, valve isolation, pressure drop/relief, actuator linkage, Retrofit, and
  interactions with the mod stack remain live-test gates. Do not deploy or
  reload the quarantined hydraulic bench.

Current enhancement baseline: target the cockpit green arc of 675-925 PSI.
The two large copilot pressure gauges share an animation and cannot show
independent system and gear pressures. The user observed a Buffalo Airways
DC-3 startup in which the crew hand-pumped to 250 PSI for brake holding,
then opened the cowl flaps. This is an observation of that aircraft, not a
verified universal minimum. The following shared-pressure trial is implemented
for both variants. Initial Classic ground checks confirmed hand pumping, cowl
and flap movement, pressure retention, and charging from either engine;
calibration and broader testing, including Retrofit, remain outstanding.

Local references describe different flap-down relief settings: Operating the
DC-3, PDF page 123, gives 375 PSI; the C-47B Maintenance Manual, PDF page 476,
gives approximately 485 PSI. These limit flap actuator pressure under air
load, not the main system pressure or a universal minimum operating pressure.
Applicability to this aircraft and simulator behavior remain to be established.

* CHECK-VALVE MANIFOLD, SPERRY DIAL SCALING & STAR SHUTOFF VALVE
  - Uses one retained accumulator pressure for the shared copilot gauge and
    service checks. Either engine can charge it toward the larger active
    native pump-pressure proxy, scaled by one third and capped at 925 PSI.
    Charge rate is provisionally 125 PSI/sec. Selector position 1 reduces the
    pump target by 1.3, retaining the previous indication's approximation.
    Pressure remains after engine shutdown and is not saved between flights.
  - The workspace AP oil needle uses approximately 1.6783 frames/PSI against
    the custom 0-150-300 PSI dial. Its 200-frame animation reaches only
    approximately 119 PSI; dial calibration still requires live validation.
    Earlier provisional two-stage regulator indication (retained on Retrofit,
    superseded on Classic by the independent controller described above):
    - AP Shut-Off/Regulator Valve Closed ('L:APhydroValve == 0') : 0 PSI.
    - AP Shut-Off Valve Open ('1') & Pedestal Lever OFF ('0')   : 60 PSI 
      initial regulator setup pressure.
    - AP Shut-Off Valve Open ('1') & Pedestal Lever ON ('1')    : 75 PSI
      engaged operating pressure (with transient gear-transit pressure dip).
  - Star Shutoff Valve ('L:HydShutOffValve'): Opening the valve allows the
    manual Hydraulic Hand Pump to add approximately 125 PSI per stroke when
    fluid remains, up to the 925-PSI model cap. Open-valve bleed is approximated
    at 12.5 PSI/sec; closed-valve bleed is 0.25 PSI/sec, five times faster
    below 75% health.
    Neither bleed rate is a verified historical value.
  - The side pressure animation has one uninterrupted LoVis code path instead
    of competing LoVis and Duckworks definitions. The Classic gauge moved
    smoothly up to the old pump cap in a live check. This new trial uses a
    provisional 225-PSI cowl-command gate to accommodate the observed
    approximately 250-PSI operation, while retaining the existing 500-PSI
    manual-flap gate, which also blocks new native detent commands with both
    engines stopped. These are software approximations, not established
    physical cutoffs. The cowl gate blocks new commands and stopped-engine
    target replay; it does not prove that already-commanded movement stops.
  - Classic manual-flap state now initializes from native flap position,
    survives engine start for the native detent handoff, and follows native
    travel before shutdown. Exact detent boundary positions are included.
    This corrects a state-transfer bug. Simulator movement and the discrete
    detent approximation still require testing.

* APPROXIMATE BYPASS WEAR ("SPLITTING THE VALVES" NEUTRAL DISCIPLINE)
  - With the flap selector enabled, monitors the flap handle's non-neutral
    positions whenever engine pumps are turning (> 600 RPM) and actuators
    are stationary. Holding the flap handle out of neutral for > 15.0 seconds
    triggers an approximate bypass-wear model,
    degrading 'L:Lovis_Wear_Hyd_Health' at 0.03%/sec,
    depleting 'L:Lovis_Hyd_Fluid_Pct' at 0.02%/sec, and logging a 'HYD' 
    squawk (Bit 4). The gear latch is a mechanical gate, not a hydraulic
    selector, and no longer causes bypass wear when unlocked. Gear-selector
    bypass wear is not modeled pending validation. This correction does not
    restore health or clear existing squawks.

* COLD-SOAKED MIL-H-5606 VISCOSITY SURGE, DEMAND DIPS & 3.0-QUART STANDPIPE
  - Cold MIL-H-5606 Viscosity Surge: In sub-freezing ambient temperatures 
    (OAT < 0°C while engine compartment oil temp < 40°C), thickened mineral 
    hydraulic oil raises indicated manifold pressure by up to +150 PSI 
    (+15 dial steps, capped at the modeled 875 PSI indication) until warmed up.
    The Canadian Pacific manual separately describes regulator unloading at
    875 PSI and a 1050-1100 PSI system relief valve; the simulated cap and
    bypass wear are not proof of either component's physical behavior.
  - Approximate pressure is consumed by measured gear, flap and cowl travel
    and by brake application, not release. A running pump replenishes pressure
    toward its target. These consumption rates require live tuning; native
    gear, running-engine flap and brake behavior is not stopped by this model.
    already-commanded native flap motion is not guaranteed to stop when
    pressure falls below the manual-flap gate. Keyboard/controller commands
    can bypass this cockpit gate. An installed input-event candidate has not
    prevented this in a Classic SPAD.neXt ground test: the native handle
    moved to 25% with engines stopped. That SPAD.neXt profile also writes
    the cockpit flap selector and handle, so an inactive external target
    alone does not establish whether the binding intercepted the event.
    A focused keyboard DOWN test at low pressure did set a 25% manual
    target without moving the native handle; execution through SPAD.neXt
    and, with the left engine running, keyboard DOWN and UP reached native
    25% and 0% in a ground check. Other input-event mappings and flight
    behavior remain unverified.
    In one SPAD.neXt profile, conditioning its native INCR/DECR actions
    on either engine having combustion prevented native-handle movement in
    an engine-off test while its cockpit-control actions moved manual flaps
    with pressure. That profile-specific adjustment is not a general fix
    for other external commands. In Classic ground checks with either engine
    running alone, Bravo DOWN and UP reached native 25% and 0% respectively;
    other detents, flight, Retrofit and other profiles remain untested. Its
    timed cockpit lever returned to neutral well before native flap travel
    completed; changing the delay alone may cause extra travel.
    In a controlled Classic ground comparison, native 25% flap travel took
    about 12.8 seconds with one engine at 987 RPM and 1941 PSI native gear
    pressure, versus about 3.1 seconds with both engines near 1000 RPM and
    3000 PSI. One engine at 1590 RPM produced about 2622 PSI and took
    about 6.6-6.7 seconds. The 12-second full-travel setting is unchanged;
    native flap speed is strongly dependent on the native engine/pressure
    condition. The precise internal MSFS rate law remains unverified.
    An installed-only experiment changed nominal native pressure to 875 PSI
    and removed the shared template's one-third pump scaling. One-engine
    idle flap travel still took about 12.4 seconds per detent; with both
    engines, native gear pressure was 875 PSI while shared pressure was
    about 580 PSI and travel was about 3.1 seconds. This experimental
    configuration is not an accepted fix and is not in the workspace.
    A parked Classic test showed that setting a continuous native target
    to the current flap position stopped powered travel at an intermediate
    position. Cockpit neutral does not yet use this mechanism; flight and
    Retrofit behavior remain unverified.
    With engines stopped, the visible manual flap position may differ from
    native flap position until engine handoff.
    In a Classic ground sample, native gear pressure followed native engine
    pressure while the separate modeled pressure was retained after shutdown;
    native brake-dependent pressure read zero with the installed brake
    hydraulic scalar at zero. Actual gear motion and brake force remain untested.
  - Models the real DC-3 10-quart reservoir standpipe: engine-driven pumps 
    sag below 45% fluid and lose suction at or below 30% (3.0 quarts), 
    preserving the final 3 quarts exclusively for manual Hydraulic Hand Pump 
    ('L:hydpumpcount') strokes until serviced.

* HYDRAULIC RESERVOIR SIGHT GLASS BALL ('hydsightball_anim')
  - Approximates the rear sight glass from stored reservoir fluid and
    accumulator pressure, clamped to the animation's 0-100 range. Pressure
    displacement is provisional, not a measured reservoir volume.


================================================================================
DOUGLAS DC-3 MODIFICATION 7: RESISTANCE-BULB TEMPERATURE GAUGE BUS POWER
================================================================================
Target Systems : GAUGE_ndl_carbtemp, GAUGE_ndl_carbtemp2 (CAT), 
                 GAUGE_ndl_cyltemp, GAUGE_ndl_cyltemp2 (CHT)
Component ID   : Lovis_Temp_Gauge_Power_Overrides (Appended to interior XMLs)

* 24V DC BUS POWER DEPENDENCY
  - Models authentic electrical resistance-bulb gauge behavior by gating both 
    Carburetor Air Temperature (CAT) and Cylinder Head Temperature (CHT) 
    indicators behind main DC bus voltage (>15.5V).
  - With Battery and Generators OFF (Cold & Dark), CAT and CHT needles drop to 
    their unpowered resting stops (-10°C / 0°C) while the mechanical capillary 
    Oil Temperature gauges continue reading live oil temperature.
	
* RADAR ALTIMETER ALTITUDE LIMIT LAMP (Classic)
  - The avionics-circuit and radio-height condition controls complementary
    unlit and emissive lamp meshes. In a parked Classic test below decision
    height, the user confirmed the lamp dark with avionics OFF and illuminated
    with avionics ON. Altitude-transition behavior remains untested live.
  - Decision-height pointer calibration candidate in both cockpit XMLs:
    use the model's 500-frame animation length instead of 300. At a native
    200-ft setting the prior mapping placed the pointer near 330-340 ft.
    The knob's existing 0-300-ft range and warning threshold are unchanged.
    Installed Classic ground check: the pilot reported the pointer aligned
    across the requested 0-300-ft checks. Telemetry independently sampled
    190 ft and later 290 ft; a numeric knob tooltip was not available.
    Retrofit visual validation remains pending.


================================================================================
DOUGLAS DC-3 MODIFICATION 8: R-1830 OIL INDICATIONS
================================================================================
Target Systems : GAUGE_ndl_eng1_oilpress, GAUGE_ndl_eng2_oilpress
Component ID   : Oil gauge animation drivers in both cockpit XMLs

* OIL-PRESSURE NEEDLE APPROXIMATION
  - Both cockpit variants use native engine oil pressure when the oil cutoff
    is open. The former cold-oil indication boost, 15-PSI floor and 200-RPM
    gate have been removed. The model's animation still has its physical range.
  - The former 85-PSI base and 98-PSI total display caps were removed, so
    the needle can indicate through the pilot-reported 75-90 PSI green arc
    and 100 PSI redline. A parked Classic screenshot showed overlapping
    needles around 90–95 PSI with native readings of 93.9/94.5 PSI. Precise
    calibration, cold-start and flight behavior still require validation.
    The installed indication update does not itself change native pressure.
    An installed candidate changes engines.cfg's native oil pressure
    tuning scalar from 1.0 to 0.90 after a warm ground run-up reached 97 PSI.
    The pilot-reported green arc is 75-90 PSI; the S1C3-G manual gives 85 +/- 5
    PSI at 2000 RPM and 140 F oil, but its exact applicability to this -90C
    installation is unconfirmed. The scalar is a provisional regulation
    adjustment, not an indication cap; actual pressure, idle behavior and
    propeller governing must be checked after deployment. At 1700 RPM the
    installed candidate read 87.6 PSI, but at 1000 RPM it read 61-62 PSI and
    lit both oil-pressure warning lamps. A follow-up candidate raises the
    native RPM-to-pressure curve near 1000 RPM while retaining the run-up
    plateau, and reduces the native oil-temperature tuning scalar from 1.035
    to 1.02 after oil reached 84-85 C above the gauge's green arc in a held
    ground run-up. In Classic ground checks of the installed follow-up,
    pressure was approximately 67 PSI at 970 RPM, 71.5 PSI at 1035 RPM,
    and 87.7 PSI at 1700 RPM. Oil reached about 79 C in a brief run-up; the
    pilot reported normal propeller cycles, supported by RPM and blade-beta
    telemetry.     The subsequent cold-pressure table candidate and stopped-engine behavior
    need live verification as described above. Cold-soaked starting, sustained thermal equilibrium, Retrofit
    and flight cooling/governing remain unvalidated. The oil-temperature needle now uses native
    temperature with its existing 50-frame origin, without the prior
    -12°C indication offset. The SDK does not identify the native measurement
    as the aircraft's oil-in sensor; actual indication and thermal behavior
    require cold-soak, ground and flight validation.


================================================================================
DOUGLAS DC-3 MODIFICATION 9: ELECTRIC FUEL BOOST PUMP PRESSURE DELTA
================================================================================
Target Systems : GAUGE_ndl_eng1_fuelpress, GAUGE_ndl_eng2_fuelpress
Component ID   : Lovis_Fuel_Boost_Overrides (Appended to interior XMLs)

  - Classic right fuel-selector initialization recognizes both native
    main-tank selector codes, matching the left-side mapping. Simulator
    initialization and actual fuel routing require verification.

* PRE-START MIXTURE PRIMING & IN-FLIGHT BOOST DELTA
  - Preserves Duckworks' realistic pre-start boost pump and mixture priming 
    progression (7.5 PSI cutoff, 11 PSI cracked, 15 PSI Auto-Rich, 17 PSI 
    Full Rich) while adding +1.5 PSI to the running indication when an
    electric boost pump is powered and connected to fuel.


================================================================================
DOUGLAS DC-3 MODIFICATION 10: SPERRY AIR-DRIVEN GYRO ROTOR INERTIA
================================================================================
Target Systems : GAUGE_ndl_attitude_pitch, GAUGE_ndl_attitude_bank
Component ID   : Lovis_Gyro_Inertia_Overrides (Appended to interior XMLs)

* VACUUM ERECTION & COAST-DOWN SLUMP
  - Models heavy air-driven brass gyro rotor inertia on the Artificial Horizon.
  - Unpowered / Cold & Dark (< 3.0" Hg suction): Horizon bar and bank pointer 
    rest in a realistic slumped, tilted unpowered attitude.
  - Engine Start & Shutdown: Smoothly erects to true pitch/bank alignment as 
    regulated suction exceeds 3.0" Hg, and gradually coasts down into a slow 
    slump as rotors spin down after engine shutdown.


================================================================================
DOUGLAS DC-3 MODIFICATION 11: 4-POSITION MANIFOLD PRESSURE SELECTOR VALVE
================================================================================
Target Systems : GAUGE_ndl_eng1_MP, GAUGE_ndl_eng2_MP, DC3_manifold_gauge_select
Component ID   : Lovis_Manifold_Selector_Overrides (Appended to interior XMLs)

* 4-WAY PNEUMATIC SENSE-LINE ROUTING
  - Connects the interactive 4-position Manifold Pressure Selector lever 
    ('L:DC3_manifold_gauge_select') to the dual manifold pressure needles 
    across both Classic and Retrofit cockpits:
  - NORMAL INST & ENG (State 3): Routes Left Engine MAP to Pointer 1 and 
    Right Engine MAP to Pointer 2 for standard flight operations.
  - BLEED INSTRUMENTS (State 2): Vents the instrument capsules to ambient 
    cockpit pressure ('A:AMBIENT PRESSURE') to purge moisture and verify 
    local barometric zero calibration.
  - OPPOSITE INST & ENG (State 1): Cross-feeds the pneumatic sense lines so 
    Pointer 1 reads Right Engine MAP and Pointer 2 reads Left Engine MAP, 
    allowing flight crews to isolate gauge faults from induction issues.
  - BLEED ENG LINES (State 0): Shows ambient pressure and clears the modeled
    cold-weather moisture lag; see the candidate description above.


================================================================================
DOUGLAS DC-3 MODIFICATION 12: CROSS-SESSION FLUID BURN, WEAR, PERSISTENCE & 
                              COCKPIT MAINTENANCE DISPLAY
================================================================================
Target Systems : Lovis_Wear_And_Servicing (XML) & LovisPersistence (HTML/JS)
Files Modified : dc3_interior.xml, dc3_interior_retrofit.xml, panel.cfg, 
                 html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisPersistence.*

* REAL-TIME FLUID CONSUMPTION & BATTERY STATE-OF-CHARGE
  - Radial Engine Oil Burn: Tracks continuous oil consumption (~1.2 qts/hr per 
    engine scaled by RPM) in 'L:Lovis_Eng1_Oil_Gal' and 'L:Lovis_Eng2_Oil_Gal' 
    (29.0 gal full capacity), lowering oil pressure when burned below 20 gal.
  - Hydraulic maintenance reserve ('L:Lovis_Hyd_Fluid_Pct') is separate from
    the native reservoir. The two uncalibrated gear/flap normal-motion loss
    calculations are suspended after a full gear cycle used about 4.5
    percentage points. Existing reserve and fault records are not reset.
    The separate bypass-wear rule remains active; low reserve still degrades
    manifold pressure below 45% and cuts engine-driven pumps at the 30%
    (3.0-quart) standpipe threshold. After v32 installation and user-performed
    overhaul and servicing, a guarded powered Classic 10% flap cycle left the
    maintenance reserve at 100%, hydraulic health at 100% and fault mask at 0.
    Both flaps returned up. Gear motion and Retrofit remain unverified.
    Stopped-engine cowl-target replay now checks each cowl's corresponding
    engine, rather than using the left engine for both. Deployed with MSFS
    closed; a Classic check opened and held the right cowl with only the left
    engine running, but did not prove individual replay events.
    A controller flap command left the native handle at 25% while the manual
    flap was at 0%; on a later engine start the native flap moved briefly
    before the combustion-triggered handoff returned it to 0%. Restore the
    native handle to match the manual position before starting an engine.
    An installed input-binding candidate routes engine-off keyboard and
    controller flap targets to the manual flap position. It holds the target
    below 500 PSI and resumes movement when pressure returns; cockpit lever
    movement takes priority. With either engine running it forwards the native
    event. Input bindings and native-event forwarding have offline tests only
    and require live validation. This does not resolve a pre-existing native
    handle mismatch or pre-combustion movement during engine start.
    An installed Retrofit correction preserves manual flap position at
    combustion and tracks native position thereafter, matching Classic.
    It passed offline boundary tests but has not been live tested.
  - Battery Charge & Discharge: Tracks approximate custom charging and drain
    in 'L:Lovis_Battery_Charge_Pct'. It does not drive native bus voltage.
    The fixed rates are not validated battery physics. The JavaScript 15%
    floor and Classic automatic zero-to-full reset were removed; a zero or
    near-zero charge is saved. Retrofit retains its earlier cockpit reset and
    discharge floors; its XML discharge no longer raises charge already below
    15%. Retrofit behavior and its XML update paths remain unverified in MSFS.
    A Classic cart-only test found erroneous aircraft-battery discharge.
    After the JavaScript discharge branch was changed to exclude the cart,
    a Classic cart-only retest showed stable charge for 30 seconds; battery-only
    discharge remained observable. Discharge-rate realism remains unverified.
    A later powered test found that charge increased with the only running
    generator disconnected from its bus. The JavaScript charge branch now
    checks the generator's bus connection, LoVis failure and relay state, and
    wear-adjusted cut-in threshold. A Classic retest confirmed charging with
    the left generator connected and discharge when it was disconnected.
    Charging now also requires the ship battery master. Relay and failure
    cases, native cut-in and this switch assumption require live validation.
  - Generator Indications: Voltage and individual currents now follow native
    readings rather than the separate LoVis online flags. These changes have
    offline regression coverage but have not yet been checked in MSFS.

* CROSS-SESSION PERSISTENCE ('GetStoredData' / 'SetStoredData')
  - Uses an HTML/JS cockpit gauge ('LovisPersistence.html' wired onto 
    [VCockpit01] at 0,0,512,70) that loads '/JS/dataStorage.js' to save all 
    four fluid and battery variables every 3 seconds to MSFS's persistent 
    user profile storage and restore them automatically across full MSFS 
    restarts ('L:Lovis_Persistence_Ready == 2').
  - Consecutive identical maintenance entries are deduplicated; a different
    intervening event or a changed recorded reading is still logged.
  - Restart Flight has exposed a persistence reset race in the current
    JavaScript implementation. A native-persistence trial is under
    evaluation; it is not yet a release fix or a migration solution.
  - In one trial, Northwest Classic loaded the same five distinctive native
    state values as PCA Classic after a full simulator shutdown. Independent
    per-livery state is therefore not established and must not be assumed.
    Northwest's selected panel did not load the LoVis persistence gauge;
    its wear and maintenance functionality was not validated.
  - Separate records for each livery and each Classic/Retrofit variant are
    required but not yet implemented. Existing shared records and logs must
    not be assumed to belong to the aircraft currently displayed.

* MSFS 2024 EFB DC-3 LOGBOOK — TAB I: LINE SERVICING
  - Replaced the earlier Collins radio overlay so Comm 1 / Nav 1 remain pure
    navigation and communication radios at all times.
  - Open the MSFS 2024 Electronic Flight Bag (EFB) and select 'DC-3 Logbook'
    ('Tab I: Line Servicing') to inspect live Engine 1 & 2 oil quantities,
    hydraulic reservoir %, 24V battery charge %, CO2 bottle status, and last
    flight leg duration.
  - Oil, hydraulic fluid and component health displays show real zero values
    rather than treating them as full. Unavailable readings show N/A. Values
    immediately after loading may not yet be initialized. A Classic trial
    displayed zero left oil, hydraulic fluid and left generator health in red
    before and after Restart Flight; other values and cockpit indications
    have not been comprehensively validated in MSFS.
  - When parked on the ground ('SIM ON GROUND') with both engines stopped
    (< 50 RPM) and Parking Brake ON, clicking 'REPLENISH OIL, HYD & BATTERY'
    replenishes Engine 1 & 2 oil to 29.0 gal, the maintenance hydraulic
    reserve to 100%, and battery charge to 100%, logging a signed entry in
    the continuous logbook. It does not refill the native hydraulic reservoir.
    Maintenance controls also require a ready persistence gauge and valid
    ramp readings. A ready flag alone does not establish correct record
    ownership across aircraft changes or restarts. If fault readings are
    unavailable, the page does not claim that the aircraft is airworthy.


================================================================================
DOUGLAS DC-3 MODIFICATION 13: ENGINE ABUSE, FLAP/GEAR OVERSPEED, BATHTUB 
                              RELIABILITY, ENGINE FIRE & COMM 2 SHOP STATION
================================================================================
Target Systems : LovisMaintenance2 (HTML/JS), LovisPersistence (JS), 
                 Lovis_Wear_And_Servicing & Custom_visibilities (XML)
Files Modified : dc3_interior.xml, dc3_interior_retrofit.xml, panel.cfg, 
                 html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisMaintenance2.*,
                 html_ui/Pages/VCockpit/Instruments/LovisDC3/LovisPersistence.*

* PILOT MISMANAGEMENT & STRUCTURAL/POWERPLANT WEAR
  - Per-Engine Wear ('Lovis_Wear_Eng1_Health', 'Lovis_Wear_Eng2_Health'): 
    Gradual runtime wear plus accelerated wear from high boost (> 35" MP) 
    with cold oil (< 30°C), high-RPM closed-throttle dives (> 2,450 RPM / 
    < 15" MP), or the modeled cylinder temperature above 260°C. The former
    245°C wear trigger penalized documented -90C climb operation. This is
    not a regime-aware 230°C continuous-limit warning; damage rates and the
    thresholds remain unvalidated. Degraded engines burn oil twice as fast
    below 75% health; health no longer adds an artificial CHT needle offset.
  - Per-Engine Prop Overspeed ('Lovis_Wear_Prop1_Health', '_Prop2_Health'):
    More than five continuous seconds above 2,750 RPM degrades propeller
    governor/hub health and logs 'PROP'; the delay and wear rate are assumptions.
  - Flap & Landing Gear Overspeed ('Lovis_Wear_Flap_Health', '_Gear_Health'): 
    The separate structural speed schedule defines flap-wear thresholds;
    gear wear starts above 160 mph IAS. All
    speed limits are evaluated in MPH to match the cockpit airspeed indicator.
    Flap health below 40% jams
    flaps retracted ('0 > K:FLAPS_SET') until overhauled.
 - Landing Cycles & Brake Wear ('Lovis_Landing_Cycles', '_Brakes_Health'): 
    Counts every airborne-to-touchdown cycle and degrades brake/gear health 
    on hard landings (> -450 fpm) or high-speed toe braking (> 52 mph IAS).

* TRACKED RANDOM EVENTS & ENGINE-DRIVEN FUEL PUMP FAILURES
  - Uses the modeled 1.5%-per-hour baseline random-event probability while
    either engine combusts. Inspection sign-offs do not change this rate.
    The former post-inspection/overdue probability multipliers are retired.
  - Weighted random squawks include hydraulic leaks,
    vacuum pump failure, left/right brake failure, engine failure, and 
    Engine-Driven Fuel Pump failure ('L:Lovis_Fail_EngFPump1' / '_EngFPump2').
    Random generator/regulator faults are suspended because native power
    reconciliation is unverified. Existing faults are not automatically cleared.
  - Engine-Driven Fuel Pump Failure Recovery: Drops that engine's fuel 
    pressure to 0 PSI and starves the engine unless the pilot turns ON the 
    overhead Electric Fuel Boost Pump (> 18V DC bus), restoring 12.5 PSI bypass 
    pressure and normal engine operation.

* R-1830 ENGINE FIRE & FLOOR-MOUNTED CO2 EXTINGUISHER SYSTEM
  - Triggered by modeled CHT (> 260°C) with critically worn engines
    (<= 15% health) or via SPAD.neXt ('L:Lovis_Fire_Eng1' / '_Eng2 = 1').
  - Fails the affected engine, triggers a 4 Hz CHT needle flicker between 
    182°C and the 200°C gauge stop, and flashes the front-panel yellow engine 
    warning lamp at 2 Hz ('lowpress_eng1/2' & 'light_annunciator_oil_pressure0/1').
  - Extinguished by opening the floor Fire Panel Door ('L:Fire_door'), 
    setting the Extinguisher Selector ('0' = Left, '1' = Right), pulling Fuel 
    and Oil Cutoffs, and pulling 'ExtinguisherPULL'—discharging the single-shot 
    CO2 bottle ('L:Lovis_CO2_Bottle_Used = 1') and extinguishing the fire.

* MSFS 2024 EFB DC-3 LOGBOOK — SHOP OVERHAUL, LOG & DIAGNOSTICS
  - Hosted natively inside the MSFS 2024 Electronic Flight Bag ('html_ui/efb_ui/
    efb_apps/LovisDC3Logbook/') as a civil aircraft flight and maintenance
    record, keeping Collins Comm 2 / Nav 2 as dedicated radios. The header
    shows the active aircraft/livery title and, when provided by MSFS, its
    airline callsign; it does not guess an airline when metadata is missing.
  - Header Strip: Displays live Engine 1 & 2 Hobbs hours ('HB1', 'HB2'),
    lifetime landing cycles, and the soonest 25/50/100-hour inspection
    ('NEXT INSP' / 'DUE'). Unknown readings show N/A.
  - Tab II (Shop Overhaul): Displays the 11 existing component conditions,
    a separate estimated de-icing boot condition and operating time, spark
    plug fouling %, and active discrepancies. Boot replacement is a separate
    logged action requiring fully stopped engines and boots switched OFF.
    When parked on the ground (< 50 RPM, Parking Brake ON),
    the existing broad ground-crew actions remain available:
    - 'OVERHAUL ENGINES'  : Restores Engines, Props, and Generators to 100%,
                            clears plug fouling/carb ice, and clears engine
                            faults and active fuel-pump/generator/engine failures.
    - 'OVERHAUL AIRFRAME' : Restores Flaps, Gear, Hydraulics, Vacuum, and
                            Brakes to 100%, recharges the CO2 fire bottle, and
                            clears system faults and active vacuum/brake failures.
  - Tab III (Continuous Log): Stores up to 250 persistent, chronological log
    entries ('LOVIS_DC3_MX_LOG') stamped with Hobbs hours and landing cycles—
    automatically recording every completed flight leg ('FLT +x.xH'), every
    inspection/overhaul/servicing sign-off, and every in-flight squawk, with
    category filters, 'COPY LOG' clipboard export, and 'CLEAR'.
    Log-column correction (2026-11-28, installed and hash-verified): long
    saved test markers previously expanded the metadata column, moving entry
    descriptions and sign-offs outside the visible log area. The log table
    now uses fixed column widths and wraps long cells. The pilot's COPY LOG
    export confirmed the apparently missing ENG1_BLOWER_DET:34 entry was
    stored correctly. Browser checks at 340, 550 and 900 pixels kept all
    columns visible. Read-only Classic cockpit inspection after the 2026-11-28
    reload confirmed event descriptions and sign-offs, including the retained
    ENG1_BLOWER_DET:34 entry, are visible. Retrofit display remains unverified.
    This changes layout only, not entries, filters, clear behavior or faults.
  - Tab IV (Diagnostics): Optional read-only live engine, electrical, and
    icing readings, including precise oil and health values, boost and failure
    flags, native failure ownership, RPM and throttle. The view requests
    readings approximately twice per second while open; paused values may
    remain unchanged. N/A means a reading could not be obtained, while zero
    alone does not establish that the LoVis gauges are initialized. Native
    CHT corresponds to the powered normal CHT indication before animation lag
    and the retained fire cue. The diagnostics
    Icing view shows native wing, windshield, and prop de-ice switch states and
    prop circuit power alongside the modeled steady wing pressure-gauge
    estimate. These readings do not prove boot inflation, windshield heating,
    or prop-ice removal. The diagnostics tab has no fault-injection or servicing
    controls.
    Green marks active
    switches or normal condition, not necessarily a safe operating setting.
    Amber marks caution and red marks warnings; N/A remains uncolored.
    Health, oil and battery charge use the existing EFB color bands. Carb
    ice is amber above 0% and red above 15%, where the model applies a
    throttle penalty. Plug fouling is amber above 25% and red above 40%,
    matching the single-magneto penalty and former fault-log thresholds.
    Active failure flags are red; failure ownership and logged fault bits
    are amber. The overheat counter is amber above zero and red above 180.
    Colors describe the current model, not validated real-world limits.
  - Spark Plug Fouling ('Lovis_Plug_Foul_1', '_2'): Automatic buildup is
    suspended in both variants pending a better-supported model. Existing
    values, PLG squawks and log entries are not reset. Above 25%, the
    single-magneto power penalty remains. Existing cleanup is unchanged:
    running at >= 1,700 RPM with Mixture < 75% reduces fouling, except in
    flight with cowl OPEN and MP < 18" Hg; it clears PLG at <= 25%. Engine
    overhaul also resets fouling. Cleanup rate and thresholds are unvalidated.
  - Unlocked Tailwheel Brake Wear: Taxiing or applying differential toe brakes
    above 29 mph IAS with the tailwheel unlocked ('TAILWHEEL LOCK ON:1 == 0')
    accelerates brake lining wear ('Lovis_Wear_Brakes_Health' on Pos 1).

================================================================================
DOUGLAS DC-3 MODIFICATION 14: COWL FLAPS AND CHT INDICATION
================================================================================
Target Systems : GAUGE_ndl_cyltemp, GAUGE_ndl_cyltemp2 (CHT), 
                 DC3_lever_cowl_flaps0/1, Lovis_Plug_Foul_1/2
Component ID   : Lovis_Temp_Gauge_Power_Overrides (XML) & LovisPersistence (JS)

* 4-POSITION COWL FLAPS AND CYLINDER TEMPERATURE
  - The hydraulic actuator commands the native cowl-flap position. Each CHT
    needle now has one powered native-temperature driver; lever position, MP,
    blower, carb heat and health no longer apply instant display offsets.
    The maintenance owner's CHT and cooling-rate checks also use native CHT
    without the closed-cowl offset. Existing power-off and fire cues remain.
  - Native CHT evolves with the simulator's thermal model. How strongly it
    responds to actual cowl position, especially in flight, remains unverified;
    no claimed physical cowl-flap correction has been added.
    The normal CHT and oil indications are workspace candidates, not yet
    validated in either cockpit.

* SPARK PLUG FOULING
  - The former cowl-open/low-power buildup rule is suspended, along with the
    rich low-RPM rule. Existing fouling and cleanup behavior remain as above;
    no cylinder-temperature-based fouling model is currently implemented.

================================================================================
DOUGLAS DC-3 MODIFICATION 15: INDUCTION CARBURETOR ICING & CARB HEAT MANAGEMENT
================================================================================
Target Systems : GAUGE_ndl_carbtemp, GAUGE_ndl_carbtemp2 (CAT), 
                 Lovis_Carb_Icing_Power_Sag (XML) & LovisPersistence (JS)

* ATMOSPHERIC & THROTTLE-BASED INDUCTION ICING ('L:Lovis_Carb_Ice_1' / '_2')
  - The candidate uses each engine's native carburetor air temperature as an
    approximate icing-risk proxy, together with moisture and manifold pressure.
    Accretion tapers from full at -5 C carburetor air to none at -10 C and
    colder (assumption: the moisture is already frozen and does not adhere;
    added 2026-12-08 after a -17 C snow idle iced to 49 % within a minute).
    At 15°C or below, ice accumulates at 0.45%/sec in cloud, rain or snow
    below 25" Hg, or at 0.20%/sec above 65% estimated humidity below 23" Hg.
    The no-precipitation mask is not treated as precipitation.
  - Progressive Power & Manifold Pressure Sag: Above 15% ice, induction throat
    restriction progressively reduces effective throttle and manifold pressure
    (up to 35% power loss at 100% ice).
  - The temperature threshold, rates and simulator humidity input are
    approximations requiring validation. CAT is not a measured ice-surface
    temperature, and the indicated ice percentage does not establish actual
    icing. Check for overlap with native simulator icing in flight.

* MANUAL CARBURETOR HEAT RECOVERY & CAT TEMPERATURE RISE
  - With an engine running and native CAT above 15°C, modeled ice melts
    gradually, reaching a provisional maximum rate of 2.5%/sec at 30°C.
    The threshold and rate are modeling assumptions, not measured ice
    temperatures or verified real-world melting rates.
  - Each powered CAT needle now has one native-temperature driver; the
    additional lever-position temperature offset has been removed. The
    existing gauge animation calibration and native temperature's dependence
    on engine power remain unverified. In a prior parked Classic check, native
    temperatures rose from about 11°C to 31°C with full heat, while the pilot
    observed a gauge rise from about 10°C to 45–50°C. Modeled ice stayed zero.
    The SDK lists native carburetor temperature as not settable. A separate
    power-dependent gauge adjustment would disagree with native induction
    temperature and engine power, so no such offset has been added.
  - The pilot-supplied gauge markings show yellow -10°C to +15°C, green
    +15°C to +38°C, and a +40°C redline. The needle is not capped at the
    redline; the pilot controls heat. A subsequent Classic ground check of
    the candidate showed approximate agreement between the needle and native
    CAT at cold, half and full left heat; both engines responded to heat.
    Ice removal, precise calibration and flight behavior remain unvalidated.

================================================================================
DOUGLAS DC-3 MODIFICATION 16: 24V DC BUS, INDICATIONS & LIGHT DIMMING
================================================================================
Target Systems : systems.cfg ([LIGHTS] & [ELECTRICAL]), Lovis_Electrical_Overrides,
                 GAUGE_ndl_volt, emissive_rearlights, AS140_Screen_1,
                 LovisPersistence.js (Wear, Inspections & Component Work)
Files Modified : systems.cfg, dc3_interior.xml, dc3_interior_retrofit.xml,
                 LovisPersistence.js
Scope          : New cockpit indication and protection changes are Classic
                 only. Shared JavaScript changes affect both variants; the
                 Retrofit cockpit retains its earlier behavior.

* BATTERY AND EXTERNAL POWER ('systems.cfg')
  - Battery 1 uses curve.1 (24.0-25.4V); externalpower.1 is configured at
    28.5V and battery.2 represents the Duckworks cart on curve.6.
    Configured values are not proof of behavior under load.
  - The former synthetic cold-cranking sag and extra cold battery drain,
    plus the timed external-power conflict trip, are suspended. Native
    cranking behavior and actual ground-power protection remain unverified.
  - Phantom Electric Actuator Removal: Reduced 'circuit.8' ('Flaps_Motor') and 
    'circuit.13' ('Gear_Motor') power draws to 0.1W to reflect the real DC-3's 
    engine-driven hydraulic gear and flap actuation without false electrical 
    ammeter spikes.

* AVIONICS MASTER BUS ISOLATION & PITOT HEAT
  - Avionics Bus Isolation ('bus.4'): Rerouted all classic communication, 
    navigation, and autopilot circuits ('circuit.31' Transponder and 
    'circuit.33' - 'circuit.43' NAV 1/2/3, COM 1/2/3, ADC/AHRS, FIS, ADF/DME, 
    Audio, and Autopilot) from 'bus.6' ('RH_Eng_BUS') onto 'bus.4' 
    ('Avionics_BUS'), ensuring all radios obey the Avionics Master Switch.
  - The Classic unsupported automatic warm-ground pitot heat trip is suspended. It
    incorrectly used the vacuum fault bit; existing fault bits are retained.
    No replacement thermal protection or pitot damage model is claimed.

* DUAL PITOT HEATERS AND DE-ICER BOOT VALVE (Classic and Retrofit, all airframes)
  - The aircraft has two stacked pitot heads with separate heater switches.
    PITOT HEATER FORWARD (upper head) is the native pitot heat switch, circuit
    11, 3.5 A at 28 V; it feeds the pilot's airspeed indicator and uses MSFS
    pitot icing. PITOT HEATER AFT (lower head) is the former airframe de-ice
    switch, now 'L:Lovis_Pitot_Heat_Aft' driving XML circuit 59
    ('Pitot_Heat_Aft'), 3.5 A on the main DC bus; it feeds the copilot's
    airspeed indicator. Both heaters together keep the former 7 A total.
  - MSFS has only one native pitot system, so the copilot needle is split into
    its own animation ('Lovis_ASI_Copilot_mph'). Modeling assumptions: the AFT
    head ices below +2 C in cloud or precipitation (~90 s to full blockage)
    unless its heater circuit is powered (clears in ~30 s); above +2 C unheated
    ice sheds in ~180 s. Up to 50% ice reads normally, then the needle bleeds
    toward zero at full blockage. While the FORWARD head is clean the copilot
    reads the native indicated airspeed; while it is iced the copilot uses true
    airspeed corrected to sea-level density, scaled by the last clean
    calibration. Static-port icing and blocked-pitot altitude effects are not
    modeled for the AFT head. Whether native pitot ice also affects true
    airspeed is unverified and needs an icing flight check.
  - The former fuel crossfeed lever (pedestal, node 'PumpCrossfeed') is the
    DE-ICER BOOT VALVE, as fitted when electric boost pumps replaced crossfeed.
    It toggles native structural de-ice, so the boot pressure gauge, boot wear
    and EFB logic are unchanged. The original pedestal ON/OFF plate is
    relettered DEICING / BOOT (formerly FUEL / CROSSFEED) by a matching
    texture overlay on the plate face; no separate placard is fitted. The
    overlay has no normal or roughness maps, so its sheen may differ slightly from the
    plate. The lever throw direction (-110 degrees) is an estimate.
  - EFB Diagnostics show FWD/AFT switch and circuit power, FWD native and AFT
    modeled pitot ice, and pilot/copilot airspeed side by side.

* GENERATOR LOAD AND FAULT LIMITATIONS
  - Classic ammeters use individual native generator-bus loads plus the modeled
    charging share; no extra pitot, landing-light or feathering loads are added.
  - Single-generator automatic overload wear is suspended pending validation
    of generator capacity, load accounting, and wear rates. The previous 50A
    rule could rapidly degrade health using unverified added loads. No automatic
    overload warning is currently provided, and existing squawks are retained.
  - Random generator/regulator faults are suspended in shared persistence.
    Classic invented runaway/reverse-current indications and trips are also
    suspended; no native physical failure model is claimed. Existing persisted
    flags and squawks remain. Classic RESET clears the corresponding relay
    flag, not a regulator-failure flag. Retrofit retains its prior cockpit logic.

* 24V BATTERY VS. 28V GENERATOR INCANDESCENT LIGHT DIMMING
  - Synchronized Exterior & Interior Bulb Dimming: Isolated all exterior 
    navigation, tail, beacon, landing, and passing lights onto 'PotentiometerIndex:2' 
    in 'systems.cfg' and computed 'L:Lovis_Bus_Brightness_Factor' from live bus 
    voltage     ('L:Lovis_Calc_Bus_Volts'). Classic exterior lights use
    the approximate squared voltage ratio; Classic cockpit lighting uses discrete
    levels and the rear spot follows its potentiometer. Live visual behavior
    and native starter/feather transients remain unverified.
  - Classic: preserve pilot potentiometer settings across
    power loss while voltage dimming is active, including adjustments made
    while unpowered. Installed with MSFS closed. A live SHIP-only cycle retained
    potentiometer 22 at 80% through power loss and restoration with the 0.8
    dimming step. This did not test visual brightness, CART power or
    adjustments made while unpowered.

================================================================================
DOUGLAS DC-3 MODIFICATION 17: SUPERCHARGER CRITICAL ALTITUDE, FEATHERING OIL
                              LIMITS, COWL FLAP FLUTTER & AUX TANK UNPORTING
================================================================================
Target Systems : GAUGE_ndl_cyltemp/2, DC3_propfeather1/2, Lovis_Electrical_Overrides,
                 DC3_lever_cowl_flaps0/1, Lovis_Fuel_Boost_Overrides, LovisPersistence
Files Modified : dc3_interior.xml, dc3_interior_retrofit.xml, LovisPersistence.js

* HIGH BLOWER
  - The unsupported low-altitude, above-34-inHg wear and detonation squawk
    are removed. HIGH climb and takeoff exposure use the same per-engine
    power timer described above; normal continuous-power discipline remains
    pilot guidance. Historical blower log entries and faults are not cleared.
  - EFB engine diagnostics time continuous running-engine CHT above 230 C
    for the C-47 or 232 C for the DC-3 conversion. The references are advisory,
    including during permitted climb; they cause no additional wear and reset
    on cooling, engine stop or owner reload. These are working assumptions;
    configuration-specific native flight models remain unfinished.
  - The EFB launcher label and logbook heading identify mapped C-47 and DC-3
    aircraft separately. NATS is mapped as C-47; the existing Eastern,
    Northwest and Pennsylvania Central titles are mapped as DC-3 conversions.
    Unsupported titles show an unavailable label. Launcher refresh when
    switching aircraft remains unverified in MSFS.

* PROPELLER FEATHERING LIMITATIONS
  - The Classic feather button sends a propeller-lever command only when the
    custom oil quantity is at least 10 gallons. This threshold is unvalidated,
    and the SDK identifies the event as a lever command, not proof of actual
    feathering. Native feather-switch, blade position and electric pump
    behavior require simulator observation.
  - The former invented feather-pump current and voltage transients were
    removed; actual pump electrical load and cold-oil transit remain open.

* COWL FLAP HIGH-SPEED AIRFLOW BUFFET (> 161 mph IAS)
  - The existing Classic cowl-flap animation above 161 mph IAS is retained as
    an approximation; its threshold and motion are not historically
    validated. The MSFS DC-3 Operations Manual mentions possible buffet
    with open cowl flaps but does not establish this threshold.
  - The former cowl-airspeed engine wear and ENG squawk were removed from
    the shared persistence instrument for both Classic and Retrofit. The
    prior 161-mph IAS threshold and 0.05%/sec engine wear rate lack supporting
    evidence. Existing squawks and log entries are not automatically cleared.
    Dakota IV R-1830-90C Pilot's Notes, PDF page 18, recommend TRAIL for
    takeoff and climb and OPEN for ground running; their military equipment
    is not necessarily identical to the civilian configuration. Retrofit
    behavior remains otherwise untested.

* UNBAFFLED AUXILIARY FUEL TANK STEEP-PITCH UNPORTING (< 15 GAL)
  - Pickup Unporting Simulation: Reflects the unbaffled construction of the 
    DC-3 center auxiliary fuel tanks ('Center1' / 'Center2'). When either fuel 
    selector ('LeftFuelSelector' / 'RightFuelSelector') is set to an Aux tank 
    (Pos 1 or Pos 4) with less than 15.0 gallons remaining and aircraft pitch 
    exceeds +/-10°, fuel pickup unporting causes indicated fuel pressure 
    ('GAUGE_ndl_eng1/2_fuelpress') to oscillate until switched to a baffled 
    Main Tank or backed up by the overhead Electric Fuel Boost Pump.

================================================================================
DOUGLAS DC-3 MODIFICATION 18: RAPID DESCENT SHOCK COOLING, CARB HEAT DETONATION
                              & SINGLE-ENGINE WINDMILLING ASYMMETRIC YAW DRAG
================================================================================
Target Systems : GAUGE_ndl_cyltemp/2, Lovis_Asymmetric_Windmill_Drag (XML),
                 LovisPersistence.js (Thermal Drop Rate & Carb Detonation)
Files Modified : dc3_interior.xml, dc3_interior_retrofit.xml, LovisPersistence.js

* HIGH-POWER CARBURETOR TEMPERATURE WEAR
  - The former instant +18°C CHT needle offset has been removed. Native
    temperature changes and the existing separate wear rule are not proof
    that this condition causes actual detonation.
  - Modeled wear occurs at CAT above 40 C and manifold pressure above 32 inHg,
    irrespective of lever position. It degrades engine health at 0.04%/sec,
    sets ENG fault bit 2 and logs ENG1_CARB_TEMP / ENG2_CARB_TEMP. The power
    gate and wear rate are assumptions, not proof of detonation.

* RAPID DESCENT CYLINDER HEAD SHOCK COOLING (> 15°C/MIN DROP)
  - Thermal Shock Monitoring: Tracks live Cylinder Head Temperature rate-of-
    change across flights. Chopping throttles below 18.0" Hg in flight with 
    Cowl Flaps FULL OPEN (Pos 3) above 155 mph IAS cools the aluminum cylinder
    heads too rapidly (> 15.0°C/min drop), degrading 'L:Lovis_Wear_Eng1/2_Health' 
    at 0.03%/sec, setting the 'CHT' fault flag (Bit 4), and logging 
    'ENG1_SHOCK_COOL' / 'ENG2_SHOCK_COOL' in the Continuous Log.
  - Reinforces smooth step-down power reductions and keeping Cowl Flaps CLOSED 
    (Pos 0) during high-speed descents.

* SINGLE-ENGINE WINDMILLING PROPELLER ASYMMETRIC YAW DRAG
  - Unfeathered Windmilling Drag ('Lovis_Asymmetric_Windmill_Drag'): When an 
    engine fails in flight ('ENG FAILED:1/2') while the opposite engine remains 
    under power and the dead engine's propeller is unfeathered ('DC3_propfeather1/2 
    == 0'), an 18% asymmetric yawing trim offset pulls the aircraft toward the 
    windmilling propeller.
  - Feathering Recovery: Pressing the affected overhead Propeller Feathering 
    Button ('DC3_propfeather1/2 == 1') eliminates the windmilling blade drag 
    and restores neutral rudder trim symmetry.


================================================================================
DOUGLAS DC-3 MODIFICATION 19: COLD-WEATHER OPERATION, TROOP OXYGEN AND
                              EXTENDED FAULT MODELS (OFFLINE CANDIDATE)
================================================================================
Target Systems : LovisPersistence.js maintenance owner (state tracking),
                 Engines.xml / Hydraulics.xml (native effects), systems.cfg,
                 DC-3 Logbook EFB (diagnostics, squawks, service, troop masks)
Status         : Built and tested offline only; not yet validated in MSFS.

All rates and thresholds below are simulator ASSUMPTIONS chosen for believable
behavior, not sourced values. The maintenance owner only tracks state and
publishes LVars; every native effect is applied in XML and only while
failure effects are ON for the relevant group (Engines, Brakes, Hydraulics).
No saved-record fields were added: cold-weather state starts afresh each
session, and the troop-mask count resets to zero on load.

* COLD-SOAK STARTS AND OIL-COOLER CONGEALING
  - On a cold, stationary first load below -12 C, each stopped engine starts
    with congealed oil (up to 70 % at -30 C). Below -12 C it grows while an
    engine is stopped or idles with oil below 40 C, holds with oil 40-60 C,
    thaws at 0.5 %/min with oil of 60 C or more, at 2 %/min with oil of 75 C
    or more or MP of 26 inHg or more, and at 4 %/min above -5 C ambient
    (2026-12-08: warm idle oil previously kept congealing to 100 %).
  - Above 30 % congealing, the running engine's oil temperature is driven
    upward (blocked cooler) up to a 95 C ceiling. Expect high oil temperature
    during the initial warm-up and climb after a cold-soak start.
  - Inertia starter: below -10 C oil, an energized but unmeshed starter loses
    spin speed (up to 60 % drag), so cold energizing takes longer. This drag
    is not behind a failure-effects gate.

* INDUCTION (INTAKE) ICE
  - Builds 0.2 %/s (0.35 %/s in precipitation) while running in visible
    moisture between -15 C and 0 C with carburetor air at or below +5 C.
    Carb heat above +5 C clears it; ambient above +2 C also clears it.
  - Above 20 %, engine power factor falls to a floor of 0.76.

* FUEL ICING
  - Limited by water in the fuel strainer (25 mL = 100 %). Grows 1 %/min below
    0 C while running; clears above +2 C. Draining the strainer limits it.
  - Above 20 %, power factor falls to a floor of 0.52 (combined with intake).

* LOW CHT IN LONG COLD DESCENTS
  - Airborne, running, CHT below 120 C and MP below 20 inHg for over 300 s
    fouls the plugs at 0.05 %/s. Above 25 % fouling, ENG bit 64 is set and
    the existing plug-fouling power loss applies. CHT of 130 C or more resets
    the timer. A log entry records the first fouling of each descent.

* AIRFRAME FROST / ICE BEFORE TAKEOFF
  - Parked at or below 0 C with humidity of 80 % or more, frost builds at
    20 %/h (x6 in precipitation). It melts at 60 %/h above +2 C. A cold,
    humid first load starts at 30 % (60 % wet). DE-ICE / BRUSH OFF gives a
    30-minute holdover (assumption) before it can build again
    (L:Lovis_Frost_Holdover_Sec; EFB shows HOLDOVER nn MIN).
  - HUMIDITY ESTIMATE (2026-12-08): MSFS has no relative-humidity SimVar;
    AMBIENT RELATIVE HUMIDITY is unrecognized and read 0, which silently
    disabled frost, the humid carb-ice path, tank condensation and MP-line
    moisture. The owner now publishes L:Lovis_Humidity_Est (assumption):
    100 % in cloud, rain or snow; otherwise by visibility <1 km 100 %,
    <5 km 90 %, <10 km 75 %, else 60 %. EFB Cold Weather shows it.
  - Taking off with 20 % or more is logged. Native structural ice is
    unchanged; the frost value is advisory and shown in EFB diagnostics.
    It has no visual on the airframe; ice seen on the wings is native MSFS
    structural icing from the sim weather.
  - SETTLING SEED (2026-12-08): MSFS weather keeps changing for minutes
    after load (seen -7.8 C to -17 C, and +10.6 C to -17 C over about 3.5
    minutes). For up to 10 minutes after a parked
    first load, while on the ground with both engines stopped, the overnight
    congealing, frost and battery-temperature seed follow the settling
    ambient (never lowered). During the window, native engine oil and
    cylinder-head temperatures warmer than ambient are set to ambient, so the
    gauges show the overnight soak at once instead of after 5-10 minutes of
    native cooling (skipped while preheat or its retained heat is active;
    colder values are never raised). EFB Pre-flight COLD WEATHER OPS shows
    SETTLING while ambient is still changing and STEADY after it has held
    within 0.2 C for a minute (L:Lovis_ColdSoak_Status 1 / 2; 0 = closed).
    Starting an engine, leaving the ground or the frost service ends it.
  - EFB Pre-flight > LINE SERVICING > COLD WEATHER OPS: DE-ICE / BRUSH OFF
    AIRFRAME (second click confirms) clears it. It is no longer in the
    supply/tire item list.

* PITOT ICING (REVIEW ONLY, NO CHANGE)
  - Forward pitot icing uses the native MSFS pitot-ice model with the dual
    pitot heaters. The existing AFT pitot model in Deice.xml is unchanged.

* FROZEN SHIP BATTERY
  - The battery temperature lags ambient with a one-hour time constant and
    gains 10 C with an engine running. The freezing point follows charge:
    -7 C at 0 %, -15 C at 25 %, -24 C at 50 %, -35 C at 75 %, -57 C at 100 %.
  - 30 minutes below the freezing point sets Sys bit 32, removes 30 % of
    electrolyte and drops ship-battery voltage by 6 V. Shop service
    SHIP BATTERY: REPLACE clears it.

* TROOP OXYGEN (C-47 ONLY)
  - FLIGHT tab C-47 TROOP OXYGEN button puts all 28 troops on masks or takes
    them all off (one toggle; shows NOT FITTED on non-C-47 cabins). They draw
    from the copilot (bank 2) supply through automatic diluter-demand
    regulators when the bank 2 valve is open: each mask uses the crew AUTO-MIX
    flow, zero at 8,000 ft rising to full flow at 30,000 ft. When the bank
    cannot meet the demand, crew and troop flow are cut back together.
  - No physiological effect is modeled. The count is not saved.

* RANDOM EXTENDED FAULTS
  - They share the existing maintenance random-fault roll: 1.5 % per engine-
    running hour, of which these take 10 % (one of the five types at random).
    The squawk is always recorded; native effects follow the failure-effects
    group settings.
  - Governor runaway (ENG bit 128): forces fine pitch on that propeller
    unless it is feathered. RPM rises to the governor's maximum. Feather or
    reduce power; the propeller axis may contend with the override.
  - Magneto failure (ENG bit 256 left / 512 right): that magneto produces no
    power. Running on the dead magneto alone gives 5 % throttle authority;
    both magnetos selected with one dead gives 90 %. The engine is not
    stopped outright.
  - Fuel leak (ENG bit 2048): about 12 gal/h is removed from the tank
    selected for that engine while it runs.
  - Engine-driven hydraulic pump failure (Sys bit 64 left / 128 right): the
    pump delivery valve closes, so that pump no longer supplies pressure.
  - Electrical fire: a log entry asks for the main DC bus to be de-energized.
    After 120 s it sets Sys bit 256 (wiring damage). The fire goes out after
    10 s with the main DC bus below 1 V. Advisory only; no native fire.
    Shop service ELECTRICAL WIRING: INSPECT / REPAIR FIRE DAMAGE needs the
    bus dead.
  - Shop repairs: PROPELLER (governor), PLUG SET (magnetos), FUEL PUMP
    (fuel leak) and HYDRAULICS (pumps) clear the corresponding bits.

* BRAKE FADE (THERMAL)
  - Brake temperature rises with brake application times groundspeed and
    cools with a 10-minute time constant (5 minutes airborne). Above 450 C
    that side fades (native brake failure on that side). It recovers below
    250 C. A fade already applied is released when failure effects for
    Brakes are turned OFF. Diagnostics show both brake temperatures.


================================================================================
APPENDIX A: COMPLETE LVAR, WEAR SCALE, FAULT BITMASK & MAINTENANCE REFERENCE
================================================================================

--------------------------------------------------------------------------------
1. FLUID LEVELS & BATTERY STATE-OF-CHARGE (EFB TAB I: LINE SERVICING)
--------------------------------------------------------------------------------
Viewed on the MSFS 2024 EFB 'DC-3 Logbook' app (Tab I). When parked on the
ground (SIM ON GROUND = 1), both engines stopped (< 50 RPM), and Parking Brake
ON, clicking 'REPLENISH OIL, HYD & BATTERY' refills the maintenance values.
It does not refill the native hydraulic reservoir.

* L:Lovis_Eng1_Oil_Gal (5.0 - 29.0)
  - Left Engine R-1830 oil tank quantity in US Gallons (29.0 gal full).
  - Burns at ~1.2 qts/hr scaled by RPM (doubles to ~2.4 qts/hr if Engine 1
    health is below 75%). Oil pressure drops progressively below 20.0 gal.
  - Display Colors: > 20.0G Green | 15.1 - 20.0G Amber | <= 15.0G Red.

* L:Lovis_Eng2_Oil_Gal (5.0 - 29.0)
  - Right Engine R-1830 oil tank quantity in US Gallons (29.0 gal full).
  - Identical burn rate, wear multiplier, and low-oil pressure curve as Eng 1.

* L:Lovis_Hyd_Fluid_Pct
  - Persisted maintenance reserve; 100% corresponds to a 10-qt estimated
    sight level at the assumed cold native reference. Fault logic can reduce
    it and line service replenishes it; it does not set native quantity.
  - Engine suction closes at approximately 3 qt estimated, retaining the
    remainder for the hand pump while native supply exists.
  - Display Colors: > 65% Green | 31% - 65% Amber | <= 30% Red.

* L:Lovis_Battery_Charge_Pct (0.0 - 100.0)
  - Classic and workspace Retrofit candidate: saved SHIP charge, restored
    once on load (including zero),
    then read from ELECTRICAL BATTERY LEVEL in percent on advancing frames,
    even with SHIP off. Explicit parked/stopped service updates both native
    and saved charge. Invalid charge or failed write/readback stops the owner;
    uncertain native writes are not automatically retried.
  - Native charge affects native battery physics. A separate assumed
    starter-sag correction affects modeled voltage, not native voltage.
  - Display Colors: > 60% Green | 36% - 60% Amber | <= 35% Red.

* L:Lovis_Service_Aircraft (0 or 1)
  - Remote ground-crew servicing trigger (set to 1 in SPAD.neXt to trigger
    refill; automatically resets to 0 when all four fluids reach full).

--------------------------------------------------------------------------------
2. COMPONENT WEAR & HEALTH VARIABLES (0 - 100% SCALE — EFB TAB II)
--------------------------------------------------------------------------------
All 11 component health variables track mechanical condition from 10.0 to 100.0
on EFB Tab II (76-100% Green | 46-75% Amber | 10-45% Red).
De-icing boots additionally track estimated condition (0-100%) and powered
selected operating hours per airframe. Use accrues only with STRUCTURAL
DEICE SWITCH ON, either engine above 600 RPM, and the simulation advancing
and unpaused. This follows the existing pressure-indication gate; it is not
proof of actual boot inflation, counted distributor cycles or ice removal.
Condition decreases by a provisional 0.5 percentage point per operating hour,
bounded at zero. This is a simulator maintenance assumption, NOT a sourced
rubber service life. There is no calendar aging, effectiveness reduction,
new fault or squawk. The EFB shows boot condition only (no use-hours line).

* L:Lovis_Wear_Boots_Health / L:Lovis_Boots_Operating_Hours
  - Saved by the existing airframe owner, not a second local-storage record.
  - New records start at 100% / 0 hours. Legacy v2/v3 records are checksum
    verified, retain all existing fields and logs, and receive these defaults
    once. The next normal checkpoint writes schema v5 using the same slots
    and revision chain. Updated records require the updated runtime.
* Boot renewal (no separate replace command)
  - Real boots last roughly 7-10 years, so renewal is folded into scheduled
    work: the 100-HR inspection logs "DEICE BOOTS INSPECTED & RENEWED" and
    OVERHAUL AIRFRAME logs "DEICE BOOTS RENEWED". Both restore condition to
    100 and reset use time to zero, under their normal parked-service gates,
    and checkpoint through the existing owner.
  - Fluid servicing, preflight, 25/50-HR inspections and OVERHAUL ENGINES do
    not reset the boots. The former L:Lovis_Cmd_Replace_Boots is removed.
  - No installed records were edited or live renewals performed during
    development; offline migration/service checks use synthetic archives.

[Displayed on Manifold Selector Pos 2: BLEED INSTRUMENTS — Engines Page]
* L:Lovis_Wear_Eng1_Health / L:Lovis_Wear_Eng2_Health (10.0 - 100.0)
  - Left & Right R-1830 engine cylinder, piston ring, and bearing health.
  - Degrades at 0.08%/hr normal runtime, plus modeled wear from > 35" MP with
    cold oil (< 30°C), closed-throttle dives (> 2,450 RPM / < 15" MP), or
    native CHT > 260°C. Rates and thresholds are unvalidated.
    Doubles oil burn below 75%;
    triggers an engine fire at <= 15% health if CHT exceeds 260°C.

* L:Lovis_Wear_Prop1_Health / L:Lovis_Wear_Prop2_Health (10.0 - 100.0)
  - Left & Right Hamilton Standard Hydromatic propeller governor/hub health.
  - Degrades after more than five continuous seconds above 2,750 RPM.

* L:Lovis_Wear_Gen1_Health / L:Lovis_Wear_Gen2_Health (10.0 - 100.0)
  - Left & Right DC generator brush, commutator, and carbon-pile voltage 
    regulator condition (0.10%/hr base wear). Automatic single-generator
    overload wear is suspended pending validation. Wear raises the separate
    LoVis online/charging threshold from 1,150 RPM to 1,420 RPM; it does not
    set native relay cut-in or determine the displayed load sharing.

[Displayed on Manifold Selector Pos 1: OPPOSITE INST & ENG — Systems Page]
* L:Lovis_Wear_Flap_Health (10.0 - 100.0)
  - Wing flap structural and linkage integrity. Degrades above the separate
    structural speed schedule described at the start of this readme.
    Below 40%, flaps jam retracted (0%).

* L:Lovis_Wear_Gear_Health (10.0 - 100.0)
  - Landing gear struts, uplocks, and retraction linkage. Degrades if either
    main gear is extended above 160 mph IAS or on hard landings (< -450 fpm).

* L:Lovis_Wear_Hyd_Health (10.0 - 100.0)
  - Hydraulic pump seals, O-rings, and lines. The approximate bypass rule
    degrades health at 0.03%/sec (alongside 0.02%/sec reserve loss and a
    'HYD' Bit 4 squawk) when the selected flap handle is held out of neutral
    for > 15 seconds with engine pumps running and actuators stationary.
    The mechanical gear latch does not trigger this rule. Normal gear/flap
    motion does not currently deduct maintenance reserve.

* L:Lovis_Wear_Vac_Health (10.0 - 100.0)
  - Carbon-vane vacuum pump condition (degrades at 0.12%/hr runtime).

* L:Lovis_Wear_Brakes_Health (10.0 - 100.0)
  - Expander-tube wheel brake linings. Degrades on hard touchdowns (< -450 fpm)
    or heavy toe braking (> 35%) on the ground above 52 mph IAS.

--------------------------------------------------------------------------------
3. HOBBS METERS, INSPECTION TIMER, CYCLES, FIRE & ACTIVE FAILURE FLAGS
--------------------------------------------------------------------------------
* L:Lovis_Hobbs_Eng1 / L:Lovis_Hobbs_Eng2 (0.0 - 999999.0) — Displayed on Pos 0
  - Oil-pressure-switch engine Hobbs meters (HB1 / HB2 on Comm 2). Accumulate
    whenever that engine's oil gallery pressure exceeds 20 PSI. Persist
    permanently across flights and are never wiped by inspections or overhauls.

* L:Lovis_Flight_Last (0.0 - 999.0) — Displayed on Pos 0 (LAST:xx.xH)
  - Tracks the duration in hours of your most recent flight leg (from first
    engine oil pressure > 20 PSI until final engine shutdown).
	
* L:Lovis_Plug_Foul_1 / L:Lovis_Plug_Foul_2 (0.0 - 100.0)
  - Per-engine stored fouling percentage. Automatic buildup is suspended.
    Existing values still cause a single-magneto penalty above 25%; existing
    PLG squawks remain until cleanup or engine overhaul. The existing modeled
    cleanup conditions and their unvalidated rate are described above.

* L:Lovis_Carb_Ice_1 / L:Lovis_Carb_Ice_2 (0.0 - 100.0)
  - Per-engine modeled ice percentage, using native carburetor temperature,
    moisture and manifold pressure as described in modification 15. It
    progressively restricts power above 15% and melts when native CAT exceeds
    15°C. Native/custom icing overlap remains unvalidated.

* L:Lovis_Hours_Since_Insp / L:Lovis_Hours_Since_50Hr_Insp /
  L:Lovis_Hours_Since_100Hr_Insp (0.0 - 999999.0)
  - Aircraft operating hours since the respective 25/50/100-hour sign-off.
    Legacy 10-hour reset commands are refused; use the EFB inspection buttons.
    These counters do not drive a reliability curve. See the candidate section
    above for migration, inspection scope and individual component work.

* L:Lovis_Landing_Cycles (0 - 99999) — Displayed on Pos 1 (CYC:xxx)
  - Lifetime airframe touchdown counter (+1 per airborne-to-ground transition).
  - Persists permanently across flights and is NOT wiped by shop overhauls.

* L:Lovis_Fire_Eng1 / L:Lovis_Fire_Eng2 (0 or 1)
  - Active engine fire flag. Fails engine, triggers 4 Hz CHT needle flicker
    (182°C-200°C), and flashes front-panel yellow warning lamp at 2 Hz.
    Extinguished via Floor Fire Panel ('Fire_door' + 'ExtinguisherSelector' +
    'ExtinguisherPULL').

* L:Lovis_CO2_Bottle_Used (0 or 1) — Displayed on Pos 1 (CO2:OK / CO2:MT)
  - Single-shot CO2 fire extinguisher bottle status (0 = Charged, 1 = Empty).
  - Recharged to 0 (CO2:OK) via Pos 1 + Left Fuel Boost Pump ON.

* L:Lovis_Fail_EngFPump1 / L:Lovis_Fail_EngFPump2 (0 or 1)
  - Engine-driven mechanical fuel pump failure. Drops fuel pressure to 0 PSI
    and starves the engine unless the overhead Electric Fuel Boost Pump is
    switched ON (> 18V DC bus), restoring 12.5 PSI bypass pressure.

* L:Lovis_Fail_Gen1 / L:Lovis_Fail_Gen2 / L:Lovis_Fail_Vac (0 or 1)
  - Modeled random accessory failure flags. The XML intends to synchronize
    these with native alternator and vacuum failures, but execution and
    failure ownership are not yet verified. Toggle events can invert an
    existing native failure; do not assume overhaul safely repairs it.

* L:Lovis_Fail_Eng1 / L:Lovis_Fail_Eng2 / L:Lovis_Fail_BrakeL / L:Lovis_Fail_BrakeR (0 or 1)
  - Modeled random engine and left/right brake failure flags. Repaired via
    Pos 2 (Engines) or Pos 1 (Brakes) overhaul.

* L:Lovis_Persistence_Ready (-2, 0, 1, or 2)
  - Storage status diagnostic: 2 = MSFS Profile Cloud Storage Active |
    1 = Local Storage Fallback | 0 = Booting | -2 = Script Error.

* L:Lovis_Calc_Bus_Volts
  - Classic and the workspace Retrofit candidate use nonnegative native
    main-bus voltage with a provisional SHIP starter-sag correction. The
    voltmeter and selected LoVis-dependent systems use this modeled voltage.

* L:Lovis_Bus_Brightness_Factor (0.0 - 1.0)
  - Approximate squared, clamped native-voltage ratio: (clamp(V/28, 0, 1))^2.
    Classic exterior brightness uses it; Classic cockpit dimming is stepped.

* L:Lovis_Fail_GenReg1 / L:Lovis_Fail_GenReg2 (0 or 1, persisted)
  - Persisted historical regulator flags; new random generator/regulator faults
    and the synthetic runaway indication are suspended.

* L:Lovis_Gen1_Relay_Tripped / L:Lovis_Gen2_Relay_Tripped (0 or 1, persisted)
  - Persisted LoVis relay flags. Automatic invented trips are suspended;
    RESET clears the corresponding flag. Native power interaction is unverified.

* L:Lovis_Log_Code / L:Lovis_Log_Val (SPAD.neXt Diagnostic Event Recorder)
  - Logs the most recent wear/fault trigger code and exact value:
    1 = Flap Overspeed (mph IAS; entries before the MPH conversion are knots)
	2 = Gear Overspeed (mph IAS; entries before the MPH conversion are knots)
	3 = Prop RPM
    4 = Engine Abuse (MP / Carb Heat >32" MP; older logs may include cowl IAS)
    5 = CHT Over-Temp (°C) or Rapid Descent Shock Cooling (°C/min)
	6 = Plug Foul (%)
	7 = High-Blower Detonation (MP)
    8 = Hard Landing (fpm) or High-Speed/Unlocked-Tailwheel Braking (mph IAS).

--------------------------------------------------------------------------------
4. MULTI-FAULT BITMASK CODES (CYCLES EVERY 2.5 SECONDS ON COMM 2 / NAV 2)
--------------------------------------------------------------------------------
Multiple active faults add together using bitwise flags so no fault ever
overwrites another.

* Per-Engine Fault Bitmasks: L:Lovis_Fault_Eng1 & L:Lovis_Fault_Eng2
  - Bit 1  : PROP — Modeled overspeed after five seconds above 2,750 RPM.
    Older squawks may also come from the prior 2,700-RPM threshold or the
    removed 90-second takeoff-RPM rule.
  - Bit 2  : ENG  — Cold-oil over-boost, closed-throttle dive, or engine failure
  - Bit 4  : CHT  — modeled CHT above 260°C or shock-cooling squawk
  - Bit 8  : GEN  — Generator offline squawk
  - Bit 16 : FIRE — R-1830 engine fire
  - Bit 32 : PMP  — Engine-driven fuel pump failure
  - Bit 64 : PLG  — Spark plug fouling squawk; set by low-CHT descent fouling
    above 25 % (Modification 19).
  - Bit 128 : GOV — Governor runaway (random fault; Modification 19)
  - Bit 256 : MAG L — Left magneto dead (random fault)
  - Bit 512 : MAG R — Right magneto dead (random fault)
  - Bit 2048 : LEAK — Engine fuel leak from the selected tank (random fault)

* Airframe & Systems Fault Bitmask: L:Lovis_Fault_Sys
  - Bit 1  : FLAP — Flap overspeed (separate structural speed schedule)
  - Bit 2  : GEAR — Landing gear overspeed (> 160 mph IAS)
  - Bit 4  : HYD  — Hydraulic system leak / pressure loss
  - Bit 8  : VAC  — Carbon-vane vacuum pump failure
  - Bit 16 : BRK  — Hard touchdown (< -450 fpm) or high-speed/unlocked-TW braking
  - Bit 32 : BAT  — Ship battery frozen; case damage (Modification 19)
  - Bit 64 : HYD L — Left engine-driven hydraulic pump failed (random fault)
  - Bit 128 : HYD R — Right engine-driven hydraulic pump failed (random fault)
  - Bit 256 : WIRE — Electrical fire wiring damage (Modification 19)
  (Example: Setting value to 31 cycles all 5 original system faults.)

--------------------------------------------------------------------------------
5. QUICK EFB LOGBOOK & RAMP SERVICING REFERENCE (ENGINES < 50 RPM, BRAKE ON)
--------------------------------------------------------------------------------
Open MSFS 2024 EFB Tablet (Tab) -> 'DC-3 Logbook':
* Tab I  (Line Servicing) : View OIL1, OIL2, HYD, BAT, CO2, LAST LEG -> Click
                            'REPLENISH OIL, HYD & BATTERY' to service the
                            maintenance reserves, not the native reservoir
                            - Select an item (PREVIOUS/NEXT), then SERVICE
                              SELECTED ITEM (second click confirms); fuel
                              drains affect only the selected sump/strainer.
                              Values are already displayed, so there is no
                              separate inspect/sample or preflight sign-off.
* Tab II (Shop Overhaul)  : View component health %, estimated boot condition
                            & active squawks ->
                            - 25/50/100-HR: Logged findings/sign-off; no repair
                              or replenishment, except 100-HR renews the boots
                            - INSPECT SELECTED ITEM: Log condition only
                            - OVERHAUL / REPAIR SELECTED ITEM: Confirm targeted work
                            - 'OVERHAUL ENGINES'  : Overhaul Eng/Prop/Gen & Plugs
                            - 'OVERHAUL AIRFRAME' : Overhaul Flap/Gear/Hyd/Vac/Brk
                              and renew de-icing boots
* Tab III (Continuous Log): View 250-entry flight, maintenance & squawk logbook,
                            filter by category, or click 'COPY LOG' to export
================================================================================
