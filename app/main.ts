import { createInterface } from "readline";
import { constants } from "fs";
import { readdir, access } from "fs/promises";
import { exec } from "child_process";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
});

const KNOWN_CMDS = {
  'echo': (str: string) => console.log(str),
  'type': (cmd: string) => verifyTypeCmd(cmd),
  'invalidCmd': (cmd: string) => console.log(`${cmd}: command not found`),
  'pwd': () => console.log(process.cwd()),
}

async function verifyTypeCmd(cmd: string) {
  if (verifyIfIsBuildinFunc(cmd) || cmd === 'exit') {
    console.log(`${cmd} is a shell builtin`);
    return;
  }

  const result = await getPathOfExecutables(cmd)
  
  if (result && result.isExecutable) {
    
    console.log(`${cmd} is ${result.path} `);
   } else {

    console.log(`${cmd}: not found`,);
   }

  }

  async function getPathOfExecutables(cmd: string): Promise<{ isExecutable: boolean; path: string }> {

    const path = process.env.PATH;
    if(path) {
      const paths = path.split(':');
      for (let i = 0; i < paths.length; i++) {
        const filePath = `${paths[i]}/${cmd}`
        const hasFile = await isExecutable(filePath);

        if (hasFile) {
          return {
            isExecutable: true,
            path: filePath 
          }
        }

      }
      return {
        isExecutable: false,
        path: ''
      }
    }
  }

  function verifyIfIsBuildinFunc(cmd: string) {
    return KNOWN_CMDS[cmd];
   }

   function question(prompt: string): Promise<string> {
    return new Promise((resolve) => {
      rl.question(prompt, (answer) => {
        resolve(answer);
      });
    });
   }

   async function isExecutable(pathFile: string): Promise<boolean> {
    try {
      await access(pathFile, constants.X_OK)
      return true
    } catch (err) {
      return false
    }
   }

   async function stepRun() {
    while (true) {
      const answer = await question("$ ");
      const [command, ...input] = answer.split(' ');
      const inputString = input.join(' ');

      if (command === 'exit') {
        rl.close();
        return;
      }

      const ansFunction = KNOWN_CMDS[command];
      if (!ansFunction) {
        const { err, stderr, stdout } = await execPromise(command + ' ' + inputString);
        if (err) {
          console.log(`${command}: command not found`);
      } else {
          console.log(stdout.trimEnd());
        }
      } else {
        await ansFunction(inputString);
      }
    }
  }
    function execPromise(cmd: string): Promise<{ err: Error | null; stdout: string; stderr: string }> {
      return new Promise((resolve) => {
        exec(cmd, (err, stdout, stderr) => {
          resolve({ err, stdout, stderr });
        })
      });
    }

    async function main() {
      await stepRun();
    }

    main();
