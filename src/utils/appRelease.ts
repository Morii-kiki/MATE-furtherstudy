import { APP_RELEASE } from '../data/appRelease'
import { withShareCodePath } from './clientErrorReporter'

export interface PublishedRelease {
  release: string
  createdUtc?: string
  bundleRevision?: number
  snapshotSchema?: number
}

const RELEASE_PATTERN = /^MATE-\d{8}-\d{3}(?:[-.][A-Za-z0-9]+)*$/
const dateValue = (value: unknown) => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : undefined
const revisionValue = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined

export function parsePublishedRelease(value: unknown): PublishedRelease {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('版本元信息格式不正确')
  const source = value as Record<string, unknown>
  if (typeof source.release !== 'string' || !RELEASE_PATTERN.test(source.release)) throw new Error('版本元信息缺少有效发布标识')
  return {
    release: source.release,
    createdUtc: dateValue(source.createdUtc),
    bundleRevision: revisionValue(source.bundleRevision),
    snapshotSchema: revisionValue(source.snapshotSchema),
  }
}

export function comparePublishedRelease(server: PublishedRelease): 'same' | 'different' | 'unverified' {
  if (server.release !== APP_RELEASE.release) return 'different'
  if (server.bundleRevision !== undefined && APP_RELEASE.bundleRevision !== undefined && server.bundleRevision !== APP_RELEASE.bundleRevision) return 'different'
  if (server.snapshotSchema !== undefined && APP_RELEASE.snapshotSchema !== undefined && server.snapshotSchema !== APP_RELEASE.snapshotSchema) return 'different'
  if (server.createdUtc && APP_RELEASE.builtAt && Date.parse(server.createdUtc) !== Date.parse(APP_RELEASE.builtAt)) return 'different'
  return server.createdUtc && APP_RELEASE.builtAt ? 'same' : 'unverified'
}

export async function fetchPublishedRelease(signal: AbortSignal): Promise<PublishedRelease> {
  const response = await fetch(withShareCodePath('/release-info.json'), { cache: 'no-store', credentials: 'omit', signal })
  if (!response.ok) throw new Error('暂时无法获取服务器版本')
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('服务器尚未提供有效版本元信息')
  return parsePublishedRelease(await response.json())
}

export function releaseSummary(server: PublishedRelease | null, state: string, motion: string): string {
  return [
    'MATE 版本诊断摘要（不含账号、API Key 或学习记录）',
    `页面版本：${APP_RELEASE.release}`,
    `页面构建：${APP_RELEASE.builtAt ?? '未知'}`,
    `页面修订：${APP_RELEASE.bundleRevision ?? '未知'}`,
    `页面 Schema：${APP_RELEASE.snapshotSchema ?? '未知'}`,
    `服务器发布：${server?.release ?? '未确认'}`,
    `服务器构建：${server?.createdUtc ?? '未确认'}`,
    `服务器修订：${server?.bundleRevision ?? '未知'}`,
    `版本检查：${state}`,
    `网络：${navigator.onLine ? '浏览器报告联网（不等于服务器可达）' : '浏览器报告离线'}`,
    `动态效果：${motion}`,
    '页面路径：/settings',
  ].join('\n')
}
