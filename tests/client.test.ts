import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AnythingLLMApiError, AnythingLLMClient } from "../src/client.js";
import { loadConfig } from "../src/config.js";
import {
  SecurityValidationError,
  WorkspaceAccessDeniedError,
} from "../src/security.js";

interface RecordedRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

const TEST_API_KEY = "allm_secret_key_for_mock_tests_987654";

describe("AnythingLLMClient (mock HTTP server)", () => {
  let server: http.Server;
  let baseUrl: string;
  let requests: RecordedRequest[] = [];
  let customHandler:
    | ((
        req: http.IncomingMessage,
        res: http.ServerResponse,
        parsedBody: unknown,
      ) => boolean)
    | null = null;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        let parsedBody: unknown = undefined;
        if (rawBody.length > 0) {
          try {
            parsedBody = JSON.parse(rawBody);
          } catch {
            parsedBody = rawBody;
          }
        }

        requests.push({
          method: req.method ?? "",
          url: req.url ?? "",
          authorization: req.headers.authorization,
          body: parsedBody,
        });

        if (customHandler && customHandler(req, res, parsedBody)) {
          return;
        }

        if (req.headers.authorization !== `Bearer ${TEST_API_KEY}`) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "No valid api key found." }));
          return;
        }

        const url = new URL(req.url ?? "/", "http://127.0.0.1");

        if (req.method === "GET" && url.pathname === "/api/v1/workspaces") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              workspaces: [
                { id: 1, name: "Architecture", slug: "architecture", threads: [] },
                { id: 2, name: "HR Private", slug: "hr-private", threads: [] },
                { id: 3, name: "Runbooks", slug: "runbooks", threads: [] },
              ],
            }),
          );
          return;
        }

        if (
          req.method === "GET" &&
          url.pathname === "/api/v1/workspace/architecture"
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              workspace: [
                {
                  id: 1,
                  name: "Architecture",
                  slug: "architecture",
                  documents: [{ id: 10, docpath: "custom-documents/arch.md" }],
                  threads: [{ slug: "default", user_id: null }],
                },
              ],
            }),
          );
          return;
        }

        if (
          req.method === "GET" &&
          url.pathname === "/api/v1/workspace/missing-slug"
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ workspace: [] }));
          return;
        }

        if (
          req.method === "POST" &&
          url.pathname === "/api/v1/workspace/architecture/chat"
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: "chat-uuid-1",
              type: "textResponse",
              textResponse: "Services communicate over gRPC.",
              sources: [{ title: "arch.md", chunk: "gRPC internal bus" }],
              close: true,
              error: null,
            }),
          );
          return;
        }

        if (
          req.method === "POST" &&
          url.pathname === "/api/v1/workspace/architecture/vector-search"
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              results: [
                {
                  id: "chunk-1",
                  text: "Service mesh details",
                  metadata: { title: "arch.md", wordCount: 3 },
                  distance: 0.18,
                  score: 0.82,
                },
              ],
            }),
          );
          return;
        }

        if (
          req.method === "POST" &&
          url.pathname === "/api/v1/workspace/empty-vectors/vector-search"
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              results: [],
              message: "No embeddings found for this workspace.",
            }),
          );
          return;
        }

        if (req.method === "GET" && url.pathname === "/api/v1/documents") {
          const folder = url.searchParams.get("folder");
          if (folder) {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                code: 200,
                folder,
                offset: Number(url.searchParams.get("offset") ?? 0),
                limit: url.searchParams.get("limit") ?? "10",
                documents: [{ name: "arch.md.json", title: "arch.md" }],
              }),
            );
            return;
          }

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              localFiles: {
                name: "documents",
                type: "folder",
                items: [{ name: "arch.md.json", type: "file", title: "arch.md" }],
              },
            }),
          );
          return;
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Not found" }));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    requests = [];
    customHandler = null;
  });

  function makeClient(allowedWorkspaces?: string, apiKey = TEST_API_KEY) {
    const env: NodeJS.ProcessEnv = {
      ANYTHINGLLM_BASE_URL: baseUrl,
      ANYTHINGLLM_API_KEY: apiKey,
    };
    if (allowedWorkspaces !== undefined) {
      env.ANYTHINGLLM_ALLOWED_WORKSPACES = allowedWorkspaces;
    }
    return new AnythingLLMClient(loadConfig(env));
  }

  it("lists all workspaces with Authorization Bearer header when unrestricted", async () => {
    const client = makeClient();
    const result = await client.listWorkspaces();

    expect(result.aclRestricted).toBe(false);
    expect(result.workspaces.map((w) => w.slug)).toEqual([
      "architecture",
      "hr-private",
      "runbooks",
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.authorization).toBe(`Bearer ${TEST_API_KEY}`);
  });

  it("filters listWorkspaces when ANYTHINGLLM_ALLOWED_WORKSPACES is configured", async () => {
    const client = makeClient("architecture,runbooks");
    const result = await client.listWorkspaces();

    expect(result.aclRestricted).toBe(true);
    expect(result.workspaces.map((w) => w.slug)).toEqual([
      "architecture",
      "runbooks",
    ]);
  });

  it("normalizes getWorkspace array response from Workspace._findMany", async () => {
    const client = makeClient();
    const found = await client.getWorkspace("architecture");
    expect(found.found).toBe(true);
    expect(found.workspace?.name).toBe("Architecture");

    const missing = await client.getWorkspace("missing-slug");
    expect(missing.found).toBe(false);
    expect(missing.workspace).toBeNull();
  });

  it("sends chatWorkspace payload with mode, sessionId, and reset", async () => {
    const client = makeClient("architecture");
    const result = await client.chatWorkspace({
      slug: "architecture",
      message: "How do services talk?",
      mode: "query",
      sessionId: "claude-code-42",
      reset: false,
    });

    expect(result.textResponse).toBe("Services communicate over gRPC.");
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe("/api/v1/workspace/architecture/chat");
    expect(requests[0]?.body).toEqual({
      message: "How do services talk?",
      mode: "query",
      sessionId: "claude-code-42",
      reset: false,
    });
  });

  it("runs vectorSearchWorkspace with topN and scoreThreshold and handles empty embeddings", async () => {
    const client = makeClient();
    const res = await client.vectorSearchWorkspace({
      slug: "architecture",
      query: "service mesh",
      topN: 6,
      scoreThreshold: 0.65,
    });

    expect(res.results).toHaveLength(1);
    expect(res.results[0]?.score).toBe(0.82);
    expect(requests[0]?.body).toEqual({
      query: "service mesh",
      topN: 6,
      scoreThreshold: 0.65,
    });

    const emptyRes = await client.vectorSearchWorkspace({
      slug: "empty-vectors",
      query: "anything",
    });
    expect(emptyRes.results).toEqual([]);
    expect(emptyRes.message).toBe("No embeddings found for this workspace.");
  });

  it("lists documents both as full tree and with folder pagination query params", async () => {
    const client = makeClient();
    const tree = await client.listDocuments();
    expect(tree).toHaveProperty("localFiles");
    expect(requests[0]?.url).toBe("/api/v1/documents");

    const folderRes = await client.listDocuments({
      folder: "custom-documents",
      offset: 10,
      limit: "all",
    });
    expect(folderRes).toMatchObject({
      folder: "custom-documents",
      offset: 10,
      limit: "all",
    });
    expect(requests[1]?.url).toBe(
      "/api/v1/documents?folder=custom-documents&offset=10&limit=all",
    );
  });

  it("blocks unauthorized workspace slugs BEFORE making any network call", async () => {
    const client = makeClient("architecture");

    await expect(client.getWorkspace("hr-private")).rejects.toThrow(
      WorkspaceAccessDeniedError,
    );
    await expect(
      client.chatWorkspace({ slug: "hr-private", message: "leak" }),
    ).rejects.toThrow(WorkspaceAccessDeniedError);
    await expect(
      client.vectorSearchWorkspace({ slug: "hr-private", query: "salary" }),
    ).rejects.toThrow(WorkspaceAccessDeniedError);

    expect(requests).toHaveLength(0);
  });

  it("rejects slug and folder path-traversal BEFORE making any network call", async () => {
    const client = makeClient();

    await expect(client.getWorkspace("../admin")).rejects.toThrow(
      SecurityValidationError,
    );
    await expect(
      client.chatWorkspace({ slug: "foo/bar", message: "hi" }),
    ).rejects.toThrow(SecurityValidationError);
    await expect(
      client.listDocuments({ folder: "../secrets" }),
    ).rejects.toThrow(SecurityValidationError);

    expect(requests).toHaveLength(0);
  });

  it("handles HTTP 403 InvalidAPIKey and redacts echoed Bearer tokens in error bodies", async () => {
    const leakedKey = "leaked_secret_token_abc123";
    const client = makeClient(undefined, leakedKey);

    customHandler = (_req, res) => {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: `Rejected Authorization: Bearer ${leakedKey} (raw=${leakedKey})`,
        }),
      );
      return true;
    };

    try {
      await client.listWorkspaces();
      expect.unreachable("Expected AnythingLLMApiError");
    } catch (error) {
      expect(error).toBeInstanceOf(AnythingLLMApiError);
      const apiErr = error as AnythingLLMApiError;
      expect(apiErr.status).toBe(403);
      expect(apiErr.message).not.toContain(leakedKey);
      expect(apiErr.message).toContain("[REDACTED]");
    }
  });

  it("throws AnythingLLMApiError when server returns invalid JSON on HTTP 200", async () => {
    const client = makeClient();
    customHandler = (_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("<html>not json</html>");
      return true;
    };

    await expect(client.listWorkspaces()).rejects.toThrow(
      /Invalid JSON response/i,
    );
  });

  it("redacts secrets if fetch throws a network error containing the key", async () => {
    const secretKey = "fetch_error_secret_xyz";
    const failingFetch: typeof fetch = async () => {
      throw new Error(`ECONNREFUSED Authorization: Bearer ${secretKey}`);
    };
    const client = new AnythingLLMClient(
      loadConfig({
        ANYTHINGLLM_BASE_URL: baseUrl,
        ANYTHINGLLM_API_KEY: secretKey,
      }),
      failingFetch,
    );

    try {
      await client.listWorkspaces();
      expect.unreachable("Expected network error");
    } catch (error) {
      expect(error).toBeInstanceOf(AnythingLLMApiError);
      const message = (error as Error).message;
      expect(message).not.toContain(secretKey);
      expect(message).toContain("[REDACTED]");
    }
  });
});
