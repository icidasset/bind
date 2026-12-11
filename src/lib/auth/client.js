import { createAuthClient } from 'better-auth/svelte';

import { usernameClient } from 'better-auth/client/plugins';
import { adminClient } from 'better-auth/client/plugins';

export const {
	signIn,
	signUp,

	changePassword,
	updateUser,
	isUsernameAvailable,

	linkSocial,
	unlinkAccount,

	admin,
} = createAuthClient({
	plugins: [
		usernameClient(),
		adminClient(),
	],
});
