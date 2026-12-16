/**
 * Server only. The private Neon Object Storage bucket behind client files (spec 0019),
 * spoken to over its S3 API. The one module that holds the storage credential. Every
 * call is a no op or null when the `NEON_STORAGE_*` settings are missing (local runs
 * and CI without a bucket).
 */
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { MAX_FILE_BYTES } from "./rules";

/** A presigned upload URL is good for 15 minutes: 10 MB on a slow mobile line. */
export const UPLOAD_URL_SECONDS = 15 * 60;
/** `DeleteObjects` takes at most 1,000 keys a call. */
const DELETE_BATCH = 1000;

const bucket = env.NEON_STORAGE_BUCKET;
const client: S3Client | null =
  env.NEON_STORAGE_ENDPOINT &&
  env.NEON_STORAGE_REGION &&
  env.NEON_STORAGE_ACCESS_KEY_ID &&
  env.NEON_STORAGE_SECRET_ACCESS_KEY &&
  bucket
    ? new S3Client({
        endpoint: env.NEON_STORAGE_ENDPOINT,
        region: env.NEON_STORAGE_REGION,
        // Neon serves path style only; without WHEN_REQUIRED a presigned PUT carries an
        // empty body checksum and fails.
        forcePathStyle: true,
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: {
          accessKeyId: env.NEON_STORAGE_ACCESS_KEY_ID,
          secretAccessKey: env.NEON_STORAGE_SECRET_ACCESS_KEY,
        },
      })
    : null;

/** True when the bucket is configured (the upload route answers 503 otherwise). */
export const storageReady = (): boolean => client !== null;

const isMissing = (e: unknown): boolean =>
  e instanceof S3ServiceException &&
  (e.name === "NoSuchKey" ||
    e.name === "NotFound" ||
    e.$metadata.httpStatusCode === 404);

/**
 * A presigned PUT for one key. It signs the type and the exact size, so Neon refuses
 * any other body or type with 403 (checked on the dev bucket 2026-12-16). The browser
 * sends the returned headers; it sets `Content-Length` itself from the file.
 */
export const presignUpload = async (
  key: string,
  contentType: string,
  size: number,
): Promise<{
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
} | null> => {
  if (client === null || bucket === undefined) return null;
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    }),
    {
      expiresIn: UPLOAD_URL_SECONDS,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  return { url, headers: { "content-type": contentType } };
};

/** The object's stream and size for the download route, or null when it is missing. */
export const openBlob = async (
  key: string,
): Promise<{ stream: ReadableStream<Uint8Array>; size: number } | null> => {
  if (client === null || bucket === undefined) return null;
  try {
    const found = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    if (found.Body === undefined) return null;
    return {
      stream: found.Body.transformToWebStream(),
      size: found.ContentLength ?? 0,
    };
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
};

export type FetchObjectResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  /**
   * `missing`: no object. `wrong_size`: bigger than 10 MB or not the size the row says
   * (the object is deleted). `transient`: storage did not answer; try again later.
   */
  | {
      readonly ok: false;
      readonly error: "missing" | "wrong_size" | "transient";
    };

/** Reads at most `cap` bytes; null when the body runs past it. */
const readCapped = async (
  stream: ReadableStream<Uint8Array>,
  cap: number,
): Promise<Uint8Array | null> => {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
};

/**
 * The read step's fetch (spec 0019, AC-3): `HeadObject` checks the size first, then
 * `GetObject` with `IfMatch` on the head's ETag (a swapped object fails), reading no
 * more than 10 MB.
 */
export const fetchObject = async (
  key: string,
  expectedSize: number,
): Promise<FetchObjectResult> => {
  if (client === null || bucket === undefined)
    return { ok: false, error: "missing" };
  try {
    const head = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
    const size = head.ContentLength ?? -1;
    if (size > MAX_FILE_BYTES || size !== expectedSize) {
      await deleteBlobs([key]);
      return { ok: false, error: "wrong_size" };
    }
    const got = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(head.ETag === undefined ? {} : { IfMatch: head.ETag }),
      }),
    );
    if (got.Body === undefined) return { ok: false, error: "missing" };
    const bytes = await readCapped(
      got.Body.transformToWebStream(),
      MAX_FILE_BYTES,
    );
    return bytes === null || bytes.byteLength !== expectedSize
      ? { ok: false, error: "wrong_size" }
      : { ok: true, bytes };
  } catch (e) {
    if (isMissing(e)) return { ok: false, error: "missing" };
    // 412: replaced between head and get. Treat like a size mismatch.
    if (e instanceof S3ServiceException && e.$metadata.httpStatusCode === 412)
      return { ok: false, error: "wrong_size" };
    return { ok: false, error: "transient" };
  }
};

/**
 * Deletes objects in batches of 1,000. Keys a batch could not delete are logged (keys
 * only, never names) and left for tomorrow's cleanup, which finds them with no row.
 */
export const deleteBlobs = async (keys: readonly string[]): Promise<void> => {
  if (client === null || bucket === undefined || keys.length === 0) return;
  if (keys.length === 1) {
    const [only] = keys;
    if (only !== undefined)
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: only }));
    return;
  }
  for (let i = 0; i < keys.length; i += DELETE_BATCH) {
    const batch = keys.slice(i, i + DELETE_BATCH);
    const result = await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    const failed = (result.Errors ?? []).flatMap((e) =>
      e.Key === undefined ? [] : [e.Key],
    );
    if (failed.length > 0)
      logEvent("file_delete_partial", {
        failed: failed.length,
        keys: failed.join(","),
      });
  }
};

/** One page of the objects under `files/`, for the daily cleanup. */
export const listFileBlobs = async (
  cursor: string | undefined,
): Promise<{
  readonly blobs: readonly {
    readonly pathname: string;
    readonly uploadedAt: Date;
    readonly size: number;
  }[];
  readonly cursor: string | undefined;
}> => {
  if (client === null || bucket === undefined)
    return { blobs: [], cursor: undefined };
  const page = await client.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: "files/",
      MaxKeys: 1000,
      ...(cursor === undefined ? {} : { ContinuationToken: cursor }),
    }),
  );
  return {
    blobs: (page.Contents ?? []).flatMap((o) =>
      o.Key === undefined
        ? []
        : [
            {
              pathname: o.Key,
              uploadedAt: o.LastModified ?? new Date(0),
              size: o.Size ?? 0,
            },
          ],
    ),
    cursor: page.IsTruncated ? page.NextContinuationToken : undefined,
  };
};
