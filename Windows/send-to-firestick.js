// Shares PBTV.apk on your home Wi-Fi so the Fire Stick's Downloader app can install it.
const http = require('http'), fs = require('fs'), os = require('os');
const apk = process.argv[2];
if (!apk || !fs.existsSync(apk)) { console.log('Could not find PBTV.apk.'); process.exit(1); }
const size = fs.statSync(apk).size;
const ips = [];
Object.values(os.networkInterfaces()).forEach(list => (list || []).forEach(a => {
  if (a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address)) ips.push(a.address);
}));
const PORT = 8090;
let sent = false;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': size, 'Content-Disposition': 'attachment; filename="PBTV.apk"' });
  fs.createReadStream(apk).pipe(res).on('finish', () => {
    if (!sent) { sent = true; console.log('\n  Sent! Install it on the Fire Stick, then you can close this window.'); }
  });
}).listen(PORT, () => {
  console.log('\n  PBTV is ready to send to the Fire Stick.\n');
  console.log('  On the Fire Stick, open Downloader and type this address:\n');
  ips.forEach(ip => console.log('      http://' + ip + ':' + PORT));
  console.log('\n  If Windows asks about the firewall, click "Allow" (private networks).');
  console.log('  Keep this window open until the Fire Stick says it has downloaded.\n');
});
