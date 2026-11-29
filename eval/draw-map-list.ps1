Add-Type -AssemblyName System.Drawing
$files = @(
  @{ name = "app.ts"; path = "src/app.ts"; score = 0.80 },
  @{ name = "server.ts"; path = "src/server.ts"; score = 0.20 },
  @{ name = "auth/session.ts"; path = "src/auth/session.ts"; score = 0.62 },
  @{ name = "db/client.ts"; path = "src/db/client.ts"; score = 0.50 },
  @{ name = "db/users.ts"; path = "src/db/users.ts"; score = 0.33 },
  @{ name = "models/course.ts"; path = "src/models/course.ts"; score = 0.71 },
  @{ name = "models/grade.ts"; path = "src/models/grade.ts"; score = 0.28 },
  @{ name = "routes/courses.ts"; path = "src/routes/courses.ts"; score = 0.44 },
  @{ name = "routes/grades.ts"; path = "src/routes/grades.ts"; score = 0.86 },
  @{ name = "services/catalog.ts"; path = "src/services/catalog.ts"; score = 0.77 },
  @{ name = "services/grades.ts"; path = "src/services/grades.ts"; score = 0.66 },
  @{ name = "util/ids.ts"; path = "src/util/ids.ts"; score = 0.58 },
  @{ name = "util/math.ts"; path = "src/util/math.ts"; score = 0.15 }
)
function Status([double]$score) {
  if ($score -ge 0.75) { "Understood" } elseif ($score -ge 0.35) { "In progress" } else { "Not yet" }
}
$bmp = New-Object System.Drawing.Bitmap 2200, 1900
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.ScaleTransform(2, 2)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
$g.Clear([System.Drawing.Color]::FromArgb(16, 20, 17))
$title = New-Object System.Drawing.Font "Segoe UI", 22, ([System.Drawing.FontStyle]::Bold)
$body = New-Object System.Drawing.Font "Segoe UI", 12
$small = New-Object System.Drawing.Font "Segoe UI", 11
$green = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(189, 219, 193))
$muted = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(154, 171, 158))
$ink = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(16, 26, 18))
$g.DrawString("Map", $title, $green, 36, 24)
$g.DrawString("Course sample, shown as the list the app uses. No connecting lines.", $body, $muted, 36, 62)
$filters = @("All files", "Needs review", "Strong")
$x = 36
foreach ($filter in $filters) {
  $on = $filter -eq "All files"
  $w = 130
  $brush = if ($on) { $green } else { New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(20, 27, 22)) }
  $g.FillRectangle($brush, $x, 100, $w, 36)
  $g.DrawRectangle((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(76, 102, 83))), $x, 100, $w, 36)
  $g.DrawString($filter, $small, $(if ($on) { $ink } else { $green }), ($x + 16), 110)
  $x += $w + 8
}
$y = 156
foreach ($file in $files) {
  $selected = $file.path -eq "src/routes/grades.ts"
  $row = if ($selected) { [System.Drawing.Color]::FromArgb(189, 219, 193) } else { [System.Drawing.Color]::FromArgb(20, 27, 22) }
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $row), 36, $y, 560, 40)
  $g.DrawRectangle((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(76, 102, 83))), 36, $y, 560, 40)
  $nameBrush = if ($selected) { $ink } else { [System.Drawing.Brushes]::WhiteSmoke }
  $g.DrawString($file.name, $body, $nameBrush, 50, ($y + 10))
  $pct = "{0}%" -f [int][math]::Round($file.score * 100)
  $g.DrawString($pct, $body, $nameBrush, 500, ($y + 10))
  $y += 48
}
$g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(43, 43, 43))), 620, 156, 420, 420)
$g.DrawRectangle((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(76, 102, 83))), 620, 156, 420, 420)
$g.DrawString("src/routes/grades.ts", $title, $green, 640, 176)
$g.DrawString("Understood", $body, [System.Drawing.Brushes]::WhiteSmoke, 640, 216)
$g.DrawString("Links", (New-Object System.Drawing.Font "Segoe UI", 14, ([System.Drawing.FontStyle]::Bold)), $green, 640, 260)
$links = @(
  "src/services/grades.ts · call",
  "src/auth/session.ts · call",
  "src/app.ts · call",
  "src/services/grades.ts · import",
  "src/auth/session.ts · import",
  "src/app.ts · import"
)
$ly = 296
foreach ($link in $links) {
  $g.DrawString($link, $body, [System.Drawing.Brushes]::WhiteSmoke, 656, $ly)
  $ly += 28
}
$bmp.Save("eval/sample-maps/course-map-list.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
