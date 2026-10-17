// Copies the one-file build to the repo root and zips it. The README links to
// the .zip because GitHub serves it as a one-click download, while a raw .html
// link opens as page source.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';

const NAME = 'ServerFarmTycoon.html';
copyFileSync('dist/index.html', NAME);

// Minimal single-entry ZIP, stored uncompressed: avoids a dependency and the
// file is only ~40 KB.
const data = readFileSync(NAME);
const name = Buffer.from(NAME);
const crc = crc32(data);
// Fixed 1980-01-01 timestamp keeps the zip byte-identical between builds.
const DOS_DATE = (1 << 5) | 1;

const local = Buffer.alloc(30);
local.writeUInt32LE(0x04034b50, 0);
local.writeUInt16LE(20, 4); // version needed
local.writeUInt16LE(DOS_DATE, 12);
local.writeUInt32LE(crc, 14);
local.writeUInt32LE(data.length, 18);
local.writeUInt32LE(data.length, 22);
local.writeUInt16LE(name.length, 26);

const central = Buffer.alloc(46);
central.writeUInt32LE(0x02014b50, 0);
central.writeUInt16LE(20, 4); // version made by
central.writeUInt16LE(20, 6); // version needed
central.writeUInt16LE(DOS_DATE, 14);
central.writeUInt32LE(crc, 16);
central.writeUInt32LE(data.length, 20);
central.writeUInt32LE(data.length, 24);
central.writeUInt16LE(name.length, 28);

const centralOffset = local.length + name.length + data.length;
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(1, 8);
end.writeUInt16LE(1, 10);
end.writeUInt32LE(central.length + name.length, 12);
end.writeUInt32LE(centralOffset, 16);

writeFileSync('ServerFarmTycoon.zip', Buffer.concat([local, name, data, central, name, end]));
console.log(`Wrote ${NAME} and ServerFarmTycoon.zip`);
