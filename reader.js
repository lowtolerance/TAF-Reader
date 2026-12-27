import {DocumentView} from './view.js'
import {parse,clean} from './formats.js'
import {key} from './sources.js'
import {clip,measure} from './vendor/src/term/measure.js'

const themes=[[7,0,11],[0,7,1],[14,0,6]]
const clamp=(n,max)=>Math.max(0,Math.min(n,max))
export async function reader(ui){
  const {library:lib,read}=ui.services
  const {state,entries}=lib
  const pointer=read||ui.capabilities?.pointer===false?null:ui.openPointer?.()
  let revision=0,layout='',mode='shelf',index=0,queued=false,doc,sections,part=0,view,meta
  let query='',prompt='',value='',notice='',focus=false,select=null,help=false
  const record=e=>state.items[e.id]??={marks:[],seen:[]}
  const rows=()=>mode==='contents'?sections:entries.filter(e=>!queued||record(e).queue)
  const remember=()=>{
    if(!view)return
    meta.part=part
    meta.anchor=view.anchor
    meta.last=sections[part].key?key(sections[part].key):null
  }
  function open(n,offset=0){
    const next=new DocumentView(sections[n],offset,ui.capabilities?.encoding)
    next.layout(Math.max(40,ui.cols))
    part=n;view=next
    mode='read';select=null;query=''
    if(doc.feed){
      const id=key(sections[n].key)
      meta.seen=[id,...meta.seen.filter(x=>x!==id)].slice(0,100)
    }
    remember()
  }
  async function load(e){
    const result=lib.parse?await lib.parse(e):await parse(e.name,await e.load())
    view=null;doc=e;sections=result;meta=record(e)
    meta.stamp=e.stamp
    const found=sections.findIndex(x=>x.key&&key(x.key)===meta.last)
    part=found>=0?found:clamp(meta.part||0,sections.length-1)
    if(e.feed){mode='contents';index=0;view=null}
    else open(part,meta.anchor||0)
  }
  function back(){
    remember()
    if(mode==='read'&&sections.length>1){mode='contents';index=part}
    else{mode='shelf';view=null;index=Math.max(0,rows().indexOf(doc))}
  }
  function excerpt(h){
    const a=select??view.anchor,b=select===null?(view.rows[view.top+h]?.start??view.text.length):view.anchor
    return view.text.slice(Math.min(a,b),Math.max(a,b)).slice(0,32000)
  }
  function find(again){
    for(let n=0;n<sections.length;n++){
      const idx=(part+n)%sections.length
      const v=n?new DocumentView(sections[idx],0,ui.capabilities?.encoding):view
      if(n)v.layout(view.width)
      if(v.find(query,again&&!n,false)){
        if(n){const q=query;open(idx,v.anchor);query=q}
        return
      }
    }
    if(again&&view.find(query))return
    notice='No match'
  }
  try{
    if(lib.initial)try{await load(lib.initial)}catch{notice='Unable to open title'}
    while(true){
      const {screen:b,cols:w,rows:h}=ui
      const small=w<40||h<10,reading=mode==='read',list=rows()
      const [fg,bg,accent]=themes[state.theme||0]
      const pad=reading&&!view.colors?Math.min(state.margin||0,Math.floor((w-24)/2)):0
      const y0=focus&&reading?0:2,height=Math.max(1,h-y0-(focus&&reading?1:2))
      const profile={encoding:ui.capabilities?.encoding??'utf8',width:'grapheme'}
      const put=(x,y,s,color=fg,back=bg)=>b.put(x,y,clip(measure(clean(s).replace(/\n/g,' '),profile),Math.max(0,w-x)),{fg:color,bg:back})
      const bar=(y,s)=>{b.fill(0,y,w,1,' ',{bg:accent});put(0,y,' '+s,0,accent)}
      index=clamp(index,list.length-1)
      const top=Math.max(0,index-height+1)
      const buttons=reading?['Back','Find','Mark','Index','Style','Help']:['Back','Open','Queue','Filter','Style','Help']
      const step=Math.floor(w/buttons.length)
      b.clear();b.hideCursor()
      if(small)put(0,0,'Resize to 40x10 or Q')
      else{
        b.fill(0,0,w,h,' ',{bg})
        if(y0){
          bar(0,'TAF / READER    '+(mode==='shelf'?(queued?'QUEUE':'BOOKSHELF'):doc.name))
          put(1,1,reading?sections[part].title:mode==='contents'?'CONTENTS   * unread':'Enter opens    + queued    * updated    ? help',accent)
        }
        if(reading){
          view.layout(w-2*pad)
          view.rows.slice(view.top,view.top+height).forEach(({line,start,end},j)=>{
            if(view.colors){
              const colors=view.colors[view.top+j]
              for(let x=0;x<w&&x+view.pan<line.length;x++){
                const [f,g]=colors?.[x+view.pan]||[7,0]
                b.put(x,y0+j,line[x+view.pan],{fg:f,bg:g})
              }
            }else put(pad,y0+j,line,start<=view.anchor&&view.anchor<end&&query?accent:fg)
          })
          if(!focus)put(1,h-2,notice||((part+1)+'/'+sections.length+'   Line '+(view.top+1)+'/'+view.rows.length+'   '+(select!==null?'Selecting':meta.marks.length+' marks')),accent)
        }else{
          if(!list.length)put(1,3,'No titles here. Press F to change filter.')
          list.slice(top,top+height).forEach((e,j)=>{
            const active=top+j===index
            const label=mode==='contents'?((e.key&&!meta.seen.includes(key(e.key))?'* ':'  ')+e.title):
              ((record(e).queue?'+ ':'  ')+(e.stamp&&record(e).stamp!==e.stamp?'* ':'  ')+(record(e).sub?'[following] ':'')+e.name)
            if(active)b.fill(0,j+y0,w,1,' ',{bg:accent})
            put(1,j+y0,label,active?0:fg,active?accent:bg)
          })
          put(1,h-2,notice||list.length+' entries    S follow updates    Q back',accent)
        }
        if(!focus||!reading)buttons.forEach((v,j)=>put(j*step,h-1,v.slice(0,step),bg,accent))
        if(prompt)bar(h-1,(prompt+' > '+value+'_').slice(2-w))
        if(help){
          const lines=['READER    ? close','Arrows / PgUp / PgDn / Home / End','Q back   F filter queue   Space queue','S follow   T theme   M margin   F focus','/ search   N next   C contents   [ ] chapter','B bookmark   A annotate   J next mark','V start selection, move, V clear','W save page/selection to Write   P share','D download shared title to Commander']
          b.fill(0,0,w,h,' ',{bg:1})
          lines.slice(0,lib.exchange?lines.length:7).forEach((l,i)=>put(1,i,l,15,1))
        }
      }
      const now=[w,h,mode,index,part,focus,help,queued,prompt,pad,reading?view.top:top].join('/')
      if(now!==layout){layout=now;revision++}
      if(pointer)pointer.flush(revision);else ui.flush()
      const e=read?await read():pointer?await pointer.read():{key:await ui.key()}
      if(!e)continue
      const k=e.key||e
      let c=k.ch?.toLowerCase()||k.name
      if(e.action&&(ui.cols!==w||ui.rows!==h||e.revision!=null&&e.revision!==revision))continue
      if(help){if(c==='?'||c==='escape'||c==='q'||e.action==='press')help=false;continue}
      if(e.action){
        if(prompt||small)continue
        if(e.action==='wheel')c=e.deltaRows>0?'down':'up'
        else if(e.action!=='press'||e.button!==0)continue
        else if(e.row===h-1&&(!reading||!focus))c=(reading?['q','/','b','c','t','?']:['q','enter',' ','f','t','?'])[Math.floor(e.col/step)]
        else if(e.row>=y0&&e.row<y0+height){
          if(reading){view.move(e.row-y0);continue}
          const row=top+e.row-y0
          if(row>=list.length)continue
          c=row===index?'enter':null;index=row
        }
      }
      if(!c||c==='refresh'||c==='resize')continue
      notice=''
      try{
        if(prompt){
          if(c==='escape')prompt=''
          else if(c==='backspace')value=value.slice(0,-1)
          else if(c==='enter'){
            const p=prompt;prompt=''
            if(value&&p==='Find'){query=value;find(false)}
            else if(value&&p==='Note'){meta.marks.push({part,offset:view.anchor,note:value});notice='Note saved'}
          }else if(k.name==='char'&&value.length<120)value+=k.ch
          continue
        }
        if(c==='q'||c==='escape'){
          if(mode==='shelf'||small)return
          back();await lib.save();continue
        }
        if(small)continue
        if(c==='?'){help=true;continue}
        if(c==='t'){state.theme=((state.theme||0)+1)%themes.length;continue}
        const move={up:-1,down:1,pageup:-height,pagedown:height,home:-Infinity,end:Infinity}[c]
        if(move){if(reading)view.move(move);else index=clamp(index+move,list.length-1);continue}
        if(!reading){
          const item=list[index]
          if(c==='f'&&mode==='shelf'){queued=!queued;index=0}
          if(!item)continue
          if(c==='enter'){
            if(mode==='shelf')await load(item)
            else open(index,index===meta.part?meta.anchor:0)
          }else if(mode==='shelf'){
            const r=record(item)
            if(c===' ')r.queue=!r.queue
            if(c==='s'){r.sub=!r.sub;r.stamp=item.stamp;notice=r.sub?'Following updates':'Unfollowed'}
            if(c==='d'&&lib.download)notice=await lib.download(item)
          }
          continue
        }
        if(c==='f')focus=!focus
        if(c==='m')state.margin=((state.margin||0)+2)%10
        if(c==='left'||c==='right')view.pan=clamp(view.pan+(c==='left'?-4:4),Math.max(0,80-w))
        if(c==='c'){remember();mode='contents';index=part}
        if(c==='['||c===']')open(clamp(part+(c==='['?-1:1),sections.length-1))
        if(c==='/'){prompt='Find';value=''}
        if(c==='n'&&query)find(true)
        if(c==='v')select=select===null?view.anchor:null
        if(c==='b'||c==='a'){
          if(meta.marks.length>=64){notice='64 mark limit';continue}
          if(c==='a'){prompt='Note';value=''}
          else{meta.marks.push({part,offset:view.anchor});notice='Bookmarked'}
        }
        if(c==='j'&&meta.marks.length){
          meta.mark=((meta.mark??-1)+1)%meta.marks.length
          const m=meta.marks[meta.mark]
          open(clamp(m.part,sections.length-1),m.offset);notice=m.note||'Bookmark '+(meta.mark+1)
        }
        if((c==='w'||c==='p')&&lib.exchange)notice=await lib.exchange(c,doc.name,excerpt(height))
      }catch{notice='Unable to open or save. Check format, access and limits.'}
    }
  }finally{pointer?.close();remember();await lib.save()}
}
