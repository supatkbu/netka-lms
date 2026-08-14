const client = {
  bucketExists: jest.fn(), makeBucket: jest.fn(), putObject: jest.fn(),
  getObject: jest.fn(), removeObject: jest.fn(),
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
});
