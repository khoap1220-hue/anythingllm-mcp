import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AnythingLLMClient } from "./client.js";
export declare const SERVER_NAME = "anythingllm-mcp";
export declare const SERVER_VERSION = "0.1.1";
export declare function createAnythingLLMServer(client: AnythingLLMClient): McpServer;
