import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let client: S3Client | undefined;
function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name}_NOT_CONFIGURED`);
  return value;
}
export function getStorage() {
  client ??= new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: required("S3_ENDPOINT"),
    forcePathStyle: true,
    credentials: { accessKeyId: required("S3_ACCESS_KEY_ID"), secretAccessKey: required("S3_SECRET_ACCESS_KEY") },
  });
  return client;
}
export function getBucket() { return required("S3_BUCKET"); }
export async function uploadUrl(key: string, mimeType: string) {
  return getSignedUrl(getStorage(), new PutObjectCommand({ Bucket: getBucket(), Key: key, ContentType: mimeType }), { expiresIn: 15 * 60 });
}
export async function headObject(key: string) { return getStorage().send(new HeadObjectCommand({ Bucket: getBucket(), Key: key })); }
export async function deleteObject(key: string) { return getStorage().send(new DeleteObjectCommand({ Bucket: getBucket(), Key: key })); }
export async function getObject(key: string, range?: string) { return getStorage().send(new GetObjectCommand({ Bucket: getBucket(), Key: key, Range: range })); }
