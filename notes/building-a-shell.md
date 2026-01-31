'''''### How Your Code Works as a Shell

Building a shell is a great way to understand how operating systems and programs interact. At its core, a shell is just a program that provides a user interface for access to an operating system's services.

Here is a breakdown of your code and the key concepts that make it a "shell."

#### 1. The REPL (Read-Eval-Print Loop)
The most fundamental part of any shell is the **REPL**. You have implemented this in your `repl()` function (lines 109-138).

*   **Read**: `rl.question("$ ", ...)` reads a line of input from the user.
*   **Eval**: The `switch(command)` statement evaluates what the user typed.
*   **Print**: Functions like `echo`, `pwd`, and `rl.write` print the results back to the terminal.
*   **Loop**: At the end of the `repl()` function, you call `repl()` again (line 136). This creates a recursion that keeps the program running and waiting for the next command until you explicitly `exit`.

#### 2. Standard Streams (stdin, stdout)
Your code connects to the terminal's input and output via `process.stdin` and `process.stdout` (lines 14-17).
*   **`stdin` (Standard Input)**: This is the stream of data coming *into* your program (what you type).
*   **`stdout` (Standard Output)**: This is the stream where your program sends its output (the text that appears in the terminal).

#### 3. Shell Built-ins vs. External Commands
Your shell handles two types of commands:

*   **Built-ins**: These are commands handled directly by your code because they change the state of the shell itself. Your `enum BuiltIns` (lines 6-12) defines these:
    *   `exit`: Closes the interface.
    *   `cd`: Changes the current working directory of the shell process using `process.chdir()`. An external program couldn't do this for your shell!
    *   `echo`, `pwd`, `type`: Simple logic handled internally.
*   **External Commands**: If a command isn't a built-in (the `default` case in your switch), your shell looks for an executable file on your computer to run.

#### 4. The PATH and Command Execution
When you type a command like `ls` or `grep`, your shell needs to find where that program lives. This is what your `findCommandInPath` function does.

*   **`PATH` Environment Variable**: This is a list of directories (like `/bin`, `/usr/bin`) where executable programs are stored. Your code splits this list (line 29) and searches through each directory to see if the command exists there.
*   **Execution**: Once found, you use `execFile` from the `node:child_process` module (line 95). This tells the operating system to start a **Child Process** to run that specific file, pass it your arguments, and give you back the result.

---

### Key Terminology Definitions

| Term | Definition |
| :--- | :--- |
| **Shell** | A command-line interpreter that acts as an interface between the user and the operating system kernel. |
| **Built-in** | A command that is implemented within the shell binary itself, rather than being a separate executable file. |
| **Process** | An instance of a running program. Your shell is one process, and every external command it runs starts a new "child" process. |
| **Working Directory** | The folder the shell is currently "inside." Commands like `pwd` show this, and `cd` changes it. |
| **Environment Variable** | Global variables (like `PATH`) that provide configuration information to processes. |
| **`readline`** | A Node.js module used to read input from a stream (like the terminal) one line at a time, providing a simple way to create an interactive interface. |

Your implementation is a very solid start! It correctly handles the lifecycle of a command: accepting input, parsing it into a command and arguments, identifying if it's internal or external, and then executing it.