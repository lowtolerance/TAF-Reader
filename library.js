import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
import {file,disk,shelf,refresh} from './sources.js'

export async function library(args=process.argv.slice(2),dir=process.env.TAF_READER_HOME||join(homedir(),'.taf-reader')){
  const cache=join(dir,'feeds'),path=join(dir,'state.json')
  await mkdir(cache,{recursive:true,mode:0o700})
  const state=JSON.parse(await readFile(path,'utf8').catch(e=>{if(e.code==='ENOENT')return '{}';throw e}))
  state.items??={}
  state.sources??=[]
  const save=async()=>{
    const tmp=path+'.'+process.pid
    await writeFile(tmp,JSON.stringify(state),{mode:0o600})
    await rename(tmp,path)
  }
  if(args[0]==='--subscribe'){
    const [,name,url]=args
    await refresh(cache,name,url)
    state.sources=state.sources.filter(x=>x.name!==name).concat({name,url})
    await save()
    args=[]
  }
  if(args[0]==='--refresh'){
    for(const {name,url} of state.sources)await refresh(cache,name,url)
    args=[]
  }
  state.paths=[...new Set([...args.map(p=>resolve(p)),...(state.paths||[])])].slice(0,128)
  const entries=[]
  for(const path of state.paths){
    const e=await disk(path).catch(()=>null)
    if(e)entries.push(e)
  }
  entries.push(...await shelf(cache))
  if(!entries.length)entries.push(file('Start here.txt',async()=>Buffer.from('TAF-Reader\n\nPass files to npm start -- book.epub notes.md\nSubscribe with npm start -- --subscribe Daily https://example.org/feed.xml\nRefresh cached feeds with npm start -- --refresh\n\nPress ? for controls.')))
  return {entries,state,save}
}
