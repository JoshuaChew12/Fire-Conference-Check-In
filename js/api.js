
async function api(action,data={}) {
  try {
    const token=sessionStorage.getItem("FC_TOKEN")||"";
    const res=await fetch(CONFIG.GAS_URL,{
      method:"POST",
      headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:JSON.stringify({...data,action,token})
    });

    if(!res.ok) throw new Error("Connection Error");

    const result=await res.json();
    if(!result||typeof result!=="object")
      throw new Error("Invalid Server Response");

    return result;

  } catch(err) {
    console.error("API Error:",action,err);
    throw err;
  }
}
