/**
 * File storage for the tools (the seed and the tests), which can't use the app's storage
 * module (it is server-only): removes the files of a shop they replace or remove, so no logo,
 * signature or design picture outlives its shop. Same settings as the app (.env); nothing to
 * do when storage isn't set.
 */
import 'dotenv/config';
import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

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
