# Fonte do termo

`source-paragraphs.json` e `header.png` são extraídos do modelo original fornecido em `docs/termo de compra de equipamento.docx`. `source-info.json` registra o SHA-256 desse DOCX. Não alterar cláusulas jurídicas por edição livre. Para extrair novamente, na raiz:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/extract-term.ps1
```

O comando limita a política ao processo atual. Após qualquer mudança autorizada no modelo, revisar o diff dos parágrafos e renderizar/conferir todas as páginas. Os PDFs emitidos continuam armazenados; não são regenerados a partir dos cadastros atuais. O snapshot registra o hash do conjunto de texto, timbrado, fontes e origem utilizado.

Fontes Noto Sans Regular/Bold, licença SIL Open Font License em `OFL.txt`, obtidas do repositório oficial `notofonts/noto-fonts`, diretório `hinted/ttf/NotoSans`. Os arquivos ficam versionados e não dependem de rede na geração/build. O timbrado pertence ao modelo fornecido pela Sim Digital.
