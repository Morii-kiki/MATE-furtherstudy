import type { ExamQuestionKind, ExamQuestionSpec } from './examResponses.ts'

export interface EnglishPaperSection {
  from: number
  to: number
  kind: ExamQuestionKind
  title: string
  options?: string[]
  maxWords?: number
  suggestedWords?: number
  note?: string
}
export interface EnglishPaperStructure {
  year: number
  version: string
  sourceSha256: string
  sourcePath: string
  physicalPdfPages: number
  sourceEvidence: string
  printedWritingNumber: number | null
  shortAnswerMaxWords?: number
  suggestedWritingWords: number
  questionNotes?: Record<number, string>
  sections: EnglishPaperSection[]
}
const letters = (count: number) => Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i))

type CheckedSource = Omit<EnglishPaperStructure, 'version' | 'sections'>

// Each call below represents a separate visual check of that exact source.
// Sharing the verified section layout does not infer unchecked years, answer
// keys, or grading rubrics. Physical/duplicated PDF pages are not answer items.
const checkedStructure = (source: CheckedSource): EnglishPaperStructure => ({
  ...source,
  version: `english-${source.year}-036-v1`,
  sections: [
    { from: 1, to: 20, kind: 'choice', title: '阅读理解', options: letters(4) },
    { from: 21, to: 25, kind: 'seven', title: '七选五', options: letters(7) },
    { from: 26, to: 35, kind: 'word-bank', title: '选词填空', options: letters(15) },
    { from: 36, to: 55, kind: 'cloze', title: '完形填空', options: letters(4) },
    { from: 56, to: 60, kind: 'short',
      title: source.shortAnswerMaxWords === undefined ? '阅读短答' : `阅读短答（不超过 ${source.shortAnswerMaxWords} 词）`,
      maxWords: source.shortAnswerMaxWords,
      note: source.shortAnswerMaxWords === undefined ? '本地原卷未印短答字数要求；不将其他年份的 10 词上限当作本卷已核验要求。' : undefined },
    { from: 61, to: 65, kind: 'translation', title: '中译英' },
    { from: 66, to: 70, kind: 'translation', title: '英译中' },
    { from: 71, to: 71, kind: 'writing',
      title: source.printedWritingNumber === null ? `写作（独立作文，约 ${source.suggestedWritingWords} 词）` : `写作（原卷第 ${source.printedWritingNumber} 题，约 ${source.suggestedWritingWords} 词）`,
      suggestedWords: source.suggestedWritingWords,
      note: source.printedWritingNumber === null ? '原卷作文未编号；“作文”是独立答题项，内部保存位置 71 不代表原卷印有第 71 题。' : `原卷作文印有编号 ${source.printedWritingNumber}；答题导航统一显示“作文”。` },
  ],
})

export const ENGLISH_PAPER_STRUCTURES: Record<number, EnglishPaperStructure> = {
  2012: checkedStructure({
    year: 2012, sourceSha256: '8ff3abd86058da30188a1a64edd89569138d45e8352ec772949f996d52677e73',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2012年英语真题.pdf', physicalPdfPages: 11,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2013: checkedStructure({
    year: 2013, sourceSha256: 'f87d44859aaf11ff88aa0bbdc1221820127fe57858d019c66326f3153b7a0108',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2013年英语真题.pdf', physicalPdfPages: 11,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2014: checkedStructure({
    year: 2014, sourceSha256: '5304c6404586aa525514249b3556d2ee80c46c54146f1e05f6fbe458352281cf',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2014年英语真题.pdf', physicalPdfPages: 10,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2015: checkedStructure({
    year: 2015, sourceSha256: 'f65d5298ccc635ed6d059e396a76d61ef3c6990d0b92557aecf53ddc9bb3aff6',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2015年英语真题.pdf', physicalPdfPages: 10,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2016: checkedStructure({
    year: 2016, sourceSha256: '48556ec26a1047f1871224be3a34fc474053ed0955daa3782f7f8170f76479c5',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2016年英语真题.pdf', physicalPdfPages: 9,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: 71,
    suggestedWritingWords: 120,
    questionNotes: { 25: '原卷七选五末空误印为第二个 24；此处按第五个空保留独立答题位置 25，不与前一个 24 合并。' },
  }),
  2017: checkedStructure({
    year: 2017, sourceSha256: '7994669693a0dd575a021aca2fd0896bfe974170c677bc3d4b998f875609523e',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2017年英语真题.pdf', physicalPdfPages: 11,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2018: checkedStructure({
    year: 2018, sourceSha256: 'bb415be08aa3d6faa9f1d8cf9f4352a4d4e582958a8917fa5e3d8bfdb46280e3',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2018年英语真题.pdf', physicalPdfPages: 12,
    sourceEvidence: 'design/exam-036/english-2012-2018.json', printedWritingNumber: 71,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2019: checkedStructure({
    year: 2019, sourceSha256: '4b728c0ed5f48bf2815ef64c4ff770bcb1d244bd8c4f612261852df219c642e3',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2019年英语真题.pdf', physicalPdfPages: 12,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2020: checkedStructure({
    year: 2020, sourceSha256: '3127116027c3532d73c7d1b97f23bf1ca1c747dd84cc70f0c5ffdf75ba60eca5',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2020年英语真题.pdf', physicalPdfPages: 12,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: 71,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
    questionNotes: { 71: '本地原卷作文英文标题与中文提纲存在矛盾，请对照原卷确认要求；系统不擅自改写题目。' },
  }),
  2021: checkedStructure({
    year: 2021, sourceSha256: '1d5c8ec560ed964233d3cf8995ff7777173ff344569350e1bade35de1dcd3bde',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2021年英语真题.pdf', physicalPdfPages: 12,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: 71,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2022: checkedStructure({
    year: 2022, sourceSha256: 'f8be047922e0db57b6243f3210a2ad7e042d3da6b14a2f6d2206e5c24349f84e',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2022年英语真题.pdf', physicalPdfPages: 10,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2023: checkedStructure({
    year: 2023, sourceSha256: '38b031c2184aef605b91a92c8aacbb615bfffd2d48728764e3812b68e624ab91',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2023年英语真题.pdf', physicalPdfPages: 13,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2024: checkedStructure({
    year: 2024, sourceSha256: 'b5f28e06358a3c03f405c323b77261f028aaee291b98beec42c460679c8ba642',
    sourcePath: '浙江专升本英语真题12-25/浙江专升本英语-A4/2024年英语真题修订.pdf', physicalPdfPages: 13,
    sourceEvidence: 'design/exam-036/english-2019-2024.json', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
  2025: checkedStructure({
    year: 2025,
    sourceSha256: 'dee3bbf994f151eddb4038bc9398431204a8201b109e64923863a821922377e1',
    sourcePath: '浙江专升本英语真题12-25/2025浙江专升本英语真题.pdf', physicalPdfPages: 9,
    sourceEvidence: 'design/exam-036/source-2025', printedWritingNumber: null,
    shortAnswerMaxWords: 10, suggestedWritingWords: 120,
  }),
}

export const englishPaperQuestionMap = (year: number): ExamQuestionSpec[] | undefined => {
  const structure = ENGLISH_PAPER_STRUCTURES[year]
  if (!structure) return undefined
  return structure.sections.flatMap(section => Array.from({ length: section.to - section.from + 1 }, (_, i) => {
    const number = section.from + i
    return { number, label: section.kind === 'writing' ? '作文' : String(number), kind: section.kind,
      section: section.title, verified: true, options: section.options ? [...section.options] : undefined,
      maxWords: section.maxWords, suggestedWords: section.suggestedWords,
      note: [section.note, structure.questionNotes?.[number]].filter(Boolean).join(' ') || undefined }
  }))
}
