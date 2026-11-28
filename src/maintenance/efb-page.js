"use strict";
(() => {
    const sdk = window.msfssdk;
    const diagnosticSystems = [
        ["engine", "ENGINE / PROP", "Feather commands are separate from native feathered state and blade angle. Sperry vacuum is a calculated gauge estimate, not a measured needle position or native instrument supply. Colors use existing model/EFB boundaries, not operating-limit certification."],
        ["electrical", "ELECTRICAL", "Native v2 generator amps and volts are source readings; line connection, generator switch, and LoVis fault/cut-in states are shown separately. Classic and Retrofit cockpit ammeters mirror SHIP battery current, not separate generator loads: discharge is negative and charging is a modeled approximation. Native battery load reports discharge, not calibrated charging current. Each variant restores its saved SHIP charge into the native battery, then displays and saves native charge; battery service also updates native charge. V2 circuits model native cranking and provisional energizer and mesh loads. Modeled bus voltage adds an assumed SHIP starter sag; native voltage and the starter interlock are unchanged. Retrofit has not been live-tested. These assumptions require further validation. Generator overcurrent cutout follows the existing RPM/current curve and requires aircraft validation."],
        ["hydraulic", "HYDRAULICS", "System pressure and reservoir are modular readbacks. Scaled pressure proxies are not PSI. Flap caches and cowl targets are not proof of native actuation."],
        ["fuel", "FUEL", "Compare pilot selectors/mixture and boost commands with native selector and pump readback. Selector codes are raw values; this view does not change fuel routing."],
        ["avionics", "AVIONICS", "Circuit power does not certify individual radio operation or warning-lamp rendering. Radio and decision heights are native inputs, not a corrected instrument calibration."],
        ["icing", "ICING", "Carb ice is the LoVis model percentage. Wing, windshield, and prop de-ice switches are native states. De-icer pressure is a steady RPM-derived gauge estimate; the cockpit needle's cyclic pulse is not synchronized here. Neither the estimate nor switch state proves boot inflation or ice removal. Prop circuit power confirms electrical supply only, not prop ice removal."]
    ];

    function readNativeSimVar(name, unit) {
        const reader = window.LovisAutomaticOwnerBrowser20261122;
        if (!reader || typeof reader.readSimVar !== "function")
            throw new Error("owner_simvar_reader_unavailable");
        return reader.readSimVar(name, unit);
    }

    function generatorTestBaselines(log) {
        return log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:") && entry.includes(":BASELINE:"))
            .map(entry => {
                const match = /^LOVIS_GENERATOR_TEST:([a-f0-9]{32}):(1|2):BASELINE:(.*)$/.exec(entry);
                if (!match) return { entry, error: "unrecognized_baseline_entry" };
                try {
                    const baseline = JSON.parse(match[3]);
                    if (!baseline || baseline.version !== 1 || !baseline.source ||
                        !Array.isArray(baseline.generators) || baseline.generators.length !== 2)
                        throw new Error("invalid_baseline_shape");
                    return { testId: match[1], generator: Number(match[2]), baseline };
                } catch (error) {
                    console.error("LoVis saved generator baseline unreadable", error);
                    return { entry, error: String(error.message || error) };
                }
            });
    }

    class LovisDC3LogbookPage extends sdk.DisplayComponent {
        constructor(props) {
            super(props);
            this.rootRef = sdk.FSComponent.createRef();
            this.filter = "ALL";
            this.lastLogStr = "";
            this.timer = null;
            this.activeTab = "tab-service";
            this.diagnosticsSystem = "engine";
            this.diagnosticErrors = new Set();
            this.identityErrors = new Set();
            this.serviceReadErrors = new Set();
        }

        onOpen() {
            this.refresh();
            if (!this.timer) this.timer = setInterval(() => this.refresh(), 500);
        }

        onResume() { this.onOpen(); }
        onPause() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
        onClose() {
            this.onPause();
            this.clearGeneratorPreparation();
        }

        onAfterRender(node) {
            super.onAfterRender(node);
            const root = this.rootRef.instance;
            root.querySelectorAll(".lovis-tab-btn").forEach(btn => {
                btn.onclick = () => {
                    root.querySelectorAll(".lovis-tab-btn, .lovis-pane").forEach(el => el.classList.remove("active"));
                    btn.classList.add("active");
                    const pane = root.querySelector("#" + btn.dataset.tab);
                    if (pane) pane.classList.add("active");
                    this.activeTab = btn.dataset.tab;
                    root.classList[this.activeTab === "tab-diagnostics" ? "add" : "remove"]("lovis-diagnostics-open");
                    if (this.activeTab === "tab-diagnostics") this.refreshDiagnostics();
                };
            });
            root.querySelectorAll(".lovis-system-btn").forEach(btn => {
                btn.onclick = () => this.selectDiagnosticsSystem(btn.dataset.system);
            });
            root.querySelector("#btn-service").onclick = () => this.requestMaintenance("L:Lovis_Service_Aircraft");
            root.querySelector("#btn-insp").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Reset_Insp");
            root.querySelector("#btn-ovh-eng").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Overhaul_Eng");
            root.querySelector("#btn-ovh-sys").onclick = () => this.requestMaintenance("L:Lovis_Cmd_Overhaul_Sys");
            root.querySelector("#log-filter").onchange = (e) => {
                this.filter = e.target.value;
                this.lastLogStr = "";
                this.renderLog();
            };
            root.querySelector("#btn-copy-log").onclick = () => this.copyOwnerLog();
            root.querySelector("#btn-clear-log").onclick = () => this.clearOwnerLog();
            root.querySelector("#btn-initialize-owner").onclick = () => this.initializeOwnerRecord();
            root.querySelector("#btn-inspect-owner").onclick = () => this.inspectOwner();
            root.querySelector("#btn-check-generator-clock").onclick = () => this.checkGeneratorClock();
            root.querySelector("#btn-prepare-generator1").onclick = () => this.prepareGeneratorTest(1);
            root.querySelector("#btn-prepare-generator2").onclick = () => this.prepareGeneratorTest(2);
            root.querySelector("#btn-review-generator-markers").onclick = () => this.reviewGeneratorMarkers();
            root.querySelector("#btn-review-stopped-journal").onclick = () => this.reviewStoppedJournal();
            root.querySelector("#btn-copy-generator-snapshot").onclick = () => this.copyGeneratorSnapshot();
            root.querySelector("#btn-prepare-generator-recovery").onclick = () => this.prepareGeneratorRecovery();
            root.querySelector("#btn-arm-generator-test").onclick = () => this.armGeneratorExecution();
            root.querySelector("#btn-confirm-generator-test").onclick = () => this.executePreparedGeneratorTest();
            root.querySelector("#btn-cancel-generator-test").onclick = () => this.cancelGeneratorPreparation();
            this.onOpen();
        }

        async inspectOwner() {
            if (this.inspectionPending) return;
            this.inspectionPending = true;
            const root = this.rootRef.getOrDefault();
            const button = root.querySelector("#btn-inspect-owner");
            const status = root.querySelector("#owner-inspection-status");
            button.disabled = true;
            status.textContent = "CHECKING OWNER CONNECTION; READ ONLY.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const result = await this.logClient.inspectDriver();
                status.textContent = "DRIVER REPLIED: " + result.title + " | " +
                    result.variant.toUpperCase() + ". SNAPSHOT ONLY; NO TEST EXECUTED.";
            } catch (error) {
                console.error("LoVis Driver connection check failed", error);
                status.textContent = "OWNER CONNECTION UNKNOWN; NO RETRY. " + String(error.message || error);
            } finally {
                button.disabled = false;
                this.inspectionPending = false;
            }
        }

        async prepareGeneratorTest(generator) {
            return this.captureGeneratorSnapshot(generator);
        }

        async checkGeneratorClock() {
            if (this.inspectionPending) return;
            this.inspectionPending = true;
            const root = this.rootRef.getOrDefault(), button = root.querySelector("#btn-check-generator-clock");
            const status = root.querySelector("#owner-inspection-status");
            button.disabled = true;
            status.textContent = "CHECKING TEST CLOCK; READ ONLY.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const identity = await this.logClient.inspectDriver();
                await this.logClient.checkGeneratorClock(identity);
                status.textContent = "TEST CLOCK AVAILABLE AT THIS INSTANT. NO FAULT EXECUTED; PAUSE SAFETY NOT PROVEN.";
            } catch (error) {
                console.error("LoVis generator clock check failed", error);
                status.textContent = "TEST CLOCK UNAVAILABLE OR UNKNOWN; DO NOT RUN TEST. " + String(error.message || error);
            } finally {
                button.disabled = false;
                this.inspectionPending = false;
            }
        }

        async reviewGeneratorMarkers() {
            return this.captureGeneratorSnapshot(null);
        }

        async reviewStoppedJournal() {
            if (this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            const root = this.rootRef.getOrDefault();
            const buttons = [root.querySelector("#btn-prepare-generator1"), root.querySelector("#btn-prepare-generator2"),
                root.querySelector("#btn-review-generator-markers"), root.querySelector("#btn-review-stopped-journal")];
            const status = root.querySelector("#generator-preparation-status");
            const snapshot = root.querySelector("#generator-preparation-snapshot");
            const copy = root.querySelector("#btn-copy-generator-snapshot");
            this.generatorSnapshot = null;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            snapshot.textContent = "";
            copy.disabled = true;
            buttons.forEach(button => { button.disabled = true; });
            status.textContent = "READING SAVED RECORD; NO RECOVERY WILL BE EXECUTED.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const saved = await this.logClient.reviewSavedJournal();
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const mapping = metadata && Array.isArray(metadata.mappings) &&
                    metadata.mappings.find(item => item.title === saved.title);
                const state = saved.state;
                if (!mapping || mapping.variant.toLowerCase() !== "classic" ||
                    !state || !Array.isArray(state.values) || state.values.length !== metadata.fields.length ||
                    !state.values.every(Number.isFinite) || !Array.isArray(state.controls) ||
                    state.controls.length !== metadata.controls.length || !state.controls.every(Number.isFinite) ||
                    !Array.isArray(state.log) || state.log.length > 250 ||
                    !state.log.every(entry => typeof entry === "string"))
                    throw new Error("invalid_saved_journal");
                let readings = null, readingsError = null;
                try {
                    readings = this.generatorSnapshotReadings(saved.title);
                } catch (error) {
                    readingsError = String(error.message || error);
                    console.error("LoVis saved journal live readings unavailable", error);
                }
                let fuelReadings = null, fuelReadingsError = null;
                try {
                    fuelReadings = this.fuelJournalReadings(saved.title);
                } catch (error) {
                    fuelReadingsError = String(error.message || error);
                    console.error("LoVis saved journal fuel readings unavailable", error);
                }
                if (SimVar.GetSimVarValue("TITLE", "string") !== saved.title)
                    throw new Error("aircraft_changed_during_journal_review");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_review_cancelled");
                this.generatorSnapshot = JSON.stringify({
                    warning: "READ ONLY; NON-ATOMIC; SAVED RECORD VERIFIED AT READ TIME, NOT AGAINST ACTIVE OWNER; NO RECOVERY EXECUTED",
                    snapshotCompletedUtc: new Date().toISOString(), title: saved.title, action: "review_saved",
                    savedCheckpoint: { revision: saved.savedRevision, checksum: saved.savedChecksum, state },
                    ownerStateFields: metadata.fields, ownerControlFields: metadata.controls,
                    savedTestMarkers: state.log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:")),
                    savedFuelMarkers: state.log.filter(entry => entry.startsWith("LOVIS_FUEL_RESTORE:")),
                    savedTestBaselines: generatorTestBaselines(state.log),
                    readings, readingsError, fuelReadings, fuelReadingsError
                }, null, 2);
                snapshot.textContent = this.generatorSnapshot;
                copy.disabled = false;
                const unavailable = [readingsError, fuelReadingsError].filter(Boolean);
                status.textContent = unavailable.length ?
                    "SAVED RECORD REVIEW ONLY; LIVE READINGS UNAVAILABLE: " + unavailable.join("; ") + ". NO RECOVERY EXECUTED." :
                    "SAVED RECORD REVIEW ONLY; OWNER MAY BE STOPPED. NO RECOVERY EXECUTED.";
            } catch (error) {
                console.error("LoVis saved journal review failed", error);
                status.textContent = "SAVED RECORD UNAVAILABLE; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                buttons.forEach(button => { button.disabled = false; });
                this.generatorPreparationPending = false;
            }
        }

        async captureGeneratorSnapshot(generator) {
            if (this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            const root = this.rootRef.getOrDefault();
            const buttons = [root.querySelector("#btn-prepare-generator1"), root.querySelector("#btn-prepare-generator2"),
                root.querySelector("#btn-review-generator-markers"), root.querySelector("#btn-review-stopped-journal")];
            const status = root.querySelector("#generator-preparation-status");
            const snapshot = root.querySelector("#generator-preparation-snapshot");
            const copy = root.querySelector("#btn-copy-generator-snapshot");
            this.generatorSnapshot = null;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            snapshot.textContent = "";
            copy.disabled = true;
            buttons.forEach(button => { button.disabled = true; });
            status.textContent = generator === null ?
                "REVIEWING TEST MARKERS; NO RECOVERY WILL BE EXECUTED." :
                "PREPARING READ-ONLY SNAPSHOT; NO FAULT WILL BE INJECTED.";
            try {
                if (!this.logClient) this.logClient = window.LovisAutomaticOwnerBrowser20261122.createLogClient();
                const identity = await this.logClient.inspectDriver();
                if (identity.variant !== "classic") throw new Error("generator_snapshot_classic_only");
                let request = null;
                if (generator !== null) {
                    request = await this.logClient.prepareGeneratorTest(generator, identity);
                    if (request.title !== identity.title || request.incarnation !== identity.incarnation ||
                        request.generator !== generator || request.action !== "apply" || request.confirm !== false ||
                        typeof request.testId !== "string" || !/^[a-f0-9]{32}$/.test(request.testId) ||
                        /^0{32}$/.test(request.testId)) throw new Error("generator_preparation_mismatch");
                }
                const record = await this.logClient.read();
                const checkpoint = await this.logClient.readCheckpoint(identity);
                const metadata = window.LovisAutomaticOwnerMetadata20261122;
                const validState = state => state && Array.isArray(state.log) && Array.isArray(state.values) &&
                    Array.isArray(state.controls) && state.values.length === metadata.fields.length &&
                    state.controls.length === metadata.controls.length &&
                    state.log.every(entry => typeof entry === "string") &&
                    state.values.every(Number.isFinite) && state.controls.every(Number.isFinite);
                if (record.status !== "log_read" || record.title !== identity.title || record.epoch !== identity.epoch ||
                    !metadata || !Array.isArray(metadata.fields) || !Array.isArray(metadata.controls) ||
                    !validState(record.state) || !validState(checkpoint.state) ||
                    !Number.isSafeInteger(record.sequence)) throw new Error("generator_snapshot_owner_unavailable");
                const readings = this.generatorSnapshotReadings(identity.title);
                const current = await this.logClient.inspectDriver();
                if (current.title !== identity.title || current.variant !== identity.variant ||
                    current.incarnation !== identity.incarnation || current.epoch !== identity.epoch ||
                    SimVar.GetSimVarValue("TITLE", "string") !== identity.title)
                    throw new Error("generator_snapshot_identity_changed");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_preparation_cancelled");
                const testMarkers = state => state.log.filter(entry => entry.startsWith("LOVIS_GENERATOR_TEST:"));
                this.generatorSnapshot = JSON.stringify({
                    warning: "READ ONLY; NON-ATOMIC; SAVED CHECKPOINT VERIFIED ONLY AT READ TIME; NOT AUTHORIZATION TO EXECUTE",
                    snapshotCompletedUtc: new Date().toISOString(),
                    title: identity.title, variant: identity.variant, owner: identity.incarnation, epoch: identity.epoch,
                    generator: request ? request.generator : null, testId: request ? request.testId : null,
                    action: request ? request.action : "review", confirm: false,
                    ownerSequence: record.sequence, ownerStateFields: metadata.fields,
                    ownerControlFields: metadata.controls, ownerWorkingState: record.state,
                    workingTestMarkers: testMarkers(record.state), savedTestMarkers: testMarkers(checkpoint.state),
                    savedTestBaselines: generatorTestBaselines(checkpoint.state.log),
                    savedCheckpoint: { revision: checkpoint.savedRevision, checksum: checkpoint.savedChecksum,
                        ownerSequenceAtRead: checkpoint.sequence, state: checkpoint.state }, readings
                }, null, 2);
                snapshot.textContent = this.generatorSnapshot;
                copy.disabled = false;
                if (request) this.generatorPrepared = { identity, request, copied: false, armed: false };
                status.textContent = request ?
                    "GENERATOR " + request.generator + " | " + request.title +
                    " | OWNER " + request.incarnation + " | TEST ID " + request.testId +
                    ". NOT EXECUTED. SNAPSHOT IS NOT A COMPLETE RECOVERY JOURNAL." :
                    "SAVED AND WORKING TEST MARKERS CAPTURED SEPARATELY. REVIEW ONLY; NO RECOVERY EXECUTED. " +
                    "SNAPSHOT IS NOT A COMPLETE RECOVERY JOURNAL.";
            } catch (error) {
                console.error("LoVis generator preparation failed", error);
                status.textContent = "PREPARATION UNKNOWN OR REFUSED; NO AUTOMATIC RETRY. " + String(error.message || error);
            } finally {
                buttons.forEach(button => { button.disabled = false; });
                this.generatorPreparationPending = false;
            }
        }

        clearGeneratorPreparation() {
            this.generatorPrepared = null;
            this.generatorPreparationVersion = (this.generatorPreparationVersion || 0) + 1;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelector("#btn-arm-generator-test").disabled = true;
            root.querySelector("#btn-confirm-generator-test").disabled = true;
        }

        cancelGeneratorPreparation() {
            if (this.generatorPreparationPending) return;
            this.clearGeneratorPreparation();
            this.rootRef.getOrDefault().querySelector("#generator-preparation-status").textContent =
                "LOCAL PREPARATION CANCELLED; NO REQUEST SENT.";
        }

        async prepareGeneratorRecovery() {
            if (this.generatorPreparationPending) return;
            const root = this.rootRef.getOrDefault(), status = root.querySelector("#generator-preparation-status");
            this.clearGeneratorPreparation();
            let previousReview;
            try {
                previousReview = JSON.parse(this.generatorSnapshot);
                if (!previousReview || previousReview.action !== "review" ||
                    !Array.isArray(previousReview.savedTestMarkers) || !Array.isArray(previousReview.workingTestMarkers))
                    throw new Error("review_saved_test_markers_first");
            } catch (error) {
                status.textContent = "RECOVERY PREPARATION REFUSED. review_saved_test_markers_first";
                return;
            }
            await this.captureGeneratorSnapshot(null);
            if (!this.generatorSnapshot) return;
            this.generatorPreparationPending = true;
            this.clearGeneratorPreparation();
            const preparationVersion = this.generatorPreparationVersion;
            try {
                const review = JSON.parse(this.generatorSnapshot);
                if (review.action !== "review" || !Array.isArray(review.savedTestMarkers) ||
                    !Array.isArray(review.workingTestMarkers) || !review.savedCheckpoint)
                    throw new Error("review_saved_test_markers_first");
                if (review.title !== previousReview.title || review.owner !== previousReview.owner ||
                    review.epoch !== previousReview.epoch ||
                    JSON.stringify(review.savedTestMarkers) !== JSON.stringify(previousReview.savedTestMarkers) ||
                    JSON.stringify(review.workingTestMarkers) !== JSON.stringify(previousReview.workingTestMarkers))
                    throw new Error("generator_recovery_provenance_changed");
                const active = review.savedTestMarkers.filter(entry => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(entry));
                const match = active.length === 1 && /^LOVIS_GENERATOR_TEST:([a-f0-9]{32}):(1|2):ACTIVE$/.exec(active[0]);
                const workingActive = review.workingTestMarkers.filter(entry => /^LOVIS_GENERATOR_TEST:.*:ACTIVE$/.test(entry));
                if (!match || workingActive.length !== 1 || workingActive[0] !== active[0])
                    throw new Error("unique_matching_active_test_required");
                const identity = await this.logClient.inspectDriver();
                if (identity.title !== review.title || identity.incarnation !== review.owner ||
                    identity.epoch !== review.epoch || identity.variant !== "classic")
                    throw new Error("generator_recovery_identity_changed");
                const checkpoint = await this.logClient.readCheckpoint(identity);
                if (checkpoint.savedRevision !== review.savedCheckpoint.revision ||
                    checkpoint.savedChecksum !== review.savedCheckpoint.checksum)
                    throw new Error("generator_recovery_checkpoint_changed");
                const request = await this.logClient.prepareGeneratorTest(Number(match[2]), identity, match[1]);
                if (request.title !== identity.title || request.incarnation !== identity.incarnation ||
                    request.generator !== Number(match[2]) || request.testId !== match[1] ||
                    request.action !== "recover" || request.confirm !== false)
                    throw new Error("generator_recovery_preparation_mismatch");
                if (this.generatorPreparationVersion !== preparationVersion)
                    throw new Error("generator_recovery_preparation_cancelled");
                review.recoveryRequest = request;
                this.generatorSnapshot = JSON.stringify(review, null, 2);
                root.querySelector("#generator-preparation-snapshot").textContent = this.generatorSnapshot;
                root.querySelector("#btn-copy-generator-snapshot").disabled = false;
                this.generatorPrepared = { identity, request, copied: false, armed: false };
                status.textContent = "RECOVERY PREPARED FOR GEN " + request.generator +
                    ". COPY THE SNAPSHOT BEFORE ARMING; NO RECOVERY EXECUTED.";
            } catch (error) {
                console.error("LoVis generator recovery preparation failed", error);
                status.textContent = "RECOVERY PREPARATION REFUSED. " + String(error.message || error);
            } finally {
                this.generatorPreparationPending = false;
            }
        }

        armGeneratorExecution() {
            const root = this.rootRef.getOrDefault(), prepared = this.generatorPrepared;
            if (!prepared || !prepared.copied || this.generatorPreparationPending) return;
            prepared.armed = true;
            root.querySelector("#btn-arm-generator-test").disabled = true;
            root.querySelector("#btn-confirm-generator-test").disabled = false;
            root.querySelector("#generator-preparation-status").textContent =
                "ARMED " + prepared.request.action.toUpperCase() + " FOR GEN " + prepared.request.generator +
                ". CONFIRM ONLY WITH SEPARATE APPROVAL; DO NOT PAUSE.";
        }

        async executePreparedGeneratorTest() {
            const root = this.rootRef.getOrDefault(), prepared = this.generatorPrepared;
            if (!prepared || !prepared.copied || !prepared.armed || this.generatorPreparationPending) return;
            this.generatorPreparationPending = true;
            this.clearGeneratorPreparation();
            const status = root.querySelector("#generator-preparation-status");
            status.textContent = "REQUEST SENT ONCE; WAIT FOR RECEIPT. DO NOT RETRY.";
            try {
                const request = Object.assign({}, prepared.request, { confirm: true });
                const result = await this.logClient.executeGeneratorTest(request, prepared.identity);
                status.textContent = "OWNER ACKNOWLEDGED " + result.toUpperCase() +
                    ". VERIFY SWITCH, LINE CONNECTION, BUS AND SAVED MARKERS; THIS IS NOT A PHYSICAL PASS.";
            } catch (error) {
                console.error("LoVis generator test outcome unknown or refused", error);
                status.textContent = "OUTCOME UNKNOWN OR REFUSED; DO NOT RETRY. REVIEW SAVED RECORD AND LIVE STATE. " +
                    String(error.message || error);
            } finally {
                this.generatorPreparationPending = false;
            }
        }

        generatorSnapshotReadings(title) {
            const definitions = [
                ["SIM ON GROUND", "bool"], ["BRAKE PARKING INDICATOR", "bool"],
                ["MOTION SIMULATION", "bool"], ["ELECTRICAL MASTER BATTERY:Main_Battery", "bool"],
                ["ELECTRICAL MASTER BATTERY:Battery_Cart", "bool"], ["EXTERNAL POWER ON:External_Power", "bool"],
                ["ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts"], ["L:Lovis_Battery_Charge_Pct", "number"],
                ["ELECTRICAL BATTERY LOAD:Main_Battery", "amperes"],
                ["L:Lovis_Persistence_Ready", "number"]
            ];
            for (const i of [1, 2]) {
                const generator = i === 1 ? "LH_Alternator" : "RH_Alternator";
                const line = i === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line";
                definitions.push(
                    ["GENERAL ENG RPM:" + i, "rpm"], ["GENERAL ENG COMBUSTION:" + i, "bool"],
                    ["ENG FAILED:" + i, "bool"], ["L:Lovis_Fail_Eng" + i, "bool"],
                    ["L:Lovis_Fire_Eng" + i, "bool"], ["GENERAL ENG MASTER ALTERNATOR:" + i, "bool"],
                    ["L:DUCKWORKS_SWITCH_DC_GEN" + i + "_Position", "number"],
                    ["ELECTRICAL GENERATOR SWITCH:" + generator, "bool"],
                    ["ELECTRICAL GENERATOR ACTIVE:" + generator, "bool"],
                    ["ELECTRICAL GENERATOR VOLTAGE:" + generator, "volts"],
                    ["ELECTRICAL GENERATOR AMPS:" + generator, "amperes"],
                    ["L:Lovis_Gen" + i + "_Online", "bool"],
                    ["LINE CONNECTION ON:" + line, "bool"],
                    ["L:Lovis_Fail_Gen" + i, "bool"], ["L:Lovis_Fail_Gen" + i + "_Applied", "bool"],
                    ["L:Lovis_Fail_GenReg" + i, "bool"],
                    ["L:Lovis_Gen" + i + "_Relay_Tripped", "bool"],
                    ["L:1:Lovis_Gen" + i + "_CutIn_Latched", "bool"],
                    ["L:1:Lovis_Gen" + i + "_Isolation_Enabled", "number"],
                    ["L:1:Lovis_Gen" + i + "_Isolation_State", "number"]
                );
            }
            return this.readSnapshotValues(title, definitions, "generator_snapshot");
        }

        fuelJournalReadings(title) {
            const definitions = [
                ["MOTION SIMULATION", "bool"], ["SIM ON GROUND", "bool"],
                ["BRAKE PARKING INDICATOR", "bool"], ["GROUND VELOCITY", "knots"],
                ["L:LeftFuelSelector", "number"], ["L:RightFuelSelector", "number"],
                ["FUEL TANK LEFT MAIN QUANTITY", "gallons"], ["FUEL TANK RIGHT MAIN QUANTITY", "gallons"]
            ];
            for (const i of [1, 2]) {
                definitions.push(
                    ["GENERAL ENG RPM:" + i, "rpm"], ["GENERAL ENG COMBUSTION:" + i, "bool"],
                    ["GENERAL ENG STARTER:" + i, "bool"], ["GENERAL ENG STARTER ACTIVE:" + i, "bool"],
                    ["FUEL TANK SELECTOR:" + i, "number"], ["GENERAL ENG FUEL VALVE:" + i, "bool"],
                    ["RECIP ENG FUEL AVAILABLE:" + i, "bool"]
                );
            }
            return this.readSnapshotValues(title, definitions, "fuel_journal");
        }

        readSnapshotValues(title, definitions, prefix) {
            if (SimVar.GetSimVarValue("TITLE", "string") !== title) throw new Error(prefix + "_aircraft_changed");
            return definitions.map(([name, unit]) => {
                let value = readNativeSimVar(name, unit);
                if (unit === "bool" && typeof value === "boolean") value = value ? 1 : 0;
                if (!Number.isFinite(value) || (unit === "bool" && value !== 0 && value !== 1))
                    throw new Error(prefix + "_invalid_read:" + name);
                return { name, unit, value };
            });
        }

        async copyGeneratorSnapshot() {
            const status = this.rootRef.getOrDefault().querySelector("#generator-preparation-status");
            try {
                if (!this.generatorSnapshot) throw new Error("generator_snapshot_unavailable");
                const copiedSnapshot = this.generatorSnapshot, prepared = this.generatorPrepared;
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    await navigator.clipboard.writeText(copiedSnapshot);
                } else {
                    if (typeof document.execCommand !== "function") throw new Error("clipboard_unavailable");
                    const input = document.createElement("textarea");
                    input.value = copiedSnapshot;
                    input.setAttribute("readonly", "");
                    input.style.position = "fixed";
                    input.style.left = "-10000px";
                    document.body.appendChild(input);
                    try {
                        input.focus();
                        input.select();
                        if (!document.execCommand("copy")) throw new Error("clipboard_copy_refused");
                    } finally {
                        document.body.removeChild(input);
                    }
                }
                if (this.generatorSnapshot !== copiedSnapshot) throw new Error("generator_snapshot_changed_during_copy");
                if (prepared && this.generatorPrepared === prepared) {
                    prepared.copied = true;
                    this.rootRef.getOrDefault().querySelector("#btn-arm-generator-test").disabled = false;
                }
                status.textContent = "READ-ONLY SNAPSHOT COPIED. NOT A RECOVERY JOURNAL OR AUTHORIZATION.";
            } catch (error) {
                console.error("LoVis generator snapshot copy failed", error);
                status.textContent = "SNAPSHOT COPY FAILED. " + String(error.message || error);
            }
        }

        cls(val, warn, crit) {
            return val <= crit ? "ink-red" : (val <= warn ? "ink-warn" : "ink-ok");
        }
        readServiceNumber(name) {
            if (typeof SimVar === "undefined" || typeof SimVar.GetSimVarValue !== "function") return null;
            try {
                const value = SimVar.GetSimVarValue(name, "number");
                if (!Number.isFinite(value)) return null;
                this.serviceReadErrors.delete(name);
                return value;
            } catch (error) {
                if (!this.serviceReadErrors.has(name)) {
                    console.error("LoVis service page could not read " + name, error);
                    this.serviceReadErrors.add(name);
                }
                return null;
            }
        }
        maintenanceStatus() {
            const persistence = this.readServiceNumber("L:Lovis_Persistence_Ready");
            if (persistence !== 1 && persistence !== 2) return "gauge";
            const ground = this.readServiceNumber("SIM ON GROUND");
            const rpm1 = this.readServiceNumber("GENERAL ENG RPM:1");
            const rpm2 = this.readServiceNumber("GENERAL ENG RPM:2");
            const brake = this.readServiceNumber("BRAKE PARKING INDICATOR");
            if ((ground !== 0 && ground !== 1) || (brake !== 0 && brake !== 1) ||
                rpm1 === null || rpm1 < 0 || rpm2 === null || rpm2 < 0) return "unavailable";
            return ground > 0 && rpm1 < 50 && rpm2 < 50 && brake > 0 ? "ready" : "ramp";
        }
        requestMaintenance(command) {
            if (this.maintenanceStatus() !== "ready") {
                this.refresh();
                return;
            }
            SimVar.SetSimVarValue(command, "bool", 1);
        }
        generatorIsolation(index) {
            const prefix = "L:1:Lovis_Gen" + index + "_Isolation_";
            const enabled = this.readServiceNumber(prefix + "Enabled");
            if (enabled === 0) return "NOT INSTALLED";
            if (enabled !== 1) return "N/A";
            const state = this.readServiceNumber(prefix + "State");
            return Number.isInteger(state) && state >= 0 && state <= 4
                ? ["OBSERVING", "OPEN REQUESTED", "ISOLATED BY LOVIS", "CLOSE REQUESTED", "STOPPED - REVIEW LINE"][state]
                : "N/A";
        }
        refresh() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const g = (n) => (typeof SimVar !== "undefined" ? SimVar.GetSimVarValue(n, "number") : 0) || 0;
            const text = (name) => {
                if (typeof SimVar === "undefined" || typeof SimVar.GetSimVarValue !== "function") return "";
                try {
                    const value = SimVar.GetSimVarValue(name, "string");
                    this.identityErrors.delete(name);
                    return typeof value === "string" ? value.replace(/\0/g, "").trim() : "";
                } catch (error) {
                    if (!this.identityErrors.has(name)) {
                        console.error("LoVis logbook could not read " + name, error);
                        this.identityErrors.add(name);
                    }
                    return "";
                }
            };
            const airline = text("ATC AIRLINE");
            const title = text("TITLE");
            root.querySelector("#livery-identity").textContent = title
                ? title + (airline ? " | AIRLINE CALLSIGN: " + airline : "")
                : airline ? "AIRLINE CALLSIGN: " + airline : "AIRCRAFT: UNAVAILABLE";
            const hb1 = g("L:Lovis_Hobbs_Eng1"), hb2 = g("L:Lovis_Hobbs_Eng2"), cyc = Math.round(g("L:Lovis_Landing_Cycles"));
            const insp = g("L:Lovis_Hours_Since_Insp"), due = Math.max(0, 10 - insp);

            root.querySelector("#val-hb1").textContent = hb1.toFixed(1);
            root.querySelector("#val-hb2").textContent = hb2.toFixed(1);
            root.querySelector("#val-cyc").textContent = cyc;
            const dueEl = root.querySelector("#val-due");
            dueEl.textContent = insp > 10 ? "OVERDUE!" : due.toFixed(1);
            dueEl.className = insp > 10 ? "ink-red" : (insp > 8.5 ? "ink-warn" : "ink-ok");

            const read = name => this.readServiceNumber(name);
            const o1 = read("L:Lovis_Eng1_Oil_Gal"), o2 = read("L:Lovis_Eng2_Oil_Gal");
            const hy = read("L:Lovis_Hyd_Fluid_Pct");
            const reservoir = read("L:Lovis_Hyd_Reservoir_Pct");
            const sightLevel = read("L:Lovis_Hyd_Effective_Quarts");
            const bt = read("L:Lovis_Battery_Charge_Pct");
            const fluid = (value, warn, crit, digits, unit) =>
                `<span class="${value === null ? "" : this.cls(value, warn, crit)}">${value === null ? "N/A" : value.toFixed(digits) + unit}</span>`;
            const co2 = g("L:Lovis_CO2_Bottle_Used") ? "EMPTY" : "CHARGED";
            root.querySelector("#fluids-grid").innerHTML =
                `<div class="lovis-row"><span>ENG 1 OIL TANK</span>${fluid(o1,20,15,1," GAL")}</div>` +
                `<div class="lovis-row"><span>ENG 2 OIL TANK</span>${fluid(o2,20,15,1," GAL")}</div>` +
                `<div class="lovis-row"><span>HYD RESERVOIR (NATIVE)</span>${fluid(reservoir,65,30,0,"%")}</div>` +
                `<div class="lovis-row"><span>HYD SIGHT LEVEL (EST.)</span>${fluid(sightLevel,7,3,1," QT")}</div>` +
                `<div class="lovis-row"><span>HYD MAINTENANCE RESERVE</span>${fluid(hy,65,30,0,"%")}</div>` +
                `<div class="lovis-row"><span>24V SHIP BATTERY</span>${fluid(bt,60,35,0,"%")}</div>` +
                `<div class="lovis-row"><span>CO2 FIRE BOTTLE</span><span class="${co2 === "EMPTY" ? "ink-red" : "ink-ok"}">${co2}</span></div>` +
                `<div class="lovis-row"><span>LAST FLIGHT LEG</span><span class="ink-ok">${g("L:Lovis_Flight_Last").toFixed(1)} HRS</span></div>`;

            const items = [
                ["ENG 1 CYL/BRG", read("L:Lovis_Wear_Eng1_Health")], ["ENG 2 CYL/BRG", read("L:Lovis_Wear_Eng2_Health")],
                ["PROP 1 GOV/HUB", read("L:Lovis_Wear_Prop1_Health")], ["PROP 2 GOV/HUB", read("L:Lovis_Wear_Prop2_Health")],
                ["GEN 1 BRUSHES", read("L:Lovis_Wear_Gen1_Health")], ["GEN 2 BRUSHES", read("L:Lovis_Wear_Gen2_Health")],
                ["WING FLAPS", read("L:Lovis_Wear_Flap_Health")], ["LANDING GEAR", read("L:Lovis_Wear_Gear_Health")],
                ["HYD SEALS/LINES", read("L:Lovis_Wear_Hyd_Health")], ["VACUUM PUMP", read("L:Lovis_Wear_Vac_Health")],
                ["DE-ICE BOOTS", "NOT TRACKED", ""],
                ["WHEEL BRAKES", read("L:Lovis_Wear_Brakes_Health")], ["PLUG FOUL L/R", Math.round(g("L:Lovis_Plug_Foul_1")) + "% / " + Math.round(g("L:Lovis_Plug_Foul_2")) + "%"]
            ];
            root.querySelector("#health-grid").innerHTML = items.map(([lbl, v, statusClass]) => {
                if (v === null) return `<div class="lovis-row"><span>${lbl}</span><span class="">N/A</span></div>`;
                if (typeof v === "string") return `<div class="lovis-row"><span>${lbl}</span><span class="${statusClass === undefined ? "ink-ok" : statusClass}">${v}</span></div>`;
                return `<div class="lovis-row"><span>${lbl}</span><span class="${this.cls(v,75,45)}">${v.toFixed(0)}%</span></div>`;
            }).join("");

            const sqk = [];
            const fault = name => {
                const value = read(name);
                return Number.isInteger(value) && value >= 0 && value <= 0x7fffffff ? value : null;
            };
            const f1 = fault("L:Lovis_Fault_Eng1"), f2 = fault("L:Lovis_Fault_Eng2"), fs = fault("L:Lovis_Fault_Sys");
            [[1,"PROP"],[2,"ENG"],[4,"CHT"],[8,"GEN"],[16,"FIRE"],[32,"FUEL PMP"],[64,"PLUGS"]].forEach(([b,t]) => {
                if (f1 & b) sqk.push("ENG 1: " + t);
                if (f2 & b) sqk.push("ENG 2: " + t);
            });
            [[1,"FLAP"],[2,"GEAR"],[4,"HYD"],[8,"VAC"],[16,"BRAKES"]].forEach(([b,t]) => {
                if (fs & b) sqk.push("SYS: " + t);
            });
            for (const index of [1, 2]) {
                const isolation = this.generatorIsolation(index);
                if (isolation === "STOPPED - REVIEW LINE" || isolation === "N/A")
                    sqk.push("GEN " + index + " CONTROL: " + isolation);
            }
            const maintenance = this.maintenanceStatus();
            const sqEl = root.querySelector("#squawk-list");
            const warning = maintenance === "gauge"
                ? "MAINTENANCE STATUS UNAVAILABLE — PERSISTENCE GAUGE NOT READY"
                : [f1, f2, fs].includes(null) ? "FAULT STATUS UNAVAILABLE" : "";
            sqEl.textContent = sqk.concat(warning ? [warning] : []).join("  |  ") ||
                "NO OPEN DISCREPANCIES — AIRWORTHY";
            sqEl.className = "lovis-squawks " + (sqk.length ? "ink-red" : warning ? "ink-warn" : "ink-ok");

            ["#btn-service", "#btn-insp", "#btn-ovh-eng", "#btn-ovh-sys"].forEach(id => root.querySelector(id).disabled = maintenance !== "ready");
            root.querySelector("#ramp-status").textContent = maintenance === "gauge"
                ? "PERSISTENCE GAUGE NOT READY — SERVICING UNAVAILABLE"
                : maintenance === "unavailable" ? "RAMP STATUS UNAVAILABLE — SERVICING LOCKED"
                : maintenance === "ready" ? "GROUND CREW READY — SELECT SERVICING ACTION"
                : "LOCKED IN FLIGHT (PARK ON GROUND, <50 RPM, BRAKE SET)";

            if (this.activeTab === "tab-diagnostics") this.refreshDiagnostics();
            this.renderLog();
        }

        selectDiagnosticsSystem(system) {
            if (!diagnosticSystems.some(([id]) => id === system))
                throw new Error("Unknown Diagnostics system: " + system);
            this.diagnosticsSystem = system;
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            root.querySelectorAll(".lovis-system-btn").forEach(btn => {
                const selected = btn.dataset.system === system;
                btn.classList[selected ? "add" : "remove"]("active");
                btn.setAttribute("aria-pressed", selected ? "true" : "false");
            });
            root.querySelector("#generator-test-preparation").hidden = system !== "electrical";
            root.querySelector("#diagnostics-scroll").scrollTop = 0;
            if (this.activeTab === "tab-diagnostics") this.refreshDiagnostics();
        }

        refreshDiagnostics() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const available = typeof SimVar !== "undefined" && typeof SimVar.GetSimVarValue === "function";
            const read = (name, unit) => {
                if (!available) return null;
                try {
                    const value = readNativeSimVar(name, unit);
                    if (unit === "bool" && typeof value === "boolean") {
                        this.diagnosticErrors.delete(name);
                        return value ? 1 : 0;
                    }
                    if (typeof value !== "number" || !Number.isFinite(value)) return null;
                    this.diagnosticErrors.delete(name);
                    return value;
                } catch (error) {
                    if (!this.diagnosticErrors.has(name)) {
                        console.error("LoVis diagnostics could not read " + name, error);
                        this.diagnosticErrors.add(name);
                    }
                    return null;
                }
            };
            const number = (value, digits, unit = "") =>
                value === null ? "N/A" : value.toFixed(digits) + unit;
            const flag = (value) => value === 0 ? "OFF" : value === 1 ? "ON" : "N/A";
            const active = v => v === 1 ? "ink-ok" : "";
            const failure = v => v === 1 ? "ink-red" : "";
            const percent = v => v >= 0 && v <= 100;
            const health = v => percent(v) ? this.cls(v, 75, 45) : "";
            const quantity = v => v >= 0 && v <= 29 ? this.cls(v, 20, 15) : "";
            const carbIce = v => percent(v) ? (v > 15 ? "ink-red" : v > 0 ? "ink-warn" : "") : "";
            const fouling = v => percent(v) ? (v > 40 ? "ink-red" : v > 25 ? "ink-warn" : "") : "";
            const counter = v => v > 180 ? "ink-red" : v > 0 ? "ink-warn" : "";
            const faultBits = v => Number.isInteger(v) && v > 0 ? "ink-warn" : "";
            const colored = (value, format, classify, tag, attributes = "") => {
                const text = format(value);
                const color = value === null ? "" : classify(value);
                const label = { "ink-ok": "Active or normal", "ink-warn": "Caution", "ink-red": "Warning" }[color];
                return color ? `<${tag}${attributes} class="${color}" aria-label="${label}: ${text}">${text}</${tag}>` : `<${tag}${attributes}>${text}</${tag}>`;
            };
            const source = (names, unit) => names.map(name =>
                (name.startsWith("L:Lovis_") || name.startsWith("L:1:Lovis_") ? "LOVIS" :
                    name.startsWith("L:") ? "MODEL LVAR" : "NATIVE") + ": " + name
            ).join("<br>") + "<br>Read unit: " + unit;
            const engine = (name, unit, format, classify = () => "") => ({
                values: [1, 2].map(index => colored(read(name(index), unit), format, classify, "td")),
                source: source([name(1), name(2)], unit)
            });
            const shared = (name, unit, format, classify = () => "") => ({
                values: [colored(read(name, unit), format, classify, "td", ' colspan="2"')],
                source: source([name], unit)
            });
            const sperryVacuumIndication = () => {
                const suction = read("SUCTION PRESSURE", "inHg");
                const rpm1 = read("GENERAL ENG RPM:1", "rpm");
                const rpm2 = read("GENERAL ENG RPM:2", "rpm");
                let indication = null;
                if (suction !== null && rpm1 !== null && rpm2 !== null) {
                    const rpm = Math.max(rpm1, rpm2);
                    indication = Math.max(suction - 0.9, 0);
                    if (rpm < 1400) {
                        const limit = rpm < 500 ? Math.max(rpm, 0) / 500 * 1.5 :
                            rpm < 800 ? (rpm - 500) / 300 + 1.5 :
                            rpm < 1000 ? (rpm - 800) / 200 * 0.75 + 2.5 :
                            (rpm - 1000) / 400 * 0.75 + 3.25;
                        indication = Math.min(indication, limit);
                    }
                }
                return {
                    values: [colored(indication, value => number(value, 2, " inHg"), () => "", "td", ' colspan="2"')],
                    source: source(["SUCTION PRESSURE", "GENERAL ENG RPM:1", "GENERAL ENG RPM:2"],
                        "inHg / rpm; modeled gauge estimate")
                };
            };
            const deicePressureIndication = () => {
                const switchState = read("STRUCTURAL DEICE SWITCH", "bool");
                let pressure = null;
                if (switchState === 0) {
                    pressure = 0;
                } else if (switchState === 1) {
                    const rpm1 = read("GENERAL ENG RPM:1", "rpm");
                    const rpm2 = read("GENERAL ENG RPM:2", "rpm");
                    if (rpm1 !== null && rpm2 !== null) {
                        const maxRpm = Math.max(rpm1, rpm2);
                        pressure = maxRpm > 600 ? Math.min(maxRpm / 26.5, 90) / 10 : 0;
                    }
                }
                return {
                    values: [colored(pressure, value => number(value, 1, " PSI"), () => "", "td", ' colspan="2"')],
                    source: source(["STRUCTURAL DEICE SWITCH", "GENERAL ENG RPM:1", "GENERAL ENG RPM:2"],
                        "bool / rpm; modeled steady gauge indication")
                };
            };
            const boostRows = () => [
                ["Boost switch", engine(i => "GENERAL ENG FUEL PUMP SWITCH:" + i, "bool", flag, active)],
                ["Native boost on", engine(i => "GENERAL ENG FUEL PUMP ON:" + i, "bool", flag, active)],
                ["Duckworks boost", engine(i => "L:Duckworks_Switch_Fuel_Pump_" + i, "number", flag, active)],
                ["Pump failure", engine(i => "L:Lovis_Fail_EngFPump" + i, "number", flag, failure)]
            ];
            const isolation = () => ({
                values: [1, 2].map(i => {
                    const status = this.generatorIsolation(i);
                    const color = status.startsWith("STOPPED") ? "ink-red" : status === "N/A" || status === "NOT INSTALLED" ? "" : "ink-warn";
                    return color ? `<td class="${color}">${status}</td>` : `<td>${status}</td>`;
                }),
                source: source([
                    "L:1:Lovis_Gen1_Isolation_Enabled", "L:1:Lovis_Gen1_Isolation_State",
                    "L:1:Lovis_Gen2_Isolation_Enabled", "L:1:Lovis_Gen2_Isolation_State"
                ], "number")
            });
            const cutIn = () => ({
                values: [1, 2].map(i => {
                    const enabled = read("L:1:Lovis_Gen" + i + "_Isolation_Enabled", "number");
                    if (enabled === 0) return "<td>NOT INSTALLED</td>";
                    if (enabled !== 1) return "<td>N/A</td>";
                    const value = read("L:1:Lovis_Gen" + i + "_CutIn_Latched", "bool");
                    return `<td>${flag(value)}</td>`;
                }),
                source: source([
                    "L:1:Lovis_Gen1_Isolation_Enabled", "L:1:Lovis_Gen1_CutIn_Latched",
                    "L:1:Lovis_Gen2_Isolation_Enabled", "L:1:Lovis_Gen2_CutIn_Latched"
                ], "number/bool")
            });
            const groups = {
                engine: () => [
                ["RPM", engine(i => "GENERAL ENG RPM:" + i, "rpm", v => number(v, 0))],
                ["Native suction", shared("SUCTION PRESSURE", "inHg", v => number(v, 2, " inHg"))],
                ["Sperry vacuum (gauge estimate)", sperryVacuumIndication()],
                ["Manifold pressure", engine(i => "RECIP ENG MANIFOLD PRESSURE:" + i, "inHg", v => number(v, 1, " inHg"))],
                ["Native CHT", engine(i => "ENG CYLINDER HEAD TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["Oil temperature", engine(i => "ENG OIL TEMPERATURE:" + i, "celsius", v => number(v, 1, " C"))],
                ["Engine health", engine(i => "L:Lovis_Wear_Eng" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Propeller health", engine(i => "L:Lovis_Wear_Prop" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                ["Combustion", engine(i => "GENERAL ENG COMBUSTION:" + i, "bool", flag, active)],
                ["Oil pressure", engine(i => "ENG OIL PRESSURE:" + i, "psi", v => number(v, 1, " PSI"))],
                ["Oil quantity", engine(i => "L:Lovis_Eng" + i + "_Oil_Gal", "number", v => number(v, 3, " gal"), quantity)],
                ["Pilot throttle", engine(i => "L:DUCKWORKS_THROTTLE" + i + "_SET", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                ["Native throttle", engine(i => "GENERAL ENG THROTTLE LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["High blower", engine(i => "L:C47_supercharger_eng" + i, "number", flag, active)],
                ["Carb ice", engine(i => "L:Lovis_Carb_Ice_" + i, "number", v => number(v, 1, "%"), carbIce)],
                ["Plug fouling", engine(i => "L:Lovis_Plug_Foul_" + i, "number", v => number(v, 1, "%"), fouling)],
                ...boostRows(),
                ["Propeller lever", engine(i => "GENERAL ENG PROPELLER LEVER POSITION:" + i, "percent", v => number(v, 1, "%"))],
                ["Native blade angle", engine(i => "PROP BETA:" + i, "radians", v => number(v, 3, " rad"))],
                ["Feather button", engine(i => "L:DC3_propfeather" + i, "bool", flag, active)],
                ["Native feather switch", engine(i => "PROP FEATHER SWITCH:" + i, "bool", flag, active)],
                ["Native feathered", engine(i => "PROP FEATHERED:" + i, "bool", flag, active)],
                ["Engine failure", engine(i => "L:Lovis_Fail_Eng" + i, "number", flag, failure)],
                ["Fire", engine(i => "L:Lovis_Fire_Eng" + i, "number", flag, failure)],
                ["Native failure", engine(i => "ENG FAILED:" + i, "bool", flag, failure)],
                ["LoVis owns failure", engine(i => "L:Lovis_Eng" + i + "_Failure_Owned", "number", flag, v => v === 1 ? "ink-warn" : "")],
                ["Logged fault bits", engine(i => "L:Lovis_Fault_Eng" + i, "number", v => number(v, 0), faultBits)],
                ["Overheat counter", engine(i => "L:eng" + i + "failcount", "number", v => number(v, 0), counter)]
                ],
                electrical: () => [
                    ["SHIP master", shared("ELECTRICAL MASTER BATTERY:Main_Battery", "bool", flag, active)],
                    ["CART master", shared("ELECTRICAL MASTER BATTERY:Battery_Cart", "bool", flag, active)],
                    ["External power available", shared("EXTERNAL POWER AVAILABLE:External_Power", "bool", flag, active)],
                    ["External power ON", shared("EXTERNAL POWER ON:External_Power", "bool", flag, active)],
                    ["Native main bus", shared("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts", v => number(v, 2, " V"))],
                    ["LoVis bus voltage", shared("L:Lovis_Calc_Bus_Volts", "number", v => number(v, 2, " V"))],
                    ["Brightness factor", shared("L:Lovis_Bus_Brightness_Factor", "number", v => number(v, 3))],
                    ["Native SHIP battery load", shared("ELECTRICAL BATTERY LOAD:Main_Battery", "amperes", v => number(v, 2, " A"))],
                    ["LoVis SHIP battery charge (native)", shared("L:Lovis_Battery_Charge_Pct", "number", v => number(v, 2, "%"))],
                    ["Generator master", engine(i => "GENERAL ENG MASTER ALTERNATOR:" + i, "bool", flag, active)],
                    ["Generator switch position", engine(i => "L:DUCKWORKS_SWITCH_DC_GEN" + i + "_Position", "number", v => number(v, 0))],
                    ["Generator RPM", engine(i => "GENERAL ENG RPM:" + i, "rpm", v => number(v, 0))],
                    ["Generator switch", engine(i => "ELECTRICAL GENERATOR SWITCH:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "bool", flag, active)],
                    ["Generator active", engine(i => "ELECTRICAL GENERATOR ACTIVE:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "bool", flag, active)],
                    ["Generator output current", engine(i => "ELECTRICAL GENERATOR AMPS:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "amperes", v => number(v, 2, " A"))],
                    ["Generator output voltage", engine(i => "ELECTRICAL GENERATOR VOLTAGE:" + (i === 1 ? "LH_Alternator" : "RH_Alternator"), "volts", v => number(v, 2, " V"))],
                    ["Generator line connected", engine(i => "LINE CONNECTION ON:" + (i === 1 ? "LH_Alternator_Line" : "RH_Alternator_Line"), "bool", flag)],
                    ["LoVis Online diagnostic", engine(i => "L:Lovis_Gen" + i + "_Online", "bool", flag)],
                    ["Generator isolation", isolation()],
                    ["Cut-in latch", cutIn()],
                    ["Generator health", engine(i => "L:Lovis_Wear_Gen" + i + "_Health", "number", v => number(v, 2, "%"), health)],
                    ["Generator failure", engine(i => "L:Lovis_Fail_Gen" + i, "bool", flag, failure)],
                    ["Regulator fault flag", engine(i => "L:Lovis_Fail_GenReg" + i, "bool", flag, failure)],
                    ["Relay trip demand", engine(i => "L:Lovis_Gen" + i + "_Relay_Tripped", "bool", flag, v => v === 1 ? "ink-warn" : "")],
                    ["Nav lights", shared("LIGHT NAV ON", "bool", flag, active)],
                    ["Beacon lights", shared("LIGHT BEACON ON", "bool", flag, active)],
                    ["Landing lights", shared("LIGHT LANDING ON", "bool", flag, active)],
                    ["Avionics master", shared("AVIONICS MASTER SWITCH", "bool", flag, active)],
                    ["Avionics circuit power", shared("CIRCUIT ON:Avionics_1", "bool", flag, active)],
                    ["Pitot heat switch", shared("PITOT HEAT", "bool", flag, active)],
                    ["Pitot circuit power", shared("CIRCUIT ON:Pitot_Heat", "bool", flag, active)]
                ],
                hydraulic: () => [
                    ["Legacy engine pressure", engine(i => "ENG HYDRAULIC PRESSURE:" + i, "psi", v => number(v, 1, " PSI"))],
                    ["Modular system pressure", shared("L:Lovis_Hyd_System_Pressure_Psi", "number", v => number(v, 1, " PSI"))],
                    ["Modular reservoir", shared("L:Lovis_Hyd_Reservoir_Pct", "number", v => number(v, 2, "%"))],
                    ["Estimated sight level", shared("L:Lovis_Hyd_Effective_Quarts", "number", v => number(v, 2, " QT"))],
                    ["Scaled pressure / 125", shared("L:hydpumpcount", "number", v => number(v, 3))],
                    ["Scaled pressure / 30", shared("L:totalhydraulicpress", "number", v => number(v, 3))],
                    ["Hydraulic readiness", shared("L:hydsystem_check", "number", flag)],
                    ["LoVis fluid reserve", shared("L:Lovis_Hyd_Fluid_Pct", "number", v => number(v, 2, "%"))],
                    ["Shutoff valve code", shared("L:HydShutOffValve", "bool", v => number(v, 0))],
                    ["Pump selector code", shared("L:HydPumpSelectorHandle", "bool", v => number(v, 0))],
                    ["Flap handle code", shared("L:FlapHandle", "number", v => number(v, 0))],
                    ["Combustion handoff", shared("L:combustionachieved", "bool", flag)],
                    ["Flap handoff initialized", shared("L:init_flap", "bool", flag)],
                    ["Manual flap cache", shared("L:flap_noncombustioncheck", "number", v => number(v, 2, "%"))],
                    ["Manual left flap", shared("L:Leftflapnoncombust", "number", v => number(v, 2, "%"))],
                    ["Manual right flap", shared("L:rightflapnoncombust", "number", v => number(v, 2, "%"))],
                    ["Native left flap", shared("TRAILING EDGE FLAPS LEFT PERCENT", "percent", v => number(v, 2, "%"))],
                    ["Native right flap", shared("TRAILING EDGE FLAPS RIGHT PERCENT", "percent", v => number(v, 2, "%"))],
                    ["Cowl lever code", engine(i => "L:DC3_lever_cowl_flaps" + (i - 1), "number", v => number(v, 0))],
                    ["Cowl target code", engine(i => "L:Duckworks_Cowl_Position_" + i, "number", v => number(v, 0))]
                ],
                fuel: () => [
                    ["Pilot mixture", engine(i => "L:DUCKWORKS_MIXTURE" + i + "_SET", "number", v => number(v === null ? null : v * 100, 1, "%"))],
                    ["Native selector code", engine(i => "FUEL TANK SELECTOR:" + i, "number", v => number(v, 0))],
                    ["Cockpit selector code", {
                        values: ["L:LeftFuelSelector", "L:RightFuelSelector"].map(name => colored(read(name, "number"), v => number(v, 0), () => "", "td")),
                        source: source(["L:LeftFuelSelector", "L:RightFuelSelector"], "number")
                    }],
                    ...boostRows()
                ],
                avionics: () => [
                    ["Avionics master", shared("AVIONICS MASTER SWITCH", "bool", flag, active)],
                    ["Avionics circuit power", shared("CIRCUIT ON:Avionics_1", "bool", flag, active)],
                    ["Native main bus", shared("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts", v => number(v, 2, " V"))],
                    ["Radio height", shared("RADIO HEIGHT", "feet", v => number(v, 1, " ft"))],
                    ["Decision height", shared("DECISION HEIGHT", "feet", v => number(v, 1, " ft"))],
                    ["Altitude above ground", shared("PLANE ALT ABOVE GROUND", "feet", v => number(v, 1, " ft"))]
                ],
                icing: () => [
                    ["Ambient temperature", shared("AMBIENT TEMPERATURE", "Celsius", v => number(v, 1, " C"))],
                    ["Wing de-ice switch", shared("STRUCTURAL DEICE SWITCH", "bool", flag, active)],
                    ["De-icer pressure (steady gauge estimate)", deicePressureIndication()],
                    ["Windshield de-ice switch", shared("WINDSHIELD DEICE SWITCH", "bool", flag, active)],
                    ["Propeller de-ice switch", shared("PROP DEICE SWITCH:1", "bool", flag, active)],
                    ["Prop de-ice circuit power", shared("CIRCUIT ON:Prop_Deice", "bool", flag, active)],
                    ["LoVis carb ice", engine(i => "L:Lovis_Carb_Ice_" + i, "number", v => number(v, 2, "%"), carbIce)],
                    ["Pitot heat switch", shared("PITOT HEAT", "bool", flag, active)],
                    ["Pitot circuit power", shared("CIRCUIT ON:Pitot_Heat", "bool", flag, active)],
                    ["On ground", shared("SIM ON GROUND", "bool", flag)]
                ]
            };
            const rows = groups[this.diagnosticsSystem]();
            const system = diagnosticSystems.find(([id]) => id === this.diagnosticsSystem);
            root.querySelector("#diagnostics-title").textContent = "LIVE " + system[1] + " DIAGNOSTICS - READ ONLY";
            root.querySelector("#diagnostics-notes").textContent = system[2];
            const ready = read("L:Lovis_Persistence_Ready", "number");
            const owner = ready === 2 ? "ACTIVE (2)" : ready === -2 ? "STOPPED (-2)" :
                ready === 0 ? "WAITING (0)" : ready === null ? "N/A" : "CODE " + number(ready, 0);
            root.querySelector("#diagnostics-status").textContent = available
                ? "READ ONLY | OWNER: " + owner + " | 0.5 s UPDATES. PAUSE MAY HOLD VALUES; NON-ACTIVE OWNER: MODEL/LOVIS MAY BE STALE."
                : "READ ONLY — SIMVAR API UNAVAILABLE; READINGS CANNOT BE VERIFIED.";
            root.querySelector("#diagnostics-power").innerHTML =
                "BATTERY: " + colored(read("ELECTRICAL MASTER BATTERY:Main_Battery", "bool"), flag, active, "span") +
                "  |  CHARGE: " + colored(read("L:Lovis_Battery_Charge_Pct", "number"), v => number(v, 1, "%"),
                    v => percent(v) ? this.cls(v, 60, 35) : "", "span") +
                "  |  MAIN BUS: " + number(read("ELECTRICAL BUS VOLTAGE:MAIN_DC_BUS", "volts"), 1, " V");
            root.querySelector("#diagnostics-body").innerHTML = rows.map(([label, reading]) =>
                `<tr><td>${label}</td>${reading.values.join("")}<td class="lovis-diag-source">${reading.source}</td></tr>`
            ).join("");
        }

        renderLog() {
            const root = this.rootRef.getOrDefault();
            if (!root) return;
            const raw = this.readLogRaw();
            if (raw === this.lastLogStr) return;
            this.lastLogStr = raw;
            const rows = raw ? raw.split("~").filter(Boolean) : [];
            const filtered = rows.filter(r => {
                if (this.filter === "FLT") return r.includes("FLT +");
                if (this.filter === "MX") return r.includes("INSP") || r.includes("OVERHAUL") || r.includes("SVC");
                if (this.filter === "SQK") return !r.includes("FLT +") && !r.includes("INSP") && !r.includes("OVERHAUL") && !r.includes("SVC");
                return true;
            });
            root.querySelector("#log-tbody").innerHTML = filtered.length
                ? filtered.map(r => {
                    const parts = r.split(" ");
                    const meta = parts.slice(0, 2).join(" ");
                    const desc = parts.slice(2).join(" ");
                    const isMx = desc.includes("INSP") || desc.includes("OVERHAUL") || desc.includes("SVC");
                    const isFlt = desc.includes("FLT");
                    const cls = isMx ? "ink-ok" : (isFlt ? "" : "ink-red");
                    const sign = isMx ? "A&P MECH #41" : (isFlt ? "PIC LOGGED" : "OPEN SQUAWK");
                    return `<tr><td>${meta}</td><td class="${cls}">${desc}</td><td>${sign}</td></tr>`;
                }).join("")
                : `<tr><td colspan="3">NO LOGBOOK ENTRIES IN THIS CATEGORY</td></tr>`;
        }
        render() {
            const h = sdk.FSComponent.buildComponent;
            return h("div", { ref: this.rootRef, class: "lovis-efb-cover" },
                h("div", { class: "lovis-parchment" },
                    h("div", { class: "lovis-hdr" },
                        h("div", { class: "lovis-code" }, "CIVIL AVIATION RECORD \u2022 LOVIS SIMULATION"),
                        h("div", { class: "lovis-title" }, "AIRCRAFT FLIGHT & MAINTENANCE RECORD"),
                        h("div", { class: "lovis-sub" }, "DOUGLAS DC-3"),
                        h("div", { id: "livery-identity", class: "lovis-sub" }, "AIRCRAFT: UNAVAILABLE")
                    ),
                    h("div", { class: "lovis-meta" },
                        h("div", null, "ENG 1 HOBBS: ", h("span", { id: "val-hb1" }, "0.0"), " HRS"),
                        h("div", null, "ENG 2 HOBBS: ", h("span", { id: "val-hb2" }, "0.0"), " HRS"),
                        h("div", null, "LANDINGS: ", h("span", { id: "val-cyc" }, "0")),
                        h("div", null, "INSP DUE: ", h("span", { id: "val-due" }, "10.0"), " HRS")
                    ),
                    h("div", { class: "lovis-tabs" },
                        h("button", { class: "lovis-tab-btn active", "data-tab": "tab-service" }, "I. LINE SERVICING"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-shop" }, "II. SHOP OVERHAUL"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-log" }, "III. CONTINUOUS LOG"),
                        h("button", { class: "lovis-tab-btn", "data-tab": "tab-diagnostics" }, "IV. DIAGNOSTICS")
                    ),
                    h("div", { id: "tab-service", class: "lovis-pane active" },
                        h("div", { class: "lovis-sec-hdr" }, "FLUID QUANTITIES & ELECTRICAL RESERVE"),
                        h("div", { class: "lovis-note" }, "READINGS MAY NOT BE INITIALIZED IMMEDIATELY AFTER LOADING."),
                        h("div", { class: "lovis-note" }, "HYD SERVICE REPLENISHES THE MAINTENANCE RESERVE, NOT THE NATIVE RESERVOIR."),
                        h("div", { class: "lovis-grid", id: "fluids-grid" }),
                        h("div", { class: "lovis-stamp-box" },
                            h("div", { id: "ramp-status", class: "lovis-note" }, "PARK ON GROUND (<50 RPM, BRAKE SET) FOR RAMP WORK"),
                            h("button", { id: "btn-service", class: "lovis-stamp-btn" }, "REPLENISH OIL, MAINT HYD & BATTERY")
                        )
                    ),
                    h("div", { id: "tab-shop", class: "lovis-pane" },
                        h("div", { class: "lovis-sec-hdr" }, "POWERPLANT & AIRFRAME CONDITION"),
                        h("div", { class: "lovis-note" }, "READINGS MAY NOT BE INITIALIZED IMMEDIATELY AFTER LOADING."),
                        h("div", { class: "lovis-grid", id: "health-grid" }),
                        h("div", { class: "lovis-sec-hdr" }, "ACTIVE SQUAWKS & DISCREPANCIES"),
                        h("div", { id: "squawk-list", class: "lovis-squawks" }, "NO OPEN DISCREPANCIES"),
                        h("div", { class: "lovis-actions" },
                            h("button", { id: "btn-insp", class: "lovis-stamp-btn" }, "10-HR INSPECTION"),
                            h("button", { id: "btn-ovh-eng", class: "lovis-stamp-btn" }, "OVERHAUL ENGINES"),
                            h("button", { id: "btn-ovh-sys", class: "lovis-stamp-btn" }, "OVERHAUL AIRFRAME")
                        )
                    ),
                    h("div", { id: "tab-log", class: "lovis-pane" },
                        h("div", { class: "lovis-log-bar" },
                            h("select", { id: "log-filter" },
                                h("option", { value: "ALL" }, "ALL ENTRIES"),
                                h("option", { value: "FLT" }, "FLIGHT LEGS"),
                                h("option", { value: "MX" }, "INSPECTIONS & OVERHAULS"),
                                h("option", { value: "SQK" }, "SQUAWKS & FAULTS")
                            ),
                            h("button", { id: "btn-copy-log", class: "lovis-mini-btn" }, "COPY LOG"),
                            h("button", { id: "btn-clear-log", class: "lovis-mini-btn danger" }, "CLEAR"),
                            h("button", { id: "btn-initialize-owner", class: "lovis-mini-btn", disabled: true }, "INITIALIZE NEW RECORD")
                        ),
                        h("div", { id: "owner-log-status", class: "lovis-note" }, "WAITING FOR PER-AIRCRAFT OWNER"),
                        h("div", { class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "HOBBS / CYC"),
                                        h("th", null, "ENTRY / DISCREPANCY"),
                                        h("th", null, "SIGN-OFF")
                                    )
                                ),
                                h("tbody", { id: "log-tbody" })
                            )
                        )
                    ),
                    h("div", { id: "tab-diagnostics", class: "lovis-pane" },
                        h("div", { class: "lovis-system-tabs", role: "group", "aria-label": "Diagnostics systems" },
                            ...diagnosticSystems.map(([id, label]) => h("button", {
                                class: "lovis-system-btn" + (id === this.diagnosticsSystem ? " active" : ""),
                                "data-system": id, "aria-pressed": id === this.diagnosticsSystem ? "true" : "false"
                            }, label))
                        ),
                        h("div", { id: "diagnostics-title", class: "lovis-sec-hdr" }, "LIVE ENGINE / PROP DIAGNOSTICS - READ ONLY"),
                        h("div", { id: "diagnostics-status", class: "lovis-note" }, "WAITING FOR READINGS"),
                        h("button", { id: "btn-inspect-owner", class: "lovis-mini-btn" }, "CHECK OWNER CONNECTION"),
                        h("div", { id: "owner-inspection-status", class: "lovis-note" },
                            "READ-ONLY CHECK; DOES NOT EXECUTE A GENERATOR TEST."),
                        h("details", { id: "generator-test-preparation", class: "lovis-diagnostic-limits", hidden: true },
                            h("summary", null, "GENERATOR TEST CONTROL / REVIEW"),
                            h("div", { class: "lovis-note" },
                                "CAPTURES NON-ATOMIC READINGS, OWNER WORKING STATE AND A SAVED CHECKPOINT VERIFIED AT READ TIME. NOT PERMISSION TO EXECUTE."),
                            h("button", { id: "btn-prepare-generator1", class: "lovis-mini-btn" }, "PREPARE GEN 1"),
                            h("button", { id: "btn-prepare-generator2", class: "lovis-mini-btn" }, "PREPARE GEN 2"),
                            h("button", { id: "btn-check-generator-clock", class: "lovis-mini-btn" }, "CHECK TEST CLOCK (READ ONLY)"),
                            h("button", { id: "btn-review-generator-markers", class: "lovis-mini-btn" }, "REVIEW SAVED TEST MARKERS"),
                            h("button", { id: "btn-review-stopped-journal", class: "lovis-mini-btn" }, "REVIEW SAVED RECORD IF OWNER STOPPED"),
                            h("button", { id: "btn-copy-generator-snapshot", class: "lovis-mini-btn", disabled: true }, "COPY SNAPSHOT"),
                            h("button", { id: "btn-prepare-generator-recovery", class: "lovis-mini-btn" }, "PREPARE ACTIVE TEST RECOVERY"),
                            h("div", { class: "lovis-note" },
                                "STATE-CHANGING TEST: SEPARATE APPROVAL REQUIRED. PARKED/BRAKE SET; DO NOT PAUSE. COPY THE SNAPSHOT, THEN ARM AND CONFIRM. UNKNOWN OUTCOME: DO NOT RETRY."),
                            h("button", { id: "btn-arm-generator-test", class: "lovis-mini-btn", disabled: true }, "ARM PREPARED ACTION"),
                            h("button", { id: "btn-confirm-generator-test", class: "lovis-mini-btn", disabled: true }, "CONFIRM PREPARED ACTION"),
                            h("button", { id: "btn-cancel-generator-test", class: "lovis-mini-btn" }, "CANCEL PREPARATION"),
                            h("div", { id: "generator-preparation-status", class: "lovis-note" },
                                "NO TEST PREPARED."),
                            h("pre", { id: "generator-preparation-snapshot" })
                        ),
                        h("details", { class: "lovis-diagnostic-limits" },
                            h("summary", null, "READING LIMITS / COLOR KEY"),
                            h("div", { id: "diagnostics-notes", class: "lovis-note" }, diagnosticSystems[0][2]),
                            h("div", { class: "lovis-note" }, "OWNER SOURCE: L:Lovis_Persistence_Ready (number). ZERO DOES NOT PROVE INITIALIZATION. GREEN: ACTIVE / NORMAL | AMBER: CAUTION | RED: WARNING. GREEN DOES NOT MEAN SAFE IN ALL CONDITIONS.")
                        ),
                        h("div", { id: "diagnostics-power", class: "lovis-note" }, "BATTERY: N/A  |  CHARGE: N/A  |  MAIN BUS: N/A"),
                        h("div", { id: "diagnostics-scroll", class: "lovis-tbl-wrap" },
                            h("table", { class: "lovis-tbl lovis-diagnostics" },
                                h("thead", null,
                                    h("tr", null,
                                        h("th", null, "READING"),
                                        h("th", null, "LEFT"),
                                        h("th", null, "RIGHT"),
                                        h("th", null, "VARIABLE / READ UNIT")
                                    )
                                ),
                                h("tbody", { id: "diagnostics-body" })
                            )
                        )
                    )
                )
            );
        }
    }

    const originalOwnerRefresh=LovisDC3LogbookPage.prototype.refresh;
    const originalOwnerRenderLog=LovisDC3LogbookPage.prototype.renderLog;
    const originalMaintenanceStatus=LovisDC3LogbookPage.prototype.maintenanceStatus;
    LovisDC3LogbookPage.prototype.ownerLogStatus=function(message) {
        this.ownerMessage=message;
        const root=this.rootRef.getOrDefault();
        if(root)root.querySelector("#owner-log-status").textContent=message;
    };
    LovisDC3LogbookPage.prototype.ownerLogFailure=function(error) {
        console.error("LoVis owner log operation failed",error);
        this.ownerLogStatus(String(error.message||error));
    };
    LovisDC3LogbookPage.prototype.refreshOwnerLog=async function() {
        if(this.ownerReadPending)return;
        this.ownerReadPending=true;
        try {
            if(!this.logClient)this.logClient=window.LovisAutomaticOwnerBrowser20261122.createLogClient();
            const receipt=await this.logClient.read();
            this.ownerReceipt=receipt;
            if(this.clearPending) {
                if(receipt.title!==this.clearPending.title||receipt.epoch!==this.clearPending.epoch) {
                    this.clearPending=null;
                    this.ownerLogStatus("CLEAR OUTCOME UNKNOWN AFTER AIRCRAFT RELOAD; INSPECT THE LOG. NO RETRY.");
                } else if(receipt.clearAppliedId===this.clearPending.id) {
                    this.clearPending=null;this.ownerLogStatus("LOG CLEAR SAVED.");
                } else if(receipt.clearRejectedId===this.clearPending.id) {
                    this.clearPending=null;this.ownerLogStatus("LOG CHANGED BEFORE CLEAR; NOTHING CLEARED. REVIEW THE LOG.");
                } else if(receipt.status!=="log_read") {
                    this.clearPending=null;
                    this.ownerLogStatus("CLEAR OUTCOME UNKNOWN; OWNER UNAVAILABLE. NO RETRY.");
                }
            }
            if(receipt.status==="log_read"&&this.ownerMessage&&this.ownerMessage.startsWith("NEW RECORD CREATED"))
                this.ownerMessage=null;
            if(!this.ownerMessage) {
                this.ownerLogStatus(receipt.status==="log_read"
                    ? "PER-AIRCRAFT OWNER LOG AVAILABLE."
                    : "OWNER UNAVAILABLE. NEW RECORD INITIALIZATION IS EXPLICIT; EXISTING RECORDS ARE NOT OVERWRITTEN.");
                this.ownerMessage=null;
            }
            const root=this.rootRef.getOrDefault();
            if(root) {
                root.querySelector("#btn-clear-log").disabled=receipt.status!=="log_read"||!!this.clearPending;
                root.querySelector("#btn-copy-log").disabled=receipt.status!=="log_read";
                root.querySelector("#btn-initialize-owner").disabled=receipt.status!=="log_unavailable"||!!this.initializePending;
            }
            this.renderLog();
        }catch(error) {
            this.ownerReceipt=null;this.ownerLogFailure(error);
            const root=this.rootRef.getOrDefault();
            if(root) {
                root.querySelector("#btn-clear-log").disabled=true;
                root.querySelector("#btn-copy-log").disabled=true;
                root.querySelector("#btn-initialize-owner").disabled=true;
                this.renderLog();
            }
        }finally{this.ownerReadPending=false;}
    };
    LovisDC3LogbookPage.prototype.refresh=function() {
        this.refreshOwnerLog();originalOwnerRefresh.call(this);
    };
    LovisDC3LogbookPage.prototype.readLogRaw=function() {
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title)
            throw new Error("owner_log_unavailable");
        return this.ownerReceipt.state.log.join("~");
    };
    LovisDC3LogbookPage.prototype.renderLog=function() {
        const root=this.rootRef.getOrDefault();
        if(!root)return;
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title) {
            root.querySelector("#log-tbody").textContent="OWNER LOG UNAVAILABLE; NO SHARED-LOG FALLBACK.";
            this.lastLogStr=null;return;
        }
        originalOwnerRenderLog.call(this);
    };
    LovisDC3LogbookPage.prototype.maintenanceStatus=function() {
        if(!this.ownerReceipt||this.ownerReceipt.status!=="log_read"||
            SimVar.GetSimVarValue("TITLE","string")!==this.ownerReceipt.title)return "gauge";
        return originalMaintenanceStatus.call(this);
    };
    LovisDC3LogbookPage.prototype.clearOwnerLog=async function() {
        if(this.clearPending)return;
        try {
            if(!this.logClient)throw new Error("owner_log_unavailable");
            const receipt=await this.logClient.clear();
            this.clearPending={id:receipt.id,title:receipt.title,epoch:receipt.epoch};
            this.ownerLogStatus("CLEAR QUEUED; WAITING FOR OWNER CHECKPOINT.");
            this.rootRef.getOrDefault().querySelector("#btn-clear-log").disabled=true;
        }catch(error){
            this.ownerLogFailure(error);
            if(error.message==="clear_test_active")
                this.ownerLogStatus("LOG NOT CLEARED: ACTIVE GENERATOR TEST REQUIRES REVIEW OR RECOVERY.");
            if(error.message==="clear_fuel_restore_active")
                this.ownerLogStatus("LOG NOT CLEARED: UNCERTAIN FUEL RESTORATION REQUIRES REVIEW.");
        }
    };
    LovisDC3LogbookPage.prototype.copyOwnerLog=async function() {
        try {
            if(!this.logClient)throw new Error("owner_log_unavailable");
            const receipt=await this.logClient.read();
            if(receipt.status!=="log_read")throw new Error("owner_log_unavailable");
            if(!navigator.clipboard)throw new Error("clipboard_unavailable");
            await navigator.clipboard.writeText(receipt.state.log.join("\n"));
            this.ownerLogStatus("OWNER LOG COPIED.");
        }catch(error){this.ownerLogFailure(error);}
    };
    LovisDC3LogbookPage.prototype.initializeOwnerRecord=async function() {
        if(this.initializePending)return;
        try {
            if(!this.logClient)throw new Error("owner_transport_unavailable");
            const title=SimVar.GetSimVarValue("TITLE","string");
            if(this.initializeConfirmation!==title) {
                this.initializeConfirmation=title;
                this.ownerLogStatus("CONFIRM NEW RECORD FOR "+title+
                    ": 29 GAL OIL EACH, 100% FLUIDS/HEALTH, ZERO HOURS/FAULTS, EMPTY LOG. "+
                    "CLICK INITIALIZE AGAIN TO CONFIRM. CURRENT HEALTH WILL BE RESET. "+
                    "LEGACY SDK/LOCALSTORAGE DATA ARE NOT MIGRATED OR WRITTEN.");
                return;
            }
            this.initializeConfirmation=null;
            this.initializePending=true;
            this.rootRef.getOrDefault().querySelector("#btn-initialize-owner").disabled=true;
            await this.logClient.initialize();
            this.ownerLogStatus("NEW RECORD CREATED; WAITING FOR AUTOMATIC OWNER LOAD ON THE PARKED, ENGINE-OFF AIRCRAFT.");
        }catch(error){this.ownerLogFailure(error);}
        finally{this.initializePending=false;}
    };

    class LovisDC3LogbookApp {
        constructor() {
            this._isInstalled = false;
            this._isReady = false;
            this._favoriteIndex = -1;
            this.available = sdk.Subject.create(true);
            this.BootMode = 0;
            this.SuspendMode = 0;
        }
        async _install(props) {
            if (this._isInstalled) return Promise.reject("Already installed");
            this._isInstalled = true;
            this.bus = props.bus;
            window.EFB_API.loadCss("coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/LovisDC3Logbook.css");
            this._isReady = true;
            return Promise.resolve();
        }
        get isReady() { return this._isReady; }
        get internalName() { return "LovisDC3LogbookApp"; }
        get name() { return "DC-3 Logbook"; }
        get icon() { return "coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/Assets/app-icon.svg"; }
        get compatibleAircraftModels() { return undefined; }
        get favoriteIndex() { return this._favoriteIndex; }
        set favoriteIndex(i) { this._favoriteIndex = i; }
        render() { return sdk.FSComponent.buildComponent(LovisDC3LogbookPage, { bus: this.bus }); }
    }

    if (window.EFB_API) window.EFB_API.use(LovisDC3LogbookApp);
})();
