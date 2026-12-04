import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import {
  ANYTHINGLLM_PROMPT_DEFINITIONS,
  AnythingLLMPromptError,
  getAnythingLLMPromptResult,
} from "./tool-schemas.js";

export const PACKAGE_VERSION = "0.1.2";
export const SERVER_CAPABILITIES = {
  capabilities: { tools: {}, prompts: {} },
} as const;

export function registerPromptHandlers(server: Server): void {
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [...ANYTHINGLLM_PROMPT_DEFINITIONS],
  }));
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    try {
      return getAnythingLLMPromptResult(
        request.params.name,
        request.params.arguments,
      );
    } catch (error) {
      if (error instanceof AnythingLLMPromptError) {
        throw new McpError(ErrorCode.InvalidParams, error.message);
      }
      throw error;
    }
  });
}

export {
  AnythingLLMApiError,
  AnythingLLMClient,
  VALID_CHAT_MODES,
  type ChatMode,
  type ChatWorkspaceParams,
  type ChatWorkspaceResult,
  type GetWorkspaceResult,
  type ListDocumentsParams,
  type ListDocumentsResult,
  type ListWorkspacesResult,
  type VectorSearchParams,
  type VectorSearchResult,
  type VectorSearchResultItem,
  type WorkspaceSummary,
} from "./client.js";
export {
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  loadConfig,
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  parseTimeoutMs,
  type AnythingLLMConfig,
  type LoadConfigOptions,
} from "./config.js";
export {
  isUnexpandedTemplate,
  parseAllowedWorkspaces,
  redactSecrets,
  sanitizeEnvValue,
  SecurityValidationError,
  validateBaseUrl,
  validateFolderName,
  validateWorkspaceSlug,
  WorkspaceAccessDeniedError,
  WorkspaceAcl,
} from "./security.js";
export {
  createAnythingLLMServer,
  SERVER_NAME,
  SERVER_VERSION,
  wireAnythingLLMPromptHandlers,
} from "./server.js";
export {
  ANYTHINGLLM_PROMPT_DEFINITIONS,
  ANYTHINGLLM_TOOL_SCHEMAS,
  AnythingLLMPromptError,
  getAnythingLLMPromptResult,
} from "./tool-schemas.js";
