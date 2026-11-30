#!/usr/bin/env python3
"""PharmaLead AI hackathon prototype. Standard library only; synthetic data."""
import csv, io, json, os, sqlite3
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from pathlib import Path

ROOT=Path(__file__).resolve().parent
DB=ROOT/'pharmalead.db'
REPS=[{'name':'Ananya Rao','territory':'Bengaluru','expertise':'Oncology','capacity':8}, {'name':'Arjun Mehta','territory':'Mysuru','expertise':'Diagnostics','capacity':8}, {'name':'Priya Nair','territory':'Bengaluru','expertise':'Cardiology','capacity':8}, {'name':'Vikram Shah','territory':'Shivamogga','expertise':'Vaccines','capacity':8}, {'name':'Neha Kapoor','territory':'Mangaluru','expertise':'Diagnostics','capacity':8}]
SEED=[
('Dr. Aditi Sharma','Asteria Multispecialty Hospital','Hospital','Bengaluru','Oncology','Conference','Quotation request',4,2500000,1,'Qualified','Ananya Rao','2026-11-28','Interested in an oncology diagnostics partnership.'),
('Rahul Menon','Nova Diagnostics','Laboratory','Mysuru','Diagnostics','Website','Demo request',3,1800000,1,'Contacted','Arjun Mehta','2026-11-22','Requested a walkthrough of the diagnostic portfolio.'),
('Dr. Priya Desai','Sankalp Heart Centre','Clinic','Bengaluru','Cardiology','Webinar','Product inquiry',3,1200000,1,'New','Priya Nair','2026-11-29','Attended the cardiology webinar.'),
('Kiran Patel','MedBridge Distributors','Distributor','Shivamogga','Vaccines','Referral','Quotation request',2,3200000,1,'Qualified','Vikram Shah','2026-11-27','Looking to expand regional vaccine distribution.'),
('Dr. Neha Kulkarni','LifePoint Labs','Laboratory','Mangaluru','Diagnostics','Campaign','Product inquiry',2,950000,1,'Contacted','Neha Kapoor','2026-11-20','Interested in diagnostic testing solutions.'),
('Vivek Reddy','Central City Hospital','Hospital','Bengaluru','Oncology','Conference','Demo request',4,2100000,1,'Proposal','Ananya Rao','2026-11-26','Discussed a potential product demonstration.'),
('Dr. Meera Joshi','CareFirst Clinic','Clinic','Mysuru','Cardiology','Website','General interest',1,450000,0,'New','','2026-11-29','Consent not yet recorded; promotional contact is on hold.'),
('Sanjay Kumar','HealthSpan Pharma','Distributor','Mangaluru','Vaccines','Referral','Product inquiry',2,1600000,1,'New','','2026-11-25','Exploring regional distribution options.')]

def connect():
 c=sqlite3.connect(DB); c.row_factory=sqlite3.Row; return c

def init():
 c=connect(); c.execute('''CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, organization TEXT NOT NULL, type TEXT, territory TEXT, interest TEXT, source TEXT, intent TEXT, engagement INTEGER, value INTEGER, consent INTEGER, stage TEXT, rep TEXT, updated TEXT, notes TEXT)''')
 c.execute('CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, event TEXT, timestamp TEXT)')
 if c.execute('SELECT COUNT(*) FROM leads').fetchone()[0]==0:
  c.executemany('INSERT INTO leads(name,organization,type,territory,interest,source,intent,engagement,value,consent,stage,rep,updated,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',SEED)
 c.commit(); c.close()

def evaluate(l):
 # Transparent, configurable-in-code heuristic, not a trained model or statistical prediction.
 org={'Hospital':20,'Laboratory':18,'Distributor':17,'Clinic':12,'HCP':10}.get(l['type'],10)
 intent={'Quotation request':25,'Demo request':20,'Product inquiry':14,'General interest':6}.get(l['intent'],6)
 engagement=min(max(int(l['engagement'] or 0),0),4)*5
 value=15 if l['value']>=2000000 else 10 if l['value']>=1000000 else 5
 territory=10 if any(r['territory'].lower()==(l['territory'] or '').lower() for r in REPS) else 3
 factors=[{'label':'Organization fit','points':org,'max':20},{'label':'Purchase intent','points':intent,'max':25},{'label':'Engagement','points':engagement,'max':20},{'label':'Opportunity value','points':value,'max':15},{'label':'Territory coverage','points':territory,'max':10}]
 score=sum(x['points'] for x in factors); priority='High' if score>=70 else 'Medium' if score>=50 else 'Low'
 return score,priority,factors

def recommend_rep(l, leads):
 out=[]
 for r in REPS:
  workload=sum(1 for x in leads if x['rep']==r['name'] and x['stage'] not in ('Won','Lost'))
  terr=(l['territory'] or '').lower()==r['territory'].lower(); spec=(l['interest'] or '').lower()==r['expertise'].lower()
  points=(45 if terr else 0)+(35 if spec else 0)+max(0,20-workload*3)
  out.append({'name':r['name'],'territory':r['territory'],'expertise':r['expertise'],'workload':workload,'capacity':r['capacity'],'match':points,'reason':('Territory match' if terr else 'Different territory')+' · '+('Product expertise match' if spec else 'Adjacent expertise')+f' · {workload} active leads'})
 return sorted(out,key=lambda x:(-x['match'],x['workload'],x['name']))

def enrich(row,leads):
 l=dict(row); l['score'],l['priority'],l['factors']=evaluate(l); matches=recommend_rep(l,leads); l['recommendation']=matches[0]
 try: l['days_since_update']=max(0,(datetime.now().date()-datetime.fromisoformat(l['updated']).date()).days)
 except: l['days_since_update']=0
 l['stalled']=l['days_since_update']>=7 and l['stage'] not in ('Won','Lost')
 l['conversion_indicator']=min(95,max(10,round(l['score']*0.85))) # heuristic, not a validated probability
 if not l['consent']: l['next_action']='Confirm and record consent before promotional outreach.'
 elif l['stage'] in ('Won','Lost'): l['next_action']='Review the outcome and document learnings.'
 elif l['stalled']: l['next_action']='Review this stalled opportunity and schedule a follow-up.'
 elif l['intent']=='Quotation request': l['next_action']='Prepare a compliant quotation and arrange a follow-up.'
 elif l['intent']=='Demo request': l['next_action']='Schedule a product demonstration with the decision-maker.'
 else: l['next_action']='Arrange a discovery call to understand requirements.'
 l['summary']=f"{l['organization']} is a {l['type'].lower()} in {l['territory']} interested in {l['interest']}. Their stated intent is {l['intent'].lower()}; the rule-based score is {l['score']}/90."
 return l

def snapshot():
 c=connect(); rows=[dict(r) for r in c.execute('SELECT * FROM leads ORDER BY id DESC')]; c.close(); return [enrich(r,rows) for r in rows]

def clean(d):
 required=['name','organization','type','territory','interest','source','intent']
 for k in required:
  if not str(d.get(k,'')).strip(): raise ValueError(k.replace('_',' ').title()+' is required')
 out={k:str(d.get(k,'')).strip()[:300] for k in required}
 out['engagement']=max(0,min(4,int(d.get('engagement') or 0))); out['value']=max(0,min(1000000000000,int(d.get('value') or 0))); out['consent']=1 if d.get('consent') in (1,True,'1','true','on') else 0
 out['stage']=d.get('stage','New') if d.get('stage','New') in ('New','Contacted','Qualified','Proposal','Won','Lost') else 'New'
 out['rep']=str(d.get('rep',''))[:100]; out['updated']=datetime.now().date().isoformat(); out['notes']=str(d.get('notes','')).strip()[:2000]; return out

def duplicate(d, exclude=None):
 c=connect(); rows=c.execute('SELECT id,name,organization FROM leads').fetchall(); c.close()
 return [dict(r) for r in rows if r['id']!=exclude and r['name'].strip().lower()==d['name'].strip().lower() and r['organization'].strip().lower()==d['organization'].strip().lower()]

class Handler(BaseHTTPRequestHandler):
 def end_headers(self):
  self.send_header('X-Content-Type-Options','nosniff')
  self.send_header('Referrer-Policy','same-origin')
  self.send_header('Cache-Control','no-store')
  if os.getenv('PUBLIC_HTTPS','').lower() in ('true','1','yes'):
   self.send_header('Strict-Transport-Security','max-age=31536000')
  policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
  if os.getenv('APP_ALLOW_EMBED','').lower() not in ('true','1','yes'):
   self.send_header('X-Frame-Options','DENY');policy+="; frame-ancestors 'none'"
  self.send_header('Content-Security-Policy',policy)
  super().end_headers()
 def same_origin(self):
  # Browser CSRF mitigation only, not authentication. Non-browser clients can forge Origin.
  origin=urlparse(self.headers.get('Origin',''));host=self.headers.get('Host','')
  return bool(host and origin.scheme in ('http','https') and origin.netloc.lower()==host.lower())
 def send_json(self,obj,status=200):
  b=json.dumps(obj).encode(); self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
 def body(self):
  if self.headers.get('Transfer-Encoding'): raise ValueError('Transfer encoding is not supported')
  n=int(self.headers.get('Content-Length','0'))
  if n<0 or n>1000000: raise ValueError('Request too large')
  return json.loads(self.rfile.read(n) or b'{}')
 def do_GET(self):
  path=urlparse(self.path).path
  if path=='/healthz': return self.send_json({'status':'ok'})
  if path=='/api/leads': return self.send_json(snapshot())
  if path=='/api/reps':
   rows=snapshot(); return self.send_json(recommend_rep({'territory':'','interest':''},rows))
  if path.startswith('/api/audit/'):
   c=connect(); rows=[dict(x) for x in c.execute('SELECT event,timestamp FROM audit WHERE lead_id=? ORDER BY id DESC LIMIT 20',(path.split('/')[-1],))]; c.close(); return self.send_json(rows)
  files={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/motion.css':'motion.css','/app.js':'app.js','/cinematic.js':'cinematic.js','/chatbot.js':'chatbot.js','/chatbot.js':'chatbot.js','/chatbot.css':'chatbot.css','/assets/logo-mark.png':'assets/logo-mark.png',,,'/assets/life-sciences-hero.png':'assets/life-sciences-hero.png','/assets/workspace-atmosphere.png':'assets/workspace-atmosphere.png'}
  if path not in files: self.send_error(404); return
  f=ROOT/files[path]; data=f.read_bytes(); self.send_response(200); self.send_header('Content-Type',{'html':'text/html; charset=utf-8','css':'text/css; charset=utf-8','js':'text/javascript; charset=utf-8','png':'image/png'}[f.suffix[1:]]); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
 def do_POST(self):
  path=urlparse(self.path).path
  if not self.same_origin(): return self.send_json({'error':'Invalid request origin'},403)
  try:
   if path=='/api/leads':
    data=self.body(); d=clean(data); dup=duplicate(d)
    if dup and not data.get('allow_duplicate'): return self.send_json({'error':'A lead with the same name and organization already exists.','duplicates':dup},409)
    c=connect(); keys=list(d); cur=c.execute('INSERT INTO leads('+','.join(keys)+') VALUES ('+','.join('?' for _ in keys)+')',[d[k] for k in keys]); id=cur.lastrowid
    if data.get('auto_assign'):
     leads=[dict(x) for x in c.execute('SELECT * FROM leads')]; rep=recommend_rep(d,leads)[0]['name']; c.execute('UPDATE leads SET rep=? WHERE id=?',(rep,id))
    c.execute('INSERT INTO audit(lead_id,event,timestamp) VALUES (?,?,?)',(id,'Lead captured'+(' and assigned' if data.get('auto_assign') else ''),datetime.now(timezone.utc).isoformat())); c.commit(); c.close(); return self.send_json({'id':id},201)
   if path.startswith('/api/leads/') and path.endswith('/assign'):
    id=int(path.split('/')[3]); c=connect(); row=c.execute('SELECT * FROM leads WHERE id=?',(id,)).fetchone()
    if not row: c.close(); return self.send_json({'error':'Lead not found'},404)
    rows=[dict(x) for x in c.execute('SELECT * FROM leads')]; rep=recommend_rep(dict(row),rows)[0]['name']; c.execute('UPDATE leads SET rep=?,updated=? WHERE id=?',(rep,datetime.now().date().isoformat(),id)); c.execute('INSERT INTO audit(lead_id,event,timestamp) VALUES (?,?,?)',(id,'Assigned to '+rep,datetime.now(timezone.utc).isoformat())); c.commit(); c.close(); return self.send_json({'rep':rep})
   self.send_error(404)
  except (ValueError,TypeError,json.JSONDecodeError) as e: self.send_json({'error':str(e)},400)
 def do_PATCH(self):
  if not self.same_origin(): return self.send_json({'error':'Invalid request origin'},403)
  try:
   parts=urlparse(self.path).path.split('/'); id=int(parts[3]); d=self.body()
   if 'stage' in d:
    stage=d['stage']
    if stage not in ('New','Contacted','Qualified','Proposal','Won','Lost'): raise ValueError('Invalid stage')
    field='stage'; value=stage; event='Stage changed to '+stage
   elif 'consent' in d:
    if not isinstance(d['consent'],bool): raise ValueError('Consent must be true or false')
    field='consent'; value=int(d['consent']); event='Promotional consent '+('recorded' if value else 'revoked')
   else: raise ValueError('Provide stage or consent')
   c=connect(); cur=c.execute('UPDATE leads SET '+field+'=?,updated=? WHERE id=?',(value,datetime.now().date().isoformat(),id))
   if not cur.rowcount: c.close(); return self.send_json({'error':'Lead not found'},404)
   c.execute('INSERT INTO audit(lead_id,event,timestamp) VALUES (?,?,?)',(id,event,datetime.now(timezone.utc).isoformat())); c.commit(); c.close(); self.send_json({'ok':True})
  except (IndexError,ValueError,TypeError,json.JSONDecodeError) as e: self.send_json({'error':str(e)},400)

if __name__=='__main__':
 init(); port=int(os.getenv('PORT','8000')); print(f'PharmaLead running at http://0.0.0.0:{port}',flush=True); ThreadingHTTPServer(('0.0.0.0',port),Handler).serve_forever()
