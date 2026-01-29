import { enableCompileCache } from "module";
import { exit } from "process";
import { createInterface } from "readline";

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
  } else if (cmdName === 'echo') {
    const args = parts.slice(1);
    console.log(args.join(' '));
  } else {
    console.log(`${command}: command not found`);
  }
  
  rl.prompt();

});
