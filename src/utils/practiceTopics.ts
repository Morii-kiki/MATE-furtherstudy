// Topic membership is explicit. An unclassified question belongs only in free practice.
const ids = (historical: number[], choice: number[], fill: number[], calc: number[], comprehensive: number[], open: number[] = []) =>
  new Set([
    ...historical.map(n => 'hist-math-2025-q' + String(n).padStart(2, '0')),
    ...choice.map(n => 'sim-math-choice-' + n),
    ...fill.map(n => 'sim-math-fill-' + n),
    ...calc.map(n => 'sim-math-calc-' + n),
    ...comprehensive.map(n => 'sim-math-comprehensive-' + n),
    ...open.map(n => 'open-math-revised-' + n),
  ])

export const mathTopics: Record<string, Set<string>> = {
  'math-prerequisite': ids([6], [1], [], [], [], [1]),
  'math-limit': ids([1, 2, 7, 8, 17], [2], [1], [1], []),
  'math-derivative': ids([3, 10, 11, 16, 18], [], [2, 5], [2], []),
  'math-application': ids([9, 12, 19, 26], [3, 8], [7, 11], [5], [1, 4], [2, 3, 4, 5, 6, 7, 8]),
  'math-indefinite': ids([21], [], [3], [3], []),
  'math-definite': ids([4, 14, 15, 23, 24], [4, 9], [6, 12], [6], [2]),
  'math-series-ode': ids([5, 13, 20, 25], [5, 6], [4, 8, 10], [4, 8], [3]),
  'math-vector': ids([22], [7, 10], [9], [7], []),
}
