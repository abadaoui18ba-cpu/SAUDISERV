/**
 * File storage for the tools (the seed, the tests, backup and restore), which can't use the app's
 * storage module (it is server-only): removes the files of a shop they replace or remove, so no
 * logo, signature or design picture outlives its shop, and copies every file out and back in. Same
 * settings as the app (.env); nothing to do when storage isn't set.
 */
import 'dotenv/config';
import {
  type BucketLocationConstraint,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

function storage(): { client: S3Client; bucket: string } | null {
  const { S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  const client = new S3Client({
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION || 'us-east-1',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket };
}

/** The folder of a shop's files (as the app's newShopFileKey names them). */
export const shopFiles = (tenantId: string) => `shops/${tenantId}/`;

/** Deletes these files and every file under these prefixes; returns how many. A file already gone is fine. */
export async function removeStoredFiles({ keys = [], prefixes = [] }: { keys?: string[]; prefixes?: string[] }): Promise<number> {
  if (!keys.length && !prefixes.length) return 0;
  const s = storage();
  if (!s) return 0;
  try {
    const all = [...keys];
    for (const prefix of prefixes) {
      let token: string | undefined;
      do {
        const page = await s.client.send(new ListObjectsV2Command({ Bucket: s.bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of page.Contents ?? []) if (o.Key) all.push(o.Key);
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    }
    for (const Key of all) await s.client.send(new DeleteObjectCommand({ Bucket: s.bucket, Key }));
    return all.length;
  } catch (err) {
    // A bucket that was never made holds no files.
    if ((err as { name?: string }).name === 'NoSuchBucket') return 0;
    throw err;
  } finally {
    s.client.destroy();
  }
}

/** For the tools: a file left behind costs a little space and nothing else, so say so and go on. */
export function warnFilesLeft(err: unknown): void {
  console.warn(`Stored files not removed: ${err instanceof Error ? err.message : String(err)}`);
}

const missingBucket = (err: unknown) => {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NoSuchBucket' || e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404;
};

/** Every stored file, with its size. None when storage isn't set or the bucket was never made. */
export async function listStoredFiles(): Promise<{ key: string; size: number }[]> {
  const s = storage();
  if (!s) return [];
  try {
    const files: { key: string; size: number }[] = [];
    let token: string | undefined;
    do {
      const page = await s.client.send(new ListObjectsV2Command({ Bucket: s.bucket, ContinuationToken: token }));
      for (const o of page.Contents ?? []) if (o.Key) files.push({ key: o.Key, size: o.Size ?? 0 });
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return files;
  } catch (err) {
    if (missingBucket(err)) return [];
    throw err;
  } finally {
    s.client.destroy();
  }
}

/** A stored file's bytes and type, or null when it is gone. */
export async function readStoredFile(key: string): Promise<{ body: Uint8Array; contentType: string } | null> {
  const s = storage();
  if (!s) return null;
  try {
    const out = await s.client.send(new GetObjectCommand({ Bucket: s.bucket, Key: key }));
    if (!out.Body) return null;
    return { body: await out.Body.transformToByteArray(), contentType: out.ContentType ?? 'application/octet-stream' };
  } catch (err) {
    if ((err as { name?: string }).name === 'NoSuchKey' || missingBucket(err)) return null;
    throw err;
  } finally {
    s.client.destroy();
  }
}

/** Stores a file, making the bucket first if there is none. */
export async function writeStoredFile(key: string, body: Uint8Array, contentType: string): Promise<void> {
  const s = storage();
  if (!s) throw new Error('Storage is not set (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY).');
  try {
    try {
      await s.client.send(new HeadBucketCommand({ Bucket: s.bucket }));
    } catch (err) {
      if (!missingBucket(err)) throw err;
      // As the app makes it (src/server/storage.ts): AWS wants the region named outside us-east-1.
      const region = process.env.S3_REGION || 'us-east-1';
      const elsewhere = !process.env.S3_ENDPOINT && region !== 'us-east-1';
      await s.client.send(new CreateBucketCommand({ Bucket: s.bucket, ...(elsewhere ? { CreateBucketConfiguration: { LocationConstraint: region as BucketLocationConstraint } } : {}) }));
    }
    await s.client.send(new PutObjectCommand({ Bucket: s.bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.length }));
  } finally {
    s.client.destroy();
  }
}
