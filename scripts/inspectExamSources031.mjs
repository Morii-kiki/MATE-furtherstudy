// Read-only source inspection; never modifies original papers or user data.
import fs from 'node:fs'
import path from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const root = path.resolve(import.meta.dirname, '..')
const sources = [
  '浙江专升本英语真题12-25/2025浙江专升本英语真题.pdf',
  '浙江专升本数学真题12-25/2025浙江专升本高数真题.pdf',
  '浙江专升本英语真题12-25/浙江专升本英语-A4/2012年英语真题.pdf',
  '浙江专升本数学真题12-25/浙江专升本数学真题A4-PDF（无水印）/2012年数学真题（无水印）.pdf',
]
const selection = process.argv[2] ? sources.filter((_source, index) => index === Number(process.argv[2])) : sources
const selectedPages = process.argv[3]?.split(',').map(Number)
for (const source of selection) {
  const loadingTask = getDocument({ data: new Uint8Array(fs.readFileSync(path.join(root, source))), useSystemFonts: true })
  const document = await loadingTask.promise
  console.log(JSON.stringify({ source, pages: document.numPages }))
  for (let number = 1; number <= document.numPages; number++) {
    if (selectedPages && !selectedPages.includes(number)) continue
    const page = await document.getPage(number)
    const content = await page.getTextContent()
    console.log(`PAGE ${number}: ${content.items.map(item => item.str).join(' ')}`)
  }
  await loadingTask.destroy()
}
