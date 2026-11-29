Add-Type -AssemblyName System.Drawing
$scenes = Get-Content -Raw "eval/sample-maps/scenes.json" | ConvertFrom-Json
foreach ($scene in $scenes) {
  $width = [int]$scene.width
  $height = [int]$scene.height
  $bmp = New-Object System.Drawing.Bitmap ($width * 2), ($height * 2)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.ScaleTransform(2, 2)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $g.Clear([System.Drawing.Color]::FromArgb(16, 20, 17))
  $titleFont = New-Object System.Drawing.Font "Segoe UI", 16, ([System.Drawing.FontStyle]::Bold)
  $noteFont = New-Object System.Drawing.Font "Segoe UI", 11
  $labelFont = New-Object System.Drawing.Font "Segoe UI", 12
  $smallFont = New-Object System.Drawing.Font "Segoe UI", 10
  $g.DrawString($scene.title, $titleFont, (New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(189, 219, 193))), 24, 16)
  $g.DrawString($scene.note, $noteFont, (New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(154, 171, 158))), 24, 44)
  $callPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(242, 212, 138)), 1.8
  $importPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(143, 181, 154)), 1.6
  $importPen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
  foreach ($edge in $scene.edges) {
    $x1 = [single]$edge.from.x + 170
    $y1 = [single]$edge.from.y + 24
    $x2 = [single]$edge.to.x
    $y2 = [single]$edge.to.y + 24
    $pen = $(if ($edge.kind -eq "import") { $importPen } else { $callPen })
    $g.DrawBezier($pen, $x1, $y1, (($x1 + $x2) / 2), $y1, (($x1 + $x2) / 2), $y2, $x2, $y2)
  }
  foreach ($node in $scene.nodes) {
    $score = [double]$node.score
    $color = if ($score -ge 0.75) { [System.Drawing.Color]::FromArgb(47, 107, 69) } elseif ($score -ge 0.35) { [System.Drawing.Color]::FromArgb(138, 106, 34) } else { [System.Drawing.Color]::FromArgb(122, 59, 50) }
    $brush = New-Object System.Drawing.SolidBrush $color
    $g.FillRectangle($brush, [single]$node.x, [single]$node.y, 170, 48)
    $g.DrawString($node.label, $labelFont, [System.Drawing.Brushes]::White, ([single]$node.x + 10), ([single]$node.y + 6))
    $g.DrawString(("{0}%" -f [int][math]::Round($score * 100)), $smallFont, (New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(213, 230, 216))), ([single]$node.x + 10), ([single]$node.y + 26))
  }
  $legendY = $height - 28
  $g.DrawLine($callPen, 24, $legendY, 52, $legendY)
  $g.DrawString("call", $smallFont, [System.Drawing.Brushes]::WhiteSmoke, 58, ($legendY - 8))
  $g.DrawLine($importPen, 110, $legendY, 138, $legendY)
  $g.DrawString("import", $smallFont, [System.Drawing.Brushes]::WhiteSmoke, 146, ($legendY - 8))
  $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(47, 107, 69))), 230, ($legendY - 12), 14, 14)
  $g.DrawString("understood", $smallFont, [System.Drawing.Brushes]::WhiteSmoke, 250, ($legendY - 10))
  $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(138, 106, 34))), 360, ($legendY - 12), 14, 14)
  $g.DrawString("in progress", $smallFont, [System.Drawing.Brushes]::WhiteSmoke, 380, ($legendY - 10))
  $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(122, 59, 50))), 490, ($legendY - 12), 14, 14)
  $g.DrawString("not yet", $smallFont, [System.Drawing.Brushes]::WhiteSmoke, 510, ($legendY - 10))
  $bmp.Save((Join-Path "eval/sample-maps" $scene.file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}
