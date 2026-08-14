const fs = require("fs");
const { Client } = require("minio");

const bucket = process.env.MINIO_BUCKET || "netka-content";
const client = new Client({
  endPoint: process.env.MINIO_ENDPOINT || "minio",
  port: Number(process.env.MINIO_PORT) || 9000,
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || "",
  secretKey: process.env.MINIO_SECRET_KEY || "",
});

async function main() {
  const uploads = JSON.parse(fs.readFileSync("/tmp/minio-manifest.json", "utf8"));
  const exists = await client.bucketExists(bucket).catch(() => false);
  if (!exists) await client.makeBucket(bucket);

  let done = 0;
  for (const u of uploads) {
    const buf = Buffer.from(u.html, "utf8");
    await client.putObject(bucket, u.storageKey, buf, buf.length, { "Content-Type": "text/html" });
    done++;
    if (done % 50 === 0) console.log(done, "/", uploads.length);
  }
  console.log("DONE", done, "files uploaded to bucket", bucket);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
