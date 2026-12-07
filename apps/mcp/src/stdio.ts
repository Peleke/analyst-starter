import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

// The local transport: an AI app starts this process and speaks MCP on its stdin and stdout.
// serveStdio calls the factory to build the server for the connection. Log to stderr only.
serveStdio(() => createServer());
