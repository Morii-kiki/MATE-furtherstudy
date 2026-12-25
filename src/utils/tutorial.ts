const TUTORIAL_KEY = 'mate_tutorial_seen'

export const markTutorialSeen = () => localStorage.setItem(TUTORIAL_KEY, '1')
export const tutorialSeen = () => localStorage.getItem(TUTORIAL_KEY) === '1'
