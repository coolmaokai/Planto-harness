// DSH-PMD-PLE WebSocket Harness Server Entrypoint.
// Listens on 0.0.0.0:$PORT and runs one isolated DSH-PMD Hard-Governance session per evaluator connection.

import path from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import { Cancelled, MAX_FRAME, Session } from "./src/protocol.mjs";
import { LlmClient } from "./src/llm-client.mjs";
import { solveTask } from "./src/orchestrator.mjs";

export function startServer(opts = {}) {
  const port = Number(opts.port ?? process.env.PORT ?? 8765);
  const host = opts.host ?? "0.0.0.0";
  const llmFactory = opts.llmFactory ?? (() => new LlmClient());
  const solveOpts = opts.solveOpts ?? {};

  const wss = new WebSocketServer({ host, port, maxPayload: MAX_FRAME });

  wss.on("connection", (ws) => {
    let session = null;

    ws.on("close", () => {
      session?.cancel("socket closed");
    });

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (session) {
        session.receive(msg);
        return;
      }
      if (msg?.type !== "task" || typeof msg.instruction !== "string") {
        ws.send(JSON.stringify({ type: "error", message: "expected a task message first" }));
        return;
      }

      session = new Session(ws, msg);
      const llm = llmFactory(session);

      solveTask(session, llm, solveOpts)
        .then((finalMessage) => {
          session.finish({ type: "done", final_message: finalMessage || session.summary });
        })
        .catch((err) => {
          if (session.finished) return;
          if (err instanceof Cancelled) {
            session.finish({
              type: "done",
              final_message: session.summary || "Stopped: the time limit was reached.",
            });
            return;
          }
          console.error("[dsh-pmd-harness] unhandled error:", err);
          const errText = `${err?.name || "Error"}: ${err?.message || String(err)}`.slice(0, 2000);
          session.log(`harness error: ${errText}`);
          if (session.summary) {
            session.finish({ type: "done", final_message: session.summary });
          } else {
            session.finish({ type: "error", message: errText });
          }
        })
        .finally(() => llm.close?.());
    });
  });

  return new Promise((resolve, reject) => {
    wss.once("listening", () => {
      const addr = wss.address();
      const boundPort = typeof addr === "object" && addr ? addr.port : port;
      if (!opts.quiet) console.log(`listening on ${boundPort}`);
      resolve({ wss, port: boundPort });
    });
    wss.once("error", reject);
  });
}

// Start directly when executed as main module (`node serve.mjs` or `node /opt/harness/src/serve.mjs`)
const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  await startServer();
}
