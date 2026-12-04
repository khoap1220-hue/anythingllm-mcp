import type { GetPromptResult, Prompt } from "@modelcontextprotocol/sdk/types.js";
export declare const SERVER_NAME = "anythingllm-mcp";
export declare const SERVER_VERSION = "0.1.2";
export declare const SUPPORTED_PROTOCOL_VERSIONS: readonly ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];
export declare const LATEST_PROTOCOL_VERSION = "2025-11-25";
export declare const ANYTHINGLLM_TOOL_SCHEMAS: readonly [{
    readonly name: "list_workspaces";
    readonly title: "List AnythingLLM Workspaces";
    readonly description: "List workspaces available on the AnythingLLM instance (GET /api/v1/workspaces). When ANYTHINGLLM_ALLOWED_WORKSPACES is set, results are filtered strictly to the configured allowlist.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly $schema: "http://json-schema.org/draft-07/schema#";
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: true;
    };
    readonly execution: {
        readonly taskSupport: "forbidden";
    };
}, {
    readonly name: "get_workspace";
    readonly title: "Get AnythingLLM Workspace";
    readonly description: "Fetch metadata, embedded documents, and threads for a workspace by slug (GET /api/v1/workspace/:slug).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly slug: {
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 128;
                readonly description: "Unique workspace slug in AnythingLLM.";
            };
        };
        readonly required: readonly ["slug"];
        readonly $schema: "http://json-schema.org/draft-07/schema#";
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: true;
    };
    readonly execution: {
        readonly taskSupport: "forbidden";
    };
}, {
    readonly name: "chat_workspace";
    readonly title: "Chat with AnythingLLM Workspace";
    readonly description: "Execute a workspace RAG chat or strict vector-grounded query (POST /api/v1/workspace/:slug/chat). Supports chat, query, and automatic modes plus optional sessionId partitioning.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly slug: {
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 128;
                readonly description: "Unique workspace slug to chat with.";
            };
            readonly message: {
                readonly type: "string";
                readonly minLength: 1;
                readonly description: "Prompt or question to send to the workspace.";
            };
            readonly mode: {
                readonly description: "Conversation mode: 'query' (strict RAG from workspace embeddings), 'chat' (LLM + embeddings + rolling history), or 'automatic'. Defaults to the workspace setting.";
                readonly type: "string";
                readonly enum: readonly ["automatic", "chat", "query"];
            };
            readonly sessionId: {
                readonly description: "Optional external session identifier to partition chat history.";
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 128;
            };
            readonly reset: {
                readonly description: "When true, resets the workspace chat session history.";
                readonly type: "boolean";
            };
        };
        readonly required: readonly ["slug", "message"];
        readonly $schema: "http://json-schema.org/draft-07/schema#";
    };
    readonly annotations: {
        readonly readOnlyHint: false;
        readonly destructiveHint: false;
        readonly idempotentHint: false;
        readonly openWorldHint: true;
    };
    readonly execution: {
        readonly taskSupport: "forbidden";
    };
}, {
    readonly name: "vector_search_workspace";
    readonly title: "Vector Search AnythingLLM Workspace";
    readonly description: "Run raw vector similarity search against embedded chunks in a workspace without LLM generation (POST /api/v1/workspace/:slug/vector-search).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly slug: {
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 128;
                readonly description: "Unique workspace slug to search.";
            };
            readonly query: {
                readonly type: "string";
                readonly minLength: 1;
                readonly description: "Semantic search query text.";
            };
            readonly topN: {
                readonly description: "Maximum number of vector chunks to return (default: workspace topN or 4).";
                readonly type: "integer";
                readonly minimum: 1;
                readonly maximum: 100;
            };
            readonly scoreThreshold: {
                readonly description: "Minimum similarity score between 0 and 1 (default: workspace similarityThreshold or 0.25).";
                readonly type: "number";
                readonly minimum: 0;
                readonly maximum: 1;
            };
        };
        readonly required: readonly ["slug", "query"];
        readonly $schema: "http://json-schema.org/draft-07/schema#";
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: true;
    };
    readonly execution: {
        readonly taskSupport: "forbidden";
    };
}, {
    readonly name: "list_documents";
    readonly title: "List AnythingLLM Documents";
    readonly description: "List locally-stored documents in the AnythingLLM instance (GET /api/v1/documents). Pass optional folder (+ offset/limit) to fetch a single folder with server-side pagination.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly folder: {
                readonly description: "Optional folder name to query via ?folder=<name>.";
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 128;
            };
            readonly offset: {
                readonly description: "Pagination offset (used when folder is provided).";
                readonly type: "integer";
                readonly minimum: 0;
                readonly maximum: 9007199254740991;
            };
            readonly limit: {
                readonly description: "Pagination page size or 'all' (used when folder is provided).";
                readonly anyOf: readonly [{
                    readonly type: "integer";
                    readonly minimum: 1;
                    readonly maximum: 1000;
                }, {
                    readonly type: "string";
                    readonly const: "all";
                }];
            };
        };
        readonly $schema: "http://json-schema.org/draft-07/schema#";
    };
    readonly annotations: {
        readonly readOnlyHint: true;
        readonly destructiveHint: false;
        readonly idempotentHint: true;
        readonly openWorldHint: true;
    };
    readonly execution: {
        readonly taskSupport: "forbidden";
    };
}];
export declare class AnythingLLMPromptError extends Error {
    constructor(message: string);
}
export declare const ANYTHINGLLM_PROMPT_DEFINITIONS: readonly Prompt[];
export declare function getAnythingLLMPromptResult(name: string, rawArgs?: Record<string, unknown>): GetPromptResult;
