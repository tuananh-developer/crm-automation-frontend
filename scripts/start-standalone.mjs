import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, cp, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const projectRoot = process.cwd();
const standaloneDirectory = resolve(projectRoot, ".next/standalone");
const serverPath = resolve(standaloneDirectory, "server.js");
const staticSource = resolve(projectRoot, ".next/static");
const staticDestination = resolve(standaloneDirectory, ".next/static");

async function ensureReadable(path, description) {
  try {
    await access(path, constants.R_OK);
  } catch {
    console.error(
      `[frontend:start] ${description} was not found. Run "pnpm build" before "pnpm start".`,
    );
    process.exit(1);
  }
}

async function copyOptionalPublicDirectory() {
  const publicSource = resolve(projectRoot, "public");
  const publicDestination = resolve(standaloneDirectory, "public");

  try {
    await access(publicSource, constants.R_OK);
    await cp(publicSource, publicDestination, {
      recursive: true,
      force: true,
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  }
}

await ensureReadable(serverPath, "Standalone server");
await ensureReadable(staticSource, "Next.js static assets");

await mkdir(dirname(staticDestination), { recursive: true });
await cp(staticSource, staticDestination, {
  recursive: true,
  force: true,
});
await copyOptionalPublicDirectory();

const port = process.env.PORT?.trim() || "3001";
const hostname = process.env.HOSTNAME?.trim() || "0.0.0.0";

console.info(`[frontend:start] Starting standalone server at http://${hostname}:${port}`);

const server = spawn(process.execPath, ["server.js"], {
  cwd: standaloneDirectory,
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: port,
    HOSTNAME: hostname,
  },
  stdio: "inherit",
});

function forwardSignal(signal) {
  if (server.exitCode === null && server.signalCode === null) {
    server.kill(signal);
  }
}

process.on("SIGINT", () => forwardSignal("SIGINT"));
process.on("SIGTERM", () => forwardSignal("SIGTERM"));

server.once("error", (error) => {
  console.error("[frontend:start] Could not launch standalone server:", error);
  process.exitCode = 1;
});

server.once("exit", (code, signal) => {
  process.exitCode = signal ? (signal === "SIGINT" ? 0 : 1) : (code ?? 1);
});
