import { guideLessons } from '../utils/studyGuide'
import { useState } from 'react'
import { setAuth } from '../utils/sync'
import { Button, SegmentedControl, fieldClass, labelClass } from '../components/ui'
import { monitoredFetch } from '../utils/clientErrorReporter'


export default function Login({panel=false}:{panel?:boolean}) {
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error,showError]=useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    if (!username.trim() || !password) return
    if (tab === 'register' && password !== password2) {
      showError('两次密码不一致')
      return
    }
    showError('')
    setBusy(true)
    let res: Response | null = null
    try {
      res = await monitoredFetch(`/api/auth/${tab}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      }, { feature: tab === 'login' ? 'user-login' : 'user-register' })
      const j = await res.json().catch(() => null)
      if (!j || typeof j.ok !== 'boolean') {
        showError(res.status === 403 ? '分享访问凭证已失效，请从完整的分享链接重新打开后再登录' : '服务器返回异常，请稍后重试')
        return
      }
      if (!j.ok) {
        showError(j.message || '操作失败')
        return
      }
      const lessonId = new URLSearchParams(location.search).get('lesson')
      const lesson = guideLessons.find(item => item.id === lessonId)
      setAuth(j.token, j.username, lesson?.id, new URLSearchParams(location.search).get('study'), panel)
      return
    } catch {
      showError(res?.status === 403 ? '分享访问凭证已失效，请从完整的分享链接重新打开后再登录' : '无法连接云服务，请确认服务已启动')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={panel?'academy-form':'academy-form-page'}>
      {!panel && <div className="academy-scene" aria-hidden="true"/>}
      <div className="academy-auth">
        <h2>账号登录</h2>
        <div className="mb-5 flex justify-center"><SegmentedControl value={tab} onChange={v=>{showError('');setTab(v)}} options={[{ value: 'login' as const, label: '登录' }, { value: 'register' as const, label: '注册' }]} /></div>

        <div className="space-y-3">
          <div>
            <label htmlFor="login-username" className={labelClass}>用户名</label>
            <input
              id="login-username" autoComplete="username" autoFocus={panel}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="2-24 位字符"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="login-password" className={labelClass}>密码</label>
            <input
              type="password"
              id="login-password" autoComplete={tab==="login"?"current-password":"new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder={tab === 'register' ? '至少 6 位' : '输入密码'}
              className={fieldClass}
            />
          </div>
          {tab === 'register' && (
            <div>
              <label htmlFor="login-password2" className={labelClass}>确认密码</label>
              <input
                type="password"
                id="login-password2" autoComplete="new-password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder="再次输入密码"
                className={fieldClass}
              />
            </div>
          )}
          <Button
            onClick={submit}
            disabled={busy || !username.trim() || !password}
            className="w-full"
          >
            {busy ? '请稍候…' : tab === 'login' ? '登录' : '注册并登录'}
          </Button>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <p className="pt-2 text-sm text-slate-500">登录后自动同步账号的学习记录。</p>
        </div>
      </div>
    </div>
  )
}
