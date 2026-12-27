import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Server } = require("colyseus");
const { WebSocketTransport } = require("@colyseus/ws-transport");

const port = Number(process.env.PORT ?? 2567);

const httpServer = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "echo-heist-server" }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Echo Heist Server Running");
});

const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

httpServer.listen(port, () => {
  console.log(`Echo Heist server listening on http://localhost:${port}`);
});
