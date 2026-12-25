import { DEFAULT_APP_VERSION } from './releaseDefaults'
export { DEFAULT_APP_VERSION }

// This is the identity of the code loaded in this tab, not a server response.

const textValue = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined
const buildTime = (value: unknown) => {
  const text = textValue(value)
  return text && Number.isFinite(Date.parse(text)) ? text : undefined
}
const positiveInteger = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : undefined
}

export const APP_RELEASE = Object.freeze({
  release: textValue(import.meta.env.VITE_APP_VERSION) ?? DEFAULT_APP_VERSION,
  builtAt: buildTime(import.meta.env.VITE_APP_BUILT_AT),
  bundleRevision: positiveInteger(import.meta.env.VITE_APP_BUNDLE_REVISION),
  snapshotSchema: positiveInteger(import.meta.env.VITE_APP_SNAPSHOT_SCHEMA),
})
