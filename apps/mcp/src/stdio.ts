import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { devCaller } from "@analyst/core";
import { createServer } from "./server.ts";

// The local transport: an AI app starts this process and speaks MCP on its stdin and stdout.
// serveStdio calls the factory to build the server for the connection. Log to stderr only.
// stdio has no transport auth: the MCP spec has a stdio server take credentials from its
// environment. The starter runs it as the local dev caller.
serveStdio(() => createServer({ caller: devCaller }));
