import { mkdirSync, writeFileSync } from 'node:fs'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'

const units = LESSON_UNITS.filter((unit) => unit.subject === 'math')
mkdirSync('tmp', { recursive: true })
writeFileSync('tmp/math-lesson-scripts.json', JSON.stringify(units, null, 2), 'utf8')
console.log(`Exported ${units.length} math lessons to tmp/math-lesson-scripts.json`)
