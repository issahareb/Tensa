import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {robotsText,sitemapXml,llmsText,noindexPath,sendSeo} from '../server/seo.mjs';
test('pre-launch sitemap contains only the canonical gate',()=>{
  assert.match(sitemapXml(false),/<loc>https:\/\/www\.tensa\.shop\/gate<\/loc>/);
  assert.doesNotMatch(sitemapXml(false),/\/shop<|\/studio|\/api\//);
  assert.match(sitemapXml(true),/<loc>https:\/\/www\.tensa\.shop\/shop<\/loc>/);
});
test('preview remains crawlable for noindex, and APIs and confirmation are excluded',()=>{
  assert.match(robotsText(),/User-agent: \*/);
  assert.match(robotsText(),/Sitemap: https:\/\/www\.tensa\.shop\/sitemap\.xml/);
  assert.doesNotMatch(robotsText(),/Disallow: \/shop/);
  for(const p of ['/shop','/shop/','/assets/shop/a.webp','/product-media/front.webp']) {
    assert.equal(noindexPath(p,false),true);assert.equal(noindexPath(p,true),false);
  }
  for(const p of ['/studio','/studio/light','/api/admin/export','/confirm','/health']) {
    assert.equal(noindexPath(p,false),true);assert.equal(noindexPath(p,true),true);
  }
  assert.equal(noindexPath('/gate',false),false);
});
test('machine-readable facts distinguish preview from launch',()=>{
  assert.match(llmsText(false),/Pre-Launch/);assert.doesNotMatch(llmsText(false),/\]\(https:\/\/www\.tensa\.shop\/shop\)/);
  assert.match(llmsText(true),/https:\/\/www\.tensa\.shop\/shop/);
  assert.match(llmsText(false),/https:\/\/hareb\.digital\/projekte\/tensa\//);
});
test('SEO HTTP response types, GET and HEAD',()=>{
  for(const path of ['/robots.txt','/sitemap.xml','/llms.txt']){
    let headers,body,status;const res={writeHead(s,h){status=s;headers=h},end(b){body=b}};
    assert.equal(sendSeo({method:'GET'},res,path,false),true);assert.equal(status,200);assert.equal(headers['Content-Length'],Buffer.byteLength(body));
    assert.equal(sendSeo({method:'HEAD'},res,path,false),true);assert.equal(body,undefined);
    assert.equal(sendSeo({method:'POST'},res,path,false),false);
  }
});
test('gate JSON-LD has distinct brand and developer and no speculative offers',()=>{
  const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
  const graph=JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])['@graph'];
  assert.equal(graph.find(x=>x['@type']==='Organization').name,'TENSA');
  assert.equal(graph.find(x=>x['@type']==='WebSite').creator.name,'Hareb Digital');
  assert.ok(!graph.some(x=>x['@type']==='Offer'||x['@type']==='Product'));
  assert.match(html,/<link rel="canonical" href="https:\/\/www\.tensa\.shop\/gate">/);
});
