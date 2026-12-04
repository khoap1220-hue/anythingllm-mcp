import { describe, expect, it } from "vitest";
import {
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  loadConfig,
  parseTimeoutMs,
} from "../src/config.js";
import {
  isUnexpandedTemplate,
  parseAllowedWorkspaces,
  redactSecrets,
  sanitizeEnvValue,
  SecurityValidationError,
  validateBaseUrl,
  validateFolderName,
  validateWorkspaceSlug,
  WorkspaceAccessDeniedError,
} from "../src/security.js";

describe("validateBaseUrl", () => {
  it("normalizes trailing slashes and strips trailing /api or /api/v1", () => {
    expect(validateBaseUrl("http://localhost:3001/")).toBe(
      "http://localhost:3001",
    );
    expect(validateBaseUrl("https://llm.example.com/api/")).toBe(
      "https://llm.example.com",
    );
    expect(validateBaseUrl("https://llm.example.com/api/v1")).toBe(
      "https://llm.example.com",
    );
    expect(validateBaseUrl("https://llm.example.com/custom-prefix/api/v1/")).toBe(
      "https://llm.example.com/custom-prefix",
    );
  });

  it("rejects non-http(s) protocols", () => {
    expect(() => validateBaseUrl("file:///etc/passwd")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("ftp://example.com")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("javascript:alert(1)")).toThrow(
      SecurityValidationError,
    );
  });

  it("rejects embedded credentials, query strings, hashes, and traversal", () => {
    expect(() => validateBaseUrl("https://user:pass@example.com")).toThrow(
      /credentials/i,
    );
    expect(() => validateBaseUrl("https://example.com?foo=bar")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("https://example.com#section")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("https://example.com/../secret")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("https://example.com/%2e%2e/secret")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateBaseUrl("http://localhost:3001\r\nX-Inject: 1")).toThrow(
      SecurityValidationError,
    );
  });
});

describe("validateWorkspaceSlug & validateFolderName", () => {
  it("accepts clean workspace slugs", () => {
    expect(validateWorkspaceSlug("architecture")).toBe("architecture");
    expect(validateWorkspaceSlug("team_a-docs.v2")).toBe("team_a-docs.v2");
  });

  it("rejects path traversal, slashes, percent encoding, and whitespace in slugs", () => {
    const badSlugs = [
      "",
      "..",
      "../admin",
      "team/sub",
      "team\\sub",
      "%2e%2e",
      ".hidden",
      "space slug",
      "slug\nheader",
    ];
    for (const bad of badSlugs) {
      expect(() => validateWorkspaceSlug(bad)).toThrow(SecurityValidationError);
    }
  });

  it("accepts clean folder names and rejects path traversal folders", () => {
    expect(validateFolderName("custom-documents")).toBe("custom-documents");
    expect(validateFolderName("Team Runbooks")).toBe("Team Runbooks");
    expect(() => validateFolderName("../secrets")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateFolderName("dir/nested")).toThrow(
      SecurityValidationError,
    );
    expect(() => validateFolderName("dir%2fnested")).toThrow(
      SecurityValidationError,
    );
  });
});

describe("WorkspaceAcl & parseAllowedWorkspaces", () => {
  it("remains unrestricted when env var is undefined", () => {
    const acl = parseAllowedWorkspaces(undefined);
    expect(acl.restricted).toBe(false);
    expect(acl.isAllowed("any-workspace")).toBe(true);
    expect(() => acl.assertAllowed("any-workspace")).not.toThrow();
  });

  it("enforces CSV allowlist and filters workspace lists", () => {
    const acl = parseAllowedWorkspaces("architecture, runbooks , ");
    expect(acl.restricted).toBe(true);
    expect(acl.getAllowedSlugs()).toEqual(["architecture", "runbooks"]);
    expect(acl.isAllowed("architecture")).toBe(true);
    expect(acl.isAllowed("hr-private")).toBe(false);
    expect(() => acl.assertAllowed("hr-private")).toThrow(
      WorkspaceAccessDeniedError,
    );

    const filtered = acl.filterWorkspaces([
      { slug: "architecture", name: "Arch" },
      { slug: "hr-private", name: "HR" },
      { slug: "runbooks", name: "Runbooks" },
    ]);
    expect(filtered.map((w) => w.slug)).toEqual(["architecture", "runbooks"]);
  });

  it("fails closed when ANYTHINGLLM_ALLOWED_WORKSPACES is explicitly empty", () => {
    const acl = parseAllowedWorkspaces("   ");
    expect(acl.restricted).toBe(true);
    expect(acl.getAllowedSlugs()).toEqual([]);
    expect(acl.isAllowed("architecture")).toBe(false);
    expect(() => acl.assertAllowed("architecture")).toThrow(
      WorkspaceAccessDeniedError,
    );
  });

  it("rejects traversal tokens inside ANYTHINGLLM_ALLOWED_WORKSPACES", () => {
    expect(() => parseAllowedWorkspaces("ok-slug,../bad")).toThrow(
      SecurityValidationError,
    );
  });
});

describe("redactSecrets", () => {
  it("redacts raw secrets, URL-encoded secrets, Bearer tokens, and Authorization headers", () => {
    const secret = "SK-super+secret/key=999";
    const sample = [
      `Failed auth with ${secret}`,
      `Encoded=${encodeURIComponent(secret)}`,
      "Authorization: Bearer abc.def.ghi",
      "header Bearer xyz123_token",
      "api_key=leak_value_123",
    ].join(" | ");

    const redacted = redactSecrets(sample, [secret]);
    expect(redacted).not.toContain(secret);
    expect(redacted).not.toContain(encodeURIComponent(secret));
    expect(redacted).not.toContain("abc.def.ghi");
    expect(redacted).not.toContain("xyz123_token");
    expect(redacted).not.toContain("leak_value_123");
    expect(redacted).toContain("[REDACTED]");
  });
});

describe("loadConfig & parseTimeoutMs", () => {
  it("loads valid defaults and custom env vars", () => {
    const config = loadConfig({
      ANYTHINGLLM_API_KEY: "test_key_123",
    });
    expect(config.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(config.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);
    expect(config.workspaceAcl.restricted).toBe(false);
  });

  it("rejects missing API key and header-injection characters", () => {
    expect(() => loadConfig({})).toThrow(SecurityValidationError);
    expect(() =>
      loadConfig({ ANYTHINGLLM_API_KEY: "key\r\nX-Evil: true" }),
    ).toThrow(SecurityValidationError);
    expect(() => loadConfig({ ANYTHINGLLM_API_KEY: "key with space" })).toThrow(
      SecurityValidationError,
    );
  });

  it("validates timeout bounds", () => {
    expect(parseTimeoutMs("5000")).toBe(5000);
    expect(() => parseTimeoutMs("500")).toThrow(SecurityValidationError);
    expect(() => parseTimeoutMs("999999")).toThrow(SecurityValidationError);
    expect(() => parseTimeoutMs("not-a-number")).toThrow(
      SecurityValidationError,
    );
  });

  it("treats unexpanded ${user_config.*} templates and empty env vars as unset during lazy startup", () => {
    expect(isUnexpandedTemplate("${user_config.anythingllm_base_url}")).toBe(
      true,
    );
    expect(isUnexpandedTemplate("${ANYTHINGLLM_URL}")).toBe(true);
    expect(isUnexpandedTemplate("http://127.0.0.1:3001")).toBe(false);
    expect(sanitizeEnvValue("${user_config.anythingllm_api_key}")).toBeUndefined();
    expect(sanitizeEnvValue("   ")).toBeUndefined();

    const lazyCfg = loadConfig(
      {
        ANYTHINGLLM_BASE_URL: "${user_config.anythingllm_base_url}",
        ANYTHINGLLM_API_KEY: "${user_config.anythingllm_api_key}",
        ANYTHINGLLM_ALLOWED_WORKSPACES:
          "${user_config.anythingllm_allowed_workspaces}",
        ANYTHINGLLM_TIMEOUT_MS: "${user_config.anythingllm_timeout_ms}",
      },
      { allowMissingApiKey: true },
    );
    expect(lazyCfg.baseUrl).toBe("http://127.0.0.1:3001");
    expect(lazyCfg.apiKey).toBe("");
    expect(lazyCfg.workspaceAcl.restricted).toBe(false);
    expect(lazyCfg.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);

    expect(() =>
      loadConfig(
        { ANYTHINGLLM_BASE_URL: "ftp://evil.example.com" },
        { allowMissingApiKey: true },
      ),
    ).toThrow(SecurityValidationError);
  });
});
