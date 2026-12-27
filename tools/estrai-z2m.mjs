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
     models: {v produttore, m modello, d descrizione, z:[ModelId], f:[[ModelId, Manufacturer]], k:[indici in clusters], c indice in configs, x:1 se incompleta} */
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
  const code=(c,keys,o)=>{if(o&&'manufacturerCode'in o)return o.manufacturerCode??0;for(const k of keys){const a=Z.Utils.getClusterAttribute(c,k,undefined);if(a?.manufacturerCode!==undefined)return a.manufacturerCode??0}return c.manufacturerCode??0};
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
  return{dev,own,take(){const l=log;log=[];return l},get skip(){return skip}}}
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
const models=[],bad=[];
for(const f of fs.readdirSync(path.join(R,'dist/devices')).filter(f=>f.endsWith('.js')&&f!=='index.js').sort()){
  for(const raw of(await imp(path.join(R,'dist/devices',f))).definitions??[]){let d;try{d=zhc.prepareDefinition(raw)}catch(e){bad.push([raw.model,e.message]);continue}
    let err;const run=async div=>{const k=fake(raw,div),data={device:k.dev,options:{},state:{},deviceExposesChanged(){}};let L=[];
      try{await d.onEvent?.({type:'start',data})}catch{}await settle();k.take(); // letture periodiche: non sono configurazione
      if(d.configure)try{await Promise.race([d.configure(k.dev,co,d),new Promise((_,r)=>sT(()=>r(Error('troppo lunga')),3000))])}catch(e){if(!err)bad.push([d.vendor+' '+d.model,e.message]);err=1}
      await settle();L=k.take();
      for(const t of['deviceJoined','deviceInterview']){try{await d.onEvent?.({type:t,data:{...data,status:'successful'}})}catch{}await settle();L.push(...k.take().filter(s=>s[0]==='w'||s[0]==='c'))}
      try{await d.onEvent?.({type:'stop',data:{ieeeAddr:'0x0'}})}catch{}
      return{k,L}};
    const{k,L}=await run(1);
    /* seconda esecuzione con divisore 1000: le variazioni che cambiano sono in unità reali */
    if(L.some(s=>s[0]==='r'&&(s[2]===0xB04||s[2]===0x702))){const r=l=>l.filter(s=>s[0]==='r'),A=r(L),B=r((await run(1000)).L);if(A.length===B.length)A.forEach((s,i)=>s[4].forEach((a,j)=>{if(B[i][4][j]?.[0]===a[0]&&B[i][4][j][4]!==a[4])a[5]=1}))}
    const S=tidy(L),cs=[...new Set(k.own.map(([n,c])=>addC(n,c,names.has(n)||std.has(c.ID)?1:2)))];
    const z=uniq((raw.zigbeeModel??[]).filter(x=>typeof x==='string').map(clean)),fp=uniq((raw.fingerprint??[]).filter(x=>x.modelID||x.manufacturerName).map(x=>[clean(x.modelID),clean(x.manufacturerName)]));
    if(!z.length&&!fp.length)continue;
    models.push({v:d.vendor,m:d.model,d:d.description,...(z.length?{z}:{}),...(fp.length?{f:fp}:{}),...(cs.length?{k:cs}:{}),...(S.length?{c:addK(S)}:{}),...(err||k.skip?{x:1}:{})})}}
const DT=Object.fromEntries(Object.entries(Z.DataType).filter(([k])=>isNaN(k)).map(([k,v])=>[v,k])),used=new Set(C.flatMap(c=>[c[3],...c[4].map(a=>a[4]??0)]).concat(K.flat().map(s=>s[0]==='b'?0:s[3]))),MC=Object.fromEntries(Object.entries(Z.ManufacturerCode).filter(([k,v])=>isNaN(k)&&used.has(v)).map(([k,v])=>[v,k]));
if(models.length<3000||C.length<200||K.length<200)throw Error(`Estrazione incompleta: ${models.length} modelli, ${C.length} cluster, ${K.length} configurazioni`);
const db={formato:1,fonte:{'zigbee-herdsman-converters':pkg.version,'zigbee-herdsman':hv,licenza:'MIT, Koen Kanters e altri'},tipi:DT,produttori:MC,clusters:C,configs:K,models};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(db));
say(`${out}: ${models.length} modelli, ${C.length} cluster, ${K.length} configurazioni diverse, ${(fs.statSync(out).size/1024).toFixed(0)} kB (converters ${pkg.version}, herdsman ${hv})`);if(bad.length)say(`Procedure incomplete: ${bad.map(b=>b.join(': ')).join(' | ')}`);
process.exit(0);
