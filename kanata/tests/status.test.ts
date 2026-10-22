import { createServer, type Server, type Socket } from "node:net";
import { spawn } from "node:child_process";
import { describe, expect, it, afterEach } from "vitest";

import {
  parseAddress,
  parseStatusArgs,
  queryCurrentLayerName,
  queryLayerNames,
  REQUEST_LAYER_NAMES,
  type LayerQueryFailure,
} from "../tools/status.ts";

const TOOL = new URL("../tools/status.ts", import.meta.url).pathname;

const OPENERS: string[] = [
  '{"LayerChange":{"new":"pages"}}\n', // unsolicited connect-time announcement
  '{"status":"Ok"}\n',
  '{"MessagePush":{"message":"hello"}}\n',
  '{"HoldActivated":{"key":"caps"}}\n',
  '{"TapActivated":{"key":"a"}}\n',
  '{"ConfigFileReload":{"new":"/etc/kanata/config.kbd"}}\n',
];

interface FakeServer {
  port: number;
  close(): Promise<void>;
}

const running: FakeServer[] = [];

function startServer(handler: (socket: Socket) => void): Promise<FakeServer> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<Socket>();
    const server: Server = createServer((socket) => {
      sockets.add(socket);
      // Clients of this suite destroy their side abruptly; swallow the
      // server-side errors that races can produce.
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      handler(socket);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("no port"));
        return;
      }
      const fake: FakeServer = {
        port: address.port,
        // destroy tracked sockets first: a peer that vanished without a
        // graceful FIN would otherwise keep server.close() pending forever.
        close: (): Promise<void> =>
          new Promise((resolveClose) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => resolveClose());
          }),
      };
      running.push(fake);
      resolve(fake);
    });
  });
}

afterEach(async () => {
  while (running.length > 0) {
    const server = running.pop();
    if (server !== undefined) await server.close();
  }
});

function failureOf(result: { available: boolean }): LayerQueryFailure | null {
  if (result.available) return null;
  return result as LayerQueryFailure;
}

describe("parseAddress", () => {
  it("accepts host:port forms", () => {
    expect(parseAddress("127.0.0.1:10000")).toEqual({ host: "127.0.0.1", port: 10000 });
    expect(parseAddress("localhost:8080")).toEqual({ host: "localhost", port: 8080 });
    expect(parseAddress("[::1]:10000")).toEqual({ host: "::1", port: 10000 });
  });

  it("rejects malformed addresses", () => {
    expect(parseAddress("localhost")).toBeNull();
    expect(parseAddress(":8080")).toBeNull();
    expect(parseAddress("host:0")).toBeNull();
    expect(parseAddress("host:65536")).toBeNull();
    expect(parseAddress("host:abc")).toBeNull();
    expect(parseAddress("[::1")).toBeNull();
    expect(parseAddress("")).toBeNull();
  });
});

describe("parseStatusArgs", () => {
  it("requires an explicit address", () => {
    const result = parseStatusArgs([]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("--address");
  });

  it("parses flags and applies the bounded timeout default", () => {
    const result = parseStatusArgs(["--address", "127.0.0.1:1", "--json", "--timeout-ms", "500"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.address).toBe("127.0.0.1:1");
      expect(result.value.timeoutMs).toBe(500);
      expect(result.value.json).toBe(true);
      expect(result.value.list).toBe(false);
    }
  });

  it("parses --list as the alternate mode", () => {
    const result = parseStatusArgs(["--address", "127.0.0.1:1", "--list"]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.list).toBe(true);
  });

  it("rejects out-of-bounds timeouts and unknown flags", () => {
    expect(parseStatusArgs(["-a", "h:1", "-t", "0"]).ok).toBe(false);
    expect(parseStatusArgs(["-a", "h:1", "-t", "999999"]).ok).toBe(false);
    expect(parseStatusArgs(["-a", "h:1", "--wat"]).ok).toBe(false);
  });
});

describe("queryCurrentLayerName against fake servers", () => {
  it("resolves the layer while filtering unsolicited traffic", async () => {
    const server = await startServer((socket) => {
      socket.write(OPENERS[0]);
      socket.on("data", (chunk: Buffer) => {
        expect(chunk.toString("utf8")).toContain("RequestCurrentLayerName");
        socket.write(OPENERS[1]);
        socket.write(OPENERS[2]);
        socket.write('{"CurrentLayerName":{"name":"alt-hl"}}\n');
        socket.write('{"LayerChange":{"new":"transient"}}\n'); // after the answer: ignored
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    expect(result).toEqual({ available: true, layer: "alt-hl" });
  });

  it("reassembles fragmented responses", async () => {
    const server = await startServer((socket) => {
      socket.write(OPENERS[0]);
      socket.on("data", () => {
        const full = '{"CurrentLayerName":{"name":"win-hl"}}\n';
        const parts = [full.slice(0, 7), full.slice(7, 21), full.slice(21)];
        for (const part of parts) socket.write(part);
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    expect(result).toEqual({ available: true, layer: "win-hl" });
  });

  it("times out when the server never answers", async () => {
    const server = await startServer(() => {
      // accept, send nothing
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 150 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("timeout");
    expect(failure?.message).toContain("150");
  });

  it("reports refused connections as unavailable", async () => {
    const server = await startServer(() => {});
    const port = server.port;
    await server.close();
    const result = await queryCurrentLayerName(`127.0.0.1:${port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("refused");
  });

  it("surfaces daemon Error messages", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.write('{"Error":{"msg":"boom"}}\n');
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("error");
    expect(failure?.message).toContain("boom");
  });

  it("surfaces status:Error acks", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.write('{"status":"Error","msg":"nope"}\n');
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("error");
    expect(failure?.message).toContain("nope");
  });

  it("fails on early close before a response", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.destroy();
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("closed");
  });

  it("fails on non-JSON responses", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.write("not json at all\n");
      });
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("protocol");
    expect(failure?.message).toContain("non-JSON");
  });

  it("fails when unsolicited traffic exceeds the read budget", async () => {
    const server = await startServer((socket) => {
      socket.write('{"LayerChange":{"new":"pages"}}\n');
      // One burst well past the 1 KiB budget; no timers, no write races.
      const filler = "x".repeat(4096);
      socket.write(`{"MessagePush":{"message":"${filler}"}}\n`);
    });
    const result = await queryCurrentLayerName(`127.0.0.1:${server.port}`, {
      timeoutMs: 2000,
      maxBufferBytes: 1024,
    });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("protocol");
    expect(failure?.message).toContain("read budget");
  });

  it("rejects malformed addresses instead of connecting", async () => {
    await expect(queryCurrentLayerName("nope")).rejects.toThrow(TypeError);
  });
});

describe("queryLayerNames against fake servers", () => {
  it("resolves known layers while filtering unsolicited traffic (incl. LayerChange)", async () => {
    const server = await startServer((socket) => {
      // The connect-time LayerChange announcement must NOT count as the
      // list reply, nor may a stray CurrentLayerName reply.
      socket.write('{"LayerChange":{"new":"pages"}}\n');
      socket.on("data", (chunk: Buffer) => {
        expect(chunk.toString("utf8")).toContain(REQUEST_LAYER_NAMES);
        socket.write('{"MessagePush":{"message":"hi"}}\n');
        socket.write('{"status":"Ok"}\n');
        socket.write('{"CurrentLayerName":{"name":"pages"}}\n');
        socket.write('{"LayerNames":{"names":["pages","alt-hl","win-hl"]}}\n');
      });
    });
    const result = await queryLayerNames(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    expect(result).toEqual({ available: true, layers: ["pages", "alt-hl", "win-hl"] });
  });

  it("reassembles a fragmented LayerNames response", async () => {
    const server = await startServer((socket) => {
      socket.write('{"LayerChange":{"new":"base"}}\n');
      socket.on("data", () => {
        const full = '{"LayerNames":{"names":["base","nav"]}}\n';
        const parts = [full.slice(0, 9), full.slice(9, 24), full.slice(24)];
        for (const part of parts) socket.write(part);
      });
    });
    const result = await queryLayerNames(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    expect(result).toEqual({ available: true, layers: ["base", "nav"] });
  });

  it("surfaces daemon Error messages", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.write('{"Error":{"msg":"cannot list"}}\n');
      });
    });
    const result = await queryLayerNames(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("error");
    expect(failure?.message).toContain("cannot list");
  });

  it("rejects malformed names payloads as protocol errors", async () => {
    const badPayloads: string[] = [
      '{"LayerNames":{"names":"pages"}}', // names not an array
      '{"LayerNames":{"names":["pages",7]}}', // non-string entry
      '{"LayerNames":{}}', // names missing entirely
      '{"LayerNames":{"names":null}}', // names null
    ];
    for (const payload of badPayloads) {
      const server = await startServer((socket) => {
        socket.on("data", () => {
          socket.write(`${payload}\n`);
        });
      });
      const result = await queryLayerNames(`127.0.0.1:${server.port}`, { timeoutMs: 1000 });
      const failure = failureOf(result);
      expect(failure?.kind, payload).toBe("protocol");
      expect(failure?.message, payload).toContain("malformed LayerNames");
      await server.close();
    }
  });

  it("does not accept a foreign reply: waits and times out", async () => {
    const server = await startServer((socket) => {
      socket.on("data", () => {
        socket.write('{"CurrentLayerName":{"name":"pages"}}\n');
      });
    });
    const result = await queryLayerNames(`127.0.0.1:${server.port}`, { timeoutMs: 150 });
    const failure = failureOf(result);
    expect(failure?.kind).toBe("timeout");
  });

  it("reports refused endpoints unavailable", async () => {
    const server = await startServer(() => {});
    const port = server.port;
    await server.close();
    const result = await queryLayerNames(`127.0.0.1:${port}`, { timeoutMs: 1000 });
    expect(failureOf(result)?.kind).toBe("refused");
  });
});

describe("status CLI end to end", () => {
  function runTool(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [TOOL, ...args], { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
      child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
      child.on("error", reject);
      child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
    });
  }

  it("prints the layer and exits 0 against a live fake", async () => {
    const server = await startServer((socket) => {
      socket.write('{"LayerChange":{"new":"pages"}}\n');
      socket.on("data", () => {
        socket.write('{"CurrentLayerName":{"name":"pages"}}\n');
      });
    });
    const result = await runTool(["--address", `127.0.0.1:${server.port}`, "--json"]);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as { available: boolean; layer?: string };
    expect(parsed).toEqual({ available: true, layer: "pages" });
  }, 10_000);

  it("reports refused endpoints unavailable with exit 2", async () => {
    const server = await startServer(() => {});
    const port = server.port;
    await server.close();
    const result = await runTool(["--address", `127.0.0.1:${port}`, "--json"]);
    expect(result.code).toBe(2);
    const parsed = JSON.parse(result.stdout) as { available: boolean; kind?: string };
    expect(parsed.available).toBe(false);
    expect(parsed.kind).toBe("refused");
  }, 10_000);

  it("prints known layers with --list and exits 0 against a live fake", async () => {
    const server = await startServer((socket) => {
      socket.write('{"LayerChange":{"new":"pages"}}\n');
      socket.on("data", (chunk: Buffer) => {
        expect(chunk.toString("utf8")).toContain("RequestLayerNames");
        socket.write('{"LayerNames":{"names":["pages","alt-hl","win-hl"]}}\n');
      });
    });
    const result = await runTool(["--address", `127.0.0.1:${server.port}`, "--list", "--json"]);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as { available: boolean; layers?: string[] };
    expect(parsed).toEqual({ available: true, layers: ["pages", "alt-hl", "win-hl"] });
  }, 10_000);

  it("--help self-documents and exits 0", async () => {
    const result = await runTool(["--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("RequestCurrentLayerName");
    expect(result.stdout).toContain("Exit codes");
  }, 10_000);
});
