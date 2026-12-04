#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AnythingLLMClient } from "./client.js";
import { loadConfig } from "./config.js";
import { redactSecrets } from "./security.js";
import { createAnythingLLMServer } from "./server.js";
async function main() {
    const config = loadConfig(process.env);
    const client = new AnythingLLMClient(config);
    const server = createAnythingLLMServer(client);
    const transport = new StdioServerTransport();
    const shutdown = async () => {
        try {
            await server.close();
        }
        finally {
            process.exit(0);
        }
    };
    process.once("SIGINT", () => {
        void shutdown();
    });
    process.once("SIGTERM", () => {
        void shutdown();
    });
    await server.connect(transport);
}
main().catch((error) => {
    const raw = error instanceof Error ? error.message : String(error);
    const secrets = process.env.ANYTHINGLLM_API_KEY
        ? [process.env.ANYTHINGLLM_API_KEY]
        : [];
    process.stderr.write(`[anythingllm-mcp] fatal: ${redactSecrets(raw, secrets)}\n`);
    process.exit(1);
});
//# sourceMappingURL=cli.js.map