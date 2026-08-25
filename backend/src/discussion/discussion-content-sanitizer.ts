import { BadRequestException } from "@nestjs/common";
import { basename } from "path";

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG = /<\/?[a-z][^>]*>/gi;
const DANGEROUS_PROTOCOL = /(?:javascript|vbscript|data)\s*:/gi;

export function sanitizeDiscussionText(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.normalize("NFKC").replace(CONTROL_CHARACTERS, "").replace(HTML_TAG, "").replace(DANGEROUS_PROTOCOL, "");
  const clean = normalized.trim();
  if (!clean) throw new BadRequestException(`${field} ต้องมีข้อความที่ปลอดภัย`);
  return clean;
}

export function sanitizeDiscussionFileName(value: string): string {
  const safeBase = basename(value.normalize("NFKC"))
    .replace(CONTROL_CHARACTERS, "")
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(DANGEROUS_PROTOCOL, "")
    .trim();
  if (!safeBase || safeBase === "." || safeBase === "..") {
    throw new BadRequestException("ชื่อไฟล์แนบไม่ถูกต้อง");
  }
  return safeBase.slice(0, 180);
}
