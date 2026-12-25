// Fingerprint the separately supplied runtime materials; never read server data.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const fingerprint = createHash.bind(null, 'sha256')
const listing = process.argv.includes('--inventory')
const expected = listing ? {} : JSON.parse(await readFile(new URL('../docs/managed-assets-051.json', import.meta.url)))
const english = '浙江专升本英语真题12-25', math = '浙江专升本数学真题12-25'
function paperFiles() {
  const files = []
  for (let y = 2012; y <= 2025; y++) {
    files.push(...(y === 2025
      ? [english+'/2025浙江专升本英语真题.pdf', english+'/2025浙江专升本英语真题答案.pdf',
        math+'/2025浙江专升本高数真题.pdf', math+'/2025浙江专升本高数答案.pdf']
      : [english+'/浙江专升本英语-A4/'+(y === 2024 ? '2024年英语真题修订.pdf' : y+'年英语真题.pdf'),
        english+'/英语-参考答案(含解析)答案看这个文件/'+(y === 2024 ? '2024年答案修订.pdf' : y+'答案.pdf'),
        math+'/浙江专升本数学真题A4-PDF（无水印）/'+y+'年数学真题（无水印）.pdf',
        math+'/数学-参考答案(含解析)/浙江省'+y+'真题答案.pdf']))
  }
  return files
}
async function assets(dir, ext) {
  const files = []
  for (const item of await readdir(join(root, dir), { withFileTypes: true })) {
    const name = dir + '/' + item.name
    if (item.isSymbolicLink()) throw new Error('unexpected link')
    if (item.isDirectory()) files.push(...await assets(name, ext))
    else if (item.isFile() && ext.test(item.name)) files.push(name)
  }
  return files
}
const groups = {
  papers: paperFiles,
  questionImages: () => assets('public/question-assets/reviewed-20260915', /\.webp$/i),
  schoolIdentity: () => assets('public/school-crests', /\.(png|jpe?g|ico|svg|webp)$/i),
}
const result = {}
for (const [name, list] of Object.entries(groups)) {
  try {
    const files = (await list()).sort()
    const group = fingerprint()
    for (const relative of files) {
      const hash = fingerprint()
      for await (const chunk of createReadStream(join(root, relative))) hash.update(chunk)
      group.update(relative + '\0' + hash.digest('hex') + '\n', 'utf8')
    }
    result[name] = { files: files.length, sha256: group.digest('hex') }
    if (!listing && (expected[name]?.files !== files.length || expected[name]?.sha256 !== result[name].sha256))
      throw new Error('mismatch')
    if (!listing) console.log('OK', name, files.length)
  } catch {
    console.error('未通过：' + name + '。请由获授权的管理员补齐材料并核对版本；不要用空目录代替。')
    process.exitCode = 1
  }
}
if (listing && !process.exitCode) console.log(JSON.stringify(result, null, 2))
