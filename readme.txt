================================================================================
LOVIS SIMULATION DUCKWORKS DC-3 ENHANCEMENTS
================================================================================
This mod was developed using VS Code Studio with GitHub and AI.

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
  Status: Used in conjuction with the Lovis DC-3 Mod

Mod name: Duckworks Castering Tailwheel and Icing Mod
  Author: Duckworks
  Version: No version number listed
  Community package folder: E:\Microsoft Flight Simulator\MSFS Addons\Aircraft\zzzzz-duckworks-castering-icing-dc-3
  Download: Obtain from the original mod source; temporary Discord link removed.
  Purpose: Castering wheel and icing improvements
  Status: Used in conjuction with the Lovis DC-3 Mod

Livery:
  Name and author: DC-3 PCA NC25693 by jamespejam
  Version: 2.1
  Community folder: E:\Microsoft Flight Simulator\MSFS Addons\Liveries\Aircraft Liveries\DC-3\DC3-PennsylvaniaCentral_NC25693
  Download page: https://flightsim.to/addon/69681/douglas-dc-3-pennsylvania-central-airlines

Dependency status: Used together; not yet tested separately.

================================================================================
READ-ONLY LIVE TEST TELEMETRY (DEVELOPMENT TOOL)
================================================================================
With the Classic aircraft loaded, run from the Git workspace:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1
For a short sequence of snapshots:
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\Read-MsfsTelemetry.ps1 -Samples 10

RemoteSigned applies only to that PowerShell process, allowing these locally
created scripts without changing the saved Windows execution policy.

This local, read-only SimConnect client returns timestamped JSON snapshots
of both engines, throttle inputs/outputs, oil, health, failures and bus voltage.
It sends no control events, writes no SimVars/LVars and changes no aircraft
files. No network listener, simulator restart or package redeployment is needed.
Snapshots are taken on demand; this is not an always-connected background service.
Each sample includes the aircraft TITLE; use Classic only for current testing.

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
deferred. The Classic hydraulic animation's missing RPN closing brace has
also been corrected, without retuning its pressure calculations.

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
    including displayed values of 143-150 KIAS, confirming that the former
    cowl airspeed rule triggered on both sides. Flaps were moved to TRAIL
    before the oil measurement. After landing, a user-authorized engine
    overhaul cleared both squawks and restored engine, propeller and
    generator health to 100%; native failure flags remained clear.
  - In a subsequent Classic flight, each throttle responded independently
    to small cruise adjustments. Both cowl selectors were OPEN for six
    samples at 138.1-139.2 KIAS, with no new squawks or accelerated wear
    observed in those samples. This attempt did not reach the former
    >140 KIAS trigger; a later brief above-threshold check is noted below.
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
  - No replacement duration-based damage rule has been added. This is not
    permission to exceed applicable operating limits. The existing immediate
    >2755 RPM wear and PROP rule remains unchanged but is not validated for
    this installation. Existing squawks, wear and log entries are preserved.
    Both variants use the shared rule; Retrofit live checks are pending.
  - A subsequent Classic takeoff sampled about every two seconds showed both
    engines above 2650 RPM for approximately 36.7 seconds between adjacent
    above-threshold samples, with maxima of 2724/2729 RPM. Prop health stayed
    99.939%/100%; the existing left PROP bit remained and no new fault bits
    appeared. This did not exercise the removed 90-second condition live.
    After landing, modeled plug fouling read 13.68%/12.16% left/right;
    its cause and onset were not continuously sampled. Nothing was cleared.
  - In the same flight, five samples spanning about 4.2 simulation seconds
    showed both cowl selectors OPEN at 141.06-141.17 KIAS. Engine health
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
Calibration Ref: Type G-2 De-Icer Pressure Specification (7.5 - 8.5 PSI Oper.)

--------------------------------------------------------------------------------
1. SUMMARY OF OVERHAUL
--------------------------------------------------------------------------------
This modification completely strips away the stock, simplified background 
hydraulic logic preset by the developer (which relied on a slow-building 
accumulator variable 'L:totalhydraulicpress') and implements an authentic, 
historically accurate dual engine-driven pneumatic manifold system with 
Goodrich Type G-2 distributor valve boot inflation pulsation.

The indicator gauge now simulates the physical mechanics of vacuum/pressure 
pumps (such as classic Pesco engine pumps) cross-fed through a check-valve 
manifold to drive the wing and tail surface de-icing boots.

--------------------------------------------------------------------------------
2. COMPONENT LOGIC & SYSTEM MECHANICS
--------------------------------------------------------------------------------
* MASTER SYSTEM GATEWAY
  The entire logic chain is isolated behind the 'A:STRUCTURAL DEICE SWITCH' 
  (Wing/Surface De-ice). If the switch is toggled OFF, air pressure safely 
  vents and the gauge stays seated at 0 PSI.

* DUAL ENGINE PARALLEL REDUNDANCY
  The code reads the live rotational speeds of both powerplants simultaneously. 
  By running a stack 'max' comparison, the system simulates a parallel check-valve 
  manifold. If Engine 1 or Engine 2 fails, experiences power loss, or is feathered, 
  the remaining operational engine continuously backfills air volume to prevent 
  a pneumatic collapse. 

* DYNAMIC THROTTLE SCALING
  The fixed, snapping steps from earlier iterations have been replaced with a 
  true sliding mathematical formula. The raw engine RPM is parsed, registered, 
  and divided by a scaling factor to cleanly translate engine rotation into 
  physical air pressure:
  
  - Low Idle Range (< 600 RPM) : 0 PSI (Insufficient rotational speed)
  - Flight Idle (~1000 RPM)    : ~3.7 PSI (Needle idles below target green arc)
  - Cruise Power (~2100 RPM)   : ~7.9 PSI (Needle centers perfectly in green arc)

* REAL-WORLD PRESSURE BYPASS (REDLINE CAP)
  On the real DC-3, a pressure relief safety valve keeps lines from bursting at 
  high manifold pressures. The script introduces a strict '90 min' ceiling clamp. 
  Even at high takeoff settings or max 3500 RPM tests, the needle caps flawlessly 
  at 9.0 PSI—aligning precisely with the red warning line on the Type G-2 dial face.

* DISTRIBUTOR VALVE BOOT INFLATION PULSATION (7-SECOND CYCLE)
  Simulates the electric distributor valve cycling inflation air between the 
  wing and tail stabilizer boots every 7 seconds ('E:SIMULATION TIME, seconds 7 %'). 
  During each 1.2-second boot inflation shift, manifold pressure dips smoothly 
  by ~1.5 PSI (15 animation steps) before recovering back into the green arc.

--------------------------------------------------------------------------------
3. VERIFIED DE-ICING XML CODE BLOCK
--------------------------------------------------------------------------------
<Component ID="Lovis_Deice_Boot_Cycle_Overrides">
    <UseTemplate Name="AH_GT_Part_Anim">
        <ANIM_NAME>GAUGE_ndl_eng2_HydPress</ANIM_NAME>
        <ANIM_CODE>
            (A:STRUCTURAL DEICE SWITCH, bool) if{
                (A:GENERAL ENG RPM:1, rpm) (A:GENERAL ENG RPM:2, rpm) max s0
                l0 600 &gt; if{
                    l0 26.5 / 90 min
                    (E:SIMULATION TIME, seconds) 7 % 1.2 &lt; if{ 15 - }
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
- 90 Steps  = 9.0 PSI (Safety Valve Cap / Redline Hard Target)
- 100 Steps = 10.0 PSI(Vertical Index Line)


================================================================================
DOUGLAS DC-3 MODIFICATION 3: SPERRY A-3 GYROPILOT SERIES VACUUM INTERLOCKS
================================================================================
Target Systems : SPERRY_gauge_vacuum_needle & GAUGE_ndl_SUCTION
Description    : Wires both Sperry Gyropilot vacuum indications in series 
                 through the Hydraulic Panel Emergency Autopilot Valve 
                 ('L:APhydroValve') and the Pedestal Automatic Pilot ON/OFF 
                 Knob ('L:Duckworks_Switch_AP_Emergency_Position').

* SERIES ISOLATION & RPM SCALING
  - If either valve is closed (OFF), the Sperry gyros are isolated and the 
    vacuum gauge drops immediately to 0" Hg.
  - When both valves are ON, suction scales dynamically from dual-engine RPM 
    (max RPM / 400) and regulates at 4.15" Hg inside the green operating arc.


================================================================================
DOUGLAS DC-3 MODIFICATION 4: DC GENERATOR CUT-IN, HIGH-DRAW LOADS & VOLTMETER
================================================================================
Target Systems : GAUGE_ndl_ampsB (Left), GAUGE_ndl_ampsA (Right), GAUGE_ndl_volt
Component ID   : Lovis_Electrical_Overrides & Lovis_Wear_And_Servicing

* REVERSE-CURRENT RELAY CUT-IN (1,150 RPM THRESHOLD)
  - Below 1,150 RPM or with Generators OFF: Both -80 to +80 ammeters swing left 
    of center '0' into live battery discharge proportional to active electrical 
    loads (including dedicated high-draw resistive load modeling for Pitot Heat 
    [~12A total] and Landing Lights [~16A total]).
  - Above 1,150 RPM with Generators ON: Relays engage and both ammeters swing 
    right of center '0' into positive charging current.
  - Dead Bus (Battery & External Cart OFF): Both ammeters rest dead-center at 0A.

* VOLTMETER OVERHAUL, GPU CLAMP & BATTERY STATE-OF-CHARGE SAG
  - Fixes Duckworks' 'if {' RPN syntax bug in the base voltmeter template.
  - Displays true battery voltage (~24.5V with load sag and proportional voltage 
    drop as 'L:Lovis_Battery_Charge_Pct' depletes) when operating on battery 
    alone, regulates at 28.0V when engine generators are online, and clamps 
    External Power / Battery Cart voltage at 29.5V so the needle never pegs 
    past the 30V dial stop.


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

* CHECK-VALVE MANIFOLD, SPERRY DIAL SCALING & STAR SHUTOFF VALVE
  - Connects both engine-driven hydraulic pumps via a parallel check-valve 
    manifold ('max'), maintaining full system pressure during single-engine 
    operations or feathering.
  - Calibrates the front-panel Automatic Pilot Oil Pressure gauge ('GAUGE_ndl_
    eng1_HydPress') linearly to the custom 0-150-300 PSI dial face (0.6667 
    steps/PSI) with two-stage Sperry A-3 regulator staging:
    - AP Shut-Off/Regulator Valve Closed ('L:APhydroValve == 0') : 0 PSI.
    - AP Shut-Off Valve Open ('1') & Pedestal Lever OFF ('0')   : 60 PSI 
      initial regulator setup pressure.
    - AP Shut-Off Valve Open ('1') & Pedestal Lever ON ('1')    : 80-100 PSI 
      engaged operating pressure scaled from 1,000 RPM to cruise RPM (with 
      transient gear-transit pressure dip).
  - Star Shutoff Valve ('L:HydShutOffValve'): Opening the valve allows the 
    manual Hydraulic Hand Pump to charge accumulator pressure (with a ~60s 
    bleed-down if left open); closing the valve traps pressure with realistic 
    slow accumulator seepage (~50 min to zero when 'Lovis_Wear_Hyd_Health' 
    >= 75%, or 5x faster bypass seepage when seals are worn below 75%).

* RELIEF-VALVE BYPASS OVERHEATING ("SPLITTING THE VALVES" NEUTRAL DISCIPLINE)
  - Monitors the open-center Flap Selector ('L:FlapSelector') and Landing Gear 
    Latch ('L:DC3_Gear_latch') whenever engine pumps are turning (> 600 RPM) 
    and actuators are stationary. Leaving either selector engaged out of 
    neutral for > 15.0 seconds forces fluid across the 875 PSI relief valve, 
    overheating the oil, degrading 'L:Lovis_Wear_Hyd_Health' at 0.03%/sec, 
    depleting 'L:Lovis_Hyd_Fluid_Pct' at 0.02%/sec, and logging a 'HYD' 
    squawk (Bit 4) until returned to neutral.

* COLD-SOAKED MIL-H-5606 VISCOSITY SURGE, DEMAND DIPS & 3.0-QUART STANDPIPE
  - Cold MIL-H-5606 Viscosity Surge: In sub-freezing ambient temperatures 
    (OAT < 0°C while engine compartment oil temp < 40°C), thickened mineral 
    hydraulic oil raises indicated manifold pressure by up to +150 PSI 
    (+15 dial steps, capped at the 875 PSI relief valve) until warmed up.
  - Simulates realistic hydraulic manifold pressure drops while landing gear 
    struts (15-step drop), wing flaps (8-step drop), or engine cowl flaps 
    (3-step twitch) are actively in transit, recovering smoothly to regulated 
    pressure once locked.
  - Models the real DC-3 10-quart reservoir standpipe: engine-driven pumps 
    sag below 45% fluid and lose suction at or below 30% (3.0 quarts), 
    preserving the final 3 quarts exclusively for manual Hydraulic Hand Pump 
    ('L:hydpumpcount') strokes until serviced.

* HYDRAULIC RESERVOIR SIGHT GLASS BALL ('hydsightball_anim')
  - Drives the rear-cockpit hydraulic reservoir sight glass indicator across 
    its full 3D travel (0 = Top 'FILL TO THIS LEVEL' arrow at 100% / 10.0 qt, 
    100 = Middle refill threshold arrow at 0%), including downward fluid 
    displacement when the accumulator is pressurized.


================================================================================
DOUGLAS DC-3 MODIFICATION 7: RESISTANCE-BULB TEMPERATURE GAUGE BUS POWER
================================================================================
Target Systems : GAUGE_ndl_carbtemp, GAUGE_ndl_carbtemp2 (CAT), 
                 GAUGE_ndl_cyltemp, GAUGE_ndl_cyltemp2 (CHT)
Component ID   : Lovis_Temp_Gauge_Power_Overrides (Appended to interior XMLs)

* 24V DC BUS POWER DEPENDENCY
  - Models authentic electrical resistance-bulb gauge behavior by gating both 
    Carburetor Air Temperature (CAT) and Cylinder Head Temperature (CHT) 
    indicators behind main DC bus voltage (>18V).
  - With Battery and Generators OFF (Cold & Dark), CAT and CHT needles drop to 
    their unpowered resting stops (-10°C / 0°C) while the mechanical capillary 
    Oil Temperature gauges continue reading live oil temperature.
	
* RADAR ALTIMETER ALTITUDE LIMIT LAMP BUS GATING ('lowaltvis')
  - Gates the red Radar Altimeter Altitude Limit warning lamp behind live 
    main 24V DC bus voltage (>18V) and active avionics/radar altimeter power, 
    preventing false illumination during Cold & Dark ramp states.


================================================================================
DOUGLAS DC-3 MODIFICATION 8: R-1830 RADIAL ENGINE OIL PRESSURE VISCOSITY
================================================================================
Target Systems : GAUGE_ndl_eng1_oilpress, GAUGE_ndl_eng2_oilpress
Component ID   : Lovis_Radial_Oil_Pressure_Overrides (Appended to interior XMLs)

* TEMPERATURE, RPM & OIL QUANTITY VISCOSITY CURVE
  - Models heavy 120-weight radial aviation oil behavior across all operating 
    regimes of both Pratt & Whitney R-1830 Twin Wasp engines:
  - Cold Start Surge (< 30°C Oil Temp): Thick oil pushes pressure up near the 
    85-95 PSI relief range until oil warms up into the 65-75 PSI green arc.
  - Hot Idle Sag (> 75°C Oil Temp at < 1,500 RPM): Thinned hot oil sags 
    realistically down toward 35-45 PSI at low taxi/rollout RPM, recovering 
    immediately into the green arc when power is applied.
  - Symmetrical Low Oil Quantity Pressure Drop (< 20 Gallons): Progressively 
    reduces oil pressure on both Engine 1 and Engine 2 as persisted oil 
    quantity ('L:Lovis_Eng1_Oil_Gal' / 'L:Lovis_Eng2_Oil_Gal') burns below 
    20 gallons.


================================================================================
DOUGLAS DC-3 MODIFICATION 9: ELECTRIC FUEL BOOST PUMP PRESSURE DELTA
================================================================================
Target Systems : GAUGE_ndl_eng1_fuelpress, GAUGE_ndl_eng2_fuelpress
Component ID   : Lovis_Fuel_Boost_Overrides (Appended to interior XMLs)

* PRE-START MIXTURE PRIMING & IN-FLIGHT BOOST DELTA
  - Preserves Duckworks' realistic pre-start boost pump and mixture priming 
    progression (7.5 PSI cutoff, 11 PSI cracked, 15 PSI Auto-Rich, 17 PSI 
    Full Rich) while adding +3.5 PSI of positive boost pressure in flight 
    when electric fuel boost pumps are active on main DC bus power (>18V).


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
  - BLEED ENG LINES (State 0): Vents the engine sense tubes to ambient 
    pressure to clear condensed oil and fuel vapor from the lines.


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
  - Hydraulic Fluid Seepage: Tracks gradual reservoir depletion 
    ('L:Lovis_Hyd_Fluid_Pct') during gear and flap cycles, degrading main 
    hydraulic manifold pressure below 45% and cutting engine-driven pumps at 
    the 30% (3.0-quart) standpipe reserve threshold.
  - Battery Charge & Discharge: Tracks net charging above 1,150 RPM with 
    generators online versus net drain on battery alone ('L:Lovis_Battery_Charge_Pct'), 
    sagging voltmeter readout as battery charge depletes.

* CROSS-SESSION PERSISTENCE ('GetStoredData' / 'SetStoredData')
  - Uses an HTML/JS cockpit gauge ('LovisPersistence.html' wired onto 
    [VCockpit01] at 0,0,512,70) that loads '/JS/dataStorage.js' to save all 
    four fluid and battery variables every 3 seconds to MSFS's persistent 
    user profile storage and restore them automatically across full MSFS 
    restarts ('L:Lovis_Persistence_Ready == 2').

* MSFS 2024 EFB DC-3 LOGBOOK — TAB I: LINE SERVICING
  - Replaced the earlier Collins radio overlay so Comm 1 / Nav 1 remain pure
    navigation and communication radios at all times.
  - Open the MSFS 2024 Electronic Flight Bag (EFB) and select 'DC-3 Logbook'
    ('Tab I: Line Servicing') to inspect live Engine 1 & 2 oil quantities,
    hydraulic reservoir %, 24V battery charge %, CO2 bottle status, and last
    flight leg duration.
  - When parked on the ground ('SIM ON GROUND') with both engines stopped
    (< 50 RPM) and Parking Brake ON, clicking 'REPLENISH OIL, HYD & BATTERY'
    replenishes Engine 1 & 2 oil to 29.0 gal, hydraulic fluid to 100%, and
    battery charge to 100%, logging a signed entry in the continuous logbook.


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
    < 15" MP), or Cylinder Head Temperatures above 245°C. Degraded engines 
    run hotter on CHT (+0.25°C per % lost) and burn oil twice as fast (< 75%).
  - Per-Engine Prop Overspeed ('Lovis_Wear_Prop1_Health', '_Prop2_Health'):
    Exceeding the retained, unvalidated 2,755 RPM threshold degrades
    propeller governor/hub health and logs 'PROP'.
  - Flap & Landing Gear Overspeed ('Lovis_Wear_Flap_Health', '_Gear_Health'): 
    Two-stage DC-3 flap protection degrades structural health above 135 KIAS 
    for approach flaps (<= 50%) or above 112 KIAS for full landing flaps 
    (> 50%), and above 135 KIAS for landing gear. Flap health below 40% jams 
    flaps retracted ('0 > K:FLAPS_SET') until overhauled.
 - Landing Cycles & Brake Wear ('Lovis_Landing_Cycles', '_Brakes_Health'): 
    Counts every airborne-to-touchdown cycle and degrades brake/gear health 
    on hard landings (> -450 fpm) or high-speed toe braking (> 45 KIAS).

* 3-PHASE BATHTUB CURVE & ENGINE-DRIVEN FUEL PUMP FAILURES
  - Tracks engine runtime since last inspection ('L:Lovis_Hours_Since_Insp') 
    across three reliability phases: Phase 1 Post-Inspection Infant Mortality 
    (0.0-1.0 hr), Phase 2 Normal Baseline (1.0-10.0 hrs), and Phase 3 Overdue 
    Wear-Out (> 10.0 hrs).
  - Weighted random squawks include hydraulic leaks, Generator 1/2 offline, 
    vacuum pump failure, left/right brake failure, engine failure, and 
    Engine-Driven Fuel Pump failure ('L:Lovis_Fail_EngFPump1' / '_EngFPump2').
  - Engine-Driven Fuel Pump Failure Recovery: Drops that engine's fuel 
    pressure to 0 PSI and starves the engine unless the pilot turns ON the 
    overhead Electric Fuel Boost Pump (> 18V DC bus), restoring 12.5 PSI bypass 
    pressure and normal engine operation.

* R-1830 ENGINE FIRE & FLOOR-MOUNTED CO2 EXTINGUISHER SYSTEM
  - Triggered by sustained redline CHT (> 260°C) with critically worn engines 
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
    lifetime landing cycles, and hours remaining until the next 10-hour
    inspection ('INSP DUE' / 'OVERDUE!').
  - Tab II (Shop Overhaul): Displays live condition percentages for all 11
    powerplant and airframe components, spark plug fouling %, and active
    discrepancies. When parked on the ground (< 50 RPM, Parking Brake ON),
    three ground-crew buttons execute signed shop actions:
    - '10-HR INSPECTION'   : Resets the 10-hour inspection timer to 0.0H.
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
  - Tab IV (Diagnostics): Optional read-only live engine and electrical
    readings, including precise oil and health values, boost and failure
    flags, native failure ownership, RPM and throttle. The view requests
    readings approximately twice per second while open; paused values may
    remain unchanged. N/A means a reading could not be obtained, while zero
    alone does not establish that the LoVis gauges are initialized. Native
    CHT is not necessarily the modified cockpit indication. The diagnostics
    tab has no fault-injection or servicing controls. Green marks active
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
    above 25 KIAS with the tailwheel unlocked ('TAILWHEEL LOCK ON:1 == 0')
    accelerates brake lining wear ('Lovis_Wear_Brakes_Health' on Pos 1).

================================================================================
DOUGLAS DC-3 MODIFICATION 14: COWL FLAP CHT THERMAL COUPLING
================================================================================
Target Systems : GAUGE_ndl_cyltemp, GAUGE_ndl_cyltemp2 (CHT), 
                 DC3_lever_cowl_flaps0/1, Lovis_Plug_Foul_1/2
Component ID   : Lovis_Temp_Gauge_Power_Overrides (XML) & LovisPersistence (JS)

* 4-POSITION COWL FLAP THERMAL COUPLING
  - Connects the 4-position cockpit Cowl Flap levers ('0' = CLOSE, '1' = OFF,
    '2' = TRAIL, '3' = OPEN) directly to Cylinder Head Temperature (CHT):
  - High-Power Climb with Cowl Flaps CLOSED (Pos 0, MP > 30" Hg): Adds up to
    +25°C to CHT, driving cylinder temps toward the 245°C wear/warning zone
    unless opened to TRAIL (Pos 2) or OPEN (Pos 3).
  - Standard Trail / Off (Pos 2 / Pos 1): Neutral baseline (0°C offset),
    centering cruise CHT around 185-195°C.
  - Low-Power Cruise / Descent with Cowl Flaps OPEN (Pos 3, MP < 28" Hg):
    Pulls CHT down by up to -22°C to reflect high-airflow cylinder cooling.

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
  - Models gradual induction throat ice accumulation (0% - 100%) driven by
    outside air temperature, visible moisture/humidity, and manifold pressure:
  - High Icing Risk (+0.45%/sec): OAT -8°C to +16°C in clouds, rain or snow
    with reduced throttle (MP < 25" Hg). The no-precipitation mask is not
    treated as precipitation.
  - Moderate Icing Risk (+0.20%/sec): OAT -5°C to +18°C with relative humidity
    above 65% and reduced throttle (MP < 23" Hg).
  - Progressive Power & Manifold Pressure Sag: Above 15% ice, induction throat
    restriction progressively reduces effective throttle and manifold pressure
    (up to 35% power loss at 100% ice).
  - The accumulation rates and simulator humidity input still require
    validation; current ice percentages do not establish actual icing.

* MANUAL CARBURETOR HEAT RECOVERY & CAT TEMPERATURE RISE
  - Applying Carburetor Heat ('GENERAL ENG ANTI ICE POSITION:1/2 > 20%') raises
    the bus-powered Carburetor Air Temperature (CAT) gauge needles by up to
    +32°C out of the yellow icing arc and melts accumulated induction ice at
    -2.5%/sec, restoring full manifold pressure and engine power.

================================================================================
DOUGLAS DC-3 MODIFICATION 16: AUTHENTIC 24V DC BUS ARCHITECTURE, REGULATOR
                              TRIM, RUNAWAY FAULTS, TRANSIENTS & LIGHT DIMMING
================================================================================
Target Systems : systems.cfg ([LIGHTS] & [ELECTRICAL]), Lovis_Electrical_Overrides,
                 GAUGE_ndl_volt, emissive_rearlights, AS140_Screen_1,
                 LovisPersistence.js (Bathtub Curve & Overhaul Reset)
Files Modified : systems.cfg, dc3_interior.xml, dc3_interior_retrofit.xml,
                 LovisPersistence.js

* 24V LEAD-ACID BATTERY, COLD CRANKING SAG & EXTERNAL POWER ('systems.cfg')
  - Main Battery Resting Voltage: Reassigned 'battery.1' ('Main_Battery') from 
    the 28V charging curve ('curve.4') to the authentic 24V lead-acid resting 
    curve ('curve.1': 24.0V - 25.4V nominal), aligning MSFS main bus voltage 
    with the cockpit voltmeter needle when operating below generator cut-in.
  - Starter Cranking Sag & Cold-Soak Penalty: Engaging either 24V starter 
    ('GENERAL ENG STARTER:1/2') on battery power alone imposes a -5.5V load 
    sag in warm weather, scaling down to -8.5V in sub-freezing ambient air 
    (OAT < 0C, clamped at 15.5V minimum) while draining battery state-of-charge 
    at 0.08%/sec below 0C. This visibly dips the voltmeter, dims active 
    cockpit lighting, and drops resistance-bulb gauges below their 18V threshold 
    unless the external Battery Cart is connected.
  - External Power / GPU Clamping & Generator Conflict Interlock: Set 
    'externalpower.1' rated voltage to 28.5V and calibrated 'battery.2' 
    ('Battery_Cart') to 'curve.6' (27.5V - 28.5V). Leaving External Power 
    connected for > 3.0 seconds while either engine generator is online above 
    cut-in RPM trips the online generator reverse-current relays offline 
    ('L:Lovis_Gen1/2_Relay_Tripped') until External Power is disconnected and 
    the Generator Switches are toggled to RESET.
  - Phantom Electric Actuator Removal: Reduced 'circuit.8' ('Flaps_Motor') and 
    'circuit.13' ('Gear_Motor') power draws to 0.1W to reflect the real DC-3's 
    engine-driven hydraulic gear and flap actuation without false electrical 
    ammeter spikes.

* AVIONICS MASTER BUS ISOLATION & PITOT THERMAL PROTECTION
  - Avionics Bus Isolation ('bus.4'): Rerouted all classic communication, 
    navigation, and autopilot circuits ('circuit.31' Transponder and 
    'circuit.33' - 'circuit.43' NAV 1/2/3, COM 1/2/3, ADC/AHRS, FIS, ADF/DME, 
    Audio, and Autopilot) from 'bus.6' ('RH_Eng_BUS') onto 'bus.4' 
    ('Avionics_BUS'), ensuring all radios obey the Avionics Master Switch.
  - Warm-Weather Ground Pitot Thermal Trip: Leaving Pitot Heat ON for > 300 
    seconds (5 minutes) on the ground when OAT > 15C trips Pitot Heat OFF 
    ('K:PITOT_HEAT_OFF') due to lack of cooling airflow and logs a 'SYS' 
    electrical squawk (Bit 8).

* CARBON-PILE VOLTAGE REGULATOR TRIM, 50A OVERLOAD & RUNAWAY FAULTS
  - Parallel Regulator Load Sharing: Dynamically distributes total main DC 
    bus amperage (base MSFS draw plus 12A Pitot Heat, 16A Landing Lights, and 
    +65A 8-second Propeller Feathering Pump motor surge) between Left 
    ('GAUGE_ndl_ampsB') and Right ('GAUGE_ndl_ampsA') ammeters based on 
    relative generator/regulator health ('L:Lovis_Wear_Gen1_Health' vs. 
    'L:Lovis_Wear_Gen2_Health'). Freshly overhauled regulators (100% / 100%) 
    split total bus load evenly (50% / 50%); asymmetric regulator wear shifts up 
    to +/-35% of the bus load (15% to 85% share) toward the higher-trimmed 
    generator until re-balanced via an EFB 'OVERHAUL ENGINES' sign-off.
  - Propeller Feathering Pump Heavy Load Surge: Activating either propeller 
    feathering button ('DC3_propfeather1/2') draws +65A for the 8.0-second 
    feathering transit window, sagging bus voltage by 2.5V (1.5V on GPU) and 
    deflecting the active ammeter(s) without triggering continuous overload wear.
  - Single-Generator 50A Continuous Overload Wear: When operating on a single 
    generator with continuous bus load exceeding 50.0A (excluding brief feather 
    pump surges), the active generator degrades at 0.04%/sec and logs a 'GEN' 
    squawk (Bit 8) until non-essential loads are shed below 50A.
  - Carbon-Pile Regulator Runaway & Reverse-Current Relay Trip: Integrated 
    into the Bathtub Curve squawk pool (30% of generator squawks), a stuck 
    regulator ('L:Lovis_Fail_GenReg1/2') pegs bus voltage at 31.5V (clamped at 
    30V on the dial) and drives the runaway ammeter to +75A while forcing the 
    parallel generator into -18A reverse current—tripping the healthy generator's 
    reverse-current relay ('L:Lovis_Gen1/2_Relay_Tripped') after 4.0 seconds 
    until the crew switches the runaway generator OFF and resets the surviving 
    generator via its momentary RESET position ('DUCKWORKS_SWITCH_DC_GEN#ID#_Position == 2').

* 24V BATTERY VS. 28V GENERATOR INCANDESCENT LIGHT DIMMING
  - Synchronized Exterior & Interior Bulb Dimming: Isolated all exterior 
    navigation, tail, beacon, landing, and passing lights onto 'PotentiometerIndex:2' 
    in 'systems.cfg' and computed 'L:Lovis_Bus_Brightness_Factor' from live bus 
    voltage ('L:Lovis_Calc_Bus_Volts'). Exterior bulbs, rear cockpit dome/spot 
    emissives ('emissive_rearlights'), and retrofit KAP 140 display emissives 
    ('AS140_Screen_1') dim during starter cranking, feather pump surges, and 
    24V battery/idle power, brightening smoothly to 100% once either generator 
    cuts in at 28.0V.

================================================================================
DOUGLAS DC-3 MODIFICATION 17: SUPERCHARGER CRITICAL ALTITUDE, FEATHERING OIL
                              LIMITS, COWL FLAP FLUTTER & AUX TANK UNPORTING
================================================================================
Target Systems : GAUGE_ndl_cyltemp/2, DC3_propfeather1/2, Lovis_Electrical_Overrides,
                 DC3_lever_cowl_flaps0/1, Lovis_Fuel_Boost_Overrides, LovisPersistence
Files Modified : dc3_interior.xml, dc3_interior_retrofit.xml, LovisPersistence.js

* LOW-ALTITUDE HIGH-BLOWER DETONATION & CHT SPIKE
  - Critical Altitude Protection (< 6,500 ft): Engaging High Blower 
    ('L:C47_supercharger_eng1/2 == 1') below 6,500 ft indicated altitude while 
    advancing manifold pressure above 34.0" Hg over-compresses dense low-altitude 
    charge air, spiking indicated Cylinder Head Temperature ('GAUGE_ndl_cyltemp/2') 
    by +30°C toward redline.
  - Detonation Wear & Squawk Logging: Operating High Blower below 6,500 ft above 
    34.0" Hg degrades 'L:Lovis_Wear_Eng1/2_Health' at 0.06%/sec, sets the 'ENG' 
    fault flag (Bit 2), and logs 'ENG1_BLOWER_DET' / 'ENG2_BLOWER_DET' in the 
    EFB DC-3 Continuous Log until blowers are returned to LOW or throttle
    is reduced below 34.0" Hg. (Ground run-up blower checks at 30" Hg remain 
    unaffected.)

* PROPELLER FEATHERING LOW-OIL STARVATION & COLD-OIL VISCOSITY TIMING
  - Oil Hopper Standpipe Feathering Limit (< 10.0 Gal): Hamilton Standard 
    Hydromatic propellers require engine lubricating oil to drive the feathering 
    dome piston. If an engine's persisted oil tank ('L:Lovis_Eng1/2_Oil_Gal') 
    drops below 10.0 gallons, the feathering pump standpipe loses oil prime and 
    cannot feather the blades ('PROP_PITCH#ID#_SET' remains unfeathered).
  - Cold-Oil Feathering Transit Extension (< 30°C): When engine oil temperature 
    is below 30°C, thickened 120-weight oil extends the electric feathering pump 
    motor surge (+65A draw / -2.5V bus sag) from 8.0 seconds to 14.0 seconds.

* COWL FLAP HIGH-SPEED AIRFLOW BUFFET (> 140 KIAS)
  - The existing Classic cowl-flap animation above 140 KIAS is retained as
    an approximation; its threshold and motion are not historically
    validated. The MSFS DC-3 Operations Manual mentions possible buffet
    with open cowl flaps but does not establish this threshold.
  - The former cowl-airspeed engine wear and ENG squawk were removed from
    the shared persistence instrument for both Classic and Retrofit. The
    prior 140-KIAS threshold and 0.05%/sec engine wear rate lack supporting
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

* HIGH-POWER CARBURETOR HEAT DETONATION & CHT SPIKE
  - Takeoff / Climb Pre-Heat Protection (> 32.0" Hg): Applying Carburetor Heat 
    (> 50%) while operating at high manifold pressure (> 32.0" Hg) overheats 
    the induction charge air, raising indicated Cylinder Head Temperature 
    ('GAUGE_ndl_cyltemp/2') by +18°C toward redline.
  - Detonation Wear & Squawk Logging: Leaving Carb Heat HOT above 32.0" Hg 
    degrades 'L:Lovis_Wear_Eng1/2_Health' at 0.04%/sec, sets the 'ENG' fault 
    flag (Bit 2), and logs 'ENG1_CARB_DET' / 'ENG2_CARB_DET' in the EFB Form 
    41-B Continuous Log until Carb Heat is returned to COLD.

* RAPID DESCENT CYLINDER HEAD SHOCK COOLING (> 15°C/MIN DROP)
  - Thermal Shock Monitoring: Tracks live Cylinder Head Temperature rate-of-
    change across flights. Chopping throttles below 18.0" Hg in flight with 
    Cowl Flaps FULL OPEN (Pos 3) above 135 KIAS cools the aluminum cylinder 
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
APPENDIX A: COMPLETE LVAR, WEAR SCALE, FAULT BITMASK & MAINTENANCE REFERENCE
================================================================================

--------------------------------------------------------------------------------
1. FLUID LEVELS & BATTERY STATE-OF-CHARGE (EFB TAB I: LINE SERVICING)
--------------------------------------------------------------------------------
Viewed on the MSFS 2024 EFB 'DC-3 Logbook' app (Tab I). When parked on the
ground (SIM ON GROUND = 1), both engines stopped (< 50 RPM), and Parking Brake
ON, clicking 'REPLENISH OIL, HYD & BATTERY' refills all four values to 100%.

* L:Lovis_Eng1_Oil_Gal (5.0 - 29.0)
  - Left Engine R-1830 oil tank quantity in US Gallons (29.0 gal full).
  - Burns at ~1.2 qts/hr scaled by RPM (doubles to ~2.4 qts/hr if Engine 1
    health is below 75%). Oil pressure drops progressively below 20.0 gal.
  - Display Colors: > 20.0G Green | 15.1 - 20.0G Amber | <= 15.0G Red.

* L:Lovis_Eng2_Oil_Gal (5.0 - 29.0)
  - Right Engine R-1830 oil tank quantity in US Gallons (29.0 gal full).
  - Identical burn rate, wear multiplier, and low-oil pressure curve as Eng 1.

* L:Lovis_Hyd_Fluid_Pct (10.0 - 100.0)
  - Main hydraulic reservoir fluid level in percent (10.0 qt = 100%).
  - Depletes gradually during gear/flap transit (2.5x faster if Hyd Health
    < 75%). Main engine pumps sag below 45% and lose suction at <= 30%
    (3.0-quart standpipe reserve for manual hand pump only).
  - Display Colors: > 65% Green | 31% - 65% Amber | <= 30% Red.

* L:Lovis_Battery_Charge_Pct (15.0 - 100.0)
  - 24V ship battery state-of-charge in percent.
  - Charges when either generator is ON above its cut-in RPM; discharges when
    running on battery alone without GPU/External Power. Voltmeter sags as
    charge depletes.
  - Display Colors: > 60% Green | 36% - 60% Amber | <= 35% Red.

* L:Lovis_Service_Aircraft (0 or 1)
  - Remote ground-crew servicing trigger (set to 1 in SPAD.neXt to trigger
    refill; automatically resets to 0 when all four fluids reach full).

--------------------------------------------------------------------------------
2. COMPONENT WEAR & HEALTH VARIABLES (0 - 100% SCALE — EFB TAB II)
--------------------------------------------------------------------------------
All 11 component health variables track mechanical condition from 10.0 to 100.0
on EFB Tab II (76-100% Green | 46-75% Amber | 10-45% Red).

[Displayed on Manifold Selector Pos 2: BLEED INSTRUMENTS — Engines Page]
* L:Lovis_Wear_Eng1_Health / L:Lovis_Wear_Eng2_Health (10.0 - 100.0)
  - Left & Right R-1830 engine cylinder, piston ring, and bearing health.
  - Degrades at 0.08%/hr normal runtime, plus rapid wear from > 35" MP with
    cold oil (< 30°C), closed-throttle dives (> 2,100 RPM / < 18" MP), or
    CHT > 235°C. Adds +0.25°C CHT per % lost; doubles oil burn below 75%;
    triggers an engine fire at <= 15% health if CHT exceeds 260°C.

* L:Lovis_Wear_Prop1_Health / L:Lovis_Wear_Prop2_Health (10.0 - 100.0)
  - Left & Right Hamilton Standard Hydromatic propeller governor/hub health.
  - Degrades if engine speed exceeds the retained, unvalidated 2,755 RPM
    threshold.

* L:Lovis_Wear_Gen1_Health / L:Lovis_Wear_Gen2_Health (10.0 - 100.0)
  - Left & Right DC generator brush, commutator, and carbon-pile voltage 
    regulator condition (0.10%/hr base wear, plus 0.04%/sec accelerated wear 
    when operating single-generator above the 50A continuous limit). Raises 
    reverse-current relay cut-in RPM from 1,150 RPM up to 1,450 RPM and shifts 
    parallel DC bus load sharing by up to +/-35% (15% - 85% share) toward the 
    healthier regulator until re-balanced via an EFB 'OVERHAUL ENGINES' sign-off.

[Displayed on Manifold Selector Pos 1: OPPOSITE INST & ENG — Systems Page]
* L:Lovis_Wear_Flap_Health (10.0 - 100.0)
  - Wing flap structural and linkage integrity. Degrades above 135 KIAS for
    approach flaps (<= 50%) or above 112 KIAS for full landing flaps (> 50%).
    Below 40%, flaps jam retracted (0%).

* L:Lovis_Wear_Gear_Health (10.0 - 100.0)
  - Landing gear struts, uplocks, and retraction linkage. Degrades if gear
    is operated above 135 KIAS or on hard landings (< -450 fpm).

* L:Lovis_Wear_Hyd_Health (10.0 - 100.0)
  - Hydraulic pump seals, O-rings, and lines. Degrades at 0.03%/sec (alongside 
    0.02%/sec fluid loss and a 'HYD' Bit 4 squawk) if the Flap Selector or Gear 
    Latch is left engaged out of neutral for > 15.0 seconds after transit with 
    engine pumps running. Below 75%, hydraulic fluid seepage increases 2.5x and 
    accumulator bleed-down accelerates 5x.

* L:Lovis_Wear_Vac_Health (10.0 - 100.0)
  - Carbon-vane vacuum pump condition (degrades at 0.12%/hr runtime).

* L:Lovis_Wear_Brakes_Health (10.0 - 100.0)
  - Expander-tube wheel brake linings. Degrades on hard touchdowns (< -450 fpm)
    or heavy toe braking (> 35%) on the ground above 45 KIAS.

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
  - Per-engine induction carburetor ice percentage. Accumulates in moist or
    humid conditions (-8°C to +18°C OAT) at reduced manifold pressure (< 25" Hg),
    progressively sagging manifold pressure and power above 15%. Melted by
    applying Carburetor Heat (> 20%, raising CAT needles by up to +32°C).

* L:Lovis_Hours_Since_Insp (0.0 - 999.0) — Displayed on Pos 0 (INSP / DUE)
  - Tracks engine runtime since last 10-hour inspection (Pos 0 + Left Boost
    Pump ON resets to 0.0H). Drives the 3-phase Bathtub Reliability Curve:
    0.0-1.0H Infant Mortality | 1.0-10.0H Baseline | > 10.0H Overdue Wear-Out.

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
  - Bathtub-curve accessory failure flags synced to native MSFS alternator
    and vacuum failures. Repaired via Pos 2 (Gens) or Pos 1 (Vac) overhaul.

* L:Lovis_Fail_Eng1 / L:Lovis_Fail_Eng2 / L:Lovis_Fail_BrakeL / L:Lovis_Fail_BrakeR (0 or 1)
  - Bathtub-curve engine and left/right brake failure flags. Repaired via
    Pos 2 (Engines) or Pos 1 (Brakes) overhaul.

* L:Lovis_Persistence_Ready (-2, 0, 1, or 2)
  - Storage status diagnostic: 2 = MSFS Profile Cloud Storage Active |
    1 = Local Storage Fallback | 0 = Booting | -2 = Script Error.

* L:Lovis_Calc_Bus_Volts (0.0 - 31.5)
  - Master calculated main DC bus voltage computed by 'Lovis_Electrical_Overrides'. 
    Reflects 0.0V (Cold & Dark), ~24.5V resting battery with load/SOC sag, 
    ~15.5V - 19.0V during 24V starter cranking (scaled by OAT below 0C), -2.5V 
    sag during 8-second propeller feathering pump transit, 28.0V regulated 
    generator charging, 29.5V external ground power, and 31.5V during a 
    carbon-pile voltage regulator runaway. Drives 'GAUGE_ndl_volt' and light 
    dimming.

* L:Lovis_Bus_Brightness_Factor (0.0 - 1.0)
  - Incandescent bulb and cockpit emissive brightness multiplier driven by 
    'L:Lovis_Calc_Bus_Volts'. Evaluates to 0.0 when bus voltage is <= 15.5V, 
    ~0.35 - 0.45 during starter cranking, ~0.68 on 24V battery or idle power, 
    and 1.00 when regulated at 28.0V with engine generators online. Drives 
    exterior lights ('PotentiometerIndex:2') and interior emissives in sync.

* L:Lovis_Fail_GenReg1 / L:Lovis_Fail_GenReg2 (0 or 1, persisted)
  - Active carbon-pile voltage regulator runaway fault flags injected by the 
    Bathtub Curve engine (30% of generator squawks). Pegs bus voltage to 31.5V 
    and drives the affected ammeter to +75A until the runaway generator switch 
    is turned OFF; cleared via EFB 'OVERHAUL ENGINES'.

* L:Lovis_Gen1_Relay_Tripped / L:Lovis_Gen2_Relay_Tripped (0 or 1, persisted)
  - Reverse-current cutout relay trip state. Triggers automatically if a 
    healthy generator experiences reverse current from a parallel runaway 
    generator (> 4.0s) or if External Power is left connected while generators 
    are online (> 3.0s). Reset in flight by holding the affected Generator 
    Switch momentarily to RESET (Position 2) after isolating the fault source.

* L:Lovis_Log_Code / L:Lovis_Log_Val (SPAD.neXt Diagnostic Event Recorder)
  - Logs the most recent wear/fault trigger code and exact value:
    1 = Flap Overspeed (KIAS)
	2 = Gear Overspeed (KIAS)
	3 = Prop RPM
    4 = Engine Abuse (MP / Carb Heat >32" MP; older logs may include cowl IAS)
    5 = CHT Over-Temp (°C) or Rapid Descent Shock Cooling (°C/min)
	6 = Plug Foul (%)
	7 = High-Blower Detonation (MP)
    8 = Hard Landing (fpm) or High-Speed/Unlocked-Tailwheel Braking (KIAS).

--------------------------------------------------------------------------------
4. MULTI-FAULT BITMASK CODES (CYCLES EVERY 2.5 SECONDS ON COMM 2 / NAV 2)
--------------------------------------------------------------------------------
Multiple active faults add together using bitwise flags so no fault ever
overwrites another.

* Per-Engine Fault Bitmasks: L:Lovis_Fault_Eng1 & L:Lovis_Fault_Eng2
  - Bit 1  : PROP — Retained propeller RPM rule (> 2,755 RPM; unvalidated).
    Older squawks may also come from the removed 90-second takeoff-RPM rule.
  - Bit 2  : ENG  — Cold-oil over-boost, closed-throttle dive, or engine failure
  - Bit 4  : CHT  — Cylinder head over-temperature (> 245°C)
  - Bit 8  : GEN  — Generator offline squawk
  - Bit 16 : FIRE — R-1830 engine fire
  - Bit 32 : PMP  — Engine-driven fuel pump failure
  - Bit 64 : PLG  — Existing spark plug fouling squawk; automatic buildup suspended.

* Airframe & Systems Fault Bitmask: L:Lovis_Fault_Sys
  - Bit 1  : FLAP — Flap overspeed (> 135 KIAS <= 50% flaps, > 112 KIAS > 50% flaps)
  - Bit 2  : GEAR — Landing gear overspeed (> 135 KIAS)
  - Bit 4  : HYD  — Hydraulic system leak / pressure loss
  - Bit 8  : VAC  — Carbon-vane vacuum pump failure
  - Bit 16 : BRK  — Hard touchdown (< -450 fpm) or high-speed/unlocked-TW braking
  (Example: Setting value to 31 cycles all 5 system faults 1/5 through 5/5.)

--------------------------------------------------------------------------------
5. QUICK EFB LOGBOOK & RAMP SERVICING REFERENCE (ENGINES < 50 RPM, BRAKE ON)
--------------------------------------------------------------------------------
Open MSFS 2024 EFB Tablet (Tab) -> 'DC-3 Logbook':
* Tab I  (Line Servicing) : View OIL1, OIL2, HYD, BAT, CO2, LAST LEG -> Click
                            'REPLENISH OIL, HYD & BATTERY' to top off all fluids
* Tab II (Shop Overhaul)  : View all 11 component health % & active squawks ->
                            - '10-HR INSPECTION'   : Reset INSP timer to 0.0H
                            - 'OVERHAUL ENGINES'  : Overhaul Eng/Prop/Gen & Plugs
                            - 'OVERHAUL AIRFRAME' : Overhaul Flap/Gear/Hyd/Vac/Brk
* Tab III (Continuous Log): View 250-entry flight, maintenance & squawk logbook,
                            filter by category, or click 'COPY LOG' to export
================================================================================
