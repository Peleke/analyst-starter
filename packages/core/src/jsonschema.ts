import * as z from "zod/v4";
import { capabilities } from "./contract.ts";

/** A JSON Schema whose root is an object (every contract schema is a z.object). */
export type ObjectJsonSchema = { type: "object"; [key: string]: unknown };

/** JSON Schema for one Zod object, without the `$schema` key. */
export function objectJsonSchema(s: z.ZodObject, io: "input" | "output"): ObjectJsonSchema {
  const { $schema: _drop, ...rest } = z.toJSONSchema(s, { io });
  return { ...rest, type: "object" };
}

/** JSON Schema for a capability's input. MCP and OpenAPI both use this exact object. */
export function inputJsonSchema(name: keyof typeof capabilities) {
  return objectJsonSchema(capabilities[name].input, "input");
}

export function outputJsonSchema(name: keyof typeof capabilities) {
  return objectJsonSchema(capabilities[name].output, "output");
}
