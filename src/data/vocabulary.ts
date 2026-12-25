import { vocabList as legacyVocabList, type VocabItem as LegacyVocabItem } from './generated/vocab.ts'
import cet6 from './generated/cet6Runtime.json' with { type: 'json' }

export type VocabularyScope = 'all' | 'cet4' | 'cet6' | 'kaoyan'
export type VocabularyCategory = Exclude<VocabularyScope, 'all'>
export interface VocabItem extends Omit<LegacyVocabItem, 'tag'> {
  tag: '四级词汇' | '六级词汇' | '考研词汇'
  scopes: VocabularyCategory[]
}
const wordKey = (word: string) => word.trim().toLowerCase()
const cet6Words = new Set(cet6.words.map(wordKey))
const existing = new Set(legacyVocabList.map(item => wordKey(item.word)))

// Keep every legacy word/key/definition intact. Membership adds CET6 access
// without duplicating a word or breaking account progress and wrong-word IDs.
export const vocabList: VocabItem[] = [
  ...legacyVocabList.map(item => ({ ...item, scopes: [item.tag === '四级词汇' ? 'cet4' : 'kaoyan',
    ...(cet6Words.has(wordKey(item.word)) ? ['cet6'] : [])] as VocabularyCategory[] })),
  ...cet6.additions.filter(item => !existing.has(wordKey(item.word))).map(item => ({
    word: item.word, meaning: item.meaning, phonetics: item.phonetics, exampleEn: '', exampleCn: '',
    tag: '六级词汇' as const, scopes: ['cet6'] as VocabularyCategory[],
  })),
].sort((a, b) => a.word.localeCompare(b.word))

const SUFFIX_FAMILIES: { key: string; label: string; suffixes: string[] }[] = [
  { key: 'tion', label: '-tion / -sion', suffixes: ['ization', 'isation', 'ation', 'ition', 'ution', 'ction', 'ption', 'ssion', 'sion', 'tion'] },
  { key: 'ment', label: '-ment', suffixes: ['ment'] },
  { key: 'ness', label: '-ness', suffixes: ['ness'] },
  { key: 'ity', label: '-ity', suffixes: ['ality', 'ivity', 'ility', 'ity'] },
  { key: 'ance', label: '-ance / -ence', suffixes: ['ance', 'ence', 'ancy', 'ency'] },
  { key: 'er', label: '-er / -or', suffixes: ['er', 'or'] },
  { key: 'ist', label: '-ist / -ism', suffixes: ['ist', 'ism'] },
  { key: 'ship', label: '-ship / -hood', suffixes: ['ship', 'hood'] },
  { key: 'able', label: '-able / -ible', suffixes: ['able', 'ible'] },
  { key: 'ful', label: '-ful / -less', suffixes: ['ful', 'less'] },
  { key: 'ous', label: '-ous / -ious', suffixes: ['ious', 'eous', 'ous'] },
  { key: 'ive', label: '-ive', suffixes: ['ative', 'itive', 'sive', 'ive'] },
  { key: 'al', label: '-al / -ial', suffixes: ['al', 'ial'] },
  { key: 'ic', label: '-ic', suffixes: ['ic'] },
  { key: 'ize', label: '-ize / -ise', suffixes: ['ize', 'ise'] },
  { key: 'ify', label: '-ify / -fy', suffixes: ['ify', 'fy'] },
  { key: 'ate', label: '-ate', suffixes: ['ate'] },
  { key: 'ing', label: '-ing', suffixes: ['ing'] },
  { key: 'ed', label: '-ed', suffixes: ['ed'] },
  { key: 'ure', label: '-ure', suffixes: ['ure'] },
  { key: 'age', label: '-age', suffixes: ['age'] },
  { key: 'ary', label: '-ary / -ory', suffixes: ['ary', 'ory'] },
  { key: 'ly', label: '-ly', suffixes: ['ically', 'ally', 'ially', 'ly'] },
  { key: 'ward', label: '-ward / -wise', suffixes: ['ward', 'wise'] },
  { key: 'other', label: '其他词尾', suffixes: [] },
]

const suffixMatchers = SUFFIX_FAMILIES
  .flatMap((family, familyIndex) => family.suffixes.map((suffix) => ({ suffix, key: family.key, familyIndex })))
  .sort((a, b) => b.suffix.length - a.suffix.length || a.familyIndex - b.familyIndex)
const suffixLabelByKey = new Map(SUFFIX_FAMILIES.map((family) => [family.key, family.label]))

export const vocabSuffixKey = (word: string) => {
  const lower = word.toLowerCase()
  return suffixMatchers.find(({ suffix }) => lower.length > suffix.length + 1 && lower.endsWith(suffix))?.key || 'other'
}

const suffixCounts = new Map<string, number>()
for (const item of vocabList) {
  const key = vocabSuffixKey(item.word)
  suffixCounts.set(key, (suffixCounts.get(key) || 0) + 1)
}

export const VOCAB_SUFFIX_GROUPS = SUFFIX_FAMILIES
  .map((family) => ({ key: family.key, label: family.label, count: suffixCounts.get(family.key) || 0 }))
  .filter((group) => group.count > 0)

export const vocabSuffixLabel = (key: string) => suffixLabelByKey.get(key) || '其他词尾'

const suffixOrder = new Map(SUFFIX_FAMILIES.map((family, index) => [family.key, index]))
const reversedWord = (word: string) => word.toLowerCase().split('').reverse().join('')

// Words in the same suffix family stay together. The fallback family follows word endings too.
export const compareVocabBySuffix = (a: VocabItem, b: VocabItem) => {
  const keyA = vocabSuffixKey(a.word)
  const keyB = vocabSuffixKey(b.word)
  if (keyA !== keyB) return (suffixOrder.get(keyA) ?? 999) - (suffixOrder.get(keyB) ?? 999)
  if (keyA === 'other') {
    const endingOrder = reversedWord(a.word).localeCompare(reversedWord(b.word))
    if (endingOrder !== 0) return endingOrder
  }
  return a.word.localeCompare(b.word)
}

export const vocabScopes = (item: VocabItem): VocabularyCategory[] => item.scopes
export const vocabInScope = (item: VocabItem, scope: VocabularyScope) => scope === 'all' || item.scopes.includes(scope)
export const vocabScopeFor = (item: VocabItem, preferred?: VocabularyScope): VocabularyCategory =>
  preferred && preferred !== 'all' && vocabInScope(item, preferred) ? preferred : item.scopes[0]
export const VOCABULARY_SCOPES: { value: VocabularyScope; label: string; detail: string; count: number }[] = [
  { value: 'cet4', label: '四级词表', detail: '原有四级基础范围', count: vocabList.filter(item => vocabInScope(item, 'cet4')).length },
  { value: 'cet6', label: '六级拓展', detail: 'ECDICT六级标签词；基础词可回四级复习', count: vocabList.filter(item => vocabInScope(item, 'cet6')).length },
  { value: 'kaoyan', label: '考研进阶', detail: '保留原有考研范围', count: vocabList.filter(item => vocabInScope(item, 'kaoyan')).length },
  { value: 'all', label: '全部词库', detail: '合并去重的全部学习词条', count: vocabList.length },
]
export const CET6_SOURCE = cet6.source
