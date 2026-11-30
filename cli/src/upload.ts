// Graydient's API has no upload endpoint — init-image/init-audio must be a URL it
// can fetch. This resolves a local file path to a URL by:
// 1. Checking if the file is an existing Graydient render already hosted on S3
// 2. Uploading to temporary host (Litterbox)
// 3. Falling back to Catbox (permanent anonymous host) if Litterbox is down (e.g. 500/412/NXDOMAIN)
import { readFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { logProgress } from './output.js'

const LITTERBOX_ENDPOINT = 'https://litterbox.catbox.moe/resources/internals/api.php'
const CATBOX_ENDPOINT = 'https://catbox.moe/user/api.php'
const S3_BUCKET_BASE = 'https://piratediffusion1.s3.amazonaws.com/renders2'

export type LitterboxTime = '1h' | '12h' | '24h' | '72h'

export function isUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function isLocalFile(value: string): boolean {
  try {
    return existsSync(value) && statSync(value).isFile()
  } catch {
    return false
  }
}

/**
 * Fast path: Check if the file is a prior Graydient render output that already lives on public S3.
 * File names typically follow: `<jobHash>-...` (e.g. `rB35dx-workflow3935v2-0-ZYIJ7HFHN.png`)
 * and are accessible via `https://piratediffusion1.s3.amazonaws.com/renders2/<jobHash>/<filename>`.
 */
export async function checkExistingS3Url(filePath: string): Promise<string | null> {
  const name = basename(filePath)
  const match = name.match(/^([a-zA-Z0-9]{4,12})-.+\.(png|jpe?g|webp|mp4|webm|mp3|wav|flac|glb|ply)$/i)
  if (!match) return null
  const jobId = match[1]
  const candidateUrl = `${S3_BUCKET_BASE}/${jobId}/${encodeURIComponent(name)}`
  try {
    const res = await fetch(candidateUrl, { method: 'HEAD', headers: { Connection: 'close' } })
    if (res.ok) {
      return candidateUrl
    }
  } catch {
    // S3 check failed or network issue
  }
  return null
}

export async function uploadToLitterbox(filePath: string, time: LitterboxTime = '1h'): Promise<string> {
  const bytes = await readFile(filePath)
  const form = new FormData()
  form.set('reqtype', 'fileupload')
  form.set('time', time)
  form.set('fileToUpload', new Blob([bytes]), basename(filePath))

  // `Connection: close` avoids leaving a keep-alive socket around after this
  // one-off request — on Windows, an abrupt process.exit() (see index.ts) racing
  // a still-closing undici socket can crash the process with a libuv assertion.
  const res = await fetch(LITTERBOX_ENDPOINT, { method: 'POST', body: form, headers: { Connection: 'close' } })
  const text = (await res.text()).trim()
  if (!res.ok || !isUrl(text)) {
    throw new Error(`litterbox upload failed (${res.status}): ${text.slice(0, 300)}`)
  }
  return text
}

export async function uploadToCatbox(filePath: string): Promise<string> {
  const bytes = await readFile(filePath)
  const form = new FormData()
  form.set('reqtype', 'fileupload')
  form.set('fileToUpload', new Blob([bytes]), basename(filePath))

  const res = await fetch(CATBOX_ENDPOINT, { method: 'POST', body: form, headers: { Connection: 'close' } })
  const text = (await res.text()).trim()
  if (!res.ok || !isUrl(text)) {
    throw new Error(`catbox upload failed (${res.status}): ${text.slice(0, 300)}`)
  }
  return text
}

/**
 * Upload a file to temporary host (Litterbox), automatically falling back to Catbox
 * if Litterbox fails (HTTP error, timeout, or server failure).
 */
export async function uploadMedia(filePath: string, time: LitterboxTime = '1h'): Promise<string> {
  try {
    return await uploadToLitterbox(filePath, time)
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    logProgress(`Litterbox upload error (${errMsg}), attempting Catbox fallback...`)
    try {
      return await uploadToCatbox(filePath)
    } catch (catboxErr) {
      const catboxErrMsg = catboxErr instanceof Error ? catboxErr.message : String(catboxErr)
      throw new Error(`Media upload failed: Litterbox (${errMsg}); Catbox fallback (${catboxErrMsg})`)
    }
  }
}

/**
 * Resolve a CLI-supplied image/audio value to a URL Graydient can fetch:
 * passes URLs through unchanged, checks S3 for existing Graydient renders,
 * uploads local files to Litterbox/Catbox, and throws a clear error for anything else.
 */
export async function resolveMediaInput(value: string, time: LitterboxTime = '1h'): Promise<string> {
  if (isUrl(value)) return value
  if (isLocalFile(value)) {
    // 1. Fast check: is this already an existing render on S3?
    const s3Url = await checkExistingS3Url(value)
    if (s3Url) {
      logProgress(`Reusing existing Graydient S3 render URL: ${s3Url}`)
      return s3Url
    }

    // 2. Upload to public host with Catbox fallback
    logProgress(`Uploading local file to host: ${value}`)
    const url = await uploadMedia(value, time)
    logProgress(`Uploaded -> ${url}`)
    return url
  }
  throw new Error(`"${value}" is neither a reachable http(s) URL nor an existing local file.`)
}
