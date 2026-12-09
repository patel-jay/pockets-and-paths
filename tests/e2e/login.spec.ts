import { expect, test } from '@playwright/test';

const signInModes = [
  {
    name: 'demo only',
    demoEnabled: true,
    personalAccountsEnabled: false,
    heading: 'Sign in to the demo',
  },
  {
    name: 'personal account only',
    demoEnabled: false,
    personalAccountsEnabled: true,
    heading: 'Sign in to your account',
  },
  {
    name: 'demo and personal accounts',
    demoEnabled: true,
    personalAccountsEnabled: true,
    heading: 'Sign in to the demo',
  },
];

for (const { name, demoEnabled, personalAccountsEnabled, heading } of signInModes) {
  test(`shows the right sign-in controls for ${name}`, async ({ page }) => {
    await page.route('**/api/auth/config', (route) =>
      route.fulfill({
        json: {
          demoEnabled,
          personalAccountsEnabled,
          registrationEnabled: false,
          turnstileSiteKey: null,
        },
      }),
    );
    const configLoaded = page.waitForResponse('**/api/auth/config');
    await page.goto('/');
    await configLoaded;
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();

    const switcher = page.getByRole('group', { name: 'Sign-in options' });
    if (demoEnabled && personalAccountsEnabled) {
      await expect(switcher.getByRole('button', { name: 'Try the demo' })).toBeVisible();
      await switcher.getByRole('button', { name: 'Personal account' }).click();
      await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
      await expect(page.getByLabel('Email')).toHaveValue('');
    } else {
      await expect(switcher).toHaveCount(0);
    }
  });
}

test('shows a plain-language message when sign-in receives an error page', async ({ page }) => {
  await page.route('**/api/auth/demo-login', (route) =>
    route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Server error</h1>' }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter demo' }).click();
  await expect(page.getByRole('alert')).toHaveText('Something went wrong. Please try again.');
});
