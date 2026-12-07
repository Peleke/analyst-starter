import { capabilities, ContractError } from "./contract.ts";
import { inputJsonSchema, objectJsonSchema, outputJsonSchema } from "./jsonschema.ts";

/** OpenAPI 3.1 document: one POST path per capability, nothing else. */
export function openApiDocument() {
  const paths: Record<string, unknown> = {};
  for (const [name, cap] of Object.entries(capabilities)) {
    const key = name as keyof typeof capabilities;
    const error = {
      description: "Error",
      content: { "application/json": { schema: objectJsonSchema(ContractError, "output") } },
    };
    paths[`/${name}`] = {
      post: {
        operationId: name,
        summary: cap.description,
        requestBody: {
          required: true,
          content: { "application/json": { schema: inputJsonSchema(key) } },
        },
        responses: {
          "200": { description: "OK", content: { "application/json": { schema: outputJsonSchema(key) } } },
          "400": error,
          "403": error,
          "500": error,
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "analyst-starter", version: "0.0.0" },
    paths,
  };
}
