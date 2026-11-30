(() => {
"use strict";
const $ = s => document.querySelector(s);
const loading=$("#loading"), login=$("#login"), game=$("#game");
const districtLabel=$("#districtLabel"), scoreLabel=$("#scoreLabel"), onlineLabel=$("#onlineLabel");
const toast=$("#toast"), chatMessages=$("#chatMessages"), chatForm=$("#chatForm"), chatInput=$("#chatInput");
let socket, scene, camera, renderer, clock, self, districts=[], itemData=[], objects=new Map(), playerMeshes=new Map(), carMeshes=new Map(), ballMesh;
let state={players:[],cars:[],hiddenItems:[],ball:{x:90,z:42},footballScores:[0,0],matchEnds:0,online:1};
let keys=new Set(), lastInput=0, selectedPlayer=null, inviteQueue=null, touchKeys=new Set();

const colors=[0x2d8a62,0xe08c4a,0x6b8fd3,0xd35d6e,0x9a78c7,0x5aa7a7,0xd6a23a,0x4d9b6d];
const emojis={flower:"🌸",mango:"🥭",jackfruit:"🍈",umbrella:"☂️",banana:"🍌"};

function showToast(t){toast.textContent=t;toast.classList.add("show");clearTimeout(showToast.t);showToast.t=setTimeout(()=>toast.classList.remove("show"),2600)}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function randToken(){return crypto.randomUUID()}
function isMobile(){return matchMedia("(pointer:coarse)").matches}
function setHidden(el,hidden){el.classList.toggle("hidden",hidden)}
function setMenu(v){setHidden($("#drawer"),!v)}
function modal(title,html){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=html;setHidden($("#panelModal"),false)}
function closeModal(){setHidden($("#panelModal"),true)}
$("#menuBtn").onclick=()=>setMenu(true);$("#closeMenu").onclick=()=>setMenu(false);$("#modalClose").onclick=closeModal;
document.querySelectorAll("[data-panel]").forEach(b=>b.onclick=()=>{setMenu(false);openPanel(b.dataset.panel)});

async function boot(){
  const cfg=await fetch("/config").then(r=>r.json()).catch(()=>({}));
  const saved=localStorage.getItem("lkGuestName")||"Explorer";
  $("#guestName").value=saved;
  const arr=["Kasaragod","Kannur","Wayanad","Kozhikode","Malappuram","Palakkad","Thrissur","Ernakulam","Idukki","Kottayam","Alappuzha","Pathanamthitta","Kollam","Thiruvananthapuram"];
  $("#guestDistrict").innerHTML=arr.map((x,i)=>`<option value="${i}" ${i===7?"selected":""}>${x}</option>`).join("");
  if(cfg.googleClientId){
    const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.defer=true;
    s.onload=()=>setHidden($("#googleArea"),false);document.head.appendChild(s);
    $("#googleButton").onclick=()=>showToast("Google button setup requires your OAuth client configuration in the browser.");
  }
  setHidden(loading,true);setHidden(login,false);
}
$("#playGuest").onclick=()=>connectGuest();
async function connectGuest(){
  const name=($("#guestName").value||"Explorer").trim().slice(0,24)||"Explorer";
  const district=Number($("#guestDistrict").value)||7;
  localStorage.setItem("lkGuestName",name);
  const guestToken=localStorage.getItem("lkGuestToken")||randToken();localStorage.setItem("lkGuestToken",guestToken);
  connect({guestToken,name,district});
}
function connect(auth){
  socket=io({auth});
  socket.on("connect_error",e=>showToast(e.message||"Connection failed"));
  socket.on("init",data=>{districts=data.districts;itemData=data.items;self=data.self;startGame();});
  socket.on("notice",showToast);
  socket.on("pickup",d=>showToast(`${emojis[d.kind]||"✨"} +${d.points} points`));
  socket.on("world",w=>{state=w;updateHud();syncWorld()});
  socket.on("chat",m=>addChat(m));
  socket.on("invitation",d=>showInvite(d));
  socket.on("conversation",p=>showToast(`Chat with ${p.name} is now open.`));
  socket.on("profile",p=>showProfile(p));
  socket.on("leaderboard",d=>showLeaderboard(d));
  socket.on("blocked",()=>showToast("Player blocked."));
}

function startGame(){
  setHidden(login,true);setHidden(game,false);
  init3D(); updateHud();
  if(isMobile()) $("#touchControls").classList.remove("hidden");
  addEventListener("keydown",onKey);addEventListener("keyup",onKey);
  requestAnimationFrame(render);
  socket.emit("leaderboard");
}
function init3D(){
  scene=new THREE.Scene();scene.background=new THREE.Color(0x8fc9b7);
  scene.fog=new THREE.Fog(0x8fc9b7,180,850);
  camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.1,1200);
  renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;game.insertBefore(renderer.domElement,game.firstChild);
  clock=new THREE.Clock();
  scene.add(new THREE.HemisphereLight(0xdaf9ef,0x29493e,2.2));
  const sun=new THREE.DirectionalLight(0xfff2cc,3);sun.position.set(-150,250,100);sun.castShadow=true;scene.add(sun);
  buildWorld();
  addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
}
function mat(c){return new THREE.MeshStandardMaterial({color:c,roughness:.86})}
function box(w,h,d,c){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c));m.castShadow=true;m.receiveShadow=true;return m}
function cyl(r,h,c){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*.88,h,10),mat(c));m.castShadow=true;return m}
function buildWorld(){
  const ground=box(430,1,1190,0x3f8c5d);ground.position.y=-.6;ground.receiveShadow=true;scene.add(ground);
  const road=box(16,.03,1170,0x303d39);road.position.y=.02;scene.add(road);
  districts.forEach((d,i)=>{
    const island=box(145,.4,125,0x5aa56c);island.position.set(d.x,.1,d.z);scene.add(island);
    const temple=box(18,10,18,colors[i%colors.length]);temple.position.set(d.x,d.z?10:10,d.z);scene.add(temple);
    const roof=cyl(14,5,0x8b4d32);roof.position.set(d.x,17,d.z);roof.scale.y=.7;scene.add(roof);
    const label=makeLabel(d.name);label.position.set(d.x,22,d.z-40);scene.add(label);
    for(let j=0;j<7;j++) addTree(d.x-55+j*18,d.z-38+(j%2)*62);
    addStall(d.x-35,d.z-24);
  });
  // shoreline / fishing water
  const water=box(32,.2,1180,0x4f9fc2);water.position.set(-215,0,0);scene.add(water);
  // football pitch
  const field=box(70,.25,90,0x2f8b50);field.position.set(90,.2,42);scene.add(field);
  const line=box(1,.03,88,0xffffff);line.position.set(90,.36,42);scene.add(line);
  const goal1=box(12,5,1,0xffffff);goal1.position.set(90,.4,42-36);scene.add(goal1);
  const goal2=box(12,5,1,0xffffff);goal2.position.set(90,.4,42+36);scene.add(goal2);
  ballMesh=cyl(.9,1.8,0xf4f0dc);ballMesh.rotation.x=Math.PI/2;scene.add(ballMesh);
  itemData.forEach(it=>{const m=makeCollectible(it);scene.add(m);objects.set("item:"+it.id,m)});
  districts.forEach(d=>addCar(d.x+23,d.z+24,d.id));
}
function makeLabel(text){
  const c=document.createElement("canvas"),ctx=c.getContext("2d");c.width=512;c.height=96;
  ctx.fillStyle="rgba(5,25,20,.8)";ctx.roundRect(4,10,504,76,18);ctx.fill();
  ctx.fillStyle="#fff";ctx.font="700 34px system-ui";ctx.textAlign="center";ctx.fillText(text,256,59);
  const tex=new THREE.CanvasTexture(c),sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true}));
  sp.scale.set(48,9,1);return sp;
}
function addTree(x,z){
  const g=new THREE.Group(),tr=box(2,12,2,0x76523b);tr.position.y=6;g.add(tr);
  const crown=cyl(7,11,0x2b784c);crown.position.y=14;g.add(crown);g.position.set(x,0,z);scene.add(g);
}
function addStall(x,z){
  const g=new THREE.Group(),base=box(12,3,8,0xc8844e);base.position.y=1.5;g.add(base);
  const roof=box(15,1,10,0x5b2d24);roof.position.y=7;g.add(roof);
  g.position.set(x,0,z);scene.add(g);
}
function makeCollectible(it){
  const g=new THREE.Group();const m=cyl(1.1,2.2,0xffcf4a);m.position.y=1.2;g.add(m);
  const s=makeLabel(emojis[it.kind]||"✨");s.scale.set(8,3,1);s.position.y=4;g.add(s);g.position.set(it.x,0,it.z);return g;
}
function addCar(x,z,id){
  const g=new THREE.Group();const body=box(5,2,8,[0x159447,0xd5a43a,0x2272a9][id%3]);body.position.y=1.8;g.add(body);
  const roof=box(4.5,1.8,5,0x17211e);roof.position.y=3.5;g.add(roof);
  g.position.set(x,0,z);scene.add(g);carMeshes.set(id,g);
}
function avatar(p){
  const g=new THREE.Group();const body=cyl(1.7,3.8,colors[(p.district||0)%colors.length]);body.position.y=2.2;g.add(body);
  const head=new THREE.Mesh(new THREE.SphereGeometry(1.35,16,12),mat(0xc8875d));head.position.y=5;g.add(head);
  const tag=makeLabel(p.name);tag.scale.set(18,3.4,1);tag.position.y=8;g.add(tag);
  return g;
}
function syncWorld(){
  const seen=new Set();
  for(const p of state.players){
    seen.add(p.id);let m=playerMeshes.get(p.id);
    if(!m){m=avatar(p);scene.add(m);playerMeshes.set(p.id,m)}
    m.position.set(p.x,0,p.z);m.rotation.y=p.yaw;
    if(p.id===self.id){self={...self,...p}}
  }
  for(const [id,m] of playerMeshes) if(!seen.has(id)){scene.remove(m);playerMeshes.delete(id)}
  state.cars.forEach(c=>{const m=carMeshes.get(c.id);if(m){m.position.set(c.x,0,c.z);m.rotation.y=c.yaw}});
  if(ballMesh){ballMesh.position.set(state.ball.x,1,state.ball.z);ballMesh.rotation.z+=.04}
  state.hiddenItems?.forEach(id=>{const m=objects.get("item:"+id);if(m)m.visible=false});
  itemData.forEach(it=>{const m=objects.get("item:"+it.id);if(m)m.visible=!state.hiddenItems?.includes(it.id)});
}
function updateHud(){
  if(!self)return;const d=districts[self.district];districtLabel.textContent=d?.name||"—";scoreLabel.textContent=self.score||0;onlineLabel.textContent=state.online||1;
}
function render(){
  requestAnimationFrame(render);if(!renderer)return;
  const dt=Math.min(clock.getDelta(),.05);
  const me=playerMeshes.get(self?.id);
  if(me){
    const target=new THREE.Vector3(me.position.x,10,me.position.z+15);
    camera.position.lerp(target,.12);camera.lookAt(me.position.x,3,me.position.z);
  }
  renderer.render(scene,camera);
}
function onKey(e){
  const tag=e.target?.tagName;if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT")return;
  const k=e.key.toLowerCase();
  if(e.type==="keydown"){keys.add(k);if(["e","f","g","t"].includes(k)&&!e.repeat)action(k)}
  else keys.delete(k);
  const x=(keys.has("d")||keys.has("arrowright")?1:0)-(keys.has("a")||keys.has("arrowleft")?1:0);
  const z=(keys.has("s")||keys.has("arrowdown")?1:0)-(keys.has("w")||keys.has("arrowup")?1:0);
  if(x||z){const l=Math.hypot(x,z);socket?.emit("input",{x:x/l,z:z/l});lastInput=Date.now()}
}
setInterval(()=>{if(!socket)return;const x=(keys.has("d")||touchKeys.has("d")?1:0)-(keys.has("a")||touchKeys.has("a")?-1:0);const z=(keys.has("s")||touchKeys.has("s")?1:0)-(keys.has("w")||touchKeys.has("w")?-1:0);if(x||z){const l=Math.hypot(x,z);socket.emit("input",{x:x/l,z:z/l})}},80);
function action(k){if(k==="e")socket.emit("ride");if(k==="f")socket.emit("fish");if(k==="g")socket.emit("kick");if(k==="t")socket.emit("tea")}
document.querySelectorAll("[data-key]").forEach(b=>{
  const k=b.dataset.key;
  b.addEventListener("pointerdown",e=>{e.preventDefault();touchKeys.add(k)});
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>b.addEventListener(ev,()=>touchKeys.delete(k)));
});
document.querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>action(b.dataset.action==="ride"?"e":b.dataset.action==="fish"?"f":b.dataset.action==="kick"?"g":"t"));

chatForm.onsubmit=e=>{e.preventDefault();const text=chatInput.value.trim();if(text){socket.emit("chat",{text});chatInput.value=""}}
function addChat(m){const div=document.createElement("div");div.className="msg";div.innerHTML=`<b>${esc(m.name)}</b>: ${esc(m.text)}`;chatMessages.appendChild(div);chatMessages.scrollTop=chatMessages.scrollHeight;while(chatMessages.children.length>40)chatMessages.firstChild.remove()}
function openPanel(type){
  if(type==="map")return modal("Districts",`<p class="muted">Travel instantly to any district landmark.</p><div class="district-grid">${districts.map(d=>`<button class="district" data-travel="${d.id}"><b>${esc(d.name)}</b><small>${esc(d.landmark)}</small></button>`).join("")}</div>`);
  if(type==="players")return modal("Players nearby",`<div id="playerList" class="list">${state.players.filter(p=>p.id!==self.id).map(p=>playerRow(p)).join("")||"<p class='muted'>No other visible players.</p>"}</div>`);
  if(type==="leaderboard"){socket.emit("leaderboard");return}
  if(type==="profile")return modal("My profile",`<p><b>${esc(self.name)}</b></p><p class="muted">${esc(districts[self.district]?.name||"—")} · ${self.score} points</p><div class="row"><button id="editProfile">Edit identity</button></div>`);
  if(type==="settings")return modal("Settings",`<p class="muted">Guest mode is active. Google sign-in unlocks proximity voice when configured by the server.</p><button id="voiceBtn">Enable voice</button>`);
  if(type==="feedback")return modal("Feedback",`<textarea id="feedbackText" maxlength="1000" rows="5" style="width:100%;background:#0c2520;color:white;border:1px solid var(--line);border-radius:10px;padding:10px" placeholder="What should we add?"></textarea><br><br><button class="primary" id="sendFeedback">Send feedback</button>`);
}
function playerRow(p){return `<div class="list-item"><div><b>${esc(p.name)}</b><br><small>${esc(districts[p.district]?.name||"")} · ⭐${p.score}</small></div><button data-player="${p.id}">View</button></div>`}
$("#modalBody").addEventListener("click",e=>{
  const t=e.target.closest("[data-travel]");if(t){socket.emit("travel",{district:Number(t.dataset.travel),landmark:true});closeModal();return}
  const p=e.target.closest("[data-player]");if(p){socket.emit("profile",{id:p.dataset.player});return}
  if(e.target.id==="sendFeedback"){const text=$("#feedbackText").value.trim();if(text)socket.emit("feedback",{text});closeModal()}
  if(e.target.id==="editProfile")editProfile();
  if(e.target.id==="voiceBtn"){socket.emit("voice",{enabled:true});showToast("Voice request sent.");}
});
function editProfile(){
  modal("Edit identity",`<label>Name<input id="newName" maxlength="24" value="${esc(self.name)}"></label><br><label>Home district<select id="newDistrict">${districts.map(d=>`<option value="${d.id}" ${d.id===self.district?"selected":""}>${esc(d.name)}</option>`).join("")}</select></label><br><button class="primary" id="saveIdentity">Save</button>`);
  $("#saveIdentity").onclick=()=>{const name=$("#newName").value.trim();socket.emit("identity",{name,district:Number($("#newDistrict").value)});self.name=name;self.district=Number($("#newDistrict").value);updateHud();closeModal()}
}
function showProfile(p){
  selectedPlayer=p;
  modal(p.name,`<p>📍 ${esc(districts[p.district]?.name||"")} · ⭐ ${p.score}</p><p>Inventory: ${Object.entries(p.inventory||{}).map(([k,v])=>`${emojis[k]||k} ×${v}`).join(" · ")||"Empty"}</p><div class="row"><button id="meetBtn">Meet</button><button id="chatBtn">Chat</button><button id="blockBtn">Block</button><button id="reportBtn">Report</button></div>`);
  $("#meetBtn").onclick=()=>{socket.emit("invite",{to:p.id,kind:"meet"});closeModal()};
  $("#chatBtn").onclick=()=>{socket.emit("invite",{to:p.id,kind:"chat"});closeModal()};
  $("#blockBtn").onclick=()=>{socket.emit("block",{id:p.id});closeModal()};
  $("#reportBtn").onclick=()=>{const reason=prompt("Reason for report?");if(reason)socket.emit("report",{id:p.id,reason});closeModal()};
}
function showLeaderboard(d){
  modal("Leaderboard",`<h3>Players</h3><div class="list">${d.players.map((p,i)=>`<div class="list-item"><span>#${i+1} ${esc(p.name)}</span><b>⭐${p.score}</b></div>`).join("")}</div><h3>District scores</h3><div class="list">${d.districts.map(p=>`<div class="list-item"><span>${esc(p.name)}</span><b>${p.score}</b></div>`).join("")}</div>`);
}
function showInvite(d){
  inviteQueue=d;$("#inviteText").textContent=`${d.from} invited you to ${d.kind === "meet"?"meet them":d.kind === "chat"?"chat":"join a ride"}.`;setHidden($("#inviteModal"),false)
}
$("#acceptInvite").onclick=()=>{if(inviteQueue)socket.emit("acceptInvite",{id:inviteQueue.id,accept:true});setHidden($("#inviteModal"),true)}
$("#declineInvite").onclick=()=>{if(inviteQueue)socket.emit("acceptInvite",{id:inviteQueue.id,accept:false});setHidden($("#inviteModal"),true)}

boot();
})();
