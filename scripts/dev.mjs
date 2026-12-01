import { spawn } from "node:child_process";

function launch(name, workspace, extraEnv = {}) {
  const child = spawn(`npm run dev --workspace=${workspace}`, {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...extraEnv },
  });
  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return child;
}

console.log("Starting AI Modern Voting (BE: http://localhost:4000 | FE: http://localhost:3000)...");
const be = launch("BE", "BE");
const fe = launch("FE", "FE", { BACKEND_URL: "http://127.0.0.1:4000" });

const shutdown = () => {
  be.kill("SIGINT");
  fe.kill("SIGINT");
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
