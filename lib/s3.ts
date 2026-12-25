import { S3Client } from "@aws-sdk/client-s3";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  },
});

export const storageBucket = process.env.S3_BUCKET!;

export function uploadUrl(key: string, contentType: string, contentLength?: number) {
  return getSignedUrl(s3, new PutObjectCommand({
    Bucket: storageBucket,
    Key: key,
    ContentType: contentType,
    ...(contentLength ? { ContentLength: contentLength } : {}),
  }), { expiresIn: 3600 });
}

export function downloadUrl(key: string) {
  return getSignedUrl(s3, new GetObjectCommand({
    Bucket: storageBucket,
    Key: key,
  }), { expiresIn: 3600 });
}
