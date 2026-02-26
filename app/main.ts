import { createInterface } from "readline";
import path from 'node:path';
import fs from "node:fs";
import { spawnSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { Readable, PassThrough } from "node:stream";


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
    fs.appendFileSync(histFile, sessionCommands.join('\n') + '\n');
    sessionHistoryStart = history.length;
  } catch {
    // Ignore write errors on exit
  }
}

function getSuggestion(builts: string[], line: string): [string[], string] | undefined {
  if (line.includes(" ")) {
    const parts = line.split(" ");
    const lastPart = parts[parts.length - 1];
    let dirPath = lastPart.includes("/") ? path.dirname(lastPart) : ".";
    let fileNamePrefix = path.basename(lastPart);

    let searchPath = lastPart.endsWith("/") ? lastPart : dirPath;
    let prefix = lastPart.endsWith("/") ? "" : fileNamePrefix;

    if (!fs.existsSync(searchPath)) {
      return [[], line];
    }

    const files = fs.readdirSync(searchPath);
    const matches = files
      .filter((f) => f.startsWith(prefix))
      .map((f) => {
        const fullPath = path.join(searchPath, f);
        try {
          const isDir = fs.statSync(fullPath).isDirectory();
          return f + (isDir ? "/" : " ");
        } catch (e) {
          return f + " ";
        }
      })
      .sort();

    if (matches.length === 0) {
      process.stdout.write('\x07');
      return [[], line];
    } else if (matches.length === 1) {
      const completedLine = line.slice(0, line.length - prefix.length) + matches[0];
      return [[completedLine], line];
    } else {
      if (!tab) {
        // Find longest common prefix among matches
        let lcp = matches[0];
        for (let i = 1; i < matches.length; i++) {
          while (!matches[i].startsWith(lcp) && lcp.length > 0) {
            lcp = lcp.slice(0, -1);
          }
        }
        if (lcp.length > prefix.length) {
          const completedLine = line.slice(0, line.length - prefix.length) + lcp;
          tab = false;
          return [[completedLine], line];
        } else {
          process.stdout.write('\x07');
          tab = true;
          return [[], line];
        }
      } else {
        tab = false;
        process.stdout.write('\n');
        process.stdout.write(matches.map(m => m.trim()).sort().join("  "));
        process.stdout.write('\n');
        process.stdout.write(`$ ${line}`);
        return [[], line];
      }
    }
  }

  const command = line;
  const similerCommand = new Set()
  const hits = builts.filter((value) => value.startsWith(command));
  hits.forEach((value) => similerCommand.add(value));
  const paths = process.env['PATH'].split(path.delimiter);
  for (let p of paths) {
    if (!fs.existsSync(p)) {
      continue
    }
    try {
      for (let c of fs.readdirSync(p)) {
        if (!c.startsWith(command)) {
          continue
        }
        const fullPath = path.join(p, c);
        try {
          fs.accessSync(fullPath, fs.constants.X_OK);
          similerCommand.add(c)
        } catch (e) {
          // ignore
        }
      }
    } catch (e) {
      // ignore readdir errors
    }
  }
  const allCommand = [...similerCommand].sort() as string[]
  if (!allCommand.length) {
    return [[`${command}\x07`], command]
  } else if (allCommand.length == 1) {
    return [[`${allCommand[0]} `], command]
  } else {
    if (!tab) {
      // Find longest common prefix among command matches
      let lcp = allCommand[0];
      for (let i = 1; i < allCommand.length; i++) {
        while (!allCommand[i].startsWith(lcp) && lcp.length > 0) {
          lcp = lcp.slice(0, -1);
        }
      }
      if (lcp.length > command.length) {
        tab = false
        return [[lcp], command]
      } else {
        process.stdout.write('\x07')
        tab = true;
        return [[], command]
      }
    } else {
      tab = false;
      process.stdout.write('\n');
      process.stdout.write(allCommand.sort().join("  "));
      process.stdout.write('\n');
      process.stdout.write(`$ ${command}`);
      return [[], `${command}`];
    }
  }
}

function findCommand(command: string): string | undefined {
  const paths = process.env['PATH'].split(path.delimiter);
  for (let p of paths) {
    const fullPath = path.join(p, command);
    try {
      fs.accessSync(fullPath, fs.constants.X_OK);
      return fullPath;
    } catch (e) {

    }
  }
}

function formatArgs(args: string): string {
  let quote = null;
  let lastChar = ' ';
  let formatedString = '';
  for (let c of args) {
    if ((quote && quote == c) && lastChar != `\\`) {
      quote = null;
    } else if (quote == "'") {
      formatedString += c;
    } else if ((quote && quote == '"') && lastChar == `\\`) {
      formatedString += c;
      if (c == `\\`) {
        lastChar = "";
        continue
      }
    } else if (quote == '"' && c != `\\`) {
      formatedString += c;
    } else if (lastChar == '\\') {
      formatedString += c;
      lastChar = `\\${c}`;
      continue
    } else if (c == "'" || c == '"') {
      quote = c;
    } else if (lastChar == " " && c == " ") {
    } else if (c == '\\') {
    } else {
      formatedString += c;
    }
    lastChar = c;
  }
  return formatedString;
}

const commands: Record<string, (args: string) => { stdout: string, stderr: string }> = {
  'exit': () => {
    flushHistoryOnExit();
    process.exit(0);
  },
  'echo': (args) => {
    return { stdout: args+'\n', stderr: '' }
  },
  'pwd': (args) => {
    return { stdout: process.cwd()+'\n', stderr: '' };
  },
  'cd': (args) => {
    let newPath = args;
    if (newPath == '~') {
      newPath = process.env.HOME as string
    }
    if (fs.existsSync(newPath)) {
      process.chdir(newPath);
      return { stdout: '' , stderr: '' }
    } else {
      return { stdout: '', stderr: `cd: ${newPath}: No such file or directory\n` };
    }
  },
  'type': (args) => {
    if (args in commands) {
      return { stdout: `${args} is a shell builtin\n`, stderr: '' };
    }
    const currentPath = findCommand(args)
    if (currentPath) {
      return { stdout: `${args} is ${currentPath}\n`, stderr: '' };
    }
    else {
      return { stdout: '', stderr: `${args}: not found\n` }
    }
  },
  'history': (args) => {
    const parts = args.trim().split(/\s+/);

    // Case 1: history -r <filename> (Read)
    if (parts[0] === "-r") {
      const filename = parts[1];
      if (filename && fs.existsSync(filename)) {
        const fileContent = fs.readFileSync(filename, 'utf-8');
        const lines = fileContent.split('\n');
        for (const line of lines) {
          if (line.trim()) {
            history.push(line);
          }
        }
        // IMPORTANT: After reading a file, we reset sessionHistoryStart 
        // so we don't accidentally "append" the lines we just read!
        sessionHistoryStart = history.length;
      }
      return { stdout: '', stderr: '' };
    }

    // Case 2: history -w <filename> (Write)
    if (parts[0] === "-w") {
      const filename = parts[1];
      if (filename) {
        const data = history.join("\n") + "\n";
        fs.writeFileSync(filename, data);
      }
      return { stdout: "", stderr: "" };
    }

    // Case 3: history -a <filename> (Append)
    if (parts[0] === "-a") {
      const filename = parts[1];
      if (filename) {
        // ONLY get the commands from the CURRENT session
        const sessionCommands = history.slice(sessionHistoryStart);
        if (sessionCommands.length > 0) {
          const data = sessionCommands.join("\n") + "\n";
          fs.appendFileSync(filename, data);
          // Mark these as "appended" so they aren't added again next time
          sessionHistoryStart = history.length;
        }
      }
      return { stdout: "", stderr: "" };
    }

    // Case 4: Normal history (with optional limit)
    let start;
    if (args && !isNaN(Number(args))) {
      start = Math.max(0, history.length - Number(args));
    } else {
      start = 0;
    }
    let response = '';
    for (let i = start; i < history.length; i++) {
      const paddedIndex = (i + 1).toString().padStart(5, ' ');
      response += `${paddedIndex}  ${history[i]}\n`;
    }
    return { stdout: response, stderr: '' };
  }
}

let builtin = Object.keys(commands);
const completion = getSuggestion.bind(null, builtin)

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  completer: completion,
  terminal: true,
});

rl.setPrompt("$ ");
rl.prompt();


function parseCommand(input: string): [string, string, StdConfig] {
  let command, args;
  if (['"', "'"].includes(input[0])) {
    command = input.slice(0, input.indexOf(input[0], 1) + 1).replace(`\\\\`, `\\`);
    args = input.slice(command.length + 1)
  } else {
    command = input.split(" ")[0]
    args = input.slice(command.length)
  }
  let quote;
  let formatedString = "";
  let lastChar = "";
  let stdConfig: StdConfig = {};

  for (let i = args.length - 1; i >= 0; i--) {
    const c = args[i];
    if (quote && quote == c) {
      quote = null;
    } else if (!quote && c == '>') {
      if (lastChar == '>') {
        lastChar = '>>';
      } else {
        lastChar = '>';
      }
      continue
    } else if (!quote && (lastChar == '>' || lastChar == '>>')) {
      const append = lastChar == '>>' ? true : false;
      formatedString = formatedString.trim()
      if (c == '1') {
        stdConfig['stdout'] = { append: append, filename: formatedString };
        lastChar = "";
        formatedString = "";
      } else if (c == '2') {
        stdConfig['stderr'] = { append: append, filename: formatedString };
        lastChar = "";
        formatedString = "";
      } else {
        stdConfig['stdout'] = { append: append, filename: formatedString };
        lastChar = "";
        formatedString = "";
      }
      continue
    }
    formatedString = c + formatedString;
    lastChar = c;
  }
  return [command, formatedString, stdConfig]
}

function getCommands(command: string) {
  let commands = [];
  let last_char = "";
  let currentCommand = "";
  let quote;
  for (let c of command) {
    if ((quote && quote == c) && last_char != `\\`) {
      quote = null;
    } else {
      if (c == '|') {
        commands.push(currentCommand.trim());
        last_char = c;
        currentCommand = "";
        continue;
      } else if (c == '"' || c == "'") {
        quote = c;
      }
    }
    currentCommand += c;
    last_char = c;
  }
  commands.push(currentCommand.trim());
  return commands;
}

function output(stdout: string, stderr: string, stdconfig: StdConfig) {
  if (stdconfig.stdout) {
    if (stdconfig.stdout.append) {
      fs.appendFileSync(stdconfig.stdout.filename.trim(), (stdout && !stdout.endsWith('\n')) ?  stdout + '\n' : stdout);
    } else {
      fs.writeFileSync(stdconfig.stdout.filename.trim(), stdout);
    }
  } else if (stdout) {
    process.stdout.write((stdout && !stdout.endsWith('\n')) ? stdout + '\n' : stdout);
  }

  if (stdconfig.stderr) {
    if (stdconfig.stderr.append) {
      fs.appendFileSync(stdconfig.stderr.filename.trim(), (stderr && !stderr.endsWith('\n')) ? stderr + '\n' : stderr);
    } else {
      fs.writeFileSync(stdconfig.stderr.filename.trim(), stderr);
    }
  } else if (stderr) {
    process.stderr.write((stderr && !stderr.endsWith('\n')) ? stderr + '\n': stderr);
  }
}

function executeSingleCommand(line: string): {stdout: Readable} | ChildProcessWithoutNullStreams {
  let [command, args, stdConfig] = parseCommand(line);
  args = args.trim();
  let commandOutput;
  let result;
  if (command in commands) {
    const builtinOutput = commands[command](formatArgs(args));
    result = new PassThrough()
    result.end(builtinOutput.stdout)
    commandOutput = {stdout: result, stdin: result, stderr: Readable.from("")};
  } else {
    const currentPath = findCommand(['"', "'"].includes(command[0]) ? command.slice(1, -1) : command)
    if (currentPath) {
      result = spawn(command.trim() + " " + args, { shell: true });
      commandOutput = result;
    } else {
      commandOutput = {stdout: Readable.from(""), stderr: Readable.from(`${command}: command not found`)};
    }
  }
  return commandOutput
}

function excutePipedCommand(allCommands: string[]) {
  let previousCommand = null;
  for (let command of allCommands) {
    if (command.trim()) {
      const currentCommand = executeSingleCommand(command.trim());
      currentCommand.stderr.on("data", (chunk) => {
        process.stderr.write(chunk);
      })
      if (previousCommand) {
        previousCommand.stdout.pipe(currentCommand.stdin)
      }
      previousCommand = currentCommand;
    }
  }
  if (!previousCommand) {
    rl.prompt()
    return
  }
  previousCommand.stdout.on("data", (chunk) => {
    process.stdout.write(chunk)
  })
  previousCommand.stdout.on("end", () => {
    rl.prompt();
  })
}

function executeNormalCommand(line: string) {
  let [command, args, stdConfig] = parseCommand(line);
  args = args.trim();
  let commandOutput;
  let result;
  if (command in commands) {
    const builtinOutput = commands[command](formatArgs(args));
    commandOutput = output(builtinOutput.stdout, builtinOutput.stderr, stdConfig);
  } else {
    const currentPath = findCommand(['"', "'"].includes(command[0]) ? command.slice(1, -1) : command)
    if (currentPath) {
      result = spawnSync(command.trim() + " " + args, { encoding: 'utf-8', shell: true });
      commandOutput = output(result.stdout.trim(), result.stderr.trim(), stdConfig);
    } else {
      commandOutput = output('', `${command}: command not found`, stdConfig);
    }
  }
  rl.prompt()
}

rl.on("line", (line: string) => {
      history.push(line)
      const allCommands = getCommands(line);
      if (allCommands.length == 1) {
        executeNormalCommand(line);
      } else {
        excutePipedCommand(allCommands);
      }
    }
);

rl.on("close", () => {
  flushHistoryOnExit();
  process.exit(0);
});
