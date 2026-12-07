// HTTP surface: Hono's registered routes and the committed openapi.json must
// both name exactly one POST per contract capability, and the request body
// schema must be the JSON Schema emitted from the contract.
import { expect, test } from "bun:test";
import { canonicalJson, inputJsonSchema } from "@analyst/core";
import { createApp } from "@analyst/api";
import openapi from "../../apps/api/openapi.json" with { type: "json" };
import { contract, drift, none } from "./drift.ts";

test("HTTP: registered routes", () => {
  const routes = createApp().routes.map((r) => `${r.method} ${r.path}`);
  expect(drift(routes, contract.map((n) => `POST /${n}`))).toEqual(none);
});

test("OpenAPI: paths and operations", () => {
  const ops = Object.entries(openapi.paths).flatMap(([path, item]) =>
    Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
  );
  expect(drift(ops, contract.map((n) => `POST /${n}`))).toEqual(none);
  const body = openapi.paths["/ask"].post.requestBody.content["application/json"].schema;
  expect(canonicalJson(body)).toBe(canonicalJson(inputJsonSchema("ask")));
});
