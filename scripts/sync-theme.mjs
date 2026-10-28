import { readFile, writeFile } from "node:fs/promises";
const palette=JSON.parse(await readFile("src/theme/palette.json","utf8"));
await writeFile("src/app/theme.css",`/* Gerado por scripts/sync-theme.mjs. Fonte: src/theme/palette.json. */\n:root {\n${Object.entries(palette).map(([key,value])=>`  --${key}: ${value};`).join("\n")}\n}\n`);
const illustration=(await readFile("src/theme/equipment.svg","utf8")).replace(/var\(--([\w-]+)\)/g,(_,token)=>{
  if (!palette[token]) throw new Error(`Token desconhecido na ilustração: ${token}`);
  return palette[token];
});
await writeFile("public/images/equipment.svg",illustration);
console.info("Tokens CSS sincronizados com a paleta Sim Digital.");
