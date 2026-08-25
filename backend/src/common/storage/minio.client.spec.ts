const client = {
  bucketExists: jest.fn(), makeBucket: jest.fn(), putObject: jest.fn(),
  getObject: jest.fn(), removeObject: jest.fn(), presignedGetObject: jest.fn(),
};

jest.mock("minio", () => ({ Client: jest.fn(() => client) }));

import { MinioStorageClient } from "./minio.client";

describe("MinioStorageClient", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a missing bucket and uploads with content type", async () => {
    client.bucketExists.mockResolvedValue(false);
    client.makeBucket.mockResolvedValue(undefined);
    client.putObject.mockResolvedValue(undefined);
    const storage = new MinioStorageClient();
    await storage.upload("course/file.pdf", Buffer.from("test"), "application/pdf");
    expect(client.makeBucket).toHaveBeenCalledWith("netka-content");
    expect(client.putObject).toHaveBeenCalledWith("netka-content", "course/file.pdf", expect.any(Buffer), 4, { "Content-Type": "application/pdf" });
  });

  it("returns the download stream", async () => {
    const stream = { pipe: jest.fn() };
    client.getObject.mockResolvedValue(stream);
    await expect(new MinioStorageClient().getStream("file")).resolves.toBe(stream);
  });

  it("treats removal of an already absent object as successful", async () => {
    client.removeObject.mockRejectedValue(new Error("missing"));
    await expect(new MinioStorageClient().remove("missing")).resolves.toBeUndefined();
  });

  // Architecture fix (2026-08) — presigned URL for direct browser->MinIO
  // downloads (see ContentController.presignedUrl). Both the internal and
  // "public" Client instances resolve to the same jest mock here (the
  // `minio` module is mocked wholesale above), so this only verifies the
  // call is delegated correctly with the right bucket/key/expiry/headers —
  // not that the two Client instances are configured with different
  // endpoints (that's config, exercised for real by docker-compose.yml's
  // MINIO_PUBLIC_ENDPOINT/PORT, not unit-testable here).
  it("delegates presigned URL generation to the minio client", async () => {
    client.presignedGetObject.mockResolvedValue("https://signed.example/url");
    const url = await new MinioStorageClient().getPresignedUrl("course/video.mp4", 1200, {
      "response-content-type": "video/mp4",
    });
    expect(url).toBe("https://signed.example/url");
    expect(client.presignedGetObject).toHaveBeenCalledWith("netka-content", "course/video.mp4", 1200, {
      "response-content-type": "video/mp4",
    });
  });
});
