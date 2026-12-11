import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';

const { webServer, ...rest } = config;

export default defineConfig({
	...rest,
	use: Object.assign({}, rest.use, {
		baseURL: 'http://localhost:4173',
	}),
});
