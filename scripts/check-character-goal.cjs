// Optional Windows debug/WebView2 regression; no physical cursor injection.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
    const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
    const context = browser.contexts()[0];
    let main;
    for (let retry = 0; retry < 40 && !main; retry++) {
        for (const page of context.pages()) {
            if (await page.evaluate(() => window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label).catch(() => null) === 'main') main = page;
        }
        if (!main) await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(main, 'main WebView must be open');
    await main.waitForSelector('.popover-shell');
    const invoke = (command, args = {}) => main.evaluate(async ({ command, args }) => (await import('/node_modules/.vite/deps/@tauri-apps_api_core.js')).invoke(command, args), { command, args });
    const waitForGoalExpiry=async()=>{
        for(let attempt=0;attempt<60&&(await invoke('get_character_goal')).visible;attempt++) await main.waitForTimeout(50);
        assert.equal((await invoke('get_character_goal')).visible,false);
    };
    let saved;
    try {
        await invoke('set_tray_test_mode', { enabled: true });
        saved = await invoke('get_state');
        if (saved.followPointer) await invoke('set_pointer_following', { follow: false });
        if (saved.roaming) await invoke('toggle_roaming');
        await invoke('set_visible', { visible: true });
        await invoke('preview_character_goal', { vx: 0, vy: 0 });
        let goal;
        for (let retry = 0; retry < 40 && !goal; retry++) {
            for (const page of context.pages()) if (await page.evaluate(() => window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label).catch(() => null) === 'character-goal') goal = page;
            if (!goal) await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(goal, 'goal WebView must be created on demand');
        await goal.waitForSelector('.goal-net');
        assert.equal(await goal.locator('.popover-shell').count(), 0);
        for (let attempt = 0; attempt < 8; attempt++) await invoke('preview_character_goal', { vx: 0, vy: 0 });
        await main.waitForTimeout(300);
        assert.equal(await goal.locator('.goal-net').count(), 1, 'rapid rerolls must retain one live goal view');
        const result = [];
        for (let attempt = 0; attempt < 3; attempt++) {
            await invoke('preview_character_goal', { vx: 0, vy: 0 });
            await main.waitForTimeout(200);
            const frame = await main.evaluate(async () => {
                const api = await import('/node_modules/.vite/deps/@tauri-apps_api_window.js');
                const w = new api.Window('character-goal');
                const position = await w.outerPosition(), size = await w.outerSize();
                const monitors = await api.availableMonitors();
                return { position, size, focused: await w.isFocused(), insideMonitor: monitors.some(m => { const r = m.workArea; return position.x >= r.position.x && position.y >= r.position.y && position.x + size.width <= r.position.x + r.size.width + 1 && position.y + size.height <= r.position.y + r.size.height + 1; }) };
            });
            assert.equal(frame.focused, false);
            assert.equal(frame.insideMonitor, true);
            result.push(frame);
        }
        assert.notDeepEqual(result[0].position, result[1].position, 'new presses must reroll position');
        const positive = await invoke('preview_character_goal', { vx: 1800, vy: 500 });
        assert.ok(positive.impact.pushX > 0 && positive.impact.pushY > 0);
        await main.waitForTimeout(120);
        await goal.screenshot({ path: 'tmp/native-goal.png', omitBackground: true });
        await waitForGoalExpiry();
        const negative = await invoke('preview_character_goal', { vx: -1800, vy: -500 });
        assert.ok(negative.impact.pushX < 0 && negative.impact.pushY < 0);
        await waitForGoalExpiry();
        // Aim an actual debug throw at the current native goal. The existing
        // throw preview restores the character's original position on finish.
        let aim;
        for (let attempt = 0; attempt < 50; attempt++) {
            await invoke('preview_character_goal', { vx: 0, vy: 0 });
            await main.waitForTimeout(100);
            aim = await main.evaluate(async () => {
                const api = await import('/node_modules/.vite/deps/@tauri-apps_api_window.js');
                const pet = new api.Window('character'), target = new api.Window('character-goal');
                const p = await pet.outerPosition(), s = await pet.outerSize(), dpi = await pet.scaleFactor();
                const g = await target.outerPosition(), gs = await target.outerSize();
                const cursor = await api.cursorPosition(), monitor = await api.monitorFromPoint(cursor.x,cursor.y), r = monitor.workArea;
                const x = Math.min(r.position.x + r.size.width - s.width - 2*dpi,Math.max(r.position.x+2*dpi,p.x)) + s.width/2;
                const y = Math.min(r.position.y + r.size.height - s.height - 2*dpi,Math.max(r.position.y+2*dpi,p.y)) + s.height/2;
                const dx = g.x+gs.width/2-x, dy = g.y+gs.height/2-y, distance = Math.hypot(dx,dy);
                return { distance: distance/dpi, vx:dx/distance*2200, vy:dy/distance*2200 };
            });
            if (aim.distance > 120 && aim.distance < 1300) break;
        }
        assert.ok(aim.distance > 120 && aim.distance < 1300, 'a reachable native goal is required');
        await invoke('preview_character_throw', { vx: aim.vx, vy: aim.vy });
        let received;
        for (let attempt = 0; attempt < 60; attempt++) {
            received = await invoke('get_character_goal');
            if (received.impact) break;
            await main.waitForTimeout(50);
        }
        assert.ok(received.impact, 'actual moving character must be received by the net');
        const trajectory=[];
        for (let attempt=0;attempt<60&&(await invoke('get_character_throw_state')).flying;attempt++) {
            trajectory.push(await main.evaluate(async()=>{
                const api=await import('/node_modules/.vite/deps/@tauri-apps_api_window.js');
                const pet=new api.Window('character'),goal=new api.Window('character-goal');
                const p=await pet.outerPosition(),s=await pet.outerSize(),g=await goal.outerPosition(),gs=await goal.outerSize();
                return {y:p.y,floor:g.y+gs.height*148/190-s.height*.85};
            }));
            await main.waitForTimeout(20);
        }
        assert.equal((await invoke('get_character_throw_state')).flying, false);
        assert.ok(trajectory.some(p=>Math.abs(p.y-p.floor)<3), `received character must drop to the goal floor instead of sticking to the impact point: ${JSON.stringify(trajectory.map(p=>Math.round((p.y-p.floor)*10)/10))}`);
        console.log(JSON.stringify({ placementsChecked: result.length, rapidRerolls: 8, insideMonitor: true, focusPreserved: true, incomingDirections: 2, expiresAfterNetSettles: true, movingCharacterCaught:true, fallsToFloor:true }));
    }
    finally {
        if (saved) {
            const current=await invoke('get_state').catch(()=>null);
            if (current && current.roaming !== saved.roaming) await invoke('toggle_roaming').catch(()=>{});
            if (current && current.followPointer !== saved.followPointer) await invoke('set_pointer_following', {follow:saved.followPointer}).catch(()=>{});
            await invoke('set_visible', { visible: saved.visible }).catch(() => {});
        }
        await invoke('set_tray_test_mode', { enabled: false }).catch(() => {});
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
