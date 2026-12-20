// The same song on two platforms: the names Spotify and Apple Music write, against
// the hits a search returns.
const assert = require('node:assert')
const { pick } = require('./desktop/twin.cjs')

const hit = (title, artist, duration, mv = 1) => ({
  title,
  artist,
  duration,
  mv,
})
const mv = (hits, title, artist, duration) =>
  pick(hits, { title, artist, duration })?.mv

const one = [hit('Blinding Lights', 'The Weeknd', 200)]
assert.equal(mv(one, 'Blinding Lights', 'The Weeknd', 200.4), 1)
assert.equal(mv(one, 'Blinding Lights', 'The Weeknd'), 1)
assert.equal(mv(one, 'Blinding Lights', 'The Weeknd', 214), undefined)
assert.equal(mv(one, 'Blinding Lights', 'Somebody Else', 200), undefined)
assert.equal(mv(one, 'Blinding Lights - Live', 'The Weeknd', 200), undefined)
assert.equal(mv(one, 'Blinding Lights (Remix)', 'The Weeknd', 200), undefined)
// who else sings on it, and which pressing it is from, make no other song
assert.equal(
  mv(
    [hit('Uptown Funk', 'Mark Ronson / Bruno Mars', 270)],
    'Uptown Funk (feat. Bruno Mars)',
    'Mark Ronson, Bruno Mars',
    269.7,
  ),
  1,
)
assert.equal(
  mv(
    [hit('Bohemian Rhapsody', 'Queen', 354)],
    'Bohemian Rhapsody - Remastered 2011',
    'Queen',
    354.3,
  ),
  1,
)
// the first hit has no video, the third is the one
assert.equal(
  mv(
    [
      hit('Numb', 'Linkin Park', 187, null),
      hit('Numb', 'Marshmello', 187, 2),
      hit('Numb', 'Linkin Park', 187, 3),
    ],
    'Numb',
    'Linkin Park',
    186,
  ),
  3,
)
// traditional and simplified characters; a name in other letters
assert.equal(
  mv([hit('告白气球', '周杰伦', 215)], '告白氣球', '周杰倫', 215.3),
  1,
)
assert.equal(mv([hit('晴天', '周杰伦', 269)], '晴天', 'Jay Chou', 269.7), 1)
assert.equal(
  mv([hit('晴天', '周杰伦', 269)], '晴天', 'Jay Chou', 275),
  undefined,
)
assert.equal(mv([hit('晴天', '别人', 269)], '晴天', '周杰伦', 269), undefined)
// something more in brackets needs the length to speak for it
const rolling = [hit('Rolling in the Deep', 'Adele', 228)]
for (const take of ['Acapella', 'Jamie xx Shuffle', 'The Aretha Version'])
  assert.equal(
    mv(rolling, 'Rolling In the Deep (' + take + ')', 'Adele'),
    undefined,
  )
assert.equal(mv(rolling, 'Rolling In the Deep (Album Version)', 'Adele'), 1)
assert.equal(
  mv([hit('愿与愁 (Bitter Love)', '林俊杰', 250)], '愿与愁', 'JJ Lin', 250),
  undefined,
)
assert.equal(
  mv([hit('愿与愁 (Bitter Love)', '林俊杰', 250)], '愿与愁', '林俊傑', 250),
  1,
)
console.log('PASS: same songs on two platforms')
