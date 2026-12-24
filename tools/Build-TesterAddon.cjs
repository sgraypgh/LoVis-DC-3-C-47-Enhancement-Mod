"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const target = process.argv[2] && path.resolve(process.argv[2]);
if (!target) throw new Error("Specify a new, empty tester add-on output directory.");
if (target === root || target.startsWith(root + path.sep))
    throw new Error("The separate tester add-on must be built outside the LoVis base package.");
if (fs.existsSync(target)) throw new Error("Refusing to overwrite an existing add-on: " + target);

const sourcePath = path.join(root, "src", "maintenance", "efb-page.js");
const source = fs.readFileSync(sourcePath, "utf8");
const bundle = fs.readFileSync(path.join(root, "html_ui", "efb_ui", "efb_apps",
    "LovisDC3Logbook", "LovisDC3Logbook.js"), "utf8");
const marker = '"use strict";\n(() => {\n    const sdk = window.msfssdk;';
const start = bundle.lastIndexOf(marker);
if (start < 0) throw new Error("Generated EFB bundle does not contain its page source.");
const replacements = [
    ['get internalName() { return "LovisDC3LogbookApp"; }',
        'get internalName() { return "LovisDC3TesterApp"; }'],
    ['get name() { return "LoVis Logbook"; }',
        'get name() { return "LoVis Testing"; }'],
    ['window.EFB_API.loadCss("coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/LovisDC3Logbook.css");',
        'window.EFB_API.loadCss("coui://html_ui/efb_ui/efb_apps/LovisDC3Logbook/LovisDC3Logbook.css");\n' +
        '            window.EFB_API.loadCss("coui://html_ui/efb_ui/efb_apps/LovisDC3Tester/LovisDC3Tester.css");']
];
let tester = require("./Select-EfbVariant.cjs")(source, "tester");
for (const [before, after] of replacements) {
    if (tester.split(before).length !== 2) throw new Error("Missing or repeated tester app marker: " + before);
    tester = tester.replace(before, after);
}
const registration = "    if (window.EFB_API) window.EFB_API.use(LovisDC3LogbookApp);";
if (tester.split(registration).length !== 2) throw new Error("Missing or repeated EFB registration.");
tester = tester.replace(registration,
    fs.readFileSync(path.join(root, "src", "maintenance", "efb-tester-only.js"), "utf8") + "\n" + registration);
const hash = crypto.createHash("sha256").update(source).digest("hex").slice(0, 16);
const prefix = bundle.slice(0, start);
const sourceId = /"efbSourceId":"[a-f0-9]{16}"/g;
const matches = [...prefix.matchAll(sourceId)];
if (matches.length !== 1 || matches[0][0] !== '"efbSourceId":"' + hash + '"')
    throw new Error("Public EFB is stale; rebuild the base package before creating its matching tester add-on.");
const baseManifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
if (typeof baseManifest.package_version !== "string" || !baseManifest.package_version)
    throw new Error("Base package version is missing.");
const relative = "html_ui/efb_ui/efb_apps/LovisDC3Tester/LovisDC3Tester.js";
const app = path.join(target, ...relative.split("/"));
const cssRelative = "html_ui/efb_ui/efb_apps/LovisDC3Tester/LovisDC3Tester.css";
const css = path.join(target, ...cssRelative.split("/"));
const manifest = {
    dependencies: [], content_type: "MISC", title: "LoVis DC-3 Tester",
    manufacturer: "Douglas", creator: "LoVis Simulation", package_version: baseManifest.package_version,
    minimum_game_version: baseManifest.minimum_game_version, package_order_hint: "CUSTOM_SIMOBJECTS_PATCH"
};
fs.mkdirSync(path.dirname(app), {recursive: true});
fs.writeFileSync(app, prefix + tester);
fs.copyFileSync(path.join(root, "src", "maintenance", "efb-tester-only.css"), css);
const entries = [[relative, app], [cssRelative, css]].map(([name, file]) => {
    const stat = fs.statSync(file, {bigint: true});
    return {path: name, size: Number(stat.size), date: "FILETIME_" + (116444736000000000n + stat.mtimeNs / 100n)};
});
const layout = JSON.stringify({
    content: entries
}, null, 2).replace(/"FILETIME_(\d+)"/g, "$1");
fs.writeFileSync(path.join(target, "layout.json"), layout + "\n");
fs.writeFileSync(path.join(target, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Created separate tester EFB package:", target);
console.log("Requires the matching LoVis base package; live MSFS discovery has not been validated.");
