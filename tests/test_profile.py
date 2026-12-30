"""Opening and saving a rider's file, with a made-up rider.   python tests/test_profile.py"""
import base64, json, sys
from playwright.sync_api import sync_playwright
from test_app import serve
M = dict(knee_extension=36, knee_flexion=101, hip_closed=55, hip_open=92, back_angle=17, shoulder_angle=88, arm_angle=84)
ROW = {'id': 1758981120000, 'name': 'clip', 'note': 'After the new saddle', 'setup': 'Saddle 80 cm', 'advice': 'Leave it', 'cadence': 85, 'metrics': M, 'foot': [40, 15, 15, 36], 'seat': None}
FILE = {'app': 'tri-fit-profile', 'version': 1, 'name': 'Test Rider <b>', 'facts': [['Cranks', '160 mm']], 'next': 'Film again.', 'prefs': {'bike': 'tt', 'crank': 160, 'evil': 1}, 'frontPrefs': {'kg': 71},
        'history': [ROW, {**ROW}, {'id': 6, 'metrics': M}, {'id': 5, 'metrics': {'knee_extension': 'x'}}, None], 'front': [{'id': 9}]}
def main():
    fails = 0; base = serve(); res = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True); cx = b.new_context(viewport={'width': 1200, 'height': 850}, accept_downloads=True); pg = cx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('**/my-fits.json', lambda r: r.fulfill(json=[{**ROW, 'id': 7, 'note': 'Owner of this computer'}])); pg.goto(base); pg.wait_for_selector('#mineBox:not([hidden])')
        put = lambda o: pg.set_input_files('#proFile', {'name': 'p.json', 'mimeType': 'application/json', 'buffer': (o if isinstance(o, str) else json.dumps(o)).encode()})
        for bad in ('{nope', '{}', 'null'):
            pg.evaluate("document.querySelector('#proSay').textContent=''"); put(bad); pg.wait_for_selector('#proSay:not(:empty)'); res.append([f'wrong file is refused: {bad}', 'not a Tri Fit' in pg.inner_text('#proSay'), ''])
        put(FILE); pg.wait_for_selector('#who:not([hidden])'); t = pg.inner_text('main')
        res.append(['name, facts, setup and advice are shown', all(s in t for s in ('Test Rider <b>', '160 mm', 'Film again.', 'Saddle 80 cm', 'Leave it')), t.replace('\n', ' | ')])
        res.append(['bad and double rows are dropped', pg.locator('#hist li').count() == 2 and 'undefined' not in t and pg.evaluate("JSON.parse(localStorage['trifit.front']).length") == 0, ''])
        res.append(['settings are filled in, unknown ones dropped', pg.input_value('#crank') == '160' and 'evil' not in pg.evaluate("localStorage['trifit.prefs']"), '']); pg.wait_for_timeout(200)
        res.append(['the computer owner\'s own fits stay out of it', not pg.is_visible('#mineBox'), ''])
        pg.click('#example'); pg.wait_for_selector('#table tbody tr'); names = pg.inner_text('#against'); pg.select_option('#against', str(ROW['id'])); t = pg.inner_text('#table') + pg.inner_text('#extra')
        res.append(['a new clip compares with the opened sessions', 'since then' in t and 'After the new saddle' in names and 'Owner' not in names, names])
        pg.goto(base + 'front.html'); res.append(['weight is filled in on the front view', pg.input_value('#kg') == '71', '']); pg.goto(base)
        with pg.expect_download() as d: pg.click('#savePro')
        back = json.load(open(d.value.path())); res.append(['saving gives the same profile back', back['name'] == FILE['name'] and back['facts'] == FILE['facts'] and back['history'][0]['metrics'] == M and back['frontPrefs']['kg'] == 71, d.value.suggested_filename])
        put({**FILE, 'name': 'Second'}); pg.wait_for_selector('#proSay button'); res.append(['nothing is replaced without a second click', 'Test Rider' in pg.inner_text('#whoName') and '2 saved sessions.' in pg.inner_text('#proSay'), pg.inner_text('#proSay')])
        pg.click('#proSay button'); pg.wait_for_selector('#whoName:text-is("Second")'); res.append(['then it is', True, ''])
        pg.click('#editPro'); pg.locator('.fact').first.locator('input').nth(1).fill('165 mm'); pg.click('#addRow'); pg.locator('.fact').last.locator('input').first.fill('Saddle'); pg.locator('.fact').last.locator('input').nth(1).fill('81 cm'); pg.click('#addRow'); pg.fill('#proNext', 'Rest.'); pg.click('#proForm .main'); t = pg.inner_text('main')
        res.append(['details can be edited and added, empty lines go', all(s in t for s in ('165 mm', 'Saddle', '81 cm', 'Rest.')) and pg.locator('#facts dt').count() == 2 and pg.locator('#hist li').count() == 2, t.replace('\n', ' | ')]); pg.reload(); res.append(['edits survive a reload', '81 cm' in pg.inner_text('#who'), ''])
        pg.click('#editPro'); pg.fill('#proName', 'X'); pg.click('#proCancel'); res.append(['cancel keeps the old one', pg.inner_text('#whoName') == 'Second', ''])
        c2 = b.new_context(); p2 = c2.new_page(); p2.goto(base); p2.click('#newPro'); p2.fill('#proName', 'New'); p2.locator('.fact').first.locator('input').nth(1).fill('My bike'); p2.click('#proForm .main'); res.append(['a profile can be made from scratch', p2.inner_text('#facts').split() == ['Bike', 'My', 'bike'] and not p2.is_visible('#newPro'), '']); c2.close()
        pg.reload(); hero = lambda: pg.evaluate("document.querySelector('#hero').toDataURL().length"); t = pg.inner_text('#start')
        res.append(['the start page greets by first name and names the last session', 'Welcome back, Second' in t and 'After the new saddle' in t and 'You on 27 September 2025' in t, t.split('\n')[0]])
        res.append(['the rider is in the header, on both pages', pg.inner_text('#me') == 'Second' and pg.locator('#me svg').count() == 1, ''])
        pg.click('#older'); res.append(['stepping back through the sessions', pg.is_disabled('#older') and pg.is_enabled('#newer'), pg.inner_text('#then b')]); pg.click('#newer')
        pg.click('#editPro'); pg.locator('[name=look-kit][value="#1f8a4c"]').check(); pg.locator('[name=look-lid][value="#f5c518"]').check(); pg.select_option('#lidShape', 'tt'); pg.click('#proForm .main')
        pic = pg.inner_html('#me'); res.append(['chosen colours are on the avatar and stay', '#1f8a4c' in pic and '#f5c518' in pic, '']); pg.reload(); res.append(['and after a reload', pg.inner_html('#me') == pic, ''])
        green = pg.evaluate("()=>{const c=document.querySelector('#hero'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)n+=d[i]===31&&d[i+1]===138&&d[i+2]===76;return n}"); res.append(['the big rider wears them too', green > 5000, green])
        png = pg.evaluate("()=>{const c=document.createElement('canvas');c.width=900;c.height=1400;const x=c.getContext('2d');x.fillStyle='#48c';x.fillRect(0,0,900,1400);return c.toDataURL('image/png').split(',')[1]}")
        pg.click('#editPro'); pg.set_input_files('#photo', {'name': 'x.png', 'mimeType': 'image/png', 'buffer': b'nope'}); pg.wait_for_selector('#photoSay:has-text("open that picture")')
        pg.set_input_files('#photo', {'name': 'x.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(png)}); pg.wait_for_selector('#lookFace img'); pg.click('#proForm .main'); res.append(['a photo can be the avatar, a broken one is refused', pg.locator('#me img').count() == 1, ''])
        with pg.expect_download() as d: pg.click('#savePro')
        back = json.load(open(d.value.path())); kept = pg.evaluate("j=>{const p=Fit.readProfile(j).profile;return [p.look.kit,p.look.shape,p.photo===j.photo,Fit.readProfile({...j,photo:'data:image/svg+xml;base64,AAAA',look:{kit:'red;x',shape:'z',lid:7}}).profile]}", back)
        res.append(['the file carries avatar and photo, odd values are dropped', kept[:3] == ['#1f8a4c', 'tt', True] and not kept[3].get('photo') and kept[3]['look'] == {}, kept[:3]])
        pg.goto(base + 'front.html'); res.append(['front view: same avatar', pg.locator('#me img').count() == 1 and pg.inner_text('#me') == 'Second', '']); pg.click('#me'); pg.wait_for_selector('#who:not([hidden])'); res.append(['a click on it opens the profile', pg.locator('#who').evaluate("e=>e.getBoundingClientRect().top<innerHeight"), ''])
        pg.click('#editPro'); pg.click('#noPhoto'); pg.click('#proForm .main'); res.append(['the photo can be removed', pg.locator('#me img').count() == 0, ''])
        fit = pg.evaluate("""()=>{let w=0;for(const back of [15,24,35])for(const ke of [28,36,44])for(const hc of [50,57]){const m={knee_extension:ke,knee_flexion:111,hip_closed:hc,hip_open:hc+38,back_angle:back,shoulder_angle:85,arm_angle:95},r=Fit.analyse(Fit.synth({...Fit.figure(m),noise:0,rpm:60,seconds:5}).track);for(const n of Fit.NAMES)w=Math.max(w,Math.abs(r.metrics[n].value-m[n]))}return w}""")
        res.append(['the drawn rider has the saved angles, within 8 degrees', fit < 8, round(fit, 1)])
        c3 = b.new_context(); p3 = c3.new_page(); p3.route('**/my-profile.json', lambda r: r.fulfill(json=FILE)); p3.goto(base); p3.wait_for_selector('#me:not([hidden])'); res.append(['on the owner\'s computer an empty app opens the profile by itself', 'Welcome back, Test' in p3.inner_text('#hello') and p3.locator('#hist li').count() == 2, '']); c3.close()
        pg.click('#editPro'); pg.set_viewport_size({'width': 390, 'height': 850}); pg.wait_for_timeout(100); res.append(['no sideways scroll at 390', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), ''])
        pg.locator('#history').screenshot(path=sys.argv[1]) if len(sys.argv) > 1 else None; res.append(['no page errors', not errs, errs]); b.close()
    for n, ok, x in res: fails += not ok; print('ok  ' if ok else 'FAIL', n, x)
    print(len(res) - fails, 'ok', fails, 'fail'); sys.exit(bool(fails))
if __name__ == '__main__': main()
