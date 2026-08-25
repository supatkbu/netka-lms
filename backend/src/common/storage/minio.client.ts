import { Injectable } from "@nestjs/common";
import { Client } from "minio";

/**
 * Thin wrapper around MinIO's S3-compatible client — every content-file
 * upload/download/replace/delete in ContentService goes through here
 * instead of touching the `minio` package directly, same reasoning as
 * MoodleClient for Moodle's Web Service API.
 */
@Injectable()
export class MinioStorageClient {
  private readonly bucket = process.env.MINIO_BUCKET || "netka-content";
  private readonly client = new Client({
    endPoint: process.env.MINIO_ENDPOINT || "minio",
    port: Number(process.env.MINIO_PORT) || 9000,
    useSSL: false,
    accessKey: process.env.MINIO_ACCESS_KEY || "",
    secretKey: process.env.MINIO_SECRET_KEY || "",
  });

  // Separate client used ONLY to SIGN presigned URLs (see getPresignedUrl
  // below) — deliberately points at MINIO_PUBLIC_* (the address the
  // BROWSER can reach directly, e.g. localhost:9000), not
  // MINIO_ENDPOINT/MINIO_PORT above (the Docker-network-internal
  // "minio:9000" this backend uses for every other operation here). A
  // presigned URL embeds this endpoint directly in its signed query
  // string, so signing against the internal hostname would hand the
  // browser a URL it can never resolve.
  //
  // 2026-08-17 (found during real browser/live-session verification, not
  // just curl-to-MinIO black-box checks): the comment here used to claim
  // presigning "never actually connects anywhere" — that's only true if
  // `region` is set on the Client. Without it, minio-js's
  // presignedGetObject() calls getBucketRegionAsync(), which DOES make a
  // real HTTP request to this client's own endPoint (MINIO_PUBLIC_ENDPOINT,
  // "localhost" by default) to look up the bucket's region before signing.
  // From inside the backend container "localhost" is the container itself,
  // not the `minio` service, so that lookup hit ECONNREFUSED and every
  // presigned-url request 500'd — reproduced live via an authenticated
  // request through the real /content-files/:id/presigned-url endpoint.
  // Setting `region` explicitly (MinIO's server-side default, unless
  // MINIO_REGION is configured on the `minio` service — it isn't here)
  // makes getBucketRegionAsync short-circuit and return it directly
  // (`if (this.region) return this.region`), so presigning goes back to
  // being pure local HMAC signing with no network round-trip, matching
  // what the comment always intended.
  private readonly publicClient = new Client({
    endPoint: process.env.MINIO_PUBLIC_ENDPOINT || "localhost",
    port: Number(process.env.MINIO_PUBLIC_PORT) || 9000,
    useSSL: process.env.MINIO_PUBLIC_USE_SSL === "true",
    accessKey: process.env.MINIO_ACCESS_KEY || "",
    secretKey: process.env.MINIO_SECRET_KEY || "",
    region: process.env.MINIO_REGION || "us-east-1",
  });

  private async ensureBucket(): Promise<void> {
    const exists = await this.client.bucketExists(this.bucket).catch(() => false);
    if (!exists) await this.client.makeBucket(this.bucket);
  }

  async upload(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    await this.ensureBucket();
    await this.client.putObject(this.bucket, key, buffer, buffer.length, {
      "Content-Type": mimeType || "application/octet-stream",
    });
  }

  async getStream(key: string): Promise<NodeJS.ReadableStream> {
    return this.client.getObject(this.bucket, key);
  }

  // HTTP Range support (video seeking/scrubbing in the <video> player) —
  // `length` is a byte COUNT (end - start + 1), matching MinIO's
  // getPartialObject signature, not the byte offset of the range's end.
  // Uses MinIO's S3-compatible partial-read (an S3 GetObject with a Range
  // header under the hood) so only the requested slice is pulled from
  // storage instead of the whole object, same as the browser only asked
  // for a slice over HTTP.
  async getPartialStream(key: string, offset: number, length: number): Promise<NodeJS.ReadableStream> {
    return this.client.getPartialObject(this.bucket, key, offset, length);
  }

  // Real object size straight from MinIO (S3 HEAD-equivalent), not
  // ContentFile.fileSizeBytes — that DB column is only ever set once, at
  // upload time, from the size the browser reported for the original
  // file; Range math (Content-Range/Content-Length/416 bounds-checking)
  // needs the size of the object as it actually is in storage right now.
  async statSize(key: string): Promise<number> {
    const stat = await this.client.statObject(this.bucket, key);
    return stat.size;
  }

  async remove(key: string): Promise<void> {
    await this.client.removeObject(this.bucket, key).catch(() => undefined);
  }

  // Presigned GET URL — lets the browser fetch an object DIRECTLY from
  // MinIO (which handles HTTP Range requests natively, correctly, for real
  // <video> seeking/scrubbing, and isn't a single Node process's event
  // loop) instead of every byte being proxied through this backend. Access
  // control still happens exactly once, at the moment this URL is
  // generated (see ContentController's assertContentAccess call right
  // before this) — the URL itself is short-lived (expirySeconds) and
  // cryptographically signed, so a leaked URL only exposes that one object
  // for a limited window, not the whole bucket or account.
  async getPresignedUrl(key: string, expirySeconds: number, respHeaders?: Record<string, string>): Promise<string> {
    return this.publicClient.presignedGetObject(this.bucket, key, expirySeconds, respHeaders);
  }
}
