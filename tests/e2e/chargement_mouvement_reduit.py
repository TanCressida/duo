from playwright.sync_api import sync_playwright
errors=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    ctx=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2,locale="fr-FR",reduced_motion="reduce")
    pg=ctx.new_page()
    pg.on("console",lambda m: errors.append(m.text) if m.type=="error" else None)
    pg.on("pageerror",lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8080/?demo#/cuisine"); pg.wait_for_timeout(2300)
    pg.click("[data-seg=frigo]"); pg.wait_for_timeout(500)
    pg.click("[data-ai]"); pg.wait_for_timeout(700)
    anims = pg.evaluate("""()=>{const s=document.querySelector('.ai-load');if(!s)return 'noscene';
      return [...s.querySelectorAll('*')].filter(e=>{const a=getComputedStyle(e);return a.animationName!=='none' && parseFloat(a.animationDuration)>0.01}).length}""")
    bar = pg.evaluate("()=>{const b=document.querySelector('.ai-bar');return b?[b.getAttribute('role'),b.getAttribute('aria-valuenow')]:null}")
    print("animated elements:", anims, "bar:", bar)
    pg.screenshot(path="/home/claude/shots/fork-reduced-loading.png")
    print("errors:", errors or "none")
