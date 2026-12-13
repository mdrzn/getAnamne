"use strict";
function selectRange(id,ids,checked=true){
  const a=ids.indexOf(state.anchor||state.selectedId),b=ids.indexOf(id);
  for(const key of a<0?[id]:ids.slice(Math.min(a,b),Math.max(a,b)+1))
    checked?state.checked.add(key):state.checked.delete(key);
}
function colorCode(el){
  const src=el.textContent;
  if(src.length>50000)return;
  const tokens=/\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:async|await|function|const|let|var|def|class|return|for|in|of|if|else|try|except|catch|import|from|true|false|null|SELECT|WHERE|FROM|JOIN|ON|AS|BY|ORDER|GROUP)\b/g;
  let i=0;
  const out=document.createDocumentFragment();
  for(const m of src.matchAll(tokens)){
    const span=document.createElement("span");
    span.className="token-"+(/^[#/]/.test(m[0])?"comment":/^["']/.test(m[0])?"text":"key");
    span.textContent=m[0];out.append(src.slice(i,m.index),span);i=m.index+m[0].length;
  }
  out.append(src.slice(i));el.replaceChildren(out);
}
function bootArchive(){
  for(const [id,icon,label] of [["panel","panel","Toggle sidebar"],["reading","read","Reading mode"],["jump","down","Jump to latest message"],["settings","gear","Settings"],["filters","filter","Search filters"]])UI.label($(id),icon,label);
  const layout=document.querySelector(".layout"), reader=$("reader");
  const widths=["side","middle"].map((key,i)=>{
    const bar=document.createElement("div");
    bar.className="resize";bar.tabIndex=0;bar.role="separator";
    bar.setAttribute("aria-label",i?"Conversation list width":"Sidebar width");
    bar.setAttribute("aria-orientation","vertical");
    layout.append(bar);
    bar.onpointerdown=e=>{bar.setPointerCapture(e.pointerId);e.preventDefault()};
    function set(n){localStorage[key]=n;resize()}
    bar.onpointermove=e=>{if(bar.hasPointerCapture(e.pointerId))set(e.clientX-layout.children[i].getBoundingClientRect().left)};
    bar.onkeydown=e=>{
      if(["ArrowLeft","ArrowRight"].includes(e.key))set(layout.children[i].offsetWidth+(e.key==="ArrowLeft"?-12:12));
    };
    return bar;
  });
  function resize(){
    const side=Math.max(184,Math.min(+localStorage.side||222,innerWidth*.3));
    const middle=Math.max(244,Math.min(+localStorage.middle||innerWidth*.27,innerWidth-(layout.classList.contains("collapsed")?0:side)-345));
    layout.style.setProperty("--side",side+"px");layout.style.setProperty("--middle",middle+"px");
    widths.forEach((bar,i)=>{
      bar.hidden=innerWidth<=850||layout.classList.contains("reading")||(!i&&layout.classList.contains("collapsed"));
      bar.style.left=layout.children[i+1].offsetLeft+"px";
      bar.setAttribute("aria-valuenow",layout.children[i].offsetWidth);
    });
  }
  layout.classList.toggle("collapsed",localStorage.sidebar==="hidden");
  $("panel").onclick=()=>{layout.classList.remove("reading");$("reading").setAttribute("aria-pressed",false);localStorage.sidebar=layout.classList.toggle("collapsed")?"hidden":"visible";resize()};
  $("reading").onclick=()=>{$("reading").setAttribute("aria-pressed",layout.classList.toggle("reading"));resize()};
  addEventListener("resize",resize);resize();
  new ResizeObserver(()=>{$("jump").hidden=reader.scrollHeight-reader.scrollTop-reader.clientHeight<200}).observe(reader);
  reader.onscroll=()=>{$("jump").hidden=reader.scrollHeight-reader.scrollTop-reader.clientHeight<200};
  new MutationObserver(()=>reader.onscroll()).observe(reader,{childList:true});
  $("jump").onclick=()=>reader.scrollTop=reader.scrollHeight;
  $("dismiss").onclick=()=>{localStorage.folderHint="1";$("hint").hidden=true};
  $("recent").onclick=()=>{
    Object.assign(state,{savedOnly:false,tag:null,folderSel:"all",platform:"all",query:"",hits:null,semantic:false});
    $("filters").setAttribute("aria-pressed",false);sequence++;$("searchStatus").textContent=$("search").value="";$("list").scrollTop=0;state.selectedId=filtered()[0]?.id;renderAll();
  };
  const prefs=$("prefs"),frame=prefs.querySelector("iframe");
  function settings(){
    if(!location.hash.startsWith("#settings")){prefs.close();return}
    frame.src="settings.html#"+(location.hash.split("/")[1]||"general");
    prefs.showModal();
  }
  $("settings").onclick=()=>location.hash="settings";
  prefs.onclose=()=>{
    history.replaceState(null,"",location.pathname+location.search);
    frame.removeAttribute("src");worker?.terminate();worker=null;window.applyTheme();load();
  };
  addEventListener("hashchange",settings);settings();
  for(const dialog of document.querySelectorAll("dialog"))dialog.onclick=e=>{
    const r=dialog.getBoundingClientRect();
    if(e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
  };
  const form=$("filterForm");
  $("filters").onclick=()=>{
    const fields=Query.parse(state.query).fields;
    form.reset();
    for(const el of form.elements){
      if(el.name==="has")el.checked=!!fields.has?.includes(el.value);
      else if(el.name)el.value=fields[el.name]?.[0]||"";
    }
    $("semantic").checked=!!state.semantic;$("filterDialog").showModal();
  };
  $("cancelFilters").onclick=()=>$("filterDialog").close();
  form.onsubmit=()=>{
    state.semantic=$("semantic").checked;
    const tokens=(state.query.match(/"[^"]*"|\S+/g)||[]).filter(t=>!/^(platform|from|before|after|has):/i.test(t));
    for(const [key,val] of new FormData(form))if(val)tokens.push(key+":"+val);
    state.query=$("search").value=tokens.join(" ");requestSearch();
  };
  const cmd=$("commands"),input=$("commandText"),results=$("results");
  if(/Mac/.test(navigator.platform))$("openCommands").querySelector("kbd").textContent="⌘ K";
  $("openCommands").onclick=async()=>{
    cmd.showModal();input.value="";input.focus();
    const paused=(await chrome.storage.local.get("pause")).pause>Date.now();
    const actions=[
      ["Import or back up chats",()=>location.hash="settings/import"],["Open prompts",()=>location.href="prompts.html"],
      ["Settings",()=>$("settings").click()],["Saved messages",()=>{if(!state.savedOnly)$("savedOnly").click()}],
      ["Export all",()=>$("exportAll").click()],["Reading mode",()=>$("reading").click()],
      [paused?"Resume capture":"Pause capture for an hour",()=>chrome.storage.local.set({pause:paused?0:Date.now()+3600000})],
      ...($("sync")?[["Sync to Obsidian",()=>$("sync").click()]]:[])
    ];
    let i;
    input.oninput=()=>{
      i=0;results.replaceChildren();
      function add(label,fn,kind){
        if(!label.toLowerCase().includes(input.value.toLowerCase()))return;
        const b=document.createElement("button"),title=document.createElement("span"),sub=document.createElement("small");
        title.textContent=label;sub.textContent=kind;b.append(title,sub);b.onclick=()=>{cmd.close();fn()};results.append(b);
      }
      actions.forEach(([label,fn])=>add(label,fn,"Command"));
      for(const c of state.convs){
        if(results.childElementCount>=40)break;
        add(c.title||"Untitled",()=>{$("recent").click();state.selectedId=c.id;$("list").scrollTop=filtered().findIndex(x=>x.id===c.id)*106;renderAll()},CAMParsers.assistantName(c.platform));
      }
      results.firstChild?.classList.add("chosen");
      if(!results.childElementCount)results.textContent="No matches";
    };
    input.onkeydown=e=>{
      const list=results.children;
      if(e.key==="Enter")list[i]?.click();
      if(list.length && ["ArrowUp","ArrowDown"].includes(e.key)){
        e.preventDefault();list[i].classList.remove("chosen");i=(i+list.length+(e.key==="ArrowUp"?-1:1))%list.length;
        list[i].classList.add("chosen");list[i].scrollIntoView({block:"nearest"});
      }
    };
    input.oninput();
  };
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){
      e.preventDefault();if(!document.querySelector("dialog[open]"))$("openCommands").click();
    }
  });
}
