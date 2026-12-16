/* Bizitza GT v1.6.1 — armazenamento local encriptado por terapeuta.
   Mantém a base de dados v1.1 para preservar os arquivos e palavras-passe já criados. */
(() => {
"use strict";
const DB_NAME = "bizitza_gt_local_v1_1";
const STORE = "vaults";
const THERAPISTS = [
  {id:"t1", name:"Terapeuta Rui"},
  {id:"t2", name:"Terapeuta João"},
  {id:"t3", name:"Terapeuta Ângela"}
];
const $ = id => document.getElementById(id);
let db, current = null, vault = null, selectedClientId = null, editingSessionId = null;
let signatureCanvas = null, signatureHasInk = false;
const enc = new TextEncoder(), dec = new TextDecoder();
const emptyVault = () => ({clients:[], nextClientNumber:1, trash:[], auditLog:[], appointments:[]});
function ensureVaultShape(){
  if(!Array.isArray(vault.clients))vault.clients=[];
  if(!Array.isArray(vault.trash))vault.trash=[];
  if(!Array.isArray(vault.auditLog))vault.auditLog=[];
  if(!Array.isArray(vault.appointments))vault.appointments=[];
  if(!Number.isInteger(vault.nextClientNumber)||vault.nextClientNumber<1)vault.nextClientNumber=1;
}
function audit(action, details=""){
  ensureVaultShape();
  vault.auditLog.unshift({id:crypto.randomUUID(),at:new Date().toISOString(),action,details:String(details).slice(0,240)});
  vault.auditLog=vault.auditLog.slice(0,300);
}
function moveToTrash(type, item, clientId=null){
  ensureVaultShape();
  vault.trash.unshift({id:crypto.randomUUID(),type,clientId,deletedAt:new Date().toISOString(),item:JSON.parse(JSON.stringify(item))});
}
const PAIN_AREAS = [
  "Zona das costas", "Zona dos ombros", "Zona das pernas",
  "Zona cervical (pescoço)", "Zona torácica ou dorsal (meio das costas)",
  "Zona lombar (parte inferior das costas)", "Zona sacrococcígea (base da coluna)",
  "Zona dos pés", "Zona dos braços"
];
function openDB(){return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id"});
  req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
});}
function getVault(id){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get(id);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}
function putVault(v){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(v);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
function allVaults(){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function randomBytes(n){return crypto.getRandomValues(new Uint8Array(n));}
async function deriveKey(password,salt){
  const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:310000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function encryptData(data,key){
  const iv=randomBytes(12), cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(JSON.stringify(data)));
  return {iv:b64(iv),ciphertext:b64(new Uint8Array(cipher))};
}
async function decryptData(record,key){
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(record.iv)},key,unb64(record.ciphertext));
  return JSON.parse(dec.decode(plain));
}
function b64(bytes){let s="";bytes.forEach(b=>s+=String.fromCharCode(b));return btoa(s);}
function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function therapist(id){return THERAPISTS.find(t=>t.id===id);}
function currentTherapistLabel(value){
  const legacy={"Terapeuta 1":"Terapeuta Rui","Terapeuta 2":"Terapeuta João","Terapeuta 3":"Terapeuta Ângela"};
  return legacy[value]||value||current.name;
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$ ("toast").classList.remove("show"),2800);}
function field(label,name,type="text",value="",full=false,placeholder=""){
  const wrap=document.createElement("label");wrap.className="field"+(full?" full":"");
  const caption=document.createElement("span");caption.textContent=label;wrap.appendChild(caption);
  let el;
  if(type==="textarea"){el=document.createElement("textarea");el.value=value||"";}
  else {el=document.createElement("input");el.type=type;el.value=value??"";}
  el.name=name;el.placeholder=placeholder;
  if(type==="number"){el.min="0";el.step="1";}
  wrap.appendChild(el);return wrap;
}
function choiceGroup(label,name,options,value,full=true){
  const wrap=document.createElement("fieldset");wrap.className="choice-group"+(full?" full":"");
  const legend=document.createElement("legend");legend.textContent=label;wrap.appendChild(legend);
  const choices=document.createElement("div");choices.className="choice-options";
  options.forEach(opt=>{
    const lab=document.createElement("label");lab.className="choice-option";
    const input=document.createElement("input");input.type="radio";input.name=name;input.value=opt.value;input.checked=String(value??"")===opt.value;
    const span=document.createElement("span");span.textContent=opt.label;lab.append(input,span);choices.appendChild(lab);
  });
  wrap.appendChild(choices);return wrap;
}
function checkboxGroup(label,name,options,selected=[],full=true){
  const wrap=document.createElement("fieldset");wrap.className="choice-group"+(full?" full":"");
  const legend=document.createElement("legend");legend.textContent=label;wrap.appendChild(legend);
  const choices=document.createElement("div");choices.className="pain-options";
  options.forEach(opt=>{
    const lab=document.createElement("label");lab.className="pain-option";
    const input=document.createElement("input");input.type="checkbox";input.name=name;input.value=opt;input.checked=selected.includes(opt);
    const span=document.createElement("span");span.textContent=opt;lab.append(input,span);choices.appendChild(lab);
  });
  wrap.appendChild(choices);return wrap;
}
function getValues(form){return Object.fromEntries(new FormData(form).entries());}
function familyCollection(label,key,fields,records=[],max=10){
  const wrap=document.createElement("section");wrap.className="family-collection full";wrap.dataset.familyCollection=key;
  const head=document.createElement("div");head.className="family-collection-head";
  const title=document.createElement("strong");title.textContent=label;
  const add=document.createElement("button");add.type="button";add.className="ghost family-add";add.textContent="＋ Adicionar";
  head.append(title,add);wrap.appendChild(head);
  const rows=document.createElement("div");rows.className="family-rows";wrap.appendChild(rows);
  const addRow=(record={})=>{
    if(rows.children.length>=max){toast(`O limite é de ${max} registos em ${label.toLocaleLowerCase("pt-PT")}.`);return;}
    const row=document.createElement("div");row.className="family-row";row.dataset.familyRow="";
    fields.forEach(([fieldName,placeholder,type="text"])=>{
      const input=document.createElement("input");input.type=type;input.dataset.familyField=fieldName;input.placeholder=placeholder;input.setAttribute("aria-label",placeholder);input.value=record[fieldName]||"";row.appendChild(input);
    });
    const remove=document.createElement("button");remove.type="button";remove.className="ghost family-remove";remove.textContent="Remover";remove.addEventListener("click",()=>row.remove());row.appendChild(remove);rows.appendChild(row);
  };
  (Array.isArray(records)?records:[]).slice(0,max).forEach(r=>addRow(r));
  if(!rows.children.length)addRow();
  add.addEventListener("click",()=>addRow());return wrap;
}
function collectFamilyRows(form){
  const result={};form.querySelectorAll("[data-family-collection]").forEach(group=>{
    result[group.dataset.familyCollection]=[...group.querySelectorAll("[data-family-row]")].map(row=>{
      const item={};row.querySelectorAll("[data-family-field]").forEach(input=>item[input.dataset.familyField]=input.value.trim());return item;
    }).filter(item=>Object.values(item).some(Boolean));
  });return result;
}
function addLegacyRecordNote(box,data){
  const old=[ ["Sogros e familiares por afinidade",data.inLaws], ["Filhos",data.children], ["Irmãos",data.siblings], ["Perdas gestacionais",data.losses] ].filter(([,v])=>typeof v==="string"&&v.trim());
  if(!old.length)return;
  const note=document.createElement("div");note.className="legacy-records full";
  const heading=document.createElement("strong");heading.textContent="Registos anteriores (mantidos sem alterações)";note.appendChild(heading);
  old.forEach(([label,value])=>{const p=document.createElement("p");p.textContent=label+": "+value;note.appendChild(p);});box.appendChild(note);
}
function limitLines(textarea,maxLines){textarea.addEventListener("input",()=>{const lines=textarea.value.split("\n");if(lines.length>maxLines){const pos=textarea.selectionStart;textarea.value=lines.slice(0,maxLines).join("\n");textarea.setSelectionRange(Math.min(pos,textarea.value.length),Math.min(pos,textarea.value.length));toast(`Este campo permite até ${maxLines} linhas.`);}});}
function setSelectOptions(){$("therapistSelect").innerHTML=THERAPISTS.map(t=>`<option value="${t.id}">${t.name}</option>`).join("");}
async function init(){
  if(!window.crypto?.subtle||!window.indexedDB){alert("Este navegador não disponibiliza as funções de segurança necessárias. Usa uma versão atualizada do Chrome, Edge, Firefox ou Safari e abre a aplicação através de localhost ou HTTPS.");return;}
  db=await openDB();const records=await allVaults();if(records.length===0)showSetup();else showLogin();
}
function showSetup(){
  $("welcome").hidden=false;$("setupArea").hidden=false;$("loginArea").hidden=true;$ ("setupFields").innerHTML="";
  THERAPISTS.forEach(t=>{
    const group=document.createElement("div");group.className="stack";
    const title=document.createElement("h3");title.textContent=t.name;group.appendChild(title);
    const p1=field("Criar palavra-passe (mínimo 12 caracteres)","pw_"+t.id,"password");p1.querySelector("input").minLength=12;
    const p2=field("Confirmar palavra-passe","confirm_"+t.id,"password");p2.querySelector("input").minLength=12;
    group.append(p1,p2);$("setupFields").appendChild(group);
  });
}
function showLogin(){$("welcome").hidden=false;$("setupArea").hidden=true;$("loginArea").hidden=false;setSelectOptions();}
$("setupForm").addEventListener("submit",async e=>{
  e.preventDefault();const values=getValues(e.currentTarget);
  for(const t of THERAPISTS){if((values["pw_"+t.id]||"").length<12){toast("Cada palavra-passe deve ter pelo menos 12 caracteres.");return;}if(values["pw_"+t.id]!==values["confirm_"+t.id]){toast("As palavras-passe não coincidem em "+t.name+".");return;}}
  try{for(const t of THERAPISTS){const salt=randomBytes(16),key=await deriveKey(values["pw_"+t.id],salt);const encrypted=await encryptData(emptyVault(),key);await putVault({id:t.id,name:t.name,salt:b64(salt),...encrypted,version:1,updatedAt:new Date().toISOString()});}toast("Acessos criados. Entra com a tua conta.");showLogin();}
  catch(err){console.error(err);toast("Não foi possível criar os acessos.");}
});
function resetTherapistView(){
  // Limpa qualquer conteúdo visual da conta anterior antes de apresentar o novo arquivo.
  selectedClientId=null;editingSessionId=null;editingAppointmentId=null;
  $("clientDetail").hidden=true;$("sessionForm").hidden=true;$("clientEditWrap").hidden=true;
  $("appointmentForm").hidden=true;
  $("sessionForm").reset();$("clientForm").reset();$("editClientForm").reset();$("appointmentForm").reset();
  $("searchClients").value="";
  $("clientFields").innerHTML="";$("editClientFields").innerHTML="";$("sessionFields").innerHTML="";$("appointmentFields").innerHTML="";
  $("clientList").innerHTML="";$("appointmentList").innerHTML="";$("dashboardStats").innerHTML="";
  $("todayAppointments").innerHTML="";$("upcomingAppointments").innerHTML="";$("recentClients").innerHTML="";
  $("recoveryList").innerHTML="";$("auditList").innerHTML="";
  $("emptyClients").hidden=true;$("sessionList").innerHTML="";
  document.querySelectorAll(".tab-panel").forEach(panel=>panel.hidden=true);
  document.querySelector(".tabs").hidden=false;
  document.querySelectorAll(".tab").forEach(button=>button.classList.remove("active"));
  signatureCanvas=null;signatureHasInk=false;
}
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();$("loginError").textContent="";const id=$("therapistSelect").value,password=$("loginPassword").value;
  try{const record=await getVault(id);if(!record)throw new Error("Arquivo não encontrado.");const key=await deriveKey(password,unb64(record.salt));const data=await decryptData(record,key);resetTherapistView();current={id,name:therapist(id).name,key,record};vault=data;ensureVaultShape();$("welcome").hidden=true;$("appArea").hidden=false;$("therapistHeading").textContent=current.name;$("topStatus").textContent="Sessão local ativa";renderClients();renderAppointments();renderDashboard();renderRecovery();renderAudit();showTab("clients");$("loginPassword").value="";}
  catch(err){$("loginError").textContent="Palavra-passe incorreta ou arquivo danificado. Não existe recuperação automática da palavra-passe.";}
});
async function persist(){ensureVaultShape();const encrypted=await encryptData(vault,current.key);const rec={...current.record,...encrypted,updatedAt:new Date().toISOString()};await putVault(rec);current.record=rec;}
function showTab(tab){
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
  ["dashboard","agenda","clients","new","recovery","history"].forEach(t=>{const el=$("tab-"+t);if(el)el.hidden=tab!==t;});
  $("clientDetail").hidden=true;document.querySelector(".tabs").hidden=false;
  if(tab==="new"){ $("clientForm").reset();buildClientFields();}
  if(tab==="clients")renderClients();
  if(tab==="dashboard")renderDashboard();
  if(tab==="agenda")renderAppointments();
  if(tab==="recovery")renderRecovery();
  if(tab==="history")renderAudit();
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.tab)));

const todayISO=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;};
function appointmentClient(id){return vault.clients.find(c=>c.id===id);}
function appointmentLabel(a){const c=appointmentClient(a.clientId);return c?c.name:"Cliente não disponível";}
function renderDashboard(){
  ensureVaultShape();const today=todayISO();
  const todays=vault.appointments.filter(a=>a.date===today).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
  const scheduledToday=todays.filter(a=>a.status==="scheduled").length;
  const completedToday=todays.filter(a=>a.status==="completed").length;
  const cancelledToday=todays.filter(a=>a.status==="cancelled").length;
  const active=vault.appointments.filter(a=>a.status==="scheduled");
  const future=active.filter(a=>a.date>=today).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,5);
  const stats=[
    ["Clientes",vault.clients.length],
    ["Agendadas hoje",scheduledToday],
    ["Realizadas hoje",completedToday],
    ["Canceladas hoje",cancelledToday],
    ["Sessões clínicas registadas",vault.clients.reduce((n,c)=>n+(c.sessions||[]).length,0)]
  ];
  $("dashboardStats").innerHTML=stats.map(([label,value])=>`<article class="stat-card"><span>${esc(label)}</span><strong>${value}</strong></article>`).join("");
  const statusLabel={scheduled:"Agendada",completed:"Realizada",cancelled:"Cancelada"};
  const cards=(items,emptyText)=>items.length?items.map(a=>{
    const client=appointmentClient(a.clientId);const label=statusLabel[a.status]||"Estado desconhecido";
    return `<article class="session-card"><header><div><strong>${esc(a.time||"Hora não definida")} · ${esc(appointmentLabel(a))}</strong><br><small>${esc(a.date)} · ${esc(a.duration||"—")} min</small></div><span class="status-pill ${esc(a.status||"")}">${label}</span></header>${a.notes?`<p>${esc(a.notes)}</p>`:""}<div class="session-buttons">${client?`<button class="secondary" data-open-client="${esc(client.id)}" type="button">Abrir ficha do cliente</button>`:`<button class="secondary" type="button" disabled>Ficha indisponível</button>`}</div></article>`;
  }).join(""):`<p class="muted">${emptyText}</p>`;
  $("todayAppointments").innerHTML=cards(todays,"Não existem agendamentos para hoje.");
  $("upcomingAppointments").innerHTML=cards(future,"Não existem próximos agendamentos.");
  document.querySelectorAll("[data-open-client]").forEach(b=>b.addEventListener("click",()=>openClient(b.dataset.openClient)));
  const recent=[...vault.clients].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||"")).slice(0,5);
  $("recentClients").innerHTML=recent.map(c=>`<button class="client-row" data-recent="${c.id}" type="button"><span><strong>${esc(c.name)}</strong><small>${esc(c.phone||"Sem contacto registado")}</small></span><span class="client-number">N.º ${c.number}</span></button>`).join("")||'<p class="muted">Ainda não existem clientes.</p>';
  $("recentClients").querySelectorAll("[data-recent]").forEach(b=>b.addEventListener("click",()=>openClient(b.dataset.recent)));
}
function appointmentFields(a={}){
  const box=$("appointmentFields");box.innerHTML="";
  const client=field("Cliente","clientId","text");client.querySelector("input").remove();const sel=document.createElement("select");sel.name="clientId";sel.required=true;sel.innerHTML='<option value="">Selecionar cliente</option>'+vault.clients.map(c=>`<option value="${c.id}">${esc(c.name)} — n.º ${c.number}</option>`).join("");sel.value=a.clientId||"";client.appendChild(sel);box.appendChild(client);
  box.append(field("Data","date","date",a.date||todayISO()));box.append(field("Hora","time","time",a.time||"09:00"));box.append(field("Duração (minutos)","duration","number",a.duration||60));
  const status=field("Estado","status","text");status.querySelector("input").remove();const st=document.createElement("select");st.name="status";[["scheduled","Agendada"],["completed","Realizada"],["cancelled","Cancelada"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;st.appendChild(o);});st.value=a.status||"scheduled";status.appendChild(st);box.appendChild(status);
  box.append(field("Observações administrativas (não clínicas)","notes","textarea",a.notes||"",true));
}
let editingAppointmentId=null;
function openAppointmentForm(a=null){editingAppointmentId=a?.id||null;$("appointmentFormTitle").textContent=a?"Editar agendamento":"Novo agendamento";appointmentFields(a||{});$("appointmentForm").hidden=false;$("appointmentForm").scrollIntoView({behavior:"smooth",block:"start"});}
function inAgendaPeriod(a){const mode=$("agendaPeriod").value,ref=$("agendaDate").value||todayISO();if(mode==="all")return true;if(mode==="day")return a.date===ref;const d=new Date(ref+"T12:00:00");if(mode==="month")return a.date.slice(0,7)===ref.slice(0,7);const start=new Date(d);start.setDate(d.getDate()-((d.getDay()+6)%7));const end=new Date(start);end.setDate(start.getDate()+7);const x=new Date(a.date+"T12:00:00");return x>=start&&x<end;}
function renderAppointments(){
  ensureVaultShape();if(!$("appointmentList"))return;const status=$("agendaStatus").value;
  const list=vault.appointments.filter(a=>(status==="all"||status==="active"?status==="all"||a.status!=="cancelled":a.status===status)&&inAgendaPeriod(a)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  $("appointmentList").innerHTML=list.length?list.map(a=>`<article class="session-card"><header><div><strong>${esc(appointmentLabel(a))}</strong><br><small>${esc(a.date)} · ${esc(a.time)} · ${esc(a.duration)} min</small></div><span class="status-pill ${a.status}">${a.status==="scheduled"?"Agendada":a.status==="completed"?"Realizada":"Cancelada"}</span></header>${a.notes?`<p>${esc(a.notes)}</p>`:""}<div class="session-buttons"><button class="secondary" data-appt-edit="${a.id}" type="button">Editar</button>${a.status==="scheduled"?`<button class="secondary" data-appt-done="${a.id}" type="button">Marcar realizada</button><button class="ghost" data-appt-cancel="${a.id}" type="button">Cancelar</button>`:""}<button class="ghost" data-appt-delete="${a.id}" type="button">Eliminar registo</button></div></article>`).join(""):'<p class="muted">Não existem agendamentos para os filtros selecionados.</p>';
  $("appointmentList").querySelectorAll("[data-appt-edit]").forEach(b=>b.addEventListener("click",()=>openAppointmentForm(vault.appointments.find(a=>a.id===b.dataset.apptEdit))));
  $("appointmentList").querySelectorAll("[data-appt-done]").forEach(b=>b.addEventListener("click",()=>changeAppointmentStatus(b.dataset.apptDone,"completed")));
  $("appointmentList").querySelectorAll("[data-appt-cancel]").forEach(b=>b.addEventListener("click",()=>changeAppointmentStatus(b.dataset.apptCancel,"cancelled")));
  $("appointmentList").querySelectorAll("[data-appt-delete]").forEach(b=>b.addEventListener("click",async()=>{const a=vault.appointments.find(x=>x.id===b.dataset.apptDelete);if(!a||!confirm("Eliminar este agendamento? O historial de sessões terapêuticas não será alterado."))return;vault.appointments=vault.appointments.filter(x=>x.id!==a.id);audit("Agendamento eliminado",`${a.date} ${a.time} — ${appointmentLabel(a)}`);await persist();renderAppointments();toast("Agendamento eliminado.");}));
}
async function changeAppointmentStatus(id,status){const a=vault.appointments.find(x=>x.id===id);if(!a)return;if(status==="completed"&&!confirm("Marcar como realizada? Isto não cria uma sessão terapêutica no historial. Deverás registar a sessão na ficha do cliente."))return;a.status=status;audit(status==="completed"?"Agendamento marcado como realizado":"Agendamento cancelado",`${a.date} ${a.time} — ${appointmentLabel(a)}`);await persist();renderAppointments();renderDashboard();toast(status==="completed"?"Estado atualizado. Regista separadamente a sessão na ficha do cliente.":"Agendamento cancelado.");}
$("newAppointmentBtn").addEventListener("click",()=>{if(!vault.clients.length){toast("Regista primeiro um cliente para criar um agendamento.");return;}openAppointmentForm();});
$("cancelAppointment").addEventListener("click",()=>{$("appointmentForm").hidden=true;editingAppointmentId=null;});
$("appointmentForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  if(form.dataset.saving==="true")return;
  const data=getValues(form);
  if(!appointmentClient(data.clientId)){toast("Seleciona um cliente válido.");return;}
  if(!data.date||!data.time||Number(data.duration)<1){toast("Confirma a data, hora e duração.");return;}
  data.duration=Number(data.duration);
  const overlap=vault.appointments.find(a=>a.id!==editingAppointmentId&&a.status==="scheduled"&&a.date===data.date&&a.time===data.time);
  if(overlap&&!confirm("Já existe um agendamento à mesma hora neste arquivo. Pretendes continuar?"))return;

  const submitButton=form.querySelector('button[type="submit"]');
  const originalButtonText=submitButton.textContent;
  form.dataset.saving="true";
  submitButton.disabled=true;
  submitButton.textContent="A guardar…";
  let createdAppointment=null;
  let editedAppointment=null;
  let previousAppointment=null;
  try{
    if(editingAppointmentId){
      editedAppointment=vault.appointments.find(x=>x.id===editingAppointmentId);
      if(!editedAppointment)throw new Error("Agendamento não encontrado.");
      previousAppointment={...editedAppointment};
      Object.assign(editedAppointment,data,{updatedAt:new Date().toISOString()});
      audit("Agendamento alterado",`${data.date} ${data.time} — ${appointmentLabel(editedAppointment)}`);
    }else{
      createdAppointment={...data,id:crypto.randomUUID(),createdAt:new Date().toISOString()};
      vault.appointments.push(createdAppointment);
      audit("Agendamento criado",`${data.date} ${data.time} — ${appointmentLabel(createdAppointment)}`);
    }
    await persist();
    form.reset();
    form.hidden=true;
    editingAppointmentId=null;
    renderAppointments();
    renderDashboard();
    toast("✓ Agendamento guardado com sucesso.");
  }catch(err){
    if(createdAppointment)vault.appointments=vault.appointments.filter(a=>a.id!==createdAppointment.id);
    if(editedAppointment&&previousAppointment)Object.assign(editedAppointment,previousAppointment);
    console.error(err);
    toast("Não foi possível guardar. Os dados continuam no formulário; tenta novamente.");
  }finally{
    form.dataset.saving="false";
    submitButton.disabled=false;
    submitButton.textContent=originalButtonText;
  }
});
["agendaPeriod","agendaDate","agendaStatus"].forEach(id=>$(id).addEventListener("change",renderAppointments));
$("dashboardRefresh").addEventListener("click",renderDashboard);

function buildClientFields(data={},targetId="clientFields"){
  const box=$(targetId);box.innerHTML="";
  if(current.id==="t1"){
    [["Nome completo","name","text"],["Data de nascimento","birthDate","date"],["Idade","age","number"],["Sexo","sex","text"],["Telemóvel","phone","tel"],["Email","email","email"],["N.º de identificação fiscal","taxNumber","text"]].forEach(([l,n,t])=>box.appendChild(field(l,n,t,data[n])));
    box.appendChild(field("História clínica","clinicalHistory","textarea",data.clinicalHistory,true));
    const chronic=choiceGroup("Doenças crónicas","chronicCondition",[{label:"Sim",value:"sim"},{label:"Não",value:"não"}],data.chronicCondition||"não");
    const details=field("Se sim, indique a doença","chronicDetails","textarea",data.chronicDetails,true);
    details.hidden=data.chronicCondition!=="sim";chronic.querySelectorAll("input").forEach(r=>r.addEventListener("change",()=>{details.hidden=r.value!=="sim";}));
    box.append(chronic,details);
  }else{
    [["Nome completo","name","text"],["Data de nascimento","birthDate","date"],["Idade","age","number"],["Hora de nascimento","birthTime","time"],["Contacto telefónico","phone","tel"],["Email","email","email"],
    ["Cônjuge — nome","spouseName","text"],["Data de nascimento do cônjuge","spouseBirth","date"],["Data de falecimento do cônjuge","spouseDeath","date"],
    ["Pai — nome","fatherName","text"],["Data de nascimento do pai","fatherBirth","date"],["Data de falecimento do pai","fatherDeath","date"],
    ["Mãe — nome","motherName","text"],["Data de nascimento da mãe","motherBirth","date"],["Data de falecimento da mãe","motherDeath","date"]].forEach(([l,n,t])=>box.appendChild(field(l,n,t,data[n])));
    addLegacyRecordNote(box,data);
    box.appendChild(familyCollection("Sogros e familiares por afinidade","inLawRecords",[["relationship","Relação (ex.: sogra)"],["name","Nome"],["birthDate","Nascimento","date"],["deathDate","Falecimento","date"]],data.inLawRecords,10));
    box.appendChild(familyCollection("Filhos — até 10","childrenRecords",[["name","Nome"],["birthDate","Data de nascimento","date"]],data.childrenRecords,10));
    box.appendChild(familyCollection("Irmãos — até 10","siblingsRecords",[["name","Nome"],["birthDate","Data de nascimento","date"],["deathDate","Data de falecimento","date"]],data.siblingsRecords,10));
    box.appendChild(familyCollection("Perdas gestacionais — até 10 (opcional)","lossRecords",[["description","Descrição / nome (opcional)"],["date","Data","date"]],data.lossRecords,10));
    const symptoms=field("Sintomas e traumas (até 10 linhas)","symptoms","textarea",data.symptoms,true);limitLines(symptoms.querySelector("textarea"),10);box.appendChild(symptoms);
    const history=field("História familiar e pessoal (até 10 linhas)","familyHistory","textarea",data.familyHistory,true);limitLines(history.querySelector("textarea"),10);box.appendChild(history);
    const therapies=field("Terapias aplicadas (até 5 linhas)","therapiesApplied","textarea",data.therapiesApplied,true);limitLines(therapies.querySelector("textarea"),5);box.appendChild(therapies);
  }
}
function renderClients(){
  const q=$("searchClients").value.toLocaleLowerCase("pt-PT");const list=vault.clients.filter(c=>(c.name||"").toLocaleLowerCase("pt-PT").includes(q)).sort((a,b)=>(a.name||"").localeCompare(b.name||"","pt-PT"));
  $("clientList").innerHTML=list.map(c=>`<button class="client-row" data-id="${c.id}" type="button"><span><strong>${esc(c.name)}</strong><small>${esc(c.phone||"Sem contacto registado")}</small></span><span class="client-number">N.º ${c.number}</span></button>`).join("");
  $("emptyClients").hidden=vault.clients.length>0;$("clientList").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>openClient(b.dataset.id)));
}
$("searchClients").addEventListener("input",renderClients);
$("clientForm").addEventListener("submit",async e=>{
  e.preventDefault();const data={...getValues(e.currentTarget),...collectFamilyRows(e.currentTarget)};if(!data.name?.trim()){toast("O nome do cliente é obrigatório.");return;}
  if(current.id==="t1"&&data.chronicCondition!=="sim")data.chronicDetails="";
  const client={...data,id:crypto.randomUUID(),number:vault.nextClientNumber++,createdAt:new Date().toISOString(),sessions:[]};vault.clients.push(client);
  try{await persist();e.currentTarget.reset();renderClients();openClient(client.id);toast("Cliente guardado com sucesso ✓");}
  catch(err){vault.clients=vault.clients.filter(c=>c.id!==client.id);vault.nextClientNumber--;console.error(err);toast("Não foi possível guardar o cliente.");}
});
$("cancelNewClient").addEventListener("click",()=>showTab("clients"));
function openClient(id){
  selectedClientId=id;const c=vault.clients.find(x=>x.id===id);if(!c)return;
  document.querySelectorAll(".tab-panel").forEach(panel=>panel.hidden=true);document.querySelector(".tabs").hidden=true;$("clientDetail").hidden=false;
  $("detailNumber").textContent="CLIENTE N.º "+c.number;$("detailName").textContent=c.name;$("detailContact").textContent=c.phone||"Sem contacto telefónico registado";$("clientEditWrap").hidden=true;$("sessionForm").hidden=true;renderSessions();
}
function closeDetail(){selectedClientId=null;$("clientDetail").hidden=true;document.querySelector(".tabs").hidden=false;renderClients();showTab("clients");}
$("backToClients").addEventListener("click",closeDetail);
$("deleteClientBtn").addEventListener("click",async()=>{
  const c=vault.clients.find(x=>x.id===selectedClientId);if(!c)return;
  const ok=confirm(`Mover o cliente ${c.name} (N.º ${c.number}) e as ${c.sessions.length} sessões para Recuperação? Poderás restaurá-lo posteriormente.`);
  if(!ok)return;const old=vault.clients;moveToTrash("client",c);vault.clients=old.filter(x=>x.id!==c.id);audit("Cliente movido para recuperação",`Cliente n.º ${c.number} — ${c.name}`);
  try{await persist();closeDetail();toast("Cliente movido para Recuperação. Ainda não foi eliminado definitivamente.");}catch(err){vault.clients=old;vault.trash.shift();console.error(err);toast("Não foi possível mover o cliente.");}
});
$("editClientBtn").addEventListener("click",()=>{
  const c=vault.clients.find(x=>x.id===selectedClientId);$("clientEditWrap").hidden=false;buildClientFieldsForEdit(c);
});
function buildClientFieldsForEdit(c){buildClientFields(c,"editClientFields");}
$("cancelEditClient").addEventListener("click",()=>$ ("clientEditWrap").hidden=true);
$("editClientForm").addEventListener("submit",async e=>{
  e.preventDefault();const c=vault.clients.find(x=>x.id===selectedClientId);const data={...getValues(e.currentTarget),...collectFamilyRows(e.currentTarget)};if(current.id==="t1"&&data.chronicCondition!=="sim")data.chronicDetails="";
  Object.assign(c,data);audit("Ficha de cliente alterada",`Cliente n.º ${c.number} — ${c.name}`);await persist();$("detailName").textContent=c.name;$("detailContact").textContent=c.phone||"Sem contacto telefónico registado";$("clientEditWrap").hidden=true;renderClients();toast("Dados do cliente atualizados.");
});
$("newSessionBtn").addEventListener("click",()=>openSessionForm());
$("cancelSession").addEventListener("click",()=>{
  const form=$("sessionForm");
  form.hidden=true;
  form.reset();
  editingSessionId=null;
  signatureCanvas=null;
  signatureHasInk=false;
  $("sessionHeader")?.scrollIntoView({behavior:"smooth",block:"center"});
});
function openSessionForm(session=null){
  const c=vault.clients.find(x=>x.id===selectedClientId);editingSessionId=session?.id||null;$("sessionForm").hidden=false;$("sessionFormTitle").textContent=session?"Editar sessão":"Nova sessão";
  const box=$("sessionFields");box.innerHTML="";box.appendChild(field("Data da sessão","date","date",session?.date||new Date().toISOString().slice(0,10)));box.appendChild(field("Terapeuta responsável","therapist","text",currentTherapistLabel(session?.therapist||current.name)));
  if(current.id==="t1"){
    box.appendChild(choiceGroup("Febre", "fever", [{label:"Sim",value:"sim"},{label:"Não",value:"não"}],session?.fever||""));
    box.appendChild(checkboxGroup("Onde se encontra a dor? (pode selecionar várias zonas)","painAreas",PAIN_AREAS,session?.painAreas||[]));
    box.appendChild(field("Estado de saúde / evolução","evolution","textarea",session?.evolution,true));box.appendChild(field("Terapia aplicada","therapy","textarea",session?.therapy,true));
    const isFirst=session?session.number===1:c.sessions.length===0;if(isFirst)buildSignaturePad(box,session?.signatureData||"");
  }else{
    box.appendChild(field("Evolução (até 5 linhas)","evolution","textarea",session?.evolution,true));box.appendChild(field("Terapia a aplicar (até 5 linhas)","therapy","textarea",session?.therapy,true));
  }
  if(session?.notes)box.appendChild(field("Observações","notes","textarea",session.notes,true));
  $("sessionForm").scrollIntoView({behavior:"smooth",block:"center"});
}
function buildSignaturePad(box,existing){
  const wrap=document.createElement("div");wrap.className="signature-wrap full";wrap.innerHTML='<div class="signature-heading"><strong>Assinatura digital do cliente</strong><small>Disponível apenas na primeira sessão. Assinatura manuscrita capturada no ecrã; não equivale a uma assinatura digital qualificada.</small></div><canvas id="signatureCanvas" width="900" height="220" aria-label="Área para desenhar a assinatura"></canvas><div class="signature-actions"><button id="clearSignature" class="ghost" type="button">Limpar assinatura</button></div>';
  box.appendChild(wrap);signatureCanvas=wrap.querySelector("canvas");const ctx=signatureCanvas.getContext("2d");ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="#45483d";
  if(existing){const img=new Image();img.onload=()=>ctx.drawImage(img,0,0,signatureCanvas.width,signatureCanvas.height);img.src=existing;signatureHasInk=true;}else signatureHasInk=false;
  let drawing=false;
  const point=e=>{const r=signatureCanvas.getBoundingClientRect();return {x:(e.clientX-r.left)*signatureCanvas.width/r.width,y:(e.clientY-r.top)*signatureCanvas.height/r.height};};
  signatureCanvas.addEventListener("pointerdown",e=>{drawing=true;signatureCanvas.setPointerCapture(e.pointerId);const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);});
  signatureCanvas.addEventListener("pointermove",e=>{if(!drawing)return;const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke();signatureHasInk=true;});
  const stop=()=>{drawing=false;};signatureCanvas.addEventListener("pointerup",stop);signatureCanvas.addEventListener("pointercancel",stop);signatureCanvas.addEventListener("pointerleave",stop);
  $("clearSignature").addEventListener("click",()=>{ctx.clearRect(0,0,signatureCanvas.width,signatureCanvas.height);signatureHasInk=false;});
}
$("sessionForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const c=vault.clients.find(x=>x.id===selectedClientId);
  if(!c){toast("Não foi possível identificar o cliente. Volta à lista e abre novamente a ficha.");return;}
  const data=getValues(form);
  if(!(data.therapist||"").trim()){toast("Indica o terapeuta responsável.");return;}
  data.painAreas=Array.from(form.querySelectorAll('input[name="painAreas"]:checked')).map(x=>x.value);
  const editingId=editingSessionId;
  const existing=editingId?c.sessions.find(s=>s.id===editingId):null;
  if(signatureCanvas){data.signatureData=signatureHasInk?signatureCanvas.toDataURL("image/png"):(existing?.signatureData||"");}
  const saveButton=form.querySelector('button[type="submit"]');
  const original=saveButton.textContent;
  saveButton.disabled=true;
  saveButton.textContent="A guardar…";
  let created=null;
  let previousData=null;
  try{
    if(editingId){
      if(!existing)throw new Error("A sessão selecionada já não existe.");
      previousData={...existing};
      Object.assign(existing,data,{updatedAt:new Date().toISOString()});
    }else{
      created={...data,id:crypto.randomUUID(),number:c.sessions.length+1,createdAt:new Date().toISOString()};
      c.sessions.push(created);
    }
    audit(editingId?"Sessão alterada":"Sessão criada",`Cliente n.º ${c.number}; sessão ${existing?.number||created?.number||""}`);
    await persist();
    form.reset();
    form.hidden=true;
    editingSessionId=null;
    signatureCanvas=null;
    signatureHasInk=false;
    renderSessions();
    saveButton.textContent="Guardado ✓";
    saveButton.classList.add("saved");
    toast("Sessão guardada com sucesso ✓");
    $("sessionList").scrollIntoView({behavior:"smooth",block:"start"});
    setTimeout(()=>{saveButton.textContent=original;saveButton.classList.remove("saved");saveButton.disabled=false;},1600);
  }catch(err){
    if(created)c.sessions=c.sessions.filter(s=>s.id!==created.id);
    if(previousData){const index=c.sessions.findIndex(s=>s.id===editingId);if(index>=0)c.sessions[index]=previousData;}
    console.error(err);
    saveButton.disabled=false;
    saveButton.textContent=original;
    toast("Não foi possível guardar a sessão. Os dados continuam no formulário; tenta novamente.");
  }
});
function renderSessions(){
  const c=vault.clients.find(x=>x.id===selectedClientId);if(!c)return;
  const sessions=[...c.sessions].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  $("sessionList").innerHTML=sessions.length?sessions.map(s=>`<article class="session-card"><header><div><strong>Sessão ${s.number}</strong><br><small>${esc(s.date||"Sem data")} · ${esc(currentTherapistLabel(s.therapist||""))}</small></div><div class="session-buttons"><button class="secondary" data-edit="${s.id}" type="button">Editar</button><button class="ghost" data-delete="${s.id}" type="button">Apagar</button></div></header>${current.id==="t1"?`<p><strong>Febre:</strong> ${esc(s.fever||"Não indicado")}</p><p><strong>Localização da dor:</strong> ${esc((s.painAreas||[]).join(", ")||"Não indicada")}</p>`:""}<p><strong>Evolução:</strong>\n${esc(s.evolution||"—")}</p><p><strong>Terapia:</strong>\n${esc(s.therapy||"—")}</p>${s.signatureData?'<p class="signature-saved"><strong>Assinatura:</strong><br><img alt="Assinatura registada na primeira sessão" src="'+s.signatureData+'"></p>':""}</article>`).join(""):'<p class="muted">Ainda não existem sessões registadas.</p>';
  $("sessionList").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openSessionForm(c.sessions.find(s=>s.id===b.dataset.edit))));
  $("sessionList").querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",async()=>{const target=c.sessions.find(s=>s.id===b.dataset.delete);if(target&&confirm("Mover esta sessão para Recuperação? Poderás restaurá-la posteriormente.")){moveToTrash("session",target,c.id);c.sessions=c.sessions.filter(s=>s.id!==b.dataset.delete);audit("Sessão movida para recuperação",`Cliente n.º ${c.number}; sessão ${target.number}`);await persist();renderSessions();toast("Sessão movida para Recuperação.");}}));
}
function renderRecovery(){
  ensureVaultShape();
  const host=$("recoveryList");if(!host)return;
  host.innerHTML=vault.trash.length?vault.trash.map(entry=>{
    const title=entry.type==="client"?`Cliente n.º ${entry.item.number} — ${entry.item.name}`:`Sessão ${entry.item.number} (cliente associado)`;
    return `<article class="session-card"><p><strong>${esc(title)}</strong><br><small>Movido em ${esc(new Date(entry.deletedAt).toLocaleString("pt-PT"))}</small></p><div class="session-buttons"><button class="secondary" data-restore="${entry.id}" type="button">Restaurar</button><button class="danger" data-purge="${entry.id}" type="button">Eliminar definitivamente</button></div></article>`;
  }).join(""):'<p class="muted">Não existem registos na área de recuperação.</p>';
  host.querySelectorAll("[data-restore]").forEach(b=>b.addEventListener("click",async()=>{
    const entry=vault.trash.find(x=>x.id===b.dataset.restore);if(!entry)return;
    if(entry.type==="client"){
      if(vault.clients.some(c=>c.id===entry.item.id)){toast("Este cliente já existe no arquivo.");return;}
      vault.clients.push(entry.item);
    }else{
      const owner=vault.clients.find(c=>c.id===entry.clientId);
      if(!owner){toast("Restaura primeiro o cliente associado.");return;}
      if(owner.sessions.some(x=>x.id===entry.item.id)){toast("Esta sessão já existe.");return;}
      owner.sessions.push(entry.item);
    }
    vault.trash=vault.trash.filter(x=>x.id!==entry.id);audit("Registo restaurado",entry.type==="client"?`Cliente ${entry.item.number}`:`Sessão ${entry.item.number}`);
    await persist();renderRecovery();renderClients();toast("Registo restaurado com sucesso.");
  }));
  host.querySelectorAll("[data-purge]").forEach(b=>b.addEventListener("click",async()=>{
    const entry=vault.trash.find(x=>x.id===b.dataset.purge);if(!entry)return;
    if(!confirm("Eliminar definitivamente este registo? Esta operação não pode ser anulada. Confirma que tens uma cópia de segurança atualizada."))return;
    vault.trash=vault.trash.filter(x=>x.id!==entry.id);audit("Registo eliminado definitivamente",entry.type);await persist();renderRecovery();toast("Registo eliminado definitivamente.");
  }));
}
function renderAudit(){
  ensureVaultShape();const host=$("auditList");if(!host)return;
  host.innerHTML=vault.auditLog.length?vault.auditLog.map(x=>`<article class="session-card"><strong>${esc(x.action)}</strong><br><small>${esc(new Date(x.at).toLocaleString("pt-PT"))}</small><p>${esc(x.details)}</p></article>`).join(""):'<p class="muted">Ainda não existem operações registadas.</p>';
}
function backupEnvelope(record,id,name){
  return {format:"bizitza-gt-backup",version:1,therapistId:id,therapistName:name,exportedAt:new Date().toISOString(),salt:record.salt,iv:record.iv,ciphertext:record.ciphertext};
}
function downloadBackup(envelope,filename){
  const blob=new Blob([JSON.stringify(envelope,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function validEncryptedFields(data){
  if(!data||typeof data!=="object"||typeof data.salt!=="string"||typeof data.iv!=="string"||typeof data.ciphertext!=="string")return false;
  try{return unb64(data.salt).length>=16&&unb64(data.iv).length===12&&unb64(data.ciphertext).length>=16;}catch{return false;}
}
function validVaultPayload(payload){
  return !!payload&&typeof payload==="object"&&Array.isArray(payload.clients)&&Number.isInteger(payload.nextClientNumber)&&payload.nextClientNumber>=1;
}
$("backupBtn").addEventListener("click",async()=>{
  try{
    // Confirma que a cópia exportada corresponde a um arquivo que pode ser desencriptado.
    const check=await decryptData(current.record,current.key);
    if(!validVaultPayload(check))throw new Error("Arquivo local inválido.");
    audit("Cópia de segurança exportada","Exportação encriptada do arquivo atual");
    await persist();
    const envelope=backupEnvelope(current.record,current.id,current.name);
    downloadBackup(envelope,`BizitzaGT-${current.id}-backup.bizitzagt`);
    toast("Cópia encriptada exportada e verificada. Guarda-a num local seguro.");
  }catch(err){console.error(err);toast("Não foi possível verificar o arquivo. A cópia não foi exportada.");}
});
$("restoreBtn").addEventListener("click",async()=>{
  const file=$("backupFile").files[0];if(!file){toast("Escolhe primeiro um ficheiro .bizitzagt.");return;}
  if(file.size>50*1024*1024){toast("O ficheiro excede o limite de 50 MB.");return;}
  try{
    const data=JSON.parse(await file.text());
    if(data.format!=="bizitza-gt-backup"||data.version!==1||!THERAPISTS.some(t=>t.id===data.therapistId)||!validEncryptedFields(data))throw new Error("Ficheiro inválido.");
    const owner=therapist(data.therapistId);
    const password=prompt(`Introduz a palavra-passe de ${owner.name} utilizada quando esta cópia foi criada. A palavra-passe não será guardada.`);
    if(password===null)return;
    if(!password){toast("É necessária a palavra-passe da cópia.");return;}
    // A autenticação AES-GCM e a validação do conteúdo acontecem antes de tocar no arquivo atual.
    const key=await deriveKey(password,unb64(data.salt));
    const restored=await decryptData(data,key);
    if(!validVaultPayload(restored))throw new Error("Conteúdo da cópia inválido.");
    const existing=await getVault(data.therapistId);
    if(existing){
      if(!confirm(`A cópia pertence a ${owner.name}. Já existe um arquivo neste dispositivo. Antes de restaurar, será descarregada uma cópia de segurança do arquivo atual. A restauração substituirá o arquivo atual. Continuar?`))return;
      downloadBackup(backupEnvelope(existing,data.therapistId,owner.name),`BizitzaGT-${data.therapistId}-ANTES-RESTAURACAO-${new Date().toISOString().slice(0,10)}.bizitzagt`);
    }else if(!confirm(`A cópia pertence a ${owner.name}. Confirmas a restauração deste arquivo neste dispositivo?`))return;
    await putVault({id:data.therapistId,name:owner.name,salt:data.salt,iv:data.iv,ciphertext:data.ciphertext,version:1,updatedAt:new Date().toISOString()});
    toast("Cópia verificada e restaurada. Entra com a palavra-passe dessa cópia.");
    $("backupFile").value="";showLogin();
  }catch(err){console.error(err);toast("Restauro cancelado: palavra-passe incorreta, cópia danificada ou formato inválido. O arquivo atual não foi alterado.");}
});
$("logoutBtn").addEventListener("click",()=>{resetTherapistView();current=null;vault=null;$("therapistHeading").textContent="Bem-vindo";$("appArea").hidden=true;$("welcome").hidden=false;$("topStatus").textContent="Arquivo local e privado";showLogin();});
init().catch(err=>{console.error(err);alert("Não foi possível iniciar o arquivo local.");});
})();
