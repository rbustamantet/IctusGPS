import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import vm from 'node:vm';
async function surface(picker){
 const dom=new JSDOM('<body></body>',{url:'https://www.ictusgps.com',runScripts:'outside-only'}),ctx=dom.getInternalVMContext(),clicks=[];
 Object.defineProperty(dom.window.navigator,'userAgent',{value:'Android'});
 Object.assign(ctx,{Blob,File,TextEncoder,TextDecoder});
 ctx.URL.createObjectURL=()=> 'blob:test';ctx.URL.revokeObjectURL=()=>{};
 dom.window.HTMLAnchorElement.prototype.click=function(){clicks.push({target:this.target,download:this.download,rel:this.rel})};
 if(picker)ctx.showSaveFilePicker=picker;
 const source=(await readFile('src/pdf-actions.js','utf8')).replaceAll('export ','').replaceAll('import.meta.env.BASE_URL',"'/'");
 vm.runInContext(source,ctx);return{dom,ctx,clicks};
}
test('Android attachment fallback isolates navigation and preserves original application',async()=>{
 const s=await surface();await vm.runInContext('downloadPdfFile(new Blob(["%PDF-test"]),"prueba.pdf")',s.ctx);
 assert.equal(s.clicks[0].target,'_blank');assert.equal(s.clicks[0].download,'prueba.pdf');assert.equal(s.dom.window.location.href,'https://www.ictusgps.com/');s.dom.window.close();
});
test('save picker writes file without opening a PDF viewer, and cancellation does not trigger a fallback',async()=>{
 let saved=0;const s=await surface(()=>Promise.resolve({createWritable:async()=>({write:async()=>saved++,close:async()=>{},abort:async()=>{}})}));
 assert.equal(await vm.runInContext('downloadPdfFile(new Blob(["%PDF-test"]),"prueba.pdf")',s.ctx),'saved');assert.equal(saved,1);assert.equal(s.clicks.length,0);
 s.ctx.showSaveFilePicker=()=>Promise.reject(Object.assign(new Error('cancelled'),{name:'AbortError'}));
 assert.equal(await vm.runInContext('downloadPdfFile(new Blob(["%PDF-test"]),"prueba.pdf")',s.ctx),'cancelled');assert.equal(s.clicks.length,0);s.dom.window.close();
});
test('unavailable picker offers direct download only on explicit request',async()=>{
 const s=await surface(async()=>{ throw Object.assign(new Error('unavailable'),{name:'NotAllowedError'}); });
 await assert.rejects(vm.runInContext('downloadPdfFile(new Blob(["%PDF-test"]),"prueba.pdf")',s.ctx),{code:'PICKER_UNAVAILABLE'});
 assert.equal(s.clicks.length,0);
 await vm.runInContext('downloadPdfFile(new Blob(["%PDF-test"]),"prueba.pdf",{direct:true})',s.ctx);
 assert.equal(s.clicks.length,1);
 assert.equal(s.clicks[0].download,'prueba.pdf');
 s.dom.window.close();
});
