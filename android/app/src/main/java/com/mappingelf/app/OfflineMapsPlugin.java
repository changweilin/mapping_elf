package com.mappingelf.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteException;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import btools.router.FormatJson;
import btools.router.OsmNodeNamed;
import btools.router.OsmTrack;
import btools.router.ProfileCache;
import btools.router.RoutingContext;
import btools.router.RoutingEngine;
import org.json.JSONArray;
import org.json.JSONException;
import org.mapsforge.core.graphics.GraphicFactory;
import org.mapsforge.core.graphics.TileBitmap;
import org.mapsforge.core.model.Tile;
import org.mapsforge.map.android.graphics.AndroidGraphicFactory;
import org.mapsforge.map.datastore.MapDataStore;
import org.mapsforge.map.layer.cache.InMemoryTileCache;
import org.mapsforge.map.layer.cache.TileCache;
import org.mapsforge.map.layer.renderer.DatabaseRenderer;
import org.mapsforge.map.layer.renderer.RendererJob;
import org.mapsforge.map.model.DisplayModel;
import org.mapsforge.map.reader.MapFile;
import org.mapsforge.map.rendertheme.ExternalRenderTheme;
import org.mapsforge.map.rendertheme.XmlRenderTheme;
import org.mapsforge.map.rendertheme.internal.MapsforgeThemes;
import org.mapsforge.map.rendertheme.rule.RenderThemeFuture;

@CapacitorPlugin(name = "OfflineMaps")
public class OfflineMapsPlugin extends Plugin {
    private static final String OFFLINE_MAP_DIR = "offline_maps";
    private static final String OFFLINE_MAP_THEME_DIR = "offline_map_themes";
    private static final String OFFLINE_ROUTING_DIR = "offline_routing_segments";
    private static final String BROUTER_PROFILES_DIR = "brouter_profiles";
    private static final String BROUTER_ASSETS_DIR = "brouter";
    private static final String BROUTER_PROFILES_VERSION = "1.7.11-r1";
    private static final String BROUTER_VERSION_FILE = "profile-version.txt";
    private static final long DEFAULT_ROUTING_TIMEOUT_MS = 30_000L;
    private static final long MAX_ROUTING_TIMEOUT_MS = 60_000L;
    private static final int MAX_CANCELLED_REQUEST_IDS = 128;
    private static final String[] BROUTER_ASSET_FILES = {
        "lookups.dat",
        "hiking-mountain.brf",
        "shortest.brf",
        "trekking.brf",
        "car-vario.brf",
        "moped.brf",
        "dummy.brf",
    };
    private static final Pattern RD5_FILENAME_PATTERN = Pattern.compile(
        "^([EeWw])(\\d{1,3})_([NnSs])(\\d{1,2})(?:\\s*\\(\\d+\\))?\\.rd5$"
    );
    private static final int COPY_BUFFER_SIZE = 256 * 1024;
    private static final int TILE_SIZE = 256;
    private static final int MAX_THEME_ZIP_ENTRIES = 5000;
    private static final long MAX_THEME_ZIP_BYTES = 100L * 1024L * 1024L;
    private static final int MAX_VECTOR_TILE_BYTES = 16 * 1024 * 1024;
    private static boolean mapsforgeGraphicFactoryReady = false;
    private final Map<String, MapsforgeRendererContext> mapsforgeRenderers = new HashMap<>();
    private final Map<String, SQLiteDatabase> mbtilesDatabases = new HashMap<>();
    private final Object routingStateLock = new Object();
    private final Object brouterProfilesLock = new Object();
    private RoutingEngine activeRoutingEngine = null;
    private String activeRoutingRequestId = null;
    private final Set<String> cancelledRoutingRequests = new HashSet<>();
    private final ExecutorService importExecutor = Executors.newSingleThreadExecutor(
        createDaemonThreadFactory("OfflineMapsImport")
    );
    private final ExecutorService tileExecutor = Executors.newFixedThreadPool(
        computeTilePoolSize(),
        createDaemonThreadFactory("OfflineMapsTile")
    );
    private final ExecutorService routingExecutor = Executors.newSingleThreadExecutor(
        createDaemonThreadFactory("OfflineRouting")
    );

    static int computeTilePoolSize() {
        return Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors()));
    }

    private static ThreadFactory createDaemonThreadFactory(String prefix) {
        AtomicInteger seq = new AtomicInteger(1);
        return (Runnable runnable) -> {
            Thread thread = new Thread(runnable, prefix + "-" + seq.getAndIncrement());
            thread.setDaemon(true);
            return thread;
        };
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (routingStateLock) {
            if (activeRoutingEngine != null) {
                activeRoutingEngine.terminate();
                activeRoutingEngine = null;
                activeRoutingRequestId = null;
            }
            cancelledRoutingRequests.clear();
        }
        importExecutor.shutdownNow();
        tileExecutor.shutdownNow();
        routingExecutor.shutdownNow();
        List<MapsforgeRendererContext> renderersToClose;
        synchronized (mapsforgeRenderers) {
            renderersToClose = new ArrayList<>(mapsforgeRenderers.values());
            mapsforgeRenderers.clear();
        }
        for (MapsforgeRendererContext ctx : renderersToClose) {
            ctx.close();
        }
        List<SQLiteDatabase> dbsToClose;
        synchronized (mbtilesDatabases) {
            dbsToClose = new ArrayList<>(mbtilesDatabases.values());
            mbtilesDatabases.clear();
        }
        for (SQLiteDatabase db : dbsToClose) {
            if (db != null && db.isOpen()) {
                db.close();
            }
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        JSObject result = new JSObject();
        result.put("supported", true);
        result.put("platform", "android");
        result.put("formats", new JSArray(Arrays.asList("mapsforge", "mbtiles")));
        result.put("renderFormats", new JSArray(Arrays.asList("mapsforge", "mbtiles")));
        result.put("renderThemes", true);
        result.put("offlineRouting", true);
        result.put("routingFormats", new JSArray(Arrays.asList("rd5")));
        result.put("storage", "app-private-file");
        call.resolve(result);
    }

    @PluginMethod
    public void importOfflineRoutingSegment(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleOfflineRoutingSegmentPicked");
    }

    @ActivityCallback
    private void handleOfflineRoutingSegmentPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        final Uri sourceUri = result.getData().getData();
        final Context appContext = getContext().getApplicationContext();
        final ContentResolver resolver = appContext.getContentResolver();
        final String displayName = queryDisplayName(resolver, sourceUri);
        final String canonicalName = canonicalRd5Filename(displayName);
        if (canonicalName == null) {
            call.reject("僅支援 BRouter .rd5 路網檔（如 E120_N20.rd5）");
            return;
        }

        importExecutor.execute(() -> {
            File tmpFile = null;
            try {
                File dir = getOfflineRoutingDir(appContext);
                File destination = validateOfflineMapPath(dir, new File(dir, canonicalName));
                tmpFile = validateOfflineMapPath(dir, new File(dir, canonicalName + ".tmp"));
                CopyResult copy = copyUriToFile(resolver, sourceUri, tmpFile);
                if (copy.sizeBytes <= 0) {
                    tmpFile.delete();
                    call.reject("離線路網檔內容為空");
                    return;
                }
                if (destination.exists() && !destination.delete()) {
                    throw new IOException("Cannot replace existing segment file");
                }
                if (!tmpFile.renameTo(destination)) {
                    throw new IOException("Cannot move segment file into place");
                }
                tmpFile = null;

                String tileName = canonicalName.substring(0, canonicalName.length() - 4);
                JSObject payload = new JSObject();
                payload.put("cancelled", false);
                payload.put("id", tileName);
                payload.put("tileName", tileName);
                payload.put("name", canonicalName);
                payload.put("filename", canonicalName);
                payload.put("format", "rd5");
                payload.put("sizeBytes", copy.sizeBytes);
                payload.put("checksumSha256", copy.sha256);
                payload.put("storedPath", destination.getAbsolutePath());
                payload.put("relativePath", OFFLINE_ROUTING_DIR + "/" + canonicalName);
                payload.put("platform", "android");
                call.resolve(payload);
            } catch (IOException | NoSuchAlgorithmException err) {
                if (tmpFile != null) tmpFile.delete();
                call.reject("離線路網匯入失敗", err);
            }
        });
    }

    @PluginMethod
    public void deleteOfflineRoutingSegment(PluginCall call) {
        try {
            Context appContext = getContext().getApplicationContext();
            File target = resolveOfflineRoutingFile(
                appContext,
                call.getString("storedPath"),
                call.getString("relativePath")
            );
            if (target == null) {
                call.reject("找不到離線路網檔案");
                return;
            }
            boolean existed = target.exists();
            boolean deleted = !existed || target.delete();
            if (!deleted) {
                call.reject("刪除離線路網檔案失敗");
                return;
            }
            JSObject result = new JSObject();
            result.put("deleted", existed);
            result.put("supported", true);
            call.resolve(result);
        } catch (IOException err) {
            call.reject("離線路網檔案路徑無效", err);
        }
    }

    @PluginMethod
    public void calculateOfflineRoute(PluginCall call) {
        final JSArray rawWaypoints = call.getArray("waypoints");
        if (rawWaypoints == null || rawWaypoints.length() < 2) {
            call.reject("離線算路至少需要 2 個航點");
            return;
        }

        final List<OsmNodeNamed> waypoints = new ArrayList<>(rawWaypoints.length());
        try {
            for (int i = 0; i < rawWaypoints.length(); i++) {
                JSONArray pair = rawWaypoints.getJSONArray(i);
                double lat = pair.getDouble(0);
                double lng = pair.getDouble(1);
                if (!Double.isFinite(lat) || !Double.isFinite(lng)
                    || lat < -90.0 || lat > 90.0 || lng < -180.0 || lng > 180.0) {
                    call.reject("航點座標無效");
                    return;
                }
                waypoints.add(toBrouterWaypoint(lat, lng, "via" + i));
            }
        } catch (JSONException err) {
            call.reject("航點座標格式無效", err);
            return;
        }

        final String profile = call.getString("profile", "hiking");
        final int alternativeIdx = call.getInt("alternativeIdx", 0);
        final Integer rawTimeout = call.getInt("timeoutMs");
        final long timeoutMs = rawTimeout == null
            ? DEFAULT_ROUTING_TIMEOUT_MS
            : Math.max(1000L, Math.min(MAX_ROUTING_TIMEOUT_MS, rawTimeout.longValue()));
        final String requestId = call.getString("requestId", "");
        final Context appContext = getContext().getApplicationContext();

        routingExecutor.execute(() -> {
            if (!requestId.isEmpty()) {
                synchronized (routingStateLock) {
                    if (cancelledRoutingRequests.remove(requestId)) {
                        JSObject cancelled = new JSObject();
                        cancelled.put("found", false);
                        cancelled.put("cancelled", true);
                        cancelled.put("reason", "cancelled");
                        call.resolve(cancelled);
                        return;
                    }
                }
            }

            try {
                File segmentDir = getOfflineRoutingDir(appContext);
                File[] rd5Files = segmentDir.listFiles((dir, name) ->
                    name != null && name.toLowerCase(Locale.ROOT).endsWith(".rd5")
                );
                if (rd5Files == null || rd5Files.length == 0) {
                    JSObject missing = new JSObject();
                    missing.put("found", false);
                    missing.put("reason", "no-segments");
                    call.resolve(missing);
                    return;
                }

                File profilesDir = ensureBrouterProfilesReady(appContext);
                File profileFile = new File(profilesDir, resolveBrouterProfileFilename(profile));
                OfflineRouteResult routeResult = runOfflineBrouter(
                    segmentDir,
                    profileFile,
                    waypoints,
                    alternativeIdx,
                    timeoutMs,
                    (RoutingEngine engine) -> {
                        synchronized (routingStateLock) {
                            activeRoutingEngine = engine;
                            activeRoutingRequestId = requestId;
                            if (!requestId.isEmpty() && cancelledRoutingRequests.remove(requestId)) {
                                engine.terminate();
                            }
                        }
                    }
                );

                JSObject payload = new JSObject();
                payload.put("found", routeResult.found);
                payload.put("cancelled", routeResult.cancelled);
                if (routeResult.reason != null) payload.put("reason", routeResult.reason);
                if (routeResult.error != null) payload.put("error", routeResult.error);
                if (routeResult.found) {
                    payload.put("geojson", routeResult.geojson);
                    payload.put("distance", routeResult.distance);
                    payload.put("ascend", routeResult.ascend);
                    payload.put("totalSeconds", routeResult.totalSeconds);
                }
                call.resolve(payload);
            } catch (IOException | RuntimeException err) {
                JSObject failure = new JSObject();
                failure.put("found", false);
                failure.put("reason", "routing-error");
                failure.put("error", err.getMessage() == null ? "Offline routing failed" : err.getMessage());
                call.resolve(failure);
            } finally {
                synchronized (routingStateLock) {
                    if (requestId.isEmpty() || requestId.equals(activeRoutingRequestId)) {
                        activeRoutingEngine = null;
                        activeRoutingRequestId = null;
                    }
                    if (!requestId.isEmpty()) {
                        cancelledRoutingRequests.remove(requestId);
                    }
                }
            }
        });
    }

    @PluginMethod
    public void cancelOfflineRoute(PluginCall call) {
        final String requestId = call.getString("requestId", "");
        synchronized (routingStateLock) {
            if (!requestId.isEmpty()) {
                if (cancelledRoutingRequests.size() >= MAX_CANCELLED_REQUEST_IDS) {
                    cancelledRoutingRequests.clear();
                }
                cancelledRoutingRequests.add(requestId);
                if (requestId.equals(activeRoutingRequestId) && activeRoutingEngine != null) {
                    activeRoutingEngine.terminate();
                }
            } else if (activeRoutingEngine != null) {
                activeRoutingEngine.terminate();
            }
        }
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    @PluginMethod
    public void importOfflineMapSource(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleOfflineMapPicked");
    }

    @PluginMethod
    public void importOfflineMapTheme(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleOfflineMapThemePicked");
    }

    @PluginMethod
    public void deleteOfflineMapTheme(PluginCall call) {
        try {
            Context appContext = getContext().getApplicationContext();
            File themeDir = resolveOfflineMapThemeDir(appContext, call.getString("dirPath"), call.getString("relativeDirPath"));
            if (themeDir == null) {
                call.reject("找不到離線底圖主題目錄");
                return;
            }
            boolean existed = themeDir.exists();
            closeMapsforgeRenderersForThemeDir(themeDir);
            boolean deleted = !existed || deleteRecursively(themeDir);
            if (!deleted) {
                call.reject("刪除離線底圖主題失敗");
                return;
            }
            JSObject result = new JSObject();
            result.put("deleted", existed);
            result.put("supported", true);
            call.resolve(result);
        } catch (IOException err) {
            call.reject("離線底圖主題路徑無效", err);
        }
    }

    @PluginMethod
    public void deleteOfflineMapSource(PluginCall call) {
        try {
            Context appContext = getContext().getApplicationContext();
            File target = resolveOfflineMapFile(appContext, call.getString("storedPath"), call.getString("relativePath"));
            if (target == null) {
                call.reject("找不到離線底圖檔案");
                return;
            }

            boolean existed = target.exists();
            closeMapsforgeRenderer(target);
            closeMbtilesDatabase(target);
            boolean deleted = !existed || target.delete();
            if (!deleted) {
                call.reject("刪除離線底圖檔案失敗");
                return;
            }

            JSObject result = new JSObject();
            result.put("deleted", existed);
            result.put("supported", true);
            call.resolve(result);
        } catch (IOException err) {
            call.reject("離線底圖檔案路徑無效", err);
        }
    }

    @ActivityCallback
    private void handleOfflineMapPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        final Uri sourceUri = result.getData().getData();
        final Context appContext = getContext().getApplicationContext();
        final ContentResolver resolver = appContext.getContentResolver();
        final String displayName = queryDisplayName(resolver, sourceUri);
        final String mimeType = resolver.getType(sourceUri);
        final String extension = extensionFromName(displayName);
        final String format = formatFor(extension, mimeType);
        if (format == null) {
            call.reject("僅支援 Mapsforge .map 與 MBTiles 檔案");
            return;
        }

        importExecutor.execute(() -> {
            try {
                File destination = uniqueDestinationFile(appContext, safeFilename(displayName, format));
                CopyResult copy = copyUriToFile(resolver, sourceUri, destination);
                JSObject payload = new JSObject();
                payload.put("cancelled", false);
                payload.put("name", displayName);
                payload.put("filename", destination.getName());
                payload.put("format", format);
                payload.put("mimeType", mimeType == null ? "" : mimeType);
                payload.put("sizeBytes", copy.sizeBytes);
                payload.put("checksumSha256", copy.sha256);
                payload.put("storedPath", destination.getAbsolutePath());
                payload.put("relativePath", OFFLINE_MAP_DIR + "/" + destination.getName());
                payload.put("uri", Uri.fromFile(destination).toString());
                payload.put("originalUri", sourceUri.toString());
                payload.put("platform", "android");
                payload.put("rendererStatus", "ready");
                if ("mbtiles".equals(format)) {
                    appendMbtilesMetadata(payload, destination);
                } else if ("mapsforge".equals(format)) {
                    payload.put("tileMimeType", "image/png");
                }
                call.resolve(payload);
            } catch (IOException | NoSuchAlgorithmException err) {
                call.reject("離線底圖匯入失敗", err);
            }
        });
    }

    @ActivityCallback
    private void handleOfflineMapThemePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        final Uri sourceUri = result.getData().getData();
        final Context appContext = getContext().getApplicationContext();
        final ContentResolver resolver = appContext.getContentResolver();
        final String displayName = queryDisplayName(resolver, sourceUri);
        final String mimeType = resolver.getType(sourceUri);
        final String extension = extensionFromName(displayName);
        final String themeFormat = themeFormatFor(extension, mimeType);
        if (themeFormat == null) {
            call.reject("僅支援 Mapsforge .xml 或 .zip 主題風格檔");
            return;
        }

        importExecutor.execute(() -> {
            File themeDir = null;
            try {
                File baseDir = getOfflineMapThemeDir(appContext);
                themeDir = uniqueThemeDir(baseDir, safeThemeDirName(displayName));
                if (!themeDir.mkdirs()) {
                    throw new IOException("Cannot create offline map theme directory");
                }

                final File xmlFile;
                final CopyResult copy;
                if ("xml".equals(themeFormat)) {
                    xmlFile = new File(themeDir, safeThemeFilename(displayName));
                    copy = copyUriToFile(resolver, sourceUri, xmlFile);
                    if (!isRenderThemeXml(xmlFile)) {
                        deleteRecursively(themeDir);
                        call.reject("檔案不是有效的 Mapsforge 主題 XML");
                        return;
                    }
                } else {
                    InputStream rawInput = resolver.openInputStream(sourceUri);
                    if (rawInput == null) throw new IOException("Cannot open selected theme archive");
                    try (InputStream input = rawInput) {
                        copy = extractThemeZip(input, themeDir);
                    }
                    xmlFile = findRenderThemeXml(themeDir);
                    if (xmlFile == null) {
                        deleteRecursively(themeDir);
                        call.reject("壓縮檔內找不到有效的 Mapsforge 主題 XML");
                        return;
                    }
                }

                File filesRoot = appContext.getFilesDir().getCanonicalFile();
                String rootPrefix = filesRoot.getCanonicalPath() + File.separator;
                String canonicalXml = xmlFile.getCanonicalPath();
                String canonicalDir = themeDir.getCanonicalPath();
                String relativeXmlPath = canonicalXml.startsWith(rootPrefix)
                    ? canonicalXml.substring(rootPrefix.length()).replace(File.separatorChar, '/')
                    : OFFLINE_MAP_THEME_DIR + "/" + themeDir.getName() + "/" + xmlFile.getName();
                String relativeDirPath = canonicalDir.startsWith(rootPrefix)
                    ? canonicalDir.substring(rootPrefix.length()).replace(File.separatorChar, '/')
                    : OFFLINE_MAP_THEME_DIR + "/" + themeDir.getName();

                JSObject payload = new JSObject();
                payload.put("cancelled", false);
                payload.put("name", displayName);
                payload.put("filename", xmlFile.getName());
                payload.put("format", themeFormat);
                payload.put("xmlPath", canonicalXml);
                payload.put("relativeXmlPath", relativeXmlPath);
                payload.put("dirPath", canonicalDir);
                payload.put("relativeDirPath", relativeDirPath);
                payload.put("sizeBytes", copy.sizeBytes);
                payload.put("checksumSha256", copy.sha256);
                payload.put("platform", "android");
                call.resolve(payload);
            } catch (IOException | NoSuchAlgorithmException err) {
                if (themeDir != null) deleteRecursively(themeDir);
                call.reject("離線底圖主題匯入失敗", err);
            }
        });
    }

    @PluginMethod
    public void getOfflineMapTile(PluginCall call) {
        final String format = call.getString("format", "");
        if (!"mbtiles".equals(format) && !"mapsforge".equals(format)) {
            JSObject result = new JSObject();
            result.put("found", false);
            result.put("reason", "unsupported-format");
            call.resolve(result);
            return;
        }

        final Integer zValue = call.getInt("z");
        final Integer xValue = call.getInt("x");
        final Integer yValue = call.getInt("y");
        if (zValue == null || xValue == null || yValue == null) {
            call.reject("缺少圖磚座標");
            return;
        }

        final Context appContext = getContext().getApplicationContext();
        final String tileMimeFallback = call.getString("tileMimeType", "");
        final String themePath = call.getString("themePath");
        final String relativeThemePath = call.getString("relativeThemePath");
        final File target;
        final File themeFile;
        try {
            target = resolveOfflineMapFile(appContext, call.getString("storedPath"), call.getString("relativePath"));
            File resolvedTheme = null;
            if ("mapsforge".equals(format)
                && ((themePath != null && !themePath.trim().isEmpty())
                    || (relativeThemePath != null && !relativeThemePath.trim().isEmpty()))) {
                File candidate = resolveOfflineMapThemeFile(appContext, themePath, relativeThemePath);
                if (candidate != null && candidate.isFile()) {
                    resolvedTheme = candidate;
                }
            }
            themeFile = resolvedTheme;
        } catch (IOException err) {
            call.reject("讀取離線圖磚失敗", err);
            return;
        }
        if (target == null || !target.exists()) {
            call.reject("找不到離線底圖檔案");
            return;
        }

        tileExecutor.execute(() -> {
            try {
                byte[] tile = "mbtiles".equals(format)
                    ? readMbtilesTile(target, zValue, xValue, yValue)
                    : renderMapsforgeTile(appContext, target, themeFile, zValue, xValue, yValue);
                JSObject result = new JSObject();
                if (tile == null || tile.length == 0) {
                    result.put("found", false);
                } else {
                    String mimeType = "mapsforge".equals(format)
                        ? "image/png"
                        : detectTileMimeType(tile, tileMimeFallback);
                    if ("mbtiles".equals(format) && "application/x-protobuf".equals(mimeType)) {
                        tile = maybeGunzipTile(tile);
                    }
                    result.put("found", true);
                    result.put("mimeType", mimeType);
                    result.put("dataUrl", "data:" + mimeType + ";base64," + Base64.encodeToString(tile, Base64.NO_WRAP));
                }
                call.resolve(result);
            } catch (IOException | SQLiteException err) {
                call.reject("讀取離線圖磚失敗", err);
            }
        });
    }

    private File getOfflineMapDir(Context appContext) throws IOException {
        File dir = new File(appContext.getFilesDir(), OFFLINE_MAP_DIR);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Cannot create offline map directory");
        }
        return dir.getCanonicalFile();
    }

    private File getOfflineMapThemeDir(Context appContext) throws IOException {
        File dir = new File(appContext.getFilesDir(), OFFLINE_MAP_THEME_DIR);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Cannot create offline map theme directory");
        }
        return dir.getCanonicalFile();
    }

    private File resolveOfflineMapFile(Context appContext, String storedPath, String relativePath) throws IOException {
        File dir = getOfflineMapDir(appContext);
        File target = null;
        if (storedPath != null && !storedPath.trim().isEmpty()) {
            target = new File(storedPath);
        } else if (relativePath != null && !relativePath.trim().isEmpty()) {
            target = new File(appContext.getFilesDir(), relativePath);
        }
        return validateOfflineMapPath(dir, target);
    }

    private File resolveOfflineMapThemeFile(Context appContext, String themePath, String relativeThemePath) throws IOException {
        File dir = getOfflineMapThemeDir(appContext);
        File target = null;
        if (themePath != null && !themePath.trim().isEmpty()) {
            target = new File(themePath);
        } else if (relativeThemePath != null && !relativeThemePath.trim().isEmpty()) {
            target = new File(appContext.getFilesDir(), relativeThemePath);
        }
        return validateOfflineMapPath(dir, target);
    }

    private File resolveOfflineMapThemeDir(Context appContext, String dirPath, String relativeDirPath) throws IOException {
        File baseDir = getOfflineMapThemeDir(appContext);
        File target = null;
        if (dirPath != null && !dirPath.trim().isEmpty()) {
            target = new File(dirPath);
        } else if (relativeDirPath != null && !relativeDirPath.trim().isEmpty()) {
            target = new File(appContext.getFilesDir(), relativeDirPath);
        }
        File validated = validateOfflineMapPath(baseDir, target);
        if (validated != null && validated.getCanonicalPath().equals(baseDir.getCanonicalPath())) {
            throw new IOException("Cannot delete offline map theme root directory");
        }
        return validated;
    }

    static String themeFormatFor(String extension, String mimeType) {
        if ("xml".equals(extension)) return "xml";
        if ("zip".equals(extension)) return "zip";
        String type = mimeType == null ? "" : mimeType.toLowerCase(Locale.ROOT);
        if (type.contains("xml")) return "xml";
        if (type.contains("zip")) return "zip";
        return null;
    }

    static String safeThemeDirName(String displayName) {
        String name = displayName == null ? "" : displayName.trim();
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        name = name.replaceAll("[^a-zA-Z0-9._-]+", "_").replaceAll("^_+|_+$", "");
        return name.isEmpty() ? "theme" : (name.length() > 48 ? name.substring(0, 48) : name);
    }

    static String safeThemeFilename(String displayName) {
        String name = displayName == null || displayName.trim().isEmpty() ? "theme.xml" : displayName.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", "_").replaceAll("\\s+", " ").trim();
        if (name.isEmpty()) name = "theme.xml";
        if (!name.toLowerCase(Locale.ROOT).endsWith(".xml")) name += ".xml";
        return name;
    }

    private File uniqueThemeDir(File baseDir, String dirName) throws IOException {
        File candidate = new File(baseDir, dirName);
        int counter = 2;
        while (candidate.exists()) {
            candidate = new File(baseDir, dirName + "-" + counter);
            counter++;
        }
        return candidate.getCanonicalFile();
    }

    static boolean isRenderThemeXml(File xmlFile) {
        if (xmlFile == null || !xmlFile.isFile()) return false;
        byte[] buffer = new byte[8192];
        try (InputStream input = new FileInputStream(xmlFile)) {
            int read = input.read(buffer);
            if (read <= 0) return false;
            String head = new String(buffer, 0, read, StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
            return head.contains("<rendertheme");
        } catch (IOException err) {
            return false;
        }
    }

    static CopyResult extractThemeZip(InputStream rawInput, File themeDir)
        throws IOException, NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long totalBytes = 0;
        int entryCount = 0;
        byte[] buffer = new byte[COPY_BUFFER_SIZE];
        try (
            DigestInputStream digestInput = new DigestInputStream(rawInput, digest);
            ZipInputStream zip = new ZipInputStream(digestInput)
        ) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > MAX_THEME_ZIP_ENTRIES) {
                    throw new IOException("Theme zip has too many entries");
                }
                String entryName = entry.getName();
                if (entryName == null || entryName.trim().isEmpty()) {
                    zip.closeEntry();
                    continue;
                }
                File outFile = validateOfflineMapPath(themeDir, new File(themeDir, entryName));
                if (entry.isDirectory()) {
                    if (!outFile.exists() && !outFile.mkdirs()) {
                        throw new IOException("Cannot create theme directory: " + outFile.getName());
                    }
                    zip.closeEntry();
                    continue;
                }
                File parent = outFile.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    throw new IOException("Cannot create parent directory for theme file");
                }
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    int read;
                    while ((read = zip.read(buffer)) != -1) {
                        totalBytes += read;
                        if (totalBytes > MAX_THEME_ZIP_BYTES) {
                            throw new IOException("Theme zip exceeds maximum extracted size");
                        }
                        out.write(buffer, 0, read);
                    }
                }
                zip.closeEntry();
            }
        }
        return new CopyResult(totalBytes, bytesToHex(digest.digest()));
    }

    static File findRenderThemeXml(File rootDir) {
        if (rootDir == null || !rootDir.isDirectory()) return null;
        Deque<File> queue = new ArrayDeque<>();
        queue.add(rootDir);
        while (!queue.isEmpty()) {
            File dir = queue.poll();
            File[] children = dir.listFiles();
            if (children == null) continue;
            Arrays.sort(children, Comparator.comparing(File::getName));
            List<File> subDirs = new ArrayList<>();
            for (File child : children) {
                String name = child.getName();
                if ("__MACOSX".equals(name) || name.startsWith("._")) continue;
                if (child.isDirectory()) {
                    subDirs.add(child);
                } else if (name.toLowerCase(Locale.ROOT).endsWith(".xml") && isRenderThemeXml(child)) {
                    return child;
                }
            }
            queue.addAll(subDirs);
        }
        return null;
    }

    static boolean deleteRecursively(File target) {
        if (target == null || !target.exists()) return true;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        return target.delete();
    }

    static File validateOfflineMapPath(File baseDir, File target) throws IOException {
        if (target == null) return null;
        File canonicalTarget = target.getCanonicalFile();
        String dirPath = baseDir.getCanonicalPath();
        String targetPath = canonicalTarget.getCanonicalPath();
        if (!targetPath.equals(dirPath) && !targetPath.startsWith(dirPath + File.separator)) {
            throw new IOException("Target is outside offline map directory");
        }
        return canonicalTarget;
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) {
                    String name = cursor.getString(index);
                    if (name != null && !name.trim().isEmpty()) return name.trim();
                }
            }
        } catch (Exception ignored) {}

        String fallback = uri.getLastPathSegment();
        return fallback == null || fallback.trim().isEmpty() ? "offline-map" : fallback.trim();
    }

    static String extensionFromName(String name) {
        String lower = name == null ? "" : name.toLowerCase();
        int dot = lower.lastIndexOf('.');
        return dot >= 0 && dot < lower.length() - 1 ? lower.substring(dot + 1) : "";
    }

    static String formatFor(String extension, String mimeType) {
        if ("map".equals(extension)) return "mapsforge";
        if ("mbtiles".equals(extension)) return "mbtiles";
        String type = mimeType == null ? "" : mimeType.toLowerCase();
        if (type.contains("sqlite")) return "mbtiles";
        return null;
    }

    static String safeFilename(String displayName, String format) {
        String fallback = "offline-map." + ("mbtiles".equals(format) ? "mbtiles" : "map");
        String name = displayName == null || displayName.trim().isEmpty() ? fallback : displayName.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", "_").replaceAll("\\s+", " ").trim();
        if (name.isEmpty()) name = fallback;
        if (!name.contains(".")) {
            name += "mbtiles".equals(format) ? ".mbtiles" : ".map";
        }
        return name;
    }

    private File uniqueDestinationFile(Context appContext, String filename) throws IOException {
        File dir = getOfflineMapDir(appContext);
        File candidate = new File(dir, filename);
        if (!candidate.exists()) return candidate;

        String base = filename;
        String ext = "";
        int dot = filename.lastIndexOf('.');
        if (dot > 0) {
            base = filename.substring(0, dot);
            ext = filename.substring(dot);
        }

        int counter = 2;
        while (candidate.exists()) {
            candidate = new File(dir, base + "-" + counter + ext);
            counter++;
        }
        return candidate;
    }

    private CopyResult copyUriToFile(ContentResolver resolver, Uri sourceUri, File destination)
        throws IOException, NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long total = 0;
        InputStream rawInput = resolver.openInputStream(sourceUri);
        if (rawInput == null) throw new IOException("Cannot open selected file");
        try (
            DigestInputStream input = new DigestInputStream(rawInput, digest);
            FileOutputStream output = new FileOutputStream(destination)
        ) {
            byte[] buffer = new byte[COPY_BUFFER_SIZE];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                total += read;
            }
        } catch (IOException err) {
            if (destination.exists()) destination.delete();
            throw err;
        }

        if (total <= 0 && destination.exists()) {
            total = destination.length();
        }
        return new CopyResult(total, bytesToHex(digest.digest()));
    }

    private void appendMbtilesMetadata(JSObject payload, File destination) {
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(destination.getAbsolutePath(), null, SQLiteDatabase.OPEN_READONLY)) {
            Map<String, String> metadata = readMbtilesMetadata(db);
            String tileFormat = metadata.get("format");
            if (tileFormat != null && !tileFormat.trim().isEmpty()) {
                String tileMimeType = mimeTypeForMbtilesFormat(tileFormat);
                payload.put("tileMimeType", tileMimeType);
            } else {
                byte[] sampleTile = peekSampleMbtilesTile(db);
                if ("application/x-protobuf".equals(detectTileMimeType(sampleTile, ""))) {
                    payload.put("tileMimeType", "application/x-protobuf");
                }
            }
            Integer minZoom = parseInteger(metadata.get("minzoom"));
            Integer maxZoom = parseInteger(metadata.get("maxzoom"));
            if (minZoom == null || maxZoom == null) {
                int[] zoomRange = queryMbtilesZoomRange(db);
                if (minZoom == null && zoomRange[0] >= 0) minZoom = zoomRange[0];
                if (maxZoom == null && zoomRange[1] >= 0) maxZoom = zoomRange[1];
            }
            if (minZoom != null) payload.put("minZoom", minZoom);
            if (maxZoom != null) payload.put("maxZoom", maxZoom);

            JSObject bounds = parseMbtilesBounds(metadata.get("bounds"));
            if (bounds != null) payload.put("bounds", bounds);
            String attribution = metadata.get("attribution");
            if (attribution != null && !attribution.trim().isEmpty()) payload.put("attribution", attribution);
        } catch (Exception ignored) {
            // Imported MBTiles can still be listed even if optional metadata is absent or malformed.
        }
    }

    private Map<String, String> readMbtilesMetadata(SQLiteDatabase db) {
        Map<String, String> metadata = new HashMap<>();
        try (Cursor cursor = db.rawQuery("SELECT name, value FROM metadata", null)) {
            while (cursor.moveToNext()) {
                metadata.put(cursor.getString(0), cursor.getString(1));
            }
        } catch (Exception ignored) {}
        return metadata;
    }

    private int[] queryMbtilesZoomRange(SQLiteDatabase db) {
        int[] zoomRange = new int[] { -1, -1 };
        try (Cursor cursor = db.rawQuery("SELECT MIN(zoom_level), MAX(zoom_level) FROM tiles", null)) {
            if (cursor.moveToFirst()) {
                if (!cursor.isNull(0)) zoomRange[0] = cursor.getInt(0);
                if (!cursor.isNull(1)) zoomRange[1] = cursor.getInt(1);
            }
        } catch (Exception ignored) {}
        return zoomRange;
    }

    private byte[] peekSampleMbtilesTile(SQLiteDatabase db) {
        try (Cursor cursor = db.rawQuery("SELECT tile_data FROM tiles LIMIT 1", null)) {
            if (cursor.moveToFirst() && !cursor.isNull(0)) {
                return cursor.getBlob(0);
            }
        } catch (Exception ignored) {}
        return null;
    }

    static Integer parseInteger(String value) {
        if (value == null) return null;
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException err) {
            return null;
        }
    }

    private JSObject parseMbtilesBounds(String value) {
        if (value == null || value.trim().isEmpty()) return null;
        String[] parts = value.split(",");
        if (parts.length != 4) return null;
        try {
            double west = Double.parseDouble(parts[0].trim());
            double south = Double.parseDouble(parts[1].trim());
            double east = Double.parseDouble(parts[2].trim());
            double north = Double.parseDouble(parts[3].trim());
            JSObject bounds = new JSObject();
            bounds.put("north", north);
            bounds.put("south", south);
            bounds.put("east", east);
            bounds.put("west", west);
            return bounds;
        } catch (NumberFormatException err) {
            return null;
        }
    }

    private SQLiteDatabase getMbtilesDatabase(File target) throws IOException {
        String key = target.getCanonicalPath();
        synchronized (mbtilesDatabases) {
            SQLiteDatabase existing = mbtilesDatabases.get(key);
            if (existing != null && existing.isOpen()) return existing;
            SQLiteDatabase opened = SQLiteDatabase.openDatabase(
                key,
                null,
                SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS
            );
            mbtilesDatabases.put(key, opened);
            return opened;
        }
    }

    private void closeMbtilesDatabase(File target) throws IOException {
        String key = target.getCanonicalPath();
        SQLiteDatabase db;
        synchronized (mbtilesDatabases) {
            db = mbtilesDatabases.remove(key);
        }
        if (db != null && db.isOpen()) {
            db.close();
        }
    }

    private byte[] readMbtilesTile(File target, int z, int x, int y) throws IOException {
        SQLiteDatabase db = getMbtilesDatabase(target);
        int flippedY = ((1 << z) - 1) - y;
        byte[] tile = queryMbtilesTile(db, z, x, flippedY);
        if (tile != null) return tile;
        return queryMbtilesTile(db, z, x, y);
    }

    private byte[] queryMbtilesTile(SQLiteDatabase db, int z, int x, int y) {
        try (Cursor cursor = db.rawQuery(
            "SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ? LIMIT 1",
            new String[] { String.valueOf(z), String.valueOf(x), String.valueOf(y) }
        )) {
            if (cursor.moveToFirst()) return cursor.getBlob(0);
        }
        return null;
    }

    private byte[] renderMapsforgeTile(Context appContext, File target, File themeFile, int z, int x, int y) throws IOException {
        MapsforgeRendererContext rendererContext = getMapsforgeRenderer(appContext, target, themeFile);
        Tile tile = new Tile(x, y, (byte) z, TILE_SIZE);
        return rendererContext.renderTile(tile);
    }

    private MapsforgeRendererContext getMapsforgeRenderer(Context appContext, File target, File themeFile) throws IOException {
        ensureMapsforgeGraphicFactory(appContext);
        String themeKey = themeFile != null ? themeFile.getCanonicalPath() : "default";
        String key = target.getCanonicalPath() + "|" + themeKey;
        synchronized (mapsforgeRenderers) {
            MapsforgeRendererContext existing = mapsforgeRenderers.get(key);
            if (existing != null) return existing;

            MapsforgeRendererContext created = new MapsforgeRendererContext(target, themeFile, AndroidGraphicFactory.INSTANCE, computeTilePoolSize());
            mapsforgeRenderers.put(key, created);
            return created;
        }
    }

    private void closeMapsforgeRenderer(File target) throws IOException {
        String prefix = target.getCanonicalPath() + "|";
        List<MapsforgeRendererContext> toClose = new ArrayList<>();
        synchronized (mapsforgeRenderers) {
            Iterator<Map.Entry<String, MapsforgeRendererContext>> it = mapsforgeRenderers.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<String, MapsforgeRendererContext> entry = it.next();
                if (entry.getKey().startsWith(prefix)) {
                    toClose.add(entry.getValue());
                    it.remove();
                }
            }
        }
        for (MapsforgeRendererContext ctx : toClose) {
            ctx.close();
        }
    }

    private void closeMapsforgeRenderersForThemeDir(File themeDir) throws IOException {
        String dirPath = themeDir.getCanonicalPath();
        String dirPrefix = dirPath + File.separator;
        List<MapsforgeRendererContext> toClose = new ArrayList<>();
        synchronized (mapsforgeRenderers) {
            Iterator<Map.Entry<String, MapsforgeRendererContext>> it = mapsforgeRenderers.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<String, MapsforgeRendererContext> entry = it.next();
                MapsforgeRendererContext ctx = entry.getValue();
                if (ctx.themeFile == null) continue;
                String themePath = ctx.themeFile.getCanonicalPath();
                if (themePath.equals(dirPath) || themePath.startsWith(dirPrefix)) {
                    toClose.add(ctx);
                    it.remove();
                }
            }
        }
        for (MapsforgeRendererContext ctx : toClose) {
            ctx.close();
        }
    }

    private void ensureMapsforgeGraphicFactory(Context appContext) {
        synchronized (OfflineMapsPlugin.class) {
            if (!mapsforgeGraphicFactoryReady) {
                AndroidGraphicFactory.createInstance(appContext);
                mapsforgeGraphicFactoryReady = true;
            }
        }
    }

    static String mimeTypeForMbtilesFormat(String format) {
        String lower = format == null ? "" : format.toLowerCase(Locale.ROOT).trim();
        if (lower.contains("jpg") || lower.contains("jpeg")) return "image/jpeg";
        if (lower.contains("webp")) return "image/webp";
        if (lower.contains("pbf") || lower.contains("mvt")) return "application/x-protobuf";
        return "image/png";
    }

    static String detectTileMimeType(byte[] tile, String fallback) {
        if (tile != null && tile.length >= 8
            && tile[0] == (byte) 0x89
            && tile[1] == 0x50
            && tile[2] == 0x4e
            && tile[3] == 0x47) {
            return "image/png";
        }
        if (tile != null && tile.length >= 3 && tile[0] == (byte) 0xff && tile[1] == (byte) 0xd8 && tile[2] == (byte) 0xff) {
            return "image/jpeg";
        }
        if (tile != null && tile.length >= 12
            && tile[0] == 0x52
            && tile[1] == 0x49
            && tile[2] == 0x46
            && tile[3] == 0x46
            && tile[8] == 0x57
            && tile[9] == 0x45
            && tile[10] == 0x42
            && tile[11] == 0x50) {
            return "image/webp";
        }
        if (tile != null && tile.length >= 2 && tile[0] == (byte) 0x1f && tile[1] == (byte) 0x8b) {
            return "application/x-protobuf";
        }
        return fallback == null || fallback.trim().isEmpty() ? "image/png" : fallback.trim();
    }

    static byte[] maybeGunzipTile(byte[] tile) throws IOException {
        if (tile == null || tile.length < 2 || tile[0] != (byte) 0x1f || tile[1] != (byte) 0x8b) {
            return tile;
        }
        try (
            GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(tile));
            ByteArrayOutputStream out = new ByteArrayOutputStream()
        ) {
            byte[] buffer = new byte[8192];
            int total = 0;
            int read;
            while ((read = gzip.read(buffer)) != -1) {
                total += read;
                if (total > MAX_VECTOR_TILE_BYTES) {
                    throw new IOException("Vector tile exceeds maximum decompressed size");
                }
                out.write(buffer, 0, read);
            }
            return out.toByteArray();
        }
    }

    static String bytesToHex(byte[] bytes) {
        if (bytes == null) return "";
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            builder.append(String.format("%02x", value));
        }
        return builder.toString();
    }

    private static class MapsforgeWorker {
        final MapDataStore mapDataStore;
        final DatabaseRenderer renderer;

        MapsforgeWorker(File target, GraphicFactory graphicFactory, TileCache tileCache) {
            mapDataStore = new MapFile(target);
            renderer = new DatabaseRenderer(
                mapDataStore,
                graphicFactory,
                tileCache,
                null,
                true,
                false,
                null
            );
        }

        void close() {
            renderer.interruptAndDestroy();
            mapDataStore.close();
        }
    }

    private static class MapsforgeRendererContext {
        final File target;
        final File themeFile;
        final GraphicFactory graphicFactory;
        final DisplayModel displayModel;
        final RenderThemeFuture renderThemeFuture;
        final TileCache tileCache;
        final int poolSize;
        final BlockingQueue<MapsforgeWorker> availableWorkers;
        final List<MapsforgeWorker> allWorkers = new ArrayList<>();
        final AtomicInteger createdWorkers = new AtomicInteger(0);
        final ReentrantReadWriteLock rwLock = new ReentrantReadWriteLock();
        volatile boolean closed = false;

        MapsforgeRendererContext(File target, File themeFile, GraphicFactory graphicFactory, int poolSize) throws IOException {
            this.target = target;
            this.themeFile = themeFile;
            this.graphicFactory = graphicFactory;
            this.poolSize = poolSize;
            this.displayModel = new DisplayModel();
            this.tileCache = new InMemoryTileCache(64);
            XmlRenderTheme xmlRenderTheme = themeFile != null
                ? new ExternalRenderTheme(themeFile)
                : MapsforgeThemes.OSMARENDER;
            this.renderThemeFuture = new RenderThemeFuture(graphicFactory, xmlRenderTheme, displayModel);
            this.availableWorkers = new ArrayBlockingQueue<>(poolSize);
            new Thread(renderThemeFuture).start();
        }

        private MapsforgeWorker acquireWorker() throws InterruptedException {
            MapsforgeWorker worker = availableWorkers.poll();
            if (worker != null) return worker;

            synchronized (allWorkers) {
                if (createdWorkers.get() < poolSize) {
                    worker = new MapsforgeWorker(target, graphicFactory, tileCache);
                    allWorkers.add(worker);
                    createdWorkers.incrementAndGet();
                    return worker;
                }
            }
            return availableWorkers.take();
        }

        byte[] renderTile(Tile tile) throws IOException {
            rwLock.readLock().lock();
            try {
                if (closed) return null;
                MapsforgeWorker worker = null;
                TileBitmap tileBitmap = null;
                try {
                    worker = acquireWorker();
                    if (closed) return null;
                    RendererJob job = new RendererJob(
                        tile,
                        worker.mapDataStore,
                        renderThemeFuture,
                        displayModel,
                        1f,
                        false,
                        false
                    );
                    tileBitmap = worker.renderer.executeJob(job);
                    if (tileBitmap == null) return null;

                    ByteArrayOutputStream output = new ByteArrayOutputStream();
                    tileBitmap.compress(output);
                    return output.toByteArray();
                } catch (InterruptedException err) {
                    Thread.currentThread().interrupt();
                    return null;
                } catch (RuntimeException err) {
                    throw new IOException("Cannot render Mapsforge tile", err);
                } finally {
                    if (tileBitmap != null) {
                        tileBitmap.decrementRefCount();
                    }
                    if (worker != null) {
                        availableWorkers.offer(worker);
                    }
                }
            } finally {
                rwLock.readLock().unlock();
            }
        }

        void close() {
            rwLock.writeLock().lock();
            try {
                if (closed) return;
                closed = true;
                renderThemeFuture.decrementRefCount();
                synchronized (allWorkers) {
                    for (MapsforgeWorker worker : allWorkers) {
                        worker.close();
                    }
                    allWorkers.clear();
                }
                availableWorkers.clear();
                tileCache.destroy();
            } finally {
                rwLock.writeLock().unlock();
            }
        }
    }

    private static class CopyResult {
        final long sizeBytes;
        final String sha256;

        CopyResult(long sizeBytes, String sha256) {
            this.sizeBytes = sizeBytes;
            this.sha256 = sha256;
        }
    }

    interface EngineCreatedCallback {
        void onCreated(RoutingEngine engine);
    }

    static final class OfflineRouteResult {
        final boolean found;
        final boolean cancelled;
        final String reason;
        final String error;
        final String geojson;
        final int distance;
        final int ascend;
        final int totalSeconds;

        private OfflineRouteResult(
            boolean found,
            boolean cancelled,
            String reason,
            String error,
            String geojson,
            int distance,
            int ascend,
            int totalSeconds
        ) {
            this.found = found;
            this.cancelled = cancelled;
            this.reason = reason;
            this.error = error;
            this.geojson = geojson;
            this.distance = distance;
            this.ascend = ascend;
            this.totalSeconds = totalSeconds;
        }

        static OfflineRouteResult success(String geojson, int distance, int ascend, int totalSeconds) {
            return new OfflineRouteResult(true, false, null, null, geojson, distance, ascend, totalSeconds);
        }

        static OfflineRouteResult cancelled() {
            return new OfflineRouteResult(false, true, "cancelled", null, null, 0, 0, 0);
        }

        static OfflineRouteResult failure(String reason, String error) {
            return new OfflineRouteResult(false, false, reason, error, null, 0, 0, 0);
        }
    }

    private File getOfflineRoutingDir(Context appContext) throws IOException {
        File dir = new File(appContext.getFilesDir(), OFFLINE_ROUTING_DIR);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Cannot create offline routing segments directory");
        }
        return dir;
    }

    private File resolveOfflineRoutingFile(Context appContext, String storedPath, String relativePath) throws IOException {
        File baseDir = getOfflineRoutingDir(appContext);
        if (storedPath != null && !storedPath.trim().isEmpty()) {
            return validateOfflineMapPath(baseDir, new File(storedPath));
        }
        if (relativePath != null && !relativePath.trim().isEmpty()) {
            return validateOfflineMapPath(baseDir, new File(appContext.getFilesDir(), relativePath));
        }
        return null;
    }

    private File ensureBrouterProfilesReady(Context appContext) throws IOException {
        synchronized (brouterProfilesLock) {
            File targetDir = new File(appContext.getFilesDir(), BROUTER_PROFILES_DIR);
            if (!targetDir.exists() && !targetDir.mkdirs()) {
                throw new IOException("Cannot create BRouter profiles directory");
            }
            File versionFile = new File(targetDir, BROUTER_VERSION_FILE);
            boolean upToDate = false;
            if (versionFile.isFile()) {
                byte[] versionBytes = readSmallFileBytes(versionFile, 128);
                String currentVersion = new String(versionBytes, StandardCharsets.UTF_8).trim();
                upToDate = BROUTER_PROFILES_VERSION.equals(currentVersion);
            }
            if (upToDate) {
                for (String assetName : BROUTER_ASSET_FILES) {
                    if (!new File(targetDir, assetName).isFile()) {
                        upToDate = false;
                        break;
                    }
                }
            }
            if (!upToDate) {
                for (String assetName : BROUTER_ASSET_FILES) {
                    File outFile = new File(targetDir, assetName);
                    try (
                        InputStream in = appContext.getAssets().open(BROUTER_ASSETS_DIR + "/" + assetName);
                        FileOutputStream out = new FileOutputStream(outFile)
                    ) {
                        byte[] buffer = new byte[8192];
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            out.write(buffer, 0, read);
                        }
                    }
                }
                try (FileOutputStream out = new FileOutputStream(versionFile)) {
                    out.write(BROUTER_PROFILES_VERSION.getBytes(StandardCharsets.UTF_8));
                }
            }
            return targetDir;
        }
    }

    private static byte[] readSmallFileBytes(File file, int maxBytes) throws IOException {
        try (FileInputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[Math.min(maxBytes, 1024)];
            int total = 0;
            int read;
            while ((read = in.read(buffer)) != -1 && total < maxBytes) {
                int toWrite = Math.min(read, maxBytes - total);
                out.write(buffer, 0, toWrite);
                total += toWrite;
            }
            return out.toByteArray();
        }
    }

    static String canonicalRd5Filename(String displayName) {
        if (displayName == null) return null;
        String trimmed = displayName.trim();
        if (trimmed.isEmpty() || trimmed.contains("/") || trimmed.contains("\\")) {
            return null;
        }
        Matcher matcher = RD5_FILENAME_PATTERN.matcher(trimmed);
        if (!matcher.matches()) return null;
        String ew = matcher.group(1).toUpperCase(Locale.ROOT);
        int lonVal = Integer.parseInt(matcher.group(2));
        String ns = matcher.group(3).toUpperCase(Locale.ROOT);
        int latVal = Integer.parseInt(matcher.group(4));
        if (lonVal % 5 != 0 || latVal % 5 != 0) return null;
        if ("W".equals(ew) && lonVal == 0) ew = "E";
        if ("S".equals(ns) && latVal == 0) ns = "N";
        if ("E".equals(ew) && (lonVal < 0 || lonVal > 175)) return null;
        if ("W".equals(ew) && (lonVal < 5 || lonVal > 180)) return null;
        if ("N".equals(ns) && (latVal < 0 || latVal > 85)) return null;
        if ("S".equals(ns) && (latVal < 5 || latVal > 90)) return null;
        return String.format(Locale.ROOT, "%s%d_%s%d.rd5", ew, lonVal, ns, latVal);
    }

    static String resolveBrouterProfileFilename(String profileOrMode) {
        String key = profileOrMode == null ? "" : profileOrMode.trim().toLowerCase(Locale.ROOT);
        switch (key) {
            case "walking":
            case "foot":
            case "shortest":
                return "shortest.brf";
            case "cycling":
            case "bike":
            case "trekking":
                return "trekking.brf";
            case "motorcycle":
            case "moped":
                return "moped.brf";
            case "driving":
            case "car":
            case "car-fast":
            case "car-vario":
                return "car-vario.brf";
            case "hiking":
            case "hiking-mountain":
            default:
                return "hiking-mountain.brf";
        }
    }

    static OsmNodeNamed toBrouterWaypoint(double lat, double lng, String name) {
        OsmNodeNamed node = new OsmNodeNamed();
        node.ilon = (int) ((lng + 180.0) * 1_000_000.0 + 0.5);
        node.ilat = (int) ((lat + 90.0) * 1_000_000.0 + 0.5);
        node.name = name;
        return node;
    }

    static OfflineRouteResult runOfflineBrouter(
        File segmentDir,
        File profileFile,
        List<OsmNodeNamed> waypoints,
        int alternativeIdx,
        long timeoutMs,
        EngineCreatedCallback onEngineCreated
    ) {
        RoutingContext rc = new RoutingContext();
        rc.localFunction = profileFile.getAbsolutePath();
        rc.setAlternativeIdx(Math.max(0, Math.min(3, alternativeIdx)));
        rc.memoryclass = 64;
        rc.outputFormat = "json";

        RoutingEngine engine = new RoutingEngine(
            null,
            null,
            segmentDir,
            waypoints,
            rc,
            RoutingEngine.BROUTER_ENGINEMODE_ROUTING
        );
        engine.quite = true;
        if (onEngineCreated != null) {
            onEngineCreated.onCreated(engine);
        }
        try {
            engine.doRun(timeoutMs);
            if (engine.isTerminated()) {
                return OfflineRouteResult.cancelled();
            }
            String errMsg = engine.getErrorMessage();
            if (errMsg != null && !errMsg.trim().isEmpty()) {
                return OfflineRouteResult.failure("routing-error", errMsg);
            }
            OsmTrack track = engine.getFoundTrack();
            if (track == null || track.nodes == null || track.nodes.isEmpty()) {
                return OfflineRouteResult.failure("no-route", null);
            }
            String geojson = new FormatJson(rc).format(track);
            return OfflineRouteResult.success(geojson, track.distance, track.ascend, track.getTotalSeconds());
        } finally {
            ProfileCache.releaseProfile(rc);
        }
    }
}
