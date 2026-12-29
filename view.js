import {measure} from './vendor/src/term/measure.js'

// Interpret a bounded variable-width ANSI canvas. Never forward escape sequences.
function canvas(raw,columns){
  const artWidth=Number.isInteger(columns)&&columns>0&&columns<=300?columns:80
  const lines=[],colors=[]
  let x=0,y=0,fg=7,bg=0,bold=0
  const palette=[0,4,2,6,1,5,3,7]
  for(const [token,params,cmd] of raw.matchAll(/\x1b\[([0-9;?]*)([A-Za-z])|[\s\S]/g)){
    if(cmd){
      const a=params.split(';').map(Number),n=a[0]||1
      if(cmd==='m')for(const v of a){
        if(!v){fg=7;bg=bold=0}
        if(v===1)bold=8
        if(v===22)bold=0
        if(v>=30&&v<=37)fg=palette[v-30]
        if(v>=40&&v<=47)bg=palette[v-40]
        if(v>=90&&v<=97)fg=8+palette[v-90]
      }
      if(cmd==='H'||cmd==='f'){y=n-1;x=(a[1]||1)-1}
      if(cmd==='A')y-=n
      if(cmd==='B')y+=n
      if(cmd==='C')x+=n
      if(cmd==='D')x-=n
      if(cmd==='J'&&n===2){lines.length=colors.length=x=y=0}
      x=Math.max(0,Math.min(artWidth-1,x));y=Math.max(0,y)
    }else if(token==='\n'){y++;x=0}
    else if(token==='\r')x=0
    else if(token>=' '&&token!=='\x7f'){
      if(x>=artWidth){y++;x=0}
      if(y>=4096)throw Error('Artwork exceeds 4096 rows')
      lines[y]??=Array(artWidth).fill(' ')
      colors[y]??=[]
      lines[y][x]=token
      colors[y][x++]=[fg|bold,bg]
    }
  }
  return {artWidth,text:Array.from({length:lines.length},(_,i)=>lines[i]?.join('')||'').join('\n'),colors}
}

export class DocumentView{
  constructor(section,anchor=0,encoding='utf8'){
    this.encoding=encoding
    Object.assign(this,section.art?canvas(section.text,section.artWidth):{text:section.text})
    this.anchor=anchor
    this.width=0
    this.pan=0
  }
  layout(width){
    width=Math.max(4,width)
    if(this.width===width)return
    this.width=width
    if(this.colors)this.pan=Math.min(this.pan,Math.max(0,this.artWidth-width))
    this.rows=[]
    let start=0
    for(const line of this.text.split('\n')){
      if(!line||this.colors)this.rows.push({start,line})
      else{
        // Wrap by actual displayed cells but retain the original UTF-16
        // offsets for searching, selection and saved reading positions.
        const runs=measure(line,{encoding:this.encoding,width:'grapheme'})
        for(let i=0;i<runs.length;){
          let j=i,space=-1,w=0
          while(j<runs.length&&w+runs[j].cells<=width){
            w+=runs[j].cells
            if(runs[j++].display===' ')space=j
          }
          if(j<runs.length&&space>i)j=space
          const first=start+runs[i].start
          this.rows.push({start:first,end:start+runs[j-1].end,line:runs.slice(i,j).map(r=>r.display).join('')})
          i=j
        }
      }
      start+=line.length+1
      if(this.rows.length>250000)throw Error('Document exceeds row limit')
    }
    this.seek(this.anchor)
  }
  seek(offset){
    this.anchor=Math.max(0,Math.min(this.text.length,offset))
    let lo=0,hi=this.rows.length
    while(lo+1<hi){
      const mid=(lo+hi)>>1
      if(this.rows[mid].start<=this.anchor)lo=mid
      else hi=mid
    }
    this.top=lo
  }
  move(delta){
    this.seek(this.rows[Math.max(0,Math.min(this.rows.length-1,this.top+delta))].start)
  }
  find(q,again=false,wrap=true){
    if(!q)return false
    const match=new RegExp(q.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'giu')
    // Unicode regexes round a low surrogate back to the start of its pair.
    // Skip the entire code point or Next can repeat the same result forever.
    match.lastIndex=again?this.anchor+(this.text.codePointAt(this.anchor)>0xffff?2:1):0
    const result=match.exec(this.text)||(wrap&&match.exec(this.text))
    if(!result)return false
    this.seek(result.index)
    return true
  }
}
