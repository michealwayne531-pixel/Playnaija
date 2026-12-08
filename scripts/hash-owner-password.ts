import { hashPassword, validatePassword } from "../server/auth/security";

if (!process.stdin.isTTY) {
  console.error("Run this command in an interactive terminal so the password is not echoed.");
  process.exit(1);
}

const stdin = process.stdin as NodeJS.ReadStream & { setRawMode(mode: boolean): void };
stdin.setRawMode(true);
stdin.setEncoding("utf8");

function readMasked(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let value = "";
    process.stdout.write(prompt);
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          stdin.setRawMode(false);
          stdin.pause();
          reject(new Error("Cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          process.stdout.write("\n");
          stdin.off("data", onData);
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (character >= " " && character <= "~") value += character;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  try {
    const first = await readMasked("Enter a new owner password (12–256 characters): ");
    const second = await readMasked("Confirm owner password: ");
    if (!validatePassword(first)) throw new Error("Password must be 12–256 characters.");
    if (first !== second) throw new Error("Passwords do not match.");
    const hash = await hashPassword(first);
    process.stdout.write(`\nOWNER_ADMIN_PASSWORD_HASH=${hash}\n`);
  } catch (error) {
    process.stdout.write(`\n${(error as Error).message}\n`);
    process.exitCode = 1;
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
  }
}

void main();
