package com.aspire.learning;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {

    private static final String OTA_PREFS_NAME = "AspireOtaPrefs";
    private static final String KEY_OTA_VERSION = "ota_current_version";
    private static final String BUNDLES_DIR_NAME = "ota_bundles";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getCurrentVersion(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }
        SharedPreferences capPrefs = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        String serverPath = capPrefs.getString(WebView.CAP_SERVER_PATH, "");

        SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
        String version = otaPrefs.getString(KEY_OTA_VERSION, "");

        boolean hasValidBundle = serverPath != null
            && !serverPath.isEmpty()
            && new File(serverPath, "index.html").exists();

        if (!hasValidBundle) {
            version = "";
        }

        JSObject ret = new JSObject();
        ret.put("version", version);
        ret.put("serverBasePath", hasValidBundle ? serverPath : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndApply(PluginCall call) {
        String bundleUrl = call.getString("url", "");
        String version = call.getString("version", "");
        String expectedSha256 = call.getString("sha256", "");

        if (bundleUrl == null || bundleUrl.trim().isEmpty() || version == null || version.trim().isEmpty()) {
            call.reject("Missing url or version");
            return;
        }

        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }

        final String safeVersion = version.replaceAll("[^a-zA-Z0-9._-]", "_");

        executor.execute(() -> {
            File tempZip = new File(ctx.getCacheDir(), "ota_" + safeVersion + ".zip");
            File bundlesRoot = new File(ctx.getFilesDir(), BUNDLES_DIR_NAME);
            File stagingDir = new File(bundlesRoot, safeVersion + "_staging");
            File finalDir = new File(bundlesRoot, safeVersion);

            try {
                if (!bundlesRoot.exists()) {
                    bundlesRoot.mkdirs();
                }

                // If target version already extracted & valid, reuse it
                if (!new File(finalDir, "index.html").exists()) {
                    downloadFile(bundleUrl.trim(), tempZip);

                    if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                        String actualSha = computeSha256(tempZip);
                        if (!expectedSha256.trim().equalsIgnoreCase(actualSha)) {
                            throw new SecurityException("Bundle checksum mismatch");
                        }
                    }

                    deleteRecursive(stagingDir);
                    unzipSafely(tempZip, stagingDir);

                    if (!new File(stagingDir, "index.html").exists()) {
                        throw new IllegalStateException("Extracted bundle missing index.html");
                    }

                    deleteRecursive(finalDir);
                    if (!stagingDir.renameTo(finalDir)) {
                        throw new IllegalStateException("Failed to activate OTA bundle directory");
                    }
                }

                String finalPath = finalDir.getAbsolutePath();

                SharedPreferences capPrefs = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
                capPrefs.edit().putString(WebView.CAP_SERVER_PATH, finalPath).apply();

                SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
                otaPrefs.edit().putString(KEY_OTA_VERSION, version.trim()).apply();

                cleanupOldBundles(bundlesRoot, finalDir.getName());

                if (getBridge() != null) {
                    getBridge().setServerBasePath(finalPath);
                }

                JSObject ret = new JSObject();
                ret.put("applied", true);
                ret.put("version", version.trim());
                ret.put("path", finalPath);
                call.resolve(ret);
            } catch (Exception err) {
                deleteRecursive(stagingDir);
                call.reject("OTA update failed: " + err.getMessage(), err);
            } finally {
                if (tempZip.exists()) {
                    tempZip.delete();
                }
            }
        });
    }

    @PluginMethod
    public void resetToBundled(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE)
                .edit()
                .putString(WebView.CAP_SERVER_PATH, "")
                .apply();
            ctx.getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE)
                .edit()
                .putString(KEY_OTA_VERSION, "")
                .apply();
        }
        if (getBridge() != null) {
            getBridge().setServerAssetPath("public");
        }
        JSObject ret = new JSObject();
        ret.put("reset", true);
        call.resolve(ret);
    }

    private void downloadFile(String urlStr, File outFile) throws Exception {
        HttpURLConnection conn = null;
        int redirects = 0;
        String currentUrl = urlStr;
        while (redirects < 5) {
            URL url = new URL(currentUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) break;
                currentUrl = location;
                redirects++;
                continue;
            }
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code + " downloading OTA bundle");
            }
            break;
        }

        if (conn == null) {
            throw new IllegalStateException("Failed to open connection");
        }

        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             FileOutputStream out = new FileOutputStream(outFile)) {
            byte[] buf = new byte[8192];
            int len;
            while ((len = in.read(buf)) != -1) {
                out.write(buf, 0, len);
            }
            out.flush();
        } finally {
            conn.disconnect();
        }
    }

    private String computeSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buf = new byte[8192];
            int len;
            while ((len = in.read(buf)) != -1) {
                digest.update(buf, 0, len);
            }
        }
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }

    private void unzipSafely(File zipFile, File targetDir) throws Exception {
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IllegalStateException("Could not create OTA staging directory");
        }
        String canonicalDest = targetDir.getCanonicalPath() + File.separator;

        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            byte[] buf = new byte[8192];
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(targetDir, entry.getName());
                String canonicalOut = outFile.getCanonicalPath();
                if (!canonicalOut.startsWith(canonicalDest) && !canonicalOut.equals(targetDir.getCanonicalPath())) {
                    throw new SecurityException("Blocked unsafe zip entry: " + entry.getName());
                }

                if (entry.isDirectory()) {
                    if (!outFile.exists() && !outFile.mkdirs()) {
                        throw new IllegalStateException("Failed creating dir: " + outFile.getAbsolutePath());
                    }
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IllegalStateException("Failed creating parent dir: " + parent.getAbsolutePath());
                    }
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int count;
                        while ((count = zis.read(buf)) != -1) {
                            fos.write(buf, 0, count);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private void cleanupOldBundles(File bundlesRoot, String keepName) {
        File[] children = bundlesRoot.listFiles();
        if (children == null) return;
        Arrays.sort(children, Comparator.comparingLong(File::lastModified).reversed());
        int kept = 0;
        for (File child : children) {
            if (child.getName().equals(keepName)) continue;
            if (kept < 1 && child.isDirectory() && !child.getName().endsWith("_staging")) {
                kept++;
                continue;
            }
            deleteRecursive(child);
        }
    }

    private void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File c : children) {
                    deleteRecursive(c);
                }
            }
        }
        file.delete();
    }
}
