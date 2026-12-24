let sessionTimer=null;
let dashboardTimer=null;
let idleTimer=null;
let currentPage="dashboard";
let registerCompleted=false;
const IDLE_LIMIT=30*60*1000;

const $=id=>document.getElementById(id);

async function handleLogin(){
  const btn=$("loginBtn");
  const msg=$("loginMessage");

  btn.disabled=true;
  msg.textContent="";

  try{
    const res=await api("login",{
      userId:$("userId").value.trim(),
      pin:$("pin").value.trim()
    });

    if(!res.success){
      msg.textContent=res.message;
      return;
    }

    sessionStorage.setItem("FC_TOKEN",res.token);
    $("pin").value="";
    openApp();
  }catch(e){
    msg.textContent="Unable to connect. Please try again.";
  }finally{
    btn.disabled=false;
  }
}

function openApp(){
  $("loginPage").hidden=true;
  $("appPage").hidden=false;
  $("bottomNav").hidden=false;
  showPage("dashboard");
  startSessionTimer();
  resetIdleTimer();
  startDashboardTimer();
}

function startSessionTimer(){
  clearInterval(sessionTimer);
  sessionTimer=setInterval(async()=>{
    if(!sessionStorage.getItem("FC_TOKEN"))return;

    try{
      const res=await api("checkSession");
      if(!res.success)await forceLogout(true);
    }catch(e){
      console.error("Session check failed:",e);
    }
  },5*60*1000);
}

function showPage(page){
  const allowed=["dashboard","manual","scan","search","register"];
  if(!allowed.includes(page))return;

  currentPage=page;
  if(page!=="register"&&registerCompleted){
  resetRegisterPage();
  }

  allowed.forEach(name=>{
    $(name+"Page").hidden=name!==page;
  });

  document.querySelectorAll("#bottomNav button").forEach(btn=>{
    btn.classList.toggle("active",btn.dataset.page===page);
  });

  if(page==="dashboard")loadDashboard();
  if(page==="manual")$("manualMemberId").focus();
  if(page==="scan")startQRScanner();

  if(page!=="scan"&&qrScannerRunning){
    qrScanner.stop().then(()=>{
      qrScannerRunning=false;
    }).catch(()=>{});
  }
  if(page==="register"){restoreRegisterDraft();$("regChineseName").focus();}
}

async function loadDashboard(){
  try{
    const res=await api("getDashboard");
    if(!res.success){
      await forceLogout(true);
      return;
    }

    $("eventName").textContent=res.eventName;
    $("eventDate").textContent=res.eventDate;
    $("totalMembers").textContent=res.totalMembers;
    $("totalCheckedIn").textContent=res.totalCheckedIn;
    $("totalNotCheckedIn").textContent=res.totalNotCheckedIn;
    $("checkInPercentage").textContent=
      (res.checkInPercentage*100).toFixed(2)+"%";
  }catch(e){
    console.error("Dashboard loading failed:",e);
  }
}

async function forceLogout(expired=false){
  if(qrScannerRunning){
    try{await qrScanner.stop()}catch(e){}
    qrScannerRunning=false;
  }

  if(sessionStorage.getItem("FC_TOKEN")){
    try{await api("logout")}catch(e){}
  }

  sessionStorage.removeItem("FC_TOKEN");

  clearInterval(dashboardTimer);
  clearTimeout(idleTimer);
  clearInterval(sessionTimer);

  clearRegisterDraft();
  resetRegisterPage();

  $("appPage").hidden=true;
  $("bottomNav").hidden=true;
  $("loginPage").hidden=false;

  $("loginMessage").textContent=expired
    ?"Session Expired. Please Login Again."
    :"";
}

function resetIdleTimer(){
  clearTimeout(idleTimer);
  idleTimer=setTimeout(()=>forceLogout(true),IDLE_LIMIT);
}

function startDashboardTimer(){
  clearInterval(dashboardTimer);
  dashboardTimer=setInterval(()=>{
    if(currentPage==="dashboard")loadDashboard();
  },5000);
}

$("loginBtn").addEventListener("click",handleLogin);

$("pin").addEventListener("keydown",e=>{
  if(e.key==="Enter")handleLogin();
});

$("bottomNav").addEventListener("click",e=>{
  const btn=e.target.closest("button[data-page]");
  if(btn)showPage(btn.dataset.page);
});

$("logoutBtn").addEventListener("click",()=>forceLogout());

["click","keydown","touchstart","mousemove"].forEach(event=>{
  document.addEventListener(event,()=>{
    if(sessionStorage.getItem("FC_TOKEN"))resetIdleTimer();
  },{passive:true});
});

async function initApp(){
  const token=sessionStorage.getItem("FC_TOKEN");
  if(!token)return;

  try{
    const res=await api("checkSession");
    if(res.success){
      openApp();
    }else{
      await forceLogout(true);
    }
  }catch(e){
    await forceLogout();
  }
}

initApp();

function showManualResult(res){
  const box=$("manualResult");
  const title=$("manualResultTitle");
  const details=$("manualMemberDetails");
  const msg=String(res.message||"").toLowerCase();

  box.hidden=false;
  details.innerHTML="";

  if(res.success)
    title.textContent="Check-in Successful";
  else if(res.alreadyCheckedIn)
    title.textContent="Already Checked-in";
  else if(msg.includes("invalid member id"))
    title.textContent="Invalid Member ID";
  else
    title.textContent=res.message||"Check-in Failed";

  if(res.member){
    ["memberId","chineseName","englishName","church"].forEach(key=>{
      const p=document.createElement("p");
      p.textContent=res.member[key]||"";
      details.appendChild(p);
    });
  }
}

async function handleManualCheckIn(){
  if(!manualAudio){
    manualAudio=new (
      window.AudioContext||window.webkitAudioContext
    )();
  }
  if(manualAudio.state==="suspended")
    await manualAudio.resume();
  
  const input=$("manualMemberId");
  const id=input.value.trim().toUpperCase();

  input.value=id;
  if(!id)return;

  $("manualCheckInBtn").disabled=true;

  try{
  const res=await api("manualCheckIn",{memberId:id});
  showManualResult(res);

  const msg=String(res.message||"").toLowerCase();
  if(res.message==="Session Expired"){
    await forceLogout(true);
    return;
  }

  if(res.success)playManualSound("success");
  else if(res.alreadyCheckedIn)playManualSound("already");
  else if(msg.includes("invalid member id"))
    playManualSound("invalid");
  }catch(e){
    $("manualResult").hidden=false;
    $("manualResultTitle").textContent=
      "Connection Error. Please try again.";
    $("manualMemberDetails").innerHTML="";
  }finally{
    $("manualCheckInBtn").disabled=false;
  }
}

function resetManualCheckIn(){
  $("manualMemberId").value="";
  $("manualResult").hidden=true;
  $("manualMemberDetails").innerHTML="";
  $("manualMemberId").focus();
}

$("manualMemberId").addEventListener("input",e=>{
  e.target.value=e.target.value.toUpperCase();
});

$("manualMemberId").addEventListener("keydown",e=>{
  if(e.key==="Enter")handleManualCheckIn();
});

$("manualCheckInBtn").addEventListener(
  "click",handleManualCheckIn
);

$("manualNextBtn").addEventListener(
  "click",resetManualCheckIn
);

let manualAudio=null;

function playManualSound(type){
  if(!manualAudio)return;

  const sounds={
    success:[660,880],
    already:[440,330],
    invalid:[220]
  };

  const notes=sounds[type]||[];
  const now=manualAudio.currentTime;

  notes.forEach((freq,i)=>{
    const osc=manualAudio.createOscillator();
    const gain=manualAudio.createGain();
    const start=now+i*0.18;

    osc.frequency.value=freq;
    gain.gain.setValueAtTime(0.15,start);
    gain.gain.exponentialRampToValueAtTime(0.001,start+0.15);

    osc.connect(gain);
    gain.connect(manualAudio.destination);
    osc.start(start);
    osc.stop(start+0.15);
  });
}

async function handleSearch(){
  const type=$("searchType").value;
  const keyword=$("searchKeyword").value.trim();

  if(!keyword)return;

  $("searchBtn").disabled=true;
  $("searchMessage").textContent="Searching...";
  $("searchResults").innerHTML="";
  $("newSearchBtn").hidden=true;

  try{
    const res=await api("searchMembers",{type,keyword});
    if(res.message==="Session Expired"){
      await forceLogout(true);
      return;
    }
    if(!res.success){
      $("searchMessage").textContent=
        res.message||"Search Failed";
      return;
    }
    const members=res.members||[];

    if(!members.length){
      $("searchMessage").textContent="Member Not Found";
      return;
    }

    $("searchMessage").textContent="";
    members.forEach(member=>renderSearchMember(member));
    $("newSearchBtn").hidden=false;

  }catch(e){
    $("searchMessage").textContent="Unable to search. Please try again.";
  }finally{
    $("searchBtn").disabled=false;
  }
}

function renderSearchMember(member){
  const card=document.createElement("div");
  card.className="glass search-result";

  const fields=[
    ["Member ID",member.memberId],
    ["Chinese Name",member.chineseName],
    ["English Name",member.englishName],
    ["Email",member.email],
    ["Phone",member.phone],
    ["Church",member.church],
    ["Check-in Status",member.checkedIn?"Checked-in":"Not Checked-in"]
  ];

  fields.forEach(([label,value])=>{
    const p=document.createElement("p");
    p.textContent=label+": "+(value??"-");
    card.appendChild(p);
  });

  const qr=document.createElement("img");
  qr.alt="Member QR Code";
  qr.className="search-qr";
  qr.src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data="+
    encodeURIComponent(member.memberId||"");
  card.appendChild(qr);

  if(member.whatsappLink){
    const link=document.createElement("a");
    link.href=member.whatsappLink;
    link.target="_blank";
    link.rel="noopener";
    link.textContent="Open WhatsApp";
    link.className="whatsapp-link";
    card.appendChild(link);
  }

  $("searchResults").appendChild(card);
}

function resetSearch(){
  $("searchKeyword").value="";
  $("searchResults").innerHTML="";
  $("searchMessage").textContent="";
  $("newSearchBtn").hidden=true;
  $("searchKeyword").focus();
}

$("searchBtn").addEventListener("click",handleSearch);

$("searchKeyword").addEventListener("keydown",e=>{
  if(e.key==="Enter")handleSearch();
});

$("newSearchBtn").addEventListener("click",resetSearch);

const REGISTER_DRAFT_KEY="FC_REGISTER_DRAFT";

const registerFields=[
  "regChineseName",
  "regEnglishName",
  "regEmail",
  "regPhone",
  "regChurch",
  "regRemarks"
];

function saveRegisterDraft(){
  const data={};
  registerFields.forEach(id=>{
    data[id]=$(id).value;
  });
  localStorage.setItem(REGISTER_DRAFT_KEY,JSON.stringify(data));
}

function restoreRegisterDraft(){
  const saved=localStorage.getItem(REGISTER_DRAFT_KEY);
  if(!saved)return;

  try{
    const data=JSON.parse(saved);
    registerFields.forEach(id=>{
      if(data[id]!==undefined)$(id).value=data[id];
    });
  }catch(e){
    localStorage.removeItem(REGISTER_DRAFT_KEY);
  }
}

function clearRegisterDraft(){
  localStorage.removeItem(REGISTER_DRAFT_KEY);
}

registerFields.forEach(id=>{
  $(id).addEventListener("input",saveRegisterDraft);
});

$("registerResetBtn").addEventListener("click",()=>{
  registerFields.forEach(id=>$(id).value="");
  clearRegisterDraft();
  $("registerMessage").textContent="";
  $("regChineseName").focus();
});

restoreRegisterDraft();

const nameCheckState={
  chinese:false,
  english:false
};

async function checkRegisterName(type){
  const chinese=type==="chinese";
  const input=$(chinese?"regChineseName":"regEnglishName");
  const status=$(chinese?"chineseNameStatus":"englishNameStatus");
  const name=input.value.trim();

  $("duplicateMemberBox").hidden=true;
  duplicateMemberId="";

  nameCheckState[type]=false;
  if(!name){
    status.textContent="";
    return;
  }

  status.textContent="Checking name...";

  try{
    const apiType=type==="chinese"
      ?"chineseName":"englishName";

    const res=await api("checkName",{
      type:apiType,
      name
    });

    if(res.message==="Session Expired"){
      await forceLogout(true);
      return;
    }
    if(!res.success){
      status.textContent="Unable to check name. Please try again.";
      return;
    }

    if(res.available){
      nameCheckState[type]=true;
      status.textContent="Name available.";
      status.style.color="#159b70";
    }else{
      status.textContent="Name already exists.";
      status.style.color="#dc4545";
      await showDuplicateMember(type,name);
    }
  }catch(e){
    status.textContent="Unable to check name. Please try again.";
  }
}

$("regChineseName").addEventListener("blur",()=>{
  checkRegisterName("chinese");
});

$("regEnglishName").addEventListener("blur",()=>{
  checkRegisterName("english");
});

["regChineseName","regEnglishName"].forEach((id,i)=>{
  $(id).addEventListener("input",()=>{
    nameCheckState[i===0?"chinese":"english"]=false;
    const status=$(i===0?"chineseNameStatus":"englishNameStatus");
    status.textContent="";
  });
});

async function handleRegisterSubmit(){
  const btn=$("registerSubmitBtn");
  const msg=$("registerMessage");

  const data={
    chineseName:$("regChineseName").value.trim(),
    englishName:$("regEnglishName").value.trim(),
    email:$("regEmail").value.trim().toLowerCase(),
    phone:$("regPhone").value.trim(),
    church:$("regChurch").value.trim(),
    remarks:$("regRemarks").value.trim()
  };

  if(!data.chineseName||!data.englishName||
     !data.email||!data.phone||!data.church){
    msg.textContent="Please complete all required fields.";
    return;
  }

  if(data.remarks.length>500){
    msg.textContent="Remarks cannot exceed 500 characters.";
    return;
  }

  btn.disabled=true;
  msg.textContent="Checking names...";

  try{
    await Promise.all([
      checkRegisterName("chinese"),
      checkRegisterName("english")
    ]);

    if(!nameCheckState.chinese||!nameCheckState.english){
      msg.textContent="Please check both names before registration.";
      return;
    }

    data.englishName=data.englishName
      .toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());

    data.church=data.church
      .toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());

    msg.textContent="Registering...";

    const res=await api("registerMember",{data});

    if(res.message==="Session Expired"){
      await forceLogout(true);
      return;
    }

    if(!res.success){
      msg.textContent=res.message||"Registration Failed";
      return;
    }

    clearRegisterDraft();
    showRegistrationSuccess(res.member);

  }catch(e){
    msg.textContent="Unable to register. Please try again.";
  }finally{
    btn.disabled=false;
  }
}

function showRegistrationSuccess(member){
  if(!member)return;
  registerCompleted=true;

  $("registerForm").hidden=true;
  $("registerSuccess").hidden=false;

  const box=$("registeredMemberDetails");
  box.innerHTML="";

  const addRow=(icon,value)=>{
    const row=document.createElement("div");
    row.className="registered-info-row";

    const symbol=document.createElement("span");
    symbol.textContent=icon;

    const text=document.createElement("span");
    text.textContent=value||"-";

    row.append(symbol,text);
    box.appendChild(row);
  };

  const memberId=document.createElement("button");
  memberId.type="button";
  memberId.className="registered-member-id";
  memberId.textContent=member.memberId||"";
  memberId.addEventListener("click",async()=>{
    try{
      await navigator.clipboard.writeText(member.memberId);
      memberId.textContent="Copied!";
      setTimeout(()=>{
        memberId.textContent=member.memberId;
      },2000);
    }catch(e){}
  });

  box.appendChild(memberId);

  addRow("👤",member.chineseName);
  addRow("👤",member.englishName);
  addRow("☎",member.phone);
  addRow("⌂",member.church);

  const emailRow=document.createElement("div");
  emailRow.className="registered-info-row";

  const emailIcon=document.createElement("span");
  emailIcon.textContent="✉";

  const emailStatus=document.createElement("span");
  emailStatus.textContent=member.emailStatus||"Failed";
  emailStatus.style.color=
    member.emailStatus==="Sent"?"#159b70":"#dc4545";

  emailRow.append(emailIcon,emailStatus);
  box.appendChild(emailRow);

  if(member.qrUrl){
    const qrCard=document.createElement("div");
    qrCard.className="registered-qr-card";

    const qr=document.createElement("img");
    qr.alt="Member QR Code";
    qr.src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data="+
      encodeURIComponent(member.memberId);

    qrCard.appendChild(qr);
    box.appendChild(qrCard);

    qr.style.cursor="zoom-in";
    qr.addEventListener("click",()=>{
      openQRZoom(qr.src);
    });
  }

  if(member.whatsappLink){
    const wa=document.createElement("a");
    wa.href=member.whatsappLink;
    wa.target="_blank";
    wa.rel="noopener";
    wa.className="whatsapp-link";
    wa.textContent="Open WhatsApp";
    box.appendChild(wa);
  }

  window.scrollTo({top:0,behavior:"smooth"});
}

$("registerSubmitBtn").addEventListener(
  "click",handleRegisterSubmit
);

$("registerAnotherBtn").addEventListener("click",()=>{
  resetRegisterPage();
  $("regChineseName").focus();
  window.scrollTo({top:0,behavior:"smooth"});
});

let duplicateMemberId="";

async function showDuplicateMember(type,name){
  const res=await api("searchMembers",{
    type:type==="chinese"?"chineseName":"englishName",
    keyword:name
  });

  if(!res.success){
    if(res.message==="Session Expired")await forceLogout(true);
    return;
  }

  const members=res.members||[];
  if(!members.length)return;

  const member=members[0];
  duplicateMemberId=member.memberId;

  const box=$("duplicateMemberBox");
  const details=$("duplicateMemberDetails");

  details.innerHTML="";

  [
    ["Member ID",member.memberId],
    ["Chinese Name",member.chineseName],
    ["English Name",member.englishName],
    ["Email",member.email],
    ["Phone",member.phone],
    ["Church",member.church],
    ["Check-in Status",member.checkedIn?"Checked-in":"Not Checked-in"]
  ].forEach(([label,value])=>{
    const row=document.createElement("p");
    row.textContent=label+": "+(value??"-");
    details.appendChild(row);
  });

  box.hidden=false;
}

$("viewDuplicateMemberBtn").addEventListener("click",()=>{
  if(!duplicateMemberId)return;

  showPage("search");
  $("searchType").value="memberId";
  $("searchKeyword").value=duplicateMemberId;
  handleSearch();
});

function openQRZoom(src){
  $("qrZoomImage").src=src;
  $("qrZoomOverlay").hidden=false;
  document.body.style.overflow="hidden";

  requestAnimationFrame(()=>{
    $("qrZoomContent").classList.add("show");
  });
}

function closeQRZoom(){
  $("qrZoomContent").classList.remove("show");

  setTimeout(()=>{
    $("qrZoomOverlay").hidden=true;
    $("qrZoomImage").src="";
    document.body.style.overflow="";
  },200);
}

$("qrZoomOverlay").addEventListener("click",e=>{
  if(e.target===$("qrZoomOverlay"))closeQRZoom();
});

function resetRegisterPage(){
  registerFields.forEach(id=>$(id).value="");

  clearRegisterDraft();

  nameCheckState.chinese=false;
  nameCheckState.english=false;

  $("chineseNameStatus").textContent="";
  $("englishNameStatus").textContent="";
  $("registerMessage").textContent="";
  $("duplicateMemberBox").hidden=true;
  duplicateMemberId="";

  $("registerSuccess").hidden=true;
  $("registerForm").hidden=false;

  registerCompleted=false;
}

let qrScanner=null;
let qrCameras=[];
let qrCameraIndex=0;
let qrScanLocked=false;
let qrScannerRunning=false;

async function startQRScanner(){
  if(qrScannerRunning)return;

  $("scanMessage").textContent="Starting camera...";
  $("scanResult").hidden=true;

  try{
    if(!manualAudio){
      manualAudio=new (
        window.AudioContext||window.webkitAudioContext
      )();
    }

    if(manualAudio.state==="suspended"){
      await manualAudio.resume();
    }

    qrCameras=await Html5Qrcode.getCameras();

    if(!qrCameras.length){
      $("scanMessage").textContent="No camera found.";
      return;
    }

    $("switchCameraBtn").hidden=qrCameras.length<2;

    if(!qrScanner)qrScanner=new Html5Qrcode("qrReader");

    await qrScanner.start(
      qrCameras[qrCameraIndex].id,
      {fps:10,qrbox:{width:250,height:250}},
      handleQRDetected,
      ()=>{}
    );

    qrScannerRunning=true;
    $("scanMessage").textContent="Ready to Scan";
  }catch(e){
    $("scanMessage").textContent=
      "Unable to access camera. Please allow camera permission.";
  }
}

async function handleQRDetected(decodedText){
  if(qrScanLocked)return;

  qrScanLocked=true;
  $("scanMessage").textContent="Checking Member...";

  try{
    const memberId=decodedText.trim().toUpperCase();

    if(!/^FC\d+$/.test(memberId)){
      showQRResult(null,"invalid");
      return;
    }

    const res=await api("qrCheckIn",{memberId});

    if(res.message==="Session Expired"){
      await forceLogout(true);
      return;
    }

    if(res.success){
      showQRResult(res.member,"success");
    }else if(res.alreadyCheckedIn){
      showQRResult(res.member,"already");
    }else if(res.message==="Invalid Member ID"){
      showQRResult(null,"invalid");
    }else{
      $("scanMessage").textContent=res.message||"Check-in Failed";
      qrScanLocked=false;
    }
  }catch(e){
    $("scanMessage").textContent="Connection Error. Please try again.";
    qrScanLocked=false;
  }
}

function showQRResult(member,type){
  $("scanResult").hidden=false;
  $("scanMemberDetails").innerHTML="";
  $("scanMessage").textContent="";

  const titles={
    success:"Check-in Successful",
    already:"Already Checked-in",
    invalid:"Invalid Member ID"
  };

  $("scanResultTitle").textContent=titles[type];

  if(member){
    ["memberId","chineseName","englishName","church"].forEach(key=>{
      const p=document.createElement("p");
      p.textContent=member[key]||"";
      $("scanMemberDetails").appendChild(p);
    });
  }

  playManualSound(type);
}

$("nextScanBtn").addEventListener("click",()=>{
  qrScanLocked=false;
  $("scanResult").hidden=true;
  $("scanMemberDetails").innerHTML="";
  $("scanMessage").textContent="Ready to Scan";
});

$("switchCameraBtn").addEventListener("click",async()=>{
  if(qrCameras.length<2||!qrScannerRunning)return;

  try{
    await qrScanner.stop();
    qrScannerRunning=false;

    qrCameraIndex=(qrCameraIndex+1)%qrCameras.length;

    await startQRScanner();
  }catch(e){
    $("scanMessage").textContent="Unable to switch camera.";
  }
});
