import asyncio
from playwright.async_api import async_playwright
BASE='https://paulos99.github.io/smm-stand/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]
        async def ctx(w,hh,scheme):
            c=await b.new_context(viewport={'width':w,'height':hh},color_scheme=scheme,device_scale_factor=2 if w<500 else 1); pg=await c.new_page()
            pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); return pg
        m=await ctx(390,844,'dark'); await m.goto(BASE); await m.wait_for_selector('#l-name')
        await m.screenshot(path='/workspace/stand-shots/9-entry-390-dark.png')
        await m.click('text=Войти в лабораторию'); print('empty name err:', await m.inner_text('.err'))
        await m.fill('#l-name','Тест-гость'); await m.click('text=Войти в лабораторию'); await m.wait_for_selector('.card',timeout=40000)
        print('student cards', await m.locator('.card').count(), 'dash link', await m.locator('a[href="#/dash"]').count())
        print('overflow', await m.evaluate('[...document.querySelectorAll("body *")].filter(e=>!e.closest(".tape")&&e.getBoundingClientRect().right>392).map(e=>e.className).slice(0,5)'))
        await m.screenshot(path='/tmp/g-cat-390.png')
        await m.click('.pill-btn.role'); await m.wait_for_selector('a[href="#/dash"]',timeout=30000)
        print('after switch cards', await m.locator('.card').count(), 'role btn', await m.inner_text('.pill-btn.role'))
        print('overflow2', await m.evaluate('[...document.querySelectorAll("body *")].filter(e=>!e.closest(".tape")&&e.getBoundingClientRect().right>392).map(e=>e.className).slice(0,5)'))
        await m.screenshot(path='/tmp/g-cat-390-teacher.png')
        await m.goto(BASE+'#/f/battle/A'); await m.wait_for_selector('#fb-name'); print('fb name', await m.input_value('#fb-name'))
        await m.goto(BASE+'#/dash'); await m.wait_for_selector('.abcmp',timeout=40000); print('dash ok')
        await m.click('.pill-btn.role'); await m.wait_for_timeout(4000); print('back to student url', m.url, await m.inner_text('.pill-btn.role'))
        await m.reload(); await m.wait_for_selector('.card',timeout=40000); print('persist after reload', await m.inner_text('.pill-btn.role'))
        await m.click('.pill-btn.ghost'); await m.wait_for_selector('#l-name'); print('prefill name', await m.input_value('#l-name'))
        d=await ctx(1440,900,'light'); await d.goto(BASE); await d.wait_for_selector('#l-name'); await d.click('text=Учитель')
        await d.screenshot(path='/workspace/stand-shots/10-entry-desktop-light.png')
        await d.fill('#l-name','Тест-гость ПК'); await d.click('text=Войти в лабораторию'); await d.wait_for_selector('.card',timeout=40000)
        await d.screenshot(path='/tmp/g-cat-desk-light.png'); print('desk teacher dash', await d.locator('a[href="#/dash"]').count())
        await d.goto(BASE+'#/f/aigame/A'); await d.wait_for_selector('#ag-l'); print('aigame ok')
        print('ERR', errs[:5]); await b.close()
asyncio.run(main())
