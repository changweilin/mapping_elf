import { test, expect } from '@playwright/test';

async function boot(page) {
  await page.goto('/');
  await page.locator('#loading-screen.hidden').waitFor({ state: 'attached' });
  await page.locator('.leaflet-container').waitFor();
}

test.describe('環狀功能選單 (Radial Features Menu)', () => {
  test('功能按鍵整合 6 大功能區並能展開/收回環狀選單', async ({ page }) => {
    await boot(page);

    const btnFeatures = page.locator('#btn-features-menu');
    const overlay = page.locator('#radial-menu-overlay');
    const btnCenter = page.locator('#btn-radial-center');

    // 1. 功能按鍵存在且初始狀態為未展開
    await expect(btnFeatures).toBeVisible();
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');
    await expect(overlay).not.toHaveClass(/open/);

    // 2. 點擊功能按鍵後在畫面中間環狀排列展開
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'true');
    await expect(btnCenter).toBeVisible();

    // 6 個功能按鈕皆存在於環狀選單中
    const measureBtn = page.locator('#btn-measure-tool');
    const shapeBtn = page.locator('#btn-shape-tool');
    const starBtn = page.locator('#btn-star-tool');
    const weatherBtn = page.locator('#btn-weather-tool');
    const catchmentBtn = page.locator('#btn-catchment-tool');
    const view3dBtn = page.locator('#btn-view-3d');

    await expect(measureBtn).toBeVisible();
    await expect(shapeBtn).toBeVisible();
    await expect(starBtn).toBeVisible();
    await expect(weatherBtn).toBeVisible();
    await expect(catchmentBtn).toBeVisible();
    await expect(view3dBtn).toBeVisible();

    // 驗證叉叉鍵剛好在地圖畫面的最中間
    const mapBox = await page.locator('#map').boundingBox();
    const centerBox = await btnCenter.boundingBox();
    const mapCenter = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + mapBox.height / 2 };
    const btnCenterPoint = { x: centerBox.x + centerBox.width / 2, y: centerBox.y + centerBox.height / 2 };
    expect(Math.abs(btnCenterPoint.x - mapCenter.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(btnCenterPoint.y - mapCenter.y)).toBeLessThanOrEqual(2);

    // 等待展開動畫（0.38s + delay）完成定點
    await page.waitForTimeout(450);

    // 驗證 6 個功能鍵以叉叉鍵為圓心，半徑一致
    for (const btn of [measureBtn, shapeBtn, starBtn, weatherBtn, catchmentBtn, view3dBtn]) {
      const box = await btn.boundingBox();
      const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const dist = Math.hypot(pt.x - btnCenterPoint.x, pt.y - btnCenterPoint.y);
      expect(Math.abs(dist - 125)).toBeLessThanOrEqual(3);
    }

    // 3. 再點擊一次功能按鍵，收回環狀排列
    await btnFeatures.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');

    // 4. 點擊展開後，點擊環狀中間收回環狀排列
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await btnCenter.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-expanded', 'false');

    // 5. 點擊展開後，點擊背景遮罩亦可收回
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await page.locator('#radial-menu-backdrop').click({ position: { x: 200, y: 200 } });
    await expect(overlay).not.toHaveClass(/open/);

    // 6. 點擊展開後，按 Escape 鍵收回
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(overlay).not.toHaveClass(/open/);

    // 7. 點擊其中一個功能 (如量測工具)，開啟該功能面板並自動收回環狀選單
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    await measureBtn.click();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(page.locator('#measure-panel')).toBeVisible();
    await expect(btnFeatures).toHaveAttribute('aria-pressed', 'true');

    // 8. 展開的單一功能頁面水平於地圖置中、垂直於工具列以下整面置中（可覆蓋下方高度圖）
    const mapBoxCurrent = await page.locator('#map').boundingBox();
    const toolbarBox = await page.locator('#toolbar').boundingBox();
    const viewport = page.viewportSize();
    const panelBox = await page.locator('#measure-panel').boundingBox();
    const expectedCenterX = mapBoxCurrent.x + mapBoxCurrent.width / 2;
    const toolbarBottom = toolbarBox.y + toolbarBox.height;
    const expectedCenterY = toolbarBottom + (viewport.height - toolbarBottom) / 2;
    const panelCenter = { x: panelBox.x + panelBox.width / 2, y: panelBox.y + panelBox.height / 2 };
    expect(Math.abs(panelCenter.x - expectedCenterX)).toBeLessThanOrEqual(2);
    expect(Math.abs(panelCenter.y - expectedCenterY)).toBeLessThanOrEqual(2);

    // 展開單一功能頁面時，再點一次功能選單會收回展開的功能頁面
    await btnFeatures.click();
    await expect(page.locator('#measure-panel')).toBeHidden();
    await expect(overlay).not.toHaveClass(/open/);
    await expect(btnFeatures).toHaveAttribute('aria-pressed', 'false');

    // 9. 環狀選單的 6 個功能鍵各自對應一個專屬顏色
    await btnFeatures.click();
    await expect(overlay).toHaveClass(/open/);
    const colors = await Promise.all([
      measureBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      shapeBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      starBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      weatherBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      catchmentBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
      view3dBtn.evaluate((el) => getComputedStyle(el).getPropertyValue('--radial-item-color').trim()),
    ]);
    // 每個按鍵都有定義顏色且彼此獨立互不相同
    expect(colors.every(c => !!c)).toBe(true);
    const uniqueColors = new Set(colors);
    expect(uniqueColors.size).toBe(6);

    // 收回環狀選單
    await btnCenter.click();
    await expect(overlay).not.toHaveClass(/open/);
  });

  test('手機視窗下叉叉鍵依然在地圖最中間且各功能鍵以其為圓心', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);

    const btnFeatures = page.locator('#btn-features-menu');
    const btnCenter = page.locator('#btn-radial-center');

    await btnFeatures.click();
    await page.waitForTimeout(450);

    const mapBox = await page.locator('#map').boundingBox();
    const centerBox = await btnCenter.boundingBox();
    const mapCenter = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + mapBox.height / 2 };
    const btnCenterPoint = { x: centerBox.x + centerBox.width / 2, y: centerBox.y + centerBox.height / 2 };

    expect(Math.abs(btnCenterPoint.x - mapCenter.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(btnCenterPoint.y - mapCenter.y)).toBeLessThanOrEqual(2);

    for (const id of ['#btn-measure-tool', '#btn-shape-tool', '#btn-star-tool', '#btn-weather-tool', '#btn-catchment-tool', '#btn-view-3d']) {
      const box = await page.locator(id).boundingBox();
      const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const dist = Math.hypot(pt.x - btnCenterPoint.x, pt.y - btnCenterPoint.y);
      expect(Math.abs(dist - 108)).toBeLessThanOrEqual(3);
    }
  });

  test('3D 地形成為功能選單的一項，地圖上不再有獨立的 2D/3D 切換', async ({ page }) => {
    await boot(page);

    // 舊的浮動 2D/3D 膠囊已移除
    await expect(page.locator('#view-mode-toggle')).toHaveCount(0);
    await expect(page.locator('.view-mode-toggle')).toHaveCount(0);

    // 功能鍵圖示的圓點數跟環狀選單的項目數一致
    await expect(page.locator('#btn-features-menu svg circle[r="1.9"]')).toHaveCount(6);

    await page.locator('#btn-features-menu').click();
    await expect(page.locator('#radial-menu-overlay')).toHaveClass(/open/);

    // 無航點或單一航點亦可建立 3D 地形，預設可直接點擊
    const btn3d = page.locator('#btn-view-3d');
    await expect(btn3d).toBeVisible();
    await expect(btn3d).toBeEnabled();
    await expect(btn3d).toHaveAttribute('aria-disabled', 'false');
    await expect(btn3d.locator('.radial-btn-label')).toBeVisible();
  });

  test('各功能頁面上方標題列貼齊頂部且不遮住下方操作區塊', async ({ page }) => {
    await boot(page);
    const btnFeatures = page.locator('#btn-features-menu');

    const tools = [
      { btn: '#btn-measure-tool', panel: '#measure-panel', close: '#btn-measure-close' },
      { btn: '#btn-shape-tool', panel: '#shape-panel', close: '#btn-shape-close' },
      { btn: '#btn-star-tool', panel: '#star-panel', close: '#btn-star-close' },
      { btn: '#btn-weather-tool', panel: '#weather-panel', close: '#btn-weather-close' },
      { btn: '#btn-catchment-tool', panel: '#catchment-panel', close: '#btn-catchment-close' },
    ];

    for (const t of tools) {
      await btnFeatures.click();
      await page.locator(t.btn).click();
      const panel = page.locator(t.panel);
      await expect(panel).toBeVisible();

      const head = panel.locator('.measure-panel-head');
      const panelBox = await panel.boundingBox();
      const headBox = await head.boundingBox();

      // 標題列頂部貼齊面板（在 3px 頂部裝飾框之內，無多餘下沉）
      expect(headBox.y - panelBox.y).toBeLessThanOrEqual(3.5);

      // 下方第一組操作區塊不被標題列遮住
      const nextOp = panel.locator('> *:nth-child(2)');
      const nextBox = await nextOp.boundingBox();
      expect(nextBox.y).toBeGreaterThanOrEqual(headBox.y + headBox.height);

      await page.locator(t.close).click();
      await expect(panel).toBeHidden();
    }
  });
});
