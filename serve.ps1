# Tiny local web server for the film page. It only listens on this computer and writes the finished video next to this file.
$root = Join-Path $PSScriptRoot 'film'
$port = 8123
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.json'='application/json'; '.jpg'='image/jpeg'; '.png'='image/png'; '.txt'='text/plain' }
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
$listener.Start()
Write-Host "The film page runs at http://localhost:$port/  -  close this window to stop it."
while ($listener.IsListening) {
  $c = $listener.GetContext(); $q = $c.Request; $a = $c.Response
  try {
    if ($q.HttpMethod -eq 'POST' -and $q.Url.AbsolutePath -eq '/save') {
      if ($q.Headers['Origin'] -ne "http://localhost:$port") { $a.StatusCode = 403; continue }      # only the film page may write the file
      $file = Join-Path $PSScriptRoot 'strat-3d-reel.mp4'
      $out = [System.IO.File]::Create($file); $q.InputStream.CopyTo($out); $out.Close()
      Write-Host "Saved $file"
      $b = [System.Text.Encoding]::UTF8.GetBytes("Finished and saved as strat-3d-reel.mp4 in the project folder.")
      $a.OutputStream.Write($b, 0, $b.Length)
    } else {
      $path = [Uri]::UnescapeDataString($q.Url.AbsolutePath).TrimStart('/'); if ($path -eq '') { $path = 'index.html' }
      $file = [System.IO.Path]::GetFullPath((Join-Path $root $path))
      if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($file).ToLower(); $t = $types[$ext]; if (-not $t) { $t = 'application/octet-stream' }
        $a.ContentType = $t; $in = [System.IO.File]::OpenRead($file); $a.ContentLength64 = $in.Length
        if ($q.HttpMethod -ne 'HEAD') { $in.CopyTo($a.OutputStream) }; $in.Close()
      } else { $a.StatusCode = 404 }
    }
  } catch { Write-Host $_ } finally { $a.Close() }
}
