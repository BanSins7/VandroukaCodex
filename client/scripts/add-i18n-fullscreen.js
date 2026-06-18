const fs = require('fs');
const path = require('path');

const locales = ['ru', 'en', 'be', 'zh'];
const fullscreenKeys = {
  ru: { fullscreen: 'На весь экран', exitFullscreen: 'Свернуть' },
  en: { fullscreen: 'Fullscreen', exitFullscreen: 'Minimize' },
  be: { fullscreen: 'Поўны экран', exitFullscreen: 'Згарнуць' },
  zh: { fullscreen: '全屏', exitFullscreen: '缩小' },
};

for (const locale of locales) {
  const filePath = path.join(__dirname, '..', 'src', 'i18n', 'locales', locale, 'translation.json');
  let c = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!c.groupChatExtra) c.groupChatExtra = {};
  c.groupChatExtra.fullscreen = fullscreenKeys[locale].fullscreen;
  c.groupChatExtra.exitFullscreen = fullscreenKeys[locale].exitFullscreen;
  fs.writeFileSync(filePath, JSON.stringify(c, null, 2) + '\n');
  console.log(`Updated ${locale}: added fullscreen/exitFullscreen`);
}
