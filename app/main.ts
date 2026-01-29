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
  if (command === 'exit') {
    process.exit(0);
}
    console.log(`${command}: command not found`);
    rl.prompt();

});
