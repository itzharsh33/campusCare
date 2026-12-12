import { createClient } from '@supabase/supabase-js'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { env, HttpError } from './config.js'
import type { Document } from '@prisma/client'

const supabase = env.PREVIEW_STORAGE_DIR
  ? null
  : createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
const storageError = () =>
  new HttpError(503, 'STORAGE', 'Private document storage is temporarily unavailable. Try again.')
type ObjectKey = Pick<Document, 'storageBucket' | 'storagePath'>
function previewPath({ storageBucket, storagePath }: ObjectKey) {
  const root = resolve(env.PREVIEW_STORAGE_DIR!)
  const file = resolve(root, storageBucket, storagePath)
  if (!file.startsWith(root + '/') || !/^[a-zA-Z0-9/_-]+\.[a-z0-9]+$/.test(storagePath))
    throw storageError()
  return file
}
export const storage = {
  async put(key: ObjectKey, contents: Buffer, mime: string) {
    if (!supabase) {
      const path = previewPath(key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, contents)
      return
    }
    const { error } = await supabase.storage
      .from(key.storageBucket)
      .upload(key.storagePath, contents, { contentType: mime, upsert: true })
    if (error) throw storageError()
  },
  async remove(key: ObjectKey) {
    if (!supabase) {
      await rm(previewPath(key), { force: true })
      return
    }
    const { error } = await supabase.storage.from(key.storageBucket).remove([key.storagePath])
    if (error) throw storageError()
  },
  async bytes(key: ObjectKey) {
    if (!supabase) return await readFile(previewPath(key))
    const { data, error } = await supabase.storage.from(key.storageBucket).download(key.storagePath)
    if (error || !data) throw storageError()
    return Buffer.from(await data.arrayBuffer())
  },
  async preview(document: Document) {
    if (!supabase) return `/api/documents/${document.id}/file`
    const { data, error } = await supabase.storage
      .from(document.storageBucket)
      .createSignedUrl(document.storagePath, 90, { download: document.originalFileName })
    if (error || !data) throw storageError()
    return data.signedUrl
  },
}
