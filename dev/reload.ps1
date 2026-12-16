# Windows counterpart of reload.sh: triggers the dev auto reload (extension + game tab).
[guid]::NewGuid().ToString() | Set-Content -NoNewline "$PSScriptRoot\reload-stamp.txt"
Write-Output "Reload ausgelöst"
