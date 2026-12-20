// Finds photos with a GPS location in their EXIF. The repo is public, so an original photo's location
// is readable on GitHub even though the site's resized copies drop all metadata.
//
//   node scripts/check-photo-gps.js [files...]          check these (default: every image in git)
//   node scripts/check-photo-gps.js --strip [files...]  rewrite them without any metadata
//
// Runs from the pre-commit hook (.githooks/pre-commit) on staged images, and in deploy.yml on all.
const { execFileSync } = require("child_process");
const fs = require("fs");
const sharp = require("sharp");

const IMAGE = /\.(jpe?g|png|webp|avif|heic|heif|tiff?)$/i;

// True if the EXIF block (as sharp returns it: "Exif\0\0" + TIFF) has a GPS latitude or longitude
function hasGps(exif) {
  const tiff = exif.subarray(exif.toString("latin1", 0, 4) === "Exif" ? 6 : 0);
  if (tiff.length < 8) return false;
  const le = tiff.toString("latin1", 0, 2) === "II";
  const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const tags = (ifd) => {
    if (ifd + 2 > tiff.length) return new Map();
    const entries = new Map();
    for (let i = 0, n = u16(ifd); i < n && ifd + 14 + i * 12 <= tiff.length; i++) {
      const at = ifd + 2 + i * 12;
      entries.set(u16(at), u32(at + 8));
    }
    return entries;
  };
  const gpsIfd = tags(u32(4)).get(0x8825);
  if (gpsIfd === undefined) return false;
  const gps = tags(gpsIfd);
  return gps.has(0x0002) || gps.has(0x0004); // GPSLatitude, GPSLongitude
}

async function main() {
  const args = process.argv.slice(2);
  const strip = args[0] === "--strip";
  let files = strip ? args.slice(1) : args;
  if (strip && !files.length) {
    console.error("--strip needs the files to rewrite");
    process.exit(1);
  }
  if (!files.length) {
    files = execFileSync("git", ["ls-files", "-z"]).toString().split("\0");
  }
  files = files.filter((f) => IMAGE.test(f) && fs.existsSync(f));

  if (strip) {
    for (const f of files) {
      // rotate() bakes in the EXIF orientation, since the rewritten file has no metadata to carry it.
      // Re-encoded at high quality: this is the original the site resizes from.
      const { format } = await sharp(f).metadata();
      const data = await sharp(f).rotate().toFormat(format, { quality: 95 }).toBuffer();
      fs.writeFileSync(f, data);
      console.log(`stripped metadata: ${f}`);
    }
    return;
  }

  const located = [];
  for (const f of files) {
    const { exif } = await sharp(f).metadata();
    if (exif && hasGps(exif)) located.push(f);
  }
  if (located.length) {
    console.error("These photos contain a GPS location, which would be public in the repo:");
    for (const f of located) console.error(`  ${f}`);
    console.error("Remove it with: node scripts/check-photo-gps.js --strip <files>  (then git add them again)");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
