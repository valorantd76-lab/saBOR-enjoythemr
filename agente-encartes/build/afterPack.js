'use strict';
// Grava ícone e informações de versão no .exe sem precisar do Wine
// (o electron-builder usa rcedit+Wine para isso quando compila no Linux).
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const ResEdit = await import('resedit');
  const { productFilename } = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);
  const version = context.packager.appInfo.version;

  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const ids = groups.length ? groups.map((g) => g.id) : [1];
  for (const id of ids) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, groups.length ? groups.find((g) => g.id === id).lang : 1033, iconFile.icons.map((i) => i.data));
  }
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const [a, b, c] = version.split('.').map(Number);
  vi.setFileVersion(a, b, c, 0, 1033);
  vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: 'Agente de Encartes',
    ProductName: 'Agente de Encartes',
    CompanyName: 'Agente de Encartes',
    LegalCopyright: 'Agente de Encartes',
    OriginalFilename: `${productFilename}.exe`,
    InternalName: 'agente-encartes',
    FileVersion: version,
    ProductVersion: version,
  });
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`  • ícone e versão gravados em ${path.basename(exePath)}`);
};
