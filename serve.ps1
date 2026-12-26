# Serves the film page to this computer only, opens it in a separate browser window that uses the fast graphics card,
# and writes the finished video next to this file. If one way of talking to the card fails, the next one is tried.
param([int]$Port = 8123, [string]$Browser = '', [int]$Patience = 150, [string]$Mode = 'auto3', [string]$Name = 'strat-3d-reel.mp4')
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = [System.IO.Path]::GetFullPath((Join-Path $here 'film'))
$video = Join-Path $here $Name
$ways = @('vulkan', 'gl', 'd3d11')
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.json' = 'application/json'; '.jpg' = 'image/jpeg'; '.png' = 'image/png'; '.txt' = 'text/plain' }

if (-not $Browser) {
  $places = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LocalAppData\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
  foreach ($p in $places) { if ($p -and (Test-Path $p)) { $Browser = $p; break } }
}
if (-not $Browser) { Write-Host 'Chrome or Edge was not found on this computer.'; exit 1 }

$script:try = -1; $script:window = $null; $script:last = Get-Date; $script:done = $false
function Close-Window { if ($script:window -and -not $script:window.HasExited) { try { $script:window.CloseMainWindow() | Out-Null; if (-not $script:window.WaitForExit(4000)) { $script:window.Kill() } } catch { } } }
function Open-Window {
  $script:try++
  if ($script:try -ge $ways.Count) { Write-Host ''; Write-Host 'None of the three ways worked. Please save the message in this window for troubleshooting.'; return $false }
  $way = $ways[$script:try]; $temp = [System.IO.Path]::GetTempPath(); $folder = Join-Path $temp "tiny-guitarist-$way-$PID"
  $flags = @("--user-data-dir=`"$folder`"", "--use-angle=$way", '--force_high_performance_gpu', '--disable-domain-blocking-for-3d-apis', '--disable-gpu-watchdog', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1280,960', "--app=http://localhost:$Port/#$Mode")
  Write-Host ''; Write-Host "Opening the film page, graphics through $way ..."
  $script:window = Start-Process -FilePath $Browser -ArgumentList $flags -PassThru; $script:last = Get-Date
  return $true
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch { Write-Host "Port $Port is in use. Close the other film window and start again."; exit 1 }
Write-Host 'Keep this window open while the film renders.'
if (-not (Open-Window)) { exit 1 }

while ($listener.IsListening) {
  $wait = $listener.GetContextAsync()
  while (-not $wait.AsyncWaitHandle.WaitOne(1000)) {
    if (-not $script:done -and ((Get-Date) - $script:last).TotalSeconds -gt $Patience) { Write-Host ''; Write-Host "No sign of life for $Patience seconds."; Close-Window; if (-not (Open-Window)) { $script:done = $true } }
  }
  $c = $wait.Result; $q = $c.Request; $a = $c.Response
  try {
    $path = [Uri]::UnescapeDataString($q.Url.AbsolutePath).TrimStart('/')
    if ($q.HttpMethod -eq 'POST') {
      if ($q.Headers['Origin'] -ne "http://localhost:$Port") { $a.StatusCode = 403 }      # only the film page itself may write
      elseif ($path -eq 'save') {
        $out = [System.IO.File]::Create($video); try { $q.InputStream.CopyTo($out) } finally { $out.Close() }
        $script:done = $true; $b = [System.Text.Encoding]::UTF8.GetBytes("Finished. The video is saved as $Name in the project folder."); $a.OutputStream.Write($b, 0, $b.Length)
        Write-Host ''; Write-Host "Finished: $video"; if ($env:OS -eq 'Windows_NT') { Start-Process explorer.exe "/select,`"$video`"" }; Write-Host 'You can close both windows now.'
      } else {
        $r = New-Object System.IO.StreamReader($q.InputStream); $text = $r.ReadToEnd(); $script:last = Get-Date
        if ($path -eq 'alive') { Write-Host "`r$text                    " -NoNewline }
        elseif ($path -eq 'failed' -and -not $script:done) { Write-Host ''; Write-Host "This way failed: $text"; $a.Close(); Close-Window; if (-not (Open-Window)) { $script:done = $true } }
      }
    } else {
      if ($path -eq '') { $path = 'index.html' }
      $file = [System.IO.Path]::GetFullPath((Join-Path $root $path))
      if ($file.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
        $t = $types[[System.IO.Path]::GetExtension($file).ToLower()]; if (-not $t) { $t = 'application/octet-stream' }
        $a.ContentType = $t; $a.AddHeader('Cache-Control', 'no-store'); $f = [System.IO.File]::OpenRead($file)
        try { $a.ContentLength64 = $f.Length; if ($q.HttpMethod -ne 'HEAD') { $f.CopyTo($a.OutputStream) } } finally { $f.Close() }
      } else { $a.StatusCode = 404 }
    }
  } catch { Write-Host $_ } finally { try { $a.Close() } catch { } }
}
