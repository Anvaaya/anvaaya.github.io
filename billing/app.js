(function(){
'use strict';
if(window.top!==window.self){document.documentElement.innerHTML='';return;}   // never inside a frame
var LOGO='logo.png';
var STATES=[['01','Jammu and Kashmir'],['02','Himachal Pradesh'],['03','Punjab'],['04','Chandigarh'],['05','Uttarakhand'],['06','Haryana'],['07','Delhi'],['08','Rajasthan'],['09','Uttar Pradesh'],['10','Bihar'],['11','Sikkim'],['12','Arunachal Pradesh'],['13','Nagaland'],['14','Manipur'],['15','Mizoram'],['16','Tripura'],['17','Meghalaya'],['18','Assam'],['19','West Bengal'],['20','Jharkhand'],['21','Odisha'],['22','Chhattisgarh'],['23','Madhya Pradesh'],['24','Gujarat'],['26','Dadra and Nagar Haveli and Daman and Diu'],['27','Maharashtra'],['29','Karnataka'],['30','Goa'],['31','Lakshadweep'],['32','Kerala'],['33','Tamil Nadu'],['34','Puducherry'],['35','Andaman and Nicobar Islands'],['36','Telangana'],['37','Andhra Pradesh'],['38','Ladakh'],['97','Other Territory']];
var SN={};STATES.forEach(function(s){SN[s[0]]=s[1];});
var UNITS={once:'One-time',month:'Per month',hour:'Per hour'};
var UNIT_SHORT={once:'one-time',month:'/month',hour:'/hour'};

/* ---------- built-in catalogue (src = where the default price came from) ---------- */
var BUILTIN=[];   /* online portal: loaded from Supabase (billing_kv 'builtin') after sign-in */

var DEF_SET={
 /* Online portal: the real values (legal name, address, GSTIN, Udyam, bank, IFSC, UPI, terms) are loaded from Supabase
    after sign-in. Nothing confidential is kept in this public file. */
 trade:'Anvaaya',legal:'',address:'',state:'',gstin:'',pan:'',udyam:'',email:'',web:'anvaaya.co.in',tagline:'',
 accName:'',bank:'',accNo:'',accType:'',ifsc:'',upi:'',payLink:'',showPay:true,acceptLink:'',termsUrl:'',
 dueDays:15,validDays:15,interest:'',city:'',prefix:'ANV',roundMode:'down',
 invTerms:'',quoteTerms:'',scope:'',assumptions:'',exclusions:'',
 ndaTerms:"**What is confidential:** all data, files, prices, formats, customer and supplier details, logins and business information that {customer} shares with Anvaaya, in any form.\n**Demos:** the demo login given to {customer}, and any data entered or uploaded in the demo, will not be shared with anyone outside {customer}'s company. The demo itself shows sample data only.\n**Use of data:** Anvaaya will use the data only to set up, test and support this system. It will not be sold, used for marketing, or shown to or used for any other customer.\n**At go-live:** the data shared for go-live is confidential and stays in {customer}'s own account. Anvaaya will not keep a copy. Any files received for setup or testing will be deleted within 7 days after go-live, and this will be confirmed in writing.\n**Access:** only Anvaaya team members who need the data for this work may access it. Access is removed when support ends, or earlier if {customer} asks.\n**Service providers:** data may be handled only by the hosting and software services needed for this work, and the hosting is chosen with {customer}'s approval.\n**If there is a data problem:** Anvaaya will inform {customer} without delay after learning of any loss or unauthorised access, and will help to correct it.\n**Both sides:** {customer} will keep Anvaaya's demo login, prices and designs confidential in the same way.\n**Exceptions:** information that is already public, was already lawfully known, or must be disclosed by law.\n**Period and law:** this applies from the date of Anvaaya's signature, during the work and for 3 years after it ends. Indian law applies, with {city} courts having jurisdiction.",signName:'',signRole:'Authorised signatory'
};

/* ---------- storage (every call guarded) ---------- */
/* lsGet / lsSet: online versions in the portal layer below (Supabase instead of this browser) */

var S={};
function clone(o){return JSON.parse(JSON.stringify(o));}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
/* 28-Dec-2026: the first-month offer was withdrawn. Text stored before that (settings, catalogue, unsaved drafts) is brought to
   the new wording when it is loaded; prices and discounts are not touched, and issued documents are never changed. */
function tidyText(t){
 if(typeof t!=='string')return t;
 return t.split('\n').filter(function(x){return !/^\s*\*\*free pilot:\*\*/i.test(x);}).map(function(x){
  if(/^\s*\*?\s*free pilot build\s*\|/i.test(x))x=x.replace(/^[^|]*\|/,'Build & testing |').replace(/Weeks 1(\s*[-\u2013]\s*4\s*)$/,'Weeks 2$1');
  return x.replace(/\bMonth 2 onwards\b/g,'After go-live').replace(/\bduring the pilot\b/g,'during the build');}).join('\n');
}
function tidySet(o){if(o&&typeof o==='object')['quoteTerms','scope','assumptions'].forEach(function(k){if(k in o)o[k]=tidyText(o[k]);});return o;}
function tidyCat(a){return Array.isArray(a)?a.filter(function(c){return !(c&&c.id==='pilot'&&/pilot|free/i.test(c.name));}).map(function(c){if(c&&c.src)c.src=String(c.src).replace('AI assistant pilot ','AI assistant ');return c;}):a;}
function tidyDoc(d){
 if(!d||d.status!=='draft')return d;
 tidySet(d);(d.lines||[]).forEach(function(l){
  if(/^Month 1 pilot\b/i.test(l.name))l.name='Monthly run & support';
  if(/^First month free\b/i.test(l.desc))l.desc='Scheduled runs, monitoring, minor changes up to 4 hrs';
  if(/^\s*(free pilot|month 1 free)\s*$/i.test(l.pill))l.pill='';});
 return d;
}
function loadAll(){
 var st=lsGet('settings',null);S.settings=Object.assign({},DEF_SET,tidySet(st&&typeof st==='object'?st:{}));
 var c=lsGet('catalogue',null);S.catalogue=Array.isArray(c)?tidyCat(c):clone(BUILTIN);
 var cu=lsGet('customers',null);S.customers=Array.isArray(cu)?cu:[];
 var ct=lsGet('counters',null);S.counters=ct&&typeof ct==='object'?ct:{};
 var h=lsGet('history',null);S.history=Array.isArray(h)?h:[];
 var cur=lsGet('current',null);S.cur=cur&&cur.lines?tidyDoc(cur):newDoc('inv');
}
function saveAll(){lsSet('settings',S.settings);lsSet('catalogue',S.catalogue);lsSet('customers',S.customers);lsSet('counters',S.counters);lsSet('history',S.history);lsSet('current',S.cur);}
var curT=null;function saveCur(){clearTimeout(curT);curT=setTimeout(function(){lsSet('current',S.cur);},250);}

/* ---------- helpers ---------- */
function $(s){return document.querySelector(s);}
function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s));}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function ph(v,label){v=String(v==null?'':v).trim();return v?esc(v):'<span class="ph">'+esc(label)+'</span>';}
function num(v){var n=parseFloat(String(v==null?'':v).replace(/,/g,''));return isFinite(n)?n:0;}
function r2(x){return Math.round((x+(x>=0?1:-1)*1e-9)*100)/100;}
var nf2=new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
var nf0=new Intl.NumberFormat('en-IN',{maximumFractionDigits:0});
function fmt(x){x=r2(x);if(Math.abs(x)<0.005)x=0;return nf2.format(x);}
function fmt0(x){x=Math.round(x);return nf0.format(x===0?0:x);}
function fmtQty(q){q=num(q);return Number.isInteger(q)?String(q):String(r2(q));}
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function pd(iso){var p=String(iso||'').split('-');if(p.length!==3)return new Date();return new Date(+p[0],+p[1]-1,+p[2]);}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function today(){return iso(new Date());}
function addDays(s,n){var d=pd(s);d.setDate(d.getDate()+(parseInt(n,10)||0));return iso(d);}
function fmtD(s){var d=pd(s);return String(d.getDate()).padStart(2,'0')+'-'+MON[d.getMonth()]+'-'+d.getFullYear();}
function fmtS(s){var d=pd(s);return String(d.getDate()).padStart(2,'0')+'-'+MON[d.getMonth()]+'-'+String(d.getFullYear()).slice(2);}
function stName(c){return SN[c]||'';}
function stTxt(c){return c&&SN[c]?SN[c]+' ('+c+')':'';}
function addrJoin(a,sep){return String(a||'').split(/\n+/).map(function(x){return x.trim();}).filter(Boolean).map(esc).join(sep);}

/* amount in words, Indian system */
var ONES=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
var TENS=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
function w2(n){return n<20?ONES[n]:TENS[Math.floor(n/10)]+(n%10?'-'+ONES[n%10]:'');}
function w3(n){var h=Math.floor(n/100),r=n%100;return (h?ONES[h]+' Hundred'+(r?' ':''):'')+(r?w2(r):'');}
function inWords(n){
 n=Math.floor(n);if(n===0)return 'Zero';
 var out=[],cr=Math.floor(n/1e7);n%=1e7;var lk=Math.floor(n/1e5);n%=1e5;var th=Math.floor(n/1000);n%=1000;
 if(cr)out.push(inWords(cr)+' Crore');if(lk)out.push(w2(lk)+' Lakh');if(th)out.push(w2(th)+' Thousand');if(n)out.push(w3(n));
 return out.join(' ');
}
function rupeesWords(a){var c=Math.round(Math.abs(a)*100),r=Math.floor(c/100),p=c%100;return 'Rupees '+inWords(r)+(p?' and '+w2(p)+' Paise':'')+' Only';}

/* ---------- documents ---------- */
function newDoc(type){
 var st=S.settings||DEF_SET;
 return {id:uid(),type:type,no:null,status:'draft',date:today(),dueDays:st.dueDays,validDays:st.validDays,pos:'',po:'',quoteRef:'',fromQuote:null,revision:'R0',copy:'orig',
  cust:{name:'',address:'',state:'',gstin:'',contact:''},shipTo:'Same as Bill to',delivery:"Remote / on customer's server",lines:[],
  intro:'',scope:st.scope,assumptions:st.assumptions,exclusions:st.exclusions,sup:null};
}
function fyOf(s){var d=pd(s),y=d.getFullYear(),st=d.getMonth()>=3?y:y-1;return String(st%100).padStart(2,'0')+'-'+String((st+1)%100).padStart(2,'0');}
function ctrKey(type,s){return type+'|'+fyOf(s);}
function fmtNo(type,s,n){var p=(S.settings.prefix||'ANV').trim();return p+(type==='quo'?'/Q/':'/')+fyOf(s)+'/'+String(n).padStart(4,'0');}
function lastUsed(type,s){
 var k=ctrKey(type,s),n=parseInt(S.counters[k],10)||0;
 S.history.forEach(function(d){if(d.type===type&&d.no&&ctrKey(type,d.date)===k){var m=String(d.no).match(/(\d+)$/);if(m)n=Math.max(n,parseInt(m[1],10));}});
 return n;
}
function nextNo(type,s){return fmtNo(type,s,lastUsed(type,s)+1);}
function supOf(doc){return doc.status!=='draft'&&doc.sup?Object.assign({},DEF_SET,doc.sup):S.settings;}
function effPos(doc,sup){return doc.pos||doc.cust.state||sup.state;}
function parseDisc(s,gross){s=String(s==null?'':s).trim();if(!s)return 0;if(/%$/.test(s)){return r2(gross*num(s.slice(0,-1))/100);}return num(s);}

function calc(doc,sup){
 var pos=effPos(doc,sup),intra=pos===sup.state;
 var lines=doc.lines.map(function(l){
  var qty=num(l.qty),rate=num(l.rate),gross=r2(qty*rate),dv=Math.max(0,Math.min(parseDisc(l.disc,gross),gross)),tx=r2(gross-dv);
  return {src:l,name:l.name||'',desc:l.desc||'',sac:l.sac||'',unit:l.unit||'once',pill:l.pill||'',optional:!!l.optional&&doc.type==='quo',qty:qty,rate:rate,gross:gross,disc:dv,taxable:tx,gst:r2(tx*0.18),nil:gross>0&&tx===0};
 });
 var counted=lines.filter(function(l){return !l.optional;});
 var gm={},order=[];
 counted.forEach(function(l){if(!(l.sac in gm)){gm[l.sac]=0;order.push(l.sac);}gm[l.sac]=r2(gm[l.sac]+l.taxable);});
 var groups=order.filter(function(s){return gm[s]>0;}).map(function(s){var t=gm[s];return intra?{sac:s,taxable:t,cgst:r2(t*0.09),sgst:r2(t*0.09),igst:0}:{sac:s,taxable:t,cgst:0,sgst:0,igst:r2(t*0.18)};});
 var T={taxable:0,cgst:0,sgst:0,igst:0};
 groups.forEach(function(g){T.taxable=r2(T.taxable+g.taxable);T.cgst=r2(T.cgst+g.cgst);T.sgst=r2(T.sgst+g.sgst);T.igst=r2(T.igst+g.igst);});
 T.tax=r2(T.cgst+T.sgst+T.igst);T.before=r2(T.taxable+T.tax);T.grand=sup.roundMode==='nearest'?Math.round(T.before):Math.floor(T.before+1e-9);T.round=r2(T.grand-T.before);
 return {pos:pos,intra:intra,lines:lines,groups:groups,T:T};
}
/* quotation summary cards */
function quoteSummary(C){
 var nil=C.lines.some(function(l){return l.nil&&!l.optional;});
 var once=0,month=0,oL=[],mL=[];
 C.lines.forEach(function(l,i){if(l.optional||l.nil)return;var L=String.fromCharCode(65+i);if(l.unit==='month'){month=r2(month+l.taxable);mL.push(L);}else{once=r2(once+l.taxable);oL.push(L);}});
 var months=nil?11:12;
 var first=r2(once+month),firstG=Math.round(first*0.18);
 var year=r2(once+month*months),yearG=Math.round(year*0.18);
 return {nil:nil,once:once,month:month,oL:oL,mL:mL,months:months,first:first,firstG:firstG,year:year,yearG:yearG};
}
function docAmount(doc){var sup=supOf(doc),C=calc(doc,sup);if(doc.type==='inv')return C.T.grand;var q=quoteSummary(C);return Math.round(q.first+q.firstG);}

/* ---------- document rendering (approved layout) ---------- */
function brandHtml(t){return String(t).trim().toLowerCase()==='anvaaya'?'Anv<span>aa</span>ya':esc(t);}
function band(sup,title,copy){
 return '<div class="band"><div class="logo"><img src="'+LOGO+'" alt=""><div><div class="brand">'+brandHtml(sup.trade||'Anvaaya')+'</div><div class="tagl">'+esc(sup.tagline)+'</div></div></div><div class="doctitle"><h1>'+title+'</h1><div class="copy">'+copy+'</div></div></div>';
}
function ribbon(doc){
 if(doc.status==='cancelled')return '<div class="sample">CANCELLED</div><div class="wm">CANCELLED</div>';
 if(doc.status==='draft')return '<div class="sample">DRAFT &ndash; not yet issued</div><div class="wm">DRAFT</div>';
 return '';
}
function slugNo(no){return String(no).replace(/\//g,'-');}
function linkOf(tpl,no){tpl=String(tpl||'').trim();return tpl?tpl.replace(/\{no\}/g,slugNo(no)):'';}
function hrefOf(l){return /^https?:\/\//i.test(l)?l:'https://'+l;}
function hourlyTxt(){var h=S.catalogue.filter(function(c){return c.id==='hourly';})[0]||S.catalogue.filter(function(c){return c.unit==='hour';})[0];return h?'&#8377;'+fmt0(num(h.rate))+'/hr':'<span class="ph">[&#8377;1,200/hr]</span>';}
function tokCtx(doc,sup){return {dueDays:esc(doc.dueDays),interest:ph(sup.interest,'[1.5%]'),city:ph(sup.city,'[City]'),termsUrl:ph(sup.termsUrl,'[anvaaya.co.in/terms]'),hourly:hourlyTxt()};}
function tok(line,ctx){return esc(line).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\{(\w+)\}/g,function(m,k){return Object.prototype.hasOwnProperty.call(ctx,k)?ctx[k]:m;});}
function linesOf(t){return String(t||'').split(/\n/).map(function(x){return x.trim();}).filter(Boolean);}
function supState(sup){var t=stTxt(sup.state)||'[State]';return sup.gstin?esc(t):'<span class="ph">'+esc(t)+'</span>';}

function renderInvoice(doc,sup,copyLabel){
 var C=calc(doc,sup),T=C.T,c=doc.cust,no=doc.no||nextNo('inv',doc.date);
 var h='<div class="page">'+ribbon(doc)+band(sup,'TAX INVOICE',copyLabel);
 h+='<div class="row r2"><div class="box nav"><div class="lbl">Supplier</div><div class="nm">'+esc(sup.trade)+' <span class="small" style="font-weight:400">(trade name)</span></div><div class="kv" style="margin-top:1mm">'
  +'<b>Legal name</b><span>'+ph(sup.legal,'[Legal name, as on GST]')+'</span>'
  +'<b>Address</b><span>'+(addrJoin(sup.address,', ')||ph('','[Registered address, city, PIN, State]'))+'</span>'
  +'<b>GSTIN</b><span>'+ph(sup.gstin,'[GSTIN]')+'</span>'
  +'<b>Contact</b><span>'+esc(sup.email)+'</span></div></div>';
 h+='<div class="box acc"><div class="lbl">Invoice details</div><div class="kv">'
  +'<b>Invoice no.</b><span style="font-weight:700;color:#14213d">'+esc(no)+'</span>'
  +'<b>Invoice date</b><span>'+fmtD(doc.date)+'</span>'
  +'<b>Due date</b><span>'+fmtD(addDays(doc.date,doc.dueDays))+' ('+esc(doc.dueDays)+' days)</span>'
  +'<b>Place of supply</b><span>'+esc(stTxt(C.pos))+'</span>'
  +(String(doc.quoteRef||'').trim()?'<b>Quotation ref.</b><span>'+esc(doc.quoteRef)+'</span>':'')
  +(String(doc.po||'').trim()?'<b>Customer PO</b><span>'+esc(doc.po)+'</span>':'')
  +'</div></div></div>';
 var ca=addrJoin(c.address,', ');
 h+='<div class="row r2"><div class="box"><div class="lbl">Bill to</div><div class="nm">'+ph(c.name,'[Customer name]')+'</div>'
  +'<div>'+(ca||ph('','[Customer address line]'))+(c.state?', '+esc(stName(c.state)):'')+'</div>'
  +'<div class="kv" style="margin-top:1mm"><b>GSTIN</b><span>'+ph(c.gstin,'[GSTIN or Unregistered]')+'</span>'
  +'<b>State / code</b><span>'+(c.state?esc(stName(c.state))+' / '+c.state:ph('','[State / code]'))+'</span>'
  +(String(c.contact||'').trim()?'<b>Attn.</b><span>'+esc(c.contact)+'</span>':'')+'</div></div>';
 h+='<div class="box"><div class="lbl">Ship to / service location</div><div class="small" style="margin-bottom:1mm">Optional. For services this is usually the same as Bill to.</div><div>'+esc(doc.shipTo||'Same as Bill to')+'</div>'
  +(String(doc.delivery||'').trim()?'<div class="kv" style="margin-top:1mm"><b>Delivery</b><span>'+esc(doc.delivery)+'</span></div>':'')+'</div></div>';
 h+='<table class="items"><thead><tr><th style="width:5mm">#</th><th>Description of service</th><th style="width:15mm">SAC</th><th class="c" style="width:9mm">Qty</th><th class="n" style="width:19mm">Rate (&#8377;)</th><th class="n" style="width:19mm">Discount (&#8377;)</th><th class="n" style="width:22mm">Taxable value (&#8377;)</th></tr></thead><tbody>';
 C.lines.forEach(function(l,i){
  h+='<tr'+(l.nil?' class="nil"':'')+'><td>'+(i+1)+'</td><td class="d">'+esc(l.name)+(l.nil&&l.pill?' <span class="pill">'+esc(l.pill)+'</span>':'')+(l.desc?'<small>'+esc(l.desc)+'</small>':'')+'</td><td>'+esc(l.sac)+'</td><td class="c">'+fmtQty(l.qty)+'</td><td class="n">'+fmt(l.rate)+'</td><td class="n">'+fmt(l.disc)+'</td><td class="n">'+fmt(l.taxable)+'</td></tr>';
 });
 if(!C.lines.length)h+='<tr><td></td><td class="d"><span class="ph">[Add services from the catalogue]</span></td><td></td><td></td><td></td><td></td><td></td></tr>';
 h+='</tbody></table>';
 // SAC summary
 h+='<div class="row r2" style="margin-top:3mm"><div><table class="mini"><thead><tr><th>SAC</th><th class="n">Taxable (&#8377;)</th>'+(C.intra?'<th>CGST 9%</th><th>SGST 9%</th>':'<th>IGST 18%</th>')+'<th>Total tax</th></tr></thead><tbody>';
 C.groups.forEach(function(g){
  h+='<tr><td>'+esc(g.sac)+'</td><td class="n">'+fmt(g.taxable)+'</td>'+(C.intra?'<td class="n">'+fmt(g.cgst)+'</td><td class="n">'+fmt(g.sgst)+'</td>':'<td class="n">'+fmt(g.igst)+'</td>')+'<td class="n">'+fmt(g.cgst+g.sgst+g.igst)+'</td></tr>';
 });
 h+='<tr><th>Total</th><th class="n" style="text-align:right">'+fmt(T.taxable)+'</th>'+(C.intra?'<th style="text-align:right">'+fmt(T.cgst)+'</th><th style="text-align:right">'+fmt(T.sgst)+'</th>':'<th style="text-align:right">'+fmt(T.igst)+'</th>')+'<th style="text-align:right">'+fmt(T.tax)+'</th></tr></tbody></table>';
 var supSt=esc(stName(sup.state)||'the supplier state'),posSt=esc(stName(C.pos));
 var note=C.intra?'<b>Intra-state vs inter-state.</b> Supplier and place of supply are both '+supSt+', so CGST 9% + SGST 9%. A customer in another state gets one <b>IGST 18%</b> line instead; the total is the same.'
  :'<b>Intra-state vs inter-state.</b> Supplier is in '+supSt+' and the place of supply is '+posSt+', so one <b>IGST 18%</b> line applies instead of CGST 9% + SGST 9%; the total is the same.';
 h+='</div>';
 // totals
 h+='<div><table class="tot"><tr><td>Total taxable value</td><td>'+fmt(T.taxable)+'</td></tr>';
 if(C.intra)h+='<tr><td>CGST @ 9%</td><td>'+fmt(T.cgst)+'</td></tr><tr><td>SGST @ 9%</td><td>'+fmt(T.sgst)+'</td></tr><tr><td class="small">IGST @ 18% (inter-state only)</td><td class="small">0.00</td></tr>';
 else h+='<tr><td class="small">CGST 9% + SGST 9% (intra-state only)</td><td class="small">0.00</td></tr><tr><td>IGST @ 18%</td><td>'+fmt(T.igst)+'</td></tr>';
 h+='<tr class="sep"><td>Total before round-off</td><td>'+fmt(T.before)+'</td></tr><tr><td>Round-off</td><td>'+(T.round<0?'('+fmt(-T.round)+')':fmt(T.round))+'</td></tr><tr class="g"><td>Invoice total</td><td>&#8377; '+fmt(T.grand)+'</td></tr></table>';
 h+='<div class="words"><b>Amount in words:</b> '+rupeesWords(T.grand)+'<br><span class="small"><b>Tax in words:</b> '+rupeesWords(T.tax)+'</span></div></div></div>';
 // payment
 h+='<h2>Payment</h2><div class="row r2" style="margin-bottom:0"><div class="box"><div class="kv">'
  +'<b>Account name</b><span>'+ph(sup.accName,'[As per bank: legal name / Anvaaya]')+'</span>'
  +'<b>Bank / branch</b><span>'+ph(sup.bank,'[Bank name, branch]')+'</span>'
  +'<b>A/c no.</b><span>'+ph(sup.accNo,'[XXXXXXXX1234]')+' ('+esc(sup.accType||'Current')+')</span>'
  +'<b>IFSC</b><span>'+ph(sup.ifsc,'[ABCD0123456]')+'</span>'
  +'<b>UPI ID</b><span>'+ph(sup.upi,'[anvaaya@bank]')+'</span></div><div class="small" style="margin-top:1mm">Quote the invoice number in the transfer remark.</div></div>';
 var ctx=tokCtx(doc,sup),terms=linesOf(sup.invTerms);
 h+=terms.length?'<div><div class="lbl">Terms</div><ul class="t small">'+terms.map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ul></div>':'<div></div>';
 h+='</div>';
 h+='<div class="foot"><span>This is a computer-generated invoice.</span><span>'+esc(sup.trade)+(sup.web?' &middot; '+esc(sup.web):'')+' &middot; Page 1 of 1</span></div></div>';
 return h;
}

/* NDA: last page of every quotation dated 28-Dec-2026 or later (owner's ruling) */
function signHtml(){var v=String(S.settings.signImg||'');return /^data:image\/png;base64,/.test(v)?'<img src="'+esc(v)+'" alt="Signature">':'<div class="sp"><span class="ph">[Signature not loaded]</span></div>';}
function ndaOn(doc){return doc.type==='quo'&&String(doc.date||'')>='2026-12-28';}
function renderNda(doc,sup,no){
 var c=doc.cust,cn=String(c.name||'').trim(),ctx={customer:cn?esc(cn):'<span class="ph">[Customer name]</span>',city:ph(sup.city,'[City]')};
 var h='<div class="page nda">'+ribbon(doc)+band(sup,'NDA','Confidentiality &amp; data security');
 h+='<p class="intro">This agreement is part of quotation <b>'+esc(no)+'</b> dated '+fmtD(doc.date)+', between <b>'+esc(sup.trade)+'</b> (GSTIN '+ph(sup.gstin,'[GSTIN]')+') and <b>'+ctx.customer+'</b>. It explains how the demos and your data are protected and used.</p>';
 h+='<h2>Data security and data use</h2><ol class="ndal">'+linesOf(sup.ndaTerms).map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ol>';
 h+='<h2>Signatures</h2><div class="ndas"><div class="box"><div class="lbl">For '+esc(sup.trade)+'</div>'+signHtml()+'<div class="line"></div><div class="small"><b>'+ph(sup.signName,'[Name]')+'</b>, '+esc(sup.signRole)+'<br>Signed electronically on '+fmtD(doc.date)+'</div></div>'
  +'<div class="box"><div class="lbl">For '+ctx.customer+'</div><div class="sp"></div><div class="line"></div><div class="small">Name, designation and signature<br>Date and company seal</div></div></div>';
 h+='<div class="foot"><span>NDA to quotation '+esc(no)+'</span><span>'+esc(sup.trade)+(sup.web?' &middot; '+esc(sup.web):'')+' &middot; Page 3 of 3</span></div></div>';
 return h;
}
function renderQuote(doc,sup){
 var C=calc(doc,sup),c=doc.cust,no=doc.no||nextNo('quo',doc.date),Q=quoteSummary(C),ctx=tokCtx(doc,sup);
 var h='<div class="page">'+ribbon(doc)+band(sup,'QUOTATION','Proposal &amp; price estimate');
 h+='<div class="row r3"><div class="box nav"><div class="lbl">From</div><div class="nm">'+esc(sup.trade)+'</div><div class="small">'+ph(sup.legal,'[Legal name]')+'<br>'+(addrJoin(sup.address,', ')||ph('','[Registered address, city, State]'))+'<br>GSTIN '+ph(sup.gstin,'[GSTIN]')+'<br>'+esc(sup.email)+'</div></div>';
 h+='<div class="box"><div class="lbl">Prepared for</div><div class="nm">'+ph(c.name,'[Customer name]')+'</div><div class="small">'+(addrJoin(c.address,'<br>')||ph('','[Customer address line]'))+'<br>'+(c.state?esc(stTxt(c.state)):ph('','[State]'))+'<br>GSTIN '+ph(c.gstin,'[GSTIN or Unregistered]')+(String(c.contact||'').trim()?'<br>Attn. '+esc(c.contact):'')+'</div></div>';
 h+='<div class="box acc"><div class="lbl">Quotation details</div><div class="kv"><b>Quote no.</b><span style="font-weight:700;color:#14213d">'+esc(no)+'</span><b>Date</b><span>'+fmtD(doc.date)+'</span><b>Valid until</b><span>'+fmtD(addDays(doc.date,doc.validDays))+' ('+esc(doc.validDays)+' days)</span>'+(String(doc.revision||'').trim()?'<b>Revision</b><span>'+esc(doc.revision)+'</span>':'')+'</div></div></div>';
 if(String(doc.intro||'').trim())h+='<p class="intro"><b>Use case:</b> '+esc(doc.intro.trim())+'</p>';
 var sc=linesOf(doc.scope);
 if(sc.length){
  h+='<h2>Scope summary</h2><table class="items scope"><thead><tr><th style="width:5mm">#</th><th style="width:34mm">Phase</th><th>Deliverables</th><th style="width:26mm">Timeline</th></tr></thead><tbody>';
  sc.forEach(function(row,i){var hi=row.charAt(0)==='*';if(hi)row=row.slice(1).trim();var p=row.split('|').map(function(x){return x.trim();});
   h+='<tr'+(hi?' class="nil"':'')+'><td>'+(i+1)+'</td><td><b>'+esc(p[0]||'')+'</b></td><td>'+esc(p[1]||'')+'</td><td>'+esc(p[2]||'')+'</td></tr>';});
  h+='</tbody></table>';
 }
 h+='<h2>Pricing</h2><table class="items price"><thead><tr><th style="width:5mm">#</th><th>Item</th><th style="width:14mm">SAC</th><th style="width:22mm">Basis</th><th class="n" style="width:21mm">Amount (&#8377;)</th><th class="n" style="width:20mm">GST 18% (&#8377;)</th><th class="n" style="width:22mm">Total (&#8377;)</th></tr></thead><tbody>';
 var optL=[];
 C.lines.forEach(function(l,i){var L=String.fromCharCode(65+i);if(l.optional)optL.push(L);
  var basis=(UNITS[l.unit]||'')+(l.qty!==1?' &times; '+fmtQty(l.qty):'');
  h+='<tr class="'+(l.nil?'nil':'')+(l.optional?' opt':'')+'"><td>'+L+'</td><td class="d">'+(l.optional?'Optional: '+esc(l.name):'<b>'+esc(l.name)+'</b>')+(l.desc?'<small>'+esc(l.desc)+'</small>':'')+'</td><td>'+esc(l.sac)+'</td><td>'+basis+'</td><td class="n">'+fmt(l.taxable)+'</td><td class="n">'+fmt(l.gst)+'</td><td class="n">'+fmt(l.taxable+l.gst)+'</td></tr>';});
 if(!C.lines.length)h+='<tr><td></td><td class="d"><span class="ph">[Add services from the catalogue]</span></td><td></td><td></td><td></td><td></td><td></td></tr>';
 h+='</tbody></table>';
 h+='<div class="small" style="margin-top:1.4mm;position:relative;z-index:1">GST is charged separately at 18%: CGST 9% + SGST 9% within '+esc(stName(sup.state)||'the supplier state')+', or IGST 18% for a customer in another state.'+(optL.length?' Prices exclude optional item'+(optL.length>1?'s ':' ')+optL.join(', ')+' unless selected.':'')+'</div>';
 // summary cards
 var c1='<div class="card"><div class="small">One-time (incl. GST)</div><div class="v">&#8377; '+fmt0(Q.once+Math.round(Q.once*0.18))+'</div><div class="small">'+fmt0(Q.once)+' + GST '+fmt0(Math.round(Q.once*0.18))+'</div></div>';
 var parts=[];if(Q.once)parts.push((Q.oL.length===1?'One-time ':'One-time ')+fmt0(Q.once));if(Q.month)parts.push((Q.nil?'Monthly ':'Month 1 ')+fmt0(Q.month));
 var c2='<div class="card"><div class="small">First invoice'+(Q.nil?', after go-live':'')+'</div><div class="v">&#8377; '+fmt0(Q.first+Q.firstG)+'</div><div class="small">'+(parts.join(' + ')||'0')+' + GST '+fmt0(Q.firstG)+'</div></div>';
 var c3lbl=Q.month?'Year-1 estimate ('+(Q.oL.length?Q.oL.join(' + ')+' + ':'')+Q.months+' months of '+Q.mL.join(' + ')+')':'Total quoted (excl. optional)';
 var c3='<div class="card dark"><div class="small">'+c3lbl+'</div><div class="v">&#8377; '+fmt0(Q.year+Q.yearG)+'</div><div class="small">'+fmt0(Q.year)+' + GST '+fmt0(Q.yearG)+'<br>'+rupeesWords(Q.year+Q.yearG)+'</div></div>';
 h+='<div class="sum">'+c1+c2+c3+'</div>';
 h+='<div class="foot"><span>Quotation '+esc(no)+' &middot; Not a tax invoice</span><span>'+esc(sup.trade)+(sup.web?' &middot; '+esc(sup.web):'')+' &middot; Page 1 of '+(ndaOn(doc)?3:2)+'</span></div></div>';

 // ---- page 2
 h+='<div class="page">'+ribbon(doc);
 h+='<h2 style="margin-top:4mm">Payment schedule</h2><table class="items"><thead><tr><th style="width:5mm">#</th><th>Milestone</th><th style="width:44mm">When invoiced</th><th class="n" style="width:22mm">Amount (&#8377;)</th><th class="n" style="width:20mm">GST (&#8377;)</th><th class="n" style="width:22mm">Total (&#8377;)</th></tr></thead><tbody>';
 var k=0;
 C.lines.forEach(function(l,i){if(l.optional||l.nil)return;k++;var L=String.fromCharCode(65+i);
  var when=l.unit==='month'?(Q.nil?'1st of each month after go-live, in advance':'1st of each month, in advance'):l.unit==='hour'?'Monthly, as used, in arrears':(Q.nil?'On go-live sign-off':'On acceptance / go-live');
  h+='<tr><td>'+k+'</td><td>'+esc(l.name)+' ('+L+')</td><td>'+when+'</td><td class="n">'+fmt(l.taxable)+'</td><td class="n">'+fmt(l.gst)+'</td><td class="n">'+fmt(l.taxable+l.gst)+'</td></tr>';});
 h+='</tbody></table><div class="small" style="margin-top:1.4mm;position:relative;z-index:1">Each invoice is due within '+esc(doc.dueDays||sup.dueDays)+' days. Pay by bank transfer or UPI.</div>';
 var as=linesOf(doc.assumptions),ex=linesOf(doc.exclusions);
 if(as.length||ex.length){
  h+='<div class="two" style="margin-top:1mm"><div>'+(as.length?'<h2>Assumptions</h2><ul class="t small">'+as.map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ul>':'')+'</div><div>'+(ex.length?'<h2>Exclusions</h2><ul class="t small">'+ex.map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ul>':'')+'</div></div>';
 }
 var tc=linesOf(sup.quoteTerms);
 if(tc.length){var half=Math.ceil(tc.length/2);
  h+='<h2>Terms &amp; conditions (summary)</h2><div class="two"><ul class="t small">'+tc.slice(0,half).map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ul><ul class="t small">'+tc.slice(half).map(function(t){return '<li>'+tok(t,ctx)+'</li>';}).join('')+'</ul></div>';}
 var al=linkOf(sup.acceptLink,no);
 h+='<div class="accept"><div style="display:flex;justify-content:space-between;align-items:center;gap:4mm"><div><div class="lbl" style="margin:0">Acceptance</div><div class="small">Accept online in one click, or sign and email this page to '+esc(sup.email)+'.</div></div>'
  +'<div style="text-align:right"><a class="btn" href="'+(al?esc(hrefOf(al)):'#')+'">Accept quotation online &rarr;</a><div class="small" style="margin-top:.8mm">'+(al?esc(al):'<span class="ph">[anvaaya.co.in/q/'+esc(slugNo(no))+']</span>')+'</div></div></div>'
  +'<div class="g3"><div><div class="line"></div><div class="cap">For '+(String(c.name||'').trim()?esc(c.name):'the customer')+': name &amp; signature</div></div><div><div class="line"></div><div class="cap">Designation &amp; date</div></div><div><div class="line"></div><div class="cap">Company seal / PO number</div></div></div></div>';
 h+='<div class="foot"><span>This quotation is not a tax invoice. Computer-generated.</span><span>'+esc(sup.trade)+(sup.web?' &middot; '+esc(sup.web):'')+' &middot; Page 2 of '+(ndaOn(doc)?3:2)+'</span></div></div>';
 if(ndaOn(doc))h+=renderNda(doc,sup,no);
 return h;
}

/* ---------- preview ---------- */
var pvRaf=0;
function renderPreview(){cancelAnimationFrame(pvRaf);pvRaf=requestAnimationFrame(renderPreviewNow);}
function renderPreviewNow(){
 var d=S.cur,sup=supOf(d),html;
 if(d.type==='inv'){
  if(d.copy==='both')html=renderInvoice(d,sup,'Original for Recipient')+renderInvoice(d,sup,'Duplicate for Supplier');
  else html=renderInvoice(d,sup,d.copy==='dup'?'Duplicate for Supplier':'Original for Recipient');
 } else html=renderQuote(d,sup);
 var docEl=$('#doc');docEl.innerHTML=html;
 var long=0;$$('#doc .page').forEach(function(p){if(p.scrollHeight>p.clientHeight+2){p.classList.add('long');long++;}});
 var w=$('#pvWarn');if(long){w.style.display='inline-block';w.textContent='Content is longer than one A4 page; it will print on an extra page. Shorten descriptions if you want it on one page.';}else w.style.display='none';
 fitPreview();renderEdTotals();
}
function fitPreview(){
 var outer=$('#pvOuter'),sc=$('#pvScale');if(!outer||!sc)return;
 var avail=outer.clientWidth,pw=sc.offsetWidth||794,s=Math.min(1,avail/pw);
 sc.style.transform='scale('+s+')';outer.style.height=Math.ceil(sc.offsetHeight*s)+'px';
}

/* ---------- editor ---------- */
function stateOptions(first){return (first?'<option value="">'+first+'</option>':'')+STATES.map(function(s){return '<option value="'+s[0]+'">'+esc(s[1])+' ('+s[0]+')</option>';}).join('');}
function fillCatPick(){$('#catPick').innerHTML='<option value="">Choose a service\u2026</option>'+S.catalogue.map(function(c){return '<option value="'+esc(c.id)+'">'+esc(c.name)+' \u2014 \u20b9'+fmt0(num(c.rate))+' '+(UNIT_SHORT[c.unit]||'')+'</option>';}).join('');}
function fillCustPick(){$('#custPick').innerHTML='<option value="">Saved customers\u2026</option>'+S.customers.map(function(c){return '<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>';}).join('');}
function fillEditor(){
 var d=S.cur,ed=$('#editor');
 ed.classList.toggle('is-inv',d.type==='inv');ed.classList.toggle('is-quo',d.type==='quo');
 $$('#typeSeg button').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-type')===d.type);b.disabled=d.status!=='draft'&&b.getAttribute('data-type')!==d.type;});
 $$('[data-df]').forEach(function(el){var k=el.getAttribute('data-df');el.value=d[k]==null?'':d[k];});
 $$('[data-cf]').forEach(function(el){var k=el.getAttribute('data-cf');el.value=d.cust[k]==null?'':d.cust[k];});
 renderLines();updateStatus();renderPreview();
}
function updateStatus(){
 var d=S.cur,t=d.type==='inv'?'Invoice':'Quotation',h;
 if(d.status==='draft')h='<span class="ui-badge draft">Draft</span> New '+t.toLowerCase()+'. It gets number <b>'+esc(nextNo(d.type,d.date))+'</b> when you save &amp; issue it.';
 else h='<span class="ui-badge '+d.status+'">'+cap(d.status)+'</span> '+t+' <b>'+esc(d.no)+'</b>. Changes are kept only when you click Save changes.';
 $('#status').innerHTML=h;
 $('#btnIssue').textContent=d.status==='draft'?'Save & issue':'Save changes';
 $('#btnConvert').style.display=(d.type==='quo'&&d.status!=='draft'&&d.status!=='cancelled')?'':'none';
}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1);}
function renderLines(){
 var d=S.cur;
 $('#lines').innerHTML=d.lines.length?d.lines.map(function(l,i){
  return '<div class="ui-line" data-i="'+i+'"><div class="ui-lh"><span class="n">'+(i+1)+'</span><input data-lf="name" value="'+esc(l.name)+'" placeholder="Service name">'
   +'<button class="ui-ic" data-act="lineUp" data-i="'+i+'" title="Move up"'+(i===0?' disabled':'')+'>&uarr;</button><button class="ui-ic del" data-act="lineDel" data-i="'+i+'" title="Remove line">&#10005;</button></div>'
   +'<textarea data-lf="desc" rows="2" placeholder="Description (optional)">'+esc(l.desc)+'</textarea>'
   +'<div class="ui-lg"><label class="ui-l">SAC<input data-lf="sac" value="'+esc(l.sac)+'" inputmode="numeric"></label>'
   +'<label class="ui-l">Unit<select data-lf="unit">'+Object.keys(UNITS).map(function(u){return '<option value="'+u+'"'+(l.unit===u?' selected':'')+'>'+UNITS[u]+'</option>';}).join('')+'</select></label>'
   +'<label class="ui-l">Qty<input data-lf="qty" type="number" step="any" min="0" value="'+esc(l.qty)+'"></label>'
   +'<label class="ui-l">Rate &#8377;<input data-lf="rate" type="number" step="any" min="0" value="'+esc(l.rate)+'"></label>'
   +'<label class="ui-l">Discount<input data-lf="disc" value="'+esc(l.disc)+'" placeholder="&#8377; or %"></label></div>'
   +'<div class="ui-lf"><span class="tx" data-tx="'+i+'"></span><label class="ui-chk qonly"><input type="checkbox" data-lf="optional"'+(l.optional?' checked':'')+'> Optional item</label>'
   +'<label class="ui-chk">Badge <input data-lf="pill" value="'+esc(l.pill)+'" placeholder="Optional" style="width:110px;padding:4px 6px;font-size:12px"></label></div></div>';
 }).join(''):'<div class="ui-empty">No lines yet. Pick a service above and click Add, or add a custom line.</div>';
 updateLineTotals();
}
function updateLineTotals(){
 var C=calc(S.cur,supOf(S.cur));
 C.lines.forEach(function(l,i){var el=document.querySelector('[data-tx="'+i+'"]');if(el)el.textContent='Taxable \u20b9'+fmt(l.taxable)+(l.nil?'  (100% discount)':'')+'  \u00b7  GST \u20b9'+fmt(l.gst);});
}
function renderEdTotals(){
 var d=S.cur,C=calc(d,supOf(d)),T=C.T,h='';
 h+='<span>Taxable value</span><span>\u20b9'+fmt(T.taxable)+'</span>';
 if(C.intra)h+='<span>CGST 9% + SGST 9%</span><span>\u20b9'+fmt(T.cgst)+' + \u20b9'+fmt(T.sgst)+'</span>';else h+='<span>IGST 18% (inter-state)</span><span>\u20b9'+fmt(T.igst)+'</span>';
 h+='<span>Round-off</span><span>'+fmt(T.round)+'</span><span class="g">'+(d.type==='inv'?'Invoice total':'Total (excl. optional)')+'</span><span class="g">\u20b9'+fmt(T.grand)+'</span>';
 if(d.type==='quo'){var Q=quoteSummary(C);h+='<span>First invoice (incl. GST)</span><span>\u20b9'+fmt0(Q.first+Q.firstG)+'</span><span>Year-1 estimate (incl. GST)</span><span>\u20b9'+fmt0(Q.year+Q.yearG)+'</span>';}
 $('#edTots').innerHTML=h;
}
function changed(){saveCur();renderPreview();}

function addLineFrom(item){
 S.cur.lines.push({id:uid(),name:item.name||'',desc:item.desc||'',sac:item.sac||'998314',unit:item.unit||'once',qty:1,rate:num(item.rate),disc:item.disc||'',pill:item.pill||'',optional:false});
 renderLines();changed();
}
function confirmDiscard(){
 var d=S.cur;if(d.status!=='draft')return true;
 if(!d.lines.length&&!String(d.cust.name||'').trim())return true;
 return confirm('Discard the current unsaved draft?');
}
function loadDoc(doc){S.cur=tidyDoc(doc);lsSet('current',S.cur);fillEditor();showTab('create');window.scrollTo(0,0);}

function issue(){
 var d=S.cur;
 if(!String(d.cust.name||'').trim()){toast('Enter the customer name first');return false;}
 if(!d.cust.state){toast('Choose the customer state (it decides CGST+SGST or IGST)');return false;}
 if(!d.lines.length){toast('Add at least one line');return false;}
 if(d.type==='inv'&&!String(S.settings.gstin||'').trim()&&!confirm('Your GSTIN is not filled in Settings yet, so this invoice will show yellow placeholders. Issue it anyway?'))return false;
 if(d.status==='draft'){
  var n=lastUsed(d.type,d.date)+1,no=fmtNo(d.type,d.date,n);
  if(no.length>16){toast('Number '+no+' is longer than the 16-character GST limit. Shorten the prefix in Settings.');return false;}
  d.no=no;d.status='issued';d.issuedAt=new Date().toISOString();S.counters[ctrKey(d.type,d.date)]=n;
 }
 d.sup=clone(S.settings);delete d.sup.signImg;d.updatedAt=new Date().toISOString();d.amount=docAmount(d);d.taxable=calc(d,supOf(d)).T.taxable;
 var i=S.history.findIndex(function(x){return x.id===d.id;});
 if(i>=0)S.history[i]=clone(d);else S.history.push(clone(d));
 if(d.type==='inv'&&d.fromQuote){var q=S.history.filter(function(x){return x.id===d.fromQuote;})[0];if(q&&q.status==='issued'){q.status='converted';q.convertedTo=d.no;}}
 lsSet('history',S.history);lsSet('counters',S.counters);lsSet('current',S.cur);
 fillEditor();toast((i>=0?'Saved ':'Issued ')+d.no);
 return true;
}
function convertQuote(q){
 var inv=clone(q);inv.id=uid();inv.type='inv';inv.no=null;inv.status='draft';inv.date=today();inv.dueDays=S.settings.dueDays;inv.sup=null;inv.issuedAt=null;inv.amount=null;inv.convertedTo=null;
 inv.quoteRef=q.no+' ('+fmtS(q.date)+')';inv.fromQuote=q.id;inv.copy='orig';
 inv.lines=inv.lines.map(function(l){l.id=uid();l.optional=false;return l;});
 loadDoc(inv);toast('Invoice draft made from '+q.no+'. Check the lines, then Save & issue.');
}
function duplicate(src){
 var d=clone(src);d.id=uid();d.no=null;d.status='draft';d.date=today();d.sup=null;d.issuedAt=null;d.amount=null;d.convertedTo=null;d.fromQuote=null;d.quoteRef='';d.paidAt=null;
 d.lines.forEach(function(l){l.id=uid();});loadDoc(d);toast('Copy made as a new draft');
}
function doPrint(){
 var d=S.cur;
 if(d.status==='draft'&&confirm('This document is not issued yet. OK = save & issue it first (it gets its number). Cancel = print it as a DRAFT.')){if(!issue())return;}
 renderPreviewNow();
 var old=document.title;document.title=(d.no?slugNo(d.no):'DRAFT')+(d.cust.name?' '+d.cust.name:'');
 var restore=function(){document.title=old;window.removeEventListener('afterprint',restore);};window.addEventListener('afterprint',restore);
 setTimeout(function(){window.print();},60);
}

/* ---------- history ---------- */
function renderHistory(){
 var ft=$('#hType').value,q=$('#hSearch').value.trim().toLowerCase();
 var list=S.history.slice().sort(function(a,b){return String(b.issuedAt||'').localeCompare(String(a.issuedAt||''));});
 var inv=0,paid=0,qo=0;
 S.history.forEach(function(d){if(d.status==='cancelled')return;var a=num(d.amount);if(d.type==='inv'){inv+=a;if(d.status==='paid')paid+=a;}else if(d.status==='issued')qo+=a;});
 $('#kpi').innerHTML='<div><small>Invoiced (not cancelled)</small><b>\u20b9'+fmt0(inv)+'</b></div><div><small>Paid</small><b>\u20b9'+fmt0(paid)+'</b></div><div><small>Outstanding</small><b>\u20b9'+fmt0(inv-paid)+'</b></div><div><small>Open quotations (first invoice)</small><b>\u20b9'+fmt0(qo)+'</b></div>';
 list=list.filter(function(d){return (!ft||d.type===ft)&&(!q||String(d.no).toLowerCase().indexOf(q)>=0||String(d.cust.name).toLowerCase().indexOf(q)>=0);});
 $('#hBody').innerHTML=list.length?list.map(function(d){
  var a='<button class="ui-btn ghost sm" data-act="hOpen" data-id="'+d.id+'">Open</button> <button class="ui-btn ghost sm" data-act="hDup" data-id="'+d.id+'">Duplicate</button> ';
  if(d.type==='inv'&&d.status!=='cancelled')a+=d.status==='paid'?'<button class="ui-btn ghost sm" data-act="hUnpaid" data-id="'+d.id+'">Mark unpaid</button> ':'<button class="ui-btn sm" data-act="hPaid" data-id="'+d.id+'">Mark paid</button> ';
  if(d.type==='quo'&&d.status!=='cancelled')a+='<button class="ui-btn sm" data-act="hConvert" data-id="'+d.id+'">To invoice</button> ';
  a+=d.status==='cancelled'?'<button class="ui-btn ghost sm" data-act="hRestore" data-id="'+d.id+'">Restore</button>':'<button class="ui-btn red sm" data-act="hCancel" data-id="'+d.id+'">Cancel</button>';
  var st='<span class="ui-badge '+d.status+'">'+cap(d.status)+'</span>'+(d.convertedTo?'<div class="ui-src">\u2192 '+esc(d.convertedTo)+'</div>':'')+(d.paidAt?'<div class="ui-src">'+fmtD(d.paidAt)+'</div>':'');
  return '<tr><td><b>'+esc(d.no)+'</b></td><td>'+(d.type==='inv'?'Invoice':'Quotation')+'</td><td style="white-space:nowrap">'+fmtD(d.date)+'</td><td>'+esc(d.cust.name)+'</td><td class="n">'+fmt(num(d.amount))+'</td><td>'+st+'</td><td style="white-space:nowrap">'+a+'</td></tr>';
 }).join(''):'<tr><td colspan="7" style="text-align:center;color:#6b7385;padding:16px">Nothing issued yet.</td></tr>';
}
function hFind(id){return S.history.filter(function(x){return x.id===id;})[0];}

/* ---------- catalogue & customers ---------- */
function renderCat(){
 $('#catBody').innerHTML=S.catalogue.map(function(c,i){
  return '<tr data-ci="'+i+'"><td><input data-cat="name" value="'+esc(c.name)+'">'+(c.src?'<div class="ui-src">Price: '+esc(c.src)+'</div>':'')+'</td><td><textarea data-cat="desc" rows="2">'+esc(c.desc)+'</textarea></td>'
   +'<td><input data-cat="sac" value="'+esc(c.sac)+'" style="width:80px"></td><td><select data-cat="unit">'+Object.keys(UNITS).map(function(u){return '<option value="'+u+'"'+(c.unit===u?' selected':'')+'>'+UNITS[u]+'</option>';}).join('')+'</select></td>'
   +'<td><input data-cat="rate" type="number" step="any" min="0" value="'+esc(c.rate)+'" style="width:100px"></td><td><input data-cat="disc" value="'+esc(c.disc)+'" placeholder="e.g. 100%" style="width:90px"></td><td><input data-cat="pill" value="'+esc(c.pill)+'" style="width:100px"></td>'
   +'<td><button class="ui-ic del" data-act="catDel" data-i="'+i+'" title="Delete">&#10005;</button></td></tr>';
 }).join('');
}
function renderCustomers(){
 $('#custBody').innerHTML=S.customers.length?S.customers.map(function(c,i){
  return '<tr data-ui="'+i+'"><td><input data-cu="name" value="'+esc(c.name)+'"></td><td><textarea data-cu="address" rows="2">'+esc(c.address)+'</textarea></td><td><select data-cu="state">'+stateOptions('\u2014')+'</select></td><td><input data-cu="gstin" value="'+esc(c.gstin)+'" maxlength="15" style="width:150px"></td><td><input data-cu="contact" value="'+esc(c.contact)+'"></td>'
   +'<td style="white-space:nowrap"><button class="ui-btn sm" data-act="custUse" data-i="'+i+'">Use</button> <button class="ui-ic del" data-act="custDel" data-i="'+i+'" title="Delete">&#10005;</button></td></tr>';
 }).join(''):'<tr><td colspan="6" style="text-align:center;color:#6b7385;padding:16px">No saved customers yet. Fill one in on the Create tab and click Save customer.</td></tr>';
 $$('#custBody tr[data-ui]').forEach(function(tr){var c=S.customers[+tr.getAttribute('data-ui')];tr.querySelector('[data-cu="state"]').value=c.state||'';});
}

/* ---------- settings ---------- */
var SET_FIELDS=[
 ['Business',[['trade','Trade name'],['legal','Legal name (proprietor, as on GST)'],['address','Registered address','ta'],['state','State of GST registration','state'],['gstin','GSTIN'],['pan','PAN'],['udyam','Udyam no.'],['email','Email'],['web','Website'],['tagline','Tagline in header']]],
 ['Bank & payment',[['accName','Account name'],['bank','Bank / branch'],['accNo','Account no.'],['accType','Account type'],['ifsc','IFSC'],['upi','UPI ID'],['payLink','Pay-online link ({no} = document no.)'],['showPay','Show the Pay-online box on invoices','chk'],['acceptLink','Accept-quote link ({no} = quote no.)']]],
 ['Defaults & terms',[['prefix','Number prefix (3 letters keeps it within 16 characters)'],['roundMode','Invoice round-off','round'],['dueDays','Invoice due in (days)','num'],['validDays','Quote valid for (days)','num'],['interest','Late interest per month, e.g. 1.5%'],['city','Jurisdiction city'],['termsUrl','Full terms URL'],['invTerms','Invoice terms (one per line; {dueDays} {interest} {city}; **bold**)','ta'],['quoteTerms','Quotation terms (one per line)','ta'],['ndaTerms','NDA page, last page of every quotation (one clause per line; {customer} {city}; **bold**)','ta'],['signName','NDA signed by'],['signRole','Signatory role'],['scope','Default quote scope (Phase | Deliverables | Timeline)','ta'],['assumptions','Default quote assumptions','ta'],['exclusions','Default quote exclusions ({hourly} = hourly rate)','ta']]]
];
function renderSettings(){
 $('#setForm').innerHTML=SET_FIELDS.map(function(g){
  return '<div class="ui-card"><h3>'+g[0]+'</h3><div class="ui-g2">'+g[1].map(function(f){
   var k=f[0],t=f[2],v=S.settings[k];
   if(t==='ta')return '<label class="ui-l full">'+esc(f[1])+'<textarea data-set="'+k+'" rows="'+(k==='address'?2:5)+'">'+esc(v)+'</textarea></label>';
   if(t==='state')return '<label class="ui-l">'+esc(f[1])+'<select data-set="state">'+stateOptions()+'</select></label>';
   if(t==='round')return '<label class="ui-l">'+esc(f[1])+'<select data-set="roundMode"><option value="down">Down to the rupee (as in the approved sample)</option><option value="nearest">Nearest rupee</option></select></label>';
   if(t==='chk')return '<label class="ui-chk full" style="grid-column:1/-1"><input type="checkbox" data-set="'+k+'"'+(v!==false?' checked':'')+'> '+esc(f[1])+'</label>';
   return '<label class="ui-l">'+esc(f[1])+'<input data-set="'+k+'"'+(t==='num'?' type="number" min="0"':'')+' value="'+esc(v)+'"></label>';
  }).join('')+'</div></div>';
 }).join('');
 $('#setForm [data-set="state"]').value=S.settings.state;$('#setForm [data-set="roundMode"]').value=S.settings.roundMode||'down';
 var fy=fyOf(today());
 $('#ctrForm').innerHTML='<label class="ui-l">Last invoice no. used in FY '+fy+'<input type="number" min="0" data-ctr="inv|'+fy+'" value="'+lastUsed('inv',today())+'"></label><label class="ui-l">Last quotation no. used in FY '+fy+'<input type="number" min="0" data-ctr="quo|'+fy+'" value="'+lastUsed('quo',today())+'"></label>'
  +'<div class="ui-hint full" style="grid-column:1/-1">Next: '+esc(nextNo('inv',today()))+' and '+esc(nextNo('quo',today()))+'</div>';
}

/* ---------- backup ---------- */
function exportData(){return {app:'anvaaya-billing',version:1,exportedAt:new Date().toISOString(),settings:S.settings,catalogue:S.catalogue,customers:S.customers,counters:S.counters,history:S.history,current:S.cur};}
function downloadBackup(){
 try{var blob=new Blob([JSON.stringify(exportData(),null,1)],{type:'application/json'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='anvaaya-billing-backup-'+today()+'.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);toast('Backup downloaded');}
 catch(e){toast('Export failed: '+e.message);}
}
function importData(obj){
 if(!obj||obj.app!=='anvaaya-billing')throw new Error('This is not an Anvaaya billing backup file');
 S.settings=Object.assign({},DEF_SET,tidySet(obj.settings||{}));
 S.catalogue=Array.isArray(obj.catalogue)?tidyCat(obj.catalogue):clone(BUILTIN);
 S.customers=Array.isArray(obj.customers)?obj.customers:[];
 S.counters=obj.counters&&typeof obj.counters==='object'?obj.counters:{};
 S.history=Array.isArray(obj.history)?obj.history:[];
 S.cur=obj.current&&obj.current.lines?tidyDoc(obj.current):newDoc('inv');
 saveAll();refreshAll();
}

/* ---------- tabs, toast ---------- */
var curTab='create';
function showTab(t){
 curTab=t;$$('#tabs button').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-tab')===t);});
 $$('.view').forEach(function(v){v.classList.toggle('on',v.id==='v-'+t);});
 if(t==='history')renderHistory();if(t==='catalogue')renderCat();if(t==='customers')renderCustomers();if(t==='settings')renderSettings();
 if(t==='create'){fillCatPick();fillCustPick();updateStatus();renderPreview();}
}
var tT=null;function toast(m){var el=$('#toast');el.textContent=m;el.classList.add('on');clearTimeout(tT);tT=setTimeout(function(){el.classList.remove('on');},3200);}
function refreshAll(){fillCatPick();fillCustPick();fillEditor();showTab(curTab);}

/* ---------- events ---------- */
document.addEventListener('input',function(e){
 var el=e.target,d=S.cur,k;
 if((k=el.getAttribute('data-lf'))){var i=+el.closest('.ui-line').getAttribute('data-i');d.lines[i][k]=el.type==='checkbox'?el.checked:el.value;updateLineTotals();changed();return;}
 if((k=el.getAttribute('data-df'))){d[k]=el.value;if(k==='date')updateStatus();changed();return;}
 if((k=el.getAttribute('data-cf'))){d.cust[k]=k==='gstin'?el.value.toUpperCase():el.value;changed();return;}
 if((k=el.getAttribute('data-cat'))){var c=S.catalogue[+el.closest('tr').getAttribute('data-ci')];c[k]=k==='rate'?num(el.value):el.value;if(k==='rate'||k==='unit')c.src='Edited by you';lsSet('catalogue',S.catalogue);return;}
 if((k=el.getAttribute('data-cu'))){S.customers[+el.closest('tr').getAttribute('data-ui')][k]=k==='gstin'?el.value.toUpperCase():el.value;lsSet('customers',S.customers);return;}
 if((k=el.getAttribute('data-set'))){S.settings[k]=el.type==='checkbox'?el.checked:(el.type==='number'?(parseInt(el.value,10)||0):el.value);lsSet('settings',S.settings);if(S.cur.status==='draft')renderPreview();return;}
 if((k=el.getAttribute('data-ctr'))){S.counters[k]=Math.max(0,parseInt(el.value,10)||0);lsSet('counters',S.counters);return;}
 if(el.id==='hSearch')renderHistory();
});
document.addEventListener('change',function(e){
 var el=e.target;
 if(el.matches('select[data-lf],input[type=checkbox][data-lf],select[data-df],select[data-cf],select[data-cat],select[data-cu],select[data-set],input[type=checkbox][data-set]')){el.dispatchEvent(new Event('input',{bubbles:true}));return;}
 if(el.id==='hType'){renderHistory();return;}
 if(el.id==='custPick'){var c=S.customers.filter(function(x){return x.id===el.value;})[0];if(c){S.cur.cust={name:c.name||'',address:c.address||'',state:c.state||'',gstin:c.gstin||'',contact:c.contact||'',crmLeadId:c.crmLeadId||'',crmCompany:c.crmCompany||''};$$('[data-cf]').forEach(function(f){f.value=S.cur.cust[f.getAttribute('data-cf')]||'';});changed();}el.value='';return;}
 if(el.id==='impFile'&&el.files&&el.files[0]){
  var r=new FileReader();r.onload=function(){try{var obj=JSON.parse(r.result);portalImport(obj,'the backup file');}catch(err){toast('Import failed: '+err.message);}el.value='';};r.readAsText(el.files[0]);
 }
});
document.addEventListener('click',function(e){
 var b=e.target.closest('[data-tab],[data-type],[data-act]');if(!b||b.disabled)return;
 if(b.hasAttribute('data-tab')){showTab(b.getAttribute('data-tab'));return;}
 if(b.hasAttribute('data-type')){var t=b.getAttribute('data-type');if(S.cur.type===t)return;if(S.cur.status!=='draft'){toast("An issued document can't change type. Use Convert to invoice or New.");return;}S.cur.type=t;fillEditor();saveCur();return;}
 var a=b.getAttribute('data-act'),i=+b.getAttribute('data-i'),id=b.getAttribute('data-id'),d=S.cur,h;
 switch(a){
  case 'newDoc':if(!confirmDiscard())return;loadDoc(newDoc(d.type));break;
  case 'addCat':var cid=$('#catPick').value;if(!cid){toast('Pick a service first');return;}addLineFrom(S.catalogue.filter(function(c){return c.id===cid;})[0]);break;
  case 'addCustom':addLineFrom({name:'',desc:'',sac:'998314',unit:'once',rate:0});var ins=$$('#lines [data-lf="name"]');if(ins.length)ins[ins.length-1].focus();break;
  case 'lineDel':d.lines.splice(i,1);renderLines();changed();break;
  case 'lineUp':if(i>0){var x=d.lines.splice(i,1)[0];d.lines.splice(i-1,0,x);renderLines();changed();}break;
  case 'issue':issue();break;
  case 'print':doPrint();break;
  case 'convertCur':convertQuote(clone(d));break;
  case 'saveCust':
   if(!String(d.cust.name||'').trim()){toast('Enter a customer name first');return;}
   var ex=S.customers.filter(function(c){return c.name.trim().toLowerCase()===d.cust.name.trim().toLowerCase();})[0];
   if(ex)Object.assign(ex,clone(d.cust));else S.customers.push(Object.assign({id:uid()},clone(d.cust)));
   lsSet('customers',S.customers);fillCustPick();toast(ex?'Customer updated':'Customer saved');break;
  case 'hOpen':h=hFind(id);if(h&&confirmDiscard())loadDoc(clone(h));break;
  case 'hDup':h=hFind(id);if(h&&confirmDiscard())duplicate(h);break;
  case 'hConvert':h=hFind(id);if(h&&confirmDiscard())convertQuote(clone(h));break;
  case 'hPaid':h=hFind(id);h.status='paid';h.paidAt=today();lsSet('history',S.history);if(d.id===h.id){d.status='paid';d.paidAt=h.paidAt;lsSet('current',d);}renderHistory();toast(h.no+' marked paid');break;
  case 'hUnpaid':h=hFind(id);h.status='issued';h.paidAt=null;lsSet('history',S.history);if(d.id===h.id){d.status='issued';d.paidAt=null;lsSet('current',d);}renderHistory();break;
  case 'hCancel':h=hFind(id);if(!confirm('Cancel '+h.no+'? The number stays used (GST series must not have gaps re-used).'))return;h.prevStatus=h.status;h.status='cancelled';lsSet('history',S.history);if(d.id===h.id){d.status='cancelled';lsSet('current',d);}renderHistory();break;
  case 'hRestore':h=hFind(id);h.status=h.prevStatus&&h.prevStatus!=='cancelled'?h.prevStatus:'issued';lsSet('history',S.history);if(d.id===h.id){d.status=h.status;lsSet('current',d);}renderHistory();break;
  case 'catAdd':S.catalogue.push({id:uid(),name:'New service',desc:'',sac:'998314',unit:'once',rate:0,disc:'',pill:'',src:'Added by you'});lsSet('catalogue',S.catalogue);renderCat();var r=$$('#catBody [data-cat="name"]');if(r.length){r[r.length-1].focus();r[r.length-1].select();}break;
  case 'catDel':if(!confirm('Delete "'+S.catalogue[i].name+'" from the catalogue? Lines already on documents are not affected.'))return;S.catalogue.splice(i,1);lsSet('catalogue',S.catalogue);renderCat();break;
  case 'catReset':if(!confirm('Replace your catalogue with the built-in list? Your edits and added services will be lost.'))return;S.catalogue=clone(BUILTIN);lsSet('catalogue',S.catalogue);renderCat();toast('Catalogue reset');break;
  case 'custAdd':S.customers.push({id:uid(),name:'New customer',address:'',state:'',gstin:'',contact:''});lsSet('customers',S.customers);renderCustomers();break;
  case 'custDel':if(!confirm('Delete customer "'+S.customers[i].name+'"?'))return;S.customers.splice(i,1);lsSet('customers',S.customers);renderCustomers();break;
  case 'custUse':var cu=S.customers[i];d.cust={name:cu.name||'',address:cu.address||'',state:cu.state||'',gstin:cu.gstin||'',contact:cu.contact||'',crmLeadId:cu.crmLeadId||'',crmCompany:cu.crmCompany||''};saveCur();showTab('create');fillEditor();break;
  case 'export':downloadBackup();break;
 }
});
window.addEventListener('resize',fitPreview);
if(window.ResizeObserver){new ResizeObserver(function(){fitPreview();}).observe($('#pvOuter'));}

/* ================= ONLINE PORTAL LAYER (anvaaya.co.in/billing/) =================
   Injected by billing\build_web.py into the offline tool's script, in place of its localStorage storage.
   - Sign-in is the CRM's: same Supabase project, same users, same session (storageKey 'anv-crm-auth'),
     email + password only (no authenticator step, 23-Dec). The database refuses every row unless is_crm_user() (active profile).
   - Nothing about the business (GSTIN, address, bank, invoices) is in this file; it is loaded after sign-in. */
var CFG=window.BILL_CONFIG||{};
var SUPABASE_JS='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
var SUPABASE_SRI='sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o';
var SB=null,ME=null,STARTED=false;
var MEM={};            // what the original code reads with lsGet / writes with lsSet
var SNAP={};           // last version known to be on the server (JSON strings), per key
var PENDING={},flushT=null,flushing=null,saveErr='';
var KV_KEYS=['settings','catalogue','counters'];

function must(r){if(r&&r.error){var e=new Error(r.error.message||String(r.error));e.code=r.error.code;throw e;}return r?r.data:null;}
function snapArr(a){var m={};(Array.isArray(a)?a:[]).forEach(function(x){if(x&&x.id)m[x.id]=JSON.stringify(x);});return m;}

/* ---- the two storage functions the original tool calls ---- */
function lsGet(k,d){return Object.prototype.hasOwnProperty.call(MEM,k)&&MEM[k]!=null?MEM[k]:d;}
function lsSet(k,v){
 MEM[k]=v;if(!SB||!ME)return true;
 PENDING[k]=true;setSaveState();
 clearTimeout(flushT);flushT=setTimeout(flush,k==='current'?900:350);
 return true;
}

/* ---- save to Supabase (diff against SNAP, one batch per table) ---- */
async function flushKey(k){
 var v=MEM[k],s;
 if(KV_KEYS.indexOf(k)>=0){s=JSON.stringify(v);if(s===SNAP[k])return;must(await SB.from('billing_kv').upsert({key:k,data:v}));SNAP[k]=s;return;}
 if(k==='current'){s=JSON.stringify(v);if(s===SNAP.current)return;must(await SB.from('billing_drafts').upsert({user_id:ME.id,data:v}));SNAP.current=s;return;}
 if(k!=='customers'&&k!=='history')return;
 var tbl=k==='customers'?'billing_customers':'billing_documents',old=SNAP[k]||{},now=snapArr(v),up=[],del=[];
 Object.keys(now).forEach(function(id){if(now[id]!==old[id])up.push({id:id,data:JSON.parse(now[id])});});
 if(k==='customers')Object.keys(old).forEach(function(id){if(!(id in now))del.push(id);});   // documents are never deleted
 if(up.length)must(await SB.from(tbl).upsert(up));
 if(del.length)must(await SB.from(tbl).delete().in('id',del));
 var next={};Object.keys(old).forEach(function(id){if(del.indexOf(id)<0)next[id]=old[id];});up.forEach(function(r){next[r.id]=now[r.id];});
 SNAP[k]=next;
}
async function flush(){
 while(flushing){await flushing;}
 var keys=Object.keys(PENDING);if(!keys.length||!SB||!ME)return;
 PENDING={};saveErr='';setSaveState();
 flushing=(async function(){
  for(var i=0;i<keys.length;i++){
   try{await flushKey(keys[i]);}
   catch(e){
    PENDING[keys[i]]=true;
    saveErr=e.code==='23505'?'That number is already used (issued on another device). Reload the page, then issue again.'
     :/JWT|session|aal|permission|row-level/i.test(e.message)?'Not saved: your sign-in has expired. Sign out and sign in again.'
     :'Not saved: '+e.message;
   }
  }
 })();
 setSaveState();
 try{await flushing;}finally{flushing=null;}
 setSaveState();
 if(saveErr){clearTimeout(flushT);toast(saveErr);}
}
function setSaveState(){
 var el=$('#saveState');if(!el)return;
 var busy=flushing||Object.keys(PENDING).length;
 el.textContent=saveErr?'Not saved \u2013 click to retry':busy?'Saving\u2026':'All changes saved';
 el.className='ui-save'+(saveErr?' err':busy?' busy':'');
 el.title=saveErr||'';
}
window.addEventListener('beforeunload',function(e){if(flushing||Object.keys(PENDING).length){e.preventDefault();e.returnValue='';}});

/* ---- load everything after sign-in ---- */
async function fetchAll(tbl){
 var out=[],i=0;
 for(;;){var rows=must(await SB.from(tbl).select('id,data').order('created_at').order('id').range(i,i+999));out=out.concat(rows);if(rows.length<1000)break;i+=1000;}
 return out.map(function(r){var d=r.data||{};d.id=r.id;return d;});
}
async function loadServer(){
 var res=await Promise.all([SB.from('billing_kv').select('key,data'),fetchAll('billing_customers'),fetchAll('billing_documents'),
  SB.from('billing_drafts').select('data').eq('user_id',ME.id)]);
 var kv={};must(res[0]).forEach(function(r){kv[r.key]=r.data;});
 return {kv:kv,customers:res[1],history:res[2],current:(must(res[3])[0]||{}).data||null};
}
function applyServer(D){
 BUILTIN=Array.isArray(D.kv.builtin)?D.kv.builtin:[];
 MEM={settings:D.kv.settings||null,catalogue:Array.isArray(D.kv.catalogue)?D.kv.catalogue:null,counters:D.kv.counters||null,
  customers:D.customers,history:D.history,current:D.current};
 KV_KEYS.forEach(function(k){SNAP[k]=MEM[k]==null?undefined:JSON.stringify(MEM[k]);});
 SNAP.customers=snapArr(MEM.customers);SNAP.history=snapArr(MEM.history);SNAP.current=MEM.current?JSON.stringify(MEM.current):undefined;
 tidySet(MEM.settings);MEM.catalogue=tidyCat(MEM.catalogue);BUILTIN=tidyCat(BUILTIN);tidyDoc(MEM.current);   // old wording in stored text (28-Dec)
}
/* Coming back to the tab: pick up what others issued / edited (keeps numbering in step across devices). */
var lastRefresh=0;
async function refreshShared(){
 if(!STARTED||!ME||flushing||Object.keys(PENDING).length||Date.now()-lastRefresh<15000)return;
 lastRefresh=Date.now();
 try{
  var D=await loadServer();if(flushing||Object.keys(PENDING).length)return;
  var cur=S.cur;applyServer(D);MEM.current=cur;SNAP.current=JSON.stringify(cur);
  var st=MEM.settings;S.settings=Object.assign({},DEF_SET,st&&typeof st==='object'?st:{});
  S.catalogue=Array.isArray(MEM.catalogue)?MEM.catalogue:clone(BUILTIN);S.customers=MEM.customers;S.counters=MEM.counters||{};S.history=MEM.history;
  var a=document.activeElement;
  if(!(a&&a.id==='catPick'))fillCatPick();if(!(a&&a.id==='custPick'))fillCustPick();
  updateStatus();renderPreview();if(curTab==='history')renderHistory();
 }catch(e){/* keep working with what is on screen */}
}
document.addEventListener('visibilitychange',function(){if(!document.hidden)refreshShared();});
window.addEventListener('focus',refreshShared);

/* ---- import from the offline tool (this browser's storage, or its backup file); adds, never overwrites ---- */
function portalImport(obj,from){
 if(!obj||obj.app!=='anvaaya-billing')throw new Error('This is not an Anvaaya billing backup file');
 var cu=Array.isArray(obj.customers)?obj.customers:[],hi=Array.isArray(obj.history)?obj.history:[],ca=Array.isArray(obj.catalogue)?tidyCat(obj.catalogue):[],ct=obj.counters&&typeof obj.counters==='object'?obj.counters:{};
 tidySet(obj.settings);
 var haveId={},haveNo={},haveCu={},haveCa={};
 S.history.forEach(function(d){haveId[d.id]=1;if(d.no)haveNo[d.no]=1;});
 S.customers.forEach(function(c){haveCu[String(c.name||'').trim().toLowerCase()]=1;haveCu['#'+c.id]=1;});
 S.catalogue.forEach(function(c){haveCa[c.id]=1;haveCa[String(c.name||'').trim().toLowerCase()]=1;});
 var newDocs=hi.filter(function(d){return d&&(d.type==='inv'||d.type==='quo')&&!haveId[d.id]&&!(d.no&&haveNo[d.no]);});
 var newCu=cu.filter(function(c){return c&&String(c.name||'').trim()&&!haveCu['#'+c.id]&&!haveCu[String(c.name).trim().toLowerCase()];});
 var newCa=ca.filter(function(c){return c&&c.name&&!haveCa[c.id]&&!haveCa[String(c.name).trim().toLowerCase()];});
 if(!confirm('Import from '+from+':\n\u2022 '+newDocs.length+' document(s) not yet in the portal (of '+hi.length+')\n\u2022 '+newCu.length+' new customer(s) (of '+cu.length+')\n\u2022 '+newCa.length+' extra service(s)\n\nNothing already in the portal is deleted or overwritten. Continue?'))return false;
 var repSet=!!(obj.settings&&typeof obj.settings==='object')&&confirm('Also copy the Settings from '+from+' over the portal Settings?\n\nOK = copy them (business, bank, terms, numbering prefix)\nCancel = keep the portal Settings and fill only fields that are empty there');
 newDocs.forEach(function(d){d=clone(d);d.id=d.id||uid();if(d.type==='inv'&&d.no){try{d.taxable=calc(d,supOf(d)).T.taxable;}catch(e){}}S.history.push(d);});
 newCu.forEach(function(c){c=clone(c);c.id=c.id||uid();S.customers.push(c);});
 newCa.forEach(function(c){c=clone(c);c.id=c.id||uid();S.catalogue.push(c);});
 Object.keys(ct).forEach(function(k){var n=parseInt(ct[k],10)||0;if(n>(parseInt(S.counters[k],10)||0))S.counters[k]=n;});
 if(obj.settings&&typeof obj.settings==='object')Object.keys(obj.settings).forEach(function(k){
  var v=obj.settings[k],empty=S.settings[k]==null||S.settings[k]==='';
  if(repSet||(empty&&v!=null&&v!==''))S.settings[k]=v;
 });
 lsSet('history',S.history);lsSet('customers',S.customers);lsSet('catalogue',S.catalogue);lsSet('counters',S.counters);lsSet('settings',S.settings);
 refreshAll();flush();
 toast('Imported '+newDocs.length+' document(s), '+newCu.length+' customer(s)'+(repSet?' and the Settings':''));
 return true;
}
function importFromThisBrowser(){
 var g=function(k){try{var v=localStorage.getItem('anvBill.'+k);return v==null?null:JSON.parse(v);}catch(e){return null;}};
 var obj={app:'anvaaya-billing',settings:g('settings'),catalogue:g('catalogue'),customers:g('customers'),counters:g('counters'),history:g('history')};
 if(!obj.settings&&!obj.customers&&!obj.history&&!obj.counters&&!obj.catalogue){
  toast('No offline billing data in this browser for this site. In the offline tool use Settings > Export backup, then Import backup file here.');return;
 }
 try{portalImport(obj,'this browser');}catch(e){toast('Import failed: '+e.message);}
}
document.addEventListener('click',function(e){
 var b=e.target.closest('[data-act="importLocal"],#saveState,#signOut');if(!b)return;
 if(b.id==='saveState'){if(saveErr){saveErr='';KV_KEYS.concat(['customers','history','current']).forEach(function(k){PENDING[k]=true;});flush();}return;}
 if(b.id==='signOut'){signOut();return;}
 importFromThisBrowser();
});

/* ---- sign-in (same as the CRM: email + password) ---- */
function show(id){['login','app'].forEach(function(x){var el=document.getElementById(x);if(el)el.hidden=x!==id;});}
function showLogin(msg){show('login');$('#loginErr').textContent=msg||'';}
async function signOut(){
 try{await flush();}catch(e){}
 var was=ME;ME=null;MEM={};
 try{if(SB)await SB.auth.signOut();}catch(e){}
 if(was||STARTED)location.replace(location.pathname);else showLogin();
}
async function afterAuth(){
 var s=must(await SB.auth.getSession()).session;
 if(!s)return showLogin();
 var p=must(await SB.from('profiles').select('id,display_name,email,role').eq('id',s.user.id));
 if(!p[0]){await SB.auth.signOut();return showLogin('This account is not enabled. Ask the admin to add it.');}
 ME=p[0];
 var D=await loadServer();
 applyServer(D);
 show('app');$('#whoName').textContent=ME.display_name||ME.email;
 if(!STARTED){STARTED=true;startApp();}
 lastRefresh=Date.now();setSaveState();
}
$('#loginForm').addEventListener('submit',async function(e){
 e.preventDefault();
 var btn=$('#loginBtn');btn.disabled=true;$('#loginErr').textContent='';
 try{
  if(!SB)throw new Error('Not configured');
  must(await SB.auth.signInWithPassword({email:$('#loginEmail').value.trim(),password:$('#loginPass').value}));
  $('#loginPass').value='';
  await afterAuth();
 }catch(err){$('#loginErr').textContent=err.message||'Sign-in failed';}
 finally{btn.disabled=false;}
});
async function boot(){
 try{
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(CFG.SUPABASE_URL||'')||!CFG.SUPABASE_ANON_KEY)throw new Error('config.js is not filled in (Supabase URL / anon key).');
  await new Promise(function(ok,no){
   var s=document.createElement('script');
   s.src=SUPABASE_JS;s.integrity=SUPABASE_SRI;s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';
   s.onload=ok;s.onerror=function(){no(new Error('Could not load supabase-js from the CDN'));};
   document.head.appendChild(s);
  });
  // Same storage key as the CRM, so one sign-in covers both pages on anvaaya.co.in.
  SB=window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'anv-crm-auth',storage:window.localStorage,detectSessionInUrl:false}});
  SB.auth.onAuthStateChange(function(ev){if(ev==='SIGNED_OUT'&&ME){ME=null;MEM={};location.replace(location.pathname);}});
  await afterAuth();
 }catch(e){showLogin(e.message);}
}

/* ---- CRM link (20-Dec): each document belongs to a CRM lead; issued invoices then show in the CRM (lead page + Revenue) ---- */
function crmClean(s){return String(s||'').replace(/[%,()*\\"':]/g,' ').replace(/\s+/g,' ').trim();}
function emailOf(s){var m=String(s||'').match(/[^\s<>(),;:]+@[^\s<>(),;:]+\.[a-z]{2,}/i);return m?m[0].toLowerCase():'';}
async function crmSearch(q,email,exact){
 var f=[];q=crmClean(q);email=crmClean(email);
 if(q)f.push('company.ilike."'+(exact?q:'*'+q+'*')+'"');
 if(email)f.push('email.eq."'+email+'"');
 if(!f.length)return [];
 return must(await SB.from('leads').select('lead_id,company,city,email').or(f.join(',')).order('company').limit(exact?6:12));
}
function renderCrmLink(){
 var el=$('#crmLink');if(!el||!S.cur)return;var c=S.cur.cust||{};
 el.innerHTML=c.crmLeadId?'Linked to CRM: <b>'+esc(c.crmCompany||c.crmLeadId)+'</b> <span class="ui-src" style="display:inline">'+esc(c.crmLeadId)+'</span> <button class="ui-btn ghost sm" type="button" data-act="crmUnlink">Unlink</button>'
  :'<span class="ui-src">Not linked to a CRM lead yet. Search below, or it links itself on issue when the name or email matches exactly one lead.</span>';
}
function setCrm(id,co){
 var d=S.cur;d.cust.crmLeadId=id||'';d.cust.crmCompany=co||'';renderCrmLink();$('#crmRes').innerHTML='';
 if(d.status==='draft')saveCur();else toast('Click Save changes to store the CRM link on '+d.no);
}
var crmT=null;
async function crmFind(){
 var box=$('#crmRes'),q=$('#crmQ').value.trim()||S.cur.cust.name,em=emailOf($('#crmQ').value)||emailOf(S.cur.cust.contact);
 if(!q&&!em){box.innerHTML='<div class="ui-src">Type a company name or email.</div>';return;}
 box.innerHTML='<div class="ui-src">Searching the CRM\u2026</div>';
 try{
  var rows=await crmSearch(emailOf(q)?'':q,em,false);
  box.innerHTML=rows.length?rows.map(function(r){return '<button type="button" class="ui-btn ghost sm" data-act="crmPick" data-id="'+esc(r.lead_id)+'" data-co="'+esc(r.company)+'">'+esc(r.company)+' <span class="ui-src" style="display:inline">'+esc([r.lead_id,r.city,r.email].filter(Boolean).join(' \u00b7 '))+'</span></button>';}).join(''):'<div class="ui-src">No CRM lead matches. Add the company in the CRM first, then link it here.</div>';
 }catch(e){box.innerHTML='<div class="ui-src">CRM search failed: '+esc(e.message)+'</div>';}
}
async function autoLink(doc){
 try{
  var rows=await crmSearch(doc.cust.name,emailOf(doc.cust.contact),true),m={};
  rows.forEach(function(r){m[r.lead_id]=r;});var k=Object.keys(m);
  if(k.length!==1){toast(doc.no+' saved. Not linked to a CRM lead ('+(k.length?k.length+' matches':'no match')+'): use CRM lead search, then Save changes.');return;}
  var r=m[k[0]];
  [S.cur,hFind(doc.id)].forEach(function(x){if(x&&x.id===doc.id){x.cust.crmLeadId=r.lead_id;x.cust.crmCompany=r.company;}});
  lsSet('history',S.history);lsSet('current',S.cur);renderCrmLink();toast(doc.no+' linked to CRM lead '+r.company);
 }catch(e){/* link can be set by hand */}
}
document.addEventListener('click',function(e){
 var b=e.target.closest('[data-act="crmFind"],[data-act="crmPick"],[data-act="crmUnlink"]');if(!b)return;
 var a=b.getAttribute('data-act');
 if(a==='crmFind')crmFind();
 if(a==='crmPick')setCrm(b.getAttribute('data-id'),b.getAttribute('data-co'));
 if(a==='crmUnlink')setCrm('','');
});
document.addEventListener('input',function(e){if(e.target.id==='crmQ'){clearTimeout(crmT);crmT=setTimeout(crmFind,400);}});
document.addEventListener('keydown',function(e){if(e.target.id==='crmQ'&&e.key==='Enter'){e.preventDefault();crmFind();}});
var _fillEditor=fillEditor;fillEditor=function(){_fillEditor();renderCrmLink();var r=$('#crmRes');if(r)r.innerHTML='';};
var _changed=changed;changed=function(){_changed();renderCrmLink();};
var _issue=issue;issue=function(){var r=_issue();if(r&&!(S.cur.cust||{}).crmLeadId)autoLink(S.cur);return r;};
/* ---------- start (after sign-in) ---------- */
function startApp(){
loadAll();
$('#posSel').innerHTML=stateOptions("Same as customer's state");
$('#custState').innerHTML=stateOptions('Choose state\u2026');
fillCatPick();fillCustPick();fillEditor();
window.AnvBill={S:S,calc:calc,exportData:exportData,importData:importData,rupeesWords:rupeesWords,nextNo:nextNo,quoteSummary:quoteSummary,supOf:supOf};
}
boot();
})();
