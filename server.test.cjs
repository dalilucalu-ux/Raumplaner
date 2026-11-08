const {test}=require('node:test');const assert=require('node:assert/strict');const http=require('node:http');const {server}=require('./server.cjs');
test('server serves complete private app assets and rejects source files and write requests',async t=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  function request(path,method='GET'){return new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port:server.address().port,path,method},res=>{let text='';res.setEncoding('utf8');res.on('data',data=>text+=data);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));});req.on('error',reject);req.end();});}
  const page=await request('/');assert.equal(page.status,200);assert.equal(page.headers['x-content-type-options'],'nosniff');assert.match(page.headers['x-robots-tag'],/noindex/);assert.match(page.text,/connect-src 'none'/);
  for(const [,asset]of page.text.matchAll(/(?:src|href)="([^"#]+\.(?:css|js))"/g)){const result=await request('/'+asset);assert.equal(result.status,200,asset);assert(result.text.length>0);assert.match(result.headers['content-type'],asset.endsWith('.css')?/text\/css/:/text\/javascript/);}
  for(const path of ['/package.json','/app.test.cjs','/node_modules/three/package.json','/sites/raumplaner/dist/index.html','/%2e%2e/package.json'])assert.equal((await request(path)).status,404,path);
  assert.equal((await request('/','POST')).status,405);assert.equal((await request('/','HEAD')).text,'');
});
