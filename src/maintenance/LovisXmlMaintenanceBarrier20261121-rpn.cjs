"use strict";
// A strict source-RPN executor, not an MSFS scheduler or K-event implementation.
const binary = {
    "+": (a,b) => a+b, "-": (a,b) => a-b, "*": (a,b) => a*b, "/": (a,b) => a/b,
    "%": (a,b) => a%b, min: Math.min, max: Math.max,
    ">": (a,b) => +(a>b), "<": (a,b) => +(a<b), ">=": (a,b) => +(a>=b), "<=": (a,b) => +(a<=b),
    "==": (a,b) => +(a===b), "!=": (a,b) => +(a!==b), "|": (a,b) => a|b,
    and: (a,b) => +!!(a&&b), or: (a,b) => +!!(a||b),
    "&&": (a,b) => +!!(a&&b), "||": (a,b) => +!!(a||b)
};
const unary = { "!": a => +!a, "++": a => a+1, "--": a => a-1, abs: Math.abs, int: Math.trunc, flr: Math.floor,
    "/-/": a => -a, sin: Math.sin, cos: Math.cos };
const decode = s => s.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
function parse(code) {
    const tokens = decode(code).match(/\([^)]*\)|if\{|els\{|\}|[^\s]+/g) || [];
    let i = 0;
    function sequence(nested) {
        const out = [];
        while (i < tokens.length) {
            const t = tokens[i++];
            if (t === "}") {
                if (!nested) throw Error("Unexpected closing brace");
                return out;
            }
            if (t === "if{") {
                const yes = sequence(true);
                let no = [];
                if (tokens[i] === "els{") { i++; no = sequence(true); }
                out.push({ yes, no });
            } else if (t === "els{") throw Error("Unexpected else");
            else if (t.startsWith("(") || t === "p" || /^'[^']+'_n$/.test(t) || /^s[p]?\d+$|^l\d+$/.test(t) ||
                Object.hasOwn(binary, t) || Object.hasOwn(unary, t) || (t !== "" && Number.isFinite(Number(t)))) out.push(t);
            else throw Error("Unsupported token: " + t);
        }
        if (nested) throw Error("Unclosed conditional in text node");
        return out;
    }
    return sequence(false);
}
class Machine {
    constructor(values = {}, hook = null) {
        this.values = Object.fromEntries(Object.entries(values).map(([k,v]) => [k.toUpperCase(), v]));
        this.stack = []; this.registers = Array(16).fill(0); this.writes = []; this.events = []; this.hook = hook;
    }
    get(name) { return this.values[name.replace(/'([^']+)'_n/g, "$1").toUpperCase()] ?? 0; }
    set(name, value) { this.values[name.toUpperCase()] = value; }
    pop() { if (!this.stack.length) throw Error("RPN stack underflow"); return this.stack.pop(); }
    execute(program) {
        for (const t of program) {
            if (typeof t === "object") { this.execute(this.pop() !== 0 ? t.yes : t.no); continue; }
            if (t.startsWith("(")) {
                const raw = t.slice(1, -1).split(",")[0].trim();
                if (raw.startsWith(">")) {
                    const name = raw.slice(1), value = this.pop();
                    if (name.startsWith("K:") ? !(Number.isFinite(value) || typeof value === "string")
                        : !Number.isFinite(value)) throw Error("Invalid write value");
                    this.writes.push([name, value]);
                    if (name.startsWith("K:")) this.events.push([name, value]); else this.set(name, value);
                    if (this.hook) this.hook(this, name, value);
                } else this.stack.push(this.get(raw));
            } else if (/^'[^']+'_n$/.test(t)) this.stack.push(t.slice(1, -3));
            else if (t === "p") this.pop();
            else if (/^sp?\d+$/.test(t)) {
                const n = Number(t.replace(/^sp?/, ""));
                if (n >= 16) throw Error("Register range");
                if (!this.stack.length) throw Error("Register-store underflow");
                this.registers[n] = t.startsWith("sp") ? this.pop() : this.stack[this.stack.length - 1];
            } else if (/^l\d+$/.test(t)) this.stack.push(this.registers[Number(t.slice(1))]);
            else if (Object.hasOwn(binary, t)) { const b = this.pop(), a = this.pop(); this.stack.push(binary[t](a,b)); }
            else if (Object.hasOwn(unary, t)) this.stack.push(unary[t](this.pop()));
            else this.stack.push(Number(t));
        }
        return this;
    }
}
module.exports = { parse, Machine };
