# Inscrit la lecture de nuit dans le Planificateur de tâches de Windows, pour cet utilisateur seulement.
#   .\installer-nuit.ps1                 chaque nuit à 3 h 30
#   .\installer-nuit.ps1 -Heure 05:00    à une autre heure
#   .\installer-nuit.ps1 -Enlever        ne plus lire la nuit
# L'ordinateur n'est jamais réveillé : s'il dort à cette heure, la lecture part à son réveil.
param([string]$Heure = "03:30", [switch]$Enlever)
$ErrorActionPreference = "Stop"
$nom = "Veilleur, lecture de nuit"

if ($Enlever) {
  Unregister-ScheduledTask -TaskName $nom -Confirm:$false
  Write-Output "C'est fait : Veilleur ne lit plus la nuit."
  return
}

$node = (Get-Command node -ErrorAction Stop).Source
$dossier = $PSScriptRoot
$options = "--headless `"$node`" `"$dossier\veilleur.mjs`" nuit --planifiee"
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -Argument $options -WorkingDirectory $dossier
$quand = New-ScheduledTaskTrigger -Daily -At $Heure
$reglages = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 4)
Register-ScheduledTask -TaskName $nom -Action $action -Trigger $quand -Settings $reglages -Description "Veilleur lit les annonces parues et les autres sources publiques." -Force | Out-Null
$prochaine = (Get-ScheduledTaskInfo -TaskName $nom).NextRunTime
Write-Output "C'est fait : prochaine lecture le $($prochaine.ToString('dd/MM/yyyy')) à $($prochaine.ToString('HH:mm'))."
