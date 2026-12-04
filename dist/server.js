import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, GetPromptRequestSchema, ListPromptsRequestSchema, McpError, } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { VALID_CHAT_MODES, } from "./client.js";
import { ANYTHINGLLM_PROMPT_DEFINITIONS, AnythingLLMPromptError, getAnythingLLMPromptResult, SERVER_NAME, SERVER_VERSION, } from "./tool-schemas.js";
export { SERVER_NAME, SERVER_VERSION };
export function wireAnythingLLMPromptHandlers(server) {
    server.setRequestHandler(ListPromptsRequestSchema, async () => ({
        prompts: [...ANYTHINGLLM_PROMPT_DEFINITIONS],
    }));
    server.setRequestHandler(GetPromptRequestSchema, async (request) => {
        const rawArgs = typeof request.params.arguments === "object" &&
            request.params.arguments !== null
            ? request.params.arguments
            : undefined;
        try {
            return getAnythingLLMPromptResult(request.params.name, rawArgs);
        }
        catch (error) {
            if (error instanceof AnythingLLMPromptError) {
                throw new McpError(ErrorCode.InvalidParams, error.message);
            }
            throw error;
        }
    });
}
function formatJsonResult(data) {
    return {
        content: [
            {
                type: "text",
                text: JSON.stringify(data, null, 2),
            },
        ],
    };
}
function formatToolError(client, error) {
    return {
        isError: true,
        content: [
            {
                type: "text",
                text: client.sanitizeError(error),
            },
        ],
    };
}
export function createAnythingLLMServer(client) {
    const server = new McpServer({
        name: SERVER_NAME,
        version: SERVER_VERSION,
    }, {
        capabilities: {
            tools: {},
            prompts: {},
        },
    });
    server.registerTool("list_workspaces", {
        title: "List AnythingLLM Workspaces",
        description: "List workspaces available on the AnythingLLM instance (GET /api/v1/workspaces). When ANYTHINGLLM_ALLOWED_WORKSPACES is set, results are filtered strictly to the configured allowlist.",
        inputSchema: {},
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async () => {
        try {
            const result = await client.listWorkspaces();
            return formatJsonResult(result);
        }
        catch (error) {
            return formatToolError(client, error);
        }
    });
    server.registerTool("get_workspace", {
        title: "Get AnythingLLM Workspace",
        description: "Fetch metadata, embedded documents, and threads for a workspace by slug (GET /api/v1/workspace/:slug).",
        inputSchema: {
            slug: z
                .string()
                .min(1)
                .max(128)
                .describe("Unique workspace slug in AnythingLLM."),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ slug }) => {
        try {
            const result = await client.getWorkspace(slug);
            return formatJsonResult(result);
        }
        catch (error) {
            return formatToolError(client, error);
        }
    });
    server.registerTool("chat_workspace", {
        title: "Chat with AnythingLLM Workspace",
        description: "Execute a workspace RAG chat or strict vector-grounded query (POST /api/v1/workspace/:slug/chat). Supports chat, query, and automatic modes plus optional sessionId partitioning.",
        inputSchema: {
            slug: z
                .string()
                .min(1)
                .max(128)
                .describe("Unique workspace slug to chat with."),
            message: z
                .string()
                .min(1)
                .describe("Prompt or question to send to the workspace."),
            mode: z
                .enum(VALID_CHAT_MODES)
                .optional()
                .describe("Conversation mode: 'query' (strict RAG from workspace embeddings), 'chat' (LLM + embeddings + rolling history), or 'automatic'. Defaults to the workspace setting."),
            sessionId: z
                .string()
                .min(1)
                .max(128)
                .optional()
                .describe("Optional external session identifier to partition chat history."),
            reset: z
                .boolean()
                .optional()
                .describe("When true, resets the workspace chat session history."),
        },
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ slug, message, mode, sessionId, reset }) => {
        try {
            const params = { slug, message };
            if (mode !== undefined) {
                params.mode = mode;
            }
            if (sessionId !== undefined) {
                params.sessionId = sessionId;
            }
            if (reset !== undefined) {
                params.reset = reset;
            }
            const result = await client.chatWorkspace(params);
            return formatJsonResult(result);
        }
        catch (error) {
            return formatToolError(client, error);
        }
    });
    server.registerTool("vector_search_workspace", {
        title: "Vector Search AnythingLLM Workspace",
        description: "Run raw vector similarity search against embedded chunks in a workspace without LLM generation (POST /api/v1/workspace/:slug/vector-search).",
        inputSchema: {
            slug: z
                .string()
                .min(1)
                .max(128)
                .describe("Unique workspace slug to search."),
            query: z
                .string()
                .min(1)
                .describe("Semantic search query text."),
            topN: z
                .number()
                .int()
                .min(1)
                .max(100)
                .optional()
                .describe("Maximum number of vector chunks to return (default: workspace topN or 4)."),
            scoreThreshold: z
                .number()
                .min(0)
                .max(1)
                .optional()
                .describe("Minimum similarity score between 0 and 1 (default: workspace similarityThreshold or 0.25)."),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ slug, query, topN, scoreThreshold }) => {
        try {
            const params = { slug, query };
            if (topN !== undefined) {
                params.topN = topN;
            }
            if (scoreThreshold !== undefined) {
                params.scoreThreshold = scoreThreshold;
            }
            const result = await client.vectorSearchWorkspace(params);
            return formatJsonResult(result);
        }
        catch (error) {
            return formatToolError(client, error);
        }
    });
    server.registerTool("list_documents", {
        title: "List AnythingLLM Documents",
        description: "List locally-stored documents in the AnythingLLM instance (GET /api/v1/documents). Pass optional folder (+ offset/limit) to fetch a single folder with server-side pagination.",
        inputSchema: {
            folder: z
                .string()
                .min(1)
                .max(128)
                .optional()
                .describe("Optional folder name to query via ?folder=<name>."),
            offset: z
                .number()
                .int()
                .min(0)
                .optional()
                .describe("Pagination offset (used when folder is provided)."),
            limit: z
                .union([z.number().int().min(1).max(1000), z.literal("all")])
                .optional()
                .describe("Pagination page size or 'all' (used when folder is provided)."),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ folder, offset, limit }) => {
        try {
            const params = {};
            if (folder !== undefined) {
                params.folder = folder;
            }
            if (offset !== undefined) {
                params.offset = offset;
            }
            if (limit !== undefined) {
                params.limit = limit;
            }
            const result = await client.listDocuments(params);
            return formatJsonResult(result);
        }
        catch (error) {
            return formatToolError(client, error);
        }
    });
    wireAnythingLLMPromptHandlers(server.server);
    return server;
}
//# sourceMappingURL=server.js.map