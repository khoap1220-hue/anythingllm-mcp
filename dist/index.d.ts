import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
export declare const PACKAGE_VERSION = "0.1.2";
export declare const SERVER_CAPABILITIES: {
    readonly capabilities: {
        readonly tools: {};
        readonly prompts: {};
    };
};
export declare function registerPromptHandlers(server: Server): void;
export { AnythingLLMApiError, AnythingLLMClient, VALID_CHAT_MODES, type ChatMode, type ChatWorkspaceParams, type ChatWorkspaceResult, type GetWorkspaceResult, type ListDocumentsParams, type ListDocumentsResult, type ListWorkspacesResult, type VectorSearchParams, type VectorSearchResult, type VectorSearchResultItem, type WorkspaceSummary, } from "./client.js";
export { DEFAULT_BASE_URL, DEFAULT_TIMEOUT_MS, loadConfig, MAX_TIMEOUT_MS, MIN_TIMEOUT_MS, parseTimeoutMs, type AnythingLLMConfig, type LoadConfigOptions, } from "./config.js";
export { isUnexpandedTemplate, parseAllowedWorkspaces, redactSecrets, sanitizeEnvValue, SecurityValidationError, validateBaseUrl, validateFolderName, validateWorkspaceSlug, WorkspaceAccessDeniedError, WorkspaceAcl, } from "./security.js";
export { createAnythingLLMServer, SERVER_NAME, SERVER_VERSION, wireAnythingLLMPromptHandlers, } from "./server.js";
export { ANYTHINGLLM_PROMPT_DEFINITIONS, ANYTHINGLLM_TOOL_SCHEMAS, AnythingLLMPromptError, getAnythingLLMPromptResult, } from "./tool-schemas.js";
