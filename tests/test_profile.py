"""Opening and saving a rider's file, with a made-up rider.   python tests/test_profile.py"""
import json, sys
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
            pg.evaluate("document.querySelector('#proSay').textContent=''"); put(bad); pg.wait_for_function("document.querySelector('#proSay').textContent"); res.append([f'wrong file is refused: {bad}', 'not a Tri Fit' in pg.inner_text('#proSay'), ''])
        put(FILE); pg.wait_for_selector('#who:not([hidden])'); t = pg.inner_text('#history')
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
        pg.click('#proSay button'); pg.wait_for_function("document.querySelector('#whoName').textContent==='Second'"); res.append(['then it is', True, ''])
        pg.click('#editPro'); pg.locator('.fact').first.locator('input').nth(1).fill('165 mm'); pg.click('#addRow'); pg.locator('.fact').last.locator('input').first.fill('Saddle'); pg.locator('.fact').last.locator('input').nth(1).fill('81 cm'); pg.click('#addRow'); pg.fill('#proNext', 'Rest.'); pg.click('#proForm .main'); t = pg.inner_text('#who')
        res.append(['details can be edited and added, empty lines go', all(s in t for s in ('165 mm', 'Saddle', '81 cm', 'Rest.')) and pg.locator('#facts dt').count() == 2 and pg.locator('#hist li').count() == 2, t.replace('\n', ' | ')]); pg.reload(); res.append(['edits survive a reload', '81 cm' in pg.inner_text('#who'), ''])
        pg.click('#editPro'); pg.fill('#proName', 'X'); pg.click('#proCancel'); res.append(['cancel keeps the old one', pg.inner_text('#whoName') == 'Second', ''])
        c2 = b.new_context(); p2 = c2.new_page(); p2.goto(base); p2.click('#newPro'); p2.fill('#proName', 'New'); p2.locator('.fact').first.locator('input').nth(1).fill('My bike'); p2.click('#proForm .main'); res.append(['a profile can be made from scratch', p2.inner_text('#facts').split() == ['Bike', 'My', 'bike'] and not p2.is_visible('#newPro'), '']); c2.close()
        pg.click('#editPro'); pg.set_viewport_size({'width': 390, 'height': 850}); pg.wait_for_timeout(100); res.append(['no sideways scroll at 390', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), ''])
        pg.locator('#history').screenshot(path=sys.argv[1]) if len(sys.argv) > 1 else None; res.append(['no page errors', not errs, errs]); b.close()
    for n, ok, x in res: fails += not ok; print('ok  ' if ok else 'FAIL', n, x)
    print(len(res) - fails, 'ok', fails, 'fail'); sys.exit(bool(fails))
if __name__ == '__main__': main()
