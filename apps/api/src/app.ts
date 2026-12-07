import { Hono } from "hono";
import { createHonoOpenApiRouter, OpenApiRouterError, OpenApiValidationError } from "openapi-ts-router/hono";
import {
  AskInput,
  internalError,
  invalidInput,
  runAsk,
  devCaller,
  stubHandler,
  type AskHandler,
  type Caller,
  type ContractError,
} from "@analyst/core";
import type { paths } from "./gen/openapi.ts";

/** Carries a contract error out of a handler; app.onError turns it into the response. */
class ContractFailure extends Error {
  constructor(readonly payload: ContractError) {
    super(payload.error.message);
  }
}

/** HTTP status for each contract error code. */
const STATUS = { invalid_input: 400, forbidden: 403, internal_error: 500 } as const satisfies Record<
  ContractError["error"]["code"],
  number
>;

/**
 * HTTP surface. Routes are typed against `paths`, which openapi-typescript
 * generates from openapi.json, which is emitted from the Zod contract.
 * The body is validated with the same Zod schema at runtime.
 *
 * The API has no sign-in yet: every request runs as `caller`, the local dev
 * caller by default.
 */
export function createApp(handler: AskHandler = stubHandler, caller: Caller = devCaller) {
  const app = new Hono();
  const router = createHonoOpenApiRouter<paths>(app);

  router.post("/ask", {
    bodySchema: AskInput,
    handler: async (c) => {
      const result = await runAsk(c.req.valid("json"), caller, handler);
      if (!result.ok) throw new ContractFailure(result.error);
      return c.json(result.output, 200);
    },
  });

  app.onError((err, c) => {
    if (err instanceof ContractFailure) {
      return c.json(err.payload, STATUS[err.payload.error.code]);
    }
    if (err instanceof OpenApiValidationError) return c.json(invalidInput(err.issues), 400);
    if (err instanceof OpenApiRouterError && err.status === 400) {
      return c.json(invalidInput([{ message: "Request body is not valid JSON." }]), 400);
    }
    return c.json(internalError("Unexpected server error."), 500);
  });

  return app;
}
