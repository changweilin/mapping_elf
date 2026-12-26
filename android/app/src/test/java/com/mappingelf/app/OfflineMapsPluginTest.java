package com.mappingelf.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import btools.router.OsmNodeNamed;
import btools.router.ProfileCache;
import btools.router.RoutingContext;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.List;
import java.util.zip.GZIPOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class OfflineMapsPluginTest {

    @Rule
    public TemporaryFolder temporaryFolder = new TemporaryFolder();

    @Test
    public void testExtensionFromName() {
        assertEquals("map", OfflineMapsPlugin.extensionFromName("taiwan.map"));
        assertEquals("mbtiles", OfflineMapsPlugin.extensionFromName("route.mbtiles"));
        assertEquals("mbtiles", OfflineMapsPlugin.extensionFromName("Archive.Backup.MBTILES"));
        assertEquals("", OfflineMapsPlugin.extensionFromName("no_extension"));
        assertEquals("", OfflineMapsPlugin.extensionFromName("trailing."));
        assertEquals("", OfflineMapsPlugin.extensionFromName(null));
        assertEquals("", OfflineMapsPlugin.extensionFromName(""));
    }

    @Test
    public void testFormatFor() {
        assertEquals("mapsforge", OfflineMapsPlugin.formatFor("map", null));
        assertEquals("mbtiles", OfflineMapsPlugin.formatFor("mbtiles", null));
        assertEquals("mbtiles", OfflineMapsPlugin.formatFor("bin", "application/x-sqlite3"));
        assertEquals("mbtiles", OfflineMapsPlugin.formatFor("", "application/vnd.sqlite3"));
        assertNull(OfflineMapsPlugin.formatFor("gpx", "application/gpx+xml"));
        assertNull(OfflineMapsPlugin.formatFor(null, null));
    }

    @Test
    public void testSafeFilename() {
        assertEquals("taiwan.map", OfflineMapsPlugin.safeFilename("taiwan.map", "mapsforge"));
        assertEquals("simple.map", OfflineMapsPlugin.safeFilename("simple", "mapsforge"));
        assertEquals("simple.mbtiles", OfflineMapsPlugin.safeFilename("simple", "mbtiles"));
        assertEquals("offline-map.map", OfflineMapsPlugin.safeFilename(null, "mapsforge"));
        assertEquals("offline-map.mbtiles", OfflineMapsPlugin.safeFilename("   ", "mbtiles"));

        String sanitized = OfflineMapsPlugin.safeFilename("map:<>*?file.map", "mapsforge");
        assertEquals("map_file.map", sanitized);
    }

    @Test
    public void testParseInteger() {
        assertEquals(Integer.valueOf(14), OfflineMapsPlugin.parseInteger("14"));
        assertEquals(Integer.valueOf(0), OfflineMapsPlugin.parseInteger("  0  "));
        assertNull(OfflineMapsPlugin.parseInteger("not-a-number"));
        assertNull(OfflineMapsPlugin.parseInteger(null));
        assertNull(OfflineMapsPlugin.parseInteger(""));
    }

    @Test
    public void testMimeTypeForMbtilesFormat() {
        assertEquals("image/jpeg", OfflineMapsPlugin.mimeTypeForMbtilesFormat("jpg"));
        assertEquals("image/jpeg", OfflineMapsPlugin.mimeTypeForMbtilesFormat("JPEG"));
        assertEquals("image/webp", OfflineMapsPlugin.mimeTypeForMbtilesFormat("webp"));
        assertEquals("application/x-protobuf", OfflineMapsPlugin.mimeTypeForMbtilesFormat("pbf"));
        assertEquals("application/x-protobuf", OfflineMapsPlugin.mimeTypeForMbtilesFormat("mvt"));
        assertEquals("image/png", OfflineMapsPlugin.mimeTypeForMbtilesFormat("png"));
        assertEquals("image/png", OfflineMapsPlugin.mimeTypeForMbtilesFormat("unknown"));
        assertEquals("image/png", OfflineMapsPlugin.mimeTypeForMbtilesFormat(null));
    }

    @Test
    public void testDetectTileMimeType() {
        byte[] pngHeader = new byte[] { (byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a };
        assertEquals("image/png", OfflineMapsPlugin.detectTileMimeType(pngHeader, "default"));

        byte[] jpegHeader = new byte[] { (byte) 0xff, (byte) 0xd8, (byte) 0xff, 0x00 };
        assertEquals("image/jpeg", OfflineMapsPlugin.detectTileMimeType(jpegHeader, "default"));

        byte[] webpHeader = new byte[] {
            0x52, 0x49, 0x46, 0x46,
            0x00, 0x00, 0x00, 0x00,
            0x57, 0x45, 0x42, 0x50
        };
        assertEquals("image/webp", OfflineMapsPlugin.detectTileMimeType(webpHeader, "default"));

        byte[] unknown = new byte[] { 0x01, 0x02, 0x03, 0x04 };
        assertEquals("fallback/type", OfflineMapsPlugin.detectTileMimeType(unknown, "fallback/type"));
        assertEquals("image/png", OfflineMapsPlugin.detectTileMimeType(null, null));

        byte[] gzipHeader = new byte[] { (byte) 0x1f, (byte) 0x8b, 0x08, 0x00 };
        assertEquals("application/x-protobuf", OfflineMapsPlugin.detectTileMimeType(gzipHeader, "image/png"));
    }

    @Test
    public void testMaybeGunzipTile() throws IOException {
        byte[] raw = new byte[] { 0x1a, 0x04, 0x0a, 0x02, 'h', 'i' };
        assertArrayEquals(raw, OfflineMapsPlugin.maybeGunzipTile(raw));

        ByteArrayOutputStream compressed = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(compressed)) {
            gzip.write(raw);
        }
        assertArrayEquals(raw, OfflineMapsPlugin.maybeGunzipTile(compressed.toByteArray()));
    }

    @Test
    public void testBytesToHex() {
        assertEquals("000fff", OfflineMapsPlugin.bytesToHex(new byte[] { 0x00, 0x0f, (byte) 0xff }));
        assertEquals("", OfflineMapsPlugin.bytesToHex(new byte[0]));
        assertEquals("", OfflineMapsPlugin.bytesToHex(null));
    }

    @Test
    public void testValidateOfflineMapPathAllowed() throws IOException {
        File baseDir = temporaryFolder.newFolder("offline_maps");
        File childFile = new File(baseDir, "taiwan.map");
        childFile.createNewFile();

        File resolved = OfflineMapsPlugin.validateOfflineMapPath(baseDir, childFile);
        assertNotNull(resolved);
        assertEquals(childFile.getCanonicalPath(), resolved.getCanonicalPath());
    }

    @Test
    public void testValidateOfflineMapPathTraversalRejection() throws IOException {
        File baseDir = temporaryFolder.newFolder("offline_maps");
        File outsideFile = temporaryFolder.newFile("secret.txt");
        File traversalTarget = new File(baseDir, "../" + outsideFile.getName());

        try {
            OfflineMapsPlugin.validateOfflineMapPath(baseDir, traversalTarget);
            fail("Expected IOException for directory traversal attempt");
        } catch (IOException ex) {
            assertEquals("Target is outside offline map directory", ex.getMessage());
        }
    }

    @Test
    public void testComputeTilePoolSizeBounds() {
        int poolSize = OfflineMapsPlugin.computeTilePoolSize();
        assertEquals(true, poolSize >= 2 && poolSize <= 4);
    }

    @Test
    public void testThemeFormatFor() {
        assertEquals("xml", OfflineMapsPlugin.themeFormatFor("xml", null));
        assertEquals("zip", OfflineMapsPlugin.themeFormatFor("zip", null));
        assertEquals("xml", OfflineMapsPlugin.themeFormatFor("", "text/xml"));
        assertEquals("zip", OfflineMapsPlugin.themeFormatFor("bin", "application/zip"));
        assertNull(OfflineMapsPlugin.themeFormatFor("map", "application/octet-stream"));
        assertNull(OfflineMapsPlugin.themeFormatFor(null, null));
    }

    @Test
    public void testFindRenderThemeXml() throws IOException {
        File themeRoot = temporaryFolder.newFolder("theme_root");
        File macDir = new File(themeRoot, "__MACOSX");
        macDir.mkdirs();
        writeString(new File(macDir, "fake.xml"), "<rendertheme version=\"4\"></rendertheme>");

        File otherXml = new File(themeRoot, "config.xml");
        writeString(otherXml, "<config></config>");

        File nested = new File(themeRoot, "MOI_OSM_Taiwan_TOPO");
        nested.mkdirs();
        File expected = new File(nested, "MOI_OSM.xml");
        writeString(expected, "<?xml version=\"1.0\"?><rendertheme version=\"5\"></rendertheme>");

        File found = OfflineMapsPlugin.findRenderThemeXml(themeRoot);
        assertNotNull(found);
        assertEquals(expected.getCanonicalPath(), found.getCanonicalPath());
    }

    @Test
    public void testExtractThemeZipAndZipSlipRejection() throws IOException, NoSuchAlgorithmException {
        File themeDir = temporaryFolder.newFolder("zip_theme");
        ByteArrayOutputStream validBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(validBytes)) {
            zos.putNextEntry(new ZipEntry("rudy/RudyMap.xml"));
            zos.write("<rendertheme version=\"5\"></rendertheme>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("rudy/symbols/peak.svg"));
            zos.write("<svg></svg>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        OfflineMapsPlugin.extractThemeZip(new ByteArrayInputStream(validBytes.toByteArray()), themeDir);
        File found = OfflineMapsPlugin.findRenderThemeXml(themeDir);
        assertNotNull(found);
        assertEquals("RudyMap.xml", found.getName());

        File evilDir = temporaryFolder.newFolder("evil_theme");
        ByteArrayOutputStream evilBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(evilBytes)) {
            zos.putNextEntry(new ZipEntry("../escape.xml"));
            zos.write("<rendertheme/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        try {
            OfflineMapsPlugin.extractThemeZip(new ByteArrayInputStream(evilBytes.toByteArray()), evilDir);
            fail("Expected IOException for zip slip entry");
        } catch (IOException ex) {
            assertEquals("Target is outside offline map directory", ex.getMessage());
        }
    }

    @Test
    public void testCanonicalRd5Filename() {
        assertEquals("E120_N20.rd5", OfflineMapsPlugin.canonicalRd5Filename("E120_N20.rd5"));
        assertEquals("E5_N45.rd5", OfflineMapsPlugin.canonicalRd5Filename("e5_n45.rd5"));
        assertEquals("E5_N5.rd5", OfflineMapsPlugin.canonicalRd5Filename("E005_N05.rd5"));
        assertEquals("W5_S35.rd5", OfflineMapsPlugin.canonicalRd5Filename("W005_S35.rd5"));
        assertEquals("E0_N0.rd5", OfflineMapsPlugin.canonicalRd5Filename("W0_S0.rd5"));
        assertEquals("E120_N20.rd5", OfflineMapsPlugin.canonicalRd5Filename("E120_N20 (1).rd5"));

        assertNull(OfflineMapsPlugin.canonicalRd5Filename("E121_N20.rd5"));
        assertNull(OfflineMapsPlugin.canonicalRd5Filename("E180_N20.rd5"));
        assertNull(OfflineMapsPlugin.canonicalRd5Filename("E120_N90.rd5"));
        assertNull(OfflineMapsPlugin.canonicalRd5Filename("taiwan.map"));
        assertNull(OfflineMapsPlugin.canonicalRd5Filename("../E120_N20.rd5"));
        assertNull(OfflineMapsPlugin.canonicalRd5Filename(null));
    }

    @Test
    public void testResolveBrouterProfileFilename() {
        assertEquals("shortest.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("walking"));
        assertEquals("shortest.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("foot"));
        assertEquals("shortest.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("shortest"));
        assertEquals("trekking.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("cycling"));
        assertEquals("trekking.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("bike"));
        assertEquals("trekking.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("trekking"));
        assertEquals("moped.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("motorcycle"));
        assertEquals("moped.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("moped"));
        assertEquals("car-vario.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("driving"));
        assertEquals("car-vario.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("car-fast"));
        assertEquals("hiking-mountain.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("hiking"));
        assertEquals("hiking-mountain.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("hiking-mountain"));
        assertEquals("hiking-mountain.brf", OfflineMapsPlugin.resolveBrouterProfileFilename("unknown"));
    }

    @Test
    public void testBundledBrouterProfilesParseCleanly() {
        File assetsDir = new File("src/main/assets/brouter");
        assertTrue("Expected BRouter assets dir at " + assetsDir.getAbsolutePath(), assetsDir.isDirectory());
        assertTrue("Expected lookups.dat", new File(assetsDir, "lookups.dat").isFile());

        String[] profiles = {
            "hiking-mountain.brf",
            "shortest.brf",
            "trekking.brf",
            "car-vario.brf",
            "moped.brf",
            "dummy.brf",
        };
        for (String name : profiles) {
            File profileFile = new File(assetsDir, name);
            assertTrue("Missing bundled profile: " + name, profileFile.isFile());
            RoutingContext rc = new RoutingContext();
            rc.localFunction = profileFile.getAbsolutePath();
            rc.memoryclass = 64;
            try {
                ProfileCache.parseProfile(rc);
                assertNotNull("expctxWay should be parsed for " + name, rc.expctxWay);
                assertNotNull("expctxNode should be parsed for " + name, rc.expctxNode);
            } finally {
                ProfileCache.releaseProfile(rc);
            }
        }
    }

    @Test
    public void testRunOfflineBrouterMissingSegmentReturnsError() throws IOException {
        File emptySegmentDir = temporaryFolder.newFolder("empty_segments");
        File profileFile = new File("src/main/assets/brouter/hiking-mountain.brf");
        List<OsmNodeNamed> waypoints = Arrays.asList(
            OfflineMapsPlugin.toBrouterWaypoint(25.0330, 121.5654, "via0"),
            OfflineMapsPlugin.toBrouterWaypoint(25.0478, 121.5170, "via1")
        );
        OfflineMapsPlugin.OfflineRouteResult res = OfflineMapsPlugin.runOfflineBrouter(
            emptySegmentDir,
            profileFile,
            waypoints,
            0,
            10_000L,
            null
        );
        assertFalse(res.found);
        assertFalse(res.cancelled);
        assertNotNull(res.reason != null ? res.reason : res.error);
    }

    private void writeString(File file, String content) throws IOException {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }
}
