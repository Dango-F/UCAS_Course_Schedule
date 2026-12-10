// Geometry is published when course data, layout or display preferences change.
// Android owns page content, vertical scrolling and every horizontal frame.
export function bindAndroidWeekLayer(root, notify, push, grid, firstDraw, action, inputReady) {
  const doc=root.ownerDocument, strip=root.querySelector('.week-strip')
  let weekData=[]
  const token='week'+Date.now().toString(36)+Math.random().toString(36).slice(2)
  const ancestors=[]
  for (let el=root;el;el=el.parentElement) ancestors.push(el)
  const style=doc.createElement('style')
  // A WebView backdrop filter samples its own surface. Keep the timetable
  // painted behind the lenses only, with room for their displacement maps.
  // A mask preserves hit testing for long presses on the source template.
  style.textContent='.native-week-clear{background-color:transparent!important;background-image:none!important}.native-week-clear .week-pager{-webkit-mask-image:var(--week-optical-mask);mask-image:var(--week-optical-mask);background:#fff}.native-week-clear .week-strip{transform:translate3d(var(--week-optical-offset,0%),0,0)}'
  style.textContent += '.native-week-clear[data-glass-enabled="false"]:not(.native-editing) .week-pager{opacity:0;mask-image:none;-webkit-mask-image:none}'
  doc.head.appendChild(style)
  let command, ready=false, frame=0, timer, visible=false, cache='', layoutKey=''
  const published=new Map(), scenes=new Map()
  let opticalWeek,maskKey,issuedRevision,profile
  function alignOptics(){
    if(root.dataset.glassEnabled==='false')return
    const origin=Number(strip.dataset.origin)
    if(Number.isFinite(opticalWeek)&&Number.isFinite(origin)){
      root.style.setProperty('--week-optical-offset',(origin-opticalWeek)*100+'%')
    }
  }
  function updateOpticalWindow(rect,nav,edit){
    const coords=nav?[nav.left-rect.left,nav.top-rect.top,nav.width,nav.height]:[0,0,0,0]
    const key=[rect.width,rect.height,...coords,edit?.left,edit?.top,edit?.width,edit?.height].join('/')
    if(key===maskKey)return
    maskKey=key
    const [x,y,w,h]=coords
    const bleed=16
    const selection=edit ? '<rect x="'+(edit.left-rect.left)+'" y="'+(edit.top-rect.top)+'" width="'+edit.width+'" height="'+edit.height+'" rx="8" fill="white"/>' : ''
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+rect.width+'" height="'+rect.height+'">'+selection+(nav?'<rect x="'+(x-bleed)+'" y="'+(y-bleed)+'" width="'+(w+2*bleed)+'" height="'+(h+2*bleed)+'" rx="'+(h/2+bleed)+'" fill="white"/>':'')+'</svg>'
    root.style.setProperty('--week-optical-mask',nav||edit?'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")':'linear-gradient(transparent,transparent)')
  }
  const expose=on=>{
    ancestors.forEach(el=>el.classList.toggle('native-week-clear',on))
    if(on)strip.setAttribute('aria-hidden','true');else strip.removeAttribute('aria-hidden')
  }
  function queue(){if(!frame)frame=requestAnimationFrame(send)}
  function send(){
    frame=0
    if(!command||!root.isConnected)return
    const rect=root.getBoundingClientRect(),nav=doc.querySelector('.liquid-nav .glass-bar')?.getBoundingClientRect()
    const glass=root.dataset.glassEnabled!=='false'
    const edit=strip.querySelector('.grid-drag-selection')
    root.classList.toggle('native-editing',!!edit)
    if(glass||edit)updateOpticalWindow(rect,glass?nav:null,edit?.getBoundingClientRect())
    else if(root.style.getPropertyValue('--week-optical-offset'))root.style.removeProperty('--week-optical-offset')
    alignOptics()
    // Keep previously drawn pages when the tab uses visibility/content-visibility
    // to park the DOM. Its row boxes can exist even when all text is hidden.
    const measurable=root.dataset.visible==='true' &&
      getComputedStyle(root).visibility==='visible' && rect.width>0 && rect.height>0
    const signature=[rect.width,rect.height,root.dataset.viewMode,getComputedStyle(root).getPropertyValue('--grid-heading-gap')].join('/')
    if(measurable && signature!==layoutKey){scenes.clear();layoutKey=signature}
    const present=new Set()
    const pages={}
    const gap=parseFloat(getComputedStyle(root).getPropertyValue('--grid-heading-gap')) || 0
    const scale=devicePixelRatio*(window.visualViewport?.scale || 1)
    for (const data of weekData) {
      const w=data.week
      present.add(w)
      if (!measurable) continue
      const payload={...data,width:rect.width,scale,gap,quiet:root.dataset.quiet==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches}
      const key=JSON.stringify(payload)
      if (scenes.get(w)!==key) scenes.set(w,key)
      if (!ready || published.get(w)!==key) pages[w]=payload
    }
    for(const w of scenes.keys())if(!present.has(w)){scenes.delete(w);published.delete(w)}
    visible=measurable && scenes.has(Number(root.dataset.currentWeek))
    // Renderjs can receive the new command before Vue has mounted its approach pages.
    // A layout or child mutation queues another send as soon as the pages exist.
    const positionReady=issuedRevision===command.revision || (measurable && !command.approach?.some(week=>!scenes.has(week)))
    const data=JSON.stringify({token,glass,quiet:root.dataset.quiet==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches,interactive:root.dataset.interactive!=='false'&&!edit,available:Array.from(present),visible,grid:root.dataset.viewMode==='grid',week:command.week,revision:command.revision,smooth:command.smooth,positionReady,
      left:rect.left,top:rect.top,width:rect.width,height:rect.height,cssWidth:window.innerWidth,pixelScale:devicePixelRatio*(window.visualViewport?.scale || 1),
      count:Number(root.dataset.totalWeeks),today:Number(root.dataset.todayWeek),epochMonday:Number(root.dataset.epochMonday),
      nav:nav?[nav.left-rect.left,nav.top-rect.top,nav.right-rect.left,nav.bottom-rect.top]:null})
    if(data!==cache||!ready||Object.keys(pages).length){
      cache=data
      const message=JSON.parse(data)
      message.pages=pages
      if(profile && positionReady) message.preparation={week:command.week,sceneMs:profile.sceneMs,totalMs:performance.now()-profile.start,sentAt:Date.now()}
      push(JSON.stringify(message))
      if(positionReady){
        issuedRevision=command.revision
        profile=null
      }
      if(ready)for(const key of Object.keys(pages))published.set(Number(key),scenes.get(Number(key)))
    }
    if(!visible)expose(false)
    if(!ready){clearTimeout(timer);timer=setTimeout(queue,450)}
  }
  window.__nativeWeeks={token,
    canEdit(w,x,y){return visible && root.dataset.motionPhase!=='settling' && !!grid()?.editHit(w,x,y)},
    beginEdit(w,x,y){grid()?.beginNativeEdit(w,x,y)},
    moveEdit(x,y){grid()?.moveNativeEdit(x,y)},
    endEdit(){grid()?.endNativeEdit()},
    cancelEdit(){grid()?.cancelNativeEdit()},
    optics(week){opticalWeek=week;alignOptics()},
    ready(){ready=true;cache="";published.clear();queue()},
    presented(){root.classList.add('native-has-drawn');if(firstDraw){firstDraw();firstDraw=null}},
    displayed(interactive){
      expose(ready&&visible)
      if(interactive && visible && inputReady){inputReady();inputReady=null}
    },
    action,
    scrolled(w,top){const node=strip.querySelector('.week-panel-content[data-week="'+w+'"] [data-calendar-view="active"] .scroll-viewport');if(node)node.scrollTop=top},
    selected(week,revision){if(command?.revision===revision)notify({week,revision,settled:false})},
    motion(moving,week,revision){if(command?.revision===revision){root.dataset.motionPhase=moving?'settling':'idle';if(!moving)notify({week,revision,settled:true})}}
  }
  const changes=new MutationObserver(records=>{
    if(records.some(change=>change.type==='childList'||change.target.classList?.contains('grid-drag-selection')))queue()
  })
  changes.observe(strip,{childList:true,subtree:true,attributes:true,attributeFilter:['style']})
  const state=new MutationObserver(queue)
  state.observe(root,{attributes:true,attributeFilter:['data-visible','data-interactive','data-glass-enabled','data-current-week','data-view-mode','data-total-weeks','data-today-week','data-epoch-monday']})
  for(const el of ancestors.slice(1))state.observe(el,{attributes:true,attributeFilter:['inert']})
  const resize=new ResizeObserver(queue);resize.observe(root)
  return {content(data){if(weekData!==data){weekData=data || [];queue()}},position(next){
    if(window.__profileNativeWeek===true && next.smooth && next.approach?.length>2 && command?.revision!==next.revision)
      profile={week:next.week,start:performance.now(),sceneMs:0}
    command=next;queue()
  },destroy(){clearTimeout(timer);cancelAnimationFrame(frame);resize.disconnect();state.disconnect();changes.disconnect();expose(false);style.remove();if(window.__nativeWeeks?.token===token)delete window.__nativeWeeks;push(JSON.stringify({token,dispose:true}))}}
}
