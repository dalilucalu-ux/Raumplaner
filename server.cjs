const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root=__dirname;
const allowed=new Set(['index.html','app.js','style.css','library.css','planner.css','viewer3d.css','viewer3d.bundle.js','reliability.css','mobile.css']);
const server=http.createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}
  let file;
  try { const requested=decodeURIComponent(new URL(req.url,'http://localhost').pathname); file=path.resolve(root,'.'+(requested==='/'?'/index.html':requested)); } catch {res.writeHead(400);return res.end();}
  if(path.dirname(file)!==root||!allowed.has(path.basename(file))){res.writeHead(404);return res.end('Nicht gefunden');}
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end('Nicht gefunden');}res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'})[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:data);});
});
if(require.main===module)server.listen(Number(process.env.PORT)||5173,'127.0.0.1',()=>console.log('Raumplaner: http://localhost:'+(Number(process.env.PORT)||5173)));
module.exports={server};
