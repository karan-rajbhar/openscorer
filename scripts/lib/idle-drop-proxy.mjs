/**
 * A phone's network in front of the app, for reproducing slow saves after
 * a quiet spell: HTTPS and HTTP/2 as in production (one connection carries
 * every request), behind a pass-through that silently drops a connection
 * left idle, the way a mobile network forgets one. Nothing is closed and
 * nothing is refused: what is sent on a dropped connection goes nowhere,
 * and the browser finds out only when it stops waiting.
 *
 *   browser -> pass-through (drops idle connections) -> HTTP/2 + TLS -> app
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Headers that belong to one hop, not to the request. */
const HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "upgrade",
  "te",
]);

/** A certificate of the run's own (the browser is told to let it through). */
function selfSigned() {
  const dir = mkdtempSync(join(tmpdir(), "openscorer-idle-drop-"));
  const key = join(dir, "key.pem");
  const cert = join(dir, "cert.pem");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "2",
      "-subj",
      "/CN=localhost",
    ],
    { stdio: "ignore" },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/** @param {net.Server | import("node:http2").Http2SecureServer} server */
const listening = (server) =>
  new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve(/** @type {net.AddressInfo} */ (server.address()).port),
    ),
  );

/**
 * @param {{ target: number, idleSeconds: number }} options the app's port,
 *   and how long a connection may be quiet before it is dropped
 * @returns {Promise<{ origin: string, dropped: () => number, touches: () => number, close: () => void }>}
 *   `touches`: requests for `/api/health` seen (what keeping the
 *   connection in use costs)
 */
export async function startIdleDropProxy({ target, idleSeconds }) {
  // HTTPS + HTTP/2, handing each request to the app.
  let touches = 0;
  const front = http2.createSecureServer(
    { ...selfSigned(), allowHTTP1: true },
    (req, res) => {
      if ((req.url ?? "").startsWith("/api/health")) touches += 1;
      const headers = Object.fromEntries(
        Object.entries(req.headers).filter(
          ([name]) => !name.startsWith(":") && !HOP.has(name),
        ),
      );
      const host = req.headers[":authority"] ?? req.headers.host;
      const upstream = http.request(
        {
          host: "127.0.0.1",
          port: target,
          method: req.method,
          path: req.url,
          headers: {
            ...headers,
            host,
            "x-forwarded-host": host,
            "x-forwarded-proto": "https",
          },
        },
        (answer) => {
          const out = Object.fromEntries(
            Object.entries(answer.headers).filter(([name]) => !HOP.has(name)),
          );
          res.writeHead(answer.statusCode ?? 502, out);
          answer.pipe(res);
        },
      );
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
    },
  );
  const frontPort = await listening(front);

  // The pass-through: bytes go both ways until the connection has been
  // quiet for `idleSeconds`; after that they are swallowed, without a word.
  let dropped = 0;
  /** @type {Set<net.Socket>} */
  const sockets = new Set();
  const nat = net.createServer((client) => {
    const server = net.connect(frontPort, "127.0.0.1");
    sockets.add(client).add(server);
    let last = Date.now();
    let dead = false;
    const watch = setInterval(() => {
      if (!dead && Date.now() - last > idleSeconds * 1000) {
        dead = true;
        dropped += 1;
      }
    }, 250);
    /** @param {net.Socket} from @param {net.Socket} to */
    const pass = (from, to) =>
      from.on("data", (chunk) => {
        if (dead) return;
        last = Date.now();
        to.write(chunk);
      });
    pass(client, server);
    pass(server, client);
    const end = () => {
      clearInterval(watch);
      sockets.delete(client);
      sockets.delete(server);
      client.destroy();
      server.destroy();
    };
    // A close reaches the other side only while the connection is alive.
    client.on("close", end);
    server.on("close", () => {
      if (!dead) end();
    });
    client.on("error", () => undefined);
    server.on("error", () => undefined);
  });
  const port = await listening(nat);

  return {
    origin: `https://localhost:${port}`,
    dropped: () => dropped,
    touches: () => touches,
    close() {
      for (const socket of sockets) socket.destroy();
      nat.close();
      front.close();
    },
  };
}
