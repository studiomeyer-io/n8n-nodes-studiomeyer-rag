const { copyFileSync } = require('node:fs');
for (const path of ['credentials/studiomeyer.svg', 'nodes/StudioMeyerRag/studiomeyer.svg']) {
  copyFileSync(path, 'dist/' + path);
}
