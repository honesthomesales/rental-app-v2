// Copy only pinned executable assets from npm packages into the public folder.
const fs=require('node:fs'),path=require('node:path');
const dest=path.join(process.cwd(),'public','scanner-assets');
fs.mkdirSync(path.join(dest,'core'),{recursive:true});
fs.copyFileSync(require.resolve('tesseract.js/dist/worker.min.js'),path.join(dest,'worker.min.js'));
const core=path.dirname(require.resolve('tesseract.js-core/package.json'));
for(const file of fs.readdirSync(core)){
  if(/^tesseract-core.*\.(wasm|wasm\.js)$/.test(file))fs.copyFileSync(path.join(core,file),path.join(dest,'core',file));
}
