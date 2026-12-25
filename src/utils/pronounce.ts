import { pushToast } from '../store/toastStore'

let player: HTMLAudioElement | null=null
let serial=0
let timer=0
export function stopPronunciation(){
  serial++
  window.clearTimeout(timer)
  if(player){
    player.pause()
    player.removeAttribute('src')
    player.load()
    player=null
  }
  window.speechSynthesis?.cancel()
}
export function pronounce(word:string,accent:'uk'|'us'='us'){
  const text=word.trim()
  if(!text)return
  stopPronunciation()
  const ticket=serial
  let switched=false
  const unavailable=()=>{
    if(ticket===serial)pushToast({icon:'!',title:'暂时无法朗读，请检查网络或设备的英语语音包。'})
  }
  function fallback(){
    if(ticket!==serial||switched)return
    switched=true
    window.clearTimeout(timer)
    player?.pause()
    player=null
    try{
      const voice=new SpeechSynthesisUtterance(text)
      voice.lang=accent==='uk'?'en-GB':'en-US'
      voice.rate=.86
      const voices=window.speechSynthesis.getVoices()
      const chosen=voices.find(v=>v.lang===voice.lang) || voices.find(v=>v.lang.startsWith('en-'))
      if(chosen)voice.voice=chosen
      voice.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))unavailable()}
      window.speechSynthesis.speak(voice)
    }catch{unavailable()}
  }
  if(!navigator.onLine){fallback();return}
  try{
    const sound=new Audio('https://dict.youdao.com/dictvoice?type='+(accent==='uk'?1:2)+'&audio='+encodeURIComponent(text))
    player=sound
    timer=window.setTimeout(fallback,3000)
    sound.addEventListener('playing',()=>{
      if(ticket!==serial || switched){sound.pause();return}
      window.clearTimeout(timer)
    },{once:true})
    sound.addEventListener('error',fallback,{once:true})
    void sound.play().catch(fallback)
  }catch{fallback()}
}
