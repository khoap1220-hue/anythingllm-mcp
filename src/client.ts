import type { AnythingLLMConfig } from "./config.js";
import {
  redactSecrets,
  SecurityValidationError,
  validateFolderName,
  validateWorkspaceSlug,
  WorkspaceAcl,
} from "./security.js";

export const VALID_CHAT_MODES = ["automatic", "chat", "query"] as const;
export type ChatMode = (typeof VALID_CHAT_MODES)[number];

export interface WorkspaceSummary {
  id?: number;
  name?: string;
  slug: string;
  createdAt?: string;
  lastUpdatedAt?: string;
  openAiTemp?: number | null;
  openAiHistory?: number;
  openAiPrompt?: string | null;
  documents?: unknown[];
  threads?: unknown[];
  [key: string]: unknown;
}

export interface ListWorkspacesResult {
  workspaces: WorkspaceSummary[];
  aclRestricted: boolean;
}

export interface GetWorkspaceResult {
  found: boolean;
  slug: string;
  workspace: WorkspaceSummary | null;
}

export interface ChatWorkspaceParams {
  slug: string;
  message: string;
  mode?: ChatMode;
  sessionId?: string;
  reset?: boolean;
}

export interface ChatWorkspaceResult {
  id?: string;
  type?: string;
  textResponse: string | null;
  sources?: unknown[];
  close?: boolean;
  error?: string | null;
  [key: string]: unknown;
}

export interface VectorSearchParams {
  slug: string;
  query: string;
  topN?: number;
  scoreThreshold?: number;
}

export interface VectorSearchResultItem {
  id?: string;
  text?: string;
  metadata?: Record<string, unknown>;
  distance?: number;
  score?: number;
  [key: string]: unknown;
}

export interface VectorSearchResult {
  results: VectorSearchResultItem[];
  message?: string;
}

export interface ListDocumentsParams {
  folder?: string;
  offset?: number;
  limit?: number | "all";
}

export type ListDocumentsResult = Record<string, unknown>;

export class AnythingLLMApiError extends Error {
  public readonly status: number;
  public readonly endpoint: string;

  constructor(status: number, endpoint: string, message: string) {
    super(message);
    this.name = "AnythingLLMApiError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

export class AnythingLLMClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly workspaceAcl: WorkspaceAcl;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(
    config: AnythingLLMConfig,
    fetchImpl: typeof fetch = globalThis.fetch,
  ) {
    this.baseUrl = config.baseUrl;
    this.apiKey = config.apiKey;
    this.workspaceAcl = config.workspaceAcl;
    this.timeoutMs = config.timeoutMs;
    this.fetchImpl = fetchImpl;
  }

  public sanitizeError(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    return redactSecrets(raw, this.apiKey ? [this.apiKey] : []);
  }

  public assertConfigured(): void {
    if (!this.apiKey) {
      throw new SecurityValidationError(
        "MISSING_API_KEY",
        "Configuration required: set ANYTHINGLLM_API_KEY in your MCP client config (Settings -> Tools -> Developer API in AnythingLLM).",
      );
    }
  }

  private async requestJson<T>(
    method: "GET" | "POST",
    apiPath: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    this.assertConfigured();
    const url = `${this.baseUrl}${apiPath}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
      "User-Agent": "anythingllm-mcp/0.1.1",
    };

    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, init);
    } catch (error) {
      const safeDetail = this.sanitizeError(error);
      throw new AnythingLLMApiError(
        0,
        apiPath,
        `Network request failed for ${method} ${apiPath}: ${safeDetail}`,
      );
    }

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText.length > 0) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        if (response.ok) {
          throw new AnythingLLMApiError(
            response.status,
            apiPath,
            `Invalid JSON response from AnythingLLM (${method} ${apiPath}).`,
          );
        }
      }
    }

    if (!response.ok) {
      const detail = this.extractErrorDetail(parsed, rawText, response.statusText);
      throw new AnythingLLMApiError(
        response.status,
        apiPath,
        `AnythingLLM API error (${response.status}) on ${method} ${apiPath}: ${detail}`,
      );
    }

    return (parsed ?? {}) as T;
  }

  private extractErrorDetail(
    parsed: unknown,
    rawText: string,
    statusText: string,
  ): string {
    let message = statusText || "Request failed";
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      if (typeof record.error === "string" && record.error.length > 0) {
        message = record.error;
      } else if (
        typeof record.message === "string" &&
        record.message.length > 0
      ) {
        message = record.message;
      }
    } else if (rawText.trim().length > 0) {
      message = rawText.trim().slice(0, 300);
    }
    return redactSecrets(message, [this.apiKey]);
  }

  public async listWorkspaces(): Promise<ListWorkspacesResult> {
    const payload = await this.requestJson<{ workspaces?: WorkspaceSummary[] }>(
      "GET",
      "/api/v1/workspaces",
    );
    const rawList = Array.isArray(payload.workspaces) ? payload.workspaces : [];
    const filtered = this.workspaceAcl.filterWorkspaces(rawList);
    return {
      workspaces: filtered,
      aclRestricted: this.workspaceAcl.restricted,
    };
  }

  public async getWorkspace(slug: string): Promise<GetWorkspaceResult> {
    const validSlug = validateWorkspaceSlug(slug);
    this.workspaceAcl.assertAllowed(validSlug);

    const payload = await this.requestJson<{
      workspace?: WorkspaceSummary[] | WorkspaceSummary | null;
    }>("GET", `/api/v1/workspace/${encodeURIComponent(validSlug)}`);

    let resolved: WorkspaceSummary | null = null;
    if (Array.isArray(payload.workspace)) {
      resolved = payload.workspace[0] ?? null;
    } else if (payload.workspace && typeof payload.workspace === "object") {
      resolved = payload.workspace;
    }

    return {
      found: resolved !== null,
      slug: validSlug,
      workspace: resolved,
    };
  }

  public async chatWorkspace(
    params: ChatWorkspaceParams,
  ): Promise<ChatWorkspaceResult> {
    const validSlug = validateWorkspaceSlug(params.slug);
    this.workspaceAcl.assertAllowed(validSlug);

    const requestBody: Record<string, unknown> = {
      message: params.message,
    };
    if (params.mode !== undefined) {
      requestBody.mode = params.mode;
    }
    if (params.sessionId !== undefined) {
      requestBody.sessionId = params.sessionId;
    }
    if (params.reset !== undefined) {
      requestBody.reset = params.reset;
    }

    return this.requestJson<ChatWorkspaceResult>(
      "POST",
      `/api/v1/workspace/${encodeURIComponent(validSlug)}/chat`,
      requestBody,
    );
  }

  public async vectorSearchWorkspace(
    params: VectorSearchParams,
  ): Promise<VectorSearchResult> {
    const validSlug = validateWorkspaceSlug(params.slug);
    this.workspaceAcl.assertAllowed(validSlug);

    const requestBody: Record<string, unknown> = {
      query: params.query,
    };
    if (params.topN !== undefined) {
      requestBody.topN = params.topN;
    }
    if (params.scoreThreshold !== undefined) {
      requestBody.scoreThreshold = params.scoreThreshold;
    }

    const payload = await this.requestJson<VectorSearchResult>(
      "POST",
      `/api/v1/workspace/${encodeURIComponent(validSlug)}/vector-search`,
      requestBody,
    );

    const result: VectorSearchResult = {
      results: Array.isArray(payload.results) ? payload.results : [],
    };
    if (typeof payload.message === "string") {
      result.message = payload.message;
    }
    return result;
  }

  public async listDocuments(
    params: ListDocumentsParams = {},
  ): Promise<ListDocumentsResult> {
    const query = new URLSearchParams();

    if (params.folder !== undefined) {
      const validFolder = validateFolderName(params.folder);
      query.set("folder", validFolder);
      if (params.offset !== undefined) {
        query.set("offset", String(params.offset));
      }
      if (params.limit !== undefined) {
        query.set("limit", String(params.limit));
      }
    }

    const suffix = query.toString();
    const apiPath =
      suffix.length > 0 ? `/api/v1/documents?${suffix}` : "/api/v1/documents";

    return this.requestJson<ListDocumentsResult>("GET", apiPath);
  }
}
