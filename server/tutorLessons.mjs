import { LESSON_UNITS } from '../src/data/lessonUnits.ts'

// Only material already available to the student in "讲课". Never accept file paths or URLs.
const lessons = LESSON_UNITS.flatMap(unit => unit.scenes.map(scene => ({ unit, scene })))
const normalize = text => text.normalize('NFKC').toLowerCase()
const termsFor = query => {
  const terms = new Set()
  for (const word of normalize(query.slice(0, 240)).match(/[\p{Script=Han}]+|[a-z]{3,}/gu) || []) {
    if (/^[a-z]/.test(word)) terms.add(word)
    else for (let i = 1; i < word.length; i++) terms.add(word.slice(i - 1, i + 1))
  }
  for (const match of query.matchAll(/[「“‘《]([\p{Script=Han}])[」”’》]/gu)) terms.add(match[1])
  return [...terms].filter(term => !/^(老师|请问|什么|怎么|为何|这里|如何|意思|这道|请帮|讲解|一下|这个|可以|练习|题目|知识|为什|么是|解释|举例|给我|the|and|why|how|what)$/.test(term))
}

export function lookupCourse(subject, query, practice) {
  const terms = termsFor(query)
  let best, score = 0
  for (const { unit, scene } of lessons) {
    if (subject !== 'auto' && unit.subject !== subject) continue
    const title = normalize(unit.title)
    const topic = normalize(scene.title)
    const body = normalize(scene.narration)
    let value = 0
    for (const term of terms) {
      if (topic.includes(term)) value += 5
      if (title.includes(term)) value += 3
      if (body.includes(term)) value += 2
    }
    if (value > score) { best = { unit, scene }; score = value }
  }
  if (!best) return null
  const { unit, scene } = best
  const reference = { lessonId: unit.id, title: unit.title, topic: scene.title }
  if (!practice) return { reference, text: scene.narration }
  const exercise = scene.checkpoint ?? unit.independent[0]
  if (!exercise) return null
  const options = exercise.options.map((value, index) => String.fromCharCode(65 + index) + '. ' + value)
  return { reference, text: [exercise.prompt, ...options].join('\n') }
}
