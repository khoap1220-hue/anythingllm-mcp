#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { redactSecrets, sanitizeEnvValue } from "./security.js";
import { ANYTHINGLLM_PROMPT_DEFINITIONS, ANYTHINGLLM_TOOL_SCHEMAS, AnythingLLMPromptError, getAnythingLLMPromptResult, LATEST_PROTOCOL_VERSION, SERVER_NAME, SERVER_VERSION, SUPPORTED_PROTOCOL_VERSIONS, } from "./tool-schemas.js";
function writeJsonRpc(payload) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
}
function negotiateProtocolVersion(requested) {
    if (typeof requested === "string" &&
        SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
        return requested;
    }
    return LATEST_PROTOCOL_VERSION;
}
async function main() {
    const config = loadConfig(process.env, {
        allowMissingApiKey: true,
    });
    let bridgePromise = null;
    let inFlight = 0;
    let stdinClosed = false;
    const getBridge = () => {
        if (!bridgePromise) {
            bridgePromise = (async () => {
                const [{ Client }, { InMemoryTransport }, { AnythingLLMClient }, { createAnythingLLMServer }] = await Promise.all([
                    import("@modelcontextprotocol/sdk/client/index.js"),
                    import("@modelcontextprotocol/sdk/inMemory.js"),
                    import("./client.js"),
                    import("./server.js"),
                ]);
                const apiClient = new AnythingLLMClient(config);
                const mcpServer = createAnythingLLMServer(apiClient);
                const mcpClient = new Client({
                    name: "anythingllm-stdio-bridge",
                    version: SERVER_VERSION,
                });
                const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
                await Promise.all([
                    mcpServer.connect(serverTransport),
                    mcpClient.connect(clientTransport),
                ]);
                return {
                    callTool: async (name, args) => mcpClient.callTool({
                        name,
                        arguments: args ?? {},
                    }),
                    close: async () => {
                        await mcpClient.close().catch(() => undefined);
                        await mcpServer.close().catch(() => undefined);
                    },
                };
            })();
        }
        return bridgePromise;
    };
    const shutdown = async () => {
        if (bridgePromise) {
            const bridge = await bridgePromise.catch(() => null);
            if (bridge) {
                await bridge.close();
            }
        }
        process.exit(0);
    };
    process.once("SIGINT", () => {
        void shutdown();
    });
    process.once("SIGTERM", () => {
        void shutdown();
    });
    const handleMessage = async (msg) => {
        const method = msg.method;
        const hasId = msg.id !== undefined;
        if (!method) {
            return;
        }
        if (!hasId || method.startsWith("notifications/")) {
            return;
        }
        if (method === "ping") {
            writeJsonRpc({ jsonrpc: "2.0", id: msg.id, result: {} });
            return;
        }
        if (method === "initialize") {
            const protocolVersion = negotiateProtocolVersion(msg.params?.protocolVersion);
            writeJsonRpc({
                jsonrpc: "2.0",
                id: msg.id,
                result: {
                    protocolVersion,
                    capabilities: { tools: {}, prompts: {} },
                    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
                },
            });
            return;
        }
        if (method === "tools/list") {
            writeJsonRpc({
                jsonrpc: "2.0",
                id: msg.id,
                result: { tools: ANYTHINGLLM_TOOL_SCHEMAS },
            });
            return;
        }
        if (method === "prompts/list") {
            writeJsonRpc({
                jsonrpc: "2.0",
                id: msg.id,
                result: { prompts: ANYTHINGLLM_PROMPT_DEFINITIONS },
            });
            return;
        }
        if (method === "prompts/get") {
            const promptName = typeof msg.params?.name === "string" ? msg.params.name : "";
            const rawArgs = typeof msg.params?.arguments === "object" &&
                msg.params.arguments !== null
                ? msg.params.arguments
                : undefined;
            try {
                const result = getAnythingLLMPromptResult(promptName, rawArgs);
                writeJsonRpc({ jsonrpc: "2.0", id: msg.id, result });
            }
            catch (error) {
                const code = error instanceof AnythingLLMPromptError ? -32602 : -32603;
                const detail = error instanceof Error ? error.message : String(error);
                writeJsonRpc({
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { code, message: detail },
                });
            }
            return;
        }
        if (method === "tools/call") {
            const toolName = typeof msg.params?.name === "string" ? msg.params.name : "";
            const rawArgs = typeof msg.params?.arguments === "object" &&
                msg.params.arguments !== null
                ? msg.params.arguments
                : undefined;
            try {
                const bridge = await getBridge();
                const result = await bridge.callTool(toolName, rawArgs);
                writeJsonRpc({ jsonrpc: "2.0", id: msg.id, result });
            }
            catch (error) {
                const detail = error instanceof Error ? error.message : String(error);
                writeJsonRpc({
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { code: -32603, message: detail },
                });
            }
            return;
        }
        writeJsonRpc({
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32601, message: `Method not found: ${method}` },
        });
    };
    let buffer = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed)
                continue;
            let parsed;
            try {
                parsed = JSON.parse(trimmed);
            }
            catch {
                writeJsonRpc({
                    jsonrpc: "2.0",
                    id: null,
                    error: { code: -32700, message: "Parse error" },
                });
                continue;
            }
            inFlight += 1;
            void handleMessage(parsed).finally(() => {
                inFlight -= 1;
                if (stdinClosed && inFlight === 0) {
                    void shutdown();
                }
            });
        }
    });
    process.stdin.on("end", () => {
        stdinClosed = true;
        if (inFlight === 0) {
            void shutdown();
        }
    });
}
main().catch((error) => {
    const raw = error instanceof Error ? error.message : String(error);
    const cleanSecret = sanitizeEnvValue(process.env.ANYTHINGLLM_API_KEY);
    const secrets = cleanSecret ? [cleanSecret] : [];
    process.stderr.write(`[anythingllm-mcp] fatal: ${redactSecrets(raw, secrets)}\n`);
    process.exit(1);
});
//# sourceMappingURL=cli.js.map