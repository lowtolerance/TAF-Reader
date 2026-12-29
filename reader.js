import {styleBars} from './chrome.js'
import {DocumentView} from './view.js'
import {parse,clean} from './formats.js'
import {key} from './sources.js'
import {clip,measure} from './vendor/src/term/measure.js'

const themes=[[7,0,11],[0,7,1],[14,0,6]]
const clamp=(n,max)=>Math.max(0,Math.min(n,max))
// Keep pointer hit targets and the keyboard legends on the same layout.
const bars={
  shelf:[['Back','q'],['Open','enter'],['Queue',' '],['Filter','f'],['Style','t'],['Help','?']],
  contents:[['Back','q'],['Open','enter'],['Marks','k'],['Style','t'],['Help','?']],
  read:[['Back','q'],['Find','/'],['+Mark','b'],['Marks','k'],['Index','c'],['Style','t'],['Help','?']],
  marks:[['Back','q'],['Open','enter'],['Edit','e'],['Delete','x'],['Style','t'],['Help','?']]
}
export async function reader(ui){
  const {library:lib,read}=ui.services
  const {state,entries}=lib
  const pointer=read||ui.capabilities?.pointer===false?null:ui.openPointer?.()
  let revision=0,layout='',mode='shelf',index=0,queued=false,doc,sections,part=0,view,meta
  let query='',prompt='',value='',notice='',focus=false,select=null,help=false
  const record=e=>state.items[e.id]??={marks:[],seen:[]}
  let markOrigin,chapterIds
  const rows=()=>mode==='contents'?sections:mode==='marks'?meta.marks:mode==='read'?[]:entries.filter(e=>!queued||record(e).queue)
  function bookmark(note){
    const mark={part,offset:view.anchor}
    if(note)mark.note=note
    if(sections[part].key)mark.article=key(sections[part].key)
    meta.marks.push(mark)
    notice=note?'Note saved':'Bookmarked'
  }
  const target=m=>m.article?(chapterIds.get(m.article)??-1):sections[m.part]?m.part:-1
  function labelMark(m){
    const n=target(m)
    const title=n<0?'Unavailable':sections[n].title
    return (n<0?'! ': (n+1)+' @'+m.offset+' ')+(m.note?m.note+' / ':'')+title
  }
  function jump(i){
    const m=meta.marks[i],n=target(m)
    if(n<0){notice='Article or chapter unavailable';return}
    open(n,m.offset)
    meta.mark=i
    notice=m.note||'Bookmark '+(i+1)
  }
  const remember=()=>{
    if(!view)return
    meta.part=part
    meta.anchor=view.anchor
    meta.last=sections[part].key?key(sections[part].key):null
  }
  function open(n,offset=0){
    const next=new DocumentView(sections[n],offset,ui.capabilities?.encoding)
    next.layout(Math.max(32,ui.cols))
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
    chapterIds=new Map()
    sections.forEach((x,i)=>{
      if(!x.key)return
      const id=key(x.key)
      chapterIds.set(id,chapterIds.has(id)?-1:i)
    })
    const found=chapterIds.get(meta.last)??-1
    part=found>=0?found:clamp(meta.part||0,sections.length-1)
    if(e.feed){
      if(meta.last&&found<0)meta.anchor=0
      meta.part=part
      mode='contents';index=0
    }
    else open(part,meta.anchor||0)
  }
  function back(){
    if(mode==='marks'){mode=markOrigin.mode;index=markOrigin.index;return}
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
      const small=w<32||h<10,reading=mode==='read',marks=mode==='marks',list=rows()
      const [fg,bg,accent]=themes[state.theme||0]
      const pad=reading&&!view.colors?Math.min(state.margin||0,Math.floor((w-24)/2)):0
      const y0=focus&&reading?0:2,height=Math.max(1,h-y0-(focus&&reading?1:2))
      const profile={encoding:ui.capabilities?.encoding??'utf8',width:'grapheme'}
      const put=(x,y,s,color=fg,back=bg)=>b.put(x,y,clip(measure(clean(s).replace(/\n/g,' '),profile),Math.max(0,w-x)),{fg:color,bg:back})
      const bar=(y,s)=>{b.fill(0,y,w,1,' ',{bg:accent});put(0,y,' '+s,0,accent)}
      index=clamp(index,list.length-1)
      const top=Math.max(0,index-height+1)
      const buttons=bars[mode]
      const step=Math.floor(w/buttons.length)
      b.clear();b.hideCursor()
      if(small)put(0,0,prompt?'Esc cancel / Resize 32x10':'Q exit / Resize 32x10')
      else{
        b.fill(0,0,w,h,' ',{bg})
        if(y0){
          bar(0,'TAF / READER    '+(mode==='shelf'?(queued?'QUEUE':'BOOKSHELF'):doc.name))
          put(1,1,reading?sections[part].title:marks?'BOOKMARKS AND NOTES   '+list.length+'/64':mode==='contents'?'CONTENTS   * unread   K marks':'Enter opens    + queued    * updated',accent)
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
          if(!list.length)put(1,3,marks?'B bookmarks a page. A adds a note.':'No titles here. Press F to change filter.')
          list.slice(top,top+height).forEach((e,j)=>{
            const active=top+j===index
            const label=marks?labelMark(e):mode==='contents'?((e.key&&!meta.seen.includes(key(e.key))?'* ':'  ')+e.title):
              ((record(e).queue?'+ ':'  ')+(e.stamp&&record(e).stamp!==e.stamp?'* ':'  ')+(record(e).sub?'[following] ':'')+e.name)
            if(active)b.fill(0,j+y0,w,1,' ',{bg:accent})
            put(1,j+y0,label,active?0:fg,active?accent:bg)
          })
          put(1,h-2,notice||(marks?'Enter jump   E edit   X delete   Q back':list.length+' entries    '+(mode==='shelf'?'S follow updates':'K marks')+'    Q back'),accent)
        }
        if(!focus||!reading)buttons.forEach(([label],j)=>put(j*step,h-1,label.slice(0,step),bg,accent))
        if(prompt)bar(h-1,(prompt+' > '+value+'_').slice(2-w))
        if(help){
          const lines=['READER    ? close','Arrows / PgUp / PgDn / Home / End','Q back   F filter queue   Space queue','S follow   T theme   M margin   F focus','/ find  N next  C contents  [ ] chapter','B bookmark   A annotate   J next mark','K marks   E edit note   X remove mark','V start selection, move, V clear']
          if(lib.exchange)lines.push('W to Write   P share selection or page')
          if(lib.download)lines.push('D download shared title to Commander')
          b.fill(0,0,w,h,' ',{bg:1})
          lines.forEach((l,i)=>put(1,i,l,15,1))
        }
      }
      const now=[w,h,mode,index,part,focus,help,queued,prompt,pad,list.length,reading?view.top:top].join('/')
      if(now!==layout){layout=now;revision++}
      if(!state.theme) styleBars(ui, focus&&reading ? [h-1] : [0,h-1])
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
        else if(e.row===h-1&&(!reading||!focus))c=buttons[Math.floor(e.col/step)]?.[1]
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
          else if(small||ui.cols!==w||ui.rows!==h)continue
          else if(c==='backspace')value=value.slice(0,measure(value,profile).at(-1)?.start??0)
          else if(c==='enter'){
            const p=prompt;prompt=''
            if(value&&p==='Find'){query=value;find(false)}
            else if(value&&p==='Note')bookmark(value)
            else if(p==='Edit note'){
              if(value)list[index].note=value
              else delete list[index].note
              notice=value?'Note saved':'Note cleared. Bookmark kept.'
            }else if(p==='Delete mark? Type YES'){
              if(value==='YES'){
                list.splice(index,1)
                if(meta.mark>=index)meta.mark--
                notice='Mark deleted'
              }else notice='Kept mark'
            }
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
        if(c==='k'&&(reading||mode==='contents')){
          markOrigin={mode,index};mode='marks';index=meta.mark??0
          continue
        }
        const move={up:-1,down:1,pageup:-height,pagedown:height,home:-Infinity,end:Infinity}[c]
        if(move){if(reading)view.move(move);else index=clamp(index+move,list.length-1);continue}
        if(!reading){
          const item=list[index]
          if(c==='f'&&mode==='shelf'){queued=!queued;index=0}
          if(!item)continue
          if(marks){
            if(c==='enter')jump(index)
            if(c==='e'){prompt='Edit note';value=item.note||''}
            if(c==='x'){prompt='Delete mark? Type YES';value=''}
          }else if(c==='enter'){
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
        if(c==='left'||c==='right')view.pan=clamp(view.pan+(c==='left'?-4:4),Math.max(0,(view.artWidth??80)-w))
        if(c==='c'){remember();mode='contents';index=part}
        if(c==='['||c===']')open(clamp(part+(c==='['?-1:1),sections.length-1))
        if(c==='/'){prompt='Find';value=''}
        if(c==='n'&&query)find(true)
        if(c==='v')select=select===null?view.anchor:null
        if(c==='b'||c==='a'){
          if(meta.marks.length>=64){notice='64 mark limit';continue}
          if(c==='a'){prompt='Note';value=''}
          else bookmark()
        }
        if(c==='j'&&meta.marks.length){
          const start=(meta.mark??-1)+1
          const next=meta.marks.findIndex((_,i)=>target(meta.marks[(start+i)%meta.marks.length])>=0)
          if(next<0)notice='No available bookmarks'
          else jump((start+next)%meta.marks.length)
        }
        if((c==='w'||c==='p')&&lib.exchange)notice=await lib.exchange(c,doc.name,excerpt(height))
      }catch{notice='Unable to open or save. Check format, access and limits.'}
    }
  }finally{pointer?.close();remember();await lib.save()}
}
