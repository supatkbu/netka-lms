// Rule 4 — best-effort, pattern-based text scan. Deliberately disclosed as
// a real but bounded mechanism: this can only see the text/filenames the
// caller actually sends, not the contents of an uploaded image (no OCR/DLP
// pipeline exists anywhere in this app), so it's a genuine guard, not a
// guarantee. On a match, the caller must resubmit with confirmedSensitiveReview
// = true — a real two-step confirmation, not a client-only popup.
const SECRET_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: "AWS access key", pattern: /AKIA[0-9A-Z]{16}/ },
  { label: "private key header", pattern: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: "generic API key/token near a secret keyword", pattern: /(api[_-]?key|secret|token|password|passwd)\s*[:=]\s*['"]?[A-Za-z0-9_\-\.]{12,}/i },
  { label: "Thai national ID pattern", pattern: /\b\d-\d{4}-\d{5}-\d{2}-\d\b/ },
  { label: "bearer token", pattern: /Bearer\s+[A-Za-z0-9\-_.]{20,}/ },
  { label: "connection string with embedded credentials", pattern: /(mongodb|postgres|mysql|redis):\/\/[^:\s]+:[^@\s]+@/i },
];

const SENSITIVE_FILENAME_HINTS = ["password", "secret", "private", "key", "token", "credential", ".pem", ".env"];

export function scanTextForSecrets(text: string): string[] {
  const warnings: string[] = [];
  for (const { label, pattern } of SECRET_PATTERNS) {
    if (pattern.test(text)) warnings.push(`พบรูปแบบที่อาจเป็นข้อมูลสำคัญ: ${label} — กรุณาตรวจสอบและปิดข้อมูลนี้ก่อนโพสต์`);
  }
  return warnings;
}

export function filenameLooksSensitive(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SENSITIVE_FILENAME_HINTS.some((hint) => lower.includes(hint));
}
