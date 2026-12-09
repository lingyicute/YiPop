const { test, expect } = require('@playwright/test');
const { emptyBoard, savedGame, seed, readGame } = require('./helpers.cjs');

const classicSave = (level, score) => {
  const board = emptyBoard(10); board[8][0] = board[9][0] = 0; board[9][1] = 1;
  return savedGame(board, { difficulty: 'classic', level, score, moves: 0, startBest: 0 });
};

test('switching away from classic level 2+ asks for confirmation and can be cancelled', async ({ page }) => {
  await seed(page, classicSave(2, 1000));
  await page.locator('[data-difficulty="easy"]').click();
  await expect(page.locator('#modalTitle')).toHaveText('切换模式？');
  await page.locator('[data-action="cancel"]').click();
  await expect(page.locator('#modalLayer')).toBeHidden();
  expect((await readGame(page)).level).toBe(2);
  await page.locator('[data-difficulty="easy"]').click();
  await page.locator('[data-action="confirm"]').click();
  await expect(page.locator('#difficultyCaption')).toContainText('简单');
  expect((await readGame(page)).difficulty).toBe('easy');
});

test('switching away from classic level 1 does not ask', async ({ page }) => {
  await seed(page, classicSave(1, 0));
  await page.locator('[data-difficulty="easy"]').click();
  await expect(page.locator('#modalLayer')).toBeHidden();
  await expect(page.locator('#difficultyCaption')).toContainText('简单');
});

test('clearing a classic level offers the next one, and a reload continues there', async ({ page }) => {
  const board = emptyBoard(10); board[8][0] = board[9][0] = 0;
  await seed(page, savedGame(board, { difficulty: 'classic', level: 2, score: 1000, moves: 0, startBest: 0 }));
  await page.locator('.tile').first().click();
  await expect(page.locator('#modalTitle')).toHaveText('第 2 关完成!');
  await page.reload();
  await expect(page.locator('#difficultyCaption')).toContainText('第 3 关');
  await expect(page.locator('#scoreValue')).toHaveText('3020');
});

test('race clock starts on the first pop, pauses in dialogs and ends with a result', async ({ page }) => {
  await seed(page, undefined);
  await page.clock.install();
  await page.locator('[data-difficulty="race"]').click();
  await page.clock.runFor(3000);
  await expect(page.locator('#raceTimerValue')).toHaveText('90.0');
  const pair = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('#board .tile')];
    const color = t => t.className.match(/c\d/)[0];
    const at = (r, c) => tiles.find(t => t.dataset.row == r && t.dataset.col == c);
    const hit = tiles.find(t => { const r = +t.dataset.row, c = +t.dataset.col; return [[1, 0], [0, 1]].some(([a, b]) => at(r + a, c + b) && color(at(r + a, c + b)) === color(t)); });
    return { r: hit.dataset.row, c: hit.dataset.col };
  });
  await page.locator(`.tile[data-row="${pair.r}"][data-col="${pair.c}"]`).evaluate(t => t.click());
  await page.clock.runFor(2000);
  expect(Number(await page.locator('#raceTimerValue').textContent())).toBeLessThan(90);
  await page.locator('#menuButton').evaluate(b => b.click());
  await page.locator('#helpMenu').evaluate(b => b.click());
  // clock.install 之后时间仍按真实速度流逝：弹窗打开后再取基准值。
  await page.clock.runFor(300);
  const running = Number(await page.locator('#raceTimerValue').textContent());
  await page.clock.runFor(5000);
  expect(Number(await page.locator('#raceTimerValue').textContent())).toBe(running);
  await page.locator('[data-action="close"]').evaluate(b => b.click());
  await page.clock.runFor(95000);
  await expect(page.locator('#modalTitle')).toHaveText(/时间到/);
  expect(await readGame(page)).toEqual({ difficulty: 'race', gameOver: true });
});
