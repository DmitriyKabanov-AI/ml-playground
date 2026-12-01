param(
    [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path

Write-Host "ML Playground cleanup"
Write-Host "Project root: $ProjectRoot"

# The Compose file now reads .env from the project root.
# Do not delete config until the root .env exists.
$rootEnv = Join-Path $ProjectRoot ".env"
$configDir = Join-Path $ProjectRoot "config"
$legacyEnv = Join-Path $configDir ".env"

if (-not (Test-Path -LiteralPath $rootEnv -PathType Leaf)) {
    throw "Не найден корневой .env. Сначала вручную перемести config\.env в корень проекта как .env."
}

# If both copies exist, make sure they are identical before deleting config.
if (Test-Path -LiteralPath $legacyEnv -PathType Leaf) {
    $rootHash = (Get-FileHash -LiteralPath $rootEnv -Algorithm SHA256).Hash
    $legacyHash = (Get-FileHash -LiteralPath $legacyEnv -Algorithm SHA256).Hash
    if ($rootHash -ne $legacyHash) {
        throw "Корневой .env отличается от config\.env. Сверь файлы вручную; config не удалена."
    }
}

# Move Python helpers out of notebooks, preserving their relative paths.
$notebooksRoot = Join-Path $ProjectRoot "notebooks"
if (Test-Path -LiteralPath $notebooksRoot -PathType Container) {
    $checkpointDirs = Get-ChildItem -LiteralPath $notebooksRoot -Directory -Recurse -Force |
        Where-Object { $_.Name -eq ".ipynb_checkpoints" } |
        Sort-Object { $_.FullName.Length } -Descending

    foreach ($dir in $checkpointDirs) {
        Remove-Item -LiteralPath $dir.FullName -Recurse -Force
    }

    $pyFiles = Get-ChildItem -LiteralPath $notebooksRoot -File -Recurse -Force |
        Where-Object { $_.Extension -ieq ".py" }

    foreach ($file in $pyFiles) {
        $relative = $file.FullName.Substring($notebooksRoot.Length).TrimStart([char[]]@('\', '/'))
        $destination = Join-Path (Join-Path $ProjectRoot "notebook_support") $relative
        $destinationDir = Split-Path -Parent $destination
        New-Item -ItemType Directory -Path $destinationDir -Force | Out-Null
        if (Test-Path -LiteralPath $destination) {
            throw "Файл уже существует, не перезаписываю: $destination"
        }
        Move-Item -LiteralPath $file.FullName -Destination $destination
    }

    # Move any remaining non-notebook support files outside notebooks,
    # retaining their relative folder structure.
    $otherFiles = Get-ChildItem -LiteralPath $notebooksRoot -File -Recurse -Force |
        Where-Object { $_.Extension -ine ".ipynb" }

    foreach ($file in $otherFiles) {
        $relative = $file.FullName.Substring($notebooksRoot.Length).TrimStart([char[]]@('\', '/'))
        $destination = Join-Path (Join-Path $ProjectRoot "notebook_support") $relative
        $destinationDir = Split-Path -Parent $destination
        New-Item -ItemType Directory -Path $destinationDir -Force | Out-Null
        if (Test-Path -LiteralPath $destination) {
            throw "Файл уже существует, не перезаписываю: $destination"
        }
        Move-Item -LiteralPath $file.FullName -Destination $destination
    }

    # Remove empty folders left behind after moving support files.
    Get-ChildItem -LiteralPath $notebooksRoot -Directory -Recurse -Force |
        Sort-Object { $_.FullName.Length } -Descending |
        ForEach-Object {
            if (-not (Get-ChildItem -LiteralPath $_.FullName -Force | Select-Object -First 1)) {
                Remove-Item -LiteralPath $_.FullName -Force
            }
        }

    $remaining = Get-ChildItem -LiteralPath $notebooksRoot -File -Recurse -Force |
        Where-Object { $_.Extension -ine ".ipynb" }
    if ($remaining) {
        $paths = ($remaining | ForEach-Object { $_.FullName }) -join "`n"
        throw "В notebooks остались файлы не .ipynb:`n$paths"
    }
}

# Delete only the folders explicitly targeted by this cleanup.
# The supplied directory tree contains 'tests' (not 'tets').
foreach ($folderName in @("config", "tests", "tets", ".Trash-0")) {
    $path = Join-Path $ProjectRoot $folderName
    if (Test-Path -LiteralPath $path) {
        Remove-Item -LiteralPath $path -Recurse -Force
        Write-Host "Удалена папка: $folderName"
    }
}

# Create an inventory of Python files and notebooks after cleanup.
$inventory = Join-Path $ProjectRoot "BACKEND_FILE_INVENTORY.txt"
$lines = [System.Collections.Generic.List[string]]::new()
$lines.Add("PYTHON FILES")
$pythonFiles = Get-ChildItem -LiteralPath $ProjectRoot -File -Recurse -Force -Filter "*.py" |
    Where-Object {
        $_.FullName -notmatch '[\\/](\.git|node_modules|\.venv|venv|\.next)[\\/]'
    } |
    Sort-Object FullName

foreach ($file in $pythonFiles) {
    $lines.Add($file.FullName.Substring($ProjectRoot.Length).TrimStart([char[]]@('\', '/')))
}

$lines.Add("")
$lines.Add("JUPYTER NOTEBOOKS")
if (Test-Path -LiteralPath $notebooksRoot -PathType Container) {
    $notebooks = Get-ChildItem -LiteralPath $notebooksRoot -File -Recurse -Force -Filter "*.ipynb" |
        Sort-Object FullName
    foreach ($file in $notebooks) {
        $lines.Add($file.FullName.Substring($ProjectRoot.Length).TrimStart([char[]]@('\', '/')))
    }
}

Set-Content -LiteralPath $inventory -Value $lines -Encoding UTF8

Write-Host ""
Write-Host "Готово. Spark, spark-state, Dockerfile, db, data, models и artifacts не изменялись."
Write-Host "Список .py и .ipynb записан в BACKEND_FILE_INVENTORY.txt"
