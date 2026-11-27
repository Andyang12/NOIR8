param(
    [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
    [string]$BuildToolsVersion = '35.0.1',
    [string]$Platform = 'android-35',
    [string]$VersionName = '1.2.2',
    [int]$VersionCode = 5,
    [string]$Python = ''
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$apkName = 'NOIR8-Android.apk'

if (-not $AndroidSdk) {
    throw 'Android SDK not found. Pass -AndroidSdk or set ANDROID_SDK_ROOT.'
}

$buildTools = Join-Path $AndroidSdk "build-tools\$BuildToolsVersion"
$androidJar = Join-Path $AndroidSdk "platforms\$Platform\android.jar"
$aapt2 = Join-Path $buildTools 'aapt2.exe'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$apksigner = Join-Path $buildTools 'apksigner.bat'
$d8 = Join-Path $buildTools 'd8.bat'

foreach ($tool in @($aapt2, $zipalign, $apksigner, $d8, $androidJar)) {
    if (-not (Test-Path -LiteralPath $tool)) {
        throw "Missing Android build component: $tool"
    }
}

$javac = (Get-Command javac -ErrorAction SilentlyContinue).Source
$jar = (Get-Command jar -ErrorAction SilentlyContinue).Source
$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $javac -or -not $jar -or -not $keytool) {
    throw 'JDK tools not found. Install JDK 17 and put javac, jar and keytool on PATH.'
}

if (-not $Python) {
    $Python = (Get-Command python -ErrorAction SilentlyContinue).Source
}
if (-not $Python) {
    $Python = (Get-Command py -ErrorAction SilentlyContinue).Source
}
if (-not $Python) {
    throw 'Python 3 not found. It is used to add classes.dex to the APK.'
}

$compiled = Join-Path $root 'compiled.zip'
$gen = Join-Path $root 'gen'
$classes = Join-Path $root 'classes'
$dex = Join-Path $root 'dex'
$baseApk = Join-Path $root 'base-unsigned.apk'
$aligned = Join-Path $root 'aligned.apk'
$unsigned = Join-Path $root 'unsigned.apk'
$keystore = Join-Path $root 'noir8-release.keystore'
$signed = Join-Path $root $apkName

foreach ($dir in @($gen, $classes, $dex)) {
    if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
    New-Item -ItemType Directory -Path $dir | Out-Null
}
foreach ($file in @($compiled, $baseApk, $aligned, $unsigned, $signed)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
}

Write-Host 'Compiling resources...'
& $aapt2 compile --dir (Join-Path $root 'res') -o $compiled
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

Write-Host 'Linking APK...'
& $aapt2 link -o $baseApk -I $androidJar `
    --manifest (Join-Path $root 'AndroidManifest.xml') `
    -A (Join-Path $root 'assets') `
    --java $gen `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code $VersionCode `
    --version-name $VersionName `
    $compiled
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

$javaSources = @(
    (Join-Path $root 'src\com\noir8\pool\MainActivity.java'),
    (Join-Path $root 'src\com\noir8\pool\LocalAssetServer.java'),
    (Join-Path $root 'src\com\noir8\pool\LanRoomServer.java')
)
$rJava = Get-ChildItem $gen -Recurse -Filter 'R.java' | Select-Object -First 1
if (-not $rJava) { throw 'R.java was not generated' }

Write-Host 'Compiling Java...'
& $javac --release 17 -encoding UTF-8 -cp $androidJar -d $classes $rJava.FullName $javaSources
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

$classesJar = Join-Path $root 'classes.jar'
if (Test-Path -LiteralPath $classesJar) { Remove-Item -LiteralPath $classesJar -Force }
& $jar cf $classesJar -C $classes .
if ($LASTEXITCODE -ne 0) { throw 'jar failed' }

Write-Host 'Dexing...'
& $d8 --lib $androidJar --min-api 24 --output $dex $classesJar
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }
$dexFile = Join-Path $dex 'classes.dex'
if (-not (Test-Path -LiteralPath $dexFile)) { throw 'classes.dex missing' }

Write-Host 'Adding dex...'
& $Python -c "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1], 'a', zipfile.ZIP_DEFLATED); z.write(sys.argv[2], 'classes.dex'); z.close()" $baseApk $dexFile
if ($LASTEXITCODE -ne 0) { throw 'adding classes.dex failed' }

Write-Host 'Aligning...'
& $zipalign -f 4 $baseApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

if (-not (Test-Path -LiteralPath $keystore)) {
    Write-Host 'Creating a local self-signed release key...'
    & $keytool -genkeypair -keystore $keystore -storepass noir8pass -keypass noir8pass `
        -alias noir8 -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=NOIR 8, OU=Game, O=NOIR8, L=Shanghai, ST=Shanghai, C=CN" -noprompt
    if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
}

Write-Host 'Signing...'
& $apksigner sign --ks $keystore --ks-key-alias noir8 `
    --ks-pass pass:noir8pass --key-pass pass:noir8pass `
    --out $signed $aligned
if ($LASTEXITCODE -ne 0) { throw 'apksigner failed' }

Write-Host 'Verifying...'
& $apksigner verify --verbose $signed
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify failed' }

Get-Item -LiteralPath $signed | Select-Object FullName, Length, LastWriteTime
