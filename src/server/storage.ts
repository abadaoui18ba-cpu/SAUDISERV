import 'server-only';
import {
  type BucketLocationConstraint,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { storageEnv } from './env';
import { uuidv7 } from './ids';

/**
 * Files (logos, approval signatures and design pictures; PDFs later) live in S3-compatible storage,
 * never in the database or on the app's disk. The bucket is private: files reach a browser
 * only through routes that check who is asking.
 */

let client: S3Client | undefined;

function s3(): { client: S3Client; bucket: string } {
  const e = storageEnv();
  client ??= new S3Client({
    endpoint: e.S3_ENDPOINT,
    region: e.S3_REGION,
    forcePathStyle: e.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
    // S3-compatible services differ in which checksums they support: use them only where S3 requires them.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket: e.S3_BUCKET };
}

const notFound = (err: unknown) =>
  err instanceof NoSuchKey ||
  (err instanceof S3ServiceException && (err.name === 'NotFound' || err.name === 'NoSuchBucket' || err.$metadata.httpStatusCode === 404));

let bucketReady: Promise<void> | undefined;

/** Creates the bucket on first use when it doesn't exist yet (local runs, CI, a fresh host). */
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const { client, bucket } = s3();
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (err) {
      if (!notFound(err)) throw err;
      const e = storageEnv();
      const outsideDefaultRegion = !e.S3_ENDPOINT && e.S3_REGION !== 'us-east-1';
      await client.send(
        new CreateBucketCommand({
          Bucket: bucket,
          ...(outsideDefaultRegion ? { CreateBucketConfiguration: { LocationConstraint: e.S3_REGION as BucketLocationConstraint } } : {}),
        }),
      );
    }
  })().catch((err: unknown) => {
    bucketReady = undefined;
    throw err;
  });
  return bucketReady;
}

/** Whether the storage answers, within a few seconds. A bucket nobody needed yet is an answer too. */
export async function storageAnswers(): Promise<boolean> {
  try {
    const { client, bucket } = s3();
    await client.send(new HeadBucketCommand({ Bucket: bucket }), { abortSignal: AbortSignal.timeout(3_000) });
    return true;
  } catch (err) {
    return notFound(err);
  }
}

/** A new, never reused key for a shop's file, e.g. shops/<tenant>/logo/<uuid>.png. */
export function newShopFileKey(tenantId: string, kind: 'logo' | 'signature' | 'design', extension: string): string {
  return `shops/${tenantId}/${kind}/${uuidv7()}.${extension}`;
}

export async function putFile(key: string, body: Uint8Array, contentType: string): Promise<void> {
  await ensureBucket();
  const { client, bucket } = s3();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.length }));
}

export interface StoredFile {
  body: ReadableStream<Uint8Array>;
  contentType: string | undefined;
  size: number | undefined;
}

/** The file, or null when there is none under that key. */
export async function getFile(key: string): Promise<StoredFile | null> {
  const { client, bucket } = s3();
  try {
    const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!out.Body) return null;
    return { body: out.Body.transformToWebStream(), contentType: out.ContentType, size: out.ContentLength };
  } catch (err) {
    if (notFound(err)) return null;
    throw err;
  }
}

/** Deletes a file; deleting one that is already gone is fine. */
export async function deleteFile(key: string): Promise<void> {
  const { client, bucket } = s3();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
