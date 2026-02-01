Welcome to the next chapter! You've officially graduated from "parsing text" to **"managing data."**

Redirection (`>`) is one of the most powerful features of a shell. It allows you to take the output of any command and "redirect" it into a file instead of your screen.

### The "Shell Secret" of Redirection
Here is the most important thing to understand: **The command itself (like `echo` or `ls`) has no idea that redirection is happening.**

When you type `echo hello > output.txt`:
1.  The shell sees the `>`.
2.  The shell removes `>` and `output.txt` from the list of arguments.
3.  The shell opens `output.txt`.
4.  The shell runs `echo hello` and tells it: *"Hey, instead of printing to the screen, send everything to this file."*

### Step 1: Detect Redirection in your REPL
Before you call your functions, you need to check if the `>` operator exists in your `parsed` array.

In your `rl.question` block:
```typescript
rl.question("$ ", async answer => {
  const parsed = parseCommand(answer);
  if (parsed.length === 0) { repl(); return; }

  // --- NEW LOGIC TO FIND REDIRECTION ---
  let redirectFile: string | null = null;
  const redirectionIndex = parsed.indexOf(">");

  if (redirectionIndex !== -1) {
    // The file name is the item immediately AFTER the ">"
    redirectFile = parsed[redirectionIndex + 1];
    
    // Remove the ">" and the "filename" from the arguments list
    // so the command doesn't try to use them as text
    parsed.splice(redirectionIndex, 2);
  }
  // -------------------------------------

  const command = parsed[0];
  const argsArray = parsed.slice(1);
  // ...
```

### Step 2: Handle Redirection in your Functions
Now you need to pass `redirectFile` to your functions. Let's look at `echo` as an example.

Currently, your `echo` prints to the screen using `rl.write`. You should update it to check if there is a `redirectFile`:

```typescript
import fsSync from "node:fs"; // You might need the sync version for simple writes

function echo(rl: Interface, content: string, redirectFile: string | null) {
  const output = `${content}\n`;
  
  if (redirectFile) {
    // Write the output to the file instead of the screen
    fsSync.writeFileSync(redirectFile, output);
  } else {
    // Normal behavior
    rl.write(output);
  }
}
```

### Step 3: Handle Redirection for External Commands
For `executeCommand`, it's a bit different because we use `execFile`. `execFile` gives us the `stdout` as a string in its callback.

```typescript
async function executeCommand(rl: Interface, command: string, args: string[], redirectFile: string | null): Promise<void> {
  // ... find command logic ...

  return new Promise((resolve, reject) => {
    execFile(..., args, (error, stdout, stderr) => {
      if (error) {
        // ...
      } else {
        if (redirectFile) {
          fsSync.writeFileSync(redirectFile, stdout);
        } else {
          rl.write(stdout);
        }
        resolve();
      }
    });
  });
}
```

### Why we use `splice`
In Step 1, we use `parsed.splice(redirectionIndex, 2)`. This is very important! If the user types `echo hello > file.txt world`, your shell should treat the arguments as `['echo', 'hello', 'world']` and the redirection as `file.txt`. `splice` removes the "noise" so the command only gets the data it needs.

### Summary of changes:
1.  **REPL**: Look for `>` and the file name, then remove them from the array.
2.  **Built-ins**: Update `echo`, `pwd`, etc., to accept the `redirectFile` and write to it if it exists.
3.  **External**: Update `executeCommand` to write `stdout` to the file if it exists.

This is a big change, so take it one function at a time! Start with `echo` and see if you can get a simple `echo hello > file.txt` to create a file on your computer.