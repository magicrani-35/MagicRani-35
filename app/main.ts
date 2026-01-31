import { createInterface, Interface } from "readline";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";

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

function echo(rl: Interface, content: string) {
  rl.write(`${content}\n`);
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

async function type(rl: Interface, command: string) {
  if (Object.values(BuiltIns).includes(command as BuiltIns)) {
    rl.write(`${command} is a shell builtin\n`);
    return;
  }

  const commandFile = await findCommandInPath(command);
  if (commandFile) {
    rl.write(`${command} is ${commandFile}\n`);
  } else {
    rl.write(`${command}: not found\n`);
  }
}

function pwd(rl: Interface) {
  rl.write(`${process.cwd()}\n`);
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

async function executeCommand(rl: Interface, command: string, args: string): Promise<void> {
  const fileCommand = await findCommandInPath(command);
  if (!fileCommand) {
    rl.write(`${command}: not found\n`);
    return;
  }

  return new Promise((resolve, reject) => {
    execFile(fileCommand.slice(fileCommand.lastIndexOf("/") + 1), args.split(" "), (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else if (stderr) {
        rl.write(`${stderr}\n`);
        resolve();
      } else {
        rl.write(`${stdout}`);
        resolve();
      }
    });
  });
}

function repl() {
  rl.question("$ ", async answer => {
    const command = answer.split(" ")[0];
    const args = answer.slice(command.length + 1);

    if (command) {
      switch(command) {
        case BuiltIns.EXIT:
          exit(rl);
          return;
        case BuiltIns.ECHO:
          echo(rl, args);
          break;
        case BuiltIns.TYPE:
          await type(rl, args);
          break;
        case BuiltIns.PWD:
          pwd(rl);
          break;
        case BuiltIns.CD:
          cd(rl, args);
          break;
          default:
            await executeCommand(rl, command, args);
      }
    }

      repl();
  });
}

repl();