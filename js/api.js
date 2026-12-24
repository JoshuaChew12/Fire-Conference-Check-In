async function api(action, data = {}){
  const token = sessionStorage.getItem("FC_TOKEN") || "";
  const res = await fetch(CONFIG.GAS_URL,{
    method:"POST",
    headers:{"Content-Type":"text/plain;charset=utf-8"},
    body:JSON.stringify({...data, action, token})
  });
  if(!res.ok) throw new Error("Connection Error");
  return await res.json();
}
