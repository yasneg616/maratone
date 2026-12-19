const canvas=document.querySelector('canvas'), c=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
const W=1920,H=1080,A='#c5ef19',K='#0b0b0f',WHT='#f3f4ed',B='#3157ff',O='#ff501c'
const {sin,cos,min,max,PI,pow,floor,abs,sqrt}=Math, tau=PI*2
const sat=x=>max(0,min(1,x)), ease=x=>1-pow(1-sat(x),4), ramp=x=>sat(x)**2*(3-2*sat(x))
const rnd=i=>sin(i*951.325+687.2)*4131.927%1
let logos,shots,pics={},t,f,pulse
const get=async k=>{const img=new Image();img.src='work/'+k+'.jpg';await img.decode();return img}
async function init(paths,clips){
 logos=paths.map(q=>new Path2D(q));shots=clips
 await Promise.all(['tall','grid','signal'].map(font=>document.fonts.load('64px '+font,'MARATONE 04')))
 for(const k of ['deck','burn','orbit','recent','queue','hud'])pics[k]=await get(k+'0')
}
async function clip(k,s){
 const sample=shots[k].reduce((j,x,i,a)=>abs(x-1000*s)<abs(a[j]-1000*s)?i:j,0)
 return get(k+sample)
}
function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function bg(col){rect(0,0,W,H,col)}
function line(x,y,X,Y,col,l=1){c.strokeStyle=col;c.lineWidth=l;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()}
function cross(x,y,d,col){line(x-d,y,x+d,y,col,2);line(x,y-d,x,y+d,col,2)}
function disc(x,y,r,col){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=col;c.fill()}
function arc(x,y,r,a,b,col,l){c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=col;c.lineWidth=l;c.stroke()}
function crop(x,y,w,h,fn){c.save();c.beginPath();c.rect(x,y,w,h);c.clip();fn();c.restore()}
function text(s,x,y,size,col=WHT,font='signal',align='left',spacing=0){
 c.save();c.font=(font==='cn'?'bold ':'')+size+'px '+(font==='cn'?'"Microsoft YaHei"':font)+',sans-serif'
 c.letterSpacing=spacing+'px';c.textAlign=align;c.textBaseline='middle';c.fillStyle=col;c.fillText(s,x,y);c.restore()
}
function stamp(s,x,y,w,h,col,font='tall',outline=0){
 c.save();c.font=(font==='cn'?'bold ':'')+'300px '+(font==='cn'?'"Microsoft YaHei"':font)
 c.textBaseline='alphabetic';const a=c.measureText(s)
 c.translate(x,y);c.scale(w/(a.actualBoundingBoxRight+a.actualBoundingBoxLeft),h/(a.actualBoundingBoxAscent+a.actualBoundingBoxDescent))
 if(outline){c.lineWidth=outline;c.strokeStyle=col;c.strokeText(s,a.actualBoundingBoxLeft,a.actualBoundingBoxAscent)}
 else{c.fillStyle=col;c.fillText(s,a.actualBoundingBoxLeft,a.actualBoundingBoxAscent)}
 c.restore()
}
function mark(n,x,y,d,col){
 c.save();c.translate(x-d/2,y-d/2);c.scale(d/(n?24:16),d/(n?24:16));c.fillStyle=col;c.fill(logos[n]);c.restore()
}
function code(x,y,len,h,col){
 for(let j=0,i=0;i<len-3;j++){
  let w=2+floor(abs(rnd(j))*8);rect(x+i,y,w,h,col);i+=w+2+floor(abs(rnd(j+4))*10)
 }
}
function view(img,z=1,ox=960,oy=540,dx=960,dy=540){
 c.drawImage(img,dx-ox*z,dy-oy*z,W*z,H*z)
}
function fid(col){
 for(const x of [64,1856])for(const y of [64,1016])cross(x,y,13,col)
}
function scope(x,y,w,h,col,amp=1){
 for(let i=0;i<w;i+=8){
  const u=i/w,v=sin(u*16+t*3)*.3+sin(u*32-t*5)*.21+sin(u*51+t*9)*.15+sin(u*7+t)*.34
  const a=h*abs(v)*(.27+.73*abs(rnd(i)))*amp
  rect(x+i,y-a,4,a*2+2,col)
 }
}
function ticks(x,y,r,col,spin=0){
 c.save();c.translate(x,y);c.rotate(spin)
 for(let i=0;i<144;i++){c.rotate(tau/144);rect(-1,-r,2,i%12===0?27:i%3===0?13:6,col)}c.restore()
}
function scan(y,col,width=1920){for(let i=0;i<width;i+=16)rect(i,y,2,i%128===0?24:9,col)}
function info(title,col,tag){
 fid(col)
 text(title,114,66,23,col,'signal','left',3)
 text('MT  /  '+tag,1806,66,23,col,'signal','right',3)
 text('MARATONE   +   AUDIO RELAY',114,1015,20,col,'signal','left',3)
 code(1554,1000,256,31,col)
}
function shutter(u,col){
 for(let j=0;j<16;j++){
  const r=sat((u-.26*abs(rnd(j+31)))*1.5)
  rect(0,j*68,r*W,69,col)
 }
}
function boot(){
 bg(K)
 for(let j=0;j<9;j++)for(let i=0;i<15;i++)cross(64+128*i,28+128*j,3,'#33333c')
 let open=ease((t-.25)/1.12), lock=ramp((t-1.48)*3)
 const r=84+open*228+10*pulse
 const tone=t<.5?WHT:A
 const time='00 00 '+String(f).padStart(2,'0')
 scope(64,540,1792,154,tone,(1-open)*1.6+.1+pulse*.15)
 disc(960,540,r,K)
 ticks(960,540,r+22,WHT,t*.5)
 for(let i=0;i<4;i++){
  const start=t*1.5+i*PI/2;arc(960,540,r,start,start+open*1.4,tone,3)
  arc(960,540,r-15,-start,-start+.4,B,8)
 }
 c.save();c.translate(960,540);c.rotate(-PI*.5*(1-ease(t/1.5)))
 mark(0,0,0,r*(.74+lock*.44),tone);c.restore()
 text('01   /   IN',70,67,26,WHT);text('120    BPM',1850,67,26,A,'signal','right')
 text('RELAY  +  04',70,1013,26,WHT);text(time,1850,1013,24,WHT,'signal','right')
 if(t>1.75)shutter((t-1.75)*4,A)
}
function title(end=false){
 const u=t-(end?28:2), col=end?A:K
 bg(end?K:A)
 if(!end){
  for(let i=0;i<7;i++)rect(0,96+i*149,1920,1,'#00000027')
  for(let i=0;i<13;i++)rect(96+i*144,0,1,1080,'#00000022')
 }
 const w=end?1310:1712,h=end?270:364,x=(1920-w)/2,y=end?432:358
 const word='MARATONE'
 for(let i=0;i<8;i++){
  const v=ease((u-i*.026)/(end?.31:.51))
  crop(x+i*w/8-.5,y-4,w/8+1,h+8,()=>stamp(word,x,y+(i%2?-1:1)*(1-v)*(h+20),w,h,col))
 }
 const q=ease(u*2.2)
 if(!end){
  mark(0,170,175,136*q,K)
  text('MARATONE   /   DESKTOP PLAYER',290,178,26,K,'signal','left',4)
  scope(1154,178,661,65,K,.85+pulse*.6)
  scan(792,K)
  text('桌面音乐播放器',104,923,46,K,'cn','left',7)
  text('04 NODES   /   01 PLAYER',1816,920,31,K,'grid','right',3)
  fid(K)
  if(u>1.7)shutter((u-1.7)/.3,K)
 }else{
  fid(A);mark(0,960,233,198*q,A)
  c.globalAlpha=ease((u-.4)*3)
  text('换个频道，接着听。',960,843,47,WHT,'cn','center',10)
  text('WINDOWS    /    x64',960,1000,23,A,'signal','center',4)
  c.globalAlpha=1
 }
}
function stations(){
 const u=t-4, n=floor(u), q=ease((u-n)*3.4), hues=[O,'#533dff','#2eebd3','#ff326a'],col=hues[n]
 bg(K);const fg=n===1?WHT:K
 rect(960,0,960,H,col)
 crop(960,0,960,H,()=>{
   for(let i=0;i<6;i++)arc(1440,540,337+i*62+(u%1)*59,0,tau,fg+'55',2)
   ticks(1440,540,394,fg,t*.42)
   mark(n+1,1440+(1-q)*260,540,505+34*pulse,fg)
   text(['88.1','93.7','101.3','106.9'][n]+' MHZ',1022,1002,25,fg,'grid')
   text('N–0'+(n+1),1855,1002,25,fg,'grid','right')
   cross(1022,74,12,fg);cross(1855,74,12,fg)
 })
 mark(0,113,108,74,A)
 text('MANUAL SWITCH   /   0'+(n+1),835,111,22,WHT,'signal','right',4)
 text('四个平台',75,262,99,WHT,'cn','left',6)
 text('一个播放台',75,382,99,A,'cn','left',6)
 const names=['网易云音乐','QQ 音乐','Spotify','Apple Music']
 for(let i=0;i<4;i++){
  const y=575+i*118, active=n===i, ic=active?K:'#aeafb5'
  line(78,y-59,856,y-59,'#525257')
  if(active)rect(76,y-56,780,111,A)
  text('0'+(i+1),105,y,27,ic,'grid')
  text(names[i],214,y,45,ic,'cn')
  if(active)scope(652,y,173,38,K,1.6)
 }
}
function chapter(a,b,u){
 const v=ease(u*3.5)
 bg(A)
 for(let i=0;i<38;i++){
  const x=960+(i-19)*92+(t*180)%92
  line(x-120,0,x+120,1080,'#1415172b',2)
 }
 scope(0,534,1920,423,K,.38+pulse*.37)
 rect(0,284,1920,520,K)
 stamp(a,102,351,1716,303,A)
 text(b,960,729,46,WHT,'cn','center',10)
 info('MT   /   VISUAL MODE',K,'03')
 if(v<1)rect(W*v,0,W*(1-v),H,K)
}

// A rotating bundle of wire grooves in perspective. The camera dives through
// the spindle at the downbeat, into the actual WebGL record in the player.
function vinyl(u){
 bg('#06060b')
 const s=ramp(u/2), a=1.36*(1-s), b=.53*(1-s), sc=1.02+1.2*pow(1-s,5)
 const cx=960+367*(1-s), cy=540-20*sin(4*u)
 function project(x,y,z){
  const h=y*cos(a)-z*sin(a),k=1740/(1740-y*sin(a)-z*cos(a))*sc
  return [cx+k*(cos(b)*x-sin(b)*h),cy+k*(sin(b)*x+cos(b)*h)]
 }
 const spin=u*1.6
 for(let layer=-6;layer<=4;layer++){
  let z=layer*(47*(1-s)+3)
  for(let j=0;j<7;j++){
   const r=236+j*72+18*pulse
   c.beginPath()
   for(let i=0;i<=220;i++){
    const theta=i*tau/220
    const h=sin(theta*9+spin+j*.45)*sin(theta*4-spin)*40*(1-s)
    c.lineTo(...project(r*cos(theta),r*sin(theta),z+h))
   }
   c.strokeStyle=layer===4?(j%3===0?A:'#85a8ff'):layer%3===0?'#3356ffcb':'#4357cf60'
   c.lineWidth=layer===4?2.5:1.25;c.stroke()
  }
 }
 for(let j=0;j<576;j++){
  let th=tau*j/576, v=th+spin*.35
  const r=420+165*sin(3*v+u)*sin(5*v+u)+40*sin(v*37)+74*pulse
  const p=project(262*cos(th),262*sin(th),78*(1-s)),q=project(r*cos(th),r*sin(th),139*(1-s))
  const col=sin(v*4)>0?A:B
  line(...p,...q,col,1.8)
  rect(q[0]-2,q[1]-2,5,5,WHT)
  if(j%3===0)line(...project(733*cos(th),733*sin(th),0),...project((j%12?742:776)*cos(th),(j%12?742:776)*sin(th),0),A,2)
 }
 if(u<1.66){
  c.globalAlpha=1-ramp((u-1.25)/.41)
  rect(0,336,708,402,K)
  stamp('ORBIT',80,380,557,216,A)
  text('环 盘 视 图',86,668,46,WHT,'cn','left',6)
  c.globalAlpha=1
 }
 if(u>1.3){c.globalAlpha=ramp((u-1.3)*2);mark(0,cx,cy,232,A);c.globalAlpha=1}
 fid(WHT)
}
function hold(){
 bg(K)
 const u=t-12,r=ramp(6*u)
 for(let i=0;i<13;i++){
  const x=960+(i-6)*138;rect(x,140,1,800,'#24242a')
 }
 info('PLAYBACK   /   HOLD',WHT,'02')
 scope(0,540,1920,262,A,1-r*.96)
 rect(408,310,1104,458,K)
 const x=534
 for(let i=0;i<2;i++)rect(x+91*i,425,59,230,O)
 text('00:13',772,544,186,WHT,'grid')
 text('暂  停',960,763,43,O,'cn','center',6)
}
function recall(){
 const u=t-13, k=ease(u*2.9)
 bg(K)
 info('LOCAL MEMORY   /   RESUME',WHT,'02')
 // Cut the actual history drawer into the right side of a spread.
 const x=750+230*(1-k)
 c.drawImage(pics.recent,540,302,840,484,x,238,1100,634)
 rect(88,220,72,72,A);mark(0,124,256,48,K)
 text('上次听到哪',85,420,96,WHT,'cn')
 text('就从哪接着听',85,553,96,A,'cn')
 text('四个平台，分开记录',92,698,38,WHT,'cn','left',4)
 scope(92,842,525,61,A,k)
 if(u>1.26){
   const w=960*ramp((u-1.26)/.36)
   rect(0,0,w,H,A);rect(W-w,0,w,H,B)
 }
}
function splitDeck(img,u){
 const z=1+.03*u
 view(img,z,960,540,960,540)
 if(u<.22){
  for(let j=0;j<10;j++){
   const w=(1-ease((u-.06*abs(rnd(j)))/.16))*960
   rect(0,j*108,w,109,K);rect(W-w,j*108,w,109,K)
  }
 }
}
function cut(i){
 const color=i%2?WHT:K
 for(let j=0;j<4;j++){
  const y=abs(rnd(j*46+f))*1080|0,h=6+abs(rnd(f+j*4))*64|0
  const x=rnd(j+i)*150
  c.drawImage(canvas,0,y,1920,h,x,y,1920,h)
  rect(abs(rnd(8*j+f))*1780,y,96,h,color)
 }
}
async function shoot(n){
 t=n/30;f=n;pulse=Math.exp(-10*(t%.5))
 c.resetTransform();c.globalAlpha=1;c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high'
 if(t<2)boot()
 else if(t<4)title()
 else if(t<8)stations()
 else if(t<10)splitDeck(await clip('playing',t-7.78),t-8)
 else if(t<11)splitDeck(pics.burn,t-10)
 else if(t<11.5)splitDeck(pics.orbit,t-11)
 else if(t<12) {
   let v=ramp(2*(t-11.5))
   view(pics.queue,1+1.55*v,960-571*v,540+318*v)
 }
 else if(t<13)hold()
 else if(t<14.6)recall()
 else if(t<15.25)view(await clip('ring',0),1.18-.18*ease((t-14.6)*2))
 else if(t<16)view(await clip('ring',(t-15.25)*1.16),1+.42*ramp((t-15.25)*1.33))
 else if(t<18)vinyl(t-16)
 else if(t<21){
  let u=t-18
  view(await clip('ring',.94+u*1.52),1+1.07*pow(1-sat(u/1.18),4)+.05*u)
 }
 else if(t<22)chapter('IMMERSIVE','沉浸模式',t-21)
 else if(t<26){
  let u=t-22
  let v=u<1?.67+u*2.1:2.77+(u-1)*1.65
  view(await clip('arc',v),1+.04*pow(1-sat(u),2))
 }
 else if(t<28){
  const j=floor((t-26)*2)
  const v=(t%.5)*2
  if(j===0)view(pics.hud,1.12+.14*v)
  if(j===1)view(await clip('ring',4+v),1.04+.41*v)
  if(j===2)view(pics.burn,1.09+.56*v,830,510)
  if(j===3){
   bg(A);mark(0,960,540,570+1790*pow(v,3),K)
  }
 }else title(true)
 if([59,119,179,239,299,329,359,479,539,629,659,779,794,809,824].includes(n))cut(n)
 return canvas.toDataURL('image/jpeg',.97).split(',')[1]
}
