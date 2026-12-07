import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 8787);
const server = Bun.serve({ port, fetch: createApp().fetch });
console.log(`analyst API on http://localhost:${server.port}  (POST /ask)`);
