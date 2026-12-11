import local_custody from './local_custody.js';
import dropbox from './dropbox.js';
import github from './github.js';
import gitea_selfhosted from './gitea_selfhosted.js';

export const options = {
	dropbox,
	github,
	gitea_selfhosted,
	local_custody,
};
