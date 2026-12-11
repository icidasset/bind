const mod = {

	meta: {
		id: 'dropbox',
		name: 'Dropbox',
	},

	credentials: [
		'DROPBOX_CLIENT_ID',
		'DROPBOX_CLIENT_SECRET',
	],

	invalidate: {

		config: ({ accessToken }) => ({
			url: 'https://api.dropboxapi.com/2/auth/token/revoke',
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${ accessToken }`,
			},
		}),

	},

};

export default mod;
