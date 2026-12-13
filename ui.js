const UI=(()=>{
  const paths={
    copy:'M9 8h11v13H9z M5 16H3V3h11v2',
    gear:'M10 3h4l.6 2.5 2 .9 2.3-1.1 2 3.5-2 1.8v2.8l2 1.8-2 3.5-2.3-1.1-2 .9L14 21h-4l-.6-2.5-2-.9-2.3 1.1-2-3.5 2-1.8v-2.8l-2-1.8 2-3.5 2.3 1.1 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    star:'M12 2l3 6.4 7 .9-5.1 5 1.2 7-6.1-3.4-6.1 3.4 1.2-7-5.1-5 7-.9z',
    panel:'M3 4h18v16H3z M9 4v16',read:'M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3z M12 7v14',
    down:'M12 4v15m-7-7 7 7 7-7',filter:'M3 7h3m4 0h11M3 17h11m4 0h3M6 5h4v4H6zM14 15h4v4h-4z',
    more:'M5 12h.2M12 12h.2M19 12h.2'
  };
  function icon(name){
    return '<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path stroke-width="'+(name==='more'?3.5:1.75)+'" d="'+paths[name]+'"/></svg>';
  }
  function label(button,name,title){
    button.innerHTML=icon(name);button.title=title;button.setAttribute('aria-label',title);
    return button;
  }
  let active;
  function close(){active?.remove();active=null;}
  function menu(anchor,items,event){
    event?.preventDefault();close();
    const host=document.createElement('div');host.className='flyout';host.role='menu';
    const bounds=anchor.getBoundingClientRect();
    for(const [text,fn,danger] of items){
      const b=document.createElement('button');b.textContent=text;b.role='menuitem';
      if(danger)b.className='danger';
      b.onclick=async()=>{close();anchor.focus({preventScroll:true});try{await fn()}catch(e){if(e.name!=='AbortError')alert(e.message)}};
      host.append(b);
    }
    active=host;document.body.append(host);
    host.style.left=Math.max(6,Math.min(innerWidth-host.offsetWidth-8,event?.clientX??bounds.right-host.offsetWidth))+'px';
    host.style.top=Math.max(6,Math.min(innerHeight-host.offsetHeight-8,event?.clientY??bounds.bottom+4))+'px';
    host.onkeydown=e=>{
      if(e.key==='Escape'){e.stopPropagation();close();anchor.focus();return;}
      if(!['ArrowDown','ArrowUp'].includes(e.key))return;
      e.stopPropagation();e.preventDefault();
      const buttons=[...host.children];
      buttons[(buttons.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
    };
    host.firstChild.focus({preventScroll:true});
  }
  document.addEventListener('pointerdown',e=>{if(!active?.contains(e.target))close()},true);
  document.addEventListener('focusin',e=>{if(!active?.contains(e.target))close()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.matches('[role=button]:not(button),a[tabindex]:not([href])')){e.preventDefault();e.target.click();}
  });
  return {icon,label,menu};
})();
