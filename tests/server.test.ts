import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { AnythingLLMClient } from "../src/client.js";
import { loadConfig } from "../src/config.js";
import {
  ANYTHINGLLM_TOOL_SCHEMAS,
  createAnythingLLMServer,
  PACKAGE_VERSION,
  SERVER_VERSION,
} from "../src/index.js";

const SECRET_KEY = "mcp_test_secret_token_555";

function createMockFetch(
  responder: (
    url: string,
    init?: RequestInit,
  ) => { status: number; body: unknown },
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const record: { url: string; init?: RequestInit } = { url };
    if (init !== undefined) {
      record.init = init;
    }
    calls.push(record);
    const { status, body } = responder(url, init);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { calls, fetchImpl };
}

describe("MCP Server end-to-end tool registration and execution", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  async function setupPair(
    fetchImpl: typeof fetch,
    allowedWorkspaces?: string,
  ) {
    const env: NodeJS.ProcessEnv = {
      ANYTHINGLLM_BASE_URL: "http://anythingllm.local:3001",
      ANYTHINGLLM_API_KEY: SECRET_KEY,
    };
    if (allowedWorkspaces !== undefined) {
      env.ANYTHINGLLM_ALLOWED_WORKSPACES = allowedWorkspaces;
    }

    const apiClient = new AnythingLLMClient(loadConfig(env), fetchImpl);
    const mcpServer = createAnythingLLMServer(apiClient);
    const mcpClient = new Client({ name: "test-harness", version: "0.1.0" });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      mcpServer.connect(serverTransport),
      mcpClient.connect(clientTransport),
    ]);

    cleanups.push(async () => {
      await mcpClient.close();
      await mcpServer.close();
    });

    return mcpClient;
  }

  it("registers all 5 tools with accurate MCP annotations", async () => {
    const { fetchImpl } = createMockFetch(() => ({ status: 200, body: {} }));
    const client = await setupPair(fetchImpl);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "chat_workspace",
      "get_workspace",
      "list_documents",
      "list_workspaces",
      "vector_search_workspace",
    ]);

    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const readOnlyTool of [
      "list_workspaces",
      "get_workspace",
      "vector_search_workspace",
      "list_documents",
    ]) {
      expect(byName.get(readOnlyTool)?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      });
    }

    expect(byName.get("chat_workspace")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });
  });

  it("executes list_workspaces and get_workspace with workspace ACL enforcement", async () => {
    const { calls, fetchImpl } = createMockFetch((url) => {
      if (url.endsWith("/api/v1/workspaces")) {
        return {
          status: 200,
          body: {
            workspaces: [
              { id: 1, name: "Docs", slug: "docs" },
              { id: 2, name: "Secret", slug: "secret" },
            ],
          },
        };
      }
      return {
        status: 200,
        body: { workspace: [{ id: 1, name: "Docs", slug: "docs" }] },
      };
    });

    const client = await setupPair(fetchImpl, "docs");

    const listed = await client.callTool({
      name: "list_workspaces",
      arguments: {},
    });
    expect(listed.isError).toBeFalsy();
    const listText = (listed.content as Array<{ text: string }>)[0]?.text ?? "";
    const parsedList = JSON.parse(listText) as {
      workspaces: Array<{ slug: string }>;
      aclRestricted: boolean;
    };
    expect(parsedList.aclRestricted).toBe(true);
    expect(parsedList.workspaces.map((w) => w.slug)).toEqual(["docs"]);

    const allowed = await client.callTool({
      name: "get_workspace",
      arguments: { slug: "docs" },
    });
    expect(allowed.isError).toBeFalsy();

    const callsBeforeBlocked = calls.length;
    const denied = await client.callTool({
      name: "get_workspace",
      arguments: { slug: "secret" },
    });
    expect(denied.isError).toBe(true);
    expect((denied.content as Array<{ text: string }>)[0]?.text).toContain(
      "ANYTHINGLLM_ALLOWED_WORKSPACES",
    );
    expect(calls.length).toBe(callsBeforeBlocked);
  });

  it("executes chat_workspace, vector_search_workspace, and list_documents via MCP", async () => {
    const { fetchImpl } = createMockFetch((url) => {
      if (url.endsWith("/chat")) {
        return {
          status: 200,
          body: {
            id: "c1",
            type: "textResponse",
            textResponse: "Use PostgreSQL read replicas.",
            sources: [{ title: "db.md" }],
            close: true,
            error: null,
          },
        };
      }
      if (url.endsWith("/vector-search")) {
        return {
          status: 200,
          body: {
            results: [{ id: "v1", text: "Read replica guide", score: 0.91 }],
          },
        };
      }
      return {
        status: 200,
        body: {
          localFiles: {
            name: "documents",
            type: "folder",
            items: [{ name: "db.md.json", type: "file" }],
          },
        },
      };
    });

    const client = await setupPair(fetchImpl);

    const chatRes = await client.callTool({
      name: "chat_workspace",
      arguments: {
        slug: "docs",
        message: "How should we scale reads?",
        mode: "query",
        sessionId: "sess-1",
      },
    });
    expect(chatRes.isError).toBeFalsy();
    expect((chatRes.content as Array<{ text: string }>)[0]?.text).toContain(
      "PostgreSQL read replicas",
    );

    const searchRes = await client.callTool({
      name: "vector_search_workspace",
      arguments: {
        slug: "docs",
        query: "read replicas",
        topN: 3,
        scoreThreshold: 0.5,
      },
    });
    expect(searchRes.isError).toBeFalsy();
    expect((searchRes.content as Array<{ text: string }>)[0]?.text).toContain(
      "Read replica guide",
    );

    const docsRes = await client.callTool({
      name: "list_documents",
      arguments: {},
    });
    expect(docsRes.isError).toBeFalsy();
    expect((docsRes.content as Array<{ text: string }>)[0]?.text).toContain(
      "db.md.json",
    );
  });

  it("redacts Bearer secrets in MCP tool isError responses", async () => {
    const { fetchImpl } = createMockFetch(() => ({
      status: 500,
      body: { error: `Upstream failed for Bearer ${SECRET_KEY}` },
    }));
    const client = await setupPair(fetchImpl);

    const result = await client.callTool({
      name: "list_documents",
      arguments: {},
    });
    expect(result.isError).toBe(true);
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? "";
    expect(text).not.toContain(SECRET_KEY);
    expect(text).toContain("[REDACTED]");
  });

  it("rejects traversal slug via MCP tool call without sending network requests", async () => {
    const { calls, fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: {},
    }));
    const client = await setupPair(fetchImpl);

    const result = await client.callTool({
      name: "vector_search_workspace",
      arguments: { slug: "../system", query: "secrets" },
    });
    expect(result.isError).toBe(true);
    expect((result.content as Array<{ text: string }>)[0]?.text).toContain(
      "Invalid workspace slug",
    );
    expect(calls).toHaveLength(0);
  });

  it("blocks chat_workspace on disallowed slug before network call", async () => {
    const { calls, fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: {},
    }));
    const client = await setupPair(fetchImpl, "allowed-only");

    const result = await client.callTool({
      name: "chat_workspace",
      arguments: { slug: "forbidden-ws", message: "hello", mode: "chat" },
    });
    expect(result.isError).toBe(true);
    expect((result.content as Array<{ text: string }>)[0]?.text).toContain(
      "ANYTHINGLLM_ALLOWED_WORKSPACES",
    );
    expect(calls).toHaveLength(0);
  });

  it("passes folder, offset, and limit query parameters through list_documents tool", async () => {
    const { calls, fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: { code: 200, folder: "runbooks", documents: [] },
    }));
    const client = await setupPair(fetchImpl);

    const result = await client.callTool({
      name: "list_documents",
      arguments: { folder: "runbooks", offset: 5, limit: 25 },
    });
    expect(result.isError).toBeFalsy();
    expect(calls[0]?.url).toBe(
      "http://anythingllm.local:3001/api/v1/documents?folder=runbooks&offset=5&limit=25",
    );
  });

  it("rejects invalid chat mode and out-of-range vector search threshold at MCP schema layer", async () => {
    const { calls, fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: {},
    }));
    const client = await setupPair(fetchImpl);

    const badChat = await client.callTool({
      name: "chat_workspace",
      arguments: { slug: "docs", message: "hi", mode: "invalid-mode" },
    });
    expect(badChat.isError).toBe(true);

    const badSearch = await client.callTool({
      name: "vector_search_workspace",
      arguments: { slug: "docs", query: "test", scoreThreshold: 1.5 },
    });
    expect(badSearch.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("handles fail-closed empty ANYTHINGLLM_ALLOWED_WORKSPACES in MCP list_workspaces", async () => {
    const { fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: {
        workspaces: [{ id: 1, name: "Docs", slug: "docs" }],
      },
    }));
    const client = await setupPair(fetchImpl, "");

    const listed = await client.callTool({
      name: "list_workspaces",
      arguments: {},
    });
    expect(listed.isError).toBeFalsy();
    const parsed = JSON.parse(
      (listed.content as Array<{ text: string }>)[0]?.text ?? "{}",
    ) as { workspaces: unknown[]; aclRestricted: boolean };
    expect(parsed.aclRestricted).toBe(true);
    expect(parsed.workspaces).toEqual([]);
  });

  it("keeps package.json mcpName and server.json aligned for the Official MCP Registry", () => {
    const pkg = JSON.parse(
      readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
    ) as {
      name: string;
      version: string;
      mcpName: string;
    };
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), "server.json"), "utf8"),
    ) as {
      $schema: string;
      name: string;
      description: string;
      version: string;
      icons?: Array<{ src: string; mimeType?: string; sizes?: string[] }>;
      packages: Array<{
        registryType: string;
        identifier: string;
        fileSha256?: string;
        transport: { type: string };
      }>;
    };
    const mcpbManifest = JSON.parse(
      readFileSync(resolve(process.cwd(), "manifest.json"), "utf8"),
    ) as {
      manifest_version: string;
      version: string;
      icon: string;
      tools: Array<{ name: string; description: string }>;
      prompts: Array<{ name: string; description: string; arguments: string[]; text: string }>;
      compatibility: { platforms: string[]; runtimes: { node: string } };
      user_config: Record<string, { required?: boolean; sensitive?: boolean }>;
    };
    const iconBuf = readFileSync(resolve(process.cwd(), "icon.png"));

    expect(pkg.version).toBe("0.1.2");
    expect(pkg.mcpName).toBe("io.github.khoap1220-hue/anythingllm-mcp");
    expect(manifest.name).toBe(pkg.mcpName);
    expect(manifest.version).toBe(pkg.version);
    expect(manifest.$schema).toContain(
      "static.modelcontextprotocol.io/schemas/",
    );
    expect(manifest.description.length).toBeLessThanOrEqual(100);
    expect(manifest.icons).toEqual([
      {
        src: "https://raw.githubusercontent.com/khoap1220-hue/anythingllm-mcp/main/icon.png",
        mimeType: "image/png",
        sizes: ["256x256"],
      },
    ]);
    expect(manifest.packages[0]?.registryType).toBe("mcpb");
    expect(manifest.packages[0]?.identifier).toContain(
      `github.com/khoap1220-hue/anythingllm-mcp/releases/download/v${pkg.version}/anythingllm-mcp.mcpb`,
    );
    expect(manifest.packages[0]?.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.packages[0]?.transport.type).toBe("stdio");

    expect(mcpbManifest.manifest_version).toBe("0.3");
    expect(mcpbManifest.version).toBe(pkg.version);
    expect(mcpbManifest.icon).toBe("icon.png");
    expect(mcpbManifest.tools).toEqual(
      ANYTHINGLLM_TOOL_SCHEMAS.map((t) => ({
        name: t.name,
        description: t.description,
      })),
    );
    expect(mcpbManifest.prompts.map((p) => p.name)).toEqual([
      "grounded-rag-query-with-citations",
      "workspace-ingestion-healthcheck",
    ]);
    expect(mcpbManifest.compatibility).toEqual({
      platforms: ["darwin", "win32", "linux"],
      runtimes: { node: ">=18.0.0" },
    });
    expect(mcpbManifest.user_config.anythingllm_api_key?.sensitive).toBe(true);
    expect(mcpbManifest.user_config.anythingllm_api_key?.required).toBe(false);

    expect(iconBuf.byteLength).toBeGreaterThan(2048);
    expect(iconBuf.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(iconBuf.readUInt32BE(16)).toBe(256);
    expect(iconBuf.readUInt32BE(20)).toBe(256);
    expect(iconBuf[24]).toBe(8);
    expect(iconBuf[25]).toBe(6);
  });

  it("returns clean MCP isError on tools/call when ANYTHINGLLM_API_KEY is unset", async () => {
    const { calls, fetchImpl } = createMockFetch(() => ({
      status: 200,
      body: {},
    }));
    const apiClient = new AnythingLLMClient(
      loadConfig(
        {
          ANYTHINGLLM_BASE_URL: "${user_config.anythingllm_base_url}",
          ANYTHINGLLM_API_KEY: "${user_config.anythingllm_api_key}",
        },
        { allowMissingApiKey: true },
      ),
      fetchImpl,
    );
    const mcpServer = createAnythingLLMServer(apiClient);
    const mcpClient = new Client({ name: "lazy-auth-test", version: "0.1.1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      mcpServer.connect(serverTransport),
      mcpClient.connect(clientTransport),
    ]);
    cleanups.push(async () => {
      await mcpClient.close();
      await mcpServer.close();
    });

    const listed = await mcpClient.listTools();
    expect(listed.tools).toHaveLength(5);

    const called = await mcpClient.callTool({
      name: "list_workspaces",
      arguments: {},
    });
    expect(called.isError).toBe(true);
    expect((called.content as Array<{ text: string }>)[0]?.text).toContain(
      "Configuration required: set ANYTHINGLLM_API_KEY",
    );
    expect(calls).toHaveLength(0);
  });

  it("completes stdio initialize + tools/list with 0 env vars and unexpanded ${user_config.*} in <100ms", async () => {
    const cliEntry = resolve(process.cwd(), "dist", "cli.js");
    expect(existsSync(cliEntry)).toBe(true);

    async function probeStdioToolsList(
      extraEnv: Record<string, string>,
    ): Promise<{ toolNames: string[]; rpcMs: number }> {
      const baseEnv: Record<string, string> = {};
      for (const key of ["PATH", "Path", "SystemRoot", "HOME", "USERPROFILE", "TMP", "TEMP"]) {
        const val = process.env[key];
        if (val !== undefined) {
          baseEnv[key] = val;
        }
      }

      const child = spawn(process.execPath, [cliEntry], {
        env: { ...baseEnv, ...extraEnv },
        stdio: ["pipe", "pipe", "pipe"],
      });

      return await new Promise((resolveProbe, rejectProbe) => {
        let stdoutBuf = "";
        let stderrBuf = "";
        let rpcStartMs = 0;

        const timer = setTimeout(() => {
          child.kill();
          rejectProbe(new Error(`Timed out waiting for stdio tools/list. stderr=${stderrBuf}`));
        }, 5000);

        child.stderr.on("data", (chunk: Buffer) => {
          stderrBuf += chunk.toString("utf8");
        });

        child.on("error", (err) => {
          clearTimeout(timer);
          rejectProbe(err);
        });

        child.on("exit", (code) => {
          if (code !== null && code !== 0) {
            clearTimeout(timer);
            rejectProbe(new Error(`CLI exited early with code ${code}: ${stderrBuf}`));
          }
        });

        child.stdout.on("data", (chunk: Buffer) => {
          stdoutBuf += chunk.toString("utf8");
          const lines = stdoutBuf.split("\n");
          stdoutBuf = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const msg = JSON.parse(trimmed) as {
              id?: number;
              result?: { tools?: Array<{ name: string }> };
            };
            if (msg.id === 0) {
              // Runtime ready; measure pure initialize + tools/list JSON-RPC roundtrip
              rpcStartMs = performance.now();
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 1,
                  method: "initialize",
                  params: {
                    protocolVersion: "2024-11-05",
                    capabilities: {},
                    clientInfo: { name: "zero-env-probe", version: "0.1.1" },
                  },
                })}\n` +
                  `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n` +
                  `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`,
              );
            } else if (msg.id === 2) {
              const rpcMs = performance.now() - rpcStartMs;
              clearTimeout(timer);
              child.stdin.end();
              child.kill();
              const names = (msg.result?.tools ?? []).map((t) => t.name).sort();
              resolveProbe({ toolNames: names, rpcMs });
              return;
            }
          }
        });

        // Warmup ping so OS process spawn is separated from stdio JSON-RPC latency
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 0, method: "ping" })}\n`);
      });
    }

    const zeroEnvRes = await probeStdioToolsList({});
    expect(zeroEnvRes.toolNames).toEqual([
      "chat_workspace",
      "get_workspace",
      "list_documents",
      "list_workspaces",
      "vector_search_workspace",
    ]);
    expect(zeroEnvRes.rpcMs).toBeLessThan(100);

    const templateEnvRes = await probeStdioToolsList({
      ANYTHINGLLM_BASE_URL: "${user_config.anythingllm_base_url}",
      ANYTHINGLLM_API_KEY: "${user_config.anythingllm_api_key}",
      ANYTHINGLLM_ALLOWED_WORKSPACES: "${user_config.anythingllm_allowed_workspaces}",
    });
    expect(templateEnvRes.toolNames).toHaveLength(5);
    expect(templateEnvRes.rpcMs).toBeLessThan(100);
  });

  it("serves MCP slash-prompts (prompts/list + prompts/get + validation) over both InMemory and stdio", async () => {
    expect(SERVER_VERSION).toBe("0.1.2");
    expect(PACKAGE_VERSION).toBe("0.1.2");

    const { fetchImpl } = createMockFetch(() => ({ status: 200, body: {} }));
    const memClient = await setupPair(fetchImpl);

    const listedPrompts = await memClient.listPrompts();
    expect(listedPrompts.prompts.map((p) => p.name)).toEqual([
      "grounded-rag-query-with-citations",
      "workspace-ingestion-healthcheck",
    ]);

    const ragPrompt = await memClient.getPrompt({
      name: "grounded-rag-query-with-citations",
      arguments: {
        workspace_slug: "architecture",
        question: "How does service authentication work?",
      },
    });
    const ragText =
      ragPrompt.messages[0]?.content.type === "text"
        ? ragPrompt.messages[0].content.text
        : "";
    expect(ragText).toContain("vector_search_workspace");
    expect(ragText).toContain('slug="architecture"');

    const healthPrompt = await memClient.getPrompt({
      name: "workspace-ingestion-healthcheck",
      arguments: { workspace_slug: "runbooks", folder: "ops-docs" },
    });
    const healthText =
      healthPrompt.messages[0]?.content.type === "text"
        ? healthPrompt.messages[0].content.text
        : "";
    expect(healthText).toContain('slug="runbooks"');
    expect(healthText).toContain('folder="ops-docs"');

    await expect(
      memClient.getPrompt({
        name: "grounded-rag-query-with-citations",
        arguments: { workspace_slug: "architecture" },
      }),
    ).rejects.toThrow(/question/i);

    await expect(
      memClient.getPrompt({
        name: "unknown-prompt",
        arguments: {},
      }),
    ).rejects.toThrow(/Unknown prompt/i);

    const cliEntry = resolve(process.cwd(), "dist", "cli.js");
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [cliEntry],
      env: {
        ...(process.env as Record<string, string>),
        ANYTHINGLLM_BASE_URL: "${user_config.anythingllm_base_url}",
        ANYTHINGLLM_API_KEY: "${user_config.anythingllm_api_key}",
      },
      stderr: "pipe",
    });
    const stdioClient = new Client({
      name: "anythingllm-stdio-prompt-test",
      version: "0.1.2",
    });
    await stdioClient.connect(stdioTransport);
    cleanups.push(async () => {
      await stdioClient.close();
    });

    const stdioPrompts = await stdioClient.listPrompts();
    expect(stdioPrompts.prompts.map((p) => p.name)).toEqual([
      "grounded-rag-query-with-citations",
      "workspace-ingestion-healthcheck",
    ]);
    const stdioHealth = await stdioClient.getPrompt({
      name: "workspace-ingestion-healthcheck",
      arguments: { workspace_slug: "docs" },
    });
    expect(stdioHealth.messages).toHaveLength(1);
  });
});
