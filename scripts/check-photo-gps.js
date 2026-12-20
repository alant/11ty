// Finds photos with a GPS location in their EXIF or XMP. The repo is public, so an original photo's location
// is readable on GitHub even though the site's resized copies drop all metadata.
//
//   node scripts/check-photo-gps.js [files...]          check these (default: every image in git)
//   node scripts/check-photo-gps.js --staged            check the staged versions (what a commit would contain)
//   node scripts/check-photo-gps.js --strip [files...]  rewrite them without any metadata (not HEIC)
//
// Runs from the pre-commit hook (.githooks/pre-commit) with --staged, and in deploy.yml on all.
const { execFileSync } = require("child_process");
const fs = require("fs");
const sharp = require("sharp");

const IMAGE = /\.(jpe?g|png|webp|avif|heic|heif|tiff?)$/i;
const git = (...args) => execFileSync("git", args, { maxBuffer: 1 << 30 });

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
  const staged = args[0] === "--staged";
  let files = strip || staged ? args.slice(1) : args;
  if (strip && !files.length) {
    console.error("--strip needs the files to rewrite");
    process.exit(1);
  }
  if (staged) {
    files = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").toString().split("\0");
  } else if (!files.length) {
    files = git("ls-files", "-z").toString().split("\0");
  }
  files = files.filter((f) => IMAGE.test(f) && (staged || fs.existsSync(f)));

  if (strip) {
    for (const f of files) {
      const { format, compression } = await sharp(f).metadata();
      // sharp can read HEIC but its prebuilt binaries can't write it (AVIF, also "heif", is fine)
      if (compression === "hevc") {
        console.error(`can't rewrite HEIC: ${f} (export it as JPEG, or turn off location when sharing it)`);
        process.exitCode = 1;
        continue;
      }
      // rotate() bakes in the EXIF orientation, since the rewritten file has no metadata to carry it.
      // Re-encoded at high quality: this is the original the site resizes from.
      const out = format === "heif" ? "avif" : format;
      const data = await sharp(f).rotate().toFormat(out, { quality: 95 }).toBuffer();
      fs.writeFileSync(f, data);
      console.log(`stripped metadata: ${f}`);
    }
    return;
  }

  const located = [];
  for (const f of files) {
    // --staged reads the blob in the index: the working tree file may differ from what gets committed
    const { exif, xmp } = await sharp(staged ? git("show", `:${f}`) : f).metadata();
    const xmpGps = xmp && /GPS(Latitude|Longitude)\b/.test(xmp.toString("utf8"));
    if ((exif && hasGps(exif)) || xmpGps) located.push(f);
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
