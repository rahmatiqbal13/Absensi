// Evaluated before ../bridge.mjs (import order in app.mjs): tells the bridge it
// is embedded (don't start by itself) and where its folder is. The installed
// .exe lives in C:\ProgramData\tapabsen-bridge next to bridge.env, the queue
// and the log.
import { basename, dirname, join } from "node:path";

const installed = basename(dirname(process.execPath)).toLowerCase() === "tapabsen-bridge";
process.env.BRIDGE_EMBEDDED = "1";
process.env.BRIDGE_DIR = installed
  ? dirname(process.execPath)
  : join(process.env.ProgramData || "C:\\ProgramData", "tapabsen-bridge");
