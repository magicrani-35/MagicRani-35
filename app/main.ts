import { createInterface, Interface } from "readline";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import fsSync from "node:fs";

enum BuiltIns {
  EXIT = "exit",
  ECHO = "echo",
  TYPE = "type",
  PWD = "pwd",
  CD = "cd"
}

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
});

function exit(rl: Interface) {
  rl.close();
}

function echo(rl: Interface, content: string, redirectFile: string | null){
  const output = `${content}\n`;

  if (redirectFile) {
    // Write the output to the file instead of the screen
    fsSync.writeFileSync(redirectFile, output);
  } else {
    // Normal behavior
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

async function type(rl: Interface, command: string, redirectFile: string | null) {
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

function pwd(rl: Interface, redirectFile: string | null) {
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
async function executeCommand(rl: Interface, command: string, args: string[], redirectFile: string | null): Promise<void> {
  const fileCommand = await findCommandInPath(command);
  if (!fileCommand) {
    rl.write(`${command}: not found\n`);
    return;
  }

  return new Promise((resolve) => {
    execFile(fileCommand.slice(fileCommand.lastIndexOf("/") + 1), args, (error, stdout, stderr) => {
      // Even if there's an error, we don't reject. We just print the messages.
          if (stderr) {
            rl.write(`${stderr}`); // Removed the extra \n because stderr usually has one
          }

            if (stdout) {
              if (redirectFile) {
                fsSync.writeFileSync(redirectFile, stdout);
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

    // Look for either ">" or "1>"
    let redirectionIndex = parsed.indexOf(">");
    if (redirectionIndex === -1) {
      redirectionIndex = parsed.indexOf("1>");
    }

    if (redirectionIndex !== -1) {
      // The file name is the item immediately AFTER the ">"
      redirectFile = parsed[redirectionIndex + 1];

      // Remove the ">" and the "fileName" from the arguments list
      // so the command doesn't try to use them as text
      parsed.splice(redirectionIndex, 2);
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
          echo(rl, args, redirectFile);
          break;
        case BuiltIns.TYPE:
          await type(rl, args, redirectFile);
          break;
        case BuiltIns.PWD:
          pwd(rl, redirectFile);
          break;
        case BuiltIns.CD:
          cd(rl, args);
          break;
          default:
            await executeCommand(rl, command, argsArray, redirectFile);
      }
    }

      repl();
  });
}

repl();