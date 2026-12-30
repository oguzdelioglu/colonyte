// Uygulama simgeleri ve paylaşım görseli: oyunun kendi çizicisiyle üretilir → client/public/icons, client/public/og.jpg
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './browser.ts';
import { stage } from './stage.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 50000).unref();
const [S, b] = await Promise.all([stage(), launch()]);
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(`${S.url}/?manual&q=high`);
await p.waitForFunction('window.ready===true', undefined, { timeout: 30000 });
const out =
  (await p.evaluate(`(async()=>{const {drawLogo}=await import('/src/ui/dom.ts');await document.fonts.load('700 40px Rubik');await document.fonts.load('400 40px Rubik');
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c},R={};
{const c=cv(1200,630),x=c.getContext('2d');x.drawImage(back.photo(0,1200,630),200,0,1200,630);const g=x.createLinearGradient(0,0,900,0);g.addColorStop(0,'#171007');g.addColorStop(.32,'rgba(23,16,7,.97)');g.addColorStop(1,'rgba(23,16,7,0)');x.fillStyle=g;x.fillRect(0,0,1200,630);drawLogo(x,76,226,1.28);x.fillStyle='#fff4d9';x.font='700 44px Rubik';x.fillText('Bir arının ömrünü yaşa',72,372);x.fillStyle='rgba(255,244,217,.78)';x.font='400 27px Rubik';x.fillText('Tarayıcıda, arkadaşlarınla. Üyelik yok.',74,420);R.og=c.toDataURL('image/jpeg',.88)}
const ph=back.photo(0,900,900),hex=(x,cx,cy,r)=>{x.beginPath();for(let i=0;i<6;i++){const a=i/6*Math.PI*2-Math.PI/2;x[i?'lineTo':'moveTo'](cx+Math.cos(a)*r,cy+Math.sin(a)*r)}x.closePath()};
const icon=(n,k)=>{const c=cv(n,n),x=c.getContext('2d');x.fillStyle='#171007';x.fillRect(0,0,n,n);const r=n*k;x.save();x.lineJoin='round';hex(x,n/2,n/2,r);x.clip();const s=n*k*3.05;x.drawImage(ph,n/2-s*.47,n/2-s*.5,s,s);x.restore();hex(x,n/2,n/2,r);x.lineWidth=n*.052;x.lineJoin='round';x.strokeStyle='#f5b335';x.stroke();return c.toDataURL('image/png')};
R[180]=icon(180,.43);R[192]=icon(192,.43);R[512]=icon(512,.43);R.maskable=icon(512,.35);return R})()`)) as Record<
    string,
    string
  >;
mkdirSync('client/public/icons', { recursive: true });
for (const [k, v] of Object.entries(out)) {
  const d = Buffer.from(v.split(',')[1]!, 'base64');
  const f = k === 'og' ? 'client/public/og.jpg' : `client/public/icons/${k}.png`;
  writeFileSync(f, d);
  console.log(f, `${(d.length / 1024).toFixed(0)} KB`);
}
await b.close();
await S.close();
process.exit();
