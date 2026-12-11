import { test, expect } from '@playwright/test';
import depot from '$lib/depot.js';

test.describe('sources', () => {

  test.beforeEach(({ page }) => page.goto('/sources'));

  test.describe('title', () => {

    test('head', async ({ page }) => expect(await page.title()).toEqual('Data sources'));

    test('h1', ({ page }) => expect(page.locator('h1')).toHaveText('Data sources'));
    
  });

  test.describe('default', () => {

    test('blurb', ({ page }) => expect(page.locator('h1 + p')).toHaveText('No sources available.'));

    test('link', ({ page }) => expect(page.locator('h1 + p + p')).toHaveText('See documentation for integration options.'));

  });

  test.describe('mockAllAvailable', () => {

    test.beforeEach(({ page }) => page.goto('/sources?test=mockAllAvailable'));

    test('blurb', ({ page }) => expect(page.locator('h1 + p')).toBeHidden());

    test('link', ({ page }) => expect(page.locator('h1 + p + p')).toBeHidden());

    test('h4', ({ page }) => expect(page.locator('h4')).toHaveText('Link account'));

    test('dropbox present', ({ page }) => expect(page.locator('.available button.dropbox')).toHaveText('Dropbox'));

    Object.values(depot.options).filter(e => e.meta.id !== 'local_custody').forEach((e, i) => {

      test(e.meta.id, ({ page }) => expect(page.locator(`.available button:nth-child(${ i + 1 })`)).toHaveText(e.meta.name));
    });

  });

  test.describe('mockAllLinked', () => {

    test.beforeEach(({ page }) => page.goto('/sources?test=mockAllLinked'));

    test('blurb', ({ page }) => expect(page.locator('h1 + p')).toBeHidden());

    test('link', ({ page }) => expect(page.locator('h1 + p + p')).toBeHidden());

    test('h4', ({ page }) => expect(page.locator('h4')).toHaveText('Connected'));

    test('dropbox present', ({ page }) => expect(page.locator('a[href="/sources/dropbox"]')).toHaveText('Dropbox'));

    Object.values(depot.options).filter(e => e.meta.id !== 'local_custody').forEach((e, i) => {

      test.describe(e.meta.id, () => {

        test.describe('a', () => {

          test('href', ({ page }) => expect(page.locator(`li:nth-child(${ i + 1 }) a`)).toHaveAttribute('href', `/sources/${ e.meta.id }`));

          test('text', ({ page }) => expect(page.locator(`li:nth-child(${ i + 1 }) a`)).toHaveText(e.meta.name));

        });

      });
    });

  });

  test.describe('dropbox account', () => {

    test.beforeEach(({ page }) => page.goto('/sources/dropbox?test=mockDropbox'));

    test('title', async ({ page }) => expect(await page.title()).toEqual('Configure Dropbox'));

    test('h1', ({ page }) => expect(page.locator('h1')).toHaveText('Configure Dropbox'));

    test('connected', ({ page }) => expect(page.locator('p')).toHaveText('This account is connected.'));

    test('form', ({ page }) => expect(page.locator('form')).toHaveCount(0));

    test('unlink', ({ page }) => expect(page.locator('button')).toHaveText('Unlink'));

  });

});
