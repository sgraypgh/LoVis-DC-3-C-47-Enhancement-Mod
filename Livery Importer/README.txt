LOVIS LIVERY IMPORTER

Close MSFS before importing or installing liveries. Install LoVis and
Duckworks first. Unzip the livery before starting.

1. Double-click Import-LovisLivery.cmd. Select the original livery package
   folder, then choose the aircraft and loading configuration when asked.
2. The importer identifies the cockpit/exterior, copies the paint and its
   thumbnails, installs it into LoVis and updates the package layout.
   It asks you to choose a PNG/JPG picture if the source has no thumbnail.
   JPG previews are converted to PNG; missing button/side previews are
   filled from the main picture.
3. Wait for "Import complete", then start MSFS and select the paint under
   the LoVis aircraft.

No manual PowerShell commands or staging/backup folder setup are needed.
Working files are created automatically in Windows Temp. Verified backups
are saved automatically in Documents\LoVis Livery Backups; Windows' actual
Documents location is used, including a redirected OneDrive Documents folder.
The tools all live in this Livery Importer folder. Keep them together.
Normally the folder is inside the installed LoVis package, which is found
automatically. If you copied these tools elsewhere, the wizard asks for your
installed LoVis package folder. A normal Community junction is resolved to
its target. Close MSFS for the entire process.
The launcher runs from Windows Temp so it does not hold the package folder
open while it is replaced. If File Explorer is showing the selected package
or its Community folder, the importer asks permission to close matching
windows; other tabs in those windows may also close. Choose No to cancel.
Other programs can still lock the package; close them and retry only after
checking whether the import completed.

The original paint folder is not changed. Guided imports copy their textures,
so that source folder need not remain installed or active. Existing installed
liveries and maintenance records are preserved. Duplicate imports are rejected
without replacing the existing paint.

If Windows blocks scripts from a downloaded ZIP, use the ZIP's Properties >
Unblock before extracting it. The launcher does not change system security
settings or require administrator access.

Imported aircraft titles have separate maintenance records. Existing records
are not migrated. The installer rejects duplicate titles and conflicting
files; it is not an update or record-migration tool.

DELETE IMPORTED LIVERIES

Close MSFS, then double-click Delete-LovisLivery.cmd. Check the individual
aircraft entries to delete and confirm the selection. Cargo, Troop, Classic
and Retrofit entries can be selected independently. Only imports identifiable
by their LoVis metadata are offered; default paints are not deleted.
The tool backs up the whole package in Documents\LoVis Livery Backups and
updates the package layout. Maintenance records and original source liveries
are not deleted. Do not manually delete paint folders from the package.

The nine default Duckworks DC-3 paints are included with LoVis and do not
need importing. They reference the separately installed/streamed Microsoft
DC-3 and its default livery packages, which must remain available, as well as
Duckworks. Each uses its original Classic or Retrofit cockpit and exterior;
the cargo paints use the LoVis cargo configuration. Their titles have separate
maintenance records. If a streamed source livery is unavailable, its paint
may not appear correctly.

ADVANCED: DEFAULT PAINT THUMBNAILS

The default paint and standard loading-configuration previews are installed locally from the Microsoft DC-3
assets already available in MSFS; they are not redistributed with LoVis.
Loading configurations reuse the matching paint preview, which may depict
a different passenger or cargo exterior.
With MSFS running and its VFS projection available, run:

   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\Install-DefaultLiveryThumbnails.ps1" -Action Stage -StagingPath "<new folder outside Community>"

Close MSFS, then install the staged previews using an existing backup folder
outside Community and both packages:

   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\Install-DefaultLiveryThumbnails.ps1" -Action Install -StagingPath "<same staging folder>" -BasePackagePath "<real LoVis package folder>" -BackupRoot "<backup folder>"

This adds previews only and rebuilds the installed layout without removing
imported liveries. Existing different thumbnails are never overwritten.

Import-LovisLivery.cmd requires Import-LovisLivery.ps1 beside it.
Consolidate-LovisLiveries.ps1 is optional and is only for consolidating older
separate LoVis livery packages, not for normal new imports.
