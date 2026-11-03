import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL, URL } from "node:url";

// Use the HAP implementation installed by the Homebridge version under test, including its package rename.
const homebridgeEntry = import.meta.resolve("homebridge");
const requireFromHomebridge = createRequire(homebridgeEntry);
const manifest = JSON.parse(await readFile(new URL("../package.json", homebridgeEntry), "utf8"));
const packageName = manifest.dependencies["@homebridge/hap-nodejs"]
  ? "@homebridge/hap-nodejs"
  : "hap-nodejs";
const implementation = await import(pathToFileURL(requireFromHomebridge.resolve(packageName)).href);
export const hap = implementation.default ?? implementation;
