import { betterAuth } from 'better-auth';
import { username } from 'better-auth/plugins';
import { admin } from 'better-auth/plugins';

import { createAuthMiddleware } from 'better-auth/api';
import { genericOAuth } from 'better-auth/plugins';

import { genericAdapter } from './generic.js';
import usernames from './username.js';
import database from '$lib/database.js';
import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import oauth from '$lib/auth/oauth-implicit.js';
import local_disk from '$lib/hold/local_disk.js';
import { clearCursor } from '$lib/hold/dropbox_api/cursor.js';
import { clearFolderETags } from '$lib/hold/dropbox_api/folder-etag.js';
import depot from '$lib/depot.js';
import { ready, state } from '$lib/welcome.svelte.js';
import db from '$lib/database.js';

export const auth = betterAuth({
  secret: building ? 'BUILD_SECRET_ONLY' : env.BIND_SECRET,
  // baseURL: building ? 'http://localhost' : env.BETTER_AUTH_URL,

  database: genericAdapter({
    // options
  }),

  emailAndPassword: { enabled: true },

  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (user, request) => {
        await oauth.revokeAll(user.username);
        await local_disk.filesystem(user.username).erase();
      },
    },
  },

  socialProviders: {
    dropbox: {
      clientId: env.DROPBOX_CLIENT_ID,
      clientSecret: env.DROPBOX_CLIENT_SECRET,
      accessType: 'offline',
      scope: [
        'files.content.read',
        'files.content.write',
        'files.metadata.read',
        'files.metadata.write',
      ],
    },
    github: {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      scope: ['repo'],
    },
  },
  account: {
    accountLinking: {
      allowDifferentEmails: true,
    },

    encryptOAuthTokens: true,
  },

  disablePaths: ['/is-username-available'],
  plugins: [
    username({
      displayUsernameNormalization: () => '',
    }),
    genericOAuth({
      config: [
        {
          providerId: 'gitea_selfhosted',
          clientId: env.GITEA_CLIENT_ID,
          clientSecret: env.GITEA_CLIENT_SECRET,
          discoveryUrl: env.GITEA_DISCOVERY_URL,
          scopes: [
            'read:user',
            'read:repository',
            'write:repository',
          ],
          // ... other config options
        },
      ],
      // Add more providers as needed
    }),
    admin(),
  ],

  hooks: {
    before: createAuthMiddleware(async ctx => {
      const res = await Promise.all([{
        '/admin/create-user': async () => {
          return {
            context: {
              ...ctx,
              body: {
                ...ctx.body,
                data: Object.assign(ctx.body.data || {}, {
                  username: await usernames.generate(auth),
                }),
              },
            },
          };
        },
        '/sign-up/email': async () => {
          return {
            context: {
              ...ctx,
              body: {
                ...ctx.body,
                username: await usernames.generate(auth),
              },
            },
          };
        },
        '/unlink-account': async () => {
          const account = (await auth.api.listUserAccounts({
            headers: ctx.headers,
          })).find(e => e.id === ctx.body.accountId);

          // better-auth only sends the local account ID; resolve the provider so
          // we can revoke its token before the account is unlinked.
          if (account && ['github', 'dropbox'].includes(account.providerId)) {
            const { accessToken } = await auth.api.getAccessToken({
              body: {
                accountId: account.id,
                userId: account.userId,
              },
              headers: ctx.headers,
            });

            // Provider-specific revocation payload: GitHub needs the OAuth app
            // credentials, while Dropbox revokes the bearer token directly.
            const params = {
              github: {
                clientId: env.GITHUB_CLIENT_ID,
                clientSecret: env.GITHUB_CLIENT_SECRET,
                accessToken,
              },
              dropbox: {
                accessToken,
              },
            }[account.providerId];

            if (params)
              await depot.endpoint(account.providerId).invalidate(params);

            if (account.providerId === 'dropbox') {
              clearFolderETags(account.accountId, '');
              clearCursor(account.accountId, '');
            }
          }

          return { context: ctx };
        },
      }[ctx.path]].filter(e => !!e).map(e => e()));

      return res.shift() || {
        context: ctx,
      };
    }),

    after: createAuthMiddleware(async (ctx) => {
      if (!ctx.path.startsWith('/sign-up'))
        return

      await ready;

      if (state.storedUsers !== 0)
        return

      const newSession = ctx.context.newSession;
      if (!newSession)
        return

      state.storedUsers = 1;

      await db.collection('user').__update(newSession.user.id, {
        role: 'admin',
      });
    }),
  },

  advanced: {
    database: {
      generateId: database.generateId,
    },
    cookiePrefix: 'bind',
  },
});
