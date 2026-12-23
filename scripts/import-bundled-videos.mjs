/**
 * One-time safe migration script: imports the 6 existing bundled MP4 videos
 * from src/assets/upakrm/videos/ into Supabase Storage bucket `school-videos`
 * and creates corresponding rows in `public.media_assets`.
 *
 * Idempotent: skips any video that already has a `bundled:<filename>` tag in media_assets.
 * Never deletes local source files.
 *
 * Usage (PowerShell):
 *   $env:SUPABASE_URL = "https://<project>.supabase.co"
 *   $env:SUPABASE_KEY = "<service-role-or-admin-jwt>"
 *   node scripts/import-bundled-videos.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY) environment variables.')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)
const VIDEOS_DIR = path.resolve(process.cwd(), 'src/assets/upakrm/videos')
const BUCKET = 'school-videos'

const sanitize = (name) => {
  const ext = path.extname(name).toLowerCase()
  const base = path
    .basename(name, ext)
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'video'
  return `${base}${ext}`
}

async function main() {
  const files = fs
    .readdirSync(VIDEOS_DIR)
    .filter((f) => /\.(mp4|webm|mov)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  console.log(`Found ${files.length} bundled video(s) in ${VIDEOS_DIR}`)

  const { data: existingRows, error: fetchErr } = await supabase
    .from('media_assets')
    .select('id, tags')
    .in('media_type', ['video', 'youtube'])

  if (fetchErr) throw fetchErr

  const existingTags = new Set()
  for (const r of existingRows || []) {
    for (const t of r.tags || []) existingTags.add(t)
  }

  let imported = 0
  let skipped = 0

  for (let i = 0; i < files.length; i += 1) {
    const fileName = files[i]
    const tag = `bundled:${fileName}`
    const deletedTag = `bundled_deleted:${fileName}`

    if (existingTags.has(tag) || existingTags.has(deletedTag)) {
      console.log(`SKIP  ${fileName} (already imported or deleted)`)
      skipped += 1
      continue
    }

    const fullPath = path.join(VIDEOS_DIR, fileName)
    const buffer = fs.readFileSync(fullPath)
    const storagePath = `bundled/${sanitize(fileName)}`
    const title = path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, ' ').trim()

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, buffer, {
        contentType: 'video/mp4',
        upsert: true,
      })
    if (uploadErr) {
      console.error(`FAIL  Upload ${fileName}:`, uploadErr.message)
      continue
    }

    const { error: dbErr } = await supabase.from('media_assets').insert([
      {
        title_mr: title,
        title_en: title,
        description_mr: '',
        description_en: '',
        media_type: 'video',
        storage_bucket: BUCKET,
        file_url: storagePath,
        category: 'School Activities',
        tags: [tag],
        file_size: buffer.length,
        mime_type: 'video/mp4',
        status: 'published',
        display_order: i + 1,
      },
    ])
    if (dbErr) {
      console.error(`FAIL  DB insert ${fileName}:`, dbErr.message)
      continue
    }

    console.log(`OK    Imported ${fileName} -> ${BUCKET}/${storagePath}`)
    imported += 1
  }

  console.log(`\nDone. Imported: ${imported}, Skipped: ${skipped}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
