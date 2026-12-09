import fs from "fs";
import { warmCache } from "./routing.js";

const hubs = JSON.parse(fs.readFileSync("scenarios/hubs.json", "utf8"));
await warmCache(hubs);
console.log("route cache is complete");
