const { execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const BUCKET_NAME = 'app-ota';

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

function collectFiles(dir, base = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full, base));
    } else if (entry.isFile()) {
      files.push({
        fullPath: full,
        relPath: path.relative(base, full).replace(/\\/g, '/')
      });
    }
  }
  return files;
}

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') {
    return zlib.crc32(buf) >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Create a standard ZIP archive buffer from dist/ using Node built-in zlib.
 */
function createZipBufferFromDir(dir) {
  const files = collectFiles(dir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const rawData = fs.readFileSync(file.fullPath);
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);
    const nameBuf = Buffer.from(file.relPath, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralDirBuf.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, endRecord]);
}

async function publishOtaUpdate() {
  const startTime = Date.now();
  loadEnvFile(path.join(rootDir, '.env'));

  const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const serviceKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env');
  }

  console.log('\n========================================');
  console.log('🚀 Building & Publishing Live App Update');
  console.log('========================================\n');

  execSync('npx vite build', { cwd: rootDir, stdio: 'inherit' });

  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing after vite build');
  }

  const zipBuf = createZipBufferFromDir(distDir);
  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const shortHash = sha256.slice(0, 8);
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const version = `ota-${stamp}-${shortHash}`;
  const bundleObjectPath = `bundles/${version}.zip`;

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // Ensure public OTA bucket exists
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!Array.isArray(buckets) || !buckets.some((b) => b.name === BUCKET_NAME)) {
    const { error: createErr } = await supabase.storage.createBucket(BUCKET_NAME, {
      public: true
    });
    if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
      throw new Error(`Failed creating storage bucket: ${createErr.message}`);
    }
  }

  console.log(`\n▶ Uploading OTA bundle (${(zipBuf.length / (1024 * 1024)).toFixed(2)} MB)...`);
  const { error: zipErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(bundleObjectPath, zipBuf, {
      contentType: 'application/zip',
      cacheControl: '31536000',
      upsert: true
    });
  if (zipErr) {
    throw new Error(`Bundle upload failed: ${zipErr.message}`);
  }

  const bundleUrl = `${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/${bundleObjectPath}`;
  const manifest = {
    version,
    bundleUrl,
    sha256,
    sizeBytes: zipBuf.length,
    builtAt: Date.now(),
    releasedAt: new Date().toISOString()
  };

  console.log('▶ Publishing latest.json manifest...');
  const { error: manifestErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload('latest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), {
      contentType: 'application/json',
      cacheControl: '0',
      upsert: true
    });
  if (manifestErr) {
    throw new Error(`Manifest upload failed: ${manifestErr.message}`);
  }

  // Keep only the 3 newest bundle zips in storage
  try {
    const { data: existingBundles } = await supabase.storage.from(BUCKET_NAME).list('bundles', {
      limit: 50,
      sortBy: { column: 'created_at', order: 'desc' }
    });
    if (Array.isArray(existingBundles) && existingBundles.length > 3) {
      const toDelete = existingBundles.slice(3).map((f) => `bundles/${f.name}`);
      await supabase.storage.from(BUCKET_NAME).remove(toDelete);
    }
  } catch {}

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('\n========================================');
  console.log(`✔ LIVE APP UPDATE PUBLISHED in ${elapsed}s!`);
  console.log(`📦 Version: ${version}`);
  console.log(`🌐 Manifest: ${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/latest.json`);
  console.log('📱 Installed APKs will auto-update on next launch/foreground.');
  console.log('========================================\n');
}

publishOtaUpdate().catch((err) => {
  console.error(`\n✖ OTA publish failed: ${err.message}`);
  process.exit(1);
});
