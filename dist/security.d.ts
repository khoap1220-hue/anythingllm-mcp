export declare function isUnexpandedTemplate(rawValue: string): boolean;
export declare function sanitizeEnvValue(rawValue: string | undefined): string | undefined;
export declare class SecurityValidationError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare class WorkspaceAccessDeniedError extends Error {
    readonly slug: string;
    constructor(slug: string);
}
export declare function validateBaseUrl(rawUrl: string): string;
export declare function validateWorkspaceSlug(rawSlug: string): string;
export declare function validateFolderName(rawFolder: string): string;
export declare class WorkspaceAcl {
    readonly restricted: boolean;
    private readonly allowedSlugs;
    constructor(restricted: boolean, allowedSlugs?: Iterable<string>);
    getAllowedSlugs(): string[];
    isAllowed(slug: string): boolean;
    assertAllowed(slug: string): void;
    filterWorkspaces<T extends {
        slug?: unknown;
    }>(workspaces: T[]): T[];
}
export declare function parseAllowedWorkspaces(rawAllowlist: string | undefined): WorkspaceAcl;
export declare function redactSecrets(text: string, secrets?: readonly string[]): string;
