import { createInterface, Interface } from "readline";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import fsSync from "node:fs";
import isRegExp from "type/ts-types/reg-exp/is";
import * as module from "node:module";

enum BuiltIns {
  EXIT = "exit",
  ECHO = "echo",
  TYPE = "type",
  PWD = "pwd",
  CD = "cd",
  HISTORY = "history"
}

let tabCount = 0;
let lastTabLine = "";

const builtins = Object.values(BuiltIns).map(cmd => `${cmd} `);
const commandHistory: string[] = [];

function getExecutablesInPath(): string[] {
  const pathEnv = process.env.PATH || "";
  const directories = pathEnv.split(path.delimiter);
  const executables: string[] = [];

  for (const dir of directories) {
    try {
      // Use the 'Sync' version because completer doesn't support await
      const files = fsSync.readdirSync(dir);
      executables.push(...files);
    } catch (e) {
      // Skip folders we can't read
    }
  }

  //remove duplicates and return
  return Array.from(new Set(executables));
}

function getLongestCommonPrefix(strs: string[]): string {
  if (strs.length === 0) return "";

  // start by assuming the first string is the prefix
  let prefix = strs[0];

  for (let i = 1; i < strs.length; i++) {
    // Keep shortening the prefix until it matches the start of the next string
    while (strs[i].indexOf(prefix) !== 0) {
      prefix = prefix.substring(0, prefix.length - 1);
      if (prefix === "") return "";
    }
  }
  return prefix;
}


const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  historySize: 1000,
  completer: (line: string) => {
    // 1. look at what the user typed so far
    // 2. filter our builtins list to find ones that start with that line
    const externalPrograms = getExecutablesInPath();
    const builtinNames = Object.values(BuiltIns) as string[];
    const allOptionNames = Array.from(new Set([...builtinNames, ...externalPrograms])).sort();

    const hits = allOptionNames.filter((c) => c.startsWith(line));

    //new: if nothing matches, ring the bell!
    if (hits.length === 0) {
      process.stdout.write('\x07');
      tabCount = 0; //Reset Count
      return [[], line];
    }

    if (hits.length === 1) {
      tabCount = 0;
      const match = hits[0];
      // Reset the line buffer to include the full command
      rl.write(null, { ctrl: true, name: 'u' }); // Clear current line
      rl.write(`${match} `); // Write the full command + space
      return [[], `${match} `];
    }

    if (hits.length > 1) {
      const lcp = getLongestCommonPrefix(hits);

      // Case A: we found common characters that the user hasn't typed yet
      if (lcp.length > line.length) {
        tabCount = 0;
        rl.write(null, { ctrl: true, name: 'u' }); // Clear current line
        rl.write(lcp); // Write the LCP
        return [[], lcp];
      }

      // Case B: We are already at the maxium common prefix
    else {
      if (line !== lastTabLine) {
        tabCount = 0;
        lastTabLine = line;
      }
    }
      tabCount++;

      if (tabCount === 1) {
        process.stdout.write('\x07');
      } else if (tabCount >= 2) {
        process.stdout.write("\n" + hits.join("  ") + "\n");

        rl.setPrompt("$ ");
        rl.prompt();

        tabCount = 0;
      }

      return[[], line];
    }

    //3. return the result in the format readline expects:
    // [ [matches], original_line]
    return [[], line];
  },
});

function exit(rl: Interface) {
  rl.close();
}

function echo(rl: Interface, content: string, redirectFile: string | null, redirectErrorFile: string | null, isAppend: boolean, isErrorAppend: boolean, stream?: any)  {
  // 1. If an error file is requested, ensure it exists
  if (redirectErrorFile) {
    if (!isErrorAppend) {
      fsSync.writeFileSync(redirectErrorFile, "");
    } else if (!fsSync.existsSync(redirectErrorFile)) {
      fsSync.writeFileSync(redirectErrorFile, "");
    }
  }

  // 2. Prepare the final output with a newline
  const output = `${content}\n`;

  if (stream) {
    stream.write(output);
    stream.end();
    return;
  }

  // 3. THE "EITHER/OR" LOGIC
  if (redirectFile) {
    // If redirecting, ONLY write to the file
    if (isAppend) {
      fsSync.appendFileSync(redirectFile, output);
    } else {
      fsSync.writeFileSync(redirectFile, output);
    }
  } else {
    // If NOT redirecting, ONLY write to the terminal
    rl.write(output);
  }
}

async function findCommandInPath(command: string) {
  const directories = process.env.PATH?.split(path.delimiter);
  if (!directories) {
    return null;
  }

  for (const directory of directories) {
    try {
      const stat = await fs.stat(directory);
      if (!stat.isDirectory()) {
        throw new Error(`${directory} is not a directory`);
      }

      const directoryFiles = await fs.readdir(directory);
      if (directoryFiles.length === 0) {
        throw new Error(`${directory} is empty`);
      }

      for (const file of directoryFiles) {
        const filePath = path.join(directory, file);
        const filePathCommand = filePath.slice(filePath.lastIndexOf("/") + 1);

        if (filePathCommand === command) {
          await fs.access(filePath, fs.constants.X_OK);
          return filePath;
        }
      }
    } catch (error) {}
  }

  return null;
  }

async function type(rl: Interface, command: string, redirectFile: string | null, isAppend: boolean, stream?: any) {
  let output = "";
  if (Object.values(BuiltIns).includes(command as BuiltIns)) {
    output = `${command} is a shell builtin\n`;
  } else {
    const commandFile = await findCommandInPath(command);
    if (commandFile) {
      output = `${command} is ${commandFile}\n`;
    } else {
      output = `${command}: not found\n`;
    }
  }

  // if we have a PIPE stream, write to it and return
  if (stream) {
    stream.write(output);
    return;
  }

  // Handle Redirection for the actual "Type" output
  if (redirectFile) {
    if (isAppend) {
      fsSync.appendFileSync(redirectFile, output);
    } else {
      fsSync.writeFileSync(redirectFile, output);
    }
  } else {
    rl.write(output);
  }
}

function pwd(rl: Interface, redirectFile: string | null, isAppend: boolean, stream?: any) {
  const output = `${process.cwd()}\n`;

  if (stream) {
    stream.write(output);
    return;
  }

  if (redirectFile) {
    if (isAppend) {
      fsSync.appendFileSync(redirectFile, output);
    } else {
      fsSync.writeFileSync(redirectFile, output);
    }
  } else {
    rl.write(output);
  }
}

function cd(rl: Interface, args: string) {
  let targetPath = args;

  // check if the user typed ~
  if (args === "~") {
    //Replace ~ with the actual HOME path from the environment
    targetPath = process.env.HOME ?? "";
  }

  try {
    process.chdir(targetPath);
  } catch (error) {
    rl.write(`cd: ${args}: No such file or directory\n`);
  }
}

function parseCommand(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quoteChar:string | null = null; // Track if we are in ' or " or nothing
  let isEscaped = false; // NEW: the "memory for the backslash

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    // 1. If we are currently esacped, just take the char and reset
    if (isEscaped) {
      current += char;
      isEscaped = false;
      continue;
    }

    // -- UPDATED BACKSLASH LOGIC ---
    if (char === "\\") {
      if (quoteChar === null) {
        //Rule: Outside quotes, always escape the next char
        isEscaped = true;
        continue;
      } else if (quoteChar === '"') {
        // Rule: Inside double quotes, only escape if the NEXT char is special
        const nextChar = input[i + 1];
        if (nextChar === "\\" || nextChar === '"' || nextChar === "$") {
          isEscaped = true;
          continue; // Consume the backslash
        }
        // If not special, it falls through and adds the "\" as a normal char
      }
    }
    // ------------------------------------

    // 3. existing logic
    if ((char === "'" || char === '"') && (quoteChar === null || quoteChar === char)) {
      // Logic: If we hit a quote AND (we aren't in a quote OR we hit the matching closer)
      if (quoteChar === null) {
        quoteChar = char; // Start quoting
      } else {
        quoteChar = null; // End quoting
      }
    } else if (char === " " && quoteChar === null) {
      // Space only splits if we aren't inside ANY quote
      if(current.length > 0) {
        args.push(current);
        current = "";
      }
    } else {
      // Just a normal character (or a space inside quotes)
      current += char;
    }
  }

  // Push the very last argument if there is one
  if (current.length > 0) {
    args.push(current);
  }
  return args;
}

function history(rl: Interface, redirectFile: string | null, isAppend: boolean, limit: number | null, stream?: any) {
  let output = "";

  // 1. Decide where to start
  // If limit is 5, we start 5 items from the end
  const start = limit ? Math.max(0, commandHistory.length - limit) : 0;

  for (let i = start; i < commandHistory.length; i++) {
    // The number (i+1) is turned into a string and padded tp 5 characterswide.
    // This matches the "   3" pattern for the test.
    const index = (i + 1).toString().padStart(5, " ");

    output += `${index}  ${commandHistory[i]}\n`;
  }

  if (stream) {
    stream.write(output);
    return;
  }

  if (redirectFile) {
    if (isAppend) fsSync.appendFileSync(redirectFile, output);
    else fsSync.writeFileSync(redirectFile, output);
  } else {
    rl.write(output);
  }
}

// change 'args: string to 'args: string[]'
async function executeCommand(rl: Interface, command: string, args: string[], redirectFile: string | null, redirectErrorFile: string | null, isAppend : boolean, isErrorAppend: boolean): Promise<void> {
  const fileCommand = await findCommandInPath(command);
  if (!fileCommand) {
    // Note: This error is from our shell, not the program.
    // Usually we still print this to the screen.
    rl.write(`${command}: not found\n`);
    return;
  }

  return new Promise((resolve) => {
    // --- ADDED This to Ensure Files are created immediately ---
    // update: only clear(initialize) if we are not in append mode.
    if (redirectFile) {
      if (!isAppend || !fsSync.existsSync(redirectFile)) {
        if (!isAppend) {
          fsSync.writeFileSync(redirectFile, "");
        } else if (!fsSync.existsSync(redirectFile)) {
          fsSync.writeFileSync(redirectFile, "");
        }
      }
    }
    if (redirectErrorFile) {
      if (!isErrorAppend) {
        fsSync.writeFileSync(redirectErrorFile, "");
      } else if (!fsSync.existsSync(redirectErrorFile)) {
        fsSync.writeFileSync(redirectErrorFile, "");
      }
    }
    execFile(fileCommand.slice(fileCommand.lastIndexOf("/") + 1), args, (error, stdout, stderr) => {

      // 1. Handle errors (stream 2)

      if (stderr) {
           if (redirectErrorFile) {
             if (isErrorAppend) {
               fsSync.appendFileSync(redirectErrorFile, stderr);
             } else {
               // If we are redirecting errors, write to the file
               fsSync.writeFileSync(redirectErrorFile, stderr); // Overwrite the empty file with actual error
             }
           } else {
             // Otherwise, print to terminal
              rl.write(stderr);
           }
      }
          // 2. Handle Normal Output (stream 1)
            if (stdout) {
              if (redirectFile) {
                if (isAppend) {
                  fsSync.appendFileSync(redirectFile, stdout);
                } else {
                  fsSync.writeFileSync(redirectFile, stdout);
                }
              } else {
                rl.write(stdout);
              }
            }
            resolve(); // Always resolve so the shell can continue to the next prompt
        });
  });
}

async function executeMutliPipeline(rl: Interface, segments: string[][]) {
  let previousBridge: any = null;

  for (let i = 0; i < segments.length; i++) {
    const cmdArgs = segments[i];
    const cmd = cmdArgs[0];
    const isLast = i === segments.length - 1;

    const currentBridge = isLast ? null: new PassThrough();

    if (Object.values(BuiltIns).includes(cmd as BuiltIns)) {
      if (cmd === BuiltIns.ECHO) echo(rl, cmdArgs.slice(1).join(" "), null, null, false, false, currentBridge);
      else if (cmd === BuiltIns.PWD) pwd(rl, null, false, currentBridge);
      else if (cmd === BuiltIns.TYPE) await type(rl, cmdArgs[1], null, false, currentBridge);

      if (currentBridge) currentBridge.end();
      if (previousBridge) previousBridge.resume();
    }
    else {
      const file = await findCommandInPath(cmd);
      if (file) {
        const proc = spawn(file, cmdArgs.slice(1));

        if (previousBridge) previousBridge.pipe(proc.stdin);

        if (currentBridge) {
          proc.stdout.pipe(currentBridge);
        } else {
          proc.stdout.on('data', (data) => rl.write(data.toString()));
        }
        proc.stderr.on('data', (data) => rl.write(data.toString()));

        if (isLast) {
          await new Promise<void>((resolve) => proc.on('close', () => resolve()));
        }
      }
    }

    previousBridge = currentBridge;
  }
}

function repl() {
  rl.question("$ ", async answer => {
    // Record the command in history
    if (answer.trim()) {
      commandHistory.push(answer);
    }
    const parsed = parseCommand(answer);

    if (parsed.includes("|")) {
      const segments: string[][] = [];
      let currentSegment: string[] = [];

      for (const word of parsed) {
        if (word === "|") {
          segments.push(currentSegment);
          currentSegment = [];
        } else {
          currentSegment.push(word);
        }
      }
      segments.push(currentSegment);
      // Call our new pipline function (we will build this in step 3)
      await executeMutliPipeline(rl, segments);

      repl();
      return;
    }
    if  (parsed.length === 0) { repl(); return; }

    // --- clean REDIRECTION LOGIC ---
    let redirectFile: string | null = null;
    let redirectErrorFile: string | null = null;
    let isAppend: boolean = false;
    let isErrorAppend: boolean = false;

    // 1. Check for APPEND stdout (>> or 1>>)
    let appendIndex = parsed.indexOf(">>");
    if (appendIndex === -1) appendIndex = parsed.indexOf("1>>");

    if (appendIndex !== -1) {
      redirectFile = parsed[appendIndex + 1];
      isAppend = true;
      parsed.splice(appendIndex, 2);
    } else {
      // Normal stdout (> or 1>)
      let outIndex = parsed.indexOf(">");
      if (outIndex === -1) outIndex = parsed.indexOf("1>");
      if (outIndex !== -1) {
        redirectFile = parsed[outIndex + 1];
        parsed.splice(outIndex, 2);
      }
    }

    // 2. Check for stderr (2> or 2>>)
    let errIndex = parsed.indexOf("2>>");
    if (errIndex !== -1) {
      redirectErrorFile = parsed[errIndex + 1];
      isErrorAppend = true;
      parsed.splice(errIndex, 2);
    } else {
      errIndex = parsed.indexOf("2>");
      if (errIndex !== -1) {
        redirectErrorFile = parsed[errIndex + 1];
        parsed.splice(errIndex, 2);
      }
    }
    // -------------------------------
    const command = parsed[0];
    const args = parsed.slice(1).join(" "); // For echo
    const argsArray = parsed.slice(1); // For other commands

    if (command) {
      // FORCE sync with readline's internal history using the terminal prompt trick
      const internalRl = rl as any;
      if (internalRl.history) {
        // Readline automatically adds lines to history when they are submitted.
        // If it added a corrupted version (missing the command), we fix it here.
        if (internalRl.history[0] === answer) {
           // It's already perfect, do nothing
        } else {
           // It's wrong (or missing), so we make sure the first item is the full answer
           internalRl.history[0] = answer;
        }
      }

      switch(command) {
        case BuiltIns.EXIT:
          exit(rl);
          return;
        case BuiltIns.ECHO:
          // Adding redirectFile here
          echo(rl, args, redirectFile, redirectErrorFile, isAppend, isErrorAppend); // Pass both!
          break;
        case BuiltIns.TYPE:
          await type(rl, args, redirectFile, isAppend);
          break;
        case BuiltIns.PWD:
          pwd(rl, redirectFile, isAppend);
          break;
        case BuiltIns.CD:
          cd(rl, args);
          break;
          case BuiltIns.HISTORY:
            const limit = parsed[1] ? parseInt(parsed[1]) : null;
            history(rl, redirectFile, isAppend, limit);
            break;
          default:
            await executeCommand(rl, command, argsArray, redirectFile, redirectErrorFile, isAppend, isErrorAppend);
      }
    }

      repl();
  });
}

repl();