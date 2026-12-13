// Copy only pinned executable assets from npm packages into the public folder.
const fs=require('node:fs'),path=require('node:path');
const dest=path.join(process.cwd(),'public','scanner-assets');
fs.mkdirSync(path.join(dest,'core'),{recursive:true});
fs.copyFileSync(require.resolve('tesseract.js/dist/worker.min.js'),path.join(dest,'worker.min.js'));
const core=path.dirname(require.resolve('tesseract.js-core/package.json'));
for(const file of fs.readdirSync(core)){
  if(/^tesseract-core.*\.(wasm|wasm\.js)$/.test(file))fs.copyFileSync(path.join(core,file),path.join(dest,'core',file));
}

const ts=require('typescript');
const imageSource=fs.readFileSync(path.join(process.cwd(),'src/lib/scanner/image.ts'),'utf8');
fs.writeFileSync(path.join(dest,'image.mjs'),ts.transpileModule(imageSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText);
fs.copyFileSync(require.resolve('pdf-lib/dist/pdf-lib.min.js'),path.join(dest,'pdf-lib.min.js'));
