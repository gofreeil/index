// node src/lib/videoEmbed.test.mjs
import assert from 'node:assert/strict';
import { videoEmbed } from './videoEmbed.js';

const src = (/** @type {string} */ u) => videoEmbed(u)?.src ?? '';

assert.equal(
	src('https://tv.gofreeil.com/video/22/some-title'),
	'https://tv.gofreeil.com/videoEmbed/22'
);
assert.equal(src('tv.gofreeil.com/v/7?nc=1'), 'https://tv.gofreeil.com/videoEmbed/7');
assert.equal(videoEmbed('https://tv.gofreeil.com/videoEmbed/9')?.source, 'tv');
assert.equal(
	src('https://www.youtube.com/watch?si=x&v=abcDEF12345&t=3'),
	'https://www.youtube.com/embed/abcDEF12345'
);
assert.equal(
	src('https://youtu.be/abcDEF12345?si=zz'),
	'https://www.youtube.com/embed/abcDEF12345'
);
assert.equal(
	src('https://youtube.com/shorts/abcDEF12345'),
	'https://www.youtube.com/embed/abcDEF12345'
);
// ערוץ, דף הבית של הטלוויזיה וטקסט חופשי אינם סרטון
assert.equal(videoEmbed('https://youtube.com/@mychannel'), null);
assert.equal(videoEmbed('https://tv.gofreeil.com/channel/yossi'), null);
assert.equal(videoEmbed(''), null);

console.log('videoEmbed.js ok');
