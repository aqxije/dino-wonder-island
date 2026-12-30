import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const voiceManifest=await readFile('src/voice-manifest.ts','utf8')
const voiceFiles=new Set([...voiceManifest.matchAll(/\/voice\/female\/[a-f0-9]+\.mp3/g)].map(match=>match[0]))
const files=(await readdir('dist',{recursive:true,withFileTypes:true}))
  .filter(file=>file.isFile()&&file.name!=='sw.js')
  .map(file=>file.parentPath.slice(4)+'/'+file.name)
  .filter(file=>!file.startsWith('/voice/')||voiceFiles.has(file))
  .sort()
const digest=createHash('sha256')
for(const file of files)digest.update(file).update(await readFile('dist'+file))
const worker=await readFile('public/sw.js','utf8')
await writeFile('dist/sw.js',worker.replace("'dino-chapter-dev'","'dino-chapter-"+digest.digest('hex').slice(0,14)+"'")
  .replace('const resources = []','const resources = '+JSON.stringify(files)))
console.log('离线清单',files.length,'项')
