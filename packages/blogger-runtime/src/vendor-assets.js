// A narrow, pinned library catalog for offline preview only. No automatic
// remote script download, no arbitrary path resolution, no changes to XML export.
const root='/__studio/vendor/';
const libraries = [
  ['jquery-3.7.0.min.js', 'application/javascript', /^https:\/\/(?:code\.jquery\.com\/jquery-3\.[0-7]\.\d{1,2}|cdnjs\.cloudflare\.com\/ajax\/libs\/jquery\/3\.[0-7]\.\d{1,2}\/jquery|ajax\.googleapis\.com\/ajax\/libs\/jquery\/3\.[0-7]\.\d{1,2}\/jquery)(?:\.min)?\.js(?:[?#].*)?$/],
  ['aos-2.3.4/aos.js','application/javascript', /^https:\/\/cdn\.jsdelivr\.net\/npm\/aos@2\.3\.4\/dist\/aos\.js$/],
  ['aos-2.3.4/aos.css','text/css', /^https:\/\/cdn\.jsdelivr\.net\/npm\/aos@2\.3\.4\/dist\/aos\.css$/],
  ['bootstrap-5.3.0/bootstrap.bundle.min.js','application/javascript', /^https:\/\/cdn\.jsdelivr\.net\/npm\/bootstrap@5\.3\.0\/dist\/js\/bootstrap\.bundle\.min\.js$/],
  ['bootstrap-5.3.0/bootstrap.min.css','text/css', /^https:\/\/cdn\.jsdelivr\.net\/npm\/bootstrap@5\.3\.0\/dist\/css\/bootstrap\.min\.css$/],
  ['swiper-10.3.1/swiper-bundle.min.js','application/javascript', /^https:\/\/cdn\.jsdelivr\.net\/npm\/swiper@(?:10|10\.3\.1)\/swiper-bundle\.min\.js$/],
  ['swiper-10.3.1/swiper-bundle.min.css','text/css', /^https:\/\/cdn\.jsdelivr\.net\/npm\/swiper@(?:10|10\.3\.1)\/swiper-bundle\.min\.css$/],
  ['fontawesome-6.4.0/css/all.min.css','text/css', /^https:\/\/cdn\.jsdelivr\.net\/npm\/@fortawesome\/fontawesome-free@6\.4\.0\/css\/all\.min\.css$/],
];
const mime = new Map(libraries.map(([path,type])=>[root+path,{path,type}]));
for(const name of ['brands-400','regular-400','solid-900','v4compatibility']){
 const path='fontawesome-6.4.0/webfonts/fa-'+name+'.woff2';mime.set(root+path,{path,type:'font/woff2'});
}
export function bundledVendorAsset(url,type){
 if(typeof url!=='string')return null;
 const match=libraries.find(([,mime,pattern])=>mime===type&&pattern.test(url));
 return match?root+match[0]:null;
}
export function vendorAsset(pathname){return mime.get(pathname)||null;}
