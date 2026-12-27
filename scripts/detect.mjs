// Runs a command for the detection-only version (Assignment 3): node scripts/detect.mjs next dev
// It sets NEXT_PUBLIC_EDITION=detect the same way on Windows, macOS and Linux.
import { spawn } from "node:child_process";

const child = spawn(process.argv.slice(2).join(" "), {
  shell: true,
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_EDITION: "detect" },
});
child.on("exit", (code) => process.exit(code ?? 1));
