import os, json, io, wave, sys, hashlib
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
os.environ['HF_HUB_OFFLINE']='1'
import numpy as np
import mlx.core as mx
from mlx_audio.tts.utils import load_model

root=Path(__file__).resolve().parent
ref=root/'reference.wav'
assert hashlib.sha256(ref.read_bytes()).hexdigest()=='05b36a8fe05212c19572f36cf56faf7ea76f28ec7210ece87d911f488190d6e5'
styles={
 'plain':(None,1),
 'soft':('やわらかく、少し息の混じった声で、親しげにゆったり話す。語尾をふんわり伸ばす。',1.18),
 'sleepy':('少し眠そうに、のんびりと気だるげに話す。声量は控えめ。母音を長く伸ばし、語尾をゆるく上げる。',1.26),
 'playful':('甘えるような、いたずらっぽい口調。ゆっくり間を取りながら、歌うような抑揚で問いかける。',1.16)}
model=load_model(str(root/'model'),strict=True)
def render(text,style,speed=1):
    caption,scale=styles[style]
    result=next(model.generate(text=text,ref_audio=str(ref),style_caption=caption,duration_scale=scale/speed,rng_seed=0))
    x=np.asarray(result.audio).flatten()
    assert x.size and np.isfinite(x).all()
    buf=io.BytesIO()
    with wave.open(buf,'wb') as w:
        w.setparams((1,2,result.sample_rate,0,'NONE',''))
        w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
    mx.clear_cache()
    return buf.getvalue()
if '--compare' in sys.argv:
    for line,t in [('match','やってほしいことある？先生、呼んだ？面白いことない？お菓子ないの？ジュースは？'),('new','せんせい、おかえり～。今日は、何して遊ぶ～？')]:
        for key in styles:
            b=render(t,key)
            (root/f'{line}-{key}.wav').write_bytes(b)
            print(line,key,len(b),mx.get_peak_memory(),flush=True)
    sys.exit()

DEFAULT='sleepy'
class Voice(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)
    def log_message(self,*args):
        pass
    def reply(self,status,data,mime='application/json'):
        if not isinstance(data,bytes):
            data=json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)
    def allowed(self):
        if self.headers.get('Host') not in ('localhost:8025','127.0.0.1:8025') or self.headers.get('Origin'):
            self.reply(403,{'error':'Local clients only'})
            return False
        return True
    def do_GET(self):
        if not self.allowed():return
        if self.path!='/v1/models':return self.reply(404,{})
        self.reply(200,{'data':[{'id':'Hikari-Irodori-v5','object':'model'}],'default_voice':DEFAULT,'voices':list(styles)})
    def do_POST(self):
        if not self.allowed():return
        if self.path!='/v1/audio/speech':return self.reply(404,{})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=65536 or self.headers.get_content_type()!='application/json' or 'Transfer-Encoding' in self.headers:raise ValueError
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):raise ValueError
            text=data.get('input')
            speed=float(data.get('speed',1))
            if not isinstance(text,str) or not 0<len(text.strip())<=500 or not .5<=speed<=2 or data.get('stream') or data.get('response_format','wav')!='wav':raise ValueError
            voice=data.get('voice')
            if not isinstance(voice,str) or voice not in styles:voice=DEFAULT
        except (ValueError,TypeError,OverflowError,RecursionError):
            return self.reply(400,{'error':'Use 1-500 characters, WAV and speed 0.5-2'})
        try:
            buf=render(text,voice,speed)
        except Exception as exc:
            return self.reply(500,{'error':type(exc).__name__})
        self.reply(200,buf,'audio/wav')
HTTPServer(('127.0.0.1',8025),Voice).serve_forever()
