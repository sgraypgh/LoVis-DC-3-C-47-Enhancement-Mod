"use strict";
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

test("tester package has a distinct registered app and matching layout and base version", async () => {
    const root = path.resolve(__dirname, "..");
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "lovis-tester-test-"));
    const target = path.join(temp, "addon");
    const builder = path.join(root, "tools", "Build-TesterAddon.cjs");
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
    try {
        execFileSync(process.execPath, [builder, target], { env });
        const layoutText = fs.readFileSync(path.join(target, "layout.json"), "utf8");
        const layout = JSON.parse(layoutText);
        assert.deepEqual(layout.content.map(entry => entry.path), [
            "html_ui/efb_ui/efb_apps/LovisDC3Tester/LovisDC3Tester.js",
            "html_ui/efb_ui/efb_apps/LovisDC3Tester/LovisDC3Tester.css"
        ]);
        const dates = [...layoutText.matchAll(/"date":\s*(\d+)/g)].map(match => BigInt(match[1]));
        for (const [index, entry] of layout.content.entries()) {
            const file = path.join(target, ...entry.path.split("/"));
            const stat = fs.statSync(file, { bigint: true });
            assert.equal(BigInt(entry.size), stat.size);
            assert.equal(dates[index], 116444736000000000n + stat.mtimeNs / 100n);
        }
        const file = path.join(target, ...layout.content[0].path.split("/"));
        const css = fs.readFileSync(path.join(target, ...layout.content[1].path.split("/")), "utf8");
        assert.match(css, /\.lovis-tester-only \.lovis-tabs/);
        assert.match(css, /\.lovis-tester-only #tab-settings > \.lovis-planning-tabs/);
        assert.match(css, /display:\s*none/);
        assert.match(css, /#diagnostics-scroll\s*\{\s*min-height:\s*130px;/);
        const manifest = JSON.parse(fs.readFileSync(path.join(target, "manifest.json"), "utf8"));
        const base = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
        assert.equal(manifest.package_version, base.package_version);
        assert.equal(manifest.minimum_game_version, base.minimum_game_version);
        let registered;
        const cssLoads = [];
        const window = {
            msfssdk: { DisplayComponent: class {}, Subject: { create: value => value } },
            EFB_API: { use: app => { registered = app; }, loadCss: url => cssLoads.push(url) }
        };
        vm.runInNewContext(fs.readFileSync(file, "utf8"), { window });
        const app = new registered();
        assert.equal(app.internalName, "LovisDC3TesterApp");
        assert.equal(app.name, "LoVis Testing");
        await app._install({ bus: {} });
        assert.match(cssLoads[1], /LovisDC3Tester\/LovisDC3Tester\.css$/);
        assert.throws(() => execFileSync(process.execPath, [builder, target], { env, stdio: "pipe" }));
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
});
