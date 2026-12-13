(() => {
  const scheme=matchMedia("(prefers-color-scheme: dark)");
  function apply(){
    const t=localStorage.getItem("anamne-theme");
    document.documentElement.dataset.theme=["dark","light"].includes(t)?t:scheme.matches?"dark":"light";
    document.documentElement.style.setProperty("--reader-size",(Number(localStorage.getItem("reader-size"))||15)+"px");
  }
  window.addEventListener("storage",apply);
  scheme.addEventListener("change",apply);apply();
  window.applyTheme=apply;
})();
