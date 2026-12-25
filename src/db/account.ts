// Captured for this document's lifetime. Switching accounts requires a reload.
export const cacheOwner = localStorage.getItem('mate_cloud_token') ? localStorage.getItem('mate_cloud_user') || '' : ''
export const accountStorageKey = (key: string) => `${key}:account:${encodeURIComponent(cacheOwner || 'guest')}`
export const accountDatabaseName = cacheOwner ? `mate-account:${encodeURIComponent(cacheOwner)}` : 'mate-guest-v2'
