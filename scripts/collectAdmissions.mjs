import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import * as XLSX from '@stackline/xlsx'

const sources = {
  plan: {
    page: 'https://www.zjzs.net/art/2026/3/10/art_50_12096.html',
    file: 'https://www.zjzs.net/module/download/downfile.jsp?classid=0&showname=2026%E5%B9%B4%E6%B5%99%E6%B1%9F%E7%9C%81%E6%99%AE%E9%80%9A%E4%B8%93%E5%8D%87%E6%9C%AC%E8%AE%A1%E5%88%920309.xls&filename=11a32997bc304b568ba7afdabbf53a35.xls',
  },
  solicitation: {
    page: 'https://www.zjzs.net/art/2026/5/15/art_49_12269.html',
    file: 'https://www.zjzs.net/module/download/downfile.jsp?classid=0&showname=2026%E6%B5%99%E6%B1%9F%E7%9C%81%E6%99%AE%E9%80%9A%E9%AB%98%E6%A0%A1%E4%B8%93%E5%8D%87%E6%9C%AC%E5%BE%81%E6%B1%82%E5%BF%97%E6%84%BF%E8%AE%A1%E5%88%92.xls&filename=9b5cd5b186ff4d07b96d0c3fdf385bec.xls',
  },
  mapping: {
    page: 'https://www.zjzs.net/art/2026/1/5/art_49_11840.html',
    file: 'https://www.zjzs.net/module/download/downfile.jsp?classid=0&showname=%E9%99%84%E4%BB%B61%E6%B5%99%E6%B1%9F%E7%9C%81%E4%B8%93%E5%8D%87%E6%9C%AC%E5%90%84%E7%B1%BB%E5%88%AB%E6%89%80%E5%90%AB%E4%B8%93%E4%B8%9A%E5%AF%B9%E7%85%A7%E8%A1%A8%EF%BC%882026%E5%B9%B4%E7%89%88%EF%BC%89.xlsx&filename=e48c2b76117b49728dfc907db39a7922.xlsx',
  },
}

const downloadWorkbook = async (url) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${url}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  return {
    buffer,
    hash: createHash('sha256').update(buffer).digest('hex'),
    workbook: XLSX.read(buffer),
  }
}

const rowsOf = (workbook) => {
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false })
}

const normalize = (value) => String(value ?? '').replace(/\r\n?/g, '\n').trim()
const integer = (value) => Number.parseInt(normalize(value), 10) || 0

const parsePlan = (rows) => rows.slice(2).filter((row) => normalize(row[0]) && normalize(row[1])).map((row) => ({
  category: normalize(row[0]),
  institutionCode: normalize(row[1]).padStart(4, '0'),
  institutionName: normalize(row[2]),
  majorCode: normalize(row[3]).padStart(3, '0'),
  majorName: normalize(row[4]),
  totalPlan: integer(row[5]),
  generalPlan: integer(row[6]),
  exemptPlan: integer(row[7]),
  tuition: integer(row[8]),
  englishRequirement: normalize(row[9]),
  notes: normalize(row[10]),
}))

const parseSolicitation = (rows) => rows.slice(3).filter((row) => normalize(row[0]) && normalize(row[1])).map((row) => ({
  category: normalize(row[0]),
  institutionCode: normalize(row[1]).padStart(4, '0'),
  institutionName: normalize(row[2]),
  majorCode: normalize(row[3]).padStart(3, '0'),
  majorNameRaw: normalize(row[4]),
  plan: integer(row[5]),
}))

const parseSourceMajors = (rows) => {
  const categories = new Map()
  let category = ''
  let categoryParts = []
  for (const row of rows.slice(4)) {
    const marker = normalize(row[0])
    if (marker) {
      categoryParts.push(marker)
      categoryParts = categoryParts.slice(-3)
      const candidate = categoryParts.join('')
      if (/^(文史|理工|经管|法学|教育|农学|医学|艺术)类$/.test(candidate)) category = candidate
    }
    const cell = normalize(row[3])
    if (!category || !cell) continue
    for (const line of cell.split(/\n+/)) {
      const match = line.trim().match(/^(\d{6})(.+)$/)
      if (!match) continue
      const [, code, name] = match
      const key = `${code}|${name.trim()}`
      if (!categories.has(key)) categories.set(key, new Set())
      categories.get(key).add(category)
    }
  }
  return [...categories].map(([key, values]) => {
    const [code, name] = key.split('|')
    return { code, name, categories: [...values] }
  }).sort((a, b) => a.code.localeCompare(b.code, 'zh-CN'))
}

const main = async () => {
  const [planFile, solicitationFile, mappingFile] = await Promise.all([
    downloadWorkbook(sources.plan.file),
    downloadWorkbook(sources.solicitation.file),
    downloadWorkbook(sources.mapping.file),
  ])
  const plans = parsePlan(rowsOf(planFile.workbook))
  const solicitation = parseSolicitation(rowsOf(solicitationFile.workbook))
  const sourceMajors = parseSourceMajors(rowsOf(mappingFile.workbook))
  if (plans.length !== 559 || solicitation.length !== 73) {
    throw new Error(`Unexpected official record count: ${plans.length}/${solicitation.length}`)
  }
  const payload = {
    year: 2026,
    generatedAt: new Date().toISOString(),
    sources: {
      plan: { ...sources.plan, sha256: planFile.hash },
      solicitation: { ...sources.solicitation, sha256: solicitationFile.hash },
      mapping: { ...sources.mapping, sha256: mappingFile.hash },
    },
    plans,
    solicitation,
    sourceMajors,
  }
  await mkdir(new URL('../src/data/generated/', import.meta.url), { recursive: true })
  await writeFile(new URL('../src/data/generated/admissions2026.json', import.meta.url), `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`Collected ${plans.length} plans, ${solicitation.length} solicitation plans, ${sourceMajors.length} source majors.`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
