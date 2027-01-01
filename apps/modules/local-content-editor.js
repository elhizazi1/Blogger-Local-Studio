/* Local Compose/HTML editor. The textarea holds the authoritative, unchanged
 * source until the user actually edits it. Advanced Blogger markup stays in
 * HTML mode; it is never silently normalized, executed or discarded. */
(function(global){
  'use strict';
  const t=message=>global.StudioI18n?.t(message)||message;
  const text=(node,message)=>{if(global.StudioI18n)global.StudioI18n.setText(node,message);else node.textContent=message;};
  const allowed=new Set('P DIV SPAN BR HR H1 H2 H3 H4 H5 H6 B STRONG I EM U S STRIKE SUB SUP UL OL LI BLOCKQUOTE PRE CODE A'.split(' '));
  const linkOkay=value=>{try{const url=new URL(value);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}};
  function simpleFragment(html){
    const template=document.createElement('template');template.innerHTML=html;
    // HTML fragments containing comments, raw or custom tags, styles, images,
    // or arbitrary attributes must stay byte-identical in HTML view.
    if(/<!--|<!doctype|<\/?(?:html|head|body)\b/i.test(html))return null;
    const safe=node=>{
      if(node.nodeType===3)return true;
      if(node.nodeType!==1||!allowed.has(node.tagName)||node.namespaceURI!=='http://www.w3.org/1999/xhtml')return false;
      for(const attr of node.attributes){
        if(attr.name==='dir'&&/^(?:rtl|ltr|auto)$/i.test(attr.value))continue;
        if(node.tagName==='A'&&attr.name==='href'&&linkOkay(attr.value))continue;
        return false;
      }
      return Array.from(node.childNodes).every(safe);
    };
    return Array.from(template.content.childNodes).every(safe)?template.content:null;
  }
  const make=(tag,attrs={},children=[])=>{
    const el=document.createElement(tag);
    for(const [key,val] of Object.entries(attrs))if(key==='text')el.textContent=val;else el.setAttribute(key,val);
    el.append(...children);return el;
  };
  function create(source,{notice=()=>{}}={}){
    const box=make('div',{class:'local-content-box'});
    source.before(box);
    const modes=make('div',{class:'seg local-content-modes',role:'group','aria-label':'طريقة تحرير المحتوى'});
    const composeButton=make('button',{type:'button',text:'وضع الكتابة','aria-pressed':'false'});
    const htmlButton=make('button',{type:'button',text:'وضع HTML','aria-pressed':'true'});
    modes.append(composeButton,htmlButton);
    const rich=make('div',{class:'local-content-compose',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'محتوى الكتابة',dir:'auto','data-no-i18n-text':'',tabindex:'0'});
    const toolbar=make('div',{class:'local-content-toolbar',role:'group','aria-label':'أدوات تنسيق المحتوى',dir:'ltr'});
    const help=make('p',{class:'tools-note local-content-help',hidden:''});
    const count=make('output',{dir:'ltr',class:'blogger-editor-counter','data-no-i18n':''});
    let mode='html',busy=false,editing=false,loaded=null;
    function updateCount(){count.textContent=String(source.value.length)+' / 100000';}
    function selectMode(next,{silent=false}={}){
      if(next==='compose'){
        const fragment=simpleFragment(source.value);
        if(!fragment){if(!silent)notice('يحتوي هذا النص على HTML متقدم. استخدم وضع HTML حتى لا تتغير الأكواد الأصلية.','warn');return false;}
        rich.replaceChildren(fragment);loaded=source.value;
      }
      mode=next;source.hidden=next==='compose';rich.hidden=next!=='compose';
      composeButton.setAttribute('aria-pressed',String(next==='compose'));htmlButton.setAttribute('aria-pressed',String(next==='html'));
      help.hidden=Boolean(simpleFragment(source.value));if(!help.hidden)text(help,'يحتوي هذا النص على HTML متقدم. استخدم وضع HTML حتى لا تتغير الأكواد الأصلية.');
      updateCount();return true;
    }
    function sync(){
      if(mode!=='compose'||editing)return;
      // Never accept an unexpected rich-edit mutation outside the safe subset.
      const html=rich.innerHTML;
      if(!simpleFragment(html)){const previous=simpleFragment(source.value);rich.replaceChildren(previous||document.createDocumentFragment());notice('تعذر تطبيق هذا التنسيق في وضع الكتابة. استخدم HTML.','warn');return;}
      editing=true;source.value=html;loaded=html;source.dispatchEvent(new Event('input',{bubbles:true}));editing=false;updateCount();
    }
    rich.addEventListener('input',sync);
    rich.addEventListener('paste',event=>{
      event.preventDefault();
      const plain=event.clipboardData?.getData('text/plain')||'';
      if(plain)document.execCommand('insertText',false,plain);
      sync();
    });
    rich.addEventListener('drop',event=>event.preventDefault());
    for(const name of ['click','auxclick'])rich.addEventListener(name,event=>{if(event.target.closest('a'))event.preventDefault();});
    source.addEventListener('input',()=>{if(!editing){loaded=null;help.hidden=Boolean(simpleFragment(source.value));if(!help.hidden)text(help,'يحتوي هذا النص على HTML متقدم. استخدم وضع HTML حتى لا تتغير الأكواد الأصلية.');}updateCount();});
    composeButton.addEventListener('click',()=>{if(!busy&&mode!=='compose')selectMode('compose');});
    htmlButton.addEventListener('click',()=>{if(!busy&&mode!=='html')selectMode('html');});
    function wrap(start,end='',fallback=''){
      const a=source.selectionStart||0,b=source.selectionEnd||0,chosen=source.value.slice(a,b)||fallback;
      source.setRangeText(start+chosen+end,a,b,'end');source.focus();source.setSelectionRange(a+start.length,a+start.length+chosen.length);
      source.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function format(command,tag,after,argument){
      if(busy)return;
      if(mode==='compose'){
        rich.focus();document.execCommand('styleWithCSS',false,false);
        document.execCommand(command,false,argument);sync();
      }else wrap(tag,after);
    }
    function askUrl(){const value=prompt(t('أدخل رابطاً يبدأ بـ https:// أو http://'));if(!value)return null;try{const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error();return url.href;}catch{notice('الرابط غير صالح.','warn');return null;}}
    const escaped=value=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const direction=dir=>{
      if(mode==='html'){wrap('<div dir="'+dir+'">','</div>');return;}
      rich.focus();document.execCommand('formatBlock',false,'div');
      const selection=document.getSelection();let block=selection?.anchorNode;
      if(block?.nodeType===3)block=block.parentElement;
      block=block?.closest?.('div,p,h1,h2,h3,h4,h5,h6,blockquote,li');
      if(block&&block!==rich&&rich.contains(block)){block.setAttribute('dir',dir);sync();}
    };
    const tools=[
      ['bold','خط عريض',()=>format('bold','<strong>','</strong>')],
      ['italic','خط مائل',()=>format('italic','<em>','</em>')],
      ['underline','خط تحته سطر',()=>format('underline','<u>','</u>')],
      ['strike','خط يتوسطه سطر',()=>format('strikeThrough','<s>','</s>')],
      ['heading','عنوان فرعي',()=>format('formatBlock','<h2>','</h2>','h2')],
      ['paragraph','فقرة',()=>format('formatBlock','<p>','</p>','p')],
      ['list','قائمة نقطية',()=>format('insertUnorderedList','<ul>\n<li>','</li>\n</ul>')],
      ['quote','اقتباس',()=>format('formatBlock','<blockquote>','</blockquote>','blockquote')],
      ['direction-ltr','اتجاه من اليسار إلى اليمين',()=>direction('ltr')],
      ['direction-rtl','اتجاه من اليمين إلى اليسار',()=>direction('rtl')],
      ['link','رابط',()=>{const url=askUrl();if(!url)return;if(mode==='compose'){rich.focus();const selection=document.getSelection();if(selection?.isCollapsed)document.execCommand('insertText',false,url);else document.execCommand('createLink',false,url);sync();}else wrap('<a href="'+escaped(url)+'">','</a>',escaped(url));}],
      ['image','صورة برابط',()=>{const url=askUrl();if(!url)return;if(mode==='compose')selectMode('html');wrap('<img src="'+escaped(url)+'" alt="','" />');}],
      ['undo','تراجع خطوة',()=>{if(mode==='compose'){rich.focus();document.execCommand('undo');sync();}else{source.focus();document.execCommand('undo');source.dispatchEvent(new Event('input',{bubbles:true}));}}],
      ['redo','تقدم خطوة',()=>{if(mode==='compose'){rich.focus();document.execCommand('redo');sync();}else{source.focus();document.execCommand('redo');source.dispatchEvent(new Event('input',{bubbles:true}));}}]
    ];
    for(const [symbol,label,action] of tools){
      const button=make('button',{type:'button',class:'blogger-editor-tool','aria-label':label,title:label});
      const ns='http://www.w3.org/2000/svg',glyph=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
      glyph.setAttribute('class','blogger-ui-icon');glyph.setAttribute('viewBox','0 0 24 24');glyph.setAttribute('aria-hidden','true');glyph.setAttribute('focusable','false');
      use.setAttribute('href','#i-'+symbol);glyph.append(use);button.append(glyph);
      // Preserve the selection on desktop and touch; tools operate on the editor.
      button.addEventListener('mousedown',event=>event.preventDefault());button.addEventListener('click',action);toolbar.append(button);
    }
    source.setAttribute('data-no-i18n','');source.setAttribute('dir','ltr');source.classList.add('local-content-source');
    box.append(modes,toolbar,source,rich,help,count);selectMode('html');
    return {
      reset({compose=false}={}){if(mode==='compose'&&loaded===source.value){updateCount();return;}if((compose||mode==='compose')&&selectMode('compose',{silent:true}))return;selectMode('html',{silent:true});},
      lock(value){busy=Boolean(value);for(const btn of box.querySelectorAll('button'))btn.disabled=busy;rich.contentEditable=busy?'false':'true';},
      get mode(){return mode;}
    };
  }
  // The draft preview is a static snapshot, not a live document. Parse into an
  // inert template, remove navigation/active tags and all network-bearing attrs,
  // use a network-denying CSP and an opaque iframe with no sandbox permissions.
  function previewDocument(html,{dir='ltr',lang='en'}={}){
    const inert=document.createElement('template');inert.innerHTML=String(html);
    for(const el of inert.content.querySelectorAll('script,meta,base,link,iframe,object,embed,form,input,button,select,textarea,video,audio,source,track,template,svg,math,portal,fencedframe,noscript'))el.remove();
    for(const el of inert.content.querySelectorAll('*')){
      for(const attr of Array.from(el.attributes)){
        const name=attr.name.toLowerCase();
        if(name.startsWith('on')||/(?:^|:)(?:href|src|srcset|imagesrcset|action|formaction|ping|background|poster|data|codebase|srcdoc|target|download|autofocus|is)$/.test(name))el.removeAttribute(attr.name);
      }
    }
    const safeLang=/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(lang)?lang:'en';
    const safeDir=dir==='rtl'?'rtl':'ltr';
    return '<!doctype html><html lang="'+safeLang+'" dir="'+safeDir+'"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src \'none\'; connect-src \'none\'; media-src \'none\'; frame-src \'none\'; object-src \'none\'; form-action \'none\'; base-uri \'none\'"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+inert.innerHTML+'</body></html>';
  }
  global.StudioContentEditor=Object.freeze({create,previewDocument});
})(window);
