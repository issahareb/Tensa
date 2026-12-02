import {legalPage, legalProfile} from './legal.mjs';
import {noindexPath,sendSeo} from './seo.mjs';
import {createCheckout} from './checkout.mjs';
import {waitlistNotice} from './waitlist-notice.mjs';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes,createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { mkdirSync,readFileSync,existsSync,createReadStream,statSync } from 'node:fs';
import { resolve,extname } from 'node:path';
const dir=process.env.DATA_DIR||'./data';mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(resolve(dir,'tensa.sqlite'));db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS subscribers (id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL,confirmed_at TEXT,token_hash TEXT,token_expires INTEGER,consent_version TEXT NOT NULL,discount TEXT,mail_sent INTEGER DEFAULT 0);`);
const columns=new Set(db.prepare('PRAGMA table_info(subscribers)').all().map(c=>c.name));for(const [name,type] of [['discount_percent','INTEGER DEFAULT 15'],['send_attempts','INTEGER DEFAULT 0'],['last_attempt','INTEGER DEFAULT 0'],['notice_pending','INTEGER NOT NULL DEFAULT 0'],['notice_retry_at','INTEGER NOT NULL DEFAULT 0']])if(!columns.has(name))db.exec(`ALTER TABLE subscribers ADD COLUMN ${name} ${type}`);
const setting=(k,d='')=>db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value??d;
const set=(k,v)=>db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,String(v));
const checkout=createCheckout({db,setting});
const hash=s=>createHash('sha256').update(s).digest('hex');
const secret=process.env.ADMIN_PASSWORD;const secure=process.env.NODE_ENV==='production';
const sign=s=>createHmac('sha256',secret||'disabled').update(s).digest('hex');
function equal(a,b){return typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))}
function admin(req){if(!secret)return false;const c=(req.headers.cookie||'').match(/(?:^|; )tensa_session=([^;]+)/)?.[1];if(!c)return false;const [time,sig]=c.split('.');return Number(time)>Date.now()&&equal(sig,sign(time))}
const buckets=new Map();function rate(req){const key=secure?(req.headers['x-forwarded-for']||req.socket.remoteAddress):req.socket.remoteAddress;const now=Date.now();let b=buckets.get(key);if(!b||b.time<now-600000){b={time:now,n:0};buckets.set(key,b)}if(buckets.size>10000)for(const [k,v]of buckets)if(v.time<now-600000)buckets.delete(k);return ++b.n<=15}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>10000)throw Error('too_large')}return JSON.parse(s||'{}')}
const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
const ready=()=>!!(mailConfigured()&&process.env.PUBLIC_URL&&legalProfile().complete);
const pendingNotices = db.prepare(
  'SELECT email, created_at FROM subscribers WHERE notice_pending=1 AND notice_retry_at<=? ORDER BY notice_retry_at, id LIMIT 10'
);
const noticesInFlight = new Set();

async function sendWaitlistNotice(row) {
  if (!mailConfigured() || noticesInFlight.has(row.email)) return;
  noticesInFlight.add(row.email);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'waitlist-notice/' + hash(JSON.stringify([row.email, row.created_at])),
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: ['info@tensa.shop'],
        ...waitlistNotice(row.email, row.created_at),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error('waitlist_notice_failed');
    db.prepare('UPDATE subscribers SET notice_pending=0 WHERE email=?').run(row.email);
  } catch {
    db.prepare('UPDATE subscribers SET notice_retry_at=? WHERE email=?').run(Date.now() + 900000, row.email);
    console.warn('Waitlist notification deferred; no personal data logged.');
  } finally {
    noticesInFlight.delete(row.email);
  }
}

async function flushWaitlistNotices() {
  if (!mailConfigured()) return;
  for (const row of pendingNotices.all(Date.now())) await sendWaitlistNotice(row);
}

setInterval(flushWaitlistNotices, 60000).unref();
async function mail(email,token){const link=`${process.env.PUBLIC_URL}/confirm?token=${token}`;const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.MAIL_FROM,to:[email],subject:'TENSA. — Bestätige deinen Zugang zu Drop 001',html:`<h1>TENSA.</h1><p>Bestätige deine E-Mail, um einmalig zum Launch informiert zu werden und 15 % Rabatt auf deinen ersten Drop-001-Einkauf zu erhalten. Nicht kombinierbar. Link 24 Stunden gültig.</p><p><a href="${link}">E-Mail bestätigen</a></p><p>Wenn du dich nicht eingetragen hast, ignoriere diese Nachricht.</p>`})});if(!r.ok)throw Error('mail_failed')}
let flushing=false;
async function flushConfirmations(){if(flushing||!ready())return;flushing=true;try{const rows=db.prepare('SELECT * FROM subscribers WHERE confirmed_at IS NULL AND mail_sent=0 AND send_attempts<5 AND last_attempt<? LIMIT 5').all(Date.now()-900000);for(const row of rows){const token=randomBytes(32).toString('hex');db.prepare('UPDATE subscribers SET token_hash=?,token_expires=?,send_attempts=send_attempts+1,last_attempt=? WHERE id=?').run(hash(token),Date.now()+86400000,Date.now(),row.id);try{await mail(row.email,token);db.prepare('UPDATE subscribers SET mail_sent=1 WHERE id=?').run(row.id)}catch{console.warn('Confirmation delivery deferred; no personal data logged.')}}}finally{flushing=false}}
const confirmationTimer=setInterval(flushConfirmations,60000);confirmationTimer.unref();
function file(res,path,req=null){try{if(extname(path)==='.bin'){const size=statSync(path).size;res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':size,'Cache-Control':'public,max-age=300'});if(req?.method==='HEAD'){res.end();return}const stream=createReadStream(path);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return}const data=readFileSync(path);const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.json':'application/json','.mp4':'video/mp4','.glb':'model/gltf-binary','.woff2':'font/woff2','.ttf':'font/ttf'}[extname(path)]||'application/octet-stream';if(req?.headers.range&&extname(path)==='.mp4'){const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!match){res.writeHead(416,{'Content-Range':`bytes */${data.length}`});res.end();return}const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),data.length-1):data.length-1;if(start> end||start>=data.length){res.writeHead(416,{'Content-Range':`bytes */${data.length}`});res.end();return}res.writeHead(206,{'Content-Type':mime,'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${data.length}`,'Content-Length':end-start+1});res.end(data.subarray(start,end+1));return}res.writeHead(200,{'Accept-Ranges':'bytes','Content-Length':data.length,'Content-Type':mime,'Cache-Control':extname(path)==='.html'?'no-store':'public,max-age=300'});res.end(data)}catch{json(res,404,{error:'Nicht gefunden'})}}
const server=http.createServer(async(req,res)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');const url=new URL(req.url,'http://localhost');const auth=admin(req);try{
 const launched=setting('launched')==='true';
 if(noindexPath(url.pathname,launched))res.setHeader('X-Robots-Tag','noindex, nofollow');
 if(sendSeo(req,res,url.pathname,launched))return;
 if(['GET','HEAD'].includes(req.method)&&['/index.html','/gate/','/shop/'].includes(url.pathname)){res.writeHead(301,{Location:url.pathname==='/shop/'?'/shop'+url.search:'/gate'+url.search});res.end();return;}
 if(req.method==='POST'){const origin=req.headers.origin;if(origin&&!['https://www.tensa.shop','https://tensa.shop',process.env.PUBLIC_URL,`http://${req.headers.host}`].includes(origin)){json(res,403,{error:'Ungültiger Ursprung'});return}}
 if(url.pathname==='/api/checkout/webhook'&&req.method==='POST'){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>262144){json(res,413,{error:'Payload zu groß'});return}chunks.push(chunk)}checkout.webhook(Buffer.concat(chunks),req.headers['stripe-signature']);json(res,200,{received:true});return}
 if(url.pathname==='/api/apple-pay/webhook'&&req.method==='POST'){
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>262144){json(res,413,{error:'Payload zu groß'});return}chunks.push(chunk)}
   await checkout.paypal.webhook(JSON.parse(Buffer.concat(chunks).toString()),req.headers);json(res,200,{received:true});return;
 }
 if(['/api/apple-pay/orders','/api/apple-pay/capture','/api/orders/manual'].includes(url.pathname)&&req.method==='POST'){
   if(!rate(req)){json(res,429,{error:'Bitte warte kurz.'});return}
   try{const b=await body(req);const result=url.pathname==='/api/apple-pay/orders'?await checkout.paypal.start(b):url.pathname==='/api/apple-pay/capture'?await checkout.paypal.capture(b):checkout.manual.start(b);json(res,200,result)}
   catch(e){json(res,e.status||502,{error:e.status?e.message:'Die Zahlung konnte nicht bestätigt werden. Bitte wiederhole denselben Versuch oder kontaktiere uns.'})}return;
 }
 if(url.pathname==='/api/apple-pay/status'&&req.method==='POST'){
   const b=await body(req),row=checkout.orders.get(b.requestId);if(!row||row.provider!=='paypal'||row.session_id!==b.orderId){json(res,404,{error:'Bestellung nicht gefunden'});return}json(res,200,{status:row.status});return;
 }
 if(url.pathname==='/.well-known/apple-developer-merchantid-domain-association'){
   if(!['GET','HEAD'].includes(req.method)){json(res,405,{error:'Nicht erlaubt'});return}
   const path=process.env.APPLE_PAY_DOMAIN_ASSOCIATION_FILE;if(!path||!existsSync(path)){json(res,404,{error:'Nicht eingerichtet'});return}
   const data=readFileSync(path);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length,'Cache-Control':'public,max-age=300'});res.end(req.method==='HEAD'?undefined:data);return;
 }
 if(url.pathname==='/api/checkout'&&req.method==='POST'){if(!rate(req)){json(res,429,{error:'Bitte warte kurz.'});return}try{json(res,200,await checkout.start(await body(req)))}catch(e){json(res,e.status||502,{error:e.status?e.message:'Die Zahlungsseite ist gerade nicht erreichbar. Bitte erneut versuchen.'})}return}
 if(url.pathname==='/api/checkout/status'&&req.method==='GET'){json(res,200,checkout.status(url.searchParams.get('session_id')));return}
 if(url.pathname==='/health'){json(res,200,{ok:true});return}
 if(url.pathname==='/api/config'){json(res,200,{launched:setting('launched')==='true',waitlistReady:ready(),heroImage:existsSync('dist/assets/reveal.webp')?'/assets/reveal.webp':null,film:existsSync('private/product-turn.mp4')?'/product-media/product-turn.mp4':null,productFront:existsSync('private/front.webp')?'/product-media/front.webp':null,productBack:existsSync('private/back.webp')?'/product-media/back.webp':null,price:setting('price'),...checkout.publicConfig(),admin:auth});return}
 if(url.pathname==='/api/waitlist'&&req.method==='POST'){
 if(setting('launched')==='true'){json(res,409,{error:'Die Vorab-Anmeldung ist beendet. Der Drop ist jetzt im Shop.'});return}
 if(!rate(req)){json(res,429,{error:'Bitte warte kurz und versuche es später erneut.'});return}
 const b=await body(req);if(b.website){json(res,200,{message:'Bitte prüfe dein Postfach.'});return}
 const email=String(b.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||b.consent!==true){json(res,400,{error:'Bitte gib eine gültige E-Mail ein und bestätige die Einwilligung.'});return}
 const old=db.prepare('SELECT * FROM subscribers WHERE email=?').get(email);
 if(!old){
  const createdAt = new Date().toISOString();
  db.prepare('INSERT INTO subscribers(email,created_at,consent_version,discount_percent,notice_pending) VALUES(?,?,?,15,1)').run(email,createdAt,'launch-15-v2');
  void sendWaitlistNotice({email, created_at: createdAt});
 }
 else if(!old.confirmed_at&&(!old.token_expires||old.token_expires<Date.now()))db.prepare('UPDATE subscribers SET mail_sent=0,send_attempts=0,discount_percent=15,consent_version=? WHERE id=?').run('launch-15-v2',old.id);
 if(ready()){await flushConfirmations();json(res,202,{message:'Deine Adresse ist vorgemerkt. Bestätige sie über die E-Mail, die wir dir zusenden. Du erhältst zum Launch deinen 15-%-Code.'})}
 else json(res,202,{message:'Deine Adresse ist vorgemerkt. Die Bestätigungs-Mail folgt, sobald unser Versand bereit ist. Zum Launch erhältst du 15 % Rabatt.'});return}
 if(url.pathname==='/confirm'){const token=url.searchParams.get('token')||'';const row=db.prepare('SELECT * FROM subscribers WHERE token_hash=? AND token_expires>?').get(hash(token),Date.now());if(!row){res.writeHead(302,{Location:'/gate?confirmation=expired'});res.end();return}db.prepare('UPDATE subscribers SET confirmed_at=?,token_hash=NULL,discount=? WHERE id=?').run(new Date().toISOString(),'TNSA-'+randomBytes(5).toString('hex').toUpperCase(),row.id);res.writeHead(302,{Location:'/gate?confirmation=success'});res.end();return}
 if(url.pathname==='/api/admin/login'&&req.method==='POST'){if(!rate(req)){json(res,429,{error:'Bitte später erneut versuchen.'});return}const b=await body(req);if(!secret||!equal(hash(String(b.password||'')),hash(secret))){json(res,401,{error:'Zugang nicht möglich.'});return}const time=String(Date.now()+8*3600000);res.setHeader('Set-Cookie',`tensa_session=${time}.${sign(time)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure?'; Secure':''}`);json(res,200,{ok:true});return}
 if(url.pathname.startsWith('/api/admin/')){if(!auth){json(res,401,{error:'Anmeldung erforderlich'});return}if(url.pathname==='/api/admin/orders'&&req.method==='GET'){json(res,200,{orders:checkout.manual.list()});return}
 if(url.pathname==='/api/admin/orders/action'&&req.method==='POST'){const b=await body(req);json(res,200,b.action==='reconcile_paypal'?await checkout.paypal.reconcile(b.id):checkout.manual.update(b.id,b.action));return}
 if(url.pathname==='/api/admin/state'){json(res,200,{launched:setting('launched')==='true',price:setting('price'),subscribers:db.prepare('SELECT count(*) total,sum(confirmed_at IS NOT NULL) confirmed FROM subscribers').get(),waitlistReady:ready(),legalReady:legalProfile().complete,missingSetup:['RESEND_API_KEY','MAIL_FROM','PUBLIC_URL','SHOP_OPERATOR','SHOP_ADDRESS','CONTACT_EMAIL','PRIVACY_RETENTION_TEXT'].filter(key=>!process.env[key])});return}if(url.pathname==='/api/admin/launch'&&req.method==='POST'){const b=await body(req);if(b.launched&&!setting('price')){json(res,400,{error:'Zuerst den finalen Preis festlegen.'});return}set('launched',b.launched===true);json(res,200,{launched:b.launched===true});return}if(url.pathname==='/api/admin/price'&&req.method==='POST'){const b=await body(req);if(!Number.isFinite(b.price)||b.price<=0||b.price>10000){json(res,400,{error:'Ungültiger Preis'});return}set('price',b.price);json(res,200,{ok:true});return}if(url.pathname==='/api/admin/export'){res.setHeader('Content-Disposition','attachment; filename="tensa-waitlist.csv"');res.setHeader('Content-Type','text/csv');res.setHeader('Cache-Control','no-store');const rows=db.prepare('SELECT email,confirmed_at,discount,discount_percent FROM subscribers WHERE confirmed_at IS NOT NULL').all();const csv=v=>'"'+(String(v).match(/^[=+@-]/)?"'":'')+String(v).replaceAll('"','""')+'"';res.end('email,confirmed_at,discount,discount_percent\n'+rows.map(r=>Object.values(r).map(csv).join(',')).join('\n'));return}json(res,404,{error:'Nicht gefunden'});return}
 if(url.pathname==='/studio/light'||url.pathname==='/studio/halo'){if(!auth){res.writeHead(302,{Location:'/studio'});res.end();return}file(res,'private/light.html');return}
 if(url.pathname==='/studio'){file(res,'private/studio.html');return}
 if(url.pathname==='/gate'){file(res,'dist/index.html');return}
 if(url.pathname==='/shop'){file(res,'private/shop.html');return}
 if(url.pathname.startsWith('/product-media/')){if(setting('launched')!=='true'&&!auth){res.writeHead(302,{Location:'/'});res.end();return}const base=resolve('private');const path=resolve(base,url.pathname.slice('/product-media/'.length));if(!path.startsWith(base+'/')||!['.webp','.mp4','.jpg','.png'].includes(extname(path))){json(res,404,{error:'Nicht gefunden'});return}file(res,path,req);return}
 if(url.pathname==='/privacy'||url.pathname==='/imprint'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(legalPage(url.pathname.slice(1)));return}
 if(req.method!=='GET'&&req.method!=='HEAD'){json(res,405,{error:'Nicht erlaubt'});return}if(url.pathname==='/'){if(setting('launched')==='true'&&!url.searchParams.has('gate')){res.writeHead(302,{Location:'/shop'});res.end();return}res.writeHead(302,{Location:'/gate'+url.search});res.end();return}const base=resolve('dist');const path=resolve(base,'.'+decodeURIComponent(url.pathname));if(!path.startsWith(base+'/')){json(res,404,{error:'Nicht gefunden'});return}file(res,path,req);
 }catch(e){json(res,e.status||400,{error:e.message==='mail_failed'?'Der Versand ist gerade nicht möglich. Bitte versuche es später erneut.':'Die Anfrage konnte nicht verarbeitet werden.'})}});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('TENSA listening'));
