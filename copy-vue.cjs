require('esbuild').buildSync({entryPoints:[require.resolve('qrcode/lib/browser')],bundle:true,minify:true,globalName:'QRCode',outfile:'src/main/resources/static/qrcode.min.js'});
require('node:fs').copyFileSync(require.resolve('vue/dist/vue.global.prod.js'),'src/main/resources/static/vue.global.prod.js')
