/* Estrae da zigbee-herdsman-converters e zigbee-herdsman (licenza MIT, Koen Kanters e altri):
     - tutti i cluster, gli attributi e i comandi, standard e dei produttori
     - per ogni modello, cosa fa Zigbee2MQTT al primo collegamento (binding, reporting, scritture, comandi, letture)
   Non legge il sorgente: carica le librerie vere, esegue la procedura "configure" di ogni modello su un dispositivo
   finto e registra le richieste, già convertite nei byte che viaggiano su Zigbee.

   Uso:  cd tools && npm install && npm run estrai

   Formato del file prodotto
     clusters: [ID, nome, 0 standard | 1 estensione | 2 produttore, codice produttore, attributi, comandi]
        attributi: [ID, nome, tipo, accesso (1 legge, 2 scrive, 4 invia), codice produttore?]    comandi: [ID, nome]
     configs: liste di passi, condivise tra i modelli. Endpoint 0 = tutti gli endpoint che hanno quel cluster
        ['b',ep,cluster]  ['r',ep,cluster,prod,[[attributo,tipo,min,max,variazione,1?]]]  ['w',ep,cluster,prod,[[attributo,tipo,hex]]]
          (con 1 finale la variazione è in W, A, V o kWh e va moltiplicata per divisore/moltiplicatore del dispositivo)
        ['c',ep,cluster,prod,comando,hex,nome]  ['q',ep,cluster,prod,[attributi]]
        Segnaposto negli hex: {C} IEEE del coordinatore, {U} ora UTC dal 2000, {L} ora locale dal 2000, {X} ora UTC dal 1970, {Y} locale,
        {Z} fuso orario, {A}/{B} inizio e fine dell'ora legale
     models: {v produttore, m modello, d descrizione, h file sorgente, z:[ModelId], f:[[ModelId, Manufacturer]], k:[indici in clusters], c indice in configs (configure), a indice in configs (a ogni collegamento), x:1 se incompleta} */
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
process.env.TZ='Etc/GMT-1'; // ora locale = UTC+1 fissa: distingue nei dati l'ora locale da quella UTC
const out=path.resolve(process.argv[2]||'zigbee2mqtt.json'),here=path.dirname(fileURLToPath(import.meta.url));
const find=n=>{for(let d=process.env.Z2M_DIR||here;;d=path.dirname(d)){const p=path.join(d,'node_modules',n);if(fs.existsSync(p))return p;if(d===path.dirname(d))throw Error(`${n} non trovato: esegui prima npm install`)}};
const R=find('zigbee-herdsman-converters'),rq=createRequire(path.join(R,'package.json')),imp=f=>import(pathToFileURL(f)),pkg=JSON.parse(fs.readFileSync(path.join(R,'package.json')));
const zhc=await imp(path.join(R,'dist/index.js')),hp=rq.resolve('zigbee-herdsman'),Z=(m=>m.Zcl??m.default.Zcl)(await imp(hp));
let hd=path.dirname(hp);while(!fs.existsSync(path.join(hd,'package.json')))hd=path.dirname(hd);const hv=JSON.parse(fs.readFileSync(path.join(hd,'package.json'))).version;

/* orologio fermo e attese azzerate: il risultato non dipende da quando si esegue */
const T=Date.UTC(2026,0,15,9,26,51),RD=Date,U=T/1000-946684800,X=T/1000,LOC=3600;
globalThis.Date=class extends RD{constructor(...a){a.length?super(...a):super(T)}static now(){return T}};
const sT=globalThis.setTimeout;let pend=0;globalThis.setTimeout=(f,t,...a)=>{if(t>20000)return{unref(){},ref(){},[Symbol.toPrimitive]:()=>0}; /* attese lunghe = letture periodiche, non configurazione */pend++;return sT(async()=>{try{await f(...a)}finally{pend--}},0)};Math.random=()=>.5;
const cT=globalThis.clearTimeout;globalThis.clearTimeout=x=>{if(x?.hasRef){if(!x._destroyed&&pend>0)pend--;cT(x)}};const settle=async()=>{for(let i=0;i<300;i++){await new Promise(r=>setImmediate(r));if(!pend)break;await new Promise(r=>sT(r,1))}pend=0};
globalThis.setInterval=()=>({unref(){},ref(){},[Symbol.toPrimitive]:()=>0});
for(const k of['log','info','debug','warn','error'])console[k]=k==='log'?console.log:()=>{};const say=console.log.bind(console);console.log=()=>{};
const COORD='0x1122334455667788',le=(v,n)=>{let s='';for(let i=0;i<n;i++){s+=(v&255).toString(16).padStart(2,'0');v=Math.floor(v/256)}return s.toUpperCase()};
const marks=[['8877665544332211','{C}'],[le(U,4),'{U}'],[le(U+LOC,4),'{L}'],[le(X,4),'{X}'],[le(X+LOC,4),'{Y}'],...[-2,-1,1,2].flatMap(i=>[[le(U+i,4),'{U}'],[le(U+LOC+i,4),'{L}'],[le(X+LOC+i,4),'{Y}']])];
const mark=h=>{for(const[a,b]of marks){let i=h.indexOf(a);if(i>=0&&i%2===0)h=h.slice(0,i)+b+h.slice(i+a.length)}return h};

const PRIV=Array.from({length:1024},(_,i)=>({name:'',ID:0xFC00+i})).concat({name:'',ID:0x6600});
function fake(raw,div){
  let log=[],skip=0;const eps={},cc={},own=[];let dev;
  const cl=(c,mc)=>typeof c==='object'?c:Z.Utils.getCluster(c,mc??undefined,cc);
  const code=(c,keys,o)=>{for(const k of keys){const a=Z.Utils.getClusterAttribute(c,k,undefined);if(a?.manufacturerCode!==undefined)return a.manufacturerCode??0}if(o&&'manufacturerCode'in o)return o.manufacturerCode??0;return c.manufacturerCode??0};
  const bytes=(type,c,cmd,mc,pl,dir=0)=>{const b=Z.ZclFrame?null:0,F=Z.Frame??Z.ZclFrame,f=F.create(type,dir,false,mc||undefined,1,cmd,c,pl,cc).toBuffer();return Buffer.from(f).subarray(mc?5:3).toString('hex').toUpperCase()};
  const atype=(c,a)=>typeof a==='object'?[a.ID,a.type]:(x=>{if(!x)throw Error('attributo ignoto '+a);return[x.ID,x.type]})(Z.Utils.getClusterAttribute(c,a,undefined));
  const all=()=>[...Object.entries(cc),...Object.entries(Z.Clusters)].map(([name,c])=>({name,ID:c.ID})).concat(PRIV),val=(c,a)=>/cieaddr/i.test(String(a))?COORD:/divisor/i.test(String(a))||(cl(c).ID===0xB04&&[0x601,0x603,0x605].includes(a))||(cl(c).ID===0x702&&a===0x302)?div:1;
  const ep=id=>eps[id]??={constructor:{name:'Endpoint'},ID:id,deviceIeeeAddress:'0x0',deviceNetworkAddress:1,inputClusters:[],outputClusters:[],binds:[],configuredReportings:[],meta:{},clusters:{},
    supportsInputCluster:()=>true,supportsOutputCluster:()=>true,getInputClusters:all,getOutputClusters:all,addBinding(){},getClusterAttributeValue:val,saveClusterAttributeKeyValue(){},hasPendingRequests:()=>false,getDevice:()=>dev,save(){},
    async bind(c){log.push(['b',id,cl(c).ID])},async unbind(){},async addToGroup(){},async removeFromGroup(){},async defaultResponse(){},
    async configureReporting(c,items,o){const k=cl(c,o?.manufacturerCode),mc=code(k,items.map(i=>i.attribute).filter(a=>typeof a!=='object'),o);log.push(['r',id,k.ID,mc,items.map(i=>{const[a,t]=atype(k,i.attribute),ch=i.reportableChange;return[a,t,i.minimumReportInterval,i.maximumReportInterval,ch==null?0:Array.isArray(ch)?ch[1]:Number(ch)]})])},
    async read(c,a,o){const k=cl(c,o?.manufacturerCode),mc=code(k,a,o),ids=a.map(x=>typeof x==='object'?x.ID:typeof x==='number'?x:atype(k,x)[0]);log.push(['q',id,k.ID,mc,ids]);return Object.fromEntries(a.map(x=>[typeof x==='object'?x.ID:x,val(c,x)]))},
    async write(c,v,o){const k=cl(c,o?.manufacturerCode),mc=code(k,Object.keys(v),o),L=[];for(const n in v){const a=Z.Utils.getClusterAttribute(k,n,o?.manufacturerCode??undefined),raw=!a&&!isNaN(Number(n));if(!a&&!raw)throw Error('attributo ignoto '+n);const i=a?a.ID:+n,t=a?a.type:v[n].type,d=a?Z.Utils.processAttributeWrite(a,v[n]):v[n].value;
        let h=bytes(0,k,'write',mc,[{attrId:i,attrData:d,dataType:t}]).slice(6);h=k.ID===10&&i>=2&&i<=4?['{Z}','{A}','{B}'][i-2]:mark(h);L.push([i,t,h])}log.push(['w',id,k.ID,mc,L])},
    async writeUndiv(c,v,o){return this.write(c,v,o)},async writeStructured(){throw Error('scrittura strutturata')},
    async command(c,n,p,o){if(o?.srcEndpoint){skip=1;return{}}const k=cl(c,o?.manufacturerCode),q=Z.Utils.getClusterCommand(k,n),mc=o&&'manufacturerCode'in o?o.manufacturerCode??0:q.manufacturerCode??k.manufacturerCode??0;let h=mark(bytes(1,k,q.name??n,mc,p??{}));if(k.ID===0xEF00&&q.name==='dataRequest')h='0001'+h.slice(4); /* Tuya: numero progressivo */log.push(['c',id,k.ID,mc,q.ID,h,q.name??String(n)]);return{}},
    async commandResponse(c,n,p,o){const k=cl(c,o?.manufacturerCode);skip=1},async zclCommand(c,n,p,l,o){return this.command(c,n,p,o)}};
  dev={constructor:{name:'Device'},addCustomCluster(n,c){own.push([n,c]);const b=cc[n]??Z.Clusters[n];cc[n]=b?{name:c.name,ID:c.ID,manufacturerCode:c.manufacturerCode,attributes:{...b.attributes,...c.attributes},commands:{...b.commands,...c.commands},commandsResponse:{...b.commandsResponse,...c.commandsResponse}}:c},customClusters:cc,meta:{},getEndpoint:i=>ep(i),getEndpointByDeviceType:()=>ep(1),ieeeAddr:'0x0',networkAddress:1,modelID:(typeof raw.zigbeeModel?.[0]==='string'?raw.zigbeeModel[0]:raw.fingerprint?.[0]?.modelID)??'',manufacturerName:raw.fingerprint?.[0]?.manufacturerName??'',manufacturerID:0,save(){},async interview(){},async updateGenBasic(){},async ping(){},powerSource:'Mains (single phase)',type:'Router',softwareBuildID:'1',applicationVersion:1,hardwareVersion:1,dateCode:'20250101',interviewCompleted:true,interviewState:'SUCCESSFUL',genBasic:{},get endpoints(){return[ep(0)]},checkinInterval:0,pendingRequestTimeout:0};
  return{dev,own,cc,take(){const l=log;log=[];return l},get skip(){return skip}}}
const co={constructor:{name:'Endpoint'},ID:1,deviceIeeeAddress:COORD,supportsInputCluster:()=>true,bind(){},inputClusters:[],outputClusters:[],getDevice:()=>({ieeeAddr:COORD,endpoints:[co],getEndpoint:()=>co})};

const C=[],ci=new Map(),std=new Set(Object.values(Z.Clusters).map(c=>c.ID)),names=new Set(Object.keys(Z.Clusters));
const addC=(n,c,k)=>{const acc=a=>(a.read!==false?1:0)|(a.write?2:0)|(a.report?4:0),e=[c.ID,n,k,c.manufacturerCode??0,Object.entries(c.attributes??{}).map(([an,a])=>[a.ID,an,a.type,acc(a),...(a.manufacturerCode!=null&&a.manufacturerCode!==c.manufacturerCode?[a.manufacturerCode]:[])]),Object.entries(c.commands??{}).map(([cn,x])=>[x.ID,cn])],s=JSON.stringify(e);if(!ci.has(s)){ci.set(s,C.length);C.push(e)}return ci.get(s)};
for(const[n,c]of Object.entries(Z.Clusters))addC(n,c,0);
const K=[],ki=new Map(),addK=s=>{const j=JSON.stringify(s);if(!ki.has(j)){ki.set(j,K.length);K.push(s)}return ki.get(j)};
const clean=s=>String(s??'').replace(/\0/g,'').trim(),uniq=a=>[...new Map(a.map(x=>[JSON.stringify(x),x])).values()];
/* unisce i passi ripetuti: un binding una volta sola, per ogni attributo vale l'ultimo reporting */
function tidy(L){const seen=new Map(),o=[];for(const s of L){if(s[0]==='r'){for(const a of s[4]){const k=['r',s[1],s[2],s[3],a[0]].join();if(seen.has(k))seen.get(k).splice(0,6,...a);else{let g=o.find(x=>x[0]==='r'&&x[1]===s[1]&&x[2]===s[2]&&x[3]===s[3]&&x[4].length<4);if(!g){g=['r',s[1],s[2],s[3],[]];o.push(g)}const n=[...a];g[4].push(n);seen.set(k,n)}}}
    else if(s[0]==='q'){const n=s[4].filter(a=>{const k=['q',s[1],s[2],s[3],a].join();return seen.has(k)?false:(seen.set(k,1),true)});for(const a of n){let g=o.find(x=>x[0]==='q'&&x[1]===s[1]&&x[2]===s[2]&&x[3]===s[3]&&x[4].length<6);if(!g){g=['q',s[1],s[2],s[3],[]];o.push(g)}g[4].push(a)}}
    else{const k=JSON.stringify(s);if(!seen.has(k)){seen.set(k,1);o.push(s)}}}
  const auto=new Set(o.filter(s=>s[0]==='b'&&!s[1]).map(s=>s[2]));return o.filter(s=>!(s[0]==='b'&&s[1]===1&&auto.has(s[2])&&!o.some(x=>x[1]>1)))}
/* --- Funzioni di ogni modello ("exposes"): per ogni valore si chiama il convertitore vero e si registrano i byte ---
   expo: {n nome, p endpoint con nome, t tipo b|n|e, a accesso (1 stato, 2 scrive, 4 legge), u unità, d descrizione, r [min,max,passo],
     g passi di lettura, s scrittura: {v:[[valore,passi]]} oppure {n:[passi con {N}, byte, 1 se big endian, 1 se con segno, k, q]} (grezzo = k*valore+q),
     x lettura: [cluster, attributo, {m:[[grezzo,valore]]} | {k:[k,q]} (valore = k*grezzo+q) | {l:1} lux, 1 se dipende dal divisore]; per Tuya l'attributo è il datapoint} */
const EX=[],ei=new Map(),addE=e=>{const j=JSON.stringify(e);if(!ei.has(j)){ei.set(j,EX.length);EX.push(e)}return ei.get(j)};
const EL=[],li=new Map(),addL=l=>{const j=JSON.stringify(l);if(!li.has(j)){li.set(j,EL.length);EL.push(l)}return li.get(j)};
const race=p=>Promise.race([p,new Promise((_,r)=>sT(()=>r(Error('troppo lunga')),400))]),num=v=>+(+v).toPrecision(9);
const flat=l=>l.flatMap(e=>e.features&&!['composite','list'].includes(e.type)?flat(e.features):[e]);
/* cerca nell'hex il numero che cresce in modo lineare con il valore */
function slot(X,H){const L=H[0].length/2;if(H.some(h=>h.length!==L*2))return null;let f=0;while(f<L&&H.every(h=>h.substr(f*2,2)===H[0].substr(f*2,2)))f++;if(f===L)return null;let e=L;while(H.every(h=>h.substr(e*2-2,2)===H[0].substr(e*2-2,2)))e--;
  const rd=(h,o,n,be,sg)=>{let v=0n;for(let i=0;i<n;i++)v=v<<8n|BigInt(parseInt(h.substr((be?o+i:o+n-1-i)*2,2),16));return Number(sg?BigInt.asIntN(n*8,v):v)};
  for(const n of[1,2,4,3])for(const be of[0,1]){if(n===1&&be)continue;for(const sg of[0,1])for(let o=Math.max(0,e-n);o<=f&&o+n<=L;o++){const V=H.map(h=>rd(h,o,n,be,sg)),a=X.length-1,k=(V[a]-V[0])/(X[a]-X[0]),kk=Math.abs(k)>=1?Math.round(k*100)/100:num(k),q=Math.round(V[0]-kk*X[0]);if(!kk||!V.every((v,i)=>Math.abs(kk*X[i]+q-v)<=1.01))continue;
    if(H.some(h=>h.slice(0,o*2)!==H[0].slice(0,o*2)||h.slice((o+n)*2)!==H[0].slice((o+n)*2)))continue;return{o,n,be,sg,k:kk,q}}}return null}
const pack=f=>{const n=new Map;f.forEach(x=>n.set(x[1],(n.get(x[1])??0)+1));const[v,c]=[...n].sort((a,b)=>b[1]-a[1])[0];return c>8?{m:f.filter(x=>x[1]!==v),f:v}:{m:f}};
/* se manca il convertitore di lettura, il significato si ricava dalla scrittura dello stesso attributo o datapoint */
function invert(o){const B=(h,be)=>{let v=0;const n=h.length/2;for(let i=0;i<n;i++)v=v*256+parseInt(h.substr((be?i:n-1-i)*2,2),16);return v},one=S=>S.length===1?S[0]:null,at=s=>s?.[0]==='w'&&s[4].length===1?[s[2],s[4][0][0]]:s?.[0]==='c'&&s[2]===0xEF00&&s[6]==='dataRequest'?[0xEF00,parseInt(s[5].slice(4,6),16)]:null;
  if(o.s?.v){const L=o.s.v.map(([v,S])=>[at(one(S)),v,one(S)]).filter(x=>String(x[1])!=='TOGGLE');if(!L.length||L.some(x=>!x[0]||x[0].join()!==L[0][0].join()))return;const m=L.map(([a,v,s])=>[s[0]==='w'?B(s[4][0][2]):B(s[5].slice(12),1),v]);if(new Set(m.map(x=>x[0])).size===m.length)return[...L[0][0],{m}]}
  if(o.s?.n){const[T,,,,k,q]=o.s.n,a=at(one(T));if(a)return[...a,{k:[num((1/k).toPrecision(6)),num((-q/k).toPrecision(6))]}]}}
const hexOf=s=>s[0]==='w'?(s[4].length===1?s[4][0][2]:null):s[0]==='c'?s[5]:null,withHex=(s,h)=>{const c=JSON.parse(JSON.stringify(s));if(c[0]==='w')c[4][0][2]=h;else c[5]=h;return c};
async function functions(raw,d,S0){const k=fake(raw,1),k2=fake(raw,1000),D=k.dev;for(const q of[k,k2])try{await d.onEvent?.({type:'start',data:{device:q.dev,options:{},state:{},deviceExposesChanged(){}}})}catch{}await settle();k.take();
  let L=d.exposes;try{if(typeof L==='function')L=L(D,{})}catch{return null}let em={};try{em=d.endpoint?.(D)??{}}catch{}
  const all=flat(L??[]),out=[],lost=[],props=new Set(all.map(e=>e.property)),dec={};
  const tzOf=e=>{const c=(d.toZigbee??[]).find(c=>(!c.key||c.key.includes(e.name)||c.key.includes(e.property))&&(!c.endpoints||e.endpoint&&c.endpoints.includes(e.endpoint)));return[c,c?.key&&!c.key.includes(e.name)?e.property:e.name]};
  const entOf=e=>D.getEndpoint(e.endpoint!=null&&em[e.endpoint]!=null?em[e.endpoint]:em.default??0),metaOf=(e,K,v)=>({message:{[K]:v},device:D,mapped:d,options:{},state:{},endpoint_name:e.endpoint,publish(){},logger:{},deviceExposesChanged(){},converterOptions:{}});
  const gets=new Map,pref=new Set(['2820/1291','2820/1285','2820/1288','1794/0','1/33','1/32']);for(const x of S0)if(x[0]==='r')x[4].forEach(a=>pref.add(x[2]+'/'+a[0]));
  for(const e of all){const[c,K]=tzOf(e);if(!c?.convertGet||!(e.access&4))continue;k.take();try{await race(Promise.resolve(c.convertGet(entOf(e),K,metaOf(e,K,''))))}catch{}const G=tidy(k.take().filter(s=>s[0]==='q'||s[0]==='c'));if(G.length){gets.set(e,G);G.forEach(g=>g[0]==='q'&&g[4].forEach(a=>pref.add(g[2]+'/'+a)))}}
  /* lettura: quale attributo produce quale valore */
  const fz=(d.fromZigbee??[]).filter(c=>[].concat(c.type).some(t=>t==='attributeReport'||t==='readResponse')),conv=(q,c,ep,key,v)=>{let r;const pub=o=>{r={...r,...o}};try{const o=c.convert(d,{data:{[key]:v},endpoint:q.dev.getEndpoint(ep),device:q.dev,meta:{rawData:Buffer.alloc(8),frameControl:{}},groupID:0,type:[].concat(c.type).find(t=>t==='attributeReport'||t==='readResponse'),cluster:c.cluster,linkquality:1},pub,{},{state:{},device:q.dev,deviceExposesChanged(){}});if(o&&typeof o.then!=='function')r={...r,...o};else o?.catch?.(()=>{})}catch{}return r};
  const eps=[...new Set([0,...Object.values(em)])],typ=new Map(all.map(e=>[e.property,e]));
  for(const c of fz){let cl;try{cl=k.cc[c.cluster]??Z.Utils.getCluster(c.cluster,undefined,k.cc)}catch{continue}const A=Object.entries(cl.attributes??{}).map(([n,a])=>[n,a.ID,a.type]).filter(a=>a[2]<0x41||a[2]>0x50);for(const x of pref){const[c1,a1]=x.split('/').map(Number);if(c1===cl.ID&&!A.some(a=>a[1]===a1))A.push([a1,a1,0x21])}
    if(typeof c.cluster==='string'||typeof c.cluster==='number')for(const i of[0,1,2,3,4,5,16])if(!A.some(a=>a[1]===i))A.push([i,i,0x21]);
    A.sort((x,y)=>pref.has(cl.ID+'/'+y[1])-pref.has(cl.ID+'/'+x[1]));
    for(const ep of eps)for(const[an,ai]of A){const hit=new Set;for(const v of[1,0,100])for(const p in conv(k,c,ep,an,v)??{})if(props.has(p)&&!dec[p])hit.add(p);
      for(const p of hit){const e=typ.get(p);if(e.type==='numeric'){const X=[1,2,10,50,100,200,1000,2500],V=X.map(v=>conv(k,c,ep,an,v)?.[p]),ok=X.map((x,i)=>[x,V[i]]).filter(q=>typeof q[1]==='number'&&isFinite(q[1]));if(/^illuminance/.test(p)&&cl.ID===0x400&&ai===0&&V[7]<=2){dec[p]=[cl.ID,ai,{l:1}];continue}if(ok.length<3)continue;const a=ok[0],b=ok[ok.length-1],kk=num(((b[1]-a[1])/(b[0]-a[0])).toPrecision(3)),q=num((b[1]-kk*b[0]).toFixed(2));if(!kk||!ok.every(([x,y])=>Math.abs(kk*x+q-y)<=.51+Math.abs(kk)*.5))continue;const v2=conv(k2,c,ep,an,2500)?.[p];dec[p]=[cl.ID,ai,{k:[kk,Math.abs(q)<.51?0:q]},...(typeof v2==='number'&&Math.abs(v2-V[7])>Math.abs(V[7])*.5?[1]:[])]}
        else{const m=[];for(const v of[...Array(33).keys(),255]){const y=conv(k,c,ep,an,v)?.[p];if(y!==undefined&&y!==null&&typeof y!=='object')m.push([v,y])}if(m.length&&new Set(m.map(x=>x[1])).size>1){/* solo i valori previsti, il primo grezzo per ognuno e gli ambigui */const vals=e.type==='enum'?e.values:[e.value_on,e.value_off],f=m.filter(x=>vals.map(String).includes(String(x[1])));if(f.length)dec[p]=[cl.ID,ai,pack(f)]}}}}}
  /* datapoint Tuya */
  for(const t of d.meta?.tuyaDatapoints??[]){const[dp,name,cv]=t;if(!props.has(name)||dec[name]||!cv?.from)continue;const e=typ.get(name),f=v=>{try{return cv.from(v,{state:{},device:D,options:{}},{},()=>{},{data:{dpValues:[]},device:D,endpoint:D.getEndpoint(1)})}catch{}};
    if(e.type==='numeric'){const V=[1,100,1000].map(f);if(V.every(v=>typeof v==='number'&&isFinite(v))){const kk=num((V[2]-V[1])/900),q=num((V[1]-kk*100).toFixed(2));if(kk&&Math.abs(kk+q-V[0])<1.01)dec[name]=[0xEF00,dp,{k:[kk,q]}]}}
    else{const vals=e.type==='enum'?e.values:[e.value_on,e.value_off],m=[];for(const v of[true,false,...Array(12).keys()]){const y=f(typeof v==='number'?v:v),n=+v;if(y!=null&&typeof y!=='object'&&vals.map(String).includes(String(y))&&!m.some(x=>x[0]===n))m.push([n,y])}if(m.length)dec[name]=[0xEF00,dp,{m}]}}
  for(const e of all){if(['linkquality','action','update','last_seen'].includes(e.name))continue;if(!['binary','numeric','enum'].includes(e.type)){lost.push(e.property??e.name);continue}
    const en=e.endpoint,ent=entOf(e),[c,K]=tzOf(e),meta=v=>metaOf(e,K,v),o={n:e.property??e.name,...(en?{p:String(en)}:{}),t:e.type[0],a:e.access,...(e.unit?{u:e.unit}:{}),...(e.description?{d:e.description}:{})};
    if(e.type==='numeric'&&(e.value_min!=null||e.value_max!=null||e.value_step!=null))o.r=[e.value_min??null,e.value_max??null,e.value_step??null];
    const set=async v=>{const b=k.skip;k.take();try{await race(Promise.resolve(c.convertSet(ent,K,v,meta(v))))}catch{k.take();return null}const S=k.take();return S.length&&k.skip===b?S.filter(s=>s[0]!=='q'&&s[0]!=='b'):null};
    if(gets.has(e))o.g=gets.get(e);
    if(c?.convertSet&&e.access&2){if(e.type==='numeric'){const lo=e.value_min??1,hi=e.value_max??Math.max(lo+1,200),st=e.value_step||1,steps=[...new Set([hi-lo>=4?1:st,st])];for(const sp of steps){if(o.s)break;const X=[...new Set([0,.13,.29,.5,.71,.9,1].map(f=>num((sp===1?Math.ceil(lo):lo)+Math.round((hi-lo)*f/sp)*sp)))].filter(x=>x>=lo&&x<=hi).sort((a,b)=>a-b),R=[];for(const x of X)R.push(await set(x));const good=X.map((x,i)=>[x,R[i]]).filter(q=>q[1]?.length);
        if(good.length>=2){/* zero può avere un significato a parte (spegnere): se rompe la forma lo si esclude */for(const G of[good,good.slice(1)]){if(G.length<2)break;const n=G[0][1].length;if(G.some(q=>q[1].length!==n))continue;let j=-1,okk=1;for(let i=0;i<n;i++){const u=new Set(G.map(q=>JSON.stringify(q[1][i])));if(u.size>1){if(j>=0)okk=0;j=i}}if(j<0||!okk)continue;const H=G.map(q=>hexOf(q[1][j]));if(H.some(h=>h==null||/\{/.test(h)))break;const z=slot(G.map(q=>q[0]),H);if(!z)continue;const T=G[0][1].map((s,i)=>i===j?withHex(s,H[0].slice(0,z.o*2)+'{N}'+H[0].slice((z.o+z.n)*2)):s);o.s={n:[T,z.n,z.be,z.sg,z.k,z.q]};break}}}}
      else{const vals=e.type==='enum'?e.values:[e.value_on,e.value_off,...(e.value_toggle!=null?[e.value_toggle]:[])],V=[];for(const v of vals.slice(0,64)){const S=await set(v);if(S?.length)V.push([v,S])}if(V.length)o.s={v:V}}}
    const iv=dec[o.n]??invert(o);if(iv)o.x=iv;
    if(o.g||o.s||o.x)out.push(addE(o));else lost.push(o.n)}
  try{await d.onEvent?.({type:'stop',data:{ieeeAddr:'0x0'}})}catch{}
  return{out,lost}}
let senza=0;const models=[],bad=[];
for(const f of fs.readdirSync(path.join(R,'dist/devices')).filter(f=>f.endsWith('.js')&&f!=='index.js').sort()){
  for(const raw of(await imp(path.join(R,'dist/devices',f))).definitions??[]){let d;try{d=zhc.prepareDefinition(raw)}catch(e){bad.push([raw.model,e.message]);continue}
    let err;const run=async div=>{const k=fake(raw,div),data={device:k.dev,options:{},state:{},deviceExposesChanged(){}};let L=[];
      try{await d.onEvent?.({type:'start',data})}catch{}await settle();k.take(); // letture periodiche: non sono configurazione
      if(d.configure)try{await Promise.race([d.configure(k.dev,co,d),new Promise((_,r)=>sT(()=>r(Error('troppo lunga')),3000))])}catch(e){if(!err)bad.push([d.vendor+' '+d.model,e.message]);err=1}
      await settle();L=k.take();
      for(const t of['deviceJoined','deviceInterview']){try{await d.onEvent?.({type:t,data:{...data,status:'successful'}})}catch{}await settle();L.push(...k.take().filter(s=>s[0]==='w'||s[0]==='c'))}
      let N=[];try{await d.onEvent?.({type:'deviceAnnounce',data})}catch{}await settle();N=k.take();
      try{await d.onEvent?.({type:'stop',data:{ieeeAddr:'0x0'}})}catch{}
      return{k,L,N}};
    const{k,L,N}=await run(1);
    /* seconda esecuzione con divisore 1000: le variazioni che cambiano sono in unità reali */
    if(L.some(s=>s[0]==='r'&&(s[2]===0xB04||s[2]===0x702))){const r=l=>l.filter(s=>s[0]==='r'),A=r(L),B=r((await run(1000)).L);if(A.length===B.length)A.forEach((s,i)=>s[4].forEach((a,j)=>{if(B[i][4][j]?.[0]===a[0]&&B[i][4][j][4]!==a[4])a[5]=1}))}
    const S=tidy(L),cs=[...new Set(k.own.map(([n,c])=>addC(n,c,names.has(n)||std.has(c.ID)?1:2)))];
    const z=uniq((raw.zigbeeModel??[]).filter(x=>typeof x==='string').map(clean)),fp=uniq((raw.fingerprint??[]).filter(x=>x.modelID||x.manufacturerName).map(x=>[clean(x.modelID),clean(x.manufacturerName)]));
    if(!z.length&&!fp.length)continue;
    const fn=await functions(raw,d,S);if(!fn)senza++;
    models.push({v:d.vendor,m:d.model,d:d.description,h:f.slice(0,-3),...(z.length?{z}:{}),...(fp.length?{f:fp}:{}),...(cs.length?{k:cs}:{}),...(S.length?{c:addK(S)}:{}),...(N.length?{a:addK(tidy(N))}:{}),...(err||k.skip?{x:1}:{}),...(fn?.out.length?{e:addL(fn.out)}:{}),...(fn?.lost.length?{o:[...new Set(fn.lost)]}:{})})}}
const DT=Object.fromEntries(Object.entries(Z.DataType).filter(([k])=>isNaN(k)).map(([k,v])=>[v,k])),used=new Set(C.flatMap(c=>[c[3],...c[4].map(a=>a[4]??0)]).concat(K.flat().map(s=>s[0]==='b'?0:s[3]))),MC=Object.fromEntries(Object.entries(Z.ManufacturerCode).filter(([k,v])=>isNaN(k)&&used.has(v)).map(([k,v])=>[v,k]));
if(models.length<3000||C.length<200||K.length<200)throw Error(`Estrazione incompleta: ${models.length} modelli, ${C.length} cluster, ${K.length} configurazioni`);
const db={formato:1,fonte:{'zigbee-herdsman-converters':pkg.version,'zigbee-herdsman':hv,licenza:'MIT, Koen Kanters e altri'},tipi:DT,produttori:MC,clusters:C,configs:K,expo:EX,funzioni:EL,models};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(db));
say(`${out}: ${models.length} modelli, ${C.length} cluster, ${K.length} configurazioni diverse, ${EX.length} funzioni diverse, ${(fs.statSync(out).size/1024).toFixed(0)} kB (converters ${pkg.version}, herdsman ${hv})`);if(bad.length)say(`Procedure incomplete: ${bad.map(b=>b.join(': ')).join(' | ')}`);
process.exit(0);
