const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    headless: true
  });

  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 }
    });

    const errors = [];

    page.on('pageerror', error => {
      errors.push(error.message);
    });

    await page.goto(process.env.URBANTWINAI_BASE_URL || 'http://127.0.0.1:8081');

    await page.locator(
      'a[href="#mobility"]'
    ).first().click();

    const panel = page.locator('.predictive-traffic');

    await panel.waitFor({
      state: 'visible',
      timeout: 30000
    });

    await panel.scrollIntoViewIfNeeded();

    const select = panel.locator('select');
    const slider = panel.locator('input[type="range"]');

    await select.locator(
      'option[value="morning_rush"]'
    ).waitFor({ state: 'attached' });

    const observed = panel.locator(
      '.predictive-kpis > div'
    ).first().locator('strong');

    async function waitForecast(expected = 683) {
      await page.waitForFunction(target => {
        const value = document.querySelector(
          '.predictive-kpis > div strong'
        )?.textContent;

        return value && Number(value.trim()) === target;
      }, expected, { timeout: 30000 });
    }

    await waitForecast();
    const initialResponse = await page.request.get(new URL('/api/v1/traffic/ai/forecast?scenario=morning_rush&minute=60', page.url()).href);
    assert.equal(initialResponse.status(), 200);
    const initialData = await initialResponse.json();
    assert.equal(initialData.observed_roads, 683);
    assert.equal(initialData.predictions.length, initialData.observed_roads);
    assert.equal(Number(await observed.innerText()), initialData.observed_roads);

    console.log("PASS: Initial morning forecast");

    const responsePromise = page.waitForResponse(
      response =>
        response.url().includes(
          '/forecast?scenario=afternoon&minute=60'
        ) && response.status() === 200
    );

    await select.selectOption('afternoon');

    const response = await responsePromise;
    const data = await response.json();

    await waitForecast(data.observed_roads);

    assert.equal(data.scenario, 'afternoon');
    assert.ok(data.observed_roads > 0);
    assert.equal(data.predictions.length, data.observed_roads);
    assert.equal(
      Number(await observed.innerText()), data.observed_roads
    );

    console.log("PASS: Scenario switching");

    const minuteResponse = page.waitForResponse(
      response =>
        response.url().includes(
          '/forecast?scenario=afternoon&minute=90'
        ) && response.status() === 200
    );

    await slider.fill('90');

    const minuteData = await (
      await minuteResponse
    ).json();

    await waitForecast(minuteData.observed_roads);

    assert.equal(minuteData.minute, 90);
    assert.equal(minuteData.forecast_minute, 95);

    assert.equal(
      Number(await observed.innerText()),
      minuteData.observed_roads
    );

    console.log("PASS: Timeline update");
    console.log("PASS: Five-minute forecast horizon");

    await panel.getByRole('button', {
      name: 'Current',
      exact: true
    }).click();

    assert.equal(
      await panel.getByRole('button', {
        name: 'Current',
        exact: true
      }).evaluate(el => el.classList.contains('active')),
      true
    );

    await panel.getByRole('button', {
      name: 'AI forecast +5m',
      exact: true
    }).click();

    console.log("PASS: Forecast display toggle");

    const hotspotResponse = page.waitForResponse(
      response =>
        response.url().includes(
          '/forecast?scenario=morning_rush&minute=60'
        ) && response.status() === 200
    );

    await select.selectOption('morning_rush');
    await slider.fill('60');

    await hotspotResponse;
    await waitForecast();

    const hotspots = panel.locator(
      '.predictive-hotspot'
    );

    await hotspots.first().waitFor({
      state: 'visible',
      timeout: 30000
    });

    console.log("Hotspots:", await hotspots.count());

    await hotspots.first().click();

    await panel.locator(
      '.predictive-road-forecast'
    ).waitFor({ state: 'visible' });

    console.log("PASS: Hotspot selection");
    console.log("PASS: Road forecast inspector");

    await page.screenshot({
      path: '03-ai-interaction.png'
    });

    console.log("JavaScript errors:", errors);

    assert.equal(errors.length, 0);

    console.log("PASS: AI interaction tests completed");

  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
