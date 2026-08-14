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

  async remove(key: string): Promise<void> {
    await this.client.removeObject(this.bucket, key).catch(() => undefined);
  }
}
