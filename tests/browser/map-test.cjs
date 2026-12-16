const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-unsafe-swiftshader']
  });

  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 }
    });

    const errors = [];
    const scripts = new Set();

    page.on('pageerror', error => {
      errors.push(error.message);
    });

    page.on('request', request => {
      if (request.resourceType() === 'script') {
        scripts.add(request.url());
      }
    });

    await page.goto(process.env.URBANTWINAI_BASE_URL || 'http://127.0.0.1:8081');

    // The overview no longer mounts the spatial workspace.
    await page.locator('nav a[href="#city-map"]').click();
    assert.equal(new URL(page.url()).hash, '#city-map');
    assert.equal(await page.locator('nav a[aria-current="page"]').getAttribute('href'), '#city-map');
    const map = page.locator('#city-map');

    await map.locator('.leaflet-container').waitFor({
      state: 'visible',
      timeout: 30000
    });

    console.log("PASS: Initial 2D map");

    assert.equal(
      [...scripts].some(url => url.includes('CityMap3D-')),
      false
    );

    console.log("PASS: 3D component not loaded initially");

    await map.getByRole('button', {
      name: '3D Twin',
      exact: true
    }).click();

    await map.locator('.maplibregl-canvas').waitFor({
      state: 'visible',
      timeout: 30000
    });

    await page.waitForFunction(() => {
      const buttons = document.querySelectorAll(
        '#city-map button'
      );

      return [...buttons].some(button =>
        button.textContent.trim() === 'Study Area' &&
        !button.disabled
      );
    }, null, { timeout: 60000 });

    console.log("PASS: 3D map initialized");

    assert.equal(
      [...scripts].some(url => url.includes('CityMap3D-')),
      true
    );

    console.log("PASS: On-demand 3D component loading");

    for (const name of [
      'Study Area',
      'Top-down',
      'Aerial View',
      'Low-angle View'
    ]) {
      await map.getByRole('button', {
        name,
        exact: true
      }).click();

      await page.waitForTimeout(1500);

      console.log(`PASS: ${name} control`);
    }

    await map.getByRole('button', {
      name: 'Hide Buildings',
      exact: true
    }).click();

    await map.getByRole('button', {
      name: 'Show Buildings',
      exact: true
    }).click();

    console.log("PASS: Building visibility toggle");

    const height = map.getByRole('slider', { name: /^Minimum building height:/ });

    await height.fill('20');

    assert.match(
      await map.innerText(),
      /Minimum building height: 20 m/
    );

    console.log("PASS: Building height filter");

    await height.fill('0');

    const opacity = map.getByRole('slider', { name: /^Building opacity/ });
    await opacity.fill('60');
    assert.equal(await opacity.inputValue(), '60');
    assert.match(await map.innerText(), /Building opacity · 60%/);
    await map.getByRole('button', { name: 'Reset appearance', exact: true }).click();
    assert.equal(await opacity.inputValue(), '85');
    console.log('PASS: Building opacity and appearance reset');

    const lighting = map.getByRole('combobox', { name: 'Lighting', exact: true });
    await lighting.selectOption('solar');
    await map.getByLabel('Solar date', { exact: true }).fill('2026-06-21');
    const solarTime = map.getByRole('slider', { name: 'Local solar preview time (IST)', exact: true });
    await solarTime.fill('12');
    assert.match(await map.innerText(), /12:00 IST · Sun elevation [0-9.]+° · Azimuth [0-9.]+° · Above horizon/);
    const shadows = map.getByRole('checkbox', { name: 'Show approximate building shadows', exact: true });
    assert.equal(await shadows.isChecked(), false);
    await shadows.check();
    assert.match(await map.innerText(), /Illustrative flat-ground shadows/);
    await shadows.uncheck();
    assert.equal(await shadows.isChecked(), false);
    await shadows.check();
    await solarTime.fill('0');
    assert.match(await map.innerText(), /Shadows hidden below 5° solar elevation/);
    assert.match(await map.innerText(), /00:00 IST · Sun elevation -[0-9.]+° · Azimuth [0-9.]+° · Below horizon/);
    await map.getByRole('button', { name: 'Reset appearance', exact: true }).click();
    assert.equal(await lighting.inputValue(), 'day');
    assert.equal(await solarTime.count(), 0);
    await lighting.selectOption('solar');
    assert.equal(await shadows.isChecked(), false);
    await map.getByRole('button', { name: 'Reset appearance', exact: true }).click();
    console.log('PASS: Shadow toggle, nighttime notice and appearance reset');
    console.log('PASS: Solar date, daytime, nighttime and lighting reset');
    const geography = map.getByRole('checkbox', {name:'Roads, water, parks and vegetation'});
    await page.route('https://overpass-api.de/api/interpreter', route => route.fulfill({json:{elements:[{id:1,tags:{highway:'primary'},geometry:[{lat:21.14,lon:79.08},{lat:21.15,lon:79.09}]}]}}));
    const snapshotUrl = '**/data/nagpur-geography.json';
    await page.route(snapshotUrl, route => route.fulfill({json:{elements:[{id:2,tags:{highway:'primary'},geometry:[{lat:21.14,lon:79.08},{lat:21.15,lon:79.09}]}]}}));
    await geography.check();
    await map.getByText('Bundled OSM snapshot (limited coverage) · 1 geographic features loaded', {exact:true}).waitFor();
    await geography.uncheck();
    await page.unroute(snapshotUrl);
    await page.route(snapshotUrl, route => route.fulfill({status:404,body:''}));
    await geography.check();
    await map.getByText('1 geographic features loaded', {exact:true}).waitFor();
    await page.unroute(snapshotUrl);
    await geography.uncheck();
    console.log('PASS: Geographic overlay loading and toggle');

    await map.getByRole('button', {name:'Measure distance',exact:true}).click();
    const canvas = map.locator('.maplibregl-canvas');
    await canvas.click({position:{x:100,y:100}});
    await canvas.click({position:{x:150,y:150}});
    await map.getByText(/^2 points ·/).waitFor();
    await map.getByRole('button',{name:'Undo point',exact:true}).click();
    await map.getByText(/^1 points ·/).waitFor();
    await map.getByRole('button',{name:'Clear measurement',exact:true}).click();
    await map.getByText(/^0 points ·/).waitFor();
    await map.getByRole('button',{name:'Finish measurement',exact:true}).click();
    console.log('PASS: Distance measurement, undo and clear');


    await map.getByRole('button', {
      name: 'Aerial View',
      exact: true
    }).click();

    await page.waitForTimeout(2000);

    await page.screenshot({
      path: '04-city-3d.png'
    });

    for (const width of [320, 390, 600, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });

      // Wait for the viewport-triggered layout and ResizeObserver updates
      // before measuring the responsive controls.
      await page.waitForFunction(expectedWidth => {
        const tools = document.querySelector('#city-map .spatial-tools');
        const controls = tools?.querySelector('.advanced-controls');
        return window.innerWidth === expectedWidth &&
          (tools?.clientWidth ?? 0) > 0 &&
          (controls?.clientWidth ?? 0) > 0;
      }, width, { timeout: 10000 });
      await page.evaluate(() => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }));

      const spatialLayout = await map.locator('.spatial-tools').evaluate(element => {
        const overflowingElements = [...element.querySelectorAll('*')]
          .filter(node => node.scrollWidth > node.clientWidth + 1)
          .map(node => ({
            tag: node.tagName.toLowerCase(),
            className: typeof node.className === 'string' ? node.className.slice(0, 80) : '',
            width: node.clientWidth,
            scrollWidth: node.scrollWidth,
            text: node.textContent.trim().replace(/\\s+/g, ' ').slice(0, 90)
          }))
          .sort((a, b) => (b.scrollWidth - b.width) - (a.scrollWidth - a.width))
          .slice(0, 12);
        return {
          width: element.clientWidth,
          scrollWidth: element.scrollWidth,
          overflowingLabels: [...element.querySelectorAll('.advanced-controls label')]
            .filter(label => label.scrollWidth > label.clientWidth + 1)
            .map(label => label.textContent.trim().slice(0, 60)),
          overflowingElements
        };
      });

      assert.ok(
        spatialLayout.scrollWidth <= spatialLayout.width + 1,
        `Spatial controls overflow at ${width}px: ${JSON.stringify(spatialLayout)}`
      );
      assert.deepEqual(
        spatialLayout.overflowingLabels,
        [],
        `Spatial control labels overflow at ${width}px`
      );
    }

    await page.setViewportSize({ width: 1440, height: 900 });

    await map.getByRole('button', {
      name: '2D Map',
      exact: true
    }).click();

    await map.locator('.leaflet-container').waitFor({
      state: 'visible'
    });

    console.log("PASS: Return to 2D map");

    assert.equal(
      await map.locator('.maplibregl-canvas').count(),
      0
    );

    console.log("PASS: 3D canvas removed");

    console.log("JavaScript errors:", errors);

    assert.equal(errors.length, 0);

    console.log("PASS: 3D map control tests completed");

  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
