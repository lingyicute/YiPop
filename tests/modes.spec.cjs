const { test, expect } = require('@playwright/test');
const { emptyBoard, savedGame, seed, readGame } = require('./helpers.cjs');

const classicSave = (level, score) => {
  const board = emptyBoard(10); board[8][0] = board[9][0] = 0; board[9][1] = 1;
  return savedGame(board, { difficulty: 'classic', level, score, moves: 0, startBest: 0 });
};

test('Escape restores the selected mode after keyboard navigation', async ({ page }) => {
  await seed(page, classicSave(2, 1000));
  const selected = page.locator('[data-difficulty="classic"]');
  const before = await readGame(page);
  await selected.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#modalLayer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalLayer')).toBeHidden();
  await expect(selected).toBeFocused();
  expect(await readGame(page)).toEqual(before);
});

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

// ===== 丢进度确认：任何模式、任何时候 =====
// 一局里已经消除过一次（得分 20、消除 1 次）的残局：每种难度都用同样的存档。
const playedSave = (difficulty, size) => {
  const board = emptyBoard(size);
  board[size - 2][0] = board[size - 1][0] = 0;
  board[size - 2][1] = board[size - 1][1] = 1;
  board[size - 1][2] = 2;
  return savedGame(board, { difficulty, score: 20, moves: 1, startBest: 0, ...(difficulty === 'classic' ? { level: 1 } : {}) });
};

for (const [difficulty, size] of [['easy', 8], ['medium', 10], ['hard', 12], ['expert', 14], ['classic', 10]]) {
  test(`${difficulty}: restart and mode switch both ask once progress exists`, async ({ page }) => {
    await seed(page, playedSave(difficulty, size));
    const snapshot = await readGame(page);

    await page.locator('#restartButton').click();
    await expect(page.locator('#modalTitle')).toContainText('重新开始');
    await page.locator('[data-action="cancel"]').click();
    await expect(page.locator('#modalLayer')).toBeHidden();
    expect(await readGame(page)).toEqual(snapshot);

    await page.keyboard.press('r');
    await expect(page.locator('#modalTitle')).toContainText('重新开始');
    await page.locator('[data-action="cancel"]').click();
    await expect(page.locator('#modalLayer')).toBeHidden();

    const other = difficulty === 'easy' ? 'medium' : 'easy';
    await page.locator(`[data-difficulty="${other}"]`).click();
    await expect(page.locator('#modalTitle')).toHaveText('切换模式？');
    await page.locator('[data-action="cancel"]').click();
    await expect(page.locator('#modalLayer')).toBeHidden();
    expect(await readGame(page)).toEqual(snapshot);

    await page.locator('#restartButton').click();
    await page.locator('[data-action="confirm"]').click();
    await expect(page.locator('#scoreValue')).toHaveText('0');
    await expect(page.locator('#movesValue')).toHaveText('0');
  });
}

test('a fresh board has nothing to lose, so no confirmation', async ({ page }) => {
  await seed(page, undefined);
  await page.locator('#restartButton').click();
  await page.locator('[data-difficulty="medium"]').click();
  await expect(page.locator('#modalLayer')).toBeHidden();
  await expect(page.locator('#difficultyCaption')).toContainText('中等');

});

test('a finished game has nothing to lose, so restart does not ask', async ({ page }) => {
  const board = emptyBoard(); board[6][0] = board[7][0] = 0;
  await seed(page, savedGame(board));
  await page.locator('.tile').first().click();
  await expect(page.locator('#modalTitle')).toBeVisible();
  await page.locator('[data-action="close"]').click();
  await expect(page.locator('#modalLayer')).toBeHidden();
  await page.locator('#restartButton').click();
  await expect(page.locator('#modalLayer')).toBeHidden();
  await expect(page.locator('#scoreValue')).toHaveText('0');
});

test('race: restart and switching ask once the clock is running', async ({ page }) => {
  await seed(page, undefined);
  await page.locator('[data-difficulty="race"]').click();
  await page.locator('#restartButton').click(); // 还没开始计时：不问
  await expect(page.locator('#modalLayer')).toBeHidden();
  const pair = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('#board .tile')];
    const color = t => t.className.match(/c\d/)[0];
    const at = (r, c) => tiles.find(t => t.dataset.row == r && t.dataset.col == c);
    const hit = tiles.find(t => { const r = +t.dataset.row, c = +t.dataset.col; return [[1, 0], [0, 1]].some(([a, b]) => at(r + a, c + b) && color(at(r + a, c + b)) === color(t)); });
    return { r: hit.dataset.row, c: hit.dataset.col };
  });
  await page.locator(`.tile[data-row="${pair.r}"][data-col="${pair.c}"]`).click();
  await page.locator('#restartButton').click();
  await expect(page.locator('#modalTitle')).toContainText('重新开始');
  await page.locator('[data-action="cancel"]').click();
  await page.locator('[data-difficulty="classic"]').click();
  await expect(page.locator('#modalTitle')).toHaveText('切换模式？');
  await page.locator('[data-action="confirm"]').click();
  await expect(page.locator('#difficultyCaption')).toContainText('经典无尽');
  await expect(page.locator('#raceTimer')).toBeHidden();
});

test('cancelling a keyboard mode switch returns focus to the selected option', async ({ page }) => {
  await seed(page, playedSave('easy', 8));
  await page.locator('[data-difficulty="easy"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#modalTitle')).toHaveText('切换模式？');
  await page.locator('[data-action="cancel"]').click();
  await expect(page.locator('[data-difficulty="easy"]')).toBeFocused();
  await expect(page.locator('[data-difficulty="easy"]')).toHaveAttribute('aria-checked', 'true');
});
