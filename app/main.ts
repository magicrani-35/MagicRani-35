import { createInterface, Interface } from "readline";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import fsSync from "node:fs";
import isRegExp from "type/ts-types/reg-exp/is";

enum BuiltIns {
  EXIT = "exit",
  ECHO = "echo",
  TYPE = "type",
  PWD = "pwd",
  CD = "cd"
}

let tabCount = 0;
let lastTabLine = "";

const builtins = Object.values(BuiltIns).map(cmd => `${cmd} `);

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


const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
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
      return [[`${hits[0]} `], line];
    }

    if (hits.length > 1) {
      if (line !== lastTabLine) {
        tabCount = 0;
        lastTabLine = line;
      }

      tabCount++;

      if (tabCount === 1) {
        process.stdout.write('\x07');
      } else if (tabCount >= 2) {
        process.stdout.write("\n" + hits.join("  ") + "\n");

        rl.setPrompt("$ ");
        rl.prompt();
        rl.write(line);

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

function echo(rl: Interface, content: string, redirectFile: string | null, redirectErrorFile: string | null, isAppend: Boolean, isErrorAppend: boolean){
 // if an error file is requested, ensure it exists
  if (redirectErrorFile) {
    if (!isErrorAppend) {
      fsSync.writeFileSync(redirectErrorFile, "");
    } else if (!fsSync.existsSync(redirectErrorFile)) {
      fsSync.writeFileSync(redirectErrorFile, "");
    }
  }

  // prepare the final output wit a newline
  const output = `${content}\n`;

  // The either/OR logic
  if (redirectFile) {
    //if redirecting, Ohly write to the file
    if (isAppend) {
      fsSync.appendFileSync(redirectFile, output);
    } else {
      fsSync.writeFileSync(redirectFile, output);
    }
  } else {
    // If Not redirecting, ONlY write to the terminal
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

async function type(rl: Interface, command: string, redirectFile: string | null, isAppend: Boolean) {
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

  // Handle Redirection for the actual "Type" output
  if (redirectFile) {
    fsSync.writeFileSync(redirectFile, output);
  } else {
    rl.write(output);
  }
}

function pwd(rl: Interface, redirectFile: string | null, isAppend: Boolean) {
  const output = `${process.cwd()}\n`;
  if (redirectFile) {
    fsSync.writeFileSync(redirectFile, output);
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

// change 'args: string to 'args: string[]'
async function executeCommand(rl: Interface, command: string, args: string[], redirectFile: string | null, redirectErrorFile: string | null, isAppend : Boolean, isErrorAppend: boolean): Promise<void> {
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

function repl() {
  rl.question("$ ", async answer => {
    const parsed = parseCommand(answer);
    if  (parsed.length === 0) { repl(); return; }

    // ---  New LOGIC TO FIND REDIRECTION ---
    let redirectFile: string | null = null;
    let redirectErrorFile: string | null = null; // NEW: for stream 2
    let isAppend: boolean = false; //NEW: track if we should append
    let isErrorAppend: boolean = false; // NEW: track if we should append to error stream

    // 1. Check for APPEND stdout (>> or 1>>)
    let appendIndex = parsed.indexOf(">>");
    if (appendIndex === -1) appendIndex = parsed.indexOf("1>>");

    if (appendIndex !== -1) {
      redirectFile = parsed[appendIndex + 1];
      isAppend = true; // Set the flag!
      parsed.splice(appendIndex, 2);
    } else {
      // If NOT appending, check for normal stdout (> or 1>)
      let outIndex = parsed.indexOf(">");
      if (outIndex === -1) outIndex = parsed.indexOf("1>");
      if (outIndex !== -1) {
        redirectFile = parsed[outIndex + 1];
        parsed.splice(outIndex, 2);
      }
    }

    // 2. Check for stderr (2> or 2>>)
    // (Note: usually there is also a '2>>' but we can add that later if needed!)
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

    // ------------------------------------
    const command = parsed[0];
    const args = parsed.slice(1).join(" "); // For echo
    const argsArray = parsed.slice(1); // For other commands

    if (command) {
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
          default:
            await executeCommand(rl, command, argsArray, redirectFile, redirectErrorFile, isAppend, isErrorAppend);
      }
    }

      repl();
  });
}

repl();