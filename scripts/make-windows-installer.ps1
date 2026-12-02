$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$localAppData = Join-Path ([Environment]::GetFolderPath('UserProfile')) 'AppData/Local'
$forge = 'node_modules/@electron-forge/cli/dist/electron-forge.js'
$electronVersion = (Get-Content 'node_modules/electron/package.json' -Raw | ConvertFrom-Json).version

if (!$env:ANIMECIX_ELECTRON_ZIP_DIR) {
    $archive = Get-ChildItem (Join-Path $localAppData 'electron/Cache') -Recurse -File `
        -Filter "electron-v$electronVersion-win32-x64.zip" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($archive) { $env:ANIMECIX_ELECTRON_ZIP_DIR = $archive.DirectoryName }
}

if (!$env:ANIMECIX_SQUIRREL_VENDOR_DIR) {
    $sevenZip = Join-Path $env:ProgramFiles '7-Zip'
    if ((Test-Path "$sevenZip/7z.exe") -and (Test-Path "$sevenZip/7z.dll")) {
        $vendor = Join-Path $PWD 'out/squirrel-vendor'
        New-Item -ItemType Directory -Force -Path $vendor | Out-Null
        Copy-Item 'node_modules/electron-winstaller/vendor/*' -Destination $vendor -Force
        foreach ($name in '7z', '7z-x64') {
            Copy-Item -LiteralPath "$sevenZip/7z.exe" -Destination "$vendor/$name.exe" -Force
            Copy-Item -LiteralPath "$sevenZip/7z.dll" -Destination "$vendor/$name.dll" -Force
        }
        $env:ANIMECIX_SQUIRREL_VENDOR_DIR = $vendor
    }
}

$node22 = Get-ChildItem (Join-Path $localAppData 'npm-cache/_npx') -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'node_modules/node/bin/node.exe' } |
    Where-Object { (Test-Path $_) -and ((& $_ --version) -match '^v22\.') } |
    Select-Object -First 1

if ($node22) {
    & $node22 $forge make --platform=win32 --arch=x64
} else {
    & npx --yes --package=node@22 node $forge make --platform=win32 --arch=x64
}
exit $LASTEXITCODE
