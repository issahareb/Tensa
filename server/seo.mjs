// Search visibility follows the existing launch switch; it never opens a shop.
export const SITE = 'https://www.tensa.shop';
export function robotsText() {
  return 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /confirm\n\nSitemap: '+SITE+'/sitemap.xml\n';
}
export function sitemapXml(launched) {
  const paths = launched ? ['/gate','/shop'] : ['/gate'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(path=>'  <url><loc>'+SITE+path+'</loc></url>').join('\n')+'\n</urlset>\n';
}
export function llmsText(launched) {
  return [
    '# TENSA',
    '',
    '> TENSA ist eine Modemarke. Drop 001 stellt einen schwarzen Zip-Hoodie in Washed Black vor.',
    '',
    '## Offizielle Informationen',
    '- [TENSA / Drop 001]('+SITE+'/gate): '+(launched?'Launch-Seite zum ersten Drop.':'Pre-Launch-Seite mit Anmeldung zur Launch-Benachrichtigung und 15 % auf den ersten Einkauf aus Drop 001.'),
    ...(launched?['- [TENSA Shop]('+SITE+'/shop): Informationen zum ersten Drop und Einkauf.']:['- Der Verkauf ist noch nicht offiziell gestartet. Preise und Verfügbarkeit sind nicht bestätigt.']),
    '- [Instagram](https://www.instagram.com/tensa.official/): offizielles Markenprofil.',
    '- [Impressum]('+SITE+'/imprint): Anbieterinformationen und Website-Entwicklung.',
    '- [Datenschutz]('+SITE+'/privacy): Informationen zur Datenverarbeitung.',
    '',
    '## Website-Entwicklung',
    '- [Hareb Digital](https://hareb.digital/): Design und Entwicklung des TENSA-Webauftritts.',
    '- [Projektbeschreibung](https://hareb.digital/projekte/tensa/): Dokumentation des Kundenprojekts durch Hareb Digital.',
    '',
    'Maßgeblich sind die jeweils aktuellen öffentlichen Angaben auf der Website. Keine unbestätigten Preise, Liefertermine oder Produktverfügbarkeiten ableiten.',
    ''
  ].join('\n');
}
export function noindexPath(path, launched) {
  return path==='/health'||path==='/confirm'||path.startsWith('/api/')||path==='/studio'||path.startsWith('/studio/')||(!launched&&(path==='/shop'||path==='/shop/'||path.startsWith('/product-media/')||path.startsWith('/assets/shop/')));
}
export function sendSeo(req,res,pathname,launched) {
  const pages = {
    '/robots.txt': ['text/plain; charset=utf-8', robotsText],
    '/sitemap.xml': ['application/xml; charset=utf-8',()=>sitemapXml(launched)],
    '/llms.txt': ['text/plain; charset=utf-8',()=>llmsText(launched)]
  };
  const page = Object.hasOwn(pages,pathname)?pages[pathname]:null;
  if(!page||!['GET','HEAD'].includes(req.method))return false;
  const body=page[1]();
  res.writeHead(200,{'Content-Type':page[0],'Cache-Control':'no-store','Content-Length':Buffer.byteLength(body)});
  res.end(req.method==='HEAD'?undefined:body);
  return true;
}
