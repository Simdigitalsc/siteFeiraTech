import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const p=JSON.parse(await readFile("src/theme/palette.json","utf8"));
const luminance=hex=>{const rgb=hex.slice(1,7).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;};
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
for(const [fg,bg,min] of [["brand-on-primary","brand-primary",4.5],["brand-on-primary","brand-primary-hover",4.5],["brand-accent-text","brand-white",4.5],["brand-muted","brand-white",4.5],["brand-white","brand-black",4.5],["brand-on-dark-muted","brand-black",4.5],["brand-focus","brand-white",3],["brand-focus-on-dark","brand-black",3],["success","success-soft",4.5],["danger","danger-soft",4.5],["warning","warning-soft",4.5],["brand-chart-primary","brand-white",3]]){const value=contrast(p[fg],p[bg]);assert.ok(value>=min,`${fg}/${bg}: ${value}`);console.info(`${fg} / ${bg}: ${value.toFixed(2)}:1 (mínimo ${min}:1)`);}
const expected=`/* Gerado por scripts/sync-theme.mjs. Fonte: src/theme/palette.json. */\n:root {\n${Object.entries(p).map(([key,value])=>`  --${key}: ${value};`).join("\n")}\n}\n`;
assert.equal(await readFile("src/app/theme.css","utf8"),expected,"Reexecute scripts/sync-theme.mjs após alterar a paleta");
const illustration=(await readFile("src/theme/equipment.svg","utf8")).replace(/var\(--([\w-]+)\)/g,(_,token)=>{assert.ok(p[token],token);return p[token];});
assert.equal(await readFile("public/images/equipment.svg","utf8"),illustration,"Ressincronize também a ilustração SVG");
