import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AnythingLLMClient } from "./client.js";
import { SERVER_NAME, SERVER_VERSION } from "./tool-schemas.js";
export { SERVER_NAME, SERVER_VERSION };
export declare function wireAnythingLLMPromptHandlers(server: Server): void;
export declare function createAnythingLLMServer(client: AnythingLLMClient): McpServer;
