(function (root) {
    "use strict";
    const wrap = value => (value % 360 + 360) % 360;
    const difference = (target, actual) => (wrap(target - actual) + 180) % 360 - 180;
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    const axes = [
        {name:"Rudder", input:"RUDDER POSITION", event:"RUDDER_SET", feedback:12, damping:0.12},
        {name:"Aileron", input:"AILERON POSITION", event:"AILERON_SET", feedback:20, damping:0.08},
        {name:"Elevator", input:"ELEVATOR POSITION", event:"ELEVATOR_SET", feedback:10, damping:0.12}
    ];
    const axisKeys = {
        RUDDER_SET:0, AXIS_RUDDER_SET:0, AXIS_SENSOR_RUDDER_SET:0,
        AILERON_SET:1, AXIS_AILERONS_SET:1, AXIS_SENSOR_AILERONS_SET:1,
        ELEVATOR_SET:2, AXIS_ELEVATOR_SET:2, AXIS_SENSOR_ELEVATOR_SET:2
    };
    const manualKeys = ["RUDDER_LEFT", "RUDDER_RIGHT", "AILERON_LEFT", "AILERON_RIGHT",
        "AILERONS_LEFT", "AILERONS_RIGHT", "ELEVATOR_UP", "ELEVATOR_DOWN", "ELEV_UP",
        "ELEV_DOWN", "CENTER_AILER_RUDDER", "AILERON_CENTER"];
    const disconnectKeys = ["AP_MASTER", "AUTOPILOT_OFF", "AUTOPILOT_DISENGAGE_SET"];

    class LovisSperryController {
        constructor(env) {
            this.env = env;
            this.inputsReady = false;
            this.lastTime = null;
            this.lastLever = null;
            this.armed = false;
            this.pendingEngagement = false;
            this.owned = false;
            this.failed = false;
            this.spin = 0;
            this.dg = null;
            this.dgBias = 0;
            this.lastCage = null;
            this.lastOffset = null;
            this.gyroPitch = 0;
            this.gyroBank = 0;
            this.attitudePitchError = 0;
            this.attitudeBankError = 0;
            this.dgFallTarget = null;
            this.lastAttitude = null;
            this.pilot = [null, null, null];
            this.overrideOrigin = null;
        }
        read(name, unit = "number") {
            const value = this.env.get(name, unit);
            if (unit === "bool" && typeof value === "boolean") return Number(value);
            if (typeof value !== "number" || !Number.isFinite(value))
                throw new Error("invalid_sperry_input:" + name);
            return unit === "bool" ? (value === 0 ? 0 : 1) : value;
        }
        write(name, value, unit = "number") {
            if (!Number.isFinite(value)) throw new Error("invalid_sperry_output:" + name);
            this.env.set(name, unit, value);
        }
        event(name, value) { this.write("K:" + name, value); }
        status(value) { this.write("L:Lovis_Sperry_Status", value); }
        release(status) {
            // Bypass releases ownership, not a centering command to the pilot's controls.
            this.owned = false;
            this.armed = false;
            this.pendingEngagement = false;
            this.overrideOrigin = null;
            this.write("L:Lovis_Sperry_Engaged", 0, "bool");
            this.status(status);
        }
        fail(error) {
            if (this.failed) return;
            this.failed = true;
            this.inputsReady = false;
            this.env.report(String(error && error.message || error));
            this.write("L:Lovis_Sperry_Input_Ready", 0, "bool");
            this.write("L:Lovis_Sperry_Ready", 0, "bool");
            this.release(9);
        }
        overrideBaseline(positions) {
            return positions.map((position, i) => this.pilot[i] === null ? -position : this.pilot[i]);
        }
        handleKey(key, value) {
            const index = axisKeys[key];
            if (index !== undefined) {
                if (!Number.isInteger(value) || value < -16384 || value > 16384)
                    throw new Error("invalid_sperry_pilot_input:" + key);
                const position = value / 16384;
                this.pilot[index] = position;
                if (!this.owned && !this.pendingEngagement) return false;
                if (Math.abs(position - this.overrideOrigin[index]) >= 0.30) {
                    this.release(4);
                    return false;
                }
                return this.owned;
            }
            if (!this.owned && !this.pendingEngagement) return false;
            if (disconnectKeys.includes(key) &&
                (key !== "AUTOPILOT_DISENGAGE_SET" || value !== 0)) {
                this.release(4);
                return key === "AP_MASTER";
            }
            if (manualKeys.includes(key)) this.release(4);
            return false;
        }
        update() {
            if (this.failed || this.read("MOTION SIMULATION", "bool") !== 1) return;
            const time = this.read("E:SIMULATION TIME", "seconds");
            if (this.lastTime !== null && time < this.lastTime)
                throw new Error("sperry_clock_reversed");
            if (time === this.lastTime) return;
            const dt = this.lastTime === null ? 0 : time - this.lastTime;
            this.lastTime = time;
            if (dt > 0.5 && this.owned) this.release(4);
            const step = Math.min(dt, 0.5);
            const lever = this.read("L:HydPumpSelectorHandle", "bool") === 1;
            const leverPosition = this.read("L:Lovis_Sperry_Blue_Lever_Position");
            if (leverPosition < 0 || leverPosition > 1)
                throw new Error("invalid_sperry_lever_position");
            const forwardComplete = leverPosition === 1;
            const nativeOn = this.read("AUTOPILOT MASTER", "bool") === 1;
            const autoRudder = this.read("AUTO COORDINATION", "bool") !== 0;
            const caged = this.read("L:sperrycomplock", "bool") === 1;
            const attitudeCaged = this.read("L:SPERRY_dgcage", "bool") === 1;
            const recordedWear = this.read("L:Lovis_Gyro_Wear");
            if (recordedWear < 0 || recordedWear > 100) throw new Error("invalid_sperry_gyro_wear");
            const gyroEffectsEnabled = this.read("L:Lovis_Gyro_Effects_Enabled", "bool") === 1;
            const wear = gyroEffectsEnabled ? recordedWear : 0;
            const seized = wear >= 90 || (this.read("L:Lovis_Gyro_Seized", "bool") === 1 &&
                gyroEffectsEnabled);
            const lag = clamp((wear - 50) / 25, 0, 1);
            const previousGyro = [this.dg, this.gyroPitch, this.gyroBank];
            const offset = this.read("L:Lovis_Sperry_Dg_Offset", "degrees");
            const heading = wrap(this.read("PLANE HEADING DEGREES TRUE", "degrees"));
            const pitch = -this.read("PLANE PITCH DEGREES", "degrees");
            const bank = -this.read("PLANE BANK DEGREES", "degrees");
            const course = wrap(this.read("L:Lovis_Sperry_Course", "degrees"));
            const bankCommand = this.read("L:Lovis_Sperry_Bank", "degrees");
            const pitchCommand = this.read("L:Lovis_Sperry_Pitch", "degrees");
            if (Math.abs(bankCommand) > 30 || Math.abs(pitchCommand) > 20)
                throw new Error("sperry_reference_out_of_range");
            if (this.lastOffset !== null && offset !== this.lastOffset &&
                (this.owned || lever || !caged || nativeOn))
                throw new Error("sperry_alignment_requires_caged_disengaged_gyro");

            const leftRpm = this.read("GENERAL ENG RPM:1", "rpm");
            const rpm = Math.max(leftRpm, this.read("GENERAL ENG RPM:2", "rpm"));
            const isolationOpen = this.read("L:Duckworks_Switch_AP_Emergency_Position", "bool") === 1 &&
                this.read("L:APhydroValve", "bool") === 1;
            const supplied = isolationOpen && this.read("L:Lovis_Hyd_Effective_Reservoir_Pct") > 30;
            const oil = supplied ? 120 * clamp((leftRpm - 600) / 400, 0, 1) : 0;
            const nativeSuction = this.read("SUCTION PRESSURE", "inHg");
            const suction = Math.max(0, nativeSuction - 0.9);
            const limit = rpm < 500 ? Math.max(rpm, 0) / 500 * 1.5 :
                rpm < 800 ? (rpm - 500) / 300 + 1.5 :
                rpm < 1000 ? (rpm - 800) / 200 * 1.25 + 2.5 :
                rpm < 1400 ? (rpm - 1000) / 400 * 0.25 + 3.75 : 5;
            const vacuum = Math.min(suction, limit, 5);
            const spinTarget = nativeSuction > 3.5 ? clamp(vacuum / 3.75, 0, 1) : 0;
            // Nominal spin constants are modeling assumptions, not manual calibration.
            this.spin += (spinTarget - this.spin) * (1 - Math.exp(-step /
                (spinTarget > this.spin ? 10 : 70)));
            if (this.dg === null) {
                this.dg = wrap(this.read("PLANE HEADING DEGREES MAGNETIC", "degrees") + offset);
                if (rpm < 1 && vacuum < 0.1) {
                    if (!caged) this.dg = wrap(this.dg + 15);
                    this.attitudePitchError = 15;
                    this.attitudeBankError = -18;
                }
                this.dgBias = difference(this.dg, heading + offset);
            }
            const falling = spinTarget < 0.5 && this.spin < 0.5;
            if (!caged && !falling && this.spin >= 0.5 && gyroEffectsEnabled && !seized)
                this.dgBias += step / 600 * (1 + clamp((wear - 20) / 10, 0, 1) * wear / 15);
            if (caged) {
                if (this.lastOffset !== null) this.dg = wrap(this.dg + offset - this.lastOffset);
                this.dgFallTarget = null;
            } else {
                if (this.lastCage === true) this.dgBias = difference(this.dg, heading + offset);
                if (falling) {
                    if (this.dgFallTarget === null) this.dgFallTarget = wrap(this.dg + 15);
                    this.dg = wrap(this.dg + difference(this.dgFallTarget, this.dg) * (1 - Math.exp(-step / 45)));
                    this.dgBias = difference(this.dg, heading + offset);
                } else {
                    this.dgFallTarget = null;
                    if (this.spin >= 0.5) {
                        const target = wrap(heading + offset + this.dgBias);
                        this.dg = lag > 0 ? wrap(this.dg + difference(target, this.dg) *
                            (1 - Math.exp(-step / (0.1 + 2 * lag)))) : target;
                    }
                }
            }
            this.lastOffset = offset;
            this.lastCage = caged;
            if (attitudeCaged) {
                this.attitudePitchError = -pitch;
                this.attitudeBankError = -bank;
                this.gyroPitch = 0;
                this.gyroBank = 0;
            } else {
                // Displaced rest positions and erection rates are simulator assumptions.
                const targetPitch = falling ? 15 : 0;
                const targetBank = falling ? -18 : Math.abs(bank) > 10 ? Math.sign(bank) * 3 * lag : 0;
                const rate = falling ? 45 : 8 * (1 + 3 * lag);
                if (falling || this.spin >= 0.5) {
                    const blend = 1 - Math.exp(-step / rate);
                    this.attitudePitchError += (targetPitch - this.attitudePitchError) * blend;
                    this.attitudeBankError += (targetBank - this.attitudeBankError) * blend;
                }
                this.gyroPitch = pitch + this.attitudePitchError;
                this.gyroBank = bank + this.attitudeBankError;
                if (lag > 0) {
                    const blend = 1 - Math.exp(-step / (0.1 + 2 * lag));
                    this.gyroPitch = previousGyro[1] + (this.gyroPitch - previousGyro[1]) * blend;
                    this.gyroBank = previousGyro[2] + (this.gyroBank - previousGyro[2]) * blend;
                }
            }
            if (seized) {
                if (previousGyro[0] !== null) this.dg = previousGyro[0];
                this.gyroPitch = previousGyro[1];
                this.gyroBank = previousGyro[2];
            }
            const hunting = !seized && wear >= 75 ?
                3 * clamp((wear - 75) / 15, 0, 1) * Math.sin(time * Math.PI / 30) : 0;
            const positions = axes.map(axis => {
                const position = this.read(axis.input, "position 16k") / 16384;
                if (Math.abs(position) > 1.01) throw new Error("sperry_surface_out_of_range:" + axis.name);
                return clamp(position, -1, 1);
            });
            if (this.read("L:Lovis_Sperry_Controls_Initialized", "bool") === 0) {
                for (const axis of axes) this.write("L:Lovis_Sperry_" + axis.name + "_Speed", 3);
                this.write("L:Lovis_Sperry_Controls_Initialized", 1, "bool");
            }
            const speeds = axes.map(axis => {
                const speed = this.read("L:Lovis_Sperry_" + axis.name + "_Speed");
                if (speed < 0 || speed > 6) throw new Error("invalid_sperry_speed:" + axis.name);
                return speed;
            });
            const followup = [wrap(course - positions[0] * axes[0].feedback),
                bankCommand - positions[1] * axes[1].feedback,
                pitchCommand - positions[2] * axes[2].feedback];
            const ready = lever && forwardComplete && this.inputsReady && !nativeOn && !autoRudder &&
                oil >= 96 && vacuum >= 3.75 && this.spin >= 0.9 &&
                !caged && !attitudeCaged && !seized;
            this.write("L:Lovis_Sperry_Installed", 1, "bool");
            this.write("L:Lovis_Sperry_Dg", this.dg, "degrees");
            this.write("L:Lovis_Sperry_Gyro_Pitch", this.gyroPitch, "degrees");
            this.write("L:Lovis_Sperry_Gyro_Bank", this.gyroBank, "degrees");
            this.write("L:Lovis_Sperry_Gyro_Spin", this.spin * 100);
            this.write("L:Lovis_Gyro_SpinRPM", this.spin * 12000, "rpm");
            this.write("L:Lovis_Gyro_Caged_HDG", caged ? 1 : 0, "bool");
            this.write("L:Lovis_Gyro_Caged_ATT", attitudeCaged ? 1 : 0, "bool");
            this.write("L:Lovis_Gyro_Hunting_Reference", hunting, "degrees");
            this.write("L:Lovis_Sperry_Input_Ready", this.inputsReady ? 1 : 0, "bool");
            this.write("L:Lovis_Sperry_Vacuum", vacuum, "inHg");
            this.write("L:Lovis_Sperry_Oil_Psi", oil, "psi");
            this.write("L:Lovis_Sperry_Ready", ready ? 1 : 0, "bool");
            for (const [i, axis] of axes.entries()) {
                this.write("L:Lovis_Sperry_" + axis.name + "_Followup", followup[i], "degrees");
                this.write("L:Lovis_Sperry_" + axis.name + "_Position", positions[i] * 100);
            }
            let rates = [0, 0, 0];
            if (this.lastAttitude && step > 0 && dt <= 0.5) rates = [
                difference(heading, this.lastAttitude[0]) / step,
                (bank - this.lastAttitude[1]) / step,
                (pitch - this.lastAttitude[2]) / step
            ];
            this.lastAttitude = [heading, bank, pitch];
            if (this.lastLever === null) {
                this.lastLever = lever;
                this.armed = !lever;
                this.release(lever ? 4 : 0);
                this.armed = !lever;
                return;
            }
            const rising = lever && !this.lastLever;
            this.lastLever = lever;
            if (!lever) {
                if (this.owned) this.release(0);
                this.pendingEngagement = false;
                this.armed = true;
                this.status(0);
                return;
            }
            if (seized) {
                this.release(14);
                return;
            }
            if (this.owned && nativeOn) { this.release(8); return; }
            if (this.owned && autoRudder) { this.release(12); return; }
            if (this.owned && (oil <= 0 || this.spin < 0.5 || !this.inputsReady)) {
                this.release(2);
                return;
            }
            if (rising && this.armed && !this.owned) {
                this.armed = false;
                this.pendingEngagement = true;
                this.overrideOrigin = this.overrideBaseline(positions);
            }
            if (!isolationOpen && (this.owned || this.pendingEngagement)) {
                this.release(2);
                return;
            }
            if (this.pendingEngagement && !forwardComplete) {
                this.status(13);
                return;
            }
            if (this.pendingEngagement) {
                this.pendingEngagement = false;
                if (!this.inputsReady) { this.status(6); return; }
                if (nativeOn) { this.status(7); return; }
                if (autoRudder) { this.status(12); return; }
                if (!ready) { this.status(2); return; }
                if (Math.abs(difference(followup[0], this.dg)) > 5 ||
                    Math.abs(followup[1]) > 2 ||
                    Math.abs(followup[2] - this.gyroPitch) > 2) {
                    this.status(3);
                    return;
                }
                this.overrideOrigin = this.overrideBaseline(positions);
                this.owned = true;
                this.write("L:Lovis_Sperry_Engaged", 1, "bool");
            }
            if (!this.owned || step === 0 || dt > 0.5) return;
            const errors = [difference(course, this.dg + hunting),
                bankCommand - this.gyroBank,
                pitchCommand - this.gyroPitch - hunting * 0.5];
            const pressureRatio = oil / 120;
            for (const [i, axis] of axes.entries()) {
                const target = clamp(errors[i] / axis.feedback - rates[i] * axis.damping,
                    -pressureRatio, pressureRatio);
                // Hydrostatic feedback centers the pick-off; the speed valve limits piston travel.
                const velocity = clamp((target - positions[i]) * 2, -1, 1) * speeds[i] * 0.1;
                const position = clamp(positions[i] + velocity * step, -1, 1);
                // Live Classic input readbacks have the opposite sign to these set events.
                this.event(axis.event, -Math.round(position * 16384));
            }
            this.status(caged ? 10 : attitudeCaged ? 11 : 5);
        }
    }
    LovisSperryController.inputKeys = [...Object.keys(axisKeys), ...manualKeys, ...disconnectKeys];
    LovisSperryController.connectInputs = function (controller, api) {
        const keys = LovisSperryController.inputKeys;
        let stopped = false;
        let closing = false;
        let registered = false;
        const handler = (key, value1, value0, value2) => {
            if (stopped || !keys.includes(key)) return;
            const values = [value0, value1, value2].map(value => value === undefined ? 0 : value);
            if ((axisKeys[key] !== undefined && value0 === undefined) ||
                !values.every(value => Number.isInteger(value) &&
                    value >= -2147483648 && value <= 4294967295)) {
                controller.fail(new Error("invalid_sperry_key_data:" + key));
                return;
            }
            const signed = values[0] >= 2147483648 ? values[0] - 4294967296 : values[0];
            let handled = false;
            try { handled = controller.handleKey(key, signed); }
            catch (error) { controller.fail(error); return; }
            if (!handled) {
                try {
                    api.call("TRIGGER_KEY_EVENT", key, true, signed, values[1], values[2])
                        .catch(error => controller.fail(error));
                } catch (error) { controller.fail(error); }
            }
        };
        const intercept = async mode => {
            // Wait for every request before restoring; a late setup request must not re-block a key.
            const errors = (await Promise.all(keys.map(key =>
                Promise.resolve().then(() => api.call("INTERCEPT_KEY_EVENT", key, mode))
                    .then(() => null, error => key + ": " + error))))
                .filter(error => error !== null);
            if (errors.length) throw new Error("sperry_input_interception_" + mode + ": " + errors.join("; "));
        };
        const remove = () => {
            if (!registered) return;
            stopped = true;
            api.off("keyIntercepted", handler);
            registered = false;
        };
        const connection = new Promise(resolve => {
            api.listen("JS_LISTENER_KEYEVENT", resolve);
        }).then(async () => {
            if (closing) return;
            api.on("keyIntercepted", handler);
            registered = true;
            await intercept(1);
            if (!closing) controller.inputsReady = true;
        }).catch(async error => {
            controller.fail(error);
            if (registered) {
                try { await intercept(0); remove(); }
                catch (restoreError) { controller.env.report(String(restoreError)); }
            }
        });
        return async () => {
            closing = true;
            controller.inputsReady = false;
            controller.release(4);
            if (registered) await connection;
            if (registered) { await intercept(0); remove(); }
            else stopped = true;
        };
    };
    if (typeof module !== "undefined" && module.exports) module.exports = LovisSperryController;
    else root.LovisSperryController = LovisSperryController;
})(typeof window !== "undefined" ? window : globalThis);
