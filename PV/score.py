"""LOW ORBIT / 120 BPM. Original 15-bar electronic cue, all parts synthesized."""
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io.wavfile import write
sr = 48000
rng = np.random.default_rng(72)
tau = np.pi * 2
mix = np.zeros((30*sr,2))
bus = np.zeros_like(mix)
def times(d): return np.arange(int(sr*d))/sr
def freq(n): return 440*2**((n-69)/12)
def env(t,a,r): return np.minimum(1,t/a)*np.clip((t[-1]-t)/r,0,1)
def sound(at,s,vol=1,pan=0,pad=False):
    i=round(at*sr); j=min(len(mix),i+len(s))
    if j<=i:return
    target=bus if pad else mix
    target[i:j]+=s[:j-i,None]*vol*np.sqrt([1-pan,1+pan])
def noise(t,f,mode='highpass'):
    return sosfilt(butter(2,f,btype=mode,fs=sr,output='sos'),rng.normal(size=len(t)))
def kick(at,vol=1):
    t=times(.43)
    s=np.sin(tau*(48*t+2.35*(1-np.exp(-55*t))+.29*(1-np.exp(-520*t))))
    sound(at,(np.tanh(s*1.9)*np.exp(-t*8.8)+noise(t,4200)*.2*np.exp(-t*410))*env(t,.0005,.03),.86*vol)
def snap(at,vol=1):
    t=times(.34)
    a=noise(t,[1500,10800],'bandpass')
    s=sum(np.where(t>=d,np.exp(-(t-d)*k),0) for d,k in [(0,100),(.013,145),(.026,17)])
    sound(at,(.51*a*s+.54*np.sin(tau*(193*t+.39*(1-np.exp(-99*t))))*np.exp(-t*25))*env(t,.0007,.06),vol*.63)
def hat(at,loud=.14,decay=66):
    t=times(.22)
    sound(at,noise(t,[6900,15800],'bandpass')*env(t,.0007,.02)*np.exp(-t*decay),loud,rng.uniform(-.65,.65))
def bass(at,n,d):
    t=times(d); p=tau*freq(n)*t
    wave=np.sin(p)+.43*np.sin(2*p+.8*np.exp(-22*t)*np.sin(4*p))+.15*np.sin(p*3)
    sound(at,np.tanh(1.8*wave)*env(t,.006,.045)*(.62+.38*np.exp(-t*7)),.53,pad=True)
def key(at,n,amp=.2,pan=0,decay=6):
    t=times(1.3); p=freq(n)*tau*t
    s=np.sin(p+1.6*np.exp(-t*16)*np.sin(p*2))+.34*np.sin(p*2.003)+.13*np.sin(p*4.01)
    s=s*np.exp(-decay*t)*env(t,.003,.09)
    for j in range(4):sound(at+.375*j,s,amp*.32**j,pan*(-1)**j,True)
def wash(at,notes,d,amp=.08):
    t=times(d)
    for i,n in enumerate(notes):
        p=tau*freq(n)*t
        for detune in [-.003,.003]:
            q=p*(1+detune)+rng.uniform(0,6)
            s=sum(np.sin(h*q)/h**1.4 for h in range(1,8))
            sound(at,s*env(t,.29,.57),amp,detune*225,True)
def sweep(end,d):
    t=times(d); u=t/d
    s=noise(t,[680,8200],'bandpass')*.42+np.sin(tau*75*d*(2**(4*u)-1)/np.log(16))*.22
    sound(end-d,s*u**2*env(t,.1,.008),.48)
    t=times(1.15);sound(end,noise(t,[300,11600],'bandpass')*np.exp(-t*4)*env(t,.006,.14),.19)
def tick(at,pitch,level=.16):
    t=times(.08)
    sound(at,np.sin(tau*t*pitch)*env(t,.001,.012)*np.exp(-50*t),level)
for at in (2,4,8,13,16,22,26,28):sweep(at,1.45 if at in (2,16,28) else .46)
for at,n in [(0,1175),(.125,880),(.5,587),(1,587),(1.5,1175),(1.625,1760),(12,1175),(12.075,587),(13,1175),(13.125,1760),(28,587),(28.125,880),(28.25,1175)]:tick(at,n)
chords={26:[50,57,65,76],22:[46,53,62,69],29:[53,60,69,76],24:[48,55,64,74]}
for b,n in enumerate([26,26,22,24,26,29,22,24,26,22,29,24,22,24,26]):
    at=b*2
    wash(at,chords[n],2.49 if b!=14 else 2,.044 if b<8 else .071)
    if b==0:
        bass(0,26,1.74)
        for j,m in enumerate([74,81,77,76]):key(j*.5,m,.22,-.45+.32*j,4)
        continue
    if b==14:
        kick(at);bass(at,26,1.71)
        for j,m in enumerate([50,57,65,76,81]):key(at+.052*j,m,.24,.23*j-.48,2.6)
        continue
    half=b in [6,11,12]
    for j in ([0,6,11] if half else [0,4,8,12]):
        if b==13 and j==12:continue
        kick(at+.125*j)
    for j in ([8] if half else [4,12]):snap(at+j*.125)
    for j in range(16):
        if j%4==2:hat(at+j*.125,.20,17)
        elif b>2 and j%2:hat(at+.008+j*.125,.08,77)
    for j,step,d in ([(0,0,5.8),(6,12,2),(10,0,4)] if half else [(0,0,3.45),(4,0,1.8),(6,12,1.6),(8,0,2.88),(11,7,.9),(12,0,2),(14,12,1.77)]):
        bass(at+j*.125,n+step,.125*d)
    for j in ([0,3,6,10,14] if b<8 or half else [0,2,3,5,6,8,9,11,12,14,15]):
        m=chords[n][[2,3,1,3,2,0,2,1][j%8]]
        key(at+.125*j,m+(12 if j in (0,3,10,14) else 0),.16 if b<8 else .2,(-1)**j*.5)
    if b in [7,13]:
        for k in range(8):snap(at+1.5+.0625*k,.12+k*.072)
    if 8<=b<=12:
        for j,m in [(0,81),(3,77),(6,76),(9,74),(12,72 if b%2 else 79)]:key(at+.125*j,m,.19,.1,4)
for at in (4,5,6,7,8,10,11,14,15,18,20,24,26,26.5,27,27.5):
    tick(at,1760 if at%2 else 1175,.10)
    hat(at,.17,45)
t=times(30)
mix+=bus*(1-.66*np.exp(-((t%.5)*14)))[:,None]
mix*=np.interp(t,[0,11.95,12,12.09,12.87,13,29,29.97],[1,1,.2,.013,.013,1,1,0])[:,None]
mix=sosfilt(butter(2,28,fs=sr,btype='highpass',output='sos'),mix,axis=0)
mix=.86*np.tanh(mix*1.19)
write(Path(__file__).parent/'MARATONE - Low Orbit.wav',sr,(mix*32767).astype('<i2'))
print('peak, rms dB',20*np.log10([abs(mix).max(),np.std(mix)]))
