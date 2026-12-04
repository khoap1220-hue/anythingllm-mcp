import {
  isUnexpandedTemplate,
  parseAllowedWorkspaces,
  sanitizeEnvValue,
  SecurityValidationError,
  validateBaseUrl,
  WorkspaceAcl,
} from "./security.js";

// eslint-disable-next-line no-control-regex
const HEADER_UNSAFE_REGEX = /[\r\n\u0000-\u001f\u007f]/;

export const DEFAULT_BASE_URL = "http://127.0.0.1:3001";
export const DEFAULT_TIMEOUT_MS = 30_000;
export const MIN_TIMEOUT_MS = 1_000;
export const MAX_TIMEOUT_MS = 300_000;

export interface AnythingLLMConfig {
  baseUrl: string;
  apiKey: string;
  workspaceAcl: WorkspaceAcl;
  timeoutMs: number;
}

export interface LoadConfigOptions {
  allowMissingApiKey?: boolean | undefined;
}

export function parseTimeoutMs(rawTimeout: string | undefined): number {
  const cleaned = sanitizeEnvValue(rawTimeout);
  if (cleaned === undefined) {
    return DEFAULT_TIMEOUT_MS;
  }

  const parsed = Number(cleaned);
  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_TIMEOUT_MS ||
    parsed > MAX_TIMEOUT_MS
  ) {
    throw new SecurityValidationError(
      "INVALID_TIMEOUT",
      `ANYTHINGLLM_TIMEOUT_MS must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`,
    );
  }

  return parsed;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: LoadConfigOptions = {},
): AnythingLLMConfig {
  const baseUrl = validateBaseUrl(
    sanitizeEnvValue(env.ANYTHINGLLM_BASE_URL) ?? DEFAULT_BASE_URL,
  );

  const trimmedApiKey = env.ANYTHINGLLM_API_KEY?.trim() ?? "";
  const rawApiKey =
    trimmedApiKey.length === 0 || isUnexpandedTemplate(trimmedApiKey)
      ? ""
      : trimmedApiKey;

  if (rawApiKey.length === 0) {
    if (!options.allowMissingApiKey) {
      throw new SecurityValidationError(
        "MISSING_API_KEY",
        "ANYTHINGLLM_API_KEY is required (Settings -> Tools -> Developer API in AnythingLLM).",
      );
    }
  } else if (HEADER_UNSAFE_REGEX.test(rawApiKey) || /\s/.test(rawApiKey)) {
    throw new SecurityValidationError(
      "INVALID_API_KEY",
      "ANYTHINGLLM_API_KEY must not contain whitespace or control characters.",
    );
  }

  const workspaceAcl = parseAllowedWorkspaces(
    env.ANYTHINGLLM_ALLOWED_WORKSPACES,
  );
  const timeoutMs = parseTimeoutMs(env.ANYTHINGLLM_TIMEOUT_MS);

  return {
    baseUrl,
    apiKey: rawApiKey,
    workspaceAcl,
    timeoutMs,
  };
}
