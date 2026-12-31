import {build} from 'vite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const base='days/2026-12-24-ringo-ame/facet/'
const read=file=>fs.readFileSync(file,'utf8')
const [result]=await build({configFile:false,
  define:{__CANDY_COLORS__:'true',__CANDY_FLOORS__:'false'},
  build:{write:false,lib:{entry:base+'main.js',formats:['es']},
    rolldownOptions:{output:{codeSplitting:false}}}})
assert.equal(result.output.length,1)
const css=file=>'<style>'+read(file)+'</style>'
const html=read(base+'index.html')
  .replace('<link rel="stylesheet" href="/shared/base.css">',()=>css('shared/base.css'))
  .replace('<link rel="stylesheet" href="./gallery.css">',()=>css(base+'gallery.css'))
  .replace('</head>',()=>css(base+'colors/controls.css')+'</head>')
  .replace('<script type="module" src="./main.js"></script>',()=>read('studio.html')+
    '<script type="module">'+result.output[0].code.replaceAll('</script','<\\/script')+'</script>')
assert(!html.includes('src="./main.js"') && html.includes('id="studio-source"'))
fs.mkdirSync('dist/media',{recursive:true})
fs.writeFileSync('dist/index.html',html)
fs.copyFileSync('media/demo.mp4','dist/media/demo.mp4')
if(process.argv.includes('--stage')) fs.copyFileSync('dist/index.html','index.html')
