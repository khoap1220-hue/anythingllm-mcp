const SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const FOLDER_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,127}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const UNEXPANDED_TEMPLATE_REGEX = /^\$\{.*\}$/;

export function isUnexpandedTemplate(rawValue: string): boolean {
  const trimmed = rawValue.trim();
  return (
    UNEXPANDED_TEMPLATE_REGEX.test(trimmed) ||
    trimmed.includes("${user_config.")
  );
}

export function sanitizeEnvValue(
  rawValue: string | undefined,
): string | undefined {
  if (rawValue === undefined) {
    return undefined;
  }
  const trimmed = rawValue.trim();
  if (trimmed.length === 0 || isUnexpandedTemplate(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export class SecurityValidationError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SecurityValidationError";
    this.code = code;
  }
}

export class WorkspaceAccessDeniedError extends Error {
  public readonly slug: string;

  constructor(slug: string) {
    super(
      `Workspace "${slug}" is not permitted by ANYTHINGLLM_ALLOWED_WORKSPACES.`,
    );
    this.name = "WorkspaceAccessDeniedError";
    this.slug = slug;
  }
}

export function validateBaseUrl(rawUrl: string): string {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      "ANYTHINGLLM_BASE_URL must be a non-empty http:// or https:// URL.",
    );
  }

  const trimmed = rawUrl.trim();
  if (CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      "ANYTHINGLLM_BASE_URL must not contain control characters.",
    );
  }

  if (/(?:^|[/\\])\.\.(?:[/\\]|$)/.test(trimmed) || /%2e/i.test(trimmed)) {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      "ANYTHINGLLM_BASE_URL path must not contain path traversal segments.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      `Invalid ANYTHINGLLM_BASE_URL: "${trimmed}".`,
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SecurityValidationError(
      "UNSUPPORTED_PROTOCOL",
      `ANYTHINGLLM_BASE_URL must use http: or https: (received "${parsed.protocol}").`,
    );
  }

  if (parsed.username !== "" || parsed.password !== "") {
    throw new SecurityValidationError(
      "CREDENTIALS_IN_URL",
      "ANYTHINGLLM_BASE_URL must not include embedded credentials.",
    );
  }

  if (parsed.search !== "" || parsed.hash !== "") {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      "ANYTHINGLLM_BASE_URL must not contain query parameters or fragments.",
    );
  }

  if (parsed.pathname.includes("..")) {
    throw new SecurityValidationError(
      "INVALID_BASE_URL",
      "ANYTHINGLLM_BASE_URL path must not contain path traversal segments.",
    );
  }

  let normalizedPath = parsed.pathname.replace(/\/+$/, "");
  if (normalizedPath.endsWith("/api/v1")) {
    normalizedPath = normalizedPath.slice(0, -"/api/v1".length);
  } else if (normalizedPath.endsWith("/api")) {
    normalizedPath = normalizedPath.slice(0, -"/api".length);
  }

  return `${parsed.origin}${normalizedPath}`;
}

export function validateWorkspaceSlug(rawSlug: string): string {
  if (typeof rawSlug !== "string" || rawSlug.length === 0) {
    throw new SecurityValidationError(
      "INVALID_SLUG",
      "Workspace slug must be a non-empty string.",
    );
  }

  if (
    CONTROL_CHAR_REGEX.test(rawSlug) ||
    rawSlug.includes("..") ||
    rawSlug.includes("/") ||
    rawSlug.includes("\\") ||
    rawSlug.includes("%") ||
    !SLUG_REGEX.test(rawSlug)
  ) {
    throw new SecurityValidationError(
      "INVALID_SLUG",
      `Invalid workspace slug "${rawSlug}". Slugs must match ${SLUG_REGEX.source} without path traversal sequences.`,
    );
  }

  return rawSlug;
}

export function validateFolderName(rawFolder: string): string {
  if (typeof rawFolder !== "string" || rawFolder.length === 0) {
    throw new SecurityValidationError(
      "INVALID_FOLDER",
      "Folder name must be a non-empty string.",
    );
  }

  if (
    CONTROL_CHAR_REGEX.test(rawFolder) ||
    rawFolder.includes("..") ||
    rawFolder.includes("/") ||
    rawFolder.includes("\\") ||
    rawFolder.includes("%") ||
    !FOLDER_REGEX.test(rawFolder)
  ) {
    throw new SecurityValidationError(
      "INVALID_FOLDER",
      `Invalid folder name "${rawFolder}". Folder names must not contain path separators or traversal sequences.`,
    );
  }

  return rawFolder;
}

export class WorkspaceAcl {
  public readonly restricted: boolean;
  private readonly allowedSlugs: ReadonlySet<string>;

  constructor(restricted: boolean, allowedSlugs: Iterable<string> = []) {
    this.restricted = restricted;
    this.allowedSlugs = new Set(allowedSlugs);
  }

  public getAllowedSlugs(): string[] {
    return Array.from(this.allowedSlugs);
  }

  public isAllowed(slug: string): boolean {
    if (!this.restricted) {
      return true;
    }
    return this.allowedSlugs.has(slug);
  }

  public assertAllowed(slug: string): void {
    const validSlug = validateWorkspaceSlug(slug);
    if (!this.isAllowed(validSlug)) {
      throw new WorkspaceAccessDeniedError(validSlug);
    }
  }

  public filterWorkspaces<T extends { slug?: unknown }>(workspaces: T[]): T[] {
    if (!this.restricted) {
      return workspaces;
    }
    return workspaces.filter(
      (workspace) =>
        typeof workspace.slug === "string" &&
        this.allowedSlugs.has(workspace.slug),
    );
  }
}

export function parseAllowedWorkspaces(
  rawAllowlist: string | undefined,
): WorkspaceAcl {
  if (rawAllowlist === undefined || isUnexpandedTemplate(rawAllowlist)) {
    return new WorkspaceAcl(false);
  }

  const tokens = rawAllowlist
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const validated = tokens.map((token) => validateWorkspaceSlug(token));
  return new WorkspaceAcl(true, validated);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function redactSecrets(
  text: string,
  secrets: readonly string[] = [],
): string {
  let sanitized = text;

  for (const secret of secrets) {
    if (typeof secret !== "string" || secret.length === 0) {
      continue;
    }
    sanitized = sanitized.replace(
      new RegExp(escapeRegExp(secret), "g"),
      "[REDACTED]",
    );
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      sanitized = sanitized.replace(
        new RegExp(escapeRegExp(encoded), "g"),
        "[REDACTED]",
      );
    }
  }

  sanitized = sanitized.replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]");
  sanitized = sanitized.replace(
    /\bAuthorization\s*:\s*[^\r\n;,"}]+/gi,
    "Authorization: [REDACTED]",
  );
  sanitized = sanitized.replace(
    /\b(api[_-]?key|token)\s*([=:])\s*["']?[^\s&"',;}\]]+["']?/gi,
    "$1$2[REDACTED]",
  );

  return sanitized;
}
