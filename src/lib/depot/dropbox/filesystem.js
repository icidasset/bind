/**
 * Builds a hold filesystem for a linked Dropbox account.
 * @param {Object} params
 * @param {any} params.auth
 * @param {any} params.hold
 * @param {any} params.account
 * @returns {Promise<any>}
 */
export async function dropboxFilesystem({ auth, hold, account }) {
  if (!account)
    throw new Error('dropbox account not found');

  const { accessToken } = await auth.api.getAccessToken({
    body: {
      accountId: account.id,
      userId: account.userId,
    },
  });

  return hold.options.dropbox_api.filesystem({
    token: accessToken,
    key: account.accountId,
  });
}
