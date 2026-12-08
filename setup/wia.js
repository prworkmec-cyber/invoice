// Talks to the scanner through Windows (WIA). Run by helper.js with Windows' own cscript.exe.
// Old JavaScript on purpose. Output values are URL-encoded, one result per line.
function out(kind, a, b) { WScript.Echo(kind + '|' + encodeURIComponent(a || '') + '|' + encodeURIComponent(b || '')); }
function code(e) { return ((e.number || 0) >>> 0).toString(16).toUpperCase(); }
function each(list, fn) { for (var en = new Enumerator(list); !en.atEnd(); en.moveNext()) { if (fn(en.item())) return; } }
function prop(obj, id) { var r = null; each(obj.Properties, function (p) { if (p.PropertyID == id) { r = p; return true; } }); return r; }
function val(obj, id) { try { var p = prop(obj, id); return p ? p.Value : null; } catch (e) { return null; } }
function set(obj, id, v) { try { var p = prop(obj, id); if (!p) return false; p.Value = v; return true; } catch (e) { return false; } }

function connect(id) {
  var dev = null;
  each(new ActiveXObject('WIA.DeviceManager').DeviceInfos, function (i) { if (i.DeviceID == id) { dev = i.Connect(); return true; } });
  if (!dev) throw { number: 0x80210015 | 0, message: 'Scanner not found' };
  return dev;
}
function prepare(item, dpi) {
  set(item, 6146, 1);                       // colour
  set(item, 6147, dpi); set(item, 6148, dpi);
  set(item, 6149, 0); set(item, 6150, 0);
  var size = [[6151, 8.27], [6152, 11.69]]; // A4, or the most the scanner allows
  for (var i = 0; i < 2; i++) {
    var want = Math.floor(size[i][1] * dpi), p = prop(item, size[i][0]);
    if (p) { try { if (p.SubType == 1 && p.SubTypeMax > 0 && p.SubTypeMax < want) want = p.SubTypeMax; } catch (e) { } try { p.Value = want; } catch (e2) { } }
  }
}
function savePage(item, dir, n) {
  var img = item.Transfer('{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}');
  var ip = new ActiveXObject('WIA.ImageProcess');
  ip.Filters.Add(ip.FilterInfos('Convert').FilterID);
  ip.Filters(1).Properties('FormatID').Value = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}';
  ip.Filters(1).Properties('Quality').Value = 88;
  var file = dir + '\\page' + n + '.jpg';
  ip.Apply(img).SaveFile(file);
  out('PAGE', file);
}
function scan(id, source, dir) {
  var dev = connect(id), feeder = false, n = 0, item;
  if (source != 'Glass') {
    var has = (val(dev, 3086) || 0) & 1, st = val(dev, 3087);
    if (source == 'Feeder' && !has) { out('ERROR', 'NOFEEDER'); return; }
    feeder = !!has && !(source == 'Auto' && st !== null && !(st & 1));
  }
  if (feeder) {
    if (set(dev, 3088, 1)) set(dev, 3096, 1);
    else if (source == 'Feeder') { out('ERROR', 'NOFEEDER'); return; }
    else feeder = false;
  }
  if (feeder) {
    item = dev.Items(1); prepare(item, 300);
    while (n < 100) {
      try { savePage(item, dir, n + 1); n++; }
      catch (e) {
        // 80190199 (HTTP 409) is how some network HP scanners say "feeder is empty"
        if (code(e) == '80210003' || code(e) == '80190199') { if (n) return; if (source == 'Auto') break; }
        throw e;
      }
    }
    if (n) return;
    dev = connect(id);
  }
  set(dev, 3088, 2);
  item = dev.Items(1); prepare(item, 300);
  savePage(item, dir, 1);
}
try {
  var a = WScript.Arguments;
  if (a(0) == 'list') {
    each(new ActiveXObject('WIA.DeviceManager').DeviceInfos, function (i) {
      if (i.Type == 1) out('SCANNER', i.DeviceID, String(val(i, 7) || 'Scanner'));
    });
  } else if (a(0) == 'desktop') out('DESKTOP', new ActiveXObject('WScript.Shell').SpecialFolders('Desktop'));
  else scan(a(1), a(2), a(3));
  out('END');
} catch (err) { out('ERROR', code(err), err.message || err.description); }
