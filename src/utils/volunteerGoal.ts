export interface VolunteerGoalState {
  schemaVersion: 1
  sourceMajorCode: string
  sourceMajorName: string
  category: string
  selections: string[]
}

export const emptyVolunteerGoal = (): VolunteerGoalState => ({
  schemaVersion: 1,
  sourceMajorCode: '',
  sourceMajorName: '',
  category: '',
  selections: [],
})

export const parseVolunteerGoal = (value?: string): VolunteerGoalState => {
  if (!value) return emptyVolunteerGoal()
  try {
    const parsed = JSON.parse(value) as Partial<VolunteerGoalState>
    if (parsed.schemaVersion !== 1) return emptyVolunteerGoal()
    return {
      schemaVersion: 1,
      sourceMajorCode: typeof parsed.sourceMajorCode === 'string' ? parsed.sourceMajorCode : '',
      sourceMajorName: typeof parsed.sourceMajorName === 'string' ? parsed.sourceMajorName : '',
      category: typeof parsed.category === 'string' ? parsed.category : '',
      selections: Array.isArray(parsed.selections) ? [...new Set(parsed.selections.filter((item): item is string => typeof item === 'string'))].slice(0, 8) : [],
    }
  } catch {
    return emptyVolunteerGoal()
  }
}
