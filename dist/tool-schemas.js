export const SERVER_NAME = "anythingllm-mcp";
export const SERVER_VERSION = "0.1.2";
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
export class AnythingLLMPromptError extends Error {
    constructor(message) {
        super(message);
        this.name = "AnythingLLMPromptError";
    }
}
export const ANYTHINGLLM_PROMPT_DEFINITIONS = [
    {
        name: "grounded-rag-query-with-citations",
        description: "Execute a strict vector-grounded RAG query against an AnythingLLM workspace, cross-checking top semantic chunks and citing source documents.",
        arguments: [
            {
                name: "workspace_slug",
                description: "Target AnythingLLM workspace slug.",
                required: true,
            },
            {
                name: "question",
                description: "Question to answer strictly from embedded workspace documents.",
                required: true,
            },
        ],
    },
    {
        name: "workspace-ingestion-healthcheck",
        description: "Audit an AnythingLLM workspace's embedded documents against locally stored document folders to identify unindexed or missing files.",
        arguments: [
            {
                name: "workspace_slug",
                description: "Target AnythingLLM workspace slug to inspect.",
                required: true,
            },
            {
                name: "folder",
                description: "Optional document storage folder name to compare against embedded workspace files.",
                required: false,
            },
        ],
    },
];
function normalizeAnythingLLMPromptArg(rawArgs, key) {
    const val = rawArgs?.[key];
    if (typeof val !== "string")
        return undefined;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}
export function getAnythingLLMPromptResult(name, rawArgs) {
    if (name === "grounded-rag-query-with-citations") {
        const workspaceSlug = normalizeAnythingLLMPromptArg(rawArgs, "workspace_slug");
        if (!workspaceSlug) {
            throw new AnythingLLMPromptError('Missing required argument "workspace_slug" for prompt "grounded-rag-query-with-citations".');
        }
        const question = normalizeAnythingLLMPromptArg(rawArgs, "question");
        if (!question) {
            throw new AnythingLLMPromptError('Missing required argument "question" for prompt "grounded-rag-query-with-citations".');
        }
        return {
            description: `Strict citation-backed RAG query in workspace "${workspaceSlug}".`,
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: [
                            `Answer the following question strictly using embedded documents in AnythingLLM workspace "${workspaceSlug}":`,
                            `Question: "${question}"`,
                            `1. Call \`vector_search_workspace\` with slug="${workspaceSlug}", query=${JSON.stringify(question)}, and topN=6 to inspect raw vector similarity chunks and scores.`,
                            `2. Call \`chat_workspace\` with slug="${workspaceSlug}", message=${JSON.stringify(question)}, and mode="query" to run strict retrieval-grounded synthesis.`,
                            "3. Synthesize a concise technical answer citing exact source document titles/chunks, and state explicitly if any part of the question is unsupported by retrieved evidence.",
                        ].join("\n"),
                    },
                },
            ],
        };
    }
    if (name === "workspace-ingestion-healthcheck") {
        const workspaceSlug = normalizeAnythingLLMPromptArg(rawArgs, "workspace_slug");
        if (!workspaceSlug) {
            throw new AnythingLLMPromptError('Missing required argument "workspace_slug" for prompt "workspace-ingestion-healthcheck".');
        }
        const folder = normalizeAnythingLLMPromptArg(rawArgs, "folder");
        return {
            description: `Workspace ingestion and document coverage healthcheck for "${workspaceSlug}".`,
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: [
                            `Audit RAG document ingestion health for AnythingLLM workspace "${workspaceSlug}":`,
                            "1. Call `list_workspaces` to confirm workspace visibility under any active `ANYTHINGLLM_ALLOWED_WORKSPACES` ACL.",
                            `2. Call \`get_workspace\` with slug="${workspaceSlug}" to list all currently embedded workspace documents and active chat threads.`,
                            `3. Call \`list_documents\`${folder ? ` with folder="${folder}"` : ""} to list stored source files on the AnythingLLM instance.`,
                            "4. Report embedded document count, stored document count, any unembedded files awaiting indexing, and recommended cleanup actions.",
                        ].join("\n"),
                    },
                },
            ],
        };
    }
    throw new AnythingLLMPromptError(`Unknown prompt "${name}".`);
}
//# sourceMappingURL=tool-schemas.js.map