param(
    [string]$WebRoot = (Join-Path $PSScriptRoot '../.output/public'),
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '../dist')
)

$ErrorActionPreference = 'Stop'
$webPath = (Resolve-Path -LiteralPath $WebRoot).Path
foreach ($entryPoint in 'index.html', '200.html') {
    if (-not (Test-Path -LiteralPath (Join-Path $webPath $entryPoint) -PathType Leaf)) {
        throw "Nuxt 静态产物缺少 $entryPoint。请先生成静态站点。"
    }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$buildRoot = Join-Path $tempRoot ("TypeWords-package-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $buildRoot | Out-Null
try {
    $archive = Join-Path $buildRoot 'web.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($webPath, $archive)
    $project = Join-Path $PSScriptRoot '../desktop/TypeWords.Desktop.csproj'
    $publishPath = Join-Path $buildRoot 'publish'
    $publishArgs = @(
        'publish', $project, '--configuration', 'Release', '--runtime', 'win-x64', '--self-contained', 'true',
        '--artifacts-path', (Join-Path $buildRoot 'artifacts'), '--output', $publishPath, "-p:WebArchive=$archive"
    )
    dotnet @publishArgs
    if ($LASTEXITCODE -ne 0) { throw "Windows 编译失败，退出码 $LASTEXITCODE。" }
    $exe = Join-Path $publishPath 'TypeWords.exe'
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw '编译产物 TypeWords.exe 缺失。' }
    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    Copy-Item -LiteralPath $exe -Destination (Join-Path $OutputDirectory 'TypeWords.exe') -Force
    Get-Item -LiteralPath (Join-Path $OutputDirectory 'TypeWords.exe')
}
finally {
    $resolvedBuild = (Resolve-Path -LiteralPath $buildRoot).Path
    if ($resolvedBuild.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and
        (Split-Path -Parent $resolvedBuild).TrimEnd('\') -eq $tempRoot.TrimEnd('\')) {
        Remove-Item -LiteralPath $resolvedBuild -Recurse -Force
    }
}
