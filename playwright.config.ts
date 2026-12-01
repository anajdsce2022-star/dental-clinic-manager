import { defineConfig, devices } from '@playwright/test'

const demoBaseUrl = 'http://127.0.0.1:5173/dental-clinic-manager'
const cloudBaseUrl = 'http://127.0.0.1:5174/dental-clinic-manager'

export default defineConfig({
  testDir: './tests',

  fullyParallel: true,

  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173 --bypass-lock',
      url: `${demoBaseUrl}/`,
      reuseExistingServer: false,
      env: {
        VITE_SUPABASE_URL: ' ',
        VITE_SUPABASE_PUBLISHABLE_KEY: ' ',
      },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5174 --bypass-lock',
      url: `${cloudBaseUrl}/`,
      reuseExistingServer: false,
      env: {
        VITE_SUPABASE_URL: 'https://test-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    },
  ],

  projects: [
    {
      name: 'chromium-demo',
      testIgnore: [
        '**/cloud-sync.spec.ts',
        '**/password-reset.spec.ts',
        '**/helpdesk.spec.ts',
        '**/platform-admin.spec.ts',
      ],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: demoBaseUrl,
      },
    },
    {
      name: 'chromium-cloud',
      testMatch: [
        '**/cloud-sync.spec.ts',
        '**/password-reset.spec.ts',
        '**/helpdesk.spec.ts',
        '**/platform-admin.spec.ts',
      ],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: cloudBaseUrl,
      },
    },
  ],
})