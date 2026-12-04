const { configure } = require('quasar/wrappers')

module.exports = configure(function () {
  return {
    boot: ['auth', 'socket'],
    css: [],
    extras: ['material-icons'],
    build: {
      target: { browser: ['es2019', 'edge88', 'firefox78', 'chrome87', 'safari13.1'], node: 'node20' },
      vueRouterMode: 'hash',
      env: {
        API_URL: process.env.API_URL || 'http://localhost:3333'
      }
    },
    devServer: { open: true },
    framework: {
      config: { dark: true },
      plugins: ['Notify', 'Dialog', 'AppVisibility']
    },
    pwa: {
      workboxMode: 'generateSW',
      injectPwaMetaTags: true,
      swFilename: 'sw.js',
      manifestFilename: 'manifest.json',
      useCredentialsForManifestTag: false
    }
  }
})
