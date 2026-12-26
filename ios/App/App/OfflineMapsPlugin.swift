import Foundation
import UIKit
import UniformTypeIdentifiers
import CryptoKit
import SQLite3
import Capacitor

@objc(OfflineMapsPlugin)
public class OfflineMapsPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    public let identifier = "OfflineMapsPlugin"
    public let jsName = "OfflineMaps"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "importOfflineMapSource", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteOfflineMapSource", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "importOfflineMapTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteOfflineMapTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOfflineMapTile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "importOfflineRoutingSegment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteOfflineRoutingSegment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calculateOfflineRoute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelOfflineRoute", returnType: CAPPluginReturnPromise)
    ]

    private static let offlineMapDirName = "offline_maps"
    private static let copyBufferSize = 256 * 1024
    private static let maxVectorTileBytes = 16 * 1024 * 1024

    private let importQueue = DispatchQueue(label: "com.mappingelf.offlinemaps.import", qos: .userInitiated)
    private let tileQueue = DispatchQueue(label: "com.mappingelf.offlinemaps.tile", qos: .userInitiated, attributes: .concurrent)
    private let connectionsLock = NSLock()
    private var mbtilesConnections: [String: MbtilesConnection] = [:]
    private var pendingImportCall: CAPPluginCall?

    deinit {
        closeAllConnections()
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        call.resolve([
            "supported": true,
            "platform": "ios",
            "formats": ["mapsforge", "mbtiles"],
            "renderFormats": ["mbtiles"],
            "renderThemes": false,
            "offlineRouting": false,
            "routingFormats": [],
            "storage": "app-private-file"
        ])
    }

    @objc func importOfflineMapSource(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if self.pendingImportCall != nil {
                call.reject("已有離線底圖匯入進行中")
                return
            }
            guard let presenter = self.bridge?.viewController, presenter.presentedViewController == nil else {
                call.reject("目前無法開啟檔案選擇器")
                return
            }

            self.pendingImportCall = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.item], asCopy: true)
            picker.allowsMultipleSelection = false
            picker.delegate = self
            picker.presentationController?.delegate = self
            self.setCenteredPopover(picker)
            presenter.present(picker, animated: true, completion: nil)
        }
    }

    @objc func deleteOfflineMapSource(_ call: CAPPluginCall) {
        do {
            guard let target = try resolveOfflineMapFile(
                storedPath: call.getString("storedPath"),
                relativePath: call.getString("relativePath")
            ) else {
                call.reject("找不到離線底圖檔案")
                return
            }

            let canonicalPath = target.path
            closeConnection(forPath: canonicalPath)

            let fileManager = FileManager.default
            let existed = fileManager.fileExists(atPath: canonicalPath)
            if existed {
                try fileManager.removeItem(at: target)
            }

            call.resolve([
                "deleted": existed,
                "supported": true
            ])
        } catch {
            call.reject("離線底圖檔案路徑無效", nil, error)
        }
    }

    @objc func importOfflineMapTheme(_ call: CAPPluginCall) {
        call.reject("iOS 尚不支援 Mapsforge 主題風格")
    }

    @objc func importOfflineRoutingSegment(_ call: CAPPluginCall) {
        call.reject("離線導航路網目前僅支援 Android App")
    }

    @objc func deleteOfflineRoutingSegment(_ call: CAPPluginCall) {
        call.resolve([
            "deleted": false,
            "supported": false
        ])
    }

    @objc func calculateOfflineRoute(_ call: CAPPluginCall) {
        call.resolve([
            "found": false,
            "supported": false,
            "reason": "unsupported-platform"
        ])
    }

    @objc func cancelOfflineRoute(_ call: CAPPluginCall) {
        call.resolve([
            "cancelled": false,
            "supported": false
        ])
    }

    @objc func deleteOfflineMapTheme(_ call: CAPPluginCall) {
        call.resolve([
            "deleted": false,
            "supported": false
        ])
    }

    @objc func getOfflineMapTile(_ call: CAPPluginCall) {
        let format = call.getString("format") ?? ""
        if format != "mbtiles" {
            call.resolve([
                "found": false,
                "reason": "unsupported-format"
            ])
            return
        }

        guard let z = call.getInt("z"),
              let x = call.getInt("x"),
              let y = call.getInt("y") else {
            call.reject("缺少圖磚座標")
            return
        }

        let tileMimeFallback = call.getString("tileMimeType") ?? ""
        let target: URL
        do {
            guard let resolved = try resolveOfflineMapFile(
                storedPath: call.getString("storedPath"),
                relativePath: call.getString("relativePath")
            ), FileManager.default.fileExists(atPath: resolved.path) else {
                call.reject("找不到離線底圖檔案")
                return
            }
            target = resolved
        } catch {
            call.reject("讀取離線圖磚失敗", nil, error)
            return
        }

        tileQueue.async { [weak self] in
            guard let self = self else { return }
            do {
                let connection = try self.getMbtilesConnection(forPath: target.path)
                guard let tileData = connection.queryTile(z: z, x: x, y: y), !tileData.isEmpty else {
                    call.resolve(["found": false])
                    return
                }
                let mimeType = Self.detectTileMimeType(data: tileData, fallback: tileMimeFallback)
                let outputData = mimeType == "application/x-protobuf" ? Self.maybeGunzipTile(tileData) : tileData
                let dataUrl = "data:\(mimeType);base64,\(outputData.base64EncodedString())"
                call.resolve([
                    "found": true,
                    "mimeType": mimeType,
                    "dataUrl": dataUrl
                ])
            } catch {
                call.reject("讀取離線圖磚失敗", nil, error)
            }
        }
    }

    // MARK: - UIDocumentPickerDelegate & UIAdaptivePresentationControllerDelegate

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = popPendingImportCall() else { return }
        guard let sourceUrl = urls.first else {
            call.resolve(["cancelled": true])
            return
        }

        let displayName = sourceUrl.lastPathComponent.trimmingCharacters(in: .whitespacesAndNewlines)
        let ext = Self.extensionFromName(displayName)
        let mimeType = UTType(filenameExtension: ext)?.preferredMIMEType ?? ""
        guard let format = Self.formatFor(ext: ext, mimeType: mimeType) else {
            call.reject("僅支援 Mapsforge .map 與 MBTiles 檔案")
            return
        }

        importQueue.async {
            let accessed = sourceUrl.startAccessingSecurityScopedResource()
            defer {
                if accessed {
                    sourceUrl.stopAccessingSecurityScopedResource()
                }
            }

            do {
                let dir = try self.offlineMapDirURL()
                let sanitized = Self.safeFilename(displayName: displayName, format: format)
                let destination = Self.uniqueDestinationURL(in: dir, filename: sanitized)
                let copy = try Self.copyFileWithSha256(from: sourceUrl, to: destination)

                var payload: [String: Any] = [
                    "cancelled": false,
                    "name": displayName.isEmpty ? destination.lastPathComponent : displayName,
                    "filename": destination.lastPathComponent,
                    "format": format,
                    "mimeType": mimeType,
                    "sizeBytes": copy.sizeBytes,
                    "checksumSha256": copy.sha256,
                    "storedPath": destination.path,
                    "relativePath": "\(Self.offlineMapDirName)/\(destination.lastPathComponent)",
                    "uri": destination.absoluteString,
                    "originalUri": sourceUrl.absoluteString,
                    "platform": "ios",
                    "rendererStatus": format == "mbtiles" ? "ready" : "pending-native-renderer"
                ]

                if format == "mbtiles" {
                    Self.appendMbtilesMetadata(to: &payload, filePath: destination.path)
                } else {
                    payload["tileMimeType"] = "image/png"
                }

                call.resolve(payload)
            } catch {
                call.reject("離線底圖匯入失敗", nil, error)
            }
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        guard let call = popPendingImportCall() else { return }
        call.resolve(["cancelled": true])
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        guard let call = popPendingImportCall() else { return }
        call.resolve(["cancelled": true])
    }

    private func popPendingImportCall() -> CAPPluginCall? {
        let call = pendingImportCall
        pendingImportCall = nil
        return call
    }

    // MARK: - Storage & Path Validation

    private func applicationSupportURL() throws -> URL {
        let url = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        return url.resolvingSymlinksInPath().standardizedFileURL
    }

    private func offlineMapDirURL() throws -> URL {
        let appSupport = try applicationSupportURL()
        var dir = appSupport.appendingPathComponent(Self.offlineMapDirName, isDirectory: true)
        let fileManager = FileManager.default
        if !fileManager.fileExists(atPath: dir.path) {
            try fileManager.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)
        }
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try dir.setResourceValues(resourceValues)
        return dir.resolvingSymlinksInPath().standardizedFileURL
    }

    private func resolveOfflineMapFile(storedPath: String?, relativePath: String?) throws -> URL? {
        let baseDir = try offlineMapDirURL()
        let fileManager = FileManager.default
        let trimmedStored = (storedPath ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedRelative = (relativePath ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

        if !trimmedStored.isEmpty {
            let storedURL = URL(fileURLWithPath: trimmedStored)
            let validated = try Self.validateOfflineMapPath(baseDir: baseDir, target: storedURL)
            if fileManager.fileExists(atPath: validated.path) || trimmedRelative.isEmpty {
                return validated
            }
        }

        if !trimmedRelative.isEmpty {
            let appSupport = try applicationSupportURL()
            let relURL = appSupport.appendingPathComponent(trimmedRelative)
            return try Self.validateOfflineMapPath(baseDir: baseDir, target: relURL)
        }

        return nil
    }

    private static func validateOfflineMapPath(baseDir: URL, target: URL) throws -> URL {
        let canonicalBase = baseDir.resolvingSymlinksInPath().standardizedFileURL
        let canonicalTarget = target.resolvingSymlinksInPath().standardizedFileURL
        let basePath = canonicalBase.path
        let targetPath = canonicalTarget.path
        if targetPath != basePath && !targetPath.hasPrefix(basePath + "/") {
            throw NSError(
                domain: "OfflineMapsPlugin",
                code: 1,
                userInfo: [NSLocalizedDescriptionKey: "Target is outside offline map directory"]
            )
        }
        return canonicalTarget
    }

    private static func uniqueDestinationURL(in dir: URL, filename: String) -> URL {
        let fileManager = FileManager.default
        var candidate = dir.appendingPathComponent(filename)
        if !fileManager.fileExists(atPath: candidate.path) {
            return candidate
        }

        let nsName = filename as NSString
        let ext = nsName.pathExtension
        let base = ext.isEmpty ? filename : nsName.deletingPathExtension
        let suffix = ext.isEmpty ? "" : ".\(ext)"
        var counter = 2
        while fileManager.fileExists(atPath: candidate.path) {
            candidate = dir.appendingPathComponent("\(base)-\(counter)\(suffix)")
            counter += 1
        }
        return candidate
    }

    private static func copyFileWithSha256(from source: URL, to destination: URL) throws -> CopyResult {
        let fileManager = FileManager.default
        guard fileManager.createFile(atPath: destination.path, contents: nil, attributes: nil) else {
            throw NSError(
                domain: "OfflineMapsPlugin",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "Cannot create destination file"]
            )
        }

        let input = try FileHandle(forReadingFrom: source)
        let output = try FileHandle(forWritingTo: destination)
        defer {
            try? input.close()
            try? output.close()
        }

        var hasher = SHA256()
        var totalBytes: Int64 = 0
        do {
            while true {
                let chunk = try input.read(upToCount: copyBufferSize) ?? Data()
                if chunk.isEmpty { break }
                hasher.update(data: chunk)
                try output.write(contentsOf: chunk)
                totalBytes += Int64(chunk.count)
            }
        } catch {
            try? fileManager.removeItem(at: destination)
            throw error
        }

        let digest = hasher.finalize()
        let sha256 = digest.map { String(format: "%02x", $0) }.joined()
        return CopyResult(sizeBytes: totalBytes, sha256: sha256)
    }

    // MARK: - SQLite Connection Cache & MBTiles Helpers

    private func getMbtilesConnection(forPath path: String) throws -> MbtilesConnection {
        connectionsLock.lock()
        defer { connectionsLock.unlock() }
        if let existing = mbtilesConnections[path], existing.isOpen {
            return existing
        }
        let created = try MbtilesConnection(path: path)
        mbtilesConnections[path] = created
        return created
    }

    private func closeConnection(forPath path: String) {
        connectionsLock.lock()
        let connection = mbtilesConnections.removeValue(forKey: path)
        connectionsLock.unlock()
        connection?.close()
    }

    private func closeAllConnections() {
        connectionsLock.lock()
        let connections = Array(mbtilesConnections.values)
        mbtilesConnections.removeAll()
        connectionsLock.unlock()
        for connection in connections {
            connection.close()
        }
    }

    private static func appendMbtilesMetadata(to payload: inout [String: Any], filePath: String) {
        guard let connection = try? MbtilesConnection(path: filePath) else {
            return
        }
        defer { connection.close() }

        let metadata = connection.readMetadata()
        if let tileFormat = metadata["format"]?.trimmingCharacters(in: .whitespacesAndNewlines), !tileFormat.isEmpty {
            let tileMimeType = mimeTypeForMbtilesFormat(tileFormat)
            payload["tileMimeType"] = tileMimeType
        } else if let sample = connection.peekSampleTile(),
                  detectTileMimeType(data: sample, fallback: "") == "application/x-protobuf" {
            payload["tileMimeType"] = "application/x-protobuf"
        }

        var minZoom = parseInteger(metadata["minzoom"])
        var maxZoom = parseInteger(metadata["maxzoom"])
        if minZoom == nil || maxZoom == nil {
            let range = connection.queryZoomRange()
            if minZoom == nil, let low = range.minZoom { minZoom = low }
            if maxZoom == nil, let high = range.maxZoom { maxZoom = high }
        }
        if let minZoom = minZoom { payload["minZoom"] = minZoom }
        if let maxZoom = maxZoom { payload["maxZoom"] = maxZoom }

        if let bounds = parseMbtilesBounds(metadata["bounds"]) {
            payload["bounds"] = bounds
        }
        if let attribution = metadata["attribution"]?.trimmingCharacters(in: .whitespacesAndNewlines), !attribution.isEmpty {
            payload["attribution"] = attribution
        }
    }

    // MARK: - Formatting & Validation Helpers

    private static func extensionFromName(_ name: String) -> String {
        let lower = name.lowercased()
        guard let dot = lower.lastIndex(of: "."), dot < lower.index(before: lower.endIndex) else {
            return ""
        }
        return String(lower[lower.index(after: dot)...])
    }

    private static func formatFor(ext: String, mimeType: String) -> String? {
        if ext == "map" { return "mapsforge" }
        if ext == "mbtiles" { return "mbtiles" }
        if mimeType.lowercased().contains("sqlite") { return "mbtiles" }
        return nil
    }

    private static func safeFilename(displayName: String, format: String) -> String {
        let fallback = format == "mbtiles" ? "offline-map.mbtiles" : "offline-map.map"
        var name = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { name = fallback }
        let forbidden = CharacterSet(charactersIn: "\\/:*?\"<>|").union(.controlCharacters)
        name = name.components(separatedBy: forbidden).joined(separator: "_")
        name = name.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { name = fallback }
        if !name.contains(".") {
            name += format == "mbtiles" ? ".mbtiles" : ".map"
        }
        return name
    }

    private static func parseInteger(_ value: String?) -> Int? {
        guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        return Int(trimmed)
    }

    private static func parseMbtilesBounds(_ value: String?) -> [String: Double]? {
        guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        let parts = trimmed.split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard parts.count == 4,
              let west = Double(parts[0]),
              let south = Double(parts[1]),
              let east = Double(parts[2]),
              let north = Double(parts[3]) else {
            return nil
        }
        return [
            "north": north,
            "south": south,
            "east": east,
            "west": west
        ]
    }

    private static func mimeTypeForMbtilesFormat(_ format: String) -> String {
        let lower = format.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        if lower.contains("jpg") || lower.contains("jpeg") { return "image/jpeg" }
        if lower.contains("webp") { return "image/webp" }
        if lower.contains("pbf") || lower.contains("mvt") { return "application/x-protobuf" }
        return "image/png"
    }

    private static func detectTileMimeType(data: Data, fallback: String) -> String {
        let bytes = [UInt8](data.prefix(12))
        if bytes.count >= 4 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 {
            return "image/png"
        }
        if bytes.count >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
            return "image/jpeg"
        }
        if bytes.count >= 12
            && bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x46
            && bytes[8] == 0x57 && bytes[9] == 0x45 && bytes[10] == 0x42 && bytes[11] == 0x50 {
            return "image/webp"
        }
        if bytes.count >= 2 && bytes[0] == 0x1F && bytes[1] == 0x8B {
            return "application/x-protobuf"
        }
        let trimmed = fallback.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "image/png" : trimmed
    }

    private static func maybeGunzipTile(_ data: Data) -> Data {
        guard data.count >= 18 else { return data }
        let bytes = [UInt8](data)
        guard bytes[0] == 0x1F && bytes[1] == 0x8B && bytes[2] == 0x08 else {
            return data
        }
        let flags = bytes[3]
        var offset = 10
        let payloadEnd = bytes.count - 8
        if offset > payloadEnd { return data }

        if (flags & 0x04) != 0 {
            guard offset + 2 <= payloadEnd else { return data }
            let extraLen = Int(bytes[offset]) | (Int(bytes[offset + 1]) << 8)
            offset += 2 + extraLen
            guard offset <= payloadEnd else { return data }
        }
        if (flags & 0x08) != 0 {
            while offset < payloadEnd && bytes[offset] != 0 {
                offset += 1
            }
            guard offset < payloadEnd else { return data }
            offset += 1
        }
        if (flags & 0x10) != 0 {
            while offset < payloadEnd && bytes[offset] != 0 {
                offset += 1
            }
            guard offset < payloadEnd else { return data }
            offset += 1
        }
        if (flags & 0x02) != 0 {
            offset += 2
            guard offset <= payloadEnd else { return data }
        }
        guard offset < payloadEnd else { return data }

        let rawDeflate = data.subdata(in: offset..<payloadEnd)
        guard let inflated = try? (rawDeflate as NSData).decompressed(using: .zlib) as Data,
              inflated.count <= maxVectorTileBytes else {
            return data
        }
        return inflated
    }

    private struct CopyResult {
        let sizeBytes: Int64
        let sha256: String
    }

    private final class MbtilesConnection {
        private let lock = NSLock()
        private var handle: OpaquePointer?

        var isOpen: Bool {
            lock.lock()
            defer { lock.unlock() }
            return handle != nil
        }

        init(path: String) throws {
            var db: OpaquePointer?
            let status = sqlite3_open_v2(path, &db, SQLITE_OPEN_READONLY | SQLITE_OPEN_NOMUTEX, nil)
            guard status == SQLITE_OK, let opened = db else {
                let message = db.map { String(cString: sqlite3_errmsg($0)) } ?? "sqlite3_open_v2 failed"
                if let db = db { sqlite3_close_v2(db) }
                throw NSError(
                    domain: "OfflineMapsPlugin",
                    code: Int(status),
                    userInfo: [NSLocalizedDescriptionKey: message]
                )
            }
            handle = opened
        }

        deinit {
            close()
        }

        func close() {
            lock.lock()
            let current = handle
            handle = nil
            lock.unlock()
            if let db = current {
                sqlite3_close_v2(db)
            }
        }

        func queryTile(z: Int, x: Int, y: Int) -> Data? {
            guard z >= 0 && z < 30 else { return nil }
            let flippedY = ((1 << z) - 1) - y

            lock.lock()
            defer { lock.unlock() }
            guard let db = handle else { return nil }
            if let tile = queryTileLocked(db: db, z: z, x: x, y: flippedY) {
                return tile
            }
            return queryTileLocked(db: db, z: z, x: x, y: y)
        }

        private func queryTileLocked(db: OpaquePointer, z: Int, x: Int, y: Int) -> Data? {
            var stmt: OpaquePointer?
            let sql = "SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ? LIMIT 1"
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let statement = stmt else {
                return nil
            }
            defer { sqlite3_finalize(statement) }

            sqlite3_bind_int(statement, 1, Int32(z))
            sqlite3_bind_int(statement, 2, Int32(x))
            sqlite3_bind_int(statement, 3, Int32(y))

            guard sqlite3_step(statement) == SQLITE_ROW else { return nil }
            guard let blob = sqlite3_column_blob(statement, 0) else { return nil }
            let size = Int(sqlite3_column_bytes(statement, 0))
            guard size > 0 else { return nil }
            return Data(bytes: blob, count: size)
        }

        func readMetadata() -> [String: String] {
            lock.lock()
            defer { lock.unlock() }
            guard let db = handle else { return [:] }
            var metadata: [String: String] = [:]
            var stmt: OpaquePointer?
            let sql = "SELECT name, value FROM metadata"
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let statement = stmt else {
                return metadata
            }
            defer { sqlite3_finalize(statement) }

            while sqlite3_step(statement) == SQLITE_ROW {
                if let namePtr = sqlite3_column_text(statement, 0),
                   let valuePtr = sqlite3_column_text(statement, 1) {
                    metadata[String(cString: namePtr)] = String(cString: valuePtr)
                }
            }
            return metadata
        }

        func queryZoomRange() -> (minZoom: Int?, maxZoom: Int?) {
            lock.lock()
            defer { lock.unlock() }
            guard let db = handle else { return (nil, nil) }
            var stmt: OpaquePointer?
            let sql = "SELECT MIN(zoom_level), MAX(zoom_level) FROM tiles"
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let statement = stmt else {
                return (nil, nil)
            }
            defer { sqlite3_finalize(statement) }

            guard sqlite3_step(statement) == SQLITE_ROW else { return (nil, nil) }
            let minZoom = sqlite3_column_type(statement, 0) == SQLITE_NULL ? nil : Int(sqlite3_column_int(statement, 0))
            let maxZoom = sqlite3_column_type(statement, 1) == SQLITE_NULL ? nil : Int(sqlite3_column_int(statement, 1))
            return (minZoom, maxZoom)
        }

        func peekSampleTile() -> Data? {
            lock.lock()
            defer { lock.unlock() }
            guard let db = handle else { return nil }
            var stmt: OpaquePointer?
            let sql = "SELECT tile_data FROM tiles LIMIT 1"
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let statement = stmt else {
                return nil
            }
            defer { sqlite3_finalize(statement) }

            guard sqlite3_step(statement) == SQLITE_ROW,
                  let blob = sqlite3_column_blob(statement, 0) else {
                return nil
            }
            let size = Int(sqlite3_column_bytes(statement, 0))
            guard size > 0 else { return nil }
            return Data(bytes: blob, count: size)
        }
    }
}
