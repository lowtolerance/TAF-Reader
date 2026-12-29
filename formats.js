import {parseDocument,DomUtils as dom} from 'htmlparser2'
import {marked} from 'marked'
import yauzl from 'yauzl'
import {posix} from 'node:path'
import {decodeCP437} from './vendor/src/term/cp437.js'

export const supported=/\.(txt|nfo|asc|ans|ansi|md|markdown|html?|epub|zip|rss|atom|xml|log|diz|zine)$/i
export const clean=s=>String(s).replace(/\r\n?/g,'\n').replace(/\t/g,'    ').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'')
const xml=s=>parseDocument(s,{xmlMode:true,decodeEntities:true})
const all=(node,n)=>dom.findAll(e=>e.name===n,node?.children||[])
const first=(node,n)=>all(node,n)[0]
const val=(node,n)=>dom.textContent(first(node,n)||[]).trim()
function html(s){
  const root=parseDocument(s)
  let out=''
  function walk(node,depth=0){
    if(depth>80)throw Error('Markup nesting limit')
    if(node.type==='text'){out+=node.data;return}
    const n=node.name
    if(['script','style','head','template','iframe','svg','object','nav','form','noscript'].includes(n))return
    const block=/^(p|section|article|h[1-6]|div|blockquote|tr|pre|br|li|hr)$/.test(n)
    if(block)out+='\n'
    if(n==='li')out+='* '
    if(n==='img')out+=node.attribs.alt||''
    for(const child of node.children||[])walk(child,depth+1)
    if(n==='a'&&/^https?:\/\/[^\s]+$/i.test(node.attribs.href))out+=' <'+node.attribs.href+'>'
    if(block)out+='\n'
  }
  walk(first(root,'article')||first(root,'body')||root)
  return clean(out).replace(/\n[ \n]*/g,'\n\n').trim()
}
function issue(root){
  const items=[...all(root,'item'),...all(root,'entry')].slice(0,100)
  if(!items.length)throw Error('No RSS or Atom entries')
  return items.map((e,i)=>{
    const title=clean(val(e,'title')||'Article '+(i+1)).slice(0,180)
    const url=val(e,'link')||first(e,'link')?.attribs.href||''
    const body=['content:encoded','content','description','summary'].map(n=>val(e,n)).find(Boolean)||''
    return {title,key:clean(val(e,'guid')||val(e,'id')||url||title).slice(0,512),
      text:clean(title+'\n\n'+html(body)+(/^https?:\/\//i.test(url)?'\n\n'+url:''))}
  })
}
async function archive(data,book){
  const zip=await yauzl.fromBufferPromise(data,{autoClose:false,strictFileNames:true})
  const files=new Map()
  let size=0
  try{
    for await(const entry of zip.eachEntry()){
      const n=entry.fileName
      if(files.size>=1000||entry.isEncrypted()||files.has(n)||n.includes('\\'))throw Error('Unsupported archive')
      files.set(n,entry)
    }
    async function read(n){
      const entry=files.get(n)
      if(!entry||entry.uncompressedSize>2097152||(size+=entry.uncompressedSize)>8388608)throw Error('Missing or oversized chapter')
      const parts=[]
      for await(const b of await zip.openReadStreamPromise(entry))parts.push(b)
      return Buffer.concat(parts)
    }
    const sections=[]
    if(book){
      const container=xml(String(await read('META-INF/container.xml')))
      const path=first(container,'rootfile')?.attribs['full-path']
      const opf=xml(String(await read(path)))
      const manifest=new Map(all(opf,'item').map(e=>[e.attribs.id,e.attribs.href]))
      for(const e of all(opf,'itemref')){
        const href=manifest.get(e.attribs.idref)
        if(!href)continue
        const name=posix.join(posix.dirname(path),decodeURIComponent(href.split('#')[0]))
        const markup=String(await read(name)),tree=parseDocument(markup)
        const title=clean(val(tree,'h1')||val(tree,'h2')||val(tree,'title')||name)
        sections.push({title,text:html(markup)})
      }
    }else{
      for(const name of files.keys()){
        if(!supported.test(name)||/\.(epub|zip|rss|xml|atom)$/i.test(name))continue
        sections.push(...await parse(name,await read(name)))
      }
    }
    if(!sections.length)throw Error('No readable chapters')
    return sections
  }finally{zip.close()}
}
export async function parse(name,bytes){
  const data=Buffer.from(bytes)
  if(data.length>8388608)throw Error('8 MiB source limit')
  if(/\.(epub|zip)$/i.test(name))return archive(data,/\.epub$/i.test(name))
  const art=/\.(ans|ansi)$/i.test(name)
  let text=data.toString()
  if(art||text.includes('\ufffd'))text=decodeCP437(data)
  if(/\.(rss|atom|xml)$/i.test(name))return issue(xml(text))
  if(/\.(md|markdown)$/i.test(name))text=html(marked.parse(text))
  if(/\.html?$/i.test(name))text=html(text)
  if(art){
    // Read only the bounded width hint. Never execute control sequences.
    const meta=data.subarray(-128)
    const sauce=meta.length===128&&meta.toString('ascii',0,7)==='SAUCE00'&&meta[94]===1&&meta[95]<=1
    const width=sauce?meta.readUInt16LE(96):0
    if(sauce)text=decodeCP437(data.subarray(0,-128))
    return [{title:clean(name),text:text.split('\x1a')[0],art,artWidth:width>=1&&width<=300?width:80}]
  }
  return [{title:clean(name),text:clean(text),art}]
}
