param(
  [Parameter(Mandatory=$true)][string]$InPath,
  [Parameter(Mandatory=$true)][string]$OutPath
)
$ErrorActionPreference = "Stop"
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($InPath, $false, $true)
  # 17 = wdExportFormatPDF
  $doc.ExportAsFixedFormat($OutPath, 17, $false, 0, 0, 0, 0, 0, $true, $true, 0, $true, $true, $false)
  $pages = $doc.ComputeStatistics(2)  # wdStatisticPages
  Write-Output "PAGES=$pages"
  $doc.Close($false)
} finally {
  $word.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
Write-Output "OK $OutPath"
