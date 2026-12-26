import {readdir,readFile,lstat,writeFile,rename,mkdir} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {createHash} from 'node:crypto'
import {supported,clean,parse} from './formats.js'

export const key=str=>createHash('sha256').update(str).digest('hex').slice(0,24)
export const file=(name,load,id=name)=>({id:key(id),name:clean(name).replace(/\n/g,' '),load,feed:/\.(rss|xml|atom)$/i.test(name)})
export async function disk(path,id=path){
  const info=await lstat(path)
  if(!info.isFile()||info.size>8388608||!supported.test(path))return
  return {...file(basename(path),async()=>{
    const stat=await lstat(path)
    if(!stat.isFile()||stat.size>8388608)throw Error('File changed')
    return readFile(path)
  },id),stamp:Math.floor(info.mtimeMs)}
}
export async function shelf(dir){
  if(!dir)return []
  const out=[]
  for(const n of (await readdir(dir)).sort().slice(0,256)){
    if(!supported.test(n))continue
    const entry=await disk(join(dir,n))
    if(entry)out.push(entry)
  }
  return out
}
export async function refresh(dir,label,url){
  if(!/^[\w -]{1,50}$/.test(label))throw Error('Choose a simple feed name')
  const u=new URL(url)
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw Error('Use HTTPS')
  const response=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error('Feed request failed')
  const chunks=[]
  let size=0
  for await(const b of response.body){
    if((size+=b.length)>2097152)throw Error('Feed exceeds 2 MiB')
    chunks.push(b)
  }
  const data=Buffer.concat(chunks)
  await parse('feed.xml',data)
  await mkdir(dir,{recursive:true})
  const path=join(dir,label+'.rss')
  const prev=await readFile(path).catch(()=>null)
  if(prev?.equals(data))return
  const tmp=path+'.'+process.pid+'.tmp'
  await writeFile(tmp,data,{flag:'wx',mode:0o600})
  await rename(tmp,path)
}
