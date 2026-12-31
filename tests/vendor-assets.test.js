import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
import {vendorAsset,bundledVendorAsset} from '../packages/blogger-runtime/src/vendor-assets.js';
test('known CDN assets map to immutable local library files, not arbitrary scripts or paths',()=>{
 const xml='<html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/aos@2.3.4/dist/aos.css"/><script src="https://cdn.jsdelivr.net/npm/swiper@10/swiper-bundle.min.js"/><script src="https://cdn.jsdelivr.net/npm/unknown@1.0.0/script.js"/></head></html>';
 const html=renderTemplate(xml,{});
 assert.match(html,/href="\/__studio\/vendor\/aos-2\.3\.4\/aos\.css"/);
 assert.match(html,/src="\/__studio\/vendor\/swiper-10\.3\.1\/swiper-bundle\.min\.js"/);
 assert.doesNotMatch(html,/unknown@/);
 assert.equal(vendorAsset('/__studio/vendor/../../fixtures/data/blog.json'),null);
 assert.equal(vendorAsset('/__studio/vendor/fontawesome-6.4.0/webfonts/fa-solid-900.woff2').type,'font/woff2');
 assert.equal(bundledVendorAsset('https://evil.example/npm/swiper@10/swiper-bundle.min.js','application/javascript'),null);
});
test('bundled offline library bytes match the recorded hashes',async()=>{
 const integrity=JSON.parse(await readFile('apps/vendor/integrity.json','utf8'));
 for(const file of integrity.files){const bytes=await readFile('apps/vendor/'+file.file);assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256,file.file)}
});

test('XML self-closing pinned full jQuery 3.x CDN sources remain executable and local',()=>{
  for(const url of ['https://cdnjs.cloudflare.com/ajax/libs/jquery/3.6.0/jquery.min.js','https://ajax.googleapis.com/ajax/libs/jquery/3.5.1/jquery.min.js']){
    const html=renderTemplate('<html><head><script src="'+url+'"/><script>window.test = typeof $;</script></head><body></body></html>',{});
    assert.match(html,/src="\/__studio\/vendor\/jquery-3\.7\.0\.min\.js"><\/script>/);
    assert.ok(html.indexOf('jquery-3.7.0.min.js')<html.indexOf('window.test'));
  }
  assert.equal(bundledVendorAsset('https://cdnjs.cloudflare.com/ajax/libs/jquery/3.6.0/jquery.slim.min.js','application/javascript'),null);
  assert.equal(bundledVendorAsset('https://cdnjs.cloudflare.com.evil.example/ajax/libs/jquery/3.6.0/jquery.min.js','application/javascript'),null);
});
