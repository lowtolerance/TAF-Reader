import './check-host.mjs'
import './check-rbi.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {ZipFile} from 'yazl'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {parse} from './formats.js'
import {library} from './library.js'
import {DocumentView} from './view.js'
import {reader} from './reader.js'
import {TerminalSession} from './vendor/src/session/index.js'
import {MemoryTransport} from './vendor/src/transport/memory.js'
import {makeCaps} from './vendor/src/term/caps.js'
import {runApp} from './vendor/src/runtime/index.js'

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'reading-'))
  t.after(()=>rm(dir,{force:true,recursive:true}))
  return dir
}
async function zip(files){
  const z=new ZipFile(),chunks=[]
  for(const [n,s] of Object.entries(files))z.addBuffer(Buffer.from(s),n)
  z.end()
  for await(const chunk of z.outputStream)chunks.push(chunk)
  return Buffer.concat(chunks)
}
test('100k lines, literal search and reflow preserve source offset',()=>{
  const v=new DocumentView({text:'a sentence to wrap\n'.repeat(99999)+'[target]'})
  v.layout(80)
  assert.ok(v.find('[target]'))
  const offset=v.anchor
  v.layout(12)
  assert.equal(v.anchor,offset)
  assert.equal(v.rows[v.top].line,'[target]')
})
test('ANSI palette, CP437, HTML and Markdown',async()=>{
  const [a]=await parse('a.ans',Buffer.from('\x1b[31m\xdb\x1b[2;2HZ','latin1'))
  const v=new DocumentView(a)
  assert.equal(v.text[0],'█')
  assert.equal(v.colors[0][0][0],4)
  assert.equal(v.text[82],'Z')
  assert.equal((await parse('a.nfo',[219]))[0].text,'█')
  const [m]=await parse('a.md','# Header\n\n[test](javascript:evil)<script>oops</script>')
  assert.match(m.text,/Header/)
  assert.doesNotMatch(m.text,/evil|oops/)
  assert.equal((await parse('a.html','<nav>skip</nav><article>Text</article>'))[0].text,'Text')
})
test('EPUB uses OPF spine and magazines open multiple articles',async()=>{
  const bytes=await zip({'META-INF/container.xml':'<rootfile full-path="OPS/x.opf"/>',
    'OPS/x.opf':'<package><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
    'OPS/a.xhtml':'<h1>A</h1>','OPS/b.xhtml':'<h1>B</h1>'})
  assert.deepEqual((await parse('a.epub',bytes)).map(x=>x.title),['B','A'])
  assert.equal((await parse('issue.zip',await zip({'x.txt':'abc','y.md':'# title'}))).length,2)
  await assert.rejects(parse('bad.epub','bad'))
})
test('RSS/Atom subscription and offline reopening',async t=>{
  const dir=await fixture(t)
  const server=createServer((req,res)=>res.end('<rss><channel><item><title>News</title><description><![CDATA[<p>Stories</p>]]></description></item></channel></rss>'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try{await library(['--subscribe','Updates','http://127.0.0.1:'+server.address().port],dir)}
  finally{server.close()}
  const [e]=(await library([],dir)).entries
  assert.match((await parse(e.name,await e.load()))[0].text,/Stories/)
  assert.equal((await parse('a.atom','<feed><entry><title>Daily</title><content>Hello</content></entry></feed>'))[0].title,'Daily')
})
for(const mouse of [false,true])test('reading state and '+(mouse?'SGR pointer':'keyboard'),async t=>{
  const dir=await fixture(t),path=join(dir,'notes.txt')
  await writeFile(path,'top\nfind me\nend')
  const lib=await library([path],dir)
  const wire=new MemoryTransport({caps:mouse?makeCaps('modern',{mouse:'sgr'}):makeCaps('ansi'),capacity:512})
  const s=new TerminalSession(wire)
  try{
    const run=runApp(s,reader,{library:lib})
    await new Promise(r=>setTimeout(r,80))
    wire.send(Buffer.from((mouse?'\x1b[<0;5;3M\x1b[<0;5;3m':'\r')+'/find\rbahello\rqq'))
    await run
    const r=(await library([],dir)).state.items[lib.entries[0].id]
    assert.equal(r.anchor,4)
    assert.equal(r.marks[1].note,'hello')
  }finally{s.close()}
})

test('CP437 fallback keeps source offsets across reflow',async()=>{
  const {DocumentView}=await import('./view.js')
  const v=new DocumentView({text:'界a😀bcdef'},0,'cp437')
  v.layout(4)
  assert.equal(v.rows[0].line,'?a?b')
  assert.equal(v.rows[1].start,5)
  assert.ok(v.find('cde'))
  assert.equal(v.anchor,5)
  v.layout(6)
  assert.equal(v.anchor,5)
})

import {Screen} from './vendor/src/term/screen.js'
test('shelf uses classic substitutions and ignores stale gestures after resize',async()=>{
  const screen=new Screen(40,12)
  const entry={id:'test',name:'界 title'}
  const lib={entries:[entry],state:{items:{}},save:async()=>{}}
  const steps=[
    ()=>{
      assert.ok(screen.ch.join('').includes('? title'))
      screen.resize(50,14)
      return {action:'press',button:0,col:0,row:11}
    },
    ()=>({action:'press',button:0,col:0,row:13,revision:1}),
    ()=>({name:'char',ch:'q'})
  ]
  await reader({screen,get cols(){return screen.cols},get rows(){return screen.rows},
    capabilities:{encoding:'cp437'},flush(){},services:{library:lib,read:()=>steps.shift()()}})
  assert.equal(steps.length,0)
})

import {spawnSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
test('standalone host options never become library paths',async t=>{
  const home=await fixture(t),path=join(home,'notes.txt')
  await writeFile(path,'shelf sample')
  const proc=spawnSync(process.execPath,[fileURLToPath(new URL('./main.js',import.meta.url)),
    '--ansi','--keyboard-only','--reduced-motion','--bytes-per-second=1200',path],{
    input:'q',env:{...process.env,TAF_READER_HOME:home},encoding:'utf8',timeout:10000})
  assert.equal(proc.status,0,proc.stderr)
  assert.deepEqual(JSON.parse(await readFile(join(home,'state.json'),'utf8')).paths,[path])
})

async function browse(lib,steps){
  const screen=new Screen(40,10)
  const read=()=>{
    const rows=Array.from({length:screen.rows},(_,y)=>screen.ch.slice(y*screen.cols,(y+1)*screen.cols).join(''))
    const step=steps.shift()
    assert.ok(step,rows.join('\n'))
    if(typeof step==='function')return step(rows,screen)
    return step.length===1?{name:'char',ch:step}:{name:step}
  }
  await reader({screen,get cols(){return screen.cols},get rows(){return screen.rows},
    capabilities:{encoding:'cp437'},flush(){},services:{library:lib,read}})
  assert.deepEqual(steps,[])
}
function button(label){
  return (rows,screen)=>{
    const col=rows.at(-1).indexOf(label)
    assert.ok(col>=0,rows.at(-1))
    return {action:'press',col,row:screen.rows-1,button:0}
  }
}
test('bookmark list edits notes, jumps, restores position and confirms removal after resize',async t=>{
  const dir=await fixture(t),path=join(dir,'notes.txt')
  await writeFile(path,'one\ntwo\nthree')
  const lib=await library([path],dir)
  await browse(lib,['enter','down',button('+Mark'),'down','a','H','i','enter',button('Marks'),
    rows=>{
      assert.match(rows[1],/BOOKMARKS AND NOTES +2\/64/)
      assert.match(rows[2],/1 @4 notes.txt/)
      assert.match(rows[3],/1 @8 Hi/)
      return {name:'down'}
    },button('Edit'),'backspace','o','enter',button('Back'),rows=>{
      assert.match(rows[2],/^three/)
      return {name:'char',ch:'k'}
    },button('Open'),rows=>{
      assert.match(rows[2],/^two/)
      return {name:'char',ch:'k'}
    },button('Delete'),'Y','E','S',(rows,screen)=>{
      screen.resize(30,8)
      return {name:'resize'}
    },'enter',(rows,screen)=>{
      assert.match(rows[0],/Resize/)
      screen.resize(60,16)
      return {name:'resize'}
    },rows=>{
      assert.match(rows.at(-1),/Type YES > YES_/)
      return {name:'escape'}
    },'x','Y','E','S','enter',rows=>{
      assert.match(rows[1],/1\/64/)
      assert.match(rows[2],/@8 Ho/)
      return {name:'char',ch:'q'}
    },'j','q','q'])
  const saved=(await library([],dir)).state.items[lib.entries[0].id]
  assert.deepEqual(saved.marks,[{offset:8,part:0,note:'Ho'}])
  assert.equal(saved.anchor,8)
})
test('Backspace removes whole graphemes when editing saved notes in CP437',async()=>{
  const item={marks:[{part:0,offset:0,note:'Keep e\u0301🌇'}],seen:[]}
  const lib={entries:[{id:'book',name:'book'}],state:{items:{book:item}},
    parse:()=>[{title:'First',text:'Text'}],save(){}}
  await browse(lib,['enter','k','e','backspace','enter','q','q','q'])
  assert.equal(item.marks[0].note,'Keep e\u0301')
  await browse(lib,['enter','k','e','backspace','enter','q','q','q'])
  assert.equal(item.marks[0].note,'Keep ')
})
test('article marks survive reordered feed entries, old marks still work, missing IDs stay unavailable',async()=>{
  const feed={id:'test',name:'daily.rss',feed:true}
  const first={title:'First',key:'first',text:'one\nfirst target'}
  const second={title:'Second',key:'second',text:'two\nsecond target'}
  let sections=[first,second]
  const lib={entries:[feed],state:{items:{}},save:async()=>{},parse:()=>sections}
  await browse(lib,['enter','enter','down','b','q','q','q'])
  const meta=lib.state.items.test
  assert.ok(meta.marks[0].article)
  sections=[second,first]
  await browse(lib,['enter','k',rows=>{
    assert.match(rows[2],/2 @4 First/)
    return {name:'enter'}
  },rows=>{
    assert.match(rows[2],/^first target/)
    return {name:'char',ch:'q'}
  },'q','q'])
  assert.equal(meta.part,1)
  meta.marks.push({part:0,offset:4})
  for(const updated of [[second],[first,first]]){
    sections=updated
    await browse(lib,['enter','k','home','enter',rows=>{
      assert.match(rows[2],/Unavailable/)
      assert.match(rows[8],/unavailable/)
      return {name:'down'}
    },'enter','j',rows=>{
      assert.ok(rows[2].startsWith(sections[0].text.split('\n')[1]))
      return {name:'char',ch:'q'}
    },...(sections.length>1?['q']:[]),'q'])
  }
})
test('repeated Unicode matches advance over complete code points',()=>{
  const v=new DocumentView({text:'😀 next 😀'},0,'cp437')
  v.layout(8)
  assert.ok(v.find('😀'))
  assert.equal(v.anchor,0)
  assert.ok(v.find('😀',true))
  assert.equal(v.anchor,8)
  assert.ok(v.find('😀',true))
  assert.equal(v.anchor,0)
})

test('ANSI follows SAUCE width and clamps pan after rotation',async()=>{
  for(const width of [32,80,132,300]){
    const meta=Buffer.alloc(128)
    meta.write('SAUCE00');meta[94]=1;meta[95]=1
    meta.writeUInt16LE(width,96)
    const [doc]=await parse('piece.ans',Buffer.concat([Buffer.from('A'.repeat(width)+'B\x1a'),meta]))
    const view=new DocumentView(doc)
    view.layout(32)
    assert.equal(view.rows[1].line[0],'B')
    view.pan=width-32
    view.layout(300)
    assert.equal(view.pan,0)
  }
})
