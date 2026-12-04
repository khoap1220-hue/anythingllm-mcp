import { WorkspaceAcl } from "./security.js";
export declare const DEFAULT_BASE_URL = "http://127.0.0.1:3001";
export declare const DEFAULT_TIMEOUT_MS = 30000;
export declare const MIN_TIMEOUT_MS = 1000;
export declare const MAX_TIMEOUT_MS = 300000;
export interface AnythingLLMConfig {
    baseUrl: string;
    apiKey: string;
    workspaceAcl: WorkspaceAcl;
    timeoutMs: number;
}
export interface LoadConfigOptions {
    allowMissingApiKey?: boolean | undefined;
}
export declare function parseTimeoutMs(rawTimeout: string | undefined): number;
export declare function loadConfig(env?: NodeJS.ProcessEnv, options?: LoadConfigOptions): AnythingLLMConfig;
