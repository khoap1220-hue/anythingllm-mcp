import type { AnythingLLMConfig } from "./config.js";
export declare const VALID_CHAT_MODES: readonly ["automatic", "chat", "query"];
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
export declare class AnythingLLMApiError extends Error {
    readonly status: number;
    readonly endpoint: string;
    constructor(status: number, endpoint: string, message: string);
}
export declare class AnythingLLMClient {
    private readonly baseUrl;
    private readonly apiKey;
    private readonly workspaceAcl;
    private readonly timeoutMs;
    private readonly fetchImpl;
    constructor(config: AnythingLLMConfig, fetchImpl?: typeof fetch);
    sanitizeError(error: unknown): string;
    assertConfigured(): void;
    private requestJson;
    private extractErrorDetail;
    listWorkspaces(): Promise<ListWorkspacesResult>;
    getWorkspace(slug: string): Promise<GetWorkspaceResult>;
    chatWorkspace(params: ChatWorkspaceParams): Promise<ChatWorkspaceResult>;
    vectorSearchWorkspace(params: VectorSearchParams): Promise<VectorSearchResult>;
    listDocuments(params?: ListDocumentsParams): Promise<ListDocumentsResult>;
}
