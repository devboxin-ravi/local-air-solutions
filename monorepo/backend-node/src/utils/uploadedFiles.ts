/**
 * Removal of files saved by the upload middleware (`/uploads/<folder>/<name>` → UPLOAD_DIR/<folder>/<name>).
 */

import fs from 'fs/promises';
import path from 'path';
import { config } from '../config';
import { UPLOADS_PUBLIC_PATH } from '../constants';
import { logger } from './logger';

/**
 * Deletes the file behind a public upload path. Paths that are empty, outside the upload
 * folder, or already gone are ignored; a failure is logged and never thrown, so the caller's
 * database change still stands.
 */
export async function removeUploadedFile(publicPath: string | null | undefined): Promise<void> {
  if (!publicPath || !publicPath.startsWith(`${UPLOADS_PUBLIC_PATH}/`)) return;
  const root = path.resolve(config.upload.dir);
  const target = path.resolve(root, publicPath.slice(UPLOADS_PUBLIC_PATH.length + 1));
  if (!target.startsWith(root + path.sep)) return;
  try {
    await fs.unlink(target);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') logger.warn('Could not remove uploaded file', { file: publicPath, error: (e as Error).message });
  }
}
