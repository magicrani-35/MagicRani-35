import { createInterface } from "readline";
import path from 'node:path';
import fs from "node:fs";
import { spawnSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { Readable, PassThrough } from "node:stream";
import { stdout } from "node:process";

type StdConfig = {
stdout?: { append: boolean; filename: string };
stderr?: { append: boolean; filename: string };
};

const history: string[] = [];
let sessionHistoryStart = 0;
let tab: boolean = false;

// --- STARTUP: Load history from HISTFILE ---
const histFile = process.env.HISTFILE;
if (histFile && fs.existsSync(histFile)) {
try {
const fileContent = fs.readFileSync(histFile, 'utf-8');
const lines = fileContent.split('\n');
for (const line of lines) {
if (line.trim()) {
history.push(line);
}
}
// Set the session start marker after loading the initial history
sessionHistoryStart = history.length;
} catch (e) {
// Silently ignore errors reading HISTFILE
}
}
// -------------------------------------------

// Flush in-memory session history to HISTFILE once (on exit)
let historyFlushed = false;
function flushHistoryOnExit() {
if (historyFlushed) return;
historyFlushed = true;

if (!histFile) return;

try {
const sessionCommands = history.slice(sessionHistoryStart).filter((l) => l.trim());
if (sessionCommands.length === 0) return;

    fs.mkdirSync(path.dirname(histFile), { recursive: true });
    fs.appendFileSync(histFile, sessionCommands.join("\n") + "\n");
    sessionHistoryStart = history.length;
} catch {
// ignore write errors on exit
}
}

function getSuggestion(builts: string[], command: string): [string[], string] | undefined {
const similerCommand = new Set()
const hits = builts.filter((value) => value.startsWith(command));
hits.forEach((value) => similerCommand.add(value));
const paths = process.env['PATH'].split(path.delimiter);
for (let p of paths) {
if (!fs.existsSync(p)) {
continue
}
for (let c of fs.readdirSync(p)) {
if (!c.startsWith(command)) {
continue
}
const fullPath = path.join(p, c);
try {
fs.accessSync(fullPath, fs.constants.X_OK);
similerCommand.add(c)
} catch (e) {
continue
}
}
}
const allCommand = [...similerCommand].sort() as string[]
if (!allCommand.length) {
return [[`${command}\x07`], command]
} else if (allCommand.length == 1) {
return [[`${allCommand[0]} `], command]
} else {
if (!tab) {
const isWithSamePrefix = allCommand.every((value) => value.startsWith(allCommand[0]));
if (isWithSamePrefix) {
tab = false
return [[allCommand[0]], command]
} else {
process.stdout.write('\x07')
tab = true;
}
} else {
tab = false;
process.stdout.write('\n');
process.stdout.write(allCommand.sort().join("  "));
process.stdout.write('\n');
process.stdout.write(`$ ${command}`);
}
return [[], `${command}`];
}
}

// ... existing code ...

const commands: Record<string, (args: string) => { stdout: string, stderr: string }> = {
'exit': () => {
flushHistoryOnExit();
process.exit(0);
},

// ... existing code ...

'history': (args) => {
const parts = args.trim().split(/\s+/);

    // ... existing code ...
    return { stdout: response, stderr: '' };
}
}

// ... existing code ...

rl.on("close", () => {
flushHistoryOnExit();
process.exit(0);
});

// Optional but recommended: also flush on Ctrl+C / termination
process.on("SIGINT", () => {
flushHistoryOnExit();
process.exit(130);
});
process.on("SIGTERM", () => {
flushHistoryOnExit();
process.exit(143);
});
#############################
the FIX:

// ... existing code ...

// Flush in-memory session history to HISTFILE once (on exit)
let historyFlushed = false;
function flushHistoryOnExit() {
if (historyFlushed) return;
historyFlushed = true;

if (!histFile) return;

try {
const sessionCommands = history.slice(sessionHistoryStart).filter((l) => l.trim());
if (sessionCommands.length === 0) return;

    fs.mkdirSync(path.dirname(histFile), { recursive: true });
    fs.appendFileSync(histFile, sessionCommands.join("\n") + "\n");
    sessionHistoryStart = history.length;
} catch {
// Ignore write errors on exit
}
}

// ... existing code ...