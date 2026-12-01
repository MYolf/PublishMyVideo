import { loadEnvConfig } from "@next/env";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getStorage, getBucket } from "@/lib/storage";

loadEnvConfig(process.cwd());

async function main() {
  const key = `_connection-test/${Date.now()}.txt`;
  const client = getStorage();
  const bucket = getBucket();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: "connection test", ContentType: "text/plain" }));
  const read = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const body = await read.Body?.transformToString();
  if (body !== "connection test") throw new Error("readback mismatch");
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  console.log(`R2 OK — ecriture, lecture et suppression reussies pour ${key} dans le bucket ${bucket}`);
}

main().catch(error => {
  console.error("R2 check failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
