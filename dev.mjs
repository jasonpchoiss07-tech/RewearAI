import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.join(rootDir, "backend");
const frontendDir = path.join(rootDir, "frontend");
const isWin = process.platform === "win32";

const venvUvicorn = isWin
  ? path.join(backendDir, ".venv", "Scripts", "uvicorn.exe")
  : path.join(backendDir, ".venv", "bin", "uvicorn");

const backendCmd = existsSync(venvUvicorn) ? venvUvicorn : "uvicorn";
const backendArgs = ["app.main:app", "--reload", "--port", "8000"];

const frontendCmd = isWin ? "cmd.exe" : "npm";
const frontendArgs = isWin ? ["/c", "npm", "run", "dev"] : ["run", "dev"];

function prefixStream(stream, label, target) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      target.write(`[${label}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buffer) target.write(`[${label}] ${buffer}\n`);
  });
}

console.log("Starting ReWear AI (Frontend + Backend unified at http://localhost:5175)...");
console.log("API & docs are proxied automatically at http://localhost:5175/api and http://localhost:5175/docs");
console.log("Press Ctrl+C to stop.\n");

const backend = spawn(backendCmd, backendArgs, {
  cwd: backendDir,
  stdio: ["ignore", "pipe", "pipe"],
  shell: false,
});

const frontend = spawn(frontendCmd, frontendArgs, {
  cwd: frontendDir,
  stdio: ["ignore", "pipe", "pipe"],
  shell: false,
});

prefixStream(backend.stdout, "backend", process.stdout);
prefixStream(backend.stderr, "backend", process.stderr);
prefixStream(frontend.stdout, "frontend", process.stdout);
prefixStream(frontend.stderr, "frontend", process.stderr);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\nStopping backend and frontend...");
  for (const child of [backend, frontend]) {
    if (child.pid && !child.killed) {
      if (isWin) {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } else {
        child.kill("SIGTERM");
      }
    }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

backend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[backend] exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});

frontend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[frontend] exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});
