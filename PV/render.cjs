const {app,BrowserWindow}=require('electron')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const fs=require('node:fs')
const path=require('node:path')
const dir=__dirname
const work=path.join(dir,'work')
const read=name=>fs.readFileSync(path.join(dir,name),'utf8')
const ff=process.env.FFMPEG || 'ffmpeg'
app.setPath('userData',path.resolve(dir,'../test-output/pv-renderer'))
app.whenReady().then(async()=>{
 const w=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
 const page=w.webContents
 await w.loadFile(path.join(dir,'stage.html'))
 const marks=read('../src/marks.tsx')
 const paths=[marks.match(/const LOGO =\s*'([^']+)'/)[1],...['cloud','qq','spotify','apple'].map(s=>marks.match(new RegExp(s+":\\s*'([^']+)'"))[1])]
 const clips=Object.fromEntries(['playing','ring','arc'].map(k=>[k,JSON.parse(read('work/'+k+'.json'))]))
 await page.executeJavaScript('init('+JSON.stringify(paths)+','+JSON.stringify(clips)+')')
 const draft=process.argv.includes('--proof')
 const frames=draft?[.35,1.3,2.36,3.65,4.7,5.5,6.35,7.6,8.2,9.5,10.5,11.3,12.44,13.7,14.8,15.6,16.35,17.55,18.3,19.4,20.55,21.5,22.44,23.7,24.5,25.6,26.15,26.8,27.3,28.7].map(t=>Math.round(t*30)):Array.from({length:900},(_,i)=>i)
 let proc,finished
 if(!draft){
  proc=spawn(ff,['-hide_banner','-loglevel','warning','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-i',path.join(dir,'MARATONE - Low Orbit.wav'),'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-crf','16','-threads','6','-preset','fast','-c:a','aac','-b:a','256k','-af','volume=-2dB','-movflags','+faststart','-metadata','title=MARATONE / LOW ORBIT','-metadata','artist=MARATONE',path.join(dir,'MARATONE-PV.mp4')],{stdio:['pipe','ignore','inherit'],windowsHide:true})
  finished=once(proc,'exit')
 }
 for(const [n,i] of frames.entries()){
  const jpg=Buffer.from(await page.executeJavaScript('shoot('+i+')'),'base64')
  if(draft)fs.writeFileSync(path.join(work,'proof'+n+'.jpg'),jpg)
  else {
    if(i===95)fs.writeFileSync(path.join(dir,'MARATONE-Poster.jpg'),jpg)
    if(!proc.stdin.write(jpg)) await once(proc.stdin,'drain')
    if(n%90===0)console.log(n,'/ 900',new Date().toTimeString())
  }
 }
 if(proc){proc.stdin.end(); const [code]=await finished;if(code)throw Error('encode '+code)}
 console.log('Rendered',frames.length)
 app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
