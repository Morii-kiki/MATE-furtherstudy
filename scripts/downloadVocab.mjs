import { mkdir, writeFile, readdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const RAW = join(ROOT, 'raw')
const VOCAB = join(RAW, 'vocab')

const SOURCES = {
  'kajweb/dict': [
    ['CET4_1.zip', '1521164649209_CET4_1.zip'],
    ['CET4_2.zip', '1521164635506_CET4_2.zip'],
    ['CET4_3.zip', '1521164643060_CET4_3.zip'],
    ['KaoYan_1.zip', '1521164669833_KaoYan_1.zip'],
    ['KaoYan_2.zip', '1521164654696_KaoYan_2.zip'],
    ['KaoYan_3.zip', '1521164658897_KaoYan_3.zip'],
  ],
}

const unzip = async (zipPath, destDir) => {
  if (!existsSync(zipPath)) throw new Error('zip not found: ' + zipPath)
  await mkdir(destDir, { recursive: true })
  const { execSync } = await import('node:child_process')
  try {
    execSync(`powershell -NoProfile -Command "Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${destDir}' -Force"`, { stdio: 'pipe' })
  } catch {
    const spawn = (await import('node:child_process')).spawnSync
    spawn('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'pipe' })
  }
  return readdir(destDir)
}

for (const [repo, files] of Object.entries(SOURCES)) {
  for (const [name, serverName] of files) {
    const destDir = join(VOCAB, name.replace('.zip', ''))
    if (existsSync(join(destDir, '_done'))) { console.log('skip', name); continue }
    await rm(destDir, { recursive: true, force: true })
    const url = `https://raw.githubusercontent.com/${repo}/master/book/${serverName}`
    console.log('download', name, url)
    const res = await fetch(url)
    if (!res.ok) { console.log('  FAIL', res.status); continue }
    const buf = Buffer.from(await res.arrayBuffer())
    const zipPath = join(VOCAB, name)
    await writeFile(zipPath, buf)
    const filesInZip = await unzip(zipPath, destDir)
    await writeFile(join(destDir, '_done'), '')
    console.log('  OK', filesInZip)
  }
}
