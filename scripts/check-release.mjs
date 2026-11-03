import { readFile } from "node:fs/promises";
import { URL } from "node:url";

const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const version = manifest.dependencies["@yylee/hthomeservice"];
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(
    "Before publishing, install a published, exact @yylee/hthomeservice version with npm install --save-exact.",
  );
}
