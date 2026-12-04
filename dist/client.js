import { redactSecrets, SecurityValidationError, validateFolderName, validateWorkspaceSlug, } from "./security.js";
export const VALID_CHAT_MODES = ["automatic", "chat", "query"];
export class AnythingLLMApiError extends Error {
    status;
    endpoint;
    constructor(status, endpoint, message) {
        super(message);
        this.name = "AnythingLLMApiError";
        this.status = status;
        this.endpoint = endpoint;
    }
}
export class AnythingLLMClient {
    baseUrl;
    apiKey;
    workspaceAcl;
    timeoutMs;
    fetchImpl;
    constructor(config, fetchImpl = globalThis.fetch) {
        this.baseUrl = config.baseUrl;
        this.apiKey = config.apiKey;
        this.workspaceAcl = config.workspaceAcl;
        this.timeoutMs = config.timeoutMs;
        this.fetchImpl = fetchImpl;
    }
    sanitizeError(error) {
        const raw = error instanceof Error ? error.message : String(error);
        return redactSecrets(raw, this.apiKey ? [this.apiKey] : []);
    }
    assertConfigured() {
        if (!this.apiKey) {
            throw new SecurityValidationError("MISSING_API_KEY", "Configuration required: set ANYTHINGLLM_API_KEY in your MCP client config (Settings -> Tools -> Developer API in AnythingLLM).");
        }
    }
    async requestJson(method, apiPath, body) {
        this.assertConfigured();
        const url = `${this.baseUrl}${apiPath}`;
        const headers = {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: "application/json",
            "User-Agent": "anythingllm-mcp/0.1.1",
        };
        const init = {
            method,
            headers,
            signal: AbortSignal.timeout(this.timeoutMs),
        };
        if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            init.body = JSON.stringify(body);
        }
        let response;
        try {
            response = await this.fetchImpl(url, init);
        }
        catch (error) {
            const safeDetail = this.sanitizeError(error);
            throw new AnythingLLMApiError(0, apiPath, `Network request failed for ${method} ${apiPath}: ${safeDetail}`);
        }
        const rawText = await response.text();
        let parsed = null;
        if (rawText.length > 0) {
            try {
                parsed = JSON.parse(rawText);
            }
            catch {
                if (response.ok) {
                    throw new AnythingLLMApiError(response.status, apiPath, `Invalid JSON response from AnythingLLM (${method} ${apiPath}).`);
                }
            }
        }
        if (!response.ok) {
            const detail = this.extractErrorDetail(parsed, rawText, response.statusText);
            throw new AnythingLLMApiError(response.status, apiPath, `AnythingLLM API error (${response.status}) on ${method} ${apiPath}: ${detail}`);
        }
        return (parsed ?? {});
    }
    extractErrorDetail(parsed, rawText, statusText) {
        let message = statusText || "Request failed";
        if (parsed && typeof parsed === "object") {
            const record = parsed;
            if (typeof record.error === "string" && record.error.length > 0) {
                message = record.error;
            }
            else if (typeof record.message === "string" &&
                record.message.length > 0) {
                message = record.message;
            }
        }
        else if (rawText.trim().length > 0) {
            message = rawText.trim().slice(0, 300);
        }
        return redactSecrets(message, [this.apiKey]);
    }
    async listWorkspaces() {
        const payload = await this.requestJson("GET", "/api/v1/workspaces");
        const rawList = Array.isArray(payload.workspaces) ? payload.workspaces : [];
        const filtered = this.workspaceAcl.filterWorkspaces(rawList);
        return {
            workspaces: filtered,
            aclRestricted: this.workspaceAcl.restricted,
        };
    }
    async getWorkspace(slug) {
        const validSlug = validateWorkspaceSlug(slug);
        this.workspaceAcl.assertAllowed(validSlug);
        const payload = await this.requestJson("GET", `/api/v1/workspace/${encodeURIComponent(validSlug)}`);
        let resolved = null;
        if (Array.isArray(payload.workspace)) {
            resolved = payload.workspace[0] ?? null;
        }
        else if (payload.workspace && typeof payload.workspace === "object") {
            resolved = payload.workspace;
        }
        return {
            found: resolved !== null,
            slug: validSlug,
            workspace: resolved,
        };
    }
    async chatWorkspace(params) {
        const validSlug = validateWorkspaceSlug(params.slug);
        this.workspaceAcl.assertAllowed(validSlug);
        const requestBody = {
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
        return this.requestJson("POST", `/api/v1/workspace/${encodeURIComponent(validSlug)}/chat`, requestBody);
    }
    async vectorSearchWorkspace(params) {
        const validSlug = validateWorkspaceSlug(params.slug);
        this.workspaceAcl.assertAllowed(validSlug);
        const requestBody = {
            query: params.query,
        };
        if (params.topN !== undefined) {
            requestBody.topN = params.topN;
        }
        if (params.scoreThreshold !== undefined) {
            requestBody.scoreThreshold = params.scoreThreshold;
        }
        const payload = await this.requestJson("POST", `/api/v1/workspace/${encodeURIComponent(validSlug)}/vector-search`, requestBody);
        const result = {
            results: Array.isArray(payload.results) ? payload.results : [],
        };
        if (typeof payload.message === "string") {
            result.message = payload.message;
        }
        return result;
    }
    async listDocuments(params = {}) {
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
        const apiPath = suffix.length > 0 ? `/api/v1/documents?${suffix}` : "/api/v1/documents";
        return this.requestJson("GET", apiPath);
    }
}
//# sourceMappingURL=client.js.map