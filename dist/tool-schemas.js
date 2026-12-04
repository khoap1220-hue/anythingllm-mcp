export const SERVER_NAME = "anythingllm-mcp";
export const SERVER_VERSION = "0.1.1";
export const SUPPORTED_PROTOCOL_VERSIONS = [
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
    "2024-10-07",
];
export const LATEST_PROTOCOL_VERSION = "2025-11-25";
export const ANYTHINGLLM_TOOL_SCHEMAS = [
    {
        name: "list_workspaces",
        title: "List AnythingLLM Workspaces",
        description: "List workspaces available on the AnythingLLM instance (GET /api/v1/workspaces). When ANYTHINGLLM_ALLOWED_WORKSPACES is set, results are filtered strictly to the configured allowlist.",
        inputSchema: {
            type: "object",
            properties: {},
            $schema: "http://json-schema.org/draft-07/schema#",
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
        execution: {
            taskSupport: "forbidden",
        },
    },
    {
        name: "get_workspace",
        title: "Get AnythingLLM Workspace",
        description: "Fetch metadata, embedded documents, and threads for a workspace by slug (GET /api/v1/workspace/:slug).",
        inputSchema: {
            type: "object",
            properties: {
                slug: {
                    type: "string",
                    minLength: 1,
                    maxLength: 128,
                    description: "Unique workspace slug in AnythingLLM.",
                },
            },
            required: ["slug"],
            $schema: "http://json-schema.org/draft-07/schema#",
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
        execution: {
            taskSupport: "forbidden",
        },
    },
    {
        name: "chat_workspace",
        title: "Chat with AnythingLLM Workspace",
        description: "Execute a workspace RAG chat or strict vector-grounded query (POST /api/v1/workspace/:slug/chat). Supports chat, query, and automatic modes plus optional sessionId partitioning.",
        inputSchema: {
            type: "object",
            properties: {
                slug: {
                    type: "string",
                    minLength: 1,
                    maxLength: 128,
                    description: "Unique workspace slug to chat with.",
                },
                message: {
                    type: "string",
                    minLength: 1,
                    description: "Prompt or question to send to the workspace.",
                },
                mode: {
                    description: "Conversation mode: 'query' (strict RAG from workspace embeddings), 'chat' (LLM + embeddings + rolling history), or 'automatic'. Defaults to the workspace setting.",
                    type: "string",
                    enum: ["automatic", "chat", "query"],
                },
                sessionId: {
                    description: "Optional external session identifier to partition chat history.",
                    type: "string",
                    minLength: 1,
                    maxLength: 128,
                },
                reset: {
                    description: "When true, resets the workspace chat session history.",
                    type: "boolean",
                },
            },
            required: ["slug", "message"],
            $schema: "http://json-schema.org/draft-07/schema#",
        },
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
        execution: {
            taskSupport: "forbidden",
        },
    },
    {
        name: "vector_search_workspace",
        title: "Vector Search AnythingLLM Workspace",
        description: "Run raw vector similarity search against embedded chunks in a workspace without LLM generation (POST /api/v1/workspace/:slug/vector-search).",
        inputSchema: {
            type: "object",
            properties: {
                slug: {
                    type: "string",
                    minLength: 1,
                    maxLength: 128,
                    description: "Unique workspace slug to search.",
                },
                query: {
                    type: "string",
                    minLength: 1,
                    description: "Semantic search query text.",
                },
                topN: {
                    description: "Maximum number of vector chunks to return (default: workspace topN or 4).",
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
                scoreThreshold: {
                    description: "Minimum similarity score between 0 and 1 (default: workspace similarityThreshold or 0.25).",
                    type: "number",
                    minimum: 0,
                    maximum: 1,
                },
            },
            required: ["slug", "query"],
            $schema: "http://json-schema.org/draft-07/schema#",
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
        execution: {
            taskSupport: "forbidden",
        },
    },
    {
        name: "list_documents",
        title: "List AnythingLLM Documents",
        description: "List locally-stored documents in the AnythingLLM instance (GET /api/v1/documents). Pass optional folder (+ offset/limit) to fetch a single folder with server-side pagination.",
        inputSchema: {
            type: "object",
            properties: {
                folder: {
                    description: "Optional folder name to query via ?folder=<name>.",
                    type: "string",
                    minLength: 1,
                    maxLength: 128,
                },
                offset: {
                    description: "Pagination offset (used when folder is provided).",
                    type: "integer",
                    minimum: 0,
                    maximum: 9007199254740991,
                },
                limit: {
                    description: "Pagination page size or 'all' (used when folder is provided).",
                    anyOf: [
                        {
                            type: "integer",
                            minimum: 1,
                            maximum: 1000,
                        },
                        {
                            type: "string",
                            const: "all",
                        },
                    ],
                },
            },
            $schema: "http://json-schema.org/draft-07/schema#",
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
        execution: {
            taskSupport: "forbidden",
        },
    },
];
//# sourceMappingURL=tool-schemas.js.map