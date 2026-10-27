param([string]$Source = 'docs/termo de compra de equipamento.docx')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$sourcePath = (Resolve-Path -LiteralPath $Source).ProviderPath
$assetPath = Join-Path (Get-Location).Path 'assets/term'
New-Item -ItemType Directory -Path $assetPath -Force | Out-Null
$zip = [IO.Compression.ZipFile]::OpenRead($sourcePath)
try {
  $reader = New-Object IO.StreamReader($zip.GetEntry('word/document.xml').Open())
  try { [xml]$xml = $reader.ReadToEnd() } finally { $reader.Dispose() }
  $names = New-Object Xml.XmlNamespaceManager($xml.NameTable)
  $names.AddNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main')
  $paragraphs = @($xml.SelectNodes('//w:body/w:p', $names) | ForEach-Object { ($_.SelectNodes('.//w:t', $names) | ForEach-Object { $_.InnerText }) -join '' })
  $encoding = New-Object Text.UTF8Encoding($false)
  [IO.File]::WriteAllText((Join-Path $assetPath 'source-paragraphs.json'), (ConvertTo-Json -InputObject $paragraphs -Depth 3), $encoding)
  $image = $zip.GetEntry('word/media/image1.png').Open()
  try {
    $out = [IO.File]::Create((Join-Path $assetPath 'header.png'))
    try { $image.CopyTo($out) } finally { $out.Dispose() }
  } finally { $image.Dispose() }
  $info = @{ original = [IO.Path]::GetFileName($sourcePath); sha256 = (Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash.ToLowerInvariant(); extraction = 'OOXML paragraphs and original header image, no legal text edits' }
  [IO.File]::WriteAllText((Join-Path $assetPath 'source-info.json'), (ConvertTo-Json -InputObject $info), $encoding)
} finally { $zip.Dispose() }
