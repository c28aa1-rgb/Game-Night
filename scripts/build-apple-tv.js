// Assemble a self-contained tvOS project. The user opening the zip only needs Xcode.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { zipSync } = require('fflate');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'apple-tv');
const output = path.join(root, '_apple-tv');
const app = path.join(output, 'GameNightTV');
const assets = path.join(app, 'Assets');
const art = path.join(root, 'hub/public/art');
const games = ['hitster', 'quiplash', 'dixit', 'secret-hitler'];
const folder = dir => fs.mkdirSync(dir, { recursive: true });

async function brand() {
  const catalog = path.join(app, 'Icons.xcassets');
  const pack = path.join(catalog, 'GameNight.brandassets');
  const contents = (dir, data) => {
    folder(dir);
    fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({ info: { author: 'xcode', version: 1 }, ...data }, null, 2));
  };
  contents(catalog, {});
  const images = [];
  for (const [name, role, width, height] of [
    ['App Icon', 'primary-app-icon', 400, 240],
    ['App Icon Large', 'primary-app-icon', 1280, 768],
    ['Top Shelf', 'top-shelf-image', 1920, 720],
    ['Top Shelf Wide', 'top-shelf-image-wide', 2320, 720],
  ]) {
    const icon = role === 'primary-app-icon';
    const filename = name + (icon ? '.imagestack' : '.imageset');
    images.push({ filename, idiom: 'tv', role, size: width + 'x' + height });
    const dir = path.join(pack, filename);
    if (icon) contents(dir, { layers: ['Title', 'Backdrop'].map(layer => ({ filename: layer + '.imagestacklayer' })) });
    for (const layer of icon ? ['Title', 'Backdrop'] : ['Shelf']) {
      const img = icon ? path.join(dir, layer + '.imagestacklayer', 'Content.imageset') : dir;
      if (icon) contents(path.dirname(img), {});
      const scales = width === 1280 ? [1] : [1, 2];
      contents(img, { images: scales.map(n => ({ filename: n + '.png', idiom: 'tv', scale: n + 'x' })) });
      for (const n of scales) {
        const w = width * n, h = height * n;
        const base = sharp({ create: { width: w, height: h, channels: layer === 'Title' ? 4 : 3,
          background: layer === 'Title' ? '#00000000' : '#200e28' } });
        if (layer !== 'Backdrop') {
          const logo = await sharp(path.join(art, 'game-night-title.svg'), { density: 220 })
            .resize(Math.round(w * (icon ? 0.84 : 0.68))).png().toBuffer();
          base.composite([{ input: logo }]);
        }
        await base.png().toFile(path.join(img, n + '.png'));
      }
    }
  }
  contents(pack, { assets: images });
}

async function build() {
  folder(app);
  for (const file of ['Sources', 'Assets', 'GameNight.xcodeproj', 'README.md']) {
    fs.cpSync(path.join(source, file), path.join(app, file), { recursive: true });
  }
  const jpeg = (from, to) => sharp(from).jpeg({ quality: 91 }).toFile(path.join(assets, to + '.jpg'));
  await sharp(path.join(art, 'game-night-title.svg')).png().toFile(path.join(assets, 'logo.png'));
  for (const id of games) {
    await jpeg(path.join(art, id + '.webp'), id);
    if (id !== 'hitster') await jpeg(path.join(root, 'games', id, 'public/stage.webp'), id + '-stage');
  }
  folder(path.join(assets, 'Cards'));
  for (let n = 0; n < 96; n++) await jpeg(path.join(root, 'games/dixit/public/cards', n + '.webp'), 'Cards/' + n);
  folder(path.join(assets, 'Show'));
  for (const file of ['late-set', 'write-b', 'encore', 'vote', 'final-vote', 'sweep', 'one', 'end', 'shared']) {
    fs.copyFileSync(path.join(root, 'hub/public/party/audio', file + '.mp3'), path.join(assets, 'Show', file + '.mp3'));
  }
  await brand();
  const files = {};
  for (const name of fs.readdirSync(app, { recursive: true })) {
    const file = path.join(app, name);
    if (!fs.lstatSync(file).isFile() || !/\.(swift|m4a|mp3|json|jpg|png|md|pbxproj)$/.test(name)) continue;
    files['GameNightTV/' + name.split(path.sep).join('/')] = fs.readFileSync(file);
  }
  fs.writeFileSync(path.join(output, 'GameNight-AppleTV.zip'), zipSync(files, { level: 1 }));
  console.log('Built _apple-tv/GameNight-AppleTV.zip');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
