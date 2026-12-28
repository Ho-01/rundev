// Windows debug/WebView2 integration test; restores display preferences in finally.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
    const b = await chromium.connectOverCDP('http://127.0.0.1:9222');
    let p;
    for (let attempt = 0; attempt < 30 && !p; attempt++) {
        for (const page of b.contexts()[0].pages()) {
            if (await page.evaluate(() => window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label).catch(() => null) === 'main')
                p = page;
        }
        if (!p)
            await new Promise(r => setTimeout(r, 250));
    }
    if (!p)
        throw Error('main page unavailable');
    p.setDefaultTimeout(12000);
    const run = (name, args = {}) => p.evaluate(async ({ name, args }) => (await import('/node_modules/.vite/deps/@tauri-apps_api_core.js')).invoke(name, args), { name, args });
    await run('set_tray_test_mode', { enabled: true });
    await p.waitForSelector('.popover-shell');
    const saved = await p.evaluate(async () => ({ panels: await (await import('/src/services/trayPanels.ts')).getTrayPanels(), widgets: await (await import('/src/services/trayWidgets.ts')).getTrayWidgets() }));
    fs.mkdirSync('tmp', { recursive: true });
    fs.writeFileSync('tmp/desktop-interactions-preferences-backup.json', JSON.stringify(saved));
    const geometry = () => p.evaluate(async () => { const w = (await import('/node_modules/.vite/deps/@tauri-apps_api_window.js')).getCurrentWindow(); return { position: await w.innerPosition(), size: await w.innerSize(), visible: await w.isVisible(), x: document.querySelector('.popover-main').getBoundingClientRect().x, height: document.querySelector('.popover-shell').getBoundingClientRect().height }; });
    const check = async (selector) => p.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(), root = document.querySelector('.popover-shell').getBoundingClientRect(), main = document.querySelector('.popover-main').getBoundingClientRect(); return { left: r.left, right: r.right, mainLeft: main.left, mainRight: main.right, top: r.top, bottom: r.bottom, rootTop: root.top, rootBottom: root.bottom, height: r.height, scroll: el.scrollHeight, client: el.clientHeight }; });
    const results = [];
    let character;
    try {
        for (const panels of (process.argv.includes('--flight-only') ? [] : [{ left: false, right: false }, { left: true, right: false }, { left: false, right: true }, { left: true, right: true }, { left: false, right: false, drawer: true }])) {
            await p.evaluate(async ({ panels, saved }) => { await (await import('/src/services/trayPanels.ts')).setTrayPanels({ left: panels.left, right: panels.right, summaryPinned: false }); await (await import('/src/services/trayWidgets.ts')).setTrayWidgets({ widgets: saved.widgets.widgets.map(w => ({ ...w, enabled: w.id === 'growth' })) }); }, { panels, saved });
            await p.reload();
            await run('set_tray_test_mode', { enabled: true });
            await p.evaluate(() => { Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true }); window.dispatchEvent(new Event('focus')); });
            await p.waitForSelector('.popover-shell');
            await p.waitForTimeout(650);
            if (panels.drawer) {
                await p.getByRole('button', { name: '위젯 서랍', exact: true }).click();
                await p.waitForTimeout(650);
            }
            const before = await geometry();
            assert.equal(before.visible, true);
            await p.evaluate(() => {
                window.__menuHeights = [];
                const until = performance.now() + 350;
                const sample = () => {
                    window.__menuHeights.push(document.querySelector('.popover-shell').getBoundingClientRect().height);
                    if (performance.now() < until) requestAnimationFrame(sample);
                };
                requestAnimationFrame(sample);
            });
            await p.getByRole('button', { name: '앱 메뉴', exact: true }).click();
            await p.waitForTimeout(400);
            const menu = await check('[role=menu]');
            const motion = await p.evaluate(() => ({ heights: window.__menuHeights, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }));
            const expanded = (await geometry()).height;
            if (!motion.reduced && expanded > before.height + 2) {
                assert.ok(motion.heights.some(h => h > before.height + 1 && h < expanded - 1), 'menu height must animate');
                assert.ok(expanded < 480, 'a short menu must not force maximum tray height');
            }
            assert.ok(menu.top >= menu.rootTop - 1 && menu.bottom <= menu.rootBottom + 1, JSON.stringify(menu));
            assert.ok(menu.left >= menu.mainLeft - 1 && menu.right <= menu.mainRight + 1, JSON.stringify(menu));
            await p.getByRole('menuitem', { name: '개발자 컬렉션', exact: true }).click();
            await p.getByRole('dialog', { name: '개발자 컬렉션', exact: true }).waitFor();
            await p.waitForTimeout(250);
            const collection = await check('[role=dialog][aria-modal=true]');
            assert.ok(collection.top >= collection.rootTop - 1 && collection.bottom <= collection.rootBottom + 1, JSON.stringify(collection));
            assert.ok(collection.left >= collection.mainLeft - 1 && collection.right <= collection.mainRight + 1, JSON.stringify(collection));
            await p.getByRole('button', { name: '캐릭터 컬렉션 닫기', exact: true }).click();
            await p.waitForTimeout(500);
            await p.getByRole('button', { name: /특성 열기/ }).click();
            await p.getByRole('dialog', { name: '개발자 특성', exact: true }).waitFor();
            await p.waitForTimeout(250);
            const traits = await check('[role=dialog][aria-modal=true]');
            assert.ok(traits.top >= traits.rootTop - 1 && traits.bottom <= traits.rootBottom + 1, JSON.stringify(traits));
            assert.ok(traits.left >= traits.mainLeft - 1 && traits.right <= traits.mainRight + 1, JSON.stringify(traits));
            await p.getByRole('button', { name: '특성 닫기', exact: true }).click();
            await p.waitForTimeout(650);
            const after = await geometry();
            assert.deepEqual(after, before);
            assert.equal(await p.locator('.header-actions .widget-drawer-entry').count(), 1);
            assert.equal(await p.locator('.tray-widget-footer').count(), 0);
            results.push({ panels, homeHeight: before.height, menuHeight: menu.height, collectionHeight: collection.height, traitsHeight: traits.height });
        }
        character = await p.evaluate(async () => { const s = await import('/src/services/characterWindow.ts'); const state = await s.getCharacterWindowState(); await s.setCharacterWindowVisible(true); return state; });
        await p.evaluate(async () => { window.__throws = []; window.__unthrow = await (await import('/src/services/characterWindow.ts')).subscribeCharacterThrow(s => window.__throws.push(s)); });
        await p.waitForTimeout(700);
        await run('end_character_file_drop');
        // Exercise the real WebView compositor with display-only charge events;
        // raw pointer input and the authoritative charge math are tested in Rust.
        let characterPage;
        for (const page of b.contexts()[0].pages()) {
            if (await page.evaluate(() => window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label).catch(() => null) === 'character') characterPage = page;
        }
        assert.ok(characterPage, 'character WebView must exist');
        const nativeCharacterSize = () => characterPage.evaluate(async () => {
            const window = (await import('/node_modules/@tauri-apps/api/window.js')).getCurrentWindow();
            const size = await window.outerSize();
            const dpi = await window.scaleFactor();
            return { width:size.width/dpi, height:size.height/dpi };
        });
        const configuredCharacterSize = await nativeCharacterSize();
        const displayCharge = rate => p.evaluate(async spinRate => {
            await (await import('/node_modules/@tauri-apps/api/event.js')).emit('character-window-throw-changed', { flying:false, charging:true, spinRate, impacts:0 });
        }, rate);
        await displayCharge(-1.2);
        const reducedSpin = await characterPage.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
        if (!reducedSpin) {
            await characterPage.waitForFunction(() => document.querySelector('img')?.getAnimations().some(a => a.id === 'rundev-character-spin'));
            await characterPage.evaluate(() => { window.__chargingAnimation = document.querySelector('img').getAnimations().find(a => a.id === 'rundev-character-spin'); });
        }
        await displayCharge(-4.8);
        const chargedSize = await nativeCharacterSize();
        assert.ok(Math.abs(chargedSize.width-configuredCharacterSize.width)<1 && Math.abs(chargedSize.height-configuredCharacterSize.height)<1, "charging must preserve configured logical dimensions");
        if (!reducedSpin) await characterPage.waitForFunction(() => window.__chargingAnimation.playbackRate < -4.5);
        if (!reducedSpin) {
            const heldTime = await characterPage.evaluate(() => window.__chargingAnimation.currentTime);
            await characterPage.waitForFunction(t => window.__chargingAnimation.playState === 'running' && window.__chargingAnimation.currentTime < t - 20, heldTime);
        }
        await p.evaluate(() => { window.__throws = []; });
        await run('preview_character_throw', { vx: 650, vy: -2100, curve: -1.2, spinRate: -4.8 });
        if (!reducedSpin) {
            await characterPage.waitForSelector('.character-flying');
            const continuity = await characterPage.evaluate(() => ({ same:document.querySelector('img').getAnimations().includes(window.__chargingAnimation), saved:{state:window.__chargingAnimation.playState,time:window.__chargingAnimation.currentTime,rate:window.__chargingAnimation.playbackRate}, current:document.querySelector('img').getAnimations().map(a=>({id:a.id,state:a.playState,time:a.currentTime,rate:a.playbackRate})), root:document.querySelector('.character-window').className }));
            assert.equal(continuity.same, true, 'charge/flight continuity: '+JSON.stringify(continuity));
        }
        const flightSize = await nativeCharacterSize();
        assert.ok(Math.abs(flightSize.width-configuredCharacterSize.width)<1 && Math.abs(flightSize.height-configuredCharacterSize.height)<1, 'flight must preserve configured logical dimensions');
        await p.waitForTimeout(200);
        const fs = await run('get_character_throw_state');
        if (!fs.flying)
            console.log(JSON.stringify({ overlays: results, flight: fs, events: await p.evaluate(() => window.__throws) }));
        assert.equal(fs.flying, true);
        await p.waitForFunction(() => window.__throws.some(s => !s.flying), {}, { timeout: 8000 });
        const flight = await p.evaluate(() => window.__throws);
        assert.ok(flight.some(s => s.impacts > 0), 'must bounce');
        assert.ok(flight.some(s => s.flying));
        assert.equal(flight.at(-1).flying, false);
        await run('preview_character_throw', { vx: -2000, vy: -700 });
        await run('begin_character_file_drop');
        assert.equal((await run('get_character_throw_state')).flying, false);
        await run('end_character_file_drop');
        const end = await p.evaluate(async () => await (await import('/src/services/characterWindow.ts')).getCharacterWindowState());
        assert.equal(end.roaming, character.roaming);
        assert.equal(end.followPointer, character.followPointer);
        console.log(JSON.stringify({ overlays: results, flightEvents: flight.length, bounces: Math.max(...flight.map(s => s.impacts)), canceledByFileDrop: true }));
    }
    finally {
        if (character)
            await p.evaluate(async (state) => { window.__unthrow?.(); await (await import('/src/services/characterWindow.ts')).setCharacterWindowVisible(state.visible); }, character).catch(() => { });
        await p.evaluate(async (s) => { await (await import('/src/services/trayPanels.ts')).setTrayPanels(s.panels); await (await import('/src/services/trayWidgets.ts')).setTrayWidgets(s.widgets); }, saved);
        await run('set_tray_test_mode', { enabled: false });
        await p.reload().catch(() => { });
        await b.close();
    }
})().catch(e => { console.error(e); process.exit(1); });
