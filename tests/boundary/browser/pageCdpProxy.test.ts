import { createServer } from "node:http";

import { describe, expect, it } from "vitest";

import { startPageCdpProxy } from "../../../scripts/fixtures/page-cdp-proxy.mjs";

describe("page CDP proxy", () => {
  it("does not forward unknown HTTP paths to the upstream CDP endpoint", async () => {
    const upstreamRequests: string[] = [];
    const upstream = createServer((request, response) => {
      upstreamRequests.push(request.url ?? "");
      if (request.url === "/json/version") {
        response.setHeader("content-type", "application/json");
        response.end(
          JSON.stringify({
            Browser: "Test/1",
            webSocketDebuggerUrl: "ws://127.0.0.1:9222/devtools/browser/test",
          }),
        );
        return;
      }
      if (request.url === "/json/list") {
        response.setHeader("content-type", "application/json");
        response.end(
          JSON.stringify([
            {
              id: "test-page",
              type: "page",
              webSocketDebuggerUrl:
                "ws://127.0.0.1:9222/devtools/page/test-page",
            },
          ]),
        );
        return;
      }
      response.writeHead(404).end();
    });

    await new Promise<void>((resolve, reject) => {
      upstream.once("error", reject);
      upstream.listen(0, "127.0.0.1", resolve);
    });
    const address = upstream.address();
    if (address === null || typeof address === "string")
      throw new TypeError("Expected a TCP listener address");

    const proxy = await startPageCdpProxy(
      `http://127.0.0.1:${String(address.port)}`,
    );
    try {
      const allowed = await fetch(`${proxy.endpoint}/json/version`);
      expect(allowed.status).toBe(200);

      const denied = await fetch(`${proxy.endpoint}/json/user-controlled`);
      expect(denied.status).toBe(404);
      expect(upstreamRequests).toEqual(["/json/version", "/json/list"]);
    } finally {
      await proxy.close();
      await new Promise<void>((resolve, reject) =>
        upstream.close((error) =>
          error === undefined ? resolve() : reject(error),
        ),
      );
    }
  });
});
