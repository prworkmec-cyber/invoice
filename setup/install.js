// Puts the SCAN INVOICE icon on the desktop. Run once by the setup file with Windows' cscript.exe.
var sh = new ActiveXObject('WScript.Shell'), dir = WScript.Arguments(0);
var file = sh.SpecialFolders('Desktop') + '\\SCAN INVOICE.lnk', k = sh.CreateShortcut(file);
k.TargetPath = dir + '\\node.exe';
k.Arguments = '"' + dir + '\\helper.js" --open';
k.WorkingDirectory = dir;
k.IconLocation = dir + '\\icon.ico';
k.Description = 'WORKMEC Invoice Scan';
k.WindowStyle = 7; // minimised
k.Save();
sh.Run('"' + file + '"');
