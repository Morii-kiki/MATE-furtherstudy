import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { readFileSync } from 'node:fs'

const origin='http://127.0.0.1:8792/'
const index=readFileSync(new URL('../dist/index.html', import.meta.url),'utf8')
async function present(){
  try{
    const page=await fetch(origin,{signal:AbortSignal.timeout(1500), redirect:'error'})
    if(!page.ok || (await page.text()).replaceAll('\r','')!==index.replaceAll('\r','')) {
      throw new Error('端口 8792 已有其他服务或旧版本运行。请先关闭占用此端口的服务。')
    }
    return true
  }catch(error){
    if(error.cause?.code==='ECONNREFUSED')return false
    throw error
  }
}
async function main(){
  if(!await present()){
    console.log('正在启动，学习期间请保留本窗口。按 Ctrl+C 停止。')
    await import('../server/server.mjs')
    for(let i=0; i<30; i++){
      await wait(150)
      if(await present())break
      if(i===29)throw new Error('浏览器未能加载网站，请稍后打开 '+origin)
    }
  }
  if(process.argv.includes('--check'))return
  const open=spawn('powershell.exe',['-NoProfile','-Command',"Start-Process 'http://127.0.0.1:8792/'"],{windowsHide:true,stdio:'ignore'})
  open.on('error',()=>console.log('请在浏览器打开 '+origin))
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
