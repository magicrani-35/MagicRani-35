I spotted the bug! It was a classic "Copy-Paste Trap."

Inside your `type` function, there were a few lines left over from when you were working on the `pwd` function (lines 71-76). This is why when you typed `type pwd`, it first printed `/app` (from the accidental `pwd` code) and then printed the correct `type` info.

### The Fix: Clean up the `type` function
You need to remove those extra lines and make sure the `type` info itself is what gets redirected.

**Update your `type` function to this:**

```typescript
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

  // Handle Redirection for the actual "type" output
  if (redirectFile) {
    fsSync.writeFileSync(redirectFile, output);
  } else {
    rl.write(output);
  }
}
```

### Why this happened
When you were creating the `type` function, the logic for `process.cwd()` (getting the current folder) got mixed in at the top of the function.

### Why this version is better:
1.  **No more double-printing**: It only creates one `output` string and prints it once.
2.  **Fully Redirectable**: Now if someone types `type echo > info.txt`, the info will actually go into the file!

Give this a try—your `type` and `pwd` tests should both pass perfectly now. You're getting really good at spotting how these shell pieces fit together!