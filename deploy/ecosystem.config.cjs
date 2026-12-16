const path = require('path');

// deploy-server.sh meng-export APP_DIR; fallback ke layout /opt/sama.
const appDir = process.env.APP_DIR || path.resolve(__dirname, '../..');

module.exports = {
  apps: [
    {
      name: 'sama-be',
      cwd: path.join(appDir, 'sama-be'),
      script: 'src/index.js',
      instances: 1,
      autorestart: true,
      max_memory_restart: '700M',
      time: true,
      env: {
        NODE_ENV: 'production',
        TZ: process.env.TZ || 'Asia/Jakarta',
      },
    },
  ],
};
