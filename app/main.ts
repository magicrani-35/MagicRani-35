import { enableCompileCache } from "module";
import { type } from "os";
import { exit } from "process";
import { createInterface } from "readline";
import { accessSync, constants } from "fs";
import { sep } from "path";
import { spawn } from "child_process";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.setPrompt("$ ");
rl.prompt();

rl.on("line", (line) => {
  const command = line.trim();
  const parts = command.split(/\s+/);
  const cmdName = parts[0];

  if (cmdName === 'exit') {
    process.exit(0);
  } else if (cmdName === 'type') {
    const typeArg = parts[1];
    if  (typeArg === undefined) {
      console.log('type: missing argument');
  }else if (typeArg === 'echo' || typeArg === 'exit' || typeArg === 'type') {
    console.log(`${typeArg} is a shell builtin`);
  } else {
    // search in PATH
    const pathDirs = process.env.PATH?.split(':') || [];
    let found = false;

    const paths = parts[0];

    for (const dir of pathDirs) {
      const fullPath = dir + sep + typeArg;
      try {
        accessSync(fullPath, constants.X_OK);
        console.log(`${typeArg} is ${fullPath}`);
        found = true;
        break;
      } catch (error) {
        // File doesn't exist or isn't executable, continue searching
      }
    }

    if (!found) {
      console.log(`${typeArg}: not found`);
    }
    }
    rl.prompt();
  } else if (cmdName === 'echo') {
    const args = parts.slice(1);
    console.log(args.join(' '));
    rl.prompt();
  } else {
    // Try to execute external program
    const pathDirs = process.env.PATH?.split(':') || [];
    let found = false;

    for (const dir of pathDirs) {
      const fullPath = dir + sep + cmdName;
      try {
        accessSync(fullPath, constants.X_OK);
        // Found executable, run it
        const child = spawn(cmdName, parts.slice(1), { stdio: 'inherit' });
        found = true;
        child.on('exit', (code) => {
          rl.prompt();
        });
        break;
      } catch(error) {
        // File doesn't exist or isn't executable, continue searching
      }
    }

    if (!found) {
      console.log(`${command}: command not found`);
      rl.prompt();
    }
  }
});