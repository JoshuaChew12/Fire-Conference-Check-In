
let dashboardTimer=null;
let idleTimer=null;
let currentPage="dashboard";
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
  resetIdleTimer();
}

function showPage(page){
  const allowed=["dashboard","manual","scan","search","register"];
  if(!allowed.includes(page))return;

  currentPage=page;

  allowed.forEach(name=>{
    $(name+"Page").hidden=name!==page;
  });

  document.querySelectorAll("#bottomNav button").forEach(btn=>{
    btn.classList.toggle("active",btn.dataset.page===page);
  });

  if(page==="dashboard")loadDashboard();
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
  const token=sessionStorage.getItem("FC_TOKEN");
  sessionStorage.removeItem("FC_TOKEN");

  clearInterval(dashboardTimer);
  clearTimeout(idleTimer);

  if(token){
    try{await api("logout")}catch(e){}
  }

  $("appPage").hidden=true;
  $("bottomNav").hidden=true;
  $("loginPage").hidden=false;

  if(expired)$("loginMessage").textContent=
    "Session Expired. Please Login Again.";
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
startDashboardTimer();
