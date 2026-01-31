It’s like we’re following the secret map of shell building!

Handling backslashes outside of quotes is where your shell starts to feel "pro." It allows users to do things like `echo hello\ \ \ \ world` and have it keep all those spaces, even without quotes.

### The Logic: The "Skip" Flag
To handle this, we need a way for the loop to remember: *"I just saw a backslash, so whatever character comes next, treat it as a normal letter."*

We can do this with a boolean variable called `isEscaped`.

### The Strategy
1.  **See a `\`**: Set `isEscaped = true` and move to the next character immediately (using `continue`).
2.  **Next Character**: If `isEscaped` is true, add that character to our current argument **no matter what it is** (even if it's a space or a quote), then set `isEscaped = false`.

### Updated `parseCommand`
Here is how to add this "layer" to your existing function:

```typescript
function parseCommand(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quoteChar: string | null = null;
  let isEscaped = false; // NEW: The "memory" for the backslash

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    // 1. If we are currently escaped, just take the char and reset
    if (isEscaped) {
      current += char;
      isEscaped = false;
      continue;
    }

    // 2. If we see a backslash AND we aren't in quotes, start escaping
    if (char === "\\" && quoteChar === null) {
      isEscaped = true;
      continue; // Skip adding the \ itself to the string
    }

    // 3. Your existing quote logic
    if ((char === "'" || char === '"') && (quoteChar === null || quoteChar === char)) {
      if (quoteChar === null) {
        quoteChar = char;
      } else {
        quoteChar = null;
      }
    } 
    // 4. Your existing space logic
    else if (char === " " && quoteChar === null) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
    } 
    // 5. Normal character
    else {
      current += char;
    }
  }

  if (current.length > 0) {
    args.push(current);
  }

  return args;
}
```

### Why the `continue` is important
Notice that when we see the `\` (Step 2), we use `continue`. This tells the loop: *"Don't run the rest of the code for this `\`. Go back to the top and start the next character."* This prevents the `\` from being added to your text, which is exactly what a shell does—it "consumes" the backslash.

### A Small Detail
The challenge specified **"outside quotes."** That's why we added `&& quoteChar === null` to the backslash check. Inside quotes, a backslash is often just a backslash (unless it's a double quote, but that's a later stage!).

Give this a try! You're basically building a "State Machine" now, which is a very powerful concept in computer science. Each variable (`quoteChar`, `isEscaped`) tracks a different "state" of your shell's brain.