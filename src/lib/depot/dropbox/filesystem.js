/**
 * Resolves a linked Dropbox account and builds its hold filesystem.
 * @param {Object} params
 * @param {any} params.auth
 * @param {any} params.hold
 * @param {{ headers: Headers }} params.request
 * @returns {Promise<any>}
 */
export async function dropboxFilesystem({ auth, hold, request }) {
  const account = (await auth.api.listUserAccounts({
    headers: request.headers,
  })).find(e => e.providerId === 'dropbox');

  if (!account)
    throw new Error('dropbox account not found');

  const { accessToken } = await auth.api.getAccessToken({
    body: {
      providerId: account.providerId,
      accountId: account.id,
      userId: account.userId,
    },
    headers: request.headers,
  });

  return hold.options.dropbox_api.filesystem({
    token: accessToken,
    key: account.accountId,
  });
}
