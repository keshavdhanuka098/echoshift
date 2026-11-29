require('http').createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','content-type');if(req.method==='OPTIONS'){res.end();return;}
let b='';req.on('data',d=>b+=d);req.on('end',()=>{const j=JSON.parse(b||'{}');res.setHeader('content-type','application/json');
if(req.url==='/fail'){res.statusCode=500;res.end('x');return;}
res.end(JSON.stringify({answer:'Backend says: '+j.question,claims:[{text:'DB read after rejection',cites:['EV-1147-DB#2']},{text:'Invented claim',cites:['EV-NOPE']}]}));});}).listen(4599);
