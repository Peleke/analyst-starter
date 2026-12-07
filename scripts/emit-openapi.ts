// Writes apps/api/openapi.json from the Zod contract. `bun run gen` then runs
// openapi-typescript on it to produce the `paths` type the HTTP router is typed against.
import { openApiDocument } from "@analyst/core";

const path = new URL("../apps/api/openapi.json", import.meta.url);
await Bun.write(path, JSON.stringify(openApiDocument(), null, 2) + "\n");
console.log("wrote apps/api/openapi.json");
