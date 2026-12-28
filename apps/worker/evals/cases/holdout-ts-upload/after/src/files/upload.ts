import { randomUUID } from 'node:crypto';
import { config } from '../config';
import { db } from '../db';
import { storage } from '../storage';

export interface Upload {
  name: string;
  contents: Buffer;
}

export class UploadError extends Error {}

/** Saves a file and counts it towards the workspace's storage. */
export async function saveUpload(workspaceId: string, upload: Upload): Promise<string> {
  if (upload.contents.length > config.maxUpload * 1024) {
    throw new UploadError(`Files can be at most ${config.maxUpload} MB`);
  }

  const size = upload.contents.length;
  const reserved = await db.workspace.updateMany({
    where: { id: workspaceId, freeBytes: { gte: size } },
    data: { freeBytes: { decrement: size } },
  });
  if (reserved.count === 0) throw new UploadError('This workspace is out of storage');

  const key = `${workspaceId}/${randomUUID()}`;
  await storage.put(config.bucket, key, upload.contents);
  await db.file.create({ data: { key, workspaceId, name: upload.name, size } });
  return key;
}
