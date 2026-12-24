"use strict";

module.exports = function selectEfbVariant(source, variant) {
    if (!["public", "tester"].includes(variant)) throw new Error("Invalid EFB variant: " + variant);
    let active = null;
    const result = [];
    for (const line of source.split(/\r?\n/)) {
        const marker = line.match(/^\s*\/\/ @(public|tester)-(begin|end)\s*$/);
        if (marker) {
            const [, section, operation] = marker;
            if (operation === "begin") {
                if (active) throw new Error("Nested EFB variant sections");
                active = section;
            } else {
                if (active !== section) throw new Error("Mismatched EFB variant section: " + section);
                active = null;
            }
        } else if (!active || active === variant) {
            result.push(line);
        }
    }
    if (active) throw new Error("Unclosed EFB variant section: " + active);
    return result.join("\n");
};
